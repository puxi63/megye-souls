// W-34f (TERV-2b 3.1 / 3.2 / 3.5 / 3.8): the FOCUS resource, the empowered ("erősített") variants of the weapon arts,
// the finishers (`fin*`) and the art levels I–III — the numbers. This file is the authority; src/combat/focus.js runs
// them, src/data/frames.js merges the empowered / finisher rows into its class tables (so the clips, the data-lint and
// the timeline see them as every other row). Pure data: no imports from src/combat (frames.js imports this file).
//
// The focus (TERV-2b 3.1): 0 … max (100; TU-01 +10, TU-11 +50), a thin gold bar under the stamina (#d9b860, notches of
// 25). It lives only on a hero that has it (`fighter.focus`, the Shire campaign) — the Barrow-downs hero has none, its
// numbers stay bit-identical.
//
// Empowering (3.1 "Erősítés"): the art STARTS AT ONCE on the press (no delay for the plain art); if its button is still
// held on the art's `holdFrames`-th frame and the focus covers the cost, the running action turns into the empowered
// row in place (its startup is the plain one + 6 f — the TERV's "+6 f"; the clip continues from that frame, the weapon
// flashes gold for 6 f). The invocations the same on their cast (cost 60).

/** TERV-2b 3.1: the focus gains and losses (points), the decay, the caps. */
export const FOCUS = Object.freeze({
  max: 100,
  gain: Object.freeze({
    light: 4, //          a light blow landed (PE-10 +1)
    heavy: 8, //          a heavy / charged / guard counter / an art (a `heavy` row)
    parry: 20, //         a successful parry (PJ-10 +5)
    crit: 30, //          a riposte / backstab / ambush
    stanceBreak: 15, //   the blow broke the target's stance
    nearMiss: 10, //      "hajszál-gurulás": an enemy blow active on the hero during the roll's f1–10
    kill: 6, //           the blow killed
    throwHit: 0, //       a thrown knife landed (IJ-10 +2)
    momentum: 0, //       PE-07's boosted blow (+6 by the talent)
  }),
  hitTaken: -10, //       a blow taken (not a blocked one)
  outOfCombat: 480, //    8 s without a combat event → the decay starts
  decayPerS: 5, //        TU-02 −1 → 4 / s; TU-11 none
  nearMissFrames: Object.freeze([1, 10]), // the roll frames of the near miss
  nearMissSlack: 0.6, //  m beyond the enemy row's reach
  invBoostFrames: 300, // H-3: ×2 for 5 s after an invocation
  toChargeHold: 40, //    TU-04: the invocation button held 40 f …
  toChargeCost: 100, //   … 100 focus → 1 charge …
  toChargePerRest: 2, //  … at most twice between two rests
  notch: 25,
  color: '#d9b860',
});

/** TERV-2b 3.1: the empowering (hold, costs, the startup add, the flash). */
export const EMPOWER = Object.freeze({
  holdFrames: 10, //  the button still held on this frame of the action
  artCost: 40, //     PE-12 −10 → 30
  invCost: 60,
  startupAdd: 6,
  flashFrames: 6,
});

// ------------------------------------------------------------------------------------------------- empowered arts
// `EMP_SPEC[key]` — what the empowered variant of an art changes (TERV-2b 3.2 "Erősített (fókusz 40)"); the row itself
// is made by empoweredRow(base, key) (frames.js), named `<key>Emp`. Extra row fields read by src/combat/focus.js /
// resolve.js (documented there):
//   pierce { n, mul }   the blow goes through `n` targets, the n-th × mul (the 1st full)
//   archerFlinch f      a hit archer always flinches this long
//   mirror              (the stance) the window catches the unparryable blows too (never a boss)
//   shadow { dist, behind, from, to }  (the side step) a step behind the target, then the backstab
//   followUp key        (the knee strike) a 2nd blow row starts right after the active frames
//   wall { frames, reach, halfDeg }    (the keep-away thrust) the point held: every foe stepping into the cone is hit
//   rush { dist, from, to }            (the bash) the capsule charges forward over these frames, hitting on the way
//   flee f              (the flame sweep) the beasts hit flee this long
//   fireSecond          (the pack sweep) the 2nd turn burns with a lit torch in the left hand
// The data-lint rules hold for every row (HS by the formula; a long active phase drops RC — only the free phase ends it).
export const EMP_SPEC = Object.freeze({
  // 1 — átütő döfés: through 2 targets (the 2nd × 0.7), an archer flinches; the blade reaches 1 m deeper [értelmezés]
  artRangerThrust: Object.freeze({ hu: 'átütő döfés', set: Object.freeze({ reach: 2.6, pierce: Object.freeze({ n: 2, mul: 0.7 }), archerFlinch: 30 }) }),
  // 2 — tükör-állás: a 45 f window (f4–49), the unparryable blows too (not a boss's)
  stance: Object.freeze({ hu: 'tükör-állás', stance: true, set: Object.freeze({ hold: 51, from: 4, to: 49, mirror: true }) }),
  // 3 — árnyék-lépés: a 2.4 m step behind the target (f10–20, i-frames f2–22), then the backstab (not a boss)
  sideStep: Object.freeze({ hu: 'árnyék-lépés', set: Object.freeze({ step: 0, iframes: Object.freeze([2, 22]), shadow: Object.freeze({ dist: 2.4, behind: 0.9, from: 10, to: 20, range: 3.6 }) }) }),
  // 4 — kés-zápor: 5 knives in 40°, the knives do not run out
  artKnifeFan: Object.freeze({ hu: 'kés-zápor', set: Object.freeze({ throw: Object.freeze({ item: 'thrKnife', n: 5, fanDeg: 40, free: true }) }) }),
  // 5 — föld-rengető: a 2 m ring, poise 100 on every target
  shieldBreaker: Object.freeze({ hu: 'föld-rengető', set: Object.freeze({ ring: 2.0, poiseHit: 100 }) }),
  // 6 — hegyhasító: after the downswing a 2nd blow (40 / 6 / 40, MV 1.6)
  kneeStrike: Object.freeze({ hu: 'hegyhasító', set: Object.freeze({ followUp: 'kneeStrikeEmp2' }) }),
  // 7 — forgószél: 2 turns (A 28), the 2nd burns with a torch in the left hand
  artPackSweep: Object.freeze({ hu: 'forgószél', set: Object.freeze({ A: 28, hits: 2, fireSecond: true, arc: Object.freeze({ kind: 'horizontal', deg: 720, plane: 0, from: 'right' }), armor: Object.freeze({ from: 8, to: 66, poise: 40 }), RC: undefined }) }),
  // 8 — lándzsafal: the point held 2 s — every foe that steps in is stabbed and shoved
  artKeepAway: Object.freeze({ hu: 'lándzsafal', set: Object.freeze({ R: 142, RC: undefined, wall: Object.freeze({ frames: 114, reach: 3.0, halfDeg: 25 }) }) }),
  // 9 — kettős söprés: 360°, topples every small target
  artStaffSweep: Object.freeze({ hu: 'kettős söprés', set: Object.freeze({ arc: Object.freeze({ kind: 'horizontal', deg: 360, plane: 0, from: 'right' }) }) }),
  // 10 — lángkör: 360°, wolves / wargs flee 3 s
  flameSweep: Object.freeze({ hu: 'lángkör', set: Object.freeze({ arc: Object.freeze({ kind: 'horizontal', deg: 360, plane: 0, from: 'left' }), flee: 180 }) }),
  // 12 — roham: a 4 m charge behind the shield, every target on the way toppled
  bash: Object.freeze({ hu: 'roham', set: Object.freeze({ A: 16, R: 24, RC: undefined, step: 0, rush: Object.freeze({ dist: 4.0, from: 8, to: 36 }), topple: true, poiseHit: 100 }) }),
});

/** 11 — visszavágó hárítás: the parry itself (LT held) deals this much stance to the parried attacker. */
export const EMP_PARRY = Object.freeze({ hu: 'visszavágó hárítás', stance: 40 });

/** The 2nd blow of "hegyhasító" (TERV-2b 3.2 #6: 40 / 6 / 40, MV 1.6) — the stance [értelmezés] 24. */
export const KNEE_SECOND = Object.freeze({ S: 40, A: 6, R: 40, stam: 0, stance: 24, MV: 1.6, step: 0.6 });

const hitstopOf = (stance) => Math.max(2, Math.min(12, Math.round(2 + 0.4 * stance)));

/** The empowered row of an art (frozen): the base + 6 f startup + the spec's fields; `art` / `ability` kept, `emp` = key. */
export function empoweredRow(base, key) {
  const spec = EMP_SPEC[key];
  if (!base || !spec) return null;
  const o = { ...base, ...spec.set, emp: key, empHu: spec.hu };
  if (spec.stance) return Object.freeze(o); // the stance row: hold / window (not an attack row)
  o.S = base.S + EMPOWER.startupAdd;
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  if (o.armor && base.armor && !spec.set.armor) o.armor = Object.freeze({ ...base.armor, to: base.armor.to + EMPOWER.startupAdd });
  return Object.freeze(o);
}

/** The 2nd blow row of "hegyhasító" from the knee strike's row. */
export function kneeSecondRow(base) {
  return Object.freeze({ ...base, ...KNEE_SECOND, HS: hitstopOf(KNEE_SECOND.stance), RC: undefined, armor: undefined, breakBelow: undefined, emp: 'kneeStrike', empHu: EMP_SPEC.kneeStrike.hu, followUp: undefined, ability: 'kneeStrike', second: true });
}

// ------------------------------------------------------------------------------------------------- finishers
/**
 * TERV-2b 3.8: the finishers — automatic by condition, the hero invulnerable throughout (a critical, TERV 4.6).
 *   finRangerRiposte  a riposte with FULL focus (≥ 100): 100 focus, +12 f, MV × 1.5 over the riposte; the other men /
 *                     orcs within 4 m falter 60 f
 *   finKneel          a stance-broken BIG target (troll, warg leader, big orc, orc chief, the tollman; the heavy
 *                     maul-ruffian as the tollman's stand-in [értelmezés]): 50 focus, 120 f, MV 4.0
 *   finThrowFinish    the throw press with a stance-broken (or pinned) target within 8 m and a knife in the stock:
 *                     30 focus + 1 knife, 30 f, the knife's AP × 3.0
 */
export const FINISHERS = Object.freeze({
  finRangerRiposte: Object.freeze({ hu: 'Kósza-riposzt', cost: 100, need: 100, addR: 12, mvMul: 1.5, dread: Object.freeze({ r: 4, frames: 60 }) }),
  finKneel: Object.freeze({ hu: 'Térdre kényszerítés', cost: 50, S: 56, A: 2, R: 62, MV: 4.0 }),
  finThrowFinish: Object.freeze({ hu: 'Kés a résbe', cost: 30, knives: 1, range: 8, S: 16, A: 2, R: 12, MV: 3.0, release: 10 }),
});

/** The big targets of finKneel (enemy sheet ids / families); W-41d: + drover-maul (the brigand-maul's outfit twin) —
 * src/actors/drover/camp.js also reads it: a big sleeper's coup de grâce is a backstab, not an instant kill. */
export const BIG_TARGETS = Object.freeze(['orc-big', 'orc-chief', 'brigand-maul', 'drover-maul', 'tollman', 'drover-boss', 'hill-troll', 'stone-troll', 'troll', 'troll-tower', 'warg-leader', 'wolf-white-leader', 'warg-grey-leader']);

/** The finisher rows of a weapon class table (frames.js): from its riposte. */
export function finisherRows(riposte) {
  const R = FINISHERS.finRangerRiposte;
  const K = FINISHERS.finKneel;
  return {
    finRangerRiposte: Object.freeze({ ...riposte, R: riposte.R + R.addR, MV: Math.round(riposte.MV * R.mvMul * 1000) / 1000, fin: 'finRangerRiposte' }),
    finKneel: Object.freeze({ ...riposte, S: K.S, A: K.A, R: K.R, MV: K.MV, fin: 'finKneel' }),
  };
}

/** The thrown finisher (frames.js `thrown.finThrowFinish`): a critical at range — the knife leaves at `release`. */
export const finThrowFinish = Object.freeze({
  S: FINISHERS.finThrowFinish.S, A: FINISHERS.finThrowFinish.A, R: FINISHERS.finThrowFinish.R, stam: 0, MV: FINISHERS.finThrowFinish.MV, HS: 14,
  crit: 'finThrowFinish', type: 'pierce', feel: 'critical', release: FINISHERS.finThrowFinish.release, fin: 'finThrowFinish',
});

// ------------------------------------------------------------------------------------------------- art levels
/**
 * TERV-2b 3.2: the II / III levels of the arts — the numeric changes only (what a row field can carry); the rest is
 * listed as open in NOTES-W34f. Level = the save's `combat.artLevels[key]` (1 by default) + PE-12 (+1), max III.
 * The level row keeps the base row's name (its clip), merged once and cached (src/combat/focus.js artRowOf).
 */
// W-34g (TERV-2b 3.2 III, the mechanical ones): `second` the 2nd thrust in the chain window (artRangerThrust: the art
// pressed again within `second.within` f of the active end — its own S / A / R / MV, no cooldown, the same clip);
// `sideBack` the side step's stab from the target's side / back counts as a backstab (× mul, +30 focus); `noBlock`
// the mace's guard break leaves the target unable to block this many more frames; `stanceVs` the greatsword's knee
// blow ×1.5 on a troll (the troll sheets come with W-51d); `shoveDaze` the shoved target does not attack for this
// many frames; `toppleOpen` the toppled target is open for a riposte (this many frames); `groundStrip` the flame
// sweep leaves a burning strip ahead ({ r, at, frames, every, dmg }: 10 per 20 f = 30 / s).
export const ART_LEVELS = Object.freeze({
  artRangerThrust: Object.freeze([null, Object.freeze({ step: 4.0, MV: 1.7 }), Object.freeze({ second: Object.freeze({ S: 16, A: 4, R: 28, MV: 1.2, within: 20 }) })]),
  stance: Object.freeze([null, Object.freeze({ to: 18 }), Object.freeze({ counterFocus: 20 })]),
  sideStep: Object.freeze([null, Object.freeze({ iframes: Object.freeze([2, 12]) }), Object.freeze({ sideBack: Object.freeze({ mul: 1.5, deg: 70 }) })]),
  artKnifeFan: Object.freeze([null, Object.freeze({ throw: Object.freeze({ item: 'thrKnife', n: 3, fanDeg: 15 }) }), Object.freeze({ throw: Object.freeze({ item: 'thrKnife', n: 4, fanDeg: 18 }), archerFlinch: 20 })]),
  shieldBreaker: Object.freeze([null, Object.freeze({ blockStamina: 4 }), Object.freeze({ noBlock: 60 })]),
  kneeStrike: Object.freeze([null, Object.freeze({ breakBelow: 0.35 }), Object.freeze({ stanceVs: Object.freeze({ troll: 1.5, 'stone-troll': 1.5, 'hill-troll': 1.5 }) })]),
  artPackSweep: Object.freeze([null, Object.freeze({ reach: 2.8 }), Object.freeze({ stanceVs: Object.freeze({ wolf: 1.4, 'wolf-leader': 1.4, warg: 1.4, 'orc-small': 1.4 }) })]),
  artKeepAway: Object.freeze([null, Object.freeze({ shove: Object.freeze({ dist: 2.2, frames: 16 }) }), Object.freeze({ shoveDaze: 40 })]),
  artStaffSweep: Object.freeze([null, Object.freeze({ reach: 2.6 }), Object.freeze({ toppleOpen: 90 })]),
  flameSweep: Object.freeze([null, Object.freeze({ arc: Object.freeze({ kind: 'horizontal', deg: 150, plane: 0, from: 'left' }) }), Object.freeze({ groundStrip: Object.freeze({ r: 1.2, at: 1.8, frames: 120, every: 20, dmg: 10 }) })]),
});
export const ART_LEVEL_MAX = 3;
/**
 * W-34h (coordinator: the shield's two arts of TERV-2b 3.2 #11–12, left out by W-34g): the parry and the shield bash
 * II / III — kept apart from ART_LEVELS (its ten keys are the weapon arts), read the same way (src/combat/focus.js
 * artRowOf, the save's `combat.artLevels`, the "Képesség-szintek" page). Row fields: `parryAdd` the parry's active
 * window + f (the total kept, as PJ-04), `parryFreeNext` after a successful parry the next parry costs no stamina,
 * `shove` the bash's push (1.2 → 1.6 m: knockback distance, frames), `bashDaze` the bash's stun (f) without PJ-08.
 */
export const SHIELD_ART_LEVELS = Object.freeze({
  artParry: Object.freeze([null, Object.freeze({ parryAdd: 2 }), Object.freeze({ parryFreeNext: true })]),
  artShieldBash: Object.freeze([null, Object.freeze({ shove: Object.freeze({ dist: 1.6, frames: 14 }) }), Object.freeze({ bashDaze: 20 })]),
});
/** W-34g (TERV-2b 3.1): the tanulság of an art's step — I → II 2, II → III 4 + the master (the smith). */
export const ART_COST = Object.freeze([0, 2, 4]);
export const ART_MASTER = 'smith';
