-- =====================================================================
--  Aqiq Tech POS: 25_accounting.sql
--  The accountant's panel: expenses, salaries, loans, and one report of sales, costs and profit.
--  Owner, manager and accountant only. Cashiers can't read any of it.
--  Only ADDS to what is there. Run once in the SQL Editor. Safe to run twice.
-- =====================================================================

begin;

-- ---------- the accountant as a staff role ------------------------------
do $$
declare c record;
begin
  for c in select conname, conrelid::regclass as t from pg_constraint
            where contype = 'c' and conrelid in ('public.business_members'::regclass, 'public.staff_invites'::regclass)
              and pg_get_constraintdef(oid) like '%role%' loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table public.business_members add constraint business_members_role_check check (role in ('owner','manager','supervisor','accountant','cashier'));
alter table public.staff_invites    add constraint staff_invites_role_check    check (role in ('manager','supervisor','accountant','cashier'));

-- The functions stay as they are in this database; only the role lists get the accountant.
do $$
declare f record; src text; v_new text;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('record_purchase','update_purchase_payment','business_dashboard','add_staff','update_staff') loop
    src := pg_get_functiondef(f.oid);
    continue when src like '%accountant%';
    if f.proname in ('add_staff','update_staff') then   -- only the owner adds or changes an accountant
      v_new := replace(src, 'not in (''manager'',''cashier'')', 'not in (''manager'',''cashier'',''accountant'')');
      v_new := replace(v_new, 'v_target.role = ''manager'' or p_role = ''manager''', 'v_target.role in (''manager'',''accountant'') or p_role in (''manager'',''accountant'')');
      v_new := replace(v_new, 'if p_role = ''manager'' then', 'if p_role in (''manager'',''accountant'') then');
      v_new := replace(v_new, 'Role must be manager or cashier', 'Role must be manager, accountant or cashier');
    else
      v_new := replace(src, 'array[''owner'',''manager'']', 'array[''owner'',''manager'',''accountant'']');
    end if;
    execute v_new;
  end loop;
end $$;

drop policy if exists suppliers_accountant_add on public.suppliers;
create policy suppliers_accountant_add on public.suppliers for insert to authenticated
  with check (public.is_member(business_id, array['accountant']));
drop policy if exists suppliers_accountant_edit on public.suppliers;
create policy suppliers_accountant_edit on public.suppliers for update to authenticated
  using (public.is_member(business_id, array['accountant'])) with check (public.is_member(business_id, array['accountant']));

-- ---------- expenses, employees, salaries, loans ------------------------
create table if not exists public.expenses (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid references public.branches(id) on delete set null,
  category       text not null check (category in ('rent','electricity','water','internet','maintenance','government','marketing','delivery','bank','transport','supplies','other')),
  paid_to        text check (length(paid_to) <= 120),
  amount         numeric(12,2) not null check (amount > 0),
  expense_date   date not null,
  covers_months  int not null default 0 check (covers_months in (0,1,3,6,12)),  -- 0 = that day only
  due_date       date,
  paid_amount    numeric(12,2) not null default 0 check (paid_amount >= 0),
  payment_method text not null default 'bank_transfer' check (payment_method in ('cash','bank_transfer','card')),
  notes          text check (length(notes) <= 500),
  cancelled_at   timestamptz,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  check (paid_amount <= amount)
);
create index if not exists expenses_biz on public.expenses(business_id, expense_date);

create table if not exists public.employees (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (length(trim(name)) between 2 and 80),
  job         text check (length(job) <= 80),
  salary      numeric(12,2) not null default 0 check (salary >= 0),   -- for one month
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (business_id, id)
);

create table if not exists public.payroll (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  employee_id    uuid not null,
  month          date not null check (extract(day from month) = 1),
  salary         numeric(12,2) not null default 0 check (salary >= 0),
  additions      numeric(12,2) not null default 0 check (additions >= 0),    -- overtime, bonus
  deductions     numeric(12,2) not null default 0 check (deductions >= 0),   -- advance, absence
  net            numeric(12,2) generated always as (salary + additions - deductions) stored,
  paid_amount    numeric(12,2) not null default 0 check (paid_amount >= 0),
  payment_method text not null default 'bank_transfer' check (payment_method in ('cash','bank_transfer')),
  notes          text check (length(notes) <= 500),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  foreign key (business_id, employee_id) references public.employees(business_id, id) on delete restrict,
  unique (employee_id, month),
  check (salary + additions - deductions >= 0),
  check (paid_amount <= salary + additions - deductions)
);
create index if not exists payroll_biz on public.payroll(business_id, month);

create table if not exists public.loans (   -- money the shop owes that is not a supplier, bill or salary
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owed_to     text not null check (length(trim(owed_to)) between 2 and 120),
  amount      numeric(12,2) not null check (amount > 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_date    date,
  notes       text check (length(notes) <= 500),
  cancelled_at timestamptz,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  check (paid_amount <= amount)
);

-- every change to these is kept, with who made it. Nothing is ever deleted from the page.
create table if not exists public.money_log (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind        text not null,
  row_id      uuid not null,
  was         jsonb,
  now         jsonb not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);

create or replace function public.trg_money_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.business_id <> old.business_id or new.id <> old.id) then raise exception 'Not allowed'; end if;
  insert into money_log(business_id, kind, row_id, was, now, changed_by)
  values (new.business_id, tg_table_name, new.id, case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new), auth.uid());
  return null;
end $$;
revoke execute on function public.trg_money_log() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['expenses','employees','payroll','loans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('drop policy if exists %1$s_read on public.%1$I', t);
    execute format('drop policy if exists %1$s_add on public.%1$I', t);
    execute format('drop policy if exists %1$s_edit on public.%1$I', t);
    execute format($p$create policy %1$s_read on public.%1$I for select to authenticated using (public.is_member(business_id, array['owner','manager','accountant']))$p$, t);
    execute format($p$create policy %1$s_add on public.%1$I for insert to authenticated with check (public.is_member(business_id, array['owner','manager','accountant']))$p$, t);
    execute format($p$create policy %1$s_edit on public.%1$I for update to authenticated using (public.is_member(business_id, array['owner','manager','accountant'])) with check (public.is_member(business_id, array['owner','manager','accountant']))$p$, t);
    execute format('drop trigger if exists money_log on public.%I', t);
    execute format('create trigger money_log after insert or update on public.%I for each row execute function public.trg_money_log()', t);
  end loop;
end $$;
alter table public.money_log enable row level security;
revoke all on public.money_log from public, anon, authenticated;
grant select on public.money_log to authenticated;
drop policy if exists money_log_read on public.money_log;
create policy money_log_read on public.money_log for select to authenticated using (public.is_member(business_id, array['owner','accountant']));

-- a branch of another business can't be used
create or replace function public.trg_expense_branch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.branch_id is not null and not exists (select 1 from branches where id = new.branch_id and business_id = new.business_id) then
    raise exception 'Branch not found';
  end if;
  return new;
end $$;
revoke execute on function public.trg_expense_branch() from public, anon, authenticated;
drop trigger if exists expense_branch on public.expenses;
create trigger expense_branch before insert or update on public.expenses for each row execute function public.trg_expense_branch();

-- ---------- the report ---------------------------------------------------
-- Sales are without VAT. Purchases count on their date. A bill that covers 1, 3, 6 or 12 months, and a salary,
-- are spread over their days, so a week never carries a whole year's rent.
create or replace function public.acc_report(p_business_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; z text;
begin
  perform require_member(p_business_id, array['owner','manager','accountant']);
  if p_to < p_from or p_to - p_from > 800 then raise exception 'Choose other dates'; end if;
  select coalesce(time_zone, 'Asia/Riyadh') into z from businesses where id = p_business_id;

  with recursive
  o as materialized (
    select *, (created_at at time zone z)::date as day from orders
     where business_id = p_business_id
       and created_at >= (p_from::timestamp at time zone z) and created_at < ((p_to + 1)::timestamp at time zone z)
  ),
  paid as materialized (select * from o where status = 'paid'),
  cost as materialized (   -- what one unit costs: the last 90 days of purchases, or all of them when there are none
    select l.inventory_item_id as item,
           coalesce(sum(l.line_total) filter (where p.purchase_date > p_to - 90) / nullif(sum(l.qty) filter (where p.purchase_date > p_to - 90), 0),
                    sum(l.line_total) / nullif(sum(l.qty), 0)) as c
      from purchase_lines l join purchases p on p.id = l.purchase_id
     where p.business_id = p_business_id and p.purchase_date <= p_to and l.unit_cost > 0
     group by 1
  ),
  parts(root, part, q, depth) as (   -- a combo is made of products
    select id, id, 1::numeric, 0 from products where business_id = p_business_id
    union all
    select x.root, c.item_product_id, x.q * c.qty, x.depth + 1 from parts x join combo_items c on c.combo_product_id = x.part where x.depth < 4
  ),
  unit as materialized (   -- the cost of one product, and whether all of it is known
    select x.root, sum(x.q * r.qty * k.c) as c,
           bool_and(r.product_id is not null or exists (select 1 from combo_items c where c.combo_product_id = x.part))
             and bool_and(r.product_id is null or k.c is not null) and count(r.product_id) > 0 as known
      from parts x left join recipes r on r.product_id = x.part left join cost k on k.item = r.inventory_item_id
     group by x.root
  ),
  sold as materialized (
    select l.product_id, min(l.name) as name, min(l.name_ar) as name_ar, sum(l.qty) as qty,
           sum(l.line_total * case when p.vat_enabled and p.vat_mode = 'inclusive' and p.subtotal > 0 then p.subtotal / (p.subtotal + p.vat_amount) else 1 end) as net
      from order_lines l join paid p on p.id = l.order_id group by l.product_id, case when l.product_id is null then l.name end
  ),
  mv as materialized (
    select m.inventory_item_id as item,
           -sum(m.qty_change) filter (where m.reason in ('sale','void')) as used,
           -sum(m.qty_change) filter (where m.reason = 'waste') as waste,
           sum(m.qty_change) filter (where m.reason = 'purchase') as bought
      from stock_movements m where m.business_id = p_business_id
       and m.created_at >= (p_from::timestamp at time zone z) and m.created_at < ((p_to + 1)::timestamp at time zone z)
     group by 1
  ),
  ex as materialized (
    select e.category, sum(e.amount * case when e.covers_months = 0 then 1 else
             (least(p_to, s.b) - greatest(p_from, s.a) + 1)::numeric / (s.b - s.a + 1) end) as t
      from expenses e cross join lateral (select
             case when e.covers_months = 0 then e.expense_date else date_trunc('month', e.expense_date)::date end as a,
             case when e.covers_months = 0 then e.expense_date else (date_trunc('month', e.expense_date) + make_interval(months => e.covers_months))::date - 1 end as b) s
     where e.business_id = p_business_id and e.cancelled_at is null and s.a <= p_to and s.b >= p_from
     group by 1
  ),
  pay as (
    select coalesce(sum(y.net * (least(p_to, s.b) - greatest(p_from, y.month) + 1)::numeric / (s.b - y.month + 1)), 0) as t
      from payroll y cross join lateral (select (y.month + interval '1 month')::date - 1 as b) s
     where y.business_id = p_business_id and y.month <= p_to and s.b >= p_from
  ),
  buy as (
    select coalesce(sum(total), 0) as t, coalesce(sum(greatest(total - paid_amount, 0)), 0) as unpaid, count(*) as n
      from purchases where business_id = p_business_id and purchase_date between p_from and p_to
  )
  select jsonb_build_object(
    'orders',    (select count(*) from paid),
    'gross',     (select coalesce(sum(total), 0) from paid),
    'vat',       (select coalesce(sum(vat_amount), 0) from paid),
    'net',       (select coalesce(sum(subtotal), 0) from paid),
    'cash',      (select coalesce(sum(cash_amount), 0) from paid),
    'online',    (select coalesce(sum(total), 0) from paid where payment_method = 'online'),
    'card',      (select coalesce(sum(card_amount), 0) from paid where payment_method <> 'online'),
    'cancelled', (select jsonb_build_object('n', count(*), 't', coalesce(sum(total), 0)) from o where status = 'void'),
    'purchases', (select round(t, 2) from buy),
    'salaries',  (select round(t, 2) from pay),
    'expenses',  (select coalesce(jsonb_object_agg(category, round(t, 2)), '{}') from ex),
    'by_day',    (select coalesce(jsonb_agg(x order by x.day), '[]') from (select day, count(*) as orders, sum(total) as total from paid group by day) x),
    'suppliers', (select coalesce(jsonb_agg(x order by x.total desc), '[]') from (
                    select s.name, sum(p.total) as total, sum(greatest(p.total - p.paid_amount, 0)) as unpaid from purchases p left join suppliers s on s.id = p.supplier_id
                     where p.business_id = p_business_id and p.purchase_date between p_from and p_to group by s.id, s.name) x),
    'items',     (select coalesce(jsonb_agg(x order by x.qty desc, x.name), '[]') from (
                    select s.product_id, s.name, s.name_ar, s.qty, round(s.net, 2) as net, case when u.known then round(u.c, 2) end as unit_cost,
                           case when u.known then round(s.net - u.c * s.qty, 2) end as profit from sold s left join unit u on u.root = s.product_id
                    union all
                    select p.id, p.name, p.name_ar, 0, 0, case when u.known then round(u.c, 2) end, null from products p left join unit u on u.root = p.id
                     where p.business_id = p_business_id and p.is_active and not exists (select 1 from sold s where s.product_id = p.id)) x),
    'stock',     (select coalesce(jsonb_agg(x order by x.used_cost desc nulls last, x.used desc, x.name), '[]') from (
                    select i.id, i.name, i.name_ar, i.brand, i.unit, coalesce(m.used, 0) as used, coalesce(m.waste, 0) as waste, coalesce(m.bought, 0) as bought,
                           round(k.c, 2) as unit_cost, round(coalesce(m.used, 0) * k.c, 2) as used_cost, round(coalesce(m.waste, 0) * k.c, 2) as waste_cost,
                           coalesce(b.q, 0) as on_hand, round(greatest(coalesce(b.q, 0), 0) * k.c, 2) as value
                      from inventory_items i left join mv m on m.item = i.id left join cost k on k.item = i.id
                      left join (select inventory_item_id, sum(qty) as q from branch_stock where business_id = p_business_id group by 1) b on b.inventory_item_id = i.id
                     where i.business_id = p_business_id and (i.is_active or m.item is not null)) x)
  ) into v;
  return v;
end $$;

-- each supplier's price for the same item: the last one, the one before, and the lowest
create or replace function public.acc_prices(p_business_id uuid)
returns table (item text, item_ar text, brand text, unit text, item_id uuid, supplier text, last_price numeric, last_date date, before_price numeric, lowest numeric, times bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_member(p_business_id, array['owner','manager','accountant']);
  return query
  with l as (
    select pl.inventory_item_id as i, p.supplier_id as s, pl.unit_cost as c, p.purchase_date as d,
           row_number() over (partition by pl.inventory_item_id, p.supplier_id order by p.purchase_date desc, p.created_at desc, pl.id) as n
      from purchase_lines pl join purchases p on p.id = pl.purchase_id
     where p.business_id = p_business_id and pl.unit_cost > 0 and p.purchase_date > current_date - 365)
  select i.name, i.name_ar, i.brand, i.unit, i.id, s.name, max(l.c) filter (where l.n = 1), max(l.d), max(l.c) filter (where l.n = 2), min(l.c), count(*)
    from l join inventory_items i on i.id = l.i left join suppliers s on s.id = l.s
   group by i.id, s.id order by i.name, 7;
end $$;

revoke execute on function public.acc_report(uuid, date, date), public.acc_prices(uuid) from public, anon;
grant  execute on function public.acc_report(uuid, date, date), public.acc_prices(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, all true -------------------------------------
select (select count(*) = 5 from pg_class where relnamespace = 'public'::regnamespace and relname in ('expenses','employees','payroll','loans','money_log') and relrowsecurity) as protected,
       (select count(*) = 5 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('record_purchase','update_purchase_payment','business_dashboard','add_staff','update_staff') and prosrc like '%accountant%') as accountant_ready,
       (select count(*) = 2 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('acc_report','acc_prices')) as reports;
