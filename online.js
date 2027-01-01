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
    .oc .st { display:inline-block; background:var(--c); color:var(--t); border-radius:999px; padding:2px 12px; font-weight:700; }
    .oc .go { flex:1; background:var(--c); border-color:var(--c); color:var(--t); }
    .oc.hit { outline:4px solid var(--c); outline-offset:3px; margin:12px 4px 22px; } .oc .where { grid-column:1/-1; background:var(--panel); border-radius:8px; padding:6px 10px; margin-top:6px; }
    .oc.new .go { animation:oc-new 1s ease-in-out infinite; } .oc.preparing .go, .oc.ready .go { animation:oc-next 10s linear infinite; }
    .oc-ask { text-align:center; --c:#a16207; } .oc-ask.ready { --c:#15803d; } .oc-ask.done { --c:#2563eb; } .oc-ask .who { font-size:20px; font-weight:700; margin:6px 0; } .oc-ask .to { color:var(--c); font-size:20px; }
    .oc-ask > div { display:flex; gap:12px; margin-top:20px; } .oc-ask .btn { flex:1; min-height:60px; } .oc-ask [data-yes] { background:var(--c); border-color:var(--c); color:#fff; }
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
  modal.innerHTML = `<div class="modal-box" style="max-width:560px"><h2>Online orders · طلبات المنيو</h2><div id="on-state"></div>
    <form id="on-find" style="display:flex;gap:8px;margin-bottom:12px"><input id="on-code" placeholder="Order number or code" aria-label="Order number or code" autocomplete="off" style="flex:1;min-width:0" /><button class="btn" type="submit">Find</button><button class="btn primary" type="button" id="on-scan">📷 <span>Scan</span></button></form>
    <div id="on-cam" class="hidden" style="margin-bottom:12px;text-align:center"><video playsinline muted style="width:100%;max-height:46vh;object-fit:cover;border-radius:12px;background:#000"></video><p class="muted small">Point the camera at the customer's code</p><button class="btn" type="button" id="on-stop">Stop</button></div><div id="on-list"></div>
    <div class="modal-actions"><button class="btn" data-close>Close</button></div></div>`;
  document.body.appendChild(modal);
  // ---------- hand over: scan the customer's code, or type the order number ----------
  // A USB or built-in barcode scanner also works: it types the code in the box and presses Enter.
  let hit = null, stream = null;
  const cam = document.getElementById("on-cam"), video = cam.querySelector("video");
  function stopCam() { stream?.getTracks().forEach((x) => x.stop()); stream = null; video.srcObject = null; cam.classList.add("hidden"); }
  function find(text) {
    const s = String(text).replace(/[٠-٩۰-۹]/g, (d) => "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(d) % 10).trim();
    const id = /(?:AQIQ:|[?&]h=)([0-9a-f-]{36})/i.exec(s)?.[1].toLowerCase(), no = s.replace(/\D/g, "");
    if (!id && !no) return false;
    const is = (o) => (id ? o.id === id : String(o.order_no) === no), o = orders.find(is);
    if (!o) toast(finished().some(is) ? "This order was already handed over." : "No open online order with this code.", "warn");
    hit = o?.id || null; render();
    if (o) { beep(); modal.querySelector(".hit")?.scrollIntoView({ block: "center" }); }
    return !!o;
  }
  document.getElementById("on-find").onsubmit = (e) => { e.preventDefault(); const i = document.getElementById("on-code"); if (i.value.trim()) find(i.value); i.value = ""; };
  document.getElementById("on-stop").onclick = stopCam;
  document.getElementById("on-scan").onclick = async () => {
    if (stream) return stopCam();
    try {
      let read;
      if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
        const d = new BarcodeDetector({ formats: ["qr_code"] });
        read = async () => (await d.detect(video))[0]?.rawValue;
      } else {
        if (!window.jsQR) await new Promise((ok, no) => { const x = document.createElement("script"); x.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"; x.integrity = "sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx"; x.crossOrigin = "anonymous"; x.onload = ok; x.onerror = no; document.head.append(x); });
        const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
        read = async () => { const k = Math.min(1, 640 / video.videoWidth); c.width = video.videoWidth * k; c.height = video.videoHeight * k; g.drawImage(video, 0, 0, c.width, c.height); return window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data; };
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      video.srcObject = stream; cam.classList.remove("hidden"); await video.play();
      const mine = stream;
      while (stream === mine) {
        if (modal.classList.contains("hidden")) return stopCam(); // the window was closed
        const text = video.videoWidth ? await read().catch(() => null) : null;
        if (text && /(^AQIQ:|[?&]h=)[0-9a-f-]{36}/i.test(text)) { stopCam(); find(text); return; }
        await new Promise((r) => setTimeout(r, 200));
      }
    } catch (e) { console.error(e); stopCam(); toast("The camera can't be opened. Type the order number.", "err"); }
  };

  // opened from a phone camera: pos.aqiqtech.com/?h=... After signing in, that order comes up by itself.
  let link = new URLSearchParams(location.search).get("h");
  function openLink() {
    const id = link; link = null;
    history.replaceState(null, "", location.pathname);
    modal.classList.remove("hidden"); find("?h=" + id);
  }

  btn.onclick = () => { hit = null; render(); modal.classList.remove("hidden"); load(); };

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

  // Every step is confirmed, so a second tap by mistake can't move the order on. "Yes" wakes up after a moment for the same reason.
  const ask = document.createElement("div");
  ask.className = "modal hidden"; ask.style.zIndex = 30;
  document.body.appendChild(ask);
  function confirmStep(o) {
    const [to, word] = next(o), last = to === "done";
    ask.innerHTML = `<div class="modal-box oc-ask ${to}" role="alertdialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${last ? "Has the customer received the order?" : "Confirm status"}</h2>
      <p class="who">#${esc(o.order_no)} · ${esc(o.customer_name)}</p><p><span>${label(o)}</span> <br>⬇<br><b class="to"><span>${to === "preparing" ? "Preparing" : word}</span></b></p>
      <div><button class="btn big" type="button" data-no>No</button><button class="btn big" type="button" data-yes disabled>Yes</button></div></div>`;
    ask.classList.remove("hidden"); ask.querySelector("[data-no]").focus();
    return new Promise((done) => {
      const wait = setTimeout(() => (ask.querySelector("[data-yes]").disabled = false), 700);
      const end = (yes) => { clearTimeout(wait); ask.classList.add("hidden"); ask.innerHTML = ""; done(yes); };
      ask.onclick = (e) => { e.stopPropagation(); if (e.target.closest("[data-yes]")) end(true); else if (e.target.closest("[data-no]")) end(false); };
      ask.onkeydown = (e) => { if (e.key === "Escape") end(false); };
    });
  }

  function render() {
    renderState();
    const fresh = orders.filter((o) => o.fulfil_status === "new").length;
    badge.textContent = fresh || orders.length;
    badge.classList.toggle("hidden", !orders.length);
    const list = document.getElementById("on-list");
    const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);
    const all = [...orders].sort(byNewest).concat(finished().filter((d) => !orders.some((o) => o.id === d.id)).sort(byNewest));
    if (hit) all.sort((a, b) => (b.id === hit) - (a.id === hit));
    const html = all.map((o) => `${o.id === hit ? `<div style="font-weight:700">Scanned order</div>` : ""}<div class="line oc ${o.fulfil_status}${o.id === hit ? " hit" : ""}">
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
      const o = orders.find((x) => x.id === b.dataset.next), was = o.fulfil_status;
      if (!(await confirmStep(o))) return;
      if (orders.find((x) => x.id === o.id)?.fulfil_status !== was) { toast("This order was updated on another device.", "warn"); return render(); }
      b.disabled = true;
      const { error } = await db.rpc("emenu_set_status", { p_order_id: o.id, p_status: next(o)[0] });
      if (error) { toast(errText(error), "err"); b.disabled = false; }
      else if (next(o)[0] === "done") keepDone([{ ...o, fulfil_status: "done", done_at: Date.now() }, ...finished()]);
      if (!error) hit = null;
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
      if (link) openLink();
    } catch (e) {
      if (!failed) toast("Online orders can't load: " + errText(e), "err");
      failed = true;
    } finally { busy = false; }
  }
  setInterval(load, 10000);
  setTimeout(load, 2500);
})();
