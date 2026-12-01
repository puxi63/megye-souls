// Hit resolution (TERV 8.1 step order: … anim → phys → HIT (sweeps) → damage, stance → events). Runs at
// STEP_ORDER.hit (700), after the physics moved every capsule: the actor transforms are synced from the bodies, the
// hurtboxes rebuilt, and every live hitbox is swept from its previous to its current blade (phys/sweep.js: continuous,
// once-per-swing list). For each new contact: line of sight from the attacker (4.1/13), damage (damage.js), poise /
// stance / reactions (poise.js), hitstop (4.9: attacker once per swing — the largest of the first contact step, max 8
// with another enemy about to strike within 4 m (JK-10b), +3 on a kill; the victim the full hitstop, the player at most
// 6 and 2 while the poise holds), the buffer opens on the first contact (4.1/3), RC / CH move 4 f earlier (actions.js).
// Wall catch (4.1/12): in the first half of the active phase, a swing plane ≤ 30° and the tip ≥ 0.20 m into a wall →
// 6 f bounce, the rest of the active phase lost, R + 8 f. The low-target extension (JK-13): the blade's shadow at
// y = 0.10 m is swept too against low targets.
// Everything a hit means for FX / sound / camera / rumble leaves through the bus ('combat:hit', 'combat:wallCatch',
// …) — hit.js turns it into feel (W-10 extends it).
// Enemy guard (W-13a, TERV 6.1 shield): an enemy fighter may carry `guard(attacker, act, row, frame)` → null (the hit
// lands as usual) or a result { kind: 'block' | 'break', dmg, stance, poise (multipliers), frames }: 'block' — the
// shield takes the player's blow (no flinch); 'break' — the guard breaks: a 'parried' reaction named 'guardBreak' for
// `frames` (riposte-able, crit.js). An open ('parried') enemy does not flinch out of its opening. 'combat:hit' carries
// `guard` (the kind or null) for the feel. W-13b: kind 'counter' (the barrow guard's #11) — the blow does nothing, no
// hitstop, and the ATTACKER gets the stagger `react` ('countered': open for 60 f); a row may set its hitbox pivot
// (`pivotY`); areaHit() applies a blow outside the blade sweep (the 2h's ground-slam shockwave).
// W-17b (TERV 4.4): an enemy blow on the HERO's guard from the front — in the parry's active frames a parryable blow
// is turned (parried(): the enemy open 90 f; the boss needs 3 within 6 s, else + 20 stance); on a raised block
// (blocked()): damage × (1 − damping), stamina × (1 − stability), the block stagger + the guard counter window, or the
// guard break when the stamina does not cover it. 'combat:hit' carries guard 'parry' | 'block' | 'break' then
// (+ 'combat:parry' / 'combat:block' with the numbers). Unblockable rows (the grab) ignore the guard.
// W-17c (TERV 4.4, 5.1): the sword's stance catches a parryable blow from the front in its window (no damage,
// 'combat:stanceCatch') and the counter cut (sword.stanceCounter) starts at once towards the attacker; the knee strike
// (`breakBelow`) breaks a target whose stance was under 30 % at once; the flame sweep's light shock (`lightShock`: a
// 30 f flinch of the barrow-wight, enemy sheet `lightShock`) and the Rider's resolve damage on the hit (`resolve`,
// W-24); the brittle sword's wear (weapons.js wearHit: 'combat:weaponCrack' on the 6th blow, 'combat:weaponBreak' on
// the 8th — the hand is empty, the rest of the swing hits nothing); the left weapon's own upgrade (`offUpgrade`).
// W-34a: a row's own pivot height (`pivotY`), the art fields `stanceVs` / `poiseHit` / `topple` / `shove`
// (src/data/skills/arts.js), a throw row sweeps no blade, and projectileHit() — the thrown knife's contact through this
// very chain (blockable, dodgeable, poise / stance, the victim's hitstop: TERV-2b 3.4, the WPROTO weakness fixed).
// W-34d (TERV-2b 2.4): the talents through the modifier registry (`fighter.mods`, src/progression/modifiers.js; null =
// none — every number then exactly as before): the hero's blow (dealtMul / stanceMul / critMul, PE-07's momentum, PE-08
// the charged guard break, PJ-08 the bash stun, PJ-12 the guard counter's stance), the hero as victim (absorption, the
// situational poise: charging / drinking / blocking / fear, TU-15's second chance, GY-11's slow heal halved), the
// hero's guard (stability, block cost, fire damping, the guard counter window, PJ-07's parry stance, PJ-15's wall).
// W-34f (TERV-2b 3.1 / 3.2 / 3.5 / 3.8; src/combat/focus.js): the empowered rows' fields — `pierce` (through n targets,
// the n-th × mul), `archerFlinch`, `fireSecond` (the 2nd turn burns with a torch in the left hand), the stance's
// `mirror` (it catches the unparryable blows too, never a boss's), "visszavágó hárítás" (the parry with LT held: +40
// stance on the attacker); Elbereth III's fire boost (`fighter.fireBoost`) on the hero's TORCH blows too (the
// coordinator's decision, W-34b open question 2); PE-07's boosted blow gives focus; the finishers' extra (focus.js
// finisherHit) on the critical; world.focus.step (the held point of the keep-away thrust, the near miss, the decay)
// after the throws.
// W-34g (TERV-2b 3.5 #26–28): the blade ward's bite (fighter.bladeWard: × mul on the Riders / undead / orcs, III the
// first hit's stance, the empowered fear ease), NY-15's "dac" fire × 1.2, Elendil's cry on the hero (poise +30, the
// empowered hyper armour).
import { enemyReactions as ER, hitstopOf, holdPush as HOLD_PUSH, lowTarget, poiseOf, shield as SH, sword as SWORD, wallCatch as WALL } from '../data/frames.js';
import { STEP_ORDER } from '../core/loop.js';
import { createSweep } from '../phys/sweep.js';
import { breakMainWeapon, hitboxLive, isGuarding, isInvulnerable, isParrying, isStanceCatching, MAPS, startAttack, startBlockstun, startDeath, startEnemyReaction, startKnockback, startStagger, updateHurtbox, yawOf } from './actions.js';
import { playerDamage, stanceDamage, takenDamage } from './damage.js';
import { arcPlaneDeg, bladeWorld } from './hitbox.js';
import { canFlinch, damagePoise, damageStance, reactionOf } from './poise.js';
import { wardOf } from './spells.js';
import { bladeWardBites } from '../data/invocations.js';
import { EMP_PARRY } from '../data/skills/focus.js';
import { critMul, dealtMul, NO_MODS, stanceMul } from '../progression/modifiers.js';

/** W-55: the enemy families the wolf-tooth ring bites harder (wolves, wargs, Lotho's dogs, the hounds). */
const BEASTS = new Set(['wolf', 'warg', 'dog', 'hound']);
import { isLow } from './traits.js';
import { blockCost, blowClass, inFront, offHandKind, ringVictims, torchLit, wearHit } from './weapons.js';

const DEFAULT_ARC = Object.freeze({ kind: 'diagonal', deg: 90, plane: 40, from: 'right' });

/** W-34d: TU-15's push (3 m) and PE-07's momentum window / cooldown (frames). */
const SECOND_CHANCE_KNOCK = Object.freeze({ dread: Object.freeze({ dist: 3.0, frames: 16 }) });
const MOMENTUM = Object.freeze({ within: 120, cooldown: 240 });

// W-34f: the fire variant of a row (the pack sweep's burning 2nd turn), one frozen row per row, made once
const FIRE_ROWS = new Map();
function fireRowOf(row) {
  let r = FIRE_ROWS.get(row);
  if (!r) {
    r = Object.freeze({ ...row, type: 'fire' });
    FIRE_ROWS.set(row, r);
  }
  return r;
}

/**
 * W-34d (PE-07 "Lendület"): 3 landed swings within 2 s arm it; the next swing's blows × M.momentum, then 4 s cooldown.
 * Per swing (a.start), not per contact. Returns the multiplier of this contact.
 */
function momentumOf(f, a, frame, Mo) {
  const m = f.tmState || (f.tmState = { h0: -1e9, h1: -1e9, h2: -1e9, last: -1e9, armed: false, cdUntil: -1, boosted: -1e9 });
  if (m.boosted === a.start) return Mo.momentum;
  if (a.start === m.last) return 1;
  m.last = a.start;
  let mul = 1;
  if (m.armed) {
    m.armed = false;
    m.boosted = a.start;
    m.cdUntil = frame + MOMENTUM.cooldown;
    mul = Mo.momentum;
  }
  m.h0 = m.h1;
  m.h1 = m.h2;
  m.h2 = frame;
  if (mul === 1 && frame >= m.cdUntil && m.h2 - m.h0 <= MOMENTUM.within) m.armed = true;
  return mul;
}

/** W-34g: is `f` within ±deg of `v`'s facing (the front)? */
function fromFront(v, f, deg) {
  const dx = f.actor.x - v.actor.x;
  const dz = f.actor.z - v.actor.z;
  const l = Math.hypot(dx, dz) || 1;
  return (dx * Math.sin(v.actor.yaw) + dz * Math.cos(v.actor.yaw)) / l >= Math.cos((deg * Math.PI) / 180);
}

/** W-34d: the hero's situational poise (PE-08 charging, GY-10 drinking, PJ-11 blocking, H-2 the fear above 50 %). */
function heroPoiseBonus(v, Mv) {
  const k = v.act.kind;
  let b = 0;
  if (Mv.chargePoise && k === 'attack' && v.act.charging) b += Mv.chargePoise;
  if (Mv.drinkPoise && k === 'item') b += Mv.drinkPoise;
  if (Mv.blockPoise && (k === 'block' || k === 'blockstun')) b += Mv.blockPoise;
  if (Mv.fearPoise && ((v.dread ?? 0) > 0 || (v.fear ?? 0) > 50)) b += Mv.fearPoise;
  return b;
}

// W-34a: the knockback tables of the shoving rows (one frozen table per row's `shove`, made once)
const SHOVES = new Map();
function shoveTable(sh) {
  let t = SHOVES.get(sh);
  if (!t) {
    t = Object.freeze({ shove: sh });
    SHOVES.set(sh, t);
  }
  return t;
}

export function createResolver(world) {
  const B0 = { x: 0, y: 0, z: 0 };
  const T0 = { x: 0, y: 0, z: 0 };
  const B1 = { x: 0, y: 0, z: 0 };
  const T1 = { x: 0, y: 0, z: 0 };
  const LB0 = { x: 0, y: 0, z: 0 };
  const LT0 = { x: 0, y: 0, z: 0 };
  const LB1 = { x: 0, y: 0, z: 0 };
  const LT1 = { x: 0, y: 0, z: 0 };
  const EYE = { x: 0, y: 0, z: 0 };
  const AIM = { x: 0, y: 0, z: 0 };
  const WC = {};
  const WC_OPTS = { radius: 0.05, minDepth: WALL.depth, maxPlaneDeg: WALL.planeDeg + 0.5 };
  const geom = { reach: 1, blade: 1, pivotY: 1.35, pivotSide: 0 };
  // target lists (reused)
  const targets = [];
  const lowTargets = [];
  const LOW_ONE = [null]; // one low target at a time (each at its own curtain height)
  const entries = []; // pool of { id, hurtbox, fighter }
  // contacts of the current attacker in this step
  const hits = [];
  const hitPool = [];
  const ringList = []; // W-17a: the dust ring's victims (reused)
  // sampler state (the arc at fractional active time, for the sweep's sub-steps)
  const samp = { f: null, arc: null, tau0: 0, A: 1 };
  const sampler = (s, ob, ot) => bladeWorld(samp.f.actor, samp.arc, geom, samp.tau0 + s, samp.A, ob, ot);
  const stats = { sweeps: 0, subSteps: 0, wallTests: 0, hits: 0, ms: 0, avgMs: 0, maxMs: 0 };

  const entryOf = (i, f) => {
    let e = entries[i];
    if (!e) {
      e = { id: null, hurtbox: null, fighter: null };
      entries[i] = e;
    }
    e.id = f.id;
    e.hurtbox = f.hurtbox;
    e.fighter = f;
    return e;
  };

  function sweepFor(map, radius, scale) {
    const key = radius * 1000 + scale;
    let sw = map.get(key);
    if (!sw) {
      sw = createSweep({ radius, radiusScale: scale });
      map.set(key, sw);
    }
    return sw;
  }

  /** The blade geometry of a fighter's current attack (player: the weapon; enemy: the row). */
  function geomOf(f, a) {
    const row = a.row;
    if (f.team === 'player' && a.weapon) {
      const w = a.weapon;
      geom.reach = (row.reach ?? w.reach) * f.reachScale;
      geom.blade = row.blade ?? w.blade; // (W-34a: an art's long reach strikes with the whole shaft)
      geom.pivotY = row.pivotY ?? (w.pivot?.height ?? 0.73) * f.height; // (W-34a: the staff sweep at the legs)
      geom.pivotSide = w.pivot?.side ?? 0;
      return w.radius;
    }
    geom.reach = row.reach ?? 2.0;
    geom.blade = row.blade ?? 0.9;
    geom.pivotY = row.pivotY ?? 0.73 * f.height; // W-13b: a row may set its pivot (the 2h's knee-high spin, its kick)
    geom.pivotSide = 0;
    return row.radius ?? 0.05;
  }

  function blade(f, a, arc, tau, outB, outT) {
    if (f.bladeSource) f.bladeSource(f, a, tau, outB, outT);
    else bladeWorld(f.actor, arc, geom, tau, a.A, outB, outT);
  }

  /**
   * W-34d (TU-15 "Elrond áldása"): once per rest the lethal blow turns into a 30 f flash — HP 30 %, the fear 0, every
   * foe within 3 m pushed back 3 m (poise 100: a non-boss flinches). Returns true when it saved the hero.
   */
  function secondChance(v, frame) {
    const Mv = v.mods;
    if (!Mv || !Mv.secondChance || v.secondChanceUsed) return false;
    v.secondChanceUsed = true;
    v.hp = Math.max(1, Math.round(v.hpMax * 0.3));
    if (typeof v.fear === 'number' && !(v.dread > 0)) v.fear = 0;
    const F = world.fighters;
    for (let i = 0; i < F.length; i++) {
      const e = F[i];
      if (e.team === v.team || !e.alive || e.act.kind === 'critted') continue;
      if (Math.hypot(e.actor.x - v.actor.x, e.actor.z - v.actor.z) > 3) continue;
      e.poise = e.poiseMax;
      if (!e.boss && canFlinch(e)) startEnemyReaction(e, 'flinch', frame, 30, 'secondChance');
      if (!(e.def && e.def.static)) startKnockback(e, 'dread', v.actor.x, v.actor.z, SECOND_CHANCE_KNOCK);
    }
    world.emit('combat:talent', { frame, id: v.id, player: v.player, talent: 'TU-15', what: 'secondChance', hp: v.hp });
    return true;
  }

  function step(frame) {
    const t0 = performance.now();
    const F = world.fighters;
    stats.sweeps = 0;
    stats.subSteps = 0;
    stats.wallTests = 0;
    // 1. the transforms after the physics, the hurtboxes
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (f.body && f.syncFromBody) {
        f.actor.x = f.body.x;
        f.actor.y = f.body.y;
        f.actor.z = f.body.z;
      }
      updateHurtbox(f);
    }
    // 2. criticals due this step, then every live hitbox
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (f.act.kind === 'crit' && f.act.critPending) applyCrit(f, frame);
    }
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (hitboxLive(f)) sweepAttack(f, frame);
    }
    // W-17d: the spells' releases (src/combat/spells.js — areas, not blades; after the physics like every blow)
    if (world.spells) world.spells.step(frame);
    // W-34a: the throws — the releases of this step and every projectile in flight (src/combat/throw.js)
    if (world.throws) world.throws.step(frame);
    // W-17e: the bow — its releases, the arrows in flight, the tow arrows' burns (src/combat/bow.js)
    if (world.bow) world.bow.step(frame);
    // W-34f: the focus (the keep-away thrust's held point, the near-miss roll, the decay — src/combat/focus.js)
    if (world.focus) world.focus.step(frame);
    const ms = performance.now() - t0;
    stats.ms = ms;
    stats.avgMs = stats.avgMs ? stats.avgMs * 0.95 + ms * 0.05 : ms;
    if (ms > stats.maxMs) stats.maxMs = ms;
  }

  function sweepAttack(f, frame) {
    const a = f.act;
    const row = a.row;
    if (row.throw || row.bow) return; // W-34a: a throw has no blade — its projectiles are combat/throw.js' (W-17e: the bow's, bow.js)
    const arc = row.arc || DEFAULT_ARC;
    const radius = geomOf(f, a);
    const scale = f.team === 'player' ? 1.1 : 0.9; // TERV 4.1/10
    const sw = sweepFor(f.sweeps, radius, scale);
    const lsw = a.lowExt ? sweepFor(f.lowSweeps, radius, scale) : null;
    if (a.broken) return; // W-17c: the blade broke on an earlier contact of this swing
    const tau0 = a.t - a.S;
    if (tau0 === 0 || tau0 === a.multiAt) {
      sw.reset();
      if (lsw) lsw.reset();
      a.hitstopDone = tau0 === 0 ? false : a.hitstopDone;
      if (tau0 === 0) a.ringDone = false;
    }
    blade(f, a, arc, tau0, B0, T0);
    blade(f, a, arc, tau0 + 1, B1, T1);
    stats.sweeps++;
    // wall catch (4.1/12): first half of the active phase, flat swings only
    const phys = world.getPhys();
    if (phys && phys.wallCatch && tau0 < a.A / 2 && arcPlaneDeg(arc) <= WALL.planeDeg + 0.5) {
      stats.wallTests++;
      WC_OPTS.radius = radius;
      phys.wallCatch(B0, T0, B1, T1, WC_OPTS, WC);
      if (WC.catches) {
        wallCaught(f, a, frame);
        return;
      }
    }
    // targets: opponents (enemy heavy moves also hit other enemies at 50 %), alive, not invulnerable
    targets.length = 0;
    lowTargets.length = 0;
    const F = world.fighters;
    let n = 0;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive) continue;
      if (v.team === f.team && !(f.team === 'enemy' && row.heavy)) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      const e = entryOf(n++, v);
      if (!(lsw && lsw.hasHit(v.id))) targets.push(e);
      if (lsw && isLow(v) && !sw.hasHit(v.id)) lowTargets.push(e);
    }
    hits.length = 0;
    if (targets.length) {
      samp.f = f;
      samp.arc = arc;
      samp.tau0 = tau0;
      samp.A = a.A;
      sw.begin(B0, T0);
      sw.test(B1, T1, targets, onHit, f.bladeSource ? null : sampler);
      stats.subSteps += sw.lastSubSteps;
    }
    if (lsw && lowTargets.length) {
      // JK-13: the blade's vertical extension down to 0.10 m — a curtain from the blade down to that height. Each low
      // target is swept with the blade's shadow at the curtain height nearest its hurtbox's middle: a crawling hand
      // (0–0.3 m) meets it near the floor, a wolf (body 0.3–0.9 m) at its back — the floor-only shadow passed under
      // the wolf while the blade passed over it (head-on misses).
      const yLo = f.actor.y + lowTarget.extendToY;
      const yHi = Math.min(B0.y, T0.y, B1.y, T1.y);
      for (let i = 0; i < lowTargets.length; i++) {
        const e = lowTargets[i];
        const hb = e.hurtbox;
        const mid = (hb.lowestY + hb.topY) * 0.5;
        const y = Math.max(yLo, Math.min(mid, yHi));
        LB0.x = B0.x; LB0.y = y; LB0.z = B0.z; LT0.x = T0.x; LT0.y = y; LT0.z = T0.z;
        LB1.x = B1.x; LB1.y = y; LB1.z = B1.z; LT1.x = T1.x; LT1.y = y; LT1.z = T1.z;
        LOW_ONE[0] = e;
        lsw.begin(LB0, LT0);
        lsw.test(LB1, LT1, LOW_ONE, onHit);
        stats.subSteps += lsw.lastSubSteps;
      }
    }
    if (hits.length) processHits(f, a, frame);
    // W-17a: the dust ring of a smash (row.ring, the mace's charged blow, combat/weapons.js) on its last active step,
    // around the head's ground point: the blow reaches the ones the head did not
    if (row.ring && !a.ringDone && tau0 === a.A - 1 && f.act === a && a.kind === 'attack') {
      a.ringDone = true;
      const gy = f.actor.y;
      world.emit('combat:ring', { frame, id: f.id, player: f.player, x: T1.x, y: gy, z: T1.z, r: row.ring });
      ringVictims(world.fighters, f, T1.x, gy, T1.z, row.ring, ringList);
      for (let i = 0; i < ringList.length; i++) areaHit(f, ringList[i], row, ringList[i].actor.x, gy + 0.3, ringList[i].actor.z, frame);
    }
  }

  function onHit(h) {
    let rec = hitPool[hits.length];
    if (!rec) {
      rec = { fighter: null, part: null, x: 0, y: 0, z: 0 };
      hitPool[hits.length] = rec;
    }
    rec.fighter = h.target.fighter;
    rec.part = h.part;
    rec.x = h.x;
    rec.y = h.y;
    rec.z = h.z;
    hits.push(rec);
  }

  /** Line of sight from the attacker's chest to the victim's chest (4.1/13: no hits through walls). */
  function canSee(f, v) {
    const phys = world.getPhys();
    if (!phys || !phys.lineOfSight) return true;
    EYE.x = f.actor.x; EYE.y = f.actor.y + 0.6 * f.height; EYE.z = f.actor.z;
    AIM.x = v.actor.x; AIM.y = v.actor.y + Math.min(0.6 * v.height, v.height * 0.5 + 0.2); AIM.z = v.actor.z;
    return phys.lineOfSight(EYE, AIM);
  }

  /** JK-10b: another enemy within 4 m of the attacker in its active phase or in the last 10 f of its startup. */
  function threatened(f, exclude) {
    const F = world.fighters;
    for (let i = 0; i < F.length; i++) {
      const e = F[i];
      if (e.team === f.team || !e.alive || e.act.kind !== 'attack') continue;
      let skip = false;
      for (let j = 0; j < exclude.length; j++) if (exclude[j].fighter === e) skip = true;
      if (skip) continue;
      const ea = e.act;
      if (ea.t < ea.S - 10 || ea.t >= ea.activeEnd) continue;
      if (Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) <= 4) return true;
    }
    return false;
  }

  function processHits(f, a, frame) {
    const row = a.row;
    let attackerHs = 0;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const v = h.fighter;
      if (!canSee(f, v)) continue;
      const res = applyHit(f, a, row, v, h, frame);
      if (res > attackerHs) attackerHs = res;
      if (a.broken) break; // W-17c: the brittle blade shattered on this one
    }
    if (attackerHs > 0 && !a.hitstopDone) {
      // once per swing (JK-10a): the largest of this contact step
      if (f.team === 'player' && threatened(f, hits)) attackerHs = Math.min(attackerHs, 8);
      a.hitstopDone = true;
      f.clock.freeze(attackerHs);
      if (f.onHitstop) f.onHitstop(f, attackerHs, 0, 0, 0);
    }
  }

  /** Applies one contact; returns the attacker-side hitstop (0: no hit). */
  function applyHit(f, a, row, v, h, frame) {
    const vTeamPlayer = v.team === 'player';
    // W-34f: "átütő döfés" — through `pierce.n` targets, the later ones × mul; beyond: nothing
    let pierceMul = 1;
    if (row.pierce && f.team === 'player' && !a.projectile) {
      if (a.pierceAt !== a.start) {
        a.pierceAt = a.start;
        a.pierceN = 0;
      }
      a.pierceN++;
      if (a.pierceN > row.pierce.n) return 0;
      if (a.pierceN > 1) pierceMul = row.pierce.mul;
    }
    // W-34f: "forgószél" — the 2nd turn burns with a lit torch in the left hand
    if (row.fireSecond && a.multiAt > 0 && a.t - a.S >= a.multiAt && offHandKind(f) === 'torch' && torchLit(f)) row = fireRowOf(row);
    let dmg;
    let stanceD = 0;
    let poiseD;
    let guard = null;
    if (f.team === 'player') {
      const p = { weapon: a.weapon, row, attrs: f.attrs, upgrade: a.hand === 'off' && f.offUpgrade != null ? f.offUpgrade : f.upgrade, twoHand: f.twoHand, res: v.res, light: v.lightMult ?? 1, difficulty: f.difficulty.dealt, unaware: v.unaware };
      dmg = playerDamage(p);
      stanceD = stanceDamage(p);
      // W-34d: the talents (PE / PJ / NY / IJ percentages, the guard counter, PE-07's momentum)
      const Mo = f.mods;
      if (Mo) {
        dmg *= dealtMul(Mo, a, row, a.weapon);
        // W-55: the wolf-tooth bone ring — wolves, wargs, dogs, hounds +10 %
        if (Mo.beastPct && BEASTS.has(v.def?.family)) dmg *= 1 + Mo.beastPct / 100;
        // W-58 E-4: the Rider-hunt oath's reward — the Black Riders take +riderPct %
        if (Mo.riderPct && v.def?.family === 'rider') dmg *= 1 + Mo.riderPct / 100;
        // W-34h H-6 "Csendes vadász": a throw on an enemy that has not noticed the hero +20 %
        if (Mo.quietHunter && a.projectile && (v.aiIdle || v.unaware)) dmg *= 1 + Mo.quietHunter / 100;
        stanceD *= stanceMul(Mo, f.twoHand);
        if (a.name === 'guardCounter') stanceD += Mo.gcStance;
        if (Mo.momentum && !a.projectile) {
          const mm = momentumOf(f, a, frame, Mo);
          dmg *= mm;
          // W-34f (PE-07): the boosted blow +6 focus (once per swing)
          if (mm > 1 && a.momFocusAt !== a.start && world.focus && f.focus) {
            a.momFocusAt = a.start;
            world.focus.gain(f, 'momentum', frame, { melee: true });
          }
        }
      }
      dmg *= pierceMul;
      // W-17e (IJ-15): a target marked by the triple shot takes +10 % from every hero hit for 10 s
      if (v.markedUntil > frame && v.markMul) dmg *= v.markMul;
      // W-59: the blade's bane (TERV-2 8.2: the old elven dagger on orcs / wargs, the troll-hoard blade on orcs; the
      // elven sharpening) — a weapon without `bane` is unchanged
      const bane = a.weapon && a.weapon.bane;
      if (bane && v.def && bane[v.def.family]) dmg *= bane[v.def.family];
      // W-34g: the blade ward (TERV-2b 3.5 #28) bites the Riders, the undead and the orcs; III the first warded hit's
      // stance ×2; empowered: every warded hit within 6 m eases the hero's fear; NY-15's "dac": the fire × 1.2
      const bw = f.bladeWard;
      if (bw && frame < bw.until && !a.projectile && bladeWardBites(v.def)) {
        dmg *= bw.mul;
        if (bw.firstLeft > 0) {
          stanceD *= bw.firstMul;
          bw.firstLeft--;
        }
        bw.hits++;
        if (bw.fearCut > 0 && typeof f.fear === 'number' && !(f.dread > 0) && Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) <= bw.fearR) f.fear = Math.max(0, f.fear - bw.fearCut);
        world.emit('combat:bladeWardHit', { frame, id: f.id, player: f.player, victim: v.id });
      }
      if ((row.type || '') === 'fire' && f.defiance && frame < f.defiance.until) dmg *= f.defiance.fireMul;
      // W-34f: Elbereth III's fire boost (the next 2 fire hits × 1.5) on the hero's torch blows too
      if ((row.type || '') === 'fire' && f.fireBoost && f.fireBoost.left > 0 && !a.projectile) {
        dmg *= f.fireBoost.mul;
        f.fireBoost.left--;
        if (f.fireBoost.left <= 0) f.fireBoost = null;
      }
      poiseD = row.poiseHit ?? poiseOf(row.stance || 0); // (W-34a: the staff sweep's "felborít" = poise 100)
      // W-34a: an art's stance multiplier on some enemy types (the pack sweep on wolves / small orcs)
      if (row.stanceVs && v.def?.id && row.stanceVs[v.def.id]) stanceD *= row.stanceVs[v.def.id];
      // W-34g (TERV-2b 3.2 III): the side step's stab from the side / back is a backstab (× mul, +30 focus)
      if (row.sideBack && !v.boss && !fromFront(v, f, row.sideBack.deg)) {
        dmg *= row.sideBack.mul;
        if (world.focus && f.focus && a.sideBackAt !== a.start) {
          a.sideBackAt = a.start;
          world.focus.gain(f, 'crit', frame, { melee: true });
        }
        world.emit('combat:artLevel', { frame, id: f.id, player: f.player, key: 'sideStep', what: 'sideBack', victim: v.id });
      }
      // (W-34g: the mace III — a guard broken by the shield breaker stays down a while)
      if (v.guard && !(v.noBlockUntil > frame)) guard = v.guard(f, a, row, frame);
      if (guard) {
        dmg *= guard.dmg;
        stanceD *= guard.stance;
        poiseD *= guard.poise;
      }
      if (guard && guard.kind === 'counter') stanceD = 0; // W-13b: the blow is turned aside (below)
      // W-51a: the victim's weak spot (the stone-troll's knee pits from behind) — its own multipliers for the struck part
      if (!guard && v.weakSpot) {
        const w = v.weakSpot(f, a, row, h, frame);
        if (w) {
          dmg *= w.dmg;
          stanceD *= w.stance;
        }
      }
    } else if (vTeamPlayer) {
      // W-17c: the sword's stance catches a parryable blow from the front in its window (TERV 4.4 "kósza-állás")
      // (W-34f "tükör-állás": the empowered stance catches the unparryable blows too — never a boss's)
      if (!row.unblockable && (row.parry || (v.act.def?.mirror && !f.boss)) && isStanceCatching(v) && inFront(v, f.actor.x, f.actor.z)) return stanceCaught(f, a, row, v, h, frame);
      // W-17b: the hero's parry / block (TERV 4.4) — from the front only, never an unblockable blow (the grab)
      if (!row.unblockable && (isParrying(v) || isGuarding(v)) && inFront(v, f.actor.x, f.actor.z)) {
        if (isParrying(v) && row.parry) return parried(f, a, row, v, h, frame);
        if (isGuarding(v)) return blocked(f, a, row, v, h, frame);
      }
      const lc = v.loadClass;
      const Mv = v.mods || NO_MODS; // W-34d: PJ-03 / KO-11 absorption, PJ-09 fire absorption, the situational poise
      // W-21c (K-33): the light shield — the barrow-wight's cold grasp cannot take hold (no contact at all)
      const ward = wardOf(v, frame);
      if (ward && ward.grabProof && row.tele === 'grab') {
        if (!a.warded) {
          a.warded = true;
          world.emit('combat:wardRepel', { frame, id: v.id, player: v.player, attacker: f.id, row: a.name, x: h.x, y: h.y, z: h.z });
        }
        return 0;
      }
      dmg = takenDamage({ raw: row.dmg ?? 0, type: row.type || 'slash', absorb: (v.def.armourAbsorb ?? lc?.absorb ?? 0) + (Mv.absorbPct + (row.type === 'blunt' ? Mv.bluntAbsorbPct : 0)) / 100, fireAbsorb: (lc?.fireAbsorb ?? 0) + Mv.fireAbsorbPct / 100, difficulty: v.difficulty.taken });
      dmg *= v.takenMul ?? 1; // W-22 (TERV 4.7): a frozen hero takes +20 % (src/combat/status.js)
      // W-42 (TERV-2b 4.4): the Shire elites — the Vezér's aura on his band (`dealtMul`), the Tüzes' +20 fire a hit
      if (f.dealtMul) dmg *= f.dealtMul;
      if (f.fireBonus) dmg += takenDamage({ raw: f.fireBonus, type: 'fire', absorb: 0, fireAbsorb: (lc?.fireAbsorb ?? 0) + Mv.fireAbsorbPct / 100, difficulty: v.difficulty.taken });
      if (ward) dmg *= ward.taken; // W-21c: the light shield (−40 %)
      poiseD = row.poise ?? 0;
      if (Mv.any) poiseD = Math.max(0, poiseD - heroPoiseBonus(v, Mv)); // W-34d
      // W-34g: Elendil's cry — the hero +30 poise for 8 s; empowered ("Elendil!") hyper armour 6 s
      const cb = v.cryBuff;
      if (cb && frame < cb.until) poiseD = frame < cb.hyperUntil ? 0 : Math.max(0, poiseD - cb.poise);
      // W-34d (GY-11): a hit halves what is left of the slow flask heal
      if (v.slowHeal && v.slowHeal.until > frame && dmg > 0) v.slowHeal.perFrame *= 0.5;
    } else {
      dmg = (row.dmg ?? 0) * 0.5; // enemies' heavy moves hurt each other at 50 % (TERV 6, intro)
      poiseD = (row.poise ?? 0) * 0.5;
    }
    let hs = typeof row.HS === 'number' ? row.HS : hitstopOf(row.stance ?? (row.poise ?? 0) / 4);
    const countered = !!(guard && guard.kind === 'counter');
    if (countered) hs = 0;
    if (!a.hit) {
      a.hit = true;
      a.contactFrame = frame;
      if (f.team === 'player' && !a.opened) {
        a.opened = true;
        world.bufferOf(f)?.open();
      }
      world.emitPhase(f, 'contact');
    }
    v.hp -= dmg;
    let lethal = false;
    if (v.hp <= 0) {
      if (v.infiniteHp) v.hp = v.hpMax;
      else lethal = true;
    }
    if (lethal && vTeamPlayer && secondChance(v, frame)) lethal = false; // W-34d (TU-15)
    if (lethal) hs += 3; // kill-confirm (TERV 4.9; not on criticals)
    let vhs = hs;
    let poiseBroken = false;
    let flinch = false;
    let stanceBreak = false;
    let reaction = null;
    if (vTeamPlayer) {
      const streak = v.act.kind === 'stagger' ? v.hitStreak + 1 : 1;
      poiseBroken = damagePoise(v, poiseD, frame);
      if (lethal) {
        startDeath(v, frame);
      } else if (poiseBroken) {
        v.poise = v.poiseMax;
        reaction = reactionOf(row, f.boss);
        startStagger(v, reaction, frame, v.hitStreak >= 3 && v.act.kind === 'stagger');
        startKnockback(v, row.knock || (reaction === 'short' ? 'light' : 'heavy'), f.actor.x, f.actor.z);
        vhs = Math.min(hs, 6);
      } else {
        vhs = 2; // poise holds: damage + 2 f hitstop + shake (JK-11b)
      }
      v.hitStreak = streak;
    } else if (countered) {
      vhs = 0;
    } else {
      // W-17c: the knee strike — a target whose stance was under 30 % breaks at once (not through a raised shield)
      const stanceFrac = v.stanceMax > 0 ? v.stance / v.stanceMax : 1;
      stanceBreak = damageStance(v, stanceD, frame);
      if (!stanceBreak && row.breakBelow && v.stanceMax > 0 && stanceFrac < row.breakBelow && v.act.kind !== 'broken' && !(guard && guard.kind === 'block')) stanceBreak = true;
      poiseBroken = damagePoise(v, poiseD, frame);
      if (lethal) startDeath(v, frame);
      else if (stanceBreak) {
        v.stance = 0;
        v.poise = v.poiseMax;
        startEnemyReaction(v, 'broken', frame);
      } else if (guard && guard.kind === 'break') {
        v.poise = v.poiseMax;
        // (W-34d PE-08: the charged heavy's guard break 60 → 90 f)
        startEnemyReaction(v, 'parried', frame, guard.frames + (a.name === 'charged' && f.mods ? f.mods.chargeBreak : 0), 'guardBreak');
        if (row.noBlock) v.noBlockUntil = frame + guard.frames + row.noBlock; // W-34g (shieldBreaker III)
      } else if (poiseBroken && !guard && v.act.kind !== 'parried' && canFlinch(v)) {
        v.poise = v.poiseMax;
        if (((row.knock === 'charged' && v.stanceMax > 0 && v.stance / v.stanceMax < ER.knockdownBelow) || row.topple) && !v.boss && v.def?.knockdown !== false) {
          // (W-34a: a toppling art — the staff sweep — throws a non-boss target down whatever its stance)
          // W-10b (TERV 4.9): the weak target is thrown down
          // (W-34g artStaffSweep III: the toppled target lies open for a riposte instead)
          if (row.toppleOpen && row.topple) {
            reaction = 'parried';
            startEnemyReaction(v, 'parried', frame, row.toppleOpen, 'topple');
          } else {
            reaction = 'knockdown';
            startEnemyReaction(v, 'knockdown', frame);
          }
        } else {
          flinch = true;
          startEnemyReaction(v, 'flinch', frame);
        }
        startKnockback(v, row.knock || 'light', f.actor.x, f.actor.z);
      } else if (!lethal && !stanceBreak && !countered && f.team === 'player' && v.knock.f >= v.knock.frames && HOLD_PUSH[row.feel || 'light'] && !(v.def && v.def.static)) {
        // W-10b (K-26): the poise held (or hyper armour) — the body still gives a little along the blow
        startKnockback(v, row.feel || 'light', f.actor.x, f.actor.z, HOLD_PUSH);
      }
      // W-34a: the keep-away thrust shoves the target back (TERV-2 1.4: 1.5 m), whatever the poise did
      if (row.shove && !lethal && !stanceBreak && !(guard && guard.kind === 'counter') && !v.boss && !(v.def && v.def.static) && v.act.kind !== 'critted') {
        startKnockback(v, 'shove', f.actor.x, f.actor.z, shoveTable(row.shove));
        // W-34g (artKeepAway III): the shoved target does not attack for a while
        if (row.shoveDaze && canFlinch(v) && v.act.kind !== 'parried' && v.act.kind !== 'broken') startEnemyReaction(v, 'flinch', frame, row.shoveDaze, 'shoveDaze');
      }
      // W-34f (the empowered thrust / the fan III): a hit archer always flinches
      if (row.archerFlinch && /archer/.test(v.def?.id || '') && !lethal && !stanceBreak && !v.boss && v.act.kind !== 'parried' && v.act.kind !== 'critted' && v.act.kind !== 'broken') {
        flinch = true;
        startEnemyReaction(v, 'flinch', frame, row.archerFlinch, 'archerFlinch');
      }
      // W-34d (PJ-08): the shield bash stuns a non-boss 40 f
      const bashStun = a.name === 'bash' ? Math.max(f.mods ? f.mods.bashStun : 0, row.bashDaze || 0) : 0; // (W-34h: the bash III 20 f)
      if (bashStun > 0 && !lethal && !stanceBreak && !v.boss && !countered && v.act.kind !== 'parried' && v.act.kind !== 'critted' && v.act.kind !== 'broken') {
        flinch = true;
        startEnemyReaction(v, 'flinch', frame, bashStun, 'bashStun');
      }
      // W-17c: the flame sweep's light shock on a barrow-wight (TERV 4.4: 30 f) — after any other reaction choice
      if (row.lightShock && v.def?.lightShock && !lethal && !stanceBreak && v.act.kind !== 'parried' && v.act.kind !== 'critted') {
        flinch = true;
        startEnemyReaction(v, 'flinch', frame, row.lightShock, 'lightShock');
        world.emit('combat:lightShock', { frame, id: v.id, attacker: f.id, frames: row.lightShock });
      }
    }
    v.clock.freeze(vhs);
    // the victim's shake: ±(1 + stance / 10) cm across the hit direction (4.9)
    const dx = v.actor.x - f.actor.x;
    const dz = v.actor.z - f.actor.z;
    const dl = Math.hypot(dx, dz) || 1;
    const shakeCm = 1 + (row.stance ?? (row.poise ?? 0) / 4) / 10;
    if (v.onHitstop) v.onHitstop(v, vhs, shakeCm, dx / dl, dz / dl);
    stats.hits++;
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: a.name, damage: dmg, stance: stanceD, poise: poiseD, hs, victimHs: vhs, lethal, crit: null,
      part: h.part, x: h.x, y: h.y, z: h.z, dirX: dx / dl, dirZ: dz / dl, shakeCm, poiseBroken, flinch, stanceBreak, reaction, guard: guard ? guard.kind : null,
      resolve: row.resolveDmg ?? 0, projectile: !!a.projectile,
    });
    if (f.team === 'player') wear(f, a, h.x, h.y, h.z, frame);
    if (countered) {
      // W-13b (TERV 6.3 #11): the enemy's counter turned the blow aside — the attacker is open for `frames`
      startStagger(f, guard.react || 'countered', frame);
      startKnockback(f, 'light', v.actor.x, v.actor.z);
    }
    return hs;
  }

  /**
   * W-17c (TERV 5.1): one landed blow on a weapon with wear (the brittle sword) — the crack on the 6th, on the 8th it
   * breaks: the hand is empty (actions.js breakMainWeapon), the rest of this swing hits nothing.
   */
  function wear(f, a, x, y, z, frame) {
    const w = a.weapon;
    if (!w || !w.breaksAfter || w !== f.main) return;
    const r = wearHit(f, w);
    if (r === 'crack') world.emit('combat:weaponCrack', { frame, id: f.id, player: f.player, weapon: w.id, hits: f.wear[w.id], x, y, z });
    else if (r === 'break') {
      a.broken = true;
      breakMainWeapon(f);
      world.emit('combat:weaponBreak', { frame, id: f.id, player: f.player, weapon: w.id, hits: f.wear[w.id], x, y, z });
    }
  }

  /**
   * W-17c (TERV 4.4 "kósza-állás"): the stance caught a parryable enemy blow in its window — no damage, the attacker
   * a short hitstop; the counter cut (sword.stanceCounter, no stamina) starts at once, turned to the attacker.
   */
  function stanceCaught(f, a, row, v, h, frame) {
    v.act.caught = true;
    firstContact(f, a, frame);
    // W-34f (TERV-2b 3.2 #2 III): the stance's counter +20 focus
    if (v.act.def?.counterFocus && world.focus && v.focus) world.focus.gain(v, 'counter', frame, { n: v.act.def.counterFocus, melee: true });
    const hs = typeof row.HS === 'number' ? row.HS : hitstopOf((row.poise ?? 0) / 4);
    if (v.onHitstop) v.onHitstop(v, 2, 1, 0, 0);
    stats.hits++;
    const dx = v.actor.x - f.actor.x;
    const dz = v.actor.z - f.actor.z;
    const dl = Math.hypot(dx, dz) || 1;
    world.emit('combat:stanceCatch', { frame, id: v.id, player: v.player, attacker: f.id });
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: a.name, damage: 0, stance: 0, poise: 0, hs, victimHs: 0, lethal: false, crit: null,
      part: h.part, x: h.x, y: h.y, z: h.z, dirX: dx / dl, dirZ: dz / dl, shakeCm: 1, poiseBroken: false, flinch: false, stanceBreak: false, reaction: 'stanceCatch', guard: 'parry',
    });
    const cr = SWORD.stanceCounter;
    startAttack(v, cr, { name: 'stanceCounter', cls: SWORD, weapon: v.main, hand: 'main', frame, turnYaw: yawOf(-dx, -dz), target: f, lowExt: false, map: MAPS.MAP_PLAIN, noCost: true });
    return hs;
  }

  /** Marks the first contact of an attack (the buffer, the contact phase). */
  function firstContact(f, a, frame) {
    if (a.hit) return;
    a.hit = true;
    a.contactFrame = frame;
    if (f.team === 'player' && !a.opened) {
      a.opened = true;
      world.bufferOf(f)?.open();
    }
    world.emitPhase(f, 'contact');
  }

  /**
   * W-17b (TERV 4.4, 4.6): the hero's parry turned an enemy blow in its active frames — no damage; the enemy is open
   * (`parried`, riposte-able) for 90 f; a boss only after 3 parries within 6 s, every other one is + 20 stance damage.
   * Returns the attacker-side hitstop.
   */
  function parried(f, a, row, v, h, frame) {
    let open = true;
    let stanceBreak = false;
    if (f.boss) {
      if (frame - f.parryAt > SH.boss.within) f.parryN = 0;
      if (f.parryN === 0) f.parryAt = frame;
      f.parryN++;
      open = f.parryN >= SH.boss.parries;
      if (open) f.parryN = 0;
    }
    firstContact(f, a, frame);
    const hs = typeof row.HS === 'number' ? row.HS : hitstopOf((row.poise ?? 0) / 4);
    if (open) {
      f.poise = f.poiseMax;
      startEnemyReaction(f, 'parried', frame, SH.parried);
    } else {
      stanceBreak = damageStance(f, SH.boss.stance, frame);
      if (stanceBreak) {
        f.stance = 0;
        f.poise = f.poiseMax;
        startEnemyReaction(f, 'broken', frame);
      }
    }
    v.parriedFrame = frame;
    // W-34h: the parry's level III (row `parryFreeNext`): the next parry costs no stamina
    if (v.act.row && v.act.row.parryFreeNext) v.parryStamFree = true;
    // W-34f "visszavágó hárítás": the parry with LT held (and the focus) takes 40 stance off the attacker
    const empSt = world.focus && v.focus ? world.focus.parried(v, f, frame, EMP_PARRY.stance) : 0;
    if (empSt > 0 && f.stanceMax > 0 && !stanceBreak) {
      if (damageStance(f, empSt, frame)) {
        stanceBreak = true;
        f.stance = 0;
        f.poise = f.poiseMax;
        startEnemyReaction(f, 'broken', frame);
      }
    }
    const Mv = v.mods;
    if (Mv) {
      // W-34d (PJ-07): a parry takes 20 stance off the attacker (no break out of the opening)
      if (Mv.parryStance && f.stanceMax > 0) f.stance = Math.max(open ? 1 : 0, f.stance - Mv.parryStance);
      // W-34d (PJ-15): the next blow within 90 f is free + hyper armour; 3 parries in a row → 4 s of half block cost
      if (Mv.parryFree) {
        v.parryFreeUntil = frame + 90;
        v.parryStreak = frame - (v.parryStreakAt ?? -1e9) <= 180 ? (v.parryStreak | 0) + 1 : 1;
        v.parryStreakAt = frame;
        if (v.parryStreak >= 3) {
          v.wallUntil = frame + 240;
          v.parryStreak = 0;
          world.emit('combat:talent', { frame, id: v.id, player: v.player, talent: 'PJ-15', what: 'wall', until: v.wallUntil });
        }
      }
    }
    if (v.onHitstop) v.onHitstop(v, 2, 1, 0, 0);
    stats.hits++;
    const dx = v.actor.x - f.actor.x;
    const dz = v.actor.z - f.actor.z;
    const dl = Math.hypot(dx, dz) || 1;
    world.emit('combat:parry', { frame, id: v.id, player: v.player, attacker: f.id, open, boss: !!f.boss });
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: a.name, damage: 0, stance: open ? 0 : SH.boss.stance, poise: 0, hs, victimHs: 0, lethal: false, crit: null,
      part: h.part, x: h.x, y: h.y, z: h.z, dirX: dx / dl, dirZ: dz / dl, shakeCm: 1, poiseBroken: false, flinch: false, stanceBreak, reaction: open ? 'parried' : null, guard: 'parry',
    });
    return hs;
  }

  /**
   * W-17b (TERV 4.4): an enemy blow on the hero's raised guard — the damage × (1 − damping), the stamina pays the blow's
   * stamina damage × (1 − stability / 100); covered → the block stagger (light / heavy / boss frames of the guard, the
   * slide back), the guard counter window (stagger + 12 f from the contact), `blockedFrame` (W-13a combos); not covered
   * → the guard breaks: stamina 0, 60 f defenceless. The shield takes no hitstop (the stagger counts real frames).
   */
  function blocked(f, a, row, v, h, frame) {
    const g = v.blockGuard;
    const lc = v.loadClass;
    const fire = row.type === 'fire';
    const Mv = v.mods || NO_MODS; // W-34d: absorption, PJ-11 fire damping / cost, PJ-01 / PE-11 stability, PJ-15 wall
    const raw = takenDamage({ raw: row.dmg ?? 0, type: row.type || 'slash', absorb: (v.def.armourAbsorb ?? lc?.absorb ?? 0) + (Mv.absorbPct + (row.type === 'blunt' ? Mv.bluntAbsorbPct : 0)) / 100, fireAbsorb: (lc?.fireAbsorb ?? 0) + Mv.fireAbsorbPct / 100, difficulty: v.difficulty.taken });
    const dmg = raw * (1 - (fire ? Math.min(1, g.fireDamping + Mv.blockFireDamp) : g.damping)) * (wardOf(v, frame)?.taken ?? 1); // (W-21c: the light shield)
    let cost = blockCost(row, g, Mv.stability);
    if (Mv.any) cost *= Mv.blockCostMul * ((v.wallUntil ?? -1) > frame ? 0.5 : 1);
    const cls = blowClass(f, row);
    const broke = !!v.stamina && cost > v.stamina.value;
    if (v.stamina) {
      v.stamina.value = Math.max(0, v.stamina.value - cost);
      v.stamina.regenFrames = 0;
    }
    firstContact(f, a, frame);
    const hs = typeof row.HS === 'number' ? row.HS : hitstopOf((row.poise ?? 0) / 4);
    v.hp -= dmg;
    let lethal = false;
    if (v.hp <= 0) {
      if (v.infiniteHp) v.hp = v.hpMax;
      else lethal = true;
    }
    v.blockedFrame = frame;
    let stun = 0;
    if (lethal && secondChance(v, frame)) lethal = false; // W-34d (TU-15)
    if (lethal) startDeath(v, frame);
    else if (broke) {
      v.gcUntil = -1;
      startStagger(v, 'guardBreak', frame);
      startKnockback(v, 'heavy', f.actor.x, f.actor.z);
    } else {
      stun = g.blockstun[cls];
      startBlockstun(v, frame, stun, SH.pushback[cls], f.actor.x, f.actor.z);
      v.gcUntil = frame + stun + SH.gcWindow;
      if (Mv.gcWindow) v.gcUntil = Math.max(v.gcUntil, frame + Mv.gcWindow); // W-34d (PJ-12)
    }
    const dx = v.actor.x - f.actor.x;
    const dz = v.actor.z - f.actor.z;
    const dl = Math.hypot(dx, dz) || 1;
    const shakeCm = 1 + (row.poise ?? 0) / 40;
    if (v.onHitstop) v.onHitstop(v, broke ? 6 : 2, shakeCm, dx / dl, dz / dl);
    stats.hits++;
    const guard = broke ? 'break' : 'block';
    world.emit('combat:block', { frame, id: v.id, player: v.player, attacker: f.id, cls, cost, stamina: v.stamina ? v.stamina.value : 0, damage: dmg, stun, broke, guard: g.kind, until: v.gcUntil });
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: a.name, damage: dmg, stance: 0, poise: 0, hs, victimHs: 0, lethal, crit: null,
      part: h.part, x: h.x, y: h.y, z: h.z, dirX: dx / dl, dirZ: dz / dl, shakeCm, poiseBroken: broke, flinch: false, stanceBreak: false, reaction: broke ? 'guardBreak' : 'blockstun', guard,
    });
    return hs;
  }

  /**
   * W-13b: a blow of `f`'s current attack outside its blade sweep (the 2h's ground-slam shockwave, TERV 6.2): `v` takes
   * `row` at (x, y, z) as a contact of that swing — not when the blade already hit it in this swing, not through a wall,
   * not while invulnerable. Returns true if it landed.
   */
  function areaHit(f, v, row, x, y, z, frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !v.alive || v === f || v.team === f.team || isInvulnerable(v) || v.act.kind === 'critted') return false;
    const sw = sweepFor(f.sweeps, geomOf(f, a), f.team === 'player' ? 1.1 : 0.9);
    if (sw.hasHit(v.id) || !canSee(f, v)) return false;
    updateHurtbox(v);
    const h = hitPool[hits.length] || { fighter: null, part: null, x: 0, y: 0, z: 0 };
    h.fighter = v;
    h.part = 'legs';
    h.x = x;
    h.y = y;
    h.z = z;
    applyHit(f, a, row, v, h, frame);
    return true;
  }

  /**
   * W-34a (TERV-2b 3.4 "a resolve-láncon át"): a thrown projectile of `f` reached `v` at (x, y, z) — the SAME chain as a
   * blade's contact (the enemy's guard / block / counter, the damage and its resistances, poise / stance and the
   * reactions, the victim's hitstop, the hit event and its feel). `pact` is the projectile's own action record
   * ({ kind: 'attack', name, row, weapon, hand, projectile: true, hit, opened … }: the thrower may be doing something
   * else by now): no attacker hitstop, no buffer, no blade. A dodging (invulnerable) target was skipped by the flight
   * test already. Returns the victim-side hitstop (0: nothing landed).
   */
  function projectileHit(f, pact, v, x, y, z, frame) {
    if (!v.alive || v === f || v.team === f.team || isInvulnerable(v) || v.act.kind === 'critted') return 0;
    updateHurtbox(v);
    let h = hitPool[hits.length];
    if (!h) {
      h = { fighter: null, part: null, x: 0, y: 0, z: 0 };
      hitPool[hits.length] = h;
    }
    h.fighter = v;
    h.part = y - v.actor.y > v.height * 0.8 ? 'head' : y - v.actor.y < v.height * 0.45 ? 'legs' : 'torso';
    h.x = x;
    h.y = y;
    h.z = z;
    pact.hit = true; // (the contact phase / buffer belong to the thrower's own action, not to this flight)
    pact.opened = true;
    return applyHit(f, pact, pact.row, v, h, frame);
  }

  function applyCrit(f, frame) {
    const a = f.act;
    a.critPending = false;
    const v = a.target;
    if (!v || !v.alive) return;
    const row = a.row;
    let dmg;
    if (row.kill) dmg = v.hp;
    else dmg = playerDamage({ weapon: a.weapon || f.main, row, attrs: f.attrs, upgrade: f.upgrade, twoHand: f.twoHand, res: v.res, light: v.lightMult ?? 1, difficulty: f.difficulty.dealt, crit: true });
    if (!row.kill && f.mods) dmg *= critMul(f.mods, a); // W-34d (PE-09, PJ-07, KO-08, KO-09)
    v.hp -= dmg;
    let lethal = false;
    if (v.hp <= 0) {
      if (v.infiniteHp) v.hp = v.hpMax;
      else lethal = true;
    }
    const hs = row.HS ?? 14;
    f.clock.freeze(hs);
    v.clock.freeze(hs);
    if (f.onHitstop) f.onHitstop(f, hs, 0, 0, 0);
    if (v.onHitstop) v.onHitstop(v, hs, 2, 0, 0);
    if (lethal) startDeath(v, frame);
    a.hit = true;
    stats.hits++;
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: a.name, damage: dmg, stance: 0, poise: 0, hs, victimHs: hs, lethal, crit: a.name,
      part: 'torso', x: v.actor.x, y: v.actor.y + v.height * 0.6, z: v.actor.z, dirX: 0, dirZ: 0, shakeCm: 2, poiseBroken: false, flinch: false, stanceBreak: false, reaction: null,
    });
    // W-34f: the finisher's extra (finRangerRiposte: the men / orcs within 4 m falter)
    if (row.fin && world.focus) world.focus.finisherHit(f, v, row, frame);
    // W-17c: a critical is a landed blow too (the brittle sword's wear); the stomp is the foot's
    if (f.team === 'player' && !row.kill) wear(f, a, v.actor.x, v.actor.y + v.height * 0.6, v.actor.z, frame);
  }

  function wallCaught(f, a, frame) {
    a.wall = true;
    const row = a.row;
    a.activeEnd = a.t + 1; // the rest of the active phase is lost
    a.endT = a.activeEnd + a.R + WALL.recoveryAdd; // 6 f bounce at its start, R + 8 f
    a.rcAt = a.r + 1 + (row.RC ?? row.R) + WALL.recoveryAdd;
    a.chainable = false;
    a.chOpen = true;
    if (f.team === 'player' && !a.opened) {
      a.opened = true;
      world.bufferOf(f)?.open();
    }
    world.emitPhase(f, 'wallCatch');
    world.emit('combat:wallCatch', { frame, id: f.id, player: f.player, x: WC.x, y: WC.y, z: WC.z, nx: WC.nx, ny: WC.ny, nz: WC.nz, depth: WC.depth, planeDeg: WC.planeDeg, bounce: WALL.bounce });
  }

  return { step, stats, geomOf, areaHit, projectileHit, blade: (f, tau, outB, outT) => { geomOf(f, f.act); blade(f, f.act, f.act.row.arc || DEFAULT_ARC, tau, outB, outT); } };
}

/**
 * The hit-resolution system (STEP_ORDER.hit = 700, after the physics). It works on the combat world created by
 * combat/combat.js (ctx.combat); register both: ?extra=combat/combat.js,combat/resolve.js,combat/hit.js.
 */
export const SYSTEM = {
  id: 'combat-resolve',
  order: STEP_ORDER.hit,
  modes: ['game', 'sandbox'],
  create(ctx) {
    return {
      step(frame) {
        if (ctx.combat) ctx.combat.resolve(frame);
      },
    };
  },
};
