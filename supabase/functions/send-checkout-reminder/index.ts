// POST { draft_id }  (admin only: "Send reminder" in Admin → Orders → Abandoned checkouts), added 2026-12-11.
// Emails the shopper their saved cart with a "Finish my order" link (minitwin.store/checkout?restore=<token>)
// and an unsubscribe link, then records reminded_at. Sender: REMINDER_FROM_EMAIL if set, else hello@minitwin.store.
// Since 2026-12-26: same design as the payment reminder, uses the saved country and discount code, and won't send if they have an unpaid order
// (that order's own payment reminder is the right email).
import "../_shared/2026-12-25-ship-rules.js";
import { admin, cors, env, json, orderLabel, siteOrigins } from "../_shared/util.ts";
import { checkoutReminder } from "../_shared/email.ts";
import { cleanEmail } from "../_shared/2026-12-29-referral.ts";

const ShipRules = (globalThis as any).ShipRules;
const UNPAID_DAYS = 14; // keep the same as Admin → Abandoned checkouts

// The saved code, if it would still work at checkout right now (same rules as create-checkout).
async function liveCode(db: any, code: string | null, qty: number, email: string) {
  if (!code) return null;
  const { data: c } = await db.from("discount_codes").select("code, kind, order_id, percent, starts_at, expires_at, used_at, min_qty, influencer_id, referral_id").eq("code", code).maybeSingle();
  const now = new Date();
  if (!c || (c.kind === "thank_you" && (c.used_at || !c.order_id)) || (c.kind === "free_twin" && c.used_at) || (c.starts_at && new Date(c.starts_at) > now) || (c.expires_at && new Date(c.expires_at) < now)) return null;
  if (c.min_qty && qty < c.min_qty) return null;
  if (c.kind === "affiliate") {
    const { data: inf } = await db.from("stores").select("active").eq("id", c.influencer_id ?? "").maybeSingle();
    if (!inf?.active) return null;
  }
  if (c.kind === "referral") {
    const { data: ref } = await db.from("referrals").select("email, active").eq("id", c.referral_id ?? "").maybeSingle();
    if (!ref?.active || ref.email === cleanEmail(email)) return null; // their own code takes nothing off
  }
  return c;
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
  const { data: d } = await db.from("checkout_drafts").select("*").eq("id", body?.draft_id ?? "").maybeSingle();
  if (!d) return json({ error: "Checkout not found." }, 404, h);
  if (d.unsubscribed_at) return json({ error: "They unsubscribed, so no reminder can be sent." }, 400, h);
  const sameEmail = d.email.replace(/[\\%_]/g, (m: string) => "\\" + m);
  const { data: unpaid } = await db.from("orders").select("order_number").ilike("email", sameEmail).eq("status", "pending_payment").eq("is_manual", false)
    .gte("created_at", new Date(Date.now() - UNPAID_DAYS * 86400000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (unpaid) return json({ error: `They already have an unpaid order. Open ${orderLabel(unpaid.order_number)} and click Send payment reminder instead.` }, 400, h);
  const { count: ordered } = await db.from("orders").select("id", { count: "exact", head: true }).ilike("email", sameEmail).gte("created_at", d.created_at);
  if (ordered) return json({ error: "They've already placed an order since. Check Orders." }, 400, h);

  const [{ data: products }, { data: options }, { data: settings }] = await Promise.all([
    db.from("products").select("id, name, price_cents, active"), db.from("product_options").select("kind, label, extra_cents"),
    db.from("settings").select("shipping_flat_cents, free_shipping_over_cents").eq("id", 1).single(),
  ]);
  const items = (d.items ?? []).map((l: any) => {
    const p = products?.find((x: any) => x.id === l.id && x.active); if (!p) return null;
    const fin = options?.find((o: any) => o.kind === "finish" && o.label === l.opts?.finish)?.extra_cents ?? 0;
    return { product_name: l.opts?.racquet ? `${p.name}: ${l.opts.racquet}` : p.name, qty: l.qty, unit_price_cents: p.price_cents + fin,
             strings: l.opts?.strings, grip: l.opts?.grip, grip_brand: l.opts?.grip_brand, finish: l.opts?.finish };
  }).filter(Boolean);
  if (!items.length) return json({ error: "Their cart has nothing that's still for sale." }, 400, h);
  const subtotal = items.reduce((n: number, i: any) => n + i.unit_price_cents * i.qty, 0);
  const freeOver = settings?.free_shipping_over_cents ?? 0, flat = settings?.shipping_flat_cents ?? 0;
  const qty = items.reduce((n: number, i: any) => n + i.qty, 0);
  // US: flat or free over the minimum. Other countries: same price list as checkout. Unknown country, or too many minis for a set price: null.
  const quote = d.country && d.country !== "US" ? ShipRules.quote(d.country, qty) : null;
  const shipping = d.country === "US" ? (subtotal >= freeOver ? 0 : flat) : quote && !quote.contact ? quote.shipping : null;
  const code = await liveCode(db, d.discount_code, qty, d.email);
  const freeTwin = code?.kind === "free_twin"; // one twin free, not 100% off everything
  const discount = freeTwin ? Math.max(...items.map((i: any) => i.unit_price_cents)) : code ? items.reduce((n: number, i: any) => n + (i.unit_price_cents - Math.round(i.unit_price_cents * (100 - code.percent) / 100)) * i.qty, 0) : 0;

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);
  const site = siteOrigins()[0];
  const m = checkoutReminder({ name: d.name, items, subtotalCents: subtotal, shippingCents: shipping, code: code?.code, percent: freeTwin ? 0 : code?.percent, discountCents: discount },
    site, `${site}/checkout?restore=${d.token}`, `${site}/unsubscribe?t=${d.token}`);
  // Preview (2026-12-26): Admin shows the exact email first; nothing is sent or recorded.
  if (body?.preview === true) return json({ preview: true, to: d.email, from, subject: m.subject, html: m.html }, 200, h);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [d.email], reply_to: replyTo, subject: m.subject, html: m.html, text: m.text,
      headers: { "List-Unsubscribe": `<${site}/unsubscribe?t=${d.token}>` } }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }
  const sentAt = new Date().toISOString();
  await db.from("checkout_drafts").update({ reminded_at: sentAt, reminder_count: (d.reminder_count ?? 0) + 1 }).eq("id", d.id);
  return json({ ok: true, to: d.email, sent_at: sentAt }, 200, h);
});
