// The actor world of a mode (ctx.actors): the hero, the enemies, the attack tokens, the AI environment, and the one
// step that runs the AI and the animation choices (STEP_ORDER.ai = 400: after the player's actions at 300, before the
// animation sampling at 500). The sandbox (src/sandbox/arena.js) and later the areas (W-20) spawn through it.
//
//   const W = getActorWorld(ctx, { seed });
//   await W.spawnHero({ x, z, yaw });
//   await W.spawnEnemy('dummy', { x, z, yaw, mode })      // any REGISTERED enemy type: src/data/enemies/<type>.js
//   await W.spawnEnemy(defObject, { … })                   //   (+ its AI src/actors/ai/<def.ai | type>.js), or a def
//   W.step(frame) · W.render(alpha) · W.despawn(enemy) · W.enemies · W.hero · W.tokens
//
// Enemy types are found in the registry (`ctx.registry.enemies`, `ctx.registry.ai`, generated from the folders, JK-31);
// a type the generated registry does not list yet is imported directly by its file name (so `&enemy=<type>` works for a
// new type before the conductor regenerates the registry). A type without an AI module gets the generic brain.
import { getLockOn } from '../camera/lockon.js';
import { getCombatWorld } from '../combat/combat.js';
import { createRng } from '../core/rng.js';
import { getPhysWorld } from '../phys/phys.js';
import { createTokens } from './ai/tokens.js';
import { createEnemy } from './enemy.js';
import { createHitLifeDriver } from './hitlife.js';
import { createPlayer } from './player.js';
import { createScheduler } from './scheduler.js';

const TYPE_RE = /^[a-z0-9_-]+$/i;

/** Loads an enemy type: { def, ai } (ai: the AI module or null). */
export async function loadEnemyType(ctx, type) {
  if (!TYPE_RE.test(type)) throw new Error(`enemy type "${type}": bad name`);
  const reg = ctx.registry || {};
  const dataMod = reg.enemies?.[type] ? await reg.enemies[type]() : await import(`../data/enemies/${type}.js`);
  const def = dataMod.default ?? dataMod.enemy ?? dataMod.ENEMY;
  if (!def) throw new Error(`enemy type "${type}": src/data/enemies/${type}.js has no default export`);
  const aiName = def.ai || type;
  let ai = null;
  if (reg.ai?.[aiName]) ai = await reg.ai[aiName]();
  else {
    try {
      ai = await import(`./ai/${aiName}.js`);
    } catch {
      ai = null; // the generic brain
    }
  }
  return { def, ai };
}

/** The registered enemy types (the generated registry), for the sandbox's help text. */
export function enemyTypes(ctx) {
  return Object.keys(ctx.registry?.enemies || {});
}

export function getActorWorld(ctx, { seed = 1 } = {}) {
  if (ctx.actors) return ctx.actors;
  const combat = getCombatWorld(ctx);
  const phys = getPhysWorld(ctx);
  const rng = createRng(seed);
  const tokens = createTokens({ rng: rng.fork() });
  const enemies = [];
  const all = [];
  const byFighter = new Map();
  const CAM = { x: 0, y: 0, z: 0 };
  const stats = { ms: 0, avgMs: 0, steps: 0 };
  let staminaHooked = false;

  const env = {
    phys,
    tokens,
    rng,
    frame: 0,
    heroes: () => combat.players,
    enemies: () => enemies,
    zoneAt: (x, y, z) => (ctx.cameraRig ? ctx.cameraRig.zones.query(x, y, z) : null),
    cameraYaw: () => (ctx.cameraRig && ctx.cameraRig.subject ? ctx.cameraRig.yaw : null),
    alertAround(src, r, frame) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e === src || !e.brain) continue;
        if (Math.hypot(e.actor.x - src.actor.x, e.actor.z - src.actor.z) <= r) e.brain.alert(frame, true);
      }
    },
    despawn: (e) => world.despawn(e),
    // W-34h: the smoke clouds cut the brains' sight lines (src/combat/stealth-arts.js); the brains' own events (ai:lure)
    smokeBlocks: (ax, ay, az, bx, by, bz) => (combat.stealth ? combat.stealth.smokeBlocks(ax, ay, az, bx, by, bz) : false),
    emit: (type, e) => ctx.bus.emit(type, e),
  };

  const world = {
    ctx,
    env,
    tokens,
    rng,
    enemies,
    all,
    hero: null,
    stats,
    seed,
    async spawnHero(opts = {}) {
      const h = await createPlayer(ctx, env, opts);
      world.hero = h;
      all.push(h);
      byFighter.set(h.fighter, h);
      h.fighter.owner = h;
      return h;
    },
    /** Spawns an enemy by registered type name or by a data object (QA test types). */
    async spawnEnemy(type, opts = {}) {
      const { def, ai } = typeof type === 'string' ? await loadEnemyType(ctx, type) : { def: type, ai: opts.ai || null };
      const index = enemies.length;
      const e = await createEnemy(ctx, env, { ...opts, def, ai, index, id: opts.id || `${def.id}-${index + 1}` });
      e.rng = rng.fork();
      enemies.push(e);
      all.push(e);
      byFighter.set(e.fighter, e);
      e.fighter.owner = e;
      return e;
    },
    despawn(e) {
      const i = enemies.indexOf(e);
      if (i < 0) return;
      enemies.splice(i, 1);
      all.splice(all.indexOf(e), 1);
      byFighter.delete(e.fighter);
      tokens.drop(e);
      combat.remove(e.fighter);
      getLockOn(ctx).removeTarget(e.actor);
      e.dispose();
    },
    handleOf: (fighter) => byFighter.get(fighter) || null,
    /** STEP_ORDER.ai: every enemy's AI, then every actor's animation choice, then the render history. */
    step(frame) {
      const t0 = performance.now();
      env.frame = frame;
      if (!staminaHooked && ctx.input && world.hero) {
        // the hero was spawned before W-02 existed (scenes come before systems): the 0-stamina buffer rule
        ctx.input.setStaminaQuery(0, () => world.hero.fighter.stamina.value);
        staminaHooked = true;
      }
      // W-57: the active tiers (src/actors/scheduler.js) — an unaware B / C enemy thinks at 15 / 2 Hz
      scheduler.classify(frame);
      for (let i = 0; i < enemies.length; i++) if (scheduler.aiDue(enemies[i], frame)) enemies[i].stepAI(frame);
      if (world.hero) world.hero.stepAnim(frame);
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        e.stepAnim(frame);
        if (i >= enemies.length || enemies[i] !== e) i--; // despawned in stepAnim
      }
      // W-10b: a death without a blow (scripted) still falls; the fall events go to the FX
      for (let i = 0; i < enemies.length; i++) if (enemies[i].fallPending) hitLife.startFall(enemies[i], 0, 0, 'light');
      hitLife.step(frame);
      for (let i = 0; i < all.length; i++) all[i].snapshot();
      const ms = performance.now() - t0;
      stats.ms = ms;
      stats.steps++;
      stats.avgMs = stats.avgMs ? stats.avgMs * 0.95 + ms * 0.05 : ms;
    },
    /** Render frame: interpolated transforms, LOD, flash, the hero's camera fade. */
    render(alpha) {
      const cam = ctx.camera;
      CAM.x = cam.position.x;
      CAM.y = cam.position.y;
      CAM.z = cam.position.z;
      const h = world.hero;
      if (h) h.dither = 1 - (h.subject.camFade ?? 1);
      scheduler.render(cam);
      for (let i = 0; i < all.length; i++) all[i].render(alpha, CAM);
    },
  };

  // hits: the victim's flash, the AI's reaction hook
  ctx.bus.on('combat:hit', (e) => {
    const v = byFighter.get(e.victim);
    if (v) {
      // (W-17b: a blow on the hero's raised guard / parry does not flash the body — the shield took it)
      if (e.guard !== 'block' && e.guard !== 'parry') v.hitFlash();
      if (v.brain) v.brain.onHit(e);
    }
  });
  // W-34h: a noise (the decoy stone's landing, a standing herb pick — 'combat:noise' { x, z, r }): the lure of the brains
  ctx.bus.on('combat:noise', (e) => {
    for (let i = 0; i < enemies.length; i++) enemies[i].brain?.onNoise?.(e, env.frame);
  });
  // W-10b: the body life of every landed hit (jolt, stumble, the physical fall)
  const hitLife = createHitLifeDriver(ctx, world);
  world.hitLife = hitLife;
  // W-57: the active-tier scheduler (TERV-2b 4.8; `?tiers=0` = every enemy tier A, the old behaviour)
  const scheduler = createScheduler(ctx, world);
  world.scheduler = scheduler;
  ctx.actors = world;
  return world;
}
