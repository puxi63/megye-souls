// The menu art (W-21b, K-28): everything is made here, procedurally, once — no image file, no request (PWA offline).
//   grainUrl(doc)         a small dark "parchment" grain (canvas noise → PNG data URL, built once per document)
//   ORNAMENT              engraved bronze ornaments as SVG data URLs: panel corners, the slot frame, bar end caps,
//                         the heading rule
//   paintDowns(canvas)    a painted misty Barrow-downs silhouette at dusk: a dusk sky with a few stars, layered downs
//                         with barrows and a ring of standing stones on a crest, mist between the layers, a vignette.
//                         Seeded (the same picture every time) and painted at a modest size (CSS scales it up — the
//                         mist hides the softness); ≈ 10–25 ms once, only when a menu with the picture opens.
//   attachDowns(el, doc)  puts the painted picture into `el` (a full-size canvas behind the content), painting it once

/** A deterministic small random generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const svgUrl = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}")`;
const BRONZE = '#9a8456';
const BRONZE_L = '#d8c592';

// a corner bracket (top left; the others are mirrored by transform)
const CORNER_BODY = `<g fill="none" stroke="${BRONZE}" stroke-width="1.2" stroke-linecap="round">`
  + '<path d="M1.5 30V6.5a5 5 0 0 1 5-5H30"/><path d="M5.5 22V10a4.5 4.5 0 0 1 4.5-4.5h12" stroke-width=".8" opacity=".7"/>'
  + `<path d="M30 1.5c3 0 4 2.6 2.4 4.2M1.5 30c0 3 2.6 4 4.2 2.4" stroke="${BRONZE_L}" stroke-width=".9"/></g>`
  + `<path d="M9.5 9.5l3 0 0 3-3 0z" transform="rotate(45 11 11)" fill="${BRONZE_L}"/>`;
const corner = (t) => svgUrl(36, 36, `<g transform="${t}">${CORNER_BODY}</g>`);

/** Engraved ornaments (CSS url() values). */
export const ORNAMENT = Object.freeze({
  cornerTL: corner(''),
  cornerTR: corner('translate(36 0) scale(-1 1)'),
  cornerBL: corner('translate(0 36) scale(1 -1)'),
  cornerBR: corner('translate(36 36) scale(-1 -1)'),
  // the HUD slot frame (64 × 64): a double square with notched corners and small diamonds on the edges
  slot: svgUrl(64, 64, `<g fill="none" stroke-linejoin="round"><path d="M6 1.5h52l4.5 4.5v52L58 62.5H6L1.5 58V6z" stroke="${BRONZE}" stroke-width="1.3"/>`
    + `<path d="M8.5 5h47L59 8.5v47L55.5 59h-47L5 55.5v-47z" stroke="${BRONZE}" stroke-width=".7" opacity=".55"/></g>`
    + `<g fill="${BRONZE_L}"><path d="M32 -1.2l2.6 2.6L32 4 29.4 1.4z"/><path d="M32 60l2.6 2.6L32 65.2l-2.6-2.6z"/><path d="M-1.2 32l2.6-2.6L4 32l-2.6 2.6z"/><path d="M60 32l2.6-2.6 2.6 2.6-2.6 2.6z"/></g>`),
  // bar end caps (left; the right one mirrored): a finial with a diamond
  capL: svgUrl(16, 22, `<g fill="#14120f" stroke="${BRONZE}" stroke-width="1.1" stroke-linejoin="round"><path d="M15.5 4.5H9L2 11l7 6.5h6.5"/></g>`
    + `<path d="M7.6 11l2.8-2.8 2.8 2.8-2.8 2.8z" fill="${BRONZE_L}"/><path d="M2 11h-2" stroke="${BRONZE}" stroke-width="1"/>`),
  capR: svgUrl(16, 22, `<g transform="translate(16 0) scale(-1 1)"><g fill="#14120f" stroke="${BRONZE}" stroke-width="1.1" stroke-linejoin="round"><path d="M15.5 4.5H9L2 11l7 6.5h6.5"/></g>`
    + `<path d="M7.6 11l2.8-2.8 2.8 2.8-2.8 2.8z" fill="${BRONZE_L}"/><path d="M2 11h-2" stroke="${BRONZE}" stroke-width="1"/></g>`),
  // the heading flourish under a panel title (a rule with a centre diamond and two curls)
  flourish: svgUrl(220, 14, `<g fill="none" stroke="${BRONZE}" stroke-width="1" stroke-linecap="round"><path d="M2 7h88M130 7h88" opacity=".8"/>`
    + `<path d="M90 7c6 0 8-5 13-5M130 7c-6 0-8-5-13-5M90 7c6 0 8 5 13 5M130 7c-6 0-8 5-13 5" stroke="${BRONZE_L}"/></g>`
    + `<path d="M110 3l4 4-4 4-4-4z" fill="${BRONZE_L}"/>`),
  // the boss name plate's side ornament
  plate: svgUrl(40, 14, `<g fill="none" stroke="${BRONZE}" stroke-width="1" stroke-linecap="round"><path d="M0 7h26"/><path d="M26 7c4 0 5-4 9-4M26 7c4 0 5 4 9 4" stroke="${BRONZE_L}"/></g><path d="M36 4l3 3-3 3-3-3z" fill="${BRONZE_L}"/>`),
});

const grainCache = new WeakMap();
/** The parchment grain: a 160 × 160 dark noise tile with a few fibres (PNG data URL; '' without a canvas). */
export function grainUrl(doc = globalThis.document) {
  if (!doc?.createElement) return '';
  if (grainCache.has(doc)) return grainCache.get(doc);
  let url = '';
  try {
    const S = 160;
    const cv = doc.createElement('canvas');
    cv.width = S;
    cv.height = S;
    const g = cv.getContext('2d');
    if (g) {
      const img = g.createImageData(S, S);
      const r = rng(9157);
      for (let i = 0; i < S * S; i++) {
        const v = r();
        const light = v > 0.5;
        img.data[i * 4] = light ? 230 : 0;
        img.data[i * 4 + 1] = light ? 214 : 0;
        img.data[i * 4 + 2] = light ? 170 : 0;
        img.data[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 2 * 22);
      }
      g.putImageData(img, 0, 0);
      // a few faint fibres
      g.lineWidth = 0.6;
      for (let k = 0; k < 26; k++) {
        const x = r() * S;
        const y = r() * S;
        g.strokeStyle = `rgba(${r() > 0.5 ? '220,200,150' : '0,0,0'},${0.04 + r() * 0.05})`;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 10 + r() * 20, y + (r() - 0.5) * 8, x + 20 + r() * 30, y + (r() - 0.5) * 6);
        g.stroke();
      }
      url = `url("${cv.toDataURL('image/png')}")`;
    }
  } catch {
    url = '';
  }
  grainCache.set(doc, url);
  return url;
}

// ---------------------------------------------------------------------------------------------- the painted downs
/** A smooth 1D height: a sum of sines with seeded phases (0..1). */
function ridge(r, octaves = 4) {
  const ph = [];
  for (let i = 0; i < octaves; i++) ph.push([r() * 6.283, 0.6 + r() * 0.8]);
  return (x) => {
    let h = 0;
    let amp = 1;
    let sum = 0;
    for (let i = 0; i < octaves; i++) {
      const f = (i + 1) * 1.7 * ph[i][1];
      h += Math.sin(x * f * 6.283 + ph[i][0]) * amp;
      sum += amp;
      amp *= 0.5;
    }
    return 0.5 + (0.5 * h) / sum;
  };
}

/**
 * Paints the misty Barrow-downs at dusk into `canvas` (its current size). Returns the milliseconds it took.
 * The layout follows the souls title screens: the horizon low, the crest with the standing stones right of centre,
 * the left and centre calm for text.
 */
export function paintDowns(canvas, { seed = 3019 } = {}) {
  const t0 = performance.now();
  const g = canvas.getContext('2d');
  if (!g) return 0;
  const W = canvas.width;
  const H = canvas.height;
  const r = rng(seed);
  // the sky
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b0d15');
  sky.addColorStop(0.32, '#1a1d2b');
  sky.addColorStop(0.52, '#3a3240');
  sky.addColorStop(0.62, '#6a4c46');
  sky.addColorStop(0.7, '#8d6a4e');
  sky.addColorStop(1, '#2a2324');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // the last light low on the left
  const sun = g.createRadialGradient(W * 0.24, H * 0.66, 0, W * 0.24, H * 0.66, W * 0.45);
  sun.addColorStop(0, 'rgba(236, 176, 116, 0.42)');
  sun.addColorStop(0.35, 'rgba(190, 120, 90, 0.16)');
  sun.addColorStop(1, 'rgba(120, 80, 80, 0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, W, H);
  // stars in the upper dark
  for (let i = 0; i < 90; i++) {
    const x = r() * W;
    const y = r() * H * 0.36;
    const a = (0.15 + r() * 0.55) * (1 - y / (H * 0.4));
    g.fillStyle = `rgba(226, 228, 240, ${a.toFixed(3)})`;
    const s = r() < 0.08 ? 1.6 : 0.9;
    g.fillRect(x, y, s, s);
  }
  // a thin old moon
  const mx = W * 0.8;
  const my = H * 0.17;
  const mr = Math.max(6, H * 0.022);
  g.fillStyle = 'rgba(236, 230, 210, 0.85)';
  g.beginPath();
  g.arc(mx, my, mr, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#141724';
  g.beginPath();
  g.arc(mx + mr * 0.42, my - mr * 0.18, mr * 0.95, 0, Math.PI * 2);
  g.fill();

  // the downs: far → near; each layer darker, mist laid in front of it
  const layers = [
    { base: 0.62, amp: 0.05, col: [74, 62, 70], mist: 0.22, barrows: 3 },
    { base: 0.68, amp: 0.07, col: [52, 45, 54], mist: 0.2, barrows: 4 },
    { base: 0.75, amp: 0.08, col: [32, 29, 36], mist: 0.16, barrows: 2, stones: true },
    { base: 0.86, amp: 0.07, col: [16, 15, 19], mist: 0.1, barrows: 1 },
  ];
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const h = ridge(r, 4);
    const yAt = (x) => H * (L.base - L.amp * (h(x / W) - 0.5) * 2);
    // barrows: soft humps on the ridge
    const humps = [];
    for (let b = 0; b < L.barrows; b++) humps.push({ x: W * (0.1 + r() * 0.8), w: W * (0.035 + r() * 0.04), hgt: H * (0.018 + r() * 0.02) });
    if (L.stones) humps.push({ x: W * 0.68, w: W * 0.07, hgt: H * 0.05 });
    const yOf = (x) => {
      let y = yAt(x);
      for (const m of humps) {
        const d = (x - m.x) / m.w;
        if (Math.abs(d) < 1) y -= m.hgt * Math.sqrt(1 - d * d);
      }
      return y;
    };
    g.fillStyle = `rgb(${L.col[0]}, ${L.col[1]}, ${L.col[2]})`;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) g.lineTo(x, yOf(x));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    // a faint rim of light on the far ridges
    if (li < 2) {
      g.strokeStyle = `rgba(200, 150, 110, ${li === 0 ? 0.18 : 0.1})`;
      g.lineWidth = 1;
      g.beginPath();
      for (let x = 0; x <= W; x += 4) (x ? g.lineTo : g.moveTo).call(g, x, yOf(x) + 0.5);
      g.stroke();
    }
    // the ring of standing stones on the crest (FR I/8: "a ring of standing stones" on the hill-top)
    if (L.stones) {
      const cx = W * 0.68;
      const top = yOf(cx);
      const n = 7;
      g.fillStyle = `rgb(${L.col[0] - 10}, ${L.col[1] - 10}, ${L.col[2] - 8})`;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + 0.3;
        const sx = cx + Math.cos(a) * W * 0.045;
        const depth = Math.sin(a); // > 0: in front
        const sh = H * (0.03 + r() * 0.025) * (1 + depth * 0.15);
        const sw = W * (0.006 + r() * 0.004);
        const sy = yOf(sx) + depth * H * 0.004 + 2;
        g.beginPath();
        g.moveTo(sx - sw, sy);
        g.lineTo(sx - sw * 0.8, sy - sh);
        g.quadraticCurveTo(sx, sy - sh - sw * 0.8, sx + sw * 0.7, sy - sh * 0.95);
        g.lineTo(sx + sw, sy);
        g.closePath();
        g.fill();
      }
      // the tallest stone, alone a little off the ring
      g.beginPath();
      const tx = cx + W * 0.075;
      const ty = yOf(tx) + 2;
      g.moveTo(tx - W * 0.007, ty);
      g.lineTo(tx - W * 0.005, ty - H * 0.085);
      g.lineTo(tx + W * 0.004, ty - H * 0.092);
      g.lineTo(tx + W * 0.008, ty);
      g.fill();
      void top;
    }
    // mist in front of this layer: soft horizontal bands
    for (let k = 0; k < 3; k++) {
      const y = H * (L.base + 0.01 + k * 0.025 + r() * 0.02);
      const bh = H * (0.03 + r() * 0.04);
      const m = g.createLinearGradient(0, y - bh, 0, y + bh);
      const a = L.mist * (0.5 + r() * 0.5);
      m.addColorStop(0, 'rgba(150, 156, 172, 0)');
      m.addColorStop(0.5, `rgba(150, 156, 172, ${a.toFixed(3)})`);
      m.addColorStop(1, 'rgba(150, 156, 172, 0)');
      g.fillStyle = m;
      g.fillRect(0, y - bh, W, bh * 2);
    }
  }
  // ground mist rolling at the bottom
  const fog = g.createLinearGradient(0, H * 0.8, 0, H);
  fog.addColorStop(0, 'rgba(120, 126, 140, 0)');
  fog.addColorStop(1, 'rgba(70, 74, 86, 0.35)');
  g.fillStyle = fog;
  g.fillRect(0, H * 0.8, W, H * 0.2);
  // the vignette
  const v = g.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0, 0, 0, 0)');
  v.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  return performance.now() - t0;
}

/** Puts the painted downs behind `el` once (a canvas at most 1280 px wide; CSS covers the element). */
export function attachDowns(el, doc = globalThis.document, opts = {}) {
  if (!el || el.querySelector?.(':scope > canvas.ui-downs')) return 0;
  const cv = doc.createElement('canvas');
  cv.className = 'ui-downs';
  const win = doc.defaultView || globalThis;
  const aspect = (win.innerWidth || 16) / (win.innerHeight || 9);
  cv.width = Math.min(1280, Math.max(640, Math.round(win.innerWidth || 1280)));
  cv.height = Math.round(cv.width / Math.max(1, Math.min(2.4, aspect)));
  const ms = paintDowns(cv, opts);
  el.insertBefore(cv, el.firstChild);
  return ms;
}
