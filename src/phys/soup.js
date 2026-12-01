// A brute-force static collider set: the same provider interface as bvhworld.js, without three.js. Used by the node
// unit tests (qa/phys/unit.mjs) and handy for tiny scenes; the game uses bvhworld.js.
//
// Provider interface (shared with bvhworld.js; world.js only talks to this):
//   version                      bumped whenever a collider is added, removed, moved or toggled (drops body caches)
//   stats.shapecasts             gather() calls (one "shapecast" = one query round, whatever number of colliders)
//   stats.rays                   raycast() calls
//   gather(q, mask, cache)       appends to TriCache `cache` every triangle whose AABB meets box q
//                                (Float64Array [minx, miny, minz, maxx, maxy, maxz]) on a collider with (cat & mask) != 0
//   raycast(o.., d.., far, mask, out)   first hit distance (two-sided) or -1; unit normal to out[0..2]
import { CAT, finishTri, rayTri, TRI_STRIDE } from './math.js';

export function createSoup() {
  const groups = [];
  const rec = new Float64Array(TRI_STRIDE);
  let version = 0;
  const provider = {
    kind: 'soup',
    stats: { shapecasts: 0, rays: 0 },
    get version() {
      return version;
    },
    /** Adds triangles (9 floats each, world space); returns a handle with `enabled`. */
    addTriangles(pos, { cat = CAT.SOLID, name = '' } = {}) {
      const n = Math.floor(pos.length / 9);
      const data = new Float64Array(n * TRI_STRIDE);
      for (let t = 0; t < n; t++) {
        for (let k = 0; k < 9; k++) data[t * TRI_STRIDE + k] = pos[t * 9 + k];
        finishTri(data, t * TRI_STRIDE);
      }
      const g = { data, n, cat, name, enabled: true };
      groups.push(g);
      version++;
      return g;
    },
    remove(g) {
      const i = groups.indexOf(g);
      if (i >= 0) groups.splice(i, 1);
      version++;
    },
    touch() {
      version++;
    },
    get triangleCount() {
      return groups.reduce((s, g) => s + g.n, 0);
    },

    gather(q, mask, cache) {
      provider.stats.shapecasts++;
      let added = 0;
      for (const g of groups) {
        if (!g.enabled || !(g.cat & mask)) continue;
        const D = g.data;
        for (let t = 0, i = 0; t < g.n; t++, i += TRI_STRIDE) {
          if (D[i + 12] > q[3] || D[i + 15] < q[0] || D[i + 13] > q[4] || D[i + 16] < q[1] || D[i + 14] > q[5] || D[i + 17] < q[2]) continue;
          cache.push(D[i], D[i + 1], D[i + 2], D[i + 3], D[i + 4], D[i + 5], D[i + 6], D[i + 7], D[i + 8]);
          added++;
        }
      }
      return added;
    },

    raycast(ox, oy, oz, dx, dy, dz, far, mask, out) {
      provider.stats.rays++;
      let best = -1;
      for (const g of groups) {
        if (!g.enabled || !(g.cat & mask)) continue;
        const D = g.data;
        for (let t = 0, i = 0; t < g.n; t++, i += TRI_STRIDE) {
          const h = rayTri(ox, oy, oz, dx, dy, dz, D, i);
          if (h >= 0 && h <= far && (best < 0 || h < best)) {
            best = h;
            for (let k = 0; k < 12; k++) rec[k] = D[i + k];
          }
        }
      }
      if (best >= 0) {
        let nx = rec[9], ny = rec[10], nz = rec[11];
        if (nx * dx + ny * dy + nz * dz > 0) {
          nx = -nx; ny = -ny; nz = -nz;
        }
        out[0] = nx; out[1] = ny; out[2] = nz;
      }
      return best;
    },
  };
  return provider;
}

// ---- shape helpers (world-space triangle lists, outward normals) — tests, the sandbox stub and benches ----

/** An axis-aligned box as 12 triangles. */
export function boxTris(x0, y0, z0, x1, y1, z1) {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  const f = [
    [0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4],
  ];
  const out = [];
  for (const [a, b, c, d] of f) out.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  return out;
}

/** A quad (a, b, c, d in order) as 2 triangles. */
export function quadTris(a, b, c, d) {
  return [...a, ...b, ...c, ...a, ...c, ...d];
}

/**
 * A ramp: a slab rising along +x from (x0, y0) by `deg` degrees over `len` metres, `width` wide around z = zc, closed
 * below down to y0 (a solid wedge).
 */
export function rampTris(x0, y0, zc, deg, len, width) {
  const h = Math.tan((deg * Math.PI) / 180) * len;
  const z0 = zc - width / 2;
  const z1 = zc + width / 2;
  const A = [x0, y0, z0], B = [x0 + len, y0 + h, z0], C = [x0 + len, y0 + h, z1], D = [x0, y0, z1];
  const E = [x0 + len, y0, z0], F = [x0 + len, y0, z1];
  return [
    ...quadTris(A, D, C, B), // top (normal up-left)
    ...quadTris(E, B, C, F), // back wall
    ...A, ...B, ...E, // side z0
    ...D, ...F, ...C, // side z1
    ...quadTris(A, E, F, D), // bottom
  ];
}
