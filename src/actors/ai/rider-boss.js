// The ferry boss's AI — "a komp Lovasa" (W-43a; TERV-2 6.1–6.6). Data: src/data/enemies/rider-boss.js. It IS the W-25
// Rider (src/actors/ai/rider.js createAI: the life table, the fear source, the cry, the signals, the defeat and the
// dissolve, the sounds) with the rider's own decision switched off (`brain.passive`: only its forced cry runs) and the
// boss's decision on top of it, every step after the rider's:
//
//   intro      (until the arena calls brain.boss.start) crouched on the stage, sniffing (the rider's sniff overlay);
//              brain.boss.pose('rise') — he stands and turns to the hero (TERV-2 6.3)
//   phase 1    "Szimat" (100 → 65 %), on foot — the TERV-2 6.4 weights by distance (> 6 m: #4 the sniffing lunge 40 %,
//              the approach 40 %, #5 the cry 20 %; 2–6 m: #2 35 / #1 30 / #3 20 / #6 15; < 2 m: #6 30 / #1 40 / #3 30),
//              the cry compulsory once below 85 %. #2's second blow after 0–20 f (the hiss). #4's GRAB (held 90 f: fear
//              +30, 20 / s; then thrown down). #6 the mist: the lock-on breaks for 3 s within 4 m.
//   refuges    he never leaves `arena.may(X, Z)` (the yard, the causeway, the road, the stage's first 6 m — not the
//              marsh, the ferry, the house) and never steps into a lit lantern circle the hero stands in: he waits at
//              its edge (#4 to the circle's edge when the hero is within its reach), after 5 s the cry. The same for a
//              hero he cannot reach (the house's door, the marsh, the stage's end). The ferry: a hero on it for 8 s —
//              he hauls it to the stage by the rope (60 f, the hero stumbles) (`arena.haul`).
//   transition 65 %: the sharp cry, 120 f untouchable except the mount window 40–100 f, where a fire hit counts × 1.5
//              (TERV-2 6.4 [B]); the horse comes out of the mist and he mounts in the window (W-43b); then phase 2
//              "Patadobogás" — src/actors/bosses/rider-boss-p2.js (`brain.boss.p2`; a host may still set
//              `brain.boss.onPhase2`). Without a mounted mode (the sandbox: no `opts.mounted`) he fights on on foot.
//   return     W-43b (TERV-2 6.6 "Visszatérés"): `opts.returnFight` — he waits in the saddle (the arena's spot), the
//              fight starts in phase 2 with the life he kept, and there is no second withdrawal: to the end.
//   withdrawal 30 % (TERV-2 6.6 / W-25c): the cry, then north up the causeway and away into the mist ('rider:retreat'
//              { id, frame, life }, then 'boss:ferry' { phase: 'gone' }); W-43b turns it into the gallop to the Bridge
//              and writes the save. Killed before he is away: the rider's normal defeat.
//
// enemy.opts.arena (the area's hooks, world coordinates; the sandbox runs without): { may(X, Z), lanterns() → [{ x, z,
// on }], circle (m), hero(h) → { lantern: index | −1, raft: bool, door: bool }, haul(frame, hero), away: [X, Z] (where he
// withdraws to) }.
// Out: 'boss:ferry' { id, phase: 'start' | 'cry85' | 'transition' | 'window' | 'phase2' | 'retreat' | 'gone', frame,
// life } and 'boss:cue' { id, cue, frame, value } (the moves, 'hold' / 'release', 'blind', 'haul', 'wait'). QA / debug:
// brain.boss (the state; .force(row), .start(frame), .pose(kind)).
import { endAction, isFree, startAttack, startDeath, startEnemyReaction, startKnockback, startStagger, yawOf } from '../../combat/actions.js';
import { takenDamage } from '../../combat/damage.js';
import { getFear } from '../rider/fear.js';
import { createAI as createRiderAI } from './rider.js';
import { createPhase2 } from '../bosses/rider-boss-p2.js';

const D2R = Math.PI / 180;

/** AI-only numbers (frames at 60 Hz, metres). */
export const RB_AI = Object.freeze({
  attackFaceDeg: 32,
  stop: 1.6, //            he stops this far from the hero (+ the hero's radius / 2)
  chargeFrom: 7, //        farther: he strides (def.move.charge)
  edgeLook: 0.5, //        s ahead: a wish that would leave his ground is stopped
  lungeSlack: 0.3,
  waitShriekGap: 120, //   after a wait's cry he waits again before the next
});

/** The authored clips the boss's rows reuse (the W-25 Rider's; the rest: the placeholder swing). */
export const BOSS_CLIPS = Object.freeze({ cut: 'rider_slash', double1: 'rider_slash', double2: 'rider_slash', smash: 'rider_smash' });

/** A weighted pick from { key: weight } with r ∈ [0, 1). */
export function pickWeighted(table, r) {
  let total = 0;
  for (const k in table) total += table[k];
  let x = r * total;
  for (const k in table) {
    x -= table[k];
    if (x < 0) return k;
  }
  return Object.keys(table).pop();
}

/** The weight table of a distance (TERV-2 6.4 "MI-súlyok"). */
export function bandOf(P, d) {
  if (d > P.farFrom) return P.far;
  if (d < P.nearUnder) return P.near;
  return P.mid;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const F = def.fight;
  const P = F.phase1;
  const T = F.transition;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const opts = enemy.opts || {};
  // the rider underneath: no horse of his own (W-43b: the W-41c mounted mode, `opts.mounted`, brings it), the rider's
  // own 30 % withdrawal off (ours below)
  let P2 = null;
  const mounted = opts.mounted ? { ...opts.mounted, mountOpen: () => !!P2?.open(), allowed: opts.mounted.allowed || ((X, Z) => may(X, Z)) } : undefined;
  enemy.opts = { ...opts, mounted, ownHorse: false, retreated: true, keep: true, allowed: (X, Z) => may(X, Z) };
  const arena = opts.arena || null;
  const may = (X, Z) => (arena?.may ? arena.may(X, Z) : true);
  const brain = createRiderAI(enemy, env);
  const S = brain.rd;
  brain.passive = true;
  const anim = enemy.anim || null;
  const has = (n) => !!(anim?.lib && anim.lib.has(n));
  const rng = () => (enemy.rng || env.rng).next();
  const fear = ctx ? getFear(ctx, def.fear) : null;
  const max = def.resolve.max;

  const B = {
    active: false,
    phase: 1, //            1 | 'transition' | 2 | 'retreat' | 'gone'
    startedAt: -1,
    nextThink: 0,
    plan: null, //          the row he is closing in for (or 'approach')
    planUntil: 0,
    cry85: false,
    chain: null, //         { next, at }
    hold: null, //          the grab in progress
    holds: 0,
    blindUntil: -1,
    blinds: 0,
    waitFrom: -1,
    waitKind: null,
    waits: 0,
    raftSince: -1,
    hauls: 0,
    transitionAt: -1,
    windowCuts: 0,
    retreatAt: -1,
    moves: {},
    lastMove: null,
    qaIdle: false,
    phase2Placeholder: false,
    noRetreat: !!opts.returnFight, // W-43b: the return's fight goes to the end
    returnFight: !!opts.returnFight,
    cues: 0,
  };
  brain.boss = B;
  S.mode = 'sniff'; // the intro's crouch: the sniff overlay (rider.js chooses it by the mode)
  S.found = 0;

  const emit = (phase, frame, extra = null) => bus?.emit('boss:ferry', { id: enemy.id, phase, frame, life: S.resolve, max, ...extra });
  const cue = (name, frame, value = 0) => {
    B.cues++;
    bus?.emit('boss:cue', { id: enemy.id, cue: name, frame, value, x: f.actor.x, y: f.actor.y, z: f.actor.z });
  };

  // ------------------------------------------------------------------------------------------------ animation of rows
  const onAction1 = f.onAction;
  f.onAction = (fi, act) => {
    if (act.kind === 'attack' && anim) {
      const c = BOSS_CLIPS[act.name];
      if (c && has(c)) {
        anim.playUpper(null, { fade: 3 });
        anim.play(c, { blend: 4 });
        enemy.base = c;
        return;
      }
      // the transition's cry: the rider's cry clip, full body
      if (act.name === 'transition' && has(def.clips.shriek)) {
        anim.playUpper(null, { fade: 3 });
        anim.play(def.clips.shriek, { blend: 4 });
        enemy.base = def.clips.shriek;
        return;
      }
      // the lunge's telegraph: the loud sniff (the crouched head into the scent), the leap is the row's step
      if (act.name === 'lunge' && has(def.clips.sniff)) {
        anim.playUpper(def.clips.sniff, { fade: 3 });
        return;
      }
    }
    onAction1(fi, act);
  };

  // ------------------------------------------------------------------------------------------------ helpers
  const hero = () => brain.target;
  const share = () => S.resolve / max;
  function face(h) {
    if (!h) return;
    enemy.want.yaw = yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
    enemy.want.turn = true;
  }
  /** The wish towards a point, stopped at the edge of his ground (returns the distance left). */
  function go(x, z, v) {
    const dx = x - f.actor.x;
    const dz = z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return 0;
    const k = Math.min(1, d / 0.6);
    const vx = (dx / d) * v * k;
    const vz = (dz / d) * v * k;
    const ax = f.actor.x + vx * RB_AI.edgeLook;
    const az = f.actor.z + vz * RB_AI.edgeLook;
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
    if (!may(ax, az) && may(f.actor.x, f.actor.z)) {
      // slide along the edge: the component that stays inside, else stop
      if (may(f.actor.x + vx * RB_AI.edgeLook, f.actor.z)) {
        enemy.want.vx = vx;
        enemy.want.vz = 0;
      } else if (may(f.actor.x, f.actor.z + vz * RB_AI.edgeLook)) {
        enemy.want.vx = 0;
        enemy.want.vz = vz;
      } else {
        enemy.want.vx = 0;
        enemy.want.vz = 0;
        return -d; // (blocked)
      }
      return d;
    }
    enemy.want.vx = vx;
    enemy.want.vz = vz;
    return d;
  }
  /** Starts a row on the hero (free, the target known). */
  function attack(name, frame) {
    const h = hero();
    if (!h || !isFree(f)) return false;
    if (name === 'shriek') {
      if (frame < S.shriekReady) return false;
      brain.force('shriek');
      B.lastMove = 'shriek';
      B.moves.shriek = (B.moves.shriek || 0) + 1;
      cue('shriek', frame);
      return true;
    }
    const row = def.attacks[name];
    if (!row) return false;
    face(h);
    if (!brain.attack(name, frame)) return false;
    B.lastMove = name;
    B.moves[name] = (B.moves[name] || 0) + 1;
    if (row.next) B.chain = { next: row.next, at: -1, gap: Math.round(rng() * (row.gap ?? 0)) };
    cue(name, frame);
    return true;
  }
  /** Can the row reach the hero now? */
  function reaches(name, d, h) {
    const row = def.attacks[name];
    if (!row) return false;
    const r = (h.radius ?? 0.35) + RB_AI.lungeSlack;
    if (name === 'lunge') return d >= row.minRange && d <= row.range + r;
    return d <= row.reach + r;
  }

  // ------------------------------------------------------------------------------------------------ #4 the grab
  const HOLD = def.attacks.lunge.hold;
  const offHit = bus?.on('combat:hit', (e) => {
    if (e.attacker === f && e.rowName === 'lunge' && e.victim && e.victim.alive && e.victim.team === 'player' && !B.hold) beginHold(e.victim, e.frame);
    // the transition's mount window: a fire hit counts × the window's multiplier (the extra share after rider.js' cut)
    if (e.victim === f && B.phase === 'transition') {
      const t = f.act.kind === 'attack' && f.act.name === 'transition' ? f.act.t : -1;
      const c = S.cuts[S.cuts.length - 1];
      if (t >= T.window[0] && t <= T.window[1] && c && c.f === e.frame && /fire|torch|flameSweep/.test(c.kind)) {
        const extra = c.cut * (T.fireMul - 1);
        S.resolve = Math.max(1, S.resolve - extra);
        f.hp = Math.max(1, S.resolve);
        c.cut = +(c.cut + extra).toFixed(1);
        B.windowCuts++;
      }
    }
  });
  function beginHold(v, frame) {
    B.hold = { v, start: frame, left: HOLD.frames, dealt: 0 };
    B.holds++;
    startEnemyReaction(v, 'critted', frame); // held: no action, no other hit lands on him
    v.act.target = f;
    v.speed = 0;
    v.sprintFrames = 0;
    f.world?.bufferOf?.(v)?.beginAction?.(Number.MAX_SAFE_INTEGER);
    f.act.endT = 1e9; // his action lasts as long as the hold
    if (fear) fear.burst(v.actor.x, v.actor.z, HOLD.fear, 0.5, frame);
    else v.fear = Math.min(100, (v.fear || 0) + HOLD.fear);
    bus?.emit('rumble', { player: v.player, kind: 'wightGrab' });
    cue('hold', frame);
  }
  function stepHold(frame) {
    const H = B.hold;
    const v = H.v;
    if (!f.alive || f.act.kind !== 'attack' || !v.alive || v.act.kind !== 'critted') {
      release(frame, true);
      return;
    }
    // 20 / s while held (the armour takes its share)
    const lc = v.loadClass;
    const dmg = takenDamage({ raw: HOLD.perSec / 60, type: 'slash', absorb: (v.def?.armourAbsorb ?? lc?.absorb ?? 0), difficulty: v.difficulty?.taken ?? 1 }) * (v.takenMul ?? 1);
    v.hp -= dmg;
    H.dealt += dmg;
    if (v.hp <= 0) {
      v.hp = 0;
      release(frame, true);
      startDeath(v, frame);
      return;
    }
    // the hero drawn in front of the grasping hands, face to face
    const a = f.actor;
    const tx = a.x + Math.sin(a.yaw) * HOLD.dist;
    const tz = a.z + Math.cos(a.yaw) * HOLD.dist;
    let dx = tx - v.actor.x;
    let dz = tz - v.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > HOLD.pull) {
      dx *= HOLD.pull / d;
      dz *= HOLD.pull / d;
    }
    v.move.x = dx;
    v.move.z = dz;
    if (v.body) v.body.setMove(dx, dz);
    v.actor.yaw = yawOf(a.x - v.actor.x, a.z - v.actor.z);
    if (--H.left <= 0) release(frame, false);
  }
  function release(frame, aborted) {
    const H = B.hold;
    if (!H) return;
    B.hold = null;
    const v = H.v;
    if (v.alive && v.act.kind === 'critted') {
      endAction(v, frame);
      if (!aborted) {
        startStagger(v, HOLD.throwReaction, frame);
        startKnockback(v, 'heavy', f.actor.x, f.actor.z);
      }
    }
    if (f.alive && f.act.kind === 'attack' && f.act.name === 'lunge') f.act.endT = f.act.t + def.attacks.lunge.R;
    B.lastHold = { frames: frame - H.start, dealt: +H.dealt.toFixed(1), aborted };
    cue('release', frame, aborted ? 0 : 1);
  }

  // ------------------------------------------------------------------------------------------------ #6 the mist
  let lockMod = null;
  if (ctx) import('../../camera/lockon.js').then((m) => (lockMod = m)).catch(() => {});
  function stepBlind(frame) {
    const a = f.act;
    if (a.kind === 'attack' && a.name === 'sweep' && a.t === a.row.S) {
      const h = hero();
      const BL = a.row.blind;
      if (h && Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= BL.r) {
        B.blindUntil = frame + BL.frames;
        B.blinds++;
        cue('blind', frame, BL.frames);
      }
    }
    if (frame < B.blindUntil && lockMod && ctx) {
      const lock = lockMod.getLockOn(ctx);
      if (lockMod.getTarget(ctx, 0) === f.actor) lock.release?.(0, 'blind');
    }
  }

  // ------------------------------------------------------------------------------------------------ the phases
  const TROW = Object.freeze({ S: 30, A: 0, R: T.frames - 30, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'transition', trail: false });
  function startTransition(frame) {
    if (!isFree(f) || !hero()) return false;
    B.phase = 'transition';
    B.transitionAt = frame;
    B.chain = null;
    B.plan = null;
    startAttack(f, TROW, { name: 'transition', frame, target: hero() });
    f.act.invulnerable = true;
    P2?.arrive(frame); // W-43b: the horse out of the mist
    brain.attacking = false;
    emit('transition', frame);
    cue('transition', frame);
    return true;
  }
  function stepTransition(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || a.name !== 'transition') {
      // over (or cut short): phase 2 — W-43b's mounted fight; until it exists, on foot with the phase-1 rows
      B.phase = 2;
      const p2 = brain.boss.onPhase2;
      if (typeof p2 === 'function') p2(brain, frame);
      else if (!P2?.begin(frame)) B.phase2Placeholder = true;
      emit('phase2', frame, { placeholder: B.phase2Placeholder });
      return;
    }
    // the cry at its S: the fear burst (the rider's row tick plays only for 'shriek')
    if (a.t === TROW.S && fear) fear.burst(f.actor.x, f.actor.z, def.shriek.fear, def.shriek.radius, frame);
    const inWin = a.t >= T.window[0] && a.t <= T.window[1];
    a.invulnerable = !inWin;
    if (a.t === T.window[0]) emit('window', frame);
    P2?.stepTransition(frame, a.t);
    if (!P2?.mounted) face(hero());
  }
  function startRetreat(frame) {
    B.phase = 'retreat';
    B.retreatAt = frame;
    B.chain = null;
    B.plan = null;
    if (B.hold) release(frame, true);
    env.tokens?.drop?.(enemy);
    brain.token = false;
    if (isFree(f) && hero()) brain.force('shriek');
    bus?.emit('rider:retreat', { id: enemy.id, frame, life: S.resolve });
    emit('retreat', frame);
    cue('retreat', frame);
  }
  function stepRetreat(frame) {
    if (!isFree(f)) return;
    const away = arena?.away || [f.actor.x, f.actor.z - 40];
    // W-43b: in the saddle he gallops north up the causeway (TERV-2 6.6); on foot he walks and the horse runs off
    let d;
    if (P2?.retreatRide(frame, away[0], away[1])) d = Math.hypot(away[0] - f.actor.x, away[1] - f.actor.z);
    else {
      P2?.horseAway(frame);
      d = go(away[0], away[1], def.flee.speed);
    }
    const k = Math.min(1, Math.max(0, (frame - B.retreatAt - 60) / def.flee.fade));
    enemy.dither = k;
    if ((k >= 1 || Math.abs(d) < 1.5) && B.phase !== 'gone') {
      B.phase = 'gone';
      enemy.dither = 1;
      S.mode = 'gone'; // (the fear source goes off: rider.js)
      if (lockMod && ctx) lockMod.getLockOn(ctx).removeTarget?.(f.actor);
      emit('gone', frame);
    }
  }

  // ------------------------------------------------------------------------------------------------ the refuges
  function refugeOf(h, frame) {
    const R = arena?.hero ? arena.hero(h) : null;
    if (!R) return null;
    // the ferry: 8 s on it and he hauls it in by the rope (the hero stumbles)
    if (R.raft) {
      if (B.raftSince < 0) B.raftSince = frame;
      if (frame - B.raftSince >= P.ferryHold) {
        B.raftSince = frame;
        B.hauls++;
        arena.haul?.(frame, h);
        if (h.alive && (h.act.kind === 'idle' || h.act.kind === 'move')) startStagger(h, 'medium', frame);
        cue('haul', frame);
      }
    } else B.raftSince = -1;
    if (R.lantern >= 0) return 'lantern';
    if (R.door) return 'door';
    if (R.raft) return 'raft';
    if (!may(h.actor.x, h.actor.z)) return 'away';
    return null;
  }
  /** Waits at the edge for a hero in a refuge: the lunge when he is in reach (lantern), the cry after 5 s. */
  function stepWait(kind, frame, h) {
    if (B.waitKind !== kind || B.waitFrom < 0) {
      B.waitKind = kind;
      B.waitFrom = frame;
      B.waits++;
      cue('wait', frame, 0);
    }
    const d = brain.dist;
    face(h);
    if (frame >= B.nextThink) {
      B.nextThink = frame + P.think;
      if (kind === 'lantern' && reaches('lunge', d, h) && rng() < P.far.lunge / 100) {
        attack('lunge', frame);
        return;
      }
      if (reaches('cut', d, h) && rng() < 0.5) {
        attack(rng() < 0.5 ? 'cut' : 'smash', frame);
        return;
      }
    }
    const waitLimit = kind === 'door' ? P.shelterWait : P.lanternWait;
    if (frame - B.waitFrom >= waitLimit && frame >= S.shriekReady) {
      attack('shriek', frame);
      B.waitFrom = frame + RB_AI.waitShriekGap - waitLimit; // (the next cry after another full wait)
      return;
    }
    const lit = arena?.lanterns ? arena.lanterns() : [];
    const r = arena?.circle ?? 5;
    // inside a lit circle (a lunge carried him in): back out to its rim, away from the light
    for (const L of lit) {
      const dl = Math.hypot(f.actor.x - L.x, f.actor.z - L.z);
      if (L.on && dl < r - 0.05) {
        const k = (r + 0.4) / Math.max(0.1, dl);
        go(L.x + (f.actor.x - L.x) * k, L.z + (f.actor.z - L.z) * k, def.move.combat);
        return;
      }
    }
    // close in to the edge (never into the lit circle: he does not step in on his own)
    const stop = 1.6 + (h.radius ?? 0.35) * 0.5;
    if (d > stop) {
      // the next step must not enter a lit circle (he does not step in on his own)
      const dx = h.actor.x - f.actor.x;
      const dz = h.actor.z - f.actor.z;
      const nx = f.actor.x + (dx / d) * 0.6;
      const nz = f.actor.z + (dz / d) * 0.6;
      const into = lit.some((L) => L.on && Math.hypot(nx - L.x, nz - L.z) <= r && Math.hypot(f.actor.x - L.x, f.actor.z - L.z) > r - 0.05);
      if (!into) go(h.actor.x, h.actor.z, def.move.combat);
    }
  }

  // ------------------------------------------------------------------------------------------------ phase 1 decision
  function stepFight(frame) {
    const h = hero();
    if (!h || !h.alive) {
      B.plan = null;
      return;
    }
    // #2's second blow: 0–20 f after the first's recovery (the soft hiss of the delay)
    if (B.chain && isFree(f)) {
      if (B.chain.at < 0) {
        B.chain.at = frame + B.chain.gap;
        if (B.chain.gap > 0) cue('hiss', frame, B.chain.gap);
      }
      if (frame >= B.chain.at) {
        const n = B.chain.next;
        B.chain = null;
        attack(n, frame);
        return;
      }
      face(h);
      return;
    }
    if (!isFree(f) || B.qaIdle) return; // (QA: brain.boss.qaIdle — no decision of his own, only the forced rows)
    const refuge = refugeOf(h, frame);
    if (refuge) {
      stepWait(refuge, frame, h);
      return;
    }
    B.waitFrom = -1;
    B.waitKind = null;
    // the cry, compulsory once below 85 %
    if (!B.cry85 && share() <= P.shriekAt) {
      B.cry85 = true;
      emit('cry85', frame);
      if (attack('shriek', frame)) return;
    }
    const d = brain.dist;
    // a plan in progress: close in until the row reaches, then strike (the approach plan: walk until it runs out)
    if (B.plan && frame < B.planUntil) {
      if (B.plan !== 'approach' && reaches(B.plan, d, h) && Math.abs(brain.angle) <= RB_AI.attackFaceDeg * D2R) {
        const n = B.plan;
        B.plan = null;
        if (attack(n, frame)) return;
      }
      approach(h, d);
      return;
    }
    B.plan = null;
    if (frame < B.nextThink) {
      approach(h, d);
      return;
    }
    B.nextThink = frame + P.think;
    const pick = pickWeighted(bandOf(P, d), rng());
    if (pick === 'shriek') {
      if (d <= def.shriek.radius && attack('shriek', frame)) return;
      B.plan = 'approach';
    } else B.plan = pick;
    B.planUntil = frame + P.approachFrames;
    if (B.plan !== 'approach' && reaches(B.plan, d, h) && Math.abs(brain.angle) <= RB_AI.attackFaceDeg * D2R) {
      const n = B.plan;
      B.plan = null;
      if (attack(n, frame)) return;
    }
    approach(h, d);
  }
  function approach(h, d) {
    const stop = RB_AI.stop + (h.radius ?? 0.35) * 0.5;
    // the lunge plan stays at its range (it is a leap, not a walk-up)
    const lr = B.plan === 'lunge' ? def.attacks.lunge.range - 0.4 : stop;
    if (d > lr) go(h.actor.x, h.actor.z, d > RB_AI.chargeFrom ? def.move.charge : def.move.combat);
    else face(h);
  }

  // ------------------------------------------------------------------------------------------------ W-43b phase 2
  P2 = createPhase2({ enemy, env, ctx, bus, def, f, S, brain, B, arena, may, go, face, cue, stepFight, rng, anim, has, hero });
  B.p2 = P2;

  // ------------------------------------------------------------------------------------------------ the step
  const step1 = brain.step;
  brain.step = (frame) => {
    step1(frame);
    if (!f.alive || S.defeatedAt >= 0 || enemy.removed) return;
    if (B.hold) {
      stepHold(frame);
      return;
    }
    stepBlind(frame);
    if (!B.active) {
      if (B.pose === 'rise') face(hero());
      return;
    }
    S.mode = B.phase === 'gone' ? 'gone' : 'hunt';
    if (B.phase === 'gone') return;
    if (B.phase === 'retreat') {
      stepRetreat(frame);
      return;
    }
    if (B.phase === 'transition') {
      stepTransition(frame);
      return;
    }
    const k = share();
    if (k <= F.retreat.at && !B.noRetreat) {
      startRetreat(frame);
      return;
    }
    if (B.phase === 1 && k <= T.at) {
      if (startTransition(frame)) return;
    }
    if (B.phase === 2 && P2) {
      P2.step(frame);
      return;
    }
    stepFight(frame);
  };

  /** The arena: the intro is over — the fight starts. */
  B.start = (frame = env.frame ?? 0) => {
    if (B.active) return;
    B.active = true;
    B.pose = null;
    B.startedAt = frame;
    B.nextThink = frame + 30;
    S.mode = 'hunt';
    S.found++;
    brain.state = 'combat';
    f.unaware = false;
    // W-43b: the return's fight starts in phase 2 (in the saddle)
    if (B.returnFight && B.phase === 1) {
      B.phase = 2;
      P2?.begin(frame);
    }
    emit('start', frame);
    if (B.returnFight) emit('phase2', frame, { placeholder: !P2?.mounted, back: true });
  };
  /** The intro's poses: 'crouch' (sniffing on the stage) | 'rise' (stands, turns to the hero). */
  B.pose = 'crouch';
  B.setPose = (kind) => {
    B.pose = kind;
    S.mode = kind === 'crouch' ? 'sniff' : 'hunt';
  };
  /** QA: the next decision is this row (or 'shriek' / 'transition' / 'retreat'). */
  B.force = (name, frame = env.frame ?? 0) => {
    // (QA: the running action is cut, the decision after it is the forced row's)
    if (f.alive && f.act.kind === 'attack' && !B.hold) endAction(f, frame);
    if (name === 'transition') return startTransition(frame);
    if (name === 'retreat') return startRetreat(frame), true;
    // W-43b (QA): phase 2's own picks — 'charge' (#7: the rear, the run), 'ring' (#10), 'dismount' (#12), 'stomp' / 'pass'
    if (P2 && B.phase === 2 && brain.mounted) {
      const M = brain.mounted;
      if (name === 'ride') return P2.qaRide(frame);
      if (name === 'charge') return M.active && M.force('rear', frame);
      if (name === 'ring') return M.active && (P2.st.ring = null, P2.st.rings = 0, P2.st.charges = Math.max(1, P2.st.charges), P2.st.sub = 'ride', true);
      if (name === 'dismount') return M.active && (P2.st.charges = def.fight.phase2.charges, true);
      if (name === 'stomp' || name === 'pass') return M.active && M.force(name, frame);
    }
    B.plan = null;
    B.chain = null;
    return attack(name, frame);
  };
  B.info = () => ({ active: B.active, phase: B.phase, life: S.resolve, share: +share().toFixed(3), plan: B.plan, lastMove: B.lastMove, moves: { ...B.moves }, holds: B.holds, blinds: B.blinds, waits: B.waits, waitKind: B.waitKind, hauls: B.hauls, windowCuts: B.windowCuts, cry85: B.cry85, placeholder: B.phase2Placeholder, back: B.returnFight, p2: P2 && B.phase === 2 ? P2.info() : null, act: f.act.kind === 'attack' ? `${f.act.name}@${f.act.t}` : f.act.kind, inv: !!f.act.invulnerable });

  const dispose1 = enemy.dispose;
  enemy.dispose = () => {
    offHit?.();
    P2?.dispose();
    if (B.hold) release(env.frame ?? 0, true);
    dispose1();
  };
  void D2R;
  return brain;
}
