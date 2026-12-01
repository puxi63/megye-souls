// Ú-16, the orc scout with the horn (W-51c; TERV-2b 4.2 #25, the Ú-16 sheet; TERV-2 7.7 "ork-felderítők a Ködhegység
// felől"). Canon basis: orc scouts out of the Misty Mountains near the Last Bridge [értelmezés, TERV-2 7.7]; orc horns
// (FR II/5, II/10). The name "ork-felderítő" is descriptive. The small orc's figure (assets/characters/orc-small.glb)
// with two knives, the W-13e day weakness (`sun: 'endure'` + `sunWeak`), the orc AI (src/actors/ai/orc.js) and the
// W-51c tactics (src/actors/orc/tactics.js: the horn). Format: see orc-small.js; beyond it:
//   clipAlias      { row: [source clip, its S, A, R] } — an authored clip of another type retimed piecewise onto this
//                  row's S / A / R at load (no new files; tactics.js retimeClip)
//   clipSet        extra clip files this type loads (overlays, sources)
//   orcKit.horn    the HORN (#3): { r, after, p, minDist } — at its S every orc band within `r` m is alerted, and
//                  `after` frames later the area is asked for one more band from the nearest camp (ctx.orcHorn); a
//                  flinch during the 40 f startup (a thrown knife, a pin shot, any blow) stops it — no horn
// TERV → data: HP / stance / poise 150 / 18 / 10, walk 1.8, run 6.0 m/s, xp 30. Deviations (D-21, data-lint): #1's two
// startups 16 → 24 (the "fast" telegraph minimum) — the double cut is still quick (A + R 14 / 28).
const arc = (o) => Object.freeze(o);
const F = Object.freeze;

export default F({
  id: 'orc-scout',
  hu: 'ork-felderítő',
  lore: 'Fürge ork a portyázók előtt, két görbe késsel és kürttel a nyakában. Ha meglát, előbb a kürtjét fújja meg, és arra a többi ork is felriad. Ha a fújás előtt megsebzed, a kürtszó elmarad.',
  ai: 'orc',
  family: 'orc',
  role: 'light',
  model: 'assets/characters/orc-small.glb',
  weapons: F({ main: 'assets/props/weapons/hunting-knife.glb', off: 'assets/props/weapons/hunting-knife.glb' }),
  surface: 'flesh',
  footIK: true,
  sun: 'endure',
  sunWeak: F({ dmg: 0.8, poiseDmg: 0.75, recovery: 1.2, poise: 0.6, move: 0.85 }),
  hp: 150,
  stance: 18,
  poise: 10,
  height: 1.5,
  radius: 0.32,
  turnDeg: 360,
  res: F({ slash: 1.1, pierce: 1.05, blunt: 1.0, fire: 1.3, westernesse: 1.15 }),
  move: F({ walk: 1.8, combat: 2.9, charge: 6.0 }),
  xp: 30,
  attacks: F({
    // #1 Double knife cut: 24 (TERV 16) / 4 / 10 → 24 (TERV 16) / 4 / 24, 35 / 40, poise 25, 1.4 m.
    twin1: F({
      S: 24, A: 4, R: 10, dmg: 35, poise: 25, staminaDmg: 20, reach: 1.4, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.5, blade: 0.4, weight: 40, next: 'twin2', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'right' }),
    }),
    twin2: F({
      S: 24, A: 4, R: 24, dmg: 40, poise: 25, staminaDmg: 20, reach: 1.4, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.4, weight: 0, follow: true, arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'left' }),
    }),
    // #2 Leaping stab: 26 / 6 / 30, 70, poise 50, from up to 4 m. A + R = 36 → fast.
    stab: F({
      S: 26, A: 6, R: 30, dmg: 70, poise: 50, staminaDmg: 40, reach: 1.4, range: 4, minRange: 2.2, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 2.4, blade: 0.4, weight: 25, arc: arc({ kind: 'thrust', pitch: -8, len: 0.5 }),
    }),
    // #3 The horn: 40 f (the horn raised, two long blasts) — no blade. A + R = 31.
    horn: F({
      S: 40, A: 1, R: 30, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'heavy',
      type: 'blunt', noHit: true, weight: 0, once: true, trail: false, arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
  }),
  orcKit: F({ horn: F({ r: 40, after: 1800, p: 0.6, minDist: 4 }) }),
  clipAlias: F({
    twin1: F(['or_small_frenzy_1', 26, 4, 12]),
    twin2: F(['or_small_frenzy_2', 24, 4, 12]),
    stab: F(['or_small_leap', 36, 6, 44]),
    horn: F(['mb_whistle', 30, 1, 29]),
  }),
  clipSet: F(['or_small_guard', 'or_small_carry']),
  dodge: F({ chance: 0.3, frames: 22, dist: 2.0, iframes: F([3, 11]), cooldown: 100, within: 2.4, back: true }),
  flank: true,
  bands: F({ think: 16, faceDeg: 30, circle: 3.4 }),
  death: F({ despawn: 360 }),
  clips: F({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_small_guard', carry: 'or_small_carry', dodgeL: 'or_hop_b', dodgeR: 'or_hop_b', dodgeB: 'or_hop_b', shout: 'or_shout' }),
});
