// The navigation of an area (W-18, TERV 8.1 "Navigáció" / JK-41, D-29): the enemies walk around what a straight line
// cannot pass. Outdoors a 1 m grid (grid.js) with an A* bounded to the leash circle (astar.js) — at most ONE new search
// per frame, the rest wait in a queue; inside the barrows a waypoint graph over the portals of the barrow kit
// (waypoints.js) with toggleable door edges; per spawn group a flow field (baked) to walk home along on a leash return.
// No three.js here (node QA runs it); the debug overlay is src/nav/debug.js.
//
//   const nav = await loadNav(ctx, { area: 'barrow-downs' });      // nav.json + grid.bin + flow.bin (≈ 0.4 MB)
//   nav.attach(actorWorld)            // env.nav = nav (brain.js applyWant calls nav.steer), registers the enemies and the
//                                     //   later spawns with their spawn group (spawnEnemy opts.navGroup, else the group
//                                     //   with a point at the spawn, else a group made from the spawn point)
//   nav.bindDoors(barrows.doors)      // follows the W-16 doors (chamber.js door.set(t) → the graph's door edges)
//   nav.setDoor('rv2-slab', 1)        // or by hand: 0 closed … 1 open (passable from 0.75)
//   nav.steer(enemy)                  // the brain's movement hook (brain.js applyWant): bends enemy.want towards the next
//                                     //   waypoint when the target (combat) or home (return) is not in straight reach
//   nav.stats                         // { frames, ms, avgMs, maxMs, searches, maxSearchesFrame, queue, maxQueue, … }
//   nav.agents                        // Map enemy → agent (path, mode, group …; the debug view draws them)
//
// The movement hook only bends a wish that already heads for the target (within ~37°) or home; circling, corridor
// queueing, sidesteps and attacks keep the brain's own movement. Coordinates: MAP metres inside (x east, y north);
// actors are WORLD (X = x, Z = -y).
/** The yaw of a world direction (the combat code's convention: atan2(x, z)). */
const yawOf = (x, z) => Math.atan2(x, z);
import { createGridSearch, FLOW, flowField } from './astar.js';
import { avoidMask, CELL, createGrid, DIRS } from './grid.js';
import { createWaypoints, detour } from './waypoints.js';

/** Tunables (m, frames at 60 Hz). */
export const NAV = Object.freeze({
  chaseCos: 0.8, //         the wish is a chase when it points within ~37° of the target direction
  reachEvery: 6, //         straight-reach re-check period (staggered by enemy index) …
  reachMove: 1.0, //        … or when the target moved this far since the last check
  replanMove: 1.5, //       a path is stale when its goal is this far from the target …
  replanAge: 180, //        … or this old
  waypointReach: 0.6, //    next waypoint when this close
  portalReach: 0.8, //      portals (barrow) are passed a bit earlier
  stuckFrames: 45, //       no progress for this long → replan
  stuckDist: 0.15,
  leashMargin: 0, //        the A* circle = the group's leash circle (JK-41: r 30 m → ≤ 2 900 cells), grown to hold the agent + 3 m
  flowMargin: 8, //         flow fields reach the leash + this
  maxR: 48, //              the largest A* circle (array size)
  lookAhead: 6, //          flow-field cells looked ahead (the farthest one in straight reach is steered at)
  defaultLeash: 22, //      TERV 6 intro
  pathCap: 96, //           waypoints per path
  doneHold: 30, //          a finished path is not re-planned within this many frames of its making
  sliceExpand: 260, //      grid A* cells expanded per frame at most (a longer search continues the next frame)
  mouthHold: 1.5, //        a group that may not enter barrows waits this close to the mouth
  timeRing: 4096, //        frame times kept for the percentiles (stats.p99)
});

const MODE = Object.freeze({ NONE: 0, CHASE: 1, HOME: 2 });
/** A steering result besides true (bent: DIR) and false (the brain's own line): stand and wait. */
const HOLD = 2;
const now = () => performance.now();

/**
 * Loads the baked navigation of an area (tools/navbake/navbake.mjs → assets/world/<area>/nav/).
 * @param {object} ctx  { assets: { json(url), bin(url) } }
 */
export async function loadNav(ctx, { area = 'barrow-downs' } = {}) {
  const base = `assets/world/${area}/nav/`;
  const meta = await ctx.assets.json(`${base}nav.json`);
  const [g, f] = await Promise.all([ctx.assets.bin(`${base}${meta.grid.file}`), ctx.assets.bin(`${base}${meta.flowFile}`)]);
  return createNav({ meta, grid: new Uint8Array(g), flow: new Uint8Array(f) });
}

/**
 * @param {{ meta: object, grid: Uint8Array, flow: Uint8Array }} data   nav.json + the two binaries
 */
export function createNav(data) {
  const meta = data.meta;
  if (meta.format !== 'souls-nav-1') throw new Error(`nav: unknown format ${meta.format}`);
  const grid = createGrid(meta.grid, data.grid);
  const wp = createWaypoints(meta.graph);
  const search = createGridSearch(grid, { maxR: NAV.maxR });
  const groups = new Map();
  for (const gd of meta.groups) groups.set(gd.id, makeGroup(gd, data.flow));
  const agents = new Map();
  const queue = [];
  const tmp = new Float32Array(NAV.pathCap * 2);
  const OUT = { x: 0, y: 0 };
  const DIR = { x: 0, y: 0 };
  const BOUND = { cx: 0, cy: 0, r: 0, avoid: 0 };
  const GOAL = { outside: false, space: -1, x: 0, y: 0 }; // the graph route's goal (no allocation per plan)
  let curFrame = -1;
  let sliceLeft = NAV.sliceExpand; // grid cells this frame may still expand
  let active = null; //               the agent whose grid search runs (over one or more frames)
  let activeMs = 0;
  let frameMs = 0;
  let frameSearches = 0;
  let framesTimed = 0;
  let runtimeGroups = 0;
  const ring = new Float32Array(NAV.timeRing);

  const stats = {
    frames: 0, //            frames with at least one steer call
    ms: 0, //                the last such frame's nav time (steer + searches)
    avgMs: 0, //             mean over every steered frame (since resetStats)
    maxMs: 0,
    totalMs: 0,
    p99Ms: 0, //             99th percentile of the steered frames (percentiles())
    searches: 0, //          grid A* runs started
    searchMs: 0,
    maxSearchMs: 0, //       the longest whole search (all its slices)
    maxSliceMs: 0, //        the longest one-frame slice of a search
    maxSearchesFrame: 0, //  new searches started in one frame: ≤ 1 (the TERV budget)
    slicedSearches: 0, //    searches that needed more than one frame
    unreached: 0, //         searches whose goal was not reachable inside the circle (closest point instead)
    holds: 0, //             frames an outdoor group waited at a barrow mouth
    queue: 0,
    maxQueue: 0,
    graphRoutes: 0,
    steers: 0, //            steer calls that bent the wish
    calls: 0,
    expandedMax: 0,
    setupMs: 0, //           runtime flow fields of groups made from a spawn point (at registration, not per frame)
  };

  function makeGroup(gd, flowBytes) {
    const g = {
      id: gd.id,
      layer: gd.layer,
      zone: gd.zone,
      home: { x: gd.home[0], y: gd.home[1] },
      homeSpace: gd.homeSpace ?? -1,
      leash: gd.leash ?? NAV.defaultLeash,
      avoid: avoidMask(gd.avoid ?? ['bombadil']),
      barrows: gd.barrows ?? gd.layer !== 'out',
      height: gd.height ?? 1.85,
      anchor: gd.anchor ? { x: gd.anchor[0], y: gd.anchor[1] } : { x: gd.home[0], y: gd.home[1] },
      flow: gd.flow ? view(gd.flow, flowBytes) : null,
      points: gd.points || [],
      table: null,
      tableVer: -1,
      runtime: false,
    };
    return g;
  }

  function view(f, bytes) {
    return { cx0: f.cx0, cy0: f.cy0, w: f.w, h: f.h, hx: f.hx, hy: f.hy, r: f.r, dir: bytes.subarray(f.offset, f.offset + f.w * f.h), dist: null };
  }

  // ---------------------------------------------------------------------------------------------- registration

  /** The agent of an enemy (made on first use; register() does it at spawn). */
  function agentOf(enemy) {
    let ag = agents.get(enemy);
    if (!ag) ag = register(enemy);
    return ag;
  }

  /** Binds an enemy to its spawn group (opts.navGroup → a group point at the spawn → a group of its own). */
  function register(enemy) {
    const sp = enemy.spawn;
    const sx = sp.x;
    const sy = -sp.z;
    let group = null;
    const want = enemy.opts && enemy.opts.navGroup;
    if (want) group = groups.get(want) || null;
    if (!group) {
      for (const g of groups.values()) {
        if (g.runtime) continue;
        for (const p of g.points) if (Math.hypot(p.at[0] - sx, p.at[1] - sy) <= 1.0) group = g;
        if (group) break;
      }
    }
    if (!group) group = runtimeGroup(enemy, sx, sy);
    const ag = {
      enemy,
      group,
      height: enemy.fighter.height ?? enemy.def.height ?? 1.85,
      mode: MODE.NONE,
      path: new Float32Array(NAV.pathCap * 2),
      n: 0,
      i: 0,
      planMode: MODE.NONE,
      planFrame: -1e9,
      planVer: -1,
      goalX: 0,
      goalY: 0,
      needGrid: false,
      pending: false,
      reachFrame: -1e9,
      reach: false,
      reachX: 0,
      reachY: 0,
      lastX: sx,
      lastY: sy,
      lastMoveFrame: 0,
      layer: -1,
      bent: false,
      hold: false,
      final: false, //     the return's last leg: the group's home cell reached, an A* on to the own spawn point
      reached: true, //    the last plan reached its goal (false: the closest point; no re-plan while it stalls there)
      searches: 0,
      gx: 0,
      gy: 0,
      gl: -1,
      // the enemy's own spawn point (the leash return's goal) and its barrow space
      sx,
      sy,
      spawnSpace: wp.locate(sx, sy, enemy.fighter.actor ? enemy.fighter.actor.y : 0),
    };
    agents.set(enemy, ag);
    return ag;
  }

  /** A group from a spawn point (sandbox / QA spawns, or a W-20c spawn without a baked group): the flow field now. */
  function runtimeGroup(enemy, sx, sy) {
    const t0 = now();
    const h = enemy.actor ? enemy.actor.y : 0;
    const space = wp.locate(sx, sy, h);
    const leash = enemy.def.leash ?? NAV.defaultLeash;
    const g = {
      id: `rt-${enemy.id || runtimeGroups}`,
      layer: space >= 0 ? wp.barrowOfSpace(space) : 'out',
      zone: null,
      home: { x: sx, y: sy },
      homeSpace: space,
      leash,
      avoid: avoidMask(['bombadil']),
      barrows: space >= 0,
      height: enemy.def.height ?? 1.85,
      anchor: { x: sx, y: sy },
      flow: null,
      points: [{ id: enemy.id, at: [sx, sy] }],
      table: null,
      tableVer: -1,
      runtime: true,
    };
    runtimeGroups++;
    if (space >= 0) {
      const m = mainMouth(g.layer, sx, sy);
      if (m) g.anchor = { x: m.mouth.outside[0], y: m.mouth.outside[1] };
    }
    const inGrid = grid.cellOf(g.anchor.x, g.anchor.y) >= 0;
    if (inGrid) g.flow = flowField(grid, g.anchor.x, g.anchor.y, Math.min(NAV.maxR, leash + NAV.flowMargin), g.avoid);
    groups.set(g.id, g);
    stats.setupMs += now() - t0;
    return g;
  }

  function mainMouth(barrowId, x, y) {
    let best = null;
    let bd = Infinity;
    for (const i of wp.mouthsOf(barrowId)) {
      const p = wp.portals[i];
      if (!p.mouth || !p.mouth.outside) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------- frame accounting

  function newFrame(frame) {
    if (frame === curFrame) return;
    if (curFrame >= 0 && frameMs > 0) commitFrame();
    curFrame = frame;
    frameMs = 0;
    frameSearches = 0;
    sliceLeft = NAV.sliceExpand;
    // the running search continues, or the queue's head starts (FIFO; an agent that no longer needs it is skipped)
    const t0 = now();
    pump();
    frameMs += now() - t0;
  }

  /** Runs this frame's grid-search work: the active search's next slice, at most one new search per frame. */
  function pump() {
    for (;;) {
      if (!active) {
        if (frameSearches >= 1) break;
        let ag = null;
        while (queue.length) {
          const q = queue.shift();
          q.pending = false;
          if (agents.has(q.enemy) && q.enemy.fighter.alive && q.needGrid) {
            ag = q;
            break;
          }
        }
        if (!ag) break;
        startGrid(ag);
        if (!active) continue; // no search was possible (a start outside the circle): the next one may start
      }
      if (sliceLeft <= 0) break;
      const e0 = search.last.expanded;
      const t0 = now();
      const done = search.run(sliceLeft);
      const ms = now() - t0;
      activeMs += ms;
      stats.searchMs += ms;
      if (ms > stats.maxSliceMs) stats.maxSliceMs = ms;
      sliceLeft -= search.last.expanded - e0;
      if (!done) {
        active.sliced = true;
        break;
      }
      finishGrid(active);
      active = null;
    }
    stats.queue = queue.length;
  }

  function commitFrame() {
    stats.frames++;
    ring[framesTimed % ring.length] = frameMs;
    framesTimed++;
    stats.ms = frameMs;
    stats.totalMs += frameMs;
    stats.avgMs = stats.totalMs / framesTimed;
    if (frameMs > stats.maxMs) stats.maxMs = frameMs;
  }

  /** Percentiles of the steered frames' nav time (the last NAV.timeRing frames). */
  function percentiles() {
    const n = Math.min(framesTimed, ring.length);
    if (!n) return { n: 0, p50: 0, p95: 0, p99: 0, max: 0 };
    const a = Array.from(ring.subarray(0, n)).sort((x, y) => x - y);
    const q = (p) => a[Math.min(n - 1, Math.floor(p * n))];
    stats.p99Ms = q(0.99);
    return { n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: a[n - 1] };
  }

  // ---------------------------------------------------------------------------------------------- the hook

  /** brain.js applyWant: bends a free enemy's walk wish along the navigation (no-op when the straight line is fine). */
  function steer(enemy) {
    const f = enemy.fighter;
    if (!f.alive || f.act.kind !== 'idle') return;
    const w = enemy.want;
    const v2 = w.vx * w.vx + w.vz * w.vz;
    if (v2 < 0.0025) return;
    const b = enemy.brain;
    if (!b) return;
    const env = b.env;
    newFrame(env.frame | 0);
    stats.calls++;
    let mode = MODE.NONE;
    const a = f.actor;
    if (b.state === 'return') mode = MODE.HOME;
    else if (b.target && (b.state === 'combat' || b.state === 'alert')) {
      const t = b.target.actor;
      const dx = t.x - a.x;
      const dz = t.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3 && (w.vx * dx + w.vz * dz) / (Math.sqrt(v2) * d) >= NAV.chaseCos) mode = MODE.CHASE;
    }
    if (mode === MODE.NONE) return;
    const t0 = now();
    const ag = agentOf(enemy);
    if (mode !== MODE.HOME) ag.final = false;
    ag.mode = mode;
    const ax = a.x;
    const ay = -a.z;
    ag.layer = wp.locate(ax, ay, a.y);
    const frame = env.frame | 0;
    // progress (stuck detection)
    if (Math.hypot(ax - ag.lastX, ay - ag.lastY) > NAV.stuckDist) {
      ag.lastX = ax;
      ag.lastY = ay;
      ag.lastMoveFrame = frame;
    }
    const ok = mode === MODE.HOME ? homeDir(ag, ax, ay, frame) : chaseDir(ag, b.target.actor, ax, ay, frame, enemy.index | 0);
    ag.bent = ok === true;
    ag.hold = ok === HOLD;
    if (ok === HOLD) {
      // an outdoor group at the mouth of the barrow the target is in: wait there, facing it
      const t = b.target.actor;
      w.yaw = yawOf(t.x - a.x, t.z - a.z);
      w.vx = 0;
      w.vz = 0;
      w.turn = true;
      stats.holds++;
    } else if (ok) {
      const v = Math.sqrt(v2);
      w.vx = DIR.x * v;
      w.vz = -DIR.y * v;
      w.yaw = yawOf(w.vx, w.vz);
      w.turn = true;
      stats.steers++;
    }
    frameMs += now() - t0;
  }

  /** The chase: straight when possible, else the planned path (graph inside a barrow, grid A* outdoors). */
  function chaseDir(ag, t, ax, ay, frame, idx) {
    const tx = t.x;
    const ty = -t.z;
    const tl = wp.locate(tx, ty, t.y);
    const al = ag.layer;
    // straight reach: the same barrow space, or both outdoors with a clear grid line
    if (al >= 0 && al === tl) {
      dropPath(ag);
      return obstacleDir(al, ax, ay, tx, ty);
    }
    if (al < 0 && tl < 0 && reachable(ag, ax, ay, tx, ty, frame, idx)) {
      dropPath(ag);
      return false;
    }
    // an outdoor group does not follow into a barrow: it waits at the mouth
    if (al < 0 && tl >= 0 && !ag.group.barrows) {
      const m = mainMouth(wp.barrowOfSpace(tl), ax, ay);
      if (m && Math.hypot(m.mouth.outside[0] - ax, m.mouth.outside[1] - ay) <= NAV.mouthHold) {
        dropPath(ag);
        return HOLD;
      }
    }
    // a path: still good? (an unreached plan — the closest point of the circle — is kept while the target stays put)
    const stuck = frame - ag.lastMoveFrame > NAV.stuckFrames;
    const moved = Math.hypot(tx - ag.goalX, ty - ag.goalY) > NAV.replanMove;
    const done = ag.i >= ag.n && frame - ag.planFrame > NAV.doneHold;
    const stale = ag.planMode !== MODE.CHASE || ag.planVer !== wp.version || frame - ag.planFrame > NAV.replanAge || moved || (ag.reached && (done || stuck));
    if (stale && !(ag === active || ag.pending)) {
      if (stuck) ag.lastMoveFrame = frame; // one replan per stall
      plan(ag, MODE.CHASE, ax, ay, al, tx, ty, tl, frame);
    }
    if (!ag.reached && ag.i >= ag.n && al < 0 && ag.planMode === MODE.CHASE) return HOLD; // at the closest point: wait
    return follow(ag, ax, ay, al);
  }

  /** The cached straight-reach test of an outdoor agent to (tx, ty) (re-checked every NAV.reachEvery frames, staggered). */
  function reachable(ag, ax, ay, tx, ty, frame, idx) {
    if (frame - ag.reachFrame >= NAV.reachEvery || Math.hypot(tx - ag.reachX, ty - ag.reachY) > NAV.reachMove) {
      ag.reach = grid.lineClear(ax, ay, tx, ty, ag.group.avoid);
      ag.reachFrame = frame - (idx % 3); // spread the agents' checks over the frames
      ag.reachX = tx;
      ag.reachY = ty;
    }
    return ag.reach;
  }

  /**
   * The leash return to the enemy's own spawn point: the group's flow field outdoors (towards the home, or the home
   * barrow's mouth), its portal table inside its barrow, a graph route out of any other barrow.
   */
  function homeDir(ag, ax, ay, frame) {
    const g = ag.group;
    const al = ag.layer;
    const e = ag.enemy;
    const sx = e.spawn.x;
    const sy = -e.spawn.z;
    if (g.layer !== 'out' && al >= 0 && wp.barrowOfSpace(al) === g.layer) {
      // inside the home barrow: the own spawn space straight; a spawn space off the group's home space by a graph
      // route; else the group's portal table (recomputed when a door changed)
      if (al === ag.spawnSpace) {
        dropPath(ag);
        return obstacleDir(al, ax, ay, sx, sy);
      }
      if (ag.spawnSpace >= 0 && ag.spawnSpace !== g.homeSpace && wp.barrowOfSpace(ag.spawnSpace) === g.layer) {
        const stale = ag.planMode !== MODE.HOME || ag.planVer !== wp.version || (ag.i >= ag.n && frame - ag.planFrame > NAV.doneHold) || frame - ag.planFrame > NAV.replanAge;
        if (stale) plan(ag, MODE.HOME, ax, ay, al, sx, sy, ag.spawnSpace, frame);
        return follow(ag, ax, ay, al);
      }
      dropPath(ag);
      if (al === g.homeSpace || g.homeSpace < 0) return obstacleDir(al, ax, ay, g.home.x, g.home.y);
      if (g.tableVer !== wp.version) {
        g.table = wp.homeTable(g.homeSpace, g.home.x, g.home.y, g.height, g.table || undefined);
        g.tableVer = wp.version;
      }
      return portalStep(al, ax, ay, g, 0);
    }
    if (al >= 0) {
      // in a barrow that is not home (or an outdoor group chased inside): out by the best mouth
      const stale = ag.planMode !== MODE.HOME || ag.planVer !== wp.version || (ag.i >= ag.n && frame - ag.planFrame > NAV.doneHold) || frame - ag.planFrame > NAV.replanAge;
      if (stale) plan(ag, MODE.HOME, ax, ay, al, g.anchor.x, g.anchor.y, -1, frame);
      return follow(ag, ax, ay, al);
    }
    // outdoors, an outdoor group: straight home when the line is clear
    if (g.layer === 'out' && reachable(ag, ax, ay, sx, sy, frame, e.index | 0)) {
      dropPath(ag);
      return false;
    }
    // the flow field towards the anchor (the home, or the home barrow's mouth); from its home cell on, an A* to the
    // own spawn point (an outdoor group's member may stand a few metres off the group's home)
    const ff = ag.final ? null : g.flow;
    if (ff) {
      const code = flowCode(ff, ax, ay);
      if (code === FLOW.HOME && g.layer !== 'out') {
        // at the mouth: step in
        dropPath(ag);
        const m = mainMouth(g.layer, ax, ay);
        return m ? setDir(m.mouth.inside[0] - ax, m.mouth.inside[1] - ay) : false;
      }
      if (code !== FLOW.NONE && code !== FLOW.HOME) {
        dropPath(ag);
        return flowStep(ff, ax, ay, g.avoid);
      }
      if (code === FLOW.HOME) ag.final = true;
    }
    // outside the field, or at its home cell with the own spawn point still hidden: an A* (to the spawn point outdoors)
    const gx = g.layer === 'out' ? sx : g.anchor.x;
    const gy = g.layer === 'out' ? sy : g.anchor.y;
    const stuck = frame - ag.lastMoveFrame > NAV.stuckFrames;
    const stale = ag.planMode !== MODE.HOME || ag.planVer !== wp.version || frame - ag.planFrame > NAV.replanAge || (ag.reached && ((ag.i >= ag.n && frame - ag.planFrame > NAV.doneHold) || stuck));
    if (stale && !(ag === active || ag.pending)) {
      if (stuck) ag.lastMoveFrame = frame;
      plan(ag, MODE.HOME, ax, ay, al, gx, gy, -1, frame);
    }
    return follow(ag, ax, ay, al);
  }

  function flowCode(ff, x, y) {
    const cx = Math.floor(x - grid.x0) - ff.cx0;
    const cy = Math.floor(y - grid.y0) - ff.cy0;
    if (cx < 0 || cy < 0 || cx >= ff.w || cy >= ff.h) return FLOW.NONE;
    return ff.dir[cy * ff.w + cx];
  }

  /** Follows the flow a few cells ahead; steers at the farthest one in straight reach. */
  function flowStep(ff, ax, ay, avoid) {
    let cx = Math.floor(ax - grid.x0) - ff.cx0;
    let cy = Math.floor(ay - grid.y0) - ff.cy0;
    let tx = -1;
    let ty = -1;
    for (let k = 0; k < NAV.lookAhead; k++) {
      const code = ff.dir[cy * ff.w + cx];
      if (code > 7) break;
      cx += DIRS[code][0];
      cy += DIRS[code][1];
      const px = grid.x0 + ff.cx0 + cx + 0.5;
      const py = grid.y0 + ff.cy0 + cy + 0.5;
      if (k === 0 || grid.lineClear(ax, ay, px, py, avoid)) {
        tx = px;
        ty = py;
      } else break;
    }
    if (tx < 0) return false;
    return setDir(tx - ax, ty - ay);
  }

  /** Inside a barrow space: the best portal towards home (by the group's table); through it when close. */
  function portalStep(si, ax, ay, g, depth) {
    const s = wp.spaces[si];
    let best = -1;
    let bc = Infinity;
    for (const i of s.portals) {
      if (!wp.passable(i, g.height)) continue;
      const c = Math.hypot(wp.portals[i].x - ax, wp.portals[i].y - ay) + g.table[i];
      if (c < bc) {
        bc = c;
        best = i;
      }
    }
    if (best < 0 || !Number.isFinite(bc)) return false;
    const p = wp.portals[best];
    const d = Math.hypot(p.x - ax, p.y - ay);
    if (d < NAV.portalReach && depth === 0) {
      // aim beyond the portal: the far space's own next step
      const far = p.a === si ? p.b : p.a;
      if (far >= 0) {
        if (far === g.homeSpace) return setDir(g.home.x - ax, g.home.y - ay);
        if (portalStep(far, ax, ay, g, 1)) return true;
      }
    }
    return obstacleDir(si, ax, ay, p.x, p.y);
  }

  /** Straight to (bx, by) inside space si, around its obstacles; false = the brain's line is already right. */
  function obstacleDir(si, ax, ay, bx, by) {
    const s = wp.spaces[si];
    if (detour(s, ax, ay, bx, by, OUT)) return setDir(OUT.x - ax, OUT.y - ay);
    return setDir(bx - ax, by - ay);
  }

  function setDir(dx, dy) {
    const l = Math.hypot(dx, dy);
    if (l < 1e-4) return false;
    DIR.x = dx / l;
    DIR.y = dy / l;
    return true;
  }

  function dropPath(ag) {
    ag.n = 0;
    ag.i = 0;
    ag.planMode = MODE.NONE;
    ag.needGrid = false;
  }

  /**
   * Plans a path for the agent: a graph route at once; a grid search through the budget (one new search per frame, at
   * most NAV.sliceExpand cells per frame) — until it is done the agent keeps its old path, or the brain's line.
   */
  function plan(ag, mode, ax, ay, al, tx, ty, tl, frame) {
    if (ag.planMode !== mode) {
      ag.n = 0; // a path of the other mode is no use while the new one waits for its search
      ag.i = 0;
    }
    ag.planMode = mode;
    ag.planFrame = frame;
    ag.planVer = wp.version;
    ag.goalX = tx;
    ag.goalY = ty;
    if (al >= 0) {
      // inside a barrow: graph route (to the target's space in the same barrow, else out by a mouth)
      stats.graphRoutes++;
      let n = 0;
      const inBarrow = tl >= 0 && wp.barrowOfSpace(tl) === wp.barrowOfSpace(al);
      GOAL.outside = !inBarrow;
      GOAL.space = inBarrow ? tl : -1;
      GOAL.x = tx;
      GOAL.y = ty;
      n = wp.route(al, ax, ay, GOAL, ag, tmp);
      ag.path.set(tmp.subarray(0, n * 2));
      ag.n = n;
      ag.i = 0;
      ag.reached = n > 0;
      ag.needGrid = false;
      return;
    }
    // outdoors: a grid search (queued; pump() runs it within the budget, maybe right now)
    ag.needGrid = true;
    ag.gx = tx;
    ag.gy = ty;
    ag.gl = tl;
    if (!ag.pending && ag !== active) {
      ag.pending = true;
      queue.push(ag);
      if (queue.length > stats.maxQueue) stats.maxQueue = queue.length;
    }
    pump();
  }

  /** Starts the grid search of a plan: A* inside the group's leash circle; into a barrow by its mouth when allowed. */
  function startGrid(ag) {
    const a = ag.enemy.fighter.actor;
    const ax = a.x;
    const ay = -a.z;
    const g = ag.group;
    let gx = ag.gx;
    let gy = ag.gy;
    ag.inside = null;
    if (ag.gl >= 0) {
      // the target is in a barrow: the mouth of that barrow nearest to the agent
      const m = mainMouth(wp.barrowOfSpace(ag.gl), ax, ay);
      if (m && m.mouth.outside) {
        gx = m.mouth.outside[0];
        gy = m.mouth.outside[1];
        if (g.barrows) ag.inside = m.mouth.inside;
      }
    }
    // the circle: the leash circle around the group's anchor, grown to hold the agent
    const cx = g.anchor.x;
    const cy = g.anchor.y;
    const r = Math.min(NAV.maxR, Math.max(g.leash + NAV.leashMargin, Math.hypot(ax - cx, ay - cy) + 3));
    frameSearches++;
    stats.searches++;
    ag.searches++;
    if (frameSearches > stats.maxSearchesFrame) stats.maxSearchesFrame = frameSearches;
    activeMs = 0;
    ag.sliced = false;
    BOUND.cx = cx;
    BOUND.cy = cy;
    BOUND.r = r;
    BOUND.avoid = g.avoid;
    if (search.begin(ax, ay, gx, gy, BOUND)) active = ag;
    else {
      ag.needGrid = false;
      ag.n = 0;
      ag.reached = false;
    }
  }

  /** The finished search's path into the agent (string-pulled from where the agent stands now). */
  function finishGrid(ag) {
    if (activeMs > stats.maxSearchMs) stats.maxSearchMs = activeMs;
    if (search.last.expanded > stats.expandedMax) stats.expandedMax = search.last.expanded;
    if (ag.sliced) stats.slicedSearches++;
    if (!search.last.reached) stats.unreached++;
    if (!ag.needGrid || !agents.has(ag.enemy)) return; // dropped meanwhile (straight reach, death, despawn)
    const a = ag.enemy.fighter.actor;
    const t0 = now();
    const n = search.result(tmp, a.x, -a.z);
    activeMs += now() - t0;
    let k = n;
    ag.path.set(tmp.subarray(0, n * 2));
    if (ag.inside && search.last.reached && k < NAV.pathCap) {
      ag.path[2 * k] = ag.inside[0];
      ag.path[2 * k + 1] = ag.inside[1];
      k++;
    }
    ag.n = k;
    ag.i = 0;
    ag.reached = search.last.reached;
    ag.needGrid = false;
    ag.planVer = wp.version;
  }

  /** Steers along the agent's path (skipping reached waypoints); false when there is none. */
  function follow(ag, ax, ay, al) {
    if (ag.n === 0) return false;
    const P = ag.path;
    while (ag.i < ag.n) {
      const dx = P[2 * ag.i] - ax;
      const dy = P[2 * ag.i + 1] - ay;
      const r = al >= 0 ? NAV.portalReach : NAV.waypointReach;
      if (dx * dx + dy * dy > r * r) break;
      ag.i++;
    }
    if (ag.i >= ag.n) return false;
    // outdoors: skip ahead when the next waypoint is already in straight reach (one check per frame)
    if (al < 0 && ag.i + 1 < ag.n && grid.lineClear(ax, ay, P[2 * ag.i + 2], P[2 * ag.i + 3], ag.group.avoid)) ag.i++;
    const bx = P[2 * ag.i];
    const by = P[2 * ag.i + 1];
    if (al >= 0) return obstacleDir(al, ax, ay, bx, by);
    return setDir(bx - ax, by - ay);
  }

  // ---------------------------------------------------------------------------------------------- API

  const nav = {
    meta,
    grid,
    waypoints: wp,
    groups,
    agents,
    stats,
    NAV,
    CELL,
    steer,
    register,
    agentOf,
    /** env.nav = this nav; registers the world's enemies now and every later spawn (spawnEnemy is wrapped). */
    attach(world) {
      world.env.nav = nav;
      for (const e of world.enemies) if (!agents.has(e)) register(e);
      if (!world._navWrapped) {
        const spawn0 = world.spawnEnemy.bind(world);
        const despawn0 = world.despawn.bind(world);
        world.spawnEnemy = async (type, opts) => {
          const e = await spawn0(type, opts);
          if (world.env.nav === nav) register(e);
          return e;
        };
        world.despawn = (e) => {
          agents.delete(e);
          despawn0(e);
        };
        world._navWrapped = true;
      }
      return nav;
    },
    detach(world) {
      if (world.env.nav === nav) world.env.nav = null;
    },
    /** A door of the barrow kit: 0 closed … 1 open (passable from 0.75). */
    setDoor(id, t) {
      return wp.setDoor(id, t);
    },
    /** Follows the W-16 doors (chamber.js `barrows.doors`): every door.set(t) also toggles the graph's edge. */
    bindDoors(doors) {
      for (const [id, door] of doors) {
        if (door._navBound) continue;
        const set0 = door.set.bind(door);
        door.set = (t) => {
          const r = set0(t);
          wp.setDoor(id, door.t);
          return r;
        };
        door._navBound = true;
        wp.setDoor(id, door.t);
      }
    },
    /** Map-space helpers (QA, debug). */
    locate: (x, y, h) => wp.locate(x, y, h),
    lineClear: (ax, ay, bx, by, avoid = 0) => grid.lineClear(ax, ay, bx, by, avoid),
    flowCode,
    percentiles,
    /** Load-time warm-up (the first searches would otherwise pay the JIT inside a frame); setupMs keeps its time. */
    warm,
    resetStats() {
      const setup = stats.setupMs;
      for (const k of Object.keys(stats)) stats[k] = 0;
      stats.setupMs = setup;
      framesTimed = 0;
      curFrame = -1;
      frameMs = 0;
    },
    /** Closes the frame's accounting (QA: call after the last step before reading stats). */
    flush() {
      if (curFrame >= 0 && frameMs > 0) commitFrame();
      frameMs = 0;
      curFrame = -1;
    },
  };

  /** Runs every search kind a few times around the groups' homes (not counted in the frame stats). */
  function warm(rounds = 40) {
    const t0 = now();
    const out = new Float32Array(NAV.pathCap * 2);
    let k = 0;
    for (let r = 0; r < rounds; r++) {
      for (const g of groups.values()) {
        const a = (k++ * 2.399) % (Math.PI * 2);
        const d = 4 + (k % 7) * 3;
        const x = g.anchor.x + Math.cos(a) * d;
        const y = g.anchor.y + Math.sin(a) * d;
        grid.lineClear(x, y, g.anchor.x, g.anchor.y, g.avoid);
        search.find(x, y, g.anchor.x, g.anchor.y, { cx: g.anchor.x, cy: g.anchor.y, r: g.leash, avoid: g.avoid }, out);
        if (g.homeSpace >= 0) {
          wp.homeTable(g.homeSpace, g.home.x, g.home.y, g.height);
          wp.route(g.homeSpace, g.home.x, g.home.y, { outside: true, x, y }, { height: g.height }, out);
        }
      }
    }
    stats.setupMs += now() - t0;
  }
  if (data.warm !== false) warm();
  return nav;
}
