// The wolf (W-13f; K-48 farkasok: "eriadori falka, éjjel, bekerítés, oldalról harapás"). Canon basis: wolves come
// into Eriador from the north in hard winters — the Fell Winter's white wolves crossed the frozen Brandywine (LotR
// App. B, 2911) [értelmezés: a pack hunting the Barrow-downs at night]. Plain wolves, NOT wargs (the wargs are the
// wolves of the Wilderland east of the Misty Mountains, The Hobbit ch. 6); the name "farkas" is a common noun.
// Model and motion: the Quaternius CC0 wolf (tools/wolfbake/wolfbake.mjs, assets/anims/wolf/).
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/wolf.js — the wolf AI — and src/actors/wolf/pack.js):
//   attacks.<row>.weight     AI weight among the rows that may start now; 0 = only by its own condition
//   attacks.<row>.step       forward step (m; the combat's JK-16 step + magnet), `stepFrom` its first frame
//   attacks.<row>.range / minRange   the lunge's distance band (m, centre to centre)
//   attacks.<row>.flankOnly  only from the hero's side / back (more than `flankDeg` off his facing)
//   attacks.<row>.slow       { frames, factor } — the hero's walk slowed after a landed bite (the hamstring)
//   attacks.<row>.crouch     the telegraph: the first `frames` of the startup the wolf crouches and growls
//   attacks.<row>.clip       the clip and its time warp onto the row (src/actors/wolf/animator.js play warp)
//   senses     sight / hearing / smell (m), the sight cone; crouching hero × `crouch`
//   ring       the token-less wolves' ring round the hero (m): r, the torch r, the trot speed, the feint
//   fire       the fear: a hand torch's front sector / keep distance, the raised torch's reach, the flame sweep's,
//              a hit by fire → flee frames, a lit campfire's no-go radius
//   retreat    the hit-and-run: after every attack it runs back out to the ring (m, frames)
//   lore       ≤ 3 sentences for the bestiary / tooltips (Hungarian UI text, lore QA)
const arc = (o) => Object.freeze(o);

export const WOLF_BASE = Object.freeze({
  ai: 'wolf',
  family: 'wolf',
  role: 'wolf',
  model: 'assets/characters/wolf.glb',
  surface: 'flesh', //   a living animal: blood (TERV 4.9)
  footIK: false, //      its own animator (src/actors/wolf/animator.js)
  deathFall: false, //   the death clip (no humanoid ragdoll fall)
  bodyLife: false,
  height: 0.95,
  radius: 0.36, //       the physics body (a vertical capsule at the shoulders); the hurtbox is the long one below
  length: 1.55,
  turnDeg: 480,
  traits: Object.freeze({ low: true }), // the hero's blade reaches down to it (JK-13), the lock point is the body's centre
  // two capsules (root space, facing −z as every hurtbox def): the body along the spine, the head ahead of it
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: Object.freeze([0, 0.6, -0.5]), b: Object.freeze([0, 0.56, 0.55]), r: 0.24 }),
    Object.freeze({ part: 'head', a: Object.freeze([0, 0.74, -0.86]), b: Object.freeze([0, 0.74, -0.86]), r: 0.16 }),
  ]),
  res: Object.freeze({ slash: 1.1, pierce: 1.0, blunt: 1.0, fire: 1.6, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.5, combat: 3.2, charge: 7.4 }),
  senses: Object.freeze({ sight: 18, sightHalfDeg: 65, hearWalk: 6, hearSprint: 14, hearCombat: 16, smell: 4, crouch: 0.45 }),
  leash: Object.freeze({ dist: 42, unseen: 480 }),
  ring: Object.freeze({ r: 5.0, torchR: 6.5, trot: 3.2, pace: 1.3, feintEvery: Object.freeze([150, 320]), feintIn: 1.4 }),
  fire: Object.freeze({
    torchFrontDeg: 65, //   a lit torch in the hero's hand: no bite / lunge from within ± this of his facing …
    torchKeep: 3.2, //      … and it backs off when he comes this close face on
    raisedR: 7, //          a raised torch scatters every wolf within this …
    raisedFlee: 90, //      … for this long (frames, refreshed while it is up)
    sweepR: 4.5, //         the flame sweep within this …
    sweepFlee: 120,
    hitFlee: 150, //        struck by fire (the torch, the flame sweep, a fire spell)
    fleeTo: 8.5, //         the distance it runs to from the fire
    campfireR: 6.5, //      it never steps this close to a lit campfire / hearth (and does not attack a hero inside)
  }),
  retreat: Object.freeze({ dist: Object.freeze([4.5, 6.5]), frames: 70, speed: 5.5 }),
  flankDeg: 70,
  xp: 12,
  death: Object.freeze({ despawn: 360, sink: 90 }),
  bands: Object.freeze({ think: 18 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/wolf/wolf.json' }),
  clips: Object.freeze({ flinch: 'wolf_hit_l', flinchLeft: 'wolf_hit_l', flinchRight: 'wolf_hit_r', death: 'wolf_death', broken: 'hit_knockdown' }),
});

export default Object.freeze({
  ...WOLF_BASE,
  id: 'wolf',
  hu: 'farkas',
  lore: 'Éhes szürke farkas, kemény teleken jönnek le északról. Éjjel falkában vadászik: körbeveszi a prédát, oldalról és hátulról mar, aztán visszaugrik. A tűztől fél.',
  hp: 120,
  stance: 18, //          regen after 18 / 13 = 1.4 s
  poise: 12, //           almost every blow makes it flinch — its defence is the speed and the hit-and-run
  attacks: Object.freeze({
    // #1 Bite: 24 / 5 / 30, 30, 1.15 m. A + R = 35 → fast. Telegraph (24 f): the head drawn back, the lips up, a snarl.
    bite: Object.freeze({
      S: 24, A: 5, R: 30, dmg: 30, poise: 25, staminaDmg: 20, reach: 1.15, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.8, blade: 0.42, radius: 0.14, pivotY: 0.66, weight: 50, arc: arc({ kind: 'thrust', pitch: -8, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [24, 22], [29, 28], [59, 80]]) }),
    }),
    // #2 Hamstring: a low bite at the back of the legs, only from the flank / behind: 26 / 6 / 34, 24 + the walk slowed
    // to 60 % for 2 s. A + R = 40 → medium. Telegraph: it drops low, the head goes under the hero's line.
    hamstring: Object.freeze({
      S: 26, A: 6, R: 34, dmg: 24, poise: 25, staminaDmg: 20, reach: 1.1, track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', step: 0.9, blade: 0.42, radius: 0.14, pivotY: 0.36, weight: 60, flankOnly: true, crouch: 0.55,
      slow: Object.freeze({ frames: 120, factor: 0.6 }), arc: arc({ kind: 'thrust', pitch: -14, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [26, 22], [32, 28], [66, 80]]) }),
    }),
    // #3 Lunge (the pounce): from 2.8–5.5 m, 44 / 8 / 44, 42, poise 100 → it throws the hero down (knockdown). A + R =
    // 52 → big. Telegraph (heavy, 44 f): 30 f crouched with a rising growl, the hind legs gathered, then the spring
    // (the step: f30 → S, 4 m). Counterplay: roll through it (i-frames), block it (a shield takes it, no knockdown), or
    // face it with a lit torch (it does not pounce into the flame); punish the landing.
    lunge: Object.freeze({
      S: 44, A: 8, R: 44, dmg: 42, poise: 100, staminaDmg: 80, reach: 1.25, range: 5.5, minRange: 2.8, track: 10, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', step: 4.0, stepFrom: 30, blade: 0.5, radius: 0.18, pivotY: 0.72, weight: 30, react: 'knockdown', crouch: 1,
      crouchFrames: 30, cooldown: 300, arc: arc({ kind: 'thrust', pitch: -12, len: 0.4 }),
      clip: Object.freeze({ name: 'wolf_jump', from: 30, warp: Object.freeze([[0, 0], [8, 12], [22, 34], [36, 55]]) }),
    }),
  }),
});
