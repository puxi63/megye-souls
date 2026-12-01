// W-41a: the farm the dogs guard (TERV-2 5.1 Ú-1, M11 — the real farm area is W-40e; the proto Shire wires a stand-in
// through `&dogs=1`, proto/shire/farmdogs.js). One farm = one dog group (a token group: at most 2 dogs bite at once),
// one boundary, one gate, the provocation and the ESCORT script.
//
//   const farm = defineFarm(ctx, cfg)   cfg = { id, bounds: { cx, cz, hx, hz, yaw } (a rectangle) | { cx, cz, r },
//                                       gate: { x, z, yaw } (OUTSIDE: where an escorted hero stands, facing out),
//                                       gateIn: { x, z } (inside: where the dogs sit afterwards), farmer: { x, z } (where
//                                       a beaten dog runs), field / barn: rectangles (the mushroom patch, the barn),
//                                       wind: { x, z } (blowing towards), rule: 'guard' | 'trespass', isNight(),
//                                       onEscort({ hero, lost }), onAngry({ dog, hero }) }
//   joinFarm(enemy)                     the dog's farm: enemy.opts.farm (an id of a defined farm or a cfg), else a
//                                       default farm round its spawn (the sandbox)
//   farm.inside(x, z, margin) · inField · inBarn · provoke(reason, hero, frame) · hostileTo(hero, frame)
//   farm.step(frame) (once per frame, the dogs call it) · farm.startEscort(hero, frame) · farm.stats · farm.dogs
//
// Provocation (TERV-2 5.1 "Kiváltó"):
//   theft     a mushroom picked on the farm ('herb:gather' of a herb with `theft: 'maggot'` — src/data/herbs.js — while
//             the hero is inside the boundary, or a 'farm:theft' event from the area) — remembered `FARM.thiefMemory`
//   barn      stepping into the barn at night
//   weapon    an attack (a blow, not a throw) inside the boundary ("fegyverrántás a tanyán belül" [értelmezés: the
//             game has no sheathing — swinging it is the drawing])
//   attack    hitting a dog (always)
//   trespass  the proto's / a test's `rule: 'trespass'`: simply being inside
//   KO-12 "Állat-tudás" (the hero's `mods.dogsCalm`): the dogs do not rush him unless he steals (theft / attack only).
// The hostility ends when the hero has stayed OUTSIDE the boundary (+ its margin) for `FARM.outsideClear` frames ("herded
// off": 'farm:escorted' { how: 'herded' }) or with the escort script.
//
// ESCORT ("kikísérés", Ú-1 #4): two dogs holding the hero down → 3 s fade (`controlLock`), behind the black the hero
// stands at the gate facing out, the mushrooms picked on this visit are lost ('farm:escort' { lost }, cfg.onEscort),
// the dogs sit inside the gate for a while, then go back to their posts. The hero's HP is never below 1.
// Events: 'farm:provoke' { reason }, 'farm:alarm', 'farm:escort' { phase: start | gate | end, lost }, 'farm:escorted'
// { how }, 'farm:dogBeaten', 'farm:angry'. Pure logic + one DOM overlay (the fade) when there is a document.
import { endAction } from '../../combat/actions.js';

export const FARM = Object.freeze({
  thiefMemory: 7200, //   a thief is remembered 2 min (he comes back with mushrooms in his pockets: they rush him again)
  outsideClear: 240, //   4 s outside the boundary: herded off, the hostility ends
  margin: 1.5, //         the boundary's margin (m) the dogs still follow / count as "inside"
  defaultR: 22, //        the default farm round a lone dog's spawn (the sandbox)
});

export function farmsOf(ctx) {
  return ctx.farms || (ctx.farms = new Map());
}

function inRect(R, x, z, m = 0) {
  if (!R) return false;
  if (R.r != null) return Math.hypot(x - R.cx, z - R.cz) <= R.r + m;
  const c = Math.cos(R.yaw || 0);
  const s = Math.sin(R.yaw || 0);
  const dx = x - R.cx;
  const dz = z - R.cz;
  return Math.abs(dx * c - dz * s) <= R.hx + m && Math.abs(dx * s + dz * c) <= R.hz + m;
}

/** Defines (or returns the defined) farm `cfg.id`. */
export function defineFarm(ctx, cfg) {
  const farms = farmsOf(ctx);
  if (farms.has(cfg.id)) return farms.get(cfg.id);
  const bus = ctx.bus || null;
  const emit = (t, e) => bus && bus.emit(t, e);
  const B = cfg.bounds;
  const centre = { x: B.cx, z: B.cz };
  const dogs = [];
  const stats = { provokes: {}, alarms: 0, escorts: 0, herded: 0, beaten: 0, thefts: 0, stolen: 0, angry: 0 };
  let overlay = null;
  const doc = typeof document !== 'undefined' ? document : null;
  const setDark = (k) => {
    if (!doc) return;
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.id = `farm-fade-${cfg.id}`;
      overlay.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;transition:none;';
      doc.body.appendChild(overlay);
    }
    overlay.style.opacity = String(Math.round(Math.max(0, Math.min(1, k)) * 100) / 100);
  };

  const farm = {
    id: cfg.id,
    cfg,
    centre,
    dogs,
    stats,
    wind: cfg.wind || null,
    angry: false,
    stolen: 0, //        mushrooms picked on this visit (lost at the escort)
    hostile: null, //    { hero, reason, frame }
    thiefUntil: -1,
    keepOutUntil: -1, // after an escort: back inside before this → hostile again
    outsideFrames: 0,
    escort: { phase: 'idle', at: -1, hero: null },
    stepFrame: -1,
    lastBlow: -1,
    tokenGroup: `farmdog:${cfg.id}`,
    inside: (x, z, m = 0) => inRect(B, x, z, m),
    inField: (x, z) => inRect(cfg.field, x, z),
    inBarn: (x, z) => inRect(cfg.barn, x, z),
    isNight: () => (cfg.isNight ? !!cfg.isNight() : (ctx.atmos?.time?.weights?.night ?? 0) > 0.5),

    /** A provocation by the hero (reason: theft · barn · weapon · attack · trespass). True when it made the farm hostile. */
    provoke(reason, hero, frame) {
      if (!hero || !hero.alive) return false;
      const calm = !!(hero.mods && hero.mods.dogsCalm);
      if (calm && reason !== 'theft' && reason !== 'attack') return false;
      if (reason === 'theft') farm.thiefUntil = frame + FARM.thiefMemory;
      const fresh = !farm.hostile || farm.hostile.hero !== hero;
      if (fresh) {
        farm.hostile = { hero, reason, frame };
        farm.outsideFrames = 0;
        stats.provokes[reason] = (stats.provokes[reason] || 0) + 1;
        emit('farm:provoke', { frame, farm: farm.id, reason, hero: hero.id });
      }
      return fresh;
    },
    /** Is the farm hostile to this hero now (the dogs may chase / bite him)? */
    hostileTo(hero) {
      return !!(farm.hostile && farm.hostile.hero === hero && hero.alive && farm.escort.phase === 'idle');
    },
    /** The alarm (a dog barked at the hero): the stats + the farmer's call for the area. */
    alarm(dog, frame) {
      stats.alarms++;
      emit('farm:alarm', { frame, farm: farm.id, id: dog.id, x: dog.actor.x, z: dog.actor.z });
    },
    /** A dog beaten to 0 HP by the hero: the farmer is angry (TM-4 closed a day, no oilskin — W-40e) [értelmezés]. */
    beaten(dog, hero, frame) {
      stats.beaten++;
      emit('farm:dogBeaten', { frame, farm: farm.id, id: dog.id, name: dog.dogName || null, hero: hero ? hero.id : null });
      if (!farm.angry) {
        farm.angry = true;
        stats.angry++;
        emit('farm:angry', { frame, farm: farm.id });
        cfg.onAngry?.({ dog, hero });
      }
    },
    /** Once per frame (any dog calls it): the triggers, the herding-off, the escort script. */
    step(frame, hero) {
      if (farm.stepFrame === frame) return;
      farm.stepFrame = frame;
      if (farm.escort.phase !== 'idle') {
        escortStep(frame);
        return;
      }
      if (!hero || !hero.alive) {
        if (farm.hostile && !farm.hostile.hero.alive) farm.hostile = null;
        return;
      }
      const x = hero.actor.x;
      const z = hero.actor.z;
      const inside = farm.inside(x, z);
      if (inside) {
        const a = hero.act;
        if (a && a.kind === 'attack' && !(a.row && a.row.throw) && a.start !== farm.lastBlow) {
          farm.lastBlow = a.start;
          farm.provoke('weapon', hero, frame);
        }
        if (cfg.barn && farm.isNight() && farm.inBarn(x, z)) farm.provoke('barn', hero, frame);
        if (cfg.rule === 'trespass') farm.provoke('trespass', hero, frame);
        if (frame < farm.thiefUntil) farm.provoke('theft', hero, frame);
        if (frame < farm.keepOutUntil) farm.provoke('trespass', hero, frame);
      }
      // herded off: the hero outside the boundary (+ margin) for a while
      if (farm.hostile && farm.hostile.hero === hero) {
        if (!farm.inside(x, z, FARM.margin + 0.5)) {
          if (++farm.outsideFrames >= FARM.outsideClear) {
            farm.hostile = null;
            farm.outsideFrames = 0;
            stats.herded++;
            emit('farm:escorted', { frame, farm: farm.id, how: 'herded', hero: hero.id });
          }
        } else farm.outsideFrames = 0;
      }
    },
    /** Two dogs hold the hero: the escort script (Ú-1 #4). */
    startEscort(hero, frame) {
      if (farm.escort.phase !== 'idle') return false;
      farm.escort = { phase: 'fade', at: frame, hero, lost: 0 };
      hero.controlLock = true;
      stats.escorts++;
      emit('farm:escort', { frame, farm: farm.id, phase: 'start', hero: hero.id });
      for (const d of dogs) d.brain?.farmdog?.onEscort?.('start', frame);
      return true;
    },
    /** QA / debug: the fade overlay's opacity. */
    get dark() {
      return overlay ? +overlay.style.opacity : 0;
    },
  };

  function escortStep(frame) {
    const E = farm.escort;
    const hero = E.hero;
    const F = dogs[0]?.def?.escort?.fade ?? 180;
    const k = frame - E.at;
    const half = Math.round(F / 2);
    const hold = 20; // frames of full black round the move
    setDark(k <= half - hold / 2 ? k / (half - hold / 2) : k <= half + hold / 2 ? 1 : 1 - (k - half - hold / 2) / (F - half - hold / 2));
    if (k === half) {
      // behind the black: the hero at the gate facing out, the mushrooms of this visit gone, the dogs at the gate
      const g = cfg.gate;
      if (hero.act && hero.act.kind !== 'idle') endAction(hero, frame);
      const h = hero.owner;
      if (h && h.teleport) h.teleport(g.x, g.z, g.yaw ?? 0);
      else {
        hero.actor.x = g.x;
        hero.actor.z = g.z;
      }
      hero.crouch?.reset?.();
      if (hero.hp < 1) hero.hp = 1;
      ctx.cameraRig?.snap?.();
      E.lost = farm.stolen;
      const lost = { mushroom: farm.stolen };
      farm.lastLost = lost;
      farm.stolen = 0;
      farm.hostile = null;
      farm.thiefUntil = -1;
      farm.outsideFrames = 0;
      farm.keepOutUntil = frame + (dogs[0]?.def?.escort?.keepOut ?? 600);
      emit('farm:escort', { frame, farm: farm.id, phase: 'gate', hero: hero.id, lost });
      cfg.onEscort?.({ hero, lost });
      for (const d of dogs) d.brain?.farmdog?.onEscort?.('gate', frame);
    }
    if (k >= F) {
      setDark(0);
      hero.controlLock = false;
      farm.escort = { phase: 'idle', at: -1, hero: null };
      emit('farm:escort', { frame, farm: farm.id, phase: 'end', hero: hero.id });
      emit('farm:escorted', { frame, farm: farm.id, how: 'escort', hero: hero.id });
    }
  }

  // the theft: a mushroom picked inside the boundary (proto/shire/herbs.js and the areas: 'herb:gather'), or the
  // area's own 'farm:theft' { farm, n }
  if (bus) {
    bus.on('herb:gather', (e) => {
      if (e.herb !== 'mushroom') return;
      const hero = (ctx.combat && ctx.combat.players && ctx.combat.players[0]) || null;
      if (!hero || !farm.inside(hero.actor.x, hero.actor.z, 1)) return;
      stats.thefts++;
      stats.stolen += e.n || 1;
      farm.stolen += e.n || 1;
      farm.provoke('theft', hero, e.frame ?? 0);
    });
    bus.on('farm:theft', (e) => {
      if (e.farm && e.farm !== farm.id) return;
      const hero = e.hero || (ctx.combat && ctx.combat.players && ctx.combat.players[0]) || null;
      stats.thefts++;
      stats.stolen += e.n || 1;
      farm.stolen += e.n || 1;
      farm.provoke('theft', hero, e.frame ?? 0);
    });
  }
  farms.set(cfg.id, farm);
  return farm;
}

/** The farm of a dog: its spawn option `farm` (an id or a cfg), else a default farm round its spawn. */
export function joinFarm(enemy) {
  const ctx = enemy.ctx || {};
  const o = enemy.opts?.farm;
  let farm;
  if (o && typeof o === 'object') farm = defineFarm(ctx, o);
  else if (typeof o === 'string' && farmsOf(ctx).has(o)) farm = farmsOf(ctx).get(o);
  else {
    const id = typeof o === 'string' ? o : 'default';
    const sp = enemy.spawn;
    farm = farmsOf(ctx).get(id) || defineFarm(ctx, {
      id,
      bounds: { cx: sp.x, cz: sp.z, r: FARM.defaultR },
      gate: { x: sp.x, z: sp.z + FARM.defaultR + 3, yaw: 0 },
      gateIn: { x: sp.x, z: sp.z + FARM.defaultR - 2 },
      farmer: { x: sp.x, z: sp.z - FARM.defaultR + 3 },
      rule: 'guard',
    });
  }
  if (!farm.dogs.includes(enemy)) farm.dogs.push(enemy);
  enemy.tokenGroup = farm.tokenGroup;
  enemy.farm = farm;
  return farm;
}

/** Leaves the farm (despawn). */
export function leaveFarm(enemy) {
  const f = enemy.farm;
  if (!f) return;
  const i = f.dogs.indexOf(enemy);
  if (i >= 0) f.dogs.splice(i, 1);
}
