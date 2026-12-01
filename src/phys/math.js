// Pure geometry kernels of the physics module (TERV 8.1 phys/, GM 4): no three.js, no allocation per call.
// Every function takes scalars and writes its results into a caller-owned Float64Array (`out`), so the kernels run in
// node unit tests and in the per-step hot path alike.
//
// Conventions: y is up; a capsule is the segment (a, b) inflated by r; a sphere is a capsule with a == b.

const EPS = 1e-12;

/** Collision categories of static colliders (bit flags) and the query masks built from them. */
export const CAT = Object.freeze({
  SOLID: 1, //        ordinary geometry: blocks actors, weapons, the camera and sight
  CAM_PASS: 2, //     `cameraTransparent` pillars of the boss chamber (TERV 4.8): block actors and weapons, not the camera
  THIN: 4, //         tagged thin columns (TERV 4.8): solid for everyone; the camera may treat them specially
  ACTOR_ONLY: 8, //   invisible blockers: actors only
});
export const MASK = Object.freeze({
  ACTOR: CAT.SOLID | CAT.CAM_PASS | CAT.THIN | CAT.ACTOR_ONLY,
  CAMERA: CAT.SOLID | CAT.THIN,
  WEAPON: CAT.SOLID | CAT.CAM_PASS | CAT.THIN,
  SIGHT: CAT.SOLID | CAT.CAM_PASS | CAT.THIN,
  ALL: 0xffff,
});

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Closest point on triangle (a, b, c) to point p (Ericson, Real-Time Collision Detection 5.1.5).
 * Writes the point to out[o..o+2]; returns the squared distance.
 */
export function closestPtPointTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out, o = 0) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax; qy = ay; qz = az;
  } else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      qx = bx; qy = by; qz = bz;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz;
      } else {
        const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          qx = cx; qy = cy; qz = cz;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qx = bx + w * (cx - bx); qy = by + w * (cy - by); qz = bz + w * (cz - bz);
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom;
              const w = vc * denom;
              qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w;
            }
          }
        }
      }
    }
  }
  out[o] = qx; out[o + 1] = qy; out[o + 2] = qz;
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Closest points of segments p1-q1 and p2-q2 (Ericson 5.1.9). Writes c1 to out[0..2], c2 to out[3..5],
 * s to out[6], t to out[7]; returns the squared distance.
 */
export function closestPtSegSeg(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z, out) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
  const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  if (a <= EPS && e <= EPS) {
    s = 0; t = 0;
  } else if (a <= EPS) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > EPS ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const c1x = p1x + d1x * s, c1y = p1y + d1y * s, c1z = p1z + d1z * s;
  const c2x = p2x + d2x * t, c2y = p2y + d2y * t, c2z = p2z + d2z * t;
  out[0] = c1x; out[1] = c1y; out[2] = c1z; out[3] = c2x; out[4] = c2y; out[5] = c2z; out[6] = s; out[7] = t;
  const dx = c1x - c2x, dy = c1y - c2y, dz = c1z - c2z;
  return dx * dx + dy * dy + dz * dz;
}

const _ss = new Float64Array(8);
const _pt = new Float64Array(3);

/**
 * Closest points between segment p-q and triangle (a, b, c), stored in a triangle record `tri` (see TriCache: 9
 * vertex floats then the unit normal at +9). Writes the triangle point to out[0..2], the segment point to out[3..5];
 * returns the distance (0 when the segment pierces the triangle; then both points are the piercing point).
 */
export function segTriDist(px, py, pz, qx, qy, qz, T, i, out) {
  const ax = T[i], ay = T[i + 1], az = T[i + 2];
  const bx = T[i + 3], by = T[i + 4], bz = T[i + 5];
  const cx = T[i + 6], cy = T[i + 7], cz = T[i + 8];
  const nx = T[i + 9], ny = T[i + 10], nz = T[i + 11];
  const dp = (px - ax) * nx + (py - ay) * ny + (pz - az) * nz;
  const dq = (qx - ax) * nx + (qy - ay) * ny + (qz - az) * nz;
  if (dp * dq < 0) {
    // The segment crosses the plane: is the crossing inside the triangle?
    const t = dp / (dp - dq);
    const ix = px + (qx - px) * t, iy = py + (qy - py) * t, iz = pz + (qz - pz) * t;
    if (closestPtPointTri(ix, iy, iz, ax, ay, az, bx, by, bz, cx, cy, cz, _pt, 0) < 1e-14) {
      out[0] = ix; out[1] = iy; out[2] = iz; out[3] = ix; out[4] = iy; out[5] = iz;
      return 0;
    }
  }
  let best = Infinity;
  // The segment against the three edges.
  for (let e = 0; e < 3; e++) {
    const o0 = i + e * 3;
    const o1 = i + ((e + 1) % 3) * 3;
    const d = closestPtSegSeg(T[o0], T[o0 + 1], T[o0 + 2], T[o1], T[o1 + 1], T[o1 + 2], px, py, pz, qx, qy, qz, _ss);
    if (d < best) {
      best = d;
      out[0] = _ss[0]; out[1] = _ss[1]; out[2] = _ss[2]; out[3] = _ss[3]; out[4] = _ss[4]; out[5] = _ss[5];
    }
  }
  // The two end points against the face.
  let d = closestPtPointTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, _pt, 0);
  if (d < best) {
    best = d;
    out[0] = _pt[0]; out[1] = _pt[1]; out[2] = _pt[2]; out[3] = px; out[4] = py; out[5] = pz;
  }
  d = closestPtPointTri(qx, qy, qz, ax, ay, az, bx, by, bz, cx, cy, cz, _pt, 0);
  if (d < best) {
    best = d;
    out[0] = _pt[0]; out[1] = _pt[1]; out[2] = _pt[2]; out[3] = qx; out[4] = qy; out[5] = qz;
  }
  return Math.sqrt(best);
}

/**
 * Ray (o + t·d, |d| = 1) against a capsule (pa, pb, r) — after Inigo Quilez's capIntersect. Returns the entry t,
 * 0 if o starts inside and moves deeper, -1 otherwise (also when starting inside but leaving). pa == pb: a sphere.
 */
export function rayCapsule(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, r) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const oax = ox - ax, oay = oy - ay, oaz = oz - az;
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * dx + bay * dy + baz * dz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = dx * oax + dy * oay + dz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  // Starting inside (or touching): a contact only if moving deeper; leaving or grazing is free.
  const s0 = baba > EPS ? clamp(baoa / baba, 0, 1) : 0;
  const ix = oax - bax * s0, iy = oay - bay * s0, iz = oaz - baz * s0;
  if (ix * ix + iy * iy + iz * iz <= r * r) return ix * dx + iy * dy + iz * dz < 0 ? 0 : -1;
  if (baba > EPS) {
    const a = baba - bard * bard;
    if (a > EPS) {
      const b = baba * rdoa - baoa * bard;
      const c = baba * oaoa - baoa * baoa - r * r * baba;
      const h = b * b - a * c;
      if (h < 0) return -1;
      const t = (-b - Math.sqrt(h)) / a;
      const y = baoa + t * bard;
      if (y > 0 && y < baba) return t >= 0 ? t : -1;
      // End caps.
      const ocx = y <= 0 ? oax : ox - bx, ocy = y <= 0 ? oay : oy - by, ocz = y <= 0 ? oaz : oz - bz;
      const b2 = dx * ocx + dy * ocy + dz * ocz;
      const c2 = ocx * ocx + ocy * ocy + ocz * ocz - r * r;
      const h2 = b2 * b2 - c2;
      if (h2 <= 0) return -1;
      const t2 = -b2 - Math.sqrt(h2);
      return t2 >= 0 ? t2 : -1;
    }
    // Parallel to the axis: only the caps can be entered first.
    const t1 = raySphere(ox, oy, oz, dx, dy, dz, ax, ay, az, r);
    const t2 = raySphere(ox, oy, oz, dx, dy, dz, bx, by, bz, r);
    if (t1 < 0) return t2;
    if (t2 < 0) return t1;
    return Math.min(t1, t2);
  }
  return raySphere(ox, oy, oz, dx, dy, dz, ax, ay, az, r);
}

/** Ray (|d| = 1) against a sphere: entry t; 0 inside and moving deeper; -1 miss or leaving. */
export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const ocx = ox - cx, ocy = oy - cy, ocz = oz - cz;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - r * r;
  const b = dx * ocx + dy * ocy + dz * ocz;
  if (c <= 0) return b < 0 ? 0 : -1;
  if (b >= 0) return -1;
  const h = b * b - c;
  if (h < 0) return -1;
  return -b - Math.sqrt(h);
}

/**
 * Ray (|d| = 1) against triangle record T[i] (two-sided, Möller–Trumbore). Returns t or -1.
 */
export function rayTri(ox, oy, oz, dx, dy, dz, T, i) {
  const ax = T[i], ay = T[i + 1], az = T[i + 2];
  const e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az;
  const e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -EPS && det < EPS) return -1;
  const inv = 1 / det;
  const tx = ox - ax, ty = oy - ay, tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t >= 0 ? t : -1;
}

/**
 * Sphere (radius r) moving along o + t·d (|d| = 1) against triangle record T[i] (two-sided): the exact time of first
 * contact — the face plane offset by r, the three edges as capsules (their caps are the vertices). Returns t
 * (0 = touching at the start and moving in) or -1; the contact normal (from the triangle towards the sphere centre) goes to
 * out[0..2].
 */
export function sphereCastTri(ox, oy, oz, dx, dy, dz, r, T, i, out) {
  // A hair under r: a sweep that only grazes (exactly r away, e.g. parallel to a wall) must not stop on round-off.
  r -= 1e-6;
  let best = -1;
  let nx = T[i + 9], ny = T[i + 10], nz = T[i + 11];
  const ax = T[i], ay = T[i + 1], az = T[i + 2];
  let d0 = (ox - ax) * nx + (oy - ay) * ny + (oz - az) * nz;
  if (d0 < 0) {
    nx = -nx; ny = -ny; nz = -nz; d0 = -d0;
  }
  const dn = dx * nx + dy * ny + dz * nz;
  // The face: the sphere touches the plane at t = (d0 - r) / -dn, the touch point must be inside the triangle.
  // Starting within r of the plane counts only when moving towards it (a grazing or receding sweep is free).
  let tf = -1;
  if (dn < -EPS) tf = d0 <= r ? 0 : (d0 - r) / -dn;
  if (tf >= 0) {
    const px = ox + dx * tf - nx * Math.min(r, d0), py = oy + dy * tf - ny * Math.min(r, d0), pz = oz + dz * tf - nz * Math.min(r, d0);
    if (closestPtPointTri(px, py, pz, ax, ay, az, T[i + 3], T[i + 4], T[i + 5], T[i + 6], T[i + 7], T[i + 8], _pt, 0) < 1e-10) {
      best = tf;
      out[0] = nx; out[1] = ny; out[2] = nz;
    }
  }
  if (best === 0) return 0;
  // The edges (and with their caps the vertices).
  for (let e = 0; e < 3; e++) {
    const o0 = i + e * 3;
    const o1 = i + ((e + 1) % 3) * 3;
    const t = rayCapsule(ox, oy, oz, dx, dy, dz, T[o0], T[o0 + 1], T[o0 + 2], T[o1], T[o1 + 1], T[o1 + 2], r);
    if (t >= 0 && (best < 0 || t < best)) {
      best = t;
      // Normal: from the closest edge point to the sphere centre at contact.
      const cx = ox + dx * t, cy = oy + dy * t, cz = oz + dz * t;
      const ex = T[o1] - T[o0], ey = T[o1 + 1] - T[o0 + 1], ez = T[o1 + 2] - T[o0 + 2];
      const ee = ex * ex + ey * ey + ez * ez;
      const s = ee > EPS ? clamp(((cx - T[o0]) * ex + (cy - T[o0 + 1]) * ey + (cz - T[o0 + 2]) * ez) / ee, 0, 1) : 0;
      let gx = cx - (T[o0] + ex * s), gy = cy - (T[o0 + 1] + ey * s), gz = cz - (T[o0 + 2] + ez * s);
      const gl = Math.hypot(gx, gy, gz);
      if (gl > EPS) {
        gx /= gl; gy /= gl; gz /= gl;
      } else {
        gx = nx; gy = ny; gz = nz;
      }
      out[0] = gx; out[1] = gy; out[2] = gz;
    }
  }
  return best;
}

/** Writes the unit face normal of triangle T[i] to T[i+9..11] and its AABB to T[i+12..17] (see TriCache). */
export function finishTri(T, i) {
  const e1x = T[i + 3] - T[i], e1y = T[i + 4] - T[i + 1], e1z = T[i + 5] - T[i + 2];
  const e2x = T[i + 6] - T[i], e2y = T[i + 7] - T[i + 1], e2z = T[i + 8] - T[i + 2];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz);
  if (l > EPS) {
    nx /= l; ny /= l; nz /= l;
  } else {
    nx = 0; ny = 1; nz = 0;
  }
  T[i + 9] = nx; T[i + 10] = ny; T[i + 11] = nz;
  T[i + 12] = Math.min(T[i], T[i + 3], T[i + 6]);
  T[i + 13] = Math.min(T[i + 1], T[i + 4], T[i + 7]);
  T[i + 14] = Math.min(T[i + 2], T[i + 5], T[i + 8]);
  T[i + 15] = Math.max(T[i], T[i + 3], T[i + 6]);
  T[i + 16] = Math.max(T[i + 1], T[i + 4], T[i + 7]);
  T[i + 17] = Math.max(T[i + 2], T[i + 5], T[i + 8]);
}

/** Floats per triangle record: 9 vertex coordinates, the unit normal (3), the AABB (6). */
export const TRI_STRIDE = 18;

/**
 * A growable list of triangle records gathered from the static colliders for one query (a body keeps its own, so
 * the collide-and-slide iterations, the step-up and the ground snap reuse ONE shapecast — TERV 9 W-05: ≤ 2 per actor
 * per step). `box` is the region the cache covers; `version` the static-world version it was gathered at.
 */
export class TriCache {
  constructor(capacity = 256) {
    this.data = new Float64Array(capacity * TRI_STRIDE);
    this.count = 0;
    this.box = new Float64Array([1, 1, 1, -1, -1, -1]);
    this.version = -1;
    this.peak = 0;
  }

  clear() {
    this.count = 0;
  }

  /** Appends a triangle; returns its record offset. Grows the buffer when full (rare; counted in `peak`). */
  push(ax, ay, az, bx, by, bz, cx, cy, cz) {
    let T = this.data;
    const i = this.count * TRI_STRIDE;
    if (i + TRI_STRIDE > T.length) {
      const n = new Float64Array(T.length * 2);
      n.set(T);
      this.data = T = n;
    }
    T[i] = ax; T[i + 1] = ay; T[i + 2] = az; T[i + 3] = bx; T[i + 4] = by; T[i + 5] = bz; T[i + 6] = cx; T[i + 7] = cy; T[i + 8] = cz;
    finishTri(T, i);
    this.count++;
    if (this.count > this.peak) this.peak = this.count;
    return i;
  }

  /** Does the cached box contain the query box q (minx, miny, minz, maxx, maxy, maxz)? */
  covers(q) {
    const b = this.box;
    return q[0] >= b[0] && q[1] >= b[1] && q[2] >= b[2] && q[3] <= b[3] && q[4] <= b[4] && q[5] <= b[5];
  }
}

/** AABB overlap of a triangle record with box q. */
export const triInBox = (T, i, q) =>
  T[i + 12] <= q[3] && T[i + 15] >= q[0] && T[i + 13] <= q[4] && T[i + 16] >= q[1] && T[i + 14] <= q[5] && T[i + 17] >= q[2];
