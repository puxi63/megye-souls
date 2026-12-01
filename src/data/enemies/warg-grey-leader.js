// Ú-22, the great grey warg-leader (W-51b per TERV-2b 6.1 "W-51b + Ú-22 … a varg-adatokon"; TERV-2b 4.2 #31, the
// Ú-22 sheet; mini-boss of gate K9, the V06 cliff path, ONLY at night, once, with 2–4 wargs: P-V3). Canon picture: the
// great grey wolf, the wargs' chieftain, at the glade in The Hobbit ch. 6; this one is ours [értelmezés]. The name
// "nagy szürke varg-vezér" is descriptive. Its own model assets/characters/warg-grey.glb (tools/wolfbake/warg.mjs,
// ash grey [értelmezés]) × 1.6.
// TERV: 1500 / 110 / 80; hyper armour on the #4 wind-up; fire × 1.5; the Ú-5 set × 1.3 (on the leader's numbers
// [értelmezés]) +
//   #6 attacks.wedge      the LEDGE HERDING: it and 2 wargs in a wedge towards the edge — a 60 f ground mark (the
//                         chevron of dust from the land side through the hero's spot to the edge), then the charge
//   #7 attacks.howl       the MOON HOWL: its band +15 % for 12 s, the hero's fear +20 (src/actors/rider/fear.js)
//   below 30 % HP         it LEAPS OVER the fire ring once (the wolves' campfire rule broken one time: `fireJump`)
// The reward: 900 xp (again 250), the warg-leader's pelt (a cloak: fear res 20, cold 20, wargs / wolves −8 % on you —
// W-55 / W-59 owns the item `warg-leader-pelt`), 1 ancient smith-work, +1 talent point (`mini.reward`).
import { scaledHurtbox, WARG_BASE, wargRows } from './warg.js';

const arc = (o) => Object.freeze(o);
const F = Object.freeze;
const K = 1.6;
const X = 1.3;

const rows = wargRows(K, { bite: Math.round(85 * X), flank: Math.round(75 * X), leap: Math.round(130 * X), drag: Math.round(40 * X) });

export default F({
  ...WARG_BASE,
  id: 'warg-grey-leader',
  hu: 'nagy szürke varg-vezér',
  lore: 'A vargok hatalmas, ősz vezére, a Völgyzugoly fölötti sziklaperem ura. Holdas éjjel üvölt, és a falkájával ék alakban a szakadék felé tereli a prédát. Még a tűzkört is átugorja, ha vérét ontják.',
  model: 'assets/characters/warg-grey.glb',
  scale: K,
  height: +(0.95 * K).toFixed(2),
  radius: +(0.36 * K).toFixed(2),
  length: +(1.55 * K).toFixed(2),
  hurtbox: scaledHurtbox(K),
  res: F({ ...WARG_BASE.res, fire: 1.5 }),
  hp: 1500,
  stance: 110,
  poise: 80,
  xp: 900,
  xpAgain: 250,
  tierLock: true,
  mini: F({ id: 'warg-grey-leader', gate: 'k9', night: true, reward: F({ treasure: 0, smithWork: 1, talent: 1, gear: F(['warg-leader-pelt']) }) }),
  move: F({ walk: 2.0, combat: 4.5, charge: 9.4 }),
  fire: F({ ...WARG_BASE.fire, raisedFlee: 50, sweepFlee: 70, hitFlee: 80 }),
  leash: F({ dist: 60, unseen: 900 }),
  ring: F({ ...WARG_BASE.ring, r: 6.4 }),
  fireJump: F({ below: 0.3, times: 1, from: 2.5, to: 8.5 }),
  loot: F({ tow: 0.25, treasure: 0.1 }),
  death: F({ despawn: 600, sink: 90 }),
  attacks: F({
    ...rows,
    // hyper armour on the leg grab's wind-up (TERV "HA a #4 felhúzásán")
    legDrag: F({ ...rows.legDrag, armor: F({ from: 0, to: rows.legDrag.S - 1, poise: 80 }) }),
    // #6 The wedge (cd 16 s, only by a ledge — the hero within 8 m of an edge, the warning on): S 60 the ground mark
    // (the dust chevron to the edge; 2 wargs take the wedge's wings), then the charge through the hero's spot (5 m),
    // poise 100 → knockdown away from it — towards the drop. A + R = 52 → big. Parryable, rolled through, blocked.
    wedge: F({
      S: 60, A: 12, R: 40, dmg: Math.round(rows.lunge.dmg * 0.8), poise: 100, staminaDmg: 80, reach: +(1.3 * K).toFixed(2), track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', step: 5.0, stepFrom: 52, blade: +(0.5 * K).toFixed(2), radius: +(0.18 * K).toFixed(2), pivotY: +(0.72 * K).toFixed(2), weight: 0, react: 'knockdown', crouch: 0.7,
      crouchFrames: 52, cooldown: 960, wings: 2, spread: 2.6, within: 8,
      arc: arc({ kind: 'thrust', pitch: -12, len: 0.4 }), clip: F({ name: 'wolf_jump', from: 52, warp: F([[0, 0], [8, 22], [20, 34], [40, 55]]) }),
    }),
    // #7 The moon howl (cd 30 s): the band within 30 m +15 % for 12 s; the hero within 20 m fear +20. A + R = 61 → big.
    howl: F({
      S: 30, A: 1, R: 60, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'big', tele: 'average',
      type: 'pierce', noHit: true, weight: 0, buff: F({ frames: 720, dmg: 1.15, r: 30, fear: 20, fearR: 20 }), cooldown: 1800, trail: false,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }), clip: F({ name: 'wolf_idle2', warp: F([[0, 0], [91, 88]]) }),
    }),
  }),
});
