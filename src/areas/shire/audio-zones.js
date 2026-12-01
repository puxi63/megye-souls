// W-44: the Shire's sound map (TERV-2 4.2 "Hang" column, 6.7, 13) — which zone the hero is in, and what that zone
// sounds like at this time of day. Pure data + small functions (no three.js, no DOM): src/audio/director.js imports it
// on the Shire page (window.__shire), the node QA (qa/audio/w44.mjs) imports it directly. The area code is NOT touched:
// the director reads the hero, the atmosphere and window.__shire.greenhill.R (the rain) itself.
//
//   zoneAt(x, y, { inside, interior })   → zone id ('M01' … 'M14', 'MO2', 'M05in', 'M09in', or 'shire' between them)
//   soundOf(id, w)                       → the zone's sound for the world state w = { night, dawn, rain, riderDist, elfDist, coda }
//                                          (rain: W-42's ctx.weather.rain — M07 in the story, some free-cycle afternoons):
//     { bed, bedDb, once, rest, combat,          the music (src/audio/music.js; bed null = silence, undefined = W-23's)
//       loops: { ambId: level 0..1 },             the zone's ambience beds (src/audio/ambience.js, flat)
//       calls: [{ id, every, dist, db, h, at, r, bank }],   rare one-shots around the hero (or around `at`)
//       wind, cries }                              the W-23 wind's level, the W-23 mist cries (off in the Shire)
//   SPOTS                                         positional loops (the mill wheel, the race, the inns, the river)
// Map coordinates (x east, y north; world X = x, Z = −y), as TERV-2 3.3 and src/areas/shire/data.js.

/** The zone boxes / circles, tested in this order (the first hit wins). */
export const ZONES = Object.freeze([
  { id: 'M13', box: [1195, 325, 1320, 405] }, //        the Bucklebury ferry, both stages (M13–M14)
  { id: 'M12', box: [1150, 360, 1212, 640] }, //        the causeway along the river
  { id: 'M11', circle: [1080, 410, 48] }, //            Farmer Maggot's farm
  { id: 'M09', circle: [1068, 566, 60] }, //            Stock
  { id: 'M10', box: [980, 250, 1220, 540] }, //         the Marish
  { id: 'M09', line: [[850, 340], [1060, 560]], r: 26 }, // the Stock road
  { id: 'M07', box: [520, 128, 832, 330] }, //          the Green Hill Country (greenhill-data.js ZONE)
  { id: 'M08', box: [760, 60, 1060, 400] }, //          the Woody End
  { id: 'M05', box: [335, 412, 505, 505] }, //          Bywater and its pool
  { id: 'M04', box: [118, 492, 262, 556] }, //          the Water and the mill
  { id: 'M02', box: [100, 616, 205, 690] }, //          the garden and the Hill's back
  { id: 'M03', box: [118, 556, 292, 640] }, //          Hobbiton, the Hill's foot, the Party Field
  { id: 'M06', box: [262, 300, 760, 530] }, //          the East Road and the fields (and the lane between)
]);
/** The interiors (src/areas/shire/data.js INTERIORS anchors; inside + within 30 m of one = that room). */
export const INTERIOR_ZONES = Object.freeze([
  { id: 'M01', at: [140, 626] }, //   Bag End
  { id: 'MO2', at: [166, 530.5] }, // the mill
  { id: 'M05in', at: [386.2, 447.2] }, // the Green Dragon
  { id: 'M09in', at: [1060, 575] }, // the Golden Perch (W-40d; W-40g: its taproom lies under it — inns-data.js)
  { id: 'M11in', at: [1067, 439.2] }, // Farmer Maggot's kitchen (W-40g: buried north of the farm — inns-data.js)
]);
/** Gildor's clearing in the Woody End (TERV-2 3.3 M08: the hill (880, 250)): the elf melody within ELF.r m. */
export const ELF = Object.freeze({ at: [880, 250], r: 80, full: 35 });
/** The Rider's drone in M07: full within `full` m, silent beyond `r` m. */
export const DRONE = Object.freeze({ r: 75, full: 30 });

/**
 * Positional loops (an amb id at a map point, heard within r m; h = height above the hero's feet). `zones`: only
 * there (null: anywhere). The mill wheel turns and splashes, the race babbles, the inns murmur through their walls.
 */
export const SPOTS = Object.freeze([
  { id: 'amb_shire_mill', at: [180.4, 530], r: 34, level: 0.9, h: 1 },
  { id: 'amb_shire_brook', at: [180.4, 538], r: 26, level: 0.7, h: 0 },
  { id: 'amb_shire_brook', at: [200, 520], r: 30, level: 0.55, h: -1 }, //   under the bridge
  { id: 'amb_shire_tavern', at: [386.2, 447.2], r: 22, level: 0.8, h: 1.5, inside: 1.0, outside: 0.35 },
  { id: 'amb_shire_frogs', at: [455, 475], r: 45, level: 0.8, h: 0, night: true }, // Bywater pool, from the dusk
  { id: 'amb_shire_tavern', at: [1060, 575], r: 22, level: 0.8, h: 1.5, inside: 1.0, outside: 0.35 },
  { id: 'amb_shire_brook', at: [1040, 556], r: 30, level: 0.6, h: 0 }, //   the Stock-brook bridge
  { id: 'amb_shire_river', at: [1240, 360], r: 70, level: 1.0, h: 0 }, //   the Brandywine at the ferry
  { id: 'amb_shire_river', at: [1235, 500], r: 60, level: 0.8, h: 0 }, //   … along the causeway
  { id: 'amb_shire_river', at: [1235, 600], r: 60, level: 0.8, h: 0 },
]);

const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
function segDist(x, y, [[ax, ay], [bx, by]]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** The zone at a map point. `inside` 0..1 (the atmosphere's interior weight). */
export function zoneAt(x, y, { inside = 0 } = {}) {
  if (inside > 0.5) {
    let best = null;
    let bd = 30;
    for (const z of INTERIOR_ZONES) {
      const d = Math.hypot(x - z.at[0], y - z.at[1]);
      if (d < bd) {
        bd = d;
        best = z.id;
      }
    }
    if (best) return best;
  }
  for (const z of ZONES) {
    if (z.box && inBox(z.box, x, y)) return z.id;
    if (z.circle && Math.hypot(x - z.circle[0], y - z.circle[1]) <= z.circle[2]) return z.id;
    if (z.line && segDist(x, y, z.line) <= z.r) return z.id;
  }
  return 'shire';
}

const ROOMS = new Set(INTERIOR_ZONES.map((z) => z.id));
const BIRDS = new Set(['bird_day', 'skylark', 'reed_bird', 'nightbird']);
const lerp01 = (d, full, r) => (d <= full ? 1 : d >= r ? 0 : 1 - (d - full) / (r - full));
const calm = (w) => w.night < 0.5;

/** One zone's sound (see the header). w = { night 0..1, dawn bool, rain bool, riderDist m, elfDist m, coda bool }. */
export function soundOf(id, w) {
  const day = calm(w);
  const S = { bed: null, bedDb: 0, bedLevel: 1, once: false, rest: 'shire_fire', combat: 'shire_combat', loops: {}, calls: [], wind: 0.7, cries: false };
  const crick = w.night > 0.3 ? 0.8 * Math.min(1, w.night) : 0;
  switch (id) {
    case 'M01': // Bag End: the hearth (the W-23 fire), the clock — the theme once, then silence
      S.bed = 'shire_soft';
      S.bedDb = -4;
      S.once = true;
      S.loops.amb_shire_clock = 0.6;
      S.calls.push({ id: 'clock_chime', every: [80, 150], dist: [3, 6], db: -6, h: 1.5 });
      S.wind = 0;
      break;
    case 'M11in': // W-40g: Maggot's kitchen — the hearth, the quiet theme, no wind
      S.bed = 'shire_soft';
      S.bedDb = -8;
      S.wind = 0;
      break;
    case 'MO2': // inside the mill: the wheel through the wall (a spot), no music
      S.wind = 0;
      break;
    case 'M02':
    case 'M03': // Hobbiton: crickets, a dog far off, a horse far away at night; the soft theme by day (−14 dB)
      S.loops.amb_shire_crickets = crick;
      if (day) {
        S.bed = 'shire_soft';
        S.bedDb = -14;
        S.calls.push({ id: 'bird_day', every: [9, 22], dist: [14, 36], db: -4, h: 4 });
      } else {
        // W-44b: the night is not silent — the night air under the crickets, a sparse nocturne, a nightingale, an owl
        S.loops.amb_shire_night = 0.7 * Math.min(1, w.night);
        S.bed = 'shire_night';
        S.bedDb = -6;
        S.calls.push({ id: 'dog_bark', every: [24, 60], dist: [45, 90], db: -8, h: 1 });
        S.calls.push({ id: 'horse_hoof_trot', bank: 'mount', every: [50, 110], dist: [70, 120], db: -10, h: 1 });
        S.calls.push({ id: 'nightbird', every: [35, 80], dist: [30, 60], db: -8, h: 5 });
        S.calls.push({ id: 'owl', every: [45, 100], dist: [40, 80], db: -8, h: 9 });
      }
      break;
    case 'M04': // the Water and the mill: water and the wheel (spots), crickets at night, no music
      S.loops.amb_shire_crickets = crick * 0.6;
      break;
    case 'M05': // Bywater: the full theme by day (the soft one at night), the inn's murmur (a spot), birds, the pool's frogs
      S.bed = day ? 'shire_theme' : 'shire_soft';
      S.bedDb = day ? -2 : -8;
      if (day) S.calls.push({ id: 'bird_day', every: [6, 16], dist: [12, 32], db: -3, h: 5 });
      else S.loops.amb_shire_crickets = crick * 0.5;
      break;
    case 'M05in':
    case 'M09in': // inside an inn: the murmur all round (the spot at full), mugs, the theme quietly
      S.bed = 'shire_theme';
      S.bedDb = -8;
      S.calls.push({ id: 'mug_clink', every: [5, 14], dist: [2, 6], db: -2, h: 1 });
      S.wind = 0;
      break;
    case 'M06': // the East Road and the fields: wind in the grain, a skylark by day; the soft theme
      S.loops.amb_shire_grain = day ? 0.8 : 0.45;
      S.loops.amb_shire_crickets = crick * 0.7;
      if (day) {
        S.bed = 'shire_soft';
        S.bedDb = -8;
        S.calls.push({ id: 'skylark', every: [7, 16], dist: [20, 45], db: -4, h: 14 });
      }
      S.wind = 0.45;
      break;
    case 'M07': // the Green Hill Country: rain on the leaves; no music — only a drone while the Rider is near
      S.loops.amb_shire_rain = w.rain ? 1 : 0;
      S.loops.amb_shire_forest = w.rain ? 0 : 0.35;
      {
        const k = lerp01(w.riderDist ?? Infinity, DRONE.full, DRONE.r);
        S.bed = k > 0 ? 'rider_drone' : null;
        S.bedLevel = k;
      }
      S.wind = w.rain ? 0.35 : 0.6;
      break;
    case 'M08': // the Woody End: the forest, a fox in the undergrowth, an owl at night; the elf melody near the clearing
      S.loops.amb_shire_forest = 0.75;
      S.calls.push({ id: 'fox_rustle', every: [14, 34], dist: [7, 18], db: -3, h: 0.3 });
      if (!day) S.calls.push({ id: 'owl', every: [28, 70], dist: [30, 60], db: -4, h: 9 });
      {
        const k = lerp01(w.elfDist ?? Infinity, ELF.full, ELF.r);
        S.bed = k > 0 ? 'elf' : null;
        S.bedLevel = k;
      }
      S.wind = 0.4;
      break;
    case 'M09': // Stock: the brook, the Golden Perch (spots); the country version of the theme
      S.bed = day ? 'shire_country' : 'shire_soft';
      S.bedDb = day ? -4 : -10;
      if (day) S.calls.push({ id: 'bird_day', every: [8, 18], dist: [12, 32], db: -4, h: 5 });
      S.loops.amb_shire_crickets = crick * 0.6;
      break;
    case 'M10': // the Marish: frogs, the reed bird by day, a wolf far away at night
      S.loops.amb_shire_frogs = day ? 0.55 : 0.9;
      if (day) {
        S.bed = 'shire_country';
        S.bedDb = -8;
        S.calls.push({ id: 'reed_bird', every: [9, 24], dist: [12, 35], db: -4, h: 1.5 });
      } else S.calls.push({ id: 'howl_winter', every: [60, 130], dist: [140, 220], db: -12, h: 2 });
      break;
    case 'M11': // Farmer Maggot's farm: dogs, hens; the country theme
      S.bed = day ? 'shire_country' : null;
      S.bedDb = -6;
      S.calls.push({ id: 'dog_bark', every: [14, 40], dist: [6, 25], db: -2, h: 0.6, at: [1080, 410], r: 14 });
      if (day) S.calls.push({ id: 'hen_cluck', every: [5, 14], dist: [4, 14], db: -3, h: 0.3, at: [1090, 420], r: 10 });
      S.loops.amb_shire_crickets = crick * 0.6;
      break;
    case 'M12': // the causeway: the river (spots), the mist's muffling (W-23); no music — the hooves tell
      S.wind = 0.5;
      break;
    case 'M13': // the ferry (TERV-2 6.7): the river only; after the Rider is driven off, the soft theme once (the coda)
      S.bed = w.coda ? 'shire_soft' : null;
      S.bedDb = -6;
      S.once = true;
      S.wind = 0.5;
      break;
    default: // between the zones: the soft theme now and then by day, crickets at night
      if (day) {
        S.bed = 'shire_soft';
        S.bedDb = -10;
      }
      S.loops.amb_shire_crickets = crick * 0.6;
  }
  if (w.dawn && S.bed === 'shire_theme') S.bedDb -= 4;
  // the rain (W-42: M07 in the story, and some free-cycle afternoons anywhere): on the leaves outdoors, no birds
  if (w.rain && !ROOMS.has(id)) {
    S.loops.amb_shire_rain = Math.max(S.loops.amb_shire_rain || 0, 0.85);
    S.calls = S.calls.filter((c) => !BIRDS.has(c.id));
  }
  return S;
}

/** Every amb id and one-shot id a zone may ask for (QA: each one exists in the baked assets). */
export function allIds() {
  const amb = new Set(SPOTS.map((s) => s.id));
  const calls = new Set();
  const beds = new Set();
  for (const night of [0, 1]) for (const rain of [false, true]) for (const z of [...new Set([...ZONES.map((q) => q.id), ...INTERIOR_ZONES.map((q) => q.id), 'shire'])]) {
    const s = soundOf(z, { night, dawn: false, rain, riderDist: 10, elfDist: 10, coda: true });
    Object.keys(s.loops).forEach((k) => amb.add(k));
    s.calls.forEach((c) => calls.add(`${c.bank || 'shire'}:${c.id}`));
    for (const b of [s.bed, s.rest, s.combat]) if (b) beds.add(b);
  }
  return { amb: [...amb], calls: [...calls], beds: [...beds] };
}
