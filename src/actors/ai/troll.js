// Ú-4 / Ú-4b, the stone-troll's AI (W-51a; TERV-2 11.1, 7.7 VE-13 / VE-14). Data: src/data/enemies/troll.js and
// troll-tower.js. It IS the brigand family's AI (src/actors/ai/brigand.js createAI with this FAMILY: the tokens, the
// approach, the `next` chains, the combos, the hyper armour, the light cue of the unparryable rows, the reactions) on
// rows WITHOUT A BLADE: the family's `row` hook starts every row as a no-blade copy, and this module strikes the row's
// AREA (`shape`: a cone round the troll, a disc ahead, the thrown stone) on its active frames through the combat's
// projectileHit — the hero's roll i-frames, block and parry work as against a blade (a 4 m giant's reach is wider
// than any procedural sweep). What the troll adds:
//   moves      the weighted pick: #4 the trunk only with a tree / pillar within reach (or a trunk in the fist, 3 uses),
//              #5 only by a lit camp fire, #7 the stone at 8–25 m (seen), #3 the grab at most `grabShare` of the picks,
//              #8 the stomp for a hero under it (the family's `close`); a lit torch within 4 m: it hesitates
//              (`torch.approachMul`); the combos 2 → 1 (data) and 7 → the charge → 3 (`rush`)
//   the sack   #3's contact: the hero is stuffed in (held, hidden; 20 / s that never kills [értelmezés]), each button
//              press −8 f, a dagger stab from inside −40 f; then the sack is flung `throw` m (a knockdown)
//   the knee   `fighter.weakSpot` (the resolve.js hook): a knee pit struck from behind × 1.5 damage / stance; a stance
//              break from such a hit is a KNEE BREAK — the 1st buckles a knee (120 f), the 2nd brings it to both knees
//              (240 f, the head within reach: the kneel hurtbox, a riposte); a stance break from the front only staggers
//              it (90 f, no riposte) [értelmezés]
//   the sun    dawn in the open (the area's time of day, the arena's shade) — it runs for a refuge (the arena's
//              `refuges`, ≤ 40 m), or, with none, it panics; `sun.frames` lit frames → STONE: the statue stays (no fall,
//              no despawn), the fighter dies ('combat:phase' death: the kill counts), 'troll:cue' petrified (reward ×)
//   Ú-4b       the rage below 50 % (a roar; the slam → stomp → slam chain); the pillars of its cellar (the arena's
//              `props` of kind 'pillar') — after the 2nd the roof caves in (arena.collapse(): the sun shaft)
// The arena (spawn option `arena`, or ctx.trollArena): { props: [{ x, z, kind: 'tree' | 'pillar', taken }],
// take(prop), refuges: [{ x, z }], shade(x, z) → bool, fire: { x, z } | null, collapse() } — all optional.
// Cues: 'troll:cue' { id, cue, frame, x, y, z, value } (+ the family's 'brigand:cue').
// QA / debug: brain.troll (the state), brain.sunlight(v | null), brain.special(name), brain.force(row), brain.passive.
import { endAction, isFree, startAttack, startDeath, startEnemyReaction, startKnockback, startStagger, yawOf } from '../../combat/actions.js';
import { torchLit, torchPlace } from '../../combat/weapons.js';
import { getLockOn } from '../../camera/lockon.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { getDroverFire } from '../drover/fire.js';
import { createTrollFx } from '../troll/fx.js';
import { createAI as createBandAI, FAMILY as BRIGAND } from './brigand.js';

const D2R = Math.PI / 180;
const COMMON = ['fin-kneel-victim', 'fin-throw-victim'];
export const TROLL_CLIPS = Object.freeze([
  'tr_slam', 'tr_slap', 'tr_grab', 'tr_tree', 'tr_kick', 'tr_leap', 'tr_throw', 'tr_stomp',
  'tr_guard', 'tr_carry', 'tr_roar', 'tr_flinch', 'tr_stagger', 'tr_buckle', 'tr_kneel', 'tr_riposted', 'tr_death',
  'tr_sack_hold', 'tr_sack_throw', 'tr_petrify', 'tr_uproot',
]);
/** The clips a troll loads. */
export function clipsOf() {
  return [...COMMON, ...TROLL_CLIPS];
}
// the voice: W-54 — the troll's roar / death come from the Rivendell bank (src/audio/rivendell.js TROLL_VOICE, on the
// 'brigand:cue'); the brigand brain plays nothing for them any more (the old br_roar / br_death placeholders)
const SOUND = { ...BRIGAND.sound, signal: null, shout: null, death: null };
export const FAMILY = Object.freeze({ clipsOf, sound: SOUND, held: Object.freeze({}), sfx: null, row: null });

/** AI-only numbers (frames at 60 Hz, metres). */
export const TR_AI = Object.freeze({
  holdDist: 1.7, //       the sacked hero is drawn to this far in front (hidden: the camera's point)
  holdPull: 0.12,
  squeezeEvery: 15,
  mashCmds: Object.freeze(['roll', 'light', 'heavy', 'offhand', 'skill', 'jump', 'interact', 'useItem']),
  torchThink: 20, //      a torch hesitation lasts this long
  refugeIn: 1.5, //       within this of a refuge point it has arrived
  hideFight: 6, //        hidden in its refuge by day, it fights a hero within this
  rushFrames: 150,
  maxFlight: 180,
  handY: 3.7, //          the thrown stone's release height
  hitstopMax: 6,
  kneeSlack: 0.2, //      a leg blow met behind the leg within the knee pit's height ± (r + 2 × this) is a knee-pit blow
});
const DAYLIGHT = new Set(['dawn', 'morning', 'noon']);
const NEVER = Object.freeze({ roll: 'never', skill: 'never', offhand: 'never', light: 'never', heavy: 'never', item: 'never' });

/**
 * The weak-spot rule (pure: node QA): the part struck and the attacker's direction → { dmg, stance } or null.
 * fwd = the troll's facing (sin yaw, cos yaw); (dx, dz) = attacker − troll.
 */
export function weakSpotOf(W, part, fx, fz, dx, dz) {
  if (!W || !W.parts.includes(part)) return null;
  const l = Math.hypot(dx, dz) || 1;
  const cosBack = -(dx * fx + dz * fz) / l; // 1: straight behind
  if (cosBack < Math.cos(W.backDeg * D2R)) return null;
  return { dmg: W.dmg, stance: W.stance };
}

/** Is a hero inside a row's area? (shape: cone / disc; the troll's actor and facing) */
export function inShape(shape, t, h) {
  const fx = Math.sin(t.yaw);
  const fz = Math.cos(t.yaw);
  const hr = h.radius ?? 0.35;
  if (shape.kind === 'disc') {
    const cx = t.x + fx * shape.fwd;
    const cz = t.z + fz * shape.fwd;
    return Math.hypot(h.x - cx, h.z - cz) <= shape.r + hr;
  }
  if (shape.kind === 'cone') {
    const dx = h.x - t.x;
    const dz = h.z - t.z;
    const d = Math.hypot(dx, dz);
    if (d > shape.r + hr) return false;
    if (d > 1e-3 && (dx * fx + dz * fz) / d < Math.cos((shape.deg / 2) * D2R) && d > hr + 0.6) return false;
    // the vertical band: the hero's extent must overlap y0 … y1 above the troll's feet (`high`: a crouch ducks it)
    const y0 = t.y + (shape.y0 ?? 0);
    const y1 = t.y + (shape.y1 ?? 99);
    return h.y + (h.height ?? 1.85) >= y0 && h.y <= y1;
  }
  return false;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const lib = anim?.lib || null;
  const rng = () => enemy.rng || env.rng;
  const has = (n) => !!(lib && lib.has && lib.has(n));
  const K = def.scale ?? 1;

  // the rows without a blade (the area is ours): reach 0, the pivot far below the ground, a zero thrust
  const NOBLADE = {};
  for (const [k, r] of Object.entries(atk)) {
    NOBLADE[k] = Object.freeze({ ...r, ring: null, reach: 0, blade: 0, radius: 0, pivotY: -50, arc: Object.freeze({ kind: 'thrust', pitch: 0, len: 0 }), base: r });
  }
  const fam = { ...FAMILY, row: (name, row) => NOBLADE[name] || row };
  const brain = createBandAI(enemy, env, fam);
  f.boss = true; // a 4 m giant: no backstab, no ambush stab, no topple / shove (resolve.js, crit.js, ambush.js)
  if (def.tierLock) enemy.tierLock = true;
  if (enemy.root?.scale && K !== 1) enemy.root.scale.setScalar(K);
  // the shared gaits: their stride grows with the scale — played at speed / sizeK
  if (anim && anim.locomotion && (def.sizeK ?? 1) !== 1) {
    const loco0 = anim.locomotion.bind(anim);
    const sk = def.sizeK;
    anim.locomotion = (s, d, st, yr) => loco0(s / sk, d, st, yr);
  }
  // Ú-4b: the troll's clips under its own row keys (troll-tower.slam → tr_slam): aliases, no files
  if (lib?.load) {
    lib.load(clipsOf()).then(() => {
      if (def.id === 'troll' || !lib.json) return;
      for (const [name, j] of [...lib.json]) {
        if (!j.row || !j.row.startsWith('troll.')) continue;
        const alias = `${name}@${def.id}`;
        if (!lib.has(alias)) lib.add({ ...j, name: alias, row: `${def.id}.${j.row.slice(6)}` });
      }
    }).catch((err) => console.warn('troll: clips not loaded', err));
  }
  const standBox = f.hurtbox;
  const kneelBox = def.kneelHurtbox ? createCustomHurtbox(def.kneelHurtbox) : null;
  const fx = createTrollFx(enemy, K);
  const fire = ctx.bus ? getDroverFire(ctx) : null;
  const arena = () => enemy.opts?.arena || ctx.trollArena || null;
  const S = brain.br;
  const M = {
    // moves
    moveStart: -1, lastT: -1, hit: new Set(), hits: {}, picks: 0, grabs: 0, rush: -1, rushes: 0, ringHits: 0, ducked: 0, rocks: [],
    logUses: 0, uproot: null, uproots: 0, pillars: 0, collapsed: false, kicks: 0, hesitateUntil: -1, torchHesitations: 0,
    // the sack
    hold: null, holds: 0, escapes: 0, flings: 0, lastHold: null,
    // the knee
    kneeHitAt: -1, kneeBreaks: 0, kneeAt: -1, kneels: 0, buckles: 0, staggers: 0, kneeling: false, weakHits: 0,
    // the sun
    sun: null, lit: false, litFrames: 0, dawn: false, refuge: null, hiding: false, panic: false, petrified: false, petrifiedAt: -1,
    // Ú-4b
    rage: false, chain: 0,
  };
  brain.troll = M;
  brain.sunlight = (v) => {
    M.sun = v;
  };
  for (const k of Object.keys(atk)) M.hits[k] = 0;

  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0, x = f.actor.x, z = f.actor.z) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = f.actor.y + 1.5;
    CUE.z = z;
    CUE.value = value;
    bus?.emit('troll:cue', CUE);
  }
  const resolver = () => ctx.combat?.resolver || f.world?.resolver || null;
  const heroes = () => env.heroes();
  const groundAt = (x, z, y0) => {
    const g = ctx.phys?.groundHeight?.(x, y0 + 3, z);
    return Number.isFinite(g) ? g : y0;
  };

  // ------------------------------------------------------------------------------------------- hits through the chain
  const HITROW = {};
  for (const [k, r] of Object.entries(atk)) HITROW[k] = Object.freeze({ ...r, armor: null });
  const RING = atk.slam?.dustRing ? Object.freeze({ ...atk.slam, ...atk.slam.dustRing, dustRing: null, armor: null, react: null }) : null;
  const ROCKRING = atk.throw?.rock ? Object.freeze({ ...atk.throw, dmg: atk.throw.rock.ringDmg, poise: 50, armor: null }) : null;
  const pactOf = (name, row) => ({ kind: 'attack', name, row, weapon: null, hand: 'main', projectile: false, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 });
  /** One blow on a hero (the combat's own chain); returns true when it landed (blocked counts). */
  function strikeHero(h, name, row, x, y, z, frame) {
    const R = resolver();
    if (!R) return false;
    const p = pactOf(name, row);
    const hs = R.projectileHit(f, p, h, x, y, z, frame);
    if (!(hs > 0) && !p.hit) return false;
    if (hs > 0 && f.alive) f.clock?.freeze?.(Math.min(TR_AI.hitstopMax, hs));
    return true;
  }

  // ------------------------------------------------------------------------------------------- the pick
  const pick0 = brain.pickAttack;
  void pick0;
  function torchNear(h) {
    return !!h && torchPlace(h) === 'hand' && torchLit(h) && Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= (def.torch?.within ?? 0);
  }
  function campfireNear(r) {
    const A = arena();
    if (A?.fire && !A.fire.out && Math.hypot(A.fire.x - f.actor.x, A.fire.z - f.actor.z) <= r) return A.fire;
    const list = ctx.atmos?.fires?.fires;
    if (!list) return null;
    for (const fi of list) {
      if (!fi.lit || fi.kind === 'torch') continue;
      if (Math.hypot(fi.x - f.actor.x, fi.z - f.actor.z) <= r) return fi;
    }
    return null;
  }
  function propNear(r) {
    const A = arena();
    let best = null;
    let bd = r;
    for (const p of A?.props || []) {
      if (p.taken) continue;
      const d = Math.hypot(p.x - f.actor.x, p.z - f.actor.z);
      if (d <= bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }
  const treeReady = () => !!atk.tree && (M.logUses > 0 || !!propNear(atk.tree.prop.within));
  brain.pickAttack = (b = brain) => {
    const frame = env.frame ?? 0;
    if (b.passive || M.hold || M.lit || M.petrified || S.stance > 0) return null;
    const h = b.target;
    if (!h) return null;
    if (frame < M.hesitateUntil) return null;
    if (torchNear(h) && rng().next() < 1 - (def.torch?.approachMul ?? 1)) {
      M.hesitateUntil = frame + TR_AI.torchThink;
      M.torchHesitations++;
      return null;
    }
    const r = (h.radius ?? 0.35) + 0.2;
    const st = atk.stomp;
    if (st && st.close && S.close > st.close.frames && b.dist <= st.reach + r) return 'stomp';
    let total = 0;
    const cand = [];
    for (const k of Object.keys(atk)) {
      const row = atk[k];
      let w = row.weight || 0;
      if (!(w > 0)) continue;
      if (b.dist > (row.range ?? row.reach) + r) continue;
      if (row.minRange && b.dist < row.minRange) continue;
      if (k === 'tree' && !treeReady()) continue;
      // (W-51d: a `kick` without `fire` — the hill-troll's stone kick — needs no camp fire)
      if (k === 'kick' && row.fire && !campfireNear(row.fire.within)) continue;
      if (k === 'throw' && !b.seen) continue;
      if (k === 'grab' && M.picks > 2 && M.grabs / M.picks >= (def.grabShare ?? 1)) continue;
      if (b.wideBlocked && b.wideBlocked(NOBLADE[k])) continue;
      if (M.rage && k === 'tree') w *= 2;
      cand.push(k, w);
      total += w;
    }
    if (total <= 0) return null;
    let x = rng().next() * total;
    for (let i = 0; i < cand.length; i += 2) {
      x -= cand[i + 1];
      if (x <= 0) {
        M.picks++;
        if (cand[i] === 'grab') M.grabs++;
        return cand[i];
      }
    }
    return null;
  };

  // ------------------------------------------------------------------------------------------- the knee and reactions
  const WEAK = { dmg: 1, stance: 1 };
  const KNEES = def.weak ? (def.hurtbox || []).filter((c) => def.weak.parts.includes(c.part)) : null;
  f.weakSpot = (attacker, act, row, h, frame) => {
    if (!h || !def.weak || M.petrified) return null;
    // the struck part: a knee pit, or a leg blow whose contact point lies on a knee pit (the leg capsule is wider than
    // the pit, a sideways sweep touches the leg first — the contact point tells where the blade met it)
    let part = h.part;
    if (part === 'legs' && KNEES) {
      const c = Math.cos(f.actor.yaw + Math.PI);
      const sn = Math.sin(f.actor.yaw + Math.PI);
      // the contact point in the hurtbox's root space (+z behind): the knee-pit band behind the leg
      const dx = h.x - f.actor.x;
      const dz = h.z - f.actor.z;
      const lx = dx * c - dz * sn;
      const lz = dx * sn + dz * c;
      const ly = h.y - f.actor.y;
      // (the contact point is the blade's nearest point to the leg's axis — between the legs for a blow from behind —
      // so the knee pit is told by its height: a leg blow from behind at the knees' height is a knee-pit blow)
      void lz;
      for (const k of KNEES) {
        if (Math.abs(ly - k.a[1]) <= k.r + TR_AI.kneeSlack * 2 && (Math.sign(lx || 1) === Math.sign(k.a[0]) || part === 'legs')) part = k.part;
      }
    }
    const w = weakSpotOf(def.weak, part, Math.sin(f.actor.yaw), Math.cos(f.actor.yaw), attacker.actor.x - f.actor.x, attacker.actor.z - f.actor.z);
    if (!w) return null;
    M.kneeHitAt = frame;
    M.weakHits++;
    WEAK.dmg = w.dmg;
    WEAK.stance = w.stance;
    cue('kneeHit', frame, w.stance);
    return WEAK;
  };
  const KN = def.kneel;
  function playBase(clip, blend = 4) {
    if (!anim || !has(clip)) return;
    anim.playUpper(null, { fade: 2 });
    anim.playAdditive?.(null);
    anim.play(clip, { blend });
    enemy.base = clip;
  }
  const onAct1 = f.onAction;
  f.onAction = (fi, act) => {
    const frame = env.frame ?? 0;
    if (act.kind === 'dead' && M.petrified) {
      // the statue: no fall, no death clip, no despawn (enemy.deadAt stays −1); off the lock-on, its token freed
      try {
        getLockOn(ctx).removeTarget(enemy.actor);
      } catch {
        // (no lock-on in a node QA)
      }
      env.tokens?.drop?.(enemy);
      enemy.base = 'dead';
      return;
    }
    if (act.kind === 'broken' && KN && !M.petrified) {
      if (M.hold) release(frame, true);
      const knee = M.kneeHitAt === frame;
      if (knee) M.kneeBreaks++;
      if (knee && M.kneeBreaks >= KN.breaks) {
        // the 2nd knee break: down on both knees, the head within reach (a riposte)
        M.kneeBreaks = 0;
        M.kneels++;
        M.kneeling = true;
        act.endT = KN.fall;
        act.R = KN.fall;
        if (kneelBox) f.hurtbox = kneelBox;
        onAct1(fi, act);
        playBase(def.clips.broken, 3);
        cue('kneel', frame);
        return;
      }
      M.kneeAt = frame;
      if (knee) {
        M.buckles++;
        startEnemyReaction(f, 'flinch', frame, KN.buckle, 'kneeBuckle');
        cue('buckle', frame, M.kneeBreaks);
      } else {
        M.staggers++;
        startEnemyReaction(f, 'flinch', frame, KN.stagger, 'stagger');
        cue('stagger', frame);
      }
      return;
    }
    onAct1(fi, act);
    if (act.kind === 'flinch' && act.name === 'kneeBuckle') playBase(def.clips.buckle, 3);
    else if (act.kind === 'flinch' && act.name === 'stagger') playBase(def.clips.stagger, 3);
    else if (act.kind === 'flinch' && act.name === 'petrify') playBase(def.clips.petrify, 6);
    else if (act.kind === 'attack' && act.name === 'fling') playBase(def.clips.fling, 3);
    if (act.kind === 'dead') {
      if (M.hold) release(frame, true);
      fx.log.detach();
      fx.shadow.hide();
    }
  };

  // ------------------------------------------------------------------------------------------- the sack (#3)
  const HOLD = atk.grab?.hold;
  bus?.on('combat:hit', (e) => {
    if (enemy.removed || e.attacker !== f) return;
    const v = e.victim;
    if (e.rowName !== 'grab' || !v || v.team !== 'player' || !v.alive || M.hold || e.guard) return;
    beginHold(v, e.frame);
  });
  function beginHold(v, frame) {
    M.hold = { victim: v, left: HOLD.frames, presses: 0, stabs: 0, start: frame, squeezed: 0 };
    M.holds++;
    startEnemyReaction(v, 'critted', frame); // held: no action, nothing else lands on it
    v.act.target = f;
    v.speed = 0;
    v.sprintFrames = 0;
    v.knock.f = v.knock.frames;
    f.world?.bufferOf?.(v)?.beginAction(NEVER);
    f.act.endT = 1e9;
    if (v.owner?.root) v.owner.root.visible = false;
    fx.sack.attach();
    playBase(def.clips.hold, 4);
    bus?.emit('rumble', { player: v.player, kind: 'wightGrab' });
    cue('sack', frame);
  }
  function stepHold(frame) {
    const H = M.hold;
    const v = H.victim;
    if (!f.alive || f.act.kind !== 'attack' || f.act.name !== 'grab' || !v.alive || v.act.kind !== 'critted') {
      release(frame, true);
      return;
    }
    const it = f.world?.getIntent ? f.world.getIntent(v.player) : null;
    if (it && it.cmd) {
      const c = it.cmd;
      let n = 0;
      for (const k of TR_AI.mashCmds) if (c[k]) n++;
      if (n) {
        H.presses += n;
        H.left -= HOLD.perPress * n;
        if (c.light && v.main && v.main.class === 'dagger') {
          H.stabs++;
          H.left -= HOLD.dagger - HOLD.perPress;
          cue('stab', frame);
        }
      }
    }
    H.left--;
    // the squeeze: 20 / s, never below 1 HP [értelmezés: the sack does not kill; the fling may]
    if ((frame - H.start) % TR_AI.squeezeEvery === 0) {
      const d = (HOLD.perSec * TR_AI.squeezeEvery) / 60;
      const before = v.hp;
      v.hp = Math.max(1, v.hp - d);
      H.squeezed += before - v.hp;
    }
    // the hero's point in front of its chest (hidden: the camera's subject)
    const a = f.actor;
    const tx = a.x + Math.sin(a.yaw) * TR_AI.holdDist;
    const tz = a.z + Math.cos(a.yaw) * TR_AI.holdDist;
    let dx = tx - v.actor.x;
    let dz = tz - v.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > TR_AI.holdPull) {
      dx *= TR_AI.holdPull / d;
      dz *= TR_AI.holdPull / d;
    }
    v.move.x = dx;
    v.move.z = dz;
    if (v.body) v.body.setMove(dx, dz);
    if (H.left <= 0) release(frame, false);
  }
  function release(frame, aborted) {
    const H = M.hold;
    if (!H) return;
    M.hold = null;
    const v = H.victim;
    fx.sack.detach();
    if (v.owner?.root) v.owner.root.visible = true;
    if (v.alive && v.act.kind === 'critted') {
      endAction(v, frame);
      // flung aside (the sack torn open) — the knockdown
      const a = f.actor;
      const side = rng().next() < 0.5 ? 1 : -1;
      const yaw = a.yaw + side * 0.9;
      const x = a.x + Math.sin(yaw) * HOLD.throw;
      const z = a.z + Math.cos(yaw) * HOLD.throw;
      if (!aborted && v.owner?.teleport) v.owner.teleport(x, z, yawOf(a.x - x, a.z - z));
      startStagger(v, aborted ? 'short' : 'knockdown', frame);
      startKnockback(v, aborted ? 'light' : 'heavy', a.x, a.z);
    }
    if (aborted) M.escapes++;
    else M.flings++;
    H.result = aborted ? 'dropped' : 'flung';
    M.lastHold = H;
    if (f.alive && f.act.kind === 'attack' && f.act.name === 'grab') {
      f.act.endT = f.act.t + HOLD.recover;
      playBase(def.clips.fling, 3);
    }
    cue(aborted ? 'sackDropped' : 'fling', frame, H.presses);
  }

  // ------------------------------------------------------------------------------------------- the moves' areas
  function onMoveStart(name, frame) {
    M.hit.clear();
    if (name === 'tree' && M.logUses <= 0) {
      const p = propNear(atk.tree.prop.within);
      M.uproot = p;
      if (p) {
        f.actor.yaw = yawOf(p.x - f.actor.x, p.z - f.actor.z);
        cue('uproot', frame, p.kind === 'pillar' ? 1 : 0, p.x, p.z);
      }
    }
    if (name === 'throw') cue('lift', frame);
  }
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !atk[a.name]) {
      fx.shadow.hide();
      return;
    }
    const name = a.name;
    const row = atk[name];
    if (a.start !== M.moveStart) {
      M.moveStart = a.start;
      M.lastT = -1;
      onMoveStart(name, frame);
    }
    const t = a.t;
    if (t === M.lastT) return;
    M.lastT = t;
    // #4: the uproot inside the startup (the tree shaken for `shake` f, then torn out)
    if (name === 'tree' && M.uproot && t === row.prop.shake) {
      const A = arena();
      M.uproot.taken = true;
      A?.take?.(M.uproot);
      M.uproots++;
      if (M.uproot.kind === 'pillar') {
        M.pillars++;
        if (M.pillars >= 2 && !M.collapsed) {
          M.collapsed = true;
          A?.collapse?.(frame);
          cue('collapse', frame);
        }
      }
      M.logUses = row.prop.uses;
      fx.log.attach();
      M.uproot = null;
    }
    // #6: the shadow grows on the landing point
    if (name === 'leap' && row.shadow) {
      const t0 = row.S - row.shadow.frames;
      if (t >= t0 && t < row.S + row.A) {
        const left = Math.max(0, 1 - (a.stepPrev || 0)) * (a.stepDist || 0) * (a.stepScale || 1);
        const fwd = left + row.shape.fwd;
        const x = f.actor.x + Math.sin(f.actor.yaw) * fwd;
        const z = f.actor.z + Math.cos(f.actor.yaw) * fwd;
        fx.shadow.show(x, groundAt(x, z, f.actor.y), z, row.shadow.r, Math.min(1, (t - t0) / row.shadow.frames));
      } else fx.shadow.hide();
    }
    // #7: the stone leaves the hand at S
    if (name === 'throw' && t === row.S) launchRock(row, frame);
    // the active frames: the area
    if (t >= row.S && t < row.S + row.A && row.shape && row.shape.kind !== 'rock') {
      const T = { x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw };
      for (const h of heroes()) {
        if (!h.alive || M.hit.has(h)) continue;
        // (the actor's height follows the crouch — the fighter's stays the standing one)
        const P = { x: h.actor.x, y: h.actor.y, z: h.actor.z, radius: h.radius ?? 0.35, height: h.actor.height ?? h.height ?? 1.85 };
        if (!inShape(row.shape, T, P)) {
          if (row.high && row.shape.kind === 'cone' && inShape({ ...row.shape, y0: 0 }, T, P) && !M.hit.has(h)) {
            if (!M.ducked || M.duckedAt !== a.start) {
              M.ducked++;
              M.duckedAt = a.start;
              cue('ducked', frame);
            }
          }
          continue;
        }
        if (strikeHero(h, name, HITROW[name], h.actor.x, h.actor.y + Math.min(1.2, P.height * 0.6), h.actor.z, frame)) {
          M.hit.add(h);
          M.hits[name]++;
          if (name === 'kick' && fire && h.alive && row.burn) fire.burn(h, row, f, frame);
        }
      }
    }
    // the end of the active window
    if (t === row.S + row.A - 1) {
      if (name === 'slam' && RING) {
        const R = atk.slam.dustRing;
        const x = f.actor.x + Math.sin(f.actor.yaw) * R.fwd;
        const z = f.actor.z + Math.cos(f.actor.yaw) * R.fwd;
        fx.dust(x, f.actor.y, z, 3);
        cue('ring', frame, 0, x, z);
        for (const h of heroes()) {
          if (!h.alive || M.hit.has(h)) continue;
          if (Math.hypot(h.actor.x - x, h.actor.z - z) > R.r + (h.radius ?? 0.35)) continue;
          if (strikeHero(h, 'slamRing', RING, h.actor.x, h.actor.y + 0.5, h.actor.z, frame)) M.ringHits++;
        }
      }
      if (name === 'stomp' || name === 'leap') fx.dust(f.actor.x + Math.sin(f.actor.yaw), f.actor.y, f.actor.z + Math.cos(f.actor.yaw), 3);
      if (name === 'kick') M.kicks++;
      if (name === 'tree' && M.logUses > 0) {
        M.logUses--;
        if (M.logUses <= 0) {
          fx.log.detach();
          cue('trunkBroken', frame);
        }
      }
    }
  }

  // ------------------------------------------------------------------------------------------- #7 the stone
  function launchRock(row, frame) {
    const h = brain.target || heroes()[0];
    if (!h) return;
    const RK = row.rock;
    const yaw = f.actor.yaw;
    const x0 = f.actor.x + Math.sin(yaw) * 0.9;
    const z0 = f.actor.z + Math.cos(yaw) * 0.9;
    const y0 = f.actor.y + TR_AI.handY;
    let tx = h.actor.x;
    let tz = h.actor.z;
    const ty = h.actor.y + 0.9;
    const dist0 = Math.hypot(tx - x0, tz - z0);
    const T0 = Math.max(0.2, dist0 / RK.speed);
    tx += (h.move?.x || 0) * 60 * T0 * RK.lead;
    tz += (h.move?.z || 0) * 60 * T0 * RK.lead;
    const dx = tx - x0;
    const dz = tz - z0;
    const dh = Math.hypot(dx, dz) || 1;
    const T = Math.max(0.2, dh / RK.speed);
    const vy = (ty - y0) / T + 0.5 * RK.gravity * T;
    const p = fx.rocks.fire({ x: x0, y: y0, z: z0, vx: dx / T, vy, vz: dz / T, t: 0, row, hit: false, from: frame });
    M.rocks.push(p);
    cue('throw', frame, +dh.toFixed(1));
  }
  function stepRocks(frame) {
    for (let i = M.rocks.length - 1; i >= 0; i--) {
      const p = M.rocks[i];
      const RK = p.row.rock;
      const dt = 1 / 60;
      p.vy -= RK.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.t++;
      for (const h of heroes()) {
        if (p.hit || !h.alive) continue;
        const hh = h.actor.height ?? h.height ?? 1.85;
        const cy = h.actor.y + hh * 0.5;
        if (Math.hypot(h.actor.x - p.x, h.actor.z - p.z) <= RK.radius + (h.radius ?? 0.35) && p.y >= h.actor.y - RK.radius && p.y <= h.actor.y + hh + RK.radius) {
          if (strikeHero(h, 'throw', HITROW.throw, p.x, Math.min(p.y, cy), p.z, frame)) {
            p.hit = true;
            M.hits.throw++;
          }
        }
      }
      const g = groundAt(p.x, p.z, f.actor.y);
      if (p.y <= g + RK.radius * 0.5 || p.t > TR_AI.maxFlight || p.hit) {
        if (!p.hit && ROCKRING) {
          for (const h of heroes()) {
            if (!h.alive || Math.hypot(h.actor.x - p.x, h.actor.z - p.z) > RK.ring + (h.radius ?? 0.35)) continue;
            if (strikeHero(h, 'rockRing', ROCKRING, h.actor.x, h.actor.y + 0.4, h.actor.z, frame)) M.ringHits++;
          }
        }
        fx.dust(p.x, g, p.z, 3);
        cue('rockLand', frame, p.hit ? 1 : 0, p.x, p.z);
        fx.rocks.done(p);
        M.rocks.splice(i, 1);
      }
    }
    fx.rocks.step();
  }

  // ------------------------------------------------------------------------------------------- the sun
  function litNow() {
    if (M.sun !== null) return M.sun > 0.5;
    const st = ctx.atmos?.time?.state;
    if (!st || !DAYLIGHT.has(st)) return false;
    const A = arena();
    return !(A?.shade && A.shade(f.actor.x, f.actor.z));
  }
  const isDay = () => (M.sun !== null ? M.sun > 0.5 : DAYLIGHT.has(ctx.atmos?.time?.state));
  function nearestRefuge() {
    const A = arena();
    let best = null;
    let bd = def.sun?.refugeWithin ?? 0;
    for (const r of A?.refuges || []) {
      const d = Math.hypot(r.x - f.actor.x, r.z - f.actor.z);
      if (d <= bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }
  function petrify(frame) {
    if (M.petrified) return;
    if (M.hold) release(frame, true);
    M.petrified = true;
    M.petrifiedAt = frame;
    enemy.petrified = true;
    f.petrified = true;
    f.xpMul = def.sun?.reward ?? 1; // (the kill handler may read it: TERV "a jutalom ×1,5" — the campaign's hand-off)
    fx.petrify();
    anim?.holdPose?.(2);
    f.hurtbox = standBox;
    cue('petrified', frame, def.sun?.reward ?? 1);
    startDeath(f, frame);
  }
  function stepSun(frame) {
    const SU = def.sun;
    if (!SU || M.petrified || !f.alive) return;
    M.lit = litNow();
    if (M.lit) {
      M.litFrames++;
      if (!M.dawn) {
        M.dawn = true;
        M.refuge = nearestRefuge();
        if (M.hold) release(frame, true);
        env.tokens?.drop?.(enemy);
        brain.token = false;
        S.next = null;
        S.forced = null;
        cue('dawn', frame, M.refuge ? 1 : 0);
      }
      if (M.litFrames >= SU.frames) {
        petrify(frame);
        return;
      }
      if (M.refuge) {
        // run for the refuge (the cave, the cellar)
        if (isFree(f)) {
          const dx = M.refuge.x - f.actor.x;
          const dz = M.refuge.z - f.actor.z;
          const d = Math.hypot(dx, dz);
          brain.state = 'return';
          if (d > TR_AI.refugeIn) {
            enemy.want.vx = (dx / d) * def.move.charge;
            enemy.want.vz = (dz / d) * def.move.charge;
            enemy.want.yaw = Math.atan2(dx, dz);
            enemy.want.turn = true;
          } else {
            enemy.want.vx = 0;
            enemy.want.vz = 0;
          }
        }
      } else if (!M.panic && isFree(f)) {
        // nowhere to hide: it throws an arm up against the light and stiffens
        M.panic = true;
        startEnemyReaction(f, 'flinch', frame, SU.frames - M.litFrames + 2, 'petrify');
        cue('panic', frame);
      }
      return;
    }
    M.litFrames = Math.max(0, M.litFrames - (SU.decay ?? 1));
    // out of the light but not yet in its refuge (the shade's edge): on into it
    if (M.dawn && M.refuge && isDay() && isFree(f)) {
      const dx = M.refuge.x - f.actor.x;
      const dz = M.refuge.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > TR_AI.refugeIn) {
        enemy.want.vx = (dx / d) * def.move.walk;
        enemy.want.vz = (dz / d) * def.move.walk;
        enemy.want.yaw = Math.atan2(dx, dz);
        enemy.want.turn = true;
        M.toRefuge = true;
      } else M.toRefuge = false;
    }
    // in the shade by day: it hides (fights only a hero who comes close)
    M.hiding = isDay() && !!M.refuge && M.dawn;
    if (M.dawn && !isDay()) {
      M.dawn = false;
      M.refuge = null;
      M.panic = false;
    }
  }

  // ------------------------------------------------------------------------------------------- Ú-4b: the rage
  function stepRage(frame) {
    const RG = def.rage;
    if (!RG || M.rage || !f.alive || f.hp > f.hpMax * RG.below) return;
    M.rage = true;
    S.shoutUntil = frame + RG.roar;
    cue('rage', frame);
  }

  // ------------------------------------------------------------------------------------------- the step
  const step0 = brain.step;
  brain.step = (frame) => {
    fire?.step?.(frame);
    stepRocks(frame);
    if (!f.alive) {
      step0(frame);
      fx.shadow.hide();
      return;
    }
    stepRage(frame);
    stepSun(frame);
    if (M.petrified) return;
    // hidden by day: passive unless the hero comes close
    const h0 = brain.target || heroes()[0];
    const near = h0 && Math.hypot(h0.actor.x - f.actor.x, h0.actor.z - f.actor.z) <= TR_AI.hideFight;
    if (M.hiding && !M.lit) {
      if (!near) {
        brain.state = 'idle';
        if (!M.toRefuge) {
          enemy.want.vx = 0;
          enemy.want.vz = 0;
        }
        return;
      }
    }
    if (M.lit) {
      // the fight is off while the light is on it (stepSun steers)
      tickMove(frame);
      return;
    }
    step0(frame);
    if (M.hold) stepHold(frame);
    tickMove(frame);
    // the kneel hurtbox while on its knees (and under the riposte)
    if (M.kneeling && f.act.kind !== 'broken' && f.act.kind !== 'critted') {
      M.kneeling = false;
      f.hurtbox = standBox;
    }
    if (M.kneeBreaks > 0 && frame - M.kneeAt > (KN?.resetAfter ?? 1e9)) M.kneeBreaks = 0;
    // a torch hesitation: it stands, facing the hero
    if (frame < M.hesitateUntil && isFree(f) && brain.target) {
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      brain.face(brain.target);
    }
    // 7 → the charge → 3
    const a = f.act;
    if (def.rush && a.kind === 'attack' && a.name === 'throw' && a.t === a.endT - 1 && rng().next() < def.rush.p) {
      M.rush = frame + TR_AI.rushFrames;
      M.rushes++;
      cue('rush', frame);
    }
    if (M.rush > frame && isFree(f) && brain.target && !S.next) {
      const t = brain.target;
      const dx = t.actor.x - f.actor.x;
      const dz = t.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d <= def.rush.within + (t.radius ?? 0.35)) {
        M.rush = -1;
        S.forced = { name: 'grab', o: {} };
      } else {
        enemy.want.vx = (dx / d) * def.move.charge;
        enemy.want.vz = (dz / d) * def.move.charge;
        enemy.want.yaw = Math.atan2(dx, dz);
        enemy.want.turn = true;
      }
    }
    // Ú-4b's rage chain: slam → stomp → slam
    if (M.rage && def.rage && a.kind === 'attack' && a.t === a.endT - 1 && !S.next) {
      if (a.name === 'slam' && M.chain === 0 && rng().next() < def.rage.chainP) {
        M.chain = 1;
        S.next = { name: 'stomp' };
      } else if (a.name === 'stomp' && M.chain === 1) {
        M.chain = 2;
        S.next = { name: 'slam' };
      } else if (a.name === 'slam' && M.chain === 2) M.chain = 0;
    }
  };

  /** QA: a row now (the fighter must be free). */
  brain.special = (name) => {
    if (!isFree(f) || !atk[name]) return false;
    const h = brain.target || heroes()[0];
    if (!h) return false;
    brain.target = h;
    f.aiTarget = h;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, NOBLADE[name], { name, frame: env.frame ?? 0, target: h });
    brain.attacking = true;
    brain.attackName = name;
    return true;
  };
  brain.petrifyNow = () => petrify(env.frame ?? 0);
  brain.fx = fx;

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    if (M.hold) release(env.frame ?? 0, true);
    for (const p of M.rocks) fx.rocks.done(p);
    fx.dispose();
    dispose0?.();
  };
  return brain;
}
