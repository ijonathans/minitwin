// Product cards. Container: #product-grid with data-mode="featured" | "shop".
const opts = arr => arr.map(v => `<option>${escAttr(v)}</option>`).join("");
const OTHER = "__other";
// A dropdown with an "Other" choice that reveals a text box for the customer's own color/brand.
const pickHTML = (name, label, list, placeholder) => `<label>${label}<select name="${name}">${opts(list)}<option value="${OTHER}">Other (type it)</option></select>
      <input class="other-input" name="${name}_other" maxlength="40" placeholder="${placeholder}" aria-label="${label}: type your own" hidden></label>`;
const cleanOther = s => s.replace(/[<>"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);

const escAttr = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// One photo, or a swipeable slider with arrows + dots when a product has several.
function mediaHTML(p) {
  const pics = (p.images && p.images.length ? p.images : [p.img]).filter(Boolean);
  const alt = i => escAttr(`${p.name} mini racquet keychain${pics.length > 1 ? `, photo ${i + 1} of ${pics.length}` : ""}`);
  const imgs = pics.map((src, i) => `<img src="${escAttr(src)}" alt="${alt(i)}" loading="lazy" draggable="false">`).join("");
  if (pics.length < 2) return `<div class="card-media"><div class="card-slides">${imgs}</div></div>`;
  return `<div class="card-media">
      <div class="card-slides" tabindex="0" aria-label="${escAttr(p.name)} photos, swipe for more">${imgs}</div>
      <button type="button" class="slide-btn prev" aria-label="Previous photo">&#8249;</button>
      <button type="button" class="slide-btn next" aria-label="Next photo">&#8250;</button>
      <div class="slide-dots" aria-hidden="true">${pics.map((_, i) => `<span${i ? "" : ' class="on"'}></span>`).join("")}</div>
    </div>`;
}

// Same full card (description + string/grip pickers) on the home page and the shop page.
function cardHTML(p) {
  const variants = `<div class="variants">
      ${pickHTML("strings", "String color", VARIANTS.strings, "Type a string color")}
      ${VARIANTS.gripBrand.length ? pickHTML("grip_brand", "Grip brand", VARIANTS.gripBrand, "Type a grip brand") : ""}
      ${pickHTML("grip", "Grip color", VARIANTS.grip, "Type a grip color")}
    </div>`;
  return `<article class="card" data-id="${p.id}">
    ${mediaHTML(p)}
    <div class="card-body">
      <span class="card-brand">${escH(typeText(p))}</span>
      <h3 class="card-title">${p.name}</h3>
      ${p.note ? `<p class="notice">${escAttr(p.note)}</p>` : ""}
      ${variants}
      <div class="card-row"><span class="card-price">${money(p.price)}</span>
        <button class="btn btn-sm add-btn">Add to Cart</button></div>
    </div></article>`;
}

document.addEventListener("DOMContentLoaded", () => {
  const grid = document.getElementById("product-grid"); if (!grid) return;
  const full = grid.dataset.mode === "shop";

  const render = brand => {
    const list = PRODUCTS.filter(p => full ? (brand === "All" || typesOf(p).includes(brand)) : p.featured).slice(0, full ? undefined : 6);
    grid.innerHTML = list.map(p => cardHTML(p)).join("");
  };

  const filters = document.getElementById("filters");
  let brand = new URLSearchParams(location.search).get("brand") || "All";
  const draw = () => {
    if (!BRANDS.includes(brand)) brand = "All";
    if (filters) filters.innerHTML = BRANDS.map(b => `<button class="chip" data-brand="${b}" aria-pressed="${b === brand}">${b}</button>`).join("");
    render(brand);
  };
  if (filters) {
    filters.addEventListener("click", e => {
      const b = e.target.dataset.brand; if (!b) return;
      brand = b;
      filters.querySelectorAll(".chip").forEach(c => c.setAttribute("aria-pressed", c.dataset.brand === b));
      history.replaceState(null, "", b === "All" ? location.pathname : `?brand=${b}`);
      render(b);
    });
  }
  draw();
  document.addEventListener("catalog:ready", draw); // re-draw with live prices/products

  grid.addEventListener("change", e => {
    const card = e.target.closest(".card"), p = PRODUCTS.find(x => x.id === card.dataset.id);
    if (!p) return;
    if (e.target.matches(".variants select")) { // show/hide the "type your own" box
      const box = card.querySelector(`[name=${e.target.name}_other]`);
      box.hidden = e.target.value !== OTHER;
      if (!box.hidden) box.focus();
    }
    const extra = VARIANTS.finish[card.querySelector("[name=finish]")?.value] || 0;
    card.querySelector(".card-price").textContent = money(p.price + extra);
  });
  // Photo slider: arrows scroll one photo; dots follow the scroll position.
  grid.addEventListener("click", e => {
    const btn = e.target.closest(".slide-btn"); if (!btn) return;
    const track = btn.parentElement.querySelector(".card-slides");
    track.scrollBy({ left: (btn.classList.contains("next") ? 1 : -1) * track.clientWidth, behavior: "smooth" });
  });
  grid.addEventListener("scroll", e => {
    const track = e.target; if (!track.classList || !track.classList.contains("card-slides")) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    track.parentElement.querySelectorAll(".slide-dots span").forEach((d, k) => d.classList.toggle("on", k === i));
  }, true);
  grid.addEventListener("keydown", e => {
    if (!e.target.classList.contains("card-slides") || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    e.target.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * e.target.clientWidth, behavior: "smooth" });
  });
  grid.addEventListener("click", e => {
    if (!e.target.matches(".add-btn")) return;
    const card = e.target.closest(".card"), o = {};
    let missing = null;
    card.querySelectorAll(".variants select").forEach(s => {
      if (s.value !== OTHER) { o[s.name] = s.value; return; }
      const box = card.querySelector(`[name=${s.name}_other]`), t = cleanOther(box.value);
      if (t) o[s.name] = `Other: ${t}`; else missing = missing || box;
    });
    if (missing) { toast("Please type your color or brand in the box"); missing.focus(); return; }
    Cart.add(card.dataset.id, o);
  });
});
