// Aqiq Tech POS: admin-emenu.js, the E-menu page of the management portal.
// Prices and availability on the e-menu, apart from the cashier's menu, and each shop's hours, logo and delivery place.
// Load it in admin.html after admin.js.
(() => {
  ROLE_VIEWS.owner.push("emenu"); ROLE_VIEWS.manager.push("emenu");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hm = (t) => (t ? t.slice(0, 5) : "");
  const needs18 = (e) => (/emenu_price|emenu_pickup_only|create_emenu|emenu_sold_out|opens_at|schema cache|could not find/i.test(errText(e)) ? new Error("Run 19_emenu_setup.sql in Supabase first.") : e);
  const filter = { cat: "", search: "" };

  VIEWS.emenu = async () => {
    await loadLookups();
    const shops = await q(db.from("emenu_settings").select("*").eq("business_id", A.biz.id));
    $("main").innerHTML = `<div class="page-head"><h1>E-menu</h1></div><div id="em-shops"></div>
      <h3 style="margin-top:26px">Prices and availability</h3>
      <p class="muted small">These change only what customers see online. An empty price means the same price as the cashier.</p>
      <p class="muted small">In store only: the cashier can still sell it, but it can't be ordered online.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><select id="em-cat"><option value="">All categories</option>${A.categories.map((c) =>
        `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select><input id="em-search" placeholder="Search…" /></div><div id="em-items"></div>`;
    if (A.products.length && !("emenu_pickup_only" in A.products[0])) throw needs18(new Error("emenu_pickup_only"));

    const span = (a, b) => `<span dir="ltr">${hm(a)} - ${hm(b)}</span>`;
    $("em-shops").innerHTML = A.branches.filter((b) => b.is_active !== false).map((b) => {
      const s = shops.find((x) => x.branch_id === b.id);
      if (!s) return `<div class="panel" style="margin-bottom:12px;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:220px"><b>${esc(b.name)}</b>
        <div class="muted small">Let customers order from your menu online. It starts with the menu and prices you have now.</div></div><button class="btn primary" data-create="${b.id}">Create e-menu</button></div>`;
      const live = (s.moyasar_key || "").startsWith("pk_live_"), fee = Number(s.delivery_fee);
      return `<div class="panel" style="margin-bottom:12px;display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        ${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="" style="width:64px;height:64px;border-radius:50%;object-fit:cover" />` : ""}
        <div style="flex:1;min-width:220px"><b>${esc(b.name)}</b> ${!s.enabled ? pill("Not active yet", "warn") : s.paused ? pill("Closed by the cashier", "bad") : s.busy_until && new Date(s.busy_until) > new Date() ? pill("Busy", "warn") : ""}
          ${!s.enabled ? "" : live ? pill("Live payments", "ok") : pill("Test payments", "warn")}
          ${s.enabled ? "" : `<div class="muted small">Prepare everything here. Aqiq switches it on after your payment account is connected.</div>`}
          <div class="muted small"><span>Hours</span>: ${s.opens_at && s.closes_at ? span(s.opens_at, s.closes_at) : "<span>24 hours</span>"}
            ${s.break_day != null ? ` · <span>${DAYS[s.break_day]}</span> ${span(s.break_from, s.break_to)}` : ""}</div>
          <div class="muted small"><span>Pick-up</span>: ${!s.pickup_on ? "<span>Off</span>" : s.pickup_from ? span(s.pickup_from, s.pickup_to) : "<span>On</span>"}</div>
          <div class="muted small"><span>Delivery</span>: ${!s.delivery_on ? "<span>Off</span>" : `${esc(s.place)} · ${fee ? `${money(fee)}${s.free_over != null ? ` · <span>Free from</span> ${money(s.free_over)}` : ""}` : "<span>Free</span>"}${Number(s.delivery_min) ? ` · <span>Minimum</span> ${money(s.delivery_min)}` : ""}${s.delivery_from ? ` · ${span(s.delivery_from, s.delivery_to)}` : ""}`}</div>
          <div class="muted small"><span>Payment</span>: <span>Card only</span></div></div>
        <button class="btn primary" data-ways="${b.id}">Pick-up and delivery</button><button class="btn" data-set="${b.id}">Hours and logo</button></div>`;
    }).join("");
    const shopOf = (id) => shops.find((s) => s.branch_id === id);
    $("em-shops").querySelectorAll("[data-set]").forEach((x) => (x.onclick = () => settings(shopOf(x.dataset.set))));
    $("em-shops").querySelectorAll("[data-ways]").forEach((x) => (x.onclick = () => ways(shopOf(x.dataset.ways))));
    $("em-shops").querySelectorAll("[data-create]").forEach((x) => (x.onclick = () => run(async () => {
      x.disabled = true;
      try { await q(db.rpc("create_emenu", { p_branch_id: x.dataset.create })); } catch (e) { x.disabled = false; throw needs18(e); }
      toast("E-menu created"); await VIEWS.emenu();
    })));

    $("em-cat").value = A.categories.some((c) => c.id === filter.cat) ? filter.cat : "";
    $("em-search").value = filter.search;
    $("em-cat").onchange = items; $("em-search").oninput = items;
    items();
  };

  function items() {
    Object.assign(filter, { cat: $("em-cat").value, search: $("em-search").value });
    const s = filter.search.trim().toLowerCase();
    const rows = A.products.filter((p) => p.is_active && (!filter.cat || p.category_id === filter.cat) && (!s || p.name.toLowerCase().includes(s) || (p.name_ar || "").includes(s)));
    const where = (p) => !p.show_on_emenu ? "hidden" : p.emenu_sold_out ? "store" : p.emenu_pickup_only ? "pickup" : "on";
    const WHERE = { on: "Available", pickup: "Pick-up only", store: "In store only", hidden: "Hidden" };
    $("em-items").innerHTML = table([
      { label: "", html: (r) => pictureHtml(r, "thumb") },
      { label: "Product", html: (r) => `${esc(r.name)}${r.name_ar ? `<div class="muted small" dir="rtl">${esc(r.name_ar)}</div>` : ""}` },
      { label: "Cashier price", num: true, get: (r) => money(r.price) },
      { label: "E-menu price", num: true, html: (r) => `<input type="number" min="0" step="0.01" inputmode="decimal" style="width:110px;text-align:end" data-price="${r.id}" value="${r.emenu_price ?? ""}" placeholder="${money(r.price)}" aria-label="E-menu price: ${esc(r.name)}" />` },
      { label: "On the e-menu", html: (r) => `<select data-where="${r.id}" aria-label="On the e-menu: ${esc(r.name)}">${Object.entries(WHERE).map(([k, v]) => `<option value="${k}" ${where(r) === k ? "selected" : ""}>${v}</option>`).join("")}</select>` },
    ], rows, { empty: "No products match." });
    const save = async (el, id, change) => {
      const p = A.products.find((x) => x.id === id);
      el.disabled = true;
      try { await q(db.from("products").update(change).eq("id", id)); Object.assign(p, change); toast("Saved"); return true; }
      catch (e) { throw needs18(e); }
      finally { el.disabled = false; }
    };
    $("em-items").querySelectorAll("[data-where]").forEach((c) => (c.onchange = () => run(async () => {
      const p = A.products.find((x) => x.id === c.dataset.where), v = c.value;
      try { await save(c, p.id, { show_on_emenu: v !== "hidden", emenu_sold_out: v === "store", emenu_pickup_only: v === "pickup" }); } catch (e) { c.value = where(p); throw e; }
    })));
    $("em-items").querySelectorAll("[data-price]").forEach((i) => (i.onchange = () => run(async () => {
      const p = A.products.find((x) => x.id === i.dataset.price), v = i.value.trim(), back = () => (i.value = p.emenu_price ?? "");
      if (i.validity.badInput || Number(v) < 0) { back(); throw new Error("Write a valid price"); }
      try { await save(i, p.id, { emenu_price: v === "" ? null : Math.round(Number(v) * 100) / 100 }); } catch (e) { back(); throw e; }
    })));
  }

  // one form, saves only its own fields
  function form(s, title, fields) {
    openModal({
      title, wide: true, fields,
      onSave: async () => {
        const p = Object.fromEntries(fields.map((f) => [f.key, f.type === "checkbox" ? $("f-" + f.key).checked : $("f-" + f.key).value]));
        await q(db.rpc("save_emenu_settings", { p_branch_id: s.branch_id, p })).catch((e) => { throw needs18(e); });
        closeModal(); toast("Saved"); VIEWS.emenu();
      },
    });
  }
  const ways = (s) => form(s, "Pick-up and delivery", [
    { key: "pickup_on", label: "Pick-up", type: "checkbox", value: s.pickup_on, full: true },
    { key: "pickup_from", label: "Pick-up from (empty = shop hours)", type: "time", value: hm(s.pickup_from) },
    { key: "pickup_to", label: "Pick-up until", type: "time", value: hm(s.pickup_to) },
    { key: "delivery_on", label: "Delivery", type: "checkbox", value: s.delivery_on, full: true },
    { key: "place", label: "Delivery place (English)", value: s.place },
    { key: "place_ar", label: "Delivery place (Arabic)", value: s.place_ar, dir: "rtl" },
    { key: "delivery_from", label: "Delivery from (empty = shop hours)", type: "time", value: hm(s.delivery_from) },
    { key: "delivery_to", label: "Delivery until", type: "time", value: hm(s.delivery_to) },
    { key: "delivery_fee", label: "Delivery fee (0 = free)", type: "number", step: "0.01", value: Number(s.delivery_fee) },
    { key: "free_over", label: "Free from this order amount (optional)", type: "number", step: "0.01", value: s.free_over ?? "" },
    { key: "delivery_min", label: "Smallest order for delivery (0 = none)", type: "number", step: "0.01", value: Number(s.delivery_min) },
  ]);
  const settings = (s) => form(s, "Hours and logo", [
    { key: "opens_at", label: "Opens at (empty = 24 hours)", type: "time", value: hm(s.opens_at) },
    { key: "closes_at", label: "Closes at", type: "time", value: hm(s.closes_at) },
    { key: "break_day", label: "Weekly break", type: "select", value: s.break_day ?? "", options: [["", "No break"], ...DAYS.map((d, i) => [i, d])], full: true },
    { key: "break_from", label: "Break starts", type: "time", value: hm(s.break_from) },
    { key: "break_to", label: "Break ends", type: "time", value: hm(s.break_to) },
    { key: "logo_url", label: "Logo link", value: s.logo_url, dir: "ltr", full: true },
    { key: "color", label: "Color", type: "color", value: s.color || "#c2410c" },
  ]);
})();
