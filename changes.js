// Aqiq Tech POS: changes.js, add or return items on an order that is already paid.
// Load it in index.html after app.js. It adds its own "Orders" button and windows.
// The totals here are a preview: change_order() in the database does the real sums.
(() => {
  const REASONS = [
    ["Wrong item", "صنف خاطئ"], ["Customer changed their mind", "العميل غيّر رأيه"], ["Quality problem", "مشكلة في الجودة"],
    ["Took too long", "تأخر الطلب"], ["Item not available", "الصنف غير متوفر"], ["Other", "سبب آخر"],
  ];
  let orders = [], unpaid = {}, ed = null;       // ed = {order, back: {line_id: qty}}
  let reason = null, made = null, method = "cash";
  const time = (d) => new Date(d).toLocaleTimeString([], { timeZone: RZ, hour: "2-digit", minute: "2-digit" });
  const needs09 = (e) => (/could not find the function|schema cache/i.test(errText(e)) ? "Run 09_order_changes.sql in Supabase first." : errText(e));

  // ---------- buttons and windows ----------
  const btn = document.createElement("button");
  btn.className = "btn ghost";
  btn.textContent = "Orders";
  document.querySelector("#view-pos .topactions").prepend(btn);

  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <div class="modal hidden" id="m-orders"><div class="modal-box" style="max-width:560px">
      <h2>Orders in this session · الطلبات</h2>
      <p class="muted small">Tap an order to print it, or to add and remove items.</p>
      <input id="or-search" inputmode="numeric" placeholder="Order number" autocomplete="off" style="margin-bottom:10px" />
      <div id="or-list"></div>
      <div class="modal-actions"><button class="btn" data-close>Close</button></div></div></div>
    <div class="modal hidden" id="m-change"><div class="modal-box" id="ch-box"></div></div>`;
  document.body.append(...wrap.children);

  const box = document.createElement("div");
  box.className = "edit-box hidden";
  $("cart").before(box);

  // ---------- list of orders ----------
  async function fetchOrders() {
    const { data, error } = await db.rpc("session_orders", { p_shift_id: S.shift.id });
    if (error) throw new Error(needs09(error));
    orders = data;
    // declined cards (15_card_declines.sql): shown in the order that was paid after them, or on their own
    const { data: declines } = await db.rpc("session_declines", { p_shift_id: S.shift.id });
    unpaid = {};
    (declines || []).forEach((d) => {
      const o = orders.find((x) => x.id === d.order_id);
      if (o) (o.declines ||= []).push(d);
      else if (!d.order_id) (unpaid[d.sale_id] ||= []).push(d);
    });
  }
  btn.onclick = async () => {
    if (ed) return toast("Save or cancel the change you started first.", "warn");
    if (S.cart.length) return toast("Finish or clear the current order first.", "warn");
    btn.disabled = true;
    try { await fetchOrders(); $("or-search").value = ""; drawList(); openModal("m-orders"); }
    catch (e) { toast(errText(e), "err"); }
    finally { btn.disabled = false; }
  };
  $("or-search").oninput = drawList;
  const statusHtml = (o) => (o.status === "void" ? `<span class="st bad">Cancelled · ملغي</span>`
    : o.changed_at ? `<span class="st warn">Changed · معدّل</span>` : `<span class="st ok">Completed · مكتمل</span>`);
  const changeText = (c) => [
    c.returned.length ? "Removed " + c.returned.map((x) => `${Number(x.qty)} × ${x.name}`).join(", ") + (c.reason ? ` (${c.reason})` : "") : "",
    c.added.length ? "Added " + c.added.map((x) => `${Number(x.qty)} × ${x.name}`).join(", ") : "",
  ].filter(Boolean).join("; ");

  const declineText = (d) => `${time(d.created_at)} Card declined, ${money(d.amount)} not charged · بطاقة مرفوضة`;
  const HOW = { card: ["by card", "بالبطاقة"], cash: ["in cash", "نقدًا"], mixed: ["cash + card", "نقد وبطاقة"] };
  // o.total can change later when items are added or removed, so the line gives no amount
  const paidText = (o) => { const [en, ar] = HOW[o.payment_method] || ["", ""]; return `${time(o.created_at)} Then paid ${en} · تم الدفع ${ar}`; };
  // a sale whose card was declined and that nobody paid: not an order, so it has no number
  const unpaidHtml = (list) => {
    const last = list[list.length - 1];
    return `<div class="line order-row" style="cursor:default">
        <span class="n">Not paid · ${time(last.created_at)}</span><span class="lt">${money(last.amount)}</span>
        <span class="addons"><span class="st bad">Declined · مرفوضة</span></span>
        <span class="addons">${last.items.map((l) => `${Number(l.qty)} × ${esc(l.name)}`).join(", ")}</span>
        ${list.map((d) => `<span class="note">❌ ${declineText(d)}</span>`).join("")}
      </div>`;
  };

  function drawList() {
    const s = $("or-search").value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
    const list = orders.filter((o) => String(o.order_no).includes(s)).slice(0, 40);
    const rows = list.map((o) => [o.created_at, `<button class="line order-row" data-o="${o.id}">
        <span class="n">#${o.order_no} · ${time(o.created_at)}</span><span class="lt">${money(o.total)}</span>
        <span class="addons">${statusHtml(o)}</span>
        <span class="addons">${o.lines.map((l) => `${Number(l.qty)} × ${esc(l.name)}`).join(", ") || "All items removed"}</span>
        ${(o.declines || []).map((d) => `<span class="note">❌ ${declineText(d)}</span>`).join("")}
        ${o.declines ? `<span class="note"><b>✅ ${paidText(o)}</b></span>` : ""}
        ${(o.changes || []).map((c) => `<span class="note">${esc(changeText(c))}</span>`).join("")}
      </button>`]);
    if (!s) Object.values(unpaid).forEach((l) => rows.push([l[l.length - 1].created_at, unpaidHtml(l)]));
    $("or-list").innerHTML = rows.sort((a, b) => new Date(b[0]) - new Date(a[0])).map((r) => r[1]).join("") || `<p class="muted">${orders.length ? "No order with that number." : "No orders in this session yet."}</p>`;
    $("or-list").querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => detail(orders.find((o) => o.id === b.dataset.o))));
  }

  // ---------- one order: what is in it, what changed, receipt ----------
  function detail(o) {
    const live = o.status !== "void";
    $("ch-box").innerHTML = `<h2>Order #${o.order_no}</h2>
      <p>${statusHtml(o)} <span class="muted small">${time(o.created_at)}</span></p>
      ${o.lines.map((l) => `<div class="summary-row"><span>${Number(l.qty)} × ${esc(l.name)}${l.addons.length ? `<br><span class="muted small">+ ${l.addons.map(esc).join(", ")}</span>` : ""}</span><b>${money(l.unit * l.qty)}</b></div>`).join("")}
      <div class="summary-row" style="border-top:1px dashed var(--line)"><span>Total</span><b>${withCur(money(o.total), esc(S.biz.currency))}</b></div>
      ${(o.declines || []).length ? `<div class="ask">Payment · الدفع</div>${o.declines.map((d) => `<p class="small" style="margin:0 0 4px">❌ ${declineText(d)}</p>`).join("")}<p class="small" style="margin:0 0 8px">✅ ${paidText(o)}</p>` : ""}
      ${(o.changes || []).length ? `<div class="ask">What changed · التعديلات</div>${o.changes.map((c) => `<p class="small" style="margin:0 0 8px"><b>${time(c.created_at)}</b> ${esc(changeText(c))}<br><span class="muted">Total ${money(c.old_total)} → ${money(c.new_total)}</span></p>`).join("")}` : ""}
      ${live ? `<button class="btn block" id="od-print">Print receipt · طباعة الفاتورة</button>
        <button class="btn primary block" id="od-edit" style="margin-top:8px">Add or remove items · إضافة أو حذف</button>` : ""}
      <div class="modal-actions"><button class="btn ghost" data-close>Close</button></div>`;
    if (live) {
      $("od-print").onclick = () => printOrder(o);
      $("od-edit").onclick = () => { closeModal("m-change"); start(o); };
    }
    openModal("m-change");
  }
  const printOrder = (o) => printReceipt(receiptHtml({
    biz: { ...S.biz, vat_enabled: o.vat_enabled, vat_rate: o.vat_rate, vat_mode: o.vat_mode },
    branch: S.branch, cashier: S.member.full_name || S.user.email, order: o,
    lines: o.lines.map((l) => ({ ...l, qty: Number(l.qty), unit: Number(l.unit) })),
  }), receiptSettings(S.biz).paper);

  // ---------- change mode: the order panel shows the old items, the menu adds new ones ----------
  function start(order) {
    ed = { order, back: {} };
    closeModal("m-orders");
    setMode();
  }
  function stop() { ed = null; clearOrder(); setMode(); }
  function setMode() {
    $("order-types").classList.toggle("hidden", !!ed);
    document.querySelector(".cart-side .customer").classList.toggle("hidden", !!ed);
    box.classList.toggle("hidden", !ed);
    $("btn-clear").textContent = ed ? "Cancel change" : "Clear";
    $("cart-empty").textContent = ed ? "Tap an item in the menu to add it" : "Tap an item to start an order";
    if (!ed) { $("t-sub").previousElementSibling.textContent = "Subtotal"; $("btn-pay").textContent = "Pay"; }
    renderCart();
  }
  function drawBox() {
    box.innerHTML = `<div class="edit-head"><b>Changing order #${ed.order.order_no}</b><span class="muted small">${time(ed.order.created_at)}</span></div>` +
      ed.order.lines.map((l) => {
        const b = ed.back[l.id] || 0, q = Number(l.qty);
        return `<div class="old-line ${b ? "back" : ""}">
          <span class="n">${q} × ${esc(l.name)}${l.addons.length ? `<br><span class="muted small">+ ${l.addons.map(esc).join(", ")}</span>` : ""}
            ${b ? `<br><span class="small">Removing ${b} of ${q}</span>` : ""}</span>
          ${b ? "" : `<button class="btn rm-old" data-l="${l.id}" data-d="1">Remove · حذف</button>`}
          <span class="ret ${b ? "" : "hidden"}"><button data-l="${l.id}" data-d="-1" ${b ? "" : "disabled"} aria-label="Remove one less">−</button><b>${b}</b>
            <button data-l="${l.id}" data-d="1" ${b < q ? "" : "disabled"} aria-label="Remove one more">+</button></span></div>`;
      }).join("");
    box.querySelectorAll("[data-d]").forEach((x) => (x.onclick = () => {
      const l = ed.order.lines.find((y) => y.id === x.dataset.l);
      ed.back[l.id] = Math.max(0, Math.min(Number(l.qty), (ed.back[l.id] || 0) + Number(x.dataset.d)));
      renderTotals();
    }));
  }
  const returns = () => Object.entries(ed.back).filter(([, n]) => n > 0).map(([line_id, qty]) => ({ line_id, qty }));

  function preview() {
    const o = ed.order;
    const sum = round2(o.lines.reduce((s, l) => s + round2(l.unit * (l.qty - (ed.back[l.id] || 0))), 0)
      + S.cart.reduce((s, l) => s + round2(unitPrice(l) * l.qty), 0));
    const rate = o.vat_enabled ? Number(o.vat_rate) : 0;
    let vat = 0, total = sum;
    if (rate && o.vat_mode === "inclusive") vat = round2(sum - round2(sum / (1 + rate / 100)));
    else if (rate) { vat = round2(sum * rate / 100); total = round2(sum + vat); }
    return { vat, total, delta: round2(total - o.total) };
  }

  // app.js calls renderTotals() after every cart change
  const normalTotals = renderTotals;
  renderTotals = function () {
    if (!ed) return normalTotals();
    drawBox();
    const p = preview();
    $("t-sub").previousElementSibling.textContent = "Already paid";
    $("t-sub").textContent = money(ed.order.total);
    $("t-vat").textContent = money(p.vat);
    $("t-total").textContent = money(p.total);
    $("btn-pay").disabled = !returns().length && !S.cart.length;
    $("btn-pay").textContent = p.delta > 0 ? `Collect ${money(p.delta)}` : p.delta < 0 ? `Give back ${money(-p.delta)}` : "Save change";
  };

  const normalPay = $("btn-pay").onclick, normalClear = $("btn-clear").onclick, normalEnd = $("btn-close-shift").onclick;
  $("btn-pay").onclick = () => (ed ? ask() : normalPay());
  $("btn-clear").onclick = () => (ed ? stop() : normalClear());
  $("btn-close-shift").onclick = () => (ed ? toast("Save or cancel the change you started first.", "warn") : normalEnd());

  // ---------- reason, money, save ----------
  // same rule as the database: money goes back the way it was paid
  function split(delta) {
    const o = ed.order;
    if (delta >= 0) return method === "cash" ? { cash: delta, card: 0 } : { cash: 0, card: delta };
    const back = -delta;
    if (method === "cash") { const c = Math.min(back, o.cash_amount); return { cash: -c, card: -round2(back - c) }; }
    const c = Math.min(back, o.card_amount); return { card: -c, cash: -round2(back - c) };
  }
  const moneyText = (m) => [
    m.cash > 0 ? `Collect ${money(m.cash)} in cash` : m.cash < 0 ? `Give back ${money(-m.cash)} in cash` : "",
    m.card > 0 ? `Collect ${money(m.card)} by card on the terminal` : m.card < 0 ? `Refund ${money(-m.card)} to the card on the terminal` : "",
  ].filter(Boolean).join(". ") || "No money to collect or give back";

  function ask() {
    reason = null; made = null;
    const o = ed.order, p = preview();
    const choose = p.delta > 0 || (p.delta < 0 && o.cash_amount > 0 && o.card_amount > 0);
    method = p.delta < 0 && !(o.cash_amount > 0) ? "card" : "cash";
    const back = returns().length > 0;
    $("ch-box").innerHTML = `<h2>Change order #${o.order_no}</h2>
      ${back ? `<div class="ask">Why is it removed? · سبب الحذف</div>
        <div class="reasons" id="ch-reasons">${REASONS.map(([en, ar], i) => `<button type="button" data-i="${i}">${en}<br><span class="ar">${ar}</span></button>`).join("")}</div>
        <input id="ch-other" class="hidden" maxlength="200" placeholder="Write the reason" style="margin-bottom:12px" />
        <div class="ask">Was it already made? · هل تم تحضيره؟</div>
        <div class="seg two" id="ch-made"><button type="button" data-m="0">No, back to stock</button><button type="button" data-m="1">Yes, count as waste</button></div>` : ""}
      ${choose ? `<div class="ask">${p.delta > 0 ? "How does the customer pay the difference?" : "Give back as"}</div>
        <div class="seg two" id="ch-method"><button type="button" data-m="cash">Cash</button><button type="button" data-m="card">Card</button></div>` : ""}
      <div class="pay-total">${p.delta < 0 ? "−" : ""}${withCur(money(Math.abs(p.delta)), esc(S.biz.currency))}</div>
      <p id="ch-money" style="text-align:center"></p>
      <label class="check print-check"><input type="checkbox" id="ch-print" ${receiptSettings(S.biz).auto_print ? "checked" : ""} /> Print the new receipt</label>
      <p class="error" id="ch-error" role="alert"></p>
      <div class="modal-actions"><button class="btn ghost" data-close>Back</button><button class="btn primary big" id="ch-save">Save change</button></div>`;
    const pick = (id, test) => $(id)?.querySelectorAll("button").forEach((b) => b.classList.toggle("on", test(b)));
    const draw = () => {
      pick("ch-reasons", (b) => REASONS[b.dataset.i][0] === reason);
      pick("ch-made", (b) => made !== null && (b.dataset.m === "1") === made);
      pick("ch-method", (b) => b.dataset.m === method);
      $("ch-other")?.classList.toggle("hidden", reason !== "Other");
      $("ch-money").textContent = moneyText(split(p.delta));
    };
    $("ch-reasons")?.querySelectorAll("button").forEach((b) => (b.onclick = () => { reason = REASONS[b.dataset.i][0]; draw(); if (reason === "Other") $("ch-other").focus(); }));
    $("ch-made")?.querySelectorAll("button").forEach((b) => (b.onclick = () => { made = b.dataset.m === "1"; draw(); }));
    $("ch-method")?.querySelectorAll("button").forEach((b) => (b.onclick = () => { method = b.dataset.m; draw(); }));
    $("ch-save").onclick = () => save(back);
    draw();
    openModal("m-change");
  }

  async function save(back) {
    const err = (t) => ($("ch-error").textContent = t);
    const why = reason === "Other" ? $("ch-other").value.trim() : reason;
    if (back && !why) return err(reason === "Other" ? "Write the reason." : "Choose why it is removed.");
    if (back && made === null) return err("Say whether it was already made.");
    err("");
    const b = $("ch-save"), print = $("ch-print").checked, id = ed.order.id;
    b.disabled = true;
    try {
      const { data, error } = await db.rpc("change_order", {
        p_shift_id: S.shift.id, p_order_id: id, p_expected_total: ed.order.total, p_returns: returns(),
        p_lines: S.cart.map((l) => ({ product_id: l.product.id, qty: l.qty, addon_ids: l.addons.map((a) => a.id), note: l.note || null })),
        p_method: method, p_reason: why || null, p_was_made: back ? made : null,
      });
      if (error) throw new Error(needs09(error));
      stop();
      refreshLowStock(true);
      const gone = data.status === "void";
      $("ch-box").innerHTML = `<h2>Order #${data.order_no} ${gone ? "cancelled" : "changed"}</h2>
        <p style="font-size:18px"><b>${moneyText({ cash: Number(data.cash_change), card: Number(data.card_change) })}</b></p>
        <p class="muted">${gone ? "All items were removed." : `New total ${withCur(money(data.total), esc(S.biz.currency))}`}</p>
        <div class="modal-actions">${gone ? "" : `<button class="btn ghost" id="ch-again">Print receipt</button>`}<button class="btn primary" data-close>Done</button></div>`;
      if (gone) return;
      const receipt = async () => {
        try {
          await fetchOrders();
          await printOrder(orders.find((x) => x.id === id));
        } catch (e) { toast("The change is saved, but the receipt didn't print: " + errText(e), "err"); }
      };
      $("ch-again").onclick = receipt;
      if (print) receipt();
    } catch (e) { err(errText(e)); b.disabled = false; }
  }
})();
