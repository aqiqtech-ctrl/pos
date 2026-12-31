// Aqiq Tech POS: admin-emenu.js, the E-menu page of the management portal.
// Prices and availability on the e-menu, apart from the cashier's menu, and each shop's hours, logo and delivery place.
// Load it in admin.html after admin.js.
(() => {
  ROLE_VIEWS.owner.push("emenu"); ROLE_VIEWS.manager.push("emenu");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hm = (t) => (t ? t.slice(0, 5) : "");
  const needs18 = (e) => (/emenu_price|emenu_sold_out|opens_at|schema cache|could not find/i.test(errText(e)) ? new Error("Run 18_emenu_live.sql in Supabase first.") : e);
  const filter = { cat: "", search: "" };

  VIEWS.emenu = async () => {
    await loadLookups();
    const shops = await q(db.from("emenu_settings").select("*").eq("business_id", A.biz.id));
    $("main").innerHTML = `<div class="page-head"><h1>E-menu</h1></div><div id="em-shops"></div>
      <h3 style="margin-top:26px">Prices and availability</h3>
      <p class="muted small">These change only what customers see online. An empty price means the same price as the cashier.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><select id="em-cat"><option value="">All categories</option>${A.categories.map((c) =>
        `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select><input id="em-search" placeholder="Search…" /></div><div id="em-items"></div>`;
    if (A.products.length && !("emenu_price" in A.products[0])) throw needs18(new Error("emenu_price"));

    const on = A.branches.filter((b) => shops.some((s) => s.branch_id === b.id && s.enabled));
    $("em-shops").innerHTML = on.map((b) => {
      const s = shops.find((x) => x.branch_id === b.id), key = s.moyasar_key || "pk_test_";
      return `<div class="panel" style="margin-bottom:12px;display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        ${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="" style="width:64px;height:64px;border-radius:50%;object-fit:cover" />` : ""}
        <div style="flex:1;min-width:220px"><b>${esc(b.name)}</b> ${s.paused ? pill("Closed by the cashier", "bad") : s.busy_until && new Date(s.busy_until) > new Date() ? pill("Busy", "warn") : ""}
          ${key.startsWith("pk_live_") ? pill("Live payments", "ok") : pill("Test payments", "warn")}
          <div class="muted small"><span>Hours</span>: ${s.opens_at && s.closes_at ? `<span dir="ltr">${hm(s.opens_at)} - ${hm(s.closes_at)}</span>` : "<span>24 hours</span>"}
            ${s.break_day != null ? ` · <span>${DAYS[s.break_day]}</span> <span dir="ltr">${hm(s.break_from)} - ${hm(s.break_to)}</span>` : ""}</div>
          <div class="muted small">${s.delivery_on ? `<span>Free delivery to</span> ${esc(s.place)}` : "Pick-up only"}</div></div>
        <button class="btn" data-set="${b.id}">Settings</button></div>`;
    }).join("") || `<p class="muted">Online orders are not set up for this shop yet.</p>`;
    $("em-shops").querySelectorAll("[data-set]").forEach((x) => (x.onclick = () => settings(shops.find((s) => s.branch_id === x.dataset.set))));

    $("em-cat").value = A.categories.some((c) => c.id === filter.cat) ? filter.cat : "";
    $("em-search").value = filter.search;
    $("em-cat").onchange = items; $("em-search").oninput = items;
    items();
  };

  function items() {
    Object.assign(filter, { cat: $("em-cat").value, search: $("em-search").value });
    const s = filter.search.trim().toLowerCase();
    const rows = A.products.filter((p) => p.is_active && (!filter.cat || p.category_id === filter.cat) && (!s || p.name.toLowerCase().includes(s) || (p.name_ar || "").includes(s)));
    const sw = (r, k, checked, label) => `<input type="checkbox" data-k="${k}" data-id="${r.id}" ${checked ? "checked" : ""} aria-label="${label}: ${esc(r.name)}" />`;
    $("em-items").innerHTML = table([
      { label: "", html: (r) => pictureHtml(r, "thumb") },
      { label: "Product", html: (r) => `${esc(r.name)}${r.name_ar ? `<div class="muted small" dir="rtl">${esc(r.name_ar)}</div>` : ""}` },
      { label: "Cashier price", num: true, get: (r) => money(r.price) },
      { label: "E-menu price", num: true, html: (r) => `<input type="number" min="0" step="0.01" inputmode="decimal" style="width:110px;text-align:end" data-price="${r.id}" value="${r.emenu_price ?? ""}" placeholder="${money(r.price)}" aria-label="E-menu price: ${esc(r.name)}" />` },
      { label: "Show", html: (r) => sw(r, "show_on_emenu", r.show_on_emenu, "Show on the e-menu") },
      { label: "Available", html: (r) => sw(r, "available", !r.emenu_sold_out, "Available on the e-menu") },
    ], rows, { empty: "No products match." });
    const save = async (el, id, change) => {
      const p = A.products.find((x) => x.id === id);
      el.disabled = true;
      try { await q(db.from("products").update(change).eq("id", id)); Object.assign(p, change); toast("Saved"); return true; }
      catch (e) { throw needs18(e); }
      finally { el.disabled = false; }
    };
    $("em-items").querySelectorAll("[data-k]").forEach((c) => (c.onchange = () => run(async () => {
      const v = c.checked;
      try { await save(c, c.dataset.id, c.dataset.k === "available" ? { emenu_sold_out: !v } : { show_on_emenu: v }); } catch (e) { c.checked = !v; throw e; }
    })));
    $("em-items").querySelectorAll("[data-price]").forEach((i) => (i.onchange = () => run(async () => {
      const p = A.products.find((x) => x.id === i.dataset.price), v = i.value.trim(), back = () => (i.value = p.emenu_price ?? "");
      if (i.validity.badInput || Number(v) < 0) { back(); throw new Error("Write a valid price"); }
      try { await save(i, p.id, { emenu_price: v === "" ? null : Math.round(Number(v) * 100) / 100 }); } catch (e) { back(); throw e; }
    })));
  }

  function settings(s) {
    openModal({
      title: "E-menu settings", wide: true,
      fields: [
        { key: "opens_at", label: "Opens at (empty = 24 hours)", type: "time", value: hm(s.opens_at) },
        { key: "closes_at", label: "Closes at", type: "time", value: hm(s.closes_at) },
        { key: "break_day", label: "Weekly break", type: "select", value: s.break_day ?? "", options: [["", "No break"], ...DAYS.map((d, i) => [i, d])], full: true },
        { key: "break_from", label: "Break starts", type: "time", value: hm(s.break_from) },
        { key: "break_to", label: "Break ends", type: "time", value: hm(s.break_to) },
        { key: "delivery_on", label: "Free delivery", type: "checkbox", value: s.delivery_on, full: true },
        { key: "place", label: "Delivery place (English)", value: s.place },
        { key: "place_ar", label: "Delivery place (Arabic)", value: s.place_ar, dir: "rtl" },
        { key: "logo_url", label: "Logo link", value: s.logo_url, dir: "ltr", full: true },
        { key: "color", label: "Color", type: "color", value: s.color || "#c2410c" },
      ],
      onSave: async () => {
        const p = Object.fromEntries(["opens_at", "closes_at", "break_day", "break_from", "break_to", "delivery_on", "place", "place_ar", "logo_url", "color"]
          .map((k) => [k, k === "delivery_on" ? $("f-" + k).checked : $("f-" + k).value]));
        await q(db.rpc("save_emenu_settings", { p_branch_id: s.branch_id, p })).catch((e) => { throw needs18(e); });
        closeModal(); toast("Saved"); VIEWS.emenu();
      },
    });
  }
})();
