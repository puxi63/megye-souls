// Ú-10, the drover-boss's AI (W-41e; TERV-2b 4.3, the MO6 camp's mini-boss) [értelmezés]. Data:
// src/data/enemies/drover-boss.js. It IS the brigand family's AI (src/actors/ai/brigand.js createAI with this FAMILY:
// the band, the tokens, the weighted rows, the `next` chain of the double, the hyper armour, the unparryable slam's
// light cue) — what the drover-boss adds:
//   phase 1    #1 the blow, #2 the double (rollable between), #3 the ground slam + its 2 m SHOCK RING round the impact
//              point at the end of the blow's active window, for a hero the maul itself missed (a separate hit through
//              the combat's projectileHit: a roll's i-frames dodge it, a shield takes it); #4 the WHISTLE once (below 85 % HP or after 10 s of fighting): the camp's hidden drovers (the arena's
//              `adds`, passive behind the carts) join the fight
//   phase 2    below `mini.phase2` (50 %) "dühöng": he goes to the camp fire and KICKS it apart (an ember field round
//              it for 3 s, 20 / s — src/actors/drover/fire.js field; the fire goes out), then #5 the HOOKED CHAIN
//              (a 120° lash to 5 m: a crouching hero ducks under it, a cart between them stops it; a landed lash pulls
//              him 2 m in) and the slam is always followed by the blow
// The arena (the spawn option `arena`, or ctx.miniArenas['drover-boss']): { fire: { x, z, handle }, covers: [{ x, z,
// hx, hz, yaw }] (carts / bales: boxes, half sizes), adds: [enemy …] }. Without one: no whistle adds, no kick, no cover.
// Cues: 'mini:cue' { id, mini: 'drover-boss', cue: 'whistle' | 'adds' | 'phase2' | 'toFire' | 'kick' | 'whipSignal' |
// 'whip' | 'whipDucked' | 'whipBlocked' | 'ring' , frame, x, y, z, value } (+ the brigand family's 'brigand:cue').
// QA / debug: brain.mini (the state), brain.special(name), brain.force(row) (the brigand's), brain.passive.
import { isFree, startAttack, startKnockback } from '../../combat/actions.js';
import { getDroverFire } from '../drover/fire.js';
import { createAI as createBandAI, FAMILY as BRIGAND } from './brigand.js';

const D2R = Math.PI / 180;
const COMMON_BR = ['bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'br_shout', 'fin-kneel-victim', 'fin-throw-victim', 'getup', 'hit_knockdown'];
const OWN = ['mb_strike', 'mb_double_1', 'mb_double_2', 'mb_slam', 'mb_whistle', 'mb_kick', 'mb_whip', 'br_maul_guard', 'br_maul_carry'];
/** The clips the drover-boss loads. */
export function clipsOf() {
  return [...COMMON_BR, ...OWN];
}
export const FAMILY = Object.freeze({ clipsOf, sound: BRIGAND.sound, held: Object.freeze({}), sfx: null, row: null });

/** AI-only numbers (frames at 60 Hz, metres). */
export const MB_AI = Object.freeze({
  think: 20,
  whistleBelow: 0.85, //  the whistle below this HP fraction …
  whistleAfter: 600, //   … or after 10 s of fighting
  kickWithin: 1.9, //     at the fire within this he kicks
  toFireMax: 300, //      he gives up the walk to the fire after 5 s (no kick then)
  whipP: 0.45,
  whipGap: 240, //        4 s between two lashes
  pull: Object.freeze({ pull: Object.freeze({ dist: 2, frames: 14 }) }),
  ringY: 0.6,
});

/** Does the segment (ax, az) → (bx, bz) cross a box { x, z, hx, hz, yaw }? (slab test in the box's frame) */
export function segmentHitsBox(ax, az, bx, bz, b) {
  const c = Math.cos(b.yaw || 0);
  const s = Math.sin(b.yaw || 0);
  // world → box local (the box's +x is (cos yaw, −sin yaw), its +z (sin yaw, cos yaw): three's rotation.y)
  const lx = (x, z) => (x - b.x) * c - (z - b.z) * s;
  const lz = (x, z) => (x - b.x) * s + (z - b.z) * c;
  const p0x = lx(ax, az);
  const p0z = lz(ax, az);
  const dx = lx(bx, bz) - p0x;
  const dz = lz(bx, bz) - p0z;
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, h] of [[p0x, dx, b.hx], [p0z, dz, b.hz]]) {
    if (Math.abs(d) < 1e-9) {
      if (p < -h || p > h) return false;
    } else {
      let ta = (-h - p) / d;
      let tb = (h - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const brain = createBandAI(enemy, env, FAMILY);
  if (def.tierLock) enemy.tierLock = true; // (W-57: a mini-boss stays tier A — the scheduler reads enemy.tierLock)
  const fire = getDroverFire(ctx);
  const arena = () => enemy.opts?.arena || ctx.miniArenas?.[def.id] || null;
  const M = {
    phase: 1, whistled: false, kicked: false, toFire: -1, whips: 0, whipAt: -1e9, ducked: 0, blocked: 0, whipHits: 0, ringHits: 0, ringDodged: 0,
    adds: 0, fightFrom: -1, special: null, acted: -1, nextThink: 0, slamBlade: -1, combos2: 0, signals: 0,
  };
  brain.mini = M;

  // the rows without a blade: started as reach-0 copies (the combat sweeps nothing), acted on at their S
  const SPECIAL = {};
  for (const [k, r] of Object.entries(atk)) if (r.noHit) SPECIAL[k] = Object.freeze({ ...r, reach: 0, blade: 0, dmg: 0, poise: 0, base: r });
  // the hits made here (the slam's ring, the chain's lash): their own rows through projectileHit
  const RING = Object.freeze({ ...atk.slam, ...atk.slam.ring, S: 0, A: 1, R: 0, reach: atk.slam.ring.r, parry: false, armor: null, react: null, step: 0, type: 'blunt' });
  const WHIP = Object.freeze({ ...atk.whip, noHit: false, armor: null });
  const actOf = (row, name) => ({ kind: 'attack', name, row, weapon: null, hand: 'main', projectile: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 });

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
  const spark = (x, y, z) => {
    const p = ctx.feel?.particles;
    if (!p) return;
    p.now = (env.frame ?? 0) + 1;
    p.burst('spark', x, y, z, 0, 0.5, 0, 0);
  };

  /** Starts a special row now (the fighter must be free). */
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
    if (name === 'whistle') M.whistled = true;
    if (name === 'kick') M.kicked = true;
    if (name === 'whip') {
      M.whips++;
      M.whipAt = frame;
    }
    return true;
  }
  brain.special = (name) => special(name, env.frame ?? 0);

  // ---- the think beat: the whistle, the way to the fire, the chain
  function think(frame) {
    if (frame < M.nextThink) return;
    M.nextThink = frame + MB_AI.think;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    if (M.fightFrom < 0) M.fightFrom = frame;
    const A = arena();
    const hpK = f.hp / f.hpMax;
    if (!M.whistled && (hpK <= MB_AI.whistleBelow || frame - M.fightFrom >= MB_AI.whistleAfter)) {
      special('whistle', frame);
      return;
    }
    if (M.phase === 2 && !M.kicked && A?.fire && M.toFire >= 0) return; // (walking to the fire: stepToFire)
    if (M.phase === 2 && brain.seen && frame - M.whipAt >= MB_AI.whipGap) {
      const d = brain.dist;
      const w = atk.whip;
      if (d >= w.range[0] && d <= w.range[1] && Math.abs(brain.angle) <= 40 * D2R && rng().next() < MB_AI.whipP) special('whip', frame);
    }
  }

  /** Phase 2's walk to the camp fire (the kick at it); given up after toFireMax. */
  function stepToFire(frame) {
    const A = arena();
    if (M.phase !== 2 || M.kicked || !A?.fire || M.toFire < 0 || !f.alive) return;
    if (frame - M.toFire > MB_AI.toFireMax) {
      M.toFire = -1;
      M.kicked = true; // (no kick: the fire stays)
      return;
    }
    if (!isFree(f)) return;
    const dx = A.fire.x - f.actor.x;
    const dz = A.fire.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d <= MB_AI.kickWithin) {
      f.actor.yaw = Math.atan2(dx, dz);
      M.toFire = -1;
      special('kick', frame);
      return;
    }
    enemy.want.vx = (dx / d) * def.move.charge;
    enemy.want.vz = (dz / d) * def.move.charge;
    enemy.want.yaw = Math.atan2(dx, dz);
    enemy.want.turn = true;
  }

  // ---- the specials' effects at S; the slam's ring; the signals
  function tick(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      M.special = null;
      return;
    }
    // the chain's light cue as a mini cue (QA / sound)
    if (a.name === 'whip' && a.t === atk.whip.signal && M.acted !== -2 - a.start) {
      M.acted = -2 - a.start;
      M.signals++;
      cue('whipSignal', frame); // (the spark on the hand: the brigand AI's signal of an unparryable row)
    }
    // the slam's shock ring: at the end of the blow's active window, unless the maul itself landed (one hit, not two)
    if (a.name === 'slam' && a.t === a.S + a.A && M.slamAt !== a.start) {
      M.slamAt = a.start;
      ring(frame);
    }
    if (!SPECIAL[a.name] || a.row !== SPECIAL[a.name] || a.t < a.S || M.acted === a.start) return;
    M.acted = a.start;
    const A = arena();
    if (a.name === 'whistle') {
      cue('whistle', frame); // W-44b: the whistle comes from the Shire bank (src/audio/director.js SHIRE_CUES)
      const h = brain.target || env.heroes()[0];
      let n = 0;
      for (const e of A?.adds || []) {
        if (n >= (atk.whistle.adds ?? 2) || !e.fighter.alive) continue;
        e.brain.passive = false;
        e.brain.target = h;
        e.brain.alert?.(frame, true);
        e.brain.state = 'combat';
        e.brain.lastSeen = frame;
        n++;
      }
      M.adds = n;
      cue('adds', frame, n);
    } else if (a.name === 'kick' && A?.fire) {
      const F = atk.kick.field;
      const gy = ctx.phys?.terrain?.heightAt?.(A.fire.x, A.fire.z);
      fire.field({ x: A.fire.x, y: Number.isFinite(gy) ? gy : f.actor.y, z: A.fire.z, r: F.r, frames: F.frames, perSec: F.perSec, owner: f }, frame);
      A.fire.handle?.setLit?.(false);
      A.fire.out = true;
      cue('kick', frame);
    } else if (a.name === 'whip') lash(frame);
  }

  function ring(frame) {
    const R = atk.slam.ring;
    const x = f.actor.x + Math.sin(f.actor.yaw) * R.fwd;
    const z = f.actor.z + Math.cos(f.actor.yaw) * R.fwd;
    cue('ring', frame);
    spark(x, f.actor.y + 0.1, z);
    const resolver = ctx.combat?.resolver || f.world?.resolver || null;
    for (const h of env.heroes()) {
      if (!h.alive || (f.act.kind === 'attack' && M.slamBlade === f.act.start)) continue;
      if (Math.hypot(h.actor.x - x, h.actor.z - z) > R.r + (h.radius ?? 0.35)) continue;
      const pact = actOf(RING, 'slamRing');
      const hs = resolver ? resolver.projectileHit(f, pact, h, h.actor.x, h.actor.y + MB_AI.ringY, h.actor.z, frame) : 0;
      if (hs > 0 || pact.hit) M.ringHits++;
      else M.ringDodged++;
    }
  }

  function lash(frame) {
    const W = atk.whip;
    const A = arena();
    const resolver = ctx.combat?.resolver || f.world?.resolver || null;
    cue('whip', frame);
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      const dx = h.actor.x - f.actor.x;
      const dz = h.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > W.reach + (h.radius ?? 0.35) || d < 1e-3) continue;
      const cosA = (dx * Math.sin(f.actor.yaw) + dz * Math.cos(f.actor.yaw)) / d;
      if (cosA < Math.cos((W.deg / 2) * D2R)) continue;
      if (W.high && h.crouching) {
        M.ducked++;
        cue('whipDucked', frame);
        continue;
      }
      if (A?.covers?.some((b) => segmentHitsBox(f.actor.x, f.actor.z, h.actor.x, h.actor.z, b))) {
        M.blocked++;
        cue('whipBlocked', frame);
        continue;
      }
      const pact = actOf(WHIP, 'whip');
      const hs = resolver ? resolver.projectileHit(f, pact, h, h.actor.x, h.actor.y + 1.4, h.actor.z, frame) : 0;
      if ((hs > 0 || pact.hit) && h.alive) {
        M.whipHits++;
        // the pull: knocked TOWARDS him (startKnockback pushes away from a point: the point behind the hero)
        if (h.act.kind !== 'block' && h.act.kind !== 'parry') startKnockback(h, 'pull', h.actor.x + dx, h.actor.z + dz, MB_AI.pull);
      }
    }
  }

  brain.ringNow = () => ring(env.frame ?? 0); // (QA: the ring alone, without the maul)
  // the slam's blade landed: no ring on top of it
  bus?.on('combat:hit', (e) => {
    if (enemy.removed || e.attacker !== f || e.rowName !== 'slam') return;
    M.slamBlade = f.act.start;
  });

  // phase 2: the slam always followed by the blow
  const step0 = brain.step;
  brain.step = (frame) => {
    fire.step(frame);
    if (f.alive && M.phase === 1 && f.hp <= f.hpMax * (def.mini?.phase2 ?? 0.5)) {
      M.phase = 2;
      cue('phase2', frame);
      const A = arena();
      if (A?.fire && !A.fire.out) {
        M.toFire = frame;
        cue('toFire', frame);
      } else M.kicked = true;
    }
    if (f.alive) think(frame);
    step0(frame);
    if (f.alive) {
      stepToFire(frame);
      tick(frame);
      const a = f.act;
      if (M.phase === 2 && a.kind === 'attack' && a.name === 'slam' && a.t === a.endT - 1 && !brain.br.next) {
        brain.br.next = { name: 'strike' };
        M.combos2++;
      }
    }
  };
  return brain;
}
