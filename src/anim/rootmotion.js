// Root motion (TERV 7.5/7: "gyökér-mozgás a kapszula-vezérlőn át"; GM 3.3). The animator puts the per-step delta
// of the base layer's root track into anim.rootDelta (character space: x = the character's left, z = forward, yaw
// in radians, + = turn left). These helpers turn it into world space and feed the physics capsule, so collisions,
// steps and slopes apply to animation-driven movement exactly like to stick-driven movement.
//
// Yaw convention: an actor's yaw 0 faces +z (the model's forward), + turns left — the same as Object3D.rotation.y.
// (src/phys/hurtbox.js fromTransform() uses yaw 0 = facing −z: pass yaw + Math.PI there.)

/** Character-space vector (x left, z forward) → world (x, z) for an actor yaw; into out[0..1]. */
export function toWorldXZ(x, z, yaw, out) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out[0] = x * c + z * s;
  out[1] = -x * s + z * c;
  return out;
}

/** World (x, z) → character space for an actor yaw; into out[0..1]. */
export function toLocalXZ(x, z, yaw, out) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out[0] = x * c - z * s;
  out[1] = x * s + z * c;
  return out;
}

const W = new Float64Array(2);

/**
 * Applies the animator's root delta of this step to an actor { yaw } and its physics body (src/phys: setMove before
 * STEP_ORDER.phys). Without a body the actor's x/z are moved directly. `extra` (world x, z) adds stick movement.
 * Returns the world delta [dx, dz] (shared array).
 */
export function applyRootMotion(anim, actor, body = null, extraX = 0, extraZ = 0) {
  const d = anim.rootDelta;
  actor.yaw += d.yaw;
  toWorldXZ(d.x, d.z, actor.yaw, W);
  W[0] += extraX;
  W[1] += extraZ;
  if (body) body.setMove(W[0], W[1]);
  else {
    actor.x += W[0];
    actor.z += W[1];
  }
  return W;
}

/**
 * The lock-on "magnet" of TERV 4.1/9: the forward step of an attack scales ×min…×max so the weapon tip stops at the
 * target's hurtbox edge + 0.1 m, never past the target. step = the clip's forward root travel (Lép), reach = the
 * weapon reach from the root at the end of the step, dist = horizontal distance to the target centre, radius = its
 * hurtbox radius. Returns the scale for anim.rootScale (1 when the target is outside step + reach + 0.5 m).
 */
export function magnetScale({ step, reach, dist, radius = 0.35, min = 0.5, max = 1.6 }) {
  if (step <= 1e-4) return 1;
  if (dist > step + reach + 0.5) return 1;
  const want = dist - radius - 0.1 - reach + step;
  const k = want / step;
  // never step through the target: the root may not pass its surface
  const through = (dist - radius) / step;
  return Math.max(min, Math.min(max, k, through));
}

/** Total root travel of a clip [x, z, yawDeg] (one cycle for a loop). */
export function clipRootTotal(clip) {
  return clip.rootTotal.slice();
}
