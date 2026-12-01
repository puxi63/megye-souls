// The barrow-wight's AI (TERV 6.5; data: src/data/enemies/wight.js) — W-08c: the four core moves on the shared
// skeleton brain.js (perception → alert → combat, tokens), with their telegraphs:
//   #1 grab     cold grasp 38 / 8 / 40: a chain jingle at f0, the eyes flare from f18 (the row's `signal`), dark vapour
//               gathers on the left hand. Connected: the hero is HELD for 90 f (−6 f per button press; a blade of
//               Westernesse breaks it with one blow); ≥ 3 presses → the hero tears free (short stagger, the wight
//               recoils 40 f), else it is thrown down.
//   #2 sword1 → sword2   the old sword, two cuts; the eye light goes over to the blade (a cold glint on the steel);
//               the second cut is delayed by 0–24 f: the wind-up pose is held (anim.freeze), with a low chant cue.
//   #3 sweep    cold sweep 30 / 14 / 30, a 90° cone of 4 m: a cold sigh at f0, pale vapour from f10, the vapour fan
//               sweeps left → right through the active frames.
//   #5 fogMelt  40 f melting (screen-door dither) → 20–60 f unseen → 30 f re-forming 2.5 m behind the hero, then #1
//               or #3. A sudden silence at f0 (the jingle stops; 'wight:cue' silence −12 dB / 0.3 s), one ring-chime
//               at the place of re-forming 30 f before it (a pale ring on the ground marks the spot). Cooldown 12 s.
// Combos: sword1 → sword2 always; sword2 → sweep if the hero stays within 2 m; fogMelt → grab / sweep.
//
// Every cue goes out on the bus as 'wight:cue' { id, cue, frame, x, y, z, … } (cues: chain, eyes, chant, sigh,
// silence, ring, swish, hold, release) — W-22's sound set (assets/audio/sfx/wight) hooks there; until then a tiny
// WebAudio stand-in plays them (never in QA / bench pages, `&mute=1` switches it off).
// The eye lights, the hand vapour, the breath fan, the blade glint and the ring mark are plain meshes of this module
// (the character material has no emissive channel); the full fog melt / mist cards belong to W-22 / W-12.
//
// QA / debug: brain.wight (state), brain.force(move, { delay, travel, follow }) starts a move at once.
//
// W-22 completes it (TERV 6.5; data: the chant / summon / memory / quench / torch / patrol / fog / banish tables):
//   #4 chant    90 f channel + 120 f effect (+20 R), only from > 6 m: the deep song; a fog wall rises on the 12 m rim in
//               60 f; inside, the hero's sleep meter (src/combat/status.js) +0.8 / f from f60 — ASLEEP at 100. Broken by
//               2 hits, 30 stance damage, a torch raised within 4 m (W-17c torchRaisedNear), the Elbereth call or
//               Bombadil's song (W-17d) → 40 f open ('chantBroken'). Cooldown 15 s.
//   #6 summon   S 30 (the left hand let down to the ground) → a crawling hand there (max 2, only near a barrow: spawn
//               option `barrows` / ctx.barrowSites [{ x, z, r }] / the sandbox's &barrow=x,z; cooldown 20 s)
//   #7 memory   S 60 (a song fragment, the screen edge turns blue) → 2 shades on the hero's flanks (max 3 alive; 30 s),
//               then #2 if the hero is within the sword's reach (combo 7 → 2)
//   #8 quench   only while a torch burns within 15 m: S 45 (both hands up, the lights flare 3×) → every torch there
//               out for 300 f (W-17c snuffTorch); R 45. Cooldown 45 s.
//   torch       a lit torch in the hero's hand: it comes no closer than 4 m on its own feet → #5 (from behind: #1 / #3),
//               #4 (> 6 m) or #8
//   fog         the misty states (combat.js fogOf ≥ 0.5): its glide × 1.5, the #5 cooldown × 1 / 1.5, #5 more often
//   patrol      its own spline (spawn option `patrol: { points: [[x, z] …], closed, speed, listenEveryS }`; the sandbox's
//               &patrol=1 = TEST_PATROL): 0.8 m/s (× 1.5 in fog), a 3 s listening stop every 20 s (wight_listen); its
//               home walks with it. The level (W-20c population.js) drives it through 'return' instead — the same pace.
//   leash       30 m (spawn option `leash` overrides it per group); never onto Bombadil's land (`noGo`, Z01)
//   banished    D-11: at 0 "HP" (its resolve) it is banished, not killed — 90 f unravelling (wight_banish, the shriek,
//               mist), no physical fall, its shades fade with it; 'wight:banished' { id, frame, x, z, returns } where
//               returns = wightReturns(spawn option `returns`, the save's world flags) — E-30: 'treasureScattered'
// Spawn options (actors.spawnEnemy('wight', { x, z, yaw, id, … })): patrol, leash, barrows, noGo, returns — all
// optional; without them it behaves as before W-22 apart from its new moves.
// Sandbox / QA switches: &patrol=1, &barrow=x,z, &fog=1 (the misty state), &wnight=1 (the night outside with &dark=1),
// &wshades=n (bench: keeps n shades alive), &wquiet=1 (bench: no W-22 moves);
// brain.specials / brain.torchAware = false switch the W-22 moves / the torch reaction off (W-08c's core QA);
// brain.summoned() → { arms, shades, pending }.
import { endAction, isFree, startAttack, startEnemyReaction, startKnockback, startStagger, yawOf } from '../../combat/actions.js';
import { fogOf } from '../../combat/combat.js';
import { arcProgress } from '../../combat/hitbox.js';
import { snuffTorch, torchLit, torchPlace, torchRaisedNear } from '../../combat/weapons.js';
import { createBrain } from './brain.js';

const D2R = Math.PI / 180;

/** The clips of the wight (assets/anims/humanoid27; the attack clips name their row, the rest are played here). */
export const WIGHT_CLIPS = Object.freeze(['wight_grab', 'wight_grab_hold', 'wight_grab_release', 'wight_grabbed', 'wight_sword_1', 'wight_sword_2', 'wight_sweep', 'wight_fog_melt', 'wight_fog_appear', 'wight_stance',
  // W-22
  'wight_chant', 'wight_summon', 'wight_memory', 'wight_quench', 'wight_banish', 'wight_listen']);

/** AI-only numbers (frames at 60 Hz, metres). */
export const WIGHT_AI = Object.freeze({
  think: 24, //          frames between two decisions that did not start a move
  faceDeg: 30, //        a move starts only roughly facing the hero (the startup tracking does the rest)
  slack: 0.2, //         reach + target radius + this
  stopAt: 2.45, //       the approach stops here (just inside the grasp)
  chargeFrom: 5, //      beyond this it closes in at 2.6 m/s, else it drifts at 1.4 m/s
  hover: 3.6, //         waiting for a token: it keeps this distance
  eyeRise: 6, //         frames the eye glow takes to reach its level
  eyeFall: 14,
  deathFade: 90, //      TERV 6.5: it unravels in 90 f
  chantFrom: 8, //       a delay of at least this many frames gets the chant cue
  mashCmds: Object.freeze(['roll', 'light', 'heavy', 'offhand', 'skill', 'jump', 'interact', 'useItem']),
  // W-22
  wallFall: 20, //       frames the chant's fog wall takes to sink after the song ends / breaks
  memoryEdge: 20, //     frames the blue screen edge of #7 takes to come / go
  keepBand: 2, //        torchlight: it hovers between keepAway and keepAway + this (m)
  noGoLook: 0.4, //      seconds ahead the Z01 (Bombadil's land) check looks along the walk
});

/** The sandbox's test spline (`&patrol=1`): a closed loop 20 m from the hero's start, out of its sight (world x / z). */
export const TEST_PATROL = Object.freeze({ points: Object.freeze([[-9, -18.5], [9, -18.5], [9, -14.5], [-9, -14.5]]), closed: true });

/**
 * D-11 / TERV 6.5: does a banished wight come back the next night? `returns` (spawn option): false · true · a world
 * flag name (E-30: 'treasureScattered' — it stays away for good once its barrow's treasure is scattered).
 */
export function wightReturns(returns, flags) {
  if (returns === false) return false;
  if (typeof returns === 'string') return !(flags && flags[returns]);
  return true;
}

/** A closed / open Catmull-Rom spline through `points` ([x, z] …), sampled every `step` m → { xs, zs, cum, len, closed }. */
export function samplePatrol(points, closed = true, step = 0.5) {
  const n = points.length;
  const P = (i) => points[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  const xs = [];
  const zs = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    const k = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      xs.push(cr(p0[0], p1[0], p2[0], p3[0]));
      zs.push(cr(p0[1], p1[1], p2[1], p3[1]));
    }
  }
  if (!closed) {
    xs.push(P(n - 1)[0]);
    zs.push(P(n - 1)[1]);
  }
  const cum = [0];
  const m = xs.length;
  for (let i = 1; i < m + (closed ? 1 : 0); i++) cum.push(cum[i - 1] + Math.hypot(xs[i % m] - xs[i - 1], zs[i % m] - zs[i - 1]));
  return { xs, zs, cum, len: cum[cum.length - 1], closed };
}

/** The point of a sampled spline at arc length `u` (wrapped on a closed loop, clamped on an open one) → out { x, z }. */
export function patrolAt(sp, u, out) {
  const L = sp.len;
  let s = sp.closed ? ((u % L) + L) % L : Math.max(0, Math.min(L, u));
  const c = sp.cum;
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid] <= s) lo = mid;
    else hi = mid;
  }
  const m = sp.xs.length;
  const a = lo % m;
  const b = (lo + 1) % m;
  const k = c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0;
  s = k;
  out.x = sp.xs[a] + (sp.xs[b] - sp.xs[a]) * s;
  out.z = sp.zs[a] + (sp.zs[b] - sp.zs[a]) * s;
  return out;
}

const SPECIALS = Object.freeze(['quench', 'chant', 'memory', 'summon']);
const NEVER = Object.freeze({ roll: 'never', skill: 'never', offhand: 'never', light: 'never', heavy: 'never', item: 'never' });
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const FOG = def.fogMelt;
  const HOLD = def.grabHold;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const lib = enemy.anim?.lib || null;
  const rng = () => enemy.rng || env.rng;

  // the delayed variants of the second cut (same name → same clip; made once, nothing allocates in the step)
  // W-22: the four channelled moves as actions without a hitbox (S = the whole move, A = 0, R = its recovery)
  const CH = def.chant;
  const SU = def.summon;
  const ME = def.memory;
  const QU = def.quench;
  const PA = def.patrol;
  const noHitRow = (move, S0, R) => Object.freeze({ S: S0, A: 0, R, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move });
  const ROWS = {
    chant: noHitRow('chant', CH.channel + CH.effect, CH.recovery),
    summon: noHitRow('summon', SU.S, SU.recovery),
    memory: noHitRow('memory', ME.S, ME.recovery),
    quench: noHitRow('quench', QU.S, QU.recovery),
  };
  const P = ctx?.params || null;
  // sandbox / QA switches: `&fog=1` the misty state for the fog behaviour and the cold; `&wnight=1` the night outside
  // (the arena's `&dark=1` is a barrow's inside); `&barrow=x,z` a barrow for #6
  if (ctx && P) {
    if (P.get('fog') === '1') ctx.fogOverride = 1;
    if (P.get('wnight') === '1' && ctx.atmos?.setInterior) ctx.atmos.setInterior(0);
  }
  const opts = enemy.opts || {};
  // bench / stills only: `&wshades=n` keeps n of its shades alive (re-called as they fade), whatever the cooldown
  const keepShades = Math.max(0, Math.min(3, +(P?.get('wshades') || 0) | 0));
  const leash = opts.leash ?? def.leash;
  const barrowSites = () => {
    const own = opts.barrows || ctx?.barrowSites || null;
    if (own) return own;
    const q = P?.get('barrow');
    if (!q) return null;
    const v = q.split(',').map(Number);
    return [{ x: v[0], z: v[1] }];
  };

  const sword2Rows = [];
  for (let d = 0; d <= atk.sword2.delay[1]; d++) sword2Rows.push(d === 0 ? atk.sword2 : Object.freeze({ ...atk.sword2, S: atk.sword2.S + d, delayed: d }));
  // the fog move as an action without a hitbox (A = 0): one row per travel length
  const fogRows = new Map();
  const fogRow = (travel) => {
    let r = fogRows.get(travel);
    if (!r) {
      r = Object.freeze({ S: FOG.melt + travel + FOG.appear, A: 0, R: 0, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'fogMelt', travel });
      fogRows.set(travel, r);
    }
    return r;
  };

  const S = {
    move: null, //        the running move: 'grab' | 'sword1' | 'sword2' | 'sweep' | 'fogMelt' | null
    lastT: -1,
    comboSweep: false,
    forced: null,
    lastHold: null,
    next: null, //        queued follow-up: { name, delay }
    delay: 0, //          the delay of the running sword2
    froze: false,
    thinkAt: 0,
    fogReadyAt: 0,
    jingleAt: 0,
    silentUntil: 0,
    // the hold
    hold: null, //        { victim, left, presses, start, broke }
    holds: 0,
    escapes: 0,
    throws: 0,
    // fog
    fog: { phase: null, travel: 0, destX: 0, destZ: 0, destYaw: 0, ringAt: -1, follow: null, rung: false },
    // fx levels (0…1), targets set per step
    eye: 0,
    eyeTarget: 0,
    vapour: 0,
    breath: 0,
    glint: 0,
    fade: 0, //           screen-door dither of the body (fog, death)
    deadAt: -1,
    cueCount: 0,
    lastCue: null,
    // W-22
    readyAt: { chant: 0, summon: 0, memory: 0, quench: 0 },
    song: { t: -1, hits: 0, stance: 0, result: null, at: -1, slept: 0, x: 0, z: 0 },
    wall: 0, //            the chant's fog wall 0…1
    edge: 0, //            #7's blue screen edge 0…1
    arms: [], //           the crawling hands it sent out (#6)
    shades: [], //         its false memories alive (#7)
    fogAmt: 0,
    inFog: false,
    torch: false, //       a hero holds a lit torch in the hand (TERV 6.5: it keeps 4 m)
    patrol: null, //       its own spline (spawn option / &patrol=1): { sp, u, listenAt, listenUntil }
    banished: null, //     { frame, returns }
    counts: { chant: 0, broken: 0, summon: 0, memory: 0, quench: 0, listens: 0, banished: 0 },
  };

  const brain = createBrain(enemy, env, { decide });
  brain.wight = S;
  /** QA: the W-22 moves and the torch reaction (off: only the W-08c core — qa/enemies/wight-core.mjs). */
  brain.specials = P?.get('wquiet') !== '1'; // `&wquiet=1`: the G5 bench (only its own body, no summons)
  brain.torchAware = true;
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, x = f.actor.x, z = f.actor.z, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = f.actor.y;
    CUE.z = z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('wight:cue', CUE);
    sound?.play(name, x, z, value);
  }

  if (lib && lib.load) lib.load(WIGHT_CLIPS).catch((err) => console.warn('wight: clips not loaded', err));
  const has = (name) => !!(lib && lib.has(name));
  const fx = createFx(enemy, def);
  const sound = createSound(ctx, env);

  // --- the grasp connects: 'combat:hit' is emitted inside the hit resolution (700), so the hold starts in the very
  //     step of the contact — the hero's controller never gets a free step in between
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (e.attacker !== f || enemy.removed) return;
      const v = e.victim;
      if (!v || v.team !== 'player') return;
      // the cold of the touch (TERV 4.7; the meter itself comes with W-22)
      if (e.row && e.row.cold) bus.emit('combat:status', { frame: e.frame, id: v.id, player: v.player, kind: 'cold', amount: e.row.cold, source: enemy.id });
      if (e.rowName !== 'grab' || !v.alive || S.hold) return;
      beginHold(v, e.frame);
    });
  }

  // W-22: blows on the singing wight (TERV 6.5 #4: 2 hits or 30 stance damage break the chant; the Elbereth call and
  // Bombadil's song too — W-17d). Inside the hit resolution (700): the song breaks on the very step of the blow.
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (e.victim !== f || S.move !== 'chant' || !f.alive) return;
      const g = S.song;
      if (e.spell) {
        if (CH.breakSpells.includes(e.spell)) breakChant(e.frame, 'spell');
        return;
      }
      g.hits++;
      g.stance += e.stance || 0;
      if (g.hits >= CH.breakHits) breakChant(e.frame, 'hits');
      else if (g.stance >= CH.breakStance) breakChant(e.frame, 'stance');
    });
  }

  function beginHold(v, frame) {
    S.hold = { victim: v, left: HOLD.frames, presses: 0, start: frame, broke: false };
    S.holds++;
    startEnemyReaction(v, 'critted', frame); // held: no action, no other hit lands on it (resolve.js skips it)
    v.act.target = f;
    v.speed = 0;
    v.sprintFrames = 0;
    v.knock.f = v.knock.frames;
    f.world?.bufferOf(v)?.beginAction(NEVER);
    f.act.endT = 1e9; // the wight's action lasts as long as the hold; release() sets its recovery
    const owner = v.owner;
    if (owner && has('wight_grabbed')) {
      owner.anim.playUpper(null, { fade: 2 });
      if (owner.play) owner.play('wight_grabbed', { blend: 4 }, frame);
      else owner.anim.play('wight_grabbed', { blend: 4 });
    }
    if (has('wight_grab_hold')) {
      enemy.anim.play('wight_grab_hold', { blend: 4 });
      enemy.base = 'wight_grab_hold';
    }
    if (bus) {
      bus.emit('rumble', { player: v.player, kind: 'wightGrab' });
    }
    cue('hold', frame);
  }

  function stepHold(frame) {
    const h = S.hold;
    const v = h.victim;
    if (!f.alive || f.act.kind !== 'attack' || !v.alive || v.act.kind !== 'critted') {
      release(frame, true);
      return;
    }
    const it = f.world?.getIntent ? f.world.getIntent(v.player) : null;
    if (it) {
      const c = it.cmd;
      let n = 0;
      for (let i = 0; i < WIGHT_AI.mashCmds.length; i++) if (c[WIGHT_AI.mashCmds[i]]) n++;
      if (n) {
        h.presses += n;
        h.left -= HOLD.perPress * n;
        // one blow of a blade of Westernesse breaks the cold grasp at once (TERV 5.1; the dagger comes with W-17c)
        if (c.light && v.main && (v.main.breaksGrab || v.main.westernesse)) {
          h.broke = true;
          h.left = 0;
        }
      }
    }
    h.left--;
    // draw the victim in front of the grasping hand, face to face
    const a = f.actor;
    const tx = a.x + Math.sin(a.yaw) * HOLD.holdDist;
    const tz = a.z + Math.cos(a.yaw) * HOLD.holdDist;
    let dx = tx - v.actor.x;
    let dz = tz - v.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > HOLD.pull) {
      dx *= HOLD.pull / d;
      dz *= HOLD.pull / d;
    }
    v.move.x = dx;
    v.move.z = dz;
    if (v.body) v.body.setMove(dx, dz);
    else {
      v.actor.x += dx;
      v.actor.z += dz;
    }
    v.actor.yaw = yawOf(a.x - v.actor.x, a.z - v.actor.z);
    if (h.left <= 0) release(frame, false);
  }

  function release(frame, aborted) {
    const h = S.hold;
    if (!h) return;
    S.hold = null;
    const v = h.victim;
    const escaped = h.broke || h.presses >= HOLD.escapePresses;
    if (v.alive && v.act.kind === 'critted') {
      endAction(v, frame);
      if (!aborted) {
        startStagger(v, escaped ? HOLD.escapeReaction : HOLD.throwReaction, frame);
        startKnockback(v, escaped ? 'light' : 'heavy', f.actor.x, f.actor.z);
      }
    }
    if (escaped) S.escapes++;
    else if (!aborted) S.throws++;
    if (f.alive && f.act.kind === 'attack' && f.act.name === 'grab') {
      f.act.endT = f.act.t + (escaped ? HOLD.recoil : HOLD.throwRecovery);
      if (has('wight_grab_release')) {
        enemy.anim.play('wight_grab_release', { blend: 3 });
        enemy.base = 'wight_grab_release';
      }
    }
    h.result = aborted ? 'aborted' : escaped ? 'escaped' : 'thrown';
    S.lastHold = h;
    cue('release', frame, f.actor.x, f.actor.z, escaped ? 1 : 0);
  }

  // --- starting moves
  function begin(name, row, frame) {
    if (!isFree(f) || !brain.target) return false;
    if (S.fog.phase) endFog();
    f.aiTarget = brain.target;
    enemy.anim?.playUpper(null, { fade: 3 }); // the stance overlay off: the move's clip owns the body
    startAttack(f, row, { name, frame, target: brain.target });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = row.move || name;
    S.lastT = -1;
    S.froze = false;
    return true;
  }

  function startMove(name, frame, o = {}) {
    switch (name) {
      case 'grab':
        return begin('grab', atk.grab, frame);
      case 'sweep':
        return begin('sweep', atk.sweep, frame);
      case 'sword1':
        if (!begin('sword1', atk.sword1, frame)) return false;
        S.next = { name: 'sword2', delay: o.delay ?? Math.floor(rng().next() * (atk.sword2.delay[1] + 1)) };
        return true;
      case 'sword2': {
        const d = Math.max(0, Math.min(atk.sword2.delay[1], o.delay ?? 0)) | 0;
        if (!begin('sword2', sword2Rows[d], frame)) return false;
        S.delay = d;
        return true;
      }
      case 'fogMelt': {
        const t = Math.max(FOG.travel[0], Math.min(FOG.travel[1], o.travel ?? Math.round(rng().range(FOG.travel[0], FOG.travel[1])))) | 0;
        if (!begin('fogMelt', fogRow(t), frame)) return false;
        const g = S.fog;
        g.phase = 'melt';
        g.travel = t;
        g.rung = false;
        g.follow = o.follow || null;
        S.fogReadyAt = frame + Math.round(FOG.cooldown * (S.inFog ? def.fog.meltCooldownMul : 1)); // W-22: sooner in fog
        // our own clip instead of the placeholder swing of the action hook
        enemy.anim.playUpper(null, { fade: 2 });
        if (has('wight_fog_melt')) {
          enemy.anim.play('wight_fog_melt', { blend: 4 });
          enemy.base = 'wight_fog_melt';
        }
        return true;
      }
      case 'chant':
      case 'summon':
      case 'memory':
      case 'quench': {
        if (!begin(name, ROWS[name], frame)) return false;
        S.readyAt[name] = frame + def[name].cooldown;
        S.counts[name]++;
        enemy.anim.playUpper(null, { fade: 2 });
        const clip = `wight_${name}`;
        if (has(clip)) {
          enemy.anim.play(clip, { blend: name === 'chant' ? 8 : 5 });
          enemy.base = clip;
        }
        if (name === 'chant') {
          const g = S.song;
          g.t = -1;
          g.hits = 0;
          g.stance = 0;
          g.result = null;
          g.at = frame;
          g.slept = 0;
          g.x = f.actor.x;
          g.z = f.actor.z;
          fx.wallAt(g.x, f.actor.y, g.z);
        }
        return true;
      }
      default:
        return false;
    }
  }
  /** QA / debug: the move starts in the next step in which the wight is free (inside the step, like its own picks). */
  brain.force = (name, o = {}) => {
    if (brain.state !== 'combat') brain.state = 'combat';
    S.next = null;
    S.comboSweep = false;
    S.forced = { name, o };
    return true;
  };
  /** QA: no decisions of its own (it only does what force() tells it; it still turns to the hero). */
  brain.passive = false;

  // --- the telegraph timeline of the running move (animation frames of the action)
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      // ended, or interrupted by a flinch / stance break: everything fades
      if (S.move) {
        if (S.move === 'fogMelt') endFog();
        if (S.move === 'chant' && !S.song.result) S.song.result = f.act.kind === 'idle' ? 'done' : 'interrupted';
        if (S.move === 'quench') setFlare(0);
        if (f.act.kind !== 'idle') {
          S.next = null; // an interrupted chain does not go on
          S.comboSweep = false;
        }
        S.move = null;
      }
      S.eyeTarget = 0;
      S.vapour = Math.max(0, S.vapour - 0.08);
      S.breath = Math.max(0, S.breath - 0.08);
      S.glint = Math.max(0, S.glint - 0.1);
      return;
    }
    const t = a.t;
    const first = t !== S.lastT;
    const at = (k) => first && t === k;
    S.lastT = t;
    const row = a.row;
    switch (S.move) {
      case 'grab': {
        if (at(0)) cue('chain', frame);
        if (at(row.signal)) cue('eyes', frame);
        const live = t < a.activeEnd || S.hold;
        S.eyeTarget = t >= row.signal && live ? 1 : 0;
        S.vapour = live ? clamp01((t - 6) / (row.S - 10)) : Math.max(0, S.vapour - 0.06);
        break;
      }
      case 'sword1':
      case 'sword2': {
        // the eye light goes over to the blade: the eyes dim a little, the steel takes a cold glint
        const up = t < a.activeEnd;
        S.glint = up ? clamp01((t - 2) / 10) : Math.max(0, S.glint - 0.12);
        S.eyeTarget = up ? -0.35 : 0;
        if (S.move === 'sword2' && S.delay > 0) {
          const hold = clipMark('wight_sword_2', 'peak', atk.sword2.S - 8) + 1;
          if (!S.froze && t >= hold) {
            S.froze = true;
            enemy.anim.freeze(S.delay); // the wind-up stays up for the delay (the weapon hand trembles)
            if (S.delay >= WIGHT_AI.chantFrom) cue('chant', frame, f.actor.x, f.actor.z, S.delay);
          }
          if (at(a.S - 6)) cue('swish', frame); // TERV 6 intro: 6 f of whoosh before a delayed blow is let go
        }
        break;
      }
      case 'sweep': {
        if (at(0)) cue('sigh', frame);
        if (at(row.signal)) cue('eyes', frame);
        S.eyeTarget = t >= row.signal && t < a.activeEnd ? 0.6 : 0;
        S.breath = t < a.S ? clamp01((t - row.signal) / (a.S - row.signal)) * 0.5 : t < a.activeEnd ? 1 : Math.max(0, S.breath - 0.1);
        S.vapour = t < a.activeEnd ? clamp01(t / 14) * 0.5 : Math.max(0, S.vapour - 0.06);
        fx.sweepTo(t >= a.S ? arcProgress(Math.min(t - a.S + 1, a.A), a.A) : -1, row);
        break;
      }
      case 'fogMelt':
        tickFog(frame, a, t, at);
        break;
      case 'chant':
        tickChant(frame, a, t, at);
        break;
      case 'summon':
        if (at(0)) cue('summon', frame);
        S.vapour = t < SU.S ? clamp01(t / SU.S) : Math.max(0, S.vapour - 0.06);
        S.eyeTarget = t < SU.S ? 0.4 : 0;
        if (at(SU.S)) sendArm(frame);
        break;
      case 'memory':
        if (at(0)) cue('memory', frame);
        S.eyeTarget = t < ME.S ? 0.7 : 0;
        if (at(ME.S)) {
          summonShades(frame);
          // TERV 6.5 combo 7 → 2: the old sword follows if the hero is within its reach (+ its step)
          const r = brain.target?.radius ?? 0.35;
          if (brain.target && brain.dist <= atk.sword1.reach + atk.sword1.step + r) S.next = { name: 'sword1', delay: 0 };
        }
        break;
      case 'quench': {
        if (at(0)) cue('quench', frame);
        S.eyeTarget = t < QU.S ? 1 : 0;
        // the lights flare up three times, then go out (W-17c snuffTorch: 300 f)
        setFlare(t < QU.S ? Math.abs(Math.sin((Math.PI * QU.flares * t) / QU.S)) : 0);
        if (at(QU.S)) {
          const H = env.heroes();
          let n = 0;
          for (let i = 0; i < H.length; i++) {
            const h = H[i];
            if (!h.alive || torchPlace(h) === 'none' || !torchLit(h)) continue;
            if (Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) > QU.radius) continue;
            snuffTorch(h, QU.out);
            n++;
          }
          cue('quenched', frame, f.actor.x, f.actor.z, n);
        }
        break;
      }
      default:
        break;
    }
  }

  // --- W-22 #4: the chant — a 12 m circle round where it stands; the fog wall rises on the rim in 60 f; the sleep
  //     works from f60 (the circle closed) to the end of the effect; a torch raised within 4 m breaks it (the blows and
  //     the spells break it in the 'combat:hit' listener above)
  function tickChant(frame, a, t, at) {
    const g = S.song;
    g.t = t;
    if (at(0)) cue('song', frame, f.actor.x, f.actor.z, CH.channel);
    if (at(CH.channel)) cue('songHold', frame, f.actor.x, f.actor.z, CH.effect);
    S.eyeTarget = t < CH.channel ? 0.45 : 0.7;
    S.breath = 0;
    const H = env.heroes();
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h.alive && torchRaisedNear(h, f.actor.x, f.actor.z, CH.breakTorch)) {
        breakChant(frame, 'torch');
        return;
      }
    }
    if (t >= CH.sleepFrom && t < a.S) {
      const st = f.world?.status;
      for (let i = 0; i < H.length; i++) {
        const h = H[i];
        if (!h.alive || Math.hypot(h.actor.x - g.x, h.actor.z - g.z) > CH.radius) continue;
        if (st) st.addSleep(h, CH.sleepPerFrame);
        else bus?.emit('combat:status', { frame, id: h.id, player: h.player, kind: 'sleep', amount: CH.sleepPerFrame, source: enemy.id });
        g.slept++;
      }
    }
  }

  /** The chant is broken (2 hits / 30 stance / a raised torch / the Elbereth call or Bombadil's song): 40 f open. */
  function breakChant(frame, why) {
    const g = S.song;
    if (g.result) return;
    g.result = why;
    S.counts.broken++;
    cue('songBroken', frame, f.actor.x, f.actor.z, why === 'torch' ? 1 : why === 'spell' ? 2 : 0);
    if (f.alive && f.act.kind === 'attack' && f.act.name === 'chant') {
      endAction(f, frame);
      startEnemyReaction(f, 'flinch', frame, CH.broken, 'chantBroken');
    }
    S.move = null;
    S.next = null;
  }

  /** #8's flare on every hero torch within reach (player.js reads fighter.torchFlare). */
  function setFlare(k) {
    const H = env.heroes();
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      const near = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= QU.radius;
      h.torchFlare = near && torchLit(h) ? k : 0;
    }
  }

  // --- W-22 #6 / #7: what it calls up (the actor world's public spawn; async — they appear a step or two later)
  const alive = (list) => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].removed || !list[i].fighter.alive) list.splice(i, 1);
    return list.length;
  };
  function nearBarrow() {
    const B = barrowSites();
    if (!B) return false;
    for (let i = 0; i < B.length; i++) if (Math.hypot(B[i].x - f.actor.x, B[i].z - f.actor.z) <= (B[i].r ?? 0) + SU.barrowRadius) return true;
    return false;
  }
  let pendingSummons = 0;
  const pending = { arms: 0, shades: 0 };
  function spawnSummoned(type, o, list) {
    const W = ctx?.actors;
    if (!W || !W.spawnEnemy) return;
    const key = list === S.arms ? 'arms' : 'shades';
    pendingSummons++;
    pending[key]++;
    W.spawnEnemy(type, o).then((e) => {
      pendingSummons--;
      pending[key]--;
      if (enemy.removed || !f.alive) {
        W.despawn(e);
        return;
      }
      e.summoned = true;
      e.summoner = enemy;
      list.push(e);
    }).catch((err) => {
      pendingSummons--;
      pending[key]--;
      console.warn(`wight: ${type} not summoned`, err);
    });
  }
  let summonN = 0;
  function sendArm(frame) {
    if (alive(S.arms) + pending.arms >= SU.max) return;
    const a = f.actor;
    // where its left hand touched the ground: in front, a little to its left (the character's +x)
    const x = a.x + Math.sin(a.yaw) * SU.at[1] + Math.cos(a.yaw) * SU.at[0];
    const z = a.z + Math.cos(a.yaw) * SU.at[1] - Math.sin(a.yaw) * SU.at[0];
    spawnSummoned(SU.type, { x, z, yaw: a.yaw, aware: true, id: `${enemy.id}-hand-${++summonN}` }, S.arms);
    cue('armOut', frame, x, z);
  }
  function summonShades(frame, want = 0) {
    const n = want || Math.min(ME.count, ME.maxAlive - alive(S.shades) - pending.shades);
    const h = brain.target;
    if (n <= 0 || !h) return;
    // on the hero's flanks, seen from the wight: ±75° off the hero → wight line, 3.2 m out (closer if a wall is there)
    const base = yawOf(f.actor.x - h.actor.x, f.actor.z - h.actor.z);
    for (let k = 0; k < n; k++) {
      const y = base + (k === 0 ? 1 : -1) * ME.sideDeg * D2R;
      DIR.x = Math.sin(y);
      DIR.y = 0;
      DIR.z = Math.cos(y);
      P0.x = h.actor.x;
      P0.y = h.actor.y + 1;
      P0.z = h.actor.z;
      const hit = env.phys && env.phys.raycast ? env.phys.raycast(P0, DIR, ME.ring + 0.6) : null;
      const r = hit && hit.hit ? Math.max(1.2, hit.dist - 0.6) : ME.ring;
      const x = h.actor.x + DIR.x * r;
      const z = h.actor.z + DIR.z * r;
      spawnSummoned(ME.type, { x, z, yaw: yawOf(h.actor.x - x, h.actor.z - z), mode: k === 0 ? 'spear' : 'sword', aware: true, id: `${enemy.id}-shade-${++summonN}` }, S.shades);
    }
    cue('shades', frame, h.actor.x, h.actor.z, n);
  }
  /** QA: the summoned ones (alive) and the spawns still on their way. */
  brain.summoned = () => ({ arms: alive(S.arms), shades: alive(S.shades), pending: pendingSummons });

  /** Which W-22 move now (TERV 6.5 conditions; data weights.special), or null. */
  function pickSpecial(frame, b) {
    if (!brain.specials) return null;
    const W = def.weights.special;
    let r = rng().next() * 100;
    const H = env.heroes();
    let lit = false;
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h.alive && torchPlace(h) !== 'none' && torchLit(h) && Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= QU.radius) lit = true;
    }
    const ok = {
      quench: frame >= S.readyAt.quench && lit,
      chant: frame >= S.readyAt.chant && b.dist > CH.minDist && b.dist <= CH.radius,
      memory: frame >= S.readyAt.memory && alive(S.shades) + pending.shades < ME.maxAlive && b.dist <= 14,
      summon: frame >= S.readyAt.summon && alive(S.arms) + pending.arms < SU.max && nearBarrow(),
    };
    for (const k of SPECIALS) {
      if (!ok[k]) continue;
      r -= W[k];
      if (r < 0) return k;
    }
    return null;
  }

  function clipMark(name, mark, fallback) {
    const j = lib && lib.json ? lib.json.get(name) : null;
    const v = j && j.marks ? j.marks[mark] : undefined;
    return typeof v === 'number' ? v : fallback;
  }

  // --- #5: melting into the fog
  const P0 = { x: 0, y: 0, z: 0 };
  const DIR = { x: 0, y: 0, z: 0 };
  function pickSpot() {
    const g = S.fog;
    const h = brain.target || f.aiTarget;
    if (!h) {
      g.destX = f.actor.x;
      g.destZ = f.actor.z;
      g.destYaw = f.actor.yaw;
      return;
    }
    // behind the hero; if a wall is in the way: its left, its right, then in front (the first free one)
    const yaws = [Math.PI, Math.PI / 2, -Math.PI / 2, 0];
    let bx = 0;
    let bz = 0;
    let best = -1;
    for (let i = 0; i < yaws.length; i++) {
      const y = h.actor.yaw + yaws[i];
      DIR.x = Math.sin(y);
      DIR.y = 0;
      DIR.z = Math.cos(y);
      P0.x = h.actor.x;
      P0.y = h.actor.y + 1;
      P0.z = h.actor.z;
      const hit = env.phys && env.phys.raycast ? env.phys.raycast(P0, DIR, FOG.behind + def.radius + 0.2) : null;
      const free = hit && hit.hit ? hit.dist - def.radius - 0.2 : FOG.behind;
      if (free > best) {
        best = free;
        bx = h.actor.x + DIR.x * Math.min(FOG.behind, free);
        bz = h.actor.z + DIR.z * Math.min(FOG.behind, free);
      }
      if (free >= FOG.behind) break;
    }
    g.destX = bx;
    g.destZ = bz;
    g.destYaw = yawOf(h.actor.x - bx, h.actor.z - bz);
  }

  function tickFog(frame, a, t, at) {
    const g = S.fog;
    const appearAt = FOG.melt + g.travel;
    const ringAt = appearAt - FOG.ringLead;
    if (at(0)) {
      cue('silence', frame, f.actor.x, f.actor.z, -12);
      S.silentUntil = frame + a.S + 30;
    }
    if (!g.rung && t >= ringAt) {
      g.rung = true;
      pickSpot();
      cue('ring', frame, g.destX, g.destZ);
      fx.ring(g.destX, f.actor.y, g.destZ, true);
    }
    if (t < FOG.melt) {
      g.phase = 'melt';
      S.fade = clamp01((t + 1) / FOG.melt);
      a.invulnerable = t >= FOG.goneFrom;
    } else if (t < appearAt) {
      if (g.phase !== 'gone') {
        g.phase = 'gone';
        enemy.actor.lockable = false;
      }
      S.fade = 1;
      a.invulnerable = true;
    } else {
      if (g.phase !== 'appear') {
        g.phase = 'appear';
        if (!g.rung) pickSpot();
        enemy.teleport(g.destX, g.destZ, g.destYaw);
        if (has('wight_fog_appear')) {
          enemy.anim.play('wight_fog_appear', { blend: 1 });
          enemy.base = 'wight_fog_appear';
        }
        enemy.actor.lockable = true;
      }
      const k = t - appearAt;
      S.fade = 1 - clamp01((k + 1) / FOG.appear);
      a.invulnerable = k < FOG.backAt;
      // it re-forms facing the hero
      const h = brain.target;
      if (h) f.actor.yaw = yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
    }
    if (t >= a.S - 1 && !S.next) {
      // TERV 6.5: then always #1 or #3
      const d = brain.dist;
      const canGrab = d <= atk.grab.reach + atk.grab.step + (brain.target?.radius ?? 0.35);
      const pick = g.follow || (canGrab && rng().next() < 0.5 ? 'grab' : 'sweep');
      S.next = { name: pick === 'grab' && !canGrab ? 'sweep' : pick, delay: 0 };
    }
  }

  function endFog() {
    const g = S.fog;
    g.phase = null;
    S.fade = 0;
    enemy.actor.lockable = true;
    fx.ring(0, 0, 0, false);
  }

  // --- W-22: the night patrol on its own spline (spawn option `patrol`, the sandbox's `&patrol=1`): 0.8 m/s (× 1.5 in
  //     fog), a 3 s stop to listen every 20 s; its home (the leash anchor, the return target) walks with it. The level's
  //     population (W-20c) walks it point to point through 'return' instead — that walk takes the patrol speed too.
  const PT = { x: 0, z: 0 };
  {
    const src = opts.patrol || (P && P.get('patrol') === '1' ? TEST_PATROL : null);
    if (src && src.points && src.points.length >= 2) {
      const sp = samplePatrol(src.points, src.closed !== false, PA.sample);
      // start at the spline point nearest to the spawn (the sandbox's test loop: it is moved there)
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < sp.xs.length; i++) {
        const d = Math.hypot(sp.xs[i] - f.actor.x, sp.zs[i] - f.actor.z);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      S.patrol = { sp, u: sp.cum[best], speed: src.speed ?? PA.speed, listenEvery: src.listenEveryS ? Math.round(src.listenEveryS * 60) : PA.listenEvery, listenAt: PA.listenEvery, listenUntil: -1, walked: 0, dir: 1 };
      if (src === TEST_PATROL) enemy.teleport(sp.xs[best], sp.zs[best], f.actor.yaw);
      enemy.spawn.x = sp.xs[best];
      enemy.spawn.z = sp.zs[best];
    }
  }
  const walkSpeed = (v) => v * (S.inFog ? PA.fogMul : 1);
  function stepPatrol(frame) {
    const pt = S.patrol;
    if (frame < pt.listenUntil) {
      // standing, listening: the hood turns slowly (its upper-body clip)
      return;
    }
    if (pt.listenAt <= 0) {
      pt.listenAt = pt.listenEvery;
      pt.listenUntil = frame + PA.listenFor;
      S.counts.listens++;
      cue('listen', frame);
      if (has('wight_listen')) enemy.anim.playUpper('wight_listen', { fade: 12 });
      return;
    }
    pt.listenAt--;
    const sp = pt.sp;
    patrolAt(sp, pt.u, PT);
    const a = f.actor;
    const off = Math.hypot(PT.x - a.x, PT.z - a.z);
    const v = walkSpeed(pt.speed);
    // on the line: the point slides ahead at the walk speed; off it (after a fight), it glides back to it first
    if (off < 0.6) {
      pt.u += (v / 60) * pt.dir;
      if (!sp.closed && (pt.u >= sp.len || pt.u <= 0)) pt.dir = -pt.dir;
      pt.walked += v / 60;
      patrolAt(sp, pt.u + pt.dir * 0.8, PT);
    }
    const dx = PT.x - a.x;
    const dz = PT.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    enemy.want.vx = (dx / d) * v;
    enemy.want.vz = (dz / d) * v;
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
    patrolAt(sp, pt.u, PT);
    enemy.spawn.x = PT.x;
    enemy.spawn.z = PT.z;
  }

  /** Is (x, z) on land it never steps on (TERV 6.5: Bombadil's — Z01)? */
  function forbidden(x, z) {
    const N = opts.noGo || def.noGo;
    for (let i = 0; i < N.length; i++) if (Math.hypot(x - N[i].x, z - N[i].z) <= N[i].r) return true;
    return false;
  }

  // --- the decision (replaces the generic combat of brain.js; perception numbers are the wight's own)
  function decide(b, frame) {
    const t = b.target;
    const SN = def.senses;
    if (S.hold) {
      stepHold(frame);
      return;
    }
    switch (b.state) {
      case 'idle': {
        if (S.patrol && !b.passive) stepPatrol(frame);
        if (!t) return;
        const seen = b.seen && b.dist <= SN.sight && Math.abs(b.angle) <= SN.halfDeg * D2R;
        const heard = b.dist <= SN.hearing && (t.act.kind === 'attack' || t.sprintFrames > 0);
        if (seen || heard) {
          b.state = 'alert';
          b.alertUntil = frame + SN.alertFrames;
          f.unaware = false;
          b.lastSeen = frame;
          if (S.patrol) S.patrol.listenUntil = -1;
        }
        return;
      }
      case 'alert':
        b.face(t);
        if (frame >= b.alertUntil) b.state = 'combat';
        return;
      case 'return': {
        const sp = enemy.spawn;
        const dx = sp.x - f.actor.x;
        const dz = sp.z - f.actor.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.4) {
          b.state = 'idle';
          f.hp = f.hpMax;
          return;
        }
        // W-22: it glides home (and from patrol point to patrol point) at the patrol's pace, × 1.5 in fog
        const v = walkSpeed(S.patrol ? S.patrol.speed : PA.speed);
        enemy.want.vx = (dx / d) * v;
        enemy.want.vz = (dz / d) * v;
        enemy.want.yaw = yawOf(dx, dz);
        enemy.want.turn = true;
        return;
      }
      default:
        break;
    }
    if (!t) {
      b.state = 'return';
      return;
    }
    if (Math.hypot(f.actor.x - enemy.spawn.x, f.actor.z - enemy.spawn.z) > leash && isFree(f)) {
      env.tokens.drop(enemy);
      b.token = false;
      b.state = 'return';
      return;
    }
    if (!isFree(f)) return;
    if (S.forced) {
      const q = S.forced;
      S.forced = null;
      if (startMove(q.name, frame, q.o)) return;
    }
    // a queued follow-up starts in the very step the previous action ended (no idle frame in between)
    if (S.next) {
      const n = S.next;
      S.next = null;
      const name = n.name;
      if (name === 'sword1' || name === 'sword2' || name === 'grab' || name === 'sweep') {
        if (startMove(name, frame, n)) {
          if (name === 'sword2') S.comboSweep = true;
          return;
        }
      }
    }
    if (S.comboSweep) {
      // #2 → #3 if the hero stayed within 2 m
      S.comboSweep = false;
      if (b.dist <= def.combos.sweepAfterSwordWithin && Math.abs(b.angle) <= 60 * D2R && startMove('sweep', frame)) return;
    }
    b.face(t);
    if (b.passive) return;
    // W-22: the far moves first (their own conditions and cooldowns)
    if (frame >= S.thinkAt) {
      const sp = pickSpecial(frame, b);
      if (sp && startMove(sp, frame)) return;
    }
    // W-22 (TERV 6.5 MI): in torchlight it comes no closer than 4 m → #5 or #4 (#8 is among the far moves above)
    if (S.torch && brain.torchAware) {
      if (frame >= S.thinkAt) {
        S.thinkAt = frame + WIGHT_AI.think;
        if (frame >= S.fogReadyAt && startMove('fogMelt', frame)) return;
        if (brain.specials && frame >= S.readyAt.chant && b.dist > CH.minDist && b.dist <= CH.radius && startMove('chant', frame)) return;
      }
      const keep = def.torch.keepAway;
      const d = b.dist;
      let v = 0;
      if (d < keep) v = -def.move.walk; //                  it backs away from the flame
      else if (d > keep + WIGHT_AI.keepBand) v = def.move.walk;
      if (v) {
        enemy.want.vx = ((t.actor.x - f.actor.x) / d) * v;
        enemy.want.vz = ((t.actor.z - f.actor.z) / d) * v;
      }
      return;
    }
    const r = t.radius ?? 0.35;
    const inGrab = b.dist <= atk.grab.reach + r + WIGHT_AI.slack;
    const inSword = b.dist <= atk.sword1.reach + r + WIGHT_AI.slack;
    const inSweep = b.dist <= atk.sweep.reach + r - 0.3;
    const token = b.token || b.request(frame);
    if (frame >= S.thinkAt) {
      const facing = Math.abs(b.angle) <= WIGHT_AI.faceDeg * D2R;
      const band = inGrab ? 'close' : inSword ? 'mid' : inSweep ? 'far' : b.dist > FOG.minDist ? 'away' : null;
      const table = band === 'away' && S.inFog ? FOG_AWAY : band ? def.weights[band] : null;
      const pick = table ? weighted(table, frame) : 'approach';
      if (pick === 'fogMelt') {
        if (startMove('fogMelt', frame)) return;
      } else if (pick && pick !== 'approach' && facing && token) {
        if (startMove(pick, frame)) return;
      }
      S.thinkAt = frame + WIGHT_AI.think;
    }
    // drifting: towards the hero with a token (or to get one), hovering without
    const want = token ? WIGHT_AI.stopAt : WIGHT_AI.hover;
    const d = b.dist;
    if (d > want + 0.15) {
      const v = d > WIGHT_AI.chargeFrom ? def.move.charge : def.move.walk;
      const k = Math.min(1, (d - want) / 0.5);
      enemy.want.vx = ((t.actor.x - f.actor.x) / d) * v * k;
      enemy.want.vz = ((t.actor.z - f.actor.z) / d) * v * k;
    }
  }
  const FOG_AWAY = Object.freeze({ fogMelt: def.fog.awayMeltWeight, approach: 100 - def.fog.awayMeltWeight });

  function weighted(table, frame) {
    let total = 0;
    for (const k in table) if (k !== 'fogMelt' || frame >= S.fogReadyAt) total += table[k];
    if (total <= 0) return null;
    let x = rng().next() * total;
    for (const k in table) {
      if (k === 'fogMelt' && frame < S.fogReadyAt) continue;
      x -= table[k];
      if (x <= 0) return k;
    }
    return null;
  }

  // --- W-22 D-11: banished, not killed — the 90 f unravelling (the shriek into the ground, the shroud to mist), its
  //     false memories fade with it, 'wight:banished' { id, frame, x, z, returns } for the level (W-20c population.js
  //     keeps E-30 away once flags.treasureScattered is set; wightReturns() is the rule)
  function banish(frame) {
    const flags = ctx?.progression?.state?.world?.flags || null;
    const returns = wightReturns(opts.returns ?? true, flags);
    S.banished = { frame, returns };
    S.counts.banished++;
    for (let i = 0; i < S.shades.length; i++) S.shades[i].brain?.torch?.(1); // they unravel within their torch time
    cue('banish', frame);
    bus?.emit('wight:banished', { id: enemy.id, frame, x: f.actor.x, z: f.actor.z, returns });
  }

  // --- every step (also while dead): telegraph timeline, fx levels, the jingle, the stance overlay
  const step0 = brain.step;
  brain.step = (frame) => {
    // W-22: the fog (TERV 6.5 "ködben × 1,5") and the torchlight, read before the decision
    S.fogAmt = ctx ? fogOf(ctx) : 0;
    const wasFog = S.inFog;
    S.inFog = S.fogAmt >= def.fog.on;
    if (S.inFog && !wasFog && S.fogReadyAt > frame) S.fogReadyAt = frame + Math.round((S.fogReadyAt - frame) * def.fog.meltCooldownMul);
    const t0 = brain.target;
    S.torch = !!(t0 && t0.alive && torchPlace(t0) === 'hand' && torchLit(t0));
    step0(frame);
    if (S.hold && (!f.alive || f.act.kind !== 'attack')) release(frame, true);
    if (!f.alive) {
      if (S.deadAt < 0) {
        S.deadAt = frame;
        if (S.move === 'fogMelt') endFog();
        if (S.move === 'quench') setFlare(0);
        S.move = null;
        S.next = null;
        banish(frame);
      }
      S.eyeTarget = -1;
      S.fade = clamp01((frame - S.deadAt) / def.banish.frames);
      S.vapour = S.breath = S.glint = 0;
    } else {
      tickMove(frame);
      if (keepShades && frame % 30 === 0 && brain.target) {
        const need = keepShades - alive(S.shades) - pending.shades;
        if (need > 0) summonShades(frame, need);
      }
      // its chain jingles every 1.2 s while it is aware and not gone silent (TERV 6.5 "Hang")
      if (brain.state !== 'idle' && frame >= S.jingleAt && frame >= S.silentUntil && !S.move) {
        S.jingleAt = frame + def.jingleEvery;
        cue('chain', frame, f.actor.x, f.actor.z, 0.5);
      }
      // free: the hunched, reaching stance over the walk (upper-body layer) — the listening pause keeps its own clip
      const listening = S.patrol && frame < S.patrol.listenUntil;
      if (f.act.kind === 'idle' && !listening && has('wight_stance')) {
        const up = enemy.anim.upper;
        if (!up.clip || up.clip.name !== 'wight_stance' || up.target === 0) enemy.anim.playUpper('wight_stance', { fade: 10 });
      }
      // TERV 6.5 Leash: never onto Bombadil's land — a walk wish into it stops (in a fight: it gives up, goes home)
      const w = enemy.want;
      if ((w.vx || w.vz) && forbidden(f.actor.x + w.vx * WIGHT_AI.noGoLook, f.actor.z + w.vz * WIGHT_AI.noGoLook)) {
        w.vx = 0;
        w.vz = 0;
        if (brain.state === 'combat' && isFree(f)) {
          env.tokens.drop(enemy);
          brain.token = false;
          brain.state = 'return';
        }
      }
    }
    // the chant's wall and #7's blue screen edge
    const singing = S.move === 'chant' && f.alive;
    S.wall = singing ? clamp01((S.song.t + 1) / CH.wallRise) : Math.max(0, S.wall - 1 / WIGHT_AI.wallFall);
    const remembering = S.move === 'memory' && f.alive && f.act.t < ME.S;
    S.edge = remembering ? Math.min(1, S.edge + 1 / WIGHT_AI.memoryEdge) : Math.max(0, S.edge - 1 / WIGHT_AI.memoryEdge);
    const e = S.eyeTarget;
    S.eye += e > S.eye ? Math.min(e - S.eye, 1 / WIGHT_AI.eyeRise) : Math.max(e - S.eye, -1 / WIGHT_AI.eyeFall);
    enemy.dither = S.fade;
    fx.update(S, frame);
  };

  // the banished body sinks into the ground while it unravels (render only: the body is dead, nothing collides)
  const render0 = enemy.render;
  if (render0) {
    enemy.render = (alpha, cam) => {
      render0(alpha, cam);
      if (S.deadAt >= 0 && enemy.root) enemy.root.position.y -= def.banish.sink * S.fade;
    };
  }

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    fx.dispose();
    if (S.hold) release(env.frame ?? 0, true);
    dispose0();
  };
  return brain;
}

// ---------------------------------------------------------------------------------------------------- fx meshes

/**
 * The wight's own telegraph meshes: two eye lights in the hood (head bone), dark vapour on the grasping hand, the
 * breath fan of the cold sweep, a glint on the blade, the ring mark on the ground. three.js is loaded on demand, so
 * this module also runs in node tests (no fx there).
 */
function createFx(enemy, def) {
  const st = { ready: false, eyes: [], eyeMat: null, vapour: null, vapMat: null, fan: null, fanMat: null, glint: null, glintMat: null, ring: null, ringMat: null, sweepU: -1, sweepRow: null, shown: {}, wall: null, wallMat: null, wallPos: null, edgeEl: null };
  const api = {
    state: st,
    /** W-22: the chant's fog wall is centred where the song starts. */
    wallAt(x, y, z) {
      st.wallPos = [x, y, z];
      if (st.wall) st.wall.position.set(x, y - 0.1, z);
    },
    sweepTo(u, row) {
      st.sweepU = u;
      st.sweepRow = row;
    },
    ring(x, y, z, on) {
      st.ringOn = on;
      st.ringAge = 0;
      if (st.ring) {
        st.ring.visible = on;
        st.ring.position.set(x, y + 0.04, z);
      } else st.ringPos = [x, y + 0.04, z];
    },
    update(S, frame) {
      if (!st.ready) return;
      const E = def.eyes;
      const vis = 1 - S.fade;
      // eyes: base 2.0, up to `glow` at a telegraph; dimmer when the light is on the blade; out when it is gone
      const lvl = S.eye >= 0 ? E.base + (E.glow - E.base) * S.eye : E.base * (1 + S.eye);
      const k = Math.max(0, lvl) * (vis > 0.15 ? 1 : vis / 0.15);
      if (k !== st.shown.eye) {
        st.shown.eye = k;
        st.eyeMat.color.copy(st.eyeColor).multiplyScalar(k);
        const s = 1 + 0.8 * Math.max(0, S.eye);
        for (const m of st.eyes) {
          m.scale.setScalar(s);
          m.visible = k > 0.02;
        }
      }
      if (S.vapour !== st.shown.vap) {
        st.shown.vap = S.vapour;
        st.vapour.visible = S.vapour > 0.02 && vis > 0.3;
        st.vapMat.opacity = 0.75 * S.vapour;
        st.vapour.scale.setScalar(0.5 + 0.9 * S.vapour);
      }
      if (st.vapour.visible) st.vapour.rotation.y = frame * 0.11;
      if (S.glint !== st.shown.glint) {
        st.shown.glint = S.glint;
        st.glint.visible = S.glint > 0.02;
        st.glintMat.color.copy(st.eyeColor).multiplyScalar(0.6 + 3.4 * S.glint);
      }
      const b = S.breath;
      if (b !== st.shown.breath || st.sweepU !== st.shown.u) {
        st.shown.breath = b;
        st.shown.u = st.sweepU;
        st.fan.visible = b > 0.02;
        if (st.fan.visible) {
          const row = st.sweepRow || def.attacks.sweep;
          const half = (row.arc.deg * D2R) / 2;
          if (st.sweepU < 0) {
            // the telegraph: a short breath over the whole cone, growing
            st.fan.rotation.y = 0;
            st.fan.scale.set(Math.tan(half) * 1.6 * (0.4 + b), 1, 1.6 * (0.4 + b));
            st.fanMat.opacity = 0.08 * b;
          } else {
            // the sweep: a 30° fan of the full reach, left → right
            const th = half - 2 * half * st.sweepU;
            st.fan.rotation.y = th;
            st.fan.scale.set(Math.tan(15 * D2R) * row.reach, 1, row.reach);
            st.fanMat.opacity = 0.16 * b;
          }
        }
      }
      // W-22: the chant's fog wall rises on the 12 m rim (its height and opacity follow S.wall)
      if (S.wall !== st.shown.wall) {
        st.shown.wall = S.wall;
        st.wall.visible = S.wall > 0.01;
        st.wall.scale.set(1, Math.max(0.01, S.wall), 1);
        st.wallMat.opacity = 0.55 * Math.min(1, S.wall * 1.4);
      }
      if (st.wall.visible) st.wallTex.offset.x = (frame * 0.0009) % 1;
      // W-22 #7: the screen's edge turns blue (a DOM overlay: no render pass)
      if (S.edge !== st.shown.edge) {
        st.shown.edge = S.edge;
        const el = edgeOverlay(st);
        if (el) el.style.opacity = (0.85 * S.edge).toFixed(3);
      }
      if (st.ringOn) {
        st.ringAge++;
        const p = 0.5 + 0.5 * Math.sin(st.ringAge * 0.4);
        st.ringMat.opacity = 0.35 + 0.4 * p;
        st.ring.scale.setScalar(1 + 0.08 * p);
      }
    },
    dispose() {
      if (st.ring) st.ring.removeFromParent();
      if (st.wall) st.wall.removeFromParent();
      if (st.edgeEl) st.edgeEl.style.opacity = '0';
      for (const m of [st.eyeMat, st.vapMat, st.fanMat, st.glintMat, st.ringMat, st.wallMat]) m?.dispose?.();
    },
  };
  if (!enemy.root || !enemy.character) return api;
  import('three').then((THREE) => {
    if (enemy.removed) return;
    const E = def.eyes;
    const bones = enemy.character.bones;
    const head = bones.get('head');
    st.eyeColor = new THREE.Color(E.color);
    st.eyeMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone().multiplyScalar(E.base), fog: false });
    const eg = new THREE.SphereGeometry(E.radius, 10, 8);
    for (const p of [E.l, E.r]) {
      const m = new THREE.Mesh(eg, st.eyeMat);
      m.name = 'wight-eye';
      m.position.set(p[0], p[1], p[2]);
      head?.add(m);
      st.eyes.push(m);
    }
    // dark vapour: three dark blobs turning round the left hand
    st.vapMat = new THREE.MeshBasicMaterial({ color: 0x040507, transparent: true, opacity: 0, depthWrite: false });
    st.vapour = new THREE.Group();
    st.vapour.name = 'wight-vapour';
    const vg = new THREE.SphereGeometry(0.11, 10, 8);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(vg, st.vapMat);
      const a = (i / 3) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.07, (i - 1) * 0.05, Math.sin(a) * 0.07);
      m.scale.set(1, 0.8 + 0.2 * i, 1);
      st.vapour.add(m);
    }
    st.vapour.visible = false;
    (bones.get('fist_l') || bones.get('hand_l'))?.add(st.vapour);
    // the blade glint: a thin cold streak along the steel (weapon_r socket: −z is the blade)
    st.glintMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone(), fog: false });
    st.glint = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 1.0), st.glintMat);
    st.glint.name = 'wight-glint';
    st.glint.position.set(0, 0, -0.78);
    st.glint.visible = false;
    enemy.character.sockets.get('weapon_r')?.add(st.glint);
    // the breath fan: a unit wedge (±45° → scaled) in the root's space at mouth height, two layers
    const fanGeo = new THREE.BufferGeometry();
    const pos = [];
    const N = 10;
    for (const y of [1.25, 1.7]) {
      for (let i = 0; i < N; i++) {
        const a0 = -1 + (2 * i) / N;
        const a1 = -1 + (2 * (i + 1)) / N;
        pos.push(0, y, 0.3, a0, y - 0.1, 1, a1, y - 0.1, 1);
      }
    }
    fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    st.fanMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcfe8ff).multiplyScalar(1.2), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    st.fan = new THREE.Mesh(fanGeo, st.fanMat);
    st.fan.name = 'wight-breath';
    st.fan.frustumCulled = false;
    st.fan.visible = false;
    enemy.root.add(st.fan);
    // the ring mark where it will re-form
    st.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcfe8ff).multiplyScalar(2.5), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false });
    st.ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 28), st.ringMat);
    st.ring.name = 'wight-ring';
    st.ring.rotation.x = -Math.PI / 2;
    st.ring.visible = !!st.ringOn;
    if (st.ringPos) st.ring.position.set(st.ringPos[0], st.ringPos[1], st.ringPos[2]);
    (enemy.ctx?.scene || enemy.root.parent)?.add(st.ring);
    // W-22: the chant's fog wall — an open cylinder on the circle's rim (r 12 m, 2.6 m high at full), pale mist with a
    // soft top and bottom (a small alpha texture, scrolling); fog-affected like the world, no depth write, one draw
    const C = def.chant;
    const tw = 64;
    const th = 16;
    const data = new Uint8Array(tw * th * 4);
    for (let j = 0; j < th; j++) {
      const v = j / (th - 1);
      const band = Math.sin(Math.PI * Math.min(1, v * 1.15)) ** 0.8; // soft bottom, a fading top
      for (let i = 0; i < tw; i++) {
        const n = 0.62 + 0.38 * Math.sin((i / tw) * Math.PI * 6 + Math.sin(i * 1.7) * 0.8) * Math.cos(v * 3.1 + i * 0.37);
        const k = (j * tw + i) * 4;
        data[k] = 210;
        data[k + 1] = 220;
        data[k + 2] = 228;
        data[k + 3] = Math.round(255 * Math.max(0, Math.min(1, band * n)));
      }
    }
    st.wallTex = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
    st.wallTex.wrapS = THREE.RepeatWrapping;
    st.wallTex.repeat.set(5, 1);
    st.wallTex.magFilter = THREE.LinearFilter;
    st.wallTex.needsUpdate = true;
    st.wallMat = new THREE.MeshBasicMaterial({ color: 0xc4ced6, map: st.wallTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const wg = new THREE.CylinderGeometry(C.radius, C.radius, 2.6, 72, 1, true);
    wg.translate(0, 1.3, 0);
    st.wall = new THREE.Mesh(wg, st.wallMat);
    st.wall.name = 'wight-chant-wall';
    st.wall.visible = false;
    st.wall.renderOrder = 3;
    if (st.wallPos) st.wall.position.set(st.wallPos[0], st.wallPos[1] - 0.1, st.wallPos[2]);
    (enemy.ctx?.scene || enemy.root.parent)?.add(st.wall);
    st.ready = true;
  }).catch((err) => console.warn('wight: fx not created', err));
  return api;
}

/** W-22 #7: the blue screen edge — one shared fixed DOM overlay (a radial gradient; the compositor fades it). */
function edgeOverlay(st) {
  if (st.edgeEl) return st.edgeEl;
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('wight-memory-edge');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wight-memory-edge';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;transition:opacity .12s linear;'
      + 'background:radial-gradient(ellipse at center, rgba(40,70,140,0) 52%, rgba(60,100,190,.38) 78%, rgba(90,140,230,.7) 100%);';
    document.body.appendChild(el);
  }
  st.edgeEl = el;
  return el;
}

// ---------------------------------------------------------------------------------------------------- sound stand-in

/**
 * A tiny WebAudio stand-in for the wight's cues until W-22 brings its sound set: chain jingle, ring-chime, low chant,
 * cold sigh; 'silence' needs no sound (the jingle stops — the AI does that). Off in QA / bench pages, on software
 * renderers and with `&mute=1`; the context is created only after a user gesture.
 */
function createSound(ctx, env) {
  if (!ctx || typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext)) return null;
  const P = ctx.params;
  if (!P || P.get('qa') === '1' || P.has('bench') || P.get('mute') === '1' || P.has('replay')) return null;
  let ac = null;
  let noise = null;
  const ensure = () => {
    if (ac) return ac.state === 'running';
    if (ctx.softwareRenderer || !navigator.userActivation || !navigator.userActivation.hasBeenActive) return false;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const n = ac.sampleRate;
    noise = ac.createBuffer(1, n, n);
    const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return ac.state === 'running';
  };
  const ping = (freq, t0, dur, gain, type = 'sine') => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  };
  return {
    play(name, x, z, value) {
      // W-10: the hit-feel system plays the cues from the common sound bank (src/combat/hit.js CUES) — one mix, one mute
      if (ctx.feel && ctx.feel.handlesCues) return;
      if (!ensure()) return;
      const h = env.heroes()[0];
      const d = h ? Math.hypot(h.actor.x - x, h.actor.z - z) : 0;
      const vol = Math.max(0, 1 - d / 30);
      if (vol <= 0) return;
      const t = ac.currentTime + 0.005;
      switch (name) {
        case 'chain': {
          const g = (value ? 0.03 : 0.07) * vol;
          for (let i = 0; i < 6; i++) ping(2600 + Math.random() * 3400, t + Math.random() * 0.22, 0.12 + Math.random() * 0.1, g);
          break;
        }
        case 'ring':
          ping(1975, t, 1.1, 0.12 * vol);
          ping(3120, t, 0.7, 0.05 * vol);
          break;
        case 'chant':
          ping(98, t, 0.3 + value / 60, 0.1 * vol, 'sawtooth');
          ping(147, t, 0.3 + value / 60, 0.05 * vol, 'triangle');
          break;
        case 'song':
        case 'memory':
          ping(73, t, value ? value / 60 : 1.0, 0.09 * vol, 'sawtooth');
          ping(110, t, value ? value / 60 : 1.0, 0.05 * vol, 'triangle');
          break;
        case 'sigh': {
          const s = ac.createBufferSource();
          s.buffer = noise;
          const bp = ac.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 3000;
          bp.Q.value = 0.8;
          const g = ac.createGain();
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.09 * vol, t + 0.2);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
          s.connect(bp).connect(g).connect(ac.destination);
          s.start(t);
          s.stop(t + 0.8);
          break;
        }
        default:
          break;
      }
    },
  };
}
