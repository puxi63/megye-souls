// W-32: the low-poly prop kit at runtime (TERV-2 4.1 "Draw-call és LOD-szabály", 14.1 W-32) — the stylized branch of
// the props (src/world/props.js createKitDressing). The pieces come from tools/propbake (assets/props/kit-<name>/: one
// GLB, flat faces, vertex colours = the Shire palette × baked AO, a glow mask in the colour alpha); the placement is
// data (assets/world/<area>/props.json, see PLACEMENT below).
//
//   const kit = await createKit(ctx, { scene, terrain, grass, atmos });   // BEFORE the warm-up
//   await kit.loadPlacement('assets/world/shire-test/props.json');        // or kit.place(items) after kit.loadKit(name)
//   kit.build();                       // merges, instances, colliders, covers (call once after the placement)
//   kit.update(camera, dtS);           // every render frame: tree LOD / impostor fades, culling, glow, lanterns
//   kit.coverAt(X, Z)                  // W-34a cover kind at a world point: 'hedge' | 'grass' | 'reeds' | null
//   kit.hints / kit.hintNear(X, Z, r, kind?)  // W-38: placed pieces with an index `hint` (the crouch gaps, closed
//                                      // doors, gates, sluices) — src/world/kit-hints.js shows the prompts
//   kit.stats                          // { pieces, instances, tiles, static: { draws, tris }, trees: { lod: [n0, n1, imp], fading }, … }
//
// How it draws (one shared palette material family, no textures except the impostor atlas):
//   - static pieces are MERGED per 64 m tile and layer: 'props' (low things, never fade), 'wall' (the W-29 occluders:
//     hedges, house walls, the well … — userData.occluder = 'wall': the camera → hero capsule dither-fade, and inside an
//     interior volume the wall stub); roofs (+ chimneys) merged PER BUILDING into a mesh named `kit-roof-<id>` with
//     userData.occluder = 'roof' (the roof cut of an interior volume hides it by that name). A tile is 1–2 draws, + 1
//     per building.
//   - trees are INSTANCED per piece: LOD0 (0–40 m), LOD1 (40–120 m), an 8-direction impostor card beyond (TERV-2 4.1),
//     the switches scaled by the quality tier, ±6 % hysteresis. NO POPPING: a switch cross-fades over 0.45 s — both
//     levels draw with complementary 4×4 Bayer masks (a per-instance fade attribute), the coverage moves texel by texel
//     from one level to the other, and nothing stays dithered once the switch is done; the impostor is baked from LOD0 with its facet normals (a normal map on the camera-facing
//     card) and lit by the same toon chain. LOD0 / LOD1 carry userData.occluder = 'crown'.
//   - the per-piece boxes of the merged / instanced occluders are handed to the 3/4 camera's occlusion (fixOccluders):
//     its fade test then uses the pieces, not the tile's big box.
//   - colliders: the pieces' oriented boxes → phys.statics (SOLID); the hedge gap leaves a 1.1 × 1.0 m opening (the
//     crouched capsule is 0.85 m). Covers: hedge feet (1.15 m) and the tall-grass discs → ctx.combat.ambush.registerCover
//     (W-34a), registered as soon as a combat world exists.
//   - glow: window glass and lantern glass light up as the light falls (a shared uniform, no program change); lantern
//     posts get the atmosphere's `lantern` fire (lit at dusk / night).
//   - everything is created before the warm-up: the instanced buckets start with one instance and a degenerate
//     instanced caster stays in the first frames, so the depth programs compile with the first shadow map.
//
// PLACEMENT (map metres: x east, y north; world X = x, Z = -y; yaw = degrees clockwise seen from above, 0 = the piece's
// front faces south — towards the 3/4 camera):
//   { kit, at: [x, y], yaw?, scale?: s | [sx, sy, sz], sink?, lift? }                         one piece
//   { line: { kit, points: [[x, y], …], gaps?: [{ at: metres along, kit }], ends?: kit, closed? } }  hedges, fences, walls
//   { scatter: { kits: [..], c: [x, y], r, n, seed, scale?: [a, b], minGap? } }                bushes, stones
//   { patch: { c: [x, y], r, seed } }                                                         a tall-grass hiding patch
//   { house: { id, at: [x, y], yaw?, w, d, door?: 'green' | …, chimney?: true } }             a cottage of the modules
import * as THREE from 'three';
import { CAT } from '../phys/math.js';
import { boxTris } from '../phys/soup.js';

export const KIT_TILE = 64;
/** Tree LOD switch distances (m, × the tier scale), their hysteresis share and the cross-fade time of a switch (s). */
export const KIT_LOD = Object.freeze({ lod1: 40, impostor: 120, hyst: 0.06, fadeS: 0.45 });
const TIER_LOD = Object.freeze({ low: 0.7, medium: 1, high: 1.4 });
/** Hedge-foot cover reach (m, from the hedge line) and the tall-grass disc shrink. */
export const COVER_REACH = Object.freeze({ hedge: 1.15, grassInset: 0.4 });
const LAYERS = ['props', 'wall'];
/**
 * W-38: the merged kit meshes draw BEFORE the terrain and the other opaque objects (three.js sorts opaque draws by
 * renderOrder first): the ground behind a building / hedge is then rejected by the early depth test instead of being
 * shaded and overdrawn — measured −0.7…−1.1 ms GPU in the kit-shire showcase views (Intel UHD 630, 1440 × 810).
 */
export const KIT_RENDER_ORDER = -1;
const D2R = Math.PI / 180;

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

// ------------------------------------------------------------------------------------------------ materials

const BAYER = /* glsl */ `
float kitBayer( vec2 p ) {
	ivec2 i = ivec2( mod( p, 4.0 ) );
	int k = i.x + i.y * 4;
	const float m[16] = float[16]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
	return ( m[k] + 0.5 ) / 16.0;
}`;

/**
 * The kit's materials. `static`: merged tiles (vertex colours + the glow mask); `inst`: instanced trees (vertex colours
 * + the per-instance dither fade); `imp`: the impostor cards (atlas albedo + normal map, frame / row per instance, the
 * same fade; the normal map is kept through the stylized facet stage).
 */
export function createKitMaterials({ glowU, coolU = null, impostorTex = null, impostor = null }) {
  const cool = coolU || { value: new THREE.Vector4(0.62, 0.7, 0.84, 0) };
  // shadowSide BackSide: the closed pieces cast their back faces (no acne on faces grazed by a low sun / moon)
  const stat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, shadowSide: THREE.BackSide });
  stat.name = 'kit-static';
  stat.onBeforeCompile = (s) => {
    s.uniforms.uKitGlow = glowU;
    s.uniforms.uKitGlowCool = cool;
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'attribute float aGlow;\nvarying float vKitGlow;\nvoid main() {\n\tvKitGlow = aGlow;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform vec4 uKitGlow;\nuniform vec4 uKitGlowCool;\nvarying float vKitGlow;\nvoid main() {')
      // W-36: the glow mask carries two channels — ≥ 0.5: the warm glow ((g − 0.5) · 2; kit-common's 1.0 = full, as
      // before), < 0.5: the cool moon glow (g · 2: the window glass and moonlit floor patches of the interiors)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vKitGlow >= 0.499 ? uKitGlow.rgb * ( ( vKitGlow - 0.5 ) * 2.0 * uKitGlow.w ) : uKitGlowCool.rgb * ( vKitGlow * 2.0 * uKitGlowCool.w );');
  };
  stat.customProgramCacheKey = () => 'kit-static';

  const fadeVert = (s, extra = '') => {
    s.vertexShader = s.vertexShader
      .replace('void main() {', `attribute vec4 aKit;\nvarying vec2 vKitFade;\n${extra}\nvoid main() {\n\tvKitFade = aKit.xy;`);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `varying vec2 vKitFade;\n${BAYER}\nvoid main() {\n\t{ float kb = kitBayer( gl_FragCoord.xy ); if ( kb < vKitFade.x || kb >= vKitFade.y ) discard; }`);
  };
  const inst = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, shadowSide: THREE.BackSide });
  inst.name = 'kit-inst';
  inst.onBeforeCompile = (s) => fadeVert(s);
  inst.customProgramCacheKey = () => 'kit-inst';

  // W-52a: ONE impostor program for every kit's atlas — the atlas grid (frames, rows) is a per-material uniform, not a
  // constant in the shader text, so a second kit's impostor material (its own atlas textures, its own grid) shares the
  // program key 'kit-impostor' and three.js reuses the compiled program (0 new programs; onBeforeCompile still runs per
  // material and hands each its own uniform)
  const impMat = (tex, grid) => {
    const m = new THREE.MeshStandardMaterial({ map: tex.albedo, normalMap: tex.normal, alphaTest: 0.5, roughness: 0.92, metalness: 0 });
    m.name = 'kit-impostor';
    const gridU = { value: new THREE.Vector2(grid.frames, grid.rows) };
    m.userData.kitImpGrid = gridU;
    m.onBeforeCompile = (s) => {
      fadeVert(s, 'uniform vec2 uKitImpGrid;');
      s.uniforms.uKitImpGrid = gridU;
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
	{
		vec2 kitUv = vec2( ( uv.x + aKit.z ) / uKitImpGrid.x, ( uv.y + uKitImpGrid.y - 1.0 - aKit.w ) / uKitImpGrid.y );
		vMapUv = kitUv;
		vNormalMapUv = kitUv;
	}`);
      // the stylized albedo stage swaps the normal for the facet one (a flat card): keep the baked normals
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', 'vec3 kitImpN = normal;\n#include <lights_physical_fragment>\nnormal = kitImpN;');
    };
    m.customProgramCacheKey = () => 'kit-impostor';
    return m;
  };
  const imp = impostorTex ? impMat(impostorTex, impostor) : null;
  const impByTex = new Map();
  if (imp) impByTex.set(impostorTex.albedo, imp);
  /** W-52a: the impostor material of a kit's atlas (the first kit's is `imp`; the others share its program). */
  const impFor = (tex, grid) => {
    if (!tex) return null;
    if (!impByTex.has(tex.albedo)) impByTex.set(tex.albedo, impMat(tex, grid));
    return impByTex.get(tex.albedo);
  };
  return { static: stat, inst, imp, impFor };
}

// ------------------------------------------------------------------------------------------------ the kit

/**
 * @param {object} ctx
 * @param {object} o  { scene, terrain (ground heights), grass?, atmos?, phys? (default ctx.phys) }
 */
export async function createKit(ctx, o = {}) {
  const scene = o.scene || ctx.scene;
  const terrain = o.terrain;
  const grass = o.grass || null;
  const atmos = o.atmos || null;
  const phys = o.phys || ctx.phys || null;
  const root = new THREE.Group();
  root.name = 'kit-props';
  scene?.add(root);

  const kits = new Map(); // name → { index, pieces: Map(id → { meta, lods: [{ pos, col, glow, tris }] }), impTex }
  const glowU = { value: new THREE.Vector4(1.0, 0.62, 0.3, 0) };
  // W-36: the cool (moon) glow channel — driven by its owner (src/world/interior.js), 0 by default
  const coolU = { value: new THREE.Vector4(0.62, 0.7, 0.84, 0) };
  let mats = null;
  const instances = []; // placed pieces
  const buildings = new Map();
  const covers = { circles: [], segments: [] };
  const lights = [];
  const hints = []; // W-38
  const spinners = []; // W-38: placed `spin` pieces
  const spinMeshes = [];
  const stats = {
    kits: 0, pieces: 0, instances: 0, tiles: 0, buildings: 0,
    static: { meshes: 0, tris: 0, drawsInView: 0, trisInView: 0 },
    trees: { instances: 0, lod: [0, 0, 0], fading: 0, hidden: 0, draws: 0, thinned: 0 },
    colliders: 0, covers: { grass: 0, hedge: 0 }, lights: 0, updateMs: 0, buildMs: 0,
  };
  const staticMeshes = [];
  const treeBuckets = new Map(); // piece id → { list, meshes: [lod0, lod1, imp], attrs }
  let built = false;
  let lodScale = 1;
  let quality = null;
  let maxDistance = Infinity;
  let fadeS = KIT_LOD.fadeS;
  let holdFade = null;
  // W-40e (the coordinator's W-40d review: the crowns hide the 3/4 view in the woods): the CANOPY THINNING — crowns on
  // the camera's side of the hero (and those over him) dither out down to `keep`, the ones in his screen column most;
  // crowns near the camera thin by half wherever they are in the frame; crowns round him (within a few metres of their
  // edge — the tall ones beyond him fill the top of the frame) thin by `round`; a crown at the camera goes. The per-instance Bayer range the LOD cross-fade
  // already uses (aKit.xy) is scaled — no new program, no new uniform; the shadow pass is untouched (a thinned crown
  // still casts its shadow). Off unless an area sets it (setCanopy): { regions: [[x0, y0, x1, y1] map m], focus() →
  // { x, y, z } world (the hero's chest) or null, keep, near, side, rate }.
  let canopy = null;
  let canopyV = 0; // (bumped by setCanopy: each tree re-tests its region lazily — the buckets may be built later)
  const CANOPY_DEF = Object.freeze({ keep: 0.16, near: 0.5, side: 8, round: 0.8, rate: 3.5 });
  let warmCaster = null;
  let warmFrames = 0;
  const fixedOcc = new WeakSet();
  let coverWorld = null;
  let unregisterCover = null;

  const ground = (X, Z) => {
    if (!terrain) return 0;
    let g = terrain.heightAt(X, Z);
    if (!(g === g)) g = terrain.heightfield?.heightNoHole?.(X, Z);
    return g === g ? g : 0;
  };

  async function loadKit(name) {
    if (kits.has(name)) return kits.get(name);
    const base = `assets/props/kit-${name}/`;
    const index = await ctx.assets.json(`${base}kit-${name}.json`);
    if (index.format !== 'souls-kit-1') throw new Error(`kit: unknown format ${index.format}`);
    const gltf = await ctx.assets.glb(base + index.glb);
    const meshes = new Map();
    gltf.scene.traverse((m) => {
      if (m.isMesh) meshes.set(m.name, m.geometry);
    });
    const pieces = new Map();
    for (const meta of index.pieces) {
      const lods = [];
      for (let k = 0; k < meta.lods; k++) {
        const g = meshes.get(`${meta.id}.lod${k}`) || meshes.get(`${meta.id}lod${k}`);
        if (!g) throw new Error(`kit: ${name}/${meta.id} LOD${k} missing in the GLB`);
        const P = g.attributes.position.array;
        const C = g.attributes.color;
        const n = g.attributes.position.count;
        const col = new Float32Array(n * 3);
        const glow = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          col[i * 3] = C.getX(i);
          col[i * 3 + 1] = C.getY(i);
          col[i * 3 + 2] = C.getZ(i);
          glow[i] = C.itemSize > 3 ? C.getW(i) : 0;
        }
        lods.push({ pos: new Float32Array(P), col, glow, tris: n / 3 });
      }
      pieces.set(meta.id, { meta, lods });
    }
    let impTex = null;
    if (index.impostors) {
      const [a, n] = await Promise.all([
        ctx.assets.texture(base + index.impostors.albedo, { srgb: true }),
        ctx.assets.texture(base + index.impostors.normal, { srgb: false }),
      ]);
      for (const t of [a, n]) {
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.anisotropy = 4;
        t.needsUpdate = true;
      }
      a.colorSpace = THREE.SRGBColorSpace;
      impTex = { albedo: a, normal: n };
    }
    const k = { name, index, pieces, impTex };
    kits.set(name, k);
    stats.kits = kits.size;
    stats.pieces += pieces.size;
    return k;
  }

  function pieceOf(id) {
    for (const k of kits.values()) {
      const p = k.pieces.get(id);
      if (p) return { ...p, kit: k };
    }
    throw new Error(`kit: unknown piece ${id}`);
  }

  // --- placement expansion (deterministic) ---
  function add(e) {
    const p = pieceOf(e.kit);
    const s = e.scale == null ? [1, 1, 1] : typeof e.scale === 'number' ? [e.scale, e.scale, e.scale] : e.scale;
    const X = e.at[0];
    const Z = -e.at[1];
    const rotY = e.rotY ?? -(e.yaw || 0) * D2R;
    let Y;
    if (e.y != null) Y = e.y;
    else if (p.meta.conform || e.conform) Y = ground(X, Z);
    else {
      // the lowest ground under the footprint (no edge hangs in the air on a slope)
      const fr = Math.max(0.2, (p.meta.foot || p.meta.radius * 0.6) * Math.max(s[0], s[2]));
      Y = ground(X, Z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) Y = Math.min(Y, ground(X + dx * fr, Z + dz * fr));
    }
    Y += (e.lift || 0) - (e.sink ?? (p.meta.instanced ? 0.05 : 0.04));
    const inst = {
      id: e.id || `${e.kit}-${instances.length}`, piece: p, kit: e.kit, X, Y, Z, rotY, s, conform: !!(p.meta.conform || e.conform),
      group: e.group || null, layer: e.layer || p.meta.layer, d: 0, lod: -1, prev: -1, fade: 1,
      // W-36: a merge cell instead of the 64 m tile (an interior's room: its own draw, shown / hidden by the portals)
      cell: e.cell || null,
    };
    instances.push(inst);
    return inst;
  }

  function placeLine(L) {
    const p = pieceOf(L.kit);
    const len = p.meta.length || 2;
    const pts = L.closed ? [...L.points, L.points[0]] : L.points;
    let along = 0;
    const gapAt = (L.gaps || []).map((g) => ({ ...g, used: false }));
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const segL = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.round(segL / len));
      const k = segL / (n * len);
      const wx = (bx - ax) / segL;
      const wz = -(by - ay) / segL;
      const rotY = Math.atan2(-wz, wx);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const at = [ax + (bx - ax) * t, ay + (by - ay) * t];
        const s0 = along + (j + 0.5) * len * k;
        let kit = L.kit;
        for (const g of gapAt) {
          if (!g.used && Math.abs(g.at - s0) <= len * k * 0.5 + 1e-6) {
            kit = g.kit;
            g.used = true;
          }
        }
        add({ kit, at, rotY, scale: [k * (L.overlap ?? 1.03), 1, 1], conform: true, sink: L.sink });
      }
      const cover = p.meta.cover;
      // W-38: any cover kind of a linear piece (the hedges, kit-shire's reed beds) runs along the line
      if (cover) covers.segments.push({ ax, az: -ay, bx, bz: -by, kind: cover });
      along += segL;
    }
    if (L.ends) {
      add({ kit: L.ends, at: pts[0], yaw: 0 });
      if (!L.closed) add({ kit: L.ends, at: pts[pts.length - 1], yaw: 0 });
    }
  }

  function placeScatter(S) {
    const R = rng(S.seed || 1);
    const pts = [];
    let tries = 0;
    while (pts.length < S.n && tries++ < S.n * 30) {
      const a = R() * Math.PI * 2;
      const r = S.r * Math.sqrt(R());
      const x = S.c[0] + Math.cos(a) * r;
      const y = S.c[1] + Math.sin(a) * r;
      if (pts.some((q) => Math.hypot(q[0] - x, q[1] - y) < (S.minGap ?? 1.2))) continue;
      pts.push([x, y]);
      const sc = S.scale ? S.scale[0] + (S.scale[1] - S.scale[0]) * R() : 1;
      addCover(add({ kit: S.kits[Math.floor(R() * S.kits.length) % S.kits.length], at: [x, y], yaw: R() * 360, scale: sc }));
    }
  }

  function placePatch(Pt) {
    const R = rng(Pt.seed || 7);
    const piece = pieceOf('tallgrass');
    const pr = piece.meta.coverRadius || 2.4;
    const step = pr * 1.25;
    const rr = Math.max(0, Pt.r - pr * 0.55);
    for (let j = -Math.ceil(rr / step); j <= Math.ceil(rr / step); j++) {
      for (let i = -Math.ceil(rr / step); i <= Math.ceil(rr / step); i++) {
        const x = (i + (j & 1 ? 0.5 : 0)) * step + (R() - 0.5) * 0.6;
        const y = j * step * 0.87 + (R() - 0.5) * 0.6;
        if (Math.hypot(x, y) > rr + 0.3) continue;
        add({ kit: 'tallgrass', at: [Pt.c[0] + x, Pt.c[1] + y], yaw: R() * 360, scale: [0.95 + R() * 0.2, 0.9 + R() * 0.25, 0.95 + R() * 0.2] });
      }
    }
    if (rr === 0) add({ kit: 'tallgrass', at: Pt.c, yaw: R() * 360 });
    covers.circles.push({ X: Pt.c[0], Z: -Pt.c[1], r: Math.max(0.8, Pt.r - COVER_REACH.grassInset), kind: 'grass' });
  }

  /** A cottage from the modules: walls (front door + round windows), the cap roof and a chimney (roof group). */
  function placeHouse(H) {
    const id = H.id || `house-${buildings.size}`;
    const yaw = (H.yaw || 0) * D2R;
    const c = Math.cos(-yaw);
    const sn = Math.sin(-yaw);
    // local (x right, z towards the front) → map (x, y): world X = x, Z = -y
    const toMap = (lx, lz) => [H.at[0] + lx * c + lz * sn, H.at[1] - (-lx * sn + lz * c)];
    const w = H.w;
    const d = H.d;
    const X0 = H.at[0];
    const Z0 = -H.at[1];
    // the floor: the mean ground of the corners (the plinth reaches 0.8 m down)
    let g = 0;
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]]) {
      const [mx, my] = toMap(lx, lz);
      g += ground(mx, -my);
    }
    g /= 5;
    const floor = g + (H.lift ?? 0.1);
    const rot = -yaw;
    const wallAt = (lx, lz, side, k) => {
      // side: rotation of the module (0: front faces +z local), k: length scale
      add({ kit: 'house_wall_2m', at: toMap(lx, lz), rotY: rot + side, y: floor, scale: [k, 1, 1], group: id });
    };
    const nW = Math.max(1, Math.round(w / 2));
    const nD = Math.max(1, Math.round(d / 2));
    const kw = w / (nW * 2);
    const kd = (d + 0.28) / (nD * 2);
    for (let i = 0; i < nW; i++) {
      const lx = -w / 2 + (i + 0.5) * (w / nW);
      wallAt(lx, d / 2, 0, kw);
      wallAt(lx, -d / 2, Math.PI, kw);
    }
    for (let i = 0; i < nD; i++) {
      const lz = -d / 2 - 0.14 + (i + 0.5) * ((d + 0.28) / nD);
      wallAt(w / 2, lz, Math.PI / 2, kd);
      wallAt(-w / 2, lz, -Math.PI / 2, kd);
    }
    const face = 0.15;
    add({ kit: 'house_door_round', at: toMap(0, d / 2 + face), rotY: rot, y: floor - 0.02, group: id });
    for (const sx of [-1, 1]) {
      const lx = sx * Math.min(w / 2 - 0.8, 1.75);
      add({ kit: 'house_window_round', at: toMap(lx, d / 2 + face), rotY: rot, y: floor + 1.45, group: id });
    }
    for (const sx of [-1, 1]) add({ kit: 'house_window_round', at: toMap(sx * (w / 2 + face), 0), rotY: rot + sx * Math.PI / 2, y: floor + 1.45, group: id });
    add({ kit: 'house_roof', at: toMap(0, 0), rotY: rot, y: floor + 2.55, scale: [w / 4, 1, d / 4], group: id, layer: 'roof' });
    if (H.chimney !== false) add({ kit: 'house_chimney', at: toMap(w * 0.28, -d * 0.18), rotY: rot, y: floor + 1.9, group: id, layer: 'roof' });
    buildings.set(id, { id, X: X0, Z: Z0, floor, w, d, yaw: H.yaw || 0 });
    stats.buildings = buildings.size;
  }

  /** The cover of a single placed piece (W-38: any kind — grass, kit-shire's reeds — round; a linear one along it). */
  function addCover(inst) {
    const cv = inst.piece.meta.cover;
    if (cv && cv !== 'hedge' && !inst.piece.meta.length) covers.circles.push({ X: inst.X, Z: inst.Z, r: Math.max(0.8, (inst.piece.meta.coverRadius || 2.4) * inst.s[0] - COVER_REACH.grassInset), kind: cv });
    else if (cv) {
      const L = (inst.piece.meta.length || 2) * inst.s[0] * 0.5;
      const dx = Math.cos(inst.rotY) * L;
      const dz = -Math.sin(inst.rotY) * L;
      covers.segments.push({ ax: inst.X - dx, az: inst.Z - dz, bx: inst.X + dx, bz: inst.Z + dz, kind: cv });
    }
    return inst;
  }

  function place(items) {
    for (const e of items) {
      if (e.line) placeLine(e.line);
      else if (e.scatter) placeScatter(e.scatter);
      else if (e.patch) placePatch(e.patch);
      else if (e.house) placeHouse(e.house);
      else if (e.kit) {
        addCover(add(e));
      }
    }
    stats.instances = instances.length;
  }

  // --- building the draws ---
  const tmpBox = new THREE.Box3();
  function transformInto(inst, lod, outPos, outCol, outGlow, off) {
    const P = lod.pos;
    const c = Math.cos(inst.rotY);
    const sn = Math.sin(inst.rotY);
    const [sx, sy, sz] = inst.s;
    const n = P.length / 3;
    const g0 = inst.Y;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] * sx;
      const y = P[i * 3 + 1] * sy;
      const z = P[i * 3 + 2] * sz;
      const X = inst.X + x * c + z * sn;
      const Z = inst.Z - x * sn + z * c;
      let Y = g0 + y;
      if (inst.conform) Y = ground(X, Z) + (inst.Y - ground(inst.X, inst.Z)) + y;
      outPos[(off + i) * 3] = X;
      outPos[(off + i) * 3 + 1] = Y;
      outPos[(off + i) * 3 + 2] = Z;
    }
    outCol.set(lod.col, off * 3);
    outGlow.set(lod.glow, off);
    return n;
  }

  /** World AABB of a placed piece (occluder boxes, culling). */
  function boxOf(inst, out = new THREE.Box3()) {
    const m = inst.piece.meta;
    const c = Math.abs(Math.cos(inst.rotY));
    const sn = Math.abs(Math.sin(inst.rotY));
    const hx = Math.max(Math.abs(m.min[0]), Math.abs(m.max[0])) * inst.s[0];
    const hz = Math.max(Math.abs(m.min[2]), Math.abs(m.max[2])) * inst.s[2];
    const ex = hx * c + hz * sn;
    const ez = hx * sn + hz * c;
    out.min.set(inst.X - ex, inst.Y + Math.min(0, m.min[1]) * inst.s[1] - 0.3, inst.Z - ez);
    out.max.set(inst.X + ex, inst.Y + m.max[1] * inst.s[1] + 0.3, inst.Z + ez);
    return out;
  }

  function makeStatic(name, list, layer) {
    let n = 0;
    for (const inst of list) n += inst.piece.lods[0].pos.length / 3;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n);
    let off = 0;
    for (const inst of list) off += transformInto(inst, inst.piece.lods[0], pos, col, glow, off);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mats.static);
    mesh.name = name;
    mesh.renderOrder = KIT_RENDER_ORDER;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.kitLayer = layer;
    mesh.userData.kitTris = n / 3;
    if (layer === 'wall' || layer === 'roof') {
      mesh.userData.occluder = layer;
      mesh.userData.kitBoxes = list.map((i) => boxOf(i));
    }
    root.add(mesh);
    staticMeshes.push(mesh);
    stats.static.meshes++;
    stats.static.tris += n / 3;
    return mesh;
  }

  function makeTreeBucket(id, list) {
    const p = list[0].piece;
    const kitImp = p.kit.impTex && p.meta.impostor ? p.kit : null;
    const meshes = [];
    const attrs = [];
    const cap = list.length;
    const geomOf = (lod) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(lod.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(lod.col, 3));
      g.computeVertexNormals();
      return g;
    };
    const geoms = [geomOf(p.lods[0]), geomOf(p.lods[1] || p.lods[0])];
    if (kitImp) {
      const { S, y0 } = p.meta.impostor;
      const g = new THREE.PlaneGeometry(S, S);
      g.translate(0, y0 + S / 2, 0);
      geoms.push(g);
    }
    geoms.forEach((g, k) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aKit', a);
      // W-52a: the impostor card uses ITS kit's atlas (mats.impFor: one material per atlas, one shared program)
      const mesh = new THREE.InstancedMesh(g, k === 2 ? mats.impFor(kitImp.impTex, kitImp.index.impostors) : mats.inst, cap);
      mesh.name = `kit-${id}-${k === 2 ? 'impostor' : `lod${k}`}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = k < 2 && p.meta.shadow !== false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // culled per instance in update()
      // one instance until the first update: the warm-up compiles the program
      mesh.count = 1;
      a.array.set([0, 1, 0, p.meta.impostor?.row ?? 0], 0);
      mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(list[0].X, list[0].Y, list[0].Z));
      if (k < 2) {
        mesh.userData.occluder = 'crown';
        mesh.userData.kitBoxes = list.map((i) => boxOf(i));
      }
      root.add(mesh);
      meshes.push(mesh);
      attrs.push(a);
    });
    treeBuckets.set(id, { piece: p, list, meshes, attrs, tris: geoms.map((g) => (g.index ? g.index.count : g.attributes.position.count) / 3) });
  }

  /** W-38: a turning piece (index `spin: { c, axis, rpm }`): one mesh pivoting on its axle, collider kept static. */
  function makeSpinner(inst) {
    const L = inst.piece.lods[0];
    const sp = inst.piece.meta.spin;
    const n = L.pos.length / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (L.pos[i * 3] - sp.c[0]) * inst.s[0];
      pos[i * 3 + 1] = (L.pos[i * 3 + 1] - sp.c[1]) * inst.s[1];
      pos[i * 3 + 2] = (L.pos[i * 3 + 2] - sp.c[2]) * inst.s[2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mats.static);
    mesh.name = `kit-spin-${inst.id}`;
    mesh.renderOrder = KIT_RENDER_ORDER;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const c = Math.cos(inst.rotY);
    const sn = Math.sin(inst.rotY);
    const cx = sp.c[0] * inst.s[0];
    const cz = sp.c[2] * inst.s[2];
    mesh.position.set(inst.X + cx * c + cz * sn, inst.Y + sp.c[1] * inst.s[1], inst.Z - cx * sn + cz * c);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = inst.rotY;
    mesh.userData.kitLayer = 'spin';
    mesh.userData.kitTris = n / 3;
    mesh.userData.spinAxis = new THREE.Vector3(...sp.axis).normalize();
    mesh.userData.spinRate = ((sp.rpm || 3) * Math.PI * 2) / 60;
    mesh.userData.spinBase = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), inst.rotY);
    mesh.userData.spinAngle = 0;
    root.add(mesh);
    spinMeshes.push(mesh);
    stats.static.meshes++;
    stats.static.tris += n / 3;
  }

  function addColliders(list, name) {
    if (!phys?.statics) return;
    const tris = [];
    for (const inst of list) {
      const boxes = inst.piece.meta.collide;
      if (!boxes) continue;
      const c = Math.cos(inst.rotY);
      const sn = Math.sin(inst.rotY);
      for (const b of boxes) {
        const [sx, sy, sz] = inst.s;
        if (b.prof) {
          // W-69: a profile slab — a walkable surface that follows the piece's own deck (an arched bridge: ramps up from
          // both ends, no flat box under a curved deck), `prof` = [[x, yTop], …] along the piece's x, between z[0] and
          // z[1], `th` thick (parapets: the same kind, raised off the deck)
          const Y0 = inst.Y; // (not conformed: a deck is one rigid piece)
          const put = (x, y, z) => tris.push(inst.X + x * sx * c + z * sz * sn, Y0 + y * sy, inst.Z - x * sx * sn + z * sz * c);
          const quad = (p, q, r, s) => {
            put(...p);
            put(...q);
            put(...r);
            put(...p);
            put(...r);
            put(...s);
          };
          const [z0, z1] = b.z;
          const th = b.th ?? 0.4;
          for (let k = 0; k + 1 < b.prof.length; k++) {
            const [xa, ya] = b.prof[k];
            const [xb, yb] = b.prof[k + 1];
            quad([xa, ya, z1], [xb, yb, z1], [xb, yb, z0], [xa, ya, z0]); //                    the top
            quad([xa, ya - th, z0], [xb, yb - th, z0], [xb, yb - th, z1], [xa, ya - th, z1]); // the bottom
            quad([xa, ya - th, z1], [xb, yb - th, z1], [xb, yb, z1], [xa, ya, z1]); //           the sides
            quad([xa, ya, z0], [xb, yb, z0], [xb, yb - th, z0], [xa, ya - th, z0]);
          }
          for (const [[x, y], s] of [[b.prof[0], 1], [b.prof[b.prof.length - 1], -1]]) {
            if (s > 0) quad([x, y - th, z1], [x, y, z1], [x, y, z0], [x, y - th, z0]);
            else quad([x, y - th, z0], [x, y, z0], [x, y, z1], [x, y - th, z1]);
          }
          stats.colliders++;
          continue;
        }
        const t = boxTris(-b.h[0] * sx, -b.h[1] * sy, -b.h[2] * sz, b.h[0] * sx, b.h[1] * sy, b.h[2] * sz);
        const cx = b.c[0] * sx;
        const cz = b.c[2] * sz;
        const X = inst.X + cx * c + cz * sn;
        const Z = inst.Z - cx * sn + cz * c;
        const Y = (inst.conform ? ground(X, Z) + (inst.Y - ground(inst.X, inst.Z)) : inst.Y) + b.c[1] * sy;
        for (let i = 0; i < t.length; i += 3) {
          const x = t[i];
          const z = t[i + 2];
          tris.push(X + x * c + z * sn, Y + t[i + 1], Z - x * sn + z * c);
        }
        stats.colliders++;
      }
    }
    if (tris.length) phys.statics.addTriangles(tris, { cat: CAT.SOLID, name });
  }

  function build() {
    if (built) throw new Error('kit: build() once');
    const t0 = performance.now();
    if (!mats) {
      const imp = [...kits.values()].find((k) => k.impTex);
      mats = createKitMaterials({ glowU, coolU, impostorTex: imp?.impTex || null, impostor: imp?.index.impostors || null });
    }
    const tiles = new Map();
    const trees = new Map();
    const roofs = new Map();
    for (const inst of instances) {
      const m = inst.piece.meta;
      if (m.hint) hints.push({ kind: m.hint, id: inst.id, kit: inst.kit, X: inst.X, Y: inst.Y, Z: inst.Z, rotY: inst.rotY, gap: m.gap || null });
      if (m.spin) {
        // W-38: a turning part (the mill wheel): its own mesh, turned in update()
        spinners.push(inst);
      } else if (m.instanced) {
        if (!trees.has(inst.kit)) trees.set(inst.kit, []);
        trees.get(inst.kit).push(inst);
      } else if (inst.layer === 'roof') {
        const k = inst.group || 'loose';
        if (!roofs.has(k)) roofs.set(k, []);
        roofs.get(k).push(inst);
      } else {
        const tk = inst.cell || `${Math.floor(inst.X / KIT_TILE)},${Math.floor(inst.Z / KIT_TILE)}`;
        if (!tiles.has(tk)) tiles.set(tk, { props: [], wall: [] });
        tiles.get(tk)[inst.layer === 'wall' ? 'wall' : 'props'].push(inst);
      }
      // the grass gives way under the pieces (linear pieces: along their length)
      if (grass && m.foot > 0) {
        const L = (m.length || 0) * inst.s[0];
        const steps = Math.max(1, Math.ceil(L / 1.2));
        for (let k = 0; k < steps; k++) {
          const t = steps === 1 ? 0 : k / (steps - 1) - 0.5;
          grass.exclude(inst.X + Math.cos(inst.rotY) * L * t, inst.Z - Math.sin(inst.rotY) * L * t, m.foot * Math.max(inst.s[0] * (L ? 0 : 1), inst.s[2], 0.5) * 0.9, { value: 0, soft: 0.35 });
        }
      }
    }
    for (const [tk, T] of tiles) {
      for (const layer of LAYERS) if (T[layer].length) makeStatic(`kit-${layer}-${tk}`, T[layer], layer);
      addColliders([...T.props, ...T.wall], `kit-${tk}`);
    }
    for (const [gid, list] of roofs) makeStatic(`kit-roof-${gid}`, list, 'roof');
    for (const inst of spinners) makeSpinner(inst);
    if (spinners.length) addColliders(spinners, 'kit-spin');
    for (const [id, list] of trees) {
      makeTreeBucket(id, list);
      addColliders(list, `kit-trees-${id}`);
    }
    stats.tiles = tiles.size;
    stats.trees.instances = [...trees.values()].reduce((s, l) => s + l.length, 0);
    // lanterns: the atmosphere's lantern fire at each light anchor
    if (atmos?.fires) {
      for (const inst of instances) {
        const L = inst.piece.meta.light;
        if (!L || lights.length >= 3) continue;
        const c = Math.cos(inst.rotY);
        const sn = Math.sin(inst.rotY);
        const X = inst.X + L[0] * c + L[2] * sn;
        const Z = inst.Z - L[0] * sn + L[2] * c;
        lights.push(atmos.fires.add({ kind: 'lantern', position: [X, inst.Y + L[1], Z], lit: false }));
      }
      stats.lights = lights.length;
    }
    // an instanced caster for the first frames (the instanced depth program compiles with the first shadow map even
    // when no tree is in the shadow box then): a tree level's own geometry (the same attributes → the same depth
    // program), scaled to nothing
    if (treeBuckets.size) {
      const B0 = treeBuckets.values().next().value;
      warmCaster = new THREE.InstancedMesh(B0.meshes[1].geometry, mats.inst, 1);
      warmCaster.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
      warmCaster.name = 'kit-warm-caster';
      warmCaster.castShadow = true;
      warmCaster.frustumCulled = false;
      root.add(warmCaster);
    }
    stats.covers.grass = covers.circles.length;
    stats.covers.hedge = covers.segments.length;
    built = true;
    stats.buildMs = Math.round(performance.now() - t0);
    return api;
  }

  // --- per frame ---
  const camPos = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const sphere = new THREE.Sphere();

  function fixOccluders(occArg = null) {
    const occ = occArg || ctx.cameraRig?.occlusion;
    // W-36: occlusion.tag() takes userData.kitBoxes itself now (occ.perPiece) — nothing to rewrite
    if (!occ || fixedOcc.has(occ) || occ.perPiece) return;
    fixedOcc.add(occ);
    for (const k of Object.keys(occ.kinds || {})) {
      const objs = occ.kinds[k].objects;
      for (let i = objs.length - 1; i >= 0; i--) {
        const e = objs[i];
        const boxes = e.obj?.userData?.kitBoxes;
        if (!boxes || e.kitPiece) continue;
        objs.splice(i, 1, ...boxes.map((b) => ({ obj: e.obj, box: b, kitPiece: true })));
      }
    }
  }

  function registerCovers(world = ctx.combat) {
    if (!world?.ambush || world === coverWorld) return;
    unregisterCover?.();
    coverWorld = world;
    unregisterCover = world.ambush.registerCover(coverAt);
  }

  function coverAt(x, z) {
    for (const c of covers.circles) if (Math.hypot(x - c.X, z - c.Z) < c.r) return c.kind;
    for (const s of covers.segments) {
      const vx = s.bx - s.ax;
      const vz = s.bz - s.az;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz || 1)));
      if (Math.hypot(x - s.ax - vx * t, z - s.az - vz * t) < COVER_REACH.hedge) return s.kind;
    }
    return null;
  }

  /** The LOD level a tree wants at distance d (hysteresis ± LOD_HYST round the current level's switches). */
  const wantLod = (d, cur, D1, D2, hasImp) => {
    const h = KIT_LOD.hyst;
    const a = D1 * (cur === 0 ? 1 + h : 1 - h);
    const b = D2 * (cur === 2 ? 1 - h : 1 + h);
    const lod = d < (cur < 0 ? D1 : a) ? 0 : d < (cur < 0 ? D2 : b) ? 1 : 2;
    return lod === 2 && !hasImp ? 1 : lod;
  };

  /** W-40e: the canopy's target coverage of one tree (1 = whole) for the focus F and the camera's ground direction. */
  const smoothK = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  function canopyTarget(inst, cy, R, F, dcx, dcz) {
    const tx = inst.X - F.x;
    const tz = inst.Z - F.z;
    const s = tx * dcx + tz * dcz; //       towards the camera (+) / beyond the hero (−)
    const l = Math.abs(tx * dcz - tz * dcx); // sideways from the hero's screen column
    if (cy + R < F.y - 0.5) return 1; //     a crown below the hero (a slope): never in the way
    // (1) in front: between the camera and the hero — his screen column most, crowns nearer the camera by half
    const front = smoothK(-R * 0.8, R * 0.5, s);
    const column = 1 - smoothK(R + 2, R + canopy.side, l);
    const near = canopy.near * smoothK(4, 12, s);
    const kFront = front * Math.max(column, near);
    // (2) round him: a crown whose edge comes within a few metres of him (also beyond him — the tall crowns there rise to
    // the camera's height and fill the TOP of the frame over the way ahead)
    const kRound = canopy.round * (1 - smoothK(R + 4, R + 11, Math.hypot(tx, tz)));
    // (3) at the camera: a crown the camera is in or nearly in
    const kCam = 1 - smoothK(9, 15, Math.hypot(inst.X - camPos.x, cy - camPos.y, inst.Z - camPos.z));
    const k = Math.max(kFront, kRound, kCam);
    return 1 - (1 - canopy.keep) * k;
  }
  function updateTrees(dtS) {
    const L = stats.trees.lod;
    L[0] = L[1] = L[2] = 0;
    stats.trees.fading = 0;
    stats.trees.hidden = 0;
    stats.trees.thinned = 0;
    const CF = canopy ? canopy.focus?.() || null : null;
    let dcx = 0;
    let dcz = 1;
    if (CF) {
      const ex = camPos.x - CF.x;
      const ez = camPos.z - CF.z;
      const el = Math.hypot(ex, ez) || 1;
      dcx = ex / el;
      dcz = ez / el;
    }
    const cfStep = canopy ? Math.min(1, dtS * canopy.rate) : 1;
    let draws = 0;
    const D1 = KIT_LOD.lod1 * lodScale;
    const D2 = KIT_LOD.impostor * lodScale;
    const step = fadeS > 0 ? dtS / fadeS : 1;
    for (const B of treeBuckets.values()) {
      const n = [0, 0, 0];
      const imp = B.piece.meta.impostor;
      const hasImp = !!(imp && B.meshes[2]);
      const R = Math.max(B.piece.meta.radius, B.piece.meta.size[1] * 0.5);
      for (const inst of B.list) {
        const cy = inst.Y + B.piece.meta.size[1] * 0.5 * inst.s[1];
        const d = Math.hypot(inst.X - camPos.x, cy - camPos.y, inst.Z - camPos.z);
        inst.d = d;
        sphere.center.set(inst.X, cy, inst.Z);
        sphere.radius = R * Math.max(inst.s[0], inst.s[1]);
        // the casters stay while their shadow can reach the view (the sphere grows by the tree's height near by)
        if (d < D1 * 1.5) sphere.radius += B.piece.meta.size[1] * inst.s[1] * 1.3;
        const want = wantLod(d, inst.lod, D1, D2, hasImp);
        if (d - sphere.radius > maxDistance || !frustum.intersectsSphere(sphere)) {
          // out of view: switch silently (nobody sees it)
          inst.lod = want;
          inst.prev = -1;
          inst.fade = 1;
          stats.trees.hidden++;
          continue;
        }
        if (inst.lod < 0) {
          inst.lod = want;
          inst.fade = 1;
        } else if (want !== inst.lod) {
          // a switch starts (or turns round mid-way: the level that covered most of the texels is the one we leave)
          inst.prev = inst.fade < 0.5 && inst.prev >= 0 ? inst.prev : inst.lod;
          inst.lod = want;
          inst.fade = inst.prev === want ? 1 : 0;
        }
        if (holdFade != null && inst.prev >= 0 && want === inst.lod) inst.fade = holdFade;
        else if (inst.fade < 1) inst.fade = Math.min(1, inst.fade + step);
        // W-40e: the canopy thinning (eased towards its target; LOD0 / LOD1 only — the impostors are far away)
        if (canopy && inst.canopyV !== canopyV) {
          inst.canopyV = canopyV;
          const mx = inst.X;
          const my = -inst.Z;
          inst.canopyIn = (canopy.regions || []).some((r) => mx >= r[0] && mx <= r[2] && my >= r[1] && my <= r[3]);
        }
        const ct = CF && inst.canopyIn && d < D2 ? canopyTarget(inst, cy, (B.piece.meta.radius || R) * inst.s[0], CF, dcx, dcz) : 1;
        inst.cf = inst.cf == null ? ct : inst.cf + (ct - inst.cf) * cfStep;
        if (Math.abs(inst.cf - ct) < 0.004) inst.cf = ct;
        if (inst.cf < 0.98) stats.trees.thinned++;
        const put = (k, lo0, hi0) => {
          const ck = k < 2 ? inst.cf : 1;
          const lo = lo0 * ck;
          const hi = hi0 * ck;
          if (hi - lo <= 1e-4) return;
          const i = n[k]++;
          const mesh = B.meshes[k];
          if (k === 2) {
            // the card faces the camera (cylindrical), the frame of the camera's direction in the piece's own frame
            const a = Math.atan2(camPos.x - inst.X, camPos.z - inst.Z);
            q.setFromAxisAngle(UP, a);
            m4.compose(v3.set(inst.X, inst.Y, inst.Z), q, s3.set(inst.s[0], inst.s[1], inst.s[0]));
            let rel = (a - inst.rotY) / (Math.PI / 4);
            rel = ((Math.round(rel) % 8) + 8) % 8;
            B.attrs[k].array.set([lo, hi, rel, imp.row], i * 4);
          } else {
            q.setFromAxisAngle(UP, inst.rotY);
            m4.compose(v3.set(inst.X, inst.Y, inst.Z), q, s3.set(inst.s[0], inst.s[1], inst.s[2]));
            B.attrs[k].array.set([lo, hi, 0, 0], i * 4);
          }
          mesh.setMatrixAt(i, m4);
        };
        // NO POP: during a switch both levels draw with complementary 4×4 Bayer masks — the new level covers the
        // texels below `fade`, the old one the rest — so the coverage moves texel by texel over fadeS seconds
        if (inst.fade < 1 && inst.prev >= 0) {
          put(inst.lod, 0, inst.fade);
          put(inst.prev, inst.fade, 1);
          stats.trees.fading++;
        } else put(inst.lod, 0, 1);
        L[inst.lod]++;
      }
      for (let k = 0; k < B.meshes.length; k++) {
        const mesh = B.meshes[k];
        mesh.count = n[k];
        mesh.visible = n[k] > 0;
        if (n[k]) {
          mesh.instanceMatrix.needsUpdate = true;
          B.attrs[k].needsUpdate = true;
          draws++;
        }
      }
    }
    stats.trees.draws = draws;
  }

  function update(camera, dtS = 1 / 60) {
    if (!built) return;
    const t0 = performance.now();
    if (!quality && ctx.core?.pipeline?.quality) {
      quality = ctx.core.pipeline.quality;
      const apply = () => {
        lodScale = TIER_LOD[quality.id] ?? 1;
      };
      quality.onChange(apply);
      apply();
    }
    if (warmCaster && ++warmFrames > 8) {
      warmCaster.removeFromParent();
      warmCaster = null;
    }
    fixOccluders();
    registerCovers();
    camera.updateMatrixWorld();
    camera.getWorldPosition(camPos);
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    // fog limit (the atmosphere's thick-fog distance)
    if (atmos?.params) maxDistance = atmos.params.maxDistance ?? Infinity;
    let draws = 0;
    let tris = 0;
    for (const mesh of staticMeshes) {
      const bs = mesh.geometry.boundingSphere;
      const far = camPos.distanceTo(bs.center) - bs.radius > maxDistance;
      // (W-36: occHidden = a roof the W-29 interior cut hides; kitHidden = a room the interior portals hide)
      mesh.visible = !far && mesh.userData.kitHidden !== true && mesh.userData.occHidden !== true;
      if (mesh.visible && frustum.intersectsSphere(bs)) {
        draws++;
        tris += mesh.userData.kitTris;
      }
    }
    // W-38: the turning parts (the mill wheel): the axle angle on the frame clock, culled like the merged tiles
    for (const mesh of spinMeshes) {
      const bs = mesh.geometry.boundingSphere;
      const far = camPos.distanceTo(mesh.position) - bs.radius > maxDistance;
      mesh.visible = !far;
      if (mesh.visible && frustum.intersectsSphere(sphere.set(mesh.position, bs.radius))) {
        draws++;
        tris += mesh.userData.kitTris;
        mesh.userData.spinAngle = (mesh.userData.spinAngle + mesh.userData.spinRate * dtS) % (Math.PI * 2);
        q.setFromAxisAngle(mesh.userData.spinAxis, mesh.userData.spinAngle);
        mesh.quaternion.copy(mesh.userData.spinBase).multiply(q);
      }
    }
    stats.static.drawsInView = draws;
    stats.static.trisInView = tris;
    updateTrees(dtS);
    // glow of the windows / lantern glass and the lantern lights: as the light falls (no program change)
    if (atmos?.params?.hemi) {
      const want = Math.max(0, Math.min(1, (1.05 - atmos.params.hemi.intensity) / 0.45));
      const cur = glowU.value.w / 2.6;
      const k = Math.min(1, dtS * 1.5);
      glowU.value.w = (cur + (want - cur) * k) * 2.6;
      const lit = want > 0.5;
      for (const f of lights) if (f.lit !== lit) f.setLit(lit);
    }
    stats.updateMs = performance.now() - t0;
  }

  const api = {
    root,
    kits,
    instances,
    buildings,
    covers,
    lights,
    stats,
    /** W-38: placed pieces with an index `hint` ({ kind, id, kit, X, Y, Z, rotY, gap }) — after build(). */
    hints,
    /** W-38: the turning parts' meshes (the mill wheel). */
    spinMeshes,
    /** W-38: the nearest hint within r m of a world point (optionally of one kind), or null. */
    hintNear(X, Z, r = 2, kind = null) {
      let best = null;
      let bd = r;
      for (const h of hints) {
        if (kind && h.kind !== kind) continue;
        const d = Math.hypot(h.X - X, h.Z - Z);
        if (d <= bd) {
          bd = d;
          best = h;
        }
      }
      return best;
    },
    glow: glowU,
    /** W-36: the cool (moon) glow uniform: rgb, w = strength (its owner drives it; update() leaves it alone). */
    glowCool: coolU,
    get materials() {
      return mats;
    },
    staticMeshes,
    treeBuckets,
    loadKit,
    place,
    build,
    update,
    coverAt,
    boxOf,
    /** Loads a placement file (its kits first) and places it. */
    async loadPlacement(url) {
      const P = await ctx.assets.json(url);
      if (P.format !== 'souls-kitplace-1') throw new Error(`kit: unknown placement format ${P.format}`);
      for (const k of P.kits || ['common']) await loadKit(k);
      place(P.items || []);
      return P;
    },
    /** The tree LOD distances in force (m): { lod1, impostor } × the tier scale, the hysteresis and the fade time — QA. */
    get lodDistances() {
      return { lod1: KIT_LOD.lod1 * lodScale, impostor: KIT_LOD.impostor * lodScale, hyst: KIT_LOD.hyst, fadeS };
    },
    /**
     * W-40e: the canopy thinning (null: off). o = { regions: [[x0, y0, x1, y1]] (map metres; the trees inside take
     * part), focus() → { x, y, z } (world: the hero's chest) | null, keep?, near?, side?, rate? }.
     */
    setCanopy(o) {
      canopy = o ? { ...CANOPY_DEF, ...o } : null;
      canopyV++;
      if (!canopy) for (const B of treeBuckets.values()) for (const inst of B.list) inst.cf = 1;
    },
    get canopy() {
      return canopy;
    },
    /** QA: overrides the tier scale of the tree LODs (null: back to the tier's). */
    setLodScale(k) {
      lodScale = k == null ? TIER_LOD[quality?.id] ?? 1 : k;
    },
    /** QA: the cross-fade time of a LOD switch (0 = a hard switch, for the pop comparison; null: back to KIT_LOD.fadeS). */
    setFade(seconds) {
      fadeS = seconds == null ? KIT_LOD.fadeS : Math.max(0, seconds);
    },
    /** QA: holds every running switch at this cross-fade share (0..1) — the transition images; null releases it. */
    holdFade(t) {
      holdFade = t == null ? null : Math.max(0, Math.min(1, t));
    },
    /** Registers the covers with a combat world's ambush now (update() does it by itself for ctx.combat). */
    attachCombat(world) {
      registerCovers(world);
    },
    /** Hands the per-piece occluder boxes to a W-29 occlusion instance now (update() does it for ctx.cameraRig). */
    fixOccluders,
    phys,
    /** Pieces further than this (m) are not drawn (thick fog). */
    setMaxDistance(m) {
      maxDistance = m;
    },
    dispose() {
      unregisterCover?.();
      root.removeFromParent();
      for (const m of staticMeshes) m.geometry.dispose();
      for (const m of spinMeshes) m.geometry.dispose();
      for (const B of treeBuckets.values()) for (const m of B.meshes) m.geometry.dispose();
      for (const f of lights) f.remove();
      if (mats) for (const m of Object.values(mats)) m?.dispose();
    },
  };
  void tmpBox;
  return api;
}
