// Gallery wall: custom orders, customer reviews and Instagram posts, managed in Admin → Reviews.
// Used on gallery.html (all posts) and as the "From the gallery" strip on shop.html (data-limit="4").
(() => {
  const grid = document.getElementById("oncourt-grid");
  if (!grid) return;
  const strip = document.getElementById("oncourt-strip");
  const limit = Number(grid.dataset.limit) || 60;
  const https = u => (/^https:\/\//.test(u || "") ? u : null);
  const KIND_LABEL = { instagram: "Instagram", instagram_story: "Instagram Story", review: "Review", custom_order: "Custom order" };
  const stars = n => (n ? `<div class="stars" role="img" aria-label="${n} out of 5 stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>` : "");

  // A post can have several photos (2026-12-12): 1 = the photo as before; 2–4+ = a collage on the card ("+N" on the last tile),
  // and tapping any photo opens a full-screen viewer to swipe through all of them.
  const photosOf = p => (p.images && p.images.length ? p.images : [p.image_url]).filter(https);
  const altOf = p => p.kind === "custom_order" ? `MINI TWIN keychains${p.author ? ` ${p.author.toLowerCase().startsWith("made for") ? p.author.charAt(0).toLowerCase() + p.author.slice(1) : `made for ${p.author}`}` : " made for a customer"}` : p.author ? `Photo shared by ${p.author}` : "Customer photo of a MINI TWIN";
  const posts = [];
  const photosHTML = (p, idx) => {
    const ph = photosOf(p), alt = altOf(p), video = https(p.video_url);
    // Uploaded MP4 (2026-12-26): the cover shows with a play button; the video only loads when tapped.
    if (video) return `<div class="post-video"><video src="${escH(video)}" ${ph[0] ? `poster="${escH(ph[0])}" preload="none"` : `preload="metadata"`} playsinline></video>
      <button type="button" class="play" aria-label="Play video"><svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button></div>`;
    if (!ph.length) return "";
    if (ph.length === 1) return `<button type="button" class="post-photo" data-post="${idx}" data-i="0" aria-label="Open photo"><img src="${escH(ph[0])}" alt="${escH(alt)}" loading="lazy" decoding="async"></button>`;
    const shown = ph.slice(0, 4), more = ph.length - shown.length;
    return `<div class="post-collage n${shown.length}" role="group" aria-label="${ph.length} photos">${shown.map((u, i) => `<button type="button" class="tile" data-post="${idx}" data-i="${i}" aria-label="Open photo ${i + 1} of ${ph.length}">
        <img src="${escH(u)}" alt="${escH(`${alt}, photo ${i + 1} of ${ph.length}`)}" loading="lazy" decoding="async">${more && i === shown.length - 1 ? `<span class="more">+${more}</span>` : ""}</button>`).join("")}
      <span class="post-count" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>${ph.length}</span></div>`;
  };

  const postHTML = (p, idx) => {
    const link = https(p.link);
    posts[idx] = p;
    return `<article class="post${p.kind === "instagram_story" ? " is-story" : ""}">
      ${photosHTML(p, idx)}
      <div class="post-body">
        ${p.kind === "custom_order" ? "" : stars(p.rating)}
        ${p.body ? `<p class="post-text">${p.kind === "custom_order" ? escH(p.body) : `“${escH(p.body)}”`}</p>` : ""}
        <div class="post-meta"><span class="post-author">${escH(p.author || "")}</span><span class="post-kind">${KIND_LABEL[p.kind] || "Review"}</span></div>
        ${link ? `<a class="post-link" href="${escH(link)}" target="_blank" rel="noopener">${/^instagram/.test(p.kind) ? "View on Instagram" : "Read more"} ↗</a>` : ""}
      </div>
    </article>`;
  };

  // ---- Full-screen photo viewer: arrows, swipe, keyboard (← → Esc) ----
  let viewer, cur = { list: [], i: 0, p: null };
  function openViewer(p, i) {
    if (!viewer) {
      viewer = document.createElement("dialog"); viewer.className = "lightbox"; viewer.setAttribute("aria-label", "Photos");
      viewer.innerHTML = `<button type="button" class="lb-close" aria-label="Close">×</button>
        <button type="button" class="lb-nav lb-prev" aria-label="Previous photo">‹</button>
        <figure><img alt=""><figcaption><span class="lb-who"></span><span class="lb-count"></span></figcaption></figure>
        <button type="button" class="lb-nav lb-next" aria-label="Next photo">›</button>`;
      document.body.append(viewer);
      viewer.querySelector(".lb-close").onclick = () => viewer.close();
      viewer.querySelector(".lb-prev").onclick = () => show(cur.i - 1);
      viewer.querySelector(".lb-next").onclick = () => show(cur.i + 1);
      viewer.addEventListener("click", e => { if (e.target === viewer) viewer.close(); });
      viewer.addEventListener("keydown", e => { if (e.key === "ArrowLeft") show(cur.i - 1); if (e.key === "ArrowRight") show(cur.i + 1); });
      let x0 = null;
      viewer.addEventListener("pointerdown", e => { x0 = e.clientX; });
      viewer.addEventListener("pointerup", e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(cur.i + (dx < 0 ? 1 : -1)); });
      viewer.addEventListener("close", () => document.body.classList.remove("lb-open"));
    }
    cur = { list: photosOf(p), i: 0, p };
    show(i);
    document.body.classList.add("lb-open");
    viewer.showModal();
  }
  function show(i) {
    const n = cur.list.length; cur.i = (i + n) % n;
    const img = viewer.querySelector("img");
    img.src = cur.list[cur.i]; img.alt = `${altOf(cur.p)}, photo ${cur.i + 1} of ${n}`;
    viewer.querySelector(".lb-who").textContent = cur.p.author || "";
    viewer.querySelector(".lb-count").textContent = n > 1 ? `${cur.i + 1} / ${n}` : "";
    viewer.querySelectorAll(".lb-nav").forEach(b => b.hidden = n < 2);
  }

  const empty = () => {
    if (!strip) grid.innerHTML = `<p class="muted">Posts are on their way. Tag <a href="https://instagram.com/minitwin.store" target="_blank" rel="noopener">@minitwin.store</a> with your twin to be featured here.</p>`;
  };

  if (!sb) return empty();
  sb.from("community_posts").select("*").eq("active", true)
    .order("sort").order("created_at", { ascending: false }).limit(limit)
    .then(({ data, error }) => {
      if (error || !data || !data.length) return empty();
      grid.innerHTML = data.map(postHTML).join("");
      grid.addEventListener("click", e => {
        const b = e.target.closest(".post-video .play"); if (!b) return;
        const v = b.previousElementSibling;
        grid.querySelectorAll("video").forEach(x => x !== v && x.pause()); // one at a time
        v.controls = true; b.remove(); v.focus(); v.play().catch(() => {});
      });
      grid.addEventListener("click", e => { const b = e.target.closest("[data-post]"); if (b) openViewer(posts[b.dataset.post], Number(b.dataset.i)); });
      if (strip) strip.hidden = false;
    });
})();
