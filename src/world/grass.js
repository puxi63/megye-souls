// The grass of an outdoor area (W-14, TERV 7.1 / 7.3 / 7.4, JK-23): the short, springy turf of the Barrow-downs.
//
//   blades   0 … 8 m ("high": 12 m)    instanced tufts of four short blades (5-15 cm), 60 tufts per m²
//   turf     ~4 … 25 m                  the turf-noise layer: tufts of two one-triangle blades (7-17 cm), 6 per m²,
//                                       thinning with distance — fine streaks where the full blades end
//   clumps   0 … 25 m                   13-36 cm tussocks as geometry, 3 per m² where they grow (in drifts)
//   cards    22 … 45 m                  alpha-tested camera-facing tuft cards, 2 per m² (the same drifts)
// Four instanced draws (blades, turf and clumps share one program) plus one tiny off-screen PLACEMENT pass per frame
// that evaluates everything expensive once per instance (src/render/shaders/grass.glsl.js): the instances are random
// points of a unit square that wraps around the camera, the ground height / splat / macro colour / baked light come
// from the terrain's own texture arrays, the dynamic shadow is ONE hardware-PCF tap at the root, fog and local lights
// are evaluated at the root. No CPU work per frame beyond a handful of uniforms.
// Grass grows where the terrain's splat says grass and the density mask allows (barrow mouths, stones, worn ground).
//
//   import { createGrass } from './world/grass.js';
//   const grass = await createGrass(ctx, { scene, terrain, atmos });    // BEFORE the warm-up (it patches the terrain)
//   grass.update(camera, dtS);                 // every render frame, after the camera moved
//   const t = grass.addTrampler({ radius: 0.5 });  t.set(X, Y, Z);  t.remove();   // feet: at most 8 spheres are used
//   grass.exclude(X, Z, radius, { value: 0, soft: 0.5 });   // no / thinner grass in a disc (stones, fire rings, yards)
//   grass.setFallback(true)                    // the G4 fallback (blade range 8 -> 6 m, clumps -30 %)
//   grass.setLayers({ blades, clumps, cards, turf })   // QA / measurements (uniform and visibility only)
//   grass.stats → { blades, turf, clumps, cards (instances submitted this frame), full, triangles, tramplers, tier }
//
// Options: { scene, terrain (required), atmos (fog, local lights, the sun and the hemisphere light; without it the
// first DirectionalLight / HemisphereLight of the scene are used and there is no fog), sun, hemi, turfShader: true
// (QA: also splice the texture variant of the turf noise into the terrain shader — measured too dear, NOTES-W14) }.
// A tier switch (src/data/quality/grass.js) changes uniforms and instance counts only — no program is compiled.
import * as THREE from 'three';
import { GRASS_FALLBACK, GRASS_TIERS } from '../data/quality/grass.js';
import {
  GRASS_BLADE_FRAG, GRASS_BLADE_VERT, GRASS_CARD_FRAG, GRASS_CARD_VERT, GRASS_PLACE_FRAG, GRASS_PLACE_VERT, MAX_CELLS, MAX_TRAMPLERS, patchTerrainTurf, PLACE_WIDTH,
} from '../render/shaders/grass.glsl.js';
import { TILE } from './heightfield.js';

/** Mask resolution (texels per metre). */
const MASK_PER_M = 2;
/** Wind: from the north-west (TERV 7.4), i.e. blowing towards +X (east) and +Z (south). */
const WIND_DIR = Object.freeze([Math.SQRT1_2, Math.SQRT1_2]);
/** Period of the turf-noise texture on the ground (m). */
const TURF_PERIOD = 1.6;
/** Cells per side of each layer's wrapped square (blades: 2 m cells at "medium"; clumps 5 m; cards 9 m). */
const GRID = Object.freeze({ blades: 8, turf: 10, clumps: 10, cards: 10 });

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tuft: blades of 5 vertices (two segments and the tip) or 3 (a single triangle). position = (side, t, blade). */
function tuftGeometry(blades) {
  const pos = [];
  const idx = [];
  blades.forEach((verts, b) => {
    const o = pos.length / 3;
    if (verts === 5) {
      pos.push(-1, 0, b, 1, 0, b, -1, 0.5, b, 1, 0.5, b, 0, 1, b);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    } else {
      pos.push(-1, 0, b, 1, 0, b, 0, 1, b);
      idx.push(o, o + 1, o + 2);
    }
  });
  return { position: new Float32Array(pos), index: new Uint16Array(idx) };
}

function instanced(base) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base.position, 3));
  g.setIndex(new THREE.BufferAttribute(base.index, 1));
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

/** A tileable 128² noise (R8): the gusts of the wind and the still patch field of the tussocks. */
function windTexture() {
  const S = 128;
  const R = rng(9001);
  const lat = (n) => {
    const a = new Float32Array(n * n);
    for (let i = 0; i < a.length; i++) a[i] = R();
    return a;
  };
  const octs = [[4, 0.5, lat(4)], [8, 0.3, lat(8)], [16, 0.2, lat(16)]];
  const d = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0;
      for (const [n, w, L] of octs) {
        const fx = (x / S) * n;
        const fy = (y / S) * n;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        let u = fx - ix;
        let t = fy - iy;
        u = u * u * (3 - 2 * u);
        t = t * t * (3 - 2 * t);
        const at = (i, j) => L[(j % n) * n + (i % n)];
        v += w * (at(ix, iy) * (1 - u) * (1 - t) + at(ix + 1, iy) * u * (1 - t) + at(ix, iy + 1) * (1 - u) * t + at(ix + 1, iy + 1) * u * t);
      }
      d[y * S + x] = Math.round(Math.min(1, Math.max(0, v)) * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.name = 'grass-wind';
  t.needsUpdate = true;
  return t;
}

/** Neutral fog uniforms for a scene without the atmosphere (fog off). */
function dummyFog() {
  const n = new THREE.Data3DTexture(new Uint8Array([128]), 1, 1, 1);
  n.format = THREE.RedFormat;
  n.type = THREE.UnsignedByteType;
  n.unpackAlignment = 1;
  n.needsUpdate = true;
  const f = new THREE.DataTexture(new Float32Array([0]), 1, 1, THREE.RedFormat, THREE.FloatType);
  f.needsUpdate = true;
  return { uSoulsFog: { value: new Float32Array(48) }, uSoulsNoise: { value: n }, uSoulsFloor: { value: f } };
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * @param {object} ctx                      the game context (assets, core.pipeline)
 * @param {object} o                        see the header
 */
export async function createGrass(ctx, o = {}) {
  const terrain = o.terrain;
  if (!terrain) throw new Error('grass: a terrain is required');
  const scene = o.scene || ctx.scene;
  const atmos = o.atmos || null;
  const hf = terrain.heightfield;
  const TU = terrain.uniforms;

  // --- textures: the cards, the turf noise, the wind, the tile-slot map, the density mask ---
  const [cardTex, turfTex] = await Promise.all([
    ctx.assets.texture('assets/textures/grassblade.png', { srgb: false }),
    ctx.assets.texture('assets/textures/grassblade_turf.png', { srgb: false }),
  ]);
  cardTex.wrapS = cardTex.wrapT = THREE.ClampToEdgeWrapping;
  cardTex.minFilter = THREE.LinearMipmapLinearFilter;
  cardTex.needsUpdate = true;
  turfTex.wrapS = turfTex.wrapT = THREE.RepeatWrapping;
  turfTex.minFilter = THREE.LinearMipmapLinearFilter;
  turfTex.needsUpdate = true;
  const windTex = windTexture();

  const B = hf.bounds;
  const nx = B.tx1 - B.tx0 + 1;
  const nz = B.tz1 - B.tz0 + 1;
  const slotData = new Uint8Array(nx * nz).fill(255);
  for (const t of terrain.tiles) slotData[(t.tz - B.tz0) * nx + (t.tx - B.tx0)] = t.slot;
  const slotTex = new THREE.DataTexture(slotData, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
  slotTex.minFilter = slotTex.magFilter = THREE.NearestFilter;
  slotTex.generateMipmaps = false;
  slotTex.unpackAlignment = 1;
  slotTex.needsUpdate = true;
  // W-40b: a STREAMED terrain (src/world/terrain.js `stream`) moves its tiles between the array slots: the slot map
  // follows every attach / unload (255 = not resident: no grass there) — a texture upload of nx × nz bytes, no program
  const setSlot = (tx, tz, slot) => {
    const i = (tz - B.tz0) * nx + (tx - B.tx0);
    if (i < 0 || i >= slotData.length) return;
    const v = slot >= 0 && slot < 255 ? slot : 255;
    if (slotData[i] === v) return;
    slotData[i] = v;
    slotTex.needsUpdate = true;
  };
  const offSlot = terrain.stream?.onSlot ? terrain.stream.onSlot((t, slot) => setSlot(t.tx, t.tz, slot)) : null;

  const mw = nx * TILE * MASK_PER_M;
  const mh = nz * TILE * MASK_PER_M;
  const maskX0 = B.tx0 * TILE;
  const maskZ0 = B.tz0 * TILE;
  const maskData = new Uint8Array(mw * mh).fill(255);
  const maskTex = new THREE.DataTexture(maskData, mw, mh, THREE.RedFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
  maskTex.generateMipmaps = false;
  maskTex.unpackAlignment = 1;
  maskTex.name = 'grass-mask';

  /** Multiplies the density in a disc of world metres: value at the centre, back to 1 over `soft` m at the rim. */
  function exclude(X, Z, radius, { value = 0, soft = 0.5 } = {}) {
    const r = radius + soft;
    const i0 = Math.max(0, Math.floor((X - r - maskX0) * MASK_PER_M));
    const i1 = Math.min(mw - 1, Math.ceil((X + r - maskX0) * MASK_PER_M));
    const j0 = Math.max(0, Math.floor((Z - r - maskZ0) * MASK_PER_M));
    const j1 = Math.min(mh - 1, Math.ceil((Z + r - maskZ0) * MASK_PER_M));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot((i + 0.5) / MASK_PER_M + maskX0 - X, (j + 0.5) / MASK_PER_M + maskZ0 - Z);
        if (d >= r) continue;
        const k = d <= radius ? value : value + (1 - value) * ((d - radius) / Math.max(1e-6, soft));
        const p = j * mw + i;
        maskData[p] = Math.min(maskData[p], Math.round(k * 255));
      }
    }
    maskTex.needsUpdate = true;
  }
  // the barrow mouths: no grass over the holes of the terrain (and half a metre around them)
  for (const t of hf.tiles) {
    if (!t.holes) continue;
    for (let c = 0; c < TILE * TILE; c++) {
      if (!t.holes[c]) continue;
      const X = t.tx * TILE + (c % TILE);
      const Z = t.tz * TILE + Math.floor(c / TILE);
      for (let j = -1; j <= 2; j++) {
        for (let i = -1; i <= 2; i++) {
          const mi = (X - maskX0) * MASK_PER_M + i;
          const mj = (Z - maskZ0) * MASK_PER_M + j;
          if (mi >= 0 && mj >= 0 && mi < mw && mj < mh) maskData[mj * mw + mi] = 0;
        }
      }
    }
  }
  maskTex.needsUpdate = true;

  // --- the turf colour: the mean of the terrain's grass layer (linear), so blades and ground agree ---
  const colour = new THREE.Vector3(0.1, 0.16, 0.05);
  const alb = TU.uTAlbedo?.value?.image;
  if (alb?.data) {
    const n = alb.width * alb.height;
    let r = 0;
    let g = 0;
    let b = 0;
    let k = 0;
    for (let i = 0; i < n; i += 37) {
      r += srgbToLinear(alb.data[i * 4] / 255);
      g += srgbToLinear(alb.data[i * 4 + 1] / 255);
      b += srgbToLinear(alb.data[i * 4 + 2] / 255);
      k++;
    }
    // (a little greener than the mean: lit blades read lighter than the shaded texture between them)
    colour.set((r / k) * 0.88, g / k, (b / k) * 0.85);
  }

  // --- the placement targets: one texel per instance, a block of rows per layer ---
  // Every layer's wrapped square is cut into GRID² cells with the same number of instances each (stratified); the
  // largest tier decides how many rows a layer's block needs.
  const perCell = (range, density, grid) => Math.ceil(((2 * range) ** 2 * density) / (grid * grid));
  const capOf = (key, grid) => grid * grid * Math.max(...Object.values(GRASS_TIERS).map((t) => perCell(t[key].range, t[key].density, grid)));
  const cap = { blades: capOf('blades', GRID.blades), turf: capOf('turf', GRID.turf), clumps: capOf('clumps', GRID.clumps), cards: capOf('cards', GRID.cards) };
  const rowsOf = (n) => Math.ceil(n / PLACE_WIDTH);
  const blocks = {};
  let placeH = 0;
  for (const k of ['blades', 'turf', 'clumps', 'cards']) {
    blocks[k] = placeH;
    placeH += rowsOf(cap[k]);
  }
  const placeRT = new THREE.WebGLRenderTarget(PLACE_WIDTH, placeH, {
    count: 3, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  });
  placeRT.textures.forEach((t, i) => {
    t.name = `grass-place-${i}`;
    t.colorSpace = THREE.NoColorSpace;
  });

  // --- uniforms ---
  const fogU = atmos ? atmos.uniforms : dummyFog();
  const trample = [];
  for (let i = 0; i < MAX_TRAMPLERS; i++) trample.push(new THREE.Vector4(0, -1e5, 0, 0.001));
  /** Shared by the placement materials of every layer. */
  const place = {
    uTHeight: TU.uTHeight, uTData: TU.uTData, uTSplat: TU.uTSplat, uTLight: TU.uTLight, uTShadowMask: TU.uTShadowMask,
    uGSlot: { value: slotTex },
    uGArea: { value: new THREE.Vector4(B.tx0, B.tz0, nx, nz) },
    uGMask: { value: maskTex },
    uGMaskMap: { value: new THREE.Vector4(maskX0, maskZ0, 1 / (nx * TILE), 1 / (nz * TILE)) },
    uGView: { value: new THREE.Vector4(0, -1, 0, 2) },
    uGCull: { value: new THREE.Vector4(1, 0, 1, 0.8) },
    uGWindTex: { value: windTex },
    uGColour: { value: colour },
    uGMacro: { value: new THREE.Vector4(TU.uTMacro.value.x, TU.uTMacro.value.y, TU.uTMacro.value.z, 0) },
    uGSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGSunCol: { value: new THREE.Vector3(0, 0, 0) },
    uGHemiSky: { value: new THREE.Vector3(0, 0, 0) },
    uGHemiGround: { value: new THREE.Vector3(0, 0, 0) },
    // null until the light's shadow map exists: three then binds its own empty comparison texture
    uGShadowMap: { value: null },
    uGShadowMatrix: { value: new THREE.Matrix4() },
    uGShadowP: { value: new THREE.Vector4(0, 1, 0, 0) },
    uSoulsLL: { value: atmos ? atmos.lights.shared : new Float32Array(36) },
    uSoulsFog: fogU.uSoulsFog, uSoulsNoise: fogU.uSoulsNoise, uSoulsFloor: fogU.uSoulsFloor,
  };
  /** Shared by the draw materials. */
  const shared = {
    uGP0: { value: placeRT.textures[0] }, uGP1: { value: placeRT.textures[1] }, uGP2: { value: placeRT.textures[2] },
    uGWind: { value: new THREE.Vector4(WIND_DIR[0], WIND_DIR[1], 1, 0) },
    uGWindTex: { value: windTex },
    uGTrample: { value: trample },
    uGTrampleN: { value: 0 },
  };

  const layers = {
    blades: {
      draw: {
        uGSize: { value: new THREE.Vector4(0.05, 0.15, 0.011, 0.11) },
        uGShape: { value: new THREE.Vector4(0.42, 0.5, 0.1, 2.4) },
        uGTint: { value: new THREE.Vector4(0.5, 1.2, 0.02, 0) },
      },
      // root: direct n·l 0.75, ambient 0.8 — tip: + n·l 0.25, + 0.12 of the light whatever the slope, + backlight
      lit: [[0.75, 0, 0.8, 0], [1.0, 0.12, 1.1, 0.55]],
      patchy: [-2, -1],
      geo: tuftGeometry([5, 5, 5, 5]),
      seed: 11.0, cap: cap.blades, grid: GRID.blades, order: -3,
    },
    // the turf-noise layer (TERV 7.4): where the full blades thin out, cheap one-triangle blades keep the ground
    // streaky out to the end of the clumps; they widen with distance so they stay a pixel wide
    turf: {
      draw: {
        uGSize: { value: new THREE.Vector4(0.07, 0.17, 0.014, 0.2) },
        uGShape: { value: new THREE.Vector4(0.5, 0.5, 0.08, 2.6) },
        uGTint: { value: new THREE.Vector4(0.62, 1.12, 0.03, 0) },
      },
      lit: [[0.75, 0, 0.8, 0], [1.0, 0.12, 1.1, 0.55]],
      patchy: [-2, -1],
      geo: tuftGeometry([3, 3]),
      seed: 173.0, cap: cap.turf, grid: GRID.turf, order: -2.5,
    },
    clumps: {
      draw: {
        uGSize: { value: new THREE.Vector4(0.13, 0.36, 0.019, 0.05) },
        uGShape: { value: new THREE.Vector4(0.45, 0.6, 0.06, 2.6) },
        uGTint: { value: new THREE.Vector4(0.6, 1.18, 0.05, 0) },
      },
      lit: [[0.75, 0, 0.8, 0], [1.0, 0.12, 1.1, 0.6]],
      patchy: [0.46, 0.7],
      geo: tuftGeometry([5, 5, 5, 3, 3, 3, 3]),
      seed: 301.0, cap: cap.clumps, grid: GRID.clumps, order: -2,
    },
    cards: {
      draw: {
        uGSize: { value: new THREE.Vector4(0.3, 0.5, 1.5, 0) },
        uGTint: { value: new THREE.Vector4(0.75, 1.3, 0, 0) },
        uGCard: { value: cardTex },
      },
      lit: [[0.85, 0.1, 1.0, 0], [0.85, 0.1, 1.0, 0.5]],
      patchy: [0.46, 0.7],
      // a trapezoid, not a quad: the tuft fans out from its foot, the empty lower corners would only cost alpha-tested fill
      geo: { position: new Float32Array([-0.24, 0, 0, 0.24, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), index: new Uint16Array([0, 1, 2, 1, 3, 2]) },
      seed: 577.0, cap: cap.cards, grid: GRID.cards, order: -1, card: true,
    },
  };
  const root = new THREE.Group();
  root.name = 'grass';
  const placeScene = new THREE.Scene();
  placeScene.matrixWorldAutoUpdate = false;
  let needsPlace = true;
  for (const [name, L] of Object.entries(layers)) {
    L.row0 = blocks[name];
    // the draw
    L.uniforms = { ...shared, ...L.draw, uGRow0: { value: L.row0 } };
    L.material = new THREE.ShaderMaterial({
      name: `souls-grass-${name}`, vertexShader: L.card ? GRASS_CARD_VERT : GRASS_BLADE_VERT, fragmentShader: L.card ? GRASS_CARD_FRAG : GRASS_BLADE_FRAG,
      uniforms: L.uniforms, fog: false, side: THREE.DoubleSide,
    });
    L.mesh = new THREE.Mesh(instanced(L.geo), L.material);
    L.mesh.name = `grass-${name}`;
    L.mesh.frustumCulled = false;
    L.mesh.castShadow = false;
    L.mesh.receiveShadow = false;
    // before the terrain: the blades cover a good part of the near ground, whose (expensive) pixels are then skipped
    L.mesh.renderOrder = L.order;
    // the placement pass runs inside the scene pass, right before the first grass draw of the frame (after the
    // shadow map of this frame was drawn): its GPU time is part of the scene pass, and of G4
    L.mesh.onBeforeRender = (renderer, _scene, camera) => {
      if (needsPlace) runPlacement(renderer, camera);
    };
    L.tris = L.geo.index.length / 3;
    L.on = true;
    root.add(L.mesh);
    // the placement quad of the layer's rows
    L.place = {
      ...place,
      uGPatch: { value: new THREE.Vector4(0, 0, 16, 8) },
      uGRange: { value: new THREE.Vector4(-2, -1, 0.4, 0.35) },
      uGPatchy: { value: new THREE.Vector2(...L.patchy) },
      uGRows: { value: new THREE.Vector4(L.row0, 0, L.seed, 1) },
      uGCells: { value: new Float32Array(MAX_CELLS * MAX_CELLS) },
      uGGrid: { value: L.grid },
      uGQuad: { value: new THREE.Vector2(-1, -1) },
      uGLitA: { value: new THREE.Vector4(...L.lit[0]) },
      uGLitB: { value: new THREE.Vector4(...L.lit[1]) },
    };
    L.cells = [];
    for (let k = 0; k < L.grid * L.grid; k++) L.cells.push({ id: k, cx: k % L.grid, cz: Math.floor(k / L.grid), d: 0 });
    L.visible = [];
    L.placeMaterial = new THREE.ShaderMaterial({
      name: 'souls-grass-place', vertexShader: GRASS_PLACE_VERT, fragmentShader: GRASS_PLACE_FRAG, uniforms: L.place,
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, fog: false,
    });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    pg.setIndex([0, 1, 2, 1, 3, 2]);
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    L.placeMesh = new THREE.Mesh(pg, L.placeMaterial);
    L.placeMesh.frustumCulled = false;
    L.placeMesh.matrixAutoUpdate = false;
    placeScene.add(L.placeMesh);
  }
  scene?.add(root);

  // --- the lights (world space) for the placement pass ---
  let sun = o.sun || atmos?.sun || null;
  let hemi = o.hemi || atmos?.hemi || null;
  let searched = false;
  const v3 = new THREE.Vector3();
  function readLights(renderer) {
    if (!searched && (!sun || !hemi)) {
      searched = true;
      scene?.traverse((ob) => {
        if (!sun && ob.isDirectionalLight) sun = ob;
        if (!hemi && ob.isHemisphereLight) hemi = ob;
      });
    }
    if (sun) {
      v3.setFromMatrixPosition(sun.matrixWorld).sub(sun.target.getWorldPosition(new THREE.Vector3()));
      if (v3.lengthSq() < 1e-8) v3.set(0, 1, 0);
      place.uGSunDir.value.copy(v3.normalize());
      place.uGSunCol.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity);
      const map = sun.shadow?.map;
      const has = !!(renderer.shadowMap.enabled && sun.castShadow && map?.depthTexture);
      const on = has && shadowTap;
      // the map stays bound when the tap is switched off (QA): only the uniform changes
      place.uGShadowMap.value = has ? map.depthTexture : null;
      if (on) place.uGShadowMatrix.value.copy(sun.shadow.matrix);
      place.uGShadowP.value.set(on ? 1 : 0, sun.shadow.intensity ?? 1, sun.shadow.bias, 0);
    } else {
      place.uGSunCol.value.set(0, 0, 0);
      place.uGShadowP.value.x = 0;
    }
    if (hemi) {
      place.uGHemiSky.value.set(hemi.color.r, hemi.color.g, hemi.color.b).multiplyScalar(hemi.intensity);
      place.uGHemiGround.value.set(hemi.groundColor.r, hemi.groundColor.g, hemi.groundColor.b).multiplyScalar(hemi.intensity);
    }
  }
  let shadowTap = true;

  /** The placement pass: a nested render into the three targets (the way a mirror renders its texture). */
  function runPlacement(renderer, camera) {
    needsPlace = false;
    readLights(renderer);
    const rt0 = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled;
    const sAuto = renderer.shadowMap.autoUpdate;
    const sNeeds = renderer.shadowMap.needsUpdate;
    const autoClear = renderer.autoClear;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(placeRT);
    // the real camera: three feeds cameraPosition and viewMatrix (fog, local lights); the quads ignore the matrices
    renderer.render(placeScene, camera);
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = sAuto;
    renderer.shadowMap.needsUpdate = sNeeds;
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(rt0, face, mip);
    stats.placements++;
  }

  // --- QA only: the texture variant of the turf-noise layer, spliced into the terrain shader (o.turfShader). Not
  // used by default: the extra code costs the terrain +0.3 … 0.9 ms on the UHD 630 even when its uniform switches
  // it off (the large terrain shader drops to SIMD8, NOTES-W11 / W-14); the geometric layer above replaces it ---
  const turfU = {
    uGTurf: { value: turfTex },
    uGTurfBand: { value: new THREE.Vector4(3, 8, 18, 25) },
    uGTurfK: { value: new THREE.Vector4(1, TURF_PERIOD, Math.log2(256 / TURF_PERIOD), 0.5) },
  };
  const turfShader = o.turfShader === true;
  if (turfShader) terrain.addShaderPatch((shader) => patchTerrainTurf(shader, turfU));

  // --- tiers ---
  let quality = null;
  let tier = GRASS_TIERS.medium;
  let tierId = 'medium';
  let fallback = false;
  const stats = { blades: 0, turf: 0, clumps: 0, cards: 0, triangles: 0, tramplers: 0, tier: tierId, updateMs: 0, placements: 0, placeTexels: 0 };

  function applyQuality() {
    tier = quality ? quality.pick(GRASS_TIERS) : GRASS_TIERS.medium;
    tierId = quality ? quality.id : 'medium';
    const bladeRange = fallback ? Math.min(tier.blades.range, GRASS_FALLBACK.bladeRange) : tier.blades.range;
    const set = (L, range, density, from, to) => {
      const S = 2 * range;
      L.place.uGPatch.value.z = S;
      L.place.uGPatch.value.w = range;
      // the inner fade-in (turf, cards): from … to; the outer thinning over `fade` of the range
      L.place.uGRange.value.set(from == null ? -2 : from, from == null ? -1 : to, tier.fade, 0.35);
      // stratified: the same number of instances in every cell of the wrapped square
      L.perCell = perCell(range, density, L.grid);
      L.count = L.perCell * L.grid * L.grid;
      L.place.uGRows.value.w = L.perCell;
      L.range = range;
    };
    set(layers.blades, bladeRange, tier.blades.density);
    set(layers.clumps, tier.clumps.range, tier.clumps.density * (fallback ? GRASS_FALLBACK.clumpDensity : 1));
    set(layers.cards, tier.cards.range, tier.cards.density, tier.cards.from, tier.cards.from + 5);
    // the turf layer takes over where the blades thin out and ends with the clumps
    set(layers.turf, tier.turf.range, tier.turf.density, bladeRange * 0.45, bladeRange * 0.95);
    turfU.uGTurfBand.value.set(bladeRange * 0.45, bladeRange * 0.9, tier.turf.range * 0.7, tier.turf.range);
    stats.tier = tierId;
    stats.full = { blades: layers.blades.count, turf: layers.turf.count, clumps: layers.clumps.count, cards: layers.cards.count };
  }

  const corner = [0, 0, 0, 0, 0, 0, 0, 0];
  /**
   * The cells of a layer's wrapped square the camera can see, nearest first (uGCells), and the instance counts of
   * the frame. A cell is dropped when it lies beyond the range, behind the camera or wholly outside the left or the
   * right frustum plane — the same test the placement pass applies per instance, on the cell's four corners (each
   * rejected set is convex, so four rejected corners reject the whole cell).
   */
  function selectCells(L, cx, cz, fx, fy, fz, rx, rz, tanH, eye, margin) {
    const G = L.grid;
    const S = L.place.uGPatch.value.z;
    const R = L.place.uGPatch.value.w;
    const cs = S / G;
    const vis = L.visible;
    vis.length = 0;
    if (L.on) {
      for (const c of L.cells) {
        // the copy of the cell nearest to the camera (what `mod` picks in the shader)
        const x0 = cs * (c.cx + G * Math.round((cx / cs - c.cx - 0.5) / G)) - cx;
        const z0 = cs * (c.cz + G * Math.round((cz / cs - c.cz - 0.5) / G)) - cz;
        const nxp = Math.max(x0, Math.min(0, x0 + cs));
        const nzp = Math.max(z0, Math.min(0, z0 + cs));
        const near = Math.hypot(nxp, nzp);
        if (near > R) continue;
        if (near > margin) {
          corner[0] = x0; corner[1] = z0; corner[2] = x0 + cs; corner[3] = z0; corner[4] = x0; corner[5] = z0 + cs; corner[6] = x0 + cs; corner[7] = z0 + cs;
          let behind = 0;
          let left = 0;
          let right = 0;
          for (let k = 0; k < 8; k += 2) {
            const dx = corner[k];
            const dz = corner[k + 1];
            const cw = dx * fx + dz * fz + Math.abs(fy) * (eye + 0.7 * Math.hypot(dx, dz));
            const vx = dx * rx + dz * rz;
            if (cw < -margin) behind++;
            if (vx > cw * tanH + margin) right++;
            if (-vx > cw * tanH + margin) left++;
          }
          if (behind === 4 || left === 4 || right === 4) continue;
        }
        c.d = Math.hypot(x0 + cs / 2, z0 + cs / 2);
        vis.push(c);
      }
      vis.sort((a, b) => a.d - b.d);
    }
    const cells = L.place.uGCells.value;
    for (let i = 0; i < vis.length; i++) cells[i] = vis[i].id;
    const n = vis.length * L.perCell;
    const rows = Math.ceil(n / PLACE_WIDTH);
    L.place.uGRows.value.y = n;
    L.place.uGQuad.value.set(-1 + (2 * L.row0) / placeH, -1 + (2 * (L.row0 + rows)) / placeH);
    L.placeMesh.visible = n > 0;
    L.mesh.geometry.instanceCount = n;
    L.mesh.visible = n > 0;
    L.drawn = n;
    return rows * PLACE_WIDTH;
  }
  applyQuality();

  // --- tramplers ---
  const tramplers = [];
  function addTrampler({ radius = 0.5, lag = 0.35 } = {}) {
    const t = {
      x: 0, y: -1e5, z: 0, radius, lag, tx: 0, ty: -1e5, tz: 0, fresh: true, active: true,
      /** The foot / body position in world metres (the sphere's centre is at the ground under it). */
      set(X, Y, Z) {
        t.x = X;
        t.y = Y;
        t.z = Z;
        if (t.fresh) {
          t.tx = X;
          t.ty = Y;
          t.tz = Z;
          t.fresh = false;
        }
      },
      remove() {
        const i = tramplers.indexOf(t);
        if (i >= 0) tramplers.splice(i, 1);
      },
    };
    tramplers.push(t);
    return t;
  }
  const spheres = [];

  // --- wind gusts: base sway, a gust every 4-7 s (TERV 7.4) ---
  const gustR = rng(555);
  let clock = 0;
  let gustAt = 3;
  let gustLen = 2.5;
  let windScale = 1;

  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  /** Metres added around the frustum (blade lean, clump width, cards); QA sets it huge to switch the cull off. */
  let cullMargin = 0.8;

  const api = {
    root,
    layers,
    stats,
    uniforms: shared,
    placeUniforms: place,
    placeTarget: placeRT,
    turfUniforms: turfU,
    maskTexture: maskTex,
    colour,
    addTrampler,
    tramplers,
    exclude,
    /** W-40b: a tile's array slot (−1: not resident) — a streamed terrain calls it through terrain.stream.onSlot. */
    setSlot,
    /** Density mask value at a world point (0..1) — QA. */
    maskAt(X, Z) {
      const i = Math.floor((X - maskX0) * MASK_PER_M);
      const j = Math.floor((Z - maskZ0) * MASK_PER_M);
      return i < 0 || j < 0 || i >= mw || j >= mh ? 0 : maskData[j * mw + i] / 255;
    },
    get tier() {
      return tier;
    },
    /** The G4 fallback of TERV 8.4 (uniforms and instance counts only). */
    setFallback(on) {
      fallback = !!on;
      applyQuality();
    },
    /** QA / measurements: layers on / off ({ blades, clumps, cards, turf }); no program change. */
    setLayers(s = {}) {
      for (const k of ['blades', 'turf', 'clumps', 'cards']) if (k in s) layers[k].on = !!s[k];
      if (turfShader && 'turfShader' in s) turfU.uGTurfK.value.x = s.turfShader ? 1 : 0;
      applyQuality();
    },
    setVisible(on) {
      root.visible = !!on;
    },
    /** QA: the view cull of the placement pass on / off. */
    setCull(on) {
      cullMargin = on ? 0.8 : 1e6;
    },
    /** QA: the dynamic shadow tap on / off (a uniform). */
    setShadowTap(on) {
      shadowTap = !!on;
    },
    /** Wind strength scale (1 = the default breeze; the mist is nearly still). */
    setWind(k) {
      windScale = k;
    },
    /**
     * QA: reads the placement of a layer back (slow: a GPU read-back). Returns { count (instances submitted), full
     * (instances of the whole wrapped square), cells, kept, positions: Float32Array (4 per instance) } of the last
     * placement pass. target 0: x, y, z, id + keep / 2 (0 = rejected); 1: lit colour × fog transmittance, tip gain;
     * 2: in-scattered fog colour, packed normal.
     */
    readPlacement(renderer, name, target = 0) {
      const L = layers[name];
      const n = L.drawn || 0;
      const rows = Math.ceil(n / PLACE_WIDTH);
      const buf = new Float32Array(PLACE_WIDTH * Math.max(1, rows) * 4);
      if (rows) renderer.readRenderTargetPixels(placeRT, 0, L.row0, PLACE_WIDTH, rows, buf, undefined, target);
      let kept = 0;
      if (target === 0) for (let i = 0; i < n; i++) if (buf[i * 4 + 3] > 0) kept++;
      return { count: n, full: L.count, cells: L.visible.length, kept, positions: buf.subarray(0, n * 4) };
    },
    /** Once per render frame, after the camera moved. dtS: seconds since the last frame (wind, trampling lag). */
    update(camera, dtS = 1 / 60) {
      const t0 = performance.now();
      if (!quality && ctx.core?.pipeline?.quality) {
        quality = ctx.core.pipeline.quality;
        quality.onChange(applyQuality);
        applyQuality();
      }
      clock += dtS;
      camera.updateMatrixWorld();
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      // the placement pass rejects instances outside the left / right frustum planes (shaders/grass.glsl.js)
      const P = camera.projectionMatrix.elements;
      const W = camera.matrixWorld.elements;
      const rl = Math.hypot(W[0], W[2]) || 1;
      let eye = camPos.y - hf.heightNoHole(camPos.x, camPos.z);
      if (!(eye === eye)) eye = 2;
      eye = Math.max(0.2, eye);
      place.uGView.value.set(fwd.x, fwd.z, fwd.y, eye);
      place.uGCull.value.set(W[0] / rl, W[2] / rl, 1 / P[0], cullMargin);
      let tris = 0;
      let texels = 0;
      for (const [name, L] of Object.entries(layers)) {
        L.place.uGPatch.value.x = camPos.x;
        L.place.uGPatch.value.y = camPos.z;
        // only the cells in view are placed and drawn
        texels += selectCells(L, camPos.x, camPos.z, fwd.x, fwd.y, fwd.z, W[0] / rl, W[2] / rl, 1 / P[0], eye, cullMargin);
        stats[name] = L.drawn;
        tris += L.drawn * L.tris;
      }
      stats.triangles = tris;
      stats.placeTexels = texels;
      needsPlace = true;
      // wind
      if (clock > gustAt + gustLen) {
        gustAt = clock + 4 + 3 * gustR();
        gustLen = 1.8 + 1.4 * gustR();
      }
      const gp = (clock - gustAt) / gustLen;
      const gust = gp > 0 && gp < 1 ? Math.sin(gp * Math.PI) ** 2 : 0;
      shared.uGWind.value.z = windScale * (0.55 + 0.9 * gust);
      shared.uGWind.value.w = clock;
      // trampling spheres: every trampler and its lagging follower (the grass springs back behind the feet);
      // the 8 nearest to the camera are used
      spheres.length = 0;
      for (const t of tramplers) {
        if (!t.active) continue;
        const k = dtS > 0 ? 1 - Math.exp(-dtS / t.lag) : 0;
        t.tx += (t.x - t.tx) * k;
        t.ty += (t.y - t.ty) * k;
        t.tz += (t.z - t.tz) * k;
        spheres.push([t.x, t.y, t.z, t.radius], [t.tx, t.ty, t.tz, t.radius * 0.85]);
      }
      if (spheres.length > MAX_TRAMPLERS) {
        const d = (s) => (s[0] - camPos.x) ** 2 + (s[2] - camPos.z) ** 2;
        spheres.sort((a, b) => d(a) - d(b));
        spheres.length = MAX_TRAMPLERS;
      }
      for (let i = 0; i < spheres.length; i++) trample[i].set(...spheres[i]);
      shared.uGTrampleN.value = spheres.length;
      stats.tramplers = spheres.length;
      stats.updateMs = performance.now() - t0;
    },
    dispose() {
      root.removeFromParent();
      for (const L of Object.values(layers)) {
        L.mesh.geometry.dispose();
        L.material.dispose();
        L.placeMesh.geometry.dispose();
        L.placeMaterial.dispose();
      }
      placeRT.dispose();
      offSlot?.();
      for (const t of [windTex, slotTex, maskTex]) t.dispose();
    },
  };
  return api;
}
