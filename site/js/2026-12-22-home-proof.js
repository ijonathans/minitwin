// Home "From real players" (2026-12-22): shows customer words without a tap.
// Uses active Gallery posts (Admin → Reviews & Instagram) that are a review or an Instagram post AND have text. Newest order = Admin order.
// Custom-order posts are left out: their text is ours, not the customer's. No posts → the section stays hidden.
(() => {
  const sec = document.getElementById("home-proof"), grid = document.getElementById("proof-grid");
  if (!sec || !grid || typeof sb === "undefined" || !sb) return;
  const https = u => (/^https:\/\//.test(u || "") ? u : null);
  const photosOf = p => (p.images && p.images.length ? p.images : [p.image_url]).filter(https);
  const tidy = t => t.replace(/[\s\u2800\u3164\u200b]+/g, " ").trim(); // Instagram captions come with invisible blank characters
  const stars = n => (n ? `<div class="stars" role="img" aria-label="${n} out of 5 stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>` : "");
  sb.from("community_posts").select("id, kind, author, body, rating, link, images, image_url")
    .eq("active", true).in("kind", ["instagram", "instagram_story", "review"]).not("body", "is", null)
    .order("sort").order("created_at", { ascending: false }).limit(3)
    .then(({ data }) => {
      const posts = (data || []).filter(p => (p.body || "").trim());
      if (!posts.length) return;
      const one = posts.length === 1;
      grid.classList.toggle("is-one", one);
      grid.innerHTML = posts.map(p => {
        const ph = photosOf(p).slice(0, one ? 3 : 1), link = https(p.link);
        return `<figure class="proof-card">
          ${ph.length ? `<div class="proof-photos n${ph.length}">${ph.map((u, i) => `<img src="${escH(u)}" alt="${escH(`Photo shared by ${p.author || "a customer"}${ph.length > 1 ? `, ${i + 1} of ${ph.length}` : ""}`)}" loading="lazy" decoding="async">`).join("")}</div>` : ""}
          <div class="proof-text">${p.kind === "review" ? stars(p.rating) : ""}
            <blockquote><span>“${escH(tidy(p.body))}”</span></blockquote>
            <figcaption><strong>${escH(p.author || "MINI TWIN customer")}</strong>${link ? ` · <a href="${escH(link)}" target="_blank" rel="noopener">${/^instagram/.test(p.kind) ? "See it on Instagram" : "Read more"} ↗</a>` : ""}</figcaption></div>
        </figure>`;
      }).join("");
      sec.hidden = false;
    });
})();
