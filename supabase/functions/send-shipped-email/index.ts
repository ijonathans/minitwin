// POST { order_id }  (admin only: called from Admin → Orders after an order is marked Shipped)
// Emails the customer their tracking number (plus up to 4 photos of the finished twin, shown inside the email)
// and records shipped_email_at on the order.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { admin, cors, env, json, orderLabel, siteOrigins } from "../_shared/util.ts";
import { shipped } from "../_shared/email.ts";

const CARRIERS: Record<string, { name: string; url: (n: string) => string }> = {
  usps: { name: "USPS", url: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}` },
  ups: { name: "UPS", url: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}` },
  fedex: { name: "FedEx", url: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}` },
};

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
  // Photos of the finished twin: private storage → inline attachments (cid:) so they show inside the email.
  const attachments: any[] = [];
  for (const [i, path] of (order.shipped_photos ?? []).slice(0, 4).entries()) {
    const { data: blob, error } = await db.storage.from("shipped-photos").download(path);
    if (error || !blob) { console.error("photo download failed", path, error); continue; }
    const ext = path.split(".").pop()?.toLowerCase() === "png" ? "png" : "jpg";
    attachments.push({ filename: `${label}-photo-${i + 1}.${ext}`, content: encodeBase64(new Uint8Array(await blob.arrayBuffer())),
                       content_type: ext === "png" ? "image/png" : "image/jpeg", content_id: `twin-photo-${i + 1}` });
  }
  const m = shipped(order, items ?? [], siteOrigins()[0], { carrierName: c?.name, trackUrl, photoCids: attachments.map((x) => x.content_id) });

  // Preview (2026-12-26): Admin shows the exact email first; nothing is sent or recorded. Photos are put straight into the page.
  if (body?.preview === true) {
    const html = attachments.reduce((t, x) => t.replaceAll(`cid:${x.content_id}`, `data:${x.content_type};base64,${x.content}`), m.html);
    return json({ preview: true, to: order.email, from, subject: m.subject, html }, 200, h);
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.email], subject: m.subject, html: m.html, text: m.text, reply_to: replyTo || undefined,
      ...(attachments.length ? { attachments } : {}) }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }

  const sentAt = new Date().toISOString();
  await db.from("orders").update({ shipped_email_at: sentAt }).eq("id", order.id);
  return json({ ok: true, to: order.email, sent_at: sentAt, photos: attachments.length }, 200, h);
});
