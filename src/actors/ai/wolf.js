// The wolves' AI and animator hook (W-13f; K-48 farkasok: "eriadori falka, éjjel, bekerítés, oldalról harapás";
// the user, 2026-11-19: per pack only a few bite at once, the rest circle; readable telegraphs; fast, lunge and
// retreat, hamstring / knockdown with fair counterplay — roll, shield, torch). Data: src/data/enemies/wolf.js,
// wolf-leader.js. The quadruped animator: src/actors/wolf/animator.js (createAnimator below hands it to the actor);
// the pack: src/actors/wolf/pack.js.
//
// It stands on the shared brain (brain.js: the target, the line of sight, the alert, the attack tokens) with its own
// decision (cfg.decide) — a wolf does not fight like a man:
//   senses     sight 18 m / 130° at night, hearing (walk 6, sprint 14, a fight 16 m), smell 4 m all round;
//              crouching × 0.45. The first to notice gives tongue (a howl far off, a snarl near): the pack is up.
//   ring       without a token it trots to its slot on the pack's ring (5 m; 6.5 m round a torch) on the hero's
//              flanks and back, paces there facing him (a wolf trots, it does not strafe), feints a step in now and
//              then (a growl, a snap of the jaws, back).
//   attack     with a token (2 per pack at once): from 2.8–5.5 m in front of it the LUNGE (the crouch and a rising
//              growl for 30 f, the spring, a knockdown); else it runs in to the hero's FLANK and bites, or — at his
//              side / back — goes for the HAMSTRING (a low bite: the walk slowed 2 s). After every move it RETREATS:
//              turns and runs back out to the ring (hit-and-run), and gives the token back.
//   fire       a lit torch in the hero's hand: no bite / lunge from his front ±65°, and face on within 3.2 m it backs
//              off; a RAISED torch scatters the wolves within 7 m; the FLAME SWEEP within 4.5 m and every blow of fire
//              send it fleeing (a yelp) and make the pack near it shy; a lit campfire / hearth: it never steps within
//              6.5 m, and does not attack a hero standing inside that ring (it paces at the edge and growls).
//   fairness   it does not start a move on a hero lying on the ground (the knockdown is the punishment, not a lock).
// Cues go out as 'wolf:cue' { id, cue, frame, x, y, z, value } + its own sound bank (data `sounds.bank`:
// assets/audio/rec/wolf, CC0 dog / creature recordings; src/audio/sfx.js SFX_OWN wolf_*).
// QA / debug: brain.wolf (the state), brain.pack, brain.force(move), brain.passive (only forced moves),
// brain.fireOverride (null | { x, z } campfire), brain.wolf.shy(x, z, frame, frames, why).
import { isFree, startAttack, wrapAngle, yawOf } from '../../combat/actions.js';
import { torchLit, torchPlace, torchRaised } from '../../combat/weapons.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createWolfAnimator, createWolfClips } from '../wolf/animator.js';
import { createDogMove, roundHero, WOLF_MOVE, wolfGroundFit, wolfMoveOpts } from '../wolf/dogmove.js';
import { joinPack } from '../wolf/pack.js';
import { createBrain } from './brain.js';

const D2R = Math.PI / 180;
/** W-27a: the eyeshine strength (HDR emissive at the eyes, face-on; the bloom carries it in the dark). */
export const WOLF_EYESHINE = 2;

/** AI-only numbers (frames at 60 Hz, metres). */
export const WOLF_AI = Object.freeze({
  alertFrames: 24,
  howlFrom: 10, //        farther than this the first notice is a howl (else a snarl)
  slotSlack: 0.7, //      within this of its slot it paces
  paceAmp: 1.4, //        the pacing's half width along the ring (m)
  faceFrom: 1.1, //       moving faster than this it faces its way (a trot), slower it faces the hero
  tokenHold: 240, //      a token held this long without a move is given back (the next one's turn)
  attackSlack: 0.25,
  lungeChance: 0.5,
  lungeReach: 3, //        a lunge is planned from up to its range + this (it closes in first)
  approachSide: 0.95, //  the flank point: this far to the side of the hero (m)
  growlEvery: [140, 300],
  fleeSpeed: 6.2,
  pitchEvery: 4, //       (W-70: no longer read — the slope fit runs on WOLF_MOVE.fitEvery / refitDeg / refitM)
});

/** The shared slows (hamstrings) per hero: { until, factor, frame } — applied once per hero per frame. */
const SLOW = new WeakMap();

/** The animator factory (enemy.js: an AI module with createAnimator brings its rig's own animator). */
export function createAnimator(ctx, character, def, actor) {
  const s = def.scale ?? 1;
  if (s !== 1 && character.root && character.root.scale) character.root.scale.setScalar(s);
  return createWolfAnimator(character, actor, createWolfClips(ctx), { scale: s });
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const FIRE = def.fire;
  const RING = def.ring;
  const SEN = def.senses;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const rnd = () => (rng() ? rng().next() : 0.5);
  const range = (lo, hi) => lo + (hi - lo) * rnd();

  // the long hurtbox along the spine (+ the head), the lock point at the body's centre
  // W-27a: the eyeshine (NOTES-W13f open item 3) — the eye points of wolf.glb's meta on the character material
  const eyes = enemy.character?.meta?.eyes;
  if (eyes && enemy.material?.userData.character?.setEyeShine) enemy.material.userData.character.setEyeShine(WOLF_EYESHINE, eyes[0]);
  f.hurtbox = createCustomHurtbox(def.hurtbox);
  f.updateHurtbox = () => f.hurtbox.fromTransform(f.actor.x, f.actor.y, f.actor.z, f.actor.yaw + Math.PI);
  f.updateHurtbox();
  enemy.actor.lockPoint = (out) => {
    const c = f.hurtbox.caps;
    out.x = (c[0] + c[3]) * 0.5;
    out.y = (c[1] + c[4]) * 0.5;
    out.z = (c[2] + c[5]) * 0.5;
    return out;
  };

  const S = {
    move: null, //        the running move's name
    moveRow: null,
    lungeAt: -1e9, //     the last lunge (its cooldown)
    clipSwitched: false,
    retreat: null, //     { x, z, until }
    flee: null, //        { x, z (the fire), until, why }
    pace: 0, //           the pacing's phase
    paceDir: 1,
    feintAt: 0,
    feint: null, //       { until, out }
    growlAt: 0,
    tokenAt: -1, //       when the current token was taken
    plan: null, //        the move it is going for with a token: 'lunge' | 'bite' | 'hamstring'
    side: 1, //           the flank it approaches from (+1 = the hero's left)
    noticed: false,
    lastHeroSeen: -1e9,
    pitchAt: 0,
    deadAt: -1,
    hits: 0,
    // stats (QA)
    bites: 0,
    hamstrings: 0,
    lunges: 0,
    retreats: 0,
    flees: 0,
    feints: 0,
    howls: 0,
    snarls: 0,
    blockedByTorch: 0,
    campfireHolds: 0,
    downHolds: 0,
    slowsApplied: 0,
    cueCount: 0,
    lastCue: null,
  };

  const brain = createBrain(enemy, env, { decide, kind: 'melee' });
  brain.wolf = S;
  brain.passive = false;
  brain.fireOverride = null;
  const pack = joinPack(enemy, enemy.opts?.band || enemy.opts?.pack || 'wild');
  brain.pack = pack;
  // W-70 (the user, 2026-11-27: "farkasok bele tudnak klippelni a dolgokba"): the ground sense of the long body — the
  // W-66 dogs' filter with the wolves' options (src/actors/wolf/dogmove.js): brain.applyWant runs it on every wish (no
  // heading into a collider, the water or a bank too steep for the body; the arc gait — no slide) and cuts every move
  // at the nose / the hindquarters (the lunge, a knockback). The white wolves and the wargs build on this AI: theirs too.
  const dm = createDogMove(enemy, env, wolfMoveOpts(def));
  enemy.groundSense = dm;
  brain.wolfMove = dm;
  const FIT = { pitch: 0, lift: 0, yaw: 0, x: 0, z: 0 };
  const GOAL = { x: 0, z: 0 };
  const RG = { rx: NaN, rz: NaN, x: 0, z: 0, at: -1e9 }; // the ring goal (the raw slot, the dry / clear one, when)
  const RH = { x: 0, z: 0 };
  if (anim) {
    anim.ctl.pitchMax = WOLF_MOVE.pitchMax;
    anim.ctl.pitchEase = WOLF_MOVE.fitEase;
  }

  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  const SOUND = { howl: ['wolf_howl', 0], snarl: ['wolf_snarl', 0], growl: ['wolf_growl', -2], bite: ['wolf_bite', 0], yelp: ['wolf_yelp', 0], whine: ['wolf_whine', -3], death: ['wolf_death', 0], feint: ['wolf_snarl', -6] };
  // the pack's own sound bank (one per page: assets/audio/rec/wolf, the synthesized fallback assets/audio/sfx/wolf)
  let snd = null;
  if (ctx && ctx.bus && typeof window !== 'undefined' && ctx.params?.get?.('fx') !== '0' && def.sounds?.bank) {
    if (ctx.wolfSfx) snd = ctx.wolfSfx;
    else {
      import('../../audio/sfx.js')
        .then((m) => {
          if (!ctx.wolfSfx) ctx.wolfSfx = m.createSfx(ctx, { url: def.sounds.bank, seed: 0x7a11f0e5 });
          snd = ctx.wolfSfx;
        })
        .catch((err) => console.warn('wolf: sound bank not loaded', err));
    }
  }
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 0.7;
    CUE.z = f.actor.z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('wolf:cue', CUE);
    const s = SOUND[name];
    if (!s || !snd) return;
    try {
      snd.play(s[0], CUE.x, CUE.y, CUE.z, s[1]);
    } catch {
      // the bank may not be decoded yet: silent
    }
  }

  // ---------------------------------------------------------------------------------------------- the fire
  const hero = () => brain.target;
  const torchInHand = (h) => !!h && torchPlace(h) === 'hand' && torchLit(h);
  const isSweep = (a) => a && a.kind === 'attack' && (a.name === 'flameSweep' || (a.row && a.row.ability === 'flameSweep'));
  /** Is (x, z) in front of the hero within ±deg? */
  function inFrontOf(h, x, z, deg) {
    const dx = x - h.actor.x;
    const dz = z - h.actor.z;
    const l = Math.hypot(dx, dz) || 1e-6;
    return (dx * Math.sin(h.actor.yaw) + dz * Math.cos(h.actor.yaw)) / l >= Math.cos(deg * D2R);
  }
  /** The lit campfires / hearths (never the torch): ctx.atmos.fires (src/fx/fire.js), or the QA override. */
  function campfireNear(x, z, r) {
    if (brain.fireOverride) {
      const o = brain.fireOverride;
      return Math.hypot(o.x - x, o.z - z) <= r ? o : null;
    }
    const list = ctx?.atmos?.fires?.fires;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const fi = list[i];
      if (!fi.lit || fi.kind === 'torch') continue;
      if (Math.hypot(fi.x - x, fi.z - z) <= r) return fi;
    }
    return null;
  }
  /** Shy from fire at (x, z) for `frames` (a yelp when it is its own fright, a whine when the pack's). */
  function shy(x, z, frame, frames, why) {
    const until = frame + frames;
    if (S.flee && S.flee.until >= until) return;
    const fresh = !S.flee;
    S.flee = { x, z, until, why };
    S.retreat = null;
    S.plan = null;
    if (brain.token) {
      env.tokens.release(enemy, frame);
      brain.token = false;
    }
    if (fresh) {
      S.flees++;
      cue(why === 'pack' || why === 'torch' ? 'whine' : 'yelp', frame, why === 'hit' ? 1 : 0);
    }
  }
  S.shy = shy;

  /** The fire checks of a step (before the decision): raised torch, flame sweep, the torch face on. */
  function fireStep(frame) {
    const h = hero();
    if (!h || !h.alive) return;
    const d = brain.dist;
    const a = h.act;
    if (torchInHand(h) && torchRaised(h) && d <= FIRE.raisedR) {
      shy(h.actor.x, h.actor.z, frame, FIRE.raisedFlee, 'raised');
      return;
    }
    if (isSweep(a) && d <= FIRE.sweepR && a.t <= a.S + a.A) {
      // (W-34f "lángkör": the empowered sweep's own flight time — row.flee, 3 s)
      const fl = Math.max(FIRE.sweepFlee, a.row?.flee || 0);
      shy(h.actor.x, h.actor.z, frame, fl, 'sweep');
      pack.scare(enemy, h.actor.x, h.actor.z, frame, fl);
      return;
    }
    // the torch face on, close: back off (not a full flight — it keeps its distance)
    if (torchInHand(h) && d <= FIRE.torchKeep && inFrontOf(h, f.actor.x, f.actor.z, FIRE.torchFrontDeg) && isFree(f)) {
      if (!S.retreat) S.blockedByTorch++;
      retreatFrom(h, frame, Math.round(def.retreat.frames * 0.7), 'torch');
    }
  }

  // ---------------------------------------------------------------------------------------------- the reactions
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    switch (act.kind) {
      case 'attack': {
        // its own clips (the humanoid placeholder swing of enemy.js is not for this rig)
        const row = act.row;
        const c = row && row.clip;
        if (c && anim) {
          if (row.crouch && row.crouchFrames) {
            // the lunge: the crouch on the stalk pose first; the spring's clip starts at `clip.from` (tickMove)
            anim.play('wolf_headlow', { blend: 6, loop: true, from: 40 });
            S.clipSwitched = false;
          } else anim.play(c.name, { blend: 3, warp: c.warp });
          enemy.base = c.name;
        }
        return;
      }
      case 'flinch': {
        const h = hero();
        let left = true;
        if (h) left = (h.actor.x - f.actor.x) * Math.cos(f.actor.yaw) - (h.actor.z - f.actor.z) * Math.sin(f.actor.yaw) > 0;
        anim?.playAdditive(left ? def.clips.flinchLeft : def.clips.flinchRight);
        return;
      }
      case 'broken':
      case 'critted':
        anim?.play('hit_knockdown', { blend: 3 });
        enemy.base = 'broken';
        return;
      case 'knockdown':
        anim?.play('hit_knockdown', { blend: 3 });
        enemy.base = 'knockdown';
        return;
      case 'dead':
        onAction0(fi, act);
        S.move = null;
        S.deadAt = env.frame ?? 0;
        if (anim) anim.ctl.crouch = 0;
        cue('death', env.frame ?? 0);
        return;
      case 'idle':
        if (anim) anim.ctl.crouch = 0;
        break;
      default:
        break;
    }
    onAction0(fi, act);
  };

  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed) return;
      if (e.victim === f) {
        S.hits++;
        // fire: a torch blow, the flame sweep, a fire spell → it flees and the pack near it shies
        const w = (e.attacker && e.attacker.act && e.attacker.act.weapon) || null;
        const fire = e.rowName === 'flameSweep' || (e.row && e.row.type === 'fire') || (w && w.class === 'torch');
        if (fire && f.alive) {
          const ax = e.attacker ? e.attacker.actor.x : f.actor.x;
          const az = e.attacker ? e.attacker.actor.z : f.actor.z;
          shy(ax, az, e.frame, FIRE.hitFlee, 'hit');
          pack.scare(enemy, ax, az, e.frame, FIRE.hitFlee);
        } else if (f.alive && !e.lethal && rnd() < 0.5) cue('yelp', e.frame, 0);
        // W-34h KO-12: the pack leader killed by a hero with "Állat-tudás" — the pack flees for 4 s
        const Ma = e.attacker && e.attacker.mods;
        if (e.lethal && Ma && Ma.packFlee && /leader/.test(def.id || '')) {
          pack.scare(enemy, e.attacker.actor.x, e.attacker.actor.z, e.frame, Math.round(Ma.packFlee / 0.6));
          enemy.ctx?.bus?.emit('wolf:packFlee', { frame: e.frame, id: enemy.id, frames: Ma.packFlee });
        }
        return;
      }
      // its bite landed on a hero: the hamstring's slow (not through a block / parry)
      if (e.attacker !== f || !e.victim || e.victim.team !== 'player') return;
      const row = e.row || atk[e.rowName];
      if (!row || e.guard) return;
      if (row.slow) slowHero(e.victim, row.slow, e.frame);
    });
  }
  function slowHero(v, sl, frame) {
    const cur = SLOW.get(v);
    const until = frame + sl.frames;
    if (!cur || cur.until < until) SLOW.set(v, { until, factor: Math.min(sl.factor, cur && cur.until > frame ? cur.factor : 1), frame: -1 });
    S.slowsApplied++;
    bus?.emit('combat:status', { frame, id: v.id, player: v.player, kind: 'slow', amount: sl.factor, frames: sl.frames, source: enemy.id });
  }

  // ---------------------------------------------------------------------------------------------- moves
  function begin(name, frame) {
    if (brain.remap) name = brain.remap(name, frame) || name; // (W-41e: the white wolves' cold bite in place of a bite)
    const row = atk[name];
    const h = hero();
    if (!row || !isFree(f) || !h) return false;
    f.aiTarget = h;
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = name;
    S.moveRow = row;
    S.plan = null;
    S.bitCue = false;
    if (name === 'lunge') {
      S.lunges++;
      S.lungeAt = frame;
      if (anim) anim.ctl.crouch = row.crouch;
      cue('growl', frame, 1);
    } else {
      if (name === 'hamstring') S.hamstrings++;
      else S.bites++;
      if (anim) anim.ctl.crouch = row.crouch || 0;
      cue('snarl', frame);
    }
    return true;
  }
  brain.attack = (name, frame) => begin(name, frame);
  brain.force = (name) => {
    if (brain.state !== 'combat') brain.state = 'combat';
    S.forced = name;
    return true;
  };

  /** Per step while a move runs: the lunge's crouch → spring switch, the bite sound at contact. */
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !S.moveRow) return;
    const row = S.moveRow;
    if (row.crouchFrames && !S.clipSwitched && a.t >= row.clip.from) {
      S.clipSwitched = true;
      if (anim) {
        anim.ctl.crouch = 0.35;
        anim.play(row.clip.name, { blend: 3, warp: row.clip.warp });
      }
    }
    if (a.t >= a.S && !S.bitCue) {
      S.bitCue = true;
      cue('bite', frame);
    }
    if (a.t === a.S + a.A && anim) anim.ctl.crouch = 0;
  }

  /** After a move: turn and run back out to the ring (hit-and-run). */
  function retreatFrom(h, frame, frames = def.retreat.frames, why = 'move') {
    const dx = f.actor.x - h.actor.x;
    const dz = f.actor.z - h.actor.z;
    const l = Math.hypot(dx, dz) || 1;
    // away from the hero, swung a little to its side (it circles out, not straight back)
    const sw = (rnd() - 0.5) * 0.9;
    const c = Math.cos(sw);
    const s = Math.sin(sw);
    const ux = (dx / l) * c - (dz / l) * s;
    const uz = (dx / l) * s + (dz / l) * c;
    const dist = range(def.retreat.dist[0], def.retreat.dist[1]);
    // (W-70: a point in the water or behind a collider is turned round the hero to an open one)
    dm.goal(h.actor.x + ux * dist, h.actor.z + uz * dist, h.actor.x, h.actor.z, GOAL);
    S.retreat = { x: GOAL.x, z: GOAL.z, until: frame + frames, why };
    if (why === 'move') S.retreats++;
  }

  // ---------------------------------------------------------------------------------------------- the decision
  function decide(b, frame) {
    const h = b.target;
    if (!f.alive) return;
    enemy.want.hop = false;
    // the slope under it (the animator's root pitch), every few steps — W-70: sampled under the fore / hind paws from a
    // little above the feet (no hedge top as "ground"), + the root lift at the foot of a bank (the chest above the slope)
    // (re-fitted every few frames, at once on a quick turn or a long step: on a slope the head sweeps the bank)
    const fa = f.actor;
    if (env.phys && (frame >= S.pitchAt || Math.abs(wrapAngle(fa.yaw - FIT.yaw)) > WOLF_MOVE.refitDeg * D2R || Math.hypot(fa.x - FIT.x, fa.z - FIT.z) > WOLF_MOVE.refitM)) {
      S.pitchAt = frame + WOLF_MOVE.fitEvery;
      FIT.yaw = fa.yaw;
      FIT.x = fa.x;
      FIT.z = fa.z;
      S.fit = wolfGroundFit(env.phys, f.actor, dm.front, dm.rear, def.scale ?? 1, FIT);
      if (anim) {
        anim.ctl.pitch = FIT.pitch;
        // (the root joint lives under the model's scaled root: metres / scale)
        anim.ctl.groundLift = FIT.lift / (def.scale ?? 1);
      }
    }
    // only a hunting wolf keeps a token (an idle / returning one gives it back at once)
    if (b.state !== 'combat' && b.token) dropToken();
    switch (b.state) {
      case 'idle':
        idle(frame);
        if (h && !b.passive && detected(h)) notice(frame);
        break;
      case 'alert':
        b.face(h);
        if (frame >= b.alertUntil) b.state = 'combat';
        break;
      case 'combat':
        hunt(frame);
        break;
      case 'return':
        goHome(frame);
        break;
      default:
        break;
    }
  }

  function notice(frame) {
    brain.alert(frame, true);
    brain.alertUntil = frame + WOLF_AI.alertFrames;
    if (pack.raise(enemy, frame)) {
      if (brain.dist > WOLF_AI.howlFrom) {
        S.howls++;
        cue('howl', frame);
      } else {
        S.snarls++;
        cue('snarl', frame);
      }
    }
  }

  /** At its den: the idle variants (the eating at the kill, the head low), the home regen. */
  function idle(frame) {
    if (anim) anim.ctl.idle = (enemy.index + Math.floor(frame / 900)) % 3 === 0 ? 'wolf_eat' : 'wolf_idle';
    if (anim) anim.ctl.look = 0;
    if (brain.regenFrom >= 0) {
      if (f.hp >= f.hpMax) brain.regenFrom = -1;
      else f.hp = Math.min(f.hpMax, f.hp + f.hpMax / 180);
    }
  }

  function detected(h) {
    const d = brain.dist;
    // W-34h: KO-12 "Állat-tudás" — the wolves' senses × 0.7; the scent salve's smell × 0.7 (combat/dishes.js h.scent);
    // the silent step mutes the sprint (stealth-arts.js h.silentUntil)
    const bk = h.mods ? h.mods.beastSightMul : 1;
    const fr = enemy.ctx?.combat?.frame ?? 0;
    const sk = h.scent && h.scent.until > fr ? h.scent.beast : 1;
    // W-41a (W-55 hand-over): a crouched hero's gear — Bilbo's cloak, the Kósza set — shortens the sight (crouchSightMul)
    const cs = h.crouching && h.mods ? h.mods.crouchSightMul : 1;
    // W-41b (the coordinator, W-41a follow-up): KO-05 "Észrevétlen" — the hero's sight multiplier, as brain.js / the dogs
    const sm = h.mods ? h.mods.sightMul : 1;
    // W-42: the Shire elite "Éber" (`enemy.senseMul`), the rain's muffled steps (`h.noiseMul`)
    const sense = enemy.senseMul ?? 1;
    if (brain.seen && d <= SEN.sight * bk * cs * sm * sense && Math.abs(brain.angle) <= SEN.sightHalfDeg * D2R) return true;
    const k = (h.crouching ? SEN.crouch : 1) * bk * sense * (h.noiseMul ?? 1);
    if (d <= SEN.smell * sk) return true;
    if (h.act.kind === 'attack' && d <= SEN.hearCombat * k) return true;
    if (h.sprintFrames > 0 && !(h.silentUntil > fr) && d <= SEN.hearSprint * k) return true;
    if (h.speed > 0.1 && d <= SEN.hearWalk * k) return true;
    return false;
  }

  function leashed(frame) {
    const sp = enemy.spawn;
    if (Math.hypot(f.actor.x - sp.x, f.actor.z - sp.z) > def.leash.dist) return true;
    return frame - brain.lastSeen > def.leash.unseen;
  }

  function goHome(frame) {
    if (anim) anim.ctl.look = 0;
    const sp = enemy.spawn;
    const dx = sp.x - f.actor.x;
    const dz = sp.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) {
      brain.state = 'idle';
      brain.regenFrom = frame;
      pack.calm();
      enemy.want.yaw = sp.yaw;
      enemy.want.turn = true;
      return;
    }
    steer(dx / d, dz / d, def.move.walk * (d > 12 ? 2 : 1), true);
  }

  const SLOT = { x: 0, z: 0, angle: 0, r: 0 };
  const RO = { r: 5, torch: false };

  function hunt(frame) {
    const h = brain.target;
    if (!h || !h.alive) {
      dropToken();
      brain.state = 'return';
      return;
    }
    if (leashed(frame)) {
      dropToken();
      S.retreat = null;
      S.flee = null;
      brain.state = 'return';
      return;
    }
    // the head follows the hero
    if (anim) anim.ctl.look = wrapAngle(yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw);
    if (!isFree(f)) {
      tickMove(frame);
      return;
    }
    // a move just ended → the retreat (hit-and-run)
    if (S.move) {
      S.move = null;
      S.moveRow = null;
      if (anim) anim.ctl.crouch = 0;
      retreatFrom(h, frame);
    }
    fireStep(frame);
    // fleeing the fire
    if (S.flee) {
      if (frame >= S.flee.until) S.flee = null;
      else {
        fleeStep(frame);
        return;
      }
    }
    // the retreat run
    if (S.retreat) {
      const r = S.retreat;
      const d = Math.hypot(r.x - f.actor.x, r.z - f.actor.z);
      if (frame >= r.until || d < 0.8) S.retreat = null;
      else {
        steer((r.x - f.actor.x) / d, (r.z - f.actor.z) / d, def.retreat.speed, true);
        return;
      }
    }
    // a forced move (QA)
    if (S.forced) {
      const name = S.forced;
      S.forced = null;
      if (name === 'retreat') retreatFrom(h, frame);
      else if (begin(name, frame)) return;
    }
    const campfire = campfireNear(h.actor.x, h.actor.z, FIRE.campfireR + 0.5);
    // (until he can roll out: the knockdown is the punishment, not a lock)
    const down = h.act.kind === 'stagger' && (h.act.reaction === 'knockdown' || h.act.reaction === 'launch') && h.act.t < (h.act.rcAt ?? 40);
    const torch = torchInHand(h);
    // no move: the hero inside a campfire's ring, lying on the ground, or the pack shying
    const holdOff = !!campfire || down || brain.passive;
    if (campfire) S.campfireHolds++;
    if (down) S.downHolds++;
    if (holdOff) {
      dropToken();
      ring(frame, h, torch, campfire);
      return;
    }
    // the token (2 per pack at once)
    const token = brain.token || brain.request(frame);
    if (token) {
      if (S.tokenAt < 0) S.tokenAt = frame;
      if (frame - S.tokenAt > WOLF_AI.tokenHold) {
        // too long without a chance: the next one's turn
        dropToken(true, frame);
        ring(frame, h, torch, null);
        return;
      }
      press(frame, h, torch);
      return;
    }
    S.tokenAt = -1;
    S.plan = null;
    ring(frame, h, torch, null);
  }

  function dropToken(release = false, frame = 0) {
    if (!brain.token) return;
    if (release) env.tokens.release(enemy, frame);
    else env.tokens.drop(enemy);
    brain.token = false;
    S.tokenAt = -1;
    S.plan = null;
  }

  /** With a token: the lunge from the front band, else in to the flank and bite / hamstring. */
  function press(frame, h, torch) {
    const d = brain.dist;
    const r = (h.radius ?? 0.35) + WOLF_AI.attackSlack;
    const frontOfHero = inFrontOf(h, f.actor.x, f.actor.z, def.flankDeg);
    const torchBlocks = torch && inFrontOf(h, f.actor.x, f.actor.z, FIRE.torchFrontDeg);
    if (!S.plan) {
      const L = atk.lunge;
      // (from a little beyond its band too: it closes in to the band, then crouches)
      const canLunge = L && d >= L.minRange && d <= L.range + WOLF_AI.lungeReach && frame - S.lungeAt >= (L.cooldown ?? 0) && !torchBlocks;
      S.plan = canLunge && rnd() < WOLF_AI.lungeChance ? 'lunge' : 'close';
      // the flank it goes for: the side it already stands on
      const left = (f.actor.x - h.actor.x) * Math.cos(h.actor.yaw) - (f.actor.z - h.actor.z) * Math.sin(h.actor.yaw);
      S.side = left >= 0 ? 1 : -1;
    }
    if (S.plan === 'lunge') {
      const L = atk.lunge;
      if (torchBlocks || d > L.range + WOLF_AI.lungeReach + 1 || d < L.minRange - 0.6) {
        S.plan = 'close';
      } else if (d > L.range - 0.3) {
        // into the band, straight at him
        const dd = d || 1;
        steer((h.actor.x - f.actor.x) / dd, (h.actor.z - f.actor.z) / dd, def.move.combat * 1.3, true);
        return;
      } else {
        brain.face(h);
        if (Math.abs(brain.angle) <= 18 * D2R) begin('lunge', frame);
        return;
      }
    }
    // in to the flank point (the hero's side), then the bite / the hamstring
    const sx = Math.cos(h.actor.yaw) * S.side;
    const sz = -Math.sin(h.actor.yaw) * S.side;
    const px = h.actor.x + sx * WOLF_AI.approachSide;
    const pz = h.actor.z + sz * WOLF_AI.approachSide;
    const flank = !frontOfHero;
    const name = flank && atk.hamstring && rnd() < 0.55 ? 'hamstring' : 'bite';
    const row = atk[name];
    if (d <= row.reach + r && Math.abs(brain.angle) <= 30 * D2R && !(torchBlocks)) {
      if ((row.flankOnly && !flank) || torchBlocks) {
        if (atk.bite && !torchBlocks) begin('bite', frame);
      } else begin(name, frame);
      return;
    }
    if (d <= row.reach + r) {
      brain.face(h);
      return;
    }
    // the run in (to the flank point; straight at him when the flank point is behind it)
    const tx = d > 2.2 ? px : h.actor.x;
    const tz = d > 2.2 ? pz : h.actor.z;
    const dd = Math.hypot(tx - f.actor.x, tz - f.actor.z) || 1;
    const v = d > 6 ? def.move.charge : def.move.combat * 1.4;
    steer((tx - f.actor.x) / dd, (tz - f.actor.z) / dd, v, true);
    // keep clear of a torch's front: steer round it
    if (torchBlocks && d < FIRE.torchKeep + 1.5) {
      const w = enemy.want;
      w.vx += sx * 2.5;
      w.vz += sz * 2.5;
    }
  }

  /** Without a token: the ring slot, the pacing, the feints, the growls. */
  function ring(frame, h, torch, campfire) {
    RO.r = torch ? RING.torchR : RING.r;
    RO.torch = torch;
    pack.slot(enemy, h, frame, RO, SLOT);
    let tx = SLOT.x;
    let tz = SLOT.z;
    // a campfire's ring: the slot pushed out of it
    const cf = campfire || campfireNear(tx, tz, FIRE.campfireR);
    if (cf) {
      const dx = tx - cf.x;
      const dz = tz - cf.z;
      const l = Math.hypot(dx, dz) || 1;
      tx = cf.x + (dx / l) * (FIRE.campfireR + 0.8);
      tz = cf.z + (dz / l) * (FIRE.campfireR + 0.8);
    }
    if (cf && fireDetour(cf, tx, tz)) return;
    // W-70: a slot in the water or behind a collider (a hedge, a bank, a wall between it and the hero) is turned round
    // the hero to an open one (re-checked when the slot moves or every 12 steps: one ray, not one per step)
    if (Math.hypot(tx - RG.rx, tz - RG.rz) > 0.4 || frame - RG.at >= 12) {
      RG.rx = tx;
      RG.rz = tz;
      RG.at = frame;
      dm.goal(tx, tz, h.actor.x, h.actor.z, GOAL);
      RG.x = GOAL.x;
      RG.z = GOAL.z;
    }
    tx = RG.x;
    tz = RG.z;
    const dx = tx - f.actor.x;
    const dz = tz - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (S.feint) {
      // the feint: a quick step in and back
      if (frame >= S.feint.until) S.feint = null;
      else {
        const k = frame < S.feint.out ? 1 : -1;
        const hx = h.actor.x - f.actor.x;
        const hz = h.actor.z - f.actor.z;
        const l = Math.hypot(hx, hz) || 1;
        steer((hx / l) * k, (hz / l) * k, 3.4, false);
        brain.face(h);
        // (W-70: the quick hop back of the feint is a deliberate move, not a slide: the gait leaves it alone)
        enemy.want.hop = k < 0;
        return;
      }
    }
    if (d > WOLF_AI.slotSlack) {
      const v = d > 3 ? RING.trot * 1.4 : RING.trot * Math.min(1, d / 1.5 + 0.3);
      // W-70 (as the W-66 dogs): a slot across the hero is reached ROUND him, not through him
      const rMin = (h.radius ?? 0.35) + (def.radius ?? 0.36) + 0.35;
      if (roundHero(f.actor.x, f.actor.z, tx, tz, h.actor.x, h.actor.z, rMin, RH)) steer(RH.x, RH.z, v, true);
      else steer(dx / d, dz / d, v, true);
      return;
    }
    // on the slot: pace along the ring, facing the way; now and then stop, face him, growl or feint
    S.pace += 1;
    const per = 150;
    const ph = (S.pace % per) / per;
    if (ph < 0.62) {
      const tdx = Math.cos(SLOT.angle) * S.paceDir;
      const tdz = -Math.sin(SLOT.angle) * S.paceDir;
      steer(tdx, tdz, RING.pace, true);
      if (Math.abs(ph - 0.31) < 0.004) S.paceDir = -S.paceDir;
    } else {
      brain.face(h);
      if (frame >= S.growlAt) {
        S.growlAt = frame + Math.round(range(WOLF_AI.growlEvery[0], WOLF_AI.growlEvery[1]));
        cue('growl', frame);
      }
    }
    if (!campfire && !torch && frame >= S.feintAt) {
      S.feintAt = frame + Math.round(range(RING.feintEvery[0], RING.feintEvery[1]));
      if (S.feintAt > 0 && brain.dist < RING.r + 1.5 && rnd() < 0.5) {
        S.feint = { until: frame + 26, out: frame + 12 };
        S.feints++;
        cue('feint', frame);
      }
    }
  }

  /**
   * A campfire's ring in the way: inside it → straight out (away from the fire); the straight line to (tx, tz) cutting
   * through it → round it along the ring, on the side of the target (a little outwards). true when it steered.
   */
  function fireDetour(cf, tx, tz) {
    const R = FIRE.campfireR;
    const ox = f.actor.x - cf.x;
    const oz = f.actor.z - cf.z;
    const od = Math.hypot(ox, oz) || 1e-6;
    if (od < R + 0.2) {
      steer(ox / od, oz / od, RING.trot * 1.4, true);
      return true;
    }
    // the closest point of the segment (wolf → target) to the fire
    const sx = tx - f.actor.x;
    const sz = tz - f.actor.z;
    const sl2 = sx * sx + sz * sz;
    if (sl2 < 1e-6) return false;
    const u = Math.max(0, Math.min(1, -(ox * sx + oz * sz) / sl2));
    const px = ox + sx * u;
    const pz = oz + sz * u;
    if (Math.hypot(px, pz) >= R + 0.3) return false;
    // tangent of the ring at the wolf, turned towards the target
    let txn = -oz / od;
    let tzn = ox / od;
    if (txn * sx + tzn * sz < 0) {
      txn = -txn;
      tzn = -tzn;
    }
    const k = Math.max(0, (R + 1.2 - od) * 0.8);
    const mx = txn + (ox / od) * k;
    const mz = tzn + (oz / od) * k;
    const ml = Math.hypot(mx, mz) || 1;
    steer(mx / ml, mz / ml, RING.trot * 1.3, true);
    return true;
  }

  /** Fleeing the fire: away to `fleeTo` m from it, then it stands and growls, facing the flame. */
  function fleeStep(frame) {
    const fl = S.flee;
    const dx = f.actor.x - fl.x;
    const dz = f.actor.z - fl.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    if (anim) anim.ctl.crouch = 0.4;
    if (d < FIRE.fleeTo) steer(dx / d, dz / d, WOLF_AI.fleeSpeed, true);
    else {
      if (anim) anim.ctl.crouch = 0.3;
      enemy.want.yaw = yawOf(-dx, -dz);
      enemy.want.turn = true;
      if (frame >= S.growlAt) {
        S.growlAt = frame + 120;
        cue('growl', frame);
      }
    }
  }

  /** The walk wish (world direction × speed); `faceWay`: a fast one faces where it runs, a slow one the hero. */
  function steer(dx, dz, v, faceWay) {
    const w = enemy.want;
    w.vx = dx * v;
    w.vz = dz * v;
    if (faceWay && v > WOLF_AI.faceFrom) {
      w.yaw = yawOf(dx, dz);
      w.turn = true;
    } else if (brain.target) brain.face(brain.target);
  }

  // ---------------------------------------------------------------------------------------------- the step wrapper
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    // the hamstrings of every hero (once per hero per frame, after the combat step wrote the walk)
    for (const h of env.heroes()) {
      const sl = SLOW.get(h);
      if (!sl || sl.frame === frame) continue;
      sl.frame = frame;
      if (frame >= sl.until) {
        SLOW.delete(h);
        continue;
      }
      if (h.body && (h.act.kind === 'idle' || h.act.kind === 'move')) {
        h.body.moveX *= sl.factor;
        h.body.moveZ *= sl.factor;
      }
    }
    // the body sinks into the grass before it is taken away (enemy.js DESPAWN)
    if (!f.alive && anim && S.deadAt >= 0) {
      const t = frame - S.deadAt;
      const from = (def.death?.despawn ?? 360) - (def.death?.sink ?? 90);
      if (t > from) anim.ctl.sink = Math.min(0.6, ((t - from) / (def.death?.sink ?? 90)) * 0.6);
    }
  };

  // the foot falls (quiet pad sounds are the director's; the event is there for it)
  if (anim) {
    anim.onEvent = (e) => {
      if (e.type === 'foot' && bus) bus.emit('wolf:foot', { id: enemy.id, foot: e.foot, x: f.actor.x, z: f.actor.z, speed: enemy.want.speed });
    };
  }
  return brain;
}
