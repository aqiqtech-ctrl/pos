// Card payment inside the cashier's Pay window. Only the Android app loads this file.
// The app sets AQIQ_CARD_LIVE first. When it is false (sandbox) everything runs, but no order is kept.
// Needs 14_card_payments.sql, and 15_card_declines.sql to keep a record of declined cards.
(() => {
  if (window.top !== window) return;
  const LIVE = window.AQIQ_CARD_LIVE === true;
  document.addEventListener("DOMContentLoaded", () => {
    const modal = document.getElementById("m-pay");
    const methods = document.getElementById("mp-methods");
    if (!modal || !methods || typeof setPayMethod !== "function") return; // not the cashier page

    const el = (id) => document.getElementById(id);
    const sar = (n) => withCur(money(n), S.biz.currency);

    // ---------- the box in the Pay window ----------
    const box = document.createElement("div");
    box.id = "np-box";
    box.className = "hidden";
    box.innerHTML = `
      ${LIVE ? "" : `<div class="muted small">TEST: no real money, and the order is not saved</div>`}
      <div id="np-login" class="hidden">
        <label>NearPay email <input id="np-email" type="email" autocomplete="off" /></label>
        <button type="button" class="btn" id="np-send">Send code</button>
        <label>Code from the email <input id="np-code" inputmode="numeric" autocomplete="off" /></label>
        <button type="button" class="btn" id="np-verify">Sign in</button>
      </div>
      <p id="np-status" role="status"></p>
      <button type="button" class="btn primary big" id="np-pay">Pay now · <span lang="ar">ادفع الآن</span></button>`;
    el("mp-mixed-box").after(box);

    // payment fills the screen, so there is nothing around it to touch by mistake
    const css = document.createElement("style");
    css.textContent = `
      #m-pay { padding: 0; place-items: stretch; }
      #m-pay .modal-box { max-width: none; max-height: none; height: 100%; border-radius: 0; display: flex; flex-direction: column; }
      #m-pay .modal-box > * { flex: none; }
      #m-pay .modal-actions { margin-top: auto; padding-top: 12px; }
      #mp-methods button { min-height: 52px; font-size: 16px; }
      #m-pay #np-box { display: flex; flex-direction: column; gap: 10px; margin: 4px 0 12px; text-align: center; }
      #np-status { white-space: pre-line; overflow-wrap: anywhere; margin: 0; font-size: 17px; font-weight: 600; }
      #np-status:empty { display: none; }`;
    document.head.append(css);

    // cards first: Card, Cash + card, Cash
    ["card", "mixed", "cash"].forEach((m) => methods.append(methods.querySelector(`[data-m="${m}"]`)));

    // ---------- the window for a payment without an order ----------
    const fix = document.createElement("div");
    fix.className = "hidden";
    fix.style.cssText = "position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px";
    fix.innerHTML = `
      <div class="modal-box" style="max-width:420px">
        <h2 id="fx-title"></h2>
        <p id="fx-text" style="white-space:pre-line;overflow-wrap:anywhere"></p>
        <p class="error" id="fx-error"></p>
        <div style="display:grid;gap:10px">
          <button type="button" class="btn primary big" id="fx-save"></button>
          <button type="button" class="btn" id="fx-drop"></button>
        </div>
      </div>`;
    document.body.append(fix);

    // ---------- the payment in progress, kept on the device until its order is saved ----------
    const KEY = LIVE ? "aqiq_card" : "aqiq_card_test";
    const SHOP = KEY + "_shop";
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
    const write = (p) => (p ? localStorage.setItem(KEY, JSON.stringify(p)) : localStorage.removeItem(KEY));

    let busy = false, here = null, timer; // here: the ID of the payment for the order on the screen
    const send = (message) => AqiqAndroid.postMessage(JSON.stringify(message));
    const say = (text) => { el("np-status").textContent = text; };
    function setBusy(on) {
      busy = on;
      if (!on) clearTimeout(timer);
      modal.querySelectorAll("button, input").forEach((b) => (b.disabled = on));
    }
    // the Pay window stays open while a card is being charged
    document.addEventListener("click", (e) => {
      if (busy && modal.contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);

    // this shop's own NearPay terminal is on this device: every card is tapped here
    const tapReady = () => S.biz.currency === "SAR" && localStorage.getItem(SHOP) === S.branch.id;
    const pay = el("btn-pay").onclick;
    el("btn-pay").onclick = () => {
      pay();
      if (tapReady() && !modal.classList.contains("hidden")) setPayMethod("card");
    };

    const confirmBtn = el("mp-confirm"), confirmText = confirmBtn.textContent;
    const choose = setPayMethod;
    setPayMethod = function (method) {
      choose(method);
      box.classList.toggle("hidden", method === "cash");
      confirmBtn.classList.toggle("hidden", method !== "cash" && tapReady());
      confirmBtn.textContent = method === "cash" ? confirmText : "Paid on another card machine";
      say("");
    };

    const call = async (p, save) => {
      const { data, error } = await db.rpc("card_order", {
        ...p.order, p_payment_id: p.id, p_save: save, p_amount: p.halalas / 100, p_terminal_id: p.tid || null,
      });
      if (error) throw error;
      return data;
    };

    // ---------- declined cards ----------
    // A sale gets an ID at its first declined card. When it is paid, by card or cash, its declines join that order.
    // Kept on the device until the database has them, so a weak connection loses nothing.
    let sale = null, sending = false;
    const LOG = KEY + "_declines";
    const log = () => { try { return JSON.parse(localStorage.getItem(LOG)) || []; } catch { return []; } };
    function record(name, args) {
      if (!LIVE) return;
      try { localStorage.setItem(LOG, JSON.stringify([...log(), [name, args]])); } catch { return; }
      sendLog();
    }
    async function sendLog() {
      if (sending) return;
      sending = true;
      try {
        for (let next; (next = log()[0]); localStorage.setItem(LOG, JSON.stringify(log().slice(1)))) {
          const { error } = await db.rpc(...next);
          if (error && !error.code) break; // no connection: try again later. Anything else can't be fixed by trying again
          if (error) console.warn(next[0], error);
        }
      } catch (e) { console.warn(e); } finally { sending = false; }
    }
    const joinDeclines = (id, order) => { if (id && order?.id) record("link_card_declines", { p_sale_id: id, p_order_id: order.id }); };
    const clear = clearOrder;
    clearOrder = function () { sale = null; clear(); };
    const rpc = db.rpc.bind(db);
    db.rpc = (name, ...rest) => (name !== "create_order" ? rpc(name, ...rest) : (async () => {
      const id = sale, res = await rpc(name, ...rest);
      if (!res.error) joinDeclines(id, res.data);
      return res;
    })());

    // ---------- 1. check the order, then ask for the card ----------
    el("np-pay").onclick = async () => {
      if (busy) return;
      const open = read();
      if (open && open.branch !== S.branch.id) return say("A card payment is still open in the other shop. Switch to it and finish it first.");
      if (open) return showFix();
      if (S.biz.currency !== "SAR") return say("Card taps work in Saudi riyals only.");
      const shop = localStorage.getItem(SHOP);
      if (shop && shop !== S.branch.id) return say("This device's NearPay terminal belongs to another shop. The money would go to the wrong account.");
      const shown = calcTotals().total;
      const card = payMethod === "mixed" ? Number(el("mp-card").value || 0) : shown;
      if (!(card > 0) || card > shown) return say("Check the card amount.");
      const p = {
        id: crypto.randomUUID(), sale, state: "charging", at: Date.now(), branch: S.branch.id, halalas: Math.round(card * 100),
        order: {
          p_shift_id: S.shift.id,
          p_lines: S.cart.map((l) => ({ product_id: l.product.id, qty: l.qty, addon_ids: l.addons.map((a) => a.id), note: l.note || null })),
          p_order_type: S.orderType, p_payment_method: payMethod,
          p_card_amount: payMethod === "mixed" ? card : null,
          p_customer_phone: el("cust-phone").value.trim() || null,
          p_customer_name: el("cust-name").value.trim() || null,
        },
      };
      setBusy(true);
      say("Checking the order…");
      try {
        const real = await call(p, false); // nothing is charged for an order that can't be saved
        if (Math.round(real.total * 100) !== Math.round(shown * 100)) throw new Error("A price has changed. Reopen the app to refresh the menu.");
      } catch (e) {
        setBusy(false);
        return say("The card was not charged.\n" + errText(e));
      }
      try { write(p); } catch { setBusy(false); return say("The card was not charged. This device's storage is full."); }
      here = p.id;
      wait(p.id);
      say("Getting ready…");
      send({ type: "card-pay", id: p.id, amount: p.halalas });
    };

    // no news from the app for 5 minutes. The clock starts again with every message
    // ---------- refund: the page (changes.js) asks after the manager's PIN. {state: approved | failed | unknown, text} ----------
    let refund = null;
    if (LIVE) window.AqiqRefund = (r, show) => new Promise((done) => {
      const stop = (text) => done({ state: "failed", text }); // before any money moves
      if (busy || refund || read()) return stop("Finish the open card payment first.");
      if (!tapReady()) return stop("This device's NearPay terminal isn't signed in for this shop.");
      const end = (res) => { clearTimeout(refund.timer); refund = null; done(res); };
      const later = () => { clearTimeout(refund.timer); refund.timer = setTimeout(() => { send({ type: "card-cancel", id: r.id }); end({ state: "unknown" }); }, 300000); };
      refund = { id: r.id, on(m) {
        if (m.state === "info") { later(); return show(m.text); }
        if (m.state === "refunded") return end({ state: "approved" });
        if (m.state === "unknown") return end({ state: "unknown" });
        end({ state: "failed", text: m.state === "declined" ? "The bank declined the refund. Use the same card or phone that paid."
          : m.state === "login" ? "Sign in to NearPay first: make an order, press Pay, then Card." : m.text });
      } };
      later();
      send({ type: "card-refund", id: r.id, paymentId: r.paymentId, amount: r.halalas });
    });

    function wait(id) { clearTimeout(timer); timer = setTimeout(() => unknown(id), 300000); }

    // ---------- 2. answers from the app ----------
    // info, login, ready, failed and declined (not charged), unknown (maybe charged), approved
    AqiqAndroid.onmessage = (event) => {
      let m;
      try { m = JSON.parse(event.data); } catch { return; }
      if (refund && m.id === refund.id) return refund.on(m);
      if (m.state === "refunded") return; // answered too late: a manager settles it in Orders
      const p = read(), mine = p && m.id === p.id;
      if (m.state === "approved") { if (mine) { write({ ...p, state: "approved", tid: m.tid }); finish(); }
        else alert(`A card payment was approved after it was closed here. Refund it in NearPay, or tell the manager.\nPayment ID: ${m.id}`);
        return;
      }
      if (m.state === "unknown") { if (mine) unknown(p.id); return; }
      say(m.text || "");
      if (m.state === "info") { if (mine && busy) wait(p.id); return; }
      if (m.state === "ready") localStorage.setItem(SHOP, S.branch.id);
      if (m.state === "declined" && mine && p.state !== "approved") {
        sale ||= crypto.randomUUID();
        record("card_declined", { p_payment_id: p.id, p_sale_id: sale, p_shift_id: p.order.p_shift_id,
          p_amount: p.halalas / 100, p_lines: p.order.p_lines, p_terminal_id: m.tid || null });
      }
      if (mine && p.state !== "approved") write(null); // the app says this card was not charged
      setBusy(false);
      el("np-login").classList.toggle("hidden", m.state !== "login");
    };
    function unknown(id) {
      const p = read();
      if (!p || p.id !== id || p.state === "approved") return;
      write({ ...p, state: "unknown" });
      send({ type: "card-cancel", id }); // so that a tap that has not started yet never starts
      setBusy(false);
      showFix();
    }

    // ---------- 3. save the order ----------
    let saving = false;
    async function finish() {
      const p = read();
      if (!p || saving) return;
      saving = true;
      clearTimeout(timer);
      say("Paid. Saving the order…");
      el("fx-save").disabled = el("fx-drop").disabled = true;
      p.order.p_shift_id = S.shift?.id || p.order.p_shift_id; // the session may have changed since
      let data, error;
      for (let i = 0; i < 3 && !data; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1500 * i));
        try { data = await call(p, LIVE); } catch (e) { error = e; }
      }
      saving = false;
      el("fx-save").disabled = el("fx-drop").disabled = false;
      setBusy(false);
      if (!data) return showFix(errText(error));
      write(null);
      joinDeclines(p.sale, data);
      fix.classList.add("hidden");
      if (!LIVE) data.order_no = "TEST";
      if (here !== p.id) { // after a restart the items are no longer on the screen
        toast(LIVE ? `Order #${data.order_no} is saved. Print its receipt from Orders.` : "Test finished. No order was saved.");
        return;
      }
      here = null;
      S.lastReceipt = buildReceipt(data, 0, 0);
      closeModal("m-pay");
      el("md-no").textContent = "#" + data.order_no;
      el("md-change").textContent = `${LIVE ? "Paid by card" : "TEST, not saved. Card"}: ${sar(data.card_amount)}` +
        (Number(data.cash_amount) > 0 ? ` · Take ${sar(data.cash_amount)} in cash` : "");
      openModal("m-done");
      clearOrder();
      refreshLowStock(true);
      if (el("mp-print").checked) printLast();
    }

    // ---------- a payment without an order: lost connection, app closed, no answer ----------
    function showFix(error = "") {
      const p = read();
      if (!p || busy || saving || !S.shift || !S.branch || p.branch !== S.branch.id) return;
      const paid = p.state === "approved";
      el("fx-title").textContent = paid ? "Card paid, order not saved yet" : "Was this card charged?";
      el("fx-text").textContent = `${LIVE ? "" : "TEST\n"}${sar(p.halalas / 100)} · ${new Date(p.at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", timeStyle: "short", dateStyle: "medium" })}\nPayment ID: ${p.id}\n\n` +
        (paid ? "Don't charge the customer again. Press Save order." : "There was no clear answer. Look for this payment in the NearPay dashboard before you charge again.");
      el("fx-error").textContent = error;
      el("fx-save").textContent = paid ? "Save order" : "It was paid: save the order";
      el("fx-drop").textContent = paid ? "I refunded it in NearPay" : "It was not paid";
      el("fx-drop").classList.toggle("hidden", paid && !error);
      fix.classList.remove("hidden");
    }
    el("fx-save").onclick = () => { const p = read(); if (p) { write({ ...p, state: "approved" }); finish(); } };
    el("fx-drop").onclick = () => {
      if (!confirm("Are you sure? This payment will have no order in Aqiq POS.")) return;
      write(null);
      here = null;
      fix.classList.add("hidden");
      say("");
    };
    const start = startPos;
    startPos = async function (...a) { const r = await start(...a); showFix(); sendLog(); return r; };
    addEventListener("online", () => { sendLog(); if (!busy && read()?.state === "approved" && S.shift) finish(); });

    // ---------- NearPay sign-in, once per device ----------
    el("np-send").onclick = () => send({ type: "card-code", email: el("np-email").value.trim() });
    el("np-verify").onclick = () =>
      send({ type: "card-login", email: el("np-email").value.trim(), code: el("np-code").value.trim() });
  });
})();
