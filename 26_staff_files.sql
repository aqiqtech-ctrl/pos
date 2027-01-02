-- =====================================================================
--  Aqiq Tech POS: 26_staff_files.sql
--  Staff files for the accountant's panel: pay details, documents with expiry dates, and costs for one person.
--  Salaries and documents: the owner, accountants, and only the managers the owner allows.
--  Run once in the SQL Editor, after 25_accounting.sql. Safe to run twice.
-- =====================================================================

begin;

-- ---------- who may see salaries and documents --------------------------
alter table public.business_members add column if not exists can_payroll boolean not null default false;

create or replace function public.can_payroll(p_business_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_members where business_id = p_business_id and user_id = auth.uid() and is_active
                    and (role in ('owner','accountant') or (role = 'manager' and can_payroll)));
$$;

create or replace function public.set_payroll_access(p_business_id uuid, p_user_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_member(p_business_id, array['owner']);
  update business_members set can_payroll = coalesce(p_on, false) where business_id = p_business_id and user_id = p_user_id and role = 'manager';
  if not found then raise exception 'Staff member not found'; end if;
end $$;

-- a manager can't give this to himself by writing to the table directly
create or replace function public.trg_payroll_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.can_payroll and (tg_op = 'INSERT' or not old.can_payroll)
     and not is_member(new.business_id, array['owner']) then
    raise exception 'Only the owner can do this' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists payroll_access on public.business_members;
create trigger payroll_access before insert or update on public.business_members for each row execute function public.trg_payroll_access();

-- ---------- the employee ------------------------------------------------
alter table public.employees
  add column if not exists user_id         uuid references auth.users(id) on delete set null,   -- when the person also signs in here
  add column if not exists on_payroll      boolean not null default true,                       -- false: an owner who takes no salary
  add column if not exists phone           text check (length(phone) <= 30),
  add column if not exists nationality     text check (length(nationality) <= 60),
  add column if not exists birth_date      date check (birth_date > '1900-01-01'),
  add column if not exists started_on      date,
  add column if not exists housing         numeric(12,2) not null default 0 check (housing >= 0),
  add column if not exists transport       numeric(12,2) not null default 0 check (transport >= 0),
  add column if not exists other_allowance numeric(12,2) not null default 0 check (other_allowance >= 0);
create unique index if not exists employees_user on public.employees(business_id, user_id) where user_id is not null;

create table if not exists public.employee_documents (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  employee_id uuid not null,
  kind        text not null check (kind in ('national_id','residence','passport','work_permit','driving','health','insurance','contract','other')),
  label       text check (length(label) <= 60),     -- the name of an "other" document
  number      text check (length(number) <= 60),
  expires_on  date,
  created_at  timestamptz not null default now(),
  foreign key (business_id, employee_id) references public.employees(business_id, id) on delete cascade
);
create index if not exists employee_documents_biz on public.employee_documents(business_id, expires_on);
alter table public.employee_documents enable row level security;
revoke all on public.employee_documents from public, anon, authenticated;
grant select, insert, update, delete on public.employee_documents to authenticated;
drop policy if exists employee_documents_all on public.employee_documents;
create policy employee_documents_all on public.employee_documents for all to authenticated
  using (public.can_payroll(business_id)) with check (public.can_payroll(business_id));

-- ---------- the salary of a month, in its parts --------------------------
do $$
declare c record;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payroll' and column_name = 'housing') then
    for c in select conname from pg_constraint where contype = 'c' and conrelid = 'public.payroll'::regclass
              and pg_get_constraintdef(oid) like '%additions%' and pg_get_constraintdef(oid) like '%deductions%' loop
      execute format('alter table public.payroll drop constraint %I', c.conname);
    end loop;
    alter table public.payroll drop column net;
    alter table public.payroll
      add column housing         numeric(12,2) not null default 0 check (housing >= 0),
      add column transport       numeric(12,2) not null default 0 check (transport >= 0),
      add column other_allowance numeric(12,2) not null default 0 check (other_allowance >= 0);
    alter table public.payroll add column net numeric(12,2) generated always as (salary + housing + transport + other_allowance + additions - deductions) stored;
    alter table public.payroll add constraint payroll_net_check check (salary + housing + transport + other_allowance + additions - deductions >= 0);
    alter table public.payroll add constraint payroll_paid_check check (paid_amount <= salary + housing + transport + other_allowance + additions - deductions);
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['employees','payroll'] loop
    execute format('drop policy if exists %1$s_read on public.%1$I', t);
    execute format('drop policy if exists %1$s_add on public.%1$I', t);
    execute format('drop policy if exists %1$s_edit on public.%1$I', t);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (public.can_payroll(business_id))', t);
    execute format('create policy %1$s_add on public.%1$I for insert to authenticated with check (public.can_payroll(business_id))', t);
    execute format('create policy %1$s_edit on public.%1$I for update to authenticated using (public.can_payroll(business_id)) with check (public.can_payroll(business_id))', t);
  end loop;
end $$;

-- ---------- costs for one person: permits, insurance, tickets ------------
-- They are expenses, so they are counted once, and spread over the months they cover.
alter table public.expenses add column if not exists employee_id uuid;
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.expenses'::regclass
            and (conname = 'expenses_employee' or (contype = 'c' and pg_get_constraintdef(oid) like '%category%')) loop
    execute format('alter table public.expenses drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.expenses
  add constraint expenses_employee foreign key (business_id, employee_id) references public.employees(business_id, id) on delete restrict,
  add constraint expenses_category_check check (category in ('rent','electricity','water','internet','maintenance','government','marketing','delivery','bank','transport','supplies','other',
                                                             'permits','insurance','social','tickets','benefits'));

revoke execute on function public.trg_payroll_access() from public, anon, authenticated;
revoke execute on function public.can_payroll(uuid), public.set_payroll_access(uuid, uuid, boolean) from public, anon;
grant  execute on function public.can_payroll(uuid), public.set_payroll_access(uuid, uuid, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, all true -------------------------------------
select (select relrowsecurity from pg_class where oid = 'public.employee_documents'::regclass) as documents_protected,
       (select count(*) = 6 from pg_policies where schemaname = 'public' and tablename in ('employees','payroll') and coalesce(qual, '') || coalesce(with_check, '') like '%can_payroll%') as salaries_private,
       (select count(*) = 1 from information_schema.columns where table_name = 'expenses' and column_name = 'employee_id') as staff_costs;
