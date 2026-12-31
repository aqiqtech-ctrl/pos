-- TEST LINK ONLY. Sold-out switch (the live version is 10_sold_out.sql) and no online orders.
create table public.sold_out (business_id uuid not null, branch_id uuid not null, product_id uuid not null, created_at timestamptz not null default now(), primary key (branch_id, product_id));
create table public.sold_out_log (id uuid primary key default gen_random_uuid(), business_id uuid not null, branch_id uuid not null, product_id uuid, product_name text, sold_out boolean, by_name text, seen_at timestamptz, created_at timestamptz not null default now());
alter table public.sold_out enable row level security; alter table public.sold_out_log enable row level security;
create policy r on public.sold_out for select to authenticated using (public.is_member(business_id));
create policy r on public.sold_out_log for select to authenticated using (public.is_member(business_id, array['owner','manager']));
create function public.set_sold_out(p_branch_id uuid, p_product_id uuid, p_sold_out boolean) returns void language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select business_id into v from branches where id = p_branch_id;
  perform require_member(v);
  if p_sold_out then insert into sold_out(business_id, branch_id, product_id) values (v, p_branch_id, p_product_id) on conflict do nothing;
  else delete from sold_out where branch_id = p_branch_id and product_id = p_product_id; end if;
  insert into sold_out_log(business_id, branch_id, product_id, product_name, sold_out, by_name)
  select v, p_branch_id, p.id, p.name, p_sold_out, (select coalesce(full_name, email) from business_members where business_id = v and user_id = auth.uid()) from products p where p.id = p_product_id;
end $$;
create function public.mark_alerts_seen(p_business_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin perform require_member(p_business_id, array['owner','manager']); update sold_out_log set seen_at = now() where business_id = p_business_id and seen_at is null; end $$;
create function public.emenu_sold_out(p_branch_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(product_id), '[]') from sold_out where branch_id = p_branch_id $$;
create function public.emenu_orders(p_branch_id uuid) returns jsonb language sql stable as $$ select '[]'::jsonb $$;
