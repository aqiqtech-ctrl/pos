-- =====================================================================
--  Aqiq Tech POS  —  05_management.sql
--  Management portal support: staff by email (active / inactive, branch
--  assignment, invites for people who have not signed up yet), purchases
--  in one call, business dashboard.  Safe to run on a database that
--  already has data: it only adds columns, tables and functions.
-- =====================================================================

-- ---------- Staff ------------------------------------------------------

alter table public.business_members
  add column if not exists email     text,
  add column if not exists is_active boolean not null default true,
  add column if not exists branch_id uuid references public.branches(id) on delete set null;  -- null = all branches

-- fill emails for existing members
update public.business_members m set email = u.email
  from auth.users u where u.id = m.user_id and m.email is null;

-- people added by email before they have an account
create table if not exists public.staff_invites (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'cashier' check (role in ('manager','cashier')),
  branch_id   uuid references public.branches(id) on delete set null,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (business_id, email)
);
alter table public.staff_invites enable row level security;

-- Only ACTIVE members count as members from now on
create or replace function public.is_member(p_business_id uuid, p_roles text[] default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id
      and m.user_id = auth.uid()
      and m.is_active
      and (p_roles is null or m.role = any(p_roles))
  );
$$;

create policy staff_invites_read on public.staff_invites for select to authenticated
  using (public.is_member(business_id, array['owner','manager']));

-- The signed-in user's memberships, including inactive ones (so the app can say "deactivated")
create or replace function public.my_memberships()
returns table (business_id uuid, business_name text, role text, full_name text,
               is_active boolean, branch_id uuid)
language sql stable security definer set search_path = public
as $$
  select m.business_id, b.name, m.role, m.full_name, m.is_active, m.branch_id
    from business_members m join businesses b on b.id = m.business_id
   where m.user_id = auth.uid()
   order by m.is_active desc, m.created_at;
$$;

-- Add a cashier/manager by email. Links right away if they have an account,
-- otherwise saves an invite that links automatically when they sign up.
create or replace function public.add_staff(
  p_business_id uuid, p_email text, p_role text default 'cashier',
  p_branch_id uuid default null, p_full_name text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare v_email text := lower(trim(p_email)); v_user uuid;
begin
  if p_role not in ('manager','cashier') then raise exception 'Role must be manager or cashier'; end if;
  if p_role = 'manager' then perform require_member(p_business_id, array['owner']);
  else perform require_member(p_business_id, array['owner','manager']); end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email'; end if;
  if p_branch_id is not null and not exists (select 1 from branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Branch not found';
  end if;

  select id into v_user from auth.users where lower(email) = v_email;

  if v_user is not null then
    if exists (select 1 from business_members where business_id = p_business_id and user_id = v_user and role = 'owner') then
      raise exception 'That person is the owner';
    end if;
    insert into business_members(business_id, user_id, role, full_name, email, is_active, branch_id)
    values (p_business_id, v_user, p_role, p_full_name, v_email, true, p_branch_id)
    on conflict (business_id, user_id) do update
      set role = excluded.role, full_name = coalesce(excluded.full_name, business_members.full_name),
          branch_id = excluded.branch_id, is_active = true, email = excluded.email;
    return 'added';
  end if;

  insert into staff_invites(business_id, email, full_name, role, branch_id, created_by)
  values (p_business_id, v_email, p_full_name, p_role, p_branch_id, auth.uid())
  on conflict (business_id, email) do update
    set role = excluded.role, full_name = excluded.full_name, branch_id = excluded.branch_id;
  return 'invited';
end;
$$;

-- When someone signs up, turn their invites into memberships
create or replace function public.trg_link_invites()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.business_members(business_id, user_id, role, full_name, email, is_active, branch_id)
  select i.business_id, new.id, i.role, i.full_name, lower(new.email), true, i.branch_id
    from public.staff_invites i where lower(i.email) = lower(new.email)
  on conflict (business_id, user_id) do nothing;
  delete from public.staff_invites where lower(email) = lower(new.email);
  return new;
end;
$$;

drop trigger if exists link_staff_invites on auth.users;
create trigger link_staff_invites after insert on auth.users
for each row execute function public.trg_link_invites();

create or replace function public.update_staff(
  p_business_id uuid, p_user_id uuid, p_role text, p_branch_id uuid, p_is_active boolean, p_full_name text default null
) returns void
language plpgsql security definer set search_path = public
as $$
declare v_target business_members;
begin
  select * into v_target from business_members where business_id = p_business_id and user_id = p_user_id;
  if not found then raise exception 'Staff member not found'; end if;
  if v_target.role = 'owner' then raise exception 'The owner cannot be changed here'; end if;
  if v_target.role = 'manager' or p_role = 'manager' then perform require_member(p_business_id, array['owner']);
  else perform require_member(p_business_id, array['owner','manager']); end if;
  if p_role not in ('manager','cashier') then raise exception 'Role must be manager or cashier'; end if;

  update business_members
     set role = p_role, branch_id = p_branch_id, is_active = p_is_active,
         full_name = coalesce(p_full_name, full_name)
   where business_id = p_business_id and user_id = p_user_id;

  -- deactivating closes nothing automatically, but they can no longer sell or open shifts
end;
$$;

create or replace function public.remove_invite(p_invite_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid;
begin
  select business_id into v_biz from staff_invites where id = p_invite_id;
  perform require_member(v_biz, array['owner','manager']);
  delete from staff_invites where id = p_invite_id;
end;
$$;

-- Cashiers assigned to one branch can only open shifts there
create or replace function public.open_shift(p_branch_id uuid, p_opening_cash numeric default 0)
returns public.shifts
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid; v_shift shifts; v_assigned uuid;
begin
  select business_id into v_biz from branches where id = p_branch_id and is_active;
  if v_biz is null then raise exception 'Branch not found or inactive'; end if;
  perform require_member(v_biz);

  select branch_id into v_assigned from business_members where business_id = v_biz and user_id = auth.uid();
  if v_assigned is not null and v_assigned <> p_branch_id then
    raise exception 'You are assigned to another branch';
  end if;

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

-- Owner's email is stored on the membership too
create or replace function public.create_business(
  p_name text, p_business_type text default 'restaurant', p_name_ar text default null,
  p_main_branch text default 'Main branch', p_vat_enabled boolean default true,
  p_vat_rate numeric default 15, p_vat_mode text default 'inclusive', p_owner_name text default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_id uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select email into v_email from auth.users where id = auth.uid();

  insert into businesses(name, name_ar, business_type, vat_enabled, vat_rate, vat_mode)
  values (p_name, p_name_ar, p_business_type, p_vat_enabled, p_vat_rate, p_vat_mode)
  returning id into v_id;

  insert into business_members(business_id, user_id, role, full_name, email)
  values (v_id, auth.uid(), 'owner', p_owner_name, v_email);

  insert into branches(business_id, name, is_main) values (v_id, p_main_branch, true);
  return v_id;
end;
$$;

-- A deactivated cashier cannot sell, even from a shift that is still open
create or replace function public.trg_orders_active_member()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_member(new.business_id) then
    raise exception 'Your account is not active for this business' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_active_member on public.orders;
create trigger orders_active_member before insert on public.orders
for each row execute function public.trg_orders_active_member();

-- ---------- Purchases in one call ---------------------------------------
-- p_lines: [{"inventory_item_id": "...", "qty": 30, "unit_cost": 1.5}]
create or replace function public.record_purchase(
  p_branch_id uuid, p_supplier_id uuid, p_lines jsonb,
  p_paid_amount numeric default 0, p_payment_method text default 'cash',
  p_invoice_no text default null, p_purchase_date date default current_date, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid; v_id uuid; v_line jsonb;
begin
  select business_id into v_biz from branches where id = p_branch_id;
  perform require_member(v_biz, array['owner','manager']);
  if p_supplier_id is not null and not exists (select 1 from suppliers where id = p_supplier_id and business_id = v_biz) then
    raise exception 'Supplier not found';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item'; end if;

  insert into purchases(business_id, branch_id, supplier_id, invoice_no, purchase_date, paid_amount, payment_method, notes, created_by)
  values (v_biz, p_branch_id, p_supplier_id, p_invoice_no, coalesce(p_purchase_date, current_date),
          coalesce(p_paid_amount, 0), p_payment_method, p_notes, auth.uid())
  returning id into v_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    if not exists (select 1 from inventory_items where id = (v_line->>'inventory_item_id')::uuid and business_id = v_biz) then
      raise exception 'Inventory item not found';
    end if;
    insert into purchase_lines(business_id, purchase_id, inventory_item_id, qty, unit_cost)
    values (v_biz, v_id, (v_line->>'inventory_item_id')::uuid, (v_line->>'qty')::numeric, coalesce((v_line->>'unit_cost')::numeric, 0));
  end loop;
  return v_id;
end;
$$;

create or replace function public.update_purchase_payment(p_purchase_id uuid, p_paid_amount numeric, p_payment_method text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_biz uuid;
begin
  select business_id into v_biz from purchases where id = p_purchase_id;
  perform require_member(v_biz, array['owner','manager']);
  update purchases set paid_amount = p_paid_amount, payment_method = p_payment_method where id = p_purchase_id;
end;
$$;

-- ---------- Dashboard --------------------------------------------------
-- p_branch_id null = all branches
create or replace function public.business_dashboard(
  p_business_id uuid, p_from date, p_to date, p_branch_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v jsonb;
begin
  perform require_member(p_business_id, array['owner','manager']);

  with o as (
    select * from orders
     where business_id = p_business_id
       and (p_branch_id is null or branch_id = p_branch_id)
       and (created_at at time zone 'Asia/Riyadh')::date between p_from and p_to
  ), paid as (select * from o where status = 'paid'),
  items as (
    select l.name, sum(l.qty) as qty, sum(l.line_total) as sales
      from order_lines l join paid on paid.id = l.order_id group by l.name
  )
  select jsonb_build_object(
    'orders',      (select count(*) from paid),
    'voided',      (select count(*) from o where status = 'void'),
    'total',       (select coalesce(sum(total),0) from paid),
    'subtotal',    (select coalesce(sum(subtotal),0) from paid),
    'vat',         (select coalesce(sum(vat_amount),0) from paid),
    'cash',        (select coalesce(sum(cash_amount),0) from paid),
    'card',        (select coalesce(sum(card_amount),0) from paid),
    'by_type',     (select coalesce(jsonb_object_agg(order_type, jsonb_build_object('n', n, 'total', t)), '{}')
                      from (select order_type, count(*) n, sum(total) t from paid group by order_type) x),
    'by_branch',   (select coalesce(jsonb_agg(x order by x.total desc), '[]') from
                      (select b.name, count(*) orders, sum(p.total) total from paid p join branches b on b.id = p.branch_id group by b.name) x),
    'by_day',      (select coalesce(jsonb_agg(x order by x.day), '[]') from
                      (select (created_at at time zone 'Asia/Riyadh')::date as day, count(*) orders, sum(total) total from paid group by 1) x),
    'top_items',   (select coalesce(jsonb_agg(x), '[]') from (select * from items order by qty desc limit 10) x),
    'least_items', (select coalesce(jsonb_agg(x), '[]') from (select * from items order by qty asc limit 10) x),
    'purchases',   (select jsonb_build_object('total', coalesce(sum(total),0), 'unpaid', coalesce(sum(greatest(total - paid_amount,0)),0))
                      from purchases where business_id = p_business_id
                       and (p_branch_id is null or branch_id = p_branch_id)
                       and purchase_date between p_from and p_to)
  ) into v;
  return v;
end;
$$;

-- ---------- Permissions -----------------------------------------------
revoke execute on function public.trg_link_invites() from public, anon, authenticated;
revoke execute on function public.trg_orders_active_member() from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.my_memberships()',
    'public.add_staff(uuid,text,text,uuid,text)',
    'public.update_staff(uuid,uuid,text,uuid,boolean,text)',
    'public.remove_invite(uuid)',
    'public.record_purchase(uuid,uuid,jsonb,numeric,text,text,date,text)',
    'public.update_purchase_payment(uuid,numeric,text)',
    'public.business_dashboard(uuid,date,date,uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
