// POST (admin only: "+ Gifted order" in Admin → Orders)
// { influencer_id, customer: { email, name, phone?, line1, line2?, city, state, postal_code },
//   items: [{ product_id, racquet?, strings, grip, grip_brand?, finish, qty, photo?: { type } }], notes?, gift_cost_cents? }
// Creates a free order for an influencer: no Stripe, no receipt email. Prices come from the database and the
// full retail value is recorded as the discount, so the total is $0. Status "paid" (shows in To do), paid_at stays
// empty so gifts never count as revenue. Returns { order_id, order_number, uploads: [{ index, path, token }] }.
import { admin, cors, hybridStrings, json } from "../_shared/util.ts";

const MAX_LINES = 20, MAX_QTY = 20;
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };
const US_STATES = new Set(("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ " +
  "NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(" "));
const STANDARD_FINISH = { label: "Standard", extra_cents: 0 };
const customOpt = (v: unknown) => {
  if (typeof v !== "string") return undefined;
  const m = v.trim().match(/^Other:\s*(.+)$/s);
  const t = m?.[1].replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return t ? { label: `Other: ${t}`, extra_cents: 0 } : undefined;
};

function readContact(c: any) {
  const s = (v: unknown, max: number) => typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
  const email = s(c?.email, 254).toLowerCase(), name = s(c?.name, 100);
  const digits = s(c?.phone, 30).replace(/\D/g, "");
  const phone = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits[0] === "1" ? `+${digits}` : "";
  const line1 = s(c?.line1, 200), line2 = s(c?.line2, 200), city = s(c?.city, 100);
  const state = s(c?.state, 2).toUpperCase(), zip = s(c?.postal_code, 10);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Enter their email (needed for the shipping and review emails)." };
  if (name.length < 2) return { error: "Enter their full name." };
  if (digits && !phone) return { error: "Phone must be a 10-digit US number (or leave it empty)." };
  if (!line1 || !city) return { error: "Enter the street address and city." };
  if (!US_STATES.has(state)) return { error: "Choose the state." };
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Enter a valid 5-digit ZIP code." };
  return { contact: { email, name, phone: phone || null, address: { line1, line2: line2 || null, city, state, postal_code: zip, country: "US" } } };
}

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

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }

  const { data: inf } = await db.from("stores").select("id, name, kind").eq("id", body?.influencer_id ?? "").maybeSingle();
  if (!inf || inf.kind !== "influencer") return json({ error: "Pick the influencer this gift is for." }, 400, h);
  const rc = readContact(body.customer);
  if (rc.error) return json({ error: rc.error }, 400, h);
  const contact = rc.contact!;
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length || items.length > MAX_LINES) return json({ error: "Add at least one twin." }, 400, h);
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null;
  const cost = body.gift_cost_cents == null || body.gift_cost_cents === "" ? null : Number(body.gift_cost_cents);
  if (cost !== null && (!Number.isInteger(cost) || cost < 0 || cost > 1_000_000)) return json({ error: "Cost must be a dollar amount." }, 400, h);

  const [{ data: products }, { data: options }] = await Promise.all([
    db.from("products").select("*"), db.from("product_options").select("*"),
  ]);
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
    const s = pickStrings(it?.strings), g = pick("grip", it?.grip), f = finishOpt(it?.finish);
    const gb = it?.grip_brand == null || it.grip_brand === "" ? null : pick("grip_brand", it.grip_brand);
    const qty = Number(it?.qty);
    if (!p) return json({ error: `Twin ${i + 1}: pick a product.` }, 400, h);
    if (!s || !g || !f || gb === undefined) return json({ error: `Twin ${i + 1}: pick strings, grip and finish.` }, 400, h);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return json({ error: `Twin ${i + 1}: quantity must be 1 to ${MAX_QTY}.` }, 400, h);
    const photoExt = it?.photo ? PHOTO_TYPES[it.photo.type] : undefined;
    if (it?.photo && !photoExt) return json({ error: "Photo must be JPG, PNG, WEBP or HEIC." }, 400, h);
    const racquet = typeof it?.racquet === "string" ? it.racquet.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) : "";
    lines.push({ p, racquet, strings: s.label, grip: g.label, grip_brand: gb?.label ?? null, finish: f.label, qty, unit: p.price_cents + f.extra_cents, photoExt });
  }
  const subtotal = lines.reduce((n, l) => n + l.unit * l.qty, 0);

  const { data: order, error: oErr } = await db.from("orders").insert({
    status: "paid", is_gift: true, influencer_id: inf.id, gift_post_status: "waiting", gift_cost_cents: cost,
    notes, subtotal_cents: subtotal, discount_cents: subtotal, shipping_cents: 0, total_cents: 0,
    email: contact.email, customer_name: contact.name, phone: contact.phone, shipping_address: contact.address,
  }).select("id, order_number").single();
  if (oErr || !order) { console.error(oErr); return json({ error: "Could not create the order." }, 500, h); }

  const rows = lines.map((l, i) => ({
    order_id: order.id, product_id: l.p.id, product_name: l.racquet ? `${l.p.name}: ${l.racquet}` : l.p.name, racquet: l.racquet || null, strings: l.strings, grip: l.grip, grip_brand: l.grip_brand, finish: l.finish,
    unit_price_cents: l.unit, qty: l.qty, photo_path: l.photoExt ? `orders/${order.id}/item-${i + 1}.${l.photoExt}` : null,
  }));
  const { error: iErr } = await db.from("order_items").insert(rows);
  if (iErr) { await db.from("orders").delete().eq("id", order.id); return json({ error: "Could not save the twins." }, 500, h); }

  const uploads: any[] = [];
  for (const [i, r] of rows.entries()) {
    if (!r.photo_path) continue;
    const { data: up } = await db.storage.from("racquet-photos").createSignedUploadUrl(r.photo_path);
    if (up) uploads.push({ index: i, path: up.path, token: up.token });
  }
  return json({ order_id: order.id, order_number: `MT-${order.order_number}`, uploads }, 200, h);
});
