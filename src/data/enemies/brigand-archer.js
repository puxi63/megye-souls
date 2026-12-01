// The brigand archer (W-13d; K-48 "íjász"): a short bow, keeps its distance behind the band's melee. Canon basis:
// [értelmezés] — Bill Ferny's southern cronies (FR I/9–11). The name "íjász gazember" is descriptive. Format: see
// brigand-knife.js; + `ranged` (the distances, the arrow) and the shot rows: the arrow is a projectile
// (src/actors/brigand/arrows.js) released at the row's S; it hits through the resolver's areaHit while the shot's
// recovery runs (the archer follows its arrow) — dodged by a roll's i-frames or by stepping out of its line; a raised
// shield blocks it from the front. `shoot` / `quick` are never parryable (an arrow) — their `signal` frame is the
// moment the draw is full (D-20: a glint on the arrowhead [értelmezés]).
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'brigand-archer',
  hu: 'íjász gazember',
  lore: 'A banda szeme: a többiek mögül lő rövid íjával, és hátrál, ha közel érsz hozzá. A nyílvessző útját láthatod, ha figyelsz a húzására, és egy gurulással kitérhetsz előle. Közelről gyenge és ijedős.',
  ai: 'brigand',
  family: 'brigand',
  role: 'archer',
  tokenKind: 'ranged',
  model: 'assets/characters/brigand-archer.glb',
  weapons: Object.freeze({ off: 'assets/props/weapons/brigand-bow.glb', bow: true }),
  surface: 'flesh',
  footIK: true,
  hp: 140,
  stance: 15,
  poise: 10,
  height: 1.76,
  radius: 0.32,
  turnDeg: 260,
  res: Object.freeze({ slash: 1.1, pierce: 1.1, blunt: 1.05, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.3, combat: 2.0, charge: 3.6 }),
  xp: 18,
  attacks: Object.freeze({
    // #1 Aimed shot: the draw 52 f (the bow raised, the string to the cheek — a long, readable telegraph), the release at
    // f52, the follow-through while the arrow flies (58 f). 55 pierce. Range 5–24 m.
    shoot: Object.freeze({
      S: 52, A: 1, R: 58, dmg: 55, poise: 25, staminaDmg: 20, reach: 0.01, range: 24, minRange: 5, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 32,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    // #2 Snap shot: when the hero is closing in (3–12 m): 36 f draw, 40 damage, less lead.
    quick: Object.freeze({
      S: 36, A: 1, R: 44, dmg: 40, poise: 25, staminaDmg: 20, reach: 0.01, range: 12, minRange: 3, track: 10, parry: false, cls: 'medium', tele: 'average', signal: 16,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
    // #3 Bow bash: cornered, it strikes with the bow's limb (24 / 4 / 22, 26, 1.3 m) and then backs away.
    bash: Object.freeze({
      S: 24, A: 4, R: 22, dmg: 26, poise: 25, staminaDmg: 20, reach: 1.3, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.3, blade: 0.5, weight: 10, trail: false, arc: arc({ kind: 'diagonal', deg: 90, plane: 40, from: 'left' }),
    }),
  }),
  // keep: the distance band it holds (m); flee: closer than this it backs off (and snap-shoots); speed / gravity / lead:
  // the arrow (m/s, m/s², the share of the hero's velocity it leads by); behind: the archer stands this far behind the
  // band's melee, seen from the hero; maxFlight: frames before a missed arrow is gone
  ranged: Object.freeze({ keep: Object.freeze([9, 16]), flee: 6, bashWithin: 1.8, speed: 26, gravity: 3.0, lead: 0.5, behind: 4, maxFlight: 150, radius: 0.32 }),
  bands: Object.freeze({ think: 24, faceDeg: 20, circle: 10 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_bow_guard', carry: 'br_bow_carry', dodgeB: 'br_dodge_b', shout: 'br_shout' }),
});
