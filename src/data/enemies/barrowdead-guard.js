// The barrow guard (TERV 6.3; W-13b): the one-off elite of the slice — the two guards at the great mound's entrance
// (E-34, E-35). The name is descriptive [interpretation] (not "herceg-őr": our mound is not the last prince of
// Cardolan's, D-10). A barrow-dead of the shield type's rig in better gear: a mail shirt (#5a5e5f), the rags of a dark
// green cloak (#2d3a2e), a gilded helmet circlet, a medium shield with a bronze boss.
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Moves (TERV 6.3): 6.1 #1–#5 (the same rows; it plays the shield barrow-dead's clips: `clip`), and
//   #9  three-hit chain 30/6/16 → 24/6/16 → 30/8/40 (the shield swung aside before the third)
//   #10 shield rush 40 / 14 / 45, NOT parryable (the light signal)
//   #11 counter: in its braced shield stance (#8) a heavy blow from the front is turned aside with 25 % — 8 f, the
//       shield tips forward; the hero is open for 60 f (and it cuts at once: #1).
// Extra fields: see barrowdead-shield.js / barrowdead-2h.js; `next` = the chain's follow-up row (started on the very
// step the previous one ends); `clip` = the clip of a row authored for another type; `elite` = the one-off marker.
import SH from './barrowdead-shield.js';

const arc = (o) => Object.freeze(o);
/** A 6.1 row as the guard's: the same numbers and arc, the shield barrow-dead's clip, the guard's own AI weight. */
const from61 = (name, weight, extra = {}) => Object.freeze({ ...SH.attacks[name], clip: `bd_shield_${name === 'chain1' ? 'chain_1' : name === 'chain2' ? 'chain_2' : name}`, weight, ...extra });

export default Object.freeze({
  id: 'barrowdead-guard',
  hu: 'halom-őr sírhalott',
  ai: 'barrowdead',
  family: 'barrowdead',
  model: 'assets/characters/barrowdead-guard.glb',
  surface: 'undead',
  footIK: true,
  // TERV 6.3 "egyszeri elit": placed by hand (E-34, E-35), never respawns at a rest; the HUD / spawner reads it
  elite: Object.freeze({ once: true, rank: 'elite', places: Object.freeze(['E-34', 'E-35']) }),
  hp: 700,
  stance: 70, //         regen after 70 / 13 = 5.4 s
  poise: 80, //          kard 4 / tőr 7 / buzogány 4 / nagykard 2 light blows to a flinch (TERV 4.6)
  height: 1.9,
  radius: 0.36,
  turnDeg: 180,
  res: Object.freeze({ slash: 0.85, pierce: 0.8, blunt: 1.1, fire: 1.2, westernesse: 1.2 }), // the mail shirt
  move: Object.freeze({ walk: 1.2, combat: 1.6, charge: 3.6 }),
  xp: 90,
  attacks: Object.freeze({
    // 6.1 #1–#5 (the shield barrow-dead's rows and clips)
    slash: from61('slash', 20),
    chain1: from61('chain1', 15, { next: 'chain2' }),
    chain2: from61('chain2', 0),
    overhead: from61('overhead', 12),
    bash: from61('bash', 15),
    drag: from61('drag', 10),
    // #9 Three-hit chain: 30/6/16 → 24/6/16 → 30/8/40, 60 / 60 / 100, poise 25 / 25 / 50, 2.2 m, −10, all parryable.
    // A + R: 22 fast · 22 fast · 48 big. Before the third the shield is swung aside (an overhead cut).
    trio1: Object.freeze({
      S: 30, A: 6, R: 16, dmg: 60, poise: 25, staminaDmg: 20, reach: 2.2, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.5, blade: 0.9, weight: 20, next: 'trio2', arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'right' }),
    }),
    trio2: Object.freeze({
      S: 24, A: 6, R: 16, dmg: 60, poise: 25, staminaDmg: 20, reach: 2.2, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.4, blade: 0.9, weight: 0, next: 'trio3', arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'left' }),
    }),
    trio3: Object.freeze({
      S: 30, A: 8, R: 40, dmg: 100, poise: 50, staminaDmg: 40, reach: 2.2, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'slash', heavy: true, step: 0.6, blade: 0.9, weight: 0, arc: arc({ kind: 'vertical', from: 80, to: -30 }),
    }),
    // #10 Shield rush: 40 / 14 / 45, 90 + 50 stamina, poise 100, 4 m, −12, NOT parryable — the light signal from f20
    // (D-20: 20 f before the active; the eye sockets flare, a cold light on the shield hand). Crouched behind the shield,
    // the cloak rags flying back; the forward step (2.0 m × the magnet, ≤ 2.6 m) + the shield's 1.4 m. A + R = 59 → big.
    rush: Object.freeze({
      S: 40, A: 14, R: 45, dmg: 90, poise: 100, staminaDmg: 130, reach: 1.4, range: 4.0, minRange: 2.6, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 20,
      type: 'blunt', step: 2.0, blade: 0.5, radius: 0.3, weight: 12, trail: false,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.4 }),
    }),
  }),
  // the medium shield blocks like the round one of 6.1 (TERV 6.3 "közepes pajzs"; the numbers of 6.1)
  shield: SH.shield,
  // #8 the braced stance: when the hero charges (6.1) and — the guard's own [interpretation], so that #11 can happen —
  // now and then while it waits without a token within `idle.within` m (`idle.chance` per second)
  stanceGuard: Object.freeze({ frames: Object.freeze([60, 120]), cooldown: 240, sidestep: 0.8, idle: Object.freeze({ within: Object.freeze([1.8, 4.5]), chance: 0.35 }) }),
  // #11 counter (TERV 6.3): 8 f, the shield tips forward on the hero's heavy blow (decided 8 f before its contact);
  // the hero is open for `open` f; then #1 at once (its hit lands inside the opening)
  counter: Object.freeze({ frames: 8, chance: 0.25, open: 60, then: 'slash', react: 'countered' }),
  combos: Object.freeze({ bashAfterBlockedChain: true, bashAfterDragWithin: 1.9 }),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.5 }),
  sunlight: Object.freeze({ frames: 240 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/barrowdead/barrowdead.json', extra: 'assets/audio/sfx/barrowdead/barrowdead-2h.json', ringEvery: 4 }),
  eyes: Object.freeze({ color: 0xcfe8ff, base: 0.5, glow: 4.5 }),
  // the gilded helmet circlet: broader and heavier than the shield type's gold circlet
  circlet: Object.freeze({ color: 0xd4af37, roll: 72, R: 1.1, r: 1.9, metal: 1, rough: 0.3, tall: 2.4 }),
  death: Object.freeze({ collapse: 72, despawn: 360 }),
  material: Object.freeze({ side: 'front' }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', death: 'bd_common_death', idle: null, guard: 'bd_shield_guard', carry: 'bd_shield_carry' }),
});
