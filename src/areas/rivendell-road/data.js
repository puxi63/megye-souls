// W-52a: "Völgyzugoly felé I" — the data of the road to Rivendell, V01–V06 (TERV-2 7.2–7.7, 11.1–11.2, 12.1–12.2;
// TERV-2b gates K7–K10). Pure data: no three.js, no DOM — the area (area.js), the terrain / props generator
// (tools/rivendell/gen-road.mjs) and the node QA (qa/areas/w52a.mjs) all import it.
//
// Coordinates: MAP metres of the Rivendell map (TERV-2 7.2: its own 18 × 13 tile grid, x east, y north; world X = x,
// Z = −y). W-52a bakes tx 0–11 × ty 2–11 (x 0–768, y 128–768) — the Last Bridge, the Trollshaws, the tower ruin, the
// stone trolls' clearing, the troll cave and the cliff path; V07–V12 (W-52b / W-53) extend the grid east.
//
// Heights [értelmezés] (TERV-2 7.4 V01 gives "h 38 (pálya), a víz h 0" and "a part 12 m magas"): the bridge deck and the
// banks h 38, the gorge floor h 26 (the kit bridge stands 12 m above its bed: W-50a), the Mitheithel's surface h 27.2.

export const AREA_ID = 'rivendell-road';
export const TERRAIN_AREA = 'rivendell';
export const PROPS_URL = 'assets/world/rivendell/props.json';
/** The baked tile range (W-52a tx 0–11; W-52b extends it east to tx 14: V07–V09, the Bruinen, the Ford). */
export const TILES = Object.freeze({ tx: Object.freeze([0, 14]), ty: Object.freeze([2, 11]), size: 64 });
/** The walkable rectangle (the edge walls stand on it). W-52b: x1 767 → 959. */
export const EDGE = Object.freeze({ x0: 1, y0: 129, x1: 959, y1: 767 });

/** Save block: state.world.rivendellRoad (additive, optional; its fields are filled on load). */
export const SAVE_KEY = 'rivendellRoad';
export function newRoadWorld() {
  return {
    v: 1,
    got: {}, //        picked loot spots (VT-1, VT-2, the hoard …) → true
    seen: {}, //       read lore cards → true
    rz1: false, //     RZ-1 the tower's rope used once (one-way: always usable from the top)
    rz3: { hits: 0, felled: false }, // RZ-3 the dead tree over the gully
    tower: { slain: false, petrified: false, collapsed: false }, // VE-14 (once)
    grey: false, //    Ú-22 the great grey warg-leader defeated (K9's mini)
    ve13Stone: false, // VE-13 turned to stone by the dawn (it never walks again: TERV-2 7.7 "amíg kővé nem vált")
    reached: {}, //    zones reached → true (the objective chain, the vista of V06)
    time: { story: 'rainDay', t: 0, dawns: 0 }, // 7.6: the rainy day → the rainy night (a rest or 18 min) → dawn (a wait)
    // W-52b (TERV-2 10.): the set-piece "Az ár" — done once ('water': the Riders driven into the water | 'survive'),
    // its tries, the rewards given; the chief of the orcs at V05 (Ú-18, once). Additive, optional (filled on load).
    flood: { done: false, branch: null, tries: 0, reward: false },
    chief: false,
  };
}

// ---------------------------------------------------------------------------------------------------------- places

/** Map heading (degrees clockwise from north). */
export const P = Object.freeze({
  /** where the hero comes out of the wilds west of the Bridge (the Shire's exit hook puts him here) */
  start: Object.freeze({ at: Object.freeze([34, 319]), heading: 90 }),
  bridge: Object.freeze({ c: Object.freeze([100, 320]), deck: 38, base: 26, water: 27.2, half: 21.4, arches: Object.freeze([86, 100, 114]), heads: Object.freeze([76, 124]) }),
  /** the stone ring at the western bridgehead (TERV-2 7.4 V01: 18 m Ø) */
  ring: Object.freeze([52, 334]),
  /** the elf-mark on the south parapet (K-39 #4 a ranger's mark, "a híd szabad") */
  mark: Object.freeze([103.5, 318.6]),
  /** the orc scouts' ruin at the east bridgehead (VE-01…04) */
  orcRuin: Object.freeze([172, 344]),
  /** the two dead travellers on the Road (K-39 #4 cards) */
  dead: Object.freeze([Object.freeze([238, 327.6]), Object.freeze([516, 325.2])]),
  /** VE-13's ridge track and its old fire */
  ridge: Object.freeze([418, 384]),
  ridgeFire: Object.freeze([411, 379]),
  ridgeTrees: Object.freeze([Object.freeze([424, 389]), Object.freeze([407, 390])]),
  /** V04 the clearing of the three stone trolls */
  clearing: Object.freeze({ c: Object.freeze([450, 520]), r: 15, h: 70 }),
  statues: Object.freeze({ c: Object.freeze([452, 525]) }),
  /** V05 the troll cave: the mouth (the kit's cave_shell origin), the room behind it, the crawl and its chamber */
  cave: Object.freeze({
    mouth: Object.freeze([500, 590.5]), floor: 74, roof: 77.5, top: 84,
    room: Object.freeze([494, 596, 506, 614]), // x0 y0 x1 y1 (12 × 18 m, 3.5 m — TERV-2 7.4 "18 × 12 m, 3,5 m")
    crawl: Object.freeze({ x0: 499.5, x1: 500.5, y0: 614, y1: 615.2, h: 1.0 }), // the back slit (1.0 m: crouch)
    chamber: Object.freeze([497.5, 615.2, 502.5, 619.4]),
    campFire: Object.freeze([497, 577]),
  }),
  /** V03 the tower ruin: the tower stump, its plateau, the cellar (≥ 4.8 m clear: NOTES-W51a), the ramp, the pillars */
  tower: Object.freeze({
    c: Object.freeze([300, 652]), plateau: Object.freeze({ c: Object.freeze([300, 644]), r: 34, h: 110 }),
    stair: Object.freeze([300, 655.6]),
    ringWall: Object.freeze({ c: Object.freeze([300, 644]), r: 30 }),
    cellar: Object.freeze({ x0: 295, y0: 630, x1: 305, y1: 638, floor: 104.6, under: 109.8, top: 110.3 }),
    ramp: Object.freeze({ a: Object.freeze([305, 634]), b: Object.freeze([318, 634]), half: 2.2 }),
    pillars: Object.freeze([Object.freeze([297.5, 634]), Object.freeze([302.5, 634])]),
    shaft: Object.freeze({ at: Object.freeze([300, 635.2]), r: 2.2 }),
    refuge: Object.freeze([300, 634]),
    hoard: Object.freeze([296.6, 636.6]),
    night: Object.freeze([288, 640]),
  }),
  /** RZ-1: the rope from the tower stair's top down to the rock shelf above the clearing (one-way) */
  rz1: Object.freeze({ top: Object.freeze([300, 656.8]), shelf: Object.freeze({ c: Object.freeze([440, 546]), half: Object.freeze([5, 3.5]), h: 74.2 }), land: Object.freeze([440, 545]) }),
  /** RZ-3: the gully between the Road's ridge and the clearing; the dead tree on its north rim */
  gully: Object.freeze({ y: 430, x0: 318, x1: 540, depth: 11, half: 3.6 }),
  rz3: Object.freeze({ foot: Object.freeze([430, 435.4]), far: Object.freeze([430, 424.4]), hits: 2, hitR: 3.4, deckHalf: 0.55 }),
  /** VT-1: the ledge under the Bridge (a rope from the deck, 10 m) */
  vt1: Object.freeze({ top: Object.freeze([82.6, 318.4]), shelf: Object.freeze({ c: Object.freeze([81.2, 312]), half: Object.freeze([1.7, 3.2]), h: 28.2 }), land: Object.freeze([81.4, 312.6]), loot: Object.freeze([80.6, 310.6]) }),
  /** VT-2: the chamber behind the cave's crawl */
  vt2: Object.freeze({ loot: Object.freeze([500, 617.6]) }),
  /** V06 the end of the cliff path: the lookout platform (Ú-22's fire) */
  lookout: Object.freeze({ c: Object.freeze([744, 477]), half: Object.freeze([14, 6]), fire: Object.freeze([742, 476]) }),
});

/** The fires (TV-1 / TV-2: TERV-2 7.4; LANTERNS in src/data/camp.js). `stand`: where the hero rests / arrives. */
export const FIRES = Object.freeze({
  'TV-1': Object.freeze({ id: 'TV-1', fire: Object.freeze([132, 331]), stand: Object.freeze({ at: Object.freeze([131, 327.4]), heading: 20 }), zone: 'V01', gate: 'k7' }),
  'TV-2': Object.freeze({ id: 'TV-2', fire: Object.freeze([458, 512]), stand: Object.freeze({ at: Object.freeze([455.4, 509.2]), heading: 45 }), zone: 'V04', gate: 'k8' }),
  // W-52b: TV-3 the set-piece's restart stone — the white stone at the game trail's foot (TERV-2 7.4 V08 [értelmezés]): no
  // fire, a rest point (`stone`); TV-4 the east bank's fire at the Ford (lit only after the set-piece: `after: 'flood'`)
  'TV-3': Object.freeze({ id: 'TV-3', fire: Object.freeze([866.9, 453.6]), stand: Object.freeze({ at: Object.freeze([867.8, 451.0]), heading: 110 }), zone: 'V08', gate: null, stone: true }),
  'TV-4': Object.freeze({ id: 'TV-4', fire: Object.freeze([934, 319]), stand: Object.freeze({ at: Object.freeze([931.4, 316.4]), heading: 45 }), zone: 'V09', gate: 'set', after: 'flood' }),
});
export const FIRE_IDS = Object.freeze(Object.keys(FIRES));

// ---------------------------------------------------------------------------------------------------------- the ways

/** The Road (TERV-2 7.4 V02: 5 m, muddy): west of the gorge, then east from the Bridge (values from the field: `auto`). */
export const ROAD = Object.freeze({
  west: Object.freeze([[0, 318], [40, 319], [77, 320]]),
  east: Object.freeze([[123, 320], [160, 322], [210, 326], [260, 322], [320, 318], [380, 322], [430, 326], [480, 322], [540, 316], [600, 318], [660, 324], [720, 320]]),
  width: 5,
  // W-52b V07: the Road's descent to the Ford (TERV-2 7.4: a narrow winding gully, 160 m, 8–12 m wide, rock walls
  // 6–15 m; h 60 → 18 — here down to the Ford's west bank). Explicit heights [x, y, h].
  descent: Object.freeze([[720, 320, 53], [750, 312, 47], [780, 302, 38], [808, 296, 29], [836, 298, 19], [858, 302, 10], [872, 302, 4], [886, 302, 1.0]]),
  descentHalf: 5,
  // the Ford (V09) and the Road up the east bank (h 0.4 water, the ford's stones h −0.1; the bank 4–6 m: TV-4 above)
  ford: Object.freeze([[886, 302, 1.0], [900, 301, -0.1], [916, 302, 0.2]]),
  east2: Object.freeze([[916, 302, 0.2], [926, 305, 4.6], [936, 310, 6.2], [959, 322, 7]]),
});
/** The side ways: to the tower (V03), the ridge track (VE-13, the gully's south rim), the loop to the clearing (V04). */
export const WAYS = Object.freeze({
  tower: Object.freeze([[296, 322], [292, 380], [288, 440], [296, 500], [302, 560], [300, 596], [300, 609]]),
  ridge: Object.freeze([[372, 323], [392, 350], [415, 380], [428, 408], [430, 423]]),
  loop: Object.freeze([[556, 320], [562, 370], [566, 420], [560, 470], [530, 505], [495, 520], [465, 521]]),
  toCave: Object.freeze([[462, 528], [480, 552], [494, 570], [500, 584]]),
});
/**
 * V06 the cliff path (TERV-2 7.4: 260 m, 1.5–3 m wide, two rope crossings): explicit heights [x, y, h]. The drop is
 * NORTH of it (the top of the 3/4 picture — NOTES-W51b): a ravine of the Bruinen's side, ~45 m deep.
 */
export const LEDGE = Object.freeze({
  pts: Object.freeze([[465, 521, 70.2], [500, 528, 73.2], [540, 532, 77], [580, 526, 78], [620, 516, 80], [660, 506, 82], [700, 496, 84], [740, 486, 86], [767, 480, 86]]),
  from: 2, //       the ledge (with its drop) starts at this point; before it the way from the clearing
  half: 1.6, //     the shelf's half-width (the rim is here, north)
  rimAt: 1.9, //    the wargs' edge line (map metres north of the centreline — just past the break)
  ravine: Object.freeze({ off: 16.1, r: 0.5, floor: 46, flat: 10.5, wall: 14 }),
  notches: Object.freeze([Object.freeze({ at: 612, w: 3.2 }), Object.freeze({ at: 692, w: 3.2 })]), // x of the two rope crossings
});
/** A polyline [[x, y, h?], …] offset sideways by `off` metres (+: left of the run — north of an eastward run). */
export function offsetLine(pts, off) {
  const r2 = (v) => Math.round(v * 100) / 100;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [r2(p[0] - (dy / l) * off), r2(p[1] + (dx / l) * off), p[2]];
  });
}
/** The ledge part of the cliff path (the drop north of it). */
export const ledgePts = () => LEDGE.pts.slice(LEDGE.from);
/** The rim line (the wargs' edges: LEDGE.rimAt north of the centreline). */
export const rimPts = () => offsetLine(ledgePts(), LEDGE.rimAt);
/**
 * The wargs' edges (NOTES-W51b contract, WORLD x / z): straight segments along the rim, the rope crossings left out
 * (their deck has its own hand-ropes); the drop is on the right of a → b (north) → side −1. `drop` ≈ the ravine's depth.
 */
export function ledgeEdges() {
  const rim = rimPts();
  const out = [];
  const cut = (x) => LEDGE.notches.some((n) => Math.abs(n.at - x) < n.w + 2.5);
  for (let k = 0; k + 1 < rim.length; k++) {
    const [ax, ay] = rim[k];
    const [bx, by] = rim[k + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4));
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const x0 = ax + (bx - ax) * t0;
      const x1 = ax + (bx - ax) * t1;
      if (cut(x0) || cut(x1)) continue;
      out.push({ ax: +x0.toFixed(2), az: -+(ay + (by - ay) * t0).toFixed(2), bx: +x1.toFixed(2), bz: -+(ay + (by - ay) * t1).toFixed(2), side: -1, drop: LEDGE.ravine.floor });
    }
  }
  return out;
}

/** The gorge of the Mitheithel (N → S): the centreline, the floor and bank heights, the walls' half-width. */
export const GORGE = Object.freeze({ pts: Object.freeze([[100, 120], [100, 250], [100, 390], [103, 520], [99, 650], [100, 776]]), floor: 26, bank: 38, flatTo: 19.2, wallTo: 21.0 });
/** The water bodies (src/render/atmosphere water, palette `bruinen`). */
export const WATER = Object.freeze([
  Object.freeze({ name: 'mitheithel', path: GORGE.pts, width: 38, level: 27.2, flow: 0.9 }),
]);

// ---------------------------------------------------------------------------------------------------------- zones

/**
 * The zones (TERV-2 7.4). `box`: map [x0, y0, x1, y1] for zoneAt; `built`: W-52a builds V01–V06 (W-52b V07–V09,
 * W-53 V10–V12 / VO1 switch theirs on); `gate`: the gate the zone's enemies belong to (src/data/gates.js).
 */
export const ZONES = Object.freeze({
  V01: Object.freeze({ id: 'V01', hu: 'Utolsó Híd', box: Object.freeze([0, 270, 200, 380]), built: true, gate: 'k7' }),
  V02: Object.freeze({ id: 'V02', hu: 'Az Út a Troll-vadonban', box: Object.freeze([200, 128, 768, 470]), built: true, gate: 'k8' }),
  V03: Object.freeze({ id: 'V03', hu: 'Toronyrom', box: Object.freeze([250, 560, 360, 700]), built: true, gate: 'k10' }),
  V04: Object.freeze({ id: 'V04', hu: 'A kőtrollok tisztása', box: Object.freeze([420, 470, 485, 560]), built: true, gate: 'k8' }),
  V05: Object.freeze({ id: 'V05', hu: 'Troll-barlang', box: Object.freeze([480, 560, 525, 625]), built: true, gate: 'k8p' }),
  V06: Object.freeze({ id: 'V06', hu: 'Szurdok-perem', box: Object.freeze([525, 470, 768, 560]), built: true, gate: 'k9' }),
  // W-52b: V07–V09 built (the descent, the upper shoal with the game trail down to it, the Ford)
  V07: Object.freeze({ id: 'V07', hu: 'Az Út ereszkedője', box: Object.freeze([720, 280, 868, 340]), built: true, gate: 'set' }),
  V08: Object.freeze({ id: 'V08', hu: 'Felső zátony', box: Object.freeze([768, 330, 905, 505]), built: true, gate: 'set' }),
  V09: Object.freeze({ id: 'V09', hu: 'Brúinen gázlója', box: Object.freeze([868, 270, 959, 340]), built: true, gate: 'set' }),
});
export const ZONE_ORDER = Object.freeze(['V05', 'V03', 'V04', 'V01', 'V09', 'V07', 'V08', 'V06', 'V02']); // (the small boxes first)
export const zoneBuilt = (id) => !!ZONES[id]?.built;
export function zoneAt(x, y) {
  for (const id of ZONE_ORDER) {
    const b = ZONES[id].box;
    if (b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return id;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------- the population (7.7)

const M = (id, type, at = null, heading = null, more = null) => Object.freeze({ id, type, at: at ? Object.freeze(at) : null, heading, ...(more || {}) });
const G = (o) => Object.freeze({ ...o, members: Object.freeze(o.members), patrol: o.patrol ? Object.freeze(o.patrol.map((p) => Object.freeze(p))) : null });

/**
 * The groups of 7.7 (TERV-2; the target level 12–16, the gates K7–K10 of TERV-2b). `time`: 'day' | 'night' | 'any';
 * `once`: never back after its death (saved); `owner`: 'pop' (the director) — every group of W-52a is the director's;
 * `arena`: the troll's arena id (area.js builds it); `ledge`: the wargs read ctx.wargArena.
 */
export const GROUPS = Object.freeze([
  // VE-01…04 the orc scouts at the east bridgehead (night: 2 small, archer, big; by day weakened: 2 small + archer)
  G({ id: 'VE-01n', ve: 'VE-01…04', zone: 'V01', time: 'night', at: [172, 344], heading: 250, mode: 'guard',
    members: [M('VE-01', 'orc-small', [168.5, 341.5], 250), M('VE-02', 'orc-small', [175.5, 340.5], 220), M('VE-03', 'orc-archer', [177, 349], 240), M('VE-04', 'orc-big', [170, 347], 250),
      // W-52b (NOTES-W51c, TERV-2b 4.5 P-O2): + the shield orc
      M('VE-04s', 'orc-shield', [166.5, 345.5], 245)] }),
  G({ id: 'VE-01d', ve: 'VE-01…04', zone: 'V01', time: 'day', at: [172, 344], heading: 250, mode: 'guard', weak: 0.8,
    members: [M('VE-01', 'orc-small', [168.5, 341.5], 250), M('VE-02', 'orc-small', [175.5, 340.5], 220), M('VE-03', 'orc-archer', [177, 349], 240)] }),
  // VE-05…07 the wolf pack (any time, W-13g) in the woods along the Road
  G({ id: 'VE-05', ve: 'VE-05…07', zone: 'V02', time: 'any', at: [352, 364], heading: 200, mode: 'patrol', patrol: [[352, 364], [330, 350], [300, 352], [330, 372]],
    members: [M('VE-05', 'wolf-leader'), M('VE-06', 'wolf'), M('VE-07', 'wolf')] }),
  // VE-13 the wandering stone-troll on the ridge track (night; it turns to stone in the dawn's light)
  G({ id: 'VE-13', ve: 'VE-13', zone: 'V02', time: 'night', at: [418, 384], heading: 200, mode: 'guard', arena: 'ridge',
    members: [M('VE-13', 'troll', [418, 384], 200)] }),
  // VE-14 the tower ruin's stone-troll (elite Ú-4b): at night out among the walls, by day in its cellar — once
  G({ id: 'VE-14n', ve: 'VE-14', zone: 'V03', time: 'night', at: [288, 640], heading: 160, mode: 'guard', arena: 'tower', once: 'tower',
    members: [M('VE-14', 'troll-tower', [288, 640], 160)] }),
  G({ id: 'VE-14d', ve: 'VE-14', zone: 'V03', time: 'day', at: [300, 634], heading: 90, mode: 'guard', arena: 'tower', once: 'tower',
    members: [M('VE-14', 'troll-tower', [300, 634], 90)] }),
  // VE-15…18 the orc band camped before the troll cave (night, round its fire)
  G({ id: 'VE-15', ve: 'VE-15…18', zone: 'V05', time: 'night', at: [497, 574], heading: 180, mode: 'guard', fire: [497, 577],
    members: [M('VE-15', 'orc-small', [493.5, 575.5], 120), M('VE-16', 'orc-small', [500.5, 579.5], 250), M('VE-17', 'orc-archer', [494, 580], 160), M('VE-18', 'orc-big', [501, 573.5], 200),
      // W-52b (NOTES-W51c / W51d, TERV-2b 4.5 P-O3): small ×3, archer ×2, torch, shield, big + the chief at the fire (Ú-18,
      // once: `mini`), two sleepers in the cave's mouth (the chief's horn calls them: `passive`), the chained hill troll
      M('VE-15b', 'orc-small', [490.5, 571.5], 100), M('VE-17b', 'orc-archer', [505.5, 578.5], 220), M('VE-15t', 'orc-torch', [488.5, 578], 90),
      M('VE-15s', 'orc-shield', [503.5, 570.5], 200), M('U-18', 'orc-chief', [497, 572.6], 180, { mini: 'chief' }),
      M('VE-15z1', 'orc-small', [498.2, 589.2], 180, { passive: true }), M('VE-15z2', 'orc-small', [501.8, 589.4], 180, { passive: true }),
      M('PO3-ht', 'hill-troll', [513, 566], 220, { arena: 'camp' })] }),
  // W-52b (NOTES-W51c, TERV-2b 4.5 P-O1): the scouts 20–30 m before the bridgehead ruin, towards the Bridge (their horn
  // rouses VE-01…04); by day weakened, like the bridge orcs
  G({ id: 'PO1-V01', ve: 'P-O1 V01', zone: 'V01', time: 'night', at: [150, 340], heading: 250, mode: 'guard',
    members: [M('PO1-a', 'orc-scout', [148, 337.5], 250), M('PO1-b', 'orc-scout', [152.5, 342.5], 240), M('PO1-c', 'orc-scout', [146, 344], 260)] }),
  G({ id: 'PO1-V01d', ve: 'P-O1 V01', zone: 'V01', time: 'day', at: [150, 340], heading: 250, mode: 'guard', weak: 0.8,
    members: [M('PO1-a', 'orc-scout', [148, 337.5], 250), M('PO1-b', 'orc-scout', [152.5, 342.5], 240), M('PO1-c', 'orc-scout', [146, 344], 260)] }),
  // V02 by night: a scout line + a torch orc among the pines (the area's tree source: ctx.treeSource)
  G({ id: 'PO1-V02', ve: 'P-O1 V02', zone: 'V02', time: 'night', at: [572, 370], heading: 200, mode: 'guard',
    members: [M('PO1-d', 'orc-scout', [566, 366], 210), M('PO1-e', 'orc-scout', [572, 368.5], 190), M('PO1-f', 'orc-scout', [578, 366], 200), M('PO1-t', 'orc-torch', [572, 376], 200)] }),
  // W-52b (NOTES-W51d, TERV-2b 4.5 P-V2): the wolfrider raids — 2 riders + 2 wargs on open ground (≥ 30 × 30 m: the burnt
  // glade by the Road, the rocky saddle before the cliff path — gen-road.mjs keeps them free of trees)
  G({ id: 'PV2-V02', ve: 'P-V2 V02', zone: 'V02', time: 'night', at: [664, 340], heading: 270, mode: 'guard',
    members: [M('PV2-a', 'wolfrider', [668, 344], 270), M('PV2-b', 'wolfrider', [668, 336], 270), M('PV2-c', 'warg', [673, 342], 270), M('PV2-d', 'warg', [673, 337], 270)] }),
  G({ id: 'PV2-V06', ve: 'P-V2 V06', zone: 'V06', time: 'night', at: [522, 526], heading: 270, mode: 'guard', ledge: true,
    members: [M('PV2-e', 'wolfrider', [528, 529], 270), M('PV2-f', 'wolfrider', [528, 522], 270), M('PV2-g', 'warg', [533, 527], 270), M('PV2-h', 'warg', [533, 521], 270)] }),
  // W-52b (NOTES-W51d, TERV-2b 4.5 "(+) crebain"): one flock per zone by day, over its ground (the hiding spots: the
  // tree crowns, the foot of a rock wall — ctx.crebainArena.shelter)
  G({ id: 'CR-V01', ve: 'crebain V01', zone: 'V01', time: 'day', at: [160, 352], heading: 0, mode: 'guard', members: [M('CR-1', 'crebain', [160, 352], 0, { birds: 16 })] }),
  G({ id: 'CR-V02', ve: 'crebain V02', zone: 'V02', time: 'day', at: [400, 340], heading: 0, mode: 'guard', members: [M('CR-2', 'crebain', [400, 340], 0, { birds: 18 })] }),
  G({ id: 'CR-V03', ve: 'crebain V03', zone: 'V03', time: 'day', at: [292, 612], heading: 0, mode: 'guard', members: [M('CR-3', 'crebain', [292, 612], 0, { birds: 14 })] }),
  G({ id: 'CR-V05', ve: 'crebain V05', zone: 'V05', time: 'day', at: [500, 566], heading: 0, mode: 'guard', members: [M('CR-5', 'crebain', [500, 566], 0, { birds: 14 })] }),
  G({ id: 'CR-V06', ve: 'crebain V06', zone: 'V06', time: 'day', at: [640, 514], heading: 0, mode: 'guard', members: [M('CR-6', 'crebain', [640, 514], 0, { birds: 18 })] }),
  // VE-08…12 the wargs on the cliff path (night): the leader + 3 (Ú-5), pinning the hero against the drop
  G({ id: 'VE-08', ve: 'VE-08…12', zone: 'V06', time: 'night', at: [655, 500], heading: 280, mode: 'guard', ledge: true,
    members: [M('VE-08', 'warg-leader', [662, 500], 280), M('VE-09', 'warg', [652, 501], 280), M('VE-10', 'warg', [668, 497], 280), M('VE-11', 'warg', [646, 505], 280)] }),
  // Ú-22 the great grey warg-leader + 2 wargs at the lookout's fire (K9's mini-boss, TERV-2b; once) [értelmezés: placed here]
  G({ id: 'U-22', ve: 'Ú-22', zone: 'V06', time: 'night', at: [744, 478], heading: 270, mode: 'guard', ledge: true, once: 'grey', fire: [742, 476],
    members: [M('U-22', 'warg-grey-leader', [748, 478], 270), M('U-22a', 'warg', [738, 481], 270), M('U-22b', 'warg', [740, 473], 270)] }),
]);
export const GROUP_BY_ID = Object.freeze(Object.fromEntries(GROUPS.map((g) => [g.id, g])));

/** 7.7 "Populáció: ork 8 · farkas 3 · varg 4 · troll 2" (+ the Lovasok of W-52b) — the families of the W-52a groups. */
export const CHECK_77 = Object.freeze({ orc: 8, wolf: 3, warg: 4, troll: 2 });
/**
 * W-52b: the road's count with the W-51c / W-51d placements (TERV-2b 4.5): the 7.7 orcs 8 + V01's shield orc + the
 * scouts of V01 (3) and V02 (3 + the torch orc) + P-O3's 4 more and 2 sleepers at V05 = 22; the wargs 4 + 2 × 2 of the
 * raids = 8; the trolls 2 + the chained hill troll; the wolfriders 4; the crebain flocks 5. The minis (Ú-22, Ú-18) apart.
 */
export const CHECK_W52B = Object.freeze({ orc: 22, wolf: 3, warg: 8, troll: 2, hillTroll: 1, wolfrider: 4, crebain: 5 });
export function familyOf(type) {
  if (type === 'wolfrider') return 'wolfrider';
  if (type === 'crebain') return 'crebain';
  if (type === 'hill-troll') return 'hillTroll';
  if (/^orc/.test(type)) return 'orc';
  if (/^wolf/.test(type)) return 'wolf';
  if (/^warg-grey/.test(type)) return 'wargGrey';
  if (/^warg/.test(type)) return 'warg';
  if (/^troll/.test(type)) return 'troll';
  return 'other';
}
/**
 * The 7.7 count: the distinct VE members (a day / night pair of one VE counts once; the Ú-22 / Ú-18 minis apart).
 * `w52a`: only the 7.7 table's own members (VE-01 … VE-18) — W-52b's placements are counted by `CHECK_W52B`.
 */
export function populationCount(w52a = false) {
  const seen = new Map();
  for (const g of GROUPS) {
    if (g.id === 'U-22') continue;
    for (const m of g.members) {
      if (m.mini || (w52a && !/^VE-\d\d$/.test(m.id))) continue;
      if (!seen.has(m.id) || g.time === 'night') seen.set(m.id, familyOf(m.type));
    }
  }
  const out = { orc: 0, wolf: 0, warg: 0, troll: 0, other: 0 };
  for (const f of seen.values()) out[f] = (out[f] || 0) + 1;
  return out;
}
/** The director's reach (m): spawn within, despawn beyond (and not fighting), never closer than notNear. */
export const ACT = Object.freeze({ spawnR: 110, despawnR: 150, notNearR: 30, tick: 20 });

// ---------------------------------------------------------------------------------------------------------- loot

/**
 * The placed loot of W-52a (TERV-2 7.4 / 11.1). The weapons of 8.2 / 8.4 that have no item yet (W-59) are kept as a
 * saved mark `got.<id>` and named in the toast; the rest are real items / ring / treasure.
 */
export const LOOT = Object.freeze({
  vt1: Object.freeze({ items: Object.freeze([['smithIron', 2], ['athelas', 1]]), treasure: 0 }),
  vt2: Object.freeze({ items: Object.freeze([]), treasure: 60, pending: 'old-elven-dagger' }),
  hoard: Object.freeze({ items: Object.freeze([['ancientWork', 2], ['troll-bronze-ring', 1]]), treasure: 150, pending: 'troll-hoard-blade' }),
});
/** The pending weapons' Hungarian names (TERV-2 8.2 / 8.4; the items are W-59's). */
export const PENDING_HU = Object.freeze({ 'old-elven-dagger': 'régi tünde tőr', 'troll-hoard-blade': 'a troll-kincs régi pengéje' });

// ---------------------------------------------------------------------------------------------------------- the time (7.6)

/**
 * The moods of the road (TERV-2 7.6): `rainDay` the first entry (the atmosphere's `morning` slot with rain: daylight —
 * the trolls' bane even under the clouds [értelmezés]), `rainNight` after a rest or 18 minutes (the `night` slot,
 * rain), `dawn` a wait at a fire by night ("Várakozás hajnalig": 40 s of clear dawn, then the rainy day again).
 */
export const TIME = Object.freeze({ nightAfterS: 18 * 60, dawnS: 40, slots: Object.freeze({ rainDay: 'morning', rainNight: 'night', dawn: 'dawn' }) });

// ---------------------------------------------------------------------------------------------------------- the objective chain

/**
 * The main objective's steps (the W-63 map marker: ctx.mainObjective). `done(R)`: R = the save block + the lit fires.
 * The chain stops at the built world's edge: after V06 the lookout (W-52b goes on down the game trail, RZ-2).
 */
export const STEPS = Object.freeze([
  Object.freeze({ id: 'bridge', target: Object.freeze([132, 331]), line: 'Kelj át az Utolsó Hídon.', done: (R) => R.lit.includes('TV-1') }),
  Object.freeze({ id: 'clearing', target: Object.freeze([458, 512]), line: 'Az Út a Troll-vadonon át — keresd a régi tűzhelyet a dombok között.', done: (R) => R.lit.includes('TV-2') }),
  Object.freeze({ id: 'ledge', target: Object.freeze([744, 478]), line: 'A szurdok peremén kelet felé, a Brúinen völgye fölé.', done: (R) => !!R.reached.lookout }),
  // W-52b: the game trail down to the upper shoal (RZ-2), the set-piece, the Ford, TV-4 (then the chain waits for W-53)
  Object.freeze({ id: 'trail', target: Object.freeze([867.8, 451.0]), line: 'A perem végéről egy vadcsapás vezet le a Brúinen partjára.', done: (R) => !!R.reached.V08 || !!R.road?.flood?.done }),
  Object.freeze({ id: 'flood', target: Object.freeze([879, 430]), line: 'A felső zátony: tartsd távol a Lovasokat tűzzel, amíg jön az ár.', done: (R) => !!R.road?.flood?.done }),
  Object.freeze({ id: 'ford', target: Object.freeze([934, 319]), line: 'Kelj át a Gázlón, és gyújtsd meg a keleti part tüzét.', done: (R) => R.lit.includes('TV-4') }),
  Object.freeze({ id: 'onward', target: Object.freeze([952, 320]), line: 'Az ösvény Völgyzugoly felé: a keleti part fölött egy tünde vár.', done: () => false }), // (W-53: the hub's hook — HUB_EXIT)
]);

// ---------------------------------------------------------------------------------------------------------- Hungarian lines

/** UI strings of the area (Hungarian; names per TERV-2 7.3: [ellenőrizendő] ones noted there). */
export const LINES = Object.freeze({
  intro: 'Október 18. Eső. Az Utolsó Híd a Mitheithel szurdoka fölött.',
  arrive: 'Völgyzugoly felé — az Utolsó Híd',
  litTitle: 'Tábortűz',
  lit1: 'Meggyújtod a hídfő tüzét. Az eső sziszeg a parázson.',
  lit2: 'A trollok régi tűzhelye — újra ég.',
  rest: '{interact} Pihenés a tűznél',
  light: '{interact} A tűz meggyújtása',
  markPrompt: '{interact} Megnézed a korlát jelét',
  markTitle: 'Kósza-rovás a korláton',
  markBody: 'Egy halvány, ezüstös levél-csillag és alatta a kószák rovása: „a híd szabad”. Valaki előtted járt, nem sokkal ezelőtt.',
  deadPrompt: '{interact} Megnézed a halottat',
  deadTitle: 'Halott utazó',
  deadBody: [
    'Egy utazó a sárban, a köpenye szakadt. A táskája üres — de a karmolások nem késtől valók. A Troll-vadon nem az utazók földje.',
    'Csontok és egy elhajított bot az út szélén. Valami nagy és nehéz járt itt: a fakéreg vállmagasságban lehorzsolva, két ember magasan.',
  ],
  trollsPrompt: '{interact} Megnézed a kőszobrokat',
  trollsTitle: 'A három kőtroll',
  trollsBody: 'Itt vitatkoztak hajnalig, hogyan főzzék meg a foglyaikat — és a kelő nap kővé dermesztette őket. Az egyikük füle mögött madár fészkel.',
  ropeDown: '{interact} Leereszkedsz a kötélen',
  ropeUp: '{interact} Felmászol a kötélen',
  rz1Prompt: '{interact} Kötél a torony csonkján — leereszkedsz a sziklára',
  rz1Done: 'Lecsúszol a kötélen a tisztás fölötti sziklára. A kötél fent marad — visszafelé nem vezet.',
  rz3Near: 'Elhalt fa a vízmosás peremén — {heavy} két nehéz ütéssel átdöntheted a szakadék fölé',
  rz3Far: 'A túlparton egy elhalt fa hajlik a vízmosás fölé — innen nem éred el.',
  rz3Hit: 'A fa megreccsen.',
  rz3Light: 'Ehhez nehéz ütés kell.',
  rz3Fell: 'A fa átzuhan a vízmosáson: rövidebb út a tisztás és az Út között.',
  lootPrompt: '{interact} Felveszed',
  hoardPrompt: '{interact} A troll kincse',
  hoardGuarded: 'A troll kincse — amíg a gazdája él, nem nyúlhatsz hozzá.',
  crawl: 'Egy keskeny rés a barlang hátuljában — {crouch} guggolva átférsz.',
  swept: 'A Mitheithel sodrása elkap — a parton kapaszkodsz ki, sajgó tagokkal.',
  fallDeath: 'Lezuhantál.',
  ledgeFall: 'Lezuhantál a sziklaperemről.',
  waitDawn: 'Várakozás hajnalig',
  waitDawnDone: 'Pirkad — a felhők felszakadnak.',
  waitNo: 'Csak éjjel várhatsz a hajnalra.',
  waitSoon: 'Esteledik a Troll-vadonban.',
  dawnBanner: 'Hajnal',
  nightBanner: 'Esős éj',
  lookout: 'A perem végén szétnyílik a völgy: lent, a fák között a Brúinen ezüstös csíkja. Valahol ott van a Gázló.',
  petrified: 'A napfény kővé dermeszti a trollt.',
  towerSlain: 'A toronyrom trollja elesett.',
  greySlain: 'A nagy szürke varg-vezér elesett.',
  pending: (hu) => `${hu} — a fegyver még nincs a játékban (W-59), a helye megjegyezve.`,
});

// ============================================================================================================ W-52b
// "Völgyzugoly felé II": V07–V09 and the set-piece "Az ár" (TERV-2 7.4 V07–V09, 7.5 RZ-2 / RZ-4, 7.6 the clear cold
// afternoon, 10.1–10.4). Map metres as above; the river runs north → south (the flood's white horses come down it).

/**
 * The Bruinen (the Loudwater [ellenőrizendő]): its centreline N → S, the bed's half-width to the bank, the water's
 * surface, the bed. W-69: a barrier — the ACTOR_ONLY walls along its banks (ford.js) — except at the Ford (`ford`: the
 * stones 0.5 m under the surface, 40 m wide: TERV-2 7.4 V09 "0,3–0,6 m mély").
 */
export const BRUINEN = Object.freeze({
  pts: Object.freeze([[924, 772], [918, 690], [912, 610], [909, 540], [908, 480], [908, 400], [905, 360], [901, 322], [900, 282], [902, 240], [906, 180], [910, 120]].map((p) => Object.freeze(p))),
  half: 15, //       the bed's half-width (the bank's top)
  level: 0.4, //     the surface
  bed: -1.6, //      the deep bed (a barrier: walls)
  width: 28, //      the W-35 water strip
  flow: 1.6,
  ford: Object.freeze({ c: Object.freeze([902, 301]), half: Object.freeze([16, 9]), bed: -0.1, width: 41 }),
});
/** The river's centre x at a map y (the polyline is monotonic in y). */
export function bruinenX(y) {
  const p = BRUINEN.pts;
  for (let k = 0; k + 1 < p.length; k++) {
    const [ax, ay] = p[k];
    const [bx, by] = p[k + 1];
    if ((y <= ay && y >= by) || (y >= ay && y <= by)) return ax + ((bx - ax) * (y - ay)) / (by - ay || 1);
  }
  return y > p[0][1] ? p[0][0] : p[p.length - 1][0];
}

/**
 * V08 the upper shoal (TERV-2 7.4: a gravel bank 50 × 25 m between the Bruinen and a 12 m rock wall, h 2–6; 4 big
 * stones for cover; the game trail's foot west, a narrow bank path south towards the Ford, 120 m).
 * `waterX`: the waterline along the shoal (where the baked ground meets the surface — qa/boss/flood.mjs N1 measures it);
 * `floodLine`: 14 m from the water (TERV 10.1 "a zátony keleti 14 m-es sávja … halálos") — the white stones stand on it;
 * `riderBand`: 6 m from the water (where the broken Riders back away to).
 */
export const SHOAL = Object.freeze({
  c: Object.freeze([879, 430]), half: Object.freeze([13, 25]), h: 3.0,
  x0: 866, x1: 892, y0: 405, y1: 455,
  trigX: 870.5, //   the set-piece starts east of this (TV-3's stone at the trail's foot stays outside)
  waterX: 893.9,
  floodLine: 879.9,
  riderBand: 887.9,
  /** the 4 big stones (kit `ford_rock_cover`, 2.3 m: cover) — at the wall's foot, on the safe side of the flood line */
  covers: Object.freeze([Object.freeze([871.5, 446, 20]), Object.freeze([875.5, 431, 75]), Object.freeze([870.5, 418, 140]), Object.freeze([877, 411, 200])]),
  /** the white stones of the flood line (kit `white_stone` × 0.42, at these y) [értelmezés: "jelölt fehér kövek = ár-vonal"] */
  lineStones: Object.freeze([408, 415, 422, 429, 436, 443, 450]),
});

/**
 * RZ-2 the game trail from the cliff path's lookout down to the shoal (TERV-2 7.4 V06 / 7.5: ~140 m). The terrain is a
 * steep hillside band (≤ 36°, walkable: the controller's limit is 45°) from the lookout to the top of the shoal's wall,
 * then a cut ramp through the wall (≤ 32°); the trail itself zigzags down it (the splat path, the visual).
 * `foot`: where it reaches the shoal; `safe6`: its first 6 m above the foot — out of the flood's reach (10.1).
 */
export const TRAIL = Object.freeze({
  band: Object.freeze({ a: Object.freeze([758, 474, 86]), b: Object.freeze([848, 448, 16]), half: 18, edge: 12 }),
  cut: Object.freeze([Object.freeze([758, 474, 86]), Object.freeze([838, 451, 23.8]), Object.freeze([866, 449, 3.2])]),
  cutHalf: 2.4,
  path: Object.freeze([[756, 476], [773.7, 477.8], [781.6, 454.7], [803.6, 473.3], [812.4, 445.9], [833.8, 462.5], [843, 450], [854, 449.6], [866, 449]].map((p) => Object.freeze(p))),
  foot: Object.freeze([866, 449]),
  safe6: Object.freeze({ x0: 859.5, x1: 866, y0: 446.5, y1: 451.5 }),
});

/** RZ-4 the bank path from the shoal's south end to the Ford's west bank (TERV-2 7.4 V08 "parti ösvény … 120 m"). */
export const BANK_PATH = Object.freeze({
  pts: Object.freeze([[882, 406, 3], [885, 382, 2.8], [887, 354, 2.4], [886, 328, 2.0], [884, 314, 1.2], [886, 307, 0.2]].map((p) => Object.freeze(p))),
  half: 1.7,
  /** closed before the set-piece (the Riders' horses stand on it): a wall across at this y */
  gateY: 398,
});

/** V07: the Road's descent is barred by broken branches before the set-piece [értelmezés: TERV "letört ágak"]. */
export const V07_BAR = Object.freeze({ c: Object.freeze([812, 296.5]), half: Object.freeze([1.2, 7.5]) });

/** V09: the lore card of the drifting cloaks (west bank); the Glorfindel cameo's light over the Ford (10.1, 120 m). */
export const FORD_P = Object.freeze({
  cloaks: Object.freeze([884.5, 296.5]),
  light: Object.freeze([902, 300, 3.6]),
});

/**
 * The set-piece "Az ár" (TERV-2 10.1–10.2): the two Riders on foot with RESOLVE (600 each, not life — the water takes
 * them, the W-25b life does not apply here), the 120 s timer, the flood. The resolve cuts of 10.1: a torch hit −60, a
 * lamp / lamp oil / firework (here: every other fire — the flame sweep, a fire row, a fire invocation) −80, a blade of
 * Westernesse −40 + 50 % of its damage, Elbereth −100 (+ the spell's own 90 f falter), any other blow 10 % of its damage.
 */
export const FLOOD = Object.freeze({
  timerS: 120, //    from the arrival on the shoal to the flood
  warnS: 4, //       the rumble (and the white stones' glow) before the flood
  surgeS: 20, //     the deadly band lasts this long; at its end the wave reaches the Riders wherever they are
  earlyS: 6, //      both broken: the flood comes this soon (≥ warnS) [értelmezés: the hero need not wait out the timer]
  resolve: 600,
  cut: Object.freeze({ torch: 60, fire: 80, westernesse: 40, westernesseShare: 0.5, elbereth: 100, otherShare: 0.1 }),
  cryEveryF: 600, // the two cry in turn, at most once per 10 s (10.2 #3)
  pincer: Object.freeze({ within: 6, signalF: 40, delayF: 20, everyF: 480 }), // 10.2 #4
  foam: Object.freeze({ n: 6, speed: 8, from: 520, to: 250, lane: 3.2 }), // the white horses (kit foam_horse_a / _b / foam_crest)
  /** where the Riders come up the bank path onto the shoal, and their horses on that path [értelmezés] */
  entry: Object.freeze([Object.freeze([883, 401]), Object.freeze([886.5, 398])]),
  horses: Object.freeze([Object.freeze([884.2, 389, 10]), Object.freeze([887.4, 383, 350])]),
  /** the Riders keep to the shoal (+ the trail's first 6 m): their ground */
  ground: Object.freeze({ x0: 859.5, x1: 893.6, y0: 400, y1: 455.5 }),
  rewards: Object.freeze({
    water: Object.freeze({ xp: 1200, ancientWork: 2, pending: 'elven-short-bow' }), // + Glorfindel's bow at the porch (W-53)
    survive: Object.freeze({ xp: 700, ancientWork: 1 }),
  }),
});
/**
 * The resolve cut of one hit in the set-piece (TERV-2 10.1): `base` is the rider AI's own classification (cutOf: kind
 * flameSweep | torch | fire | westernesse | other, with the hit's damage).
 */
export function floodCut(e, base) {
  const b = base(e);
  const C = FLOOD.cut;
  const dmg = Math.max(0, e.damage || 0);
  if (b.kind === 'torch') return { kind: 'torch', cut: C.torch };
  if (b.kind === 'flameSweep' || b.kind === 'fire') return { kind: b.kind, cut: C.fire };
  if (b.kind === 'westernesse') return { kind: 'westernesse', cut: C.westernesse + C.westernesseShare * dmg };
  return { kind: 'other', cut: C.otherShare * dmg };
}
/** Is a map point in the flood's deadly band (east of the flood line, on the shoal or the bank path's head)? */
export function inFloodBand(x, y) {
  return x >= SHOAL.floodLine && x <= SHOAL.waterX + 4 && y >= SHOAL.y0 - 6 && y <= SHOAL.y1 + 1;
}
/** Is a map point on the shoal (the set-piece's trigger: its floor east of the trail's foot)? */
export function onShoal(x, y) {
  return x >= SHOAL.trigX && x <= SHOAL.waterX + 2 && y >= SHOAL.y0 && y <= SHOAL.y1;
}

/**
 * The invisible fences of V07–V09 (ACTOR_ONLY, ford.js; the W-40f / W-69 mechanism): the old map edge at x 767 stays
 * shut except for the descent's gully (the hills east of it are not part of the road), the game trail's corridor down
 * the hillside (its two sides and the rim of the shoal's 12 m wall: no lethal fall off the wall from the trail), the
 * east bank's camp round TV-4 (north and south), the beaches south of the Ford. Polylines of map [x, y].
 */
export const FENCES = Object.freeze([
  Object.freeze({ id: 'edge767-south', pts: Object.freeze([[767, 129], [767, 297]]) }),
  Object.freeze({ id: 'edge767-north', pts: Object.freeze([[767, 317], [767, 456.8], [844.1, 434.5], [864.6, 436], [864.6, 446.6]]) }),
  Object.freeze({ id: 'trail-north', pts: Object.freeze([[770.5, 484.2], [851.9, 461.5], [864.6, 461.2], [864.6, 451.4]]) }),
  Object.freeze({ id: 'shoal-north-rim', pts: Object.freeze([[866, 456.2], [893.5, 456.2]]) }),
  Object.freeze({ id: 'eastbank-north', pts: Object.freeze([[919.5, 334], [959, 334]]) }),
  Object.freeze({ id: 'eastbank-south', pts: Object.freeze([[917.5, 289], [959, 289]]) }),
  Object.freeze({ id: 'westbeach-south', pts: Object.freeze([[866, 289], [888.5, 289]]) }),
].map((f) => Object.freeze({ ...f, pts: Object.freeze(f.pts.map((p) => Object.freeze(p))) })));

// (the pure part of ford.js: the node QA builds the same walls)
/** The wall's numbers (map metres): its half-thickness, how far it reaches below / above the water, the sampling step. */
export const WALL = Object.freeze({ half: 0.2, below: 4, above: 60, step: 2, search: 0.25 });
/** The Ford's open rectangle (map): no bank walls inside it; the cross walls on its north / south edge over the deep bed. */
export const FORD_OPEN = Object.freeze({ x0: 884, x1: 920, y0: 292, y1: 310 });

/**
 * The bank points of the Bruinen (pure: `ground(x, y)` the baked height): for each side (−1 west, +1 east) every
 * WALL.step m of y, the first point out from the centreline where the ground reaches the surface − 0.25 m. Inside the
 * Ford's rectangle no point (null) — the cross walls close it.
 */
export function bankRings(ground, y0 = 130, y1 = 766) {
  const lvl = BRUINEN.level - 0.25;
  const rings = { west: [], east: [] };
  for (let y = y0; y <= y1 + 1e-6; y += WALL.step) {
    const c = bruinenX(y);
    const inFord = y >= FORD_OPEN.y0 && y <= FORD_OPEN.y1;
    for (const [side, list] of [[-1, rings.west], [1, rings.east]]) {
      if (inFord) {
        list.push(null);
        continue;
      }
      let at = null;
      for (let d = 2; d <= BRUINEN.half + 8; d += WALL.search) {
        const x = c + side * d;
        if (ground(x, y) >= lvl) {
          at = [+x.toFixed(2), +y.toFixed(2)];
          break;
        }
      }
      list.push(at);
    }
  }
  return rings;
}

// --- W-52b strings begin (Hungarian UI lines of V07–V09 and "Az ár"; names: TERV-2 7.3 — [ellenőrizendő] ones there) ---
export const LINES_FORD = Object.freeze({
  title: 'Az ár',
  riders: 'A két Lovas — elszántság',
  arrive: 'A felső zátony',
  intro: 'Október 20., délután. Lent, a Gázlónál a Kilenc vágtat — egy fehér ló a túlpartra ér. Két fekete alak megtorpan, szimatol… a köpenyed szagát érzik. Felfordulnak a zátonyra.',
  timer: (s) => `Az ár: ${s} s`,
  rumble: 'Mély dübörgés a folyó felől — menekülj a fehér kövek mögé!',
  flood: 'Az ár! Fehér lovak a habokban…',
  broken: 'A Lovas meghátrál a víz felé.',
  bothBroken: 'Mindkét Lovas a víz szélén áll — a folyó felől dübörgés közeledik.',
  swept: 'Az ár elsodorja a Lovasokat.',
  winWater: '„A vízbe!” — tűzzel kergetted a Lovasokat az árba.',
  winSurvive: 'Túlélted az árt. A Lovasokat elsodorta a víz.',
  rewardWater: (xp) => `+${xp} tapasztalat · 2 ősi kovácsmunka. Glorfindel a tornácon vár rád (Völgyzugoly).`,
  rewardSurvive: (xp) => `+${xp} tapasztalat · 1 ősi kovácsmunka.`,
  drowned: 'Elsodort az ár.',
  restart: 'A fehér kő a vadcsapás alján — innen próbálhatod újra.',
  silence: 'Csend. A víz lassan elcsendesedik; messziről tünde-kürt szól.',
  trailBack: 'A Lovasok elállják az utat — nincs visszaút, csak az ár.',
  bankShut: 'A parti ösvényen a Lovasok lovai állnak — erre most nem mehetsz.',
  v07Bar: 'Letört ágak és friss patanyomok torlaszolják az utat. Lent, a Gázlónál a Kilenc — erre most nem mehetsz le. Keresd a szurdok-perem végét.',
  stonePrompt: '{interact} Pihenés a fehér kőnél',
  stoneTitle: 'A fehér kő',
  tv4Light: 'A keleti part tüze ég. Mögötted a Brúinen zúg.',
  tv4Shut: 'Előbb a zátony — a Gázlónál még ott a Kilenc.',
  cloaksPrompt: '{interact} Megnézed a sodródó köpenyeket',
  cloaksTitle: 'Fekete köpenyek a vízben',
  cloaksBody: 'Szakadt fekete köpenyek akadtak fenn a gázló kövein. A lovaknak nyoma sincs — az ár elvitte őket. A víz még mindig hidegebb, mint kellene.',
  deep: 'Itt mély és sebes a Brúinen — csak a Gázlón kelhetsz át.',
  chiefSlain: 'Az ork-főnök elesett.',
});
// --- W-52b strings end ---

// --- W-53: the Ford → Rivendell hook (src/areas/rivendell) ---
/** The way on from the east bank (the Road's end above the Ford): after "Az ár" the hub page takes over. */
export const HUB_EXIT = Object.freeze({ at: Object.freeze([954, 321]), r: 3.2 });
export const HUB_URL = 'index.html?area=rivendell&extra=areas/rivendell/area.js';
export const LINES_HUB = Object.freeze({
  prompt: 'E / Y: Tovább Völgyzugolyba',
  shut: 'Az út a Gázló után vezet tovább.',
});
// --- W-53 end ---
