// The third-person camera rig (TERV 4.8, 4.9 shake / punch, JK-14, JK-19): pure logic, no three.js — it writes a
// pose { x, y, z, q, fov, near } per simulation step; camera.js interpolates it onto the THREE camera at render time.
//
// Per step (CAMERA_ORDER 950: after physics, hits and events, so the pose sees this step's character position and
// this step's trauma):
//   zone → tunnel blend (0.5 s) → yaw / pitch (free orbit: look input, R3 recenter 8 f, corridor-axis alignment,
//   whiskers; lock-on: lockcam.js framing + springs) → distance / FOV from the pitch (+ tunnel, giant, chamber) →
//   ceiling limit (zone data) → shoulder camera (tunnel + lock-on, < 1.5 m) → sphere sweep r 0.25 from the pivot
//   (1 frame in, 0.3 s out; THIN columns do not pull the camera in unless it would sit inside one; CAM_PASS pillars are
//   ignored and dithered) → hero fade (< 0.6 m, tunnel < 0.9 m) → shake (free: offset + rotation; locked: rotation
//   about the camera → target line) → FOV punch (locked: the target keeps its screen position) → near (0.05 tunnel,
//   0.10 outside).
//
// Subject (the followed character, W-08a): { x, y, z (feet, after physics), yaw (facing; 0 = −Z), pivotHeight = 1.45,
// attacking? (no corridor alignment during an attack) }. The rig writes subject.camFade (1 visible … 0.3).
import { CAT } from '../phys/math.js';
import { CAMERA, DEG, pitchCurveAt } from './config.js';
import {
  clamp, forwardOf, lerp, projectNdc, quatAxisAngle, quatConj, quatFromUnitVectors, quatFromYPR, quatMul, rightOf, rotateVec, smoothstep, wrapAngle,
} from './cmath.js';
import { createLockCam } from './lockcam.js';
import { createShake } from './shake.js';
import { createCameraZones } from './zones.js';

const STEP_S = 1 / 60;
const SOLID = CAT.SOLID;
const THIN = CAT.THIN;

/**
 * @param {object} o
 * @param {object} [o.settings]        settings store: core.shake (0…1) scales shake + punch
 * @param {() => object} o.getPhys     the physics world (sphereCast / raycast / sphereOverlap)
 * @param {object} [o.lockon]          the lock-on (lockon.js) — the rig fills its view and reads the target
 * @param {number} [o.player]
 * @param {() => number} [o.getAspect]
 */
export function createCameraRig({ settings = null, getPhys, lockon = null, player = 0, getAspect = () => 16 / 9 }) {
  const zones = createCameraZones();
  const shake = createShake();
  const lockcam = createLockCam();
  let subject = null;

  // --- orientation state (radians) ---
  let yaw = 0;
  let userPitch = CAMERA.basePitch * DEG; // free-orbit pitch WITHOUT the tunnel offset
  let pitch = userPitch; //                   effective pitch of the last step
  let wasLocked = false;
  let recenterLeft = 0;
  let recFromYaw = 0, recToYaw = 0, recFromPitch = 0, recToPitch = 0;
  // --- blends ---
  let tunnelF = 0; //     frames into the tunnel blend: 0…30 (0.5 s), smoothstepped where used
  let giantBlend = 0;
  let chamberBlend = 0;
  // --- collision ---
  let curDist = -1; //   the camera distance of the last step
  let heldIn = false; //  the last step's camera was held in by a collision (then it eases out)
  let lastHitDist = 0;
  let lastDesiredDist = 0;
  // --- fades ---
  let heroFade = 1;
  const transparent = []; // { min: {x,y,z}, max, fade, set(alpha) }

  // --- the pose (current and previous step, for render interpolation) ---
  const pose = { x: 0, y: 2, z: 5, q: { x: 0, y: 0, z: 0, w: 1 }, fov: 55, near: CAMERA.nearOutside, valid: false };
  const prev = { x: 0, y: 2, z: 5, q: { x: 0, y: 0, z: 0, w: 1 }, fov: 55, near: CAMERA.nearOutside, valid: false };
  // the base pose (before shake / punch), kept for QA and the lock-on view
  const base = { x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 }, fov: 55 };

  // --- scratch (no allocation per step) ---
  const P = { x: 0, y: 0, z: 0 }; //   pivot
  const PS = { x: 0, y: 0, z: 0 }; //  shoulder pivot
  const C = { x: 0, y: 0, z: 0 }; //   desired camera point
  const F = { x: 0, y: 0, z: 0 };
  const R = { x: 0, y: 0, z: 0 };
  const T = { x: 0, y: 0, z: 0 }; //   lock point
  const V = { x: 0, y: 0, z: 0 };
  const V2 = { x: 0, y: 0, z: 0 };
  const Q1 = { x: 0, y: 0, z: 0, w: 1 };
  const Q2 = { x: 0, y: 0, z: 0, w: 1 };
  const NDC = { x: 0, y: 0, z: 0, ok: false };
  const CAST = {};
  const CAST2 = {};
  const RAY = {};
  const DIR = { x: 0, y: 0, z: 0 };
  const PC = { dist: 0, fov: 0 };

  const state = {
    // read-only mirror for QA / debug / other systems
    mode: 'free', // 'free' | 'lock' | 'none'
    yaw: 0, pitch: 0, dist: 0, desiredDist: 0, hitDist: 0, fov: 55, near: CAMERA.nearOutside, pivotY: 0,
    tunnel: 0, inTunnel: false, bigChamber: false, ceiling: NaN, shoulder: 0, shoulderSide: 0, shoulderYaw: 0,
    heroFade: 1, heroFaded: false, chamber: 0, giant: 0, recentering: false, whiskerSteer: 0, aligning: false,
  };
  const stats = { ms: 0, avgMs: 0, maxMs: 0, steps: 0, casts: 0, heroFadedSteps: 0 };

  function shakeScale() {
    const s = settings?.core?.shake;
    return typeof s === 'number' ? clamp(s, 0, 1) : 0.7;
  }

  function sphereCast(from, to, mask, out) {
    stats.casts++;
    return getPhys().sphereCast(from, to, CAMERA.sphereRadius, mask, out);
  }

  /** Free distance of the camera sphere from `from` along unit dir up to `len` (SOLID, THIN pull-in rule). */
  function freeDist(from, dirX, dirY, dirZ, len) {
    C.x = from.x - dirX * len;
    C.y = from.y - dirY * len;
    C.z = from.z - dirZ * len;
    const c = sphereCast(from, C, SOLID, CAST);
    let d = c.hit ? c.dist : len;
    if (c.startInside) d = 0;
    // A tagged thin column between the pivot and the camera does not pull the camera in (it may look past it), but
    // the camera sphere may never end up INSIDE one.
    const phys = getPhys();
    V.x = from.x - dirX * d; V.y = from.y - dirY * d; V.z = from.z - dirZ * d;
    if (d > 0 && phys.sphereOverlap(V, CAMERA.sphereRadius, THIN) > 0) {
      const c2 = sphereCast(from, V, THIN, CAST2);
      if (c2.hit && c2.dist < d) d = c2.startInside ? 0 : c2.dist;
    }
    return d;
  }

  function startRecenter() {
    recenterLeft = CAMERA.recenterFrames;
    recFromYaw = yaw;
    recToYaw = yaw + wrapAngle((subject.yaw ?? yaw) - yaw);
    recFromPitch = userPitch;
    recToPitch = CAMERA.basePitch * DEG;
  }

  /** Segment a → b inflated by r against an AABB (slab test on the expanded box; no allocation). */
  function slab(o, d, lo, hi, t) {
    if (Math.abs(d) < 1e-9) return o < lo || o > hi ? null : t;
    let ta = (lo - o) / d;
    let tb = (hi - o) / d;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t[0]) t[0] = ta;
    if (tb < t[1]) t[1] = tb;
    return t[0] > t[1] ? null : t;
  }
  const SLAB = [0, 1];
  function segHitsBox(a, b, r, mn, mx) {
    SLAB[0] = 0;
    SLAB[1] = 1;
    return !!(slab(a.x, b.x - a.x, mn.x - r, mx.x + r, SLAB) && slab(a.y, b.y - a.y, mn.y - r, mx.y + r, SLAB) && slab(a.z, b.z - a.z, mn.z - r, mx.z + r, SLAB));
  }

  const api = {
    zones,
    shake,
    lockcam,
    pose,
    prev,
    base,
    state,
    stats,
    player,
    /** The camera yaw (W-06 / W-08a: camera-relative movement, moveToWorld(intent.move, rig.yaw)). */
    get yaw() {
      return yaw;
    },
    get subject() {
      return subject;
    },
    /** Follow a character (null: stop driving the camera). Snaps behind it on the first step. */
    follow(s) {
      subject = s;
      if (lockon) lockon.setOwner(player, s);
      if (s) {
        yaw = s.yaw ?? 0;
        userPitch = CAMERA.basePitch * DEG;
        curDist = -1;
        heldIn = false;
        pose.valid = false;
        prev.valid = false;
        tunnelF = 0;
      }
    },
    /** Free-orbit yaw / pitch (degrees) set directly (QA, cut-scenes). */
    setAngles(yawDeg, pitchDeg = CAMERA.basePitch) {
      yaw = yawDeg * DEG;
      userPitch = pitchDeg * DEG;
      recenterLeft = 0;
    },
    /** Starts the R3 recenter (also triggered by a lock-on press without a target). */
    recenter() {
      if (subject) startRecenter();
    },
    /** Snap: the next step jumps to its pose (teleport, respawn, area change). */
    snap() {
      curDist = -1;
      heldIn = false;
      pose.valid = false;
      prev.valid = false;
    },
    /** A cameraTransparent object: its world AABB { min, max } and a fade setter (alpha 1 … 0.3). */
    addTransparent(min, max, set) {
      const e = { min: { ...min }, max: { ...max }, fade: 1, set, occluding: false };
      transparent.push(e);
      return e;
    },
    removeTransparent(e) {
      const i = transparent.indexOf(e);
      if (i >= 0) transparent.splice(i, 1);
    },
    transparent,
    // --- shake / punch API (W-10): also through the bus (camera.js) ---
    addTrauma: (a) => shake.add(a),
    trauma: (kind) => shake.addKind(kind),
    slam: (x, z) => (subject ? shake.addSlam(Math.hypot(x - subject.x, z - subject.z)) : 0),
    punch: (kindOrDeg) => shake.punch(kindOrDeg),
    /** W-10c: a directional kick (degrees, frames in / out) — shake.js kick(). */
    kick: (pitch, yaw, roll, inF, outF) => shake.kick(pitch, yaw, roll, inF, outF),

    /** One simulation step. `intent`: the player's intent (W-02) or null. */
    step(frame, intent = null) {
      if (!subject) {
        state.mode = 'none';
        return;
      }
      const t0 = performance.now();
      const phys = getPhys();
      const aspect = getAspect();
      prev.x = pose.x; prev.y = pose.y; prev.z = pose.z;
      prev.q.x = pose.q.x; prev.q.y = pose.q.y; prev.q.z = pose.q.z; prev.q.w = pose.q.w;
      prev.fov = pose.fov; prev.near = pose.near; prev.valid = pose.valid;

      // --- zone and tunnel blend ---
      const zone = zones.query(subject.x, subject.y + 0.1, subject.z);
      const inTunnel = zone.tunnel;
      const tunnelN = Math.round(CAMERA.tunnelBlend_S * 60);
      tunnelF = clamp(tunnelF + (inTunnel ? 1 : -1), 0, tunnelN);
      const tunnelBlend = tunnelF / tunnelN;
      const tb = smoothstep(tunnelBlend);
      const ph = subject.pivotHeight ?? CAMERA.pivotHeight;
      const pivotH = lerp(ph, CAMERA.tunnelPivotHeight * (ph / CAMERA.pivotHeight), tb);
      P.x = subject.x; P.y = subject.y + pivotH; P.z = subject.z;

      // --- lock-on target ---
      const target = lockon ? lockon.getTarget(player) : null;
      if (lockon && lockon.takeRecenter(player)) startRecenter();
      const look = intent ? intent.look : null;
      const lookActive = !!look && (look.x !== 0 || look.y !== 0);
      const tunnelOffset = tb * (CAMERA.tunnelBasePitch - CAMERA.basePitch) * DEG;

      let fovAdd = tb * CAMERA.tunnelFovAdd;
      let distTarget;
      state.whiskerSteer = 0;
      state.aligning = false;

      if (target) {
        // ------------------------------------------------ lock-on
        if (!wasLocked) {
          lockcam.reset(yaw, pitch);
          recenterLeft = 0;
        }
        lockon.lockPoint(target, T);
        const g = lockcam.step({
          P, T, target, phys, zone, tb, aspect, yaw, pitch, frame, castFree: freeDist, lastHitDist, lastDesiredDist, curDist,
        });
        yaw = g.yaw;
        pitch = g.pitch;
        giantBlend = g.giant;
        chamberBlend = g.chamber;
        fovAdd += chamberBlend * CAMERA.chamberWallFovAdd;
        state.mode = 'lock';
        wasLocked = true;
      } else {
        // ------------------------------------------------ free orbit
        if (wasLocked) {
          // keep the view where the lock left it
          userPitch = pitch - tunnelOffset;
          wasLocked = false;
          lockcam.release();
        }
        giantBlend = 0;
        chamberBlend = 0;
        if (recenterLeft > 0) {
          const k = (CAMERA.recenterFrames - recenterLeft + 1) / CAMERA.recenterFrames;
          yaw = lerp(recFromYaw, recToYaw, k);
          userPitch = lerp(recFromPitch, recToPitch, k);
          recenterLeft--;
        } else {
          if (lookActive) {
            yaw -= look.x;
            userPitch -= look.y;
          }
          const mv = intent ? intent.move : null;
          const moving = !!mv && mv.mag > 0.1;
          // Corridor axis (tunnel, no lock-on): while the stick points forward the yaw eases onto the axis in 0.6 s.
          if (inTunnel && !lookActive && mv && mv.mag > 0.3 && mv.y >= 0.7 * mv.mag && !subject.attacking && Number.isFinite(zone.axisYaw)) {
            let a = zone.axisYaw;
            if (Math.abs(wrapAngle(a - yaw)) > Math.PI / 2) a += Math.PI;
            const err = wrapAngle(a - yaw);
            yaw += err * (1 - Math.exp(-STEP_S / (CAMERA.corridorAlign_S / 3)));
            state.aligning = true;
          } else if (!inTunnel && moving && !lookActive && phys) {
            // Whiskers ±25°, ±50° (open ground): steer away from a side obstacle; the player's own rotation wins.
            const want = pitchCurveAt(clamp(userPitch / DEG, CAMERA.pitchMin, CAMERA.pitchMax), PC).dist;
            let left = 1;
            let right = 1;
            for (let i = 0; i < CAMERA.whiskerDeg.length; i++) {
              const w = CAMERA.whiskerDeg[i] * DEG;
              for (let s = -1; s <= 1; s += 2) {
                // backward direction of (yaw + s·w): b = (sin, 0, cos)
                const yy = yaw + s * w;
                DIR.x = Math.sin(yy); DIR.y = 0; DIR.z = Math.cos(yy);
                stats.casts++;
                const r = phys.raycast(P, DIR, want, SOLID, RAY);
                const f = r.hit ? r.dist / want : 1;
                // s = +1 rotates the backward vector towards the camera's right
                if (s > 0) right = Math.min(right, f);
                else left = Math.min(left, f);
              }
            }
            const asym = right - left; // > 0: the left side is more blocked → turn so the camera moves right
            if (Math.abs(asym) > 0.1) {
              const steer = Math.sign(asym) * Math.min(1, (Math.abs(asym) - 0.1) / 0.4) * CAMERA.whiskerSteerDegPerS * DEG * STEP_S;
              yaw += steer;
              state.whiskerSteer = steer;
            }
          }
        }
        userPitch = clamp(userPitch, CAMERA.pitchMin * DEG - tunnelOffset, CAMERA.pitchMax * DEG - tunnelOffset);
        pitch = clamp(userPitch + tunnelOffset, CAMERA.pitchMin * DEG, CAMERA.pitchMax * DEG);
        state.mode = 'free';
      }
      yaw = wrapAngle(yaw);

      // --- distance / FOV from the pitch, tunnel, giant ---
      pitchCurveAt(pitch / DEG, PC);
      distTarget = lerp(PC.dist, CAMERA.tunnelDist, tb);
      distTarget = lerp(distTarget, CAMERA.giantCamDist, giantBlend);
      if (target) distTarget = lockcam.adjustDist(distTarget);
      let fov = PC.fov + fovAdd;

      // --- ceiling limit (zone data): camera height ≤ ceiling − 0.35 ---
      state.ceiling = zone.ceiling;
      if (Number.isFinite(zone.ceiling)) {
        const rise = zone.ceiling - CAMERA.ceilingMargin - P.y;
        if (rise <= 0) {
          if (pitch < 0) pitch = 0;
        } else if (-pitch > 0 && distTarget * Math.sin(-pitch) > rise) {
          pitch = -Math.asin(clamp(rise / distTarget, 0, 1));
        }
        if (!target) userPitch = pitch - tunnelOffset;
      }

      // --- shoulder pivot (lockcam decides side and blend) ---
      const sideAmt = target ? lockcam.sideOffset() : 0;
      rightOf(yaw, R);
      PS.x = P.x; PS.y = P.y; PS.z = P.z;
      // A pivot inside geometry (a very low crawlway) is lowered until the sphere is free.
      if (phys && phys.sphereOverlap(P, CAMERA.sphereRadius, SOLID) > 0) {
        for (let k = 0; k < 8 && P.y > subject.y + 0.4; k++) {
          P.y -= 0.1;
          if (phys.sphereOverlap(P, CAMERA.sphereRadius, SOLID) === 0) break;
        }
        PS.y = P.y;
      }
      if (sideAmt !== 0 && phys) {
        V2.x = P.x + R.x * sideAmt; V2.y = P.y; V2.z = P.z + R.z * sideAmt;
        const c = sphereCast(P, V2, SOLID, CAST);
        const k = c.hit ? c.t : 1;
        PS.x = P.x + R.x * sideAmt * k; PS.z = P.z + R.z * sideAmt * k;
      }

      // --- collision: sphere sweep from the (shoulder) pivot ---
      forwardOf(yaw, pitch, F);
      const hit = phys ? freeDist(PS, F.x, F.y, F.z, distTarget) : distTarget;
      lastHitDist = hit;
      lastDesiredDist = distTarget;
      // In: on the very step the sweep is shorter. Out: only a camera that the collision held in eases back (0.3 s,
      // 98 %); an unobstructed camera follows changes of the desired distance (pitch curve, tunnel blend) at once.
      if (curDist < 0 || hit <= curDist || !heldIn) curDist = hit;
      else {
        curDist += (hit - curDist) * (1 - Math.exp(-STEP_S / (CAMERA.outTime_S / 4)));
        if (hit - curDist < 1e-3) curDist = hit;
      }
      heldIn = curDist < distTarget - 1e-3;
      base.x = PS.x - F.x * curDist;
      base.y = PS.y - F.y * curDist;
      base.z = PS.z - F.z * curDist;
      quatFromYPR(yaw, pitch, 0, base.q);
      base.fov = fov;

      // --- hero fade: the pivot-to-camera distance ---
      const fadeDist = Math.hypot(base.x - P.x, base.y - P.y, base.z - P.z);
      const thr = inTunnel || tb > 0.5 ? CAMERA.heroFadeDistTunnel : CAMERA.heroFadeDist;
      state.heroFaded = fadeDist < thr;
      if (state.heroFaded) stats.heroFadedSteps++;
      const heroTarget = state.heroFaded ? CAMERA.heroFadeAlpha : 1;
      heroFade += clamp(heroTarget - heroFade, -1 / 6, 1 / 6); // 6 f fade
      subject.camFade = heroFade;

      // --- shake + FOV punch ---
      const sh = shake.step(shakeScale());
      pose.x = base.x; pose.y = base.y; pose.z = base.z;
      pose.q.x = base.q.x; pose.q.y = base.q.y; pose.q.z = base.q.z; pose.q.w = base.q.w;
      pose.fov = fov + sh.fovAdd;
      if (target) {
        // Locked: the target keeps its screen position — shake = rotation about the camera → target line, and the FOV
        // punch is compensated by turning the camera so the target's NDC stays the same.
        projectNdc(T, base, base.q, fov, aspect, NDC);
        if (sh.amount > 0) {
          V.x = T.x - base.x; V.y = T.y - base.y; V.z = T.z - base.z;
          const l = Math.hypot(V.x, V.y, V.z);
          if (l > 1e-4) {
            quatAxisAngle(V.x / l, V.y / l, V.z / l, sh.yaw + sh.roll, Q1);
            quatMul(Q1, pose.q, pose.q);
          }
        }
        if (sh.fovAdd !== 0 && NDC.ok) {
          // current view-space direction of T
          V.x = T.x - base.x; V.y = T.y - base.y; V.z = T.z - base.z;
          rotateVec(quatConj(pose.q, Q2), V, V);
          let l = Math.hypot(V.x, V.y, V.z);
          V.x /= l; V.y /= l; V.z /= l;
          const tf = Math.tan((pose.fov * DEG) / 2);
          V2.x = NDC.x * tf * aspect; V2.y = NDC.y * tf; V2.z = -1;
          l = Math.hypot(V2.x, V2.y, V2.z);
          V2.x /= l; V2.y /= l; V2.z /= l;
          quatFromUnitVectors(V, V2, Q1); // R: v̂ → d'
          quatMul(pose.q, quatConj(Q1, Q2), pose.q); // q' = q · R⁻¹
        }
      } else if (sh.amount > 0) {
        // Free: offset (kept out of geometry by a short sweep) + local rotation.
        V.x = base.x + sh.x; V.y = base.y + sh.y; V.z = base.z + sh.z;
        if (phys) {
          const c = sphereCast(base, V, SOLID, CAST2);
          const k = c.hit ? c.t : 1;
          pose.x = base.x + sh.x * k; pose.y = base.y + sh.y * k; pose.z = base.z + sh.z * k;
        } else {
          pose.x = V.x; pose.y = V.y; pose.z = V.z;
        }
        quatFromYPR(sh.yaw, sh.pitch, sh.roll, Q1);
        quatMul(pose.q, Q1, pose.q);
      }
      // W-10c: the directional kick — a local rotation on top (free and locked: a blow is allowed to nudge the frame)
      if (sh.kicking) {
        quatFromYPR(sh.kickYaw, sh.kickPitch, sh.kickRoll, Q1);
        quatMul(pose.q, Q1, pose.q);
      }
      pose.near = tunnelBlend > 0 ? CAMERA.nearTunnel : CAMERA.nearOutside;
      pose.valid = true;
      if (!prev.valid) {
        prev.x = pose.x; prev.y = pose.y; prev.z = pose.z;
        prev.q.x = pose.q.x; prev.q.y = pose.q.y; prev.q.z = pose.q.z; prev.q.w = pose.q.w;
        prev.fov = pose.fov; prev.near = pose.near; prev.valid = true;
      }

      // --- cameraTransparent pillars: dither while they stand between the camera and the pivot (or hold it) ---
      for (let i = 0; i < transparent.length; i++) {
        const e = transparent[i];
        e.occluding = segHitsBox(pose, P, CAMERA.sphereRadius + 0.05, e.min, e.max);
        const want = e.occluding ? CAMERA.transparentFadeAlpha : 1;
        const nf = e.fade + clamp(want - e.fade, -1 / 8, 1 / 8);
        if (nf !== e.fade) {
          e.fade = nf;
          if (e.set) e.set(nf);
        }
      }

      // --- the lock-on view for the next step ---
      if (lockon) {
        const v = lockon.view(player);
        v.x = base.x; v.y = base.y; v.z = base.z;
        v.q.x = base.q.x; v.q.y = base.q.y; v.q.z = base.q.z; v.q.w = base.q.w;
        v.fov = base.fov; v.aspect = aspect;
        v.fx = F.x; v.fy = F.y; v.fz = F.z;
        v.valid = true;
        v.byRig = true;
      }

      // --- mirror ---
      state.yaw = yaw / DEG;
      state.pitch = pitch / DEG;
      state.dist = curDist;
      state.desiredDist = distTarget;
      state.hitDist = hit;
      state.fov = pose.fov;
      state.near = pose.near;
      state.pivotY = P.y;
      state.tunnel = tunnelBlend;
      state.inTunnel = inTunnel;
      state.bigChamber = zone.bigChamber;
      state.heroFade = heroFade;
      state.chamber = chamberBlend;
      state.giant = giantBlend;
      state.shoulder = target ? lockcam.state.shoulder : 0;
      state.shoulderSide = target ? lockcam.state.side : 0;
      state.shoulderYaw = target ? lockcam.state.yawOff / DEG : 0;
      state.recentering = recenterLeft > 0;

      const ms = performance.now() - t0;
      stats.ms = ms;
      stats.steps++;
      if (ms > stats.maxMs) stats.maxMs = ms;
      stats.avgMs += (ms - stats.avgMs) * (stats.steps < 60 ? 1 / stats.steps : 1 / 60);
    },
  };
  return api;
}
