// W-54: the Rivendell hub's sound map (TERV-2 12.2 V10–V12 "vízesés-zúgás rétegek, tünde-ének távolról; Völgyzugoly-
// téma, a Tűzcsarnokban halk ének, kandalló", 13) — the same interface as src/areas/shire/audio-zones.js: src/audio/
// director.js loads it on the hub's page (window.__hub), the node QA (qa/audio/w54.mjs) imports it. Pure data.
//
//   zoneAt(x, y, { inside })   → 'hall' | 'library' | 'smithy' | 'yard' | 'V10' | 'V11' | 'V12' | 'VO1'
//   soundOf(id, w)             → { bed, bedDb, bedLevel, once, rest, combat, loops, calls, wind, cries }
//     w = { fallsDist m (the nearest of the three falls), streamDist m (the Bruinen's stream / the VO1 brook) }
//   SPOTS                      positional loops: the three falls (by their height), the smithy's anvil
// The hearth of the Hall and the smithy's forge crackle through W-23's fire loop (they are lit fires of the atmosphere).
// The Hall's song and the Rivendell theme are music: they follow the 'Zene' slider; the falls, the brook, the anvil
// the 'Környezet' one.
import { FALLS, POOLS, ROOMS, STREAM, YARD, YARD_RULE, zoneAt as hubZoneAt } from './data.js';

/** The far roar of the falls (a filtered bed, flat): full within `full` m of the nearest fall, silent beyond `r` m. */
export const FAR = Object.freeze({ full: 40, r: 300 });
/** The stream / the brook (the W-44b brook loop): full within `full` m, silent beyond `r` m. */
export const BROOK = Object.freeze({ full: 7, r: 32 });

/** The falls by height: louder and heard further the higher they are. */
const FALL_LEVEL = { 35: [1.0, 70], 20: [0.85, 55], 12: [0.7, 42] };
export const SPOTS = Object.freeze([
  ...FALLS.map((f) => ({ id: 'amb_riv_falls', at: [f.at[0], f.at[1]], r: FALL_LEVEL[f.h]?.[1] ?? 50, level: FALL_LEVEL[f.h]?.[0] ?? 0.8, h: 0, fall: f.id })),
  // the smithy: the hammer on the anvil (the forge's fire is W-23's)
  { id: 'amb_riv_smithy', at: [1162, 680], r: 30, level: 0.75, h: 1 },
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
export const fallsDist = (x, y) => Math.min(...FALLS.map((f) => Math.hypot(x - f.at[0], y - f.at[1])));
export const streamDist = (x, y) => Math.min(lineDist(STREAM.pts, x, y), ...POOLS.map((p) => lineDist(p.pts, x, y)));
const near = (d, full, r) => (d <= full ? 1 : d >= r ? 0 : 1 - (d - full) / (r - full));
const inBox = (b, x, y, m = 0) => x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m;

/** The zone at a map point. The smithy is open on its south side: its box counts without the interior flag. */
export function zoneAt(x, y, { inside = 0 } = {}) {
  const m = inside > 0.5 ? 1.5 : 0; // (inside: the doorway counts too)
  if (inBox(ROOMS.hall.box, x, y, m)) return 'hall';
  if (inBox(ROOMS.library.box, x, y, m)) return 'library';
  if (inBox(ROOMS.smithy.box, x, y, 1)) return 'smithy';
  if (Math.abs(x - YARD.c[0]) <= YARD.half[0] && Math.abs(y - YARD.c[1]) <= YARD.half[1]) return 'yard';
  return hubZoneAt(x, y) || 'V11';
}

const ROOMS_IN = new Set(['hall', 'library']);

/** One zone's sound (see the header). The hub is always the "Völgyzugolyi alkony" (TERV-2 7.6): dusk birds outdoors. */
export function soundOf(id, w) {
  const S = { bed: 'riv_theme', bedDb: -4, bedLevel: 1, once: false, rest: 'riv_hall', combat: 'combat', loops: {}, calls: [], wind: 0.35, cries: false };
  const far = near(w.fallsDist ?? Infinity, FAR.full, FAR.r);
  if (far > 0) S.loops.amb_riv_falls_far = 0.75 * far * (ROOMS_IN.has(id) ? 0.4 : 1);
  const brook = near(w.streamDist ?? Infinity, BROOK.full, BROOK.r);
  if (brook > 0 && !ROOMS_IN.has(id)) S.loops.amb_shire_brook = 0.7 * brook;
  const birds = () => S.calls.push({ id: 'bird_dusk', bank: 'riv', every: [9, 22], dist: [12, 30], db: -5, h: 6 });
  switch (id) {
    case 'V10': // the path up from the Ford: the theme far and soft, the birds of the dusk
      S.bedDb = -10;
      birds();
      S.wind = 0.5;
      break;
    case 'V11': // the valley: the falls all round, the theme
      S.bedDb = -5;
      birds();
      break;
    case 'V12': // the house's terraces and gardens: the theme in full
      S.bedDb = -2;
      birds();
      break;
    case 'hall': // the Hall of Fire: the soft song without words by the hearth (the hearth's crackle: W-23's fire loop)
      S.bed = 'riv_hall';
      S.bedDb = -2;
      S.wind = 0;
      break;
    case 'library': // the library's hush: the theme very low, a page turned now and then
      S.bedDb = -16;
      S.calls.push({ id: 'page_turn', bank: 'riv', every: [5, 14], dist: [1.5, 4], db: -6, h: 1.1 });
      S.wind = 0;
      break;
    case 'smithy': // the smithy by the stream: the anvil (a spot), a whetstone now and then
      S.bedDb = -10;
      S.calls.push({ id: 'whetstone', bank: 'riv', every: [9, 22], dist: [1, 2], db: -4, h: 1, at: [1160, 681], r: 1.5 });
      S.wind = 0.2;
      break;
    case 'yard': // the practice yard on the plateau: wooden staves clacking (the elves' sparring), the wind up there
      S.bedDb = -8;
      S.calls.push({ id: 'yard_clack', bank: 'riv', every: [1.6, 4.2], dist: [4, 8], db: -3, h: 1.2, at: [...YARD_RULE.practice[0]], r: 2 });
      S.calls.push({ id: 'yard_clack', bank: 'riv', every: [2.2, 5.5], dist: [4, 8], db: -5, h: 1.2, at: [...YARD_RULE.practice[1]], r: 2, key: 'b' });
      S.loops.amb_riv_ledge = 0.2;
      birds();
      S.wind = 0.6;
      break;
    case 'VO1': // the upper falls path and the plateau: the wind, the falls near
      S.bedDb = -8;
      S.loops.amb_riv_ledge = 0.25;
      birds();
      S.wind = 0.6;
      break;
    default:
      break;
  }
  return S;
}

/** Every amb id, call and bed a zone may ask for (QA). */
export function allIds() {
  const amb = new Set(SPOTS.map((s) => s.id));
  const calls = new Set();
  const beds = new Set();
  for (const z of ['hall', 'library', 'smithy', 'yard', 'V10', 'V11', 'V12', 'VO1']) {
    const s = soundOf(z, { fallsDist: 10, streamDist: 2 });
    Object.keys(s.loops).forEach((k) => amb.add(k));
    s.calls.forEach((c) => calls.add(`${c.bank || 'riv'}:${c.id}`));
    for (const b of [s.bed, s.rest, s.combat]) if (b) beds.add(b);
  }
  return { amb: [...amb], calls: [...calls], beds: [...beds] };
}
