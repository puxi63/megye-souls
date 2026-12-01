// Grass quality per tier (W-14, TERV 7.3 / 7.4, JK-23, G4). Read with ctx.core.pipeline.quality.pick(GRASS_TIERS);
// a tier switch only changes uniforms and instance counts (src/world/grass.js applyQuality) — never a program.
//
// - blades   { range: camera distance where the blade field ends (m; TERV: 6 / 8 / 12), density: tufts per m² }
// - clumps   { range (m; TERV: 25, high 30), density per m² (TERV: 3) } — 25-35 cm tufts as geometry
// - cards    { from, range (m; TERV: 25-45, low to 35, high to 60), density per m² (TERV: 2) } — alpha-tested cards
// - turf     { range (m): the turf-noise layer ends with the clumps; density: tufts of two one-triangle blades
//              per m² (it starts where the full blades thin out and thins with distance itself) }
// - fade     share of the range over which a layer thins out (every instance has its own end inside it)
export const GRASS_TIERS = Object.freeze({
  low: Object.freeze({
    blades: Object.freeze({ range: 6, density: 60 }),
    clumps: Object.freeze({ range: 18, density: 3 }),
    cards: Object.freeze({ from: 16, range: 35, density: 2 }),
    turf: Object.freeze({ range: 18, density: 6 }),
    fade: 0.6,
  }),
  medium: Object.freeze({
    blades: Object.freeze({ range: 8, density: 60 }),
    clumps: Object.freeze({ range: 25, density: 3 }),
    cards: Object.freeze({ from: 22, range: 45, density: 2 }),
    turf: Object.freeze({ range: 25, density: 6 }),
    fade: 0.6,
  }),
  high: Object.freeze({
    blades: Object.freeze({ range: 12, density: 60 }),
    clumps: Object.freeze({ range: 30, density: 3 }),
    cards: Object.freeze({ from: 27, range: 60, density: 2 }),
    turf: Object.freeze({ range: 30, density: 6 }),
    fade: 0.6,
  }),
});

/** The G4 fallback of TERV 8.4: blade range 8 -> 6 m, clump density -30 %. `grass.setFallback(true)`. */
export const GRASS_FALLBACK = Object.freeze({ bladeRange: 6, clumpDensity: 0.7 });

/** Instances of the wrapped squares at the largest tier (the grass rounds each up to a whole number per cell). */
export function grassCapacity() {
  let blades = 0;
  let turf = 0;
  let clumps = 0;
  let cards = 0;
  for (const t of Object.values(GRASS_TIERS)) {
    blades = Math.max(blades, Math.ceil((2 * t.blades.range) ** 2 * t.blades.density));
    turf = Math.max(turf, Math.ceil((2 * t.turf.range) ** 2 * t.turf.density));
    clumps = Math.max(clumps, Math.ceil((2 * t.clumps.range) ** 2 * t.clumps.density));
    cards = Math.max(cards, Math.ceil((2 * t.cards.range) ** 2 * t.cards.density));
  }
  return { blades, turf, clumps, cards };
}
