// Grid searches of the navigation (W-18, TERV 8.1 / JK-41): the A* bounded to a leash circle (r 30 m → ≤ 2 900 cells
// of the area's 295 k) and the Dijkstra flow field a spawn group returns home along. No allocation per search: every
// array is sized once for the largest circle (createGridSearch maxR). No three.js; runs in node (bake, QA) and the browser.
//
//   const S = createGridSearch(grid, { maxR: 48 });
//   const n = S.find(ax, ay, bx, by, { cx, cy, r, avoid }, out)   // map metres; out Float32Array (x, y pairs) → points
//   S.last → { expanded, reached, ms? }
//   const ff = flowField(grid, hx, hy, r, avoid)                   // { cx0, cy0, w, h, dir: Uint8Array, dist: Float32Array }
//   ff.dir[k]: 0-7 the DIRS step towards home, 8 the home cell, 255 unreached
import { DIRS } from './grid.js';

const SQRT2 = Math.SQRT2;
/** Flow-field codes. */
export const FLOW = Object.freeze({ HOME: 8, NONE: 255 });

/** An indexed binary min-heap over local cell indices (decrease-key, no duplicates). */
function createHeap(cap) {
  const idx = new Int32Array(cap);
  const key = new Float64Array(cap);
  const pos = new Int32Array(cap).fill(-1);
  let n = 0;
  function up(i) {
    const v = idx[i];
    const k = key[i];
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (key[p] <= k) break;
      idx[i] = idx[p];
      key[i] = key[p];
      pos[idx[i]] = i;
      i = p;
    }
    idx[i] = v;
    key[i] = k;
    pos[v] = i;
  }
  function down(i) {
    const v = idx[i];
    const k = key[i];
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && key[c + 1] < key[c]) c++;
      if (key[c] >= k) break;
      idx[i] = idx[c];
      key[i] = key[c];
      pos[idx[i]] = i;
      i = c;
    }
    idx[i] = v;
    key[i] = k;
    pos[v] = i;
  }
  return {
    get size() {
      return n;
    },
    clear() {
      for (let i = 0; i < n; i++) pos[idx[i]] = -1;
      n = 0;
    },
    /** Inserts v or lowers its key. */
    push(v, k) {
      const p = pos[v];
      if (p >= 0) {
        if (k < key[p]) {
          key[p] = k;
          up(p);
        }
        return;
      }
      idx[n] = v;
      key[n] = k;
      pos[v] = n;
      up(n++);
    },
    pop() {
      const v = idx[0];
      pos[v] = -1;
      n--;
      if (n > 0) {
        idx[0] = idx[n];
        key[0] = key[n];
        pos[idx[0]] = 0;
        down(0);
      }
      return v;
    },
  };
}

/**
 * A* on the grid inside a circle. One instance per nav. A search can run in slices: begin() sets it up, run(maxExpand)
 * expands at most that many cells and returns true when the search is over, result(out) string-pulls the path. find()
 * is the three in one go (the bake, QA). The caller keeps the budget (nav.js: one search at a time, ≤ NAV.sliceExpand
 * cells per frame).
 * @param {object} grid   grid.js
 * @param {{ maxR?: number }} o
 */
export function createGridSearch(grid, o = {}) {
  const maxR = o.maxR ?? 48;
  const S = 2 * Math.ceil(maxR) + 1;
  const N = S * S;
  const g = new Float32Array(N);
  const par = new Int32Array(N);
  const stamp = new Uint32Array(N); //  g / par / closed valid for this generation
  const pstamp = new Uint32Array(N); // pass valid for this generation
  const pass = new Uint8Array(N); //    1 free, 0 blocked (lazily, per generation)
  const closed = new Uint8Array(N);
  const cost = new Float32Array(N); //  the cell's step cost factor (with pass)
  const heap = createHeap(N);
  const raw = new Int32Array(N); //     the back-traced cell path (local indices)
  const COSTS = [1, 1, 1.6, 2.5];
  let gen = 0;
  const cells = grid.cells;
  const W = grid.w;
  const H = grid.h;
  const last = { expanded: 0, reached: false, done: true, rawLen: 0 };
  // the current search
  let ax = 0, ay = 0, bx = 0, by = 0, avoid = 0;
  let bx0 = 0, by0 = 0, side = 0, r2 = 0, ocx = 0, ocy = 0, gcx = 0, gcy = 0;
  let best = -1, bestH = Infinity, goal = -1, startL = -1;
  // neighbour offsets in local indices (set per side)
  const NOFF = new Int32Array(8);

  /** Free local cell (lx, ly) of the current search (lazily cached). */
  function freeL(lx, ly) {
    if (lx < 0 || ly < 0 || lx >= side || ly >= side) return 0;
    const l = ly * side + lx;
    if (pstamp[l] === gen) return pass[l];
    pstamp[l] = gen;
    const cx = bx0 + lx;
    const cy = by0 + ly;
    let v = 0;
    if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
      const c = cells[cy * W + cx];
      const dx = cx + 0.5 - ocx;
      const dy = cy + 0.5 - ocy;
      if ((c & 3) !== 0 && (c & avoid) === 0 && dx * dx + dy * dy <= r2) {
        v = 1;
        cost[l] = COSTS[c & 3];
      }
    }
    pass[l] = v;
    return v;
  }

  function hOf(lx, ly) {
    const dx = Math.abs(bx0 + lx - gcx);
    const dy = Math.abs(by0 + ly - gcy);
    return dx < dy ? dy + (SQRT2 - 1) * dx : dx + (SQRT2 - 1) * dy;
  }

  /** Sets up a search from (sx, sy) to (tx, ty) (map metres) in the circle bound { cx, cy, r, avoid }. false: no start. */
  function begin(sx, sy, tx, ty, bound) {
    ax = sx;
    ay = sy;
    bx = tx;
    by = ty;
    avoid = bound.avoid | 0;
    const r = Math.min(maxR, bound.r);
    const half = Math.ceil(r);
    const ccx = Math.floor(bound.cx - grid.x0);
    const ccy = Math.floor(bound.cy - grid.y0);
    bx0 = ccx - half;
    by0 = ccy - half;
    side = 2 * half + 1;
    r2 = r * r;
    ocx = bound.cx - grid.x0;
    ocy = bound.cy - grid.y0;
    gcx = Math.floor(tx - grid.x0);
    gcy = Math.floor(ty - grid.y0);
    for (let d = 0; d < 8; d++) NOFF[d] = DIRS[d][1] * side + DIRS[d][0];
    last.expanded = 0;
    last.reached = false;
    last.done = false;
    goal = -1;
    if (++gen === 0xffffffff) {
      stamp.fill(0);
      pstamp.fill(0);
      gen = 1;
    }
    heap.clear();
    const slx = Math.floor(sx - grid.x0) - bx0;
    const sly = Math.floor(sy - grid.y0) - by0;
    // the start: its own cell even if blocked (the agent stands at an edge); a start outside the box: no search
    if (slx < 0 || sly < 0 || slx >= side || sly >= side) {
      last.done = true;
      startL = -1;
      return false;
    }
    const sl = sly * side + slx;
    startL = sl;
    stamp[sl] = gen;
    g[sl] = 0;
    par[sl] = -1;
    closed[sl] = 0;
    if (!freeL(slx, sly)) cost[sl] = 1;
    best = sl;
    bestH = hOf(slx, sly);
    heap.push(sl, bestH);
    return true;
  }

  /** Expands at most maxExpand cells; true when the search is over (goal found or the circle exhausted). */
  function run(maxExpand = Infinity) {
    if (last.done) return true;
    let budget = maxExpand;
    while (heap.size > 0) {
      if (budget-- <= 0) return false;
      const l = heap.pop();
      closed[l] = 1;
      last.expanded++;
      const lx = l % side;
      const ly = (l / side) | 0;
      if (bx0 + lx === gcx && by0 + ly === gcy) {
        goal = l;
        break;
      }
      const gl = g[l];
      const hh = hOf(lx, ly);
      if (hh < bestH - 1e-6 || (hh <= bestH + 1e-6 && gl < g[best])) {
        bestH = hh;
        best = l;
      }
      const ca = cost[l];
      for (let d = 0; d < 8; d++) {
        const D = DIRS[d];
        const nx = lx + D[0];
        const ny = ly + D[1];
        if (!freeL(nx, ny)) continue;
        const diag = (d & 1) === 1;
        if (diag && (!freeL(nx, ly) || !freeL(lx, ny))) continue; // no corner cutting
        const nl = l + NOFF[d];
        if (stamp[nl] !== gen) {
          stamp[nl] = gen;
          g[nl] = Infinity;
          closed[nl] = 0;
        } else if (closed[nl]) continue;
        const ng = gl + (diag ? SQRT2 * 0.5 : 0.5) * (ca + cost[nl]);
        if (ng < g[nl]) {
          g[nl] = ng;
          par[nl] = l;
          heap.push(nl, ng + hOf(nx, ny));
        }
      }
    }
    last.done = true;
    last.reached = goal >= 0;
    return true;
  }

  /**
   * The path of a finished search: points (x, y pairs) into out; the first is the first waypoint AFTER the start, the
   * last is the goal or — when the goal is not reachable inside the circle — the closest reachable point. From (fx, fy)
   * (the agent's position now; default the start) the string-pulling starts.
   */
  function result(out, fx = ax, fy = ay) {
    if (startL < 0) return 0;
    const end = goal >= 0 ? goal : best;
    let k = 0;
    for (let l = end; l >= 0; l = par[l]) raw[k++] = l;
    last.rawLen = k;
    let n = 0;
    const cap = out.length >> 1;
    let anchorX = fx;
    let anchorY = fy;
    let i = k - 1; // index into raw of the last emitted point (the start)
    while (i > 0 && n < cap) {
      // the farthest raw point visible from the anchor (greedy: extend while clear)
      let j = i - 1;
      while (j - 1 >= 0 && grid.lineClear(anchorX, anchorY, px(raw[j - 1]), py(raw[j - 1]), avoid)) j--;
      anchorX = px(raw[j]);
      anchorY = py(raw[j]);
      out[2 * n] = anchorX;
      out[2 * n + 1] = anchorY;
      n++;
      i = j;
    }
    if (n > 0 && goal >= 0) {
      // The exact goal point instead of its cell centre — only when the leg to it is clear too: a goal on a cell corner
      // (a spawn home such as E-31 at (500, 401) on the narrow Z16 rampart crest) can see the centre but not past a
      // steep neighbour cell. Then the centre stays and the goal follows it (centre → goal stays inside the cell).
      const prx = n > 1 ? out[2 * n - 4] : fx;
      const pry = n > 1 ? out[2 * n - 3] : fy;
      if (grid.lineClear(prx, pry, bx, by, avoid)) {
        out[2 * n - 2] = bx;
        out[2 * n - 1] = by;
      } else if (n < cap) {
        out[2 * n] = bx;
        out[2 * n + 1] = by;
        n++;
      }
    }
    if (k === 1 && goal >= 0 && cap > 0) {
      out[0] = bx;
      out[1] = by;
      n = 1;
    }
    return n;
  }

  /** Map centre of a local cell of the current search. */
  function px(l) {
    return grid.x0 + bx0 + (l % side) + 0.5;
  }
  function py(l) {
    return grid.y0 + by0 + ((l / side) | 0) + 0.5;
  }

  /** One whole search: points into out (see result()). */
  function find(sx, sy, tx, ty, bound, out) {
    if (!begin(sx, sy, tx, ty, bound)) return 0;
    run(Infinity);
    return result(out);
  }

  return { begin, run, result, find, last, maxR };
}

/**
 * The Dijkstra flow field towards (hx, hy) inside a circle of radius r: every reached cell points at its next cell
 * on a cheapest path home (8-connected, no corner cutting, the cost classes of grid.js).
 */
export function flowField(grid, hx, hy, r, avoid = 0) {
  const half = Math.ceil(r);
  const hcx = Math.floor(hx - grid.x0);
  const hcy = Math.floor(hy - grid.y0);
  const cx0 = hcx - half;
  const cy0 = hcy - half;
  const side = 2 * half + 1;
  const N = side * side;
  const dir = new Uint8Array(N).fill(FLOW.NONE);
  const dist = new Float32Array(N).fill(Infinity);
  const heap = createHeap(N);
  const r2 = r * r;
  const cells = grid.cells;
  const W = grid.w;
  const free = (cx, cy) => {
    if (cx < cx0 || cy < cy0 || cx >= cx0 + side || cy >= cy0 + side || cx < 0 || cy < 0 || cx >= W || cy >= grid.h) return false;
    const dx = cx + 0.5 - (hx - grid.x0);
    const dy = cy + 0.5 - (hy - grid.y0);
    if (dx * dx + dy * dy > r2) return false;
    const c = cells[cy * W + cx];
    return (c & 3) !== 0 && (c & avoid) === 0;
  };
  const costOf = (cx, cy) => {
    const c = cells[cy * W + cx] & 3;
    return c === 2 ? 1.6 : c === 3 ? 2.5 : 1;
  };
  const hl = (hcy - cy0) * side + (hcx - cx0);
  dist[hl] = 0;
  dir[hl] = FLOW.HOME;
  heap.push(hl, 0);
  const done = new Uint8Array(N);
  while (heap.size > 0) {
    const l = heap.pop();
    if (done[l]) continue;
    done[l] = 1;
    const cx = cx0 + (l % side);
    const cy = cy0 + ((l / side) | 0);
    const ca = costOf(cx, cy);
    for (let d = 0; d < 8; d++) {
      const D = DIRS[d];
      const nx = cx + D[0];
      const ny = cy + D[1];
      if (!free(nx, ny)) continue;
      const diag = (d & 1) === 1;
      if (diag && (!free(cx + D[0], cy) || !free(cx, cy + D[1]))) continue;
      const nl = (ny - cy0) * side + (nx - cx0);
      if (done[nl]) continue;
      const nd = dist[l] + (diag ? SQRT2 : 1) * 0.5 * (ca + costOf(nx, ny));
      if (nd < dist[nl]) {
        dist[nl] = nd;
        dir[nl] = (d + 4) & 7; // the neighbour steps back towards l
        heap.push(nl, nd);
      }
    }
  }
  return { cx0, cy0, w: side, h: side, hx, hy, r, dir, dist };
}

/** The flow code of a map point (FLOW.NONE outside the field). */
export function flowAt(ff, grid, x, y) {
  const cx = Math.floor(x - grid.x0) - ff.cx0;
  const cy = Math.floor(y - grid.y0) - ff.cy0;
  if (cx < 0 || cy < 0 || cx >= ff.w || cy >= ff.h) return FLOW.NONE;
  return ff.dir[cy * ff.w + cx];
}
