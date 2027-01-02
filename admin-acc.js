// Aqiq Tech POS: admin-acc.js, the accountant's panel: money, items and profit, usage, supplier prices,
// expenses, HR and what the shop owes. Needs 25_accounting.sql, 26_staff_files.sql and 27_hr.sql. Load it right after admin.js.
// Orders, purchases and cashier sessions are the same pages as in Management. There is no menu here:
// for the accountant role the database itself refuses any change to products, prices or categories.
(() => {
  const CAT = { rent: "Rent", electricity: "Electricity", water: "Water", internet: "Internet and phone", maintenance: "Maintenance", government: "Government fees",
    marketing: "Marketing", delivery: "Delivery", bank: "Bank and card fees", transport: "Transport", supplies: "Cleaning and supplies",
    housing: "Staff housing", permits: "Residence and work permits", insurance: "Staff medical insurance", social: "Social insurance", tickets: "Travel tickets", benefits: "Other staff benefits", other: "Other" };
  ROLE_VIEWS.owner.push("hr"); ROLE_VIEWS.manager.push("hr"); // also in Management; the page itself asks the database who may see it
  const GIVEN = { none: "Not given", cash: "Paid as an amount", included: "Included in the basic salary", provided: "Provided by the shop" };
  const DOC = { national_id: "National ID", residence: "Residence permit (Iqama)", passport: "Passport", work_permit: "Work permit", driving: "Driving licence", health: "Health certificate",
    insurance: "Medical insurance card", contract: "Work contract", other: "Other" };
  const COVERS = [[0, "That day only"], [1, "1 month"], [3, "3 months"], [6, "6 months"], [12, "1 year"]];
  const HOW = [["bank_transfer", "Bank transfer"], ["cash", "Cash"], ["card", "Card"]];
  const num = Number, sum = (l, f) => l.reduce((s, x) => s + num(f(x) || 0), 0);
  const nm = (x) => (["ar", "ur"].includes(Lang.cur) && x.name_ar ? x.name_ar : x.name);
  const cur = (n) => withCur(money(n), A.biz.currency);
  const ask = async (p) => { // before the SQL file is run
    try { return await q(p); } catch (e) {
      if (!/could not find|schema cache|does not exist/i.test(errText(e))) throw e;
      $("main").innerHTML = `<div class="empty">Run 25_accounting.sql, 26_staff_files.sql and 27_hr.sql in Supabase first.</div>`;
      throw new Error("Run 25_accounting.sql, 26_staff_files.sql and 27_hr.sql in Supabase first.");
    }
  };
  const report = (biz, from, to) => ask(db.rpc("acc_report", { p_business_id: biz, p_from: from, p_to: to }));
  const costs = (r) => num(r.purchases) + num(r.salaries) + sum(Object.values(r.expenses), (x) => x);
  const left = (r) => num(r.net) - costs(r);
  const payPill = (total, paid) => (paid >= total ? pill("Paid", "ok") : paid > 0 ? pill("Partly paid", "warn") : pill("Unpaid", "bad"));
  const head = (title, buttons = "") => `<div class="page-head"><h1>${title}</h1>${buttons}</div>`;
  const signed = (n) => `<b style="color:var(--${n < 0 ? "danger" : "ok"})">${n < 0 ? "−" : ""}${money(Math.abs(n))}</b>`;
  const bars = (list, label, val, fmt, empty) => {
    const max = Math.max(1, ...list.map(val));
    return list.length ? list.map((x) => `<div class="bar-row"><span>${esc(label(x))}</span><span class="bar"><i style="width:${Math.max(0, val(x) / max) * 100}%"></i></span><span class="r">${fmt(val(x))}</span></div>`).join("")
      : `<p class="muted">${empty}</p>`;
  };

  // ---------- the other period ----------
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
  const monthsBack = (d, n) => { // 31 March, one month back, is 28 February
    const [y, m, day] = d.split("-").map(num), last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 - n, Math.min(day, last))).toISOString().slice(0, 10);
  };
  const other = (from, to, how) => how === "month" ? [monthsBack(from, 1), monthsBack(to, 1)] : how === "year" ? [monthsBack(from, 12), monthsBack(to, 12)]
    : how === "custom" ? [$("m-cfrom").value || addDays(from, -days(from, to)), $("m-cto").value || addDays(from, -1)] : [addDays(from, -days(from, to)), addDays(from, -1)];
  // 12% up, or nothing to compare with
  const change = (now, was, moreIsGood = true) => {
    if (!num(was)) return `<span class="muted">—</span>`;
    const p = Math.round(((now - was) / Math.abs(was)) * 100);
    return `<span style="color:var(--${!p ? "muted" : p > 0 === moreIsGood ? "ok" : "danger"})">${p > 0 ? "▲ " : p < 0 ? "▼ " : ""}${Math.abs(p)}%</span>`;
  };

  // =====================================================================
  //  MONEY: sales, costs, what is left, compared with another period, for each shop
  // =====================================================================
  VIEWS.money = async () => {
    $("main").innerHTML = head("Money", `<button class="btn" id="m-print">Print report</button><button class="btn" id="m-export">Export Excel (CSV)</button>`) + `
      <div class="filters">${rangeControls("m", "today").replace('<option value="month">', '<option value="month" selected>').replace('<option value="today" selected>', '<option value="today">')}
        <span class="muted">Compare with</span>
        <select id="m-how"><option value="before">The days just before</option><option value="month">The same days last month</option><option value="year">The same days last year</option><option value="custom">Other dates…</option></select>
        <input type="date" id="m-cfrom" class="hidden" /><input type="date" id="m-cto" class="hidden" /></div>
      <div id="m-body"><p class="muted">Loading…</p></div>`;
    let rows = [], from, to, a, b, turn = 0;
    const load = () => run(async () => {
      const mine = ++turn;
      [from, to] = readRange("m");
      const how = $("m-how").value;
      ["m-cfrom", "m-cto"].forEach((x) => $(x).classList.toggle("hidden", how !== "custom"));
      if (how === "custom" && !$("m-cfrom").value) [$("m-cfrom").value, $("m-cto").value] = other(from, to, "before");
      [a, b] = other(from, to, how);
      const others = A.shops.filter((s) => s.business_id !== A.biz.id);
      const [r, w, ...rest] = await Promise.all([report(A.biz.id, from, to), report(A.biz.id, a, b), ...others.map((s) => report(s.business_id, from, to))]);
      if (mine !== turn || A.view !== "money") return; // another choice was made meanwhile
      if (mine === 1) loadPeople().then(allDocs).catch(() => {});
      const cats = Object.keys(CAT).filter((k) => num(r.expenses[k]) || num(w.expenses[k]));
      rows = [
        ["Sales with VAT", r.gross, w.gross, true], ...(num(r.vat) || num(w.vat) ? [["VAT in the sales", r.vat, w.vat, false]] : []), ["Sales without VAT", r.net, w.net, true, true],
        ["Purchases from suppliers", r.purchases, w.purchases, false], ["Salaries", r.salaries, w.salaries, false], ...cats.map((k) => [CAT[k], r.expenses[k] || 0, w.expenses[k] || 0, false]),
        ["All costs", costs(r), costs(w), false, true], ["What is left", left(r), left(w), true, true]];
      const goes = [["Purchases from suppliers", r.purchases], ["Salaries", r.salaries], ...cats.map((k) => [CAT[k], r.expenses[k] || 0])].filter((x) => num(x[1])).sort((x, y) => y[1] - x[1]);
      const comes = [["Cash", r.cash], ["Card in the shop", r.card], ["Online (e-menu)", r.online]].filter((x) => num(x[1]));
      const kpi = (l, v, was, good) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${was === null ? "" : change(...was, good)}</div></div>`;
      const avg = (x) => (x.orders ? x.gross / x.orders : 0);
      const shops = [{ name: A.biz.name, r }, ...others.map((s, i) => ({ name: s.business_name, r: rest[i] }))];
      $("m-body").innerHTML = `
        <p class="muted small"><span dir="ltr">${from} → ${to}</span> <span>compared with</span> <span dir="ltr">${a} → ${b}</span></p>
        <div class="kpis">${kpi("Sales without VAT", cur(r.net), [r.net, w.net], true)}${kpi("All costs", cur(costs(r)), [costs(r), costs(w)], false)}
          ${kpi("What is left", `<span style="color:var(--${left(r) < 0 ? "danger" : "ok"})">${left(r) < 0 ? "−" : ""}${cur(Math.abs(left(r)))}</span>`, [left(r), left(w)], true)}
          ${kpi("Orders", r.orders, [r.orders, w.orders], true)}${kpi("Average order", cur(avg(r)), [avg(r), avg(w)], true)}${kpi("Cancelled orders", r.cancelled.n, [r.cancelled.n, w.cancelled.n], false)}</div>
        <div class="grid2">
          <div class="panel"><h3>Where the money goes</h3>${bars(goes, (x) => T(x[0]), (x) => num(x[1]), money, "No costs are written in this period yet.")}</div>
          <div class="panel"><h3>Where the money comes from</h3>${bars(comes, (x) => T(x[0]), (x) => num(x[1]), money, "No sales in this period.")}</div>
        </div>
        ${shops.length > 1 ? `<div class="sub-h" style="margin-top:20px">All my shops</div>` + table([
          { label: "Shop", html: (x) => `<b class="shop-name">${esc(x.name)}</b>` }, { label: "Orders", num: true, get: (x) => x.r.orders }, { label: "Sales without VAT", num: true, get: (x) => money(x.r.net) },
          { label: "Purchases", num: true, get: (x) => money(x.r.purchases) }, { label: "Salaries", num: true, get: (x) => money(x.r.salaries) },
          { label: "Expenses", num: true, get: (x) => money(sum(Object.values(x.r.expenses), (y) => y)) }, { label: "What is left", num: true, html: (x) => signed(left(x.r)) },
        ], [...shops, { name: T("Total"), r: { orders: sum(shops, (x) => x.r.orders), net: sum(shops, (x) => x.r.net), purchases: sum(shops, (x) => x.r.purchases), salaries: sum(shops, (x) => x.r.salaries), expenses: { all: sum(shops, (x) => sum(Object.values(x.r.expenses), (y) => y)) } } }]) : ""}
        <div class="sub-h" style="margin-top:20px">Profit and loss</div>
        ${table([{ label: "", html: (x) => (x[4] ? `<b>${x[0]}</b>` : x[0]) }, { label: "This period", num: true, html: (x) => (x[0] === "What is left" ? signed(num(x[1])) : x[4] ? `<b>${money(x[1])}</b>` : money(x[1])) },
          { label: "Compared period", num: true, get: (x) => (num(x[2]) < 0 ? "−" : "") + money(Math.abs(x[2])) }, { label: "Change", num: true, html: (x) => change(num(x[1]), num(x[2]), x[3]) }], rows)}
        <p class="muted small">Purchases count on the day you bought them, so a big purchase lowers that period even if the goods are still in stock. Salaries and bills that cover months are spread over their days.</p>
        <div class="panel" style="margin-top:14px"><h3>Sales by day</h3>${bars(r.by_day, (x) => x.day, (x) => num(x.total), money, "No sales in this period.")}</div>`;
    });
    ["m-range", "m-from", "m-to", "m-how", "m-cfrom", "m-cto"].forEach((id) => ($(id).onchange = load));
    $("m-export").onclick = () => csvDownload(`money-${from}-${to}.csv`, [["", "This period", "Compared period"], ["", `${from} → ${to}`, `${a} → ${b}`], ...rows.map((x) => [T(x[0]), num(x[1]).toFixed(2), num(x[2]).toFixed(2)])]);
    $("m-print").onclick = () => rows.length && printHtml(`${A.biz.name} ${from} ${to}`, `<h1>${esc(A.biz.name)}</h1><div>Profit and loss</div><table><tr><th></th><th class="r">${from} → ${to}</th><th class="r">${a} → ${b}</th></tr>
      ${rows.map((x) => `<tr>${[x[0], ...[x[1], x[2]].map((n) => (num(n) < 0 ? "−" : "") + money(Math.abs(n)))].map((c, i) => `<td${i ? ' class="r"' : ""}>${x[4] ? `<b>${c}</b>` : c}</td>`).join("")}</tr>`).join("")}</table>`);
    await load();
  };

  // one period, one table, with an order to choose
  function listPage(view, title, sorts, columns, get, note, file, find) {
    VIEWS[view] = async () => {
      $("main").innerHTML = head(title, `<button class="btn" id="l-export">Export Excel (CSV)</button>`) + `
        <div class="filters">${rangeControls("l", "30")}<select id="l-sort">${sorts.map(([l], i) => `<option value="${i}">${l}</option>`).join("")}</select><input id="l-find" placeholder="Search…" /></div>
        <div id="l-top"></div><div id="l-body"><p class="muted">Loading…</p></div>${note ? `<p class="muted small">${note}</p>` : ""}`;
      let all = [], rows = [];
      const draw = () => {
        const s = $("l-find").value.trim().toLowerCase(), [, by, only, top] = sorts[$("l-sort").value];
        rows = all.filter((x) => (!only || only(x)) && (!s || find(x).toLowerCase().includes(s))).sort(by);
        $("l-top").innerHTML = top ? top(rows) : "";
        $("l-body").innerHTML = table(columns, rows, { empty: "Nothing in this period." });
      };
      const load = () => run(async () => { const r = await report(A.biz.id, ...readRange("l")); if (A.view !== view) return; all = get(r); draw(); });
      ["l-range", "l-from", "l-to"].forEach((id) => ($(id).onchange = load));
      $("l-sort").onchange = draw; $("l-find").oninput = draw;
      $("l-export").onclick = () => csvDownload(`${file}-${today()}.csv`, [columns.map((c) => c.label), ...rows.map((r) => columns.map((c) => (c.csv ? c.csv(r) : c.get(r))))]);
      await load();
    };
  }
  const known = (x) => x.profit !== null && num(x.qty) > 0;
  const margin = (x) => (known(x) && num(x.net) ? Math.round((x.profit / x.net) * 100) : null);
  const both = (x) => `<span class="shop-name">${esc(nm(x))}</span>${x.brand ? ` <span class="muted small">· ${esc(x.brand)}</span>` : ""}`;

  listPage("products", "Items &amp; profit", [
    ["Most ordered first", (a, b) => b.qty - a.qty],
    ["Least ordered first", (a, b) => a.qty - b.qty],
    ["Most profit first", (a, b) => b.profit - a.profit, known],
    ["Least profit first", (a, b) => a.profit - b.profit, known],
    ["Cost not known", (a, b) => b.qty - a.qty, (x) => x.unit_cost === null],
  ], [
    { label: "Item", html: both, csv: (x) => nm(x) }, { label: "Sold", num: true, get: (x) => qty(x.qty) }, { label: "Sales without VAT", num: true, get: (x) => money(x.net) },
    { label: "Cost of one", num: true, html: (x) => (x.unit_cost === null ? pill("Not known", "warn") : money(x.unit_cost)), csv: (x) => x.unit_cost ?? "" },
    { label: "Profit", num: true, html: (x) => (known(x) ? signed(num(x.profit)) : "—"), csv: (x) => (known(x) ? x.profit : "") },
    { label: "Margin", num: true, get: (x) => (margin(x) === null ? "—" : margin(x) + "%") },
  ], (r) => r.items, "The cost of an item comes from its recipe and from what you paid suppliers in the last 90 days. “Not known” means the recipe or a purchase price is missing: a manager adds the recipe in Menu. Add-ons are in the sales but not in the cost of one.", "items", (x) => x.name + (x.name_ar || ""));

  listPage("usage", "Stock &amp; usage", [
    ["Costs the most first", (a, b) => num(b.used_cost) - num(a.used_cost) || b.used - a.used],
    ["Most waste first", (a, b) => num(b.waste_cost) - num(a.waste_cost) || b.waste - a.waste, (x) => num(x.waste)],
    ["Most money in stock first", (a, b) => num(b.value) - num(a.value)],
  ].map((s) => [...s, ...(s.length < 3 ? [null] : []), (rows) => `<div class="kpis"><div class="kpi"><div class="l">Used</div><div class="v">${cur(sum(rows, (x) => x.used_cost))}</div></div>
      <div class="kpi"><div class="l">Waste</div><div class="v">${cur(sum(rows, (x) => x.waste_cost))}</div></div><div class="kpi"><div class="l">In stock now</div><div class="v">${cur(sum(rows, (x) => x.value))}</div></div></div>`]), [
    { label: "Item", html: both, csv: (x) => nm(x) }, { label: "Used", num: true, html: (x) => `<b>${qty(x.used)}</b> ${esc(x.unit)}`, csv: (x) => x.used },
    { label: "Cost of what was used", num: true, get: (x) => (x.used_cost === null ? "—" : money(x.used_cost)) },
    { label: "Waste", num: true, html: (x) => (num(x.waste) ? `<span style="color:var(--danger)">${qty(x.waste)} · ${money(x.waste_cost)}</span>` : "—"), csv: (x) => x.waste },
    { label: "Bought", num: true, get: (x) => (num(x.bought) ? qty(x.bought) : "—") }, { label: "In stock now", num: true, get: (x) => qty(x.on_hand) }, { label: "Worth", num: true, get: (x) => (x.value === null ? "—" : money(x.value)) },
  ], (r) => r.stock, "Use is counted from the recipes of what was sold. Counting stock and writing waste is done by a manager in Inventory.", "usage", (x) => x.name + (x.name_ar || "") + (x.brand || ""));

  // =====================================================================
  //  SUPPLIER PRICES
  // =====================================================================
  VIEWS.prices = async () => {
    $("main").innerHTML = head("Supplier prices", `<button class="btn" id="l-export">Export Excel (CSV)</button>`) + `<div class="filters"><input id="l-find" placeholder="Search…" /></div><div id="l-body"><p class="muted">Loading…</p></div>
      <p class="muted small">The last price of each supplier for the same item, from the purchases of the last 12 months.</p>`;
    const all = await ask(db.rpc("acc_prices", { p_business_id: A.biz.id })), best = {}, n = {};
    all.forEach((x) => { n[x.item_id] = (n[x.item_id] || 0) + 1; best[x.item_id] = Math.min(best[x.item_id] ?? Infinity, x.last_price); });
    let rows = [];
    const draw = () => {
      const s = $("l-find").value.trim().toLowerCase();
      rows = all.filter((x) => !s || `${x.item}${x.item_ar || ""}${x.brand || ""}${x.supplier || ""}`.toLowerCase().includes(s));
      $("l-body").innerHTML = table([
        { label: "Item", html: (x) => both({ name: x.item, name_ar: x.item_ar, brand: x.brand }) }, { label: "Supplier", get: (x) => x.supplier || "—" },
        { label: "Last price", num: true, html: (x) => `<b>${money(x.last_price)}</b> / ${esc(x.unit)}` },
        { label: "", html: (x) => (n[x.item_id] < 2 ? "" : num(x.last_price) === best[x.item_id] ? pill("Cheapest", "ok") : `<span class="muted small" dir="ltr">+${money(x.last_price - best[x.item_id])}</span>`) },
        { label: "Since the time before", num: true, html: (x) => (x.before_price === null ? "—" : change(num(x.last_price), num(x.before_price), false)) },
        { label: "Lowest", num: true, get: (x) => money(x.lowest) }, { label: "Last bought", get: (x) => x.last_date },
      ], rows, { empty: "No purchases with prices yet." });
    };
    $("l-find").oninput = draw;
    $("l-export").onclick = () => csvDownload(`supplier-prices-${today()}.csv`, [["Item", "Brand", "Supplier", "Last price", "Unit", "Lowest", "Last bought"], ...rows.map((x) => [x.item, x.brand || "", x.supplier || "", x.last_price, x.unit, x.lowest, x.last_date])]);
    draw();
  };

  // =====================================================================
  //  EXPENSES
  // =====================================================================
  const paidNow = (total, key = "paid") => { const v = val(key); if (v !== null && v > total + 0.001) throw new Error("The paid amount is more than the total"); return v ?? 0; };
  const monthEnd = (m) => addDays(monthsBack(m, -1), -1);
  const monthPick = (id, v) => `<input type="month" id="${id}" value="${v.slice(0, 7)}" aria-label="Month" />`;
  let month = null; // the month that is open in Expenses and Salaries
  const pickMonth = (view) => { $("x-month").onchange = () => { if ($("x-month").value) { month = $("x-month").value + "-01"; VIEWS[view](); } }; };

  VIEWS.expenses = async () => {
    month ||= today().slice(0, 8) + "01";
    const get = (m) => ask(db.from("expenses").select("*").eq("business_id", A.biz.id).gte("expense_date", m).lte("expense_date", monthEnd(m)).order("expense_date", { ascending: false }));
    await loadPeople();
    const rows = await get(month), live = rows.filter((x) => !x.cancelled_at);
    $("main").innerHTML = head("Expenses", `<button class="btn" id="x-copy">Copy last month's bills</button><button class="btn" id="x-export">Export Excel (CSV)</button><button class="btn primary" id="x-add">+ Expense</button>`) + `
      <div class="filters">${monthPick("x-month", month)}</div>
      <div class="kpis"><div class="kpi"><div class="l">Total</div><div class="v">${cur(sum(live, (x) => x.amount))}</div></div><div class="kpi"><div class="l">Paid</div><div class="v">${cur(sum(live, (x) => x.paid_amount))}</div></div>
        <div class="kpi"><div class="l">Still to pay</div><div class="v">${cur(sum(live, (x) => x.amount - x.paid_amount))}</div></div></div><div id="x-body"></div>
      <p class="muted small">Write here what isn't a supplier purchase or a salary: rent, electricity, internet, repairs…</p>`;
    $("x-body").innerHTML = table([
      { label: "Date", get: (x) => x.expense_date }, { label: "Kind", html: (x) => `<b>${CAT[x.category]}</b>` }, { label: "Paid to", html: (x) => `<span class="shop-name">${esc(x.paid_to || "")}</span>${forWho(x) ? `<div class="muted small"><span>For</span> <span class="shop-name">${esc(forWho(x))}</span></div>` : ""}` },
      { label: "Covers", html: (x) => COVERS.find((c) => c[0] === x.covers_months)[1] }, { label: "Payment", html: (x) => (x.cancelled_at ? pill("Cancelled") : payPill(num(x.amount), num(x.paid_amount))) },
      { label: "Amount", num: true, html: (x) => (x.cancelled_at ? `<s>${money(x.amount)}</s>` : money(x.amount)) },
    ], rows, { onRow: true, empty: "No expenses in this month." });
    bindRows($("x-body"), rows, expenseForm);
    pickMonth("expenses");
    $("x-add").onclick = () => expenseForm();
    $("x-export").onclick = () => csvDownload(`expenses-${month.slice(0, 7)}.csv`, [["Date", "Kind", "Paid to", "Employee", "Amount", "Paid", "Paid by", "Notes"], ...live.map((x) => [x.expense_date, T(CAT[x.category]), x.paid_to || "", forWho(x), x.amount, x.paid_amount, T(PAY[x.payment_method]), x.notes || ""])]);
    $("x-copy").onclick = () => run(async () => {
      const was = (await get(monthsBack(month, 1))).filter((x) => !x.cancelled_at && x.covers_months === 1 && !live.some((y) => y.category === x.category && y.employee_id === x.employee_id && (y.paid_to || "") === (x.paid_to || "")));
      if (!was.length) return toast("Last month has no monthly bills that are missing here", "warn");
      if (!confirm(`Copy ${was.length} monthly bills as unpaid? You can correct the amounts after.`)) return;
      await ask(db.from("expenses").insert(was.map((x) => ({ business_id: A.biz.id, branch_id: x.branch_id, employee_id: x.employee_id, category: x.category, paid_to: x.paid_to, amount: x.amount,
        expense_date: monthsBack(x.expense_date, -1), due_date: x.due_date && monthsBack(x.due_date, -1), covers_months: 1, payment_method: x.payment_method }))));
      toast("Copied"); VIEWS.expenses();
    });
  };
  // the same small "cancel" for expenses and loans: the row stays, crossed out
  function cancelButton(tbl, x, view) {
    if (!x.id || x.cancelled_at) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost"; b.style.color = "var(--danger)"; b.textContent = "Cancel this entry";
    $("modal-body").append(b);
    b.onclick = () => run(async () => { if (!confirm("Cancel this entry? It stays in the list but no longer counts.")) return; await ask(db.from(tbl).update({ cancelled_at: new Date().toISOString() }).eq("id", x.id)); closeModal(); toast("Cancelled"); VIEWS[view](); });
  }
  let people = []; // the staff files, empty for a manager the owner hasn't allowed
  const loadPeople = async () => (people = await ask(db.from("employees").select("*").eq("business_id", A.biz.id).order("name")));
  const forWho = (x) => people.find((e) => e.id === x.employee_id)?.name || "";
  function expenseForm(x = {}) {
    const back = A.view;
    const inMonth = today().startsWith(month?.slice(0, 7) || "") || !month ? today() : month;
    openModal({
      title: x.id ? "Expense" : "New expense", hideSave: !!x.cancelled_at,
      fields: [
        { key: "category", label: "Kind", type: "select", value: x.category || "rent", options: Object.entries(CAT) }, { key: "amount", label: "Amount", type: "number", step: "0.01", value: x.amount, required: true },
        { key: "paid_to", label: "Paid to", value: x.paid_to }, { key: "date", label: "Bill date", type: "date", value: x.expense_date || inMonth, required: true },
        { key: "covers", label: "It covers", type: "select", value: x.covers_months ?? 1, options: COVERS }, { key: "due", label: "Pay before", type: "date", value: x.due_date },
        { key: "paid", label: "Paid so far", type: "number", step: "0.01", value: x.paid_amount ?? 0 }, { key: "method", label: "Paid by", type: "select", value: x.payment_method || "bank_transfer", options: HOW },
        { key: "person", label: "For an employee", type: "select", value: x.employee_id || "", options: [["", "— the shop —"], ...people.filter((e) => e.is_active || e.id === x.employee_id).map((e) => [e.id, e.name])] },
        { key: "notes", label: "Notes", value: x.notes }],
      html: `<p class="muted small">A bill that covers months is counted over those months, from the first day of its month.</p>`,
      onSave: async () => {
        const row = { category: val("category"), amount: val("amount"), paid_to: val("paid_to"), expense_date: val("date"), covers_months: num(val("covers")), due_date: val("due"), paid_amount: paidNow(val("amount")), payment_method: val("method"), notes: val("notes"), ...(people.length ? { employee_id: val("person") } : {}) };
        if (!(row.amount > 0)) throw new Error("Write the amount");
        await ask(x.id ? db.from("expenses").update(row).eq("id", x.id) : db.from("expenses").insert({ ...row, business_id: A.biz.id }));
        if (back === "expenses") month = row.expense_date.slice(0, 8) + "01"; toast("Saved"); VIEWS[back]();
      },
    });
    cancelButton("expenses", x, back);
  }

  // =====================================================================
  //  HR: payroll, benefits, staff files, and who changed what
  // =====================================================================
  const ALLOW = ["housing", "transport", "other_allowance"], allow = (x) => sum(ALLOW, (k) => x[k]), pay = (e) => num(e.salary) + allow(e);
  const SOON = 60; // days
  const expiry = (d) => { // how close a document is to its last day
    const n = days(today(), d) - 1;
    return n < 0 ? pill("Expired", "bad") : n <= SOON ? pill("Expires soon", "warn") : "";
  };
  const docName = (d) => (d.kind === "other" && d.label) || DOC[d.kind];
  const docBadge = (list) => { const n = list.filter((d) => d.expires_on && expiry(d.expires_on)).length, b = $("doc-badge"); b.textContent = n; b.classList.toggle("hidden", !n); };
  const allDocs = async () => {
    const list = await ask(db.from("employee_documents").select("*").eq("business_id", A.biz.id).order("expires_on"));
    docBadge(list.filter(working));
    return list;
  };
  const working = (d) => people.some((e) => e.id === d.employee_id && e.is_active);
  let tab = "pay";
  VIEWS.hr = async () => {
    month ||= today().slice(0, 8) + "01";
    if (!(await ask(db.rpc("can_payroll", { p_business_id: A.biz.id }))))
      return ($("main").innerHTML = head("HR") + `<div class="empty">Salaries and staff documents are private. The owner can allow a manager to see them: Management, Staff, Edit.</div>`);
    await loadPeople();
    const [docs, members] = await Promise.all([allDocs(), q(db.from("business_members").select("*").eq("business_id", A.biz.id).eq("is_active", true).order("created_at"))]);
    const me = members.find((m) => m.user_id === A.user.id), fresh = members.filter((m) => !people.some((e) => e.user_id === m.user_id) && (m !== me || me.role === "owner")); // nobody adds himself but the owner
    const due = docs.filter((d) => working(d) && d.expires_on && expiry(d.expires_on)), payroll = tab === "pay", files = tab === "files";
    const pays = payroll ? await ask(db.from("payroll").select("*").eq("business_id", A.biz.id).eq("month", month)) : [];
    const rows = people.map((e) => ({ e, p: pays.find((p) => p.employee_id === e.id) })).filter((x) => files || x.p || (x.e.is_active && (!payroll || x.e.on_payroll)))
      .sort((x, y) => y.e.is_active - x.e.is_active), open = payroll ? rows.filter((x) => !x.p) : [];
    $("main").innerHTML = head("HR", `<button class="btn" id="y-export">Export Excel (CSV)</button>${fresh.length ? `<button class="btn ${people.length ? "" : "primary"}" id="y-load">Add from my staff</button>` : ""}<button class="btn" id="y-add">+ Employee</button>
        ${open.length ? `<button class="btn primary" id="y-open">Add this month's salaries</button>` : ""}`) + `
      <div class="tabs">${[["pay", "Payroll"], ["benefits", "Benefits"], ["files", "Staff files"], ["changes", "Changes"]].map(([k, v]) => `<button data-t="${k}" class="${k === tab ? "on" : ""}">${v}</button>`).join("")}</div>
      ${due.length && tab !== "changes" ? `<div class="panel" style="margin-bottom:16px;border-color:var(--warn)"><h3>Documents to renew</h3>${due.map((d) => `<div style="padding:3px 0"><b class="shop-name">${esc(people.find((e) => e.id === d.employee_id).name)}</b> · <span>${esc(docName(d))}</span> · <span dir="ltr">${d.expires_on}</span> ${expiry(d.expires_on)}</div>`).join("")}</div>` : ""}
      ${payroll ? `<div class="filters">${monthPick("x-month", month)}</div>
      <div class="kpis"><div class="kpi"><div class="l">Salaries</div><div class="v">${cur(sum(pays, (p) => p.net))}</div></div><div class="kpi"><div class="l">Paid</div><div class="v">${cur(sum(pays, (p) => p.paid_amount))}</div></div>
        <div class="kpi"><div class="l">Still to pay</div><div class="v">${cur(sum(pays, (p) => p.net - p.paid_amount))}</div></div></div>` : ""}<div id="y-body"></div>`;
    document.querySelectorAll("#main .tabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; logOf = ""; run(VIEWS.hr); }));
    const who = { label: "Employee", html: (x) => `<b class="shop-name">${esc(x.e.name)}</b>${x.e.job ? `<div class="muted small">${esc(x.e.job)}</div>` : ""}` }, now = (x) => x.p || x.e;
    const fileOf = (id) => employeeForm(people.find((e) => e.id === id), docs, me);
    let sheet;
    if (tab === "changes") {
      sheet = await drawChanges();
    } else if (files) {
      const last = {};
      (await hrLog()).forEach((l) => (last[logWho(l)] ||= l));
      $("y-body").innerHTML = table([who, { label: "Documents", html: (x) => docs.filter((d) => d.employee_id === x.e.id).map((d) => `<div class="small"><span>${esc(docName(d))}</span> ${d.expires_on ? `<span class="muted" dir="ltr">${d.expires_on}</span> ${expiry(d.expires_on)}` : ""}</div>`).join("") || "—" },
        { label: "Status", html: (x) => (x.e.is_active ? pill("Active", "ok") : `${pill("Left")} <span class="muted small" dir="ltr">${x.e.left_on || ""}</span>`) },
        { label: "Last change", html: (x) => (last[x.e.id] ? `<span class="shop-name">${esc(byName(last[x.e.id]))}</span><div class="muted small" dir="auto">${when(last[x.e.id])}</div>` : "—") },
        { label: "", act: true, html: (x) => `<button class="btn" data-e="${x.e.id}">Edit</button> <button class="btn ghost" data-h="${x.e.id}">Changes</button>` },
      ], rows, { onRow: true, empty: "No staff files yet. Press “Add from my staff” or “+ Employee”." });
      bindRows($("y-body"), rows, (x) => fileOf(x.e.id));
      $("y-body").querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => { logOf = b.dataset.h; tab = "changes"; run(VIEWS.hr); }));
      sheet = () => csvDownload(`staff-${today()}.csv`, [["Employee", "Job", "Status", "Documents"], ...rows.map(({ e }) => [e.name, e.job || "", T(e.is_active ? "Active" : "Left"), docs.filter((d) => d.employee_id === e.id).map((d) => `${T(docName(d))} ${d.expires_on || ""}`.trim()).join(", ")])]);
    } else if (tab === "benefits") {
      const year = today().slice(0, 4), kinds = ["permits", "insurance", "social", "tickets", "benefits"];
      const spent = await ask(db.from("expenses").select("employee_id, category, amount").eq("business_id", A.biz.id).is("cancelled_at", null).in("category", ["housing", ...kinds]).gte("expense_date", year + "-01-01").lte("expense_date", year + "-12-31"));
      const of = (k, id) => sum(spent.filter((s) => s.category === k && (id === undefined || s.employee_id === id)), (s) => s.amount);
      const given = (e, k) => (e[k + "_kind"] === "cash" ? "+" + money(e[k]) : e[k + "_kind"] === "provided" ? pill("Provided by the shop", "ok") : e[k + "_kind"] === "included" ? "Included in the basic salary" : "—");
      $("y-body").innerHTML = `<div class="kpis">${["housing", ...kinds].map((k) => `<div class="kpi"><div class="l">${CAT[k]}</div><div class="v">${money(of(k))}</div></div>`).join("")}</div>` + table([who,
        { label: "Housing", html: (x) => given(x.e, "housing") }, { label: "Transport", html: (x) => given(x.e, "transport") },
        ...kinds.map((k, i) => ({ label: ["Permits", "Insurance", "Social insurance", "Tickets", "Other"][i], num: true, get: (x) => (of(k, x.e.id) ? money(of(k, x.e.id)) : "—") })),
        { label: "", act: true, html: (x) => `<button class="btn" data-c="${x.e.id}">+ Cost</button>` },
      ], rows, { onRow: true, empty: "No staff files yet. Press “Add from my staff” or “+ Employee”." }) + `<p class="muted small">Costs of this year. They are expenses of the shop and are never taken from the salary.</p>
        <button class="btn" id="y-room">+ Staff housing cost</button> <span class="muted small">The rent of a shared room goes here once, for everyone who lives in it.</span>`;
      bindRows($("y-body"), rows, (x) => fileOf(x.e.id));
      $("y-body").querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => expenseForm({ employee_id: b.dataset.c, category: "permits", covers_months: 12 })));
      $("y-room").onclick = () => expenseForm({ category: "housing", covers_months: 1 });
      sheet = () => csvDownload(`benefits-${year}.csv`, [["Employee", "Housing", "Transport", ...kinds.map((k) => CAT[k])], ...rows.map(({ e }) => [e.name, T(GIVEN[e.housing_kind]), T(GIVEN[e.transport_kind]), ...kinds.map((k) => of(k, e.id))])]);
    } else {
      $("y-body").innerHTML = table([who, { label: "Basic salary", num: true, get: (x) => money(now(x).salary) },
        { label: "Allowances", num: true, html: (x) => (allow(now(x)) ? "+" + money(allow(now(x))) : "—") + (x.e.housing_kind === "provided" ? `<div class="muted small">Housing provided</div>` : "") },
        { label: "Bonus", num: true, get: (x) => (x.p && num(x.p.additions) ? "+" + money(x.p.additions) : "—") }, { label: "Taken off", num: true, get: (x) => (x.p && num(x.p.deductions) ? "−" + money(x.p.deductions) : "—") },
        { label: "To receive", num: true, html: (x) => (x.p ? `<b>${money(x.p.net)}</b>` : "—") }, { label: "Payment", html: (x) => (x.p ? payPill(num(x.p.net), num(x.p.paid_amount)) : pill("Not added yet")) },
        { label: "", act: true, html: (x) => `<button class="btn ghost" data-e="${x.e.id}">Staff file</button>` },
      ], rows, { onRow: true, empty: "No one with a salary yet. Press “Add from my staff” or “+ Employee”." });
      bindRows($("y-body"), rows, (x) => (x.p ? payForm(x) : toast("Press “Add this month's salaries” first", "warn")));
      pickMonth("hr");
      sheet = () => csvDownload(`salaries-${month.slice(0, 7)}.csv`, [["Employee", "Job", "Basic salary", "Housing", "Transport", "Other allowance", "Bonus", "Taken off", "To receive", "Paid", "Notes"],
        ...rows.filter((x) => x.p).map(({ e, p }) => [e.name, e.job || "", p.salary, p.housing, p.transport, p.other_allowance, p.additions, p.deductions, p.net, p.paid_amount, p.notes || ""])]);
    }
    $("y-body").querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => fileOf(b.dataset.e)));
    $("y-export").onclick = () => sheet();
    $("y-add").onclick = () => employeeForm();
    if ($("y-load")) $("y-load").onclick = () => loadStaff(fresh);
    if ($("y-open")) $("y-open").onclick = (ev) => run(async () => {
      ev.target.disabled = true;
      try {
        await ask(db.from("payroll").insert(open.map(({ e }) => ({ business_id: A.biz.id, employee_id: e.id, month, salary: e.salary, housing: e.housing, transport: e.transport, other_allowance: e.other_allowance }))));
        toast("Added as unpaid");
      } finally { VIEWS.hr(); }
    });
  };

  // ---------- who changed what ----------
  let logOf = ""; // one person's changes, or everyone's
  const byName = (l) => l.by_name || T("Not known");
  const when = (l) => new Date(l.changed_at).toLocaleString(Lang.locale(), { timeZone: RZ, dateStyle: "medium", timeStyle: "short" });
  const logWho = (l) => (l.kind === "employees" ? l.row_id : (l.now || l.was).employee_id);
  const hrLog = (id) => {
    let x = db.from("money_log").select("*").eq("business_id", A.biz.id).in("kind", ["employees", "payroll", "employee_documents", "expenses"]).or("kind.neq.expenses,now->>employee_id.not.is.null");
    if (id) x = x.or(`row_id.eq.${id},now->>employee_id.eq.${id},was->>employee_id.eq.${id}`);
    return ask(x.order("id", { ascending: false }).limit(500)).then((l) => l.filter((r) => logWho(r)));
  };
  const FIELD = { name: "Name", job: "Job title", phone: "Phone", nationality: "Nationality", birth_date: "Date of birth", started_on: "Started work on", left_on: "Last day", on_payroll: "Gets a salary", is_active: "Works here now",
    salary: "Basic salary", housing: "Housing allowance", transport: "Transport allowance", other_allowance: "Other allowance", housing_kind: "Housing", transport_kind: "Transport", additions: "Bonus, overtime", deductions: "Taken off",
    net: "To receive", paid_amount: "Paid so far", payment_method: "Paid by", notes: "Notes", kind: "Document type", label: "Document name", number: "Number", expires_on: "Expires on",
    category: "Kind", paid_to: "Paid to", amount: "Amount", expense_date: "Bill date", covers_months: "It covers", due_date: "Pay before", cancelled_at: "Cancelled", employee_id: "Employee" };
  const MONEY = ["salary", "housing", "transport", "other_allowance", "additions", "deductions", "net", "paid_amount", "amount"];
  const say = (k, v) => v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? T(v ? "Yes" : "No") : MONEY.includes(k) ? money(v) : T(/_kind$/.test(k) ? GIVEN[v] : k === "kind" ? DOC[v] : k === "category" ? CAT[v]
    : k === "payment_method" ? PAY[v] : k === "covers_months" ? COVERS.find((c) => c[0] === v)[1] : k === "cancelled_at" ? "Yes" : k === "employee_id" ? people.find((e) => e.id === v)?.name || "—" : String(v));
  const TITLE = { employees: ["Staff file added", "Staff file changed", "Staff file removed"], payroll: ["Salary added", "Salary changed"], employee_documents: ["Document added", "Document changed", "Document removed"], expenses: ["Cost added", "Cost changed"] };
  const logTitle = (l) => TITLE[l.kind][!l.was ? 0 : l.now ? 1 : 2];
  const logAbout = (l) => { const x = l.now || l.was; return l.kind === "payroll" ? x.month.slice(0, 7) : l.kind === "employee_documents" ? T((x.kind === "other" && x.label) || DOC[x.kind]) : l.kind === "expenses" ? T(CAT[x.category]) : ""; };
  const logLines = (l) => { // what it was, and what it is now
    const a = l.was || {}, b = l.now;
    if (!b) return [];
    const keys = Object.keys(FIELD).filter((k) => k in b && (l.was ? JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null) || (k === "number" && b.number_changed) : l.kind === "payroll" ? k === "net" : l.kind === "expenses" ? k === "amount" : false));
    return keys.map((k) => [FIELD[k], l.was ? say(k, a[k]) : null, say(k, b[k])]);
  };
  async function drawChanges() {
    const log = await hrLog(logOf), gone = {};
    log.forEach((l) => { if (l.kind === "employees") gone[l.row_id] ||= (l.now || l.was).name; });
    const whose = (l) => people.find((e) => e.id === logWho(l))?.name || gone[logWho(l)] || "—";
    $("y-body").innerHTML = `<div class="filters"><select id="h-who" aria-label="Employee"><option value="">Everyone</option>${people.map((e) => `<option value="${e.id}" ${e.id === logOf ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></div>` + table([
      { label: "Date", html: (l) => `<span dir="auto">${when(l)}</span>` }, { label: "Changed by", html: (l) => `<b class="shop-name">${esc(byName(l))}</b>` }, { label: "Employee", html: (l) => `<span class="shop-name">${esc(whose(l))}</span>` },
      { label: "What changed", html: (l) => `<b>${logTitle(l)}</b>${logAbout(l) ? ` · <span>${esc(logAbout(l))}</span>` : ""}${logLines(l).map(([f, a, b]) => `<div class="small chg"><span class="muted">${f}</span> <span class="shop-name">${a === null ? "" : `<s class="muted">${esc(a)}</s> ${["ar", "ur"].includes(Lang.cur) ? "←" : "→"} `}${esc(b)}</span></div>`).join("")}` },
    ], log, { empty: "No changes yet." }) + `<p class="muted small">The last 500 changes. Nobody can edit or erase this list, and document numbers show only their last 3 characters.</p>`;
    $("h-who").onchange = () => { logOf = $("h-who").value; run(VIEWS.hr); };
    return () => csvDownload(`hr-changes-${today()}.csv`, [["Date", "Changed by", "Employee", "What changed"], ...log.map((l) => [when(l), byName(l), whose(l), [T(logTitle(l)), logAbout(l), ...logLines(l).map(([f, a, b]) => `${T(f)}: ${a === null ? "" : a + " → "}${b}`)].filter(Boolean).join(" · ")])]);
  }

  // the people who already sign in to this shop, management included
  function loadStaff(list) {
    const label = { owner: "Owner", manager: "Manager", supervisor: "Supervisor", accountant: "Accountant", cashier: "Cashier" };
    openModal({
      title: "Add from my staff", wide: true, saveLabel: "Add",
      html: `<p class="muted small">Tick the people you want a file for. Someone who takes no salary, like an owner, can have a file with salary 0.</p>
        ${list.map((m, i) => `<div class="staffrow"><label class="check"><input type="checkbox" data-i="${i}" ${m.role === "owner" ? "" : "checked"} /> <span><b class="shop-name">${esc(m.full_name || m.email)}</b><br><span class="muted small">${label[m.role] || ""}</span></span></label>
          <label>Basic salary<input type="number" min="0" step="0.01" data-pay="${i}" /></label></div>`).join("")}`,
      onSave: async () => {
        const add = [...document.querySelectorAll("#modal-body [data-i]:checked")].map((b) => ({ m: list[b.dataset.i], s: num($("modal-body").querySelector(`[data-pay="${b.dataset.i}"]`).value || 0) }));
        if (!add.length) throw new Error("Tick at least one person");
        await ask(db.from("employees").insert(add.map(({ m, s }) => ({ business_id: A.biz.id, user_id: m.user_id, name: (m.full_name || m.email || "").trim().slice(0, 80), job: T(label[m.role] || ""), salary: s, on_payroll: s > 0 || m.role !== "owner" }))));
        toast("Saved"); VIEWS.hr();
      },
    });
  }

  function employeeForm(e = {}, docs = [], me = null) {
    const own = e.id && e.user_id === A.user.id && me?.role !== "owner"; // the database refuses it too
    const given = (key, label) => ({ key: key + "_kind", label, type: "select", value: e[key + "_kind"] || "none", options: Object.entries(GIVEN) });
    const mine = docs.filter((d) => d.employee_id === e.id), n = (key, label, v) => ({ key, label, type: "number", step: "0.01", value: v ?? 0 });
    openModal({
      title: e.id ? e.name : "New employee", wide: true, hideSave: own,
      fields: [{ key: "name", label: "Name", value: e.name, required: true }, { key: "job", label: "Job title", value: e.job }, { key: "phone", label: "Phone", value: e.phone, dir: "ltr" }, { key: "nationality", label: "Nationality", value: e.nationality },
        { key: "birth", label: "Date of birth", type: "date", value: e.birth_date }, { key: "started", label: "Started work on", type: "date", value: e.started_on },
        { key: "on", label: "Gets a salary", type: "checkbox", value: e.on_payroll ?? true }, ...(e.id ? [{ key: "active", label: "Works here now", type: "checkbox", value: e.is_active }] : []),
        n("salary", "Basic salary", e.salary), n("other_allowance", "Other allowance", e.other_allowance), given("housing", "Housing"), n("housing", "Housing allowance", e.housing), given("transport", "Transport"), n("transport", "Transport allowance", e.transport)],
      html: `${own ? `<p class="error">Only the owner can change your own file</p>` : ""}<p class="muted small" id="y-room-note">The shop gives the housing, so nothing is added to the salary. Write its rent once in Benefits, “+ Staff housing cost”.</p><p>Each month: <b id="y-net"></b></p>${e.id ? `<p class="muted small">A new salary counts from the next month you add. Months already added stay as they are.</p>` : ""}
        <div class="sub-h">Documents</div><div id="d-rows"></div><button type="button" class="btn ghost" id="d-add">+ Document</button>
        <p class="muted small">Permit, insurance and ticket costs go in with “+ Cost” in Benefits, not in the salary.</p>`,
      onSave: async () => {
        const list = [...document.querySelectorAll("#d-rows .docrow")].map((r) => ({ id: r.dataset.id || null, kind: r.querySelector("select").value, label: r.querySelector(".lb").value.trim() || null, number: r.querySelector(".no").value.trim() || null, expires_on: r.querySelector(".ex").value || null }))
          .filter((d) => d.id || d.number || d.expires_on || d.label);
        const row = { name: val("name"), job: val("job"), phone: val("phone"), nationality: val("nationality"), birth_date: val("birth"), started_on: val("started"), on_payroll: val("on"), salary: val("salary") ?? 0,
          other_allowance: val("other_allowance") ?? 0, ...Object.fromEntries(["housing", "transport"].flatMap((k) => [[k + "_kind", val(k + "_kind")], [k, val(k + "_kind") === "cash" ? val(k) ?? 0 : 0]])),
          ...(e.id ? { is_active: val("active"), left_on: val("active") ? null : e.left_on || today() } : {}) };
        if (e.id) await ask(db.from("employees").update(row).eq("id", e.id));
        else e.id = (await ask(db.from("employees").insert({ ...row, business_id: A.biz.id }).select("id").single())).id; // kept, so saving again after an error doesn't add the person twice
        const gone = mine.filter((d) => !list.some((x) => x.id === d.id)).map((d) => d.id);
        if (gone.length) await ask(db.from("employee_documents").delete().in("id", gone));
        for (const { id, ...d } of list) await ask(id ? db.from("employee_documents").update(d).eq("id", id) : db.from("employee_documents").insert({ ...d, business_id: A.biz.id, employee_id: e.id }));
        toast("Saved"); VIEWS.hr();
      },
    });
    const add = rowsEditor("d-rows", mine, (d) => `<div class="docrow" data-id="${d.id || ""}"><label>Document type<select>${Object.entries(DOC).map(([k, v]) => `<option value="${k}" ${k === (d.kind || "national_id") ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="lbl">Document name<input class="lb" maxlength="60" value="${esc(d.label || "")}" /></label><label>Number<input class="no" maxlength="60" dir="ltr" autocomplete="off" value="${esc(d.number || "")}" /></label>
      <label>Expires on<input class="ex" type="date" value="${d.expires_on || ""}" /></label><button type="button" class="x" aria-label="Remove">×</button></div>`);
    const draw = () => {
      for (const k of ["housing", "transport"]) $("f-" + k).closest("label").style.visibility = val(k + "_kind") === "cash" ? "" : "hidden"; // keeps its place, so the boxes don't jump
      $("y-room-note").classList.toggle("hidden", val("housing_kind") !== "provided");
      $("y-net").textContent = money(num(val("salary")) + num(val("other_allowance")) + sum(["housing", "transport"], (k) => (val(k + "_kind") === "cash" ? val(k) : 0)));
      document.querySelectorAll("#d-rows .docrow").forEach((r) => r.querySelector(".lbl").classList.toggle("hidden", r.querySelector("select").value !== "other"));
    };
    $("d-add").onclick = () => { add(); draw(); };
    $("modal-body").oninput = () => $("d-rows") && draw(); draw();
    if (!e.id || own || !e.is_active) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost"; b.style.color = "var(--danger)"; b.textContent = "Remove from staff";
    $("modal-body").append(b);
    b.onclick = () => run(async () => {
      if (!confirm("Remove this person? A file with salaries or costs is kept and marked as left. An unused file is erased.")) return;
      const how = await ask(db.rpc("hr_remove", { p_employee_id: e.id, p_left_on: today() }));
      closeModal(); toast(how === "left" ? "Marked as left. Past months stay as they are." : "File erased"); VIEWS.hr();
    });
  }

  function payForm({ e, p }) {
    const n = (key, label) => ({ key, label, type: "number", step: "0.01", value: p[key] });
    openModal({
      title: `${e.name} · ${p.month.slice(0, 7)}`,
      fields: [n("salary", "Basic salary"), ...[["housing", "Housing allowance"], ["transport", "Transport allowance"]].filter(([k]) => e[k + "_kind"] === "cash" || num(p[k])).map((x) => n(...x)), n("other_allowance", "Other allowance"), n("additions", "Bonus, overtime"), n("deductions", "Taken off (advance, absence)"),
        { key: "paid", label: "Paid so far", type: "number", step: "0.01", value: p.paid_amount }, { key: "method", label: "Paid by", type: "select", value: p.payment_method, options: HOW.slice(0, 2) }, { key: "notes", label: "Notes", value: p.notes, full: true }],
      html: `<p>To receive: <b id="y-net"></b> <button type="button" class="btn ghost" id="y-full">Paid in full</button></p>`,
      onSave: async () => {
        if (net() < 0) throw new Error("Taken off is more than the salary");
        await ask(db.from("payroll").update({ ...Object.fromEntries(["salary", ...ALLOW, "additions", "deductions"].map((k) => [k, val(k) ?? 0])), paid_amount: paidNow(net()), payment_method: val("method"), notes: val("notes") }).eq("id", p.id));
        toast("Saved"); VIEWS[A.view]();
      },
    });
    const net = () => Math.round((sum(["salary", ...ALLOW, "additions"], val) - (val("deductions") ?? 0)) * 100) / 100, draw = () => ($("y-net").textContent = money(net()));
    $("modal-body").oninput = () => $("y-full") && draw(); draw();
    $("y-full").onclick = () => ($("f-paid").value = net());
  }

  // =====================================================================
  //  WHAT WE OWE
  // =====================================================================
  VIEWS.owed = async () => {
    const b = A.biz.id;
    await loadPeople();
    const [pur, exp, pay, loans] = await Promise.all([ask(db.from("purchases").select("*, suppliers(name)").eq("business_id", b).neq("payment_status", "paid")), ask(db.from("expenses").select("*").eq("business_id", b).is("cancelled_at", null)),
      ask(db.from("payroll").select("*, employees(*)").eq("business_id", b)), ask(db.from("loans").select("*").eq("business_id", b).is("cancelled_at", null).order("created_at"))]);
    const rows = [
      ...pur.map((x) => ({ kind: "Supplier", who: x.suppliers?.name || "—", date: x.purchase_date, total: num(x.total), paid: num(x.paid_amount), open: () => run(() => purchaseDetail(x)) })),
      ...exp.map((x) => ({ kind: CAT[x.category], who: [x.paid_to, forWho(x)].filter(Boolean).join(" · "), date: x.due_date || x.expense_date, total: num(x.amount), paid: num(x.paid_amount), open: () => expenseForm(x) })),
      ...pay.map((x) => ({ kind: "Salary", who: x.employees.name, date: monthEnd(x.month), total: num(x.net), paid: num(x.paid_amount), open: () => payForm({ e: x.employees, p: x }) })),
      ...loans.map((x) => ({ kind: "Loan", who: x.owed_to, date: x.due_date || "", total: num(x.amount), paid: num(x.paid_amount), open: () => loanForm(x) })),
    ].filter((x) => x.total - x.paid > 0.004).sort((x, y) => (x.date || "9") < (y.date || "9") ? -1 : 1);
    const rest = (x) => x.total - x.paid, group = (f) => sum(rows.filter(f), rest), late = (x) => x.date && x.date < today();
    $("main").innerHTML = head("What we owe", `<button class="btn" id="w-export">Export Excel (CSV)</button><button class="btn primary" id="w-add">+ Loan</button>`) + `
      <div class="kpis"><div class="kpi"><div class="l">Total</div><div class="v">${cur(sum(rows, rest))}</div></div><div class="kpi"><div class="l">Suppliers</div><div class="v">${money(group((x) => x.kind === "Supplier"))}</div></div>
        <div class="kpi"><div class="l">Salaries</div><div class="v">${money(group((x) => x.kind === "Salary"))}</div></div><div class="kpi"><div class="l">Loans</div><div class="v">${money(group((x) => x.kind === "Loan"))}</div></div>
        <div class="kpi"><div class="l">Expenses</div><div class="v">${money(group((x) => !["Supplier", "Salary", "Loan"].includes(x.kind)))}</div></div></div><div id="w-body"></div>`;
    $("w-body").innerHTML = table([
      { label: "Date", html: (x) => (x.date ? `${x.date} ${late(x) ? pill("Late", "bad") : ""}` : "—") }, { label: "Kind", html: (x) => `<b>${x.kind}</b>` }, { label: "Owed to", html: (x) => `<span class="shop-name">${esc(x.who)}</span>` },
      { label: "Total", num: true, get: (x) => money(x.total) }, { label: "Paid", num: true, get: (x) => money(x.paid) }, { label: "Still to pay", num: true, html: (x) => `<b style="color:var(--danger)">${money(rest(x))}</b>` },
    ], rows, { onRow: true, empty: "Nothing to pay. Everything written here is paid." });
    bindRows($("w-body"), rows, (x) => x.open());
    $("w-add").onclick = () => loanForm();
    $("w-export").onclick = () => csvDownload(`owed-${today()}.csv`, [["Date", "Kind", "Owed to", "Total", "Paid", "Still to pay"], ...rows.map((x) => [x.date, T(x.kind), x.who, x.total, x.paid, rest(x).toFixed(2)])]);
  };
  function loanForm(x = {}) {
    openModal({
      title: x.id ? "Loan" : "New loan",
      fields: [{ key: "owed_to", label: "Owed to", value: x.owed_to, required: true }, { key: "amount", label: "Amount", type: "number", step: "0.01", value: x.amount, required: true },
        { key: "paid", label: "Paid back so far", type: "number", step: "0.01", value: x.paid_amount ?? 0 }, { key: "due", label: "Pay before", type: "date", value: x.due_date }, { key: "notes", label: "Notes", value: x.notes, full: true }],
      html: `<p class="muted small">A loan is money to pay back. It isn't counted as a cost in Money.</p>`,
      onSave: async () => {
        const row = { owed_to: val("owed_to"), amount: val("amount"), paid_amount: paidNow(val("amount")), due_date: val("due"), notes: val("notes") };
        if (!(row.amount > 0)) throw new Error("Write the amount");
        await ask(x.id ? db.from("loans").update(row).eq("id", x.id) : db.from("loans").insert({ ...row, business_id: A.biz.id }));
        toast("Saved"); VIEWS.owed();
      },
    });
    cancelButton("loans", x, "owed");
  }
})();
