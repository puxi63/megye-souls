// Ú-12b, the white pack leader (W-41e; TERV-2b 4.3, mini-boss of gate K4+, the MO3 fox-hole clearing in the deep of
// the Woody End, ONLY at night, once) [értelmezés; the name "fehér falkavezér" is descriptive]. The white wolf
// (wolf-white.js) × 1.3 with its pack (P-W3: white wolf × 2 + wolf × 2); 900 / 80 / 60. Its own rows are the white
// wolf's, heavier [B] (the TERV gives only its extras): bite 48, hamstring 38, lunge 75, cold bite 70 + cold 25 — at
// K4+ (target 10, 505 HP, medium armour) the lunge is 13 %, its call with the pack (#7) up to ~30 %.
// Extras (src/actors/ai/wolf-white.js):
//   #6 attacks.howl    the winter howl (cd 25 s): the pack 10 s +20 % speed, the hero cold +30
//   #7 attacks.rush    the encircling rush on its call: 3 wolves at once from 3 directions after a 40 f warning
//                      circle on the ground round the hero (each then its own lunge: its crouch is the 2nd telegraph)
//   fog                below `below` of its HP: a fog veil r m round it (the sight; the W-34h smoke cloud)
import { WOLF_BASE } from './wolf.js';
import WHITE from './wolf-white.js';

const arc = (o) => Object.freeze(o);
const S = 1.3;

export default Object.freeze({
  ...WHITE,
  id: 'wolf-white-leader',
  hu: 'fehér falkavezér',
  lore: 'Öreg fehér farkas, a régi északi falka vezére. Üvöltésére a falkája megiramodik, és a jelére három irányból ugranak egyszerre. Ha megsebesül, ködöt von maga köré, mint a téli éjszaka.',
  elite: false,
  scale: S,
  height: 1.25,
  radius: 0.46,
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: Object.freeze([0, 0.78, -0.65]), b: Object.freeze([0, 0.73, 0.72]), r: 0.31 }),
    Object.freeze({ part: 'head', a: Object.freeze([0, 0.96, -1.12]), b: Object.freeze([0, 0.96, -1.12]), r: 0.21 }),
  ]),
  hp: 900,
  stance: 80,
  poise: 60,
  xp: 350,
  tierLock: true,
  // the reward: the white wolf pelt (data/armour.js), the wolf-tooth ring (data/rings.js, TERV-2b 5.3: Ú-12b), +1 talent
  mini: Object.freeze({ id: 'wolf-white-leader', gate: 'k4p', phase2: 0.5, night: true, reward: Object.freeze({ treasure: 0, smithIron: 0, lore: 0, gear: Object.freeze(['white-wolf-pelt', 'wolf-tooth-ring']) }) }),
  move: Object.freeze({ walk: 1.6, combat: 3.4, charge: 7.8 }),
  fire: Object.freeze({ ...WHITE.fire, raisedFlee: 50, sweepFlee: 70, hitFlee: 80 }),
  leash: Object.freeze({ dist: 60, unseen: 900 }),
  attacks: Object.freeze({
    bite: Object.freeze({ ...WHITE.attacks.bite, dmg: 48, reach: 1.5, blade: 0.55, pivotY: 0.86 }),
    hamstring: Object.freeze({ ...WHITE.attacks.hamstring, dmg: 38, reach: 1.43, blade: 0.55, pivotY: 0.47 }),
    lunge: Object.freeze({ ...WHITE.attacks.lunge, dmg: 75, reach: 1.62, blade: 0.65, pivotY: 0.94 }),
    coldBite: Object.freeze({ ...WHITE.attacks.coldBite, dmg: 70, cold: 25, reach: 1.62, blade: 0.65, pivotY: 0.94 }),
    // #6 The winter howl: head up, a long howl (the clip held 88 f) — the pack +20 % speed for 10 s, the hero cold +30.
    // cd 25 s. No blade. A + R = 48 → big (a free punish).
    howl: Object.freeze({
      S: 40, A: 1, R: 47, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', noHit: true, weight: 0, buff: Object.freeze({ frames: 600, speed: 1.2, cold: 30 }), cooldown: 1500, trail: false,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }), clip: Object.freeze({ name: 'wolf_idle2', warp: Object.freeze([[0, 0], [88, 88]]) }),
    }),
    // #7 The call to the encircling rush: 40 f (the warning circle on the ground round the hero), then 3 wolves lunge at
    // once from 3 directions (each its own 30 f crouch first). No blade itself. cd 18 s [B].
    rush: Object.freeze({
      S: 40, A: 1, R: 47, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', noHit: true, weight: 0, wolves: 3, ringR: 1.6, spread: 4.6, cooldown: 1080, trail: false,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }), clip: Object.freeze({ name: 'wolf_headlow', warp: Object.freeze([[0, 0], [88, 88]]) }),
    }),
  }),
  fog: Object.freeze({ below: 0.5, r: 8 }),
  ring: Object.freeze({ ...WOLF_BASE.ring, r: 5.6 }),
  death: Object.freeze({ despawn: 600, sink: 90 }),
});
