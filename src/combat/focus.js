// W-34f (TERV-2b 3.1 / 3.2 / 3.5 / 3.8): the FOCUS resource and what spends it — the empowered arts and invocations,
// the finishers. combat.js makes one: world.focus. Pure: no DOM, no three; deterministic (no rng): the replay holds.
//
//   const fo = createFocus(world)
//   fo.enable(f)                  the hero gets `f.focus` { value, max, … } — only then does any of this run (the Shire
//                                 hero; a hero with invocations — `f.inv`, the Shire record — is enabled by itself). The
//                                 Barrow-downs hero has none: every number of the old game stays as it was.
//   fo.gain(f, kind, frame, o)    + FOCUS.gain[kind] (+ the talent's add) × the talents' gain factors; returns the gain
//   fo.spend(f, n, frame, why)    − n (false when it does not cover it)
//   fo.maxOf(f) / fo.reset(f)
//   fo.stepPlayer(f, it, frame)   controller.js (the actions step, after the timelines): the hold → the EMPOWERED variant
//                                 of the running art / invocation (in place: the row, its +6 f startup, the clip from
//                                 the same frame), the empowered extras that move the hero (the bash's rush, the shadow
//                                 step behind the target, the knee strike's 2nd blow), TU-04 (the invocation button held
//                                 40 f → 100 focus = 1 charge)
//   fo.step(frame)                the hit step (resolve.js, after the sweeps): the keep-away thrust's held point (the
//                                 "lándzsafal": areaHit on every foe stepping in), the near-miss roll, the decay
//   fo.finisherFor(f, crit)       controller.js light press: a riposte → finKneel (a broken BIG target, 50) or
//                                 finRangerRiposte (full focus, 100); null otherwise
//   fo.throwFinisher(f, frame)    controller.js throw press: finThrowFinish (a broken / pinned target within 8 m, a knife,
//                                 30) — started as a critical at range; true when it started
//   fo.finisherHit(f, v, row, frame)   resolve.js applyCrit: finRangerRiposte's falter of the others within 4 m
//   fo.parried(v, attacker, frame)     resolve.js parried(): "visszavágó hárítás" (LT held: +40 stance on the attacker)
//
// Gains (TERV-2b 3.1, through the bus — 'combat:hit' / 'combat:parry' — and the calls above): a light blow +4 (PE-10
// +1) · heavy / charged / guard counter / an art +8 · parry +20 (PJ-10 +5) · riposte / backstab / ambush +30 · a stance
// break +15 · the near-miss roll +10 · a kill +6 · a thrown knife 0 (IJ-10 +2) · PE-07's boosted blow +6. Factors:
// PE-11 / TU-11 (focusGainPct), PE-15 / IJ-11 (focusMeleePct, the melee gains), H-3 (×2 for 5 s after an invocation).
// The empowered blows and the finishers give none. Losses: a blow taken −10; 8 s without a combat event → −5 / s
// (TU-02 −1; TU-11 none); a faint / a rest → 0.
// Events: 'combat:focus' { phase: 'gain' | 'spend' | 'empower' | 'finisher' | 'charge' | 'reset', id, player, value,
// max, n, why, key }.
import { EMPOWER, FINISHERS, FOCUS, BIG_TARGETS, ART_LEVELS, ART_LEVEL_MAX, SHIELD_ART_LEVELS } from '../data/skills/focus.js';
import { CLASSES, criticals, dagger as DAGGER, thrown as THROWN_ROWS, turning } from '../data/frames.js';
import { THROWN_WEAPONS } from '../data/skills/thrown.js';
import { invEmpRow, invKindOf } from '../data/invocations.js';
import { canFlinch } from './poise.js';
import { isInvulnerable, MAPS, startAttack, startCrit, startEnemyReaction, yawOf } from './actions.js';
import { offHandKind, torchLit } from './weapons.js';

const D2R = Math.PI / 180;
const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 2;
const LIGHT_NAMES = Object.freeze({ light1: 1, light2: 1, light3: 1, light4: 1, lightTalent: 1, running: 1, rollAttack: 1, jumpLight: 1 });

/** Is `v` a big target of finKneel (the enemy sheet id / family)? */
export function isBigTarget(v) {
  const d = v && v.def;
  if (!d) return false;
  return BIG_TARGETS.includes(d.id) || BIG_TARGETS.includes(d.family) || !!d.big;
}

/** The art level of a fighter (the save's `combat.artLevels`, 1 by default, + PE-12; max III). */
export function artLevelOf(f, key) {
  const base = (f.artLevels && f.artLevels[key]) || 1;
  return Math.max(1, Math.min(ART_LEVEL_MAX, base + (f.mods ? f.mods.artLevel : 0)));
}

const LEVEL_ROWS = new Map(); // base row → [I, II, III] (frozen, built once)
/** The row of an art at the fighter's level (TERV-2b 3.2 II / III; the base row's name and clip). */
export function artRowOf(f, key, row) {
  const L = ART_LEVELS[key] || SHIELD_ART_LEVELS[key]; // (W-34h: + the parry and the shield bash)
  if (!L || !row) return row;
  const lv = artLevelOf(f, key);
  if (lv <= 1) return row;
  let list = LEVEL_ROWS.get(row);
  if (!list) {
    list = [row];
    let cur = row;
    for (let i = 1; i < ART_LEVEL_MAX; i++) {
      cur = L[i] ? Object.freeze({ ...cur, ...L[i], level: i + 1 }) : Object.freeze({ ...cur, level: i + 1 });
      list.push(cur);
    }
    LEVEL_ROWS.set(row, list);
  }
  return list[lv - 1];
}

export function createFocus(world) {
  const bus = world.bus;
  const stats = { gains: 0, spends: 0, empowered: 0, finishers: 0, nearMiss: 0, charges: 0 };
  const EV = { phase: '', frame: 0, id: null, player: 0, value: 0, max: 0, n: 0, why: '', key: null };
  const emit = (f, phase, frame, n, why, key = null) => {
    EV.phase = phase;
    EV.frame = frame;
    EV.id = f.id;
    EV.player = f.player;
    EV.value = f.focus.value;
    EV.max = maxOf(f);
    EV.n = n;
    EV.why = why;
    EV.key = key;
    bus.emit('combat:focus', EV);
  };

  function maxOf(f) {
    return FOCUS.max + (f.mods ? f.mods.focusMax : 0);
  }

  function enable(f) {
    // (R1 2026-11-30: `born` = the enabling frame — lastCombat starts there for the decay, but it is no fight: the
    // "in combat" readers (the map's fast travel, the W-72 unstuck net) use focusInCombat below, which ignores it)
    if (!f.focus) f.focus = { value: 0, lastCombat: world.frame, born: world.frame, invBoostUntil: -1, toCharge: 0, nearRoll: -1, held: 0, flashUntil: -1 };
    return f.focus;
  }

  function gain(f, kind, frame, o = null) {
    const F = f.focus;
    if (!F || !f.alive) return 0;
    const Mo = f.mods;
    let n = o && o.n != null ? o.n : FOCUS.gain[kind] ?? 0;
    if (Mo) {
      if (kind === 'light') n += Mo.focusLight;
      else if (kind === 'parry') n += Mo.focusParry;
      else if (kind === 'throwHit') n += Mo.focusRanged;
      else if (kind === 'momentum') n += Mo.momentumFocus;
    }
    if (n <= 0) return 0;
    if (Mo) {
      const melee = !!(o && o.melee);
      n *= 1 + (Mo.focusGainPct + (melee ? Mo.focusMeleePct : 0)) / 100;
      if (Mo.invFocusMul && frame < F.invBoostUntil) n *= Mo.invFocusMul;
    }
    // W-34g: the empowered Elendil's cry — the focus gain × 1.5 for its 6 s (not the song's own trickle)
    if (f.cryBuff && frame < f.cryBuff.focusUntil && kind !== 'song') n *= f.cryBuff.focusMul;
    const max = maxOf(f);
    const before = F.value;
    F.value = Math.min(max, F.value + Math.max(0, n));
    F.lastCombat = frame;
    const got = F.value - before;
    if (got > 0) {
      stats.gains++;
      emit(f, 'gain', frame, got, kind);
    }
    return got;
  }

  function spend(f, n, frame, why, key = null) {
    const F = f.focus;
    if (!F || F.value + 1e-9 < n) return false;
    F.value = Math.max(0, F.value - n);
    stats.spends++;
    emit(f, 'spend', frame, n, why, key);
    return true;
  }

  function lose(f, n, frame, why) {
    const F = f.focus;
    if (!F || F.value <= 0) return;
    F.value = Math.max(0, F.value - n);
    emit(f, 'spend', frame, n, why);
  }

  function reset(f, frame = world.frame, why = 'reset') {
    if (!f.focus) return;
    f.focus.value = 0;
    f.focus.toCharge = 0;
    f.focus.invBoostUntil = -1;
    emit(f, 'reset', frame, 0, why);
  }

  /** The empowered art cost (PE-12: 40 → 30). */
  const artCost = (f) => Math.max(0, EMPOWER.artCost + (f.mods ? f.mods.empowerCost : 0));

  // ------------------------------------------------------------------------------------------- the gains (the bus)
  bus.on('combat:hit', (e) => {
    const a = e.attacker;
    const v = e.victim;
    const fr = e.frame;
    if (v && v.focus && v.team === 'player') {
      v.focus.lastCombat = fr;
      // a blow taken (not one the guard took, not a parried / caught one) — the impatient play pays
      if (e.damage > 0 && e.guard !== 'block' && e.guard !== 'parry' && e.guard !== 'break') lose(v, -FOCUS.hitTaken, fr, 'hitTaken');
    }
    if (!a || !a.focus || a.team !== 'player' || e.spell) return;
    a.focus.lastCombat = fr;
    const act = a.act;
    const row = e.row || {};
    if (row.emp || row.fin || (act && act.empowered && !e.projectile)) return; // the empowered blows and the finishers give none
    if (e.guard === 'block' || e.guard === 'counter') return;
    if (e.crit) {
      if (e.crit === 'riposte' || e.crit === 'backstab') gain(a, 'crit', fr, { melee: true });
    } else if (e.projectile) {
      if (e.damage > 0) gain(a, 'throwHit', fr);
    } else if (e.damage > 0 || e.stance > 0) {
      const light = !!LIGHT_NAMES[e.rowName] || (e.rowName && e.rowName.startsWith('swing'));
      gain(a, light && !row.heavy ? 'light' : 'heavy', fr, { melee: true });
    }
    if (e.stanceBreak) gain(a, 'stanceBreak', fr, { melee: !e.projectile });
    if (e.lethal) gain(a, 'kill', fr, { melee: !e.projectile });
  });
  bus.on('combat:parry', (e) => {
    const P = world.players;
    for (let i = 0; i < P.length; i++) if (P[i].id === e.id && P[i].focus) gain(P[i], 'parry', e.frame, { melee: true });
  });
  bus.on('combat:block', (e) => {
    const P = world.players;
    for (let i = 0; i < P.length; i++) if (P[i].id === e.id && P[i].focus) P[i].focus.lastCombat = e.frame;
  });
  bus.on('combat:spell', (e) => {
    if (!e.inv || e.phase !== 'release') return;
    const P = world.players;
    for (let i = 0; i < P.length; i++) {
      const f = P[i];
      if (f.id === e.fid && f.focus && f.mods && f.mods.invFocusMul) f.focus.invBoostUntil = e.frame + FOCUS.invBoostFrames; // H-3
    }
  });
  bus.on('progression:rest', () => {
    for (const f of world.players) if (f.focus) reset(f, world.frame, 'rest');
  });

  // ------------------------------------------------------------------------------------------- empowering
  /** Turns the running attack `a` into `row` in place (its startup +6 f; the clip continues from the same frame). */
  function upgradeAttack(f, a, row, name, frame) {
    const t = a.t;
    a.row = row;
    a.name = name;
    a.S = row.S;
    a.A = row.A;
    a.R = row.R;
    a.activeEnd = row.S + row.A;
    a.endT = row.S + row.A + row.R;
    a.track = row.track ?? (row.heavy ? turning.lockStopBeforeHeavy : turning.lockStopBefore);
    a.multiAt = row.hits > 1 ? Math.ceil(row.A / row.hits) : -1;
    if (row.armor) {
      a.armorFrom = row.armor.from;
      a.armorTo = row.armor.to;
      a.armorPool = Math.max(a.armorPool, row.armor.poise);
    }
    if (row.iframes) {
      a.iframeFrom = row.iframes[0];
      a.iframeTo = row.iframes[1];
    }
    // the forward step: what is left of it runs on from this frame to the (longer) startup's end (the magnet is
    // measured again for the empowered reach)
    if ((row.step || 0) > 0) {
      const left = (1 - Math.min(1, a.stepPrev || 0)) * row.step;
      if (t < row.S - 1 && left > 1e-3) {
        a.stepFrom = t;
        a.stepDist = left;
        a.stepPrev = 0;
      } else a.stepDist = 0;
    } else a.stepDist = 0;
    a.empowered = true;
    if (f.onAction) f.onAction(f, a);
  }

  function upgradeStance(f, a, row) {
    a.def = row;
    a.S = row.hold;
    a.R = row.R;
    a.endT = row.hold + row.R;
    a.empowered = true;
    if (f.onAction) f.onAction(f, a);
  }

  /** The shadow step's target (TERV-2b 3.2 #3): the lock-on target, else the nearest foe ahead within range; not a boss. */
  function shadowTarget(f, sh) {
    const lock = world.lockTargetOf(f);
    const ok = (v) => v && v.alive && v.team !== f.team && !v.boss && v.act && v.act.kind !== 'critted' && v.actor && Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) <= sh.range;
    if (ok(lock)) return lock;
    let best = null;
    let bd = sh.range;
    const fx = Math.sin(f.actor.yaw);
    const fz = Math.cos(f.actor.yaw);
    for (const v of world.fighters) {
      if (!ok(v)) continue;
      const dx = v.actor.x - f.actor.x;
      const dz = v.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d < bd && (dx * fx + dz * fz) / (d || 1) > Math.cos(70 * D2R)) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  function tryEmpowerAttack(f, a, frame) {
    const row = a.empRow;
    if (!row) return;
    const key = row.emp;
    if (row.shadow) {
      const tgt = shadowTarget(f, row.shadow);
      if (!tgt) return; // nobody to step behind: the plain side step goes on, nothing spent
      if (!spend(f, artCost(f), frame, 'empower', key)) return;
      upgradeAttack(f, a, row, `${key}Emp`, frame);
      a.shadowTarget = tgt;
      a.shadowPrev = 0;
    } else {
      if (!spend(f, artCost(f), frame, 'empower', key)) return;
      if (row.kind === 'stance' || a.kind === 'stance') upgradeStance(f, a, row);
      else upgradeAttack(f, a, row, `${key}Emp`, frame);
    }
    f.focus.flashUntil = frame + EMPOWER.flashFrames;
    stats.empowered++;
    emit(f, 'empower', frame, artCost(f), 'art', key);
  }

  function tryEmpowerCast(f, a, frame) {
    const row = invEmpRow(a.row);
    if (!row || !spend(f, EMPOWER.invCost, frame, 'empower', a.row.inv)) return;
    const t = a.t;
    a.row = row;
    a.S = row.S;
    a.A = row.A;
    a.R = row.R;
    a.activeEnd = row.S + row.A;
    a.endT = row.S + row.A + row.R;
    a.empowered = true;
    void t;
    if (f.onAction) f.onAction(f, a);
    f.focus.flashUntil = frame + EMPOWER.flashFrames;
    stats.empowered++;
    emit(f, 'empower', frame, EMPOWER.invCost, 'invocation', a.row.inv);
  }

  /** TU-04: the invocation button held 40 f with no cast running → 100 focus = 1 charge of the selected one. */
  function toCharge(f, frame) {
    const Mo = f.mods;
    const F = f.focus;
    if (!Mo || !Mo.focusToCharge || !f.inv || F.toCharge >= Math.min(FOCUS.toChargePerRest, Mo.focusToCharge)) return;
    if (f.act.kind === 'cast') return;
    const id = f.inv.slots[f.inv.idx ?? 0];
    if (!id || !spend(f, FOCUS.toChargeCost, frame, 'toCharge', id)) return;
    F.toCharge++;
    f.inv.charges[id] = (f.inv.charges[id] ?? 0) + 1;
    if (f.inv.store && f.inv.store.charges) f.inv.store.charges[id] = f.inv.charges[id];
    stats.charges++;
    emit(f, 'charge', frame, 1, 'toCharge', id);
    bus.emit('combat:invocation', { phase: 'charges', frame, id, fid: f.id, player: f.player, left: f.inv.charges[id] });
  }

  function stepPlayer(f, it, frame) {
    if (!f.focus) {
      if (f.inv) enable(f); // the Shire hero (the invocations block exists on the Shire record only)
      else return;
    }
    const F = f.focus;
    if (!f.alive) {
      if (F.value > 0) reset(f, frame, 'faint');
      return;
    }
    const a = f.act;
    // the invocation button's hold — W-34g: the real binding (controller.js sets f.invKeyHeld from the `invoke`
    // button); f.invHeld stays a test / script override
    F.held = f.invHeld || f.invKeyHeld ? F.held + 1 : 0;
    // --- the empowering: the art's button still held on its holdFrames-th frame (once per action)
    if (!a.empChecked && a.t >= EMPOWER.holdFrames) {
      if ((a.kind === 'attack' || a.kind === 'stance') && a.empRow) {
        a.empChecked = true;
        const b = it && it.btn ? it.btn.skill : null;
        if (b && b.down && b.frames >= EMPOWER.holdFrames) tryEmpowerAttack(f, a, frame);
      } else if (a.kind === 'cast' && a.row && a.row.inv) {
        a.empChecked = true;
        if (F.held >= EMPOWER.holdFrames && !a.row.focusEmp) tryEmpowerCast(f, a, frame);
      }
    }
    if (F.held === FOCUS.toChargeHold) toCharge(f, frame);
    // --- the empowered extras that move the hero (before the physics)
    if (a.empowered && f.dt) {
      const row = a.row;
      const t = a.t;
      if (a.kind === 'attack' && row.rush && t > row.rush.from && t <= row.rush.to) {
        const u = (t - row.rush.from) / (row.rush.to - row.rush.from);
        const u0 = (t - 1 - row.rush.from) / (row.rush.to - row.rush.from);
        const d = (easeOut(u) - easeOut(u0)) * row.rush.dist;
        f.move.x += Math.sin(f.actor.yaw) * d;
        f.move.z += Math.cos(f.actor.yaw) * d;
      }
      if (a.kind === 'attack' && row.shadow && a.shadowTarget) shadowStep(f, a, row.shadow, frame);
      else if (a.kind === 'attack' && row.followUp && t === a.activeEnd + 2) {
        const tbl = a.cls || CLASSES[a.weapon?.class];
        const r2 = tbl && tbl[row.followUp];
        if (r2) {
          const tgt = a.target;
          const n = startAttack(f, r2, { name: row.followUp, cls: tbl, weapon: a.weapon, hand: a.hand, chainIndex: 0, frame, turnYaw: null, target: tgt, map: MAPS.MAP_PLAIN, noCost: true });
          n.empowered = true;
          n.empChecked = true;
        }
      }
    }
  }

  /** "árnyék-lépés": the capsule slides behind the target (from → to), then the backstab starts. */
  function shadowStep(f, a, sh, frame) {
    const v = a.shadowTarget;
    if (!v.alive || v.act.kind === 'critted') {
      a.shadowTarget = null;
      return;
    }
    const t = a.t;
    if (t <= sh.from) return;
    const ex = Math.sin(v.actor.yaw);
    const ez = Math.cos(v.actor.yaw);
    const px = v.actor.x - ex * sh.behind;
    const pz = v.actor.z - ez * sh.behind;
    if (t <= sh.to) {
      const u = easeOut((t - sh.from) / (sh.to - sh.from));
      const k = (u - a.shadowPrev) / Math.max(1e-3, 1 - a.shadowPrev);
      a.shadowPrev = u;
      f.move.x += (px - f.actor.x) * k;
      f.move.z += (pz - f.actor.z) * k;
      f.actor.yaw = yawOf(v.actor.x - f.actor.x, v.actor.z - f.actor.z);
    }
    if (t >= sh.to) {
      a.shadowTarget = null;
      const tbl = CLASSES[a.weapon?.class] || DAGGER;
      const bs = tbl.backstab;
      if (bs && !v.boss) {
        const c = startCrit(f, bs, 'backstab', v, a.weapon || f.main, frame);
        c.empowered = true;
      }
    }
  }

  // ------------------------------------------------------------------------------------------- the hit step
  const FIN_RIP = FINISHERS.finRangerRiposte;
  function step(frame) {
    const P = world.players;
    for (let i = 0; i < P.length; i++) {
      const f = P[i];
      const F = f.focus;
      if (!F) continue;
      if (!f.alive) {
        if (F.value > 0) reset(f, frame, 'faint'); // a faint → 0 (TERV-2b 3.1)
        continue;
      }
      const a = f.act;
      // "lándzsafal": the held point — every foe stepping into the cone after the thrust is stabbed and shoved (once)
      if (a.kind === 'attack' && a.empowered && a.row.wall && a.t >= a.activeEnd && a.t < a.activeEnd + a.row.wall.frames) wallStep(f, a, frame);
      // the near-miss roll: an enemy blow active on the hero in the roll's f1–10 (its i-frames)
      if ((a.kind === 'roll' || a.kind === 'backstep') && F.nearRoll !== a.start && a.t >= FOCUS.nearMissFrames[0] && a.t <= FOCUS.nearMissFrames[1] && nearMiss(f)) {
        F.nearRoll = a.start;
        stats.nearMiss++;
        gain(f, 'nearMiss', frame, { melee: true });
      }
      // the decay out of combat (TU-02 slower, TU-11 none)
      if (F.value > 0 && frame - F.lastCombat >= FOCUS.outOfCombat && !(f.mods && f.mods.focusKeep)) {
        F.value = Math.max(0, F.value - Math.max(0, FOCUS.decayPerS + (f.mods ? f.mods.focusDecay : 0)) / 60);
      }
    }
  }

  function nearMiss(f) {
    for (const e of world.fighters) {
      if (e.team === f.team || !e.alive) continue;
      const ea = e.act;
      if (ea.kind !== 'attack' || !ea.row || ea.t < ea.S || ea.t >= ea.activeEnd) continue;
      const reach = (ea.row.reach ?? 2.0) + FOCUS.nearMissSlack + (f.radius ?? 0.35);
      const dx = f.actor.x - e.actor.x;
      const dz = f.actor.z - e.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > reach) continue;
      if (d > 0.5 && (dx * Math.sin(e.actor.yaw) + dz * Math.cos(e.actor.yaw)) / d < Math.cos(75 * D2R)) continue;
      return true;
    }
    return false;
  }

  function wallStep(f, a, frame) {
    const w = a.row.wall;
    // once per foe for the whole held point (a list on the action, cleared per action)
    if (!a.wallHit) a.wallHit = [];
    if (a.wallAt !== a.start) {
      a.wallAt = a.start;
      a.wallHit.length = 0;
    }
    const fx = Math.sin(f.actor.yaw);
    const fz = Math.cos(f.actor.yaw);
    const cosH = Math.cos(w.halfDeg * D2R);
    for (const v of world.fighters) {
      if (v.team === f.team || !v.alive || isInvulnerable(v) || v.act.kind === 'critted') continue;
      const dx = v.actor.x - f.actor.x;
      const dz = v.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz);
      if (d - (v.radius ?? 0.35) > w.reach || d < 1e-3 || (dx * fx + dz * fz) / d < cosH) continue;
      if (a.wallHit.indexOf(v) >= 0) continue;
      a.wallHit.push(v);
      world.resolver.areaHit(f, v, a.row, v.actor.x - (dx / d) * (v.radius ?? 0.35), v.actor.y + v.height * 0.55, v.actor.z - (dz / d) * (v.radius ?? 0.35), frame);
    }
  }

  // ------------------------------------------------------------------------------------------- finishers
  /** The finisher of a riposte (or null): finKneel on a broken big target (50), else finRangerRiposte with full focus. */
  function finisherFor(f, crit) {
    const F = f.focus;
    if (!F || !crit || crit.name !== 'riposte' || !f.main) return null;
    const tbl = CLASSES[f.main.class];
    if (!tbl) return null;
    const v = crit.target;
    if (v.act.kind === 'broken' && isBigTarget(v) && F.value >= FINISHERS.finKneel.cost && tbl.finKneel) return { row: tbl.finKneel, name: 'finKneel', cost: FINISHERS.finKneel.cost };
    if (F.value >= FIN_RIP.need && tbl.finRangerRiposte) return { row: tbl.finRangerRiposte, name: 'finRangerRiposte', cost: FIN_RIP.cost };
    return null;
  }

  /** Starts a finisher (the critical; its focus spent). */
  function startFinisher(f, fin, target, weapon, frame) {
    spend(f, fin.cost, frame, 'finisher', fin.name);
    const a = startCrit(f, fin.row, fin.name, target, weapon, frame);
    a.fin = fin.name;
    stats.finishers++;
    emit(f, 'finisher', frame, fin.cost, 'finisher', fin.name);
    return a;
  }

  /** "Kés a résbe": the throw press with a broken / pinned target within 8 m and a knife — a critical at range. */
  function throwFinisher(f, frame) {
    const F = f.focus;
    const T = FINISHERS.finThrowFinish;
    if (!F || F.value < T.cost || !world.throws) return false;
    const n = world.throws.count(f, 'thrKnife');
    if (n !== null && n < T.knives) return false;
    const lock = world.lockTargetOf(f);
    const ok = (v) => v && v.alive && v.team !== f.team && v.act && (v.act.kind === 'broken' || (v.pinnedUntil ?? -1) > frame) && Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) <= T.range;
    let tgt = ok(lock) ? lock : null;
    if (!tgt) {
      let bd = T.range;
      for (const v of world.fighters) {
        if (!ok(v)) continue;
        const d = Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z);
        if (d < bd) {
          bd = d;
          tgt = v;
        }
      }
    }
    if (!tgt) return false;
    if (n !== null) f.throwStock.thrKnife = n - T.knives;
    const a = startFinisher(f, { row: THROWN_ROWS.finThrowFinish, name: 'finThrowFinish', cost: T.cost }, tgt, THROWN_WEAPONS.thrKnife, frame);
    a.throwTarget = tgt;
    return true;
  }

  /** resolve.js applyCrit: the finisher's extra (finRangerRiposte: the men / orcs within 4 m falter 60 f). */
  function finisherHit(f, v, row, frame) {
    if (row.fin !== 'finRangerRiposte') return;
    const dr = FIN_RIP.dread;
    for (const e of world.fighters) {
      if (e === v || e.team === f.team || !e.alive || e.boss || e.act.kind === 'critted') continue;
      if (Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) > dr.r) continue;
      const kind = invKindOf(e.def);
      const orc = /orc|goblin/.test(e.def?.id || '') || /orc|goblin/.test(e.def?.family || '');
      if (kind !== 'man' && !orc) continue;
      if (!canFlinch(e)) continue;
      e.poise = e.poiseMax;
      startEnemyReaction(e, 'flinch', frame, dr.frames, 'finDread');
    }
    bus.emit('combat:finisherDread', { frame, id: f.id, r: dr.r, frames: dr.frames, x: f.actor.x, y: f.actor.y, z: f.actor.z });
  }

  /** resolve.js parried(): the hero's parry with LT held and the focus → "visszavágó hárítás" (+40 stance). */
  function parried(v, attacker, frame, empStance) {
    if (!v.focus) return 0;
    const it = world.getIntent ? world.getIntent(v.player) : null;
    const b = it && it.btn ? it.btn.skill : null;
    if (!(b && b.down)) return 0;
    if (!spend(v, artCost(v), frame, 'empower', 'parry')) return 0;
    v.focus.flashUntil = frame + EMPOWER.flashFrames;
    stats.empowered++;
    emit(v, 'empower', frame, artCost(v), 'art', 'parry');
    return empStance;
  }

  /** Marks a started art / ability as empowerable (controller.js): its empowered row, if the hero has focus. */
  function armAction(f, a, empRow) {
    if (!f.focus || !empRow) return;
    a.empRow = empRow;
  }

  /** Is a fighter's lit torch in the left hand (the pack sweep's burning 2nd turn)? */
  const torchLeft = (f) => offHandKind(f) === 'torch' && torchLit(f);

  return { stats, enable, gain, spend, reset, maxOf, artCost, stepPlayer, step, finisherFor, startFinisher, throwFinisher, finisherHit, parried, armAction, torchLeft, criticals };
}
