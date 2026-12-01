// The shade (TERV 6.6; W-15) — the barrow-wight's false memory, only ever summoned (the wight's #7, the boss's A5).
// Canon basis: on waking Merry speaks of the men of Carn Dûm and a spear in his heart (FR I/8, LE B-32); the phantom
// warrior as an enemy is [interpretation]. In the UI the hobbit may only be "Trufa" (LE A-48) — this file names no one.
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/shade.js):
//   kinds                   'spear' | 'sword' — the weapon a shade carries (spawn mode, or every third one a sword)
//   attacks.<row>.kind      the weapon kind that uses the row (charge: both)
//   attacks.<row>.step      the forward drift of the row (m)
//   attacks.charge.pair     the double charge needs a second shade: both start it on the same step (40 f signal:
//                           the two raise their weapons and strike them together), then thrust from two directions
//   attacks.<row>.minRange  the AI does not pick the row closer than this
//   lifetime, torch         600 f; in torchlight (3 m) it fades within 60 f
//   look                    the translucent fresnel material (alpha 0.35, #9fb2d6) — no corpse: it dissolves
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'shade',
  hu: 'árnyharcos',
  ai: 'shade',
  model: 'assets/characters/shade.glb',
  surface: 'undead', //  a phantom: cold dust, no blood
  footIK: false, //      it drifts, its feet never touch the ground
  hp: 60, //             every blow dissolves it
  stance: 10,
  poise: 0,
  height: 1.85,
  radius: 0.35,
  turnDeg: 240,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.5 }),
  move: Object.freeze({ walk: 2.4, combat: 2.4, charge: 2.4 }), // "sodródás 2,4 m/s"
  xp: 0,
  summoned: true,
  kinds: Object.freeze(['spear', 'spear', 'sword']),
  attacks: Object.freeze({
    // Spear thrust: 30 / 6 / 30, 55, 2.6 m, parryable. A + R = 36 → fast. Telegraph: the spear drawn back, a cold
    // gleam on its head.
    thrust: Object.freeze({
      S: 30, A: 6, R: 30, dmg: 55, poise: 50, staminaDmg: 40, reach: 2.6, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'pierce', step: 0.6, blade: 0.6, radius: 0.06, weight: 60, kind: 'spear', arc: arc({ kind: 'thrust', pitch: -4, len: 0.9 }),
    }),
    // Sword cut: 30 / 6 / 24, 50, 1.8 m. A + R = 30 → fast.
    cut: Object.freeze({
      S: 30, A: 6, R: 24, dmg: 50, poise: 50, staminaDmg: 40, reach: 1.8, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.5, blade: 0.85, weight: 60, kind: 'sword', arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'right' }),
    }),
    // Double charge: a 40 f signal (the two phantoms strike their weapons together), then a thrust from two
    // directions: 40 / 6 / 30, 55, a 2.6 m drift. A + R = 36 → fast. The drift ends at the hero (the combat's
    // magnet), so the hitbox is the whole spear (`blade` 1.8 m: the head and the shaft drive through).
    charge: Object.freeze({
      S: 40, A: 6, R: 30, dmg: 55, poise: 50, staminaDmg: 40, reach: 2.6, track: 10, parry: true, cls: 'fast', tele: 'heavy',
      type: 'pierce', step: 2.6, minRange: 2.8, blade: 1.8, radius: 0.07, weight: 0, kind: 'any', pair: true, arc: arc({ kind: 'thrust', pitch: -4, len: 0.9 }),
    }),
  }),
  charge: Object.freeze({ maxRange: 5.6, cooldown: 300, partnerRange: 8 }),
  lifetime: 600,
  torch: Object.freeze({ radius: 3, frames: 60 }),
  form: 30, //    frames it takes to form when summoned
  bodyLife: false, // W-10b: no physical fall (it floats and dissolves)
  knockdown: false,
  dissolve: 30, // frames it takes to dissolve (death, the end of its life, the torch)
  hover: 0.1, //  its feet above the ground (m)
  look: Object.freeze({ color: 0x9fb2d6, alpha: 0.35, rim: 1.0, rimPower: 2.2 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/crawlhand/shade.json' }),
  clips: Object.freeze({ float: 'shade_float', floatSword: 'shade_float_sword' }),
});
