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

// ---------- one person, several shops ----------
// Remembers on this device which shop was opened last. The database decides who may open what.
const Shop = {
  key: "pos_shop",
  pick(list) { // list: the shops this person may open here
    let id = null;
    try { id = localStorage.getItem(Shop.key); } catch {}
    return list.find((m) => m.business_id === id) || list[0];
  },
  save(id) { try { localStorage.setItem(Shop.key, id); } catch {} },
  options(list, current) {
    const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    return list.map((m) => `<option value="${safe(m.business_id)}" ${m.business_id === current ? "selected" : ""}>${safe(m.business_name)}</option>`).join("");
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
