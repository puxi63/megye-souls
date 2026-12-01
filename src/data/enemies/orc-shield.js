// Ú-17, the shield orc (W-51c; TERV-2b 4.2 #26, the Ú-17 sheet) [értelmezés: orcs with shields — the picture of the
// fight at Amon Hen, FR II/10]. The name "pajzsos ork" is descriptive. The big orc's figure (assets/characters/
// orc-big.glb) with a black scimitar and the tarred shield, the orc AI (src/actors/ai/orc.js) + the W-51c tactics
// (src/actors/orc/tactics.js): the SHIELD WALL with a second shield orc of its band, the front block by chance, the
// cover of its band's archer. Format: see orc-scout.js; beyond it:
//   shield.chance     the share of the hero's blows from the front it raises the shield against (70 %)
//   orcKit.wall       the SHIELD-WALL CHARGE (#3): { partner (m: the other shield orc within), slot (m apart, side by
//                     side), slack, form (frames to stand side by side, else given up), cooldown } — both start `wall`
//                     on the same frame, shoulder to shoulder; a roll to the SIDE gets out of it
//   orcKit.cover      { dist } — token-less, it stands `dist` m from the hero on the line to its band's archer
// TERV → data: HP / stance / poise 380 / 50 / 40; shield stance 40 (one charged heavy breaks it, TERV-2 1.3); fire
// × 1.2; xp 50. Deviations (D-21): #1's startup 22 → 24, #2's 18 → 24 (the "fast" telegraph minimum). The wall is not
// parryable: its glow signal at f10 (D-20: 20 f before the active).
const arc = (o) => Object.freeze(o);
const F = Object.freeze;

export default F({
  id: 'orc-shield',
  hu: 'pajzsos ork',
  lore: 'Vasalt fekete pajzs mögött harcoló ork, görbe kardja rövid és gyors. Elölről a legtöbb ütést felfogja, és a csapat íjászát takarja. Ha ketten vannak, vállvetve rohannak neked: oldalra gurulj előlük.',
  ai: 'orc',
  family: 'orc',
  role: 'shield',
  model: 'assets/characters/orc-big.glb',
  weapons: F({ main: 'assets/props/weapons/orc-scimitar.glb', off: 'assets/props/weapons/orc-shield.glb' }),
  surface: 'flesh',
  footIK: true,
  sun: 'endure',
  sunWeak: F({ dmg: 0.8, poiseDmg: 0.75, recovery: 1.2, poise: 0.6, move: 0.85 }),
  hp: 380,
  stance: 50,
  poise: 40,
  height: 1.86,
  radius: 0.42,
  turnDeg: 200,
  res: F({ slash: 0.95, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.15 }),
  move: F({ walk: 1.2, combat: 1.6, charge: 3.8 }),
  xp: 50,
  attacks: F({
    // #1 Scimitar: 24 (TERV 22) / 6 / 26, 70, poise 25, 1.9 m. A + R = 32 → fast.
    slash: F({
      S: 24, A: 6, R: 26, dmg: 70, poise: 25, staminaDmg: 20, reach: 1.9, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.5, blade: 0.6, weight: 40, arc: arc({ kind: 'diagonal', deg: 110, plane: 25, from: 'right' }),
    }),
    // #2 Shield bash: 24 (TERV 18) / 4 / 24, 20 + a 1.5 m shove, poise 50. A + R = 28 → fast.
    bash: F({
      S: 24, A: 4, R: 24, dmg: 20, poise: 50, staminaDmg: 60, reach: 1.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.45, blade: 0.5, radius: 0.26, weight: 25, trail: false, knock: 'charged', arc: arc({ kind: 'thrust', pitch: 0, len: 0.45 }),
    }),
    // #3 Shield-wall charge (two shield orcs at once, shoulder to shoulder): 30 / 20 / 36, 90, poise 100, 6 m, NOT
    // parryable (the glow at f10), knocks down. A + R = 56 → big: roll aside, punish the backs. Only by a pair.
    wall: F({
      S: 30, A: 20, R: 36, dmg: 90, poise: 100, staminaDmg: 80, reach: 1.5, range: 6.5, minRange: 3.0, track: 12, parry: false, signal: 10, cls: 'big', tele: 'average',
      type: 'blunt', step: 5.0, blade: 0.5, radius: 0.32, weight: 0, trail: false, react: 'knockdown', armor: F({ from: 10, to: 49, poise: 40 }),
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.6 }),
    }),
  }),
  shield: F({ halfDeg: 70, stance: 40, breakFrames: 60, damage: 0, stanceMult: 0.5, regenAfter: 200, breakFeel: F(['heavy', 'charged']), chance: 0.7 }),
  orcKit: F({ wall: F({ partner: 4.5, slot: 1.15, slack: 0.45, form: 90, cooldown: 600 }), cover: F({ dist: 2.6, archerMin: 5 }) }),
  clipAlias: F({
    slash: F(['or_big_hack', 30, 6, 34]),
    bash: F(['or_big_bash', 28, 6, 30]),
    wall: F(['or_big_rush', 40, 8, 46]),
  }),
  clipSet: F(['or_big_guard', 'or_big_carry', 'bd_shield_block', 'bd_shield_guardbreak']),
  bands: F({ think: 18, faceDeg: 30, circle: 3.6 }),
  death: F({ despawn: 360 }),
  clips: F({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_big_guard', carry: 'or_big_carry', shout: 'or_shout' }),
});
