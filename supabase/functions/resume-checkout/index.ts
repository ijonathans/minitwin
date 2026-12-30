// POST { token }  (public: called by minitwin.store/pay.html, the link inside a payment-reminder email)
// Finds the unpaid order for this pay-link token, closes its previous Stripe checkout (so it can't be paid twice)
// and opens a fresh checkout for the same order: same items, prices, discount and shipping, details pre-filled.
// Returns { url }  |  { paid: true, order_number } if it's already paid  |  { error }.
import { admin, cors, json, orderLabel, siteOrigins, stripe } from "../_shared/util.ts";
import { closeOtherCheckouts, freeIndex, withFreeUnit } from "../_shared/2026-12-29-referral.ts";

const SHIP_COUNTRIES = (Deno.env.get("SHIP_COUNTRIES") ?? "US").split(",").map((s) => s.trim().toUpperCase());
const show = (v: string | null) => v && v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v ?? "";
const PAID = new Set(["paid", "printing", "shipped", "complete"]);

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json({ error: "This payment link isn't valid." }, 400, h);

  const db = admin();
  const { data: order } = await db.from("orders").select("*").eq("resume_token", token).maybeSingle();
  if (!order) return json({ error: "This payment link isn't valid." }, 404, h);
  const label = orderLabel(order.order_number);
  if (PAID.has(order.status)) return json({ paid: true, order_number: label }, 200, h);
  if (order.status !== "pending_payment")
    return json({ error: "This order can't be paid online anymore. Reply to our email and we'll help you out." }, 410, h);

  // Close the previous checkout so the order can't be paid twice (and catch a payment the webhook hasn't recorded yet).
  if (order.stripe_session_id) {
    try {
      const old = await stripe("GET", `checkout/sessions/${order.stripe_session_id}`);
      if (old.payment_status === "paid") return json({ paid: true, order_number: label }, 200, h);
      if (old.status === "open") await stripe("POST", `checkout/sessions/${order.stripe_session_id}/expire`);
    } catch (e) {
      console.error("previous checkout lookup/expire failed", e);
    }
  }

  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id).order("id");
  if (!items?.length) return json({ error: "This order has no items. Reply to our email and we'll help you out." }, 400, h);
  const { data: products } = await db.from("products").select("id, img").in("id", items.map((i: any) => i.product_id));
  const imgOf = (id: string) => products?.find((p: any) => p.id === id)?.img ?? "";

  // Same prices as the original checkout. Discount: same per-unit rounding as create-checkout.
  // A free twin code: one twin free instead, and only while nobody has used the code yet.
  let percent = 0, freeTwin = false;
  if (order.discount_code && order.discount_cents) {
    const { data: c } = await db.from("discount_codes").select("percent, kind, used_at").eq("code", order.discount_code).maybeSingle();
    freeTwin = c?.kind === "free_twin";
    if (freeTwin && (c.used_at || await closeOtherCheckouts(db, order.discount_code, order.id)))
      return json({ error: "The free twin code on this order was already used. Reply to our email and we'll help you out." }, 410, h);
    percent = freeTwin ? 0 : c?.percent ?? 0;
  }
  const paidUnit = (unit: number) =>
    freeTwin ? unit :
    percent ? Math.round(unit * (100 - percent) / 100)
    : order.discount_cents && order.subtotal_cents ? Math.round(unit * (1 - order.discount_cents / order.subtotal_cents))
    : unit;

  const priced = items.map((i: any) => ({ i, qty: i.qty, unit: i.unit_price_cents, paid: paidUnit(i.unit_price_cents) }));
  const lines = freeTwin ? withFreeUnit(priced, freeIndex(priced.map((l: any) => l.unit))) : priced;

  const origin = siteOrigins().includes(req.headers.get("origin") ?? "") ? req.headers.get("origin")! : siteOrigins()[0];
  const absImg = (src: string) =>
    !src ? undefined : /^https:\/\//.test(src) ? [src] : origin.startsWith("https://") ? [`${origin}/${src.replace(/^\//, "")}`] : undefined;

  try {
    const session = await stripe("POST", "checkout/sessions", {
      mode: "payment",
      client_reference_id: order.id,
      metadata: { order_id: order.id, order_number: label, source: "payment_reminder", ...(order.discount_code ? { discount_code: order.discount_code } : {}) },
      payment_intent_data: { metadata: { order_id: order.id, order_number: label }, description: `MINI TWIN order ${label}` },
      ...(order.stripe_customer_id
        ? { customer: order.stripe_customer_id, customer_update: { shipping: "auto", name: "auto" } }
        : order.email ? { customer_email: order.email } : {}),
      line_items: lines.map(({ i, qty, paid }: any) => ({
        quantity: qty,
        price_data: {
          currency: "usd",
          unit_amount: paid,
          product_data: {
            name: i.product_name,
            description: `Strings: ${show(i.strings)} · Grip: ${i.grip_brand ? `${show(i.grip_brand)}, ` : ""}${show(i.grip)}${i.finish && i.finish !== "Standard" ? ` · ${i.finish}` : ""}`
              + (order.discount_code && order.discount_cents && !(freeTwin && paid) ? ` · discount ${order.discount_code}` : ""),
            images: absImg(imgOf(i.product_id)),
          },
        },
      })),
      shipping_address_collection: { allowed_countries: order.shipping_address?.country ? [order.shipping_address.country] : SHIP_COUNTRIES } /* locked: the shipping price was set for this country */,
      shipping_options: [{
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: (order.shipping_address?.country ?? "US") !== "US" ? "International shipping" : order.shipping_cents ? "Standard shipping" : "Free shipping",
          fixed_amount: { amount: order.shipping_cents ?? 0, currency: "usd" },
        },
      }],
      phone_number_collection: { enabled: true },
      success_url: `${origin}/success.html?order=${label}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pay.html?t=${token}&canceled=1`,
    });
    await db.from("orders").update({ stripe_session_id: session.id }).eq("id", order.id);
    return json({ url: session.url, order_number: label }, 200, h);
  } catch (e) {
    console.error(e);
    return json({ error: "Payment is unavailable right now. Please try again in a few minutes." }, 502, h);
  }
});
