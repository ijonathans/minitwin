// Stripe webhook: marks orders paid / refunded and sends emails via Resend.
// Unpaid orders stay "pending_payment" when a checkout expires, so Admin → Orders can send a payment reminder
// (send-payment-reminder) whose pay link opens a fresh checkout for the same order (resume-checkout).
// On payment it also marks a thank-you code used (single use). Thank-you codes are printed on cards in batches
// (Admin → Print cards) and linked to an order by hand in Admin → Orders, so none are created here.
// Events: checkout.session.completed, checkout.session.async_payment_succeeded,
//         checkout.session.expired, charge.refunded
import { admin, env, esc, json, orderLabel, usd, verifyStripeSignature } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const payload = await req.text();
  const ok = await verifyStripeSignature(payload, req.headers.get("stripe-signature"), env("STRIPE_WEBHOOK_SECRET"));
  if (!ok) return json({ error: "Invalid signature" }, 400);

  const event = JSON.parse(payload);
  const db = admin();
  const obj = event.data?.object ?? {};

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        if (obj.payment_status !== "paid") break; // async methods finish later
        const ship = obj.collected_information?.shipping_details ?? obj.shipping_details ?? null;
        const cd = obj.customer_details ?? {};
        const ref = obj.client_reference_id ?? obj.metadata?.order_id ?? null;
        const orderRef = typeof ref === "string" && /^[0-9a-f-]{36}$/i.test(ref) ? ref : null;
        const { data: order } = await db.from("orders")
          .update({
            status: "paid",
            paid_at: new Date().toISOString(),
            // Stripe's values win (the buyer may have edited them there); never overwrite saved details with blanks.
            email: cd.email ?? undefined,
            customer_name: ship?.name ?? cd.name ?? undefined,
            phone: cd.phone ?? undefined,
            shipping_address: ship?.address ?? cd.address ?? undefined,
            stripe_payment_intent: typeof obj.payment_intent === "string" ? obj.payment_intent : obj.payment_intent?.id ?? null,
            total_cents: obj.amount_total ?? undefined,
            stripe_session_id: obj.id, // the checkout that was actually paid (a reminder may have created a newer one)
          })
          // Match by our order id (set on every checkout, including reminder checkouts); fall back to the session id.
          .eq(orderRef ? "id" : "stripe_session_id", orderRef ?? obj.id)
          .eq("status", "pending_payment") // idempotent: only the first delivery sends emails
          .select("*")
          .maybeSingle();
        if (order) {
          if (order.discount_code) await useCode(db, order);
          await sendOrderEmails(db, order);
        }
        break;
      }
      case "checkout.session.expired":
        // Keep the order as "pending_payment" (not cancelled) so a payment reminder can still be sent.
        break;
      case "charge.refunded":
        if (obj.refunded && obj.payment_intent) {
          const { data: refunded } = await db.from("orders").update({ status: "refunded" })
            .eq("stripe_payment_intent", obj.payment_intent).select("id");
          // A refunded order's thank-you code stops working (unless someone already used it).
          for (const o of refunded ?? [])
            await db.from("discount_codes").update({ expires_at: new Date().toISOString() }).eq("order_id", o.id).is("used_at", null);
        }
        break;
    }
  } catch (e) {
    console.error("webhook handling failed", e);
    return json({ error: "handler error" }, 500); // Stripe retries
  }
  return json({ received: true });
});

// Mark the thank-you code this order used. Single use: only the first paid order gets it.
// Promo codes (Admin → Discounts) can be used many times, so nothing is marked; usage is counted from orders.
async function useCode(db: any, order: any) {
  const { data: c } = await db.from("discount_codes").select("kind").eq("code", order.discount_code).maybeSingle();
  if (c?.kind === "promo") return;
  const { data } = await db.from("discount_codes").update({ used_order_id: order.id, used_at: new Date().toISOString() })
    .eq("code", order.discount_code).eq("kind", "thank_you").is("used_at", null).select("code").maybeSingle();
  if (!data) {
    const note = `Discount code ${order.discount_code} was already used by another order when this one was paid (discount still given).`;
    await db.from("orders").update({ admin_notes: [order.admin_notes, note].filter(Boolean).join("\n") }).eq("id", order.id);
  }
}

const show = (v: string | null) => v && v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v ?? "";

async function sendOrderEmails(db: any, order: any) {
  const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), adminTo = env("ADMIN_EMAIL");
  if (!key || !from) { console.warn("Resend not configured; skipping emails"); return; }
  const { data: items } = await db.from("order_items").select("*").eq("order_id", order.id).order("id");
  const label = orderLabel(order.order_number);
  const a = order.shipping_address ?? {};
  const addr = [order.customer_name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(" "), a.country]
    .filter(Boolean).map(esc).join("<br>");
  const rows = (items ?? []).map((i: any) =>
    `<tr><td style="padding:6px 0">${esc(i.product_name)} × ${i.qty}<br><span style="color:#666;font-size:13px">Strings: ${esc(show(i.strings))} · Grip: ${i.grip_brand ? `${esc(show(i.grip_brand))}, ` : ""}${esc(show(i.grip))}${i.finish && i.finish !== "Standard" ? ` · ${esc(i.finish)}` : ""}${i.photo_path ? " · photo received" : ""}</span></td><td style="text-align:right">${usd(i.unit_price_cents * i.qty)}</td></tr>`).join("");
  const table = `<table style="width:100%;border-collapse:collapse;font-size:15px">${rows}
    ${order.discount_cents ? `<tr><td style="padding-top:6px">Discount (${esc(order.discount_code)})</td><td style="text-align:right;padding-top:6px">−${usd(order.discount_cents)}</td></tr>` : ""}
    <tr><td style="padding-top:10px;border-top:1px solid #ddd">Shipping</td><td style="text-align:right;padding-top:10px;border-top:1px solid #ddd">${order.shipping_cents ? usd(order.shipping_cents) : "Free"}</td></tr>
    <tr><td><strong>Total</strong></td><td style="text-align:right"><strong>${usd(order.total_cents)}</strong></td></tr></table>`;
  const wrap = (inner: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d1d1d">${inner}</div>`;
  const site = env("SITE_URL").split(",")[0].trim().replace(/\/$/, "");

  const send = (to: string, subject: string, html: string, replyTo?: string) =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, reply_to: replyTo }),
    }).then(async (r) => { if (!r.ok) console.error("resend", r.status, await r.text()); });

  const jobs: Promise<unknown>[] = [];
  if (order.email)
    jobs.push(send(order.email, `Your MINI TWIN order ${label}`, wrap(
      `<h2>Thanks for your order!</h2><p>Order <strong>${label}</strong> is confirmed and paid. We'll start making your twin and email you tracking once it ships.</p>
       ${table}<h3 style="margin-top:24px">Shipping to</h3><p>${addr}</p>
       <p style="color:#666;font-size:13px">Questions? Just reply to this email.</p>`), adminTo || undefined));
  if (adminTo)
    jobs.push(send(adminTo, `New order ${label} · ${usd(order.total_cents)}`, wrap(
      `<h2>New paid order ${label}</h2><p>${esc(order.email)}${order.phone ? ` · ${esc(order.phone)}` : ""}</p>
       ${table}<h3>Ship to</h3><p>${addr}</p>${order.notes ? `<h3>Customer notes</h3><p>${esc(order.notes)}</p>` : ""}
       ${site ? `<p><a href="${site}/admin/index.html#${order.id}">Open in admin →</a></p>` : ""}`)));
  await Promise.allSettled(jobs);
}
