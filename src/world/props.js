// Instanced props of an outdoor area (W-14, TERV 7.2 / 7.4): the sarsen stones — lone stones, the saucer's stone, the
// two leaning stones, facade stones, stone circles. Eight baked base shapes (tools/stonebake) with three LODs each
// (3.6 k / 1 k / 300 triangles), instanced: one draw per (shape, LOD, shadow flag) that has instances in view.
//
//   import { createProps, createDownsDressing } from './world/props.js';
//   const props = await createProps(ctx, { scene, terrain, grass });           // BEFORE the warm-up
//   props.addStones(list)            // see STONE SPEC below; or: await props.loadSet('assets/props/stones/barrow-downs.json')
//   props.update(camera);            // every render frame: LOD and visibility (rewrites instance data only on change)
//   props.stones                     // [{ id, shape, x, y (MAP m), X, Y, Z (world), yaw, height, lod, shadow, … }]
//   props.find(id) / props.remove(id) // a stone by id ('z08-lone', 'z12-west' …)
//   props.setPose(id, { lean, at, sink, … })   // W-20b: re-places a stone (the RV-1 capstone pushed over)
//   props.collisionMeshes()          // LOD2 hulls with world matrices → phys.statics.addMeshes(meshes, { cat, name })
//   props.stats → { stones, lod: [n0, n1, n2], hidden, draws, triangles, casters }
//
// STONE SPEC (map metres, TERV 3.1: x east, y north):
//   { id?, shape: 'slab' | 'tall_a' | 'tall_b' | 'menhir' | 'tooth' | 'stump' | 'boulder' | 'capstone',
//     at: [x, y], height?: metres above the ground (scales the shape uniformly; default: its natural height),
//     scale?: [sx, sy, sz] extra factors, yaw?: degrees clockwise from north, lean?: degrees, leanDir?: degrees
//     clockwise from north (the top moves that way), sink?: extra metres into the ground, shadow?: false = never
//     casts (the saucer's stone, TERV 3.2 Z08), lichen?: 0..1 }
//   { circle: { c: [x, y], r, n, shapes: [...], h: [min, max], seed, tall?: { shape, height } , jitter? } }  a ring
//   { arc: { c: [x, y], r, from, to (degrees clockwise from north), n | heights: [...], shapes, seed, face?: 'in' } }
//
// Lighting: MeshStandardMaterial + shaders/stone.glsl.js (fog and local lights from the atmosphere's shared chunks).
// W-28: the sandstone is the photo pack of the texture tier (src/render/texpack.js: stone_{albedo,normal}.jpg, 1024²
// "Közepes" / 2048² + ORM "Magas"); a tier switch loads the pack, compiles the other variant, then swaps.
// Shadows: LOD0 / LOD1 stones cast into the dynamic map unless `shadow: false`; LOD2 never (beyond the shadow box).
//
// W-32 STYLIZED BRANCH: under `?style=stylized` an area listed in KIT_PLACEMENTS gets the low-poly prop kit instead
// (src/world/kit.js: merged tiles, instanced trees with LOD + impostors, occluder flags, covers, colliders) —
// createKitDressing(), or createDownsDressing(..., { area }) which adds it as `kit`. The stones above stay the current look.
import * as THREE from 'three';
import { TEXTURE_TIERS } from '../data/quality/textures.js';
import { patchStoneShader } from '../render/shaders/stone.glsl.js';
import { getTexPack, sceneOf } from '../render/texpack.js';
import { styleActive } from '../render/style.js';
import { createGrass } from './grass.js';
import { createKit } from './kit.js';

/**
 * W-32 (stylized branch): the low-poly kit placements of the areas that have one (src/world/kit.js PLACEMENT format).
 * Only under the stylized style (the current look keeps the stones above); `?kit=0` leaves them out (A/B).
 */
export const KIT_PLACEMENTS = Object.freeze({
  'shire-test': 'assets/world/shire-test/props.json',
});

/**
 * W-32: the kit dressing of an area (stylized): loads its placement, builds the merged tiles, the instanced trees,
 * colliders and covers. Call BEFORE the warm-up. Returns the kit (src/world/kit.js) or null when the area has none.
 */
export async function createKitDressing(ctx, { scene, terrain, grass = null, atmos = null, area, url = null, extra = null } = {}) {
  const src = url || KIT_PLACEMENTS[area];
  if (!src) return null;
  const kit = await createKit(ctx, { scene, terrain, grass, atmos });
  await kit.loadPlacement(src);
  // W-59: an area's own pieces placed in code (the Shire's loot II crates) — merged with the rest, before the build
  if (extra?.length) kit.place(extra);
  kit.build();
  return kit;
}

/** LOD switch distances for a stone of 2 m (scaled by the stone's size) and the hysteresis share. */
const LOD_DIST = Object.freeze([16, 44]);
const LOD_HYST = 0.12;
const TIER_LOD = Object.freeze({ low: 0.7, medium: 1, high: 1.4 });
/** Texture periods of the triplanar sandstone and of the lichen masks (m). */
const STONE_PERIOD = 1.7;
const LICHEN_PERIOD = 1.15;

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

/** Expands circle / arc entries into plain stone specs (deterministic). */
export function expandStones(list) {
  const out = [];
  for (const e of list) {
    if (e.circle) {
      const c = e.circle;
      const R = rng(c.seed || 1);
      const tallAt = c.tall ? Math.floor(R() * c.n) : -1;
      for (let i = 0; i < c.n; i++) {
        const a = ((i + (R() - 0.5) * (c.jitter ?? 0.5)) / c.n) * Math.PI * 2;
        const rr = c.r + (R() - 0.5) * (c.rJitter ?? 0.8);
        const tall = i === tallAt;
        // a "broken teeth" ring: a few stones are missing or fallen
        const fallen = !tall && R() < (c.fallen ?? 0.08);
        out.push({
          id: `${c.id || 'circle'}-${i}`,
          shape: tall ? c.tall.shape : fallen ? 'capstone' : c.shapes[Math.floor(R() * c.shapes.length)],
          at: [c.c[0] + Math.sin(a) * rr, c.c[1] + Math.cos(a) * rr],
          height: tall ? c.tall.height : fallen ? 0.35 + R() * 0.2 : c.h[0] + (c.h[1] - c.h[0]) * R() ** 1.4,
          yaw: (a * 180) / Math.PI + 90 + (R() - 0.5) * 40,
          lean: fallen ? 0 : R() * (c.lean ?? 9),
          leanDir: R() * 360,
          lichen: 0.5 + R() * 0.4,
          group: c.id || 'circle',
        });
      }
    } else if (e.arc) {
      const c = e.arc;
      const R = rng(c.seed || 1);
      const hs = c.heights || Array.from({ length: c.n }, () => c.h[0] + (c.h[1] - c.h[0]) * R());
      hs.forEach((h, i) => {
        const a = ((c.from + ((c.to - c.from) * (hs.length === 1 ? 0.5 : i / (hs.length - 1)))) * Math.PI) / 180;
        out.push({
          id: `${c.id || 'arc'}-${i}`,
          shape: c.shapes[i % c.shapes.length],
          at: [c.c[0] + Math.sin(a) * c.r, c.c[1] + Math.cos(a) * c.r],
          height: h,
          yaw: (a * 180) / Math.PI + 90 + (R() - 0.5) * 24,
          lean: R() * (c.lean ?? 5),
          leanDir: (a * 180) / Math.PI + 180 + (R() - 0.5) * 80,
          lichen: 0.45 + R() * 0.4,
          group: c.id || 'arc',
        });
      });
    } else out.push(e);
  }
  return out;
}

/**
 * @param {object} ctx
 * @param {object} o
 * @param {THREE.Object3D} [o.scene]
 * @param {object} o.terrain          the W-11 terrain (ground heights)
 * @param {object} [o.grass]          the grass (createGrass): stone footprints are cut out of its density mask
 */
export async function createProps(ctx, o = {}) {
  const terrain = o.terrain;
  const scene = o.scene || ctx.scene;
  const grass = o.grass || null;
  const pack = getTexPack(ctx);
  const prep = (t, aniso = 1) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  };
  /** The stone textures of a texture tier (own Texture objects: the assets cache shares them otherwise). */
  async function loadStoneTex(tid) {
    const tier = TEXTURE_TIERS[tid];
    const one = async (kind, srgb) => {
      const url = pack.url('stone', kind, tid);
      pack.fetched.add(url);
      const t = await new THREE.TextureLoader().loadAsync(url);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return prep(t, tier.aniso);
    };
    const [a, n, orm] = await Promise.all([one('albedo', true), one('normal', false), tier.high ? one('orm', false) : null]);
    return { tid, a, n, orm, size: a.image?.width || 1024 };
  }
  const [index, binBuf, stoneTex, texL] = await Promise.all([
    ctx.assets.json('assets/props/stones/stones.json'),
    ctx.assets.bin('assets/props/stones/stones.bin'),
    loadStoneTex(pack.id),
    ctx.assets.texture('assets/textures/lichen.png', { srgb: false }),
  ]);
  if (index.format !== 'souls-stones-1') throw new Error(`props: unknown stone format ${index.format}`);
  prep(texL);
  let stoneSet = stoneTex;

  // --- base geometries ---
  const shapes = new Map();
  for (const s of index.shapes) {
    const lods = s.lods.map((l) => {
      const pos = new Float32Array(binBuf, l.pos, l.vertices * 3);
      const packed = new Uint8Array(binBuf, l.nrm, l.vertices * 4);
      const nrm = new Float32Array(l.vertices * 3);
      const ao = new Float32Array(l.vertices);
      for (let v = 0; v < l.vertices; v++) {
        for (let k = 0; k < 3; k++) nrm[v * 3 + k] = ((packed[v * 4 + k] << 24) >> 24) / 127;
        ao[v] = packed[v * 4 + 3] / 255;
      }
      return {
        position: new THREE.BufferAttribute(pos, 3),
        normal: new THREE.BufferAttribute(nrm, 3),
        ao: new THREE.BufferAttribute(ao, 1),
        index: new THREE.BufferAttribute(new Uint16Array(binBuf, l.idx, l.triangles * 3), 1),
        triangles: l.triangles,
      };
    });
    shapes.set(s.name, { ...s, lods });
  }

  // --- material ---
  const U = {
    uSAlbedo: { value: stoneSet.a },
    uSNormal: { value: stoneSet.n },
    uSLichen: { value: texL },
    uSScale: { value: new THREE.Vector4(STONE_PERIOD, LICHEN_PERIOD, Math.log2(stoneSet.size / STONE_PERIOD), Math.log2(512 / LICHEN_PERIOD)) },
    uSOrm: { value: stoneSet.orm || stoneSet.n },
    uSHigh: { value: new THREE.Vector4(0, 1, 0, 0) },
    uSParams: { value: new THREE.Vector4(0.9, 14, 20, 1) },
    uSTint: { value: new THREE.Vector3(1.12, 1.1, 1.05) },
    uSLichenA: { value: new THREE.Vector3(0.36, 0.38, 0.31) },
    uSLichenB: { value: new THREE.Vector3(0.36, 0.33, 0.075) },
  };
  /** The stone material; `high` = the W-28 "Magas" variant (its own program, compiled only when that tier is used). */
  const makeMaterial = (high) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 });
    m.name = high ? 'souls-stone-high' : 'souls-stone';
    if (high) m.defines = { SOULS_TEX_HIGH: '' };
    m.onBeforeCompile = (shader) => patchStoneShader(shader, U);
    m.customProgramCacheKey = () => (high ? 'souls-stone:hi' : 'souls-stone');
    return m;
  };
  const materialMedium = makeMaterial(false);
  let materialHigh = null;
  const variant = (tid) => (TEXTURE_TIERS[tid].high ? (materialHigh ||= makeMaterial(true)) : materialMedium);
  let material = variant(stoneSet.tid);
  const useStoneTex = (S) => {
    const tier = TEXTURE_TIERS[S.tid];
    U.uSAlbedo.value = S.a;
    U.uSNormal.value = S.n;
    U.uSOrm.value = S.orm || S.n;
    U.uSScale.value.z = Math.log2(S.size / STONE_PERIOD);
    U.uSHigh.value.set(tier.parallax?.depth ?? 0, tier.parallax?.fade ?? 1, tier.aoK, tier.roughK);
  };
  useStoneTex(stoneSet);

  const root = new THREE.Group();
  root.name = 'props-stones';
  scene?.add(root);

  const stones = [];
  const byId = new Map();
  /** buckets: key `${shape}|${lod}|${cast}` → { mesh, list, cap } */
  const buckets = new Map();
  const stats = { stones: 0, lod: [0, 0, 0], hidden: 0, draws: 0, triangles: 0, casters: 0, updateMs: 0, changes: 0 };
  let dirty = true;
  let quality = null;
  let lodScale = 1;
  let maxDistance = Infinity;

  const m4 = new THREE.Matrix4();
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  function ground(X, Z) {
    if (!terrain) return 0;
    let g = terrain.heightAt(X, Z);
    if (!(g === g)) g = terrain.heightfield.heightNoHole(X, Z);
    return g === g ? g : 0;
  }

  /** The world matrix of a stone spec (yaw, lean towards leanDir, uniform size k × the extra scale). */
  function poseMatrix(e, X, Y, Z, k, sc, out) {
    const yaw = ((e.yaw || 0) * Math.PI) / 180;
    q1.setFromAxisAngle(UP, -yaw);
    if (e.lean) {
      const a = ((e.leanDir || 0) * Math.PI) / 180;
      const dx = Math.sin(a);
      const dz = -Math.cos(a);
      q2.setFromAxisAngle(axis.set(dz, 0, -dx).normalize(), (e.lean * Math.PI) / 180);
      q1.premultiply(q2);
    }
    return out.compose(v3.set(X, Y, Z), q1, s3.set(k * sc[0], k * sc[1], k * sc[2]));
  }

  function addStones(list) {
    for (const e of expandStones(list)) {
      const shape = shapes.get(e.shape);
      if (!shape) throw new Error(`props: unknown stone shape ${e.shape}`);
      const k = (e.height ?? shape.size[1]) / shape.size[1];
      const sc = e.scale || [1, 1, 1];
      const X = e.at[0];
      const Z = -e.at[1];
      // the lowest ground under the footprint, so no edge of the foot hangs in the air on a slope
      const fr = Math.max(shape.size[0] * sc[0], shape.size[2] * sc[2]) * k * 0.4;
      let g = ground(X, Z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g = Math.min(g, ground(X + dx * fr, Z + dz * fr));
      const Y = g - (e.sink || 0);
      const matrix = poseMatrix(e, X, Y, Z, k, sc, new THREE.Matrix4());
      const height = shape.size[1] * k * sc[1];
      const st = {
        id: e.id || `stone-${stones.length}`,
        shape: e.shape, group: e.group || null,
        x: e.at[0], y: e.at[1], X, Y, Z, yaw: e.yaw || 0, lean: e.lean || 0, leanDir: e.leanDir || 0,
        height, radius: shape.radius * k * Math.max(sc[0], sc[1], sc[2]),
        shadow: e.shadow !== false, lichen: e.lichen ?? 0.6, rand: ((stones.length * 0.61803) % 1),
        matrix, ground: g, lod: -1, footprint: fr, spec: e,
      };
      stones.push(st);
      byId.set(st.id, st);
      grass?.exclude(X, Z, fr * 0.9, { value: 0, soft: 0.35 });
    }
    stats.stones = stones.length;
    rebuildBuckets();
    dirty = true;
  }

  function rebuildBuckets() {
    const need = new Map();
    for (const st of stones) {
      const k = `${st.shape}|${st.shadow ? 1 : 0}`;
      need.set(k, (need.get(k) || 0) + 1);
    }
    for (const [k, n] of need) {
      const [shapeName, cast] = k.split('|');
      const shape = shapes.get(shapeName);
      for (let lod = 0; lod < 3; lod++) {
        const key = `${shapeName}|${lod}|${cast}`;
        const old = buckets.get(key);
        if (old && old.cap >= n) continue;
        if (old) {
          root.remove(old.mesh);
          old.mesh.geometry.dispose();
        }
        const L = shape.lods[lod];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', L.position);
        g.setAttribute('normal', L.normal);
        g.setAttribute('aAO', L.ao);
        g.setIndex(L.index);
        const aStone = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
        aStone.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('aStone', aStone);
        const mesh = new THREE.InstancedMesh(g, material, n);
        mesh.name = `stones-${shapeName}-lod${lod}${cast === '1' ? '' : '-noshadow'}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        // the saucer's stone never casts (TERV 3.2 Z08, 7.1); the far LOD is beyond the shadow box
        mesh.castShadow = cast === '1' && lod < 2;
        mesh.receiveShadow = true;
        // before the terrain (front to back by renderOrder): the stones hide the ground behind them
        mesh.renderOrder = -4;
        root.add(mesh);
        buckets.set(key, { mesh, cap: n, list: [], lod, triangles: L.triangles, aStone });
      }
    }
  }

  function writeBuckets() {
    for (const b of buckets.values()) b.list.length = 0;
    stats.lod[0] = stats.lod[1] = stats.lod[2] = 0;
    stats.hidden = 0;
    for (const st of stones) {
      if (st.lod < 0) {
        stats.hidden++;
        continue;
      }
      buckets.get(`${st.shape}|${st.lod}|${st.shadow ? 1 : 0}`).list.push(st);
      stats.lod[st.lod]++;
    }
    let draws = 0;
    let tris = 0;
    let casters = 0;
    for (const b of buckets.values()) {
      const n = b.list.length;
      const mesh = b.mesh;
      for (let i = 0; i < n; i++) {
        const st = b.list[i];
        mesh.setMatrixAt(i, st.matrix);
        b.aStone.array.set([st.ground, st.height, st.rand, st.lichen], i * 4);
      }
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) {
        mesh.instanceMatrix.needsUpdate = true;
        b.aStone.needsUpdate = true;
        mesh.boundingSphere = null;
        mesh.boundingBox = null;
        draws++;
        tris += n * b.triangles;
        if (mesh.castShadow) casters += n;
      }
    }
    stats.draws = draws;
    stats.triangles = tris;
    stats.casters = casters;
  }

  // W-28: texture tier switch (load, compile the other variant on an instanced stand-in, swap)
  let lastCamera = null;
  let switchSeq = 0;
  const offTex = pack.onChange(async (tid) => {
    const my = ++switchSeq;
    const S = await loadStoneTex(tid);
    if (my === switchSeq) await pack.upload(ctx.renderer || ctx.core?.renderer, [S.a, S.n, S.orm]);
    const next = variant(tid);
    if (my === switchSeq && next !== material) {
      // instanced stand-ins sharing the real buckets' geometry and flags (casting and non-casting buckets)
      const seen = new Set();
      const stands = new THREE.Group();
      for (const b of buckets.values()) {
        const key = `${b.mesh.castShadow}|${b.mesh.receiveShadow}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const st = new THREE.InstancedMesh(b.mesh.geometry, next, 1);
        st.castShadow = b.mesh.castShadow;
        st.receiveShadow = b.mesh.receiveShadow;
        stands.add(st);
      }
      await pack.compile(ctx.renderer || ctx.core?.renderer, stands, lastCamera, sceneOf(root));
      for (const st of stands.children) st.dispose();
    }
    if (my !== switchSeq) {
      for (const t of [S.a, S.n, S.orm]) t?.dispose();
      return;
    }
    const old = stoneSet;
    stoneSet = S;
    useStoneTex(S);
    material = next;
    for (const b of buckets.values()) b.mesh.material = next;
    for (const t of [old.a, old.n, old.orm]) t?.dispose();
  });

  const camPos = new THREE.Vector3();
  const api = {
    root,
    get material() {
      return material;
    },
    /** W-28: the texture tier of the stone textures and their size — QA. */
    get texTier() {
      return { tid: stoneSet.tid, size: stoneSet.size };
    },
    uniforms: U,
    shapes,
    stones,
    stats,
    buckets,
    addStones,
    async loadSet(url) {
      const set = await ctx.assets.json(url);
      addStones(set.stones);
      return set;
    },
    find: (id) => byId.get(id) || null,
    /** Removes a stone (a capstone pushed away, a QA stone). The grass mask keeps its cut-out. */
    remove(id) {
      const st = byId.get(id);
      if (!st) return false;
      stones.splice(stones.indexOf(st), 1);
      byId.delete(id);
      stats.stones = stones.length;
      dirty = true;
      return true;
    },
    /**
     * W-20b: moves a stone to a new pose (RV-1's capstone pushed over): `e` = { at?, yaw?, lean?, leanDir?, sink?,
     * height?, scale?, lift? } as in a stone spec (missing fields keep the stone's own); the foot height is the one found
     * when the stone was added (+ lift − sink). Only the instance data is rewritten (next update()).
     */
    setPose(id, e) {
      const st = byId.get(id);
      if (!st) return false;
      const shape = shapes.get(st.shape);
      const spec = { yaw: st.yaw, lean: st.lean, leanDir: st.leanDir, ...e };
      const k = (spec.height ?? st.spec.height ?? shape.size[1]) / shape.size[1];
      const sc = spec.scale || st.spec.scale || [1, 1, 1];
      const at = spec.at || [st.x, st.y];
      st.x = at[0];
      st.y = at[1];
      st.X = at[0];
      st.Z = -at[1];
      st.Y = st.ground - (spec.sink ?? st.spec.sink ?? 0) + (spec.lift || 0);
      st.yaw = spec.yaw || 0;
      st.lean = spec.lean || 0;
      st.leanDir = spec.leanDir || 0;
      poseMatrix(spec, st.X, st.Y, st.Z, k, sc, st.matrix);
      dirty = true;
      return true;
    },
    /** Stones further than this (m) are not drawn (thick fog; follow terrain.setMaxDistance). */
    setMaxDistance(m) {
      maxDistance = m;
    },
    /** LOD2 hulls as plain meshes with world matrices: phys.statics.addMeshes(props.collisionMeshes(), { … }). */
    collisionMeshes() {
      return stones.map((st) => {
        const L = shapes.get(st.shape).lods[2];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', L.position);
        g.setIndex(L.index);
        const m = new THREE.Mesh(g);
        m.matrixAutoUpdate = false;
        m.matrix.copy(st.matrix);
        m.matrixWorld.copy(st.matrix);
        m.name = `collider-${st.id}`;
        return m;
      });
    },
    /** Once per render frame: LOD by distance (scaled by the stone's size, with hysteresis). */
    update(camera) {
      const t0 = performance.now();
      lastCamera = camera;
      if (!quality && ctx.core?.pipeline?.quality) {
        quality = ctx.core.pipeline.quality;
        const apply = () => {
          lodScale = TIER_LOD[quality.id] ?? 1;
          dirty = true;
        };
        quality.onChange(apply);
        apply();
      }
      camera.getWorldPosition(camPos);
      let changed = dirty;
      for (const st of stones) {
        const d = Math.hypot(st.X - camPos.x, st.Y + st.height * 0.5 - camPos.y, st.Z - camPos.z);
        const k = lodScale * Math.max(0.5, st.height / 2);
        let lod = st.lod;
        if (d - st.radius > maxDistance) lod = -1;
        else {
          const a = LOD_DIST[0] * k;
          const b = LOD_DIST[1] * k;
          const cur = st.lod < 0 ? (d < a ? 0 : d < b ? 1 : 2) : st.lod;
          lod = cur;
          if (cur === 0 && d > a * (1 + LOD_HYST)) lod = d > b ? 2 : 1;
          else if (cur === 1 && d < a * (1 - LOD_HYST)) lod = 0;
          else if (cur === 1 && d > b * (1 + LOD_HYST)) lod = 2;
          else if (cur === 2 && d < b * (1 - LOD_HYST)) lod = d < a ? 0 : 1;
        }
        if (lod !== st.lod) {
          st.lod = lod;
          changed = true;
        }
      }
      if (changed) {
        writeBuckets();
        stats.changes++;
        dirty = false;
      }
      stats.updateMs = performance.now() - t0;
      return changed;
    },
    dispose() {
      root.removeFromParent();
      for (const b of buckets.values()) b.mesh.geometry.dispose();
      offTex();
      switchSeq++;
      for (const m of [materialMedium, materialHigh]) m?.dispose();
      for (const t of [stoneSet.a, stoneSet.n, stoneSet.orm]) t?.dispose();
    },
  };
  return api;
}

/**
 * The dressing of the Barrow-downs slice as the bench / QA scenes use it (the area scene of W-20a takes this over); W-32:
 * plus, under the stylized style, the low-poly kit of an area listed in KIT_PLACEMENTS (`kit` in the result):
 * the grass, the stones of assets/props/stones/barrow-downs.json, and tramplers that follow the given objects.
 * Call BEFORE the warm-up. Returns { grass, props, follow(object3D, radius), update(camera, dtS), dispose() }.
 */
export async function createDownsDressing(ctx, { scene, terrain, atmos = null, set = 'assets/props/stones/barrow-downs.json', grass: wantGrass = true, stones: wantStones = true, area = null, kit: wantKit = true } = {}) {
  // ?turf=shader (QA): also splice the texture variant of the turf noise into the terrain shader, for the A/B of
  // what that code costs the terrain (NOTES-W14)
  const grass = wantGrass ? await createGrass(ctx, { scene, terrain, atmos, turfShader: ctx.params?.get?.('turf') === 'shader' }) : null;
  const props = wantStones ? await createProps(ctx, { scene, terrain, grass }) : null;
  if (props && set) await props.loadSet(set);
  // W-32: the stylized branch — the low-poly kit of the area (the bench passes ?area=; a scene passes `area`)
  const areaId = area || ctx.params?.get?.('area') || null;
  const kit = wantKit && styleActive() && ctx.params?.get?.('kit') !== '0' && KIT_PLACEMENTS[areaId]
    ? await createKitDressing(ctx, { scene, terrain, grass, atmos, area: areaId })
    : null;
  const followers = [];
  const p = new THREE.Vector3();
  let lastMaxD = null;
  return {
    grass,
    props,
    kit,
    /** The grass bends under this object (a character root): a trampling sphere at its feet. */
    follow(object, radius = 0.5) {
      if (!grass) return null;
      const t = grass.addTrampler({ radius });
      followers.push({ object, t });
      return t;
    },
    update(camera, dtS = 1 / 60) {
      for (const f of followers) {
        f.t.active = f.object.visible !== false;
        f.object.getWorldPosition(p);
        f.t.set(p.x, p.y, p.z);
      }
      grass?.update(camera, dtS);
      if (props) {
        const md = atmos ? atmos.params.maxDistance : Infinity;
        if (md !== lastMaxD) {
          lastMaxD = md;
          props.setMaxDistance(md);
        }
        props.update(camera);
      }
      kit?.update(camera, dtS);
    },
    dispose() {
      grass?.dispose();
      props?.dispose();
      kit?.dispose();
    },
  };
}
