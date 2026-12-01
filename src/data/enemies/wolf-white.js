// Ú-12, the white wolf (W-41e; TERV-2b 4.3, an ELITE wolf: MO3 and M10 at night, at most one per pack — the pack's
// elite place). Canon basis: the white wolves that came into Eriador from the north over the frozen rivers in the Fell
// Winter (App. B, 2911) [ellenőrizendő]; that a remnant of such an old pack hunts the deep of the Woody End in 3018 is
// ours [értelmezés]. The name "fehér farkas" is a common noun. The W-13f wolf (its AI src/actors/ai/wolf.js through
// src/actors/ai/wolf-white.js, the quadruped animator, the pack) scaled × 1.1, white-silver fur #d8dce0 and icy blue
// eyes #a8c8e8 (assets/characters/wolf-white.glb = wolf.glb recoloured by tools/wolfbake/white.mjs; the eyeshine in
// that colour). TERV-2b 4.3 → data: 240 / 32 / 25, fire × 1.3 (less afraid of fire than the grey: within 2 m it does
// not come face on — `fire.torchKeep` 2), the W-13f rows × 1.25 damage + #5 the cold bite (26 / 6 / 34, 60 + cold 20).
// Format: src/data/enemies/wolf.js; beyond it: `elite` (the gold banner at its fall; one per pack — the elite place, so
// it gets no TERV-2b 4.4 modifier of its own), `look` (the eyeshine colour), attacks.<row>.cold (a 'combat:status' cold
// on a landed bite), attacks.<row>.p (the share of the bites that are this row: wolf-white.js).
import WOLF, { WOLF_BASE } from './wolf.js';

const arc = (o) => Object.freeze(o);
const x125 = (r) => Object.freeze({ ...r, dmg: Math.round(r.dmg * 1.25) });

export const WHITE_LOOK = Object.freeze({ fur: '#d8dce0', eye: '#a8c8e8', eyeshine: 0.5 });

export default Object.freeze({
  ...WOLF_BASE,
  id: 'wolf-white',
  ai: 'wolf-white',
  hu: 'fehér farkas',
  lore: 'Fehér-ezüst bundájú, jégkék szemű farkas egy régi, északról jött falka maradékából. Erősebben mar a szürkéknél, és a harapása átfagyaszt. A tűztől kevésbé fél: csak egészen közelről hátrál meg előle.',
  model: 'assets/characters/wolf-white.glb',
  elite: true,
  scale: 1.1,
  height: 1.05,
  radius: 0.39,
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: Object.freeze([0, 0.66, -0.55]), b: Object.freeze([0, 0.62, 0.6]), r: 0.26 }),
    Object.freeze({ part: 'head', a: Object.freeze([0, 0.81, -0.95]), b: Object.freeze([0, 0.81, -0.95]), r: 0.18 }),
  ]),
  res: Object.freeze({ ...WOLF_BASE.res, fire: 1.3 }),
  hp: 240,
  stance: 32,
  poise: 25,
  xp: 55,
  move: Object.freeze({ walk: 1.5, combat: 3.3, charge: 7.6 }),
  fire: Object.freeze({ ...WOLF_BASE.fire, torchKeep: 2.0, raisedFlee: 60, sweepFlee: 80, hitFlee: 100 }),
  look: WHITE_LOOK,
  attacks: Object.freeze({
    bite: x125(WOLF.attacks.bite),
    hamstring: x125(WOLF.attacks.hamstring),
    lunge: x125(WOLF.attacks.lunge),
    // #5 The cold bite: 26 / 6 / 34, 60 + cold 20, poise 25, 1.4 m. A + R = 40 → medium. Telegraph (26 f): the bite's
    // snarl. Picked instead of the plain bite with `p`.
    coldBite: Object.freeze({
      S: 26, A: 6, R: 34, dmg: 60, poise: 25, staminaDmg: 20, reach: 1.4, track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', step: 0.9, blade: 0.5, radius: 0.17, pivotY: 0.72, weight: 0, cold: 20, p: 0.4, arc: arc({ kind: 'thrust', pitch: -8, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [26, 22], [32, 28], [66, 80]]) }),
    }),
  }),
});
