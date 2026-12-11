// POST { draft_id }  (admin only: "Send reminder" in Admin → Orders → Abandoned checkouts), added 2026-12-11.
// Emails the shopper their saved cart with a "Finish my order" link (minitwin.store/checkout?restore=<token>)
// and an unsubscribe link, then records reminded_at. Sender: REMINDER_FROM_EMAIL if set, else hello@minitwin.store.
import { admin, cors, env, json, siteOrigins } from "../_shared/util.ts";
import { checkoutReminder } from "../_shared/email.ts";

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
  const { count: ordered } = await db.from("orders").select("id", { count: "exact", head: true }).ilike("email", d.email.replace(/[\\%_]/g, (m: string) => "\\" + m)).gte("created_at", d.created_at);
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
  const shipping = subtotal >= freeOver ? 0 : flat;

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);
  const site = siteOrigins()[0];
  const m = checkoutReminder({ name: d.name, items, subtotalCents: subtotal, shippingCents: shipping, freeLeftCents: Math.max(0, freeOver - subtotal) },
    site, `${site}/checkout?restore=${d.token}`, `${site}/unsubscribe?t=${d.token}`);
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
