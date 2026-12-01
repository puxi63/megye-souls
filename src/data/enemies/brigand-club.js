// The medium brigand, a cudgel man (W-13d; K-48 "bunkós", K-52). Canon basis: [értelmezés] — Bill Ferny's southern
// cronies (FR I/9–11). The name "bunkós gazember" is descriptive. Format and extra fields: see brigand-knife.js;
// + attacks.<row>.delay [min, max] (held at its peak), attacks.shove.close (the hero stayed close), combos.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'brigand-club',
  hu: 'bunkós gazember',
  lore: 'Zömök délvidéki gazfickó, aki az útonállást a kocsmai verekedésben tanulta. Nehéz bunkóval üt, kétszer egymás után, és ha túl közel mersz menni, ellök magától. Lassabb a késesnél, de egy ütése többet ér.',
  ai: 'brigand',
  family: 'brigand',
  role: 'medium',
  model: 'assets/characters/brigand-club.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/brigand-club.glb' }),
  surface: 'flesh',
  footIK: true,
  hp: 260,
  stance: 35,
  poise: 30, //           sword 2 / dagger 3 / mace 1 light blows to a flinch
  height: 1.8,
  radius: 0.36,
  turnDeg: 220,
  res: Object.freeze({ slash: 1.05, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.25, combat: 1.7, charge: 3.8 }),
  xp: 22,
  attacks: Object.freeze({
    // #1 Swing: 32 / 6 / 26, 60, 1.9 m — the cudgel raised over the right shoulder, a diagonal blow.
    swing: Object.freeze({
      S: 32, A: 6, R: 26, dmg: 60, poise: 50, staminaDmg: 40, reach: 1.9, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'blunt', step: 0.5, blade: 0.6, weight: 35, arc: arc({ kind: 'diagonal', deg: 110, plane: 40, from: 'right' }),
    }),
    // #2 Backhand: only after #1 (combo, 55 %): 26 / 6 / 30, 52.
    backhand: Object.freeze({
      S: 26, A: 6, R: 30, dmg: 52, poise: 25, staminaDmg: 20, reach: 1.9, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.4, blade: 0.6, weight: 0, follow: true, arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'left' }),
    }),
    // #3 Overhead: 44 (+0–18 held) / 8 / 40, 92 — both hands on the cudgel above the head. A + R = 48 → big.
    overhead: Object.freeze({
      S: 44, A: 8, R: 40, dmg: 92, poise: 50, staminaDmg: 40, reach: 2.0, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 0.6, blade: 0.6, weight: 20, delay: Object.freeze([0, 18]), arc: arc({ kind: 'vertical', from: 80, to: -30 }),
    }),
    // #4 Shove: a front kick that pushes the hero away (18 + 60 stamina on a block): only when the hero stays within
    // 1.3 m for 1.5 s (weight 0: its own condition). A + R = 35 → fast.
    shove: Object.freeze({
      S: 26, A: 5, R: 30, dmg: 18, poise: 50, staminaDmg: 60, reach: 1.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.3, blade: 0.5, radius: 0.12, pivotY: 0.95, weight: 0, trail: false, knock: 'charged', close: Object.freeze({ within: 1.3, frames: 90 }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.5 }),
    }),
  }),
  combos: Object.freeze([Object.freeze({ from: 'swing', to: 'backhand', within: 2.4, p: 0.55 })]),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.5 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_club_guard', carry: 'br_club_carry', shout: 'br_shout' }),
});
