// The boss of the slice: the barrow-wight of the great barrow (TERV 6.8; W-24a: the intro and phase 0 "Ének", W-24b:
// phases 1–2, the transition, the cracks, the banishing). Canon basis (FR I/7–8): a tall dark figure against the stars,
// the cold grasp, the song from under the ground, the sword laid over the victims' necks, the crawling hand; the barrow,
// the fight and the sunlight mechanics are [interpretation]. NOT the wight of Frodo's barrow and not the barrow of the
// last prince of Cardolan (D-10) — the UI names it only descriptively ("a nagy halom buckamanója").
// Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check `attacks`).
//
// W-24a: `attacks` is still empty — the boss does not fight in the intro (a scripted puppet, src/actors/ai/bosswight.js)
// and is absent in phase 0 (only its voice and its crawling hands: src/areas/barrow-downs/boss.js). W-24b adds the
// rows A1–A7 / B1–B3 of TERV 6.8 here.
//
// Fields beyond the combat schema (read by src/actors/ai/bosswight.js and src/areas/barrow-downs/boss.js):
//   intro     the one-time intro (≤ 8 s, skippable): where the figure stands, the frame timeline, the skip
//   phase0    "Ének" (90 s timer): the chant's sleep, the three crawling hands (max. 2 at once), the victims' sword,
//             the light going out, the restart (2 s), the gear pickup (60 f) — every number of TERV 6.8 0. fázis
//   room      the small grave chamber of Z13 (map metres: x east, y north; world z = −y) — the kit's layout
//             (src/world/barrowkit.js z13: 'z13-small', the three corner holes, the victims and their sword)
//   eyes      the two cold eye lights (TERV 6.8 Látvány: #e6f3ff, emissive 2.5)
const pt = (x, y) => Object.freeze([x, y]);

export default Object.freeze({
  id: 'boss',
  hu: 'a nagy halom buckamanója',
  ai: 'bosswight',
  boss: true,
  model: 'assets/characters/bosswight.glb',
  surface: 'undead',
  footIK: false, // it glides: the hem never touches the ground (as the wight's)
  hp: 2600,
  stance: 110,
  poise: 90,
  height: 2.6,
  radius: 0.5,
  turnDeg: 180,
  res: Object.freeze({ slash: 0.75, pierce: 0.75, blunt: 0.75, fire: 1.0, westernesse: 1.5 }),
  lightShock: true,
  move: Object.freeze({ walk: 1.2, combat: 1.4, charge: 2.6 }),
  // the wight's capsules × 2.6 / 2.2 (TERV 6.8: wider shroud)
  hurtbox: Object.freeze([
    Object.freeze({ part: 'legs', a: [0, 0.4, 0], b: [0, 1.18, 0], r: 0.38 }),
    Object.freeze({ part: 'torso', a: [0, 1.36, 0], b: [0, 1.96, 0], r: 0.44 }),
    Object.freeze({ part: 'head', a: [0, 2.34, -0.04], b: [0, 2.34, -0.04], r: 0.21 }),
    Object.freeze({ part: 'arm_l', a: [-0.36, 2.0, 0], b: [-0.57, 1.24, -0.14], r: 0.12 }),
    Object.freeze({ part: 'arm_r', a: [0.36, 2.0, 0], b: [0.57, 1.24, -0.14], r: 0.12 }),
  ]),
  // W-24b: A1 two-hit sword, A2 cold grasp, A3 cold sweep, A4 fog melt, A5 false memory, A6 the cross-sword slam,
  // A7 a crawling hand; phase 2: B1–B3 (TERV 6.8 tables)
  attacks: Object.freeze({}),
  // TERV 6.8 "Bevezetés (egyszer, ≤ 8 s, átugorható)": at night, stepping into the forecourt — the wight on the barrow
  // top against the stars, the chains jingle, the camera turns to it, it comes down, the cold grasp (SB-09), black,
  // waking in the small grave chamber. Frames from the trigger (60 Hz); the whole intro ends by `end` (≤ 480).
  intro: Object.freeze({
    trigger: Object.freeze({ at: pt(254, 432), r: 5.5 }), // the forecourt's centre (TERV 3.2 Z13 "Elfogás-pont")
    stand: Object.freeze({ at: pt(270.5, 432), heading: 270, lift: 0.0 }), // on the barrow's crest over the facade
    stopBefore: 1.7, //  the glide ends this far in front of the hero (m)
    jingleEvery: 40,
    standUntil: 60, //   the camera turns, the figure stands against the stars
    descend: Object.freeze([60, 220]), // the glide down to the hero
    grasp: Object.freeze([220, 280]), //  the cold grasp; the hero hangs from the hand from `held`
    held: 232,
    black: Object.freeze([250, 300]), //  the fade to black
    wake: 300, //        behind the black: the hero is put into the chamber, lying (the 'asleep' stagger: 150 f)
    unveil: Object.freeze([340, 400]), // the black lifts while he lies; the getup clip at 300 + 104
    end: 450, //         control back (= 300 + the 150 f asleep stagger)
    skipFrom: 20, //     a press of E / Y, jump or roll after this frame skips it
    skipBlack: 10, //    the skip's fade
    passiveRadius: 30, // the enemies around the forecourt stand still meanwhile
  }),
  // TERV 6.8 "0. fázis „Ének” (90 s időzítő)" + 4.7 (the sleep meter) + 976 (boss phase 0: asleep 300 f)
  phase0: Object.freeze({
    timer: 5400, //                90 s
    swordBelow: 1800, //           the hilt sword falls only when the timer is < 30 s
    sleepStand: 0.3, //            the chant: sleep +0.3 / f standing, +0.15 / f moving (TERV 6.8 #2)
    sleepMove: 0.15,
    moveSpeed: 0.35, //            [interpretation] "moving" = faster than this (m/s) or in any action (attack, roll …)
    asleep: 300, //                a sleep in phase 0 lasts 300 f (TERV 4.7 table, Álom: "boss 0. fázis: 300 f")
    chantPause: 360, //            every arm cut down: the chant breaks for 6 s
    hpCutPerArm: 0.05, //          … and the boss's starting HP −5 % (max. −15 %) — W-24b reads flags.bossHpCut
    hpCutMax: 0.15,
    arms: Object.freeze({
      total: 3, maxAlive: 2, //    3 crawling hands from the corner holes, at most 2 at once
      order: Object.freeze(['nw', 'se', 'ne']), // the far hole first (the hero wakes on the east side)
      tunnelAt: Object.freeze([150, 540]), // the first two start crawling in the holes at these frames (2.5 s, 9 s)
      thirdAfter: 120, //          the third: this long after one of the first two was cut down (and ≥ 20 s)
      thirdFrom: 1200,
      path: 8, //                  "8 m, 0,5 m/s": the whole crawl — first inside the tunnel (heard, a faint glow at
      speed: 0.5, //               the hole), then across the floor to the hilt [interpretation: the 6 × 5 m room]
      notice: 2.2, //              the hero this close (or a blow) → it fights instead of crawling on
      giveUp: 4.8, //              … and goes back to the hilt when the hero is farther than this for `giveUpFrames`
      giveUpFrames: 120,
      grip: 0.45, //               at the hilt when its palm is this close to the grip point
      lift: 45, //                 the sword's lift before the blow (the telegraph: a cold blade rising, a rising whine)
    }),
    lightOut: 60, //               the 3rd arm cut down → 60 f of darkness, the voice calls from the great chamber
    restartFade: 120, //           a death in phase 0: phase 0 starts again after a 2 s fade
    gear: 60, //                   picking up the gear: a 60 f interaction (vulnerable)
    brittle: 20, //                picking up the brittle sword beside the hero
    pickupRadius: 1.25,
    timeoutBlack: 90, //           the timer ran out: asleep 300 f, then black, waking in the antechamber
  }),
  room: Object.freeze({
    box: Object.freeze({ x0: 285.5, x1: 291.5, y0: 442.5, y1: 447.5, floor: 56 }),
    holes: Object.freeze({ nw: pt(285.85, 446.9), ne: pt(291.15, 446.9), se: pt(291.15, 443.1) }),
    holeMouth: Object.freeze({ nw: pt(285.1, 446.9), ne: pt(291.9, 446.9), se: pt(291.9, 443.1) }),
    hilt: pt(288.35, 446.05), //   the north end of the sword over the victims' necks (kit: sword at 288.35, 445.0, 2 m)
    hiltApproach: pt(288.35, 446.55),
    blade: Object.freeze({ at: pt(288.35, 445.0), len: 2.0, h: 0.26 }),
    victims: Object.freeze([Object.freeze({ id: 'a', neck: pt(288.3, 444.3) }), Object.freeze({ id: 'b', neck: pt(288.3, 445.7) })]),
    wake: Object.freeze({ at: pt(290.7, 445.0), heading: 270 }), // TERV 3.4: the gear is 4.5 m away (SW corner)
    brittle: Object.freeze({ at: pt(290.7, 444.25), heading: 90 }), // "mellette a törékeny ősi kard" (a runtime prop)
    gear: pt(286.2, 443.2), //     the kit's gear pile in the SW corner
    passage: Object.freeze({ x0: 287.3, x1: 289.7, y: 442.35 }), // the mist curtain over the passage in phase 0
    fogWall: Object.freeze({ x: 291.8, y0: 430.8, y1: 433.2 }), //  the fog wall into the great chamber
    stone: pt(288.5, 432), //      the antechamber's standing stone (the restart point of phases 1–2, W-24b)
    afterTimeout: Object.freeze({ at: pt(288.5, 433.4), heading: 0 }), // waking in the antechamber
    hall: pt(301, 432), //         where the voice calls from
  }),
  eyes: Object.freeze({ color: 0xe6f3ff, base: 2.5, glow: 9.0, radius: 0.016, l: [0.045, 0.07, 0.108], r: [-0.045, 0.07, 0.108] }),
  clips: Object.freeze({ flinch: 'hit_front', broken: 'hit_head', death: 'wight_banish', idle: null }),
  deathFall: false,
  // the Hungarian lines of the encounter (lore-checked by qa/boss/boss.mjs; src/areas/barrow-downs/boss.js shows them)
  text: Object.freeze({
    name: 'A nagy halom buckamanója',
    skip: 'E / Y: Átugrás',
    wake: 'Hideg kőlapon ébredsz, fehér halotti ruhában. A föld alól ének szól.',
    brittle: 'Felvenni: törékeny ősi kard',
    gear: 'Felszerelés felvétele',
    gearTaken: 'Visszavetted a felszerelésed.',
    interrupted: 'Megzavartak — a felszerelés a sarokban maradt.',
    armHeard: 'Kaparás a falban…',
    armCut: 'Az ének elakad.',
    hilt: 'Egy kar a kard markolatán!',
    below30: 'Fogy az idő — a kard bármikor lesújthat!',
    victim: 'A kard lesújtott — az egyik utazó meghalt.',
    lightOut: 'Kialszik a fény. A nagy kamrából hang szólít.',
    timeout: 'Az ének elnyom… mindkét utazó odaveszett.',
    wokeAnte: 'Az előkamrában ébredsz.',
    restart: 'Az ének újra kezdődik.',
    timer: 'Ének',
  }),

  // the sound of each cue (assets/audio/sfx/boss/boss.json, tools/animedit/gen/boss-sfx.mjs): [id, gain dB]
  cues: Object.freeze({
    chain: ['bs_chain', -6], grasp: ['bs_grasp', -2], chant: ['bs_chant', -4], chantBreak: ['bs_chant_break', -4],
    scrape: ['bs_scrape', -8], emerge: ['bs_emerge', -6], hilt: ['bs_hilt', -6], lift: ['bs_lift', -3], strike: ['bs_strike', -1],
    snuff: ['bs_snuff', -2], call: ['bs_call', -3],
  }),
});
