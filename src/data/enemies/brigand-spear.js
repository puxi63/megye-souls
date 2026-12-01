// The shield-bearing brigand (W-13d; K-48 / K-52 "pajzsos"): a spear and a plank shield. Canon basis: [értelmezés] —
// Bill Ferny's southern cronies (FR I/9–11). The name "pajzsos gazember" is descriptive. Format: see brigand-knife.js;
// `shield` and `stanceGuard` as the shield barrow-dead's (barrowdead-shield.js): the front block of the hero's light
// blows, the guard break by heavy / charged blows, the braced stance against a charging hero.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'brigand-spear',
  hu: 'pajzsos gazember',
  lore: 'A banda legóvatosabb embere: fapajzs mögül döf a lándzsával, és messzebbről ér el, mint a kard. A könnyű ütéseket felfogja a pajzsa; nehéz vagy feltöltött csapással kell áttörni. Ha a pajzs megreped, a gazdája is meginog.',
  ai: 'brigand',
  family: 'brigand',
  role: 'shield',
  model: 'assets/characters/brigand-spear.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/brigand-spear.glb', off: 'assets/props/weapons/brigand-shield.glb' }),
  surface: 'flesh',
  footIK: true,
  hp: 300,
  stance: 45,
  poise: 25,
  height: 1.82,
  radius: 0.36,
  turnDeg: 200,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.05, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.2, combat: 1.5, charge: 3.5 }),
  xp: 26,
  attacks: Object.freeze({
    // #1 Thrust: 28 / 5 / 24, 50, 2.5 m — the spear drawn back level over the shield rim, then out.
    thrust: Object.freeze({
      S: 28, A: 5, R: 24, dmg: 50, poise: 25, staminaDmg: 20, reach: 2.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.4, blade: 1.3, weight: 35, arc: arc({ kind: 'thrust', pitch: -3, len: 0.5 }),
    }),
    // #2 Twin thrust: 28 / 5 / 14 → 24 / 5 / 30 (the second a little lower).
    twin1: Object.freeze({
      S: 28, A: 5, R: 14, dmg: 44, poise: 25, staminaDmg: 20, reach: 2.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.35, blade: 1.3, weight: 25, next: 'twin2', arc: arc({ kind: 'thrust', pitch: -2, len: 0.45 }),
    }),
    twin2: Object.freeze({
      S: 24, A: 5, R: 30, dmg: 48, poise: 25, staminaDmg: 20, reach: 2.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.35, blade: 1.3, weight: 0, follow: true, arc: arc({ kind: 'thrust', pitch: -8, len: 0.45 }),
    }),
    // #3 Overhand thrust: 40 / 6 / 40, 72, 2.7 m — the spear lifted over the shoulder, point down, then a downward
    // stab with the body behind it. A + R = 46 → medium.
    high: Object.freeze({
      S: 40, A: 6, R: 40, dmg: 72, poise: 50, staminaDmg: 40, reach: 2.7, track: 12, parry: true, cls: 'medium', tele: 'heavy',
      type: 'pierce', heavy: true, step: 0.6, blade: 1.3, weight: 15, arc: arc({ kind: 'thrust', pitch: -16, len: 0.55 }),
    }),
    // #4 Shield bash: 28 / 6 / 30, 25 + 70 stamina on a block, 1.3 m.
    bash: Object.freeze({
      S: 28, A: 6, R: 30, dmg: 25, poise: 50, staminaDmg: 70, reach: 1.3, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.45, blade: 0.5, radius: 0.24, weight: 15, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.45 }),
    }),
  }),
  // the front block (as TERV 6.1's shield): ±60°, light blows → 0 damage, stance × 0.5; heavy / charged blows eat the
  // shield's stance (30) — at 0 the guard breaks: 60 f open, riposte-able
  shield: Object.freeze({ halfDeg: 60, stance: 30, breakFrames: 60, damage: 0, stanceMult: 0.5, regenAfter: 180, breakFeel: Object.freeze(['heavy', 'charged']) }),
  stanceGuard: Object.freeze({ frames: Object.freeze([60, 120]), cooldown: 240, sidestep: 0.8 }),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.8 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_spear_guard', carry: 'br_spear_carry', stance: 'br_spear_stance', block: 'br_spear_block', guardBreak: 'br_spear_guardbreak', shout: 'br_shout' }),
});
