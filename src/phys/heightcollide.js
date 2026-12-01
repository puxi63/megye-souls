// The terrain as an analytic heightfield (TERV 7.4, D-07, D-28; GM 4.1): 64 m tiles on global tile coordinates, a 1 m
// grid of 65 x 65 samples per tile (the edge row/column is shared with the neighbour, so a lookup never crosses tiles),
// bilinear height and its analytic gradient. No mesh collision on the terrain.
//
// This is the interface the terrain item (W-11, src/world/heightfield.js + tiles.js) feeds:
//
//   const hf = world.terrain;                       // or createHeightfield() standalone
//   hf.setTile(tx, ty, samples, { base, scale, holes });   // samples: Float32Array (metres) or Uint16Array
//                                                   //   (h = base + v * scale), 65 * 65, row-major: index = j * 65 + i,
//                                                   //   i along +x, j along +z; tile (tx, ty) covers
//                                                   //   x in [ox + tx*64, ox + tx*64 + 64], z in [oz + ty*64, …]
//                                                   // holes: optional Uint8Array(64 * 64), 1 = no terrain in that cell
//                                                   //   (barrow entrances cut into a hillside)
//   hf.removeTile(tx, ty);                          // streaming out
//   hf.heightAt(x, z)                               // NaN where there is no tile or a hole
//   hf.sample(x, z, out)                            // out = { h, nx, ny, nz, gx, gz } (gradient dh/dx, dh/dz); false if none
//
// One-sided rule (the barrow interiors lie under the hills, TERV E-18): the terrain only collides with things that are
// above it, or less than `BELOW_TOLERANCE` below it. A body or a query that starts deeper below the surface ignores the
// terrain (it is inside a mound; the mound's own meshes are its world). Entrances need a hole in the mask.
export const TILE_SIZE = 64;
export const TILE_SAMPLES = 65;
export const BELOW_TOLERANCE = 0.5;

const key = (tx, ty) => (tx + 32768) * 65536 + (ty + 32768);

export function createHeightfield({ originX = 0, originZ = 0, tileSize = TILE_SIZE } = {}) {
  const N = TILE_SAMPLES;
  const cells = N - 1;
  const cell = tileSize / cells;
  const inv = 1 / cell;
  const tiles = new Map();
  let lastKey = NaN;
  let lastTile = null;
  let version = 0;

  function tileAt(tx, ty) {
    const k = key(tx, ty);
    if (k === lastKey) return lastTile;
    lastKey = k;
    lastTile = tiles.get(k) || null;
    return lastTile;
  }

  const hf = {
    tileSize,
    cell,
    originX,
    originZ,
    get version() {
      return version;
    },
    get tileCount() {
      return tiles.size;
    },

    /** Installs (or replaces) a tile; the samples are copied (Float32Array, metres). */
    setTile(tx, ty, samples, { base = 0, scale = 1, holes = null } = {}) {
      if (!samples || samples.length !== N * N) throw new Error(`heightfield tile ${tx},${ty}: need ${N * N} samples`);
      const h = new Float32Array(N * N);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < N * N; i++) {
        const v = base + samples[i] * scale;
        h[i] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const t = { tx, ty, h, min, max, holes: holes ? Uint8Array.from(holes) : null };
      tiles.set(key(tx, ty), t);
      lastKey = NaN;
      version++;
      return t;
    },

    removeTile(tx, ty) {
      tiles.delete(key(tx, ty));
      lastKey = NaN;
      version++;
    },

    hasTile(tx, ty) {
      return tiles.has(key(tx, ty));
    },

    /** Tile coordinates of a world point. */
    tileOf(x, z, out = { tx: 0, ty: 0 }) {
      out.tx = Math.floor((x - originX) / tileSize);
      out.ty = Math.floor((z - originZ) / tileSize);
      return out;
    },

    /** Bilinear height at (x, z); NaN outside the loaded tiles and in holes. */
    heightAt(x, z) {
      const lx = x - originX;
      const lz = z - originZ;
      const tx = Math.floor(lx / tileSize);
      const ty = Math.floor(lz / tileSize);
      const t = tileAt(tx, ty);
      if (!t) return NaN;
      let fx = (lx - tx * tileSize) * inv;
      let fz = (lz - ty * tileSize) * inv;
      let i = Math.floor(fx);
      let j = Math.floor(fz);
      if (i >= cells) i = cells - 1;
      if (j >= cells) j = cells - 1;
      if (t.holes && t.holes[j * cells + i]) return NaN;
      fx -= i;
      fz -= j;
      const H = t.h;
      const o = j * N + i;
      const h00 = H[o], h10 = H[o + 1], h01 = H[o + N], h11 = H[o + N + 1];
      return h00 + (h10 - h00) * fx + (h01 - h00) * fz + (h00 - h10 - h01 + h11) * fx * fz;
    },

    /**
     * Height, unit normal and gradient at (x, z) into out { h, nx, ny, nz, gx, gz }; returns false (out untouched)
     * where there is no terrain.
     */
    sample(x, z, out) {
      const lx = x - originX;
      const lz = z - originZ;
      const tx = Math.floor(lx / tileSize);
      const ty = Math.floor(lz / tileSize);
      const t = tileAt(tx, ty);
      if (!t) return false;
      let fx = (lx - tx * tileSize) * inv;
      let fz = (lz - ty * tileSize) * inv;
      let i = Math.floor(fx);
      let j = Math.floor(fz);
      if (i >= cells) i = cells - 1;
      if (j >= cells) j = cells - 1;
      if (t.holes && t.holes[j * cells + i]) return false;
      fx -= i;
      fz -= j;
      const H = t.h;
      const o = j * N + i;
      const h00 = H[o], h10 = H[o + 1], h01 = H[o + N], h11 = H[o + N + 1];
      const k = h00 - h10 - h01 + h11;
      out.h = h00 + (h10 - h00) * fx + (h01 - h00) * fz + k * fx * fz;
      const gx = ((h10 - h00) + k * fz) * inv;
      const gz = ((h01 - h00) + k * fx) * inv;
      const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
      out.gx = gx;
      out.gz = gz;
      out.nx = -gx * l;
      out.ny = l;
      out.nz = -gz * l;
      return true;
    },

    /**
     * Ray against the terrain (one-sided from above: a ray starting more than BELOW_TOLERANCE under the surface
     * ignores it). d need not be normalized only in the sense that `far` is in units of |d|; pass a unit d. Marches in
     * <= 0.5 m horizontal steps and refines by bisection. Returns the hit distance or -1.
     */
    raycast(ox, oy, oz, dx, dy, dz, far) {
      const h0 = hf.heightAt(ox, oz);
      if (h0 === h0 && oy < h0 - BELOW_TOLERANCE) return -1;
      const horiz = Math.hypot(dx, dz);
      const step = horiz > 1e-6 ? Math.min(far, (0.5 * cell) / horiz) : far;
      let tPrev = 0;
      let sPrev = h0 === h0 ? oy - h0 : 1;
      if (sPrev <= 0) return 0;
      for (let t = step; tPrev < far; t += step) {
        if (t > far) t = far;
        const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
        const h = hf.heightAt(x, z);
        const s = h === h ? y - h : 1;
        if (s <= 0) {
          // Bisection between tPrev (above) and t (below).
          let lo = tPrev;
          let hi = t;
          for (let k = 0; k < 48 && hi - lo > 1e-5; k++) {
            const m = (lo + hi) * 0.5;
            const hm = hf.heightAt(ox + dx * m, oz + dz * m);
            if (hm === hm && oy + dy * m - hm <= 0) hi = m;
            else lo = m;
          }
          return hi;
        }
        tPrev = t;
        sPrev = s;
        if (t >= far) break;
      }
      return -1;
    },

    /** Height range of the loaded tile containing (x, z), for broad-phase culling: [min, max] or null. */
    tileRange(x, z) {
      const t = tileAt(Math.floor((x - originX) / tileSize), Math.floor((z - originZ) / tileSize));
      return t ? [t.min, t.max] : null;
    },
  };
  return hf;
}
