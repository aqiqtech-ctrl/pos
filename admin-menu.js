// Aqiq Tech POS: admin-menu.js, the Menu page of the management portal
// (products, categories, add-ons, Excel import and export). Load it right after admin.js.

// =====================================================================
//  MENU (categories, products, add-ons)
// =====================================================================
let menuTab = "products";
VIEWS.menu = async () => {
  await loadLookups();
  $("main").innerHTML = `
    <div class="page-head"><h1>Menu</h1><button class="btn primary" id="m-add"></button></div>
    <div class="tabs">
      <button data-t="products">Products</button><button data-t="categories">Categories</button><button data-t="addons">Add-ons</button>
    </div>
    <div class="filters" id="m-filters"></div>
    <div id="m-body"></div>`;
  document.querySelectorAll(".tabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.t === menuTab);
    b.onclick = () => { menuTab = b.dataset.t; VIEWS.menu(); };
  });
  const body = $("m-body");

  if (menuTab === "categories") {
    $("m-add").textContent = "+ Category";
    $("m-add").onclick = () => categoryForm();
    const rows = A.categories;
    body.innerHTML = table([
      { label: "Name", get: (r) => r.name }, { label: "Arabic", get: (r) => r.name_ar || "" },
      { label: "Order", num: true, get: (r) => r.sort_order },
      { label: "Products", num: true, get: (r) => A.products.filter((p) => p.category_id === r.id).length },
      { label: "Status", html: (r) => r.is_active ? pill("Active", "ok") : pill("Hidden") },
    ], rows, { onRow: true, empty: "No categories yet." });
    bindRows(body, rows, categoryForm);
  }

  if (menuTab === "addons") {
    $("m-add").textContent = "+ Add-on";
    $("m-add").onclick = () => addonForm();
    const rows = A.addons;
    body.innerHTML = table([
      { label: "Add-on", get: (r) => r.name }, { label: "Arabic", get: (r) => r.name_ar || "" },
      { label: "Price", num: true, html: (r) => Number(r.price) ? money(r.price) : pill("Free") },
      { label: "Status", html: (r) => r.is_active ? pill("Active", "ok") : pill("Hidden") },
    ], rows, { onRow: true, empty: "No add-ons yet. Add options like tomato, onion or jalapeño." });
    bindRows(body, rows, addonForm);
  }

  if (menuTab === "products") productsPage(body);
};

// ---------- products: table, list, grid, large pictures, by category ----------
const MENU_VIEWS = { table: "☷ Table", list: "☰ List", grid: "▦ Grid", large: "▣ Large" };
const prefs = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } } };
let menuView = MENU_VIEWS[prefs.get("pos_menu_view")] ? prefs.get("pos_menu_view") : "table";
let menuGrouped = prefs.get("pos_menu_grouped") === "1";
const menuFilter = { cat: "", where: "", search: "" };
const onPos = (p) => p.show_on_pos !== false;
const WHERE = {
  "": ["Cashier and e-menu", () => true], pos: ["Cashier menu", (p) => p.is_active && onPos(p)], emenu: ["E-menu", (p) => p.is_active && p.show_on_emenu],
  posonly: ["Cashier only", (p) => p.is_active && onPos(p) && !p.show_on_emenu], emenuonly: ["E-menu only", (p) => p.is_active && p.show_on_emenu && !onPos(p)],
  none: ["Not shown anywhere", (p) => !p.is_active || (!onPos(p) && !p.show_on_emenu)],
};
const needs09 = (e) => (/size_group|size_name/i.test(errText(e)) ? new Error("Run 12_sizes.sql in Supabase first.") : /show_on_pos/i.test(errText(e)) ? new Error("Run 09_order_changes.sql in Supabase first.") : e);

function productsPage(body) {
  $("m-add").textContent = "+ Product";
  $("m-add").onclick = () => productForm();
  $("m-add").insertAdjacentHTML("beforebegin", `<button class="btn" id="m-export">Export Excel</button><button class="btn" id="m-import">Import Excel</button>
    <input type="file" id="m-file" class="hidden" accept=".xlsx" />`);
  $("m-export").onclick = (e) => run(() => busyButton(e.target, exportMenu));
  $("m-import").onclick = () => $("m-file").click();
  $("m-file").onchange = (e) => run(async () => {
    const f = e.target.files[0]; e.target.value = "";
    if (f) await busyButton($("m-import"), () => importMenu(f));
  });

  $("m-filters").innerHTML = `<select id="m-cat"><option value="">All categories</option>${A.categories.map((c) =>
      `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
    <select id="m-where">${Object.entries(WHERE).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join("")}</select>
    <input id="m-search" placeholder="Search…" /><div class="view-switch" id="m-view"></div>`;
  $("m-cat").value = A.categories.some((c) => c.id === menuFilter.cat) ? menuFilter.cat : "";
  $("m-where").value = menuFilter.where; $("m-search").value = menuFilter.search;

  const badges = (r) => [r.is_combo ? pill("Combo", "acc") : "", !r.is_active ? pill("Hidden") :
    (onPos(r) ? pill("Cashier", "ok") : "") + " " + (r.show_on_emenu ? pill("E-menu", "warn") : "") + (!onPos(r) && !r.show_on_emenu ? pill("Not shown") : "")].join(" ");
  const card = (r) => `<button type="button" class="product ${r.is_active ? "" : "off"}" data-p="${r.id}">${pictureHtml(r, "pic")}
      <span class="n">${esc(r.name)}</span>${r.name_ar ? `<span class="ar">${esc(r.name_ar)}</span>` : ""}
      <span class="foot"><span class="price">${money(r.price)}</span>${r.calories != null ? `<span class="cal">${r.calories} kcal</span>` : ""}</span>
      <span class="where">${badges(r)}</span></button>`;
  const sw = (r, k, on, label) => `<input type="checkbox" data-sw="${k}" data-id="${r.id}" ${on ? "checked" : ""} aria-label="${label}: ${esc(r.name)}" />`;
  const columns = [
    { label: "", html: (r) => pictureHtml(r, "thumb") },
    { label: "Product", html: (r) => `${esc(r.name)} ${r.is_combo ? pill("Combo", "acc") : ""}${r.name_ar ? `<div class="muted small" dir="rtl">${esc(r.name_ar)}</div>` : ""}` },
    { label: "Category", get: (r) => A.categories.find((c) => c.id === r.category_id)?.name || "—" },
    { label: "Calories", num: true, get: (r) => r.calories ?? "" },
    { label: "Price", num: true, get: (r) => money(r.price) },
    { label: "On sale", html: (r) => sw(r, "is_active", r.is_active, "On sale") },
    { label: "Cashier", html: (r) => sw(r, "show_on_pos", onPos(r), "Show on the cashier menu") },
    { label: "E-menu", html: (r) => sw(r, "show_on_emenu", r.show_on_emenu, "Show on the e-menu") },
  ];

  const render = () => {
    Object.assign(menuFilter, { cat: $("m-cat").value, where: $("m-where").value, search: $("m-search").value });
    const s = menuFilter.search.trim().toLowerCase();
    const rows = A.products.filter((p) => (!menuFilter.cat || p.category_id === menuFilter.cat) && WHERE[menuFilter.where][1](p)
      && (!s || p.name.toLowerCase().includes(s) || (p.name_ar || "").includes(s)));
    $("m-view").innerHTML = Object.entries(MENU_VIEWS).map(([k, v]) => `<button type="button" data-v="${k}" class="${menuView === k ? "on" : ""}">${v}</button>`).join("")
      + `<button type="button" data-g class="${menuGrouped ? "on" : ""}">By category</button>`;
    $("m-view").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      if (b.dataset.v) store.set("pos_menu_view", (menuView = b.dataset.v));
      else store.set("pos_menu_grouped", (menuGrouped = !menuGrouped) ? "1" : "0");
      render();
    }));

    const known = new Set(A.categories.map((c) => c.id));
    const groups = (menuGrouped ? [...A.categories.map((c) => [c.name + (c.name_ar ? " · " + c.name_ar : ""), rows.filter((p) => p.category_id === c.id)]),
      ["No category", rows.filter((p) => !known.has(p.category_id))]] : [["", rows]]).filter(([, r]) => r.length);
    const empty = A.products.length ? "No products match." : "No products yet. Add one, or press Import Excel to load the whole menu.";
    body.innerHTML = !rows.length ? table(columns, [], { empty })
      : menuView === "table" ? groups.map(([h, r]) => (h ? `<h3 class="cat-h" style="margin:18px 0 8px">${esc(h)}</h3>` : "") + `<div class="grp">${table(columns, r, { onRow: true })}</div>`).join("")
      : `<div class="products manage v-${menuView}">${groups.map(([h, r]) => (h ? `<h3 class="cat-h">${esc(h)}</h3>` : "") + r.map(card).join("")).join("")}</div>`;
    body.querySelectorAll(".grp").forEach((g, i) => bindRows(g, groups[i][1], (p) => run(() => productForm(p))));
    body.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => run(() => productForm(A.products.find((p) => p.id === b.dataset.p)))));
    body.querySelectorAll("[data-sw]").forEach((c) => (c.onchange = () => run(async () => {
      const p = A.products.find((x) => x.id === c.dataset.id), k = c.dataset.sw, on = c.checked;
      c.disabled = true;
      try { await q(db.from("products").update({ [k]: on }).eq("id", p.id)); p[k] = on; }
      catch (e) { c.checked = !on; throw needs09(e); }
      finally { c.disabled = false; }
    })));
  };
  ["m-cat", "m-where"].forEach((id) => ($(id).onchange = render));
  $("m-search").oninput = render;
  render();
}

async function busyButton(btn, fn) {
  const text = btn.textContent;
  btn.disabled = true; btn.textContent = "Working…";
  try { await fn(); } finally { btn.disabled = false; btn.textContent = text; }
}

// ---------- Excel ----------
// The Excel library is large, so it loads only when it is needed.
let excelLib;
function loadExcel() {
  return (excelLib ||= new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    s.integrity = "sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz";
    s.crossOrigin = "anonymous";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => { excelLib = null; no(new Error("Excel tools didn't load. Check your internet and try again.")); };
    document.head.appendChild(s);
  }));
}

// key, column title, width, other titles accepted when importing (English and Arabic)
const XL = [
  ["category", "Category", 18, "group, section, category name, التصنيف, القسم, الفئة, المجموعة"],
  ["category_ar", "Category (Arabic)", 18, "التصنيف بالعربي, القسم بالعربي, الفئة بالعربي"],
  ["name", "Name", 28, "product, product name, item, item name, english name, name (english), الاسم بالانجليزي, الاسم الانجليزي"],
  ["name_ar", "Name (Arabic)", 28, "arabic name, الاسم, اسم المنتج, المنتج, الصنف, اسم الصنف, الاسم بالعربي, الاسم العربي"],
  ["price", "Price", 10, "selling price, sale price, unit price, السعر, سعر البيع"],
  ["calories", "Calories", 10, "kcal, cal, السعرات, السعرات الحرارية, سعرات"],
  ["description", "Description", 36, "details, الوصف, التفاصيل"],
  ["is_active", "On sale", 10, "active, available, متاح, مفعل, نشط"],
  ["show_on_pos", "Cashier menu", 13, "cashier, pos, الكاشير, منيو الكاشير"],
  ["show_on_emenu", "E-menu", 10, "emenu, online menu, المنيو الالكتروني"],
  ["sort_order", "Display order", 13, "order, sort, الترتيب"],
  ["image_url", "Picture link", 30, "picture, image, photo, image url, رابط الصورة, الصورة"],
  ["addons", "Add-ons", 34, "addons, extras, الاضافات, الإضافات"],
  ["id", "ID (do not change)", 38, "id"],
];
const FLAGS = ["is_active", "show_on_pos", "show_on_emenu"];
const flat = (s) => String(s ?? "").trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/\s+/g, " ");
const XL_KEYS = Object.fromEntries(XL.flatMap(([k, title, , more]) => [title, ...more.split(",")].map((t) => [flat(t), k])));

const fetchLinks = () => q(db.from("product_addons").select("product_id, addon_id").eq("business_id", A.biz.id));

async function exportMenu() {
  const [X, links] = await Promise.all([loadExcel(), fetchLinks()]);
  const wb = new X.Workbook();
  const ws = wb.addWorksheet("Menu", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = XL.map(([key, header, width]) => ({ key, header, width }));
  ws.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC2410C" } }; });
  const order = Object.fromEntries(A.categories.map((c, i) => [c.id, i]));
  [...A.products].sort((a, b) => (order[a.category_id] ?? 999) - (order[b.category_id] ?? 999) || a.sort_order - b.sort_order).forEach((p) => {
    const c = A.categories.find((x) => x.id === p.category_id);
    ws.addRow({ ...p, category: c?.name || "", category_ar: c?.name_ar || "", price: Number(p.price),
      is_active: p.is_active ? "Yes" : "No", show_on_pos: onPos(p) ? "Yes" : "No", show_on_emenu: p.show_on_emenu ? "Yes" : "No",
      addons: links.filter((l) => l.product_id === p.id).map((l) => A.addons.find((a) => a.id === l.addon_id)?.name).filter(Boolean).join(", ") });
  });
  ws.getColumn("price").numFmt = "0.00";
  const col = (k) => ws.getColumn(k).number;
  for (let r = 2; r <= A.products.length + 300; r++) FLAGS.forEach((k) => {
    ws.getCell(r, col(k)).dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
  });
  const extra = wb.addWorksheet("Add-ons", { views: [{ state: "frozen", ySplit: 1 }] });
  extra.columns = [["name", "Name", 28], ["name_ar", "Name (Arabic)", 28], ["price", "Price", 10]].map(([key, header, width]) => ({ key, header, width }));
  extra.getRow(1).font = { bold: true };
  A.addons.forEach((a) => extra.addRow({ name: a.name, name_ar: a.name_ar, price: Number(a.price) }));
  const help = wb.addWorksheet("How to use");
  help.getColumn(1).width = 100;
  [["How to use this file"], ["Edit the Menu sheet, save, then press Import Excel on the Menu page. You see every change before anything is saved."],
    ["New product: add a row with at least a name and a price, and leave the ID empty."],
    ["Existing product: change its row. Keep the ID, so you can rename it safely."],
    ["Empty cells are left as they are. Deleting a row does not delete the product: write No under On sale instead."],
    ["A category that doesn't exist yet is created for you."],
    ["Add-ons: list them in the Add-ons sheet with their price, then write their names in the Add-ons column of a product, with commas between them."],
    ["Sizes: one row per size, with the size in brackets: Latte (Small), Latte (Medium), Latte (Large). The cashier sees one Latte with its sizes."],
    ["Cashier menu / E-menu: Yes or No decides where the product appears."],
    ["Example row: Category = Drinks, Name = Iced latte, Name (Arabic) = ايس لاتيه, Price = 14"]].forEach((r) => help.addRow(r));
  help.getRow(1).font = { bold: true, size: 14 };
  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `menu-${A.biz.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${today()}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const cellText = (cell) => {
  let v = cell?.value;
  if (v && typeof v === "object") {
    if (v.richText) v = v.richText.map((r) => r.text).join("");
    else if ("result" in v) v = v.result;
    else if ("text" in v) v = v.text?.richText ? v.text.richText.map((r) => r.text).join("") : v.text;
    else if (v.error || v.formula || v.sharedFormula) v = "";
  }
  return String(v ?? "").trim();
};
const toNumber = (s) => {
  const t = s.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/٫/g, ".").replace(/[,٬\s]|sar|sr|ر\.?س\.?|ريال/gi, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const toFlag = (s) => (/^(yes|y|true|1|on|نعم|متاح)$/i.test(s) ? true : /^(no|n|false|0|off|لا)$/i.test(s) ? false : null);

// reads the file and works out what would change; nothing is saved here
async function readMenuFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an .xlsx file. For an older .xls or a CSV: open it in Excel, then Save As → Excel Workbook (.xlsx).");
  if (file.size > 5e6) throw new Error("This file is too large. The limit is 5 MB.");
  const X = await loadExcel();
  const wb = new X.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error("This file can't be read. Open it in Excel and save it again as .xlsx."); }

  let ws, head = 0, cols;
  for (const s of wb.worksheets.filter((x) => flat(x.name) !== "add-ons")) {
    for (let r = 1; r <= Math.min(10, s.rowCount) && !head; r++) {
      const c = {};
      s.getRow(r).eachCell((cell, n) => { const k = XL_KEYS[flat(cellText(cell))]; if (k && !c[k]) c[k] = n; });
      if ((c.name || c.name_ar || c.id) && c.price) { ws = s; head = r; cols = c; }
    }
    if (head) break;
  }
  if (!head) throw new Error("No “Name” and “Price” columns found. Press Export Excel to get a file with the right columns.");
  if (ws.rowCount > 5000) throw new Error("Import up to 5,000 rows at a time.");

  const out = { add: [], change: [], same: 0, errors: [], cats: new Map(), addons: [], addonPrice: [] };
  // the Add-ons sheet: new ones to create, and prices that changed
  const addonByName = (n, list) => list.find((a) => flat(a.name) === flat(n) || (a.name_ar && flat(a.name_ar) === flat(n)));
  const ax = wb.worksheets.find((x) => flat(x.name) === "add-ons");
  if (ax) {
    const c = {};
    ax.getRow(1).eachCell((cell, n) => { const k = XL_KEYS[flat(cellText(cell))]; if (k && !c[k]) c[k] = n; });
    for (let r = 2; c.name && r <= Math.min(ax.rowCount, 1000); r++) {
      const get = (k) => (c[k] ? cellText(ax.getRow(r).getCell(c[k])) : "");
      const name = get("name"), price = get("price") ? toNumber(get("price")) : 0;
      if (!name) continue;
      if (price === null || price > 99999999) { out.errors.push(`Add-ons row ${r} (${name}): the price is not a valid number`); continue; }
      const old = addonByName(name, A.addons);
      if (!old) { if (!addonByName(name, out.addons)) out.addons.push({ name, name_ar: get("name_ar") || null, price }); }
      else if (get("price") && Number(old.price) !== price) out.addonPrice.push({ id: old.id, name: old.name, old: Number(old.price), price });
    }
  }
  const links = cols.addons ? await fetchLinks() : [];
  const seen = new Set();
  const byName = (n, k) => A.products.filter((p) => flat(p[k]) === flat(n));
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const v = Object.fromEntries(Object.entries(cols).map(([k, n]) => [k, cellText(ws.getRow(r).getCell(n))]));
    if (!v.name && !v.name_ar && !v.price) continue;
    const bad = (m) => out.errors.push(`Row ${r}${v.name || v.name_ar ? ` (${v.name || v.name_ar})` : ""}: ${m}`);

    let p = null;
    if (v.id) {
      p = A.products.find((x) => x.id === v.id);
      if (!p) { bad("this ID isn't in this business. Clear the ID cell to add it as a new product"); continue; }
    } else if (v.name || v.name_ar) {
      const m = v.name ? byName(v.name, "name") : byName(v.name_ar, "name_ar");
      if (m.length > 1) { bad("more than one product has this name. Use a file from Export Excel, which has the IDs"); continue; }
      p = m[0] || null;
    } else { bad("the name is missing"); continue; }
    const key = p ? p.id : flat(v.name || v.name_ar);
    if (seen.has(key)) { bad("this product is in the file twice. Only the first row is used"); continue; }
    seen.add(key);

    const row = {}, before = out.errors.length;
    if (v.name) row.name = v.name;
    if (v.name_ar) row.name_ar = v.name_ar;
    if (v.description) row.description = v.description;
    for (const [k, label, max] of [["price", "price", 99999999], ["calories", "calories", 100000], ["sort_order", "display order", 1e6]]) {
      if (!v[k]) continue;
      const n = toNumber(v[k]);
      if (n === null || n > max) bad(`the ${label} “${v[k]}” is not a valid number`);
      else row[k] = k === "price" ? Math.round((n + Number.EPSILON) * 100) / 100 : Math.round(n);
    }
    for (const k of FLAGS) {
      if (!v[k]) continue;
      const f = toFlag(v[k]);
      if (f === null) bad(`write Yes or No, not “${v[k]}”`); else row[k] = f;
    }
    if (v.image_url) {
      if (/^https:\/\/\S+$/i.test(v.image_url) || isIcon(v.image_url)) row.image_url = v.image_url;
      else bad("the picture link must start with https://");
    }
    if (!p && row.price === undefined && out.errors.length === before) bad("the price is missing");
    if (out.errors.length > before) continue;

    const catName = v.category || v.category_ar;
    if (catName) {
      const c = A.categories.find((x) => flat(x.name) === flat(catName) || flat(x.name_ar) === flat(catName));
      if (c) row.category_id = c.id;
      else {
        if (!out.cats.has(flat(catName))) out.cats.set(flat(catName), { name: catName, name_ar: v.category_ar || null });
        row.newCat = flat(catName);
      }
    }
    let extras = [];
    if (v.addons) {
      const names = v.addons.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean);
      const unknown = names.filter((n) => !addonByName(n, A.addons) && !addonByName(n, out.addons));
      if (unknown.length) { bad(`add-on not found: ${unknown.join(", ")}. Add it to the Add-ons sheet`); continue; }
      // only adds: removing an add-on from a product is done on the Menu page
      extras = [...new Set(names.map((n) => (addonByName(n, A.addons) || addonByName(n, out.addons)).name))]
        .filter((n) => !p || !links.some((l) => l.product_id === p.id && l.addon_id === addonByName(n, A.addons)?.id));
    }
    if (!p) { row.name ||= row.name_ar; out.add.push({ ...row, extras }); continue; }
    const diff = Object.fromEntries(Object.entries(row).filter(([k, x]) =>
      k === "newCat" || (["price", "calories", "sort_order"].includes(k) ? p[k] == null || Number(p[k]) !== x : k === "show_on_pos" ? onPos(p) !== x : (p[k] ?? "") !== x)));
    if (Object.keys(diff).length || extras.length) out.change.push({ p, diff, extras }); else out.same++;
  }
  return out;
}

async function importMenu(file) {
  await loadLookups();
  const plan = await readMenuFile(file);
  const total = plan.add.length + plan.change.length, any = total + plan.addons.length + plan.addonPrice.length;
  const label = Object.fromEntries(XL.map(([k, t]) => [k, t]));
  const show = (k, v) => (typeof v === "boolean" ? (v ? "Yes" : "No") : k === "price" ? money(v) : v ?? "empty");
  const catName = (row) => (row.newCat ? plan.cats.get(row.newCat).name + " (new)" : A.categories.find((c) => c.id === row.category_id)?.name || "—");
  const changeText = ({ p, diff, extras }) => [...Object.entries(diff).map(([k, v]) =>
    k === "newCat" || k === "category_id" ? `Category: ${A.categories.find((c) => c.id === p.category_id)?.name || "—"} → ${catName(diff)}`
      : k === "image_url" || k === "description" ? `${label[k]} changed` : `${label[k]}: ${show(k, k === "show_on_pos" ? onPos(p) : p[k])} → ${show(k, v)}`), ...(extras.length ? [`Add-ons: + ${extras.join(", ")}`] : [])].join("; ");
  openModal({
    title: "Check before importing", wide: true, hideSave: !any,
    saveLabel: total ? `Import ${total} product${total === 1 ? "" : "s"}` : "Import add-ons",
    html: `<p><b>${plan.add.length}</b> new · <b>${plan.change.length}</b> changed · ${plan.same} already the same${plan.cats.size ? ` · <b>${plan.cats.size}</b> new categor${plan.cats.size === 1 ? "y" : "ies"}` : ""}${plan.addons.length ? ` · <b>${plan.addons.length}</b> new add-ons` : ""}</p>
      ${plan.addonPrice.length ? `<p>Add-on prices: ${plan.addonPrice.map((a) => `${esc(a.name)} ${money(a.old)} → ${money(a.price)}`).join(", ")}</p>` : ""}
      ${plan.errors.length ? `<div class="imp-err"><b>${plan.errors.length} row${plan.errors.length === 1 ? "" : "s"} with a problem won't be imported:</b>${plan.errors.map((e) => `<div>${esc(e)}</div>`).join("")}</div>` : ""}
      ${total ? table([
        { label: "", html: (r) => (r.p ? pill("Change", "warn") : pill("New", "ok")) },
        { label: "Product", get: (r) => (r.p ? r.p.name : r.name) },
        { label: "Details", get: (r) => (r.p ? changeText(r) : `${catName(r)} · ${money(r.price)}`) },
      ], [...plan.add, ...plan.change]) : any ? "" : `<p class="muted">Nothing to import.</p>`}`,
    onSave: async () => {
      let done = 0;
      try {
        // categories first, so new products can go inside them
        if (plan.cats.size) {
          const start = Math.max(0, ...A.categories.map((c) => c.sort_order));
          const rows = [...plan.cats.values()].map((c, i) => ({ business_id: A.biz.id, ...c, sort_order: start + i + 1 }));
          const made = await q(db.from("categories").insert(rows).select("*"));
          A.categories.push(...made);
        }
        if (plan.addons.length) A.addons.push(...await q(db.from("addon_options").insert(plan.addons.map((a) => ({ business_id: A.biz.id, ...a }))).select("*")));
        for (const a of plan.addonPrice) await q(db.from("addon_options").update({ price: a.price }).eq("id", a.id));
        const linkRows = (id, names) => names.map((n) => ({ business_id: A.biz.id, product_id: id, addon_id: addonId(n) }));
        const addonId = (n) => A.addons.find((x) => flat(x.name) === flat(n)).id;
        const ready = ({ newCat, extras, ...row }) => (newCat
          ? { ...row, category_id: A.categories.find((c) => flat(c.name) === newCat).id } : row);
        const next = Math.max(0, ...A.products.map((p) => p.sort_order));
        if (plan.add.length) {
          // the same columns on every row, as the database expects for one insert
          const rows = plan.add.map((r, i) => ({ name_ar: null, category_id: null, description: null, calories: null, image_url: null,
            is_active: true, show_on_pos: true, show_on_emenu: true, sort_order: next + i + 1, ...ready(r), business_id: A.biz.id }));
          const made = await q(db.from("products").insert(rows).select("*"));
          done += rows.length;
          const l = plan.add.flatMap((r) => (r.extras.length ? linkRows(made.find((m) => m.name === r.name).id, r.extras) : []));
          if (l.length) await q(db.from("product_addons").insert(l));
        }
        for (let i = 0; i < plan.change.length; i += 10) {
          const part = plan.change.slice(i, i + 10);
          await Promise.all(part.filter((x) => Object.keys(x.diff).length).map(({ p, diff }) => q(db.from("products").update(ready(diff)).eq("id", p.id))));
          const l = part.flatMap(({ p, extras }) => linkRows(p.id, extras));
          if (l.length) await q(db.from("product_addons").insert(l));
          done += part.length;
        }
      } catch (e) {
        const m = errText(needs09(e));
        throw new Error(`${m}${done ? ` (${done} of ${total} were saved)` : ""}. Close this and import the same file again: what is already saved won't be added twice.`);
      }
      await db.rpc("group_sizes", { p_business_id: A.biz.id }); // sizes come in as "Latte (Small)", "Latte (Large)"
      toast(`Menu imported: ${plan.add.length} new, ${plan.change.length} changed`);
      VIEWS.menu();
    },
  });
}

function categoryForm(c = {}) {
  openModal({
    title: c.id ? "Edit category" : "New category",
    fields: [
      { key: "name", label: "Name", value: c.name, required: true },
      { key: "name_ar", label: "Arabic name", value: c.name_ar, dir: "rtl" },
      { key: "sort_order", label: "Display order", type: "number", value: c.sort_order ?? A.categories.length + 1 },
      { key: "is_active", label: "Show on menu", type: "checkbox", value: c.id ? c.is_active : true },
    ],
    onSave: async () => {
      const row = { business_id: A.biz.id, name: val("name"), name_ar: val("name_ar"), sort_order: val("sort_order") ?? 0, is_active: val("is_active") };
      if (c.id) await q(db.from("categories").update(row).eq("id", c.id));
      else await q(db.from("categories").insert(row));
      toast("Category saved"); VIEWS.menu();
    },
  });
}

function addonForm(a = {}) {
  openModal({
    title: a.id ? "Edit add-on" : "New add-on",
    fields: [
      { key: "name", label: "Name", value: a.name, required: true, placeholder: "Jalapeño" },
      { key: "name_ar", label: "Arabic name", value: a.name_ar, dir: "rtl" },
      { key: "price", label: "Extra price (0 = free)", type: "number", step: "0.01", value: a.price ?? 0 },
      { key: "is_active", label: "Available", type: "checkbox", value: a.id ? a.is_active : true },
    ],
    onSave: async () => {
      const row = { business_id: A.biz.id, name: val("name"), name_ar: val("name_ar"), price: val("price") ?? 0, is_active: val("is_active") };
      if (a.id) await q(db.from("addon_options").update(row).eq("id", a.id));
      else await q(db.from("addon_options").insert(row));
      toast("Add-on saved"); VIEWS.menu();
    },
  });
}

async function productForm(p = {}) {
  const [links, combo, recipe] = p.id ? await Promise.all([
    q(db.from("product_addons").select("addon_id").eq("product_id", p.id)),
    q(db.from("combo_items").select("item_product_id, qty").eq("combo_product_id", p.id)),
    q(db.from("recipes").select("inventory_item_id, qty").eq("product_id", p.id)),
  ]) : [[], [], []];
  const family = p.size_group ? Sizes.sort(A.products.filter((x) => x.size_group === p.size_group)) : [];
  const linked = new Set(links.map((l) => l.addon_id));
  const others = A.products.filter((x) => x.id !== p.id && !x.is_combo);

  let savePicture;
  openModal({
    title: p.id ? `Edit ${Sizes.base(p.name, p.size_name)}` : "New product", wide: true,
    fields: [
      { key: "name", label: "Name", value: Sizes.base(p.name, p.size_name), required: true },
      { key: "name_ar", label: "Arabic name", value: Sizes.base(p.name_ar, p.size_name_ar), dir: "rtl" },
      { key: "category_id", label: "Category", type: "select", value: p.category_id || "",
        options: [["", "— none —"], ...A.categories.map((c) => [c.id, c.name])] },
      { key: "price", label: `Price (${curSign(A.biz.currency)})`, type: "number", step: "0.01", value: p.price ?? "", required: true },
      { key: "calories", label: "Calories (kcal)", type: "number", value: p.calories ?? "" },
      { key: "sort_order", label: "Display order", type: "number", value: p.sort_order ?? 0 },
      { key: "image_url", label: "Picture on the cashier screen", type: "picture", value: p.image_url },
      { key: "description", label: "Description", type: "textarea", value: p.description, full: true },
      { key: "is_active", label: "On sale", type: "checkbox", value: p.id ? p.is_active : true },
      { key: "show_on_pos", label: "Show on cashier menu", type: "checkbox", value: p.id ? onPos(p) : true },
      { key: "show_on_emenu", label: "Show on e-menu", type: "checkbox", value: p.id ? p.show_on_emenu : true },
      { key: "is_combo", label: "This is a combo (made of other products)", type: "checkbox", value: p.is_combo, full: true },
    ],
    html: `
      <div id="size-box" class="full"><div class="sub-h">Sizes</div>
      <p class="muted small">Optional. The cashier sees one card and taps the size. Use any names: Small, Medium, Large, Family…</p>
      <datalist id="size-names"><option>Small</option><option>Medium</option><option>Large</option></datalist>
      <div class="rowline muted small hidden" id="size-head"><span>Size</span><span>Price</span><span>Calories</span><span></span></div>
      <div class="rows" id="size-rows"></div>
      <button type="button" class="btn ghost" id="size-add">+ Size</button></div>
      <div class="sub-h">Add-ons the cashier can choose</div>
      ${A.addons.length ? `<div class="checks">${A.addons.map((a) => `<label><input type="checkbox" class="pa" value="${a.id}" ${linked.has(a.id) ? "checked" : ""}/>
        ${esc(a.name)} <span class="muted small">${Number(a.price) ? "+" + money(a.price) : "free"}</span></label>`).join("")}</div>`
        : `<p class="muted small">No add-ons yet — create them in the Add-ons tab.</p>`}
      <div id="combo-box" class="${p.is_combo ? "" : "hidden"}">
        <div class="sub-h">Combo contents</div>
        <div class="rows" id="combo-rows"></div>
        <button type="button" class="btn ghost" id="combo-add">+ Item in combo</button>
      </div>
      <div class="sub-h">Recipe${p.size_name ? ` of ${esc(p.size_name)}` : ""} — what one unit uses from inventory</div>
      ${p.size_name ? `<p class="muted small">Each size has its own recipe. Open another size from the menu list to change its recipe.</p>` : ""}
      <p class="muted small">Stock is deducted automatically on every sale.${p.is_combo ? " For combos, the items' own recipes are used too." : ""}</p>
      <div class="rows" id="rec-rows"></div>
      <button type="button" class="btn ghost" id="rec-add">+ Ingredient</button>`,
    onSave: async () => {
      const row = {
        business_id: A.biz.id, name: val("name"), name_ar: val("name_ar"), category_id: val("category_id"),
        price: val("price") ?? 0, calories: val("calories"), sort_order: val("sort_order") ?? 0, 
        description: val("description"), is_active: val("is_active"), show_on_pos: val("show_on_pos"), show_on_emenu: val("show_on_emenu"), is_combo: val("is_combo"),
      };
      const comboRows = [...document.querySelectorAll("#combo-rows .rowline")].map((l) => ({
        item_product_id: l.querySelector("select").value, qty: Number(l.querySelector("input").value || 1) })).filter((r) => r.item_product_id);
      const recRows = [...document.querySelectorAll("#rec-rows .rowline")].map((l) => ({
        inventory_item_id: l.querySelector("select").value, qty: Number(l.querySelector("input").value || 0) })).filter((r) => r.inventory_item_id && r.qty > 0);
      const addonIds = [...document.querySelectorAll(".pa:checked")].map((c) => c.value);
      if (row.is_combo && !comboRows.length) throw new Error("Add at least one item to the combo");
      if (new Set(recRows.map((r) => r.inventory_item_id)).size !== recRows.length) throw new Error("An ingredient is listed twice");
      if (new Set(comboRows.map((r) => r.item_product_id)).size !== comboRows.length) throw new Error("A combo item is listed twice");

      // sizes: the first row is this product when it had no sizes before
      const sizes = [...document.querySelectorAll("#size-rows .rowline")].map((l) => {
        const [n, price, cal] = [...l.querySelectorAll("input")].map((i) => i.value.trim());
        return { id: l.dataset.id || null, size: n, price, calories: cal === "" ? null : Math.round(Number(cal)) };
      });
      const own = sizes.find((s) => s.id === p.id) || (family.length ? null : sizes[0]);
      if (sizes.length) {
        if (sizes.length === 1) throw new Error("Add at least two sizes, or remove them all");
        if (sizes.some((s) => !s.size || /[()]/.test(s.size))) throw new Error("Write a name for every size, without brackets");
        if (sizes.some((s) => s.price === "" || !(Number(s.price) >= 0))) throw new Error("Write a price for every size");
        if (new Set(sizes.map((s) => s.size.toLowerCase())).size !== sizes.length) throw new Error("A size is listed twice");
        if (!own) throw new Error(`To remove ${p.size_name}, open another size of this product and remove it there`);
      }
      const removed = family.filter((f) => f.id !== p.id && !sizes.some((s) => s.id === f.id));
      if (removed.length && !confirm(`Take ${removed.map((f) => f.size_name).join(", ")} off the menu? Old orders keep it.`)) throw new Error("Nothing was saved");
      const group = sizes.length ? p.size_group || crypto.randomUUID() : null;
      const base = { name: row.name, name_ar: row.name_ar }; // without a size
      const named = (s) => {
        const ar = family.find((f) => f.id === s.id && f.size_name === s.size)?.size_name_ar || Sizes.AR[s.size.toLowerCase()] || s.size;
        return { name: `${base.name} (${s.size})`, name_ar: base.name_ar ? `${base.name_ar} (${ar})` : null, price: Number(s.price),
          calories: s.calories, size_group: group, size_name: s.size, size_name_ar: ar };
      };
      const shared = { ...row }; // before this size's own name and price go in
      if (own) Object.assign(row, named(own));
      else if (family.length) Object.assign(row, { size_group: null, size_name: null, size_name_ar: null });

      row.image_url = await savePicture();
      let id = p.id;
      // a size taken off the menu first, so its name is free again
      for (const f of removed) await q(db.from("products").update({ is_active: false, size_group: null, size_name: null, size_name_ar: null }).eq("id", f.id));
      if (id) await q(db.from("products").update(row).eq("id", id)).catch((e) => { throw needs09(e); });
      else id = (await q(db.from("products").insert(row).select("id").single()).catch((e) => { throw needs09(e); })).id;

      const b = A.biz.id;
      await q(db.from("product_addons").delete().eq("product_id", id));
      if (addonIds.length) await q(db.from("product_addons").insert(addonIds.map((a) => ({ business_id: b, product_id: id, addon_id: a }))));
      await q(db.from("combo_items").delete().eq("combo_product_id", id));
      if (row.is_combo && comboRows.length) await q(db.from("combo_items").insert(comboRows.map((r) => ({ business_id: b, combo_product_id: id, ...r }))));
      await q(db.from("recipes").delete().eq("product_id", id));
      if (recRows.length) await q(db.from("recipes").insert(recRows.map((r) => ({ business_id: b, product_id: id, ...r }))));

      // the other sizes: same category, add-ons and picture; their own price, calories and recipe
      const changed = {};
      for (const k of ["category_id", "description", "is_active", "show_on_pos", "show_on_emenu", "image_url"]) {
        if (!p.id || (p[k] ?? null) !== (row[k] ?? null)) changed[k] = row[k];
      }
      for (const s of sizes.filter((x) => x !== own)) {
        let sid = s.id;
        if (sid) await q(db.from("products").update({ ...changed, ...named(s) }).eq("id", sid));
        else {
          sid = (await q(db.from("products").insert({ ...shared, image_url: row.image_url, ...named(s) }).select("id").single())).id;
          if (row.is_combo) await q(db.from("combo_items").insert(comboRows.map((r) => ({ business_id: b, combo_product_id: sid, ...r }))));
          if (recRows.length) await q(db.from("recipes").insert(recRows.map((r) => ({ business_id: b, product_id: sid, ...r }))));
        }
        await q(db.from("product_addons").delete().eq("product_id", sid));
        if (addonIds.length) await q(db.from("product_addons").insert(addonIds.map((a) => ({ business_id: b, product_id: sid, addon_id: a }))));
      }
      toast("Product saved"); VIEWS.menu();
    },
  });

  // ---------- size rows ----------
  const priceBox = $("f-price"), calBox = $("f-calories");
  $("f-sort_order").closest("label").after($("size-box")); // next to the price, not at the end of the form
  const drawSizes = () => {
    const on = !!$("size-rows").children.length;
    $("size-head").classList.toggle("hidden", !on);
    [priceBox, calBox].forEach((x) => x.closest("label").classList.toggle("hidden", on)); // each size has its own
    priceBox.required = !on;
  };
  const addSize = (s) => {
    $("size-rows").insertAdjacentHTML("beforeend", `<div class="rowline" data-id="${s.id || ""}">
      <input list="size-names" value="${esc(s.size_name || "")}" placeholder="Size" maxlength="20" aria-label="Size" />
      <input type="number" min="0" step="0.01" value="${s.price ?? ""}" placeholder="0.00" aria-label="Price" />
      <input type="number" min="0" step="1" value="${s.calories ?? ""}" placeholder="kcal" aria-label="Calories" />
      <button type="button" class="x" aria-label="Remove this size">×</button></div>`);
    const l = $("size-rows").lastElementChild;
    l.querySelector(".x").onclick = () => { l.remove(); drawSizes(); };
    drawSizes();
  };
  family.forEach(addSize);
  $("size-add").onclick = () => {
    const used = [...$("size-rows").querySelectorAll("input[list]")].map((i) => i.value.trim().toLowerCase());
    if (used.length) return addSize({ size_name: T(["Small", "Medium", "Large"].find((n) => !used.includes(n.toLowerCase()) && !used.includes(T(n).toLowerCase())) || "") });
    addSize({ id: p.id, size_name: T("Small"), price: priceBox.value, calories: calBox.value });
    addSize({ size_name: T("Large") });
  };

  savePicture = bindPictureField(p.image_url);
  const addCombo = rowsEditor("combo-rows", combo, (r) => `<div class="rowline two">
    <select><option value="">Choose product…</option>${others.map((o) => `<option value="${o.id}" ${o.id === r.item_product_id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>
    <input type="number" min="0.01" step="0.01" value="${r.qty ?? 1}" title="Quantity" />
    <button type="button" class="x">×</button></div>`);
  $("combo-add").onclick = () => addCombo();
  const addRec = rowsEditor("rec-rows", recipe, (r) => `<div class="rowline two">
    <select><option value="">Choose inventory item…</option>${itemOptions(r.inventory_item_id)}</select>
    <input type="number" min="0" step="0.001" value="${r.qty ?? 1}" title="Quantity per unit" />
    <button type="button" class="x">×</button></div>`);
  $("rec-add").onclick = () => addRec();
  $("f-is_combo").onchange = (e) => $("combo-box").classList.toggle("hidden", !e.target.checked);
}
