// Racquets page (order.html, 2026-12-08): a card per visible product from Admin → Products, in its Order, Custom Mini
// Racquet first. Each card: photo (opens product.html?p=<slug of the name>; no visible name), type, price and a button:
//  - models: "Add to cart" with the standard choices (first string color, first grip brand, first grip color for that
//    brand); the cart drawer opens so the customer sees what was picked and can remove it or tap through to change it.
//  - Custom Mini Racquet: "Choose racquet" (its page asks which racquet they want).
// Requires products.js and cart.js.
(() => {
  const grid = document.getElementById("store-grid");
  if (!grid) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isCustom = p => p.id === "custom-twin";
  const forSale = p => PRODUCTS.some(x => x.id === p.id);
  const defaults = () => {
    const grip_brand = VARIANTS.gripBrand[0] || null;
    return { strings: VARIANTS.strings[0], grip_brand, grip: gripColors(grip_brand)[0] || VARIANTS.grip[0] };
  };
  function draw() {
    const list = [...ALL_PRODUCTS].sort((a, b) => isCustom(b) - isCustom(a));
    grid.innerHTML = list.map((p, i) => {
      const src = (p.images && p.images[0]) || p.img, href = `product.html?p=${encodeURIComponent(slugify(p.name))}`;
      const btn = isCustom(p) ? `<a class="btn btn-sm store-btn" href="${href}">Choose racquet</a>`
        : forSale(p) ? `<button type="button" class="btn btn-sm btn-ghost store-btn" data-add="${esc(p.id)}">Add to cart</button>`
        : `<button type="button" class="btn btn-sm btn-ghost store-btn" disabled>Not available</button>`;
      return `<article class="store-card">
        <a class="store-tile" href="${href}">
          <img src="${esc(src)}" alt="${esc(p.name)}, handmade mini racquet keychain" loading="${i < 4 ? "eager" : "lazy"}" decoding="async" width="800" height="1000"></a>
        <div class="store-info">
          <div class="store-meta"><span>${esc(isCustom(p) ? "Any racquet" : p.brand || "")}</span><strong>${money(p.price)}</strong></div>
        </div>
        ${btn}
      </article>`;
    }).join("");
  }
  draw();
  document.addEventListener("catalog:ready", draw);
  grid.addEventListener("click", e => {
    const b = e.target.closest("[data-add]"); if (!b) return;
    Cart.add(b.dataset.add, defaults(), 1);
    openDrawer(true);
  });
})();
