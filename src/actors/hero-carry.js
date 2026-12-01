// W-10d: the hero's shouldered carry and its blends (pure data + one function; no three.js, so the node QA reads it).
//
// The user (2026-11-18): the two-handed sword was "held low in front — put it on the shoulder". In the two-handed grip
// the sword and the mace rest on the right shoulder (twohand_shoulder_*; tools/animedit/gen/hero-attack-specs-w17b.mjs
// SHOULDER), the greatsword was already shouldered (gs_hold_carry, W-17b). From there an attack clip's frame 0 (its
// low "ready" pose) is ~150° of blade turn away: the standard 3 f blend into an attack would whip the blade down and
// back up in 50 ms. So an attack started from the shouldered carry blends in over more frames — the blend lands on
// the clip's wind-up (the clip time runs from 0 as always: the S / A / R timing, the hitbox, the hitstop, the events
// and the damage are the combat's and do not change) — and the return to the carry blends a little longer too.
// Display only: the simulation never reads the animated pose.

/** The main-weapon classes whose carry is on the shoulder in the two-handed grip (the staff is carried across the body). */
export const SHOULDER_CLASSES = Object.freeze({ sword: true, mace: true, greatsword: true });

/**
 * Blend frames. in: an attack from the shouldered carry blends over clamp(S − lead, min, max) frames (sword light 1
 * S 18 → 8 f; a 12 f stomp → 6 f; a 6 f stance counter → the standard 3 f): it always ends ≥ 6 f before the strike
 * (the trail starts at S − 2). out: back from an action to the shouldered carry (the standard is 6 f).
 */
export const SHOULDER_BLEND = Object.freeze({ inMin: 3, inMax: 8, inLead: 6, out: 10 });

/** True when the fighter carries its main weapon on the shoulder (two-handed sword / mace, the greatsword). */
export function shoulderCarry(f) {
  return !!(f && f.twoHand && f.main && SHOULDER_CLASSES[f.main.class]);
}

/** The blend-in frames of an attack clip with startup S from the shouldered carry. */
export function shoulderBlendIn(S) {
  const s = Number.isFinite(S) ? S : 0;
  return Math.max(SHOULDER_BLEND.inMin, Math.min(SHOULDER_BLEND.inMax, Math.round(s) - SHOULDER_BLEND.inLead));
}
