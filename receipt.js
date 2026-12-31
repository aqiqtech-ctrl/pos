// Aqiq Tech POS — receipt.js
// Draws the receipt. The cashier prints it and the management portal previews it,
// so what the manager designs is exactly what comes out of the printer.

const RECEIPT_DEFAULTS = {
  header: "name",          // name | logo | both
  logo_url: null,
  logo_size: "medium",     // small | medium | large
  legal_name: "",          // name registered with ZATCA, if different from the shop name
  show_branch: true,
  show_address: true,
  show_phone: true,
  vat_view: "included",    // included: item prices with VAT | excluded: item prices before VAT
  show_cashier: true,
  show_order_type: true,
  show_customer: false,
  footer: "Thank you · شكراً لزيارتكم",
  text_size: "normal",     // normal | large
  paper: "80",             // 80 | 58 (mm)
  auto_print: true,
};
const receiptSettings = (biz) => ({ ...RECEIPT_DEFAULTS, ...(biz.receipt || {}) });

const RECEIPT_TYPES = {
  takeaway: "Takeaway · سفري", dine_in: "Dine-in · محلي", drive_thru: "Drive-thru · طلبات السيارة",
  pickup: "Pick-up · استلام", delivery: "Delivery · توصيل",
};
let RZ = "Asia/Riyadh"; // the shop's time zone, set after signing in (Profile.use in ui.js)

// The receipt is in English and Arabic, or in the shop's language if that is French or Spanish.
const RECEIPT_WORDS = {
  fr: {
    "Takeaway · سفري": "À emporter", "Dine-in · محلي": "Sur place", "Drive-thru · طلبات السيارة": "Service au volant", "Pick-up · استلام": "Retrait", "Delivery · توصيل": "Livraison",
    "Tel · هاتف": "Tél.", "VAT No. · الرقم الضريبي": "N° de TVA", "Order": "Commande", "Date · التاريخ": "Date", "Invoice · الفاتورة": "Ticket", "Cashier · الكاشير": "Caissier",
    "Customer · العميل": "Client", "Item prices before VAT · الأسعار قبل الضريبة": "Prix hors TVA", "Item prices include VAT · الأسعار شاملة الضريبة": "Prix TVA comprise",
    "Before VAT · قبل الضريبة": "Total HT", "VAT % · الضريبة": "TVA %", "Total · الإجمالي": "Total", "Card · بطاقة": "Carte", "Cash · نقداً": "Espèces", "Change · الباقي": "Monnaie rendue",
    "Thank you · شكراً لزيارتكم": "Merci de votre visite",
  },
  es: {
    "Takeaway · سفري": "Para llevar", "Dine-in · محلي": "Para comer aquí", "Drive-thru · طلبات السيارة": "Autoservicio", "Pick-up · استلام": "Recogida", "Delivery · توصيل": "Entrega",
    "Tel · هاتف": "Tel.", "VAT No. · الرقم الضريبي": "N.º de IVA", "Order": "Pedido", "Date · التاريخ": "Fecha", "Invoice · الفاتورة": "Recibo", "Cashier · الكاشير": "Cajero",
    "Customer · العميل": "Cliente", "Item prices before VAT · الأسعار قبل الضريبة": "Precios sin IVA", "Item prices include VAT · الأسعار شاملة الضريبة": "Precios con IVA incluido",
    "Before VAT · قبل الضريبة": "Base imponible", "VAT % · الضريبة": "IVA %", "Total · الإجمالي": "Total", "Card · بطاقة": "Tarjeta", "Cash · نقداً": "Efectivo", "Change · الباقي": "Cambio",
    "Thank you · شكراً لزيارتكم": "Gracias por su visita",
  },
};

// ZATCA QR for a simplified tax invoice: 5 tag-length-value fields, Base64
function zatcaQrText(seller, vatNo, isoTime, total, vat) {
  const bytes = [];
  [seller, vatNo, isoTime, total, vat].forEach((v, i) => {
    let b = [...new TextEncoder().encode(String(v))];
    while (b.length > 255) b = [...new TextEncoder().encode((v = v.slice(0, -1)))];
    bytes.push(i + 1, b.length, ...b);
  });
  return btoa(String.fromCharCode(...bytes));
}
function qrSvg(text) {
  if (typeof qrcode === "undefined") return ""; // library not loaded
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
}

// order: {order_no, created_at, order_type, subtotal, vat_amount, total, cash_amount, card_amount, tendered, change, customer}
// lines: [{name, name_ar, qty, unit, addons:[name], note}]   unit = menu price incl. add-ons
function receiptHtml({ biz, branch, cashier, order, lines }) {
  const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const m = (n) => Number(n || 0).toFixed(curDec(biz.currency));
  const w = (s) => RECEIPT_WORDS[biz.language]?.[s] || s;
  const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const t = receiptSettings(biz);
  const rate = biz.vat_enabled ? Number(biz.vat_rate) : 0;
  const hasVat = Number(order.vat_amount) > 0;
  const taxInvoice = hasVat && !!biz.vat_number && biz.currency === "SAR"; // ZATCA is for Saudi shops only
  const before = t.vat_view === "excluded" && hasVat;

  // Item prices as the manager chose. Rounding is settled on the biggest line, so the lines always add up.
  const k = 1 + rate / 100;
  const amounts = lines.map((l) => {
    const a = r2(l.unit * l.qty);
    if (!hasVat) return a;
    if (before) return biz.vat_mode === "inclusive" ? r2(a / k) : a;
    return biz.vat_mode === "inclusive" ? a : r2(a * k);
  });
  const diff = r2((before ? Number(order.subtotal) : Number(order.total)) - amounts.reduce((s, a) => s + a, 0));
  if (amounts.length && diff) { const i = amounts.indexOf(Math.max(...amounts)); amounts[i] = r2(amounts[i] + diff); }

  const when = new Date(order.created_at);
  const day = when.toLocaleDateString("en-CA", { timeZone: RZ });
  const date = day.split("-").reverse().join("/");
  const time = when.toLocaleTimeString(RECEIPT_WORDS[biz.language] ? "fr-FR" : "en-US", { timeZone: RZ, hour: "2-digit", minute: "2-digit" });
  const invoice = `${day.replace(/-/g, "")}-${String(branch?.id || "0000").slice(0, 4).toUpperCase()}-${order.order_no}`;
  const row = (a, b, cls = "") => `<tr class="${cls}"><td>${a}</td><td class="r">${b}</td></tr>`;

  const showLogo = t.header !== "name" && t.logo_url;
  const showName = t.header !== "logo" || !t.logo_url; // never print a receipt with no name at all
  const seller = t.legal_name || biz.name_ar || biz.name;
  const qr = taxInvoice ? qrSvg(zatcaQrText(seller, biz.vat_number, when.toISOString().slice(0, 19) + "Z", m(order.total), m(order.vat_amount))) : "";

  return `<div class="rcpt-in p${t.paper === "58" ? "58" : "80"} ${t.text_size === "large" ? "lg" : ""}">
    ${showLogo ? `<img class="logo ${e(t.logo_size)}" src="${e(t.logo_url)}" alt="" />` : ""}
    ${showName ? `<div class="c big">${e(biz.name)}</div>${biz.name_ar ? `<div class="c mid" dir="rtl">${e(biz.name_ar)}</div>` : ""}` : ""}
    ${t.legal_name && t.legal_name !== biz.name && t.legal_name !== biz.name_ar ? `<div class="c" dir="auto">${e(t.legal_name)}</div>` : ""}
    ${t.show_branch && branch?.name ? `<div class="c" dir="auto">${e(branch.name)}</div>` : ""}
    ${t.show_address && branch?.address ? `<div class="c" dir="auto">${e(branch.address)}</div>` : ""}
    ${t.show_phone && branch?.phone ? `<div class="c">${w("Tel · هاتف")} <span dir="ltr">${e(branch.phone)}</span></div>` : ""}
    ${biz.vat_number ? `<div class="c">${w("VAT No. · الرقم الضريبي")}<br>${e(biz.vat_number)}</div>` : ""}
    <hr>
    ${taxInvoice ? `<div class="c"><b>فاتورة ضريبية مبسطة</b><br>Simplified Tax Invoice</div>` : ""}
    <div class="c big">${w("Order")} #${e(order.order_no)}</div>
    ${t.show_order_type ? `<div class="c">${e(w(RECEIPT_TYPES[order.order_type] || order.order_type))}</div>` : ""}
    ${order.delivery_spot ? `<div class="c" dir="auto"><b>${e(order.delivery_spot)}</b></div>` : ""}
    <table class="meta">
      ${row(w("Date · التاريخ"), `${date} ${time}`)}
      ${row(w("Invoice · الفاتورة"), e(invoice))}
      ${t.show_cashier && cashier ? row(w("Cashier · الكاشير"), e(cashier)) : ""}
      ${t.show_customer && order.customer ? row(w("Customer · العميل"), e(order.customer)) : ""}
    </table>
    <hr>
    <table>${lines.map((l, i) => `<tr><td>${e(l.qty)} × ${e(l.name)}
      ${l.name_ar ? `<div class="sub" dir="rtl">${e(l.name_ar)}</div>` : ""}
      ${l.addons?.length ? `<div class="sub">+ ${l.addons.map(e).join(", ")}</div>` : ""}
      ${l.note ? `<div class="sub">“${e(l.note)}”</div>` : ""}</td><td class="r">${m(amounts[i])}</td></tr>`).join("")}</table>
    ${hasVat ? `<div class="sub c">${w(before ? "Item prices before VAT · الأسعار قبل الضريبة" : "Item prices include VAT · الأسعار شاملة الضريبة")}</div>` : ""}
    <hr>
    <table>
      ${hasVat ? row(w("Before VAT · قبل الضريبة"), m(order.subtotal)) + row(w("VAT % · الضريبة").replace("%", rate + "%"), m(order.vat_amount)) : ""}
      ${row(w("Total · الإجمالي"), withCur(m(order.total), e(biz.currency)), "total")}
      ${Number(order.card_amount) > 0 ? row(w("Card · بطاقة"), m(order.card_amount)) : ""}
      ${Number(order.cash_amount) > 0 ? row(w("Cash · نقداً"), m(order.tendered || order.cash_amount)) : ""}
      ${Number(order.change) > 0 ? row(w("Change · الباقي"), m(order.change)) : ""}
    </table>
    ${qr ? `<div class="qr">${qr}</div>` : ""}
    ${t.footer ? `<hr><div class="c foot" dir="auto">${e(w(t.footer))}</div>` : ""}
  </div>`;
}

// Print on the receipt printer. Waits for the logo first, or it can come out blank.
async function printReceipt(html, paper) {
  const box = document.getElementById("receipt");
  box.innerHTML = html;
  let page = document.getElementById("receipt-page");
  if (!page) { page = document.createElement("style"); page.id = "receipt-page"; document.head.appendChild(page); }
  const fonts = document.fonts ? Promise.all(["400 12px Riyal", "700 12px Riyal"].map((x) => document.fonts.load(x, "\u20C1"))).catch(() => {}) : null; // the Riyal sign
  const loaded = Promise.all([fonts, ...[...box.querySelectorAll("img")].map((i) => i.decode().catch(() => i.remove()))]);
  await Promise.race([loaded, new Promise((ok) => setTimeout(ok, 3000))]);
  // browsers need a real page length, so measure this receipt (1in = 96px = 25.4mm)
  box.style.cssText = "display:block;position:absolute;left:-9999px;top:0";
  const mm = Math.ceil(box.offsetHeight * 25.4 / 96);
  box.style.cssText = "";
  const margin = paper === "58" ? 3 : 4;
  page.textContent = `@page { size: ${paper === "58" ? 58 : 80}mm ${mm + margin * 2 + 4}mm; margin: ${margin}mm; }`;
  window.print();
}
