// Home "Meet the twins" (2026-12-12). In Admin → Reviews & Instagram a Gallery post can be put in Spot 1–10.
// A featured post replaces that spot's default photo; tapping it opens a window with all its photos, stars, caption and link.
// A post with a video shows a play button; tapping it plays the video in that window (2026-12-28).
// With anything in Spot 5–10 the row scrolls sideways (2026-12-28).
// Spots with no featured post keep the default photos in index.html.
(() => {
  const wrap = document.querySelector(".twin-gallery");
  if (!wrap || typeof sb === "undefined" || !sb) return;
  const https = u => (/^https:\/\//.test(u || "") ? u : null);
  const photosOf = p => (p.images && p.images.length ? p.images : [p.image_url]).filter(https);
  const KIND = { instagram: "Instagram", instagram_story: "Instagram Story", review: "Review", custom_order: "Custom order" };
  const altOf = p => p.kind === "custom_order" ? `MINI TWIN keychains made for ${p.author || "a customer"}` : p.author ? `Photo shared by ${p.author}` : "Customer photo of a MINI TWIN";
  const stars = n => (n ? `<div class="stars" role="img" aria-label="${n} out of 5 stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>` : "");

  // The tile shows the photo picked in Admin (featured_image) if it's still one of the post's photos, else the cover.
  // What the window shows, in order: the video first (if any), then the photos. A lone photo next to a video is just its cover.
  const slidesOf = p => { const ph = photosOf(p), v = https(p.video_url); return v ? [{ video: v, poster: ph[0] }, ...(ph.length > 1 ? ph.map(u => ({ img: u })) : [])] : ph.map(u => ({ img: u })); };
  const homeIndex = p => Math.max(0, photosOf(p).indexOf(p.featured_image));
  sb.from("community_posts").select("id, kind, author, body, rating, link, images, image_url, video_url, featured_slot, featured_image")
    .eq("active", true).not("featured_slot", "is", null).order("featured_slot").order("sort")
    .then(({ data }) => {
      for (const p of data || []) {
        const ph = photosOf(p), slot = p.featured_slot <= 4 ? wrap.children[p.featured_slot - 1] : null;
        if (!ph.length || (!slot && p.featured_slot <= 4) || slot?.dataset.featured) continue; // one post per spot
        const tile = document.createElement("button");
        tile.type = "button"; tile.className = "twin-tile"; tile.dataset.featured = "1";
        tile.setAttribute("aria-label", `${p.author ? `${p.author}: ` : ""}${KIND[p.kind] || "Post"}. ${https(p.video_url) ? "Play video" : "Open photos and details"}`);
        tile.innerHTML = `<img src="${escH(ph[homeIndex(p)])}" alt="${escH(altOf(p))}" loading="lazy" decoding="async">
          ${https(p.video_url) ? `<span class="twin-play" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>` : ""}
          ${ph.length > 1 ? `<span class="post-count" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>${ph.length}</span>` : ""}
          ${p.author || p.rating ? `<span class="twin-tile-label" aria-hidden="true">${p.rating ? `<span class="twin-tile-stars">${"★".repeat(p.rating)}</span>` : ""}${p.author ? `<span>${escH(p.author)}</span>` : ""}</span>` : ""}`;
        tile.addEventListener("click", () => openPost(p));
        slot ? slot.replaceWith(tile) : wrap.append(tile); // 5 and up go after the first four
      }
      if (wrap.children.length > 4) makeRow();
    });

  // More than four: one row that swipes, with arrows for a mouse.
  function makeRow() {
    wrap.classList.add("is-row"); wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", "Meet the twins, scrolls sideways");
    const box = document.createElement("div"); box.className = "twin-row"; wrap.before(box); box.append(wrap);
    const arrow = (cls, label, sign, dir) => { const b = document.createElement("button"); b.type = "button"; b.className = `twin-nav ${cls}`; b.setAttribute("aria-label", label); b.textContent = sign;
      b.onclick = () => wrap.scrollBy({ left: dir * wrap.clientWidth * .8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); box.append(b); return b; };
    const prev = arrow("is-prev", "Show previous", "‹", -1), next = arrow("is-next", "Show more", "›", 1);
    const sync = () => { prev.hidden = wrap.scrollLeft < 8; next.hidden = wrap.scrollLeft > wrap.scrollWidth - wrap.clientWidth - 8; };
    wrap.addEventListener("scroll", sync, { passive: true }); window.addEventListener("resize", sync); sync();
  }

  // ---- Post window: photos on the left (arrows, swipe, ← →), the review on the right (below on phones) ----
  let dlg, st = { list: [], i: 0, p: null };
  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "post-modal"; dlg.setAttribute("aria-label", "Post");
    dlg.innerHTML = `<div class="pm-card">
        <button type="button" class="pm-close" aria-label="Close">×</button>
        <div class="pm-media">
          <img alt=""><video playsinline controls preload="none" hidden></video>
          <button type="button" class="pm-nav pm-prev" aria-label="Previous photo">‹</button>
          <button type="button" class="pm-nav pm-next" aria-label="Next photo">›</button>
          <span class="pm-count"></span>
        </div>
        <div class="pm-info"></div>
      </div>`;
    document.body.append(dlg);
    dlg.querySelector(".pm-close").onclick = () => dlg.close();
    dlg.querySelector(".pm-prev").onclick = () => show(st.i - 1);
    dlg.querySelector(".pm-next").onclick = () => show(st.i + 1);
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("keydown", e => { if (e.target.tagName === "VIDEO") return; // arrows skip inside the video
      if (e.key === "ArrowLeft") show(st.i - 1); if (e.key === "ArrowRight") show(st.i + 1); });
    const media = dlg.querySelector(".pm-media"); let x0 = null;
    media.addEventListener("pointerdown", e => { x0 = e.target.tagName === "VIDEO" ? null : e.clientX; }); // dragging the video's time bar is not a swipe
    media.addEventListener("pointerup", e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(st.i + (dx < 0 ? 1 : -1)); });
    dlg.addEventListener("close", () => { stopVideo(); document.body.classList.remove("lb-open"); });
  }
  function stopVideo() { const v = dlg.querySelector(".pm-media video"); v.pause(); v.hidden = true; if (v.hasAttribute("src")) { v.removeAttribute("src"); v.load(); } }
  function openPost(p) {
    if (!dlg) build();
    st = { list: slidesOf(p), i: 0, p };
    const link = https(p.link);
    dlg.querySelector(".pm-info").innerHTML = `
      <span class="post-kind">${KIND[p.kind] || "Review"}</span>
      ${p.kind === "custom_order" ? "" : stars(p.rating)}
      ${p.body ? `<p class="pm-text">${p.kind === "custom_order" ? escH(p.body) : `“${escH(p.body)}”`}</p>` : ""}
      ${p.author ? `<p class="pm-author">${escH(p.author)}</p>` : ""}
      <div class="pm-links">
        ${link ? `<a class="btn btn-sm btn-ghost" href="${escH(link)}" target="_blank" rel="noopener">${/^instagram/.test(p.kind) ? "View on Instagram" : "Read more"} ↗</a>` : ""}
        <a class="btn btn-sm" href="order.html">Design your mini twin</a>
        <a class="btn-link" href="gallery.html">See the gallery →</a>
      </div>`;
    document.body.classList.add("lb-open");
    dlg.showModal();
    show(https(p.video_url) ? 0 : homeIndex(p)); // the video, or the photo they tapped
  }
  function show(i) {
    const n = st.list.length; st.i = (i + n) % n;
    const x = st.list[st.i], img = dlg.querySelector(".pm-media img"), v = dlg.querySelector(".pm-media video");
    stopVideo(); img.hidden = !!x.video;
    if (x.video) {
      v.hidden = false; v.poster = x.poster || ""; v.src = x.video; v.setAttribute("aria-label", st.p.author ? `Video shared by ${st.p.author}` : "Customer video of a MINI TWIN");
      v.play().catch(() => {}); // if the browser says no, the controls are there
    } else { img.src = x.img; img.alt = `${altOf(st.p)}${n > 1 ? `, ${st.i + 1} of ${n}` : ""}`; }
    dlg.querySelector(".pm-count").textContent = n > 1 ? `${st.i + 1} / ${n}` : "";
    dlg.querySelectorAll(".pm-nav").forEach(b => b.hidden = n < 2);
  }
})();
