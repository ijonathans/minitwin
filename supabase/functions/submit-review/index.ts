// Public. The review page (minitwin.store/review.html?t=<resume_token>) talks to this function.
//   POST { action: "get", token }      -> { order_number, first_name, author, twins: [names], reviewed }
//   POST { action: "submit", token, rating 1-5, body (max 600), author (max 40), photo?: { type } }
//        -> saves a hidden review (active = false) linked to the order, emails ADMIN_EMAIL,
//           returns { ok, upload?: { path, token } } (signed upload slot in community-images)
//   POST { action: "photo", token }    -> after the upload, attaches the photo to the review.
// One review per order. Only Shipped or Complete orders can be reviewed. The admin approves it in Admin → Reviews (tick Visible).
import { admin, cors, env, json, orderLabel, siteOrigins } from "../_shared/util.ts";
import { adminNewReview } from "../_shared/email.ts";

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[<>]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max) : "";
const defaultAuthor = (name: string | null) => {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!UUID.test(token)) return json({ error: "This review link isn't valid." }, 400, h);

  const db = admin();
  const { data: order } = await db.from("orders")
    .select("id, order_number, status, customer_name, email, order_items(product_name, qty)")
    .eq("resume_token", token).maybeSingle();
  if (!order) return json({ error: "This review link isn't valid." }, 404, h);
  if (order.status !== "shipped" && order.status !== "complete") return json({ error: "This order can't be reviewed yet." }, 400, h);
  const { data: existing } = await db.from("community_posts").select("id, image_url, created_at").eq("order_id", order.id).maybeSingle();

  if (body.action === "get") {
    return json({
      order_number: orderLabel(order.order_number),
      first_name: (order.customer_name || "").trim().split(/\s+/)[0] || "",
      author: defaultAuthor(order.customer_name),
      twins: (order.order_items || []).map((i: any) => i.product_name),
      reviewed: !!existing,
    }, 200, h);
  }

  if (body.action === "photo") {
    // Attach the uploaded photo (only if the file really is in storage, and only within an hour of the review).
    if (!existing) return json({ error: "Review not found." }, 404, h);
    if (existing.image_url) return json({ ok: true }, 200, h);
    if (Date.now() - new Date(existing.created_at).getTime() > 3600_000) return json({ error: "Too late to add a photo." }, 400, h);
    const { data: files } = await db.storage.from("community-images").list("reviews", { search: order.id });
    const f = (files || []).find((x: any) => x.name.startsWith(`${order.id}-`));
    if (!f) return json({ error: "Photo not found." }, 404, h);
    const url = db.storage.from("community-images").getPublicUrl(`reviews/${f.name}`).data.publicUrl;
    await db.from("community_posts").update({ image_url: url }).eq("id", existing.id);
    return json({ ok: true }, 200, h);
  }

  if (body.action !== "submit") return json({ error: "Unknown action" }, 400, h);
  if (existing) return json({ error: "You've already left a review for this order. Thank you!" }, 400, h);

  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "Please pick 1 to 5 stars." }, 400, h);
  const text = clean(body.body, 600);
  const author = clean(body.author, 40) || defaultAuthor(order.customer_name) || "Mini Twin customer";
  const ext = body.photo ? PHOTO_TYPES[body.photo?.type] : undefined;
  if (body.photo && !ext) return json({ error: "Photo must be JPG, PNG or WEBP." }, 400, h);

  const { data: post, error } = await db.from("community_posts").insert({
    kind: "review", rating, body: text || null, author, active: false, order_id: order.id, sort: 100,
  }).select("id").single();
  if (error || !post) {
    if (error?.code === "23505") return json({ error: "You've already left a review for this order. Thank you!" }, 400, h);
    console.error(error); return json({ error: "Couldn't save your review. Please try again." }, 500, h);
  }

  let upload: any = null;
  if (ext) {
    const { data: up } = await db.storage.from("community-images").createSignedUploadUrl(`reviews/${order.id}-${Date.now()}.${ext}`);
    if (up) upload = { path: up.path, token: up.token };
  }

  // Tell the shop owner.
  const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), adminTo = env("ADMIN_EMAIL");
  if (key && from && adminTo) {
    const m = adminNewReview({ rating, author, body: text, orderNumber: order.order_number, hasPhoto: !!ext }, siteOrigins()[0]);
    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [adminTo], subject: m.subject, html: m.html, text: m.text }),
      });
    } catch (e) { console.error("admin email", e); }
  }
  return json({ ok: true, upload }, 200, h);
});
