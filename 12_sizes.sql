-- =====================================================================
--  Aqiq Tech POS  —  12_sizes.sql
--  Sizes (small, medium, large, or any name the shop uses).
--  Each size is a product with its own price, recipe, stock and sold-out switch.
--  size_group ties the sizes of one item together, so the cashier sees one card.
--  Items already named like "Latte (Small)" and "Latte (Large)" are tied together here.
--  Run once in the SQL Editor. Names, prices and old orders don't change. Safe to run twice.
-- =====================================================================

alter table public.products
  add column if not exists size_group   uuid,
  add column if not exists size_name    text,
  add column if not exists size_name_ar text;

alter table public.products drop constraint if exists products_size_complete;
alter table public.products add constraint products_size_complete
  check ((size_group is null) = (size_name is null));
create unique index if not exists products_size_once on public.products(size_group, lower(size_name));

-- Ties "X (Small)", "X (Medium)", "X (Large)" of one shop and category together. Returns how many it tied.
create or replace function public.tie_sizes(p_business_id uuid)
returns int
language plpgsql security definer set search_path = public
as $$
declare r record; v_group uuid; v_count int := 0;
begin
  for r in
    with s as (
      select id, category_id, size_group, created_at,
             lower(trim(regexp_replace(name, '\s*\([^()]*\)\s*$', ''))) as base,
             case lower(substring(name from '\(([^()]*)\)\s*$'))
               when 'small'  then 'Small'  when 's' then 'Small'
               when 'medium' then 'Medium' when 'm' then 'Medium'
               when 'large'  then 'Large'  when 'l' then 'Large' end as size
        from products where business_id = p_business_id and is_active
    )
    select array_agg(id) as ids, array_agg(size) as sizes, (array_agg(size_group) filter (where size_group is not null))[1] as grp,
           count(distinct size_group) as groups, count(*) filter (where size_group is null) as fresh
      from s where size is not null and base <> ''
     group by category_id, base
    having count(*) > 1 and count(*) = count(distinct size)   -- two "Latte (Small)" would be unclear: left alone
  loop
    continue when r.fresh = 0 or r.groups > 1;
    v_group := coalesce(r.grp, gen_random_uuid());
    begin
      update products p set size_group = v_group, size_name = x.size,
             size_name_ar = case x.size when 'Small' then 'صغير' when 'Medium' then 'وسط' else 'كبير' end
        from unnest(r.ids, r.sizes) x(id, size) where p.id = x.id and p.size_group is null;
      v_count := v_count + r.fresh;
    exception when unique_violation then null;              -- that size is already there
    end;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.tie_sizes(uuid) from public, anon, authenticated;

-- the same, for the Management portal (used after an Excel import)
create or replace function public.group_sizes(p_business_id uuid)
returns int
language plpgsql security definer set search_path = public
as $$
begin
  perform require_member(p_business_id, array['owner','manager']);
  return tie_sizes(p_business_id);
end;
$$;
revoke execute on function public.group_sizes(uuid) from public, anon;
grant  execute on function public.group_sizes(uuid) to authenticated;

do $$
declare b record;
begin
  for b in select id from public.businesses loop perform public.tie_sizes(b.id); end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------- Check: your items with sizes --------------------------------
select z.name as shop, regexp_replace(min(p.name), '\s*\([^()]*\)\s*$', '') as item,
       string_agg(p.size_name || ' ' || p.price, ', ' order by p.price) as sizes
  from public.products p join public.businesses z on z.id = p.business_id
 where p.size_group is not null
 group by z.name, p.size_group order by 1, 2;
