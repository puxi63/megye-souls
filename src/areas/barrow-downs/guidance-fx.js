// W-21f — the particle pool of the guidance layer (guidance.js): the waymark flames, the fire rays, the T-3 draught,
// the T-1 dust. The same particle program as src/fx/particles.js (the same shader source and material state → the
// same cached program: 0 new programs), with two differences that matter for a pool which is never idle (the waymark
// flames keep it alive in the whole valley):
//   - only the slots written since the last upload go to the GPU (bufferSubData of the dirty ring range, one or two
//     ranges when the ring wraps), not the whole pool on every frame with a new particle;
//   - the instance count is the live part of the pool only (the slots up to the furthest one ever written while the
//     pool was busy), so a quiet pool does not run its full capacity through the vertex shader.
// Nothing allocates after creation (the update range objects are reused).
//
//   const P = createGuideParticles(THREE, { capacity: 384, seed });   scene.add(P.mesh);
//   P.now = frame + 1;  P.spawn(shape, x, y, z, vx, vy, vz, life, size, grow, r, g, b, opacity, drag, grav, stretch, w);
//   P.update(timeFrames);   // every render frame
import { PARTICLE_FRAG, PARTICLE_VERT } from '../../render/shaders/fx.glsl.js';

export function createGuideParticles(THREE, { capacity = 384, seed = 0x21f0c0de } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setIndex(quad.getIndex());
  const mk = () => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const aP0 = mk();
  const aV0 = mk();
  const aK = mk();
  const aC = mk();
  const aD = mk();
  geo.setAttribute('aP0', aP0);
  geo.setAttribute('aV0', aV0);
  geo.setAttribute('aK', aK);
  geo.setAttribute('aC', aC);
  geo.setAttribute('aD', aD);
  const ATTRS = [aP0, aV0, aK, aC, aD];
  // two reusable range objects per attribute (a wrapped ring is two ranges)
  const RANGES = ATTRS.map(() => [{ start: 0, count: 0 }, { start: 0, count: 0 }]);
  geo.instanceCount = capacity;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = { uFxTime: { value: 0 }, uFxAmbient: { value: new THREE.Vector3(1, 1, 1) } };
  // exactly the material state of particles.js (depthTest on): the program cache gives back the same program
  const material = new THREE.ShaderMaterial({
    name: 'souls-fx-particles', vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, uniforms,
    transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false, depthTest: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'fx-particles-guide';
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  mesh.visible = false;

  let head = 0;
  // the dirty ring range since the last upload: from `d0`, `dn` slots (≤ capacity)
  let d0 = 0;
  let dn = 0;
  // the highest slot index + 1 written while the pool was alive (the drawn instance count)
  let used = 0;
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
  const stats = { spawned: 0, uploads: 0, uploadedSlots: 0 };

  function spawn(shape, x, y, z, vx, vy, vz, life, size, grow, r, g, b, opacity, drag, grav, stretch, w) {
    const slot = head;
    const i = slot * 4;
    head = (head + 1) % capacity;
    if (dn === 0) d0 = slot;
    if (dn < capacity) dn++;
    if (slot + 1 > used) used = slot + 1;
    aP0.array[i] = x;
    aP0.array[i + 1] = y;
    aP0.array[i + 2] = z;
    aP0.array[i + 3] = api.now;
    aV0.array[i] = vx;
    aV0.array[i + 1] = vy;
    aV0.array[i + 2] = vz;
    aV0.array[i + 3] = life;
    aK.array[i] = shape;
    aK.array[i + 1] = size;
    aK.array[i + 2] = rnd();
    aK.array[i + 3] = grow;
    aC.array[i] = r;
    aC.array[i + 1] = g;
    aC.array[i + 2] = b;
    aC.array[i + 3] = opacity;
    aD.array[i] = drag;
    aD.array[i + 1] = grav;
    aD.array[i + 2] = stretch;
    aD.array[i + 3] = w;
    if (api.now + life > aliveUntil) aliveUntil = api.now + life;
    stats.spawned++;
  }

  function upload() {
    if (dn === 0) return;
    const end = d0 + dn;
    for (let k = 0; k < ATTRS.length; k++) {
      const a = ATTRS[k];
      const R = RANGES[k];
      if (dn >= capacity) {
        a.clearUpdateRanges(); // the whole buffer
      } else if (end <= capacity) {
        R[0].start = d0 * 4;
        R[0].count = dn * 4;
        a.updateRanges.push(R[0]);
      } else {
        R[0].start = d0 * 4;
        R[0].count = (capacity - d0) * 4;
        R[1].start = 0;
        R[1].count = (end - capacity) * 4;
        a.updateRanges.push(R[0], R[1]);
      }
      a.needsUpdate = true;
    }
    stats.uploads++;
    stats.uploadedSlots += dn;
    dn = 0;
  }

  const api = {
    mesh,
    material,
    uniforms,
    capacity,
    stats,
    /** Sim time (frames) stamped on new particles: `frame + 1` in the step. */
    now: 0,
    spawn,
    /** Live now? */
    get alive() {
      return uniforms.uFxTime.value < aliveUntil;
    },
    /** The number of slots drawn (QA). */
    get drawn() {
      return geo.instanceCount;
    },
    /** Every render frame: the shader time (frames, fractional) and the upload of the slots written since the last. */
    update(timeFrames) {
      uniforms.uFxTime.value = timeFrames;
      upload();
      const alive = timeFrames < aliveUntil;
      if (!alive && mesh.visible) {
        // a quiet pool starts again from slot 0: the next busy spell draws only what it writes
        used = 0;
        head = 0;
      }
      geo.instanceCount = Math.max(1, used);
      mesh.visible = alive;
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
