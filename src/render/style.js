// The look of the game (W-30): `current` (the photo-textured W-28 world + the W-27a character material) or `stylized`
// (the low-poly / soft toon direction the user chose after W-STY and W-PROTO, TERV-2 D2-01). The style is chosen ONCE
// per page load, before any program compiles; inside the stylized style a uniform flag (uSoulsSty[0].x) turns the
// stylization off and on without a recompile (QA, the proto page's comparison).
//
//   ?style=stylized | ?style=current        the page's choice (wins)
//   settings.style.look                     the stored choice (localStorage, read before the boot) — W-37: only when the
//                                           player chose it (settings.style.chosen, the „Látvány” row of the graphics
//                                           tab); a value persisted as a mere default before W-37 does not count
//   the area's default (W-37)               src/areas/registry.js areaLook(): the campaign areas (and the title page)
//                                           'stylized', the old Barrow-downs slice and the sandbox / bench pages 'current'
//   DEFAULT_STYLE                           'stylized' since W-37 (the campaign look)
//
// What the stylized style does (all before the warm-up, so nothing compiles during play):
//   - installStyle(): the albedo + toon stage into three's ShaderChunk (shaders/style.glsl.js) and the shared uniform
//     block uSoulsSty into every built-in ShaderLib entry (one Float32Array, shared by every material's uniform clone);
//   - the character material (character.glsl.js) gets SOULS_STY_CHAR (rim light; the W-27a detail layer and its
//     skin / cloth / hemisphere extras off), the terrain SOULS_STY_TERRAIN (lighter facets);
//   - prepareScene() (core.warm, before compiling): an outline shell under every character mesh, the grass reduced to
//     its tussocks (palette-pulled), the stand-ins that compile every outline variant;
//   - afterWarm(): the photo detail textures (W-28: terrain, stones, barrow kit) clamped to a high mip level
//     (TEXTURE_MIN_LOD — a sampler state, no program): the surface keeps only its area colour;
//   - the display LUTs come from assets/luts/stylized/ (tools/lutbake: the zone grade + the stylized split tone);
//   - frame(): the palette of the moment (from the LUT state, blended), the rim colour against the hemisphere light,
//     the outline width; a slow scan adds outlines to character meshes created after the warm-up (no new program).
import * as THREE from 'three';
import { areaLook, pageArea } from '../areas/registry.js';
import { STY_ALBEDO, STY_GRASS_PARS, STY_GRASS_POST, STY_HULL_FRAG, STY_HULL_FRAG_PARS, STY_HULL_PROJECT, STY_HULL_VERT, STY_HULL_VERT_PARS, STY_PARS, STY_TOON, STY_VEC4S } from './shaders/style.glsl.js';

export const STYLE_IDS = Object.freeze(['current', 'stylized']);
/** The default look of the campaign (W-37: flipped from 'current'; per page: src/areas/registry.js areaLook). */
export const DEFAULT_STYLE = 'stylized';
/** The settings section / key that stores the player's choice (additive: old settings → DEFAULT_STYLE). */
export const STYLE_SETTINGS = Object.freeze({ section: 'style', key: 'look' });
const SETTINGS_KEY = 'kozepfold-souls-settings-v1';

/**
 * Look parameters (live: window.__style.params on QA pages). Tuned on the 7 W-STY views and the Shire prototype.
 * W-30 against W-STY: a little more saturation / contrast by day (the W-PROTO note: "the daytime image is a bit washed
 * out"), a slightly lower day ambient, a wider outline (it now also runs round the cloaks).
 */
export const STYLE_PARAMS = {
  sat: 0.84, //          albedo saturation
  levels: 5, //          albedo posterization levels (in sqrt luminance)
  pullEnv: 0.22, //      pull of the world albedo towards the palette
  pullChar: 0.13, //     ... of the characters
  liftChar: 1.0, //     W-37: the dark character albedos × (1 + liftChar), fading out by luminance 0.3 (the user, after
  //                     W-33: dark-clothed figures "a little" lighter in the 3/4 view; 0 = the W-33 look)
  pullTerrain: 0.05, //  ... of the terrain (W-35: 0.22 washed the Shire hilltops out towards the day palette's cream;
  //                     the low-poly terrain's colours are the palette already)
  bandsPerStop: 1.0, //  light bands per stop of direct light
  bandEdge: 0.09, //     band edge softness (0..0.5)
  gate: 0.32, //         direct / ambient ratio below which a pixel is in shadow
  ambient: 1.0, //       ambient gain (× the state's own)
  spec: 0.35, //         specular gain
  flatProps: 1.0, //     faceted normals: stones, barrow kit, houses, props
  flatTerrain: 0.75, //  ... terrain
  rim: 1.0, //           character rim strength
  detailMinLod: 8,//  the photo detail textures of the world: lowest mip level used (≈ the area colour)
  kitMinLod: 1.6, //     ... of the barrow kit (the big wall stones stay, the fine detail goes)
  grassTuftsOnly: true, // grass: only the tussocks; the blades, turf blades and far cards are hidden
  vignette: 0.36,
  grain: 0,
  outline: true,
  outlineWidth: 0.008, // m (× clamp(distance × gain, min, max))
  outlineGain: 0.12,
  outlineMin: 0.75,
  outlineMax: 2.5,
  outlineBack: 0.02, //  m: the push-back of the sheet outline (cloaks)
  outlineColor: '#120f16',
};

/**
 * The palette per state (sRGB): dark / mid / light albedo ramp, the rim colour and strength, the ambient gain.
 * `day` … `barrow` follow the LUT state; `dusk` is the Shire prototype's evening (proto/shire/look.js setDusk).
 */
export const STYLE_PALETTES = {
  day: { p: ['#2b3a2c', '#76875a', '#dcd3b0'], rim: '#ffe4ba', rimK: 0.38, amb: 1.05 },
  mist: { p: ['#33403f', '#76857f', '#c5ccc4'], rim: '#dbe6ee', rimK: 0.35, amb: 1.1 },
  night: { p: ['#151a30', '#3c4570', '#9198c4'], rim: '#8fa6ff', rimK: 1.1, amb: 1.6 },
  barrow: { p: ['#221b1c', '#5c4a3e', '#c09a72'], rim: '#ffb46e', rimK: 0.9, amb: 1.25 },
  // W-68: the Shire's / the road's NIGHTS use this palette (area.js setStateMix): more ambient (1.45 → 1.7) and a
  // stronger cool rim with a floor (the rim scaled with a near-black night ambient vanished: the hero, the Rider)
  dusk: { p: ['#1d1a2e', '#5a4e6c', '#e0a878'], rim: '#9fb4ff', rimK: 1.7, amb: 1.7, rimFloor: 0.26 },
};

/** LUT name → palette state. */
export function paletteStateOf(lutName) {
  const n = String(lutName || '');
  if (/night/.test(n)) return 'night';
  if (/dusk|evening/.test(n)) return 'dusk';
  if (/mist/.test(n)) return 'mist';
  if (/barrow|interior|chamber/.test(n)) return 'barrow';
  return 'day';
}

/** The uniform sampler names of the world's photo detail textures (W-28) → which MIN_LOD they get. */
const DETAIL_SAMPLERS = Object.freeze({
  uTAlbedo: 'detailMinLod', uTNormal: 'detailMinLod', uTOrm: 'detailMinLod',
  uSAlbedo: 'detailMinLod', uSNormal: 'detailMinLod', uSLichen: 'detailMinLod', uSOrm: 'detailMinLod',
  uBAlb: 'kitMinLod', uBNrm: 'kitMinLod', uBOrm: 'kitMinLod',
});

// ------------------------------------------------------------------------------------------------ choice

function readStoredStyle(storage) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    const sec = raw ? JSON.parse(raw)?.[STYLE_SETTINGS.section] : null;
    // W-37: only a choice the player made counts (`chosen`); before W-37 the default 'current' was persisted as well
    const v = sec?.chosen === true ? sec[STYLE_SETTINGS.key] : null;
    return STYLE_IDS.includes(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * The style of this page: URL ?style= (stylized | current), else the player's stored choice, else the area's default
 * (W-37, src/areas/registry.js), else DEFAULT_STYLE.
 */
export function resolveStyle({ search = typeof location !== 'undefined' ? location.search : '', pathname = typeof location !== 'undefined' ? location.pathname : '', storage = globalThis.localStorage } = {}) {
  const u = new URLSearchParams(search).get('style');
  if (STYLE_IDS.includes(u)) return u;
  return readStoredStyle(storage) || areaLook(pageArea(search, pathname), search, pathname).style || DEFAULT_STYLE;
}

let styleId = resolveStyle();
let installed = false;
// W-35: the three-free FX modules (src/fx/fxstyle.js) read the page's style from here (node QA imports them without three)
globalThis.__soulsStyle = styleId;

/** The active style id. */
export function currentStyle() {
  return styleId;
}
/** True when the page runs the stylized style (decided before the first compile). */
export function styleActive() {
  return styleId === 'stylized';
}
/**
 * Forces the style of the page (the Shire prototype: always stylized). Only before installStyle() (createRenderCore);
 * later calls are refused (the programs would not match).
 */
export function setStyle(id) {
  if (!STYLE_IDS.includes(id)) throw new Error(`style: unknown style ${id}`);
  if (installed && id !== styleId) {
    console.warn(`style: ${id} requested after the install (${styleId} kept)`);
    return false;
  }
  styleId = id;
  globalThis.__soulsStyle = styleId;
  return true;
}

// ------------------------------------------------------------------------------------------------ uniforms

/** The shared uniform block (every material's clone of the ShaderLib uniform keeps this very array). */
const SHARED = new Float32Array(STY_VEC4S * 4);
const hullU = { uSoulsHull: { value: new THREE.Vector4() }, uSoulsHullBack: { value: 0 } };
const state = {
  on: true,
  mix: null, // an explicit state mix ({ day: 1 - k, dusk: k }) instead of the LUT's (the Shire prototype)
  cur: { p0: new THREE.Color(), p1: new THREE.Color(), p2: new THREE.Color(), rim: new THREE.Color(), rimK: 0, amb: 1, init: false },
  hemi: null,
  scene: null,
  frame: 0,
};

/**
 * Installs the stylized shader stages into three's chunks and the shared uniform into every ShaderLib entry. Runs once
 * (createRenderCore) and only for the stylized style; before any program compiles. Returns true when installed.
 */
export function installStyle() {
  if (installed) return styleActive();
  installed = true;
  if (!styleActive()) return false;
  const C = THREE.ShaderChunk;
  C.lights_pars_begin = `${C.lights_pars_begin}\n${STY_PARS}`;
  C.lights_physical_fragment = `${STY_ALBEDO}\n${C.lights_physical_fragment}`;
  C.lights_fragment_end = `${C.lights_fragment_end}\n${STY_TOON}`;
  for (const sh of Object.values(THREE.ShaderLib)) {
    if (!sh.uniforms || !sh.fragmentShader) continue;
    if (sh.fragmentShader.includes('#include <lights_pars_begin>')) sh.uniforms.uSoulsSty = { value: SHARED };
  }
  writeUniforms(1);
  return true;
}

const tmpA = new THREE.Color();
// (reused every frame: no garbage in the render loop)
const acc = { p0: new THREE.Color(), p1: new THREE.Color(), p2: new THREE.Color(), rim: new THREE.Color(), rimK: 0, amb: 0 };
const ONE = {};
function one(name) {
  for (const k in ONE) delete ONE[k];
  ONE[name] = 1;
  return ONE;
}
const LUM = [0.2126, 0.7152, 0.0722];
/** The rim's ambient floor (the W-30 value; a palette may raise it: W-68 the nights). */
const RIM_FLOOR = 0.05;

/** The weighted palette of a state mix ({ state: weight }) into state.cur, eased by k (1 = at once). */
function easePalette(mix, k) {
  const c = state.cur;
  acc.p0.setRGB(0, 0, 0);
  acc.p1.setRGB(0, 0, 0);
  acc.p2.setRGB(0, 0, 0);
  acc.rim.setRGB(0, 0, 0);
  acc.rimK = 0;
  acc.amb = 0;
  acc.rimFloor = 0;
  let wSum = 0;
  for (const name in mix) {
    const w = mix[name];
    const P = STYLE_PALETTES[name];
    if (!P || !(w > 0)) continue;
    wSum += w;
    acc.p0.add(tmpA.set(P.p[0]).multiplyScalar(w));
    acc.p1.add(tmpA.set(P.p[1]).multiplyScalar(w));
    acc.p2.add(tmpA.set(P.p[2]).multiplyScalar(w));
    acc.rim.add(tmpA.set(P.rim).multiplyScalar(w));
    acc.rimK += P.rimK * w;
    acc.amb += P.amb * w;
    acc.rimFloor += (P.rimFloor ?? RIM_FLOOR) * w;
  }
  if (!wSum) return;
  const s = 1 / wSum;
  if (!c.init) k = 1;
  c.init = true;
  c.p0.lerp(acc.p0.multiplyScalar(s), k);
  c.p1.lerp(acc.p1.multiplyScalar(s), k);
  c.p2.lerp(acc.p2.multiplyScalar(s), k);
  c.rim.lerp(acc.rim.multiplyScalar(s), k);
  c.rimK += (acc.rimK * s - c.rimK) * k;
  c.amb += (acc.amb * s - c.amb) * k;
  c.rimFloor = (c.rimFloor ?? RIM_FLOOR) + (acc.rimFloor * s - (c.rimFloor ?? RIM_FLOOR)) * k;
}

function writeUniforms(ambientLum) {
  const p = STYLE_PARAMS;
  const c = state.cur;
  if (!c.init) easePalette({ day: 1 }, 1);
  const u = SHARED;
  const v4 = (i, a, b, cc, d) => {
    u[i] = a;
    u[i + 1] = b;
    u[i + 2] = cc;
    u[i + 3] = d;
  };
  v4(0, state.on ? 1 : 0, p.sat, p.levels, p.pullEnv);
  v4(4, p.bandsPerStop, p.bandEdge, p.gate, p.ambient * c.amb);
  v4(8, p.spec, p.flatProps, p.flatTerrain, p.rim);
  v4(12, c.p0.r, c.p0.g, c.p0.b, p.pullChar);
  v4(16, c.p1.r, c.p1.g, c.p1.b, p.pullTerrain);
  v4(20, c.p2.r, c.p2.g, c.p2.b, p.liftChar);
  const rk = Math.max(c.rimFloor ?? RIM_FLOOR, ambientLum) * c.rimK;
  v4(24, c.rim.r * rk, c.rim.g * rk, c.rim.b * rk, 0);
  v4(28, p.outlineWidth, p.outlineGain, p.outlineMin, p.outlineMax);
  hullU.uSoulsHull.value.set(p.outlineWidth, p.outlineGain, p.outlineMin, p.outlineMax);
}

// ------------------------------------------------------------------------------------------------ outlines

const hullMats = new Set();
const hulls = new Set();
const hullColor = new THREE.Color(STYLE_PARAMS.outlineColor);
const NO_DRAW = new THREE.MeshBasicMaterial({ visible: false });
NO_DRAW.name = 'souls-outline-none';

/**
 * An outline material. sheet = the two-sided variant (cloaks: drawn two-sided, pushed back along the view ray).
 * dither = the actor's uChDither uniform object (the camera fade fades the outline too), or null.
 */
function hullMaterial(sheet, dither = null) {
  const m = new THREE.MeshBasicMaterial({ color: hullColor, side: sheet ? THREE.DoubleSide : THREE.BackSide });
  m.name = sheet ? 'souls-outline-sheet' : 'souls-outline';
  const back = { value: sheet ? STYLE_PARAMS.outlineBack : 0 };
  const dith = dither || { value: 0 };
  m.userData.soulsOutline = { back, dither: dith };
  m.onBeforeCompile = (s) => {
    s.uniforms.uSoulsHull = hullU.uSoulsHull;
    s.uniforms.uSoulsHullBack = back;
    s.uniforms.uChDither = dith;
    if (!s.vertexShader.includes('#include <skinning_vertex>') || !s.vertexShader.includes('#include <project_vertex>')) throw new Error('style: outline vertex chunks changed');
    s.vertexShader = `${STY_HULL_VERT_PARS}\n${s.vertexShader}`
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${STY_HULL_VERT}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${STY_HULL_PROJECT}`);
    s.fragmentShader = `${STY_HULL_FRAG_PARS}\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${STY_HULL_FRAG}`);
  };
  // (one program per variant for every actor: the key only tells closed from sheet; skinning / side are three's own)
  m.customProgramCacheKey = () => 'souls-outline-v1';
  hullMats.add(m);
  return m;
}

/**
 * The shell <-> mesh links live in userData as NON-enumerable properties: the pair is circular, and three's
 * Object3D.copy / SkeletonUtils.clone JSON-copy userData (a plain property broke every clone of an outlined
 * character). A clone therefore carries the shell child without the links: linkHull re-adopts it (no second shell).
 */
function linkHull(o, h) {
  Object.defineProperty(o.userData, 'soulsHull', { value: h, enumerable: false, configurable: true, writable: true });
  Object.defineProperty(h.userData, 'soulsOutlineOf', { value: o, enumerable: false, configurable: true, writable: true });
}

/** True for a mesh drawn with the character material (or its closed twin). */
function isCharacterMesh(o) {
  if (!o.isMesh || o.isInstancedMesh || o.userData.soulsHull || o.userData.soulsOutlineOf) return false;
  return [].concat(o.material).some((m) => m?.userData?.character);
}

/**
 * Adds the outline shell under one character mesh (idempotent): the closed parts (front-face material, or a single
 * one-sided material) get the inverted hull, the two-sided sheets the sheet shell. Returns the shell or null.
 */
export function outlineMesh(o) {
  if (!styleActive() || !STYLE_PARAMS.outline || !isCharacterMesh(o) || !o.geometry?.attributes?.normal) return null;
  // (a clone of an outlined mesh: its copied shell child is adopted, not doubled)
  const copied = o.children.find((c) => c.name === 'souls-outline' && !c.userData.soulsOutlineOf);
  if (copied) {
    linkHull(o, copied);
    hulls.add(copied);
    return null;
  }
  const mats = [].concat(o.material);
  const ch = mats.find((m) => m?.userData?.character)?.userData.character;
  const dither = ch?.uniforms?.uChDither || null;
  const pick = (m) => {
    if (!m || !m.userData?.character || m.transparent) return NO_DRAW;
    return hullMaterial(m.side === THREE.DoubleSide, dither);
  };
  const hm = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
  if ([].concat(hm).every((m) => m === NO_DRAW)) return null;
  let h;
  if (o.isSkinnedMesh) {
    h = new THREE.SkinnedMesh(o.geometry, hm);
    h.bindMode = o.bindMode;
    h.bind(o.skeleton, o.bindMatrix);
  } else {
    h = new THREE.Mesh(o.geometry, hm);
  }
  h.name = 'souls-outline';
  h.castShadow = false;
  h.receiveShadow = false;
  h.frustumCulled = o.frustumCulled;
  if (o.boundingSphere) h.boundingSphere = o.boundingSphere.clone();
  h.renderOrder = o.renderOrder;
  h.visible = state.on && !o.userData.soulsOutlineOff;
  o.add(h);
  linkHull(o, h);
  hulls.add(h);
  return h;
}

/** traverse() that skips every subtree marked `userData.noStyle` (W-29's x-ray copies, the edge arrows). */
function traverseStyled(o, fn) {
  if (o.userData?.noStyle) return;
  fn(o);
  const ch = o.children;
  for (let i = 0; i < ch.length; i++) traverseStyled(ch[i], fn);
}

/** Outlines every character mesh under root (idempotent; `userData.noStyle` subtrees are left alone). Returns the number of new shells. */
export function outlineCharacter(root) {
  let n = 0;
  if (!styleActive() || !root) return 0;
  const list = [];
  traverseStyled(root, (o) => {
    if (isCharacterMesh(o)) list.push(o);
  });
  for (const o of list) if (outlineMesh(o)) n++;
  return n;
}

/**
 * Per-character outline switch (e.g. W-29's x-ray may hide the shells of a character it draws see-through): every
 * shell under root on / off. `userData.soulsOutlineOff = true` on a character mesh keeps it off through the global
 * switch too. Returns the number of shells touched.
 */
export function setCharacterOutline(root, on) {
  let n = 0;
  root?.traverse((o) => {
    const h = o.userData?.soulsHull;
    if (!h) return;
    o.userData.soulsOutlineOff = !on;
    h.visible = !!on && state.on && STYLE_PARAMS.outline;
    n++;
  });
  return n;
}

// ------------------------------------------------------------------------------------------------ warm-up

const grassMats = new Set();

/** Grass draw materials: the blades / turf / cards hidden, the tussocks palette-pulled (before their compile). */
function styleGrass(m) {
  if (grassMats.has(m)) return;
  grassMats.add(m);
  if (/blades|turf|cards/.test(m.name)) {
    m.userData.soulsVisible = m.visible;
    m.visible = !(state.on && STYLE_PARAMS.grassTuftsOnly);
    return;
  }
  const fs = m.fragmentShader;
  const end = fs.lastIndexOf('}');
  if (end < 0 || !/gl_FragColor/.test(fs) || fs.includes('uSoulsSty')) return;
  m.fragmentShader = `${STY_GRASS_PARS}\n${fs.slice(0, end)}${STY_GRASS_POST}\n${fs.slice(end)}`;
  m.uniforms.uSoulsSty = { value: SHARED };
  m.needsUpdate = true;
}

/** Stand-in meshes that make the warm-up compile all four outline programs (closed / sheet × static / skinned). */
function outlineStandIns() {
  const out = [];
  for (const sheet of [false, true]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const s = new THREE.Mesh(g, hullMaterial(sheet));
    const bone = new THREE.Bone();
    const k = new THREE.SkinnedMesh(g, hullMaterial(sheet));
    k.add(bone);
    k.bind(new THREE.Skeleton([bone]));
    for (const o of [s, k]) {
      o.frustumCulled = false;
      o.name = 'souls-outline-standin';
      out.push(o);
    }
  }
  return out;
}

/**
 * Before the warm-up compiles the scene (core.warm): outlines on every character mesh, the grass reduced, and the
 * outline stand-ins added. Returns a function that removes the stand-ins (after the compile).
 */
export function prepareScene(scene) {
  if (!styleActive() || !scene) return () => {};
  state.scene = scene;
  outlineCharacter(scene);
  scene.traverse((o) => {
    if (o.isLight && o.isHemisphereLight && !state.hemi) state.hemi = o;
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) if (m?.isShaderMaterial && /^souls-grass-/.test(m.name) && !/place/.test(m.name)) styleGrass(m);
  });
  const stands = outlineStandIns();
  for (const s of stands) scene.add(s);
  return () => {
    for (const s of stands) {
      scene.remove(s);
      s.geometry.dispose();
      hullMats.delete(s.material);
    }
  };
}

const lodDone = new WeakMap(); // three texture → the MIN_LOD it got

/** Clamps the photo detail textures' lowest mip (a sampler state; re-applied when a texture tier swaps them). */
function applyDetailLod(renderer, scene) {
  if (!renderer || !scene) return 0;
  const gl = renderer.getContext();
  let n = 0;
  const seenM = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || seenM.has(m)) continue;
      seenM.add(m);
      const U = renderer.properties.get(m)?.uniforms;
      if (!U) continue;
      for (const [name, key] of Object.entries(DETAIL_SAMPLERS)) {
        const tex = U[name]?.value;
        if (!tex?.isTexture) continue;
        const want = state.on ? STYLE_PARAMS[key] : 0;
        if (lodDone.get(tex) === want) continue;
        const gt = renderer.properties.get(tex)?.__webglTexture;
        if (!gt) continue;
        const target = tex.isDataArrayTexture || tex.isCompressedArrayTexture ? gl.TEXTURE_2D_ARRAY : tex.isData3DTexture ? gl.TEXTURE_3D : gl.TEXTURE_2D;
        renderer.state.bindTexture(target, gt);
        gl.texParameterf(target, gl.TEXTURE_MIN_LOD, want);
        lodDone.set(tex, want);
        n++;
      }
    }
  });
  return n;
}

/** After the warm-up (textures uploaded): the detail textures' mip clamp. */
export function afterWarm(renderer, scene) {
  if (!styleActive()) return;
  state.scene = scene;
  stats.detailTextures += applyDetailLod(renderer, scene);
}

// ------------------------------------------------------------------------------------------------ per frame

const stats = { detailTextures: 0, lateOutlines: 0, scans: 0 };
/** How often (render frames) the scene is scanned for character meshes / swapped textures made after the warm-up. */
const SCAN_EVERY = 120;

/**
 * Every rendered frame (the pipeline, before the scene pass): the palette of the moment, the rim colour against the
 * hemisphere light, the outline width; every SCAN_EVERY frames the late outlines / texture clamps. lut = the
 * pipeline's LUT set (its current state names the palette).
 */
export function styleFrame(renderer, scene, lut) {
  if (!styleActive()) return;
  state.frame++;
  if (scene && scene !== state.scene) {
    state.scene = scene;
    state.hemi = null;
  }
  if (scene && state.frame % SCAN_EVERY === 0) {
    stats.scans++;
    stats.lateOutlines += outlineCharacter(scene);
    stats.detailTextures += applyDetailLod(renderer, scene);
    if (!state.hemi) {
      scene.traverse((o) => {
        if (!state.hemi && o.isHemisphereLight) state.hemi = o;
      });
    }
  }
  const mix = state.mix || one(paletteStateOf(lut?.current));
  easePalette(mix, 0.04);
  const h = state.hemi;
  const amb = h ? h.intensity * (h.color.r * LUM[0] + h.color.g * LUM[1] + h.color.b * LUM[2]) : 0.3;
  writeUniforms(amb);
}

/** An explicit palette mix ({ day: 1 - k, dusk: k }) or null (= follow the LUT state). */
export function setStateMix(mix) {
  state.mix = mix ? { ...mix } : null;
}

/**
 * The uniform flag: the stylization on / off without a recompile (the outlines, the hidden grass layers and the
 * detail clamps follow). Only inside the stylized style; the LUTs stay the stylized ones.
 */
export function setStyleEnabled(on, renderer = null) {
  state.on = !!on;
  for (const h of hulls) h.visible = state.on && STYLE_PARAMS.outline && !h.userData.soulsOutlineOf?.userData.soulsOutlineOff;
  for (const m of grassMats) if ('soulsVisible' in m.userData) m.visible = !(state.on && STYLE_PARAMS.grassTuftsOnly);
  if (renderer && state.scene) applyDetailLod(renderer, state.scene);
  writeUniforms(0.3);
  return state.on;
}

/** QA / debug numbers. */
export function styleStats(renderer = null) {
  return {
    style: styleId, installed, on: state.on, hulls: hulls.size, outlineMaterials: hullMats.size, grassMaterials: grassMats.size,
    palette: state.mix ? 'mix' : 'lut', programs: renderer?.info?.programs?.length ?? null, ...stats,
  };
}

/** The pipeline's composite defaults under this style (a stronger vignette, no grain). */
export function stylePipelineParams(params) {
  if (!styleActive()) return params;
  params.vignette = STYLE_PARAMS.vignette;
  params.grain = STYLE_PARAMS.grain;
  return params;
}

/** The folder of the display LUTs for this style (relative to assets/luts/). */
export function styleLutFolder() {
  return styleActive() ? 'stylized/' : '';
}

