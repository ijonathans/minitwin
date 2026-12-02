// POST { order_id }  (admin only: "Send review request" in Admin → Orders, for Shipped orders)
// Emails the customer from hello@minitwin.store with a link to minitwin.store/review.html?t=<resume_token>,
// then records review_email_at. Sender: REMINDER_FROM_EMAIL secret if set, else "Jonathan from MINI TWIN <hello@minitwin.store>".
import { admin, cors, env, esc, json, orderLabel, siteOrigins } from "../_shared/util.ts";

const INSTAGRAM = "https://instagram.com/minitwin.co";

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
  if (order.status !== "shipped") return json({ error: "Review requests are for Shipped orders." }, 400, h);
  if (!order.email) return json({ error: "This order has no customer email." }, 400, h);
  const { data: done } = await db.from("community_posts").select("id").eq("order_id", order.id).maybeSingle();
  if (done) return json({ error: "This customer already left a review." }, 400, h);

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);

  const site = siteOrigins()[0];
  const reviewUrl = `${site}/review.html?t=${order.resume_token}`;
  const siteHost = site.replace(/^https?:\/\//, "");
  const first = (order.customer_name || "").trim().split(/\s+/)[0];

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1d1d;font-size:15px;line-height:1.5">
    <p>${first ? `Hi ${esc(first)},` : "Hi there,"}</p>
    <p>Your Mini Twin should have landed by now. We'd love to hear how it turned out.</p>
    <p style="margin:22px 0"><a href="${reviewUrl}" style="display:inline-block;background:#183E2C;color:#F3EDE1;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">Leave a quick review</a></p>
    <p>It takes a minute: a star rating, a few words, and a photo of it on your bag if you have one.</p>
    <p>Thanks,<br>Jonathan<br><span style="color:#55695c">Mini Twin | <a href="${site}" style="color:#55695c">${esc(siteHost)}</a> | <a href="${INSTAGRAM}" style="color:#55695c">@minitwin.co</a></span></p>
  </div>`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

Your Mini Twin should have landed by now. We'd love to hear how it turned out.

Leave a quick review: ${reviewUrl}

It takes a minute: a star rating, a few words, and a photo of it on your bag if you have one.

Thanks,
Jonathan
Mini Twin | ${siteHost} | @minitwin.co (${INSTAGRAM})`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.email], reply_to: replyTo, subject: "How's your twin? - Mini Twin", html, text }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }

  const sentAt = new Date().toISOString();
  await db.from("orders").update({ review_email_at: sentAt }).eq("id", order.id);
  return json({ ok: true, to: order.email, sent_at: sentAt, order_number: orderLabel(order.order_number) }, 200, h);
});
