// Ú-11, the bridge tollman's AI (W-41e; TERV-2b 4.3, the M09 Stock-brook bridge's mini-boss) [értelmezés]. Data:
// src/data/enemies/tollman.js. It IS the brigand family's AI (src/actors/ai/brigand.js createAI with this FAMILY) on
// the maul man's rows (the brigand-maul clips ALIASED onto his row keys at load, as the drover variants: no files),
// hyper armour on the heavy wind-ups, a slow turn. What the tollman adds:
//   #6 rail    on the bridge, standing by a parapet with the hero near it: the RAIL SMASH (a heavy blow; at its S the
//              parapet beside him breaks — the arena's breakRail, 2 places per fight); the hero struck by it within
//              `near` m of the breach goes INTO THE BROOK (the arena's fallPoint: not a death — 2 s slowed, the tollman
//              wades after him)
//   #7 shout   the toll cry, once per fight (below 75 % HP or after 15 s): the far bank's archers (the arena's
//              `archers`, held passive until then) shoot for 20 s, then hold again
//   the brook  in the water (the arena's waterAt): his poise − 30, his and the hero's walk × 0.6
//   the toll   he DEMANDS it before he fights (TERV-2 3.6 "fizetés 30 kincs"): standing on the bridge he faces the hero
//              and does not attack; the hero who comes within `toll.close` m, gets past him (the arena's passed()) or
//              strikes him PROVOKES him (and his guards, the arena's `guards`). payToll() — 30 treasure and he steps
//              aside (passive) until struck; the save flag world.flags.tollPaid keeps it (additive, optional)
// The arena (spawn option `arena` or ctx.miniArenas.tollman): { rails: [{ side, a: { x, z }, b: { x, z } }] (the
// parapets as segments), breakRail(rail, t) → breach { x, z, side } | null (t: 0 … 1 along it), fallPoint(breach, hero)
// → { x, z, yaw }, waterAt(x, z), archers: [enemy …], guards: [enemy …] (held with him until he is provoked),
// passed(hero, tollman) → bool }.
// Cues: 'mini:cue' { mini: 'tollman', cue: 'rail' | 'breach' | 'fall' | 'shout' | 'archers' | 'archersHold' | 'paid' |
// 'provoked' | 'wet' | 'dry', … }. QA / debug: brain.mini, brain.special(name), brain.pay(frame).
import { isFree, startAttack } from '../../combat/actions.js';
import { clipsOf as brigandClipsOf, createAI as createBandAI, FAMILY as BRIGAND } from './brigand.js';

const COMMON = ['tm_rail', 'tm_shout', 'getup', 'hit_knockdown'];
/** The clips the tollman loads (his twin's — the brigand maul man's — and his own two). */
export function clipsOf(def) {
  return [...brigandClipsOf({ id: def.drover?.of || 'brigand-maul' }), ...COMMON];
}
export const FAMILY = Object.freeze({ clipsOf, sound: BRIGAND.sound, held: Object.freeze({}), sfx: null, row: null });

/** AI-only numbers (frames at 60 Hz, metres). */
export const TM_AI = Object.freeze({
  think: 20,
  shoutBelow: 0.75,
  shoutAfter: 900,
  railP: 0.6,
  railGap: 360,
});

/** The twin's authored attack clips under this type's row keys (no new files; once per library). */
function aliasClips(lib, def) {
  const of = def.drover?.of;
  if (!of || !lib?.json) return 0;
  let n = 0;
  for (const [name, j] of [...lib.json]) {
    if (!j.row || !j.row.startsWith(`${of}.`)) continue;
    const alias = `${name}@${def.id}`;
    if (lib.has(alias)) continue;
    lib.add({ ...j, name: alias, row: `${def.id}.${j.row.slice(of.length + 1)}`, mirror: undefined });
    n++;
  }
  return n;
}

/** Can the hero pay the toll now? (the tollman still demands it, and the hero stands within `toll.within` m) */
export function tollOpen(enemy, hero) {
  const T = enemy.def.toll;
  const b = enemy.brain;
  if (!T || !enemy.fighter.alive || !hero?.alive || !b?.mini?.demand || b.mini.paid) return false;
  return Math.hypot(hero.actor.x - enemy.fighter.actor.x, hero.actor.z - enemy.fighter.actor.z) <= T.within;
}

/** Pays the toll from the save record (treasure −price; world.flags.tollPaid). Returns true when paid. */
export function payToll(state, enemy, frame) {
  const T = enemy.def.toll;
  if (!T || !state || (state.treasure | 0) < T.price) return false;
  state.treasure -= T.price;
  state.world.flags.tollPaid = true;
  enemy.brain.pay(frame);
  return true;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const lib = enemy.anim?.lib || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const brain = createBandAI(enemy, env, FAMILY);
  if (def.tierLock) enemy.tierLock = true; // (W-57: a mini-boss stays tier A — the scheduler reads enemy.tierLock)
  const arena = () => enemy.opts?.arena || ctx.miniArenas?.[def.id] || null;
  const M = {
    phase: 1, shouted: false, archersUntil: -1, rails: 0, breaches: [], falls: 0, wet: false, wetFrames: 0, paid: !!enemy.opts?.paid, provoked: 0,
    demand: !!def.toll && enemy.opts?.toll !== false && !enemy.opts?.paid, provokedBy: null, demanded: false,
    fightFrom: -1, special: null, acted: -1, nextThink: 0, railAt: -1e9, railHit: -1, aliases: 0, fallUntil: -1, fallSlow: 1,
  };
  brain.mini = M;
  if (lib?.load) {
    lib.load(clipsOf(def)).then(() => {
      M.aliases = aliasClips(lib, def);
    }).catch((err) => console.warn('tollman: clips not loaded', err));
  }
  const SPECIAL = {};
  for (const [k, r] of Object.entries(atk)) if (r.noHit) SPECIAL[k] = Object.freeze({ ...r, reach: 0, blade: 0, dmg: 0, poise: 0, base: r });

  const CUE = { id: enemy.id, mini: def.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0, sfxId = null) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 1.4;
    CUE.z = f.actor.z;
    CUE.value = value;
    bus?.emit('mini:cue', CUE);
    if (sfxId && ctx.sfx?.play) {
      try {
        ctx.sfx.play(sfxId, CUE.x, CUE.y, CUE.z, 0);
      } catch {
        // the bank may not be decoded yet
      }
    }
  }

  function special(name, frame) {
    const row = SPECIAL[name];
    const h = brain.target || env.heroes()[0] || null;
    if (!row || !isFree(f) || !h) return false;
    f.aiTarget = h;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    M.special = name;
    M.acted = -1;
    if (name === 'shout') M.shouted = true;
    return true;
  }
  brain.special = (name) => special(name, env.frame ?? 0);

  // ---- the toll: demanded (no fight yet), paid (he stands aside) or refused (provoked)
  const alert0 = brain.alert;
  brain.alert = (frame, fromGroup = false) => {
    if (M.demand || M.paid) return; // (he and his band wait for the toll; struck: provoke())
    alert0(frame, fromGroup);
  };
  function holdGuards(on, frame, h = null) {
    for (const e of arena()?.guards || []) {
      if (!e.fighter.alive) continue;
      e.brain.passive = on;
      if (!on && h) {
        e.brain.target = h;
        e.brain.alert?.(frame, true);
        e.brain.state = 'combat';
        e.brain.lastSeen = frame;
      }
    }
  }
  function provoke(frame, h, why) {
    if (!M.demand && !M.paid) return;
    M.demand = false;
    M.paid = false;
    M.provoked++;
    M.provokedBy = why;
    brain.passive = false;
    brain.target = h;
    alert0(frame, true);
    brain.state = 'combat';
    brain.lastSeen = frame;
    holdGuards(false, frame, h);
    cue('provoked', frame, why === 'hit' ? 1 : why === 'close' ? 2 : 3);
  }
  brain.provoke = (why = 'qa') => provoke(env.frame ?? 0, env.heroes()[0], why);
  brain.pay = (frame) => {
    M.paid = true;
    M.demand = false;
    brain.passive = true;
    brain.state = 'idle';
    brain.target = null;
    if (brain.token) {
      env.tokens.drop(enemy);
      brain.token = false;
    }
    cue('paid', frame);
  };
  /** While he demands the toll (or after it is paid): unaware, facing a hero near him; provoked by closeness / passing. */
  function stepToll(frame) {
    if (!M.demand && !M.paid) return;
    brain.passive = true;
    brain.state = 'idle';
    brain.target = null;
    if (brain.token) {
      env.tokens.drop(enemy);
      brain.token = false;
    }
    holdGuards(true, frame);
    const h = env.heroes()[0];
    if (!h || !h.alive || !f.alive) return;
    const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
    if (M.demand) {
      if (d <= def.toll.close || arena()?.passed?.(h, enemy)) {
        provoke(frame, h, d <= def.toll.close ? 'close' : 'passed');
        return;
      }
      if (d <= def.toll.faceWithin && isFree(f)) {
        enemy.want.vx = 0;
        enemy.want.vz = 0;
        enemy.want.yaw = Math.atan2(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
        enemy.want.turn = true;
        if (!M.demanded) {
          M.demanded = true;
          cue('demand', frame);
        }
      }
    }
  }
  bus?.on('combat:hit', (e) => {
    if (enemy.removed) return;
    if (e.victim === f && (M.paid || M.demand) && e.attacker?.team !== f.team) provoke(e.frame, e.attacker, 'hit');
    // the rail smash landed: into the brook when by the breach
    if (e.attacker === f && e.rowName === 'rail' && e.victim?.team !== f.team && !e.lethal) M.railHit = e.frame;
  });

  /** Distance of (x, z) to a rail's segment and the position along it (0 … 1). */
  function onRail(r, x, z, out) {
    const ax = r.a.x;
    const az = r.a.z;
    const dx = r.b.x - ax;
    const dz = r.b.z - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = ((x - ax) * dx + (z - az) * dz) / l2;
    out.t = t;
    out.d = Math.hypot(x - (ax + dx * Math.max(0, Math.min(1, t))), z - (az + dz * Math.max(0, Math.min(1, t))));
    return out;
  }
  const RA = { t: 0, d: 0 };
  const RB = { t: 0, d: 0 };
  /** The rail beside him (within railWithin of it, along its length) with the hero by it too, or null. */
  function railBy(h) {
    const A = arena();
    const B = atk.rail.breach;
    if (!A?.rails?.length) return null;
    for (const r of A.rails) {
      onRail(r, f.actor.x, f.actor.z, RA);
      if (RA.d > B.railWithin || RA.t < 0 || RA.t > 1) continue;
      onRail(r, h.actor.x, h.actor.z, RB);
      if (RB.d > B.near || RB.t < -0.1 || RB.t > 1.1) continue;
      return r;
    }
    return null;
  }

  function think(frame) {
    if (frame < M.nextThink) return;
    M.nextThink = frame + TM_AI.think;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    if (M.fightFrom < 0) M.fightFrom = frame;
    const h = brain.target;
    if (!M.shouted && arena()?.archers?.length && (f.hp / f.hpMax <= TM_AI.shoutBelow || frame - M.fightFrom >= TM_AI.shoutAfter)) {
      special('shout', frame);
      return;
    }
    const B = atk.rail.breach;
    if (M.breaches.length < B.max && frame - M.railAt >= TM_AI.railGap && brain.dist <= B.heroWithin && railBy(h) && rng().next() < TM_AI.railP) {
      if (brain.token || brain.request(frame)) startRail(frame, h);
    }
  }
  /** The rail smash now (the rail beside him with the hero by it). */
  function startRail(frame, h) {
    const r = railBy(h);
    if (!r || !isFree(f)) return false;
    brain.face(h);
    if (!brain.attack('rail', frame)) return false;
    M.railAt = frame;
    M.rails++;
    M.railSide = r;
    cue('rail', frame);
    return true;
  }
  brain.rail = () => startRail(env.frame ?? 0, brain.target || env.heroes()[0]);

  function tick(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      M.special = null;
      return;
    }
    // the rail breaks at the blow's contact
    if (a.name === 'rail' && a.t === a.S && M.breakAt !== a.start) {
      M.breakAt = a.start;
      const A = arena();
      const r = M.railSide;
      const B = atk.rail.breach;
      if (A?.breakRail && r && M.breaches.length < B.max) {
        // (the rail at the point beside him, a little ahead towards the hero)
        const h = brain.target || env.heroes()[0];
        onRail(r, f.actor.x, f.actor.z, RA);
        const t0 = RA.t;
        if (h) onRail(r, h.actor.x, h.actor.z, RB);
        const br = A.breakRail(r, h ? (t0 + RB.t) / 2 : t0);
        if (br) {
          M.breaches.push(br);
          cue('breach', frame, M.breaches.length);
        }
      }
    }
    if (!SPECIAL[a.name] || a.row !== SPECIAL[a.name] || a.t < a.S || M.acted === a.start) return;
    M.acted = a.start;
    if (a.name === 'shout') {
      cue('shout', frame, 0, 'br_shout');
      const h = brain.target || env.heroes()[0];
      for (const e of arena()?.archers || []) {
        if (!e.fighter.alive) continue;
        e.brain.passive = false;
        e.brain.target = h;
        e.brain.alert?.(frame, true);
        e.brain.state = 'combat';
        e.brain.lastSeen = frame;
      }
      M.archersUntil = frame + atk.shout.archers.frames;
      cue('archers', frame, (arena()?.archers || []).filter((e) => e.fighter.alive).length);
    }
  }

  /** The hero struck by the rail smash next to a breach: into the brook. */
  function stepFall(frame) {
    if (M.railHit < 0) return;
    const hitAt = M.railHit;
    M.railHit = -1;
    const A = arena();
    const B = atk.rail.breach;
    const h = brain.target || env.heroes()[0];
    if (!A?.fallPoint || !h || !h.alive) return;
    let best = null;
    let bd = B.near;
    for (const br of M.breaches) {
      const d = Math.hypot(h.actor.x - br.x, h.actor.z - br.z);
      if (d <= bd) {
        bd = d;
        best = br;
      }
    }
    if (!best) return;
    const p = A.fallPoint(best, h);
    const wrap = ctx.actors?.hero;
    if (wrap?.teleport) wrap.teleport(p.x, p.z, p.yaw ?? h.actor.yaw);
    else {
      h.actor.x = p.x;
      h.actor.z = p.z;
    }
    M.falls++;
    M.fallUntil = hitAt + B.fall;
    M.fallSlow = B.slow;
    bus?.emit('combat:status', { frame, id: h.id, player: h.player, kind: 'slow', amount: B.slow, frames: B.fall, source: enemy.id });
    cue('fall', frame);
  }

  /** The brook: his poise − 30 while he stands in it; the walks slowed (his want, the hero's step). */
  function stepBrook(frame) {
    const A = arena();
    const wet = !!A?.waterAt && f.alive && A.waterAt(f.actor.x, f.actor.z);
    const base = def.poise;
    if (wet !== M.wet) {
      M.wet = wet;
      f.poiseMax = wet ? Math.max(0, base - def.brook.poiseLoss) : base;
      f.poise = Math.min(f.poise, f.poiseMax);
      if (!wet) f.poise = Math.max(f.poise, 0);
      cue(wet ? 'wet' : 'dry', frame);
    }
    if (wet) {
      M.wetFrames++;
      enemy.want.vx *= def.brook.slow;
      enemy.want.vz *= def.brook.slow;
    }
  }

  // the archers' 20 s, then they hold again
  function stepArchers(frame) {
    if (M.archersUntil < 0 || frame < M.archersUntil) return;
    M.archersUntil = -1;
    for (const e of arena()?.archers || []) {
      if (!e.fighter.alive) continue;
      e.brain.passive = true;
    }
    cue('archersHold', frame);
  }

  const step0 = brain.step;
  brain.step = (frame) => {
    if (f.alive && !M.paid && !M.demand) think(frame);
    step0(frame);
    if (f.alive) stepToll(frame);
    if (f.alive) {
      tick(frame);
      stepFall(frame);
      stepBrook(frame);
      if (M.phase === 1 && f.hp <= f.hpMax * (def.mini?.phase2 ?? 0.5)) M.phase = 2;
    }
    stepArchers(frame);
  };
  // the hero's walk in the brook and after the fall (after the combat step wrote it, as the wolves' hamstring)
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    const A = arena();
    for (const h of env.heroes()) {
      if (!h.body || (h.act.kind !== 'idle' && h.act.kind !== 'move')) continue;
      let k = 1;
      if (A?.waterAt && A.waterAt(h.actor.x, h.actor.z)) k *= def.brook.slow;
      if (frame < M.fallUntil) k *= M.fallSlow;
      if (k < 1) {
        h.body.moveX *= k;
        h.body.moveZ *= k;
      }
    }
  };
  return brain;
}
