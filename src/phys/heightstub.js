// Test stub for the heightfield interface (heightcollide.js) until the terrain item (W-11) feeds the real
// height/<tx>_<ty>.bin tiles: tiles generated from a height function, optionally quantized to Uint16 exactly the way
// the baked files will be (h = base + v * scale), so the quantized path is exercised too.
//
//   fillHeightfield(world.terrain, (x, z) => 0.1 * x, { tx0: -1, ty0: -1, tx1: 0, ty1: 0 });
//   fillHeightfield(hf, STUB_HILLS, { …, quantize: { base: -20, scale: 0.01 } });
import { TILE_SAMPLES } from './heightcollide.js';

/** Fills tiles tx0..tx1 x ty0..ty1 (inclusive) of `hf` from fn(x, z) → height. Returns the number of tiles. */
export function fillHeightfield(hf, fn, { tx0 = 0, ty0 = 0, tx1 = 0, ty1 = 0, quantize = null, holes = null } = {}) {
  const N = TILE_SAMPLES;
  const cell = hf.cell;
  let n = 0;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const s = quantize ? new Uint16Array(N * N) : new Float32Array(N * N);
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x = hf.originX + tx * hf.tileSize + i * cell;
          const z = hf.originZ + ty * hf.tileSize + j * cell;
          const h = fn(x, z);
          s[j * N + i] = quantize ? Math.max(0, Math.min(65535, Math.round((h - quantize.base) / quantize.scale))) : h;
        }
      }
      hf.setTile(tx, ty, s, quantize ? { base: quantize.base, scale: quantize.scale, holes: holes?.(tx, ty) } : { holes: holes?.(tx, ty) });
      n++;
    }
  }
  return n;
}

/** Gentle rolling downs (a few metres of relief over ~60 m), for the sandbox and benches. */
export const STUB_HILLS = (x, z) => 3 * Math.sin(x * 0.05) * Math.cos(z * 0.043) + 1.5 * Math.sin((x + z) * 0.11);

/** A ramp rising along +x at `deg` degrees, starting at x0 (flat at h0 before it). */
export const stubRamp = (deg, x0 = 0, h0 = 0) => {
  const k = Math.tan((deg * Math.PI) / 180);
  return (x) => (x <= x0 ? h0 : h0 + (x - x0) * k);
};
