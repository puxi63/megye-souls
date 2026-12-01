// The fog of the Barrow-downs (TERV 7.1, JK-25; W-12): analytic exponential height fog over a regional fog floor,
// modulated by a 32³ R8 3D noise, with in-scatter towards the sun / moon and the analytic glow of up to two local
// lights (fire, torch). No depth texture: everything comes from the fragment's world position and the camera.
//
// Density at a point p: d0 · S(r), r = p.y − F(p.xz) where F is the regional fog floor (a wide blur of the terrain
// heights — the valley level, a small R16F texture), S(r) = 1 for r ≤ r0, exp(−(r − r0) / H) above. Along the view
// ray r is taken linear between the camera (rc = cam.y − Fc, Fc from the CPU) and the fragment (rp = p.y − F(p)),
// so the optical depth is closed-form: τ = d0 · L · (A(rp) − A(rc)) / (rp − rc), A the antiderivative of S
// (A(r) = min(r − r0, 0) + H·(1 − exp(−max(r − r0, 0) / H))), and S(rc) when rp ≈ rc.
// The 3D noise (world × scale + wind) scales τ by 1 ± noiseAmp: one sample at the fragment, a second at the ray's
// near half (≤ 10 m from the camera) when the fragment is within noiseFar (TERV 7.1: 2 samples, 1 beyond 40 m).
// Colour: col·T + fogColour·(1 − T), fogColour + in-scatter (light colour · max(dot(v, L), 0)^k), plus the local
// light glow ∫ σ·I/dist² along the ray (closest-approach form, two atan).
//
// Everything that varies per frame lives in ONE vec4 array uniform (uSoulsFog) whose value is a shared Float32Array:
// three clones the built-in materials' uniforms per material but keeps typed arrays by reference, so one write per
// frame reaches every material. Layout (FOG_SLOTS below):
//   0  colour.rgb (linear, HDR), d0            6  glow A: world pos.xyz, radius
//   1  H, r0, noiseAmp, noiseScale (1/m)        7  glow A: colour.rgb (linear · strength), on (0/1)
//   2  noise offset.xyz (wind), noiseFar (m)    8  glow B: world pos.xyz, radius
//   3  scatter colour.rgb, scatter power        9  glow B: colour.rgb, on
//   4  dir towards the light.xyz, noise samples 10 floor: origin x, origin z, 1/width, 1/depth
//   5  clear zone: radius (m), strength, -, -  11  Fc (eye floor), fog on (0/1), sky distance, time
//                                              12  fog eye: world pos.xyz, weight (0 = the camera, 1 = the eye)
//
// W-21h near clear zone: the first `radius` metres of every view ray carry only (1 − strength) of the density, so the
// ground, the path and an enemy near the hero stay readable while the distance still fades out (one min + mul).
//
// W-35 fog eye: the 3/4 camera hangs 14–26 m above and behind the hero, so a clear zone measured from the CAMERA ends
// before the ray even reaches the hero, and the optical depth of every ground pixel starts with 14–26 m of fog. With
// slot 12 the optical depth, the clear zone and the height profile are measured from an EYE point instead (the 3/4
// camera's focus over the hero, atmosphere.js setFogEye / the camera rig): the hero's surroundings are as clear as a
// shoulder view's near ground, the distance still fades. The in-scatter direction and the local-light glow stay on the
// camera ray (a glow integrated along the eye ray would light the whole screen around the hero's own torch). Weight 0
// gives the camera exactly (the shoulder camera, the sky).
//
// This module has no three import: node QA uses makeNoise3D() and fogOpticalDepthJs().

export const FOG_VEC4S = 13;
export const FOG_SLOTS = Object.freeze({ colour: 0, shape: 1, noise: 2, scatter: 3, lightDir: 4, glowA: 6, glowB: 8, floor: 10, misc: 11, eye: 12 });
/** Edge of the noise volume in texels (TERV 7.1: 32³ R8). */
export const NOISE_SIZE = 32;

/** The fog functions (fragment side). Needs: cameraPosition (three's prefix), the three uniforms below. */
export const FOG_FUNCS = /* glsl */ `
uniform vec4 uSoulsFog[ ${FOG_VEC4S} ];
uniform highp sampler3D uSoulsNoise;
uniform highp sampler2D uSoulsFloor;

float soulsFogAnti( float r, float r0, float H ) {
  float a = r - r0;
  return min( a, 0.0 ) + H * ( 1.0 - exp( - max( a, 0.0 ) / H ) );
}

/* the point the fog is measured from: the camera, or (W-35, 3/4 camera) the eye over the hero */
vec3 soulsFogEye() {
  return mix( cameraPosition, uSoulsFog[ 12 ].xyz, uSoulsFog[ 12 ].w );
}

/* optical depth from the fog eye to the world point wp (the noise included); L, v: length and direction of that ray */
float soulsFogTau( vec3 wp, float L, vec3 v, float Fp ) {
  vec4 f0 = uSoulsFog[ 0 ];
  vec4 f1 = uSoulsFog[ 1 ];
  vec3 eye = soulsFogEye();
  float rc = eye.y - uSoulsFog[ 11 ].x;
  float rp = wp.y - Fp;
  float dr = rp - rc;
  float avgS = abs( dr ) > 0.05
    ? ( soulsFogAnti( rp, f1.y, f1.x ) - soulsFogAnti( rc, f1.y, f1.x ) ) / dr
    : exp( - max( rc - f1.y, 0.0 ) / f1.x );
  float tau = f0.w * ( L - uSoulsFog[ 5 ].y * min( L, uSoulsFog[ 5 ].x ) ) * avgS;
  if ( f1.z > 0.0 ) {
    vec4 f2 = uSoulsFog[ 2 ];
    float n = textureLod( uSoulsNoise, wp * f1.w + f2.xyz, 0.0 ).r;
    if ( uSoulsFog[ 4 ].w > 1.5 && L < f2.w ) {
      vec3 q = eye + v * min( L * 0.5, 10.0 );
      n = 0.5 * ( n + textureLod( uSoulsNoise, q * f1.w + f2.xyz, 0.0 ).r );
    }
    tau *= 1.0 + f1.z * ( 2.0 * n - 1.0 );
  }
  return tau;
}

/* the fog colour seen along v: base + in-scatter towards the sun / moon */
vec3 soulsFogColour( vec3 v ) {
  vec4 s = uSoulsFog[ 3 ];
  return uSoulsFog[ 0 ].rgb + s.rgb * pow( max( dot( v, uSoulsFog[ 4 ].xyz ), 0.0 ), s.w );
}

/* analytic glow of a point light in the fog along the ray (length L, unit direction v) */
vec3 soulsFogGlow( vec4 gp, vec4 gc, vec3 v, float L, float tau ) {
  vec3 rel = gp.xyz - cameraPosition;
  float t0 = dot( rel, v );
  float d2 = max( dot( rel, rel ) - t0 * t0, 0.09 );
  float d = sqrt( d2 );
  float I = ( atan( ( L - t0 ) / d ) - atan( - t0 / d ) ) / d;
  /* fades out between a quarter radius and the radius of closest approach; attenuated by the fog up to the light */
  float k = 1.0 - smoothstep( 0.25 * gp.w, gp.w, d );
  return gc.rgb * ( I * k * exp( - tau * clamp( t0 / max( L, 1e-3 ), 0.0, 1.0 ) ) );
}

/* the fog at world position wp as two parts: col_fogged = col * T + C (C = in-scattered fog colour + light glow) */
void soulsFogParts( vec3 wp, out float T, out vec3 C ) {
  T = 1.0;
  C = vec3( 0.0 );
  if ( uSoulsFog[ 11 ].y < 0.5 ) return;
  vec3 dv = wp - soulsFogEye();
  float L = length( dv );
  vec4 fl = uSoulsFog[ 10 ];
  float Fp = textureLod( uSoulsFloor, ( wp.xz - fl.xy ) * fl.zw, 0.0 ).r;
  float tau = soulsFogTau( wp, L, dv / max( L, 1e-4 ), Fp );
  T = exp( - tau );
  /* the colour and the glow along the camera ray (the same ray as without the eye) */
  vec3 dc = wp - cameraPosition;
  float Lc = length( dc );
  vec3 v = dc / max( Lc, 1e-4 );
  C = soulsFogColour( v ) * ( 1.0 - T );
  if ( uSoulsFog[ 7 ].w > 0.5 ) {
    float dens = uSoulsFog[ 0 ].w;
    C += dens * soulsFogGlow( uSoulsFog[ 6 ], uSoulsFog[ 7 ], v, Lc, tau );
    if ( uSoulsFog[ 9 ].w > 0.5 ) C += dens * soulsFogGlow( uSoulsFog[ 8 ], uSoulsFog[ 9 ], v, Lc, tau );
  }
}

/* fogs a linear HDR colour at world position wp (per pixel) */
vec3 soulsFog( vec3 col, vec3 wp ) {
  float T;
  vec3 C;
  soulsFogParts( wp, T, C );
  return col * T + C;
}

/* transmittance only (additive effects: flames, sparks) */
float soulsFogT( vec3 wp ) {
  if ( uSoulsFog[ 11 ].y < 0.5 ) return 1.0;
  vec3 dv = wp - soulsFogEye();
  float L = length( dv );
  vec4 fl = uSoulsFog[ 10 ];
  float Fp = textureLod( uSoulsFloor, ( wp.xz - fl.xy ) * fl.zw, 0.0 ).r;
  return exp( - soulsFogTau( wp, L, dv / max( L, 1e-4 ), Fp ) );
}
`;

/**
 * three's fog chunks replaced (src/render/atmosphere.js installs them before the first compile). The built-in materials
 * fog PER VERTEX: the whole integral, the 3 fetches (floor + 2 noise) and the glow run in the vertex shader, the fragment
 * only does col·T + C. Measured on the UHD 630: the per-pixel fog inside the terrain shader cost up to +1.9 ms on the
 * steep G3 view (the large shader falls to SIMD8, NOTES-W11); per vertex it is a few hundredths of that. The terrain's
 * LOD0 grid is 1 m, the characters ~30 k vertices: the fog varies smoothly enough. The sky, the mist sheets and the
 * fires fog per pixel themselves (FOG_FUNCS).
 */
export const FOG_CHUNKS = Object.freeze({
  fog_pars_vertex: /* glsl */ `
#ifdef USE_FOG
  varying float vSoulsFogT;
  varying vec3 vSoulsFogC;
  ${FOG_FUNCS}
#endif`,
  // world position from the view-space position (works for instanced / skinned / the terrain's own vertices)
  fog_vertex: /* glsl */ `
#ifdef USE_FOG
  soulsFogParts( ( ( mvPosition - viewMatrix[ 3 ] ) * viewMatrix ).xyz, vSoulsFogT, vSoulsFogC );
#endif`,
  fog_pars_fragment: /* glsl */ `
#ifdef USE_FOG
  varying float vSoulsFogT;
  varying vec3 vSoulsFogC;
#endif`,
  fog_fragment: /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = gl_FragColor.rgb * vSoulsFogT + vSoulsFogC;
#endif`,
});

/** The per-pixel variant of the chunks (reference / A-B measurement: installAtmosphereChunks({ perPixel: true })). */
export const FOG_CHUNKS_PIXEL = Object.freeze({
  fog_pars_vertex: `#ifdef USE_FOG
  varying vec3 vSoulsWorld;
#endif`,
  fog_vertex: `#ifdef USE_FOG
  vSoulsWorld = ( ( mvPosition - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
#endif`,
  fog_pars_fragment: `#ifdef USE_FOG
  varying vec3 vSoulsWorld;
  ${FOG_FUNCS}
#endif`,
  fog_fragment: `#ifdef USE_FOG
  gl_FragColor.rgb = soulsFog( gl_FragColor.rgb, vSoulsWorld );
#endif`,
});

// ------------------------------------------------------------------------------------------------ JS side (node)

/** The antiderivative of the density profile S (mirror of soulsFogAnti). */
export function fogAntiJs(r, r0, H) {
  const a = r - r0;
  return Math.min(a, 0) + H * (1 - Math.exp(-Math.max(a, 0) / H));
}

/**
 * Optical depth without the noise (mirror of soulsFogTau): cam, p = [x, y, z]; Fc, Fp the floor heights; clearR /
 * clearK the W-21h near clear zone (optional).
 */
export function fogOpticalDepthJs(cam, p, Fc, Fp, { d0, H, r0, clearR = 0, clearK = 0 }) {
  const L0 = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
  const L = L0 - clearK * Math.min(L0, clearR);
  const rc = cam[1] - Fc;
  const rp = p[1] - Fp;
  const dr = rp - rc;
  const avgS = Math.abs(dr) > 0.05 ? (fogAntiJs(rp, r0, H) - fogAntiJs(rc, r0, H)) / dr : Math.exp(-Math.max(rc - r0, 0) / H);
  return d0 * L * avgS;
}

/** Numerical reference: midpoint integration of d0·S(r(t)) with r linear along the ray (the same model). */
export function fogOpticalDepthNumeric(cam, p, Fc, Fp, { d0, H, r0 }, n = 4000) {
  const L = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
  const rc = cam[1] - Fc;
  const rp = p[1] - Fp;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const r = rc + ((i + 0.5) / n) * (rp - rc);
    s += Math.exp(-Math.max(r - r0, 0) / H);
  }
  return d0 * L * (s / n);
}

/** Density profile S(r) (1 below r0, exp falloff above). */
export function fogProfileJs(r, r0, H) {
  return Math.exp(-Math.max(r - r0, 0) / H);
}

/**
 * The regional fog floor (the valley level) over a rectangle of world metres: the terrain sampled every `step` m, a
 * min-filter of radius `minR` m (the floor follows the valleys, not the ridges), then two box blurs of radius `blurR` m
 * (≈ a gaussian). heightNoHole(X, Z) → metres (NaN outside: the nearest valid value is used).
 * Returns { x0, z0, w, h, step, data: Float32Array(w*h) row by row from z0 }.
 */
export function buildFogFloor(heightNoHole, { x0, z0, x1, z1, step = 8, minR = 16, blurR = 20 }) {
  const w = Math.round((x1 - x0) / step) + 1;
  const h = Math.round((z1 - z0) / step) + 1;
  let a = new Float32Array(w * h);
  let lastValid = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let v = heightNoHole(x0 + i * step, z0 + j * step);
      if (!(v === v)) v = lastValid;
      else lastValid = v;
      a[j * w + i] = v;
    }
  }
  const pass = (src, r, op) => {
    const out = new Float32Array(w * h);
    // separable: rows then columns
    const tmp = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        let acc = op === 'min' ? Infinity : 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const ii = Math.min(w - 1, Math.max(0, i + k));
          const v = src[j * w + ii];
          if (op === 'min') acc = Math.min(acc, v);
          else acc += v;
          n++;
        }
        tmp[j * w + i] = op === 'min' ? acc : acc / n;
      }
    }
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        let acc = op === 'min' ? Infinity : 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const jj = Math.min(h - 1, Math.max(0, j + k));
          const v = tmp[jj * w + i];
          if (op === 'min') acc = Math.min(acc, v);
          else acc += v;
          n++;
        }
        out[j * w + i] = op === 'min' ? acc : acc / n;
      }
    }
    return out;
  };
  const rm = Math.max(0, Math.round(minR / step));
  const rb = Math.max(0, Math.round(blurR / step));
  if (rm) a = pass(a, rm, 'min');
  if (rb) {
    a = pass(a, rb, 'avg');
    a = pass(a, rb, 'avg');
  }
  return { x0, z0, w, h, step, data: a };
}

/** Bilinear lookup in a fog floor (clamped at the edges, like the GPU texture). */
export function fogFloorAt(f, X, Z) {
  const fx = Math.min(f.w - 1, Math.max(0, (X - f.x0) / f.step));
  const fz = Math.min(f.h - 1, Math.max(0, (Z - f.z0) / f.step));
  const i = Math.min(f.w - 2, Math.floor(fx));
  const j = Math.min(f.h - 2, Math.floor(fz));
  const tx = fx - i;
  const tz = fz - j;
  const d = f.data;
  const a = d[j * f.w + i] + (d[j * f.w + i + 1] - d[j * f.w + i]) * tx;
  const b = d[(j + 1) * f.w + i] + (d[(j + 1) * f.w + i + 1] - d[(j + 1) * f.w + i]) * tx;
  return a + (b - a) * tz;
}

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The fog noise volume (assets/textures/noise3d.bin): size³ bytes (x fastest, then y, then z), tileable in all three
 * axes. Billowy: inverted Worley (period 4 cells) for the puffs + value-noise fBm (periods 4, 8, 16) for the wisps,
 * normalised to 0..255 with a mean near 128. Deterministic (seeded).
 */
export function makeNoise3D(size = NOISE_SIZE, seed = 1912) {
  const rnd = mulberry32(seed);
  // value lattices
  const lat = (p) => {
    const a = new Float32Array(p * p * p);
    for (let i = 0; i < a.length; i++) a[i] = rnd();
    return { p, a };
  };
  const L4 = lat(4);
  const L8 = lat(8);
  const L16 = lat(16);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const value = ({ p, a }, x, y, z) => {
    // x, y, z in [0, 1)
    const fx = x * p;
    const fy = y * p;
    const fz = z * p;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fade(fx - ix);
    const ty = fade(fy - iy);
    const tz = fade(fz - iz);
    const at = (i, j, k) => a[(((k % p) + p) % p) * p * p + (((j % p) + p) % p) * p + (((i % p) + p) % p)];
    let r = 0;
    for (let dk = 0; dk < 2; dk++) {
      for (let dj = 0; dj < 2; dj++) {
        for (let di = 0; di < 2; di++) {
          const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty) * (dk ? tz : 1 - tz);
          r += w * at(ix + di, iy + dj, iz + dk);
        }
      }
    }
    return r;
  };
  // Worley feature points: one per cell of a 4³ lattice
  const C = 4;
  const pts = [];
  for (let i = 0; i < C * C * C; i++) pts.push([rnd(), rnd(), rnd()]);
  const worley = (x, y, z) => {
    const fx = x * C;
    const fy = y * C;
    const fz = z * C;
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const cz = Math.floor(fz);
    let best = 9;
    for (let dk = -1; dk <= 1; dk++) {
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const i = cx + di;
          const j = cy + dj;
          const k = cz + dk;
          const q = pts[(((k % C) + C) % C) * C * C + (((j % C) + C) % C) * C + (((i % C) + C) % C)];
          const d = Math.hypot(i + q[0] - fx, j + q[1] - fy, k + q[2] - fz);
          if (d < best) best = d;
        }
      }
    }
    return best;
  };
  const raw = new Float32Array(size * size * size);
  let mn = Infinity;
  let mx = -Infinity;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const w = z / size;
        const puffs = 1 - Math.min(1, worley(u, v, w) / 0.9);
        const wisps = 0.5 * value(L4, u, v, w) + 0.3 * value(L8, u, v, w) + 0.2 * value(L16, u, v, w);
        const r = 0.55 * puffs + 0.45 * wisps;
        raw[(z * size + y) * size + x] = r;
        if (r < mn) mn = r;
        if (r > mx) mx = r;
      }
    }
  }
  const out = new Uint8Array(size * size * size);
  for (let i = 0; i < raw.length; i++) out[i] = Math.round(((raw[i] - mn) / (mx - mn)) * 255);
  return out;
}
