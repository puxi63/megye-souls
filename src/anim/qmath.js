// Small allocation-free quaternion / vector math on plain arrays and Float32Array slots (TERV 7.5/7). The animation
// runtime keeps poses in flat typed arrays, so it does not go through three.js objects on the hot path; the same
// module runs in node (tools/retarget, qa/anim) and in the browser.
//
// Conventions: quaternions are [x, y, z, w]; Euler angles are in DEGREES, order 'XYZ' as in three.js (the matrix is
// Rx · Ry · Rz, i.e. the Z turn is applied first). Functions taking (out, oi, …) write 4 or 3 numbers at offset oi.

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

/** Euler XYZ (degrees) → quaternion, written to out[oi..oi+3]. Same result as THREE.Quaternion.setFromEuler(XYZ). */
export function quatFromEulerDeg(out, oi, ex, ey, ez) {
  const c1 = Math.cos((ex * DEG) / 2);
  const c2 = Math.cos((ey * DEG) / 2);
  const c3 = Math.cos((ez * DEG) / 2);
  const s1 = Math.sin((ex * DEG) / 2);
  const s2 = Math.sin((ey * DEG) / 2);
  const s3 = Math.sin((ez * DEG) / 2);
  out[oi] = s1 * c2 * c3 + c1 * s2 * s3;
  out[oi + 1] = c1 * s2 * c3 - s1 * c2 * s3;
  out[oi + 2] = c1 * c2 * s3 + s1 * s2 * c3;
  out[oi + 3] = c1 * c2 * c3 - s1 * s2 * s3;
  return out;
}

/** Quaternion → Euler XYZ in degrees (three.js Euler.setFromRotationMatrix, order XYZ), into out[0..2]. */
export function eulerDegFromQuat(out, q, qi = 0) {
  const x = q[qi];
  const y = q[qi + 1];
  const z = q[qi + 2];
  const w = q[qi + 3];
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - z * w);
  const m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z);
  const m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w);
  const m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  let ex;
  let ez;
  if (Math.abs(m13) < 0.9999999) {
    ex = Math.atan2(-m23, m33);
    ez = Math.atan2(-m12, m11);
  } else {
    ex = Math.atan2(m32, m22);
    ez = 0;
  }
  out[0] = ex * RAD;
  out[1] = ey * RAD;
  out[2] = ez * RAD;
  return out;
}

export function quatSet(out, oi, x, y, z, w) {
  out[oi] = x;
  out[oi + 1] = y;
  out[oi + 2] = z;
  out[oi + 3] = w;
  return out;
}

export function quatCopy(out, oi, a, ai) {
  out[oi] = a[ai];
  out[oi + 1] = a[ai + 1];
  out[oi + 2] = a[ai + 2];
  out[oi + 3] = a[ai + 3];
  return out;
}

/** out = a · b (apply b first, then a). out may alias a or b. */
export function quatMul(out, oi, a, ai, b, bi) {
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  const bx = b[bi];
  const by = b[bi + 1];
  const bz = b[bi + 2];
  const bw = b[bi + 3];
  out[oi] = ax * bw + aw * bx + ay * bz - az * by;
  out[oi + 1] = ay * bw + aw * by + az * bx - ax * bz;
  out[oi + 2] = az * bw + aw * bz + ax * by - ay * bx;
  out[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

/** out = conjugate(a) (the inverse of a unit quaternion). */
export function quatInv(out, oi, a, ai) {
  out[oi] = -a[ai];
  out[oi + 1] = -a[ai + 1];
  out[oi + 2] = -a[ai + 2];
  out[oi + 3] = a[ai + 3];
  return out;
}

export function quatNormalize(out, oi) {
  const l = Math.hypot(out[oi], out[oi + 1], out[oi + 2], out[oi + 3]) || 1;
  out[oi] /= l;
  out[oi + 1] /= l;
  out[oi + 2] /= l;
  out[oi + 3] /= l;
  return out;
}

export function quatDot(a, ai, b, bi) {
  return a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3];
}

/** Spherical interpolation out = slerp(a, b, t) along the short arc. out may alias a or b. */
export function quatSlerp(out, oi, a, ai, b, bi, t) {
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  let bx = b[bi];
  let by = b[bi + 1];
  let bz = b[bi + 2];
  let bw = b[bi + 3];
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let k0;
  let k1;
  if (cos > 0.9995) {
    k0 = 1 - t;
    k1 = t;
  } else {
    const th = Math.acos(cos);
    const s = Math.sin(th);
    k0 = Math.sin((1 - t) * th) / s;
    k1 = Math.sin(t * th) / s;
  }
  out[oi] = ax * k0 + bx * k1;
  out[oi + 1] = ay * k0 + by * k1;
  out[oi + 2] = az * k0 + bz * k1;
  out[oi + 3] = aw * k0 + bw * k1;
  if (cos > 0.9995) quatNormalize(out, oi);
  return out;
}

/** Normalized lerp along the short arc: cheap blending of poses (weights accumulate; normalize at the end). */
export function quatNlerp(out, oi, a, ai, b, bi, t) {
  const s = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -t : t;
  const u = 1 - t;
  out[oi] = a[ai] * u + b[bi] * s;
  out[oi + 1] = a[ai + 1] * u + b[bi + 1] * s;
  out[oi + 2] = a[ai + 2] * u + b[bi + 2] * s;
  out[oi + 3] = a[ai + 3] * u + b[bi + 3] * s;
  return quatNormalize(out, oi);
}

/** Quaternion from a unit axis and an angle in radians. */
export function quatAxisAngle(out, oi, ax, ay, az, rad) {
  const s = Math.sin(rad / 2);
  out[oi] = ax * s;
  out[oi + 1] = ay * s;
  out[oi + 2] = az * s;
  out[oi + 3] = Math.cos(rad / 2);
  return out;
}

/** Shortest rotation taking unit vector a to unit vector b. */
export function quatFromUnitVectors(out, oi, a, ai, b, bi) {
  let r = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + 1;
  let x;
  let y;
  let z;
  if (r < 1e-7) {
    r = 0;
    if (Math.abs(a[ai]) > Math.abs(a[ai + 2])) {
      x = -a[ai + 1];
      y = a[ai];
      z = 0;
    } else {
      x = 0;
      y = -a[ai + 2];
      z = a[ai + 1];
    }
  } else {
    x = a[ai + 1] * b[bi + 2] - a[ai + 2] * b[bi + 1];
    y = a[ai + 2] * b[bi] - a[ai] * b[bi + 2];
    z = a[ai] * b[bi + 1] - a[ai + 1] * b[bi];
  }
  out[oi] = x;
  out[oi + 1] = y;
  out[oi + 2] = z;
  out[oi + 3] = r;
  return quatNormalize(out, oi);
}

/** Rotates vector v (3 numbers at vi) by unit quaternion q; result to out[oi..oi+2]. out may alias v. */
export function vecRotate(out, oi, q, qi, v, vi) {
  const qx = q[qi];
  const qy = q[qi + 1];
  const qz = q[qi + 2];
  const qw = q[qi + 3];
  const vx = v[vi];
  const vy = v[vi + 1];
  const vz = v[vi + 2];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out[oi] = vx + qw * tx + qy * tz - qz * ty;
  out[oi + 1] = vy + qw * ty + qz * tx - qx * tz;
  out[oi + 2] = vz + qw * tz + qx * ty - qy * tx;
  return out;
}

/** Angle in degrees between two unit quaternions (the rotation taking a to b). */
export function quatAngleDeg(a, ai, b, bi) {
  const d = Math.min(1, Math.abs(quatDot(a, ai, b, bi)));
  return 2 * Math.acos(d) * RAD;
}

/** Quaternion from an orthonormal basis given as three column vectors (x axis, y axis, z axis). */
export function quatFromBasis(out, oi, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
  // Matrix columns: X = (xx, xy, xz), Y = (yx, yy, yz), Z = (zx, zy, zz) → m11 = xx, m12 = yx, m13 = zx, …
  const m11 = xx;
  const m12 = yx;
  const m13 = zx;
  const m21 = xy;
  const m22 = yy;
  const m23 = zy;
  const m31 = xz;
  const m32 = yz;
  const m33 = zz;
  const tr = m11 + m22 + m33;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    out[oi + 3] = 0.25 / s;
    out[oi] = (m32 - m23) * s;
    out[oi + 1] = (m13 - m31) * s;
    out[oi + 2] = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    out[oi + 3] = (m32 - m23) / s;
    out[oi] = 0.25 * s;
    out[oi + 1] = (m12 + m21) / s;
    out[oi + 2] = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    out[oi + 3] = (m13 - m31) / s;
    out[oi] = (m12 + m21) / s;
    out[oi + 1] = 0.25 * s;
    out[oi + 2] = (m23 + m32) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    out[oi + 3] = (m21 - m12) / s;
    out[oi] = (m13 + m31) / s;
    out[oi + 1] = (m23 + m32) / s;
    out[oi + 2] = 0.25 * s;
  }
  return quatNormalize(out, oi);
}

/**
 * Swing-twist decomposition: the twist of q about the unit axis (ax, ay, az), written to out (a quaternion).
 * Returns the signed twist angle in radians.
 */
export function quatTwist(out, oi, q, qi, ax, ay, az) {
  const p = q[qi] * ax + q[qi + 1] * ay + q[qi + 2] * az;
  let tx = ax * p;
  let ty = ay * p;
  let tz = az * p;
  let tw = q[qi + 3];
  const l = Math.hypot(tx, ty, tz, tw);
  if (l < 1e-9) {
    tx = 0;
    ty = 0;
    tz = 0;
    tw = 1;
  } else {
    tx /= l;
    ty /= l;
    tz /= l;
    tw /= l;
  }
  out[oi] = tx;
  out[oi + 1] = ty;
  out[oi + 2] = tz;
  out[oi + 3] = tw;
  let ang = 2 * Math.atan2(Math.hypot(tx, ty, tz), tw);
  if (tx * ax + ty * ay + tz * az < 0) ang = -ang;
  if (ang > Math.PI) ang -= 2 * Math.PI;
  if (ang < -Math.PI) ang += 2 * Math.PI;
  return ang;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
