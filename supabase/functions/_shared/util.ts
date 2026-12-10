// Shared helpers for MINI TWIN edge functions.
import { createClient } from "npm:@supabase/supabase-js@2";

export const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

export const env = (k: string, fallback = "") => Deno.env.get(k) ?? fallback;

// Allowed site origins, comma-separated, first one is the default (e.g. "https://minitwin.shop,http://localhost:5500").
export const siteOrigins = () => env("SITE_URL", "http://localhost:5500").split(",").map((s) => s.trim().replace(/\/$/, ""));

export function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const allowed = siteOrigins();
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

// Hybrid strings (2026-12-10): "Hybrid: <mains> mains / <crosses> crosses". Each color is a listed string color
// or one the customer typed (saved as "Gold (custom)"). Returns the cleaned option, or undefined if it isn't a hybrid.
export function hybridStrings(v: unknown, stringLabels: string[]) {
  if (typeof v !== "string") return undefined;
  const m = v.replace(/\s+/g, " ").trim().match(/^Hybrid: (.+?) mains \/ (.+?) crosses$/);
  if (!m) return undefined;
  const part = (x: string) => {
    const t = x.replace(/[<>]/g, "").trim();
    if (stringLabels.includes(t)) return t;
    const typed = t.replace(/^Other:\s*/, "").replace(/\s*\(custom\)$/, "").trim().slice(0, 40);
    return typed ? `${typed} (custom)` : "";
  };
  const mains = part(m[1]), crosses = part(m[2]);
  return mains && crosses ? { label: `Hybrid: ${mains} mains / ${crosses} crosses`, extra_cents: 0 } : undefined;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

// ---- Stripe REST (no SDK) ----
function encode(obj: unknown, prefix = "", out: string[] = []): string[] {
  if (obj === undefined || obj === null) return out;
  if (Array.isArray(obj)) obj.forEach((v, i) => encode(v, `${prefix}[${i}]`, out));
  else if (typeof obj === "object") for (const [k, v] of Object.entries(obj)) encode(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(obj))}`);
  return out;
}

export async function stripe(method: "GET" | "POST", path: string, params?: Record<string, unknown>) {
  const key = env("STRIPE_SECRET_KEY");
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  const body = params ? encode(params).join("&") : undefined;
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? body : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data?.error?.message ?? "unknown error"}`);
  return data;
}

// Verify Stripe-Signature header (v1 scheme, HMAC-SHA256, 5 min tolerance).
export async function verifyStripeSignature(payload: string, header: string | null, secret: string) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = parts["t"];
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}
function timingSafeEqual(a: string, b: string) {
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export const orderLabel = (n: number) => `MT-${n}`;
