-- =====================================================================
--  Aqiq Tech POS  —  02_logic.sql
--  Business logic lives in the database: prices, VAT, order numbers,
--  stock movements and shift cash are all computed here, never trusted
--  from the browser.
-- =====================================================================

-- ---------- Membership helpers (used by RLS and functions) -------------

create or replace function public.is_member(p_business_id uuid, p_roles text[] default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id
      and m.user_id = auth.uid()
      and (p_roles is null or m.role = any(p_roles))
  );
$$;

create or replace function public.require_member(p_business_id uuid, p_roles text[] default null)
returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_member(p_business_id, p_roles) then
    raise exception 'Not allowed for this business' using errcode = '42501';
  end if;
end;
$$;

-- ---------- Sign-up: create a business with its main branch ------------

create or replace function public.create_business(
  p_name          text,
  p_business_type text    default 'restaurant',
  p_name_ar       text    default null,
  p_main_branch   text    default 'Main branch',
  p_vat_enabled   boolean default true,
  p_vat_rate      numeric default 15,
  p_vat_mode      text    default 'inclusive',
  p_owner_name    text    default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;

  insert into businesses(name, name_ar, business_type, vat_enabled, vat_rate, vat_mode)
  values (p_name, p_name_ar, p_business_type, p_vat_enabled, p_vat_rate, p_vat_mode)
  returning id into v_id;

  insert into business_members(business_id, user_id, role, full_name)
  values (v_id, auth.uid(), 'owner', p_owner_name);

  insert into branches(business_id, name, is_main) values (v_id, p_main_branch, true);
  return v_id;
end;
$$;

-- ---------- Stock -------------------------------------------------------

-- Single place every stock change goes through
create or replace function public.move_stock(
  p_business_id uuid, p_branch_id uuid, p_item_id uuid,
  p_qty_change numeric, p_reason text, p_ref_id uuid default null
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_qty_change = 0 then return; end if;

  insert into branch_stock(business_id, branch_id, inventory_item_id, qty, updated_at)
  values (p_business_id, p_branch_id, p_item_id, p_qty_change, now())
  on conflict (branch_id, inventory_item_id)
  do update set qty = branch_stock.qty + excluded.qty, updated_at = now();

  insert into stock_movements(business_id, branch_id, inventory_item_id, qty_change, reason, ref_id, created_by)
  values (p_business_id, p_branch_id, p_item_id, p_qty_change, p_reason, p_ref_id, auth.uid());
end;
$$;

-- Manual count / waste from the back office
create or replace function public.adjust_stock(
  p_branch_id uuid, p_item_id uuid, p_qty_change numeric, p_reason text default 'adjustment'
) returns void
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid;
begin
  select business_id into v_biz from branches where id = p_branch_id;
  perform require_member(v_biz, array['owner','manager']);
  if p_reason not in ('adjustment','waste') then
    raise exception 'Reason must be adjustment or waste';
  end if;
  perform move_stock(v_biz, p_branch_id, p_item_id, p_qty_change, p_reason, null);
end;
$$;

-- Purchase lines put stock in (and take it back out if edited or deleted),
-- and keep the purchase total in sync.
create or replace function public.trg_purchase_lines()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_branch uuid; v_pid uuid;
begin
  v_pid := coalesce(new.purchase_id, old.purchase_id);
  select branch_id into v_branch from purchases where id = v_pid;

  if tg_op in ('UPDATE','DELETE') then
    perform move_stock(old.business_id, v_branch, old.inventory_item_id, -old.qty, 'purchase', old.purchase_id);
  end if;
  if tg_op in ('INSERT','UPDATE') then
    perform move_stock(new.business_id, v_branch, new.inventory_item_id, new.qty, 'purchase', new.purchase_id);
  end if;

  update purchases p
     set total = coalesce((select sum(line_total) from purchase_lines where purchase_id = v_pid), 0)
   where p.id = v_pid;
  return null;
end;
$$;

create trigger purchase_lines_stock
after insert or update or delete on public.purchase_lines
for each row execute function public.trg_purchase_lines();

-- Deduct what one product uses (recurses into combo items)
create or replace function public.deduct_product_stock(
  p_business_id uuid, p_branch_id uuid, p_product_id uuid, p_qty numeric,
  p_order_id uuid, p_sign int default -1, p_depth int default 0
) returns void
language plpgsql security definer set search_path = public
as $$
declare r record;
begin
  if p_depth > 3 then return; end if;  -- guard against a combo inside itself

  for r in select inventory_item_id, qty from recipes where product_id = p_product_id loop
    perform move_stock(p_business_id, p_branch_id, r.inventory_item_id,
                       p_sign * r.qty * p_qty, case when p_sign < 0 then 'sale' else 'void' end, p_order_id);
  end loop;

  for r in select item_product_id, qty from combo_items where combo_product_id = p_product_id loop
    perform deduct_product_stock(p_business_id, p_branch_id, r.item_product_id,
                                 r.qty * p_qty, p_order_id, p_sign, p_depth + 1);
  end loop;
end;
$$;

-- ---------- Shifts ------------------------------------------------------

create or replace function public.open_shift(p_branch_id uuid, p_opening_cash numeric default 0)
returns public.shifts
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid; v_shift shifts;
begin
  select business_id into v_biz from branches where id = p_branch_id and is_active;
  if v_biz is null then raise exception 'Branch not found'; end if;
  perform require_member(v_biz);

  -- reuse an already open shift for this cashier instead of failing
  select * into v_shift from shifts where cashier_id = auth.uid() and closed_at is null;
  if found then
    if v_shift.branch_id <> p_branch_id then
      raise exception 'You already have an open shift at another branch. Close it first.';
    end if;
    return v_shift;
  end if;

  insert into shifts(business_id, branch_id, cashier_id, opening_cash)
  values (v_biz, p_branch_id, auth.uid(), coalesce(p_opening_cash, 0))
  returning * into v_shift;
  return v_shift;
end;
$$;

create or replace function public.close_shift(p_shift_id uuid, p_closing_cash numeric, p_notes text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_shift shifts; v_cash numeric; v_card numeric; v_count int; v_expected numeric;
begin
  select * into v_shift from shifts where id = p_shift_id for update;
  if not found then raise exception 'Shift not found'; end if;
  if v_shift.closed_at is not null then raise exception 'Shift already closed'; end if;
  if v_shift.cashier_id <> auth.uid() and not is_member(v_shift.business_id, array['owner','manager']) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select coalesce(sum(cash_amount),0), coalesce(sum(card_amount),0), count(*)
    into v_cash, v_card, v_count
    from orders where shift_id = p_shift_id and status = 'paid';

  v_expected := v_shift.opening_cash + v_cash;

  update shifts
     set closed_at = now(), closing_cash = p_closing_cash,
         expected_cash = v_expected, notes = p_notes
   where id = p_shift_id;

  return jsonb_build_object(
    'orders', v_count, 'cash_sales', v_cash, 'card_sales', v_card,
    'opening_cash', v_shift.opening_cash, 'expected_cash', v_expected,
    'closing_cash', p_closing_cash, 'difference', p_closing_cash - v_expected);
end;
$$;

-- ---------- Orders ------------------------------------------------------
-- p_lines: [{"product_id": "...", "qty": 2, "addon_ids": ["..."], "note": "no salt"}]
create or replace function public.create_order(
  p_shift_id       uuid,
  p_lines          jsonb,
  p_order_type     text    default 'takeaway',
  p_payment_method text    default 'cash',
  p_card_amount    numeric default null,   -- only for 'mixed'
  p_customer_phone text    default null,
  p_customer_name  text    default null,
  p_note           text    default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_shift shifts; v_biz businesses;
  v_order_id uuid := gen_random_uuid();
  v_no int; v_line jsonb; v_prod products; v_addon record;
  v_line_id uuid; v_qty numeric; v_unit numeric;
  v_sum numeric := 0; v_subtotal numeric; v_vat numeric; v_total numeric;
  v_cash numeric; v_card numeric; v_customer uuid;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.closed_at is not null then
    raise exception 'Open a shift before selling';
  end if;
  if v_shift.cashier_id <> auth.uid() then
    raise exception 'This shift belongs to another cashier' using errcode = '42501';
  end if;
  select * into v_biz from businesses where id = v_shift.business_id;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Order is empty';
  end if;

  -- next order number for this branch today
  insert into order_counters(branch_id, day, last_no) values (v_shift.branch_id, current_date, 1)
  on conflict (branch_id, day) do update set last_no = order_counters.last_no + 1
  returning last_no into v_no;

  if nullif(trim(p_customer_phone), '') is not null then
    insert into customers(business_id, phone, name) values (v_biz.id, trim(p_customer_phone), p_customer_name)
    on conflict (business_id, phone) do update set name = coalesce(excluded.name, customers.name)
    returning id into v_customer;
  end if;

  -- header first with zero totals; updated below once lines are priced
  insert into orders(id, business_id, branch_id, shift_id, order_no, order_type, customer_id,
                     vat_enabled, vat_rate, vat_mode, subtotal, vat_amount, total,
                     payment_method, note, created_by)
  values (v_order_id, v_biz.id, v_shift.branch_id, v_shift.id, v_no, p_order_type, v_customer,
          v_biz.vat_enabled, v_biz.vat_rate, v_biz.vat_mode, 0, 0, 0,
          p_payment_method, p_note, auth.uid());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := coalesce((v_line->>'qty')::numeric, 1);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;

    select * into v_prod from products
     where id = (v_line->>'product_id')::uuid and business_id = v_biz.id and is_active;
    if not found then raise exception 'Product not available: %', v_line->>'product_id'; end if;

    v_unit := v_prod.price;
    v_line_id := gen_random_uuid();
    insert into order_lines(id, business_id, order_id, product_id, name, name_ar, qty, unit_price, line_total, note)
    values (v_line_id, v_biz.id, v_order_id, v_prod.id, v_prod.name, v_prod.name_ar, v_qty, 0, 0, v_line->>'note');

    -- add-ons: only ones linked to this product; price from the DB
    for v_addon in
      select a.id, a.name, a.name_ar, coalesce(pa.price_override, a.price) as price
        from jsonb_array_elements_text(coalesce(v_line->'addon_ids', '[]'::jsonb)) x(addon_id)
        join addon_options a  on a.id = x.addon_id::uuid and a.is_active
        join product_addons pa on pa.addon_id = a.id and pa.product_id = v_prod.id
    loop
      v_unit := v_unit + v_addon.price;
      insert into order_line_addons(business_id, order_line_id, addon_id, name, name_ar, price)
      values (v_biz.id, v_line_id, v_addon.id, v_addon.name, v_addon.name_ar, v_addon.price);

      perform move_stock(v_biz.id, v_shift.branch_id, ar.inventory_item_id, -ar.qty * v_qty, 'sale', v_order_id)
         from addon_recipes ar where ar.addon_id = v_addon.id;
    end loop;

    update order_lines set unit_price = v_unit, line_total = round(v_unit * v_qty, 2) where id = v_line_id;
    v_sum := v_sum + round(v_unit * v_qty, 2);

    perform deduct_product_stock(v_biz.id, v_shift.branch_id, v_prod.id, v_qty, v_order_id);
  end loop;

  -- VAT
  if not v_biz.vat_enabled or v_biz.vat_rate = 0 then
    v_subtotal := v_sum; v_vat := 0; v_total := v_sum;
  elsif v_biz.vat_mode = 'inclusive' then
    v_total := v_sum;
    v_subtotal := round(v_sum / (1 + v_biz.vat_rate / 100), 2);
    v_vat := v_total - v_subtotal;
  else
    v_subtotal := v_sum;
    v_vat := round(v_sum * v_biz.vat_rate / 100, 2);
    v_total := v_subtotal + v_vat;
  end if;

  -- payment split
  if p_payment_method = 'cash' then
    v_cash := v_total; v_card := 0;
  elsif p_payment_method in ('card','online') then
    v_cash := 0; v_card := v_total;
  elsif p_payment_method = 'mixed' then
    v_card := coalesce(p_card_amount, 0);
    if v_card < 0 or v_card > v_total then raise exception 'Card amount must be between 0 and the total'; end if;
    v_cash := v_total - v_card;
  else
    raise exception 'Unknown payment method %', p_payment_method;
  end if;

  update orders
     set subtotal = v_subtotal, vat_amount = v_vat, total = v_total,
         cash_amount = v_cash, card_amount = v_card
   where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id, 'order_no', v_no, 'subtotal', v_subtotal,
    'vat_amount', v_vat, 'total', v_total, 'cash_amount', v_cash, 'card_amount', v_card,
    'created_at', now());
end;
$$;

-- Void an order (owner/manager) and put the stock back
create or replace function public.void_order(p_order_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_order orders; r record;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  perform require_member(v_order.business_id, array['owner','manager']);
  if v_order.status = 'void' then return; end if;

  for r in select inventory_item_id, sum(qty_change) as q
             from stock_movements where ref_id = p_order_id and reason = 'sale'
            group by inventory_item_id loop
    perform move_stock(v_order.business_id, v_order.branch_id, r.inventory_item_id, -r.q, 'void', p_order_id);
  end loop;

  update orders set status = 'void', voided_at = now(), voided_by = auth.uid() where id = p_order_id;
end;
$$;

-- ---------- Alerts & reports -------------------------------------------

-- Items at or below their alert level, per branch (shown to the cashier)
create or replace view public.v_low_stock with (security_invoker = true) as
select bs.business_id, bs.branch_id, i.id as inventory_item_id, i.name, i.name_ar, i.brand, i.unit,
       bs.qty, i.low_stock_threshold
  from public.branch_stock bs
  join public.inventory_items i on i.id = bs.inventory_item_id
 where i.is_active and i.low_stock_threshold > 0 and bs.qty <= i.low_stock_threshold;

-- Suggested reorder: average daily use over the last N days x days to cover, minus stock on hand
create or replace function public.reorder_suggestions(
  p_branch_id uuid, p_days_to_cover int default 2, p_lookback_days int default 14
) returns table (inventory_item_id uuid, name text, brand text, unit text,
                 on_hand numeric, avg_daily_use numeric, suggested_qty numeric)
language plpgsql stable security definer set search_path = public
as $$
declare v_biz uuid;
begin
  select business_id into v_biz from branches where id = p_branch_id;
  perform require_member(v_biz, array['owner','manager']);

  return query
  with used as (
    select m.inventory_item_id, -sum(m.qty_change) / greatest(p_lookback_days, 1) as per_day
      from stock_movements m
     where m.branch_id = p_branch_id and m.reason in ('sale','void')
       and m.created_at >= now() - make_interval(days => p_lookback_days)
     group by m.inventory_item_id
  )
  select i.id, i.name, i.brand, i.unit,
         coalesce(bs.qty, 0),
         round(coalesce(u.per_day, 0), 2),
         greatest(ceil(coalesce(u.per_day, 0) * p_days_to_cover - coalesce(bs.qty, 0)), 0)
    from inventory_items i
    left join branch_stock bs on bs.inventory_item_id = i.id and bs.branch_id = p_branch_id
    left join used u on u.inventory_item_id = i.id
   where i.business_id = v_biz and i.is_active
   order by 7 desc, i.name;
end;
$$;

-- Sales summary for a branch and date range: totals, by order type, best and worst sellers
create or replace function public.sales_summary(p_branch_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_biz uuid; v jsonb;
begin
  select business_id into v_biz from branches where id = p_branch_id;
  perform require_member(v_biz, array['owner','manager']);

  with o as (
    select * from orders
     where branch_id = p_branch_id and status = 'paid'
       and created_at >= p_from and created_at < p_to + 1
  ), items as (
    select l.name, sum(l.qty) as qty, sum(l.line_total) as sales
      from order_lines l join o on o.id = l.order_id
     group by l.name
  )
  select jsonb_build_object(
    'orders',     (select count(*) from o),
    'total',      (select coalesce(sum(total),0) from o),
    'vat',        (select coalesce(sum(vat_amount),0) from o),
    'cash',       (select coalesce(sum(cash_amount),0) from o),
    'card',       (select coalesce(sum(card_amount),0) from o),
    'by_type',    (select coalesce(jsonb_object_agg(order_type, n), '{}') from
                     (select order_type, count(*) n from o group by order_type) t),
    'top_items',  (select coalesce(jsonb_agg(x), '[]') from
                     (select * from items order by qty desc limit 10) x),
    'least_items',(select coalesce(jsonb_agg(x), '[]') from
                     (select * from items order by qty asc limit 10) x)
  ) into v;
  return v;
end;
$$;
