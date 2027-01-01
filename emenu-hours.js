// Aqiq Tech POS: emenu-hours.js, writes a shop's opening hours in Arabic or English.
// Used by delamo.html and menu.html. d comes from the database: { opens_at, closes_at, break_day, break_from, break_to }
function shopHours(d, lang) {
  const ar = lang === "ar";
  const time = (v) => { const [h, m] = v.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${ar ? (h < 12 ? "ص" : "م") : h < 12 ? "AM" : "PM"}`; };
  const day = (n) => new Date(Date.UTC(2026, 0, 4 + n)).toLocaleDateString(ar ? "ar-u-ca-gregory" : "en", { weekday: "long", timeZone: "UTC" }); // 4 Jan 2026 was a Sunday
  const to = ar ? "إلى" : "to";
  const all = !d.opens_at || !d.closes_at || d.opens_at === d.closes_at;
  let s = all ? (ar ? "مفتوح 24 ساعة" : "Open 24 hours") : ar ? `يومياً من ${time(d.opens_at)} ${to} ${time(d.closes_at)}` : `Daily, ${time(d.opens_at)} ${to} ${time(d.closes_at)}`;
  if (d.break_day != null && d.break_from && d.break_to)
    s += ar ? ` · استراحة ${day(d.break_day)} ${time(d.break_from)} ${to} ${time(d.break_to)}` : ` · ${day(d.break_day)} break ${time(d.break_from)} ${to} ${time(d.break_to)}`;
  return s;
}
// Pick-up or delivery hours, only when they differ from the shop's: "5:00 PM to 11:00 PM". Empty text means the shop's own hours.
function wayHours(w, lang) {
  if (!w?.opens_at || !w.closes_at || w.opens_at === w.closes_at) return "";
  return shopHours({ opens_at: w.opens_at, closes_at: w.closes_at }, lang).replace(/^(يومياً من|Daily,) /, "");
}
