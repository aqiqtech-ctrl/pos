-- =====================================================================
--  Aqiq Tech POS  —  17_ecr_payments.sql
--  Card machine linked by cable or WiFi (Geidea WebECR): one payment = one order.
--  Needs 15_card_declines.sql. Run once in the SQL Editor. It only adds new
--  things: existing orders and NearPay are not changed. Safe to run twice.
--  These payments stay out of card_payments, because a refund there needs a NearPay tap.
--  A Geidea order is refunded on the card machine, then in Orders with the manager's PIN.
-- =====================================================================

create table if not exists public.ecr_payments (
  id            uuid primary key,       -- made by the cashier screen before the card is charged
  business_id   uuid not null references public.businesses(id) on delete cascade,
  branch_id     uuid not null references public.branches(id) on delete restrict,
  order_id      uuid not null unique references public.orders(id) on delete cascade,
  provider      text not null default 'geidea',
  amount        numeric(12,2) not null, -- what the card was charged
  approval_code text,                   -- both are printed on the machine's receipt
  reference_no  text,
  confirmed_by_hand boolean not null default false,  -- the machine gave no clear answer; the cashier said it was paid
  result        jsonb not null,         -- what create_order() answered
  created_by    uuid,
  created_at    timestamptz not null default now()
);
create index if not exists ecr_payments_biz on public.ecr_payments(business_id, created_at);
alter table public.ecr_payments enable row level security;
drop policy if exists ecr_payments_read on public.ecr_payments;
create policy ecr_payments_read on public.ecr_payments for select to authenticated
  using (public.is_member(business_id, array['owner','manager','accountant']));
-- no write policy: rows come only from ecr_order()

-- p_save = false: a rehearsal before every charge. Checks the order, returns its total, keeps nothing.
-- p_save = true:  saves the order. The same payment ID always gives back the same order.
create or replace function public.ecr_order(
  p_payment_id     uuid,
  p_save           boolean,
  p_amount         numeric,
  p_shift_id       uuid,
  p_lines          jsonb,
  p_order_type     text,
  p_payment_method text,
  p_card_amount    numeric default null,
  p_customer_phone text    default null,
  p_customer_name  text    default null,
  p_approval_code  text    default null,
  p_reference_no   text    default null,
  p_by_hand        boolean default false
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v jsonb; v_pay ecr_payments; v_shift shifts;
begin
  if p_payment_id is null then raise exception 'Payment ID is missing'; end if;
  if p_payment_method is null or p_payment_method not in ('card','mixed') then
    raise exception 'Not a card payment';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_payment_id::text, 0));

  select * into v_pay from ecr_payments where id = p_payment_id;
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
  insert into ecr_payments(id, business_id, branch_id, order_id, amount, approval_code, reference_no, confirmed_by_hand, result, created_by)
  values (p_payment_id, v_shift.business_id, v_shift.branch_id, (v->>'id')::uuid, p_amount,
          left(p_approval_code, 40), left(p_reference_no, 40), coalesce(p_by_hand, false), v, auth.uid());
  return v;
end;
$$;

-- A declined card on this machine, kept in the same list as the others
create or replace function public.ecr_declined(p_payment_id uuid, p_sale_id uuid, p_shift_id uuid, p_amount numeric, p_lines jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform card_declined(p_payment_id, p_sale_id, p_shift_id, p_amount, p_lines, null);
  update card_declines set provider = 'geidea' where id = p_payment_id and created_by = auth.uid();
end;
$$;

revoke execute on function public.ecr_order(uuid,boolean,numeric,uuid,jsonb,text,text,numeric,text,text,text,text,boolean) from public, anon;
revoke execute on function public.ecr_declined(uuid,uuid,uuid,numeric,jsonb) from public, anon;
grant  execute on function public.ecr_order(uuid,boolean,numeric,uuid,jsonb,text,text,numeric,text,text,text,text,boolean) to authenticated;
grant  execute on function public.ecr_declined(uuid,uuid,uuid,numeric,jsonb) to authenticated;
