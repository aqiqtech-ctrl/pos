-- =====================================================================
--  Aqiq Tech POS  —  07_receipt_sessions.sql
--  Receipt template, cashier sessions report, and closing the sales
--  figures to cashiers. Run once in the SQL Editor, after 06.
--  Safe on a database with data: no rows are changed or deleted.
-- =====================================================================

-- ---------- Receipt template (one per business) ------------------------
alter table public.businesses add column if not exists receipt jsonb not null default '{}'::jsonb;

-- Owner or manager may change the receipt (other business settings stay owner-only)
create or replace function public.save_receipt_template(p_business_id uuid, p_receipt jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform require_member(p_business_id, array['owner','manager']);
  if p_receipt is null or jsonb_typeof(p_receipt) <> 'object' or length(p_receipt::text) > 8000 then
    raise exception 'Receipt settings are not valid';
  end if;
  update businesses set receipt = p_receipt where id = p_business_id;
end;
$$;

-- ---------- Cashiers cannot read sales ---------------------------------
-- Before this, any member could read every order. Now sales are readable by
-- owner, manager and accountant only. Selling still works: create_order()
-- returns the cashier's own new order for the receipt.
do $$
declare p record; t text;
begin
  for p in select tablename, policyname from pg_policies
            where schemaname = 'public' and cmd = 'SELECT'
              and tablename in ('orders','order_lines','order_line_addons','shifts')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;

  foreach t in array array['orders','order_lines','order_line_addons','shifts'] loop
    execute format($f$
      create policy %1$s_read on public.%1$I for select to authenticated
        using (public.is_member(business_id, array['owner','manager','accountant']));
    $f$, t);
  end loop;
end $$;

-- a cashier sees only their own session, and only while it is open
create policy shifts_read_own_open on public.shifts for select to authenticated
  using (cashier_id = auth.uid() and closed_at is null and public.is_member(business_id));

-- ---------- Ending a session -------------------------------------------
-- The cashier enters the counted cash. Sales, expected cash and the
-- difference are returned to owners and managers only.
create or replace function public.close_shift(p_shift_id uuid, p_closing_cash numeric, p_notes text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_shift shifts; v_cash numeric; v_card numeric; v_count int; v_expected numeric; v_boss boolean;
begin
  select * into v_shift from shifts where id = p_shift_id for update;
  if not found then raise exception 'Session not found'; end if;
  v_boss := is_member(v_shift.business_id, array['owner','manager']);
  if v_shift.cashier_id <> auth.uid() and not v_boss then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_shift.closed_at is not null then raise exception 'This session has already ended'; end if;
  if p_closing_cash is null or p_closing_cash < 0 then raise exception 'Enter the cash counted in the drawer'; end if;

  select coalesce(sum(cash_amount),0), coalesce(sum(card_amount),0), count(*)
    into v_cash, v_card, v_count
    from orders where shift_id = p_shift_id and status = 'paid';
  v_expected := v_shift.opening_cash + v_cash;

  update shifts
     set closed_at = now(), closing_cash = p_closing_cash,
         expected_cash = v_expected, notes = p_notes
   where id = p_shift_id;

  if not v_boss then
    return jsonb_build_object('closed', true, 'closing_cash', p_closing_cash);
  end if;
  return jsonb_build_object(
    'closed', true, 'orders', v_count, 'cash_sales', v_cash, 'card_sales', v_card,
    'opening_cash', v_shift.opening_cash, 'expected_cash', v_expected,
    'closing_cash', p_closing_cash, 'difference', p_closing_cash - v_expected);
end;
$$;

-- ---------- Sessions report (management) -------------------------------
create or replace function public.shift_report(
  p_business_id uuid, p_from date, p_to date, p_branch_id uuid default null
) returns table (
  id uuid, branch_id uuid, cashier text, opened_at timestamptz, closed_at timestamptz,
  opening_cash numeric, orders bigint, cash_sales numeric, card_sales numeric,
  expected_cash numeric, closing_cash numeric, difference numeric, notes text)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform require_member(p_business_id, array['owner','manager','accountant']);
  return query
  select s.id, s.branch_id, coalesce(m.full_name, m.email, 'Former staff'), s.opened_at, s.closed_at,
         s.opening_cash, o.n, o.cash, o.card,
         coalesce(s.expected_cash, s.opening_cash + o.cash), s.closing_cash,
         s.closing_cash - coalesce(s.expected_cash, s.opening_cash + o.cash), s.notes
    from shifts s
    left join business_members m on m.business_id = s.business_id and m.user_id = s.cashier_id
    cross join lateral (
      select count(*) n, coalesce(sum(x.cash_amount),0) cash, coalesce(sum(x.card_amount),0) card
        from orders x where x.shift_id = s.id and x.status = 'paid') o
   where s.business_id = p_business_id
     and (p_branch_id is null or s.branch_id = p_branch_id)
     and (s.opened_at at time zone 'Asia/Riyadh')::date <= p_to
     and (s.closed_at is null or (s.closed_at at time zone 'Asia/Riyadh')::date >= p_from)
   order by s.opened_at desc;
end;
$$;

revoke execute on function public.save_receipt_template(uuid,jsonb) from public, anon;
revoke execute on function public.shift_report(uuid,date,date,uuid) from public, anon;
grant  execute on function public.save_receipt_template(uuid,jsonb) to authenticated;
grant  execute on function public.shift_report(uuid,date,date,uuid) to authenticated;
