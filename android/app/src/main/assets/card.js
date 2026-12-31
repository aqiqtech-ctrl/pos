// Card payment inside the cashier's Pay window. Only the Android app loads this file.
// Sandbox: it takes a test tap for the order's real total, but never saves an order.
(() => {
  if (window.top !== window) return;
  document.addEventListener("DOMContentLoaded", () => {
    const modal = document.getElementById("m-pay");
    const methods = document.getElementById("mp-methods");
    if (!modal || !methods || typeof setPayMethod !== "function") return; // not the cashier page

    const box = document.createElement("div");
    box.className = "hidden";
    box.style.cssText = "margin:12px 0;padding:14px;border:2px solid #c2410c;border-radius:12px;text-align:center";
    box.innerHTML = `
      <b>Tap to pay · الدفع بالبطاقة</b>
      <div class="muted small">TEST: no real money, and the order is not saved</div>
      <div id="np-login" class="hidden">
        <label>NearPay email <input id="np-email" type="email" autocomplete="off" /></label>
        <button type="button" class="btn" id="np-send">Send code</button>
        <label>Code from the email <input id="np-code" inputmode="numeric" autocomplete="off" /></label>
        <button type="button" class="btn" id="np-verify">Sign in</button>
      </div>
      <p id="np-status" role="status" style="white-space:pre-line;margin:10px 0"></p>
      <button type="button" class="btn primary big" id="np-pay">Tap card</button>`;
    methods.after(box);

    const el = (id) => document.getElementById(id);
    let paying = false, timer;
    const send = (message) => AqiqAndroid.postMessage(JSON.stringify(message));
    const say = (text) => { el("np-status").textContent = text; };
    const amount = () => Math.round(100 *
      (payMethod === "mixed" ? Number(el("mp-card").value || 0) : calcTotals().total)); // halalas

    function setPaying(on) {
      paying = on;
      clearTimeout(timer);
      if (on) timer = setTimeout(() => {
        setPaying(false);
        say("No answer yet. Check the NearPay dashboard before you charge this card again.");
      }, 120000);
      modal.querySelectorAll("button, input").forEach((b) => (b.disabled = on));
    }

    // the Pay window stays open while a card is being charged
    document.addEventListener("click", (e) => {
      if (paying && modal.contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);

    const choose = setPayMethod;
    setPayMethod = function (method) {
      choose(method);
      box.classList.toggle("hidden", method === "cash");
      say("");
    };

    el("np-send").onclick = () => send({ type: "card-code", email: el("np-email").value.trim() });
    el("np-verify").onclick = () =>
      send({ type: "card-login", email: el("np-email").value.trim(), code: el("np-code").value.trim() });
    el("np-pay").onclick = () => {
      const halalas = amount();
      if (!(halalas > 0) || halalas > Math.round(100 * calcTotals().total)) return say("Check the card amount.");
      setPaying(true);
      say("Getting ready…");
      send({ type: "card-pay", amount: halalas });
    };

    // answers from the app: { state: "info" | "login" | "approved" | "failed", text }
    AqiqAndroid.onmessage = (event) => {
      let m;
      try { m = JSON.parse(event.data); } catch { return; }
      say(m.text || "");
      if (m.state === "info") return;
      setPaying(false);
      el("np-login").classList.toggle("hidden", m.state !== "login");
    };
  });
})();
