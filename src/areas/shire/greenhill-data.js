// W-40c: the data of the Shire's third part — M07 the Green Hill Country (Zöld-dombvidék [ellenőrizendő]) and MO6 the
// drovers' camp (TERV-2 3.3 M07 / MO6, 3.4 RM-3, 3.5 "Esős délután" + the rain, 3.6 ME-05…ME-08 / ME-R2, "korai túl
// erős ellenfél", 3.7 MT-3, 3.8 the MO6 / M07 loot, 4.2 the M07 art row; 2.2 row 5 — the canon scene: the Rider on the
// lane, the hero hides in the hollow under a great tree's roots, FR I/3, another tree [értelmezés]).
// Pure data + geometry helpers (no three, no DOM): the node QA, the layout / props generator
// (tools/shire/gen-greenhill.mjs) and the area (greenhill.js) all read the SAME lanes, gaps and hiding spots.
//
// Coordinates: MAP metres (x east, y north), world X = x, Z = −y. Headings: degrees clockwise from north.
// Layout decisions [értelmezés] (TERV-2 1.2 rule 1: the camera at +45° stands south-west and looks north-east, so the
// tallest ridge is put north-east of the lanes; the TERV ridge at (640, 220) h 70 would face the camera and is a
// gentler h ≈ 41 back; the four ridges are h ≈ 38–55):
//   L1  the main sunken lane (the Rider's beat, ME-R2): from the green lane of M06 south, then east in steps (its N–S
//       and E–W runs are 45° to the camera, both read) to the east end towards Woody End (W-40d) — 274 m, the beat out
//       and back ≈ 548 m ("~520 m, 2 kör");
//   L2  the branch from the first crossing south-west down to the MO6 camp;
//   L3  the branch from the third crossing south round the ridge, west to the camp;
//   L4  the pasture lane from the M06 field south to the great tree, closed by the RM-3 rope gate (cut from the east).
// The lanes are cut 1.6–2.2 m deep (TERV-2 1.2: 1.5–3), 2.5 m floor, hedges on both banks (kit-shire hedge_bank_2m,
// the crouch gaps hedge_bank_gap: the W-38 1.0 × 1.0 m opening); a gap has an earth ramp from the lane floor up to it.

/** The sunken lanes (axis polylines, map metres), their depth (m) and which ends are open (ramped up to the fields). */
export const LANES = Object.freeze({
  L1: Object.freeze({ id: 'L1', depth: 2.2, open: [true, true], points: Object.freeze([[591, 320], [600, 292], [648, 292], [652, 264], [708, 262], [712, 238], [760, 240], [800, 252]]) }),
  L2: Object.freeze({ id: 'L2', depth: 2.0, open: [false, true], join: 'L1', points: Object.freeze([[600, 292], [584, 262], [566, 232], [560, 200], [560, 184]]) }),
  L3: Object.freeze({ id: 'L3', depth: 1.8, open: [false, true], join: 'L1', points: Object.freeze([[712, 238], [708, 200], [660, 186], [600, 180], [577, 176]]) }),
  L4: Object.freeze({ id: 'L4', depth: 1.6, open: [true, true], points: Object.freeze([[640, 374], [640, 326], [676, 322], [686, 296], [690, 285]]) }),
});
/** The lane floor's half width (m; TERV-2 3.3 "2,5 m széles"), the bank's reach beyond it, the hedge line's offset. */
export const LANE_GEOM = Object.freeze({ half: 1.25, bank: 1.6, hedge: 3.8, rampIn: 0.9, rampBack: 6.5, rampHalf: 0.9 });

/**
 * The 9 crouch gaps of the hedge banks (TERV-2 3.3 "9 sövényrés (1,0 m magas, guggolva)"): the lane, a point on the
 * side of the gap (the generator snaps it to the hedge line). `hide`: one of the six hiding spots of the hide-QA.
 */
export const GAPS = Object.freeze([
  Object.freeze({ id: 'G1', lane: 'L1', near: [625, 296], hide: 'H2' }), //  north bank of the first E–W run
  Object.freeze({ id: 'G2', lane: 'L1', near: [680, 259], hide: 'H3' }), //  south bank, the great tree's run
  Object.freeze({ id: 'G3', lane: 'L1', near: [748, 236], hide: 'H6' }), //  south bank of the E–W run under the north-east ridge
  Object.freeze({ id: 'G4', lane: 'L1', near: [735, 243] }), //               north bank, to the tall grass T2
  Object.freeze({ id: 'G5', lane: 'L2', near: [572, 250] }), //               west bank of L2 (the west ridge)
  Object.freeze({ id: 'G6', lane: 'L2', near: [593, 272] }), //               east bank of L2
  Object.freeze({ id: 'G7', lane: 'L3', near: [690, 198] }), //               north bank of L3 (the ridge)
  Object.freeze({ id: 'G8', lane: 'L3', near: [630, 180] }), //               south bank of L3
  Object.freeze({ id: 'G9', lane: 'L4', near: [643.5, 350] }), //             east bank of L4
]);

/** The great tree (kit-shire tree_great_root, front = south: the root hollow faces the lane) and its hollow. */
export const TREE = Object.freeze({ at: [690, 269.4], yaw: 0, hollow: Object.freeze([690, 268.6]), hollowR: 1.35, notch: Object.freeze([694, 262.6]) });

/** The 9 tall-grass patches (TERV-2 3.3 "9 magas fű-folt (8–12 m Ø)"). */
export const TALLGRASS = Object.freeze([
  Object.freeze({ id: 'T1', c: [628, 307], r: 5, hide: 'H4' }),
  Object.freeze({ id: 'T2', c: [735, 253], r: 4.5, hide: 'H5' }),
  Object.freeze({ id: 'T3', c: [612, 250], r: 5 }),
  Object.freeze({ id: 'T4', c: [583, 212], r: 4.5 }),
  Object.freeze({ id: 'T5', c: [690, 228], r: 5 }),
  Object.freeze({ id: 'T6', c: [742, 207], r: 5 }),
  Object.freeze({ id: 'T7', c: [548, 300], r: 5 }),
  Object.freeze({ id: 'T8', c: [702, 310], r: 4.5 }),
  Object.freeze({ id: 'T9', c: [785, 224], r: 4.5 }),
]);

/** The 7 groves (TERV-2 3.3 "7 liget (tölgy, bükk)"): scatter specs of the kit trees (instanced, impostor > 120 m). */
export const GROVES = Object.freeze([
  Object.freeze({ c: [664, 306], r: 11, n: 4, seed: 4301 }),
  Object.freeze({ c: [641, 226], r: 18, n: 6, seed: 4302 }),
  Object.freeze({ c: [537, 250], r: 16, n: 5, seed: 4303 }),
  Object.freeze({ c: [762, 296], r: 20, n: 6, seed: 4304 }),
  Object.freeze({ c: [766, 176], r: 20, n: 6, seed: 4305 }),
  Object.freeze({ c: [603, 214], r: 11, n: 4, seed: 4306 }),
  Object.freeze({ c: [688, 212], r: 10, n: 3, seed: 4307 }),
]);

/** The four ridges (dombhát) between the lanes: dome adds over the base (map circles, the add height in m). */
export const RIDGES = Object.freeze([
  Object.freeze({ id: 'R1 the ridge between the lanes (TERV-2 gerinc (640, 220) [értelmezés: h ≈ 41, it faces the +45° camera])', c: [642, 226], r: 46, h: 24 }),
  Object.freeze({ id: 'R2 the west ridge above the camp lane', c: [535, 248], r: 40, h: 24 }),
  Object.freeze({ id: 'R3 the north-east ridge towards Woody End (the highest: the rise away from the camera)', c: [760, 292], r: 48, h: 30 }),
  Object.freeze({ id: 'R4 the south-east ridge', c: [766, 174], r: 46, h: 27 }),
]);

/** The outer hedge of M07 (tall, no gaps): the zone is entered by L1 from the green lane and by L4 (the RM-3 gate). */
export const BOUNDARY = Object.freeze([
  Object.freeze([[522, 140], [522, 331], [584, 331]]),
  Object.freeze([[599, 330], [636, 330]]),
  Object.freeze([[644, 330], [700, 334], [760, 336], [828, 336]]),
]);

/** MO6, the drovers' camp (TERV-2 3.3 (560, 175): 2 carts with pipe-weed [értelmezés: Lotho sends it south]). */
export const CAMP = Object.freeze({
  c: [560, 170], half: [15, 11], fire: [560, 170], fireR: 6,
  // [kit, x, y, yaw]
  props: Object.freeze([
    ['fire_ring', 560, 170, 0], ['tent', 551, 162, 20], ['cart_lotho', 569.5, 163.5, 70], ['cart_lotho', 549, 176.5, 300],
    ['pipeweed_bale', 572.2, 166.8, 10], ['pipeweed_bale', 572.6, 161.2, 80], ['pipeweed_bale', 546.6, 178.6, 40],
    ['bedroll', 563.0, 172.4, 300], ['bedroll', 557.2, 172.6, 60], ['bedroll', 557.4, 167.4, 120], ['bedroll', 562.6, 167.0, 240],
    ['log_seat', 556.0, 170.0, 90], ['log_seat', 564.4, 170.4, 90], ['belt_lantern', 569.0, 165.4, 0], ['crate', 553.6, 177.6, 15], ['barrel', 552.2, 178.4, 0],
  ]),
});
/** The MO6 crew (TERV-2 3.6 ME-05…ME-08: spear, heavy two-handed mace, archer, the pitchfork Ú-2; band AI W-13d). */
export const MO6_BANDS = Object.freeze([
  Object.freeze({ id: 'ME-05', type: 'drover-spear', at: [556.4, 178.4], yaw: 10 }),
  Object.freeze({ id: 'ME-06', type: 'drover-maul', at: [566.4, 175.0], yaw: 40 }),
  Object.freeze({ id: 'ME-07', type: 'drover-archer', at: [547.6, 166.0], yaw: 30 }),
  // TERV-2 3.8: the pitchfork is ME-08's guaranteed drop (W-41d: the weapon id is W-59's — owed until it exists)
  Object.freeze({ id: 'ME-08', type: 'drover-fork', at: [562.8, 178.6], yaw: 350 }),
  // W-42 (TERV-2b 4.5 P-H3 "… vasvillás, fáklyás + kopó ×2"): the torch man (Ú-6) [értelmezés: ME-08b]
  Object.freeze({ id: 'ME-08b', type: 'drover-torch', at: [553.2, 173.4], yaw: 60 }),
]);
/**
 * W-42: the rest of the camp (TERV-2b 4.5 P-H3 + 4.7 MO6 "7 / 9 (alszanak)", W-41e Ú-10's whistle): by day one hound
 * at the tent and the boss's two whistle men behind the carts (passive until his #4); at night the knife whistle man
 * sleeps with the crew, the two hounds and the boss doze by the fire (passive; the camp's alarm wakes them) [értelmezés].
 */
export const MO6_EXTRA = Object.freeze({
  day: Object.freeze([
    Object.freeze({ id: 'ME-08h', type: 'hound', at: [549.6, 160.2], yaw: 120 }),
  ]),
  adds: Object.freeze([
    Object.freeze({ id: 'U-10a', type: 'drover-knife', at: [546.2, 179.8], yaw: 30 }),
    Object.freeze({ id: 'U-10b', type: 'drover-archer', at: [573.4, 160.4], yaw: 250 }),
  ]),
  night: Object.freeze([
    Object.freeze({ id: 'ME-08h', type: 'hound', at: [565.4, 165.6], yaw: 220 }),
    Object.freeze({ id: 'ME-08i', type: 'hound', at: [554.6, 165.0], yaw: 140 }),
  ]),
  // the whistle's knife man asleep with the crew at night (the archer stays out of the count: 4.7 N 9)
  nightSleepers: Object.freeze(['U-10a']),
});
/** The night (TERV-2 3.6 "éjjel alszanak a tűznél (hátba szúrás)"): [member, angle round the fire (deg), distance]. */
export const MO6_NIGHT = Object.freeze({ sleepers: Object.freeze([['ME-05', 330, 2.8], ['ME-06', 60, 2.9], ['ME-07', 150, 2.7], ['ME-08', 240, 2.8], ['ME-08b', 195, 3.0], ['U-10a', 285, 3.1]]) });
/**
 * The MO6 mini-boss slot (Ú-10, the drover boss — W-41e builds it): where he stands, and the flag that will turn him
 * on. W-41e provides the proto flag and the spawn call; greenhill.js keeps the slot (greenhill.bossSlot) and calls
 * `spawn` when `enabled` is true or the page has `&mo6boss=1`.
 */
export const MO6_BOSS = Object.freeze({ id: 'U-10', type: 'drover-boss', at: Object.freeze([555.0, 158.6]), yaw: 20, band: 'mo6', enabled: true }); // (W-42: on — W-41e's drover boss, NOTES-W41e)
/** The MO6 loot (TERV-2 3.8: the pitchfork — ME-08, the woodcutter's axe on a cart, 3 pipe-weed, 2 smith's irons). */
export const MO6_LOOT = Object.freeze({ cart: Object.freeze([567.3, 162.7]), fork: 'pitchfork', axe: 'woodcutter-axe', pipeWeed: 3, smithIron: 2 });
/** Flammables of the camp (the pipe-weed bales: W-41b torch drovers, fire spells). */
export const MO6_IGNITABLES = Object.freeze([[572.4, 164, 1.4], [546.6, 178.6, 1.0]]);

/** RM-3: the rope-closed pasture gate on L4 (TERV-2 3.4: cut from the east → the great tree ↔ M06 directly). */
export const RM3 = Object.freeze({ lane: 'L4', at: Object.freeze([658, 324.0]), cutFrom: Object.freeze([661.2, 323.6]), westAt: Object.freeze([655.6, 324.3]), side: 'east' });
/** MT-3: the abandoned bundle deep in the root hollow (TERV-2 3.7 / 3.8: a smith's iron, honey bread). */
export const MT3 = Object.freeze({ at: Object.freeze([690, 268.9]), smithIron: 1, honeyBread: 1 });

/** The places of the script (map metres). */
export const P3 = Object.freeze({
  enter: [592, 316], //     the green lane reaches the sunken lane: the rain, the afternoon
  hoof: [626, 292], //      the first hoofbeats are heard (the scene's cue)
  exitEast: [798, 252], //  the lane leaves east towards Woody End (W-40d)
  camp: CAMP.c,
});
/** The hide-QA's six hiding spots (map points; the hero crouches there while the Rider rides his beat by them). */
export const HIDE_SPOTS = Object.freeze([
  Object.freeze({ id: 'H1', kind: 'hollow', at: TREE.hollow }),
  Object.freeze({ id: 'H2', kind: 'gap', gap: 'G1' }),
  Object.freeze({ id: 'H3', kind: 'gap', gap: 'G2' }),
  Object.freeze({ id: 'H4', kind: 'grass', at: [628, 306] }),
  Object.freeze({ id: 'H5', kind: 'grass', at: [735, 253.5] }),
  Object.freeze({ id: 'H6', kind: 'gap', gap: 'G3' }),
]);

/** The camera of the zone (TERV-2 1.2: M07 at +45°) — the box (map) and the yaw. */
// (W-40d: the box ends at the lane's mouth x 800 — east of it is Woody End's forest edge, at 0° — TERV-2 1.2)
export const CAMERA_M07 = Object.freeze({ id: 'm07-greenhill', box: Object.freeze([520, 128, 800, 329]), yaw: 45 });
/** The zone box: inside it the afternoon rain holds (TERV-2 3.5 "Esős délután": M07 → M08). */
export const ZONE = Object.freeze({ x0: 520, y0: 128, x1: 832, y1: 330 });
/** TERV-2 3.5 "Eső": hearing × 0.8; the scent × 0.8 too [értelmezés: the rain beats the scent down] — the Rider's wind. */
export const RAIN = Object.freeze({ amount: 0.85, fadeS: 6, scentK: 0.8 });

/** The prompts of M07 / MO6 ({cmd} = the button glyph of the current device). */
export const PROMPTS3 = Object.freeze({
  mt3: '{interact} Benyúlsz a gyökér-üreg mélyére',
  rm3: '{interact} Elvágod a kaput tartó kötelet',
  rm3Closed: 'A kaput kötél tartja — a túloldalról lehet elvágni.',
  cart: '{interact} Átkutatod a szekeret',
  campFire: '{interact} Meggyújtod a tábortüzet',
});
/** The lines of M07 / MO6 (own text; the canon scene FR I/3 retold, not quoted) [értelmezés]. */
export const LINES3 = Object.freeze({
  enter: 'Zöld-dombvidék. Eleredt az eső; a mélyutak mélyén sár, fölöttük csöpögő sövény.',
  hoof: 'Patadobogás a mélyúton — lassú léptek, közelednek. Bújj el!',
  hoofHint: 'A nagy fa gyökerei alatt üreg van — vagy guggolj egy sövényrésbe.',
  hidden: 'A ló megáll a fa mellett. Szimatolás… aztán a patadobogás továbbhalad.',
  mt3: 'A gyökér-üreg mélyén egy elhagyott batyu: egy darab kovácsvas és egy mézes kenyér.',
  rm3: 'Elvágod a kötelet; a legelőkapu kinyílik. Innen egyenes út vezet vissza a földekre.',
  cart: 'A szekéren pipafű-bálák alatt: egy favágó fejsze, három csomó pipafű és két darab kovácsvas.',
  owed: 'a fegyvereid közé a következő frissítéssel kerül.',
  campFire: 'Meggyújtod a hajcsárok tüzét. Az eső sistereg a parázson.',
  campDone: 'A hajcsár-tábor elcsendesedett.',
  riderDriven: 'A Lovas megfordítja a lovát, és elvágtat a mélyúton. Megsebezted — ezt nem felejti el.',
  riderDefeated: 'A Lovas alakja szertefoszlik az esőben; a ló gazdátlanul vágtat el.',
  exit: 'A mélyút kelet felé az Erdővég fái közé vezet.',
});
/** The objectives of M07 (the area's top line). */
export const OBJECTIVES3 = Object.freeze({
  enter: 'Zöld-dombvidék: kövesd a mélyutat kelet felé',
  hide: 'Bújj el a Lovas elől — a nagy fa gyökér-ürege a mélyút partján',
  east: 'Tovább kelet felé, Erdővég fái közé', // (W-40d: Woody End exists)
});

/** A fresh W-40c record (additive: `world.shire.greenhill`). */
export function newGreenhill() {
  return { v: 1, reached: false, heard: false, hid: false, mt3: false, rm3: false, cart: false, campFire: false, camp: false, forkOwed: false, axeOwed: false, rider: null };
}

// ------------------------------------------------------------------------------------------------- geometry helpers

/** A polyline (map points): its length, the point / unit tangent at an arc length, the nearest arc length of a point. */
export function polyline(points) {
  const P = points.map((p) => [p[0], p[1]]);
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = cum[cum.length - 1];
  const seg = (s) => {
    let i = 1;
    while (i < P.length - 1 && cum[i] < s) i++;
    return i;
  };
  return {
    points: P,
    cum,
    len,
    /** [x, y, tx, ty] at arc length s (clamped). */
    at(s) {
      const t = Math.max(0, Math.min(len, s));
      const i = seg(t);
      const a = P[i - 1];
      const b = P[i];
      const l = cum[i] - cum[i - 1] || 1;
      const k = (t - cum[i - 1]) / l;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
    },
    /** The nearest point: { s, d (distance), side (+1 left of the travel direction, −1 right) }. */
    nearest(x, y) {
      let best = { s: 0, d: Infinity, side: 1 };
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1];
        const ex = P[i][0] - a[0];
        const ey = P[i][1] - a[1];
        const l2 = ex * ex + ey * ey || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
        const px = a[0] + ex * t;
        const py = a[1] + ey * t;
        const d = Math.hypot(x - px, y - py);
        if (d < best.d) best = { s: cum[i - 1] + t * Math.sqrt(l2), d, side: ex * (y - a[1]) - ey * (x - a[0]) >= 0 ? 1 : -1 };
      }
      return best;
    },
  };
}

/** The point beside a lane at arc s, `off` metres to its left (+) / right (−). */
export function laneSide(lane, s, off) {
  const [x, y, tx, ty] = polyline(lane.points).at(s);
  return [x - ty * off, y + tx * off];
}

/** A gap resolved: { id, lane, s, side, at (the gap's centre on the hedge line), field (6.5 m out), floor (lane side) }. */
export function gapOf(g) {
  const lane = LANES[g.lane];
  const pl = polyline(lane.points);
  const n = pl.nearest(g.near[0], g.near[1]);
  return {
    id: g.id,
    lane: g.lane,
    s: n.s,
    side: n.side,
    hide: g.hide || null,
    at: laneSide(lane, n.s, n.side * LANE_GEOM.hedge),
    field: laneSide(lane, n.s, n.side * (LANE_GEOM.hedge + 2.2)),
    floor: laneSide(lane, n.s, n.side * 0.6),
  };
}
/** Every gap resolved. */
export const gapsResolved = () => GAPS.map(gapOf);

/** Distance from a map point to the nearest lane axis, and which lane. */
export function nearestLane(x, y, ids = Object.keys(LANES)) {
  let best = { lane: null, d: Infinity, s: 0 };
  for (const id of ids) {
    const n = polyline(LANES[id].points).nearest(x, y);
    if (n.d < best.d) best = { lane: id, d: n.d, s: n.s };
  }
  return best;
}

/** The hide spot's map point (a gap spot: the gap's centre on the hedge line). */
export function hideAt(h) {
  if (h.at) return h.at;
  const g = gapOf(GAPS.find((q) => q.id === h.gap));
  return g.at;
}

/** Is a map point inside the M07 zone (the rain, the camera)? */
export const inZone = (x, y) => x >= ZONE.x0 && x <= ZONE.x1 && y >= ZONE.y0 && y <= ZONE.y1;

// ------------------------------------------------------------------------------------------------- the lane graph (nav)

/**
 * The navigation graph of the lanes and the hedge gaps (TERV-2 14.2 W-40c "nav sövényrés-élek"). Nodes: the lane
 * axis every ≤ 12 m and at the crossings; each gap's lane-side foot and field-side end; the hiding spots, the camp
 * and the great tree's hollow. Edges carry a kind:
 *   'lane'  walkable for everyone (the Rider on horseback rides only these);
 *   'gap'   through a 1.0 × 1.0 m hedge gap: crouched (the hero) or small (a hound) — not a standing man, not a horse;
 *   'ramp'  the earth ramp from the lane floor up to a gap / the hollow (anyone on foot; no horse beyond 3 m);
 *   'field' across an enclosed field (on foot);
 *   'gate'  RM-3 (closed until the rope is cut).
 * route(a, b, { who: 'mounted' | 'foot' | 'crouch' | 'hound', gateOpen }) → { nodes, len } | null (A*).
 */
export function buildLaneGraph() {
  const nodes = [];
  const edges = [];
  const add = (id, x, y, tag = null) => {
    nodes.push({ id, x, y, tag, e: [] });
    return nodes.length - 1;
  };
  const link = (a, b, kind) => {
    const len = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
    const e = { a, b, kind, len };
    edges.push(e);
    nodes[a].e.push(edges.length - 1);
    nodes[b].e.push(edges.length - 1);
    return e;
  };
  const near = (x, y, r = 2.5) => nodes.findIndex((n) => Math.hypot(n.x - x, n.y - y) <= r);
  // the lane axes (crossings shared: a branch starting on another lane joins its node)
  const axis = {};
  for (const L of Object.values(LANES)) {
    const pl = polyline(L.points);
    const ids = [];
    const cuts = new Set([0, pl.len, ...pl.cum]);
    for (let s = 0; s < pl.len; s += 12) cuts.add(s);
    // the gaps' and the gate's lane points join the axis too
    for (const g of gapsResolved().filter((q) => q.lane === L.id)) cuts.add(g.s);
    if (RM3.lane === L.id) cuts.add(pl.nearest(RM3.at[0], RM3.at[1]).s);
    if (L.id === 'L1') cuts.add(pl.nearest(TREE.notch[0], TREE.notch[1]).s);
    const ss = [...cuts].sort((a, b) => a - b).filter((s, i, arr) => i === 0 || s - arr[i - 1] > 0.5);
    for (const s of ss) {
      const [x, y] = pl.at(s);
      let k = near(x, y, 1.0);
      if (k < 0) k = add(`${L.id}@${s.toFixed(1)}`, x, y, 'lane');
      ids.push({ s, k });
    }
    axis[L.id] = ids;
    const gateS = RM3.lane === L.id ? pl.nearest(RM3.at[0], RM3.at[1]).s : -1;
    for (let i = 1; i < ids.length; i++) {
      const mid = (ids[i - 1].s + ids[i].s) / 2;
      // the gate sits between the two axis nodes that straddle it
      const gate = gateS >= 0 && ids[i - 1].s < gateS - 0.3 && ids[i].s >= gateS - 0.3 && Math.abs(mid - gateS) < 12;
      link(ids[i - 1].k, ids[i].k, gate && ids[i].s >= gateS + 0.3 ? 'gate' : gate ? 'gate' : 'lane');
    }
  }
  const axisNode = (lane, s) => {
    let best = null;
    for (const q of axis[lane]) if (!best || Math.abs(q.s - s) < Math.abs(best.s - s)) best = q;
    return best.k;
  };
  // the gaps: lane axis → ramp foot (ramp) → the gap's far side (gap)
  for (const g of gapsResolved()) {
    const foot = add(`${g.id}:foot`, ...laneSide(LANES[g.lane], g.s, g.side * 2.4), 'ramp');
    const far = add(`${g.id}:field`, ...g.field, 'field');
    link(axisNode(g.lane, g.s), foot, 'ramp');
    const e = link(foot, far, 'gap');
    e.gap = g.id;
    nodes[far].gap = g.id;
  }
  // the hollow: from the lane's notch ramp, and round the tree from the field of L4's south end
  const hol = add('hollow', TREE.hollow[0], TREE.hollow[1], 'hide');
  const notchS = polyline(LANES.L1.points).nearest(TREE.notch[0], TREE.notch[1]).s;
  link(axisNode('L1', notchS), hol, 'ramp');
  const l4end = axis.L4[axis.L4.length - 1].k;
  link(l4end, hol, 'field');
  // the fields: the field-side gap ends that open onto the same enclosed field, and the hiding spots there
  const FIELD_LINKS = [
    ['G1:field', 'T1'], ['G1:field', 'hollow'], ['G4:field', 'T2'], ['G2:field', 'T5'], ['G7:field', 'T5'],
    ['G3:field', 'T2'], ['G8:field', 'T4'], ['G5:field', 'T7'], ['G6:field', 'T3'], ['G9:field', 'T8'], ['T8', 'hollow'],
  ];
  for (const t of TALLGRASS) add(t.id, t.c[0], t.c[1], 'hide');
  const camp = add('camp', CAMP.c[0], CAMP.c[1], 'camp');
  link(axis.L2[axis.L2.length - 1].k, camp, 'lane');
  link(axis.L3[axis.L3.length - 1].k, camp, 'lane');
  const byId = (id) => nodes.findIndex((n) => n.id === id);
  for (const [a, b] of FIELD_LINKS) link(byId(a), byId(b), 'field');

  const PASS = {
    mounted: new Set(['lane']),
    foot: new Set(['lane', 'ramp', 'field', 'gate']),
    crouch: new Set(['lane', 'ramp', 'field', 'gap', 'gate']),
    hound: new Set(['lane', 'ramp', 'field', 'gap', 'gate']),
  };
  /** A* over the graph between two node indices (or ids). */
  function route(a, b, { who = 'foot', gateOpen = false } = {}) {
    const ia = typeof a === 'number' ? a : byId(a);
    const ib = typeof b === 'number' ? b : byId(b);
    if (ia < 0 || ib < 0) return null;
    const ok = PASS[who] || PASS.foot;
    const g = new Map([[ia, 0]]);
    const from = new Map();
    const open = [[Math.hypot(nodes[ia].x - nodes[ib].x, nodes[ia].y - nodes[ib].y), ia]];
    const closed = new Set();
    while (open.length) {
      open.sort((p, q) => p[0] - q[0]);
      const [, cur] = open.shift();
      if (cur === ib) {
        const path = [cur];
        while (from.has(path[0])) path.unshift(from.get(path[0]));
        return { nodes: path.map((i) => nodes[i].id), kinds: path.slice(1).map((i, k) => edges.find((e) => (e.a === path[k] && e.b === i) || (e.b === path[k] && e.a === i)).kind), len: g.get(ib) };
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      for (const ei of nodes[cur].e) {
        const e = edges[ei];
        if (!ok.has(e.kind)) continue;
        if (e.kind === 'gate' && !gateOpen && who !== 'hound') continue;
        const nb = e.a === cur ? e.b : e.a;
        const ng = g.get(cur) + e.len;
        if (ng < (g.get(nb) ?? Infinity)) {
          g.set(nb, ng);
          from.set(nb, cur);
          open.push([ng + Math.hypot(nodes[nb].x - nodes[ib].x, nodes[nb].y - nodes[ib].y), nb]);
        }
      }
    }
    return null;
  }
  return { nodes, edges, route, byId };
}
