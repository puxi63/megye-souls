// The population of the Barrow-downs (W-20c; TERV 3.5): E-01…E-35 of area.json `population`, spawned through the actor
// world's public API (actors.spawnEnemy) — no enemy file is touched. What it adds on top of the enemies' own AI:
//   time       an entry is present by the time of day: always · night · mistNight (the misty afternoon and the night);
//              a change of the time brings the new ones in (and sends the ones out of their time away when unseen).
//   after      E-02 lies among the bones only once E-01 is dead (it rises when the hero comes close: the AI's #7).
//   patrol     a beat of map points (ping-pong) or a closed spline of `patrols` (E-30, E-31): the enemy's home
//              (`enemy.spawn`) walks along it and the brain's own "return" brings the body after it; while walking, a
//              sight / hearing check of its own alerts it (the brain does not look around on a return); the wights stop
//              every `listenEveryS` s to listen (3 s).
//   ceiling    the crawling hands E-25, E-26 (K-20): they wait on the ceiling — the brain passive, the palm frame put on
//              the ceiling through the animator's override (the hand's own surface frame, W-15), the body held under the
//              ceiling out of the hero's way — and drop when the hero walks under them (or strikes them).
//   drops      the guaranteed items of TERV 3.7 (E-01 the round shield, E-16 the greatsword, E-34 the Cardolan mail,
//              E-35 the bronze circlet) at the remains (the progression's ground loot) until the hero owns them.
//   respawn    D-13: a rest / "Újra" (`progression:enemiesReset`) brings every killed one back except the one-time
//              elites (`elite.once` → the progression's deadForever) and E-30 once the great barrow's treasure is
//              scattered (`flags.treasureScattered`, W-24).
//   streaming  every entry is spawned at the load (so the warm-up compiles every program; the programs are pinned
//              then), and afterwards only the entries near the hero stay in the world: an idle one far away goes, an
//              entry coming near is spawned again (one per step). Killed ones stay killed until the next rest.
//   outside    W-20h (K-41): in the mist and at night the barrow-dead (shield, two-handed, guard) follow the hero out of
//              the barrows and across the open downs: while one is alert / fighting, its brain's home (`enemy.spawn`, the
//              leash anchor of brain.js) walks with the hero, held within `leash` m (default ROAM_LEASH) of the entry's
//              anchor (its barrow's mouth from the nav group, or its own point outdoors); when the chase ends the home
//              goes back and the brain walks it there. `population.field` adds the outdoor groups and the patrols
//              between the barrows (time mistNight). By day they stay inside: a home that wandered out comes back, and
//              out in the open daylight the barrow-dead crumble (the AI's own sunlight rule, brain.sunlight(level) — the
//              public per-enemy hook; the Z13 forecourt's "always" pair stands in the great barrow's shade [értelmezés]).
//              The one-time elites (E-34, E-35) stay one-time (the progression's deadForever).
//   by day     W-20h (the user): occasional encounters by day too — crawling hands lurking in cairns, the long grass,
//              under stones, the cart and the body (mode `lurk`: the palm frame held under the ground line through the
//              animator's override, the brain passive; within 3 m (crouching 1.6) or struck it comes up and leaps), and
//              barrow-dead in deep shade (`shade` m around the point: beyond it the sun crumbles them) [értelmezés].
//   mist       K-48: the shades (time `mist`) drift on patrols between the barrows and the standing stones in the fog.
//   bands      W-13d (K-48 / K-52): the brigand bands (time `day`: morning, noon, dawn) of population.field, each entry
//              with its `band` id (passed to the spawn: src/actors/brigand/band.js — the alarm, the ring, the archers);
//              in the mist / at night a member that is not fighting walks to its band's `camp` (population.field.bands)
//              and is taken away there or out of sight; one of each brigand type is warmed up at the load.
// [értelmezés] The progression's `track()` keeps only x / z / yaw / mode and respawns everything on a rest regardless
// of the time of day, so this module keeps the population itself (the progression still credits the xp, rolls the
// drops and marks the one-time elites dead forever on every enemy death).
//
//   const pop = createPopulation(ctx, { area, prog, actors, hero, atmos, groundY, yawOfHeading });
//   await pop.ready;  pop.step(frame) (after actors.step) · pop.entries · pop.stats · pop.byId(id) · pop.dispose()
import * as T from 'three';
import { lootKind, markDeadForever } from '../../progression/state.js';

const TYPE_OF = { 'barrow-wight': 'wight' };
const R_IN = { barrow: 40, out: 64, wight: 100 }; //   spawned when the hero comes this close to the entry's point …
const R_OUT = { barrow: 54, out: 80, wight: 120 }; //  … sent away (idle, unseen) beyond this
const SIGHT = 11; //            the patrol's own look (m) and half-angle
const SIGHT_COS = Math.cos((60 * Math.PI) / 180);
const HEAR = 3.0; //            the patrol hears the hero this close in any direction (a sprint: × 2)
const LISTEN_F = 180; //        the wight's listening pause
/** W-20h day: the lurking hand — sinks under the ground line, wakes within `trigger` m (crouching: `crouch`). */
const LURK = { sink: 0.45, trigger: 3.0, crouch: 1.6 };
const CEIL = { trigger: 1.5, drop: 26, palm: 0.12, body: 0.32, leapWithin: 2.6, leapAt: 30 };

const toMap = (a) => ({ x: a.x, y: -a.z });
/** W-20h: how far (m) from its anchor a barrow-dead may chase the hero in the mist / at night (entry `leash` overrides). */
const ROAM_LEASH = 34;
/** At most this many barrow-dead follow the hero out at once (TERV 3.5 / HÉ 6.4 groups of ≤ 3; the AI, nav and
 * skinning cost of a crowd chasing across the downs — downs-route2 east-night measured it); the rest keep the brain's
 * own 22 m leash. */
const ROAM_MAX = 3;
const ROAMS = /^barrowdead-/;
const DAY = (t) => t === 'morning' || t === 'noon';

export function createPopulation(ctx, o) {
  const { area, prog, actors, hero, atmos, groundY, yawOfHeading } = o;
  const barrowFloorAt = o.barrowFloorAt || (() => null);
  const state = prog.state;
  const W = state.world;
  const flags = W.flags;
  const patrols = new Map((area.patrols?.list || []).map((p) => [p.id, p]));
  // W-13d: the brigand bands of population.field (their camps)
  const bands = area.population?.field?.bands || {};
  const stats = { spawned: 0, despawned: 0, kills: 0, drops: 0, ambushes: 0, resets: 0, live: 0, pinned: 0, roaming: 0, homeBack: 0, bandLeaves: 0 };
  let frameNow = 0;
  let disposed = false;
  let roamers = 0; // W-20h: entries whose home follows the hero now (≤ ROAM_MAX)

  // W-20h: + the outdoor groups and patrols of the mist and the night (area.json population.field)
  const entries = [...(area.population?.list || []), ...(area.population?.field?.list || [])].map((d) => {
    const type = TYPE_OF[d.type] || d.type;
    const pt = d.patrolRef ? patrols.get(d.patrolRef) : null;
    // the wights walk their spline themselves (W-22 spawn option `patrol`); the others' beats are walked here
    const path = type === 'wight' ? null : pt ? pt.points : d.patrol || null;
    const kind = type === 'wight' ? 'wight' : /^z(04|07|10|13)-(?!forecourt)/.test(d.room || '') ? 'barrow' : 'out';
    return {
      d,
      id: d.id,
      type,
      kind,
      path,
      loop: !!pt?.closed,
      listenF: pt?.listenEveryS ? Math.round(pt.listenEveryS * 60) : 0,
      enemy: null,
      spawning: false,
      killed: false,
      // patrol: the next point, walking on our order, the listening pause
      pi: 0,
      dir: 1,
      walking: false,
      lastListen: 0,
      holdUntil: -1,
      // ceiling: 'wait' → 'drop' (frame) → 'free'
      ceil: d.mode === 'ceiling' ? { phase: 'wait', at: -1, floor: 0 } : null,
      // W-20h day: a crawling hand hidden in a cairn / the long grass / under a stone: 'wait' → 'free'
      lurk: d.mode === 'lurk' ? { phase: 'wait', floor: 0 } : null,
      // W-20h: the chase out of the barrow / across the downs (mist, night), the daylight
      roam: ROAMS.test(type),
      leash: d.leash ?? ROAM_LEASH,
      anchor: null,
      away: false,
      sun: null,
      // W-13d: a brigand band member — out of its time (mist / night) it walks to its band's camp and goes
      band: d.band || null,
      camp: d.band ? bands[d.band]?.camp || d.at : null,
      leaving: false,
    };
  });
  const byId = new Map(entries.map((e) => [e.id, e]));
  // W-22 #6 (the wight summons crawling hands within 15 m of a mound): the barrow mounds of the level, world x / z, r m
  const sites = (area.barrowSites || []).map((b) => ({ x: b.at[0], z: -b.at[1], r: b.r }));
  if (sites.length) ctx.barrowSites = sites;

  // --- presence --------------------------------------------------------------------------------------------------
  const timeOk = (e) => {
    const t = atmos.time.state;
    if (e.d.time === 'night') return t === 'night';
    if (e.d.time === 'mistNight') return t === 'mist' || t === 'night';
    if (e.d.time === 'mist') return t === 'mist'; // W-20h / K-48: the shades drift outside in the fog only
    if (e.d.time === 'day') return DAY(t) || t === 'dawn'; // W-13d / K-52: the brigand bands by day
    return true;
  };
  const deadForever = (e) => W.deadForever.includes(e.id);
  const afterOk = (e) => !e.d.after || !!byId.get(e.d.after)?.killed;
  /** Should this entry be in the world at all now (regardless of the distance)? */
  const wanted = (e) => !e.killed && !deadForever(e) && timeOk(e) && afterOk(e);
  const heroMap = () => toMap(hero.actor);
  const distTo = (e, p) => Math.hypot(p.x - e.d.at[0], p.y - e.d.at[1]);

  async function spawn(e) {
    e.spawning = true;
    const [x, y] = e.d.at;
    const opts = { x, z: -y, yaw: yawOfHeading(e.d.yaw ?? 0), id: e.id };
    if (e.d.mode === 'ambush' || e.d.mode === 'wall') opts.mode = e.d.mode;
    if (e.d.band) opts.band = e.d.band; // W-13d: the brigand band (src/actors/brigand/band.js)
    if (e.type === 'wight') {
      // W-22's own spawn options: its spline patrol (0.8 m/s, × 1.5 in fog, listening), the leash, the return rule
      // (E-30 comes back until the great barrow's treasure is scattered, E-31 always)
      const pt = e.d.patrolRef ? patrols.get(e.d.patrolRef) : null;
      if (pt) opts.patrol = { points: pt.points.map((q) => [q[0], -q[1]]), closed: !!pt.closed, speed: pt.speed, listenEveryS: pt.listenEveryS };
      opts.leash = pt?.leash ?? 30;
      opts.returns = e.id === 'E-30' ? 'treasureScattered' : true;
    }
    const en = await actors.spawnEnemy(e.type, opts);
    e.spawning = false;
    if (disposed) return null;
    en.progType = e.type;
    e.enemy = en;
    e.pi = 0;
    e.dir = 1;
    e.walking = false;
    e.holdUntil = -1;
    e.lastListen = frameNow;
    e.away = false;
    e.sun = null;
    e.anchor = null;
    e.leaving = false;
    if (e.lurk) {
      e.lurk.phase = 'wait';
      e.lurk.floor = en.actor.y;
      if (en.brain) en.brain.passive = true;
      holdLurk(e);
    }
    if (e.ceil) {
      e.ceil.phase = 'wait';
      e.ceil.at = -1;
      e.ceil.floor = en.actor.y;
      if (en.brain) en.brain.passive = true;
      holdCeiling(e);
    }
    stats.spawned++;
    return en;
  }
  function despawn(e) {
    if (!e.enemy) return;
    if (e.away) {
      roamers = Math.max(0, roamers - 1);
      e.away = false;
    }
    if (actors.enemies.includes(e.enemy)) actors.despawn(e.enemy);
    e.enemy = null;
    stats.despawned++;
  }

  // --- the ceiling ambush (E-25, E-26) ---------------------------------------------------------------------------
  /** Puts the hand's palm on the ceiling (the animator's override frame: up = −y) and its body under the ceiling. */
  function holdCeiling(e) {
    const en = e.enemy;
    const anim = en.anim;
    const b = en.body;
    const top = e.ceil.floor + (e.d.ceil ?? 2.8);
    if (anim?.ctl) {
      const yaw = en.actor.yaw;
      const ov = anim.ctl.override || (anim.ctl.override = { P: [0, 0, 0], fwd: [0, 0, 1], up: [0, -1, 0] });
      ov.P[0] = en.actor.x;
      ov.P[1] = top - CEIL.palm;
      ov.P[2] = en.actor.z;
      ov.fwd[0] = Math.sin(yaw);
      ov.fwd[1] = 0;
      ov.fwd[2] = Math.cos(yaw);
      ov.up[0] = 0;
      ov.up[1] = -1;
      ov.up[2] = 0;
    }
    if (b) {
      // over the hero's head (the actor–actor pass compares heights): no bump into an unseen body on the floor
      b.y = top - CEIL.body;
      b.vy = 0;
      en.actor.y = b.y;
    }
  }
  function dropCeiling(e, why) {
    const en = e.enemy;
    const c = e.ceil;
    c.phase = 'drop';
    c.at = frameNow;
    const anim = en.anim;
    if (anim?.ctl) {
      anim.ctl.override = null;
      anim.blendFromHere?.(CEIL.drop, 0);
    }
    if (en.body) {
      en.body.y = c.floor + 0.02;
      en.body.vy = -1;
      en.actor.y = en.body.y;
    }
    if (en.brain) {
      en.brain.passive = false;
      if (en.brain.state === 'idle') en.brain.alert?.(frameNow);
    }
    stats.ambushes++;
    ctx.bus.emit('area:ambush', { id: e.id, why, frame: frameNow, x: en.actor.x, z: en.actor.z });
  }
  function stepCeiling(e) {
    const en = e.enemy;
    const c = e.ceil;
    if (c.phase === 'wait') {
      const f = en.fighter;
      const h = hero.actor;
      const d = Math.hypot(h.x - en.actor.x, h.z - en.actor.z);
      const under = d <= CEIL.trigger && h.y < en.actor.y && h.y > c.floor - 1 && hero.fighter.alive;
      if (under || f.hp < f.hpMax || !f.alive) dropCeiling(e, under ? 'under' : 'struck');
      else holdCeiling(e);
      return;
    }
    if (c.phase === 'drop' && frameNow - c.at === CEIL.leapAt) {
      c.phase = 'free';
      const h = hero.actor;
      if (en.fighter.alive && Math.hypot(h.x - en.actor.x, h.z - en.actor.z) <= CEIL.leapWithin) en.brain?.force?.('leap');
    }
  }

  // --- W-20h: the lurking hand (day encounters) -------------------------------------------------------------------
  /** Hides the hand's palm frame under the ground line (the grass, the cairn's stones) — the animator's override. */
  function holdLurk(e) {
    const en = e.enemy;
    const anim = en.anim;
    if (!anim?.ctl) return;
    const yaw = en.actor.yaw;
    const ov = anim.ctl.override || (anim.ctl.override = { P: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] });
    ov.P[0] = en.actor.x;
    ov.P[1] = e.lurk.floor - LURK.sink;
    ov.P[2] = en.actor.z;
    ov.fwd[0] = Math.sin(yaw);
    ov.fwd[1] = 0;
    ov.fwd[2] = Math.cos(yaw);
    ov.up[0] = 0;
    ov.up[1] = 1;
    ov.up[2] = 0;
  }
  function stepLurk(e) {
    const en = e.enemy;
    const f = en.fighter;
    const h = hero.actor;
    const d = Math.hypot(h.x - en.actor.x, h.z - en.actor.z);
    const near = d <= (hero.fighter.crouching ? LURK.crouch : LURK.trigger) && Math.abs(h.y - en.actor.y) < 2 && hero.fighter.alive;
    if (!near && f.hp >= f.hpMax && f.alive) {
      holdLurk(e);
      return;
    }
    e.lurk.phase = 'free';
    const anim = en.anim;
    if (anim?.ctl) {
      anim.ctl.override = null;
      anim.blendFromHere?.(CEIL.drop, 0);
    }
    if (en.brain) {
      en.brain.passive = false;
      if (en.brain.state === 'idle') en.brain.alert?.(frameNow);
      if (near && d <= CEIL.leapWithin + 0.6) en.brain.force?.('leap');
    }
    stats.ambushes++;
    ctx.bus.emit('area:ambush', { id: e.id, why: near ? 'lurk' : 'struck', frame: frameNow, x: en.actor.x, z: en.actor.z });
  }

  // --- patrols ---------------------------------------------------------------------------------------------------
  function setHome(e, i) {
    const p = e.path[i];
    const en = e.enemy;
    const nx = e.path[(i + e.dir + e.path.length) % e.path.length] || p;
    en.spawn.x = p[0];
    en.spawn.z = -p[1];
    en.spawn.yaw = Math.atan2(nx[0] - p[0], -(nx[1] - p[1]));
  }
  function nextIndex(e) {
    const n = e.path.length;
    if (e.loop) return (e.pi + 1) % n;
    if (e.pi + e.dir < 0 || e.pi + e.dir >= n) e.dir = -e.dir;
    return e.pi + e.dir;
  }
  /** The patrol's own look while it walks (the brain's return does not look around). */
  function noticed(en) {
    const h = hero.actor;
    const dx = h.x - en.actor.x;
    const dz = h.z - en.actor.z;
    const d = Math.hypot(dx, dz);
    if (!hero.fighter.alive) return false;
    const sprint = hero.fighter.sprintFrames > 0;
    if (d <= HEAR * (sprint ? 2 : 1)) return true;
    if (d > SIGHT) return false;
    const fx = Math.sin(en.actor.yaw);
    const fz = Math.cos(en.actor.yaw);
    return (dx * fx + dz * fz) / (d || 1) >= SIGHT_COS;
  }
  function stepPatrol(e) {
    const en = e.enemy;
    const br = en.brain;
    if (!br || !en.fighter.alive) return;
    const s = br.state;
    if (s === 'alert' || s === 'combat') {
      e.walking = false;
      return;
    }
    if (s === 'return' && e.walking) {
      if (noticed(en)) {
        e.walking = false;
        br.state = 'idle';
        br.alert?.(frameNow);
      }
      return;
    }
    if (s !== 'idle') return; // a leash return: the brain walks it home (to the patrol's current point)
    if (frameNow < e.holdUntil) return;
    if (e.listenF && frameNow - e.lastListen >= e.listenF) {
      // the wight stands and listens (TERV 3.5: "20 s-onként hallgatózik")
      e.lastListen = frameNow;
      e.holdUntil = frameNow + LISTEN_F;
      ctx.bus.emit('area:listen', { id: e.id, frame: frameNow, x: en.actor.x, z: en.actor.z });
      return;
    }
    if (e.walking) e.pi = nextIndex(e);
    setHome(e, e.pi);
    br.state = 'return';
    e.walking = true;
  }

  // --- W-20h: out of the barrows in the mist and at night; the daylight ----------------------------------------------
  /** The entry's leash anchor (map): its barrow's mouth (the nav group's anchor) or its own point outdoors. */
  function anchorOf(e) {
    if (e.anchor) return e.anchor;
    const ag = o.nav?.agents?.get?.(e.enemy);
    const a = e.kind === 'barrow' && ag?.group?.anchor ? ag.group.anchor : null;
    e.anchor = a ? { x: a.x, y: a.y } : { x: e.d.at[0], y: e.d.at[1] };
    return e.anchor;
  }
  /** The brain's home back where it belongs: the patrol's current point, or the entry's own spawn point. */
  function homeBack(e) {
    const en = e.enemy;
    if (e.away) roamers = Math.max(0, roamers - 1);
    if (e.path) setHome(e, e.pi);
    else {
      en.spawn.x = e.d.at[0];
      en.spawn.z = -e.d.at[1];
      en.spawn.yaw = yawOfHeading(e.d.yaw ?? 0);
    }
    e.away = false;
  }
  function stepRoam(e) {
    const en = e.enemy;
    const br = en.brain;
    if (!br || !en.fighter.alive) return;
    const day = DAY(atmos.time.state);
    const a = en.actor;
    const outside = barrowFloorAt(a.x, -a.z) === null;
    // the daylight: out in the open by day the barrow-dead crumble (barrowdead.js sunlight, 240 f); a barrow's own and
    // the night's entries only — the forecourt's "always" pair is left alone
    const shaded = e.d.shade ? Math.hypot(a.x - e.d.at[0], -a.z - e.d.at[1]) <= e.d.shade : false;
    const lit = day && outside && !shaded && (e.kind === 'barrow' || e.d.time !== 'always' || !!e.d.shade) ? 1 : null;
    if (lit !== e.sun) {
      e.sun = lit;
      br.sunlight?.(lit);
    }
    const chasing = br.state === 'alert' || br.state === 'combat';
    if (!day && chasing && (e.away || roamers < ROAM_MAX)) {
      // the home walks with the hero, held within the leash of the anchor: brain.js's own 22 m leash then only
      // breaks off a chase that runs out of it (or 6 s unseen)
      const an = anchorOf(e);
      const hx = hero.actor.x, hy = -hero.actor.z;
      const dx = hx - an.x, dy = hy - an.y;
      const d = Math.hypot(dx, dy);
      const k = d > e.leash ? e.leash / d : 1;
      en.spawn.x = an.x + dx * k;
      en.spawn.z = -(an.y + dy * k);
      if (!e.away) roamers++;
      e.away = true;
      stats.roaming++;
    } else if (e.away && (!chasing || day)) {
      homeBack(e);
      stats.homeBack++;
    }
  }

  // --- W-13d: the brigand bands leave at mist / nightfall ----------------------------------------------------------
  /** Out of its time a band member that is not fighting walks to its band's camp; the streaming then takes it away
   *  (out of sight, or at the camp). A fight in progress is finished first. */
  function stepBand(e) {
    const en = e.enemy;
    const br = en.brain;
    if (!br || !en.fighter.alive) return;
    if (timeOk(e)) {
      if (e.leaving) {
        e.leaving = false;
        en.spawn.x = e.d.at[0];
        en.spawn.z = -e.d.at[1];
      }
      return;
    }
    if (br.state === 'alert' || br.state === 'combat') return;
    if (!e.leaving) {
      e.leaving = true;
      stats.bandLeaves++;
      ctx.bus.emit('area:bandLeaves', { id: e.id, band: e.band, frame: frameNow });
    }
    en.spawn.x = e.camp[0];
    en.spawn.z = -e.camp[1];
    if (br.state === 'idle' && Math.hypot(en.actor.x - e.camp[0], -en.actor.z - e.camp[1]) > 1) br.state = 'return';
  }

  // --- deaths, drops, resets -------------------------------------------------------------------------------------
  const offPhase = ctx.bus.on('combat:phase', (ev) => {
    if (ev.phase !== 'death' || ev.team !== 'enemy') return;
    const e = byId.get(ev.id);
    if (!e || !e.enemy) return;
    e.killed = true;
    stats.kills++;
    if (e.away) {
      roamers = Math.max(0, roamers - 1);
      e.away = false;
    }
    // E-30 stays away for good once the treasure is scattered (W-24 sets the flag)
    if (e.id === 'E-30' && flags.treasureScattered) markDeadForever(state, e.id);
    const item = e.d.drop;
    if (item && !state.owned.includes(item) && !prog.loot.onGround()[item]) {
      prog.loot.schedule([{ id: item, n: 1, kind: lootKind(item), tier: 'rare' }], e.enemy.actor, ev.frame);
      stats.drops++;
    }
  });
  // W-22: a wight is banished, not killed; `returns` false (E-30 after the treasure is scattered) → gone for good
  const offBanish = ctx.bus.on('wight:banished', (ev) => {
    const e = byId.get(ev.id);
    if (!e) return;
    e.killed = true;
    if (ev.returns === false) markDeadForever(state, e.id);
  });
  const offReset = ctx.bus.on('progression:enemiesReset', () => {
    stats.resets++;
    for (const e of entries) {
      e.killed = false;
      despawn(e);
    }
  });
  const offTime = atmos.time.onChange(() => {
    // the new ones come in by the streaming below; nothing is pulled away in sight
  });

  // --- the load: everything once (the warm-up compiles every program), then the streaming takes over -------------
  const pinned = new WeakSet();
  let programsSeen = 0;
  function pinPrograms() {
    const list = ctx.renderer?.info?.programs;
    if (!list || list.length === programsSeen) return;
    programsSeen = list.length;
    for (const p of list) {
      if (pinned.has(p)) continue;
      pinned.add(p);
      p.usedTimes++;
      stats.pinned++;
    }
  }
  // the two-handed barrow-dead's furrow pool (barrowdead.js) is made on the first dragged step — mid-play, a new
  // program then: a stand-in with the same material is drawn by the warm-up (zero-scaled), its program pinned, then
  // dropped. (Request to W-13c: create the pool at the first spawn of a 2h.)
  let furrowWarm = null;
  if (ctx.scene && entries.some((e) => e.type === 'barrowdead-2h')) {
    const g = new T.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const mat = new T.MeshBasicMaterial({ color: 0x15120e, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    furrowWarm = new T.InstancedMesh(g, mat, 1);
    furrowWarm.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0));
    furrowWarm.name = 'w20c-furrow-warm';
    furrowWarm.frustumCulled = false;
    furrowWarm.renderOrder = 4;
    ctx.scene.add(furrowWarm);
  }
  // W-20h: the field entries (population.field) are mostly types the TERV 3.5 list already warms up — only the first of
  // a type the list lacks (the shade) is spawned at the load; the rest come by the streaming (a shorter load)
  const listTypes = new Set((area.population?.list || []).map((d) => TYPE_OF[d.type] || d.type));
  const nList = (area.population?.list || []).length;
  const ready = (async () => {
    for (const [i, e] of entries.entries()) {
      if (deadForever(e)) continue;
      if (i >= nList) {
        if (listTypes.has(e.type)) continue;
        listTypes.add(e.type);
      }
      await spawn(e);
    }
  })();

  let culled = false;
  let loadFrame = 0;
  function stream() {
    const p = heroMap();
    let started = false;
    let live = 0;
    for (const e of entries) {
      if (e.enemy && !actors.enemies.includes(e.enemy)) e.enemy = null; // a body gone after its death (enemy.js)
      if (e.spawning) continue;
      const en = e.enemy;
      if (en) {
        live++;
        if (!en.fighter.alive) continue;
        const want = wanted(e);
        const st = en.brain?.state;
        const calm = st === 'idle' || (st === 'return' && e.walking) || (e.ceil && e.ceil.phase === 'wait') || (e.lurk && e.lurk.phase === 'wait');
        const far = Math.hypot(p.x - en.actor.x, p.y + en.actor.z) > R_OUT[e.kind] && distTo(e, p) > R_OUT[e.kind];
        // far beyond its leash from the hero (a travel, a death, a long run): gone whatever it was doing — it could not
        // reach the hero any more, and a chase / return across the map costs the AI and the navigation for nothing
        const gone = Math.hypot(p.x - en.actor.x, p.y + en.actor.z) > R_OUT[e.kind] + 15 && distTo(e, p) > R_OUT[e.kind];
        // W-20h: right after the load (the warm-up spawned everyone) an entry out of its time goes even near the hero —
        // nobody has seen it yet (the mist / night groups must not stand on the downs by day)
        const fresh = frameNow - loadFrame < 120;
        // W-13d: a band member walking off at mist / nightfall is gone at its camp (or out of sight, below)
        const atCamp = e.leaving && Math.hypot(en.actor.x - e.camp[0], -en.actor.z - e.camp[1]) < 6; // (the band crowds round the camp point)
        if (gone || atCamp || (!want && fresh) || (calm && (far || (!want && Math.hypot(p.x - en.actor.x, p.y + en.actor.z) > 30)))) despawn(e);
        continue;
      }
      if (!started && wanted(e) && distTo(e, p) < R_IN[e.kind]) {
        started = true;
        spawn(e);
      }
    }
    stats.live = live;
  }

  return {
    ready,
    entries,
    stats,
    byId: (id) => byId.get(id) || null,
    /** In the scene step after actors.step (the brains decided this step; the physics comes next). */
    step(frame) {
      frameNow = frame;
      if (!culled) {
        // the first step after the warm-up: keep the compiled programs, then only the near ones stay
        loadFrame = frame;
        pinPrograms();
        culled = true;
        if (furrowWarm) {
          furrowWarm.removeFromParent();
          furrowWarm.geometry.dispose();
          furrowWarm = null; // the material stays undisposed: its program is pinned anyway
        }
      } else if ((frame & 63) === 0) pinPrograms();
      stream();
      for (const e of entries) {
        const en = e.enemy;
        if (!en || e.spawning) continue;
        if (e.lurk && e.lurk.phase !== 'free') stepLurk(e);
        else if (e.ceil && e.ceil.phase !== 'free') stepCeiling(e);
        else if (e.path) stepPatrol(e);
        if (e.roam) stepRoam(e);
        if (e.band) stepBand(e);
      }
    },
    dispose() {
      disposed = true;
      offPhase();
      offReset();
      offBanish();
      offTime?.();
      if (ctx.barrowSites === sites) ctx.barrowSites = null;
      furrowWarm?.removeFromParent();
    },
  };
}
