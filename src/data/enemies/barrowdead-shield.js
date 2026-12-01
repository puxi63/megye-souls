// The shield barrow-dead (TERV 6.1; W-13a). Canon basis: [interpretation] — a dead man moved by a barrow-wight;
// Tolkien has no such creature (LE B-24). Its look is the canon picture of the wight's victims (FR I/8, LE B-19:
// white burial clothes, a gold circlet, a sword at the side, a shield). The name "sírhalott" is descriptive.
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/barrowdead.js — the shared AI of the barrow-dead family):
//   attacks.<row>.step     forward step of the row (m; the combat's JK-16 step + magnet, enemy max × 1.3)
//   attacks.<row>.weight   AI weight of the row inside its distance band (`bands`)
//   attacks.<row>.cold     cold build-up of the hit (TERV 4.7; the meter comes later — emitted as 'combat:status')
//   attacks.overhead.delay [min, max] extra startup frames of the delayed overhead blow (bone creak while held)
//   attacks.drag.scrape    [from, to] animation frames in which the blade scrapes the floor (sound + sparks)
//   shield                 the front block (TERV 6.1 "Pajzs") and the guard break (see below)
//   stanceGuard            move #8: the braced shield stance while the hero charges a blow
//   rise                   move #7: rising from among the dead (ambush) → #1
//   sunlight               TERV 4.7 / 6.1: in a shaft of sunlight it falls apart within this many frames
//   combos, bands, weights the AI's own numbers; sounds: the family's sound bank; eyes / circlet: runtime meshes
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'barrowdead-shield',
  hu: 'pajzsos sírhalott',
  ai: 'barrowdead',
  family: 'barrowdead',
  model: 'assets/characters/barrowdead.glb',
  surface: 'undead', //  cold dust, bone and dry rattle — never blood (TERV 4.9)
  footIK: true,
  hp: 320,
  stance: 45, //         regen after 45 / 13 = 3.5 s (TERV 6.1 "45 (3,5 s)")
  poise: 20, //          JK-06: every light sword blow makes it flinch — the shield's front block limits the stunlock
  height: 1.85,
  radius: 0.35,
  turnDeg: 180, //       slow: circling gets you to its back
  res: Object.freeze({ slash: 1.0, pierce: 0.8, blunt: 1.25, fire: 1.2, westernesse: 1.2 }),
  move: Object.freeze({ walk: 1.2, combat: 1.6, charge: 3.6 }),
  xp: 22,
  attacks: Object.freeze({
    // #1 Straight cut: 30 / 6 / 24, 62, 2.0 m, tracking −10, parryable. A + R = 30 → fast. Telegraph: the sword
    // drawn back to the shoulder, the shield drops.
    slash: Object.freeze({
      S: 30, A: 6, R: 24, dmg: 62, poise: 25, staminaDmg: 20, reach: 2.0, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.5, blade: 0.9, weight: 30, arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'right' }),
    }),
    // #2 Two-hit chain: 30/6/18 → 24/6/30, 55 / 62, both parryable. A + R: 24 fast, 36 fast. The second is a backhand.
    chain1: Object.freeze({
      S: 30, A: 6, R: 18, dmg: 55, poise: 25, staminaDmg: 20, reach: 2.0, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.5, blade: 0.9, weight: 30, arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'right' }),
    }),
    chain2: Object.freeze({
      S: 24, A: 6, R: 30, dmg: 62, poise: 25, staminaDmg: 20, reach: 2.0, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.4, blade: 0.9, follow: true, arc: arc({ kind: 'diagonal', deg: 100, plane: 35, from: 'left' }),
    }),
    // #3 High overhead blow, two-handed, the shield swung aside: 42 (+0–24 delay, bone creak) / 8 / 40, 120, 2.2 m,
    // −12. A + R = 48 → big: 40 f to punish. A heavy move (it hurts other barrow-dead at 50 %).
    overhead: Object.freeze({
      S: 42, A: 8, R: 40, dmg: 120, poise: 50, staminaDmg: 40, reach: 2.2, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'slash', heavy: true, step: 0.6, blade: 0.9, weight: 20, delay: Object.freeze([0, 24]), arc: arc({ kind: 'vertical', from: 80, to: -30 }),
    }),
    // #4 Shield bash: 28 / 6 / 30, 30 + 40 stamina on a block, 1.4 m, −10, parryable (a parry staggers it).
    // A + R = 36 → fast. Telegraph: the shield drawn back, the shoulder forward.
    bash: Object.freeze({
      S: 28, A: 6, R: 30, dmg: 30, poise: 50, staminaDmg: 80, reach: 1.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.45, blade: 0.5, radius: 0.24, weight: 25, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.45 }),
    }),
    // #5 Sword drag → upswing: 36 / 10 / 34, 95, 2.4 m, −10, parryable; the blade scrapes the floor for 30 f (sound +
    // sparks). A + R = 44 → medium.
    drag: Object.freeze({
      S: 36, A: 10, R: 34, dmg: 95, poise: 50, staminaDmg: 40, reach: 2.4, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'slash', step: 0.7, blade: 0.9, weight: 15, scrape: Object.freeze([4, 34]), arc: arc({ kind: 'vertical', from: -22, to: 64 }),
    }),
    // #6 Grab + cold: 38 / 6 / 50, 40 + cold 45, 1.5 m, −12, NOT parryable — the light signal from f18 (D-20: 20 f
    // before the active). Rare (AI weight 10 %). Missed: A + R = 56 → big, 50 f to punish.
    grab: Object.freeze({
      S: 38, A: 6, R: 50, dmg: 40, poise: 0, staminaDmg: 0, reach: 1.5, track: 12, parry: false, cls: 'big', tele: 'grab', signal: 18,
      type: 'blunt', cold: 45, step: 0.6, blade: 0.5, radius: 0.16, weight: 10, unblockable: true, trail: false, arc: arc({ kind: 'thrust', pitch: -4, len: 0.8 }),
    }),
  }),
  // TERV 6.1 "Pajzs": from the front (within ±halfDeg of its facing) it blocks the hero's LIGHT blows while it is not
  // attacking: damage × 0, stance damage × 0.5, no flinch. Heavy / charged / guard counter / shield-breaker blows
  // (row.feel ≠ 'light', or a row with `breaksGuard`) hit the shield's own stance (30) with their poise damage (4 ×
  // stance): at 0 the guard breaks — 60 f open, riposte-able; until then they are blocked too. The shield stance
  // comes back after `regenAfter` frames without such a blow.
  shield: Object.freeze({ halfDeg: 60, stance: 30, breakFrames: 60, damage: 0, stanceMult: 0.5, regenAfter: 180, breakFeel: Object.freeze(['heavy', 'charged']) }),
  // #8 Shield stance: 60–120 f braced behind the raised shield when the hero charges a blow (or aims, later);
  // a charged blow still breaks the guard (TERV 6.1 — that is the answer to it).
  stanceGuard: Object.freeze({ frames: Object.freeze([60, 120]), cooldown: 240, sidestep: 0.8 }),
  // #7 Rise from among the dead (ambush): the skull turns towards the hero 2 s before; a 24 f rise, then #1.
  rise: Object.freeze({ frames: 24, wake: 4.0, turnLead: 120, then: 'slash' }),
  // TERV 4.7 / 6.1: in a shaft of sunlight it falls apart within 240 f (sunlight hook: ctx.sunlight / brain.sun).
  sunlight: Object.freeze({ frames: 240 }),
  // Combos (TERV 6.1): 2 → 4 after the hero blocked the chain; 5 → 4 if the hero is still close.
  combos: Object.freeze({ bashAfterBlockedChain: true, bashAfterDragWithin: 1.9 }),
  // AI distance bands (m, centre to centre + the hero's radius is added): the rows above carry their weights; a row
  // is a candidate only within its own reach. `circle` = the shield-up sidestep distance while a comrade attacks.
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.5 }),
  // Every 4th step a faint ring chime (TERV 6.1 "Hang"); bone rattle on every step.
  sounds: Object.freeze({ bank: 'assets/audio/sfx/barrowdead/barrowdead.json', ringEvery: 4 }),
  eyes: Object.freeze({ color: 0xcfe8ff, base: 0.4, glow: 4.0 }),
  circlet: Object.freeze({ color: 0xd4af37, roll: 72 }), // TERV 6.1: the circlet rolls away in 1.2 s
  death: Object.freeze({ collapse: 72, despawn: 360 }), //  bones into the shroud in 1.2 s; gone after 6 s
  // the character material: every part is a closed solid → front faces only (G5: the back faces cost 1.1 ms for four)
  material: Object.freeze({ side: 'front' }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', death: 'bd_common_death', idle: null, carry: 'bd_shield_carry' }),
});
