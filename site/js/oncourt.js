// "On court" wall: Instagram posts and reviews, managed in Admin → Reviews.
// Used on oncourt.html (all posts) and as the "Seen on court" strip on shop.html (data-limit="4").
(() => {
  const grid = document.getElementById("oncourt-grid");
  if (!grid) return;
  const strip = document.getElementById("oncourt-strip");
  const limit = Number(grid.dataset.limit) || 60;
  const https = u => (/^https:\/\//.test(u || "") ? u : null);
  const stars = n => (n ? `<div class="stars" role="img" aria-label="${n} out of 5 stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>` : "");

  const postHTML = p => {
    const img = https(p.image_url), link = https(p.link);
    return `<article class="post">
      ${img ? `<img src="${escH(img)}" alt="${escH(p.author ? `Photo shared by ${p.author}` : "Customer photo of a MINI TWIN")}" loading="lazy">` : ""}
      <div class="post-body">
        ${stars(p.rating)}
        ${p.body ? `<p class="post-text">“${escH(p.body)}”</p>` : ""}
        <div class="post-meta"><span class="post-author">${escH(p.author || "")}</span><span class="post-kind">${p.kind === "instagram" ? "Instagram" : "Review"}</span></div>
        ${link ? `<a class="post-link" href="${escH(link)}" target="_blank" rel="noopener">${p.kind === "instagram" ? "View on Instagram" : "Read more"} ↗</a>` : ""}
      </div>
    </article>`;
  };

  const empty = () => {
    if (!strip) grid.innerHTML = `<p class="muted">Posts are on their way. Tag <a href="https://instagram.com/minitwin.co" target="_blank" rel="noopener">@minitwin.co</a> with your twin to be featured here.</p>`;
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
