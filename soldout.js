// Aqiq Tech POS: soldout.js, the "Sold out" button on the cashier screen.
// Load it in index.html after app.js. The database refuses sold-out items too.
(() => {
  let gone = new Set(), mode = false;
  let storeOnly = new Set(), kind = "sold", emenu = false, drawn = ""; // storeOnly: sold here, not offered on the e-menu
  const btn = document.createElement("button");
  btn.className = "btn ghost";
  document.querySelector("#view-pos .topactions").prepend(btn);
  const bar = document.createElement("div");
  bar.className = "sold-bar hidden";
  bar.style.flexWrap = "wrap";
  bar.innerHTML = `<div id="so-kind" style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-kind="sold">Sold out</button><button class="btn" data-kind="store">In store only</button></div>
    <span style="flex:1;min-width:200px" id="so-help"></span><button class="btn" id="so-done">Done</button>`;
  $("products").before(bar);

  function draw() {
    const n = S.products.filter((p) => gone.has(p.id)).length;
    btn.innerHTML = `Sold out${n ? ` <span class="badge">${n}</span>` : ""}`;
    btn.classList.toggle("on", mode);
    bar.classList.toggle("hidden", !mode);
    bar.querySelector("#so-kind").classList.toggle("hidden", !emenu);
    bar.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("primary", b.dataset.kind === kind));
    bar.querySelector("#so-help").innerHTML = kind === "store" ? "<b>Tap an item to take it off the e-menu.</b> <span>You can still sell it here. Tap again to put it back.</span>"
      : "<b>Tap an item to mark it sold out.</b> <span>Tap again when it's back.</span>";
    $("products").classList.toggle("marking", mode);
    $("products").querySelectorAll(".size").forEach((b) => {
      b.classList.toggle("sold", gone.has(b.dataset.id));
      b.style.outline = !gone.has(b.dataset.id) && storeOnly.has(b.dataset.id) ? "2px solid #d97706" : ""; // in store only
    });
    $("products").querySelectorAll(".product[data-id]").forEach((b) => {
      const out = gone.has(b.dataset.id);
      b.classList.toggle("sold", out);
      b.querySelector(".sold-tag")?.remove();
      if (out) b.insertAdjacentHTML("beforeend", `<span class="sold-tag">Sold out · نفد</span>`);
      else if (storeOnly.has(b.dataset.id)) b.insertAdjacentHTML("beforeend", `<span class="sold-tag" style="background:#92400e">In store only</span>`);
    });
  }
  btn.onclick = () => { mode = !mode; draw(); if (mode) load(); };
  bar.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kind = b.dataset.kind; draw(); }));
  bar.querySelector("#so-done").onclick = () => { mode = false; draw(); };

  const show = renderProducts, pick = pickProduct;
  renderProducts = function () { show(); draw(); };
  pickProduct = function (id) {
    if (mode) return kind === "store" && emenu ? markStore(id) : mark(id);
    if (gone.has(id)) return toast("This item is sold out. To sell it again, press Sold out and tap it.", "warn");
    pick(id);
  };

  async function markStore(id) {
    const p = S.products.find((x) => x.id === id), on = !storeOnly.has(id);
    try {
      const { error } = await db.rpc("emenu_set_store_only", { p_branch_id: S.branch.id, p_product_id: id, p_on: on });
      if (error) throw error;
      await load();
      if (!on && storeOnly.has(id)) return toast(`${p.name} has an item inside it that is in store only`, "warn");
      toast(on ? `${p.name} is off the e-menu. You can still sell it here.` : `${p.name} is back on the e-menu`);
    } catch (e) { toast(/could not find the function|schema cache/i.test(errText(e)) ? "Run 19_emenu_setup.sql in Supabase first." : errText(e), "err"); }
  }

  async function mark(id) {
    const p = S.products.find((x) => x.id === id), out = !gone.has(id);
    try {
      const { error } = await db.rpc("set_sold_out", { p_branch_id: S.branch.id, p_product_id: id, p_sold_out: out });
      if (error) throw error;
      await load();
      if (!out && gone.has(id)) return toast(`${p.name} has an item inside it that is sold out`, "warn");
      toast(out ? `${p.name} is sold out. Management is notified.` : `${p.name} is back on sale`);
      if (out && S.cart.some((l) => l.product.id === id)) toast(`${p.name} is in the current order. Remove it before payment.`, "warn");
    } catch (e) { toast(/could not find the function|schema cache/i.test(errText(e)) ? "Run 10_sold_out.sql in Supabase first." : errText(e), "err"); }
  }

  async function load() {
    if (!S.branch || !S.shift) return;
    const [{ data, error }, live] = await Promise.all([db.rpc("emenu_sold_out", { p_branch_id: S.branch.id }), db.rpc("emenu_live", { p_branch_id: S.branch.id })]);
    if (error) return;
    if (!live.error) emenu = !!live.data;
    const off = live.error ? [...storeOnly] : live.data?.off || [], key = (a, b) => [...a].sort().join() + "|" + [...b].sort().join() + emenu;
    if (key(data, off) === drawn) return;
    drawn = key(data, off); gone = new Set(data); storeOnly = new Set(off); draw();
  }
  draw();
  setInterval(load, 15000);
  setTimeout(load, 2000);
})();
