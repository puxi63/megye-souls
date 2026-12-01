// Ú-5 the warg and the warg leader, Ú-22 the great grey warg-leader (W-51b; TERV-2 11.2, 7.7 VE-08…12, 14.1 W-51b
// "szorítás-MI a peremen; perem-leesés mindig jelzett"; TERV-2b 4.2 #29 / #31, the Ú-22 sheet) — on the W-13f wolf AI
// (src/actors/ai/wolf.js: the senses, the ring, the tokens, the lunge, the hit-and-run, the fire; its animator),
// the way the white wolves stand on it (wolf-white.js). Data: src/data/enemies/warg.js, warg-leader.js,
// warg-grey-leader.js. What the wargs add:
//   size       the wolf rig × 1.35 … 1.6: the stride follows the size (the locomotion speed ÷ scale: no foot slide)
//   PIN        at a ledge (the area's `ctx.wargArena.ledges`, src/actors/wolf/pack.js): the hero within LEDGE.pinR of an
//              edge → `pack.pin` every step: the ring is dealt on the LANDWARD side (2 in front, 1 on the flank along
//              the edge) and tightens 5.5 → 3.6 m over 6 s — the pack herds him back towards the drop
//   WARNING    (pack.js createLedgeWatch, one per scene) the hero within 3.5 m of the edge with wargs on him: the edge
//              crumbles (dust over the brink every 12 f), 'warg:ledge' { phase: 'warn' } for the area's strip, a light
//              rumble; within 1.4 m 'danger' (every 6 f, a stronger rumble). THE RAIL: until the warning has shown for
//              LEDGE.lead (60) frames, no step — a drag, a knockback, his own roll — takes him past 0.35 m of the edge.
//              Over it after that: 'warg:ledgeFall' + ctx.wargArena.onFall(hero, edge, frame, warnedFrames) (the area
//              owns the fall: TERV 4.3, > 10 m lethal)
//   #4 DRAG    the leg grab in place of a bite / flank bite (more often by a ledge): landed (not blocked), the hero is
//              HELD for 90 f (presses −8 f each), 15 / s, dragged 0.8 m/s — towards the edge when one is within 6 m
//              AND its warning has shown ≥ 60 f, else backwards (away from the warg). Its D-20 glow: a bluish glint at
//              the jaws at f10 (the row's `signal`)
//   keep       a warg's own steps never take it within LEDGE.keep of an edge; a blow of the hero's (a knockback, the
//              keep-away shove, the shield bash) can push it over: it FALLS (dies; TERV-2b #8 "a varg a szakadékba
//              lökhető")
//   leader #5  the HOWL (cd 20 s, with a pack): its pack within 30 m +15 % damage for 10 s (fighter.dealtMul)
//   Ú-22  #6   the WEDGE (cd 16 s, a ledge within 8 m of the hero): 60 f of a dust chevron on the ground from it through
//              the hero's spot to the edge, 2 wargs on the wings; then its charge (knockdown towards the drop) and the
//              wings' pounces · #7 the MOON HOWL (+15 % for 12 s, the hero's fear +20) · below 30 % it LEAPS INTO the
//              fire ring once (the campfire rule broken one time)
// Nothing on a hero lying on the ground or inside a lit campfire's ring (the wolves' own fairness rules hold), except
// Ú-22's one leap.
// Cues: 'warg:cue' { id, cue, frame, x, y, z, value } — 'drag' | 'dragSignal' | 'hold' | 'release' | 'howl' | 'buff' |
// 'wedge' | 'wedgeMark' | 'charge' | 'fireJump' | 'fall' | 'ledgeWarn' | 'ledgeDanger'; 'warg:ledge' { id (hero), phase,
// frame, px, pz, nx, nz, d }; 'warg:ledgeFall' { id, hero (bool), frame, warned, drop, x, z }.
// QA / debug: brain.warg (the state + stats), brain.special('howl' | 'wedge'), brain.warg.hold.
import { endAction, isFree, startAttack, startDeath, startEnemyReaction, startStagger } from '../../combat/actions.js';
import { getFear } from '../rider/fear.js';
import { edgeNear, LEDGE, ledgesOf, ledgeWatchOf } from '../wolf/pack.js';
import { createAI as createWolfAI, createAnimator as createWolfAnimator } from './wolf.js';

/** AI-only numbers (frames at 60 Hz, metres). */
export const WARG_AI = Object.freeze({
  think: 20,
  engagedR: 14, //        a warg this close (in combat, on him) makes the ledge watch run for a hero
  dragEvery: 240, //      at most one leg grab per warg in this long
  dragP: Object.freeze([0.2, 0.5]), // the share of the bites that are grabs: in the open, by a ledge
  holdPull: 0.25, //      the held hero is pulled at most this far per step towards his point
  squeezeEvery: 15,
  releaseRecover: 24,
  mashCmds: Object.freeze(['roll', 'light', 'heavy', 'offhand', 'skill', 'jump', 'interact', 'useItem']),
  packR: 30,
  firstHowl: 240, //      no howl in the first 4 s of a fight
  wingSpeed: 7.5, //      the wedge's wings run to their spots (m/s)
  markEvery: 6, //        the wedge's dust chevron
  fallSink: 0.06, //      a fallen warg sinks out of sight (m / step, the area's drop does the rest)
  rumbleWarn: Object.freeze({ ms: 120, weak: 0.25, strong: 0.05 }),
  rumbleDanger: Object.freeze({ ms: 220, weak: 0.45, strong: 0.35 }),
});
const NEVER = Object.freeze({ roll: 'never', skill: 'never', offhand: 'never', light: 'never', heavy: 'never', item: 'never' });

/** The wolf rig's animator; the stride follows the size (a warg × 1.35 takes longer strides: speed ÷ scale). */
export function createAnimator(ctx, character, def, actor) {
  const anim = createWolfAnimator(ctx, character, def, actor);
  const s = def.scale ?? 1;
  const loco = anim.locomotion;
  if (s !== 1 && typeof loco === 'function') anim.locomotion = (v, ...rest) => loco.call(anim, (v || 0) / s, ...rest);
  return anim;
}

const isWarg = (e) => !!(e && e.brain && e.brain.warg);

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const rng = () => enemy.rng || env.rng;
  const rnd = () => (rng() ? rng().next() : 0.5);
  const brain = createWolfAI(enemy, env);
  const S = brain.wolf;
  const pack = brain.pack;
  if (def.tierLock) enemy.tierLock = true; // (W-57: the mini-boss stays tier A)
  const W = {
    hold: null, lastHold: null, dragAt: -1e9, drags: 0, holds: 0, escapes: 0, dragged: 0, towardsEdge: 0,
    pinFrom: -1, pins: 0, pinFrames: 0, fell: false, falls: 0, keeps: 0,
    howls: 0, buffed: 0, howlAt: -1e9, wedges: 0, wedgeAt: -1e9, wedge: null, fireJumps: 0, lastHolds: 0,
    buffUntil: -1, buffK: 1, spot: null, spotUntil: -1, held: false,
    special: null, acted: -1, nextThink: 0, fightFrom: -1, cueCount: 0, lastCue: null,
  };
  brain.warg = W;

  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 0.9;
    CUE.z = f.actor.z;
    CUE.value = value;
    W.cueCount++;
    W.lastCue = name;
    bus?.emit('warg:cue', CUE);
  }
  const P = () => ctx.feel?.particles || null;
  function puff(kind, x, y, z, dx = 0, dy = 0.3, dz = 0, k = 0) {
    const p = P();
    if (!p) return;
    p.now = (env.frame ?? 0) + 1;
    p.burst(kind, x, y, z, dx, dy, dz, k);
  }
  const heroes = () => env.heroes();
  const mates = () => (ctx.actors?.enemies || env.enemies?.() || []).filter((e) => e !== enemy && e.fighter.alive && e.brain?.pack && e.brain.pack === pack);

  // ---------------------------------------------------------------------------------------------- #4 the drag
  const DRAG = atk.legDrag?.drag || null;
  const prevRemap = brain.remap;
  brain.remap = (name, frame) => {
    if (prevRemap) name = prevRemap(name, frame) || name;
    if ((name !== 'bite' && name !== 'hamstring') || !DRAG || W.hold) return name;
    if (frame - W.dragAt < WARG_AI.dragEvery) return name;
    const h = brain.target;
    const ledges = ledgesOf(ctx);
    const near = h && ledges && (edgeNear(ledges, h.actor.x, h.actor.z, EN)?.d ?? 99) <= DRAG.toEdge;
    if (rnd() < WARG_AI.dragP[near ? 1 : 0]) {
      W.dragAt = frame;
      W.drags++;
      cue('drag', frame, near ? 1 : 0);
      return 'legDrag';
    }
    return name;
  };
  const EN = {};

  bus?.on('combat:hit', (e) => {
    if (enemy.removed || e.attacker !== f) return;
    const v = e.victim;
    if (e.rowName !== 'legDrag' || !v || v.team !== 'player' || !v.alive || W.hold || e.guard) return;
    beginHold(v, e.frame);
  });
  function beginHold(v, frame) {
    W.hold = { victim: v, left: DRAG.frames, presses: 0, start: frame, dragged: 0, edge: 0, damage: 0 };
    W.holds++;
    startEnemyReaction(v, 'critted', frame); // held: no action, nothing else lands on it
    v.act.target = f;
    v.speed = 0;
    v.sprintFrames = 0;
    v.knock.f = v.knock.frames;
    f.world?.bufferOf?.(v)?.beginAction(NEVER);
    f.act.endT = 1e9;
    if (enemy.anim) {
      enemy.anim.play('wolf_headlow', { blend: 5, loop: true, from: 30 });
      enemy.anim.ctl.crouch = 0.55;
    }
    bus?.emit('rumble', { player: v.player, kind: 'wightGrab' });
    cue('hold', frame);
  }
  function stepHold(frame) {
    const H = W.hold;
    const v = H.victim;
    if (!f.alive || f.act.kind !== 'attack' || f.act.name !== 'legDrag' || !v.alive || v.act.kind !== 'critted') {
      release(frame, true);
      return;
    }
    const it = f.world?.getIntent ? f.world.getIntent(v.player) : null;
    if (it && it.cmd) {
      let n = 0;
      for (const k of WARG_AI.mashCmds) if (it.cmd[k]) n++;
      if (n) {
        H.presses += n;
        H.left -= DRAG.perPress * n;
      }
    }
    H.left--;
    // the bite worried: perSec, never below 1 HP [értelmezés: the grab does not kill — the fall may]
    if ((frame - H.start) % WARG_AI.squeezeEvery === 0) {
      const d = (DRAG.perSec * WARG_AI.squeezeEvery) / 60;
      const before = v.hp;
      v.hp = Math.max(1, v.hp - d);
      H.damage += before - v.hp;
    }
    // the drag: towards the edge (one within toEdge m, its warning shown ≥ LEDGE.lead), else away from the warg
    const ledges = ledgesOf(ctx);
    const e = ledges ? edgeNear(ledges, v.actor.x, v.actor.z, EN) : null;
    const watch = ledges ? ledgeWatchOf(ctx) : null;
    let dx;
    let dz;
    if (e && e.d <= DRAG.toEdge && watch.warned(v, frame) >= LEDGE.lead) {
      dx = e.nx;
      dz = e.nz;
      H.edge++;
    } else {
      dx = v.actor.x - f.actor.x;
      dz = v.actor.z - f.actor.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    const step = DRAG.speed / 60;
    const mx = dx * step;
    const mz = dz * step;
    v.move.x = mx;
    v.move.z = mz;
    if (v.body) v.body.setMove(mx, mz);
    H.dragged += step;
    // the warg follows its grip (its own keep rule still holds)
    enemy.want.vx = 0;
    enemy.want.vz = 0;
    f.move.x = mx;
    f.move.z = mz;
    if (enemy.body) enemy.body.setMove(mx, mz);
    // (W-70: following its grip, its nose / hindquarters still stop at a collider — the hero is dragged, not the warg
    // into a hedge; the ledge rules below are untouched)
    if (enemy.groundSense) enemy.groundSense.clamp(frame);
    if (H.left <= 0) release(frame, false);
  }
  function release(frame, aborted) {
    const H = W.hold;
    if (!H) return;
    W.hold = null;
    const v = H.victim;
    if (v.alive && v.act.kind === 'critted') {
      endAction(v, frame);
      startStagger(v, 'short', frame);
    }
    if (aborted) W.escapes++;
    W.dragged += H.dragged;
    if (H.edge) W.towardsEdge++;
    H.result = aborted ? 'dropped' : 'let go';
    W.lastHold = H;
    if (f.alive && f.act.kind === 'attack' && f.act.name === 'legDrag') f.act.endT = f.act.t + WARG_AI.releaseRecover;
    if (enemy.anim) enemy.anim.ctl.crouch = 0;
    cue('release', frame, H.presses);
  }

  // ---------------------------------------------------------------------------------------------- specials (leaders)
  const SPECIAL = {};
  for (const k of ['howl']) if (atk[k]) SPECIAL[k] = Object.freeze({ ...atk[k], reach: 0, blade: 0, dmg: 0, poise: 0, base: atk[k] });
  function special(name, frame) {
    const h = brain.target || heroes()[0] || null;
    if (!h || !isFree(f)) return false;
    if (name === 'wedge') return startWedge(frame, h);
    const row = SPECIAL[name];
    if (!row) return false;
    f.aiTarget = h;
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    W.special = name;
    W.acted = -1;
    if (name === 'howl') {
      W.howlAt = frame;
      W.howls++;
      cue('howl', frame);
    }
    return true;
  }
  brain.special = (name) => special(name, env.frame ?? 0);

  /** The buff on a warg (its own step restores it). */
  function buffOn(e, frame, B) {
    const X = e.brain.warg;
    const fi = e.fighter;
    if (!(X.buffUntil > frame)) {
      X.buffBase = fi.dealtMul ?? null;
      fi.dealtMul = (fi.dealtMul || 1) * B.dmg;
    }
    X.buffUntil = frame + B.frames;
  }

  /** #6 the wedge: the mark, the wings, the charge (the wolf AI's own move start: the crouch → spring clip). */
  function startWedge(frame, h) {
    const R = atk.wedge;
    const ledges = ledgesOf(ctx);
    const e = ledges ? edgeNear(ledges, h.actor.x, h.actor.z, EN) : null;
    if (!R || !e || e.d > R.within || e.d < 0) return false;
    if (!brain.attack('wedge', frame)) return false;
    W.wedgeAt = frame;
    W.wedges++;
    const lx = -e.nx;
    const lz = -e.nz;
    // the wings: the two nearest free mates to spots behind the tip, ± spread across the line
    const list = mates().filter((m) => isWarg(m) && isFree(m.fighter) && !m.brain.warg.hold);
    list.sort((a, b) => Math.hypot(a.actor.x - f.actor.x, a.actor.z - f.actor.z) - Math.hypot(b.actor.x - f.actor.x, b.actor.z - f.actor.z));
    const wings = list.slice(0, R.wings);
    const back = Math.max(4.5, Math.hypot(f.actor.x - h.actor.x, f.actor.z - h.actor.z) + 1.5);
    wings.forEach((m, i) => {
      const s = i % 2 ? 1 : -1;
      const X = m.brain.warg;
      X.spot = { x: h.actor.x + lx * back + -lz * s * R.spread, z: h.actor.z + lz * back + lx * s * R.spread, face: { x: h.actor.x, z: h.actor.z } };
      X.spotUntil = frame + R.S;
      X.held = !m.brain.passive;
      m.brain.passive = true;
      m.brain.state = 'combat';
      m.brain.target = h;
      if (m.brain.wolf) {
        m.brain.wolf.retreat = null;
        m.brain.wolf.flee = null;
      }
    });
    W.wedge = { x0: f.actor.x, z0: f.actor.z, px: e.px, pz: e.pz, hx: h.actor.x, hz: h.actor.z, y: h.actor.y, wings, start: frame, next: frame, released: false };
    cue('wedge', frame, wings.length);
    return true;
  }
  function tickWedge(frame) {
    const G = W.wedge;
    if (!G) return;
    const a = f.act;
    const R = atk.wedge;
    const live = a.kind === 'attack' && a.name === 'wedge';
    // the dust chevron on the ground (the mark): the tip's line to the edge's foot point, the wings' lines to the hero
    if (live && a.t < R.S && frame >= G.next) {
      G.next = frame + WARG_AI.markEvery;
      const k = ((frame - G.start) % 30) / 30;
      const lines = [[G.x0, G.z0, G.px, G.pz]];
      for (const m of G.wings) if (m.brain.warg.spot) lines.push([m.brain.warg.spot.x, m.brain.warg.spot.z, G.hx, G.hz]);
      for (const [x0, z0, x1, z1] of lines) for (let i = 0; i < 4; i++) {
        const u = (i + k) / 4;
        puff('crumble', x0 + (x1 - x0) * u, G.y + 0.05, z0 + (z1 - z0) * u, 0, 0.2, 0, 0);
      }
      if (frame === G.start) bus?.emit('warg:cue', { ...CUE, cue: 'wedgeMark', frame, value: R.S, line: lines });
    }
    // the wings pounce so that their spring meets the tip's charge
    if (live && !G.released && a.t >= R.S - (G.wings[0]?.def.attacks.lunge?.S ?? 40)) {
      G.released = true;
      for (const m of G.wings) {
        const X = m.brain.warg;
        X.spotUntil = -1;
        if (X.held) m.brain.passive = false;
        X.held = false;
        if (m.fighter.alive) m.brain.force('lunge');
      }
      cue('charge', frame, G.wings.length);
    }
    if (!live) {
      for (const m of G.wings) {
        const X = m.brain.warg;
        X.spotUntil = -1;
        if (X.held) m.brain.passive = false;
        X.held = false;
      }
      W.wedge = null;
    }
  }

  function think(frame) {
    if (frame < W.nextThink) return;
    W.nextThink = frame + WARG_AI.think;
    const h = brain.target;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !h || !h.alive || W.hold) return;
    if (W.fightFrom < 0) W.fightFrom = frame;
    if (S.flee || S.retreat) return;
    const down = h.act.kind === 'stagger' && (h.act.reaction === 'knockdown' || h.act.reaction === 'launch');
    const camp = S.campfireHolds > W.lastHolds;
    W.lastHolds = S.campfireHolds;
    // Ú-22: below 30 % — the one leap into the fire ring
    const FJ = def.fireJump;
    if (FJ && camp && !down && W.fireJumps < FJ.times && f.hp <= f.hpMax * FJ.below && brain.dist >= FJ.from && brain.dist <= FJ.to) {
      W.fireJumps++;
      brain.face(h);
      brain.force('lunge');
      cue('fireJump', frame);
      return;
    }
    if (down || camp || frame - W.fightFrom < WARG_AI.firstHowl) return;
    const m = mates();
    if (atk.howl && m.length >= 1 && frame - W.howlAt >= atk.howl.cooldown) {
      special('howl', frame);
      return;
    }
    if (atk.wedge && m.length >= 1 && frame - W.wedgeAt >= atk.wedge.cooldown && pack.pin && frame - pack.pin.frame <= 1 && brain.dist <= 9) special('wedge', frame);
  }

  function tickSpecial(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !SPECIAL[a.name] || a.row !== SPECIAL[a.name] || a.t < a.S || W.acted === a.start) return;
    W.acted = a.start;
    if (a.name === 'howl') {
      const B = atk.howl.buff;
      let n = 0;
      for (const e of [enemy, ...mates()]) {
        if (!isWarg(e) || Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) > B.r) continue;
        buffOn(e, frame, B);
        n++;
      }
      W.buffed = n;
      cue('buff', frame, n);
      if (B.fear) {
        // (the burst finds the heroes within its radius itself)
        getFear(ctx)?.burst?.(f.actor.x, f.actor.z, B.fear, B.fearR, frame);
        W.fearUntil = frame + 600;
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- the step hooks
  // brain.step: the specials' think before, the wing spot / the hold after (the want goes into the body after this)
  const step0 = brain.step;
  brain.step = (frame) => {
    if (f.alive) think(frame);
    step0(frame);
    if (!f.alive) return;
    if (W.spot && frame < W.spotUntil && isFree(f)) {
      const dx = W.spot.x - f.actor.x;
      const dz = W.spot.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4) {
        enemy.want.vx = (dx / d) * WARG_AI.wingSpeed;
        enemy.want.vz = (dz / d) * WARG_AI.wingSpeed;
        enemy.want.yaw = Math.atan2(dx, dz);
      } else {
        enemy.want.vx = 0;
        enemy.want.vz = 0;
        enemy.want.yaw = Math.atan2(W.spot.face.x - f.actor.x, W.spot.face.z - f.actor.z);
      }
      enemy.want.turn = true;
    }
    tickSpecial(frame);
    tickWedge(frame);
    // the D-20 glow of the unparryable grab: a bluish glint at the jaws on its signal frame
    const a = f.act;
    if (a.kind === 'attack' && a.name === 'legDrag' && a.t === (atk.legDrag.signal ?? -1)) {
      const p = P();
      const k = def.scale ?? 1;
      if (p) {
        p.now = frame + 1;
        p.flare(f.actor.x + Math.sin(f.actor.yaw) * 0.95 * k, f.actor.y + 0.45 * k, f.actor.z + Math.cos(f.actor.yaw) * 0.95 * k, 0.35 * k, 1.6, 1.9, 2.6, 20);
      }
      cue('dragSignal', frame);
    }
  };

  // enemy.stepAI (after the want went into the body): the hold, the ledge (pin, watch, rail, keep, fall), the buff
  const ENG = new Set();
  const MV = [0, 0];
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    if (W.hold) stepHold(frame);
    if (W.buffUntil >= 0 && frame >= W.buffUntil) {
      f.dealtMul = W.buffBase ?? undefined;
      if (f.dealtMul === undefined) delete f.dealtMul;
      W.buffUntil = -1;
    }
    if (W.fearUntil > frame) getFear(ctx)?.step?.(frame);
    const ledges = ledgesOf(ctx);
    if (!ledges) return;
    const watch = ledgeWatchOf(ctx);
    // the hero(es): the watch (once per frame), the warning's FX, the fall, the rail (every warg: idempotent)
    for (const h of heroes()) {
      ENG.clear();
      for (const e of ctx.actors?.enemies || env.enemies?.() || [enemy]) {
        if (!isWarg(e) || !e.fighter.alive || e.brain.target !== h) continue;
        if (e.brain.state !== 'combat' && e.brain.state !== 'alert') continue;
        if (Math.hypot(e.actor.x - h.actor.x, e.actor.z - h.actor.z) <= WARG_AI.engagedR) ENG.add(e);
      }
      const first = watch.stateOf(h).frame !== frame;
      const s = watch.step(h, frame, ledges, ENG.size > 0 && h.alive);
      if (first) ledgeFx(h, s, frame);
      if (h.body && h.alive && ENG.size) {
        MV[0] = h.body.moveX;
        MV[1] = h.body.moveZ;
        if (watch.clamp(h, frame, ledges, MV)) {
          h.body.moveX = MV[0];
          h.body.moveZ = MV[1];
        }
      }
    }
    if (!f.alive) {
      if (W.fell && enemy.anim) enemy.anim.ctl.sink = Math.min(3, (enemy.anim.ctl.sink || 0) + WARG_AI.fallSink);
      return;
    }
    // this warg: the pin (its pack's landward ring), the keep, the fall
    const h = brain.target;
    if (h && h.alive && brain.state === 'combat') {
      const e = edgeNear(ledges, h.actor.x, h.actor.z, EN);
      if (e && e.d >= 0 && e.d <= LEDGE.pinR) {
        if (W.pinFrom < 0) {
          W.pinFrom = frame;
          W.pins++;
        }
        W.pinFrames++;
        const t = Math.min(1, (frame - W.pinFrom) / LEDGE.tighten);
        const r = LEDGE.ringR[0] + (LEDGE.ringR[1] - LEDGE.ringR[0]) * t;
        if (!pack.pin || pack.pin.frame !== frame) pack.pin = { frame, nx: e.nx, nz: e.nz, r };
      } else W.pinFrom = -1;
    } else W.pinFrom = -1;
    const knocked = f.knock && f.knock.f < f.knock.frames;
    const me = edgeNear(ledges, f.actor.x, f.actor.z, EN);
    if (me && me.d < -0.1) {
      fall(frame, me);
      return;
    }
    if (!knocked) {
      const nx = f.actor.x + f.move.x;
      const nz = f.actor.z + f.move.z;
      const e = edgeNear(ledges, nx, nz, EN);
      if (e && e.d < LEDGE.keep && f.move.x * e.nx + f.move.z * e.nz > 0) {
        const L = e.ledge;
        const ldx = L.bx - L.ax;
        const ldz = L.bz - L.az;
        const along = (nx - L.ax) * ldx + (nz - L.az) * ldz;
        if (along >= 0 && along <= ldx * ldx + ldz * ldz) {
          const out = f.move.x * e.nx + f.move.z * e.nz;
          f.move.x -= e.nx * out;
          f.move.z -= e.nz * out;
          if (enemy.body) enemy.body.setMove(f.move.x, f.move.z);
          W.keeps++;
        }
      }
    }
  };

  function ledgeFx(h, s, frame) {
    if (s.changed) {
      const e = s.edge;
      bus?.emit('warg:ledge', { id: h.id, player: h.player, phase: s.changed, frame, px: e?.px, pz: e?.pz, nx: e?.nx, nz: e?.nz, d: s.d });
      if (s.changed === 'warn') cue('ledgeWarn', frame, +s.d.toFixed(2));
      if (s.changed === 'danger') cue('ledgeDanger', frame, +s.d.toFixed(2));
      if (s.changed !== 'none') bus?.emit('rumble', { player: h.player ?? 0, kind: s.changed === 'danger' ? WARG_AI.rumbleDanger : WARG_AI.rumbleWarn });
      if (s.changed === 'danger') s.dangerRumble = frame;
    }
    if (s.phase === 'danger' && frame - (s.dangerRumble ?? 0) >= 60) {
      s.dangerRumble = frame;
      bus?.emit('rumble', { player: h.player ?? 0, kind: WARG_AI.rumbleDanger });
    }
    // the crumbling brink: dust over the edge near his foot point
    if (s.phase !== 'none' && s.edge && frame - s.lastFx >= LEDGE.fxEvery[s.phase === 'danger' ? 1 : 0]) {
      s.lastFx = frame;
      const e = s.edge;
      const tx = -e.nz;
      const tz = e.nx;
      const n = s.phase === 'danger' ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * 1.1 + (rnd() - 0.5) * 0.5;
        puff('crumble', e.px + tx * o, h.actor.y + 0.05, e.pz + tz * o, e.nx * 0.6, -0.4, e.nz * 0.6, s.phase === 'danger' ? 1 : 0);
      }
    }
    if (s.fell) {
      const e = s.edge;
      const L = e?.ledge;
      const ev = { id: h.id, hero: true, player: h.player, frame, warned: s.fellWarned, drop: L?.drop ?? 0, x: h.actor.x, z: h.actor.z };
      bus?.emit('warg:ledgeFall', ev);
      ctx.wargArena?.onFall?.(h, e, frame, s.fellWarned);
    }
  }

  /** Pushed over the edge by a blow: it falls (dies; the area's drop takes the body). */
  function fall(frame, e) {
    if (W.hold) release(frame, true);
    W.fell = true;
    W.falls++;
    f.hp = 0;
    startDeath(f, frame);
    cue('fall', frame);
    bus?.emit('warg:ledgeFall', { id: enemy.id, hero: false, frame, warned: -1, drop: e.ledge?.drop ?? 0, x: f.actor.x, z: f.actor.z });
    ctx.wargArena?.onEnemyFall?.(enemy, e, frame);
  }

  return brain;
}
