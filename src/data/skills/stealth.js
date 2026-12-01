// W-34a: hiding and the ambush ("les-szúrás", TERV-2 1.3; the hidden-in-grass silhouette TERV-2 1.2 rule 4). Data for
// src/combat/ambush.js and the brain's concealment hook (src/actors/ai/brain.js).
//
//   cover kinds    where a crouched hero is HIDDEN: tall grass, a hedge's foot, reeds, a ditch (an area registers its
//                  cover shapes: combat/ambush.js registerCover). Each kind: `reveal` — within this many metres an
//                  enemy's eyes still find him (the hedge hides better than grass); `clip` — the ambush variant the
//                  backstab from that cover plays (the user, 2026-11-20: "sövény hátbaszúrásnak így legyen
//                  animációja" — the hedge one bursts through the gap, the grass / reeds one rises out of the crouch).
//   rules          hidden = crouched AND inside a cover AND not attacking / sprinting / rolling, moving at most the
//                  crouch walk. Being hidden makes an UNAWARE enemy's sight miss the hero beyond `reveal` m (hearing
//                  keeps the game's crouch factor); an enemy already fighting (alert / combat) is not fooled.
//   ambush         the target has not noticed the hero (fighter.unaware) AND the hero was hidden within the last
//                  `window` frames before the press → the backstab becomes the ambush: MV × 1.25 (sword 2.88, dagger
//                  3.68 — TERV-2 1.3), from up to `reach` m (the cover variant's lunge closes it) and within ±`backDeg`
//                  of the target's back. Never on a boss, the Rider, a troll (`noAmbush` ids / def.boss).
//   daze           after an ambush the victim's group raises the alarm `dazeDelay` frames late (TERV-2 1.3: "20 f-ig a
//                  csapat zavart (3 s késve riaszt)" — [értelmezés] the 20 f is the window in which the band would
//                  have been alerted by the blow, the 3 s the delay it gets instead).
export const COVER = Object.freeze({
  grass: Object.freeze({ reveal: 2.2, clip: 'rise' }),
  reeds: Object.freeze({ reveal: 2.2, clip: 'rise' }),
  ditch: Object.freeze({ reveal: 1.8, clip: 'rise' }),
  hedge: Object.freeze({ reveal: 1.6, clip: 'hedge' }),
  // W-34h: the smoke cloud of thrSmoke and the shadow meld (stlShadowMeld) — no own clip, the hero rises from the crouch
  smoke: Object.freeze({ reveal: 1.2, clip: 'rise' }),
  meld: Object.freeze({ reveal: 1.2, clip: 'rise' }),
});

export const STEALTH = Object.freeze({
  window: 30,
  mult: 1.25,
  backDeg: 70,
  reach: Object.freeze({ rise: 1.6, hedge: 2.4 }),
  dazeWindow: 20,
  dazeDelay: 180,
  noAmbush: Object.freeze(['rider', 'troll', 'stone-troll', 'boss']),
  /** The darkened silhouette of the hidden hero (src/fx/xray.js second instance): a deep slate, half opaque. */
  silhouette: Object.freeze({ colour: 0x1c2430, opacity: 0.62 }),
});

// ------------------------------------------------------------------------------------------------- W-34h
// W-34h (TERV-2b 3.7 #35–37, 3.4 #20–21): the stealth arts ("lopakodó-fogások", the ONE stealth slot — keyboard H,
// pad d-pad down held), the decoy stone's lure (the AI side of 'combat:noise') and the smoke's hide volume. Runtime:
// src/combat/stealth-arts.js; the brain's hooks: src/actors/ai/brain.js; the levels: src/progression/stealth.js.
//
//   STEALTH_ARTS[id]   cost (focus) · S / A / R (frames: the startup, the effect, the recovery) · cd (frames) ·
//                      lv [I, II, III] — the level rows (merged over the base: the numbers II / III change)
//     stlShadowMeld    "Árnyékba olvadás": only when NO enemy sees the hero (no "!": no brain in alert / combat with its
//                      eyes on him) — for `frames` the hero counts as HIDDEN in the open too, crouched (he may move at
//                      the crouch walk); II 2 s; III an ambush out of the meld gives +30 focus back
//     stlSilentStep    "Néma léptek": for `frames` the sprint makes no noise (the brain's sprint hearing 0) and the crouch
//                      walk is as fast as the walk; II 7 s; III no 30 f hiding window is needed for the ambush
//     stlTrack         "Nyomolvasás": the hero kneels (30 f), then for `frames` every enemy within `r` shows its outline
//                      (through grass, hedges, fog), its facing (a faint cone on the ground) and its fresh footprints;
//                      II 35 m; III the Rider's track from 60 m (the "déli kém" on the map: W-61). KO-06 +4 m.
//   LURE               the decoy stone (thrStone noise 8 m): an UNAWARE enemy (idle / returning / patrolling) within the
//                      noise's radius turns to it, walks there (walk pace) and searches for `frames` from the noise (6 s,
//                      TERV-2b 3.4), then goes home; it stays unaware (an ambush on its back works). II / III of the
//                      stone (crebain, the spy) wait for those enemies (W-41).
//   SMOKE              thrSmoke's cloud: radius 4 m, 6 s (II 8 s); inside it no enemy sees and nothing is seen through it
//                      (a sight line crossing the disc is cut, any AI state); the hero crouched inside is HIDDEN (cover
//                      'smoke'); an enemy that loses the hero into the smoke holds and searches instead of pressing on;
//                      III: an enemy inside coughs once (stance −20).
export const STEALTH_ARTS = Object.freeze({
  stlShadowMeld: Object.freeze({ id: 'stlShadowMeld', cost: 40, S: 12, A: 90, R: 8, cd: 60, frames: 90, reveal: 1.2, lv: Object.freeze([null, Object.freeze({ frames: 120, A: 120 }), Object.freeze({ ambushFocus: 30 })]) }),
  stlSilentStep: Object.freeze({ id: 'stlSilentStep', cost: 20, S: 6, A: 300, R: 0, cd: 60, frames: 300, lv: Object.freeze([null, Object.freeze({ frames: 420, A: 420 }), Object.freeze({ noWindow: true })]) }),
  stlTrack: Object.freeze({ id: 'stlTrack', cost: 0, S: 30, A: 480, R: 0, cd: 1200, frames: 480, r: 25, lv: Object.freeze([null, Object.freeze({ r: 35 }), Object.freeze({ riderR: 60 })]) }),
});
export const STEALTH_ART_IDS = Object.freeze(Object.keys(STEALTH_ARTS));
/** The arts a ranger knows from the start (TERV-2b 3.7: "kezdő"); the meld comes from the M07 root hollow (TAN-04). */
export const STEALTH_START = Object.freeze(['stlSilentStep', 'stlTrack']);

export const LURE = Object.freeze({
  frames: 360, //     6 s of looking / searching from the noise (TERV-2b 3.4)
  arrive: 1.1, //     m: it stops this close to the noise point and looks around
  look: 0.9, //       rad: the look-around sweep's half angle
  lookPeriod: 150, // frames of one look-around sweep
  speed: 1.25, //     × the type's walk: it hurries a little
});

export const SMOKE = Object.freeze({
  r: 4, //            m (TERV-2b 3.4: 4 m-es füstfelhő)
  h: 3.2, //          m: the cloud's height (a sight line over it is not cut)
  frames: 360, //     6 s (II 8 s)
  framesII: 480,
  cough: 20, //       III: the stance an enemy inside loses once
  reveal: 1.2, //     m: the hiding distance of the 'smoke' cover
  hold: 20, //        f: an enemy that lost the hero into the smoke this long holds and searches
  max: 4, //          the cloud pool
});

/** The talents' stealth numbers of TERV-2b 2.4 (the readers: brain.js, stealth-arts.js, ambush.js). */
export const STEALTH_TALENTS = Object.freeze({
  rehideWindow: 120, // KO-15: les-szúrás után 2 s-on belül rejtekbe gurulva az ellenfelek elvesztenek
  grassHealPct: 0.5, // H-5: %/s (out of combat, in tall grass)
  outOfCombat: 480, //  frames without a fight that count as "out of combat" (the focus's 8 s)
  quietSeen: 30, //     H-6: the hero was hidden within this many frames before the throw
});
