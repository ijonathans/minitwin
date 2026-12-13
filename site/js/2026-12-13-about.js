// About page (2026-12-13): "How it works" plays as you scroll to it (cards rise in one by one, the line draws across),
// step 1 types racquet names, step 2 cycles string colors. "How a mini is made" swaps each drawn card for its photo
// once img/process/2026-12-13-process-<n>-*.jpg exists. Motion is skipped for people who turn it off.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const how = document.querySelector(".how");
  if (how) {
    if (still || !("IntersectionObserver" in window)) how.classList.add("in-view");
    else new IntersectionObserver((es, ob) => es.forEach(e => { if (e.isIntersecting) { how.classList.add("in-view"); ob.disconnect(); } }), { threshold: .25 }).observe(how);
  }
  // Step 1: a fake search box that types racquet names.
  const typed = document.querySelector(".how-typed");
  if (typed && !still) {
    const names = ["Pure Aero 2026", "Blade 98", "Defyer", "EZONE 100", "your dream frame"];
    let n = 0, i = 0, del = false;
    (function tick() {
      const w = names[n];
      i += del ? -1 : 1; typed.textContent = w.slice(0, i);
      if (!del && i === w.length) { del = true; return setTimeout(tick, 1400); }
      if (del && i === 0) { del = false; n = (n + 1) % names.length; }
      setTimeout(tick, del ? 35 : 75);
    })();
  }
  // Step 2: string colors light up in turn.
  const sw = [...document.querySelectorAll(".how-swatches i")];
  if (sw.length && !still) { let k = 0; setInterval(() => { sw.forEach((s, j) => s.classList.toggle("on", j === k)); k = (k + 1) % sw.length; }, 900); }
  // "How a mini is made": show the photo once it exists; until then the drawn card stays.
  document.querySelectorAll(".made-step img[data-src]").forEach(img => {
    const probe = new Image();
    probe.onload = () => { img.src = img.dataset.src; img.closest(".made-step").classList.add("has-photo"); };
    probe.src = img.dataset.src;
  });
})();
