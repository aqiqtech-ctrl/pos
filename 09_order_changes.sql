-- =====================================================================
--  Aqiq Tech POS  —  09_order_changes.sql
--  1) Order numbers like 262790: year (26) + day (27) + a count from 90
--  2) The cashier can add or return items on an order already paid
--  3) A product can be on the cashier menu, the e-menu, or both
--  Run once in the SQL Editor, BEFORE uploading the new website files.
--  Safe on a database with data: old orders keep their numbers. Safe to run twice.
-- =====================================================================

-- ---------- 1) Order numbers -------------------------------------------
-- Every order takes its number from order_counters, so this one trigger
-- covers the cashier and any function that uses the same counter.
-- The day now changes at midnight in Riyadh (it was 3:00 AM before).
alter table public.order_counters add column if not exists seq int;

create or replace function public.trg_order_number()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare c_first constant int := 90;   -- the first order of the day
begin
  if tg_op = 'INSERT' then
    new.day := (now() at time zone 'Asia/Riyadh')::date;
    new.seq := c_first;
  elsif new.last_no is distinct from old.last_no then
    -- a day that began with the old 1, 2, 3 numbering carries on from its count
    new.seq := coalesce(old.seq, c_first - 1 + old.last_no) + 1;
  else
    return new;
  end if;
  new.last_no := (to_char(new.day, 'YYDD') || new.seq)::int;
  return new;
end;
$$;
revoke execute on function public.trg_order_number() from public, anon, authenticated;

drop trigger if exists order_number on public.order_counters;
create trigger order_number before insert or update on public.order_counters
for each row execute function public.trg_order_number();

-- ---------- 2) Changing a paid order -----------------------------------
alter table public.orders add column if not exists changed_at timestamptz;

-- one row per change: what came back, what was added, why, who, how much
create table if not exists public.order_changes (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  branch_id    uuid not null references public.branches(id) on delete restrict,
  order_id     uuid not null references public.orders(id) on delete cascade,
  shift_id     uuid references public.shifts(id) on delete set null,
  returned     jsonb not null default '[]'::jsonb,   -- [{name, qty, amount}]
  added        jsonb not null default '[]'::jsonb,
  reason       text,
  was_made     boolean,                              -- returned after it was prepared
  old_total    numeric(12,2) not null,
  new_total    numeric(12,2) not null,
  cash_change  numeric(12,2) not null default 0,     -- + collected, - given back
  card_change  numeric(12,2) not null default 0,
  created_by   uuid,
  created_at   timestamptz not null default now()
);
create index if not exists order_changes_order on public.order_changes(order_id);
create index if not exists order_changes_biz on public.order_changes(business_id, created_at);
alter table public.order_changes enable row level security;
drop policy if exists order_changes_read on public.order_changes;
create policy order_changes_read on public.order_changes for select to authenticated
  using (public.is_member(business_id, array['owner','manager','accountant']));
-- no write policy: rows come only from change_order()

-- Stock for a returned product. Not made yet: back on the shelf.
-- Already made: the sale is undone and the same amount is written off as waste.
create or replace function public.return_product_stock(
  p_business_id uuid, p_branch_id uuid, p_product_id uuid, p_qty numeric,
  p_order_id uuid, p_was_made boolean, p_depth int default 0
) returns void
language plpgsql security definer set search_path = public
as $$
declare r record;
begin
  if p_depth > 3 then return; end if;
  for r in select inventory_item_id, qty from recipes where product_id = p_product_id loop
    perform move_stock(p_business_id, p_branch_id, r.inventory_item_id, r.qty * p_qty, 'sale', p_order_id);
    if p_was_made then
      perform move_stock(p_business_id, p_branch_id, r.inventory_item_id, -r.qty * p_qty, 'waste', p_order_id);
    end if;
  end loop;
  for r in select item_product_id, qty from combo_items where combo_product_id = p_product_id loop
    perform return_product_stock(p_business_id, p_branch_id, r.item_product_id, r.qty * p_qty, p_order_id, p_was_made, p_depth + 1);
  end loop;
end;
$$;
revoke execute on function public.return_product_stock(uuid,uuid,uuid,numeric,uuid,boolean,int) from public, anon, authenticated;

-- The cashier's own orders in the session that is open now, newest first
create or replace function public.session_orders(p_shift_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_shift shifts;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.closed_at is not null then raise exception 'This session has ended'; end if;
  if v_shift.cashier_id <> auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status,
      'order_type', o.order_type, 'payment_method', o.payment_method,
      'vat_enabled', o.vat_enabled, 'vat_rate', o.vat_rate, 'vat_mode', o.vat_mode,
      'subtotal', o.subtotal, 'vat_amount', o.vat_amount, 'total', o.total,
      'cash_amount', o.cash_amount, 'card_amount', o.card_amount, 'changed_at', o.changed_at,
      'customer', (select coalesce(c.name, c.phone) from customers c where c.id = o.customer_id),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', l.id, 'name', l.name, 'name_ar', l.name_ar, 'qty', l.qty, 'unit', l.unit_price, 'note', l.note,
                  'addons', (select coalesce(jsonb_agg(a.name), '[]') from order_line_addons a where a.order_line_id = l.id))
                  order by l.name), '[]') from order_lines l where l.order_id = o.id))
      order by o.created_at desc)
    from (select * from orders
           where shift_id = p_shift_id and payment_method <> 'online' and status in ('paid','void')
           order by created_at desc limit 200) o), '[]'::jsonb);
end;
$$;

-- p_returns: [{"line_id": "...", "qty": 1}]
-- p_lines:   new items, same shape as create_order()
-- p_method:  'cash' or 'card' for the difference. Money goes back the way it was paid.
create or replace function public.change_order(
  p_shift_id       uuid,
  p_order_id       uuid,
  p_expected_total numeric,          -- the total the cashier saw; stops the same change being saved twice
  p_returns        jsonb   default '[]',
  p_lines          jsonb   default '[]',
  p_method         text    default 'cash',
  p_reason         text    default null,
  p_was_made       boolean default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_shift shifts; v_o orders; v_x jsonb; v_l order_lines; v_prod products; v_addon record;
  v_line_id uuid; v_qty numeric; v_unit numeric; v_amt numeric;
  v_returned jsonb := '[]'; v_added jsonb := '[]';
  v_sum numeric; v_sub numeric; v_vat numeric; v_total numeric; v_delta numeric; v_back numeric;
  v_cash numeric := 0; v_card numeric := 0; v_left int; v_reason text := nullif(trim(p_reason), '');
begin
  p_returns := coalesce(p_returns, '[]'); p_lines := coalesce(p_lines, '[]');
  if jsonb_typeof(p_returns) <> 'array' or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_returns) + jsonb_array_length(p_lines) = 0 then
    raise exception 'Nothing to change';
  end if;
  if p_method is null or p_method not in ('cash','card') then raise exception 'Choose cash or card'; end if;

  -- locking the shift means it can't be closed while money is moving
  select * into v_shift from shifts where id = p_shift_id for update;
  if not found or v_shift.closed_at is not null then raise exception 'Start a session first'; end if;
  if v_shift.cashier_id <> auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select * into v_o from orders where id = p_order_id and shift_id = p_shift_id for update;
  if not found then raise exception 'Only orders from your open session can be changed'; end if;
  if v_o.status <> 'paid' then raise exception 'This order is cancelled'; end if;
  if v_o.payment_method = 'online' then raise exception 'Online orders can''t be changed here'; end if;
  if v_o.total is distinct from p_expected_total then
    raise exception 'This order was already changed. Open it again to see it as it is now';
  end if;

  -- returns
  if jsonb_array_length(p_returns) > 0 and v_reason is null then raise exception 'Choose the reason for the return'; end if;
  if jsonb_array_length(p_returns) > 0 and p_was_made is null then raise exception 'Say whether the items were already made'; end if;
  for v_x in select * from jsonb_array_elements(p_returns) loop
    v_qty := (v_x->>'qty')::numeric;
    select * into v_l from order_lines where id = (v_x->>'line_id')::uuid and order_id = v_o.id;
    if not found then raise exception 'That item is not on this order'; end if;
    if v_qty is null or v_qty <= 0 or v_qty > v_l.qty then raise exception 'You can return up to % of %', trim_scale(v_l.qty), v_l.name; end if;

    v_amt := v_l.line_total - round(v_l.unit_price * (v_l.qty - v_qty), 2);
    v_returned := v_returned || jsonb_build_object('name', v_l.name, 'name_ar', v_l.name_ar, 'qty', v_qty, 'amount', v_amt);

    if v_l.product_id is not null then
      perform return_product_stock(v_o.business_id, v_o.branch_id, v_l.product_id, v_qty, v_o.id, p_was_made);
    end if;
    for v_addon in
      select ar.inventory_item_id, ar.qty from order_line_addons la
        join addon_recipes ar on ar.addon_id = la.addon_id where la.order_line_id = v_l.id
    loop
      perform move_stock(v_o.business_id, v_o.branch_id, v_addon.inventory_item_id, v_addon.qty * v_qty, 'sale', v_o.id);
      if p_was_made then
        perform move_stock(v_o.business_id, v_o.branch_id, v_addon.inventory_item_id, -v_addon.qty * v_qty, 'waste', v_o.id);
      end if;
    end loop;

    if v_qty = v_l.qty then delete from order_lines where id = v_l.id;
    else update order_lines set qty = qty - v_qty, line_total = round(unit_price * (qty - v_qty), 2) where id = v_l.id;
    end if;
  end loop;

  -- new items, priced from the menu exactly like a new order
  for v_x in select * from jsonb_array_elements(p_lines) loop
    v_qty := coalesce((v_x->>'qty')::numeric, 1);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;
    select * into v_prod from products
     where id = (v_x->>'product_id')::uuid and business_id = v_o.business_id and is_active;
    if not found then raise exception 'Product not available: %', v_x->>'product_id'; end if;

    v_unit := v_prod.price;
    v_line_id := gen_random_uuid();
    insert into order_lines(id, business_id, order_id, product_id, name, name_ar, qty, unit_price, line_total, note)
    values (v_line_id, v_o.business_id, v_o.id, v_prod.id, v_prod.name, v_prod.name_ar, v_qty, 0, 0, v_x->>'note');
    for v_addon in
      select a.id, a.name, a.name_ar, coalesce(pa.price_override, a.price) as price
        from jsonb_array_elements_text(coalesce(v_x->'addon_ids', '[]'::jsonb)) x(addon_id)
        join addon_options a   on a.id = x.addon_id::uuid and a.is_active
        join product_addons pa on pa.addon_id = a.id and pa.product_id = v_prod.id
    loop
      v_unit := v_unit + v_addon.price;
      insert into order_line_addons(business_id, order_line_id, addon_id, name, name_ar, price)
      values (v_o.business_id, v_line_id, v_addon.id, v_addon.name, v_addon.name_ar, v_addon.price);
      perform move_stock(v_o.business_id, v_o.branch_id, ar.inventory_item_id, -ar.qty * v_qty, 'sale', v_o.id)
         from addon_recipes ar where ar.addon_id = v_addon.id;
    end loop;
    update order_lines set unit_price = v_unit, line_total = round(v_unit * v_qty, 2) where id = v_line_id;
    v_added := v_added || jsonb_build_object('name', v_prod.name, 'name_ar', v_prod.name_ar, 'qty', v_qty, 'amount', round(v_unit * v_qty, 2));
    perform deduct_product_stock(v_o.business_id, v_o.branch_id, v_prod.id, v_qty, v_o.id);
  end loop;

  -- totals again, with the VAT this order was sold with
  select coalesce(sum(line_total), 0), count(*) into v_sum, v_left from order_lines where order_id = v_o.id;
  if not v_o.vat_enabled or v_o.vat_rate = 0 then
    v_sub := v_sum; v_vat := 0; v_total := v_sum;
  elsif v_o.vat_mode = 'inclusive' then
    v_total := v_sum; v_sub := round(v_sum / (1 + v_o.vat_rate / 100), 2); v_vat := v_total - v_sub;
  else
    v_sub := v_sum; v_vat := round(v_sum * v_o.vat_rate / 100, 2); v_total := v_sub + v_vat;
  end if;

  v_delta := v_total - v_o.total;
  if v_delta > 0 then
    if p_method = 'cash' then v_cash := v_delta; else v_card := v_delta; end if;
  elsif v_delta < 0 then
    v_back := -v_delta;   -- never more cash back than was paid in cash, same for card
    if p_method = 'cash' then v_cash := -least(v_back, v_o.cash_amount); v_card := -(v_back + v_cash);
    else                      v_card := -least(v_back, v_o.card_amount); v_cash := -(v_back + v_card); end if;
  end if;

  update orders
     set subtotal = v_sub, vat_amount = v_vat, total = v_total,
         cash_amount = v_o.cash_amount + v_cash, card_amount = v_o.card_amount + v_card,
         payment_method = case when v_left = 0 then v_o.payment_method
                               when v_o.card_amount + v_card <= 0 then 'cash'
                               when v_o.cash_amount + v_cash <= 0 then 'card' else 'mixed' end,
         changed_at = now(),
         status    = case when v_left = 0 then 'void' else status end,      -- everything came back
         voided_at = case when v_left = 0 then now() else voided_at end,
         voided_by = case when v_left = 0 then auth.uid() else voided_by end
   where id = v_o.id
   returning * into v_o;

  insert into order_changes(business_id, branch_id, order_id, shift_id, returned, added, reason, was_made,
                            old_total, new_total, cash_change, card_change, created_by)
  values (v_o.business_id, v_o.branch_id, v_o.id, p_shift_id, v_returned, v_added,
          case when jsonb_array_length(v_returned) > 0 then left(v_reason, 200) end,
          case when jsonb_array_length(v_returned) > 0 then p_was_made end,
          p_expected_total, v_total, v_cash, v_card, auth.uid());

  return jsonb_build_object('order_no', v_o.order_no, 'status', v_o.status, 'total', v_total,
                            'cash_change', v_cash, 'card_change', v_card);
end;
$$;

revoke execute on function public.session_orders(uuid) from public, anon;
revoke execute on function public.change_order(uuid,uuid,numeric,jsonb,jsonb,text,text,boolean) from public, anon;
grant  execute on function public.session_orders(uuid) to authenticated;
grant  execute on function public.change_order(uuid,uuid,numeric,jsonb,jsonb,text,text,boolean) to authenticated;

-- ---------- 3) Cashier menu separate from the e-menu --------------------
-- show_on_emenu already exists; this is the same switch for the cashier screen
alter table public.products add column if not exists show_on_pos boolean not null default true;

notify pgrst, 'reload schema';

-- ---------- Check -------------------------------------------------------
-- Functions that create orders. "yes" means they get the new numbers.
select p.proname as function_that_creates_orders,
       case when p.prosrc ilike '%order_counters%' then 'yes' else 'NO - tell Claude' end as uses_new_numbers
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prosrc ilike '%insert into%orders(%';
