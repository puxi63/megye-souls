/* ==== render/shaders/character.glsl.js — the shared character material (TERV 7.5/3, W-03): figbake 2.0 GLBs
   (assets/characters/*.glb) drawn with MeshStandardMaterial + onBeforeCompile. Per vertex: linear paint + baked front
   AO (COLOR_0), roughness / metalness / back-face AO / material ID (_PBR). Per pixel: a detail-texture array indexed
   by the material ID, projected triplanarly in the bind pose (the pattern sticks to the cloth when the body bends),
   faded out by fwidth where a texel gets smaller than a pixel (no shimmer at a distance), adding albedo, roughness and
   bump detail. Uniforms per actor: hit flash (colour + amount, an emissive rim that blooms in the HDR chain) and a
   screen-door dither for the camera fade. One program for every character (customProgramCacheKey).
   W-27a (K-27, more lifelike characters): the detail array at 256² with a C1 (smoothstep) texel interpolation when
   magnified (no blocky bump facets in close-ups); a cheap hemisphere "environment" reflection from the scene's
   HemisphereLight (metal, eyes and wet leather read as such without an env map); a wrap / subsurface term on skin, a
   sheen on cloth; the white burial garb (setGarb, skinned bodies only: the props on the same material keep their
   look); the eyeshine of the wolves (setEyeShine); and prepareCharacter splits each LOD into closed (front faces)
   and open (two-sided sheet) triangles — the back faces of the closed solids are not shaded any more (G5).
   W-33 (stylized characters): in the stylized style the albedo is the figbake style branch's flat colour (`_STY`,
   tools/figbake/lib/stylize.mjs: the palette colour without the paint's washes, sRGB-encoded) and the front AO its
   soft 3-step ramp; the W-27a detail layer is not in the program at all (no array generated, no fetch, no bump), the
   eyeshine is a hard-edged flat disc; the closed / open split, the garb and the hit flash stay. A geometry without
   `_STY` (the weapon props) reads the generic attribute value (a = 1) and keeps its paint. ==== */
import * as THREE from 'three';
import { ACTOR_LIGHT_CODE, updateActorLight } from '../actorlight.js';
import { outlineCharacter, styleActive } from '../style.js';

/** Material IDs written by tools/figbake/lib/bakeglb.mjs (the _PBR.w byte) = the detail array layers. */
export const CHARACTER_MATERIAL_IDS = Object.freeze({ cloth: 0, leather: 1, metal: 2, bone: 3, rust: 4, gold: 5, stone: 6, shroud: 7, skin: 8, hair: 9, plain: 10 });
/** Detail layers in the array (ID 10 'plain' has none: eyes, glass). */
export const DETAIL_LAYERS = 10;
/**
 * Per layer: tile size in metres (bind-pose space), albedo, bump and roughness amplitudes. The defaults suit the
 * figbake characters; createCharacterMaterial({ detailParams }) overrides them.
 */
export const DETAIL_PARAMS = Object.freeze([
  /* cloth   */ { tile: 0.045, albedo: 0.22, bump: 0.55, rough: 0.12 },
  /* leather */ { tile: 0.11, albedo: 0.2, bump: 0.32, rough: 0.3 },
  /* metal   */ { tile: 0.16, albedo: 0.18, bump: 0.25, rough: 0.35 },
  /* bone    */ { tile: 0.12, albedo: 0.25, bump: 0.5, rough: 0.2 },
  /* rust    */ { tile: 0.14, albedo: 0.45, bump: 0.6, rough: 0.25 },
  /* gold    */ { tile: 0.1, albedo: 0.12, bump: 0.25, rough: 0.25 },
  /* stone   */ { tile: 0.3, albedo: 0.3, bump: 0.6, rough: 0.15 },
  /* shroud  */ { tile: 0.06, albedo: 0.2, bump: 0.5, rough: 0.1 },
  /* skin    */ { tile: 0.035, albedo: 0.08, bump: 0.3, rough: 0.15 },
  /* hair    */ { tile: 0.07, albedo: 0.3, bump: 0.6, rough: 0.2 },
]);
/** Detail array size (texels per side); W-27a: 256 (was 128). */
export const DETAIL_SIZE = 256;
/** W-27a A/B (G5): `?chw27=0` draws the characters the pre-W-27a way (128² detail, plain fetches, no hemisphere
    reflection / skin wrap / cloth sheen / eyeshine). A measuring switch only. */
const W27_OFF = typeof location !== 'undefined' && /[?&]chw27=0(&|$)/.test(location.search);
/** W-33 A/B: `?chsty=0` keeps the painted COLOR_0 in the stylized style (the W-30 look) — a measuring switch only. */
const STY_FLAT_OFF = typeof location !== 'undefined' && /[?&]chsty=0(&|$)/.test(location.search);
/** W-27a: the garb kinds of setGarb (the burial garb: bleached linen, gold on the metal fittings — FR I/8). */
export const GARB_KINDS = Object.freeze({ none: 0, shroud: 1 });
/** Character LOD switch distances in metres per quality tier (TERV 7.3; W-13a's quality/charlod.js may override). */
export const CHARACTER_LOD_DISTANCES = Object.freeze({ low: [6, 14], medium: [10, 22], high: [14, 30] });

/* ---- the procedural detail array (generated once on the CPU; a baked KTX2 array can replace it later) ---------- */

/** Periodic value noise on an n-cell lattice (tileable over [0, 1)). */
function makeNoise(seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tab = new Float32Array(256 * 256);
  for (let i = 0; i < tab.length; i++) tab[i] = rnd();
  const at = (x, y, n) => tab[(((y % n) + n) % n) * 256 + (((x % n) + n) % n)];
  const fade = (t) => t * t * (3 - 2 * t);
  return (u, v, n) => {
    const x = u * n;
    const y = v * n;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const a = at(x0, y0, n) + (at(x0 + 1, y0, n) - at(x0, y0, n)) * fx;
    const b = at(x0, y0 + 1, n) + (at(x0 + 1, y0 + 1, n) - at(x0, y0 + 1, n)) * fx;
    return a + (b - a) * fy;
  };
}

function fbm(noise, u, v, base, oct) {
  let s = 0;
  let a = 0.5;
  let n = base;
  let w = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(u, v, n);
    w += a;
    a *= 0.5;
    n *= 2;
  }
  return s / w;
}

/** Tileable cellular distance (Worley F1) on an n-cell lattice. */
function makeCells(seed, n) {
  const noise = makeNoise(seed);
  const pts = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push([(i + noise(i * 0.37, j * 0.61, 64)) / n, (j + noise(i * 0.73 + 0.5, j * 0.29 + 0.5, 64)) / n]);
  return (u, v) => {
    const ci = Math.floor(u * n);
    const cj = Math.floor(v * n);
    let d1 = 9;
    let d2 = 9;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        const p = pts[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
        const px = p[0] + Math.floor(i / n);
        const py = p[1] + Math.floor(j / n);
        const d = Math.hypot(u - px, v - py);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
    }
    return [d1 * n, d2 * n];
  };
}

/**
 * Layer patterns: (u, v) in [0, 1) -> [height, albedo, roughness] in [0, 1] (0.5 = neutral for albedo / roughness).
 * Height drives the bump (screen-space derivative), so only its relief matters.
 */
function layerPatterns() {
  const N = makeNoise(9173);
  const N2 = makeNoise(4441);
  const leatherCells = makeCells(77, 18);
  const stoneCells = makeCells(91, 9);
  const TAU = Math.PI * 2;
  const weave = (u, v, threads, fuzz) => {
    /* plain weave: warp and weft threads crossing over and under, slightly irregular */
    const x = u * threads;
    const y = v * threads;
    const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const warp = Math.sin(fx * Math.PI);
    const weft = Math.sin(fy * Math.PI);
    const jit = fbm(N, u, v, 16, 3);
    const h = over ? 0.55 + 0.45 * warp * (0.6 + 0.4 * weft) : 0.55 + 0.45 * weft * (0.6 + 0.4 * warp);
    return [h * (1 - fuzz) + jit * fuzz, 0.5 + (jit - 0.5) * 0.8 + (over ? 0.04 : -0.04), 0.5 + (jit - 0.5) * 0.5];
  };
  return [
    /* cloth: wool plain weave, 28 threads per tile, fuzzy */
    (u, v) => weave(u, v, 28, 0.35),
    /* leather: pebbled grain cells, creases and scuffs */
    (u, v) => {
      const [d1, d2] = leatherCells(u, v);
      // W-27a: soft rounded pebbles (a dome per cell, a crease at the borders) instead of flat plateaus
      const grain = (1 - Math.min(1, d1 * 1.25) ** 2) * Math.min(1, (d2 - d1) * 4);
      const crease = Math.abs(fbm(N2, u, v * 0.5, 4, 3) - 0.5) * 2;
      const scuff = fbm(N, u, v, 8, 4);
      return [0.25 + 0.55 * grain - 0.35 * Math.max(0, 0.18 - crease) * 4, 0.5 + (scuff - 0.5) * 0.9, 0.5 + (0.5 - scuff) * 0.9];
    },
    /* metal: fine brushing along u plus scratches and small dents */
    (u, v) => {
      const brush = fbm(N, u * 0.05, v, 64, 3);
      const scratch = Math.pow(Math.abs(Math.sin((u * 3 + fbm(N2, u, v, 4, 2) * 2) * TAU * 5)), 60);
      const dent = fbm(N2, u, v, 6, 3);
      return [0.5 + (brush - 0.5) * 0.6 - scratch * 0.4 + (dent - 0.5) * 0.4, 0.5 + (brush - 0.5) * 0.5 - scratch * 0.2, 0.5 + scratch * 0.4 + (dent - 0.5) * 0.3];
    },
    /* bone: porous with hairline cracks */
    (u, v) => {
      const pore = fbm(N, u, v, 32, 2);
      // W-27a: a soft-edged hairline (was a 1-texel binary line: pixel noise in close-ups)
      const crack = Math.max(0, 1 - Math.abs(fbm(N2, u, v, 5, 4) - 0.5) / 0.016) ** 2;
      return [0.6 * pore + 0.4 - crack * 0.5, 0.5 + (pore - 0.5) * 0.6 - crack * 0.3, 0.5 + (0.5 - pore) * 0.4];
    },
    /* rust: blotches, flakes and pits */
    (u, v) => {
      const blot = fbm(N, u, v, 4, 5);
      const pit = fbm(N2, u, v, 48, 2);
      return [blot * 0.7 + pit * 0.3, 0.5 + (blot - 0.5) * 1.3, 0.5 + (blot - 0.5) * 0.8];
    },
    /* gold: soft hammer dents */
    (u, v) => {
      const [d1] = makeCellsCache.gold(u, v);
      return [0.3 + 0.7 * Math.min(1, d1 * 1.4), 0.5 + (fbm(N, u, v, 8, 3) - 0.5) * 0.4, 0.5];
    },
    /* stone: granular with pits */
    (u, v) => {
      const [d1, d2] = stoneCells(u, v);
      const g = fbm(N, u, v, 32, 3);
      return [0.4 * Math.min(1, (d2 - d1) * 3) + 0.6 * g, 0.5 + (g - 0.5) * 0.9, 0.5 + (0.5 - g) * 0.4];
    },
    /* shroud: coarse linen weave with slubs */
    (u, v) => {
      const w = weave(u, v, 20, 0.25);
      const slub = fbm(N2, u * 0.2, v, 16, 2);
      return [w[0] * 0.8 + slub * 0.2, w[1] + (slub - 0.5) * 0.4, w[2]];
    },
    /* skin: pores and fine creases */
    (u, v) => {
      const pore = fbm(N, u, v, 64, 2);
      const fine = fbm(N2, u, v, 12, 3);
      return [0.55 + (fine - 0.5) * 0.5 - Math.max(0, 0.38 - pore) * 1.5, 0.5 + (fine - 0.5) * 0.3, 0.5 + (pore - 0.5) * 0.4];
    },
    /* hair: strands along v */
    (u, v) => {
      const strand = fbm(N, u, v * 0.06, 96, 2);
      const clump = fbm(N2, u, v * 0.2, 12, 2);
      return [strand * 0.7 + clump * 0.3, 0.5 + (strand - 0.5) * 1.0, 0.5 + (0.5 - strand) * 0.5];
    },
  ];
}
const makeCellsCache = { gold: makeCells(55, 7) };

let detailArray = null;
let detailStub = null;

/** W-33: the stylized programs never sample the detail array — a 1×1 stand-in keeps the uniform typed (no 256² bake). */
function getDetailStub() {
  if (detailStub) return detailStub;
  const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, 1);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  t.name = 'character-detail-stub';
  detailStub = t;
  return t;
}

/** W-33 QA: whether the W-27a detail array has been generated on this page. */
export function detailArrayBuilt() {
  return !!detailArray;
}

/** The shared detail DataArrayTexture (RGBA8: height, albedo, roughness, 255), size² × DETAIL_LAYERS, mipmapped. */
export function getDetailArray(size = W27_OFF ? 128 : DETAIL_SIZE) {
  if (detailArray) return detailArray;
  const layers = layerPatterns();
  const data = new Uint8Array(size * size * 4 * DETAIL_LAYERS);
  for (let l = 0; l < DETAIL_LAYERS; l++) {
    const f = layers[l];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const r = f(x / size, y / size);
        const o = ((l * size + y) * size + x) * 4;
        data[o] = Math.max(0, Math.min(255, Math.round(r[0] * 255)));
        data[o + 1] = Math.max(0, Math.min(255, Math.round(r[1] * 255)));
        data[o + 2] = Math.max(0, Math.min(255, Math.round(r[2] * 255)));
        data[o + 3] = 255;
      }
    }
  }
  const t = new THREE.DataArrayTexture(data, size, size, DETAIL_LAYERS);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  t.name = 'character-detail';
  detailArray = t;
  return t;
}

/* ---- the material ------------------------------------------------------------------------------------------------- */

const VERT_PARS = /* glsl */ `
attribute vec4 color;
attribute vec4 aPbr;
varying vec4 vChCol;
varying vec4 vChPbr;
varying vec3 vChBindPos;
varying vec3 vChBindNrm;
varying float vChSkinned;
`;
/* W-33: the style branch's flat colour + ramp AO (stylized programs only) */
const VERT_PARS_STY = /* glsl */ `
attribute vec4 _sty;
varying vec4 vChSty;
`;
const FRAG_PARS_STY = /* glsl */ `
varying vec4 vChSty;
`;

/* W-33: the detail block of the stylized programs — no detail (flat colour + ramp), the same names for the rest */
const DETAIL_STY = [
  'vec3 chDet = vec3(0.5);',
  'float chFade = 0.0;',
  'vec4 chP = vec4(0.0);',
].join('\n');

const FRAG_PARS = /* glsl */ `
varying vec4 vChCol;
varying vec4 vChPbr;
varying vec3 vChBindPos;
varying vec3 vChBindNrm;
varying float vChSkinned;
uniform highp sampler2DArray uChDetail;
uniform vec4 uChDetailP[${DETAIL_LAYERS}];
uniform float uChDetailOn;
uniform vec3 uChHitColor;
uniform float uChHitFlash;
uniform float uChDither;
uniform float uChMetresPerUnit;
/* W-16b actor light (src/render/actorlight.js): the baked environment's ambient cube (+X -X +Y -Y +Z -Z, world,
   linear, multiplied by the albedo like the barrow walls), the Z04 sun shaft (world direction, w = on) — all 0
   outdoors */
uniform vec3 uChEnv[6];
uniform vec4 uChSunDir;
uniform vec3 uChSunCol;
/* W-27a: detail texels per side; the hemisphere reflection's strength; the garb (x: kind, 0 = none); the eyeshine (xyz:
   the +x eye in bind space, w: strength) and its colour */
uniform float uChDetailN;
uniform float uChEnvSpec;
uniform vec4 uChGarb;
uniform vec4 uChEye;
uniform vec3 uChEyeCol;
#define W27_ON ${W27_OFF ? 'false' : 'true'}

/* A detail fetch with explicit gradients. Magnified (sm > 0) the texel position goes through a smoothstep, so the
   bilinear height has a continuous slope inside a texel (iq's "improved texture interpolation"): no blocky facets. */
vec3 chTex(vec2 uv, vec2 gx, vec2 gy, float l, float sm) {
  vec2 p = uv * uChDetailN + 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  f = mix(f, f * f * (3.0 - 2.0 * f), sm);
  ${W27_OFF ? 'return texture(uChDetail, vec3(uv, l)).rgb;' : ''}
  return textureGrad(uChDetail, vec3((i + f - 0.5) / uChDetailN, l), gx, gy).rgb;
}

/* 4x4 Bayer threshold for the screen-door fade */
float chBayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float i = q.x + q.y * 4.0;
  float b = mod(i * 7.0 + floor(i / 4.0) * 5.0, 16.0);
  return (b + 0.5) / 16.0;
}

/* Bump from the screen-space height derivative (three's perturbNormalArb, own name: USE_BUMPMAP is not set). */
vec3 chPerturbNormal(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  /* slivers and edge-on pixels: a tiny det would let the gradient flip the normal (or give NaN, a black pixel) */
  float gl = length(grad);
  float lim = 2.5 * abs(det);
  if (gl > lim) grad *= lim / max(gl, 1e-30);
  vec3 n = abs(det) * surfNorm - grad;
  float nl = dot(n, n);
  return nl > 1e-30 ? n * inversesqrt(nl) : surfNorm;
}
`;

/** Every program of every character material shares this key (one compiled program per variant: skinned, depth …). */
const PROGRAM_KEY = W27_OFF ? 'souls-character-v1-w27off' : 'souls-character-v1';
/* W-30 stylized style (style.js; fixed per page before the first material is made): SOULS_STY_CHAR (the toon stage's
   rim light, the palette pull of the characters), the W-27a detail layer off by default, and its skin wrap, cloth sheen
   and hemisphere reflection left out of the program (flat colour + ramp); the eyeshine and the garb stay. */
const STY_KEY = STY_FLAT_OFF ? ':sty-paint' : ':sty-w33';

/**
 * Creates a character material. One per actor (the uniforms are per material; the compiled program is shared).
 * opts: { detail (DataArrayTexture, default the procedural array), detailParams (array of { tile, albedo, bump,
 * rough } per layer), detailOn (0..1), side (default DoubleSide: the cloaks are open sheets), metresPerUnit (bind-pose
 * units of the geometry, 1 for the GLBs) }.
 * The returned material has `userData.character` = { uniforms, setHitFlash(amount, color?), setDither(fraction) }.
 */
export function createCharacterMaterial(opts = {}) {
  const params = opts.detailParams || DETAIL_PARAMS;
  const sty = styleActive();
  // (W-27a extras: in the program only for the current style)
  const w27x = !W27_OFF && !sty;
  // (W-33: the flat colour of the style branch — stylized programs only)
  const flat = sty && !STY_FLAT_OFF;
  // W-27a: opts.shareWith = another character material: the same uniform objects (hit flash, dither, actor light,
  // garb …) — the closed-part (front-face) twin of prepareCharacter
  const shared = opts.shareWith?.userData?.character;
  const uniforms = shared ? shared.uniforms : {
    uChDetail: { value: opts.detail || (sty ? getDetailStub() : getDetailArray()) },
    uChDetailP: { value: params.map((p) => new THREE.Vector4(1 / p.tile, p.albedo, p.bump, p.rough)) },
    uChDetailOn: { value: opts.detailOn ?? (sty ? 0 : 1) },
    uChHitColor: { value: new THREE.Color(opts.hitColor ?? 0xffe2b0) },
    uChHitFlash: { value: 0 },
    uChDither: { value: 0 },
    uChMetresPerUnit: { value: opts.metresPerUnit ?? 1 },
    uChEnv: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()) },
    uChSunDir: { value: new THREE.Vector4(0, 1, 0, 0) },
    uChSunCol: { value: new THREE.Color(0, 0, 0) },
    uChDetailN: { value: DETAIL_SIZE },
    uChEnvSpec: { value: opts.envSpec ?? 1.0 },
    uChGarb: { value: new THREE.Vector4(0, 0, 0, 0) },
    uChEye: { value: new THREE.Vector4(0, 0, 0, 0) },
    uChEyeCol: { value: new THREE.Color(0.4, 0.8, 0.22) },
  };
  if (!shared) uniforms.uChDetailN.value = uniforms.uChDetail.value.image?.width || DETAIL_SIZE;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: opts.side ?? THREE.DoubleSide });
  m.name = shared ? 'character-closed' : 'character';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}${flat ? VERT_PARS_STY : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvChCol = color;\nvChPbr = aPbr;\nvChBindPos = position;\nvChBindNrm = normal;\n#ifdef USE_SKINNING\nvChSkinned = 1.0;\n#else\nvChSkinned = 0.0;\n#endif${flat ? '\nvChSty = vec4(pow(_sty.rgb, vec3(2.2)), _sty.a);' : ''}`);
    // (W-30: the style define in the shader text, so a material clone keeps it)
    sh.fragmentShader = (sty ? '#define SOULS_STY_CHAR\n' : '') + sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}${flat ? FRAG_PARS_STY : ''}`)
      .replace('#include <clipping_planes_fragment>', [
        '#include <clipping_planes_fragment>',
        'if (uChDither > 0.0 && chBayer(gl_FragCoord.xy) < uChDither) discard;',
        // Material ID and the triplanar detail sample (bind-pose space: the pattern moves with the cloth).
        'float chMat = floor(vChPbr.w * 255.0 + 0.5);',
        // W-27a: the burial garb (skinned bodies only): cloth, leather and shroud become bleached linen (the shroud
        // detail layer), the metal fittings gold; chMatE is the effective material
        'float chGarb = uChGarb.x * vChSkinned;',
        'float chMatE = chMat;',
        'if (chGarb > 0.5) chMatE = chMat < 1.5 || (chMat > 6.5 && chMat < 7.5) ? 7.0 : (chMat > 1.5 && chMat < 2.5 ? 5.0 : chMat);',
        // W-33: the stylized programs carry no detail layer at all
        ...(sty ? [DETAIL_STY] : [
        'vec3 chDet = vec3(0.5);',
        'float chFade = 0.0;',
        'int chL = int(min(chMatE, 9.0));',
        'vec4 chP = uChDetailP[chL];',
        // bind-pose coordinates and their derivatives in uniform control flow (textureGrad below)
        'vec3 chBp = vChBindPos * uChMetresPerUnit * chP.x;',
        'vec3 chDx = dFdx(chBp);',
        'vec3 chDy = dFdy(chBp);',
        // texels per pixel: fade the detail out before it would alias (mipmaps do the rest)
        'float chTpp = length(abs(chDx) + abs(chDy)) * uChDetailN;',
        'if (chMatE < 9.5) {',
        '  chFade = (1.0 - smoothstep(1.2, 3.5, chTpp)) * uChDetailOn;',
        '  if (chFade > 0.001) {',
        '    vec3 chW = pow(abs(normalize(vChBindNrm)), vec3(4.0));',
        '    chW /= (chW.x + chW.y + chW.z);',
        '    float chLf = float(chL);',
        '    float chSm = clamp(1.6 - chTpp * 1.6, 0.0, 1.0);',
        '    chDet = chTex(chBp.zy, chDx.zy, chDy.zy, chLf, chSm) * chW.x',
        '          + chTex(chBp.xz, chDx.xz, chDy.xz, chLf, chSm) * chW.y',
        '          + chTex(chBp.xy, chDx.xy, chDy.xy, chLf, chSm) * chW.z;',
        '    chDet = mix(vec3(0.5), chDet, chFade);',
        '  }',
        '}',
        ]),
      ].join('\n'))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'vec3 chAlb = vChCol.rgb;',
        // W-33: the flat colour while the stylization is on (uSoulsSty[0].x: the uniform A/B switch) and `_STY` exists
        // (a page that never installed the style chunks — a tool page — has no uSoulsSty: the flat colour is simply on)
        flat ? `bool chFlat = ${THREE.ShaderChunk.lights_pars_begin.includes('uSoulsSty') ? 'uSoulsSty[0].x > 0.5 && ' : ''}vChSty.a < 0.998;\nif (chFlat) chAlb = vChSty.rgb;` : 'bool chFlat = false;',
        // garb: the paint's light / dark variation (folds, AO-washed seams) kept on the linen / the gold
        'if (chMatE != chMat) {',
        '  float chLum = clamp(dot(vChCol.rgb, vec3(0.3, 0.59, 0.11)) * 4.0, 0.55, 1.15);',
        '  chAlb = (chMatE > 6.5 ? vec3(0.6, 0.58, 0.52) * (chMat > 0.5 && chMat < 1.5 ? 0.62 : 1.0) : vec3(0.75, 0.52, 0.2)) * chLum;',
        '}',
        'diffuseColor.rgb *= chAlb * (1.0 + (chDet.g - 0.5) * 2.0 * chP.y);',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat chR0 = chMatE != chMat ? (chMatE > 6.5 ? 0.92 : 0.38) : vChPbr.x;\nroughnessFactor = clamp(chR0 + (chDet.b - 0.5) * 2.0 * chP.w, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = chMatE != chMat ? (chMatE > 6.5 ? 0.0 : 1.0) : vChPbr.y;')
      .replace('#include <normal_fragment_maps>', sty ? '#include <normal_fragment_maps>' : [
        '#include <normal_fragment_maps>',
        // derivatives in uniform control flow (chDet is neutral where the detail is off)
        '{',
        '  float chH = chDet.r * chP.z * 0.02;',
        '  vec2 chDh = vec2(dFdx(chH), dFdy(chH));',
        '  if (chFade > 0.001) normal = chPerturbNormal(-vViewPosition, normal, chDh, faceDirection);',
        '}',
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        // hit flash: a warm emissive, strongest at the rim (reads on any background, blooms in the HDR chain)
        'if (uChHitFlash > 0.0) {',
        '  float chRimF = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
        '  totalEmissiveRadiance += uChHitColor * uChHitFlash * (0.3 + 1.4 * chRimF * chRimF);',
        '}',
        // W-27a eyeshine (the wolves): the tapetum glows back towards the viewer, strongest face-on
        'if (W27_ON && uChEye.w > 0.0 && chMat > 9.5) {',
        '  vec3 chEp = vChBindPos;',
        '  chEp.x = abs(chEp.x);',
        '  float chEd = distance(chEp, uChEye.xyz);',
        '  float chNv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
        // W-33 stylized: a flat, hard-edged disc (a touch larger, so it reads from the 3/4 camera at 14 m)
        sty ? '  totalEmissiveRadiance += uChEyeCol * uChEye.w * 0.85 * (1.0 - smoothstep(0.026, 0.031, chEd)) * smoothstep(0.15, 0.3, chNv);'
          : '  totalEmissiveRadiance += uChEyeCol * uChEye.w * (1.0 - smoothstep(0.014, 0.032, chEd)) * chNv * chNv;',
        '}',
      ].join('\n'))
      .replace('#include <lights_fragment_maps>', [
        '#include <lights_fragment_maps>',
        w27x ? '#if 1' : '#if 0',
        // W-27a: a hemisphere "environment" for the specular (the game has no env map): the reflected direction picks
        // the HemisphereLight's sky or ground, blurred towards their mean by the roughness. Radiance = colour / PI
        // (the hemisphere light's irradiance convention); lights_fragment_end weighs it (Fresnel, metalness).
        '#if NUM_HEMI_LIGHTS > 0',
        '{',
        '  vec3 chRv = reflect(-normalize(vViewPosition), normal);',
        '  float chHy = dot(chRv, hemisphereLights[0].direction);',
        '  float chBl = 0.25 + roughnessFactor * 0.9;',
        '  vec3 chHs = mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, smoothstep(-chBl, chBl, chHy));',
        '  radiance += chHs * (RECIPROCAL_PI * uChEnvSpec);',
        '}',
        '#endif',
        // W-27a: skin — the key light wraps past the terminator, reddened (a subsurface look)
        '#if NUM_DIR_LIGHTS > 0',
        'if (chMatE > 7.5 && chMatE < 8.5) {',
        '  float chNl = dot(normal, directionalLights[0].direction);',
        '  float chSss = max((chNl + 0.5) / 1.5, 0.0) - max(chNl, 0.0);',
        '  reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * directionalLights[0].color * (max(chSss, 0.0) * 0.35) * vec3(1.0, 0.5, 0.38);',
        '}',
        '#endif',
        '#endif',
      ].join('\n'))
      .replace('#include <aomap_fragment>', [
        '#include <aomap_fragment>',
        // W-16b: the baked environment (ambient cube) and the sun shaft, before the actor's own AO (0 outdoors)
        ACTOR_LIGHT_CODE ? '{' : '#if 0',
        '  vec3 chNw = inverseTransformDirection(normal, viewMatrix);',
        '  vec3 chN2 = chNw * chNw;',
        '  vec3 chEnv = chN2.x * (chNw.x > 0.0 ? uChEnv[0] : uChEnv[1])',
        '             + chN2.y * (chNw.y > 0.0 ? uChEnv[2] : uChEnv[3])',
        '             + chN2.z * (chNw.z > 0.0 ? uChEnv[4] : uChEnv[5]);',
        '  reflectedLight.indirectDiffuse += material.diffuseColor * chEnv;',
        '  reflectedLight.indirectSpecular += mix(vec3(0.04), diffuseColor.rgb, metalnessFactor) * chEnv * 0.5;',
        '  if (uChSunDir.w > 0.0) reflectedLight.directDiffuse += material.diffuseColor * uChSunCol * (max(dot(chNw, uChSunDir.xyz), 0.0) * uChSunDir.w);',
        ACTOR_LIGHT_CODE ? '}' : '#endif',
        '{',
        // (W-33: the stylized front AO is the style branch's soft ramp)
        `  float chAo = clamp(gl_FrontFacing ? ${flat ? '(chFlat ? vChSty.a : vChCol.a)' : 'vChCol.a'} : vChPbr.z, 0.0, 1.0);`,
        '  reflectedLight.indirectDiffuse *= chAo;',
        '  float chDirect = mix(1.0, chAo, 0.45);',
        '  reflectedLight.directDiffuse *= chDirect;',
        '  reflectedLight.directSpecular *= chDirect;',
        // cloth and other matte surfaces: less specular (the figbake figurines' look)
        '  float chMatt = smoothstep(0.62, 0.9, vChPbr.x);',
        '  reflectedLight.indirectSpecular *= mix(chAo, 0.15 * chAo, chMatt);',
        '  reflectedLight.directSpecular *= mix(1.0, 0.35, chMatt);',
        // W-27a: cloth / linen sheen — the fibres catch the light at grazing angles (a soft bright rim)
        `  if (${w27x ? 'W27_ON' : 'false'} && (chMatE < 0.5 || (chMatE > 6.5 && chMatE < 7.5))) {`,
        '    float chGr = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
        '    float chSh = chGr * chGr * chGr * 0.6;',
        '    reflectedLight.directDiffuse *= 1.0 + chSh;',
        '    reflectedLight.indirectDiffuse *= 1.0 + chSh * 1.5;',
        '  }',
        '}',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => (sty ? PROGRAM_KEY + STY_KEY : PROGRAM_KEY);
  // W-16b: the environment uniforms follow the drawn object (hero, enemy) once per frame
  m.onBeforeRender = (renderer, scene, camera, geometry, object) => updateActorLight(uniforms, object, renderer.info.render.frame);
  if (shared) {
    m.userData.character = shared;
    return m;
  }
  m.userData.character = {
    uniforms,
    /**
     * W-27a: the garb drawn over the skinned body (not over the props on this material): 'shroud' = the white burial
     * garb of the barrow (FR I/8: "clad in white"), null / 'none' = the baked clothes. Returns true.
     */
    setGarb(kind) {
      uniforms.uChGarb.value.x = GARB_KINDS[kind || 'none'] ?? 0;
      return true;
    },
    /** W-27a: eyeshine — strength (0 = off; HDR, ~1–3 at night) and the +x eye point in bind space (metres). */
    setEyeShine(strength, eye) {
      if (eye) uniforms.uChEye.value.set(Math.abs(eye[0]), eye[1], eye[2], strength);
      else uniforms.uChEye.value.w = strength;
      return true;
    },
    /** Hit flash: amount 0..1 (fade it out over ~6-10 frames), optional colour. */
    setHitFlash(amount, color) {
      uniforms.uChHitFlash.value = amount;
      if (color !== undefined) uniforms.uChHitColor.value.set(color);
    },
    /** Screen-door fade: the fraction of pixels discarded (0 = solid, 0.7 = 30 % visible). */
    setDither(fraction) {
      uniforms.uChDither.value = fraction;
    },
  };
  return m;
}

/**
 * W-27a: reorders a LOD's triangles into closed ones first (no vertex with a baked back AO: the solids) and open ones
 * after (the two-sided sheets) with two geometry groups. Idempotent (the clones of an actor share the geometry).
 * Returns false when there is nothing to gain (every triangle open, or no _PBR / index).
 */
function splitBySide(g) {
  if (g.userData.chSplit !== undefined) return g.userData.chSplit;
  const pbr = g.getAttribute('aPbr');
  const idx = g.index;
  if (!pbr || !idx) return (g.userData.chSplit = false);
  const a = idx.array;
  const n = idx.count / 3;
  const open = new Uint8Array(n);
  let nOpen = 0;
  for (let t = 0; t < n; t++) {
    if (pbr.getZ(a[t * 3]) > 0 || pbr.getZ(a[t * 3 + 1]) > 0 || pbr.getZ(a[t * 3 + 2]) > 0) {
      open[t] = 1;
      nOpen++;
    }
  }
  if (nOpen === n) return (g.userData.chSplit = false);
  const out = new a.constructor(a.length);
  let c = 0;
  let o = (n - nOpen) * 3;
  for (let t = 0; t < n; t++) {
    const dst = open[t] ? o : c;
    out[dst] = a[t * 3];
    out[dst + 1] = a[t * 3 + 1];
    out[dst + 2] = a[t * 3 + 2];
    if (open[t]) o += 3;
    else c += 3;
  }
  g.setIndex(new THREE.BufferAttribute(out, 1));
  g.clearGroups();
  g.addGroup(0, c, 0);
  if (nOpen) g.addGroup(c, nOpen * 3, 1);
  g.userData.chSplit = true;
  return true;
}

/**
 * Prepares a loaded figbake GLB (the GLTFLoader result's `scene`) for the game: the shared material on every LOD,
 * the _PBR attribute renamed to aPbr, a padded bounding sphere (animations reach far beyond the bind pose), and
 * handles for the bones, sockets and LODs. opts: { material, quality ('low'|'medium'|'high'), castShadow }.
 * Returns { root, lods: [LOD0, LOD1, LOD2], bones: Map(name -> Bone), sockets: Map, material, meta, setLod(i),
 * updateLod(distanceMetres) }.
 */
export function prepareCharacter(scene, opts = {}) {
  const material = opts.material || createCharacterMaterial();
  // W-27a (G5): the closed solids on a front-face twin of the material, the open sheets (cloaks, hoods: a baked back AO
  // > 0, bakeglb.mjs writes 0 on every closed part) on the material itself — one more draw, far fewer shaded pixels.
  // A family that sets material.side = FrontSide (the barrow-dead) simply draws both groups front-faced.
  let closed = null;
  const splitSides = opts.splitSides ?? true;
  const lods = [];
  const bones = new Map();
  let root = scene;
  scene.traverse((o) => {
    if (o.isBone) bones.set(o.name, o);
    if (o.userData?.figbake) root = o;
    const m = /_LOD(\d)$/.exec(o.name);
    if (o.isSkinnedMesh && m) {
      const g = o.geometry;
      if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
        g.setAttribute('aPbr', g.getAttribute('_pbr'));
        g.deleteAttribute('_pbr');
      }
      o.material = material;
      // (the figbake humanoids only: the wolf (Quaternius) has open single-sided fur tufts and no baked back AO)
      // (W-57: LOD0 only — LOD1 / LOD2 are seen from 10 m and farther, where one two-sided group (one draw, one shadow
      // draw, one outline shell instead of two each) costs less than the hidden back faces it shades)
      if (splitSides && +m[1] === 0 && material.side === THREE.DoubleSide && root.userData?.figbake?.rig === 'humanoid27' && splitBySide(g)) {
        if (!closed) {
          closed = createCharacterMaterial({ shareWith: material, side: THREE.FrontSide });
          const twin = closed;
          material.addEventListener('dispose', () => twin.dispose());
        }
        o.material = [closed, material];
      }
      o.castShadow = opts.castShadow ?? true;
      o.receiveShadow = true;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6);
      o.boundingSphere = g.boundingSphere.clone();
      lods[+m[1]] = o;
    }
  });
  const sockets = new Map(['weapon_r', 'weapon_l', 'sheath_hip', 'sheath_back'].map((n) => [n, bones.get(n)]));
  const meta = root.userData?.figbake || null;
  const dist = CHARACTER_LOD_DISTANCES[opts.quality || 'medium'];
  let current = -1;
  const setLod = (i) => {
    if (i === current) return;
    current = i;
    lods.forEach((m, k) => {
      m.visible = k === i;
    });
  };
  setLod(0);
  // W-30: the stylized style's outline shell under every LOD (a no-op for the current style)
  outlineCharacter(scene);
  return {
    root, lods, bones, sockets, material, meta, setLod,
    get lod() {
      return current;
    },
    /** Picks the LOD for a camera distance (0.5 m hysteresis). */
    updateLod(d) {
      const h = 0.5;
      let i = d < dist[0] ? 0 : d < dist[1] ? 1 : 2;
      if (i > current && d < (current === 0 ? dist[0] : dist[1]) + h) i = current;
      else if (i < current && d > (i === 0 ? dist[0] : dist[1]) - h) i = current;
      setLod(Math.min(i, lods.length - 1));
    },
  };
}
