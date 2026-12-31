// Aqiq Tech POS: changes.js, add or return items on an order that is already paid.
// Load it in index.html after app.js. It adds its own "Orders" button and windows.
// The totals here are a preview: change_order() in the database does the real sums.
(() => {
  const REASONS = [
    ["Wrong item", "صنف خاطئ"], ["Customer changed their mind", "العميل غيّر رأيه"], ["Quality problem", "مشكلة في الجودة"],
    ["Took too long", "تأخر الطلب"], ["Item not available", "الصنف غير متوفر"], ["Other", "سبب آخر"],
  ];
  let orders = [], unpaid = {}, pinReady = false, ed = null;       // ed = {order, back: {line_id: qty}}
  let reason = null, made = null, method = "cash";
  const time = (d) => new Date(d).toLocaleTimeString(Lang.locale(), { timeZone: RZ, hour: "2-digit", minute: "2-digit" });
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
    await sendRefundLog();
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
    // full refunds (16_refunds.sql). Before that file is run nothing changes here
    const { data: rf } = await db.rpc("session_refunds", { p_shift_id: S.shift.id });
    pinReady = !!rf?.pin_ready;
    orders.forEach((o) => {
      o.canRefund = !!rf;
      o.tapped = !!rf?.tapped.includes(o.id);
      o.refund = rf?.refunds.find((x) => x.order_id === o.id);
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
  const refundOpen = (o) => o.refund && o.refund.status !== "done";
  const statusHtml = (o) => (refundOpen(o) ? `<span class="st warn">Refund not finished · استرجاع غير مكتمل</span>`
    : o.refund ? `<span class="st bad">Refunded · مسترجع</span>` : o.status === "void" ? `<span class="st bad">Cancelled · ملغي</span>`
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
        ${o.refund ? `<span class="note"><b>↩️ ${esc(refundText(o))}</b></span>` : ""}
      </button>`]);
    if (!s) Object.values(unpaid).forEach((l) => rows.push([l[l.length - 1].created_at, unpaidHtml(l)]));
    $("or-list").innerHTML = rows.sort((a, b) => new Date(b[0]) - new Date(a[0])).map((r) => r[1]).join("") || `<p class="muted">${orders.length ? "No order with that number." : "No orders in this session yet."}</p>`;
    $("or-list").querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => detail(orders.find((o) => o.id === b.dataset.o))));
  }

  // ---------- one order: what is in it, what changed, receipt ----------
  function detail(o) {
    if (refundOpen(o)) return settle(o);
    const live = o.status !== "void";
    $("ch-box").innerHTML = `<h2>Order #${o.order_no}</h2>
      <p>${statusHtml(o)} <span class="muted small">${time(o.created_at)}</span></p>
      ${o.lines.map((l) => `<div class="summary-row"><span>${Number(l.qty)} × ${esc(l.name)}${l.addons.length ? `<br><span class="muted small">+ ${l.addons.map(esc).join(", ")}</span>` : ""}</span><b>${money(l.unit * l.qty)}</b></div>`).join("")}
      <div class="summary-row" style="border-top:1px dashed var(--line)"><span>Total</span><b>${withCur(money(o.total), esc(S.biz.currency))}</b></div>
      ${(o.declines || []).length ? `<div class="ask">Payment · الدفع</div>${o.declines.map((d) => `<p class="small" style="margin:0 0 4px">❌ ${declineText(d)}</p>`).join("")}<p class="small" style="margin:0 0 8px">✅ ${paidText(o)}</p>` : ""}
      ${(o.changes || []).length ? `<div class="ask">What changed · التعديلات</div>${o.changes.map((c) => `<p class="small" style="margin:0 0 8px"><b>${time(c.created_at)}</b> ${esc(changeText(c))}<br><span class="muted">Total ${money(c.old_total)} → ${money(c.new_total)}</span></p>`).join("")}` : ""}
      ${o.refund ? `<div class="ask">Refund · الاسترجاع</div><p class="small">↩️ ${esc(refundText(o))}</p>` : ""}
      ${live ? `<button class="btn block" id="od-print">Print receipt · طباعة الفاتورة</button>
        <button class="btn primary block" id="od-edit" style="margin-top:8px">Add or remove items · إضافة أو حذف</button>
        ${o.canRefund ? `<button class="btn block rm-old" id="od-refund" style="margin-top:8px">Full refund · استرجاع كامل</button>` : ""}` : ""}
      <div class="modal-actions"><button class="btn ghost" data-close>Close</button></div>`;
    if (live) {
      $("od-print").onclick = () => printOrder(o);
      $("od-edit").onclick = () => { closeModal("m-change"); start(o); };
      if (o.canRefund) $("od-refund").onclick = () => refundForm(o);
    }
    openModal("m-change");
  }
  const printOrder = (o) => printReceipt(receiptHtml({
    biz: { ...S.biz, vat_enabled: o.vat_enabled, vat_rate: o.vat_rate, vat_mode: o.vat_mode },
    branch: S.branch, cashier: S.member.full_name || S.user.email, order: o,
    lines: o.lines.map((l) => ({ ...l, qty: Number(l.qty), unit: Number(l.unit) })),
  }), receiptSettings(S.biz).paper);

  // ---------- full refund: a reason, the policy, and a manager's PIN ----------
  const REFUND_REASONS = [
    ["Wrong order", "طلب خاطئ"], ["Quality problem", "مشكلة في الجودة"], ["Took too long", "تأخر الطلب"],
    ["Item not available", "الصنف غير متوفر"], ["Charged by mistake", "تم الدفع بالخطأ"], ["Other", "سبب آخر"],
  ];
  const digits = (s) => s.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
  const PIN = `<label>Manager PIN · الرقم السري للمدير
    <input id="rf-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" /></label>`;
  const refundText = (o) => {
    const r = o.refund, parts = [Number(r.card_amount) ? `${money(r.card_amount)} to the card` : "", Number(r.cash_amount) ? `${money(r.cash_amount)} in cash` : ""];
    return `${time(r.finished_at || r.created_at)} ${refundOpen(o) ? "Refund started" : "Refunded"} ${parts.filter(Boolean).join(" + ")} (${r.reason})`;
  };

  // NearPay's answers wait on the device until the database has them
  const RLOG = "aqiq_refunds";
  const rlog = () => { try { return JSON.parse(localStorage.getItem(RLOG)) || []; } catch { return []; } };
  async function sendRefundLog() {
    for (const [id, result] of rlog()) {
      const { error } = await db.rpc("finish_refund", { p_refund_id: id, p_result: result }).then((x) => x, (e) => ({ error: e }));
      if (error && !error.code) return false; // no connection: again later
      localStorage.setItem(RLOG, JSON.stringify(rlog().filter((x) => x[0] !== id)));
    }
    return true;
  }
  addEventListener("online", () => { if (S.shift) sendRefundLog(); });

  // nothing on the page can be touched while the bank is giving the money back
  let waiting = false;
  document.addEventListener("click", (e) => { if (waiting) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  function refundForm(o) {
    if (!pinReady) return toast("A manager must set a refund PIN first: Management, Orders, My refund PIN.", "warn");
    if (o.tapped && !window.AqiqRefund) return toast("This order was paid by a card tap. Refund it on that device, with the latest Aqiq POS app.", "warn");
    const card = Number(o.card_amount), cash = Number(o.cash_amount), id = crypto.randomUUID();
    let why = null, wasMade = null;
    $("ch-box").innerHTML = `<h2>Refund order #${o.order_no}</h2>
      <div class="pay-total">${withCur(money(o.total), esc(S.biz.currency))}</div>
      <p>The whole order is refunded, the same way it was paid · استرجاع كامل بنفس طريقة الدفع</p>
      ${card ? `<div class="summary-row"><span>${o.tapped ? "To the same card, by tapping it" : "On the card machine, to the same card. Do this first"}</span><b>${money(card)}</b></div>` : ""}
      ${cash ? `<div class="summary-row"><span>In cash · نقدًا</span><b>${money(cash)}</b></div>` : ""}
      <div class="ask">Reason · السبب</div>
      <div class="reasons" id="rf-reasons">${REFUND_REASONS.map(([en, ar], i) => `<button type="button" data-i="${i}">${en}<br><span class="ar">${ar}</span></button>`).join("")}</div>
      <input id="rf-other" class="hidden" maxlength="200" placeholder="Write the reason" style="margin-bottom:12px" />
      <div class="ask">Was it already made? · هل تم تحضيره؟</div>
      <div class="seg two" id="rf-made"><button type="button" data-m="0">No, back to stock</button><button type="button" data-m="1">Yes, count as waste</button></div>
      <div class="policy"><b>⚠️ Refunds must follow management's policy. If this one doesn't, you may be held responsible.</b>
        <p dir="rtl">يجب أن يتوافق الاسترجاع مع سياسة الإدارة، وقد تتحمل المسؤولية عند مخالفتها.</p>
        <label class="check"><input type="checkbox" id="rf-ack" /> I acknowledge · أقر بذلك</label></div>
      ${PIN}
      <p class="error" id="rf-error" role="alert"></p>
      <div class="modal-actions"><button class="btn ghost" data-close>Back</button><button class="btn primary big" id="rf-go">Refund ${money(o.total)}</button></div>`;
    const on = (box, b) => $(box).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    $("rf-reasons").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      why = REFUND_REASONS[b.dataset.i][0]; on("rf-reasons", b);
      $("rf-other").classList.toggle("hidden", why !== "Other");
      if (why === "Other") $("rf-other").focus();
    }));
    $("rf-made").querySelectorAll("button").forEach((b) => (b.onclick = () => { wasMade = b.dataset.m === "1"; on("rf-made", b); }));
    $("rf-go").onclick = async () => {
      const err = (t) => { $("rf-error").textContent = t; $("rf-error").scrollIntoView({ block: "nearest" }); };
      const reason = why === "Other" ? $("rf-other").value.trim() : why, pin = digits($("rf-pin").value);
      if (!reason) return err(why ? "Write the reason." : "Choose the reason.");
      if (wasMade === null) return err("Say whether it was already made.");
      if (!$("rf-ack").checked) return err("Tick “I acknowledge” first · ضع علامة على الإقرار أولًا");
      if (pin.length !== 6) return err("The manager must type their 6-digit PIN.");
      err("");
      $("rf-go").disabled = true;
      try {
        const { data, error } = await db.rpc("start_refund", { p_refund_id: id, p_shift_id: S.shift.id, p_order_id: o.id,
          p_reason: reason, p_was_made: wasMade, p_acknowledged: true, p_pin: pin });
        if (error) throw error;
        if (data.error) { $("rf-pin").value = ""; throw new Error(data.error); }
        if (data.status === "done") return refunded(o);
        await tapRefund(o, data);
      } catch (e) { if ($("rf-go")) { err(errText(e)); $("rf-go").disabled = false; } else toast(errText(e), "err"); }
    };
    openModal("m-change");
  }

  async function tapRefund(o, r) {
    const show = (text) => { const p = $("rf-wait"); if (p && text) p.textContent = text; };
    $("ch-box").innerHTML = `<h2>Refund order #${o.order_no}</h2>
      <div class="pay-total">${withCur(money(r.card_amount), esc(S.biz.currency))}</div>
      <p style="text-align:center"><b>Tap the same card or phone that paid · استخدم نفس البطاقة</b></p>
      <p id="rf-wait" role="status" style="text-align:center;white-space:pre-line"></p>`;
    openModal("m-change");
    waiting = true;
    let res;
    try { res = await window.AqiqRefund({ id: r.id, paymentId: r.payment_id, halalas: Math.round(r.card_amount * 100) }, show); }
    catch { res = { state: "unknown" }; }
    finally { waiting = false; }
    try { localStorage.setItem(RLOG, JSON.stringify([...rlog(), [r.id, res.state]])); } catch {}
    const saved = await sendRefundLog();
    if (res.state === "approved") return refunded(o, !saved);
    message(res.state === "failed" ? "Not refunded · لم يتم الاسترجاع" : "Refund not clear yet",
      res.state === "failed" ? `${res.text || "The refund was cancelled."}\nNo money was given back, and the order has not changed.`
        : "NearPay gave no clear answer. Don't refund again. A manager must look for it in NearPay, then open this order in Orders.");
  }
  function message(title, text) {
    $("ch-box").innerHTML = `<h2>${title}</h2><p style="white-space:pre-line">${esc(text)}</p>
      <div class="modal-actions"><button class="btn primary" data-close>OK</button></div>`;
    closeModal("m-orders");
    openModal("m-change");
  }
  function refunded(o, unsaved) {
    const card = Number(o.card_amount), cash = Number(o.cash_amount);
    refreshLowStock(true);
    message(`Order #${o.order_no} refunded · تم الاسترجاع`, [
      card ? `${money(card)} refunded to the card.` : "", cash ? `Give back ${money(cash)} in cash.` : "",
      unsaved ? "No internet: the order updates by itself when the connection is back. Don't refund it again." : ""].filter(Boolean).join("\n"));
  }

  // NearPay gave no clear answer, or the app closed in the middle: a manager looks and decides
  function settle(o) {
    const r = o.refund;
    $("ch-box").innerHTML = `<h2>Order #${o.order_no}: was it refunded?</h2>
      <p>Look for this refund in the NearPay dashboard: <b>${money(r.card_amount)}</b> at ${time(r.created_at)}.</p>
      <p class="muted small" style="overflow-wrap:anywhere">Payment ID: ${esc(r.payment_id || "")}</p>
      ${PIN}
      <p class="error" id="rf-error" role="alert"></p>
      <button class="btn primary block" data-r="approved">Yes, NearPay shows the refund</button>
      <button class="btn block" data-r="failed" style="margin-top:8px">No, it was not refunded</button>
      <div class="modal-actions"><button class="btn ghost" data-close>Back</button></div>`;
    $("ch-box").querySelectorAll("[data-r]").forEach((b) => (b.onclick = async () => {
      const pin = digits($("rf-pin").value);
      if (pin.length !== 6) return ($("rf-error").textContent = "The manager must type their 6-digit PIN.");
      b.disabled = true;
      try {
        const { data, error } = await db.rpc("finish_refund", { p_refund_id: r.id, p_result: b.dataset.r, p_pin: pin });
        if (error) throw error;
        if (data.error) throw new Error(data.error);
        if (data.status === "done") refunded(o);
        else message("Not refunded", "The order has not changed. You can start the refund again.");
      } catch (e) { $("rf-error").textContent = errText(e); $("rf-pin").value = ""; b.disabled = false; }
    }));
    openModal("m-change");
  }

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
    $("t-vat-row").classList.toggle("hidden", !ed.order.vat_enabled);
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
    if (p.delta < 0 && pinReady) return toast("Money back needs a full refund with a manager PIN. Refund the order, then make a new one.", "warn");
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
