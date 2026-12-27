// Profit (2026-12-26), shared by Orders (the "Profit" box) and Analytics (the full breakdown).
// profit = money customers paid (shipping included) - materials - payment fees - postage - commissions - gifts - other expenses.
// An order counts in the year it was paid, an expense in the year it was spent. Your time is not counted.
const Profit = (() => {
  // ---- FEE RATES (checked 2026-12-26). These are estimates: the exact fee is in Stripe / Etsy. ----
  const STRIPE = { pct: 2.9, fixed: 30, intl: 1.5 };                    // + 1.5% for cards from outside the US
  const ETSY = { sale: 6.5, pay: 3, fixed: 25, listing: 20 };           // sale fee + payment fee, both on items + shipping; $0.20 per item
  const PAID = ["paid", "printing", "shipped", "complete"], SENT = ["shipped", "complete"];
  const SELECT = "id, order_number, status, paid_at, customer_name, total_cents, commission_cents, gift_cost_cents, postage_cents, is_gift, is_manual, channel, shipping_address, order_items(qty)";

  const year = () => new Date().getFullYear();
  // "this" | "last" | "all" -> { from, to } as Dates (null = no limit) and a label
  function range(key) {
    if (key === "all") return { from: null, to: null, label: "All time" };
    const y = year() - (key === "last" ? 1 : 0);
    return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1), label: String(y) };
  }
  const minis = o => (o.order_items || []).reduce((n, i) => n + (i.qty || 0), 0);

  function fee(o) {
    if (!o.total_cents || o.is_gift) return { stripe: 0, etsy: 0 };
    if (o.channel === "etsy") return { stripe: 0, etsy: o.status === "refunded" ? 0 : Math.round(o.total_cents * (ETSY.sale + ETSY.pay) / 100) + ETSY.fixed + ETSY.listing * minis(o) };
    if (o.is_manual) return { stripe: 0, etsy: 0 }; // cash, Venmo...
    const abroad = o.shipping_address?.country && o.shipping_address.country !== "US";
    return { stripe: Math.round(o.total_cents * (STRIPE.pct + (abroad ? STRIPE.intl : 0)) / 100) + STRIPE.fixed, etsy: 0 }; // Stripe keeps its fee on a refund
  }
  // What's still unknown for an order: "postage" (sent, but no label cost) or "gift" (no cost saved for a gift).
  function missing(o) {
    if (o.is_gift) return o.status !== "refunded" && o.gift_cost_cents == null ? "gift" : null;
    return SENT.includes(o.status) && o.shipping_address && o.postage_cents == null ? "postage" : null;
  }

  function calc(orders, expenses, perMini) {
    const t = { revenue: 0, orders: 0, minis: 0, materials: 0, stripe: 0, etsy: 0, postage: 0, commission: 0, gifts: 0, nGifts: 0, giftMinis: 0, expenses: 0, refunds: 0, missing: [] };
    for (const o of orders) {
      const n = minis(o), refunded = o.status === "refunded";
      if (missing(o)) t.missing.push(o);
      if (o.is_gift) { if (refunded) continue; t.nGifts++; t.giftMinis += n; t.gifts += o.gift_cost_cents ?? n * perMini; continue; } // a gift's own cost already includes materials + postage
      const f = fee(o);
      t.stripe += f.stripe; t.etsy += f.etsy; t.postage += o.postage_cents || 0;
      if (refunded) { t.refunds++; continue; } // money went back: only the fee and postage stay as a loss
      t.revenue += o.total_cents; t.orders++; t.minis += n; t.materials += n * perMini; t.commission += o.commission_cents || 0;
    }
    for (const e of expenses) t.expenses += e.amount_cents;
    t.costs = t.materials + t.stripe + t.etsy + t.postage + t.commission + t.gifts + t.expenses;
    t.profit = t.revenue - t.costs;
    return t;
  }

  const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  async function pages(make) { // Supabase returns at most 1000 rows at a time
    const rows = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await make().range(i, i + 999);
      if (error) throw error;
      rows.push(...data); if (data.length < 1000) return rows;
    }
  }
  async function load(key = "this") {
    const r = range(key);
    const [orders, expenses, cost] = await Promise.all([
      pages(() => { let q = sb.from("orders").select(SELECT).in("status", [...PAID, "refunded"]).not("paid_at", "is", null); if (r.from) q = q.gte("paid_at", r.from.toISOString()).lt("paid_at", r.to.toISOString()); return q.order("paid_at", { ascending: false }); }),
      pages(() => { let q = sb.from("expenses").select("id, spent_on, what, amount_cents"); if (r.from) q = q.gte("spent_on", day(r.from)).lt("spent_on", day(r.to)); return q.order("spent_on", { ascending: false }); }),
      sb.from("business_costs").select("cost_per_mini_cents").eq("id", 1).single(),
    ]);
    if (cost.error) throw cost.error;
    const perMini = cost.data.cost_per_mini_cents;
    return { ...r, perMini, expenses, ...{ t: calc(orders, expenses, perMini) } };
  }
  const money = c => c < 0 ? `−${usd(-c)}` : usd(c);
  // "$4.75" or "4.75" -> 475; "" -> null; anything else -> NaN
  const cents = v => { v = String(v ?? "").replace(/[$,\s]/g, ""); return v === "" ? null : /^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(v) ? Math.round(parseFloat(v) * 100) : NaN; };
  return { load, calc, range, year, missing, money, cents, day };
})();
