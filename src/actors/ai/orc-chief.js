// Ú-18, the orc chief's AI (W-51c; TERV-2b 4.3 Ú-18, the mini-boss of gate K8+ before the V05 troll cave) [kánon-szó:
// "ork-főnök", FR II/5; this one is ours]. Data: src/data/enemies/orc-chief.js. It IS the orc AI (src/actors/ai/orc.js:
// the brigand family's AI with the orcs' FAMILY — the band, the tokens, the weighted rows, the `next` chain, the
// shield, the hyper armour, the unparryable rows' glow; + the W-51c tactics: the retimed clip aliases, the rows
// without a blade). What the chief adds:
//   phase 1    #1 the wide cut, #2 the chain of three, #3 the SHIELD RUSH (3–8 m, knockdown, HA), #6 the GRAB (thrown
//              down), the front block with the shield
//   #4 horn    below 80 % and below 50 % HP (twice per fight): `horn.adds` small orcs come out of the tents — the
//              arena's `adds` (passive until called, like the drover-boss's whistle)
//   #5 kick    the camp fire within `kick.within` m and the hero in front within the cone: the embers kicked at him —
//              a 6 m cone (± deg) through the combat's projectileHit (rolled through) + the burning (fire.js burn)
//   phase 2    below `mini.phase2` (40 %): the shield is thrown away (no block, the prop gone), +20 % speed, the chain
//              becomes four blows (chain2 → chain3p2 → chain4), the rush is gone
// The arena (spawn option `arena`, or ctx.miniArenas['orc-chief']): { fire: { x, z, handle }, adds: [enemy …] }.
// Without one: no adds, no kick. The mini-fight glue (boss bar, the 50 % memory, the reward) is the host's:
// src/actors/minis/encounter.js bindMini — or the kill handler with data/drops.js KILL_MINIS (W-52b decides; not both).
// Cues: 'mini:cue' { id, mini: 'orc-chief', cue: 'horn' | 'adds' | 'phase2' | 'shieldDrop' | 'kick', frame, x, y, z,
// value } (+ 'brigand:cue', 'orc:cue'). QA / debug: brain.mini (the state), brain.orcSpecial(name), brain.force(row).
import { isFree } from '../../combat/actions.js';
import { clipsOf as orcClipsOf, createAI as createOrcAI } from './orc.js';

const D2R = Math.PI / 180;

/** The clips the chief loads (the orcs' common list + its alias sources). */
export function clipsOf(def) {
  return orcClipsOf(def);
}

/** AI-only numbers (frames at 60 Hz, metres). */
export const OC_AI = Object.freeze({
  think: 20,
  kickP: 0.5,
  hornAfter: 900, // (the first horn also after 15 s of fighting)
});

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || f.world?.bus || null;
  const rng = () => enemy.rng || env.rng;
  const brain = createOrcAI(enemy, env);
  const T = brain.orcT;
  const S = brain.br;
  if (def.tierLock) enemy.tierLock = true; // (W-57: a mini-boss stays tier A)
  const K = def.scale ?? 1;
  if (enemy.root?.scale && K !== 1) enemy.root.scale.setScalar(K);
  const anim = enemy.anim || null;
  if (anim && anim.locomotion && (def.sizeK ?? 1) !== 1) {
    const loco0 = anim.locomotion.bind(anim);
    const sk = def.sizeK;
    anim.locomotion = (s, d, st, yr) => loco0(s / sk, d, st, yr);
  }
  const arena = () => enemy.opts?.arena || ctx.miniArenas?.[def.id] || null;
  const M = { phase: 1, horns: 0, adds: 0, kicks: 0, kickAt: -1e9, kickHits: 0, kickDodged: 0, chains4: 0, shieldDropped: false, fightFrom: -1, nextThink: 0, rushSkipped: 0 };
  brain.mini = M;

  const CUE = { id: enemy.id, mini: def.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 1.6;
    CUE.z = f.actor.z;
    CUE.value = value;
    bus?.emit('mini:cue', CUE);
  }

  // ---- #4 the horn: the tents' small orcs join
  T.effects.horn = (row, frame) => {
    M.horns++;
    cue('horn', frame, M.horns);
    const h = brain.target || env.heroes()[0];
    let n = 0;
    for (const e of arena()?.adds || []) {
      if (n >= (row.adds ?? 2) || e.removed || !e.fighter.alive || !e.brain?.passive) continue;
      e.brain.passive = false;
      e.brain.target = h;
      e.brain.lastSeen = frame;
      e.brain.alert?.(frame, true);
      e.brain.state = 'combat';
      n++;
    }
    M.adds += n;
    cue('adds', frame, n);
    try {
      ctx.orcSfx?.play?.('orc_shout', f.actor.x, f.actor.y + 1.8, f.actor.z, 3);
    } catch {
      // the bank may not be decoded yet
    }
  };
  // ---- #5 the fire kick: the cone of embers
  const KICK = Object.freeze({ ...atk.kick, noHit: false, armor: null });
  const actOf = (row, name) => ({ kind: 'attack', name, row, weapon: null, hand: 'main', projectile: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 });
  T.effects.kick = (row, frame) => {
    M.kicks++;
    M.kickAt = frame;
    const C = row.cone;
    const resolver = ctx.combat?.resolver || f.world?.resolver || null;
    const A = arena();
    cue('kick', frame);
    // the sparks along the cone's axis
    const p = ctx.feel?.particles;
    if (p) {
      p.now = frame + 1;
      for (let i = 1; i <= 3; i++) p.burst('spark', f.actor.x + Math.sin(f.actor.yaw) * i * 1.6, f.actor.y + 0.6, f.actor.z + Math.cos(f.actor.yaw) * i * 1.6, 0, 0.6, 0, 0);
    }
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      const dx = h.actor.x - f.actor.x;
      const dz = h.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > C.r + (h.radius ?? 0.35) || d < 1e-3) continue;
      if ((dx * Math.sin(f.actor.yaw) + dz * Math.cos(f.actor.yaw)) / d < Math.cos(C.deg * D2R)) continue;
      const pact = actOf(KICK, 'kick');
      const hs = resolver ? resolver.projectileHit(f, pact, h, h.actor.x, h.actor.y + 1.0, h.actor.z, frame) : 0;
      // (the burning on a landed kick: the tactics' 'combat:hit' listener — the row has `burn`)
      if (hs > 0 || pact.hit) M.kickHits++;
      else M.kickDodged++;
    }
    void A;
  };

  // ---- phase 2: no rush; the chain of four
  const pick0 = brain.pickAttack;
  brain.pickAttack = (b = brain) => {
    const k = pick0(b);
    if (k && atk[k]?.phase && atk[k].phase !== M.phase) {
      M.rushSkipped++;
      return null;
    }
    return k;
  };

  function think(frame) {
    if (frame < M.nextThink) return;
    M.nextThink = frame + OC_AI.think;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    if (M.fightFrom < 0) M.fightFrom = frame;
    const hpK = f.hp / f.hpMax;
    const H = atk.horn;
    if (M.horns < H.times && (hpK <= H.below[M.horns] || (M.horns === 0 && frame - M.fightFrom >= OC_AI.hornAfter))) {
      if (T.start('horn', frame)) return;
    }
    const A = arena();
    const Kk = atk.kick;
    if (A?.fire && !A.fire.out && frame - M.kickAt >= Kk.cooldown && Math.hypot(A.fire.x - f.actor.x, A.fire.z - f.actor.z) <= Kk.within) {
      const h = brain.target;
      const d = brain.dist;
      if (d <= Kk.cone.r && Math.abs(brain.angle) <= Kk.cone.deg * D2R && rng().next() < OC_AI.kickP) {
        f.actor.yaw = Math.atan2(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
        T.start('kick', frame);
      }
    }
  }

  function enterPhase2(frame) {
    M.phase = 2;
    cue('phase2', frame);
    // the shield thrown away: no block, the prop gone
    f.guard = null;
    M.shieldDropped = true;
    const off = enemy.kit?.off;
    if (off) off.visible = false;
    else enemy.kit?.ready?.then((kit) => kit.off && (kit.off.visible = false)).catch(() => {});
    cue('shieldDrop', frame);
  }

  // the faster gait of phase 2 (the walk wish persists between thinks: undo last step's scaling first — orc.js's way)
  const scaled = { on: false, vx: 0, vz: 0, ox: 0, oz: 0 };
  const step0 = brain.step;
  brain.step = (frame) => {
    if (scaled.on && enemy.want.vx === scaled.vx && enemy.want.vz === scaled.vz) {
      enemy.want.vx = scaled.ox;
      enemy.want.vz = scaled.oz;
    }
    scaled.on = false;
    if (f.alive && M.phase === 1 && f.hp <= f.hpMax * (def.mini?.phase2 ?? 0.4)) enterPhase2(frame);
    if (f.alive) think(frame);
    step0(frame);
    if (!f.alive) return;
    // phase 2: the chain's third blow recovers into a fourth
    if (M.phase === 2 && S.next && S.next.name === 'chain3') {
      S.next = { name: 'chain3p2' };
      M.chains4++;
    }
    if (M.phase === 2) {
      const k = def.phase2?.speed ?? 1.2;
      scaled.ox = enemy.want.vx;
      scaled.oz = enemy.want.vz;
      enemy.want.vx *= k;
      enemy.want.vz *= k;
      scaled.vx = enemy.want.vx;
      scaled.vz = enemy.want.vz;
      scaled.on = true;
    }
  };
  return brain;
}
