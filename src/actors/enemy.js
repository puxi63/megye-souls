// An enemy: an actor (actor.js) + an enemy fighter (W-06, data from src/data/enemies/<type>.js) + its AI
// (src/actors/ai/<type>.js on the shared skeleton brain.js) + a lock-on target (W-07). Made by src/actors/spawn.js.
//
//   enemy.def · enemy.brain · enemy.fighter · enemy.actor · enemy.want { vx, vz (m/s), yaw, turn, speed } · enemy.spawn
//   enemy.stepAI(frame)    STEP_ORDER.ai: the brain decides, the walk wish goes into the body (brain.applyWant)
//   enemy.stepAnim(frame)  right after: locomotion / rest pose for the animator (actions start their clips at once)
//
// Animation of the actions (onAction): attack → the row's clip (actor.js attackClipOf: authored `row` clip, else the
// placeholder swing on the upper body); flinch → additive `clips.flinch`; stance break → `clips.broken`; held by a
// critical → hit_knockdown; death → `clips.death`, the lock-on target goes, the body is removed after DESPAWN frames.
import { getAnimWorld } from '../anim/anim.js';
import { getLockOn } from '../camera/lockon.js';
import { getCombatWorld } from '../combat/combat.js';
import { enemyReactions } from '../data/frames.js';
import { applyWant, createBrain } from './ai/brain.js';
import { attackClipOf, createActor } from './actor.js';
import { hasBodyLife } from './hitlife.js';

/** Frames after death before a (finite-HP) enemy is removed (TERV 6.1: the body disappears after 6 s). */
export const DESPAWN = 360;

/** W-10b: the frame of a knockdown at which the getup clip starts (the fall and the lying before it). */
export const KNOCKDOWN_GETUP = enemyReactions.knockdown - 92;

/** The bind-pose rest clip (static types such as the dummy on its post: no breathing idle). */
export function restClip(lib) {
  if (!lib.has('rest_bind')) lib.add({ name: 'rest_bind', rig: 'humanoid27', fps: 60, frames: 2, loop: true, keys: {}, events: [] });
  return 'rest_bind';
}

/**
 * o = { def (enemy data), ai (AI module: { createAI(enemy, env) } or null → the generic brain), x, z, yaw, id, index,
 * mode (AI mode), lockable }. env: the actor world's AI environment (spawn.js).
 */
export async function createEnemy(ctx, env, o) {
  const def = o.def;
  const id = o.id || `${def.id}-${o.index ?? 0}`;
  const a = await createActor(ctx, {
    id,
    model: def.model || 'assets/characters/hero-ranger.glb',
    x: o.x,
    z: o.z,
    yaw: o.yaw ?? 0,
    kind: def.boss ? 'boss' : 'enemy',
    height: def.height ?? 1.85,
    radius: def.radius ?? 0.35,
    footIK: def.footIK ?? true,
    low: !!def.traits?.low,
    lockable: o.lockable ?? true,
    // W-15: an AI module of a non-humanoid rig brings its own animator (the crawling hand)
    animator: o.ai && o.ai.createAnimator ? (ch, actor) => o.ai.createAnimator(ctx, ch, def, actor) : null,
    body: def.static ? { immovable: true, separation: false } : null,
  });
  const combat = getCombatWorld(ctx);
  const fighter = combat.addFighter({ team: 'enemy', id, def, actor: a.actor, body: a.body });
  a.fighter = fighter;
  const lib = getAnimWorld(ctx).lib;
  const anim = a.anim;
  const clips = def.clips || {};

  const enemy = Object.assign(a, {
    kind: 'enemy',
    def,
    index: o.index ?? 0,
    opts: o,
    spawn: { x: o.x, z: o.z, yaw: o.yaw ?? 0 },
    want: { vx: 0, vz: 0, yaw: 0, turn: false, speed: 0 },
    brain: null,
    deadAt: -1,
    base: null, // the base-layer state we asked for: 'rest' | 'loco' | a clip name
    shakeDir: [0, 0],
    stepAI(frame) {
      env.frame = frame;
      enemy.brain.step(frame);
      applyWant(enemy);
      if (def.static) {
        // on its post: no knockback, no forward step — only the turning (brain.face / the attack's tracking)
        fighter.knock.f = fighter.knock.frames;
        fighter.move.x = 0;
        fighter.move.z = 0;
        a.body.setMove(0, 0);
      }
    },
    stepAnim(frame) {
      const act = fighter.act;
      if (!fighter.alive) {
        if (enemy.deadAt >= 0 && frame - enemy.deadAt >= DESPAWN) env.despawn?.(enemy);
        return;
      }
      // W-10b: a knockdown — the physical fall, lying, then the getup clip takes over from the fallen pose
      if (act.kind === 'knockdown' && act.t === KNOCKDOWN_GETUP && lib.has('getup')) {
        anim.play('getup', { blend: 12 });
        enemy.base = 'getup';
        if (anim.life) anim.life.fallRelease(14);
      }
      if (act.kind !== 'idle') return;
      if (def.static) {
        if (enemy.base !== 'rest') {
          anim.play(restClip(lib), { blend: 6 });
          enemy.base = 'rest';
        }
        return;
      }
      if (enemy.base !== 'loco') {
        anim.toLocomotion(6);
        enemy.base = 'loco';
      }
      const w = enemy.want;
      let dir = 0;
      if (w.speed > 0.05) dir = ((Math.atan2(w.vx, w.vz) - a.actor.yaw) * 180) / Math.PI;
      dir = ((((dir + 180) % 360) + 360) % 360) - 180;
      anim.locomotion(w.speed, dir, enemy.brain.state === 'combat');
    },
  });

  fighter.onHitstop = (f, frames, shakeCm, dx, dz) => {
    enemy.shakeDir[0] = dx;
    enemy.shakeDir[1] = dz;
    anim.freeze(frames, { shakeCm, shakeDir: enemy.shakeDir });
  };
  fighter.onAction = (f, act) => {
    switch (act.kind) {
      case 'attack': {
        const c = attackClipOf(lib, act, def.id);
        if (c.upper) anim.playUpper(c.name, { fade: 3 });
        else {
          anim.play(c.name);
          enemy.base = c.name;
        }
        break;
      }
      case 'flinch':
        anim.playUpper(null, { fade: 3 });
        anim.playAdditive(clips.flinch || 'hit_front', { fade: 2 });
        break;
      case 'broken':
        anim.playUpper(null, { fade: 3 });
        anim.play(clips.broken || 'hit_head', { blend: 3 });
        enemy.base = 'broken';
        break;
      case 'critted':
        anim.playUpper(null, { fade: 3 });
        anim.play('hit_knockdown', { blend: 3 });
        enemy.base = 'critted';
        break;
      case 'knockdown':
        // W-10b (TERV 4.9: a charged / jump heavy throws a weak target down): the fall starts with the blow
        // (src/actors/hitlife.js); the base holds the struck pose
        anim.playUpper(null, { fade: 3 });
        if (anim.holdPose) {
          anim.playAdditive(null);
          anim.holdPose(3);
        }
        enemy.base = 'knockdown';
        break;
      case 'dead':
        anim.playUpper(null, { fade: 3 });
        // (W-22: a type whose death is not a body falling — the wight is banished, D-11 — keeps its own death clip)
        if (hasBodyLife(enemy) && def.deathFall !== false) {
          // W-10b: the body goes limp and falls physically (src/actors/hitlife.js; the blow gives the direction)
          anim.playAdditive(null);
          anim.holdPose(4);
          enemy.fallPending = true;
        } else anim.play(clips.death || 'death', { blend: 4 });
        enemy.base = 'dead';
        enemy.deadAt = env.frame ?? 0;
        getLockOn(ctx).removeTarget(a.actor);
        env.tokens.drop(enemy);
        break;
      case 'idle':
        // the action is over: back to the base pose (stepAnim picks rest / locomotion this step)
        anim.playUpper(null, { fade: 6 });
        if (enemy.base !== 'rest' && enemy.base !== 'loco') enemy.base = null;
        break;
      default:
        break;
    }
  };

  enemy.brain = o.ai && o.ai.createAI ? o.ai.createAI(enemy, env) : createBrain(enemy, env, {});
  if (enemy.brain.state === 'idle' && o.aware) enemy.brain.state = 'combat';
  if (enemy.lockable !== false && a.actor.lockable) getLockOn(ctx).addTarget(a.actor);
  return enemy;
}
