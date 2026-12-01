// Static (and door-like movable) colliders on three-mesh-bvh 0.9.18 (D-02, D-28; GM 4.1): the stones, the barrow-kit
// walls, the mound facades — one BVH per collider, ideally ONE collider per tile and category (merge at load:
// addMeshes(meshes, { merge: true })), so a body query is one shapecast per nearby tile.
//
// Implements the provider interface of soup.js (gather / raycast / version / stats), which world.js uses.
//
//   const statics = createBvhStatics();
//   const c = statics.addMeshes([mesh1, mesh2], { cat: CAT.SOLID, name: 'tile 3,4' });   // world matrices baked in
//   const door = statics.addGeometry(doorGeo, { cat: CAT.SOLID, dynamic: true });        // local-space geometry
//   door.setMatrix(doorMesh.matrixWorld);   // moving it bumps `version` (body caches re-gather once)
//   c.enabled = false; statics.touch();     // toggling: touch() so caches drop
//   statics.remove(c);
//
// Collision geometry should be a simplified proxy of the render mesh (walls as slabs, stones as 50–300 triangle hulls):
// the gather cost grows with the triangles inside a body's ~2 m query box.
import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Matrix3, Matrix4, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { CAT } from './math.js';

const _lbox = new Box3();
const _v = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _ray = new Ray();
const _nm = new Matrix3();
// the running ray query (raycast → rayTest; no closure per ray)
const _rq = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, far: 0, mask: 0, out: null, best: -1, seg: false, x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 };

// Shapecast state (module level, so the callback object is built once).
let _cache = null;
let _mat = null;
const _cb = {
  intersectsBounds: (box) => box.intersectsBox(_lbox),
  intersectsTriangle: (tri) => {
    const a = tri.a, b = tri.b, c = tri.c;
    // Leaf boxes are loose: drop triangles whose own AABB misses the query box.
    if (Math.min(a.x, b.x, c.x) > _lbox.max.x || Math.max(a.x, b.x, c.x) < _lbox.min.x) return false;
    if (Math.min(a.y, b.y, c.y) > _lbox.max.y || Math.max(a.y, b.y, c.y) < _lbox.min.y) return false;
    if (Math.min(a.z, b.z, c.z) > _lbox.max.z || Math.max(a.z, b.z, c.z) < _lbox.min.z) return false;
    if (_mat) {
      _a.copy(a).applyMatrix4(_mat);
      _b.copy(b).applyMatrix4(_mat);
      _c.copy(c).applyMatrix4(_mat);
      _cache.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z);
    } else {
      _cache.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    return false;
  },
};

/** Merges the position (+ index) data of meshes into one world-space BufferGeometry (positions only). */
export function mergeWorldGeometry(meshes) {
  let nv = 0;
  let ni = 0;
  for (const m of meshes) {
    const g = m.geometry;
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0;
  let io = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const g = m.geometry;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      pos[(vo + i) * 3] = _v.x;
      pos[(vo + i) * 3 + 1] = _v.y;
      pos[(vo + i) * 3 + 2] = _v.z;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
    else for (let i = 0; i < p.count; i++) idx[io++] = i + vo;
    vo += p.count;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setIndex(new BufferAttribute(idx, 1));
  return geo;
}

// W-27: the rays look their candidates up in a 2D grid (x / z) of the colliders' world boxes instead of testing every
// collider (the Shire: ~730 colliders × ~60 rays a frame). Colliders that move (setMatrix) or span many cells stay in a
// `loose` list that every ray tests; the grid is rebuilt lazily after an add / remove / a first move.
const GRID_CELL = 16;
const GRID_MAX_SPAN = 8; // cells per axis; a larger collider goes to the loose list
const GRID_MAX_QUERY = 36; // cells a ray may touch; a longer ray scans every collider
const gkey = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

export function createBvhStatics() {
  const colliders = [];
  let version = 0;
  const grid = new Map();
  const loose = [];
  let gridDirty = true;
  let stamp = 0;

  function rebuildGrid() {
    grid.clear();
    loose.length = 0;
    for (const col of colliders) {
      const b = col.box;
      const ix0 = Math.floor(b.min.x / GRID_CELL);
      const ix1 = Math.floor(b.max.x / GRID_CELL);
      const iz0 = Math.floor(b.min.z / GRID_CELL);
      const iz1 = Math.floor(b.max.z / GRID_CELL);
      if (col.moved || !(ix1 - ix0 < GRID_MAX_SPAN && iz1 - iz0 < GRID_MAX_SPAN)) {
        loose.push(col);
        continue;
      }
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const k = gkey(ix, iz);
          let cell = grid.get(k);
          if (!cell) grid.set(k, (cell = []));
          cell.push(col);
        }
      }
    }
    gridDirty = false;
  }

  /** One collider against the ray in _rq (the nearest hit so far in _rq.best, its normal in _rq.out). */
  function rayTest(col) {
    const R = _rq;
    if (!col.enabled || !(col.cat & R.mask)) return;
    if (R.seg) {
      const b = col.box;
      if (b.min.x > R.x1 || b.max.x < R.x0 || b.min.y > R.y1 || b.max.y < R.y0 || b.min.z > R.z1 || b.max.z < R.z0) return;
    }
    _ray.origin.set(R.ox, R.oy, R.oz);
    _ray.direction.set(R.dx, R.dy, R.dz);
    if (col.matrix) _ray.applyMatrix4(col.inverse);
    if (!_ray.intersectsBox(col.localBox)) return;
    const hit = col.bvh.raycastFirst(_ray, DoubleSide, 0, R.best >= 0 ? R.best : R.far);
    if (hit && hit.distance <= R.far && (R.best < 0 || hit.distance < R.best)) {
      R.best = hit.distance;
      _v.copy(hit.face.normal);
      if (col.matrix) _v.applyMatrix3(_nm.getNormalMatrix(col.matrix)).normalize();
      if (_v.x * R.dx + _v.y * R.dy + _v.z * R.dz > 0) _v.negate();
      R.out[0] = _v.x;
      R.out[1] = _v.y;
      R.out[2] = _v.z;
    }
  }

  function makeCollider(geometry, { cat = CAT.SOLID, name = '', dynamic = false, matrix = null, bvhOptions = {} }) {
    const t0 = performance.now();
    const bvh = new MeshBVH(geometry, { maxLeafSize: 8, ...bvhOptions });
    const localBox = new Box3();
    bvh.getBoundingBox(localBox);
    const col = {
      name,
      cat,
      bvh,
      geometry,
      enabled: true,
      dynamic,
      matrix: matrix ? matrix.clone() : null,
      inverse: matrix ? matrix.clone().invert() : null,
      localBox,
      box: localBox.clone(),
      buildMs: performance.now() - t0,
      triangles: (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3,
      /** Moves a dynamic collider (rigid transform); body caches re-gather once. */
      setMatrix(m) {
        if (!col.matrix) {
          col.matrix = new Matrix4();
          col.inverse = new Matrix4();
        }
        col.matrix.copy(m);
        col.inverse.copy(m).invert();
        col.box.copy(col.localBox).applyMatrix4(col.matrix);
        if (!col.moved) {
          col.moved = true;
          gridDirty = true;
        }
        version++;
      },
    };
    if (col.matrix) col.box.applyMatrix4(col.matrix);
    col.moved = !!dynamic;
    col.stamp = 0;
    colliders.push(col);
    gridDirty = true;
    version++;
    return col;
  }

  const provider = {
    kind: 'bvh',
    stats: { shapecasts: 0, bvhCalls: 0, rays: 0 },
    /** QA (W-27): true = every ray scans every collider (the pre-grid path; the grid's equivalence check). */
    linear: false,
    colliders,
    get version() {
      return version;
    },
    /** Drops the body caches (after toggling `enabled` or editing geometry in place). */
    touch() {
      version++;
    },
    get triangleCount() {
      return colliders.reduce((s, c) => s + c.triangles, 0);
    },

    /** A collider from a geometry in its local space (world space when no matrix is given). */
    addGeometry(geometry, opts = {}) {
      return makeCollider(geometry, opts);
    },
    /** One collider from several meshes, their world matrices baked in (static tile content). */
    addMeshes(meshes, opts = {}) {
      return makeCollider(mergeWorldGeometry(meshes), opts);
    },
    /** One collider from a flat world-space triangle list (9 floats per triangle). */
    addTriangles(pos, opts = {}) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
      return makeCollider(geo, opts);
    },
    remove(col) {
      const i = colliders.indexOf(col);
      if (i >= 0) colliders.splice(i, 1);
      gridDirty = true;
      version++;
    },

    gather(q, mask, cache) {
      provider.stats.shapecasts++;
      let added = cache.count;
      for (let k = 0; k < colliders.length; k++) {
        const col = colliders[k];
        if (!col.enabled || !(col.cat & mask)) continue;
        const b = col.box;
        if (b.min.x > q[3] || b.max.x < q[0] || b.min.y > q[4] || b.max.y < q[1] || b.min.z > q[5] || b.max.z < q[2]) continue;
        _lbox.min.set(q[0], q[1], q[2]);
        _lbox.max.set(q[3], q[4], q[5]);
        if (col.matrix) {
          _lbox.applyMatrix4(col.inverse);
          _mat = col.matrix;
        } else {
          _mat = null;
        }
        _cache = cache;
        provider.stats.bvhCalls++;
        col.bvh.shapecast(_cb);
      }
      _cache = null;
      added = cache.count - added;
      return added;
    },

    raycast(ox, oy, oz, dx, dy, dz, far, mask, out) {
      provider.stats.rays++;
      const R = _rq;
      R.ox = ox;
      R.oy = oy;
      R.oz = oz;
      R.dx = dx;
      R.dy = dy;
      R.dz = dz;
      R.far = far;
      R.mask = mask;
      R.out = out;
      R.best = -1;
      // W-27: the segment's world AABB rejects the far colliders before the per-collider ray-box test (the Shire has
      // hundreds of colliders and the W-66 / W-70 dog / wolf ground filter casts several short rays each per frame)
      const len = Math.hypot(dx, dy, dz);
      R.seg = Number.isFinite(far) && len > 0;
      const s = R.seg ? far / len : 0;
      R.x0 = Math.min(ox, ox + dx * s) - 1e-3;
      R.x1 = Math.max(ox, ox + dx * s) + 1e-3;
      R.y0 = Math.min(oy, oy + dy * s) - 1e-3;
      R.y1 = Math.max(oy, oy + dy * s) + 1e-3;
      R.z0 = Math.min(oz, oz + dz * s) - 1e-3;
      R.z1 = Math.max(oz, oz + dz * s) + 1e-3;
      const ix0 = Math.floor(R.x0 / GRID_CELL);
      const ix1 = Math.floor(R.x1 / GRID_CELL);
      const iz0 = Math.floor(R.z0 / GRID_CELL);
      const iz1 = Math.floor(R.z1 / GRID_CELL);
      if (!R.seg || provider.linear || (ix1 - ix0 + 1) * (iz1 - iz0 + 1) > GRID_MAX_QUERY) {
        for (let k = 0; k < colliders.length; k++) rayTest(colliders[k]);
        return R.best;
      }
      if (gridDirty) rebuildGrid();
      const q = ++stamp;
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const cell = grid.get(gkey(ix, iz));
          if (!cell) continue;
          for (let k = 0; k < cell.length; k++) {
            const col = cell[k];
            if (col.stamp === q) continue;
            col.stamp = q;
            rayTest(col);
          }
        }
      }
      for (let k = 0; k < loose.length; k++) rayTest(loose[k]);
      return R.best;
    },
  };
  return provider;
}
