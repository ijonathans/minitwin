// POST { order_id }  (admin only: called from Admin → Orders after an order is marked Shipped)
// Emails the customer their tracking number (plus up to 4 photos of the finished twin, shown inside the email)
// and records shipped_email_at on the order.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { admin, cors, env, esc, json, orderLabel } from "../_shared/util.ts";

const CARRIERS: Record<string, { name: string; url: (n: string) => string }> = {
  usps: { name: "USPS", url: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}` },
  ups: { name: "UPS", url: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}` },
  fedex: { name: "FedEx", url: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}` },
};
const show = (v: string | null) => v && v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v ?? "";

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  // 1) Only signed-in admins: verify the caller's session token, then check the admins table.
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
  if (order.status !== "shipped") return json({ error: "Mark the order as Shipped first." }, 400, h);
  if (!order.tracking_number) return json({ error: "Add a tracking number first." }, 400, h);
  if (!order.email) return json({ error: "This order has no customer email." }, 400, h);

  const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), replyTo = env("ADMIN_EMAIL");
  if (!key || !from) return json({ error: "Email isn't set up (Resend)." }, 500, h);

  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id).order("id");
  const label = orderLabel(order.order_number);
  const c = CARRIERS[order.carrier ?? ""];
  const trackUrl = c ? c.url(order.tracking_number) : null;
  const a = order.shipping_address ?? {};
  const addr = [order.customer_name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(" ")]
    .filter(Boolean).map(esc).join("<br>");
  const first = (order.customer_name || "").trim().split(/\s+/)[0];

  // Photos of the finished twin: private storage → inline attachments (cid:) so they show inside the email.
  const attachments: any[] = [];
  for (const [i, path] of (order.shipped_photos ?? []).slice(0, 4).entries()) {
    const { data: blob, error } = await db.storage.from("shipped-photos").download(path);
    if (error || !blob) { console.error("photo download failed", path, error); continue; }
    const ext = path.split(".").pop()?.toLowerCase() === "png" ? "png" : "jpg";
    attachments.push({ filename: `${label}-photo-${i + 1}.${ext}`, content: encodeBase64(new Uint8Array(await blob.arrayBuffer())),
                       content_type: ext === "png" ? "image/png" : "image/jpeg", content_id: `twin-photo-${i + 1}` });
  }
  const photos = attachments.length ? `<h3 style="margin-bottom:6px">Your twin, before it left the workshop</h3>
    <div>${attachments.map((a, i) => `<img src="cid:${a.content_id}" alt="Photo ${i + 1} of your finished twin" width="260"
      style="width:260px;max-width:100%;height:auto;border-radius:10px;margin:0 8px 8px 0;display:inline-block;vertical-align:top">`).join("")}</div>` : "";
  const list = (items ?? []).map((i: any) =>
    `<li style="margin:4px 0">${esc(i.product_name)} × ${i.qty}<br><span style="color:#666;font-size:13px">Strings: ${esc(show(i.strings))} · Grip: ${i.grip_brand ? `${esc(show(i.grip_brand))}, ` : ""}${esc(show(i.grip))}</span></li>`).join("");

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1d1d">
    <h2>${first ? `${esc(first)}, your` : "Your"} twin is on its way!</h2>
    <p>Order <strong>${label}</strong> has shipped${c ? ` with <strong>${c.name}</strong>` : ""}.</p>
    <div style="margin:18px 0;padding:16px;border:1px solid #183E2C;border-radius:10px;background:#F3EDE1">
      <div style="font-size:13px;color:#55695c">Tracking number</div>
      <div style="font-size:18px;font-weight:bold;letter-spacing:1px;margin:2px 0 10px">${esc(order.tracking_number)}</div>
      ${trackUrl ? `<a href="${trackUrl}" style="display:inline-block;background:#183E2C;color:#F3EDE1;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:bold">Track package</a>` : ""}
    </div>
    ${photos}
    <h3 style="margin-bottom:4px">In the box</h3><ul style="padding-left:18px;margin-top:4px">${list}</ul>
    <h3 style="margin-bottom:4px">Shipping to</h3><p style="margin-top:4px">${addr}</p>
    <p>Once it arrives, clip it on, snap a pic and tag us <strong>@minitwin.co</strong>.</p>
    <p style="color:#666;font-size:13px">Questions? Just reply to this email.</p></div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.email], subject: `Your MINI TWIN order ${label} has shipped`, html, reply_to: replyTo || undefined,
      ...(attachments.length ? { attachments } : {}) }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }

  const sentAt = new Date().toISOString();
  await db.from("orders").update({ shipped_email_at: sentAt }).eq("id", order.id);
  return json({ ok: true, to: order.email, sent_at: sentAt, photos: attachments.length }, 200, h);
});
