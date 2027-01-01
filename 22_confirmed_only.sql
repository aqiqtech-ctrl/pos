-- =====================================================================
--  Aqiq Tech POS: 22_confirmed_only.sql
--  From now on an e-menu order needs a mobile number confirmed by SMS.
--  Closes the old way of ordering, where anyone could type any number.
--  Run once in the SQL Editor, AFTER the new customer pages are live. Safe to run twice.
--  If 18 or 19 is ever run again, run this one again after it.
-- =====================================================================

revoke execute on function public.emenu_order(uuid, jsonb, text, text, text, boolean, text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ---------- Check: old_way = false, new_way = true ---------------------------------
select has_function_privilege('anon', 'public.emenu_order(uuid,jsonb,text,text,text,boolean,text)', 'execute') as old_way,
       has_function_privilege('anon', 'public.emenu_order_signed(text,uuid,jsonb,text,text,boolean,text)', 'execute') as new_way;
