// Ú-23, the torch orc (W-51c; TERV-2b 4.2 #27, the Ú-23 sheet) [kánon: The Hobbit ch. 6 — the goblins light fires
// under the trees; here a torch-bearer of the road's bands, értelmezés]. The name "fáklyás ork" is descriptive. The
// small orc's figure with a burning torch in the left hand (the hero's torch prop; a src/fx/fire.js 'torch' fire on it —
// the band's light at night: the hero sees where they are from afar), the orc AI + the W-51c tactics
// (src/actors/orc/tactics.js): the torch blow sets the hero burning (src/actors/drover/fire.js burn), the PINE
// LIGHTING (#2: a pine within 8 m → src/world/burning-tree.js: 15 s, a 3 m fire circle 30 / s, a burning branch every
// 2 s on a marked 1 m circle), the burning branch thrown (#3, a src/actors/drover/fire.js throw: rolled through).
// Format: see orc-scout.js and drover-torch.js (`burn`, `torch.out`); beyond them:
//   attacks.ignite.ignite   { within, frames, r, perSec, branchEvery } — the burning tree's numbers
//   orcKit.torch            { igniteP, branchP, branchGap } (the think beat's choices)
// TERV → data: HP / stance / poise 200 / 25 / 15, xp 45. Deviation (D-21): #1's startup 20 → 24. #3 is thrown fire
// (not parryable: its glow at f6, 20 f before the throw).
const arc = (o) => Object.freeze(o);
const F = Object.freeze;

export default F({
  id: 'orc-torch',
  hu: 'fáklyás ork',
  lore: 'Fáklyát hordozó ork, a csapat tűzgyújtója. Égő fáklyájával üt, a közeli fenyőt lángra lobbantja, égő ágat hajít. Éjjel a fáklyája messziről elárulja, merre jár a csapat.',
  ai: 'orc',
  family: 'orc',
  role: 'medium',
  model: 'assets/characters/orc-small.glb',
  weapons: F({ off: 'assets/props/weapons/torch.glb', torch: true }),
  surface: 'flesh',
  footIK: true,
  sun: 'endure',
  sunWeak: F({ dmg: 0.8, poiseDmg: 0.75, recovery: 1.2, poise: 0.6, move: 0.85 }),
  hp: 200,
  stance: 25,
  poise: 15,
  height: 1.55,
  radius: 0.33,
  turnDeg: 320,
  res: F({ slash: 1.1, pierce: 1.05, blunt: 1.0, fire: 1.0, westernesse: 1.15 }),
  move: F({ walk: 1.6, combat: 2.6, charge: 5.0 }),
  xp: 45,
  attacks: F({
    // #1 Torch blow: 24 (TERV 20) / 6 / 26, 40 fire + a burning 30 (over 4 s), poise 25, 1.8 m. A + R = 32 → fast.
    torch: F({
      S: 24, A: 6, R: 26, dmg: 40, poise: 25, staminaDmg: 20, reach: 1.8, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'fire', step: 0.4, blade: 0.55, weight: 40, hand: 'off', burn: F({ total: 30, frames: 240 }), lit: true,
      arc: arc({ kind: 'horizontal', from: 'left', deg: 100 }),
    }),
    // #2 Pine lighting (a pine within 8 m): 40 f, then the tree burns 15 s — a 3 m fire circle 30 / s, a branch every 2 s.
    ignite: F({
      S: 40, A: 2, R: 30, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'heavy',
      type: 'fire', noHit: true, weight: 0, lit: true, trail: false,
      ignite: F({ within: 8, frames: 900, r: 3, perSec: 30, branchEvery: 120 }), arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
    // #3 Burning branch thrown: 26 / 4 / 30, 50 fire, 14 m; rolled through. A + R = 34 → fast.
    branch: F({
      S: 26, A: 4, R: 30, dmg: 50, poise: 25, staminaDmg: 20, reach: 0, track: 12, parry: false, signal: 6, cls: 'fast', tele: 'fast',
      type: 'fire', noHit: true, weight: 0, lit: true, range: F([4, 14]),
      projectile: F({ speed: 14, arc: 0.35, pool: F({ r: 1.0, frames: 90, perSec: 15 }) }), arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
  }),
  torch: F({ out: 90 }),
  orcKit: F({ torch: F({ igniteP: 0.6, branchP: 0.4, branchGap: 300 }) }),
  clipAlias: F({
    torch: F(['dr_torch_swing', 24, 6, 26]),
    ignite: F(['dr_torch_ignite', 30, 2, 30]),
    branch: F(['dr_torch_embers', 28, 4, 30]),
  }),
  clipSet: F(['or_small_guard', 'or_small_carry']),
  dodge: F({ chance: 0.2, frames: 22, dist: 2.0, iframes: F([3, 11]), cooldown: 140, within: 2.4, back: true }),
  bands: F({ think: 18, faceDeg: 30, circle: 4.6 }),
  death: F({ despawn: 360 }),
  clips: F({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_small_guard', carry: 'or_small_carry', dodgeL: 'or_hop_b', dodgeR: 'or_hop_b', dodgeB: 'or_hop_b', shout: 'or_shout' }),
});
