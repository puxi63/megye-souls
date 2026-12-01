// W-54: the road to Rivendell's sound map (TERV-2 12.2 "Hang", 13, 10.4) — V01–V09, on the pattern of the Shire's
// src/areas/shire/audio-zones.js (the same interface: src/audio/director.js loads it on the road's page, window.__road;
// the node QA qa/audio/w54.mjs imports it). Pure data + small functions: no three.js, no DOM; the area code is not touched.
//
//   zoneAt(x, y, { inside })   → 'V01' … 'V09', 'V03in' (the tower's cellar), 'V05in' (the troll cave), or 'road'
//   soundOf(id, w)             → { bed, bedDb, bedLevel, once, rest, combat, loops, calls, wind, cries } (as the Shire's)
//     w = { night 0..1, dawn bool, rain bool, riverDist m (the Bruinen), gorgeDist m (the Mitheithel under the Bridge),
//           flood 'idle' | 'fight' | 'warn' | 'flood' | 'done' (the set-piece, flood.js), towerTroll bool (VE-14 alive),
//           after bool (the set-piece done: the free afternoon) }
//   SPOTS                      positional loops (the cave's breath at its mouth)
//   bruinenDist(x, y) · gorgeDist(x, y)   distances to the two rivers (map metres)
// Calls name their bank: 'riv' (assets/audio/sfx/rivendell, W-54), 'orc' (the orcs' own bank, when the page has it).
import { BRUINEN, GORGE, P, zoneAt as roadZoneAt } from './data.js';

/** The Bruinen's roar (amb_riv_roar): full within `full` m of the river's centreline, silent beyond `r` m. */
export const ROAR = Object.freeze({ full: 22, r: 140 });
/** The Mitheithel in its gorge under the Last Bridge (the W-44b river loop): full within `full` m, silent beyond `r`. */
export const GORGE_SOUND = Object.freeze({ full: 18, r: 75 });

export const SPOTS = Object.freeze([
  // the troll cave's damp breath at its mouth (V05; inside: the zone's own loop)
  { id: 'amb_riv_cave', at: [500, 590.5], r: 14, level: 0.5, h: 1 },
]);

const segDist = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const lineDist = (pts, x, y) => {
  let d = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) d = Math.min(d, segDist(x, y, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]));
  return d;
};
export const bruinenDist = (x, y) => lineDist(BRUINEN.pts, x, y);
export const gorgeDist = (x, y) => lineDist(GORGE.pts, x, y);
const near = (d, full, r) => (d <= full ? 1 : d >= r ? 0 : 1 - (d - full) / (r - full));
const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

/** The zone at a map point (`inside` 0..1: the atmosphere's / the camera's interior weight). */
export function zoneAt(x, y, { inside = 0 } = {}) {
  if (inside > 0.5) {
    const c = P.cave;
    if (inBox([c.room[0] - 2, c.room[1] - 6, c.room[2] + 2, c.chamber[3] + 1], x, y)) return 'V05in';
    const t = P.tower.cellar;
    if (inBox([t.x0 - 3, t.y0 - 3, t.x1 + 3, t.y1 + 3], x, y)) return 'V03in';
  }
  return roadZoneAt(x, y) || 'road';
}

/** The ids whose ground is a room (no rain, no wind, no birds). */
const ROOMS = new Set(['V03in', 'V05in']);
const BIRDS = new Set(['bird_dusk', 'crebain_caw']);

/** One zone's sound (see the header). */
export function soundOf(id, w) {
  const night = w.night > 0.5;
  const S = { bed: 'riv_road', bedDb: night ? -3 : -6, bedLevel: 1, once: false, rest: 'rest', combat: 'combat', loops: {}, calls: [], wind: 0.7, cries: false };
  const river = near(w.riverDist ?? Infinity, ROAR.full, ROAR.r);
  const gorge = near(w.gorgeDist ?? Infinity, GORGE_SOUND.full, GORGE_SOUND.r);
  if (river > 0) S.loops.amb_riv_roar = 0.9 * river;
  if (gorge > 0) S.loops.amb_shire_river = 0.9 * gorge;
  if (night && !ROOMS.has(id)) S.loops.amb_shire_night = 0.45;
  switch (id) {
    case 'V01': // the Last Bridge: the river far below, the rain; orc voices at the east bridgehead by night
      if (night) S.calls.push({ id: 'orc_snarl', bank: 'orc', every: [28, 70], dist: [20, 40], db: -10, h: 1.5, at: [...P.orcRuin], r: 6 });
      break;
    case 'V02': // the Trollshaws: the wood in the wind, crows (TERV-2 12.2 [értelmezés]), wolves / wargs far off
      S.loops.amb_shire_forest = 0.5;
      if (!night) S.calls.push({ id: 'crebain_caw', bank: 'riv', every: [22, 55], dist: [35, 70], db: -9, h: 12 });
      S.calls.push({ id: 'warg_howl', bank: 'riv', every: night ? [45, 100] : [90, 180], dist: [120, 200], db: -14, h: 2 });
      S.wind = 0.55;
      break;
    case 'V03': // the tower ruin: the wind on the walls; the troll's grumble from the cellar / the walls while it lives
      S.loops.amb_riv_ledge = 0.45;
      if (w.towerTroll) S.calls.push({ id: 'troll_grumble', bank: 'riv', every: [30, 70], dist: [20, 30], db: night ? -8 : -14, h: night ? 2.5 : -3, at: night ? [...P.tower.night] : [...P.tower.refuge], r: 4 });
      S.wind = 0.5;
      break;
    case 'V03in': // the tower's cellar: a damp vault, drips; the pad low
      S.loops.amb_riv_cave = 0.55;
      S.calls.push({ id: 'drip', bank: 'riv', every: [2, 6], dist: [2, 5], db: -6, h: 2.5 });
      S.bedDb = -10;
      S.wind = 0;
      break;
    case 'V04': // the clearing of the three stone trolls: silence — the one place with a bird (at the nest by the ear)
      S.bed = null;
      S.loops.amb_shire_forest = 0.35;
      if (!night) S.calls.push({ id: 'bird_dusk', bank: 'riv', every: [6, 15], dist: [1, 2], db: -4, h: 4.2, at: [452, 525], r: 1.5 });
      else S.calls.push({ id: 'owl_far', bank: 'riv', every: [40, 90], dist: [30, 60], db: -8, h: 9 });
      S.wind = 0.45;
      break;
    case 'V05': // before the troll cave
      S.loops.amb_shire_forest = 0.3;
      S.calls.push({ id: 'drip', bank: 'riv', every: [4, 9], dist: [6, 10], db: -10, h: 1, at: [500, 593], r: 3 });
      break;
    case 'V05in': // the troll cave: drips, the stench's flies (TERV-2 12.2 "csepegés, bűz-zümmögés"); no music
      S.bed = null;
      S.loops.amb_riv_cave = 0.85;
      S.calls.push({ id: 'drip', bank: 'riv', every: [1.5, 4], dist: [2, 6], db: -4, h: 3 });
      S.calls.push({ id: 'flies', bank: 'riv', every: [7, 16], dist: [1.5, 4], db: -6, h: 0.6 });
      S.wind = 0;
      break;
    case 'V06': // the cliff path: the wind on the ledge, the Bruinen far below; the wargs' night
      S.loops.amb_riv_ledge = 0.95;
      S.loops.amb_riv_roar = Math.max(S.loops.amb_riv_roar || 0, 0.3);
      if (night) S.calls.push({ id: 'warg_howl', bank: 'riv', every: [35, 80], dist: [80, 150], db: -10, h: 2 });
      else S.calls.push({ id: 'crebain_caw', bank: 'riv', every: [25, 60], dist: [40, 80], db: -10, h: 15 });
      S.wind = 0.3;
      break;
    case 'V07': // the descent to the Ford: the river's roar grows; after the flood: quiet
      S.bedDb = -8;
      if (w.after) S.bed = null;
      break;
    case 'V08': // the upper shoal (TERV-2 10.4): the set-piece's music is the boss score ('flood'); here only the water
      if (w.flood === 'warn' || w.flood === 'flood') S.bed = null;
      else if (w.flood === 'done' || w.after) S.bed = null; // "utána csend, a víz lassan elcsendesedik"
      else S.bedDb = -6;
      if (w.flood === 'flood') S.loops.amb_riv_flood = 1;
      if (w.flood === 'flood' || w.flood === 'warn') S.loops.amb_riv_roar = 1;
      S.wind = 0.4;
      break;
    case 'V09': // the Ford: the roar; after the set-piece the first breath of Rivendell (the theme, far and soft)
      if (w.after) {
        S.bed = 'riv_theme';
        S.bedDb = -12;
      } else S.bedDb = -8;
      S.wind = 0.4;
      break;
    default:
      break;
  }
  // the rain (the rainy day / night of 7.6; the dawn and the set-piece afternoon are clear): outdoors only, no birds
  if (w.rain && !ROOMS.has(id)) {
    S.loops.amb_shire_rain = Math.max(S.loops.amb_shire_rain || 0, 0.85);
    S.calls = S.calls.filter((c) => !BIRDS.has(c.id));
  }
  if (ROOMS.has(id)) {
    // the roar / the gorge through the rock: much less
    if (S.loops.amb_riv_roar) S.loops.amb_riv_roar *= 0.25;
    if (S.loops.amb_shire_river) S.loops.amb_shire_river *= 0.25;
  }
  if (w.dawn && S.bed === 'riv_road') S.bedDb -= 6; // the clear dawn: the pad steps back (the dawn birds of W-23b sing)
  return S;
}

/** Every amb id, call and bed a zone may ask for (QA: each one exists in the baked assets). */
export function allIds() {
  const amb = new Set(SPOTS.map((s) => s.id));
  const calls = new Set();
  const beds = new Set();
  const ids = ['V01', 'V02', 'V03', 'V03in', 'V04', 'V05', 'V05in', 'V06', 'V07', 'V08', 'V09', 'road'];
  for (const night of [0, 1]) for (const rain of [false, true]) for (const flood of ['idle', 'fight', 'warn', 'flood', 'done']) for (const after of [false, true]) for (const z of ids) {
    const s = soundOf(z, { night, dawn: false, rain, riverDist: 10, gorgeDist: 10, flood, towerTroll: true, after });
    Object.keys(s.loops).forEach((k) => amb.add(k));
    s.calls.forEach((c) => calls.add(`${c.bank || 'riv'}:${c.id}`));
    for (const b of [s.bed, s.rest, s.combat]) if (b) beds.add(b);
  }
  return { amb: [...amb], calls: [...calls], beds: [...beds] };
}
