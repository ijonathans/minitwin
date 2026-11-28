// POST { order_id }  (admin only: "Send payment reminder" in Admin → Orders, for orders still Pending payment)
// Emails the customer a reminder from hello@minitwin.store with a pay link (minitwin.store/pay.html?t=<resume_token>)
// that opens a fresh checkout for the same order, then records reminder_sent_at.
// Sender: REMINDER_FROM_EMAIL secret if set, otherwise "Jonathan from MINI TWIN <hello@minitwin.store>".
import { admin, cors, env, esc, json, orderLabel, siteOrigins, usd } from "../_shared/util.ts";

const show = (v: string | null) => v && v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v ?? "";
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
  if (order.status !== "pending_payment") return json({ error: "Reminders are only for orders that are still Pending payment." }, 400, h);
  if (!order.email) return json({ error: "This order has no customer email." }, 400, h);

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);

  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id).order("id");
  const site = siteOrigins()[0];
  const payUrl = `${site}/pay.html?t=${order.resume_token}`;
  const siteHost = site.replace(/^https?:\/\//, "");
  const first = (order.customer_name || "").trim().split(/\s+/)[0];
  const hi = first ? `Hi ${esc(first)},` : "Hi there,";

  const list = (items ?? []).map((i: any) =>
    `<tr><td style="padding:6px 0">${esc(i.product_name)}${i.qty > 1 ? ` × ${i.qty}` : ""}<br><span style="color:#666;font-size:13px">Strings: ${esc(show(i.strings))} · Grip: ${i.grip_brand ? `${esc(show(i.grip_brand))}, ` : ""}${esc(show(i.grip))}</span></td></tr>`).join("");

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1d1d;font-size:15px;line-height:1.5">
    <p>${hi}</p>
    <p>Looks like you left a Mini Twin order in your cart. It's still there whenever you're ready:</p>
    <div style="margin:16px 0;padding:14px 16px;border:1px solid #183E2C;border-radius:10px;background:#F3EDE1">
      <table style="width:100%;border-collapse:collapse;font-size:15px">${list}
        <tr><td style="padding-top:8px;border-top:1px solid #d9d2c3"><strong>Total ${usd(order.total_cents)}</strong>${order.shipping_cents ? " incl. shipping" : " · free shipping"}</td></tr></table>
      <p style="margin:14px 0 2px"><a href="${payUrl}" style="display:inline-block;background:#183E2C;color:#F3EDE1;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:bold">Complete my order</a></p>
    </div>
    <p>Each one is custom-built to match your racquet's colors, strings and grip. Make sure to let us know what kind of overgrip and string you have!</p>
    <p>If you have any questions before ordering, just reply to this email.</p>
    <p>Thanks,<br>Jonathan<br><span style="color:#55695c">Mini Twin | <a href="${site}" style="color:#55695c">${esc(siteHost)}</a> | <a href="${INSTAGRAM}" style="color:#55695c">@minitwin.co</a></span></p>
  </div>`;

  const text = `${first ? `Hi ${first},` : "Hi there,"}

Looks like you left a Mini Twin order in your cart. It's still there whenever you're ready:
${(items ?? []).map((i: any) => `- ${i.product_name}${i.qty > 1 ? ` x ${i.qty}` : ""} (strings: ${show(i.strings)}, grip: ${i.grip_brand ? `${show(i.grip_brand)}, ` : ""}${show(i.grip)})`).join("\n")}
Total ${usd(order.total_cents)}

Complete my order: ${payUrl}

Each one is custom-built to match your racquet's colors, strings and grip. Make sure to let us know what kind of overgrip and string you have!

If you have any questions before ordering, just reply to this email.

Thanks,
Jonathan
Mini Twin | ${siteHost} | @minitwin.co (${INSTAGRAM})`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.email], reply_to: replyTo, subject: "You left something in your cart - Mini Twin", html, text }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }

  const sentAt = new Date().toISOString();
  await db.from("orders").update({ reminder_sent_at: sentAt }).eq("id", order.id);
  return json({ ok: true, to: order.email, sent_at: sentAt, order_number: orderLabel(order.order_number) }, 200, h);
});
