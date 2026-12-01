// Ú-19, the wolf-rider (W-51d; TERV-2b 4.2 #30, the Ú-19 sheet, 4.5 P-V2, 4.8) — an orc on a warg, TWO fighters:
//   the MOUNT   (this module's createAI, data src/data/enemies/wolfrider.js default) — the W-51b warg AI
//               (src/actors/ai/warg.js on the W-13f wolf AI: its senses, its pack, the W-70 ground filter
//               src/actors/wolf/dogmove.js through enemy.groundSense, the W-51b ledge rules) untouched underneath; while
//               it carries its rider it does not take the wolves' tokens (its wolf hunt is held `passive` in combat)
//               and its walk wish is the MOUNTED MODE's:
//                 circle   round the hero at 12–18 m (its own radius), a canter, always the same way round (the
//                          rider's lance side — the right — towards the hero)
//                 arc      #3 the CHARGE ARC: ~20 m round the hero at the gallop, closing in to the pass line (the hero
//                          `passLat` m off its right flank); a snarl cue and a dust streak along its first metres; the
//                          rider's #1 LANCE starts so that its active frames meet the pass; a short run on, then out to
//                          the circle again. One rider of a pair at a time (ctx.wolfriderTurn), a cooldown per rider
//                 bite     #2: the hero standing in the galloping warg's path (≤ 2 m, ± 35°) → the warg's `rideBite`
//               Not on a hero lying on the ground; the fire / the retreat of the wolf AI win over the mounted mode.
//               The rider gone (knocked off, killed, despawned): the mount is a plain warg from that step on.
//   the RIDER   (createRiderAI below; the sheet WOLFRIDER_ORC — the W-13e small orc, HP 200, the lance) spawned by the
//               mount through the actor world (`opts.rider: false` → none). Mounted: no physics body of its own (it
//               sits on the warg: its feet point is pinned to the saddle every step, the render root to the warg's
//               rendered root), the seated clip `rider_mounted` (the Black Rider's, humanoid27), no foot IK, its own
//               small hurtbox above the warg's back (MOUNT.hurtbox), the fighter height MOUNT.height (a throw aimed at
//               him flies over the warg), `boss` while mounted (no backstab / ambush / shove on the saddle).
//               THE REACH RULE (TERV "ugró, feltöltött, dobás, nyíl, lángcsóva éri el"; as the mounted Black Rider,
//               rider-mounted.js): only a jump attack, a charged blow, a throw / an arrow or fire (not the plain torch
//               blow) reach him — any other blow is FENDED (a 'block' contact: 0 damage; the warg takes the blades
//               that reach it). A blow that reaches him KNOCKS HIM OFF: its damage, the knockdown beside the warg (the
//               side away from the attacker), then the small orc's own band AI (orc.js). The mount killed under him:
//               he jumps off on his feet (a short flinch).
// Cues: 'wolfrider:cue' { id, cue, frame, value } — 'arc' | 'lance' | 'pass' | 'bite' | 'fended' | 'knockOff' |
// 'riderKilled' | 'jumpOff' | 'riderLost' | 'mounted'.
// QA / debug: mount brain.wolfrider (the state, stats, `rider`, `arcNow()`), rider brain.rider (its state, `knockOff`).
import { isFree, startAttack, startEnemyReaction, wrapAngle } from '../../combat/actions.js';
import { WOLFRIDER_ORC } from '../../data/enemies/wolfrider.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createAI as createOrcAI } from './orc.js';
import { createAI as createWargAI, createAnimator as createWargAnimator } from './warg.js';

const D2R = Math.PI / 180;
const REACH = Object.freeze(['charged', 'jumpHeavy', 'flameSweep']);

/** The mount's animator: the warg's (the wolf rig, the stride by the size). */
export function createAnimator(ctx, character, def, actor) {
  return createWargAnimator(ctx, character, def, actor);
}

/** The seated clip of the rider (the Black Rider's mounted pose, humanoid27). */
export const RIDER_CLIPS = Object.freeze(['rider_mounted']);

// ------------------------------------------------------------------------------------------------ pure helpers
/**
 * Does a hit on the mounted rider reach HIM? A jump attack, a charged blow, a throw / an arrow, fire (a fire spell, the
 * flame sweep — not the plain torch blow). `act` = the attacker's action (or the projectile's record), `row` its row.
 */
export function reachesRider(act, row, reach = REACH) {
  const a = act || {};
  const r = row || {};
  if (a.projectile || r.air) return true;
  if (reach.includes(a.name)) return true;
  if (r.type === 'fire' && !(a.weapon && a.weapon.class === 'torch')) return true;
  return false;
}

/**
 * One step of the charge arc (polar round the hero): the warg at (x, z), the hero at (hx, hz); `s` the arc metres run
 * so far of `len`; the radius eases from r0 to `lat`. Writes out { vx, vz } (m/s) and returns the radius now. The
 * tangential way is +1: e_φ = (−e_ρz, e_ρx) — the hero on the warg's RIGHT (the lance side).
 */
export function arcVelocity(x, z, hx, hz, s, A, r0, out) {
  const dx = x - hx;
  const dz = z - hz;
  const rho = Math.hypot(dx, dz) || 1e-3;
  const ex = dx / rho;
  const ez = dz / rho;
  const v = A.speed;
  const k = Math.min(1, (s + v / 60) / A.len);
  const target = A.passLat + (r0 - A.passLat) * (1 - k) * (1 - k);
  let vr = (target - rho) * 6; // ease to the target radius in ~1/6 s
  const cap = v * 0.8;
  vr = Math.max(-cap, Math.min(cap, vr));
  const vt = Math.sqrt(Math.max(0, v * v - vr * vr));
  out.vx = ex * vr + -ez * vt;
  out.vz = ez * vr + ex * vt;
  return rho;
}

/** The circle step: the canter round the hero at radius r (the lance side in), a radial correction. */
export function circleVelocity(x, z, hx, hz, r, speed, out) {
  const dx = x - hx;
  const dz = z - hz;
  const rho = Math.hypot(dx, dz) || 1e-3;
  const ex = dx / rho;
  const ez = dz / rho;
  const vr = Math.max(-speed, Math.min(speed, (r - rho) * 1.2));
  const vt = Math.sqrt(Math.max(0, speed * speed - vr * vr));
  out.vx = ex * vr + -ez * vt;
  out.vz = ez * vr + ex * vt;
  return rho;
}

const turnOf = (ctx) => ctx.wolfriderTurn || (ctx.wolfriderTurn = { holder: null, until: 0 });

// ------------------------------------------------------------------------------------------------ the MOUNT
export function createAI(enemy, env) {
  const def = enemy.def;
  const M = def.mount;
  const A = M.arc;
  const f = enemy.fighter;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const rnd = () => (enemy.rng || env.rng ? (enemy.rng || env.rng).next() : 0.5);
  const brain = createWargAI(enemy, env);
  enemy.tierLock = true; // (W-57: the pair's saddle pin and the arc need every step)
  const S = brain.wolf;
  const R = {
    rider: null, mounted: false, mode: 'none', arc: null, nextArc: 0, fightFrom: -1, circleR: M.circle[0] + (M.circle[1] - M.circle[0]) * rnd(),
    arcs: 0, passes: 0, lances: 0, bites: 0, lost: null, lostAt: -1, cueCount: 0, lastCue: null, minPass: 99, qaPassive: false, ready: null,
  };
  brain.wolfrider = R;
  const CUE = { id: enemy.id, cue: '', frame: 0, value: 0 };
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.value = value;
    R.cueCount++;
    R.lastCue = name;
    bus?.emit('wolfrider:cue', CUE);
  }
  function puff(x, y, z) {
    const p = ctx.feel?.particles;
    if (!p) return;
    p.now = (env.frame ?? 0) + 1;
    p.burst('crumble', x, y, z, 0, 0.3, 0, 0);
  }

  /** The rider sat on (createRiderAI calls it). */
  R.attach = (rider) => {
    R.rider = rider;
    R.mounted = true;
    R.mode = 'circle';
    cue('mounted', env.frame ?? 0);
  };
  /** The rider is no longer on the warg (knocked off / killed / jumped off / gone): a plain warg from now. */
  R.lose = (frame, why) => {
    if (!R.mounted) return;
    R.mounted = false;
    R.lost = why;
    R.lostAt = frame;
    R.mode = 'none';
    endArc(frame);
    brain.passive = R.qaPassive;
    cue('riderLost', frame);
  };
  R.arcNow = () => {
    R.nextArc = 0;
    R.fightFrom = -1e9;
    const T = turnOf(ctx);
    if (T.holder !== enemy) T.until = 0;
  };

  // the rider (spawned through the actor world; `opts.rider: false` → none — a plain warg on the wolf-rider's sheet)
  if (enemy.opts?.rider !== false && ctx.actors?.spawnEnemy) {
    R.ready = ctx.actors
      .spawnEnemy(WOLFRIDER_ORC, {
        ai: RIDER_AI, mount: enemy, x: enemy.actor.x, z: enemy.actor.z, yaw: enemy.actor.yaw, id: `${enemy.id}-rider`,
        band: enemy.opts?.band, aware: false,
      })
      .then((o) => {
        if (enemy.removed && ctx.actors.enemies.includes(o)) ctx.actors.despawn(o);
        return o;
      })
      .catch((err) => {
        console.warn('wolfrider: the rider not spawned', err);
        return null;
      });
  }

  function endArc(frame) {
    if (!R.arc) return;
    R.arc = null;
    R.nextArc = frame + A.cooldown[0] + (A.cooldown[1] - A.cooldown[0]) * rnd();
    const T = turnOf(ctx);
    if (T.holder === enemy) {
      T.holder = null;
      T.until = frame + A.gap;
    }
  }
  const V = { vx: 0, vz: 0 };
  function steer(vx, vz) {
    const w = enemy.want;
    w.vx = vx;
    w.vz = vz;
    const sp = Math.hypot(vx, vz);
    if (sp > 0.05) {
      w.yaw = Math.atan2(vx, vz);
      w.turn = true;
    }
  }
  const riderFree = () => !!(R.rider && R.rider.fighter.alive && isFree(R.rider.fighter));

  function startArc(frame, h) {
    const T = turnOf(ctx);
    T.holder = enemy;
    const r0 = Math.hypot(f.actor.x - h.actor.x, f.actor.z - h.actor.z);
    R.arc = { s: 0, r0, start: frame, lanced: false, out: -1, min: 99 };
    R.arcs++;
    R.mode = 'arc';
    cue('arc', frame, +r0.toFixed(1));
  }

  function mountedStep(frame) {
    const h = brain.target;
    if (brain.state !== 'combat' || !h || !h.alive) {
      endArc(frame);
      R.fightFrom = -1;
      return;
    }
    if (R.fightFrom < 0) R.fightFrom = frame;
    // the wolf AI's own fear / hit-and-run win (the torch, the fire, the run out after the bite)
    if (S.flee || S.retreat || !isFree(f)) {
      if (S.flee) endArc(frame);
      return;
    }
    const down = h.act.kind === 'stagger' && (h.act.reaction === 'knockdown' || h.act.reaction === 'launch');
    if (R.arc) {
      arcStep(frame, h, down);
      return;
    }
    R.mode = 'circle';
    circleVelocity(f.actor.x, f.actor.z, h.actor.x, h.actor.z, R.circleR, M.circleSpeed, V);
    steer(V.vx, V.vz);
    const T = turnOf(ctx);
    const d = brain.dist;
    if (!down && frame >= R.nextArc && frame - R.fightFrom >= A.first && (!T.holder || T.holder === enemy || !T.holder.fighter?.alive) && frame >= T.until && riderFree() && d >= 7 && d <= 26) startArc(frame, h);
  }

  function arcStep(frame, h, down) {
    const G = R.arc;
    const hx = h.actor.x;
    const hz = h.actor.z;
    if (G.out >= 0) {
      // the run on past the hero, then out
      const yaw = f.actor.yaw;
      steer(Math.sin(yaw) * A.speed, Math.cos(yaw) * A.speed);
      if (frame - G.out >= A.runOut) endArc(frame);
      return;
    }
    const rho = arcVelocity(f.actor.x, f.actor.z, hx, hz, G.s, A, G.r0, V);
    G.min = Math.min(G.min, rho);
    R.minPass = Math.min(R.minPass, rho);
    steer(V.vx, V.vz);
    G.s += A.speed / 60;
    // the dust streak along the arc's first metres (the telegraph on the ground)
    if (frame - G.start < A.markFrames && (frame - G.start) % A.mark === 0) {
      const yaw = Math.atan2(V.vx, V.vz);
      for (let i = 1; i <= 3; i++) puff(f.actor.x + Math.sin(yaw) * i * 1.6, f.actor.y + 0.05, f.actor.z + Math.cos(yaw) * i * 1.6);
    }
    // #1: the lance's startup so that its active frames meet the pass
    const L = R.rider?.def?.attacks?.lance;
    const left = Math.max(0, A.len - G.s) / A.speed * 60;
    if (L && !G.lanced && !down && left <= L.S + 2 && riderFree()) {
      G.lanced = R.rider.brain.rider.lance(frame, h);
      if (G.lanced) {
        R.lances++;
        cue('lance', frame);
      }
    }
    // #2: the hero in the galloping warg's path → the bite
    const dx = hx - f.actor.x;
    const dz = hz - f.actor.z;
    const dd = Math.hypot(dx, dz);
    if (!down && dd <= A.biteWithin && Math.abs(wrapAngle(Math.atan2(dx, dz) - f.actor.yaw)) <= A.biteDeg * D2R && brain.attack('rideBite', frame)) {
      R.bites++;
      cue('bite', frame);
      endArc(frame);
      return;
    }
    if (G.s >= A.len) {
      G.out = frame;
      R.passes++;
      cue('pass', frame, +G.min.toFixed(2));
    }
  }

  const step0 = brain.step;
  brain.step = (frame) => {
    // (mounted, in combat: the wolf hunt holds off — no tokens, no bites of its own; the idle senses still run)
    if (R.mounted) brain.passive = R.qaPassive || brain.state === 'combat';
    step0(frame);
    if (R.mounted && f.alive && !R.qaPassive) mountedStep(frame);
  };
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    if (!f.alive && R.mounted && R.rider) R.rider.brain?.rider?.jumpOff(frame);
    if (R.mounted && R.rider && (R.rider.removed || !ctx.actors?.enemies?.includes?.(R.rider)) && ctx.actors) R.lose(frame, 'gone');
  };
  return brain;
}

// ------------------------------------------------------------------------------------------------ the RIDER
const FEND = Object.freeze({ kind: 'block', dmg: 0, stance: 0, poise: 0, frames: 0 });

/** The rider's AI: the small orc's band AI (orc.js) with the saddle on top while mounted. */
export function createRiderAI(enemy, env) {
  const brain = createOrcAI(enemy, env);
  enemy.tierLock = true;
  const f = enemy.fighter;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || f.world?.bus || null;
  const mount = enemy.opts?.mount || null;
  const MD = mount?.def?.mount;
  const anim = enemy.anim || null;
  const lib = anim?.lib || null;
  const phys = env.phys || null;
  const RS = { mounted: false, fended: 0, reached: 0, off: null, offAt: -1, lances: 0 };
  brain.rider = RS;
  if (!mount || !MD || !mount.brain?.wolfrider) return brain;
  if (lib?.load) lib.load([...RIDER_CLIPS]).catch(() => {});
  const SEAT = MD.seat;
  const mHurt = createCustomHurtbox(MD.hurtbox);
  const foot = { hurtbox: f.hurtbox, height: f.height, aHeight: f.actor.height, boss: f.boss, footIK: null, guard: f.guard || null };
  const cue = (name, frame, value = 0) => bus?.emit('wolfrider:cue', { id: enemy.id, cue: name, frame, value, mount: mount.id });

  function seatPoint(out) {
    const m = mount.fighter;
    const yaw = mount.actor.yaw;
    out.x = mount.actor.x + (m.move?.x || 0) + Math.sin(yaw) * SEAT.fwd;
    out.z = mount.actor.z + (m.move?.z || 0) + Math.cos(yaw) * SEAT.fwd;
    out.y = mount.actor.y + SEAT.y;
    out.yaw = yaw;
    return out;
  }
  const SP = { x: 0, y: 0, z: 0, yaw: 0 };
  function pin() {
    seatPoint(SP);
    enemy.body?.teleport?.(SP.x, SP.y, SP.z);
    f.actor.x = SP.x;
    f.actor.y = SP.y;
    f.actor.z = SP.z;
    f.actor.yaw = SP.yaw;
    f.move.x = 0;
    f.move.z = 0;
    f.updateHurtbox?.();
  }

  function mountUp(on, frame) {
    RS.mounted = on;
    if (on) {
      if (phys && enemy.body) phys.removeBody(enemy.body);
      f.hurtbox = mHurt;
      f.height = MD.height;
      f.actor.height = MD.height;
      f.boss = true;
      f.bladeSource = lanceBlade;
      if (anim && anim.footIK) {
        foot.footIK = anim.footIK;
        anim.footIK = null;
      }
      enemy.base = null;
      pin();
    } else {
      f.hurtbox = foot.hurtbox;
      f.height = foot.height;
      f.actor.height = foot.aHeight;
      f.boss = foot.boss;
      f.bladeSource = null;
      if (anim && !anim.footIK && foot.footIK) anim.footIK = foot.footIK;
      if (phys && enemy.body && !enemy.removed) phys.addBody(enemy.body);
      enemy.base = null;
      void frame;
    }
  }

  /** The lance's blade: from the shoulder out to the right, swept from ahead-right to behind-right; its tip `low` m
   * over the ground (a crouching hero ducks it). The other rows (on foot) use the common blade. */
  function lanceBlade(fi, a, tau, outB, outT) {
    const x = fi.actor.x;
    const y = fi.actor.y;
    const z = fi.actor.z;
    if (a.name !== 'lance') {
      outB.x = outT.x = x;
      outB.z = outT.z = z;
      outB.y = outT.y = y - 50;
      return;
    }
    const row = a.row;
    const sy = Math.sin(fi.actor.yaw);
    const cy = Math.cos(fi.actor.yaw);
    const k = Math.max(0, Math.min(1, tau / Math.max(1, a.A)));
    const th = (35 + 110 * k) * D2R;
    // forward (sy, cy), right (−cy, sy)
    const dx = sy * Math.cos(th) - cy * Math.sin(th);
    const dz = cy * Math.cos(th) + sy * Math.sin(th);
    const ground = y - SEAT.y;
    outB.x = x + dx * 0.3;
    outB.y = y + 0.45;
    outB.z = z + dz * 0.3;
    outT.x = x + dx * row.reach;
    outT.y = ground + (row.low ?? 1.3);
    outT.z = z + dz * row.reach;
  }

  RS.lance = (frame, h) => {
    if (!RS.mounted || !isFree(f) || !h) return false;
    const row = enemy.def.attacks.lance;
    f.aiTarget = h;
    startAttack(f, row, { name: 'lance', frame, target: h });
    RS.lances++;
    return true;
  };

  // the reach rule: a blow that does not reach him is fended (0 damage)
  f.guard = (attacker, act, row, frame) => {
    if (RS.mounted) return reachesRider(act, row, MD.reach) ? null : FEND;
    return foot.guard ? foot.guard(attacker, act, row, frame) : null;
  };
  function place(fromX, fromZ) {
    // beside the warg, on the side away from the attacker
    const mx = mount.actor.x;
    const mz = mount.actor.z;
    let dx = mx - fromX;
    let dz = mz - fromZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const x = mx + dx * MD.off.side;
    const z = mz + dz * MD.off.side;
    if (enemy.teleport) enemy.teleport(x, z, mount.actor.yaw);
    else {
      f.actor.x = x;
      f.actor.z = z;
      f.actor.y = mount.actor.y;
      enemy.body?.teleport?.(x, mount.actor.y, z);
    }
  }
  function onFoot(frame, why, fromX, fromZ) {
    if (!RS.mounted) return;
    mountUp(false, frame);
    place(fromX, fromZ);
    RS.off = why;
    RS.offAt = frame;
    // (his home is where he fell: the leash of the small orc counts from here, not from the pair's spawn)
    enemy.spawn = { x: f.actor.x, z: f.actor.z, yaw: f.actor.yaw };
    mount.brain.wolfrider.lose(frame, why);
    const h = mount.brain.target || env.heroes()[0] || null;
    if (h && f.alive) {
      brain.target = h;
      brain.state = 'combat';
      brain.lastSeen = frame;
      f.unaware = false;
    }
  }
  RS.knockOff = (frame, why = 'struck', fromX = f.actor.x - Math.sin(f.actor.yaw), fromZ = f.actor.z - Math.cos(f.actor.yaw)) => {
    if (!RS.mounted) return false;
    onFoot(frame, why, fromX, fromZ);
    if (f.alive) startEnemyReaction(f, 'knockdown', frame);
    cue(why === 'killed' ? 'riderKilled' : 'knockOff', frame);
    return true;
  };
  RS.jumpOff = (frame) => {
    if (!RS.mounted) return;
    const h = env.heroes()[0];
    onFoot(frame, 'mountDied', h ? h.actor.x : f.actor.x, h ? h.actor.z : f.actor.z);
    if (f.alive) startEnemyReaction(f, 'flinch', frame, 30, 'jumpOff');
    cue('jumpOff', frame);
  };
  bus?.on('combat:hit', (e) => {
    if (enemy.removed || e.victim !== f || !RS.mounted) return;
    if (e.guard === 'block') {
      RS.fended++;
      cue('fended', e.frame);
      return;
    }
    RS.reached++;
    const a = e.attacker?.actor;
    RS.knockOff(e.frame, e.lethal ? 'killed' : 'struck', a ? a.x : undefined, a ? a.z : undefined);
  });

  // the step: mounted — the saddle, the mount's state mirrored; on foot — the small orc's own
  const step0 = brain.step;
  brain.step = (frame) => {
    if (!RS.mounted) {
      step0(frame);
      return;
    }
    const w = enemy.want;
    w.vx = 0;
    w.vz = 0;
    w.turn = false;
    if (!f.alive) return;
    const mb = mount.brain;
    if (!mount.fighter.alive || mount.removed) {
      RS.jumpOff(frame);
      return;
    }
    brain.target = mb.target;
    brain.state = mb.state === 'dead' ? 'combat' : mb.state;
    brain.lastSeen = mb.lastSeen;
    f.aiIdle = mb.state === 'idle' || mb.state === 'return' || mb.state === 'investigate';
    f.unaware = f.aiIdle;
    pin();
  };
  // an alarm / a hit on the mounted rider wakes the mount (the pair is one)
  const alert0 = brain.alert;
  brain.alert = (frame, fromGroup) => {
    if (RS.mounted) {
      mount.brain.alert?.(frame, fromGroup);
      return;
    }
    alert0?.(frame, fromGroup);
  };
  // the seated pose instead of the locomotion
  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (RS.mounted && f.alive) {
      if (f.act.kind === 'idle' && enemy.base !== 'rider_mounted' && lib?.has?.('rider_mounted')) {
        anim.play('rider_mounted', { blend: 8 });
        enemy.base = 'rider_mounted';
      }
      return;
    }
    stepAnim0(frame);
  };
  // the render: on the warg's rendered back (no sim / render lag between the two)
  const render0 = enemy.render;
  if (typeof render0 === 'function') {
    enemy.render = (alpha, cam) => {
      render0(alpha, cam);
      const mr = mount.root;
      const r = enemy.root;
      if (!RS.mounted || !mr || !r) return;
      const yaw = mr.rotation.y;
      r.position.set(mr.position.x + Math.sin(yaw) * SEAT.fwd, mr.position.y + SEAT.y - SEAT.hip, mr.position.z + Math.cos(yaw) * SEAT.fwd);
      r.rotation.y = yaw;
    };
  }
  mountUp(true, env.frame ?? 0);
  mount.brain.wolfrider.attach(enemy);
  return brain;
}

/** The rider's AI module (spawnEnemy(defObject, { ai })). */
export const RIDER_AI = Object.freeze({ createAI: createRiderAI });
