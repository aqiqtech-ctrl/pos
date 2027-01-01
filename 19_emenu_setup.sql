-- =====================================================================
--  Aqiq Tech POS: 19_emenu_setup.sql
--  Each business sets up its own e-menu in Management:
--  1) Pick-up, delivery or both, each with its own hours
--  2) Delivery free, with a fee, or free above an amount, and a minimum order
--  3) Items: available, pick-up only, in store only, or hidden
--  Delamo keeps what it has now: pick-up and free delivery to the park, paid by card.
--  Run once in the SQL Editor, after 18_emenu_live.sql and BEFORE the new website files. Safe to run twice.
-- =====================================================================

begin;

alter table public.products add column if not exists emenu_pickup_only boolean not null default false;

alter table public.emenu_settings
  add column if not exists pickup_on     boolean not null default true,
  add column if not exists pickup_from   time,                                  -- empty = the shop's own hours
  add column if not exists pickup_to     time,
  add column if not exists delivery_from time,
  add column if not exists delivery_to   time,
  add column if not exists delivery_fee  numeric(10,2) not null default 0 check (delivery_fee >= 0),
  add column if not exists free_over     numeric(10,2) check (free_over > 0),   -- no fee from this amount up
  add column if not exists delivery_min  numeric(10,2) not null default 0 check (delivery_min >= 0);

-- ---------- 1) Hours ---------------------------------------------------------
create or replace function public.emenu_in_hours(p_from time, p_to time, p_t time)
returns boolean language sql immutable as $$
  select case when p_from is null or p_to is null or p_from = p_to then true
              when p_from < p_to then p_t >= p_from and p_t < p_to
              else p_t >= p_from or p_t < p_to end;                             -- closes after midnight
$$;

-- is this way of receiving the order offered at this moment?
create or replace function public.emenu_way(p_branch_id uuid, p_way text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select case p_way
      when 'pickup'   then e.pickup_on and emenu_in_hours(e.pickup_from, e.pickup_to, n.t)
      when 'delivery' then e.delivery_on and e.place is not null and emenu_in_hours(e.delivery_from, e.delivery_to, n.t) end
    from emenu_settings e, lateral (select (now() at time zone business_time_zone(e.business_id))::time as t) n
   where e.branch_id = p_branch_id), false);
$$;

create or replace function public.emenu_state(p_branch_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare e emenu_settings; v_now timestamp; v_t time;
begin
  select s.* into e from emenu_settings s join branches b on b.id = s.branch_id and b.is_active
   where s.branch_id = p_branch_id and s.enabled;
  if not found or e.paused then return 'closed'; end if;
  v_now := now() at time zone business_time_zone(e.business_id);
  v_t := v_now::time;
  if not emenu_in_hours(e.opens_at, e.closes_at, v_t) then return 'closed'; end if;
  if e.break_day = extract(dow from v_now) and v_t >= e.break_from and v_t < e.break_to then return 'closed'; end if;
  if not exists (select 1 from shifts where branch_id = p_branch_id and closed_at is null) then return 'closed'; end if;
  if not (emenu_way(p_branch_id, 'pickup') or emenu_way(p_branch_id, 'delivery')) then return 'closed'; end if;
  if e.busy_until > now() then return 'busy'; end if;
  return 'open';
end $$;

-- ---------- 2) What the customer sees -------------------------------------------
-- items for pick-up only, and combos that contain one
create or replace function public.emenu_pickup_only(p_business_id uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from products where business_id = p_business_id and emenu_pickup_only
  union
  select c.combo_product_id from combo_items c join products p on p.id = c.item_product_id and p.emenu_pickup_only
   where c.business_id = p_business_id;
$$;

create or replace function public.emenu_card(p_branch_id uuid)   -- what the customer sees about a shop
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', b.id, 'store_no', b.store_no, 'name', z.name, 'name_ar', z.name_ar,
           'logo_url', e.logo_url, 'color', e.color, 'state', emenu_state(b.id),
           'opens_at', to_char(e.opens_at, 'HH24:MI'), 'closes_at', to_char(e.closes_at, 'HH24:MI'),
           'break_day', e.break_day, 'break_from', to_char(e.break_from, 'HH24:MI'), 'break_to', to_char(e.break_to, 'HH24:MI'),
           'delivery', case when e.delivery_on and e.place is not null
                            then jsonb_build_object('name', e.place, 'name_ar', coalesce(e.place_ar, e.place), 'fee', e.delivery_fee,
                                   'free_over', e.free_over, 'min', e.delivery_min, 'now', emenu_way(b.id, 'delivery'),
                                   'opens_at', to_char(e.delivery_from, 'HH24:MI'), 'closes_at', to_char(e.delivery_to, 'HH24:MI')) end,
           'pickup', case when e.pickup_on then jsonb_build_object('now', emenu_way(b.id, 'pickup'),
                                   'opens_at', to_char(e.pickup_from, 'HH24:MI'), 'closes_at', to_char(e.pickup_to, 'HH24:MI')) end)
    from emenu_settings e join branches b on b.id = e.branch_id and b.is_active join businesses z on z.id = b.business_id
   where b.id = p_branch_id and e.enabled;
$$;

create or replace function public.emenu_live(p_branch_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('state', emenu_state(b.id),
           'off', (select coalesce(jsonb_agg(x), '[]') from emenu_off(b.business_id) x),
           'pickup', emenu_way(b.id, 'pickup'), 'delivery', emenu_way(b.id, 'delivery'))
    from branches b join emenu_settings e on e.branch_id = b.id and e.enabled where b.id = p_branch_id;
$$;

create or replace function public.emenu_shop(p_branch_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m jsonb := emenu_menu(p_branch_id);
begin
  return m || jsonb_build_object(
    'shop', emenu_card(p_branch_id),
    'moyasar_key', (select moyasar_key from emenu_settings where branch_id = p_branch_id),
    'products', (select coalesce(jsonb_agg(x.v || jsonb_build_object('price', coalesce(p.emenu_price, p.price),
                                    'pickup_only', p.id in (select emenu_pickup_only(p.business_id))) order by x.n), '[]')
                   from jsonb_array_elements(m->'products') with ordinality x(v, n)
                   join products p on p.id = (x.v->>'id')::uuid));
end $$;

-- ---------- 3) Placing an order ----------------------------------------------------
create or replace function public.emenu_order(
  p_branch_id uuid, p_lines jsonb, p_name text, p_phone text, p_note text default null,
  p_delivery boolean default false, p_spot text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_state text := emenu_state(p_branch_id); e emenu_settings; v_o orders; v_id uuid;
  v_spot text := left(trim(coalesce(p_spot, '')), 120);
  v_sum numeric; v_fee numeric := 0; v_sub numeric; v_vat numeric; v_total numeric;
begin
  if v_state = 'busy' then raise exception 'We are very busy right now. Please try again in a few minutes'; end if;
  if v_state <> 'open' then raise exception 'We are not taking online orders right now'; end if;
  select * into e from emenu_settings where branch_id = p_branch_id;
  if p_delivery then
    if not emenu_way(p_branch_id, 'delivery') then raise exception 'Delivery is not available right now'; end if;
    if length(v_spot) < 3 then raise exception 'Tell us where to bring your order'; end if;
  elsif not emenu_way(p_branch_id, 'pickup') then raise exception 'Pick-up is not available right now';
  end if;

  v_id := (emenu_checkout(p_branch_id => p_branch_id, p_lines => p_lines, p_name => p_name,
                          p_phone => p_phone, p_note => p_note)->>'order_id')::uuid;
  select * into v_o from orders where id = v_id;

  if exists (select 1 from order_lines where order_id = v_id and product_id in (select emenu_off(e.business_id))) then
    raise exception 'An item in your order is no longer available';
  end if;

  if p_delivery and exists (select 1 from order_lines where order_id = v_id and product_id in (select emenu_pickup_only(e.business_id))) then
    raise exception 'An item in your order is for pick-up only';
  end if;

  -- cashier price out, e-menu price in; the add-ons stay as they are
  update order_lines l
     set unit_price = l.unit_price - p.price + p.emenu_price,
         line_total = round((l.unit_price - p.price + p.emenu_price) * l.qty, 2)
    from products p
   where l.order_id = v_id and p.id = l.product_id and p.emenu_price is not null;

  select sum(line_total) into v_sum from order_lines where order_id = v_id;
  if p_delivery then
    if v_sum < e.delivery_min then raise exception 'Your order is below the minimum for delivery'; end if;
    v_fee := case when v_sum >= e.free_over then 0 else e.delivery_fee end;
    if v_fee > 0 then   -- a line of its own, so the receipt, VAT and reports all count it
      insert into order_lines(business_id, order_id, product_id, name, name_ar, qty, unit_price, line_total)
      values (e.business_id, v_id, null, 'Delivery', 'توصيل', 1, v_fee, v_fee);
      v_sum := v_sum + v_fee;
    end if;
  end if;
  if not v_o.vat_enabled or v_o.vat_rate = 0 then
    v_sub := v_sum; v_vat := 0; v_total := v_sum;
  elsif v_o.vat_mode = 'inclusive' then
    v_total := v_sum; v_sub := round(v_sum / (1 + v_o.vat_rate / 100), 2); v_vat := v_total - v_sub;
  else
    v_sub := v_sum; v_vat := round(v_sum * v_o.vat_rate / 100, 2); v_total := v_sub + v_vat;
  end if;
  if v_total < 1 then raise exception 'The smallest online order is 1 riyal'; end if;

  update orders set subtotal = v_sub, vat_amount = v_vat, total = v_total,
         order_type = case when p_delivery then 'delivery' else 'pickup' end,
         delivery_spot = case when p_delivery then v_spot end
   where id = v_id;
  return jsonb_build_object('order_id', v_id, 'subtotal', v_sub, 'vat_amount', v_vat, 'total', v_total, 'delivery_fee', v_fee,
                            'currency', (select currency from businesses where id = e.business_id));
end $$;

-- ---------- 4) The cashier: one tap for "in store only" -------------------------------
create or replace function public.emenu_set_store_only(p_branch_id uuid, p_product_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not emenu_can_serve(p_branch_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update products set emenu_sold_out = coalesce(p_on, false)
   where id = p_product_id and business_id = (select business_id from branches where id = p_branch_id);
  if not found then raise exception 'Product not available'; end if;
end $$;

-- ---------- 5) Management -------------------------------------------------------------
-- A new e-menu starts switched off. It is switched on only after the shop's own Moyasar account is connected,
-- so one shop's customers can never pay into another shop's account.
create or replace function public.create_emenu(p_branch_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  select business_id into v_biz from branches where id = p_branch_id and is_active;
  if v_biz is null then raise exception 'Branch not found'; end if;
  perform require_member(v_biz, array['owner','manager']);
  insert into emenu_settings(branch_id, business_id, enabled) values (p_branch_id, v_biz, false) on conflict (branch_id) do nothing;
end $$;

-- Saves only what it is given; everything else stays as it is.
create or replace function public.save_emenu_settings(p_branch_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e emenu_settings; m jsonb; k text;
begin
  select * into e from emenu_settings where branch_id = p_branch_id;
  if not found then raise exception 'Online orders are not set up for this branch'; end if;
  perform require_member(e.business_id, array['owner','manager']);

  m := to_jsonb(e);
  -- moyasar_key and "enabled" are not in this list on purpose: they decide where the money goes
  foreach k in array array['logo_url','color','opens_at','closes_at','break_day','break_from','break_to','pickup_on','pickup_from','pickup_to',
                           'delivery_on','delivery_from','delivery_to','place','place_ar','delivery_fee','free_over','delivery_min'] loop
    if p ? k then m := m || jsonb_build_object(k, nullif(trim(p->>k), '')); end if;
  end loop;

  if (m->>'opens_at' is null) <> (m->>'closes_at' is null) or (m->>'pickup_from' is null) <> (m->>'pickup_to' is null)
     or (m->>'delivery_from' is null) <> (m->>'delivery_to' is null) then
    raise exception 'Write both the start and the end time, or leave both empty';
  end if;
  if m->>'break_day' is not null and (m->>'break_from' is null or m->>'break_to' is null) then
    raise exception 'Write when the break starts and ends';
  end if;
  if not coalesce((m->>'pickup_on')::boolean, false) and not coalesce((m->>'delivery_on')::boolean, false) then
    raise exception 'Choose pick-up, delivery or both';
  end if;
  if coalesce((m->>'delivery_on')::boolean, false) and m->>'place' is null then raise exception 'Write the delivery place'; end if;
  if m->>'logo_url' !~ '^https://' then raise exception 'The logo link must start with https://'; end if;

  update emenu_settings set
    logo_url = m->>'logo_url', color = m->>'color',
    opens_at = (m->>'opens_at')::time, closes_at = (m->>'closes_at')::time,
    break_day = (m->>'break_day')::smallint, break_from = (m->>'break_from')::time, break_to = (m->>'break_to')::time,
    pickup_on = coalesce((m->>'pickup_on')::boolean, false), pickup_from = (m->>'pickup_from')::time, pickup_to = (m->>'pickup_to')::time,
    delivery_on = coalesce((m->>'delivery_on')::boolean, false), delivery_from = (m->>'delivery_from')::time, delivery_to = (m->>'delivery_to')::time,
    place = m->>'place', place_ar = m->>'place_ar',
    delivery_fee = coalesce((m->>'delivery_fee')::numeric, 0), free_over = (m->>'free_over')::numeric, delivery_min = coalesce((m->>'delivery_min')::numeric, 0)
  where branch_id = p_branch_id;
end $$;

-- ---------- 6) Who may call what -----------------------------------------------------------
revoke execute on function public.emenu_in_hours(time, time, time), public.emenu_way(uuid, text), public.emenu_pickup_only(uuid),
  public.emenu_set_store_only(uuid, uuid, boolean), public.create_emenu(uuid) from public, anon, authenticated;
grant execute on function public.emenu_set_store_only(uuid, uuid, boolean), public.create_emenu(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: both shops with pickup = true, delivery = true, fee = 0 --------------------
select b.store_no, z.name as shop, public.emenu_state(b.id) as status_now, e.pickup_on as pickup, e.delivery_on as delivery,
       e.place, e.delivery_fee as fee, e.delivery_min as minimum
  from public.emenu_settings e join public.branches b on b.id = e.branch_id join public.businesses z on z.id = b.business_id
 where e.enabled order by 1 desc;
