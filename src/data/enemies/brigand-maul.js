// The heavy brigand, a big ruffian with a two-handed maul (W-13d; K-52 "nehezebb"). Canon basis: [értelmezés] — the
// band of southern ruffians (FR I/9–11); the size is ours. The name "nagydarab gazember" is descriptive. Format: see
// brigand-knife.js and brigand-club.js; + attacks.<row>.armor (hyper armour on the wind-up, src/combat/poise.js),
// attacks.<row>.react (the hero's reaction: the slam and the grab-and-throw knock him down), attacks.<row>.knock.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'brigand-maul',
  hu: 'nagydarab gazember',
  lore: 'A banda verőembere: két méter hús és harag, kezében favágó-pöröllyel. Széles söpréssel tart távol, és ha megfog, a földhöz vág. Lassú, de a csapásai közben alig lehet megrendíteni.',
  ai: 'brigand',
  family: 'brigand',
  role: 'heavy',
  model: 'assets/characters/brigand-maul.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/brigand-maul.glb', twoHand: true }),
  surface: 'flesh',
  footIK: true,
  hp: 540,
  stance: 70,
  poise: 80, //           sword 4 / dagger 6 / mace 3 / greatsword 2 light blows to a flinch
  height: 2.02,
  radius: 0.42,
  turnDeg: 140,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 0.9, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.0, combat: 1.25, charge: 2.4 }),
  xp: 48,
  attacks: Object.freeze({
    // #1 Wide sweep: 46 / 10 / 46, 110, 2.6 m, 160° right → left at chest height. Hyper armour +40 on the wind-up.
    // A + R = 56 → big. Wall filter (JK-22b): not in narrow places.
    sweep: Object.freeze({
      S: 46, A: 10, R: 46, dmg: 110, poise: 50, staminaDmg: 40, reach: 2.6, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 0.5, blade: 1.8, weight: 30, armor: Object.freeze({ from: 0, to: 45, poise: 40 }), knock: 'heavy',
      arc: arc({ kind: 'horizontal', deg: 160, plane: 0, from: 'right' }),
    }),
    // #2 Return sweep left → right, only after #1 (combo, 45 %): 30 / 10 / 44, 96.
    sweep2: Object.freeze({
      S: 30, A: 10, R: 44, dmg: 96, poise: 50, staminaDmg: 40, reach: 2.6, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.8, weight: 0, follow: true, armor: Object.freeze({ from: 0, to: 29, poise: 40 }), knock: 'heavy',
      arc: arc({ kind: 'horizontal', deg: 160, plane: 0, from: 'left' }),
    }),
    // #3 Slam: 54 / 8 / 56, 150, poise 100, knocks the hero down; the maul raised high behind the head. Hyper armour.
    slam: Object.freeze({
      S: 54, A: 8, R: 56, dmg: 150, poise: 100, staminaDmg: 80, reach: 2.5, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 0.5, blade: 1.6, weight: 20, armor: Object.freeze({ from: 0, to: 53, poise: 40 }), react: 'knockdown',
      arc: arc({ kind: 'vertical', from: 85, to: -30 }),
    }),
    // #4 Shoulder shove: from 1.4–2.6 m a lunge with the haft across the chest — pushes the hero 1.2 m (30 + 80 stamina
    // on a block, the long reaction). A + R = 38 → fast.
    shove: Object.freeze({
      S: 30, A: 6, R: 32, dmg: 30, poise: 100, staminaDmg: 80, reach: 1.5, range: 2.6, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'blunt', step: 1.2, blade: 1.0, radius: 0.3, weight: 15, trail: false, react: 'long', knock: 'charged',
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.5 }),
    }),
    // #5 Grab and throw: 40 / 6 / 54, 70, NOT parryable and not blockable — the signal from f20 (D-20; a man has no
    // glow: he roars and opens his left hand, a reddish flash on the hand [értelmezés]); a landed grab throws the
    // hero down. A + R = 60 → big.
    grab: Object.freeze({
      S: 40, A: 6, R: 54, dmg: 70, poise: 100, staminaDmg: 80, reach: 1.5, track: 12, parry: false, cls: 'big', tele: 'grab', signal: 20,
      type: 'blunt', step: 0.7, blade: 0.5, radius: 0.18, weight: 10, unblockable: true, trail: false, react: 'knockdown',
      arc: arc({ kind: 'thrust', pitch: -4, len: 0.8 }),
    }),
  }),
  combos: Object.freeze([Object.freeze({ from: 'sweep', to: 'sweep2', within: 3.0, p: 0.45 })]),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.6 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_maul_guard', carry: 'br_maul_carry', shout: 'br_shout' }),
});
