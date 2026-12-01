// Farmer Maggot's dogs (W-41a; TERV-2 5.1 Ú-1, ME-D1…D3). Canon basis: FR I/4 — Farmer Maggot's three big dogs, Grip,
// Fang and Wolf (the Hungarian names Marok, Agyar, Farkas [ellenőrizendő]; per TERV-2 3.2 #8 the UI shows only the
// plain common noun "kutya" until the names are checked); young Frodo was caught stealing mushrooms and chased off by
// them. A NON-LETHAL guard: it barks, chases, bites at the legs, throws the hero down and — two of them holding him —
// "escorts" him out of the gate; the hero's HP never drops below 1 from a dog; at 0 HP a dog does not die: it runs
// whining to the farmer and comes back after 60 s (the farmer is angry then — farm:dogBeaten, W-40e) [értelmezés].
// Model: assets/characters/farmdog.glb (tools/dogbake/dogbake.mjs: the W-13f wolf rig reshaped stockier, repainted),
// the wolf clips and the quadruped animator (src/actors/wolf/animator.js). AI: src/actors/ai/farmdog.js; the farm (the
// boundary, the gate, the provocation, the escort script): src/actors/farmdog/farm.js.
//
// Deviations from the TERV-2 5.1 table, forced by the shared combat rules (data-lint D-21):
//   bite  S 20 → 24 (the "fast" telegraph minimum is 24 f); A / R as written
//   jump  S 30 = the "average" telegraph minimum (the table's 30 f stays); dmg 0 → only the knockdown
// Fields beyond the combat schema (src/actors/ai/farmdog.js reads them):
//   attacks.<row>.range / minRange   the jump's distance band (m, centre to centre) · step: the forward spring
//   attacks.<row>.slow               the hero's walk slowed after a landed bite { frames, factor }
//   attacks.<row>.down               the knockdown keeps the hero down this many frames (no roll-out before)
//   attacks.<row>.crouch / crouchFrames   the telegraph (the jump's crouch, the hind legs gathered)
//   bark      #1 the alarm bark: S / R frames, the radius that rallies the other dogs (and calls the farmer)
//   pin       #4 the hold on a lying hero: startup frames, the reach, how many dogs it takes to start the escort
//   escort    the escort script: the fade (frames), the dogs sitting at the gate (frames)
//   senses    smell (upwind / otherwise), hearing (walk / sprint / combat), sight; a crouching hero's hearing × crouch,
//             sight × crouchSight; a hidden hero's (cover) smell × hiddenSmell; the smoke masks the scent
//   herd      the herding slots round the hero (on his farm-inner side), the bark interval
//   beaten    a dog at 0 HP: whining away to the farmer for this many frames
//   names     the canon names of the three dogs (internal; the UI shows `hu`)
const arc = (o) => Object.freeze(o);
const S = 0.9; // the model's scale: the wolf bake's withers 0.83 m → 0.75 m (TERV-2 5.1)
const sc = (v) => Object.freeze(v.map((x) => +(x * S).toFixed(3)));

export default Object.freeze({
  id: 'farmdog',
  hu: 'kutya',
  names: Object.freeze(['Grip', 'Fang', 'Wolf']),
  namesHu: Object.freeze(['Marok', 'Agyar', 'Farkas']), // [ellenőrizendő] — not shown in the UI
  lore: 'Nagy, zömök tanyai kutya; a gazda hármat tart belőlük, és ők őrzik a gombaföldet. Nem ölnek: ugatnak, lábba kapnak, ledöntenek, és kikísérik a hívatlan vendéget a kapun. Aki gombát lop, azt sokáig megjegyzik.',
  ai: 'farmdog',
  family: 'dog',
  role: 'dog',
  model: 'assets/characters/farmdog.glb',
  scale: S,
  surface: 'flesh',
  footIK: false,
  deathFall: false,
  bodyLife: false,
  nonLethal: true, //    it never kills (the hero's HP floor 1) and is never killed (infiniteHp; 0 HP → beaten)
  height: +(0.95 * S).toFixed(3),
  radius: 0.34,
  length: +(1.55 * S).toFixed(3),
  turnDeg: 540,
  traits: Object.freeze({ low: true }),
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: sc([0, 0.6, -0.5]), b: sc([0, 0.56, 0.55]), r: 0.25 }),
    Object.freeze({ part: 'head', a: sc([0, 0.74, -0.82]), b: sc([0, 0.74, -0.82]), r: 0.16 }),
  ]),
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.4, westernesse: 1.0 }),
  hp: 90,
  stance: 15,
  poise: 10,
  xp: 0,
  move: Object.freeze({ walk: 1.5, combat: 3.6, charge: 7.5 }),
  senses: Object.freeze({
    smell: 18, //        upwind (the hero within ±60° of the wind's source, seen from the dog)
    smellDown: 6, //     across / down the wind [értelmezés]
    hearWalk: 6,
    hearSprint: 12,
    hearCombat: 12,
    crouch: 0.35, //     a crouching hero's noises × this
    sight: 12, //        [értelmezés] (the table gives smell and hearing only)
    sightHalfDeg: 55,
    crouchSight: 0.6, // a crouching hero is seen this much closer
    hiddenSmell: 0.5, // a hero in cover (tall grass, a hedge's foot, reeds): the scent carries less [értelmezés]
  }),
  wind: Object.freeze({ x: 1, z: 0 }), // the default wind (blowing TOWARDS +x) when the farm gives none [értelmezés]
  leash: Object.freeze({ dist: 60, margin: 1.5 }), // margin: how far past the farm's boundary it follows (m)
  herd: Object.freeze({ r: 3.6, spreadDeg: 40, barkEvery: Object.freeze([70, 150]), trot: 4.2 }),
  retreat: Object.freeze({ dist: Object.freeze([2.6, 3.6]), frames: 45, speed: 5 }),
  bark: Object.freeze({ S: 20, R: 30, range: 25 }),
  pin: Object.freeze({ S: 20, reach: 1.25, need: 2 }),
  escort: Object.freeze({ fade: 180, sit: 420, keepOut: 600 }),
  beaten: Object.freeze({ away: 3600 }),
  wander: Object.freeze({ r: 4, every: Object.freeze([240, 480]) }),
  death: Object.freeze({ despawn: 360, sink: 90 }),
  bands: Object.freeze({ think: 18 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/wolf/wolf.json' }), // the wolf bank pitched up (placeholder)
  clips: Object.freeze({ flinch: 'wolf_hit_l', flinchLeft: 'wolf_hit_l', flinchRight: 'wolf_hit_r', death: 'wolf_death', broken: 'hit_knockdown' }),
  attacks: Object.freeze({
    // #2 "Lábba kapás": 24 / 5 / 26 (TERV 20 → the fast telegraph minimum), 12 + the walk slowed by 40 % for 60 f,
    // poise 25, 1.2 m, parryable. A + R = 31 → fast. Telegraph: the ears back, a growl.
    bite: Object.freeze({
      S: 24, A: 5, R: 26, dmg: 12, poise: 25, staminaDmg: 20, reach: 1.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.7, blade: 0.4, radius: 0.14, pivotY: 0.4, crouch: 0.4,
      slow: Object.freeze({ frames: 60, factor: 0.6 }), arc: arc({ kind: 'thrust', pitch: -14, len: 0.32 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [24, 22], [29, 28], [55, 80]]) }),
    }),
    // #3 "Ledöntés (ugrás)": 30 / 6 / 34, 0 damage, poise 100 → the hero thrown on his back for 120 f (no roll-out
    // before); a 3 m spring; parryable / blockable / rollable. A + R = 40 → medium. Telegraph: 24 f crouched, the hind
    // legs gathered, then the spring.
    jump: Object.freeze({
      S: 30, A: 6, R: 34, dmg: 0, poise: 100, staminaDmg: 80, reach: 1.2, range: 3.4, minRange: 1.8, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'blunt', step: 2.6, stepFrom: 24, blade: 0.5, radius: 0.2, pivotY: 0.66, react: 'knockdown', down: 120, crouch: 1, crouchFrames: 24,
      cooldown: 240, arc: arc({ kind: 'thrust', pitch: -10, len: 0.4 }),
      clip: Object.freeze({ name: 'wolf_jump', from: 24, warp: Object.freeze([[0, 0], [6, 12], [16, 34], [46, 55]]) }),
    }),
  }),
});
