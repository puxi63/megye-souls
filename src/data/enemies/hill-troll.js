// Ú-21, the hill-troll (W-51d; TERV-2b 4.2 #35, the Ú-21 sheet, 4.5 P-O3 "dombi troll láncon", 4.7 V02 / V05).
// Canon basis: "hill-trolls" in RotK V/10 (before the Black Gate), the trolls of the Ettenmoors (FR I/12, App A).
// In the Trollshaws in 3018 [értelmezés]. The Hungarian "dombi troll" [ellenőrizendő: HL — the TERV-2b form].
// The stone-troll's (Ú-4, troll.js) SMALLER, QUICKER kin: the W-51a rig × 0.8 (3.4 m), the W-51a AI
// (src/actors/ai/troll.js: the area blows, the knee pits from behind, the knee breaks, the sun) with this sheet.
// The SUN: as Ú-4 — 180 lit frames in the open by day turn it to stone (TERV-2b Ú-21 "Napfény: mint Ú-4"
// [értelmezés: the canon does not say it of every kind]).
// The TERV rows on the troll AI's keys (the stone-troll's clips under its row keys — troll.js aliases them):
//   slam   #1 Club blow        30 / 8 / 44, 150, poise 100, 2.8 m, NOT parryable (the light at f10)
//   slap   #2 Two-handed sweep 26 / 12 / 38, 120, poise 100, 3.5 m, `high` (a crouch ducks it), parryable
//   kick   #3 Stone kick       22 → 24 (D-21) / 6 / 30, 70 + the gravel (a 3 m cone), poise 50, parryable — no camp
//                              fire needed (a `kick` row without `fire`: troll.js W-51d branch)
//   leap   #4 Body slam        44 / 10 / 70, 200, poise 100, 3.5 m, NOT parryable — its shadow grows for 40 f
// No sack, no tree trunk, no stone throw, no stomp (not on the Ú-21 sheet).
import TROLL, { TROLL_HURTBOX, TROLL_KNEEL_HURTBOX } from './troll.js';

const F = (o) => Object.freeze(o);
const arc = (o) => Object.freeze(o);
/** The hill-troll's size over the stone-troll (TERV-2b "a W-51a rig ×0,8"). */
export const HILL_K = 0.8;
const sc = (list, k) => F(list.map((c) => F({ part: c.part, a: F(c.a.map((v) => +(v * k).toFixed(3))), b: F(c.b.map((v) => +(v * k).toFixed(3))), r: +(c.r * k).toFixed(3) })));

export default F({
  ...TROLL,
  id: 'hill-troll',
  hu: 'dombi troll',
  lore: 'A kőtroll kisebb, fürgébb rokona a Troll-vadon dombjairól; görcsös bunkót forgat, és kavicsot rúg a szemedbe. Az orkok néha láncon tartják. A napfény őt is kővé dermeszti, a térdhajlata ugyanúgy gyenge.',
  hp: 2200,
  stance: 110,
  poise: 100,
  height: +(4.2 * HILL_K).toFixed(2),
  radius: +(0.95 * HILL_K).toFixed(2),
  turnDeg: 110, //        quicker than the stone-troll (90) [értelmezés: "fürgébb"]
  scale: +(2.154 * HILL_K).toFixed(4),
  sizeK: +(2.154 * HILL_K).toFixed(4),
  hurtbox: sc(TROLL_HURTBOX, HILL_K),
  kneelHurtbox: sc(TROLL_KNEEL_HURTBOX, HILL_K),
  res: F({ slash: 0.8, pierce: 0.7, blunt: 1.0, fire: 1.3, westernesse: 1.0 }),
  move: F({ walk: 1.9, combat: 2.1, charge: 5.6, chargeFrames: 150 }),
  xp: 380,
  xpAgain: 0,
  reward: F({ treasure: 60, smithworkP: 0.3 }), // TERV "30 % ősi kovácsmunka · kincs 60" (W-59's items)
  attacks: F({
    // #1 Club blow: 30 / 8 / 44, 150, poise 100, 2.8 m — the club over its shoulder, a grunt. NOT parryable (the
    // light at f10). A + R = 52 → big.
    slam: F({
      S: 30, A: 8, R: 44, dmg: 150, poise: 100, staminaDmg: 80, reach: 2.8, track: 12, parry: false, signal: 10, cls: 'big', tele: 'average',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.0, weight: 34, react: 'knockdown', trail: false,
      shape: F({ kind: 'disc', fwd: 1.8, r: 1.0 }),
      arc: arc({ kind: 'vertical', from: 75, to: -50 }), pivotY: 2.1,
    }),
    // #2 Two-handed sweep: 26 / 12 / 38, 120, poise 100, 3.5 m, 150°, `high` (a crouching hero ducks under it);
    // parryable. A + R = 50 → big.
    slap: F({
      S: 26, A: 12, R: 38, dmg: 120, poise: 100, staminaDmg: 120, reach: 3.5, track: 10, parry: true, cls: 'big', tele: 'fast',
      type: 'blunt', heavy: true, high: true, step: 0.3, blade: 1.2, weight: 30, react: 'knockdown', trail: false,
      shape: F({ kind: 'cone', r: 3.5, deg: 150, y0: 1.05, y1: 2.1 }),
      arc: arc({ kind: 'horizontal', deg: 150, plane: 0, from: 'right' }), pivotY: 1.3,
    }),
    // #3 Stone kick: 24 (TERV 22, D-21) / 6 / 30, 70 + the gravel in a 3 m cone, poise 50, parryable. A + R = 36 →
    // fast. No camp fire needed (no `fire` field).
    kick: F({
      S: 24, A: 6, R: 30, dmg: 70, poise: 50, staminaDmg: 40, reach: 3.0, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.2, blade: 0.8, weight: 22, trail: false,
      shape: F({ kind: 'cone', r: 3.0, deg: 60, y0: 0.0, y1: 1.9 }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.8 }),
    }),
    // #4 Body slam: 44 / 10 / 70, 200, poise 100, 3.5 m — it leaps; its shadow grows on the ground for 40 f. NOT
    // parryable (the light at f24). A + R = 80 → big.
    leap: F({
      S: 44, A: 10, R: 70, dmg: 200, poise: 100, staminaDmg: 100, reach: 3.5, range: 5.5, minRange: 2.2, track: 12, parry: false, signal: 24, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 2.6, blade: 1.0, weight: 14, react: 'knockdown', trail: false,
      shape: F({ kind: 'disc', fwd: 0.8, r: 1.8 }), shadow: F({ frames: 40, r: 1.8 }),
      arc: arc({ kind: 'vertical', from: 30, to: -60 }),
    }),
  }),
  combos: Object.freeze([F({ from: 'slap', to: 'slam', within: 3.0, p: 0.4 })]),
  rush: null,
  grabShare: 1,
  weak: F({ parts: Object.freeze(['knee_l', 'knee_r']), backDeg: 75, dmg: 1.5, stance: 1.5 }),
});
