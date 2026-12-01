// Terrain quality per tier (W-11, TERV 7.3 / 7.4, JK-33). Read with ctx.core.pipeline.quality.pick(TERRAIN_TIERS);
// a tier switch only changes uniforms (src/world/terrain.js applyQuality) — never the program (firstuse = 0).
//
// - farBand      [start, end] m: the 2 m texture period alone before `start`, the 9 m period alone after `end`
// - normalFade   [start, end] m: detail normal maps fade out (TERV: normal only within 20 m)
// - triplanar    the side projection on slopes above ~40 deg (one plane per pixel; 0 = off: the ground-plane
//                projection stretches on the chalk walls)
// - lodBias      texture LOD bias of the detail layers (negative = sharper; the LOD comes from the screen derivative)
// - rings        LOD0/1/2 distance rings in metres (TERV 7.3: the same on every tier)
export const TERRAIN_TIERS = Object.freeze({
  low: Object.freeze({ farBand: [10, 16], normalFade: [8, 12], triplanar: 0, lodBias: 0.25, rings: [64, 128, 256] }),
  medium: Object.freeze({ farBand: [18, 22], normalFade: [10, 14], triplanar: 1, lodBias: -0.25, rings: [64, 128, 256] }),
  high: Object.freeze({ farBand: [20, 28], normalFade: [20, 24], triplanar: 1, lodBias: -0.5, rings: [64, 128, 256] }),
});
