-- =====================================================================
--  Aqiq Tech POS  —  16_refunds.sql
--  Full refunds, approved with a manager's PIN.
--   * The whole order only, and the money goes back the way it was paid.
--   * The cashier gives a reason and acknowledges the refund policy.
--   * Who asked, who approved, why and when are kept for every refund.
--  The rules start in a shop when one of its managers sets a PIN
--  (Management, Orders, "My refund PIN"). Other shops work as before.
--  Needs 14_card_payments.sql. Run once in the SQL Editor. Safe to run twice.
-- =====================================================================

-- PINs are kept scrambled. Nobody can read them, not even the owner.
create table if not exists public.manager_pins (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null,
  pin_hash    text not null,
  updated_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);
create table if not exists public.pin_failures (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null,
  created_at  timestamptz not null default now()
);
create index if not exists pin_failures_biz on public.pin_failures(business_id, created_at);
alter table public.manager_pins enable row level security;   -- no policies: only the functions below
alter table public.pin_failures enable row level security;

create table if not exists public.refunds (
  id           uuid primary key,          -- also NearPay's refund ID
  business_id  uuid not null references public.businesses(id) on delete cascade,
  branch_id    uuid not null references public.branches(id) on delete cascade,
  order_id     uuid not null references public.orders(id) on delete cascade,
  shift_id     uuid not null references public.shifts(id) on delete cascade,
  payment_id   uuid,                      -- the card payment to give back; empty when no card tap is needed
  status       text not null check (status in ('pending','unknown','done','failed')),
  cash_amount  numeric(12,2) not null,
  card_amount  numeric(12,2) not null,
  reason       text not null,
  was_made     boolean not null,
  requested_by uuid not null,             -- the cashier, who acknowledged the policy
  approved_by  uuid not null,             -- whose PIN it was
  checked_by   uuid,                      -- who settled it when NearPay gave no clear answer
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists refunds_biz on public.refunds(business_id, created_at);
create index if not exists refunds_shift on public.refunds(shift_id);
create unique index if not exists refunds_one_per_order on public.refunds(order_id) where status <> 'failed';
alter table public.refunds enable row level security;
drop policy if exists refunds_read on public.refunds;
create policy refunds_read on public.refunds for select to authenticated
  using (public.is_member(business_id, array['owner','manager','accountant']));

-- ---------- PIN ----------------------------------------------------------
create or replace function public.set_manager_pin(p_business_id uuid, p_pin text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if not is_member(p_business_id, array['owner','manager']) then
    raise exception 'Only the owner or a manager can have a refund PIN' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then raise exception 'The PIN must be 6 digits'; end if;
  if p_pin ~ '^(\d)\1{5}$' or p_pin in ('123456','654321','012345') then raise exception 'That PIN is too easy to guess'; end if;
  if exists (select 1 from manager_pins where business_id = p_business_id and user_id <> auth.uid()
              and pin_hash = crypt(p_pin, pin_hash)) then
    raise exception 'Choose a different PIN';
  end if;
  insert into manager_pins(business_id, user_id, pin_hash) values (p_business_id, auth.uid(), crypt(p_pin, gen_salt('bf', 8)))
  on conflict (business_id, user_id) do update set pin_hash = excluded.pin_hash, updated_at = now();
end;
$$;

create or replace function public.has_manager_pin(p_business_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select is_member(p_business_id) and exists (select 1 from manager_pins where business_id = p_business_id and user_id = auth.uid()) $$;

-- Whose PIN is it? {user_id} or {error}. It answers instead of raising, so that a wrong try stays counted.
create or replace function public.check_manager_pin(p_business_id uuid, p_pin text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare v_user uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('pin' || p_business_id::text, 0));
  if (select count(*) from pin_failures where business_id = p_business_id and created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('error', 'Too many wrong PINs. Try again in 15 minutes');
  end if;
  select k.user_id into v_user
    from manager_pins k
    join business_members m on m.business_id = k.business_id and m.user_id = k.user_id
                           and m.is_active and m.role in ('owner','manager')
   where k.business_id = p_business_id and k.pin_hash = crypt(coalesce(p_pin, ''), k.pin_hash) limit 1;
  if v_user is null then
    insert into pin_failures(business_id, user_id) values (p_business_id, auth.uid());
    return jsonb_build_object('error', 'Wrong manager PIN');
  end if;
  return jsonb_build_object('user_id', v_user);
end;
$$;

-- ---------- the refund ---------------------------------------------------
-- The money is back: cancel the order, and put the stock back or count it as waste
create or replace function public.complete_refund(p_refund_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_r refunds; r record;
begin
  update refunds set status = 'done', finished_at = now() where id = p_refund_id returning * into v_r;
  for r in select inventory_item_id, sum(qty_change) as q from stock_movements
            where ref_id = v_r.order_id and reason = 'sale' group by inventory_item_id having sum(qty_change) <> 0 loop
    perform move_stock(v_r.business_id, v_r.branch_id, r.inventory_item_id, -r.q, 'sale', v_r.order_id);
    if v_r.was_made then
      perform move_stock(v_r.business_id, v_r.branch_id, r.inventory_item_id, r.q, 'waste', v_r.order_id);
    end if;
  end loop;
  update orders set status = 'void', voided_at = now(), voided_by = v_r.approved_by where id = v_r.order_id;
end;
$$;

-- Checks everything before any money moves. Answers {error}, or the refund.
-- status 'pending': the app must now give back card_amount on payment_id. status 'done': no card tap was needed.
create or replace function public.start_refund(
  p_refund_id    uuid,
  p_shift_id     uuid,
  p_order_id     uuid,
  p_reason       text,
  p_was_made     boolean,
  p_acknowledged boolean,
  p_pin          text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_shift shifts; v_o orders; v_pay card_payments; v_r refunds; v_pin jsonb; v_reason text := nullif(trim(p_reason), '');
begin
  select * into v_shift from shifts where id = p_shift_id for update;
  if not found or v_shift.closed_at is not null then raise exception 'Start a session first'; end if;
  if v_shift.cashier_id is distinct from auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_reason is null then raise exception 'Choose the reason for the refund'; end if;
  if p_was_made is null then raise exception 'Say whether the order was already made'; end if;
  if p_acknowledged is not true then raise exception 'Acknowledge the refund policy first'; end if;

  select * into v_o from orders where id = p_order_id and shift_id = p_shift_id for update;
  if not found then raise exception 'Only orders from your open session can be refunded here'; end if;

  -- the same request again after a lost connection
  select * into v_r from refunds where id = p_refund_id;
  if found then
    if v_r.order_id <> p_order_id then raise exception 'Not allowed' using errcode = '42501'; end if;
    return to_jsonb(v_r);
  end if;

  if v_o.status <> 'paid' then raise exception 'This order is already cancelled or refunded'; end if;
  if v_o.payment_method = 'online' then raise exception 'Online orders can''t be refunded here'; end if;
  if exists (select 1 from refunds where order_id = v_o.id and status in ('pending','unknown')) then
    raise exception 'This order already has a refund that isn''t finished';
  end if;
  select * into v_pay from card_payments where order_id = v_o.id;
  if found and v_o.card_amount <> v_pay.amount then
    raise exception 'The card amount of this order was changed after it was paid. A manager must refund it in NearPay';
  end if;

  v_pin := check_manager_pin(v_o.business_id, p_pin);
  if v_pin ? 'error' then return v_pin; end if;

  insert into refunds(id, business_id, branch_id, order_id, shift_id, payment_id, status, cash_amount, card_amount,
                      reason, was_made, requested_by, approved_by)
  values (p_refund_id, v_o.business_id, v_o.branch_id, v_o.id, p_shift_id, v_pay.id, 'pending', v_o.cash_amount, v_o.card_amount,
          left(v_reason, 200), p_was_made, auth.uid(), (v_pin->>'user_id')::uuid);
  if v_pay.id is null then perform complete_refund(p_refund_id); end if;
  select * into v_r from refunds where id = p_refund_id;
  return to_jsonb(v_r);
end;
$$;

-- What NearPay answered: 'approved', 'failed' (nothing was given back) or 'unknown'.
-- An unknown refund is settled later by a manager's PIN, after looking in NearPay.
create or replace function public.finish_refund(p_refund_id uuid, p_result text, p_pin text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_r refunds; v_pin jsonb;
begin
  select * into v_r from refunds where id = p_refund_id for update;
  if not found or not (is_member(v_r.business_id, array['owner','manager']) or (v_r.requested_by = auth.uid() and is_member(v_r.business_id))) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_result is null or p_result not in ('approved','failed','unknown') then raise exception 'Wrong answer'; end if;
  if v_r.status in ('done','failed') then return to_jsonb(v_r); end if;
  if v_r.status = 'unknown' or p_pin is not null then
    if p_result = 'unknown' then return to_jsonb(v_r); end if;
    v_pin := check_manager_pin(v_r.business_id, p_pin);
    if v_pin ? 'error' then return v_pin; end if;
    update refunds set checked_by = (v_pin->>'user_id')::uuid where id = p_refund_id;
  end if;
  if p_result = 'approved' then perform complete_refund(p_refund_id);
  else update refunds set status = p_result, finished_at = case when p_result = 'failed' then now() end where id = p_refund_id;
  end if;
  select * into v_r from refunds where id = p_refund_id;
  return to_jsonb(v_r);
end;
$$;

-- For the cashier's Orders list
create or replace function public.session_refunds(p_shift_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_shift shifts;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.cashier_id is distinct from auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pin_ready', exists (select 1 from manager_pins where business_id = v_shift.business_id),
    'tapped', coalesce((select jsonb_agg(p.order_id) from card_payments p join orders o on o.id = p.order_id where o.shift_id = p_shift_id), '[]'),
    'refunds', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from refunds r where r.shift_id = p_shift_id and r.status <> 'failed'), '[]'));
end;
$$;

-- ---------- closing the other ways out -----------------------------------
-- In a shop with a refund PIN, "Remove items" can swap items but can't give money back.
-- An order whose refund isn't finished can't be changed, and its session can't end.
create or replace function public.trg_order_money_back()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if (new.total is distinct from old.total or new.status is distinct from old.status)
     and exists (select 1 from refunds where order_id = old.id and status in ('pending','unknown')) then
    raise exception 'This order has a refund that isn''t finished';
  end if;
  if new.total < old.total and old.status = 'paid'
     and exists (select 1 from manager_pins where business_id = old.business_id) then
    raise exception 'Money back needs a full refund with a manager PIN. Refund the order, then make a new one';
  end if;
  return new;
end;
$$;
drop trigger if exists order_money_back on public.orders;
create trigger order_money_back before update on public.orders
for each row execute function public.trg_order_money_back();

create or replace function public.trg_shift_open_refund()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.closed_at is null and new.closed_at is not null
     and exists (select 1 from refunds where shift_id = old.id and status in ('pending','unknown')) then
    raise exception 'A refund isn''t finished. Open Orders and settle it with a manager first';
  end if;
  return new;
end;
$$;
drop trigger if exists shift_open_refund on public.shifts;
create trigger shift_open_refund before update on public.shifts
for each row execute function public.trg_shift_open_refund();

revoke execute on function public.check_manager_pin(uuid,text) from public, anon, authenticated;
revoke execute on function public.complete_refund(uuid) from public, anon, authenticated;
revoke execute on function public.trg_order_money_back() from public, anon, authenticated;
revoke execute on function public.trg_shift_open_refund() from public, anon, authenticated;
revoke execute on function public.set_manager_pin(uuid,text) from public, anon;
revoke execute on function public.has_manager_pin(uuid) from public, anon;
revoke execute on function public.start_refund(uuid,uuid,uuid,text,boolean,boolean,text) from public, anon;
revoke execute on function public.finish_refund(uuid,text,text) from public, anon;
revoke execute on function public.session_refunds(uuid) from public, anon;
grant  execute on function public.set_manager_pin(uuid,text) to authenticated;
grant  execute on function public.has_manager_pin(uuid) to authenticated;
grant  execute on function public.start_refund(uuid,uuid,uuid,text,boolean,boolean,text) to authenticated;
grant  execute on function public.finish_refund(uuid,text,text) to authenticated;
grant  execute on function public.session_refunds(uuid) to authenticated;
