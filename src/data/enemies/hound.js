// The hound (W-41d; TERV-2b 4.3 Ú-8 "kopó — Lotho embereinek vérebe") [értelmezés: the strangers' tracking dogs; no
// canon name — "kopó" is a common noun]. A LETHAL drover dog, unlike Farmer Maggot's: it runs with a drover band (P-H1,
// P-H3, P-H5, P-H6 — 0–2 per band), SMELLS the hero from far upwind (the cover does not hide him, only the scent salve
// and water do), follows his trail for 30 s, and its bark raises every enemy within 25 m (the band, the spy).
// Model: assets/characters/hound.glb (tools/dogbake/dogbake.mjs `--dog hound`: the W-41a farm-dog bake of the wolf rig,
// slimmer and darker, a spiked collar), the wolf clips and the quadruped animator. AI: src/actors/ai/hound.js.
//
// Deviations from the TERV-2b 4.3 table, forced by the shared combat rules (data-lint D-21):
//   bite  S 18 → 24 (the "fast" telegraph minimum is 24 f); A / R as written
// Fields beyond the combat schema (src/actors/ai/hound.js reads them):
//   attacks.<row>.range / minRange · step / stepFrom · crouch / crouchFrames · clip { name, from, warp }   as the wolf's
//   senses     sight (m, half cone), hearing (walk / sprint / fight), smell upwind (±smellDeg from the wind's source) /
//              across or down the wind; a crouching hero's hearing × crouch, sight × crouchSight; the trail kept `trail`
//              frames (a crumb every `crumbEvery` frames, `crumbGap` m apart; none laid in water)
//   bark       #3 the alarm bark: S / R frames, the radius it raises every enemy within
//   fire       a lit torch in the hero's hand: no attack from his front ±torchFrontDeg, backs off within torchKeep (the
//              TERV's "4 m: nem jön szemből"); a raised torch / a fire blow / a campfire as the wolf's
//   ring       the token-less hounds' ring round the hero (m) · retreat: the hop back after a move
//   leash      dist: how far from home it runs (m)
const arc = (o) => Object.freeze(o);
const S = 0.92; // the model's scale: the bake's withers 0.83 m → 0.76 m (a tall, lean tracking dog [értelmezés])
const sc = (v) => Object.freeze(v.map((x) => +(x * S).toFixed(3)));

export default Object.freeze({
  id: 'hound',
  hu: 'kopó',
  lore: 'A délről jött idegenek sötét, szöges nyakörvű vérebe. Messziről, széllel szemben is kiszagol, és a fű sem rejt el előle; csak a víz és a szagot elfedő kenőcs töri meg a nyomot. Ha megugat, az egész banda rád támad.',
  ai: 'hound',
  family: 'hound',
  role: 'dog',
  model: 'assets/characters/hound.glb',
  scale: S,
  surface: 'flesh',
  footIK: false,
  deathFall: false,
  bodyLife: false,
  height: +(0.97 * S).toFixed(3),
  radius: 0.32,
  length: +(1.6 * S).toFixed(3),
  turnDeg: 600,
  traits: Object.freeze({ low: true }),
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: sc([0, 0.62, -0.5]), b: sc([0, 0.6, 0.55]), r: 0.22 }),
    Object.freeze({ part: 'head', a: sc([0, 0.76, -0.88]), b: sc([0, 0.76, -0.88]), r: 0.15 }),
  ]),
  // TERV-2b 4.3: V / Sz / Zú / T / Ny × 1.0 / 1.0 / 1.0 / 1.3 / 1.0
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.3, westernesse: 1.0 }),
  hp: 110,
  stance: 18,
  poise: 10,
  xp: 16,
  move: Object.freeze({ walk: 2.0, combat: 3.6, charge: 8.0 }),
  senses: Object.freeze({
    sight: 16, //        [értelmezés] (the table gives the smell only)
    sightHalfDeg: 60,
    crouchSight: 0.6,
    hearWalk: 6,
    hearSprint: 14,
    hearCombat: 16,
    crouch: 0.45,
    smell: 22, //        TERV-2b 4.3: upwind
    smellDown: 7, //     across / down the wind [értelmezés]
    smellDeg: 60, //     the hero within ± this of the wind's source, seen from the hound
    trail: 1800, //      30 s (TERV-2b 4.3 "a hős nyomát 30 s-ig követi")
    crumbEvery: 15,
    crumbGap: 0.9,
  }),
  wind: Object.freeze({ x: 1, z: 0 }), // the default wind (blowing TOWARDS +x) when the scene gives none [értelmezés]
  leash: Object.freeze({ dist: 70 }),
  bark: Object.freeze({ S: 20, R: 24, range: 25 }), // #3 "ugatás-riasztás 20 f: 25 m-en a csapat riad"
  ring: Object.freeze({ r: 4.2, torchR: 5.5, trot: 3.6 }),
  retreat: Object.freeze({ dist: Object.freeze([3.2, 4.6]), frames: 50, speed: 6 }),
  fire: Object.freeze({ torchFrontDeg: 65, torchKeep: 4.0, raisedR: 6, raisedFlee: 90, hitFlee: 120, fleeTo: 7.5, campfireR: 6 }),
  wander: Object.freeze({ r: 3, every: Object.freeze([300, 600]) }),
  death: Object.freeze({ despawn: 360, sink: 90 }),
  bands: Object.freeze({ think: 18 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/wolf/wolf.json' }), // the wolf bank pitched (a placeholder bay)
  clips: Object.freeze({ flinch: 'wolf_hit_l', flinchLeft: 'wolf_hit_l', flinchRight: 'wolf_hit_r', death: 'wolf_death', broken: 'hit_knockdown' }),
  attacks: Object.freeze({
    // #1 Bite: 24 / 4 / 26 (TERV 18 → the fast telegraph minimum), 18, poise 40, 1.2 m, parryable. A + R = 30 → fast.
    // Telegraph: the head drawn back, a snarl.
    bite: Object.freeze({
      S: 24, A: 4, R: 26, dmg: 18, poise: 40, staminaDmg: 30, reach: 1.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.8, blade: 0.42, radius: 0.14, pivotY: 0.66, arc: arc({ kind: 'thrust', pitch: -8, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [24, 22], [28, 28], [54, 80]]) }),
    }),
    // #2 Leaping bite: 28 / 6 / 34, 70, poise 50, from up to 4 m, parryable. A + R = 40 → medium. Telegraph: 20 f
    // crouched (the hind legs gathered, a rising growl), then the spring.
    leap: Object.freeze({
      S: 28, A: 6, R: 34, dmg: 70, poise: 50, staminaDmg: 50, reach: 1.2, range: 4, minRange: 1.8, track: 10, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', step: 2.8, stepFrom: 20, blade: 0.5, radius: 0.18, pivotY: 0.7, crouch: 1, crouchFrames: 20, cooldown: 240,
      arc: arc({ kind: 'thrust', pitch: -12, len: 0.4 }),
      clip: Object.freeze({ name: 'wolf_jump', from: 20, warp: Object.freeze([[0, 0], [8, 12], [22, 34], [42, 55]]) }),
    }),
  }),
});
