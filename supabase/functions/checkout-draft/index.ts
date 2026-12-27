// Public (no sign-in), added 2026-12-11. Saves a checkout the shopper started, so Admin can send a reminder if they don't pay.
// POST { action: "save", token?, email, name?, phone?, items: [cart lines], visitor_id?, country?, discount_code? } → { token }
//        country is only sent once the shopper picked one or typed an address (2026-12-26), so a reminder never guesses the shipping price.
//      { action: "restore", token } → { items, email, name, phone, country, discount_code }   (the "Finish my order" link in the reminder email)
//      { action: "unsubscribe", token } → { ok }                       (marks every saved checkout for that email)
// The table is not readable from the site; only this function writes it and only admins read it.
import { admin, cors, json } from "../_shared/util.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[<>]/g, "").trim().replace(/\s+/g, " ").slice(0, max) : "";
const MAX_LINES = 30, MAX_NEW_PER_DAY = 10;

function cleanItems(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_LINES).map((l: any) => {
    const o = l?.opts ?? {};
    const qty = Math.min(50, Math.max(1, Math.floor(Number(l?.qty) || 1)));
    return { key: s(l?.key, 300), id: s(l?.id, 80), qty,
      opts: { racquet: s(o.racquet, 100) || null, strings: s(o.strings, 80), grip_brand: s(o.grip_brand, 80) || null, grip: s(o.grip, 80), finish: s(o.finish, 40) || "Standard" } };
  }).filter((l) => l.id);
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid request" }, 400, h); }
  const db = admin();
  const token = typeof b?.token === "string" && UUID_RE.test(b.token) ? b.token : null;

  if (b?.action === "restore" || b?.action === "unsubscribe") {
    if (!token) return json({ error: "This link isn't valid." }, 400, h);
    const { data: d } = await db.from("checkout_drafts").select("id, email, name, phone, items, country, discount_code").eq("token", token).maybeSingle();
    if (!d) return json({ error: "This link has expired." }, 404, h);
    if (b.action === "restore") return json({ items: d.items, email: d.email, name: d.name, phone: d.phone, country: d.country, discount_code: d.discount_code }, 200, h);
    await db.from("checkout_drafts").update({ unsubscribed_at: new Date().toISOString() }).eq("email", d.email).is("unsubscribed_at", null);
    return json({ ok: true }, 200, h);
  }

  if (b?.action !== "save") return json({ error: "Invalid request" }, 400, h);
  const email = s(b?.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ error: "Invalid email" }, 400, h);
  const items = cleanItems(b?.items);
  const name = s(b?.name, 100) || null, phone = s(b?.phone, 30) || null, visitor = s(b?.visitor_id, 64) || null;
  const country = /^[A-Z]{2}$/.test(b?.country ?? "") ? b.country : null;
  const code = /^[A-Z0-9-]{4,20}$/.test(b?.discount_code ?? "") ? b.discount_code : null;

  // Value shown in Admin: product prices × qty (finish extras ignored; Admin shows it as an estimate).
  const ids = [...new Set(items.map((l) => l.id))];
  const { data: products } = ids.length ? await db.from("products").select("id, price_cents").in("id", ids) : { data: [] };
  const price = (id: string) => products?.find((p: any) => p.id === id)?.price_cents ?? 0;
  const row = { email, name, phone, items, item_count: items.reduce((n, l) => n + l.qty, 0), value_cents: items.reduce((n, l) => n + price(l.id) * l.qty, 0),
                visitor_id: visitor, country, discount_code: code, updated_at: new Date().toISOString() };
  // Someone who unsubscribed before stays unsubscribed.
  const { count: unsub } = await db.from("checkout_drafts").select("id", { count: "exact", head: true }).eq("email", email).not("unsubscribed_at", "is", null);
  const extra = unsub ? { unsubscribed_at: new Date().toISOString() } : {};

  if (token) {
    const { data: upd } = await db.from("checkout_drafts").update({ ...row, ...extra }).eq("token", token).select("token").maybeSingle();
    if (upd) return json({ token: upd.token }, 200, h);
  }
  if (visitor) {
    const since = new Date(Date.now() - 86400000).toISOString();
    const { count } = await db.from("checkout_drafts").select("id", { count: "exact", head: true }).eq("visitor_id", visitor).gte("created_at", since);
    if ((count ?? 0) >= MAX_NEW_PER_DAY) return json({ token: null }, 200, h); // quietly stop saving; checkout still works
  }
  const { data: ins, error } = await db.from("checkout_drafts").insert({ ...row, ...extra }).select("token").single();
  if (error) { console.error(error); return json({ error: "Could not save" }, 500, h); }
  return json({ token: ins.token }, 200, h);
});
