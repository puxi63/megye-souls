// The orc archer (W-13e; K-48 ork-portyázók: "íjász"). Canon basis: orcs shoot black-feathered arrows (TT III/1,
// Parth Galen) [ellenőrizendő: the horn bow]; a raiding band in Eriador [értelmezés]. May be out by day too (the
// user, 2026-11-19). The name "ork íjász" is descriptive. Format: see orc-small.js and brigand-archer.js (`ranged`).
// Its own flavour: the DOUBLE SHOT — an aimed arrow and at once a second, snapped one (`next`): the second waits for
// the hero who rolled the first; and it keeps a little closer than the brigand archer, skulking at the fight's edge.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'orc-archer',
  hu: 'ork íjász',
  lore: 'Fekete tollú vesszőket lő a portyázók mögül, gyakran kettőt egymás után: az első után ne állj fel rögtön a gurulásból. Közelről az íjjal üt, aztán elsomfordál. A kisebb orkokkal együtt nappal is kóborol.',
  ai: 'orc',
  family: 'orc',
  role: 'archer',
  tokenKind: 'ranged',
  model: 'assets/characters/orc-archer.glb',
  weapons: Object.freeze({ off: 'assets/props/weapons/orc-bow.glb', bow: true }),
  surface: 'flesh',
  footIK: true,
  sun: 'endure',
  // weaker by day (the user, 2026-11-19): × damage, × poise damage dealt, × recovery frames, × own poise, × movement
  sunWeak: Object.freeze({ dmg: 0.8, poiseDmg: 0.75, recovery: 1.2, poise: 0.6, move: 0.85 }),
  hp: 120,
  stance: 15,
  poise: 8,
  height: 1.6,
  radius: 0.32,
  turnDeg: 280,
  res: Object.freeze({ slash: 1.1, pierce: 1.1, blunt: 1.05, fire: 1.3, westernesse: 1.15 }),
  move: Object.freeze({ walk: 1.5, combat: 2.3, charge: 4.2 }),
  xp: 18,
  attacks: Object.freeze({
    // #1 Aimed shot: 48 f draw (the glint at f28), 50 pierce, 5–22 m.
    shoot: Object.freeze({
      S: 48, A: 1, R: 54, dmg: 50, poise: 25, staminaDmg: 20, reach: 0.01, range: 22, minRange: 5, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 28,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    // #2 Double shot: an aimed arrow (44 f) and, without lowering the bow, a second snapped one (30 f); 44 + 38.
    double1: Object.freeze({
      S: 44, A: 1, R: 8, dmg: 44, poise: 25, staminaDmg: 20, reach: 0.01, range: 18, minRange: 5, track: 12, parry: false, cls: 'fast', tele: 'heavy', signal: 24,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, next: 'double2', arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    double2: Object.freeze({
      S: 30, A: 1, R: 50, dmg: 38, poise: 25, staminaDmg: 20, reach: 0.01, range: 18, minRange: 3, track: 10, parry: false, cls: 'big', tele: 'average', signal: 10,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, follow: true, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    // #3 Snap shot: the hero closing in (3–11 m): 34 f, 36.
    quick: Object.freeze({
      S: 34, A: 1, R: 42, dmg: 36, poise: 25, staminaDmg: 20, reach: 0.01, range: 11, minRange: 3, track: 10, parry: false, cls: 'medium', tele: 'average', signal: 14,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    // #4 Bow bash: cornered (≤ 1.8 m) a swipe with the bow limb, then it slinks off.
    bash: Object.freeze({
      S: 24, A: 4, R: 22, dmg: 24, poise: 25, staminaDmg: 20, reach: 1.3, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.3, blade: 0.5, weight: 10, trail: false, arc: arc({ kind: 'diagonal', deg: 90, plane: 40, from: 'left' }),
    }),
  }),
  // `double`: the share of the aimed shots that become the double shot (orc.js); keep a little closer than the brigands
  ranged: Object.freeze({ keep: Object.freeze([8, 14]), flee: 5, bashWithin: 1.8, speed: 25, gravity: 3.0, lead: 0.45, behind: 4, maxFlight: 150, radius: 0.32, double: 0.4 }),
  dodge: Object.freeze({ chance: 0.25, frames: 22, dist: 2.0, iframes: Object.freeze([3, 11]), cooldown: 120, within: 2.2, back: true }),
  bands: Object.freeze({ think: 22, faceDeg: 20, circle: 10 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_bow_guard', carry: 'or_bow_carry', dodgeB: 'or_hop_b', shout: 'or_shout' }),
});
