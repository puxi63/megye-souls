// Atmosphere presets (TERV 3.8, 7.1, 7.6; kutatas/grafika-motor.md 5.2; W-12). Owned by W-12; read by
// src/world/time.js (the state machine) and src/render/atmosphere.js (fog, sky, light, exposure, LUT).
//
// Colours are sRGB hex like the TERV tables (atmosphere.js converts them to linear). Light intensities are three.js
// units (the TERV numbers). Directions: `el` = degrees above the horizon, `az` = degrees clockwise from map north
// (world -Z; NOTES-W11 coordinates).
//
// The fog model (src/render/shaders/fog.glsl.js): density(p) = d0 · S(r), r = height of p above the regional fog floor
// F(x, z) (a wide blur of the terrain — the valley level), S(r) = 1 below r0 and exp(-(r - r0) / H) above it. So the
// fog fills the valleys up to r0 and thins out above with the scale height H. The TERV "ridge reward" (3.8: in misty
// states, 12 m above the surroundings the density halves) is r0 = 12 - H·ln 2. A rising mist is r0 climbing from
// `riseFrom` to its value during the blend (the "Felszálló köd": the fog rises out of the valleys).
//
// Every preset field:
//   sky        { zenith, horizon, sunGlow (0..1 halo strength around the sun/moon), stars (0..1), moon (0..1 disc),
//              clouds (0..1: the stylized sky's flat cloud cards, W-35; optional, 0) }
//   light      { color, intensity, el, az, shadow (0..1: dynamic shadow strength), channel ('sun'|'moon'|'none':
//              the baked light-map channel of the terrain) }
//   hemi       { sky, ground, intensity }
//   fog        { color, intensity (multiplier of the colour, HDR), d0 (/m), H (m), r0 (m), scatter (0..1: in-scatter
//              towards the light), scatterPow, riseFrom (r0 at the start of a blend into this state, optional),
//              clearR (m) / clearK (0..1): W-21h near clear zone — the first clearR metres of a view ray carry only
//              (1 − clearK) of the density (optional, 0) }
//
// W-21h (the user, 2026-11-19: "ködben egyáltalán nem lehet látni"): the misty presets were thinned and got the clear
// zone — the near ground, path, stones and enemies read clearly to 15–25 m, silhouettes to ~40 m (qa/atmos/fogvis.mjs).
// Before: mist 0.08/m (T = 0.20 at 20 m), Z11 evening 0.15/m (T = 0.05 at 20 m).
//   exposure   the composite exposure (W-09 pipeline.params.exposure)
//   lut        the display LUT (assets/luts/<name>.bin, W-09)
//   mist       0..1 amount of the low mist sheets (src/fx/mist.js)
//   maxDistance terrain draw distance in m (null = all; TERV 7.4: the third LOD ring is not drawn in thick fog)
//   glow       ambient tint of the barrow interior (TERV 3.8: the cold green glow, an environment tag, not a light)
//   rain       0..1 the shower of the state (W-35, src/fx/rain.js; optional, 0 — atmos.setRain() overrides it)

/** Seconds of a normal state change (TERV 3.8: fog, light, LUT and soundscape blend together over 20 s). */
export const BLEND_S = 20;
/** The two leaning stones: darkness falls over 1.5 s (TERV 3.2 Z12). */
export const TWO_STONES_S = 1.5;
/** Dawn is a transitional state of 40 s, then morning (TERV 3.8). */
export const DAWN_HOLD_S = 40;
/** The barrow interior / the local Z11 evening fade in and out over this many seconds of real time. */
export const ZONE_FADE_S = 2;

export const STATE_IDS = Object.freeze(['morning', 'noon', 'mist', 'night', 'dawn']);

/** ln 2: the ridge reward (density halves 12 m above the regional floor) sets r0 = 12 - H·LN2. */
const LN2 = Math.LN2;

export const PRESETS = Object.freeze({
  // Reggel (SB-02): the start of the game; after the banishing (through dawn)
  morning: {
    label: 'Reggel',
    sky: { zenith: 0x9fc3e0, horizon: 0xe8eef0, sunGlow: 0.55, stars: 0, moon: 0, clouds: 0.45 },
    light: { color: 0xfff1d6, intensity: 3.0, el: 18, az: 112, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xcfe0f0, ground: 0x5a6a3a, intensity: 0.8 },
    fog: { color: 0xdfe6e8, intensity: 0.55, d0: 0.004, H: 30, r0: 0, scatter: 0.5, scatterPow: 8 },
    exposure: 1.0,
    lut: 'morning',
    mist: 0,
    maxDistance: null,
    glow: null,
  },
  // Dél (SB-04): near the saucer hill
  noon: {
    label: 'Dél',
    sky: { zenith: 0x7fb0dc, horizon: 0xdce8ee, sunGlow: 0.35, stars: 0, moon: 0, clouds: 0.35 },
    light: { color: 0xfff6e6, intensity: 3.4, el: 55, az: 180, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xd6e4f0, ground: 0x6a7040, intensity: 0.9 },
    fog: { color: 0xe6eaea, intensity: 0.6, d0: 0.003, H: 30, r0: 0, scatter: 0.3, scatterPow: 8 },
    exposure: 0.95,
    lut: 'noon',
    mist: 0,
    maxDistance: null,
    glow: null,
  },
  // Ködös délután (SB-05): the trap or entering Z11; 15-25 m visibility, no shadows, diffuse light
  mist: {
    label: 'Ködös délután',
    sky: { zenith: 0xb8bcb9, horizon: 0xc9ccc8, sunGlow: 0.15, stars: 0, moon: 0 },
    light: { color: 0xe8e6dc, intensity: 0.8, el: 62, az: 200, shadow: 0, channel: 'none' },
    hemi: { sky: 0xd0d4d0, ground: 0x4a5440, intensity: 1.2 },
    fog: { color: 0xd6d9d6, intensity: 0.55, d0: 0.04, H: 6, r0: 12 - 6 * LN2, scatter: 0.15, scatterPow: 4, riseFrom: -22, clearR: 10, clearK: 0.7 },
    exposure: 1.1,
    lut: 'mist',
    mist: 0.5, // W-21h: 1 → 0.5, the low sheets walled the view off at 10–20 m
    maxDistance: 128,
    glow: null,
  },
  // Éjszaka (SB-08, SB-22): after the two stones; the moon casts the shadow; in-scatter towards the moon
  // W-21h: the fog colour #1c2228 → #262f38: a slightly lighter backdrop, so dark figures read as silhouettes
  night: {
    label: 'Éjszaka',
    sky: { zenith: 0x0b1020, horizon: 0x1e2734, sunGlow: 0.5, stars: 1, moon: 1, clouds: 0.22 },
    light: { color: 0x9fb2d6, intensity: 0.35, el: 35, az: 150, shadow: 1, channel: 'moon' },
    hemi: { sky: 0x3a4a6a, ground: 0x101410, intensity: 0.25 },
    fog: { color: 0x262f38, intensity: 1.0, d0: 0.03, H: 5, r0: 4, scatter: 1.0, scatterPow: 8, clearR: 8, clearK: 0.6 },
    exposure: 1.6,
    lut: 'night',
    mist: 0.45,
    maxDistance: 192,
    glow: null,
  },
  // Hajnal (transitional, 40 s): after the banishing; the sun low in the east, the fog dissolving
  dawn: {
    label: 'Hajnal',
    sky: { zenith: 0x6f8fb8, horizon: 0xf0c8a0, sunGlow: 0.9, stars: 0.15, moon: 0, clouds: 0.5 },
    light: { color: 0xffe2b8, intensity: 2.2, el: 6, az: 84, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xb8c4d8, ground: 0x4a4a3a, intensity: 0.6 },
    fog: { color: 0xe8d4c0, intensity: 0.75, d0: 0.012, H: 10, r0: 2, scatter: 0.9, scatterPow: 6, clearR: 8, clearK: 0.5 },
    exposure: 1.3,
    lut: 'dawn',
    mist: 0.25,
    maxDistance: null,
    glow: null,
  },
});

/**
 * Local presets blended over the time-of-day state by position or zone (not states of the machine):
 * - mistEvening: Z11 "ködös este" (TERV 3.8: #7c8486, 0.15/m, H 4 m, 8-12 m) while the global state is the mist
 * - barrow: the barrow interior (TERV 3.8 "Halomban"): independent of the time of day
 * - indoor: W-36 the warm interiors of the Shire (a hobbit-hole, an inn, the mill; TERV-2 4.2 M01 "parázs, sötét
 *   fa-burkolat"): no sun, a dim warm ambient, the hearths and lamps carry the light (atmos.setInterior(w, 'indoor'))
 */
export const LOCAL_PRESETS = Object.freeze({
  mistEvening: {
    label: 'Ködös este (Z11)',
    sky: { zenith: 0x4f5659, horizon: 0x5b6266, sunGlow: 0.05, stars: 0, moon: 0 },
    light: { color: 0xa8b0b4, intensity: 0.4, el: 62, az: 200, shadow: 0, channel: 'none' },
    hemi: { sky: 0x8a9498, ground: 0x2a3028, intensity: 0.6 },
    fog: { color: 0x7c8486, intensity: 0.6, d0: 0.065, H: 4, r0: 12 - 4 * LN2, scatter: 0.1, scatterPow: 4, clearR: 10, clearK: 0.7 },
    exposure: 1.2,
    lut: 'mist',
    mist: 0.55, // W-21h: 1 → 0.55
    maxDistance: 96,
    glow: null,
  },
  barrow: {
    label: 'Halomban',
    sky: { zenith: 0x0e1210, horizon: 0x0e1210, sunGlow: 0, stars: 0, moon: 0 },
    light: { color: 0x9fb2d6, intensity: 0, el: 60, az: 180, shadow: 0, channel: 'none' },
    hemi: { sky: 0x2a3a30, ground: 0x0a0c0a, intensity: 0.15 },
    // no height falloff inside (GM 5.2): a huge H
    fog: { color: 0x0e1210, intensity: 1.0, d0: 0.05, H: 1e4, r0: 0, scatter: 0, scatterPow: 8 },
    exposure: 1.8,
    lut: 'barrow',
    mist: 0,
    maxDistance: 64,
    glow: { color: 0x6fcf9a, intensity: 0.6 },
  },
  indoor: {
    label: 'Belső tér (Megye)',
    sky: { zenith: 0x120e0b, horizon: 0x120e0b, sunGlow: 0, stars: 0, moon: 0 },
    light: { color: 0x9fb2d6, intensity: 0, el: 60, az: 180, shadow: 0, channel: 'none' },
    hemi: { sky: 0x8a7258, ground: 0x2e241a, intensity: 0.72 },
    fog: { color: 0x120e0b, intensity: 1.0, d0: 0.01, H: 1e4, r0: 0, scatter: 0, scatterPow: 8 },
    exposure: 1.5,
    lut: 'night',
    mist: 0,
    maxDistance: 48,
    glow: null,
  },
});

/**
 * Trigger geometry of the time-of-day machine (map metres: x east, y north; TERV 3.2 / 3.8). W-20 may tune these with
 * the final layout; the machine reads them at creation.
 */
export const TRIGGERS = Object.freeze({
  // Reggel -> Dél: the player comes within 60 m of the saucer hill's centre (Z08)
  saucer: { at: [300, 290], radius: 60 },
  // -> Ködös délután: entering the misty valley Z11 (y > 300, x < 220), once
  valley: { xMax: 220, yMin: 300 },
  // the two leaning stones (Z12): crossing the 2.2 m gap northwards, in the mist -> night (1.5 s)
  twoStones: { a: [183.9, 445], b: [186.1, 445], margin: 0.4 },
  // the local "ködös este" of Z11: full weight inside, fading over `fade` metres outside
  valleyEvening: { x: [158, 204], y: [306, 444], fade: 22 },
});

/**
 * The lone stone of the saucer and the two leaning stones (TERV 3.2 Z08, Z12): stand-in placement for the key shots
 * until W-14 / W-20b place the real stones (qa/atmos/benchscene.mjs uses these).
 */
export const KEY_SHOTS = Object.freeze({
  // "Felszálló köd" (TERV 3.8: from the rim of Z08 eastwards; GM 5.3/1: 1.6 m high): the east rim, looking out over
  // the downs where the mist rises from the valleys. The lone stone stands behind this camera (inside the bowl).
  risingMist: { at: [331, 287], eye: 1.6, yaw: 112, pitch: -6, fov: 60 },
  // the same rim from the west side across the bowl: the lone stone in the foreground (GM 5.3/1 composition)
  risingMistStone: { at: [283, 291], eye: 1.6, yaw: 88, pitch: -2, fov: 60 },
  // "Két dőlt kő" (GM 5.3/2): evening, the two stones as one dark gate in the fog, the hero's torch
  twoStones: { at: [185, 433.5], eye: 1.7, yaw: 0, pitch: 4, fov: 60 },
});
