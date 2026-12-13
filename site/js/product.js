// Product page (product.html?p=<slug of the product name>, 2026-12-08).
// Photos, then the string + grip picker (js/2026-12-10-options-picker.js: Hybrid, string colors, grip brand,
// grip color, Other, finish). The Custom Mini Racquet also asks "Which racquet?" and shows the order photos.
// Requires products.js, cart.js and 2026-12-10-options-picker.js.
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = (new URLSearchParams(location.search).get("p") || "").toLowerCase();
  const isCustom = p => p && p.id === "custom-twin";
  let qty = 1;
  let picker; // string + grip choices (created on DOMContentLoaded)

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
    if (!isCustom(p)) $("pp-match").hidden = true;
    $("pp-photo-note").hidden = !isCustom(p);
    const ok = forSale(p);
    $("pp-add").disabled = !ok; $("pp-add-label").textContent = ok ? "Add to bag" : "Not available right now";
    drawMedia(p); drawFields();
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
    picker = createOptionsPicker($("pp-fields"), { onChange: () => price() });
    draw();
    document.addEventListener("catalog:ready", draw);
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
