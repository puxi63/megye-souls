// The terrain of an area (W-11, TERV 7.1 / 7.3 / 7.4, D-07): 64 m tiles at LOD0–3 (1 / 2 / 4 / 8 m grids) with
// skirts and edge stitching, drawn as ONE instanced draw per LOD (plus one per barrow-mouth tile, whose LOD0 mesh has
// the holes), all with one MeshStandardMaterial program (shaders/terrain.glsl.js).
//
// All tile data lives in texture arrays, one layer per tile slot, so a tile switch (LOD, visibility) only rewrites a
// few instance attributes — nothing is uploaded or compiled while playing:
//   uTHeight  R32F 65²     the heights (vertex texelFetch)
//   uTData    RGBA8 65²    macro normal x/z, macro colour variation, cavity (computed here from the heights)
//   uTSplat   RGBA8 128²   layer weights: grass, chalk/path, soil, lichen rock (the baked RGB + the implied fourth)
//   uTLight   RGBA8 128²   the baked light map of W-16 (R AO, G sun, B moon, A cavity mask); until then a neutral
//                          one-layer stand-in (AO = 1, lit), the same fetch
//   uTAlbedo / uTNormal    the 4 detail layers (W-28: the photo pack of the texture tier, src/render/texpack.js —
//                          1024² "Közepes" / 2048² "Magas"; sRGB colour; normal x/y + height)
//   uTOrm                  W-28 "Magas" only: AO, roughness, height (1024²); the "Magas" program variant reads it
//
//   const terrain = await loadTerrain(ctx, { area: 'barrow-downs', scene, phys: getPhysWorld(ctx) });
//   // every render frame, before the scene is drawn (the scene's render() / a system's render()):
//   terrain.update(camera);
//   terrain.heightAt(X, Z) · terrain.sample(X, Z, out) · terrain.heightAtMap(x, y) · mapToWorld / worldToMap
//   terrain.setMaxDistance(m)          W-12: e.g. 128 in thick fog (the third ring is not drawn)
//   terrain.setShadowChannel('sun' | 'moon' | 'none')   W-12: which baked shadow channel darkens the direct light
//   terrain.setLightmapTile(tx, tz, rgba)               W-16: a 128² RGBA8 light map for a world tile (the baked
//                                                       light/<tx>_<ty>.png maps load by default; { lightmaps: false } skips them)
//   terrain.addShaderPatch((shader) => …)               W-12 / W-14: before the first compile (fog, local lights, …)
//   terrain.stats → { tiles, drawn: [n per LOD], draws, triangles, updateMs, changes }
//
// W-31: under the stylized style (src/render/style.js styleActive()) the terrain is the LOW-POLY branch
// (src/world/lowpoly.js): the vertex heights are snapped onto the 2 m planes where the ground is smooth (2 m facets,
// the physics keeps the 1 m samples), no photo detail layers are loaded (1×1 stand-ins keep the uniform names), and
// the per-area palette + painted patch maps (assets/world/<area>/lowpoly/, tools/terrainbake/lowpoly.mjs; without them
// DEFAULT_LOWPOLY and no patches) colour it. terrain.lowpoly → { config, snapped, kept, paint } (QA).
import * as THREE from 'three';
import { TERRAIN_TIERS } from '../data/quality/terrain.js';
import { TEXTURE_TIERS } from '../data/quality/textures.js';
import { patchTerrainShader } from '../render/shaders/terrain.glsl.js';
import { styleActive } from '../render/style.js';
import { getTexPack, sceneOf } from '../render/texpack.js';
import { loadHeightfield, mapToWorld, SAMPLES, SPLAT_SIZE, TILE, worldToMap } from './heightfield.js';
import { hexToLinear, lowpolyConfig, shaderParams, snapHeights } from './lowpoly.js';
import { createTileGrid, createTileStreamer, gridGeometryData, LOD_COUNT, LOD_STEPS, STREAM_WAIT } from './tiles.js';

export { mapToWorld, worldToMap };

export const LAYERS = ['grass', 'chalk', 'soil', 'rock'];
/** Detail texture period near / far (TERV 7.4: 2 m and 9 m). */
export const SCALE_NEAR = 2;
export const SCALE_FAR = 9;

/** Per-layer roughness and detail-normal strength (grass, chalk, soil, rock). */
const LAYER_ROUGH = [0.95, 0.82, 0.92, 0.78];
const LAYER_NORMAL = [0.9, 0.7, 0.8, 0.8];

// ------------------------------------------------------------------------------------------------- data helpers

/** Decodes a PNG/JPG byte buffer to RGBA bytes without colour or alpha processing. */
async function decodeImage(buf, type) {
  const bmp = await createImageBitmap(new Blob([buf], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const out = { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
  bmp.close();
  return out;
}

/** Small deterministic value noise (macro colour variation; no texture fetch for it at run time). */
function hash(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The per-tile data texels: macro normal (x, z), macro variation, cavity. Uses the neighbours across tile edges. */
function tileDataTexels(hf, t, out, o, j0 = 0, j1 = SAMPLES) {
  const H = (X, Z) => {
    const v = hf.heightNoHole(X, Z);
    return v === v ? v : NaN;
  };
  for (let j = j0; j < j1; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      const X = t.tx * TILE + i;
      const Z = t.tz * TILE + j;
      const h0 = t.h[j * SAMPLES + i];
      let hxa = H(X - 1, Z);
      let hxb = H(X + 1, Z);
      let hza = H(X, Z - 1);
      let hzb = H(X, Z + 1);
      if (hxa !== hxa) hxa = h0;
      if (hxb !== hxb) hxb = h0;
      if (hza !== hza) hza = h0;
      if (hzb !== hzb) hzb = h0;
      const gx = (hxb - hxa) / 2;
      const gz = (hzb - hza) / 2;
      const l = Math.hypot(gx, 1, gz);
      // cavity: hollows (positive Laplacian over 2 m) darken the ambient light a little
      let lap = 0;
      let n = 0;
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const v = H(X + dx, Z + dz);
        if (v === v) {
          lap += v;
          n++;
        }
      }
      lap = n ? lap / n - h0 : 0;
      const cav = Math.min(1, Math.max(0.5, 1 - lap * 0.5));
      const mac = 0.55 * vnoise(X / 23 + 17.3, Z / 23 - 4.1) + 0.3 * vnoise(X / 8.5, Z / 8.5) + 0.15 * vnoise(X / 61, Z / 61);
      const p = o + (j * SAMPLES + i) * 4;
      out[p] = Math.round((-gx / l) * 127.5 + 127.5);
      out[p + 1] = Math.round((-gz / l) * 127.5 + 127.5);
      out[p + 2] = Math.round(Math.min(1, Math.max(0, (mac - 0.2) / 0.6)) * 255);
      out[p + 3] = Math.round(cav * 255);
    }
  }
}

function arrayTexture(data, w, h, d, { format = THREE.RGBAFormat, type = THREE.UnsignedByteType, srgb = false, filter = 'mip', wrap = false } = {}) {
  const t = new THREE.DataArrayTexture(data, w, h, d);
  t.format = format;
  t.type = type;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (filter === 'nearest') {
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
  } else if (filter === 'linear') {
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
  } else {
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
  }
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// ----------------------------------------------------------------------------------------------------- geometry

function instancedGeometry(position, index, cap) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', position);
  g.setIndex(index);
  const aTile = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  const aNb = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  aTile.setUsage(THREE.DynamicDrawUsage);
  aNb.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aTile', aTile);
  g.setAttribute('aNb', aNb);
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
  return g;
}

// ------------------------------------------------------------------------------------------------------- loader

/**
 * Loads and builds the terrain of an area.
 * @param {object} ctx           the game context (assets, core, phys …)
 * @param {object} [o]
 * @param {string} [o.area]      folder under assets/world/
 * @param {THREE.Object3D} [o.scene]  where the terrain group is added (default ctx.scene)
 * @param {object} [o.phys]      a physics world (W-05 getPhysWorld) to feed; default ctx.phys when present
 * @param {(stage: string, done: number, total: number) => void} [o.onProgress]
 */
export async function loadTerrain(ctx, o = {}) {
  const t0 = performance.now();
  const area = o.area || 'barrow-downs';
  const base = `assets/world/${area}/`;
  const assets = ctx.assets;
  const bin = (u) => (assets ? assets.bin(u) : fetch(u).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${u}: HTTP ${r.status}`)))));
  const json = (u) => (assets ? assets.json(u) : fetch(u).then((r) => r.json()));
  const progress = o.onProgress || (() => {});
  // W-31: the low-poly branch of the stylized style (decided before any compile, like the style itself)
  const lowpoly = styleActive();

  // heights (CPU) and the physics
  const hf = await loadHeightfield({ base, bin, json });
  progress('heights', hf.tiles.length, hf.tiles.length);
  const phys = o.phys ?? ctx.phys ?? null;
  const tiles = hf.tiles;
  // W-40a: the STREAMED variant (o.stream): the CPU heights of every tile stay loaded (heightAt, the props' ground,
  // the bake checks — 8 KB a tile), but the GPU array layers are a POOL of `pool` slots and the physics heightfield
  // holds only the resident tiles: createTileStreamer (tiles.js) loads a tile's splat / paint maps when the focus
  // comes within `loadRadius`, builds its layer data in budgeted slices, attaches it (one layer upload per texture,
  // the physics tile) and unloads it beyond `unloadRadius`. Areas with barrow-mouth holes keep the preloaded path.
  const streamed = !!o.stream && !tiles.some((t) => t.holeCount > 0);
  const SO = streamed ? { pool: 30, loadRadius: 128, unloadRadius: 192, ahead: 40, budgetMs: 3, maxLoads: 2, maxUploads: 1, ...o.stream } : null;
  if (phys?.terrain && !streamed) hf.feedPhysics(phys.terrain);
  const cap = streamed ? Math.max(1, Math.min(tiles.length, SO.pool | 0)) : tiles.length;
  // per-tile arrays
  const heightData = new Float32Array(SAMPLES * SAMPLES * cap);
  const dataData = new Uint8Array(SAMPLES * SAMPLES * 4 * cap);
  const splatData = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4 * cap);
  let skirt = 0.5;
  const lp = { snapped: 0, kept: 0, paint: false, config: null };
  /** The height layer of a tile into a slot (the low-poly snap under the stylized style). */
  const writeHeights = (t, slot) => {
    if (lowpoly) {
      const s = snapHeights(t.h, { holes: t.holes });
      heightData.set(s.h, slot * SAMPLES * SAMPLES);
      return s;
    }
    heightData.set(t.h, slot * SAMPLES * SAMPLES);
    return null;
  };
  /** The splat layer of a tile into a slot (RGB + the implied fourth layer). */
  const writeSplat = (img, slot) => {
    const off = slot * SPLAT_SIZE * SPLAT_SIZE * 4;
    const d = img.data;
    for (let i = 0; i < SPLAT_SIZE * SPLAT_SIZE; i++) {
      const r = d[i * 4];
      const g = d[i * 4 + 1];
      const b = d[i * 4 + 2];
      splatData[off + i * 4] = r;
      splatData[off + i * 4 + 1] = g;
      splatData[off + i * 4 + 2] = b;
      splatData[off + i * 4 + 3] = Math.max(0, 255 - r - g - b);
    }
  };
  const decodeTileImage = async (dir, t) => {
    const img = await decodeImage(await bin(`${base}${dir}/${t.tx}_${t.ty}.png`), 'image/png');
    if (img.w !== SPLAT_SIZE || img.h !== SPLAT_SIZE) throw new Error(`terrain: ${dir} ${t.tx}_${t.ty} is ${img.w}x${img.h}`);
    return img;
  };
  tiles.forEach((t, slot) => {
    t.slot = streamed ? -1 : slot;
    if (!streamed) {
      const s = writeHeights(t, slot);
      if (s) {
        lp.snapped += s.snapped;
        lp.kept += s.kept;
      }
      tileDataTexels(hf, t, dataData, slot * SAMPLES * SAMPLES * 4);
    }
    // skirt depth: the largest drop between an edge sample and the LOD3 edge segment over it (+ margin)
    for (let k = 0; k <= 64; k++) {
      const a = Math.floor(k / 8) * 8;
      const b = Math.min(64, a + 8);
      const f = (k - a) / 8;
      for (const [hk, ha, hb] of [
        [t.h[k * SAMPLES], t.h[a * SAMPLES], t.h[b * SAMPLES]],
        [t.h[k * SAMPLES + 64], t.h[a * SAMPLES + 64], t.h[b * SAMPLES + 64]],
        [t.h[k], t.h[a], t.h[b]],
        [t.h[64 * SAMPLES + k], t.h[64 * SAMPLES + a], t.h[64 * SAMPLES + b]],
      ]) skirt = Math.max(skirt, Math.abs(hk - (ha + (hb - ha) * f)) + 0.5);
    }
  });
  let done = 0;
  if (!streamed) {
    await Promise.all(tiles.map(async (t) => {
      writeSplat(await decodeTileImage('splat', t), t.slot);
      progress('splat', ++done, tiles.length);
    }));
  }

  // detail layers (W-28: the photo pack of the active texture tier)
  const pack = getTexPack(ctx);
  /** Loads the layer arrays of a texture tier: { tid, LS, albedo, normal, orm (Magas only) }. */
  async function loadLayers(tid) {
    const tier = TEXTURE_TIERS[tid];
    const kinds = tier.high ? ['albedo', 'normal', 'orm'] : ['albedo', 'normal'];
    const imgs = await Promise.all(LAYERS.flatMap((l) => kinds.map(async (k) => decodeImage(await pack.bin(pack.url(l, k, tid)), 'image/jpeg'))));
    const arr = (ki, srgb) => {
      const list = LAYERS.map((_, i) => imgs[i * kinds.length + ki]);
      const S = list[0].w;
      const data = new Uint8Array(S * S * 4 * LAYERS.length);
      list.forEach((im, i) => {
        if (im.w !== S || im.h !== S) throw new Error(`terrain: layer ${LAYERS[i]} ${kinds[ki]} is not ${S}²`);
        data.set(im.data, i * S * S * 4);
      });
      const t = arrayTexture(data, S, S, LAYERS.length, { srgb, wrap: true });
      t.anisotropy = tier.aniso;
      return t;
    };
    return { tid, LS: imgs[0].w, albedo: arr(0, true), normal: arr(1, false), orm: tier.high ? arr(2, false) : null };
  }
  /** W-31: the low-poly branch loads no photo layers; 1×1 stand-ins (layer 0 = the palette grass: grass.js turf colour). */
  function standInLayers(grassHex) {
    const g = hexToLinear(grassHex).map((c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));
    const alb = new Uint8Array(4 * LAYERS.length);
    for (let i = 0; i < LAYERS.length; i++) alb.set([...g, 255], i * 4);
    const nrm = new Uint8Array(4 * LAYERS.length).fill(128);
    return { tid: pack.id, LS: 1, albedo: arrayTexture(alb, 1, 1, LAYERS.length, { srgb: true, filter: 'linear' }), normal: arrayTexture(nrm, 1, 1, LAYERS.length, { filter: 'linear' }), orm: null };
  }
  // W-31: the low-poly palette and the painted patch maps (baked; optional)
  let lpIndex = null;
  let paintData = null;
  if (lowpoly) {
    // (only areas baked with a `lowpoly` section have the files: height/index.json says so — no 404 elsewhere)
    if (hf.index.lowpoly) lpIndex = await json(`${base}lowpoly/index.json`);
    paintData = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4 * cap);
    if (lpIndex) {
      if (!streamed) {
        await Promise.all(tiles.map(async (t) => {
          paintData.set((await decodeTileImage('lowpoly', t)).data, t.slot * SPLAT_SIZE * SPLAT_SIZE * 4);
        }));
      }
      lp.paint = true;
    }
    lp.config = lowpolyConfig(lpIndex?.config || null);
  }
  let layers = lowpoly ? standInLayers(lp.config.palette.grass) : await loadLayers(pack.id);
  const LS = layers.LS;
  progress('layers', 1, 1);

  const texHeight = arrayTexture(heightData, SAMPLES, SAMPLES, cap, { format: THREE.RedFormat, type: THREE.FloatType, filter: 'nearest' });
  const texData = arrayTexture(dataData, SAMPLES, SAMPLES, cap);
  const texSplat = arrayTexture(splatData, SPLAT_SIZE, SPLAT_SIZE, cap);
  // W-16: the baked light maps (tools/lightbake/terrainlight.mjs: R sky / AO, G morning-sun shadow, B moon shadow;
  // RGB PNG, alpha 255 here), one layer per tile slot; without them a neutral 4×4 stand-in (AO 1, no baked shadow)
  let lightData = null;
  // (W-40a: a streamed area has no baked light maps yet — the neutral stand-in)
  if (!streamed && o.lightmaps !== false && hf.index.lightmaps !== false) {
    let li = null;
    try {
      li = await json(`${base}light/index.json`);
    } catch {
      li = null;
    }
    if (li && li.size === SPLAT_SIZE) {
      lightData = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4 * cap).fill(255);
      await Promise.all(tiles.map(async (t) => {
        const img = await decodeImage(await bin(`${base}light/${t.tx}_${t.ty}.png`), 'image/png');
        if (img.w !== SPLAT_SIZE || img.h !== SPLAT_SIZE) throw new Error(`terrain: light map ${t.tx}_${t.ty} is ${img.w}x${img.h}`);
        const off = t.slot * SPLAT_SIZE * SPLAT_SIZE * 4;
        const d = img.data;
        for (let i = 0; i < SPLAT_SIZE * SPLAT_SIZE; i++) {
          lightData[off + i * 4] = d[i * 4];
          lightData[off + i * 4 + 1] = d[i * 4 + 1];
          lightData[off + i * 4 + 2] = d[i * 4 + 2];
        }
      }));
      progress('light', 1, 1);
    }
  }
  let texLight;
  if (lightData) texLight = arrayTexture(lightData, SPLAT_SIZE, SPLAT_SIZE, cap, { filter: 'linear' });
  else {
    const neutral = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) neutral.set([255, 255, 255, 0], i * 4);
    texLight = arrayTexture(neutral, 4, 4, 1, { filter: 'linear' });
  }
  const ormStandIn = arrayTexture(new Uint8Array([255, 217, 128, 255]), 1, 1, 1, { filter: 'linear' });

  // uniforms (shared by every tile; tier switches only touch these)
  const U = {
    uTHeight: { value: texHeight },
    uTData: { value: texData },
    uTSplat: { value: texSplat },
    uTLight: { value: texLight },
    uTAlbedo: { value: layers.albedo },
    uTNormal: { value: layers.normal },
    uTOrm: { value: layers.orm || ormStandIn },
    uTHigh: { value: new THREE.Vector4(0, 1, 0, 0) },
    uTSkirt: { value: Math.ceil(skirt * 10) / 10 },
    uTStitch: { value: 1 },
    uTScale: { value: new THREE.Vector4(SCALE_NEAR, SCALE_FAR, Math.log2(LS / SCALE_NEAR), Math.log2(LS / SCALE_FAR)) },
    uTBand: { value: new THREE.Vector4(16, 24, 16, 20) },
    uTSteep: { value: new THREE.Vector4(Math.cos((40 * Math.PI) / 180), 0, -0.25, 1) },
    uTLayerRough: { value: new THREE.Vector4(...LAYER_ROUGH) },
    uTLayerNrm: { value: new THREE.Vector4(...LAYER_NORMAL) },
    uTMacro: { value: new THREE.Vector4(0.12, 0.6, 0.6, 0) },
    uTShadowMask: { value: new THREE.Vector2(1, 0) },
    uTDebug: { value: 0 },
  };
  let texPaint = null;
  if (lowpoly) {
    texPaint = arrayTexture(paintData, SPLAT_SIZE, SPLAT_SIZE, cap, { filter: 'linear' });
    let hMin = Infinity;
    let hMax = -Infinity;
    for (const t of tiles) {
      hMin = Math.min(hMin, t.min);
      hMax = Math.max(hMax, t.max);
    }
    const sp = shaderParams(lp.config, hMin, hMax);
    U.uTPaint = { value: texPaint };
    U.uTPal = { value: sp.pal };
    U.uTLP = { value: [sp.p0, sp.p1, sp.p2, sp.p3].map((v) => new THREE.Vector4(...v)) };
  }
  const skirtDefault = U.uTSkirt.value;

  const patches = [];
  /** The terrain material; `high` = the W-28 "Magas" variant (its own program, compiled only when that tier is used). */
  const makeMaterial = (high) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    m.name = high ? 'souls-terrain-high' : 'souls-terrain';
    if (high) m.defines = { SOULS_TEX_HIGH: '' };
    m.onBeforeCompile = (shader) => patchTerrainShader(shader, THREE.ShaderChunk, U, patches);
    m.customProgramCacheKey = () => `souls-terrain:${patches.length}${high ? ':hi' : ''}${lowpoly ? ':lp' : ''}`;
    return m;
  };
  const materialMedium = makeMaterial(false);
  let materialHigh = null;
  const variant = (tid) => (TEXTURE_TIERS[tid].high ? (materialHigh ||= makeMaterial(true)) : materialMedium);
  let material = variant(layers.tid);
  /** Points the uniforms at a layer set (texture size → the LOD offsets; the tier's ORM / parallax constants). */
  function useLayers(L) {
    const tier = TEXTURE_TIERS[L.tid];
    U.uTAlbedo.value = L.albedo;
    U.uTNormal.value = L.normal;
    U.uTOrm.value = L.orm || ormStandIn;
    U.uTScale.value.set(SCALE_NEAR, SCALE_FAR, Math.log2(L.LS / SCALE_NEAR), Math.log2(L.LS / SCALE_FAR));
    U.uTHigh.value.set(tier.parallax?.depth ?? 0, tier.parallax?.fade ?? 1, tier.aoK, tier.roughK);
  }
  useLayers(layers);

  // the tile grid
  const grid = createTileGrid({ tileSize: TILE });
  const lodGeo = LOD_STEPS.map((s) => gridGeometryData(s));
  const lodPos = lodGeo.map((g) => new THREE.BufferAttribute(g.positions, 3));
  const root = new THREE.Group();
  root.name = 'terrain';
  const lodMeshes = LOD_STEPS.map((s, l) => {
    const m = new THREE.Mesh(instancedGeometry(lodPos[l], new THREE.BufferAttribute(lodGeo[l].index, 1), cap), material);
    m.name = `terrain-lod${l}`;
    // near rings first (early depth rejection of the far ones); within a draw the tiles are sorted nearest first
    m.renderOrder = l;
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = false;
    m.matrixAutoUpdate = true;
    root.add(m);
    return m;
  });
  const holeMeshes = [];
  for (const t of tiles) {
    const tile = grid.add({ tx: t.tx, tz: t.tz, ty: t.ty, slot: t.slot, min: t.min - U.uTSkirt.value, max: t.max, forceLod0: t.holeCount > 0, holeMesh: null, resident: !streamed, src: t });
    tile.box = new THREE.Box3(new THREE.Vector3(tile.x0, tile.min, tile.z0), new THREE.Vector3(tile.x0 + TILE, tile.max, tile.z0 + TILE));
    if (t.holeCount > 0) {
      const g = gridGeometryData(1, t.holes);
      const holeIndex = new THREE.BufferAttribute(g.index, 1);
      const m = new THREE.Mesh(instancedGeometry(lodPos[0], holeIndex, 1), material);
      m.userData.holeIndex = holeIndex;
      m.name = `terrain-holes-${t.tx}_${t.ty}`;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.position.set(tile.x0 + TILE / 2, 0, tile.z0 + TILE / 2);
      const a = m.geometry.getAttribute('aTile');
      a.array.set([-TILE / 2, -TILE / 2, t.slot, 1]);
      m.visible = false;
      root.add(m);
      tile.holeMesh = m;
      holeMeshes.push(m);
    }
  }
  (o.scene || ctx.scene)?.add(root);

  // W-40a: the streamer of a streamed area (load → build in slices → attach / unload; tiles.js createTileStreamer)
  let streamer = null;
  const freeSlots = [];
  /** W-40b: (tile, slot | -1) callbacks on every attach / unload — the grass's tile-slot map (src/world/grass.js). */
  const slotListeners = [];
  const streamStats = { attaches: 0, unloads: 0, layerUploads: 0, physTiles: 0, waitSlot: 0, buildMs: 0 };
  if (streamed) {
    for (let s = cap - 1; s >= 0; s--) freeSlots.push(s);
    const b = hf.bounds;
    const gridTile = (st) => grid.get(st.tx + b.tx0, st.tz + b.tz0);
    const upload = (slot) => {
      for (const tex of [texHeight, texData, texSplat, texPaint]) {
        if (!tex) continue;
        tex.addLayerUpdate(slot);
        tex.needsUpdate = true;
      }
      streamStats.layerUploads++;
    };
    streamer = createTileStreamer({
      cols: b.tx1 - b.tx0 + 1,
      rows: b.tz1 - b.tz0 + 1,
      origin: [b.tx0 * TILE, b.tz0 * TILE],
      tileSize: TILE,
      loadRadius: SO.loadRadius,
      unloadRadius: SO.unloadRadius,
      ahead: SO.ahead,
      budgetMs: SO.budgetMs,
      maxLoads: SO.maxLoads,
      maxUploads: SO.maxUploads,
      async load(st) {
        const g = gridTile(st);
        if (!g) return null;
        const t = g.src;
        const [splat, paint] = await Promise.all([decodeTileImage('splat', t), lowpoly && lp.paint ? decodeTileImage('lowpoly', t) : null]);
        return { g, t, splat, paint };
      },
      *build(st, d) {
        if (!d) return null;
        while (!freeSlots.length) {
          streamStats.waitSlot++;
          yield STREAM_WAIT; // W-68: tells the streamer to stop stepping this tile and evict an unwanted one
        }
        const slot = freeSlots.pop();
        st.wslot = slot;
        const t0 = performance.now();
        writeHeights(d.t, slot);
        yield;
        // (in row slices: the macro data is the heaviest part of a tile's build)
        for (let j = 0; j < SAMPLES; j += 9) {
          tileDataTexels(hf, d.t, dataData, slot * SAMPLES * SAMPLES * 4, j, Math.min(SAMPLES, j + 9));
          yield;
        }
        writeSplat(d.splat, slot);
        if (paintData) {
          if (d.paint) paintData.set(d.paint.data, slot * SPLAT_SIZE * SPLAT_SIZE * 4);
          else paintData.fill(0, slot * SPLAT_SIZE * SPLAT_SIZE * 4, (slot + 1) * SPLAT_SIZE * SPLAT_SIZE * 4);
        }
        streamStats.buildMs += performance.now() - t0;
        st.wslot = -1;
        return { slot, g: d.g, t: d.t };
      },
      attach(st, r) {
        if (!r) return;
        r.g.slot = r.t.slot = r.slot;
        r.g.resident = true;
        upload(r.slot);
        for (const fn of slotListeners) fn(r.t, r.slot); // W-40b: the grass's tile-slot map follows the stream
        if (phys?.terrain) {
          phys.terrain.setTile(r.t.tx, r.t.tz, r.t.u16, { base: hf.index.base, scale: hf.index.scale, holes: r.t.holes });
          streamStats.physTiles++;
        }
        streamStats.attaches++;
      },
      unload(st, r) {
        if (!r) return;
        r.g.resident = false;
        r.g.slot = r.t.slot = -1;
        freeSlots.push(r.slot);
        for (const fn of slotListeners) fn(r.t, -1); // W-40b
        if (phys?.terrain) {
          phys.terrain.removeTile(r.t.tx, r.t.tz);
          streamStats.physTiles--;
        }
        streamStats.unloads++;
      },
      // a tile dropped while building gives its slot back
      discard(st, r) {
        const s0 = r ? r.slot : st.wslot ?? -1;
        if (s0 >= 0) freeSlots.push(s0);
        st.wslot = -1;
      },
    });
  }

  // per-frame update
  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  const camPos = new THREE.Vector3();
  const stats = { tiles: tiles.length, drawn: [0, 0, 0, 0], holeTiles: 0, draws: 0, triangles: 0, updateMs: 0, changes: 0, loadMs: 0, skirt: U.uTSkirt.value };
  let quality = null;
  let force = true;

  function writeInstances(res) {
    let tris = 0;
    let draws = 0;
    for (let l = 0; l < LOD_COUNT; l++) {
      const mesh = lodMeshes[l];
      const list = res.byLod[l];
      let n = 0;
      let cx = 0;
      let cz = 0;
      for (const t of list) {
        if (t.holeMesh) continue;
        cx += t.x0 + TILE / 2;
        cz += t.z0 + TILE / 2;
        n++;
      }
      if (n) {
        cx = Math.round(cx / n);
        cz = Math.round(cz / n);
      }
      mesh.position.set(cx, 0, cz);
      // W-09b: update() runs inside scene.onBeforeRender, i.e. AFTER three's scene.updateMatrixWorld() of this frame.
      // Without this the draw used last frame's matrixWorld with this frame's tile offsets: every time the visible
      // set (and so the centroid) changed, the whole LOD ring was drawn shifted for one frame — the "flash" of a fast
      // camera turn (a turn culls and adds tiles every frame).
      mesh.updateWorldMatrix(false, false);
      const g = mesh.geometry;
      const aT = g.getAttribute('aTile');
      const aN = g.getAttribute('aNb');
      let k = 0;
      for (const t of list) {
        if (t.holeMesh) continue;
        aT.array[k * 4] = t.x0 - cx;
        aT.array[k * 4 + 1] = t.z0 - cz;
        aT.array[k * 4 + 2] = t.slot;
        aT.array[k * 4 + 3] = LOD_STEPS[l];
        aN.array.set(t.nb, k * 4);
        k++;
      }
      g.instanceCount = n;
      mesh.visible = n > 0;
      for (const a of [aT, aN]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, Math.max(4, n * 4));
        a.needsUpdate = true;
      }
      stats.drawn[l] = n;
      if (n) {
        draws++;
        tris += (g.index.count / 3) * n;
      }
    }
    stats.holeTiles = 0;
    for (const m of holeMeshes) m.visible = false;
    for (const t of res.byLod[0]) {
      if (!t.holeMesh) continue;
      const g = t.holeMesh.geometry;
      const aN = g.getAttribute('aNb');
      aN.array.set(t.nb, 0);
      aN.needsUpdate = true;
      g.getAttribute('aTile').needsUpdate = true;
      g.instanceCount = 1;
      t.holeMesh.visible = true;
      stats.holeTiles++;
      draws++;
      tris += g.index.count / 3;
    }
    stats.draws = draws;
    stats.triangles = Math.round(tris);
  }

  function applyQuality() {
    const q = quality.pick(TERRAIN_TIERS);
    U.uTBand.value.set(q.farBand[0], q.farBand[1], q.normalFade[0], q.normalFade[1]);
    U.uTSteep.value.z = q.lodBias;
    U.uTSteep.value.w = q.triplanar;
    grid.rings = q.rings.slice();
    force = true;
  }

  // W-28: a texture tier switch loads the other pack, compiles the other program variant in the background, then
  // swaps uniforms and materials in one step (no frame waits on a compile or meets a half-loaded pack)
  let lastCamera = o.camera || null;
  let switchSeq = 0;
  const offTex = lowpoly ? () => {} : pack.onChange(async (tid) => {
    const my = ++switchSeq;
    const L = await loadLayers(tid);
    if (my === switchSeq) await pack.upload(ctx.renderer || ctx.core?.renderer, [L.albedo, L.normal, L.orm]);
    const next = variant(tid);
    if (my === switchSeq && next !== material) {
      // a stand-in with a real tile mesh's geometry and flags: the program parameters must match the real draw
      const stand = new THREE.Mesh(lodMeshes[0].geometry, next);
      stand.receiveShadow = lodMeshes[0].receiveShadow;
      await pack.compile(ctx.renderer || ctx.core?.renderer, stand, lastCamera, sceneOf(root));
    }
    if (my !== switchSeq) {
      for (const t of [L.albedo, L.normal, L.orm]) t?.dispose();
      return;
    }
    const old = layers;
    layers = L;
    useLayers(L);
    material = next;
    for (const m of [...lodMeshes, ...holeMeshes]) m.material = next;
    for (const t of [old.albedo, old.normal, old.orm]) t?.dispose();
  });

  const terrain = {
    root,
    get material() {
      return material;
    },
    /** W-28: the active texture tier's layer set ({ tid, LS }) — QA. */
    get layers() {
      return { tid: layers.tid, LS: layers.LS };
    },
    uniforms: U,
    /** W-31: the low-poly branch (null under the current style): { config, snapped, kept, paint }. */
    lowpoly: lowpoly ? lp : null,
    grid,
    heightfield: hf,
    /**
     * W-40a: the streaming of a streamed area (null otherwise): { streamer (tiles.js), stats, pool, flush(x, z) —
     * every tile wanted around a world point, without a budget (behind the loading screen), resident(X, Z) }.
     */
    stream: streamer
      ? {
        streamer,
        stats: streamStats,
        pool: cap,
        async flush(x, z) {
          await streamer.flushAll(x, z);
          force = true;
        },
        resident(X, Z) {
          const g = grid.get(Math.floor(X / TILE), Math.floor(Z / TILE));
          return !!g && !!g.resident;
        },
        /** W-40b: fn(tile { tx, tz }, slot) on every attach (slot ≥ 0) / unload (−1); returns the remover. */
        onSlot(fn) {
          slotListeners.push(fn);
          return () => {
            const i = slotListeners.indexOf(fn);
            if (i >= 0) slotListeners.splice(i, 1);
          };
        },
      }
      : null,
    tiles: grid.tiles,
    stats,
    meshes: [...lodMeshes, ...holeMeshes],
    heightAt: hf.heightAt,
    sample: hf.sample,
    heightAtMap: hf.heightAtMap,
    mapToWorld,
    worldToMap,
    /** Call once per render frame with the camera that draws the scene. */
    update(camera) {
      const s = performance.now();
      lastCamera = camera;
      if (!quality && ctx.core?.pipeline?.quality) {
        quality = ctx.core.pipeline.quality;
        quality.onChange(applyQuality);
        applyQuality();
      }
      camera.updateMatrixWorld();
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
      camera.getWorldPosition(camPos);
      if (streamer) {
        const f = SO.focus?.() || null;
        streamer.update(f ? f.x : camPos.x, f ? f.z : camPos.z);
        if (streamer.frame.attached || streamer.frame.unloaded) force = true;
      }
      const res = grid.update(camPos.x, camPos.y, camPos.z, (t) => t.resident && frustum.intersectsBox(t.box));
      if (res.changed || force) {
        writeInstances(res);
        stats.changes++;
        force = false;
      }
      stats.updateMs = performance.now() - s;
      return res.changed;
    },
    /** Tiles further than this (m) are not drawn (W-12 fog states). */
    setMaxDistance(m) {
      grid.maxDistance = m;
      force = true;
    },
    setShadowChannel(which) {
      U.uTShadowMask.value.set(which === 'sun' ? 1 : 0, which === 'moon' ? 1 : 0);
    },
    /** QA / debug: 0 normal, 1 LOD colours, 2 splat, 3 macro normal, 4 flat grey, 5 layer pair. */
    setDebug(n) {
      U.uTDebug.value = n | 0;
    },
    /** QA: skirts and edge stitching on/off (the crack test's negative control). */
    setSkirts(on) {
      U.uTSkirt.value = on ? skirtDefault : 0;
    },
    setStitch(on) {
      U.uTStitch.value = on ? 1 : 0;
    },
    /** QA: the barrow-mouth holes on/off (off: the mouth tiles draw the full LOD0 grid; the crack test). */
    setHoles(on) {
      for (const m of holeMeshes) m.geometry.setIndex(on ? m.userData.holeIndex : lodMeshes[0].geometry.index);
    },
    /**
     * W-16: a baked light map (128² RGBA8: R AO/sky, G sun shadow, B moon shadow, A cavity) for the world tile
     * (tx, tz). The first call replaces the neutral stand-in with a full array (the rest stays neutral).
     */
    setLightmapTile(tx, tz, rgba) {
      const t = grid.get(tx, tz);
      if (!t) throw new Error(`terrain: no tile ${tx},${tz}`);
      if (!lightData) {
        lightData = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4 * cap);
        for (let i = 0; i < lightData.length; i += 4) lightData.set([255, 255, 255, 0], i);
        lightData.set(rgba, t.slot * SPLAT_SIZE * SPLAT_SIZE * 4);
        const old = texLight;
        texLight = arrayTexture(lightData, SPLAT_SIZE, SPLAT_SIZE, cap);
        U.uTLight.value = texLight;
        old.dispose();
        return;
      }
      lightData.set(rgba, t.slot * SPLAT_SIZE * SPLAT_SIZE * 4);
      texLight.addLayerUpdate(t.slot);
      texLight.needsUpdate = true;
    },
    /** Adds a shader patch (fn(shader) after the terrain's own); must happen before the first compile. */
    addShaderPatch(fn) {
      patches.push(fn);
      for (const m of [materialMedium, materialHigh]) if (m) m.needsUpdate = true;
    },
    dispose() {
      offTex();
      switchSeq++;
      root.removeFromParent();
      for (const m of [...lodMeshes, ...holeMeshes]) m.geometry.dispose();
      for (const m of [materialMedium, materialHigh]) m?.dispose();
      for (const t of [texHeight, texData, texSplat, texLight, texPaint, layers.albedo, layers.normal, layers.orm, ormStandIn]) t?.dispose();
    },
  };
  stats.loadMs = Math.round(performance.now() - t0);
  if (o.camera) terrain.update(o.camera);
  return terrain;
}
