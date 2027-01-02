-- =====================================================================
--  Aqiq Tech POS: 29_emenu_webhook.sql
--  Two small lookups for the payment function, so Moyasar's own message (webhook) can confirm an order.
--  Only the function may call them. Run once in the SQL Editor, BEFORE you deploy the new emenu-pay. Safe to run twice.
-- =====================================================================

begin;

-- which shop an order belongs to, and whether that shop takes real money
create or replace function public.emenu_order_pay(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('store', b.store_no, 'live', coalesce(e.moyasar_key like 'pk\_live\_%', false))
    from orders o join branches b on b.id = o.branch_id left join emenu_settings e on e.branch_id = o.branch_id
   where o.id = p_order_id and o.channel = 'emenu';
$$;

-- what happened to a payment that we already handled; null when we haven't heard of it yet
create or replace function public.emenu_payment_state(p_payment_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('result', p.result, 'order_id', p.order_id, 'branch_id', o.branch_id)
    from online_payments p left join orders o on o.id = p.order_id where p.payment_id = p_payment_id;
$$;

revoke execute on function public.emenu_order_pay(uuid), public.emenu_payment_state(text) from public, anon, authenticated;
grant  execute on function public.emenu_order_pay(uuid), public.emenu_payment_state(text) to service_role;

commit;

notify pgrst, 'reload schema';

-- ---------- Check: one row, both true ------------------------------------
select has_function_privilege('service_role', 'public.emenu_order_pay(uuid)', 'execute') as ready,
       not has_function_privilege('anon', 'public.emenu_payment_state(text)', 'execute') as closed_to_visitors;
