// targetTraits — the hook enemy data uses to change combat rules without touching src/combat/** (TERV 8.1, JK-37):
//   low        a target lower than 0.6 m (the crawling hand): the hitbox extension of JK-13 / TERV 4.8 applies, and the
//              lock point is the capsule centre (W-07 reads `low` from the lock-on target);
//   stompable  while `flipped` (on its back, 40 f — W-15 sets fighter.flipped) a light attack above it is a critical
//              stomp, instant kill (TERV 4.6).
// Enemy data sets them: `export default { …, traits: { low: true, stompable: true } }` (src/data/enemies/<type>.js).
import { lowTarget } from '../data/frames.js';

const NONE = Object.freeze({ low: false, stompable: false });

/** The traits of a fighter (or of a lock-on target that has one). */
export function targetTraits(f) {
  if (!f) return NONE;
  return f.traits || NONE;
}

/** Is this target low (JK-13)? The trait, or a height under 0.6 m. */
export function isLow(f) {
  if (!f) return false;
  if (f.traits?.low) return true;
  const h = f.height ?? f.actor?.height ?? 1.85;
  return h < lowTarget.maxHeight;
}

/** Can a stomp critical be done on this target now? */
export function isStompable(f) {
  return !!(f && f.traits?.stompable && f.flipped && f.alive);
}

/** Normalises a traits object of enemy data (unknown keys are kept, for later hooks). */
export function makeTraits(t = {}) {
  return Object.freeze({ low: !!t.low, stompable: !!t.stompable, ...t });
}
