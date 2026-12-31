// Product page (product.html?p=<slug of the product name>, 2026-12-08).
// Photos, then the string + grip picker (js/2026-12-10-options-picker.js: Hybrid, string colors, grip brand,
// grip color, Other, finish). The Custom Mini Racquet also asks "Which racquet?" and shows the order photos.
// Racquets listed in js/2026-12-30-color-preview.js also get a live color preview: picking a color shows it on the racquet.
// Requires products.js, cart.js, 2026-12-10-options-picker.js and 2026-12-30-color-preview.js.
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = (new URLSearchParams(location.search).get("p") || "").toLowerCase();
  const isCustom = p => p && p.id === "custom-twin";
  let qty = 1;
  let picker; // string + grip choices (created on DOMContentLoaded)
  let preview = null, previewFor = null, lastPicks = {}; // live color preview (2026-12-30)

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
  const drawFields = () => { picker.draw(); price(); };

  function price() {
    const p = product(); if (!p) return;
    const unit = p.price + picker.extra();
    $("pp-price").textContent = money(unit);
    $("pp-add-price").textContent = money(unit * qty);
    $("pp-qty").textContent = qty;
    // Pair offer (2026-12-22): shown only while one mini pays shipping and two ship free; the numbers follow the live settings.
    const pair = $("pp-pair");
    pair.hidden = !(unit < SHIPPING.freeOver && unit * 2 >= SHIPPING.freeOver && SHIPPING.flat > 0);
    pair.innerHTML = `<strong>One for you, one for your partner.</strong> 1 mini is ${money(unit + SHIPPING.flat)} shipped. 2 are ${money(unit * 2)} with free shipping.`;
    document.querySelectorAll(".free-over").forEach(el => el.textContent = SHIPPING.freeOver.toFixed(0));
  }

  function drawMedia(p) {
    const pics = isCustom(p) ? CUSTOM_PHOTOS
      : ((p.images && p.images.length) ? p.images : [p.img]).filter(Boolean).map((src, i) => ({ src, alt: `${p.name}, handmade mini racquet keychain${i ? ` (photo ${i + 1})` : ""}` }));
    const main = $("pp-main"), hasPreview = !!COLOR_PREVIEWS[p.id];
    if (previewFor !== p.id) { preview = null; previewFor = p.id; showPreview(false); }
    const show = i => { const x = pics[i]; keepPlace(() => showPreview(false));
      main.srcset = x.mid ? `${x.mid} 800w, ${x.src} ${x.w || 1200}w` : ""; main.sizes = "(min-width: 900px) 640px, 100vw";
      main.src = x.src; main.alt = x.alt;
      $("pp-thumbs").querySelectorAll("button").forEach(b => b.setAttribute("aria-current", b.dataset.i === String(i))); };
    const few = pics.length < 2 && !hasPreview;
    $("pp-thumbs").hidden = few;
    $("pp-thumbs").innerHTML = few ? "" : pics.map((x, i) => `<button type="button" data-i="${i}" aria-label="Show photo ${i + 1} of ${pics.length}"><img src="${esc(x.thumb || x.src)}" alt="" loading="lazy" decoding="async"></button>`).join("")
      + (hasPreview ? `<button type="button" class="pp-thumb-preview" data-preview aria-label="Show the color preview"><img src="${COLOR_PREVIEWS[p.id].dir}thumb.webp" alt="" decoding="async"><span>Preview</span></button>` : "");
    $("pp-thumbs").onclick = e => { const b = e.target.closest("button[data-i]"); if (b) return show(+b.dataset.i); if (e.target.closest("[data-preview]")) openPreview(); };
    if (previewOn()) { showPreview(true); openPreview(); } else if (pics.length) show(0);
  }

  // ---- Live color preview (2026-12-30) ----
  const previewOn = () => !$("pp-preview").hidden;
  function showPreview(on) {
    $("pp-preview").hidden = $("pp-preview-note").hidden = !on; $("pp-main").hidden = on;
    $("pp-layout").classList.toggle("has-preview", on);
    if (on) $("pp-thumbs").querySelectorAll("button").forEach(b => b.setAttribute("aria-current", "preview" in b.dataset));
  }
  // What's picked now, for each part: { name, typed, hex }. hex null = not picked yet, or typed by the customer ("Other"): it stays white.
  function picks() {
    const s = picker.state, hybrid = s.strings === HYBRID;
    const one = (field, kind, brand) => { const v = s[field], typed = v === "__other"; return { name: typed ? "" : v, typed, hex: v && !typed ? swatchHex(kind, v, brand) : null }; };
    return { main: one(hybrid ? "mains" : "strings", "strings"), cross: one(hybrid ? "crosses" : "strings", "strings"), grip: one("grip", "grip", s.grip_brand),
      ...(GROMMETS[product().id] ? { grom: { name: s.grommet, typed: false, hex: GROMMETS[product().id][s.grommet] || null } } : {}) };
  }
  async function openPreview() {
    const id = product().id, c = lastPicks = picks();
    preview ||= createColorPreview($("pp-preview"), COLOR_PREVIEWS[id]);
    const ok = await preview.set({ main: c.main.hex, cross: c.cross.hex, grip: c.grip.hex, band: bandColor(COLOR_PREVIEWS[id], picker.state.grip_brand), grom: c.grom?.hex || "#2c2d35" });
    if (!ok || previewFor !== id || c !== lastPicks) return; // couldn't load (the photo stays), or a newer pick is on its way
    const say = x => x.typed ? "your own color" : x.name || "not picked yet";
    $("pp-preview").setAttribute("aria-label", `3D render of ${product().name}. Mains: ${say(c.main)}. Crosses: ${say(c.cross)}. Grip: ${say(c.grip)}.${c.grom ? ` Grommets: ${say(c.grom)}.` : ""}`);
    keepPlace(() => { // the note can take a second line
      $("pp-preview-typed").textContent = Object.values(c).some(x => x.typed) ? " We match your typed color by hand." : "";
      if (!previewOn()) showPreview(true);
    });
  }
  // The picture changes height on phones: keep the color that was just tapped where it was, and below the pinned picture.
  function keepPlace(change) {
    const el = document.activeElement?.closest?.("#pp-fields .sw-group"), y = el && el.getBoundingClientRect().top;
    change(); if (!el) return;
    scrollBy({ top: el.getBoundingClientRect().top - y, behavior: "instant" });
    const pic = $("pp-preview").parentElement, gap = el.getBoundingClientRect().top - pic.getBoundingClientRect().bottom - 14;
    if (previewOn() && getComputedStyle(pic).position === "sticky" && gap < 0) scrollBy({ top: gap, behavior: "smooth" });
  }
  // After every change in the picker: a newly picked color opens the preview; anything else only refreshes it when it's open.
  function picksChanged() {
    const p = product(); if (!p || !COLOR_PREVIEWS[p.id]) return;
    const c = picks(), fresh = Object.keys(c).some(k => c[k].hex && c[k].hex !== lastPicks[k]?.hex);
    if (fresh || previewOn()) openPreview(); else lastPicks = c;
  }

  // Product details for Google (2026-12-22): name, photos, price, stock, shipping and returns as schema.org JSON-LD.
  // Built from the live catalog and settings, so it always matches the page. No ratings until product pages show real reviews.
  function productData(p, ok) {
    const abs = u => new URL(u, location.origin + "/").href;
    const photos = (isCustom(p) ? CUSTOM_PHOTOS.map(x => x.src) : (p.images && p.images.length) ? p.images : [p.img]).filter(Boolean).map(abs);
    const us = { "@type": "DefinedRegion", addressCountry: "US" };
    const url = `${location.origin}/product?p=${encodeURIComponent(slugify(p.name))}`;
    const data = {
      "@context": "https://schema.org", "@type": "Product",
      name: isCustom(p) ? "Custom Mini Tennis Racquet Keychain" : `${p.name} Mini Tennis Racquet Keychain`,
      description: isCustom(p) ? "Handmade mini tennis racquet keychain made to match any racquet you choose, with your string color, grip brand and grip color."
        : `${p.note ? p.note + " " : ""}Handmade mini tennis racquet keychain with real strings and a wrapped grip.`,
      image: photos, url, brand: { "@type": "Brand", name: "MINI TWIN" },
      offers: { "@type": "Offer", url, price: p.price.toFixed(2), priceCurrency: "USD", itemCondition: "https://schema.org/NewCondition",
        availability: `https://schema.org/${ok ? "InStock" : "OutOfStock"}`, seller: { "@type": "Organization", name: "MINI TWIN" },
        shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: us,
          shippingRate: { "@type": "MonetaryAmount", value: (p.price >= SHIPPING.freeOver ? 0 : SHIPPING.flat).toFixed(2), currency: "USD" } },
        hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: "US", returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" } },
    };
    let el = $("pp-data");
    if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = "pp-data"; document.head.append(el); }
    el.textContent = JSON.stringify(data);
  }

  function draw() {
    const p = product();
    $("pp-layout").hidden = !p; $("pp-missing").hidden = !!p; $("pp-layout").classList.remove("is-loading");
    if (!p) { document.title = "Racquet not found · MINI TWIN"; $("pp-crumb").textContent = "Not found"; return; }
    document.title = `${p.name} · MINI TWIN`;
    $("pp-crumb").textContent = p.name;
    $("pp-name").textContent = p.name;
    $("pp-type").textContent = isCustom(p) ? "Any racquet" : typeText(p);
    $("pp-note").textContent = p.note || ""; $("pp-note").hidden = !p.note || isCustom(p);
    $("pp-racquet-box").hidden = !isCustom(p);
    if (!isCustom(p)) $("pp-match").hidden = true;
    $("pp-photo-note").hidden = !isCustom(p);
    const ok = forSale(p);
    $("pp-add").disabled = !ok; $("pp-add-label").textContent = ok ? "Add to bag" : "Not available right now";
    drawMedia(p); drawFields(); productData(p, ok);
  }

  // Ask for whatever is missing, one thing at a time, and point at it.
  function need(msg, el) { toast(msg); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus({ preventScroll: true }), 300); } }

  // "We already make this one": the Custom "Which racquet?" text names a ready-made racquet's hidden keyword (2026-12-13).
  function matchHint() {
    const box = $("pp-match"), p = product(); if (!box) return;
    const hits = p && isCustom(p) ? productsNamedIn($("pp-racquet").value).slice(0, 2) : [];
    box.hidden = !hits.length;
    box.innerHTML = hits.length ? `We already make this one: ${hits.map(h => `<a href="product.html?p=${encodeURIComponent(slugify(h.name))}">${escH(h.name)} →</a>`).join(" or ")}` : "";
  }
  document.addEventListener("DOMContentLoaded", () => {
    picker = createOptionsPicker($("pp-fields"), { onChange: () => { price(); picksChanged(); }, productId: () => product()?.id });
    $("pp-see-photos").addEventListener("click", () => $("pp-thumbs").querySelector("[data-i]")?.click()); // under the 3D preview
    // Wait for the live list so an old photo never flashes first (2026-12-24). The Custom page's photos are the site's own files, so it can draw at once.
    if (!slug || slug === "custom-mini-racquet") draw();
    whenCatalog(draw);
    document.querySelector(".pp-card .order-qty").addEventListener("click", e => {
      const b = e.target.closest("[data-pq]"); if (!b) return;
      qty = Math.min(20, Math.max(1, qty + Number(b.dataset.pq))); price();
    });
    $("pp-form").addEventListener("submit", e => {
      e.preventDefault();
      const p = product(); if (!p || !forSale(p)) return toast("This racquet can't be ordered right now");
      let racquet = null;
      if (isCustom(p)) {
        racquet = $("pp-racquet").value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
        if (racquet.length < 2) { $("pp-racquet").setAttribute("aria-invalid", "true"); return need("Tell us which racquet you want", $("pp-racquet")); }
      }
      const o = picker.collect(need); if (!o) return;
      if (racquet) o.racquet = racquet;
      Cart.add(p.id, o, qty);
      qty = 1; price(); if (isCustom(p)) $("pp-racquet").value = "";
      openDrawer(true);
    });
    $("pp-racquet").addEventListener("input", () => { $("pp-racquet").removeAttribute("aria-invalid"); matchHint(); });
    // From the Racquets search: product.html?p=custom-mini-racquet&racquet=<what they searched> (2026-12-13)
    const asked = new URLSearchParams(location.search).get("racquet");
    if (asked && !$("pp-racquet").value) { $("pp-racquet").value = asked.replace(/[<>]/g, "").slice(0, 100); matchHint(); }
    document.addEventListener("catalog:ready", matchHint);
  });
})();
