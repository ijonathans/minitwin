// Checkout: collects notes + reference photos (optional unless a product needs one), creates the order server-side, then redirects to Stripe.
const MAX_PHOTO_MB = 10, MAX_PHOTOS = 5; // per racquet; the server checks 5 too (create-checkout)
const EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
const photos = new Map(); // cart line key -> [{ name, size, time, busy, blob, type, url }]
let discount = null; // { code, percent, kind, own, min_qty, expires_at } once the server accepts a code (own = a customer using their own referral code)
// A promo code with a minimum only counts while the cart has enough twins.
const discountActive = () => discount && (!discount.min_qty || Cart.count() >= discount.min_qty) ? discount : null;
// "" when it isn't a photo type we take
const fileType = f => Object.values(EXT_TYPES).includes(f.type) ? f.type : EXT_TYPES[(f.name.split(".").pop() || "").toLowerCase()] || "";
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
  const d = discountActive(), t = Cart.totals(d);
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
  const need = Cart.items.filter(l => Cart.needsPhoto(l) || (l.opts.racquet && !isGrommets(l.opts.racquet)) || PRODUCTS.find(x => x.id === l.id)?.brand === "Custom");
  const keys = need.map(l => `${l.key}:${l.qty}`).join(",");
  if (keys === photoKeys) return; // don't wipe chosen files on unrelated cart changes
  photoKeys = keys;
  wrap.innerHTML = need.map((l, i) => {
    const p = PRODUCTS.find(x => x.id === l.id), required = Cart.needsPhoto(l);
    return `<div class="ph-box" data-key="${escHTML(l.key)}" role="group" aria-label="Photos of ${escHTML(l.opts.racquet || p?.name || "your racquet")}">
      <div class="ph-title">${required ? "Racquet photos" : "Reference photos (optional)"}${need.length > 1 ? ` #${i + 1}` : ""}: ${escHTML(l.opts.racquet || p?.name || "")} <span class="muted">(${Cart.describe(l.opts)})</span></div>
      <div class="ph-grid"><label class="ph-add"><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple><span aria-hidden="true">+</span><b></b></label></div>
      ${l.qty > 1 ? `<span class="line-warn">Qty ${l.qty}: we'll make ${l.qty} identical minis of this racquet.</span>` : ""}
      <span class="notice" aria-live="polite"></span>
      <span class="ph-help notice">${required ? "Show the full racquet" : "Any clear pictures of the racquet help, even ones saved from Google or a store page"}, so we can match the paint job. Up to ${MAX_PHOTOS} photos, JPG, PNG or HEIC.</span></div>`;
  }).join("");
  wrap.querySelectorAll(".ph-box").forEach(drawPhotos);
}

// ---- Photos (2026-12-27): up to 5 per racquet, shrunk on the customer's device before uploading ----
function drawPhotos(box) {
  const list = photos.get(box.dataset.key) || [], n = list.length;
  // The Add button stays the same element: replacing it while the photo picker is open would lose what they pick.
  const add = box.querySelector(".ph-add");
  box.querySelectorAll(".ph-tile").forEach(t => t.remove());
  add.hidden = n >= MAX_PHOTOS; add.querySelector("b").textContent = n ? "Add more" : "Add photos";
  add.insertAdjacentHTML("beforebegin", list.map((p, i) => `<div class="ph-tile">${p.busy ? `<span class="ph-wait">Adding…</span>`
      : p.url ? `<img src="${p.url}" alt="Photo ${i + 1}">` : `<span class="ph-wait">${escHTML(p.name)}</span>`}
      <button type="button" class="ph-x" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join(""));
  box.querySelector(".notice").textContent = n ? `${n} of ${MAX_PHOTOS} photos` : "";
}
const redrawPhotos = key => { const box = document.querySelector(`.ph-box[data-key="${CSS.escape(key)}"]`); if (box) drawPhotos(box); };

// Long side at most 2000 px, saved as JPEG (enough to match colors and lettering). If this browser can't read the photo
// (some HEIC files), the original is sent as it is.
async function shrinkPhoto(file) {
  const type = fileType(file), src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src; await img.decode(); // <img> also applies the phone's rotation
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)); c.width = c.height = 0;
    if (out && (out.size < file.size || k < 1)) return { blob: out, type: "image/jpeg", url: URL.createObjectURL(out) };
    return { blob: file, type, url: URL.createObjectURL(file) };
  } catch { return { blob: file, type, url: null }; }
  finally { URL.revokeObjectURL(src); }
}
let photoWork = Promise.resolve(); // one photo at a time, so phones don't run out of memory
function addPhotos(key, files) {
  const list = photos.get(key) || [], same = (p, f) => p.name === f.name && p.size === f.size && p.time === f.lastModified;
  let left = 0;
  for (const f of files) {
    if (list.some(p => same(p, f))) continue;
    if (!fileType(f)) { toast("Please choose JPG, PNG, WEBP or HEIC photos"); continue; }
    if (list.length >= MAX_PHOTOS) { left++; continue; }
    const p = { name: f.name, size: f.size, time: f.lastModified, busy: true };
    list.push(p);
    photoWork = photoWork.then(async () => {
      if (!list.includes(p)) return; // removed meanwhile
      Object.assign(p, await shrinkPhoto(f), { busy: false });
      if (p.blob.size > MAX_PHOTO_MB * 1024 * 1024) { list.splice(list.indexOf(p), 1); toast(`${p.name} is over ${MAX_PHOTO_MB} MB. Please pick a smaller photo.`); }
      redrawPhotos(key);
    });
  }
  photos.set(key, list); redrawPhotos(key);
  if (left) toast(`Up to ${MAX_PHOTOS} photos for each racquet. ${left} not added.`);
}
document.addEventListener("change", e => {
  const input = e.target.closest("#photo-fields input[type=file]"); if (!input) return;
  const files = [...input.files]; input.value = ""; // so the same photo can be picked again after removing it
  addPhotos(input.closest(".ph-box").dataset.key, files);
});
document.addEventListener("click", e => {
  const x = e.target.closest("#photo-fields .ph-x"); if (!x) return;
  const box = x.closest(".ph-box"), [p] = photos.get(box.dataset.key).splice(Number(x.dataset.i), 1);
  if (p?.url) URL.revokeObjectURL(p.url);
  drawPhotos(box); box.querySelector(".ph-add input")?.focus();
});
// Two tries each, 40 seconds per try. A photo that still fails is skipped: the customer can always go on to pay,
// and Admin shows it as not uploaded.
async function uploadPhotos(uploads, sets, onStep) {
  const queue = [...uploads]; let done = 0; onStep(0, uploads.length);
  const worker = async () => {
    for (let u; (u = queue.shift());) {
      const p = sets[u.index]?.[u.photo ?? 0];
      for (let t = 0; p && t < 2; t++) {
        try {
          const { error } = await Promise.race([sb.storage.from("racquet-photos").uploadToSignedUrl(u.path, u.token, p.blob, { contentType: p.type }),
            new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 40000))]);
          if (!error || /exists/i.test(error.message || "")) break;
        } catch {}
      }
      onStep(++done, uploads.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

// Thank-you codes: checked live with the server; only marked used once payment succeeds.
async function applyCode(raw, quiet = false) {
  const status = document.getElementById("code-status"), input = document.getElementById("code-input"), btn = document.getElementById("code-btn");
  const code = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return;
  btn.disabled = true; status.textContent = "Checking code...";
  const email = document.getElementById("checkout-form").elements.email.value.trim();
  let msg = "Could not check the code right now. Please try again.";
  try {
    const { data, error } = await sb.functions.invoke("create-checkout", { body: { action: "check_code", code, qty: Cart.count(), email } });
    if (error) { try { msg = (await error.context.json()).error || msg; } catch {} throw new Error(msg); }
    discount = { code: data.code, percent: data.percent, kind: data.kind, own: !!data.own, min_qty: data.min_qty || null, expires_at: data.expires_at || null };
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
    : discount.own ? `<strong>${escHTML(discount.code)} is your own code.</strong> This order counts toward your free twin, but the code doesn't take anything off.`
    : discount.kind === "free_twin" ? `<strong>${escHTML(discount.code)} applied: one twin is free.</strong>`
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
  try {
    const saved = JSON.parse(sessionStorage.getItem(CONTACT_KEY) || "{}");
    if (ShipRules.open().includes(saved.country)) { form.elements.country.value = saved.country; applyCountry(form); }
    for (const k of CONTACT_FIELDS) if (k !== "country" && saved[k] && form.elements[k]) form.elements[k].value = saved[k];
  } catch {}
  if (savedCode()) applyCode(savedCode(), false); // after the email is back, so a customer's own referral code is recognized
  form.addEventListener("input", e => {
    if (e.target.getAttribute("aria-invalid")) showError(form);
    if (!CONTACT_FIELDS.includes(e.target.name)) return;
    try { sessionStorage.setItem(CONTACT_KEY, JSON.stringify(Object.fromEntries(CONTACT_FIELDS.map(k => [k, form.elements[k].value])))); } catch {}
  });
  form.elements.country.addEventListener("change", () => { countryPicked = true; showError(form); applyCountry(form); });
  form.addEventListener("change", e => { if (["email", "name", "phone", "country", "line1"].includes(e.target.name)) saveDraft(); });
  // A referral code depends on who uses it, so check it again when the email changes.
  form.elements.email.addEventListener("change", () => { if (discount?.kind === "referral") applyCode(discount.code); });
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
    const missing = Cart.items.find(l => Cart.needsPhoto(l) && !photos.get(l.key)?.length);
    if (missing) {
      toast("Please add a photo of your racquet");
      document.querySelector(`.ph-box[data-key="${CSS.escape(missing.key)}"] input`)?.focus();
      return;
    }

    Track.send("pay_click");
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = "Preparing secure checkout...";
    await photoWork; // photos still being shrunk
    const lines = [...Cart.items], sets = lines.map(l => [...(photos.get(l.key) || [])]);
    const items = lines.map((l, i) => {
      return { product_id: l.id, racquet: l.opts.racquet || null, strings: l.opts.strings, grip_brand: l.opts.grip_brand || null, grip: l.opts.grip, finish: l.opts.finish, qty: l.qty,
               photos: sets[i].length ? sets[i].map(p => ({ type: p.type })) : undefined };
    });
    try {
      const { data, error } = await sb.functions.invoke("create-checkout", {
        body: { items, customer, notes: new FormData(e.target).get("notes") || null,
                discount_code: discountActive()?.code || null, own_code: !!discountActive()?.own, store: storeRef() },
      });
      if (error) {
        let msg = "Something went wrong. Please try again.";
        let own = false;
        try { const r = await error.context.json(); msg = r.error || msg; own = !!r.own_code; } catch {}
        if (own) await applyCode(discount.code); // shows the total without the discount
        throw new Error(msg);
      }
      if (data.uploads?.length) await uploadPhotos(data.uploads, sets, (n, all) => { btn.textContent = all > 1 ? `Uploading photos, ${n} of ${all}...` : "Uploading your photo..."; });
      btn.textContent = "Redirecting to Stripe...";
      try { localStorage.removeItem(DRAFT_KEY); } catch {} // a later checkout starts a fresh saved checkout
      location.href = data.url;
    } catch (err) {
      showError(e.target, null, err.message);
      btn.disabled = false; btn.textContent = label;
    }
  });
});
