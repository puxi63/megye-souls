// The terrain tile grid (W-11, TERV 7.3/7.4, D-07) and the tile streamer (W-37, createTileStreamer at the end): per-frame LOD choice by distance rings, visibility, neighbour LOD
// steps for crack-free edges and front-to-back ordering. No three.js (node-testable); src/world/terrain.js draws it.
//
// LOD k uses a (2^k) m grid: LOD0 1 m, LOD1 2 m, LOD2 4 m, LOD3 8 m. A tile's LOD comes from the 3D distance between
// the camera and its bounding box: < rings[0] → LOD0, < rings[1] → LOD1, < rings[2] → LOD2, else LOD3 (TERV: 64 /
// 128 / 256 m), with hysteresis so a tile does not flip on a ring. Tiles marked `forceLod0` (the barrow mouths: their
// holes exist only in the LOD0 mesh) stay at LOD0. Tiles beyond `maxDistance` are not drawn (W-12: the third ring
// is not drawn in fog, TERV 7.4 / GM 2.4).
//
//   const grid = createTileGrid({ rings: [64, 128, 256], hysteresis: 4 });
//   grid.add({ tx, tz, min, max, forceLod0, ...anything });         // x0 = tx*64, z0 = tz*64
//   const res = grid.update(cx, cy, cz, (tile) => frustum test);   // { byLod: [[tiles] x4], changed, visible }
//   tile.lod, tile.dist, tile.nb = [W, E, N, S] grid steps of the neighbours (W = -X, E = +X, N = -Z, S = +Z)

export const LOD_STEPS = [1, 2, 4, 8];
export const LOD_COUNT = 4;

export function createTileGrid({ tileSize = 64, rings = [64, 128, 256], hysteresis = 4, maxDistance = Infinity } = {}) {
  const tiles = [];
  const byKey = new Map();
  const key = (tx, tz) => `${tx},${tz}`;
  const byLod = [[], [], [], []];
  let lastSig = '';
  const grid = {
    tiles,
    rings: rings.slice(),
    hysteresis,
    maxDistance,
    tileSize,
    add(t) {
      t.x0 = t.tx * tileSize;
      t.z0 = t.tz * tileSize;
      t.lod = -1;
      t.dist = 0;
      t.visible = false;
      t.nb = [1, 1, 1, 1];
      tiles.push(t);
      byKey.set(key(t.tx, t.tz), t);
      return t;
    },
    get(tx, tz) {
      return byKey.get(key(tx, tz)) || null;
    },
    /** Distance from a point to a tile's box (0 inside). */
    distance(t, cx, cy, cz) {
      const dx = Math.max(t.x0 - cx, 0, cx - (t.x0 + tileSize));
      const dz = Math.max(t.z0 - cz, 0, cz - (t.z0 + tileSize));
      const dy = Math.max(t.min - cy, 0, cy - t.max);
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    },
    /** The LOD for a distance, starting from the tile's current LOD (hysteresis). */
    lodFor(d, cur = -1) {
      const R = grid.rings;
      if (cur < 0) {
        let l = 0;
        while (l < LOD_COUNT - 1 && d >= R[l]) l++;
        return l;
      }
      let l = cur;
      while (l < LOD_COUNT - 1 && d > R[l] + grid.hysteresis) l++;
      while (l > 0 && d < R[l - 1] - grid.hysteresis) l--;
      return l;
    },
    /**
     * Assigns LODs to every tile (visible or not: a hidden neighbour still decides the shared edge), then collects
     * the visible ones per LOD, nearest first. `visible(tile)` is the caller's frustum test.
     */
    update(cx, cy, cz, visible = () => true) {
      for (const t of tiles) {
        t.dist = grid.distance(t, cx, cy, cz);
        t.lod = t.forceLod0 ? 0 : grid.lodFor(t.dist, t.lod);
      }
      for (const L of byLod) L.length = 0;
      let nVisible = 0;
      for (const t of tiles) {
        const nb = t.nb;
        const own = LOD_STEPS[t.lod];
        const w = byKey.get(key(t.tx - 1, t.tz));
        const e = byKey.get(key(t.tx + 1, t.tz));
        const n = byKey.get(key(t.tx, t.tz - 1));
        const s = byKey.get(key(t.tx, t.tz + 1));
        nb[0] = w ? LOD_STEPS[w.lod] : own;
        nb[1] = e ? LOD_STEPS[e.lod] : own;
        nb[2] = n ? LOD_STEPS[n.lod] : own;
        nb[3] = s ? LOD_STEPS[s.lod] : own;
        t.visible = t.dist <= grid.maxDistance && visible(t);
        if (t.visible) {
          byLod[t.lod].push(t);
          nVisible++;
        }
      }
      for (const L of byLod) L.sort((a, b) => a.dist - b.dist);
      // a cheap signature of what is drawn (set, order, LODs, neighbour steps): instance data is rewritten on change
      let sig = '';
      for (let l = 0; l < LOD_COUNT; l++) {
        sig += `|${l}:`;
        for (const t of byLod[l]) sig += `${t.tx},${t.tz},${t.nb[0]}${t.nb[1]}${t.nb[2]}${t.nb[3]};`;
      }
      const changed = sig !== lastSig;
      lastSig = sig;
      return { byLod, changed, visible: nVisible };
    },
    /** Forget the last signature (the next update reports a change). */
    invalidate() {
      lastSig = '';
    },
  };
  return grid;
}

/**
 * The height a vertex of a tile edge gets, mirrored from the terrain vertex shader (QA proves the stitching with it):
 * on an edge whose neighbour uses a coarser grid, the vertex lies on the neighbour's straight segment.
 * h(i, j) = sample of the tile at column i, row j (0..64). Returns the height of the grid vertex (i, j).
 */
export function stitchedHeight(h, i, j, ownStep, nb) {
  let coarse = ownStep;
  let along = -1;
  let vertical = false;
  if (i === 0) {
    coarse = Math.max(coarse, nb[0]);
    along = j;
    vertical = true;
  } else if (i === 64) {
    coarse = Math.max(coarse, nb[1]);
    along = j;
    vertical = true;
  } else if (j === 0) {
    coarse = Math.max(coarse, nb[2]);
    along = i;
  } else if (j === 64) {
    coarse = Math.max(coarse, nb[3]);
    along = i;
  }
  if (along < 0 || coarse <= ownStep) return h(i, j);
  const a0 = Math.floor(along / coarse) * coarse;
  const a1 = Math.min(a0 + coarse, 64);
  const f = (along - a0) / coarse;
  const h0 = vertical ? h(i, a0) : h(a0, j);
  const h1 = vertical ? h(i, a1) : h(a1, j);
  return h0 + (h1 - h0) * f;
}

/**
 * The grid of one LOD: (64/step + 1)² vertices at (x, 0, z) in tile metres, plus a skirt vertex (y = 1) under every
 * edge vertex; triangles counter-clockwise from above, skirts facing outwards. `holes` (LOD0 only): Uint8Array(64²)
 * cells left out.
 */
export function gridGeometryData(step, holes = null) {
  const n = 64 / step + 1;
  const pos = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(i * step, 0, j * step);
  const V = (i, j) => j * n + i;
  const idx = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      if (holes && holes[j * 64 + i]) continue;
      idx.push(V(i, j), V(i, j + 1), V(i + 1, j), V(i + 1, j), V(i, j + 1), V(i + 1, j + 1));
    }
  }
  // skirts: W (i = 0), E (i = n-1), N (j = 0), S (j = n-1); `flip` reverses the winding so each faces outwards
  const edges = [
    [(k) => V(0, k), false],
    [(k) => V(n - 1, k), true],
    [(k) => V(k, 0), true],
    [(k) => V(k, n - 1), false],
  ];
  for (const [top, flip] of edges) {
    const base = pos.length / 3;
    for (let k = 0; k < n; k++) {
      const v = top(k);
      pos.push(pos[v * 3], 1, pos[v * 3 + 2]);
    }
    for (let k = 0; k < n - 1; k++) {
      const t0 = top(k);
      const t1 = top(k + 1);
      const s0 = base + k;
      const s1 = base + k + 1;
      if (!flip) idx.push(t0, s0, t1, t1, s0, s1);
      else idx.push(t0, t1, s0, t1, s1, s0);
    }
  }
  return { positions: new Float32Array(pos), index: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

// ------------------------------------------------------------------------------------------------ streaming (W-37)
//
// The tile STREAMER of the campaign world (TERV-2 14.1 W-37: 21 × 14 tiles of 64 m; streaming hitch p99 ≤ 20 ms).
// Pure scheduling, no three.js (node-testable): which tiles are wanted (the focus within `loadRadius` m of the tile's
// box, or a look-ahead point `ahead` m along the motion), the order (nearest first), the async loads (at most
// `maxLoads` in flight), the BUILD of a loaded tile as a generator stepped inside a per-frame time budget
// (`budgetMs`; the generator yields between its slices: heights, mesh, the props merge …), at most `maxUploads`
// finished tiles handed over per frame (`attach` — the GPU upload happens at its first draw), and the unload of tiles
// beyond `unloadRadius` (hysteresis: unloadRadius > loadRadius). A tile that leaves the wanted set while loading or
// building is dropped when its step returns (nothing half-built is attached).
//
//   const st = createTileStreamer({ cols: 21, rows: 14, tileSize: 64, origin: [x0, z0], loadRadius: 128,
//     unloadRadius: 200, budgetMs: 4, load: (t) => Promise<data>, build: function* (t, data) { …yield…; return res },
//     attach: (t, res) => {}, unload: (t, res) => {} });
//   st.update(x, z)               // every frame (the focus: the hero / the 3/4 camera's focus); returns st.frame
//   st.frame → { ms, buildMs, steps, attached, unloaded, started }      this frame's streaming work
//   st.stats → { resident, loading, building, queued, loads, attaches, unloads, dropped, maxFrameMs, maxStepMs }
//   st.tile(tx, tz) / st.tileAt(x, z) → { tx, tz, x0, z0, state: 'none'|'loading'|'loaded'|'building'|'resident', res }
//   await st.flushAll(x, z)       // the area start behind the loading screen: everything wanted, without a budget
//   st.clear()                    // unload everything (leaving the area)
//
// W-68: a build generator that cannot go on (the caller's GPU layer pool is full) yields STREAM_WAIT. The streamer then
// stops stepping that tile for this frame (an unbounded flushAll budget used to spin on it forever: the W-52a freeze)
// and EVICTS the farthest resident tile that is no longer wanted (beyond loadRadius, kept only by the unload
// hysteresis), so the waiting build gets a slot on a later step. If every resident tile is still wanted (the pool is
// smaller than the wanted set), nothing is evicted, the tile waits, and flushAll gives up after its round limit.
export const STREAM_WAIT = Symbol('tiles.streamWait');

export const STREAM_DEFAULTS = Object.freeze({ tileSize: 64, loadRadius: 128, unloadRadius: 200, ahead: 48, budgetMs: 4, maxLoads: 2, maxUploads: 1 });

export function createTileStreamer(o = {}) {
  const O = { ...STREAM_DEFAULTS, ...o };
  if (!(O.unloadRadius > O.loadRadius)) throw new Error('tiles: unloadRadius must exceed loadRadius (hysteresis)');
  const now = O.now || (() => (globalThis.performance ? performance.now() : Date.now()));
  const [ox, oz] = O.origin || [0, 0];
  const S = O.tileSize;
  const tiles = [];
  for (let tz = 0; tz < O.rows; tz++) {
    for (let tx = 0; tx < O.cols; tx++) tiles.push({ tx, tz, x0: ox + tx * S, z0: oz + tz * S, state: 'none', data: null, gen: null, res: null, dist: 0, epoch: 0 });
  }
  const at = (tx, tz) => (tx >= 0 && tz >= 0 && tx < O.cols && tz < O.rows ? tiles[tz * O.cols + tx] : null);
  const stats = { resident: 0, loading: 0, building: 0, queued: 0, loads: 0, attaches: 0, unloads: 0, dropped: 0, maxFrameMs: 0, maxStepMs: 0, frames: 0, waits: 0, evictions: 0 };
  const frame = { ms: 0, buildMs: 0, steps: 0, attached: 0, unloaded: 0, started: 0 };
  const ready = []; // built tiles waiting for their hand-over slot
  const work = []; // (reused) the loaded / building tiles of this frame
  let last = null;
  let vx = 0;
  let vz = 0;

  const boxDist = (t, x, z) => {
    const dx = Math.max(t.x0 - x, 0, x - (t.x0 + S));
    const dz = Math.max(t.z0 - z, 0, z - (t.z0 + S));
    return Math.hypot(dx, dz);
  };
  const byDist = (a, b) => a.dist - b.dist;

  function drop(t) {
    t.epoch++;
    if (t.state === 'resident') {
      O.unload?.(t, t.res);
      stats.unloads++;
      frame.unloaded++;
    } else if (t.state !== 'none') {
      O.discard?.(t, t.res);
      stats.dropped++;
    }
    const i = ready.indexOf(t);
    if (i >= 0) ready.splice(i, 1);
    t.state = 'none';
    t.data = null;
    t.gen = null;
    t.res = null;
  }

  function startLoad(t) {
    t.state = 'loading';
    const ep = ++t.epoch;
    stats.loads++;
    frame.started++;
    Promise.resolve()
      .then(() => O.load(t))
      .then((data) => {
        if (t.epoch !== ep || t.state !== 'loading') return;
        t.data = data;
        t.state = 'loaded';
      }, (e) => {
        if (t.epoch !== ep) return;
        console.warn(`tiles: load ${t.tx},${t.tz} failed`, e);
        t.state = 'none';
      });
  }

  /** One frame of streaming work around the focus (x, z). */
  function update(x, z) {
    const t0 = now();
    frame.buildMs = 0;
    frame.steps = 0;
    frame.attached = 0;
    frame.unloaded = 0;
    frame.started = 0;
    if (last) {
      vx = x - last[0];
      vz = z - last[1];
    }
    last = [x, z];
    const sp = Math.hypot(vx, vz);
    const ax = sp > 1e-4 ? x + (vx / sp) * O.ahead : x;
    const az = sp > 1e-4 ? z + (vz / sp) * O.ahead : z;
    // the wanted set: the focus within loadRadius of the tile, or the look-ahead point (a little less eager)
    let loading = 0;
    let queued = 0;
    for (const t of tiles) {
      t.dist = Math.min(boxDist(t, x, z), boxDist(t, ax, az) + O.ahead * 0.25);
      if (t.state !== 'none' && t.dist > O.unloadRadius) drop(t);
      if (t.state === 'loading') loading++;
      if (t.state === 'none' && t.dist <= O.loadRadius) queued++;
    }
    stats.queued = queued;
    // the loads, nearest first
    while (loading < O.maxLoads && queued > 0) {
      let best = null;
      for (const t of tiles) if (t.state === 'none' && t.dist <= O.loadRadius && (!best || t.dist < best.dist)) best = t;
      if (!best) break;
      startLoad(best);
      loading++;
      queued--;
    }
    // the builds, nearest first, inside the budget (at least one step per frame so nothing starves)
    work.length = 0;
    for (const t of tiles) if (t.state === 'loaded' || t.state === 'building') work.push(t);
    work.sort(byDist);
    let blocked = false;
    for (const t of work) {
      if (frame.steps > 0 && now() - t0 >= O.budgetMs) break;
      if (ready.length >= Math.max(2, O.maxUploads * 2)) break;
      if (t.state === 'loaded') {
        const g = O.build(t, t.data);
        t.state = 'building';
        if (g && typeof g.next === 'function') t.gen = g;
        else {
          t.res = g;
          ready.push(t);
          continue;
        }
      }
      while (t.gen) {
        const s0 = now();
        const r = t.gen.next();
        const sm = now() - s0;
        frame.steps++;
        frame.buildMs += sm;
        if (sm > stats.maxStepMs) stats.maxStepMs = sm;
        if (r.done) {
          t.res = r.value;
          t.gen = null;
          ready.push(t);
          break;
        }
        if (r.value === STREAM_WAIT) {
          // W-68: blocked on a free slot — never spin on it (with flushAll's unbounded budget this was a hang)
          blocked = true;
          stats.waits++;
          break;
        }
        if (now() - t0 >= O.budgetMs) break;
      }
    }
    // W-68: a blocked build frees the farthest resident tile that is no longer wanted (one per frame)
    if (blocked) {
      let far = null;
      for (const t of tiles) if (t.state === 'resident' && t.dist > O.loadRadius && (!far || t.dist > far.dist)) far = t;
      if (far) {
        drop(far);
        stats.evictions++;
      }
    }
    // the hand-over: at most maxUploads finished tiles per frame, nearest first
    ready.sort(byDist);
    for (let n = 0; n < O.maxUploads && ready.length; n++) {
      const t = ready.shift();
      t.state = 'resident';
      t.data = null;
      O.attach?.(t, t.res);
      stats.attaches++;
      frame.attached++;
    }
    let r = 0;
    let l = 0;
    let b = 0;
    for (const t of tiles) {
      if (t.state === 'resident') r++;
      else if (t.state === 'loading') l++;
      else if (t.state === 'loaded' || t.state === 'building') b++;
    }
    stats.resident = r;
    stats.loading = l;
    stats.building = b;
    frame.ms = now() - t0;
    if (frame.ms > stats.maxFrameMs) stats.maxFrameMs = frame.ms;
    stats.frames++;
    return frame;
  }

  return {
    tiles,
    stats,
    frame,
    options: O,
    update,
    tile: at,
    /** The tile under a point (null outside the grid). */
    tileAt(x, z) {
      return at(Math.floor((x - ox) / S), Math.floor((z - oz) / S));
    },
    /** True while some wanted tile is not resident yet. */
    pending() {
      return tiles.some((t) => (t.state !== 'none' && t.state !== 'resident') || (t.state === 'none' && t.dist <= O.loadRadius)) || ready.length > 0;
    },
    /** Everything wanted around (x, z) built and attached now, without a budget (the area start, QA). */
    async flushAll(x, z) {
      const keep = { b: O.budgetMs, u: O.maxUploads, l: O.maxLoads };
      O.budgetMs = Infinity;
      O.maxUploads = Infinity;
      O.maxLoads = Infinity;
      try {
        let done = false;
        for (let i = 0; i < 400 && !done; i++) {
          last = null;
          update(x, z);
          done = !this.pending();
          if (!done) await new Promise((res) => setTimeout(res, 0));
        }
        // W-68: a pool smaller than the wanted set cannot finish: say so instead of hanging (the rest streams in play)
        if (!done) console.warn(`tiles: flushAll gave up (${stats.resident} resident, ${stats.building} building, ${stats.waits} slot waits)`);
      } finally {
        O.budgetMs = keep.b;
        O.maxUploads = keep.u;
        O.maxLoads = keep.l;
        last = null;
      }
    },
    /** Unloads everything (leaving the area). */
    clear() {
      for (const t of tiles) if (t.state !== 'none') drop(t);
    },
  };
}
