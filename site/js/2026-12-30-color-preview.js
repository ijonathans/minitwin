// Live color preview on the product page (2026-12-30): the racquet picture takes the string and grip colors the customer picks.
// Only for racquets listed in COLOR_PREVIEWS (key = product id, so renaming the product in Admin is fine).
// Each folder holds the racquet in layers (webp, about 220 KB together, loaded the first time the preview is opened):
//   base = frame, key ring, ball and wall shadow; mainW / mainK, crossW / crossK, gripW / gripK = that part in white and in black;
//   wall = the shadow behind the strings, for see-through ("Transparent") strings; thumb = the small picture.
// Every pixel is mixed as dark + color x (white - dark), so any color set in Admin -> Options works.
// How the layers are made: project note claude/2026-12-30-string-color-preview-test.md
// boxes = where each cut-out layer sits in the full picture (left, top).
const COLOR_PREVIEWS = {
  "control-green-control-2024": { dir: "img/preview/2026-12-30-green-control-2024/", w: 960, h: 1200, boxes: { main: [373, 643], cross: [347, 708], grip: [528, 172], wall: [347, 644] } },
};

// const preview = createColorPreview(canvas, COLOR_PREVIEWS[id]);
//   preview.set({ main, cross, grip })   each "#rrggbb", "#a,#b" (first color is used), "clear", or null = not picked yet (white)
//   returns a promise: true once drawn, false if the pictures couldn't load
function createColorPreview(canvas, conf) {
  const { dir, w: W, h: H, boxes } = conf, PARTS = ["main", "cross", "grip"], WHITE = [246 / 255, 245 / 255, 239 / 255, 1];
  const ctx = canvas.getContext("2d"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  canvas.width = W; canvas.height = H;
  let base, parts, wall, px, out, now, goal, raf, loading;

  const rgba = h => { // [r, g, b, opacity], each 0 to 1
    if (h === "clear") return [1, 1, 1, .3];
    let x = String(h || "").split(",")[0].replace("#", ""); if (x.length === 3 || x.length === 4) x = [...x].map(c => c + c).join("");
    return /^[0-9a-f]{6}/i.test(x) ? [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255).concat(1) : WHITE;
  };
  async function pixels(name) {
    const im = new Image(); im.src = `${dir}${name}.webp`; await im.decode();
    const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  }
  async function load() {
    const names = ["base", "wall", ...PARTS.flatMap(k => [`${k}W`, `${k}K`])];
    const I = Object.fromEntries(await Promise.all(names.map(async n => [n, await pixels(n)])));
    base = I.base.data; out = new ImageData(new Uint8ClampedArray(base), W, H);
    wall = { x: boxes.wall[0], y: boxes.wall[1], w: I.wall.width, d: I.wall.data };
    const hit = new Uint8Array(W * H); // only the pixels that can change color are redrawn
    parts = Object.fromEntries(PARTS.map(k => {
      const a = I[`${k}W`], [x, y] = boxes[k];
      for (let j = 0; j < a.height; j++) for (let i = 0; i < a.width; i++) if (a.data[(j * a.width + i) * 4 + 3]) hit[(y + j) * W + x + i] = 1;
      return [k, { x, y, w: a.width, h: a.height, white: a.data, black: I[`${k}K`].data }];
    }));
    px = []; for (let i = 0; i < hit.length; i++) if (hit[i]) px.push(i);
  }
  function paint(col) {
    const o = out.data, R = [0, 0, 0, 0];
    for (let n = 0; n < px.length; n++) {
      const p = px[n], q = p * 4, X = p % W, Y = (p / W) | 0, ba = base[q + 3] / 255;
      R[0] = base[q] * ba; R[1] = base[q + 1] * ba; R[2] = base[q + 2] * ba; R[3] = ba;
      for (const k of PARTS) {
        const t = parts[k], x = X - t.x, y = Y - t.y; if (x < 0 || y < 0 || x >= t.w || y >= t.h) continue;
        const i = (y * t.w + x) * 4, wa = t.white[i + 3] / 255; if (!wa) continue;
        const c = col[k], a = wa * c[3];
        for (let j = 0; j < 3; j++) { const lo = .42 * t.black[i + j]; R[j] += a * (lo + c[j] * (t.white[i + j] * 1.12 - lo)); }
        R[3] += a;
        if (c[3] < 1 && k !== "grip") R[3] += wa * (1 - c[3]) * wall.d[((Y - wall.y) * wall.w + X - wall.x) * 4] / 255;
      }
      const a = Math.min(1, R[3]) || 1;
      o[q] = R[0] / a; o[q + 1] = R[1] / a; o[q + 2] = R[2] / a; o[q + 3] = R[3] * 255;
    }
    ctx.putImageData(out, 0, 0);
  }
  function go() { // fade to the new colors in a fifth of a second
    const from = now || goal, to = goal, t0 = performance.now(), quick = calm || !now;
    cancelAnimationFrame(raf);
    const step = t => {
      const k = quick ? 1 : Math.min(1, Math.max(0, (t - t0) / 200)), mix = {};
      for (const p of PARTS) mix[p] = to[p].map((v, i) => from[p][i] + (v - from[p][i]) * k);
      paint(mix); now = mix; if (k < 1) raf = requestAnimationFrame(step);
    };
    quick ? step(t0) : raf = requestAnimationFrame(step);
  }
  async function set(colors) {
    goal = Object.fromEntries(PARTS.map(k => [k, rgba(colors[k])]));
    try { await (loading ||= load()); } catch (e) { loading = null; console.warn("Color preview:", e); return false; }
    go(); return true;
  }
  return { set };
}
