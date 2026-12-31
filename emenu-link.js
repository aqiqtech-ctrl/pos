// Aqiq Tech POS: emenu-link.js, the customer e-menu link and QR code of each branch.
// Shown on the Branches page of the management portal. Load it after admin.js.
(() => {
  const linkOf = (b) => `${location.origin}/menu.html?b=${b.id}`;
  const branches = VIEWS.branches;
  VIEWS.branches = async () => {
    await branches();
    if (A.biz.currency !== "SAR") return; // online payment works in Saudi Arabia only
    const list = A.branches.filter((b) => b.is_active);
    const box = document.createElement("div");
    box.innerHTML = `<h3 style="margin-top:28px">Customer e-menu · المنيو الإلكتروني</h3>
      <p class="muted small">Send the link on WhatsApp or Instagram, or put the QR code on the tables. Each branch has its own.</p>
      ${list.map((b) => `<div class="panel" style="margin-bottom:12px;display:flex;gap:16px;flex-wrap:wrap;align-items:center">
        <div style="width:120px;background:#fff;border-radius:8px;flex:none">${qrSvg(linkOf(b))}</div>
        <div style="flex:1;min-width:220px"><b>${esc(b.name)}</b>
          <div class="small" style="overflow-wrap:anywhere;margin:4px 0 10px"><a href="${esc(linkOf(b))}" target="_blank" rel="noopener">${esc(linkOf(b))}</a></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" data-copy="${b.id}">Copy link</button>
            <button class="btn" data-print="${b.id}">Print QR</button>
            <button class="btn" data-png="${b.id}">Download QR</button></div></div></div>`).join("")}`;
    $("main").append(box);
    const on = (k, fn) => box.querySelectorAll(`[data-${k}]`).forEach((x) => (x.onclick = () => run(() => fn(list.find((b) => b.id === x.dataset[k])))));
    on("copy", async (b) => {
      try { await navigator.clipboard.writeText(linkOf(b)); toast("Link copied"); }
      catch { prompt("Copy this link:", linkOf(b)); }
    });
    on("print", (b) => print(b));
    on("png", (b) => download(b));
  };

  // an A5 sheet for the counter or a table
  function print(b) {
    let sheet = $("receipt");
    if (!sheet) { sheet = document.createElement("div"); sheet.id = "receipt"; document.body.append(sheet); }
    let page = $("receipt-page");
    if (!page) { page = document.createElement("style"); page.id = "receipt-page"; document.head.append(page); }
    page.textContent = "@page { size: A5 portrait; margin: 12mm; } #receipt { width: auto !important; max-width: none !important; }";
    sheet.innerHTML = `<div style="text-align:center;color:#000;font-family:Inter,'IBM Plex Sans Arabic',sans-serif">
      <div style="font-size:30px;font-weight:700">${esc(A.biz.name_ar || A.biz.name)}</div>
      ${A.biz.name_ar ? `<div style="font-size:20px">${esc(A.biz.name)}</div>` : ""}
      <div style="width:95mm;margin:8mm auto">${qrSvg(linkOf(b))}</div>
      <div style="font-size:26px;font-weight:700" dir="rtl">امسح الرمز وشاهد المنيو</div>
      <div style="font-size:20px">Scan to see the menu and order</div></div>`;
    addEventListener("afterprint", () => { sheet.innerHTML = ""; page.textContent = ""; }, { once: true });
    window.print();
  }

  function download(b) {
    const qr = qrcode(0, "M");
    qr.addData(linkOf(b)); qr.make();
    const n = qr.getModuleCount(), s = Math.floor(1000 / (n + 8)), c = document.createElement("canvas");
    c.width = c.height = s * (n + 8);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `emenu-qr-${b.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.png`;
    a.click();
  }
})();
