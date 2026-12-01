// W-34a: the throwables of TERV-2b 3.4 (`thr*`; the throw slot — TERV-2 1.3 "Dobás-hely", V / d-pad up). The knife
// first, the stone (its lure noise is W-34h's AI work: here it only flies, lands and emits 'combat:noise'). The rows are
// attack rows of the frames.js format (merged into frames.js `thrown`): S = the release frame (the projectile leaves
// the hand at S), A 2 (the arm's follow-through — no blade), R the recovery; RC in real frames as every row.
//
// TERV-2b 3.4 supersedes TERV-2 1.3 on the stock: 6 knives (T-3 talent: 12), not 8. The stamina of a throw is ours
// [értelmezés]: TERV-2b 3.1 says a throw costs stamina, gives no number — 12 (the prototype's 14 felt a little heavy).
// HS: the TERV 4.9 formula on the stance (4 → 4).
//
// `projectile`: speed m/s · range m (it fizzles to the ground after it) · radius m (the contact sphere) · gravity m/s²
// (the knife's flat arc) · aimDeg (the soft aim without a lock-on, ± of the facing) · spin (turns / s, the visual).
// The weapon `THROWN_WEAPONS[id]` is what the damage formula sees (combat/damage.js playerDamage): the knife's AP 45
// pierce, no scaling, crit 100 — "45 szúrás".
const hitstopOf = (stance) => Math.max(2, Math.min(12, Math.round(2 + 0.4 * stance)));
const THROW_ARC = Object.freeze({ kind: 'thrust', len: 0.2, pitch: 0 });

export const thrKnife = Object.freeze({
  S: 14, A: 2, R: 20, RC: 14, stam: 12, stance: 4, MV: 1.0, HS: hitstopOf(4), step: 0, arc: THROW_ARC, type: 'pierce',
  feel: 'light', knock: 'light', track: 8, item: 'thrKnife',
  throw: Object.freeze({ item: 'thrKnife', n: 1, fanDeg: 0 }),
  projectile: Object.freeze({ speed: 30, range: 20, radius: 0.12, gravity: 3.0, aimDeg: 15, spin: 3 }),
});

export const thrStone = Object.freeze({
  S: 10, A: 2, R: 14, RC: 10, stam: 6, stance: 0, MV: 0, HS: hitstopOf(0), step: 0, arc: THROW_ARC, type: 'blunt',
  feel: 'light', knock: 'light', track: 8, item: 'thrStone',
  throw: Object.freeze({ item: 'thrStone', n: 1, fanDeg: 0 }),
  projectile: Object.freeze({ speed: 20, range: 25, radius: 0.1, gravity: 6.0, aimDeg: 15, spin: 2 }),
  noise: 8,
});

// W-34h (TERV-2b 3.4 #21): the smoking tow ("füstölgő kóc" [értelmezés]) — cooked at a fire (2 tow + 1 bitter herb → 2),
// S 16 / R 20, 14 m/s, 12 m; on landing (or on a body) a 4 m smoke cloud for 6 s (src/combat/stealth-arts.js smoke):
// no damage, no noise. Its stock lives in the save's items (`smokeTow`), not in the knife belt: it is never refilled at
// a rest. The throw clip is the stone's lob (src/actors/player.js plays skill-throw-stone at the row's pace).
export const thrSmoke = Object.freeze({
  S: 16, A: 2, R: 20, RC: 16, stam: 8, stance: 0, MV: 0, HS: hitstopOf(0), step: 0, arc: THROW_ARC, type: 'blunt',
  feel: 'light', knock: 'light', track: 8, item: 'thrSmoke',
  throw: Object.freeze({ item: 'thrSmoke', n: 1, fanDeg: 0 }),
  projectile: Object.freeze({ speed: 14, range: 12, radius: 0.1, gravity: 7.0, aimDeg: 15, spin: 1.5 }),
  smoke: true,
});

/** The throwables in the slot's cycle order (TERV-2 1.3: knife / lamp oil / firework / stone — oil and firework: 8.5). */
export const THROW_ORDER = Object.freeze(['thrKnife', 'thrStone']);

/** The stock: max (null = endless), refilled at a fire (TERV-2b 3.1: the knives yes). */
export const THROW_STOCK = Object.freeze({
  thrKnife: Object.freeze({ max: 6, refillAtRest: true }),
  thrStone: Object.freeze({ max: null, refillAtRest: false }),
});
/** W-34h: the throwables made at a fire (not in THROW_ORDER: owned only while the save holds some — the cooking binds
 * them onto the fighter: f.throwOwned / f.throwStock, src/progression/cooking.js bindBelt). */
export const THROW_COOKED = Object.freeze({ thrSmoke: Object.freeze({ item: 'smokeTow' }) });

const NO_SCALE = Object.freeze({ str: '-', dex: '-' });
const NO_REQ = Object.freeze({ str: 0, dex: 0 });
const PIVOT = Object.freeze({ height: 0.73, side: 0 });
/** The "weapons" of the throws (the damage formula's input; class 'thrown' → the clip row key `thrown.<id>`). */
export const THROWN_WEAPONS = Object.freeze({
  thrKnife: Object.freeze({ id: 'throwing-knife', hu: 'dobókés', class: 'thrown', hand: 'main', ap: 45, scaling: NO_SCALE, req: NO_REQ, weight: 0.2, reach: 0.6, blade: 0.2, radius: 0.04, crit: 100, pivot: PIVOT, hands: '1h' }),
  thrSmoke: Object.freeze({ id: 'smoke-tow', hu: 'füstölgő kóc', class: 'thrown', hand: 'main', ap: 0, scaling: NO_SCALE, req: NO_REQ, weight: 0.2, reach: 0.6, blade: 0.1, radius: 0.05, crit: 0, pivot: PIVOT, hands: '1h' }),
  thrStone: Object.freeze({ id: 'throwing-stone', hu: 'csali-kő', class: 'thrown', hand: 'main', ap: 0, scaling: NO_SCALE, req: NO_REQ, weight: 0.2, reach: 0.6, blade: 0.1, radius: 0.05, crit: 0, pivot: PIVOT, hands: '1h' }),
});

export const THROWN = Object.freeze({ thrKnife, thrStone, thrSmoke });
