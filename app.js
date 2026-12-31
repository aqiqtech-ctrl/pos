// Aqiq Tech POS — app.js (cashier screen)
// Plain JS + Supabase. Prices, VAT and stock are calculated in the database
// (create_order); the totals shown here are a preview only.

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.POS_CONFIG;
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ORDER_TYPES = {
  takeaway:   "Takeaway",
  dine_in:    "Dine-in",
  drive_thru: "Drive-thru",
};

const S = {
  user: null,
  member: null,        // { business_id, role, full_name }
  biz: null,
  branches: [],
  branch: null,
  shift: null,
  categories: [],
  products: [],
  addons: {},          // product_id -> [{id,name,name_ar,price}]
  cat: "all",
  search: "",
  cart: [],            // {key, product, qty, addons:[...], note}
  orderType: "takeaway",
  lowStockIds: new Set(),
  lastReceipt: null,
};

// ---------- tiny helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => Number(n || 0).toFixed(curDec(S.biz?.currency));
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function show(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $(view).classList.remove("hidden");
}
function openModal(id) { $(id).classList.remove("hidden"); }
function closeModal(id) { $(id).classList.add("hidden"); }
document.addEventListener("click", (e) => {
  if (e.target.id === "m-close" && !S.shift) return location.reload(); // session has ended
  if (e.target.matches("[data-close]")) e.target.closest(".modal").classList.add("hidden");
  if (e.target.classList.contains("modal")) e.target.classList.add("hidden");
});

let toastTimer;
function toast(msg, kind = "") {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}
function errText(e) { return e?.message || e?.error_description || String(e); }

// =====================================================================
//  AUTH
// =====================================================================
// "Sign in as" only chooses which screen opens; the database decides what each role may do.
const MODES = {
  cashier:    { roles: ["owner", "manager", "supervisor", "cashier"], label: "the cashier screen" },
  management: { roles: ["owner", "manager"], label: "Management" },
  accountant: { roles: ["owner", "manager", "accountant"], label: "the Accountant view" },
};
const ROLE_LABEL = { owner: "Owner", manager: "Manager", accountant: "Accountant", supervisor: "Supervisor", cashier: "Cashier" };
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
let mode = MODES[store.get("pos_mode")] ? store.get("pos_mode") : "cashier";
function renderMode() {
  $("mode-seg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
}
$("mode-seg").querySelectorAll("button").forEach((b) => (b.onclick = () => {
  mode = b.dataset.mode; store.set("pos_mode", mode); renderMode();
}));
renderMode();

// The Store ID is required, except for someone who doesn't know it yet (a new owner, or staff on the
// first day): email and password are still checked, and the shop is chosen after signing in.
function askStore(on) {
  $("store-box").classList.toggle("hidden", !on);
  $("auth-store").required = on;
  $("no-store").textContent = on ? "I don't know my Store ID · لا أعرف رقم المتجر" : "Sign in with a Store ID · الدخول برقم المتجر";
}
$("no-store").onclick = (e) => { e.preventDefault(); $("auth-error").textContent = ""; askStore(!$("auth-store").required); };

let signUpMode = false;
$("auth-toggle").onclick = (e) => {
  e.preventDefault();
  signUpMode = !signUpMode;
  $("mode-box").classList.toggle("hidden", signUpMode); // a new account is always the owner
  askStore(!signUpMode);
  $("no-store-box").classList.toggle("hidden", signUpMode);
  $("auth-title").textContent = signUpMode ? "Create account" : "Sign in";
  $("auth-submit").textContent = signUpMode ? "Create account" : "Sign in";
  $("auth-toggle").textContent = signUpMode ? "Already have an account? Sign in" : "First time here? Create an account";
  $("auth-error").textContent = "";
};

// ---------- the eye in the password box, and Caps Lock ----------
const EYE = (off) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${off ? '<path d="M3 3l18 18"/>' : ""}</svg>`;
function showPassword(on) {
  const box = $("auth-password"), eye = $("pw-eye"), at = box.selectionStart;
  box.type = on ? "text" : "password";
  eye.innerHTML = EYE(on);
  eye.setAttribute("aria-pressed", on);
  for (const a of ["aria-label", "title"]) eye.setAttribute(a, on ? "Hide password" : "Show password");
  if (document.activeElement === box) try { box.setSelectionRange(at, at); } catch {}
}
$("pw-eye").onpointerdown = (e) => e.preventDefault(); // the keyboard stays open on a phone
$("pw-eye").onclick = () => showPassword($("auth-password").type === "password");
showPassword(false);
// browsers tell us about Caps Lock only when a key or the mouse is used
const caps = (e) => {
  if (!e.getModifierState || $("view-auth").classList.contains("hidden")) return;
  const on = e.getModifierState("CapsLock");
  $("caps").classList.toggle("hidden", !on);
  $("auth-password").classList.toggle("caps-on", on);
};
["keydown", "keyup", "mousedown"].forEach((k) => document.addEventListener(k, caps));

// Store ID: says which store to open. The database lists only the stores this person may open.
let typedShop = null;
$("auth-store").value = store.get("pos_store_no") || "";
async function openStore() {
  typedShop = null;
  if (!$("auth-store").required) return;
  const no = $("auth-store").value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
  store.set("pos_store_no", no);
  const { data, error } = await db.rpc("my_stores");
  const found = (data || []).find((s) => String(s.store_no) === no);
  if (found) {
    typedShop = found.business_id;
    Shop.save(found.business_id);
    store.set("pos_branch", found.branch_id);
    return;
  }
  await db.auth.signOut();
  throw new Error(!error ? `This account has no access to store ${no}. Check the number, or ask your manager.`
    : /could not find the function|schema cache/i.test(errText(error)) ? "Store IDs aren't set up yet. Run 11_store_ids.sql in Supabase first." : errText(error));
}

$("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  $("auth-error").textContent = "";
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  showPassword(false); // never left on the screen for the next person
  const btn = $("auth-submit");
  btn.disabled = true;
  try {
    if (signUpMode) {
      const { data, error } = await db.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        $("auth-error").textContent = "Check your email to confirm the account, then sign in.";
        return;
      }
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await openStore();
    }
    await boot();
  } catch (err) {
    $("auth-error").textContent = errText(err);
  } finally {
    btn.disabled = false;
  }
};

document.querySelectorAll(".js-logout").forEach((b) => (b.onclick = async (e) => {
  e.preventDefault();
  if (S.cart.length && !confirm("Clear the current order and sign out?")) return;
  if (S.shift && !isBoss()) { // cashiers count the drawer before they leave
    clearOrder();
    toast("End your session before signing out.", "warn");
    return openEndSession();
  }
  await db.auth.signOut();
  location.href = "index.html";
}));

// =====================================================================
//  BOOT: who am I, which business, which shift
// =====================================================================
async function boot() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return show("view-auth");
  S.user = user;

  // memberships include deactivated ones, so we can tell the user instead of showing "set up a business"
  const { data: members, error } = await db.rpc("my_memberships");
  if (error) return toast(errText(error), "err");
  if (!members.length) { // staff not added yet, or a new owner: let them say which
    document.querySelectorAll(".js-email").forEach((b) => (b.textContent = user.email));
    return show("view-nolink");
  }
  const mine = members.filter((m) => m.is_active);
  if (!mine.length) return show("view-blocked");
  // someone who works in several shops: an open session decides, then the shop they chose last
  const shops = mine.filter((m) => MODES[mode].roles.includes(m.role));
  const { data: open } = mode === "cashier"
    ? await db.from("shifts").select("*").eq("cashier_id", user.id).is("closed_at", null).order("opened_at", { ascending: false })
    : { data: [] };
  const session = (open || []).find((s) => shops.some((m) => m.business_id === s.business_id));
  const active = (session && shops.find((m) => m.business_id === session.business_id))
    || (typedShop && mine.find((m) => m.business_id === typedShop)) || Shop.pick(shops) || mine[0];
  if (session && typedShop && typedShop !== session.business_id) toast(`Your session at ${active.business_name} is still open. End it before you open another store.`, "warn");
  S.member = active;

  // send the user to the screen they chose, if their role allows it
  if (!MODES[mode].roles.includes(active.role)) {
    const fallback = Object.keys(MODES).find((k) => MODES[k].roles.includes(active.role));
    $("auth-error").textContent = `Your account is ${ROLE_LABEL[active.role]}, so it can't open ${MODES[mode].label}.` +
      (fallback ? ` Choose “${fallback[0].toUpperCase() + fallback.slice(1)}” and sign in again.` : "");
    await db.auth.signOut();
    return show("view-auth");
  }
  if (mode !== "cashier") { location.href = "admin.html"; return; }
  document.querySelectorAll(".js-admin").forEach((a) => {
    a.classList.toggle("hidden", !["owner", "manager"].includes(active.role));
    a.onclick = () => store.set("pos_mode", "management");
  });

  const [{ data: biz }, { data: branches }] = await Promise.all([
    db.from("businesses").select("*").eq("id", S.member.business_id).single(),
    db.from("branches").select("*").eq("business_id", S.member.business_id).eq("is_active", true).order("is_main", { ascending: false }),
  ]);
  S.biz = biz;
  Profile.use(biz);
  document.querySelectorAll(".js-cur").forEach((x) => (x.textContent = curSign(biz.currency)));
  // a cashier assigned to one branch only sees that branch
  S.branches = (branches || []).filter((b) => !active.branch_id || b.id === active.branch_id);

  // resume an open shift if there is one
  if (session) {
    S.shift = session;
    S.branch = S.branches.find((b) => b.id === S.shift.branch_id);
    return startPos();
  }

  $("shift-biz").textContent = S.biz.name;
  $("shift-biz").classList.toggle("hidden", shops.length > 1);
  $("shift-shop-box").classList.toggle("hidden", shops.length < 2);
  $("shift-shop").innerHTML = Shop.options(shops, active.business_id);
  $("shift-shop").onchange = (e) => { Shop.save(e.target.value); location.reload(); };
  $("shift-branch").innerHTML = S.branches.map((b) =>
    `<option value="${b.id}" ${b.id === store.get("pos_branch") ? "selected" : ""}>${esc(b.name)}${b.store_no ? ` · ${b.store_no}` : ""}</option>`).join("");
  show("view-shift");
}

// ---------- signed in, but no shop ----------
$("nolink-check").onclick = async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  $("nolink-error").textContent = "";
  try {
    await boot();
    if (!$("view-nolink").classList.contains("hidden")) $("nolink-error").textContent = "Not added yet. Check that the email in Staff is spelled exactly like the one above.";
  } finally { btn.disabled = false; }
};
$("nolink-new").onclick = (e) => { e.preventDefault(); drawSetup(); show("view-setup"); };
$("setup-back").onclick = (e) => { e.preventDefault(); show("view-nolink"); };

// ---------- create business ----------
const optionsHtml = (list, on) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === on ? "selected" : ""}>${esc(l)}</option>`).join("");
// language, currency and time zone; names are shown in the chosen language
function drawSetup() {
  if ($("s-branch").value === "Main branch") $("s-branch").value = T("Main branch");
  const cur = $("s-currency").value, zone = $("s-zone").value;
  const choose = [["", T("Choose…")]];
  $("s-lang").innerHTML = optionsHtml(Profile.languages, Lang.cur);
  $("s-currency").innerHTML = optionsHtml([...choose, ...Profile.currencies()], cur);
  $("s-zone").innerHTML = optionsHtml([...choose, ...Profile.zones()], zone);
}
$("s-lang").onchange = (e) => {
  const old = T("Main branch");
  Lang.set(e.target.value);
  if ($("s-branch").value === old) $("s-branch").value = T("Main branch");
  drawSetup();
};
$("s-currency").onchange = (e) => { $("s-zone").value = Profile.zoneOf(e.target.value) || ""; };
$("s-vat").onchange = () => {
  const on = $("s-vat").checked;
  document.querySelectorAll(".js-vat").forEach((x) => x.classList.toggle("hidden", !on));
  $("s-vat-rate").required = on;
};
$("setup-form").onsubmit = async (e) => {
  e.preventDefault();
  $("setup-error").textContent = "";
  if ($("setup-submit").disabled) return;
  $("setup-submit").disabled = true; // one press, one business
  try {
    const { data: bizId, error } = await db.rpc("create_business", {
      p_name: $("s-name").value.trim(),
      p_name_ar: $("s-name-ar").value.trim() || null,
      p_business_type: $("s-type").value,
      p_main_branch: $("s-branch").value.trim(),
      p_vat_enabled: $("s-vat").checked,
      p_vat_rate: $("s-vat").checked ? Number($("s-vat-rate").value || 0) : 0,
      p_vat_mode: $("s-vat-mode").value,
      p_owner_name: $("s-owner").value.trim() || null,
    });
    if (error) throw error;
    const { data: saved, error: e1 } = await db.from("businesses")
      .update({ language: $("s-lang").value, currency: $("s-currency").value, time_zone: $("s-zone").value }).eq("id", bizId).select("id");
    if (e1 || !saved.length) alert(T("The business was created, but its language, currency and time zone were not saved. Set them in Management → Business settings before you sell."));
    if ($("s-sample").checked) {
      const { error: e2 } = await db.rpc("load_sample_menu", { p_business_id: bizId });
      if (e2) toast("Business created, but the sample menu failed: " + errText(e2), "warn");
    }
    await boot();
  } catch (err) {
    $("setup-error").textContent = errText(err);
  } finally {
    $("setup-submit").disabled = false;
  }
};

const isBoss = () => ["owner", "manager"].includes(S.member?.role);

// ---------- start session ----------
$("shift-form").onsubmit = async (e) => {
  e.preventDefault();
  $("shift-error").textContent = "";
  const { data, error } = await db.rpc("open_shift", {
    p_branch_id: $("shift-branch").value,
    p_opening_cash: Number($("shift-cash").value || 0),
  });
  if (error) return ($("shift-error").textContent = errText(error));
  S.shift = data;
  S.branch = S.branches.find((b) => b.id === data.branch_id);
  startPos();
};

// =====================================================================
//  POS
// =====================================================================
async function startPos() {
  show("view-pos");
  $("tb-biz").textContent = S.biz.name;
  $("tb-branch").textContent = S.branch?.name || "";
  $("tb-cashier").textContent = (S.member.full_name || S.user.email) + " · session since " +
    new Date(S.shift.opened_at).toLocaleTimeString(Lang.locale(), { timeZone: RZ, hour: "2-digit", minute: "2-digit" });
  renderOrderTypes();
  await loadMenu();
  await refreshLowStock(false);
}

async function loadMenu() {
  const bid = S.biz.id;
  const [cats, prods, pa] = await Promise.all([
    db.from("categories").select("*").eq("business_id", bid).eq("is_active", true).order("sort_order"),
    db.from("products").select("*").eq("business_id", bid).eq("is_active", true).order("sort_order"),
    db.from("product_addons").select("product_id, price_override, addon_options(id,name,name_ar,price,is_active)").eq("business_id", bid),
  ]);
  for (const r of [cats, prods, pa]) if (r.error) return toast(errText(r.error), "err");

  S.categories = cats.data;
  S.products = prods.data.filter((p) => p.show_on_pos !== false); // the e-menu has its own switch
  S.addons = {};
  for (const row of pa.data) {
    const a = row.addon_options;
    if (!a || !a.is_active) continue;
    (S.addons[row.product_id] ||= []).push({
      id: a.id, name: a.name, name_ar: a.name_ar,
      price: row.price_override ?? a.price,
    });
  }
  renderCats();
  renderProducts();
}

function renderCats() {
  const all = [{ id: "all", name: "All" }, ...S.categories];
  $("cats").innerHTML = all.map((c) =>
    `<button data-cat="${c.id}" class="${S.cat === c.id ? "on" : ""}">${esc(c.name)}${c.name_ar ? ` <span class="ar">· ${esc(c.name_ar)}</span>` : ""}</button>`
  ).join("");
  $("cats").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    S.cat = b.dataset.cat; renderCats(); renderProducts();
  }));
}

$("search").oninput = (e) => { S.search = e.target.value.trim().toLowerCase(); renderProducts(); };

// how the menu looks: remembered on this device
const MENU_VIEWS = { list: ["☰", "List"], grid: ["▦", "Grid"], large: ["▣", "Large"] };
S.view = MENU_VIEWS[store.get("pos_view")] ? store.get("pos_view") : "grid";
S.grouped = store.get("pos_grouped") === "1";
function renderViewSwitch() {
  $("view-switch").innerHTML = Object.entries(MENU_VIEWS).map(([k, [icon, name]]) =>
    `<button type="button" data-v="${k}" class="${S.view === k ? "on" : ""}" aria-label="${name}" title="${name}">${icon}<span class="wide"> ${name}</span></button>`).join("") +
    `<button type="button" data-g class="${S.grouped ? "on" : ""}" aria-label="By category" title="By category"><span class="wide">By category</span><span class="narrow">Groups</span></button>`;
  $("view-switch").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (b.dataset.v) { S.view = b.dataset.v; store.set("pos_view", S.view); }
    else { S.grouped = !S.grouped; store.set("pos_grouped", S.grouped ? "1" : "0"); }
    renderViewSwitch(); renderProducts();
  }));
}
renderViewSwitch();

const productHtml = (p) => `
    <button class="product" data-id="${p.id}">
      ${pictureHtml(p, "pic")}
      ${p.is_combo ? `<span class="tag">Combo</span>` : ""}
      <span class="n">${esc(p.name)}</span>
      ${p.name_ar ? `<span class="ar">${esc(p.name_ar)}</span>` : ""}
      <span class="foot">
        <span class="price">${money(p.price)}</span>
        ${p.calories != null ? `<span class="cal">${p.calories} kcal</span>` : ""}
      </span>
    </button>`;

// the sizes of an item that can be sold now, smallest price first; empty when it has no sizes
const sizesOf = (p) => {
  const list = p.size_group ? Sizes.sort(S.products.filter((x) => x.size_group === p.size_group)) : [];
  return list.length > 1 ? list : [];
};
const sizeButtons = (sizes, on) => sizes.map((x) =>
  `<button type="button" class="size ${x.id === on ? "on" : ""}" data-id="${x.id}" aria-label="${esc(x.name)}"><b>${esc(Sizes.short(x.size_name))}</b><span>${money(x.price)}</span></button>`).join("");

// one card for all the sizes: tap a size to add it
function sizedHtml(sizes) {
  const p = sizes.find((x) => x.image_url) || sizes[0];
  return `<div class="product sized">
      <button type="button" class="body" data-sizes="${sizes[0].id}">
        ${pictureHtml(p, "pic")}
        ${p.is_combo ? `<span class="tag">Combo</span>` : ""}
        <span class="n">${esc(Sizes.base(p.name, p.size_name))}</span>
        ${p.name_ar ? `<span class="ar">${esc(Sizes.base(p.name_ar, p.size_name_ar))}</span>` : ""}
      </button>
      <span class="sizes">${sizeButtons(sizes)}</span>
    </div>`;
}
// a list of products as cards, with sizes together
function cardsHtml(list) {
  const done = new Set();
  return list.map((p) => {
    const sizes = sizesOf(p);
    if (!sizes.length) return productHtml(p);
    if (done.has(p.size_group)) return "";
    done.add(p.size_group);
    return sizedHtml(sizes);
  }).join("");
}
function chooseSize(id) {
  const sizes = sizesOf(S.products.find((x) => x.id === id));
  $("mz-title").textContent = Sizes.base(sizes[0].name, sizes[0].size_name);
  $("mz-list").innerHTML = sizeButtons(sizes);
  $("mz-list").querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => { closeModal("m-size"); pickProduct(b.dataset.id); }));
  openModal("m-size");
}

function renderProducts() {
  const list = S.products.filter((p) =>
    (S.cat === "all" || p.category_id === S.cat) &&
    (!S.search || p.name.toLowerCase().includes(S.search) || (p.name_ar || "").includes(S.search))
  );
  const box = $("products");
  box.className = "products v-" + S.view;
  if (!list.length) box.innerHTML = `<p class="muted">No items.</p>`;
  else if (!S.grouped) box.innerHTML = cardsHtml(list);
  else {
    const known = new Set(S.categories.map((c) => c.id));
    const groups = [...S.categories.map((c) => [c, list.filter((p) => p.category_id === c.id)]),
      [{ name: "Other", name_ar: "أخرى" }, list.filter((p) => !known.has(p.category_id))]];
    box.innerHTML = groups.filter(([, items]) => items.length).map(([c, items]) =>
      `<h3 class="cat-h">${esc(c.name)}${c.name_ar ? ` <span class="ar">· ${esc(c.name_ar)}</span>` : ""}</h3>${cardsHtml(items)}`).join("");
  }
  box.querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => pickProduct(b.dataset.id)));
  box.querySelectorAll("[data-sizes]").forEach((b) => (b.onclick = () => chooseSize(b.dataset.sizes)));
}

function renderOrderTypes() {
  $("order-types").innerHTML = Object.entries(ORDER_TYPES).map(([k, v]) =>
    `<button data-t="${k}" class="${S.orderType === k ? "on" : ""}">${v}</button>`).join("");
  $("order-types").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    S.orderType = b.dataset.t; renderOrderTypes();
  }));
}

// ---------- quantity: type it, or pick 1–9 from the list ----------
const MAX_QTY = 999;
// whole number 1–999, or null while the box is empty / not valid yet
function parseQty(v) {
  const s = String(v).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim(); // Arabic keyboards
  const n = /^\d+$/.test(s) ? Number(s) : 0;
  return n >= 1 ? Math.min(n, MAX_QTY) : null;
}
let popAnchor = null;
function closeQtyPop() { $("qty-pop").classList.add("hidden"); popAnchor = null; }
function openQtyPop(anchor, current, onPick) {
  if (popAnchor === anchor) return closeQtyPop();
  popAnchor = anchor;
  const pop = $("qty-pop");
  pop.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
    `<button type="button" data-n="${n}" class="${n === current ? "on" : ""}">${n}</button>`).join("");
  pop.querySelectorAll("button").forEach((b) => (b.onclick = () => { closeQtyPop(); onPick(Number(b.dataset.n)); }));
  pop.classList.remove("hidden");
  // under the box, or above it when there is no room
  const r = anchor.closest(".qbox").getBoundingClientRect();
  const top = r.bottom + 6 + pop.offsetHeight > innerHeight ? r.top - pop.offsetHeight - 6 : r.bottom + 6;
  pop.style.top = Math.max(8, top) + "px";
  pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8)) + "px";
}
document.addEventListener("click", (e) => {
  if (popAnchor && !e.target.closest("#qty-pop") && !popAnchor.contains(e.target)) closeQtyPop();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeQtyPop(); });
document.addEventListener("scroll", closeQtyPop, true);
window.addEventListener("resize", closeQtyPop);

// ---------- add-ons modal ----------
let picking = null;
function pickProduct(id) {
  const p = S.products.find((x) => x.id === id);
  const options = S.addons[id] || [];
  if (!options.length) return addToCart(p, 1, [], "");

  picking = { product: p, qty: 1, selected: new Set() };
  $("ma-title").textContent = p.name;
  $("ma-sub").textContent = withCur(money(p.price), S.biz.currency) + (p.name_ar ? " · " + p.name_ar : "");
  $("ma-note").value = "";
  setPickQty(1);
  $("ma-list").innerHTML = options.map((a) => `
    <button type="button" class="addon" data-id="${a.id}">
      <span>${esc(a.name)}${a.name_ar ? `<br><small class="ar">${esc(a.name_ar)}</small>` : ""}</span>
      <small>${Number(a.price) ? "+" + money(a.price) : "Free"}</small>
    </button>`).join("");
  $("ma-list").querySelectorAll(".addon").forEach((b) => (b.onclick = () => {
    const sel = picking.selected;
    sel.has(b.dataset.id) ? sel.delete(b.dataset.id) : sel.add(b.dataset.id);
    b.classList.toggle("on");
  }));
  openModal("m-addons");
}
function setPickQty(n) { picking.qty = Math.min(MAX_QTY, Math.max(1, n)); $("ma-qty").value = picking.qty; }
$("ma-minus").onclick = () => setPickQty(picking.qty - 1);
$("ma-plus").onclick  = () => setPickQty(picking.qty + 1);
$("ma-drop").onclick  = () => openQtyPop($("ma-drop"), picking.qty, setPickQty);
$("ma-qty").onfocus   = (e) => e.target.select();
$("ma-qty").oninput   = (e) => { picking.qty = parseQty(e.target.value) ?? picking.qty; };
$("ma-qty").onblur    = () => setPickQty(picking.qty);
$("ma-qty").onkeydown = (e) => { if (e.key === "Enter") $("ma-add").click(); };
$("ma-add").onclick = () => {
  const chosen = (S.addons[picking.product.id] || []).filter((a) => picking.selected.has(a.id));
  addToCart(picking.product, picking.qty, chosen, $("ma-note").value.trim());
  closeModal("m-addons");
};

// ---------- cart ----------
const lineKey = (product, addons, note) => product.id + "|" + addons.map((a) => a.id).sort().join(",") + "|" + note;
function addToCart(product, qty, addons, note) {
  const key = lineKey(product, addons, note);
  const existing = S.cart.find((l) => l.key === key);
  if (existing) existing.qty = Math.min(MAX_QTY, existing.qty + qty);
  else S.cart.push({ key, product, qty, addons, note });
  renderCart();
}

// another size for a line already in the order; add-ons stay when that size offers them
function changeSize(i, id) {
  const l = S.cart[i], product = S.products.find((x) => x.id === id);
  if (!product || product.id === l.product.id) return;
  const offered = S.addons[id] || [];
  const addons = l.addons.map((a) => offered.find((o) => o.id === a.id)).filter(Boolean);
  const lost = l.addons.filter((a) => !addons.some((x) => x.id === a.id));
  if (lost.length) toast(`Not available in this size: ${lost.map((a) => a.name).join(", ")}`, "warn");
  const key = lineKey(product, addons, l.note);
  const same = S.cart.find((x, n) => n !== i && x.key === key);
  if (same) { same.qty = Math.min(MAX_QTY, same.qty + l.qty); S.cart.splice(i, 1); }
  else S.cart[i] = { ...l, key, product, addons };
  renderCart();
}

const unitPrice = (l) => Number(l.product.price) + l.addons.reduce((s, a) => s + Number(a.price), 0);

function calcTotals() {
  const sum = round2(S.cart.reduce((s, l) => s + round2(unitPrice(l) * l.qty), 0));
  const { vat_enabled, vat_rate, vat_mode } = S.biz;
  const rate = Number(vat_rate);
  if (!vat_enabled || !rate) return { sub: sum, vat: 0, total: sum };
  if (vat_mode === "inclusive") {
    const sub = round2(sum / (1 + rate / 100));
    return { sub, vat: round2(sum - sub), total: sum };
  }
  const vat = round2(sum * rate / 100);
  return { sub: sum, vat, total: round2(sum + vat) };
}

function renderCart() {
  $("cart-empty").classList.toggle("hidden", S.cart.length > 0);
  $("cart").classList.toggle("hidden", S.cart.length === 0);
  $("cart").innerHTML = S.cart.map((l, i) => `
    <div class="line">
      <span class="n">${esc(l.product.name)}</span>
      <span class="lt" data-lt="${i}">${money(unitPrice(l) * l.qty)}</span>
      ${l.addons.length ? `<span class="addons">+ ${l.addons.map((a) => esc(a.name)).join(", ")}</span>` : ""}
      ${l.note ? `<span class="note">“${esc(l.note)}”</span>` : ""}
      ${sizesOf(l.product).length ? `<span class="line-sizes" data-line="${i}">${sizesOf(l.product).map((x) =>
        `<button class="size ${x.id === l.product.id ? "on" : ""}" data-size="${x.id}" aria-label="${esc(x.size_name)}">${esc(Sizes.short(x.size_name))}</button>`).join("")}</span>` : ""}
      <div class="qty">
        <button data-i="${i}" data-d="-1">−</button>
        <span class="qbox">
          <input data-q="${i}" value="${l.qty}" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Quantity" />
          <button data-i="${i}" data-drop aria-label="Choose quantity 1 to 9">▾</button>
        </span>
        <button data-i="${i}" data-d="1">+</button>
        <span class="muted small">× ${money(unitPrice(l))}</span>
        <button class="rm" data-i="${i}" data-rm>Remove</button>
      </div>
    </div>`).join("");
  $("cart").querySelectorAll("[data-size]").forEach((b) => (b.onclick = () => changeSize(Number(b.parentNode.dataset.line), b.dataset.size)));
  $("cart").querySelectorAll(".qty button").forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.i);
    if (b.hasAttribute("data-drop")) {
      return openQtyPop(b, S.cart[i].qty, (n) => { S.cart[i].qty = n; renderCart(); });
    }
    if (b.hasAttribute("data-rm")) S.cart.splice(i, 1);
    else {
      S.cart[i].qty = Math.min(MAX_QTY, S.cart[i].qty + Number(b.dataset.d));
      if (S.cart[i].qty <= 0) S.cart.splice(i, 1);
    }
    renderCart();
  }));
  // typing updates the totals without redrawing the line, so the cursor stays in the box
  $("cart").querySelectorAll("[data-q]").forEach((el) => {
    const i = Number(el.dataset.q), l = S.cart[i];
    el.onfocus = () => el.select();
    el.oninput = () => {
      l.qty = parseQty(el.value) ?? l.qty;
      $("cart").querySelector(`[data-lt="${i}"]`).textContent = money(unitPrice(l) * l.qty);
      renderTotals();
    };
    el.onblur = () => { el.value = l.qty; };
    el.onkeydown = (e) => { if (e.key === "Enter") el.blur(); };
  });
  renderTotals();
}

function renderTotals() {
  const t = calcTotals();
  const vatOn = S.biz.vat_enabled && Number(S.biz.vat_rate) > 0;
  $("t-vat-row").classList.toggle("hidden", !vatOn);
  $("t-vat-label").textContent = vatOn
    ? `VAT ${Number(S.biz.vat_rate)}% ${S.biz.vat_mode === "inclusive" ? "(included)" : ""}` : "VAT";
  $("t-sub").textContent = money(t.sub);
  $("t-vat").textContent = money(t.vat);
  $("t-total").textContent = withCur(money(t.total), S.biz.currency);
  $("btn-pay").disabled = S.cart.length === 0;
}

$("btn-clear").onclick = () => {
  if (S.cart.length && !confirm("Clear this order?")) return;
  clearOrder();
};
function clearOrder() {
  S.cart = [];
  $("cust-phone").value = "";
  $("cust-name").value = "";
  renderCart();
}

// ---------- payment ----------
let payMethod = "cash";
$("btn-pay").onclick = () => {
  const t = calcTotals();
  $("mp-total").textContent = withCur(money(t.total), S.biz.currency);
  $("mp-error").textContent = "";
  $("mp-tendered").value = "";
  $("mp-card").value = "";
  $("mp-print").checked = receiptSettings(S.biz).auto_print;
  setPayMethod("cash");
  // quick cash buttons: exact + next round notes
  const notes = [...new Set([t.total, ...[5, 10, 20, 50, 100, 200, 500].map((n) => Math.ceil(t.total / n) * n)])]
    .filter((v) => v >= t.total).slice(0, 5);
  $("mp-quick").innerHTML = notes.map((v) => `<button type="button" data-v="${v}">${money(v)}</button>`).join("");
  $("mp-quick").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    $("mp-tendered").value = b.dataset.v; updateChange();
  }));
  updateChange();
  openModal("m-pay");
};
$("mp-methods").querySelectorAll("button").forEach((b) => (b.onclick = () => setPayMethod(b.dataset.m)));
function setPayMethod(m) {
  payMethod = m;
  $("mp-methods").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  $("mp-cash-box").classList.toggle("hidden", m !== "cash");
  $("mp-mixed-box").classList.toggle("hidden", m !== "mixed");
  updateChange();
}
$("mp-tendered").oninput = updateChange;
$("mp-card").oninput = updateChange;
function updateChange() {
  const total = calcTotals().total;
  const tendered = Number($("mp-tendered").value || 0);
  $("mp-change").textContent = money(Math.max(0, tendered - total));
  $("mp-cash-part").textContent = money(Math.max(0, total - Number($("mp-card").value || 0)));
}

$("mp-confirm").onclick = async () => {
  const total = calcTotals().total;
  $("mp-error").textContent = "";
  const tendered = Number($("mp-tendered").value || 0);
  if (payMethod === "cash" && $("mp-tendered").value !== "" && tendered < total) {
    return ($("mp-error").textContent = "Cash received is less than the total.");
  }
  const btn = $("mp-confirm");
  btn.disabled = true;
  try {
    const lines = S.cart.map((l) => ({
      product_id: l.product.id, qty: l.qty,
      addon_ids: l.addons.map((a) => a.id), note: l.note || null,
    }));
    const { data, error } = await db.rpc("create_order", {
      p_shift_id: S.shift.id,
      p_lines: lines,
      p_order_type: S.orderType,
      p_payment_method: payMethod,
      p_card_amount: payMethod === "mixed" ? Number($("mp-card").value || 0) : null,
      p_customer_phone: $("cust-phone").value.trim() || null,
      p_customer_name: $("cust-name").value.trim() || null,
      p_note: null,
    });
    if (error) throw error;

    const change = payMethod === "cash" && tendered ? round2(tendered - data.total) : 0;
    S.lastReceipt = buildReceipt(data, change, tendered);
    closeModal("m-pay");
    $("md-no").textContent = "#" + data.order_no;
    $("md-change").textContent = change > 0 ? `Change to give: ${withCur(money(change), S.biz.currency)}` : `Total ${withCur(money(data.total), S.biz.currency)}`;
    openModal("m-done");
    clearOrder();
    refreshLowStock(true);
    if ($("mp-print").checked) printLast();
  } catch (err) {
    $("mp-error").textContent = errText(err);
  } finally {
    btn.disabled = false;
  }
};

// ---------- receipt (design comes from Management → Receipt design) ----------
function buildReceipt(order, change, tendered) {
  return receiptHtml({
    biz: S.biz, branch: S.branch, cashier: S.member.full_name || S.user.email,
    order: { ...order, order_type: S.orderType, change, tendered,
      customer: $("cust-name").value.trim() || $("cust-phone").value.trim() },
    lines: S.cart.map((l) => ({ name: l.product.name, name_ar: l.product.name_ar, qty: l.qty,
      unit: unitPrice(l), addons: l.addons.map((a) => a.name), note: l.note })),
  });
}
const printLast = () => S.lastReceipt && printReceipt(S.lastReceipt, receiptSettings(S.biz).paper);
$("md-print").onclick = printLast;

// ---------- low stock ----------
async function refreshLowStock(alertNew) {
  if (!S.branch) return;
  const { data, error } = await db.from("v_low_stock").select("*").eq("branch_id", S.branch.id);
  if (error) return;
  const badge = $("stock-count");
  badge.textContent = data.length;
  badge.classList.toggle("hidden", data.length === 0);

  const fresh = data.filter((r) => !S.lowStockIds.has(r.inventory_item_id));
  if (alertNew && fresh.length) {
    toast("Low stock: " + fresh.map((r) => `${r.name} (${Number(r.qty)} ${r.unit} left)`).join(", "), "warn");
  }
  S.lowStockIds = new Set(data.map((r) => r.inventory_item_id));
  $("ms-list").innerHTML = data.length
    ? data.map((r) => `<div class="stock-row"><span>${esc(r.name)}${r.brand ? ` <span class="muted">· ${esc(r.brand)}</span>` : ""}</span>
        <span><b>${Number(r.qty)}</b> ${esc(r.unit)} <span class="muted small">(alert at ${Number(r.low_stock_threshold)})</span></span></div>`).join("")
    : `<p class="muted">Everything is above its alert level.</p>`;
}
$("btn-stock").onclick = async () => { await refreshLowStock(false); openModal("m-stock"); };

// ---------- end session ----------
$("btn-close-shift").onclick = () => {
  if (S.cart.length) return toast("Finish or clear the current order first.", "warn");
  openEndSession();
};
function openEndSession() {
  $("mc-info").textContent = `Started ${new Date(S.shift.opened_at).toLocaleString(Lang.locale(), { timeZone: RZ, dateStyle: "medium", timeStyle: "short" })} with ${withCur(money(S.shift.opening_cash), S.biz.currency)} in the drawer.`;
  $("mc-info").classList.remove("hidden");
  $("mc-form").classList.remove("hidden");
  $("mc-result").classList.add("hidden");
  $("mc-error").textContent = "";
  $("mc-cash").value = "";
  $("mc-notes").value = "";
  openModal("m-close");
}
$("mc-form").onsubmit = async (e) => {
  e.preventDefault();
  const { data, error } = await db.rpc("close_shift", {
    p_shift_id: S.shift.id,
    p_closing_cash: Number($("mc-cash").value || 0),
    p_notes: $("mc-notes").value.trim() || null,
  });
  if (error) return ($("mc-error").textContent = errText(error));
  S.shift = null;
  $("mc-info").classList.add("hidden");
  // sales figures are for management; the database doesn't send them to a cashier either
  const d = Number(data.difference);
  const cur = S.biz.currency;
  $("mc-form").classList.add("hidden");
  $("mc-result").classList.remove("hidden");
  $("mc-result").innerHTML = !isBoss() ? `
    <p>Session ended at ${new Date().toLocaleTimeString(Lang.locale(), { timeZone: RZ, hour: "2-digit", minute: "2-digit" })}.</p>
    <div class="summary-row"><span>Cash you counted</span><b>${withCur(money(data.closing_cash), cur)}</b></div>
    <div class="modal-actions"><button class="btn primary" id="mc-done">Done</button></div>` : `
    <div class="summary-row"><span>Orders</span><b>${data.orders}</b></div>
    <div class="summary-row"><span>Cash sales</span><b>${withCur(money(data.cash_sales), cur)}</b></div>
    <div class="summary-row"><span>Card sales</span><b>${withCur(money(data.card_sales), cur)}</b></div>
    <div class="summary-row"><span>Opening cash</span><b>${money(data.opening_cash)}</b></div>
    <div class="summary-row"><span>Expected in drawer</span><b>${money(data.expected_cash)}</b></div>
    <div class="summary-row"><span>Counted</span><b>${money(data.closing_cash)}</b></div>
    <div class="summary-row ${d < 0 ? "diff-neg" : d > 0 ? "diff-pos" : ""}"><span>Difference</span><b>${d > 0 ? "+" : ""}${money(d)}</b></div>
    <div class="modal-actions"><button class="btn primary" id="mc-done">Done</button></div>`;
  $("mc-done").onclick = () => location.reload();
};

// ---------- start ----------
db.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") show("view-auth"); });
boot();
