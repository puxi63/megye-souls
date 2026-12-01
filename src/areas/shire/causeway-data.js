// W-40f: the data of the Shire's last part — M12 the causeway (a töltés) along the river with the milestone, MO5 the
// Brandywine's reedy bank north of the ferry (Borbuggyan-part), M13 the walls round W-43a's arena at the western stage,
// M14 the Brandywine (a Borbuggyan) and the crossing on the Bucklebury Ferry (Bakvári komp: poled across, FR I/5), the
// eastern stage with TM-5, the closing picture (the dark shape sniffing on the western stage, FR I/5) and the exit hook
// towards the Rivendell road (W-52a's area). TERV-2 2.2 rows 9–11, 3.3 M12–M14 / MO5, 3.4 (the crossing 90 s), 3.6
// ME-R4 / ME-W2, 3.7 the milestone / TM-5, 6.6 (the crossing, TM-5, the closing picture).
// ONE source for the area modules (causeway.js, ferry.js), the generator (tools/shire/gen-causeway.mjs) and the QA
// (qa/areas/w40f.mjs). Pure data + geometry (no three, no DOM).
//
// Coordinates: MAP metres (x east, y north), world X = x, Z = −y. Headings: degrees clockwise from north.
// Canon (FR I/4–5): the causeway along the river, the Ferry poled across by Merry, the dark shape stooping and sniffing
// on the landing they had left. Names: töltés, Borbuggyan, Bakvári komp, Bakdomb (TERV-2 3.2, [ellenőrizendő] there);
// own lines [értelmezés], nothing quoted from the book. The geography between the TERV points is [értelmezés].
import { JETTY, LEVEL, MILESTONE, RAFT } from './ferry-data.js';
import { WALLS as WALLS5 } from './stock-data.js';

/** The grown tile grid (W-40f: tx 0–20 × ty 1–11 — the river and the eastern landing up to x 1344). */
export const GRID = Object.freeze({ tx: Object.freeze([0, 20]), ty: Object.freeze([1, 11]) });
/**
 * The base table's two new columns (x 1280, 1344; rows y 64 … 768). x 1280 repeats the x 1216 column (the bicubic base
 * then leaves W-43a's arena west of x 1216 exactly as baked); the river's trough is the bed feature's cut.
 */
export const BASE_EAST = Object.freeze({
  1280: Object.freeze([26, 24, 19, 13, 6, 3, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6]),
  1344: Object.freeze([24, 21, 16, 10, 6.5, 5.6, 6.2, 7.2, 8.4, 9.6, 10.8, 12]),
});

/** The zones (population.js ZONES follows these rectangles; the smaller rectangle wins where they overlap). */
export const ZONE_RECTS = Object.freeze({
  M12: Object.freeze([1101, 380, 1186, 640]), //  the farm track east of RM-6 + the causeway strip
  MO5: Object.freeze([1184, 384, 1221, 640]), //  the reedy bank between the causeway and the river
  M13: Object.freeze([1136, 338, 1222, 381]), //  W-43a's arena (the yard, the road, the stage)
  M14: Object.freeze([1222, 330, 1344, 392]), //  the river at the ferry and the eastern landing
});

// ------------------------------------------------------------------------------------------------ M12 the causeway
/**
 * The causeway (TERV-2 3.3 M12: "(1180, 620) → (1180, 370), h 5 (a mocsár fölött 1,5–2 m), 250 m hosszú, 4 m széles"):
 * its axis from the north end to the yard; `top` the crest heights (explicit, the generator writes them). [értelmezés:
 * it falls to the yard's level past the milestone, where the farm track climbs onto it.]
 */
export const CAUSEWAY = Object.freeze({
  x: 1180,
  points: Object.freeze([[1180, 628, 4.7], [1180, 520, 4.6], [1180, 440, 4.5], [1180, 428, 4.3], [1180, 400, 4.2], [1180, 372, 4.2]]),
  half: 2.0, //   the crest's half width (4 m)
  slope: 2.6, //  the side slope's run (m) down to the marsh
  drop: 1.8,
});
/** The farm track's climb onto the causeway at the milestone (stock-data.js TRACK ends at (1174, 418)). */
export const RAMP = Object.freeze([[1150, 416.5], [1166, 417.5], [1178, 418.5]]);
/** The reed ditch along the causeway's east foot (TERV-2 "alatta nádas árok (takar)") — [értelmezés] a muddy reed
 *  ditch without open water (W-66: the hounds and wolves keep ≥ 8 m from water). The Rider's `ditch` hook. */
export const DITCH = Object.freeze({ x: 1184.6, y0: 434, y1: 624, depth: 0.7, floorHalf: 0.9, edge: 1.3 });
/** The willows along the causeway (TERV-2: "két oldalán fűzfák (8 m-enként)"): staggered, both sides. [x, y, piece, heading] */
export const WILLOWS = Object.freeze(
  Array.from({ length: 24 }, (_, i) => {
    const y = 436 + i * 8;
    const west = i % 2 === 0;
    return Object.freeze([west ? 1177.0 : 1187.4, y, i % 3 === 1 ? 'willow' : 'willow_pollard', (i * 47) % 360]);
  }),
);
/** The mounted Rider's passes (ME-R4, W-41c `beat: 'pass'`): the causeway's axis, north → the milestone. */
export const PASS = Object.freeze({
  road: Object.freeze([[1180, 624], [1180, 520], [1180, 436]]),
  passes: 3,
  every: 2400, // 40 s
  trigger: Object.freeze([1150, 380, 1186, 640]), // the hero in the track / causeway strip (misty dusk) wakes him
});

/** The Rider's `ditch` test (map): crouched in the reed ditch, in MO5's reeds or the arena's beds he is not seen. */
export function inDitch(x, y) {
  return Math.abs(x - DITCH.x) <= DITCH.floorHalf + DITCH.edge && y >= DITCH.y0 && y <= DITCH.y1;
}

// ------------------------------------------------------------------------------------------------ MO5 the reedy bank
/** The levee along the river (the bank's lip: the river runs below it, the reed meadow behind). */
export const LEVEE = Object.freeze({ x: 1216.5, y0: 382, y1: 640, top: 3.9, half: 1.6, slope: 4 });
/** MO5's reed beds [x, y, r] (kit-shire reed_clump / reed_bed_4m: the `reeds` cover). */
export const REEDS = Object.freeze([[1196, 446, 7], [1206, 480, 6], [1193, 512, 6.5], [1208, 548, 6], [1197, 590, 7], [1209, 618, 5.5]]);
/**
 * MO5's cache (W-64 glint): [értelmezés] a boat drawn up into the reeds, a fisherman's forgotten box — 2 lamp oil, 60
 * treasure. Not in TERV-2 3.8 (an addition for the optional zone, noted in NOTES-W40f).
 */
export const MO5_CACHE = Object.freeze({ at: Object.freeze([1203, 565]), yaw: 160, oil: 2, treasure: 60 });

// ------------------------------------------------------------------------------------------------ M14 the river, the crossing
/** The Brandywine at the ferry (TERV-2: "a folyó 78 m széles, lassú, sötét, 2–4 m mély, nem úszható"). */
export const RIVER = Object.freeze({
  name: 'brandywine',
  x: 1258,
  width: 78, //               the ribbon x 1219–1297
  level: LEVEL.water, //      3.4 (the raft floats on it)
  floor: 0.9,
  bedHalf: 31, //             the bed's flat floor x 1227–1289
  y0: 64, y1: 768,
  flow: 0.18,
});
/** The eastern landing (TERV-2 3.3 M14: "keleti stég (1305, 360) 10×4 m, 2 lámpás, ösvény a Bakdomb felé"). [értelmezés:
 *  the same 14 × 6 kit stage as the western one, its land end east; the pad behind it at h 4.0.] */
export const EAST = Object.freeze({
  jetty: Object.freeze([1300, 357, 1314, 363]),
  pad: Object.freeze({ c: Object.freeze([1322, 361]), half: Object.freeze([18, 16]), h: 3.9 }),
  lanterns: Object.freeze([
    Object.freeze({ id: 'TM-5', at: Object.freeze([1313, 364.6]), yaw: 270 }),
    Object.freeze({ id: 'E2', at: Object.freeze([1313, 355.4]), yaw: 270 }),
  ]),
  stand: Object.freeze([1315.2, 362.2]), // TM-5's rest stand (beside the lantern, facing the river)
  standHeading: 290,
  path: Object.freeze([[1314, 360], [1326, 362], [1338, 366]]), // "ösvény a Bakdomb felé" (the background)
});
/** The raft's two berths (its centre); the crossing runs along y 360 between them. */
export const BERTH = Object.freeze({
  west: Object.freeze([(RAFT[0] + RAFT[2]) / 2, (RAFT[1] + RAFT[3]) / 2]), //  1227.2, 360 (W-43a's mooring)
  east: Object.freeze([EAST.jetty[0] - 5.0, 360]), //                          1295, 360 (its east end at the stage)
});
/** The crossing's rules (TERV-2 3.3 M14 "átkelés 90 s (rúdozás, interakció tartva)", 6.6 "kioldja a kikötőkötelet (90 f)"). */
export const CROSS = Object.freeze({
  untie: 90, //        f: the mooring rope
  speed: 1.0, //       m/s while poling (held interact or the stick pushed)
  accel: 0.45, //      m/s²
  drag: 0.35, //       m/s² when not poling (the raft slows; the current holds it on its line)
  stroke: 84, //       f: one pole stroke (the pole's dip animation)
  scene: 0.5, //       the closing picture at half way
  sceneFrames: 330, // f: the cut to the western stage
  maxSeconds: 90, //   the acceptance bound (the QA)
  heroOn: Object.freeze([-2.2, 0.4]), // the hero's place on the raft (local: x along, y across)
});
/** The figure of the closing picture (FR I/5): crouched on the western stage, sniffing towards the river. */
export const SHAPE = Object.freeze({ at: Object.freeze([1214.5, 360.4]), heading: 90 });

/** The exit east towards the Rivendell road (W-52a). A HOOK: off until the road is ready (`&exit=1` / EXIT.live). */
export const EXIT = Object.freeze({
  at: Object.freeze([1336, 365]),
  r: 3.2,
  live: false,
  url: 'index.html?area=rivendell-road&extra=areas/rivendell-road/area.js&from=shire',
  areaId: 'rivendell-road',
});

/** The camera volumes (TERV-2 1.2: "M12 töltés +90° … M14 a kompon +90°"). Map boxes. */
export const CAMERA = Object.freeze([
  Object.freeze({ id: 'm12-causeway', box: Object.freeze([1172, 432, 1224, 642]), yaw: 90 }),
  Object.freeze({ id: 'm14-crossing', box: Object.freeze([1236, 330, 1346, 394]), yaw: 90 }),
]);

// ------------------------------------------------------------------------------------------------ the walls
/**
 * The walkable world with M12–M14 (map segments; the wall builder adds 0.5 m round each): W-40e's walls with the
 * Marish's east edge opened at the farm track, the causeway / MO5 block, W-43a's arena walls without the causeway
 * strip (and the raft's berth walls: those are the ferry module's, they follow the raft), the eastern island.
 */
const EAST_EDGE = '[[1175.5,380],[1175.5,639.5]]';
export const WALLS = Object.freeze([
  ...WALLS5.filter((s) => JSON.stringify(s) !== EAST_EDGE),
  [[1175.5, 380], [1175.5, 414]], //    the Marish's east edge south of the track
  [[1175.5, 422], [1175.5, 639.5]], //  … and north of it
  [[1175.5, 639.5], [1221, 639.5]], //  the causeway block's north end
  [[1221, 639.5], [1221, 380]], //      the river bank (MO5)
  [[1186, 380], [1221, 380]], //        MO5's south edge (the arena's north edge, carried to the bank)
  // W-43a's arena (ferry-data.js WALLS) without the causeway strip and the raft's outline
  [[1136, 341], [1215.5, 341]],
  [[1136, 341], [1136, 380]],
  [[1136, 380], [1176.5, 380]],
  [[1215.5, 380], [1215.5, 363.5]],
  [[1215.5, 356.5], [1215.5, 341]],
  [[1215.5, 363.5], [JETTY[2], 363.5]],
  [[1215.5, 356.5], [JETTY[2], 356.5]],
  // the eastern island (the stage's river end is the ferry module's: open only with the raft at it)
  [[1299.5, 343], [1342, 343]],
  [[1342, 343], [1342, 380]],
  [[1342, 380], [1299.5, 380]],
  [[1299.5, 380], [1299.5, 363.5]],
  [[1299.5, 356.5], [1299.5, 343]],
].map((s) => Object.freeze(s.map((p) => Object.freeze(p)))));
/** The berth walls: with the raft there its outline, without it the stage's end closed. */
export const BERTH_WALLS = Object.freeze({
  west: Object.freeze({
    raft: [[[JETTY[2], 363.5], [JETTY[2], 362.6]], [[JETTY[2], 356.5], [JETTY[2], 357.4]], [[JETTY[2], 362.6], [1232.8, 362.6]], [[JETTY[2], 357.4], [1232.8, 357.4]], [[1232.8, 357.4], [1232.8, 362.6]]],
    shut: [[[JETTY[2], 356.5], [JETTY[2], 363.5]]],
  }),
  east: Object.freeze({
    raft: [[[1299.5, 363.5], [1299.5, 362.6]], [[1299.5, 356.5], [1299.5, 357.4]], [[1299.5, 362.6], [1289.6, 362.6]], [[1299.5, 357.4], [1289.6, 357.4]], [[1289.6, 357.4], [1289.6, 362.6]]],
    shut: [[[1299.5, 356.5], [1299.5, 363.5]]],
  }),
});

// ------------------------------------------------------------------------------------------------ lines
export const PROMPTS7 = Object.freeze({
  untie: '{interact} Kioldod a kikötőkötelet — átkelés',
  pole: '{interact} tartva (vagy előre a bal karral): rúdozás',
  tm5Light: '{interact} Meggyújtod a keleti stég lámpását',
  tm5Rest: '{interact} Pihenés a keleti stég lámpásánál',
  cache: '{interact} A nádasba húzott csónak ládája',
  backWest: '{interact} Vissza a kompon a nyugati partra',
  exit: '{interact} Tovább kelet felé — Völgyzugoly útja',
  exitShut: 'Az ösvény a Bakdomb felé vezet — Völgyzugoly útja innen indul (hamarosan).',
  milestone: 'Mérföldkő a töltésen — ha elesel a kompnál, itt térsz magadhoz.',
});
export const LINES7 = Object.freeze({
  causeway: 'A töltés. Köd ül a folyó mentén; a fűzek alatt nádas árok húzódik.',
  mo5: 'A Borbuggyan partja. Sűrű nádas; a víz sötéten, lassan folyik.',
  hoofs: 'Patadobogás a töltésen — le az árokba!',
  passGone: 'A lovas elvágtatott észak felé.',
  untied: 'A kötél enged. A komp lassan elválik a stégtől.',
  shape: 'A nyugati stégen egy sötét alak kuporog. Szimatol.',
  shapeAfter: 'A víz elválaszt tőle — a nyom itt megszakad.',
  docked: 'A keleti stég. A komp nekiütődik a cölöpöknek.',
  tm5Title: 'Kijutottál a Megyéből',
  tm5Lore: 'A víz megtörte a nyomot.',
  cache: 'Két korsó lámpaolaj és egy erszény a ládában.',
  backDocked: 'A nyugati stég.',
});
export const OBJECTIVES7 = Object.freeze({
  causeway: 'A töltésen dél felé, a Bakvári kompig',
  ferry: 'A komp a nyugati stégnél vár — de valami ott kuporog',
  cross: 'Kösd el a kompot, és rúdozz át a Borbuggyanon',
  tm5: 'Gyújtsd meg a keleti stég lámpását',
  done: 'Kijutottál a Megyéből — az ösvény a Bakdomb felé visz',
});

/** A fresh W-40f record (additive: `world.shire.causeway`). */
export function newCauseway() {
  return { v: 1, reached: false, mo5: false, rider4: null, cache: false };
}
/** A fresh W-40f record (additive: `world.shire.crossing`). */
export function newCrossing() {
  return { v: 1, freed: false, raft: 'west', crossings: 0, best: 0, scene: false, tm5: false };
}

/** The zones' tests (map metres). */
export const inRect = (r, x, y, m = 0) => x >= r[0] - m && x <= r[2] + m && y >= r[1] - m && y <= r[3] + m;
/** On the causeway's crest (map). */
export const onCauseway = (x, y) => Math.abs(x - CAUSEWAY.x) <= CAUSEWAY.half && y >= 372 && y <= 628;
/** In MO5's reeds (a cover). */
export const inMo5Reeds = (x, y) => REEDS.some(([rx, ry, r]) => Math.hypot(x - rx, y - ry) <= r);
/** The raft's centre at a crossing share t (0 west, 1 east). */
export const raftAt = (t) => [BERTH.west[0] + (BERTH.east[0] - BERTH.west[0]) * t, BERTH.west[1]];
export const CROSS_LEN = BERTH.east[0] - BERTH.west[0];
/** The crossing's ideal time with the pole held all the way (s): the untie + the accel ramp + the run + the coast-in. */
export function crossSeconds({ speed = CROSS.speed, accel = CROSS.accel, untie = CROSS.untie } = {}) {
  const ramp = speed / accel;
  const rampLen = 0.5 * accel * ramp * ramp;
  return untie / 60 + ramp + (CROSS_LEN - rampLen) / speed;
}
export { MILESTONE };
