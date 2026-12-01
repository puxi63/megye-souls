// Lock-on (TERV 4.8, D-19, JK-20b; JK-30: this file moved here from combat/ — W-07 owns it, W-06 reads getTarget()).
//
//   import { getLockOn, getTarget } from '../camera/lockon.js';
//   const lock = getLockOn(ctx);                 // ctx.lockon, created on first use
//   lock.addTarget(actor);                       // W-08a: every lockable actor (see TARGET below); removeTarget(actor)
//   getTarget(ctx, p) / lock.getTarget(p)        // W-06: the current target of player p, or null
//   lock.lockPoint(target, out)                  // the world point the camera / attacks aim at
//
// TARGET contract (read every step, no copies): { id, x, y, z (feet), height = 1.85, radius = 0.35, alive = true,
//   lockable = true, low (crawling hand: < 0.6 m) / ceiling (hangs from the ceiling): lock point = capsule centre,
//   lockPoint?(out) (a big target: the head bone) }.
//
// Rules: acquisition by score `0.7·(1 − angle/60°) + 0.3·(1 − dist/15 m)` inside the ±60° cone of the camera's forward
// direction, within 15 m, visible; target switch by flick (W-02 sends switchLeft / switchRight only while locked on):
// the nearest target ON THE SCREEN within ±45° of the flick direction among the visible ones within 22 m, at least 10 f
// between switches, none → keep the old one + 'lockon:switchNone' (the quiet "no" click); the lock breaks beyond 22 m
// or after 2 s (120 f) hidden; it NEVER switches automatically away from a live target — only when the target dies
// (best score within 10 m, setting camera.autoSwitch, default on). A lock-on press without a candidate asks the
// camera to recenter behind the character (8 f).
//
// W-29 (the 3/4 camera, TERV-2 1.2): while the 3/4 camera drives, the rig fills the view with mode 'hero': the
// acquisition angle is measured from above at the character, round its facing or the left stick (view.dx, view.dz),
// in a ±70° cone up to 18 m (view.cone, view.acquire); the visibility rays and the on-screen switching still use the
// camera itself. The shoulder camera sets mode null: everything as above.
//
// Step order: LOCKON_ORDER (250) — after the intent (200), before the player actions (300), so W-06 sees this step's
// target. Positions are the latest physics state (the previous step); the camera view is the latest camera pose.
//
// Bus events: lockon:acquire { player, target }, lockon:release { player, target, reason: 'manual' | 'distance' |
// 'occluded' | 'dead' | 'lost' | 'forced' }, lockon:switch { player, from, to, auto }, lockon:switchNone { player, dir },
// lockon:recenter { player }.
import { STEP_ORDER } from '../core/loop.js';
import { CAT } from '../phys/math.js';
import { CAMERA, lockScore } from './config.js';
import { projectNdc } from './cmath.js';

export const LOCKON_ORDER = STEP_ORDER.intent + 50;
const SIGHT_MASK = CAT.SOLID | CAT.THIN; // what hides a target from the camera (cameraTransparent pillars do not)
const R2D = 180 / Math.PI;

// lockHold: W-21 settings; view: W-29 — 'shoulder' (TERV 4.8) or '34' (the TERV-2 3/4 camera, camera.js), additive
// W-37: view 'auto' = the area's default (camera.js); viewChosen marks a view the player picked
export const CAMERA_SETTINGS = Object.freeze({ autoSwitch: true, lockHold: false, view: 'auto', viewChosen: false });

/**
 * @param {object} o
 * @param {object} o.bus
 * @param {object} [o.settings]    the settings store (section 'camera': autoSwitch)
 * @param {() => object} [o.getPhys]   the physics world (raycasts for visibility); null → everything visible
 * @param {(p: number) => object} [o.getIntent]   the intent of player p (W-02), or null
 * @param {(p: number, on: boolean) => void} [o.setInputLock]   tells W-02 that flicks switch targets now
 */
export function createLockOn({ bus, settings = null, getPhys = () => null, getIntent = () => null, setInputLock = () => {} }) {
  const cfg = settings ? settings.define('camera', CAMERA_SETTINGS) : { ...CAMERA_SETTINGS };
  const targets = [];
  const players = [0, 1].map((p) => ({
    p,
    owner: null, //   the character: { x, y, z, pivotHeight }
    target: null,
    lastSwitch: -1e9,
    occluded: 0,
    recenter: false,
    // the camera view (filled by the rig each step; or by the system from ctx.camera)
    // W-29: mode 'hero' (the 3/4 camera) measures the acquisition angle round the hero's facing / stick (dx, dz) from
    // above, with its own cone and range; null = the camera's forward direction (the shoulder camera)
    view: { x: 0, y: 2, z: 5, q: { x: 0, y: 0, z: 0, w: 1 }, fov: 55, aspect: 16 / 9, fx: 0, fy: 0, fz: -1, valid: false, mode: null, cone: 0, acquire: 0, dx: 0, dz: -1 },
  }));
  const LP = { x: 0, y: 0, z: 0 };
  const LP2 = { x: 0, y: 0, z: 0 };
  const PV = { x: 0, y: 0, z: 0 };
  const NDC = { x: 0, y: 0, z: 0, ok: false };
  const NDC2 = { x: 0, y: 0, z: 0, ok: false };
  const stats = { ms: 0, avgMs: 0, rays: 0, steps: 0 };

  function lockPoint(t, out) {
    if (typeof t.lockPoint === 'function') return t.lockPoint(out);
    const h = t.height ?? 1.85;
    out.x = t.x;
    out.z = t.z;
    out.y = t.y + (t.low || t.ceiling || h < CAMERA.lowTargetHeight ? h * 0.5 : h * CAMERA.chestFraction);
    return out;
  }

  const alive = (t) => t.alive !== false && !t.dead;
  const lockable = (t) => t.lockable !== false;

  function ownerDist(st, t) {
    const o = st.owner;
    return Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
  }

  /** Visible from the camera or from the character's eyes (pivot): a raycast against SOLID | THIN and the terrain. */
  function visible(st, pt) {
    const phys = getPhys();
    if (!phys) return true;
    stats.rays++;
    const v = st.view;
    if (v.valid) {
      PV.x = v.x; PV.y = v.y; PV.z = v.z;
      if (phys.lineOfSight(PV, pt, SIGHT_MASK)) return true;
    }
    const o = st.owner;
    PV.x = o.x; PV.y = o.y + (o.pivotHeight ?? CAMERA.pivotHeight); PV.z = o.z;
    stats.rays++;
    return phys.lineOfSight(PV, pt, SIGHT_MASK);
  }

  /** Acquisition cone (degrees) and range (m) of a player's current camera mode. */
  const coneOf = (st) => (st.view.mode === 'hero' && st.view.cone > 0 ? st.view.cone : CAMERA.lockConeDeg);
  const acquireOf = (st) => (st.view.mode === 'hero' && st.view.acquire > 0 ? st.view.acquire : CAMERA.lockAcquireDist);

  /**
   * Angle (degrees) between the camera's forward direction and the direction camera → point; in the 'hero' mode (W-29)
   * the horizontal angle at the character between its facing / stick direction (dx, dz) and the point.
   */
  function viewAngle(st, pt) {
    const v = st.view;
    if (v.mode === 'hero' && st.owner) {
      const hx = pt.x - st.owner.x, hz = pt.z - st.owner.z;
      const hl = Math.hypot(hx, hz);
      const dl = Math.hypot(v.dx, v.dz);
      if (hl < 1e-6 || dl < 1e-6) return 0;
      const ch = (hx * v.dx + hz * v.dz) / (hl * dl);
      return Math.acos(ch > 1 ? 1 : ch < -1 ? -1 : ch) * R2D;
    }
    const dx = pt.x - v.x, dy = pt.y - v.y, dz = pt.z - v.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return 0;
    const c = (dx * v.fx + dy * v.fy + dz * v.fz) / l;
    return Math.acos(c > 1 ? 1 : c < -1 ? -1 : c) * R2D;
  }

  /** The best candidate by score: within maxDist of the character, (cone) and visible; null if none. */
  function best(st, maxDist, cone, exclude) {
    let bestT = null;
    let bestS = -Infinity;
    const coneDeg = coneOf(st);
    const acq = acquireOf(st);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t === exclude || !alive(t) || !lockable(t)) continue;
      const d = ownerDist(st, t);
      if (d > maxDist) continue;
      lockPoint(t, LP);
      const a = viewAngle(st, LP);
      if (cone && a > coneDeg) continue;
      const s = lockScore(a, d, coneDeg, acq);
      if (s <= bestS) continue;
      if (!visible(st, LP)) continue;
      bestS = s;
      bestT = t;
    }
    return bestT;
  }

  function setTarget(st, t, reason, auto = false) {
    const from = st.target;
    st.target = t;
    st.occluded = 0;
    if (t && from) bus.emit('lockon:switch', { player: st.p, from: from.id ?? null, to: t.id ?? null, auto });
    else if (t) bus.emit('lockon:acquire', { player: st.p, target: t.id ?? null });
    else if (from) bus.emit('lockon:release', { player: st.p, target: from.id ?? null, reason });
    if (!!from !== !!t) setInputLock(st.p, !!t);
  }

  /** Screen-space switch (JK-20b): nearest on screen within ±45° of the flick direction (dir −1 left, +1 right). */
  function switchDir(st, dir, frame) {
    if (frame - st.lastSwitch < CAMERA.switchMinFrames) return false;
    const v = st.view;
    lockPoint(st.target, LP);
    projectNdc(LP, v, v.q, v.fov, v.aspect, NDC);
    const cosMax = Math.cos((CAMERA.switchSectorDeg * Math.PI) / 180);
    let bestT = null;
    let bestD = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t === st.target || !alive(t) || !lockable(t)) continue;
      if (ownerDist(st, t) > CAMERA.switchDist) continue;
      lockPoint(t, LP2);
      projectNdc(LP2, v, v.q, v.fov, v.aspect, NDC2);
      if (!NDC2.ok) continue;
      // screen vector in proportional units (x scaled by the aspect so angles are true on the screen)
      const sx = (NDC2.x - NDC.x) * v.aspect;
      const sy = NDC2.y - NDC.y;
      const l = Math.hypot(sx, sy);
      if (l < 1e-6 || dir * sx < l * cosMax - 1e-9) continue;
      if (l >= bestD) continue;
      if (!visible(st, LP2)) continue;
      bestD = l;
      bestT = t;
    }
    if (!bestT) {
      bus.emit('lockon:switchNone', { player: st.p, dir });
      return false;
    }
    st.lastSwitch = frame;
    setTarget(st, bestT, 'switch');
    return true;
  }

  function validate(st) {
    const t = st.target;
    const gone = targets.indexOf(t) < 0;
    if (gone || !alive(t)) {
      // The only automatic switch (D-19): the target died.
      const next = cfg.autoSwitch ? best(st, CAMERA.autoSwitchDist, false, t) : null;
      if (next) setTarget(st, next, 'dead', true);
      else setTarget(st, null, 'dead');
      return;
    }
    if (!lockable(t)) {
      setTarget(st, null, 'lost');
      return;
    }
    if (ownerDist(st, t) > CAMERA.lockBreakDist) {
      setTarget(st, null, 'distance');
      return;
    }
    lockPoint(t, LP);
    if (visible(st, LP)) st.occluded = 0;
    else if (++st.occluded >= CAMERA.lockBreakOccluded) setTarget(st, null, 'occluded');
  }

  const api = {
    targets,
    players,
    stats,
    settings: cfg,
    lockPoint,
    addTarget(t) {
      if (!targets.includes(t)) targets.push(t);
      return t;
    },
    /** Removing the current target counts as its death (auto-switch rule) at the next step. */
    removeTarget(t) {
      const i = targets.indexOf(t);
      if (i >= 0) targets.splice(i, 1);
    },
    /** The character of player p (the camera rig sets it when it follows a subject). */
    setOwner(p, owner) {
      players[p].owner = owner;
      if (!owner && players[p].target) setTarget(players[p], null, 'lost');
    },
    /** The camera view of player p (an object the rig keeps up to date; see `view` above). */
    view: (p = 0) => players[p].view,
    getTarget: (p = 0) => players[p].target,
    isLocked: (p = 0) => !!players[p].target,
    /** Locks onto t without the acquisition rules (QA, scripted scenes such as a boss intro). */
    forceLock(p, t) {
      const st = players[p];
      if (t && !targets.includes(t)) targets.push(t);
      setTarget(st, t, 'forced');
      st.occluded = 0;
    },
    release(p = 0, reason = 'manual') {
      setTarget(players[p], null, reason);
    },
    /** The rig asks whether a recenter (lock-on press without a target) is pending, and consumes it. */
    takeRecenter(p = 0) {
      const r = players[p].recenter;
      players[p].recenter = false;
      return r;
    },
    /** Best acquisition candidate right now (QA / HUD hint), without locking. */
    candidate(p = 0) {
      const st = players[p];
      return st.owner ? best(st, acquireOf(st), true, null) : null;
    },
    /** One step for every player with an owner: validate, then lock-on toggle and switch commands. */
    step(frame) {
      const t0 = performance.now();
      for (let p = 0; p < players.length; p++) {
        const st = players[p];
        if (!st.owner) continue;
        if (st.target) validate(st);
        const it = getIntent(p);
        if (!it || it.active === false) continue;
        const cmd = it.cmd;
        // W-21 (HÉ 9.1 "lock-on tartás vagy váltás"): in the hold mode releasing the button lets go of the target
        if (cfg.lockHold && st.target && it.btn?.lockOn?.released && !cmd.lockOn) {
          setTarget(st, null, 'manual');
          continue;
        }
        if (cmd.lockOn) {
          if (st.target) setTarget(st, null, 'manual');
          else {
            const t = best(st, acquireOf(st), true, null);
            if (t) setTarget(st, t, 'acquire');
            else {
              st.recenter = true;
              bus.emit('lockon:recenter', { player: p });
            }
          }
        } else if (st.target && (cmd.switchLeft || cmd.switchRight)) {
          switchDir(st, cmd.switchLeft ? -1 : 1, frame);
        }
      }
      stats.ms = performance.now() - t0;
      stats.steps++;
      stats.avgMs += (stats.ms - stats.avgMs) * (stats.steps < 60 ? 1 / stats.steps : 1 / 60);
    },
  };
  return api;
}

/** The lock-on of this page (ctx.lockon), created on first use. */
export function getLockOn(ctx) {
  if (!ctx.lockon) {
    ctx.lockon = createLockOn({
      bus: ctx.bus,
      settings: ctx.settings,
      getPhys: () => ctx.phys || null,
      getIntent: (p) => (ctx.input ? ctx.input.intent(p) : null),
      setInputLock: (p, on) => ctx.input?.setLockOn(p, on),
    });
  }
  return ctx.lockon;
}

/** W-06: the lock-on target of player p (or null). */
export function getTarget(ctx, p = 0) {
  return ctx.lockon ? ctx.lockon.getTarget(p) : null;
}

export const SYSTEM = {
  id: 'lockon',
  order: LOCKON_ORDER,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const lock = getLockOn(ctx);
    // Without a camera rig (or before it follows anyone) the view comes from ctx.camera.
    const syncView = (p) => {
      const v = lock.players[p].view;
      if (v.byRig) return;
      const cam = ctx.camera;
      if (!cam) return;
      v.x = cam.position.x; v.y = cam.position.y; v.z = cam.position.z;
      v.q.x = cam.quaternion.x; v.q.y = cam.quaternion.y; v.q.z = cam.quaternion.z; v.q.w = cam.quaternion.w;
      v.fov = cam.fov; v.aspect = cam.aspect;
      const q = v.q;
      // forward = q · (0, 0, −1)
      v.fx = -2 * (q.x * q.z + q.w * q.y);
      v.fy = -2 * (q.y * q.z - q.w * q.x);
      v.fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
      v.valid = true;
    };
    return {
      step(frame) {
        for (let p = 0; p < lock.players.length; p++) if (lock.players[p].owner) syncView(p);
        lock.step(frame);
      },
      dispose() {
        if (ctx.lockon === lock) ctx.lockon = null;
      },
    };
  },
};
