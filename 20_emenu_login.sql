-- =====================================================================
--  Aqiq Tech POS: 20_emenu_login.sql
--  E-menu customers confirm their mobile number once per phone, by SMS:
--  1) Codes: 5 minutes, 5 tries, and limits so nobody can use up the SMS balance
--  2) The customer stays signed in on that phone and sees "My orders"
--  3) Offers: who agreed, when, and for which shop (off unless the customer ticks it)
--  Only ADDS to what is there. The live e-menu keeps working exactly as before.
--  Run once in the SQL Editor, after 19_emenu_setup.sql. Safe to run twice.
-- =====================================================================

begin;

-- The code and the sign-in key are never stored, only a fingerprint (hash) of each.
create table if not exists public.emenu_codes (
  id         bigint generated always as identity primary key,
  phone      text not null,
  ip         text not null default '',          -- a fingerprint, not the address
  code_hash  text not null,
  tries      int  not null default 0,
  state      text not null default 'sent' check (state in ('sent', 'failed', 'used')),
  created_at timestamptz not null default now()
);
create index if not exists emenu_codes_time on public.emenu_codes(created_at);

create table if not exists public.emenu_logins (
  token_hash text primary key,
  phone      text not null,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists emenu_logins_phone on public.emenu_logins(phone);

create table if not exists public.emenu_offers (
  business_id uuid not null references public.businesses(id) on delete cascade,
  phone       text not null,
  agreed      boolean not null,
  agreed_at   timestamptz,                       -- the proof of permission
  stopped_at  timestamptz,
  primary key (business_id, phone)
);

-- nobody reads these directly, only the functions below
alter table public.emenu_codes  enable row level security;
alter table public.emenu_logins enable row level security;
alter table public.emenu_offers enable row level security;
revoke all on public.emenu_codes, public.emenu_logins, public.emenu_offers from public, anon, authenticated;

alter table public.orders add column if not exists phone_verified boolean not null default false;
create index if not exists orders_my on public.orders(customer_phone, created_at desc) where phone_verified;

-- ---------- 1) Codes (called only by the "emenu-login" function) --------------
create or replace function public.emenu_code_start(p_phone text, p_ip text, p_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c_phone_hour constant int := 3;    -- codes per number in an hour
  c_phone_day  constant int := 6;    -- and in a day
  c_ip_hour    constant int := 20;   -- per connection: a shop's Wi-Fi is shared by many customers
  c_all_day    constant int := 100;  -- all shops together in a day: protects the SMS balance
  v_last timestamptz; v_hour int; v_day int; v_ip int; v_all int; v_id bigint;
begin
  if p_phone is null or p_phone !~ '^05[0-9]{8}$' or coalesce(p_hash, '') = '' then return jsonb_build_object('error', 'phone'); end if;
  perform pg_advisory_xact_lock(hashtext('emenu_code_start'));       -- one at a time, so the limits can't be raced
  delete from emenu_codes where created_at < now() - interval '2 days';

  select max(created_at) filter (where phone = p_phone),
         count(*) filter (where phone = p_phone and created_at > now() - interval '1 hour'),
         count(*) filter (where phone = p_phone),
         count(*) filter (where ip = p_ip and p_ip <> '' and created_at > now() - interval '1 hour'),
         count(*)
    into v_last, v_hour, v_day, v_ip, v_all
    from emenu_codes where state <> 'failed' and created_at > now() - interval '1 day';

  if v_last > now() - interval '60 seconds' then
    return jsonb_build_object('error', 'wait', 'seconds', ceil(extract(epoch from v_last + interval '60 seconds' - now())));
  end if;
  if v_hour >= c_phone_hour or v_day >= c_phone_day or v_ip >= c_ip_hour then return jsonb_build_object('error', 'many'); end if;
  if v_all >= c_all_day then return jsonb_build_object('error', 'full'); end if;

  insert into emenu_codes(phone, ip, code_hash) values (p_phone, coalesce(p_ip, ''), p_hash) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- the SMS company refused it: this code doesn't count against the customer
create or replace function public.emenu_code_failed(p_id bigint)
returns void language sql security definer set search_path = public as $$
  update emenu_codes set state = 'failed' where id = p_id and state = 'sent';
$$;

create or replace function public.emenu_code_check(p_phone text, p_hash text, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c emenu_codes;
begin
  -- only the newest code counts
  select * into c from emenu_codes where phone = p_phone and state <> 'failed' order by id desc limit 1 for update;
  if not found or c.state <> 'sent' or c.created_at < now() - interval '5 minutes' or c.tries >= 5 then
    return jsonb_build_object('error', 'expired');
  end if;
  if c.code_hash is distinct from p_hash then
    update emenu_codes set tries = tries + 1 where id = c.id;
    return case when c.tries + 1 >= 5 then jsonb_build_object('error', 'expired') else jsonb_build_object('error', 'wrong', 'left', 4 - c.tries) end;
  end if;
  if coalesce(length(p_token_hash), 0) <> 64 then raise exception 'Bad token'; end if;
  update emenu_codes set state = 'used' where id = c.id;
  insert into emenu_logins(token_hash, phone) values (p_token_hash, p_phone);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 2) The signed-in customer ------------------------------------------
-- the number behind a sign-in key, or null. Ends after 180 days without a visit.
create or replace function public.emenu_phone_of(p_token text)
returns text language sql volatile security definer set search_path = public as $$
  update emenu_logins set seen_at = now()
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and seen_at > now() - interval '180 days'
  returning phone;
$$;

-- emenu_order does all its checks as before. The number comes from the sign-in, not from the page.
create or replace function public.emenu_order_signed(
  p_token text, p_branch_id uuid, p_lines jsonb, p_name text, p_note text default null,
  p_delivery boolean default false, p_spot text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token); v jsonb;
begin
  if v_phone is null then raise exception 'Please confirm your mobile number'; end if;
  v := emenu_order(p_branch_id => p_branch_id, p_lines => p_lines, p_name => p_name, p_phone => v_phone,
                   p_note => p_note, p_delivery => p_delivery, p_spot => p_spot);
  update orders set phone_verified = true where id = (v->>'order_id')::uuid;
  return v;
end $$;

-- Paid orders of this number in the last 90 days, in the shops of this page. Orders placed without a confirmed number are not shown.
create or replace function public.emenu_my_orders(p_token text, p_store_nos int[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token);
begin
  if v_phone is null then return null; end if;
  return jsonb_build_object(
    'phone', v_phone,
    'shops', (select coalesce(jsonb_agg(jsonb_build_object('store_no', b.store_no, 'branch_id', b.id, 'name', z.name, 'name_ar', z.name_ar, 'logo_url', e.logo_url,
                       'offers', exists (select 1 from emenu_offers x where x.business_id = z.id and x.phone = v_phone and x.agreed))), '[]')
                from branches b join emenu_settings e on e.branch_id = b.id and e.enabled join businesses z on z.id = b.business_id
               where b.store_no = any(p_store_nos)),
    'orders', (select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]') from (
        select o.created_at, jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status,
                 'fulfil_status', o.fulfil_status, 'order_type', o.order_type, 'total', o.total, 'branch_id', o.branch_id,
                 'currency', z.currency, 'store_no', b.store_no,
                 'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'name_ar', l.name_ar, 'qty', l.qty) order by l.product_id is null, l.name), '[]')
                             from order_lines l where l.order_id = o.id)) as j
          from orders o join branches b on b.id = o.branch_id join businesses z on z.id = o.business_id
         where o.customer_phone = v_phone and o.phone_verified and o.channel = 'emenu' and o.status in ('paid', 'void') and o.paid_at is not null
           and b.store_no = any(p_store_nos) and o.created_at > now() - interval '90 days'
         order by o.created_at desc limit 30) x));
end $$;

create or replace function public.emenu_sign_out(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from emenu_logins where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- ---------- 3) Offers ------------------------------------------------------------
create or replace function public.emenu_set_offers(p_token text, p_branch_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token); v_biz uuid;
begin
  if v_phone is null then raise exception 'Please confirm your mobile number'; end if;
  select business_id into v_biz from emenu_settings where branch_id = p_branch_id and enabled;
  if v_biz is null then raise exception 'This menu is not available'; end if;
  insert into emenu_offers(business_id, phone, agreed, agreed_at, stopped_at)
  values (v_biz, v_phone, coalesce(p_on, false), case when p_on then now() end, case when not coalesce(p_on, false) then now() end)
  on conflict (business_id, phone) do update
     set agreed = excluded.agreed,
         agreed_at  = case when excluded.agreed and not emenu_offers.agreed then now() else emenu_offers.agreed_at end,
         stopped_at = case when not excluded.agreed and emenu_offers.agreed then now() else emenu_offers.stopped_at end;
end $$;

-- ---------- 4) Who may call what ----------------------------------------------------
revoke execute on function public.emenu_code_start(text, text, text), public.emenu_code_failed(bigint), public.emenu_code_check(text, text, text),
  public.emenu_phone_of(text), public.emenu_order_signed(text, uuid, jsonb, text, text, boolean, text), public.emenu_my_orders(text, int[]),
  public.emenu_sign_out(text), public.emenu_set_offers(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.emenu_code_start(text, text, text), public.emenu_code_failed(bigint), public.emenu_code_check(text, text, text) to service_role;
grant execute on function public.emenu_order_signed(text, uuid, jsonb, text, text, boolean, text), public.emenu_my_orders(text, int[]),
  public.emenu_sign_out(text), public.emenu_set_offers(text, uuid, boolean) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: three rows, all with protected = true ---------------------------------
select c.relname as new_table, c.relrowsecurity as protected
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname in ('emenu_codes', 'emenu_logins', 'emenu_offers') order by 1;
