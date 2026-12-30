// Admin only: Admin → Discounts → Referrals (2026-12-29).
// POST { action: "create_free_twin", referral_id } -> { ok, code }   makes the one-time code, only if enough paid orders came in
// POST { type: "code", referral_id, preview? }      emails the customer their referral code, records code_email_at
// POST { type: "free_twin", code, preview? }        emails them their free twin code, records emailed_at
// preview: true returns the exact email and sends nothing. Sender: REMINDER_FROM_EMAIL if set, else hello@minitwin.store.
import { admin, cors, env, json, siteOrigins } from "../_shared/util.ts";
import { referralCode, referralFreeTwin } from "../_shared/email.ts";
import { referralProgress } from "../_shared/2026-12-29-referral.ts";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I
const newCode = () => "FREE-" + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => LETTERS[b % LETTERS.length]).join("");

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  const db = admin();
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!user) return json({ error: "Please sign in again." }, 401, h);
  const { data: isAdmin } = await db.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!isAdmin) return json({ error: "Not allowed." }, 403, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }

  if (body?.action === "create_free_twin") {
    const p = await referralProgress(db, body.referral_id ?? "");
    if (!p) return json({ error: "Referral not found." }, 404, h);
    if (!p.earned) return json({ error: `Not earned yet: ${Math.max(0, p.done)} of ${p.target} orders.` }, 400, h);
    const code = newCode();
    const { error } = await db.from("discount_codes").insert({ code, kind: "free_twin", percent: 100, referral_id: p.ref.id, reward_orders: p.target, note: `Free twin for ${p.ref.name}`.slice(0, 300) });
    if (error) { console.error(error); return json({ error: "The code couldn't be created. Try again." }, 500, h); }
    return json({ ok: true, code }, 200, h);
  }

  const site = siteOrigins()[0];
  let ref: any, m: any, record: () => Promise<unknown>;
  const now = () => new Date().toISOString();
  if (body?.type === "code") {
    ref = (await db.from("referrals").select("*").eq("id", body.referral_id ?? "").maybeSingle()).data;
    const { data: c } = ref ? await db.from("discount_codes").select("code, percent").eq("referral_id", ref.id).eq("kind", "referral").maybeSingle() : { data: null };
    if (!ref || !c) return json({ error: "Referral not found." }, 404, h);
    if (!ref.active) return json({ error: "This code is off. Turn it on first." }, 400, h);
    m = referralCode({ name: ref.name, code: c.code, percent: c.percent, target: ref.target }, site);
    record = () => db.from("referrals").update({ code_email_at: now() }).eq("id", ref.id);
  } else if (body?.type === "free_twin") {
    const { data: c } = await db.from("discount_codes").select("*").eq("code", body.code ?? "").eq("kind", "free_twin").maybeSingle();
    ref = c ? (await db.from("referrals").select("*").eq("id", c.referral_id).maybeSingle()).data : null;
    if (!ref) return json({ error: "Free twin code not found." }, 404, h);
    if (c.used_at) return json({ error: "This free twin code was already used." }, 400, h);
    m = referralFreeTwin({ name: ref.name, code: c.code, orders: c.reward_orders, codeOn: ref.active }, site);
    record = () => db.from("discount_codes").update({ emailed_at: now() }).eq("code", c.code);
  } else return json({ error: "Invalid request" }, 400, h);

  const key = env("RESEND_API_KEY");
  const from = env("REMINDER_FROM_EMAIL", "Jonathan from MINI TWIN <hello@minitwin.store>");
  const replyTo = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  if (!key) return json({ error: "Email isn't set up (Resend)." }, 500, h);
  if (body.preview === true) return json({ preview: true, to: ref.email, from, subject: m.subject, html: m.html }, 200, h);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [ref.email], reply_to: replyTo, subject: m.subject, html: m.html, text: m.text }),
  });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return json({ error: "The email couldn't be sent. Try again." }, 502, h); }
  await record();
  return json({ ok: true, to: ref.email }, 200, h);
});
