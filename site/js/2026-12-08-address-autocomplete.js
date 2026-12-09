// Address autocomplete on the checkout page (2026-12-08).
// Google Places API (New) suggestions under "Street address". Picking one fills street, apt, city, state and ZIP.
// The key is a browser key restricted to minitwin.store, so suggestions only appear on the live site.
// If Google can't load (blocked, offline, other domain), the form keeps working as plain text boxes.
(() => {
  const GOOGLE_MAPS_KEY = "AIzaSyCV7kYbcUVjsPADIQUx36rpOu0jM2E2FY8";
  const MIN_CHARS = 3, DEBOUNCE_MS = 250, MAX_ITEMS = 5, MAX_ERRORS = 3;

  const form = document.getElementById("checkout-form");
  const input = form && form.elements.line1;
  if (!form || !input) return;

  let lib = null, loading = null, failed = false, errors = 0, token = null;
  let items = [], active = -1, timer = 0, seq = 0;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Dropdown + hint live in the wrapper right under the street field.
  const wrap = input.closest(".addr-ac") || input.parentElement;
  const list = document.createElement("ul");
  list.id = "addr-suggest"; list.className = "addr-list"; list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Address suggestions"); list.hidden = true;
  const hint = document.createElement("p");
  hint.className = "notice addr-hint"; hint.setAttribute("aria-live", "polite"); hint.hidden = true;
  wrap.append(list, hint);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");

  // Google calls this when the key is rejected (e.g. wrong domain): stop asking.
  window.gm_authFailure = () => { failed = true; close(); };

  function load() {
    if (lib || failed) return Promise.resolve(lib);
    if (loading) return loading;
    loading = new Promise(resolve => {
      window.__mtMapsReady = async () => {
        try { lib = await google.maps.importLibrary("places"); } catch (e) { failed = true; console.warn("Address suggestions unavailable", e); }
        resolve(lib);
      };
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&v=weekly&loading=async&callback=__mtMapsReady`;
      s.async = true;
      s.onerror = () => { failed = true; resolve(null); };
      document.head.appendChild(s);
    });
    return loading;
  }

  async function suggest(text) {
    const my = ++seq;
    const places = await load();
    if (!places || failed || my !== seq) return;
    token = token || new places.AutocompleteSessionToken();
    try {
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: text, sessionToken: token, includedRegionCodes: ["us"], region: "us", language: "en-US",
        includedPrimaryTypes: ["street_address", "premise", "subpremise"],
      });
      if (my !== seq || document.activeElement !== input) return;
      items = (suggestions || []).map(s => s.placePrediction).filter(Boolean).slice(0, MAX_ITEMS);
      render();
    } catch (e) {
      console.warn("Address suggestions unavailable", e);
      if (++errors >= MAX_ERRORS) failed = true;
      close();
    }
  }

  function render() {
    active = -1;
    input.removeAttribute("aria-activedescendant");
    if (!items.length) return close();
    list.innerHTML = items.map((p, i) => {
      const main = (p.mainText && p.mainText.text) || (p.text && p.text.text) || "";
      const sub = ((p.secondaryText && p.secondaryText.text) || "").replace(/,\s*USA$/, "");
      return `<li role="option" id="addr-opt-${i}" data-i="${i}" aria-selected="false"><span class="addr-main">${esc(main)}</span>${sub ? `<span class="addr-sub">${esc(sub)}</span>` : ""}</li>`;
    }).join("") + `<li class="addr-credit" aria-hidden="true">Powered by Google</li>`;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function close() {
    list.hidden = true; list.innerHTML = ""; items = []; active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function move(step) {
    if (!items.length) return;
    active = (active + step + items.length) % items.length;
    list.querySelectorAll("[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("aria-activedescendant", `addr-opt-${active}`);
    const li = document.getElementById(`addr-opt-${active}`);
    if (li) li.scrollIntoView({ block: "nearest" });
  }

  function showHint(msg) { hint.textContent = msg; hint.hidden = !msg; }

  // Set a field the same way typing would, so checkout.js saves it and clears any error.
  function set(name, value) {
    const el = form.elements[name]; if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function choose(i) {
    const p = items[i]; if (!p) return;
    close();
    if (p.mainText && p.mainText.text) input.value = p.mainText.text;
    try {
      const place = p.toPlace();
      await place.fetchFields({ fields: ["addressComponents"] });
      token = null; // one session = typing + one pick
      fill(place.addressComponents || []);
    } catch (e) {
      console.warn("Could not load that address", e);
      showHint("We couldn't fill in that address. Please type the rest below.");
    }
  }

  function fill(comps) {
    const get = (type, short) => {
      const c = comps.find(c => (c.types || []).includes(type));
      return c ? ((short ? c.shortText : c.longText) || c.longText || "") : "";
    };
    const number = get("street_number"), route = get("route", true), unit = get("subpremise");
    const city = get("locality") || get("sublocality_level_1") || get("postal_town") || get("administrative_area_level_3") || get("neighborhood");
    const state = get("administrative_area_level_1", true);
    const zip = get("postal_code"), zip4 = get("postal_code_suffix");

    set("line1", [number, route].filter(Boolean).join(" ") || input.value);
    if (unit && !form.elements.line2.value.trim()) set("line2", /^\d/.test(unit) ? `#${unit}` : unit.charAt(0).toUpperCase() + unit.slice(1)); // "4B" -> "#4B", "apt 4" -> "Apt 4"
    if (city) set("city", city);
    if (state && [...form.elements.state.options].some(o => o.value === state)) set("state", state);
    if (/^\d{5}$/.test(zip)) set("postal_code", /^\d{4}$/.test(zip4) ? `${zip}-${zip4}` : zip);

    if (!number) { showHint("Please add your house or building number."); input.focus(); }
    else { showHint(""); form.elements.line2.focus(); }
  }

  input.addEventListener("focus", () => { load(); }, { once: true });
  input.addEventListener("input", e => {
    showHint("");
    clearTimeout(timer);
    // Browser autofill fills the whole address itself: no suggestions needed.
    if (!(e instanceof InputEvent) || !e.inputType || e.inputType === "insertReplacementText") { seq++; close(); return; }
    const text = input.value.trim();
    if (failed || text.length < MIN_CHARS) { seq++; close(); return; }
    timer = setTimeout(() => suggest(text), DEBOUNCE_MS);
  });
  input.addEventListener("keydown", e => {
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(active); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") close();
  });
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) { seq++; close(); } }, 150));
  list.addEventListener("mousedown", e => e.preventDefault()); // keep focus in the field while picking
  list.addEventListener("click", e => {
    const li = e.target.closest("li[data-i]");
    if (li) choose(Number(li.dataset.i));
  });
})();
