// The kinematic capsule controller (TERV 4.3, D-28; GM 4.1): collide-and-slide with 3 push-out passes per sub-step,
// step-up 0.30 m, slope limit 45°, ground snap 0.30 m, on the analytic heightfield (heightcollide.js) and on the
// static BVH colliders (bvhworld.js). The walkable-contact rule of the old game (NOTES-29: on walkable ground the
// capsule is pushed out VERTICALLY, so it never creeps down a slope) is kept; steep contacts push horizontally only.
//
// A body is driven by its actor: each step the actor writes the wanted horizontal displacement (root motion or
// locomotion, metres per step) with setMove(dx, dz) and, for a jump, launch(vy). The world (world.js) moves every body
// at STEP_ORDER.phys and the actor reads back the result (x, y, z, grounded, landed, fallHeight, blocked, …).
//
// Query budget (TERV 9 W-05, TK B4): the triangles around a body are gathered ONCE into its TriCache with a margin and
// reused while the body stays inside it, so all sub-steps, push-out passes, the step-up attempt and the ground snap
// cost no further shapecast; a body needs at most 2 gathers per step (move + actor push) and usually 0–1.
import { BELOW_TOLERANCE } from './heightcollide.js';
import { CAT, MASK, segTriDist, TRI_STRIDE, TriCache } from './math.js';

/** Hero capsule and controller limits (TERV 4.3); hobbit: radius 0.25, height 1.10. */
export const CONTROLLER = Object.freeze({
  radius: 0.35,
  height: 1.85,
  stepHeight: 0.3,
  maxSlopeDeg: 45,
  snap: 0.3,
  skin: 0.02, //          contact distance that still counts as touching (ground detection without penetration)
  gatherMargin: 0.5, //   extra metres around the query box kept in a body's triangle cache
  subStepFrac: 0.45, //   max displacement per sub-step as a fraction of the radius (no tunnelling)
  passes: 3, //           push-out passes per sub-step
  terminalVel: 40,
});

/**
 * Jump (TERV 4.3): apex 0.8 m, ~36 frames in the air → v0 = 4h/T, g = 8h/T². The default world gravity is this g so
 * the actor's jump numbers come out exact: jumpVelocity(0.8, 36) = 5.33 m/s with gravity 17.78 m/s².
 */
export const jumpGravity = (apex = 0.8, airFrames = 36, hz = 60) => (8 * apex) / (airFrames / hz) ** 2;
export const jumpVelocity = (apex = 0.8, airFrames = 36, hz = 60) => (4 * apex) / (airFrames / hz);

let nextId = 1;

export class Body {
  /**
   * @param {object} o
   *   kind       'player' | 'enemy' | 'boss' | 'npc' | …
   *   radius, height, stepHeight, maxSlopeDeg, snap   (defaults: CONTROLLER)
   *   mass       for actor–actor pushes (kg-ish ratio); immovable: never pushed (boss)
   *   passable   a rolling player slides through this body (small enemies; TERV 4.3) — default: kind === 'enemy'
   *   separation soft 0.8 m separation steering among separation bodies (JK-22b) — default: kind === 'enemy'
   *   sleepable  a stationary, non-fighting body is updated only every 4th step (TK B4) — default: kind !== 'player'
   *   mask       static collider categories it collides with (MASK.ACTOR)
   */
  constructor(o = {}) {
    this.id = o.id ?? nextId++;
    this.kind = o.kind || 'npc';
    this.radius = o.radius ?? CONTROLLER.radius;
    this.height = o.height ?? CONTROLLER.height;
    this.stepHeight = o.stepHeight ?? CONTROLLER.stepHeight;
    this.maxSlopeDeg = o.maxSlopeDeg ?? CONTROLLER.maxSlopeDeg;
    this.cosSlope = Math.cos((this.maxSlopeDeg * Math.PI) / 180) - 1e-6;
    this.snap = o.snap ?? CONTROLLER.snap;
    this.mass = o.mass ?? 80;
    this.immovable = !!o.immovable;
    this.passable = o.passable ?? this.kind === 'enemy';
    this.separation = o.separation ?? this.kind === 'enemy';
    this.sleepable = o.sleepable ?? this.kind !== 'player';
    this.mask = o.mask ?? MASK.ACTOR;
    this.user = o.user ?? null; // the actor, for callers

    // State (feet point = bottom of the capsule).
    this.x = o.x ?? 0;
    this.y = o.y ?? 0;
    this.z = o.z ?? 0;
    this.px = this.x; // previous step, for render interpolation
    this.py = this.y;
    this.pz = this.z;
    this.vx = 0; // physical velocity (m/s): gravity, sliding on steep ground, impulses — decays on the ground
    this.vy = 0;
    this.vz = 0;
    this.moveX = 0; // wanted displacement this step (metres), written by the actor
    this.moveZ = 0;

    // Flags the actor sets.
    this.rolling = false; // roll in progress: passes through passable bodies (TERV 4.3)
    this.combat = false; // fighting: never sleeps

    // Results of the last step (read-only for actors).
    this.grounded = false;
    this.groundKind = null; // 'terrain' | 'mesh' | null
    this.groundNx = 0;
    this.groundNy = 1;
    this.groundNz = 0;
    this.onSteep = false; // touching ground steeper than the slope limit (sliding)
    this.blocked = false; // a wall stopped part of the move
    this.wallNx = 0;
    this.wallNz = 0;
    this.stepped = 0; // metres climbed by a step-up this step
    this.landed = false; // touched down this step
    this.fallHeight = 0; // apex − landing height of the last landing (fall damage, TERV 4.3)
    this.airFrames = 0;
    this.underTerrain = false; // deeper than BELOW_TOLERANCE under the heightfield: terrain ignored (inside a mound)
    this.asleep = false; // skipped this step (stationary sleepable body)
    this.pushOutFrames = 0; // roll-end push-out frames left (TERV 4.1 transitions: 4 frames)

    this.apexY = this.y;
    this.wasRolling = false;
    this.cache = new TriCache(64);
    this.stats = { shapecasts: 0, updates: 0, sleeps: 0, maxShapecastsPerStep: 0 };
    this._casts = 0; // shapecasts this step
    this._sx = 0; // separation displacement this step (world.js)
    this._sz = 0;
    this._woken = false; // pushed last step: not asleep this step
  }

  /** Wanted horizontal displacement for this step (metres). */
  setMove(dx, dz) {
    this.moveX = dx;
    this.moveZ = dz;
  }

  /** Vertical launch (a jump): sets vy, leaves the ground. */
  launch(vy) {
    this.vy = vy;
    this.grounded = false;
  }

  /** A physical impulse (m/s) on top of the actor's own move — knock-back, sliding; decays on the ground. */
  impulse(vx, vy, vz) {
    this.vx += vx;
    this.vy += vy;
    this.vz += vz;
  }

  /** Places the body without collision (spawn, respawn); clears velocity and interpolation history. */
  teleport(x, y, z) {
    this.x = this.px = x;
    this.y = this.py = y;
    this.z = this.pz = z;
    this.vx = this.vy = this.vz = 0;
    this.apexY = y;
    this.cache.version = -1;
    this.asleep = false;
  }

  /** Interpolated feet position for rendering (alpha from the loop). */
  lerp(alpha, out) {
    out.x = this.px + (this.x - this.px) * alpha;
    out.y = this.py + (this.y - this.py) * alpha;
    out.z = this.pz + (this.z - this.pz) * alpha;
    return out;
  }
}

// ---------------------------------------------------------------- move

/** While settling after a step-up, a contact whose normal has y >= this supports the capsule (the step edge). */
const STEP_EDGE_COS = 0.1;

const P = new Float64Array(3); // working position
const START = new Float64Array(3);
const A = new Float64Array(3); // plain-move result
const S6 = new Float64Array(6);
const Q = new Float64Array(6); // query box
const TS = { h: 0, nx: 0, ny: 1, nz: 0, gx: 0, gz: 0 };

/** Contact accumulator of one move attempt. */
function newContacts() {
  return { ground: false, gKind: null, gnx: 0, gny: 0, gnz: 0, wall: false, wnx: 0, wnz: 0, wallDepth: 0, ceiling: false, steep: false, snx: 0, sny: 0, snz: 0 };
}
const C = newContacts();
const CA = newContacts();
function resetContacts(c) {
  c.ground = false; c.gKind = null; c.gnx = 0; c.gny = 0; c.gnz = 0;
  c.wall = false; c.wnx = 0; c.wnz = 0; c.wallDepth = 0; c.ceiling = false; c.steep = false; c.snx = 0; c.sny = 0; c.snz = 0;
}
function copyContacts(d, s) {
  d.ground = s.ground; d.gKind = s.gKind; d.gnx = s.gnx; d.gny = s.gny; d.gnz = s.gnz;
  d.wall = s.wall; d.wnx = s.wnx; d.wnz = s.wnz; d.wallDepth = s.wallDepth; d.ceiling = s.ceiling; d.steep = s.steep; d.snx = s.snx; d.sny = s.sny; d.snz = s.snz;
}

/**
 * Makes sure the body's triangle cache covers the region it can touch while moving by (dx, dy, dz) (plus the step-up
 * lift and the snap depth). Gathers (one shapecast) only when the cached box does not cover it or the static world
 * changed. Returns true if it gathered.
 */
export function ensureCache(world, b, dx, dy, dz) {
  const st = world.statics;
  if (!st) return false;
  const r = b.radius + CONTROLLER.skin;
  Q[0] = Math.min(b.x, b.x + dx) - r;
  Q[1] = Math.min(b.y, b.y + dy) - b.snap - CONTROLLER.skin;
  Q[2] = Math.min(b.z, b.z + dz) - r;
  Q[3] = Math.max(b.x, b.x + dx) + r;
  Q[4] = Math.max(b.y, b.y + dy) + b.height + b.stepHeight + CONTROLLER.skin;
  Q[5] = Math.max(b.z, b.z + dz) + r;
  const cache = b.cache;
  if (cache.version === st.version && cache.covers(Q)) return false;
  const m = CONTROLLER.gatherMargin;
  const bx = cache.box;
  bx[0] = Q[0] - m; bx[1] = Q[1] - m; bx[2] = Q[2] - m; bx[3] = Q[3] + m; bx[4] = Q[4] + m; bx[5] = Q[5] + m;
  cache.clear();
  st.gather(bx, b.mask, cache);
  cache.version = st.version;
  b._casts++;
  b.stats.shapecasts++;
  return true;
}

/**
 * Push-out of the capsule at P against the cached triangles, up to CONTROLLER.passes passes. Walkable contacts push
 * vertically, steep ones horizontally, ceilings along their normal. (rcx, rcy, rcz): the capsule centre before this
 * sub-step, to orient a triangle the segment has pierced.
 */
function depenetrate(b, c, rcx, rcy, rcz, groundCos) {
  const cache = b.cache;
  const T = cache.data;
  const n = cache.count;
  if (!n) return;
  const r = b.radius;
  const skin = CONTROLLER.skin;
  const reach = r + skin;
  const cosS = groundCos;
  for (let pass = 0; pass < CONTROLLER.passes; pass++) {
    let pushed = false;
    for (let k = 0, i = 0; k < n; k++, i += TRI_STRIDE) {
      const y0 = P[1] + r;
      const y1 = P[1] + b.height - r;
      if (T[i + 12] > P[0] + reach || T[i + 15] < P[0] - reach || T[i + 14] > P[2] + reach || T[i + 17] < P[2] - reach) continue;
      if (T[i + 13] > y1 + reach || T[i + 16] < y0 - reach) continue;
      const d = segTriDist(P[0], y0, P[2], P[0], y1, P[2], T, i, S6);
      if (d >= reach) continue;
      let nx, ny, nz, depth;
      if (d > 1e-9) {
        nx = (S6[3] - S6[0]) / d; ny = (S6[4] - S6[1]) / d; nz = (S6[5] - S6[2]) / d;
        depth = r - d;
      } else {
        // Pierced: the face normal, oriented to the side the capsule centre came from.
        nx = T[i + 9]; ny = T[i + 10]; nz = T[i + 11];
        const side = (rcx - T[i]) * nx + (rcy - T[i + 1]) * ny + (rcz - T[i + 2]) * nz;
        if (side < 0) {
          nx = -nx; ny = -ny; nz = -nz;
        }
        const s0 = (P[0] - T[i]) * nx + (y0 - T[i + 1]) * ny + (P[2] - T[i + 2]) * nz;
        const s1 = (P[0] - T[i]) * nx + (y1 - T[i + 1]) * ny + (P[2] - T[i + 2]) * nz;
        depth = r - Math.min(s0, s1);
      }
      // Walkable: the contact normal within the slope limit — or, while settling after a step-up (cosS = STEP_EDGE_COS),
      // the rounded contact with a step EDGE (normal not along the face normal); a steep face itself never supports.
      const faceLike = Math.abs(nx * T[i + 9] + ny * T[i + 10] + nz * T[i + 11]) > 0.999;
      if (ny >= cosS && (cosS >= b.cosSlope || !faceLike || ny >= b.cosSlope)) {
        // Walkable: vertical push-out; it is ground.
        if (!c.ground || ny > c.gny) {
          c.ground = true; c.gKind = 'mesh'; c.gnx = nx; c.gny = ny; c.gnz = nz;
        }
        if (depth > 0) {
          P[1] += Math.min(depth / ny, r);
          pushed = true;
        }
      } else if (ny <= -0.5) {
        // Ceiling.
        if (depth > 0) {
          c.ceiling = true;
          P[0] += nx * depth; P[1] += ny * depth; P[2] += nz * depth;
          pushed = true;
        }
      } else {
        // Wall or too-steep ground: horizontal push-out only.
        const hl = Math.hypot(nx, nz);
        if (hl < 1e-6) continue;
        if (depth > 0 || d < r + skin * 0.5) {
          c.wall = true;
          if (depth > c.wallDepth || !c.wnx && !c.wnz) {
            c.wnx = nx / hl; c.wnz = nz / hl; c.wallDepth = Math.max(c.wallDepth, depth);
          }
          if (ny > 0.05) {
            c.steep = true; c.snx = nx; c.sny = ny; c.snz = nz;
          }
        }
        if (depth > 0) {
          const push = Math.min(depth / hl, r);
          P[0] += (nx / hl) * push; P[2] += (nz / hl) * push;
          pushed = true;
        }
      }
    }
    if (!pushed) break;
  }
}

/** Terrain contact at P: walkable → stand on it; steep → push out along the normal (slide). */
function terrainContact(world, b, c, sdx, sdz, sdy = 0) {
  const hf = world.terrain;
  if (!hf || b.underTerrain) return;
  if (!hf.sample(P[0], P[2], TS)) return;
  // W-16c: deep under the surface (inside a mound — a crawl that leaves a hole cell of the mouth) the one-sided terrain
  // is ignored per sub-step too, not only by the body's start position (it would lift a crouched hero onto the mound)
  if (P[1] < TS.h - BELOW_TOLERANCE) {
    // W-20b: … unless this sub-step came from OUTSIDE (the previous point above the surface, not a hole): then it ran
    // into a steep face — a jump landing on a chalk wall went straight through it and fell under the world. Take the
    // horizontal move back and go on with the normal contact there.
    const px = P[0] - sdx, pz = P[2] - sdz;
    if (!hf.sample(px, pz, TS) || P[1] - sdy < TS.h - BELOW_TOLERANCE) return;
    const gl = Math.hypot(TS.gx, TS.gz);
    P[0] = px;
    P[2] = pz;
    c.wall = true;
    if (gl > 1e-9) {
      c.wnx = -TS.gx / gl;
      c.wnz = -TS.gz / gl;
    }
  }
  if (TS.ny < b.cosSlope) {
    // Steep terrain: take back the uphill part of this sub-step's horizontal move (no climbing walls of earth).
    const gl = Math.hypot(TS.gx, TS.gz);
    if (gl > 1e-9) {
      const ux = TS.gx / gl, uz = TS.gz / gl;
      const up = sdx * ux + sdz * uz;
      if (up > 0 && P[1] < TS.h + CONTROLLER.skin) {
        P[0] -= ux * up;
        P[2] -= uz * up;
        c.wall = true;
        c.wnx = -ux;
        c.wnz = -uz;
        if (!hf.sample(P[0], P[2], TS)) return;
      }
    }
  }
  const gap = P[1] - TS.h;
  if (gap > CONTROLLER.skin) return;
  if (TS.ny >= b.cosSlope) {
    if (gap < 0) P[1] = TS.h;
    if (!c.ground || TS.ny > c.gny || c.gKind === 'terrain') {
      c.ground = true; c.gKind = 'terrain'; c.gnx = TS.nx; c.gny = TS.ny; c.gnz = TS.nz;
    }
  } else {
    c.steep = true; c.snx = TS.nx; c.sny = TS.ny; c.snz = TS.nz;
    if (gap < 0) {
      // Out along the normal: on a plane this lands exactly on the surface, displaced downhill.
      const depth = -gap * TS.ny;
      P[0] += TS.nx * depth;
      P[1] += TS.ny * depth;
      P[2] += TS.nz * depth;
    }
  }
}

/**
 * Moves P by (dx, dy, dz) in sub-steps with push-out and terrain contact; accumulates contacts in c. `groundCos`: the
 * contact normal's y above which a contact is ground (pushed out vertically) - the slope limit, except while
 * settling at the end of a step-up, where the capsule may rest on the rounded step edge.
 */
function slide(world, b, c, dx, dy, dz, groundCos = b.cosSlope) {
  const len = Math.hypot(dx, dy, dz);
  const n = Math.max(1, Math.ceil(len / (b.radius * CONTROLLER.subStepFrac)));
  const sx = dx / n, sy = dy / n, sz = dz / n;
  for (let s = 0; s < n; s++) {
    const rcx = P[0], rcy = P[1] + b.height * 0.5, rcz = P[2];
    P[0] += sx; P[1] += sy; P[2] += sz;
    depenetrate(b, c, rcx, rcy, rcz, groundCos);
    terrainContact(world, b, c, sx, sz, sy);
  }
}

/** Ground probe after a move: a grounded body follows the ground down by up to `snap` metres. */
function snapDown(world, b, c) {
  // Try a probe move straight down; accept only if it finds walkable ground.
  const x = P[0], y = P[1], z = P[2];
  resetContacts(C);
  slide(world, b, C, 0, -b.snap, 0);
  if (C.ground && P[1] <= y + 1e-9) {
    c.ground = true; c.gKind = C.gKind; c.gnx = C.gnx; c.gny = C.gny; c.gnz = C.gnz;
    return true;
  }
  P[0] = x; P[1] = y; P[2] = z;
  return false;
}

/**
 * One physics step of one body: gravity, collide-and-slide, step-up, ground snap, landing. The actor-actor pass and
 * the roll-end push-out are in world.js. (dx, dz): the horizontal displacement to apply this step (actor move +
 * separation steering + velocity).
 */
export function moveBody(world, b, dx, dz, dt) {
  const wasGrounded = b.grounded;
  const hf = world.terrain;
  // One-sided terrain: deep under it (inside a mound) → ignore it for this step.
  if (hf) {
    const h = hf.heightAt(b.x, b.z);
    b.underTerrain = h === h && b.y < h - BELOW_TOLERANCE;
  }

  // Vertical velocity: the average of the old and new velocity (exact under constant gravity, so the jump apex and
  // air time of TERV 4.3 come out as specified).
  let dy = 0;
  if (!wasGrounded || b.vy > 0) {
    const v0 = b.vy;
    b.vy -= world.gravity * dt;
    if (b.vy < -CONTROLLER.terminalVel) b.vy = -CONTROLLER.terminalVel;
    dy = (v0 + b.vy) * 0.5 * dt;
  } else if (b.vy < 0) {
    b.vy = 0;
  }
  dx += b.vx * dt;
  dz += b.vz * dt;

  ensureCache(world, b, dx, dy, dz);

  START[0] = b.x; START[1] = b.y; START[2] = b.z;
  P[0] = b.x; P[1] = b.y; P[2] = b.z;
  resetContacts(CA);
  slide(world, b, CA, dx, dy, dz);
  let stepped = 0;

  // Step-up: a grounded body blocked by a wall tries lift → move → drop (all within the cached triangles).
  const want = Math.hypot(dx, dz);
  if (wasGrounded && CA.wall && want > 1e-5 && b.vy <= 0) {
    const ux = dx / want, uz = dz / want;
    const progA = (P[0] - START[0]) * ux + (P[2] - START[2]) * uz;
    if (progA < want - 0.002) {
      A[0] = P[0]; A[1] = P[1]; A[2] = P[2];
      P[0] = START[0]; P[1] = START[1]; P[2] = START[2];
      resetContacts(C);
      slide(world, b, C, 0, b.stepHeight, 0);
      const lifted = P[1] - START[1];
      if (!C.ceiling && lifted > b.stepHeight * 0.9) {
        resetContacts(C);
        slide(world, b, C, dx, 0, dz);
        const progB = (P[0] - START[0]) * ux + (P[2] - START[2]) * uz;
        const ly = P[1];
        resetContacts(C);
        // Settle: any upward-facing contact supports (the round bottom rides over the step edge in 1-3 steps).
        slide(world, b, C, 0, -(lifted + b.snap), 0, STEP_EDGE_COS);
        const rise = P[1] - START[1];
        if (C.ground && P[1] < ly - 1e-6 && rise <= b.stepHeight + 0.005 && rise > 0.005 && progB > progA + 0.001) {
          stepped = rise;
          copyContacts(CA, C);
        } else {
          P[0] = A[0]; P[1] = A[1]; P[2] = A[2];
        }
      } else {
        P[0] = A[0]; P[1] = A[1]; P[2] = A[2];
      }
    }
  }

  // Ground snap: a body that was grounded and is not rising follows the ground down by up to `snap`.
  if (!CA.ground && wasGrounded && b.vy <= 0) snapDown(world, b, CA);

  // Results.
  b.x = P[0]; b.y = P[1]; b.z = P[2];
  b.stepped = stepped;
  b.blocked = CA.wall;
  b.wallNx = CA.wnx;
  b.wallNz = CA.wnz;
  b.onSteep = CA.steep && !CA.ground;
  b.landed = false;
  if (CA.ceiling && b.vy > 0) b.vy = 0;
  if (CA.ground) {
    if (!wasGrounded) {
      b.landed = true;
      b.fallHeight = Math.max(0, b.apexY - b.y);
    }
    b.grounded = true;
    b.groundKind = CA.gKind;
    b.groundNx = CA.gnx; b.groundNy = CA.gny; b.groundNz = CA.gnz;
    if (b.vy < 0) b.vy = 0;
    b.airFrames = 0;
    b.apexY = b.y;
    // Ground friction on the physical velocity (impulses, slides): ~90 % gone in 10 steps.
    b.vx *= 0.8;
    b.vz *= 0.8;
    if (Math.abs(b.vx) < 1e-3) b.vx = 0;
    if (Math.abs(b.vz) < 1e-3) b.vz = 0;
  } else {
    b.grounded = false;
    b.groundKind = null;
    b.airFrames++;
    if (b.y > b.apexY) b.apexY = b.y;
    if (CA.steep) {
      // Sliding: drop the velocity component into the steep surface.
      const vn = b.vx * CA.snx + b.vy * CA.sny + b.vz * CA.snz;
      if (vn < 0) {
        b.vx -= CA.snx * vn;
        b.vy -= CA.sny * vn;
        b.vz -= CA.snz * vn;
      }
    }
  }
}

/**
 * Horizontal correction move (actor push, separation, roll-end push-out): slides with walls and steep terrain, no
 * step-up, keeps the ground (snap). May gather once more if the push leaves the cached box.
 */
export function pushBody(world, b, dx, dz) {
  if (dx === 0 && dz === 0) return;
  ensureCache(world, b, dx, 0, dz);
  P[0] = b.x; P[1] = b.y; P[2] = b.z;
  resetContacts(CA);
  slide(world, b, CA, dx, 0, dz);
  if (!CA.ground && b.grounded) snapDown(world, b, CA);
  b.x = P[0]; b.y = P[1]; b.z = P[2];
  if (CA.wall) {
    b.blocked = true;
    b.wallNx = CA.wnx;
    b.wallNz = CA.wnz;
  }
}

export { CAT, MASK };
