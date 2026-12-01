// The physics system (TERV 8.1: step order input → … → anim → PHYS → hit …): owns the world of the running mode.
//
// Other systems and scenes get the world with getPhysWorld(ctx) — it is created on first use, so the order in which
// main.js creates systems (registry order) and the scene's createScene() (before the systems) do not matter:
//
//   import { getPhysWorld, CAT, MASK } from '../phys/phys.js';
//   const phys = getPhysWorld(ctx);          // also ctx.phys afterwards
//   phys.statics.addMeshes([...], { cat: CAT.SOLID });       // static colliders (bvhworld.js)
//   phys.terrain.setTile(tx, ty, samples, { base, scale });   // the heightfield (heightcollide.js; W-11)
//   const body = phys.addBody({ kind: 'player', x, y, z });   // a capsule (controller.js)
//   … each step before STEP_ORDER.phys: body.setMove(dx, dz); body.rolling = …; body.launch(vy) …
//
// The world steps at STEP_ORDER.phys in every mode that has a scene with actors (game, sandbox). Bench modes create
// their own world with getPhysWorld(ctx) and step it themselves (the system does not run in bench mode).
import { STEP_ORDER } from '../core/loop.js';
import { createBvhStatics } from './bvhworld.js';
import { createHeightfield } from './heightcollide.js';
import { CAT, MASK } from './math.js';
import { createWorld } from './world.js';

export { CAT, MASK };
export { createSweep } from './sweep.js';
export { createHurtbox, createCustomHurtbox, HURTBOX } from './hurtbox.js';
export { CONTROLLER, jumpVelocity, jumpGravity } from './controller.js';
export { fillHeightfield, STUB_HILLS } from './heightstub.js';

/** The physics world of this page (created on first call; stored as ctx.phys). */
export function getPhysWorld(ctx) {
  if (!ctx.phys) {
    ctx.phys = createWorld({ statics: createBvhStatics(), terrain: createHeightfield() });
  }
  return ctx.phys;
}

export const SYSTEM = {
  id: 'phys',
  order: STEP_ORDER.phys,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const world = getPhysWorld(ctx);
    if (ctx.debug?.add) ctx.debug.add('phys', () => `phys ${world.stats.avgMs.toFixed(2)} ms · ${world.bodies.length} bodies · ${world.stats.shapecasts} casts`);
    return {
      step(frame) {
        world.step(frame);
      },
      dispose() {
        if (ctx.phys === world) ctx.phys = null;
      },
    };
  },
};
