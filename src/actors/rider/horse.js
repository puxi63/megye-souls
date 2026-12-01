// W-25 (TERV 6.7, R12): the Black Rider's horse, standing at the side of the East Road while he walks it on foot. Not
// rigged in the slice: three rigid props (assets/characters/horse-{body,neck,tail}.glb, tools/figbake/horse-bake.mjs)
// on one character material, moved here — the IDLE: breathing (the body), the head lowered to the grass and raised
// again, a toss of the head, a look round, the tail's swish; a stamp of unease (a snort) when the hero comes near or
// its rider is fighting. When the rider is driven off he walks to it and they ride away together: `leave()` — the
// horse turns down the road and goes off along it while it fades (the gallop is heard; no leg animation in the slice).
//
//   const horse = await createHorse(ctx, { x, z, yaw, y?, seed });
//   horse.step(frame, { near: m to the hero, uneasy: bool }) · horse.render(camPos) · horse.leave(frame) · horse.dispose()
//   horse.root · horse.state ('stand' | 'graze' | 'toss' | 'look' | 'leave' | 'gone') · horse.stats
// Deterministic (its own seeded generator; the gameplay rng is never touched). Two immovable capsules block the way.
import { getPhysWorld } from '../../phys/phys.js';

/** The parts (pivot positions in metres, horse space: +z the front) — the same as the bake's PIVOT. */
export const HORSE = Object.freeze({
  parts: Object.freeze({ body: 'assets/characters/horse-body.glb', neck: 'assets/characters/horse-neck.glb', tail: 'assets/characters/horse-tail.glb' }),
  pivot: Object.freeze({ neck: [0, 1.5, 0.62], tail: [0, 1.48, -1.04] }),
  lod: Object.freeze([16, 45]), //    LOD1 beyond 16 m, LOD2 beyond 45 m (the camera's distance)
  colliders: Object.freeze([[0, 0.72, 0.5], [0, -0.78, 0.5]]), // [x, z, radius] in horse space: the chest, the rump
  height: 1.8, //                      at the withers (TERV 6.7)
  // the idle (frames at 60 Hz, degrees): neck pitch (+ = the head down), yaw (+ = to its left), tail swing
  stand: Object.freeze({ pitch: 4, frames: Object.freeze([240, 480]) }),
  graze: Object.freeze({ pitch: 58, down: 70, frames: Object.freeze([300, 600]) }),
  toss: Object.freeze({ frames: 50 }),
  look: Object.freeze({ yaw: 28, frames: Object.freeze([150, 260]) }),
  swish: Object.freeze({ every: Object.freeze([150, 420]), frames: 46, deg: 26 }),
  uneasyAt: 9, //                      the hero this close: it lifts its head, snorts, stamps
  leave: Object.freeze({ frames: 110, speed: 9 }), // fades over these frames while it moves off at up to this speed (m/s)
});

const D2R = Math.PI / 180;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export async function createHorse(ctx, o) {
  const THREE = ctx.THREE || (await import('three'));
  const { createCharacterMaterial } = await import('../../render/shaders/character.glsl.js');
  const phys = getPhysWorld(ctx);
  let seed = (o.seed ?? 0x5eed) >>> 0 || 1;
  const rnd = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 4294967296;
  };
  const range = (a) => a[0] + rnd() * (a[1] - a[0]);
  const material = createCharacterMaterial();
  const lods = [];
  async function part(url) {
    const gltf = await ctx.assets.glb(url);
    const root = gltf.scene.clone(true);
    const set = [];
    root.traverse((n) => {
      const m = /_LOD(\d)$/.exec(n.name);
      if (n.isMesh && m) {
        const g = n.geometry;
        if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
          g.setAttribute('aPbr', g.getAttribute('_pbr'));
          g.deleteAttribute('_pbr');
        }
        n.material = material;
        n.castShadow = true;
        n.receiveShadow = true;
        set[+m[1]] = n;
      }
    });
    set.forEach((m, i) => {
      m.visible = i === 0;
    });
    lods.push(set);
    return root;
  }
  const [body, neck, tail] = await Promise.all([part(HORSE.parts.body), part(HORSE.parts.neck), part(HORSE.parts.tail)]);

  const root = new THREE.Group();
  root.name = `horse-${o.id || 'rider'}`;
  const bodyG = new THREE.Group();
  const neckG = new THREE.Group();
  const tailG = new THREE.Group();
  neckG.position.fromArray(HORSE.pivot.neck);
  tailG.position.fromArray(HORSE.pivot.tail);
  bodyG.add(body, neckG, tailG);
  neckG.add(neck);
  tailG.add(tail);
  root.add(bodyG);
  const yaw = o.yaw ?? 0;
  let y = o.y;
  if (!Number.isFinite(y)) {
    const g = phys.groundHeight(o.x, 4, o.z);
    y = Number.isFinite(g) ? g : 0;
  }
  root.position.set(o.x, y, o.z);
  root.rotation.y = yaw;
  ctx.scene.add(root);

  // two immovable capsules (the chest and the rump) so nothing walks through it
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const bodies = HORSE.colliders.map(([lx, lz, r]) => phys.addBody({ kind: 'npc', x: o.x + lx * c + lz * s, y, z: o.z - lx * s + lz * c, radius: r, height: 1.6, immovable: true, separation: false, passable: false }));

  const st = {
    state: 'stand',
    t: 0,
    len: Math.round(range(HORSE.stand.frames)),
    pitch: HORSE.stand.pitch,
    pitchFrom: HORSE.stand.pitch,
    pitchTo: HORSE.stand.pitch,
    yawN: 0,
    yawFrom: 0,
    yawTo: 0,
    swishAt: Math.round(range(HORSE.swish.every)),
    swishT: -1,
    swishDir: 1,
    breath: 0,
    snorts: 0,
    uneasy: false,
    leaveAt: -1,
    lx: 0,
    lz: 0,
    fade: 0,
    lod: 0,
  };
  const stats = { states: { stand: 0, graze: 0, toss: 0, look: 0 }, snorts: 0, swishes: 0 };
  const listeners = [];

  function enter(state, frame) {
    st.state = state;
    st.t = 0;
    st.pitchFrom = st.pitch;
    st.yawFrom = st.yawN;
    if (state === 'graze') {
      st.len = Math.round(range(HORSE.graze.frames));
      st.pitchTo = HORSE.graze.pitch;
      st.yawTo = (rnd() - 0.5) * 12;
    } else if (state === 'toss') {
      st.len = HORSE.toss.frames;
      st.pitchTo = -12;
      st.yawTo = 0;
    } else if (state === 'look') {
      st.len = Math.round(range(HORSE.look.frames));
      st.pitchTo = -2;
      st.yawTo = (rnd() < 0.5 ? -1 : 1) * HORSE.look.yaw;
    } else {
      st.len = Math.round(range(HORSE.stand.frames));
      st.pitchTo = HORSE.stand.pitch;
      st.yawTo = 0;
    }
    if (stats.states[state] !== undefined) stats.states[state]++;
    if (state === 'toss') snort(frame);
  }
  function snort(frame) {
    st.snorts++;
    stats.snorts++;
    const nx = o.x + Math.sin(yaw) * 1.7;
    const nz = o.z + Math.cos(yaw) * 1.7;
    for (const fn of listeners) fn({ kind: 'snort', frame, x: nx, y: y + 1.6, z: nz });
  }

  const api = {
    root,
    stats,
    get state() {
      return st.state;
    },
    get x() {
      return o.x + st.lx;
    },
    get z() {
      return o.z + st.lz;
    },
    get y() {
      return y;
    },
    yaw,
    /** Where the rider mounts (his left side, beside the saddle), world x / z. */
    mountPoint(out = { x: 0, z: 0 }) {
      out.x = o.x + st.lx + Math.cos(yaw) * 1.0 + Math.sin(yaw) * 0.1;
      out.z = o.z + st.lz - Math.sin(yaw) * 1.0 + Math.cos(yaw) * 0.1;
      return out;
    },
    /** Sound / cue listeners: fn({ kind: 'snort' | 'gallop', frame, x, y, z }). */
    on(fn) {
      listeners.push(fn);
    },
    /** One simulation step: the idle state machine (near: the hero's distance, uneasy: its rider fights nearby). */
    step(frame, ctxIn = {}) {
      if (st.state === 'gone') return;
      if (st.state === 'leave') {
        const k = (frame - st.leaveAt) / HORSE.leave.frames;
        st.fade = Math.min(1, Math.max(0, k));
        // off along the road, gathering speed (≈ a gallop's start); the head forward
        const v = HORSE.leave.speed * Math.min(1, k * 1.6);
        st.lx += Math.sin(yaw) * (v / 60);
        st.lz += Math.cos(yaw) * (v / 60);
        st.pitch += (-6 - st.pitch) * 0.1;
        st.yawN *= 0.9;
        if (k >= 1) {
          st.state = 'gone';
          root.visible = false;
        }
        return;
      }
      const uneasy = (ctxIn.near ?? Infinity) <= HORSE.uneasyAt || !!ctxIn.uneasy;
      if (uneasy && !st.uneasy && st.state !== 'toss') enter('toss', frame);
      st.uneasy = uneasy;
      st.t++;
      const k = ease(Math.min(1, st.t / (st.state === 'graze' ? HORSE.graze.down : st.state === 'toss' ? 18 : 40)));
      if (st.state === 'toss') {
        // up, a shake, back
        const p = st.t / st.len;
        st.pitch = st.pitchFrom + (st.pitchTo - st.pitchFrom) * ease(Math.min(1, p * 3)) + (p > 0.35 ? (HORSE.stand.pitch - st.pitchTo) * ease((p - 0.35) / 0.65) : 0);
        st.yawN = Math.sin(p * Math.PI * 4) * 9 * (1 - p);
      } else {
        // graze: down, a little bob while it crops; stand / look: settle on the target
        const bob = st.state === 'graze' && st.t > HORSE.graze.down ? Math.sin(st.t * 0.21) * 2.5 : Math.sin(st.t * 0.03) * 1.2;
        const back = st.state === 'graze' && st.t > st.len - HORSE.graze.down ? ease((st.t - (st.len - HORSE.graze.down)) / HORSE.graze.down) : 0;
        st.pitch = st.pitchFrom + (st.pitchTo - st.pitchFrom) * k * (1 - back) + (HORSE.stand.pitch - st.pitchFrom) * back + bob;
        st.yawN = st.yawFrom + (st.yawTo - st.yawFrom) * k * (1 - back);
      }
      if (st.t >= st.len) {
        if (uneasy) enter(rnd() < 0.5 ? 'look' : 'toss', frame);
        else {
          const r = rnd();
          enter(r < 0.45 ? 'graze' : r < 0.7 ? 'look' : r < 0.85 ? 'toss' : 'stand', frame);
        }
      }
      // the tail's swish
      if (st.swishT < 0 && --st.swishAt <= 0) {
        st.swishT = 0;
        st.swishDir = rnd() < 0.5 ? -1 : 1;
        stats.swishes++;
      }
      if (st.swishT >= 0 && ++st.swishT > HORSE.swish.frames) {
        st.swishT = -1;
        st.swishAt = Math.round(range(HORSE.swish.every) * (uneasy ? 0.4 : 1));
      }
      st.breath += uneasy ? 0.11 : 0.055;
    },
    /** The rider is off: they ride away together (the root moves down the road and fades). */
    leave(frame) {
      if (st.state === 'leave' || st.state === 'gone') return;
      st.state = 'leave';
      st.leaveAt = frame;
      for (const b of bodies) phys.removeBody(b);
      bodies.length = 0;
      for (const fn of listeners) fn({ kind: 'gallop', frame, x: root.position.x, y: y + 1, z: root.position.z });
    },
    get fade() {
      return st.fade;
    },
    /** Render-time pose (the state of the last step) and the LOD by the camera's distance. */
    render(camPos) {
      if (!root.visible) return;
      neckG.rotation.set(st.pitch * D2R, st.yawN * D2R, 0, 'YXZ');
      const sw = st.swishT >= 0 ? Math.sin((st.swishT / HORSE.swish.frames) * Math.PI) * HORSE.swish.deg * st.swishDir : 0;
      tailG.rotation.set(-6 * D2R + Math.abs(sw) * 0.25 * D2R, sw * D2R, sw * 0.5 * D2R, 'YXZ');
      bodyG.scale.set(1 + Math.sin(st.breath) * 0.006, 1 + Math.sin(st.breath) * 0.004, 1);
      root.position.set(o.x + st.lx, y, o.z + st.lz);
      const cu = material.userData.character;
      if (cu && st.fade !== st.fadeShown) {
        cu.setDither(st.fade);
        st.fadeShown = st.fade;
      }
      if (camPos) {
        const d = Math.hypot(root.position.x - camPos.x, root.position.y + 1 - camPos.y, root.position.z - camPos.z);
        const L = d > HORSE.lod[1] ? 2 : d > HORSE.lod[0] ? 1 : 0;
        if (L !== st.lod) {
          st.lod = L;
          for (const set of lods) for (let i = 0; i < set.length; i++) if (set[i]) set[i].visible = i === Math.min(L, set.length - 1);
        }
      }
    },
    dispose() {
      ctx.scene.remove(root);
      for (const b of bodies) phys.removeBody(b);
      bodies.length = 0;
      material.dispose?.();
    },
  };
  return api;
}
