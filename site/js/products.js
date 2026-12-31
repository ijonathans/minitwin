// Catalog. Live data comes from Supabase (edit it in /admin/products.html).
// The values below are only a backup if the database can't be reached: a copy of the live list from 2026-12-24.
// Pages wait for the live list before drawing racquets (whenCatalog below), so shoppers normally never see this copy.
// Prices in USD. Requires supabase-client.js loaded first.
const SHIPPING = { flat: 6.99, freeOver: 50 };

const VARIANTS = {
  strings: ["Black", "White", "Transparent", "Yellow", "Pink", "Red", "Orange", "Blue", "Neon Green", "Neon Yellow", "Silver"],
  grip: [],
  gripBrand: ["Wilson Pro Overgrip", "Yonex Super Grap", "Tourna Grip Original"],
  finish: { "Standard": 0 },
  gripByBrand: { // { "<grip brand>": ["<color>", ...] } colors that only one brand has; VARIANTS.grip = colors for every brand
    "Wilson Pro Overgrip": ["Blue", "Teal", "Yellow", "Pink", "Black", "White", "Neon Green"],
    "Yonex Super Grap": ["Blue", "Teal", "Yellow", "Black", "White", "Neon Green"],
    "Tourna Grip Original": ["Tourna Blue"],
  },
  hex: { // swatch colors: strings[label], grip["<brand>|<label>"] ("" brand = every brand); "#rrggbb", "#a,#b" or "clear"
    strings: { "Black": "#1c1c1c", "White": "#f6f5ef", "Transparent": "clear", "Yellow": "#f3d523", "Pink": "#f07cae", "Red": "#d3262c", "Orange": "#f47b20", "Blue": "#1f5fbf", "Neon Green": "#5cf02a", "Neon Yellow": "#e2ff1f", "Silver": "#ababab" },
    grip: { "|Blue": "#1f5fbf", "|Teal": "#14a3a3", "|Yellow": "#f3df45", "|Pink": "#f39cc3", "|Black": "#1c1c1c", "|White": "#f6f5ef", "|Neon Green": "#5cf02a", "|Tourna Blue": "#7fb3e3" },
  },
};
// Racquets that come with a choice of grommet color (2026-12-30): product id -> { color: swatch }.
// The choice is saved with the order as "Pink grommets" in the item's racquet text, so orders and emails show "Black Camo Power 2025: Pink grommets".
const GROMMETS = { "power-black-camo-power-2025": { Blue: "#3a9ad8", Pink: "#f0609c" } };
const isGrommets = v => / grommets$/.test(v || "");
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

// PRODUCTS = what can be bought. SHOWCASE = racquets shown as photos only ("For sale" unticked in Admin → Products).
// "brand" holds the play style: Spin, Control, Power or Custom, or several with commas: "Spin, Power" (2026-12-30). Same racquets, order and photos as the live list (2026-12-24).
const PHOTO_BASE = "https://txlqioqdekesxbgqdosp.supabase.co/storage/v1/object/public/product-images/";
const SHOWCASE = [];
const PRODUCTS = [
  { id: "custom-twin", brand: "Custom", name: "Custom Mini Racquet", price: 25, featured: true, requiresPhoto: false, photos: ["1796753161023-0.jpg", "img/p8.jpg", "1796753168200-0.jpg"],
    note: "Tell us which racquet you want. Add a reference photo at checkout if you like.", keywords: "" },
  { id: "spin-silver-spin-2026", brand: "Spin", name: "Silver Spin 2026", price: 25, featured: true, requiresPhoto: false, photos: ["1796753859982-0.jpg"],
    note: undefined, keywords: "Babolat Pure Aero 2026, Pure Aero 2026, Aero, Pure Aero" },
  { id: "babolat-pure-aero", brand: "Spin", name: "Red Spin 2026", price: 25, featured: true, requiresPhoto: false, photos: ["1796753127362-0.jpg", "1795492908294-0.jpg"],
    note: "Red frame, built for spin. Pick your string color and overgrip.", keywords: "Defyer, Wilson Defyer" },
  { id: "babolat-pure-drive", brand: "Power", name: "Purple Power 2026", price: 25, featured: false, requiresPhoto: false, photos: ["1796753146847-0.jpg", "1795492954470-0.jpg"],
    note: "Purple frame, built for power. Pick your string color and overgrip.", keywords: "Head Boom, Boom Purple, Purple, Head, Head Boom MP, Boom" },
  { id: "wilson-blade", brand: "Control", name: "Green Control 2026", price: 25, featured: false, requiresPhoto: false, photos: ["1796753749743-0.jpg"],
    note: "Green frame, built for control. Pick your string color and overgrip.", keywords: "Blade, Wilson Blade 2026, Blade 2026, Blade v10, v10, Wilson, Wilson Blade v10" },
  { id: "wilson-pro-staff", brand: "Power", name: "Blue Square-Head Power 2025", price: 25, featured: true, requiresPhoto: false, photos: ["1796753815036-0.jpg", "1795493352050-0.jpg"],
    note: "Blue frame with a squared head, built for power. Pick your string color and overgrip.", keywords: "Yonex Ezone 100, Ezone, Yonex, Ezone 8th Gen, 8th Gen" },
  { id: "wilson-defyer", brand: "Control", name: "Black & White Control 2026", price: 25, featured: false, requiresPhoto: false, photos: ["1796753785072-0.jpg", "1795493393472-0.jpg"],
    note: "Black and white frame, built for control. Pick your string color and overgrip.", keywords: "Head Speed 2026, Speed 2026, Head, Speed" },
  { id: "head-speed", brand: "Spin", name: "Crimson Square-Head Spin 2026", price: 25, featured: true, requiresPhoto: false, photos: ["1796753826065-0.jpg", "1795493428281-0.jpg"],
    note: "Crimson frame with a squared head, built for spin. Pick your string color and overgrip.", keywords: "Yonex Vcore 2026, Vcore, Yonex, Vcore 8th gen, 8th gen" },
  { id: "yonex-ezone", brand: "Power", name: "Mint Power 2024", price: 25, featured: false, requiresPhoto: false, photos: ["1796753766200-0.jpg", "1795493494664-0.jpg"],
    note: "Mint frame, built for power. Pick your string color and overgrip.", keywords: "Head Boom MP, Boom, Head, Head Boom Mint, Mint" },
].map(({ photos, ...p }) => {
  const images = photos.map(f => f.startsWith("img/") ? f : `${PHOTO_BASE}${p.id}/${f}`);
  return { ...p, img: images[0], images, forSale: true };
});
const ALL_PRODUCTS = [...PRODUCTS, ...SHOWCASE];

// Filter chips in a fixed order: All, Spin, Control, Power, then anything else, Custom last.
const TYPE_ORDER = ["Spin", "Control", "Power"];
const typeRank = t => t === "Custom" ? 999 : (TYPE_ORDER.indexOf(t) + 1 || 500);
const typesOf = p => String(p.brand || "").split(",").map(t => t.trim()).filter(Boolean);
const typeText = p => { const t = typesOf(p); return t.length > 1 ? `${t.slice(0, -1).join(", ")} & ${t.at(-1)}` : t[0] || ""; }; // "Spin & Power"
const typeList = () => ["All", ...[...new Set(PRODUCTS.flatMap(typesOf))].sort((a, b) => typeRank(a) - typeRank(b))];
const BRANDS = typeList();

// Pages draw racquets through whenCatalog(draw): it waits for the live list so old photos never flash first (2026-12-24).
// It draws again on every "catalog:ready". If the database hasn't answered after 4 seconds, it draws the backup list above.
let catalogDone = false;
const whenCatalog = draw => {
  document.addEventListener("catalog:ready", draw);
  if (catalogDone) draw();
  else setTimeout(() => { if (!catalogDone) draw(); }, 4000);
};

// Load the live catalog, replace the backup in place, then announce "catalog:ready".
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
    const fire = () => { catalogDone = true; document.dispatchEvent(new Event("catalog:ready")); };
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
