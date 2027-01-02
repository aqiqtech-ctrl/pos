// Aqiq Tech POS: admin-acc.js, the accountant's panel: money, items and profit, usage, supplier prices,
// expenses, salaries and what the shop owes. Needs 25_accounting.sql. Load it right after admin.js.
// Orders, purchases and cashier sessions are the same pages as in Management. There is no menu here:
// for the accountant role the database itself refuses any change to products, prices or categories.
(() => {
  const CAT = { rent: "Rent", electricity: "Electricity", water: "Water", internet: "Internet and phone", maintenance: "Maintenance", government: "Government fees",
    marketing: "Marketing", delivery: "Delivery", bank: "Bank and card fees", transport: "Transport", supplies: "Cleaning and supplies", other: "Other" };
  const COVERS = [[0, "That day only"], [1, "1 month"], [3, "3 months"], [6, "6 months"], [12, "1 year"]];
  const HOW = [["bank_transfer", "Bank transfer"], ["cash", "Cash"], ["card", "Card"]];
  const num = Number, sum = (l, f) => l.reduce((s, x) => s + num(f(x) || 0), 0);
  const nm = (x) => (["ar", "ur"].includes(Lang.cur) && x.name_ar ? x.name_ar : x.name);
  const cur = (n) => withCur(money(n), A.biz.currency);
  const ask = async (p) => { // before the SQL file is run
    try { return await q(p); } catch (e) {
      if (!/could not find|schema cache|does not exist/i.test(errText(e))) throw e;
      $("main").innerHTML = `<div class="empty">Run 25_accounting.sql in Supabase first.</div>`;
      throw new Error("Run 25_accounting.sql in Supabase first.");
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
    const rows = await get(month), live = rows.filter((x) => !x.cancelled_at);
    $("main").innerHTML = head("Expenses", `<button class="btn" id="x-copy">Copy last month's bills</button><button class="btn" id="x-export">Export Excel (CSV)</button><button class="btn primary" id="x-add">+ Expense</button>`) + `
      <div class="filters">${monthPick("x-month", month)}</div>
      <div class="kpis"><div class="kpi"><div class="l">Total</div><div class="v">${cur(sum(live, (x) => x.amount))}</div></div><div class="kpi"><div class="l">Paid</div><div class="v">${cur(sum(live, (x) => x.paid_amount))}</div></div>
        <div class="kpi"><div class="l">Still to pay</div><div class="v">${cur(sum(live, (x) => x.amount - x.paid_amount))}</div></div></div><div id="x-body"></div>
      <p class="muted small">Write here what isn't a supplier purchase or a salary: rent, electricity, internet, repairs…</p>`;
    $("x-body").innerHTML = table([
      { label: "Date", get: (x) => x.expense_date }, { label: "Kind", html: (x) => `<b>${CAT[x.category]}</b>` }, { label: "Paid to", html: (x) => `<span class="shop-name">${esc(x.paid_to || "")}</span>` },
      { label: "Covers", html: (x) => COVERS.find((c) => c[0] === x.covers_months)[1] }, { label: "Payment", html: (x) => (x.cancelled_at ? pill("Cancelled") : payPill(num(x.amount), num(x.paid_amount))) },
      { label: "Amount", num: true, html: (x) => (x.cancelled_at ? `<s>${money(x.amount)}</s>` : money(x.amount)) },
    ], rows, { onRow: true, empty: "No expenses in this month." });
    bindRows($("x-body"), rows, expenseForm);
    pickMonth("expenses");
    $("x-add").onclick = () => expenseForm();
    $("x-export").onclick = () => csvDownload(`expenses-${month.slice(0, 7)}.csv`, [["Date", "Kind", "Paid to", "Amount", "Paid", "Paid by", "Notes"], ...live.map((x) => [x.expense_date, T(CAT[x.category]), x.paid_to || "", x.amount, x.paid_amount, T(PAY[x.payment_method]), x.notes || ""])]);
    $("x-copy").onclick = () => run(async () => {
      const was = (await get(monthsBack(month, 1))).filter((x) => !x.cancelled_at && x.covers_months === 1 && !live.some((y) => y.category === x.category && (y.paid_to || "") === (x.paid_to || "")));
      if (!was.length) return toast("Last month has no monthly bills that are missing here", "warn");
      if (!confirm(`Copy ${was.length} monthly bills as unpaid? You can correct the amounts after.`)) return;
      await ask(db.from("expenses").insert(was.map((x) => ({ business_id: A.biz.id, branch_id: x.branch_id, category: x.category, paid_to: x.paid_to, amount: x.amount,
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
  function expenseForm(x = {}) {
    const inMonth = today().startsWith(month?.slice(0, 7) || "") || !month ? today() : month;
    openModal({
      title: x.id ? "Expense" : "New expense", hideSave: !!x.cancelled_at,
      fields: [
        { key: "category", label: "Kind", type: "select", value: x.category || "rent", options: Object.entries(CAT) }, { key: "amount", label: "Amount", type: "number", step: "0.01", value: x.amount, required: true },
        { key: "paid_to", label: "Paid to", value: x.paid_to }, { key: "date", label: "Bill date", type: "date", value: x.expense_date || inMonth, required: true },
        { key: "covers", label: "It covers", type: "select", value: x.covers_months ?? 1, options: COVERS }, { key: "due", label: "Pay before", type: "date", value: x.due_date },
        { key: "paid", label: "Paid so far", type: "number", step: "0.01", value: x.paid_amount ?? 0 }, { key: "method", label: "Paid by", type: "select", value: x.payment_method || "bank_transfer", options: HOW },
        { key: "notes", label: "Notes", value: x.notes, full: true }],
      html: `<p class="muted small">A bill that covers months is counted over those months, from the first day of its month.</p>`,
      onSave: async () => {
        const row = { category: val("category"), amount: val("amount"), paid_to: val("paid_to"), expense_date: val("date"), covers_months: num(val("covers")), due_date: val("due"), paid_amount: paidNow(val("amount")), payment_method: val("method"), notes: val("notes") };
        if (!(row.amount > 0)) throw new Error("Write the amount");
        await ask(x.id ? db.from("expenses").update(row).eq("id", x.id) : db.from("expenses").insert({ ...row, business_id: A.biz.id }));
        month = row.expense_date.slice(0, 8) + "01"; toast("Saved"); if (A.view === "owed") VIEWS.owed(); else VIEWS.expenses();
      },
    });
    cancelButton("expenses", x, A.view === "owed" ? "owed" : "expenses");
  }

  // =====================================================================
  //  SALARIES
  // =====================================================================
  VIEWS.salaries = async () => {
    month ||= today().slice(0, 8) + "01";
    const [people, pays] = await Promise.all([ask(db.from("employees").select("*").eq("business_id", A.biz.id).order("name")), ask(db.from("payroll").select("*").eq("business_id", A.biz.id).eq("month", month))]);
    const rows = people.map((e) => ({ e, p: pays.find((p) => p.employee_id === e.id) })).filter((x) => x.p || x.e.is_active), open = rows.filter((x) => !x.p);
    $("main").innerHTML = head("Salaries", `<button class="btn" id="y-export">Export Excel (CSV)</button><button class="btn ${people.length ? "" : "primary"}" id="y-add">+ Employee</button>${open.length ? `<button class="btn primary" id="y-open">Add this month's salaries</button>` : ""}`) + `
      <div class="filters">${monthPick("x-month", month)}</div>
      <div class="kpis"><div class="kpi"><div class="l">Salaries</div><div class="v">${cur(sum(pays, (p) => p.net))}</div></div><div class="kpi"><div class="l">Paid</div><div class="v">${cur(sum(pays, (p) => p.paid_amount))}</div></div>
        <div class="kpi"><div class="l">Still to pay</div><div class="v">${cur(sum(pays, (p) => p.net - p.paid_amount))}</div></div></div><div id="y-body"></div>`;
    $("y-body").innerHTML = table([
      { label: "Employee", html: (x) => `<b class="shop-name">${esc(x.e.name)}</b>${x.e.job ? `<div class="muted small">${esc(x.e.job)}</div>` : ""}` }, { label: "Salary", num: true, get: (x) => money(x.p ? x.p.salary : x.e.salary) },
      { label: "Added", num: true, get: (x) => (x.p && num(x.p.additions) ? "+" + money(x.p.additions) : "—") }, { label: "Taken off", num: true, get: (x) => (x.p && num(x.p.deductions) ? "−" + money(x.p.deductions) : "—") },
      { label: "To receive", num: true, html: (x) => (x.p ? `<b>${money(x.p.net)}</b>` : "—") }, { label: "Payment", html: (x) => (x.p ? payPill(num(x.p.net), num(x.p.paid_amount)) : pill("Not added yet")) },
      { label: "", act: true, html: (x) => `<button class="btn ghost" data-e="${x.e.id}">Employee</button>` },
    ], rows, { onRow: true, empty: "Add your employees first. They don't need a login." });
    bindRows($("y-body"), rows, (x) => (x.p ? payForm(x) : toast("Press “Add this month's salaries” first", "warn")));
    $("y-body").querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => employeeForm(people.find((e) => e.id === b.dataset.e))));
    pickMonth("salaries");
    $("y-add").onclick = () => employeeForm();
    if ($("y-open")) $("y-open").onclick = (ev) => run(async () => {
      ev.target.disabled = true;
      try { await ask(db.from("payroll").insert(open.map((x) => ({ business_id: A.biz.id, employee_id: x.e.id, month, salary: x.e.salary })))); toast("Added as unpaid"); } finally { VIEWS.salaries(); }
    });
    $("y-export").onclick = () => csvDownload(`salaries-${month.slice(0, 7)}.csv`, [["Employee", "Job", "Salary", "Added", "Taken off", "To receive", "Paid", "Notes"], ...rows.filter((x) => x.p).map(({ e, p }) => [e.name, e.job || "", p.salary, p.additions, p.deductions, p.net, p.paid_amount, p.notes || ""])]);
  };
  function employeeForm(e = {}) {
    openModal({
      title: e.id ? "Employee" : "New employee",
      fields: [{ key: "name", label: "Name", value: e.name, required: true }, { key: "job", label: "Job", value: e.job }, { key: "salary", label: "Monthly salary", type: "number", step: "0.01", value: e.salary, required: true },
        ...(e.id ? [{ key: "active", label: "Works here now", type: "checkbox", value: e.is_active }] : [])],
      html: e.id ? `<p class="muted small">A new salary counts from the next month you add. Months already added stay as they are.</p>` : "",
      onSave: async () => {
        const row = { name: val("name"), job: val("job"), salary: val("salary") ?? 0, ...(e.id ? { is_active: val("active") } : {}) };
        await ask(e.id ? db.from("employees").update(row).eq("id", e.id) : db.from("employees").insert({ ...row, business_id: A.biz.id }));
        toast("Saved"); VIEWS.salaries();
      },
    });
  }
  function payForm({ e, p }) {
    openModal({
      title: `${e.name} · ${p.month.slice(0, 7)}`,
      fields: [{ key: "salary", label: "Salary", type: "number", step: "0.01", value: p.salary, required: true }, { key: "additions", label: "Added (overtime, bonus)", type: "number", step: "0.01", value: p.additions },
        { key: "deductions", label: "Taken off (advance, absence)", type: "number", step: "0.01", value: p.deductions }, { key: "paid", label: "Paid so far", type: "number", step: "0.01", value: p.paid_amount },
        { key: "method", label: "Paid by", type: "select", value: p.payment_method, options: HOW.slice(0, 2) }, { key: "notes", label: "Notes", value: p.notes }],
      html: `<p>To receive: <b id="y-net"></b> <button type="button" class="btn ghost" id="y-full">Paid in full</button></p>`,
      onSave: async () => {
        if (net() < 0) throw new Error("Taken off is more than the salary");
        await ask(db.from("payroll").update({ salary: val("salary") ?? 0, additions: val("additions") ?? 0, deductions: val("deductions") ?? 0, paid_amount: paidNow(net()), payment_method: val("method"), notes: val("notes") }).eq("id", p.id));
        toast("Saved"); VIEWS[A.view]();
      },
    });
    const net = () => Math.round(((val("salary") ?? 0) + (val("additions") ?? 0) - (val("deductions") ?? 0)) * 100) / 100, draw = () => ($("y-net").textContent = money(net()));
    $("modal-body").oninput = () => $("y-net") && draw(); draw();
    $("y-full").onclick = () => ($("f-paid").value = net());
  }

  // =====================================================================
  //  WHAT WE OWE
  // =====================================================================
  VIEWS.owed = async () => {
    const b = A.biz.id;
    const [pur, exp, pay, loans] = await Promise.all([ask(db.from("purchases").select("*, suppliers(name)").eq("business_id", b).neq("payment_status", "paid")), ask(db.from("expenses").select("*").eq("business_id", b).is("cancelled_at", null)),
      ask(db.from("payroll").select("*, employees(*)").eq("business_id", b)), ask(db.from("loans").select("*").eq("business_id", b).is("cancelled_at", null).order("created_at"))]);
    const rows = [
      ...pur.map((x) => ({ kind: "Supplier", who: x.suppliers?.name || "—", date: x.purchase_date, total: num(x.total), paid: num(x.paid_amount), open: () => run(() => purchaseDetail(x)) })),
      ...exp.map((x) => ({ kind: CAT[x.category], who: x.paid_to || "", date: x.due_date || x.expense_date, total: num(x.amount), paid: num(x.paid_amount), open: () => expenseForm(x) })),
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
