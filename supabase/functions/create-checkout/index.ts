// POST { items: [{ product_id, racquet?, strings, grip, grip_brand?, finish, qty, photos?: [{ type }] (up to 5; the older page sends photo?: { type }) }], notes?,
//        (racquet = which racquet the customer wants made mini, free text, asked for on the Order page)
//        (strings / grip / grip_brand may be "Other: <text>" when the customer typed their own)
//        (grip must be a color for every brand, or one listed for that grip_brand (product_options.brand), or "Other: <text>")
//        customer?: { email, name, phone, line1, line2?, city, state, postal_code, country?, region? },
//        (country: two-letter code, US if missing. Outside the US, _shared/2026-12-25-ship-rules.js checks the address and sets the shipping price;
//        it must be the same file as site/js/2026-12-25-ship-rules.js.)
//        store?: "<partner shop slug from its QR code>", discount_code?: "TWIN-XXXXX" }
// POST { action: "check_code", code, qty?, email? } -> { ok, code, percent, kind, own, min_qty, expires_at } | { error }   (live check for the checkout page)
// Codes: "thank_you" (one use, printed on a card; only works once you link it to an order in Admin → Orders) or "promo" (created in Admin → Discounts: unlimited uses between
// starts_at and expires_at, optional minimum number of twins) or "affiliate" (an influencer's own code from Admin → Influencers:
// unlimited uses while the influencer is active; the order is credited to them with commission_cents = their % of the twins total).
// or "referral" (a customer's own code from Admin → Discounts → Referrals: unlimited uses while it's on; the order counts toward their free twin.
// Used with their own email it still counts, but takes nothing off: own = true, and the page must send own_code: true so nobody is surprised by the price)
// or "free_twin" (the referral reward: one use, one twin free, shipping still paid).
// Creates a pending order (prices from the DB, never from the browser), signed photo upload slots,
// and a Stripe Checkout Session. When `customer` is sent, the contact + shipping details are saved on the
// order before payment and pre-filled on Stripe's page (via a Stripe Customer).
// Returns { url, order_number, uploads: [{ index, photo, path, token }] }   (index = item, photo = which of its photos, both from 0).
import { admin, cors, hybridStrings, json, siteOrigins, stripe } from "../_shared/util.ts";
import { cleanEmail, closeOtherCheckouts, freeIndex, withFreeUnit } from "../_shared/2026-12-29-referral.ts";
import "../_shared/2026-12-25-ship-rules.js";

const ShipRules = (globalThis as any).ShipRules;

const MAX_LINES = 20, MAX_QTY = 20, MAX_PHOTOS = 5;
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };
const SHIP_COUNTRIES = (Deno.env.get("SHIP_COUNTRIES") ?? "US").split(",").map((s) => s.trim().toUpperCase());
const US_STATES = new Set(("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ " +
  "NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(" "));
// "Standard" is the built-in default finish: it never needs a database row.
const STANDARD_FINISH = { label: "Standard", extra_cents: 0 };
// "Other: <text>" = the customer typed their own color/brand (max 40 chars, no price change).
const customOpt = (v: unknown) => {
  if (typeof v !== "string") return undefined;
  const m = v.trim().match(/^Other:\s*(.+)$/s);
  const t = m?.[1].replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return t ? { label: `Other: ${t}`, extra_cents: 0 } : undefined;
};
const show = (v: string) => v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v.startsWith("Hybrid: ") ? `Hybrid, ${v.slice(8)}` : v;
const cleanRacquet = (v: unknown) => typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) : "";

const normCode = (v: unknown) => typeof v === "string" ? v.trim().toUpperCase().replace(/\s+/g, "") : "";

// Valid = exists, inside its time window, not yet used (thank-you and free twin codes), and the cart meets any minimum.
async function findCode(db: any, raw: unknown, qty?: number, email?: unknown): Promise<{ code?: any; error?: string }> {
  const code = normCode(raw);
  if (!/^[A-Z0-9-]{4,20}$/.test(code)) return { error: "That code doesn't look right. Check it and try again." };
  const { data } = await db.from("discount_codes").select("code, kind, order_id, percent, starts_at, expires_at, used_at, min_qty, influencer_id, referral_id").eq("code", code).maybeSingle();
  if (!data) return { error: "We couldn't find that code." };
  const now = new Date();
  if ((data.kind === "thank_you" || data.kind === "free_twin") && data.used_at) return { error: "That code has already been used." };
  if (data.kind === "thank_you" && !data.order_id) return { error: "That code isn't active yet." };
  if (data.starts_at && new Date(data.starts_at) > now) return { error: "That code isn't active yet." };
  if (data.expires_at && new Date(data.expires_at) < now) return { error: "That code has expired." };
  if (data.kind === "affiliate") {
    const { data: inf } = await db.from("stores").select("id, active, commission_percent").eq("id", data.influencer_id ?? "").maybeSingle();
    if (!inf?.active) return { error: "That code isn't active right now." };
    data.commission_percent = inf.commission_percent ?? 0;
  }
  if (data.kind === "referral") {
    const { data: ref } = await db.from("referrals").select("email, active").eq("id", data.referral_id ?? "").maybeSingle();
    if (!ref?.active) return { error: "That code isn't active right now." };
    data.own = !!cleanEmail(email) && cleanEmail(email) === ref.email;
    if (data.own) data.percent = 0;
  }
  if (data.min_qty && typeof qty === "number" && qty < data.min_qty)
    return { error: `${data.code} needs at least ${data.min_qty} twins in your cart (you have ${qty}).` };
  return { code: data };
}

type Contact = { email: string; name: string; phone: string;
  address: { line1: string; line2: string | null; city: string; state: string | null; postal_code: string | null; country: string } };

function readContact(c: any): { contact?: Contact; error?: string } {
  const s = (v: unknown, max: number) => typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
  const email = s(c?.email, 254).toLowerCase();
  const name = s(c?.name, 100);
  const country = s(c?.country, 2).toUpperCase() || "US";
  if (country !== "US") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Please enter a valid email address." };
    const r = ShipRules.check(country, { name, phone: s(c?.phone, 30), line1: s(c?.line1, 200), line2: s(c?.line2, 200), city: s(c?.city, 100),
      state: s(c?.state, 100), region: s(c?.region, 100), postal_code: s(c?.postal_code, 12) });
    return r.error ? { error: r.error } : { contact: { email, name, phone: r.phone, address: r.address } };
  }
  const digits = s(c?.phone, 30).replace(/\D/g, "");
  const phone = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits[0] === "1" ? `+${digits}` : "";
  const line1 = s(c?.line1, 200), line2 = s(c?.line2, 200), city = s(c?.city, 100);
  const state = s(c?.state, 2).toUpperCase(), zip = s(c?.postal_code, 10);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Please enter a valid email address." };
  if (name.length < 2) return { error: "Please enter your full name." };
  if (!phone) return { error: "Please enter a 10-digit US phone number." };
  if (!line1 || !city) return { error: "Please enter your street address and city." };
  if (!US_STATES.has(state)) return { error: "Please choose your state." };
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Please enter a valid 5-digit ZIP code." };
  return { contact: { email, name, phone, address: { line1, line2: line2 || null, city, state, postal_code: zip, country: "US" } } };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }
  if (body?.action === "check_code") {
    const qty = Number.isInteger(body.qty) && body.qty >= 0 ? body.qty : undefined;
    const r = await findCode(admin(), body.code, qty, body.email);
    return r.error ? json({ error: r.error }, 400, h)
      : json({ ok: true, code: r.code.code, percent: r.code.percent, kind: r.code.kind, own: !!r.code.own, min_qty: r.code.min_qty, expires_at: r.code.expires_at }, 200, h);
  }

  const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length || items.length > MAX_LINES) return json({ error: "Cart is empty or too large" }, 400, h);
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 2000) : null;

  // Contact + shipping details (optional for older versions of the checkout page).
  let contact: Contact | undefined;
  if (body.customer != null) {
    const r = readContact(body.customer);
    if (r.error) return json({ error: r.error }, 400, h);
    contact = r.contact;
  }

  const db = admin();

  // Thank-you discount code (validated again here; it's only marked used once payment succeeds).
  let discount: any = null;
  if (body.discount_code) {
    const r = await findCode(db, body.discount_code, undefined, contact?.email);
    if (r.error) return json({ error: r.error }, 400, h);
    discount = r.code;
    if (discount.own && body.own_code !== true)
      return json({ error: `${discount.code} is your own code. This order counts toward your free twin, but the code doesn't take anything off. Check your new total, then continue, or remove the code.`, own_code: true }, 409, h);
    if (discount.kind === "free_twin" && await closeOtherCheckouts(db, discount.code))
      return json({ error: "That code has already been used." }, 400, h);
  }
  // Partner shop from its QR code (ignored if unknown or inactive).
  let storeId: string | null = null;
  if (typeof body.store === "string" && /^[a-z0-9][a-z0-9-]{1,39}$/.test(body.store.trim().toLowerCase())) {
    const { data: st } = await db.from("stores").select("id").eq("slug", body.store.trim().toLowerCase()).eq("kind", "shop").eq("active", true).maybeSingle();
    storeId = st?.id ?? null;
  }

  const [{ data: products }, { data: options }, { data: settings }] = await Promise.all([
    db.from("products").select("*").eq("active", true).eq("for_sale", true), // example-photo models (for_sale = false) can't be bought
    db.from("product_options").select("*").eq("active", true),
    db.from("settings").select("*").eq("id", 1).single(),
  ]);
  if (!products || !options || !settings) return json({ error: "Catalog unavailable" }, 503, h);

  const opt = (kind: string, label: unknown) => options.find((o: any) => o.kind === kind && o.label === label);
  const pick = (kind: string, label: unknown) => opt(kind, label) ?? customOpt(label);
  // Strings: a listed color, a typed one ("Other: …"), or a hybrid of the two ("Hybrid: Black mains / White crosses").
  const stringLabels = options.filter((o: any) => o.kind === "strings").map((o: any) => o.label);
  const pickStrings = (v: unknown) => pick("strings", v) ?? hybridStrings(v, stringLabels);
  const finishOpt = (label: unknown) =>
    opt("finish", label) ?? (label == null || label === "" || label === "Standard" ? STANDARD_FINISH : undefined);

  // Validate + price every line server-side.
  const lines: any[] = [];
  for (const [i, it] of items.entries()) {
    const p = products.find((x: any) => x.id === it?.product_id);
    const s = pickStrings(it?.strings), f = finishOpt(it?.finish);
    // Grip brand: optional only for carts from the older checkout page.
    const gb = it?.grip_brand == null || it.grip_brand === "" ? null : pick("grip_brand", it.grip_brand);
    // Grip color: one for every brand (brand null) or one listed for the chosen brand; or typed by the customer.
    const g = options.find((o: any) => o.kind === "grip" && o.label === it?.grip && (!o.brand || o.brand === gb?.label)) ?? customOpt(it?.grip);
    const qty = Number(it?.qty);
    if (!p || !s || !g || !f || gb === undefined || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY)
      return json({ error: `Item ${i + 1} is no longer available. Please refresh your cart.` }, 400, h);
    const sentPhotos: any[] = Array.isArray(it?.photos) ? it.photos : it?.photo ? [it.photo] : [];
    if (sentPhotos.length > MAX_PHOTOS) return json({ error: `You can add up to ${MAX_PHOTOS} photos for each racquet.` }, 400, h);
    const photoExts = sentPhotos.map((x: any) => PHOTO_TYPES[x?.type]);
    if (photoExts.some((x) => !x)) return json({ error: "Photos must be JPG, PNG, WEBP or HEIC." }, 400, h);
    if (p.requires_photo && !photoExts.length) return json({ error: `Please add a racquet photo for "${p.name}".` }, 400, h);
    const racquet = cleanRacquet(it?.racquet);
    // (The order page asks for the racquet; older carts without one still go through and can be sorted out from the notes/photo.)
    lines.push({ p, racquet, strings: s.label, grip: g.label, grip_brand: gb?.label ?? null, finish: f.label, qty, unit: p.price_cents + f.extra_cents, photoExts });
  }

  // Minimum twins for promo codes (checked against the validated cart).
  const totalQty = lines.reduce((n, l) => n + l.qty, 0);
  if (discount?.min_qty && totalQty < discount.min_qty)
    return json({ error: `${discount.code} needs at least ${discount.min_qty} twins in your cart (you have ${totalQty}).` }, 400, h);

  // Discount: each unit price rounded to the cent, so Stripe's line totals match exactly.
  // A free twin code pays for one twin instead (freeLine), so the unit prices stay as they are.
  const freeLine = discount?.kind === "free_twin" ? freeIndex(lines.map((l) => l.unit)) : -1;
  for (const l of lines) l.paid = discount && freeLine < 0 ? Math.round(l.unit * (100 - discount.percent) / 100) : l.unit;
  const subtotal = lines.reduce((n, l) => n + l.unit * l.qty, 0);
  const discountCents = freeLine >= 0 ? lines[freeLine].unit : lines.reduce((n, l) => n + (l.unit - l.paid) * l.qty, 0);
  // Influencer code: credit the order to them, commission on the twins total after the discount (shipping excluded).
  const affiliateId = discount?.kind === "affiliate" ? discount.influencer_id : null;
  const commission = affiliateId ? Math.round((subtotal - discountCents) * (discount.commission_percent ?? 0) / 100) : null;
  // US: flat price or free over the minimum (uses the pre-discount subtotal). Other countries: price by country and number of minis.
  const country = contact?.address.country ?? "US";
  let shipping = subtotal >= settings.free_shipping_over_cents ? 0 : settings.shipping_flat_cents;
  if (country !== "US") {
    const q = ShipRules.quote(country, totalQty);
    if (q.contact) return json({ error: "That's a big order for international shipping. Please message us and we'll send you a shipping price." }, 400, h);
    shipping = q.shipping;
  }

  // 1) Pending order (with the buyer's details, so unpaid checkouts still show who they were)
  const { data: order, error: oErr } = await db.from("orders")
    .insert({
      status: "pending_payment", notes, subtotal_cents: subtotal, shipping_cents: shipping, total_cents: subtotal - discountCents + shipping,
      store_id: storeId, discount_code: discount?.code ?? null, discount_cents: discountCents, affiliate_id: affiliateId, commission_cents: commission,
      referral_id: discount?.kind === "referral" ? discount.referral_id : null,
      email: contact?.email ?? null, customer_name: contact?.name ?? null, phone: contact?.phone ?? null,
      shipping_address: contact?.address ?? null,
    })
    .select("id, order_number").single();
  if (oErr || !order) return json({ error: "Could not create order" }, 500, h);

  // 2) Items (+ photo paths)
  const rows = lines.map((l, i) => ({
    order_id: order.id, product_id: l.p.id, product_name: l.racquet ? `${l.p.name}: ${l.racquet}` : l.p.name, racquet: l.racquet || null, strings: l.strings, grip: l.grip, grip_brand: l.grip_brand, finish: l.finish,
    unit_price_cents: l.unit, qty: l.qty,
    // First photo in photo_path (as before), the rest in extra_photos (2026-12-27).
    photo_path: l.photoExts.length ? `orders/${order.id}/item-${i + 1}.${l.photoExts[0]}` : null,
    extra_photos: l.photoExts.slice(1).map((ext: string, n: number) => `orders/${order.id}/item-${i + 1}-${n + 2}.${ext}`),
  }));
  const { error: iErr } = await db.from("order_items").insert(rows);
  if (iErr) { await db.from("orders").delete().eq("id", order.id); return json({ error: "Could not save items" }, 500, h); }

  // 3) Signed upload slots for photos (guest uploads straight to the private bucket, only to this path)
  //    A slot that can't be made is skipped: a photo problem never stops a sale, and Admin shows the photo as not uploaded.
  const uploads = (await Promise.all(rows.flatMap((r, index) => [r.photo_path, ...r.extra_photos].filter(Boolean).map(async (path, photo) => {
    const { data: up, error } = await db.storage.from("racquet-photos").createSignedUploadUrl(path as string);
    if (error || !up) { console.error("photo slot failed", path, error); return null; }
    return { index, photo, path: up.path, token: up.token };
  })))).filter(Boolean);

  const origin = siteOrigins().includes(req.headers.get("origin") ?? "") ? req.headers.get("origin")! : siteOrigins()[0];
  const label = `MT-${order.order_number}`;

  // 4) Stripe Customer, so Checkout opens with email, name, phone and address already filled in.
  //    If this fails (e.g. key permissions), fall back to pre-filling just the email.
  let customerId: string | null = null;
  if (contact) {
    try {
      const cus = await stripe("POST", "customers", {
        email: contact.email, name: contact.name, phone: contact.phone,
        shipping: { name: contact.name, phone: contact.phone, address: contact.address },
        metadata: { order_id: order.id, order_number: label },
      });
      customerId = cus.id;
      await db.from("orders").update({ stripe_customer_id: customerId }).eq("id", order.id);
    } catch (e) {
      console.error("Stripe customer create failed; falling back to email prefill", e);
    }
  }

  // 5) Stripe Checkout Session
  const absImg = (src: string) =>
    !src ? undefined : /^https:\/\//.test(src) ? [src] : origin.startsWith("https://") ? [`${origin}/${src.replace(/^\//, "")}`] : undefined;
  try {
    const session = await stripe("POST", "checkout/sessions", {
      mode: "payment",
      client_reference_id: order.id,
      metadata: { order_id: order.id, order_number: label, ...(discount ? { discount_code: discount.code } : {}) },
      payment_intent_data: { metadata: { order_id: order.id, order_number: label }, description: `MINI TWIN order ${label}` },
      ...(customerId
        ? { customer: customerId, customer_update: { shipping: "auto", name: "auto" } }
        : contact ? { customer_email: contact.email } : {}),
      line_items: (freeLine >= 0 ? withFreeUnit(lines, freeLine) : lines).map((l) => ({
        quantity: l.qty,
        price_data: {
          currency: "usd",
          unit_amount: l.paid,
          product_data: {
            name: l.racquet ? `${l.p.name}: ${l.racquet}` : l.p.name,
            description: `Strings: ${show(l.strings)} · Grip: ${l.grip_brand ? `${show(l.grip_brand)}, ` : ""}${show(l.grip)}${l.finish !== "Standard" ? ` · ${l.finish}` : ""}`
              + (freeLine >= 0 ? (l.paid ? "" : ` · Free with code ${discount.code}`) : discount?.percent ? ` · ${discount.percent}% off with code ${discount.code}` : ""),
            images: absImg(l.p.img),
          },
        },
      })),
      shipping_address_collection: { allowed_countries: contact ? [country] : SHIP_COUNTRIES } /* locked: the shipping price was set for this country */,
      shipping_options: [{
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: country !== "US" ? `Shipping to ${ShipRules.get(country).name}` : shipping ? "Standard shipping" : "Free shipping",
          fixed_amount: { amount: shipping, currency: "usd" },
        },
      }],
      phone_number_collection: { enabled: true },
      success_url: `${origin}/success.html?order=${label}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout.html?canceled=1`,
    });
    await db.from("orders").update({ stripe_session_id: session.id }).eq("id", order.id);
    return json({ url: session.url, order_number: label, uploads }, 200, h);
  } catch (e) {
    console.error(e);
    await db.from("orders").delete().eq("id", order.id);
    return json({ error: "Payment is unavailable right now. Please try again shortly." }, 502, h);
  }
});
