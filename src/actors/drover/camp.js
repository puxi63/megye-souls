// W-41b: the night camp — drovers ASLEEP by the fire (TERV-2 3.6 ME-05…08 "éjjel alszanak a tűznél (hátba szúrás)",
// TERV-2b 4.5 P-H3 "éjjel alszanak"; W-62 will use one as the backstab's teaching spot). Reusable: any enemy built on
// src/actors/ai/drover.js sleeps when spawned with the option `sleep: { camp: '<id>' }` (or `sleep: true`); a camp is a
// plain record (defineCamp) — the real MO6 placement is W-40b's.
//
// ASLEEP: lying on its back by the fire (the dr_sleep clip: the knockdown's last pose, breathing); unaware (the
// stealth rules see an enemy that has not noticed the hero); no sight at all; a WAKE METER (0…100) fills from what
// it hears and sees through its lids [értelmezés — the numbers are ours, SLEEP below]:
//   - the hero moving upright within `walkR` m (+walk / f), sprinting within `sprintR` (+sprint / f), moving crouched
//     within `crouchR` (+crouch / f) — a crouched hero who stands still makes no sound; the silent step (W-34h) mutes
//     his steps; KO-04 (hearMul) / TU-07 (stepNoisePct) scale them as the awake brains' hearing;
//   - a fight within `attackR` (a hero's swing, not a throw: +attack / f);
//   - a LIT TORCH in his hand within `lightR` (+light / f: the glare on the lids);
//   - a companion's death within `deathR` (+death × (1 − d / deathR / 2) at once: the groan);
//   - a noise ('combat:noise': the decoy stone's landing, a herb pick) within its radius: +noise;
//   × the type's `drover.light` (the spear man sleeps lightly, the heavy one deeply); it settles by −decay / f.
//   Full → it WAKES: rises (the getup clip), looks round — an awake idle enemy again (it may then see the hero and
//   raise its band). Unbothered for `resleep` frames → it lies down again.
// ALARM: a hit on a sleeper, or its band's alarm (the brigand band's shout — env.alertAround / band.raise) wakes it at
// once, GROGGY: it rises (`groggy` + a stagger per sleeper) and joins the fight alerted.
// THE KILL: while asleep it is a stompable target (combat/traits.js `stompable` + fighter.flipped): the light attack
// standing over it, facing it, within 1.2 m is the critical STOMP (the sword's / dagger's downward stab, frames.js
// STOMP: an instant kill) — from any side [értelmezés: "hátba szúrás" read as the stealth kill of a sleeper]. The
// ambush (W-34a les-szúrás from cover) and the plain backstab from behind still work too (the MV damage; one that
// survives wakes). The victim keeps its lying pose under every critical (no standing reaction clip).
// A boss / mini-boss never sleeps stompable (combat/ambush.js ambushable()).
// W-41d (the coordinator after W-41b): a BIG sleeper (data/skills/focus.js BIG_TARGETS: drover-maul …) is stabbed the
// same way, but the coup de grâce is no instant kill: the stab deals the hero weapon's BACKSTAB damage (its MV, a
// critical) — one that survives wakes up.
//
//   const camp = defineCamp(ctx, { id, x, z, fireR })      → ctx.droverCamps.get(id)
//   attachSleep(enemy, brain, env, opts)                   drover.js calls it for a `sleep` spawn → brain.sleep
//   brain.sleep: { state: 'asleep' | 'waking' | 'awake', meter, cause, wakes, kills … }, .wake(frame, cause),
//                .lieDown(frame), .force (QA)
// Events: 'camp:sleep' { phase: 'asleep' | 'stir' | 'wake' | 'up' | 'lieDown', id, camp, cause, meter, frame }.
import { CLASSES } from '../../data/frames.js';
import { BIG_TARGETS } from '../../data/skills/focus.js';
import { makeTraits } from '../../combat/traits.js';
import { ambushable } from '../../combat/ambush.js';
import { torchLit, torchPlace } from '../../combat/weapons.js';

/** The sleepers' numbers (frames at 60 Hz, metres; meter 0…100). [értelmezés] */
export const SLEEP = Object.freeze({
  walkR: 3.5, walk: 2.5, //       upright steps: from 3.5 m, ~40 f next to it
  sprintR: 9, sprint: 6,
  crouchR: 1.4, crouch: 0.45, //  crouched steps right beside it: ~220 f
  attackR: 6, attack: 8, //       a swing (not a throw) within 6 m
  lightR: 4, light: 1.2, //       a lit torch in the hand within 4 m: ~85 f
  deathR: 6, death: 55, //        a companion's death groan
  noise: 60, //                   a 'combat:noise' within its radius
  decay: 0.15, //                 settles (9 / s)
  stir: 50, //                    the meter at which it stirs ('stir' event: a cue for the sound / FX)
  getup: 92, //                   the getup clip's length
  upAt: 70, //                    free (an awake idle enemy) from this frame of the getup
  groggy: 24, //                  an alarm: it starts to rise after 24 f (+ `groggyStep` per sleeper of the camp)
  groggyStep: 14,
  resleep: 1500, //               25 s awake, unbothered → lies down again
  lieBlend: 40, //                frames of the blend into the lying pose
  stompable: true,
});

/** The camps of a scene. */
export function campsOf(ctx) {
  return ctx.droverCamps || (ctx.droverCamps = new Map());
}

/** A camp: its fire (the light the hero's eyes need, the sleepers lie round it) and its sleepers. */
export function defineCamp(ctx, o) {
  const c = { id: o.id || 'camp', x: o.x, z: o.z, fireR: o.fireR ?? 6, sleepers: [], stats: { wakes: 0, alarms: 0, kills: 0, sleptKills: 0 } };
  campsOf(ctx).set(c.id, c);
  return c;
}

/**
 * Makes a freshly spawned drover a sleeper. Wraps its brain's step / alert, the enemy's stepAnim and its fighter's
 * onAction (lying under a critical). Returns the sleep record (brain.sleep).
 */
export function attachSleep(enemy, brain, env, opts = {}) {
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const f = enemy.fighter;
  const def = enemy.def;
  const anim = enemy.anim || null;
  const lib = anim?.lib || null;
  const has = (n) => !!(lib && lib.has(n));
  const camp = opts.camp ? campsOf(ctx).get(opts.camp) || null : null;
  const lightK = def.drover?.light ?? 1;
  const traits0 = f.traits;
  const stompTraits = makeTraits({ ...(traits0 || {}), stompable: true });
  const canStomp = SLEEP.stompable && ambushable(f);
  const Z = {
    state: 'asleep',
    meter: 0,
    cause: null,
    from: 0,
    wakeAt: -1,
    upAt: -1,
    awakeSince: -1,
    lastBother: -1,
    wakes: 0,
    stirs: 0,
    alarmed: false,
    camp: camp?.id ?? null,
    index: camp ? camp.sleepers.length : 0,
    noises: 0,
    stirredAt: -1,
    srcX: null, //  the last disturbance's position (the hero's)
    srcZ: null,
    killedAsleep: false,
    lying: false,
  };
  if (camp) camp.sleepers.push(enemy);
  brain.sleep = Z;
  const emit = (phase, frame, extra = {}) => bus?.emit('camp:sleep', { phase, id: enemy.id, camp: Z.camp, cause: Z.cause, meter: Math.round(Z.meter), frame, ...extra });

  function setLying(on) {
    f.flipped = on && canStomp;
    f.traits = on && canStomp ? stompTraits : traits0;
    Z.lying = on;
    gear(!on);
  }
  /** The weapon props are laid aside while it sleeps (in the hand they would stand up out of the lying body). */
  function gear(show) {
    const k = enemy.kit;
    if (k?.main) k.main.visible = show;
    if (k?.off) k.off.visible = show;
    enemy.droverTorch?.setLit?.(show);
  }
  enemy.kit?.ready?.then(() => gear(!Z.lying)).catch(() => {});
  function lie(frame, blend) {
    Z.state = 'asleep';
    Z.meter = 0;
    Z.cause = null;
    Z.from = frame;
    Z.alarmed = false;
    Z.srcX = null;
    Z.srcZ = null;
    brain.state = 'idle';
    brain.target = null;
    f.unaware = true;
    f.aiIdle = true;
    f.aiSeesHero = null;
    f.dazeAlertAt = 0;
    setLying(true);
    enemy.base = null;
    if (anim && has('dr_sleep')) {
      anim.playUpper(null, { fade: 6 });
      anim.play('dr_sleep', { blend });
      enemy.base = 'sleep';
    }
  }
  /** Starts the rising: `cause` 'meter' (it heard / saw something), 'hit', 'alarm' (its band) or 'qa'. */
  function wake(frame, cause, delay = 0) {
    if (Z.state !== 'asleep') return false;
    Z.state = 'waking';
    Z.cause = cause;
    Z.alarmed = cause !== 'meter';
    Z.wakeAt = frame + delay;
    Z.upAt = Z.wakeAt + SLEEP.upAt;
    Z.wakes++;
    if (camp) {
      camp.stats.wakes++;
      if (Z.alarmed) camp.stats.alarms++;
    }
    emit('wake', frame, { delay });
    return true;
  }
  Z.wake = (frame, cause = 'qa', delay = 0) => wake(frame, cause, delay);
  Z.lieDown = (frame) => lie(frame, SLEEP.lieBlend);

  // ---- the hero's disturbance this frame (× the type's lightness)
  function disturbance(frame) {
    let add = 0;
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      const a0 = add;
      const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
      const Mo = h.mods || null;
      const silent = h.silentUntil > frame;
      const moving = h.speed > 0.1 || h.act.kind === 'roll' || h.act.kind === 'backstep';
      const hear = (Mo ? Mo.hearMul : 1);
      const step = Mo ? 1 + (Mo.stepNoisePct ?? 0) / 100 : 1;
      if (moving && !silent) {
        if (h.sprintFrames > 0 && d <= SLEEP.sprintR * (h.crouching ? 0.3 : 1)) add += SLEEP.sprint * step;
        else if (!h.crouching && d <= SLEEP.walkR) add += SLEEP.walk * step;
        else if (h.crouching && d <= SLEEP.crouchR) add += SLEEP.crouch * step * hear;
      }
      if (h.act.kind === 'attack' && !(h.act.row && h.act.row.throw) && d <= SLEEP.attackR) add += SLEEP.attack;
      if (d <= SLEEP.lightR && torchPlace(h) === 'hand' && torchLit(h)) add += SLEEP.light;
      // where it came from: a sleeper woken by the meter rises facing it (it "looks round")
      if (add > a0) {
        Z.srcX = h.actor.x;
        Z.srcZ = h.actor.z;
      }
    }
    return add * lightK;
  }

  // ---- the brain while asleep / rising
  const step0 = brain.step;
  brain.step = (frame) => {
    if (!f.alive || Z.state === 'awake') {
      step0(frame);
      if (f.alive && Z.state === 'awake') awakeTick(frame);
      return;
    }
    const w = enemy.want;
    w.vx = 0;
    w.vz = 0;
    w.turn = false;
    f.unaware = true;
    f.aiIdle = true;
    f.aiSeesHero = null;
    f.dazeAlertAt = 0;
    if (Z.state === 'asleep') {
      const add = disturbance(frame);
      if (add > 0) Z.lastBother = frame;
      Z.meter = Math.max(0, Math.min(100, Z.meter + add - (add > 0 ? 0 : SLEEP.decay)));
      if (Z.meter >= SLEEP.stir && Z.stirredAt !== Z.from) {
        Z.stirredAt = Z.from;
        Z.stirs++;
        emit('stir', frame);
      }
      if (Z.meter >= 100) wake(frame, 'meter');
      return;
    }
    // waking: the rise starts at wakeAt, the brain takes over at upAt
    if (frame === Z.wakeAt || (Z.wakeAt < frame && enemy.base === 'sleep')) {
      setLying(false);
      if (anim && has('getup')) {
        anim.play('getup', { blend: 8 });
        enemy.base = 'getup';
      }
      emit('up', frame);
    }
    if (frame >= Z.upAt) {
      Z.state = 'awake';
      Z.awakeSince = frame;
      if (Z.srcX !== null && !Z.alarmed) f.actor.yaw = Math.atan2(Z.srcX - f.actor.x, Z.srcZ - f.actor.z);
      enemy.base = null;
      f.unaware = !Z.alarmed;
      brain.state = 'idle';
      if (Z.alarmed) alert0(frame, true);
      Z.lastBother = frame;
    }
  };
  /** Awake and idle for `resleep` frames without seeing the hero: back to sleep [értelmezés]. */
  function awakeTick(frame) {
    if (brain.state !== 'idle' || brain.seen) {
      Z.lastBother = frame;
      return;
    }
    if (frame - Z.lastBother >= SLEEP.resleep && f.act.kind === 'idle') {
      lie(frame, SLEEP.lieBlend);
      emit('lieDown', frame);
    }
  }

  // ---- the alarm: the band's (env.alertAround / the brigand band) or the brain's own → a groggy rise, alerted after
  const alert0 = brain.alert;
  brain.alert = (frame, fromGroup = false) => {
    if (Z.state === 'awake' || !f.alive) return alert0(frame, fromGroup);
    if (Z.state === 'asleep') wake(frame, 'alarm', SLEEP.groggy + SLEEP.groggyStep * Z.index);
    else Z.alarmed = true;
    return undefined;
  };
  const onHit0 = brain.onHit;
  brain.onHit = (e) => {
    if (Z.state === 'asleep' && f.alive && !e.lethal) {
      wake(env.frame ?? 0, 'hit', 0);
      Z.alarmed = true;
      return;
    }
    if (Z.state !== 'awake') return;
    onHit0(e);
  };
  const onNoise0 = brain.onNoise;
  brain.onNoise = (e, frame) => {
    if (Z.state === 'asleep') {
      const d = Math.hypot(e.x - f.actor.x, e.z - f.actor.z);
      if (d <= (e.r ?? 0)) {
        Z.meter = Math.min(100, Z.meter + SLEEP.noise * lightK);
        Z.noises++;
        if (Z.meter >= 100) wake(frame, 'meter');
      }
      return false;
    }
    if (Z.state !== 'awake') return false;
    return onNoise0(e, frame);
  };
  // a companion's death groan
  const offDeath = bus?.on('combat:hit', (e) => {
    if (!e.lethal || e.victim === f || e.victim?.team !== 'enemy' || Z.state !== 'asleep' || !f.alive) return;
    const v = e.victim;
    const d = Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z);
    if (d > SLEEP.deathR) return;
    Z.meter = Math.min(100, Z.meter + SLEEP.death * (1 - d / SLEEP.deathR / 2) * lightK);
    if (Z.meter >= 100) wake(e.frame ?? env.frame ?? 0, 'meter');
  });
  // the kill of a sleeper (camp stats)
  const offKill = bus?.on('combat:hit', (e) => {
    if (e.victim !== f || !e.lethal) return;
    if (Z.state === 'asleep') {
      Z.killedAsleep = true;
      if (camp) camp.stats.sleptKills++;
    }
    if (camp) camp.stats.kills++;
  });

  // ---- the animation: hold the lying pose; under a critical it stays down
  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (f.alive && (Z.state === 'asleep' || (Z.state === 'waking' && frame < Z.wakeAt))) {
      if (f.act.kind === 'idle' && enemy.base !== 'sleep' && has('dr_sleep')) {
        anim.play('dr_sleep', { blend: 6 });
        enemy.base = 'sleep';
      }
      return;
    }
    if (f.alive && Z.state === 'waking') return; // the getup clip runs
    stepAnim0(frame);
  };
  // W-41d: the big sleeper's coup de grâce = the backstab's damage (the hero's stomp row swapped for a non-killing copy
  // carrying his weapon class's backstab MV, before the critical lands at its S)
  const big = BIG_TARGETS.includes(def.id) || BIG_TARGETS.includes(def.family) || !!def.big;
  Z.big = big;
  function softenStomp() {
    for (const h of env.heroes()) {
      const a = h.act;
      if (!a || a.kind !== 'crit' || a.target !== f || !a.row?.kill) continue;
      const bs = CLASSES[(a.weapon || h.main)?.class]?.backstab;
      if (!bs) continue;
      a.row = Object.freeze({ ...a.row, kill: false, MV: bs.MV, bigSleeper: true });
      Z.softStabs = (Z.softStabs ?? 0) + 1;
    }
  }
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    if ((Z.state === 'asleep' || (Z.state === 'waking' && (env.frame ?? 0) < Z.wakeAt)) && (act.kind === 'critted' || act.kind === 'flinch' || act.kind === 'idle')) {
      // lying: no standing reaction clip (the critical's stab, a flinch), the pose holds
      if (act.kind === 'critted') {
        if (big) softenStomp();
        emit('critted', env.frame ?? 0);
      }
      return;
    }
    onAction0(fi, act);
  };
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    offDeath?.();
    offKill?.();
    if (camp) {
      const i = camp.sleepers.indexOf(enemy);
      if (i >= 0) camp.sleepers.splice(i, 1);
    }
    dispose0();
  };

  lie(env.frame ?? 0, 0);
  emit('asleep', env.frame ?? 0);
  return Z;
}
