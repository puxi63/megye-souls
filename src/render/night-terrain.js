// The low-poly terrain's night palette (W-68; the Shire's W-40b way, shared): some palette slots of the stylized terrain
// (src/world/lowpoly.js PAL_SLOTS: 0 grassDark, 1 grass, 2 grassLight, 4 path, 5 mud, 10 pathEdge …) eased towards
// night colours by the night weight — the paths a pale moonlit earth, the turf a little darker, so the roads separate
// from the grass in the dark. Uniform values only (the terrain's uTPal array), no program; no three import.
//
//   const nightPalette = createNightTerrainPalette(terrain, { 4: '#9a968a', … });   // sRGB hex per slot
//   nightPalette(k)          // every frame: 0 = the day palette exactly, 1 = the night colours
import { hexToLinear } from './locallights.js';

export function createNightTerrainPalette(terrain, night) {
  const palU = terrain?.uniforms?.uTPal?.value || null;
  if (!palU) return () => {};
  const day = Float32Array.from(palU);
  const target = Object.entries(night).map(([i, hex]) => [+i, hexToLinear(parseInt(String(hex).replace('#', ''), 16))]);
  let last = -1;
  return function nightPalette(k) {
    const w = Math.min(1, Math.max(0, +k || 0));
    if (Math.abs(w - last) < 0.02 && !(w === 0 && last !== 0)) return;
    last = w;
    for (const [i, c] of target) for (let j = 0; j < 3; j++) palU[i * 3 + j] = day[i * 3 + j] + (c[j] - day[i * 3 + j]) * w;
  };
}
