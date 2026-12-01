// W-29: the high, fixed-yaw 3/4 camera (TERV-2 1.2) — pure logic like rig.js (no three.js, runs in node tests). It
// drives the SAME rig object as the shoulder camera (rig.pose / rig.prev / rig.base, the rig's shake, the lock-on
// view), so camera.js interpolates and applies it unchanged; camera.js decides per step which of the two drives.
//
// Per step:
//   camera volume (src/data/camera-volumes.js; the smallest containing volume wins, 1 m exit hysteresis) → the
//   volume's yaw / distance / pitch / FOV, eased over 1.0 s (ease-in-out) → fight framing (lock-on target > 8 m or ≥ 3
//   enemies in combat: 20 m, up to 26 m while a far target is cut off, inside ×1.25, in 0.6 s; a big target +2 m; the focus
//   slides towards the target, the hero kept in the middle half of the frame) → focus smoothing → peek (look input: ±30° yaw, ±8° pitch about the focus, back
//   in 1.5 s after release) → vista (a scripted 6 s view, blended in and out) → terrain guard (the camera → focus line
//   kept above the heightfield) → shake (rotation scaled down) and FOV punch → the lock-on view in "hero" mode (the
//   ±70° / 18 m acquisition cone around the hero's facing or the left stick, lockon.js).
//
// Movement (rig.yaw while this mode drives): the volume yaw WITHOUT the peek; when a transition starts the old yaw
// holds for 0.4 s while the stick is held (the hero does not turn at a volume border), then eases over.
import { clamp, lerp, quatFromYPR, quatMul, smoothstep, wrapAngle } from './cmath.js';
import { DEG, TOPDOWN as TD } from './config.js';

const STEP_S = 1 / 60;
const N_YAW = Math.round(TD.yawBlend_S * 60);
const N_HOLD = Math.round(TD.moveHold_S * 60);
const N_PEEK = Math.round(TD.peekBack_S * 60);
const N_VISTA = Math.round(TD.vistaBlend_S * 60);
/** W-46: a volume with `noGuard` (the cut-away barrows: the mound above is hidden) eases the terrain guard out / in. */
const N_GUARD = 30;
const ACTIVE_STATES = new Set(['combat', 'alert']);

/** Camera parameters of a volume (or the area base) with the defaults of its kind filled in. */
export function paramsOf(v, base, out = {}) {
  const interior = v && v.kind === 'interior';
  out.id = v ? v.id : null;
  out.kind = interior ? 'interior' : 'outdoor';
  out.yaw = v && Number.isFinite(v.yaw) ? v.yaw : Number.isFinite(base?.yaw) ? base.yaw : 0;
  out.dist = v && Number.isFinite(v.dist) ? v.dist : interior ? TD.interiorDist : Number.isFinite(base?.dist) ? base.dist : TD.dist;
  out.pitch = (v && Number.isFinite(v.pitch) ? v.pitch : interior ? TD.interiorPitch : Number.isFinite(base?.pitch) ? base.pitch : TD.pitch) * DEG;
  out.fov = v && Number.isFinite(v.fov) ? v.fov : Number.isFinite(base?.fov) ? base.fov : TD.fov;
  return out;
}

/** Is the world point (x, y, z) inside the volume, grown by `margin` metres? */
export function inVolume(v, x, y, z, margin = 0) {
  return x >= v.x0 - margin && x <= v.x1 + margin && z >= v.z0 - margin && z <= v.z1 + margin && y >= v.y0 - margin && y <= v.y1 + margin;
}

/**
 * @param {object} o
 * @param {object} o.rig            the camera rig (rig.js) whose pose this mode writes
 * @param {object} [o.lockon]       lockon.js (target, view)
 * @param {() => object} [o.getPhys]   physics world (terrain heightfield for the terrain guard)
 * @param {() => number} [o.getAspect]
 * @param {object} [o.settings]     the settings store (core.shake)
 * @param {number} [o.player]
 */
export function createTopdown({ rig, lockon = null, getPhys = () => null, getAspect = () => 16 / 9, settings = null, player = 0 }) {
  const pose = rig.pose;
  const prev = rig.prev;
  const base = rig.base;
  let set = null; //       the area's volume set (camera-volumes.js volumesFor)
  let cur = null; //       the current volume (null: the area base)
  const camFrom = { yaw: 0, pitch: TD.pitch * DEG, dist: TD.dist, fov: TD.fov };
  const camTo = paramsOf(null, null);
  const cam = { yaw: 0, pitch: TD.pitch * DEG, dist: TD.dist, fov: TD.fov };
  let transF = N_YAW; //   frames into the volume transition (N_YAW = settled)
  let fightExtra = 0; //   the fight distance on top of the volume distance (blended)
  let fitExtra = 0; //     the extra distance that fits a far lock-on target into the frame
  let fresh = true; //     the next step snaps (follow, snap, area change)
  let guardW = 1; //       W-46: the terrain guard's weight (0 inside a `noGuard` volume)
  const F = { x: 0, y: 0, z: 0 }; // the smoothed focus
  // peek
  let peekYaw = 0, peekPitch = 0, peekIdle = 1e9, peekRet = -1, peekY0 = 0, peekP0 = 0;
  // movement yaw
  let moveYaw = 0, moveHold = 0, moveFrom = 0;
  // vista
  const played = new Set();
  let vista = null; //     { spec, t (frames), end (frames), out (frame the ramp-down started or -1) }
  let fightProvider = null;
  const fight = { target: null, active: 0, big: false };

  // scratch
  const W = { x: 0, y: 0, z: 0 }; //   wanted focus
  const Q1 = { x: 0, y: 0, z: 0, w: 1 };
  const QV = { x: 0, y: 0, z: 0, w: 1 };
  const VP = { x: 0, y: 0, z: 0 };
  const TS = {};
  const PRM = {};

  const state = {
    mode: 'w34', volume: null, kind: 'outdoor', yaw: 0, pitch: TD.pitch, dist: TD.dist, fov: TD.fov, transition: 1,
    peekYaw: 0, peekPitch: 0, vista: null, moveYaw: 0, fightDist: 0, target: false, active: 0, big: false, slide: 0,
    terrainLift: 0, heroNdcX: 0, heroNdcY: 0, targetNdcX: 0, targetNdcY: 0, fitExtra: 0,
  };
  const stats = { steps: 0, volumeChanges: 0, vistas: 0, terrainLifts: 0 };

  function shakeScale() {
    const s = settings?.core?.shake;
    return typeof s === 'number' ? clamp(s, 0, 1) : 0.7;
  }

  /** The current volume of a point, with the exit hysteresis. */
  function pickVolume(x, y, z) {
    if (!set) return null;
    let best = null;
    for (let i = 0; i < set.volumes.length; i++) {
      const v = set.volumes[i]; // sorted by area: the first hit is the smallest
      if (inVolume(v, x, y, z)) {
        best = v;
        break;
      }
    }
    if (best === cur) return cur;
    // keep the current volume while still within its margin, unless a SMALLER volume took over (nested room)
    if (cur && inVolume(cur, x, y, z, TD.volumeExit) && (!best || best.area >= cur.area)) return cur;
    return best;
  }

  function defaultFight() {
    const t = lockon ? lockon.getTarget(player) : null;
    fight.target = t;
    fight.big = !!t && (t.height ?? 1.85) > TD.bigHeight;
    fight.active = 0;
    return fight;
  }

  function startTransition() {
    camFrom.yaw = cam.yaw; camFrom.pitch = cam.pitch; camFrom.dist = cam.dist; camFrom.fov = cam.fov;
    transF = 0;
    moveFrom = moveYaw;
    moveHold = N_HOLD;
    stats.volumeChanges++;
  }

  const api = {
    state,
    stats,
    focus: F,
    params: TD,
    /** QA / captures: a fixed focus { x, y, z, dist? } instead of the hero (null: follow the hero). */
    override: null,
    /** The yaw for camera-relative movement (radians, rig convention). */
    get moveYaw() {
      return moveYaw;
    },
    /** The volume set (camera-volumes.js volumesFor) — null: the plain base camera (yaw 0). */
    setVolumes(s) {
      set = s;
      cur = null;
      played.clear();
      fresh = true;
    },
    get volumes() {
      return set;
    },
    get volume() {
      return cur;
    },
    /** The interior volume containing a world point (null: none) — camera.js keeps the 3/4 camera there. */
    interiorAt(x, y, z) {
      if (!set) return null;
      for (let i = 0; i < set.volumes.length; i++) {
        const v = set.volumes[i];
        if (v.kind === 'interior' && inVolume(v, x, y, z, v === cur ? TD.volumeExit : 0)) return v;
      }
      return null;
    },
    /** fn() → { target, active, big } (default: the lock-on target, no enemy count). */
    setFightProvider(fn) {
      fightProvider = fn;
    },
    /** The next step snaps to its pose (teleport, respawn, mode switch). */
    snap() {
      fresh = true;
    },
    /** Starts a vista by id (from the set) or a spec { x, z (focus), up, yaw (rig rad), pitch, dist, dur }. */
    vista(idOrSpec) {
      const spec = typeof idOrSpec === 'string' ? set?.vistas.find((v) => v.id === idOrSpec) : idOrSpec;
      if (!spec) return false;
      const dur = Math.round((spec.dur ?? TD.vistaDur_S) * 60);
      vista = { spec, t: 0, end: dur, out: -1 };
      if (spec.id) played.add(spec.id);
      stats.vistas++;
      return true;
    },
    /** Ends the running vista (blends back over vistaBlend_S). */
    endVista() {
      if (vista && vista.out < 0) vista.out = vista.t;
    },
    get vistaOn() {
      return !!vista;
    },
    /** One simulation step (the caller copied nothing: this saves rig.prev itself). */
    step(frame, intent = null) {
      const s = rig.subject;
      if (!s) return;
      prev.x = pose.x; prev.y = pose.y; prev.z = pose.z;
      prev.q.x = pose.q.x; prev.q.y = pose.q.y; prev.q.z = pose.q.z; prev.q.w = pose.q.w;
      prev.fov = pose.fov; prev.near = pose.near; prev.valid = pose.valid;
      const snap = fresh || !pose.valid;
      const aspect = getAspect();
      const ov = api.override;

      // --- the volume and its transition
      const v = pickVolume(s.x, s.y + 0.1, s.z);
      paramsOf(v, set?.base, PRM);
      if (snap) {
        cur = v;
        Object.assign(camTo, PRM);
        cam.yaw = PRM.yaw; cam.pitch = PRM.pitch; cam.dist = PRM.dist; cam.fov = PRM.fov;
        transF = N_YAW;
        moveYaw = PRM.yaw;
        moveHold = 0;
      } else if (v !== cur || PRM.yaw !== camTo.yaw || PRM.dist !== camTo.dist || PRM.pitch !== camTo.pitch || PRM.fov !== camTo.fov) {
        cur = v;
        startTransition();
        Object.assign(camTo, PRM);
      }
      if (transF < N_YAW) {
        transF++;
        const k = smoothstep(transF / N_YAW);
        cam.yaw = wrapAngle(camFrom.yaw + wrapAngle(camTo.yaw - camFrom.yaw) * k);
        cam.pitch = lerp(camFrom.pitch, camTo.pitch, k);
        cam.dist = lerp(camFrom.dist, camTo.dist, k);
        cam.fov = lerp(camFrom.fov, camTo.fov, k);
      }

      // --- movement yaw: the old direction holds 0.4 s while the stick is held, then eases over
      const mv = intent ? intent.move : null;
      const moving = !!mv && mv.mag > 0.1;
      if (!moving || snap) {
        moveYaw = cam.yaw;
        moveHold = 0;
      } else if (moveHold > 0) {
        moveHold--;
        moveYaw = moveFrom;
      } else {
        moveYaw = wrapAngle(moveYaw + wrapAngle(cam.yaw - moveYaw) * (1 - Math.exp(-STEP_S / 0.12)));
      }

      // --- fight framing
      const fg = fightProvider ? fightProvider() : defaultFight();
      const t = fg.target;
      let tdx = 0, tdz = 0, td = 0;
      if (t) {
        tdx = t.x - s.x;
        tdz = t.z - s.z;
        td = Math.hypot(tdx, tdz);
      }
      const fightOn = (!!t && td > TD.fightFarDist) || fg.active >= TD.fightActive;
      const inside = camTo.kind === 'interior';
      let wantExtra = 0;
      if (fightOn) wantExtra = (inside ? cam.dist * TD.fightRatioInterior : Math.max(TD.distFight, cam.dist)) - cam.dist;
      // a far (or uphill) target that the frame still cuts off: a little more distance, up to distFightMax (closed
      // loop on the target's place in the last frame)
      if (t && fightOn && !inside) {
        const ty = Math.max(Math.abs(state.targetNdcX) / TD.fightFitX, Math.abs(state.targetNdcY) / TD.fightFitY);
        if (ty > 1) fitExtra = Math.min(TD.distFightMax - Math.max(TD.distFight, cam.dist), fitExtra + 0.1);
        else if (ty < 0.85) fitExtra = Math.max(0, fitExtra - 0.05);
      } else fitExtra = Math.max(0, fitExtra - 0.05);
      wantExtra += fitExtra;
      if (fg.big) wantExtra += TD.bigExtra;
      if (ov && Number.isFinite(ov.dist)) wantExtra = 0;
      fightExtra = snap ? wantExtra : fightExtra + (wantExtra - fightExtra) * (1 - Math.exp(-STEP_S / (TD.dist_S / 3)));
      const dist = ov && Number.isFinite(ov.dist) ? ov.dist : cam.dist + fightExtra;

      // --- the wanted focus: the pivot, a lead along the view, the lock-on slide
      const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
      // horizontal forward (−sin yaw, −cos yaw) and right (cos yaw, −sin yaw)
      const fx = -sy, fz = -cy, rx = cy, rz = -sy;
      const halfH = dist * Math.tan((cam.fov * DEG) / 2);
      const sinP = Math.max(0.2, Math.sin(-cam.pitch));
      const lead = ((TD.screenY - 0.5) * 2 * halfH) / sinP; // the hero below the centre: the focus ahead of him
      W.x = ov ? ov.x : s.x + fx * lead;
      W.y = ov ? ov.y : s.y + TD.pivot;
      W.z = ov ? ov.z : s.z + fz * lead;
      let slide = 0;
      if (t && !ov && td > 1e-3) {
        const k = Math.min(TD.midK, TD.midMax / td);
        // split into the screen axes and keep the hero inside the middle half of the frame
        let sr = (tdx * rx + tdz * rz) * k;
        let sf = (tdx * fx + tdz * fz) * k;
        // the hero sits a = lead + sf behind the focus (along the ground): his NDC y is
        // −a·sinP / ((dist − a·cosP)·tan(fov/2)), his NDC x is sr / ((dist − a·cosP)·tan(fov/2)·aspect)
        const kk = TD.heroKeep * Math.tan((cam.fov * DEG) / 2);
        const cosP = Math.cos(cam.pitch);
        const aMax = (kk * dist) / (sinP + kk * cosP);
        const aMin = -(kk * dist) / Math.max(1e-3, sinP - kk * cosP);
        sf = clamp(sf, aMin - lead, aMax - lead);
        const maxR = kk * aspect * (dist - (lead + sf) * cosP);
        sr = clamp(sr, -maxR, maxR);
        W.x += rx * sr + fx * sf;
        W.z += rz * sr + fz * sf;
        slide = Math.hypot(sr, sf);
      }
      if (snap) {
        F.x = W.x; F.y = W.y; F.z = W.z;
      } else {
        const k = 1 - Math.exp(-STEP_S / TD.follow_S);
        const ky = 1 - Math.exp(-STEP_S / TD.followY_S);
        F.x += (W.x - F.x) * k;
        F.y += (W.y - F.y) * ky;
        F.z += (W.z - F.z) * k;
      }

      // --- peek (look input; not under lock-on or during a vista)
      const look = intent ? intent.look : null;
      const lookOn = !!look && (look.x !== 0 || look.y !== 0) && !t && !vista;
      if (snap) {
        peekYaw = 0; peekPitch = 0; peekIdle = 1e9; peekRet = -1;
      } else if (lookOn) {
        peekYaw = clamp(peekYaw - look.x * TD.peekGain, -TD.peekYaw * DEG, TD.peekYaw * DEG);
        peekPitch = clamp(peekPitch - look.y * TD.peekGain, -TD.peekPitch * DEG, TD.peekPitch * DEG);
        peekIdle = 0;
        peekRet = -1;
      } else {
        peekIdle++;
        if ((peekIdle >= TD.peekRelease || t || vista) && peekRet < 0 && (peekYaw !== 0 || peekPitch !== 0)) {
          peekRet = 0;
          peekY0 = peekYaw;
          peekP0 = peekPitch;
        }
        if (peekRet >= 0) {
          peekRet++;
          const k = smoothstep(peekRet / N_PEEK);
          peekYaw = peekY0 * (1 - k);
          peekPitch = peekP0 * (1 - k);
          if (peekRet >= N_PEEK) {
            peekYaw = 0;
            peekPitch = 0;
            peekRet = -1;
          }
        }
      }

      // --- the base pose: orbit about the focus
      let yaw = cam.yaw + peekYaw;
      let pitch = clamp(cam.pitch + peekPitch, -89 * DEG, -5 * DEG);
      let px = F.x, py = F.y, pz = F.z, pdist = dist;

      // --- vista: triggers (once per visit), cancel on a command or a lock-on, blend in / out
      if (set && !vista && !ov) {
        for (let i = 0; i < set.vistas.length; i++) {
          const vs = set.vistas[i];
          if (vs.once && played.has(vs.id)) continue;
          if (Math.hypot(s.x - vs.x, s.z - vs.z) <= vs.r) {
            api.vista(vs);
            break;
          }
        }
      }
      let vw = 0;
      if (vista) {
        const c = intent ? intent.cmd : null;
        if (vista.out < 0 && (t || (c && (c.light || c.heavy || c.roll || c.lockOn)) || vista.t >= vista.end - N_VISTA)) vista.out = vista.t;
        vista.t++;
        const kin = smoothstep(vista.t / N_VISTA);
        const kout = vista.out >= 0 ? 1 - smoothstep((vista.t - vista.out) / N_VISTA) : 1;
        vw = Math.min(kin, kout);
        const vs = vista.spec;
        const vYaw = Number.isFinite(vs.yaw) ? vs.yaw : cam.yaw;
        const vPitch = (Number.isFinite(vs.pitch) ? vs.pitch : TD.vistaPitch) * DEG;
        const vDist = Number.isFinite(vs.dist) ? vs.dist : cam.dist;
        const ground = s.y; // the focus height follows the hero's feet (vista points are on walkable ground)
        yaw = wrapAngle(yaw + wrapAngle(vYaw - yaw) * vw);
        pitch = lerp(pitch, vPitch, vw);
        px = lerp(px, vs.fx, vw);
        py = lerp(py, ground + (vs.up ?? 1.5), vw);
        pz = lerp(pz, vs.fz, vw);
        pdist = lerp(pdist, vDist, vw);
        if (vista.out >= 0 && vista.t - vista.out >= N_VISTA) vista = null;
      }

      // camera = focus − forward · dist; forward = (−sin yaw · cos p, sin p, −cos yaw · cos p)
      const cp = Math.cos(pitch);
      let bx = px + Math.sin(yaw) * cp * pdist;
      let by = py - Math.sin(pitch) * pdist;
      let bz = pz + Math.cos(yaw) * cp * pdist;

      // --- terrain guard: the camera → focus line stays above the heightfield (a hill behind the hero)
      let lift = 0;
      const hf = getPhys()?.terrain;
      const noGuard = !!(cur && cur.noGuard);
      guardW = snap ? (noGuard ? 0 : 1) : clamp(guardW + (noGuard ? -1 : 1) / N_GUARD, 0, 1);
      if (hf && hf.sample && guardW > 0) {
        for (let i = 1; i <= 3; i++) {
          const f = i / 3; // fraction from the focus to the camera
          const x = px + (bx - px) * f, z = pz + (bz - pz) * f, y = py + (by - py) * f;
          if (hf.sample(x, z, TS)) {
            const need = (TS.h + 1.2 - y) / f;
            if (need > lift) lift = need;
          }
        }
      }
      lift *= guardW;
      if (lift > 0) {
        by += lift;
        const hd = Math.hypot(bx - px, bz - pz);
        pitch = -Math.atan2(by - py, hd);
        stats.terrainLifts++;
      }
      quatFromYPR(yaw, pitch, 0, QV);
      base.x = bx; base.y = by; base.z = bz;
      base.q.x = QV.x; base.q.y = QV.y; base.q.z = QV.z; base.q.w = QV.w;
      base.fov = cam.fov;

      // --- shake (the rig's own, rotation scaled down) and the FOV punch
      const sh = rig.shake.step(shakeScale());
      pose.x = bx + sh.x;
      pose.y = by + sh.y;
      pose.z = bz + sh.z;
      pose.q.x = QV.x; pose.q.y = QV.y; pose.q.z = QV.z; pose.q.w = QV.w;
      if (sh.amount > 0) {
        quatFromYPR(sh.yaw * TD.rotShake, sh.pitch * TD.rotShake, sh.roll * TD.rotShake, Q1);
        quatMul(pose.q, Q1, pose.q);
      }
      if (sh.kicking) {
        quatFromYPR(sh.kickYaw * TD.rotShake, sh.kickPitch * TD.rotShake, sh.kickRoll * TD.rotShake, Q1);
        quatMul(pose.q, Q1, pose.q);
      }
      pose.fov = cam.fov + sh.fovAdd * TD.fovPunch;
      pose.near = TD.near;
      pose.valid = true;
      if (!prev.valid || snap) {
        prev.x = pose.x; prev.y = pose.y; prev.z = pose.z;
        prev.q.x = pose.q.x; prev.q.y = pose.q.y; prev.q.z = pose.q.z; prev.q.w = pose.q.w;
        prev.fov = pose.fov; prev.near = pose.near; prev.valid = true;
      }
      s.camFade = 1;
      fresh = false;

      // --- the lock-on view: the camera itself (visibility rays, switching on the screen) + the hero-centred cone
      if (lockon) {
        const lv = lockon.view(player);
        lv.x = bx; lv.y = by; lv.z = bz;
        lv.q.x = QV.x; lv.q.y = QV.y; lv.q.z = QV.z; lv.q.w = QV.w;
        lv.fov = cam.fov; lv.aspect = aspect;
        lv.fx = -Math.sin(yaw) * Math.cos(pitch); lv.fy = Math.sin(pitch); lv.fz = -Math.cos(yaw) * Math.cos(pitch);
        lv.valid = true;
        lv.byRig = true;
        lv.mode = 'hero';
        lv.cone = TD.lockConeDeg;
        lv.acquire = TD.lockAcquireDist;
        // the cone's axis: the left stick when held (screen-relative), else the hero's facing
        if (moving) {
          const myS = Math.sin(moveYaw), myC = Math.cos(moveYaw);
          lv.dx = myC * mv.x - myS * mv.y;
          lv.dz = -myS * mv.x - myC * mv.y;
        } else {
          const hy = s.yaw ?? 0;
          lv.dx = -Math.sin(hy);
          lv.dz = -Math.cos(hy);
        }
      }

      // --- the hero's and the target's place in the frame (fight framing; QA)
      const ndc = (x, y, z, out, kx, ky) => {
        VP.x = x - bx; VP.y = y - by; VP.z = z - bz;
        // into camera space: rotate by the inverse of (yaw, pitch)
        const c1 = Math.cos(-yaw), s1 = Math.sin(-yaw);
        const x1 = VP.x * c1 + VP.z * s1;
        const z1 = -VP.x * s1 + VP.z * c1;
        const c2 = Math.cos(-pitch), s2 = Math.sin(-pitch);
        const y2 = VP.y * c2 - z1 * s2;
        const z2 = VP.y * s2 + z1 * c2;
        const tf = Math.tan((cam.fov * DEG) / 2);
        out[kx] = z2 < -1e-3 ? x1 / (-z2 * tf * aspect) : 0;
        out[ky] = z2 < -1e-3 ? y2 / (-z2 * tf) : 0;
      };
      ndc(s.x, s.y + TD.pivot, s.z, state, 'heroNdcX', 'heroNdcY');
      if (t) ndc(t.x, t.y + (t.height ?? 1.85) * 0.6, t.z, state, 'targetNdcX', 'targetNdcY');
      else state.targetNdcX = state.targetNdcY = 0;
      state.fitExtra = fitExtra;

      // --- mirrors
      state.volume = cur ? cur.id : null;
      state.kind = camTo.kind;
      state.yaw = cam.yaw / DEG;
      state.pitch = pitch / DEG;
      state.dist = pdist;
      state.fov = pose.fov;
      state.transition = transF / N_YAW;
      state.peekYaw = peekYaw / DEG;
      state.peekPitch = peekPitch / DEG;
      state.vista = vista ? vista.spec.id || 'spec' : null;
      state.vistaWeight = vw;
      state.moveYaw = moveYaw / DEG;
      state.fightDist = fightExtra;
      state.target = !!t;
      state.active = fg.active;
      state.big = !!fg.big;
      state.slide = slide;
      state.terrainLift = lift;
      stats.steps++;
      // the shoulder rig's mirror, for the debug line and the old QA readers
      const rs = rig.state;
      rs.mode = 'w34';
      rs.yaw = yaw / DEG;
      rs.pitch = pitch / DEG;
      rs.dist = pdist;
      rs.desiredDist = pdist;
      rs.hitDist = pdist;
      rs.fov = pose.fov;
      rs.near = pose.near;
      rs.pivotY = s.y + TD.pivot;
      rs.tunnel = 0;
      rs.inTunnel = false;
      rs.heroFade = 1;
      rs.heroFaded = false;
    },
  };
  return api;
}

/** Counts the enemies in combat around a point (the default fight provider of camera.js uses it with ctx.actors). */
export function countActive(enemies, x, z, radius = TD.fightRadius) {
  let n = 0;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.fighter || !e.fighter.alive || !e.brain) continue;
    if (!ACTIVE_STATES.has(e.brain.state)) continue;
    if (Math.hypot(e.actor.x - x, e.actor.z - z) < radius) n++;
  }
  return n;
}
