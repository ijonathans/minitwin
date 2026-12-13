// Catalog. Live data comes from Supabase (edit it in /admin/products.html).
// The values below are only a fallback if the database can't be reached.
// Prices in USD. Requires supabase-client.js loaded first.
const SHIPPING = { flat: 6.99, freeOver: 50 };

const VARIANTS = {
  strings: ["Natural", "White", "Yellow", "Red", "Black"],
  grip: ["White", "Black", "Blue", "Pink", "Yellow"],
  gripBrand: ["Wilson Pro Overgrip", "Yonex Super Grap", "Babolat VS Original", "Tourna Grip"],
  finish: { "Standard": 0, "Gloss coat": 3, "Gift box": 6 },
  gripByBrand: {}, // { "<grip brand>": ["<color>", ...] } colors that only one brand has; VARIANTS.grip = colors for every brand
  hex: { strings: {}, grip: {} }, // swatch colors: strings[label], grip["<brand>|<label>"] ("" brand = every brand); "#rrggbb", "#a,#b" or "clear"
};
// Swatch color for a string or grip color (null = none set).
const swatchHex = (kind, label, brand) => kind === "grip"
  ? (VARIANTS.hex.grip[`${brand || ""}|${label}`] ?? VARIANTS.hex.grip[`|${label}`] ?? null)
  : (VARIANTS.hex.strings[label] ?? null);
// Hybrid strings (2026-12-10): one color for the mains, another for the crosses.
// Saved as one value: "Hybrid: Black mains / White crosses" (a typed color shows as "Gold (custom)").
const HYBRID = "Hybrid";
const hybridOf = (mains, crosses) => `Hybrid: ${mains} mains / ${crosses} crosses`;
const parseHybrid = v => { const m = typeof v === "string" && /^Hybrid: (\S.{0,59}) mains \/ (\S.{0,59}) crosses$/.exec(v); return m ? { mains: m[1], crosses: m[2] } : null; };
// Grip colors offered for a brand: that brand's own colors first, then the every-brand colors.
const gripColors = brand => [...new Set([...(VARIANTS.gripByBrand[brand] || []), ...VARIANTS.grip])];
// Product page links use the name, not the id (ids contain racquet brand names): "Red Spin 2026" -> "red-spin-2026".
const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
// ALL_PRODUCTS = every visible product in Admin → Products order (the Racquets page); PRODUCTS = the ones that can be bought.

// PRODUCTS = what can be bought (the Custom Twin). SHOWCASE = example twins shown as photos only
// (products with "For sale" unticked in Admin → Products). "brand" holds the play style: Spin, Control, Power or Custom.
const SHOWCASE = [];
const PRODUCTS = [
  { id: "babolat-pure-aero",   brand: "Spin",    name: "Red Spin 2026",                 price: 25, img: "img/p1.jpg", featured: true },
  { id: "babolat-pure-drive",  brand: "Power",   name: "Purple Power 2026",             price: 25, img: "img/p4.jpg" },
  { id: "wilson-blade",        brand: "Control", name: "Green Control 2026",            price: 25, img: "img/2026-12-07-p2-web.jpg" },
  { id: "wilson-pro-staff",    brand: "Power",   name: "Blue Square-Head Power 2025",   price: 25, img: "img/p5.jpg", featured: true },
  { id: "wilson-defyer",       brand: "Control", name: "Black & White Control 2026",    price: 25, img: "img/p3.jpg" },
  { id: "head-speed",          brand: "Spin",    name: "Crimson Square-Head Spin 2026", price: 25, img: "img/p6.jpg", featured: true },
  { id: "head-radical",        brand: "Power",   name: "Espresso Square-Head Power 2026", price: 25, img: "img/p7.jpg" },
  { id: "yonex-ezone",         brand: "Power",   name: "Mint Power 2024",               price: 25, img: "img/2026-12-07-twins-1-web.jpg" },
  { id: "custom-twin",         brand: "Custom",  name: "Custom Mini Racquet", price: 25, img: "img/p8.jpg", featured: true,
    requiresPhoto: false, note: "Tell us which racquet you want. Add a reference photo at checkout if you like." },
];
// Fallback: everything except the Custom Twin is an example photo.
SHOWCASE.push(...PRODUCTS.filter(p => p.id !== "custom-twin"));
PRODUCTS.splice(0, PRODUCTS.length, ...PRODUCTS.filter(p => p.id === "custom-twin"));
const ALL_PRODUCTS = [...PRODUCTS, ...SHOWCASE];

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

    const rows = p.data.map(r => ({
      id: r.id, brand: r.brand, name: r.name, price: r.price_cents / 100, img: r.img,
      images: (r.images && r.images.length ? r.images : [r.img]).filter(Boolean),
      featured: r.featured, requiresPhoto: r.requires_photo, note: r.note || undefined, forSale: r.for_sale !== false,
      keywords: r.keywords || "",
    }));
    if (!rows.some(r => r.forSale)) throw new Error("nothing for sale");
    PRODUCTS.splice(0, PRODUCTS.length, ...rows.filter(r => r.forSale));
    ALL_PRODUCTS.splice(0, ALL_PRODUCTS.length, ...rows);
    SHOWCASE.splice(0, SHOWCASE.length, ...rows.filter(r => !r.forSale));
    const of = k => o.data.filter(x => x.kind === k);
    VARIANTS.strings = of("strings").map(x => x.label);
    VARIANTS.grip = of("grip").filter(x => !x.brand).map(x => x.label);
    VARIANTS.hex = { strings: Object.fromEntries(of("strings").map(x => [x.label, x.hex || null])),
                     grip: Object.fromEntries(of("grip").map(x => [`${x.brand || ""}|${x.label}`, x.hex || null])) };
    VARIANTS.gripByBrand = {};
    of("grip").filter(x => x.brand).forEach(x => (VARIANTS.gripByBrand[x.brand] ||= []).push(x.label));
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

// ---- Racquet search (2026-12-13) ----
// Each product can have hidden keywords in Admin → Products (real model names, e.g. "Defyer, EZONE 100"). They're only used
// for matching and are never shown. searchProducts: Racquets page search box. productsNamedIn: Custom page "Which racquet?" hint.
const normWords = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const productKeywords = p => String(p.keywords || "").split(",").map(normWords).filter(k => k.length >= 3);
const keywordIn = (p, text) => { const t = ` ${normWords(text)} `, tc = t.replace(/ /g, "");
  return productKeywords(p).some(k => t.includes(` ${k} `) || (k.length >= 4 && tc.includes(k.replace(/ /g, "")))); };
function searchProducts(q, list = ALL_PRODUCTS) {
  const words = normWords(q).split(" ").filter(Boolean); if (!words.length) return list;
  return list.filter(p => {
    const hay = normWords([p.name, p.brand, p.keywords].join(" ")), compact = hay.replace(/ /g, "");
    return words.every(w => hay.includes(w) || compact.includes(w)) || keywordIn(p, q);
  });
}
function productsNamedIn(text) { return normWords(text).length < 3 ? [] : ALL_PRODUCTS.filter(p => p.id !== "custom-twin" && keywordIn(p, text)); }
