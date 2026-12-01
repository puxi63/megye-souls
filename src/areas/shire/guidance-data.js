// W-42: the Shire's guidance data (the W-21e rule of the Barrow-downs, K-45: no compass, no marker — standing at a lit
// fire, the light leaves the flame and drifts towards the next objective, along the way, not through the hill).
// Plain data + pure functions (no three): the node QA checks that every fire of the Shire (TM-1 … TM-5, TM-2b) has
// its guide for every step of the story.
//
//   PATH        the critical path of TERV-2 3.4 as one polyline of named waypoints (map m): Bag End's guest room →
//               the kitchen window → round the Hill's east flank → the mill → the bridge → Bywater (TM-2) → the East
//               Road → the cart → the green lane → L1 → the root hollow → Woody End (TM-3) → the Stock road → the
//               Marish → the farm (TM-4) → the causeway → the milestone → the ferry → the east landing (TM-5)
//   FIRES       the flame of every Shire fire (its zone: a fire of a zone not built yet is data only)
//   STEPS       the objective steps in order: when it holds (the progress flags) and its target waypoint
//   stepOf(F)   the step of the progress flags F = { stage, lit: [fire ids], k2, hid, bossDone, built(zone) }
//   guidePoint(fireId, step, built) → [x, y] the point the light drifts to (15 m along the path from the fire
//               towards the target) or null (the fire IS the objective / no target)
//   mainObjectiveOf(F, built) → W-63: { id, step, at: [x, y] } the main quest's current target (map m) for the maps'
//               marker (src/ui/map.js; the in-game HUD stays marker-free) — the step's target waypoint, held back to
//               the built world like the light
import { P as BAG_END } from './data.js';
import { FLOOR_Y, INNS, KITCHEN_IN, PERCH_IN } from './inns-data.js';
import { zoneBuilt } from './population.js';

/** The critical path's waypoints (TERV-2 3.3 / 3.4 places; W-40a…c data where they exist). */
const W = (id, x, y, zone) => Object.freeze({ id, at: Object.freeze([x, y]), zone });
export const PATH = Object.freeze([
  W('guestRoom', 132.7, 623.1, 'M01'),
  W('tm1', 146.6, 625.4, 'M01'),
  W('hall', 146.0, 627.6, 'M01'),
  W('kitchen', 142.7, 629.8, 'M01'),
  W('window', 142.7, 632.1, 'M01'),
  W('windowOut', 142.7, 640.4, 'M02'),
  W('hillBack', 176, 640, 'M02'),
  W('eastFlank', 204, 618, 'M03'),
  W('rowB', 200, 596, 'M03'),
  W('millLane', 194, 562, 'M03'),
  W('yard', 192, 534, 'M04'),
  W('bridgeN', 200, 532, 'M04'),
  W('bridgeEnd', 200, 508.5, 'M04'),
  W('lane1', 215, 500, 'M04'),
  W('lane2', 260, 484, 'M04'),
  W('lane3', 310, 466, 'M04'),
  W('arrive', 372, 444, 'M05'),
  W('innDoor', 389.2, 446.6, 'M05'),
  W('yardEast', 420, 440, 'M05'),
  W('road1', 470, 425, 'M06'),
  W('road2', 512, 412, 'M06'),
  W('cart', 560, 400, 'M06'),
  W('greenLane', 585, 360, 'M06'),
  W('laneSE', 590, 322, 'M07'),
  W('L1a', 600, 292, 'M07'),
  W('L1b', 648, 292, 'M07'),
  W('L1c', 652, 264, 'M07'),
  W('hollow', 690, 264, 'M07'),
  W('L1d', 708, 262, 'M07'),
  W('L1e', 712, 238, 'M07'),
  W('L1f', 760, 240, 'M07'),
  W('exitEast', 798, 252, 'M07'),
  W('tm3', 880, 250, 'M08'),
  // W-40d: from Gildor's clearing the road north goes round the Stock-brook's spring, by Erdőlak (woodyend-data.js PATHS)
  W('hillFoot', 836, 255, 'M08'),
  W('spring', 823, 296, 'M08'),
  W('erdolak', 838, 343, 'M08'),
  // W-40e: the Stock road (stock-data.js ROAD) → Stock's square → the toll bridge → the Marish lane → the farm's gate
  W('stockRoad1', 906, 397, 'M09'),
  W('stockRoad2', 980, 470, 'M09'),
  W('stock', 1058, 562, 'M09'),
  W('bridgeW', 1087, 544, 'M09'),
  W('bridgeE', 1101, 540, 'M10'),
  W('marish', 1116, 532, 'M10'),
  W('dykes', 1104, 490, 'M10'),
  W('farmGate', 1092, 432.6, 'M11'),
  W('tm4', 1069.5, 412.6, 'M11'),
  W('track', 1130, 420, 'M12'),
  W('milestone', 1180, 420, 'M12'),
  W('causeway', 1180, 380, 'M12'),
  W('ferry', 1215, 360, 'M13'),
  W('tm5', 1305, 360, 'M14'),
  // W-40f: the path on from the eastern stage towards Buck Hill — the exit hook to the Rivendell road (causeway-data.js EXIT)
  W('exit', 1336, 365, 'M14'),
]);
export const WAYPOINT = Object.freeze(Object.fromEntries(PATH.map((w, i) => [w.id, Object.freeze({ ...w, i })])));

/** Every fire of the Shire (TERV-2 3.7): the flame (map m), its floor (m; null: the ground), the zone. */
export const FIRES = Object.freeze({
  'TM-1': Object.freeze({ id: 'TM-1', hu: 'Zsákos-vég kandallója', at: Object.freeze([146.6, 625.38]), floor: 33.0, zone: 'M01' }),
  'TM-2': Object.freeze({ id: 'TM-2', hu: 'a Zöld Sárkány kandallója', at: Object.freeze([386.95, 450.8]), floor: 9.0, zone: 'M05' }),
  // (W-65: TM-2b / TM-4 burn inside the W-40g buried rooms. `at` stays the street door — the light's outside guide on
  // the path; `inside` is the hearth under the map (floor FLOOR_Y), whose light drifts to the room's door: the way out)
  'TM-2b': Object.freeze({ id: 'TM-2b', hu: 'az Arany Sügér kandallója', at: Object.freeze([1060, 576.6]), floor: null, zone: 'M09',
    inside: Object.freeze({ at: PERCH_IN.hearth, floor: FLOOR_Y, to: INNS.perch.doorIn }) }),
  'TM-3': Object.freeze({ id: 'TM-3', hu: 'Gildor tábortüze', at: Object.freeze([880, 250]), floor: null, zone: 'M08' }),
  'TM-4': Object.freeze({ id: 'TM-4', hu: 'Zsizsik gazda konyhája', at: Object.freeze([1069.5, 414.6]), floor: null, zone: 'M11',
    inside: Object.freeze({ at: KITCHEN_IN.hearth, floor: FLOOR_Y, to: INNS.kitchen.doorIn }) }),
  'TM-5': Object.freeze({ id: 'TM-5', hu: 'a keleti stég lámpása', at: Object.freeze([1305, 360]), floor: null, zone: 'M14' }),
});

/**
 * The steps (in order; the first whose `when` holds). `to`: the target waypoint. The text of the objective line is
 * the modules' (prologue / Bywater / Green Hill objective hooks); this is only where the light goes.
 */
const PRO_HOUSE = new Set(['intro', 'house', 'rider', 'escape']);
const PRO_OUT = new Set(['outside', 'gaffer', 'mill']);
const lit = (F, id) => (F.lit || []).includes(id);
export const STEPS = Object.freeze([
  Object.freeze({ id: 'window', to: 'window', when: (F) => PRO_HOUSE.has(F.stage) }),
  Object.freeze({ id: 'mill', to: 'yard', when: (F) => PRO_OUT.has(F.stage) }),
  Object.freeze({ id: 'bridge', to: 'bridgeEnd', when: (F) => F.stage === 'bridge' }),
  Object.freeze({ id: 'bywater', to: 'innDoor', when: (F) => !lit(F, 'TM-2') }),
  Object.freeze({ id: 'road', to: 'cart', when: (F) => !F.k2 }),
  Object.freeze({ id: 'greenhill', to: 'hollow', when: (F) => !F.hid }),
  Object.freeze({ id: 'woodyEnd', to: 'tm3', when: (F) => !lit(F, 'TM-3') }),
  Object.freeze({ id: 'farm', to: 'tm4', when: (F) => !lit(F, 'TM-4') }),
  Object.freeze({ id: 'ferry', to: 'ferry', when: (F) => !F.bossDone }),
  // (W-40f: the landing until TM-5 is lit; then the path east — the exit hook)
  Object.freeze({ id: 'landing', to: 'tm5', when: (F) => !lit(F, 'TM-5') }),
  Object.freeze({ id: 'exit', to: 'exit', when: () => true }),
]);
export function stepOf(F) {
  return STEPS.find((s) => s.when(F)) || STEPS[STEPS.length - 1];
}

/** The polyline's cumulative arc lengths. */
const CUM = (() => {
  const c = [0];
  for (let i = 1; i < PATH.length; i++) c.push(c[i - 1] + Math.hypot(PATH[i].at[0] - PATH[i - 1].at[0], PATH[i].at[1] - PATH[i - 1].at[1]));
  return Object.freeze(c);
})();
export const PATH_LEN = CUM[CUM.length - 1];
/** The nearest arc length of a point on the path, its distance. */
export function nearestOnPath(x, y) {
  let best = { s: 0, d: Infinity };
  for (let i = 0; i + 1 < PATH.length; i++) {
    const [ax, ay] = PATH[i].at;
    const ex = PATH[i + 1].at[0] - ax;
    const ey = PATH[i + 1].at[1] - ay;
    const L2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / L2));
    const d = Math.hypot(x - ax - ex * t, y - ay - ey * t);
    if (d < best.d) best = { s: CUM[i] + t * Math.sqrt(L2), d };
  }
  return best;
}
/** The point at an arc length. */
export function pointAt(s) {
  const c = Math.max(0, Math.min(PATH_LEN, s));
  let i = 0;
  while (i + 2 < CUM.length && CUM[i + 1] < c) i++;
  const L = CUM[i + 1] - CUM[i] || 1;
  const t = (c - CUM[i]) / L;
  return [PATH[i].at[0] + (PATH[i + 1].at[0] - PATH[i].at[0]) * t, PATH[i].at[1] + (PATH[i + 1].at[1] - PATH[i].at[1]) * t];
}

/** Tuning: how far along the path the light aims, the fire's reach to the path, the "fire is the objective" radius. */
export const GUIDE = Object.freeze({ ahead: 15, pathMax: 40, atTarget: 4 });

/**
 * The target waypoint of a step, held back to the last waypoint of a BUILT zone (a zone of a later work item is not on
 * the page yet: the light points to where the road leaves the built world — the Green Hill's east exit for Woody End).
 */
export function targetOf(step, built = zoneBuilt) {
  let wp = WAYPOINT[step.to];
  while (wp && wp.i > 0 && !built(wp.zone)) wp = WAYPOINT[PATH[wp.i - 1].id];
  return wp;
}
/** The point the light of fire `fireId` drifts to for `step` (map m), or null when the fire is the target. */
export function guidePoint(fireId, step, built = zoneBuilt) {
  const f = FIRES[fireId];
  const wp = targetOf(step, built);
  if (!f || !wp) return null;
  if (Math.hypot(wp.at[0] - f.at[0], wp.at[1] - f.at[1]) <= GUIDE.atTarget) return null;
  const n = nearestOnPath(f.at[0], f.at[1]);
  if (n.d > GUIDE.pathMax) return [wp.at[0], wp.at[1]];
  const st = CUM[wp.i];
  if (Math.abs(st - n.s) <= GUIDE.atTarget) return null;
  const s = n.s + Math.sign(st - n.s) * Math.min(GUIDE.ahead, Math.abs(st - n.s));
  return pointAt(s);
}

/** W-63: the house objectives' places (data.js P). */
const HOUSE = Object.freeze({ pack: BAG_END.pack, hearth: BAG_END.hearth, study: BAG_END.study });

/**
 * W-63: the main quest's current objective for the map / minimap marker (map m; the area turns it into world X, Z).
 * The step of the progress flags (stepOf) → its target waypoint (targetOf: held back to the last built zone). The
 * id names the step and the waypoint (a new step or a nearer built waypoint moves the marker).
 */
export function mainObjectiveOf(F, built = zoneBuilt) {
  // (inside Bag End the objective line is the house's own: the pack, the hearth, Bilbo's package — `F.got`; while
  // the Rider sniffs at the door the objective is to hide, not a place: no marker)
  if (F.stage === 'rider') return null;
  if (F.stage === 'house' && F.got) {
    const k = !F.got.pack ? 'pack' : !F.got.hearth ? 'hearth' : 'study';
    return { id: `house:${k}`, step: 'window', at: [HOUSE[k][0], HOUSE[k][1]] };
  }
  const step = stepOf(F);
  const wp = targetOf(step, built);
  if (!wp) return null;
  // W-65 (the W-63 leftover): a step whose target lies wholly beyond the built world (after TM-4: the ferry, the
  // landing — M12–M14 are not built) is held back to a waypoint the previous step already reached: no real goal → no
  // marker (it would sit on the fire the hero stands at)
  if (wp.id !== step.to) {
    const prev = STEPS[STEPS.indexOf(step) - 1];
    const pw = prev ? targetOf(prev, built) : null;
    if (pw && wp.i <= pw.i) return null;
  }
  return { id: `${step.id}:${wp.id}`, step: step.id, at: [wp.at[0], wp.at[1]] };
}
