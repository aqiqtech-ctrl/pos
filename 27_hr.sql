-- =====================================================================
--  Aqiq Tech POS: 27_hr.sql
--  HR: how housing and transport are given, removing a staff file, and who changed what.
--  Run once in the SQL Editor, after 26_staff_files.sql. Safe to run twice.
-- =====================================================================

begin;

-- ---------- housing and transport ----------------------------------------
-- cash: an amount on top of the salary. included: already inside the basic salary.
-- provided: the shop gives the room or the ride, and its cost is an expense of the shop. none: not given.
alter table public.employees
  add column if not exists housing_kind   text not null default 'none' check (housing_kind in ('cash','included','provided','none')),
  add column if not exists transport_kind text not null default 'none' check (transport_kind in ('cash','included','provided','none')),
  add column if not exists left_on        date;
update public.employees set housing_kind = 'cash' where housing > 0 and housing_kind <> 'cash';
update public.employees set transport_kind = 'cash' where transport > 0 and transport_kind <> 'cash';
alter table public.employees drop constraint if exists employees_housing_cash, drop constraint if exists employees_transport_cash;
alter table public.employees
  add constraint employees_housing_cash   check (housing = 0 or housing_kind = 'cash'),
  add constraint employees_transport_cash check (transport = 0 or transport_kind = 'cash');

alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses add constraint expenses_category_check check (category in
  ('rent','electricity','water','internet','maintenance','government','marketing','delivery','bank','transport','supplies','other',
   'housing','permits','insurance','social','tickets','benefits'));

-- ---------- who changed what ---------------------------------------------
alter table public.money_log add column if not exists by_name text;      -- kept as it was then, even if the person leaves
alter table public.money_log alter column now drop not null;             -- null: removed

create or replace function public.trg_money_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb; b jsonb; v_biz uuid; v_id uuid;
begin
  if tg_op = 'UPDATE' and (new.business_id <> old.business_id or new.id <> old.id) then raise exception 'Not allowed'; end if;
  if tg_op <> 'INSERT' then a := to_jsonb(old); v_biz := old.business_id; v_id := old.id; end if;
  if tg_op <> 'DELETE' then b := to_jsonb(new); v_biz := new.business_id; v_id := new.id; end if;
  if a = b then return null; end if;                                      -- saved without a change
  if tg_op = 'DELETE' and not exists (select 1 from businesses where id = v_biz) then return null; end if;
  if tg_table_name = 'employee_documents' then                            -- document numbers are never copied here, only their last 3 characters
    b := b || jsonb_build_object('number_changed', a is not null and a->>'number' is distinct from b->>'number');
    a := a || jsonb_build_object('number', '…' || right(a->>'number', 3));
    b := b || jsonb_build_object('number', '…' || right(b->>'number', 3));
  end if;
  insert into money_log(business_id, kind, row_id, was, now, changed_by, by_name)
  values (v_biz, tg_table_name, v_id, a, b, auth.uid(),
          (select coalesce(nullif(trim(m.full_name), ''), m.email) from business_members m where m.business_id = v_biz and m.user_id = auth.uid()));
  return null;
end $$;
revoke execute on function public.trg_money_log() from public, anon, authenticated;

drop trigger if exists money_log on public.employees;
create trigger money_log after insert or update or delete on public.employees for each row execute function public.trg_money_log();
drop trigger if exists money_log on public.employee_documents;
create trigger money_log after insert or update or delete on public.employee_documents for each row execute function public.trg_money_log();
create index if not exists money_log_biz on public.money_log(business_id, id desc);

drop policy if exists money_log_hr on public.money_log;                   -- HR sees the HR changes; nobody can write or erase them
create policy money_log_hr on public.money_log for select to authenticated
  using ((kind in ('employees','payroll','employee_documents') or (kind = 'expenses' and coalesce(now, was)->>'employee_id' is not null))
         and public.can_payroll(business_id));

-- ---------- nobody sets his own pay ---------------------------------------
-- A manager or accountant who looks after HR can't change his own file or salary. The owner does that.
create or replace function public.trg_own_pay() returns trigger
language plpgsql security definer set search_path = public as $$
declare e employees;
begin
  if auth.uid() is null or is_member(new.business_id, array['owner']) then return new; end if;
  if tg_table_name = 'employees' then
    if new.user_id = auth.uid() or (tg_op = 'UPDATE' and old.user_id = auth.uid()) then
      raise exception 'Only the owner can change your own file';
    end if;
    return new;
  end if;
  select * into e from employees where id = new.employee_id;
  if e.user_id = auth.uid() and (tg_op = 'UPDATE' or new.additions <> 0 or new.deductions <> 0 or new.paid_amount <> 0
     or (new.salary, new.housing, new.transport, new.other_allowance) is distinct from (e.salary, e.housing, e.transport, e.other_allowance)) then
    raise exception 'Only the owner can change your own file';
  end if;
  return new;
end $$;
revoke execute on function public.trg_own_pay() from public, anon, authenticated;
drop trigger if exists own_pay on public.employees;
create trigger own_pay before insert or update on public.employees for each row execute function public.trg_own_pay();
drop trigger if exists own_pay on public.payroll;
create trigger own_pay before insert or update on public.payroll for each row execute function public.trg_own_pay();

-- ---------- remove a staff file --------------------------------------------
-- With salaries or costs behind it, the file is kept and marked as left, so past months stay right. Otherwise it is erased.
create or replace function public.hr_remove(p_employee_id uuid, p_left_on date default null) returns text
language plpgsql security definer set search_path = public as $$
declare e employees;
begin
  select * into e from employees where id = p_employee_id for update;
  if not found or not can_payroll(e.business_id) then raise exception 'Staff member not found'; end if;
  if e.user_id = auth.uid() and not is_member(e.business_id, array['owner']) then raise exception 'Only the owner can change your own file'; end if;
  if exists (select 1 from payroll where employee_id = e.id) or exists (select 1 from expenses where employee_id = e.id) then
    update employees set is_active = false, left_on = coalesce(p_left_on, current_date) where id = e.id;
    return 'left';
  end if;
  delete from employees where id = e.id;
  return 'removed';
end $$;
revoke execute on function public.hr_remove(uuid, date) from public, anon;
grant  execute on function public.hr_remove(uuid, date) to authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, all true -------------------------------------
select (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'employees' and column_name in ('housing_kind','transport_kind','left_on')) as housing_ready,
       (select count(*) = 2 from pg_trigger where tgname = 'own_pay') as own_pay_locked,
       (select count(*) = 1 from pg_policies where tablename = 'money_log' and policyname = 'money_log_hr') as changes_ready;
