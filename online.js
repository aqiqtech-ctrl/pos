// Aqiq Tech POS: online.js, online (e-menu) orders on the cashier screen.
// Load it in index.html right after app.js. It adds its own button and window.
(() => {
  const NEXT = { new: ["preparing", "Accept"], preparing: ["ready", "Ready"], ready: ["done", "Picked up"], done: [null, "Picked up"] };
  const NEXT_D = { new: ["preparing", "Accept"], preparing: ["ready", "Out for delivery"], ready: ["done", "Delivered"], done: [null, "Delivered"] }; // to the park
  const next = (o) => (o.order_type === "delivery" ? NEXT_D : NEXT)[o.fulfil_status];
  let shop = null; // the e-menu status: { on, state, paused, busy_until, place }
  const label = (o) => o.fulfil_status === "done" ? next(o)[1] : o.fulfil_status === "ready" && o.order_type === "delivery" ? "Out for delivery" : { new: "New", preparing: "Preparing", ready: "Ready" }[o.fulfil_status];

  // One color per step: orange new, yellow preparing, green ready or on the way, blue finished.
  // A new order's button keeps flashing; the next step's button flashes every 10 seconds.
  document.head.insertAdjacentHTML("beforeend", `<style>
    .oc { --c:#ea580c; --t:#fff; --b:rgba(234,88,12,.16); border:2px solid var(--c) !important; border-inline-start-width:10px !important; background:var(--b) !important; margin-bottom:12px; }
    .oc.preparing { --c:#facc15; --t:#1c1206; --b:rgba(250,204,21,.22); } .oc.ready { --c:#15803d; --t:#fff; --b:rgba(34,197,94,.2); } .oc.done { --c:#2563eb; --t:#fff; --b:rgba(59,130,246,.14); }
    [data-theme="dark"] .oc.ready { --c:#4ade80; --t:#06281a; --b:rgba(74,222,128,.24); } [data-theme="dark"] .oc.done { --c:#60a5fa; --t:#071a33; --b:rgba(96,165,250,.2); } [data-theme="dark"] .oc.new { --c:#ff8a3d; --t:#1c1206; --b:rgba(255,138,61,.24); }
    .oc .st { display:inline-block; background:var(--c); color:var(--t); border-radius:999px; padding:2px 12px; font-weight:700; }
    .oc .go { flex:1; background:var(--c); border-color:var(--c); color:var(--t); }
    .oc .where { grid-column:1/-1; background:var(--panel); border-radius:8px; padding:6px 10px; margin-top:6px; }
    .oc.new .go { animation:oc-new 1s ease-in-out infinite; } .oc.preparing .go, .oc.ready .go { animation:oc-next 10s linear infinite; }
    @keyframes oc-new { 50% { opacity:.35; } } @keyframes oc-next { 0%,4%,8%,100% { opacity:1; } 2%,6% { opacity:.25; } }
    @media (prefers-reduced-motion:reduce) { .oc .go { animation:none !important; } }</style>`);

  // Finished orders stay at the bottom of this device's list for 30 minutes.
  const KEEP = 30 * 60000, doneKey = () => "pos_online_done_" + S.branch.id;
  const finished = () => { try { return JSON.parse(localStorage.getItem(doneKey()) || "[]").filter((o) => Date.now() - o.done_at < KEEP); } catch { return []; } };
  const keepDone = (list) => { try { localStorage.setItem(doneKey(), JSON.stringify(list.slice(0, 20))); } catch {} };

  let drawn = "";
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
    const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);
    const all = [...orders].sort(byNewest).concat(finished().filter((d) => !orders.some((o) => o.id === d.id)).sort(byNewest));
    const html = all.map((o) => `<div class="line oc ${o.fulfil_status}">
      <span class="n">#${esc(o.order_no)} · ${esc(o.customer_name)}</span><span class="lt">${money(o.total)}</span>
      ${o.order_type === "delivery" ? `<div class="where"><b>🚶 <span>Deliver to</span> ${esc(shop?.place || "")}</b><div dir="auto">${esc(o.delivery_spot)}</div></div>` : ""}
      <span class="addons"><span class="st">${label(o)}</span> <span>paid</span> ${clock(o.created_at)} · <a href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a></span>
      <div style="grid-column:1/-1;padding:6px 0">${(o.lines || []).map((l) => `<div><b>${Number(l.qty)} ×</b> ${esc(l.name)}${l.name_ar ? ` <span class="ar muted">${esc(l.name_ar)}</span>` : ""}
        ${l.addons.length ? `<div class="muted small">+ ${l.addons.map(esc).join(", ")}</div>` : ""}${l.note ? `<div class="small"><b>“${esc(l.note)}”</b></div>` : ""}</div>`).join("")}
        ${o.note ? `<div class="small"><b><span>Order note</span>: “${esc(o.note)}”</b></div>` : ""}</div>
      <div style="grid-column:1/-1;display:flex;gap:8px"><button class="btn" data-print="${o.id}">Print</button>
        ${o.fulfil_status === "done" ? "" : `<button class="btn go" data-next="${o.id}">${next(o)[1]}</button>`}</div></div>`).join("")
      || `<p class="muted">No online orders waiting.</p>`;
    if (html === drawn && list.childElementCount) return; // nothing changed: keep the flashing and the scroll position steady
    drawn = html; list.innerHTML = html;
    list.querySelectorAll("[data-next]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const o = orders.find((x) => x.id === b.dataset.next);
      const { error } = await db.rpc("emenu_set_status", { p_order_id: o.id, p_status: next(o)[0] });
      if (error) { toast(errText(error), "err"); b.disabled = false; }
      else if (next(o)[0] === "done") keepDone([{ ...o, fulfil_status: "done", done_at: Date.now() }, ...finished()]);
      load();
    }));
    list.querySelectorAll("[data-print]").forEach((b) => (b.onclick = () => {
      const o = all.find((x) => x.id === b.dataset.print);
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
