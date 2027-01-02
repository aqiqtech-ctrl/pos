// Aqiq Tech POS — admin.js (management portal)
// Owners and managers manage branches, staff, menu, inventory, suppliers,
// purchases and orders. Security is enforced by the database (RLS + functions).

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.POS_CONFIG;
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const A = {
  user: null, member: null, biz: null,
  branches: [], categories: [], products: [], addons: [], items: [], suppliers: [],
  view: "dashboard",
};

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: curDec(A.biz?.currency), maximumFractionDigits: curDec(A.biz?.currency) });
const qty = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const isOwner = () => A.member?.role === "owner";
// the accountant's panel: for an accountant always, for an owner or manager who chose "Accountant"
const isAcc = () => A.member?.role === "accountant" || (ROLE_VIEWS[A.member?.role] && store.get("pos_mode") === "accountant");
const ACC_VIEWS = ["money", "orders", "products", "usage", "purchases", "prices", "expenses", "salaries", "owed", "sessions"]; // admin-acc.js
// which portal sections each role sees (the database enforces the same rules)
const ROLE_VIEWS = {
  owner:      ["dashboard", "orders", "sessions", "menu", "inventory", "purchases", "branches", "staff", "receipt", "settings"],
  manager:    ["dashboard", "orders", "sessions", "menu", "inventory", "purchases", "branches", "staff", "receipt"],
  accountant: ["dashboard", "orders", "sessions", "inventory", "purchases"],
};
const canSee = (v) => (isAcc() ? ACC_VIEWS : ROLE_VIEWS[A.member?.role] || []).includes(v);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// Days and times are always the shop's time (RZ, from receipt.js), like the database, whatever the computer's clock says.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: RZ }); // YYYY-MM-DD
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const branchName = (id) => A.branches.find((b) => b.id === id)?.name || "—";
const errText = (e) => e?.message || e?.error_description || String(e);

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

let toastTimer;
function toast(msg, kind = "") {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}

// run an async action and show errors as a toast
async function run(fn) {
  try { await fn(); } catch (e) { console.error(e); toast(errText(e), "err"); }
}

function csvDownload(filename, rows) {
  const csv = rows.map((r, i) => r.map((v) => {
    const s = String((i ? v : T(v)) ?? "");
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(",")).join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }); // BOM so Excel shows Arabic
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function printHtml(title, html) {
  const w = window.open("", "_blank");
  if (!w) return toast("Allow pop-ups to print", "warn");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:Inter,Arial,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:12px}
    th,td{border:1px solid #ccc;padding:8px;text-align:left}th{background:#f4f4f4}.r{text-align:right}h1{margin:0 0 4px}</style>
    </head><body>${html}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
  if (Lang.cur !== "en") Lang.apply(w.document.body);
}

// ---------- modal form ----------
// fields: [{key,label,type:text|number|select|checkbox|textarea|date|email,options:[[v,label]],value,required,full,step,dir}]
let modalSubmit = null;
function openModal({ title, fields = [], html = "", onSave, saveLabel = "Save", wide = false, hideSave = false }) {
  $("modal-title").textContent = title;
  $("modal-box").classList.toggle("wide", wide);
  $("modal-error").textContent = "";
  $("modal-save").textContent = saveLabel;
  $("modal-save").classList.toggle("hidden", hideSave);
  $("modal-body").innerHTML = (fields.length ? `<div class="fgrid">${fields.map(fieldHtml).join("")}</div>` : "") + html;
  modalSubmit = onSave || null;
  $("modal").classList.remove("hidden");
  const first = $("modal-body").querySelector("input,select,textarea");
  if (first) first.focus();
}
function closeModal() { $("modal").classList.add("hidden"); $("modal-body").innerHTML = ""; modalSubmit = null; }

function fieldHtml(f) {
  const id = "f-" + f.key;
  const v = f.value ?? "";
  const cls = f.full ? "full" : "";
  const req = f.required ? "required" : "";
  if (f.type === "checkbox") {
    return `<label class="check ${cls}"><input type="checkbox" id="${id}" ${v ? "checked" : ""}/> ${esc(f.label)}</label>`;
  }
  if (f.type === "select") {
    return `<label class="${cls}">${esc(f.label)}<select id="${id}" ${req}>${f.options.map(([ov, ol]) =>
      `<option value="${esc(ov)}" ${String(ov) === String(v) ? "selected" : ""}>${esc(ol)}</option>`).join("")}</select></label>`;
  }
  if (f.type === "picture") return pictureFieldHtml(f);
  if (f.type === "textarea") {
    return `<label class="${cls}">${esc(f.label)}<textarea id="${id}" rows="3" ${req}>${esc(v)}</textarea></label>`;
  }
  return `<label class="${cls}">${esc(f.label)}<input id="${id}" type="${f.type || "text"}" value="${esc(v)}" ${req}
    ${f.step ? `step="${f.step}"` : ""} ${f.type === "number" ? 'min="0"' : ""} ${f.dir ? `dir="${f.dir}"` : ""} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}/></label>`;
}
function val(key) {
  const el = $("f-" + key);
  if (!el) return undefined;
  if (el.type === "checkbox") return el.checked;
  if (el.type === "number") return el.value === "" ? null : Number(el.value);
  const s = el.value.trim();
  return s === "" ? null : s;
}

$("modal-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!modalSubmit) return closeModal();
  const btn = $("modal-save");
  btn.disabled = true;
  $("modal-error").textContent = "";
  try {
    await modalSubmit();
    closeModal();
  } catch (err) {
    console.error(err);
    $("modal-error").textContent = errText(err);
  } finally {
    btn.disabled = false;
  }
};
document.addEventListener("click", (e) => {
  if (e.target.matches("[data-close]")) closeModal();
  if (e.target.id === "modal") closeModal();
});

// ---------- product picture: photo, icon or link ----------
function pictureFieldHtml(f) {
  return `<div class="full picf">
    <div class="picf-l">${esc(f.label)}</div>
    <div class="picf-top">
      <div id="pf-prev"></div>
      <div class="picf-btns">
        <div>
          <button type="button" class="btn" id="pf-upload">📷 Upload photo</button>
          <button type="button" class="btn ghost" id="pf-auto">Automatic icon</button>
        </div>
        <p class="muted small" id="pf-state"></p>
      </div>
      <input type="file" id="pf-file" accept="image/*" class="hidden" />
    </div>
    <input id="pf-search" placeholder="Search icons: burger, coffee, بطاطس…" autocomplete="off" />
    <div class="icon-grid" id="pf-icons"></div>
    <label>Or paste a photo link<input id="pf-link" type="url" placeholder="https://…" value="${esc(isIcon(f.value) ? "" : f.value || "")}" /></label>
  </div>`;
}
async function uploadPhoto(blob) {
  const path = `${A.biz.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await db.storage.from("product-images").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error(/bucket not found/i.test(errText(error))
    ? "Photo storage isn't set up yet. Run 06_images.sql in Supabase first." : "Photo not uploaded: " + errText(error));
  return db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}
// Returns save(): uploads a newly chosen photo and gives the value for products.image_url
function bindPictureField(value) {
  let current = value || null, blob = null, preview = null;
  const draw = () => {
    const p = { name: val("name"), name_ar: val("name_ar"), image_url: preview || current };
    $("pf-prev").innerHTML = pictureHtml(p, "pic-lg");
    $("pf-state").textContent = blob ? "New photo, uploaded when you save" : !current ? "Automatic icon, chosen from the product name"
      : isIcon(current) ? "Chosen icon" : "Photo";
    const chosen = !blob && isIcon(current) ? current.slice(5) : null;
    $("pf-icons").innerHTML = searchIcons($("pf-search").value).map((i) =>
      `<button type="button" data-ic="${i}" class="${i === chosen ? "on" : ""}">${i}</button>`).join("") || `<span class="muted small">No icon found</span>`;
    $("pf-icons").querySelectorAll("button").forEach((b) => (b.onclick = () => set("icon:" + b.dataset.ic)));
  };
  const set = (v, newBlob = null) => {
    if (preview) URL.revokeObjectURL(preview);
    current = v; blob = newBlob; preview = blob ? URL.createObjectURL(blob) : null;
    if (blob || !v || isIcon(v)) $("pf-link").value = "";
    draw();
  };
  $("pf-upload").onclick = () => $("pf-file").click();
  $("pf-file").onchange = (e) => run(async () => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) set(null, await shrinkPhoto(file));
  });
  $("pf-auto").onclick = () => set(null);
  $("pf-link").onchange = (e) => set(e.target.value.trim() || null);
  $("pf-search").oninput = draw;
  $("pf-search").onkeydown = (e) => { if (e.key === "Enter") e.preventDefault(); };
  ["name", "name_ar"].forEach((k) => $("f-" + k).addEventListener("input", draw));
  draw();

  return async () => {
    if (!blob) return current;
    current = await uploadPhoto(blob);
    blob = null; // if saving the product fails, trying again won't upload twice
    return current;
  };
}

// repeated rows inside a modal (recipes, combo items, purchase lines)
function rowsEditor(containerId, rows, makeRow) {
  const box = $(containerId);
  box.innerHTML = "";
  const add = (r) => {
    const div = document.createElement("div");
    div.innerHTML = makeRow(r || {});
    const line = div.firstElementChild;
    line.querySelector(".x").onclick = () => line.remove();
    box.appendChild(line);
  };
  rows.forEach(add);
  return add;
}
const itemOptions = (sel) => A.items.map((i) =>
  `<option value="${i.id}" ${i.id === sel ? "selected" : ""}>${esc(i.name)}${i.brand ? " · " + esc(i.brand) : ""} (${esc(i.unit)})</option>`).join("");

// =====================================================================
//  SIGN-IN / ACCESS
// =====================================================================
function gate(title, text) {
  $("shell").classList.add("hidden");
  $("gate").classList.remove("hidden");
  $("gate-title").textContent = title;
  $("gate-text").textContent = text || "";
}

// sign-in happens on the shared page (index.html)
$("btn-logout").onclick = async () => { await db.auth.signOut(); location.href = "index.html"; };
$("btn-cashier").onclick = () => store.set("pos_mode", "cashier");
$("gate-back").onclick = async (e) => { e.preventDefault(); await db.auth.signOut(); location.href = "index.html"; };

async function boot() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) { location.href = "index.html"; return; }
  A.user = user;

  const { data: mems, error } = await db.rpc("my_memberships");
  if (error) return gate("Something went wrong", errText(error));
  const shops = (mems || []).filter((x) => x.is_active && ROLE_VIEWS[x.role]);
  const m = Shop.pick(shops, user);
  if (!m) {
    const inactive = (mems || []).some((x) => !x.is_active);
    return gate("No access", inactive
      ? "Your account has been deactivated. Ask the owner to reactivate it."
      : "This portal is for owners, managers and accountants. Cashiers use the cashier screen.");
  }
  A.member = m;

  await run(async () => {
    A.biz = await q(db.from("businesses").select("*").eq("id", m.business_id).single());
    Profile.use(A.biz);
    await loadLookups();
  });
  $("gate").classList.add("hidden");
  $("shell").classList.remove("hidden");
  $("side-biz").textContent = A.biz?.name || "";
  for (const id of ["btn-switch-top", "btn-switch"]) { // by the store name (always in view), and under Sign out
    $(id).classList.toggle("hidden", shops.length < 2);
    $(id).onclick = () => Shop.switch(db, shops, user, m.business_id);
  }
  const main = A.branches?.find((b) => b.is_main);
  $("side-user").textContent = `${user.email} · ${m.role}` + (main?.store_no ? ` · Store ${main.store_no}` : "");
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("hidden", !canSee(a.dataset.view)));
  $("btn-cashier").classList.toggle("hidden", isAcc());
  A.shops = shops;
  $("btn-mode").classList.toggle("hidden", m.role === "accountant");
  $("btn-mode").textContent = isAcc() ? "Open management" : "Open accountant";
  $("btn-mode").onclick = () => { store.set("pos_mode", isAcc() ? "management" : "accountant"); location.hash = ""; location.reload(); };
  const start = location.hash.replace("#", "") || "dashboard";
  go(start);
}

async function loadLookups() {
  const b = A.biz.id;
  const [branches, cats, prods, addons, items, sups] = await Promise.all([
    q(db.from("branches").select("*").eq("business_id", b).order("is_main", { ascending: false }).order("name")),
    q(db.from("categories").select("*").eq("business_id", b).order("sort_order").order("name")),
    q(db.from("products").select("*").eq("business_id", b).order("sort_order").order("name")),
    q(db.from("addon_options").select("*").eq("business_id", b).order("name")),
    q(db.from("inventory_items").select("*").eq("business_id", b).order("name")),
    q(db.from("suppliers").select("*").eq("business_id", b).order("name")),
  ]);
  Object.assign(A, { branches, categories: cats, products: prods, addons, items, suppliers: sups });
}

// ---------- navigation ----------
const VIEWS = {};
function go(view) {
  if (!VIEWS[view] || !canSee(view)) view = isAcc() ? "money" : "dashboard";
  A.view = view;
  history.replaceState(null, "", "#" + view);
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === view));
  $("main").innerHTML = `<p class="muted">Loading…</p>`;
  run(() => VIEWS[view]());
}
document.querySelectorAll("#nav a").forEach((a) => (a.onclick = () => go(a.dataset.view)));

const branchSelect = (id, includeAll = true, selected = "") =>
  `<select id="${id}">${includeAll ? `<option value="">All branches</option>` : ""}${A.branches.map((b) =>
    `<option value="${b.id}" ${b.id === selected ? "selected" : ""}>${esc(b.name)}${b.is_active ? "" : " (inactive)"}</option>`).join("")}</select>`;

function rangeControls(prefix, preset = "today") {
  return `
    <select id="${prefix}-range">
      <option value="today" ${preset === "today" ? "selected" : ""}>Today</option>
      <option value="yesterday">Yesterday</option>
      <option value="7" ${preset === "7" ? "selected" : ""}>Last 7 days</option>
      <option value="30" ${preset === "30" ? "selected" : ""}>Last 30 days</option>
      <option value="month">This month</option>
      <option value="custom">Custom…</option>
    </select>
    <input type="date" id="${prefix}-from" class="hidden" />
    <input type="date" id="${prefix}-to" class="hidden" />`;
}
function readRange(prefix) {
  const r = $(prefix + "-range").value;
  const t = today();
  const custom = r === "custom";
  $(prefix + "-from").classList.toggle("hidden", !custom);
  $(prefix + "-to").classList.toggle("hidden", !custom);
  if (r === "today") return [t, t];
  if (r === "yesterday") { const y = addDays(t, -1); return [y, y]; }
  if (r === "7") return [addDays(t, -6), t];
  if (r === "30") return [addDays(t, -29), t];
  if (r === "month") return [t.slice(0, 8) + "01", t];
  if (!$(prefix + "-from").value) $(prefix + "-from").value = addDays(t, -6);
  if (!$(prefix + "-to").value) $(prefix + "-to").value = t;
  return [$(prefix + "-from").value, $(prefix + "-to").value];
}
// date range in the shop's time -> ISO timestamps for filtering created_at
const zoneOffset = (ms) => { // how far the shop's clock is ahead of UTC at that moment
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: RZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
};
const dayStartIso = (d) => { // twice, for the days when the clocks change
  const t = Date.parse(d + "T00:00:00Z");
  return new Date(t - zoneOffset(t - zoneOffset(t))).toISOString();
};
const dayEndIso = (d) => dayStartIso(addDays(d, 1));

function table(columns, rows, { onRow, empty = "Nothing here yet." } = {}) {
  if (!rows.length) return `<div class="tbl-wrap"><div class="empty">${esc(empty)}</div></div>`;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${columns.map((c) =>
    `<th class="${c.num ? "num" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) =>
    `<tr ${onRow ? `class="click" data-i="${i}"` : ""}>${columns.map((c) =>
      `<td class="${c.num ? "num" : ""}${c.act ? " act" : ""}">${c.html ? c.html(r) : esc(c.get ? c.get(r) : r[c.key])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function bindRows(container, rows, onRow) {
  container.querySelectorAll("tr.click").forEach((tr) => (tr.onclick = (e) => {
    if (e.target.closest("button,a,input,select")) return;
    onRow(rows[Number(tr.dataset.i)]);
  }));
}
const pill = (text, kind = "") => `<span class="pill ${kind}">${esc(text)}</span>`;
const ORDER_TYPES = { takeaway: "Takeaway", dine_in: "Dine-in", drive_thru: "Drive-thru", pickup: "Pick-up", delivery: "Delivery" };
const PAY = { cash: "Cash", card: "Card", mixed: "Cash + card", online: "Online", bank_transfer: "Bank transfer", credit: "On credit" };

// =====================================================================
//  DASHBOARD
// =====================================================================
VIEWS.dashboard = async () => {
  $("main").innerHTML = `
    <div class="page-head"><h1>Dashboard</h1></div>
    <div class="filters">${branchSelect("d-branch")}${rangeControls("d")}</div>
    <div id="d-body"><p class="muted">Loading…</p></div>`;
  const load = () => run(async () => {
    const [from, to] = readRange("d");
    const branch = $("d-branch").value || null;
    const [d, low] = await Promise.all([
      q(db.rpc("business_dashboard", { p_business_id: A.biz.id, p_from: from, p_to: to, p_branch_id: branch })),
      q((() => { let x = db.from("v_low_stock").select("*").eq("business_id", A.biz.id); if (branch) x = x.eq("branch_id", branch); return x; })()),
    ]);
    const cur = A.biz.currency;
    const avg = d.orders ? d.total / d.orders : 0;
    const bars = (list, labelFn, valFn, fmt) => {
      const max = Math.max(1, ...list.map(valFn));
      return list.length ? list.map((x) => `<div class="bar-row"><span>${esc(labelFn(x))}</span>
        <span class="bar"><i style="width:${(valFn(x) / max) * 100}%"></i></span><span class="r">${fmt(valFn(x))}</span></div>`).join("")
        : `<p class="muted">No sales in this period.</p>`;
    };
    const types = Object.entries(d.by_type || {}).map(([k, v]) => ({ k, ...v }));
    $("d-body").innerHTML = `
      <div class="kpis">
        <div class="kpi"><div class="l">Sales</div><div class="v">${withCur(money(d.total), cur)}</div><div class="s">incl. VAT</div></div>
        <div class="kpi"><div class="l">Orders</div><div class="v">${d.orders}</div><div class="s">${d.voided ? d.voided + " cancelled" : "none cancelled"}</div></div>
        <div class="kpi"><div class="l">Average order</div><div class="v">${withCur(money(avg), cur)}</div><div class="s">per order</div></div>
        <div class="kpi"><div class="l">VAT collected</div><div class="v">${money(d.vat)}</div><div class="s">net ${money(d.subtotal)}</div></div>
        <div class="kpi"><div class="l">Cash</div><div class="v">${money(d.cash)}</div><div class="s">card ${money(d.card)}</div></div>
        <div class="kpi"><div class="l">Purchases</div><div class="v">${money(d.purchases.total)}</div><div class="s">unpaid ${money(d.purchases.unpaid)}</div></div>
      </div>
      <div class="grid2">
        <div class="panel"><h3>Sales by day</h3>${bars(d.by_day, (x) => x.day, (x) => Number(x.total), money)}</div>
        <div class="panel"><h3>Orders by type</h3>${bars(types, (x) => ORDER_TYPES[x.k] || x.k, (x) => Number(x.n), (n) => n)}</div>
        <div class="panel"><h3>Best sellers</h3>${bars(d.top_items, (x) => x.name, (x) => Number(x.qty), qty)}</div>
        <div class="panel"><h3>Least ordered</h3>${bars(d.least_items, (x) => x.name, (x) => Number(x.qty), qty)}</div>
        ${!branch && A.branches.length > 1 ? `<div class="panel"><h3>Sales by branch</h3>${bars(d.by_branch, (x) => x.name, (x) => Number(x.total), money)}</div>` : ""}
        <div class="panel"><h3>Low stock ${low.length ? pill(low.length, "bad") : ""}</h3>${low.length
          ? low.map((r) => `<div class="bar-row"><span>${esc(r.name)}</span><span class="muted small">${esc(branchName(r.branch_id))}</span>
              <span class="r"><b style="color:var(--danger)">${qty(r.qty)}</b> ${esc(r.unit)}</span></div>`).join("")
          : `<p class="muted">Everything is above its alert level.</p>`}</div>
      </div>`;
  });
  ["d-branch", "d-range", "d-from", "d-to"].forEach((id) => ($(id).onchange = load));
  load();
};

// =====================================================================
//  ORDERS
// =====================================================================
VIEWS.orders = async () => {
  $("main").innerHTML = `
    <div class="page-head"><h1>Orders</h1>${["owner", "manager"].includes(A.member?.role) && !isAcc() ? `<button class="btn" id="o-pin">My refund PIN</button>` : ""}<button class="btn" id="o-export">Export Excel (CSV)</button></div>
    <div class="filters">${branchSelect("o-branch")}${rangeControls("o")}
      <select id="o-status"><option value="">All statuses</option><option value="paid">Completed</option><option value="changed">Changed</option><option value="void">Cancelled</option></select>
      <select id="o-type"><option value="">All types</option>${Object.entries(ORDER_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    </div>
    <div id="o-body"></div>`;
  let rows = [];
  const load = () => run(async () => {
    const [from, to] = readRange("o");
    let x = db.from("orders").select("*, customers(name, phone)").eq("business_id", A.biz.id)
      .gte("created_at", dayStartIso(from)).lt("created_at", dayEndIso(to)).order("created_at", { ascending: false }).limit(1000);
    if ($("o-branch").value) x = x.eq("branch_id", $("o-branch").value);
    if ($("o-status").value === "changed") x = x.eq("status", "paid").not("changed_at", "is", null);
    else if ($("o-status").value === "paid") x = x.eq("status", "paid").is("changed_at", null);
    else if ($("o-status").value) x = x.eq("status", $("o-status").value);
    if ($("o-type").value) x = x.eq("order_type", $("o-type").value);
    rows = await q(x);
    // why the changed ones were changed (a change is never older than its order)
    const why = {};
    if (rows.some((r) => r.changed_at)) {
      const changes = await q(db.from("order_changes").select("order_id, returned, added, reason").eq("business_id", A.biz.id)
        .gte("created_at", dayStartIso(from)).order("created_at", { ascending: false }).limit(1000));
      changes.reverse().forEach((c) => (why[c.order_id] ||= []).push(changeText(c)));
    }
    // declined cards. Before 15_card_declines.sql is run there are none
    let dq = db.from("card_declines").select("*").eq("business_id", A.biz.id)
      .gte("created_at", dayStartIso(from)).lt("created_at", dayEndIso(to)).order("created_at", { ascending: false }).limit(1000);
    if ($("o-branch").value) dq = dq.eq("branch_id", $("o-branch").value);
    const declines = (await dq).data || [], tries = {};
    declines.forEach((d) => { if (d.order_id) tries[d.order_id] = (tries[d.order_id] || 0) + 1; });
    const unpaid = declines.filter((d) => !d.order_id);
    // full refunds. Before 16_refunds.sql is run there are none
    const refunds = {};
    ((await db.from("refunds").select("*").eq("business_id", A.biz.id).neq("status", "failed")
      .gte("created_at", dayStartIso(from)).limit(1000)).data || []).forEach((x) => (refunds[x.order_id] = x));
    rows.forEach((r) => (r.refund = refunds[r.id]));
    rows.forEach((r) => (r.why = [r.refund ? `Refund: ${r.refund.reason}` : "", tries[r.id] ? `Card declined${tries[r.id] > 1 ? ` ${tries[r.id]} times` : ""}, then paid` : "", ...(why[r.id] || [])].filter(Boolean).join(" / ")));
    const total = rows.filter((r) => r.status === "paid").reduce((s, r) => s + Number(r.total), 0);
    $("o-body").innerHTML = `<p class="muted small">${rows.length} orders · paid total ${withCur(money(total), A.biz.currency)}</p>` + table([
      { label: "#", get: (r) => r.order_no },
      { label: "Time", get: (r) => new Date(r.created_at).toLocaleString(Lang.locale(), { timeZone: RZ }) },
      { label: "Branch", get: (r) => branchName(r.branch_id) },
      { label: "Type", get: (r) => ORDER_TYPES[r.order_type] || r.order_type },
      { label: "Customer", get: (r) => r.customers ? (r.customers.name || r.customers.phone) : "" },
      { label: "Payment", get: (r) => PAY[r.payment_method] || r.payment_method },
      { label: "Status", html: (r) => orderPill(r) + (r.why ? `<div class="muted small">${esc(r.why)}</div>` : "") },
      { label: "Total", num: true, get: (r) => money(r.total) },
    ], rows, { onRow: true, empty: "No orders in this period." }) + (unpaid.length ? `<div class="sub-h">Declined cards, not paid</div>
      <p class="muted small">The card was not charged and there is no order, so these are not in the sales.</p>` + table([
      { label: "Time", get: (d) => new Date(d.created_at).toLocaleString(Lang.locale(), { timeZone: RZ }) },
      { label: "Branch", get: (d) => branchName(d.branch_id) },
      { label: "Items", get: (d) => d.items.map((x) => `${qty(x.qty)} × ${x.name}`).join(", ") },
      { label: "Status", html: () => pill("Declined", "bad") },
      { label: "Amount", num: true, get: (d) => money(d.amount) },
    ], unpaid, {}) : "");
    bindRows($("o-body"), rows, orderDetail);
  });
  ["o-branch", "o-range", "o-from", "o-to", "o-status", "o-type"].forEach((id) => ($(id).onchange = load));
  if ($("o-pin")) $("o-pin").onclick = () => openModal({
    title: "My refund PIN",
    html: `<p>Type this PIN on the cashier's device to approve a refund. Don't share it: every refund it approves is recorded under your name.</p>
      <p class="muted small">Once a manager sets a PIN, this shop gives money back only by full refund with a PIN. A new PIN replaces your old one.</p>
      <div class="fgrid"><label>New PIN, 6 digits<input id="pin-1" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" required /></label>
      <label>Again<input id="pin-2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" required /></label></div>`,
    saveLabel: "Save PIN",
    onSave: async () => {
      const [a, b] = ["pin-1", "pin-2"].map((id) => $(id).value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      if (!/^\d{6}$/.test(a)) throw new Error("The PIN must be 6 digits");
      if (a !== b) throw new Error("The two PINs are not the same");
      const { error } = await db.rpc("set_manager_pin", { p_business_id: A.biz.id, p_pin: a });
      if (error) throw /could not find the function|schema cache/i.test(errText(error)) ? new Error("Run 16_refunds.sql in Supabase first.") : error;
      toast("Refund PIN saved");
    },
  });
  $("o-export").onclick = () => csvDownload(`orders-${today()}.csv`, [
    ["Order no", "Date", "Branch", "Type", "Customer", "Phone", "Payment", "Status", "What changed", "Subtotal", "VAT", "Total", "Cash", "Card"],
    ...rows.map((r) => [r.order_no, new Date(r.created_at).toLocaleString(Lang.locale(), { timeZone: RZ }), branchName(r.branch_id), ORDER_TYPES[r.order_type] || r.order_type,
      r.customers?.name || "", r.customers?.phone || "", r.payment_method, orderStatus(r)[0], r.why, r.subtotal, r.vat_amount, r.total, r.cash_amount, r.card_amount]),
  ]);
  load();
};

// Completed, Changed or Cancelled. "open" is an online order that isn't paid yet.
const orderStatus = (o) => (o.refund && o.refund.status !== "done" ? ["Refund not finished", "warn"] : o.refund ? ["Refunded", "bad"] : o.status === "void" ? ["Cancelled", "bad"] : o.status === "open" ? ["Not paid yet", ""]
  : o.changed_at ? ["Changed", "warn"] : ["Completed", "ok"]);
const orderPill = (o) => pill(...orderStatus(o));
const changeText = (c) => [
  c.returned.length ? "Removed " + c.returned.map((x) => `${qty(x.qty)} × ${x.name}`).join(", ") + (c.reason ? ` (${c.reason})` : "") : "",
  c.added.length ? "Added " + c.added.map((x) => `${qty(x.qty)} × ${x.name}`).join(", ") : "",
].filter(Boolean).join("; ");

async function orderDetail(o) {
  const lines = await q(db.from("order_lines").select("*, order_line_addons(name, price)").eq("order_id", o.id));
  const changes = o.changed_at ? await q(db.from("order_changes").select("*").eq("order_id", o.id).order("created_at")) : [];
  const declines = (await db.from("card_declines").select("amount, created_at").eq("order_id", o.id).order("created_at")).data || [];
  const refund = o.refund;
  const staff = changes.length || refund ? await q(db.from("business_members").select("user_id, full_name, email").eq("business_id", A.biz.id)) : [];
  const who = (id) => { const m = staff.find((x) => x.user_id === id); return m?.full_name || m?.email || "Former staff"; };
  const signed = (n) => (n > 0 ? "+" : "−") + money(Math.abs(n));
  const changesHtml = changes.map((c) => `<div class="panel" style="margin-top:8px">
      <div class="muted small">${new Date(c.created_at).toLocaleString(Lang.locale(), { timeZone: RZ })} · ${esc(who(c.created_by))}</div>
      ${c.returned.map((x) => `<div>− Removed ${qty(x.qty)} × ${esc(x.name)} (${money(x.amount)})</div>`).join("")}
      ${c.added.map((x) => `<div>＋ Added ${qty(x.qty)} × ${esc(x.name)} (${money(x.amount)})</div>`).join("")}
      ${c.reason ? `<div>Reason: <b>${esc(c.reason)}</b> · ${c.was_made ? "already made, counted as waste" : "not made, back to stock"}</div>` : ""}
      <div>Total ${money(c.old_total)} → <b>${money(c.new_total)}</b>${Number(c.cash_change) ? ` · cash ${signed(Number(c.cash_change))}` : ""}${Number(c.card_change) ? ` · card ${signed(Number(c.card_change))}` : ""}</div></div>`).join("");
  const html = `
    <p class="muted">${esc(branchName(o.branch_id))} · ${esc(T(ORDER_TYPES[o.order_type] || o.order_type))} · ${new Date(o.created_at).toLocaleString(Lang.locale(), { timeZone: RZ })}</p>
    <table class="detail-lines">${lines.map((l) => `<tr><td>${qty(l.qty)} × ${esc(l.name)}
      ${l.order_line_addons.length ? `<div class="muted small">+ ${l.order_line_addons.map((a) => esc(a.name)).join(", ")}</div>` : ""}
      ${l.note ? `<div class="muted small">“${esc(l.note)}”</div>` : ""}</td><td class="r">${money(l.line_total)}</td></tr>`).join("")}
      <tr><td>Subtotal</td><td class="r">${money(o.subtotal)}</td></tr>
      <tr><td>VAT ${Number(o.vat_rate)}% ${o.vat_mode === "inclusive" ? "(included)" : ""}</td><td class="r">${money(o.vat_amount)}</td></tr>
      <tr><td><b>Total</b></td><td class="r"><b>${withCur(money(o.total), A.biz.currency)}</b></td></tr>
      <tr><td>Paid by ${esc(PAY[o.payment_method] || o.payment_method)}</td><td class="r">cash ${money(o.cash_amount)} · card ${money(o.card_amount)}</td></tr>
    </table>
    <p>${orderPill(o)} ${o.status === "void" && o.voided_at ? new Date(o.voided_at).toLocaleString(Lang.locale(), { timeZone: RZ }) : ""}</p>
    ${o.status === "paid" && lines.length ? `<button type="button" class="btn" id="o-print">Print receipt · طباعة الفاتورة</button>` : ""}
    ${refund ? `<div class="sub-h">${refund.status === "done" ? "Full refund" : "Refund not finished"}</div><div class="panel">
      <div>${new Date(refund.created_at).toLocaleString(Lang.locale(), { timeZone: RZ })} · cash ${money(refund.cash_amount)} · card ${money(refund.card_amount)}</div>
      <div>Reason: <b>${esc(refund.reason)}</b> · ${refund.was_made ? "already made, counted as waste" : "not made, back to stock"}</div>
      <div>Cashier: <b>${esc(who(refund.requested_by))}</b>, acknowledged the refund policy</div>
      <div>Approved with the PIN of <b>${esc(who(refund.approved_by))}</b></div>
      ${refund.checked_by ? `<div>Checked in NearPay by <b>${esc(who(refund.checked_by))}</b></div>` : ""}
      ${refund.status !== "done" ? `<p class="small">Look for it in the NearPay dashboard, payment ID <span style="overflow-wrap:anywhere">${esc(refund.payment_id || "")}</span>. Then settle it on the cashier's device: Orders, this order.</p>` : ""}</div>` : ""}
    ${declines.length ? `<div class="sub-h">Declined cards before it was paid</div>${declines.map((d) =>
      `<div>${new Date(d.created_at).toLocaleString(Lang.locale(), { timeZone: RZ })} · ${money(d.amount)} not charged</div>`).join("")}` : ""}
    ${changes.length ? `<div class="sub-h">Changes to this order</div>${changesHtml}` : ""}`;
  openModal({
    title: `Order #${o.order_no}`, html,
    saveLabel: "Cancel order", hideSave: isAcc() || o.status !== "paid" || !!refund,
    onSave: async () => {
      if (!confirm(`Cancel order #${o.order_no}? Stock will be returned.`)) throw new Error("Nothing was changed");
      await q(db.rpc("void_order", { p_order_id: o.id }));
      toast("Order cancelled");
      go("orders");
    },
  });
  if ($("o-print")) $("o-print").onclick = () => run(async () => {
    const team = await q(db.from("business_members").select("user_id, full_name, email").eq("business_id", A.biz.id));
    const c = team.find((x) => x.user_id === o.created_by);
    // printing hides everything outside #receipt, so it must sit directly in <body>
    if (!$("receipt")) document.body.insertAdjacentHTML("beforeend", `<div id="receipt" class="rcpt"></div>`);
    await printReceipt(receiptHtml({
      biz: { ...A.biz, vat_enabled: o.vat_enabled, vat_rate: o.vat_rate, vat_mode: o.vat_mode },
      branch: A.branches.find((b) => b.id === o.branch_id), cashier: c?.full_name || c?.email || "",
      order: { ...o, customer: o.customers?.name || o.customers?.phone },
      lines: lines.map((l) => ({ name: l.name, name_ar: l.name_ar, qty: Number(l.qty), unit: Number(l.unit_price), addons: l.order_line_addons.map((a) => a.name), note: l.note })),
    }), receiptSettings(A.biz).paper);
  });
}

// =====================================================================
//  CASHIER SESSIONS
// =====================================================================
const needs07 = (e) => /could not find the function|schema cache/i.test(errText(e)) ? new Error("Run 07_receipt_sessions.sql in Supabase first.") : e;

VIEWS.sessions = async () => {
  $("main").innerHTML = `
    <div class="page-head"><h1>Cashier sessions</h1><button class="btn" id="ss-export">Export Excel (CSV)</button></div>
    <div class="filters">${branchSelect("ss-branch")}${rangeControls("ss")}</div>
    <div id="ss-body"></div>`;
  let rows = [];
  const when = (d) => new Date(d).toLocaleString(Lang.locale(), { timeZone: RZ, dateStyle: "medium", timeStyle: "short" });
  const diff = (r) => r.difference == null ? "" : Number(r.difference) === 0 ? pill("Exact", "ok")
    : pill(`${Number(r.difference) > 0 ? "+" : "−"}${money(Math.abs(r.difference))} ${Number(r.difference) > 0 ? "over" : "short"}`, Number(r.difference) > 0 ? "warn" : "bad");
  const load = () => run(async () => {
    const [from, to] = readRange("ss");
    try { rows = await q(db.rpc("shift_report", { p_business_id: A.biz.id, p_from: from, p_to: to, p_branch_id: $("ss-branch").value || null })); }
    catch (e) { throw needs07(e); }
    $("ss-body").innerHTML = table([
      { label: "Cashier", html: (r) => `${esc(r.cashier)}<div class="muted small">${esc(branchName(r.branch_id))}</div>` },
      { label: "Started", get: (r) => when(r.opened_at) },
      { label: "Ended", html: (r) => r.closed_at ? esc(when(r.closed_at)) : pill("Open now", "acc") },
      { label: "Orders", num: true, get: (r) => r.orders },
      { label: "Card", num: true, get: (r) => money(r.card_sales) },
      { label: "Cash", num: true, get: (r) => money(r.cash_sales) },
      { label: "Start cash", num: true, get: (r) => money(r.opening_cash) },
      { label: "Expected", num: true, get: (r) => money(r.expected_cash) },
      { label: "Counted", num: true, get: (r) => r.closing_cash == null ? "—" : money(r.closing_cash) },
      { label: "Difference", num: true, html: diff },
      { label: "Notes", get: (r) => r.notes || "" },
    ], rows, { empty: "No sessions in this period." }) + `<p class="muted small">Expected = start cash + cash sales. Cashiers see none of these figures.</p>`;
  });
  ["ss-branch", "ss-range", "ss-from", "ss-to"].forEach((id) => ($(id).onchange = load));
  $("ss-export").onclick = () => csvDownload(`sessions-${today()}.csv`, [
    ["Cashier", "Branch", "Started", "Ended", "Orders", "Card sales", "Cash sales", "Start cash", "Expected cash", "Counted cash", "Difference", "Notes"],
    ...rows.map((r) => [r.cashier, branchName(r.branch_id), when(r.opened_at), r.closed_at ? when(r.closed_at) : "Open", r.orders, r.card_sales, r.cash_sales,
      r.opening_cash, r.expected_cash, r.closing_cash ?? "", r.difference ?? "", r.notes || ""]),
  ]);
  load();
};

// =====================================================================
//  RECEIPT DESIGN
// =====================================================================
VIEWS.receipt = async () => {
  await loadLookups();
  A.biz = await q(db.from("businesses").select("*").eq("id", A.biz.id).single());
  const t = receiptSettings(A.biz);
  let logo = t.logo_url, logoBlob = null, logoPreview = null;
  const branch = A.branches.find((b) => b.is_main) || A.branches[0] || {};
  const missing = [!A.biz.vat_number && "VAT number (Business settings)", !branch.address && "address (Branches)", !branch.phone && "phone (Branches)"].filter(Boolean);

  $("main").innerHTML = `<div class="page-head"><h1>Receipt design</h1><button class="btn" id="r-test">Print a test</button></div>
    <div class="rdesign">
      <form id="r-form" class="panel">
        <div class="sub-h">Top of the receipt</div>
        <div class="fgrid">
          ${fieldHtml({ key: "header", label: "Show", type: "select", value: t.header, options: [["name", "Name"], ["logo", "Logo"], ["both", "Logo and name"]] })}
          ${fieldHtml({ key: "logo_size", label: "Logo size", type: "select", value: t.logo_size, options: [["small", "Small"], ["medium", "Medium"], ["large", "Large"]] })}
          <div class="full r-logo"><button type="button" class="btn" id="r-upload">Upload logo</button>
            <button type="button" class="btn ghost" id="r-nologo">Remove logo</button>
            <input type="file" id="r-file" accept="image/*" class="hidden" />
            <span class="muted small">Receipt printers print black only, so a dark logo on white looks best.</span></div>
          ${fieldHtml({ key: "legal_name", label: "Registered business name, if different (used in the ZATCA QR)", value: t.legal_name, full: true })}
          ${fieldHtml({ key: "show_branch", label: "Branch name", type: "checkbox", value: t.show_branch })}
          ${fieldHtml({ key: "show_address", label: "Address", type: "checkbox", value: t.show_address })}
          ${fieldHtml({ key: "show_phone", label: "Phone number", type: "checkbox", value: t.show_phone })}
        </div>
        <div class="sub-h">Order</div>
        <div class="fgrid">
          ${fieldHtml({ key: "vat_view", label: "Item prices", type: "select", value: t.vat_view, full: true, options: [["included", "Including VAT"], ["excluded", "Before VAT"]] })}
          ${fieldHtml({ key: "show_cashier", label: "Cashier name", type: "checkbox", value: t.show_cashier })}
          ${fieldHtml({ key: "show_order_type", label: "Order type", type: "checkbox", value: t.show_order_type })}
          ${fieldHtml({ key: "show_customer", label: "Customer name or phone", type: "checkbox", value: t.show_customer })}
        </div>
        <p class="muted small">Date, time, VAT amount and total are always printed. The ZATCA QR code prints when VAT is on and your VAT number is saved.</p>
        <div class="sub-h">Bottom and paper</div>
        <div class="fgrid">
          ${fieldHtml({ key: "footer", label: "Message at the bottom", type: "textarea", value: t.footer, full: true })}
          ${fieldHtml({ key: "text_size", label: "Text size", type: "select", value: t.text_size, options: [["normal", "Normal"], ["large", "Large"]] })}
          ${fieldHtml({ key: "paper", label: "Paper width", type: "select", value: t.paper, options: [["80", "80 mm"], ["58", "58 mm"]] })}
          ${fieldHtml({ key: "auto_print", label: "Print automatically after payment (the cashier can untick it for each customer)", type: "checkbox", value: t.auto_print, full: true })}
        </div>
        <p class="error" id="r-error"></p>
        <button class="btn primary" type="submit" id="r-save">Save receipt</button>
      </form>
      <div class="r-side"><div class="rcpt" id="r-preview"></div>
        <p class="muted small">Sample order. ${missing.length ? "Not filled in yet: " + esc(missing.join(", ")) + "." : ""}</p></div>
    </div>
    <div id="receipt" class="rcpt"></div>`;
  // printing hides everything outside #receipt, so it must sit directly in <body>
  document.querySelectorAll("body > #receipt").forEach((x) => x.remove());
  document.body.appendChild($("receipt"));

  const read = () => ({
    header: val("header"), logo_size: val("logo_size"), logo_url: logo, legal_name: val("legal_name") || "",
    show_branch: val("show_branch"), show_address: val("show_address"), show_phone: val("show_phone"),
    vat_view: val("vat_view"), show_cashier: val("show_cashier"), show_order_type: val("show_order_type"), show_customer: val("show_customer"),
    footer: val("footer") || "", text_size: val("text_size"), paper: val("paper"), auto_print: val("auto_print"),
  });
  const sample = () => {
    const b = A.biz, sum = 48, rate = b.vat_enabled ? Number(b.vat_rate) / 100 : 0;
    const sub = b.vat_mode === "inclusive" ? Math.round(sum / (1 + rate) * 100) / 100 : sum;
    const vat = Math.round((b.vat_mode === "inclusive" ? sum - sub : sum * rate) * 100) / 100;
    return receiptHtml({
      biz: { ...b, receipt: { ...read(), logo_url: logoPreview || logo } }, branch, cashier: A.member.full_name || "Cashier",
      order: { order_no: 27, created_at: new Date(), order_type: "takeaway", subtotal: sub, vat_amount: vat, total: sub + vat, cash_amount: sub + vat, card_amount: 0, customer: "Customer" },
      lines: [{ name: "Beef Burger", name_ar: "برجر لحم", qty: 2, unit: 22, addons: ["Onion"], note: "" }, { name: "Cola", name_ar: "كولا", qty: 1, unit: 4, addons: [], note: "" }],
    });
  };
  const draw = () => { $("r-preview").innerHTML = sample(); };
  const setLogo = (url, blob = null) => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    logo = url; logoBlob = blob; logoPreview = blob ? URL.createObjectURL(blob) : null;
    if (blob && val("header") === "name") $("f-header").value = "both";
    draw();
  };
  $("r-form").oninput = draw;
  $("r-form").onchange = draw;
  $("r-upload").onclick = () => $("r-file").click();
  $("r-file").onchange = (e) => run(async () => {
    const f = e.target.files[0]; e.target.value = "";
    if (f) setLogo(null, await shrinkPhoto(f));
  });
  $("r-nologo").onclick = () => { $("f-header").value = "name"; setLogo(null); };
  $("r-test").onclick = () => printReceipt(sample(), val("paper"));
  $("r-form").onsubmit = async (e) => {
    e.preventDefault();
    $("r-error").textContent = "";
    $("r-save").disabled = true;
    try {
      if (logoBlob) { const url = await uploadPhoto(logoBlob); setLogo(url); }
      if (val("header") !== "name" && !logo) throw new Error("Upload a logo first, or choose “Name”.");
      const receipt = read();
      await q(db.rpc("save_receipt_template", { p_business_id: A.biz.id, p_receipt: receipt }));
      A.biz.receipt = receipt;
      toast("Receipt saved. Cashiers get it when they refresh the page.");
    } catch (err) { $("r-error").textContent = errText(needs07(err)); }
    finally { $("r-save").disabled = false; }
  };
  draw();
};

// The Menu page is in admin-menu.js

// =====================================================================
//  INVENTORY
// =====================================================================
VIEWS.inventory = async () => {
  await loadLookups();
  const mainBranch = A.branches.find((b) => b.is_main)?.id || A.branches[0]?.id || "";
  $("main").innerHTML = `
    <div class="page-head"><h1>Inventory</h1>
      <button class="btn" id="i-reorder">Reorder suggestions</button>
      <button class="btn" id="i-export">Export</button>
      <button class="btn primary" id="i-add">+ Inventory item</button></div>
    <div class="filters">Branch ${branchSelect("i-branch", false, mainBranch)}
      <select id="i-show"><option value="">All items</option><option value="low">Low stock only</option></select>
      <input id="i-search" placeholder="Search…" /></div>
    <div id="i-body"></div>`;
  let rows = [];
  const load = () => run(async () => {
    const branch = $("i-branch").value;
    const stock = await q(db.from("branch_stock").select("inventory_item_id, qty").eq("branch_id", branch));
    const byItem = Object.fromEntries(stock.map((s) => [s.inventory_item_id, Number(s.qty)]));
    const s = $("i-search").value.trim().toLowerCase();
    rows = A.items.map((i) => ({ ...i, stock: byItem[i.id] ?? 0 }))
      .map((i) => ({ ...i, low: Number(i.low_stock_threshold) > 0 && i.stock <= Number(i.low_stock_threshold) }))
      .filter((i) => (!s || i.name.toLowerCase().includes(s) || (i.brand || "").toLowerCase().includes(s)) && ($("i-show").value !== "low" || i.low));
    $("i-body").innerHTML = table([
      { label: "Item", html: (r) => `${esc(r.name)}${r.name_ar ? ` <span class="muted small" dir="rtl">${esc(r.name_ar)}</span>` : ""}` },
      { label: "Brand", get: (r) => r.brand || "" },
      { label: "In stock", num: true, html: (r) => `<b style="${r.low ? "color:var(--danger)" : ""}">${qty(r.stock)}</b> ${esc(r.unit)}` },
      { label: "Alert at", num: true, get: (r) => Number(r.low_stock_threshold) ? qty(r.low_stock_threshold) : "—" },
      { label: "Status", html: (r) => !r.is_active ? pill("Inactive") : r.low ? pill("Low", "bad") : pill("OK", "ok") },
      { label: "", act: true, html: (r) => `<button class="btn" data-adj="${r.id}">Adjust</button> <button class="btn ghost" data-his="${r.id}">History</button>` },
    ], rows, { onRow: true, empty: "No inventory items yet. Add things like burger buns, fries or cheese." });
    bindRows($("i-body"), rows, itemForm);
    $("i-body").querySelectorAll("[data-adj]").forEach((b) => (b.onclick = () => adjustForm(rows.find((r) => r.id === b.dataset.adj), branch, load)));
    $("i-body").querySelectorAll("[data-his]").forEach((b) => (b.onclick = () => run(() => itemHistory(rows.find((r) => r.id === b.dataset.his), branch))));
  });
  ["i-branch", "i-show"].forEach((id) => ($(id).onchange = load));
  $("i-search").oninput = load;
  $("i-add").onclick = () => itemForm();
  $("i-reorder").onclick = () => run(() => reorderModal($("i-branch").value));
  $("i-export").onclick = () => csvDownload(`inventory-${branchName($("i-branch").value)}-${today()}.csv`, [
    ["Item", "Arabic", "Brand", "Unit", "In stock", "Alert at"],
    ...rows.map((r) => [r.name, r.name_ar || "", r.brand || "", r.unit, r.stock, r.low_stock_threshold]),
  ]);
  load();
};

function itemForm(i = {}) {
  openModal({
    title: i.id ? `Edit ${i.name}` : "New inventory item",
    fields: [
      { key: "name", label: "Name", value: i.name, required: true, placeholder: "French fries" },
      { key: "name_ar", label: "Arabic name", value: i.name_ar, dir: "rtl" },
      { key: "brand", label: "Brand", value: i.brand, placeholder: "Americana, Sunbulah…" },
      { key: "unit", label: "Unit", value: i.unit || "pcs", required: true, placeholder: "pcs, kg, box, slice" },
      { key: "low_stock_threshold", label: "Alert the cashier at or below", type: "number", step: "0.001", value: i.low_stock_threshold ?? 0 },
      { key: "is_active", label: "Active", type: "checkbox", value: i.id ? i.is_active : true },
    ],
    onSave: async () => {
      const row = { business_id: A.biz.id, name: val("name"), name_ar: val("name_ar"), brand: val("brand"), unit: val("unit"),
        low_stock_threshold: val("low_stock_threshold") ?? 0, is_active: val("is_active") };
      if (i.id) await q(db.from("inventory_items").update(row).eq("id", i.id));
      else await q(db.from("inventory_items").insert(row));
      toast("Item saved"); VIEWS.inventory();
    },
  });
}

function adjustForm(item, branch, reload) {
  openModal({
    title: `Adjust ${item.name}`,
    html: `<p class="muted">${esc(branchName(branch))} · now ${qty(item.stock)} ${esc(item.unit)}</p>`,
    fields: [
      { key: "mode", label: "What happened", type: "select", value: "count", options: [
        ["count", "Stock count — set the exact amount"], ["add", "Add stock"], ["waste", "Waste / spoiled"], ["remove", "Remove (other)"]] },
      { key: "amount", label: `Quantity (${item.unit})`, type: "number", step: "0.001", required: true },
    ],
    saveLabel: "Apply",
    onSave: async () => {
      const mode = val("mode"), amt = val("amount");
      if (amt == null) throw new Error("Enter a quantity");
      const change = mode === "count" ? amt - item.stock : mode === "add" ? amt : -amt;
      if (!change) return;
      await q(db.rpc("adjust_stock", { p_branch_id: branch, p_item_id: item.id, p_qty_change: change, p_reason: mode === "waste" ? "waste" : "adjustment" }));
      toast("Stock updated"); reload();
    },
  });
}

async function itemHistory(item, branch) {
  const mv = await q(db.from("stock_movements").select("*").eq("inventory_item_id", item.id).eq("branch_id", branch)
    .order("created_at", { ascending: false }).limit(100));
  const R = { purchase: "Purchase", sale: "Sale", adjustment: "Adjustment", waste: "Waste", void: "Void (returned)" };
  openModal({
    title: `${item.name} — history`, wide: true, hideSave: true,
    html: `<p class="muted">${esc(branchName(branch))} · last 100 movements</p>` + table([
      { label: "When", get: (r) => new Date(r.created_at).toLocaleString(Lang.locale(), { timeZone: RZ }) },
      { label: "Reason", get: (r) => R[r.reason] || r.reason },
      { label: "Change", num: true, html: (r) => `<b style="color:${r.qty_change < 0 ? "var(--danger)" : "var(--ok)"}">${r.qty_change > 0 ? "+" : ""}${qty(r.qty_change)}</b> ${esc(item.unit)}` },
    ], mv, { empty: "No movements yet." }),
  });
}

async function reorderModal(branch) {
  const rows = (await q(db.rpc("reorder_suggestions", { p_branch_id: branch, p_days_to_cover: 2, p_lookback_days: 14 })));
  openModal({
    title: "Reorder suggestions", wide: true, saveLabel: "Print purchase order",
    html: `<p class="muted small">Based on the last 14 days of sales at ${esc(branchName(branch))}, enough for the next 2 days. Change the quantities, then print.</p>
      <label>Supplier <select id="ro-sup"><option value="">— choose —</option>${A.suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
      ${table([
        { label: "Item", html: (r) => `${esc(r.name)}${r.brand ? ` <span class="muted small">· ${esc(r.brand)}</span>` : ""}` },
        { label: "On hand", num: true, get: (r) => `${qty(r.on_hand)} ${r.unit}` },
        { label: "Uses / day", num: true, get: (r) => qty(r.avg_daily_use) },
        { label: "Order", num: true, html: (r) => `<input type="number" min="0" step="1" class="ro-q" data-id="${r.inventory_item_id}" value="${Number(r.suggested_qty)}" style="width:90px;text-align:right" />` },
      ], rows, { empty: "No inventory items yet." })}`,
    onSave: async () => {
      const sup = A.suppliers.find((s) => s.id === $("ro-sup").value);
      const lines = [...document.querySelectorAll(".ro-q")].map((inp) => ({ r: rows.find((x) => x.inventory_item_id === inp.dataset.id), q: Number(inp.value) }))
        .filter((x) => x.q > 0);
      if (!lines.length) throw new Error("All quantities are 0");
      printHtml("Purchase order", `<h1>Purchase order</h1>
        <div>${esc(A.biz.name)} — ${esc(branchName(branch))}</div>
        <div>Date: ${today()}${sup ? ` · Supplier: <b>${esc(sup.name)}</b>${sup.phone ? " · " + esc(sup.phone) : ""}` : ""}</div>
        <table><tr><th>Item</th><th>Brand</th><th class="r">Quantity</th><th>Unit</th></tr>
        ${lines.map((x) => `<tr><td>${esc(x.r.name)}</td><td>${esc(x.r.brand || "")}</td><td class="r">${x.q}</td><td>${esc(x.r.unit)}</td></tr>`).join("")}</table>`);
    },
  });
}

// =====================================================================
//  SUPPLIERS & PURCHASES
// =====================================================================
let purTab = "purchases";
VIEWS.purchases = async () => {
  await loadLookups();
  $("main").innerHTML = `
    <div class="page-head"><h1>Suppliers &amp; purchases</h1><button class="btn" id="p-export">Export</button><button class="btn primary" id="p-add"></button></div>
    <div class="tabs"><button data-t="purchases">Purchases</button><button data-t="suppliers">Suppliers</button></div>
    <div class="filters" id="p-filters"></div>
    <div id="p-body"></div>`;
  document.querySelectorAll(".tabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.t === purTab);
    b.onclick = () => { purTab = b.dataset.t; VIEWS.purchases(); };
  });

  if (purTab === "suppliers") {
    $("p-add").textContent = "+ Supplier";
    $("p-add").onclick = () => supplierForm();
    $("p-export").onclick = () => csvDownload(`suppliers-${today()}.csv`, [["Name", "Phone", "VAT no", "Notes"],
      ...A.suppliers.map((s) => [s.name, s.phone || "", s.vat_number || "", s.notes || ""])]);
    const owed = await q(db.from("purchases").select("supplier_id, total, paid_amount").eq("business_id", A.biz.id));
    const due = {};
    owed.forEach((p) => { if (p.supplier_id) due[p.supplier_id] = (due[p.supplier_id] || 0) + Math.max(0, p.total - p.paid_amount); });
    $("p-body").innerHTML = table([
      { label: "Supplier", get: (r) => r.name }, { label: "Phone", get: (r) => r.phone || "" },
      { label: "VAT no", get: (r) => r.vat_number || "" },
      { label: "We owe", num: true, html: (r) => due[r.id] ? `<b style="color:var(--danger)">${money(due[r.id])}</b>` : "—" },
      { label: "Status", html: (r) => r.is_active ? pill("Active", "ok") : pill("Inactive") },
    ], A.suppliers, { onRow: true, empty: "No suppliers yet." });
    bindRows($("p-body"), A.suppliers, supplierForm);
    return;
  }

  $("p-add").textContent = "+ Record purchase";
  $("p-add").onclick = () => purchaseForm();
  $("p-filters").innerHTML = `${branchSelect("p-branch")}${rangeControls("p", "30")}
    <select id="p-sup"><option value="">All suppliers</option>${A.suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
    <select id="p-status"><option value="">Any payment</option><option value="paid">Paid</option><option value="partial">Partly paid</option><option value="unpaid">Unpaid</option></select>`;
  let rows = [];
  const load = () => run(async () => {
    const [from, to] = readRange("p");
    let x = db.from("purchases").select("*, suppliers(name)").eq("business_id", A.biz.id)
      .gte("purchase_date", from).lte("purchase_date", to).order("purchase_date", { ascending: false }).order("created_at", { ascending: false });
    if ($("p-branch").value) x = x.eq("branch_id", $("p-branch").value);
    if ($("p-sup").value) x = x.eq("supplier_id", $("p-sup").value);
    if ($("p-status").value) x = x.eq("payment_status", $("p-status").value);
    rows = await q(x);
    const tot = rows.reduce((s, r) => s + Number(r.total), 0), paid = rows.reduce((s, r) => s + Number(r.paid_amount), 0);
    $("p-body").innerHTML = `<p class="muted small">${rows.length} purchases · total ${money(tot)} · paid ${money(paid)} · remaining ${withCur(money(tot - paid), A.biz.currency)}</p>` + table([
      { label: "Date", get: (r) => r.purchase_date }, { label: "Supplier", get: (r) => r.suppliers?.name || "—" },
      { label: "Branch", get: (r) => branchName(r.branch_id) }, { label: "Invoice", get: (r) => r.invoice_no || "" },
      { label: "Paid by", get: (r) => PAY[r.payment_method] || r.payment_method },
      { label: "Payment", html: (r) => r.payment_status === "paid" ? pill("Paid", "ok") : r.payment_status === "partial" ? pill("Partly paid", "warn") : pill("Unpaid", "bad") },
      { label: "Paid", num: true, get: (r) => money(r.paid_amount) },
      { label: "Total", num: true, get: (r) => money(r.total) },
    ], rows, { onRow: true, empty: "No purchases in this period." });
    bindRows($("p-body"), rows, (r) => run(() => purchaseDetail(r)));
  });
  ["p-branch", "p-range", "p-from", "p-to", "p-sup", "p-status"].forEach((id) => ($(id).onchange = load));
  $("p-export").onclick = () => csvDownload(`purchases-${today()}.csv`, [
    ["Date", "Supplier", "Branch", "Invoice", "Payment method", "Status", "Total", "Paid", "Remaining", "Notes"],
    ...rows.map((r) => [r.purchase_date, r.suppliers?.name || "", branchName(r.branch_id), r.invoice_no || "", r.payment_method, r.payment_status,
      r.total, r.paid_amount, (r.total - r.paid_amount).toFixed(2), r.notes || ""]),
  ]);
  load();
};

function supplierForm(s = {}) {
  openModal({
    title: s.id ? `Edit ${s.name}` : "New supplier",
    fields: [
      { key: "name", label: "Name", value: s.name, required: true },
      { key: "phone", label: "Phone", value: s.phone },
      { key: "vat_number", label: "VAT number", value: s.vat_number },
      { key: "is_active", label: "Active", type: "checkbox", value: s.id ? s.is_active : true },
      { key: "notes", label: "Notes", type: "textarea", value: s.notes, full: true },
    ],
    onSave: async () => {
      const row = { business_id: A.biz.id, name: val("name"), phone: val("phone"), vat_number: val("vat_number"), notes: val("notes"), is_active: val("is_active") };
      if (s.id) await q(db.from("suppliers").update(row).eq("id", s.id));
      else await q(db.from("suppliers").insert(row));
      toast("Supplier saved"); VIEWS.purchases();
    },
  });
}

function purchaseForm() {
  if (!A.items.length) return toast("Add inventory items first (Inventory page)", "warn");
  const methods = [["cash", "Cash"], ["bank_transfer", "Bank transfer"], ["card", "Card"], ["credit", "On credit (pay later)"], ["mixed", "Mixed"]];
  openModal({
    title: "Record purchase", wide: true,
    fields: [
      { key: "branch", label: "Branch (stock goes here)", type: "select", value: A.branches.find((b) => b.is_main)?.id,
        options: A.branches.filter((b) => b.is_active).map((b) => [b.id, b.name]) },
      { key: "supplier", label: "Supplier", type: "select", value: "", options: [["", "— none —"], ...A.suppliers.filter((s) => s.is_active).map((s) => [s.id, s.name])] },
      { key: "date", label: "Date", type: "date", value: today(), required: true },
      { key: "invoice", label: "Supplier invoice no.", value: "" },
    ],
    html: `
      <div class="sub-h">Items</div>
      <div class="rowline muted small" style="margin-bottom:2px"><span>Item</span><span>Quantity</span><span>Unit cost</span><span></span></div>
      <div class="rows" id="pl-rows"></div>
      <button type="button" class="btn ghost" id="pl-add">+ Item</button>
      <p><b>Total: ${curSign(A.biz.currency)} <span id="pl-total">0.00</span></b></p>
      <div class="fgrid">
        <label>How was it paid <select id="pl-method">${methods.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
        <label>Amount paid now <input type="number" id="pl-paid" min="0" step="0.01" placeholder="full amount" /></label>
        <label class="full">Notes <input id="pl-notes" /></label>
      </div>`,
    onSave: async () => {
      const lines = [...document.querySelectorAll("#pl-rows .rowline")].map((l) => {
        const [sel, q1, c1] = l.querySelectorAll("select,input");
        return { inventory_item_id: sel.value, qty: Number(q1.value), unit_cost: Number(c1.value || 0) };
      }).filter((x) => x.inventory_item_id && x.qty > 0);
      if (!lines.length) throw new Error("Add at least one item with a quantity");
      const total = lines.reduce((s, x) => s + x.qty * x.unit_cost, 0);
      const method = $("pl-method").value;
      const paidRaw = $("pl-paid").value;
      const paid = paidRaw === "" ? (method === "credit" ? 0 : total) : Number(paidRaw);
      await q(db.rpc("record_purchase", {
        p_branch_id: val("branch"), p_supplier_id: val("supplier"), p_lines: lines, p_paid_amount: paid,
        p_payment_method: method, p_invoice_no: val("invoice"), p_purchase_date: val("date"), p_notes: $("pl-notes").value.trim() || null,
      }));
      toast("Purchase recorded — stock updated"); VIEWS.purchases();
    },
  });
  const recalc = () => {
    const t = [...document.querySelectorAll("#pl-rows .rowline")].reduce((s, l) => {
      const [, q1, c1] = l.querySelectorAll("select,input");
      return s + Number(q1.value || 0) * Number(c1.value || 0);
    }, 0);
    $("pl-total").textContent = money(t);
  };
  const add = rowsEditor("pl-rows", [{}], () => `<div class="rowline">
    <select><option value="">Choose item…</option>${itemOptions()}</select>
    <input type="number" min="0" step="0.001" placeholder="Qty" />
    <input type="number" min="0" step="0.01" placeholder="Cost" />
    <button type="button" class="x">×</button></div>`);
  $("pl-add").onclick = () => add();
  $("pl-rows").oninput = recalc;
}

async function purchaseDetail(p) {
  const lines = await q(db.from("purchase_lines").select("*, inventory_items(name, brand, unit)").eq("purchase_id", p.id));
  openModal({
    title: `Purchase ${p.invoice_no ? "#" + p.invoice_no : ""} — ${p.suppliers?.name || "no supplier"}`, wide: true,
    html: `<p class="muted">${p.purchase_date} · ${esc(branchName(p.branch_id))}</p>` + table([
      { label: "Item", get: (r) => `${r.inventory_items?.name || ""}${r.inventory_items?.brand ? " · " + r.inventory_items.brand : ""}` },
      { label: "Qty", num: true, get: (r) => `${qty(r.qty)} ${r.inventory_items?.unit || ""}` },
      { label: "Unit cost", num: true, get: (r) => money(r.unit_cost) },
      { label: "Total", num: true, get: (r) => money(r.line_total) },
    ], lines) + `<p><b>Total ${withCur(money(p.total), A.biz.currency)}</b> · remaining ${money(p.total - p.paid_amount)}</p>`,
    fields: [
      { key: "paid", label: "Amount paid so far", type: "number", step: "0.01", value: p.paid_amount },
      { key: "method", label: "Payment method", type: "select", value: p.payment_method,
        options: [["cash", "Cash"], ["bank_transfer", "Bank transfer"], ["card", "Card"], ["credit", "On credit"], ["mixed", "Mixed"]] },
    ],
    saveLabel: "Update payment",
    onSave: async () => {
      await q(db.rpc("update_purchase_payment", { p_purchase_id: p.id, p_paid_amount: val("paid") ?? 0, p_payment_method: val("method") }));
      toast("Payment updated"); VIEWS[A.view === "owed" ? "owed" : "purchases"]();
    },
  });
}

// =====================================================================
//  BRANCHES
// =====================================================================
VIEWS.branches = async () => {
  await loadLookups();
  $("main").innerHTML = `<div class="page-head"><h1>Branches</h1>${isOwner() ? `<button class="btn primary" id="b-add">+ Branch</button>` : ""}</div><div id="b-body"></div>`;
  $("b-body").innerHTML = table([
    { label: "Branch", html: (r) => `${esc(r.name)} ${r.is_main ? pill("Main", "acc") : ""}${r.name_ar ? `<div class="muted small" dir="rtl">${esc(r.name_ar)}</div>` : ""}` },
    { label: "Store ID", html: (r) => (r.store_no ? `<b>${r.store_no}</b>` : "") },
    { label: "Phone", get: (r) => r.phone || "" }, { label: "WhatsApp", get: (r) => r.whatsapp || "" },
    { label: "Address", get: (r) => r.address || "" },
    { label: "Status", html: (r) => r.is_active ? pill("Active", "ok") : pill("Inactive", "bad") },
  ], A.branches, { onRow: isOwner() });
  if (isOwner()) {
    bindRows($("b-body"), A.branches, branchForm);
    $("b-add").onclick = () => branchForm();
  }
};

function branchForm(b = {}) {
  openModal({
    title: b.id ? `Edit ${b.name}` : "New branch",
    fields: [
      { key: "name", label: "Branch name", value: b.name, required: true },
      { key: "name_ar", label: "Arabic name", value: b.name_ar, dir: "rtl" },
      { key: "phone", label: "Phone", value: b.phone },
      { key: "whatsapp", label: "WhatsApp", value: b.whatsapp },
      { key: "address", label: "Address", value: b.address, full: true },
      { key: "is_active", label: b.is_main ? "Active (main branch is always active)" : "Active — cashiers can start sessions here", type: "checkbox", value: b.id ? b.is_active : true },
    ],
    onSave: async () => {
      const row = { business_id: A.biz.id, name: val("name"), name_ar: val("name_ar"), phone: val("phone"), whatsapp: val("whatsapp"),
        address: val("address"), is_active: b.is_main ? true : val("is_active") };
      if (b.id) await q(db.from("branches").update(row).eq("id", b.id));
      else await q(db.from("branches").insert(row));
      toast("Branch saved"); VIEWS.branches();
    },
  });
}

// =====================================================================
//  STAFF
// =====================================================================
VIEWS.staff = async () => {
  await loadLookups();
  const [members, invites] = await Promise.all([
    q(db.from("business_members").select("*").eq("business_id", A.biz.id).order("created_at")),
    q(db.from("staff_invites").select("*").eq("business_id", A.biz.id).order("created_at")),
  ]);
  const roleLabel = { owner: "Owner", manager: "Manager", supervisor: "Supervisor", accountant: "Accountant", cashier: "Cashier" };
  $("main").innerHTML = `
    <div class="page-head"><h1>Staff</h1><button class="btn primary" id="s-add">+ Add staff by email</button></div>
    <p class="muted small">Add a cashier or manager by their email. If they already have an account they get access right away;
      otherwise they get access as soon as they sign up on the cashier page with that email.</p>
    <div id="s-body"></div>
    <h3 style="margin-top:24px">Waiting for sign-up</h3>
    <div id="s-inv"></div>`;
  const canEdit = (m) => m.role !== "owner" && (isOwner() || m.role === "cashier");
  $("s-body").innerHTML = table([
    { label: "Name", get: (r) => r.full_name || "—" }, { label: "Email", get: (r) => r.email || "" },
    { label: "Role", html: (r) => r.role === "owner" ? pill("Owner", "acc") : esc(roleLabel[r.role]) },
    { label: "Branch", get: (r) => r.branch_id ? branchName(r.branch_id) : "All branches" },
    { label: "Status", html: (r) => r.is_active ? pill("Active", "ok") : pill("Deactivated", "bad") },
    { label: "", act: true, html: (r) => canEdit(r)
      ? `<button class="btn" data-tog="${r.user_id}">${r.is_active ? "Deactivate" : "Activate"}</button> <button class="btn ghost" data-ed="${r.user_id}">Edit</button>` : "" },
  ], members);
  $("s-inv").innerHTML = table([
    { label: "Email", get: (r) => r.email }, { label: "Name", get: (r) => r.full_name || "" },
    { label: "Role", get: (r) => roleLabel[r.role] }, { label: "Branch", get: (r) => r.branch_id ? branchName(r.branch_id) : "All branches" },
    { label: "Added", get: (r) => new Date(r.created_at).toLocaleDateString(Lang.locale(), { timeZone: RZ }) },
    { label: "", act: true, html: (r) => `<button class="btn ghost" data-rm="${r.id}">Remove</button>` },
  ], invites, { empty: "No pending invitations." });

  $("s-add").onclick = () => staffForm();
  $("s-body").querySelectorAll("[data-tog]").forEach((b) => (b.onclick = () => run(async () => {
    const m = members.find((x) => x.user_id === b.dataset.tog);
    if (m.is_active && !confirm(`Deactivate ${m.email}? They will not be able to sign in to sell.`)) return;
    await q(db.rpc("update_staff", { p_business_id: A.biz.id, p_user_id: m.user_id, p_role: m.role, p_branch_id: m.branch_id, p_is_active: !m.is_active, p_full_name: null }));
    toast(m.is_active ? "Deactivated" : "Activated"); VIEWS.staff();
  })));
  $("s-body").querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => staffForm(members.find((x) => x.user_id === b.dataset.ed))));
  $("s-inv").querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => run(async () => {
    await q(db.rpc("remove_invite", { p_invite_id: b.dataset.rm })); toast("Invitation removed"); VIEWS.staff();
  })));
};

function staffForm(m = null) {
  const roles = isOwner() ? [["cashier", "Cashier — sells only"], ["manager", "Manager — portal + selling"], ["accountant", "Accountant — money and reports only"]] : [["cashier", "Cashier — sells only"]];
  const branches = [["", "All branches"], ...A.branches.filter((b) => b.is_active).map((b) => [b.id, b.name])];
  openModal({
    title: m ? `Edit ${m.email}` : "Add staff",
    fields: [
      ...(m ? [] : [{ key: "email", label: "Email", type: "email", required: true, full: true }]),
      { key: "full_name", label: "Name", value: m?.full_name },
      { key: "role", label: "Role", type: "select", value: m?.role || "cashier", options: roles },
      { key: "branch", label: "Can work at", type: "select", value: m?.branch_id || "", options: branches, full: true },
      ...(m ? [{ key: "active", label: "Active", type: "checkbox", value: m.is_active }] : []),
      ...(m?.role === "manager" && isOwner() && "can_payroll" in m ? [{ key: "payroll", label: "This manager can see salaries and staff documents", type: "checkbox", value: m.can_payroll, full: true }] : []),
    ],
    onSave: async () => {
      if (m) {
        await q(db.rpc("update_staff", { p_business_id: A.biz.id, p_user_id: m.user_id, p_role: val("role"),
          p_branch_id: val("branch"), p_is_active: val("active"), p_full_name: val("full_name") }));
        if (val("payroll") !== undefined && val("role") === "manager" && val("payroll") !== m.can_payroll)
          await q(db.rpc("set_payroll_access", { p_business_id: A.biz.id, p_user_id: m.user_id, p_on: val("payroll") }));
        toast("Saved");
      } else {
        const res = await q(db.rpc("add_staff", { p_business_id: A.biz.id, p_email: val("email"), p_role: val("role"),
          p_branch_id: val("branch"), p_full_name: val("full_name") }));
        toast(res === "added" ? "Added — they can sign in now" : "Invited — they get access when they sign up with this email");
      }
      VIEWS.staff();
    },
  });
}

// =====================================================================
//  BUSINESS SETTINGS (owner)
// =====================================================================
VIEWS.settings = async () => {
  const b = A.biz = await q(db.from("businesses").select("*").eq("id", A.biz.id).single());
  const profile = "language" in b; // 13_business_profile.sql has been run
  $("main").innerHTML = `<div class="page-head"><h1>Business settings</h1></div>
    <div class="panel" style="max-width:720px">
      <form id="set-form" class="fgrid">
        ${[
          { key: "name", label: "Business name", value: b.name, required: true },
          { key: "name_ar", label: "Arabic name", value: b.name_ar, dir: "rtl" },
          { key: "business_type", label: "Business type", type: "select", value: b.business_type, options: [
            ["restaurant", "Restaurant"], ["coffee_shop", "Coffee shop"], ["drive_thru", "Drive-through window"], ["dine_in", "Dine-in"], ["convenience_store", "Convenience store"], ["other", "Other"]] },
          { key: "language", label: "Language", type: "select", value: b.language || "en", options: Profile.languages },
          { key: "currency", label: "Currency", type: "select", value: b.currency, options: Profile.currencies(b.currency) },
          { key: "time_zone", label: "Time zone", type: "select", value: b.time_zone || "Asia/Riyadh", options: Profile.zones(b.time_zone), full: true },
          { key: "vat_enabled", label: "Do you charge VAT or tax?", type: "checkbox", value: b.vat_enabled, full: true },
          { key: "vat_rate", label: "VAT rate %", type: "number", step: "0.01", value: b.vat_rate },
          { key: "vat_mode", label: "Menu prices are", type: "select", value: b.vat_mode, options: [["inclusive", "VAT included"], ["exclusive", "VAT added on top"]] },
          { key: "vat_number", label: "VAT registration no. (on receipts)", value: b.vat_number },
        ].filter((f) => profile || !["language", "time_zone"].includes(f.key)).map(fieldHtml).join("")}
        ${profile ? `<p class="muted small full">Staff can also choose their own language on the sign-in page.</p>` : `<p class="muted small full">Run 13_business_profile.sql in Supabase first.</p>`}
        <p class="muted small full">VAT changes apply to new orders only. Past orders keep the VAT they were sold with.</p>
        <p class="muted small full">Changing the currency changes only its sign. It does not convert your prices or past orders.</p>
        <div class="full"><button class="btn primary" type="submit">Save settings</button></div>
      </form>
    </div>`;
  $("set-form").onsubmit = (e) => { e.preventDefault(); run(async () => {
    await q(db.from("businesses").update({
      name: val("name"), name_ar: val("name_ar"), business_type: val("business_type"), currency: val("currency"),
      ...(profile ? { language: val("language"), time_zone: val("time_zone") } : {}),
      vat_enabled: val("vat_enabled"), vat_rate: val("vat_rate") ?? 0, vat_mode: val("vat_mode"), vat_number: val("vat_number"),
    }).eq("id", A.biz.id));
    if (profile && val("language") !== (b.language || "en")) try { localStorage.removeItem("pos_lang_pick"); } catch {} // a new shop language shows here too
    toast("Settings saved");
    A.biz = await q(db.from("businesses").select("*").eq("id", A.biz.id).single());
    location.reload(); // the whole portal in the new language, currency and time
  }); };
};

boot();
