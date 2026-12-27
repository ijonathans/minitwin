// POST { order_id }  (admin only: "Send payment reminder" in Admin → Orders, for orders still Pending payment)
// Emails the customer a reminder from hello@minitwin.store with a pay link (minitwin.store/pay.html?t=<resume_token>)
// that opens a fresh checkout for the same order, then records reminder_sent_at.
// Sender: REMINDER_FROM_EMAIL secret if set, otherwise "Jonathan from MINI TWIN <hello@minitwin.store>".
import { admin, cors, env, json, orderLabel, siteOrigins } from "../_shared/util.ts";
import { paymentReminder } from "../_shared/email.ts";

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  // Only signed-in admins: verify the caller's session token, then check the admins table.
  const db = admin();
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!user) return json({ error: "Please sign in again." }, 401, h);
  const { data: isAdmin } = await db.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!isAdmin) return json({ error: "Not allowed." }, 403, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }
  const { data: order } = await db.from("orders").select("*").eq("id", body?.order_id ?? "").maybeSingle();
  if (!order) return json({ error: "Order not found." }, 404, h);
  if (order.status !== "pending_payment") return json({ error: "Reminders are only for orders that are still Pending payment." }, 400, h);
  if (!order.email) return json({ error: "This order has no customer email." }, 400, h);

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);

  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id).order("id");
  const site = siteOrigins()[0];
  const payUrl = `${site}/pay.html?t=${order.resume_token}`;
  const m = paymentReminder(order, items ?? [], site, payUrl);

  // Preview (2026-12-26): Admin shows the exact email first; nothing is sent or recorded.
  if (body?.preview === true) return json({ preview: true, to: order.email, from, subject: m.subject, html: m.html }, 200, h);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.email], reply_to: replyTo, subject: m.subject, html: m.html, text: m.text }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }

  const sentAt = new Date().toISOString();
  await db.from("orders").update({ reminder_sent_at: sentAt }).eq("id", order.id);
  return json({ ok: true, to: order.email, sent_at: sentAt, order_number: orderLabel(order.order_number) }, 200, h);
});
