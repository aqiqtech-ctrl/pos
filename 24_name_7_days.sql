-- =====================================================================
--  Aqiq Tech POS: 24_name_7_days.sql
--  The customer's name can be changed once every 7 days. The database decides, whatever the page sends.
--  Run once in the SQL Editor, after 23_customer_name.sql. Safe to run twice.
-- =====================================================================

begin;

create or replace function public.emenu_me(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token); p emenu_people;
begin
  if v_phone is null then return null; end if;
  select * into p from emenu_people where phone = v_phone;
  return jsonb_build_object('phone', v_phone, 'first_name', p.first_name, 'last_name', p.last_name,
                            'name_from', p.updated_at + interval '7 days');   -- when it may be changed again
end $$;

create or replace function public.emenu_save_name(p_token text, p_first text, p_last text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := emenu_phone_of(p_token);
  v_first text := regexp_replace(trim(coalesce(p_first, '')), '\s+', ' ', 'g');
  v_last  text := regexp_replace(trim(coalesce(p_last, '')), '\s+', ' ', 'g');
  v_rows int;
begin
  if v_phone is null then raise exception 'Please confirm your mobile number'; end if;
  if length(v_first) not between 2 and 25 or length(v_last) not between 2 and 30
     or (v_first || v_last) ~ '[0-9٠-٩<>@#/\\_=+*{}|]' then
    raise exception 'Write your first and last name';
  end if;
  insert into emenu_people as x (phone, first_name, last_name) values (v_phone, v_first, v_last)
  on conflict (phone) do update set first_name = excluded.first_name, last_name = excluded.last_name, updated_at = now()
   where x.updated_at <= now() - interval '7 days';
  get diagnostics v_rows = row_count;
  if v_rows = 0 and not exists (select 1 from emenu_people where phone = v_phone and first_name = v_first and last_name = v_last) then
    raise exception 'The name can be changed once every 7 days';
  end if;
  return emenu_me(p_token);
end $$;

revoke execute on function public.emenu_me(text), public.emenu_save_name(text, text, text) from public, anon, authenticated;
grant  execute on function public.emenu_me(text), public.emenu_save_name(text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, ready = true ---------------------------------
select proname as function, prosrc like '%7 days%' as ready from pg_proc where proname = 'emenu_save_name';
