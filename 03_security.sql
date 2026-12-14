-- =====================================================================
--  Aqiq Tech POS  —  03_security.sql
--  Row Level Security: a user only ever sees rows of businesses they
--  belong to. Owners/managers edit setup data; cashiers read the menu
--  and sell only through create_order().
-- =====================================================================

-- Turn RLS on everywhere
do $$
declare t text;
begin
  foreach t in array array[
    'businesses','business_members','branches','categories','products','addon_options',
    'product_addons','combo_items','inventory_items','branch_stock','recipes','addon_recipes',
    'stock_movements','suppliers','purchases','purchase_lines','customers','shifts',
    'order_counters','orders','order_lines','order_line_addons']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Setup tables: every member reads, owner/manager writes
do $$
declare t text;
begin
  foreach t in array array[
    'categories','products','addon_options','product_addons','combo_items',
    'inventory_items','recipes','addon_recipes','suppliers','customers']
  loop
    execute format($f$
      create policy %1$s_read  on public.%1$I for select to authenticated
        using (public.is_member(business_id));
      create policy %1$s_write on public.%1$I for all to authenticated
        using (public.is_member(business_id, array['owner','manager']))
        with check (public.is_member(business_id, array['owner','manager']));
    $f$, t);
  end loop;
end $$;

-- Read-only for everyone in the business (changed only by functions)
do $$
declare t text;
begin
  foreach t in array array['branch_stock','stock_movements','orders','order_lines','order_line_addons','shifts']
  loop
    execute format($f$
      create policy %1$s_read on public.%1$I for select to authenticated
        using (public.is_member(business_id));
    $f$, t);
  end loop;
end $$;
-- (order_counters: no policies = no direct access; only create_order() touches it)

-- Businesses: members read, owner edits (VAT settings etc.). Creation goes through create_business().
create policy businesses_read   on public.businesses for select to authenticated using (public.is_member(id));
create policy businesses_update on public.businesses for update to authenticated
  using (public.is_member(id, array['owner'])) with check (public.is_member(id, array['owner']));

-- Members: everyone sees the team; only the owner adds/removes people
create policy members_read  on public.business_members for select to authenticated using (public.is_member(business_id));
create policy members_write on public.business_members for all to authenticated
  using (public.is_member(business_id, array['owner'])) with check (public.is_member(business_id, array['owner']));

-- Branches
create policy branches_read  on public.branches for select to authenticated using (public.is_member(business_id));
create policy branches_write on public.branches for all to authenticated
  using (public.is_member(business_id, array['owner'])) with check (public.is_member(business_id, array['owner']));

-- Purchases: managers record them; the branch must belong to the same business
create policy purchases_read  on public.purchases for select to authenticated using (public.is_member(business_id));
create policy purchases_write on public.purchases for all to authenticated
  using (public.is_member(business_id, array['owner','manager']))
  with check (public.is_member(business_id, array['owner','manager'])
              and exists (select 1 from public.branches b where b.id = branch_id and b.business_id = purchases.business_id));

create policy purchase_lines_read  on public.purchase_lines for select to authenticated using (public.is_member(business_id));
create policy purchase_lines_write on public.purchase_lines for all to authenticated
  using (public.is_member(business_id, array['owner','manager']))
  with check (public.is_member(business_id, array['owner','manager'])
              and exists (select 1 from public.purchases p where p.id = purchase_id and p.business_id = purchase_lines.business_id)
              and exists (select 1 from public.inventory_items i where i.id = inventory_item_id and i.business_id = purchase_lines.business_id));

-- ---------- Function permissions ---------------------------------------
-- Internal helpers: nobody calls these from the browser
revoke execute on function public.move_stock(uuid,uuid,uuid,numeric,text,uuid)                from public, anon, authenticated;
revoke execute on function public.deduct_product_stock(uuid,uuid,uuid,numeric,uuid,int,int)   from public, anon, authenticated;
revoke execute on function public.trg_purchase_lines()                                         from public, anon, authenticated;

-- App functions: signed-in users only (each one checks membership/role itself)
do $$
declare f text;
begin
  foreach f in array array[
    'public.is_member(uuid,text[])',
    'public.require_member(uuid,text[])',
    'public.create_business(text,text,text,text,boolean,numeric,text,text)',
    'public.adjust_stock(uuid,uuid,numeric,text)',
    'public.open_shift(uuid,numeric)',
    'public.close_shift(uuid,numeric,text)',
    'public.create_order(uuid,jsonb,text,text,numeric,text,text,text)',
    'public.void_order(uuid)',
    'public.reorder_suggestions(uuid,int,int)',
    'public.sales_summary(uuid,date,date)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

grant select on public.v_low_stock to authenticated;
