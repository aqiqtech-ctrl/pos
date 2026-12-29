// Aqiq POS: pwa.js, app features shared by the cashier and management pages:
// the "Install app" button, a no-internet warning, and the Android back button.
(() => {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch((e) => console.error(e));

  // ---------- install ----------
  let ask = null;
  const buttons = () => document.querySelectorAll(".js-install");
  const draw = () => buttons().forEach((b) => b.classList.toggle("hidden", !ask));
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; draw(); });
  addEventListener("appinstalled", () => { ask = null; draw(); });
  buttons().forEach((b) => (b.onclick = async () => {
    if (!ask) return;
    const p = ask;
    ask = null; draw(); // the browser allows each prompt once
    await p.prompt();
  }));

  // ---------- no internet ----------
  const bar = document.createElement("div");
  bar.setAttribute("role", "alert");
  bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:30;background:#b91c1c;color:#fff;text-align:center;font-weight:600;padding:8px 12px";
  bar.textContent = "No internet: orders can't be saved until it's back · لا يوجد اتصال بالإنترنت";
  const net = () => (navigator.onLine ? bar.remove() : document.body.append(bar));
  addEventListener("online", net);
  addEventListener("offline", net);
  net();

  // ---------- Android back button on the cashier screen ----------
  // Closes the open window; never throws away an order by leaving the app.
  const pos = document.getElementById("view-pos");
  if (!pos || !matchMedia("(display-mode: standalone)").matches) return;
  const hold = () => history.pushState({ hold: 1 }, "");
  hold();
  addEventListener("popstate", () => {
    if (pos.classList.contains("hidden")) return history.back();
    hold();
    const open = [...document.querySelectorAll(".modal:not(.hidden)")].pop();
    if (open) open.click(); // same as tapping outside the window
    else if (window.posBack?.()) return; // review page -> menu
    else toast("To leave, press End session or Sign out.", "warn");
  });
})();
