// The animation system (TERV 8.1 step order: input → … → AI → ANIM (bones for the hitboxes) → phys → hit …).
//
// It owns the clip library of the page and steps every registered animator once per simulation step, then writes
// the poses to the three.js bones (so the combat code of the same step reads up-to-date sockets). Gameplay code
// (W-06 combat, W-08a actors) decides WHAT plays; this module only runs it:
//
//   import { getAnimWorld, HUMANOID_CLIPS } from '../anim/anim.js';
//   const aw = getAnimWorld(ctx);                       // also ctx.anim
//   await aw.ready;                                     // the default humanoid27 clips are loaded
//   const anim = aw.add(character, { actor, ground });  // character = prepareCharacter(...); actor = { x, y, z, yaw }
//   anim.locomotion(4.0, 0);  anim.play('roll_f', { blend: 2 });  anim.freeze(4);   // see animator.js
//   … in the actor step (before STEP_ORDER.phys): applyRootMotion(anim, actor, body)   (rootmotion.js)
//   … after STEP_ORDER.phys the actor's x / y / z / yaw must be the capsule's (the foot IK reads them there).
// Two systems: this one (STEP_ORDER.anim: sampling) and src/anim/animpost.js (after the physics: foot IK + bones).
//
// W-10c (K-42): the slow motion of a kill blow (src/core/loop.js setTimeScale) takes fewer steps per second; the
// bones would then hop from step to step. While world.interp is on, every apply() also snapshots the written bone
// rotations (previous / current) and render(alpha) writes their normalized lerp, so the slow motion stays smooth.
// Only the humanoid animators (a `_boneList`) are interpolated; the buffers are made once per character.
//
// ?animdemo=<n> (sandbox / game, development only): n hero characters walking a circle, for eyeballing and for the
// per-character cost (qa/anim/perf.mjs). The demo never runs unless asked for.
import { STEP_ORDER } from '../core/loop.js';
import { createAnimator } from './animator.js';
import { createClipLibrary } from './clip.js';
import { createFootIK, physGround } from './ik.js';
import { createRig } from './rig.js';

export { createAnimator, BLEND, LOCO_DEFAULT } from './animator.js';
export { createClipLibrary, compileClip, mirrorClipJson, sampleClip, sampleRoot, validateClip } from './clip.js';
export { applyRootMotion, magnetScale, toLocalXZ, toWorldXZ } from './rootmotion.js';
export { checkClipEvents, expectedEvents, lintPoseHolds, EVENT_TYPES } from './events.js';
export { createFootIK, lookAt, physGround, twoBoneIK } from './ik.js';
export { createRig, BONES, BONE } from './rig.js';

/**
 * The humanoid27 clip FILES of W-04 (locomotion, defence, reactions); the W-08+ items load their own in addition.
 * strafe_l and turn_l declare mirrored twins, so the library also has strafe_r and turn_r.
 */
export const HUMANOID_CLIPS = Object.freeze([
  'idle', 'walk', 'jog', 'sprint', 'strafe_l', 'strafe_b', 'turn_l',
  'jump_start', 'jump_air', 'fall', 'land', 'roll_f', 'backstep',
  'hit_front', 'hit_head', 'hit_knockdown', 'death', 'getup',
]);

/** The animation world of this page (created on first call; stored as ctx.anim). */
export function getAnimWorld(ctx) {
  if (ctx.anim) return ctx.anim;
  const lib = createClipLibrary();
  const entries = [];
  const stats = { avgMs: 0, lastMs: 0, stepMs: 0, characters: 0, n: 0 };
  // W-10c: the bone snapshots for the slow-motion interpolation
  const snap = (e) => {
    const list = e.anim._boneList;
    if (!list) return;
    const n = list.length;
    if (!e.cur) {
      e.cur = new Float32Array(n * 4 + 3);
      e.prev = new Float32Array(n * 4 + 3);
      e.snaps = 0;
    }
    e.prev.set(e.cur);
    const c = e.cur;
    for (let b = 1; b < n; b++) {
      const q = list[b].quaternion;
      c[b * 4] = q.x;
      c[b * 4 + 1] = q.y;
      c[b * 4 + 2] = q.z;
      c[b * 4 + 3] = q.w;
    }
    const hp = list[1].position;
    c[n * 4] = hp.x;
    c[n * 4 + 1] = hp.y;
    c[n * 4 + 2] = hp.z;
    e.snaps++;
  };
  const world = {
    lib,
    entries,
    stats,
    /** W-10c: interpolate the bones between steps (slow motion); the hit-feel director sets it via setInterp(). */
    interp: false,
    setInterp(on) {
      if (on && !world.interp) for (let i = 0; i < entries.length; i++) entries[i].snaps = 0;
      world.interp = !!on;
    },
    /** Render frame: while `interp`, the bones between the last two steps (alpha 0 = previous, 1 = latest). */
    render(alpha) {
      if (!world.interp) return;
      const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const list = e.anim._boneList;
        if (!list || !e.cur || e.snaps < 2) continue;
        const P = e.prev;
        const C = e.cur;
        const n = list.length;
        for (let b = 1; b < n; b++) {
          const o = b * 4;
          let px = P[o];
          let py = P[o + 1];
          let pz = P[o + 2];
          let pw = P[o + 3];
          // the short way round
          if (px * C[o] + py * C[o + 1] + pz * C[o + 2] + pw * C[o + 3] < 0) {
            px = -px;
            py = -py;
            pz = -pz;
            pw = -pw;
          }
          const x = px + (C[o] - px) * a;
          const y = py + (C[o + 1] - py) * a;
          const z = pz + (C[o + 2] - pz) * a;
          const w = pw + (C[o + 3] - pw) * a;
          const l = Math.hypot(x, y, z, w) || 1;
          list[b].quaternion.set(x / l, y / l, z / l, w / l);
        }
        const o = n * 4;
        list[1].position.set(P[o] + (C[o] - P[o]) * a, P[o + 1] + (C[o + 1] - P[o + 1]) * a, P[o + 2] + (C[o + 2] - P[o + 2]) * a);
      }
    },
    ready: null,
    /**
     * Registers a character: returns its animator. opts: actor { x, y, z, yaw } (world), ground (x, z, yFrom, out),
     * animator (W-15: a factory (character, actor) → an animator of another rig — the crawling hand's 16 bones — with
     * step(), finishIK(), apply(bones) and the animator calls the actors make; its footIK / deferIK are its own).
     */
    add(character, { actor = null, ground = null, footIK = true, animator = null } = {}) {
      if (animator) {
        const custom = animator(character, actor);
        entries.push({ character, anim: custom, actor });
        stats.characters = entries.length;
        return custom;
      }
      const rig = createRig(character.bones);
      const anim = createAnimator({ rig, lib });
      const e = { character, anim, actor };
      if (footIK && actor) {
        const g = ground || (ctx.phys ? physGround(ctx.phys) : null);
        if (g) anim.footIK = { ik: createFootIK(), actor, ground: g };
      }
      entries.push(e);
      stats.characters = entries.length;
      return anim;
    },
    remove(anim) {
      const i = entries.findIndex((e) => e.anim === anim);
      if (i >= 0) entries.splice(i, 1);
      stats.characters = entries.length;
    },
    /** STEP_ORDER.anim: sampling, layers, procedural layers (the IK waits for the capsule: post()). */
    step() {
      const t0 = performance.now();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        e.anim.deferIK = !!e.anim.footIK;
        e.anim.step();
        if (!e.anim.deferIK) {
          e.anim.apply(e.character.bones);
          if (world.interp) snap(e);
        }
      }
      stats.stepMs = performance.now() - t0;
    },
    /** After STEP_ORDER.phys (animpost.js): foot IK against the moved capsule, then the bones are written. */
    post() {
      const t0 = performance.now();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e.anim.deferIK) continue;
        e.anim.finishIK();
        e.anim.apply(e.character.bones);
        if (world.interp) snap(e);
      }
      const ms = stats.stepMs + (performance.now() - t0);
      stats.lastMs = ms;
      stats.n++;
      stats.avgMs += (ms - stats.avgMs) / Math.min(stats.n, 120);
    },
  };
  world.ready = lib.load(HUMANOID_CLIPS, assetBase(ctx)).catch((err) => {
    console.warn('anim: clip load failed', err);
    throw err;
  });
  ctx.anim = world;
  return world;
}

function assetBase(ctx) {
  return ctx.assetBase || 'assets/anims/humanoid27/';
}

export const SYSTEM = {
  id: 'anim',
  order: STEP_ORDER.anim,
  modes: ['game', 'sandbox'],
  async create(ctx) {
    const world = getAnimWorld(ctx);
    await world.ready;
    if (ctx.debug?.add) ctx.debug.add('anim', () => `anim ${world.stats.avgMs.toFixed(2)} ms · ${world.entries.length} chars`);
    const n = +(ctx.params?.get('animdemo') || 0);
    const demo = n > 0 ? await createDemo(ctx, world, n) : null;
    return {
      step(frame) {
        if (demo) demo.beforeAnim(frame);
        world.step(frame);
        if (demo) demo.afterAnim(frame);
      },
      render(alpha) {
        world.render(alpha);
        if (demo) demo.render();
      },
      dispose() {
        if (ctx.anim === world) ctx.anim = null;
      },
    };
  },
};

/** ?animdemo=n: n heroes on a circle, walking / jogging / sprinting / rolling in turn (development aid). */
async function createDemo(ctx, world, n) {
  const { createCharacterMaterial, prepareCharacter } = await import('../render/shaders/character.glsl.js');
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const { applyRootMotion } = await import('./rootmotion.js');
  const gltf = await ctx.assets.glb('assets/characters/hero-ranger.glb');
  const flat = (x, z, yFrom, out) => {
    out.y = 0;
    out.nx = 0;
    out.ny = 1;
    out.nz = 0;
    return true;
  };
  const chars = [];
  for (let i = 0; i < n; i++) {
    const root = clone(gltf.scene);
    const ch = prepareCharacter(root, { material: createCharacterMaterial(), quality: 'medium', castShadow: false });
    ctx.scene.add(root);
    const a0 = (i / n) * Math.PI * 2;
    const actor = { x: Math.cos(a0) * 3, y: 0, z: Math.sin(a0) * 3, yaw: a0 + Math.PI, a: a0 };
    const anim = world.add(ch, { actor, ground: flat });
    anim.toLocomotion(0);
    chars.push({ ch, root, actor, anim, i });
  }
  const W = new Float64Array(2);
  return {
    chars,
    beforeAnim(frame) {
      for (const c of chars) {
        const phase = Math.floor((frame + c.i * 97) / 240) % 4;
        const speed = [1.7, 4.0, 6.0, 0][phase];
        if (phase === 3 && c.anim.state.kind === 'loco' && (frame + c.i * 97) % 240 === 0) c.anim.play('roll_f', { blend: 2 });
        if (c.anim.state.kind === 'clip' && c.anim.state.t >= c.anim.state.frames) c.anim.toLocomotion(6);
        c.anim.locomotion(phase === 3 ? 0 : speed, 0);
        c.speed = phase === 3 ? 0 : speed;
      }
    },
    afterAnim() {
      for (const c of chars) {
        const A = c.actor;
        // walk the circle of radius 3 m: turn rate = v / r
        const v = c.anim.state.kind === 'loco' ? c.speed : 0;
        A.yaw += v / 60 / 3;
        W[0] = Math.sin(A.yaw) * (v / 60);
        W[1] = Math.cos(A.yaw) * (v / 60);
        applyRootMotion(c.anim, A, null, W[0], W[1]);
      }
    },
    render() {
      for (const c of chars) {
        c.root.position.set(c.actor.x, c.actor.y, c.actor.z);
        c.root.rotation.y = c.actor.yaw;
      }
    },
  };
}
