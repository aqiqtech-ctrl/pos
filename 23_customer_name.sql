-- =====================================================================
--  Aqiq Tech POS: 23_customer_name.sql
--  One mobile number = one name. The customer writes first and last name once, after confirming the number.
--  Every later order uses that name, on any phone, whatever the page sends.
--  Only ADDS to what is there. Run once in the SQL Editor, BEFORE the new website files. Safe to run twice.
-- =====================================================================

begin;

create table if not exists public.emenu_people (
  phone      text primary key,
  first_name text not null,
  last_name  text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.emenu_people enable row level security;
revoke all on public.emenu_people from public, anon, authenticated;   -- only the functions below

create or replace function public.emenu_me(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token); p emenu_people;
begin
  if v_phone is null then return null; end if;
  select * into p from emenu_people where phone = v_phone;
  return jsonb_build_object('phone', v_phone, 'first_name', p.first_name, 'last_name', p.last_name);
end $$;

create or replace function public.emenu_save_name(p_token text, p_first text, p_last text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := emenu_phone_of(p_token);
  v_first text := regexp_replace(trim(coalesce(p_first, '')), '\s+', ' ', 'g');
  v_last  text := regexp_replace(trim(coalesce(p_last, '')), '\s+', ' ', 'g');
begin
  if v_phone is null then raise exception 'Please confirm your mobile number'; end if;
  if length(v_first) not between 2 and 25 or length(v_last) not between 2 and 30
     or (v_first || v_last) ~ '[0-9٠-٩<>@#/\\_=+*{}|]' then
    raise exception 'Write your first and last name';
  end if;
  insert into emenu_people(phone, first_name, last_name) values (v_phone, v_first, v_last)
  on conflict (phone) do update set first_name = excluded.first_name, last_name = excluded.last_name, updated_at = now();
  return emenu_me(p_token);
end $$;

-- as before, and now the name comes from the number too. p_name counts only while the number has no name yet.
create or replace function public.emenu_order_signed(
  p_token text, p_branch_id uuid, p_lines jsonb, p_name text, p_note text default null,
  p_delivery boolean default false, p_spot text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token); v_name text; v jsonb;
begin
  if v_phone is null then raise exception 'Please confirm your mobile number'; end if;
  select first_name || ' ' || last_name into v_name from emenu_people where phone = v_phone;
  v := emenu_order(p_branch_id => p_branch_id, p_lines => p_lines, p_name => coalesce(v_name, p_name), p_phone => v_phone,
                   p_note => p_note, p_delivery => p_delivery, p_spot => p_spot);
  update orders set phone_verified = true where id = (v->>'order_id')::uuid;
  return v;
end $$;

revoke execute on function public.emenu_me(text), public.emenu_save_name(text, text, text) from public, anon, authenticated;
grant  execute on function public.emenu_me(text), public.emenu_save_name(text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, protected = true ---------------------------------
select relname as new_table, relrowsecurity as protected from pg_class where oid = 'public.emenu_people'::regclass;
