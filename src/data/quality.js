// Quality tiers (TERV 7.3, D-48): the tier ids, the internal resolution and the render chain's own switches (W-09).
// The other systems keep their per-tier tables in src/data/quality/<system>.js (grass, fog, charlod — owned by the
// system's work item, JK-33) and read the active tier from src/render/quality.js.
//
// Every switch here is applied without compiling a program (uniforms, skipped passes, render-target sizes), so a tier
// change in the settings never stalls on a shader compile (firstuse = 0, TERV 7.3 / JK-28).

export const TIER_IDS = Object.freeze(['low', 'medium', 'high']);

export const DEFAULT_TIER = 'medium';

/**
 * Per tier:
 * - label         the Hungarian UI name (the settings screen, W-21)
 * - height        internal render height in pixels; the width follows the canvas aspect (1440×810 at 16:9).
 *                 Never larger than the canvas itself.
 * - msaa          samples on the HDR target (0 = none; the composite then runs FXAA)
 * - fxaa          FXAA in the composite (a uniform branch; only meaningful without MSAA)
 * - bloomMips     levels of the dual-filter bloom chain (half resolution down)
 * - shadow        the one dynamic sun/moon shadow map: { on, size (texels), extent (box side, metres) }
 * - minScale      the lower limit of the dynamic resolution (TERV 7.3: 0.75)
 */
export const TIERS = Object.freeze({
  low: Object.freeze({
    label: 'Alacsony',
    height: 720,
    msaa: 0,
    fxaa: true,
    bloomMips: 3,
    shadow: Object.freeze({ on: false, size: 2048, extent: 30 }),
    minScale: 0.75,
  }),
  medium: Object.freeze({
    label: 'Közepes',
    height: 810,
    msaa: 2,
    fxaa: false,
    bloomMips: 5,
    shadow: Object.freeze({ on: true, size: 2048, extent: 30 }),
    minScale: 0.75,
  }),
  // W-28 (NVIDIA class, e.g. T1000): the full canvas resolution (height capped by the canvas), MSAA 4×, a 4096² shadow
  // map (0.98 cm texels over the 40 m box instead of 1.95 cm: sharper shadows). No program change against the others.
  high: Object.freeze({
    label: 'Magas',
    height: 2160,
    msaa: 4,
    fxaa: false,
    bloomMips: 5,
    shadow: Object.freeze({ on: true, size: 4096, extent: 40 }),
    minScale: 0.75,
  }),
});

/** The tier object for an id (unknown ids fall back to the default). */
export function tierOf(id) {
  return TIERS[id] || TIERS[DEFAULT_TIER];
}
