// W-PROTO world: the Hobbiton corner (TERV-2 3.3 M03–M04, simplified) built procedurally — no textures, no GLBs.
// Map: x east, z south (+z towards the camera; the 3/4 camera looks north, yaw 0). ~150 × 120 m playable.
//
//   north   the Hill (Domb) with three round-door hobbit-hole fronts cut into its south face, chimneys on top
//   z -30   the garden hedges (gaps in front of the doors), the path down, the rest lantern by the path
//   west    the mill on the north bank of the Water (turning water wheel on its south wall, in the river), the
//           loading yard west of it (crates, a dark angular cart, sacks, a lantern post) — the ruffians' camp;
//           tall-grass patch 1 north-east of the yard
//   z ~ 6   the Water flowing west → east (a flat stylized band, 9 m wide), the two-arch stone bridge at x 15
//   south   the meadow (hedge rows, tall-grass patch 2) — the wolves come here at dusk
//
// Everything static is merged per 32 m chunk and material (world / occluder / window glass): a handful of draws in view.
// Collision: the terrain as the physics heightfield (1 m samples of the same height function), crates / walls /
// buildings / hedges / the bridge as BVH triangles, the river and the map edge as actor-only blockers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAT, fillHeightfield, getPhysWorld } from '../../src/phys/phys.js';
import { boxTris } from '../../src/phys/soup.js';
import { grassMaterial, waterMaterial, worldMaterial } from './look.js';

/** The Shire palette (TERV-2 4.1, sRGB). */
export const PAL = Object.freeze({
  grass: '#6f9a4c', grassDark: '#4d7a3e', hedge: '#3f6b3a', oak: '#5c7f3a', beech: '#b9893f', path: '#9a7b55',
  plaster: '#d8cbb0', beam: '#5b4632', thatch: '#b08a4f', stone: '#9c968a', water: '#4d6f78', mud: '#7a6a4e',
  doorGreen: '#2f5d3a', doorYellow: '#c9a227', doorRed: '#8e3b2e', doorBlue: '#3d5a78', brass: '#b87333',
  window: '#ffb35c', dark: '#3a3430', slate: '#5e5650', crate: '#8a6a44', sack: '#b8a27a', bark: '#5a4632',
});

// ------------------------------------------------------------------------------------------------ layout

const RIVER_W = 4.6;
/** The river's centre line z(x). */
export const riverZ = (x) => 6 + 2.2 * Math.sin(x * 0.045 + 0.6);
export const BRIDGE = Object.freeze({ x: 15, half: 1.7, z0: riverZ(15) - RIVER_W - 2.6, z1: riverZ(15) + RIVER_W + 2.6, rise: 1.15 });
export const MILL = Object.freeze({ x0: -34, x1: -22, z0: -8, z1: 0, wheel: { x: -28, y: 0.95, z: 1.45, r: 2.5 } });
export const YARD = Object.freeze({ x0: -55, x1: -35, z0: -16, z1: 1 });
export const DOORS = Object.freeze([
  { x: -20, z: -42, color: PAL.doorGreen },
  { x: 0, z: -42, color: PAL.doorYellow },
  { x: 20, z: -42, color: PAL.doorRed },
]);
const NOTCH = { half: 3.4, depth: 8, level: 0.55 };
/** Tall-grass patches (hiding): centre, radius. */
export const PATCHES = Object.freeze([
  { x: -31.5, z: -17, r: 5.6, name: 'malom' },
  { x: 38, z: 31, r: 7, name: 'rét' },
]);
/** Hedge segments (x0, z0) → (x1, z1), height. Their foot also hides a crouching hero (within 1 m). */
export const HEDGES = Object.freeze([
  // the garden line in front of the hobbit holes, gaps at the doors and at x 10 (the path)
  { a: [-34, -30], b: [-21.5, -30], h: 1.7 }, { a: [-18.5, -30], b: [-1.5, -30], h: 1.6 }, { a: [1.5, -30], b: [8.5, -30], h: 1.7 },
  { a: [11.5, -30], b: [18.5, -30], h: 1.6 }, { a: [21.5, -30], b: [34, -30], h: 1.7 },
  // garden dividers
  { a: [-10, -30], b: [-10, -36], h: 1.4 }, { a: [10, -30.5], b: [10, -36], h: 1.4 },
  // the meadow south of the Water: two rows with gaps
  { a: [2, 24], b: [16, 24], h: 1.8 }, { a: [19, 24], b: [27, 24], h: 1.8 }, { a: [48, 20], b: [48, 34], h: 1.9 }, { a: [48, 37.5], b: [48, 50], h: 1.9 },
  // between the yard and the path (the camp's east edge), one gap
  { a: [-38, -31], b: [-38, -23], h: 1.6 },
]);
const PATHS = [
  [[0, -36], [2, -28], [5, -22], [9, -14], [13, -6], [15, BRIDGE.z0]],
  [[15, BRIDGE.z1], [17, 18], [22, 25], [32, 30], [44, 36]],
  [[5, -22], [-6, -17], [-18, -13], [-30, -9], [-42, -6]],
];
const PATH_W = 1.25;
export const REST = Object.freeze({ x: 4.2, z: -24.6, hero: { x: 5.2, z: -21.8, yaw: Math.PI * 0.1 } });
/** Lantern lights (scene.js adds them to the atmosphere at dusk). */
export const LANTERNS = Object.freeze([
  { x: REST.x, y: 2.15, z: REST.z, rest: true },
  { x: -45, y: 2.55, z: -7, yard: true },
  { x: -34.7, y: 2.4, z: -3.4 },
]);
/** Where the enemies stand (scene.js). Yaw: 0 faces +z (south). */
export const SPAWNS = Object.freeze({
  ruffians: [
    { type: 'fork', x: -44.5, z: -4.2, yaw: Math.PI * 0.85 },
    { type: 'brigand-club', x: -49, z: -10.5, yaw: -Math.PI * 0.4 },
    // (W-34h: `&patrol=1` — a beat along the mill's tall grass, the decoy stone's test)
    { type: 'brigand-knife', x: -36.9, z: -15.2, yaw: -Math.PI * 0.5, patrol: [[-36.9, -15.2], [-37.5, -24.5], [-24.5, -25.5]] },
  ],
  wolves: [{ type: 'wolf-leader', x: 57, z: 44, yaw: -2.4 }, { type: 'wolf', x: 60, z: 40, yaw: -2.2 }],
  park: { x: -112, z: 112 },
  rider: { x: BRIDGE.x, z: (BRIDGE.z0 + BRIDGE.z1) / 2, yaw: Math.PI },
});
export const BOUNDS = Object.freeze({ x0: -78, x1: 78, z0: -70, z1: 62 });

// ------------------------------------------------------------------------------------------------ height

const ss = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/** Rectangle weight: 1 inside, fading to 0 over `f` m outside. */
function rectW(x, z, x0, z0, x1, z1, f) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return 1 - ss(0, f, Math.hypot(dx, dz));
}

/** The ground height (m). The physics heightfield samples it every metre; the mesh every 2 m. */
export function groundH(x, z) {
  let h = 0.35 * Math.sin(x * 0.07 + 1) * Math.cos(z * 0.05) + 0.22 * Math.sin((x - z) * 0.11) + 0.15;
  // the Hill
  const dx = x / 75;
  const dz = (z + 66) / 34;
  const d = Math.hypot(dx, dz);
  h += 13 * ss(0, 1, (1 - d) / 0.6);
  // the south meadow rises a little towards the bottom of the screen
  h += 0.8 * ss(20, 60, z);
  // the door notches cut into the Hill
  for (const D of DOORS) {
    const w = rectW(x, z, D.x - NOTCH.half, D.z, D.x + NOTCH.half, D.z + NOTCH.depth, 1.4);
    if (w > 0 && h > NOTCH.level) h -= (h - NOTCH.level) * w;
  }
  // the mill floor and the yard
  const wm = Math.max(rectW(x, z, MILL.x0 - 1, MILL.z0 - 1, MILL.x1 + 1, MILL.z1, 2.5), rectW(x, z, YARD.x0, YARD.z0, YARD.x1, YARD.z1, 3));
  if (wm > 0) h += (0.2 - h) * wm;
  // the Water
  const dr = Math.abs(z - riverZ(x));
  h += (-1.45 - h) * ss(RIVER_W + 1.6, RIVER_W - 0.8, dr);
  return h;
}

/** Distance from (x, z) to the nearest path segment. */
function pathDist(x, z) {
  let best = Infinity;
  for (const P of PATHS) {
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i];
      const [bx, bz] = P[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ geometry helpers

let seed = 7;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const hash = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const C = new THREE.Color();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S = new THREE.Vector3();
const T = new THREE.Vector3();

/** A non-indexed geometry with only position + per-triangle colour (jitter ±j). */
function paint(geo, color, j = 0.05) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const cols = Array.isArray(color) ? color : [color];
  for (let t = 0; t < n; t += 3) {
    C.set(cols[(t / 3) % cols.length]);
    const f = 1 + (rnd() - 0.5) * 2 * j;
    for (let v = 0; v < 3; v++) {
      col[(t + v) * 3] = C.r * f;
      col[(t + v) * 3 + 1] = C.g * f;
      col[(t + v) * 3 + 2] = C.b * f;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** Places a geometry: position, yaw (about y), optional pitch / roll, scale. */
function put(g, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) {
  E.set(pitch, yaw, roll, 'YXZ');
  Q.setFromEuler(E);
  M.compose(T.set(x, y, z), Q, S.set(sx, sy, sz));
  g.applyMatrix4(M);
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
/** A lumpy low-poly blob (crowns, bushes, sacks, stones): an icosahedron with its shared corners jittered. */
function blob(r, detail = 0, jit = 0.18) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + (hash(Math.round(x * 100), Math.round(y * 100 + z * 37)) - 0.5) * 2 * jit;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}
/** A flat ring (annulus) facing +z, depth `d`, as a closed prism of seg quads. */
function ring(rIn, rOut, d, seg = 12) {
  const pos = [];
  const q = (a, b, c, e) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const p = (r, a, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
    q(p(rIn, a0, d / 2), p(rOut, a0, d / 2), p(rOut, a1, d / 2), p(rIn, a1, d / 2)); // front
    q(p(rOut, a0, d / 2), p(rOut, a0, -d / 2), p(rOut, a1, -d / 2), p(rOut, a1, d / 2)); // outer side
    q(p(rIn, a1, d / 2), p(rIn, a1, -d / 2), p(rIn, a0, -d / 2), p(rIn, a0, d / 2)); // inner side
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
/** A disc facing +z (a cylinder lying on its axis). */
function disc(r, d, seg = 12) {
  return new THREE.CylinderGeometry(r, r, d, seg, 1).rotateX(Math.PI / 2);
}
/** A gable roof prism: ridge along x, width w (z), length l (x), height h, overhang o. */
function gable(l, w, h, o = 0.4) {
  const x0 = -l / 2 - o;
  const x1 = l / 2 + o;
  const z0 = -w / 2 - o;
  const z1 = w / 2 + o;
  const pos = [];
  const q = (a, b, c, e) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  const t = (a, b, c) => pos.push(...a, ...b, ...c);
  q([x0, 0, z1], [x1, 0, z1], [x1, h, 0], [x0, h, 0]); // south slope
  q([x1, 0, z0], [x0, 0, z0], [x0, h, 0], [x1, h, 0]); // north slope
  t([x0, 0, z0], [x0, 0, z1], [x0, h, 0]);
  t([x1, 0, z1], [x1, 0, z0], [x1, h, 0]);
  q([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]); // eaves underside
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Oriented box triangles (collision): centre, half sizes, yaw. */
function obbTris(cx, cy, cz, hx, hy, hz, yaw = 0) {
  const t = boxTris(-hx, -hy, -hz, hx, hy, hz);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let i = 0; i < t.length; i += 3) {
    const x = t[i];
    const z = t[i + 2];
    t[i] = cx + x * c + z * s;
    t[i + 1] += cy;
    t[i + 2] = cz - x * s + z * c;
  }
  return t;
}

// ------------------------------------------------------------------------------------------------ build

/**
 * Builds the world into `scene`, the heightfield and the colliders into the physics world. Returns
 * { groundY, update(dt), wheel, windows (material), lanternMeshes, stats, occluderMaterial }.
 */
export function buildWorld(ctx, scene) {
  seed = 7;
  const phys = getPhysWorld(ctx);
  const CHUNK = 32;
  const buckets = new Map(); // `${mat}|${cx},${cz}` → geometries
  const add = (mat, g) => {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const cx = Math.floor((bb.min.x + bb.max.x) / 2 / CHUNK);
    const cz = Math.floor((bb.min.z + bb.max.z) / 2 / CHUNK);
    const k = `${mat}|${cx},${cz}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(g);
  };
  const solid = []; // collision triangles (SOLID)
  const blockers = []; // actor-only triangles
  const colBox = (cx, cy, cz, hx, hy, hz, yaw = 0, list = solid) => list.push(...obbTris(cx, cy, cz, hx, hy, hz, yaw));

  // --- terrain: the physics heightfield and the faceted mesh
  fillHeightfield(phys.terrain, groundH, { tx0: -2, ty0: -2, tx1: 1, ty1: 1 });
  const GX0 = -96;
  const GX1 = 96;
  const GZ0 = -80;
  const GZ1 = 80;
  const STEP = 1;
  // smooth value noise (≈ 14 m cells) for broad, soft colour drifts instead of per-cell blocks
  const vnoise = (x, z, s) => {
    const fx = x / s;
    const fz = z / s;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = ss(0, 1, fx - ix);
    const tz = ss(0, 1, fz - iz);
    const a = hash(ix, iz);
    const b = hash(ix + 1, iz);
    const c = hash(ix, iz + 1);
    const d = hash(ix + 1, iz + 1);
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  const CG = new THREE.Color(PAL.grass);
  const CGD = new THREE.Color(PAL.grassDark);
  const CP = new THREE.Color(PAL.path);
  const CM = new THREE.Color(PAL.mud);
  const CGARD = new THREE.Color('#86ad55');
  const CHILL = new THREE.Color('#7fa35a');
  const CROCK = new THREE.Color('#8b8f74');
  const CBED = new THREE.Color('#4a4c42');
  const CYARD = new THREE.Color('#8c7a58');
  const W = new THREE.Color();
  const terrainCol = (x, z, ny) => {
    const h = groundH(x, z);
    const n = vnoise(x, z, 14) * 0.7 + vnoise(x + 31, z - 17, 5) * 0.3;
    const dr = Math.abs(z - riverZ(x));
    if (dr < RIVER_W - 0.8) return C.copy(CBED);
    W.copy(CG).lerp(CGD, ss(0.35, 0.75, n) * 0.8);
    if (h > 5) W.lerp(CHILL, 0.3 * ss(5, 10, h));
    if (z > -35 && z < -30.5 && Math.abs(x) < 34) W.lerp(CGARD, 0.45);
    if (ny < 0.75) W.lerp(CROCK, ss(0.75, 0.55, ny) * 0.6);
    if (x > YARD.x0 - 1 && x < MILL.x1 + 1 && z > YARD.z0 - 1 && z < 1.5) W.lerp(CYARD, 0.75 - n * 0.25);
    if (dr < RIVER_W + 1.6) W.lerp(CM, ss(RIVER_W + 1.6, RIVER_W, dr) * 0.8);
    const pd = pathDist(x, z);
    W.lerp(CP, ss(PATH_W + 0.6, PATH_W - 0.3, pd) * (0.85 + n * 0.15));
    return C.copy(W);
  };
  {
    const VA = new THREE.Vector3();
    const VB = new THREE.Vector3();
    const VC = new THREE.Vector3();
    const N = new THREE.Vector3();
    const chunks = new Map();
    for (let zi = GZ0; zi < GZ1; zi += STEP) {
      for (let xi = GX0; xi < GX1; xi += STEP) {
        const k = `${Math.floor(xi / CHUNK)},${Math.floor(zi / CHUNK)}`;
        if (!chunks.has(k)) chunks.set(k, { pos: [], col: [] });
        const ch = chunks.get(k);
        // alternate the diagonal for a less regular facet pattern
        const flip = (((xi / STEP) + (zi / STEP)) & 1) === 1;
        const p = [[xi, zi], [xi + STEP, zi], [xi + STEP, zi + STEP], [xi, zi + STEP]].map(([x, z]) => [x, groundH(x, z), z]);
        const tris = flip ? [[0, 3, 1], [1, 3, 2]] : [[0, 3, 2], [0, 2, 1]];
        for (const [a, b, c] of tris) {
          VA.fromArray(p[a]);
          VB.fromArray(p[b]);
          VC.fromArray(p[c]);
          N.subVectors(VB, VA).cross(VC.clone().sub(VA)).normalize();
          const cx = (VA.x + VB.x + VC.x) / 3;
          const cz = (VA.z + VB.z + VC.z) / 3;
          const col = terrainCol(cx, cz, Math.abs(N.y));
          const f = 0.975 + rnd() * 0.05;
          ch.pos.push(...p[a], ...p[b], ...p[c]);
          for (let v = 0; v < 3; v++) ch.col.push(col.r * f, col.g * f, col.b * f);
        }
      }
    }
    const mat = worldMaterial({ name: 'wp-terrain' });
    for (const [, ch] of chunks) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(ch.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(ch.col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.name = 'wp-terrain';
      m.matrixAutoUpdate = false;
      scene.add(m);
    }
  }

  // --- the Water
  {
    const pos = [];
    const bank = [];
    const across = [-RIVER_W - 0.3, -RIVER_W + 0.9, 0, RIVER_W - 0.9, RIVER_W + 0.3];
    const bk = [1, 0.35, 0, 0.35, 1];
    for (let x = GX0; x < GX1; x += 2) {
      for (let i = 0; i < across.length - 1; i++) {
        const z00 = riverZ(x) + across[i];
        const z01 = riverZ(x) + across[i + 1];
        const z10 = riverZ(x + 2) + across[i];
        const z11 = riverZ(x + 2) + across[i + 1];
        const y = -0.35;
        pos.push(x, y, z00, x, y, z01, x + 2, y, z11, x, y, z00, x + 2, y, z11, x + 2, y, z10);
        bank.push(bk[i], bk[i + 1], bk[i + 1], bk[i], bk[i + 1], bk[i]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aBank', new THREE.Float32BufferAttribute(bank, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterMaterial());
    m.receiveShadow = true;
    m.name = 'wp-water';
    scene.add(m);
    // the river blockers (actor-only): segments along both banks, open where the bridge crosses
    for (let x = GX0; x < GX1; x += 2) {
      if (x + 2 > BRIDGE.x - BRIDGE.half && x < BRIDGE.x + BRIDGE.half) continue;
      const zc = riverZ(x + 1);
      const yaw = -Math.atan2(riverZ(x + 2) - riverZ(x), 2);
      colBox(x + 1, -0.2, zc, 1.15, 2.2, RIVER_W - 0.05, yaw, blockers);
    }
    // the bridge gap closed below the deck (the parapets go down to the river bed)
  }

  const wm = 'world';
  const om = 'occ';
  const gm = 'glass';

  // --- the Hill: hobbit-hole fronts
  for (const D of DOORS) {
    const y0 = NOTCH.level;
    // retaining wall of the notch with the round door set in it
    add(om, put(paint(box(2 * NOTCH.half + 0.6, 3.6, 0.8), PAL.stone, 0.06), D.x, y0 + 1.5, D.z - 0.3));
    colBox(D.x, y0 + 1.5, D.z - 0.3, NOTCH.half + 0.3, 1.8, 0.4);
    add(wm, put(paint(ring(1.02, 1.42, 0.36, 14), ['#a8a294', '#948e80'], 0.05), D.x, y0 + 1.08, D.z + 0.2));
    add(wm, put(paint(disc(1.03, 0.12, 14), D.color, 0.04), D.x, y0 + 1.08, D.z + 0.12));
    add(wm, put(paint(blob(0.11, 0, 0.05), PAL.brass, 0.02), D.x, y0 + 1.08, D.z + 0.22));
    // the step and two round windows with their frames (the glass glows at dusk)
    add(wm, put(paint(box(2.2, 0.18, 0.9), '#8c8678', 0.05), D.x, y0 + 0.02, D.z + 0.55));
    for (const s of [-1, 1]) {
      add(wm, put(paint(ring(0.42, 0.6, 0.3, 10), '#8a7a5c', 0.05), D.x + s * 2.35, y0 + 1.55, D.z + 0.17));
      add(gm, put(paint(disc(0.43, 0.06, 10), PAL.window, 0.02), D.x + s * 2.35, y0 + 1.55, D.z + 0.12));
    }
    // the lintel beam and a little porch roof of turf
    add(wm, put(paint(box(3.6, 0.22, 0.5), PAL.beam, 0.05), D.x, y0 + 2.75, D.z + 0.25));
    // chimney on the hill above
    const cx = D.x + 2.2;
    const cz = D.z - 6.5;
    const ch = groundH(cx, cz);
    add(om, put(paint(box(0.6, 1.8, 0.6), PAL.stone, 0.08), cx, ch + 0.7, cz));
    add(om, put(paint(box(0.75, 0.16, 0.75), '#7d776c', 0.04), cx, ch + 1.62, cz));
    // flower beds and a little gate post in front
    for (let i = 0; i < 7; i++) {
      const fx = D.x + (rnd() - 0.5) * 9;
      const fz = D.z + 9.5 + rnd() * 2;
      if (Math.abs(fx - D.x) < 1.6) continue;
      const fc = ['#c9a227', '#c45a4a', '#e8e0d0', '#8e6aa8'][i % 4];
      add(wm, put(paint(blob(0.32, 0, 0.3), [PAL.oak, PAL.hedge], 0.08), fx, groundH(fx, fz) + 0.2, fz, 0, 1, 0.7, 1));
      add(wm, put(paint(blob(0.12, 0, 0.2), fc, 0.06), fx + 0.12, groundH(fx, fz) + 0.48, fz + 0.1));
    }
  }

  // --- hedges (occluders), with SOLID colliders
  for (const H of HEDGES) {
    const [ax, az] = H.a;
    const [bx, bz] = H.b;
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(bx - ax, bz - az) - Math.PI / 2;
    const n = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const y = groundH(x, z);
      const hh = H.h * (0.9 + rnd() * 0.2);
      add(om, put(paint(box(len / n + 0.25, hh, 0.95), [PAL.hedge, '#46753f', '#3a6236'], 0.07), x, y + hh / 2 - 0.05, z, yaw + (rnd() - 0.5) * 0.06));
      add(om, put(paint(blob(0.62, 0, 0.25), [PAL.hedge, '#4b7a44'], 0.08), x + (rnd() - 0.5) * 0.4, y + hh - 0.05, z + (rnd() - 0.5) * 0.2, rnd() * 3, 1.1, 0.55, 0.9));
    }
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    colBox(cx, groundH(cx, cz) + 0.9, cz, len / 2 + 0.1, 1.4, 0.5, yaw);
  }

  // --- the mill (stone base, timber upper floor, slate roof; the dark angular lean-to of the new owners)
  {
    const { x0, x1, z0, z1 } = MILL;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const L = x1 - x0;
    const W = z1 - z0;
    const fy = 0.2;
    add(om, put(paint(box(L, 4.6, W), ['#a09a8c', PAL.stone, '#8f897c'], 0.07), cx, fy + 0.7, cz)); // base down into the bank
    add(om, put(paint(box(L - 0.2, 2.6, W - 0.2), PAL.plaster, 0.04), cx, fy + 4.3, cz));
    for (let i = 0; i <= 6; i++) {
      const bx = x0 + 0.1 + (i / 6) * (L - 0.2);
      add(om, put(paint(box(0.22, 2.6, 0.12), PAL.beam, 0.05), bx, fy + 4.3, z1 - 0.05));
    }
    add(om, put(paint(box(L, 0.22, 0.16), PAL.beam, 0.05), cx, fy + 3.05, z1 - 0.05));
    add(om, put(paint(gable(L, W, 3.0, 0.55), ['#8a6e52', '#957858', '#7e6449'], 0.06), cx, fy + 5.6, cz));
    // windows of the upper floor (glow at dusk) and the door on the west wall
    for (const wx of [cx - 3.2, cx + 3.2]) add(gm, put(paint(box(1.0, 0.8, 0.1), PAL.window, 0.02), wx, fy + 4.4, z1 + 0.04));
    add(om, put(paint(box(0.12, 2.1, 1.3), '#4a3a2a', 0.04), x0 - 0.05, fy + 1.05, z0 + 4.6));
    // the lean-to (Lotho's men's new store: angular, dark)
    add(om, put(paint(box(3.6, 2.6, 5.5), ['#6e6258', '#64584e'], 0.05), x0 - 1.9, fy + 1.3, z0 + 2.2));
    add(om, put(paint(box(4.2, 0.18, 6.1), '#5a524a', 0.04), x0 - 1.9, fy + 2.72, z0 + 2.2, 0, 1, 1, 1, 0, -0.12));
    colBox(cx, fy + 2, cz, L / 2, 3, W / 2);
    colBox(x0 - 1.9, fy + 1.3, z0 + 2.2, 1.8, 1.3, 2.75);
    // the axle housing on the south wall
    add(wm, put(paint(box(1.0, 1.0, 0.6), PAL.beam, 0.05), MILL.wheel.x, MILL.wheel.y, z1 + 0.2));
  }
  // the water wheel (its own mesh: it turns)
  const wheel = new THREE.Group();
  {
    const parts = [];
    const R = MILL.wheel.r;
    const seg = 12;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const a2 = ((i + 0.5) / seg) * Math.PI * 2;
      // rim pieces (two rims), spokes, paddles
      for (const z of [-0.42, 0.42]) parts.push(put(paint(box(2 * R * Math.sin(Math.PI / seg) + 0.05, 0.18, 0.12), '#6b553c', 0.06), Math.cos(a2) * R * 0.97, Math.sin(a2) * R * 0.97, z, 0, 1, 1, 1, 0, a2 + Math.PI / 2));
      for (const z of [-0.42, 0.42]) parts.push(put(paint(box(0.1, R, 0.1), PAL.beam, 0.06), Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, z, 0, 1, 1, 1, 0, a - Math.PI / 2));
      parts.push(put(paint(box(0.08, 0.75, 0.96), '#7a6246', 0.07), Math.cos(a) * (R + 0.05), Math.sin(a) * (R + 0.05), 0, 0, 1, 1, 1, 0, a - Math.PI / 2));
    }
    parts.push(put(paint(cyl(0.32, 0.32, 1.3, 8), '#4a3a2a', 0.05), 0, 0, 0, 0, 1, 1, 1, Math.PI / 2));
    const g = mergeGeometries(parts);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, worldMaterial({ name: 'wp-wheel' }));
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'wp-wheel';
    wheel.add(m);
    wheel.position.set(MILL.wheel.x, MILL.wheel.y, MILL.wheel.z);
    scene.add(wheel);
  }

  // --- the loading yard: crates, sacks, a dark cart, barrels
  {
    const crate = (x, z, s = 0.9, yaw = 0, stack = 1) => {
      for (let k = 0; k < stack; k++) {
        const y = groundH(x, z) + s / 2 + k * s;
        add(wm, put(paint(box(s, s, s), [PAL.crate, '#7a5c3a', '#937250'], 0.07), x, y, z, yaw + k * 0.3));
        add(wm, put(paint(box(s + 0.04, 0.1, s + 0.04), '#5a4430', 0.05), x, y + s * 0.3, z, yaw + k * 0.3));
      }
      colBox(x, groundH(x, z) + (s * stack) / 2, z, s / 2, (s * stack) / 2, s / 2, yaw);
    };
    crate(-51, -13, 1.0, 0.2, 2);
    crate(-50, -11.8, 0.85, 0.5);
    crate(-46.5, -14, 0.9, -0.3, 1);
    crate(-41, -2, 1.0, 0.1, 2);
    crate(-39.8, -1.5, 0.8, 0.6);
    crate(-52.5, -3, 0.9, 0.4, 1);
    crate(-53, -1.8, 0.9, -0.2, 2);
    for (let i = 0; i < 9; i++) {
      const x = -48 + (rnd() - 0.5) * 9;
      const z = -1 + (rnd() - 0.5) * 3;
      add(wm, put(paint(blob(0.42, 1, 0.12), [PAL.sack, '#a8926a'], 0.05), x, groundH(x, z) + 0.28, z, rnd() * 3, 1, 0.62, 0.8));
    }
    // Lotho's cart: angular, dark, with two wheels; pipe-weed bales on it
    const kx = -43;
    const kz = -11;
    const ky = groundH(kx, kz);
    add(wm, put(paint(box(3.4, 0.35, 1.7), [PAL.dark, '#2e2a26'], 0.05), kx, ky + 0.95, kz, 0.25));
    for (const s of [-1, 1]) add(wm, put(paint(box(3.4, 0.5, 0.1), '#3a332e', 0.05), kx + s * 0.2, ky + 1.35, kz + s * 0.8, 0.25));
    for (const s of [-1, 1]) add(wm, put(paint(cyl(0.62, 0.62, 0.14, 8), '#2a2420', 0.05), kx - 0.3 + s * 0.2, ky + 0.62, kz + s * 0.95, 0.25, 1, 1, 1, Math.PI / 2));
    add(wm, put(paint(box(1.6, 0.12, 0.12), '#3a332e', 0.05), kx + 2.4, ky + 0.75, kz + 0.6, 0.25));
    for (let i = 0; i < 3; i++) add(wm, put(paint(box(0.9, 0.55, 0.7), ['#7c8a52', '#6d7a46'], 0.06), kx - 0.9 + i * 0.95, ky + 1.4, kz, 0.25 + (rnd() - 0.5) * 0.2));
    colBox(kx, ky + 0.9, kz, 1.8, 0.9, 1.0, 0.25);
    // barrels
    for (const [x, z] of [[-37.5, -9], [-37, -10.2], [-54, -8]]) {
      add(wm, put(paint(cyl(0.38, 0.42, 0.95, 8), ['#7a5a3a', '#6a4c30'], 0.05), x, groundH(x, z) + 0.48, z));
      colBox(x, groundH(x, z) + 0.48, z, 0.4, 0.48, 0.4);
    }
  }

  // --- lantern posts (the glass glows at dusk; scene.js adds the lights)
  const lanternMeshes = [];
  for (const L of LANTERNS) {
    const gy = groundH(L.x, L.z);
    const top = L.y;
    add(wm, put(paint(box(0.16, top + 0.1, 0.16), PAL.beam, 0.05), L.x - 0.32, gy + (top + 0.1) / 2, L.z));
    add(wm, put(paint(box(0.55, 0.08, 0.08), PAL.beam, 0.05), L.x - 0.12, gy + top + 0.1, L.z));
    add(wm, put(paint(box(0.3, 0.06, 0.3), '#2e2a26', 0.05), L.x, gy + top + 0.02, L.z));
    add(gm, put(paint(box(0.24, 0.32, 0.24), PAL.window, 0.02), L.x, gy + top - 0.18, L.z));
    add(wm, put(paint(box(0.3, 0.05, 0.3), '#2e2a26', 0.05), L.x, gy + top - 0.36, L.z));
    colBox(L.x - 0.32, gy + top / 2, L.z, 0.12, top / 2, 0.12);
    lanternMeshes.push({ ...L, y: gy + top - 0.18 });
  }
  // the rest place: a stone bench by the lantern
  {
    const x = REST.x + 1.2;
    const z = REST.z - 0.5;
    const y = groundH(x, z);
    add(wm, put(paint(box(1.8, 0.16, 0.55), '#8c8678', 0.05), x, y + 0.48, z));
    for (const s of [-1, 1]) add(wm, put(paint(box(0.3, 0.42, 0.45), '#7e786c', 0.05), x + s * 0.7, y + 0.2, z));
    colBox(x, y + 0.3, z, 0.9, 0.3, 0.3);
  }

  // --- the bridge: deck (arched), parapets, the two arches on both side faces
  {
    const { x, half, z0, z1, rise } = BRIDGE;
    const y0 = groundH(x, z0);
    const y1 = groundH(x, z1);
    const deckY = (z) => {
      const t = Math.max(0, Math.min(1, (z - z0) / (z1 - z0)));
      return y0 + (y1 - y0) * t + rise * Math.pow(Math.sin(Math.PI * t), 0.65);
    };
    const N = 16;
    const deck = [];
    const sides = [];
    const zs = [];
    for (let i = 0; i <= N; i++) zs.push(z0 + ((z1 - z0) * i) / N);
    const rz = riverZ(x);
    const archs = [{ c: rz - RIVER_W * 0.48, s: RIVER_W * 0.42 }, { c: rz + RIVER_W * 0.48, s: RIVER_W * 0.42 }];
    const under = (z) => {
      for (const a of archs) {
        const u = (z - a.c) / a.s;
        if (Math.abs(u) < 1) return -0.35 + 1.0 * Math.sqrt(1 - u * u) * 0.9 + 0.1;
      }
      return Math.min(deckY(z) - 0.3, groundH(x, z) - 0.3);
    };
    for (let i = 0; i < N; i++) {
      const za = zs[i];
      const zb = zs[i + 1];
      const ya = deckY(za);
      const yb = deckY(zb);
      deck.push(x - half, ya, za, x - half, yb, zb, x + half, yb, zb, x - half, ya, za, x + half, yb, zb, x + half, ya, za);
      for (const s of [-1, 1]) {
        const xs = x + s * half;
        const ua = Math.min(under(za), ya - 0.25);
        const ub = Math.min(under(zb), yb - 0.25);
        if (s < 0) sides.push(xs, ya, za, xs, ua, za, xs, ub, zb, xs, ya, za, xs, ub, zb, xs, yb, zb);
        else sides.push(xs, ya, za, xs, yb, zb, xs, ub, zb, xs, ya, za, xs, ub, zb, xs, ua, za);
        // parapet (render + collision)
        const zc = (za + zb) / 2;
        const yc = (ya + yb) / 2;
        const pitch = -Math.atan2(yb - ya, zb - za);
        add(wm, put(paint(box(0.32, 0.62, zb - za + 0.04), ['#8f897c', '#a39d90'], 0.06), xs + s * 0.05, yc + 0.3, zc, 0, 1, 1, 1, pitch));
        colBox(xs + s * 0.05, yc + 0.4, zc, 0.18, 0.75, (zb - za) / 2 + 0.02, 0);
        // the side walls go down into the river: close the gap below the deck for actors
        colBox(xs + s * 0.2, -0.6, zc, 0.2, 1.2, (zb - za) / 2 + 0.02, 0, blockers);
      }
      // soffit under the deck
      const ua = Math.min(under(za), ya - 0.25);
      const ub = Math.min(under(zb), yb - 0.25);
      sides.push(x - half, ua, za, x + half, ua, za, x + half, ub, zb, x - half, ua, za, x + half, ub, zb, x - half, ub, zb);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
    add(wm, paint(dg, ['#a29c8f', '#958f82', '#aaa497'], 0.05));
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sides, 3));
    add(wm, paint(sg, ['#8a8477', '#7f796c'], 0.06));
    // deck collision: the deck surface as a thin slab per segment
    for (let i = 0; i < N; i++) {
      const za = zs[i];
      const zb = zs[i + 1];
      const ya = deckY(za);
      const yb = deckY(zb);
      solid.push(x - half, ya, za, x - half, yb, zb, x + half, yb, zb, x - half, ya, za, x + half, yb, zb, x + half, ya, za);
      solid.push(x - half, ya - 0.3, za, x + half, yb - 0.3, zb, x - half, yb - 0.3, zb, x - half, ya - 0.3, za, x + half, ya - 0.3, za, x + half, yb - 0.3, zb);
    }
    // piers in the water
    add(wm, put(paint(box(half * 2 + 0.3, 1.6, 0.9), '#7f796c', 0.06), x, -0.9, rz));
  }

  // --- trees (trunk + 2–3 lumpy crowns; the crowns are occluders) and bushes; the edge of the map is a tree line
  const tree = (x, z, s = 1, kind = 'oak') => {
    const y = groundH(x, z);
    const h = 2.6 * s;
    add(wm, put(paint(cyl(0.22 * s, 0.34 * s, h, 6), [PAL.bark, '#4c3b2a'], 0.06), x, y + h / 2, z));
    const col = kind === 'beech' ? [PAL.beech, '#a8793a', '#c49548'] : [PAL.oak, '#53763a', '#668a42'];
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const r = (1.7 + rnd() * 0.9) * s;
      add(om, put(paint(blob(r, 0, 0.22), col, 0.07), x + (rnd() - 0.5) * 1.6 * s, y + h + r * 0.55 + i * 0.5 * s, z + (rnd() - 0.5) * 1.4 * s, rnd() * 3, 1, 0.82, 1));
    }
    colBox(x, y + 1.5, z, 0.35 * s, 1.5, 0.35 * s);
  };
  const bush = (x, z, s = 1) => add(wm, put(paint(blob(0.8 * s, 0, 0.25), [PAL.hedge, '#4b7a44', '#3a6236'], 0.08), x, groundH(x, z) + 0.45 * s, z, rnd() * 3, 1.2, 0.75, 1));
  for (const [x, z, s, k] of [
    [-12, -55, 1.3, 'oak'], [14, -58, 1.2, 'beech'], [-40, -50, 1.4, 'oak'], [38, -48, 1.3, 'oak'], [-60, -32, 1.4, 'oak'],
    [56, -30, 1.2, 'beech'], [-62, 2, 1.3, 'oak'], [-58, 22, 1.1, 'beech'], [6, 36, 1.2, 'oak'], [64, 22, 1.3, 'oak'],
    [62, 52, 1.2, 'beech'], [24, -20, 1.0, 'oak'], [-22, 30, 1.2, 'oak'], [30, 44, 1.0, 'beech'], [-8, 18, 1.1, 'beech'],
  ]) tree(x, z, s, k);
  // the tree line at the map edge (blocks the view out and the walk)
  for (let x = -84; x <= 84; x += 9) {
    tree(x + (rnd() - 0.5) * 3, 60 + rnd() * 6, 1.1 + rnd() * 0.4, rnd() > 0.7 ? 'beech' : 'oak');
  }
  for (let z = -60; z <= 56; z += 9) {
    tree(-80 + (rnd() - 0.5) * 3, z, 1.1 + rnd() * 0.4, rnd() > 0.7 ? 'beech' : 'oak');
    tree(80 + (rnd() - 0.5) * 3, z, 1.1 + rnd() * 0.4, rnd() > 0.7 ? 'beech' : 'oak');
  }
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 140;
    const z = (rnd() - 0.5) * 110;
    if (pathDist(x, z) < 2.5 || Math.abs(z - riverZ(x)) < RIVER_W + 2 || (x > YARD.x0 - 2 && x < MILL.x1 + 2 && z > YARD.z0 - 2 && z < 3)) continue;
    if (z < -30 && z > -44 && Math.abs(x) < 26) continue;
    bush(x, z, 0.8 + rnd() * 0.6);
  }
  // flower clumps (gardens, path sides, the meadow), small field stones, post-and-rail fences
  const FLOWERS = ['#c9a227', '#c45a4a', '#e8e0d0', '#8e6aa8', '#d88a3a'];
  for (let i = 0; i < 90; i++) {
    const garden = i < 40;
    const x = garden ? (rnd() - 0.5) * 66 : (rnd() - 0.5) * 140;
    const z = garden ? -30.8 - rnd() * 4.5 : (rnd() - 0.5) * 100;
    if (pathDist(x, z) < 1.6 || Math.abs(z - riverZ(x)) < RIVER_W + 1.2) continue;
    if (x > YARD.x0 - 2 && x < MILL.x1 + 2 && z > YARD.z0 - 2 && z < 3) continue;
    if (DOORS.some((D) => Math.abs(x - D.x) < 1.8 && z > D.z)) continue;
    const y = groundH(x, z);
    add(wm, put(paint(blob(0.26, 0, 0.3), ['#5c7f3a', '#4d7a3e'], 0.08), x, y + 0.14, z, rnd() * 3, 1.3, 0.6, 1.3));
    const fc = FLOWERS[Math.floor(rnd() * FLOWERS.length)];
    for (let k = 0; k < 3; k++) add(wm, put(paint(blob(0.07, 0, 0.1), fc, 0.08), x + (rnd() - 0.5) * 0.5, y + 0.3, z + (rnd() - 0.5) * 0.5));
  }
  for (let i = 0; i < 34; i++) {
    const x = (rnd() - 0.5) * 150;
    const z = (rnd() - 0.5) * 115;
    if (pathDist(x, z) < 1.5 || Math.abs(z - riverZ(x)) < RIVER_W) continue;
    add(wm, put(paint(blob(0.25 + rnd() * 0.3, 0, 0.3), ['#9a958a', '#8b867a', '#a6a094'], 0.06), x, groundH(x, z) + 0.05, z, rnd() * 3, 1, 0.55, 1));
  }
  const fence = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 2.2));
    const yaw = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const z = az + ((bz - az) * i) / n;
      add(wm, put(paint(box(0.13, 1.05, 0.13), ['#6b553c', '#5e4a34'], 0.06), x, groundH(x, z) + 0.5, z, rnd() * 0.2));
      if (i < n) {
        const x2 = ax + ((bx - ax) * (i + 1)) / n;
        const z2 = az + ((bz - az) * (i + 1)) / n;
        const mx = (x + x2) / 2;
        const mz = (z + z2) / 2;
        const my = groundH(mx, mz);
        for (const h of [0.45, 0.85]) add(wm, put(paint(box(0.07, 0.09, len / n + 0.1), ['#7a6246', '#6b553c'], 0.05), mx, my + h, mz, yaw));
      }
    }
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    colBox(cx, groundH(cx, cz) + 0.55, cz, 0.12, 0.6, len / 2, yaw);
  };
  fence(-14, 30, 0, 30);
  fence(28, 52, 46, 52);
  fence(-56, -18, -40, -18);
  fence(-56, -18, -56, -4);
  // reeds along the banks (small dark green spikes)
  for (let i = 0; i < 60; i++) {
    const x = (rnd() - 0.5) * 170;
    if (Math.abs(x - BRIDGE.x) < 4 || (x > MILL.x0 - 2 && x < MILL.x1 + 2)) continue;
    const s = rnd() > 0.5 ? 1 : -1;
    const z = riverZ(x) + s * (RIVER_W - 0.2 + rnd() * 0.8);
    add(wm, put(paint(cyl(0.0, 0.12, 1.0 + rnd() * 0.5, 4), ['#4f6a3a', '#5d7a42'], 0.08), x, -0.1 + 0.5, z, rnd() * 3, 1, 1, 1, (rnd() - 0.5) * 0.3));
  }

  // --- the map edge (actor-only walls)
  {
    const { x0, x1, z0, z1 } = BOUNDS;
    colBox(x0 - 1, 2, (z0 + z1) / 2, 1, 6, (z1 - z0) / 2 + 2, 0, blockers);
    colBox(x1 + 1, 2, (z0 + z1) / 2, 1, 6, (z1 - z0) / 2 + 2, 0, blockers);
    colBox((x0 + x1) / 2, 2, z1 + 1, (x1 - x0) / 2 + 2, 6, 1, 0, blockers);
    colBox((x0 + x1) / 2, 8, z0 - 1, (x1 - x0) / 2 + 2, 14, 1, 0, blockers);
  }

  // --- merge the buckets into chunk meshes
  const mats = {
    world: worldMaterial({ name: 'wp-props' }),
    occ: worldMaterial({ cut: true, name: 'wp-occluders' }),
    glass: worldMaterial({ name: 'wp-glass', emissive: '#ffb35c' }),
  };
  let draws = 0;
  let tris = 0;
  for (const [k, list] of buckets) {
    const mat = k.split('|')[0];
    const g = mergeGeometries(list);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[mat]);
    m.name = `wp-${mat}-${k.split('|')[1]}`;
    m.castShadow = mat !== 'glass';
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    scene.add(m);
    draws++;
    tris += g.attributes.position.count / 3;
    for (const geo of list) geo.dispose();
  }
  phys.statics.addTriangles(solid, { cat: CAT.SOLID, name: 'wproto-solid' });
  phys.statics.addTriangles(blockers, { cat: CAT.ACTOR_ONLY, name: 'wproto-blockers' });

  // --- tall grass (instanced, wind-swayed) in the two hiding patches + short tufts scattered over the fields
  const grass = buildGrass(scene);

  return {
    groundY: groundH,
    wheel,
    windows: mats.glass,
    occluders: mats.occ,
    lanternMeshes,
    grass,
    stats: { draws, tris: Math.round(tris), solidTris: solid.length / 9 },
    update(dt) {
      wheel.rotation.z -= dt * 0.55; // the Water flows east: the wheel's bottom moves east
    },
  };
}

/** The tall grass: one instanced draw (blade clumps: a 3-sided open cone), patches dense and tall, tufts elsewhere. */
function buildGrass(scene) {
  // a tuft: 5 flat leaf blades (triangles) leaning out from the centre; normals point up (soft, even light)
  const pos = [];
  const nb = 5;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + (i % 2) * 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const lean = 0.18 + (i % 3) * 0.08;
    const w = 0.07;
    const h = 0.8 + (i % 3) * 0.12;
    pos.push(-sa * w, 0, ca * w, sa * w, 0, -ca * w, ca * lean, h, sa * lean);
    pos.push(sa * w, 0, -ca * w, -sa * w, 0, ca * w, ca * lean, h, sa * lean); // the back face, wound the other way
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nrm = new Float32Array(pos.length);
  const colA = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) {
    nrm.set([0, 1, 0], i * 3);
    const t = Math.max(0, Math.min(1, pos[i * 3 + 1]));
    colA.set([0.62 + 0.45 * t, 0.66 + 0.42 * t, 0.6 + 0.4 * t], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  const list = [];
  for (const P of PATCHES) {
    const n = Math.round(Math.PI * P.r * P.r * 5);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * P.r;
      const x = P.x + Math.cos(a) * r;
      const z = P.z + Math.sin(a) * r;
      const edge = 1 - Math.pow(r / P.r, 3);
      list.push({ x, z, h: (0.75 + rnd() * 0.5) * (0.55 + 0.45 * edge) * 1.25, lean: (rnd() - 0.5) * 0.5, c: rnd() });
    }
  }
  for (let i = 0; i < 1400; i++) {
    const x = (rnd() - 0.5) * 156;
    const z = (rnd() - 0.5) * 128;
    if (pathDist(x, z) < 1.8 || Math.abs(z - riverZ(x)) < RIVER_W + 0.6) continue;
    if (x > YARD.x0 - 1 && x < MILL.x1 + 1 && z > YARD.z0 - 1 && z < 2) continue;
    list.push({ x, z, h: 0.22 + rnd() * 0.25, lean: (rnd() - 0.5) * 0.6, c: rnd() });
  }
  const mesh = new THREE.InstancedMesh(g, grassMaterial(), list.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const c = new THREE.Color();
  list.forEach((b, i) => {
    e.set(b.lean * 0.4, rnd() * Math.PI * 2, b.lean * 0.3);
    q.setFromEuler(e);
    m.compose(pv.set(b.x, groundH(b.x, b.z) - 0.05, b.z), q, sv.set(1.1 + b.h * 0.5, b.h, 1.1 + b.h * 0.5));
    mesh.setMatrixAt(i, m);
    c.set(b.c > 0.66 ? '#7ea455' : b.c > 0.33 ? '#6b9348' : '#8aa860');
    if (b.h > 0.6) c.lerp(new THREE.Color('#a9b866'), 0.25 * b.c);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'wp-grass';
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return { mesh, count: list.length };
}

/** Is (x, z) inside a hiding place? 'grass' (a tall-grass patch) / 'hedge' (within 1 m of a hedge's foot) / null. */
export function coverAt(x, z) {
  for (const P of PATCHES) if (Math.hypot(x - P.x, z - P.z) < P.r - 0.4) return 'grass';
  for (const H of HEDGES) {
    const [ax, az] = H.a;
    const [bx, bz] = H.b;
    const vx = bx - ax;
    const vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    if (Math.hypot(x - ax - vx * t, z - az - vz * t) < 1.15) return 'hedge';
  }
  return null;
}
