// Shared string + grip picker (2026-12-10). Used by the product page (product.js) and the
// "Add to cart" window on the Racquets page (order.js). Requires products.js and cart.js.
//   String color: "Hybrid" first (pick a Mains and a Crosses color), then swatches in the real string colors
//                 (product_options.hex), plus "Other" (type it)
//   Grip brand:   dropdown that starts empty ("Choose a grip brand"), plus "Other" (type it)
//   Grip color:   swatches for the chosen brand only (shown once a brand is picked), plus "Other";
//                 a typed ("Other") brand gets a text box for its color
//   Finish:       dropdown, only when there's more than one
//   Grommets:     two swatches, only for racquets listed in GROMMETS (products.js), e.g. the camo one
// const picker = createOptionsPicker(rootElement, { onChange, productId: () => id });
//   picker.draw()          draws (or redraws) the fields from picker.state, keeping the customer's picks
//   picker.collect(need)   returns { strings, grip_brand?, grip, finish, racquet? } (racquet = "Pink grommets") or null after calling need(message, element)
//   picker.reset()         clears every pick
function createOptionsPicker(root, { onChange = () => {}, productId = () => null } = {}) {
  const OTHER = "__other";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = s => String(s || "").replace(/[<>"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const blank = () => ({ strings: "", strings_other: "", mains: "", mains_other: "", crosses: "", crosses_other: "", grip_brand: "", grip_brand_other: "", grip: "", grip_other: "", grommet: "", finish: "Standard" });
  const grommets = () => GROMMETS[productId()] || null;
  const state = blank();
  const q = sel => root.querySelector(sel);
  const field = n => q(`[name="${n}"]`);
  const finishes = () => Object.entries(VARIANTS.finish);
  const hasBrands = () => VARIANTS.gripBrand.length > 0;

  // ---- swatches ----
  const okHex = h => /^(#[0-9a-f]{3,8})(,#[0-9a-f]{3,8})?$|^clear$/i.test(h || "") ? h : null;
  const dotStyle = h => { if (!h || h === "clear") return ""; const [a, b] = h.split(","); return b ? `background:linear-gradient(135deg,${a} 50%,${b} 50%)` : `background:${a}`; };
  function swatches(name, list, kind, brand, label, lead = "") {
    const cur = state[name];
    return `<div class="sw-row" role="radiogroup" aria-label="${label}">${lead}
      ${list.map(v => { const h = okHex(swatchHex(kind, v, brand));
        return `<label class="sw${h === "clear" ? " sw-clear" : ""}" title="${esc(v)}"><input type="radio" name="${name}" value="${esc(v)}"${cur === v ? " checked" : ""}>${h
          ? `<span class="sw-dot" style="${dotStyle(h)}"></span><span class="visually-hidden">${esc(v)}</span>` : `<span class="sw-text">${esc(v)}</span>`}</label>`; }).join("")}
      <label class="sw sw-other" title="Other (type it)"><input type="radio" name="${name}" value="${OTHER}"${cur === OTHER ? " checked" : ""}><span class="sw-dot" aria-hidden="true">+</span><span class="sw-other-text">Other</span></label>
    </div>`;
  }
  const pickText = name => state[name] === OTHER ? (clean(state[`${name}_other`]) || "Other (type it below)") : (state[name] || "choose one");

  // ---- hybrid strings: Hybrid swatch (first), then Mains + Crosses rows when it's picked ----
  const hybridLead = () => `<label class="sw sw-hybrid" title="Hybrid: one color for the mains, another for the crosses"><input type="radio" name="strings" value="${HYBRID}"${state.strings === HYBRID ? " checked" : ""}><span class="sw-dot" data-hybrid-dot aria-hidden="true"></span><span class="sw-other-text">Hybrid</span></label>`;
  const hybridRow = (name, title, hint) => `<fieldset class="sw-group sw-sub"><legend>${title} <span class="sw-hint">(${hint})</span>: <span class="sw-pick" data-pick="${name}"></span></legend>
      ${swatches(name, VARIANTS.strings, "strings", null, `${title} color`)}
      <input class="other-input" name="${name}_other" maxlength="40" placeholder="Type your ${title.toLowerCase()} color" aria-label="${title} color: type your own" value="${esc(state[`${name}_other`])}">
    </fieldset>`;
  // The Hybrid dot shows the picks as a string bed: mains run up and down, crosses side to side.
  function hybridDot() {
    const dot = q("[data-hybrid-dot]"); if (!dot) return;
    const hx = n => { const h = state[n] && state[n] !== OTHER ? okHex(swatchHex("strings", state[n])) : null; return !h ? null : h === "clear" ? "rgba(255,255,255,.55)" : h.split(",")[0]; };
    const m = hx("mains"), c = hx("crosses");
    dot.style.cssText = m || c ? `--mains:${m || "#1c1c1c"};--crosses:${c || "#f6f5ef"}` : "";
  }

  // Grip colors for the chosen brand. A typed ("Other") brand, or no brands at all, gets the every-brand colors.
  const gripList = () => (!hasBrands() || state.grip_brand === OTHER) ? VARIANTS.grip : gripColors(state.grip_brand);
  function drawGrip() {
    const box = q("[data-sw-grip]");
    if (hasBrands() && !state.grip_brand) { box.hidden = true; box.innerHTML = ""; return; }
    const list = gripList();
    if (state.grip && state.grip !== OTHER && !list.includes(state.grip)) state.grip = "";
    if (!list.length) state.grip = OTHER; // nothing listed (e.g. a typed brand): the customer types the color
    box.hidden = false;
    box.innerHTML = `<legend>Grip color: <span class="sw-pick" data-pick="grip"></span></legend>
      ${list.length ? swatches("grip", list, "grip", state.grip_brand, "Grip color") : ""}
      <input class="other-input" name="grip_other" maxlength="40" placeholder="Type your grip color" aria-label="Grip color: type your own" value="${esc(state.grip_other)}">`;
  }

  function sync() {
    const show = (n, on) => { const el = field(n); if (el) el.hidden = !on; };
    show("strings_other", state.strings === OTHER);
    const hb = q("[data-hybrid-box]"); if (hb) hb.hidden = state.strings !== HYBRID;
    show("mains_other", state.mains === OTHER);
    show("crosses_other", state.crosses === OTHER);
    show("grip_brand_other", state.grip_brand === OTHER);
    show("grip_other", state.grip === OTHER);
    const pick = (n, text) => { const el = q(`[data-pick="${n}"]`); if (el) el.textContent = text; };
    pick("strings", state.strings === HYBRID ? "Hybrid" : pickText("strings"));
    pick("mains", pickText("mains")); pick("crosses", pickText("crosses")); pick("grip", pickText("grip")); pick("grommet", pickText("grommet"));
    hybridDot();
  }

  function draw() {
    if (state.strings && state.strings !== OTHER && state.strings !== HYBRID && !VARIANTS.strings.includes(state.strings)) state.strings = "";
    for (const n of ["mains", "crosses"]) if (state[n] && state[n] !== OTHER && !VARIANTS.strings.includes(state[n])) state[n] = "";
    if (state.grip_brand && state.grip_brand !== OTHER && !VARIANTS.gripBrand.includes(state.grip_brand)) state.grip_brand = "";
    if (!(state.finish in VARIANTS.finish)) state.finish = "Standard";
    const gr = grommets(); if (!gr?.[state.grommet]) state.grommet = "";
    root.innerHTML = `
      <fieldset class="sw-group" data-sw-strings><legend>String color: <span class="sw-pick" data-pick="strings"></span></legend>
        ${swatches("strings", VARIANTS.strings, "strings", null, "String color", hybridLead())}
        <input class="other-input" name="strings_other" maxlength="40" placeholder="Type your string color" aria-label="String color: type your own" value="${esc(state.strings_other)}">
        <div class="hybrid-box" data-hybrid-box hidden>
          ${hybridRow("mains", "Mains", "up and down")}
          ${hybridRow("crosses", "Crosses", "side to side")}
        </div>
      </fieldset>
      ${hasBrands() ? `<label>Grip brand<select name="grip_brand">
          <option value="">Choose a grip brand</option>${VARIANTS.gripBrand.map(b => `<option${state.grip_brand === b ? " selected" : ""}>${esc(b)}</option>`).join("")}
          <option value="${OTHER}"${state.grip_brand === OTHER ? " selected" : ""}>Other (type it)</option></select>
        <input class="other-input" name="grip_brand_other" maxlength="40" placeholder="Type your grip brand" aria-label="Grip brand: type your own" value="${esc(state.grip_brand_other)}"></label>` : ""}
      <fieldset class="sw-group" data-sw-grip hidden></fieldset>
      ${gr ? `<fieldset class="sw-group"><legend>Grommet color: <span class="sw-pick" data-pick="grommet"></span></legend>
        <div class="sw-row" role="radiogroup" aria-label="Grommet color">${Object.entries(gr).map(([n, h]) => `<label class="sw" title="${esc(n)}"><input type="radio" name="grommet" value="${esc(n)}"${state.grommet === n ? " checked" : ""}><span class="sw-dot" style="background:${h}"></span><span class="visually-hidden">${esc(n)}</span></label>`).join("")}</div></fieldset>` : ""}
      ${finishes().length > 1 ? `<label>Finish<select name="finish">${finishes().map(([f, x]) => `<option value="${esc(f)}"${state.finish === f ? " selected" : ""}>${esc(f)}${x ? ` (+${money(x)})` : ""}</option>`).join("")}</select></label>` : ""}`;
    drawGrip(); sync();
  }

  root.addEventListener("change", e => {
    const t = e.target, n = t.name;
    if (t.type === "radio") state[n] = t.value;
    else if (n === "grip_brand") { state.grip_brand = t.value; state.grip = ""; drawGrip(); }
    else if (n === "finish") state.finish = t.value;
    else return;
    sync(); onChange();
    if (t.value === OTHER) field(`${n}_other`)?.focus();
    if (n === "strings" && t.value === HYBRID) q("[data-hybrid-box]").scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (n === "grip_brand" && t.value && t.value !== OTHER) q("[data-sw-grip]").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  root.addEventListener("input", e => { const n = e.target.name; if (/_other$/.test(n)) { state[n] = e.target.value; sync(); } });

  // The customer's choices for Cart.add, or null after asking (need) for the first missing one.
  function collect(need) {
    const pick = (name, label) => {
      if (!state[name]) return need(`Pick a ${label}`, field(name)), null;
      if (state[name] !== OTHER) return state[name];
      const t = clean(state[`${name}_other`]);
      return t ? `Other: ${t}` : (need(`Type your ${label}`, field(`${name}_other`)), null);
    };
    const o = { finish: state.finish || "Standard" };
    o.strings = pick("strings", "string color"); if (!o.strings) return null;
    if (o.strings === HYBRID) { // ask for the mains, then the crosses
      const part = v => /^Other: /.test(v) ? `${v.slice(7)} (custom)` : v;
      const m = pick("mains", "mains color"); if (!m) return null;
      const c = pick("crosses", "crosses color"); if (!c) return null;
      o.strings = hybridOf(part(m), part(c));
    }
    if (hasBrands()) { o.grip_brand = pick("grip_brand", "grip brand"); if (!o.grip_brand) return null; }
    o.grip = pick("grip", "grip color"); if (!o.grip) return null;
    if (grommets()) { const g = pick("grommet", "grommet color"); if (!g) return null; o.racquet = `${g} grommets`; }
    return o;
  }
  const reset = () => { Object.assign(state, blank()); draw(); };
  return { state, draw, collect, reset, extra: () => VARIANTS.finish[state.finish] || 0 };
}
