// The lock-on camera (TERV 4.8, JK-14): where the camera looks while the character is locked onto a target.
//
// - yaw: towards the line character → target (the camera stands behind the character, looking at the point between
//   them), critically damped spring with a 0.12 s time constant;
// - pitch: automatic, so the target's lock point sits at 40 % of the picture height (from the top), same spring;
// - a close giant (< 3 m away, > 3 m tall): distance 4 m, pitch +10° (0.3 s blend);
// - large (boss) chamber near a wall: pitch rises to −25°, FOV +6° (0.5 s blend; the FOV is added by the rig);
// - tunnel mode: when the distance along the target line would be pushed below 1.5 m, the SHOULDER camera — side offset
//   0.45 m towards the freer side, pitch −28°, distance at least 1.4 m where the geometry allows it. [interpretation]
//   In a 2.4 m corridor with the target in a side chamber (90°) no camera position straight behind the character is
//   1.4 m away from the wall, so the shoulder camera may also turn its yaw off the target line by the whisker angles
//   (±25° / ±50°): the smallest turn that gives ≥ 1.4 m with the target still on the screen wins.
import { CAT } from '../phys/math.js';
import { CAMERA, DEG, pitchCurveAt } from './config.js';
import { clamp, forwardOf, lerp, projectNdc, quatFromYPR, rightOf, wrapAngle, yawOf } from './cmath.js';

const STEP_S = 1 / 60;

export function createLockCam() {
  const w = 1 / CAMERA.lockYawSpring_S;
  let yawVel = 0;
  let pitchVel = 0;
  let giant = 0;
  let chamber = 0;
  let shoulderOn = false;
  let shoulder = 0; //   0…1 blend
  let side = 1; //       −1 / +1 (camera right)
  let sideCur = 0; //    current side offset (m)
  let yawOff = 0; //     current yaw offset (rad)
  let yawOffTarget = 0;
  let offFrames = 0;
  let lastEval = -1e9;

  const state = { shoulder: 0, side: 0, yawOff: 0, framingPitch: 0, lineFree: 0 };
  const F = { x: 0, y: 0, z: 0 };
  const R = { x: 0, y: 0, z: 0 };
  const C = { x: 0, y: 0, z: 0 };
  const PV = { x: 0, y: 0, z: 0 };
  const Q = { x: 0, y: 0, z: 0, w: 1 };
  const NDC = { x: 0, y: 0, z: 0, ok: false };
  const PC = { dist: 0, fov: 0 };
  const OFFS = [0, 25, -25, 50, -50];
  const SC = {};
  const OUT = { yaw: 0, pitch: 0, giant: 0, chamber: 0 };

  /** Pitch (rad) that puts T at 40 % from the top, seen from the orbit point of yaw, a few fixed-point iterations. */
  function framingPitch(P, T, yawD, p0, tb, curDist) {
    let p = p0;
    const ndcY = 1 - 2 * CAMERA.lockScreenY;
    for (let k = 0; k < 3; k++) {
      pitchCurveAt(clamp(p / DEG, CAMERA.pitchMin, CAMERA.pitchMax), PC);
      let d = lerp(PC.dist, CAMERA.tunnelDist, tb);
      if (curDist > 0 && curDist < d) d = curDist;
      const fov = PC.fov + tb * CAMERA.tunnelFovAdd;
      forwardOf(yawD, p, F);
      C.x = P.x - F.x * d; C.y = P.y - F.y * d; C.z = P.z - F.z * d;
      const horiz = Math.hypot(T.x - C.x, T.z - C.z);
      const elev = Math.atan2(T.y - C.y, Math.max(horiz, 1e-3));
      const theta = Math.atan(ndcY * Math.tan((fov * DEG) / 2));
      p = elev - theta;
    }
    return clamp(p, CAMERA.pitchMin * DEG, CAMERA.pitchMax * DEG);
  }

  /** Chooses the shoulder side and yaw turn (see the header). castFree(from, dx, dy, dz, len) → free distance. */
  function evalShoulder(P, T, lineYaw, phys, castFree, aspect, tb) {
    let bestScore = -Infinity;
    let bestSide = side;
    let bestOff = 0;
    const len = CAMERA.tunnelDist;
    const fov = pitchCurveAt(CAMERA.shoulderPitch, PC).fov + tb * CAMERA.tunnelFovAdd;
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < OFFS.length; i++) {
        const yy = lineYaw + OFFS[i] * DEG;
        rightOf(yy, R);
        // side pivot, clipped by the walls
        PV.x = P.x + R.x * s * CAMERA.shoulderSide; PV.y = P.y; PV.z = P.z + R.z * s * CAMERA.shoulderSide;
        const sc = phys.sphereCast(P, PV, CAMERA.sphereRadius, CAT.SOLID, SC);
        if (sc.hit) {
          PV.x = P.x + R.x * s * CAMERA.shoulderSide * sc.t; PV.z = P.z + R.z * s * CAMERA.shoulderSide * sc.t;
        }
        forwardOf(yy, CAMERA.shoulderPitch * DEG, F);
        const fx = F.x, fy = F.y, fz = F.z;
        const d = castFree(PV, fx, fy, fz, len);
        C.x = PV.x - fx * d; C.y = PV.y - fy * d; C.z = PV.z - fz * d;
        quatFromYPR(yy, CAMERA.shoulderPitch * DEG, 0, Q);
        projectNdc(T, C, Q, fov, aspect, NDC);
        const onScreen = NDC.ok && Math.abs(NDC.x) <= 0.85 && Math.abs(NDC.y) <= 0.9;
        if (!onScreen) continue;
        // ≥ 1.4 m: the smallest turn wins (then the longer distance); below: the longest distance wins.
        const score = d >= CAMERA.shoulderMinDist - 1e-6 ? 100 - Math.abs(OFFS[i]) + d * 0.1 : d;
        if (score > bestScore) {
          bestScore = score;
          bestSide = s;
          bestOff = OFFS[i] * DEG;
        }
      }
    }
    side = bestSide;
    yawOffTarget = bestOff;
  }

  const api = {
    state,
    reset() {
      yawVel = 0;
      pitchVel = 0;
      giant = 0;
      chamber = 0;
      shoulderOn = false;
      shoulder = 0;
      sideCur = 0;
      yawOff = 0;
      yawOffTarget = 0;
      offFrames = 0;
      lastEval = -1e9;
    },
    release() {
      api.reset();
    },
    /** Signed side offset (m) of the pivot along the camera's right. */
    sideOffset: () => sideCur,
    adjustDist: (d) => (shoulder > 0 ? Math.max(d, CAMERA.shoulderMinDist) : d),
    step(a) {
      const { P, T, target, phys, zone, tb, aspect, frame, castFree } = a;
      const dx = T.x - P.x;
      const dz = T.z - P.z;
      const h = Math.hypot(dx, dz);
      const lineYaw = h > 0.05 ? yawOf(dx, dz) : a.yaw;

      // close giant
      const isGiant = (target.height ?? 1.85) > CAMERA.giantHeight && h < CAMERA.giantDist;
      giant = clamp(giant + (isGiant ? 1 : -1) * (STEP_S / 0.3), 0, 1);
      // large chamber, close to a wall (the last sweep pushed the camera in by a quarter or more)
      const nearWall = zone.bigChamber && a.lastDesiredDist > 0 && a.lastHitDist < 0.75 * a.lastDesiredDist;
      chamber = clamp(chamber + (nearWall ? 1 : -1) * (STEP_S / 0.5), 0, 1);

      // shoulder camera (tunnel mode only)
      if (tb > 0.5 && phys) {
        forwardOf(lineYaw, a.pitch, F);
        const free = castFree(P, F.x, F.y, F.z, CAMERA.tunnelDist);
        state.lineFree = free;
        if (!shoulderOn && free < CAMERA.shoulderTrigger) {
          shoulderOn = true;
          offFrames = 0;
          lastEval = -1e9;
        } else if (shoulderOn) {
          offFrames = free >= CAMERA.shoulderTrigger + 0.3 ? offFrames + 1 : 0;
          if (offFrames >= 20) shoulderOn = false;
        }
        if (shoulderOn && frame - lastEval >= 15) {
          lastEval = frame;
          evalShoulder(P, T, lineYaw, phys, castFree, aspect, tb);
        }
      } else {
        shoulderOn = false;
      }
      if (!shoulderOn) yawOffTarget = 0;
      shoulder = clamp(shoulder + (shoulderOn ? 1 : -1) * (STEP_S / 0.25), 0, 1);
      const sideWant = shoulderOn ? side * CAMERA.shoulderSide : 0;
      sideCur += clamp(sideWant - sideCur, -CAMERA.shoulderSide / 15, CAMERA.shoulderSide / 15);
      yawOff += (yawOffTarget - yawOff) * (1 - Math.exp(-STEP_S / 0.1));

      // targets of the springs
      const yawT = lineYaw + yawOff;
      let pitchT = framingPitch(P, T, yawT, a.pitch, tb, a.curDist);
      state.framingPitch = pitchT / DEG;
      pitchT = lerp(pitchT, CAMERA.giantPitch * DEG, giant);
      pitchT = lerp(pitchT, Math.min(pitchT, CAMERA.chamberWallPitch * DEG), chamber);
      pitchT = lerp(pitchT, CAMERA.shoulderPitch * DEG, shoulder);
      pitchT = clamp(pitchT, CAMERA.pitchMin * DEG, CAMERA.pitchMax * DEG);

      // critically damped springs (time constant 0.12 s)
      const ey = wrapAngle(a.yaw - yawT);
      yawVel += (-w * w * ey - 2 * w * yawVel) * STEP_S;
      const yaw = a.yaw + yawVel * STEP_S;
      const ep = a.pitch - pitchT;
      pitchVel += (-w * w * ep - 2 * w * pitchVel) * STEP_S;
      const pitch = a.pitch + pitchVel * STEP_S;

      state.shoulder = shoulder;
      state.side = sideCur;
      state.yawOff = yawOff;
      OUT.yaw = yaw;
      OUT.pitch = pitch;
      OUT.giant = giant;
      OUT.chamber = chamber;
      return OUT;
    },
  };
  return api;
}
