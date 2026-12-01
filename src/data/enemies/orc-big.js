// The big orc (W-13e; K-48 ork-portyázók: "nagy ork — pajzs + bárd"). Canon basis: the larger orcs of the Misty
// Mountains' bands [értelmezés: a raiding band in Eriador]; great orcs with shields and heavy blades [ellenőrizendő:
// FR II/5]. It hates the Sun and goes only at night or in the mist (the user, 2026-11-19: the big ones stay night /
// mist only); in daylight it breaks off and slinks back to the lair (src/actors/ai/orc.js `sun: 'flee'`).
// The name "nagy ork" is descriptive. Format: see orc-small.js; `shield` / `stanceGuard` as brigand-spear.js.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'orc-big',
  hu: 'nagy ork',
  lore: 'A portyázók erősebb fajtája: széles vállú, görbe hátú ork vasalt fapajzzsal és nehéz bárddal. A bárdot sokáig a feje fölött tartja, mielőtt lecsap, a pajzsával pedig nekiront és ledönt. Hajnalban a napfény elől visszahúzódik a búvóhelyére.',
  ai: 'orc',
  family: 'orc',
  role: 'shield',
  model: 'assets/characters/orc-big.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/orc-cleaver.glb', off: 'assets/props/weapons/orc-shield.glb' }),
  surface: 'flesh',
  footIK: true,
  sun: 'flee',
  hp: 420,
  stance: 55,
  poise: 50,
  height: 1.9,
  radius: 0.42,
  turnDeg: 180,
  res: Object.freeze({ slash: 0.95, pierce: 1.0, blunt: 1.0, fire: 1.25, westernesse: 1.15 }),
  move: Object.freeze({ walk: 1.2, combat: 1.55, charge: 3.9 }),
  xp: 40,
  attacks: Object.freeze({
    // #1 Hack: 30 / 6 / 34, 54, 2.0 m — the cleaver drawn back past the shoulder, a flat chop at the ribs.
    hack: Object.freeze({
      S: 30, A: 6, R: 34, dmg: 54, poise: 50, staminaDmg: 40, reach: 2.0, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'slash', step: 0.5, blade: 0.6, weight: 30, arc: arc({ kind: 'diagonal', deg: 110, plane: 25, from: 'right' }),
    }),
    // #2 Overhead chop: 42 (+0–22 HELD high — it waits for the hero to roll) / 7 / 44, 86; hyper armour on the wind-up.
    chop: Object.freeze({
      S: 42, A: 7, R: 44, dmg: 86, poise: 75, staminaDmg: 60, reach: 2.1, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'slash', heavy: true, step: 0.6, blade: 0.6, weight: 22, delay: Object.freeze([0, 22]), armor: Object.freeze({ from: 0, to: 40, poise: 30 }),
      arc: arc({ kind: 'vertical', from: 85, to: -30 }),
    }),
    // #3 Shield bash: 28 / 6 / 30, 24 + 80 stamina on a block, 1.4 m — often runs into the chop (combo 60 %).
    bash: Object.freeze({
      S: 28, A: 6, R: 30, dmg: 24, poise: 75, staminaDmg: 80, reach: 1.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.45, blade: 0.5, radius: 0.26, weight: 20, trail: false, knock: 'charged', arc: arc({ kind: 'thrust', pitch: 0, len: 0.45 }),
    }),
    // #4 Shield rush: from 3–6.5 m it lowers its head behind the shield and charges (40 / 8 / 46, 44, knocks the hero
    // down). A + R = 54 → big: roll aside and punish its back.
    rush: Object.freeze({
      S: 40, A: 8, R: 46, dmg: 44, poise: 100, staminaDmg: 80, reach: 1.5, range: 6.5, minRange: 3.0, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', step: 3.6, blade: 0.5, radius: 0.32, weight: 18, trail: false, react: 'knockdown', armor: Object.freeze({ from: 10, to: 39, poise: 40 }),
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.6 }),
    }),
  }),
  combos: Object.freeze([Object.freeze({ from: 'bash', to: 'chop', within: 2.4, p: 0.6 })]),
  shield: Object.freeze({ halfDeg: 70, stance: 40, breakFrames: 60, damage: 0, stanceMult: 0.5, regenAfter: 200, breakFeel: Object.freeze(['heavy', 'charged']) }),
  stanceGuard: Object.freeze({ frames: Object.freeze([50, 100]), cooldown: 260, sidestep: 0.6 }),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.8 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_big_guard', carry: 'or_big_carry', stance: 'bd_shield_stance', shout: 'or_shout' }),
});
