// Catalog. Live data comes from Supabase (edit it in /admin/products.html).
// The values below are only a fallback if the database can't be reached.
// Prices in USD. Requires supabase-client.js loaded first.
const SHIPPING = { flat: 6.99, freeOver: 60 };

const VARIANTS = {
  strings: ["Natural", "White", "Yellow", "Red", "Black"],
  grip: ["White", "Black", "Blue", "Pink", "Yellow"],
  gripBrand: ["Wilson Pro Overgrip", "Yonex Super Grap", "Babolat VS Original", "Tourna Grip"],
  finish: { "Standard": 0, "Gloss coat": 3, "Gift box": 6 },
};

// "brand" holds the play style shown on the card and used by the shop filters: Spin, Control, Power or Custom.
const PRODUCTS = [
  { id: "babolat-pure-aero",   brand: "Spin",    name: "Red Spin 2026",                 price: 25, img: "img/p1.jpg", featured: true },
  { id: "babolat-pure-drive",  brand: "Power",   name: "Purple Power 2026",             price: 25, img: "img/p4.jpg" },
  { id: "wilson-blade",        brand: "Control", name: "Green Control 2026",            price: 25, img: "img/p2.jpg" },
  { id: "wilson-pro-staff",    brand: "Power",   name: "Blue Square-Head Power 2025",   price: 25, img: "img/p5.jpg", featured: true },
  { id: "wilson-defyer",       brand: "Control", name: "Black & White Control 2026",    price: 25, img: "img/p3.jpg" },
  { id: "head-speed",          brand: "Spin",    name: "Crimson Square-Head Spin 2026", price: 25, img: "img/p6.jpg", featured: true },
  { id: "head-radical",        brand: "Power",   name: "Espresso Square-Head Power 2026", price: 25, img: "img/p7.jpg" },
  { id: "yonex-ezone",         brand: "Power",   name: "Mint Power 2024",               price: 25, img: "img/twins-1.jpg" },
  { id: "custom-twin",         brand: "Custom",  name: "Your Racquet, Custom Twin", price: 25, img: "img/p8.jpg", featured: true,
    requiresPhoto: true, note: "Upload a photo of your racquet at checkout." },
];

// Filter chips in a fixed order: All, Spin, Control, Power, then anything else, Custom last.
const TYPE_ORDER = ["Spin", "Control", "Power"];
const typeRank = t => t === "Custom" ? 999 : (TYPE_ORDER.indexOf(t) + 1 || 500);
const typeList = () => ["All", ...[...new Set(PRODUCTS.map(p => p.brand))].sort((a, b) => typeRank(a) - typeRank(b))];
const BRANDS = typeList();

// Load the live catalog, replace the fallback in place, then announce "catalog:ready".
const CATALOG = (async () => {
  if (!sb) return false;
  try {
    const [p, o, s] = await Promise.all([
      sb.from("products").select("*").eq("active", true).order("sort"),
      sb.from("product_options").select("*").eq("active", true).order("sort"),
      sb.from("settings").select("*").eq("id", 1).single(),
    ]);
    if (p.error || o.error || s.error || !p.data.length) throw p.error || o.error || s.error || new Error("empty catalog");

    PRODUCTS.splice(0, PRODUCTS.length, ...p.data.map(r => ({
      id: r.id, brand: r.brand, name: r.name, price: r.price_cents / 100, img: r.img,
      images: (r.images && r.images.length ? r.images : [r.img]).filter(Boolean),
      featured: r.featured, requiresPhoto: r.requires_photo, note: r.note || undefined,
    })));
    const of = k => o.data.filter(x => x.kind === k);
    VARIANTS.strings = of("strings").map(x => x.label);
    VARIANTS.grip = of("grip").map(x => x.label);
    VARIANTS.gripBrand = of("grip_brand").map(x => x.label);
    VARIANTS.finish = { Standard: 0, ...Object.fromEntries(of("finish").map(x => [x.label, x.extra_cents / 100])) }; // "Standard" is built in
    SHIPPING.flat = s.data.shipping_flat_cents / 100;
    SHIPPING.freeOver = s.data.free_shipping_over_cents / 100;
    BRANDS.splice(0, BRANDS.length, ...typeList());
    return true;
  } catch (e) {
    console.warn("Using fallback catalog:", e);
    return false;
  } finally {
    const fire = () => document.dispatchEvent(new Event("catalog:ready"));
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fire) : fire();
  }
})();
