// Order page: the Custom Mini Racquet is the one product for sale. The customer types which racquet they want (any racquet,
// not only one they own); example minis (products with "For sale" off) can be tapped to fill that in ("Make me this one").
// Requires products.js and cart.js loaded first. Reference photos are optional and added at checkout.
(() => {
  const OTHER = "__other";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = s => s.replace(/[<>"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  let qty = 1;

  const product = () => PRODUCTS.find(p => p.requiresPhoto) || PRODUCTS[0];
  const pick = (name, label, list, placeholder, optional = false) => `<label>${label}<select name="${name}">
      ${optional ? `<option value="">Not sure / no overgrip</option>` : ""}${list.map(v => `<option>${esc(v)}</option>`).join("")}<option value="${OTHER}">Other (type it)</option></select>
      <input class="other-input" name="${name}_other" maxlength="40" placeholder="${placeholder}" aria-label="${label}: type your own" hidden></label>`;
  const finishes = () => Object.entries(VARIANTS.finish);

  function drawForm() {
    const p = product(); if (!p) return;
    const keep = Object.fromEntries([...$("order-fields").querySelectorAll("select, input")].map(el => [el.name, el.value]));
    $("order-title").textContent = p.name;
    $("order-fields").innerHTML = `
      ${pick("strings", "String color", VARIANTS.strings, "Type your string color")}
      ${VARIANTS.gripBrand.length ? pick("grip_brand", "Overgrip brand", VARIANTS.gripBrand, "Type your grip brand") : ""}
      ${pick("grip", "Grip color", VARIANTS.grip, "Type your grip color")}
      ${finishes().length > 1 ? `<label>Finish<select name="finish">${finishes().map(([f, x]) => `<option value="${esc(f)}">${esc(f)}${x ? ` (+${money(x)})` : ""}</option>`).join("")}</select></label>` : ""}`;
    for (const [k, v] of Object.entries(keep)) { const el = $("order-fields").querySelector(`[name="${k}"]`); if (el && (el.tagName !== "SELECT" || [...el.options].some(o => o.value === v))) el.value = v; }
    $("order-fields").querySelectorAll("select").forEach(syncOther);
    price();
  }
  function syncOther(sel) {
    const box = $("order-fields").querySelector(`[name="${sel.name}_other"]`);
    if (box) box.hidden = sel.value !== OTHER;
  }
  function price() {
    const p = product(); if (!p) return;
    const extra = VARIANTS.finish[$("order-fields").querySelector("[name=finish]")?.value] || 0;
    $("order-price").textContent = money(p.price + extra);
    $("order-qty").textContent = qty;
    document.querySelectorAll(".free-over").forEach(el => el.textContent = SHIPPING.freeOver.toFixed(0));
  }

  // Photos at the top of the page (files in site/img). Edit this list to change them; the first one is the main photo.
  // Each photo has a full file (src), an 800px copy (mid, for phones) and a small thumbnail; the browser picks src or mid by screen.
  const ORDER_PHOTOS = [
    { src: "img/2026-12-04-order-racquet.jpg", w: 1200, mid: "img/2026-12-07-order-racquet-800.jpg", thumb: "img/2026-12-07-order-racquet-thumb.jpg", alt: "A full-size racquet on a blue court with its matching mini twin keychain beside it" },
    { src: "img/2026-12-02-hero-racquets-tall.jpg", w: 960, mid: "img/2026-12-07-order-racquets-800.jpg", thumb: "img/2026-12-07-order-racquets-thumb.jpg", alt: "Two full-size racquets on a blue court, each with its matching mini twin keychain" },
    { src: "img/2026-12-04-order-twins-1.jpg", w: 1050, mid: "img/2026-12-07-order-twins-800.jpg", thumb: "img/2026-12-07-order-twins-thumb.jpg", alt: "Purple, green and black-and-white mini twin keychains with tennis-ball charms on a blue court" },
    { src: "img/2026-12-04-order-bag-photo-01.jpg", w: 1050, mid: "img/2026-12-07-order-bag-800.jpg", thumb: "img/2026-12-07-order-bag-thumb.jpg", alt: "Mini twin keychains hanging from a tennis backpack on court" },
  ];
  function drawMedia() {
    const pics = ORDER_PHOTOS;
    const main = $("order-main-img");
    const show = i => { const x = pics[i];
      main.srcset = x.mid ? `${x.mid} 800w, ${x.src} ${x.w || 1200}w` : ""; main.sizes = "(min-width: 900px) 640px, 100vw";
      main.src = x.src; main.alt = x.alt; $("order-thumbs").querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-current", k === i)); };
    $("order-thumbs").innerHTML = pics.map((x, i) => `<button type="button" data-i="${i}" aria-label="Show photo ${i + 1} of ${pics.length}"><img src="${esc(x.thumb || x.src)}" alt="" loading="lazy" decoding="async"></button>`).join("");
    $("order-thumbs").onclick = e => { const b = e.target.closest("button[data-i]"); if (b) show(+b.dataset.i); };
    show(0);
  }
  function drawShowcase() {
    $("showcase-section").hidden = !SHOWCASE.length;
    $("showcase-grid").innerHTML = SHOWCASE.map(s => `<figure class="showcase-item">
        <img src="${esc(s.images?.[0] || s.img)}" alt="${esc(s.name)}, a MINI TWIN mini racquet keychain" loading="lazy" decoding="async">
        <figcaption><strong>${esc(s.name)}</strong>${s.brand ? `<span>${esc(s.brand)}</span>` : ""}</figcaption>
        <button type="button" class="btn btn-sm btn-ghost make-this" data-name="${esc(s.name)}">Make me this one</button></figure>`).join("");
  }
  const drawAll = () => { drawForm(); drawMedia(); drawShowcase(); };

  document.addEventListener("DOMContentLoaded", () => {
    drawAll();
    document.addEventListener("catalog:ready", drawAll);
    $("order-fields").addEventListener("change", e => {
      if (e.target.tagName === "SELECT") { syncOther(e.target); if (e.target.value === OTHER) $("order-fields").querySelector(`[name="${e.target.name}_other"]`)?.focus(); }
      price();
    });
    // "Make me this one": fill the racquet box with the example's name and jump back up to the form.
    $("showcase-grid").addEventListener("click", e => {
      const b = e.target.closest(".make-this"); if (!b) return;
      $("order-racquet").value = `Like your "${b.dataset.name}" example`;
      $("order-racquet").removeAttribute("aria-invalid");
      $("order-form").scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => $("order-racquet").focus({ preventScroll: true }), 400);
      toast(`${b.dataset.name} picked. Choose strings and grip, then add to cart.`);
    });
    document.querySelector(".order-qty").addEventListener("click", e => {
      const b = e.target.closest("[data-oq]"); if (!b) return;
      qty = Math.min(20, Math.max(1, qty + Number(b.dataset.oq))); price();
    });
    $("order-form").addEventListener("submit", e => {
      e.preventDefault();
      const p = product(); if (!p) return toast("Please refresh the page and try again");
      const racquet = $("order-racquet").value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
      if (racquet.length < 2) { $("order-racquet").setAttribute("aria-invalid", "true"); toast("Tell us which racquet you want"); $("order-racquet").focus(); return; }
      const o = { racquet }; let missing = null;
      $("order-fields").querySelectorAll("select").forEach(s => {
        if (s.value !== OTHER) { o[s.name] = s.value || null; return; }
        const box = $("order-fields").querySelector(`[name="${s.name}_other"]`), t = clean(box.value);
        if (t) o[s.name] = `Other: ${t}`; else missing = missing || box;
      });
      if (missing) { toast("Please type your color or brand in the box"); missing.focus(); return; }
      if (o.grip_brand === null) delete o.grip_brand;
      Cart.add(p.id, o, qty);
      qty = 1; price(); $("order-racquet").value = "";
      openDrawer(true);
    });
  });
})();
