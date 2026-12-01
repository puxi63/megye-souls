// Small allocation-free math for the camera (no three.js, so the whole rig runs in node unit tests).
// Conventions follow three.js: y up, a camera looks along its local −Z; yaw is the rotation about +Y (yaw 0 looks
// along −Z), pitch about the local +X (positive = looking up), roll about the local −Z axis (Euler order YXZ).
// Quaternions are { x, y, z, w } objects.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Wraps an angle (radians) into (−π, π]. */
export function wrapAngle(a) {
  a %= 2 * Math.PI;
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Forward direction (unit) of yaw / pitch (radians) into out { x, y, z }. */
export function forwardOf(yaw, pitch, out) {
  const cp = Math.cos(pitch);
  out.x = -Math.sin(yaw) * cp;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * cp;
  return out;
}

/** Right direction (unit, horizontal) of a yaw. */
export function rightOf(yaw, out) {
  out.x = Math.cos(yaw);
  out.y = 0;
  out.z = -Math.sin(yaw);
  return out;
}

/** Yaw (radians) that looks along the horizontal direction (dx, dz). */
export const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

/** Quaternion of Euler (pitch about X, yaw about Y, roll about Z) in order YXZ, as three.js Euler 'YXZ'. */
export function quatFromYPR(yaw, pitch, roll, q) {
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2);
  const c2 = Math.cos(yaw / 2), s2 = Math.sin(yaw / 2);
  const c3 = Math.cos(roll / 2), s3 = Math.sin(roll / 2);
  q.x = s1 * c2 * c3 + c1 * s2 * s3;
  q.y = c1 * s2 * c3 - s1 * c2 * s3;
  q.z = c1 * c2 * s3 - s1 * s2 * c3;
  q.w = c1 * c2 * c3 + s1 * s2 * s3;
  return q;
}

/** q = a · b (apply b first, then a). Safe when q aliases a or b. */
export function quatMul(a, b, q) {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  q.x = ax * bw + aw * bx + ay * bz - az * by;
  q.y = ay * bw + aw * by + az * bx - ax * bz;
  q.z = az * bw + aw * bz + ax * by - ay * bx;
  q.w = aw * bw - ax * bx - ay * by - az * bz;
  return q;
}

/** Rotation of `angle` radians about the unit axis (ax, ay, az). */
export function quatAxisAngle(ax, ay, az, angle, q) {
  const s = Math.sin(angle / 2);
  q.x = ax * s;
  q.y = ay * s;
  q.z = az * s;
  q.w = Math.cos(angle / 2);
  return q;
}

/** The shortest rotation taking unit vector a onto unit vector b (as three.js Quaternion.setFromUnitVectors). */
export function quatFromUnitVectors(a, b, q) {
  let r = a.x * b.x + a.y * b.y + a.z * b.z + 1;
  if (r < 1e-8) {
    r = 0;
    if (Math.abs(a.x) > Math.abs(a.z)) {
      q.x = -a.y; q.y = a.x; q.z = 0; q.w = r;
    } else {
      q.x = 0; q.y = -a.z; q.z = a.y; q.w = r;
    }
  } else {
    q.x = a.y * b.z - a.z * b.y;
    q.y = a.z * b.x - a.x * b.z;
    q.z = a.x * b.y - a.y * b.x;
    q.w = r;
  }
  const l = Math.hypot(q.x, q.y, q.z, q.w);
  q.x /= l; q.y /= l; q.z /= l; q.w /= l;
  return q;
}

/** Conjugate (inverse of a unit quaternion). */
export function quatConj(a, q) {
  q.x = -a.x; q.y = -a.y; q.z = -a.z; q.w = a.w;
  return q;
}

/** v' = q · v (rotates the vector v in place into out). */
export function rotateVec(q, v, out) {
  const x = v.x, y = v.y, z = v.z;
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out.x = x + qw * tx + qy * tz - qz * ty;
  out.y = y + qw * ty + qz * tx - qx * tz;
  out.z = z + qw * tz + qx * ty - qy * tx;
  return out;
}

/** Normalised lerp of quaternions along the short arc (render interpolation of nearby poses). */
export function quatNlerp(a, b, t, q) {
  const d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const s = d < 0 ? -1 : 1;
  q.x = a.x + (s * b.x - a.x) * t;
  q.y = a.y + (s * b.y - a.y) * t;
  q.z = a.z + (s * b.z - a.z) * t;
  q.w = a.w + (s * b.w - a.w) * t;
  const l = Math.hypot(q.x, q.y, q.z, q.w);
  q.x /= l; q.y /= l; q.z /= l; q.w /= l;
  return q;
}

/**
 * Projects world point p through a camera (position c, orientation q, vertical fov degrees, aspect) to NDC.
 * out { x, y (−1..1 on screen), z (view depth, > 0 in front), ok (in front of the camera) }.
 */
const _pv = { x: 0, y: 0, z: 0 };
const _qi = { x: 0, y: 0, z: 0, w: 1 };
export function projectNdc(p, c, q, fovDeg, aspect, out) {
  _pv.x = p.x - c.x; _pv.y = p.y - c.y; _pv.z = p.z - c.z;
  rotateVec(quatConj(q, _qi), _pv, _pv);
  const depth = -_pv.z;
  out.z = depth;
  out.ok = depth > 1e-4;
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const d = out.ok ? depth : Math.max(Math.abs(depth), 1e-4);
  out.x = _pv.x / (d * t * aspect);
  out.y = _pv.y / (d * t);
  return out;
}

/**
 * Deterministic 1D gradient (Perlin) noise in [−1, 1] (roughly), seeded per channel. Smooth, zero at integers.
 */
export function perlin1(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = grad(i, seed);
  const g1 = grad(i + 1, seed);
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return 2 * ((1 - u) * g0 * f + u * g1 * (f - 1));
}

function grad(i, seed) {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h / 0xffffffff) * 2 - 1;
}
