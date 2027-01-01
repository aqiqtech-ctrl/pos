// Aqiq Tech POS: emenu-alert.js, tells the customer on their phone that the order is ready.
// Shared by menu.html and my-orders.html. The sound is the same one the cashier hears for a new order.
// A web page can only ring while it is open, and only after the customer has tapped once: that is what the button is for.
const Ready = (() => {
  const T = {
    ar: { will: "سننبهك بصوت هنا أول ما يجهز طلبك. خلّ هذه الصفحة مفتوحة.", willd: "سننبهك بصوت هنا أول ما يخرج طلبك إليك. خلّ هذه الصفحة مفتوحة.", on: "🔔 شغّل صوت التنبيه", ok: "🔔 صوت التنبيه يعمل", now: "طلبك جاهز!", nowd: "طلبك في الطريق إليك!", come: "تفضل باستلامه من الفرع", comed: "كن قريباً من مكانك", fine: "تمام", show: "اعرض هذا الرمز عند الاستلام" },
    en: { will: "We'll ring here as soon as your order is ready. Keep this page open.", willd: "We'll ring here as soon as your order is on its way. Keep this page open.", on: "🔔 Turn on the sound", ok: "🔔 The sound is on", now: "Your order is ready!", nowd: "Your order is on its way!", come: "Please pick it up at the branch", comed: "Please stay near your spot", fine: "OK", show: "Show this code when you get your order" },
  };
  const KEY = "em_wait"; // orders this phone is waiting for, so an old order never rings
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return mem; } };
  const set = (v) => { mem = v; try { localStorage.setItem(KEY, JSON.stringify(v.slice(-20))); } catch {} };
  let mem = [], audio, lock, ringing, title = "";
  const on = () => audio?.state === "running";
  function beep() {
    if (!on()) return;
    [0, 0.25, 0.5].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.25;
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.15);
    });
  }
  async function wake() { // the screen stays on while waiting, where the phone allows it
    try { if (!lock && get().length && !document.hidden) { lock = await navigator.wakeLock.request("screen"); lock.onrelease = () => (lock = null); } } catch {}
  }
  async function unlock() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); await audio.resume(); } catch {} }
  document.addEventListener("pointerdown", async () => { if (on() || !get().length) return; await unlock(); paint(); wake(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (audio) audio.resume().then(paint, () => {}); wake(); });

  let lang = "ar";
  const paint = () => document.querySelectorAll("[data-bell]").forEach((b) => { b.textContent = T[lang][on() ? "ok" : "on"]; b.classList.toggle("is-on", on()); });
  document.addEventListener("click", async (e) => {
    if (!e.target.closest("[data-bell]")) return;
    await unlock(); beep(); paint(); wake(); // rings once, so the customer knows how it sounds
  });

  // The code holds only the order's long secret id. It is a link to the cashier screen, so the shop can scan it
  // there or with any phone camera. Anyone else who opens it sees only the sign-in page.
  function qr(o, l) {
    if (typeof qrcode === "undefined" || o.status !== "paid" || !["new", "preparing", "ready"].includes(o.step)) return ""; // from the first moment until it is handed over
    const q = qrcode(0, "M"); q.addData(`${location.origin}/?h=${o.id}`); q.make();
    return `<div class="qr"><div>${q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}</div><p>${T[l].show}</p></div>`;
  }
  function stop() { clearInterval(ringing); ringing = null; document.getElementById("ready-box")?.remove(); if (title) document.title = title; title = ""; if (!get().length) { lock?.release?.(); lock = null; } }
  function ring(o) {
    stop();
    const t = T[lang], d = o.delivery ? "d" : "";
    document.body.insertAdjacentHTML("beforeend", `<div id="ready-box" role="alertdialog" aria-modal="true" aria-labelledby="ready-t"><div><div class="bell">🔔</div><h2 id="ready-t">${t["now" + d]}</h2>
      <div class="num" dir="ltr">#${String(o.no).replace(/[^\w-]/g, "")}</div><p>${t["come" + d]}</p>${qr(o, lang)}<button type="button">${t.fine}</button></div></div>`);
    const b = document.querySelector("#ready-box button"); b.onclick = stop; b.focus();
    title = document.title; document.title = "🔔 " + t["now" + d];
    let n = 0;
    const go = () => { beep(); try { navigator.vibrate?.([300, 150, 300]); } catch {} if (++n >= 15) clearInterval(ringing); }; // about 45 seconds, or until OK
    ringing = setInterval(go, 3000); go();
  }
  document.head.insertAdjacentHTML("beforeend", `<style>
    .bell-box { text-align:center; margin:16px 0 0; } .bell-box p { margin:0 0 8px; } .bell-box button { min-height:48px; padding:0 20px; border-radius:14px; border:2px solid var(--accent); background:none; color:var(--accent); font:inherit; font-weight:700; cursor:pointer; } .bell-box .is-on { border-color:var(--ok); color:var(--ok); }
    .qr { text-align:center; margin:16px auto 0; } .qr > div { background:#fff; border-radius:16px; width:210px; max-width:100%; margin:0 auto; overflow:hidden; border:1px solid rgba(0,0,0,.12); } .qr svg { display:block; width:100%; height:auto; } .qr p { margin:8px 0 0; font-weight:600; } #ready-box > div { max-height:94vh; overflow-y:auto; } #ready-box .qr { margin:0 0 14px; }
    #ready-box { position:fixed; inset:0; z-index:20; display:grid; place-items:center; padding:20px; background:rgba(0,0,0,.6); } #ready-box > div { background:#fff; color:#1c1b19; border-radius:24px; padding:28px 24px; width:100%; max-width:360px; text-align:center; } #ready-box h2 { font-size:28px; margin:6px 0; } #ready-box p { margin:6px 0 18px; }
    #ready-box .num { font-size:44px; font-weight:800; color:#15803d; } #ready-box .bell { font-size:56px; animation:bell 1s ease-in-out infinite; } #ready-box button { width:100%; min-height:54px; border:0; border-radius:14px; background:#15803d; color:#fff; font:inherit; font-weight:700; font-size:18px; cursor:pointer; }
    @keyframes bell { 25% { transform:rotate(14deg); } 75% { transform:rotate(-14deg); } } @media (prefers-reduced-motion:reduce) { #ready-box .bell { animation:none; } }</style>`);

  return {
    // called with every fresh status. o: { id, no, status, step, delivery }
    see(o, l) {
      lang = l;
      const list = get(), waiting = list.includes(o.id);
      if (o.status === "paid" && (o.step === "new" || o.step === "preparing")) { if (!waiting) set([...list, o.id]); return wake(); }
      if (!waiting) return;
      set(list.filter((x) => x !== o.id));
      if (o.status === "paid" && o.step === "ready") ring(o);
    },
    // the line and button under an order that isn't ready yet
    box(o, l) { lang = l; return qr(o, l) + (o.status === "paid" && ["new", "preparing"].includes(o.step) ? `<div class="bell-box"><p class="muted">${T[l][o.delivery ? "willd" : "will"]}</p><button type="button" data-bell class="${on() ? "is-on" : ""}">${T[l][on() ? "ok" : "on"]}</button></div>` : ""); },
  };
})();
