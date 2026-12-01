// W-13c: the enemy-side weapon-hold layer — a procedural layer on a humanoid27 animator (animator.js `layers`), kept
// LAST in the layer list (after the W-10b hit-life layers), so whatever the clips, the overlay blends, the additive
// flinch, the hit jolt or the hitstop tremble did to the arms, the weapon is held the way the enemy holds it:
//   grip     two hands on one hilt (the two-handed barrow-dead): the left fist is solved onto the long grip `grip2` m
//            from the right fist towards the pommel (socket +z), with the right socket's grip axis and knuckle
//            direction (the same rule as the clip generator's gripLeft, tools/animedit/gen/barrowdead-2h-clips.mjs),
//            on every frame where `grip.on` (faded in / out over `fade` frames). Two-bone IK with a pole below and
//            outside the left elbow, then the left hand's rotation.
//   bridge   a pose bridge for the upper body: when the free overlay switches (guard ↔ carry ↔ braced stance) or an
//            action hands back to the free overlay, the upper body blends from the last drawn pose over n frames
//            instead of popping (animator.playUpper swaps the clip at once).
// Pose only (character space): nothing here touches timing, hitboxes or the capsule. Cost: a few FK passes of 27
// bones per armed enemy per step, no allocation.
import { twoBoneIK } from '../anim/ik.js';
import { quatInv, quatMul, quatNormalize, quatSlerp, vecRotate } from '../anim/qmath.js';
import { BONE, BONE_COUNT, POSE_SIZE, UPPER_BODY, poseFK, socketFK } from '../anim/rig.js';

const UPPER = Int8Array.from(UPPER_BODY.map((n) => BONE[n]));
const smooth = (x) => x * x * (3 - 2 * x);

/**
 * Installs the hold layer on `anim` (a humanoid27 animator with `layers` and `rig`). o = { grip2 (m; 0 = no grip),
 * pole: [x, y, z] offset of the left elbow's pole from the grip (character space) }. Returns the controller:
 *   hold.grip.on = true | false   the two-hand grip wanted (fades over hold.grip.fade frames)
 *   hold.bridge(n)                blend the upper body from the last pose over n frames
 *   hold.keepLast()               call once per step before the animator steps: keeps the layer last in the list
 *   hold.stats                    { err (m, the last solved grip error), w }
 */
export function createHold(anim, { grip2 = 0, pole = [0.45, -0.45, -0.25] } = {}) {
  const rig = anim.rig;
  const fkRot = new Float32Array(BONE_COUNT * 4);
  const fkPos = new Float32Array(BONE_COUNT * 3);
  const last = new Float32Array(POSE_SIZE);
  const snap = new Float32Array(POSE_SIZE);
  const P = new Float32Array(3);
  const Q = new Float32Array(12);
  const T = new Float32Array(3);
  const PL = new Float32Array(3);
  const V = new Float32Array(3);
  const SL = rig.sockets.weapon_l;
  const SLinv = new Float32Array(4);
  quatInv(SLinv, 0, SL.r, 0);
  let hasLast = false;
  let bt = 0;
  let bn = 0;

  const hold = {
    grip: { on: false, w: 0, fade: 6, grip2 },
    stats: { err: 0, w: 0 },
    bridge(n) {
      if (!hasLast || n <= 0) return;
      snap.set(last);
      bt = 0;
      bn = n | 0;
    },
    keepLast() {
      const ls = anim.layers;
      if (ls[ls.length - 1] !== layer) {
        const i = ls.indexOf(layer);
        if (i >= 0) ls.splice(i, 1);
        ls.push(layer);
      }
    },
    dispose() {
      const i = anim.layers.indexOf(layer);
      if (i >= 0) anim.layers.splice(i, 1);
    },
  };

  function layer(pose, dt) {
    // the bridge: the upper body from the snapshot to the live pose
    if (bt < bn) {
      const k = smooth((bt + 1) / (bn + 1));
      for (let i = 0; i < UPPER.length; i++) {
        const b = UPPER[i] * 4;
        quatSlerp(pose, b, snap, b, pose, b, k);
      }
      if (dt) bt++;
    }
    const g = hold.grip;
    if (g.grip2 > 0) {
      if (dt) g.w = g.on ? Math.min(1, g.w + 1 / g.fade) : Math.max(0, g.w - 1 / g.fade);
      hold.stats.w = g.w;
      if (g.w > 0) solveGrip(pose, smooth(g.w));
    }
    last.set(pose);
    hasLast = true;
  }

  /** The left fist onto the long grip (weight w). */
  function solveGrip(pose, w) {
    let fk = poseFK(rig, pose, fkRot, fkPos);
    // the right socket: the grip axis; the left socket's wanted place grip2 m towards the pommel, the same basis
    socketFK(rig, fk, 'weapon_r', P, Q);
    V[0] = 0;
    V[1] = 0;
    V[2] = g2();
    vecRotate(V, 0, Q, 0, V, 0);
    T[0] = P[0] + V[0];
    T[1] = P[1] + V[1];
    T[2] = P[2] + V[2];
    // the wanted hand_l world rotation: Q · inv(socket_l local) → Q[4..7]; the hand position: T − Qh · socket_l.t
    quatMul(Q, 4, Q, 0, SLinv, 0);
    vecRotate(V, 0, Q, 4, SL.t, 0);
    T[0] -= V[0];
    T[1] -= V[1];
    T[2] -= V[2];
    // blended with the current hand
    const h = BONE.hand_l;
    T[0] = fkPos[h * 3] + (T[0] - fkPos[h * 3]) * w;
    T[1] = fkPos[h * 3 + 1] + (T[1] - fkPos[h * 3 + 1]) * w;
    T[2] = fkPos[h * 3 + 2] + (T[2] - fkPos[h * 3 + 2]) * w;
    quatSlerp(Q, 4, fkRot, h * 4, Q, 4, w);
    PL[0] = T[0] + pole[0];
    PL[1] = T[1] + pole[1];
    PL[2] = T[2] + pole[2];
    twoBoneIK(rig, pose, BONE.upperarm_l, BONE.lowerarm_l, h, T, 0, { pole: PL, keepEnd: false });
    // the hand's rotation: local = inv(world of the forearm) · wanted world
    fk = poseFK(rig, pose, fkRot, fkPos);
    quatInv(Q, 8, fkRot, BONE.lowerarm_l * 4);
    quatMul(pose, h * 4, Q, 8, Q, 4);
    quatNormalize(pose, h * 4);
    hold.stats.err = Math.hypot(fkPos[h * 3] - T[0], fkPos[h * 3 + 1] - T[1], fkPos[h * 3 + 2] - T[2]);
  }
  const g2 = () => hold.grip.grip2;

  anim.layers.push(layer);
  return hold;
}
