// Product page (product.html?p=<slug of the product name>, 2026-12-08). Photos, then String color, Grip brand and
// Grip color (the color list follows the brand: that brand's colors + every-brand colors), each with "Other (type it)".
// The Custom Mini Racquet also asks "Which racquet?" and shows the order photos. Requires products.js and cart.js.
(() => {
  const OTHER = "__other";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = s => s.replace(/[<>"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const slug = (new URLSearchParams(location.search).get("p") || "").toLowerCase();
  const isCustom = p => p && p.id === "custom-twin";
  let qty = 1;

  // Photos for the Custom Mini Racquet (files in site/img): full file, an 800px copy for phones, and a thumbnail.
  const CUSTOM_PHOTOS = [
    { src: "img/2026-12-04-order-racquet.jpg", w: 1200, mid: "img/2026-12-07-order-racquet-800.jpg", thumb: "img/2026-12-07-order-racquet-thumb.jpg", alt: "A full-size racquet on a blue court with its matching mini racquet keychain beside it" },
    { src: "img/2026-12-02-hero-racquets-tall.jpg", w: 960, mid: "img/2026-12-07-order-racquets-800.jpg", thumb: "img/2026-12-07-order-racquets-thumb.jpg", alt: "Two full-size racquets on a blue court, each with its matching mini racquet keychain" },
    { src: "img/2026-12-04-order-twins-1.jpg", w: 1050, mid: "img/2026-12-07-order-twins-800.jpg", thumb: "img/2026-12-07-order-twins-thumb.jpg", alt: "Purple, green and black-and-white mini racquet keychains with tennis-ball charms on a blue court" },
    { src: "img/2026-12-04-order-bag-photo-01.jpg", w: 1050, mid: "img/2026-12-07-order-bag-800.jpg", thumb: "img/2026-12-07-order-bag-thumb.jpg", alt: "Mini racquet keychains hanging from a tennis backpack on court" },
  ];

  // No ?p= → the Custom Mini Racquet (old /order links land on the Racquets grid, not here).
  const product = () => slug ? ALL_PRODUCTS.find(p => slugify(p.name) === slug) : ALL_PRODUCTS.find(isCustom);
  const forSale = p => PRODUCTS.some(x => x.id === p.id);
  const field = n => $("pp-fields").querySelector(`[name="${n}"]`);
  const select = (name, label, list, placeholder) => `<label>${label}<select name="${name}">
      ${list.map(v => `<option>${esc(v)}</option>`).join("")}<option value="${OTHER}">Other (type it)</option></select>
      <input class="other-input" name="${name}_other" maxlength="40" placeholder="${placeholder}" aria-label="${label}: type your own" hidden></label>`;
  const finishes = () => Object.entries(VARIANTS.finish);
  function syncOther(sel) {
    const box = $("pp-fields").querySelector(`[name="${sel.name}_other"]`);
    if (box) box.hidden = sel.value !== OTHER;
  }

  // Grip color list for the chosen brand. A typed ("Other") brand gets the every-brand colors.
  const gripList = () => { const b = field("grip_brand")?.value; return !b || b === OTHER ? VARIANTS.grip : gripColors(b); };
  function drawGrip() {
    const box = $("pp-grip"), prev = box.querySelector("select")?.value, typed = box.querySelector("input")?.value || "";
    const list = gripList();
    box.innerHTML = select("grip", "Grip color", list, "Type your grip color");
    const sel = box.querySelector("select");
    if (prev && (prev === OTHER || list.includes(prev))) sel.value = prev;
    else if (!list.length) sel.value = OTHER;
    box.querySelector("input").value = typed;
    syncOther(sel);
  }

  function drawFields() {
    const keep = Object.fromEntries([...$("pp-fields").querySelectorAll("select, input")].map(el => [el.name, el.value]));
    $("pp-fields").innerHTML = `
      ${select("strings", "String color", VARIANTS.strings, "Type your string color")}
      ${VARIANTS.gripBrand.length ? select("grip_brand", "Grip brand", VARIANTS.gripBrand, "Type your grip brand") : ""}
      <div class="pp-grip" id="pp-grip"></div>
      ${finishes().length > 1 ? `<label>Finish<select name="finish">${finishes().map(([f, x]) => `<option value="${esc(f)}">${esc(f)}${x ? ` (+${money(x)})` : ""}</option>`).join("")}</select></label>` : ""}`;
    for (const [k, v] of Object.entries(keep)) {
      const el = field(k);
      if (el && k !== "grip" && (el.tagName !== "SELECT" || [...el.options].some(o => o.value === v))) el.value = v;
    }
    $("pp-fields").querySelectorAll("select").forEach(syncOther);
    drawGrip();
    if (keep.grip && [...field("grip").options].some(o => o.value === keep.grip)) { field("grip").value = keep.grip; field("grip_other").value = keep.grip_other || ""; syncOther(field("grip")); }
    price();
  }

  function price() {
    const p = product(); if (!p) return;
    const unit = p.price + (VARIANTS.finish[field("finish")?.value] || 0);
    $("pp-price").textContent = money(unit);
    $("pp-add-price").textContent = money(unit * qty);
    $("pp-qty").textContent = qty;
    document.querySelectorAll(".free-over").forEach(el => el.textContent = SHIPPING.freeOver.toFixed(0));
  }

  function drawMedia(p) {
    const pics = isCustom(p) ? CUSTOM_PHOTOS
      : ((p.images && p.images.length) ? p.images : [p.img]).filter(Boolean).map((src, i) => ({ src, alt: `${p.name}, handmade mini racquet keychain${i ? ` (photo ${i + 1})` : ""}` }));
    const main = $("pp-main");
    const show = i => { const x = pics[i];
      main.srcset = x.mid ? `${x.mid} 800w, ${x.src} ${x.w || 1200}w` : ""; main.sizes = "(min-width: 900px) 640px, 100vw";
      main.src = x.src; main.alt = x.alt;
      $("pp-thumbs").querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-current", k === i)); };
    $("pp-thumbs").hidden = pics.length < 2;
    $("pp-thumbs").innerHTML = pics.length < 2 ? "" : pics.map((x, i) => `<button type="button" data-i="${i}" aria-label="Show photo ${i + 1} of ${pics.length}"><img src="${esc(x.thumb || x.src)}" alt="" loading="lazy" decoding="async"></button>`).join("");
    $("pp-thumbs").onclick = e => { const b = e.target.closest("button[data-i]"); if (b) show(+b.dataset.i); };
    if (pics.length) show(0);
  }

  function draw() {
    const p = product();
    $("pp-layout").hidden = !p; $("pp-missing").hidden = !!p;
    if (!p) { document.title = "Racquet not found · MINI TWIN"; $("pp-crumb").textContent = "Not found"; return; }
    document.title = `${p.name} · MINI TWIN`;
    $("pp-crumb").textContent = p.name;
    $("pp-name").textContent = p.name;
    $("pp-type").textContent = isCustom(p) ? "Any racquet" : (p.brand || "");
    $("pp-note").textContent = p.note || ""; $("pp-note").hidden = !p.note || isCustom(p);
    $("pp-racquet-box").hidden = !isCustom(p);
    $("pp-photo-note").hidden = !isCustom(p);
    const ok = forSale(p);
    $("pp-add").disabled = !ok; $("pp-add-label").textContent = ok ? "Add to bag" : "Not available right now";
    drawMedia(p); drawFields();
  }

  document.addEventListener("DOMContentLoaded", () => {
    draw();
    document.addEventListener("catalog:ready", draw);
    $("pp-fields").addEventListener("change", e => {
      if (e.target.tagName === "SELECT") {
        syncOther(e.target);
        if (e.target.name === "grip_brand") drawGrip();
        if (e.target.value === OTHER) $("pp-fields").querySelector(`[name="${e.target.name}_other"]`)?.focus();
      }
      price();
    });
    document.querySelector(".pp-card .order-qty").addEventListener("click", e => {
      const b = e.target.closest("[data-pq]"); if (!b) return;
      qty = Math.min(20, Math.max(1, qty + Number(b.dataset.pq))); price();
    });
    $("pp-form").addEventListener("submit", e => {
      e.preventDefault();
      const p = product(); if (!p || !forSale(p)) return toast("This racquet can't be ordered right now");
      const o = {};
      if (isCustom(p)) {
        const racquet = $("pp-racquet").value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
        if (racquet.length < 2) { $("pp-racquet").setAttribute("aria-invalid", "true"); toast("Tell us which racquet you want"); $("pp-racquet").focus(); return; }
        o.racquet = racquet;
      }
      let missing = null;
      $("pp-fields").querySelectorAll("select").forEach(s => {
        if (s.value !== OTHER) { o[s.name] = s.value || null; return; }
        const box = $("pp-fields").querySelector(`[name="${s.name}_other"]`), t = clean(box.value);
        if (t) o[s.name] = `Other: ${t}`; else missing = missing || box;
      });
      if (missing) { toast("Please type your color or brand in the box"); missing.focus(); return; }
      Cart.add(p.id, o, qty);
      qty = 1; price(); if (isCustom(p)) $("pp-racquet").value = "";
      openDrawer(true);
    });
    $("pp-racquet").addEventListener("input", () => $("pp-racquet").removeAttribute("aria-invalid"));
  });
})();
