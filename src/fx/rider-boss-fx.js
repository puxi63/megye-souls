// W-43b: the ferry boss's phase-2 visuals (TERV-2 6.5) — its own small file (fx/fire.js, the Rider's look and the night
// presets belong to the W-68 lighting work):
//   puddle   a toppled lantern post's burning oil: a flickering disc of `r` m for its frames (the post's own light is
//            moved onto it by the arena — no new light)
//   breath   #11 the black breath: a dark vapour of small puffs round the Rider within its radius (1 draw while on)
//   puffs    #10 the mist ring: a grey puff of mist where he vanishes / comes back (1 draw while one lives)
// Unlit MeshBasicMaterials (the scene fog applies); nothing is drawn while idle (meshes hidden).
//   const fx = createRiderBossFx(scene);  fx.puddle(x, y, z, r, frames) · fx.puff(x, y, z) · fx.step(frame, breath)
//   (breath: { on, x, y, z, r } | null) · fx.stats · fx.dispose()
import * as THREE from 'three';

const BREATH_N = 22;
const PUFF_N = 18;
const PUDDLES = 2;

export function createRiderBossFx(scene) {
  const stats = { puddles: 0, puffs: 0, breathFrames: 0, draws: 0 };
  const owned = [];
  const add = (o) => {
    scene.add(o);
    owned.push(o);
    return o;
  };

  // --- the burning puddles ------------------------------------------------------------------------------------------
  const discG = new THREE.CircleGeometry(1, 20);
  discG.rotateX(-Math.PI / 2);
  const pool = [];
  for (let i = 0; i < PUDDLES; i++) {
    const outer = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const inner = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const g = new THREE.Group();
    const a = new THREE.Mesh(discG, outer);
    const b = new THREE.Mesh(discG, inner);
    b.scale.setScalar(0.55);
    b.position.y = 0.01;
    g.add(a, b);
    g.visible = false;
    g.name = `rider-boss-puddle-${i}`;
    add(g);
    pool.push({ g, outer, inner, until: -1, frames: 1, r: 1, t0: 0 });
  }

  // --- the black breath (instanced dark puffs) ------------------------------------------------------------------------
  const puffG = new THREE.IcosahedronGeometry(0.32, 0);
  const breathM = new THREE.MeshBasicMaterial({ color: 0x0b0c0f, transparent: true, opacity: 0.42, depthWrite: false });
  const breath = new THREE.InstancedMesh(puffG, breathM, BREATH_N);
  breath.name = 'rider-boss-breath';
  breath.frustumCulled = false;
  breath.visible = false;
  add(breath);
  const seeds = Array.from({ length: BREATH_N }, (_, i) => ({ a: (i * 2.399) % (Math.PI * 2), k: ((i * 0.618) % 1) * 0.8 + 0.2, ph: (i * 0.37) % 1 }));

  // --- the mist puffs (the ring) ----------------------------------------------------------------------------------------
  const mistM = new THREE.MeshBasicMaterial({ color: 0x8a96a4, transparent: true, opacity: 0.34, depthWrite: false });
  const mist = new THREE.InstancedMesh(puffG, mistM, PUFF_N);
  mist.name = 'rider-boss-mist';
  mist.frustumCulled = false;
  mist.visible = false;
  add(mist);
  let mistAt = null;

  const M4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const V = new THREE.Vector3();
  const SC = new THREE.Vector3();

  const api = {
    stats,
    /** A burning puddle at (x, y, z) world, `r` m, for `frames`. */
    puddle(x, y, z, r, frames, frame) {
      const p = pool.find((q) => q.until < frame) || pool[0];
      p.g.position.set(x, y + 0.06, z);
      p.g.scale.setScalar(r);
      p.g.visible = true;
      p.until = frame + frames;
      p.t0 = frame;
      p.frames = frames;
      stats.puddles++;
      return p;
    },
    /** A puff of mist at (x, y, z) world (the ring: he vanishes / comes back). */
    puff(x, y, z, frame) {
      mistAt = { x, y, z, t0: frame };
      mist.visible = true;
      stats.puffs++;
    },
    step(frame, br) {
      let draws = 0;
      for (const p of pool) {
        if (!p.g.visible) continue;
        if (frame >= p.until) {
          p.g.visible = false;
          continue;
        }
        draws += 2;
        const t = (frame - p.t0) / p.frames;
        const fl = 0.8 + 0.2 * Math.sin(frame * 0.9) * Math.sin(frame * 0.37 + 1.3);
        const fade = t > 0.75 ? (1 - t) / 0.25 : Math.min(1, (frame - p.t0) / 8);
        p.outer.opacity = 0.55 * fl * fade;
        p.inner.opacity = 0.6 * fl * fade;
      }
      if (br && br.on) {
        breath.visible = true;
        draws++;
        stats.breathFrames++;
        for (let i = 0; i < BREATH_N; i++) {
          const s = seeds[i];
          const u = (frame / 150 + s.ph) % 1; // rising and thinning, round and round
          const a = s.a + frame * 0.012 * (i % 2 ? 1 : -1);
          const rr = br.r * s.k * (0.55 + 0.45 * u);
          V.set(br.x + Math.sin(a) * rr, br.y + 0.4 + u * 2.4, br.z + Math.cos(a) * rr);
          const k = Math.sin(u * Math.PI) * (0.7 + s.k);
          SC.set(k, k * 0.8, k);
          M4.compose(V, Q, SC);
          breath.setMatrixAt(i, M4);
        }
        breath.instanceMatrix.needsUpdate = true;
      } else breath.visible = false;
      if (mistAt) {
        const t = (frame - mistAt.t0) / 70;
        if (t >= 1) {
          mistAt = null;
          mist.visible = false;
        } else {
          draws++;
          mistM.opacity = 0.34 * (1 - t);
          for (let i = 0; i < PUFF_N; i++) {
            const a = (i / PUFF_N) * Math.PI * 2;
            const rr = 0.6 + t * (2.2 + (i % 3) * 0.4);
            V.set(mistAt.x + Math.sin(a) * rr, mistAt.y + 0.5 + (i % 4) * 0.45 + t * 0.6, mistAt.z + Math.cos(a) * rr);
            const k = 1.4 + t * 2.2;
            SC.set(k, k * 0.7, k);
            M4.compose(V, Q, SC);
            mist.setMatrixAt(i, M4);
          }
          mist.instanceMatrix.needsUpdate = true;
        }
      }
      stats.draws = draws;
    },
    dispose() {
      for (const o of owned) o.removeFromParent();
      discG.dispose();
      puffG.dispose();
      breathM.dispose();
      mistM.dispose();
      for (const p of pool) {
        p.outer.dispose();
        p.inner.dispose();
      }
    },
  };
  return api;
}
