// W-42: the Shire's guidance at the fires (W-21e K-45, the Barrow-downs' "fire rays" on the Shire's critical path —
// guidance-data.js). Standing at (or resting by) a lit fire, golden sparks and a soft mote now and then leave the flame
// and drift towards the next objective along the way; when the fire itself is the objective there is nothing to point
// at. No compass, no HUD marker (the objective line stays the modules' own, top of the screen).
//
// Cost: ONE particle pool (the W-21f guidance pool: the shared fx program — 0 new programs), made before the warm-up;
// the sparks only within RAYS.near m of a lit fire; nothing allocated per frame.
//
//   const g = createShireGuidance(ctx, { scene, hero, state, groundY, toWorld, built });
//   g.step(frame) · g.render() · g.flags() · g.current · g.guide(fireId) · g.objective() · g.stats · g.dispose()
//
// W-63: g.objective() → { id, step, x, z } (world) the main quest's current target for the MAPS' marker only (map.js
// via the area's ctx.mainObjective); the in-game HUD keeps W-42's rule (no compass, no HUD marker).
import * as THREE from 'three';
import { SHAPE } from '../../fx/particles.js';
import { createGuideParticles } from '../barrow-downs/guidance-fx.js';
import { FIRES, guidePoint, mainObjectiveOf, stepOf } from './guidance-data.js';

/** Tuning (frames at 60 Hz): the W-21e numbers (the reach 9 m, a spark every 3 f, a mote every 16 f). */
const RAYS = Object.freeze({ near: 9, every: 3, moteEvery: 16, speed: 2.0, life: 300 });

export function createShireGuidance(ctx, o) {
  const { scene, hero, state, groundY, toWorld } = o;
  const P = createGuideParticles(THREE, { capacity: 320, seed: 0x42c0de });
  P.mesh.name = 'w42-guidance';
  scene.add(P.mesh);
  const stats = { rays: 0, motes: 0, fire: null, inside: false, step: null, point: null };
  let s = 0x42;
  const R = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const flame = {};
  for (const f of Object.values(FIRES)) {
    const w = toWorld(f.at[0], f.at[1]);
    // W-65: a fire in a buried room (TM-2b, TM-4) has a second emitter at its hearth under the map: its light goes to
    // the room's door (`to`, map m); the first one (the street door) keeps the path's guide outside
    let inside = null;
    if (f.inside) {
      const iw = toWorld(f.inside.at[0], f.inside.at[1]);
      inside = { id: f.id, x: iw.X, z: iw.Z, y: null, floor: f.inside.floor, to: f.inside.to };
    }
    flame[f.id] = { id: f.id, x: w.X, z: w.Z, y: null, floor: f.floor, inside };
  }
  const flameY = (fe) => {
    if (fe.y == null) fe.y = fe.floor != null ? fe.floor : groundY(fe.x, fe.z);
    return fe.y;
  };
  /** The progress flags of the save (guidance-data.js stepOf). */
  function flags() {
    const W = state.world.shire || {};
    return {
      stage: W.stage,
      lit: state.world.litFires || [],
      k2: !!state.roguelite?.gates?.k2?.crossed,
      hid: !!W.greenhill?.hid || !!state.world.shireRiderDefeated,
      bossDone: W.time?.story === 'free' || !!W.crossing?.freed || !!state.world.shireRiderDefeated, // (W-40f: the Rider withdrew)
      got: W.got || null, // (W-63: the house objectives of the map marker; stepOf ignores it)
    };
  }
  let step = stepOf(flags());
  let cache = { fire: null, step: null, point: null };
  function nearFire() {
    const a = hero.actor;
    const lit = state.world.litFires || [];
    let best = null;
    let bd = RAYS.near;
    for (let i = 0; i < lit.length; i++) {
      const f0 = flame[lit[i]];
      if (!f0 || !o.built(FIRES[f0.id].zone)) continue;
      for (let k = 0; k < 2; k++) {
        const fe = k === 0 ? f0 : f0.inside;
        if (!fe) continue;
        const d = Math.hypot(fe.x - a.x, fe.z - a.z);
        if (d < bd && Math.abs(flameY(fe) - a.y) < 4) {
          bd = d;
          best = fe;
        }
      }
    }
    return best;
  }
  function guide(fireId) {
    if (cache.fire !== fireId || cache.step !== step) cache = { fire: fireId, step, point: guidePoint(fireId, step, o.built) };
    return cache.point;
  }
  let frameNow = 0;
  const api = {
    stats,
    mesh: P.mesh,
    flags,
    /** The current objective step (guidance-data.js STEPS). */
    get current() {
      return step;
    },
    guide: (fireId) => guidePoint(fireId, step, o.built),
    /** W-63: the main objective in world metres (the save's flags read now: a rare call — map refreshes). */
    objective() {
      const m = mainObjectiveOf(flags(), o.built);
      if (!m) return null;
      const w = toWorld(m.at[0], m.at[1]);
      return { id: m.id, step: m.step, x: w.X, z: w.Z };
    },
    step(frame) {
      frameNow = frame;
      P.now = frame + 1;
      if (frame % 30 === 0) step = stepOf(flags());
      stats.step = step.id;
      const fe = nearFire();
      stats.fire = fe ? fe.id : null;
      stats.inside = !!fe?.to;
      if (!fe) return;
      const g = fe.to || guide(fe.id);
      stats.point = g;
      if (!g) return;
      const w = toWorld(g[0], g[1]);
      let dx = w.X - fe.x;
      let dz = w.Z - fe.z;
      const L = Math.hypot(dx, dz);
      if (L < 1) return;
      dx /= L;
      dz /= L;
      const fy = flameY(fe) + 0.55;
      if (frame % RAYS.every === 0) {
        const sp = RAYS.speed * (0.8 + R() * 0.45);
        const side = (R() - 0.5) * 0.35;
        P.spawn(SHAPE.puff, fe.x + (R() - 0.5) * 0.3, fy + R() * 0.3, fe.z + (R() - 0.5) * 0.3, (dx - dz * side) * sp, 0.18 + R() * 0.25, (dz + dx * side) * sp, RAYS.life - Math.round(R() * 60), 0.05 + R() * 0.025, 0.55, 4.2, 2.7, 1.0, 0, 0.12, -0.04, 0, 0.9);
        stats.rays++;
      }
      if (frame % RAYS.moteEvery === 0) {
        P.spawn(SHAPE.puff, fe.x, fy + 0.4, fe.z, dx * RAYS.speed * 0.75, 0.28, dz * RAYS.speed * 0.75, RAYS.life + 60, 0.2, 0.4, 2.0, 1.4, 0.6, 0, 0.1, -0.03, 0, 0.55);
        stats.motes++;
      }
    },
    render() {
      P.update(frameNow + 1);
    },
    dispose() {
      P.mesh.removeFromParent();
      P.mesh.geometry.dispose();
      P.mesh.material.dispose();
    },
  };
  return api;
}
