// Aqiq Tech POS: online.js, online (e-menu) orders on the cashier screen.
// Load it in index.html right after app.js. It adds its own button and window.
(() => {
  const NEXT = { new: ["preparing", "Accept"], preparing: ["ready", "Ready"], ready: ["done", "Picked up"] };
  const NEXT_D = { new: ["preparing", "Accept"], preparing: ["ready", "Out for delivery"], ready: ["done", "Delivered"] }; // to the park
  const next = (o) => (o.order_type === "delivery" ? NEXT_D : NEXT)[o.fulfil_status];
  let shop = null; // the e-menu status: { on, state, paused, busy_until, place }
  const LABEL = { new: "New", preparing: "Preparing", ready: "Ready" };
  let orders = [], seen = null, busy = false, failed = false;

  const btn = document.createElement("button");
  btn.className = "btn ghost";
  btn.innerHTML = `Online <span class="badge hidden"></span>`;
  document.querySelector("#view-pos .topactions").prepend(btn);
  const badge = btn.querySelector(".badge");

  const modal = document.createElement("div");
  modal.id = "m-online";
  modal.className = "modal hidden";
  modal.innerHTML = `<div class="modal-box" style="max-width:560px"><h2>Online orders · طلبات المنيو</h2><div id="on-state"></div><div id="on-list"></div>
    <div class="modal-actions"><button class="btn" data-close>Close</button></div></div>`;
  document.body.appendChild(modal);
  btn.onclick = () => { render(); modal.classList.remove("hidden"); load(); };

  // Tablets only allow sound after a tap, so the first tap on the screen switches it on.
  let audio;
  document.addEventListener("pointerdown", () => {
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  });
  function beep() {
    if (!audio) return;
    [0, 0.25, 0.5].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.25;
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.15);
    });
  }

  const clock = (d) => new Date(d).toLocaleTimeString(Lang.locale(), { timeZone: RZ, hour: "2-digit", minute: "2-digit" });
  function renderState() {
    const box = document.getElementById("on-state");
    btn.classList.toggle("on", !!shop?.on && (shop.paused || shop.state === "busy")); // orange while online orders are held
    if (!shop?.on) return (box.innerHTML = "");
    const now = shop.paused ? "closed" : shop.busy_until ? "busy" : "open";
    box.innerHTML = `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:14px"><b>Customers see</b>
      <div style="display:flex;gap:8px;margin:8px 0;flex-wrap:wrap">${[["open", "Open"], ["busy", "Busy 30 min"], ["closed", "Closed"]].map(([k, v]) =>
        `<button class="btn ${k === now ? "primary" : ""}" style="flex:1" data-state="${k}" aria-pressed="${k === now}">${v}</button>`).join("")}</div>
      <div class="muted small">${now === "busy" ? `<span>Opens again by itself at</span> ${clock(shop.busy_until)}` : now === "closed" ? "Online orders stay closed until you press Open." :
        shop.state === "closed" ? "Outside the opening hours now, so customers can't order." : "Customers can order now."}</div></div>`;
    box.querySelectorAll("[data-state]").forEach((b) => (b.onclick = async () => {
      box.querySelectorAll("button").forEach((x) => (x.disabled = true));
      const { error } = await db.rpc("emenu_set_state", { p_branch_id: S.branch.id, p_state: b.dataset.state, p_minutes: 30 });
      if (error) toast(errText(error), "err");
      await load(); renderState();
    }));
  }

  function render() {
    renderState();
    const fresh = orders.filter((o) => o.fulfil_status === "new").length;
    badge.textContent = fresh || orders.length;
    badge.classList.toggle("hidden", !orders.length);
    const list = document.getElementById("on-list");
    list.innerHTML = orders.map((o) => `<div class="line" style="margin-bottom:10px">
      <span class="n">#${esc(o.order_no)} · ${esc(o.customer_name)}</span><span class="lt">${money(o.total)}</span>
      ${o.order_type === "delivery" ? `<div style="grid-column:1/-1;background:var(--accent-soft);color:var(--accent);border-radius:8px;padding:6px 10px;margin-top:6px"><b>🚶 <span>Deliver to</span> ${esc(shop?.place || "")}</b><div dir="auto">${esc(o.delivery_spot)}</div></div>` : ""}
      <span class="addons">${LABEL[o.fulfil_status]} · paid ${new Date(o.created_at).toLocaleTimeString(Lang.locale(), { timeZone: RZ, hour: "2-digit", minute: "2-digit" })} · <a href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a></span>
      <div style="grid-column:1/-1;padding:6px 0">${(o.lines || []).map((l) => `<div><b>${Number(l.qty)} ×</b> ${esc(l.name)}${l.name_ar ? ` <span class="ar muted">${esc(l.name_ar)}</span>` : ""}
        ${l.addons.length ? `<div class="muted small">+ ${l.addons.map(esc).join(", ")}</div>` : ""}${l.note ? `<div class="small"><b>“${esc(l.note)}”</b></div>` : ""}</div>`).join("")}
        ${o.note ? `<div class="small"><b>Order note: “${esc(o.note)}”</b></div>` : ""}</div>
      <div style="grid-column:1/-1;display:flex;gap:8px"><button class="btn" data-print="${o.id}">Print</button>
        <button class="btn primary" style="flex:1" data-next="${o.id}">${next(o)[1]}</button></div></div>`).join("")
      || `<p class="muted">No online orders waiting.</p>`;
    list.querySelectorAll("[data-next]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const o = orders.find((x) => x.id === b.dataset.next);
      const { error } = await db.rpc("emenu_set_status", { p_order_id: o.id, p_status: next(o)[0] });
      if (error) toast(errText(error), "err");
      load();
    }));
    list.querySelectorAll("[data-print]").forEach((b) => (b.onclick = () => {
      const o = orders.find((x) => x.id === b.dataset.print);
      printReceipt(receiptHtml({
        biz: S.biz, branch: S.branch, cashier: S.member.full_name || S.user.email,
        order: { ...o, customer: o.customer_name, delivery_spot: o.order_type === "delivery" ? [shop?.place, o.delivery_spot, o.customer_name, o.customer_phone].filter(Boolean).join(" · ") : null },
        lines: o.lines.map((l) => ({ ...l, qty: Number(l.qty), unit: Number(l.unit) })),
      }), receiptSettings(S.biz).paper);
    }));
  }

  async function load() {
    if (busy || !S.shift || !S.branch) return;
    busy = true;
    try {
      let { data, error } = await db.rpc("emenu_queue", { p_branch_id: S.branch.id });
      if (error && /could not find the function|schema cache/i.test(errText(error))) // before 18_emenu_live.sql
        ({ data, error } = await db.rpc("emenu_orders", { p_branch_id: S.branch.id }));
      if (error) throw error;
      if (!Array.isArray(data)) { shop = data; data = data.orders; }
      failed = false;
      orders = data;
      const fresh = data.filter((o) => o.fulfil_status === "new" && !seen?.has(o.id));
      if (fresh.length) toast(`New online order ${fresh.map((o) => "#" + o.order_no).join(", ")}`, "warn");
      if (data.some((o) => o.fulfil_status === "new")) beep(); // keeps ringing until someone accepts
      seen = new Set(data.map((o) => o.id));
      render();
    } catch (e) {
      if (!failed) toast("Online orders can't load: " + errText(e), "err");
      failed = true;
    } finally { busy = false; }
  }
  setInterval(load, 10000);
  setTimeout(load, 2500);
})();
