// The procedural weapon hitbox of the capsule dummy (TERV 4.1/10, 4.4 "Ív"; W-06). Until the hero clips of W-08b
// exist, the blade (base–tip segment) is computed from the frames row's `arc` and the weapon's reach / blade length,
// as a function of the active-phase time τ ∈ [0, A]. The clips later only replace the SHAPE (a bone-driven sampler,
// see `setBladeSource` in actions.js); every timing stays in src/data/frames.js.
//
// Character space (the W-04 convention): x = the character's left, y up, z forward; actor yaw 0 faces +z, + turns
// left (= Object3D.rotation.y). World = toWorldXZ(x, z, yaw) + the actor's feet point.
//
// The blade lies on a ray from the shoulder pivot: tip = pivot + dir · reach, base = pivot + dir · (reach − blade).
//   diagonal / horizontal: dir = cos θ · forward + sin θ · lateral, lateral = (side · cos p, sin p, 0) with
//     side = −1 (start on the right) / +1 (start on the left), p = the plane tilt; θ runs +deg/2 → −deg/2, so the
//     swing starts high on its side and ends low on the other (a horizontal arc: p = 0).
//   vertical: dir = (0, sin e, cos e), the elevation e runs from → to (degrees).
//   thrust: dir = (0, sin pitch, cos pitch), the tip extends from reach − len to reach.
// Active-phase progress u = 1 − (1 − τ/A)² (ease-out): the blade arrives fast and a target straight in front is met
// in the first active frame, as in the TERV 4.9 timeline (contact on f18 = S).

const D2R = Math.PI / 180;

/** Active-phase progress for τ ∈ [0, A]. */
export function arcProgress(tau, A) {
  const x = A > 0 ? Math.min(1, Math.max(0, tau / A)) : 1;
  const k = 1 - x;
  return 1 - k * k;
}

/**
 * The blade in character space at progress u ∈ [0, 1] of the arc. geom = { reach, blade, pivotY, pivotSide }.
 * Writes base to out[o..o+2], tip to out[o+3..o+5].
 */
export function bladeLocal(arc, geom, u, out, o = 0) {
  let dx = 0;
  let dy = 0;
  let dz = 1;
  let tipR = geom.reach;
  switch (arc.kind) {
    case 'diagonal':
    case 'horizontal': {
      const half = (arc.deg * D2R) / 2;
      const th = half - arc.deg * D2R * u;
      const p = (arc.plane || 0) * D2R;
      const side = arc.from === 'left' ? 1 : -1;
      const c = Math.cos(th);
      const s = Math.sin(th);
      dx = s * side * Math.cos(p);
      dy = s * Math.sin(p);
      dz = c;
      break;
    }
    case 'vertical': {
      const e = (arc.from + (arc.to - arc.from) * u) * D2R;
      dx = 0;
      dy = Math.sin(e);
      dz = Math.cos(e);
      break;
    }
    case 'thrust': {
      const e = (arc.pitch || 0) * D2R;
      dy = Math.sin(e);
      dz = Math.cos(e);
      tipR = geom.reach - (arc.len || 0.5) * (1 - u);
      break;
    }
    default:
      throw new Error(`hitbox: unknown arc kind ${arc.kind}`);
  }
  const baseR = Math.max(0, tipR - geom.blade);
  const px = geom.pivotSide || 0;
  const py = geom.pivotY;
  out[o] = px + dx * baseR;
  out[o + 1] = py + dy * baseR;
  out[o + 2] = dz * baseR;
  out[o + 3] = px + dx * tipR;
  out[o + 4] = py + dy * tipR;
  out[o + 5] = dz * tipR;
  return out;
}

/** Character-space point → world (actor feet point + yaw). Writes into out { x, y, z }. */
export function localToWorld(actor, lx, ly, lz, out) {
  const c = Math.cos(actor.yaw);
  const s = Math.sin(actor.yaw);
  out.x = actor.x + lx * c + lz * s;
  out.y = actor.y + ly;
  out.z = actor.z - lx * s + lz * c;
  return out;
}

const L6 = new Float64Array(6);

/**
 * The world blade of an attack at active time τ: base → outBase, tip → outTip ({ x, y, z }). The arc of the row
 * (or of the action), the geometry of the fighter's weapon.
 */
export function bladeWorld(actor, arc, geom, tau, A, outBase, outTip) {
  bladeLocal(arc, geom, arcProgress(tau, A), L6, 0);
  localToWorld(actor, L6[0], L6[1], L6[2], outBase);
  localToWorld(actor, L6[3], L6[4], L6[5], outTip);
}

/** The swing plane tilt of an arc in degrees (90 for vertical arcs and thrusts — they never catch on walls). */
export function arcPlaneDeg(arc) {
  if (arc.kind === 'diagonal' || arc.kind === 'horizontal') return arc.plane || 0;
  return 90;
}
