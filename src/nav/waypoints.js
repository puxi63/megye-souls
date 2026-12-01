// The barrow waypoint graph (W-18, TERV 8.1 "halomban útpont-gráf", D-29): the interiors of src/world/barrowkit.js are
// axis-aligned spaces (and the oval great hall); the graph's nodes are the PORTALS — the middle of every shared edge
// between two touching spaces, the mouths to the outside (the barrow's `openings`) — and its edges run between the
// portals of one space (a space is convex, so a straight walk between two of its portals stays inside it; the few
// obstacles — the hall's pillars, the antechamber's standing stone — are walked around by a local detour).
// Doors (rv2-slab, rv3-wedge, t1-slab, rv4-crack, rv4-plug) gate the portals they stand in: toggleable edges.
// No three.js here: built offline by tools/navbake (into nav.json) and evaluated in the browser.
//
//   const graph = buildWaypointGraph(BARROWS, { outsideFree(x, y) })   // the bake (outsideFree: outdoor grid walkable)
//   const W = createWaypoints(graph)                                   // runtime
//   W.locate(x, y, h)              → space index or -1 (outdoors)      map metres, h = the feet's height
//   W.setDoor(id, open)            → toggles the portals of a door (bumps W.version)
//   W.route(si, ax, ay, goal, o, out) → points (x, y pairs) from (ax, ay) in space si to goal { space, x, y } or
//                                     { outside: true, x, y } (the best mouth); o = { height } (headroom filter)
//   W.homeTable(space, x, y, height) → Float32Array per portal: the walking distance to home (the barrow "flow field")
import { floorAt } from '../world/barrowkit.js';

const EPS = 0.02;
/** A door gates a portal within this distance of its box (m). */
const DOOR_REACH = 0.35;
/** Clearance added to an obstacle's radius (the agent's radius + a margin, m). */
export const OBSTACLE_PAD = 0.5;

// ------------------------------------------------------------------------------------------------ build (bake)

/**
 * Builds the graph data (plain JSON) of every barrow.
 * @param {object[]} barrows      barrowkit BARROWS
 * @param {{ outsideFree?: (x: number, y: number) => boolean }} env
 */
export function buildWaypointGraph(barrows, env = {}) {
  const spaces = [];
  const portals = [];
  const doors = [];
  const barrowList = [];
  for (const b of barrows) {
    const first = spaces.length;
    for (const s of b.spaces) {
      const sp = {
        id: s.id,
        barrow: b.id,
        kind: s.kind,
        x0: s.x0,
        x1: s.x1,
        y0: s.y0,
        y1: s.y1,
        floor: s.floor,
        h: s.h,
        tags: s.tags || [],
        hall: s.hall ? { c: s.hall.c, a: s.hall.a, b: s.hall.b } : null,
        obstacles: [],
        portals: [],
      };
      spaces.push(sp);
    }
    const mine = spaces.slice(first);
    // obstacles: the pillars and the standing stones
    for (const p of b.pillars || []) {
      const sp = mine.find((s) => inSpace(s, p.at[0], p.at[1], 0));
      if (sp) sp.obstacles.push([p.at[0], p.at[1], p.r]);
    }
    for (const p of b.props || []) {
      if (p.kind !== 'standing') continue;
      const sp = mine.find((s) => inSpace(s, p.at[0], p.at[1], 0));
      if (sp) sp.obstacles.push([p.at[0], p.at[1], p.r]);
    }
    // portals between touching spaces
    for (let i = 0; i < mine.length; i++) {
      for (let j = i + 1; j < mine.length; j++) {
        const p = sharedEdge(mine[i], mine[j]);
        if (p) portals.push({ id: `${mine[i].id}|${mine[j].id}`, barrow: b.id, a: first + i, b: first + j, x: p.x, y: p.y, w: p.w, door: null, mouth: null });
      }
    }
    // mouths to the outside (openings with a mouth point; the collapsed roof of Z04 is a pit, not a door)
    for (const o of b.openings || []) {
      if (!o.mouth) continue;
      const [mx, my] = o.mouth;
      const k = mine.findIndex((s) => !s.hall && mx >= s.x0 - EPS && mx <= s.x1 + EPS && my >= s.y0 - EPS && my <= s.y1 + EPS);
      if (k < 0) continue;
      const a = (o.dir * Math.PI) / 180;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      // the outside point: the first free outdoor cell straight out of the mouth
      let out = null;
      for (let d = 0.6; d <= 8; d += 0.4) {
        const x = mx - ux * d;
        const y = my - uy * d;
        if (!env.outsideFree || env.outsideFree(x, y)) {
          out = [round3(x), round3(y)];
          break;
        }
      }
      portals.push({
        id: `${mine[k].id}|out`,
        barrow: b.id,
        a: first + k,
        b: -1,
        x: mx,
        y: my,
        w: o.width,
        door: null,
        mouth: { id: o.id, dir: o.dir, inside: [round3(mx + ux * 0.6), round3(my + uy * 0.6)], outside: out },
      });
    }
    // doors gate the portals in (or right next to) their box
    for (const d of b.doors || []) {
      const [x0, x1, y0, y1] = d.box;
      const gated = [];
      for (const p of portals) {
        if (p.barrow !== b.id) continue;
        if (p.x >= x0 - DOOR_REACH && p.x <= x1 + DOOR_REACH && p.y >= y0 - DOOR_REACH && p.y <= y1 + DOOR_REACH) {
          p.door = d.id;
          gated.push(p.id);
        }
      }
      doors.push({ id: d.id, barrow: b.id, portals: gated });
    }
    barrowList.push({ id: b.id, spaces: [first, spaces.length], bbox: bboxOf(mine) });
  }
  portals.forEach((p, i) => {
    spaces[p.a].portals.push(i);
    if (p.b >= 0) spaces[p.b].portals.push(i);
  });
  return { version: 1, spaces, portals, doors, barrows: barrowList };
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function bboxOf(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of list) {
    x0 = Math.min(x0, s.x0);
    y0 = Math.min(y0, s.y0);
    x1 = Math.max(x1, s.x1);
    y1 = Math.max(y1, s.y1);
  }
  return [x0, x1, y0, y1];
}

/** The portal of two spaces: the middle of their shared edge (rectangles) or of the hall wall crossing (hall). */
function sharedEdge(A, B) {
  if (A.hall || B.hall) {
    const H = A.hall ? A : B;
    const R = A.hall ? B : A;
    if (R.hall) return null;
    // the rectangle must reach the oval
    const cx = (R.x0 + R.x1) / 2;
    const cy = (R.y0 + R.y1) / 2;
    const { c, a, b } = H.hall;
    const nx = Math.max(R.x0, Math.min(c[0], R.x1));
    const ny = Math.max(R.y0, Math.min(c[1], R.y1));
    const u = (nx - c[0]) / a;
    const v = (ny - c[1]) / b;
    if (u * u + v * v > 1 + 1e-6) return null;
    // the oval's wall on the line from the hall centre to the rectangle's centre
    const dx = cx - c[0];
    const dy = cy - c[1];
    const k = 1 / Math.sqrt((dx / a) ** 2 + (dy / b) ** 2);
    return { x: round3(c[0] + dx * k), y: round3(c[1] + dy * k), w: round3(Math.min(R.x1 - R.x0, R.y1 - R.y0)) };
  }
  // vertical shared edge (x = const)
  for (const [ea, eb] of [[A.x1, B.x0], [B.x1, A.x0]]) {
    if (Math.abs(ea - eb) < EPS) {
      const lo = Math.max(A.y0, B.y0);
      const hi = Math.min(A.y1, B.y1);
      if (hi - lo >= 0.5) return { x: ea, y: round3((lo + hi) / 2), w: round3(hi - lo) };
    }
  }
  for (const [ea, eb] of [[A.y1, B.y0], [B.y1, A.y0]]) {
    if (Math.abs(ea - eb) < EPS) {
      const lo = Math.max(A.x0, B.x0);
      const hi = Math.min(A.x1, B.x1);
      if (hi - lo >= 0.5) return { x: round3((lo + hi) / 2), y: ea, w: round3(hi - lo) };
    }
  }
  return null;
}

/** Is (x, y) in the space's plan (tolerance m)? */
export function inSpace(s, x, y, tol = EPS) {
  if (s.hall) {
    const { c, a, b } = s.hall;
    const u = (x - c[0]) / (a + tol);
    const v = (y - c[1]) / (b + tol);
    return u * u + v * v <= 1;
  }
  return x >= s.x0 - tol && x <= s.x1 + tol && y >= s.y0 - tol && y <= s.y1 + tol;
}

// ------------------------------------------------------------------------------------------------ runtime

/** Runtime view of the baked graph (nav.json `graph`). */
export function createWaypoints(graph) {
  const { spaces, portals } = graph;
  const P = portals.length;
  const open = new Uint8Array(P).fill(1);
  const doorById = new Map();
  for (const d of graph.doors) doorById.set(d.id, d);
  // doors start closed (the barrow kit's state at load)
  for (const p of portals) if (p.door) open[portals.indexOf(p)] = 0;
  const barrowOf = new Map(graph.barrows.map((b) => [b.id, b]));
  const mouthCache = new Map();
  // scratch for the searches (portal Dijkstra; the graph is tiny — ≤ 20 portals per barrow)
  const dist = new Float64Array(P);
  const prev = new Int32Array(P);
  const done = new Uint8Array(P);
  const viaSpace = new Int32Array(P);
  const stack = new Int32Array(P + 2);

  const W = {
    graph,
    spaces,
    portals,
    open,
    version: 0,
    /** Space index under a map point at feet height h (-1 = outdoors). */
    locate(x, y, h) {
      let best = -1;
      let bd = Infinity;
      for (let i = 0; i < graph.barrows.length; i++) {
        const b = graph.barrows[i];
        const bb = b.bbox;
        if (x < bb[0] - 0.5 || x > bb[1] + 0.5 || y < bb[2] - 0.5 || y > bb[3] + 0.5) continue;
        for (let k = b.spaces[0]; k < b.spaces[1]; k++) {
          const s = spaces[k];
          if (!inSpace(s, x, y, 0.05)) continue;
          const f = floorAt(s, x, y);
          if (h < f - 0.8 || h > f + s.h) continue;
          const d = Math.abs(h - f);
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
      }
      return best;
    },
    /** Opens / closes a door's portals (open: boolean or 0..1 — passable from 0.75). */
    setDoor(id, t) {
      const d = doorById.get(id);
      if (!d) return false;
      const on = typeof t === 'number' ? t >= 0.75 : !!t;
      let changed = false;
      for (const pid of d.portals) {
        const i = portals.findIndex((p) => p.id === pid);
        if (i >= 0 && open[i] !== (on ? 1 : 0)) {
          open[i] = on ? 1 : 0;
          changed = true;
        }
      }
      if (changed) W.version++;
      return true;
    },
    doorOpen(id) {
      const d = doorById.get(id);
      if (!d || !d.portals.length) return true;
      const i = portals.findIndex((p) => p.id === d.portals[0]);
      return open[i] === 1;
    },
    /** Can a mover of this height go through portal i into its spaces? */
    passable(i, height) {
      if (!open[i]) return false;
      const p = portals[i];
      if (spaces[p.a].h < height) return false;
      if (p.b >= 0 && spaces[p.b].h < height) return false;
      return true;
    },
    /**
     * Route inside one barrow (Dijkstra over its portals). goal = { space, x, y } or { outside: true, x, y } (leave by the
     * mouth that is closest to (x, y) in a straight line beyond it). Writes points (x, y pairs; portal middles, then the
     * goal or the mouth's outside point) to out; returns the count (0: no route).
     */
    route(si, ax, ay, goal, o, out) {
      const height = o.height ?? 0;
      const s0 = spaces[si];
      const b = barrowOf.get(s0.barrow);
      const lo = portalRange(b);
      for (let i = lo[0]; i < lo[1]; i++) {
        dist[i] = Infinity;
        prev[i] = -1;
        done[i] = 0;
        viaSpace[i] = -1;
      }
      // seeds: the portals of the start space
      for (const i of s0.portals) {
        if (!W.passable(i, height)) continue;
        dist[i] = Math.hypot(portals[i].x - ax, portals[i].y - ay);
        viaSpace[i] = si;
      }
      let bestEnd = -1;
      let bestCost = Infinity;
      for (;;) {
        let u = -1;
        let ud = Infinity;
        for (let i = lo[0]; i < lo[1]; i++) if (!done[i] && dist[i] < ud) {
          ud = dist[i];
          u = i;
        }
        if (u < 0 || ud >= bestCost) break;
        done[u] = 1;
        const pu = portals[u];
        // the space on the far side of u (from the side we came from)
        const far = pu.a === viaSpace[u] ? pu.b : pu.a;
        if (goal.outside) {
          if (pu.b === -1 && pu.mouth && pu.mouth.outside) {
            const c = ud + Math.hypot(goal.x - pu.mouth.outside[0], goal.y - pu.mouth.outside[1]);
            if (c < bestCost) {
              bestCost = c;
              bestEnd = u;
            }
          }
        } else if (far === goal.space || pu.a === goal.space || pu.b === goal.space) {
          const c = ud + Math.hypot(goal.x - pu.x, goal.y - pu.y);
          if (c < bestCost) {
            bestCost = c;
            bestEnd = u;
          }
        }
        if (far < 0) continue;
        for (const v of spaces[far].portals) {
          if (v === u || done[v] || !W.passable(v, height)) continue;
          const nd = ud + Math.hypot(portals[v].x - pu.x, portals[v].y - pu.y);
          if (nd < dist[v]) {
            dist[v] = nd;
            prev[v] = u;
            viaSpace[v] = far;
          }
        }
      }
      if (bestEnd < 0) return 0;
      let k = 0;
      for (let i = bestEnd; i >= 0; i = prev[i]) stack[k++] = i;
      let n = 0;
      const cap = out.length >> 1;
      for (let j = k - 1; j >= 0 && n < cap - 2; j--) {
        const p = portals[stack[j]];
        out[2 * n] = p.x;
        out[2 * n + 1] = p.y;
        n++;
        if (p.b === -1 && p.mouth) {
          // leaving: a point just outside, then the outdoor part is planned on the grid
          out[2 * n] = p.mouth.outside[0];
          out[2 * n + 1] = p.mouth.outside[1];
          n++;
        }
      }
      if (!goal.outside && n < cap) {
        out[2 * n] = goal.x;
        out[2 * n + 1] = goal.y;
        n++;
      }
      return n;
    },
    /**
     * The barrow "flow field" of a home point: per portal, the walking distance from the portal to home (Infinity:
     * no way). A mover in space s takes the passable portal of s with the least (its distance + the table value).
     */
    homeTable(space, x, y, height, table = new Float32Array(P)) {
      table.fill(Infinity);
      const b = barrowOf.get(spaces[space].barrow);
      const lo = portalRange(b);
      for (let i = lo[0]; i < lo[1]; i++) done[i] = 0;
      for (const i of spaces[space].portals) if (W.passable(i, height)) table[i] = Math.hypot(portals[i].x - x, portals[i].y - y);
      for (;;) {
        let u = -1;
        let ud = Infinity;
        for (let i = lo[0]; i < lo[1]; i++) if (!done[i] && table[i] < ud) {
          ud = table[i];
          u = i;
        }
        if (u < 0) break;
        done[u] = 1;
        const pu = portals[u];
        for (let side = 0; side < 2; side++) {
          const sIdx = side === 0 ? pu.a : pu.b;
          if (sIdx < 0) continue;
          for (const v of spaces[sIdx].portals) {
            if (v === u || done[v] || !W.passable(v, height)) continue;
            const nd = ud + Math.hypot(portals[v].x - pu.x, portals[v].y - pu.y);
            if (nd < table[v]) table[v] = nd;
          }
        }
      }
      return table;
    },
    /** The mouths of a barrow (portal indices; cached — do not modify). */
    mouthsOf(barrowId) {
      let out = mouthCache.get(barrowId);
      if (!out) {
        out = [];
        for (let i = 0; i < P; i++) if (portals[i].barrow === barrowId && portals[i].b === -1) out.push(i);
        mouthCache.set(barrowId, out);
      }
      return out;
    },
    barrowOfSpace: (si) => spaces[si].barrow,
  };

  function portalRange(b) {
    // the portals of a barrow are contiguous (built barrow by barrow)
    if (b._pr) return b._pr;
    let lo = -1;
    let hi = -1;
    for (let i = 0; i < P; i++) {
      if (portals[i].barrow === b.id) {
        if (lo < 0) lo = i;
        hi = i + 1;
      }
    }
    b._pr = [Math.max(0, lo), Math.max(0, hi)];
    return b._pr;
  }

  return W;
}

/**
 * The local detour around a space's obstacles: steering from (ax, ay) to (bx, by), if the segment passes an obstacle
 * circle ahead, returns a point beside it (writes out.x, out.y and returns true); else false.
 */
export function detour(space, ax, ay, bx, by, out) {
  const obs = space.obstacles;
  if (!obs || !obs.length) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return false;
  let best = Infinity;
  let hit = -1;
  let side = 1;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    const cx = o[0];
    const cy = o[1];
    const r = o[2];
    const t = ((cx - ax) * dx + (cy - ay) * dy) / L2;
    if (t <= 0 || t >= 1) continue;
    const px = ax + dx * t - cx;
    const py = ay + dy * t - cy;
    const R = r + OBSTACLE_PAD;
    const d2 = px * px + py * py;
    if (d2 >= R * R) continue;
    if (t < best) {
      best = t;
      hit = i;
      // pass on the side the segment already leans to (left of the walk direction when exactly through the centre)
      const cross = dx * (cy - ay) - dy * (cx - ax);
      side = cross > 0 ? -1 : 1;
    }
  }
  if (hit < 0) return false;
  const oh = obs[hit];
  const cx = oh[0];
  const cy = oh[1];
  const r = oh[2];
  const L = Math.sqrt(L2);
  // perpendicular to the walk direction, on the chosen side (left = (-dy, dx))
  const nx = (-dy / L) * side;
  const ny = (dx / L) * side;
  const R = r + OBSTACLE_PAD + 0.2;
  out.x = cx + nx * R;
  out.y = cy + ny * R;
  return true;
}
