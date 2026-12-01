// Ú-10, the drover-boss (W-41e; TERV-2b 4.3, mini-boss of gate K2+, the MO6 drovers' camp) [értelmezés: one of the
// strangers' "big men" (FR VI/8); the name "a hajcsár-gazda" is descriptive]. The brigand rig × 1.1 (his own figure
// assets/characters/drover-boss.glb: studded leather, the hooked chain), the brigand two-handed maul (the heavy clips
// retimed: tools/animedit/gen/mini-clips.mjs → assets/anims/humanoid27/mb_*.json), the AI src/actors/ai/drover-boss.js.
// TERV-2b 4.3 → data: HP / stance / poise 1100 / 90 / 70; V / Sz / Zú / T / Ny× 1.0 / 1.0 / 0.9 / 1.2 / 1.0; hyper
// armour on #3 and #5's wind-up; no shield. Damage for the K2+ target level 7 (480 HP, medium armour 15 %): #1 93 =
// 19 %, #3 136 = 28 % (+ the ring 34), #2 both 183 = 38 % (rollable between), #5 77 = 16 % — qa/boss/shire-minis.mjs.
// Fields beyond the brigand sheets (brigand-maul.js, drover-fork.js):
//   mini              { id (gates.js mini id, the save's roguelite.minis key), gate, phase2 (HP fraction) } — the
//                     encounter (src/actors/minis/encounter.js): the 50 % damage memory, the boss bar, for good once won
//   attacks.<row>.noHit   no blade: the row acts at its S in drover-boss.js (the whistle, the fire kick, the chain)
//   attacks.<row>.phase   only from this phase on (2 = below `mini.phase2`)
//   attacks.slam.ring     the 2 m shock ring round the maul's impact point (fwd m ahead): its own row through the
//                         combat's projectileHit (a roll's i-frames dodge it, a block takes it)
//   attacks.kick.field    the kicked camp fire: an ember field r m round the fire for `frames`, `perSec` (fire.js pool)
//   attacks.whip          the hooked chain: a 120° lash to `reach` m, `high` (a crouching hero ducks under it), a cart
//                         between them stops it (the arena's covers), a landed lash pulls the hero `pull` m in
//   attacks.whistle.adds  how many of the camp's hidden drovers the whistle calls (once)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'drover-boss',
  hu: 'hajcsár-gazda',
  lore: 'A tábor gazdája, az idegenek egyik nagy embere: kétkezes buzogánnyal és kampós lánccal harcol, pajzsot nem visel. Sípjára a szekerek mögül előjönnek az emberei. Ha megsebzik, dühében szétrúgja a tábortüzet.',
  ai: 'drover-boss',
  family: 'brigand',
  role: 'heavy',
  model: 'assets/characters/drover-boss.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/brigand-maul.glb', twoHand: true }),
  surface: 'flesh',
  footIK: true,
  hp: 1100,
  stance: 90, //          6.9 s to regenerate (TERV "90 (6,9 s)")
  poise: 70,
  height: 2.06,
  radius: 0.45,
  turnDeg: 300,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 0.9, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.2, combat: 1.5, charge: 3.6 }),
  xp: 400,
  tierLock: true, //      W-57: a mini-boss is never thinned out (always tier A)
  // the first (and only) defeat: TERV-2b 4.3 "Jutalom" — treasure, 2 smith's iron, +1 talent point, 1 tanulság; the
  // hooked chain (a throw-slot item, "kampós lánc") is W-59's to make (items: [] until then)
  mini: Object.freeze({ id: 'drover-boss', gate: 'k2p', phase2: 0.5, reward: Object.freeze({ treasure: 150, smithIron: 2, lore: 1, gear: Object.freeze([]) }) }),
  attacks: Object.freeze({
    // #1 Maul blow: 26 / 8 / 32, 110, poise 50, 2.2 m. A + R = 40 → medium (the TERV's "közepes").
    strike: Object.freeze({
      S: 26, A: 8, R: 32, dmg: 110, poise: 50, staminaDmg: 40, reach: 2.2, track: 10, parry: true, cls: 'medium', tele: 'fast',
      type: 'blunt', heavy: true, step: 0.5, blade: 1.7, weight: 30, arc: arc({ kind: 'vertical', from: 70, to: -25 }),
    }),
    // #2 Double: 24 / 8 / 14 → 28 / 8 / 34, 95 / 120. The gap between the two (14 + 28 f) is a roll's room.
    double1: Object.freeze({
      S: 24, A: 8, R: 14, dmg: 95, poise: 50, staminaDmg: 40, reach: 2.3, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.7, weight: 25, next: 'double2', arc: arc({ kind: 'horizontal', deg: 140, plane: 0, from: 'right' }),
    }),
    double2: Object.freeze({
      S: 28, A: 8, R: 34, dmg: 120, poise: 50, staminaDmg: 40, reach: 2.3, track: 10, parry: true, cls: 'medium', tele: 'fast',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.7, weight: 0, follow: true, arc: arc({ kind: 'horizontal', deg: 140, plane: 0, from: 'left' }),
    }),
    // #3 Ground slam: 38 / 8 / 46, 160 + a 2 m ring 40, poise 100, NOT parryable (the light cue at f18). Hyper armour.
    slam: Object.freeze({
      S: 38, A: 8, R: 46, dmg: 160, poise: 100, staminaDmg: 80, reach: 2.4, track: 12, parry: false, signal: 18, cls: 'big', tele: 'average',
      type: 'blunt', heavy: true, step: 0.5, blade: 1.6, weight: 20, armor: Object.freeze({ from: 0, to: 37, poise: 40 }), react: 'knockdown',
      ring: Object.freeze({ r: 2, fwd: 1.8, dmg: 40, poise: 25 }), arc: arc({ kind: 'vertical', from: 85, to: -30 }),
    }),
    // #4 The whistle: two fingers to the lips — 2 drovers (a knife man and an archer) come from behind the carts. Once.
    whistle: Object.freeze({
      S: 30, A: 1, R: 29, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'average',
      type: 'blunt', noHit: true, weight: 0, once: true, adds: 2, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }),
    }),
    // Phase 2 "dühöng": the camp fire kicked apart — an ember field round the fire (6 m across) for 3 s, 20 / s. Once.
    kick: Object.freeze({
      S: 30, A: 4, R: 30, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'average',
      type: 'fire', noHit: true, weight: 0, once: true, phase: 2, trail: false,
      field: Object.freeze({ r: 3, frames: 180, perSec: 20 }), arc: arc({ kind: 'thrust', pitch: 0, len: 0.3 }),
    }),
    // #5 The hooked chain (phase 2): 30 / 10 / 40, 90 + a 2 m pull, poise 50, 5 m, 120°; ducked by crouching (`high`);
    // not parryable (the light cue at f10). Hyper armour on the wind-up. A + R = 50 → big.
    whip: Object.freeze({
      S: 30, A: 10, R: 40, dmg: 90, poise: 50, staminaDmg: 40, reach: 5, track: 12, parry: false, signal: 10, cls: 'big', tele: 'average',
      type: 'blunt', noHit: true, weight: 0, phase: 2, high: true, pull: 2, deg: 120, range: Object.freeze([2.4, 5]),
      armor: Object.freeze({ from: 0, to: 29, poise: 40 }), trail: false, arc: arc({ kind: 'horizontal', deg: 120, plane: 10, from: 'left' }),
    }),
  }),
  combos: Object.freeze([Object.freeze({ from: 'strike', to: 'double1', within: 3.0, p: 0.25 })]),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.8 }),
  death: Object.freeze({ despawn: 600 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_maul_guard', carry: 'br_maul_carry', shout: 'br_shout' }),
});
