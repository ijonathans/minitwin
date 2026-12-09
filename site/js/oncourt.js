// Gallery wall: custom orders, customer reviews and Instagram posts, managed in Admin → Reviews.
// Used on gallery.html (all posts) and as the "From the gallery" strip on shop.html (data-limit="4").
(() => {
  const grid = document.getElementById("oncourt-grid");
  if (!grid) return;
  const strip = document.getElementById("oncourt-strip");
  const limit = Number(grid.dataset.limit) || 60;
  const https = u => (/^https:\/\//.test(u || "") ? u : null);
  const KIND_LABEL = { instagram: "Instagram", review: "Review", custom_order: "Custom order" };
  const stars = n => (n ? `<div class="stars" role="img" aria-label="${n} out of 5 stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>` : "");

  const postHTML = p => {
    const img = https(p.image_url), link = https(p.link);
    return `<article class="post">
      ${img ? `<img src="${escH(img)}" alt="${escH(p.kind === "custom_order" ? `MINI TWIN keychains${p.author ? ` ${p.author.toLowerCase().startsWith("made for") ? p.author.charAt(0).toLowerCase() + p.author.slice(1) : `made for ${p.author}`}` : " made for a customer"}` : p.author ? `Photo shared by ${p.author}` : "Customer photo of a MINI TWIN")}" loading="lazy" decoding="async">` : ""}
      <div class="post-body">
        ${p.kind === "custom_order" ? "" : stars(p.rating)}
        ${p.body ? `<p class="post-text">${p.kind === "custom_order" ? escH(p.body) : `“${escH(p.body)}”`}</p>` : ""}
        <div class="post-meta"><span class="post-author">${escH(p.author || "")}</span><span class="post-kind">${KIND_LABEL[p.kind] || "Review"}</span></div>
        ${link ? `<a class="post-link" href="${escH(link)}" target="_blank" rel="noopener">${p.kind === "instagram" ? "View on Instagram" : "Read more"} ↗</a>` : ""}
      </div>
    </article>`;
  };

  const empty = () => {
    if (!strip) grid.innerHTML = `<p class="muted">Posts are on their way. Tag <a href="https://instagram.com/minitwin.store" target="_blank" rel="noopener">@minitwin.store</a> with your twin to be featured here.</p>`;
  };

  if (!sb) return empty();
  sb.from("community_posts").select("*").eq("active", true)
    .order("sort").order("created_at", { ascending: false }).limit(limit)
    .then(({ data, error }) => {
      if (error || !data || !data.length) return empty();
      grid.innerHTML = data.map(postHTML).join("");
      if (strip) strip.hidden = false;
    });
})();
