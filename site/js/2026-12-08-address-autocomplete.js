// Address autocomplete on the checkout page (2026-12-08).
// Suggestions under "Street address"; picking one fills street, apt, city, state and ZIP.
// No Google key in the browser: suggestions come from our Supabase function `address-autocomplete`,
// which calls Google with a secret key. If it's unavailable, the form keeps working as plain text boxes.
(() => {
  const MIN_CHARS = 3, DEBOUNCE_MS = 250, MAX_ERRORS = 3;

  const form = document.getElementById("checkout-form");
  const input = form && form.elements.line1;
  if (!form || !input) return;

  const country = () => form.elements.country?.value || "US"; // suggestions stay inside the chosen country (2026-12-25)
  let failed = false, errors = 0, session = null;
  let items = [], active = -1, timer = 0, seq = 0;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const newSession = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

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

  async function call(body) {
    if (typeof sb === "undefined" || !sb) throw new Error("Supabase unavailable");
    const { data, error } = await sb.functions.invoke("address-autocomplete", { body });
    if (error) throw error;
    return data;
  }

  async function suggest(text) {
    const my = ++seq;
    session = session || newSession();
    try {
      const data = await call({ action: "suggest", input: text, session, country: country() });
      if (my !== seq || document.activeElement !== input) return;
      items = (data && data.suggestions) || [];
      errors = 0;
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
    list.innerHTML = items.map((s, i) =>
      `<li role="option" id="addr-opt-${i}" data-i="${i}" aria-selected="false"><span class="addr-main">${esc(s.main)}</span>${s.sub ? `<span class="addr-sub">${esc(s.sub)}</span>` : ""}</li>`
    ).join("") + `<li class="addr-credit" aria-hidden="true">Powered by Google</li>`;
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
    const s = items[i]; if (!s) return;
    close();
    input.value = s.main;
    const used = session; session = null; // one session = typing + one pick
    try {
      const data = await call({ action: "details", place_id: s.place_id, session: used, country: country() });
      fill((data && data.address) || {});
    } catch (e) {
      console.warn("Could not load that address", e);
      showHint("We couldn't fill in that address. Please type the rest below.");
    }
  }

  function fill(a) {
    set("line1", a.line1 || input.value);
    if (a.unit && !form.elements.line2.value.trim()) set("line2", a.unit);
    if (a.city) set("city", a.city);
    if (a.state && [...form.elements.state.options].some(o => o.value === a.state)) set("state", a.state);
    if (form.elements.region) set("region", document.getElementById("region-box").hidden ? "" : a.state || "");
    if (a.postal_code) set("postal_code", a.postal_code);
    if (country() === "JP" && a.has_number) { showHint("Please check the address and add your building name and room number."); form.elements.line2.focus(); }
    else if (!a.has_number) { showHint("Please add your house or building number."); input.focus(); }
    else { showHint(""); form.elements.line2.focus(); }
  }

  // New country: old suggestions and the current Google session no longer apply.
  form.elements.country?.addEventListener("change", () => { seq++; session = null; clearTimeout(timer); showHint(""); close(); });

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
