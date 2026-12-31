// Cart state + drawer. Requires products.js loaded first.
// Option values are a listed label, or "Other: <text>" when the customer typed their own.
// Strings can also be a hybrid: "Hybrid: Black mains / White crosses" (see products.js).
const isOther = v => typeof v === "string" && /^Other: \S/.test(v);
const okOpt = (list, v) => list.includes(v) || isOther(v);
const showOpt = v => isOther(v) ? `${v.slice(7)} (custom)` : /^Hybrid: /.test(v || "") ? `Hybrid, ${v.slice(8)}` : v; // "Hybrid, Black mains / White crosses"
// Partner-shop QR links (?store=slug, remembered 30 days) and thank-you code links (?code=TWIN-XXXXX).
const STORE_KEY = "minitwin-store", CODE_KEY = "minitwin-code", STORE_DAYS = 30;
const landing = (() => {
  const q = new URLSearchParams(location.search);
  const store = (q.get("store") || "").trim().toLowerCase(), code = (q.get("code") || "").trim().toUpperCase();
  try {
    if (/^[a-z0-9][a-z0-9-]{1,39}$/.test(store)) localStorage.setItem(STORE_KEY, JSON.stringify({ slug: store, at: Date.now() }));
    if (/^[A-Z0-9-]{4,20}$/.test(code)) localStorage.setItem(CODE_KEY, code);
  } catch {}
  if (q.has("store") || q.has("code")) {
    q.delete("store"); q.delete("code");
    history.replaceState(null, "", location.pathname + (q.toString() ? `?${q}` : "") + location.hash);
  }
  return { code: /^[A-Z0-9-]{4,20}$/.test(code) ? code : null };
})();
const storeRef = () => {
  try { const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); return s && Date.now() - s.at < STORE_DAYS * 864e5 ? s.slug : null; }
  catch { return null; }
};
const savedCode = () => { try { return localStorage.getItem(CODE_KEY); } catch { return null; } };

const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const Cart = {
  key: "minitwin-cart",
  items: JSON.parse(localStorage.getItem("minitwin-cart") || "[]"),
  save() { localStorage.setItem(this.key, JSON.stringify(this.items)); this.render(); },
  add(id, opts = {}, qty = 1) {
    const p = PRODUCTS.find(x => x.id === id); if (!p) return;
    const o = { racquet: (opts.racquet || "").trim().slice(0, 100) || null, strings: opts.strings || VARIANTS.strings[0], grip_brand: opts.grip_brand || VARIANTS.gripBrand[0] || null,
                grip: opts.grip || VARIANTS.grip[0], finish: opts.finish || "Standard" };
    const key = `${id}|${o.racquet || ""}|${o.strings}|${o.grip_brand}|${o.grip}|${o.finish}`;
    if (p.requiresPhoto) { // each add = its own line + racquet photo; use + on that line for identical twins of the same racquet
      this.items.push({ key: `${key}|${uid()}`, id, opts: o, qty });
      this.save(); toast(`${p.name} added. Use + for more of the same racquet, or add it again for a different racquet.`);
      Track.send("add_to_cart", { product_id: id, qty }); return;
    }
    const line = this.items.find(l => l.key === key);
    if (line) line.qty += qty; else this.items.push({ key, id, opts: o, qty });
    this.save(); toast(`${p.name} added to cart`);
    Track.send("add_to_cart", { product_id: id, qty });
  },
  setQty(key, qty) {
    const l = this.items.find(x => x.key === key); if (!l) return;
    l.qty = qty; if (qty < 1) this.items = this.items.filter(x => x !== l);
    this.save();
    Track.send(qty < 1 ? "remove_from_cart" : "change_qty", { product_id: l.id, qty: Math.max(qty, 0) });
  },
  clear() { this.items = []; this.save(); },
  // Drop lines whose product or options no longer exist in the live catalog.
  prune() {
    // carts saved before grip brands existed get the default brand (shown in the summary to double-check)
    this.items.forEach(l => { if (!l.opts.grip_brand && VARIANTS.gripBrand.length) l.opts.grip_brand = VARIANTS.gripBrand[0]; });
    const ok = l => PRODUCTS.some(p => p.id === l.id) && (okOpt(VARIANTS.strings, l.opts.strings) || !!parseHybrid(l.opts.strings)) && okOpt(gripColors(l.opts.grip_brand), l.opts.grip)
      && (!l.opts.grip_brand || okOpt(VARIANTS.gripBrand, l.opts.grip_brand))
      && (l.opts.finish === "Standard" || l.opts.finish in VARIANTS.finish);
    const before = this.items.length;
    this.items = this.items.filter(ok);
    if (this.items.length < before) toast("Some cart items are no longer available and were removed");
    this.save();
  },
  // "Racquet: 2024 Blade 98 · Strings: Red · Grip: Wilson Pro Overgrip, White" (HTML-escaped)
  describe(o) {
    return escH(`${o.racquet ? `${isGrommets(o.racquet) ? "" : "Racquet: "}${o.racquet} · ` : ""}Strings: ${showOpt(o.strings)} · Grip: ${o.grip_brand ? `${showOpt(o.grip_brand)}, ` : ""}${showOpt(o.grip)}`
      + (o.finish && o.finish !== "Standard" ? ` · ${o.finish}` : ""));
  },
  needsPhoto(l) { return !!PRODUCTS.find(x => x.id === l.id)?.requiresPhoto; },
  count() { return this.items.reduce((n, l) => n + l.qty, 0); },
  unit(l) { const p = PRODUCTS.find(x => x.id === l.id); return p ? p.price + (VARIANTS.finish[l.opts.finish] || 0) : 0; },
  // International orders (2026-12-25): checkout.js sets this to (minis) => ShipRules quote. null = US prices.
  intl: null,
  // disc = the discount code { percent, kind } or just a percent (same per-unit rounding as the server). A "free_twin" code (2026-12-29)
  // takes one twin off, the most expensive one. Free shipping uses the pre-discount subtotal.
  totals(disc = 0) {
    const free = disc?.kind === "free_twin", pct = free ? 0 : disc?.percent ?? (Number(disc) || 0);
    const c = d => Math.round(d * 100);
    const subC = this.items.reduce((s, l) => s + c(this.unit(l)) * l.qty, 0);
    const discC = free ? Math.max(0, ...this.items.map(l => c(this.unit(l)))) : pct ? this.items.reduce((s, l) => s + (c(this.unit(l)) - Math.round(c(this.unit(l)) * (100 - pct) / 100)) * l.qty, 0) : 0;
    const subtotal = subC / 100, discount = discC / 100;
    const q = subC && this.intl ? this.intl(this.count()) : null;
    if (q) return { subtotal, discount, shipping: q.shipping / 100, contact: q.contact, country: q.country, total: (subC - discC + q.shipping) / 100 };
    const shipping = subtotal === 0 || subtotal >= SHIPPING.freeOver ? 0 : SHIPPING.flat;
    return { subtotal, discount, shipping, total: (subC - discC) / 100 + shipping };
  },
  linesHTML(editable = true) {
    if (!this.items.length) return `<p class="empty">Your cart is empty.<br><a href="order.html">Design your mini twin →</a></p>`;
    return this.items.map(l => {
      const p = PRODUCTS.find(x => x.id === l.id);
      if (!p) return "";
      return `<div class="line">
        <img src="${escH(p.img)}" alt="">
        <div><div class="line-name">${escH(p.name)}</div>
          <div class="line-var">${this.describe(l.opts)}</div>
          ${this.needsPhoto(l) && l.qty > 1 ? `<div class="line-warn">${l.qty} identical twins of one racquet: same photo, strings and grip.</div>` : ""}
          ${editable ? `<div class="qty"><button data-q="-1" data-k="${escH(l.key)}" aria-label="Decrease">−</button><span>${l.qty}</span><button data-q="1" data-k="${escH(l.key)}" aria-label="Increase">+</button></div><button class="remove" data-rm="${escH(l.key)}">Remove</button>` : `<div class="line-var">Qty ${l.qty}</div>`}
        </div>
        <strong>${money(this.unit(l) * l.qty)}</strong>
      </div>`;
    }).join("");
  },
  // One mini in the cart (2026-12-22): what a second one really adds, since it also removes the shipping charge.
  pairHTML(pct, left, link) {
    const u = this.count() === 1 ? this.unit(this.items[0]) : 0;
    if (!u || left > u) return `<p class="notice">Add ${money(left)} more for free shipping.</p>`;
    const extra = Math.round(u * 100 * (100 - pct) / 100) / 100 - SHIPPING.flat;
    return `<p class="pair-note"><strong>Add a second for ${money(extra)} more, shipping included.</strong>${link ? ` <a href="product.html?p=custom-mini-racquet">Pick your partner's racquet →</a>` : ""}</p>`;
  },
  totalsHTML(disc = null, link = false) {
    const t = this.totals(disc), free = disc?.kind === "free_twin";
    const left = t.country ? 0 : SHIPPING.freeOver - t.subtotal; // free shipping is US only
    const to = t.country ? ` to ${escH(ShipRules.get(t.country).name)}` : " (est.)";
    return `<div class="sum-row"><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
      ${t.discount ? `<div class="sum-row sum-discount"><span>${free ? `Free twin (${escH(disc.code)})` : `Discount (${escH(disc.code)}, ${disc.percent}% off)`}</span><span>−${money(t.discount)}</span></div>` : ""}
      <div class="sum-row"><span>Shipping${to}</span><span>${t.contact ? "Ask us" : t.shipping ? money(t.shipping) : "Free"}</span></div>
      ${t.contact ? `<p class="pair-note"><strong>That's a big order!</strong> <a href="faq.html#contact">Message us for a shipping price →</a></p>` : ""}
      ${t.subtotal && left > 0 ? this.pairHTML(free ? 0 : disc?.percent || 0, left, link) : ""}
      <div class="sum-row sum-total"><span>${t.contact ? "Total before shipping" : "Total"}</span><span>${money(t.total)}</span></div>`;
  },
  render() {
    document.querySelectorAll(".cart-count").forEach(el => { el.textContent = this.count(); el.dataset.n = this.count(); });
    const items = document.getElementById("drawer-items"); if (!items) return;
    items.innerHTML = this.linesHTML();
    document.getElementById("drawer-totals").innerHTML = this.totalsHTML(null, true);
    document.getElementById("checkout-btn").hidden = !this.items.length;
    document.dispatchEvent(new Event("cart:change"));
  },
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const money = n => `$${n.toFixed(2)}`;

// ---- Anonymous visitor analytics (read in Admin → Analytics) ----
// Stores a random visitor id, the page, where the visit came from and what's in the cart. No names, emails or IPs.
// Skipped for automated browsers, known bots (2026-12-25) and any browser that has signed in to the admin (admin.js sets the flag).
// Bots name themselves, e.g. "meta-webindexer", "Googlebot". "Cubot" is a phone brand, so it still counts.
const isBot = ua => /bot\b|bot\/|crawl|spider|slurp|webindexer|externalhit|externalagent|externalfetcher|bingpreview|lighthouse|headless/i.test(String(ua || "").replace(/cubot/gi, ""));
const Track = (() => {
  const VID_KEY = "minitwin-vid", OFF_KEY = "minitwin-notrack", SRC_KEY = "minitwin-src";
  let vid = null, off = true, src = "direct";
  try {
    off = !!localStorage.getItem(OFF_KEY) || !!navigator.webdriver || isBot(navigator.userAgent);
    vid = localStorage.getItem(VID_KEY);
    if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : uid() + uid()); localStorage.setItem(VID_KEY, vid); }
    // Where this visit came from, decided on its first page and kept for the tab.
    src = sessionStorage.getItem(SRC_KEY);
    if (!src) {
      const q = new URLSearchParams(location.search);
      let host = ""; try { host = new URL(document.referrer).hostname.replace(/^www\./, ""); } catch {}
      src = q.get("utm_source") || (q.has("fbclid") ? "facebook" : q.has("gclid") ? "google" : "")
        || (host && host !== location.hostname.replace(/^www\./, "") ? host : "direct");
      src = src.toLowerCase().slice(0, 100);
      sessionStorage.setItem(SRC_KEY, src);
    }
  } catch { off = true; }
  const page = () => (location.pathname.replace(/\.html$/, "").replace(/\/index$/, "/") || "/").slice(0, 100);
  const cart = () => {
    try {
      return { cart_items: Cart.items.slice(0, 50).map(l => ({ id: l.id, qty: l.qty })), cart_count: Cart.count(),
               cart_value_cents: Math.round(Cart.totals().subtotal * 100) };
    } catch { return {}; }
  };
  return {
    send(event, extra = {}) {
      if (off || !sb || !vid) return;
      const row = { visitor_id: vid, event, page: page(), source: src, store: storeRef(),
                    device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "mobile" : "desktop", ...cart(), ...extra };
      sb.from("site_events").insert(row).then(() => {}, () => {});
    },
  };
})();

function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 2000);
}

function openDrawer(open) {
  document.querySelector(".drawer").classList.toggle("open", open);
  document.querySelector(".overlay").classList.toggle("open", open);
  document.body.classList.toggle("drawer-open", open); // hides the "added" toast while the cart is open
  document.querySelector(".drawer").setAttribute("aria-hidden", !open);
  if (open) document.querySelector(".drawer .icon-btn").focus();
}

document.addEventListener("DOMContentLoaded", () => {
  document.body.insertAdjacentHTML("beforeend", `
    <div class="overlay"></div>
    <aside class="drawer" aria-label="Shopping cart" aria-hidden="true">
      <div class="drawer-head"><h3>Your Cart</h3><button class="icon-btn" aria-label="Close cart">✕</button></div>
      <div class="drawer-items" id="drawer-items"></div>
      <div class="drawer-foot"><div id="drawer-totals"></div>
        <a href="checkout.html" class="btn btn-block" id="checkout-btn">Checkout</a></div>
    </aside>`);

  document.addEventListener("click", e => {
    const t = e.target.closest("button, .overlay"); if (!t) return;
    if (t.matches(".cart-btn")) openDrawer(true);
    else if (t.matches(".overlay, .drawer-head .icon-btn")) openDrawer(false);
    else if (t.dataset.q) { const l = Cart.items.find(x => x.key === t.dataset.k); Cart.setQty(t.dataset.k, l.qty + +t.dataset.q); }
    else if (t.dataset.rm) Cart.setQty(t.dataset.rm, 0);
    else if (t.matches(".menu-btn")) { const n = document.querySelector(".nav"); n.classList.toggle("open"); t.setAttribute("aria-expanded", n.classList.contains("open")); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") openDrawer(false); });

  Cart.render();
  if (landing.code && !document.getElementById("checkout-form")) toast(`Code ${landing.code} will be applied at checkout`);
});

// Deal bar: "Buy N racquets, get free shipping", N worked out from the cheapest racquet and the free-shipping minimum.
function updatePromo() {
  const prices = PRODUCTS.map(p => p.price).filter(n => n > 0);
  if (!prices.length) return;
  const n = Math.max(1, Math.ceil(SHIPPING.freeOver / Math.min(...prices)));
  const text = SHIPPING.freeOver <= 0 ? "Free shipping on every order" : `Buy ${n} racquet${n === 1 ? "" : "s"}, get free US shipping`;
  document.querySelectorAll(".promo-ship").forEach(el => { el.textContent = text; });
}
document.addEventListener("catalog:ready", () => { Cart.prune(); Track.send("page_view"); updatePromo(); });
