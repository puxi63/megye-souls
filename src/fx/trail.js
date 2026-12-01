// The blade trail (TERV 4.9: "pengecsík csak az aktív kockák + 5 f, 6–10 szegmens, alfa 0,5", wider for heavy
// weapons; 4.1/12: "a pengecsík szegmensei a falba hatoló részen nem rajzolódnak"; checklist: "a pengecsík csak az
// aktív kockákon látszik, a hitbox-debug egyezik vele"). W-10.
//
// The ribbon IS the swept hitbox: its samples are the blade segment of the combat resolver (the frames.js arc — the
// very line the F1 debug view draws) at fractional active time, 6–10 segments over the active phase. A sample is
// taken once, when the blade gets there (the swing's own animation clock: during hitstop the ribbon holds with the
// frozen blade), and it is clipped against the world at that moment: the part of the blade beyond a wall is cut off,
// a sample wholly inside a wall is not drawn. After the active phase the ribbon fades over FADE frames.
// One mesh, one draw call for every live ribbon (SLOTS of them); drawn only while a ribbon is live.
//
//   const T = createTrail(THREE, { blade: (fighter, tau, outBase, outTip) => …, raycast: (o, d, far, out) => … });
//   T.begin(fighter, { color, width })     at the swoosh (S − 2): arms a ribbon for the fighter's current attack
//   T.step()                               every sim step, after the hit resolution: new samples, fades
//   T.update()                             every render frame: the vertex buffers (only while something is live)
import { TRAIL_FRAG, TRAIL_VERT } from '../render/shaders/fx.glsl.js';
import { fxStylized, stylizeTrailFrag } from './fxstyle.js';

/** Frames the ribbon lives on after the active phase (TERV 4.9: + 5 f), its peak opacity, the segment budget. */
export const TRAIL = Object.freeze({ fade: 5, alpha: 0.5, minSegments: 6, maxSegments: 10, slots: 6 });

/** Sub-samples per active frame so the whole active phase gives 6–10 segments. */
export function samplesPerFrame(A) {
  if (A <= 0) return 1;
  let per = Math.max(1, Math.round(8 / A));
  while (per > 1 && A * per > TRAIL.maxSegments) per--;
  return per;
}

export function createTrail(THREE, { blade, raycast = null, slots = TRAIL.slots } = {}) {
  const MAXS = 16; // samples per ribbon (≥ maxSegments + 1; long enemy sweeps are capped to it)
  const VPS = MAXS * 2; // vertices per slot
  const pos = new Float32Array(slots * VPS * 3);
  const aT = new Float32Array(slots * VPS * 4);
  const aCol = new Float32Array(slots * VPS * 3);
  const index = new Uint16Array(slots * (MAXS - 1) * 6);
  for (let s = 0; s < slots; s++) {
    for (let i = 0; i < MAXS - 1; i++) {
      const v = s * VPS + i * 2;
      const o = (s * (MAXS - 1) + i) * 6;
      index[o] = v;
      index[o + 1] = v + 1;
      index[o + 2] = v + 2;
      index[o + 3] = v + 2;
      index[o + 4] = v + 1;
      index[o + 5] = v + 3;
    }
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const tAttr = new THREE.BufferAttribute(aT, 4).setUsage(THREE.DynamicDrawUsage);
  const cAttr = new THREE.BufferAttribute(aCol, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aT', tAttr);
  geo.setAttribute('aCol', cAttr);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const material = new THREE.ShaderMaterial({
    name: 'souls-fx-trail', vertexShader: TRAIL_VERT, fragmentShader: fxStylized() ? stylizeTrailFrag(TRAIL_FRAG) : TRAIL_FRAG,
    transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'fx-trail';
  mesh.frustumCulled = false;
  mesh.renderOrder = 28;
  mesh.visible = false;

  const B = { x: 0, y: 0, z: 0 };
  const T = { x: 0, y: 0, z: 0 };
  const O = { x: 0, y: 0, z: 0 };
  const D = { x: 0, y: 0, z: 0 };
  const HIT = {};
  const ribbons = [];
  for (let s = 0; s < slots; s++) {
    ribbons.push({
      slot: s, state: 'free', fighter: null, act: null, row: null, n: 0, per: 1, lastTau: -1, fadeF: 0, width: 0.55, r: 1, g: 1, b: 1, seed: 0, thrust: false,
      // per sample: inner x, y, z, tip x, y, z, visible (0 / 1)
      smp: new Float32Array(MAXS * 7),
    });
  }
  const stats = { begun: 0, samples: 0, clipped: 0, hidden: 0, live: 0, rays: 0, uploads: 0 };
  let needUpload = false;

  /** Takes the blade sample at active time tau into the ribbon (clipped against the world). */
  function sample(rb, tau) {
    if (rb.n >= MAXS) return;
    blade(rb.fighter, tau, B, T);
    let bx = T.x - B.x;
    let by = T.y - B.y;
    let bz = T.z - B.z;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    // the ribbon covers the outer `width` share of the blade
    let inLen = bl * (1 - rb.width);
    let tipLen = bl;
    let vis = 1;
    if (raycast) {
      // from a little behind the blade's base (inside the swinger's own reach) out to the tip: a wall in between cuts it
      const back = 0.3;
      O.x = B.x - bx * back;
      O.y = B.y - by * back;
      O.z = B.z - bz * back;
      D.x = bx;
      D.y = by;
      D.z = bz;
      stats.rays++;
      const h = raycast(O, D, bl + back, HIT);
      if (h && h.hit) {
        const d = h.dist - back - 0.015;
        if (d <= inLen + 0.02) {
          // the whole ribbon width is beyond the wall: not drawn, and collapsed onto the wall so that the
          // neighbouring segments end there too
          vis = 0;
          inLen = Math.max(d, -back);
          tipLen = inLen;
          stats.hidden++;
        } else if (d < tipLen) {
          tipLen = d;
          stats.clipped++;
        }
      }
    }
    // a thrust sweeps no surface: a thin streak along the tip's path instead (4 cm tall)
    if (rb.thrust) inLen = tipLen;
    const o = rb.n * 7;
    const S = rb.smp;
    S[o] = B.x + bx * inLen;
    S[o + 1] = B.y + by * inLen - (rb.thrust ? 0.02 : 0);
    S[o + 2] = B.z + bz * inLen;
    S[o + 3] = B.x + bx * tipLen;
    S[o + 4] = B.y + by * tipLen + (rb.thrust ? 0.02 : 0);
    S[o + 5] = B.z + bz * tipLen;
    S[o + 6] = vis;
    rb.n++;
    stats.samples++;
  }

  const api = {
    mesh,
    material,
    ribbons,
    stats,
    /** Arms a ribbon for the fighter's current attack (called at the swoosh, S − 2; nothing shows before S). */
    begin(fighter, { r = 1.2, g = 1.25, b = 1.35, width = 0.55 } = {}) {
      const a = fighter.act;
      if (!a || !a.row) return null;
      let rb = null;
      for (let i = 0; i < ribbons.length; i++) if (ribbons[i].fighter === fighter) rb = ribbons[i];
      if (!rb) for (let i = 0; i < ribbons.length && !rb; i++) if (ribbons[i].state === 'free') rb = ribbons[i];
      if (!rb) {
        // every slot is busy: take the one that has faded the most
        rb = ribbons[0];
        for (let i = 1; i < ribbons.length; i++) if (ribbons[i].fadeF > rb.fadeF) rb = ribbons[i];
      }
      rb.state = 'armed';
      rb.fighter = fighter;
      rb.act = a.row; // the row identifies the swing (the act object itself is reused by the fighter)
      rb.startR = a.r;
      rb.n = 0;
      rb.per = samplesPerFrame(a.A);
      rb.lastTau = -1;
      rb.fadeF = 0;
      rb.width = width;
      rb.r = r;
      rb.g = g;
      rb.b = b;
      rb.seed = (stats.begun * 0.618034) % 1;
      rb.thrust = !!(a.row.arc && a.row.arc.kind === 'thrust');
      stats.begun++;
      return rb;
    },
    /** Sim step (after the hit resolution): sample the live swings, advance the fades. */
    step() {
      let live = 0;
      for (let i = 0; i < ribbons.length; i++) {
        const rb = ribbons[i];
        if (rb.state === 'free') continue;
        const f = rb.fighter;
        const a = f.act;
        if (rb.state === 'armed' || rb.state === 'grow') {
          const same = a && a.kind === 'attack' && a.row === rb.act && f.alive !== false;
          if (!same) {
            rb.state = rb.n > 1 ? 'fade' : 'free';
          } else if (a.t >= a.S) {
            const end = (a.activeEnd ?? a.S + a.A) - a.S; // active length (a wall catch shortens it)
            if (a.t < a.S + end) {
              // this step swept tau … tau + 1: sample up to its end
              const head = a.t - a.S + 1;
              if (rb.lastTau < 0) {
                sample(rb, 0);
                rb.lastTau = 0;
                rb.state = 'grow';
              }
              const step = 1 / rb.per;
              while (rb.lastTau + step <= head + 1e-6 && rb.n < MAXS) {
                rb.lastTau += step;
                sample(rb, rb.lastTau);
              }
              needUpload = true;
            } else if (f.clock && f.clock.frozen > 0) {
              // hitstop on the last active frame: hold
            } else {
              rb.state = rb.n > 1 ? 'fade' : 'free';
            }
          }
        }
        if (rb.state === 'fade') {
          rb.fadeF++;
          needUpload = true;
          if (rb.fadeF > TRAIL.fade) {
            rb.state = 'free';
            rb.fighter = null;
            rb.n = 0;
          }
        }
        if (rb.state !== 'free') live++;
      }
      stats.live = live;
    },
    /** Is any ribbon visible now? (QA: only during the active frames + the fade) */
    get visible() {
      for (let i = 0; i < ribbons.length; i++) {
        const rb = ribbons[i];
        if ((rb.state === 'grow' || rb.state === 'fade') && rb.n > 1) return true;
      }
      return false;
    },
    /** The ribbon of a fighter (QA). */
    ribbonOf(fighter) {
      for (let i = 0; i < ribbons.length; i++) if (ribbons[i].fighter === fighter && ribbons[i].state !== 'free') return ribbons[i];
      return null;
    },
    /** Render frame: writes the vertex buffers when something changed. */
    update() {
      const vis = api.visible;
      if (needUpload || (!vis && mesh.visible)) {
        needUpload = false;
        for (let s = 0; s < ribbons.length; s++) {
          const rb = ribbons[s];
          const on = (rb.state === 'grow' || rb.state === 'fade') && rb.n > 1;
          const fade = rb.state === 'fade' ? Math.max(0, 1 - rb.fadeF / TRAIL.fade) : 1;
          const n = rb.n;
          for (let i = 0; i < MAXS; i++) {
            const k = on ? Math.min(i, n - 1) : 0;
            const o = k * 7;
            const v = (s * VPS + i * 2) * 3;
            const t = (s * VPS + i * 2) * 4;
            const S = rb.smp;
            // unused vertices collapse onto the last sample (degenerate triangles)
            pos[v] = on ? S[o] : 0;
            pos[v + 1] = on ? S[o + 1] : 0;
            pos[v + 2] = on ? S[o + 2] : 0;
            pos[v + 3] = on ? S[o + 3] : 0;
            pos[v + 4] = on ? S[o + 4] : 0;
            pos[v + 5] = on ? S[o + 5] : 0;
            const u = n > 1 ? k / (n - 1) : 0;
            // the tail is thin, the head full; a sample in a wall is not drawn
            const al = on && i < n ? TRAIL.alpha * fade * (0.15 + 0.85 * u ** 0.8) * S[o + 6] : 0;
            aT[t] = u;
            aT[t + 1] = 0;
            aT[t + 2] = al;
            aT[t + 3] = rb.seed;
            aT[t + 4] = u;
            aT[t + 5] = 1;
            aT[t + 6] = al;
            aT[t + 7] = rb.seed;
            aCol[v] = rb.r;
            aCol[v + 1] = rb.g;
            aCol[v + 2] = rb.b;
            aCol[v + 3] = rb.r;
            aCol[v + 4] = rb.g;
            aCol[v + 5] = rb.b;
          }
        }
        posAttr.needsUpdate = true;
        tAttr.needsUpdate = true;
        cAttr.needsUpdate = true;
        stats.uploads++;
      }
      mesh.visible = vis;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      material.dispose();
    },
  };
  return api;
}
