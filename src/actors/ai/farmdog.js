// Farmer Maggot's dogs — the AI (W-41a; TERV-2 5.1 Ú-1; FR I/4). Data: src/data/enemies/farmdog.js; the farm (boundary,
// gate, provocation, the escort script): src/actors/farmdog/farm.js; the model: assets/characters/farmdog.glb on the
// wolf's quadruped animator (src/actors/wolf/animator.js — the same "wolf52" rig and clips).
//
// A NON-LETHAL guard on the shared brain (brain.js: the target, the line of sight incl. the smoke and the cover, the
// tokens, the lure) with its own decision:
//   guard      by day it potters round its post in the yard, at night it lies by its night post (the barn); a hero it
//              notices but who does nothing wrong is only watched (faced, a low growl at night)
//   senses     smell 18 m upwind / 6 m otherwise (the farm's wind), hearing (walk 6, sprint 12, a fight 12 m; crouched ×
//              0.35), sight 12 m / 110° (crouched × 0.6 × the gear's crouchSightMul); KO-12 beastSightMul, the scent
//              salve; a hero in cover is smelt at half the range; inside a smoke cloud he has no scent and no sight line
//   alarm      a dog that perceives a hero the farm is hostile to (theft, the barn at night, a blow inside, a hit dog)
//              stands and BARKS (#1: 20 / 30 f): every dog within 25 m joins the chase, the farmer is called
//   chase      with a token (2 per farm) it runs in: the JUMP (#3, 1.8–3.4 m: a knockdown, 0 damage, the hero down for
//              120 f) or the BITE at the legs (#2: 12 + the walk slowed 40 % for 1 s), then a short hop back; without a
//              token it HERDS: a slot on the hero's farm-inner side, barking — the way out is open
//   boundary   it never follows past the farm's boundary (+ 1.5 m): it stops at the line and barks; the hero outside
//              for 4 s → herded off, back to the posts
//   pin        a hero thrown down by a dog: the dogs run to him and hold him (#4: 20 f); two holding → the ESCORT
//              (farm.js: the fade, the hero at the gate, the mushrooms lost, the dogs sitting at the gate)
//   floor      its rows' damage is capped at the moment of the hit so that the hero keeps ≥ 1 HP (the getter below)
//   beaten     it has infiniteHp: at "0 HP" it does not die — it whines away to the farmer for 60 s (farm:dogBeaten)
//   stealth    the decoy stone: an unaware dog trots to the noise and sniffs about (the shared lure, 6 s); a chasing
//              dog within the noise's reach is distracted for 45 f (looks, barks once). The smoke: the chasing dog
//              loses him in the cloud, stops, sneezes, and gives up after 4 s
// Cues: 'farmdog:cue' { id, cue, frame, x, y, z } (+ the wolf sound bank pitched up: a placeholder bark).
//   W-66      the movement goes through the dogs' ground filter (src/actors/wolf/dogmove.js: no heading into water or a
//             collider, out of the water, turn first then go); the goal points (the herding slot, the hop back, the
//             wander) are moved off the water; a hero who walks at a herding dog is not backed away from (the slot's
//             outward pull is cut — it holds its ground and barks), near its slot it shuffles facing him, and a slot
//             beyond him is reached round him (not by shoving through him).
// QA / debug: brain.farmdog (the state), brain.farm, brain.passive (no own decisions), brain.force(move),
// brain.dogMove (the ground filter's stats).
import { isFree, startAttack, wrapAngle, yawOf } from '../../combat/actions.js';
import { LURE } from '../../data/skills/stealth.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { joinFarm } from '../farmdog/farm.js';
import { createWolfAnimator, createWolfClips } from '../wolf/animator.js';
import { createBrain } from './brain.js';
import { createDogMove, roundHero } from '../wolf/dogmove.js';

const D2R = Math.PI / 180;

/** AI-only numbers (frames at 60 Hz, metres, m/s). */
export const DOG_AI = Object.freeze({
  slotSlack: 0.6,
  tokenHold: 200,
  attackSlack: 0.25,
  jumpChance: 0.5,
  faceFrom: 1.1,
  pitchEvery: 4,
  senseEvery: 4, //       the chase re-checks its senses this often (smell / hearing)
  lose: 360, //           frames without sensing him in a chase → it gives up
  distract: 45, //        a decoy stone landing near a chasing dog
  smokeGiveUp: 240, //    lost in the smoke this long → back to the post
  sit: Object.freeze({ pitch: 0.36, crouch: 0.6 }), // the sitting pose (procedural: the root tipped up, the body down)
  investigateSpeed: 3.2,
  holdIn: 0.4, //         W-66: the hero closer than the herding radius − this → no outward pull
  shuffleR: 1.6, //       W-66: its slot within this → a shuffle facing the hero
  roundR: 1.8, //         W-66: a slot whose straight line passes this close to the hero is reached round him
  eyeshine: 1.6,
  scales: Object.freeze([1.0, 0.95, 1.05]), // Grip, Fang, Wolf: a little difference
});

/** The cue sounds: none of its own (W-44b) — src/audio/director.js plays the recorded barks of the Shire bank on the cue. */
const SOUND = Object.freeze({});

/** The bite slows per hero: { until, factor, frame }. */
const SLOW = new WeakMap();

export function createAnimator(ctx, character, def, actor) {
  const s = def.scale ?? 1;
  if (s !== 1 && character.root && character.root.scale) character.root.scale.setScalar(s);
  return createWolfAnimator(character, actor, createWolfClips(ctx), { scale: s });
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const SEN = def.senses;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const rnd = () => (enemy.rng ? enemy.rng.next() : env.rng ? env.rng.next() : 0.5);
  const range = (lo, hi) => lo + (hi - lo) * rnd();

  const farm = joinFarm(enemy);
  const idx = farm.dogs.indexOf(enemy);
  enemy.dogName = def.names ? def.names[idx % def.names.length] : null;
  const scale = (def.scale ?? 1) * DOG_AI.scales[idx % DOG_AI.scales.length];
  if (enemy.character?.root?.scale) enemy.character.root.scale.setScalar(scale);

  // non-lethal both ways: it is never killed (0 HP → beaten), its blows never take the hero below 1 HP
  f.infiniteHp = true;
  const S = {
    mode: 'guard', //    guard · escort · gate · beaten
    move: null,
    moveRow: null,
    plan: null,
    jumpAt: -1e9,
    clipSwitched: false,
    retreat: null,
    barkAt: -1,
    rallied: false,
    herdBarkAt: 0,
    distractUntil: -1,
    distractAt: null,
    smokeAt: -1,
    sensedAt: -1e9,
    lastSense: null,
    pinAt: -1,
    pinned: false,
    gateUntil: -1,
    beatenUntil: -1,
    wanderAt: 0,
    wanderTo: null,
    watching: false,
    tokenAt: -1,
    victim: null,
    pitchAt: 0,
    // stats (QA)
    barks: 0,
    alarms: 0,
    bites: 0,
    jumps: 0,
    pins: 0,
    herdSteps: 0,
    boundaryHolds: 0,
    distracts: 0,
    sniffs: 0,
    smokeLost: 0,
    gaveUp: 0,
    beatenN: 0,
    knockdowns: 0,
    hpFloored: 0,
    cueCount: 0,
    lastCue: null,
    noticed: null,
  };

  // the per-dog attack rows: the damage is read at the moment of the hit (resolve.js `row.dmg`) and capped so that
  // the victim keeps ≥ 1 HP (absorption only lowers it further; the difficulty / frozen multipliers are divided out)
  const ROWS = {};
  for (const [name, base] of Object.entries(def.attacks)) {
    const r = { ...base };
    Object.defineProperty(r, 'dmg', {
      enumerable: true,
      get() {
        const v = S.victim || brain.target;
        if (!v || !(base.dmg > 0)) return base.dmg;
        const k = Math.max(1e-3, (v.difficulty?.taken ?? 1) * (v.takenMul ?? 1));
        const room = Math.max(0, (v.hp - 1.001) / k);
        if (room < base.dmg) S.hpFloored++;
        return Math.min(base.dmg, room);
      },
    });
    ROWS[name] = r;
  }

  // the long hurtbox, the lock point at the body's centre, the eyeshine (stylized disc)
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
  if (eyes && enemy.material?.userData.character?.setEyeShine) enemy.material.userData.character.setEyeShine(DOG_AI.eyeshine, eyes[0]);

  const brain = createBrain(enemy, env, { decide, kind: 'melee', lure: true, onHit });
  brain.farmdog = S;
  // W-66: the dogs' ground filter after every decision (water, colliders, the gait)
  const dm = createDogMove(enemy, env, { walkMesh: true }); // (W-70: a bridge ramp / W-69 arched deck is ground, not a wall)
  brain.dogMove = dm;
  const step0 = brain.step;
  brain.step = (frame) => {
    step0(frame);
    if (S.mode !== 'gate') dm.filter(frame);
  };
  const GOAL = { x: 0, z: 0 };
  const RD = { x: 0, z: 0 };
  brain.farm = farm;
  brain.passive = false;
  S.onEscort = onEscort;
  S.perceive = perceive; // (QA: the senses matrix)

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
        .catch((err) => console.warn('farmdog: sound bank not loaded', err));
    }
  }
  function cue(name, frame) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 0.6;
    CUE.z = f.actor.z;
    S.cueCount++;
    S.lastCue = name;
    if (name === 'bark') S.barks++;
    if (bus) bus.emit('farmdog:cue', CUE);
    const s = SOUND[name];
    if (!s || !snd) return;
    try {
      snd.play(s[0], CUE.x, CUE.y, CUE.z, s[1], s[2], 0, s[3]);
    } catch {
      // the bank may not be decoded yet: silent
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
      case 'idle':
        if (anim) anim.ctl.crouch = 0;
        break;
      default:
        break;
    }
    onAction0(fi, act);
  };

  /** brain.onHit's hook: a hit dog barks the alarm (the brain already woke it) and the farm turns on the striker. */
  function onHit(b, e) {
    if (e.victim !== f || S.mode === 'beaten') return;
    const frame = e.frame ?? env.frame ?? 0;
    const A = e.attacker;
    if (A && A.team === 'player') farm.provoke('attack', A, frame);
    if (b.state === 'alert' && S.barkAt < 0) startBark(frame);
  }

  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed) return;
      if (e.victim === f) {
        // beaten: the infiniteHp caught the blow that took it to 0 (the HP is full again after a damaging blow)
        if (S.mode !== 'beaten' && (e.damage ?? 0) > 0 && f.hp >= f.hpMax - 1e-6) beaten(e);
        else if (S.mode !== 'beaten' && rnd() < 0.5) cue('yelp', e.frame);
        return;
      }
      if (e.attacker !== f || !e.victim || e.victim.team !== 'player') return;
      const row = e.row || ROWS[e.rowName];
      if (!row || e.guard) return;
      if (row.slow) slowHero(e.victim, row.slow, e.frame);
      // the knockdown: the hero kept down `row.down` frames (no roll-out before) — the pin's window
      if (e.reaction === 'knockdown' && row.down) {
        const a = e.victim.act;
        if (a && a.kind === 'stagger') {
          a.rcAt = Math.max(a.rcAt ?? 0, row.down);
          farm.down = { hero: e.victim, start: a.start, frame: e.frame, by: enemy.id };
          S.knockdowns++;
        }
      }
    });
    // a decoy stone near a CHASING dog: a moment's distraction (the unaware ones: the brain's lure)
    bus.on('combat:noise', (e) => {
      if (enemy.removed || S.mode !== 'guard' || brain.state !== 'combat') return;
      if (Math.hypot(e.x - f.actor.x, e.z - f.actor.z) > (e.r ?? 0)) return;
      const frame = e.frame ?? env.frame ?? 0;
      S.distractUntil = frame + DOG_AI.distract;
      S.distractAt = { x: e.x, z: e.z };
      S.distracts++;
      dropToken(true, frame);
      cue('bark', frame);
    });
  }
  function slowHero(v, sl, frame) {
    const cur = SLOW.get(v);
    const until = frame + sl.frames;
    if (!cur || cur.until < until) SLOW.set(v, { until, factor: Math.min(sl.factor, cur && cur.until > frame ? cur.factor : 1), frame: -1 });
    bus?.emit('combat:status', { frame, id: v.id, player: v.player, kind: 'slow', amount: sl.factor, frames: sl.frames, source: enemy.id });
  }

  function beaten(e) {
    const frame = e.frame ?? env.frame ?? 0;
    S.mode = 'beaten';
    S.beatenN++;
    S.beatenUntil = frame + def.beaten.away;
    S.move = null;
    S.pinned = false;
    S.pinAt = -1;
    dropToken();
    brain.state = 'return';
    cue('whine', frame);
    farm.beaten(enemy, e.attacker || null, frame);
  }

  // ---------------------------------------------------------------------------------------------- moves
  function begin(name, frame) {
    const row = ROWS[name];
    const h = brain.target;
    if (!row || !isFree(f) || !h) return false;
    f.aiTarget = h;
    S.victim = h;
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = name;
    S.moveRow = row;
    S.plan = null;
    S.bitCue = false;
    if (name === 'jump') {
      S.jumps++;
      S.jumpAt = frame;
      if (anim) anim.ctl.crouch = row.crouch;
      cue('growl', frame);
    } else {
      S.bites++;
      if (anim) anim.ctl.crouch = row.crouch || 0;
      cue('growl', frame);
    }
    return true;
  }
  brain.attack = (name, frame) => begin(name, frame);
  brain.force = (name) => {
    if (brain.state !== 'combat') brain.state = 'combat';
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
      cue(row === ROWS.jump ? 'bark' : 'bite', frame);
    }
    if (a.t === a.S + a.A && anim) anim.ctl.crouch = 0;
  }

  function retreatFrom(h, frame) {
    const dx = f.actor.x - h.actor.x;
    const dz = f.actor.z - h.actor.z;
    const l = Math.hypot(dx, dz) || 1;
    const sw = (rnd() - 0.5) * 1.0;
    const c = Math.cos(sw);
    const s = Math.sin(sw);
    const ux = (dx / l) * c - (dz / l) * s;
    const uz = (dx / l) * s + (dz / l) * c;
    const dist = range(def.retreat.dist[0], def.retreat.dist[1]);
    dm.goal(h.actor.x + ux * dist, h.actor.z + uz * dist, h.actor.x, h.actor.z, GOAL); // (W-66: only on land)
    S.retreat = { x: GOAL.x, z: GOAL.z, until: frame + def.retreat.frames };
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
  const windOf = () => farm.wind || def.wind;
  /** How it perceives the hero now: 'sight' · 'smell' · 'hear' · null. */
  function perceive(h) {
    const d = brain.dist;
    const fr = env.frame ?? 0;
    const Mo = h.mods;
    const bk = Mo ? Mo.beastSightMul : 1;
    const crouchSight = h.crouching ? SEN.crouchSight * (Mo ? Mo.crouchSightMul : 1) : 1;
    const sightR = SEN.sight * bk * (Mo ? Mo.sightMul : 1) * crouchSight;
    if (brain.seen && d <= sightR && Math.abs(brain.angle) <= SEN.sightHalfDeg * D2R) return 'sight';
    if (!h.inSmoke && d > 1e-3) {
      const w = windOf();
      const wl = Math.hypot(w.x, w.z) || 1;
      // the scent comes down the wind: from the hero to the dog when (dog − hero) points along the wind
      const up = ((f.actor.x - h.actor.x) * w.x + (f.actor.z - h.actor.z) * w.z) / (d * wl) >= 0.5;
      const salve = h.scent && h.scent.until > fr ? h.scent.beast : 1;
      const r = (up ? SEN.smell : SEN.smellDown) * bk * salve * (h.hidden ? SEN.hiddenSmell : 1);
      if (d <= r) return 'smell';
    }
    const k = (h.crouching ? SEN.crouch * (Mo ? Mo.hearMul : 1) : 1) * bk * (h.noiseMul ?? 1); // (W-42: the rain × 0.8)
    if (h.act.kind === 'attack' && !(h.act.row && h.act.row.throw) && d <= SEN.hearCombat * k) return 'hear';
    if (h.sprintFrames > 0 && !(h.silentUntil > fr) && d <= SEN.hearSprint * k) return 'hear';
    if (h.speed > 0.1 && d <= SEN.hearWalk * k * (Mo ? 1 + Mo.stepNoisePct / 100 : 1)) return 'hear';
    return null;
  }

  // ---------------------------------------------------------------------------------------------- the decision
  function decide(b, frame) {
    const h = b.target;
    farm.step(frame, h);
    if (!f.alive) return;
    if (anim && env.phys && frame >= S.pitchAt && S.mode !== 'gate') {
      S.pitchAt = frame + DOG_AI.pitchEvery;
      const fx = Math.sin(f.actor.yaw) * 0.55;
      const fz = Math.cos(f.actor.yaw) * 0.55;
      const g1 = env.phys.groundHeight(f.actor.x + fx, f.actor.y + 1.5, f.actor.z + fz);
      const g0 = env.phys.groundHeight(f.actor.x - fx, f.actor.y + 1.5, f.actor.z - fz);
      anim.ctl.pitch = Number.isFinite(g1) && Number.isFinite(g0) ? Math.atan2(g1 - g0, 1.1) : 0;
    }
    if (S.mode === 'escort') return escortHold(frame, h);
    if (S.mode === 'gate') return gateStep(frame);
    if (S.mode === 'beaten') return beatenStep(frame);
    if (b.state !== 'combat' && b.token) dropToken();
    const hostile = !!h && farm.hostileTo(h);
    switch (b.state) {
      case 'idle':
        guardIdle(frame, h);
        if (h && !b.passive) {
          const why = perceive(h);
          S.watching = !!why;
          if (why) S.noticed = why;
          if (why && hostile) startBark(frame);
        }
        break;
      case 'investigate':
        investigate(frame);
        if (h && !b.passive && hostile && perceive(h)) startBark(frame);
        break;
      case 'alert':
        if (S.barkAt < 0) startBark(frame);
        barkStep(frame);
        break;
      case 'combat':
        chase(frame);
        break;
      case 'return':
        goHome(frame);
        if (h && !b.passive && hostile && perceive(h)) startBark(frame);
        break;
      default:
        break;
    }
  }

  /** #1 the alarm bark: it stands and barks; at S every dog of the farm within the bark's range joins in. */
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
    cue('bark', frame);
  }
  function barkStep(frame) {
    const h = brain.target;
    if (h) brain.face(h);
    if (anim) anim.ctl.look = h ? wrapAngle(yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw) : 0;
    const k = frame - S.barkAt;
    if (k === 12 || k === 34) cue('bark', frame);
    if (!S.rallied && k >= def.bark.S) {
      S.rallied = true;
      farm.alarm(enemy, frame);
      for (const d of farm.dogs) {
        if (d === enemy || d.removed || !d.brain || !d.fighter.alive) continue;
        const B = d.brain;
        const st = B.farmdog;
        if (st.mode !== 'guard' || B.passive) continue;
        if (Math.hypot(d.actor.x - f.actor.x, d.actor.z - f.actor.z) > def.bark.range) continue;
        if (B.state === 'idle' || B.state === 'investigate' || B.state === 'return') {
          B.lure = null;
          B.state = 'combat';
          B.lastSeen = frame;
          d.fighter.unaware = false;
          st.sensedAt = frame;
        }
      }
    }
    if (frame >= brain.alertUntil) {
      brain.state = 'combat';
      S.barkAt = -1;
    }
  }

  /** The post: by day it potters round the yard post, at night it lies by its night post. */
  function postOf() {
    const n = farm.isNight() && enemy.opts?.night;
    return n ? { x: n.x, z: n.z, yaw: n.yaw ?? enemy.spawn.yaw } : enemy.spawn;
  }
  function guardIdle(frame, h) {
    if (anim) anim.ctl.look = 0;
    if (brain.regenFrom >= 0) {
      if (f.hp >= f.hpMax) brain.regenFrom = -1;
      else f.hp = Math.min(f.hpMax, f.hp + f.hpMax / 180);
    }
    const p = postOf();
    const night = farm.isNight();
    // watching a hero it noticed (no wrong done): it faces him
    if (S.watching && h) {
      brain.face(h);
      if (anim) anim.ctl.look = wrapAngle(yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw);
      if (night && brain.dist < 6 && frame >= S.herdBarkAt) {
        S.herdBarkAt = frame + 200;
        cue('growl', frame);
      }
      return;
    }
    if (brain.passive) return; // (QA: a passive dog stays where it was put)
    const dp = Math.hypot(p.x - f.actor.x, p.z - f.actor.z);
    if (night) {
      if (dp > 0.8) return steer((p.x - f.actor.x) / dp, (p.z - f.actor.z) / dp, def.move.walk, true);
      if (anim) {
        anim.ctl.crouch = 0.7;
        anim.ctl.idle = 'wolf_headlow';
      }
      return;
    }
    if (anim) {
      anim.ctl.crouch = 0;
      anim.ctl.idle = (idx + Math.floor(frame / 700)) % 3 === 0 ? 'wolf_eat' : 'wolf_idle';
    }
    // potter round the post
    if (frame >= S.wanderAt) {
      S.wanderAt = frame + Math.round(range(def.wander.every[0], def.wander.every[1]));
      const a = rnd() * Math.PI * 2;
      const r = rnd() * def.wander.r;
      const wx = p.x + Math.sin(a) * r;
      const wz = p.z + Math.cos(a) * r;
      S.wanderTo = dm.wet(wx, wz) ? null : { x: wx, z: wz }; // (W-66: no pottering into the water)
    }
    const t = S.wanderTo || p;
    const d = Math.hypot(t.x - f.actor.x, t.z - f.actor.z);
    if (d > 0.5) steer((t.x - f.actor.x) / d, (t.z - f.actor.z) / d, def.move.walk, true);
  }

  /** The decoy stone (the shared lure: brain.onNoise set brain.lure): it trots there and sniffs about. */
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
      steer(dx / d, dz / d, DOG_AI.investigateSpeed, true);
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
    if (anim) anim.ctl.look = 0;
    const p = postOf();
    const dx = p.x - f.actor.x;
    const dz = p.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.7) {
      brain.state = 'idle';
      brain.regenFrom = frame;
      S.wanderAt = frame + 120;
      S.wanderTo = null;
      enemy.want.yaw = p.yaw ?? 0;
      enemy.want.turn = true;
      return;
    }
    steer(dx / d, dz / d, def.move.walk * (d > 10 ? 2.4 : 1.2), true);
  }

  const heroDown = (h) => {
    const a = h.act;
    const D = farm.down;
    return !!(D && D.hero === h && a.kind === 'stagger' && a.reaction === 'knockdown' && a.start === D.start && a.t < (a.rcAt ?? 40));
  };

  function chase(frame) {
    const h = brain.target;
    if (!h || !h.alive) {
      dropToken();
      brain.state = 'return';
      return;
    }
    if (!farm.hostileTo(h)) {
      // herded off / calm: back to the post (a last bark over the shoulder)
      dropToken();
      S.retreat = null;
      S.pinned = false;
      S.pinAt = -1;
      brain.state = 'return';
      cue('bark', frame);
      return;
    }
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
    // the senses keep track of him (sight, smell, hearing); lost for a while → home
    if ((frame + idx) % DOG_AI.senseEvery === 0) {
      const why = perceive(h);
      if (why) {
        S.sensedAt = frame;
        S.lastSense = why;
      }
    }
    // the hero on the ground (a dog threw him): hold him — two holding → the escort
    if (heroDown(h)) return pinStep(frame, h);
    S.pinAt = -1;
    S.pinned = false;
    // the decoy stone: a moment's distraction
    if (frame < S.distractUntil && S.distractAt) {
      dropToken();
      if (anim) anim.ctl.look = 0;
      enemy.want.yaw = yawOf(S.distractAt.x - f.actor.x, S.distractAt.z - f.actor.z);
      enemy.want.turn = true;
      return;
    }
    // the smoke: lost in the cloud — it stops, sneezes, gives up after a while
    if (!brain.seen && h.inSmoke) {
      dropToken();
      if (S.smokeAt < 0) {
        S.smokeAt = frame;
        S.smokeLost++;
        cue('sneeze', frame);
      }
      brain.face(h);
      if (frame - S.smokeAt > DOG_AI.smokeGiveUp) giveUp(frame);
      return;
    }
    S.smokeAt = -1;
    if (frame - S.sensedAt > DOG_AI.lose) return giveUp(frame);
    // the boundary: it does not follow him out — it stands at the line and barks
    if (!farm.inside(h.actor.x, h.actor.z, def.leash.margin)) return holdLine(frame, h);
    // the hop back after a move
    if (S.retreat) {
      const r = S.retreat;
      const d = Math.hypot(r.x - f.actor.x, r.z - f.actor.z);
      if (frame >= r.until || d < 0.7) S.retreat = null;
      else return steer((r.x - f.actor.x) / d, (r.z - f.actor.z) / d, def.retreat.speed, true);
    }
    if (S.forced) {
      const name = S.forced;
      S.forced = null;
      if (begin(name, frame)) return;
    }
    if (brain.passive) return herd(frame, h);
    const token = brain.token || brain.request(frame);
    if (token) {
      if (S.tokenAt < 0) S.tokenAt = frame;
      if (frame - S.tokenAt > DOG_AI.tokenHold) {
        dropToken(true, frame);
        return herd(frame, h);
      }
      return press(frame, h);
    }
    S.tokenAt = -1;
    S.plan = null;
    herd(frame, h);
  }

  function giveUp(frame) {
    S.gaveUp++;
    dropToken();
    S.smokeAt = -1;
    brain.state = 'return';
    cue('growl', frame);
  }

  /** With a token: the jump from its band, else in to the legs and bite. */
  function press(frame, h) {
    const d = brain.dist;
    const r = (h.radius ?? 0.35) + DOG_AI.attackSlack;
    const J = ROWS.jump;
    if (!S.plan) {
      const canJump = J && d >= J.minRange && d <= J.range + 2 && frame - S.jumpAt >= (J.cooldown ?? 0);
      S.plan = canJump && rnd() < DOG_AI.jumpChance ? 'jump' : 'bite';
    }
    if (S.plan === 'jump') {
      if (d > J.range + 2.5 || d < J.minRange - 0.5) S.plan = 'bite';
      else if (d > J.range - 0.2) {
        return steer((h.actor.x - f.actor.x) / d, (h.actor.z - f.actor.z) / d, def.move.combat * 1.4, true);
      } else {
        brain.face(h);
        if (Math.abs(brain.angle) <= 20 * D2R) begin('jump', frame);
        return;
      }
    }
    const B = ROWS.bite;
    if (d <= B.reach + r) {
      brain.face(h);
      if (Math.abs(brain.angle) <= 30 * D2R) begin('bite', frame);
      return;
    }
    const v = d > 5 ? def.move.charge : def.move.combat * 1.4;
    steer((h.actor.x - f.actor.x) / d, (h.actor.z - f.actor.z) / d, v, true);
  }

  /** Without a token: the herding slot on the hero's farm-inner side (his way out stays open), barking. */
  function herd(frame, h) {
    S.herdSteps++;
    let ux = farm.centre.x - h.actor.x;
    let uz = farm.centre.z - h.actor.z;
    let ul = Math.hypot(ux, uz);
    if (ul < 1) {
      // at the centre: the side the dog is on
      ux = f.actor.x - h.actor.x;
      uz = f.actor.z - h.actor.z;
      ul = Math.hypot(ux, uz) || 1;
    }
    ux /= ul;
    uz /= ul;
    // my place among the herders (by farm order)
    let n = 0;
    let me = 0;
    for (const d of farm.dogs) {
      const B = d.brain;
      if (!B || !d.fighter.alive || B.state !== 'combat' || B.target !== h || B.token || B.farmdog.mode !== 'guard') continue;
      if (d === enemy) me = n;
      n++;
    }
    const off = (me - (n - 1) / 2) * def.herd.spreadDeg * D2R;
    const c = Math.cos(off);
    const s = Math.sin(off);
    dm.goal(h.actor.x + (ux * c - uz * s) * def.herd.r, h.actor.z + (ux * s + uz * c) * def.herd.r, h.actor.x, h.actor.z, GOAL);
    let dx = GOAL.x - f.actor.x;
    let dz = GOAL.z - f.actor.z;
    // W-66: a slot beyond the hero — round him, not through him
    if (roundHero(f.actor.x, f.actor.z, GOAL.x, GOAL.z, h.actor.x, h.actor.z, DOG_AI.roundR, RD)) {
      const L = Math.hypot(dx, dz);
      dx = RD.x * L;
      dz = RD.z * L;
    }
    // W-66: the hero closer than the herding ring — it holds its ground (no step away from him, only round him)
    const hd = brain.dist;
    if (hd > 1e-3 && hd < def.herd.r - DOG_AI.holdIn) {
      const rx = (f.actor.x - h.actor.x) / hd;
      const rz = (f.actor.z - h.actor.z) / hd;
      const out = dx * rx + dz * rz;
      if (out > 0) {
        dx -= rx * out;
        dz -= rz * out;
      }
    }
    const d = Math.hypot(dx, dz);
    if (d > DOG_AI.slotSlack) {
      if (d < DOG_AI.shuffleR) steer(dx / d, dz / d, Math.min(DOG_AI.faceFrom - 0.1, d), false);
      else steer(dx / d, dz / d, d > 4 ? def.move.charge : def.herd.trot * Math.min(1, d / 1.5 + 0.3), true);
    } else brain.face(h);
    if (frame >= S.herdBarkAt) {
      S.herdBarkAt = frame + Math.round(range(def.herd.barkEvery[0], def.herd.barkEvery[1]));
      cue('bark', frame);
    }
  }

  /** The hero outside the boundary: it stands on the line (the boundary point nearest him) and barks. */
  function holdLine(frame, h) {
    dropToken();
    S.boundaryHolds++;
    // walk the line point: from the hero towards the farm's centre until inside
    const cx = farm.centre.x;
    const cz = farm.centre.z;
    let tx = h.actor.x;
    let tz = h.actor.z;
    for (let i = 0; i < 24 && !farm.inside(tx, tz, -0.5); i++) {
      tx += (cx - tx) * 0.12;
      tz += (cz - tz) * 0.12;
    }
    const dx = tx - f.actor.x;
    const dz = tz - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.2) steer(dx / d, dz / d, def.move.combat, true);
    else brain.face(h);
    if (frame >= S.herdBarkAt) {
      S.herdBarkAt = frame + Math.round(range(50, 90));
      cue('bark', frame);
    }
  }

  /** #4 the hold: at the lying hero, 20 f to take hold; two holding → the escort. */
  function pinStep(frame, h) {
    dropToken();
    const d = brain.dist;
    const reach = def.pin.reach + (h.radius ?? 0.35);
    if (d > reach) {
      S.pinAt = -1;
      S.pinned = false;
      steer((h.actor.x - f.actor.x) / d, (h.actor.z - f.actor.z) / d, d > 3 ? def.move.charge : def.move.combat, true);
      return;
    }
    brain.face(h);
    if (anim) anim.ctl.crouch = 0.8;
    if (S.pinAt < 0) {
      S.pinAt = frame;
      cue('growl', frame);
    }
    if (!S.pinned && frame - S.pinAt >= def.pin.S) {
      S.pinned = true;
      S.pins++;
    }
    if (!S.pinned) return;
    let n = 0;
    for (const o of farm.dogs) if (o.brain && o.brain.farmdog.pinned && o.brain.target === h && o.fighter.alive) n++;
    if (n >= def.pin.need) farm.startEscort(h, frame);
  }

  /** The escort script's calls (farm.js): 'start' — hold still over him; 'gate' — sit inside the gate. */
  function onEscort(phase, frame) {
    if (S.mode === 'beaten') return;
    if (phase === 'start') {
      S.mode = 'escort';
      dropToken();
      return;
    }
    if (phase === 'gate') {
      const g = farm.cfg.gateIn || farm.cfg.gate;
      const gy = farm.cfg.gate.yaw ?? 0;
      const k = farm.dogs.indexOf(enemy) - (farm.dogs.length - 1) / 2;
      // in a row across the gate, facing out (the way the hero went)
      enemy.teleport(g.x + Math.cos(gy) * k * 1.3, g.z - Math.sin(gy) * k * 1.3, gy);
      S.mode = 'gate';
      S.gateUntil = frame + def.escort.sit;
      S.pinned = false;
      S.pinAt = -1;
      S.retreat = null;
      S.move = null;
      brain.state = 'idle';
      brain.lure = null;
      if (anim) anim.ctl.look = 0;
    }
  }
  function escortHold(frame, h) {
    if (h) brain.face(h);
    if (anim) anim.ctl.crouch = 0.8;
    if (farm.escort.phase === 'idle') S.mode = 'guard';
  }
  function gateStep(frame) {
    if (anim) {
      anim.ctl.pitch = DOG_AI.sit.pitch;
      anim.ctl.crouch = DOG_AI.sit.crouch;
      anim.ctl.idle = 'wolf_idle';
      anim.ctl.look = 0;
    }
    if (frame >= S.gateUntil) {
      S.mode = 'guard';
      if (anim) {
        anim.ctl.pitch = 0;
        anim.ctl.crouch = 0;
      }
      brain.state = 'return';
    }
  }

  /** Beaten: whining away to the farmer, lying there; back after `beaten.away` frames. */
  function beatenStep(frame) {
    dropToken();
    const p = farm.cfg.farmer || enemy.spawn;
    const dx = p.x - f.actor.x;
    const dz = p.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > 1) {
      steer(dx / d, dz / d, def.move.charge * 0.8, true);
      if (anim) anim.ctl.crouch = 0.35;
    } else if (anim) {
      anim.ctl.crouch = 1;
      anim.ctl.idle = 'wolf_headlow';
    }
    if (frame >= S.beatenUntil) {
      S.mode = 'guard';
      f.hp = f.hpMax;
      f.stance = f.stanceMax;
      if (anim) anim.ctl.crouch = 0;
      brain.state = 'return';
    }
  }

  function steer(dx, dz, v, faceWay) {
    const w = enemy.want;
    w.vx = dx * v;
    w.vz = dz * v;
    if (faceWay && v > DOG_AI.faceFrom) {
      w.yaw = yawOf(dx, dz);
      w.turn = true;
    } else if (brain.target) brain.face(brain.target);
  }

  // ---------------------------------------------------------------------------------------------- the step wrapper
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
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
  };
  if (anim) {
    anim.onEvent = (e) => {
      if (e.type === 'foot' && bus) bus.emit('farmdog:foot', { id: enemy.id, foot: e.foot, x: f.actor.x, z: f.actor.z, speed: enemy.want.speed });
    };
  }
  return brain;
}
