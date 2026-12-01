// The atmosphere of an outdoor area (TERV 3.8, 7.1–7.3, 7.6; W-12): time-of-day states blended over 20 s, the
// analytic height fog with 3D noise on EVERY material (terrain, characters, props — three's fog chunks are replaced
// once, before the first compile), the sky, the sun / moon light and its shadow, the hemisphere light, exposure and the
// display LUT, the local lights (fire, torch), the low mist sheets and the fires.
//
//   import { createAtmosphere } from './render/atmosphere.js';
//   const atmos = await createAtmosphere(ctx, { scene, terrain, state: 'morning' });   // BEFORE the warm-up / compile
//   // every render frame, before the scene is drawn (the area's render() — after the camera moved):
//   atmos.update(camera, dtS);
//   atmos.time                         // src/world/time.js: updatePlayer(x, y), trap(), banish(), waitForDawn() …
//   atmos.setInterior(1)               // W-16 zones: inside a barrow (blends to the barrow atmosphere over 2 s)
//   atmos.fires.add({ position, kind }) / atmos.lights.add({ … })   // fire visuals / bare local lights
//   atmos.lights.addReceiver(material, getSphere)                  // a character: its own ≤ 4 lights
//   atmos.mist.addAnchors([[X, Z], …])                            // W-16: barrow feet for the mist sheets
//   atmos.params                       // the blended values of this frame (fog, light, sky, exposure …)
//   atmos.floorAt(X, Z)                // the regional fog floor (valley level, m)
//   atmos.setFogEye({ x, y, z } | null) // W-35: measure the fog from this point (null: auto — the 3/4 camera's focus
//                                      //   while ctx.cameraRig drives the 3/4 mode, else the camera)
//   atmos.water.add({ path, width, level, … })  // W-35: stylized water bodies (src/render/shaders/water.js)
//   atmos.setRain(amount | null, seconds)        // W-35: the shower (null: the state's own `rain`)
//
// Options: { scene, terrain (W-11 loadTerrain result, optional), state, stepTime (default true: update() advances the
// time machine with dtS; false when the simulation steps atmos.time itself), noise (Uint8Array, else
// assets/textures/noise3d.bin) }.
//
// Rules kept: no program changes after the warm-up (states, zones, tiers are uniforms, light intensities, instance
// counts; the shadow "off" goes through the pipeline's own uniform-only switch); no depth texture; the sky is the last
// opaque draw. The fog cost (G6 ≤ 1.0 ms) is measured by qa/atmos/atmos.mjs --gpu --g6.
import * as THREE from 'three';
import { BLEND_S, LOCAL_PRESETS, PRESETS, STATE_IDS, ZONE_FADE_S } from '../data/atmos.js';
import { FOG_FALLBACK, FOG_TIERS } from '../data/quality/fog.js';
import { createFires } from '../fx/fire.js';
import { createMist } from '../fx/mist.js';
import { createRain } from '../fx/rain.js';
import { createTimeOfDay } from '../world/time.js';
import { createLocalLights, hexToLinear, LL_ATTEN, LL_FRAGMENT, LL_PARS, LL_UNIT, LL_VERTEX } from './locallights.js';
import { buildFogFloor, FOG_CHUNKS, FOG_CHUNKS_PIXEL, FOG_FUNCS, FOG_VEC4S, fogFloorAt, makeNoise3D, NOISE_SIZE } from './shaders/fog.glsl.js';
import { createSky } from './sky.js';
import { styleActive } from './style.js';
import { createWater } from './shaders/water.js';

/** Noise scale (1/m: one 32-texel tile per 20 m) and the wind (TERV 3.8: from the north-west, m/s). */
const NOISE_SCALE = 0.05;
const WIND = Object.freeze({ x: 0.85, z: 0.85, up: 0.12 });
/** The sky's fog point (m) and the moon (angular radius, rad; colour). */
const SKY_DISTANCE = 800;
const MOON_RADIUS = 0.028;
const MOON_COLOUR = 0xe8eef8;
/** In-scatter scale of the light colour and the glow scale of the local lights in the fog (tuned on the shots). */
const SCATTER_K = 0.3;
const GLOW_K = 0.07;
/**
 * W-35, the fog eye of the 3/4 camera: the eye sits EYE_LIFT m above the camera focus (about the hero's chest), the
 * switch camera <-> eye blends over EYE_BLEND_S, and the clear zone round the eye is at least EYE_CLEAR (radius m,
 * strength) — the hero's ~15 m fight space readable in the mist, silhouettes to ~30 m (NOTES-W35).
 */
const EYE_LIFT = 0.6;
const EYE_BLEND_S = 0.6;
const EYE_CLEAR = Object.freeze({ r: 12, k: 0.72 });

// ------------------------------------------------------------------------------------------------ shader install

let installed = false;
/** The shared uniform values (one set per page: there is one atmosphere at a time). */
const SHARED = {
  fog: new Float32Array(FOG_VEC4S * 4),
  noise: null,
  floor: null,
};

/**
 * Replaces three's fog chunks with the analytic fog, adds the local-light loop to every lit material and the shared
 * uniforms to every built-in shader. Idempotent. Must run before the first program compiles (atmosphere creation
 * happens in the scene setup, before core.warm()).
 */
export function installAtmosphereChunks({ perPixel = false, lights = true } = {}) {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  for (const [k, v] of Object.entries(perPixel ? FOG_CHUNKS_PIXEL : FOG_CHUNKS)) C[k] = v;
  C.lights_pars_begin = `${C.lights_pars_begin}\n${LL_PARS}\n${LL_ATTEN}`;
  // (lights: false only for an A/B measurement of the loop's cost: ?llchunk=0)
  if (lights) C.lights_fragment_end = `${LL_FRAGMENT}\n${C.lights_fragment_end}`;
  for (const sh of Object.values(THREE.ShaderLib)) {
    if (!sh.uniforms || !sh.fragmentShader) continue;
    if (sh.fragmentShader.includes('#include <fog_pars_fragment>')) {
      // typed arrays and these uniform objects' values stay shared through three's per-material uniform clone
      // (the fog runs in the vertex shader; the vertex chunk is in every shader that has the fragment one)
      sh.uniforms.uSoulsFog = { value: SHARED.fog };
      sh.uniforms.uSoulsNoise = { value: null };
      sh.uniforms.uSoulsFloor = { value: null };
    }
    if (sh.fragmentShader.includes('#include <lights_fragment_end>')) sh.uniforms.uSoulsLL = { value: null };
  }
}

function makeNoiseTexture(data) {
  const t = new THREE.Data3DTexture(data, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  t.format = THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'fog-noise3d';
  t.needsUpdate = true;
  return t;
}

function makeFloorTexture(f) {
  const half = new Uint16Array(f.w * f.h);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f.data[i]);
  const t = new THREE.DataTexture(half, f.w, f.h, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'fog-floor';
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------------------------------------ presets

/** Direction towards a light at elevation el, azimuth az (degrees clockwise from north = -Z). */
export function lightDirection(el, az) {
  const e = (el * Math.PI) / 180;
  const a = (az * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

const lin = (hex, k = 1) => hexToLinear(hex).map((v) => v * k);

/** A preset of src/data/atmos.js in linear numbers. */
export function preparePreset(p) {
  return {
    sky: { zenith: lin(p.sky.zenith), horizon: lin(p.sky.horizon), sunGlow: p.sky.sunGlow, stars: p.sky.stars, moon: p.sky.moon, clouds: p.sky.clouds ?? 0 },
    light: { color: lin(p.light.color), intensity: p.light.intensity, dir: lightDirection(p.light.el, p.light.az), shadow: p.light.shadow, channel: p.light.channel },
    hemi: { sky: lin(p.hemi.sky), ground: lin(p.hemi.ground), intensity: p.hemi.intensity },
    fog: { colour: lin(p.fog.color, p.fog.intensity ?? 1), d0: p.fog.d0, H: p.fog.H, r0: p.fog.r0, scatter: p.fog.scatter, scatterPow: p.fog.scatterPow, riseFrom: p.fog.riseFrom ?? null, clearR: p.fog.clearR ?? 0, clearK: p.fog.clearK ?? 0 },
    exposure: p.exposure,
    lut: p.lut,
    mist: p.mist,
    maxDistance: p.maxDistance == null ? Infinity : p.maxDistance,
    glow: p.glow ? lin(p.glow.color, p.glow.intensity) : [0, 0, 0],
    rain: p.rain ?? 0,
  };
}

/** An empty blend accumulator (same shape as a prepared preset, numbers only). */
function emptyParams() {
  const lightDir = [0, 1, 0];
  return {
    sky: { zenith: [0, 0, 0], horizon: [0, 0, 0], sunGlow: 0, stars: 0, moon: 0, clouds: 0, moonRadius: MOON_RADIUS, moonColor: lin(MOON_COLOUR, 1.6), starBrightness: 1 },
    // light.dir and lightDir are the same array (a blended result can be blended again)
    light: { color: [0, 0, 0], intensity: 0, shadow: 0, channel: 'sun', dir: lightDir },
    lightDir,
    moonDir: [0, 1, 0],
    hemi: { sky: [0, 0, 0], ground: [0, 0, 0], intensity: 0 },
    fog: { colour: [0, 0, 0], d0: 0, H: 0, r0: 0, scatter: 0, scatterPow: 0, clearR: 0, clearK: 0 },
    exposure: 0,
    mist: 0,
    rise: 1,
    maxDistance: Infinity,
    glow: [0, 0, 0],
    rain: 0,
    channels: { sun: 0, moon: 0, none: 0 },
  };
}

const addv = (o, a, w) => {
  o[0] += a[0] * w;
  o[1] += a[1] * w;
  o[2] += a[2] * w;
};

/**
 * Blends prepared presets: list of [preset, weight, r0Override?] → out. Linear in every number (colours in linear
 * space), the light direction as a normalised weighted sum, the draw distance as the largest of the active presets.
 */
export function blendPresets(list, out = emptyParams()) {
  const o = out;
  for (const k of ['zenith', 'horizon']) o.sky[k].fill(0);
  o.sky.sunGlow = o.sky.stars = o.sky.moon = o.sky.clouds = 0;
  o.rain = 0;
  o.light.color.fill(0);
  o.light.intensity = o.light.shadow = 0;
  o.lightDir.fill(0);
  o.hemi.sky.fill(0);
  o.hemi.ground.fill(0);
  o.hemi.intensity = 0;
  o.fog.colour.fill(0);
  o.fog.d0 = o.fog.H = o.fog.r0 = o.fog.scatter = o.fog.scatterPow = o.fog.clearR = o.fog.clearK = 0;
  o.exposure = o.mist = 0;
  o.glow.fill(0);
  o.channels.sun = o.channels.moon = o.channels.none = 0;
  let maxD = 0;
  let inf = false;
  for (const [p, w, r0] of list) {
    if (!(w > 0)) continue;
    addv(o.sky.zenith, p.sky.zenith, w);
    addv(o.sky.horizon, p.sky.horizon, w);
    o.sky.sunGlow += p.sky.sunGlow * w;
    o.sky.stars += p.sky.stars * w;
    o.sky.moon += p.sky.moon * w;
    o.sky.clouds += (p.sky.clouds ?? 0) * w;
    o.rain += (p.rain ?? 0) * w;
    addv(o.light.color, p.light.color, w);
    o.light.intensity += p.light.intensity * w;
    o.light.shadow += p.light.shadow * w;
    addv(o.lightDir, p.light.dir, w * Math.max(0.05, p.light.intensity));
    o.channels[p.light.channel] += w;
    addv(o.hemi.sky, p.hemi.sky, w);
    addv(o.hemi.ground, p.hemi.ground, w);
    o.hemi.intensity += p.hemi.intensity * w;
    addv(o.fog.colour, p.fog.colour, w);
    o.fog.d0 += p.fog.d0 * w;
    o.fog.H += p.fog.H * w;
    o.fog.r0 += (r0 ?? p.fog.r0) * w;
    o.fog.scatter += p.fog.scatter * w;
    o.fog.scatterPow += p.fog.scatterPow * w;
    o.fog.clearR += (p.fog.clearR ?? 0) * w;
    o.fog.clearK += (p.fog.clearK ?? 0) * w;
    o.exposure += p.exposure * w;
    o.mist += p.mist * w;
    addv(o.glow, p.glow, w);
    if (w > 0.01) {
      if (p.maxDistance === Infinity) inf = true;
      else maxD = Math.max(maxD, p.maxDistance);
    }
  }
  const l = Math.hypot(o.lightDir[0], o.lightDir[1], o.lightDir[2]) || 1;
  o.lightDir[0] /= l;
  o.lightDir[1] /= l;
  o.lightDir[2] /= l;
  o.maxDistance = inf ? Infinity : maxD || Infinity;
  o.light.channel = o.channels.sun >= o.channels.moon && o.channels.sun >= o.channels.none ? 'sun' : o.channels.moon >= o.channels.none ? 'moon' : 'none';
  return o;
}

// ------------------------------------------------------------------------------------------------ the atmosphere

/**
 * @param {object} ctx       the game context (core, assets, params, bus)
 * @param {object} o         see the header
 */
export async function createAtmosphere(ctx, o = {}) {
  installAtmosphereChunks({ perPixel: o.fogPerPixel === true || ctx.params?.get?.('fogpx') === '1', lights: ctx.params?.get?.('llchunk') !== '0' });
  const scene = o.scene || ctx.scene;
  const terrain = o.terrain || null;
  const renderer = ctx.renderer || ctx.core?.renderer;

  // --- shared textures and uniforms ---
  let noiseData = o.noise || null;
  if (!noiseData) {
    try {
      noiseData = new Uint8Array(await ctx.assets.bin('assets/textures/noise3d.bin'));
    } catch (e) {
      console.warn(`atmosphere: noise3d.bin not loaded (${e.message}); generating it`);
      noiseData = makeNoise3D();
    }
  }
  if (noiseData.length !== NOISE_SIZE ** 3) throw new Error(`atmosphere: noise3d.bin has ${noiseData.length} bytes, expected ${NOISE_SIZE ** 3}`);
  const noiseTex = makeNoiseTexture(noiseData);

  // the regional fog floor (valley level) from the terrain; flat 0 without one
  let floor;
  if (terrain?.heightfield) {
    const hf = terrain.heightfield;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const t of hf.tiles) {
      x0 = Math.min(x0, t.tx * 64);
      z0 = Math.min(z0, t.tz * 64);
      x1 = Math.max(x1, t.tx * 64 + 64);
      z1 = Math.max(z1, t.tz * 64 + 64);
    }
    floor = buildFogFloor((X, Z) => hf.heightNoHole(X, Z), { x0, z0, x1, z1, step: 8, minR: 16, blurR: 20 });
  } else {
    floor = { x0: -1000, z0: -1000, w: 2, h: 2, step: 2000, data: new Float32Array(4).fill(o.floorHeight ?? 0) };
  }
  const floorTex = makeFloorTexture(floor);
  const floorAt = (X, Z) => fogFloorAt(floor, X, Z);
  SHARED.noise = noiseTex;
  SHARED.floor = floorTex;
  for (const sh of Object.values(THREE.ShaderLib)) {
    if (sh.uniforms?.uSoulsNoise) sh.uniforms.uSoulsNoise.value = noiseTex;
    if (sh.uniforms?.uSoulsFloor) sh.uniforms.uSoulsFloor.value = floorTex;
  }
  const fogArr = SHARED.fog;
  const fogUniforms = { uSoulsFog: { value: fogArr }, uSoulsNoise: { value: noiseTex }, uSoulsFloor: { value: floorTex } };
  // the floor's texel-centred mapping (uv = (X - x0 + step/2) / (w·step))
  fogArr.set([floor.x0 - floor.step / 2, floor.z0 - floor.step / 2, 1 / (floor.w * floor.step), 1 / (floor.h * floor.step)], 40);

  // --- lights ---
  const lights = createLocalLights({ renderer });
  for (const sh of Object.values(THREE.ShaderLib)) if (sh.uniforms && 'uSoulsLL' in sh.uniforms) sh.uniforms.uSoulsLL.value = lights.shared;
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.name = 'sun-moon';
  sun.castShadow = true;
  scene.add(sun);
  scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  hemi.name = 'sky-ground';
  scene.add(hemi);
  // the fog carrier: three switches USE_FOG on for every material with fog: true; the values come from uSoulsFog
  scene.fog = new THREE.Fog(0xffffff, 1, 1000);
  scene.background = null;

  // --- sky, mist, fires ---
  const sky = createSky(THREE, { fogUniforms, stylized: o.stylized ?? styleActive() });
  scene.add(sky.mesh);
  const heightAt = terrain ? (X, Z) => terrain.heightfield.heightNoHole(X, Z) : () => o.floorHeight ?? 0;
  const mist = createMist(THREE, { fogUniforms, heightAt, floorAt });
  scene.add(mist.mesh);
  const fires = createFires(THREE, { lights, fogUniforms, fogFuncs: FOG_FUNCS });
  scene.add(fires.mesh);
  // W-35: the stylized water bodies (one draw each) and the rain (one draw for the shower)
  const water = createWater(THREE, { fogUniforms, fogFuncs: FOG_FUNCS, heightAt: terrain ? (X, Z) => terrain.heightfield.heightNoHole(X, Z) : () => NaN });
  scene.add(water.group);
  const rain = createRain(THREE, { fogUniforms, fogFuncs: FOG_FUNCS, heightAt });
  scene.add(rain.mesh);

  // --- the terrain: per-vertex local light beyond ~20 m (TERV 7.1), its own light selection ---
  if (terrain && o.terrainLights !== false && ctx.params?.get?.('ll') !== '0') {
    terrain.addShaderPatch((shader) => {
      shader.uniforms.uSoulsLL = { value: lights.terrain };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${LL_PARS}\n${LL_ATTEN}\nvarying vec3 vSoulsLLVert;`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${LL_VERTEX}`);
      shader.fragmentShader = `#define SOULS_LL_VERTEX\nvarying vec3 vSoulsLLVert;\n${shader.fragmentShader}`;
    });
  }

  // --- the state machine ---
  const time = o.time || createTimeOfDay({ state: o.state || 'morning', bus: ctx.bus });
  const prepared = Object.fromEntries(STATE_IDS.map((s) => [s, preparePreset(PRESETS[s])]));
  const local = { mistEvening: preparePreset(LOCAL_PRESETS.mistEvening), barrow: preparePreset(LOCAL_PRESETS.barrow), indoor: preparePreset(LOCAL_PRESETS.indoor) };
  // W-36: which local preset an interior blends to (setInterior(w, preset)); the barrow by default (W-16)
  let interiorPreset = 'barrow';
  const moonDir = lightDirection(PRESETS.night.light.el, PRESETS.night.light.az);

  // --- quality ---
  let fogTier = FOG_TIERS.medium;
  let fallback = false;
  let quality = null;
  let pipeline = null;
  let shadowsOff = false;
  let lutWant = null;
  let lutSeconds = 0;
  let fogEnabled = true;
  let interiorTarget = 0;
  let interior = 0;
  let rainCover = 0; // W-68
  let clock = 0;
  const noiseOffset = [0, 0, 0];
  let lastMaxD = -1;
  let lastChannel = null;
  const listA = [];
  const listB = [];
  const pState = emptyParams();
  const pZone = emptyParams();
  const params = emptyParams();
  const stats = { state: time.state, weights: time.weights, interior: 0, zone: 0, sheets: 0, fires: 0, lights: lights.stats, shadowsOff: false, lut: null, maxDistance: Infinity, updateMs: 0, Fc: 0 };
  const camPos = new THREE.Vector3();
  const dirV = new THREE.Vector3();
  // W-35 fog eye, rain
  let eyeOverride = null;
  let eyeW = 0;
  const eyePos = new THREE.Vector3();
  const eyeNow = new THREE.Vector3();
  let rainOverride = null;
  let rainSeconds = 0;
  let rainLast = -1;
  const rainLight = [1, 1, 1];
  const rainEyeC = { x: 0, y: 0, z: 0 };
  const fwdV = new THREE.Vector3();

  function applyTier() {
    fogTier = quality ? quality.pick(FOG_TIERS) : FOG_TIERS.medium;
    shadowsOff = null; // re-evaluate the shadow switch after the pipeline applied its own tier
  }

  /** Lazily connects to the W-09 pipeline (it is installed after the scene setup in main.js). */
  function connect() {
    const P = ctx.core?.pipeline;
    if (!P || P.kind !== 'w09' || pipeline === P) return;
    pipeline = P;
    pipeline.shadows.attach(sun);
    quality = pipeline.quality;
    quality.onChange(applyTier);
    applyTier();
    pipeline.lut.preload(['morning', 'noon', 'mist', 'night', 'dawn', 'barrow']).catch((e) => console.warn('atmosphere: LUT preload', e));
    lutWant = null;
  }

  // a state change: the LUT follows over the same seconds (TERV 3.8: fog, light and LUT blend together)
  time.onChange((ev) => {
    lutSeconds = ev.seconds;
    lutWant = null;
  });

  function blendNow(dtS) {
    const w = time.weights;
    listA.length = 0;
    for (const s of STATE_IDS) {
      const p = prepared[s];
      // a rising fog: r0 climbs from riseFrom while this state is the blend target (the "Felszálló köd")
      const r0 = p.fog.riseFrom != null && time.state === s && time.blending ? p.fog.riseFrom + (p.fog.r0 - p.fog.riseFrom) * w[s] : undefined;
      listA.push([p, w[s], r0]);
    }
    blendPresets(listA, pState);
    // while it rises, the fog takes its own (thin) layer shape early: a linear H blend would spread the new density
    // evenly over the hills instead of filling the valleys first
    const rising = prepared[time.state].fog.riseFrom != null && time.blending;
    if (rising) {
      const a = Math.min(1, w[time.state] / 0.25);
      pState.fog.H = pState.fog.H * (1 - a) + prepared[time.state].fog.H * a;
    }
    params.rise = rising ? w[time.state] : 1;
    // the local "ködös este" of Z11 over the mist (by position), then the barrow interior (by zone, smoothed)
    const wz = Math.min(1, time.local.valleyEvening * w.mist);
    const k = dtS > 0 ? Math.min(1, dtS / ZONE_FADE_S) : 1;
    interior += Math.sign(interiorTarget - interior) * Math.min(Math.abs(interiorTarget - interior), k);
    listB.length = 0;
    listB.push([pState, 1 - wz], [local.mistEvening, wz]);
    blendPresets(listB, pZone);
    listB.length = 0;
    listB.push([pZone, 1 - interior], [local[interiorPreset], interior]);
    blendPresets(listB, params);
    params.light.channel = interior > 0.5 ? 'none' : pZone.light.channel;
    params.moonDir.splice(0, 3, ...moonDir);
    stats.zone = wz;
    stats.interior = interior;
  }

  /** The LUT of the moment: the barrow inside, else the logical state's. */
  function lutTarget() {
    return interior > 0.5 || interiorTarget > 0.5 ? LOCAL_PRESETS[interiorPreset].lut : PRESETS[time.state].lut;
  }

  const api = {
    time,
    lights,
    fires,
    mist,
    sky,
    water,
    rain,
    sun,
    hemi,
    params,
    stats,
    uniforms: fogUniforms,
    floor,
    floorAt,
    noiseTexture: noiseTex,
    floorTexture: floorTex,
    /**
     * Inside a barrow (W-16 zones): 0 outside … 1 inside; blends over 2 s. W-36: `preset` picks the local preset of
     * the interior ('barrow' — the default — or 'indoor', the warm Shire interiors); it changes only with w > 0.
     */
    setInterior(w, preset = null) {
      interiorTarget = Math.max(0, Math.min(1, w));
      if (preset && local[preset] && preset !== 'mistEvening' && interiorTarget > 0) interiorPreset = preset;
    },
    /** W-36: the local preset the interior blends to. */
    get interiorPreset() {
      return interiorPreset;
    },
    /** QA / load: a state at once (seconds = 0) or over seconds. */
    setState(id, seconds = 0) {
      time.set(id, seconds);
      if (seconds === 0) lutSeconds = 0;
    },
    /**
     * W-42: replaces the preset of a state slot (an area's story moods: the Shire's Alkony, Éj II, Ködös alkony …).
     * Call it while the slot's weight is ~0 (no pop); the page's PRESETS entry follows (the LUT is read from it).
     */
    setPreset(id, p) {
      if (!prepared[id] || !p) return false;
      Object.assign(PRESETS[id], p);
      prepared[id] = preparePreset(PRESETS[id]);
      return true;
    },
    /** The G6 fallback of TERV 8.4 (sheets 12 -> 8, one noise sample). */
    setFallback(on) {
      fallback = !!on;
    },
    /**
     * W-35: the point the fog is measured from ({ x, y, z } world, e.g. the 3/4 camera's focus over the hero; snap: true
     * skips the blend); null = auto (the camera rig's 3/4 focus while it drives the 3/4 mode, else the camera).
     */
    setFogEye(p) {
      eyeOverride = p ? { x: p.x, y: p.y, z: p.z } : null;
      if (p && p.snap) eyeW = 1;
    },
    /** W-35: the fog eye of this frame ({ x, y, z, w }; w = 0: the camera). */
    get fogEye() {
      return { x: eyeNow.x, y: eyeNow.y, z: eyeNow.z, w: eyeW };
    },
    /** W-35: the shower 0..1 over `seconds` (null: back to the state's own `rain`). */
    setRain(amount, seconds = 0) {
      rainOverride = amount == null ? null : Math.max(0, Math.min(1, amount));
      rainSeconds = seconds;
      rainLast = -1;
    },
    /** QA: the fog on / off as a uniform (no program change). */
    setFogEnabled(on) {
      fogEnabled = !!on;
    },
    get fogTier() {
      return fallback ? { ...fogTier, sheets: Math.min(fogTier.sheets, FOG_FALLBACK.sheets), noiseSamples: FOG_FALLBACK.noiseSamples } : fogTier;
    },
    /**
     * Once per render frame, after the camera moved and before the scene is drawn. dtS: real seconds since the last
     * frame (the blend clock when stepTime is on; the wind, flicker and mist always).
     */
    update(camera, dtS = 1 / 60) {
      const t0 = performance.now();
      connect();
      clock += dtS;
      if (o.stepTime !== false) time.step(dtS);
      blendNow(dtS);
      const p = params;
      const tier = api.fogTier;
      camera.updateMatrixWorld();
      camera.getWorldPosition(camPos);
      // W-35: the fog eye (the 3/4 camera measures the fog from the hero, not from 14-26 m above him)
      let eyeT = eyeOverride;
      if (!eyeT && o.autoEye !== false) {
        const rig = ctx.cameraRig;
        if (rig && rig.driver === '34' && rig.topdown?.focus) eyeT = rig.topdown.focus;
      }
      if (eyeT) eyePos.set(eyeT.x, eyeT.y + EYE_LIFT, eyeT.z);
      const eyeWant = eyeT ? 1 : 0;
      const eyeK = dtS > 0 ? Math.min(1, dtS / EYE_BLEND_S) : 1;
      eyeW += Math.sign(eyeWant - eyeW) * Math.min(Math.abs(eyeWant - eyeW), eyeK);
      eyeNow.copy(camPos).lerp(eyePos, eyeW);
      const Fc = floorAt(eyeNow.x, eyeNow.z);
      stats.Fc = Fc;
      stats.eyeW = eyeW;

      // fog uniforms
      noiseOffset[0] -= WIND.x * NOISE_SCALE * dtS;
      noiseOffset[1] -= WIND.up * NOISE_SCALE * dtS;
      noiseOffset[2] -= WIND.z * NOISE_SCALE * dtS;
      for (let i = 0; i < 3; i++) noiseOffset[i] -= Math.floor(noiseOffset[i]);
      const f = fogArr;
      f[0] = p.fog.colour[0];
      f[1] = p.fog.colour[1];
      f[2] = p.fog.colour[2];
      f[3] = p.fog.d0;
      f[4] = Math.max(0.5, p.fog.H);
      f[5] = p.fog.r0;
      f[6] = tier.noise ? tier.noiseAmp : 0;
      f[7] = NOISE_SCALE;
      f[8] = noiseOffset[0];
      f[9] = noiseOffset[1];
      f[10] = noiseOffset[2];
      f[11] = tier.noiseFar;
      const sk = p.fog.scatter * SCATTER_K * p.light.intensity;
      f[12] = p.light.color[0] * sk;
      f[13] = p.light.color[1] * sk;
      f[14] = p.light.color[2] * sk;
      f[15] = Math.max(1, p.fog.scatterPow);
      f[16] = p.lightDir[0];
      f[17] = p.lightDir[1];
      f[18] = p.lightDir[2];
      f[19] = tier.noiseSamples;
      // W-21h: the near clear zone (W-35: round the eye at least EYE_CLEAR)
      f[20] = p.fog.clearR + (Math.max(p.fog.clearR, EYE_CLEAR.r) - p.fog.clearR) * eyeW;
      f[21] = p.fog.clearK + (Math.max(p.fog.clearK, EYE_CLEAR.k) - p.fog.clearK) * eyeW;
      f[48] = eyePos.x;
      f[49] = eyePos.y;
      f[50] = eyePos.z;
      f[51] = eyeW;
      // glow of up to two local lights in the fog (filled after the light update below)
      f[44] = Fc;
      f[45] = fogEnabled ? 1 : 0;
      f[46] = SKY_DISTANCE;
      f[47] = clock;

      // sun / moon, hemisphere, glow tint of the barrow
      sun.color.setRGB(p.light.color[0], p.light.color[1], p.light.color[2], THREE.LinearSRGBColorSpace);
      sun.intensity = p.light.intensity;
      sun.shadow.intensity = Math.min(1, Math.max(0, p.light.shadow));
      dirV.set(p.lightDir[0], p.lightDir[1], p.lightDir[2]);
      hemi.color.setRGB(p.hemi.sky[0] + p.glow[0], p.hemi.sky[1] + p.glow[1], p.hemi.sky[2] + p.glow[2], THREE.LinearSRGBColorSpace);
      hemi.groundColor.setRGB(p.hemi.ground[0] + p.glow[0] * 0.5, p.hemi.ground[1] + p.glow[1] * 0.5, p.hemi.ground[2] + p.glow[2] * 0.5, THREE.LinearSRGBColorSpace);
      hemi.intensity = p.hemi.intensity;
      if (pipeline) {
        pipeline.shadows.setDirection(dirV);
        pipeline.params.exposure = p.exposure;
        // the dynamic shadow map is not drawn while the state has no shadow (mist, interior): the pipeline's own
        // uniform-only switch (W-09); back to the tier's setting when the shadow returns
        const off = p.light.shadow < 0.01;
        if (off !== shadowsOff) {
          shadowsOff = off;
          const ts = quality.tier.shadow;
          pipeline.shadows.setTier(off ? { ...ts, on: false } : ts);
        }
        const lt = lutTarget();
        if (lt !== lutWant) {
          lutWant = lt;
          pipeline.lut.set(lt, interior > 0 && interior < 1 ? ZONE_FADE_S : lutSeconds).catch((e) => console.warn('atmosphere: LUT', e));
          lutSeconds = BLEND_S;
        }
        stats.lut = pipeline.lut.current;
      } else {
        sun.position.copy(dirV).multiplyScalar(100).add(camPos);
        sun.target.position.copy(camPos);
        sun.updateMatrixWorld();
        sun.target.updateMatrixWorld();
      }
      stats.shadowsOff = !!shadowsOff;
      if (terrain) {
        if (p.maxDistance !== lastMaxD) {
          lastMaxD = p.maxDistance;
          terrain.setMaxDistance(p.maxDistance);
        }
        if (p.light.channel !== lastChannel) {
          lastChannel = p.light.channel;
          terrain.setShadowChannel(lastChannel);
        }
      }
      stats.maxDistance = p.maxDistance;

      // local lights, then the fog glow of the most important ones (W-68: the night weight softens their falloff)
      lights.setNight((time.weights.night || 0) * (1 - interior));
      fires.update(camera, clock);
      lights.update(camera, clock);
      const nGlow = Math.min(tier.glowLights, lights.glow.length);
      for (let i = 0; i < 2; i++) {
        const o4 = 24 + i * 8;
        if (i < nGlow) {
          const l = lights.glow[i];
          const k = l.intensity * l.f * l.glow * LL_UNIT * GLOW_K * Math.sqrt(0.05 / Math.max(0.003, p.fog.d0));
          f[o4] = l.x;
          f[o4 + 1] = l.y;
          f[o4 + 2] = l.z;
          f[o4 + 3] = l.radius;
          f[o4 + 4] = l.color[0] * k;
          f[o4 + 5] = l.color[1] * k;
          f[o4 + 6] = l.color[2] * k;
          f[o4 + 7] = 1;
        } else f[o4 + 7] = 0;
      }

      // sky and mist
      sky.update(camera, p, clock);
      mist.update(camera, {
        amount: fogEnabled ? p.mist : 0,
        rise: (p.rise - 1) * 3,
        colour: [p.fog.colour[0] * 1.08, p.fog.colour[1] * 1.08, p.fog.colour[2] * 1.08],
        count: tier.sheets,
        timeS: clock,
        dtS,
        eye: eyeW > 0 ? eyePos : null,
        eyeW,
      });
      // W-35: water and rain (the light of the moment: ambient + sun)
      water.update(p, clock);
      const rainWant = rainOverride ?? p.rain;
      if (rainWant !== rainLast) {
        rain.setAmount(rainWant, rainOverride != null ? rainSeconds : 0);
        rainLast = rainWant;
      }
      const sunCos = Math.max(0, p.lightDir[1]);
      for (let i = 0; i < 3; i++) rainLight[i] = ((p.hemi.sky[i] * p.hemi.intensity + p.light.color[i] * p.light.intensity * sunCos * 0.5) / Math.PI) * 1.6;
      let rainEye = eyeW > 0.5 ? eyePos : null;
      if (!rainEye) {
        // the shoulder camera: the box a few metres ahead of the camera, round its height
        camera.getWorldDirection(fwdV);
        fwdV.y = 0;
        if (fwdV.lengthSq() < 1e-6) fwdV.set(0, 0, -1);
        fwdV.normalize();
        rainEyeC.x = camPos.x + fwdV.x * 6;
        rainEyeC.y = camPos.y - 1;
        rainEyeC.z = camPos.z + fwdV.z * 6;
        rainEye = rainEyeC;
      }
      // W-68: no rain under a roof — the interior blend (the Shire's hobbit-holes / inns, the road's cave) and the 3/4
      // camera's interior volume (the road's cellar, any roofed room the camera cuts open), eased over 0.4 s
      const vol = ctx.cameraRig?.topdown?.volume;
      const coverWant = Math.max(interiorTarget, interior, vol && vol.kind === 'interior' ? 1 : 0);
      rainCover += Math.sign(coverWant - rainCover) * Math.min(Math.abs(coverWant - rainCover), dtS > 0 ? dtS / 0.4 : 1);
      stats.rainCover = rainCover;
      rain.update(camera, { eye: rainEye, timeS: clock, dtS, light: rainLight, cover: rainCover });
      stats.state = time.state;
      stats.sheets = mist.stats.drawn;
      stats.fires = fires.stats.lit;
      stats.updateMs = performance.now() - t0;
    },
    dispose() {
      scene.remove(sun, sun.target, hemi, sky.mesh, mist.mesh, fires.mesh, water.group, rain.mesh);
      water.dispose();
      rain.dispose();
      scene.fog = null;
      sky.dispose();
      mist.dispose();
      fires.dispose();
      noiseTex.dispose();
      floorTex.dispose();
    },
  };
  return api;
}
