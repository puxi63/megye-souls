// Ú-4, the stone-troll — the wanderer of the Trollshaws' ridge road at night (W-51a; TERV-2 11.1, 7.7 VE-13).
// Canon basis: H 2 — trolls by a fire at night, coarse and slow-witted, turned to stone by the light of day, the
// dwarves stuffed into sacks; FR I/12 — the three stone trolls of the Trollshaws. A LIVING troll in 3018 is
// [értelmezés]; the name is descriptive ("kőtroll" [ellenőrizendő] — TERV-2 3.2 #8); no individual name.
// Figure: assets/characters/stone-troll.glb (tools/figbake/designs/stone-troll.mjs: the hero rig's 27 bone names at a
// troll's proportions, 4.2 m), clips tr_* (tools/animedit/gen/troll-clips.mjs), AI src/actors/ai/troll.js.
// TERV-2 11.1 → data: HP / stance / poise 3200 / 140 (10.8 s) / 120; V / Sz / Zú / T / Ny× 0.8 / 0.7 / 1.0 / 1.4 / 1.0;
// walk 1.6, charge 5.0 m/s (≤ 3 s), turn 90°/s (the hero gets behind it). Every blow is resolved by the AI at its active
// frames as an AREA (the troll's reach is wider than any blade sweep: src/actors/ai/troll.js `shape`), through the
// combat's projectileHit — the hero's roll i-frames, block and parry work as against any blade.
// Fields beyond the common enemy sheet (src/combat/schema.js):
//   attacks.<row>.shape   the struck area: { kind: 'cone', r, deg, y0, y1 } (round the troll, the hero's vertical extent
//                         must overlap y0…y1 — a `high` row is ducked by a crouching hero) | { kind: 'disc', fwd, r }
//                         (a circle `fwd` m ahead) | { kind: 'rock' } (the thrown stone's own flight)
//   attacks.slam.dustRing the dust ring round the fist's impact point for whoever the fist itself missed (40, 2.5 m)
//   attacks.grab.hold     the sack (H 2): the hero stuffed in for `frames` (20 / s), each button press −perPress f, a
//                         dagger stab from the inside −dagger f; then the sack is flung `throw` m (a knockdown)
//   attacks.tree.prop     needs a tree (the arena's `trees`) within `within` m: torn out (`shake` f of it in the S), 3 uses
//   attacks.kick.fire     only with a lit camp fire within `within` m: the embers kicked in a cone; `burn` on a hit (the
//                         drovers' burning: src/actors/drover/fire.js burn)
//   attacks.leap.shadow   the landing point's shadow grows on the ground for the last `frames` f before the landing
//   attacks.stomp.close   only for a hero within `within` m (under it)
//   weak      the KNEE PIT (TERV-2 11.1 "Gyenge pont"): hurtbox parts `parts` struck from behind (the attacker within
//             `backDeg`° of the troll's back) → damage × dmg, stance × stance (resolve.js `weakSpot` hook)
//   kneel     a stance break by a knee hit is a KNEE BREAK: the 1st buckles one knee (`buckle` f), the 2nd brings it down
//             on both knees for `fall` f — the head within reach (the `kneel` hurtbox), a riposte possible; a stance
//             break from the front only staggers it (`stagger` f, no riposte) [értelmezés]
//   sun       dawn in the open: `frames` f lit → it turns to STONE (the statue stays; reward × `reward`); it heads for a
//             `refuge` (cave / cellar: the arena's shade) within `refugeWithin` m instead, if it has one
//   torch     a lit torch within `within` m: it closes in `approachMul` as often (TERV-2 11.1 "Tűz")
//   sizeK     the shared gait clips' stride scale (the locomotion is played at speed / sizeK)
const arc = (o) => Object.freeze(o);
const F = (o) => Object.freeze(o);

export const TROLL_HURTBOX = Object.freeze([
  // root space (the feet point, facing −Z: +Z is BEHIND): the two knee pits FIRST (a blade touching a knee pit and the
  // leg in the same sub-step reports the knee pit), then the legs, the trunk, the head, the long arms
  F({ part: 'knee_l', a: F([0.5, 1.25, 0.34]), b: F([0.5, 1.25, 0.34]), r: 0.25 }),
  F({ part: 'knee_r', a: F([-0.5, 1.25, 0.34]), b: F([-0.5, 1.25, 0.34]), r: 0.25 }),
  F({ part: 'legs', a: F([0.5, 0.35, 0.0]), b: F([0.45, 1.9, 0.0]), r: 0.4 }),
  F({ part: 'legs', a: F([-0.5, 0.35, 0.0]), b: F([-0.45, 1.9, 0.0]), r: 0.4 }),
  F({ part: 'torso', a: F([0, 2.05, 0.05]), b: F([0, 3.2, -0.3]), r: 0.85 }),
  F({ part: 'head', a: F([0, 3.75, -0.75]), b: F([0, 3.75, -0.75]), r: 0.34 }),
  F({ part: 'arm_l', a: F([1.2, 3.15, -0.2]), b: F([1.35, 1.0, -0.5]), r: 0.3 }),
  F({ part: 'arm_r', a: F([-1.2, 3.15, -0.2]), b: F([-1.35, 1.0, -0.5]), r: 0.3 }),
]);
/** On both knees (the 2nd knee break): the head down in front at a ranger's reach. */
export const TROLL_KNEEL_HURTBOX = Object.freeze([
  F({ part: 'legs', a: F([0.55, 0.3, 0.6]), b: F([0.55, 0.6, -0.4]), r: 0.4 }),
  F({ part: 'legs', a: F([-0.55, 0.3, 0.6]), b: F([-0.55, 0.6, -0.4]), r: 0.4 }),
  F({ part: 'torso', a: F([0, 1.0, 0.2]), b: F([0, 2.2, -0.45]), r: 0.85 }),
  F({ part: 'head', a: F([0, 1.75, -1.15]), b: F([0, 1.75, -1.15]), r: 0.36 }),
  F({ part: 'arm_l', a: F([1.2, 2.1, -0.3]), b: F([1.0, 0.2, -1.2]), r: 0.3 }),
  F({ part: 'arm_r', a: F([-1.2, 2.1, -0.3]), b: F([-1.0, 0.2, -1.2]), r: 0.3 }),
]);

export default Object.freeze({
  id: 'troll',
  hu: 'kőtroll',
  lore: 'Éjjel járó, kőbőrű óriás a Troll-vadon dombjai közül: lassú észjárású, de egy ütése ledönt. Fogja, amit elér, és zsákba gyömöszöli. A térdhajlata a gyenge pontja, a hajnal napfénye pedig kővé dermeszti.',
  ai: 'troll',
  family: 'troll',
  role: 'heavy',
  model: 'assets/characters/stone-troll.glb',
  surface: 'flesh',
  footIK: false, //       (the shared foot IK is tuned for human legs; the troll's big flat feet stay on the clip)
  hp: 3200,
  stance: 140, //         10.8 s to regenerate (TERV "140 (10,8 s)")
  poise: 120,
  height: 4.2,
  radius: 0.95,
  turnDeg: 90,
  scale: 2.154, //        the figure is baked at 1.95 m (designs/stone-troll.mjs BAKE_HEIGHT) → 4.2 m
  sizeK: 2.154, //        the shared gaits' stride grows with the scale: the locomotion runs at speed / sizeK
  deathFall: false, //    (the physical fall of hitlife.js is tuned for human bodies: the troll plays tr_death)
  hurtbox: TROLL_HURTBOX,
  kneelHurtbox: TROLL_KNEEL_HURTBOX,
  noAmbush: true, //      TERV-2 1.3: no ambush stab on a troll
  res: Object.freeze({ slash: 0.8, pierce: 0.7, blunt: 1.0, fire: 1.4, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.6, combat: 1.8, charge: 5.0, chargeFrames: 180 }),
  xp: 600, //             the first kill; TERV "600 (első) / 200" — xpAgain for the later ones (W-59 / the campaign)
  xpAgain: 200,
  reward: Object.freeze({ treasure: 100, smithworkP: 0.2 }), // TERV "kincs 100, 20 % ősi kovácsmunka" (W-59's items)
  tokenKind: 'melee',
  attacks: Object.freeze({
    // #1 Fist slam: 34 / 8 / 50, 180 + the dust ring 40 (2.5 m), poise 100, 3 m — the arms over its head, a growl.
    // NOT parryable (the light cue at f14). A + R = 58 → big.
    slam: F({
      S: 34, A: 8, R: 50, dmg: 180, poise: 100, staminaDmg: 80, reach: 3.0, track: 12, parry: false, signal: 14, cls: 'big', tele: 'average',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.2, weight: 30, react: 'knockdown', trail: false,
      shape: F({ kind: 'disc', fwd: 2.2, r: 1.1 }), dustRing: F({ r: 2.5, fwd: 2.2, dmg: 40, poise: 50 }),
      arc: arc({ kind: 'vertical', from: 75, to: -50 }), pivotY: 2.6,
    }),
    // #2 Sweeping slap: 28 / 12 / 40, 140, poise 100 (thrown on the back), 4 m, 150° — `high`: a crouching hero ducks
    // under it [értelmezés]; parryable (a small shield's guard breaks: 160 stamina). A + R = 52 → big.
    slap: F({
      S: 28, A: 12, R: 40, dmg: 140, poise: 100, staminaDmg: 160, reach: 4.0, track: 10, parry: true, cls: 'big', tele: 'fast',
      type: 'blunt', heavy: true, high: true, step: 0.3, blade: 1.4, weight: 30, react: 'knockdown', trail: false,
      shape: F({ kind: 'cone', r: 4.0, deg: 150, y0: 1.05, y1: 2.3 }),
      arc: arc({ kind: 'horizontal', deg: 150, plane: 0, from: 'right' }), pivotY: 1.6,
    }),
    // #3 Grab → the sack (kánon-kép H 2): 40 / 10 / 60, 60 + the hold 180 f (20 / s; each press −8 f, a dagger stab from
    // inside −40 f), 2.5 m, NOT parryable, not blockable (the light at f20: it leans in with open arms, sniffing).
    // At most 25 % of the picks (weight). A + R = 70 → big.
    grab: F({
      S: 40, A: 10, R: 60, dmg: 60, poise: 0, staminaDmg: 0, reach: 2.5, track: 12, parry: false, signal: 20, cls: 'big', tele: 'grab',
      type: 'blunt', unblockable: true, step: 0.6, blade: 0.8, weight: 14, trail: false,
      shape: F({ kind: 'cone', r: 2.5, deg: 70, y0: 0.0, y1: 2.4 }),
      hold: F({ frames: 180, perSec: 20, perPress: 8, dagger: 40, throw: 3.0, recover: 40 }),
      arc: arc({ kind: 'thrust', pitch: -20, len: 1.0 }),
    }),
    // #4 Tree-trunk sweep (a tree within 6 m: torn out — 30 f of shaking inside the startup —, 3 uses): 45 / 14 / 60,
    // 200, poise 100, 8 m, 120°; NOT parryable (the light at f25). A + R = 74 → big.
    tree: F({
      S: 45, A: 14, R: 60, dmg: 200, poise: 100, staminaDmg: 100, reach: 8.0, track: 12, parry: false, signal: 25, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 0.3, blade: 5.0, weight: 22, react: 'knockdown', trail: false,
      shape: F({ kind: 'cone', r: 8.0, deg: 120, y0: 0.0, y1: 2.2 }), prop: F({ within: 6, uses: 3, shake: 30 }),
      arc: arc({ kind: 'horizontal', deg: 120, plane: 6, from: 'right' }), pivotY: 1.5,
    }),
    // #5 Ember kick (only with a camp fire within 4 m): 24 / 10 / 30, 60 + burning 40 (an ember field), poise 50, a 6 m
    // cone. Embers: NOT parryable (the light at f4). A + R = 40 → medium.
    kick: F({
      S: 24, A: 10, R: 30, dmg: 60, poise: 50, staminaDmg: 40, reach: 6.0, track: 10, parry: false, signal: 4, cls: 'medium', tele: 'fast',
      type: 'fire', step: 0.2, blade: 1.0, weight: 30, trail: false,
      shape: F({ kind: 'cone', r: 6.0, deg: 50, y0: 0.0, y1: 2.0 }), fire: F({ within: 4 }), burn: F({ total: 40, frames: 120 }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 1.0 }),
    }),
    // #6 Body slam: 50 / 12 / 90, 240, poise 100, 4 m — it leaps; its shadow grows on the ground for 50 f (the 3/4 view's
    // telegraph). NOT parryable (the light at f30). A + R = 102 → big (the long punish window).
    leap: F({
      S: 50, A: 12, R: 90, dmg: 240, poise: 100, staminaDmg: 100, reach: 4.0, range: 6.5, minRange: 2.5, track: 12, parry: false, signal: 30, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 3.2, blade: 1.0, weight: 12, react: 'knockdown', trail: false,
      shape: F({ kind: 'disc', fwd: 0.9, r: 2.2 }), shadow: F({ frames: 50, r: 2.2 }),
      arc: arc({ kind: 'vertical', from: 30, to: -60 }),
    }),
    // #7 Stone throw (8–25 m): 38 / 6 / 40, 110 + a dust ring (1.5 m, 40), poise 100 — it lifts a stone for 30 f. Not
    // parryable (the light at f18). A + R = 46 → medium.
    throw: F({
      S: 38, A: 6, R: 40, dmg: 110, poise: 100, staminaDmg: 80, reach: 25, range: 25, minRange: 8, track: 12, parry: false, signal: 18, cls: 'medium', tele: 'average',
      type: 'blunt', step: 0, blade: 0.5, weight: 25, trail: false,
      shape: F({ kind: 'rock' }), rock: F({ speed: 16, gravity: 9.8, radius: 0.45, ring: 1.5, ringDmg: 40, lead: 0.6 }),
      arc: arc({ kind: 'thrust', pitch: 20, len: 0.5 }),
    }),
    // #8 Stomp (a hero under it, < 1.5 m from its feet): 30 / 6 / 40, 150, poise 100. NOT parryable (the light at f10).
    // A + R = 46 → medium.
    stomp: F({
      S: 30, A: 6, R: 40, dmg: 150, poise: 100, staminaDmg: 80, reach: 2.4, track: 10, parry: false, signal: 10, cls: 'medium', tele: 'average',
      type: 'blunt', heavy: true, step: 0.2, blade: 0.6, weight: 0, react: 'knockdown', trail: false,
      shape: F({ kind: 'disc', fwd: 0.6, r: 1.5 }), close: F({ within: 1.6, frames: 20 }),
      arc: arc({ kind: 'vertical', from: -40, to: -80 }),
    }),
  }),
  // TERV-2 11.1 "Kombók: 2 → 1, 7 → (roham) → 3"
  combos: Object.freeze([F({ from: 'slap', to: 'slam', within: 3.6, p: 0.45 })]),
  rush: F({ after: 'throw', within: 3.0, p: 0.5 }), // 7 → the charge → 3 (the grab at the end of it)
  grabShare: 0.25, //     the grab at most this share of the picks
  weak: F({ parts: Object.freeze(['knee_l', 'knee_r']), backDeg: 75, dmg: 1.5, stance: 1.5 }),
  kneel: F({ buckle: 120, fall: 240, breaks: 2, stagger: 90, resetAfter: 1800 }),
  sun: F({ mode: 'petrify', frames: 180, refugeWithin: 40, decay: 1, reward: 1.5 }),
  torch: F({ within: 4, approachMul: 0.7 }),
  bands: Object.freeze({ think: 20, faceDeg: 25, circle: 5.0 }),
  death: Object.freeze({ despawn: 900 }),
  clips: Object.freeze({
    flinch: 'tr_flinch', flinchBack: 'tr_flinch', flinchLeft: 'tr_flinch', flinchRight: 'tr_flinch', broken: 'tr_kneel', riposted: 'tr_riposted', backstabbed: 'tr_riposted',
    guard: 'tr_guard', carry: 'tr_carry', shout: 'tr_roar', death: 'tr_death', buckle: 'tr_buckle', stagger: 'tr_stagger', hold: 'tr_sack_hold', fling: 'tr_sack_throw', petrify: 'tr_petrify', uproot: 'tr_uproot',
  }),
});
