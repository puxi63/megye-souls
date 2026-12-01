// The second half of the animation step (TERV 8.1): after STEP_ORDER.phys moved the capsules, the foot IK (ground
// offsets, foot locking) runs against the final capsule positions and the poses are written to the bones — before
// STEP_ORDER.hit reads the weapon sockets. The first half (sampling, layers) is src/anim/anim.js.
import { STEP_ORDER } from '../core/loop.js';
import { getAnimWorld } from './anim.js';

export const SYSTEM = {
  id: 'animpost',
  order: STEP_ORDER.phys + 50,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const world = getAnimWorld(ctx);
    return {
      step() {
        world.post();
      },
    };
  },
};
