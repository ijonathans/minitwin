// Product page (product.html?p=<slug of the product name>, 2026-12-08).
// Photos, then:
//   String color: swatches in the real string colors (product_options.hex), plus "Other" (type it)
//   Grip brand:   dropdown that starts empty ("Choose a grip brand"), plus "Other" (type it)
//   Grip color:   swatches for the chosen brand only (shown once a brand is picked), plus "Other";
//                 a typed ("Other") brand gets a text box for its color
// The Custom Mini Racquet also asks "Which racquet?" and shows the order photos. Requires products.js and cart.js.
(() => {
  const OTHER = "__other";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = s => String(s || "").replace(/[<>"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const slug = (new URLSearchParams(location.search).get("p") || "").toLowerCase();
  const isCustom = p => p && p.id === "custom-twin";
  let qty = 1;
  // The customer's choices; the form is drawn from this, so redraws (live catalog arriving) keep them.
  const state = { strings: "", strings_other: "", grip_brand: "", grip_brand_other: "", grip: "", grip_other: "", finish: "Standard" };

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
  const finishes = () => Object.entries(VARIANTS.finish);
  const hasBrands = () => VARIANTS.gripBrand.length > 0;

  // ---- swatches ----
  const okHex = h => /^(#[0-9a-f]{3,8})(,#[0-9a-f]{3,8})?$|^clear$/i.test(h || "") ? h : null;
  const dotStyle = h => { if (!h || h === "clear") return ""; const [a, b] = h.split(","); return b ? `background:linear-gradient(135deg,${a} 50%,${b} 50%)` : `background:${a}`; };
  function swatches(name, list, kind, brand, label) {
    const cur = state[name];
    return `<div class="sw-row" role="radiogroup" aria-label="${label}">
      ${list.map(v => { const h = okHex(swatchHex(kind, v, brand));
        return `<label class="sw${h === "clear" ? " sw-clear" : ""}" title="${esc(v)}"><input type="radio" name="${name}" value="${esc(v)}"${cur === v ? " checked" : ""}>${h
          ? `<span class="sw-dot" style="${dotStyle(h)}"></span><span class="visually-hidden">${esc(v)}</span>` : `<span class="sw-text">${esc(v)}</span>`}</label>`; }).join("")}
      <label class="sw sw-other" title="Other (type it)"><input type="radio" name="${name}" value="${OTHER}"${cur === OTHER ? " checked" : ""}><span class="sw-dot" aria-hidden="true">+</span><span class="sw-other-text">Other</span></label>
    </div>`;
  }
  const pickText = name => state[name] === OTHER ? (clean(state[`${name}_other`]) || "Other (type it below)") : (state[name] || "choose one");

  // Grip colors for the chosen brand. A typed ("Other") brand, or no brands at all, gets the every-brand colors.
  const gripList = () => (!hasBrands() || state.grip_brand === OTHER) ? VARIANTS.grip : gripColors(state.grip_brand);

  function drawGrip() {
    const box = $("sw-grip");
    if (hasBrands() && !state.grip_brand) { box.hidden = true; box.innerHTML = ""; return; }
    const list = gripList();
    if (state.grip && state.grip !== OTHER && !list.includes(state.grip)) state.grip = "";
    if (!list.length) state.grip = OTHER; // nothing listed (e.g. a typed brand): the customer types the color
    box.hidden = false;
    box.innerHTML = `<legend>Grip color: <span class="sw-pick" id="pick-grip"></span></legend>
      ${list.length ? swatches("grip", list, "grip", state.grip_brand, "Grip color") : ""}
      <input class="other-input" name="grip_other" maxlength="40" placeholder="Type your grip color" aria-label="Grip color: type your own" value="${esc(state.grip_other)}">`;
  }

  function sync() {
    const show = (n, on) => { const el = field(n); if (el) el.hidden = !on; };
    show("strings_other", state.strings === OTHER);
    show("grip_brand_other", state.grip_brand === OTHER);
    show("grip_other", state.grip === OTHER);
    if ($("pick-strings")) $("pick-strings").textContent = pickText("strings");
    if ($("pick-grip")) $("pick-grip").textContent = pickText("grip");
  }

  function drawFields() {
    $("pp-fields").innerHTML = `
      <fieldset class="sw-group" id="sw-strings"><legend>String color: <span class="sw-pick" id="pick-strings"></span></legend>
        ${swatches("strings", VARIANTS.strings, "strings", null, "String color")}
        <input class="other-input" name="strings_other" maxlength="40" placeholder="Type your string color" aria-label="String color: type your own" value="${esc(state.strings_other)}">
      </fieldset>
      ${hasBrands() ? `<label>Grip brand<select name="grip_brand">
          <option value="">Choose a grip brand</option>${VARIANTS.gripBrand.map(b => `<option${state.grip_brand === b ? " selected" : ""}>${esc(b)}</option>`).join("")}
          <option value="${OTHER}"${state.grip_brand === OTHER ? " selected" : ""}>Other (type it)</option></select>
        <input class="other-input" name="grip_brand_other" maxlength="40" placeholder="Type your grip brand" aria-label="Grip brand: type your own" value="${esc(state.grip_brand_other)}"></label>` : ""}
      <fieldset class="sw-group" id="sw-grip" hidden></fieldset>
      ${finishes().length > 1 ? `<label>Finish<select name="finish">${finishes().map(([f, x]) => `<option value="${esc(f)}"${state.finish === f ? " selected" : ""}>${esc(f)}${x ? ` (+${money(x)})` : ""}</option>`).join("")}</select></label>` : ""}`;
    if (state.strings && state.strings !== OTHER && !VARIANTS.strings.includes(state.strings)) state.strings = "";
    if (state.grip_brand && state.grip_brand !== OTHER && !VARIANTS.gripBrand.includes(state.grip_brand)) state.grip_brand = "";
    drawGrip(); sync(); price();
  }

  function price() {
    const p = product(); if (!p) return;
    const unit = p.price + (VARIANTS.finish[state.finish] || 0);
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

  // Ask for whatever is missing, one thing at a time, and point at it.
  function need(msg, el) { toast(msg); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus({ preventScroll: true }), 300); } }

  document.addEventListener("DOMContentLoaded", () => {
    draw();
    document.addEventListener("catalog:ready", draw);
    $("pp-fields").addEventListener("change", e => {
      const t = e.target, n = t.name;
      if (t.type === "radio") state[n] = t.value;
      else if (n === "grip_brand") { state.grip_brand = t.value; state.grip = ""; drawGrip(); }
      else if (n === "finish") state.finish = t.value;
      sync(); price();
      if (t.value === OTHER) field(`${n}_other`)?.focus();
      if (n === "grip_brand" && t.value && t.value !== OTHER) $("sw-grip").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    $("pp-fields").addEventListener("input", e => { const n = e.target.name; if (/_other$/.test(n)) { state[n] = e.target.value; sync(); } });
    document.querySelector(".pp-card .order-qty").addEventListener("click", e => {
      const b = e.target.closest("[data-pq]"); if (!b) return;
      qty = Math.min(20, Math.max(1, qty + Number(b.dataset.pq))); price();
    });
    $("pp-form").addEventListener("submit", e => {
      e.preventDefault();
      const p = product(); if (!p || !forSale(p)) return toast("This racquet can't be ordered right now");
      const o = { finish: state.finish || "Standard" };
      if (isCustom(p)) {
        const racquet = $("pp-racquet").value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
        if (racquet.length < 2) { $("pp-racquet").setAttribute("aria-invalid", "true"); return need("Tell us which racquet you want", $("pp-racquet")); }
        o.racquet = racquet;
      }
      const pick = (name, label) => {
        if (!state[name]) return need(`Pick a ${label}`, $("pp-fields").querySelector(`[name="${name}"]`)), null;
        if (state[name] !== OTHER) return state[name];
        const t = clean(state[`${name}_other`]);
        return t ? `Other: ${t}` : (need(`Type your ${label}`, field(`${name}_other`)), null);
      };
      o.strings = pick("strings", "string color"); if (!o.strings) return;
      if (hasBrands()) { o.grip_brand = pick("grip_brand", "grip brand"); if (!o.grip_brand) return; }
      o.grip = pick("grip", "grip color"); if (!o.grip) return;
      Cart.add(p.id, o, qty);
      qty = 1; price(); if (isCustom(p)) $("pp-racquet").value = "";
      openDrawer(true);
    });
    $("pp-racquet").addEventListener("input", () => $("pp-racquet").removeAttribute("aria-invalid"));
  });
})();
