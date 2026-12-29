// Aqiq Tech POS: soldout.js, the "Sold out" button on the cashier screen.
// Load it in index.html after app.js. The database refuses sold-out items too.
(() => {
  let gone = new Set(), mode = false;
  const btn = document.createElement("button");
  btn.className = "btn ghost";
  document.querySelector("#view-pos .topactions").prepend(btn);
  const bar = document.createElement("div");
  bar.className = "sold-bar hidden";
  bar.innerHTML = `<span><b>Tap an item to mark it sold out.</b> Tap again when it's back · اضغط على الصنف النافد</span><button class="btn">Done</button>`;
  $("products").before(bar);

  function draw() {
    const n = S.products.filter((p) => gone.has(p.id)).length;
    btn.innerHTML = `Sold out${n ? ` <span class="badge">${n}</span>` : ""}`;
    btn.classList.toggle("on", mode);
    bar.classList.toggle("hidden", !mode);
    $("products").classList.toggle("marking", mode);
    $("products").querySelectorAll(".size").forEach((b) => b.classList.toggle("sold", gone.has(b.dataset.id)));
    $("products").querySelectorAll(".product[data-id]").forEach((b) => {
      const out = gone.has(b.dataset.id);
      b.classList.toggle("sold", out);
      b.querySelector(".sold-tag")?.remove();
      if (out) b.insertAdjacentHTML("beforeend", `<span class="sold-tag">Sold out · نفد</span>`);
    });
  }
  btn.onclick = () => { mode = !mode; draw(); if (mode) load(); };
  bar.querySelector("button").onclick = () => { mode = false; draw(); };

  const show = renderProducts, pick = pickProduct;
  renderProducts = function () { show(); draw(); };
  pickProduct = function (id) {
    if (mode) return mark(id);
    if (gone.has(id)) return toast("This item is sold out. To sell it again, press Sold out and tap it.", "warn");
    pick(id);
  };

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
    const { data, error } = await db.rpc("emenu_sold_out", { p_branch_id: S.branch.id });
    if (error) return;
    const next = new Set(data);
    if (next.size === gone.size && data.every((x) => gone.has(x))) return;
    gone = next; draw();
  }
  draw();
  setInterval(load, 15000);
  setTimeout(load, 2000);
})();
