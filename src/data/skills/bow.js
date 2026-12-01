// W-17e (K-32; TERV-2 8.2 "Rövid vadászíj", TERV-2 1.5 / 4.1 "Dobás / íj célzása", TERV-2b 3.3 #13 artPinShot, 3.6 #33
// herbTowArrow, 2.4 IJ-03 / 06 / 07 / 08 / 10 / 11 / 12 / 13 / 15): the ranger's BOW in the new game (3/4 camera). Pure
// data; the rules: src/combat/bow.js, the hero's look: src/actors/hero-bow.js, the save side: src/progression/bow.js.
//
// The controls (K-32 "bal kéz, LT célzás, R lövés"; the bow in the LEFT hand — d-pad left / 5 swaps it with the torch):
//   LT held (keyboard: G / mouse 4)   aim: the arrow nocked (NOCK f), then drawn (DRAW f to the full draw; IJ-03 −2);
//                                     the hero walks while aiming (AIM_WALK m/s — "rövid íj mozgás közben") and faces
//                                     the aim (the lock-on target; else the facing turned by the right stick / mouse,
//                                     with the 15° soft aim — IJ-05 20° — on the nearest foe ahead)
//   RB while aiming (mouse 1)         the shot: released at the current draw (a quick shot is weaker and slower)
//   RT while aiming (mouse 2)         artPinShot "Szegező lövés" (TERV-2b 3.3 #13): the draw 24 + 6 (what is drawn
//                                     already counts), the target pinned 60 f (II 80, III 120 + through 2 targets)
//   LB while aiming (mouse 4 / Alt)   the arrow kind: plain ↔ tow (fire) arrows, when there are any
// Without LT the right hand's RB / RT are the sword's blows as before.
//
// [értelmezés] where TERV gives no number: the shot's MV by the draw (0.55 → 1.0), the arrow speed by the draw (24 →
// 42 m/s), the quick-shot / re-nock frames, the walk speed while aiming, the fletching floor at a fire (12 arrows), the
// tow arrow's burn (25 over 2 s), IJ-15's "L tartva" (the full draw held 30 f more arms the triple shot).
const hitstopOf = (stance) => Math.max(2, Math.min(12, Math.round(2 + 0.4 * stance)));
const ARROW_ARC = Object.freeze({ kind: 'thrust', len: 0.01, pitch: 0 });

/** The bow's timing and its rules (frames at 60 Hz, metres, m/s). */
export const BOW = Object.freeze({
  nock: 10, //            the arrow on the string after the aim starts / after a shot's recovery
  draw: 24, //            the full draw (TERV-2b #13 "húzás 24"; IJ-03 −2)
  minDraw: 6, //          the IJ-03 floor
  aimWalk: 2.0, //        m/s while aiming / shooting (the walk is 1.7, the jog 4.0)
  aimTurnDeg: 540, //     °/s the body turns to the aim
  lookGain: 1.0, //       the right stick / mouse yaw delta → the aim yaw
  aimDeg: 15, //          the soft aim (TERV-2 1.5: 15°; IJ-05 +5)
  range: 30, //           the soft aim's reach (m)
  mv: Object.freeze([0.55, 1.0]), //       the shot's motion value at no draw / the full draw
  speed: Object.freeze([24, 42]), //       the arrow's speed (m/s)
  stance: Object.freeze([2, 6]), //        the shot's stance damage
  gravity: 4.0, //        m/s² (a flat arc)
  radius: 0.1, //         the arrow's contact sphere
  flight: 90, //          frames before a missed arrow falls
  lies: 600, //           frames a landed arrow lies (IJ-08: picked up within `reach`)
  retrieveReach: 2.0,
  retrieveShare: 0.6, //  IJ-08 "a nyilak 60 %-a visszaszedhető" (3 of every 5, deterministic)
  max: 30, //             the quiver (IJ-13 +10)
  restFloor: 12, //       at a fire the ranger fletches up to this many (fewer than this → this) [értelmezés]
  headshotFrames: 20, //  IJ-07: the flinch of a head shot on a man / an orc
  headDraw: 0.95, //      IJ-07: "teli húzással" — the draw share that counts as full
  tripleArm: 30, //       IJ-15: the full draw held this much longer arms the triple shot
  tripleDeg: 10, //       IJ-15: the fan
  tripleCd: 360, //       IJ-15: cd 6 s
  markFrames: 600, //     IJ-15: the hit marks the target 10 s
  markMul: 1.1, //        … every hit on it +10 %
  burnTotal: 25, //       the tow arrow's burn (TERV-2b #33 "égés 25"; II 40) over burnFrames
  burnFrames: 120,
  riderFireMul: 3, //     the tow arrow on a Black Rider: his fire cut × 3 (TERV-2b #33, IJ-12; src/actors/ai/rider.js)
  // W-75: the flying-target assist (the crebain birds — the 3/4 camera has no upward aim): while aiming, the live bird
  // nearest the aim ray (horizontally) within `skyRange` and the cone (`skyDeg`, IJ-05 +5; `skyNear` m beside the
  // ray always counts) is the target; the arrow is lobbed at its predicted spot and steered `steerDeg` °/frame at
  // most in flight [értelmezés]. A lock-on target (a ground foe) always wins; else the nearer angle wins.
  skyDeg: 25,
  skyRange: 30,
  skyNear: 2.5,
  steerDeg: 1,
});

/**
 * The shot (RB): an attack row of the fighter — S the release (the string slips), A 1, R the follow-through before the
 * re-nock. `bow: true` (no blade: resolve.js), the projectile's numbers are BOW's by the draw. Stamina 8 [értelmezés].
 */
export const bowShot = Object.freeze({
  S: 2, A: 1, R: 14, RC: 10, stam: 8, stance: 6, MV: 1.0, HS: hitstopOf(6), step: 0, arc: ARROW_ARC, type: 'pierce',
  feel: 'light', knock: 'light', track: 0, bow: true,
});

/**
 * artPinShot "Szegező lövés" (TERV-2b 3.3 #13: húzás 24 + 6 / 2 / 20 · 16 · 10 · 1,40 · 6 s): S = the remaining draw +
 * 6 (the draw already done counts), the leg shot pins the target `pin` frames (a man, an orc, a wolf — never a boss,
 * a troll, a Rider); II 80 f; III "horgony-lövés" 120 f and through 2 targets. A spy pinned gets 'combat:pin' too.
 */
export const artPinShot = Object.freeze({
  S: 30, A: 2, R: 20, RC: 16, stam: 16, stance: 10, MV: 1.4, HS: hitstopOf(10), step: 0, arc: ARROW_ARC, type: 'pierce',
  feel: 'heavy', knock: 'thrust', track: 0, bow: true, art: 'artPinShot', release: 6, cooldown: 360,
  pin: Object.freeze([60, 80, 120]), through: Object.freeze([1, 1, 2]),
});

// W-74 (TERV-2b 3.3 #14 artDoubleShot "Kettős lövés": íj (alternatív); TAN-11 Völgyzugoly — the elf master of the VO1
// yard teaches it, the user's decision): the bow's ALTERNATIVE art, chosen in place of the pin shot (RT while aiming).
// "10 / 2 / 6 → 10 / 2 / 22 · 18 · 6×2 · 0,9×2 · 4 s": every arrow S 10 / A 2, R 6 between the arrows and 22 after the
// last one; stamina 18 once; stance 6 and MV 0.9 per arrow; cd 4 s. I 2 quick arrows, II 3, III the 2nd arrow a tow
// (fire) arrow when one is in the quiver. Empowered (focus 40, RT still held on f10 — TERV-2b 3.1): "rajzás", 5 arrows
// over 2 s while walking (+6 f startup). Every arrow takes one from the quiver. [értelmezés] the quick arrows fly at
// the 0.75 draw's speed (the hunting bow 37.5 m/s, the elven bow ×50/42); IJ-15 owned: the volley's hits mark the
// target as the triple's (+10 %, 10 s) — TERV's synergy.
/**
 * artDoubleShot: the action row of an n-arrow volley is made by doubleShotRow(n) (R / RC over the whole volley); the
 * arrows' own rows (MV 0.9, stance 6) by combat/bow.js rowFor. `arrows` per level, `fireSecond` per level, `swarm`.
 */
export const artDoubleShot = Object.freeze({
  S: 10, A: 2, R: 6, RC: 4, stam: 18, stance: 6, MV: 0.9, HS: hitstopOf(6), step: 0, arc: ARROW_ARC, type: 'pierce',
  feel: 'light', knock: 'light', track: 0, bow: true, art: 'artDoubleShot', cooldown: 240,
  lastR: 22, //            the recovery after the last arrow
  speedDraw: 0.75, //      the quick arrows' speed share of the draw range [értelmezés]
  arrows: Object.freeze([2, 3, 3]), //               I / II / III
  fireSecond: Object.freeze([false, false, true]), // III: the 2nd arrow is a tow arrow (when there is one)
  swarm: Object.freeze({ n: 5, span: 104, startupAdd: 6, walk: true }), // "rajzás": 5 arrows in 2 s (16 … 120 f)
});

/** The release frames of an n-arrow volley (the action's own t): S, S + A + R + S, … */
export function volleyTimes(n, startup = 0) {
  const R = artDoubleShot;
  const out = [];
  for (let k = 0; k < n; k++) out.push(R.S + startup + k * (R.A + R.R + R.S));
  return out;
}
/** The swarm's release frames: n arrows spread over `span` frames after the +6 startup. */
export function swarmTimes() {
  const W = artDoubleShot.swarm;
  const out = [];
  for (let k = 0; k < W.n; k++) out.push(artDoubleShot.S + W.startupAdd + Math.round((k * W.span) / (W.n - 1)));
  return out;
}
const DOUBLE_ROWS = new Map();
/** The action row of a volley whose releases are `times` (R from the first active end to the last arrow's recovery). */
export function doubleShotRow(times) {
  const last = times[times.length - 1];
  const R = last + artDoubleShot.A + artDoubleShot.lastR - (artDoubleShot.S + artDoubleShot.A);
  let r = DOUBLE_ROWS.get(R);
  if (!r) DOUBLE_ROWS.set(R, (r = Object.freeze({ ...artDoubleShot, R, RC: R - 8 })));
  return r;
}

/** The tow arrow (TERV-2b 3.6 #33: 40 szúrás + 30 tűz + égés 25; Lovason a tűz × 3): the fire variant of a shot row. */
export const FIRE_ARROW = Object.freeze({ type: 'fire', fireAdd: 30, burn: BOW.burnTotal, burnII: 40 });

/** Enemy families a pin holds (TERV-2b #13 "ember, ork, farkas"); never a boss, a troll or a Rider. */
export const PIN_FAMILIES = Object.freeze(['brigand', 'drover', 'spy', 'orc', 'wolf', 'warg', 'dog', 'hound', 'human', 'man']);
/** The head shot's flinch (IJ-07 "emberen / orkon"). */
export const HEAD_FAMILIES = Object.freeze(['brigand', 'drover', 'spy', 'orc', 'human', 'man']);

/** The weapon the damage formula sees for an arrow: the bow itself (data/weapons.js hunting-bow). */
export const BOW_ROWS = Object.freeze({ bowShot, artPinShot, artDoubleShot });
/** W-74: the bow's arts — the pin shot (W-17e, the default) and the double shot (the elf master's lesson). */
export const BOW_ARTS = Object.freeze(['artPinShot', 'artDoubleShot']);
