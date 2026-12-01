// The terrain heightfield of an area (W-11, TERV 7.4, D-07): loads the baked 64 m tiles (tools/terrainbake), keeps them
// on the CPU for height queries and feeds the physics (NOTES-W05: phys.terrain.setTile, holes at the barrow mouths).
// No three.js here: the module also runs in node (qa/level/terrain.mjs reads the files through it).
//
// Coordinates. MAP metres: x east, y north (TERV 3.1). WORLD: X = x, Y up, Z = -y (north = -Z, so the world is not
// mirrored: facing north, east is on the right; the camera's yaw 0 faces -Z = north). Files are named by the global
// MAP tile (tx, ty) (TERV 2.2); the world tile of the same ground is (tx, tz) with tz = -ty - 1, covering
// X in [tx*64, tx*64 + 64], Z in [tz*64, tz*64 + 64]. A tile's 65 x 65 samples are stored row by row from the north
// edge, i.e. along +X (columns) and +Z (rows) — exactly the physics heightfield's layout.
//
//   const hf = await loadHeightfield({ base: 'assets/world/barrow-downs/', bin: (u) => assets.bin(u), json: (u) => assets.json(u) });
//   hf.heightAt(X, Z)            // world metres; NaN outside the tiles and in holes (bilinear, as the physics)
//   hf.sample(X, Z, out)         // { h, nx, ny, nz, gx, gz } or false
//   hf.heightAtMap(x, y)         // the same in map coordinates (TERV numbers)
//   hf.feedPhysics(phys.terrain) // every tile → setTile(tx, tz, Uint16 samples, { base, scale, holes })
//   hf.tiles                     // [{ tx, tz, ty, key, u16, h (Float32 metres), min, max, holes (Uint8 64*64)|null, holeCount }]
import { createHeightfield } from '../phys/heightcollide.js';

export const TILE = 64;
export const SAMPLES = 65;
export const SPLAT_SIZE = 128;

/** World point of a map point. */
export function mapToWorld(x, y, out = { x: 0, z: 0 }) {
  out.x = x;
  out.z = -y;
  return out;
}

/** Map point of a world point. */
export function worldToMap(X, Z, out = { x: 0, y: 0 }) {
  out.x = X;
  out.y = -Z;
  return out;
}

/** World tile z index of a map tile row (and back: the same formula). */
export const worldTz = (ty) => -ty - 1;

export const tileKey = (tx, tz) => `${tx},${tz}`;

/**
 * Loads an area's tiles.
 * @param {object} o
 * @param {string} o.base            area folder URL/path, ending in '/'
 * @param {(url: string) => Promise<ArrayBuffer>} o.bin
 * @param {(url: string) => Promise<object>} o.json
 * @param {number} [o.concurrency]   parallel tile requests
 */
export async function loadHeightfield({ base, bin, json, concurrency = 16 }) {
  const index = await json(`${base}height/index.json`);
  if (index.samples !== SAMPLES || index.tileSize !== TILE) throw new Error(`heightfield: unsupported tile format ${index.tileSize}/${index.samples}`);
  const { base: hBase, scale } = index;
  const tiles = new Array(index.tiles.length);
  let next = 0;
  async function worker() {
    while (next < index.tiles.length) {
      const k = next++;
      const t = index.tiles[k];
      const buf = await bin(`${base}height/${t.tx}_${t.ty}.bin`);
      if (buf.byteLength !== SAMPLES * SAMPLES * 2) throw new Error(`heightfield: ${t.tx}_${t.ty}.bin has ${buf.byteLength} bytes`);
      const u16 = new Uint16Array(buf.slice(0));
      const h = new Float32Array(SAMPLES * SAMPLES);
      for (let i = 0; i < h.length; i++) h[i] = hBase + u16[i] * scale;
      let holes = null;
      if (t.holes?.length) {
        holes = new Uint8Array(TILE * TILE);
        for (const c of t.holes) holes[c] = 1;
      }
      const tz = worldTz(t.ty);
      tiles[k] = { tx: t.tx, ty: t.ty, tz, key: tileKey(t.tx, tz), u16, h, min: t.min, max: t.max, holes, holeCount: t.holes?.length || 0 };
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, index.tiles.length) }, worker));
  return createFromTiles(index, tiles);
}

/** Builds the CPU heightfield object from loaded tiles (also used by tests that construct tiles directly). */
export function createFromTiles(index, tiles) {
  const cpu = createHeightfield();
  const byKey = new Map();
  for (const t of tiles) {
    cpu.setTile(t.tx, t.tz, t.h, { holes: t.holes });
    byKey.set(t.key, t);
  }
  const m = { x: 0, z: 0 };
  return {
    index,
    tiles,
    base: index.base,
    scale: index.scale,
    /** World tile coordinate ranges. */
    bounds: { tx0: index.tx[0], tx1: index.tx[1], tz0: worldTz(index.ty[1]), tz1: worldTz(index.ty[0]) },
    tile: (tx, tz) => byKey.get(tileKey(tx, tz)) || null,
    heightAt: (X, Z) => cpu.heightAt(X, Z),
    sample: (X, Z, out) => cpu.sample(X, Z, out),
    heightAtMap(x, y) {
      mapToWorld(x, y, m);
      return cpu.heightAt(m.x, m.z);
    },
    /** Height ignoring holes (render-side normals, bake checks at a mouth). */
    heightNoHole(X, Z) {
      const tx = Math.floor(X / TILE);
      const tz = Math.floor(Z / TILE);
      const t = byKey.get(tileKey(tx, tz));
      if (!t) return NaN;
      let fx = X - tx * TILE;
      let fz = Z - tz * TILE;
      const i = Math.min(TILE - 1, Math.floor(fx));
      const j = Math.min(TILE - 1, Math.floor(fz));
      fx -= i;
      fz -= j;
      const H = t.h;
      const o = j * SAMPLES + i;
      const a = H[o], b = H[o + 1], c = H[o + SAMPLES], d = H[o + SAMPLES + 1];
      return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
    },
    /** Installs every tile into a physics heightfield (W-05 heightcollide: setTile(tx, tz, samples, opts)). */
    feedPhysics(terrain) {
      for (const t of tiles) terrain.setTile(t.tx, t.tz, t.u16, { base: index.base, scale: index.scale, holes: t.holes });
      return tiles.length;
    },
  };
}
