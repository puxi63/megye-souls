// The crawling hand (TERV 6.4; W-15) — the barrow-wight's hand. Canon: it comes round the corner of the chamber walking
// on its fingers; cut off, it still writhes (FR I/8, LE B-20). The name "kúszó kar" is descriptive.
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// `traits` is the ONLY place where the combat learns that this target is special (JK-37, src/combat/traits.js):
//   low        the low-target rule of JK-13 (the hero's blade is extended down to 0.10 m at contact), the lock point
//              is the capsule's centre (src/actors/ai/crawlhand.js gives the actor a lockPoint());
//   stompable  while `fighter.flipped` (on its back, 40 f — the AI sets it after a flinch or a parried leap) a light
//              attack above it is the critical stomp: instant kill (TERV 4.6, src/data/frames.js criticals.stomp).
//
// Fields beyond the combat schema (read by src/actors/ai/crawlhand.js):
//   attacks.<row>.step      the forward step of the row (m; the combat's JK-16 step + magnet ≤ × 1.3) — the leaps
//                           (their `reach` = the step: the magnet lands the palm at the hero's capsule + 0.1 m, the
//                           fingertips 0.3 m further — the "3 m leap" is reach + the AI slack + the hero's radius)
//   attacks.<row>.minRange  the AI does not pick the row closer than this (m)
//   attacks.<row>.slow      { frames, factor } the hero's movement slowed after a hit (TERV 6.4 #1)
//   attacks.<row>.cold      the cold build-up of a hit (emitted as 'combat:status' — the meter comes later)
//   attacks.<row>.latch     the chance that a landed leap clings to the hero (#2)
//   attacks.throat.only     #4 only on a lying / sleeping / frozen hero (fighter.asleep / frozen / lying)
//   latch, theft, writhe    #2, #5, #6 (not attack rows: no hitbox of their own)
//   hearing                 no eyes (TERV 6.4): hearing 10 m, vibration (a sprint) 12 m
//   wall                    walking on walls up to 2 m (the fingertips' highest point), the leap from a wall
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'crawlhand',
  hu: 'kúszó kar',
  ai: 'crawlhand',
  model: 'assets/characters/crawlhand.glb',
  surface: 'undead', //  cold dust and dry skin — never blood (TERV 4.9)
  footIK: false, //      its own finger IK (src/actors/ai/crawlhand.js)
  hp: 110,
  stance: 15,
  poise: 5, //           almost every blow makes it flinch → it flips on its back (40 f) → stomp
  height: 0.3, //        TERV 6.4: 1.3 m long, 0.3 m high, one flat capsule
  radius: 0.15, //       the physics body (at the palm); the hurtbox is the flat capsule below
  length: 1.3,
  turnDeg: 360,
  traits: Object.freeze({ low: true, stompable: true }),
  // one flat capsule along the hand and forearm (root space: the palm at the origin, facing −z here as every
  // hurtbox def — the AI moves it onto walls and onto its back): fingertips 0.22 m ahead, the arm's end 0.98 m behind
  hurtbox: Object.freeze([Object.freeze({ part: 'hand', a: Object.freeze([0, 0.15, -0.22]), b: Object.freeze([0, 0.12, 0.98]), r: 0.15 })]),
  res: Object.freeze({ slash: 1.2, pierce: 0.8, blunt: 1.0, fire: 1.5, westernesse: 1.5 }),
  move: Object.freeze({ walk: 1.4, combat: 3.8, charge: 3.8 }), // "ujjakon 3,8 m/s"
  xp: 8,
  tokens: 1, //          one melee token of the shared 2 (TERV 6 intro, 6.4)
  maxPerPlace: 3, //     "egy helyen max. 3" (the spawner / W-20c reads it)
  hearing: Object.freeze({ any: 10, sprint: 12 }),
  attacks: Object.freeze({
    // #1 Ankle leap: 24 / 8 / 30, 30 + slow 120 f (60 %) + cold 15, a 3 m leap, parryable (a parried leap flips it on
    // its back). A + R = 38 → fast. Telegraph (24 f, E-02): it tenses, the wrist rises, a dry scrape.
    leap: Object.freeze({
      S: 24, A: 8, R: 30, dmg: 30, poise: 25, staminaDmg: 20, reach: 2.6, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 2.6, minRange: 1.6, radius: 0.12, blade: 0.32, weight: 50, cold: 15,
      slow: Object.freeze({ frames: 120, factor: 0.6 }), latch: 0.3, pivotY: 0.2, arc: arc({ kind: 'thrust', pitch: -6, len: 0.3 }),
    }),
    // #3 Finger sweep: 24 / 6 / 24, 25, 1.0 m, parryable. A + R = 30 → fast. Telegraph: the hand turns on its side.
    sweep: Object.freeze({
      S: 24, A: 6, R: 24, dmg: 25, poise: 25, staminaDmg: 20, reach: 1.0, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.3, radius: 0.1, blade: 0.45, pivotY: 0.18, weight: 50, arc: arc({ kind: 'horizontal', deg: 140, from: 'right' }),
    }),
    // #4 Throat leap: 30 / 8 / 40, 90, 3 m, parryable — ONLY on a lying, sleeping or frozen hero (the wight's chant
    // victims, TERV 4.7 "Álom"). A + R = 48 → big.
    throat: Object.freeze({
      S: 30, A: 8, R: 40, dmg: 90, poise: 50, staminaDmg: 40, reach: 2.5, track: 8, parry: true, cls: 'big', tele: 'average',
      type: 'slash', step: 2.5, minRange: 0, radius: 0.14, blade: 0.32, pivotY: 0.25, weight: 0, only: 'helpless', arc: arc({ kind: 'thrust', pitch: 0, len: 0.3 }),
    }),
  }),
  // #2 Clinging (after a landed #1, 30 %): cold +5 / s, the hero's stamina regen × 0.5; one roll knocks it off (it
  // lands on its back: stompable).
  latch: Object.freeze({ coldPerSec: 5, regen: 0.5, maxFrames: 600 }),
  // #5 Theft: a weapon / treasure lying on the ground is dragged towards the wight / the barrow at 0.5 m/s (drops it
  // when struck or when the hero comes within `flee` m). Items: ctx.groundItems (the sandbox: &loot=x,z).
  theft: Object.freeze({ speed: 0.5, notice: 8, flee: 2.5, grab: 0.35 }),
  // #6 Writhing after it is cut down: 0–180 f; stepping on it (within 0.6 m) → 20 % it grabs the ankle: slow 60 f.
  writhe: Object.freeze({ frames: Object.freeze([0, 180]), dist: 0.6, chance: 0.2, slow: Object.freeze({ frames: 60, factor: 0.6 }) }),
  // On its back after a flinch or a parried leap (TERV 4.6): 40 f, stompable.
  flip: Object.freeze({ frames: 40 }),
  // walking on walls: the fingertips at most 2.0 m high; the leap from the wall.
  wall: Object.freeze({ maxTip: 2.0, attach: 1.5, climbSpeed: 1.2 }),
  knockdown: false, // W-10b: no knockdown reaction (its own rig and reactions)
  death: Object.freeze({ dust: 48, despawn: 240, rings: 72 }), // crumbles to grey dust, the rings roll away
  sounds: Object.freeze({ bank: 'assets/audio/sfx/crawlhand/crawlhand.json' }),
  ringColor: 0xd4af37,
  // the character material: closed solids → front faces only (the W-13a G5 fix)
  material: Object.freeze({ side: 'front' }),
});
