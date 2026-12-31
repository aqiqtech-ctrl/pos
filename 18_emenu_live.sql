-- =====================================================================
--  Aqiq Tech POS: 18_emenu_live.sql
--  The customer e-menu, ready for real orders:
--  1) Each shop has its logo, hours, and a status: open, busy or closed
--  2) The e-menu can have its own price, and an item can be off on the e-menu only
--  3) Free delivery to one place (Al-Defaa Park), or pick-up
--  4) Each shop can have its own Moyasar account
--  It adds new functions around the ones you have. The cashier's own sales are not touched.
--  Run once in the SQL Editor, BEFORE uploading the new website files. Safe to run twice.
-- =====================================================================

begin;

-- ---------- 1) New fields -----------------------------------------------
alter table public.products
  add column if not exists emenu_price    numeric(10,2) check (emenu_price >= 0),  -- empty = same as the cashier price
  add column if not exists emenu_sold_out boolean not null default false;          -- off on the e-menu only

alter table public.orders add column if not exists delivery_spot text;             -- "near the main gate, white car"

alter table public.emenu_settings
  add column if not exists logo_url    text,
  add column if not exists color       text check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists opens_at    time,                      -- both empty = open 24 hours
  add column if not exists closes_at   time,                      -- may be after midnight, like 03:00
  add column if not exists break_day   smallint check (break_day between 0 and 6),  -- 0 Sunday ... 5 Friday
  add column if not exists break_from  time,
  add column if not exists break_to    time,
  add column if not exists paused      boolean not null default false,              -- closed by hand
  add column if not exists busy_until  timestamptz,
  add column if not exists delivery_on boolean not null default false,
  add column if not exists place       text,
  add column if not exists place_ar    text,
  add column if not exists moyasar_key text check (moyasar_key ~ '^pk_(test|live)_');  -- the public key only, never sk_

-- ---------- 2) Open, busy or closed ---------------------------------------
-- Open needs all of these: online orders switched on, inside the hours, and a cashier session open.
create or replace function public.emenu_state(p_branch_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare e emenu_settings; v_now timestamp; v_t time;
begin
  select s.* into e from emenu_settings s join branches b on b.id = s.branch_id and b.is_active
   where s.branch_id = p_branch_id and s.enabled;
  if not found or e.paused then return 'closed'; end if;
  v_now := now() at time zone business_time_zone(e.business_id);
  v_t := v_now::time;
  if e.opens_at is not null and e.closes_at is not null and e.opens_at <> e.closes_at then
    if e.opens_at < e.closes_at then
      if v_t < e.opens_at or v_t >= e.closes_at then return 'closed'; end if;
    elsif v_t < e.opens_at and v_t >= e.closes_at then return 'closed';       -- closes after midnight
    end if;
  end if;
  if e.break_day = extract(dow from v_now) and v_t >= e.break_from and v_t < e.break_to then return 'closed'; end if;
  if not exists (select 1 from shifts where branch_id = p_branch_id and closed_at is null) then return 'closed'; end if;
  if e.busy_until > now() then return 'busy'; end if;
  return 'open';
end $$;

create or replace function public.emenu_card(p_branch_id uuid)   -- what the customer sees about a shop
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', b.id, 'store_no', b.store_no, 'name', z.name, 'name_ar', z.name_ar,
           'logo_url', e.logo_url, 'color', e.color, 'state', emenu_state(b.id),
           'opens_at', to_char(e.opens_at, 'HH24:MI'), 'closes_at', to_char(e.closes_at, 'HH24:MI'),
           'break_day', e.break_day, 'break_from', to_char(e.break_from, 'HH24:MI'), 'break_to', to_char(e.break_to, 'HH24:MI'),
           'delivery', case when e.delivery_on and e.place is not null
                            then jsonb_build_object('name', e.place, 'name_ar', coalesce(e.place_ar, e.place)) end)
    from emenu_settings e join branches b on b.id = e.branch_id and b.is_active join businesses z on z.id = b.business_id
   where b.id = p_branch_id and e.enabled;
$$;

-- the page where customers choose a shop
create or replace function public.emenu_stores(p_store_nos int[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(emenu_card(b.id)), '[]')
    from branches b join emenu_settings e on e.branch_id = b.id and e.enabled
   where b.is_active and b.store_no = any(p_store_nos[1:10]);
$$;

-- items that are off on the e-menu only, and combos that contain one
create or replace function public.emenu_off(p_business_id uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from products where business_id = p_business_id and emenu_sold_out
  union
  select c.combo_product_id from combo_items c join products p on p.id = c.item_product_id and p.emenu_sold_out
   where c.business_id = p_business_id;
$$;

-- asked every few seconds by the customer's page
create or replace function public.emenu_live(p_branch_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('state', emenu_state(b.id),
           'off', (select coalesce(jsonb_agg(x), '[]') from emenu_off(b.business_id) x))
    from branches b join emenu_settings e on e.branch_id = b.id and e.enabled where b.id = p_branch_id;
$$;

-- the menu itself: the one you have, with the e-menu prices on top
create or replace function public.emenu_shop(p_branch_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m jsonb := emenu_menu(p_branch_id);
begin
  return m || jsonb_build_object(
    'shop', emenu_card(p_branch_id),
    'moyasar_key', (select moyasar_key from emenu_settings where branch_id = p_branch_id),
    'products', (select coalesce(jsonb_agg(x.v || jsonb_build_object('price', coalesce(p.emenu_price, p.price)) order by x.n), '[]')
                   from jsonb_array_elements(m->'products') with ordinality x(v, n)
                   join products p on p.id = (x.v->>'id')::uuid));
end $$;

-- ---------- 3) Placing an order -------------------------------------------
-- emenu_checkout does what it did before (checks, add-ons, sold-out items). This adds the
-- status check, the e-menu prices and the delivery, all in one step: if anything fails, nothing is saved.
create or replace function public.emenu_order(
  p_branch_id uuid, p_lines jsonb, p_name text, p_phone text, p_note text default null,
  p_delivery boolean default false, p_spot text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_state text := emenu_state(p_branch_id); e emenu_settings; v_o orders; v_id uuid;
  v_spot text := left(trim(coalesce(p_spot, '')), 120);
  v_sum numeric; v_sub numeric; v_vat numeric; v_total numeric;
begin
  if v_state = 'busy' then raise exception 'We are very busy right now. Please try again in a few minutes'; end if;
  if v_state <> 'open' then raise exception 'We are not taking online orders right now'; end if;
  select * into e from emenu_settings where branch_id = p_branch_id;
  if p_delivery then
    if not e.delivery_on or e.place is null then raise exception 'Delivery is not available right now'; end if;
    if length(v_spot) < 3 then raise exception 'Tell us where you are in the park'; end if;
  end if;

  v_id := (emenu_checkout(p_branch_id => p_branch_id, p_lines => p_lines, p_name => p_name,
                          p_phone => p_phone, p_note => p_note)->>'order_id')::uuid;
  select * into v_o from orders where id = v_id;

  if exists (select 1 from order_lines where order_id = v_id and product_id in (select emenu_off(e.business_id))) then
    raise exception 'An item in your order is no longer available';
  end if;

  -- cashier price out, e-menu price in; the add-ons stay as they are
  update order_lines l
     set unit_price = l.unit_price - p.price + p.emenu_price,
         line_total = round((l.unit_price - p.price + p.emenu_price) * l.qty, 2)
    from products p
   where l.order_id = v_id and p.id = l.product_id and p.emenu_price is not null;

  select sum(line_total) into v_sum from order_lines where order_id = v_id;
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
  return jsonb_build_object('order_id', v_id, 'subtotal', v_sub, 'vat_amount', v_vat, 'total', v_total,
                            'currency', (select currency from businesses where id = e.business_id));
end $$;

create or replace function public.emenu_track(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select emenu_order_status(p_order_id) || jsonb_build_object('order_type', order_type)
    from orders where id = p_order_id and channel = 'emenu';
$$;

-- which shop an order belongs to, so a payment is accepted only from that shop's Moyasar account
create or replace function public.emenu_order_store(p_order_id uuid)
returns int language sql stable security definer set search_path = public as $$
  select b.store_no from orders o join branches b on b.id = o.branch_id where o.id = p_order_id and o.channel = 'emenu';
$$;

-- ---------- 4) The cashier --------------------------------------------------
create or replace function public.emenu_queue(p_branch_id uuid)   -- emenu_orders, plus the delivery and the status
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb := emenu_orders(p_branch_id);                -- it also checks who is asking
begin
  return jsonb_build_object(
    'orders', (select coalesce(jsonb_agg(x.v || jsonb_build_object('order_type', o.order_type, 'delivery_spot', o.delivery_spot) order by x.n), '[]')
                 from jsonb_array_elements(v_list) with ordinality x(v, n) join orders o on o.id = (x.v->>'id')::uuid),
    'on', exists (select 1 from emenu_settings where branch_id = p_branch_id and enabled),
    'state', emenu_state(p_branch_id),
    'paused', (select paused from emenu_settings where branch_id = p_branch_id),
    'busy_until', (select busy_until from emenu_settings where branch_id = p_branch_id and busy_until > now()),
    'place', (select place from emenu_settings where branch_id = p_branch_id));
end $$;

create or replace function public.emenu_set_state(p_branch_id uuid, p_state text, p_minutes int default 30)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not emenu_can_serve(p_branch_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_state is null or p_state not in ('open','busy','closed') then raise exception 'Unknown status'; end if;
  update emenu_settings
     set paused = (p_state = 'closed'),
         busy_until = case when p_state = 'busy' then now() + make_interval(mins => least(greatest(coalesce(p_minutes, 30), 5), 240)) end
   where branch_id = p_branch_id;
  return emenu_state(p_branch_id);
end $$;

-- ---------- 5) Management ----------------------------------------------------
create or replace function public.save_emenu_settings(p_branch_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  select business_id into v_biz from emenu_settings where branch_id = p_branch_id;
  if v_biz is null then raise exception 'Online orders are not set up for this branch'; end if;
  perform require_member(v_biz, array['owner','manager']);
  if (nullif(p->>'opens_at','') is null) <> (nullif(p->>'closes_at','') is null) then
    raise exception 'Write both the opening and the closing time, or leave both empty for 24 hours';
  end if;
  if nullif(p->>'break_day','') is not null and (nullif(p->>'break_from','') is null or nullif(p->>'break_to','') is null) then
    raise exception 'Write when the break starts and ends';
  end if;
  if coalesce((p->>'delivery_on')::boolean, false) and nullif(trim(p->>'place'),'') is null then
    raise exception 'Write the delivery place';
  end if;
  if nullif(trim(p->>'logo_url'),'') !~ '^https://' then raise exception 'The logo link must start with https://'; end if;
  -- moyasar_key and "enabled" are not here on purpose: they decide where the money goes
  update emenu_settings set
    logo_url = nullif(trim(p->>'logo_url'),''), color = nullif(p->>'color',''),
    opens_at = nullif(p->>'opens_at','')::time, closes_at = nullif(p->>'closes_at','')::time,
    break_day = nullif(p->>'break_day','')::smallint, break_from = nullif(p->>'break_from','')::time, break_to = nullif(p->>'break_to','')::time,
    delivery_on = coalesce((p->>'delivery_on')::boolean, false),
    place = nullif(trim(p->>'place'),''), place_ar = nullif(trim(p->>'place_ar'),'')
  where branch_id = p_branch_id;
end $$;

-- ---------- 6) Who may call what ----------------------------------------------
revoke execute on function
  public.emenu_state(uuid), public.emenu_card(uuid), public.emenu_off(uuid), public.emenu_order_store(uuid),
  public.emenu_queue(uuid), public.emenu_set_state(uuid, text, int), public.save_emenu_settings(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.emenu_queue(uuid), public.emenu_set_state(uuid, text, int), public.save_emenu_settings(uuid, jsonb) to authenticated;
grant execute on function public.emenu_order_store(uuid) to service_role;
grant execute on function public.emenu_stores(int[]), public.emenu_live(uuid), public.emenu_shop(uuid),
  public.emenu_order(uuid, jsonb, text, text, text, boolean, text), public.emenu_track(uuid) to anon, authenticated;
-- customers now order only through emenu_order, so nobody can skip the busy check or the e-menu price
revoke execute on function public.emenu_checkout(uuid, jsonb, text, text, text) from public, anon, authenticated;

-- ---------- 7) Your two shops ---------------------------------------------------
-- 577420 Delamo Café, 563632 Delamo Fast Food. Running this again keeps what you changed later in Management.
insert into public.emenu_settings(branch_id, business_id, enabled)
select id, business_id, false from public.branches where store_no in (577420, 563632)
on conflict (branch_id) do nothing;

update public.emenu_settings e set enabled = true,
    logo_url    = coalesce(e.logo_url, v.logo), color = coalesce(e.color, v.color),
    opens_at    = v.opens, closes_at = v.closes, break_day = v.bday, break_from = v.bfrom, break_to = v.bto,
    delivery_on = true, place = 'Al-Defaa Park', place_ar = 'حديقة الدفاع'
  from (values
    (577420, 'https://delamocafe.com/images/logo.png', '#2f4a2c', null::time, null::time, 5, time '12:00', time '13:15'),
    (563632, 'https://fastfood.delamocafe.com/images/delamo-logo.png', '#b8460e', time '16:30', time '03:00', null, null, null)
  ) v(store_no, logo, color, opens, closes, bday, bfrom, bto)
  join public.branches b on b.store_no = v.store_no
 where e.branch_id = b.id and e.place is null;                   -- only the first time

commit;

notify pgrst, 'reload schema';

-- ---------- Check: two rows, with emenu_on = true -------------------------------
select b.store_no, z.name as shop, e.enabled as emenu_on, public.emenu_state(b.id) as status_now, e.opens_at, e.closes_at,
       e.place as free_delivery_to, coalesce(left(e.moyasar_key, 8), 'test (default)') as payment
  from public.emenu_settings e join public.branches b on b.id = e.branch_id join public.businesses z on z.id = b.business_id
 where b.store_no in (577420, 563632) order by 1 desc;
