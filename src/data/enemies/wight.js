// The barrow-wight (TERV 6.5; night elite E-30 / E-31) — W-08c: the four core moves for the sandbox (#1 cold grasp,
// #2 old sword two-hit, #3 cold sweep, #5 melting into the fog). W-22 completes it (#4 chant, #6 crawling arm,
// #7 false memory, #8 quenching the light, patrol, fog behaviour, torch reaction, fading and returning).
// Canon (FR I/7–8): a tall dark figure like a shadow against the stars; two cold eyes lit by a pale, remote light; a
// grip stronger and colder than iron; rings on cold fingers, gold chains. Everything else is [interpretation] of TERV.
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/wight.js):
//   attacks.<row>.step     forward step of the row (m; the combat's JK-16 step + magnet, enemy max × 1.3)
//   attacks.<row>.cold     cold build-up of the hit (TERV 4.7; the meter itself comes with W-22 — emitted as an event)
//   attacks.sword2.delay   [min, max] extra startup frames of the delayed second cut (the row's S is the undelayed one)
//   grabHold               the hold after a connected grasp (not an attack row: no S / A / R)
//   fogMelt                move #5 (not an attack row): frames of melting, travelling unseen, re-forming
//   senses, leash, weights, ranges, cues: the AI's own numbers
//   W-22: chant, summon, memory, quench (#4 / #6 / #7 / #8 — actions without a hitbox), torch, patrol, fog, banish,
//         deathFall, noGo, weights.special (see each table below)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'wight',
  hu: 'buckamanó',
  ai: 'wight',
  model: 'assets/characters/wight.glb',
  footIK: false, // it glides: the hem never touches the grass
  hp: 900,
  stance: 80,
  poise: 60,
  height: 2.2,
  radius: 0.4,
  turnDeg: 200,
  res: Object.freeze({ slash: 0.7, pierce: 0.7, blunt: 0.7, fire: 1.0, westernesse: 1.5 }),
  lightShock: true, // W-17c (TERV 4.4): the torch's flame sweep shocks it for 30 f (src/combat/resolve.js)
  move: Object.freeze({ walk: 1.4, combat: 1.4, charge: 2.6 }),
  // TERV 6.5: torso r 0.35, head r 0.18, arm capsules r 0.10 (root space, feet point, facing −z)
  hurtbox: Object.freeze([
    Object.freeze({ part: 'legs', a: [0, 0.35, 0], b: [0, 1.0, 0], r: 0.3 }),
    Object.freeze({ part: 'torso', a: [0, 1.15, 0], b: [0, 1.66, 0], r: 0.35 }),
    Object.freeze({ part: 'head', a: [0, 1.98, -0.03], b: [0, 1.98, -0.03], r: 0.18 }),
    Object.freeze({ part: 'arm_l', a: [-0.3, 1.7, 0], b: [-0.48, 1.05, -0.12], r: 0.1 }),
    Object.freeze({ part: 'arm_r', a: [0.3, 1.7, 0], b: [0.48, 1.05, -0.12], r: 0.1 }),
  ]),
  attacks: Object.freeze({
    // #1 Cold grasp: 38 / 8 / 40, 30 + cold 60, 2.0 m, tracking −12, NOT parryable; the eyes glow from f18 (= S − 20,
    // D-20), a chain jingle at f0, dark vapour on the hand. Missed: A + R = 48 → big (40 f to punish).
    grab: Object.freeze({
      S: 38, A: 8, R: 40, dmg: 30, poise: 0, staminaDmg: 0, reach: 2.0, track: 12, parry: false, cls: 'big', tele: 'grab', signal: 18,
      type: 'blunt', cold: 60, step: 0.9, blade: 0.55, radius: 0.16, unblockable: true, arc: arc({ kind: 'thrust', pitch: -9, len: 1.1 }),
    }),
    // #2 Old sword, two cuts: 30/6/18 → 30 (+0–24)/8/36, 70 / 95, 2.8 m, both parryable. A + R: 24 fast, 44 medium.
    sword1: Object.freeze({
      S: 30, A: 6, R: 18, dmg: 70, poise: 50, staminaDmg: 40, reach: 2.8, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.6, blade: 1.35, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'right' }),
    }),
    sword2: Object.freeze({
      S: 30, A: 8, R: 36, dmg: 95, poise: 50, staminaDmg: 40, reach: 2.8, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'slash', step: 0.5, blade: 1.35, delay: Object.freeze([0, 24]), arc: arc({ kind: 'vertical', from: 78, to: -33 }),
    }),
    // #3 Cold sweep: 30 / 14 / 30, 45 + cold 25, a 90° cone of 4 m, not parryable (not a weapon) but blockable; a cold
    // sigh and vapour from f10 (= S − 20). A + R = 44 → medium.
    sweep: Object.freeze({
      S: 30, A: 14, R: 30, dmg: 45, poise: 25, staminaDmg: 20, reach: 4.0, track: 10, parry: false, cls: 'medium', tele: 'average', signal: 10,
      type: 'blunt', cold: 25, step: 0, blade: 3.3, radius: 0.3, blockable: true, arc: arc({ kind: 'horizontal', deg: 90, plane: 0, from: 'left' }),
    }),
  }),
  // The hold of a connected grasp (TERV 6.5 #1): 90 f; every button press takes 6 f off; one blow of a blade of
  // Westernesse breaks it at once (W-17c brings the dagger: a main weapon with `westernesse` / `breaksGrab`).
  grabHold: Object.freeze({
    frames: 90, perPress: 6, escapePresses: 3, //   ≥ 3 presses by the end: the hero tears free (else it is thrown down)
    holdDist: 0.95, pull: 0.09, //                   the victim is drawn to this distance, at most this far per step (m)
    recoil: 40, //                                   the wight's recovery after the hero tore free (= the missed grab's)
    throwRecovery: 30, //                            … after it threw the hero down (the hero is down for much longer)
    escapeReaction: 'short', throwReaction: 'knockdown',
  }),
  // #5 Melting into the fog: 40 / 20–60 / 30 → 2.5 m behind the hero, then #1 or #3; cooldown 12 s. A sudden silence
  // at f0 (−12 dB over 0.3 s — the wight's own jingle stops), one ring-chime at the place it will re-form 30 f before.
  fogMelt: Object.freeze({ melt: 40, travel: Object.freeze([20, 60]), appear: 30, behind: 2.5, ringLead: 30, cooldown: 720, minDist: 6, follow: Object.freeze(['grab', 'sweep']), goneFrom: 22, backAt: 14 }),
  // ---- W-22: the other four moves (actions without a hitbox: one row S = the whole move, A = 0, R = the recovery)
  // #4 The chant (TERV 6.5): 90 f channel / 120 f effect, a 12 m circle, sleep +0.8 / f; only from > 6 m. A deep song;
  // a fog wall grows on the circle's rim over 60 f. Broken by 2 hits, a torch raised within 4 m, 30 stance damage in the
  // channel (W-22 also: the Elbereth call / Bombadil's song, W-17d). [interpretation] The sleep works once the wall has
  // closed (channel f60) until the effect ends — a hero who stays inside the whole time falls asleep at f185; the wight
  // sings, rooted, through the effect too (it can be broken all along). Cooldown 15 s [interpretation].
  chant: Object.freeze({
    channel: 90, effect: 120, recovery: 20, radius: 12, sleepPerFrame: 0.8, wallRise: 60, sleepFrom: 60, minDist: 6, cooldown: 900,
    breakHits: 2, breakTorch: 4, breakStance: 30, broken: 40, breakSpells: Object.freeze(['elbereth-call', 'bombadil-song']),
  }),
  // #6 Sending out a crawling hand: max. 2, only within 15 m of a barrow, cooldown 20 s; "it lets its hand down to the
  // ground" (S 30) — the hand crawls off where its left hand touched the ground.
  summon: Object.freeze({ S: 30, recovery: 24, max: 2, barrowRadius: 15, cooldown: 1200, type: 'crawlhand', at: Object.freeze([0.45, 0.9]) }),
  // #7 False memory: 60 f channel → 2 shades (max. 3 alive), cooldown 30 s; a song fragment, the screen edge turns blue.
  // Then #2 (TERV combo 7 → 2). The shades form on the hero's flanks [interpretation].
  memory: Object.freeze({ S: 60, recovery: 20, count: 2, maxAlive: 3, cooldown: 1800, type: 'shade', ring: 3.2, sideDeg: 75 }),
  // #8 Quenching the light: only while a torch burns, cooldown 45 s; 45 f with both hands up (the lights flare up 3×),
  // then every torch within 15 m goes out for 300 f (W-17c snuffTorch); 45 f to punish after it.
  quench: Object.freeze({ S: 45, recovery: 45, radius: 15, out: 300, cooldown: 2700, flares: 3 }),
  // The torch (TERV 6.5 MI): in torchlight it comes no closer than 4 m → #5 or #4 (and #8 when that is ready)
  torch: Object.freeze({ keepAway: 4 }),
  // The night patrol (TERV 6.5 MI / 3.5): a spline at 0.8 m/s, a 3 s stop to listen every 20 s; in fog × 1.5.
  // The level (W-20c population.js) walks the wight from point to point through its 'return' — that walk takes this
  // speed too. Spawn option `patrol: { points: [[x, z] …], closed, speed, listenEveryS }` = its own spline (sandbox:
  // `&patrol=1`, a test loop round its spawn point).
  patrol: Object.freeze({ speed: 0.8, listenEvery: 1200, listenFor: 180, fogMul: 1.5, sample: 0.5 }),
  // Fog [interpretation]: the misty states (atmos weights.mist + the Z11 evening ≥ 0.5) — the wight moves × 1.5 and melts
  // into the fog sooner (its #5 cooldown × 1 / 1.5); its sight is not limited by the fog (TERV 6.5 Észlelés).
  fog: Object.freeze({ on: 0.5, meltCooldownMul: 1 / 1.5, awayMeltWeight: 75 }),
  // D-11 (the great evils of the canon cannot be killed): the 900 "HP" are its resolve — at 0 it is BANISHED, not
  // killed: 90 f unravelling (a shriek going into the ground, the shroud turns to mist; the progression's drops give the
  // 3 gold rings), no corpse, no physical fall. It returns the next night until its barrow's treasure is scattered
  // (spawn option `returns`: true / false / a world flag name — E-30: 'treasureScattered'; E-31 always returns).
  banish: Object.freeze({ frames: 90, sink: 0.6, clip: 'wight_banish', untilFlag: 'treasureScattered' }),
  deathFall: false, // W-10b's physical fall is not for its banishing (the jolt / stumble / knockdown fall stay)
  // TERV 6.5 Leash: "it never steps on Bombadil's land (the Z01 hill crest)" — world x / z (map y → −z), radius m
  noGo: Object.freeze([Object.freeze({ id: 'Z01', x: 70, z: -45, r: 45 })]),
  combos: Object.freeze({ sweepAfterSwordWithin: 2.0 }),
  senses: Object.freeze({ sight: 18, halfDeg: 70, hearing: 12, alertFrames: 20 }),
  leash: 30,
  jingleEvery: 72, // the chain jingles every 1.2 s while it is out and about (heard from 30 m; no footsteps)
  // AI weights by distance band (TERV 6.8 phase 1 scaled to the four moves) [interpretation]
  weights: Object.freeze({
    close: Object.freeze({ sweep: 35, grab: 30, sword1: 35 }), //   within the grasp
    mid: Object.freeze({ sword1: 60, sweep: 40 }), //               within the sword
    far: Object.freeze({ sweep: 45, approach: 55 }), //             within the sweep only
    away: Object.freeze({ fogMelt: 50, approach: 50 }), //          beyond fogMelt.minDist
    // W-22 [interpretation]: the far moves, tried before the band pick when their cooldown is over and they apply
    //   chant (> 6 m) · memory (no shades of its own alive) · summon (near a barrow) · quench (a torch burns)
    special: Object.freeze({ chant: 22, memory: 14, summon: 16, quench: 70 }),
  }),
  eyes: Object.freeze({ color: 0xcfe8ff, base: 2.0, glow: 9.0, radius: 0.013, l: [0.038, 0.06, 0.09], r: [-0.038, 0.06, 0.09] }),
  clips: Object.freeze({ flinch: 'hit_front', broken: 'hit_head', death: 'wight_banish', idle: null }),
});
