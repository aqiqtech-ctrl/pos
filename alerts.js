// Aqiq Tech POS: alerts.js, sold-out alerts in the management portal.
// Load it in admin.html after admin.js.
(() => {
  ROLE_VIEWS.owner.push("alerts"); ROLE_VIEWS.manager.push("alerts");
  const link = document.querySelector('#nav [data-view="alerts"]');
  let latest = null;
  const when = (d) => new Date(d).toLocaleString(Lang.locale(), { timeZone: RZ, dateStyle: "short", timeStyle: "short" });
  const needs10 = (e) => (/sold_out|schema cache/i.test(errText(e)) ? new Error("Run 10_sold_out.sql in Supabase first.") : e);
  const badge = (n) => { const b = link.querySelector(".badge"); b.textContent = n; b.classList.toggle("hidden", !n); };

  VIEWS.alerts = async () => {
    let now, log;
    try {
      [now, log] = await Promise.all([
        q(db.from("sold_out").select("*").eq("business_id", A.biz.id).order("created_at", { ascending: false })),
        q(db.from("sold_out_log").select("*").eq("business_id", A.biz.id).order("created_at", { ascending: false }).limit(100)),
      ]);
    } catch (e) { $("main").innerHTML = `<div class="page-head"><h1>Alerts</h1></div>`; throw needs10(e); }
    const product = (id) => A.products.find((p) => p.id === id)?.name || "—";
    const canAsk = "Notification" in window && Notification.permission === "default";
    $("main").innerHTML = `<div class="page-head"><h1>Alerts</h1>${canAsk ? `<button class="btn" id="al-ask">Turn on notifications</button>` : ""}</div>
      <h3>Sold out now</h3><div id="al-now"></div>
      <h3 style="margin-top:26px">History</h3><div id="al-log"></div>`;
    $("al-now").innerHTML = table([
      { label: "Item", get: (r) => product(r.product_id) }, { label: "Branch", get: (r) => branchName(r.branch_id) },
      { label: "Since", get: (r) => when(r.created_at) },
      { label: "", act: true, html: (r) => `<button class="btn" data-b="${r.branch_id}" data-p="${r.product_id}">Back on sale</button>` },
    ], now, { empty: "Everything is available." });
    $("al-log").innerHTML = table([
      { label: "When", get: (r) => when(r.created_at) }, { label: "Item", get: (r) => r.product_name },
      { label: "What", html: (r) => (r.sold_out ? pill("Sold out", "bad") : pill("Back on sale", "ok")) + (r.seen_at ? "" : " " + pill("New", "acc")) },
      { label: "By", get: (r) => r.by_name || "—" }, { label: "Branch", get: (r) => branchName(r.branch_id) },
    ], log, { empty: "No alerts yet." });
    $("al-now").querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => run(async () => {
      await q(db.rpc("set_sold_out", { p_branch_id: b.dataset.b, p_product_id: b.dataset.p, p_sold_out: false }));
      toast("Back on sale"); VIEWS.alerts();
    })));
    if ($("al-ask")) $("al-ask").onclick = async () => { await Notification.requestPermission(); VIEWS.alerts(); };
    await q(db.rpc("mark_alerts_seen", { p_business_id: A.biz.id }));
    badge(0);
  };

  async function check() {
    if (!A.biz || !canSee("alerts")) return;
    const { data, error } = await db.from("sold_out_log").select("*").eq("business_id", A.biz.id).is("seen_at", null)
      .order("created_at", { ascending: false }).limit(50);
    if (error) return;
    badge(data.length);
    const fresh = data.filter((r) => r.sold_out && (!latest || r.created_at > latest));
    if (data.length) latest = data[0].created_at;
    if (!fresh.length) return;
    const text = `Sold out: ${fresh.map((r) => r.product_name).join(", ")} (${fresh[0].by_name || "cashier"})`;
    toast(text, "warn");
    if ("Notification" in window && Notification.permission === "granted") {
      const reg = await navigator.serviceWorker?.getRegistration();
      reg?.showNotification("Aqiq POS", { body: text, icon: "/icon-192.png", tag: "sold-out" }).catch(() => {});
    }
  }
  setInterval(check, 20000);
  setTimeout(check, 2500);
})();
