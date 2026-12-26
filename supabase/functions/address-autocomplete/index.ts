// Address autocomplete for the checkout page (2026-12-08).
// The browser never sees the Google key: this function calls Google Places API (New) with the
// GOOGLE_PLACES_KEY secret (Supabase → Edge Functions → Secrets) and returns only what the page needs.
// `country` (2026-12-25): two-letter code, US by default. Suggestions stay inside that country.
// POST { action: "suggest", input, session, country? } -> { suggestions: [{ place_id, main, sub }] }
// POST { action: "details", place_id, session, country? } -> { address: { line1, unit, city, state, postal_code, has_number } }
// `session` = one random id per typing session (crypto.randomUUID() in the browser), so Google bills
// typing + one pick as a single session.
import { cors, json, siteOrigins } from "../_shared/util.ts";

const KEY = Deno.env.get("GOOGLE_PLACES_KEY") ?? "";
const TYPES = ["street_address", "premise", "subpremise"];
const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;
const PLACE_RE = /^[A-Za-z0-9_-]{10,300}$/;
const MAX_SUGGESTIONS = 5;

// Best-effort limit per visitor IP (per running instance). The daily quota in Google Cloud is the hard cap.
const hits = new Map<string, { n: number; t: number }>();
const LIMIT = 60, WINDOW_MS = 60_000;
function limited(ip: string) {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > WINDOW_MS) {
    if (hits.size > 5000) hits.clear();
    hits.set(ip, { n: 1, t: now });
    return false;
  }
  return ++h.n > LIMIT;
}

async function google(url: string, init: RequestInit, fieldMask: string) {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": fieldMask },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Log Google's reason (e.g. API_KEY_SERVICE_BLOCKED, SERVICE_DISABLED, API_KEY_HTTP_REFERRER_BLOCKED) for setup problems.
    const reasons = (data?.error?.details ?? []).map((d: any) => d?.reason).filter(Boolean).join(", ");
    throw new Error(`Google ${res.status}: ${data?.error?.message ?? "unknown error"}${reasons ? ` [${reasons}]` : ""}`);
  }
  return data;
}

type Comp = { longText?: string; shortText?: string; types?: string[] };
function toAddress(comps: Comp[]) {
  const get = (type: string, short = false) => {
    const c = comps.find((c) => (c.types ?? []).includes(type));
    return c ? ((short ? c.shortText : c.longText) || c.longText || "") : "";
  };
  const number = get("street_number"), route = get("route", true), unit = get("subpremise");
  const city = get("locality") || get("sublocality_level_1") || get("postal_town") ||
    get("administrative_area_level_3") || get("neighborhood");
  const state = get("administrative_area_level_1", true);
  const zip = get("postal_code"), zip4 = get("postal_code_suffix");
  return {
    line1: [number, route].filter(Boolean).join(" "),
    unit: !unit ? "" : /^\d/.test(unit) ? `#${unit}` : unit.charAt(0).toUpperCase() + unit.slice(1), // "4B" -> "#4B", "apt 4" -> "Apt 4"
    city,
    state: /^[A-Z]{2}$/.test(state) ? state : "",
    postal_code: /^\d{5}$/.test(zip) ? (/^\d{4}$/.test(zip4) ? `${zip}-${zip4}` : zip) : "",
    has_number: !!number,
  };
}

// Outside the US (2026-12-25): each country's own street order, region names and postal codes.
const plain = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function toIntlAddress(country: string, comps: Comp[], formatted: string) {
  const get = (type: string, short = false) => {
    const c = comps.find((c) => (c.types ?? []).includes(type));
    return c ? ((short ? c.shortText : c.longText) || c.longText || "") : "";
  };
  const number = get("street_number"), route = get("route", country === "CA"), ward = get("sublocality_level_1");
  let city = (country === "GB" && get("postal_town")) || (country === "BR" && get("administrative_area_level_2")) || get("locality") || get("postal_town") || ward || get("administrative_area_level_3") ||
    get("administrative_area_level_2") || get("neighborhood") || (["CA", "JP", "AU", "DE"].includes(country) ? "" : get("administrative_area_level_1"));
  // "Böblinger Straße 7" or "7 Main Street": the same order Google uses for that country.
  const word = route.split(" ").sort((a, b) => b.length - a.length).find((w) => w.length > 2 && formatted.includes(w)) ?? ""; // longest word that's in both: Google may shorten "Avenida"
  const first = country !== "DE" && (!word || formatted.slice(0, formatted.indexOf(word)).includes(number));
  let line1 = (first ? [number, route] : [route, number]).filter(Boolean).join(" ");
  if (!route && country !== "JP") line1 = formatted.split(/,\s*/)[0] ?? ""; // places without street names
  let state = get("administrative_area_level_1", country === "CA" || country === "AU" || country === "BR"), hasNumber = !!number || (!route && /\d/.test(line1));
  if (country === "DE") state = ""; // not part of a German address
  if (country === "IT") state = get("administrative_area_level_2", true) || state; // Italians write the province, like "RM"
  if (country === "JP") { // block numbers, not streets: keep everything before the city in Google's own line
    state = plain(get("administrative_area_level_1")).replace(/ (Prefecture|Metropolis)$/i, "");
    const parts = plain(formatted).replace(/\u3012\s*/g, "").split(/,\s*/).filter((p) => p && p !== "Japan" && !/\d{3}-\d{4}/.test(p));
    const at = parts.findIndex((p) => p === plain(city) || p === plain(ward));
    line1 = (at > 0 ? parts.slice(0, at) : parts.slice(0, 1)).join(", ");
    city = plain(ward && ward !== city && /Ward$/i.test(ward) ? `${ward}, ${city}` : city);
    hasNumber = /\d/.test(line1);
  }
  return { line1, unit: country === "JP" ? "" : get("subpremise"), city, state, postal_code: get("postal_code"), has_number: hasNumber };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);
  if (!siteOrigins().includes(req.headers.get("origin") ?? "")) return json({ error: "Not allowed" }, 403, h);
  if (!KEY) return json({ error: "Address suggestions aren't set up yet." }, 503, h);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return json({ error: "Too many requests. Please type your address." }, 429, h);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400, h); }
  const session = typeof body?.session === "string" && SESSION_RE.test(body.session) ? body.session : undefined;
  const country = typeof body?.country === "string" ? body.country.toUpperCase() : "US";
  if (!/^[A-Z]{2}$/.test(country)) return json({ error: "Unknown country" }, 400, h);
  const us = country === "US", region = country.toLowerCase();

  try {
    if (body?.action === "suggest") {
      const input = typeof body.input === "string" ? body.input.replace(/\s+/g, " ").trim() : "";
      if (input.length < 3 || input.length > 100) return json({ suggestions: [] }, 200, h);
      const data = await google("https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST",
        body: JSON.stringify({ input, includedRegionCodes: [region], regionCode: region, languageCode: us ? "en-US" : "en",
          // Outside the US people often type the street before the number, so streets count too. Japan has no street addresses: search everything.
          ...(country === "JP" ? {} : { includedPrimaryTypes: us ? TYPES : [...TYPES, "route"] }), ...(session ? { sessionToken: session } : {}) }),
      }, "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text," +
        "suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text");
      const suggestions = (data.suggestions ?? [])
        .map((s: any) => s.placePrediction).filter((p: any) => p?.placeId)
        .slice(0, MAX_SUGGESTIONS)
        .map((p: any) => ({
          place_id: p.placeId,
          main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
          sub: (p.structuredFormat?.secondaryText?.text ?? "").replace(/,\s*USA$/, ""),
        }));
      return json({ suggestions, country }, 200, h);
    }

    if (body?.action === "details") {
      const id = typeof body.place_id === "string" ? body.place_id : "";
      if (!PLACE_RE.test(id)) return json({ error: "Unknown address" }, 400, h);
      const qs = new URLSearchParams({ languageCode: us ? "en-US" : "en", regionCode: region, ...(session ? { sessionToken: session } : {}) });
      const data = await google(`https://places.googleapis.com/v1/places/${id}?${qs}`, { method: "GET" }, us ? "addressComponents" : "addressComponents,formattedAddress");
      const comps = data.addressComponents ?? [];
      return json({ address: us ? toAddress(comps) : toIntlAddress(country, comps, data.formattedAddress ?? ""), country }, 200, h);
    }

    return json({ error: "Unknown action" }, 400, h);
  } catch (e) {
    console.error(e);
    return json({ error: "Address suggestions are unavailable right now." }, 502, h);
  }
});
