-- =====================================================================
--  Aqiq Tech POS  —  14_card_payments.sql
--  Card taps inside Aqiq POS (NearPay): one payment = one order.
--  Run once in the SQL Editor. It only adds new things: existing orders
--  and the current cashier screen are not changed. Safe to run twice.
-- =====================================================================

-- one row per approved card tap; id is the payment ID that NearPay also keeps
create table if not exists public.card_payments (
  id          uuid primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id   uuid not null references public.branches(id) on delete restrict,
  order_id    uuid not null unique references public.orders(id) on delete cascade,
  provider    text not null default 'nearpay',
  terminal_id text,
  amount      numeric(12,2) not null,   -- what the card was charged
  result      jsonb not null,           -- what create_order() answered
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists card_payments_biz on public.card_payments(business_id, created_at);
alter table public.card_payments enable row level security;
drop policy if exists card_payments_read on public.card_payments;
create policy card_payments_read on public.card_payments for select to authenticated
  using (public.is_member(business_id, array['owner','manager','accountant']));
-- no write policy: rows come only from card_order()

-- p_save = false: a rehearsal. Checks the order and returns its total, and keeps nothing.
--                 Used before every charge, and for sandbox payments.
-- p_save = true:  saves the order. The same payment ID always gives back the same order,
--                 so pressing Save again after a lost connection never makes a second one.
create or replace function public.card_order(
  p_payment_id     uuid,
  p_save           boolean,
  p_amount         numeric,
  p_terminal_id    text,
  p_shift_id       uuid,
  p_lines          jsonb,
  p_order_type     text,
  p_payment_method text,
  p_card_amount    numeric default null,
  p_customer_phone text    default null,
  p_customer_name  text    default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v jsonb; v_pay card_payments; v_shift shifts;
begin
  if p_payment_id is null then raise exception 'Payment ID is missing'; end if;
  if p_payment_method is null or p_payment_method not in ('card','mixed') then
    raise exception 'Not a card payment';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_payment_id::text, 0));

  select * into v_pay from card_payments where id = p_payment_id;
  if found then
    if not is_member(v_pay.business_id) then
      raise exception 'Payment not found' using errcode = '42501';
    end if;
    return v_pay.result || jsonb_build_object('already_saved', true);
  end if;

  begin
    v := create_order(p_shift_id, p_lines, p_order_type, p_payment_method, p_card_amount,
                      p_customer_phone, p_customer_name, null);
    if not coalesce(p_save, false) then
      raise exception 'rehearsal' using errcode = 'PRHRS';   -- undoes everything create_order() did
    end if;
  exception when sqlstate 'PRHRS' then
    return v;
  end;

  if p_amount is null or p_amount <> (v->>'card_amount')::numeric then
    raise exception 'The card was charged %, but this order needs %', p_amount, v->>'card_amount';
  end if;
  select * into v_shift from shifts where id = p_shift_id;
  insert into card_payments(id, business_id, branch_id, order_id, terminal_id, amount, result, created_by)
  values (p_payment_id, v_shift.business_id, v_shift.branch_id, (v->>'id')::uuid, p_terminal_id, p_amount, v, auth.uid());
  return v;
end;
$$;
revoke execute on function public.card_order(uuid,boolean,numeric,text,uuid,jsonb,text,text,numeric,text,text) from public, anon;
grant  execute on function public.card_order(uuid,boolean,numeric,text,uuid,jsonb,text,text,numeric,text,text) to authenticated;
