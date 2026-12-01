// Fog quality per tier (W-12, TERV 7.3: "Alacsony: analitikus, zaj nélkül · Közepes: + 3D zaj, 12 köd-lap · Magas:
// + 24 köd-lap"; G6 fallback: sheets 12 -> 8, noise 1 sample). Read with ctx.core.pipeline.quality.pick(FOG_TIERS);
// a tier switch only changes uniforms and the sheet instance count (src/render/atmosphere.js) — never a program.
//
// - noise        0 = analytic fog only; 1 = the 32³ 3D noise modulates the density (±noiseAmp)
// - noiseAmp     density modulation amplitude (TERV 7.1: ±40 %)
// - noiseSamples samples per pixel within noiseFar (2; the G6 fallback is 1); beyond noiseFar always 1
// - noiseFar     metres: beyond this one noise sample (TERV 7.1: 40 m)
// - sheets       number of low mist sheets (8 × 3 m) around the camera in misty states
// - glowLights   local lights (fire, torch) that light the fog along the view ray (analytic in-scatter, 0..2)
export const FOG_TIERS = Object.freeze({
  low: Object.freeze({ noise: 0, noiseAmp: 0, noiseSamples: 1, noiseFar: 40, sheets: 0, glowLights: 1 }),
  medium: Object.freeze({ noise: 1, noiseAmp: 0.4, noiseSamples: 2, noiseFar: 40, sheets: 12, glowLights: 2 }),
  high: Object.freeze({ noise: 1, noiseAmp: 0.4, noiseSamples: 2, noiseFar: 40, sheets: 24, glowLights: 2 }),
});

/** The G6 fallback of TERV 8.4 (sheets 12 -> 8, one noise sample): `atmosphere.setFallback(true)`. */
export const FOG_FALLBACK = Object.freeze({ sheets: 8, noiseSamples: 1 });
