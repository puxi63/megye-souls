// The physics world (TERV 8.1 phys/, 4.1, 4.3, 4.8; D-28): bodies (capsule controllers), the static colliders
// (a provider: bvhworld.js in the game, soup.js in node tests), the terrain heightfield (heightcollide.js), and the
// queries the other systems use — W-06 combat (wall-catch, line of sight), W-07 camera (sphere sweep, overlap, rays),
// W-08a actors / AI (bodies, separation, nearby bodies, ground height).
//
// Step (STEP_ORDER.phys = 600, after actions / AI / animation): every body moves by its actor's wanted displacement plus
// the soft separation (enemies) and its physical velocity; then the roll-end push-out and the actor–actor push.
// No allocation per step.
import { Body, CONTROLLER, jumpGravity, moveBody, pushBody } from './controller.js';
import { BELOW_TOLERANCE } from './heightcollide.js';
import { MASK, segTriDist, sphereCastTri, TRI_STRIDE, TriCache } from './math.js';
import { bladeAt, subSteps, tipPath } from './sweep.js';

export const WORLD_DEFAULTS = Object.freeze({
  separationRadius: 0.8, //   JK-22b: enemies keep this gap between their capsule surfaces (soft)
  separationSpeed: 1.5, //    m/s at full overlap of the separation zone
  sleepEvery: 4, //           a stationary, non-fighting body is updated every 4th step (TK B4)
  pushOutFrames: 4, //        roll end inside a body: pushed out over 4 frames (TERV 4.1 transitions)
  wallCatchDepth: 0.2, //     TERV 4.1/12: the tip ≥ 0.20 m into the wall …
  wallCatchPlaneDeg: 30, //   … and the swing plane ≤ 30° from horizontal
});

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createWorld({ statics = null, terrain = null, gravity = jumpGravity(), ...opts } = {}) {
  const cfg = { ...WORLD_DEFAULTS, ...opts };
  const bodies = [];
  const qcache = new TriCache(256); // scratch for sphere casts / overlaps
  const Q = new Float64Array(6);
  const N3 = new Float64Array(3);
  const S6 = new Float64Array(6);
  const BL = new Float64Array(6);
  const TS = { h: 0, nx: 0, ny: 1, nz: 0, gx: 0, gz: 0 };
  const RAY = { hit: false, dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, kind: null };

  const stats = {
    steps: 0,
    lastMs: 0,
    avgMs: 0, // EMA over ~60 steps
    maxMs: 0,
    shapecasts: 0, // body gathers in the last step
    maxPerBody: 0, // max gathers of one body in the last step
    maxPerBodyEver: 0,
    updated: 0, // bodies moved in the last step
    asleep: 0, // bodies skipped (stationary) in the last step
    queryGathers: 0, // gathers by queries (sphere casts, overlaps) since the last step
  };

  const overlap2 = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height;
  /** Does a pass through b (rolling or being pushed out after a roll)? */
  const passes = (a, b) => (a.rolling || a.pushOutFrames > 0) && b.passable && !b.immovable;

  const world = {
    cfg,
    statics,
    terrain,
    gravity,
    bodies,
    stats,

    // ------------------------------------------------------------ bodies

    /** Adds a capsule body (options: see controller.js Body). */
    addBody(o = {}) {
      const b = o instanceof Body ? o : new Body(o);
      bodies.push(b);
      return b;
    },
    removeBody(b) {
      const i = bodies.indexOf(b);
      if (i >= 0) bodies.splice(i, 1);
    },

    /** One fixed step (dt = 1/60 s). */
    step(frame, dt = 1 / 60) {
      const t0 = now();
      const n = bodies.length;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.px = b.x; b.py = b.y; b.pz = b.z;
        b._casts = 0;
        b._sx = 0;
        b._sz = 0;
      }
      // Soft separation among enemies (JK-22b), from the start-of-step positions.
      const R = cfg.separationRadius;
      for (let i = 0; i < n; i++) {
        const a = bodies[i];
        if (!a.separation || a.immovable) continue;
        let ax = 0, az = 0;
        for (let j = 0; j < n; j++) {
          const b = bodies[j];
          if (j === i || !b.separation || !overlap2(a, b)) continue;
          let dx = a.x - b.x, dz = a.z - b.z;
          let d = Math.hypot(dx, dz);
          const gap = d - a.radius - b.radius;
          if (gap >= R) continue;
          if (d < 1e-6) {
            // Coincident: a deterministic direction from the ids.
            const ang = (a.id * 2.399963) % (Math.PI * 2);
            dx = Math.cos(ang); dz = Math.sin(ang); d = 1;
          }
          const w = 1 - Math.max(0, gap) / R;
          ax += (dx / d) * w;
          az += (dz / d) * w;
        }
        const l = Math.hypot(ax, az);
        if (l > 1e-9) {
          const k = (Math.min(1, l) / l) * cfg.separationSpeed * dt;
          a._sx = ax * k;
          a._sz = az * k;
          if (Math.hypot(a._sx, a._sz) < 1e-3) a._sx = a._sz = 0;
        }
      }
      // Moves.
      let updated = 0;
      let asleep = 0;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        const dx = b.moveX + b._sx;
        const dz = b.moveZ + b._sz;
        b.moveX = 0;
        b.moveZ = 0;
        const still = b.sleepable && !b.combat && !b.rolling && !b._woken && b.pushOutFrames === 0 && dx === 0 && dz === 0 &&
          b.grounded && b.vy === 0 && b.vx === 0 && b.vz === 0;
        b._woken = false;
        if (still && (frame + b.id) % cfg.sleepEvery !== 0) {
          b.asleep = true;
          b.landed = false;
          b.stepped = 0;
          b.stats.sleeps++;
          asleep++;
          continue;
        }
        b.asleep = false;
        moveBody(world, b, dx, dz, dt);
        b.stats.updates++;
        updated++;
      }
      // Roll end: overlapping a body → push out over 4 frames (no sticking; TERV 4.1, TK B4).
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (b.rolling) {
          b.pushOutFrames = 0;
        } else if (b.wasRolling) {
          for (let j = 0; j < n; j++) {
            const o = bodies[j];
            if (o !== b && overlap2(b, o) && Math.hypot(b.x - o.x, b.z - o.z) < b.radius + o.radius - 1e-4) {
              b.pushOutFrames = cfg.pushOutFrames;
              break;
            }
          }
        }
        b.wasRolling = b.rolling;
        if (b.pushOutFrames > 0) {
          let ox = 0, oz = 0, any = false;
          for (let j = 0; j < n; j++) {
            const o = bodies[j];
            if (o === b || !overlap2(b, o) || !o.passable || o.immovable) continue;
            let dx = b.x - o.x, dz = b.z - o.z;
            let d = Math.hypot(dx, dz);
            const ov = b.radius + o.radius - d;
            if (ov <= 0) continue;
            if (d < 1e-6) {
              dx = -Math.sin(b.id); dz = Math.cos(b.id); d = 1;
            }
            ox += (dx / d) * ov;
            oz += (dz / d) * ov;
            any = true;
          }
          if (!any) {
            b.pushOutFrames = 0;
          } else {
            const f = 1 / b.pushOutFrames;
            pushBody(world, b, ox * f, oz * f);
            b.pushOutFrames--;
            if (b.pushOutFrames === 0) {
              // Last frame: whatever a wall kept from resolving moves the other body instead.
              for (let j = 0; j < n; j++) {
                const o = bodies[j];
                if (o === b || !overlap2(b, o) || o.immovable) continue;
                const dx = o.x - b.x, dz = o.z - b.z;
                const d = Math.hypot(dx, dz);
                const ov = b.radius + o.radius - d;
                if (ov > 1e-4 && d > 1e-6) {
                  pushBody(world, o, (dx / d) * ov, (dz / d) * ov);
                  o._woken = true;
                }
              }
            }
          }
        }
      }
      // Actor–actor push: horizontal circles, split by mass; immovable bodies are never moved (TERV 4.3, GM 4.1).
      for (let i = 0; i < n; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < n; j++) {
          const b = bodies[j];
          if (a.immovable && b.immovable) continue;
          if (!overlap2(a, b) || passes(a, b) || passes(b, a)) continue;
          let dx = b.x - a.x, dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          const ov = a.radius + b.radius - d;
          if (ov <= 0) continue;
          if (d < 1e-6) {
            const ang = ((a.id + b.id) * 2.399963) % (Math.PI * 2);
            dx = Math.cos(ang); dz = Math.sin(ang); d = 1;
          }
          dx /= d;
          dz /= d;
          const wa = a.immovable ? 0 : b.immovable ? 1 : b.mass / (a.mass + b.mass);
          const wb = 1 - wa;
          if (wa > 0) {
            pushBody(world, a, -dx * ov * wa, -dz * ov * wa);
            a._woken = true;
          }
          if (wb > 0) {
            pushBody(world, b, dx * ov * wb, dz * ov * wb);
            b._woken = true;
          }
        }
      }
      // Stats.
      let casts = 0;
      let maxPer = 0;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        casts += b._casts;
        if (b._casts > maxPer) maxPer = b._casts;
        if (b._casts > b.stats.maxShapecastsPerStep) b.stats.maxShapecastsPerStep = b._casts;
      }
      const ms = now() - t0;
      stats.steps++;
      stats.lastMs = ms;
      stats.avgMs += (ms - stats.avgMs) * (stats.steps < 60 ? 1 / stats.steps : 1 / 60);
      if (ms > stats.maxMs) stats.maxMs = ms;
      stats.shapecasts = casts;
      stats.maxPerBody = maxPer;
      if (maxPer > stats.maxPerBodyEver) stats.maxPerBodyEver = maxPer;
      stats.updated = updated;
      stats.asleep = asleep;
      stats.queryGathers = 0;
    },

    // ------------------------------------------------------------ queries

    /**
     * First hit of a ray (d unit) within `far` against the statics (mask) and the terrain. Returns out:
     * { hit, dist, x, y, z, nx, ny, nz, kind: 'mesh' | 'terrain' | null }.
     */
    raycast(o, d, far, mask = MASK.SIGHT, out = RAY) {
      out.hit = false;
      out.dist = far;
      out.kind = null;
      if (statics) {
        const t = statics.raycast(o.x, o.y, o.z, d.x, d.y, d.z, far, mask, N3);
        if (t >= 0) {
          out.hit = true; out.dist = t; out.kind = 'mesh';
          out.nx = N3[0]; out.ny = N3[1]; out.nz = N3[2];
        }
      }
      if (terrain) {
        const t = terrain.raycast(o.x, o.y, o.z, d.x, d.y, d.z, out.dist);
        if (t >= 0 && (!out.hit || t < out.dist)) {
          out.hit = true; out.dist = t; out.kind = 'terrain';
          terrain.sample(o.x + d.x * t, o.z + d.z * t, TS);
          out.nx = TS.nx; out.ny = TS.ny; out.nz = TS.nz;
        }
      }
      out.x = o.x + d.x * out.dist;
      out.y = o.y + d.y * out.dist;
      out.z = o.z + d.z * out.dist;
      return out;
    },

    /** Is the straight line a → b free of statics (mask) and terrain? (TERV 4.1/13: no hits through walls.) */
    lineOfSight(a, b, mask = MASK.SIGHT) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const l = Math.hypot(dx, dy, dz);
      if (l < 1e-6) return true;
      DIR.x = dx / l; DIR.y = dy / l; DIR.z = dz / l;
      return !world.raycast(a, DIR, l, mask, RAY2).hit;
    },

    /**
     * Sphere (radius r) swept from → to (TERV 4.8 camera: r 0.25 from the pivot) against the statics (default mask:
     * MASK.CAMERA, i.e. `cameraTransparent` pillars ignored) and the terrain. Exact against triangles (one gather),
     * marched + bisected against the terrain. out: { hit, t (0..1), dist, x, y, z (centre at contact), nx, ny, nz,
     * kind, startInside }.
     */
    sphereCast(from, to, r, mask = MASK.CAMERA, out = {}) {
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      const len = Math.hypot(dx, dy, dz);
      out.hit = false; out.kind = null; out.startInside = false;
      out.nx = 0; out.ny = 0; out.nz = 0;
      let best = len;
      if (len < 1e-9) {
        out.t = 1; out.dist = 0; out.x = to.x; out.y = to.y; out.z = to.z;
        out.hit = world.sphereOverlap(to, r, mask) > 0;
        out.startInside = out.hit;
        return out;
      }
      const ux = dx / len, uy = dy / len, uz = dz / len;
      if (statics) {
        Q[0] = Math.min(from.x, to.x) - r; Q[1] = Math.min(from.y, to.y) - r; Q[2] = Math.min(from.z, to.z) - r;
        Q[3] = Math.max(from.x, to.x) + r; Q[4] = Math.max(from.y, to.y) + r; Q[5] = Math.max(from.z, to.z) + r;
        qcache.clear();
        statics.gather(Q, mask, qcache);
        stats.queryGathers++;
        const T = qcache.data;
        for (let k = 0, i = 0; k < qcache.count; k++, i += TRI_STRIDE) {
          const t = sphereCastTri(from.x, from.y, from.z, ux, uy, uz, r, T, i, N3);
          if (t >= 0 && t < best) {
            best = t;
            out.hit = true; out.kind = 'mesh';
            out.nx = N3[0]; out.ny = N3[1]; out.nz = N3[2];
            if (t === 0) out.startInside = true;
          }
        }
      }
      if (terrain) {
        const t = terrainSphereCast(from.x, from.y, from.z, ux, uy, uz, best, r);
        if (t >= 0 && t < best) {
          best = t;
          out.hit = true; out.kind = 'terrain';
          out.nx = TS.nx; out.ny = TS.ny; out.nz = TS.nz;
          if (t === 0) out.startInside = true;
        }
      }
      out.dist = best;
      out.t = best / len;
      out.x = from.x + ux * best; out.y = from.y + uy * best; out.z = from.z + uz * best;
      return out;
    },

    /**
     * Penetration depth of a sphere into the statics (mask) or the terrain: 0 = free (camera/sweep QA: the camera
     * sphere is never inside geometry).
     */
    sphereOverlap(c, r, mask = MASK.CAMERA) {
      let depth = 0;
      if (statics) {
        Q[0] = c.x - r; Q[1] = c.y - r; Q[2] = c.z - r; Q[3] = c.x + r; Q[4] = c.y + r; Q[5] = c.z + r;
        qcache.clear();
        statics.gather(Q, mask, qcache);
        stats.queryGathers++;
        const T = qcache.data;
        for (let k = 0, i = 0; k < qcache.count; k++, i += TRI_STRIDE) {
          const d = segTriDist(c.x, c.y, c.z, c.x, c.y, c.z, T, i, S6);
          if (r - d > depth) depth = r - d;
        }
      }
      if (terrain && terrain.sample(c.x, c.z, TS) && c.y > TS.h - BELOW_TOLERANCE) {
        const d = (c.y - TS.h) * TS.ny;
        if (r - d > depth) depth = r - d;
      }
      return depth;
    },

    /**
     * W-16c (crouch): is the part of a capsule of radius r between the heights yLo and yHi above the feet point (x, y, z)
     * free of the static colliders (mask)? A triangle counts only when it is more than `tol` inside the capsule, so a
     * capsule resting against a wall (pushed out to exactly r) is free. The headroom test of standing up and the
     * look-ahead of the auto-crouch: test only the slice the crouched capsule does not already cover. No terrain (a
     * floor, never a roof). `cache`: a body's TriCache, used instead of a gather when it covers the slice; `own`: the
     * caller's TriCache, kept with a margin. No allocation of ours.
     */
    capsuleFree(x, y, z, r, yLo, yHi, mask = MASK.ACTOR, tol = 0.03, cache = null, own = null) {
      if (!statics) return true;
      const a = y + Math.max(r, yLo + r);
      const b = Math.max(a, y + yHi - r);
      Q[0] = x - r; Q[1] = a - r; Q[2] = z - r; Q[3] = x + r; Q[4] = b + r; Q[5] = z + r;
      // a body's own triangle cache (gathered with MASK.ACTOR) answers without a new gather when it covers the box;
      // else the caller's own cache `own` (refilled with a 2 m margin when it does not cover: the look-ahead probes
      // of a moving hero gather about once per 2 m, not every probe — a gather allocates in three-mesh-bvh)
      let C = cache;
      if (!(C && mask === MASK.ACTOR && C.version === statics.version && C.covers(Q))) {
        C = own;
        if (C && !(C.version === statics.version && C.covers(Q))) {
          const bx = C.box;
          bx[0] = Q[0] - 2; bx[1] = Q[1] - 1; bx[2] = Q[2] - 2; bx[3] = Q[3] + 2; bx[4] = Q[4] + 1; bx[5] = Q[5] + 2;
          C.clear();
          statics.gather(bx, mask, C);
          C.version = statics.version;
          stats.queryGathers++;
        } else if (!C) {
          C = qcache;
          qcache.clear();
          statics.gather(Q, mask, qcache);
          stats.queryGathers++;
        }
      }
      const T = C.data;
      const lim = r - tol;
      for (let k = 0, i = 0; k < C.count; k++, i += TRI_STRIDE) {
        if (segTriDist(x, a, z, x, b, z, T, i, S6) < lim) return false;
      }
      return true;
    },

    /**
     * Wall-catch of a swing (TERV 4.1/12, JK-12): the blade between the previous and the current step is sampled (up
     * to `samples` blades along the arc); the tip "catches" when it is ≥ minDepth (0.20 m) inside a wall, measured
     * perpendicular to the surface and including the blade radius, AND the swing plane is ≤ maxPlaneDeg (30°) from
     * horizontal. Thrusts and vertical swings never catch (their plane is steep or undefined). The timing rule (first
     * half of the active phase) is the caller's (W-06). Returns out: { catches, hit, depth, planeDeg, s, x, y, z,
     * nx, ny, nz } — x/y/z the blade's entry point into the wall.
     */
    wallCatch(prevBase, prevTip, base, tip, opts = {}, out = {}) {
      const minDepth = opts.minDepth ?? cfg.wallCatchDepth;
      const maxPlane = opts.maxPlaneDeg ?? cfg.wallCatchPlaneDeg;
      const radius = opts.radius ?? 0.05;
      const mask = opts.mask ?? MASK.WEAPON;
      out.planeDeg = swingPlaneDeg(prevBase, prevTip, base, tip);
      out.catches = false; out.hit = false; out.depth = 0; out.s = 1;
      const path = tipPath(prevBase.x, prevBase.y, prevBase.z, prevTip.x, prevTip.y, prevTip.z, base.x, base.y, base.z, tip.x, tip.y, tip.z);
      const m = Math.min(opts.samples ?? 4, subSteps(path));
      for (let k = 1; k <= m; k++) {
        const s = k / m;
        bladeAt(prevBase.x, prevBase.y, prevBase.z, prevTip.x, prevTip.y, prevTip.z, base.x, base.y, base.z, tip.x, tip.y, tip.z, s, BL, 0);
        const dx = BL[3] - BL[0], dy = BL[4] - BL[1], dz = BL[5] - BL[2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) continue;
        DIR.x = dx / len; DIR.y = dy / len; DIR.z = dz / len;
        O.x = BL[0]; O.y = BL[1]; O.z = BL[2];
        const r = world.raycast(O, DIR, len + radius, mask, RAY2);
        if (!r.hit) continue;
        const cosn = Math.abs(DIR.x * r.nx + DIR.y * r.ny + DIR.z * r.nz);
        const depth = (len - r.dist) * cosn + radius;
        if (depth > out.depth) {
          out.hit = true; out.depth = depth; out.s = s;
          out.x = r.x; out.y = r.y; out.z = r.z; out.nx = r.nx; out.ny = r.ny; out.nz = r.nz;
        }
        if (depth >= minDepth) break;
      }
      out.catches = out.hit && out.depth >= minDepth && out.planeDeg <= maxPlane;
      return out;
    },

    /** The soft separation steering of a body (unit-less, ≤ 1 per neighbour) — for AI that wants to blend it. */
    separationOf(a, out = { x: 0, z: 0 }) {
      out.x = 0; out.z = 0;
      for (const b of bodies) {
        if (b === a || !b.separation || !overlap2(a, b)) continue;
        const dx = a.x - b.x, dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        const gap = d - a.radius - b.radius;
        if (gap >= cfg.separationRadius || d < 1e-6) continue;
        const w = 1 - Math.max(0, gap) / cfg.separationRadius;
        out.x += (dx / d) * w;
        out.z += (dz / d) * w;
      }
      return out;
    },

    /** Bodies whose centre is within r of (x, z) (horizontal), into `out` (cleared). */
    bodiesNear(x, z, r, out = []) {
      out.length = 0;
      for (const b of bodies) if (Math.hypot(b.x - x, b.z - z) <= r + b.radius) out.push(b);
      return out;
    },

    /** Highest ground (statics or terrain) under (x, z) between yFrom and yFrom − maxDrop, or NaN (spawning, AI). */
    groundHeight(x, yFrom, z, maxDrop = 50, mask = MASK.ACTOR) {
      O.x = x; O.y = yFrom; O.z = z;
      const r = world.raycast(O, DOWN, maxDrop, mask, RAY2);
      return r.hit ? r.y : NaN;
    },
  };

  /** Sphere march against the terrain along a unit direction, up to `far`; returns t or -1 (fills TS normal). */
  function terrainSphereCast(ox, oy, oz, ux, uy, uz, far, r) {
    if (!terrain.sample(ox, oz, TS)) {
      // Outside the tiles at the start: still march (the path may enter a tile).
    } else if (oy < TS.h - BELOW_TOLERANCE) {
      return -1; // inside a mound: the terrain is not a wall from below
    }
    const clear = (t) => {
      if (!terrain.sample(ox + ux * t, oz + uz * t, TS)) return Infinity;
      return (oy + uy * t - TS.h) * TS.ny - r;
    };
    if (clear(0) <= 0) return 0;
    const step = Math.min(0.25, r);
    let prev = 0;
    for (let t = step; ; t += step) {
      if (t > far) t = far;
      if (clear(t) <= 0) {
        let lo = prev, hi = t;
        for (let k = 0; k < 12; k++) {
          const m = (lo + hi) * 0.5;
          if (clear(m) <= 0) hi = m;
          else lo = m;
        }
        clear(lo);
        return lo;
      }
      prev = t;
      if (t >= far) return -1;
    }
  }

  return world;
}

const DIR = { x: 0, y: 0, z: 0 };
const DOWN = { x: 0, y: -1, z: 0 };
const O = { x: 0, y: 0, z: 0 };
const RAY2 = { hit: false, dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, kind: null };

/**
 * Angle of the swing plane from horizontal, degrees: the plane of rotation of the blade between two steps (its normal
 * is the rotation axis). A blade that does not rotate (a thrust) has no swing plane → 90 (never catches).
 */
export function swingPlaneDeg(prevBase, prevTip, base, tip) {
  const ax = prevTip.x - prevBase.x, ay = prevTip.y - prevBase.y, az = prevTip.z - prevBase.z;
  const bx = tip.x - base.x, by = tip.y - base.y, bz = tip.z - base.z;
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  const cl = Math.hypot(cx, cy, cz);
  const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
  if (cl < 1e-4 * la * lb) return 90;
  return (Math.acos(Math.min(1, Math.abs(cy) / cl)) * 180) / Math.PI;
}

export { Body, CONTROLLER, MASK };
