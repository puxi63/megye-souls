// The combat system (TERV 4, 8.1 combat/): the world of fighters and the step at STEP_ORDER.actions (300).
//
//   import { getCombatWorld } from '../combat/combat.js';
//   const combat = getCombatWorld(ctx);                  // ctx.combat, created on first use
//   const hero = combat.addFighter({ team: 'player', player: 0, actor, body });          // the hero (RANGER defaults)
//   const foe = combat.addFighter({ team: 'enemy', actor, body, def: enemyData });       // an enemy (src/data/enemies)
//   startAttack(foe, foe.def.attacks.slash, { name: 'slash', frame, target: hero })     // enemy AI (actions.js)
//
// Step order: input (100) → lock-on (250) → THIS (300: the player's actions, every fighter's timeline, movement into
// fighter.move / body.setMove) → AI (400: enemy decisions, startAttack) → anim (500) → phys (600) → resolve.js (700:
// sweeps, damage, stance, hitstop) → hit.js (900: trauma, rumble, feel events) → camera (950).
// Registration until the conductor regenerates the registry: ?extra=combat/combat.js,combat/resolve.js,combat/hit.js
//
// Dependencies are injected (node tests use fakes): intent + buffer (W-02 ctx.input), lock-on target (W-07 getTarget),
// camera yaw (W-07 rig, or ctx.camera), physics (W-05: bodies, wallCatch, lineOfSight, jump).
import { STEP_ORDER } from '../core/loop.js';
import { magnetScale } from '../anim/rootmotion.js';
import { getTarget } from '../camera/lockon.js';
import { CLASSES, criticals, lowTarget, stepping } from '../data/frames.js';
import { jumpVelocity } from '../phys/controller.js';
import { createFighter, isInvulnerable, phaseOf, stepFighter } from './actions.js';
import { createPlayerController } from './controller.js';
import { findCrit } from './crit.js';
import { regenStep } from './poise.js';
import { createResolver } from './resolve.js';
import { createSpells } from './spells.js';
import { createThrows } from './throw.js';
import { createBow } from './bow.js'; // W-17e
import { createAmbush } from './ambush.js';
import { createFocus } from './focus.js';
import { createDishes } from './dishes.js';
import { createStealth } from './stealth-arts.js';
import { BELT_USES } from '../data/recipes.js'; // (W-59: the dishes + the drinks)
import { createStatus } from './status.js';
import { isLow } from './traits.js';
import { torchLit, torchPlace } from './weapons.js';

/** W-34d (GY-11): the slow flask — 70 % of the max HP over 6 s. */
const SLOW_FLASK = Object.freeze({ frac: 0.7, frames: 360 });

/**
 * @param {object} o
 * @param {object} o.bus                         the event bus (core/events.js)
 * @param {() => object} [o.getPhys]             the physics world (wallCatch, lineOfSight, bodies) or null
 * @param {(p: number) => object} [o.getIntent]  the intent of player p (W-02; intent.buffer = its input buffer)
 * @param {(p: number) => object} [o.getLockTarget]  the lock-on target of player p (W-07 getTarget) or null
 * @param {(p: number) => number} [o.getCameraYaw]   camera yaw for camera-relative movement (moveToWorld convention)
 * @param {(p: number, fn: () => number) => void} [o.setStaminaQuery]   W-02: no buffering at 0 stamina
 */
export function createCombatWorld({ bus, getPhys = () => null, getIntent = () => null, getLockTarget = () => null, getCameraYaw = () => 0, setStaminaQuery = null, getFog = () => 0, getWarmth = () => false }) {
  const fighters = [];
  const players = [];
  const byActor = new Map();
  const PH = { frame: 0, id: null, team: null, player: -1, kind: null, name: null, phase: null, r: 0, t: 0, extra: null };
  const stats = { steps: 0, ms: 0, avgMs: 0, maxMs: 0 };
  const geomTmp = { reach: 0 };

  const world = {
    fighters,
    players,
    bus,
    frame: 0,
    stats,
    getPhys,
    getIntent,
    getCameraYaw,

    /** Creates and registers a fighter (actions.js createFighter options). */
    addFighter(opts) {
      const f = createFighter({ ...opts, world });
      world.add(f);
      return f;
    },
    add(f) {
      f.world = world;
      fighters.push(f);
      if (f.team === 'player') {
        players.push(f);
        if (setStaminaQuery && f.stamina) setStaminaQuery(f.player, () => f.stamina.value);
      }
      byActor.set(f.actor, f);
      return f;
    },
    remove(f) {
      const i = fighters.indexOf(f);
      if (i >= 0) fighters.splice(i, 1);
      const j = players.indexOf(f);
      if (j >= 0) players.splice(j, 1);
      byActor.delete(f.actor);
    },
    /** The fighter of an actor / lock-on target (or the fighter itself). */
    fighterOf(x) {
      if (!x) return null;
      if (x.act && x.clock) return x;
      return byActor.get(x) || x.fighter || null;
    },
    /** The input buffer of a player fighter (W-02), or the fighter's own (node tests). */
    bufferOf(f) {
      if (f.team !== 'player') return null;
      if (f.buffer) return f.buffer;
      const it = getIntent(f.player);
      return it ? it.buffer : null;
    },
    emit(type, payload) {
      bus.emit(type, payload);
    },
    /** 'combat:phase' — one reused payload object (copy what you keep). */
    emitPhase(f, phase, extra = null) {
      const a = f.act;
      PH.frame = world.frame;
      PH.id = f.id;
      PH.team = f.team;
      PH.player = f.player;
      PH.kind = a.kind;
      PH.name = a.name;
      PH.phase = phase;
      PH.r = a.r;
      PH.t = a.t;
      PH.extra = extra;
      bus.emit('combat:phase', PH);
    },
    emitHit(e) {
      bus.emit('combat:hit', e);
    },
    classOf(weapon) {
      return weapon ? CLASSES[weapon.class] || null : null;
    },
    /** The target the fighter's attacks turn to: the player's lock-on target, an enemy's AI target. */
    lockTargetOf(f) {
      if (f.team !== 'player') return f.aiTarget || null;
      const t = getLockTarget(f.player);
      if (!t) return null;
      return world.fighterOf(t) || t;
    },
    /** JK-13: is the low-target extension on for an attack starting now? */
    lowExtFor(f) {
      const t = world.lockTargetOf(f);
      if (t) return isLow(t);
      let best = null;
      let bd = lowTarget.nearestRange;
      for (let i = 0; i < fighters.length; i++) {
        const e = fighters[i];
        if (e.team === f.team || !e.alive) continue;
        const d = Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z);
        if (d <= bd) {
          bd = d;
          best = e;
        }
      }
      return best ? isLow(best) : false;
    },
    /** TERV 4.1/9: the forward-step scale of an attack (the magnet, while locked on / tracking a target). */
    magnetFor(f, a) {
      const tgt = a.target;
      if (!tgt || a.stepDist <= 0) return 1;
      const ta = tgt.actor || tgt;
      const dist = Math.hypot(ta.x - f.actor.x, ta.z - f.actor.z);
      if (f.team === 'player' && a.weapon) geomTmp.reach = (a.row.reach ?? a.weapon.reach) * f.reachScale;
      else geomTmp.reach = a.row.reach ?? 2.0;
      return magnetScale({ step: a.stepDist, reach: geomTmp.reach, dist, radius: tgt.radius ?? 0.35, min: stepping.magnetMin, max: f.team === 'player' ? stepping.magnetMax : stepping.magnetMaxEnemy });
    },
    /** Jump take-off (phys body launch; without a body the jump is a timed air phase). */
    launch(f) {
      if (f.body && f.body.launch) f.body.launch(jumpVelocity());
    },
    /** Item effect frame (flask f20: +45 % HP, one charge). */
    itemEffect(f, name, frame) {
      if (name === 'flask' && f.flask > 0) {
        f.flask--;
        // W-34d (GY-11 "Lassú gyógyulás"): 70 % over 6 s instead (nothing at once; a hit halves the rest — resolve.js)
        if (f.mods && f.mods.slowFlask) {
          const total = SLOW_FLASK.frac * f.hpMax;
          const sh = f.slowHeal || (f.slowHeal = { perFrame: 0, until: 0 });
          sh.perFrame = total / SLOW_FLASK.frames;
          sh.until = frame + SLOW_FLASK.frames;
          bus.emit('combat:heal', { frame, id: f.id, player: f.player, item: name, amount: total, over: SLOW_FLASK.frames, charges: f.flask });
          return;
        }
        const heal = (f.def.flask?.heal ?? 0.45) * f.hpMax;
        f.hp = Math.min(f.hpMax, f.hp + heal);
        bus.emit('combat:heal', { frame, id: f.id, player: f.player, item: name, amount: heal, charges: f.flask });
      } else if (BELT_USES[name]) {
        // W-34h: a campfire dish at the belt (combat/dishes.js); the save's count goes down through the progression
        if (world.dishes.use(f, name, frame)) f.spendItem?.(name, 1);
      } else if (name !== 'flask' && f.onItemEffect) f.onItemEffect(name, frame); // W-19: athelas & co. (src/progression)
    },
    findCrit(f) {
      return findCrit(f, fighters);
    },

    /** STEP_ORDER.actions: every fighter's timeline, the players' commands, movement, stamina, regeneration. */
    step(frame) {
      const t0 = performance.now();
      world.frame = frame;
      for (let i = 0; i < players.length; i++) ctl.pre(players[i], frame);
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        stepFighter(f, frame, f.team === 'player' ? ctl : null);
      }
      for (let i = 0; i < players.length; i++) {
        ctl.step(players[i], frame);
        burnTorch(players[i], frame);
      }
      // W-34a: hiding (the cover under each hero, crouched and still → hidden; combat/ambush.js)
      world.ambush.step(frame);
      // W-34h: the stealth arts, the smoke clouds, the dishes' effects (before the stamina steps: their factors)
      world.stealth.step(frame);
      world.dishes.step(frame);
      // W-22: the cold / sleep meters (TERV 4.7) and their frozen / asleep locks
      world.status.step(frame);
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        // W-34d: TU-13 the regeneration +4 %, KO-14 +15 % crouched in tall grass; GY-11's slow flask heal
        if (f.mods) {
          const Mo = f.mods;
          if (f.stamina && (Mo.staminaRegenPct || Mo.grassRegenPct)) f.stamina.factor *= 1 + (Mo.staminaRegenPct + (f.cover === 'grass' && f.crouch && f.crouch.on ? Mo.grassRegenPct : 0)) / 100;
          const sh = f.slowHeal;
          if (sh && frame < sh.until && f.alive) f.hp = Math.min(f.hpMax, f.hp + sh.perFrame);
        }
        // W-34g: Elendil's cry — the hero's stamina regeneration +30 % for its 8 s
        if (f.cryBuff && frame < f.cryBuff.until && f.stamina) f.stamina.factor *= 1 + f.cryBuff.regenPct / 100;
        if (f.stamina) f.stamina.step();
        regenStep(f, frame);
        if (f.body) {
          if (f.driveBody) f.body.setMove(f.move.x, f.move.z);
        } else if (f.driveBody) {
          f.actor.x += f.move.x;
          f.actor.z += f.move.z;
        }
      }
      const ms = performance.now() - t0;
      stats.steps++;
      stats.ms = ms;
      stats.avgMs = stats.avgMs ? stats.avgMs * 0.95 + ms * 0.05 : ms;
      if (ms > stats.maxMs) stats.maxMs = ms;
    },
    /** STEP_ORDER.hit: resolve.js. */
    resolve(frame) {
      world.resolver.step(frame);
    },
    phaseOf,
    isInvulnerable,
    criticals,
  };
  /**
   * K-23 / W-17c: the torch burns down (in the hand or on the belt) while it is alight — `torchFuel` seconds (null =
   * endless: the sandbox without the progression); at 0 it goes dark ('combat:torchOut', reason 'fuel'): the
   * tinderbox relights it with a full fuel (actions.js startRelight), a fire refuels it (src/progression).
   */
  function burnTorch(f, frame) {
    if (f.torchFuel == null || f.torchFuel <= 0 || !torchLit(f) || torchPlace(f) === 'none') return;
    // (W-34d NY-03 / NY-08: the torch burns +15 % / +50 % longer — it drains slower)
    // (W-42: the Shire's rain burns it 1.5× faster — `torchBurnMul`; it never puts it out)
    f.torchFuel = Math.max(0, f.torchFuel - (f.mods && f.mods.torchFuelPct ? 1 / 60 / (1 + f.mods.torchFuelPct / 100) : 1 / 60) * (f.torchBurnMul ?? 1));
    if (f.torchFuel === 0) bus.emit('combat:torchOut', { frame, id: f.id, player: f.player, reason: 'fuel' });
  }
  const ctl = createPlayerController(world);
  world.controller = ctl;
  world.resolver = createResolver(world);
  world.spells = createSpells(world); // W-17d: the spells' releases run in the hit step (resolve.js)
  world.status = createStatus(world, { getFog, getWarmth }); // W-22: the hero's cold / sleep meters (status.js)
  world.throws = createThrows(world); // W-34a: the throw slot's projectiles (throw.js; stepped in the hit step)
  world.bow = createBow(world); // W-17e: the bow's aim, shots and arrows (bow.js; the arrows stepped in the hit step)
  world.ambush = createAmbush(world); // W-34a: hiding and the ambush (ambush.js)
  world.focus = createFocus(world); // W-34f: the focus, the empowered arts / invocations, the finishers (focus.js)
  world.stealth = createStealth(world); // W-34h: the stealth arts, the smoke clouds (stealth-arts.js)
  world.dishes = createDishes(world); // W-34h: the campfire dishes at the belt (dishes.js)
  return world;
}

/** The camera yaw (moveToWorld convention: 0 looks along −z) of a THREE camera. */
function yawOfCamera(cam) {
  const q = cam.quaternion;
  const fx = -2 * (q.x * q.z + q.w * q.y);
  const fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  return Math.atan2(-fx, -fz);
}

/** The combat world of this page (ctx.combat), created on first use. */
export function getCombatWorld(ctx) {
  if (!ctx.combat) {
    ctx.combat = createCombatWorld({
      bus: ctx.bus,
      getPhys: () => ctx.phys || null,
      getIntent: (p) => (ctx.input ? ctx.input.intent(p) : null),
      getLockTarget: (p) => getTarget(ctx, p),
      getCameraYaw: (p) => (ctx.cameraRig && ctx.cameraRig.subject && p === 0 ? ctx.cameraRig.yaw : ctx.camera ? yawOfCamera(ctx.camera) : 0),
      setStaminaQuery: (p, fn) => ctx.input?.setStaminaQuery(p, fn),
      // W-22 (TERV 4.7): the fog of the misty states builds cold; a lit fire (not a torch) within 4 m warms
      getFog: () => fogOf(ctx),
      getWarmth: (f) => warmAt(ctx, f.actor.x, f.actor.y, f.actor.z),
    });
    // W-22: the status row of the HUD (browser only; the module adds itself to #hud .status when there is a HUD)
    if (typeof document !== 'undefined' && ctx.params?.get('hud') !== '0') {
      import('../fx/status-hud.js').then((m) => m.attachStatusHud(ctx)).catch((err) => console.warn('status hud', err));
    }
  }
  return ctx.combat;
}

/** W-22: how misty it is (0..1): the misty afternoon's weight + the Z11 misty evening (src/world/time.js). */
export function fogOf(ctx) {
  if (ctx.fogOverride != null) return ctx.fogOverride; // QA / the sandbox's `&fog=1` (src/actors/ai/wight.js)
  const t = ctx.atmos?.time;
  if (!t) return 0;
  return Math.min(1, (t.weights?.mist ?? 0) + (t.local?.valleyEvening ?? 0));
}

/** W-22: a lit fire (a campfire / the hearth, not a torch) within 4 m (TERV 4.7: cold −15 / s). */
export function warmAt(ctx, x, y, z, r = 4) {
  const list = ctx.atmos?.fires?.fires;
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (!f.lit || f.kind === 'torch') continue;
    if (Math.hypot(f.x - x, f.z - z) <= r && Math.abs(f.y - y) < 3) return true;
  }
  return false;
}

export const SYSTEM = {
  id: 'combat',
  order: STEP_ORDER.actions,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const world = getCombatWorld(ctx);
    if (ctx.debug?.add) {
      ctx.debug.add('combat', () => {
        const f = world.players[0];
        if (!f) return `combat ${world.stats.avgMs.toFixed(3)} ms`;
        const a = f.act;
        return `${phaseOf(f)} ${a.name || ''} r${a.r} t${a.t} st ${f.stamina.value.toFixed(0)} hp ${f.hp.toFixed(0)} · ${(world.stats.avgMs + world.resolver.stats.avgMs).toFixed(3)} ms`;
      });
    }
    return {
      step(frame) {
        world.step(frame);
      },
      dispose() {
        if (ctx.combat === world) ctx.combat = null;
      },
    };
  },
};
