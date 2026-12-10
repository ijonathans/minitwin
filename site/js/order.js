// Racquets page (order.html, 2026-12-08): a card per visible product from Admin → Products, in its Order, Custom Mini
// Racquet first. Each card: photo (opens product.html?p=<slug of the name>; no visible name), type, price and a button:
//  - models: "Add to cart" opens a window (2026-12-10) with the string + grip picker (js/2026-12-10-options-picker.js),
//    how many and "Add to bag"; once added, the window closes and the cart drawer opens.
//  - Custom Mini Racquet: "Choose racquet" (its page asks which racquet they want).
// Requires products.js, cart.js and 2026-12-10-options-picker.js.
(() => {
  const grid = document.getElementById("store-grid");
  if (!grid) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isCustom = p => p.id === "custom-twin";
  const forSale = p => PRODUCTS.some(x => x.id === p.id);
  function draw() {
    const list = [...ALL_PRODUCTS].sort((a, b) => isCustom(b) - isCustom(a));
    grid.innerHTML = list.map((p, i) => {
      const src = (p.images && p.images[0]) || p.img, href = `product.html?p=${encodeURIComponent(slugify(p.name))}`;
      const btn = isCustom(p) ? `<a class="btn btn-sm store-btn" href="${href}">Choose racquet</a>`
        : forSale(p) ? `<button type="button" class="btn btn-sm btn-ghost store-btn" data-add="${esc(p.id)}" aria-haspopup="dialog">Add to cart</button>`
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

  // ---- "Add to cart" window ----
  const dlg = document.createElement("dialog");
  dlg.className = "pick-modal";
  dlg.setAttribute("aria-labelledby", "pm-name");
  dlg.innerHTML = `<form class="pm-card" method="dialog" novalidate>
      <div class="pm-head">
        <img class="pm-photo" id="pm-photo" alt="" width="160" height="200">
        <div class="pm-title"><span class="card-brand" id="pm-type"></span><h2 id="pm-name"></h2>
          <a class="pm-link" id="pm-link" href="#">See photos and details</a></div>
        <button type="button" class="icon-btn pm-close" aria-label="Close">✕</button>
      </div>
      <div class="pm-body"><div class="variants order-fields" id="pm-fields"></div></div>
      <div class="pm-foot">
        <div class="order-qty"><span>How many?</span>
          <div class="qty"><button type="button" data-mq="-1" aria-label="One fewer">−</button><span id="pm-qty" aria-live="polite">1</span><button type="button" data-mq="1" aria-label="One more">+</button></div></div>
        <p class="pm-msg" id="pm-msg" role="alert" hidden></p>
        <button class="btn pp-add" id="pm-add" value="add"><span>Add to bag</span><span id="pm-add-price"></span></button>
      </div>
    </form>`;
  const $ = id => dlg.querySelector(`#${id}`);
  let current = null, qty = 1, picker = null;
  const price = () => {
    if (!current) return;
    $("pm-qty").textContent = qty;
    $("pm-add-price").textContent = money((current.price + picker.extra()) * qty);
  };
  // The window sits above the page's toast, so the "Pick a …" message shows inside it.
  function need(msg, el) { const m = $("pm-msg"); m.textContent = msg; m.hidden = false; if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus({ preventScroll: true }), 300); } }
  function open(id) {
    const p = PRODUCTS.find(x => x.id === id); if (!p) return;
    if (!picker || current?.id !== p.id) { if (picker) picker.reset(); qty = 1; }
    current = p;
    $("pm-photo").src = (p.images && p.images[0]) || p.img || "";
    $("pm-type").textContent = p.brand || "";
    $("pm-name").textContent = p.name;
    $("pm-link").href = `product.html?p=${encodeURIComponent(slugify(p.name))}`;
    picker.draw(); price(); $("pm-msg").hidden = true;
    dlg.showModal();
    dlg.querySelector(".pm-body").scrollTop = 0;
    $("pm-name").focus?.();
  }
  const close = () => dlg.close();

  document.addEventListener("DOMContentLoaded", () => {
    document.body.append(dlg);
    picker = createOptionsPicker($("pm-fields"), { onChange: () => { $("pm-msg").hidden = true; price(); } });
    $("pm-name").tabIndex = -1;
    dlg.querySelector(".pm-close").addEventListener("click", close);
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); }); // tap outside the card
    dlg.querySelector(".pm-foot .qty").addEventListener("click", e => {
      const b = e.target.closest("[data-mq]"); if (!b) return;
      qty = Math.min(20, Math.max(1, qty + Number(b.dataset.mq))); price();
    });
    dlg.querySelector("form").addEventListener("submit", e => {
      e.preventDefault();
      if (!current || !forSale(current)) return toast("This racquet can't be ordered right now");
      const o = picker.collect(need); if (!o) return;
      Cart.add(current.id, o, qty);
      picker.reset(); qty = 1; current = null;
      close(); openDrawer(true);
    });
    document.addEventListener("catalog:ready", () => { if (dlg.open) { picker.draw(); price(); } });
  });

  draw();
  document.addEventListener("catalog:ready", draw);
  grid.addEventListener("click", e => {
    const b = e.target.closest("[data-add]"); if (!b) return;
    open(b.dataset.add);
  });
})();
