// Aqiq Tech POS: flow.js, the cashier steps on a phone or handheld:
//   1) menu (full screen)  ->  Next  ->  2) review the order  ->  Pay  ->  3) payment
// Load it in index.html after changes.js and soldout.js. Wide screens keep the menu and order side by side.
(() => {
  const pos = $("view-pos"), side = document.querySelector(".cart-side");
  const small = matchMedia("(max-width: 860px)");
  const editing = () => !document.querySelector(".edit-box")?.classList.contains("hidden"); // changes.js: changing a paid order
  let review = false, wasEditing = false;

  // ---------- step 1: the bar under the menu ----------
  const bar = document.createElement("div");
  bar.className = "next-bar";
  bar.innerHTML = `<div><span class="muted small" id="nb-count">0 items</span><b id="nb-total"></b></div>
    <button type="button" class="btn primary big" id="nb-next" disabled>Next · التالي ›</button>`;
  document.querySelector(".menu-side").append(bar);

  // ---------- step 2: the title of the review page ----------
  const head = document.createElement("div");
  head.className = "review-head";
  head.innerHTML = `<button type="button" class="btn" id="rv-back">‹ Add more · إضافة</button><b>Review · مراجعة</b>`;
  side.prepend(head);

  function go(toReview) {
    review = toReview;
    pos.classList.toggle("reviewing", review);
    if (review) side.scrollTop = 0;
  }
  $("nb-next").onclick = () => go(true);
  $("rv-back").onclick = () => go(false);
  // Android back button: from the review page to the menu. True when it did something.
  window.posBack = () => {
    if (!review || !small.matches || pos.classList.contains("hidden")) return false;
    go(false);
    return true;
  };

  // how many of each item are already in the order, shown on its card
  function drawCounts() {
    const n = {};
    S.cart.forEach((l) => (n[l.product.id] = (n[l.product.id] || 0) + l.qty));
    $("products").querySelectorAll(".product[data-id], .size").forEach((b) => {
      b.querySelector(".in-cart")?.remove();
      if (n[b.dataset.id]) b.insertAdjacentHTML("beforeend", `<span class="in-cart">${n[b.dataset.id]}</span>`);
    });
  }

  const products = renderProducts, totals = renderTotals;
  renderProducts = function () { products(); drawCounts(); };
  // runs after every change to the order
  renderTotals = function () {
    totals();
    const edit = editing(), count = S.cart.reduce((s, l) => s + l.qty, 0);
    $("nb-count").textContent = edit ? "Changing a paid order" : count === 1 ? "1 item" : `${count} items`;
    $("nb-total").textContent = $("t-total").textContent;
    $("nb-next").disabled = !count && !edit;
    if (edit && !wasEditing) go(true);           // show the items that can be returned
    else if (!edit && !count) go(false);         // paid, cleared or emptied: back to the menu
    wasEditing = edit;
    drawCounts();
  };
})();
