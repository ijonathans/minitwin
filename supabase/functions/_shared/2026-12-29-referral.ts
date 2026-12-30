// Customer referrals (2026-12-29): rules shared by checkout, the Stripe webhook and the emails.
// "referral" = a customer's own code. "free_twin" = the reward: one twin free, one use, shipping not included.
import { stripe } from "./util.ts";

const PAID = ["paid", "printing", "shipped", "complete"];
export const cleanEmail = (v: unknown) => typeof v === "string" ? v.trim().toLowerCase() : "";

// done = paid orders that haven't been turned into a free twin yet. Refunded and cancelled orders drop out by themselves.
export async function referralProgress(db: any, id: string) {
  const { data: ref } = await db.from("referrals").select("*").eq("id", id).maybeSingle();
  if (!ref) return null;
  const [{ data: orders }, { data: rewards }] = await Promise.all([
    db.from("orders").select("id").eq("referral_id", id).in("status", PAID),
    db.from("discount_codes").select("reward_orders").eq("referral_id", id).eq("kind", "free_twin"),
  ]);
  const done = (orders ?? []).length - (rewards ?? []).reduce((n: number, r: any) => n + r.reward_orders, 0);
  return { ref, done, target: ref.target as number, earned: Math.max(0, Math.floor(done / ref.target)) };
}

// The twin a free_twin code pays for: one unit of the most expensive line. Same choice in site/js/cart.js.
export const freeIndex = (units: number[]) => units.indexOf(Math.max(...units));

// Splits "3 of this racquet" into 2 paid + 1 free for Stripe. Other lines stay as they are.
export function withFreeUnit<T extends { qty: number; unit: number; paid: number }>(lines: T[], free: number): T[] {
  return lines.flatMap((l, i) => i !== free ? [l] : [...(l.qty > 1 ? [{ ...l, qty: l.qty - 1 }] : []), { ...l, qty: 1, paid: 0 }]);
}

// A free twin code may only be paid with once: closes any other open checkout that uses it. Returns true if one was already paid.
export async function closeOtherCheckouts(db: any, code: string, exceptOrderId?: string) {
  const { data } = await db.from("orders").select("id, stripe_session_id").eq("discount_code", code).eq("status", "pending_payment");
  for (const o of data ?? []) {
    if (o.id === exceptOrderId || !o.stripe_session_id) continue;
    try {
      const s = await stripe("GET", `checkout/sessions/${o.stripe_session_id}`);
      if (s.status === "complete") return true;
      if (s.status === "open") await stripe("POST", `checkout/sessions/${o.stripe_session_id}/expire`);
    } catch (e) { console.error("closing another checkout failed", e); }
  }
  return false;
}
