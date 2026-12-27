// POST (admin only: "+ Manual order" in Admin → Orders), added 2026-12-09
// { customer: { name, email?, phone? }, delivery: "pickup" | "ship", address?: { line1, line2?, city, state, postal_code },
//   items: [{ product_id, racquet?, strings, grip, grip_brand?, finish, qty, unit_price_cents?, photo?: { type } }],
//   discount_cents?, shipping_cents?, paid? (default true), payment_method, sold_on ("today" | YYYY-MM-DD), store_id?, notes?, send_receipt? }
// Records an offline sale (cash, Venmo…). No Stripe. It counts as revenue like an online order: status is "paid"
// (ship) or "shipped" (handed over in person), and paid_at is the sale date. Optional receipt email (ship only).
// paid: false (2026-12-10) = someone told Jonathan they want one but hasn't paid: status "pending_payment", no
// paid_at / payment_method, no receipt. Admin → Orders shows it in To do and has "Mark as paid".
// channel: "etsy" (2026-12-20, "+ Etsy order"): an Etsy sale entered by hand. Needs external_order_id (the Etsy
// order #, digits, unique). Always paid ("Etsy") and shipped to an address; never sends a receipt (Etsy emails the buyer).
// Returns { order_id, order_number, uploads: [{ index, path, token }] }.
import { admin, cors, env, hybridStrings, json } from "../_shared/util.ts";
import { orderConfirmation } from "../_shared/email.ts";

const MAX_LINES = 20, MAX_QTY = 50, MAX_CENTS = 1_000_000;
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };
const US_STATES = new Set(("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ " +
  "NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(" "));
const STANDARD_FINISH = { label: "Standard", extra_cents: 0 };
const s = (v: unknown, max: number) => typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
const cents = (v: unknown) => v == null || v === "" ? 0 : Number(v);
const okCents = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_CENTS;
const customOpt = (v: unknown) => {
  if (typeof v !== "string") return undefined;
  const m = v.trim().match(/^Other:\s*(.+)$/s);
  const t = m?.[1].replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return t ? { label: `Other: ${t}`, extra_cents: 0 } : undefined;
};

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  const db = admin();
  const auth = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = auth ? await db.auth.getUser(auth) : { data: { user: null } };
  if (!user) return json({ error: "Please sign in again." }, 401, h);
  const { data: isAdmin } = await db.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!isAdmin) return json({ error: "Not allowed." }, 403, h);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }

  // { action: "receipt", order_id, preview? } (2026-12-26): the order confirmation for a manual order that already exists.
  // Admin creates the order first, shows this email, and sends it only after a click.
  if (b?.action === "receipt") {
    const { data: o } = await db.from("orders").select("*").eq("id", b?.order_id ?? "").eq("is_manual", true).maybeSingle();
    if (!o) return json({ error: "Order not found." }, 404, h);
    if (!o.email || !o.shipping_address || !o.paid_at || o.channel === "etsy") return json({ error: "The confirmation is only for paid manual orders that ship and have an email." }, 400, h);
    const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), adminTo = env("ADMIN_EMAIL");
    if (!key || !from) return json({ error: "Email isn't set up (Resend)." }, 500, h);
    const { data: its } = await db.from("order_items").select("*").eq("order_id", o.id).order("id");
    const m = orderConfirmation(o, its ?? [], env("SITE_URL").split(",")[0].trim().replace(/\/$/, ""));
    if (b.preview === true) return json({ preview: true, to: o.email, from, subject: m.subject, html: m.html }, 200, h);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [o.email], subject: m.subject, html: m.html, text: m.text, reply_to: adminTo || undefined }),
    });
    if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }
    return json({ ok: true, to: o.email }, 200, h);
  }

  // Customer
  const name = s(b?.customer?.name, 100), email = s(b?.customer?.email, 254).toLowerCase();
  const digits = s(b?.customer?.phone, 30).replace(/\D/g, "");
  const phone = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits[0] === "1" ? `+${digits}` : "";
  if (name.length < 2) return json({ error: "Enter the customer's name." }, 400, h);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "That email doesn't look right (or leave it empty)." }, 400, h);
  if (digits && !phone) return json({ error: "Phone must be a 10-digit US number (or leave it empty)." }, 400, h);

  // Sales channel (2026-12-20): Etsy orders carry the Etsy order # and are always paid + shipped.
  const etsy = b?.channel === "etsy";
  const externalId = etsy ? s(b?.external_order_id, 40).replace(/^#/, "").replace(/\s+/g, "") : "";
  if (etsy && !/^\d{6,20}$/.test(externalId)) return json({ error: "Enter the Etsy order number (digits only)." }, 400, h);
  if (etsy) {
    const { data: dup } = await db.from("orders").select("order_number").eq("channel", "etsy").eq("external_order_id", externalId).maybeSingle();
    if (dup) return json({ error: `Etsy order ${externalId} is already entered as MT-${dup.order_number}.` }, 409, h);
  }

  // Delivery
  const ship = etsy || b?.delivery === "ship";
  let address: any = null;
  if (ship) {
    const a = b?.address ?? {};
    const line1 = s(a.line1, 200), line2 = s(a.line2, 200), city = s(a.city, 100), state = s(a.state, 2).toUpperCase(), zip = s(a.postal_code, 10);
    if (!line1 || !city) return json({ error: "Enter the street address and city." }, 400, h);
    if (!US_STATES.has(state)) return json({ error: "Enter the 2-letter state, e.g. GA." }, 400, h);
    if (!/^\d{5}(-\d{4})?$/.test(zip)) return json({ error: "Enter a valid 5-digit ZIP code." }, 400, h);
    address = { line1, line2: line2 || null, city, state, postal_code: zip, country: "US" };
  }

  // Payment + date (only for paid orders)
  const paid = etsy || b?.paid !== false;
  const payment = etsy ? "Etsy" : paid ? s(b?.payment_method, 40).replace(/[<>]/g, "") : "";
  if (paid && !payment) return json({ error: "Enter how they paid (e.g. Cash, Venmo)." }, 400, h);
  // sold_on: "today" (admin's own today) → now; an earlier day "YYYY-MM-DD" → noon Eastern that day.
  const day = s(b?.sold_on, 10);
  let paidAt: string;
  if (!paid || day === "today") paidAt = new Date().toISOString(); // unpaid: only used as the created date
  else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day))) return json({ error: "Pick the sale date." }, 400, h);
    paidAt = `${day}T17:00:00Z`;
    if (Date.parse(paidAt) > Date.now()) return json({ error: "The sale date can't be in the future." }, 400, h);
  }

  // Shop (optional)
  let storeId: string | null = null;
  if (b?.store_id) {
    const { data: st } = await db.from("stores").select("id, kind").eq("id", b.store_id).maybeSingle();
    if (!st || st.kind === "influencer") return json({ error: "Pick a shop from the list (or leave it empty)." }, 400, h);
    storeId = st.id;
  }

  // Items
  const items = Array.isArray(b?.items) ? b.items : [];
  if (!items.length || items.length > MAX_LINES) return json({ error: "Add at least one racquet." }, 400, h);
  const [{ data: products }, { data: options }] = await Promise.all([db.from("products").select("*"), db.from("product_options").select("*")]);
  if (!products || !options) return json({ error: "Catalog unavailable" }, 503, h);
  const opt = (kind: string, label: unknown) => options.find((o: any) => o.kind === kind && o.label === label);
  const pick = (kind: string, label: unknown) => opt(kind, label) ?? customOpt(label);
  // Strings may be a hybrid: "Hybrid: Black mains / White crosses" (2026-12-10).
  const stringLabels = options.filter((o: any) => o.kind === "strings").map((o: any) => o.label);
  const pickStrings = (v: unknown) => pick("strings", v) ?? hybridStrings(v, stringLabels);
  const finishOpt = (label: unknown) => opt("finish", label) ?? (label == null || label === "" || label === "Standard" ? STANDARD_FINISH : undefined);

  const lines: any[] = [];
  for (const [i, it] of items.entries()) {
    const p = products.find((x: any) => x.id === it?.product_id);
    const st = pickStrings(it?.strings), g = pick("grip", it?.grip), f = finishOpt(it?.finish);
    const gb = it?.grip_brand == null || it.grip_brand === "" ? null : pick("grip_brand", it.grip_brand);
    const qty = Number(it?.qty);
    if (!p) return json({ error: `Racquet ${i + 1}: pick a product.` }, 400, h);
    if (!st || !g || !f || gb === undefined) return json({ error: `Racquet ${i + 1}: pick strings, grip and finish.` }, 400, h);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return json({ error: `Racquet ${i + 1}: quantity must be 1 to ${MAX_QTY}.` }, 400, h);
    const unit = it?.unit_price_cents == null || it.unit_price_cents === "" ? p.price_cents + f.extra_cents : Number(it.unit_price_cents);
    if (!okCents(unit)) return json({ error: `Racquet ${i + 1}: price must be a dollar amount.` }, 400, h);
    const photoExt = it?.photo ? PHOTO_TYPES[it.photo.type] : undefined;
    if (it?.photo && !photoExt) return json({ error: "Photo must be JPG, PNG, WEBP or HEIC." }, 400, h);
    const racquet = typeof it?.racquet === "string" ? it.racquet.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) : "";
    lines.push({ p, racquet, strings: st.label, grip: g.label, grip_brand: gb?.label ?? null, finish: f.label, qty, unit, photoExt });
  }
  const subtotal = lines.reduce((n, l) => n + l.unit * l.qty, 0);
  const discount = cents(b?.discount_cents), shipping = ship ? cents(b?.shipping_cents) : 0;
  if (!okCents(discount) || discount > subtotal) return json({ error: "Discount must be a dollar amount, no more than the racquets total." }, 400, h);
  if (!okCents(shipping)) return json({ error: "Shipping must be a dollar amount." }, 400, h);
  const total = subtotal - discount + shipping;
  const notes = typeof b?.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 2000) : null;

  const { data: order, error: oErr } = await db.from("orders").insert({
    status: !paid ? "pending_payment" : ship ? "paid" : "shipped", is_manual: true, payment_method: payment || null, store_id: storeId,
    created_at: paidAt, paid_at: paid ? paidAt : null, shipped_at: paid && !ship ? paidAt : null,
    notes, subtotal_cents: subtotal, discount_cents: discount, shipping_cents: shipping, total_cents: total,
    email: email || null, customer_name: name, phone: phone || null, shipping_address: address,
    channel: etsy ? "etsy" : null, external_order_id: externalId || null,
  }).select("*").single();
  if (oErr?.code === "23505" && etsy) return json({ error: `Etsy order ${externalId} is already entered.` }, 409, h);
  if (oErr || !order) { console.error(oErr); return json({ error: "Could not create the order." }, 500, h); }

  const rows = lines.map((l, i) => ({
    order_id: order.id, product_id: l.p.id, product_name: l.racquet ? `${l.p.name}: ${l.racquet}` : l.p.name, racquet: l.racquet || null,
    strings: l.strings, grip: l.grip, grip_brand: l.grip_brand, finish: l.finish, unit_price_cents: l.unit, qty: l.qty,
    photo_path: l.photoExt ? `orders/${order.id}/item-${i + 1}.${l.photoExt}` : null,
  }));
  const { data: saved, error: iErr } = await db.from("order_items").insert(rows).select("*");
  if (iErr) { await db.from("orders").delete().eq("id", order.id); return json({ error: "Could not save the racquets." }, 500, h); }

  const uploads: any[] = [];
  for (const [i, r] of rows.entries()) {
    if (!r.photo_path) continue;
    const { data: up } = await db.storage.from("racquet-photos").createSignedUploadUrl(r.photo_path);
    if (up) uploads.push({ index: i, path: up.path, token: up.token });
  }

  // Optional receipt (only for orders we ship: the confirmation email talks about shipping).
  let receipt = false;
  if (b?.send_receipt && paid && ship && email && !etsy) {
    const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), adminTo = env("ADMIN_EMAIL");
    const site = env("SITE_URL").split(",")[0].trim().replace(/\/$/, "");
    if (key && from) {
      const m = orderConfirmation(order, saved ?? [], site);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [email], subject: m.subject, html: m.html, text: m.text, reply_to: adminTo || undefined }),
      });
      receipt = r.ok; if (!r.ok) console.error("resend", r.status, await r.text());
    }
  }
  return json({ order_id: order.id, order_number: `MT-${order.order_number}`, uploads, receipt }, 200, h);
});
