// The humanoid27 rig as the animation runtime sees it (TERV 7.5/1; the bone table of NOTES-W03-figbake.md).
//
// Every bone's BIND rotation is the identity: the local axes of each bone are the model axes (+x = the figure's left,
// +y up, +z the front). A local rotation in a clip is therefore "the rotation away from the bind pose", and the same
// Euler degrees mean the same thing on every bone. Bone translations never animate except the hips (an offset from the
// bind position, in metres, in the root's frame).
//
// A POSE is a Float32Array of POSE_SIZE numbers: 27 local quaternions (bone i at i * 4) followed by the hips offset
// (x, y, z at HIPS_T). The root quaternion stays identity in clips: the actor's yaw and position live on the capsule
// (root motion goes through src/anim/rootmotion.js), not on the root bone.
import { quatFromEulerDeg, quatMul, vecRotate } from './qmath.js';

export const RIG_ID = 'humanoid27';

/** Bone names in skin order (the GLB joint order of tools/figbake); index = bone id. */
export const BONES = Object.freeze([
  'root', 'hips', 'spine', 'spine2', 'chest', 'neck', 'head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'lowerarm_twist_l', 'hand_l', 'fist_l',
  'clavicle_r', 'upperarm_r', 'lowerarm_r', 'lowerarm_twist_r', 'hand_r', 'fist_r',
  'thigh_l', 'calf_l', 'foot_l', 'toe_l',
  'thigh_r', 'calf_r', 'foot_r', 'toe_r',
]);
export const BONE_COUNT = BONES.length; // 27
export const SOCKETS = Object.freeze(['weapon_r', 'weapon_l', 'sheath_hip', 'sheath_back']);

export const BONE = Object.freeze(Object.fromEntries(BONES.map((n, i) => [n, i])));
export const HIPS_T = BONE_COUNT * 4;
export const POSE_SIZE = HIPS_T + 3;

const PARENT_NAMES = {
  root: null, hips: 'root', spine: 'hips', spine2: 'spine', chest: 'spine2', neck: 'chest', head: 'neck',
  clavicle_l: 'chest', upperarm_l: 'clavicle_l', lowerarm_l: 'upperarm_l', lowerarm_twist_l: 'lowerarm_l', hand_l: 'lowerarm_l', fist_l: 'hand_l',
  clavicle_r: 'chest', upperarm_r: 'clavicle_r', lowerarm_r: 'upperarm_r', lowerarm_twist_r: 'lowerarm_r', hand_r: 'lowerarm_r', fist_r: 'hand_r',
  thigh_l: 'hips', calf_l: 'thigh_l', foot_l: 'calf_l', toe_l: 'foot_l',
  thigh_r: 'hips', calf_r: 'thigh_r', foot_r: 'calf_r', toe_r: 'foot_r',
};
/** Parent bone id of each bone (-1 for root). Parents always come before children. */
export const PARENT = Int8Array.from(BONES, (n) => (PARENT_NAMES[n] ? BONES.indexOf(PARENT_NAMES[n]) : -1));

/**
 * Bind positions in model space (metres) of the hero-ranger bake (NOTES-W03). Other humanoid27 characters (dummy,
 * barrow-dead, wight) have their own proportions: createRig(fromSkeleton) reads them from the loaded GLB.
 */
export const BIND_HERO = Object.freeze({
  root: [0, 0, 0], hips: [0, 0.935, -0.004], spine: [0, 1.07, -0.007], spine2: [0, 1.197, -0.009], chest: [0, 1.323, -0.013],
  neck: [0, 1.503, -0.023], head: [0, 1.603, -0.018],
  clavicle_l: [0.036, 1.449, -0.007], upperarm_l: [0.25, 1.464, -0.018], lowerarm_l: [0.463, 1.224, -0.012], lowerarm_twist_l: [0.53, 1.12, 0.027],
  hand_l: [0.598, 1.016, 0.066], fist_l: [0.639, 0.948, 0.112],
  clavicle_r: [-0.036, 1.449, -0.007], upperarm_r: [-0.252, 1.464, -0.014], lowerarm_r: [-0.465, 1.224, -0.008], lowerarm_twist_r: [-0.532, 1.12, 0.031],
  hand_r: [-0.6, 1.016, 0.07], fist_r: [-0.641, 0.948, 0.116],
  thigh_l: [0.081, 0.935, -0.004], calf_l: [0.101, 0.531, 0.009], foot_l: [0.105, 0.097, -0.007], toe_l: [0.123, 0.026, 0.106],
  thigh_r: [-0.081, 0.935, -0.004], calf_r: [-0.101, 0.531, 0.009], foot_r: [-0.105, 0.097, -0.007], toe_r: [-0.123, 0.026, 0.106],
});

/** End points of the leaf bones (head top, fist knuckles, toe tip) for drawing and bone directions. */
export const LEAF_END_HERO = Object.freeze({
  head: [0, 1.874, -0.015], fist_l: [0.685, 0.874, 0.162], fist_r: [-0.687, 0.874, 0.166], toe_l: [0.137, 0.026, 0.193], toe_r: [-0.137, 0.026, 0.193],
});

/** Twist distribution of the forearm (TERV 7.5/1: 40 %; GLB extras.twistFactor), with the twist axis in bind space. */
export const TWIST_HERO = Object.freeze({
  l: { bone: 'lowerarm_twist_l', driver: 'hand_l', axis: [0.51989, -0.79984, 0.29994], factor: 0.4 },
  r: { bone: 'lowerarm_twist_r', driver: 'hand_r', axis: [-0.51989, -0.79984, 0.29994], factor: 0.4 },
});

/** Sockets: parent bone, local position and bind rotation (GLB node TRS of the hero; −z of weapon_* = the blade). */
export const SOCKET_HERO = Object.freeze({
  weapon_r: { parent: 'hand_r', t: [-0.022368, -0.085165, 0.045612], r: [0.2870424, 0.9447751, -0.1332996, -0.0850754] },
  weapon_l: { parent: 'hand_l', t: [0.022368, -0.085165, 0.045612], r: [-0.2870424, 0.9447751, -0.1332996, 0.0850754] },
  sheath_hip: { parent: 'hips', t: [0.185308, 0.165964, 0.076591], r: [-0.3109415, -0.4842315, -0.6153374, 0.5386975] },
  sheath_back: { parent: 'chest', t: [0, -0.045088, -0.161313], r: [-0.687825, -0.1640025, 0.1640025, 0.687825] },
});

/** Left ↔ right counterpart of each bone (itself for the centre line). */
export const MIRROR = Int8Array.from(BONES, (n) => BONES.indexOf(n.endsWith('_l') ? `${n.slice(0, -2)}_r` : n.endsWith('_r') ? `${n.slice(0, -2)}_l` : n));

/** Bones of the upper-body layer (TERV GM 3.3: "spine upwards"): spine, spine2, chest, neck, head and both arms. */
export const UPPER_BODY = Object.freeze(BONES.filter((n) => !['root', 'hips'].includes(n) && !/^(thigh|calf|foot|toe)_/.test(n)));

/** A per-bone weight array for a mask (1 for the listed bones, 0 elsewhere); spineFade spreads the seam over the spine. */
export function maskWeights(names, { spineFade = true } = {}) {
  const w = new Float32Array(BONE_COUNT);
  for (const n of names) w[BONE[n]] = 1;
  if (spineFade && w[BONE.spine] === 1 && w[BONE.spine2] === 1) {
    w[BONE.spine] = 0.35;
    w[BONE.spine2] = 0.7;
  }
  return w;
}

/**
 * A rig instance: bind positions (from a loaded skeleton when given, else the hero table) and the derived local
 * offsets used by the forward kinematics of the IK and the QA tools.
 * @param {Map<string, {position:{x,y,z}}>|null} bones  bones by name (prepareCharacter().bones) or null
 */
export function createRig(bones = null) {
  const bindWorld = new Float32Array(BONE_COUNT * 3);
  const local = new Float32Array(BONE_COUNT * 3);
  if (bones) {
    // The GLB bone positions are LOCAL offsets (bind rotations are identity, so they add up to model space).
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = bones.get(BONES[i]);
      if (!b) throw new Error(`rig: missing bone ${BONES[i]}`);
      local[i * 3] = b.position.x;
      local[i * 3 + 1] = b.position.y;
      local[i * 3 + 2] = b.position.z;
    }
    for (let i = 0; i < BONE_COUNT; i++) {
      const p = PARENT[i];
      for (let k = 0; k < 3; k++) bindWorld[i * 3 + k] = local[i * 3 + k] + (p >= 0 ? bindWorld[p * 3 + k] : 0);
    }
  } else {
    for (let i = 0; i < BONE_COUNT; i++) {
      const w = BIND_HERO[BONES[i]];
      const p = PARENT[i];
      for (let k = 0; k < 3; k++) {
        bindWorld[i * 3 + k] = w[k];
        local[i * 3 + k] = w[k] - (p >= 0 ? BIND_HERO[BONES[p]][k] : 0);
      }
    }
  }
  const twist = { l: { ...TWIST_HERO.l }, r: { ...TWIST_HERO.r } };
  if (bones) {
    for (const s of ['l', 'r']) {
      const tb = bones.get(twist[s].bone);
      if (tb?.userData?.twistAxis) twist[s].axis = tb.userData.twistAxis.slice();
      if (tb?.userData?.twistFactor !== undefined) twist[s].factor = tb.userData.twistFactor;
    }
  }
  const sockets = {};
  for (const [n, d] of Object.entries(SOCKET_HERO)) {
    const sb = bones?.get(n);
    sockets[n] = sb
      ? { parent: BONE[sb.parent?.name] ?? BONE[d.parent], t: [sb.position.x, sb.position.y, sb.position.z], r: [sb.quaternion.x, sb.quaternion.y, sb.quaternion.z, sb.quaternion.w] }
      : { parent: BONE[d.parent], t: d.t.slice(), r: d.r.slice() };
  }
  const legLen = (s) => {
    const t = BONE[`thigh_${s}`];
    const c = BONE[`calf_${s}`];
    const f = BONE[`foot_${s}`];
    const d = (a, b) => Math.hypot(bindWorld[a * 3] - bindWorld[b * 3], bindWorld[a * 3 + 1] - bindWorld[b * 3 + 1], bindWorld[a * 3 + 2] - bindWorld[b * 3 + 2]);
    return [d(t, c), d(c, f)];
  };
  return { bindWorld, local, twist, sockets, legL: legLen('l'), legR: legLen('r'), hipsY: bindWorld[BONE.hips * 3 + 1] };
}

/** A fresh identity pose. */
export function createPose() {
  const p = new Float32Array(POSE_SIZE);
  for (let i = 0; i < BONE_COUNT; i++) p[i * 4 + 3] = 1;
  return p;
}

export function poseIdentity(p) {
  p.fill(0);
  for (let i = 0; i < BONE_COUNT; i++) p[i * 4 + 3] = 1;
  return p;
}

/** Sets one bone of a pose from Euler degrees (XYZ). */
export function poseSetEuler(p, bone, ex, ey, ez) {
  quatFromEulerDeg(p, (typeof bone === 'number' ? bone : BONE[bone]) * 4, ex, ey, ez);
  return p;
}

/**
 * Forward kinematics of a pose (root at the origin, identity yaw): world rotations (BONE_COUNT * 4) and world
 * positions (BONE_COUNT * 3) of every bone. Allocation-free when outRot / outPos are given.
 */
export function poseFK(rig, pose, outRot = new Float32Array(BONE_COUNT * 4), outPos = new Float32Array(BONE_COUNT * 3)) {
  const off = FK_OFF;
  for (let i = 0; i < BONE_COUNT; i++) {
    const p = PARENT[i];
    if (p < 0) {
      outRot[0] = pose[0];
      outRot[1] = pose[1];
      outRot[2] = pose[2];
      outRot[3] = pose[3];
      outPos[0] = rig.local[0];
      outPos[1] = rig.local[1];
      outPos[2] = rig.local[2];
      continue;
    }
    quatMul(outRot, i * 4, outRot, p * 4, pose, i * 4);
    off[0] = rig.local[i * 3];
    off[1] = rig.local[i * 3 + 1];
    off[2] = rig.local[i * 3 + 2];
    if (i === BONE.hips) {
      off[0] += pose[HIPS_T];
      off[1] += pose[HIPS_T + 1];
      off[2] += pose[HIPS_T + 2];
    }
    vecRotate(off, 0, outRot, p * 4, off, 0);
    outPos[i * 3] = outPos[p * 3] + off[0];
    outPos[i * 3 + 1] = outPos[p * 3 + 1] + off[1];
    outPos[i * 3 + 2] = outPos[p * 3 + 2] + off[2];
  }
  // no allocation per call when the caller passes its own arrays (the result object is cached on them)
  return outRot.fkResult || (outRot.fkResult = { rot: outRot, pos: outPos });
}
const FK_OFF = new Float32Array(3);

/**
 * World (character-space) transform of a socket from an FK result: position into outPos[0..2], rotation into
 * outRot[0..3]. A point p in socket space is outPos + outRot·p (e.g. the blade tip = (0, 0, -length)).
 */
export function socketFK(rig, fk, name, outPos, outRot) {
  const s = rig.sockets[name];
  const p = s.parent;
  quatMul(outRot, 0, fk.rot, p * 4, s.r, 0);
  vecRotate(outPos, 0, fk.rot, p * 4, s.t, 0);
  outPos[0] += fk.pos[p * 3];
  outPos[1] += fk.pos[p * 3 + 1];
  outPos[2] += fk.pos[p * 3 + 2];
  return outPos;
}
