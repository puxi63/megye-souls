// The hero's crouch (W-16c, decision K-19; TERV 4.2 "Guggolás (lopakodás)": C / L3): the low capsule for the barrows'
// crawlways (T-3 0.9 m, RV-3 1.6 m), the slow crouch walk, the lower camera pivot, the lower hurtbox and the stealth
// hook the AI already reads (`fighter.crouching`: hearing × 0.3, brain.js / crawlhand.js). three-free: runs in node QA.
//
//   const cr = attachCrouch(fighter, { getPhys: () => phys, emit: (type, e) => bus.emit(type, e) });
//   fighter.crouch === cr; the player controller (src/combat/controller.js) calls cr.step(f, intent, stick, frame)
//   cr.on · cr.auto · cr.t (0 standing … 1 crouched, the smoothed transition) · cr.height · cr.pivotHeight
//   cr.canStand() · cr.tryStand(reason) · cr.set(on) · cr.reset()
//
// Rules:
//   toggle      cmd.crouch while free (idle / drinking / rolling) and on the ground; a press during an attack or a
//               reaction waits ≤ 20 f for the free state, then it is dropped
//   stand up    only if the standing capsule fits (the slice above the crouched one, world.capsuleFree); otherwise
//               the hero stays down ('crouch:blocked')
//   auto-crouch moving into a space lower than the standing height: the look-ahead point (0.45 m along the stick + the
//               distance covered during the transition) has no room for the standing capsule but room for the
//               crouched one, and a ray straight up meets a roof below the standing height → crouch (auto); an auto crouch stands up by itself once the standing capsule has fitted
//               for 8 frames, here and 1.15 m ahead (a manual crouch stays down)
//   in crouch   walk ≤ 1.2 m/s, no sprint (the sprint button / jump / heavy stand up first if there is room — the
//               Elden Ring convention; with no room they do nothing), roll and light attack stay crouched
//   transition  10 frames (smoothstep) for the capsule, the camera pivot, the animation weight; the hurtbox switches
//               at the half-way point

import { TriCache } from '../phys/math.js';

/** Crouch numbers (TERV 4.3 capsule; K-19). */
export const CROUCH = Object.freeze({
  height: 0.85, //         the crouched capsule (fits T-3's 0.9 m crawl)
  frames: 10, //           the transition (capsule, pivot, animation weight)
  walk: 1.2, //            m/s, the crouch walk (no sprint)
  pivotHeight: 0.55, //    camera pivot above the feet while crouched (standing 1.45; the tunnel scales it like the hobbit's)
  lookahead: 0.45, //      m along the stick: the auto-crouch probe (+ the distance covered in the transition)
  standAhead: 1.15, //     m: an auto crouch stands up only if the standing capsule also fits this far ahead (a jog
  //                       re-crouches 0.45 + 0.67 m before a roof: no stand-up / crouch flapping in an open trench)
  autoStandFrames: 8, //   an auto crouch stands up after the standing capsule fitted this long
  pendingFrames: 20, //    a toggle pressed during an action waits this long for the free state
  probeEvery: 3, //        the look-ahead / auto-stand / wedged probes run every 3rd step (their gathers cost; the
  //                       look-ahead adds the distance of the skipped steps)
  floorLift: 0.15, //      the headroom slice starts this far above the feet (step edges, slopes)
  tol: 0.03, //            penetration tolerance of the headroom tests (m)
});

/**
 * The crouched hurtbox (root space: feet point, facing −Z): legs, the torso bent forward, the head low and forward.
 * Its top is 0.83 m (the standing one: 1.85 m) — a high horizontal swing passes over it.
 */
export const CROUCH_HURTBOX = Object.freeze([
  Object.freeze({ part: 'legs', a: [0, 0.16, 0], b: [0, 0.36, -0.04], r: 0.16 }),
  Object.freeze({ part: 'torso', a: [0, 0.44, -0.08], b: [0, 0.56, -0.27], r: 0.22 }),
  Object.freeze({ part: 'head', a: [0, 0.68, -0.4], b: [0, 0.68, -0.4], r: 0.13 }),
]);

const RO = { x: 0, y: 0, z: 0 };
const UP = Object.freeze({ x: 0, y: 1, z: 0 });
const RH = { hit: false, dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, kind: null };
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/**
 * Gives a player fighter the crouch. o = { getPhys: () => phys world | null, emit: (type, payload) => void,
 * hurtbox: the crouched hurtbox (createCustomHurtbox(CROUCH_HURTBOX); optional — the standing one stays without it),
 * standHeight (default fighter.height), radius (default fighter.radius) }.
 */
export function attachCrouch(f, o = {}) {
  const getPhys = o.getPhys || (() => null);
  const emit = o.emit || (() => {});
  const standH = o.standHeight ?? f.height ?? 1.85;
  const r = o.radius ?? f.radius ?? 0.35;
  const standBox = f.hurtbox;
  const crouchBox = o.hurtbox || null;
  const probeCache = new TriCache(128); // the probes' own triangle cache (world.capsuleFree `own`)
  const cr = {
    on: false,
    auto: false,
    t: 0, //            0 standing … 1 crouched (linear; `k` is the smoothed weight)
    k: 0,
    pending: -1, //     a toggle waiting for the free state: the frame it was pressed, or -1
    fitFrames: 0, //    frames the standing capsule has fitted (auto stand)
    standHeight: standH,
    crouchHeight: CROUCH.height,
    stats: { toggles: 0, autoCrouch: 0, autoStand: 0, blocked: 0, probes: 0 },

    get height() {
      return standH + (CROUCH.height - standH) * cr.k;
    },
    /** The camera pivot height (the W-07 rig reads subject.pivotHeight). */
    pivotHeight(standPivot = 1.45) {
      return standPivot + (CROUCH.pivotHeight - standPivot) * cr.k;
    },

    /** Does the standing capsule fit at the feet point (x, y, z)? (only the slice above the floor lift) */
    standFits(x = f.body ? f.body.x : f.actor.x, y = f.body ? f.body.y : f.actor.y, z = f.body ? f.body.z : f.actor.z) {
      const phys = getPhys();
      if (!phys || !phys.capsuleFree) return true;
      cr.stats.probes++;
      return phys.capsuleFree(x, y, z, r, CROUCH.floorLift, standH, undefined, CROUCH.tol, f.body ? f.body.cache : null, probeCache);
    },
    /** The floor under a probe point (the statics or the terrain within a step of y), else y. */
    floorAt(x, y, z) {
      const phys = getPhys();
      const g = phys && phys.groundHeight ? phys.groundHeight(x, y + 0.45, z, 0.9) : NaN;
      return Number.isFinite(g) && Math.abs(g - y) <= 0.45 ? g : y;
    },
    /**
     * Is there a ROOF over the probe point, lower than the standing capsule? (a ray straight up from 0.3 m; the
     * auto-crouch needs it — a rubble pile or a boulder whose top only reaches the standing slice is not a roof)
     */
    roofAt(x, y, z) {
      const phys = getPhys();
      if (!phys || !phys.raycast) return true;
      RO.x = x;
      RO.y = y + 0.3;
      RO.z = z;
      const h = phys.raycast(RO, UP, standH - 0.3, undefined, RH);
      return !!(h && h.hit && h.kind !== 'terrain');
    },
    /** Does the crouched capsule fit there? */
    crouchFits(x, y, z) {
      const phys = getPhys();
      if (!phys || !phys.capsuleFree) return true;
      cr.stats.probes++;
      return phys.capsuleFree(x, y, z, r, CROUCH.floorLift, CROUCH.height, undefined, CROUCH.tol, f.body ? f.body.cache : null, probeCache);
    },
    canStand() {
      return !cr.on || cr.standFits();
    },

    /** Stand up if there is room (the heavy, the jump and the sprint call this). Returns true when standing (now). */
    tryStand(reason = 'stand', frame = -1) {
      if (!cr.on) return true;
      if (!cr.standFits()) {
        cr.stats.blocked++;
        emit('crouch:blocked', { id: f.id, player: f.player, reason, frame });
        return false;
      }
      cr.set(false, frame, reason);
      return true;
    },

    /** Sets the crouch (no headroom test: callers decide). */
    set(on, frame = -1, reason = 'toggle') {
      if (cr.on === on) return;
      cr.on = on;
      f.crouching = on;
      if (!on) cr.auto = false;
      cr.fitFrames = 0;
      emit('crouch:change', { id: f.id, player: f.player, on, auto: cr.auto, reason, frame });
    },

    /** Back to standing at once (respawn, teleport). */
    reset() {
      cr.on = false;
      cr.auto = false;
      cr.t = 0;
      cr.k = 0;
      cr.pending = -1;
      cr.fitFrames = 0;
      f.crouching = false;
      apply();
    },

    /**
     * One step (the player controller, STEP_ORDER.actions, after the action timeline, before the buffered starts):
     * the toggle, the auto crouch / stand, the transition, the capsule height and the hurtbox.
     * s = the controller's stick of this step { x, z, mag } (world, camera-relative).
     */
    step(fi, it, s, frame) {
      const a = f.act;
      const body = f.body;
      const grounded = !body || body.grounded;
      const free = a.kind === 'idle' || a.kind === 'item' || a.kind === 'roll' || a.kind === 'backstep';
      if (it && it.cmd.crouch) cr.pending = frame;
      if (cr.pending >= 0 && frame - cr.pending > CROUCH.pendingFrames) cr.pending = -1;
      if (cr.pending >= 0 && free && grounded && f.alive) {
        cr.pending = -1;
        cr.stats.toggles++;
        if (cr.on) cr.tryStand('toggle', frame);
        else {
          cr.auto = false;
          cr.set(true, frame, 'toggle');
        }
      }
      // auto crouch: moving towards a space lower than the standing capsule (free or rolling, on the ground)
      const probe = frame % CROUCH.probeEvery === 0;
      if (!cr.on && probe && f.alive && grounded && (a.kind === 'idle' || a.kind === 'roll') && body) {
        let dx = 0;
        let dz = 0;
        if (a.kind === 'roll') {
          dx = a.dirX;
          dz = a.dirZ;
        } else if (s && s.mag > 0.05) {
          dx = s.x / s.mag;
          dz = s.z / s.mag;
        }
        if (dx || dz) {
          // far enough that the capsule is down before its top reaches the roof (a jog covers 0.67 m in 10 f)
          const la = CROUCH.lookahead + ((a.kind === 'roll' ? 6 : f.speed) * (CROUCH.frames + CROUCH.probeEvery)) / 60;
          const px = body.x + dx * la;
          const pz = body.z + dz * la;
          // (the floor there is looked up — a ray, it allocates in three-mesh-bvh — only when the cheap test at the
          // body's own height finds something; the open ground stays at one gather per probe)
          let py = body.y;
          let blocked = !cr.standFits(px, py, pz);
          if (blocked) {
            py = cr.floorAt(px, body.y, pz);
            if (py !== body.y) blocked = !cr.standFits(px, py, pz);
          }
          if (blocked && cr.crouchFits(px, py + 0.02, pz) && cr.roofAt(px, py, pz)) {
            cr.auto = true;
            cr.stats.autoCrouch++;
            cr.set(true, frame, 'auto');
          }
        }
        if (!cr.on && !cr.standFits()) {
          // wedged under something already (a respawn, a door closing): down
          cr.auto = true;
          cr.stats.autoCrouch++;
          cr.set(true, frame, 'auto');
        }
      } else if (cr.on && cr.auto && probe && f.alive && grounded && free) {
        // an auto crouch stands up once the standing capsule has fitted for a while — here and 1.15 m ahead (no
        // standing up in an open trench just before the next roof)
        let ahead = true;
        if (body && s && s.mag > 0.05) {
          const px = body.x + (s.x / s.mag) * CROUCH.standAhead;
          const pz = body.z + (s.z / s.mag) * CROUCH.standAhead;
          ahead = cr.standFits(px, body.y, pz) || cr.standFits(px, cr.floorAt(px, body.y, pz), pz);
        }
        if (ahead && cr.standFits()) {
          cr.fitFrames += CROUCH.probeEvery;
          if (cr.fitFrames >= CROUCH.autoStandFrames) {
            cr.stats.autoStand++;
            cr.set(false, frame, 'autoStand');
          }
        } else cr.fitFrames = 0;
      }
      // the transition
      const target = cr.on ? 1 : 0;
      if (cr.t !== target) cr.t = cr.t < target ? Math.min(1, cr.t + 1 / CROUCH.frames) : Math.max(0, cr.t - 1 / CROUCH.frames);
      cr.k = smooth(cr.t);
      apply();
    },
  };

  /** The capsule height, the actor height (lock-on point, sight) and the hurtbox follow the transition. */
  function apply() {
    const h = cr.height;
    if (f.body) f.body.height = h;
    if (f.actor) f.actor.height = h;
    if (crouchBox) f.hurtbox = cr.k >= 0.5 ? crouchBox : standBox;
  }

  f.crouching = false;
  f.crouch = cr;
  return cr;
}
