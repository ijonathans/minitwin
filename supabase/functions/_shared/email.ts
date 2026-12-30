// MINI TWIN branded email templates (shared by all edge functions that send email).
// Email-safe HTML: tables + inline styles, 600px wide, works in Gmail, Apple Mail and Outlook.
// Every builder returns { subject, html, text }; the plain-text part helps deliverability.
// Self-contained on purpose (no imports), so it can also be rendered locally for previews.

const C = { green: "#183E2C", cream: "#F3EDE1", card: "#FFFFFF", line: "#E4DED2", soft: "#55695C", ink: "#1D1D1D", clay: "#B04A31", ball: "#D3ED4D", tint: "#FAF7F1" };
const FONT = "'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const INSTAGRAM = "https://instagram.com/minitwin.store";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const label = (n: number) => `MT-${n}`;
const show = (v: string | null | undefined) => v && v.startsWith("Other: ") ? `${v.slice(7)} (custom)` : v ?? "";
const host = (site: string) => site.replace(/^https?:\/\//, "");
const firstName = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "";
const specs = (i: any) => `Strings: ${show(i.strings)} · Grip: ${i.grip_brand ? `${show(i.grip_brand)}, ` : ""}${show(i.grip)}${i.finish && i.finish !== "Standard" ? ` · ${i.finish}` : ""}`;
// Country name for addresses outside the US ("DE" -> "Germany").
const countryName = (code: string | null | undefined) => {
  if (!code || code === "US") return "";
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
};
const addressLines = (o: any) => {
  const a = o.shipping_address ?? {};
  return [o.customer_name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(" "), countryName(a.country)].filter(Boolean) as string[];
};

// ---------- building blocks ----------
export function layout(o: { site: string; preheader: string; body: string; footerNote?: string; admin?: boolean }) {
  const site = o.site;
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>MINI TWIN</title>
<style>@media (max-width:620px){.mt-pad{padding:24px 20px!important}.mt-h1{font-size:24px!important}}a{color:${C.green}}</style></head>
<body style="margin:0;padding:0;background:${C.cream};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.cream}">${esc(o.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.cream}"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
    <tr><td align="center" style="background:${C.green};border-radius:16px 16px 0 0;padding:22px 24px">
      <a href="${site}" style="text-decoration:none"><img src="${site}/img/2026-12-02-email-logo-chalk.png" width="200" alt="MINI TWIN" style="display:block;width:200px;height:auto;border:0;color:${C.cream};font:bold 22px ${SERIF};letter-spacing:3px"></a>
    </td></tr>
    <tr><td class="mt-pad" style="background:${C.card};padding:34px 36px;border-radius:0 0 16px 16px;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.ink}">
      ${o.body}
    </td></tr>
    <tr><td align="center" style="padding:22px 20px 6px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.soft}">
      ${o.admin ? `Sent by your MINI TWIN website · <a href="${site}/admin/" style="color:${C.soft}">Admin</a>` : `${o.footerNote ?? "Questions? Just reply to this email and a real person will answer."}<br>
      <a href="${site}" style="color:${C.green};font-weight:bold;text-decoration:none">${esc(host(site))}</a> &nbsp;·&nbsp; <a href="${INSTAGRAM}" style="color:${C.green};font-weight:bold;text-decoration:none">@minitwin.store</a><br>
      <span style="color:#8a978e">MINI TWIN · Handmade mini racquet keychains<br>Independent maker; not affiliated with any racquet company.</span>`}
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

export const h1 = (t: string) => `<h1 class="mt-h1" style="margin:0 0 14px;font-family:${SERIF};font-size:28px;line-height:1.2;color:${C.green};font-weight:bold">${t}</h1>`;
export const h2 = (t: string) => `<h2 style="margin:26px 0 8px;font-family:${FONT};font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.soft};font-weight:bold">${t}</h2>`;
export const p = (t: string, style = "") => `<p style="margin:0 0 14px;${style}">${t}</p>`;

// Bulletproof pill button (VML fallback for Outlook).
export function button(href: string, text: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0"><tr><td align="center" bgcolor="${C.green}" style="border-radius:999px">
  <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:46px;v-text-anchor:middle;width:240px" arcsize="50%" fillcolor="${C.green}" stroke="f"><center style="color:${C.cream};font-family:Arial;font-size:15px;font-weight:bold">${esc(text)}</center></v:roundrect><![endif]-->
  <!--[if !mso]><!--><a href="${href}" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:15px;font-weight:bold;color:${C.cream};text-decoration:none;border-radius:999px;background:${C.green}">${esc(text)}</a><!--<![endif]-->
</td></tr></table>`;
}

export const box = (inner: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background:${C.tint};border:1px solid ${C.line};border-radius:12px"><tr><td style="padding:16px 18px">${inner}</td></tr></table>`;

// Item list, optionally with prices + totals.
export function itemsTable(items: any[], o: { prices?: boolean; order?: any } = {}) {
  const rows = items.map((i) => `<tr>
    <td style="padding:12px 0;border-bottom:1px solid ${C.line};vertical-align:top">
      <div style="font-weight:bold;color:${C.ink}">${esc(i.product_name)}${i.qty > 1 ? ` <span style="color:${C.soft};font-weight:normal">× ${i.qty}</span>` : ""}</div>
      <div style="font-size:13px;color:${C.soft};margin-top:2px">${esc(specs(i))}${o.prices && i.photo_path ? " · photo received" : ""}</div></td>
    ${o.prices ? `<td align="right" style="padding:12px 0 12px 12px;border-bottom:1px solid ${C.line};vertical-align:top;white-space:nowrap">${usd(i.unit_price_cents * i.qty)}</td>` : ""}</tr>`).join("");
  const ord = o.order;
  const line = (l: string, v: string, bold = false) => `<tr><td style="padding:6px 0;${bold ? `font-weight:bold;font-size:16px;color:${C.green};border-top:2px solid ${C.green};padding-top:10px` : `color:${C.soft}`}">${l}</td><td align="right" style="padding:6px 0;white-space:nowrap;${bold ? `font-weight:bold;font-size:16px;color:${C.green};border-top:2px solid ${C.green};padding-top:10px` : ""}">${v}</td></tr>`;
  const totals = o.prices && ord ? `
    ${line("Subtotal", usd(ord.subtotal_cents))}
    ${ord.discount_cents && !ord.is_gift ? line(`Discount${ord.discount_code ? ` (${esc(ord.discount_code)})` : ""}`, `−${usd(ord.discount_cents)}`) : ""}
    ${ord.is_gift ? line("Gifted", `−${usd(ord.discount_cents)}`) : ""}
    ${line("Shipping", ord.shipping_cents ? usd(ord.shipping_cents) : "Free")}
    ${line("Total", usd(ord.total_cents), true)}` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:15px">${rows}${totals}</table>`;
}
const itemsText = (items: any[], prices = false) =>
  items.map((i) => `- ${i.product_name}${i.qty > 1 ? ` x ${i.qty}` : ""}${prices ? `  ${usd(i.unit_price_cents * i.qty)}` : ""}\n  ${specs(i)}`).join("\n");
const sign = `<p style="margin:22px 0 0">Thanks,<br><strong>Jonathan</strong><br><span style="color:${C.soft};font-size:13px">Founder, MINI TWIN</span></p>`;
const signText = (site: string) => `Thanks,\nJonathan\nMINI TWIN | ${host(site)} | @minitwin.store`;

// ---------- customer emails ----------
export function orderConfirmation(order: any, items: any[], site: string) {
  const first = firstName(order.customer_name), n = label(order.order_number);
  const body = `${h1(first ? `Thanks, ${esc(first)}!` : "Thanks for your order!")}
    ${p(`Order <strong>${n}</strong> is confirmed and paid. Your mini is next in line at the workshop: we build it by hand to match the racquet, strings and grip you picked, then email you tracking as soon as it ships.`)}
    ${h2("Your order")}${itemsTable(items, { prices: true, order })}
    ${h2("Shipping to")}${p(addressLines(order).map(esc).join("<br>"))}
    ${box(`<div style="font-weight:bold;color:${C.green};margin-bottom:4px">What happens next</div>
      <div style="font-size:14px;color:${C.ink}">1. We build and hand-finish your mini racquet.<br>2. You get an email with tracking when it ships.<br>3. Clip it on your bag and tag <a href="${INSTAGRAM}" style="color:${C.green};font-weight:bold">@minitwin.store</a>.</div>`)}`;
  const text = `${first ? `Thanks, ${first}!` : "Thanks for your order!"}

Order ${n} is confirmed and paid. We'll email you tracking as soon as your twin ships.

YOUR ORDER
${itemsText(items, true)}
${order.discount_cents ? `Discount${order.discount_code ? ` (${order.discount_code})` : ""}: -${usd(order.discount_cents)}\n` : ""}Shipping: ${order.shipping_cents ? usd(order.shipping_cents) : "Free"}
Total: ${usd(order.total_cents)}

SHIPPING TO
${addressLines(order).join("\n")}

Questions? Just reply to this email.
MINI TWIN | ${host(site)} | @minitwin.store`;
  return { subject: "Your MINI TWIN order is confirmed", html: layout({ site, preheader: `Order ${n} is confirmed. We'll email tracking when your twin ships.`, body }), text };
}

export function shipped(order: any, items: any[], site: string, o: { carrierName?: string; trackUrl?: string | null; photoCids?: string[] }) {
  const first = firstName(order.customer_name), n = label(order.order_number);
  const photos = (o.photoCids ?? []).length ? `${h2("Your twin, before it left the workshop")}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${(o.photoCids ?? []).map((cid, i) =>
      `${i && i % 2 === 0 ? "</tr><tr>" : ""}<td style="padding:0 8px 8px 0"><img src="cid:${cid}" width="255" alt="Photo ${i + 1} of your finished twin" style="display:block;width:255px;max-width:100%;height:auto;border-radius:12px;border:0"></td>`).join("")}</tr></table>` : "";
  const body = `${h1(`${first ? `${esc(first)}, your` : "Your"} twin is on its way!`)}
    ${p(`Order <strong>${n}</strong> has shipped${o.carrierName ? ` with <strong>${esc(o.carrierName)}</strong>` : ""}.`)}
    ${box(`<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.soft}">Tracking number</div>
      <div style="font-size:20px;font-weight:bold;letter-spacing:1px;color:${C.green};margin:4px 0 0;word-break:break-all">${esc(order.tracking_number)}</div>
      ${o.trackUrl ? button(o.trackUrl, "Track package") : ""}`)}
    ${photos}
    ${h2("In the box")}${itemsTable(items)}
    ${h2("Shipping to")}${p(addressLines(order).map(esc).join("<br>"))}
    ${p(`When it lands, clip it on, snap a pic and tag <a href="${INSTAGRAM}" style="color:${C.green};font-weight:bold">@minitwin.store</a>. We love seeing twins out on court.`)}`;
  const text = `${first ? `${first}, your` : "Your"} twin is on its way!

Order ${n} has shipped${o.carrierName ? ` with ${o.carrierName}` : ""}.
Tracking number: ${order.tracking_number}${o.trackUrl ? `\nTrack package: ${o.trackUrl}` : ""}

IN THE BOX
${itemsText(items)}

SHIPPING TO
${addressLines(order).join("\n")}

When it lands, clip it on and tag @minitwin.store.
Questions? Just reply to this email.
MINI TWIN | ${host(site)}`;
  return { subject: "Your MINI TWIN order has shipped", html: layout({ site, preheader: `Tracking ${order.tracking_number}${o.carrierName ? ` (${o.carrierName})` : ""}. Your twin is on its way.`, body }), text };
}

// One design for both cart reminders (2026-12-26): the payment reminder (they clicked pay) and the abandoned checkout reminder (they left before that).
// total: null = we don't know where it ships, so the email shows the price of the twins and says shipping comes at checkout.
type Reminder = { name?: string | null; items: any[]; code?: string | null; off: number; pct: number; total: number | null; twins: number; shipping: number; ships: boolean; url: string; unsubscribeUrl?: string };
function cartReminder(o: Reminder, site: string) {
  const first = firstName(o.name);
  const count = o.items.reduce((n, i) => n + (Number(i.qty) || 1), 0), many = count > 1;
  const it = many ? "them" : "it";
  const saved = `${many ? `Your ${count} Mini Twins are` : "Your Mini Twin is"} saved exactly as you picked ${it}. We'll start making ${it} as soon as you finish your order.`;
  const points = [
    ["Made for you.", "Handmade one at a time to match your racquet, strings and grip."],
    ...(o.ships ? [["Ships in 5–7 business days.", "You get tracking by email."]] : []),
    ["Free remake.", "If it arrives damaged or wrong, tell us within 5 days and we'll make it again."],
  ];
  const ask = "Is something holding you back, or do you want to change a color? Just reply to this email.";
  const sum = o.total === null ? ["Price", usd(o.twins), " + shipping, shown at checkout"] : ["Total", usd(o.total), o.shipping ? " incl. shipping" : " · free shipping"];
  const body = `${h1(many ? "Your twins are waiting" : "Your twin is waiting")}
    ${p(first ? `Hi ${esc(first)},` : "Hi there,")}
    ${p(saved)}
    ${box(`${itemsTable(o.items)}${o.off ? `<div style="padding-top:10px;color:${C.green}">Code <strong>${esc(o.code)}</strong> is applied: you save <strong>${usd(o.off)}</strong></div>` : ""}<div style="padding-top:${o.off ? 4 : 10}px;font-weight:bold;font-size:17px;color:${C.green}">${sum[0]} ${sum[1]}<span style="font-weight:normal;font-size:15px;color:${C.soft}">${sum[2]}</span></div>
      ${button(o.url, "Finish my order")}<div style="margin-top:-10px;font-size:13px;color:${C.soft}">Secure payment by Stripe</div>`)}
    ${points.map(([t, d]) => p(`<strong style="color:${C.green}">${t}</strong> ${d}`, "margin-bottom:8px;")).join("")}
    ${p(ask, "margin-top:18px;")}
    ${sign}`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

${saved}

${itemsText(o.items)}
${o.off ? `Code ${o.code} is applied: you save ${usd(o.off)}\n` : ""}${sum[0]} ${sum[1]}${sum[2].replace(" · ", ", ")}

Finish my order: ${o.url}

${points.map(([t, d]) => `- ${t} ${d}`).join("\n")}

${ask}

${signText(site)}${o.unsubscribeUrl ? `\n\nYou're getting this because you started a checkout at ${host(site)}. Unsubscribe: ${o.unsubscribeUrl}` : ""}`;
  const subj = many ? "Mini Twins are" : "Mini Twin is";
  return { subject: o.pct ? `Your ${subj} saved, with ${o.pct}% off` : `Your ${subj} saved and ready`,
    html: layout({ site, preheader: `${o.off ? `${usd(o.off)} off is already applied. ` : ""}Finish your order and we'll start making ${it}.`, body,
      footerNote: o.unsubscribeUrl ? `You're getting this because you started a checkout at ${esc(host(site))}. <a href="${o.unsubscribeUrl}" style="color:${C.soft}">Unsubscribe</a><br>Questions? Just reply to this email.` : undefined }), text };
}

// Admin → Orders → an unpaid order → Send payment reminder.
export function paymentReminder(order: any, items: any[], site: string, payUrl: string) {
  const off = order.discount_code && order.discount_cents > 0 ? order.discount_cents : 0; // the total already includes it
  return cartReminder({ name: order.customer_name, items, code: order.discount_code, off, pct: off && order.subtotal_cents ? Math.round((off / order.subtotal_cents) * 100) : 0,
    total: order.total_cents, twins: order.subtotal_cents - off, shipping: order.shipping_cents, ships: !!order.shipping_address, url: payUrl }, site);
}

export function reviewRequest(order: any, site: string, reviewUrl: string) {
  const first = firstName(order.customer_name);
  const stars = `<div style="font-size:30px;letter-spacing:6px;color:#E8B023;margin:6px 0 0">★★★★★</div>`;
  const body = `${h1("How's your twin?")}
    ${p(first ? `Hi ${esc(first)},` : "Hi there,")}
    ${p("Your Mini Twin should have landed by now. We'd love to hear how it turned out.")}
    ${box(`<div style="text-align:center">${stars}<div style="font-size:14px;color:${C.soft};margin-top:6px">A star rating, a few words, and a photo of it on your bag if you have one. It takes a minute.</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td>${button(reviewUrl, "Leave a quick review")}</td></tr></table></div>`)}
    ${sign}`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

Your Mini Twin should have landed by now. We'd love to hear how it turned out.

Leave a quick review: ${reviewUrl}

It takes a minute: a star rating, a few words, and a photo of it on your bag if you have one.

${signText(site)}`;
  return { subject: "How's your twin? - Mini Twin", html: layout({ site, preheader: "Leave a quick review: stars, a few words and a photo if you have one.", body }), text };
}

// One-tap star rating: each star opens the review form with that rating already picked (review.html?t=...&r=1..5).
const starLinks = (reviewUrl: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:6px auto 0"><tr>${[1, 2, 3, 4, 5].map((n) =>
  `<td style="padding:0 3px"><a href="${reviewUrl}&amp;r=${n}" title="${n} star${n > 1 ? "s" : ""}" style="font-size:38px;line-height:1;color:#E8B023;text-decoration:none">&#9733;</a></td>`).join("")}</tr></table>`;

// Follow-up for customers who got reviewRequest but haven't reviewed yet. No discount on purpose (they already have their card code).
export function reviewReminder(order: any, site: string, reviewUrl: string) {
  const first = firstName(order.customer_name);
  const body = `${h1("A quick favor?")}
    ${p(first ? `Hi ${esc(first)},` : "Hi there,")}
    ${p("Just a gentle nudge in case my last email got buried. If you have a minute, a quick review of your Mini Twin would be much appreciated. Every review really helps a small, independent maker like me.")}
    ${box(`<div style="text-align:center"><div style="font-size:15px;font-weight:bold;color:${C.green}">How would you rate it?</div>${starLinks(reviewUrl)}
      <div style="font-size:13px;color:${C.soft};margin-top:10px">Tap a star to start. A few words or a photo is a bonus, not a must.</div></div>`)}
    ${p("Something not quite right with it? Just reply to this email and tell me. I read every message.", `font-size:14px;color:${C.soft}`)}
    ${sign}`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

Just a gentle nudge in case my last email got buried. If you have a minute, a quick review of your Mini Twin would be much appreciated. Every review really helps a small, independent maker like me.

Rate it here (takes about 20 seconds): ${reviewUrl}

Something not quite right with it? Just reply to this email and tell me. I read every message.

${signText(site)}`;
  return { subject: "A quick favor? - Mini Twin", html: layout({ site, preheader: "Tap a star to rate your Mini Twin. It takes about 20 seconds.", body }), text };
}

// Abandoned checkout reminder (2026-12-11): sent by hand from Admin → Orders → Abandoned checkouts.
// The shopper typed their email at checkout but didn't pay. Marketing-style, so it carries an unsubscribe link.
// Admin → Orders → Abandoned checkouts → Send reminder. shippingCents: null = country not known.
export function checkoutReminder(d: { name?: string | null; items: any[]; subtotalCents: number; shippingCents: number | null; code?: string | null; percent?: number; discountCents?: number },
                                 site: string, restoreUrl: string, unsubscribeUrl: string) {
  const off = d.code && d.discountCents ? d.discountCents : 0, twins = d.subtotalCents - off;
  return cartReminder({ name: d.name, items: d.items, code: d.code, off, pct: off ? d.percent ?? 0 : 0, total: d.shippingCents === null ? null : twins + d.shippingCents, twins,
    shipping: d.shippingCents ?? 0, ships: true, url: restoreUrl, unsubscribeUrl }, site);
}

// ---------- referrals (2026-12-29): Admin → Discounts → Referrals ----------
const codeBig = (code: string) => `<div style="font-size:24px;font-weight:bold;letter-spacing:2px;color:${C.green};margin:4px 0 0">${esc(code)}</div>`;
const small = (t: string) => `<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.soft}">${t}</div>`;
const nOrders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;

export function referralCode(o: { name: string; code: string; percent: number; target: number }, site: string) {
  const first = firstName(o.name), url = `${site}/order.html?code=${encodeURIComponent(o.code)}`;
  const intro = "Thank you for telling people about MINI TWIN. Word of mouth means a lot to a small shop like mine, so here is your own code to share.";
  const deal = `Your friends get ${o.percent}% off, on any racquet they like. After ${nOrders(o.target)} with your code, your next Mini Twin is free.`;
  const rules = "Your own orders count too, just without the discount. When you reach the free twin, I'll email you a code for it. You only pay shipping.";
  const post = "If you share the code online, please mention that you earn free twins with it.";
  const body = `${h1("Your code to share")}
    ${p(first ? `Hi ${esc(first)},` : "Hi there,")}
    ${p(intro)}
    ${box(`${small("Your code")}${codeBig(o.code)}
      <div style="margin-top:12px">${esc(deal)}</div>
      <div style="margin-top:12px;font-size:14px;color:${C.soft}">Or send this link. The discount is added at checkout:<br><a href="${url}" style="color:${C.green};font-weight:bold;word-break:break-all">${esc(host(url))}</a></div>`)}
    ${p(rules)}
    ${p(post, `font-size:14px;color:${C.soft}`)}
    ${sign}`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

${intro}

Your code: ${o.code}
Your link: ${url}

${deal}

${rules}

${post}

${signText(site)}`;
  return { subject: `Your Mini Twin code: ${o.code}`, html: layout({ site, preheader: `${o.percent}% off for your friends, and a free twin for you after ${nOrders(o.target)}.`, body }), text };
}

export function referralFreeTwin(o: { name: string; code: string; orders: number; codeOn: boolean }, site: string) {
  const first = firstName(o.name), url = `${site}/order.html?code=${encodeURIComponent(o.code)}`;
  const intro = `You did it: ${nOrders(o.orders)} came in through your code. Thank you! Your next Mini Twin is on me.`;
  const how = "Pick any racquet, strings and grip. The code takes one twin off your total, and you only pay shipping. It works once, and it's yours to use or give away.";
  const keep = o.codeOn ? "Your own code still works, so you're already on the way to the next one." : "";
  const body = `${h1("Your free twin is ready")}
    ${p(first ? `Hi ${esc(first)},` : "Hi there,")}
    ${p(esc(intro))}
    ${box(`${small("Your free twin code")}${codeBig(o.code)}${button(url, "Design my free twin")}<div style="margin-top:-10px;font-size:13px;color:${C.soft}">The button adds the code for you at checkout.</div>`)}
    ${p(how)}
    ${keep ? p(keep) : ""}
    ${sign}`;
  const text = `${first ? `Hi ${first},` : "Hi there,"}

${intro}

Your free twin code: ${o.code}
Design my free twin: ${url}

${how}

${keep ? `${keep}\n\n` : ""}${signText(site)}`;
  return { subject: "You earned a free Mini Twin", html: layout({ site, preheader: `Your code ${o.code} makes your next twin free. You only pay shipping.`, body }), text };
}

// ---------- emails to you (admin) ----------
// note: an extra line for you, e.g. how close a referral is to a free twin.
export function adminNewOrder(order: any, items: any[], site: string, note = "") {
  const n = label(order.order_number);
  const body = `${h1(`New paid order ${n}`)}
    ${p(`${esc(order.customer_name || "")}<br><a href="mailto:${esc(order.email)}">${esc(order.email)}</a>${order.phone ? ` · ${esc(order.phone)}` : ""}`)}
    ${note ? box(`<strong style="color:${C.green}">Referral</strong><br>${esc(note)}<br><a href="${site}/admin/discounts.html#referrals">Open Referrals</a>`) : ""}
    ${h2("Items")}${itemsTable(items, { prices: true, order })}
    ${h2("Ship to")}${p(addressLines(order).map(esc).join("<br>"))}
    ${order.notes ? `${h2("Customer notes")}${p(esc(order.notes).replace(/\n/g, "<br>"))}` : ""}
    ${button(`${site}/admin/index.html#${order.id}`, "Open in admin")}`;
  return { subject: `New order ${n} · ${usd(order.total_cents)}`, html: layout({ site, admin: true, preheader: `${order.customer_name || order.email} · ${usd(order.total_cents)}`, body }),
           text: `New paid order ${n} · ${usd(order.total_cents)}\n${order.customer_name || ""} ${order.email || ""}\n\n${note ? `Referral: ${note}\n\n` : ""}${itemsText(items, true)}\n\n${site}/admin/index.html#${order.id}` };
}

export function adminNewReview(o: { rating: number; author: string; body: string; orderNumber: number; hasPhoto: boolean }, site: string) {
  const n = label(o.orderNumber);
  const body = `${h1("New review waiting for approval")}
    <div style="font-size:24px;letter-spacing:4px;color:#E8B023">${"★".repeat(o.rating)}<span style="color:#d8d0c0">${"★".repeat(5 - o.rating)}</span></div>
    ${p(`from <strong>${esc(o.author)}</strong> (${n})${o.hasPhoto ? " · with a photo" : ""}`, "margin-top:6px")}
    ${o.body ? box(`<div style="font-style:italic">"${esc(o.body).replace(/\n/g, "<br>")}"</div>`) : ""}
    ${p("It's hidden on the site until you approve it (tick Visible).")}
    ${button(`${site}/admin/reviews.html`, "Open Reviews")}`;
  return { subject: `New ${o.rating}★ review from ${o.author.split(" ")[0]} (${n})`, html: layout({ site, admin: true, preheader: o.body ? o.body.slice(0, 90) : `${o.rating} stars`, body }),
           text: `New ${o.rating}-star review from ${o.author} (${n})\n\n${o.body}\n\nApprove it: ${site}/admin/reviews.html` };
}

export function adminContact(o: { name: string; email: string; message: string }, site: string) {
  const body = `${h1("New message from the website")}
    ${p(`<strong>${esc(o.name)}</strong><br><a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`)}
    ${box(esc(o.message).replace(/\n/g, "<br>"))}
    ${p(`Hit Reply to answer ${esc(o.name)} directly.`, `font-size:13px;color:${C.soft}`)}`;
  return { subject: `MINI TWIN message from ${o.name}`, html: layout({ site, admin: true, preheader: o.message.slice(0, 90), body }),
           text: `New message from ${o.name} <${o.email}>\n\n${o.message}` };
}
