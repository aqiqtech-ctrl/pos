// Aqiq Tech POS — ui.js (shared by the cashier screen and the management portal)
// 1) light / dark mode   2) product pictures: photo, icon, or an automatic icon
// Load it in <head> so dark mode is applied before the page is drawn.

// ---------- money with the Riyal sign ----------
// The sign (U+20C1) goes to the left of the number. Its font is in /fonts, because most devices don't have it yet.
// The \u2066 and \u2069 marks keep that order inside Arabic text. Other currencies keep their code: "10.00 USD".
const RIYAL = "\u20C1";
const CUR_SIGNS = { SAR: RIYAL, MAD: "DH", TND: "DT", DZD: "DA" }; // what people write there; the others keep their code
const curSign = (code) => CUR_SIGNS[code] || code;
const withCur = (text, code) => (code === "SAR" ? `\u2066${RIYAL}\u00A0${text}\u2069` : `${text}\u00A0${curSign(code)}`);
// these currencies are written with 3 decimals (12.500 DT)
const curDec = (code) => (["TND", "KWD", "BHD", "OMR", "JOD", "LYD"].includes(code) ? 3 : 2);

// ---------- business profile: currencies and time zones ----------
// [currency, country, time zone]. Arab and North African countries for now; to add one, add a line.
const COUNTRIES = [
  ["SAR", "SA", "Asia/Riyadh"], ["MAD", "MA", "Africa/Casablanca"], ["EGP", "EG", "Africa/Cairo"], ["TND", "TN", "Africa/Tunis"],
  ["DZD", "DZ", "Africa/Algiers"], ["LYD", "LY", "Africa/Tripoli"], ["MRU", "MR", "Africa/Nouakchott"], ["SDG", "SD", "Africa/Khartoum"],
  ["AED", "AE", "Asia/Dubai"], ["KWD", "KW", "Asia/Kuwait"], ["QAR", "QA", "Asia/Qatar"], ["BHD", "BH", "Asia/Bahrain"], ["OMR", "OM", "Asia/Muscat"],
  ["JOD", "JO", "Asia/Amman"], ["IQD", "IQ", "Asia/Baghdad"], ["LBP", "LB", "Asia/Beirut"], ["SYP", "SY", "Asia/Damascus"], ["YER", "YE", "Asia/Aden"],
  ["SOS", "SO", "Africa/Mogadishu"], ["DJF", "DJ", "Africa/Djibouti"], ["KMF", "KM", "Indian/Comoro"],
];
const Profile = {
  name(type, code) { // the browser knows these names in every language
    try { const n = new Intl.DisplayNames([Lang.cur], { type }).of(code); return n[0].toUpperCase() + n.slice(1); } catch { return code; }
  },
  languages: [["en", "English"], ["es", "Español"], ["fr", "Français"], ["ar", "العربية"]],
  currencies(current) {
    const list = COUNTRIES.map(([c]) => [c, `${Profile.name("currency", c)} (${curSign(c)})`]);
    return !current || list.some(([c]) => c === current) ? list : [[current, current], ...list];
  },
  zones(current) {
    const list = COUNTRIES.map(([, c, z]) => [z, Profile.name("region", c)]);
    return !current || list.some(([z]) => z === current) ? list : [[current, current], ...list];
  },
  zoneOf: (currency) => COUNTRIES.find(([c]) => c === currency)?.[2],
  // after signing in: the shop's time zone, and its language unless this person tapped a flag on this device
  use(biz) {
    RZ = biz.time_zone || "Asia/Riyadh";
    let pick = null;
    try { pick = localStorage.getItem("pos_lang_pick"); } catch {}
    Lang.set(pick || biz.language || "en");
  },
};

// ---------- dark mode (remembered on each device) ----------
const Theme = {
  get() { try { return localStorage.getItem("pos_theme") === "dark" ? "dark" : "light"; } catch { return "light"; } },
  apply(t) {
    document.documentElement.dataset.theme = t;
    document.querySelectorAll(".js-theme").forEach((b) => {
      b.textContent = t === "dark" ? "☀️ Light" : "🌙 Dark";
      b.title = t === "dark" ? "Switch to light mode" : "Switch to dark mode";
    });
  },
  toggle() {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("pos_theme", t); } catch {}
    Theme.apply(t);
  },
};
Theme.apply(Theme.get());
document.addEventListener("DOMContentLoaded", () => Theme.apply(Theme.get()));
document.addEventListener("click", (e) => {
  if (e.target.closest(".js-theme")) { e.preventDefault(); Theme.toggle(); }
});

// ---------- one person, several stores ----------
// This device remembers the store that is open. The default store is saved with the account, so it is the
// same on every device. Both only choose what opens first: the database decides who may open what.
const Shop = {
  key: "pos_shop",
  saved() { try { return localStorage.getItem(Shop.key); } catch { return null; } },
  save(id) { try { localStorage.setItem(Shop.key, id); } catch {} },
  forget() { try { localStorage.removeItem(Shop.key); } catch {} },
  def: (user) => user?.user_metadata?.default_shop || null,
  // list: the stores this person may open here. null = several stores and nothing chosen yet.
  chosen(list, user) {
    if (list.length < 2) return list[0] || null;
    return list.find((m) => m.business_id === Shop.saved()) || list.find((m) => m.business_id === Shop.def(user)) || null;
  },
  pick: (list, user) => Shop.chosen(list, user) || list[0],

  // The list of stores. current: the store that is open now (null right after signing in, then it can't be closed).
  async ask(db, list, user, current) {
    const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const ROLE = { owner: "Owner", manager: "Manager", accountant: "Accountant", supervisor: "Supervisor", cashier: "Cashier" };
    // numbers and logos are extras: without them the list still works
    const [nos, logos] = await Promise.all([db.rpc("my_stores"), db.from("emenu_settings").select("business_id, logo_url")]
      .map((p) => Promise.resolve(p).then((r) => r.data || [], () => [])));
    document.querySelector("#shop-list")?.remove();
    const box = document.createElement("div");
    box.id = "shop-list"; box.className = "modal";
    let def = Shop.def(user);
    const draw = () => {
      box.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="shop-title">
        <h2 id="shop-title">${current ? "Switch store" : "Choose a store"}</h2>
        <div class="shops">${list.map((m) => {
          const id = m.business_id, no = nos.filter((n) => n.business_id === id).map((n) => n.store_no);
          const logo = logos.find((l) => l.business_id === id && /^https:\/\//.test(l.logo_url || ""))?.logo_url;
          return `<div class="shop-row${id === current ? " on" : ""}">
            <button type="button" class="shop-go" data-go="${safe(id)}"${id === current ? ' aria-current="true"' : ""}>
              <span class="shop-logo"><b class="shop-name">${safe([...String(m.business_name || "?")][0])}</b>${logo ? `<img src="${safe(logo)}" alt="" />` : ""}</span>
              <span class="shop-text"><b class="shop-name">${safe(m.business_name)}</b>
                <small><span>${ROLE[m.role] || safe(m.role)}</span>${no.length === 1 ? ` · <span class="shop-name">${no[0]}</span>` : ""}</small></span>
              ${id === current ? '<span class="shop-now">Current</span>' : ""}</button>
            <button type="button" class="shop-def${id === def ? " on" : ""}" data-def="${safe(id)}" aria-pressed="${id === def}">${id === def ? "★ Default" : "☆ Set as default"}</button>
          </div>`; }).join("")}</div>
        <p class="muted small">The default store opens by itself each time you sign in.</p>
        <p class="error" id="shop-error" role="alert"></p>
        ${current ? '<div class="modal-actions"><button type="button" class="btn" data-x>Close</button></div>' : ""}</div>`;
      box.querySelectorAll("img").forEach((i) => (i.onerror = () => i.remove()));
    };
    draw();
    document.body.appendChild(box);
    box.querySelector("[data-go]").focus();
    return new Promise((done) => {
      const end = (id) => { box.remove(); document.removeEventListener("keydown", esc); done(id); };
      const esc = (e) => { if (e.key === "Escape" && current) end(null); };
      document.addEventListener("keydown", esc);
      box.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (current && (e.target === box || e.target.closest("[data-x]"))) return end(null);
        const go = e.target.closest("[data-go]"), star = e.target.closest("[data-def]");
        if (go) return go.dataset.go === current ? end(null) : end(go.dataset.go);
        if (!star) return;
        const to = star.dataset.def === def ? null : star.dataset.def; // pressing it again removes it
        star.disabled = true;
        const { error } = await db.auth.updateUser({ data: { default_shop: to } });
        if (!error) { def = to; user.user_metadata = { ...user.user_metadata, default_shop: to }; }
        draw();
        box.querySelectorAll("[data-def]").forEach((b) => { if (b.dataset.def === star.dataset.def) b.focus(); });
        if (error) box.querySelector("#shop-error").textContent = "The default store was not saved. Check the connection and try again.";
      });
    });
  },
  // from the Switch store button: reload, so nothing from the other store stays on the screen
  async switch(db, list, user, current) {
    const id = await Shop.ask(db, list, user, current);
    if (id) { Shop.save(id); location.reload(); }
  },
};

// ---------- sizes: products that share a size_group are one item in several sizes ----------
const Sizes = {
  AR: { small: "صغير", medium: "وسط", large: "كبير" },
  short: (s) => ({ small: "S", medium: "M", large: "L", petit: "P", moyen: "M", grand: "G", "pequeño": "P", mediano: "M", grande: "G" }[String(s).toLowerCase()] || s),
  // "Latte (Small)" -> "Latte"
  base(name, size) {
    const end = ` (${size})`;
    return name && size && name.toLowerCase().endsWith(end.toLowerCase()) ? name.slice(0, -end.length) : name;
  },
  sort: (list) => [...list].sort((a, b) => Number(a.price) - Number(b.price) || (a.sort_order || 0) - (b.sort_order || 0)),
};

// ---------- icons ----------
// [icon, words that match it (English and Arabic)]. The first match wins, so dishes
// come before ingredients: "Chicken burger" is a burger. To add an icon, add a line.
const ICONS = [
  ["🍔", "burger, hamburger, cheeseburger, برجر, برغر, همبرجر"],
  ["🍕", "pizza, بيتزا"],
  ["🌮", "taco, tacos, تاكو, تاكوس"],
  ["🌯", "shawarma, wrap, burrito, tortilla, شاورما, تورتيلا, راب, بوريتو, صاروخ"],
  ["🥙", "falafel, kebab, pita, doner, فلافل, كباب, دونر"],
  ["🌭", "hot dog, hotdog, sausage, هوت دوج, نقانق"],
  ["🥪", "sandwich, club, toast, panini, ساندويتش, ساندوتش, سندويش, توست, بانيني"],
  ["🍟", "fries, french fries, chips, potato, بطاطس, بطاطا"],
  ["🥗", "salad, caesar, fattoush, tabbouleh, سلطة, سلطه, فتوش, تبولة"],
  ["🍲", "soup, stew, شوربة, شوربه, حساء"],
  ["🍝", "pasta, spaghetti, macaroni, باستا, مكرونة, معكرونة, سباغيتي"],
  ["🍜", "noodles, ramen, indomie, نودلز, اندومي, إندومي, رامن"],
  ["🍣", "sushi, سوشي"],
  ["🍛", "rice, kabsa, biryani, mandi, curry, رز, أرز, كبسة, برياني, مندي, كاري"],
  ["🎂", "cake, cheesecake, birthday, كيك, كيكة, تشيز كيك"],
  ["🍩", "donut, doughnut, دونات"],
  ["🍪", "cookie, biscuit, كوكيز, بسكويت"],
  ["🥞", "pancake, بانكيك"],
  ["🧇", "waffle, وافل"],
  ["🧁", "cupcake, muffin, مافن, كب كيك"],
  ["🥐", "croissant, كرواسون"],
  ["🍨", "ice cream, gelato, sundae, ايس كريم, آيس كريم, بوظة"],
  ["🍮", "pudding, kunafa, custard, كنافة, كريم كراميل, مهلبية"],
  ["🧋", "milkshake, shake, frappe, bubble tea, iced latte, iced coffee, ميلك شيك, فرابيه, قهوة مثلجة, ايس لاتيه, آيس لاتيه"],
  ["🧃", "juice, lemonade, smoothie, mojito, عصير, سموذي, موهيتو, ليمونادة"],
  ["🍵", "tea, matcha, karak, شاي, شاهي, ماتشا, كرك"],
  ["☕", "coffee, latte, espresso, cappuccino, americano, mocha, v60, flat white, cortado, hot chocolate, قهوة, قهوه, لاتيه, اسبريسو, كابتشينو, امريكانو, موكا"],
  ["🥤", "cola, pepsi, soda, drink, sprite, 7up, fanta, soft drink, كولا, بيبسي, مشروب, غازي, سفن"],
  ["💧", "water, ماء, موية, مويه, مياه"],
  ["🥛", "milk, laban, yogurt, حليب, لبن, زبادي"],
  ["🍗", "chicken, broast, nuggets, wings, drumstick, tenders, دجاج, بروست, ناجتس, اجنحة, أجنحة, مسحب"],
  ["🥩", "steak, meat, beef, lamb, ستيك, لحم, لحمة"],
  ["🍢", "skewer, tikka, grill, مشاوي, تكا, شيش, أوصال"],
  ["🐟", "fish, tuna, salmon, سمك, تونة, سلمون"],
  ["🍤", "shrimp, prawn, روبيان, جمبري"],
  ["🍳", "egg, omelette, breakfast, shakshuka, بيض, أومليت, فطور, شكشوكة"],
  ["🥣", "sauce, dip, ketchup, mayo, garlic, hummus, صوص, صلصة, كاتشب, مايونيز, ثوم, حمص"],
  ["🧀", "cheese, جبن, جبنة"],
  ["🍞", "bread, bun, خبز, صامولي, عيش"],
  ["🍫", "chocolate, brownie, شوكولاتة, شوكولاته, براوني"],
  ["🍬", "candy, sweets, حلوى, حلويات, حلا"],
  ["🍿", "popcorn, فشار"],
  ["🥜", "nuts, peanut, مكسرات, فستق"],
  ["🌴", "dates, date, تمر, تمور"],
  ["🌽", "corn, ذرة"],
  ["🌶️", "spicy, jalapeno, jalapeño, chili, حار, هالابينو, فلفل"],
  ["🍅", "tomato, طماطم"],
  ["🧅", "onion, بصل"],
  ["🥒", "cucumber, pickle, خيار, مخلل"],
  ["🍋", "lemon, lime, ليمون"],
  ["🍓", "strawberry, berry, فراولة, توت"],
  ["🍌", "banana, موز"],
  ["🍊", "orange, برتقال"],
  ["🥭", "mango, مانجو, مانجا"],
  ["🍎", "apple, fruit, تفاح, فواكه"],
  ["🧒", "kids, child, أطفال, اطفال"],
  ["🍱", "meal, combo, box, family, وجبة, وجبه, بوكس, عائلي"],
  ["🧻", "tissue, tissues, مناديل"],
  ["🧼", "soap, cleaning, صابون, منظف"],
  ["🛍️", "bag, كيس"],
  ["🎁", "gift, offer, هدية, عرض"],
  ["🍽️", "food, dish, plate, طبق"],
  ["🛒", "grocery, item, product, بقالة, منتج"],
].map(([icon, words]) => ({ icon, words: words.split(",").map((w) => normWords(w)) }));

// "Beef Burgers · برجر" -> " beef burger برجر " (whole words, so "tea" never matches "steak")
function normWords(s) {
  return " " + String(s || "").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
    .map((w) => w.replace(/^ال(?=.{2,})/, "").replace(/([^s])s$/, "$1")).join(" ") + " ";
}
function matchIcons(text) {
  const t = normWords(text);
  return ICONS.filter((i) => i.words.some((w) => t.includes(w))).map((i) => i.icon);
}
// search while typing: also matches the start of a word ("burg")
function searchIcons(text) {
  const t = normWords(text).trimEnd();
  return t ? ICONS.filter((i) => i.words.some((w) => w.includes(t))).map((i) => i.icon) : ICONS.map((i) => i.icon);
}

// products.image_url holds a photo link, or "icon:🍔" for a chosen icon, or nothing.
const isIcon = (v) => String(v || "").startsWith("icon:");
const autoIcon = (p) => matchIcons(`${p.name || ""} ${p.name_ar || ""}`)[0] || "🍽️";
function pictureHtml(p, cls) {
  const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  if (p.image_url && !isIcon(p.image_url)) return `<img class="${cls}" src="${safe(p.image_url)}" alt="" loading="lazy" />`;
  return `<span class="${cls} ico" aria-hidden="true">${safe(isIcon(p.image_url) ? p.image_url.slice(5) : autoIcon(p))}</span>`;
}

// Shrink a photo on the device before upload, so the cashier screen stays fast.
async function shrinkPhoto(file, max = 600) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("This photo can't be read here. Use a JPG, PNG or WebP picture."); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("Could not prepare this photo. Try another one.");
  return blob;
}
