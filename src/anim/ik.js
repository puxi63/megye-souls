// Inverse kinematics on humanoid27 poses (TERV 7.5/7): analytic two-bone IK (legs, the left hand on a two-handed
// grip), foot IK on the physics ground (±25 cm), and the head look-at (max. 70°).
//
// Everything works in CHARACTER space (root at the origin, facing +z); the caller converts world targets with the
// actor transform (toLocal / fromLocal below). Poses are the flat arrays of rig.js; the forward kinematics comes from
// poseFK(). No allocation per call.
import { BONE, BONE_COUNT, HIPS_T, poseFK } from './rig.js';
import { clamp, quatAxisAngle, quatFromUnitVectors, quatInv, quatMul, quatNormalize, quatSlerp } from './qmath.js';

const ROT = new Float32Array(BONE_COUNT * 4);
const POS = new Float32Array(BONE_COUNT * 3);
const Q = new Float32Array(20);
const V = new Float32Array(24);

function sub(o, oi, a, ai, b, bi) {
  o[oi] = a[ai] - b[bi];
  o[oi + 1] = a[ai + 1] - b[bi + 1];
  o[oi + 2] = a[ai + 2] - b[bi + 2];
}
function norm(o, oi) {
  const l = Math.hypot(o[oi], o[oi + 1], o[oi + 2]) || 1;
  o[oi] /= l;
  o[oi + 1] /= l;
  o[oi + 2] /= l;
  return l;
}
function cross(o, oi, a, ai, b, bi) {
  const x = a[ai + 1] * b[bi + 2] - a[ai + 2] * b[bi + 1];
  const y = a[ai + 2] * b[bi] - a[ai] * b[bi + 2];
  const z = a[ai] * b[bi + 1] - a[ai + 1] * b[bi];
  o[oi] = x;
  o[oi + 1] = y;
  o[oi + 2] = z;
}
const dot = (a, ai, b, bi) => a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2];

/** Applies a world-space rotation r (at Q[ri]) to bone i: local ← local · W⁻¹ · r · W (W = the bone's world rot). */
function applyWorldRot(pose, rot, i, ri) {
  quatInv(Q, 12, rot, i * 4);
  quatMul(Q, 8, Q, 12, Q, ri);
  quatMul(Q, 8, Q, 8, rot, i * 4);
  quatMul(pose, i * 4, pose, i * 4, Q, 8);
  quatNormalize(pose, i * 4);
}

/**
 * Two-bone IK (D. Holden's analytic form): moves the chain a → b → c (bone ids) so that c reaches `target`
 * (character space, 3 numbers at ti), keeping the current bend plane; the end bone keeps its world rotation when
 * keepEnd. `pole` (optional, 3 numbers) is a point the middle joint should point towards. Returns the reach error (m).
 */
export function twoBoneIK(rig, pose, a, b, c, target, ti = 0, { pole = null, keepEnd = true, weight = 1, fk = null } = {}) {
  const { rot, pos } = fk || poseFK(rig, pose, ROT, POS);
  // V: 0 ab, 3 ac, 6 at, 9 ba, 12 bc, 15 axis0, 18 axis1, 21 scratch
  sub(V, 0, pos, b * 3, pos, a * 3);
  sub(V, 3, pos, c * 3, pos, a * 3);
  sub(V, 6, target, ti, pos, a * 3);
  const lab = norm(V, 0);
  const lac = norm(V, 3);
  let lat = norm(V, 6);
  sub(V, 9, pos, a * 3, pos, b * 3);
  sub(V, 12, pos, c * 3, pos, b * 3);
  const lcb = norm(V, 12);
  norm(V, 9);
  const eps = 1e-4;
  lat = clamp(lat, Math.abs(lab - lcb) + eps, lab + lcb - eps);
  const acab0 = Math.acos(clamp(dot(V, 3, V, 0), -1, 1));
  const babc0 = Math.acos(clamp(dot(V, 9, V, 12), -1, 1));
  const acat0 = Math.acos(clamp(dot(V, 3, V, 6), -1, 1));
  const acab1 = Math.acos(clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat), -1, 1));
  const babc1 = Math.acos(clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb), -1, 1));
  // The bend plane: from the pole if given, else the current middle joint.
  if (pole) {
    sub(V, 21, pole, 0, pos, a * 3);
    cross(V, 15, V, 3, V, 21);
  } else cross(V, 15, V, 3, V, 0);
  if (norm(V, 15) < 1e-6) {
    V[15] = 1;
    V[16] = 0;
    V[17] = 0;
  }
  cross(V, 18, V, 3, V, 6);
  const has1 = norm(V, 18) > 1e-7;
  // End bone world rotation, to keep it.
  Q[0] = rot[c * 4];
  Q[1] = rot[c * 4 + 1];
  Q[2] = rot[c * 4 + 2];
  Q[3] = rot[c * 4 + 3];
  const w = weight;
  // Holden: world(a) ← r2 · r0 · world(a); local(b) ← local(b) · W_b⁻¹ · r1 · W_b (both with the original globals).
  quatAxisAngle(Q, 4, V[15], V[16], V[17], (acab1 - acab0) * w);
  if (has1) {
    quatAxisAngle(Q, 16, V[18], V[19], V[20], acat0 * w);
    quatMul(Q, 4, Q, 16, Q, 4);
  }
  applyWorldRot(pose, rot, a, 4);
  quatAxisAngle(Q, 4, V[15], V[16], V[17], (babc1 - babc0) * w);
  applyWorldRot(pose, rot, b, 4);
  if (keepEnd) {
    const r = poseFK(rig, pose, ROT, POS).rot;
    quatInv(Q, 8, r, b * 4);
    quatMul(pose, c * 4, Q, 8, Q, 0);
    quatNormalize(pose, c * 4);
  }
  const p2 = poseFK(rig, pose, ROT, POS).pos;
  return Math.hypot(p2[c * 3] - target[ti], p2[c * 3 + 1] - target[ti + 1], p2[c * 3 + 2] - target[ti + 2]);
}

/**
 * Foot IK state of one character. Each step: footIK.solve(rig, pose, actor, ground) after the pose is sampled.
 *   actor: { x, y, z, yaw } (world; y = the capsule's foot point, yaw 0 = facing +z, + turns left)
 *   ground(x, z, yFrom, out) → true and out = { y, nx, ny, nz } when there is ground under (x, z) (world)
 * 1. Ground offsets: each ankle is lifted or lowered by the ground height under it relative to the capsule's foot
 *    point (±range, TERV 7.5/7: 25 cm); the hips drop to let the lower foot reach; offsets are smoothed.
 * 2. Foot locking: a foot whose heel comes down (within lockOn of its standing height) is pinned to its world spot
 *    until it lifts (lockOff) or the animation pulls it away by more than lockMax — so blended gaits, the lock-on
 *    direction blends and turns do not slide (TERV 7.5/8: < 2 cm/frame). Releasing fades over `release` frames.
 * 3. A planted foot tilts to the ground normal (max. tilt).
 */
export function createFootIK({ range = 0.25, tilt = 30, smooth = 0.35, plantHeight = 0.13, probeUp = 0.6, lock = true, lockOn = 0.02, lockOff = 0.035, lockMax = 0.18, release = 4 } = {}) {
  const st = {
    range, tilt, smooth, plantHeight, probeUp, lock, lockOn, lockOff, lockMax, release,
    offL: 0, offR: 0, hipDrop: 0, enabled: true, weight: 1,
    feet: [{ locked: false, w: 0, x: 0, z: 0 }, { locked: false, w: 0, x: 0, z: 0 }],
    last: { offL: 0, offR: 0, hipDrop: 0, errL: 0, errR: 0, lockedL: false, lockedR: false },
  };
  const G = { y: 0, nx: 0, ny: 1, nz: 0 };
  const T = new Float32Array(3);
  const N = new Float32Array(6);
  const legs = [
    { thigh: BONE.thigh_l, calf: BONE.calf_l, foot: BONE.foot_l },
    { thigh: BONE.thigh_r, calf: BONE.calf_r, foot: BONE.foot_r },
  ];
  const NRM = [new Float32Array(3), new Float32Array(3)];
  const AX = new Float64Array(2); // animated ankle, character space x/z
  const AZ = new Float64Array(2);
  const AH = new Float64Array(2); // animated ankle height above its standing height
  st.solve = (rig, pose, actor, ground) => {
    if (!st.enabled || st.weight <= 0) return st.last;
    const cy = Math.cos(actor.yaw);
    const sy = Math.sin(actor.yaw);
    let { pos } = poseFK(rig, pose, ROT, POS);
    const ankleBind = rig.bindWorld[BONE.foot_l * 3 + 1];
    const want = [0, 0];
    for (let k = 0; k < 2; k++) {
      const L = legs[k];
      const lx = pos[L.foot * 3];
      const lz = pos[L.foot * 3 + 2];
      AX[k] = lx;
      AZ[k] = lz;
      AH[k] = pos[L.foot * 3 + 1] - ankleBind;
      // character → world (yaw about +y; +z forward)
      const wx = actor.x + lx * cy + lz * sy;
      const wz = actor.z - lx * sy + lz * cy;
      // foot locking
      const ft = st.feet[k];
      if (st.lock) {
        if (ft.locked) {
          const d = Math.hypot(wx - ft.x, wz - ft.z);
          if (AH[k] > st.lockOff || d > st.lockMax) ft.locked = false;
        } else if (AH[k] < st.lockOn && ft.w <= 0) {
          ft.locked = true;
          ft.x = wx;
          ft.z = wz;
        }
        ft.w = ft.locked ? 1 : Math.max(0, ft.w - 1 / st.release);
      } else ft.w = 0;
      const gx = ft.w > 0 ? wx + (ft.x - wx) * ft.w : wx;
      const gz = ft.w > 0 ? wz + (ft.z - wz) * ft.w : wz;
      if (ft.w > 0) {
        const dx = gx - actor.x;
        const dz = gz - actor.z;
        AX[k] = dx * cy - dz * sy;
        AZ[k] = dx * sy + dz * cy;
      }
      if (ground(gx, gz, actor.y + st.probeUp, G)) {
        want[k] = clamp(G.y - actor.y, -st.range, st.range);
        // the normal into character space
        NRM[k][0] = G.nx * cy - G.nz * sy;
        NRM[k][1] = G.ny;
        NRM[k][2] = G.nx * sy + G.nz * cy;
      } else {
        want[k] = 0;
        NRM[k][0] = 0;
        NRM[k][1] = 1;
        NRM[k][2] = 0;
      }
    }
    const a = st.smooth;
    st.offL += (want[0] - st.offL) * a;
    st.offR += (want[1] - st.offR) * a;
    const drop = Math.min(0, st.offL, st.offR);
    st.hipDrop += (drop - st.hipDrop) * a;
    const w = st.weight;
    pose[HIPS_T + 1] += st.hipDrop * w;
    pos = poseFK(rig, pose, ROT, POS).pos;
    const errs = [0, 0];
    for (let k = 0; k < 2; k++) {
      const L = legs[k];
      const off = k === 0 ? st.offL : st.offR;
      const fw = st.feet[k].w * w;
      T[0] = pos[L.foot * 3] + (AX[k] - pos[L.foot * 3]) * fw;
      T[1] = pos[L.foot * 3 + 1] + (off - st.hipDrop) * w;
      T[2] = pos[L.foot * 3 + 2] + (AZ[k] - pos[L.foot * 3 + 2]) * fw;
      errs[k] = twoBoneIK(rig, pose, L.thigh, L.calf, L.foot, T, 0, { keepEnd: true });
      // Planted foot (ankle near its bind height above the ground): tilt to the ground normal.
      const plant = clamp(1 - AH[k] / st.plantHeight, 0, 1) * w;
      if (plant > 0 && NRM[k][1] < 0.9999) {
        N[0] = 0;
        N[1] = 1;
        N[2] = 0;
        const maxC = Math.cos(st.tilt * (Math.PI / 180));
        N[3] = NRM[k][0];
        N[4] = Math.max(NRM[k][1], maxC);
        N[5] = NRM[k][2];
        if (NRM[k][1] < maxC) {
          const h = Math.hypot(N[3], N[5]) || 1;
          const s = Math.sqrt(1 - maxC * maxC);
          N[3] = (N[3] / h) * s;
          N[5] = (N[5] / h) * s;
        }
        norm(N, 3);
        quatFromUnitVectors(Q, 4, N, 0, N, 3);
        Q[0] = 0;
        Q[1] = 0;
        Q[2] = 0;
        Q[3] = 1;
        quatSlerp(Q, 4, Q, 0, Q, 4, plant);
        const r = poseFK(rig, pose, ROT, POS).rot;
        applyWorldRot(pose, r, L.foot, 4);
      }
    }
    st.last.offL = st.offL;
    st.last.offR = st.offR;
    st.last.hipDrop = st.hipDrop;
    st.last.errL = errs[0];
    st.last.errR = errs[1];
    st.last.lockedL = st.feet[0].locked;
    st.last.lockedR = st.feet[1].locked;
    return st.last;
  };
  st.reset = () => {
    st.offL = 0;
    st.offR = 0;
    st.hipDrop = 0;
    for (const f of st.feet) {
      f.locked = false;
      f.w = 0;
    }
  };
  return st;
}

/** Ground adapter for the physics world (src/phys/world.js): a downward raycast against statics and terrain. */
export function physGround(phys, maxDrop = 1.2) {
  const O = { x: 0, y: 0, z: 0 };
  const D = { x: 0, y: -1, z: 0 };
  const R = { hit: false, dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, kind: null };
  return (x, z, yFrom, out) => {
    O.x = x;
    O.y = yFrom;
    O.z = z;
    phys.raycast(O, D, maxDrop, undefined, R);
    if (!R.hit) return false;
    out.y = R.y;
    out.nx = R.nx;
    out.ny = R.ny;
    out.nz = R.nz;
    return true;
  };
}

/**
 * Head look-at (TERV 7.5/7: max. 70°): turns the neck (35 %) and the head (65 %) towards a point in character space;
 * the total turn is clamped to maxDeg, weight 0..1 blends it in (the caller smooths the weight). Returns the applied
 * angle in degrees.
 */
export function lookAt(rig, pose, tx, ty, tz, { maxDeg = 70, weight = 1 } = {}) {
  if (weight <= 0) return 0;
  const { rot, pos } = poseFK(rig, pose, ROT, POS);
  const h = BONE.head * 3;
  const i = BONE.head * 4;
  // the head's current facing: its world rotation applied to +z
  const x = rot[i];
  const y = rot[i + 1];
  const z = rot[i + 2];
  const w = rot[i + 3];
  V[0] = 2 * (x * z + w * y);
  V[1] = 2 * (y * z - w * x);
  V[2] = 1 - 2 * (x * x + y * y);
  V[3] = tx - pos[h];
  V[4] = ty - (pos[h + 1] + 0.08);
  V[5] = tz - pos[h + 2];
  if (norm(V, 3) < 1e-3) return 0;
  norm(V, 0);
  const ang = Math.acos(clamp(dot(V, 0, V, 3), -1, 1));
  const lim = maxDeg * (Math.PI / 180);
  const k = ang > lim ? lim / ang : 1;
  // Q0 = identity, Q16 = the full turn; the neck takes 35 % of it, the head (after the neck moved) 65 %
  Q[0] = 0;
  Q[1] = 0;
  Q[2] = 0;
  Q[3] = 1;
  quatFromUnitVectors(Q, 16, V, 0, V, 3); // the full turn (applyWorldRot uses Q[8..15] as scratch)
  quatSlerp(Q, 4, Q, 0, Q, 16, k * weight * 0.35);
  applyWorldRot(pose, rot, BONE.neck, 4);
  const r2 = poseFK(rig, pose, ROT, POS).rot;
  quatSlerp(Q, 4, Q, 0, Q, 16, k * weight * 0.65);
  applyWorldRot(pose, r2, BONE.head, 4);
  return Math.min(ang, lim) * weight * (180 / Math.PI);
}
