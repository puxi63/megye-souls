// Character LOD per quality tier (TERV 7.3 "Karakter-LOD váltás", G5; W-13a owns it). Read with
// ctx.core.pipeline.quality.pick(CHARLOD_TIERS) (or the page's `quality` param); src/actors/ai/barrowdead.js applies it
// to the barrow-dead family (the hero and the other types keep CHARACTER_LOD_DISTANCES of the character shader, which
// holds the same numbers). A tier switch only changes these distances — never a program.
//
// - lod      [LOD0 → LOD1, LOD1 → LOD2] camera distances in metres (TERV 7.3: 6 / 14, 10 / 22, 14 / 30); the switch
//            has a 0.5 m hysteresis (character.glsl.js updateLod)
// - shadow   which LOD casts the shadow while LOD0 is shown: 0 = the visible mesh itself (the default); the G5 fallback
//            (TERV 8.4: "árnyék-vetők LOD1-en") sets 1 (src/actors/ai/barrowdead.js applyLodTier) — measured in W-13a:
//            −0.2 ms shadow, no net gain; the G5 cost is per-pixel (NOTES-W13a-sirhalott.md), so it stays 0
export const CHARLOD_TIERS = Object.freeze({
  low: Object.freeze({ lod: Object.freeze([6, 14]), shadow: 0 }),
  medium: Object.freeze({ lod: Object.freeze([10, 22]), shadow: 0 }),
  high: Object.freeze({ lod: Object.freeze([14, 30]), shadow: 0 }),
});

/**
 * The tier of a page: the render chain's quality if it runs, else `?quality=`, else medium. Measuring overrides (A/B
 * of the G5 reserves): `&charlod=<d0>,<d1>` the distances, `&shlod=0|1` the shadow LOD.
 */
export function charLodTier(ctx) {
  const q = ctx?.core?.pipeline?.quality;
  let tier = null;
  if (q && typeof q.pick === 'function') tier = q.pick(CHARLOD_TIERS);
  if (!tier) tier = CHARLOD_TIERS[ctx?.params?.get?.('quality')] || CHARLOD_TIERS.medium;
  const P = ctx?.params;
  const d = P?.get?.('charlod');
  const sh = P?.get?.('shlod');
  if (!d && sh == null) return tier;
  const lod = d ? d.split(',').map(Number) : tier.lod;
  return { lod: lod.length === 2 && lod.every(Number.isFinite) ? lod : tier.lod, shadow: sh != null ? +sh || 0 : tier.shadow };
}
