// Ú-19, the wolf-rider — an orc on a warg (W-51d; TERV-2b 4.2 #30, the Ú-19 sheet, 4.5 P-V2 "farkaslovas-portya",
// 4.7 V02 / V06, 4.8 "Farkaslovas: +1 draw (az ork külön háló)"). Canon basis: the goblins riding wolves in The Hobbit
// ch. 17 (the Battle of Five Armies); "wolf-riders" of Isengard in TT III/2. Wolf-riders in the Trollshaws in October
// 3018 are ours [értelmezés]. The Hungarian "farkaslovas" [ellenőrizendő: HL — the TERV-2b name].
//
// TWO fighters, two life bars (TERV "ork 200 + varg 300"):
//   the MOUNT   this sheet (default export): the W-51b warg (its rig, model warg.glb, the W-13f wolf AI under
//               src/actors/ai/warg.js — the W-70 ground filter, the W-51b ledge rules) with the mounted mode on top
//               (src/actors/ai/wolfrider.js): it circles the hero at 12–18 m and runs the CHARGE ARC; once its rider is
//               knocked off (or killed) it goes on as a plain warg (the rows below are the warg's own)
//   the RIDER   WOLFRIDER_ORC (named export): the W-13e small orc on its back (its rig, its clips, its band AI —
//               src/actors/ai/orc.js — once on foot), HP 200, the lance. The sheet keeps the id 'orc-small' on
//               purpose: knocked off, "az ork kis orkként" folytatja (TERV) — its clips, its bestiary card, its drops
//               are the small orc's. The mount's sheet carries the wolf-rider's own card id ('wolfrider').
//
// The TERV rows:
//   #1 the passing LANCE thrust (the rider's `lance`, `high`: a crouching hero ducks it): 26 / 8 / 34, 90, poise 50,
//      2.6 m to the side, parryable. A + R = 42 → medium. Its startup is the orc's own (the W-29 edge arrow turns
//      yellow off screen, red in the active frames) — the "szél-nyíl" of the TERV.
//   #2 the warg's BITE in the charge (the mount's `rideBite`): 20 → 24 (D-21: a 'fast' telegraph ≥ 24) / 6 / 30, 80,
//      poise 50, parryable. A + R = 36 → fast. Only when the hero stands in the warg's path.
//   #3 the CHARGE ARC (the mount's movement, `mount.arc`): a ~20 m arc round the hero at the gallop that closes in and
//      ends in #1 on the pass (the hero on the rider's lance side). Its start: a snarl + a dust streak along the
//      arc's first metres; the lance's startup then marks the pass.
// Knock-off (TERV "ugró, feltöltött, dobás, nyíl, lángcsóva éri el"): the mounted rider is reached only by a jump
// attack, a charged blow, a throw / an arrow or fire (the flame sweep, a fire spell — not the plain torch blow); every
// other blow is fended off by the rider (0 damage, a 'block' contact) and the warg below takes the blades that reach
// it. A blow that reaches him KNOCKS HIM OFF (its damage taken; a knockdown beside the warg), and he fights on as a
// small orc; the warg goes on as a warg. The warg killed under him: he jumps off on his feet.
// Fields beyond the warg's (src/data/enemies/warg.js): `mount` (below), `riderSheet` (the rider's id).
import ORC_SMALL from './orc-small.js';
import { WARG_BASE, WARG_SCALE, wargRows } from './warg.js';

const F = Object.freeze;
const arc = (o) => F(o);

/** The mounted mode's numbers (src/actors/ai/wolfrider.js). Metres, frames at 60 Hz, m/s. */
export const MOUNT = F({
  circle: F([12, 18]), //       TERV "párban köröz 12–18 m-en"
  circleSpeed: 6.0, //          the canter on the circle
  arc: F({
    len: 20, //                 TERV "20 m-es ív a hős körül"
    speed: 9.0, //              the gallop (the warg's charge speed)
    passLat: 1.7, //            the pass line: the hero this far off the warg's flank (the lance reaches 2.6)
    passOn: 2.2, //             a pass this close counts as "on the line" for the lance's start
    runOut: 70, //              frames of the straight run on past the hero before it turns out again
    cooldown: F([240, 420]), // frames between two arcs of the same rider
    gap: 150, //                frames between two arcs of the PAIR (one rider at a time: the other circles)
    first: 90, //               no arc in the first 1.5 s of the fight
    mark: 6, //                 the dust streak's step (frames) during the first `markFrames`
    markFrames: 30,
    biteWithin: 2.0, //         #2: the hero this close in front of the galloping warg → the bite
    biteDeg: 35,
  }),
  // the seat (the warg's back × its size): the orc's hips this high over the warg's feet point, this far forward
  seat: F({ y: +(0.74 * WARG_SCALE).toFixed(3), fwd: +(0.04 * WARG_SCALE).toFixed(3), hip: 0.8 }),
  // the knock-off: the knockdown, the landing spot beside the warg (m); the mounted hurtbox in the rider's root
  // space (his root = the hips on the saddle, facing −Z): the trunk and the head above the warg's back
  off: F({ side: 1.3, frames: 0 }),
  hurtbox: F([
    F({ part: 'torso', a: F([0, 0.08, 0.02]), b: F([0, 0.58, -0.04]), r: 0.26 }),
    F({ part: 'head', a: F([0, 0.8, -0.06]), b: F([0, 0.8, -0.06]), r: 0.17 }),
  ]),
  height: 0.98, //              the rider's fighter height while mounted (a throw aimed at him flies over the warg)
  reach: F(['charged', 'jumpHeavy', 'flameSweep']),
});

/** The rider (W-13e small orc, HP 200, the lance; id kept 'orc-small' — see above). */
export const WOLFRIDER_ORC = F({
  ...ORC_SMALL,
  hp: 200,
  xp: 50, //          the wolf-rider's 120 split: the rider 50 + the mount 70 [értelmezés]
  wolfrider: true, // (the sheet of a mounted orc: src/actors/ai/wolfrider.js)
  weapons: F({ main: 'assets/props/weapons/brigand-spear.glb' }), // the lance [értelmezés: the stand-in spear]
  attacks: F({
    ...ORC_SMALL.attacks,
    // #1 the passing lance thrust: 26 / 8 / 34, 90, poise 50, 2.6 m to the side, `high` (the lance at ≥ 1.3 m: a
    // crouching hero ducks it), parryable. A + R = 42 → medium. Only from the saddle (weight 0: never on foot).
    lance: F({
      S: 26, A: 8, R: 34, dmg: 90, poise: 50, staminaDmg: 40, reach: 2.6, track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', high: true, low: 1.3, step: 0, blade: 0.6, weight: 0, trail: true,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.9 }),
    }),
  }),
});

const ROWS = wargRows(WARG_SCALE, { bite: 70, flank: 60, leap: 110, drag: 40 });

export default F({
  ...WARG_BASE,
  id: 'wolfrider',
  hu: 'farkaslovas',
  lore: 'Ork a varg hátán: a hős körül vágtat, és elhaladtában lándzsával szúr. Ugró vagy feltöltött ütéssel, dobással vagy tűzzel le lehet ütni a nyeregből — onnan gyalog folytatja, a varg pedig magában.',
  ai: 'wolfrider',
  riderSheet: 'orc-small',
  hp: 300,
  stance: 40,
  poise: 35,
  xp: 70,
  leash: F({ dist: 70, unseen: 600 }),
  mount: MOUNT,
  attacks: F({
    ...ROWS,
    // #2 the bite in the charge: 24 (TERV 20, D-21) / 6 / 30, 80, poise 50. A + R = 36 → fast. Only from the gallop
    // (weight 0: the mounted mode starts it); the warg's bite clip on its own warp.
    rideBite: F({
      ...ROWS.bite,
      S: 24, A: 6, R: 30, dmg: 80, poise: 50, staminaDmg: 40, cls: 'fast', tele: 'fast', weight: 0, step: +(1.2 * WARG_SCALE).toFixed(2),
      clip: F({ name: 'wolf_bite', warp: F([[0, 0], [24, 22], [30, 28], [60, 80]]) }),
    }),
  }),
  loot: null, // (TERV "varg: 25 % kóc, 10 % bőr és ín": data/drops.js FIELD_DROPS.wolfrider; the rider: the small orc's row)
});
