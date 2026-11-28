// POST { name, email, message, company? }  (company = hidden honeypot; bots fill it)
// Saves the message and emails it to CONTACT_EMAIL (default hello@minitwin.store) with reply-to = customer.
import { admin, cors, env, esc, json } from "../_shared/util.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid request" }, 400, h); }
  if (b?.company) return json({ ok: true }, 200, h); // honeypot: pretend success

  const name = String(b?.name ?? "").trim().slice(0, 100);
  const email = String(b?.email ?? "").trim().toLowerCase().slice(0, 200);
  const message = String(b?.message ?? "").trim().slice(0, 5000);
  if (!name || !EMAIL_RE.test(email) || message.length < 2)
    return json({ error: "Please fill in your name, a valid email and a message." }, 400, h);

  const db = admin();
  // Basic rate limit: max 3 messages per email per 10 minutes.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await db.from("contact_messages").select("id", { count: "exact", head: true })
    .eq("email", email).gte("created_at", since);
  if ((count ?? 0) >= 3) return json({ error: "Thanks! We already have your message and will reply soon." }, 429, h);

  const { data: row, error } = await db.from("contact_messages").insert({ name, email, message }).select("id").single();
  if (error) return json({ error: "Could not send right now. Please try again." }, 500, h);

  const key = env("RESEND_API_KEY"), from = env("FROM_EMAIL"), to = env("CONTACT_EMAIL", "hello@minitwin.store");
  if (key && from) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], reply_to: email,
        subject: `MINI TWIN message from ${name}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d1d1d">
          <h2>New message from the website</h2>
          <p><strong>${esc(name)}</strong> &lt;${esc(email)}&gt;</p>
          <p style="white-space:pre-wrap;border-left:3px solid #ddd;padding-left:12px">${esc(message)}</p>
          <p style="color:#666;font-size:13px">Hit Reply to answer ${esc(name)} directly.</p></div>`,
      }),
    });
    if (r.ok) await db.from("contact_messages").update({ emailed: true }).eq("id", row.id);
    else console.error("resend", r.status, await r.text());
  }
  return json({ ok: true }, 200, h);
});
