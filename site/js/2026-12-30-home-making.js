// Home "How a mini is made" (2026-12-30): draws the frame that matches how far the section has scrolled.
// Frames: img/making/frames (laptop, 960x1200) and img/making/frames-phone (640x800, every second frame), 0000.webp to 0291.webp.
// They only start loading when a visitor gets near the section, coarse steps first, so it works before everything is in.
(() => {
  const root = document.getElementById("making"); if (!root) return;
  const N = 292, STEP_ENDS = [30, 90, 143, 207]; // last frame of each text; the last text runs to the end
  const canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), steps = [...root.querySelectorAll(".making-step")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = innerWidth < 900 || !!navigator.connection?.saveData;
  const dir = small ? "img/making/frames-phone/" : "img/making/frames/";
  const imgs = [], ready = i => imgs[i]?.complete && imgs[i].naturalWidth;
  let cur = 0, shown = -1, raf = 0;

  function draw() {
    const want = Math.min(1, Math.max(0, -root.getBoundingClientRect().top / (root.offsetHeight - innerHeight)) / .95) * (N - 1); // the finished mini holds for the last 5%
    cur += (want - cur) * (calm ? 1 : .2); if (Math.abs(want - cur) < .05) cur = want;
    const f = Math.round(cur); let k = -1;
    for (let d = 0; d < N && k < 0; d++) k = ready(f - d) ? f - d : ready(f + d) ? f + d : -1; // nearest frame that has loaded
    if (k >= 0 && k !== shown) { g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(imgs[k], 0, 0, canvas.width, canvas.height); shown = k; }
    const s = STEP_ENDS.findIndex(e => f <= e), on = s < 0 ? steps.length - 1 : s;
    steps.forEach((el, i) => el.classList.toggle("on", i === on));
    raf = requestAnimationFrame(draw);
  }
  // Only runs while the section is on screen.
  new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) draw(); }).observe(root);

  const load = i => { if (imgs[i] || (small && i % 2 && i !== N - 1)) return; imgs[i] = new Image(); imgs[i].decoding = "async"; imgs[i].src = dir + String(i).padStart(4, "0") + ".webp"; };
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return; o.disconnect();
    load(0); load(N - 1); for (const step of [12, 4, 1]) for (let i = 0; i < N; i += step) load(i);
  }, { rootMargin: "90% 0px" }).observe(root);
})();
