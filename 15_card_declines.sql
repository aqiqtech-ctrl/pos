-- =====================================================================
--  Aqiq Tech POS  —  15_card_declines.sql
--  Keeps a record of every declined card. When the customer then pays
--  with another card or cash, the decline is shown inside that order.
--  A declined card is never a sale: it is not in any total or report.
--  Run once in the SQL Editor. It only adds new things. Safe to run twice.
-- =====================================================================

create table if not exists public.card_declines (
  id          uuid primary key,         -- the payment ID that NearPay also keeps
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id   uuid not null references public.branches(id) on delete cascade,
  shift_id    uuid not null references public.shifts(id) on delete cascade,
  sale_id     uuid not null,            -- the same for every try on one sale
  order_id    uuid references public.orders(id) on delete set null,  -- empty: the customer never paid
  provider    text not null default 'nearpay',
  terminal_id text,
  amount      numeric(12,2) not null,
  items       jsonb not null default '[]'::jsonb,   -- [{name, qty}]
  created_by  uuid not null,
  created_at  timestamptz not null default now()
);
create index if not exists card_declines_biz   on public.card_declines(business_id, created_at);
create index if not exists card_declines_shift on public.card_declines(shift_id);
create index if not exists card_declines_order on public.card_declines(order_id);
create index if not exists card_declines_sale  on public.card_declines(sale_id);
alter table public.card_declines enable row level security;
drop policy if exists card_declines_read on public.card_declines;
create policy card_declines_read on public.card_declines for select to authenticated
  using (public.is_member(business_id, array['owner','manager','accountant']));
-- no write policy: rows come only from the functions below

-- One declined card. The same payment ID is kept once.
create or replace function public.card_declined(
  p_payment_id  uuid,
  p_sale_id     uuid,
  p_shift_id    uuid,
  p_amount      numeric,
  p_lines       jsonb,                  -- same shape as create_order()
  p_terminal_id text default null
) returns void
language plpgsql security definer set search_path = public
as $$
declare v_shift shifts;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.cashier_id is distinct from auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into card_declines(id, business_id, branch_id, shift_id, sale_id, terminal_id, amount, items, created_by)
  values (p_payment_id, v_shift.business_id, v_shift.branch_id, v_shift.id, p_sale_id, left(p_terminal_id, 40), p_amount,
    coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'qty', coalesce((x->>'qty')::numeric, 1)))
                from jsonb_array_elements(p_lines) x
                join products p on p.id = (x->>'product_id')::uuid and p.business_id = v_shift.business_id), '[]'),
    auth.uid())
  on conflict (id) do nothing;
end;
$$;

-- The sale was paid after all: its declined cards join that order.
create or replace function public.link_card_declines(p_sale_id uuid, p_order_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update card_declines d set order_id = o.id
    from orders o
   where o.id = p_order_id and o.created_by = auth.uid()
     and d.sale_id = p_sale_id and d.order_id is null
     and d.created_by = auth.uid() and d.branch_id = o.branch_id;
end;
$$;

-- For the cashier's Orders list: the declined cards of the session that is open now
create or replace function public.session_declines(p_shift_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_shift shifts;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.cashier_id is distinct from auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('sale_id', d.sale_id, 'order_id', d.order_id,
      'amount', d.amount, 'items', d.items, 'created_at', d.created_at) order by d.created_at)
    from card_declines d where d.shift_id = p_shift_id), '[]'::jsonb);
end;
$$;

revoke execute on function public.card_declined(uuid,uuid,uuid,numeric,jsonb,text) from public, anon;
revoke execute on function public.link_card_declines(uuid,uuid) from public, anon;
revoke execute on function public.session_declines(uuid) from public, anon;
grant  execute on function public.card_declined(uuid,uuid,uuid,numeric,jsonb,text) to authenticated;
grant  execute on function public.link_card_declines(uuid,uuid) to authenticated;
grant  execute on function public.session_declines(uuid) to authenticated;
