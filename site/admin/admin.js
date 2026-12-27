// Shared admin helpers. Real protection is Supabase row-level security; this just routes the UI.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = c => `$${((c || 0) / 100).toFixed(2)}`;
const fmtDate = d => d ? new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
const STATUSES = ["pending_payment", "paid", "printing", "shipped", "complete", "cancelled", "refunded"]; // complete = delivered (2026-12-25)
const STATUS_LABEL = { pending_payment: "Pending payment", paid: "Paid", printing: "Printing", shipped: "Shipped", complete: "Complete", cancelled: "Cancelled", refunded: "Refunded" };

function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 2500);
}

// Resolves with the admin user, or redirects to login.
async function requireAdmin() {
  if (!sb) { document.body.innerHTML = "<p style='padding:2rem'>Could not load Supabase. Check your connection.</p>"; throw new Error("no sb"); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace("login.html"); throw new Error("no session"); }
  const { data: row } = await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
  if (!row) { await sb.auth.signOut(); location.replace("login.html?denied=1"); throw new Error("not admin"); }
  try { localStorage.setItem("minitwin-notrack", "1"); } catch {} // keep your own visits out of Analytics
  $("#who") && ($("#who").textContent = session.user.email);
  $("#signout")?.addEventListener("click", async () => { await sb.auth.signOut(); location.replace("login.html"); });
  document.body.hidden = false;
  return session.user;
}

function downloadCSV(name, rows) {
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = rows.map(r => r.map(cell).join(",")).join("\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: name });
  a.click(); URL.revokeObjectURL(a.href);
}

// ---- Public site address (QR codes always point at the live store) ----
const SITE = "https://minitwin.store";
const storeLink = slug => `${SITE}/?store=${encodeURIComponent(slug)}`;
const codeLink = code => `${SITE}/order.html?code=${encodeURIComponent(code)}`;

// ---- QR codes (pages that use these load qrcode-generator first) ----
function qrMatrix(text) { const q = qrcode(0, "M"); q.addData(text); q.make(); return q; }
function qrSVG(text, { dark = "#183E2C", light = "#ffffff", margin = 2 } = {}) {
  const q = qrMatrix(text), n = q.getModuleCount(), s = n + margin * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${s}" height="${s}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
function qrPNG(text, filename, size = 1200) {
  const q = qrMatrix(text), n = q.getModuleCount(), m = 4, cell = Math.max(1, Math.floor(size / (n + m * 2))), px = cell * (n + m * 2);
  const c = Object.assign(document.createElement("canvas"), { width: px, height: px }), g = c.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, px, px); g.fillStyle = "#183E2C";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * cell, (y + m) * cell, cell, cell);
  c.toBlob(b => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: filename });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, "image/png");
}
async function copyText(text, label = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(label); } catch { prompt("Copy this:", text); }
}

// ---- Shipping carriers: auto-detect from the tracking number + tracking page links ----
const CARRIER_NAMES = { usps: "USPS", ups: "UPS", fedex: "FedEx", other: "Other" };
function detectCarrier(raw) {
  const n = String(raw || "").replace(/\s+/g, "").toUpperCase();
  if (!n) return null;
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return "ups";
  if (/^[A-Z]{2}\d{9}US$/.test(n) || /^420\d{5}(\d{4})?9\d{15,21}$/.test(n) || /^(9[1-5]|70|23|03)\d{18,20}$/.test(n)) return "usps";
  if (/^\d{12}$/.test(n) || /^\d{15}$/.test(n) || /^96\d{20}$/.test(n)) return "fedex";
  if (/^\d{20,22}$/.test(n)) return "usps";
  return null;
}
function trackingUrl(carrier, raw) {
  const n = encodeURIComponent(String(raw || "").replace(/\s+/g, ""));
  return carrier === "usps" ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`
    : carrier === "ups" ? `https://www.ups.com/track?tracknum=${n}`
    : carrier === "fedex" ? `https://www.fedex.com/fedextrack/?trknbr=${n}`
    : `https://www.google.com/search?q=${n}+tracking`;
}

// ---- Email preview (2026-12-26): every email sent from Admin shows here first and goes out only when you click Send ----
// Resolves with the function's reply once sent, null if you closed it, or { failed } if the email couldn't be built.
async function callFn(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  let msg = data?.error;
  if (error && !msg) { try { msg = (await error.context.json()).error; } catch {} msg ||= error.message || "unknown error"; }
  return { data, msg };
}
async function reviewEmail(fn, body, { note = "", cancel = "Don't send" } = {}) {
  toast("Preparing the email…");
  const { data: m, msg } = await callFn(fn, { ...body, preview: true });
  if (msg || !m?.html) return { failed: msg || "the preview didn't load, so nothing was sent" };
  const d = document.createElement("dialog");
  d.className = "mail-modal"; d.setAttribute("aria-labelledby", "mail-title");
  d.innerHTML = `<div class="mail-head"><h2 id="mail-title">Check this email before it goes out</h2>
      <dl><dt>To</dt><dd><strong>${esc(m.to)}</strong></dd><dt>From</dt><dd>${esc(m.from)}</dd><dt>Subject</dt><dd><strong>${esc(m.subject)}</strong></dd></dl>
      ${note ? `<p class="mail-note">${esc(note)}</p>` : ""}</div>
    <iframe title="Email preview" sandbox=""></iframe>
    <div class="mail-foot"><span class="field-error" role="alert"></span><button type="button" class="btn btn-sm btn-ghost" data-x>${esc(cancel)}</button><button type="button" class="btn btn-sm btn-green" data-send>Send email</button></div>`;
  $("iframe", d).srcdoc = m.html.replace("<head>", '<head><base target="_blank">'); // sandboxed: links in the preview do nothing
  document.body.append(d); d.showModal(); $("[data-x]", d).focus();
  return new Promise(resolve => {
    let sending = false;
    const done = v => { d.close(); d.remove(); resolve(v); };
    d.addEventListener("keydown", e => e.stopPropagation()); // Escape closes this window, not the order behind it
    d.addEventListener("cancel", e => { e.preventDefault(); if (!sending) done(null); });
    $("[data-x]", d).addEventListener("click", () => done(null));
    $("[data-send]", d).addEventListener("click", async e => {
      if (sending) return;
      const btn = e.currentTarget; sending = true; btn.textContent = "Sending…"; $$("button", d).forEach(b => b.disabled = true); $(".field-error", d).textContent = "";
      const { data, msg } = await callFn(fn, body);
      if (msg || !data?.ok) { sending = false; btn.textContent = "Send email"; $$("button", d).forEach(b => b.disabled = false); $(".field-error", d).textContent = `Not sent: ${msg || "unknown error"}`; return; }
      done(data);
    });
  });
}
