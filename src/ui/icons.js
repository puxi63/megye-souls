// The item icons. W-21i: painted, lit raster icons — every key below has a 128 px cell in the atlas
// assets/ui/icons/icons.webp, baked offline by tools/iconbake (the weapon / item GLBs rendered with a key and a rim
// light, procedural props, painted light effects, a painterly post pass; ICON_KEYS order, row-major). The W-21b
// engraved SVG of each key stays inside the icon element as the fallback: it shows until the atlas is decoded, if it
// fails to load, and with `?icons=svg` (the QA's "before" pictures). No per-frame work: the atlas is fetched and
// decoded once (preloadIcons, called by theme.js installTheme), then one class on <html> switches every icon over.
//
// W-21b: self-made line art in one engraved style — a 48 × 48 view box, a 1.5 px bronze outline (currentColor), a faint
// tinted body (`.f`), thin hatching / engraving lines (`.h`) and a few coloured accents (flame, liquid, leaf, gem,
// crack) whose colours come from the stylesheet below (`.ic48 …`). No external art, no request.
//
//   import { itemIcon, iconKeyFor } from './icons.js';
//   el.innerHTML = itemIcon('ranger-sword');            // by item / weapon / armour id
//   el.innerHTML = itemIcon(null, 'torchBelt');         // by icon key (states: torchBelt, torchOut, brittleCracked, flaskEmpty)
// The markup of an icon: <ic-48 class="ic48 i-<key>" style="--ix: x; --iy: y"><svg class="icv i-<key>">…</svg></ic-48>
// (an unknown tag on purpose: the callers' sheets style bare `span` / `i` / `b` — e.g. the status meters' bar); size
// it with `.ic48 { width; height }` (default: the container's width, square). Blades lie on the diagonal, the tip to the
// upper right, like the souls games' weapon icons.

import { ARMOUR } from '../data/armour.js';
import { RING_IDS } from '../data/rings.js';
import { TALENT_LIST } from '../data/talents.js';

/** W-55: the armour pieces with their own page-3 icon (the Shire / Rivendell pieces: they carry a TERV `where`). */
const GEAR_ARMOUR = Object.keys(ARMOUR).filter((id) => ARMOUR[id].where);

const r2 = (v) => Math.round(v * 100) / 100;
/** An n-pointed star path (outer radius ro, inner ri) — the mace's flanges, the shield's star. */
function star(cx, cy, ro, ri, n, rot = -90) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const r = i % 2 ? ri : ro;
    d += `${i ? 'L' : 'M'}${r2(cx + r * Math.cos(a))} ${r2(cy + r * Math.sin(a))}`;
  }
  return `${d}z`;
}
/** Small circles on a ring (rivets). */
function rivets(cx, cy, r, n, s = 0.9, rot = 0) {
  let o = '';
  for (let i = 0; i < n; i++) {
    const a = ((rot + (i * 360) / n) * Math.PI) / 180;
    o += `<circle class="dot" cx="${r2(cx + r * Math.cos(a))}" cy="${r2(cy + r * Math.sin(a))}" r="${s}"/>`;
  }
  return o;
}
const blade45 = (g) => `<g transform="rotate(45 24 24)">${g}</g>`;
const grip = (x, y, w, h, n = 3) => {
  let wr = '';
  for (let i = 1; i <= n; i++) wr += `M${x} ${r2(y + (h * i) / (n + 1) + 0.6)}l${w} -1.2`;
  return `<path class="f2" d="M${x} ${y}h${w}v${h}h-${w}z"/><path class="h" d="${wr}"/>`;
};

const SWORD = blade45(
  '<path class="f" d="M24 2.5l2.7 5.2V31h-5.4V7.7z"/><path class="h" d="M24 8.6v20.6"/><path class="h hl" d="M25.7 9v21"/>'
    + '<path class="f2" d="M13.5 31h21l-1.6 2.8H15.1z"/><circle cx="12.6" cy="32.4" r="1.2"/><circle cx="35.4" cy="32.4" r="1.2"/>'
    + grip(22.4, 33.8, 3.2, 8) + '<circle class="f2" cx="24" cy="44.1" r="2.2"/>',
);
const BRITTLE_BLADE = 'M24 2.5l2.7 5.2V13l-.9 1 .9 1.1v9l-1 .8 1 .9V31h-5.4V20.6l.8-1-.8-.9V7.7z';
const BRITTLE = blade45(
  `<path class="f" d="${BRITTLE_BLADE}"/><path class="h" d="M24 8.6v4.2M24 16v7M24 26.6v2.6"/>`
    + '<path class="h" d="M21.4 17.4l2.1 1.1-1 1.5 2.2 1.3"/>'
    + '<path class="f2" d="M13.5 31h21l-1.6 2.8H15.1z"/><circle cx="12.6" cy="32.4" r="1.2"/><circle cx="35.4" cy="32.4" r="1.2"/>'
    + grip(22.4, 33.8, 3.2, 8) + '<circle class="f2" cx="24" cy="44.1" r="2.2"/>',
);
const BRITTLE_CRACKED = blade45(
  `<path class="f" d="${BRITTLE_BLADE}"/><path class="h" d="M24 8.6v4.2M24 16v7M24 26.6v2.6"/>`
    + '<path class="cr" d="M26.6 10.6l-2.1 1.9 1.4 1.4-2.5 2.2 1.3 1.6-1.6 1.2M21.4 17.4l2.1 1.1-1 1.5 2.2 1.3M21.6 26.2l2.4-1 .6 2 1.8-.9"/>'
    + '<path class="f2" d="M13.5 31h21l-1.6 2.8H15.1z"/><circle cx="12.6" cy="32.4" r="1.2"/><circle cx="35.4" cy="32.4" r="1.2"/>'
    + grip(22.4, 33.8, 3.2, 8) + '<circle class="f2" cx="24" cy="44.1" r="2.2"/>',
);
const DAGGER = blade45(
  '<path class="f" d="M24 9l2.6 4.5c.4 5.4.3 10.8-.2 16.1h-4.8c-.5-5.3-.6-10.7-.2-16.1z"/><path class="h" d="M24 13.6v14.2"/><path class="h hl" d="M25.5 14v14"/>'
    + '<path class="f2" d="M17.4 29.6h13.2l-1.2 2.4H18.6z"/>' + grip(22.6, 32, 2.8, 7, 2)
    + '<path class="f2" d="M24 39.6l2 2.1-2 2.1-2-2.1z"/>',
);
const WESTERNESSE = blade45(
  '<path class="f" d="M24 5.5c2.5 4 3.5 8.2 3.3 13.2-.1 3.5-.8 6.6-1.5 9.8h-3.6c-.7-3.2-1.4-6.3-1.5-9.8-.2-5 .8-9.2 3.3-13.2z"/>'
    + '<path class="h rune" d="M24 10.5c1 1.5-1 3 0 4.5s-1 3 0 4.5-1 3 0 4.5"/><path class="h hl" d="M26 12c.6 4 .5 9-.6 15"/>'
    + '<path class="f2" d="M16.6 28.5h14.8v2.3H16.6z"/><path d="M16.6 28.5c-1.8 0-2.4 2.6-.4 3.1M31.4 28.5c1.8 0 2.4 2.6.4 3.1"/>'
    + grip(22.6, 30.8, 2.8, 7.6, 3) + '<path class="gem" d="M24 38.3l2.3 2.6-2.3 2.6-2.3-2.6z"/>',
);
const MACE = blade45(
  `<path class="f" d="${star(24, 12.5, 9.6, 6.4, 8, -90)}"/><circle class="f2" cx="24" cy="12.5" r="3.2"/><path class="h" d="M24 6v-2.8"/>`
    + '<path class="f2" d="M22.8 21.6h2.4v18.6h-2.4z"/><path class="h" d="M22.8 24.6l2.4-1M22.8 34l2.4-1M22.8 37l2.4-1"/>'
    + '<path class="f2" d="M21.6 40.2h4.8l-.8 2.6h-3.2z"/><circle cx="24" cy="44.6" r="1.6"/>',
);
const GREATSWORD = blade45(
  '<path class="f" d="M24 1l3.6 5v24.2h-7.2V6z"/><path class="h" d="M24 6.4v21.8"/><path class="h hl" d="M26.6 7v22"/>'
    + '<path class="f2" d="M10.5 30.2h27l-2 3h-23z"/><circle cx="9.6" cy="31.7" r="1.4"/><circle cx="38.4" cy="31.7" r="1.4"/>'
    + grip(22.5, 33.2, 3, 9.4, 4) + '<circle class="f2" cx="24" cy="45" r="2.1"/>',
);
const SHIELD_ROUND = '<circle class="f" cx="24" cy="24" r="18.4"/><circle class="h" cx="24" cy="24" r="15.6"/>'
  + '<path class="h" d="M17 10.2v27.6M24 8.4v31.2M31 10.2v27.6"/>'
  + rivets(24, 24, 17, 10, 0.75, 9)
  + '<circle class="f2" cx="24" cy="24" r="5.2"/><circle class="hl" cx="22.6" cy="22.6" r="1.6"/>'
  + '<circle class="rust" cx="33" cy="15" r="1.3"/><circle class="rust" cx="14.6" cy="31.4" r="1"/>';
const SHIELD_CARDOLAN = '<path class="f" d="M24 3.6c5 2.6 10 3.5 15.2 3.5v12.4c0 10.6-6.7 17.6-15.2 22.9-8.5-5.3-15.2-12.3-15.2-22.9V7.1c5.2 0 10.2-.9 15.2-3.5z"/>'
  + '<path class="h" d="M24 7.8c4 2 8 2.9 11.6 3v9.4c0 8.5-5 14.2-11.6 18.6-6.6-4.4-11.6-10.1-11.6-18.6v-9.4c3.6-.1 7.6-1 11.6-3z"/>'
  + `<path class="f2" d="${star(24, 21, 6.4, 2.4, 8, -90)}"/>`
  + '<path class="h" d="M24 29.5v6M19 31.2l5 4.3 5-4.3"/>';
const TORCH_STICK = '<path class="f2" d="M22.7 44.6l-.9-21.2h4.4l-.9 21.2z"/><path class="h" d="M21.9 26.6h4.2M22 30h4M22.2 41.4h3.6"/>'
  + '<path class="f" d="M20.8 19.4h6.4l-.7 4.2h-5z"/><path class="h" d="M21.2 21.4l5.4 1.2M21.5 19.8l4.8 1.1"/>';
const FLAME = '<path class="fl" d="M24 2.4c3.7 4.2 6.7 8 5.7 12.3-.6 2.8-2.9 4.9-5.7 4.9s-5.1-2.1-5.7-4.9c-.6-2.8.8-4.7 2.3-6.3.2 1.8 1 2.9 2 2.9-.6-3.3.2-6.1 1.4-8.9z"/>'
  + '<path class="fl2" d="M24 10.4c1.6 2.3 2.7 4.1 2.1 6-.4 1.2-1.1 1.9-2.1 1.9s-1.7-.7-2.1-1.9c-.6-1.9.4-3.7 2.1-6z"/>';
const TORCH = `<g transform="rotate(14 24 30)">${TORCH_STICK}${FLAME}</g>`;
const TORCH_OUT = `<g transform="rotate(14 24 30)">${TORCH_STICK}<circle class="ember" cx="24" cy="18.6" r="1.3"/>`
  + '<path class="smoke" d="M24 16.4c-2.2-2 2-3.8 0-6s2-3.8 0-6M27 15c-1.2-1.2 1.2-2.4 0-3.6"/></g>';
const TORCH_BELT = '<path class="f" d="M4 12.6c10.6 4.2 29.4 4.2 40 0v4.2c-10.6 4.2-29.4 4.2-40 0z"/><path class="h" d="M4 14.7c10.6 4.2 29.4 4.2 40 0"/>'
  + '<path class="f2" d="M30.6 13.6h5v6.4h-5z"/><path class="h" d="M32 14.8h2.2v4H32"/>'
  + '<path d="M17.4 18.4c-1.6 3 .2 5.6 2.8 5.6s3.8-2.6 2.6-5.4"/>'
  + `<g transform="translate(-2.4 9.6) rotate(-62 24 30) scale(.86)">${TORCH_STICK}<g class="dim" transform="translate(24 17) scale(.5) translate(-24 -17)">${FLAME}</g></g>`;
const STAFF = '<path class="f2" d="M12.6 43.6l18.6-31.2 2 1.2-18.6 31.2z"/><path class="h" d="M19.4 33.4l2 1.2M23.6 26.4l2 1.2"/>'
  + '<path class="f" d="M32.2 12.9c-1.4-2.6-.6-5.8 1.6-7.6 1.8 1 3.4 3.6 2.6 6.4-.7 2.2-2.6 2.8-4.2 1.2z"/><path class="gem" d="M34.4 5.4l1.4 1.8-1.4 1.8-1.4-1.8z"/>';
const FLASK_BODY = '<path class="f" d="M24 13c7.5 0 12.6 5.6 12.6 13.2S31.5 41 24 41s-12.6-7.2-12.6-14.8S16.5 13 24 13z"/>'
  + '<path class="f2" d="M21 7.6h6v5.6h-6z"/><path class="cork" d="M21.7 3.6h4.6v4h-4.6z"/>'
  + '<path d="M11.8 23.6c-2.8-6.2.2-12.2 4.6-14.2M36.2 23.6c2.8-6.2-.2-12.2-4.6-14.2"/>'
  + '<path class="h stitch" d="M24 15.2c-6 0-10.4 4.6-10.4 11"/>';
const FLASK_LIQ = '<path class="lq" d="M12 28.6c3.7 1.7 8.1 2.1 12 2.1s8.3-.4 12-2.1c-.8 6.8-5.7 11.2-12 11.2s-11.2-4.4-12-11.2z"/><path class="lq2" d="M15.6 31.6c2.6.8 5.6 1 8.4 1"/>';
const LEAF = '<path class="lf" d="M24 27.4c-1.6-2.4-1.4-5 0-7.4 1.4 2.4 1.6 5 0 7.4z"/>';
const FLASK = FLASK_BODY + FLASK_LIQ + LEAF;
const FLASK_EMPTY = FLASK_BODY + '<path class="h" d="M14 30.6c3 1.2 6.6 1.6 10 1.6s7-.4 10-1.6"/>';
const ATHELAS = '<path d="M24 44.5V15.6"/>'
  + '<path class="lf" d="M24 36c-6-.3-11.2-3.4-13.2-8.2 5.5-.4 10.6 2.6 13.2 8.2zM24 36c6-.3 11.2-3.4 13.2-8.2-5.5-.4-10.6 2.6-13.2 8.2z"/>'
  + '<path class="lf" d="M24 26.6c-5-.6-9-3.6-10.2-8 4.6.1 8.6 3 10.2 8zM24 26.6c5-.6 9-3.6 10.2-8-4.6.1-8.6 3-10.2 8z"/>'
  + '<path class="lf" d="M24 17.6c-2.6-4.4-2.4-9.2 0-13.6 2.4 4.4 2.6 9.2 0 13.6z"/>'
  + '<path class="h" d="M24 36l-9.4-6.6M24 36l9.4-6.6M24 26.6l-7.8-6M24 26.6l7.8-6M24 16V6.4"/>';
const BREAD = '<path class="f" d="M7.6 30.4c-2-8.2 6.7-15.4 16.4-15.4s18.4 7.2 16.4 15.4c-.6 2.4-2.7 4-5.3 4H12.9c-2.6 0-4.7-1.6-5.3-4z"/>'
  + '<path class="h" d="M15.6 20.2l2.3 6.2M23 18.6l1.2 6.6M30.4 19.6l-.8 6.6"/><path class="hon" d="M33.4 30.6c0 3 1.6 4.4 1.6 6.4a1.6 1.6 0 0 1-3.2 0c0-2 1.6-3.4 1.6-6.4z"/>';
const FIST = '<path class="f" d="M14.6 27v-8.6a2.5 2.5 0 0 1 5 0V24m0-8.2a2.5 2.5 0 0 1 5 0V23m0-6a2.5 2.5 0 0 1 5 0v6.4m0-3.6a2.5 2.5 0 0 1 5 0v10c0 7.6-4.8 12.6-10.6 12.6S14.6 38 14.6 31.4z"/>'
  + '<path class="h" d="M14.6 31.4c3-1.8 6.4-1.6 9 .2"/>';
const SPELL = '<circle class="f" cx="24" cy="24" r="15.4"/><circle class="h" cx="24" cy="24" r="11.6"/>'
  + `<path class="f2" d="${star(24, 24, 8.6, 3.4, 4, -90)}"/>` + rivets(24, 24, 13.6, 8, 0.7, 22.5);
const EMPTY = '<path class="h" d="M24 20.6l3.4 3.4-3.4 3.4-3.4-3.4z"/>';
const GARB = '<path class="f" d="M17 7.4l-8.2 5 3.2 9.2 4.2-2v21.2h15.6V19.6l4.2 2 3.2-9.2-8.2-5c-1.6 2.6-4 3.8-7 3.8s-5.4-1.2-7-3.8z"/>'
  + '<path class="h" d="M16.2 29.4h15.6M24 11.2v18.2M20.6 14.6l-1.4 3M27.4 14.6l1.4 3"/><path class="f2" d="M22.6 28.4h2.8v2.2h-2.8z"/>';
const MAIL = GARB + '<path class="h" d="M17.6 33.4h12.8M17.6 36.6h12.8M17.6 23.6h12.8" stroke-dasharray="1.2 1.2"/>';
const CLOAK = '<path class="f" d="M24 4.6c-6 0-9.2 4.8-9.2 10.2v6.4L8.6 42.6h30.8l-6.2-21.4v-6.4c0-5.4-3.2-10.2-9.2-10.2z"/>'
  + '<path class="f2" d="M19 16.4c1-4 3-5.6 5-5.6s4 1.6 5 5.6c-1.6 1.6-3.2 2.2-5 2.2s-3.4-.6-5-2.2z"/><path class="h" d="M18.6 24l-3.4 18.4M29.4 24l3.4 18.4M24 22v20.6"/>'
  + '<circle class="gem" cx="24" cy="21.2" r="1.5"/>';
const CIRCLET = '<path class="f" d="M7.6 25.6c0-5 7.4-8.2 16.4-8.2s16.4 3.2 16.4 8.2-7.4 8.2-16.4 8.2-16.4-3.2-16.4-8.2z"/>'
  + '<path class="h" d="M11.4 25.6c0-3 5.6-5 12.6-5s12.6 2 12.6 5-5.6 5-12.6 5-12.6-2-12.6-5z"/><path class="gem" d="M24 13.2l2.4 3-2.4 3-2.4-3z"/>';
const RING = '<circle class="f" cx="24" cy="28" r="11"/><circle class="h" cx="24" cy="28" r="7.6"/><path class="gem" d="M24 11l3.6 3.8-3.6 3.6-3.6-3.6z"/>';
const BROOCH = '<circle class="f" cx="24" cy="24" r="12.6"/><circle class="h" cx="24" cy="24" r="9.6"/>' + rivets(24, 24, 11.1, 12, 0.6) + '<circle class="gem" cx="24" cy="24" r="4"/><path class="h" d="M8 34l32-20"/>';
const CHAIN = '<path class="f" d="M8 18a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0z"/><path class="f" d="M19 26a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0z" transform="rotate(-40 24 28)"/><path class="f" d="M30 18a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0z"/><path class="h" d="M6 38c6-6 30-6 36 0"/>';
const COIN = '<circle class="f" cx="24" cy="24" r="15"/><circle class="h" cx="24" cy="24" r="11.2"/>' + rivets(24, 24, 13.1, 16, 0.55) + `<path class="f2" d="${star(24, 24, 6, 2.4, 4, -90)}"/>`;
const SIGIL = `<path class="f" d="${star(24, 24, 18, 5.6, 4, -90)}"/><path class="h" d="M24 9v30M9 24h30"/><circle class="f2" cx="24" cy="24" r="2.4"/>`;
const STORY = '<path class="f" d="M7 10.6c5.6-2 10.6-1.4 17 2.4 6.4-3.8 11.4-4.4 17-2.4v27c-5.6-2-10.6-1.4-17 2.4-6.4-3.8-11.4-4.4-17-2.4z"/><path class="h" d="M24 13v27M11 16c3.6-.8 6.6-.2 9.6 1.4M11 21c3.6-.8 6.6-.2 9.6 1.4M27.4 17.4c3-1.6 6-2.2 9.6-1.4"/>';
const INGOT = '<path class="f" d="M8.6 33.6l5.6-11h19.6l5.6 11z"/><path class="f2" d="M14.2 22.6l3-4.8h13.6l3 4.8z"/><path class="h" d="M17 29h14"/>';
const SHARD = '<path class="f" d="M14 41.6l4.6-23.4 8.4-12.6 6.6 9.8-3.2 15.4z"/><path class="h hl" d="M27 5.6l-2.6 18.6-6.4 12"/><path class="h" d="M33.6 15.4l-9.2 8.8"/>';
const WHETSTONE = '<path class="f" d="M8.6 30.6l23-16.6c2.6-1.8 6.6-.4 7.6 2.2.8 2.2 0 4.4-2 5.8l-23 16.6c-2.6 1.8-6 1-7.2-1.6-.9-2.2-.4-4.6 1.6-6.4z"/><path class="h" d="M12.4 32.4l22.4-16.2M14.6 36.4l21.4-15.4"/>';
const TINDERBOX = '<path class="f" d="M9 22.6h30v16H9z"/><path class="f2" d="M9 18.4h30v4.2H9z"/><path class="h" d="M13 30.6h22"/>'
  + '<path class="fl" d="M24 7.4l1.2 4.4 4.2-1.8-2.6 3.8 4.2 1.4h-12l4.2-1.4-2.6-3.8 4.2 1.8z"/>';
const TOW = '<path class="f" d="M10 30c4-8 24-8 28 0-2 6-26 6-28 0z"/><path class="h" d="M12 28c4-4 20-4 24 0M14 31c3 2 17 2 20 0M18 25c-2-6 2-10 6-12M30 25c2-6-2-10-6-12"/>';
const ROPE = '<circle class="f" cx="24" cy="25" r="15"/><circle class="h" cx="24" cy="25" r="11"/><circle class="h" cx="24" cy="25" r="7"/><circle class="f2" cx="24" cy="25" r="3"/><path d="M36 34c3 3 4 7 3 10"/>';
const HERBS = '<path d="M24 42V20M24 42l-8-18M24 42l8-18"/><path class="lf" d="M16 24c-3-3-3-7 0-10 3 3 3 7 0 10zM32 24c-3-3-3-7 0-10 3 3 3 7 0 10zM24 20c-3-3-3-8 0-12 3 4 3 9 0 12z"/><path class="f2" d="M19 34h10v3H19z"/>';

// W-17d: the spells (TERV 5.6) — Elbereth's call: the seven-pointed star of the Star-kindler over a rising wave; the
// staff light: a white burst with rays; the fire from the staff: a flame jet; Bombadil Toma's song: the long feather
// of his hat (FR I/6–7) over three sound arcs
const SPELL_ELBERETH = `<path class="f2" d="${star(24, 19, 12.5, 4.4, 7, -90)}"/><circle class="gem" cx="24" cy="19" r="2.6"/>`
  + '<path class="h" d="M8 40c5.4-4 10.8-4 16 0s10.6 4 16 0M11 34.6c4.4-3 8.8-3 13 0s8.6 3 13 0"/>' + rivets(24, 19, 16.4, 7, 0.6, -90);
const SPELL_LIGHT = '<circle class="f" cx="24" cy="24" r="8.6"/><circle class="gem" cx="24" cy="24" r="4.4"/>'
  + `<path class="h" d="${Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const r0 = i % 2 ? 11 : 10.4;
    const r1 = i % 2 ? 16.6 : 20.6;
    return `M${r2(24 + r0 * Math.cos(a))} ${r2(24 + r0 * Math.sin(a))}L${r2(24 + r1 * Math.cos(a))} ${r2(24 + r1 * Math.sin(a))}`;
  }).join('')}"/>`;
const SPELL_FIRE = '<path class="f2" d="M6.6 41.4l7.4-7.4 2.2 2.2-7.4 7.4z"/>'
  + '<path class="fl" d="M14.6 33.4c3.6-6.6 9.2-10.2 16.8-12.4-2.4 2.4-2.8 4.6-1.4 6.4 3-3.2 7.4-4.4 12.4-3.8-3.8 2.2-5.6 5-5.6 8.6-3.2-1.8-6.2-1.6-9 .6 1-2.4.6-4.2-1.4-5.4-4 1.2-7.6 3.4-11.8 6z"/>'
  + '<path class="fl2" d="M20.6 31c3-2.8 6.4-4.6 10.2-5.4-1.2 1.6-1.2 3-.2 4.2-3.6-.4-6.8.2-10 1.2z"/>';
const SPELL_SONG = '<path class="f" d="M30.4 6.4c-6.8 5.2-11.2 13.4-12.6 24.4l2.2.6c2-10 6.4-17.6 12.6-23.4z"/>'
  + '<path class="gem" d="M30.4 6.4c3.6 3.6 3.4 9.4-1.6 15.2-2.8 3.2-5.6 5.6-8.8 8.8 1.6-9.6 5-17.4 10.4-24z"/><path class="h" d="M19 30.6l11.2-24"/>'
  + '<path d="M10 38c2.6-2.4 2.6-5.6 0-8M14.6 41.6c4.4-4.4 4.4-11.6 0-16M37.4 38c-2.6-2.4-2.6-5.6 0-8"/>';

// W-21c (K-33, K-39, K-40): the lightning from the staff (a forked bolt leaving the staff head); the status marks
// (cold: a frost star; sleep: a closed eye under a crescent; grabbed: a bony hand closing; the light shield: Elbereth's
// star in a ring of light; the blinding light: rays round a small disc; the raised torch: the torch over an up-stroke);
// the weapon skills (stance: a blade over a catching arc; side step: a dagger with a side arrow; shield breaker: a mace
// head over a cracked rim; knee strike: a blade cleaving down to a bar; flame sweep: a flame arc; parry: a shield with a
// glint; bash: a shield with push strokes; spells: the staff with a star); the two-handed grip (two grip rings)
const SPELL_LIGHTNING = '<path class="f2" d="M6.6 41.4l7.4-7.4 2.2 2.2-7.4 7.4z"/>'
  + '<path class="bolt" d="M15.6 32.4l9.6-11.2-1.6 6.4 9.8-12.4-2 6.8 9.4-10.8"/>'
  + '<path class="bolt2" d="M23.6 27.6l4.6 3.4M30.8 21.4l5.4 1.8M27 18.6l-1.8-5.4"/><circle class="gem" cx="15.4" cy="32.6" r="1.8"/>';
const ST_COLD = '<path class="frost" d="M24 6v36M8.4 15l31.2 18M8.4 33l31.2-18"/>'
  + '<path class="frost" d="M19.6 8.8L24 13l4.4-4.2M19.6 39.2L24 35l4.4 4.2M8.2 20.4l5.8 1.4-1.6-5.8M39.8 27.6l-5.8-1.4 1.6 5.8M12.4 32.6l1.6-5.8-5.8 1.4M35.6 15.4l-1.6 5.8 5.8-1.4"/>';
const ST_SLEEP = '<path class="f" d="M30.4 7.4a14 14 0 1 0 10.2 22.4A12 12 0 0 1 30.4 7.4z"/>'
  + '<path d="M9.6 30.4c3.6 3.2 8.4 3.2 12 0"/><path class="h" d="M11.4 33.6l-1.4 2.2M15.6 34.6V37M19.8 33.6l1.4 2.2"/>';
const ST_GRAB = '<path class="f" d="M14 40c-3-6-3-12 0-17l2.6-9.6c.4-1.6 2.8-1.2 2.6.6l-1 8 2.2-11.4c.4-1.8 3-1.6 2.8.4l-.8 10.6 2.6-11c.4-1.8 3-1.4 2.8.4L26.6 22l2.6-8.4c.6-1.8 3-1 2.6.8l-2 9.4c3.6-2.6 6.8-3.6 8.4-2.4-3.6 3.6-6 8-7.2 13.2-.8 3.4-4 5.4-7.6 5.4z"/>'
  + '<path class="frost" d="M38 34l4 4M40 30l4 1M36 38l1 4"/>';
const ST_WARD = '<circle class="ward" cx="24" cy="24" r="18.6"/><circle class="h" cx="24" cy="24" r="15"/>'
  + `<path class="f2" d="${star(24, 24, 10.4, 3.8, 7, -90)}"/><circle class="gem" cx="24" cy="24" r="2.2"/>`;
const ST_LIGHT = '<circle class="f2" cx="24" cy="24" r="6.2"/><circle class="gem" cx="24" cy="24" r="3"/>'
  + `<path class="h" d="${Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return `M${r2(24 + 9.4 * Math.cos(a))} ${r2(24 + 9.4 * Math.sin(a))}L${r2(24 + 17.6 * Math.cos(a))} ${r2(24 + 17.6 * Math.sin(a))}`;
  }).join('')}"/>`;
const ST_TORCH_UP = `<g transform="translate(-4 2) scale(.9)">${TORCH_STICK}${FLAME}</g><path d="M38 40V12M33 17l5-5 5 5"/>`;
const SK_STANCE = blade45('<path class="f" d="M24 4l2.4 4.6V30h-4.8V8.6z"/><path class="f2" d="M15 30h18l-1.4 2.6H16.4z"/>' + grip(22.6, 32.6, 2.8, 7, 2))
  + '<path class="arc" d="M6 30c2-10 9-17 18-19"/><path class="arc" d="M5.4 22.4l.6 7.6 6.6-3.6"/>';
const SK_SIDESTEP = `<g transform="translate(6 2) scale(.82)">${DAGGER}</g><path class="arc" d="M4 30h14M8 25.6L3.6 30 8 34.4"/>`;
const SK_SHIELDBREAK = '<path class="f" d="M8 34c5-3 27-3 32 0l-2.4 8.6H10.4z"/><path class="cr" d="M24 31.6l-1.6 4 2.6 2-1.6 4.4"/>'
  + `<path class="f" d="${star(24, 13, 8.6, 5.8, 8, -90)}"/><circle class="f2" cx="24" cy="13" r="2.8"/><path class="arc" d="M18 25.4l6 4 6-4"/>`;
const SK_KNEE = '<path class="f" d="M22.4 3h3.2v24.6h-3.2z"/><path class="f2" d="M16.4 27.6h15.2l-1.2 2.4H17.6z"/>' + grip(22.6, 30, 2.8, 6, 2)
  + '<path class="arc" d="M8 40h32M14 44l-4-4 4-4M34 44l4-4-4-4"/>';
const SK_SWEEP = '<path class="fl" d="M6 32c4-12 14-20 26-21-6 3-9 7-9 11 5-5 12-7 19-6-6 2-11 6-12 12-4-3-9-3-13 0 1-3 0-5-2-6-4 2-7 5-9 10z"/>'
  + '<path class="fl2" d="M14 30c3-5 8-9 14-11-2 2-2 4-1 6-5-1-9 1-13 5z"/>';
const SK_PARRY = `<g transform="translate(-3 3) scale(.8)">${SHIELD_ROUND}</g>`
  + '<path class="spark" d="M38 6l1.4 5 5-1.4-3.6 3.8 3.6 3.8-5-1.4-1.4 5-1.4-5-5 1.4 3.6-3.8-3.6-3.8 5 1.4z"/>';
const SK_BASH = `<g transform="translate(8 4) scale(.8)">${SHIELD_ROUND}</g><path class="arc" d="M3 16h8M2 24h9M3 32h8"/>`;
const SK_SPELLS = `<g transform="translate(-4 2)">${STAFF}</g><path class="f2" d="${star(36, 30, 7.4, 2.8, 7, -90)}"/>`;
// W-25 (moved here from fear-hud.js by W-21i): a hooded head with an empty face
const FEAR_HOOD = 'M24 5c-8.6 0-14 7.4-14 16.4 0 6.2-2.2 11.4-5.4 16.6C10 41.4 16.6 43 24 43s14-1.6 19.4-5c-3.2-5.2-5.4-10.4-5.4-16.6C38 12.4 32.6 5 24 5z';
const ST_FEAR = `<path class="f2" d="${FEAR_HOOD}"/><path d="${FEAR_HOOD}"/>`
  + '<path class="void" d="M24 13.4c-4.6 0-7.4 4.4-7.4 9.6 0 4.6 2.6 8.8 7.4 10.4 4.8-1.6 7.4-5.8 7.4-10.4 0-5.2-2.8-9.6-7.4-9.6z"/>';
const TWO_HAND = '<path class="f2" d="M21.6 3h4.8v42h-4.8z"/><path class="grip2" d="M16.4 16.6h15.2v5.6H16.4zM16.4 27.2h15.2v5.6H16.4z"/>'
  + '<path class="h" d="M16.4 19.4h15.2M16.4 30h15.2"/>';

const SRC = Object.freeze({
  sword: SWORD, brittle: BRITTLE, brittleCracked: BRITTLE_CRACKED, dagger: DAGGER, westernesse: WESTERNESSE, mace: MACE,
  greatsword: GREATSWORD, shieldRound: SHIELD_ROUND, shieldCardolan: SHIELD_CARDOLAN, shield: SHIELD_ROUND,
  torch: TORCH, torchOut: TORCH_OUT, torchBelt: TORCH_BELT, staff: STAFF, flask: FLASK, flaskEmpty: FLASK_EMPTY,
  athelas: ATHELAS, bread: BREAD, fist: FIST, spell: SPELL, empty: EMPTY, garb: GARB, mail: MAIL, cloak: CLOAK,
  circlet: CIRCLET, ring: RING, brooch: BROOCH, chain: CHAIN, coin: COIN, sigil: SIGIL, story: STORY, ingot: INGOT,
  shard: SHARD, whetstone: WHETSTONE, tinderbox: TINDERBOX, tow: TOW, rope: ROPE, herbs: HERBS,
  spellElbereth: SPELL_ELBERETH, spellLight: SPELL_LIGHT, spellFire: SPELL_FIRE, spellSong: SPELL_SONG, // W-17d
  // W-21c
  spellLightning: SPELL_LIGHTNING, stCold: ST_COLD, stSleep: ST_SLEEP, stGrab: ST_GRAB, stWard: ST_WARD, stLight: ST_LIGHT,
  stTorch: ST_TORCH_UP, skStance: SK_STANCE, skSideStep: SK_SIDESTEP, skShieldBreaker: SK_SHIELDBREAK, skKneeStrike: SK_KNEE,
  skFlameSweep: SK_SWEEP, skParry: SK_PARRY, skBash: SK_BASH, skSpells: SK_SPELLS, twoHand: TWO_HAND,
  stFear: ST_FEAR, // W-25 / W-21i
});

// ------------------------------------------------------------------------------------------------- W-34e: page 2
// The second atlas page (assets/ui/icons/icons-p2.webp, baked by tools/iconbake `--page 2`): the invocations' own icons
// (W-34b borrowed the staff spells'), the W-34a arts / throwables / the ambush, and the 112 "Hét csillag" talents
// (`tal-<id>`, framed by kind: small / notable / keystone / capstone / bridge). A separate page so the W-21i atlas (the
// HUD's items) stays as it was; it is fetched and decoded beside it (one more request, no per-frame work). The fallback
// is a small engraved mark (the kind's frame for a talent).
const ROCK = '<path class="f2" d="M14 31c-2-6 2-13 9-15 7-1 13 3 13 10 0 6-5 10-12 10-5 0-9-2-10-5z"/><path class="h" d="M19 22c3-2 7-3 10-1"/>';
const HOOD_KNIFE = `<g transform="translate(-6 0) scale(.85)">${ST_FEAR}</g><g transform="translate(14 8) scale(.7)">${DAGGER}</g>`;
const FAN = `<g transform="rotate(-18 24 30) translate(-6 2) scale(.8)">${DAGGER}</g><g transform="rotate(18 24 30) translate(6 2) scale(.8)">${DAGGER}</g>`;
const EXTRA_SRC = Object.freeze({
  invElbereth: SPELL_ELBERETH, invAthelas: ATHELAS, invTorchFire: SPELL_FIRE, invElvenLight: SPELL_LIGHT, skInvocations: SK_SPELLS,
  artRangerThrust: SK_STANCE, artKnifeFan: FAN, artPackSweep: SK_SWEEP, artStaffSweep: SK_SPELLS, artKeepAway: SK_SIDESTEP,
  thrKnife: DAGGER, thrStone: ROCK, stlAmbush: HOOD_KNIFE,
  // W-34g: the invocations II, the three finishers (W-34f) and the HUD's "empowered" badge (a gold spark)
  invElendilCry: `<g transform="translate(4 0) scale(.85)">${SWORD}</g><path class="h" d="M6 12l6 4M4 22h7M6 32l6-4"/>`,
  invGilthoniel: SPELL_SONG, invBladeWard: `${SWORD}<path class="h" d="M14 34l18-18"/>`, invWatchFire: FLAME,
  finRangerRiposte: `${SWORD}<path class="f2" d="${star(36, 12, 8, 3, 4)}"/>`, finKneel: `${GREATSWORD}<path class="h" d="M10 40h28"/>`,
  finThrowFinish: `<g transform="rotate(40 24 24)">${DAGGER}</g><path class="h" d="M6 24h8"/>`,
  empBadge: `<path class="f2" d="${star(24, 24, 20, 6, 4)}"/>`,
  // W-34h: the stealth arts, the smoking tow, the herb recipes, the simple dishes, the gathered herbs, the cook-fire
  stlShadowMeld: `<g transform="translate(-2 0)">${ST_FEAR}</g><path class="h" d="M6 40h36M10 35h28"/>`,
  stlSilentStep: '<path class="f2" d="M14 34c0-4 3-7 6-7s4 3 3 6l-2 6c-1 3-7 2-7-5zM28 24c0-4 3-7 6-7s4 3 3 6l-2 6c-1 3-7 2-7-5z"/><path class="h" d="M6 12l8 8M10 8l6 6"/>',
  stlTrack: '<path class="f2" d="M10 38c0-3 2-5 4-5s3 2 2 4l-1 4c-1 2-5 1-5-3zM22 28c0-3 2-5 4-5s3 2 2 4l-1 4c-1 2-5 1-5-3zM32 16c0-3 2-5 4-5s3 2 2 4l-1 4c-1 2-5 1-5-3z"/><circle class="h" cx="36" cy="36" r="6"/><path class="h" d="M40 40l5 5"/>',
  thrSmoke: `${TOW}<path class="smoke" d="M20 18c-3-3 3-5 0-8s3-5 0-8M28 18c-2-2 2-4 0-6"/>`,
  herbPoultice: `<g transform="translate(-6 0) scale(.85)">${ATHELAS}</g><path class="f" d="M24 30h18v10H24z"/>`,
  herbBitterDraught: `${FLASK_BODY}<path class="lq" d="M12 28.6c3.7 1.7 8.1 2.1 12 2.1s8.3-.4 12-2.1c-.8 6.8-5.7 11.2-12 11.2s-11.2-4.4-12-11.2z"/>`,
  herbTowArrow: `<path d="M8 40L38 10"/><path class="f2" d="M34 8l8-2-2 8z"/><g transform="translate(-8 14) scale(.6)">${FLAME}</g>`,
  herbMaskSalve: '<path class="f" d="M12 22h24v16c0 3-3 5-6 5H18c-3 0-6-2-6-5z"/><path class="f2" d="M10 16h28v6H10z"/><path class="h" d="M18 30h12"/>',
  thyme: '<path d="M24 44V12M24 20l-7-5M24 26l7-5M24 32l-7-5M24 38l7-5"/><path class="lf" d="M17 15a2 2 0 1 0 .1 0zM31 21a2 2 0 1 0 .1 0zM17 27a2 2 0 1 0 .1 0zM31 33a2 2 0 1 0 .1 0z"/>',
  bitterHerb: HERBS,
  mushroom: '<path class="f2" d="M8 26c0-9 7-15 16-15s16 6 16 15z"/><path class="f" d="M20 26h8v14h-8z"/>',
  pipeWeed: '<path class="lf" d="M24 42c-10-6-14-18-8-30 8 6 12 18 8 30z"/><path d="M24 42c0-10-2-20-8-30"/>',
  mushroomStew: '<path class="f" d="M8 26h32c0 9-7 15-16 15S8 35 8 26z"/><path class="smoke" d="M18 20c-2-2 2-4 0-6M26 20c-2-2 2-4 0-6"/>',
  honeyCake: BREAD,
  tarTorch: TORCH,
  skCooking: `${FLAME}<path class="f" d="M10 30h28c0 7-6 12-14 12S10 37 10 30z"/>`,
});
/** A talent's fallback mark: the kind's frame (TERV-2b 2.3: round small / notable, hexagonal keystone, star capstone). */
function talentMark(kind) {
  if (kind === 'keystone') return '<path class="f" d="M24 3l18 10.5v21L24 45 6 34.5v-21z"/><path class="h" d="M16 30h16M24 18v12M18 22h12"/>';
  if (kind === 'capstone') return `<path class="f" d="${star(24, 24, 21, 11, 8, -90)}"/><circle class="f2" cx="24" cy="24" r="5"/>`;
  if (kind === 'bridge') return '<circle class="f" cx="24" cy="24" r="17"/><path class="h" d="M12 24h24M24 12v24"/>';
  return `<circle class="${kind === 'notable' ? 'f2' : 'f'}" cx="24" cy="24" r="${kind === 'notable' ? 19 : 16}"/><circle class="h" cx="24" cy="24" r="8"/>`;
}
/** The icon key of a talent node. */
export const talentIconKey = (id) => `tal-${id}`;
const SRC2 = Object.freeze({
  ...EXTRA_SRC,
  ...Object.fromEntries(TALENT_LIST.map((n) => [talentIconKey(n.id), talentMark(n.kind)])),
});
/** Page 2's order (tools/iconbake bakes it with `--page 2`). */
export const ICON_KEYS2 = Object.freeze(Object.keys(SRC2));
export const ICON_ATLAS2 = Object.freeze({
  url: new URL('../../assets/ui/icons/icons-p2.webp', import.meta.url).href,
  cols: Math.ceil(Math.sqrt(ICON_KEYS2.length)),
  rows: Math.ceil(ICON_KEYS2.length / Math.ceil(Math.sqrt(ICON_KEYS2.length))),
});
/** Page 2's icons as ready HTML (the same markup as ICONS48 + the `icp2` class). */
export const ICONS_P2 = Object.freeze(
  Object.fromEntries(ICON_KEYS2.map((k, i) => [k, `<ic-48 class="ic48 icp2 i-${k}" style="--ix:${i % ICON_ATLAS2.cols};--iy:${Math.floor(i / ICON_ATLAS2.cols)}" aria-hidden="true"><svg class="icv i-${k}" viewBox="0 0 48 48">${SRC2[k]}</svg></ic-48>`])),
);
// ------------------------------------------------------------------------------------------------- W-55: page 3
// The third atlas page (assets/ui/icons/icons-p3.webp, `tools/iconbake --page 3`, recipes-gear.js): the rings and the
// armour pieces of the Shire and Rivendell (`g-<id>`) and the set badge. Its own page so pages 1–2 stay byte-equal; the
// fallback is the matching engraved page-1 mark (ring, garb, mail, cloak, circlet).
const GEAR_MARK = Object.freeze({ body: GARB, head: CIRCLET, cloak: CLOAK });
const SRC3 = Object.freeze({
  ...Object.fromEntries(RING_IDS.map((id) => [`g-${id}`, RING])),
  ...Object.fromEntries(GEAR_ARMOUR.map((id) => [`g-${id}`, id === 'dwarf-mail' ? MAIL : GEAR_MARK[ARMOUR[id].slot]])),
  setBadge: `<path class="f" d="M24 4l16 6v12c0 10-7 17-16 22C15 39 8 32 8 22V10z"/><path class="h" d="M16 22h16M24 14v16"/>`,
});
/** Page 3's order (tools/iconbake bakes it with `--page 3`). */
export const ICON_KEYS3 = Object.freeze(Object.keys(SRC3));
export const ICON_ATLAS3 = Object.freeze({
  url: new URL('../../assets/ui/icons/icons-p3.webp', import.meta.url).href,
  cols: Math.ceil(Math.sqrt(ICON_KEYS3.length)),
  rows: Math.ceil(ICON_KEYS3.length / Math.ceil(Math.sqrt(ICON_KEYS3.length))),
});
/** Page 3's icons as ready HTML (the `icp3` class). */
export const ICONS_P3 = Object.freeze(
  Object.fromEntries(ICON_KEYS3.map((k, i) => [k, `<ic-48 class="ic48 icp3 i-${k}" style="--ix:${i % ICON_ATLAS3.cols};--iy:${Math.floor(i / ICON_ATLAS3.cols)}" aria-hidden="true"><svg class="icv i-${k}" viewBox="0 0 48 48">${SRC3[k]}</svg></ic-48>`])),
);

// ------------------------------------------------------------------------------------------------- W-17e: page 4
// The bow's icons — ENGRAVED SVG ONLY (class icp4: no atlas cell; the raster rules skip them, so the line art shows on
// every page). A painted bake can follow (tools/iconbake) without touching pages 1–3.
const ARROW_D = (x, y, l, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0 0h${l}"/><path class="f2" d="M${l} 0l-5-2.6v5.2z"/><path class="h" d="M1 0l-3-2.5M1 0l-3 2.5M4 0l-3-2.5M4 0l-3 2.5"/></g>`;
const SRC4 = Object.freeze({
  bow: '<path class="f" d="M16 5c13 6 17 13 17 19s-4 13-17 19"/><path d="M16 5c13 6 17 13 17 19s-4 13-17 19"/><path class="h" d="M16 5v38"/><path class="grip2" d="M31 20h4v8h-4z"/><path class="hl" d="M19 8c8 5 11 10 11 14"/>',
  arrows: `${ARROW_D(8, 34, 30, -38)}${ARROW_D(10, 40, 30, -38)}${ARROW_D(14, 42, 28, -38)}`,
  fireArrow: `${ARROW_D(8, 38, 28, -38)}<path class="fl" d="M34 10c3 2 4 5 2 8-1 2-4 2-5 0-1-3 1-5 3-8z"/><path class="fl2" d="M34 13c1 1 1 3 0 4"/>`,
  pinShot: `${ARROW_D(24, 6, 26, 90)}<path d="M8 38h32"/><path class="h" d="M12 42h24M18 34l-3 4M30 34l3 4"/><path class="dot" d="M22 36h4v2h-4z"/>`,
  // W-74: the double shot — two arrows side by side in flight, the speed lines behind
  doubleShot: `${ARROW_D(8, 18, 32, -12)}${ARROW_D(8, 32, 32, -12)}<path class="h" d="M4 26h6M4 40h6M6 12h4"/>`,
});
export const ICONS_P4 = Object.freeze(Object.fromEntries(Object.entries(SRC4).map(([k, g]) => [k, `<ic-48 class="ic48 icp4 i-${k}" aria-hidden="true"><svg class="icv i-${k}" viewBox="0 0 48 48">${g}</svg></ic-48>`])));

/** Any icon (page 1, 2, 3 or the W-17e SVG page 4) by key; the empty mark when unknown. */
export const iconHtml = (k) => ICONS48[k] || ICONS_P2[k] || ICONS_P3[k] || ICONS_P4[k] || ICONS48.empty;
/** W-34e: the icon key of an invocation — its own painted icon (page 2), else the borrowed one of `borrowed`. */
export const invIconKey = (id, borrowed = null) => (ICONS_P2[id] ? id : borrowed?.[id] || 'spell');

/** W-21c (K-40): the icon of a weapon skill (combat/weapons.js abilityOf key, or the shield's 'parry' / 'bash'). */
export const SKILL_ICON = Object.freeze({
  stance: 'skStance', sideStep: 'skSideStep', shieldBreaker: 'skShieldBreaker', kneeStrike: 'skKneeStrike', flameSweep: 'skFlameSweep',
  parry: 'skParry', bash: 'skBash', spells: 'skSpells',
  // W-34a arts (W-34e: their painted icons on page 2)
  artPinShot: 'pinShot', // W-17e (page 4)
  artDoubleShot: 'doubleShot', // W-74 (page 4)
  artRangerThrust: 'artRangerThrust', artKnifeFan: 'artKnifeFan', artPackSweep: 'artPackSweep', artStaffSweep: 'artStaffSweep', artKeepAway: 'artKeepAway',
  // W-34h: the shield's arts on the levels page (their W-21i icons), the stealth arts (page 2)
  artParry: 'skParry', artShieldBash: 'skBash', stlShadowMeld: 'stlShadowMeld', stlSilentStep: 'stlSilentStep', stlTrack: 'stlTrack',
});

/** W-21i: the atlas order (tools/iconbake bakes the cells in this order; aliases share a cell). */
const ALIAS = Object.freeze({ shield: 'shieldRound' });
export const ICON_KEYS = Object.freeze(Object.keys(SRC).filter((k) => !ALIAS[k]));
/** The atlas grid (the same formula as tools/iconbake/page.js; its icons.json records it, `--check` compares). */
export const ICON_ATLAS = Object.freeze({
  url: new URL('../../assets/ui/icons/icons.webp', import.meta.url).href,
  cols: Math.ceil(Math.sqrt(ICON_KEYS.length)),
  rows: Math.ceil(ICON_KEYS.length / Math.ceil(Math.sqrt(ICON_KEYS.length))),
});
const cellOf = (k) => {
  const i = ICON_KEYS.indexOf(ALIAS[k] || k);
  return [i % ICON_ATLAS.cols, Math.floor(i / ICON_ATLAS.cols)];
};

/** Every icon as a ready HTML string (built once): the atlas cell, the engraved SVG inside as the fallback. */
export const ICONS48 = Object.freeze(
  Object.fromEntries(Object.entries(SRC).map(([k, g]) => {
    const [x, y] = cellOf(k);
    return [k, `<ic-48 class="ic48 i-${k}" style="--ix:${x};--iy:${y}" aria-hidden="true"><svg class="icv i-${k}" viewBox="0 0 48 48">${g}</svg></ic-48>`];
  })),
);

/** The class on <html> that switches the icons to the atlas (set once it is decoded). */
export const ICON_RASTER_CLASS = 'ic-raster';
/** W-34e: the class on <html> once page 2 is decoded. */
export const ICON_RASTER2_CLASS = 'ic-raster2';
/** W-55: the class on <html> once page 3 is decoded. */
export const ICON_RASTER3_CLASS = 'ic-raster3';
const preloaded = new WeakSet();
/**
 * Fetches and decodes the atlas once per document, then switches every icon to it (one class on <html>). `?icons=svg`
 * keeps the engraved SVG (the QA's before / after pictures). Returns the decode promise (resolves true / false).
 */
export function preloadIcons(doc = globalThis.document) {
  if (!doc?.documentElement || preloaded.has(doc)) return Promise.resolve(doc?.documentElement?.classList.contains(ICON_RASTER_CLASS) ?? false);
  preloaded.add(doc);
  const view = doc.defaultView || globalThis;
  if (new URLSearchParams(view.location?.search || '').get('icons') === 'svg' || typeof view.Image !== 'function') return Promise.resolve(false);
  // W-34e: page 2 beside it (its own class; a failure keeps only page 2's engraved marks)
  const img2 = new view.Image();
  img2.src = ICON_ATLAS2.url;
  (img2.decode ? img2.decode() : new Promise((res, rej) => { img2.onload = res; img2.onerror = rej; }))
    .then(() => {
      doc.documentElement.classList.add(ICON_RASTER2_CLASS);
      view.__iconAtlas2 = img2;
    })
    .catch((e) => console.warn('icon atlas page 2: kept the SVG marks', e?.message || e));
  // W-55: page 3 (the rings and the armour) the same way
  const img3 = new view.Image();
  img3.src = ICON_ATLAS3.url;
  (img3.decode ? img3.decode() : new Promise((res, rej) => { img3.onload = res; img3.onerror = rej; }))
    .then(() => {
      doc.documentElement.classList.add(ICON_RASTER3_CLASS);
      view.__iconAtlas3 = img3;
    })
    .catch((e) => console.warn('icon atlas page 3: kept the SVG marks', e?.message || e));
  const img = new view.Image();
  img.src = ICON_ATLAS.url;
  const p = (img.decode ? img.decode() : new Promise((res, rej) => { img.onload = res; img.onerror = rej; }))
    .then(() => {
      doc.documentElement.classList.add(ICON_RASTER_CLASS);
      view.__iconAtlas = img; // keeps the decoded image alive (the CSS background reuses it)
      return true;
    })
    .catch((e) => {
      console.warn('icon atlas: kept the SVG icons', e?.message || e);
      return false;
    });
  return p;
}

/** The icon key of an item / weapon / armour id (unknown ids: by weapon class, else the empty mark). */
const BY_ID = Object.freeze({
  'ranger-sword': 'sword', 'rusty-ancient-sword': 'sword', 'brittle-ancient-sword': 'brittle', 'hunting-knife': 'dagger',
  'kitchen-knife': 'dagger', 'rusty-barrow-dagger': 'dagger', 'westernesse-dagger': 'westernesse', 'westernesse-dagger-2': 'westernesse',
  'bronze-mace': 'mace', 'ancient-greatsword': 'greatsword', 'round-shield': 'shieldRound', 'cardolan-shield': 'shieldCardolan',
  torch: 'torch', flask: 'flask', athelas: 'athelas', honeyBread: 'bread', tow: 'tow', tinderbox: 'tinderbox', whetstone: 'whetstone',
  rope: 'rope', athelasRoot: 'athelas', herbBundle: 'herbs', smithIron: 'ingot', ancientWork: 'ingot', westernShard: 'shard',
  dwarfSteel: 'ingot', goldRing: 'ring', goldChain: 'chain', silverBrooch: 'brooch', silverRing: 'ring', wornCirclet: 'circlet',
  'ranger-garb': 'garb', 'leather-jerkin': 'garb', 'hobbit-garb': 'garb', 'white-shroud': 'garb', 'cardolan-mail': 'mail', 'grey-hooded-cloak': 'cloak',
  'bronze-circlet': 'circlet', 'gold-circlet': 'circlet',
  'wanderer-staff': 'staff', // W-17d
  // W-59 (stand-ins from the existing atlas until their own paint)
  orcIron: 'ingot', bestBeer: 'flask', miruvor: 'flask', 'elven-short-bow': 'bow', riderHilt: 'brittle', ferryLantern: 'torch', 'old-elven-dagger': 'dagger', 'troll-hoard-blade': 'sword',
  'hunting-bow': 'bow', arrows: 'arrows', fireArrows: 'fireArrow', // W-17e (page 4: engraved SVG)
});
const BY_CLASS = Object.freeze({ sword: 'sword', dagger: 'dagger', mace: 'mace', greatsword: 'greatsword', shield: 'shieldRound', torch: 'torch', staff: 'staff', bow: 'bow' });

export function iconKeyFor(id, cls = null) {
  return BY_ID[id] || (ICONS_P3[`g-${id}`] ? `g-${id}` : null) || BY_CLASS[cls] || 'empty'; // (W-55: page 3's gear)
}

/** The SVG of an item id, or of an explicit icon key (states). */
export function itemIcon(id, key = null) {
  return iconHtml(key || iconKeyFor(id));
}

/** The icon CSS (installed by theme.js): the atlas cell (W-21i), the engraved fallback's look and accent colours. */
export const ICON_CSS = `
.ic48 { display: block; position: relative; width: 100%; aspect-ratio: 1; flex: none; overflow: visible; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.ic48 > .icv { display: block; width: 100%; height: 100%; overflow: visible; }
html.${ICON_RASTER_CLASS} .ic48:not(.icp2):not(.icp3):not(.icp4) { background: url('${ICON_ATLAS.url}') calc(var(--ix) * 100% / ${ICON_ATLAS.cols - 1}) calc(var(--iy) * 100% / ${ICON_ATLAS.rows - 1}) / ${ICON_ATLAS.cols * 100}% ${ICON_ATLAS.rows * 100}% no-repeat; }
html.${ICON_RASTER_CLASS} .ic48:not(.icp2):not(.icp3):not(.icp4) > .icv { visibility: hidden; }
html.${ICON_RASTER2_CLASS} .ic48.icp2 { background: url('${ICON_ATLAS2.url}') calc(var(--ix) * 100% / ${ICON_ATLAS2.cols - 1}) calc(var(--iy) * 100% / ${ICON_ATLAS2.rows - 1}) / ${ICON_ATLAS2.cols * 100}% ${ICON_ATLAS2.rows * 100}% no-repeat; }
html.${ICON_RASTER2_CLASS} .ic48.icp2 > .icv { visibility: hidden; }
html.${ICON_RASTER3_CLASS} .ic48.icp3 { background: url('${ICON_ATLAS3.url}') calc(var(--ix) * 100% / ${ICON_ATLAS3.cols - 1}) calc(var(--iy) * 100% / ${ICON_ATLAS3.rows - 1}) / ${ICON_ATLAS3.cols * 100}% ${ICON_ATLAS3.rows * 100}% no-repeat; }
html.${ICON_RASTER3_CLASS} .ic48.icp3 > .icv { visibility: hidden; }
.ic48 .f { fill: currentColor; fill-opacity: .14; }
.ic48 .f2 { fill: currentColor; fill-opacity: .3; }
.ic48 .h { stroke-width: .8; opacity: .55; }
.ic48 .hl { stroke: #fff6dc; opacity: .35; stroke-width: .7; }
.ic48 circle.hl { fill: #fff6dc; fill-opacity: .25; stroke: none; }
.ic48 .dot { fill: currentColor; stroke: none; opacity: .75; }
.ic48 .rust { fill: #8a4a26; stroke: none; opacity: .6; }
.ic48 .fl { fill: #e8a03a; stroke: #ffd890; stroke-width: .9; }
.ic48 .fl2 { fill: #fff0bc; stroke: none; }
.ic48 .dim { opacity: .6; }
.ic48 .ember { fill: #c2502a; stroke: none; }
.ic48 .smoke { stroke: #9a948a; stroke-width: 1; opacity: .55; }
.ic48 .lq { fill: #7c8a3e; fill-opacity: .75; stroke: none; }
.ic48 .lq2 { stroke: #e0e6a8; stroke-width: .8; opacity: .6; }
.ic48 .lf { fill: #6f8a4a; fill-opacity: .55; stroke: #a8c27a; stroke-width: 1; }
.ic48 .gem { fill: #8fb8c8; fill-opacity: .7; stroke: #dcecf2; stroke-width: .8; }
.ic48 .cork { fill: #8a6a44; fill-opacity: .8; }
.ic48 .hon { fill: #d8a040; fill-opacity: .85; stroke: #f0c870; stroke-width: .6; }
.ic48 .cr { stroke: #ff9a5a; stroke-width: 1; opacity: .95; }
.ic48 .rune { stroke: #bfe0f0; opacity: .8; }
.ic48 .stitch { stroke-dasharray: 1.4 1.6; }
.ic48 .bolt { stroke: #dff0ff; stroke-width: 2.2; }
.ic48 .bolt2 { stroke: #9fd4ff; stroke-width: 1; opacity: .85; }
.ic48 .frost { stroke: #cfe8ff; stroke-width: 1.6; }
.ic48 .ward { stroke: #cfe0ff; stroke-width: 2; opacity: .9; }
.ic48 .arc { stroke: #e8d6a2; stroke-width: 1.4; }
.ic48 .spark { fill: #fff0c0; stroke: none; }
.ic48 .grip2 { fill: currentColor; fill-opacity: .5; }
`;
