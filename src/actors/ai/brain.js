// The enemy AI skeleton (TERV 6 intro, 8.1 step order: … player actions (300) → AI (400) → anim …). Every enemy type
// (src/actors/ai/<type>.js) builds on this: perception, alert, leash, attack tokens (tokens.js), approach / circling /
// corridor queueing, the wide-move wall filter, attack choice. A type only adds what is its own (telegraph extras,
// special moves, reactions) through the `cfg` hooks below; the combat timings stay in its data file.
//
//   const brain = createBrain(enemy, env, cfg);   // once, at spawn (src/actors/enemy.js calls the type's AI)
//   brain.step(frame)                             // STEP_ORDER.ai: decide; writes enemy.want (velocity, facing)
//   brain.onHit(e)                                // a 'combat:hit' on this enemy (e.attacker, e.victim …)
//
// W-34a: the concealment hook in sense() (a hidden hero — fighter.hidden — is unseen beyond his cover's reveal
// distance while the enemy is unaware) and the ambush's dazed alarm (fighter.dazeUntil / dazeAlertAt).
// W-34h (TERV-2b 3.4 / 3.7 / 2.4): the LURE — `brain.onNoise(e)` ('combat:noise', the decoy stone: src/actors/spawn.js)
// sends an unaware enemy within the noise's radius into the 'investigate' state (it walks to the noise and searches
// for 6 s, still unaware — data/skills/stealth.js LURE); the SMOKE cuts sight lines (env.smokeBlocks, any state) and an
// enemy that lost the hero into it holds and searches (fighter.inSmoke); the shadow meld / the smoke hide him from a
// fighting enemy too; KO-15's vanish (fighter.vanishAt) makes the fighters lose him; the hero's talents scale the
// senses (KO-04 hearMul / sprintNoise, KO-05 sightMul, TU-07 stepNoisePct, KO-12 beastSightMul on dogs / hounds) and
// the silent step (fighter.silentUntil) mutes his sprint; H-6: a lethal throw from cover alarms nobody. An optional
// patrol beat (spawn option `patrol: [[x, z], …]`, ping-pong at walking pace) for the idle state. `fighter.aiSeesHero`
// = the hero this enemy has its eyes on in alert / combat (the meld's "no one sees him" test, stealth-arts.js).
// Common rules (TERV 6 intro): sight 14 m / 110°, hearing: sprint 8 m, walking 3 m, combat noise 10 m (crouching
// × 0.3); 20 f "noticing" after detection; group alert within 12 m; leash: 22 m from home or 6 s unseen → walk home,
// full HP in 3 s; tokens: 2 melee + 1 ranged per target, 1.0–2.0 s wait after an attack; without a token: circle at
// 3.5–5 m inside the camera's view, or — in a zone tagged `corridor` — line up 3 m behind the token holder (no
// overtaking); the 0.8 m separation is the physics' (bodies of kind 'enemy'); the wide-move filter of 4.1/13 (JK-22b).
//
// enemy = { id, actor, fighter, body, def, want: { vx, vz, yaw, turn, speed } … } (src/actors/enemy.js)
// env   = { phys, tokens, rng, frame, heroes(), zoneAt(x, y, z), cameraYaw(), alertAround(enemy, r, frame) }
//         (src/actors/spawn.js provides it; QA uses a fake one)
// cfg   = { static (never walks), faceRange (m; static types turn to targets within it), decide(brain, frame) (replaces
//          the combat decision — the dummy's modes), pickAttack(brain) → [name, row] | null, kind ('melee' | 'ranged') }
import { isFree, startAttack, turnToward, wrapAngle, yawOf } from '../../combat/actions.js';
import { LURE, SMOKE, STEALTH_TALENTS } from '../../data/skills/stealth.js';

const D2R = Math.PI / 180;

/** The shared AI numbers (TERV 6 intro, 4.1/13). Distances m, times frames (60 Hz), speeds m/s. */
export const AI = Object.freeze({
  sightRange: 14,
  sightHalfDeg: 55, // 110° cone
  hearSprint: 8,
  hearWalk: 3,
  hearCombat: 10,
  crouchFactor: 0.3,
  alertFrames: 20,
  groupAlert: 12,
  leashDist: 22,
  leashUnseen: 360, // 6 s
  regenFrames: 180, // full HP in 3 s at home
  circleMin: 3.5,
  circleMax: 5,
  viewHalfDeg: 50, // "in the camera's view": within ±50° of the camera's forward direction, seen from the hero
  queueGap: 3,
  queueReach: 12, // the queue goes on beyond a corridor's mouth, in line with it, up to this far
  attackSlack: 0.2, // start an attack when the target is within reach + this (the forward step and the magnet close it)
  attackFaceDeg: 30,
  chargeFrom: 6, // a token holder farther than this charges (≤ 2 s)
  chargeMax: 120,
  orbitFlipMin: 120,
  orbitFlipMax: 240,
  wideArcDeg: 120, // horizontal moves of ≥ 120° (and 360°) are filtered next to walls (JK-22b)
  eyeFrac: 0.9,
});

/** Default walking speeds of an enemy without `move` in its data (TERV 6.1: walk 1.2, combat step 1.6, charge 3.6). */
export const MOVE_DEFAULT = Object.freeze({ walk: 1.2, combat: 1.6, charge: 3.6 });

const P0 = { x: 0, y: 0, z: 0 };
const P1 = { x: 0, y: 0, z: 0 };
const DIR = { x: 0, y: 0, z: 0 };
const CZ = { zone: null, ay: 0 };

/**
 * The generic brain. Returns the brain object (fields readable by the type's hooks, QA and the debug HUD).
 */
export function createBrain(enemy, env, cfg = {}) {
  const f = enemy.fighter;
  const def = enemy.def;
  const move = def.move || MOVE_DEFAULT;
  const rng = env.rng;
  const kind = cfg.kind || def.tokenKind || 'melee';
  const isStatic = !!(cfg.static ?? def.static);

  const brain = {
    enemy,
    env,
    cfg,
    state: 'idle', // idle · alert · combat · return · investigate (W-34h) · dead
    lure: null, //    W-34h: { x, z, until, from, arrived, yaw } — the noise it walks to and searches
    beat: 0, //       W-34h: the patrol beat's next point index (ping-pong: beatDir)
    beatDir: 1,
    target: null, //  the hero fighter
    dist: Infinity,
    angle: 0, //      target direction relative to the facing (rad, + = left)
    seen: false,
    lastSeen: -1e9,
    alertUntil: 0,
    token: false,
    attacking: false,
    attackName: null,
    chargeFrames: 0,
    orbitDir: rng && rng.next() < 0.5 ? -1 : 1,
    orbitR: rng ? rng.range(AI.circleMin, AI.circleMax) : (AI.circleMin + AI.circleMax) / 2,
    orbitFlipAt: 0,
    queued: false,
    queueIndex: -1,
    inCorridor: false,
    regenFrom: -1,
    mode: cfg.mode || def.mode || null,
    stats: { attacks: 0, tokenWaits: 0 },

    step(frame) {
      const w = enemy.want;
      w.vx = 0;
      w.vz = 0;
      w.turn = false;
      if (!f.alive) {
        if (brain.state !== 'dead') {
          brain.state = 'dead';
          env.tokens.drop(enemy);
          brain.token = false;
        }
        return;
      }
      // an attack that ended (or was interrupted by a flinch) gives its token back
      if (brain.attacking && f.act.kind !== 'attack') {
        brain.attacking = false;
        brain.attackName = null;
        if (brain.token) {
          env.tokens.release(enemy, frame);
          brain.token = false;
        }
      }
      brain.target = nearestHero();
      sense(frame);
      // W-34a: has it noticed the hero? (the ambush needs an enemy that has not — combat/ambush.js reads f.aiIdle)
      f.aiIdle = brain.state === 'idle' || brain.state === 'return' || brain.state === 'investigate';
      // W-34h: whose eyes are on the hero (the shadow meld needs nobody's)
      f.aiSeesHero = brain.seen && (brain.state === 'alert' || brain.state === 'combat') ? brain.target : null;
      if (cfg.decide) {
        cfg.decide(brain, frame);
        return;
      }
      switch (brain.state) {
        case 'idle':
          if (brain.regenFrom >= 0) regen(frame);
          // W-34a: an alarm put off by an ambush (combat/ambush.js: the group is dazed, it comes 3 s late)
          if (f.dazeAlertAt > 0 && frame >= f.dazeAlertAt) {
            f.dazeAlertAt = 0;
            brain.alert(frame, true);
            break;
          }
          if (brain.target && detected()) brain.alert(frame);
          else if (brain.state === 'idle' && enemy.opts?.patrol && !isStatic) walkBeat(frame);
          break;
        case 'investigate':
          // W-34h: the lure — walk to the noise, look around, go home after LURE.frames
          if (f.dazeAlertAt > 0 && frame >= f.dazeAlertAt) {
            f.dazeAlertAt = 0;
            brain.alert(frame, true);
            break;
          }
          if (brain.target && detected()) {
            brain.alert(frame);
            break;
          }
          investigate(frame);
          break;
        case 'alert':
          brain.face(brain.target);
          if (frame >= brain.alertUntil) brain.state = 'combat';
          break;
        case 'combat':
          combat(frame);
          break;
        case 'return':
          goHome(frame);
          break;
        default:
          break;
      }
    },

    /** Detection: 20 f of noticing, then combat; enemies within 12 m are alerted too. */
    alert(frame, fromGroup = false) {
      if (brain.state === 'investigate') brain.state = 'idle'; // (W-34h: a lured enemy is alerted like an idle one)
      if (brain.state !== 'idle' || !f.alive) return;
      // W-34a (TERV-2 1.3): right after an ambush the victim's group is dazed — the alarm is put off to dazeAlertAt
      if (f.dazeUntil >= frame && f.dazeAlertAt > frame) return;
      brain.state = 'alert';
      brain.alertUntil = frame + AI.alertFrames;
      f.unaware = false;
      brain.lastSeen = frame;
      if (!fromGroup) env.alertAround?.(enemy, AI.groupAlert, frame);
    },

    /** A hit on this enemy (bus 'combat:hit', the victim is this fighter): an unaware enemy wakes up. */
    onHit(e) {
      // W-34h H-6 "Csendes vadász": a lethal throw from cover (the hero hidden within 30 f) alarms nobody
      const A = e.attacker;
      if (e.lethal && A && A.mods && A.mods.quietHunter && e.projectile && (env.frame ?? 0) - (A.hiddenAt ?? -1e9) <= STEALTH_TALENTS.quietSeen) {
        cfg.onHit?.(brain, e);
        return;
      }
      if (brain.state === 'idle' || brain.state === 'investigate') brain.alert(env.frame ?? 0);
      cfg.onHit?.(brain, e);
    },

    /**
     * W-34h: a noise ('combat:noise' { x, z, r } — the decoy stone's landing, a standing herb pick): an UNAWARE enemy
     * (idle, returning, already investigating) within the radius turns to it and goes to look (6 s). True when lured.
     */
    onNoise(e, frame) {
      if (!f.alive || !(brain.state === 'idle' || brain.state === 'return' || brain.state === 'investigate')) return false;
      if (cfg.decide && !cfg.lure) return false; // (a type with its own decision — the wolves, the Rider — has its own ears)
      const d = Math.hypot(e.x - f.actor.x, e.z - f.actor.z);
      if (d > (e.r ?? 0)) return false;
      brain.state = 'investigate';
      brain.lure = { x: e.x, z: e.z, from: frame, until: frame + LURE.frames, arrived: -1, yaw: null, item: e.item || null };
      brain.regenFrom = -1;
      env.emit?.('ai:lure', { frame, id: enemy.id, x: e.x, z: e.z, item: e.item || null, dist: d });
      return true;
    },

    /** Turns towards a fighter / point at the enemy's turn rate (applied by enemy.js on a free step). */
    face(t) {
      if (!t) return;
      const ta = t.actor || t;
      enemy.want.yaw = yawOf(ta.x - f.actor.x, ta.z - f.actor.z);
      enemy.want.turn = true;
    },

    /** Asks for an attack token (true while held). */
    request(frame) {
      if (!brain.target) return false;
      const ok = env.tokens.request(enemy, brain.target, kind, frame);
      if (!ok && brain.token) brain.token = false;
      if (ok) brain.token = true;
      else brain.stats.tokenWaits++;
      return ok;
    },

    /** Starts the attack row `name` on the current target (the fighter must be free). */
    attack(name, frame) {
      const row = def.attacks?.[name];
      if (!row || !isFree(f) || !brain.target) return false;
      f.aiTarget = brain.target;
      startAttack(f, row, { name, frame, target: brain.target });
      brain.attacking = true;
      brain.attackName = name;
      brain.stats.attacks++;
      return true;
    },

    /** The weighted pick among the rows that reach the target and pass the wall filter (or cfg.pickAttack). */
    pickAttack() {
      if (cfg.pickAttack) return cfg.pickAttack(brain);
      const atk = def.attacks;
      if (!atk) return null;
      let total = 0;
      for (const k in atk) if (usable(atk[k])) total += atk[k].weight ?? 1;
      if (total <= 0) return null;
      let r = (rng ? rng.next() : 0.5) * total;
      for (const k in atk) {
        const row = atk[k];
        if (!usable(row)) continue;
        r -= row.weight ?? 1;
        if (r <= 0) return k;
      }
      return null;
    },

    /** JK-22b: is a wide horizontal move blocked by a wall left or right (ray < reach × sin(arc / 2))? */
    wideBlocked(row) {
      const arc = row.arc;
      if (!arc || !(arc.kind === 'horizontal' || arc.kind === 'diagonal') || (arc.deg ?? 0) < AI.wideArcDeg) return false;
      if (arc.kind === 'diagonal' && (arc.plane ?? 0) > 30) return false;
      const need = (row.reach ?? 2) * Math.sin(Math.min(Math.PI / 2, (arc.deg * D2R) / 2));
      const a = f.actor;
      P0.x = a.x;
      P0.y = a.y + f.height * 0.73;
      P0.z = a.z;
      const c = Math.cos(a.yaw);
      const s = Math.sin(a.yaw);
      for (let side = 1; side >= -1; side -= 2) {
        // character left (+x local) in world: (cos yaw, −sin yaw)
        DIR.x = c * side;
        DIR.y = 0;
        DIR.z = -s * side;
        const hit = env.phys?.raycast(P0, DIR, need);
        if (hit && hit.hit && hit.dist < need) return true;
      }
      return false;
    },
  };

  function usable(row) {
    if (!row || row.disabled) return false;
    if (brain.dist > (row.reach ?? 2) + AI.attackSlack + (brain.target?.radius ?? 0.35)) return false;
    return !brain.wideBlocked(row);
  }

  function nearestHero() {
    const list = env.heroes();
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      if (!h.alive) continue;
      const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    brain.dist = best ? bd : Infinity;
    if (best) brain.angle = wrapAngle(yawOf(best.actor.x - f.actor.x, best.actor.z - f.actor.z) - f.actor.yaw);
    return best;
  }

  /** Line of sight from the enemy's eyes to the target's chest (every 4th step while idle, every step in combat). */
  function sense(frame) {
    const t = brain.target;
    brain.seen = false;
    if (!t) return;
    if (brain.state === 'idle' && (frame + (enemy.index | 0)) % 4 !== 0) return;
    if (brain.dist > AI.leashDist) return;
    const a = f.actor;
    P0.x = a.x;
    P0.y = a.y + f.height * AI.eyeFrac;
    P0.z = a.z;
    P1.x = t.actor.x;
    P1.y = t.actor.y + t.height * 0.72;
    P1.z = t.actor.z;
    let los = env.phys ? env.phys.lineOfSight(P0, P1) : true;
    // W-34h: the smoke cuts the sight line (any state: "benne az ellenfelek nem látnak")
    if (los && env.smokeBlocks && env.smokeBlocks(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z)) los = false;
    // W-34h KO-15: the hero rolled back into cover after an ambush — the fighting enemies lose him
    if (t.vanishAt > 0 && frame - t.vanishAt <= 2 && (brain.state === 'alert' || brain.state === 'combat')) {
      brain.state = 'return';
      env.tokens.drop(enemy);
      brain.token = false;
      los = false;
    }
    // W-34a: the concealment hook (TERV-2 1.2 rule 4, 1.3): a HIDDEN hero (crouched in tall grass, at a hedge's foot,
    // in reeds or a ditch — combat/ambush.js) is not seen beyond his cover's reveal distance by an enemy that has not
    // noticed him yet; one already fighting keeps its eyes on him (no vanishing mid-fight — W-34h stlShadowMeld)
    // W-34h: the shadow meld and the smoke hide him from a fighting enemy too
    const unaware = brain.state === 'idle' || brain.state === 'return' || brain.state === 'investigate';
    if (los && t.hidden && (unaware || t.hiddenKind === 'meld' || t.hiddenKind === 'smoke') && brain.dist > (t.hiddenReveal ?? 2.2)) los = false;
    if (los) {
      brain.seen = true;
      brain.lastSeen = frame;
    }
  }

  /** Idle detection: the sight cone, or hearing (sprint / walking / combat noise). */
  function detected() {
    const t = brain.target;
    if (!t) return false;
    const d = brain.dist;
    // W-34h: the hero's talents scale the senses (KO-05 sight × 0.95, KO-12 a dog's / hound's × 0.7; KO-04 the crouched
    // hearing × 0.6 and the sprint 8 → 6 m; TU-07 the step noise −30 %); the silent step mutes his sprint
    const Mo = t.mods;
    const beast = def.family === 'dog' || def.family === 'hound' || !!def.beast;
    // W-55: the gear — a crouched hero's cloak / the Kósza set (crouchSightMul), the drovers (Lotho's men: the brigand
    // family) — the toll-keeper's ring × 1.1, the drover set's disguise (they notice him n m closer)
    const drover = def.family === 'brigand';
    const sightK = Mo ? Mo.sightMul * (beast ? Mo.beastSightMul : 1) * (t.crouching ? Mo.crouchSightMul : 1) * (drover ? Mo.droverSightMul : 1) : 1;
    // W-42: the Shire's elite "Éber" senses × 1.4 (`enemy.senseMul`); the rain mutes the hero's noise (`t.noiseMul` 0.8)
    const sense = enemy.senseMul ?? 1;
    const sightR = Math.max(0, AI.sightRange * sightK * sense - (Mo && drover ? Mo.droverDisguise : 0));
    if (brain.seen && d <= sightR && Math.abs(brain.angle) <= AI.sightHalfDeg * D2R) return true;
    const crouch = t.crouching ? AI.crouchFactor * (Mo ? Mo.hearMul : 1) : 1;
    const hearK = (beast && Mo ? Mo.beastSightMul : 1) * sense * (t.noiseMul ?? 1);
    // (W-34h: a throw is no fight noise — the decoy stone / the knife from the dark stay quiet; their landing is)
    if (t.act.kind === 'attack' && !(t.act.row && t.act.row.throw) && d <= AI.hearCombat * crouch * hearK) return true;
    const silent = t.silentUntil > (env.frame ?? 0);
    if (!silent && t.sprintFrames > 0 && d <= Math.max(0, AI.hearSprint + (Mo ? Mo.sprintNoise : 0)) * crouch * hearK) return true;
    if (t.speed > 0.1 && d <= AI.hearWalk * crouch * hearK * (Mo ? 1 + Mo.stepNoisePct / 100 : 1)) return true;
    return false;
  }

  function leashed(frame) {
    const sp = enemy.spawn;
    const home = Math.hypot(f.actor.x - sp.x, f.actor.z - sp.z);
    return home > AI.leashDist || frame - brain.lastSeen > AI.leashUnseen;
  }

  function combat(frame) {
    const t = brain.target;
    if (!t) {
      brain.state = 'return';
      return;
    }
    if (!isStatic && leashed(frame)) {
      env.tokens.drop(enemy);
      brain.token = false;
      brain.state = 'return';
      return;
    }
    if (!isFree(f)) return; // an action runs: the combat code owns the movement and the tracking
    // W-34h: the hero vanished into the smoke — it holds, faces where it lost him and waits (no token, no attack)
    if (!brain.seen && t.inSmoke && frame - brain.lastSeen > SMOKE.hold) {
      if (brain.token) {
        env.tokens.release(enemy, frame);
        brain.token = false;
      }
      brain.face(t);
      return;
    }
    // in a corridor only the front ones may ask (no overtaking: the one behind waits for its turn)
    if (!brain.token && !isStatic && corridorAhead() >= env.tokens.limits[kind]) {
      brain.chargeFrames = 0;
      if (corridorQueue(frame)) return;
    }
    const hasToken = brain.token || brain.request(frame);
    if (hasToken) {
      brain.queued = false;
      const name = brain.pickAttack();
      if (name && Math.abs(brain.angle) <= AI.attackFaceDeg * D2R) {
        brain.attack(name, frame);
        return;
      }
      approach(frame);
      return;
    }
    brain.chargeFrames = 0;
    // no token: queue in a corridor, circle in the open
    if (!isStatic && corridorQueue(frame)) return;
    if (!isStatic) circle(frame);
    else brain.face(t);
  }

  function approach(frame) {
    const t = brain.target;
    brain.face(t);
    if (isStatic) return;
    const d = brain.dist;
    const stop = (minReach() ?? 1.5) + (t.radius ?? 0.35) * 0.5;
    if (d <= stop) return;
    let v = move.combat;
    if (d > AI.chargeFrom && brain.chargeFrames < AI.chargeMax) {
      v = move.charge;
      brain.chargeFrames++;
    } else if (d <= AI.chargeFrom) brain.chargeFrames = 0;
    const k = Math.min(1, (d - stop) / 0.5);
    steer((t.actor.x - f.actor.x) / d, (t.actor.z - f.actor.z) / d, v * k);
  }

  function minReach() {
    const atk = def.attacks;
    let m = null;
    for (const k in atk) {
      const r = atk[k].reach ?? 2;
      if (m === null || r < m) m = r;
    }
    return m;
  }

  /** The corridor zone at a point (tag `corridor`) → CZ { zone, ay (axis, camera-yaw convention) } or null. */
  function corridorAt(x, y, z) {
    const q = env.zoneAt ? env.zoneAt(x, y + 0.1, z) : null;
    if (!(q && q.inside && q.zone && q.tags && q.tags.includes('corridor'))) return null;
    CZ.zone = q.zone;
    CZ.ay = Number.isFinite(q.axisYaw) ? q.axisYaw : q.zone.yaw;
    return CZ;
  }

  /** In line with a corridor zone: inside it laterally (+ 0.5 m) and within `queueReach` beyond its ends. */
  function inLine(zone, x, z) {
    const c = Math.cos(zone.yaw);
    const s = Math.sin(zone.yaw);
    const dx = x - zone.cx;
    const dz = z - zone.cz;
    return Math.abs(dx * c - dz * s) <= zone.hx + 0.5 && Math.abs(dx * s + dz * c) <= zone.hz + AI.queueReach;
  }

  /**
   * The corridor this enemy queues in: the target's corridor when this enemy is in line with it (inside, or waiting
   * beyond a mouth), else the corridor this enemy stands in. null in the open.
   */
  function corridorLine() {
    const t = brain.target;
    const a = f.actor;
    const c = corridorAt(t.actor.x, t.actor.y, t.actor.z);
    if (c && inLine(c.zone, a.x, a.z)) return c;
    return corridorAt(a.x, a.y, a.z);
  }

  /**
   * How many live enemies stand between this one and the target along the corridor line (holders or not). With ≥ the
   * token count ahead, this one may not ask for a token yet — the queue never overtakes.
   */
  function corridorAhead() {
    const c = corridorLine();
    brain.inCorridor = !!c;
    if (!c) return 0;
    const a = f.actor;
    const t = brain.target;
    const ux = -Math.sin(c.ay);
    const uz = -Math.cos(c.ay);
    const uHero = t.actor.x * ux + t.actor.z * uz;
    const mine = a.x * ux + a.z * uz - uHero;
    let n = 0;
    const others = env.enemies ? env.enemies() : [];
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (o === enemy || !o.fighter.alive) continue;
      const uo = o.actor.x * ux + o.actor.z * uz - uHero;
      if (uo * mine <= 0 || Math.abs(uo) >= Math.abs(mine)) continue;
      if (!inLine(c.zone, o.actor.x, o.actor.z)) continue;
      n++;
    }
    return n;
  }

  /** In a corridor line: wait 3 m behind the farthest token holder (3 m gaps), on the corridor's centre line. */
  function corridorQueue(frame) {
    const c = corridorLine();
    brain.inCorridor = !!c;
    if (!c) {
      brain.queued = false;
      brain.queueIndex = -1;
      return false;
    }
    const a = f.actor;
    const t = brain.target;
    const zone = c.zone;
    const ay = c.ay;
    // the corridor axis (camera-yaw convention: 0 looks along −z) and its lateral direction
    const ux = -Math.sin(ay);
    const uz = -Math.cos(ay);
    const vx = Math.cos(zone.yaw);
    const vz = -Math.sin(zone.yaw);
    const uHero = t.actor.x * ux + t.actor.z * uz;
    const uSelf = a.x * ux + a.z * uz;
    const side = uSelf >= uHero ? 1 : -1;
    // the leader: the farthest token holder on this side (else the hero, kept at the circling distance)
    let uLead = uHero + side * (AI.circleMin - AI.queueGap);
    const hl = env.tokens.holders(t, kind);
    for (let i = 0; i < hl.length; i++) {
      const o = hl[i];
      if (o === enemy || !o.actor) continue;
      const uo = o.actor.x * ux + o.actor.z * uz;
      if ((uo - uHero) * side > 0 && Math.abs(uo - uHero) > Math.abs(uLead - uHero)) uLead = uo;
    }
    // my place in the line: the waiting (token-less) enemies of this line between me and the hero
    let index = 0;
    const others = env.enemies ? env.enemies() : [];
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (o === enemy || !o.fighter.alive || !o.brain || o.brain.token || !o.brain.queued) continue;
      const uo = o.actor.x * ux + o.actor.z * uz;
      if ((uo - uHero) * side > 0 && Math.abs(uo - uHero) < Math.abs(uSelf - uHero) && inLine(zone, o.actor.x, o.actor.z)) index++;
    }
    brain.queued = true;
    brain.queueIndex = index;
    const uWant = uLead + side * AI.queueGap * (index + 1);
    const du = uWant - uSelf;
    const k = Math.abs(du) > 0.15 ? Math.sign(du) * Math.min(1, Math.abs(du)) : 0;
    const lat = (a.x - zone.cx) * vx + (a.z - zone.cz) * vz;
    const l = Math.max(-1, Math.min(1, lat * 2));
    steerRaw(ux * k - vx * l, uz * k - vz * l, move.combat);
    brain.face(t);
    void frame;
    return true;
  }

  /** Circling at 3.5–5 m inside the camera's view (±50° around the camera's forward direction, seen from the hero). */
  function circle(frame) {
    const t = brain.target;
    const a = f.actor;
    const dx = a.x - t.actor.x;
    const dz = a.z - t.actor.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    // polar angle of the enemy around the hero (yaw convention: atan2(x, z)) vs. the camera's forward direction
    const phi = Math.atan2(dx, dz);
    const cy = env.cameraYaw ? env.cameraYaw() : null;
    let tangential = brain.orbitDir;
    if (cy !== null && cy !== undefined) {
      const camPhi = Math.atan2(-Math.sin(cy), -Math.cos(cy));
      const off = wrapAngle(phi - camPhi);
      const lim = AI.viewHalfDeg * D2R;
      if (off > lim) tangential = -1;
      else if (off < -lim) tangential = 1;
      else if (frame >= brain.orbitFlipAt) {
        brain.orbitDir = rng && rng.next() < 0.5 ? -1 : 1;
        brain.orbitFlipAt = frame + (rng ? Math.round(rng.range(AI.orbitFlipMin, AI.orbitFlipMax)) : 180);
        tangential = brain.orbitDir;
      }
      if ((off > lim && brain.orbitDir > 0) || (off < -lim && brain.orbitDir < 0)) brain.orbitDir = tangential;
    }
    // radial: towards the orbit radius; tangential: around the hero (+1 = counter-clockwise seen from above)
    const rx = dx / d;
    const rz = dz / d;
    const tx = rz * tangential;
    const tz = -rx * tangential;
    const radial = Math.max(-1, Math.min(1, (brain.orbitR - d) * 1.5));
    let mx = tx * 0.6 + rx * radial;
    let mz = tz * 0.6 + rz * radial;
    const l = Math.hypot(mx, mz);
    if (l > 1e-6) {
      mx /= l;
      mz /= l;
    }
    const far = d > AI.circleMax + 1.5;
    steer(mx, mz, far ? move.combat : move.combat * Math.min(1, l));
    brain.face(t);
  }

  /** W-34h: the lure — to the noise at a hurried walk, then the look-around; home after LURE.frames. */
  function investigate(frame) {
    const L = brain.lure;
    if (!L || frame >= L.until) {
      brain.lure = null;
      brain.state = 'return';
      return;
    }
    const a = f.actor;
    const dx = L.x - a.x;
    const dz = L.z - a.z;
    const d = Math.hypot(dx, dz);
    if (L.arrived < 0 && d > LURE.arrive && !isStatic) {
      steer(dx / d, dz / d, move.walk * LURE.speed);
      enemy.want.yaw = yawOf(dx, dz);
      enemy.want.turn = true;
      return;
    }
    if (L.arrived < 0) {
      L.arrived = frame;
      L.yaw = d > 0.05 ? yawOf(dx, dz) : a.yaw;
    }
    // the look-around: a slow sweep left and right of the noise's direction
    enemy.want.yaw = L.yaw + Math.sin(((frame - L.arrived) / LURE.lookPeriod) * Math.PI * 2) * LURE.look;
    enemy.want.turn = true;
  }

  /** W-34h: the patrol beat (spawn option `patrol`: [[x, z], …], ping-pong at walking pace). */
  function walkBeat(frame) {
    const pts = enemy.opts.patrol;
    if (!pts || pts.length < 2) return;
    if (brain.beat >= pts.length) brain.beat = 0;
    const p = pts[brain.beat];
    const a = f.actor;
    const dx = p[0] - a.x;
    const dz = p[1] - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) {
      let n = brain.beat + brain.beatDir;
      if (n < 0 || n >= pts.length) {
        brain.beatDir = -brain.beatDir;
        n = brain.beat + brain.beatDir;
      }
      brain.beat = n;
      return;
    }
    steer(dx / d, dz / d, move.walk);
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
    void frame;
  }

  function goHome(frame) {
    const sp = enemy.spawn;
    const a = f.actor;
    const dx = sp.x - a.x;
    const dz = sp.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.4) {
      brain.state = 'idle';
      brain.regenFrom = frame;
      enemy.want.yaw = sp.yaw;
      enemy.want.turn = true;
      return;
    }
    steer(dx / d, dz / d, move.walk);
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
  }

  function regen(frame) {
    const k = (frame - brain.regenFrom) / AI.regenFrames;
    if (k >= 1 || f.hp >= f.hpMax) {
      f.hp = f.hpMax;
      brain.regenFrom = -1;
      return;
    }
    f.hp = Math.min(f.hpMax, f.hp + f.hpMax / AI.regenFrames);
  }

  /** Movement wish in world space: unit direction × speed (m/s). */
  function steer(dx, dz, v) {
    enemy.want.vx = dx * v;
    enemy.want.vz = dz * v;
  }

  function steerRaw(dx, dz, v) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    const k = Math.min(1, l);
    enemy.want.vx = (dx / l) * v * k;
    enemy.want.vz = (dz / l) * v * k;
  }

  return brain;
}

/** Applies a brain's wish to a free enemy (enemy.js calls it): turning at the type's rate, the walk into the body. */
export function applyWant(enemy) {
  const f = enemy.fighter;
  const w = enemy.want;
  // W-70: a long quadruped's ground sense (src/actors/wolf/dogmove.js; the wolves and the wargs set enemy.groundSense):
  // the walk wish filtered (colliders, water, banks, the gait) and every move — an attack's too — cut at the nose /
  // the hindquarters. The other types have none: unchanged.
  const gs = enemy.groundSense;
  const frame = enemy.brain && enemy.brain.env ? enemy.brain.env.frame : undefined;
  if (!f.alive || f.act.kind !== 'idle') {
    w.speed = 0;
    if (gs && f.alive) gs.clamp(frame);
    return;
  }
  // W-18: the navigation bends a chase / leash-return wish around what the straight line cannot pass (src/nav/nav.js)
  const nav = enemy.brain && enemy.brain.env.nav;
  if (nav && (w.vx !== 0 || w.vz !== 0)) nav.steer(enemy);
  if (gs) gs.filter(frame);
  if (w.turn) f.actor.yaw = turnToward(f.actor.yaw, w.yaw, f.turnRate);
  // W-42: the Shire's elite "Fürge" +20 % (`enemy.speedMul`; the Vezér's fall makes his band falter)
  // W-17e (artPinShot): a pinned enemy stands where the arrow holds him (he still turns and strikes)
  const sk = f.pinnedUntil > (f.world?.frame ?? frame ?? 0) ? 0 : enemy.speedMul ?? 1;
  const vx = (w.vx * sk) / 60;
  const vz = (w.vz * sk) / 60;
  w.speed = Math.hypot(w.vx, w.vz);
  f.move.x += vx;
  f.move.z += vz;
  if (gs) gs.clamp(frame);
  if (enemy.body) enemy.body.setMove(f.move.x, f.move.z);
}
