// The decal pool (TERV 4.9 "vér (csak élő ember) … + decal", 7.1 "decal-pool 24"; W-10): marks a hit leaves on the
// world — a blood splash under a wounded living man (never under the undead), the scratch of a blade caught on a
// stone wall, pale dust settled where an undead was struck hard, a scorch from the torch. 24 instanced quads, ONE draw
// call, procedural shapes (src/render/shaders/fx.glsl.js); a ring: the oldest mark is replaced. A mark lives LIFE
// frames and fades over its last fifth.
//
//   const D = createDecals(THREE);  scene.add(D.mesh);
//   D.now = frame + 1;
//   D.add(DECAL.blood, x, y, z, nx, ny, nz, size, rotation)     // on a surface point with its normal
//   D.update(timeFrames)                                         // every render frame
import { DECAL_FRAG, DECAL_VERT } from '../render/shaders/fx.glsl.js';

export const DECAL = Object.freeze({ blood: 0, scratch: 1, dust: 2, scorch: 3 });

/** Pool size (TERV 7.1) and the life of each kind in frames. */
export const DECALS = Object.freeze({ capacity: 24, life: Object.freeze([1500, 1800, 600, 900]) });

export function createDecals(THREE, { capacity = DECALS.capacity, seed = 0x2f6e2b1 } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setIndex(quad.getIndex());
  const mk = () => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const aDP = mk();
  const aDN = mk();
  const aDK = mk();
  geo.setAttribute('aDP', aDP);
  geo.setAttribute('aDN', aDN);
  geo.setAttribute('aDK', aDK);
  geo.instanceCount = capacity; // constant (dead marks collapse in the vertex shader): see particles.js
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = { uFxTime: { value: 0 }, uFxAmbient: { value: new THREE.Vector3(1, 1, 1) } };
  const material = new THREE.ShaderMaterial({
    name: 'souls-fx-decals', vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, uniforms,
    transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'fx-decals';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5; // under the particles and the trail
  mesh.visible = false;

  let head = 0;
  let dirty = false;
  let aliveUntil = -1;
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const stats = { added: 0, lastKind: -1, lastFrame: -1, uploads: 0 };

  const api = {
    mesh,
    material,
    uniforms,
    capacity,
    stats,
    now: 0,
    /** Adds a mark on the surface point (x, y, z) with normal n; rotation about the normal (default: random). */
    add(kind, x, y, z, nx = 0, ny = 1, nz = 0, size = 0.3, rotation = NaN, life = DECALS.life[kind] ?? 900) {
      const i = head * 4;
      head = (head + 1) % capacity;
      aDP.array[i] = x;
      aDP.array[i + 1] = y;
      aDP.array[i + 2] = z;
      aDP.array[i + 3] = size;
      aDN.array[i] = nx;
      aDN.array[i + 1] = ny;
      aDN.array[i + 2] = nz;
      aDN.array[i + 3] = rotation === rotation ? rotation : rnd() * Math.PI * 2;
      aDK.array[i] = kind;
      aDK.array[i + 1] = rnd();
      aDK.array[i + 2] = api.now;
      aDK.array[i + 3] = life;
      dirty = true;
      if (api.now + life > aliveUntil) aliveUntil = api.now + life;
      stats.added++;
      stats.lastKind = kind;
      stats.lastFrame = api.now - 1;
    },
    /** Live marks now (QA). */
    count(timeFrames = uniforms.uFxTime.value) {
      let n = 0;
      for (let i = 0; i < capacity; i++) {
        const born = timeFrames - aDK.array[i * 4 + 2];
        if (aDK.array[i * 4 + 3] > 0 && born >= -1 && born < aDK.array[i * 4 + 3]) n++;
      }
      return n;
    },
    setAmbient(r, g, b) {
      uniforms.uFxAmbient.value.set(r, g, b);
    },
    update(timeFrames) {
      uniforms.uFxTime.value = timeFrames;
      if (dirty) {
        dirty = false;
        aDP.needsUpdate = true;
        aDN.needsUpdate = true;
        aDK.needsUpdate = true;
        stats.uploads++;
      }
      mesh.visible = timeFrames < aliveUntil;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      quad.dispose();
      material.dispose();
    },
  };
  return api;
}
