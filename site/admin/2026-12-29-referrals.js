// Admin → Discounts → Referrals (2026-12-29): a customer's own code, how many paid orders it brought, and the free twin they earn.
// Tables: referrals, discount_codes (kind "referral" and "free_twin"), orders.referral_id. Emails and free twin codes: function send-referral-email.
const Referrals = (() => {
  const COUNTS = ["paid", "printing", "shipped", "complete"]; // same as _shared/2026-12-29-referral.ts
  const day = d => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  let list = [], editing = null, codeTyped = false, busy = false;

  async function load() {
    const [r, c, o] = await Promise.all([
      sb.from("referrals").select("*").order("created_at", { ascending: false }),
      sb.from("discount_codes").select("*, used:orders!discount_codes_used_order_id_fkey(id, order_number)").in("kind", ["referral", "free_twin"]).order("created_at"),
      sb.from("orders").select("id, order_number, status, email, referral_id, total_cents").not("referral_id", "is", null).order("order_number"),
    ]);
    const error = r.error || c.error || o.error;
    if (error) { $("#ref-rows").innerHTML = `<p class="card-box muted">Couldn't load referrals: ${esc(error.message)}</p>`; return; }
    list = r.data.map(x => {
      const codes = c.data.filter(k => k.referral_id === x.id), all = o.data.filter(k => k.referral_id === x.id), orders = all.filter(k => COUNTS.includes(k.status));
      const rewards = codes.filter(k => k.kind === "free_twin"), done = orders.length - rewards.reduce((n, k) => n + k.reward_orders, 0);
      return { ...x, c: codes.find(k => k.kind === "referral"), rewards, all, orders, done, earned: Math.max(0, Math.floor(done / x.target)), unpaid: all.filter(k => k.status === "pending_payment").length };
    });
    draw();
  }

  function draw() {
    $("#ref-rows").innerHTML = list.length ? list.map(x => {
      const now = x.earned ? x.target : Math.max(0, x.done), links = x.orders.map(o => `<a href="index.html#${o.id}">MT-${o.order_number}</a>${(o.email || "").trim().toLowerCase() === x.email ? " (their own)" : ""}`).join(", ");
      const sales = x.orders.reduce((n, o) => n + o.total_cents, 0), extra = x.earned ? x.done - x.earned * x.target : 0;
      return `<article class="ref${x.active ? "" : " is-off"}${x.earned ? " is-earned" : ""}" data-id="${x.id}">
        <div class="ref-top"><strong class="mono">${esc(x.c?.code || "No code")}</strong><strong>${esc(x.name)}</strong><span class="muted">${esc(x.email)}</span>
          <span class="badge ${x.active ? "paid" : "cancelled"}">${x.active ? "On" : "Off"}</span></div>
        <div><strong>${now} of ${x.target} orders</strong> <span class="muted">· ${x.c?.percent ?? 0}% off for friends${x.orders.length ? ` · ${usd(sales)} in sales` : ""}${extra ? ` · ${extra} more toward the next one` : ""}${x.unpaid ? ` · ${plural(x.unpaid, "unpaid checkout")}, not counted` : ""}</span>
          <div class="ref-bar" style="margin-top:.45rem"><i style="width:${Math.min(100, now / x.target * 100)}%"></i></div></div>
        ${links ? `<div class="muted" style="font-size:.88rem">Orders: ${links}</div>` : ""}
        ${x.done < 0 ? `<div class="muted" style="font-size:.88rem">An order was refunded after a free twin was given, so the next one takes ${plural(-x.done, "more order")}.</div>` : ""}
        ${x.earned ? `<div class="ref-reward"><strong>${x.earned > 1 ? `${x.earned} free twins earned` : "Free twin earned"}</strong><button type="button" class="btn btn-sm btn-green" data-act="reward">Create code and email it</button></div>` : ""}
        ${x.rewards.map(k => `<div class="ref-reward" data-code="${esc(k.code)}"><span>Free twin: <strong class="mono">${esc(k.code)}</strong></span>
          <span class="muted" style="font-size:.88rem">${k.used_at ? `Used ${k.used ? `on <a href="index.html#${k.used.id}">MT-${k.used.order_number}</a>` : day(k.used_at)}` : k.emailed_at ? `Emailed ${day(k.emailed_at)}, not used yet` : "Not emailed yet"}</span>
          ${k.used_at ? "" : `<button type="button" class="btn btn-sm ${k.emailed_at ? "btn-ghost" : "btn-green"}" data-act="mail-free">${k.emailed_at ? "Email again" : "Email it"}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-act="copy-free">Copy code</button><button type="button" class="btn btn-sm btn-ghost danger" data-act="del-free">Delete</button>`}</div>`).join("")}
        ${x.note ? `<div class="muted" style="font-size:.88rem">Note: ${esc(x.note)}</div>` : ""}
        <div class="row-actions">
          ${x.active ? `<button type="button" class="btn btn-sm ${x.code_email_at ? "btn-ghost" : "btn-green"}" data-act="mail-code">${x.code_email_at ? "Email code again" : "Email their code"}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-act="copy">Copy code</button><button type="button" class="btn btn-sm btn-ghost" data-act="link">Copy link</button>` : ""}
          <button type="button" class="btn btn-sm btn-ghost" data-act="edit">Edit</button>
          <button type="button" class="btn btn-sm btn-ghost${x.active ? " danger" : ""}" data-act="toggle">${x.active ? "Turn off" : "Turn on"}</button>
          ${x.all.length || x.rewards.length ? "" : `<button type="button" class="btn btn-sm btn-ghost danger" data-act="delete">Delete</button>`}
          ${x.code_email_at ? `<span class="muted" style="font-size:.85rem;align-self:center">Code emailed ${day(x.code_email_at)}</span>` : ""}</div>
      </article>`;
    }).join("") : `<p class="card-box muted">No referral codes yet. Create one above.</p>`;
  }

  // Past customers for the picker (newest first, one per email)
  async function customers() {
    const { data } = await sb.from("orders").select("customer_name, email, created_at").in("status", COUNTS).not("email", "is", null).order("created_at", { ascending: false }).limit(1000);
    const seen = new Map();
    for (const o of data || []) { const e = o.email.trim().toLowerCase(); if (e && !seen.has(e)) seen.set(e, o.customer_name || ""); }
    $("#ref-pick").insertAdjacentHTML("beforeend", [...seen].map(([e, n]) => `<option value="${esc(e)}" data-name="${esc(n)}">${esc(n || e)}${n ? ` (${esc(e)})` : ""}</option>`).join(""));
  }

  const form = () => $("#ref-form");
  function suggest() {
    const f = form().elements; if (codeTyped || editing) return;
    const base = f.name.value.trim().split(/\s+/)[0].normalize("NFD").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 14);
    f.code.value = base ? `${base}${f.percent.value || 10}` : "";
  }
  function reset() {
    editing = null; codeTyped = false; form().reset();
    $("#ref-title").textContent = "Create a referral code"; $("#ref-submit").textContent = "Create code"; $("#ref-cancel").hidden = true; $("#ref-pick-box").hidden = false; warn();
  }
  function edit(x) {
    editing = x; const f = form().elements;
    f.name.value = x.name; f.email.value = x.email; f.code.value = x.c?.code || ""; f.percent.value = x.c?.percent ?? 10; f.target.value = x.target; f.note.value = x.note || "";
    $("#ref-title").textContent = `Edit ${x.c?.code || x.name}`; $("#ref-submit").textContent = "Save changes"; $("#ref-cancel").hidden = false; $("#ref-pick-box").hidden = true; warn();
    form().scrollIntoView({ behavior: "smooth" });
  }
  function warn() {
    const f = form().elements, w = $("#ref-warn"), out = [];
    if (editing?.c && f.code.value.trim().toUpperCase() !== editing.c.code) out.push(`${editing.c.code} stops working when you save. Past orders still count.`);
    if (editing?.code_email_at && Number(f.target.value) !== editing.target) out.push(`They were told ${plural(editing.target, "order")}. Let them know if you change it.`);
    w.textContent = out.join(" "); w.hidden = !out.length;
  }

  async function save(e) {
    e.preventDefault(); if (busy) return;
    const f = form().elements, v = { name: f.name.value.trim(), email: f.email.value.trim().toLowerCase(), code: f.code.value.trim().toUpperCase(), percent: Number(f.percent.value), target: Number(f.target.value), note: f.note.value.trim() || null };
    const bad = (el, msg) => { toast(msg); f[el].focus(); };
    if (!v.name) return bad("name", "Enter their name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) return bad("email", "Enter a valid email");
    if (!/^[A-Z0-9-]{4,20}$/.test(v.code)) return bad("code", "Code: 4–20 letters, numbers or dashes");
    if (!(Number.isInteger(v.percent) && v.percent >= 1 && v.percent <= 50)) return bad("percent", "% off must be a whole number from 1 to 50");
    if (!(Number.isInteger(v.target) && v.target >= 1 && v.target <= 100)) return bad("target", "Orders must be a whole number from 1 to 100");
    busy = true; $("#ref-submit").disabled = true;
    try {
      const row = { name: v.name, email: v.email, target: v.target, note: v.note }, code = { code: v.code, percent: v.percent };
      const msg = (err, what) => err.code === "23505" ? (what === "code" ? "That code is taken. Pick another." : "That email already has a referral code.") : err.message;
      if (editing) {
        // The code first: if it's taken, nothing else changes.
        const a = editing.c ? await sb.from("discount_codes").update(code).eq("code", editing.c.code) : await sb.from("discount_codes").insert({ ...code, kind: "referral", referral_id: editing.id });
        if (a.error) return toast(msg(a.error, "code"));
        if (editing.c) editing.c.code = v.code;
        const b = await sb.from("referrals").update(row).eq("id", editing.id);
        if (b.error) return toast(msg(b.error));
        toast(`${v.code} saved`);
      } else {
        const a = await sb.from("referrals").insert(row).select("id").single();
        if (a.error) return toast(msg(a.error));
        const b = await sb.from("discount_codes").insert({ ...code, kind: "referral", referral_id: a.data.id });
        if (b.error) { await sb.from("referrals").delete().eq("id", a.data.id); return toast(msg(b.error, "code")); }
        copyText(v.code, `${v.code} created and copied`);
      }
      reset(); await load();
    } finally { busy = false; $("#ref-submit").disabled = false; }
  }

  async function mail(body, sent) {
    const r = await reviewEmail("send-referral-email", body);
    if (r?.failed) return toast(`Not sent: ${r.failed}`);
    if (r) toast(sent);
    load();
  }

  async function click(e) {
    const btn = e.target.closest("[data-act]"); if (!btn || busy) return;
    const x = list.find(k => k.id === btn.closest(".ref").dataset.id), act = btn.dataset.act, free = btn.closest("[data-code]")?.dataset.code;
    if (!x) return;
    if (act === "copy") return copyText(x.c.code, "Code copied");
    if (act === "link") return copyText(codeLink(x.c.code), "Link copied: the discount is added at checkout");
    if (act === "copy-free") return copyText(free, "Code copied");
    if (act === "edit") return edit(x);
    if (act === "toggle" && x.active && !confirm(`Turn off ${x.c?.code}? Friends can't use it until you turn it on again. Free twins already given still work.`)) return;
    if (act === "delete" && !confirm(`Delete ${x.c?.code} and ${x.name}'s referral? No order has used it. This can't be undone.`)) return;
    if (act === "del-free" && !confirm(`Delete the free twin code ${free}? It stops working, and ${x.name}'s orders count again.${x.rewards.find(k => k.code === free)?.emailed_at ? "\n\nIt was already emailed to them." : ""}`)) return;
    busy = true; btn.disabled = true;
    try {
      if (act === "mail-code") return await mail({ type: "code", referral_id: x.id }, `Sent to ${x.email}`);
      if (act === "mail-free") return await mail({ type: "free_twin", code: free }, `Sent to ${x.email}`);
      if (act === "reward") {
        const { data, msg } = await callFn("send-referral-email", { action: "create_free_twin", referral_id: x.id });
        if (msg || !data?.code) { toast(msg || "The code couldn't be created"); return load(); }
        await load();
        return await mail({ type: "free_twin", code: data.code }, `Sent to ${x.email}`);
      }
      const { error } = act === "toggle" ? await sb.from("referrals").update({ active: !x.active }).eq("id", x.id)
        : act === "delete" ? await sb.from("referrals").delete().eq("id", x.id)
        : await sb.from("discount_codes").delete().eq("code", free).eq("kind", "free_twin").is("used_at", null);
      if (error) return toast(error.message);
      toast(act === "toggle" ? `${x.c?.code} is ${x.active ? "off" : "on"}` : "Deleted");
      if (editing?.id === x.id) reset();
      await load();
    } finally { busy = false; btn.disabled = false; }
  }

  function start() {
    const f = form().elements;
    form().addEventListener("submit", save); $("#ref-cancel").addEventListener("click", reset); $("#ref-rows").addEventListener("click", click);
    $("#ref-pick").addEventListener("change", e => { const o = e.target.selectedOptions[0]; if (!o.value) return; f.name.value = o.dataset.name; f.email.value = o.value; suggest(); });
    f.name.addEventListener("input", suggest); f.percent.addEventListener("input", suggest); f.target.addEventListener("input", warn);
    f.code.addEventListener("input", () => { codeTyped = !!f.code.value; f.code.value = f.code.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""); warn(); });
    customers();
    load().then(() => { if (location.hash === "#referrals") $("#referrals").scrollIntoView(); }); // the lists above load late and push this down
  }
  return { start };
})();
