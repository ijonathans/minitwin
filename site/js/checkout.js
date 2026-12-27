// Checkout: collects notes + reference photos (optional unless a product needs one), creates the order server-side, then redirects to Stripe.
const MAX_PHOTO_MB = 10;
const EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
const photos = new Map(); // cart line key -> File
let discount = null; // { code, percent, min_qty, expires_at } once the server accepts a code
// A promo code with a minimum only counts while the cart has enough twins.
const discountActive = () => discount && (!discount.min_qty || Cart.count() >= discount.min_qty) ? discount : null;
const fileType = f => f.type || EXT_TYPES[(f.name.split(".").pop() || "").toLowerCase()] || "";
// Contact + shipping details. Kept in sessionStorage (this tab only) so a buyer who goes back from Stripe doesn't retype them.
const CONTACT_FIELDS = ["country", "email", "phone", "name", "line1", "line2", "city", "state", "region", "postal_code"];
const CONTACT_KEY = "minitwin-contact";
function readContact(form) {
  const v = Object.fromEntries(CONTACT_FIELDS.map(k => [k, (form.elements[k]?.value || "").trim().replace(/\s+/g, " ")]));
  // Outside the US: that country's address, postal code and phone formats (2026-12-25-ship-rules.js).
  if (v.country !== "US") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) return { field: "email", error: "Please enter a valid email address." };
    const r = ShipRules.check(v.country, v);
    return r.error ? r : { customer: { ...v, ...r.address, line2: r.address.line2 || "", state: r.address.state || "", phone: r.phone } };
  }
  const digits = v.phone.replace(/\D/g, "");
  const checks = [
    ["email", /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email), "Please enter a valid email address."],
    ["phone", digits.length === 10 || (digits.length === 11 && digits[0] === "1"), "Please enter a 10-digit US phone number."],
    ["name", v.name.length >= 2, "Please enter your full name."],
    ["line1", !!v.line1, "Please enter your street address."],
    ["city", !!v.city, "Please enter your city."],
    ["state", /^[A-Z]{2}$/.test(v.state), "Please choose your state."],
    ["postal_code", /^\d{5}(-\d{4})?$/.test(v.postal_code), "Please enter a valid 5-digit ZIP code."],
  ];
  const bad = checks.find(([, ok]) => !ok);
  return bad ? { field: bad[0], error: bad[2] } : { customer: v };
}

// ---- Country (2026-12-25) ----
// Swaps the labels, states and examples to match the chosen country, and prices shipping for it.
let usForm = null; // the US version of the form, exactly as written in checkout.html
function applyCountry(form) {
  const f = form.elements, id = x => document.getElementById(x);
  usForm ||= { states: f.state.innerHTML, phone: f.phone.placeholder, street: f.line1.placeholder };
  if (f.country.options.length < 2)
    f.country.innerHTML = ShipRules.open().map(c => `<option value="${c}">${ShipRules.get(c).name}</option>`).join("");
  if (!f.country.value) f.country.value = "US";
  const code = f.country.value, us = code === "US", c = ShipRules.get(code), had = f.state.value;
  f.state.innerHTML = us ? usForm.states : `<option value="">Select</option>` + (c.states || []).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  f.state.value = [...f.state.options].some(o => o.value === had) ? had : "";
  id("state-box").hidden = !us && !c.states; f.state.required = us || !!c.states;
  id("region-box").hidden = us || !c.region; // typed region, for countries without a list
  id("addr-row").classList.toggle("no-state", !us && !c.states && !c.region);
  id("state-label").textContent = us ? "State" : c.state || "";
  id("city-label").textContent = us ? "City" : c.city;
  id("postal-label").textContent = us ? "ZIP code" : c.postal;
  id("line2-label").textContent = code === "JP" ? "Building name and room number (if any)" : us ? "Apt, suite, etc. (optional)" : "Apt, unit, etc. (optional)";
  f.postal_code.placeholder = us ? "30303" : c.postalEx;
  f.postal_code.inputMode = us || /^\d+$/.test(c.postalEx) ? "numeric" : "text";
  f.phone.placeholder = us ? usForm.phone : c.phoneEx;
  f.phone.autocomplete = us ? "tel-national" : "tel";
  f.line1.placeholder = us ? usForm.street : c.streetEx ? `Start typing, like ${c.streetEx}` : "Start typing your address";
  id("ship-note").textContent = us ? "We ship to most countries. Pick yours above." : c.latin ? "Please use English letters for your name and address." : "";
  Cart.intl = us ? null : qty => ShipRules.quote(code, qty);
  renderSummary();
}

function showError(form, field, msg) {
  const box = document.getElementById("co-error");
  form.querySelectorAll("[aria-invalid]").forEach(el => el.removeAttribute("aria-invalid"));
  if (!msg) { box.hidden = true; return; }
  box.textContent = msg; box.hidden = false;
  const el = field && form.elements[field];
  if (el) { el.setAttribute("aria-invalid", "true"); el.focus(); }
}

const escHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function renderSummary() {
  const l = document.getElementById("co-lines"); if (!l) return;
  l.innerHTML = Cart.linesHTML(false);
  document.getElementById("co-totals").innerHTML = Cart.totalsHTML(discountActive());
  if (discount) codeStatus();
  document.getElementById("pay-btn").disabled = !Cart.items.length || !!Cart.totals().contact;
  renderMiniSummary();
  renderPhotoFields();
}

// Phones/tablets: compact summary at the top (total + shipping), opens to show the items (2026-12-11).
function renderMiniSummary() {
  const mini = document.getElementById("co-mini"); if (!mini) return;
  const n = Cart.count(); mini.hidden = !n; if (!n) return;
  const d = discountActive(), t = Cart.totals(d?.percent || 0);
  mini.querySelector(".co-mini-count").textContent = `· ${n} racquet${n === 1 ? "" : "s"}`;
  mini.querySelector(".co-mini-total").textContent = money(t.total);
  const ship = mini.querySelector(".co-mini-ship");
  ship.textContent = t.contact ? "Message us for a shipping price" : t.shipping ? `${t.country ? "incl." : "+"} ${money(t.shipping)} shipping` : "Free shipping";
  ship.classList.toggle("free", !t.shipping && !t.contact);
  mini.querySelector(".co-mini-body").innerHTML = Cart.linesHTML(false) + `<div class="co-mini-totals">${Cart.totalsHTML(d)}</div>`;
}

let photoKeys = "";
function renderPhotoFields() {
  const wrap = document.getElementById("photo-fields");
  const need = Cart.items.filter(l => Cart.needsPhoto(l) || l.opts.racquet || PRODUCTS.find(x => x.id === l.id)?.brand === "Custom");
  const keys = need.map(l => `${l.key}:${l.qty}`).join(",");
  if (keys === photoKeys) return; // don't wipe chosen files on unrelated cart changes
  photoKeys = keys;
  wrap.innerHTML = need.map((l, i) => {
    const p = PRODUCTS.find(x => x.id === l.id), f = photos.get(l.key);
    const required = Cart.needsPhoto(l);
    return `<label>${required ? "Racquet photo" : "Reference photo (optional)"}${need.length > 1 ? ` #${i + 1}` : ""}: ${escHTML(l.opts.racquet || p?.name || "")} <span class="muted">(${Cart.describe(l.opts)})</span>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" data-key="${escHTML(l.key)}">
      ${l.qty > 1 ? `<span class="line-warn">Qty ${l.qty}: we'll make ${l.qty} identical minis of this racquet.</span>` : ""}
      <span class="notice" data-status="${escHTML(l.key)}">${f ? `Selected: ${escHTML(f.name)}` : `${required ? "Show the full racquet" : "Any clear picture of the racquet helps, even one saved from Google or a store page"} so we can match the paint job. JPG, PNG or HEIC, up to ${MAX_PHOTO_MB} MB.`}</span></label>`;
  }).join("");
}

document.addEventListener("change", e => {
  const input = e.target.closest("#photo-fields input[type=file]"); if (!input) return;
  const f = input.files[0], status = document.querySelector(`[data-status="${CSS.escape(input.dataset.key)}"]`);
  if (!f) { photos.delete(input.dataset.key); return; }
  if (!fileType(f)) { input.value = ""; toast("Please choose a JPG, PNG, WEBP or HEIC photo"); return; }
  if (f.size > MAX_PHOTO_MB * 1024 * 1024) { input.value = ""; toast(`Photo must be under ${MAX_PHOTO_MB} MB`); return; }
  photos.set(input.dataset.key, f);
  status.textContent = `Selected: ${f.name}`;
});

// Thank-you codes: checked live with the server; only marked used once payment succeeds.
async function applyCode(raw, quiet = false) {
  const status = document.getElementById("code-status"), input = document.getElementById("code-input"), btn = document.getElementById("code-btn");
  const code = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return;
  btn.disabled = true; status.textContent = "Checking code...";
  let msg = "Could not check the code right now. Please try again.";
  try {
    const { data, error } = await sb.functions.invoke("create-checkout", { body: { action: "check_code", code, qty: Cart.count() } });
    if (error) { try { msg = (await error.context.json()).error || msg; } catch {} throw new Error(msg); }
    discount = { code: data.code, percent: data.percent, min_qty: data.min_qty || null, expires_at: data.expires_at || null };
    try { localStorage.setItem(CODE_KEY, data.code); } catch {}
    queueDraft();
    input.value = data.code; input.readOnly = true;
    btn.textContent = "Remove";
  } catch (e) {
    discount = null; input.readOnly = false; btn.textContent = "Apply";
    try { localStorage.removeItem(CODE_KEY); } catch {}
    status.textContent = quiet ? "" : e.message;
  }
  btn.disabled = false; renderSummary();
}
// Status line under the code box (also re-shown when the cart changes).
function codeStatus() {
  const status = document.getElementById("code-status");
  if (!discount) { status.textContent = ""; return; }
  const until = discount.expires_at ? new Date(discount.expires_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;
  const short = discount.min_qty ? discount.min_qty - Cart.count() : 0;
  status.innerHTML = short > 0
    ? `<span class="field-error">${escHTML(discount.code)} needs at least ${discount.min_qty} twins. Add ${short} more to get ${discount.percent}% off.</span>`
    : `<strong>${escHTML(discount.code)} applied: ${discount.percent}% off your twins.</strong>${until ? ` Valid until ${until}.` : ""}`;
}

function removeCode() {
  discount = null;
  try { localStorage.removeItem(CODE_KEY); } catch {}
  const input = document.getElementById("code-input");
  input.value = ""; input.readOnly = false;
  document.getElementById("code-btn").textContent = "Apply";
  document.getElementById("code-status").textContent = "";
  renderSummary(); queueDraft();
}

// ---- Saved checkouts (2026-12-11) ----
// Once a valid email is typed, save the cart + contact so Admin → Orders → Abandoned checkouts can send a reminder if they don't pay.
// Skipped on your own devices (the same "don't track me" flag Admin sets for Analytics).
const DRAFT_KEY = "minitwin-draft";
let draftSig = "", draftTimer = null, countryPicked = false; // countryPicked: they chose it, so it isn't just the default US
function saveDraft() {
  const form = document.getElementById("checkout-form"); if (!form || !sb || !Cart.items.length) return;
  try { if (localStorage.getItem("minitwin-notrack")) return; } catch { return; }
  const email = (form.elements.email.value || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return;
  let token = null, vid = null;
  try { token = localStorage.getItem(DRAFT_KEY); vid = localStorage.getItem("minitwin-vid"); } catch {}
  // Country and code go along so the reminder email shows their real total (2026-12-26). The default US only counts once they typed an address.
  const c = form.elements.country.value, country = c && (c !== "US" || countryPicked || form.elements.line1.value.trim()) ? c : null;
  const body = { action: "save", country, discount_code: discount?.code || savedCode() || null, email, name: form.elements.name.value.trim(), phone: form.elements.phone.value.trim(), items: Cart.items, visitor_id: vid };
  const sig = JSON.stringify(body); if (sig === draftSig) return; draftSig = sig;
  sb.functions.invoke("checkout-draft", { body: { ...body, token } })
    .then(({ data }) => { if (data?.token) try { localStorage.setItem(DRAFT_KEY, data.token); } catch {} }, () => {});
}
const queueDraft = () => { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 800); };
// "Finish my order" link from the reminder email: checkout?restore=<token> puts their saved cart and contact back.
async function restoreDraft(form) {
  const token = new URLSearchParams(location.search).get("restore");
  if (!token || !sb) return;
  history.replaceState(null, "", location.pathname);
  const { data } = await sb.functions.invoke("checkout-draft", { body: { action: "restore", token } }).catch(() => ({}));
  if (!data?.items) { toast("That link has expired, but you can still check out below."); return; }
  try { localStorage.setItem(DRAFT_KEY, token); } catch {}
  if (data.items.length && !Cart.items.length) { Cart.items = data.items; Cart.save(); }
  for (const k of ["email", "name", "phone"]) if (data[k] && !form.elements[k].value) form.elements[k].value = data[k];
  if (ShipRules.open().includes(data.country) && !form.elements.line1.value) { countryPicked = true; form.elements.country.value = data.country; applyCountry(form); }
  if (data.discount_code && !savedCode()) {
    try { localStorage.setItem(CODE_KEY, data.discount_code); } catch {}
    applyCode(data.discount_code, true);
  }
  toast("Welcome back! Your cart is ready.");
}

document.addEventListener("cart:change", renderSummary);
document.addEventListener("cart:change", queueDraft);
document.addEventListener("catalog:ready", () => { photoKeys = ""; renderSummary(); });

document.addEventListener("DOMContentLoaded", () => {
  if (new URLSearchParams(location.search).get("canceled")) document.getElementById("canceled-banner").hidden = false;

  const form = document.getElementById("checkout-form");
  document.getElementById("code-btn").addEventListener("click", () => discount ? removeCode() : applyCode(document.getElementById("code-input").value));
  document.getElementById("code-input").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (!discount) applyCode(e.target.value); } });
  applyCountry(form); // fills the country list before saved details go back in
  if (savedCode()) applyCode(savedCode(), false);
  try {
    const saved = JSON.parse(sessionStorage.getItem(CONTACT_KEY) || "{}");
    if (ShipRules.open().includes(saved.country)) { form.elements.country.value = saved.country; applyCountry(form); }
    for (const k of CONTACT_FIELDS) if (k !== "country" && saved[k] && form.elements[k]) form.elements[k].value = saved[k];
  } catch {}
  form.addEventListener("input", e => {
    if (e.target.getAttribute("aria-invalid")) showError(form);
    if (!CONTACT_FIELDS.includes(e.target.name)) return;
    try { sessionStorage.setItem(CONTACT_KEY, JSON.stringify(Object.fromEntries(CONTACT_FIELDS.map(k => [k, form.elements[k].value])))); } catch {}
  });
  form.elements.country.addEventListener("change", () => { countryPicked = true; showError(form); applyCountry(form); });
  form.addEventListener("change", e => { if (["email", "name", "phone", "country", "line1"].includes(e.target.name)) saveDraft(); });
  restoreDraft(form).then(saveDraft);

  document.getElementById("checkout-form").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = document.getElementById("pay-btn");
    if (!Cart.items.length) return toast("Your cart is empty");
    if (Cart.totals().contact) return toast("Please message us for a shipping price");
    if (!sb) return toast("Checkout is unavailable right now. Please try again shortly.");
    const { customer, field, error: contactError } = readContact(e.target);
    if (contactError) return showError(e.target, field, contactError);
    showError(e.target);
    const missing = Cart.items.find(l => Cart.needsPhoto(l) && !photos.get(l.key));
    if (missing) {
      toast("Please add a photo of your racquet");
      document.querySelector(`#photo-fields input[data-key="${CSS.escape(missing.key)}"]`)?.focus();
      return;
    }

    Track.send("pay_click");
    const lines = [...Cart.items];
    const items = lines.map(l => {
      const f = photos.get(l.key);
      return { product_id: l.id, racquet: l.opts.racquet || null, strings: l.opts.strings, grip_brand: l.opts.grip_brand || null, grip: l.opts.grip, finish: l.opts.finish, qty: l.qty,
               photo: f ? { type: fileType(f) } : undefined };
    });
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = "Preparing secure checkout...";
    try {
      const { data, error } = await sb.functions.invoke("create-checkout", {
        body: { items, customer, notes: new FormData(e.target).get("notes") || null,
                discount_code: discountActive()?.code || null, store: storeRef() },
      });
      if (error) {
        let msg = "Something went wrong. Please try again.";
        try { msg = (await error.context.json()).error || msg; } catch {}
        throw new Error(msg);
      }
      for (const u of data.uploads || []) {
        btn.textContent = "Uploading your photo...";
        const f = photos.get(lines[u.index].key);
        const { error: upErr } = await sb.storage.from("racquet-photos").uploadToSignedUrl(u.path, u.token, f, { contentType: fileType(f) });
        if (upErr) throw new Error("Photo upload failed. Please try again.");
      }
      btn.textContent = "Redirecting to Stripe...";
      try { localStorage.removeItem(DRAFT_KEY); } catch {} // a later checkout starts a fresh saved checkout
      location.href = data.url;
    } catch (err) {
      showError(e.target, null, err.message);
      btn.disabled = false; btn.textContent = label;
    }
  });
});
