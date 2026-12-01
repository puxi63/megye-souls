// Weapon hit detection (TERV 4.1/10–11, D-28; GM 4.2): the weapon's base–tip segment with a radius, SWEPT between the
// previous and the current step in n = max(1, ceil(tip path / 0.15 m)) sub-steps, against the hurtbox capsules
// (hurtbox.js). Each sub-step interval is tested as a ruled quad (two triangles: base_k, tip_k, tip_k+1, base_k+1)
// against the capsule axis — a continuous test, so even a 3.0 m/frame tip (20 sub-steps) cannot skip a 0.1 m arm,
// and grazing contacts are not lost between samples either. Once-per-swing hit list per target id.
//
// Interpolation inside a step follows the arc: the base moves linearly, the blade direction rotates (slerp) and its
// length is lerped — a straight lerp of the tip would cut a 100°/frame greatsword arc down to its chord. W-06/W-04 can
// instead pass a sampler (s ∈ [0, 1] → base, tip) that evaluates the animation at fractional time.
//
//   const sw = createSweep({ radius: 0.05, radiusScale: 1.1 });  // player blade: +10 % (TERV 4.1/10; enemy 0.9)
//   sw.begin(base, tip);                     // first active frame: remember the blade, nothing tested
//   const n = sw.test(base, tip, targets, onHit);   // every active frame; targets: [{ id, hurtbox }] (hurtbox.js)
//   onHit({ id, part, sub, s, x, y, z, target })    // s = fraction of the step at first contact (for hit ordering)
//   sw.reset();                              // next swing (clears the once-per-swing list)
import { closestPtSegSeg, segTriDist, TRI_STRIDE, finishTri } from './math.js';

export const SWEEP = Object.freeze({ step: 0.15, maxSub: 32 });

const SS = new Float64Array(8);
const S6 = new Float64Array(6);
const QUAD = new Float64Array(TRI_STRIDE * 2);

/**
 * Interpolated blade at fraction s between (b0, t0) and (b1, t1): base lerp, direction slerp, length lerp.
 * Writes base to out[o..o+2] and tip to out[o+3..o+5].
 */
export function bladeAt(b0x, b0y, b0z, t0x, t0y, t0z, b1x, b1y, b1z, t1x, t1y, t1z, s, out, o = 0) {
  const bx = b0x + (b1x - b0x) * s, by = b0y + (b1y - b0y) * s, bz = b0z + (b1z - b0z) * s;
  let d0x = t0x - b0x, d0y = t0y - b0y, d0z = t0z - b0z;
  let d1x = t1x - b1x, d1y = t1y - b1y, d1z = t1z - b1z;
  const l0 = Math.hypot(d0x, d0y, d0z) || 1e-9;
  const l1 = Math.hypot(d1x, d1y, d1z) || 1e-9;
  d0x /= l0; d0y /= l0; d0z /= l0;
  d1x /= l1; d1y /= l1; d1z /= l1;
  const cos = Math.max(-1, Math.min(1, d0x * d1x + d0y * d1y + d0z * d1z));
  const th = Math.acos(cos);
  let dx, dy, dz;
  if (th < 1e-4 || th > Math.PI - 1e-3) {
    dx = d0x + (d1x - d0x) * s; dy = d0y + (d1y - d0y) * s; dz = d0z + (d1z - d0z) * s;
    const l = Math.hypot(dx, dy, dz) || 1e-9;
    dx /= l; dy /= l; dz /= l;
  } else {
    const sn = Math.sin(th);
    const w0 = Math.sin((1 - s) * th) / sn;
    const w1 = Math.sin(s * th) / sn;
    dx = d0x * w0 + d1x * w1; dy = d0y * w0 + d1y * w1; dz = d0z * w0 + d1z * w1;
  }
  const len = l0 + (l1 - l0) * s;
  out[o] = bx; out[o + 1] = by; out[o + 2] = bz;
  out[o + 3] = bx + dx * len; out[o + 4] = by + dy * len; out[o + 5] = bz + dz * len;
}

/** Path length estimate of the tip between two blades (arc + base travel); the sub-step count is based on it. */
export function tipPath(b0x, b0y, b0z, t0x, t0y, t0z, b1x, b1y, b1z, t1x, t1y, t1z) {
  const chord = Math.hypot(t1x - t0x, t1y - t0y, t1z - t0z);
  const d0x = t0x - b0x, d0y = t0y - b0y, d0z = t0z - b0z;
  const d1x = t1x - b1x, d1y = t1y - b1y, d1z = t1z - b1z;
  const l0 = Math.hypot(d0x, d0y, d0z) || 1e-9;
  const l1 = Math.hypot(d1x, d1y, d1z) || 1e-9;
  const cos = Math.max(-1, Math.min(1, (d0x * d1x + d0y * d1y + d0z * d1z) / (l0 * l1)));
  const arc = Math.acos(cos) * Math.max(l0, l1) + Math.hypot(b1x - b0x, b1y - b0y, b1z - b0z);
  return Math.max(chord, arc);
}

/** Sub-step count for a tip path (TERV 4.1/10). */
export const subSteps = (path, step = SWEEP.step, maxSub = SWEEP.maxSub) => Math.min(maxSub, Math.max(1, Math.ceil(path / step - 1e-9)));

/**
 * Distance between capsule axis (p, q) and the ruled quad of one sub-step interval (blade k → blade k+1), split into
 * two triangles. B holds [base_k, tip_k, base_k+1, tip_k+1] at offsets 0, 3, 6, 9. Writes the closest quad point to
 * out[0..2]; returns the distance.
 */
function quadSegDist(B, px, py, pz, qx, qy, qz, out) {
  const T = QUAD;
  // tri 0: base_k, tip_k, tip_k+1   tri 1: base_k, tip_k+1, base_k+1
  T[0] = B[0]; T[1] = B[1]; T[2] = B[2]; T[3] = B[3]; T[4] = B[4]; T[5] = B[5]; T[6] = B[9]; T[7] = B[10]; T[8] = B[11];
  const o = TRI_STRIDE;
  T[o] = B[0]; T[o + 1] = B[1]; T[o + 2] = B[2]; T[o + 3] = B[9]; T[o + 4] = B[10]; T[o + 5] = B[11]; T[o + 6] = B[6]; T[o + 7] = B[7]; T[o + 8] = B[8];
  finishTri(T, 0);
  finishTri(T, o);
  let d = segTriDist(px, py, pz, qx, qy, qz, T, 0, S6);
  out[0] = S6[0]; out[1] = S6[1]; out[2] = S6[2];
  const d2 = segTriDist(px, py, pz, qx, qy, qz, T, o, S6);
  if (d2 < d) {
    d = d2;
    out[0] = S6[0]; out[1] = S6[1]; out[2] = S6[2];
  }
  return d;
}

/**
 * @param {object} o
 *   radius       blade radius (blade 0.05, mace head 0.10; TERV 4.1/10)
 *   radiusScale  1.1 for the player's weapons, 0.9 for enemies' (TERV 4.1/10, HÉ 6.7/6)
 *   step, maxSub sub-step length (0.15 m) and cap
 *   mode         'quad' (default, continuous per interval) | 'segment' (TERV's plain segment–capsule per sample;
 *                kept for comparison — it can lose grazing contacts between samples)
 */
export function createSweep({ radius = 0.05, radiusScale = 1, step = SWEEP.step, maxSub = SWEEP.maxSub, mode = 'quad' } = {}) {
  const prev = new Float64Array(6);
  const cur = new Float64Array(6);
  const B = new Float64Array(12); // blade k (base, tip) and blade k+1
  const BL = new Float64Array((maxSub + 1) * 6); // the n + 1 blades of this step
  const QS = new Float64Array(maxSub * 4); // bounding sphere of each sub-step interval (cx, cy, cz, r)
  const QM = new Float64Array(maxSub * 7); // bounding capsule of each interval: mid-line (base mid, tip mid) + radius
  const PT = new Float64Array(3);
  const hitIds = new Set();
  const hit = { id: null, part: null, sub: 0, s: 0, x: 0, y: 0, z: 0, target: null };
  // Per-call scratch: earliest contact per target index (sub-step, capsule, point).
  let F = new Float64Array(16 * 5);
  let started = false;
  const sw = {
    radius,
    radiusScale,
    lastSubSteps: 0,
    lastTests: 0,
    get started() {
      return started;
    },
    /** First active frame: remembers the blade. */
    begin(base, tip) {
      prev[0] = base.x; prev[1] = base.y; prev[2] = base.z; prev[3] = tip.x; prev[4] = tip.y; prev[5] = tip.z;
      started = true;
    },
    /** New swing: clears the once-per-swing list. */
    reset() {
      hitIds.clear();
      started = false;
    },
    hasHit(id) {
      return hitIds.has(id);
    },
    /**
     * Tests the motion prev → (base, tip) against the targets' hurtboxes; calls onHit once per newly hit target, in
     * order of first contact. `sampler(s, outBase, outTip)` (optional) replaces the arc interpolation. Returns the
     * number of new hits. Hit targets are added to the once-per-swing list.
     */
    test(base, tip, targets, onHit, sampler = null) {
      cur[0] = base.x; cur[1] = base.y; cur[2] = base.z; cur[3] = tip.x; cur[4] = tip.y; cur[5] = tip.z;
      if (!started) {
        sw.begin(base, tip);
        // A swing that starts inside a target still hits it: test the static blade.
      }
      const path = tipPath(prev[0], prev[1], prev[2], prev[3], prev[4], prev[5], cur[0], cur[1], cur[2], cur[3], cur[4], cur[5]);
      const n = subSteps(path, step, maxSub);
      sw.lastSubSteps = n;
      const R = radius * radiusScale;
      let tests = 0;
      let newHits = 0;
      // Swept bounding sphere for a cheap per-target reject: the blade's points over the step lie within it.
      const mx = (prev[0] + prev[3] + cur[0] + cur[3]) * 0.25, my = (prev[1] + prev[4] + cur[1] + cur[4]) * 0.25, mz = (prev[2] + prev[5] + cur[2] + cur[5]) * 0.25;
      let br = 0;
      for (let k = 0; k < 6; k += 3) {
        br = Math.max(br, Math.hypot(prev[k] - mx, prev[k + 1] - my, prev[k + 2] - mz), Math.hypot(cur[k] - mx, cur[k + 1] - my, cur[k + 2] - mz));
      }
      // An arc bulges outside the chord box: add the sagitta bound (path/4 is generous for arcs up to 180°).
      br += path * 0.25 + R;

      // The n + 1 blades of the step and the bounding sphere of every interval (computed once for all targets).
      BL[0] = prev[0]; BL[1] = prev[1]; BL[2] = prev[2]; BL[3] = prev[3]; BL[4] = prev[4]; BL[5] = prev[5];
      for (let k = 1; k <= n; k++) {
        const o = k * 6;
        if (k === n) {
          for (let j = 0; j < 6; j++) BL[o + j] = cur[j];
        } else if (sampler) {
          sampler(k / n, SAMPLE_B, SAMPLE_T);
          BL[o] = SAMPLE_B.x; BL[o + 1] = SAMPLE_B.y; BL[o + 2] = SAMPLE_B.z; BL[o + 3] = SAMPLE_T.x; BL[o + 4] = SAMPLE_T.y; BL[o + 5] = SAMPLE_T.z;
        } else {
          bladeAt(prev[0], prev[1], prev[2], prev[3], prev[4], prev[5], cur[0], cur[1], cur[2], cur[3], cur[4], cur[5], k / n, BL, o);
        }
        // The interval's quad is long (blade) and thin (one sub-step): bound it by a capsule around its mid-line.
        const p = o - 6;
        const m = (k - 1) * 7;
        const ax = (BL[p] + BL[o]) * 0.5, ay = (BL[p + 1] + BL[o + 1]) * 0.5, az = (BL[p + 2] + BL[o + 2]) * 0.5;
        const bx = (BL[p + 3] + BL[o + 3]) * 0.5, by = (BL[p + 4] + BL[o + 4]) * 0.5, bz = (BL[p + 5] + BL[o + 5]) * 0.5;
        let w = 0;
        for (let j = p; j <= o + 3; j += 3) w = Math.max(w, pointSegDist(BL[j], BL[j + 1], BL[j + 2], ax, ay, az, bx, by, bz));
        QM[m] = ax; QM[m + 1] = ay; QM[m + 2] = az; QM[m + 3] = bx; QM[m + 4] = by; QM[m + 5] = bz; QM[m + 6] = w + R;
        const q = (k - 1) * 4;
        QS[q] = (ax + bx) * 0.5; QS[q + 1] = (ay + by) * 0.5; QS[q + 2] = (az + bz) * 0.5;
        QS[q + 3] = Math.hypot(bx - ax, by - ay, bz - az) * 0.5 + w + R;
      }

      // Per target: earliest sub-step with contact.
      const nt = targets.length;
      if (F.length < nt * 5) F = new Float64Array(nt * 10);
      for (let ti = 0; ti < nt; ti++) {
        const tg = targets[ti];
        F[ti * 5] = -1;
        if (hitIds.has(tg.id)) continue;
        const hb = tg.hurtbox;
        const bs = hb.bound; // [cx, cy, cz, r]
        if (Math.hypot(bs[0] - mx, bs[1] - my, bs[2] - mz) > br + bs[3]) continue;
        const C = hb.caps;
        const nc = hb.count;
        let found = -1;
        let foundPart = -1;
        for (let k = 1; k <= n && found < 0; k++) {
          const q = (k - 1) * 4;
          const qr = QS[q + 3];
          // Interval sphere vs the target's bound, then vs each capsule axis: most pairs end here.
          if (Math.hypot(bs[0] - QS[q], bs[1] - QS[q + 1], bs[2] - QS[q + 2]) > qr + bs[3]) continue;
          const o = (k - 1) * 6;
          const m = (k - 1) * 7;
          let loaded = false;
          for (let c = 0; c < nc; c++) {
            const i = c * 7;
            const rr = C[i + 6] + R;
            // Interval capsule vs hurtbox capsule (cheap, tight).
            const dm2 = closestPtSegSeg(QM[m], QM[m + 1], QM[m + 2], QM[m + 3], QM[m + 4], QM[m + 5], C[i], C[i + 1], C[i + 2], C[i + 3], C[i + 4], C[i + 5], SS);
            const lim = QM[m + 6] + C[i + 6];
            if (dm2 > lim * lim) continue;
            if (!loaded) {
              for (let j = 0; j < 12; j++) B[j] = BL[o + j];
              loaded = true;
            }
            tests++;
            let d;
            if (mode === 'quad') {
              d = quadSegDist(B, C[i], C[i + 1], C[i + 2], C[i + 3], C[i + 4], C[i + 5], PT);
            } else {
              d = Math.sqrt(closestPtSegSeg(B[6], B[7], B[8], B[9], B[10], B[11], C[i], C[i + 1], C[i + 2], C[i + 3], C[i + 4], C[i + 5], SS));
              PT[0] = SS[0]; PT[1] = SS[1]; PT[2] = SS[2];
              // The very first sample (k = 1) also tests the start blade in segment mode.
              if (k === 1 && d >= rr) {
                const d0 = Math.sqrt(closestPtSegSeg(B[0], B[1], B[2], B[3], B[4], B[5], C[i], C[i + 1], C[i + 2], C[i + 3], C[i + 4], C[i + 5], SS));
                if (d0 < d) {
                  d = d0;
                  PT[0] = SS[0]; PT[1] = SS[1]; PT[2] = SS[2];
                }
              }
            }
            if (d < rr) {
              found = k;
              foundPart = c;
              break;
            }
          }
        }
        if (found >= 0) {
          F[ti * 5] = found;
          F[ti * 5 + 1] = foundPart;
          F[ti * 5 + 2] = PT[0];
          F[ti * 5 + 3] = PT[1];
          F[ti * 5 + 4] = PT[2];
          newHits++;
        }
      }
      sw.lastTests = tests;
      // Report in order of first contact.
      if (newHits) {
        for (let k = 1; k <= n; k++) {
          for (let ti = 0; ti < nt; ti++) {
            const tg = targets[ti];
            if (F[ti * 5] !== k || hitIds.has(tg.id)) continue;
            hitIds.add(tg.id);
            hit.id = tg.id;
            hit.part = tg.hurtbox.parts[F[ti * 5 + 1]];
            hit.sub = k;
            hit.s = k / n;
            hit.x = F[ti * 5 + 2];
            hit.y = F[ti * 5 + 3];
            hit.z = F[ti * 5 + 4];
            hit.target = tg;
            if (onHit) onHit(hit);
          }
        }
      }
      prev.set(cur);
      return newHits;
    },
  };
  return sw;
}

/** Distance from point p to segment a-b. */
function pointSegDist(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = ab2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / ab2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - abx * t, py - ay - aby * t, pz - az - abz * t);
}

const SAMPLE_B = { x: 0, y: 0, z: 0 };
const SAMPLE_T = { x: 0, y: 0, z: 0 };
