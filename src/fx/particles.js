// The particle pool of the hit feel (TERV 4.9 "Vizuális", 7.1; W-10): sparks, cold dust, straw, blood, embers, the
// dust ring, and the two contact marks (flare, slash line) — ONE instanced draw call for all of them
// (src/render/shaders/fx.glsl.js). A particle is written once, when it is born; it moves and fades in the vertex
// shader from the time uniform. The pool is a ring: the oldest slot is reused.
//
//   const P = createParticles(THREE, { capacity: 384 });   scene.add(P.mesh);
//   P.now = frame + 1;                              // the sim time new particles are stamped with (frames)
//   P.burst('coldDust', x, y, z, dx, dy, dz, k);    // a preset burst along a direction, k = 0 (light) … 1 (charged)
//   P.ring(x, y, z, k);                             // the dust ring on the ground (16 particles)
//   P.flare(x, y, z, size, r, g, b, frames);  P.slash(x, y, z, dx, dy, dz, length, width, r, g, b, frames);
//   P.update(timeFrames);                           // every render frame: the time uniform, the uploads
// Nothing allocates after creation; the random numbers come from a private generator (never Math.random: QA pages
// seed it, and the gameplay rng must not see FX).
import { PARTICLE_FRAG, PARTICLE_VERT } from '../render/shaders/fx.glsl.js';
import { fxStylized, stylizeParticleFrag } from './fxstyle.js';

export const SHAPE = Object.freeze({ puff: 0, streak: 1, flare: 2, slash: 3, chaff: 4 });

const D2R = Math.PI / 180;

/**
 * Burst presets. Each is a list of groups: { shape, n [light, charged], speed [min, max] m/s, spread (cone half
 * angle, degrees), life [min, max] frames, size [min, max] m, grow, color [r, g, b] linear HDR, opacity (0 additive
 * … 1 cover), drag 1/s, grav m/s² (+ down), stretch, w (streaks: cooling; others: density), lift (extra upward
 * speed m/s), jitter (start offset m) }. Counts follow TERV 4.9: sparks 6–12 for 120–200 ms, cold dust 10–16, blood
 * 8–14, dust ring 16.
 */
export const BURSTS = Object.freeze({
  // the undead: pale blue-grey cold dust, a few cold glints — never blood
  coldDust: [
    { shape: SHAPE.puff, n: [10, 16], speed: [0.5, 2.3], spread: 58, life: [18, 32], size: [0.09, 0.2], grow: 2.5, color: [0.6, 0.67, 0.78], opacity: 1, drag: 4.5, grav: -0.25, stretch: 0, w: 0.5, lift: 0.2, jitter: 0.05 },
    { shape: SHAPE.streak, n: [4, 7], speed: [2.2, 5.5], spread: 50, life: [8, 14], size: [0.011, 0.016], grow: 0.6, color: [1.7, 2.3, 3.2], opacity: 0, drag: 3, grav: 2.5, stretch: 0.028, w: 0, lift: 0.4, jitter: 0.02 },
  ],
  // the straw dummy: chaff and sackcloth dust
  straw: [
    { shape: SHAPE.chaff, n: [8, 14], speed: [1.4, 4.2], spread: 62, life: [22, 38], size: [0.03, 0.055], grow: 1, color: [0.6, 0.47, 0.24], opacity: 1, drag: 2.6, grav: 7.5, stretch: 0, w: 1, lift: 1.1, jitter: 0.04 },
    { shape: SHAPE.puff, n: [5, 8], speed: [0.4, 1.7], spread: 60, life: [16, 26], size: [0.1, 0.18], grow: 2.3, color: [0.66, 0.6, 0.5], opacity: 1, drag: 4.5, grav: -0.2, stretch: 0, w: 0.42, lift: 0.2, jitter: 0.05 },
  ],
  // metal, shield, stone: sparks (additive, HDR — they bloom), 120–200 ms
  spark: [
    { shape: SHAPE.streak, n: [6, 12], speed: [3.0, 8.5], spread: 48, life: [7, 12], size: [0.013, 0.02], grow: 0.5, color: [5.2, 3.3, 1.1], opacity: 0, drag: 2.2, grav: 9, stretch: 0.034, w: 1, lift: 0.8, jitter: 0.02 },
  ],
  // living men only: dark drops (a decal follows on the ground)
  blood: [
    { shape: SHAPE.streak, n: [8, 14], speed: [1.4, 4.6], spread: 42, life: [14, 24], size: [0.03, 0.045], grow: 0.8, color: [0.2, 0.012, 0.012], opacity: 1, drag: 1.6, grav: 9.8, stretch: 0.02, w: 0, lift: 0.9, jitter: 0.03 },
  ],
  // W-17c: the brittle sword's shards — dull grey-brown iron splinters, falling and tumbling
  shard: [
    { shape: SHAPE.streak, n: [10, 16], speed: [1.6, 4.5], spread: 70, life: [26, 42], size: [0.012, 0.02], grow: 0.9, color: [0.34, 0.3, 0.26], opacity: 1, drag: 1.2, grav: 9.8, stretch: 0.02, w: 0, lift: 1.4, jitter: 0.05 },
  ],
  // W-17c: the herbs' green glints (the flask, the athelas): soft additive motes rising from the chest
  herb: [
    { shape: SHAPE.puff, n: [6, 12], speed: [0.2, 0.7], spread: 80, life: [30, 50], size: [0.03, 0.06], grow: 1.6, color: [0.45, 1.1, 0.5], opacity: 0, drag: 2.0, grav: -0.8, stretch: 0, w: 0.6, lift: 0.3, jitter: 0.25 },
  ],
  // W-10b: bone chips off an undead struck hard — pale splinters thrown along the blade, tumbling down
  boneChip: [
    { shape: SHAPE.chaff, n: [5, 10], speed: [2.0, 5.0], spread: 34, life: [20, 34], size: [0.018, 0.034], grow: 1, color: [0.78, 0.74, 0.64], opacity: 1, drag: 1.4, grav: 9.8, stretch: 0, w: 1, lift: 0.9, jitter: 0.03 },
  ],
  // W-10b: a fallen undead crumbling — slow pale dust rising off the bones (the ER reference's white death cloud)
  crumble: [
    { shape: SHAPE.puff, n: [9, 14], speed: [0.15, 0.7], spread: 75, life: [44, 70], size: [0.18, 0.34], grow: 3.2, color: [0.66, 0.7, 0.78], opacity: 1, drag: 2.4, grav: -0.35, stretch: 0, w: 0.38, lift: 0.25, jitter: 0.22 },
    { shape: SHAPE.chaff, n: [4, 7], speed: [0.4, 1.2], spread: 70, life: [26, 40], size: [0.016, 0.03], grow: 1, color: [0.78, 0.74, 0.64], opacity: 1, drag: 1.8, grav: 6, stretch: 0, w: 1, lift: 0.8, jitter: 0.2 },
  ],
  // the torch: embers that rise, a little smoke
  ember: [
    { shape: SHAPE.streak, n: [8, 13], speed: [0.8, 2.8], spread: 65, life: [20, 40], size: [0.014, 0.02], grow: 0.5, color: [4.6, 1.6, 0.3], opacity: 0, drag: 2.6, grav: -1.6, stretch: 0.012, w: 0.8, lift: 0.7, jitter: 0.04 },
    { shape: SHAPE.puff, n: [3, 4], speed: [0.3, 0.9], spread: 60, life: [30, 46], size: [0.1, 0.16], grow: 3, color: [0.07, 0.065, 0.06], opacity: 1, drag: 3, grav: -0.9, stretch: 0, w: 0.3, lift: 0.3, jitter: 0.05 },
  ],
});

/** The dust ring (TERV 4.9: 16 particles): knees on the ground at a stance break, a body that falls, a death. */
export const RING = Object.freeze({ n: 16, speed: [1.5, 2.7], life: [24, 38], size: [0.16, 0.25], grow: 2.7, color: [0.62, 0.6, 0.56], w: 0.36, drag: 4.2 });

export function createParticles(THREE, { capacity = 384, seed = 0x51ed270b, onTop = false } = {}) {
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
  // every slot is always drawn (dead ones collapse in the vertex shader): the instance count never changes, so the
  // warm-up's draw is the same draw as a live burst's — no first-use work on the first hit
  geo.instanceCount = capacity;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = { uFxTime: { value: 0 }, uFxAmbient: { value: new THREE.Vector3(1, 1, 1) } };
  const material = new THREE.ShaderMaterial({
    name: 'souls-fx-particles', vertexShader: PARTICLE_VERT, fragmentShader: fxStylized() ? stylizeParticleFrag(PARTICLE_FRAG) : PARTICLE_FRAG, uniforms,
    transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false,
    // W-10c: the on-top pool (the hit's bright core, seen through the hero who stands between the camera and the
    // contact) — the same program, only the depth test is off
    depthTest: !onTop,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = onTop ? 'fx-particles-top' : 'fx-particles';
  mesh.frustumCulled = false;
  mesh.renderOrder = onTop ? 31 : 30;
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
  const rr = (a) => a[0] + (a[1] - a[0]) * rnd();
  const stats = { spawned: 0, bursts: 0, lastSpawnFrame: -1, lastBurst: '', lastCount: 0, uploads: 0 };

  function spawn(shape, x, y, z, vx, vy, vz, life, size, grow, r, g, b, opacity, drag, grav, stretch, w) {
    const i = head * 4;
    head = (head + 1) % capacity;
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
    dirty = true;
    if (api.now + life > aliveUntil) aliveUntil = api.now + life;
    stats.spawned++;
    stats.lastSpawnFrame = api.now - 1;
  }

  const api = {
    mesh,
    material,
    uniforms,
    capacity,
    stats,
    /** Sim time (frames) stamped on new particles: the director sets `frame + 1` in its step. */
    now: 0,
    spawn,
    /**
     * A preset burst from (x, y, z) along the unit direction (dx, dy, dz); k = 0 … 1 scales count and speed from
     * a light hit to a charged one. Returns the number of particles.
     */
    burst(name, x, y, z, dx, dy, dz, k = 0) {
      const groups = BURSTS[name];
      if (!groups) return 0;
      // an orthonormal basis around the direction
      let ux = -dz;
      let uy = 0;
      let uz = dx;
      let ul = Math.hypot(ux, uz);
      if (ul < 1e-4) {
        ux = 1;
        uz = 0;
        ul = 1;
      }
      ux /= ul;
      uz /= ul;
      const wx = dy * uz - dz * uy;
      const wy = dz * ux - dx * uz;
      const wz = dx * uy - dy * ux;
      let total = 0;
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const n = Math.round(g.n[0] + (g.n[1] - g.n[0]) * k);
        const sk = 0.9 + 0.3 * k;
        for (let i = 0; i < n; i++) {
          const th = g.spread * D2R * Math.sqrt(rnd());
          const ph = rnd() * Math.PI * 2;
          const st = Math.sin(th);
          const ct = Math.cos(th);
          const cx = Math.cos(ph) * st;
          const cy = Math.sin(ph) * st;
          const sp = rr(g.speed) * sk;
          const vx = (dx * ct + ux * cx + wx * cy) * sp;
          const vy = (dy * ct + uy * cx + wy * cy) * sp + g.lift;
          const vz = (dz * ct + uz * cx + wz * cy) * sp;
          const j = g.jitter;
          spawn(g.shape, x + (rnd() - 0.5) * j, y + (rnd() - 0.5) * j, z + (rnd() - 0.5) * j, vx, vy, vz, Math.round(rr(g.life)), rr(g.size), g.grow, g.color[0], g.color[1], g.color[2], g.opacity, g.drag, g.grav, g.stretch, g.w);
        }
        total += n;
      }
      stats.bursts++;
      stats.lastBurst = name;
      stats.lastCount = total;
      return total;
    },
    /** The dust ring on the ground around (x, y, z); k scales its speed. */
    ring(x, y, z, k = 0) {
      const R = RING;
      const a0 = rnd() * Math.PI * 2;
      for (let i = 0; i < R.n; i++) {
        const a = a0 + (i / R.n) * Math.PI * 2 + (rnd() - 0.5) * 0.25;
        const sp = rr(R.speed) * (0.9 + 0.4 * k);
        spawn(SHAPE.puff, x + Math.cos(a) * 0.15, y + 0.06, z + Math.sin(a) * 0.15, Math.cos(a) * sp, 0.25, Math.sin(a) * sp, Math.round(rr(R.life)), rr(R.size), R.grow, R.color[0], R.color[1], R.color[2], 1, R.drag, -0.15, 0, R.w);
      }
      stats.bursts++;
      stats.lastBurst = 'ring';
      stats.lastCount = R.n;
      return R.n;
    },
    /** The contact flash: a camera-facing flare of `size` metres for `frames` frames (additive). */
    flare(x, y, z, size, r, g, b, frames = 4, intensity = 1) {
      spawn(SHAPE.flare, x, y, z, 0, 0, 0, frames, size, 0.55, r, g, b, 0, 1, 0, 0, intensity);
    },
    /** The cut line: a thin additive streak through (x, y, z) along a direction, `length` metres long. */
    slash(x, y, z, dx, dy, dz, length, width, r, g, b, frames = 5, intensity = 1) {
      spawn(SHAPE.slash, x, y, z, dx * length, dy * length, dz * length, frames, width, 0.5, r, g, b, 0, 1, 0, 0, intensity);
    },
    /** Tint of the non-emissive particles (dust, chaff, blood) — an area sets it from its ambient light. */
    setAmbient(r, g, b) {
      uniforms.uFxAmbient.value.set(r, g, b);
    },
    /** Live now? (the mesh is only drawn while something is alive) */
    get alive() {
      return uniforms.uFxTime.value < aliveUntil;
    },
    /** Every render frame: the shader time (frames, fractional) and the uploads of the frames with new particles. */
    update(timeFrames) {
      uniforms.uFxTime.value = timeFrames;
      if (dirty) {
        dirty = false;
        // whole arrays: an update range object per upload would be garbage (they are small)
        for (let i = 0; i < ATTRS.length; i++) ATTRS[i].needsUpdate = true;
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
