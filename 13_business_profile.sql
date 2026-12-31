-- =====================================================================
--  Aqiq Tech POS: 13_business_profile.sql
--  1) Every business gets a language and a time zone
--  2) Order numbers, the dashboard and the sessions report follow that time zone
--  Existing businesses become English + Riyadh, which is how they work today,
--  so their numbers and reports stay the same.
--  Run once in the SQL Editor, BEFORE uploading the new website files. Safe to run twice.
-- =====================================================================

begin;

-- ---------- 1) The two new fields ---------------------------------------
alter table public.businesses
  add column if not exists language  text not null default 'en',
  add column if not exists time_zone text not null default 'Asia/Riyadh';
alter table public.businesses drop constraint if exists businesses_language_check;
alter table public.businesses add constraint businesses_language_check check (language in ('en','es','fr','ar'));

-- a wrong time zone would stop sales, so it is refused when it is saved
create or replace function public.trg_check_time_zone()
returns trigger
language plpgsql set search_path = public
as $$
begin
  perform now() at time zone new.time_zone;
  return new;
exception when others then
  raise exception 'Time zone not valid';
end;
$$;
revoke execute on function public.trg_check_time_zone() from public, anon, authenticated;
drop trigger if exists check_time_zone on public.businesses;
create trigger check_time_zone before insert or update of time_zone on public.businesses
for each row execute function public.trg_check_time_zone();

create or replace function public.business_time_zone(p_business_id uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select time_zone from businesses where id = p_business_id), 'Asia/Riyadh');
$$;
revoke execute on function public.business_time_zone(uuid) from public, anon, authenticated;

-- ---------- 2) Copy of the functions as they are now --------------------
-- Kept in a private schema that the website cannot read. To go back, see the end of this file.
create schema if not exists pos_backup;
revoke all on schema pos_backup from public;
create table if not exists pos_backup.functions_before_13 (
  name text primary key, definition text not null, saved_at timestamptz not null default now()
);

-- ---------- 3) Riyadh time -> the business's own time -------------------
-- Changes only the time zone inside each function. Everything else in it stays as it is in this database.
do $$
declare r record; v_zone text; v_new text; v_done int := 0;
begin
  for r in
    select p.oid, p.proname, pg_get_functiondef(p.oid) as def
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and p.proname in ('trg_order_number','business_dashboard','shift_report')
  loop
    continue when r.def not like '%time zone ''Asia/Riyadh''%';   -- already done
    v_zone := case r.proname
      when 'trg_order_number' then '(select public.business_time_zone(b.business_id) from public.branches b where b.id = new.branch_id)'
      else '(select public.business_time_zone(p_business_id))' end;
    v_new := replace(r.def, 'time zone ''Asia/Riyadh''', 'time zone ' || v_zone);
    insert into pos_backup.functions_before_13(name, definition) values (r.proname, r.def) on conflict (name) do nothing;
    execute v_new;
    v_done := v_done + 1;
  end loop;
  if (select count(*) from pos_backup.functions_before_13) <> 3 then
    raise exception 'Expected 3 functions to update, found %. Nothing was changed.', v_done;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: every shop with its settings --------------------------
select name as shop, language, time_zone, currency, vat_enabled, vat_rate from public.businesses order by name;

-- ---------- To go back ----------------------------------------------------
-- Run only this part. The two new fields can stay; nothing uses them after it.
-- do $$ declare r record; begin
--   for r in select definition from pos_backup.functions_before_13 loop execute r.definition; end loop;
-- end $$;
