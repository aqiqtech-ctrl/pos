-- =====================================================================
--  Aqiq Tech POS  —  11_store_ids.sql
--  1) Every branch gets its own 6-digit Store ID (existing and new ones)
--  2) The cashier can see why an order was changed
--  Run once in the SQL Editor. Safe on a database with data. Safe to run twice.
-- =====================================================================

-- ---------- 1) Store IDs ------------------------------------------------
-- Random, not 1, 2, 3: nobody can tell from it how many shops there are.
-- It only says WHICH store. It is not a password and gives no access by itself.
alter table public.branches add column if not exists store_no int;
create unique index if not exists branches_store_no on public.branches(store_no);

create or replace function public.trg_store_no()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.store_no is not null then
    new.store_no := old.store_no;          -- never changes once given
    return new;
  end if;
  loop
    new.store_no := 100000 + floor(random() * 900000)::int;
    exit when not exists (select 1 from branches where store_no = new.store_no);
  end loop;
  return new;
end;
$$;
revoke execute on function public.trg_store_no() from public, anon, authenticated;

drop trigger if exists store_no on public.branches;
create trigger store_no before insert or update on public.branches
for each row execute function public.trg_store_no();

update public.branches set name = name where store_no is null;   -- the trigger fills it in
alter table public.branches alter column store_no set not null;

-- The stores the signed-in person may open, and no others
create or replace function public.my_stores()
returns table (store_no int, branch_id uuid, branch_name text, business_id uuid)
language sql stable security definer set search_path = public
as $$
  select b.store_no, b.id, b.name, b.business_id
    from business_members m
    join branches b on b.business_id = m.business_id and b.is_active
                   and (m.branch_id is null or m.branch_id = b.id)
   where m.user_id = auth.uid() and m.is_active;
$$;
revoke execute on function public.my_stores() from public, anon;
grant  execute on function public.my_stores() to authenticated;

-- ---------- 2) Orders of the open session, now with their changes --------
create or replace function public.session_orders(p_shift_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_shift shifts;
begin
  select * into v_shift from shifts where id = p_shift_id;
  if not found or v_shift.closed_at is not null then raise exception 'This session has ended'; end if;
  if v_shift.cashier_id <> auth.uid() or not is_member(v_shift.business_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status,
      'order_type', o.order_type, 'payment_method', o.payment_method,
      'vat_enabled', o.vat_enabled, 'vat_rate', o.vat_rate, 'vat_mode', o.vat_mode,
      'subtotal', o.subtotal, 'vat_amount', o.vat_amount, 'total', o.total,
      'cash_amount', o.cash_amount, 'card_amount', o.card_amount, 'changed_at', o.changed_at,
      'customer', (select coalesce(c.name, c.phone) from customers c where c.id = o.customer_id),
      'changes', (select coalesce(jsonb_agg(jsonb_build_object(
                    'created_at', x.created_at, 'returned', x.returned, 'added', x.added, 'reason', x.reason,
                    'old_total', x.old_total, 'new_total', x.new_total) order by x.created_at), '[]')
                    from order_changes x where x.order_id = o.id),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', l.id, 'name', l.name, 'name_ar', l.name_ar, 'qty', l.qty, 'unit', l.unit_price, 'note', l.note,
                  'addons', (select coalesce(jsonb_agg(a.name), '[]') from order_line_addons a where a.order_line_id = l.id))
                  order by l.name), '[]') from order_lines l where l.order_id = o.id))
      order by o.created_at desc)
    from (select * from orders
           where shift_id = p_shift_id and payment_method <> 'online' and status in ('paid','void')
           order by created_at desc limit 200) o), '[]'::jsonb);
end;
$$;
revoke execute on function public.session_orders(uuid) from public, anon;
grant  execute on function public.session_orders(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------- Your store IDs ----------------------------------------------
select z.name as shop, b.name as branch, b.store_no as store_id
  from public.branches b join public.businesses z on z.id = b.business_id
 order by z.name, b.is_main desc, b.name;
