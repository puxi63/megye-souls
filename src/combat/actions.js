// The fighter and its action state machine (TERV 4.1, 4.3, 4.5, 4.6; D-46, D-47, JK-02/03/08/11/16/17). One fighter per
// combatant (the hero and every enemy); the player's commands come from controller.js, an enemy's from its AI
// (W-08a+) through startAttack(). Nothing here allocates per step.
//
// Time (D-46): every action counts two clocks from its first frame (f0 = the step it starts in):
//   r  REAL frames — the cancel (RC) and chain (CH) windows and every transition-table frame (4.1 table) use r;
//   t  ANIMATION frames — phases (S / A / R), the hitbox, the forward step, i-frames, the free phase; t stands still
//      while the fighter's clock is frozen (hitstop, core/clock.js), so hitstop delays the free phase but not RC / CH.
// An attack: t < S startup (no buffer) · S ≤ t < activeEnd active (resolve.js sweeps the blade) · activeEnd ≤ t < endT
// recovery · t = endT free. The buffer (W-02) opens on the first contact or at the end of the active phase; RC opens at
// r = S + A + RC (− 4 on a hit), CH at r = S + A + CH (− 4 on a hit), never before the active phase is over in
// animation time; the light chain stays open until free + 12 f (a delayed chain hit).
//
// Action kinds: idle · attack · roll · backstep · item · jump · stagger (player reaction) · flinch / broken / critted
// (enemy reactions) · crit (riposte / backstab / stomp) · dead. W-17b (TERV 4.3 / 4.4): block (LB held with a shield
// or a two-handed weapon: raised in 3 f, lowered in 4 f, walking 1.8 m/s, stamina regen × 0.35) · blockstun (the block
// stagger after a blocked blow; still guarding) · parry (LT with a shield: S / A / R of the shield table; W-17c: LB
// with the dual daggers) · grip (the 12 f two-handed grip change). W-17c (TERV 4.4): stance (the sword's "kósza-állás":
// a parryable blow in its window is answered by the counter cut) · raise (the torch held up: LB held) · relight (the
// tinderbox, 60 f); an attack row may carry its own i-frames (`iframes`) and a side step (`side`, the dagger's ability).
// W-17d (TERV 5.6, K-18 / K-22): cast (a spell of src/data/spells.js: the wind-up S, the release A — the effect is
// applied by src/combat/spells.js in the hit step while castLive() — the recovery R, RC in real frames; the stamina is
// paid at the start and does not regenerate until the end, D-47).
import { createActorClock } from '../core/clock.js';
import { CLASSES, defense, enemyReactions, grip as GRIP, hitstopOf, items as ITEMS, knockback as KNOCK, ON_HIT_EARLY, reactions as REACT, shield as SH, stepping, torch as TORCH_ROWS, turning, wallCatch as WALL } from '../data/frames.js';
import { LOAD_CLASSES, loadClass, parryWindow, RANGER } from '../data/player.js';
import { flaskDefOf } from '../progression/modifiers.js';
import { weapon as weaponDef } from '../data/weapons.js';
import { createCustomHurtbox, createHurtbox } from '../phys/hurtbox.js';
import { createStamina } from './stamina.js';
import { makeTraits } from './traits.js';
import { gripAllowed, guardOf, offHandFor, twoHandOnly } from './weapons.js';

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

/** Wraps an angle to (−π, π]. */
export function wrapAngle(a) {
  a %= TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

/** Yaw (0 = +z, + turns left) of a world direction (x, z). */
export const yawOf = (x, z) => Math.atan2(x, z);

/** Rotates yaw `cur` towards `target` by at most `max` radians. */
export function turnToward(cur, target, max) {
  const d = wrapAngle(target - cur);
  if (Math.abs(d) <= max) return target;
  return wrapAngle(cur + Math.sign(d) * max);
}

const easeOut = (x) => {
  const k = 1 - (x < 0 ? 0 : x > 1 ? 1 : x);
  return 1 - k * k;
};

// Buffer window maps per action (W-02 buffer.beginAction). Window names are free; 'never' is never opened.
const MAP_CHAINABLE = Object.freeze({ roll: 'rc', skill: 'rc', offhand: 'rc', light: 'ch', heavy: 'ch', item: 'free' });
const MAP_CHAINABLE_TORCH = Object.freeze({ roll: 'rc', skill: 'rc', offhand: 'ch', light: 'ch', heavy: 'ch', item: 'free' });
const MAP_PLAIN = Object.freeze({ roll: 'rc', skill: 'rc', offhand: 'rc', light: 'free', heavy: 'free', item: 'free' });
const MAP_PLAIN_TORCH = Object.freeze({ roll: 'rc', skill: 'rc', offhand: 'free', light: 'free', heavy: 'free', item: 'free' });
const MAP_ROLL = Object.freeze({ roll: 'roll', skill: 'block', offhand: 'block', light: 'atk', heavy: 'atk', item: 'free' });
const MAP_ROLL_TORCH = Object.freeze({ roll: 'roll', skill: 'block', offhand: 'atk', light: 'atk', heavy: 'atk', item: 'free' });
const MAP_CHARGE = Object.freeze({ roll: 'rc', skill: 'never', offhand: 'never', light: 'never', heavy: 'never', item: 'never' });
const MAP_JUMP = Object.freeze({ roll: 'never', skill: 'never', offhand: 'never', light: 'air', heavy: 'air', item: 'never' });
const MAP_REACT = Object.freeze({ roll: 'rc', skill: 'free', offhand: 'free', light: 'free', heavy: 'free', item: 'free' });
// W-17b: the block stagger, the parry, the grip change — every kind waits for the end (a guard counter pressed during
// the stagger runs when it ends)
const MAP_FREE = Object.freeze({ roll: 'free', skill: 'free', offhand: 'free', light: 'free', heavy: 'free', item: 'free' });

let nextId = 1;

/**
 * Creates a fighter. o = {
 *   world, id, team: 'player' | 'enemy', player (0 / 1 for heroes), actor { x, y, z, yaw } (feet point, W-04 yaw),
 *   body (phys body, optional), def (hero RANGER / HOBBIT or enemy data), height, radius,
 *   main / off (weapon ids, players), attrs, hp, boss, infiniteHp (training dummy), res (enemy resistances),
 *   poise, stance, traits, hurtbox (custom capsule defs), turnDeg (enemy turn rate °/s) }
 */
export function createFighter(o) {
  const def = o.def || (o.team === 'player' ? RANGER : {});
  const team = o.team || 'enemy';
  const isPlayer = team === 'player';
  const height = o.height ?? def.height ?? 1.85;
  const radius = o.radius ?? def.radius ?? 0.35;
  const actor = o.actor || { x: 0, y: 0, z: 0, yaw: 0 };
  const hp = o.hp ?? def.hp ?? 100;
  const f = {
    id: o.id ?? `F${nextId++}`,
    team,
    player: isPlayer ? (o.player ?? 0) : -1,
    world: o.world,
    def,
    actor,
    body: o.body || null,
    height,
    radius,
    boss: !!(o.boss ?? def.boss),
    traits: makeTraits(o.traits ?? def.traits ?? {}),
    res: o.res ?? def.res ?? null,
    alive: true,
    infiniteHp: !!(o.infiniteHp ?? def.infiniteHp),
    hp,
    hpMax: hp,
    attrs: o.attrs ?? def.attrs ?? { vig: 10, end: 10, str: 10, dex: 10 },
    upgrade: o.upgrade ?? 0,
    twoHand: false,
    // W-17b: the two-handed grip of a one-and-two-handed main weapon (T / Y), the off-hand weapon put away meanwhile
    // (the shield on the back, the torch on the belt), the guard the fighter blocks with (weapons.js guardOf), the LT
    // option of a shield ('parry' | 'bash', TERV 4.4), the last blocked blow (W-13a: the 2 → 4 combo waits for it),
    // the guard counter window (the last frame a light / heavy press turns into the guard counter)
    gripTwo: !!o.gripTwo,
    offStowed: null,
    blockGuard: null,
    skillMode: o.skillMode ?? 'parry',
    blockedFrame: -1e9,
    gcUntil: -1,
    parriedFrame: -1e9,
    resumeBlock: false,
    // enemies: the boss's parry count (TERV 4.4: 3 parries within 6 s open it)
    parryN: 0,
    parryAt: -1e9,
    // K-23: the torch's fuel (s; null = endless — the sandbox without the progression); src/progression sets
    // `torchState` from the equipment, weapons.js torchPlace() turns it into hand / belt / none with the grip
    torchFuel: o.torchFuel ?? null,
    // W-17c: the torch put out until this frame (the barrow-wight's #8, weapons.js snuffTorch), the tinderbox charges
    // (null = endless; src/progression sets them from the save), the frame each ability is ready again (cd 6 s, by
    // key), the wear of the brittle weapons (landed blows by weapon id), the left weapon's own upgrade (the dual
    // dagger; null → the main one's, as before), how long LB has been held (the torch raise)
    torchOutUntil: -1,
    tinder: o.tinder ?? null,
    abilityReadyAt: {},
    wear: {},
    offUpgrade: null,
    offHeld: 0,
    difficulty: o.difficulty ?? { dealt: 1, taken: 1 },
    // poise / stance (poise.js)
    poise: 0,
    poiseMax: 0,
    stance: o.stance ?? def.stance ?? 0,
    stanceMax: o.stance ?? def.stance ?? 0,
    lastHitFrame: -1e9,
    lastStanceHit: -1e9,
    hitStreak: 0,
    flipped: false, // a stompable target on its back (W-15)
    unaware: false, // not yet noticed the player (stance +20 %, W-08a AI sets it)
    // equipment (players)
    main: null,
    off: null,
    loadRatio: 0,
    loadClass: null,
    reachScale: def.reachScale ?? 1,
    // flask / items
    flask: def.flask ? def.flask.charges : 0,
    // the action
    clock: createActorClock(),
    dt: 0,
    act: makeAct(),
    stamina: null,
    // chain state (player)
    chain: { cls: null, index: 0, until: -1, hand: 'main' },
    sprintFrames: 0,
    speed: 0, //            locomotion speed m/s (controller.js)
    moveYaw: 0,
    // roll direction captured at the press (TERV 4.1/7)
    rollDir: { x: 0, z: 1, neutral: true, frame: -1 },
    // per-step output: world displacement wanted this step (applied to the body or the actor)
    move: { x: 0, z: 0 },
    driveBody: true, //     false: the actor code (W-08a) reads `move` and drives the body itself
    syncFromBody: true, //  true: resolve.js copies the body position to the actor before the hit test
    // knockback in progress (victim)
    knock: { dx: 0, dz: 0, dist: 0, frames: 0, f: 0 },
    // hurtbox (phys/hurtbox.js) and the weapon sweeps
    hurtbox: null,
    sweeps: new Map(), //    resolve.js: one sweep per blade radius (created once)
    lowSweeps: new Map(),
    // the AI's target for enemy tracking (W-08a sets it); the player's lock-on target comes from W-07
    aiTarget: null,
    turnRate: ((o.turnDeg ?? def.turnDeg ?? 180) * D2R) / 60,
    // hooks for W-08a / W-04 (all optional): hitstop → anim.freeze, action start → anim.play
    onHitstop: null,
    onAction: null,
    // blade source override (W-08b: bone-driven blade); null → the procedural hitbox.js
    bladeSource: null,
    // QA / debug
    log: null,
  };
  if (o.hurtbox) f.hurtbox = createCustomHurtbox(o.hurtbox);
  else f.hurtbox = createHurtbox({ height, arms: !isPlayer });
  if (isPlayer) {
    f.stamina = createStamina({
      max: o.stamina ?? def.stamina ?? 100,
      onEmpty: (kind, frame) => f.world?.emit('combat:noStamina', { player: f.player, id: f.id, kind, frame }),
    });
    equip(f, 'main' in o ? o.main : def.mainHand ?? null, 'off' in o ? o.off : def.offHand ?? null);
    f.poiseMax = f.poise = o.poise ?? f.loadClass.poise;
  } else {
    f.poiseMax = f.poise = o.poise ?? def.poise ?? 0;
  }
  f.updateHurtbox = () => updateHurtbox(f);
  updateHurtbox(f);
  return f;
}

function makeAct() {
  return {
    kind: 'idle',
    name: null, //       row name ('light1', 'heavy', 'roll', …)
    row: null,
    cls: null, //        weapon class table (frames.js) or null
    weapon: null,
    hand: 'main',
    start: 0,
    r: 0,
    t: 0,
    S: 0,
    A: 0,
    R: 0,
    activeEnd: 0,
    endT: 0,
    rcAt: -1,
    chAt: -1,
    rcOpen: false,
    chOpen: false,
    opened: false,
    hit: false,
    contactFrame: -1,
    hitstopDone: false,
    chainable: false,
    chainIndex: 0,
    charging: false,
    chargeFrames: 0,
    gate: -1,
    chargedRow: null,
    wall: false,
    iframeFrom: 1,
    iframeTo: 0,
    invulnerable: false,
    armorFrom: 0,
    armorTo: -1,
    armorPool: 0,
    stepDist: 0,
    stepScale: 1,
    stepPrev: 0,
    track: 0,
    turnFrom: 0,
    lowExt: false,
    multiAt: -1,
    lowerAt: -1, //      block: the frame (t) the guard started down
    raised: false, //    block: started already raised (back from the block stagger)
    target: null, //     crit target / tracked target
    critPending: false,
    dirX: 0,
    dirZ: 1,
    dist: 0,
    doneAt: 1,
    prevFrac: 0,
    def: null, //        roll / backstep / item / reaction definition
    airborne: false,
    landed: false,
    carryX: 0,
    carryZ: 0,
    reaction: null,
    swish: false,
    sideX: 0, //         W-17c: the side step of an ability row (unit world direction), its progress
    sideZ: 0,
    sidePrev: 0,
    broken: false, //    W-17c: the weapon broke on this swing — no more contacts
    caught: false, //    W-17c: the stance caught a blow
    ambush: null, //     W-34a: the critical is an ambush from cover ('rise' | 'hedge')
    thrown: 0, //        W-34a: projectiles this throw row released already (combat/throw.js)
  };
}

/** Equips weapons (player): the main hand and the off hand (ids of src/data/weapons.js); updates the load class. */
export function equip(f, mainId, offId) {
  f.main = mainId ? weaponDef(mainId) : null;
  // W-17a: a two-handed-only weapon (the greatsword) takes both hands — no off hand, strength × 1.5 (combat/weapons.js)
  const off = offHandFor(f.main, offId);
  f.off = off ? weaponDef(off) : null;
  f.offStowed = null;
  applyGrip(f);
  const def = f.def;
  const offW = f.off ?? f.offStowed;
  const w = (f.main?.weight ?? 0) + (offW?.weight ?? 0) + (def.spare || []).reduce((s, id) => s + weaponDef(id).weight, 0) + (def.armourWeight ?? 0);
  f.loadRatio = def.capacity ? w / def.capacity : 0;
  f.loadClass = loadClass(f.loadRatio);
  // W-34d (KO-11): the light load up to 40 % (src/progression/modifiers.js — `fighter.mods`, null: none)
  if (f.mods && f.mods.lightLoad > 0 && f.loadRatio < f.mods.lightLoad) f.loadClass = LOAD_CLASSES[0];
  if (f.stamina) f.stamina.base = f.loadClass.id === 'heavy' ? 0.8 : 1;
}

/**
 * W-17b: the grip state from `f.gripTwo` — a two-handed-only weapon is always two-handed; a one-and-two-handed main
 * weapon is two-handed while the grip is on: the off-hand weapon is put away (`offStowed`: the shield on the back, the
 * torch on the belt — K-23) and comes back when the grip ends. Updates the guard. (The load does not change: the
 * stowed weapon is still carried.)
 */
export function applyGrip(f) {
  if (!gripAllowed(f.main)) f.gripTwo = false;
  const two = twoHandOnly(f.main) || f.gripTwo;
  if (two && f.off) {
    f.offStowed = f.off;
    f.off = null;
  } else if (!two && f.offStowed) {
    f.off = f.offStowed;
    f.offStowed = null;
  }
  f.twoHand = two;
  f.blockGuard = guardOf(f);
}

/** W-17b: sets the two-handed grip (true / false) at once (the progression's saved grip; QA). */
export function setTwoHandGrip(f, on) {
  f.gripTwo = !!on;
  applyGrip(f);
}

/** The procedural hurtbox from the actor transform (phys yaw: 0 faces −z → yaw + π). */
export function updateHurtbox(f) {
  const a = f.actor;
  f.hurtbox.fromTransform(a.x, a.y, a.z, a.yaw + Math.PI);
}

// ------------------------------------------------------------------------------------------------- queries

/** Is the fighter free to act (no action running)? */
export const isFree = (f) => f.alive && f.act.kind === 'idle';

/** Invulnerable this frame? (roll / backstep i-frames, crit, knockdown, dead) */
export function isInvulnerable(f) {
  const a = f.act;
  if (!f.alive) return true;
  if (a.invulnerable) return true;
  return a.t >= a.iframeFrom && a.t <= a.iframeTo;
}

/** W-17b: is the fighter's guard up this frame (a raised block or the block stagger)? */
export function isGuarding(f) {
  const a = f.act;
  if (!f.blockGuard || !f.alive) return false;
  if (a.kind === 'blockstun') return true;
  if (a.kind === 'attack' && a.row && a.row.guardKeep) return true; // W-34f (H-1): the thrust from behind the raised shield
  return a.kind === 'block' && a.lowerAt < 0 && (a.raised || a.t >= SH.raise);
}

/** W-17b: is the fighter's parry in its active frames? */
export const isParrying = (f) => f.act.kind === 'parry' && f.act.t >= f.act.S && f.act.t < f.act.activeEnd;

/** W-17d: is a spell's release live this step (the animation clock advanced into A)? */
export function castLive(f) {
  const a = f.act;
  return a.kind === 'cast' && f.dt === 1 && a.t >= a.S && a.t < a.activeEnd;
}

/** W-17c: is the sword's stance in its catching window (TERV 4.4 "ablak f4–16")? */
export const isStanceCatching = (f) => f.act.kind === 'stance' && !f.act.caught && f.act.t >= f.act.def.from && f.act.t <= f.act.def.to;

/** The phase name of the current action (debug HUD, QA). */
export function phaseOf(f) {
  const a = f.act;
  if (a.kind === 'parry') return a.t < a.S ? 'startup' : a.t < a.activeEnd ? 'active' : a.t < a.endT ? 'recovery' : 'free';
  if (a.kind === 'stance') return a.t < a.def.hold ? 'stance' : 'recovery';
  if (a.kind === 'cast') return a.t < a.S ? 'windup' : a.t < a.activeEnd ? 'release' : a.t < a.endT ? 'recovery' : 'free';
  if (a.kind !== 'attack' && a.kind !== 'crit') return a.kind;
  if (a.charging) return 'charge';
  if (a.t < a.S) return 'startup';
  if (a.t < a.activeEnd) return 'active';
  if (a.wall && a.t < a.activeEnd + WALL.bounce) return 'bounce';
  if (a.t < a.endT) return 'recovery';
  return 'free';
}

/** Is the hitbox of this attack live on this step (the animation clock advanced into the active phase)? */
export function hitboxLive(f) {
  const a = f.act;
  return a.kind === 'attack' && !a.charging && f.dt === 1 && a.t >= a.S && a.t < a.activeEnd;
}

// ------------------------------------------------------------------------------------------------- starting actions

function emit(f, type, extra) {
  f.world?.emitPhase(f, type, extra);
}

function beginCommon(f, kind, frame) {
  const a = f.act;
  // a cancel: the previous action ends on this frame (D-47 — the 18 f stamina delay starts here unless the new
  // action blocks the regeneration again)
  a.kind = kind;
  a.start = frame;
  a.r = 0;
  a.t = 0;
  a.hit = false;
  a.contactFrame = -1;
  a.hitstopDone = false;
  a.opened = false;
  a.rcOpen = false;
  a.chOpen = false;
  a.rcAt = -1;
  a.chAt = -1;
  a.charging = false;
  a.chargeFrames = 0;
  a.gate = -1;
  a.wall = false;
  a.iframeFrom = 1;
  a.iframeTo = 0;
  a.invulnerable = false;
  a.armorPool = 0;
  a.armorFrom = 0;
  a.armorTo = -1;
  a.stepDist = 0;
  a.stepScale = 1;
  a.stepPrev = 0;
  a.lowExt = false;
  a.multiAt = -1;
  a.chEnd = -1; // (W-34g: the frame a song's channel ended early)
  a.secondDone = false; // (W-34g: the ranger thrust III's second thrust)
  a.target = null;
  a.critPending = false;
  a.prevFrac = 0;
  a.def = null;
  a.reaction = null;
  a.swish = false;
  a.airborne = false;
  a.landed = false;
  a.lowerAt = -1;
  a.raised = false;
  a.sideX = 0;
  a.sideZ = 0;
  a.sidePrev = 0;
  a.broken = false;
  a.caught = false;
  a.ambush = null;
  a.thrown = 0;
  // W-34f (src/combat/focus.js): the empowering state of an art / invocation, the finisher, the shadow step's target
  a.empRow = null;
  a.empChecked = false;
  a.empowered = false;
  a.shadowTarget = null;
  a.fin = null;
  a.stepFrom = null;
  f.move.x = 0;
  f.move.z = 0;
  if (f.body) f.body.rolling = false;
  f.clock.local = 0; // the clock keeps a running freeze (a reaction starts after the hitstop)
  return a;
}

function bufferOf(f) {
  return f.world?.bufferOf(f) || null;
}

/**
 * Starts an attack row. o = { name, cls (frames table), weapon, hand, chainIndex, frame, turnYaw (f0 snap or null),
 * target (lock-on fighter / actor for the magnet and the tracking), map (buffer window map) }.
 * Used by the player controller and by enemy AI (enemy rows: src/combat/schema.js).
 */
export function startAttack(f, row, o) {
  const frame = o.frame;
  const a = beginCommon(f, 'attack', frame);
  a.name = o.name || null;
  a.row = row;
  a.cls = o.cls || null;
  a.weapon = o.weapon || null;
  a.hand = o.hand || 'main';
  a.chainIndex = o.chainIndex || 0;
  a.chainable = !!row.chainable;
  a.S = row.S;
  a.A = row.A;
  a.R = row.R;
  a.activeEnd = row.S + row.A;
  a.endT = row.S + row.A + row.R;
  a.gate = -1; // the heavy's charge gate (the controller sets it from the class's charged row)
  a.chargedRow = null;
  a.stepDist = row.step || 0;
  a.track = row.track ?? (row.heavy ? turning.lockStopBeforeHeavy : turning.lockStopBefore);
  a.target = o.target || null;
  a.lowExt = !!o.lowExt;
  if (row.hits > 1) a.multiAt = Math.ceil(row.A / row.hits);
  if (row.armor) {
    a.armorFrom = row.armor.from;
    a.armorTo = row.armor.to;
    a.armorPool = row.armor.poise;
  }
  // W-17c: an ability row's own i-frames (the dagger's side step f2–10) and its side step (o.sideX / sideZ: the world
  // direction; stepAttack moves it over f0 … side.to, ease-out)
  if (row.iframes) {
    a.iframeFrom = row.iframes[0];
    a.iframeTo = row.iframes[1];
  }
  if (row.side) {
    a.sideX = o.sideX ?? 0;
    a.sideZ = o.sideZ ?? 0;
  }
  // W-34d (PJ-15): the free blow after a perfect parry — hyper armour over the whole action (`o.armorAdd` poise)
  if (o.armorAdd > 0) {
    a.armorFrom = 0;
    a.armorTo = a.endT;
    a.armorPool += o.armorAdd;
  }
  if (typeof o.turnYaw === 'number') f.actor.yaw = o.turnYaw;
  if (f.stamina) {
    // (W-34d: `o.stamAdd` — the talents' cost change: PE-03 the chain, PJ-08 the bash; never below 0)
    if (!o.noCost) f.stamina.spend(Math.max(0, (row.stam || 0) + (o.stamAdd || 0)), a.name, frame);
    f.stamina.block();
  }
  const buf = bufferOf(f);
  if (buf) buf.beginAction(o.map || null);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * W-17d (TERV 5.6, K-29): a spell (src/data/spells.js row). o = { frame, catalyst (the staff), hand ('off' | 'main'),
 * turnYaw (f0 snap or null), target (lock-on, tracked until S − track), map (buffer windows), noCost (cast out of the
 * cold grasp: paid by the caller), t0 (start the timeline at this animation frame — the recovery after that call) }. The stamina is paid now and does not regenerate until the end (D-47); the song's
 * hyper armour (`armor`) as an attack row's. The release's effect: src/combat/spells.js (the hit step).
 */
export function startCast(f, row, o) {
  const frame = o.frame;
  const a = beginCommon(f, 'cast', frame);
  a.name = row.id;
  a.row = row;
  a.cls = null;
  a.weapon = o.catalyst || null;
  a.hand = o.hand || 'off';
  a.S = row.S;
  a.A = row.A;
  a.R = row.R;
  a.activeEnd = row.S + row.A;
  a.endT = row.S + row.A + row.R;
  a.track = row.track ?? turning.lockStopBefore;
  a.target = o.target || null;
  if (row.armor) {
    a.armorFrom = row.armor.from;
    a.armorTo = row.armor.to;
    a.armorPool = row.armor.poise;
  }
  if (typeof o.turnYaw === 'number') f.actor.yaw = o.turnYaw;
  if (f.stamina) {
    if (!o.noCost) f.stamina.spend(row.stam || 0, a.name, frame);
    f.stamina.block();
  }
  // (the recovery after a call out of the cold grasp: the clip and the timeline from t0 — the release is behind it)
  if (o.t0 > 0) {
    a.t = o.t0;
    a.start = frame - o.t0;
    a.opened = o.t0 >= a.activeEnd;
  }
  const buf = bufferOf(f);
  if (buf) buf.beginAction(o.map || MAP_PLAIN);
  if (buf && a.opened) buf.open();
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** Roll (or backstep / stumble) in world direction (dx, dz); `kind` 'roll' | 'backstep'. */
export function startRoll(f, kind, dx, dz, frame) {
  const a = beginCommon(f, kind, frame);
  const def = kind === 'backstep' ? defense.backstep : defense.roll[f.loadClass?.roll || 'medium'];
  a.name = kind === 'backstep' ? 'backstep' : `roll_${f.loadClass?.roll || 'medium'}`;
  a.def = def;
  a.endT = def.total;
  a.S = 0;
  a.A = 0;
  a.R = def.total;
  a.activeEnd = 0;
  if (def.iframes) {
    a.iframeFrom = def.iframes[0];
    a.iframeTo = def.iframes[1];
  }
  const l = Math.hypot(dx, dz) || 1;
  a.dirX = dx / l;
  a.dirZ = dz / l;
  a.dist = def.dist * (f.def.rollDistScale ?? 1) * (f.rollMul ?? 1); // W-25: × 0.8 in the Rider's dread (fear.js)
  a.doneAt = kind === 'backstep' ? 22 : defense.rollDoneAt;
  // face the roll direction (a backstep keeps the facing)
  if (kind === 'roll') f.actor.yaw = yawOf(a.dirX, a.dirZ);
  // W-34d: the roll talents — KO-03 / PJ-11 the cost, KO-10 the distance and the cheaper 2nd roll within 30 f of
  // the previous roll's end [értelmezés: a roll chained out of a roll counts], KO-11 the i-frames (a roll only; the
  // backstep keeps its numbers)
  let stam = def.stam;
  const Mo = f.mods;
  if (Mo && kind === 'roll') {
    stam = Math.max(0, stam + Mo.rollStam);
    if (Mo.rollChain && frame <= (f.lastRollEnd ?? -1e9) + Mo.rollChain) stam *= 0.7;
    a.dist += Mo.rollDist * (f.rollMul ?? 1);
    if (def.iframes && Mo.iframes) a.iframeTo += Mo.iframes;
    f.lastRollEnd = frame + def.total;
  }
  if (f.stamina) {
    f.stamina.spend(stam, kind, frame);
    f.stamina.block();
  }
  if (f.body) f.body.rolling = kind === 'roll';
  const buf = bufferOf(f);
  if (buf) buf.beginAction(f.off?.class === 'torch' ? MAP_ROLL_TORCH : MAP_ROLL);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** Item use (flask / athelas). */
export function startItem(f, item, frame) {
  const a = beginCommon(f, 'item', frame);
  const def = item === 'flask' && f.mods ? flaskDefOf(f.mods, ITEMS[item]) : ITEMS[item]; // (W-34d GY-05: 42 → 38 f)
  a.name = item;
  a.def = def;
  a.endT = def.total;
  a.R = def.total;
  if (f.stamina) f.stamina.release();
  const buf = bufferOf(f);
  if (buf) buf.beginAction(null);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** Jump (TERV 4.3): startup 4 f, then airborne; light / heavy in the air → jump attacks. */
export function startJump(f, frame, carryX, carryZ) {
  const a = beginCommon(f, 'jump', frame);
  const def = defense.jump;
  a.name = 'jump';
  a.def = def;
  a.S = def.S;
  a.endT = def.S + def.air;
  a.carryX = carryX;
  a.carryZ = carryZ;
  if (f.stamina) {
    f.stamina.spend(def.stam, 'jump', frame);
    f.stamina.block();
  }
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_JUMP);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** The player's damage reaction (poise broke): short / medium / long / knockdown / launch. */
export function startStagger(f, reaction, frame, immediateRoll = false) {
  const a = beginCommon(f, 'stagger', frame);
  const def = REACT[reaction];
  a.name = reaction;
  a.reaction = reaction;
  a.def = def;
  a.endT = def.total;
  a.R = def.total;
  a.invulnerable = !!def.invulnerable;
  if (f.stamina) f.stamina.release();
  const buf = bufferOf(f);
  if (buf) {
    buf.beginAction(MAP_REACT);
    buf.open();
  }
  a.rcAt = immediateRoll ? 0 : def.rollFrom ?? def.total;
  emit(f, 'start', reaction);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * An enemy reaction: 'flinch' (16 f) or 'broken' (stance break 150 / 180 f) or 'parried' (open, riposte-able: a parry
 * 90 f, an enemy's broken shield guard 60 f — W-13a passes `frames` and the name 'guardBreak') or 'critted' (held by a
 * crit).
 */
export function startEnemyReaction(f, kind, frame, frames = 0, name = null) {
  const a = beginCommon(f, kind, frame);
  a.name = name || kind;
  a.endT = frames > 0 ? frames : kind === 'flinch' ? enemyReactions.flinch : kind === 'broken' ? (f.boss ? enemyReactions.stanceBreakBoss : enemyReactions.stanceBreak) : kind === 'parried' ? enemyReactions.parried : kind === 'knockdown' ? enemyReactions.knockdown : 1e9;
  a.R = a.endT;
  emit(f, 'start', kind);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** A critical (riposte / backstab / stomp) on `target` (the target is held for the whole animation). */
export function startCrit(f, row, name, target, weapon, frame) {
  const a = beginCommon(f, 'crit', frame);
  a.name = name;
  a.ambush = row.ambush || null; // W-34a: the ambush variant ('rise' | 'hedge'; the name stays 'backstab' for the victims)
  a.row = row;
  a.weapon = weapon;
  a.S = row.S;
  a.A = row.A;
  a.R = row.R;
  a.activeEnd = row.S + row.A;
  a.endT = row.S + row.A + row.R;
  a.invulnerable = true;
  a.target = target;
  const dx = target.actor.x - f.actor.x;
  const dz = target.actor.z - f.actor.z;
  if (dx * dx + dz * dz > 1e-8) f.actor.yaw = yawOf(dx, dz);
  if (f.stamina) {
    f.stamina.spend(row.stam || 0, name, frame);
    f.stamina.block();
  }
  startEnemyReaction(target, 'critted', frame);
  target.act.target = f;
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_PLAIN);
  emit(f, 'start', name);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * W-17b: the block (LB held with a shield or a two-handed weapon). `raised`: already up (back from the block stagger,
 * no 3 f raise). No stamina is spent and the regeneration goes on (× 0.35, controller.js); every command may start
 * from it at once (controller.js treats it as free).
 */
export function startBlock(f, frame, raised = false) {
  const prevKind = f.act.kind;
  const a = beginCommon(f, 'block', frame);
  a.name = 'block';
  a.def = f.blockGuard;
  a.raised = !!raised;
  a.endT = 1e9;
  if (f.stamina && prevKind !== 'idle' && prevKind !== 'blockstun') f.stamina.release();
  const buf = bufferOf(f);
  if (buf) buf.endAction();
  emit(f, 'start', raised ? 'raised' : null);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** W-17b: the guard goes down (4 f, TERV 4.3), then free. */
export function lowerBlock(f) {
  const a = f.act;
  if (a.kind === 'block' && a.lowerAt < 0) {
    a.lowerAt = a.t;
    emit(f, 'lower');
    if (f.onAction) f.onAction(f, a);
  }
}

/**
 * W-17b: the block stagger after a blocked blow: `frames` long (TERV 4.4: small / medium shield × light / heavy / boss),
 * sliding back `push` m over SH.pushFrames away from (fromX, fromZ); still guarding. The buffer stores presses for its
 * end (the guard counter, f.gcUntil). At the end the block comes back raised while LB is held.
 */
export function startBlockstun(f, frame, frames, push, fromX, fromZ) {
  const a = beginCommon(f, 'blockstun', frame);
  a.name = 'blockstun';
  a.def = f.blockGuard;
  a.endT = frames;
  a.R = frames;
  if (f.stamina) f.stamina.release();
  let dx = f.actor.x - fromX;
  let dz = f.actor.z - fromZ;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) {
    dx = -Math.sin(f.actor.yaw);
    dz = -Math.cos(f.actor.yaw);
  } else {
    dx /= l;
    dz /= l;
  }
  const k = f.knock;
  k.dx = dx;
  k.dz = dz;
  k.dist = push;
  k.frames = SH.pushFrames;
  k.f = 0;
  const buf = bufferOf(f);
  if (buf) {
    buf.beginAction(MAP_FREE);
    buf.open();
  }
  emit(f, 'start', frames);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** W-17b: the parry (LT with a shield): the row's S / A / R (frames.js shield.small / medium.parry), stamina. */
export function startParry(f, row, frame) {
  const a = beginCommon(f, 'parry', frame);
  a.name = 'parry';
  a.row = row;
  a.S = row.S;
  // W-17c: the story difficulty's wider parry window (D-40; data/player.js parryWindow — the total unchanged)
  const pw = parryWindow(row, f.difficulty);
  a.A = pw.A;
  a.R = pw.R;
  // W-34d (PJ-04 +4 f, PE-11 −4 f): the active window, the total unchanged (as the story difficulty's)
  // (W-34h: the parry's level II +2 f — frames.js row `parryAdd`, src/data/skills/focus.js SHIELD_ART_LEVELS)
  const add = (f.mods ? f.mods.parryWindow : 0) + (row.parryAdd || 0);
  if (add) {
    const A = Math.max(2, Math.min(a.A + a.R - 1, a.A + add));
    a.R -= A - a.A;
    a.A = A;
  }
  a.activeEnd = row.S + a.A;
  a.endT = row.S + a.A + a.R;
  if (f.stamina) {
    // (W-34h: the parry's level III — after a successful parry the next one costs no stamina)
    const free = !!f.parryStamFree;
    f.parryStamFree = false;
    f.stamina.spend(free ? 0 : row.stam || 0, 'parry', frame);
    f.stamina.block();
  }
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_FREE);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** W-17b: the two-handed grip change (12 f; the grip switches at GRIP.switchAt). */
export function startGrip(f, frame) {
  const a = beginCommon(f, 'grip', frame);
  a.name = f.gripTwo ? 'gripOne' : 'gripTwo';
  // (W-34d PE-13: the grip change 12 → 8 f — the switch frame stays inside it)
  a.endT = Math.max(GRIP.switchAt + 1, GRIP.total + (f.mods ? f.mods.gripFrames : 0));
  a.R = a.endT;
  if (f.stamina) f.stamina.release();
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_FREE);
  emit(f, 'start', a.name);
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * W-17c (TERV 4.4): the sword's "kósza-állás" (the two-handed grip's LT): `row` = frames.js sword.stance — a parryable
 * blow from the front in t ∈ [from, to] is caught (resolve.js: no damage) and answered with sword.stanceCounter at
 * once; else the stance stands `hold` f and recovers R. The stamina is spent at the start.
 */
export function startStance(f, row, frame) {
  const a = beginCommon(f, 'stance', frame);
  a.name = 'stance';
  a.def = row;
  a.S = row.hold;
  a.R = row.R;
  a.endT = row.hold + row.R;
  if (f.stamina) {
    f.stamina.spend(row.stam || 0, 'stance', frame);
    f.stamina.block();
  }
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_FREE);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * W-17c (TERV 4.4 "Fáklya felemelése"): the torch held up — up in `up` f, held while LB is held (lowerRaise → down in
 * `down` f). No stamina; the regeneration goes on (as behind a block); the controller walks it at 1.8 m/s and every
 * command may start from it.
 */
export function startRaise(f, frame) {
  const prevKind = f.act.kind;
  const a = beginCommon(f, 'raise', frame);
  a.name = 'raise';
  a.def = TORCH_ROWS.raise;
  a.endT = 1e9;
  if (f.stamina && prevKind !== 'idle') f.stamina.release();
  const buf = bufferOf(f);
  if (buf) buf.endAction();
  emit(f, 'start');
  f.world?.emit('combat:torchRaise', { frame, id: f.id, player: f.player, up: true });
  if (f.onAction) f.onAction(f, a);
  return a;
}

/** W-17c: the raised torch goes down (`down` f), then free. */
export function lowerRaise(f) {
  const a = f.act;
  if (a.kind === 'raise' && a.lowerAt < 0) {
    a.lowerAt = a.t;
    emit(f, 'lower');
    f.world?.emit('combat:torchRaise', { frame: f.world.frame, id: f.id, player: f.player, up: false });
    if (f.onAction) f.onAction(f, a);
  }
}

/**
 * W-17c (TERV 4.4 "Újragyújtás tűzszerszámmal"): 60 f, no roll out (every press waits for the end); on `effect` one
 * tinderbox charge lights a new flame: the full fuel, the snuff lifted.
 */
export function startRelight(f, frame) {
  const a = beginCommon(f, 'relight', frame);
  a.name = 'relight';
  a.def = TORCH_ROWS.relight;
  a.endT = a.def.total;
  a.R = a.def.total;
  if (f.stamina) f.stamina.release();
  const buf = bufferOf(f);
  if (buf) buf.beginAction(MAP_FREE);
  emit(f, 'start');
  if (f.onAction) f.onAction(f, a);
  return a;
}

/**
 * W-17c (TERV 5.1): the main weapon broke (the brittle sword's last blow) — the hand is empty, a two-handed grip ends
 * (the stowed left weapon comes back). Returns the broken weapon. (src/progression removes it from the save.)
 */
export function breakMainWeapon(f) {
  const w = f.main;
  f.main = null;
  f.gripTwo = false;
  applyGrip(f);
  return w;
}

/** Death. */
export function startDeath(f, frame) {
  const a = beginCommon(f, 'dead', frame);
  a.name = 'dead';
  a.endT = 1e9;
  f.alive = false;
  if (f.stamina) f.stamina.release();
  if (f.body) f.body.rolling = false;
  emit(f, 'death');
  if (f.onAction) f.onAction(f, a);
}

/** Starts the knockback of a victim: `cls` light / heavy / charged / thrust, away from (fromX, fromZ). */
export function startKnockback(f, cls, fromX, fromZ, table = KNOCK) {
  const k = table[cls] || KNOCK[cls] || KNOCK.light;
  let dx = f.actor.x - fromX;
  let dz = f.actor.z - fromZ;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) {
    dx = -Math.sin(f.actor.yaw);
    dz = -Math.cos(f.actor.yaw);
  } else {
    dx /= l;
    dz /= l;
  }
  f.knock.dx = dx;
  f.knock.dz = dz;
  f.knock.dist = k.dist;
  f.knock.frames = k.frames;
  f.knock.f = 0;
}

/** The buffer window maps (the controller picks one per action). */
export const MAPS = Object.freeze({ MAP_CHAINABLE, MAP_CHAINABLE_TORCH, MAP_PLAIN, MAP_PLAIN_TORCH, MAP_ROLL, MAP_ROLL_TORCH, MAP_CHARGE, MAP_JUMP, MAP_REACT, MAP_FREE });

// ------------------------------------------------------------------------------------------------- the step

/**
 * Advances a fighter by one step (STEP_ORDER.actions): its clock (hitstop), the current action's timeline (phases,
 * buffer windows, end), the action's own movement (forward step, roll, knockback) into f.move. The player controller
 * (controller.js) runs after this and may cancel / start actions; AI starts enemy actions at STEP_ORDER.ai.
 */
export function stepFighter(f, frame, ctl = null) {
  const a = f.act;
  f.move.x = 0;
  f.move.z = 0;
  const wasFrozen = f.clock.frozen > 0;
  f.dt = f.clock.tick();
  if (wasFrozen && f.clock.frozen === 0) emit(f, 'hitstopEnd');
  a.r = frame - a.start;
  // the start frame is f0 of the animation too (an action started before this step — e.g. by a test or an earlier
  // system in the frame — must not skip its frame 0)
  if (f.dt && a.r > 0 && !a.charging) a.t++;
  // knockback runs in animation time (after the hitstop)
  if (f.knock.f < f.knock.frames && f.dt) {
    const k = f.knock;
    const s0 = easeOut(k.f / k.frames);
    k.f++;
    const s1 = easeOut(k.f / k.frames);
    f.move.x += k.dx * k.dist * (s1 - s0);
    f.move.z += k.dz * k.dist * (s1 - s0);
  }
  switch (a.kind) {
    case 'attack':
      stepAttack(f, a, frame, ctl);
      break;
    case 'cast':
      stepCast(f, a, frame, ctl);
      break;
    case 'roll':
    case 'backstep':
      stepRoll(f, a, frame);
      break;
    case 'item':
      stepItem(f, a, frame);
      break;
    case 'jump':
      stepJump(f, a, frame);
      break;
    case 'stagger':
      stepStagger(f, a, frame);
      break;
    case 'flinch':
    case 'broken':
    case 'parried':
    case 'knockdown':
      if (a.t >= a.endT) endAction(f, frame);
      break;
    case 'crit':
      stepCrit(f, a, frame);
      break;
    case 'block':
      if (a.lowerAt >= 0 && a.t - a.lowerAt >= SH.lower) endAction(f, frame);
      break;
    case 'blockstun':
      // real frames: TERV 4.4 counts the guard counter from the contact (the shield takes no hitstop)
      if (a.r >= a.endT) {
        f.resumeBlock = true;
        endAction(f, frame);
      }
      break;
    case 'parry':
      if (f.dt && a.t === a.activeEnd) bufferOf(f)?.open();
      if (a.t >= a.endT) endAction(f, frame);
      break;
    case 'stance':
      if (f.dt && a.t === a.def.hold) bufferOf(f)?.open();
      if (a.t >= a.endT) endAction(f, frame);
      break;
    case 'raise':
      if (a.lowerAt >= 0 && a.t - a.lowerAt >= a.def.down) endAction(f, frame);
      break;
    case 'relight':
      if (f.dt && a.t === a.def.effect) relightEffect(f, frame);
      if (a.t >= a.endT) endAction(f, frame);
      break;
    case 'grip':
      if (f.dt && a.t === GRIP.switchAt) {
        setTwoHandGrip(f, !f.gripTwo);
        f.world?.emit('combat:grip', { frame, id: f.id, player: f.player, twoHand: f.twoHand, gripTwo: f.gripTwo });
        emit(f, 'grip', f.gripTwo ? 'two' : 'one');
      }
      if (a.t >= a.endT) endAction(f, frame);
      break;
    default:
      break;
  }
}

/** Ends the current action (free phase): idle, buffer free / endAction, the stamina delay starts (D-47). */
export function endAction(f, frame) {
  const a = f.act;
  const buf = bufferOf(f);
  if (buf && f.team === 'player') {
    buf.windowOpen('free');
    buf.endAction();
  }
  // (W-17b: the block, its stagger and the grip change never stopped the regeneration — no new delay at their end;
  // W-17c: nor the torch's raise)
  if (f.stamina && a.kind !== 'block' && a.kind !== 'blockstun' && a.kind !== 'grip' && a.kind !== 'raise') f.stamina.release();
  if (a.kind === 'attack' && a.chainable) f.chain.until = frame + 12; // TERV 4.1/8: the chain stays open free + 12 f
  if (a.kind === 'broken') f.stance = f.stanceMax;
  if (a.kind === 'roll' && f.body) f.body.rolling = false;
  if (a.kind === 'crit' && a.target && a.target.act.kind === 'critted') endAction(a.target, frame);
  emit(f, 'free');
  a.kind = 'idle';
  a.name = null;
  a.row = null;
  a.invulnerable = false;
  a.iframeFrom = 1;
  a.iframeTo = 0;
  a.charging = false;
  if (f.onAction) f.onAction(f, a);
}

function stepAttack(f, a, frame, ctl) {
  const row = a.row;
  // --- the charge (heavy held at the gate; TERV 4.1/4: release any time, or roll out)
  if (a.charging) {
    a.chargeFrames++;
    const held = ctl ? ctl.heavyHeld(f) : false;
    if (!held || a.chargeFrames >= (a.chargedRow.chargeMax ?? 30)) ctl?.releaseCharge(f, frame);
    return;
  }
  if (f.dt) {
    const t = a.t;
    if (t === a.gate && ctl && ctl.heavyHeld(f)) {
      ctl.beginCharge(f, frame);
      return;
    }
    if (t === a.S - 2 && !a.swish) {
      a.swish = true;
      emit(f, 'swish');
    }
    if (t === a.S) emit(f, 'hitOn');
    if (t === a.activeEnd) {
      emit(f, 'hitOff');
      if (!a.opened) {
        a.opened = true;
        bufferOf(f)?.open();
      }
    }
    // W-17c: the side step of an ability (the dagger's): ease-out over f0 … side.to, along (sideX, sideZ)
    if (row.side && t <= row.side.to && (a.sideX || a.sideZ)) {
      const fr = easeOut(t / row.side.to);
      const d = (fr - a.sidePrev) * row.side.dist;
      a.sidePrev = fr;
      f.move.x += a.sideX * d;
      f.move.z += a.sideZ * d;
    }
    // forward step (JK-16): the last 60 % of the startup, ease-out, in the facing direction (× the magnet scale);
    // W-17c: a row may start it later (`stepFrom`: after the side step)
    if (a.stepDist > 0 && t <= a.S) {
      const s0 = a.stepFrom ?? row.stepFrom ?? stepping.startFrac * a.S; // (W-34f: an empowered row continues from its upgrade)
      const x = (t - s0) / (a.S - s0);
      if (x > 0) {
        if (a.stepPrev === 0 && f.world) a.stepScale = f.world.magnetFor(f, a);
        const fr = easeOut(x);
        const d = (fr - a.stepPrev) * a.stepDist * a.stepScale;
        a.stepPrev = fr;
        f.move.x += Math.sin(f.actor.yaw) * d;
        f.move.z += Math.cos(f.actor.yaw) * d;
      }
    }
    // turning during the startup (JK-17): locked → track the target at 240°/s until S − 8 (heavy S − 10); free →
    // f1–f6 720°/s towards the stick. Enemies: track the AI target at their turn rate until S − track.
    if (f.team === 'player') ctl?.turnDuringAttack(f, a);
    else if (a.target && t <= a.S - a.track) {
      const ta = a.target.actor || a.target;
      f.actor.yaw = turnToward(f.actor.yaw, yawOf(ta.x - f.actor.x, ta.z - f.actor.z), f.turnRate);
    }
  }
  // --- real-frame windows (D-46): RC and CH from the press, 4 f earlier on a hit, never inside the active phase
  if (f.team === 'player') {
    const early = a.hit ? ON_HIT_EARLY : 0;
    const buf = bufferOf(f);
    if (a.wall) {
      if (!a.rcOpen && a.r >= a.rcAt) {
        a.rcOpen = true;
        buf?.windowOpen('rc');
        emit(f, 'rc');
      }
    } else {
      if (row.CH != null && !a.chOpen && a.r >= a.activeEnd + row.CH - early && a.t >= a.activeEnd) {
        a.chOpen = true;
        a.chAt = a.r;
        buf?.windowOpen('ch');
        emit(f, 'ch');
      }
      if (row.RC != null && !a.rcOpen && a.r >= a.activeEnd + row.RC - early && a.t >= a.activeEnd) {
        a.rcOpen = true;
        a.rcAt = a.r;
        buf?.windowOpen('rc');
        emit(f, 'rc');
      }
    }
  }
  // a jump attack keeps the take-off momentum until it lands
  if (a.airborne) {
    f.move.x += a.carryX;
    f.move.z += a.carryZ;
    if (f.body ? a.t > 2 && f.body.grounded : a.t >= defense.jump.air - 4) a.airborne = false;
  }
  if (a.t >= a.endT && f.dt) endAction(f, frame);
}

/**
 * W-17d: a spell's timeline — 'release' at S (the clip's effect event; the effect itself: spells.js in the hit step
 * while castLive), 'releaseEnd' at the end of A (the buffer opens), RC in real frames from the press, free at
 * S + A + R. Turning: as an attack's startup (JK-17: the lock-on target tracked until S − track).
 */
function stepCast(f, a, frame, ctl) {
  const row = a.row;
  if (f.dt) {
    const t = a.t;
    if (t === a.S) emit(f, 'release');
    if (t === a.activeEnd) {
      emit(f, 'releaseEnd');
      if (!a.opened) {
        a.opened = true;
        bufferOf(f)?.open();
      }
    }
    if (f.team === 'player' && t < a.S) ctl?.turnDuringAttack(f, a);
  }
  if (row.RC != null && !a.rcOpen && a.r >= a.activeEnd + row.RC && a.t >= a.activeEnd) {
    a.rcOpen = true;
    a.rcAt = a.r;
    bufferOf(f)?.windowOpen('rc');
    emit(f, 'rc');
  }
  if (a.t >= a.endT && f.dt) endAction(f, frame);
}

/** W-17c: the relight's effect frame — a tinderbox charge, a new flame (the full fuel), the snuff lifted. */
function relightEffect(f, frame) {
  if (f.tinder != null) f.tinder = Math.max(0, f.tinder - 1);
  if (f.torchFuel != null) f.torchFuel = f.torchFuelMax ?? (f.off?.burnSeconds || 300);
  f.torchOutUntil = -1;
  bufferOf(f)?.open();
  emit(f, 'effect');
  f.world?.emit('combat:relight', { frame, id: f.id, player: f.player, tinder: f.tinder, fuel: f.torchFuel });
}

function stepRoll(f, a, frame) {
  const def = a.def;
  if (f.dt) {
    const fr = easeOut(a.t / a.doneAt);
    const d = (fr - a.prevFrac) * a.dist;
    a.prevFrac = fr;
    const sx = a.kind === 'backstep' ? -Math.sin(f.actor.yaw) : a.dirX;
    const sz = a.kind === 'backstep' ? -Math.cos(f.actor.yaw) : a.dirZ;
    f.move.x += sx * d;
    f.move.z += sz * d;
    if (a.t === def.iframes?.[1] + 1) emit(f, 'iframeOff');
    if (a.t === def.iframes?.[0]) emit(f, 'iframeOn');
  }
  // the transition frames are counted from the press (4.1 table), in real frames
  const buf = bufferOf(f);
  if (buf) {
    if (a.r === def.open) {
      buf.open();
      emit(f, 'open');
    }
    if (a.r === def.toAttack) buf.windowOpen('atk');
    if (a.r === def.toBlock) buf.windowOpen('block');
    if (a.r === def.toRoll) buf.windowOpen('roll');
    if (a.r === def.toItem) buf.windowOpen('free');
  }
  if (a.t >= a.endT) endAction(f, frame);
}

function stepItem(f, a, frame) {
  const def = a.def;
  const buf = bufferOf(f);
  if (f.dt && a.t === def.effect) {
    buf?.open();
    f.world?.itemEffect(f, a.name, frame);
    emit(f, 'effect');
  }
  if (a.r === def.toRoll) buf?.windowOpen('rc');
  if (a.t >= a.endT) endAction(f, frame);
}

function stepJump(f, a, frame) {
  const def = a.def;
  if (f.dt && a.t === def.S) {
    a.airborne = true;
    f.world?.launch(f);
    bufferOf(f)?.windowOpen('air');
    emit(f, 'takeoff');
  }
  if (a.airborne) {
    f.move.x += a.carryX;
    f.move.z += a.carryZ;
    const landed = f.body ? a.t > def.S + 2 && f.body.grounded : a.t >= a.endT;
    if (landed) {
      a.landed = true;
      emit(f, 'land');
      endAction(f, frame);
    }
  }
}

function stepStagger(f, a, frame) {
  const buf = bufferOf(f);
  if (!a.rcOpen && a.r >= a.rcAt) {
    a.rcOpen = true;
    buf?.windowOpen('rc');
    emit(f, 'rc');
  }
  if (a.t >= a.endT) endAction(f, frame);
}

function stepCrit(f, a, frame) {
  // W-34a: the ambush's lunge (frames.js `lunge`: the rise out of the grass / the burst through the hedge gap) — the
  // capsule closes on the target over the animation frames from…to (ease-out), stopping `standoff` m from its centre
  const lg = a.row && a.row.lunge;
  if (lg && f.dt && a.t > lg.from && a.t <= lg.to && a.target) {
    const ta = a.target.actor;
    const dx = ta.x - f.actor.x;
    const dz = ta.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    const left = d - lg.standoff;
    if (left > 1e-3 && d > 1e-6) {
      const u0 = easeOut((a.t - 1 - lg.from) / (lg.to - lg.from));
      const u1 = easeOut((a.t - lg.from) / (lg.to - lg.from));
      const step = (left * (u1 - u0)) / Math.max(1e-3, 1 - u0);
      f.move.x += (dx / d) * step;
      f.move.z += (dz / d) * step;
      f.actor.yaw = yawOf(dx, dz);
    }
  }
  if (f.dt && a.t === a.S) a.critPending = true; // resolve.js applies the damage at STEP_ORDER.hit
  if (f.dt && a.t === a.activeEnd) bufferOf(f)?.open();
  if (a.t >= a.endT) endAction(f, frame);
}

/** The hitstop of a hit (TERV 4.9 formula unless the row carries its own HS). */
export function hitstopOfRow(row) {
  if (typeof row.HS === 'number') return row.HS;
  return hitstopOf(row.stance ?? (row.poise ?? 0) / 4);
}

/** The frames tables of a weapon class (frames.js). */
export const classTable = (cls) => CLASSES[cls] || null;
