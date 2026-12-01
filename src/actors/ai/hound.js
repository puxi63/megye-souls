// The hound — the AI (W-41d; TERV-2b 4.3 Ú-8 "kopó": Lotho's men's bloodhound [értelmezés]). Data:
// src/data/enemies/hound.js; the model assets/characters/hound.glb on the wolf's quadruped animator (src/actors/wolf/
// animator.js — the same "wolf52" rig and clips as the wolves and Maggot's dogs).
//
// A LETHAL tracking dog that runs with a drover band, on the shared brain (brain.js: the target, the line of sight incl.
// the smoke, the tokens, the lure) with its own decision:
//   senses   SMELL 22 m upwind (the hero within ±smellDeg of the wind's source) / 7 m otherwise — the cover does NOT
//            hide him, only the scent salve (× its `beast` factor) and water (a hero standing in water has no scent,
//            and lays no trail); sight 16 m / 120° (crouched × 0.6 × the gear's crouchSightMul); hearing as the
//            wolves'; KO-12 beastSightMul and KO-05 sightMul scale them. Inside a smoke cloud he has no scent.
//   alarm    #3 the alarm bark (20 f): at its S every enemy within 25 m is raised (env.alertAround — the band, the
//            spy, the other hounds); its band's shout ('brigand:alarm' of the same band) sends it hunting too.
//   hunt     with a token (the band's token group: hounds and drovers share the 2 melee slots) the LEAPING BITE (#2,
//            1.8–4 m) or the BITE (#1); after a move a hop back; without a token it paces on a ring round the hero.
//   trail    lost from its senses it FOLLOWS THE TRAIL — the hero's footprints, laid every `crumbEvery` frames (not in
//            water) — nose down, for up to 30 s after it last sensed him; then it gives up and goes home.
//   fire     a lit torch in the hero's hand: no attack from his front ±65° and it backs off face on within 4 m; a raised
//            torch scatters it, a fire blow makes it flee; it never steps within 6 m of a lit campfire.
//   fairness it does not start a move on a hero lying on the ground.
//   stealth  the decoy stone: an unaware hound trots to the noise and sniffs (the shared lure, 6 s); a hunting hound is
//            distracted for 45 f. The smoke: lost in the cloud — it stops, sneezes, gives up after 4 s.
// Cues: 'hound:cue' { id, cue, frame, x, y, z } + the wolf sound bank pitched (a placeholder bay); 'hound:bark'
// { id, frame, x, z, r } when the alarm goes out.
// W-66 (the user: "ha felé megyek elmenekül, … vízbe, furán mozog"): it COMMITS — on the ring a hero who walks at it
//            is not backed away from (the ring slot's outward pull is cut: it circles him and holds its ground, feints
//            with a growl, and takes the next free token to bite); every goal point (the ring slot, the hop back, the
//            wander) is moved off the water; the movement goes through the dogs' ground filter (src/actors/wolf/
//            dogmove.js: no heading into water or a collider, out of the water, turn first then go — no slide, no spin);
//            near its slot it shuffles facing the hero instead of turning its back for a step; a ring slot beyond the
//            hero is reached round him (it used to run into him and shove him along); a lit torch face on sends it to
//            his near flank just outside the flame's front (one back-off point per back-off, not a run straight back).
// QA / debug: brain.hound (the state, the stats), brain.pack, brain.passive, brain.force(move), brain.fireOverride
// (null | { x, z } campfire), brain.hound.perceive(hero), brain.dogMove (the ground filter's stats).
import { isFree, startAttack, wrapAngle, yawOf } from '../../combat/actions.js';
import { torchLit, torchPlace, torchRaised } from '../../combat/weapons.js';
import { LURE } from '../../data/skills/stealth.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createWolfAnimator, createWolfClips } from '../wolf/animator.js';
import { joinPack } from '../wolf/pack.js';
import { createBrain } from './brain.js';
import { createDogMove, roundHero } from '../wolf/dogmove.js';

const D2R = Math.PI / 180;

/** AI-only numbers (frames at 60 Hz, metres, m/s). */
export const HOUND_AI = Object.freeze({
  senseEvery: 4,
  freshSense: 30, //       sensed within this many frames → the hunt; older → the trail
  tokenHold: 200,
  attackSlack: 0.25,
  leapChance: 0.55,
  leapReach: 2,
  approachSide: 0.95,
  faceFrom: 1.1,
  pitchEvery: 4,
  distract: 45,
  smokeGiveUp: 240,
  slotSlack: 0.7,
  growlEvery: Object.freeze([150, 320]),
  trackSpeed: 1.25, //     × the combat speed along the trail
  crumbReach: 1.1,
  fleeSpeed: 6.5,
  eyeshine: 1.8,
  bandAlarmR: 40, //       its band's shout within this
  holdIn: 0.4, //          W-66: the hero closer than the ring radius − this → it holds its ground (no outward pull)
  shuffleR: 1.6, //        W-66: its slot within this → a shuffle facing the hero (no turning its back for a step)
  feintR: 2.6, //          W-66: the hero within this of a token-less hound → a feint (a growl, a crouch) …
  feintEvery: Object.freeze([70, 130]), // … this often
  feintFrames: 14,
  roundR: 1.8, //          W-66: a ring slot whose straight line passes this close to the hero is reached round him
  torchSideDeg: 20, //     W-66: the torch's back-off point: this far round past the flame's front (degrees)
});

/** The cue sounds: none of its own (W-44b) — src/audio/director.js plays the recorded barks of the Shire bank on the cue. */
const SOUND = Object.freeze({});

/** The heroes' trails (shared by every hound of a scene): hero fighter → { frame, last, list: [{ x, z, f }] }. */
const TRAILS = new WeakMap();

export function createAnimator(ctx, character, def, actor) {
  const s = def.scale ?? 1;
  if (s !== 1 && character.root && character.root.scale) character.root.scale.setScalar(s);
  return createWolfAnimator(character, actor, createWolfClips(ctx), { scale: s });
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const SEN = def.senses;
  const FIRE = def.fire;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const rnd = () => (enemy.rng ? enemy.rng.next() : env.rng ? env.rng.next() : 0.5);
  const range = (lo, hi) => lo + (hi - lo) * rnd();

  // the long hurtbox, the lock point at the body's centre, the eyeshine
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
  const eyes = enemy.character?.meta?.eyes;
  if (eyes && enemy.material?.userData.character?.setEyeShine) enemy.material.userData.character.setEyeShine(HOUND_AI.eyeshine, eyes[0]);

  const S = {
    move: null,
    moveRow: null,
    plan: null,
    side: 1,
    leapAt: -1e9,
    clipSwitched: false,
    retreat: null,
    flee: null,
    barkAt: -1,
    rallied: false,
    sensedAt: -1e9,
    lastWhy: null,
    trackI: -1,
    tracking: false,
    distractUntil: -1,
    distractAt: null,
    smokeAt: -1,
    tokenAt: -1,
    growlAt: 0,
    wanderAt: 0,
    wanderTo: null,
    beat: 0,
    beatDir: 1,
    deadAt: -1,
    feintAt: 0,
    feintUntil: -1,
    // stats (QA)
    barks: 0,
    alarms: 0,
    bites: 0,
    leaps: 0,
    retreats: 0,
    flees: 0,
    trackSteps: 0,
    trailLost: 0,
    distracts: 0,
    sniffs: 0,
    smokeLost: 0,
    gaveUp: 0,
    blockedByTorch: 0,
    downHolds: 0,
    campfireHolds: 0,
    joins: 0,
    holds: 0,
    feints: 0,
    noticedBy: null,
    cueCount: 0,
    lastCue: null,
  };

  const brain = createBrain(enemy, env, { decide, kind: 'melee', lure: true });
  brain.hound = S;
  // W-66: the dogs' ground filter after every decision (water, colliders, the gait)
  const dm = createDogMove(enemy, env, { walkMesh: true }); // (W-70: a bridge ramp / W-69 arched deck is ground, not a wall)
  brain.dogMove = dm;
  const step0 = brain.step;
  brain.step = (frame) => {
    step0(frame);
    dm.filter(frame);
  };
  const GOAL = { x: 0, z: 0 };
  const RD = { x: 0, z: 0 };
  brain.passive = false;
  brain.fireOverride = null;
  // the hounds of a band hunt as a small pack (the ring) and share the band's token group with its drovers
  const band = enemy.opts?.band || null;
  const pack = joinPack(enemy, band ? `hound:${band}` : enemy.opts?.pack || null);
  if (band) enemy.tokenGroup = band;
  brain.pack = pack;
  S.perceive = perceive;

  // ---------------------------------------------------------------------------------------------- cues / sound
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0 };
  let snd = null;
  if (ctx && ctx.bus && typeof window !== 'undefined' && ctx.params?.get?.('fx') !== '0' && def.sounds?.bank) {
    if (ctx.wolfSfx) snd = ctx.wolfSfx;
    else {
      import('../../audio/sfx.js')
        .then((m) => {
          if (!ctx.wolfSfx) ctx.wolfSfx = m.createSfx(ctx, { url: def.sounds.bank, seed: 0x7a11f0e5 });
          snd = ctx.wolfSfx;
        })
        .catch((err) => console.warn('hound: sound bank not loaded', err));
    }
  }
  function cue(name, frame) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 0.65;
    CUE.z = f.actor.z;
    S.cueCount++;
    S.lastCue = name;
    if (name === 'bark') S.barks++;
    if (bus) bus.emit('hound:cue', CUE);
    const s = SOUND[name];
    if (!s || !snd) return;
    try {
      snd.play(s[0], CUE.x, CUE.y, CUE.z, s[1], s[2], 0, s[3]);
    } catch {
      // the bank may not be decoded yet: silent
    }
  }

  // ---------------------------------------------------------------------------------------------- the fire
  const torchInHand = (h) => !!h && torchPlace(h) === 'hand' && torchLit(h);
  const isSweep = (a) => a && a.kind === 'attack' && (a.name === 'flameSweep' || (a.row && a.row.ability === 'flameSweep'));
  function inFrontOf(h, x, z, deg) {
    const dx = x - h.actor.x;
    const dz = z - h.actor.z;
    const l = Math.hypot(dx, dz) || 1e-6;
    return (dx * Math.sin(h.actor.yaw) + dz * Math.cos(h.actor.yaw)) / l >= Math.cos(deg * D2R);
  }
  function campfireNear(x, z, r) {
    if (brain.fireOverride) {
      const o = brain.fireOverride;
      return Math.hypot(o.x - x, o.z - z) <= r ? o : null;
    }
    const list = ctx?.atmos?.fires?.fires;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const fi = list[i];
      if (!fi.lit || fi.kind === 'torch' || fi.kind === 'lantern') continue;
      if (Math.hypot(fi.x - x, fi.z - z) <= r) return fi;
    }
    return null;
  }
  function shy(x, z, frame, frames, why) {
    const until = frame + frames;
    if (S.flee && S.flee.until >= until) return;
    const fresh = !S.flee;
    S.flee = { x, z, until, why };
    S.retreat = null;
    S.plan = null;
    dropToken(true, frame);
    if (fresh) {
      S.flees++;
      cue(why === 'hit' ? 'yelp' : 'whine', frame);
    }
  }
  S.shy = shy;
  function fireStep(frame) {
    const h = brain.target;
    if (!h || !h.alive) return;
    const d = brain.dist;
    const a = h.act;
    if (torchInHand(h) && torchRaised(h) && d <= FIRE.raisedR) {
      shy(h.actor.x, h.actor.z, frame, FIRE.raisedFlee, 'raised');
      return;
    }
    if (isSweep(a) && d <= 4.5 && a.t <= a.S + a.A) {
      shy(h.actor.x, h.actor.z, frame, Math.max(FIRE.hitFlee, a.row?.flee || 0), 'sweep');
      return;
    }
    // TERV-2b 4.3 "tűz (4 m: nem jön szemből)": the torch face on, close — it backs off out of the flame's front
    if (torchInHand(h) && d <= FIRE.torchKeep && inFrontOf(h, f.actor.x, f.actor.z, FIRE.torchFrontDeg) && isFree(f)) {
      // W-66: one back-off point per back-off (re-dealt every step, its random swing made it jitter and spin), and it is
      // a step OUT OF THE FLAME'S FRONT to the near flank at the torch's reach — not a run straight back, which a hero
      // walking at it turned into a flight
      if (!S.retreat) {
        S.blockedByTorch++;
        torchSidestep(h, frame);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- reactions
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    switch (act.kind) {
      case 'attack': {
        const row = act.row;
        const c = row && row.clip;
        if (c && anim) {
          if (row.crouchFrames) {
            anim.play('wolf_headlow', { blend: 6, loop: true, from: 40 });
            S.clipSwitched = false;
          } else anim.play(c.name, { blend: 3, warp: c.warp });
          enemy.base = c.name;
        }
        return;
      }
      case 'flinch': {
        const h = brain.target;
        let left = true;
        if (h) left = (h.actor.x - f.actor.x) * Math.cos(f.actor.yaw) - (h.actor.z - f.actor.z) * Math.sin(f.actor.yaw) > 0;
        anim?.playAdditive(left ? def.clips.flinchLeft : def.clips.flinchRight);
        return;
      }
      case 'broken':
      case 'critted':
      case 'knockdown':
        anim?.play('hit_knockdown', { blend: 3 });
        enemy.base = act.kind;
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
      if (enemy.removed || e.victim !== f) return;
      const w = (e.attacker && e.attacker.act && e.attacker.act.weapon) || null;
      const fire = e.rowName === 'flameSweep' || (e.row && e.row.type === 'fire') || (w && w.class === 'torch');
      if (fire && f.alive) {
        const ax = e.attacker ? e.attacker.actor.x : f.actor.x;
        const az = e.attacker ? e.attacker.actor.z : f.actor.z;
        shy(ax, az, e.frame, FIRE.hitFlee, 'hit');
      } else if (f.alive && !e.lethal && rnd() < 0.5) cue('yelp', e.frame);
    });
    // a decoy stone near a HUNTING hound: a moment's distraction (the unaware ones: the brain's lure)
    bus.on('combat:noise', (e) => {
      if (enemy.removed || !f.alive || brain.state !== 'combat') return;
      if (Math.hypot(e.x - f.actor.x, e.z - f.actor.z) > (e.r ?? 0)) return;
      const frame = e.frame ?? env.frame ?? 0;
      S.distractUntil = frame + HOUND_AI.distract;
      S.distractAt = { x: e.x, z: e.z };
      S.distracts++;
      dropToken(true, frame);
      cue('bark', frame);
    });
    // its band's shout (src/actors/brigand/band.js 'brigand:alarm'): the hounds of the band hunt too
    bus.on('brigand:alarm', (e) => {
      if (enemy.removed || !f.alive || !band || e.band !== band) return;
      if (Math.hypot(e.x - f.actor.x, e.z - f.actor.z) > HOUND_AI.bandAlarmR) return;
      if (brain.state === 'idle' || brain.state === 'investigate' || brain.state === 'return') joinHunt(e.frame ?? env.frame ?? 0);
    });
  }

  // the brain's alert: its own notice → the bark; a group alarm (alertAround, a pack mate) → straight into the hunt
  brain.alert = (frame, fromGroup = false) => {
    if (!f.alive) return;
    if (!(brain.state === 'idle' || brain.state === 'investigate' || brain.state === 'return')) return;
    if (fromGroup) joinHunt(frame);
    else startBark(frame);
  };
  function joinHunt(frame) {
    brain.lure = null;
    brain.state = 'combat';
    brain.lastSeen = frame;
    f.unaware = false;
    S.sensedAt = frame;
    S.trackI = -1;
    S.joins++;
  }

  // ---------------------------------------------------------------------------------------------- moves
  function begin(name, frame) {
    const row = def.attacks[name];
    const h = brain.target;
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
    if (name === 'leap') {
      S.leaps++;
      S.leapAt = frame;
      if (anim) anim.ctl.crouch = row.crouch;
    } else {
      S.bites++;
      if (anim) anim.ctl.crouch = row.crouch || 0;
    }
    cue('growl', frame);
    return true;
  }
  brain.attack = (name, frame) => begin(name, frame);
  brain.force = (name) => {
    if (brain.state !== 'combat') joinHunt(env.frame ?? 0);
    S.forced = name;
    return true;
  };
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !S.moveRow) return;
    const row = S.moveRow;
    if (row.crouchFrames && !S.clipSwitched && a.t >= row.clip.from) {
      S.clipSwitched = true;
      if (anim) {
        anim.ctl.crouch = 0.3;
        anim.play(row.clip.name, { blend: 3, warp: row.clip.warp });
      }
    }
    if (a.t >= a.S && !S.bitCue) {
      S.bitCue = true;
      cue('bite', frame);
    }
    if (a.t === a.S + a.A && anim) anim.ctl.crouch = 0;
  }
  function retreatFrom(h, frame, frames = def.retreat.frames) {
    const dx = f.actor.x - h.actor.x;
    const dz = f.actor.z - h.actor.z;
    const l = Math.hypot(dx, dz) || 1;
    const sw = (rnd() - 0.5) * 0.9;
    const c = Math.cos(sw);
    const s = Math.sin(sw);
    const ux = (dx / l) * c - (dz / l) * s;
    const uz = (dx / l) * s + (dz / l) * c;
    const dist = range(def.retreat.dist[0], def.retreat.dist[1]);
    // (W-66: only on land — a point in the water is turned round the hero to dry ground)
    dm.goal(h.actor.x + ux * dist, h.actor.z + uz * dist, h.actor.x, h.actor.z, GOAL);
    S.retreat = { x: GOAL.x, z: GOAL.z, until: frame + frames, why: 'move' };
    S.retreats++;
  }
  /** W-66: the torch face on — to the near flank just outside the flame's front, at the torch's reach (on land). */
  function torchSidestep(h, frame) {
    const left = (f.actor.x - h.actor.x) * Math.cos(h.actor.yaw) - (f.actor.z - h.actor.z) * Math.sin(h.actor.yaw) >= 0 ? 1 : -1;
    const a = h.actor.yaw + left * (FIRE.torchFrontDeg + HOUND_AI.torchSideDeg) * D2R;
    const r = FIRE.torchKeep + 0.5;
    dm.goal(h.actor.x + Math.sin(a) * r, h.actor.z + Math.cos(a) * r, h.actor.x, h.actor.z, GOAL);
    S.retreat = { x: GOAL.x, z: GOAL.z, until: frame + 40, why: 'torch' };
    S.retreats++;
  }
  function dropToken(release = false, frame = 0) {
    if (!brain.token) return;
    if (release) env.tokens.release(enemy, frame);
    else env.tokens.drop(enemy);
    brain.token = false;
    S.tokenAt = -1;
    S.plan = null;
  }

  // ---------------------------------------------------------------------------------------------- the senses
  const wet = (x, z) => typeof ctx?.waterAt === 'function' && !!ctx.waterAt(x, z);
  function windNow() {
    const w = enemy.opts?.wind || (typeof ctx?.wind === 'function' ? ctx.wind() : null) || def.wind;
    return w;
  }
  /** How it perceives the hero now: 'sight' · 'smell' · 'hear' · null. */
  function perceive(h) {
    const d = brain.dist;
    const fr = env.frame ?? 0;
    const Mo = h.mods;
    const bk = Mo ? Mo.beastSightMul : 1;
    const crouchSight = h.crouching ? SEN.crouchSight * (Mo ? Mo.crouchSightMul : 1) : 1;
    const sightR = SEN.sight * bk * (Mo ? Mo.sightMul : 1) * crouchSight;
    if (brain.seen && d <= sightR && Math.abs(brain.angle) <= SEN.sightHalfDeg * D2R) return 'sight';
    // the scent: the cover does not hide it — only the smoke, water and the scent salve
    if (!h.inSmoke && d > 1e-3 && !wet(h.actor.x, h.actor.z)) {
      const w = windNow();
      const wl = Math.hypot(w.x, w.z) || 1;
      const up = ((f.actor.x - h.actor.x) * w.x + (f.actor.z - h.actor.z) * w.z) / (d * wl) >= Math.cos(SEN.smellDeg * D2R);
      const salve = h.scent && h.scent.until > fr ? h.scent.beast : 1;
      if (d <= (up ? SEN.smell : SEN.smellDown) * bk * salve) return 'smell';
    }
    const k = (h.crouching ? SEN.crouch * (Mo ? Mo.hearMul : 1) : 1) * bk * (h.noiseMul ?? 1); // (W-42: the rain × 0.8)
    if (h.act.kind === 'attack' && !(h.act.row && h.act.row.throw) && d <= SEN.hearCombat * k) return 'hear';
    if (h.sprintFrames > 0 && !(h.silentUntil > fr) && d <= SEN.hearSprint * k) return 'hear';
    if (h.speed > 0.1 && d <= SEN.hearWalk * k * (Mo ? 1 + Mo.stepNoisePct / 100 : 1)) return 'hear';
    return null;
  }

  /** The heroes' trails: a footprint every `crumbEvery` frames when he moved `crumbGap` m (none in water). */
  function layTrails(frame) {
    for (const h of env.heroes()) {
      let T = TRAILS.get(h);
      if (!T) {
        T = { frame: -1, last: -1e9, list: [], broken: 0 };
        TRAILS.set(h, T);
      }
      if (T.frame === frame) continue;
      T.frame = frame;
      const L = T.list;
      while (L.length && frame - L[0].f > SEN.trail) L.shift();
      if (frame - T.last < SEN.crumbEvery || !h.alive) continue;
      T.last = frame;
      if (wet(h.actor.x, h.actor.z)) {
        T.broken++;
        continue;
      }
      const p = L[L.length - 1];
      if (p && Math.hypot(p.x - h.actor.x, p.z - h.actor.z) < SEN.crumbGap) continue;
      L.push({ x: h.actor.x, z: h.actor.z, f: frame });
    }
  }
  S.trailOf = (h) => TRAILS.get(h) || null;
  S.layTrails = layTrails; // (QA: lay the footprints while the hound itself stands still)

  // ---------------------------------------------------------------------------------------------- the decision
  function decide(b, frame) {
    const h = b.target;
    if (!f.alive) return;
    layTrails(frame);
    if (anim && env.phys && frame >= (S.pitchAt ?? 0)) {
      S.pitchAt = frame + HOUND_AI.pitchEvery;
      const fx = Math.sin(f.actor.yaw) * 0.6;
      const fz = Math.cos(f.actor.yaw) * 0.6;
      const g1 = env.phys.groundHeight(f.actor.x + fx, f.actor.y + 1.5, f.actor.z + fz);
      const g0 = env.phys.groundHeight(f.actor.x - fx, f.actor.y + 1.5, f.actor.z - fz);
      anim.ctl.pitch = Number.isFinite(g1) && Number.isFinite(g0) ? Math.atan2(g1 - g0, 1.2) : 0;
    }
    if (b.state !== 'combat' && b.token) dropToken();
    switch (b.state) {
      case 'idle':
        idle(frame);
        if (h && !b.passive && notice(h)) startBark(frame);
        break;
      case 'investigate':
        investigate(frame);
        if (h && !b.passive && notice(h)) startBark(frame);
        break;
      case 'alert':
        barkStep(frame);
        break;
      case 'combat':
        hunt(frame);
        break;
      case 'return':
        goHome(frame);
        if (h && !b.passive && notice(h)) startBark(frame);
        break;
      default:
        break;
    }
  }
  function notice(h) {
    // (idle: every 4th step, staggered by the index — the senses are not free)
    if (((env.frame ?? 0) + (enemy.index | 0)) % HOUND_AI.senseEvery !== 0) return false;
    const why = perceive(h);
    if (why) S.noticedBy = why;
    return !!why;
  }

  /** #3 the alarm bark: it stands and bays; at S every enemy within the bark's range is raised. */
  function startBark(frame) {
    brain.lure = null;
    brain.state = 'alert';
    brain.alertUntil = frame + def.bark.S + def.bark.R;
    brain.lastSeen = frame;
    f.unaware = false;
    S.barkAt = frame;
    S.rallied = false;
    S.alarms++;
    S.sensedAt = frame;
    S.trackI = -1;
    cue('bark', frame);
  }
  function barkStep(frame) {
    const h = brain.target;
    if (h) brain.face(h);
    if (anim) anim.ctl.look = h ? wrapAngle(yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw) : 0;
    const k = frame - S.barkAt;
    if (k === 14 || k === 30) cue('bark', frame);
    if (!S.rallied && k >= def.bark.S) {
      S.rallied = true;
      env.alertAround?.(enemy, def.bark.range, frame);
      pack.raise(enemy, frame);
      bus?.emit('hound:bark', { id: enemy.id, frame, x: f.actor.x, z: f.actor.z, r: def.bark.range, band });
    }
    if (frame >= brain.alertUntil) {
      brain.state = 'combat';
      S.barkAt = -1;
    }
  }

  /** At its post: it potters round it (or walks the spawn's patrol beat). */
  function idle(frame) {
    if (anim) {
      anim.ctl.look = 0;
      anim.ctl.crouch = 0;
    }
    if (brain.regenFrom >= 0) {
      if (f.hp >= f.hpMax) brain.regenFrom = -1;
      else f.hp = Math.min(f.hpMax, f.hp + f.hpMax / 180);
    }
    if (brain.passive) return;
    const pts = enemy.opts?.patrol;
    if (pts && pts.length >= 2) {
      if (S.beat >= pts.length) S.beat = 0;
      const p = pts[S.beat];
      const dx = p[0] - f.actor.x;
      const dz = p[1] - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.6) {
        let n = S.beat + S.beatDir;
        if (n < 0 || n >= pts.length) {
          S.beatDir = -S.beatDir;
          n = S.beat + S.beatDir;
        }
        S.beat = n;
      } else steer(dx / d, dz / d, def.move.walk, true);
      return;
    }
    if (anim) anim.ctl.idle = (enemy.index + Math.floor(frame / 800)) % 3 === 0 ? 'wolf_eat' : 'wolf_idle';
    const sp = enemy.spawn;
    if (frame >= S.wanderAt) {
      S.wanderAt = frame + Math.round(range(def.wander.every[0], def.wander.every[1]));
      const a = rnd() * Math.PI * 2;
      const r = rnd() * def.wander.r;
      const wx = sp.x + Math.sin(a) * r;
      const wz = sp.z + Math.cos(a) * r;
      S.wanderTo = dm.wet(wx, wz) ? null : { x: wx, z: wz }; // (W-66: no pottering into the water)
    }
    const t = S.wanderTo || sp;
    const d = Math.hypot(t.x - f.actor.x, t.z - f.actor.z);
    if (d > 0.5) steer((t.x - f.actor.x) / d, (t.z - f.actor.z) / d, def.move.walk * 0.7, true);
  }

  /** The decoy stone (the shared lure): it trots there and sniffs about, still unaware. */
  function investigate(frame) {
    const L = brain.lure;
    if (!L || frame >= L.until) {
      brain.lure = null;
      brain.state = 'return';
      return;
    }
    const dx = L.x - f.actor.x;
    const dz = L.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (L.arrived < 0 && d > LURE.arrive) {
      steer(dx / d, dz / d, 3.4, true);
      return;
    }
    if (L.arrived < 0) {
      L.arrived = frame;
      L.yaw = d > 0.05 ? yawOf(dx, dz) : f.actor.yaw;
      S.sniffs++;
      cue('sniff', frame);
    }
    if (anim) anim.ctl.idle = 'wolf_eat';
    enemy.want.yaw = L.yaw + Math.sin(((frame - L.arrived) / LURE.lookPeriod) * Math.PI * 2) * LURE.look;
    enemy.want.turn = true;
  }

  function goHome(frame) {
    if (anim) {
      anim.ctl.look = 0;
      anim.ctl.crouch = 0;
    }
    const sp = enemy.spawn;
    const dx = sp.x - f.actor.x;
    const dz = sp.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.7) {
      brain.state = 'idle';
      brain.regenFrom = frame;
      pack.calm();
      S.wanderAt = frame + 120;
      S.wanderTo = null;
      enemy.want.yaw = sp.yaw ?? 0;
      enemy.want.turn = true;
      return;
    }
    steer(dx / d, dz / d, def.move.walk * (d > 12 ? 2 : 1), true);
  }

  function giveUp(frame) {
    S.gaveUp++;
    dropToken();
    S.smokeAt = -1;
    S.retreat = null;
    S.flee = null;
    S.tracking = false;
    brain.state = 'return';
    cue('whine', frame);
  }

  const SLOT = { x: 0, z: 0, angle: 0, r: 0 };
  const RO = { r: 4, torch: false };

  function hunt(frame) {
    const h = brain.target;
    if (!h || !h.alive) {
      dropToken();
      brain.state = 'return';
      return;
    }
    const sp = enemy.spawn;
    if (Math.hypot(f.actor.x - sp.x, f.actor.z - sp.z) > def.leash.dist) return giveUp(frame);
    if (anim) anim.ctl.look = wrapAngle(yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw);
    if (!isFree(f)) {
      tickMove(frame);
      return;
    }
    if (S.move) {
      S.move = null;
      S.moveRow = null;
      if (anim) anim.ctl.crouch = 0;
      retreatFrom(h, frame);
    }
    // the senses keep track of him; lost → the trail
    if ((frame + (enemy.index | 0)) % HOUND_AI.senseEvery === 0) {
      const why = perceive(h);
      if (why) {
        S.sensedAt = frame;
        S.lastWhy = why;
        S.trackI = -1;
        brain.lastSeen = frame;
      }
    }
    fireStep(frame);
    if (S.flee) {
      if (frame >= S.flee.until) S.flee = null;
      else return fleeStep(frame);
    }
    if (S.retreat) {
      const r = S.retreat;
      const d = Math.hypot(r.x - f.actor.x, r.z - f.actor.z);
      if (frame >= r.until || d < 0.8) S.retreat = null;
      else return steer((r.x - f.actor.x) / d, (r.z - f.actor.z) / d, def.retreat.speed, true);
    }
    if (S.forced) {
      const name = S.forced;
      S.forced = null;
      if (begin(name, frame)) return;
    }
    // the decoy stone: a moment's distraction
    if (frame < S.distractUntil && S.distractAt) {
      dropToken();
      enemy.want.yaw = yawOf(S.distractAt.x - f.actor.x, S.distractAt.z - f.actor.z);
      enemy.want.turn = true;
      return;
    }
    // the smoke: lost in the cloud
    if (!brain.seen && h.inSmoke) {
      dropToken();
      if (S.smokeAt < 0) {
        S.smokeAt = frame;
        S.smokeLost++;
        cue('sneeze', frame);
      }
      brain.face(h);
      if (frame - S.smokeAt > HOUND_AI.smokeGiveUp) giveUp(frame);
      return;
    }
    S.smokeAt = -1;
    if (frame - S.sensedAt > SEN.trail) return giveUp(frame);
    if (frame - S.sensedAt > HOUND_AI.freshSense) {
      dropToken();
      return track(frame, h);
    }
    S.tracking = false;
    const campfire = campfireNear(h.actor.x, h.actor.z, FIRE.campfireR + 0.5);
    const down = h.act.kind === 'stagger' && (h.act.reaction === 'knockdown' || h.act.reaction === 'launch') && h.act.t < (h.act.rcAt ?? 40);
    const torch = torchInHand(h);
    if (campfire) S.campfireHolds++;
    if (down) S.downHolds++;
    if (campfire || down || brain.passive) {
      dropToken();
      return ring(frame, h, torch);
    }
    const token = brain.token || brain.request(frame);
    if (token) {
      if (S.tokenAt < 0) S.tokenAt = frame;
      if (frame - S.tokenAt > HOUND_AI.tokenHold) {
        dropToken(true, frame);
        return ring(frame, h, torch);
      }
      return press(frame, h, torch);
    }
    S.tokenAt = -1;
    S.plan = null;
    ring(frame, h, torch);
  }

  /** Lost from its senses: nose down along the hero's footprints laid since it last sensed him. */
  function track(frame, h) {
    S.tracking = true;
    S.trackSteps++;
    const T = TRAILS.get(h);
    const L = T ? T.list : null;
    if (anim) {
      anim.ctl.crouch = 0.3;
      anim.ctl.look = 0;
    }
    if (!L || !L.length) return sniffHere(frame);
    if (S.trackI < 0 || S.trackI >= L.length || L[S.trackI].f < S.sensedAt - 120) {
      // the first footprint since it last sensed him, the nearest of those to it
      let bi = -1;
      let bd = Infinity;
      for (let i = 0; i < L.length; i++) {
        if (L[i].f < S.sensedAt - 120) continue;
        const d = Math.hypot(L[i].x - f.actor.x, L[i].z - f.actor.z);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      if (bi < 0) return sniffHere(frame);
      S.trackI = bi;
    }
    let c = L[S.trackI];
    let d = Math.hypot(c.x - f.actor.x, c.z - f.actor.z);
    while (d < HOUND_AI.crumbReach && S.trackI < L.length - 1) {
      S.trackI++;
      c = L[S.trackI];
      d = Math.hypot(c.x - f.actor.x, c.z - f.actor.z);
    }
    if (d < HOUND_AI.crumbReach) return sniffHere(frame); // the trail ends here (water, or he stood still out of reach)
    steer((c.x - f.actor.x) / d, (c.z - f.actor.z) / d, def.move.combat * HOUND_AI.trackSpeed, true);
  }
  function sniffHere(frame) {
    if (S.trackI !== -2) {
      S.trackI = -2;
      S.trailLost++;
      cue('sniff', frame);
    }
    enemy.want.yaw = f.actor.yaw + 0.04;
    enemy.want.turn = true;
  }

  /** With a token: the leaping bite from its band, else in to his flank and bite. */
  function press(frame, h, torch) {
    const d = brain.dist;
    const r = (h.radius ?? 0.35) + HOUND_AI.attackSlack;
    const torchBlocks = torch && inFrontOf(h, f.actor.x, f.actor.z, FIRE.torchFrontDeg);
    const L = def.attacks.leap;
    if (!S.plan) {
      const canLeap = L && d >= L.minRange && d <= L.range + HOUND_AI.leapReach && frame - S.leapAt >= (L.cooldown ?? 0) && !torchBlocks;
      S.plan = canLeap && rnd() < HOUND_AI.leapChance ? 'leap' : 'bite';
      const left = (f.actor.x - h.actor.x) * Math.cos(h.actor.yaw) - (f.actor.z - h.actor.z) * Math.sin(h.actor.yaw);
      S.side = left >= 0 ? 1 : -1;
    }
    if (S.plan === 'leap') {
      if (torchBlocks || d > L.range + HOUND_AI.leapReach + 1 || d < L.minRange - 0.5) S.plan = 'bite';
      else if (d > L.range - 0.2) return steer((h.actor.x - f.actor.x) / d, (h.actor.z - f.actor.z) / d, def.move.combat * 1.4, true);
      else {
        brain.face(h);
        if (Math.abs(brain.angle) <= 18 * D2R) begin('leap', frame);
        return;
      }
    }
    const B = def.attacks.bite;
    if (d <= B.reach + r && !torchBlocks) {
      brain.face(h);
      if (Math.abs(brain.angle) <= 30 * D2R) begin('bite', frame);
      return;
    }
    // in to the flank point (round a torch's front)
    const sx = Math.cos(h.actor.yaw) * S.side;
    const sz = -Math.sin(h.actor.yaw) * S.side;
    let tx = d > 2.2 || torchBlocks ? h.actor.x + sx * (torchBlocks ? FIRE.torchKeep * 0.6 : HOUND_AI.approachSide) : h.actor.x;
    let tz = d > 2.2 || torchBlocks ? h.actor.z + sz * (torchBlocks ? FIRE.torchKeep * 0.6 : HOUND_AI.approachSide) : h.actor.z;
    if (tx !== h.actor.x || tz !== h.actor.z) {
      // (W-66: a flank point in the water → the dry side)
      dm.goal(tx, tz, h.actor.x, h.actor.z, GOAL);
      tx = GOAL.x;
      tz = GOAL.z;
    }
    const dd = Math.hypot(tx - f.actor.x, tz - f.actor.z) || 1;
    const v = d > 6 ? def.move.charge : def.move.combat * 1.4;
    steer((tx - f.actor.x) / dd, (tz - f.actor.z) / dd, v, true);
  }

  /**
   * Without a token: its slot on the hounds' ring round the hero (pushed out of a campfire's ring, off the water), a
   * growl now and then. W-66: a hero who comes closer than the ring is not backed away from — the slot's outward pull is
   * cut (it circles him and holds its ground), it feints at him, and near its slot it shuffles facing him.
   */
  function ring(frame, h, torch) {
    RO.r = torch ? def.ring.torchR : def.ring.r;
    RO.torch = torch;
    pack.slot(enemy, h, frame, RO, SLOT);
    dm.goal(SLOT.x, SLOT.z, h.actor.x, h.actor.z, GOAL);
    let tx = GOAL.x;
    let tz = GOAL.z;
    const cf = campfireNear(tx, tz, FIRE.campfireR);
    if (cf) {
      const dx = tx - cf.x;
      const dz = tz - cf.z;
      const l = Math.hypot(dx, dz) || 1;
      tx = cf.x + (dx / l) * (FIRE.campfireR + 0.8);
      tz = cf.z + (dz / l) * (FIRE.campfireR + 0.8);
    }
    const cf2 = campfireNear(f.actor.x, f.actor.z, FIRE.campfireR + 3) || cf;
    if (cf2 && fireDetour(cf2, tx, tz)) return;
    let dx = tx - f.actor.x;
    let dz = tz - f.actor.z;
    // W-66: a slot beyond the hero — round him, not through him (it pushed him along)
    if (roundHero(f.actor.x, f.actor.z, tx, tz, h.actor.x, h.actor.z, HOUND_AI.roundR, RD)) {
      const L = Math.hypot(dx, dz);
      dx = RD.x * L;
      dz = RD.z * L;
    }
    // W-66: it holds its ground — the hero inside the ring: no step away from him, only round him
    const hd = brain.dist;
    if (!cf && hd > 1e-3 && hd < RO.r - HOUND_AI.holdIn) {
      const rx = (f.actor.x - h.actor.x) / hd;
      const rz = (f.actor.z - h.actor.z) / hd;
      const out = dx * rx + dz * rz;
      if (out > 0) {
        dx -= rx * out;
        dz -= rz * out;
        S.holds++;
      }
    }
    const d = Math.hypot(dx, dz);
    if (d > HOUND_AI.slotSlack) {
      if (d < HOUND_AI.shuffleR) steer(dx / d, dz / d, Math.min(HOUND_AI.faceFrom - 0.1, d), false);
      else steer(dx / d, dz / d, d > 3 ? def.ring.trot * 1.4 : def.ring.trot * Math.min(1, d / 1.5 + 0.3), true);
    } else brain.face(h);
    // the feint: a hero close to a token-less hound — a growl, a crouch as if to spring (it does not run)
    if (anim && S.feintUntil >= 0 && frame >= S.feintUntil) {
      anim.ctl.crouch = 0;
      S.feintUntil = -1;
    }
    if (hd <= HOUND_AI.feintR && frame >= S.feintAt && !(torch && inFrontOf(h, f.actor.x, f.actor.z, FIRE.torchFrontDeg))) {
      S.feintAt = frame + Math.round(range(HOUND_AI.feintEvery[0], HOUND_AI.feintEvery[1]));
      S.feintUntil = frame + HOUND_AI.feintFrames;
      S.feints++;
      if (anim) anim.ctl.crouch = 0.5;
      cue('growl', frame);
      S.growlAt = Math.max(S.growlAt, frame + 60);
    }
    if (frame >= S.growlAt) {
      S.growlAt = frame + Math.round(range(HOUND_AI.growlEvery[0], HOUND_AI.growlEvery[1]));
      cue(rnd() < 0.5 ? 'growl' : 'bark', frame);
    }
  }

  /**
   * A campfire's ring in the way (as the wolves'): inside it → straight out; the straight line to (tx, tz) cutting
   * through it → round it along the ring, on the target's side. true when it steered.
   */
  function fireDetour(cf, tx, tz) {
    const R = FIRE.campfireR;
    const ox = f.actor.x - cf.x;
    const oz = f.actor.z - cf.z;
    const od = Math.hypot(ox, oz) || 1e-6;
    if (od < R + 0.2) {
      steer(ox / od, oz / od, def.ring.trot * 1.4, true);
      return true;
    }
    const sx = tx - f.actor.x;
    const sz = tz - f.actor.z;
    const sl2 = sx * sx + sz * sz;
    if (sl2 < 1e-6) return false;
    const u = Math.max(0, Math.min(1, -(ox * sx + oz * sz) / sl2));
    if (Math.hypot(ox + sx * u, oz + sz * u) >= R + 0.3) return false;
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
    steer(mx / ml, mz / ml, def.ring.trot * 1.3, true);
    return true;
  }

  function fleeStep(frame) {
    const fl = S.flee;
    const dx = f.actor.x - fl.x;
    const dz = f.actor.z - fl.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    if (anim) anim.ctl.crouch = 0.4;
    if (d < FIRE.fleeTo) steer(dx / d, dz / d, HOUND_AI.fleeSpeed, true);
    else {
      enemy.want.yaw = yawOf(-dx, -dz);
      enemy.want.turn = true;
      if (frame >= S.growlAt) {
        S.growlAt = frame + 120;
        cue('growl', frame);
      }
    }
  }

  function steer(dx, dz, v, faceWay) {
    const w = enemy.want;
    w.vx = dx * v;
    w.vz = dz * v;
    if (faceWay && v > HOUND_AI.faceFrom) {
      w.yaw = yawOf(dx, dz);
      w.turn = true;
    } else if (brain.target) brain.face(brain.target);
  }

  // ---------------------------------------------------------------------------------------------- the step wrapper
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    // the body sinks into the grass before it is taken away
    if (!f.alive && anim && S.deadAt >= 0) {
      const t = frame - S.deadAt;
      const from = (def.death?.despawn ?? 360) - (def.death?.sink ?? 90);
      if (t > from) anim.ctl.sink = Math.min(0.6, ((t - from) / (def.death?.sink ?? 90)) * 0.6);
    }
  };
  if (anim) {
    anim.onEvent = (e) => {
      if (e.type === 'foot' && bus) bus.emit('wolf:foot', { id: enemy.id, foot: e.foot, x: f.actor.x, z: f.actor.z, speed: enemy.want.speed });
    };
  }
  return brain;
}
