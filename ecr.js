// Aqiq POS: ecr.js, sends the amount from the Pay window to the Geidea card machine and reads its answer.
//   this page -> WebECR (Geidea's program on the same Windows computer) -> card machine (USB or WiFi)
// Only the stores listed here can use it, and only on a computer where a manager has set it up.
// Everywhere else this file changes nothing. Needs 17_ecr_payments.sql for real payments.
//
// The message names in LINK still have to be checked against Geidea's own WebECR guide.
(() => {
  const STORES = [563632]; // Delamo Fast Food
  if (window.AqiqAndroid || window.top !== window) return; // the Android app has its own card payments

  const modal = $("m-pay"), methods = $("mp-methods");
  const KEY = "aqiq_ecr", ANSWER_MS = 180000, CONNECT_MS = 10000;
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const keep = (k, v) => (v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k));
  const allowed = () => !!S.branch && STORES.includes(Number(S.branch.store_no));
  const conf = () => { const c = load(KEY + "_setup"); return allowed() && c?.branch === S.branch.id ? c : null; };
  const cur = (n) => withCur(money(n), S.biz.currency);

  // =====================================================================
  //  The practice machine: answers like WebECR, but nothing is connected
  // =====================================================================
  class Practice {
    constructor() { setTimeout(() => this.onopen?.(), 200); }
    say(m) { setTimeout(() => this.onmessage?.({ data: JSON.stringify(m) }), 200); }
    send(text) {
      const m = JSON.parse(text);
      if (m.Operation === "CONNECT") this.say({ Event: "OnConnect" });
      if (m.Operation === "PURCHASE") {
        this.amount = m.Amount;
        $("ecr-sim").classList.remove("hidden");
        $("ecr-sim").onclick = (e) => {
          const a = e.target.dataset?.sim;
          if (!a) return;
          $("ecr-sim").classList.add("hidden");
          if (a === "cut") return this.onclose?.();
          this.say({ Event: "OnDataReceive", JsonResult: JSON.stringify({ TransactionAmount: this.amount,
            TransactionResponseEnglish: a === "yes" ? "APPROVED" : "DECLINED", TransactionAuthCode: "123456", RetrievalReferenceNumber: "000000000001" }) });
        };
      }
    }
    close() { $("ecr-sim").classList.add("hidden"); }
  }

  // =====================================================================
  //  LINK: one connection to WebECR. halalas = null only tests the link.
  //  Ends once, with {state: ok | approved | declined | failed | unknown, text}.
  //  failed: the amount never reached the machine. unknown: it did, and the answer isn't clear.
  // =====================================================================
  function talk(c, halalas, number, show = () => {}) {
    return new Promise((done) => {
      let ws, timer, asked = false, over = false;
      const end = (r) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        try { ws.send(JSON.stringify({ Event: "CONNECTION", Operation: "DISCONNECT" })); } catch {}
        try { ws.close(); } catch {}
        done(r);
      };
      const lost = (text) => end(asked ? { state: "unknown" } : { state: "failed", text });
      timer = setTimeout(() => lost("The card machine didn't answer. Check that it is on and its cable is in."), CONNECT_MS);
      try { ws = c.practice ? new Practice() : new WebSocket(`ws://localhost:${c.webecr}/messages`); }
      catch { return end({ state: "failed", text: "This browser can't reach WebECR." }); }
      ws.onerror = ws.onclose = () => lost("WebECR isn't running on this computer, or the browser blocked it.");
      ws.onopen = () => ws.send(JSON.stringify({ Event: "CONNECTION", Operation: "CONNECT", ConnectionMode: c.mode,
        ...(c.mode === "COM" ? { ComName: c.com, BraudRate: String(c.baud), DataBits: "8", Parity: "none" } // "BraudRate" is WebECR's own spelling
          : { IpAddress: c.ip, Port: Number(c.port) }) }));
      ws.onmessage = (e) => {
        if (over) return;
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.Event === "OnConnect") {
          if (asked) return; // one connection asks for one payment, once
          if (halalas === null) return end({ state: "ok" });
          asked = true;
          clearTimeout(timer);
          timer = setTimeout(() => lost(), ANSWER_MS);
          try {
            ws.send(JSON.stringify({ Event: "TRANSACTION", Operation: "PURCHASE", Amount: (halalas / 100).toFixed(2),
              ECRNumber: number, PrintSettings: "1", AppId: "11" }));
          } catch { return lost(); }
          return show("Customer: tap or insert the card · مرر البطاقة على الجهاز");
        }
        if (m.Event === "OnTerminalAction" && m.TerminalAction === "USER_CANCELLED_AND_TIMEOUT" && asked)
          return end({ state: "unknown", text: "Cancelled or timed out on the card machine." }); // until Geidea confirms this always means "not charged"
        if (m.Event === "OnError") return lost("The card machine isn't connected to WebECR. Check the cable and the port in Terminal.");
        if (m.Event === "OnDisConnect") return lost("The card machine disconnected.");
        if (m.Event !== "OnDataReceive" || !asked) return;
        let r;
        try { r = typeof m.JsonResult === "string" ? JSON.parse(m.JsonResult) : m.JsonResult; } catch {}
        const answer = String(r?.TransactionResponseEnglish || "").trim().toUpperCase();
        if (!answer) return; // not the final answer
        if (answer !== "APPROVED") return end(/DECLINE|REJECT|INSUFFICIENT|INCORRECT PIN|EXPIRED/.test(answer)
          ? { state: "declined", text: "Card declined, not charged · البطاقة مرفوضة" } : { state: "unknown", text: `The machine said: ${answer}` });
        if (Math.round(Number(r.TransactionAmount) * 100) !== halalas)
          return end({ state: "unknown", text: `The machine approved a different amount: ${r.TransactionAmount}` });
        end({ state: "approved", code: r.TransactionAuthCode || null, ref: r.RetrievalReferenceNumber || null }); // never the card number
      };
    });
  }

  // =====================================================================
  //  The Pay window
  // =====================================================================
  const box = document.createElement("div");
  box.className = "hidden";
  box.style.cssText = "text-align:center;margin:4px 0 12px";
  box.innerHTML = `
    <div class="muted small hidden" id="ecr-test">PRACTICE: no card is charged and the order is not saved · وضع التجربة</div>
    <p id="ecr-status" role="status" style="white-space:pre-line;font-weight:600;margin:8px 0"></p>
    <div id="ecr-sim" class="hidden" style="display:grid;gap:8px;margin-bottom:10px">
      <span class="muted small">Pretend the card machine answers:</span>
      <button type="button" class="btn" data-sim="yes">✅ Approved</button>
      <button type="button" class="btn" data-sim="no">❌ Declined</button>
      <button type="button" class="btn" data-sim="cut">🔌 Cable pulled out</button></div>
    <button type="button" class="btn primary big" id="ecr-pay">Pay now · <span lang="ar">ادفع الآن</span></button>`;
  $("mp-mixed-box").after(box);
  const css = document.createElement("style");
  css.textContent = "#ecr-sim.hidden{display:none!important}";
  document.head.append(css);

  let busy = false, here = null, sale = null;
  const say = (t) => { $("ecr-status").textContent = t || ""; };
  function setBusy(on) {
    busy = on;
    modal.querySelectorAll("button, input").forEach((b) => { if (!b.dataset.sim) b.disabled = on; });
  }
  // the window stays open while a card is being charged
  document.addEventListener("click", (e) => {
    if (busy && !e.target.dataset?.sim && e.target.closest?.("button, a, .modal")) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

  const openPay = $("btn-pay").onclick, choose = setPayMethod;
  $("btn-pay").onclick = () => {
    const on = !!conf();
    (on ? ["card", "mixed", "cash"] : ["cash", "card", "mixed"]).forEach((m) => methods.append(methods.querySelector(`[data-m="${m}"]`)));
    openPay();
    if (on) setPayMethod("card");
  };
  setPayMethod = function (m) {
    choose(m);
    const on = !!conf() && m !== "cash";
    box.classList.toggle("hidden", !on);
    $("ecr-test").classList.toggle("hidden", !conf()?.practice);
    $("mp-confirm").classList.toggle("hidden", on);
    say("");
  };

  // ---------- declined cards: they join the order when it is paid after all ----------
  let sending = false;
  const log = () => load(KEY + "_declines") || [];
  function record(name, args) { try { keep(KEY + "_declines", [...log(), [name, args]]); } catch { return; } sendLog(); }
  async function sendLog() {
    if (sending) return;
    sending = true;
    try {
      for (let next; (next = log()[0]);) {
        const { error } = await rpc(...next);
        if (error && !error.code) break; // no connection: later
        if (error) console.warn(next[0], error);
        const rest = log().slice(1);
        keep(KEY + "_declines", rest.length ? rest : null);
      }
    } catch (e) { console.warn(e); } finally { sending = false; }
  }
  const joinDeclines = (id, order) => { if (id && order?.id) record("link_card_declines", { p_sale_id: id, p_order_id: order.id }); };
  const rpc = db.rpc.bind(db), clear = clearOrder;
  clearOrder = function () { sale = null; clear(); };
  db.rpc = (name, ...rest) => (name !== "create_order" || !sale ? rpc(name, ...rest) : (async () => {
    const id = sale, res = await rpc(name, ...rest);
    if (!res.error) joinDeclines(id, res.data);
    return res;
  })());

  // ---------- 1. check the order, then charge the card ----------
  const call = async (p, save) => {
    const { data, error } = await rpc("ecr_order", { ...p.order, p_payment_id: p.id, p_save: save, p_amount: p.halalas / 100,
      ...(save ? { p_approval_code: p.code || null, p_reference_no: p.ref || null, p_by_hand: !!p.byHand } : {}) });
    if (error) throw new Error(/could not find the function|schema cache/i.test(errText(error)) ? "Run 17_ecr_payments.sql in Supabase first." : errText(error));
    return data;
  };
  $("ecr-pay").onclick = async () => {
    const c = conf();
    if (busy || !c) return;
    if (load(KEY)) return showFix();
    if (S.biz.currency !== "SAR") return say("The card machine works in Saudi riyals only.");
    const total = calcTotals().total, card = payMethod === "mixed" ? round2($("mp-card").value) : total;
    if (!(card > 0) || card > total) return say("Check the card amount.");
    const p = { id: crypto.randomUUID(), sale, state: "charging", at: Date.now(), branch: S.branch.id, halalas: Math.round(card * 100),
      order: { p_shift_id: S.shift.id,
        p_lines: S.cart.map((l) => ({ product_id: l.product.id, qty: l.qty, addon_ids: l.addons.map((a) => a.id), note: l.note || null })),
        p_order_type: S.orderType, p_payment_method: payMethod, p_card_amount: payMethod === "mixed" ? card : null,
        p_customer_phone: $("cust-phone").value.trim() || null, p_customer_name: $("cust-name").value.trim() || null } };
    setBusy(true);
    say("Checking the order…");
    if (!c.practice) {
      try {
        const real = await call(p, false); // nothing is charged for an order that can't be saved
        if (Math.round(real.total * 100) !== Math.round(total * 100)) throw new Error("A price has changed. Reload the page to refresh the menu.");
        keep(KEY, p);
      } catch (e) { setBusy(false); return say("The card was not charged.\n" + errText(e)); }
    }
    here = p.id;
    say("Sending the amount to the card machine…");
    const r = await talk(c, p.halalas, String(p.at).slice(-10), say);
    if (r.state === "approved") {
      Object.assign(p, { state: "approved", code: r.code, ref: r.ref });
      if (c.practice) return done(p, { order_no: "TEST", id: null, subtotal: calcTotals().sub, vat_amount: calcTotals().vat, total,
        card_amount: card, cash_amount: round2(total - card), created_at: new Date().toISOString() }, true);
      keep(KEY, p);
      return finish();
    }
    setBusy(false);
    if (r.state === "unknown") {
      if (c.practice) return say("Practice: no clear answer.\nWith a real card, Aqiq POS would now stop and ask you to check the machine before charging again.");
      keep(KEY, { ...p, state: "unknown", why: r.text });
      return showFix();
    }
    keep(KEY, null); // not charged
    if (r.state === "declined" && !c.practice) {
      sale ||= crypto.randomUUID();
      record("ecr_declined", { p_payment_id: p.id, p_sale_id: sale, p_shift_id: p.order.p_shift_id, p_amount: p.halalas / 100, p_lines: p.order.p_lines });
    }
    say(r.state === "declined" ? r.text : "The card was not charged.\n" + r.text);
  };

  // ---------- 2. save the order ----------
  let saving = false;
  async function finish() {
    const p = load(KEY);
    if (!p || saving) return;
    saving = true;
    say("Paid. Saving the order…");
    $("ef-save").disabled = $("ef-drop").disabled = true;
    p.order.p_shift_id = S.shift?.id || p.order.p_shift_id; // the session may have changed since
    let data, error;
    for (let i = 0; i < 3 && !data; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1500 * i));
      try { data = await call(p, true); } catch (e) { error = e; }
    }
    saving = false;
    $("ef-save").disabled = $("ef-drop").disabled = false;
    if (!data) { setBusy(false); return showFix(errText(error)); }
    keep(KEY, null);
    joinDeclines(p.sale, data);
    done(p, data, false);
  }
  function done(p, data, practice) {
    setBusy(false);
    fix.classList.add("hidden");
    if (here !== p.id) return toast(`Order #${data.order_no} is saved. Print its receipt from Orders.`); // after a restart
    here = null;
    S.lastReceipt = buildReceipt(data, 0, 0);
    closeModal("m-pay");
    $("md-no").textContent = "#" + data.order_no;
    $("md-change").textContent = `${practice ? "PRACTICE, not saved. Card" : "Paid by card"}: ${cur(data.card_amount)}` +
      (Number(data.cash_amount) > 0 ? ` · Take ${cur(data.cash_amount)} in cash` : "");
    openModal("m-done");
    clearOrder();
    if (!practice) refreshLowStock(true);
    if (!practice && $("mp-print").checked) printLast(); // a practice receipt must not look like a real one
    $("md-print").classList.toggle("hidden", practice);
  }
  const normalDone = $("mp-confirm").onclick;
  $("mp-confirm").onclick = (...a) => { $("md-print").classList.remove("hidden"); return normalDone(...a); };

  // ---------- a payment without an order: cable out, page closed, no internet ----------
  const fix = document.createElement("div");
  fix.className = "hidden";
  fix.style.cssText = "position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.7);display:grid;place-items:center;padding:16px";
  fix.innerHTML = `<div class="modal-box" style="max-width:420px"><h2 id="ef-title"></h2>
    <p id="ef-text" style="white-space:pre-line;overflow-wrap:anywhere"></p><p class="error" id="ef-error" role="alert"></p>
    <div style="display:grid;gap:10px"><button type="button" class="btn primary big" id="ef-save"></button><button type="button" class="btn" id="ef-drop"></button></div></div>`;
  fix.id = "ecr-fix";
  css.textContent += "#ecr-fix.hidden{display:none!important}";
  document.body.append(fix);
  function showFix(error = "") {
    const p = load(KEY);
    if (!p || busy || saving || !S.shift || !S.branch || p.branch !== S.branch.id) return;
    const paid = p.state === "approved";
    $("ef-title").textContent = paid ? "Card paid, order not saved yet" : "Was this card charged? · هل تم الخصم؟";
    $("ef-text").textContent = `${cur(p.halalas / 100)} · ${new Date(p.at).toLocaleString("en-GB", { timeZone: RZ, timeStyle: "short", dateStyle: "medium" })}\n${p.why ? p.why + "\n" : ""}\n` +
      (paid ? "Don't charge the customer again. Press Save order." : "There was no clear answer. Look at the card machine's last receipt before you charge again.\nانظر إلى آخر إيصال في جهاز الشبكة قبل إعادة الدفع.");
    $("ef-error").textContent = error;
    $("ef-save").textContent = paid ? "Save order" : "It was paid: save the order";
    $("ef-drop").textContent = paid ? "I refunded it on the card machine" : "It was not paid";
    $("ef-drop").classList.toggle("hidden", paid && !error);
    fix.classList.remove("hidden");
  }
  $("ef-save").onclick = () => { const p = load(KEY); if (p) { keep(KEY, { ...p, byHand: p.byHand || p.state !== "approved", state: "approved" }); finish(); } };
  $("ef-drop").onclick = () => {
    if (!confirm("Are you sure? This payment will have no order in Aqiq POS.")) return;
    keep(KEY, null);
    here = null;
    fix.classList.add("hidden");
    say("");
  };
  addEventListener("online", () => { sendLog(); if (!busy && load(KEY)?.state === "approved" && S.shift) finish(); });

  // =====================================================================
  //  Terminal setup: managers only, once per computer
  // =====================================================================
  const btn = document.createElement("button");
  btn.className = "btn ghost hidden";
  document.querySelector("#view-pos .topactions").prepend(btn);
  const setup = document.createElement("div");
  setup.className = "modal hidden";
  setup.id = "m-ecr";
  setup.innerHTML = `<div class="modal-box"><h2>Card machine · جهاز الشبكة</h2>
    <p class="muted small">For this computer only.</p>
    <label>Use it as <select id="es-use"><option value="off">Off: type the amount on the machine</option>
      <option value="practice">Practice: a pretend machine</option><option value="real">Real Geidea machine</option></select></label>
    <div id="es-real" class="hidden">
      <label>Connected by <select id="es-mode"><option value="COM">USB cable</option><option value="TCP">WiFi / network</option></select></label>
      <div id="es-com"><label>COM port <input id="es-comname" placeholder="COM3" autocomplete="off" /></label>
        <label>Speed <input id="es-baud" inputmode="numeric" /></label></div>
      <div id="es-tcp"><label>Machine's IP address <input id="es-ip" placeholder="192.168.1.50" autocomplete="off" /></label>
        <label>Machine's port <input id="es-port" inputmode="numeric" /></label></div>
      <label>WebECR port <input id="es-webecr" inputmode="numeric" /></label>
      <button type="button" class="btn block" id="es-try">Test the link (no charge)</button>
      <p class="muted small">If the browser asks to reach devices on this network, press Allow.</p></div>
    <p id="es-msg" role="status" style="font-weight:600"></p>
    <div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="es-save">Save</button></div></div>`;
  document.body.append(setup);
  const drawButton = () => {
    btn.classList.toggle("hidden", !allowed() || !(isBoss() || conf()?.practice));
    const c = conf();
    btn.textContent = !c ? "Card machine" : c.practice ? "Card machine: PRACTICE" : "Card machine: on";
  };
  const drawForm = () => {
    $("es-real").classList.toggle("hidden", $("es-use").value !== "real");
    $("es-com").classList.toggle("hidden", $("es-mode").value !== "COM");
    $("es-tcp").classList.toggle("hidden", $("es-mode").value !== "TCP");
    $("es-msg").textContent = "";
  };
  $("es-use").onchange = $("es-mode").onchange = drawForm;
  btn.onclick = () => {
    if (!isBoss()) return toast("A manager must change this.", "warn");
    const c = load(KEY + "_setup") || {};
    $("es-use").value = !conf() ? "off" : c.practice ? "practice" : "real";
    $("es-mode").value = c.mode || "COM";
    $("es-comname").value = c.com || "";
    $("es-baud").value = c.baud || 38400;
    $("es-ip").value = c.ip || "";
    $("es-port").value = c.port || "";
    $("es-webecr").value = c.webecr || 5000;
    drawForm();
    openModal("m-ecr");
  };
  function readForm() {
    const c = { branch: S.branch.id, practice: $("es-use").value === "practice", mode: $("es-mode").value, com: $("es-comname").value.trim().toUpperCase(),
      baud: Number($("es-baud").value), ip: $("es-ip").value.trim(), port: Number($("es-port").value), webecr: Number($("es-webecr").value) };
    const port = (n) => Number.isInteger(n) && n > 0 && n < 65536;
    if (c.practice) return c;
    if (c.mode === "COM" && !/^COM\d{1,3}$/.test(c.com)) throw new Error("Type the COM port, like COM3.");
    if (c.mode === "COM" && !(c.baud > 0)) throw new Error("Check the speed.");
    if (c.mode === "TCP" && !(/^\d{1,3}(\.\d{1,3}){3}$/.test(c.ip) && port(c.port))) throw new Error("Check the machine's IP address and port.");
    if (!port(c.webecr)) throw new Error("Check the WebECR port.");
    return c;
  }
  $("es-try").onclick = async () => {
    const msg = $("es-msg");
    try {
      const c = readForm();
      $("es-try").disabled = $("es-save").disabled = true;
      msg.textContent = "Connecting…";
      const r = await talk(c, null);
      msg.textContent = r.state === "ok" ? "✅ The card machine is linked." : "❌ " + r.text;
    } catch (e) { msg.textContent = "❌ " + errText(e); } finally { $("es-try").disabled = $("es-save").disabled = false; }
  };
  $("es-save").onclick = async () => {
    try {
      if ($("es-use").value === "off") keep(KEY + "_setup", null);
      else {
        const c = readForm();
        if (!c.practice) { // the database must be ready before any card is charged
          const { error } = await rpc("ecr_order", { p_payment_id: null, p_save: false, p_amount: 0, p_shift_id: S.shift.id, p_lines: [], p_order_type: "takeaway", p_payment_method: "card" });
          const answer = errText(error || "");
          if (/could not find the function|schema cache/i.test(answer)) throw new Error("Run 17_ecr_payments.sql in Supabase first.");
          if (!/Payment ID is missing/.test(answer)) throw new Error("The database didn't answer. Try again."); // what it says when it is ready
        }
        keep(KEY + "_setup", c);
      }
      closeModal("m-ecr");
      drawButton();
    } catch (e) { $("es-msg").textContent = "❌ " + errText(e); }
  };

  const ready = () => { drawButton(); showFix(); sendLog(); };
  const start = startPos;
  startPos = async function (...a) { const r = await start(...a); ready(); return r; };
  if (S.shift && S.branch) ready(); // the cashier screen was already open before this file loaded
})();
