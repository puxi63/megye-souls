// The two-handed barrow-dead (TERV 6.2; W-13b). Canon basis: [interpretation] — like the shield barrow-dead (6.1) a dead
// man moved by a barrow-wight (Tolkien has no such creature, LE B-24); its look comes from the canon picture of the
// wight's victims (FR I/8, LE B-19) and the research sheet 11.2b: a heavier frame (1.95 m), a shorter shroud, a rusted
// scale remnant on the chest, a broken bronze helmet ring, an ancient two-handed sword of 1.5 m whose point it drags
// (a furrow behind it). The name "kétkezes sírhalott" is descriptive (C-01).
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/barrowdead.js — the barrow-dead family's AI):
//   attacks.<row>.step      forward step (m; the combat's JK-16 step + magnet, enemy max × 1.3)
//   attacks.<row>.weight    AI weight of the row among the rows that reach; 0 = only by its own condition / a combo
//   attacks.<row>.range     the AI's distance for the row when it differs from the blade's reach (#5 rush: 4 m)
//   attacks.<row>.minRange  the row is a candidate only from this distance (m, centre to centre)
//   attacks.<row>.pivotY    the hitbox pivot height (m; default 0.73 × height — src/combat/resolve.js)
//   attacks.<row>.armor     hyper armour { from, to (animation frames), poise } (src/combat/poise.js; TERV 6.2: +40
//                           on the wind-up of #2, #3, #5)
//   attacks.<row>.delay     [min, max] extra startup frames held at the peak (bone creak; whoosh 6 f before the release)
//   attacks.<row>.near      { dist, react }: a victim within dist of the impact point gets this reaction (#2: knocked
//                           down within 1 m)
//   attacks.<row>.close     #6 the kick's condition: the hero within `within` m (+ radii) for longer than `frames`
//   shockwave               #2 the ground slam's shockwave (TERV 6.2 "1,5 m lökéshullám 40"; poise / react: see below)
//   combos                  TERV 6.2 "1 → 3, 4 → 2, 6 → 1": { from, to, within (m), p }
//   furrow                  the dragged point draws a furrow (TERV 6.2 "a kard hegye barázdát húz (decal)")
//   sunlight, sounds, eyes, circlet, death, material, clips: as the shield barrow-dead (the family's)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'barrowdead-2h',
  hu: 'kétkezes sírhalott',
  ai: 'barrowdead',
  family: 'barrowdead',
  model: 'assets/characters/barrowdead-2h.glb',
  surface: 'undead',
  footIK: true,
  hp: 520,
  stance: 65, //         regen after 65 / 13 = 5 s (TERV 6.2 "65 (5 s)")
  poise: 70, //          kard 4 / tőr 6 / buzogány 3 / nagykard 2 light blows to a flinch (TERV 4.6)
  height: 1.95,
  radius: 0.37,
  turnDeg: 150,
  res: Object.freeze({ slash: 1.0, pierce: 0.8, blunt: 1.25, fire: 1.2, westernesse: 1.2 }), // "ellenállás mint 6.1"
  move: Object.freeze({ walk: 1.0, combat: 1.2, charge: 1.4 }), // walk 1.0 m/s; no real charge (research 11.2b)
  xp: 45,
  attacks: Object.freeze({
    // #1 Diagonal downward cut: 36 / 8 / 40, 115, 2.6 m, −10, parryable. A + R = 48 → big. Telegraph: the sword drawn
    // back over the LEFT shoulder (research 11.2b), both hands on the hilt; a cut upper left → lower right.
    diagonal: Object.freeze({
      S: 36, A: 8, R: 40, dmg: 115, poise: 50, staminaDmg: 40, reach: 2.6, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'slash', heavy: true, step: 0.6, blade: 1.5, weight: 30, arc: arc({ kind: 'diagonal', deg: 110, plane: 40, from: 'left' }),
    }),
    // #2 Ground slam: 50 / 8 / 60, 160 + a 1.5 m shockwave of 40, poise 100 (knocked down within 1 m), 2.8 m, −12, NOT
    // parryable — the bluish-white light from f30 (D-20: 20 f before the active). Hyper armour +40 on the wind-up. A + R
    // = 68 → big, 60 f to punish. The sword raised high, the body leaning back; a dust ring and trauma 0.6 close by.
    slam: Object.freeze({
      S: 50, A: 8, R: 60, dmg: 160, poise: 100, staminaDmg: 80, reach: 2.8, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 30,
      type: 'slash', heavy: true, step: 0.5, blade: 1.5, weight: 15, armor: Object.freeze({ from: 0, to: 49, poise: 40 }),
      near: Object.freeze({ dist: 1.0, react: 'knockdown' }), arc: arc({ kind: 'vertical', from: 85, to: -31 }),
    }),
    // #3 360° sweep at knee height (0.2–0.7 m → it can be jumped): 44 / 12 / 50, 120, 3.0 m, −12, parryable. Hyper armour
    // +40 on the wind-up. A + R = 62 → big. The sword back at the hip, the body turned away; then one whole turn. The
    // hitbox: a horizontal 360° arc whose pivot is at 0.45 m with a 0.28 m blade radius (× 0.9 for enemies: the band
    // 0.2–0.7 m). Wall filter (4.1/13, JK-22b): reach × sin(180°) = 3.0 m free on both sides — never in the 2.4 m
    // corridor (TERV 6.2).
    spin: Object.freeze({
      S: 44, A: 12, R: 50, dmg: 120, poise: 50, staminaDmg: 40, reach: 3.0, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'slash', heavy: true, step: 0.2, blade: 2.6, radius: 0.28, pivotY: 0.45, weight: 20, armor: Object.freeze({ from: 0, to: 43, poise: 40 }),
      arc: arc({ kind: 'horizontal', deg: 360, plane: 0, from: 'right' }),
    }),
    // #4 Delayed upswing: 34 (+0–30 held, bone creak; whoosh 6 f before the release) / 8 / 40, 120, 2.6 m, −10 from the end
    // of the hold, parryable. A + R = 48 → big.
    upswing: Object.freeze({
      S: 34, A: 8, R: 40, dmg: 120, poise: 50, staminaDmg: 40, reach: 2.6, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'slash', heavy: true, step: 0.5, blade: 1.5, weight: 20, delay: Object.freeze([0, 30]), arc: arc({ kind: 'vertical', from: -30, to: 72 }),
    }),
    // #5 Rush thrust (4 m): 40 / 10 / 45, 130, poise 100, −12, parryable. Hyper armour +40 on the wind-up. A + R = 55 →
    // big. The sword level and back, a step back; then a lunge — the combat's forward step (2.3 m × the magnet) + the
    // blade's 1.9 m.
    thrust: Object.freeze({
      S: 40, A: 10, R: 45, dmg: 130, poise: 100, staminaDmg: 80, reach: 1.9, range: 4.0, minRange: 2.4, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', heavy: true, step: 2.3, blade: 1.5, weight: 15, armor: Object.freeze({ from: 0, to: 39, poise: 40 }),
      arc: arc({ kind: 'thrust', pitch: -4, len: 0.6 }),
    }),
    // #6 Kick: 24 / 6 / 26, 35 + 30 stamina, 1.2 m, −8, parryable — only when the hero has stayed within 1.2 m for more
    // than 2 s (weight 0: the AI starts it by that condition). A + R = 32 → fast. A low push with the right foot.
    kick: Object.freeze({
      S: 24, A: 6, R: 26, dmg: 35, poise: 50, staminaDmg: 70, reach: 1.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.3, blade: 0.55, radius: 0.12, pivotY: 0.95, weight: 0, trail: false, close: Object.freeze({ within: 1.2, frames: 120 }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.5 }),
    }),
  }),
  // #2's shockwave [interpretation of "1,5 m lökéshullám 40" and "100 (1 m-en hanyatt)"]: one frame after the blade has
  // struck the ground, every hero on the ground within 1.5 m of the impact point (the sword's point at the end of the
  // arc) who was not hit by the blade takes 40 (blunt, poise 50: a medium reaction if it breaks) — within 1 m he is knocked down (poise 100)
  // (the blade's own hit too: `near`). A jump or a roll's i-frames avoid it. Camera trauma 0.6 within 4 m, a dust ring.
  shockwave: Object.freeze({ radius: 1.5, dmg: 40, poise: 50, staminaDmg: 40, type: 'blunt', knockdown: 1.0, trauma: 0.6, traumaRange: 4.0, airborne: 0.25 }),
  combos: Object.freeze([
    Object.freeze({ from: 'diagonal', to: 'spin', within: 3.2, p: 0.5 }), //  1 → 3 (the spin still passes the wall filter)
    Object.freeze({ from: 'upswing', to: 'slam', within: 3.2, p: 0.5 }), //   4 → 2
    Object.freeze({ from: 'kick', to: 'diagonal', within: 3.0, p: 1 }), //    6 → 1
  ]),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.5 }),
  // the point scraping the floor leaves a furrow mark every `every` m of its travel (own pool, 1 draw call). W-13c: it
  // drags the sword one-handed on a slow patrol (clips.drag; sparks on stone); in a fight the two-handed guard holds it
  furrow: Object.freeze({ every: 0.16, width: 0.05, life: 1200, keep: 96, tipBelow: 0.06 }),
  sunlight: Object.freeze({ frames: 240 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/barrowdead/barrowdead.json', extra: 'assets/audio/sfx/barrowdead/barrowdead-2h.json', ringEvery: 4 }),
  eyes: Object.freeze({ color: 0xcfe8ff, base: 0.4, glow: 4.0 }),
  // TERV 6.2 "széttört bronz sisak-gyűrű": a broken bronze helmet ring (an arc of 290°, rolls away at death like the circlet)
  circlet: Object.freeze({ color: 0x8c6a3f, roll: 72, arcDeg: 290, R: 1.12, r: 1.5, metal: 0.85, rough: 0.5 }),
  death: Object.freeze({ collapse: 72, despawn: 360 }),
  material: Object.freeze({ side: 'front' }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', death: 'bd_common_death', idle: null, guard: 'bd_2h_guard', carry: 'bd_2h_carry', drag: 'bd_2h_drag' }),
});
