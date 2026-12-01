// The hero's combat numbers (TERV 4.3, 4.5, 4.6, 4.7, 5.1, 5.3, 5.5; FE 1). Starting values of the ranger (D-36);
// the hobbit (K-01) is prepared as data. Equipment of W-06: sword + dagger + torch. W-19 (progression) owns the level
// and equipment state later; these are the defaults it starts from.

/** Stamina (TERV 4.5, D-47). Frames at 60 Hz. */
export const STAMINA = Object.freeze({
  start: 100,
  max: 150,
  regenPerFrame: 45 / 60, //  45 / s
  delay: 18, //               frames after the end (or the cancel frame) of an action before regen restarts
  blockFactor: 0.35, //       while blocking (W-17b)
  heavyLoadFactor: 0.8, //    70–100 % load
  flashFrames: 6, //          0 stamina: the bar flashes 2× (6 f on / 6 f off) — W-08a HUD
  flashes: 2,
});

/** Armour categories by equip load (TERV 4.7 / 4.3): poise, absorption, roll class. */
export const LOAD_CLASSES = Object.freeze([
  Object.freeze({ id: 'light', upTo: 0.3, poise: 25, absorb: 0.08, fireAbsorb: 0.05, roll: 'light' }),
  Object.freeze({ id: 'medium', upTo: 0.7, poise: 55, absorb: 0.15, fireAbsorb: 0.08, roll: 'medium' }),
  Object.freeze({ id: 'heavy', upTo: 1.0, poise: 85, absorb: 0.22, fireAbsorb: 0.1, roll: 'heavy', accelFactor: 0.85, sprint: 5.4 }),
  Object.freeze({ id: 'overloaded', upTo: Infinity, poise: 85, absorb: 0.22, fireAbsorb: 0.1, roll: 'overloaded' }),
]);

/** The load class of a load ratio (load / capacity). */
export function loadClass(ratio) {
  for (const c of LOAD_CLASSES) if (ratio < c.upTo || (c.id === 'heavy' && ratio <= 1)) return c;
  return LOAD_CLASSES[LOAD_CLASSES.length - 1];
}

/** Movement (TERV 4.3). Speeds m/s, frames at 60 Hz, turn °/s. */
export const MOVE = Object.freeze({
  walk: 1.7, //          stick < 0.5
  jog: 4.0,
  sprint: 6.0,
  lockStrafe: 3.2,
  blockWalk: 1.8,
  walkStick: 0.5,
  accelJog: 6, //        frames 0 → jog / sprint (ease-out)
  accelSprint: 12,
  decelJog: 5,
  decelSprint: 9,
  turnFree: 900,
  turnSprint: 360,
  itemWalk: 1.2,
  crouchWalk: 1.2, //   W-16c (K-19): the crouch walk, no sprint (src/actors/crouch.js)
});

/**
 * Difficulty multipliers (TERV 4.7 `× nehézség`; D-40 "Mesélő": damage taken × 0.5). W-17c (the user, 2026-11-16):
 * the story parry's active window = max(D-40's 18 f, the normal one + 4 f), the total kept (the recovery shorter).
 */
export const DIFFICULTY = Object.freeze({
  normal: Object.freeze({ dealt: 1, taken: 1 }),
  story: Object.freeze({ dealt: 1, taken: 0.5, parry: Object.freeze({ min: 18, add: 4 }) }),
});

/** W-17c: a parry row's active frames on a difficulty (D-40): { A, R } — the total S + A + R unchanged. */
export function parryWindow(row, difficulty) {
  const p = difficulty?.parry;
  if (!p) return { A: row.A, R: row.R };
  const A = Math.min(row.A + row.R, Math.max(p.min, row.A + p.add));
  return { A, R: row.R - (A - row.A) };
}

/** The ranger (TERV 5.5 / FE 1): HP 400, stamina 100, load capacity 40, Vigour / Endurance / Strength / Dexterity / Wisdom. */
export const RANGER = Object.freeze({
  id: 'ranger',
  height: 1.85, //       the capsule (TERV 4.3: r 0.35, h 1.85)
  radius: 0.35,
  hp: 400,
  stamina: 100,
  capacity: 40,
  attrs: Object.freeze({ vig: 10, end: 10, str: 12, dex: 11, wis: 9 }), // W-17d (K-18, TERV 5.6): + Bölcsesség 9
  // Starting equipment (TERV 5.1 / 5.3): sword + knife (the knife can be dropped: 31 % → 27.5 %, light roll).
  mainHand: 'ranger-sword',
  spare: Object.freeze(['hunting-knife']),
  offHand: 'torch',
  armourWeight: 6.5, //   ranger clothes 5 + cloak 1.5
  armourAbsorb: 0.07, //   clothes 6 % + cloak 1 % (5.3); used instead of the category default when set
  flask: Object.freeze({ charges: 4, heal: 0.45 }),
  athelas: 1,
});

/** The hobbit (K-01, not playable until the user decides): HP 400, stamina 100, load 34, 10 / 11 / 8 / 14. */
export const HOBBIT = Object.freeze({
  id: 'hobbit',
  height: 1.1,
  radius: 0.25,
  hp: 400,
  stamina: 100,
  capacity: 34,
  attrs: Object.freeze({ vig: 10, end: 11, str: 8, dex: 14, wis: 10 }), // W-17d: Bölcsesség 10 (W-19 [értelmezés])
  mainHand: 'kitchen-knife',
  spare: Object.freeze([]),
  offHand: 'torch',
  armourWeight: 2,
  armourAbsorb: 0.03,
  flask: Object.freeze({ charges: 4, heal: 0.45 }),
  athelas: 0,
  reachScale: 0.8,
  rollDistScale: 0.9,
});
