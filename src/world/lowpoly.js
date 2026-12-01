// The low-poly terrain of the stylized style (W-31, TERV-2 4.1 "Low-poly szabály", 14.1 W-31). Pure JS, no three.js:
// the runtime (src/world/terrain.js), the bake (tools/terrainbake/lowpoly.mjs) and the node QA share it.
//
// Facets. The terrain mesh keeps its 1 m LOD0 grid (the physics heightfield, the barrow-mouth holes, the props and
// the characters' feet all stand on the 1 m samples), but every odd sample whose 1 m height lies within SNAP_TOL of the
// 2 m triangulation is moved onto that plane. The 1 m triangles share the 2 m grid's diagonal direction, so they tile
// the 2 m triangles exactly: where a 2 m triangle's inner samples all snap, its four 1 m triangles are coplanar and the
// faceted shading draws ONE 2 m facet. Where the shape has real detail (path cuts, banks, ditches, mounds) the samples
// stay and the facets get finer — the low-poly look where the ground is smooth, the true shape where it is not. The
// visual surface then differs from the physics by at most SNAP_TOL (measured on the Barrow-downs: p90 1.8 cm, but
// p99 25 cm and max 2.9 m on the cut edges — a plain 2 m LOD0 would float or sink the feet there).
//
// Colour. A palette per area (assets/world/<area>/lowpoly/index.json, baked from layout.json `lowpoly`; else
// DEFAULT_LOWPOLY): a three-step grass ramp driven per FACET by height, slope, the macro variation and a small facet
// jitter; steep facets a darker bank green (W-35), bare soil only on the steepest facets and on worn spots; painted patches (dry, lush, flowers) from the baked paint map, thresholded per
// pixel; the splat layers (path, mud, rock) thresholded per pixel with an anti-aliased edge, so path edges are smooth
// curves, not facet stair-steps (the W-PROTO problem).

/** Max distance (m) between a sample and the 2 m plane for it to snap onto the plane. */
export const SNAP_TOL = 0.06;

/** Palette slots (uTPal[i], linear RGB in the shader; sRGB hex here). */
export const PAL_SLOTS = Object.freeze(['grassDark', 'grass', 'grassLight', 'bank', 'path', 'mud', 'rock', 'dry', 'lush', 'flower', 'pathEdge', 'shore', 'bankGrass']);

/**
 * The Shire palette of TERV-2 4.1 (gyep #6f9a4c, sötét gyep #4d7a3e, ösvény-föld #9a7b55, kő #9c968a; the mud of 12.1
 * #6b5840) and the shape parameters. Areas override any of it in layout.json `lowpoly`.
 */
export const DEFAULT_LOWPOLY = Object.freeze({
  palette: Object.freeze({
    grassDark: '#4d7a3e',
    grass: '#6f9a4c',
    grassLight: '#6f9b47', // W-35: #86a552 → less pale (the washed-out hilltop from high)
    bank: '#7b6a48',
    path: '#9a7b55',
    mud: '#6b5840', //  W-35: TERV-2 12.1 sáros út (#56432f read as black holes at dusk / in the rain)
    rock: '#9c968a',
    dry: '#879a50',
    lush: '#3f6b3a',
    flower: '#9fb05a',
    pathEdge: '#7f8a4a',
    shore: '#5d6a45',
    // W-35: a steep turf bank is a darker green (the Shire's grassy banks), not soil: the W-31 bank colour turned
    // every terrace / stream bank facing the 3/4 camera into a big brown patch
    bankGrass: '#3d6236',
  }),
  /** Height ramp: the grass shade follows the facet's height between these (m); null = the area's height range. */
  heightRange: null,
  heightK: 0.3, //      how much of the ramp the height spans (1 = dark at the bottom, light at the top; W-35: 0.7 → 0.3,
  //                    the tops went pale from the 3/4 camera's high views)
  macroK: 0.35, //      the macro variation (tile data B, ~23 m) on the ramp
  jitterK: 0.14, //     per-facet jitter on the ramp (fades out before the LOD1 ring)
  jitterFade: 56, //    m: the jitter is gone at this distance
  slopeK: 0.55, //      steeper facets darker on the ramp (1 − n.y)
  bankSlope: [0.3, 0.36], // 1 − n.y: grass → the bank green (≈ 46° … 50°)
  soilSlope: [0.5, 0.56], // 1 − n.y: bank green → bare soil (≈ 60° … 64°: only the steepest cuts; W-35)
  wornK: 0.14, //       share of the steep (bank) facets that show worn soil (per-facet hash; W-35)
  pathEdge: 0.22, //    splat weight of the worn ring around a path (below the 0.5 edge of the path itself)
  patchK: [0.2, 0.9, 0.45], // strength of the dry / lush / flower patches (W-35: dry 0.35 → 0.2)
  /** Paint-map bake (tools/terrainbake/lowpoly.mjs): patch scales (m) and cover (0..1). */
  paint: Object.freeze({
    dry: Object.freeze({ scale: 22, cover: 0.12, slope: [0.18, 0.3], high: 0.55 }),
    lush: Object.freeze({ scale: 18, cover: 0.22, low: 0.45 }),
    flower: Object.freeze({ scale: 5, cover: 0.06, cluster: 34, clusterCover: 0.35 }),
    pathClear: 1.6, // m around a path / mud / rock without patches
  }),
});

/** Merges an area's `lowpoly` overrides into the defaults (palette merged per slot). */
export function lowpolyConfig(over = null) {
  const o = over || {};
  return {
    ...DEFAULT_LOWPOLY,
    ...o,
    palette: { ...DEFAULT_LOWPOLY.palette, ...(o.palette || {}) },
    paint: { ...DEFAULT_LOWPOLY.paint, ...(o.paint || {}) },
  };
}

/** '#rrggbb' → [r, g, b] in linear 0..1. */
export function hexToLinear(hex) {
  const v = parseInt(String(hex).replace('#', ''), 16);
  const s = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => c / 255);
  return s.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
}

/**
 * The 2 m planar height at sample (i, j) of a 65² tile (the 2 m grid's triangulation: diagonal from (i0 + 2, j0) to
 * (i0, j0 + 2), the same direction as tiles.js gridGeometryData). Even samples return their own height.
 */
export function planeHeight2(h, i, j, n = 65) {
  const oi = i & 1;
  const oj = j & 1;
  if (!oi && !oj) return h[j * n + i];
  if (oi && !oj) return 0.5 * (h[j * n + i - 1] + h[j * n + i + 1]);
  if (!oi && oj) return 0.5 * (h[(j - 1) * n + i] + h[(j + 1) * n + i]);
  // the cell centre lies on the diagonal
  return 0.5 * (h[(j - 1) * n + i + 1] + h[(j + 1) * n + i - 1]);
}

/**
 * The snapped heights of a tile (Float32Array 65²): every odd sample within `tol` of the 2 m plane moves onto it.
 * Edge samples depend only on the edge (shared by both tiles), so neighbours stay crack-free. `holes` (64² cells or
 * null): samples touching a hole cell keep their height (the barrow kits fit the 1 m mouth). Returns { h, snapped, kept }.
 */
export function snapHeights(src, { tol = SNAP_TOL, holes = null, n = 65 } = {}) {
  const h = new Float32Array(src);
  let snapped = 0;
  let kept = 0;
  const nearHole = (i, j) => {
    // (edge samples are shared with the neighbour tile, which knows nothing of these holes: they snap on both sides)
    if (!holes || i === 0 || j === 0 || i === n - 1 || j === n - 1) return false;
    for (let dj = -1; dj <= 0; dj++) {
      for (let di = -1; di <= 0; di++) {
        const ci = i + di;
        const cj = j + dj;
        if (ci >= 0 && cj >= 0 && ci < n - 1 && cj < n - 1 && holes[cj * (n - 1) + ci]) return true;
      }
    }
    return false;
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (!(i & 1) && !(j & 1)) continue;
      const p = planeHeight2(src, i, j, n);
      if (Math.abs(p - src[j * n + i]) <= tol && !nearHole(i, j)) {
        h[j * n + i] = p;
        snapped++;
      } else kept++;
    }
  }
  return { h, snapped, kept };
}

/**
 * The shader parameters of a config: { pal: Float32Array(3 × PAL_SLOTS) linear, p0..p2: [4] }.
 * p0 = height min, 1 / height range, heightK, jitterK; p1 = bankSlope[0], bankSlope[1], macroK, jitterFade;
 * p2 = slopeK, pathEdge, soilSlope[0], soilSlope[1]; p3 = patchK dry, lush, flower, wornK.
 */
export function shaderParams(cfg, areaMin, areaMax) {
  const pal = new Float32Array(PAL_SLOTS.length * 3);
  PAL_SLOTS.forEach((k, i) => pal.set(hexToLinear(cfg.palette[k]), i * 3));
  const [h0, h1] = cfg.heightRange || [areaMin, areaMax];
  return {
    pal,
    p0: [h0, 1 / Math.max(1, h1 - h0), cfg.heightK, cfg.jitterK],
    p1: [cfg.bankSlope[0], cfg.bankSlope[1], cfg.macroK, cfg.jitterFade],
    p2: [cfg.slopeK, cfg.pathEdge, cfg.soilSlope[0], cfg.soilSlope[1]],
    p3: [...cfg.patchK, cfg.wornK],
  };
}
