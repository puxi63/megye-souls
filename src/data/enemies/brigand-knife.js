// The light brigand, a knife man (W-13d; K-48 / K-52 "pajzs nélküli, könnyebb"). Canon basis: [értelmezés] — the
// southern ruffians of Bree, Bill Ferny's cronies (FR I/9–11: "a squint-eyed ill-favoured fellow" from the South);
// men, not monsters. The name "késes gazember" is descriptive (names.js DESCRIPTIVE).
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/brigand.js — the brigand family's AI):
//   role                 'light' | 'medium' | 'shield' | 'heavy' | 'archer': the band's slot rules (src/actors/brigand/band.js)
//   attacks.<row>.weight AI weight among the rows that reach; 0 = only by its own condition or a combo / `next`
//   attacks.<row>.step   forward step (m; the combat's JK-16 step + magnet, enemy max × 1.3)
//   attacks.<row>.range / minRange   the AI's distance for a lunge (m, centre to centre)
//   attacks.<row>.next   the follow-up row that starts on the very step this one ends (a chain)
//   dodge                the light man's side / back step when the hero swings at it: { chance, frames, dist, iframes,
//                        cooldown, within } — an action without a hitbox (the combat's `side` step + i-frames)
//   flank                tokenless it circles to the hero's side / back instead of the front (band slots)
//   weapons              the runtime props in the sockets: { main (weapon_r), off (weapon_l) } GLB urls
//   lore                 ≤ 3 sentences for the bestiary / tooltips (Hungarian UI text, lore QA)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'brigand-knife',
  hu: 'késes gazember',
  lore: 'Délről jött útonálló, a brí gazfickók cimborája. Gyors és alattomos: oldalra lép, hátba kerül, és a késével a réseket keresi. Egyedül gyáva, csapatban vakmerő.',
  ai: 'brigand',
  family: 'brigand',
  role: 'light',
  model: 'assets/characters/brigand-knife.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/hunting-knife.glb' }),
  surface: 'flesh', //   a living man: blood (TERV 4.9)
  footIK: true,
  hp: 150,
  stance: 20, //          regen after 20 / 13 = 1.5 s
  poise: 10, //           every blow makes it flinch — its defence is the dodge, not the poise
  height: 1.74,
  radius: 0.32,
  turnDeg: 300,
  res: Object.freeze({ slash: 1.1, pierce: 1.1, blunt: 1.0, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.4, combat: 2.3, charge: 4.4 }),
  xp: 14,
  attacks: Object.freeze({
    // #1 Jab: 24 / 4 / 18, 34, 1.4 m. A + R = 22 → fast. Telegraph: the knife drawn back to the hip, the shoulder turns.
    jab: Object.freeze({
      S: 24, A: 4, R: 18, dmg: 34, poise: 25, staminaDmg: 20, reach: 1.4, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.6, blade: 0.3, weight: 30, arc: arc({ kind: 'thrust', pitch: -4, len: 0.35 }),
    }),
    // #2 Slash: 26 / 5 / 22, 38, 1.5 m, forehand right → left.
    slash: Object.freeze({
      S: 26, A: 5, R: 22, dmg: 38, poise: 25, staminaDmg: 20, reach: 1.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.5, blade: 0.3, weight: 25, arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'right' }),
    }),
    // #3 Flurry: a backhand cut that runs straight into a stab (26 / 4 / 12 → 24 / 4 / 30). The second is the punish.
    flurry1: Object.freeze({
      S: 26, A: 4, R: 12, dmg: 30, poise: 25, staminaDmg: 20, reach: 1.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.5, blade: 0.3, weight: 20, next: 'flurry2', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'left' }),
    }),
    flurry2: Object.freeze({
      S: 24, A: 4, R: 30, dmg: 34, poise: 25, staminaDmg: 20, reach: 1.4, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.5, blade: 0.3, weight: 0, follow: true, arc: arc({ kind: 'thrust', pitch: -6, len: 0.35 }),
    }),
    // #4 Lunge: from 2.6–4.4 m a low running stab (34 / 6 / 42, 52, poise 50). A + R = 48 → big: roll and punish.
    lunge: Object.freeze({
      S: 34, A: 6, R: 42, dmg: 52, poise: 50, staminaDmg: 40, reach: 1.3, range: 4.4, minRange: 2.6, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'pierce', step: 2.8, blade: 0.3, weight: 20, arc: arc({ kind: 'thrust', pitch: -10, len: 0.4 }),
    }),
  }),
  // the side / back step when the hero's blow is coming (within 2.6 m, its startup): 45 %, 24 f, 2.2 m, i-frames 3–12
  dodge: Object.freeze({ chance: 0.45, frames: 24, dist: 2.2, iframes: Object.freeze([3, 12]), cooldown: 90, within: 2.6 }),
  flank: true,
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.2 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_knife_guard', carry: 'br_knife_carry', dodgeL: 'br_dodge_l', dodgeR: 'br_dodge_r', dodgeB: 'br_dodge_b', shout: 'br_shout' }),
});
