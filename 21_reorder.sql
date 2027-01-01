-- =====================================================================
--  Aqiq Tech POS: 21_reorder.sql
--  "Order again" in My orders: the list now also says which product, add-ons and note each line was.
--  Only the signed-in customer sees it, and only for their own orders, as before.
--  The prices and what is available come from today's menu, not from the old order.
--  Run once in the SQL Editor, after 20_emenu_login.sql. Safe to run twice.
-- =====================================================================

create or replace function public.emenu_my_orders(p_token text, p_store_nos int[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := emenu_phone_of(p_token);
begin
  if v_phone is null then return null; end if;
  return jsonb_build_object(
    'phone', v_phone,
    'shops', (select coalesce(jsonb_agg(jsonb_build_object('store_no', b.store_no, 'branch_id', b.id, 'name', z.name, 'name_ar', z.name_ar, 'logo_url', e.logo_url,
                       'offers', exists (select 1 from emenu_offers x where x.business_id = z.id and x.phone = v_phone and x.agreed))), '[]')
                from branches b join emenu_settings e on e.branch_id = b.id and e.enabled join businesses z on z.id = b.business_id
               where b.store_no = any(p_store_nos)),
    'orders', (select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]') from (
        select o.created_at, jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status,
                 'fulfil_status', o.fulfil_status, 'order_type', o.order_type, 'total', o.total, 'branch_id', o.branch_id,
                 'currency', z.currency, 'store_no', b.store_no,
                 'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'name_ar', l.name_ar, 'qty', l.qty,
                                    'product_id', l.product_id, 'note', l.note,
                                    'addon_ids', (select coalesce(jsonb_agg(a.addon_id), '[]') from order_line_addons a where a.order_line_id = l.id)) order by l.product_id is null, l.name), '[]')
                             from order_lines l where l.order_id = o.id)) as j
          from orders o join branches b on b.id = o.branch_id join businesses z on z.id = o.business_id
         where o.customer_phone = v_phone and o.phone_verified and o.channel = 'emenu' and o.status in ('paid', 'void') and o.paid_at is not null
           and b.store_no = any(p_store_nos) and o.created_at > now() - interval '90 days'
         order by o.created_at desc limit 30) x));
end $$;

revoke execute on function public.emenu_my_orders(text, int[]) from public, anon, authenticated;
grant  execute on function public.emenu_my_orders(text, int[]) to anon, authenticated;

notify pgrst, 'reload schema';

-- ---------- Check: one row, ready = true ---------------------------------
select proname as function, prosrc like '%addon_ids%' as ready from pg_proc where proname = 'emenu_my_orders';
