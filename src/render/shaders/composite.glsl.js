/* ==== The post-processing shaders of the render chain (TERV 7.1, D-26; owned by W-09) ====
   GLSL ES 3.00 sources for RawShaderMaterial (glslVersion GLSL3), all drawn as one full-screen triangle:
   - BLOOM_DOWN: 4 bilinear taps (a 4 × 4 texel tent per output pixel); on the first level the 2 × 2 texels of the
     block (a box: the full-resolution read is the bloom's main cost) with the HDR prefilter (exposure, soft threshold
     1.0, knee) and a Karis average against fireflies.
   - BLOOM_UP: 4 bilinear taps (tent), added onto the next larger level by the blend state (One, One).
   - COMPOSITE: the ONE final pass — upscale of the dynamic-resolution rectangle, optional FXAA ("low" tier) or
     CAS-like sharpening (scale < 1), bloom, exposure, then ONE display LUT, vignette, damage vignette, grain, dither.
   The display LUT (measured on the UHD 630: AgX + sRGB in the shader cost ~1.5 ms of ALU per frame) holds the whole
   HDR → display transform: AgX tone mapping, sRGB encoding and the zone's colour grade, indexed by the log2 of the
   HDR colour (the "shaper", 16.5 EV in 32 steps). Two LUTs blend during a zone transition. The LUTs are baked by
   bakeDisplayLut() below — in tools/lutbake (assets/luts/*.bin) and at run time for the neutral one (src/render/lut.js).
   Every switch is a uniform: no tier compiles a program.
   Sub-rectangles: every source texture may hold valid pixels only in its lower-left part (the dynamic-resolution
   viewport). `uSrcScale` maps the pass's 0..1 to that part, `uSrcMax` clamps the taps inside it.
   This module has no imports: node tools (lutbake, QA) use the JS half directly. ==== */

/** The LUT shaper range (AgX's own log2 range, three.js r186): input EV −12.47393 … +4.026069 → 0 … 1. */
export const LUT_EV_MIN = -12.47393;
export const LUT_EV_MAX = 4.026069;
export const LUT_SIZE = 32;

export const FULLSCREEN_VERT = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The composite's vertex shader: the linear per-pixel terms (scene / bloom uv, vignette vector) as varyings. */
export const COMPOSITE_VERT = /* glsl */ `
precision highp float;
in vec3 position;
uniform vec2 uSceneScale;
uniform vec2 uBloomScale;
uniform vec2 uVigScale;
out vec2 vUv;
out vec2 vScene;
out vec2 vBloom;
out vec2 vVig;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  vScene = vUv * uSceneScale;
  vBloom = vUv * uBloomScale;
  vVig = (vUv - 0.5) * uVigScale;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const BLOOM_DOWN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcScale;   // valid part of the source in uv
uniform vec2 uSrcMax;     // last valid uv (minus half a texel)
uniform vec2 uSrcTexel;   // 1 / source size
uniform float uPrefilter; // 1 on the first level
uniform float uTapOffset; // in source texels: 0.5 on the first level (the 4 texels of the 2 × 2 block, each tap a
                          // texel centre: a Karis-weighted box, a quarter of the texel reads), 1.0 after (a tent)
uniform float uExposure;
uniform float uThreshold;
uniform float uKnee;
in vec2 vUv;
out vec4 fragColor;

vec3 tap(vec2 uv) { return texture(uSrc, min(max(uv, uSrcTexel * 0.5), uSrcMax)).rgb; }

vec3 prefilter(vec3 c) {
  c = min(c * uExposure, vec3(64.0));
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = rq * rq / (4.0 * uKnee + 1e-4);
  return c * (max(rq, br - uThreshold) / max(br, 1e-4));
}

void main() {
  vec2 uv = vUv * uSrcScale;
  vec2 o = uSrcTexel * uTapOffset;
  vec3 c1 = tap(uv + vec2(-o.x, -o.y));
  vec3 c2 = tap(uv + vec2(o.x, -o.y));
  vec3 c3 = tap(uv + vec2(-o.x, o.y));
  vec3 c4 = tap(uv + vec2(o.x, o.y));
  vec3 sum;
  if (uPrefilter > 0.5) {
    c1 = prefilter(c1); c2 = prefilter(c2); c3 = prefilter(c3); c4 = prefilter(c4);
    // Karis average: weight 1 / (1 + luma) per tap keeps single bright pixels from flickering
    const vec3 L = vec3(0.2126, 0.7152, 0.0722);
    float w1 = 1.0 / (1.0 + dot(c1, L));
    float w2 = 1.0 / (1.0 + dot(c2, L));
    float w3 = 1.0 / (1.0 + dot(c3, L));
    float w4 = 1.0 / (1.0 + dot(c4, L));
    sum = (c1 * w1 + c2 * w2 + c3 * w3 + c4 * w4) / (w1 + w2 + w3 + w4);
  } else {
    sum = (c1 + c2 + c3 + c4) * 0.25;
  }
  fragColor = vec4(sum, 1.0);
}`;

export const BLOOM_UP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcScale;
uniform vec2 uSrcMax;
uniform vec2 uSrcTexel;
uniform float uWeight;
in vec2 vUv;
out vec4 fragColor;

vec3 tap(vec2 uv) { return texture(uSrc, min(max(uv, uSrcTexel * 0.5), uSrcMax)).rgb; }

void main() {
  vec2 uv = vUv * uSrcScale;
  vec2 h = uSrcTexel;
  vec3 s = tap(uv + vec2(-h.x, -h.y)) + tap(uv + vec2(h.x, -h.y)) + tap(uv + vec2(-h.x, h.y)) + tap(uv + vec2(h.x, h.y));
  fragColor = vec4(s * (uWeight * 0.25), 1.0);
}`;

export const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
precision highp sampler3D;
uniform sampler2D uScene;
uniform vec2 uSceneScale;
uniform vec2 uSceneMax;
uniform vec2 uSceneTexel;
uniform sampler2D uBloom;
uniform vec2 uBloomScale;
uniform vec2 uBloomMax;
uniform vec2 uBloomTexel;
uniform float uBloomStrength;
uniform sampler3D uLutA;
uniform sampler3D uLutB;
uniform float uLutMix;
uniform float uExposure;
uniform float uVignette;
uniform float uGrain;
uniform float uSharpen;   // 0 = off; CAS-like strength when the image is upscaled
uniform float uFxaa;      // 1 on the "low" tier (no MSAA)
uniform float uDamage;    // 0..1, the red damage vignette
uniform vec3 uDamageColor;
uniform float uDither;
uniform vec2 uNoiseOffset; // per frame, so grain and dither do not stand still
in vec2 vUv;
in vec2 vScene;
in vec2 vBloom;
in vec2 vVig;
out vec4 fragColor;

vec3 tap(vec2 uv) { return texture(uScene, min(max(uv, uSceneTexel * 0.5), uSceneMax)).rgb; }

// --- FXAA (the classic "FXAA 3.11 console" variant, 5 + 4 taps; luma from the tone-compressed HDR colour) ---
float fxLuma(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
vec3 fxaa(vec2 uv) {
  vec2 px = uSceneTexel;
  vec3 m = tap(uv);
  vec3 nw = tap(uv + vec2(-1.0, -1.0) * px);
  vec3 ne = tap(uv + vec2(1.0, -1.0) * px);
  vec3 sw = tap(uv + vec2(-1.0, 1.0) * px);
  vec3 se = tap(uv + vec2(1.0, 1.0) * px);
  float lNW = fxLuma(nw), lNE = fxLuma(ne), lSW = fxLuma(sw), lSE = fxLuma(se), lM = fxLuma(m);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.0312, lMax * 0.125)) return m;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * (0.25 / 8.0), 1.0 / 128.0);
  float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir * rcpMin, vec2(-8.0), vec2(8.0)) * px;
  vec3 a = 0.5 * (tap(uv + dir * (1.0 / 3.0 - 0.5)) + tap(uv + dir * (2.0 / 3.0 - 0.5)));
  vec3 b = a * 0.5 + 0.25 * (tap(uv - dir * 0.5) + tap(uv + dir * 0.5));
  float lB = fxLuma(b);
  return (lB < lMin || lB > lMax) ? a : b;
}

// --- CAS-like sharpening (AMD FidelityFX CAS idea, cross pattern), in tone-compressed space ---
vec3 tcmp(vec3 x) { return x / (1.0 + x); }
vec3 texp(vec3 y) { y = min(y, vec3(0.999)); return y / (1.0 - y); }
vec3 cas(vec2 uv) {
  vec2 px = uSceneTexel;
  vec3 c = tcmp(tap(uv));
  vec3 n = tcmp(tap(uv + vec2(0.0, -px.y)));
  vec3 s = tcmp(tap(uv + vec2(0.0, px.y)));
  vec3 w = tcmp(tap(uv + vec2(-px.x, 0.0)));
  vec3 e = tcmp(tap(uv + vec2(px.x, 0.0)));
  vec3 mn = min(c, min(min(n, s), min(w, e)));
  vec3 mx = max(c, max(max(n, s), max(w, e)));
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  vec3 wgt = amp * (-1.0 / mix(8.0, 5.0, uSharpen));
  vec3 r = (wgt * (n + s + w + e) + c) / (1.0 + 4.0 * wgt);
  return texp(clamp(r, 0.0, 1.0));
}

// interleaved gradient noise (Jimenez 2014): 2 multiply-adds and 2 fract — the hash12 pair cost ~0.25 ms per frame
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec2 uv = vScene;
  vec3 c;
  if (uFxaa > 0.5) c = fxaa(uv);
  else if (uSharpen > 0.0) c = cas(uv);
  else c = tap(uv);

  vec3 bloom = texture(uBloom, min(max(vBloom, uBloomTexel * 0.5), uBloomMax)).rgb;
  c = (c + bloom * uBloomStrength) * uExposure;

  // the shaper: log2 of the HDR colour onto the LUT's 0..1 (AgX's range), then AgX + sRGB + grade in one fetch
  vec3 s = clamp((log2(max(c, vec3(1e-10))) - (${LUT_EV_MIN})) * (1.0 / (${LUT_EV_MAX} - (${LUT_EV_MIN}))), 0.0, 1.0);
  s = s * (${(LUT_SIZE - 1).toFixed(1)} / ${LUT_SIZE.toFixed(1)}) + 0.5 / ${LUT_SIZE.toFixed(1)};
  c = texture(uLutA, s).rgb;
  if (uLutMix > 0.0) c = mix(c, texture(uLutB, s).rgb, uLutMix);

  // vignette: vVig is scaled so that dot(vVig, vVig) = 1 in the corners
  float r2 = dot(vVig, vVig);
  c *= 1.0 - uVignette * smoothstep(0.2, 1.0, r2);
  if (uDamage > 0.0) c = mix(c, uDamageColor, uDamage * smoothstep(0.12, 1.1, r2) * 0.85);

  // film grain and a triangular dither of one 8-bit step against banding (fog, night sky)
  float n1 = ign(gl_FragCoord.xy + uNoiseOffset);
  float n2 = ign(gl_FragCoord.yx + uNoiseOffset.yx + 17.0);
  c += (n1 - 0.5) * uGrain + (n1 + n2 - 1.0) * uDither;
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// ---------------------------------------------------------------------------------------------------------------
// The JS half: the same transform, for baking the display LUTs (tools/lutbake, src/render/lut.js).

const M = (a) => (v) => [a[0] * v[0] + a[3] * v[1] + a[6] * v[2], a[1] * v[0] + a[4] * v[1] + a[7] * v[2], a[2] * v[0] + a[5] * v[1] + a[8] * v[2]];
// column-major like GLSL mat3(col0, col1, col2) (three.js r186 tonemapping_pars_fragment)
const REC2020_TO_SRGB = M([1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187]);
const SRGB_TO_REC2020 = M([0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.088, 0.0433, 0.0113, 0.8956]);
const INSET = M([0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859]);
const OUTSET = M([1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405]);
const agxContrast = (x) => {
  const x2 = x * x;
  const x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
};
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** AgX (three.js r186): linear sRGB HDR → linear sRGB display 0..1. */
export function agxJs(r, g, b) {
  let c = INSET(SRGB_TO_REC2020([r, g, b]));
  c = c.map((x) => clamp01((Math.log2(Math.max(x, 1e-10)) - LUT_EV_MIN) / (LUT_EV_MAX - LUT_EV_MIN)));
  c = OUTSET(c.map(agxContrast));
  c = REC2020_TO_SRGB(c.map((x) => Math.max(0, x) ** 2.2));
  return c.map(clamp01);
}

export const srgbEncodeJs = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** The shaper's inverse: LUT coordinate 0..1 → linear HDR value. */
export const lutInputOf = (s) => 2 ** (LUT_EV_MIN + s * (LUT_EV_MAX - LUT_EV_MIN));

/**
 * Bakes a display LUT: size³ RGBA8 (red fastest, then green, then blue). Each texel: the HDR colour of its shaper
 * coordinate → AgX → sRGB encoding → grade(r, g, b) (sRGB-encoded in and out; identity when omitted).
 */
export function bakeDisplayLut(grade = null, size = LUT_SIZE) {
  const d = new Uint8Array(size * size * size * 4);
  const lin = new Float64Array(size);
  for (let i = 0; i < size; i++) lin[i] = lutInputOf(i / (size - 1));
  let i = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        let c = agxJs(lin[r], lin[g], lin[b]).map(srgbEncodeJs);
        if (grade) c = grade(c[0], c[1], c[2]);
        d[i++] = Math.round(clamp01(c[0]) * 255);
        d[i++] = Math.round(clamp01(c[1]) * 255);
        d[i++] = Math.round(clamp01(c[2]) * 255);
        d[i++] = 255;
      }
    }
  }
  return d;
}
