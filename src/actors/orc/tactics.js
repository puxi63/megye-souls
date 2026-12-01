// W-51c: the orc band's extra tactics (TERV-2b 4.3 Ú-16 / Ú-17 / Ú-23, and the shared parts of Ú-18) on top of the orc
// AI (src/actors/ai/orc.js = the brigand family's AI with the orcs' FAMILY). orc.js attaches this for every type whose
// sheet has `clipAlias` or `orcKit` (the W-13e orcs have neither: their behaviour is untouched). What it adds:
//   aliases    `def.clipAlias` { row: [source clip, S, A, R] }: the source's authored clip (another type's) RETIMED
//              piecewise onto this row's S / A / R (0 → 0, S → S, S + A → S + A, end → end; keys, events, marks) and
//              added to the clip library under the row key `<id>.<row>` — no new files (retimeClip below)
//   specials   the rows without a blade (`noHit`: the horn, the pine lighting, the branch throw, the chief's horn and
//              fire kick) start as reach-0 copies and act at their S (`T.effects[name](row, frame)`); a flinch, a stance
//              break or a death before S ends the action — nothing happens (the scout's horn is stopped that way)
//   horn       (orcKit.horn, Ú-16 #3) on the think beat, a fighting scout that sees the hero ≥ minDist m away blows it
//              once per life: at S every ORC band member within `r` m is alerted (alarmOrcs) and `after` frames later
//              the area is asked for one more band (getOrcHorns(ctx): ctx.orcHorn.reinforce({ x, z, frame, by }))
//   wall       (orcKit.wall, Ú-17 #3) two shield orcs of one band: the leader asks the partner to its side (`slot` m,
//              `form` frames at most), then both start the `wall` row on the same frame, facing the same way — a roll
//              to the side gets out of it; `cooldown` before the next
//   block      (shield.chance) the front block on that share of the hero's blows (rolled once per blow)
//   cover      (orcKit.cover) a token-less shield orc stands on the line from the hero to its band's archer
//   torch      (orcKit.torch, Ú-23) the torch fire on the left hand (out in water for `torch.out` frames), the burning
//              on a landed torch blow, the pine lighting (src/world/burning-tree.js), the branch throw
//              (src/actors/drover/fire.js throwAt: rolled through, a small burning pool)
// Events: 'orc:cue' { id, type, cue: 'horn' | 'hornStopped' | 'wallForm' | 'wall' | 'wallGiveUp' | 'cover' | 'ignite' |
// 'branch' | 'torchOut' | 'torchLit' | 'blockMiss', frame, x, y, z, value }, 'orc:horn' { phase: 'blow' | 'reinforce',
// … }. QA: brain.orcT (the state), brain.orcSpecial(name), T.hornAlways / T.wallAlways.
import { isFree, startAttack } from '../../combat/actions.js';
import { getBurningTrees } from '../../world/burning-tree.js';
import { bandsOf } from '../brigand/band.js';
import { getDroverFire } from '../drover/fire.js';

/** AI-only numbers (frames at 60 Hz, metres). */
export const ORC_T = Object.freeze({
  think: 20,
  wallP: 0.5, //     the share of the think beats a formed-up pair charges on
  handY: 1.3, //     the branch's release height (× height / 1.6)
  lead: 0.4, //      × the hero's velocity × the flight time
  hornFaceDeg: 120,
});

// ---------------------------------------------------------------------------------------------------- the aliases
/** Piecewise-linear frame map through the points [[src, dst], …] (ascending), clamped at the ends. */
export function frameMap(pts) {
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [a0, b0] = pts[i - 1];
      const [a1, b1] = pts[i];
      if (x <= a1) return a1 === a0 ? b1 : b0 + ((x - a0) * (b1 - b0)) / (a1 - a0);
    }
    return pts[pts.length - 1][1];
  };
}

/** A key track [[f, …rest]] remapped: strictly ascending integer frames inside 0 … end (a collision keeps the later). */
function remapTrack(track, map, end) {
  const out = [];
  for (const k of track) {
    const f = Math.max(0, Math.min(end, Math.round(map(k[0]))));
    const nk = [f, ...k.slice(1)];
    if (out.length && out[out.length - 1][0] >= f) out[out.length - 1] = nk;
    else out.push(nk);
  }
  return out;
}

/**
 * A clip json retimed from the source row's S / A / R (`src` [S, A, R]) onto `row` (S, A, R): a new json named
 * `<source>@<key>` with `row: key`. Pure (the node QA tests it).
 */
export function retimeClip(j, src, row, key) {
  const [sS, sA] = src;
  const end = row.S + row.A + row.R;
  const map = frameMap([[0, 0], [sS, row.S], [sS + sA, row.S + row.A], [j.frames, end]]);
  const keys = {};
  for (const [b, t] of Object.entries(j.keys || {})) keys[b] = remapTrack(t, map, end);
  const marks = {};
  for (const [m, v] of Object.entries(j.marks || {})) marks[m] = Math.round(map(v));
  const events = (j.events || []).map((e) => ({ ...e, f: e.type === 'end' ? end : Math.max(0, Math.min(end, Math.round(map(e.f)))) }));
  return {
    ...j,
    name: `${j.name}@${key}`,
    row: key,
    frames: end,
    mirror: undefined,
    marks,
    keys,
    hips: j.hips ? remapTrack(j.hips, map, end) : j.hips,
    root: j.root ? remapTrack(j.root, map, end) : j.root,
    events,
    source: { ...(j.source || {}), alias: `${j.name} ${src.join('/')} → ${row.S}/${row.A}/${row.R} (W-51c)` },
  };
}

/** The clip files a W-51c sheet needs beyond the orcs' COMMON list: its alias sources and `clipSet`. */
export function aliasSourcesOf(def) {
  const set = new Set(def.clipSet || []);
  for (const v of Object.values(def.clipAlias || {})) set.add(v[0]);
  return [...set];
}

/** Adds the retimed aliases of `def` to the library (once per library and type). Returns how many were added. */
export function addAliases(lib, def) {
  if (!lib?.json || !def.clipAlias) return 0;
  let n = 0;
  for (const [rowName, [src, S, A, R]] of Object.entries(def.clipAlias)) {
    const row = def.attacks[rowName];
    const j = lib.json.get(src);
    if (!row || !j) continue;
    const key = `${def.id}.${rowName}`;
    const name = `${src}@${key}`;
    if (lib.has(name)) continue;
    lib.add(retimeClip(j, [S, A, R], row, key));
    n++;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------- the horn
/**
 * Every orc (family 'orc') of every band within `r` m of (x, z) alerted on the hero (no line of sight needed).
 * Returns the number of orcs that were not already fighting.
 */
export function alarmOrcs(ctx, x, z, r, hero, frame) {
  let n = 0;
  for (const band of bandsOf(ctx).values()) {
    for (const m of band.members) {
      if (m.removed || !m.fighter?.alive || m.def?.family !== 'orc' || !m.brain) continue;
      if (Math.hypot(m.actor.x - x, m.actor.z - z) > r) continue;
      const st = m.brain.state;
      if (st === 'combat' || st === 'alert') continue;
      if (hero) m.brain.target = hero;
      m.brain.lastSeen = frame;
      if (st === 'return') m.brain.state = 'combat';
      else m.brain.alert(frame, true);
      n++;
    }
  }
  return n;
}

/**
 * The horn's reinforcements of a scene (one per ctx): schedule({ x, z, frame, due, by }); step(frame) asks the area at
 * `due` — ctx.orcHorn.reinforce(entry) (the area spawns a band from its nearest camp; without the hook only the event
 * goes out). Every W-51c orc steps it; an area should step it too (the horn's band may be dead by then).
 */
export function getOrcHorns(ctx) {
  if (ctx.orcHorns) return ctx.orcHorns;
  const pending = [];
  const stats = { blown: 0, reinforced: 0, asked: 0 };
  let last = -1;
  const api = {
    pending,
    stats,
    schedule(e) {
      pending.push(e);
      stats.blown++;
    },
    step(frame) {
      if (frame === last) return;
      last = frame;
      for (let i = pending.length - 1; i >= 0; i--) {
        const e = pending[i];
        if (frame < e.due) continue;
        pending.splice(i, 1);
        let got = null;
        if (ctx.orcHorn?.reinforce) {
          stats.asked++;
          try {
            got = ctx.orcHorn.reinforce(e) ?? null;
          } catch (err) {
            console.warn('orc horn: reinforce failed', err);
          }
        }
        stats.reinforced++;
        ctx.bus?.emit('orc:horn', { phase: 'reinforce', frame, x: e.x, z: e.z, by: e.by, answered: !!got });
      }
    },
  };
  ctx.orcHorns = api;
  return api;
}

// ---------------------------------------------------------------------------------------------------- the tactics
export function attachOrcTactics(enemy, env, brain) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const K = def.orcKit || {};
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || f.world?.bus || null;
  const lib = enemy.anim?.lib || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const S = brain.br;
  const T = {
    aliases: 0, nextThink: 0, special: null, acted: -1, specials: 0,
    horn: false, horns: 0, hornStopped: 0, hornAlarmed: 0,
    wall: null, walls: 0, wallForms: 0, wallGiveUps: 0, wallReady: 0,
    blocks: 0, blockMisses: 0, covers: 0,
    ignites: 0, branches: 0, branchAt: -1e9, burnsSet: 0, torchOutUntil: -1, torchOuts: 0, igniteTarget: null, ranged: false,
    effects: {},
  };
  T.hornAlways = null;
  T.wallAlways = null;
  brain.orcT = T;
  const horns = getOrcHorns(ctx);
  const fire = K.torch ? getDroverFire(ctx) : null;
  const trees = K.torch ? getBurningTrees(ctx) : null;

  // ---- the aliases (the source files loaded with the family's own list; added once they are in)
  if (lib?.load && def.clipAlias) {
    lib.load(aliasSourcesOf(def)).then(() => {
      addAliases(lib, def);
      // (how many of this type's aliases the library holds — an earlier one of the type may have added them)
      T.aliases = Object.entries(def.clipAlias).filter(([row, v]) => lib.has(`${v[0]}@${def.id}.${row}`)).length;
    }).catch((err) => console.warn('orc: alias clips not loaded', err));
  }

  const CUE = { id: enemy.id, type: def.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 1.3;
    CUE.z = f.actor.z;
    CUE.value = value;
    bus?.emit('orc:cue', CUE);
  }
  T.cue = cue;

  // ---- the rows without a blade
  const SPECIAL = {};
  for (const [k, r] of Object.entries(atk)) if (r.noHit) SPECIAL[k] = Object.freeze({ ...r, reach: 0, blade: 0, dmg: 0, poise: 0, base: r });
  T.SPECIAL = SPECIAL;
  function special(name, frame) {
    const row = SPECIAL[name];
    const h = brain.target || env.heroes()[0] || null;
    if (!row || !isFree(f) || !h || !f.alive) return false;
    f.aiTarget = h;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    T.special = name;
    T.acted = -1;
    T.specials++;
    if (name === 'horn' && K.horn) T.horn = true;
    if (name === 'branch') {
      T.branchAt = frame;
      T.branches++;
    }
    if (name === 'ignite') T.ignites++;
    return true;
  }
  T.special = null;
  T.start = special;
  brain.orcSpecial = (name) => special(name, env.frame ?? 0);

  /** Ticks the running special: its effect at S; a special cut short (flinch, break, death) is noted. */
  function tickSpecial(frame) {
    const a = f.act;
    const mine = a.kind === 'attack' && SPECIAL[a.name] && a.row === SPECIAL[a.name];
    if (!mine) {
      if (T.special) {
        if (T.special === 'horn' && T.acted < 0) {
          T.hornStopped++;
          cue('hornStopped', frame);
        }
        T.special = null;
        if (T.ranged) {
          env.tokens.release(enemy, frame);
          T.ranged = false;
        }
      }
      return;
    }
    if (a.t < a.S || T.acted === a.start) return;
    T.acted = a.start;
    const fx = T.effects[a.name];
    if (fx) fx(a.row.base, frame);
  }

  // ---- the horn (Ú-16 #3)
  T.effects.horn = T.effects.horn || ((row, frame) => {
    if (!K.horn) return;
    const H = K.horn;
    const h = brain.target || env.heroes()[0] || null;
    T.horns++;
    T.hornAlarmed = alarmOrcs(ctx, f.actor.x, f.actor.z, H.r, h, frame);
    horns.schedule({ x: f.actor.x, z: f.actor.z, frame, due: frame + H.after, by: enemy.id });
    cue('horn', frame, T.hornAlarmed);
    bus?.emit('orc:horn', { phase: 'blow', frame, x: f.actor.x, z: f.actor.z, by: enemy.id, alarmed: T.hornAlarmed, r: H.r, due: frame + H.after });
    const sfx = ctx.orcSfx;
    try {
      sfx?.play?.('orc_shout', f.actor.x, f.actor.y + 1.4, f.actor.z, 3);
    } catch {
      // the bank may not be decoded yet
    }
  });

  // ---- the torch (Ú-23)
  const torchOut = (frame) => !!def.weapons?.torch && frame < T.torchOutUntil;
  let torchFire = null;
  if (K.torch && def.weapons?.torch && enemy.kit?.ready) {
    enemy.kit.ready.then((kit) => {
      if (enemy.removed || !kit.off || !ctx.atmos?.fires) return;
      const fp = kit.meta?.off?.flame || [0, 0, -0.53];
      torchFire = ctx.atmos.fires.add({ kind: 'torch', attach: kit.off, offset: fp });
      enemy.orcTorch = torchFire;
    }).catch(() => {});
  }
  function stepTorch(frame) {
    if (!K.torch) return;
    if (!f.alive) {
      torchFire?.setLit?.(false);
      return;
    }
    const wet = typeof ctx.waterAt === 'function' && ctx.waterAt(f.actor.x, f.actor.z);
    if (wet && !torchOut(frame)) {
      T.torchOutUntil = frame + (def.torch?.out ?? 90);
      T.torchOuts++;
      torchFire?.setLit?.(false);
      cue('torchOut', frame);
    } else if (wet) T.torchOutUntil = frame + (def.torch?.out ?? 90);
    else if (T.torchOutUntil > 0 && frame >= T.torchOutUntil) {
      T.torchOutUntil = -1;
      torchFire?.setLit?.(true);
      cue('torchLit', frame);
    }
  }
  if (K.torch) {
    // the torch out: no torch blow
    const pick0 = brain.pickAttack;
    brain.pickAttack = (b = brain) => {
      const k = pick0(b);
      return k === 'torch' && torchOut(env.frame ?? 0) ? null : k;
    };
    T.effects.ignite = (row, frame) => {
      const tr = T.igniteTarget || trees.nearest(f.actor.x, f.actor.z, row.ignite.within);
      T.igniteTarget = null;
      if (tr && trees.ignite(tr, f, row.ignite, frame)) cue('ignite', frame);
    };
    T.effects.branch = (row, frame) => {
      const h = brain.target || env.heroes()[0];
      if (!h) return;
      const k = (def.height ?? 1.6) / 1.6;
      const yaw = f.actor.yaw;
      const x0 = f.actor.x + Math.sin(yaw) * 0.45;
      const z0 = f.actor.z + Math.cos(yaw) * 0.45;
      const y0 = f.actor.y + ORC_T.handY * k;
      const d = Math.hypot(h.actor.x - x0, h.actor.z - z0);
      const tf = d / row.projectile.speed;
      const vx = h.move ? h.move.x * 60 : 0;
      const vz = h.move ? h.move.z * 60 : 0;
      fire.throwAt(f, row, x0, y0, z0, h.actor.x + vx * tf * ORC_T.lead, h.actor.z + vz * tf * ORC_T.lead, frame);
      cue('branch', frame);
    };
  }
  // a landed (unguarded) fire blow with `burn` sets the hero burning (the drovers' fire.js)
  if (bus && Object.values(atk).some((r) => r.burn)) {
    const burnFire = getDroverFire(ctx);
    bus.on('combat:hit', (e) => {
      if (enemy.removed || e.attacker !== f || !e.victim || e.victim.team === f.team || e.guard) return;
      const row = e.row?.base || e.row;
      if (row && row.burn && !e.lethal && !row.noHit) {
        burnFire.burn(e.victim, row, f, e.frame ?? env.frame ?? 0);
        T.burnsSet++;
      }
    });
  }

  // ---- the front block by chance (Ú-17: 70 %)
  if (def.shield?.chance != null && f.guard) {
    const g0 = f.guard;
    let key = null;
    let ok = true;
    f.guard = (attacker, act, row, frame) => {
      const k = `${attacker?.id}:${act?.start}:${act?.name}`;
      if (k !== key) {
        key = k;
        ok = rng().next() < def.shield.chance;
        if (!ok && S.guardUp) {
          T.blockMisses++;
          cue('blockMiss', frame);
        }
      }
      if (!ok) return null;
      const res = g0(attacker, act, row, frame);
      if (res) T.blocks++;
      return res;
    };
  }

  // ---- the think beat
  function think(frame) {
    if (frame < T.nextThink) return;
    T.nextThink = frame + ORC_T.think;
    if (!f.alive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    const h = brain.target;
    const d = brain.dist;
    // the horn: once per life, seen, at range, not while passive (unless forced by the QA)
    if (K.horn && !T.horn && brain.seen && (!brain.passive || T.hornAlways === true) && T.hornAlways !== false) {
      const p = T.hornAlways === true ? 1 : K.horn.p;
      if (d >= K.horn.minDist && rng().next() < p) {
        if (brain.token) {
          env.tokens.drop(enemy);
          brain.token = false;
        }
        special('horn', frame);
        return;
      }
    }
    if (brain.passive) return;
    // the torch man: the pine first, then the branch
    if (K.torch && !torchOut(frame)) {
      const tr = trees.nearest(f.actor.x, f.actor.z, atk.ignite.ignite.within);
      if (tr && rng().next() < K.torch.igniteP) {
        T.igniteTarget = tr;
        f.actor.yaw = Math.atan2(tr.x - f.actor.x, tr.z - f.actor.z);
        if (brain.token) {
          env.tokens.drop(enemy);
          brain.token = false;
        }
        special('ignite', frame);
        return;
      }
      const R = atk.branch.range;
      if (brain.seen && frame - T.branchAt >= K.torch.branchGap && d >= R[0] && d <= R[1] && rng().next() < K.torch.branchP) {
        if (brain.token) {
          env.tokens.drop(enemy);
          brain.token = false;
        }
        if (env.tokens.request(enemy, h, 'ranged', frame)) {
          T.ranged = true;
          if (!special('branch', frame)) {
            env.tokens.release(enemy, frame);
            T.ranged = false;
          }
        }
        return;
      }
    }
    // the shield wall: a partner of the band, both free and fighting
    if (K.wall && !T.wall && frame >= T.wallReady && T.wallAlways !== false) {
      const W = K.wall;
      const row = atk.wall;
      if (d >= row.minRange && d <= row.range + 1 && (T.wallAlways === true || rng().next() < ORC_T.wallP)) {
        const p = partnerOf(h);
        if (p) {
          T.wall = { partner: p, lead: true, from: frame, slot: { x: p.actor.x, z: p.actor.z } };
          p.brain.orcT.wall = { partner: enemy, lead: false, from: frame, slot: T.wall.slot };
          T.wallForms++;
          cue('wallForm', frame);
          void W;
        }
      }
    }
  }
  function partnerOf(h) {
    const W = K.wall;
    for (const m of brain.band?.members || []) {
      if (m === enemy || m.removed || !m.fighter.alive || m.def.id !== def.id || !m.brain?.orcT) continue;
      if (m.brain.orcT.wall || m.brain.passive || m.brain.state !== 'combat' || !isFree(m.fighter) || m.brain.target !== h) continue;
      if (Math.hypot(m.actor.x - f.actor.x, m.actor.z - f.actor.z) > W.partner) continue;
      return m;
    }
    return null;
  }
  function endWall(frame, gaveUp) {
    const w = T.wall;
    if (!w) return;
    const p = w.partner;
    if (p?.brain?.orcT?.wall?.partner === enemy) {
      p.brain.orcT.wall = null;
      p.brain.orcT.wallReady = frame + (gaveUp ? 120 : K.wall.cooldown);
    }
    T.wall = null;
    T.wallReady = frame + (gaveUp ? 120 : K.wall.cooldown);
    if (gaveUp) {
      T.wallGiveUps++;
      cue('wallGiveUp', frame);
    }
  }
  /** The leader: the partner's slot beside it; both formed → both charge on this very frame. */
  function stepWall(frame) {
    const w = T.wall;
    if (!w) return;
    const p = w.partner;
    const h = brain.target;
    if (!w.lead) {
      // the partner walks to the slot the leader keeps fresh
      if (!isFree(f) || !p?.brain?.orcT?.wall) {
        if (!p?.brain?.orcT?.wall) T.wall = null;
        return;
      }
      const dx = w.slot.x - f.actor.x;
      const dz = w.slot.z - f.actor.z;
      const l = Math.hypot(dx, dz);
      const v = l > K.wall.slack ? Math.min(def.move.charge * 0.8, def.move.combat + l) : 0;
      enemy.want.vx = l > 1e-3 ? (dx / l) * v : 0;
      enemy.want.vz = l > 1e-3 ? (dz / l) * v : 0;
      if (h) brain.face(h);
      return;
    }
    if (!f.alive || !p.fighter.alive || p.removed || !h || brain.state !== 'combat' || frame - w.from > K.wall.form) {
      endWall(frame, true);
      return;
    }
    if (!isFree(f) || !isFree(p.fighter)) return;
    const dx = h.actor.x - f.actor.x;
    const dz = h.actor.z - f.actor.z;
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d;
    const uz = dz / d;
    // the side the partner is on (the right of the leader's line to the hero is (uz, −ux))
    const side = (p.actor.x - f.actor.x) * uz - (p.actor.z - f.actor.z) * ux >= 0 ? 1 : -1;
    w.slot.x = f.actor.x + uz * side * K.wall.slot;
    w.slot.z = f.actor.z - ux * side * K.wall.slot;
    enemy.want.vx = 0;
    enemy.want.vz = 0;
    brain.face(h);
    const off = Math.hypot(p.actor.x - w.slot.x, p.actor.z - w.slot.z);
    if (off <= K.wall.slack && d >= atk.wall.minRange - 0.5 && d <= atk.wall.range + 1.5) {
      const yaw = Math.atan2(ux, uz);
      f.actor.yaw = yaw;
      p.actor.yaw = yaw;
      p.brain.target = h;
      const a = brain.attack('wall', frame);
      const b = p.brain.attack('wall', frame);
      if (a || b) {
        T.walls++;
        cue('wall', frame, a && b ? 2 : 1);
      }
      endWall(frame, false);
    }
  }

  // ---- the cover of the band's archer (a token-less shield orc)
  function stepCover() {
    const C = K.cover;
    if (!C || T.wall || brain.token || brain.passive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    const h = brain.target;
    let arch = null;
    for (const m of brain.band?.members || []) if (!m.removed && m.fighter.alive && m.def.role === 'archer' && Math.hypot(m.actor.x - h.actor.x, m.actor.z - h.actor.z) >= C.archerMin) arch = m;
    if (!arch) return;
    const ax = arch.actor.x - h.actor.x;
    const az = arch.actor.z - h.actor.z;
    const al = Math.hypot(ax, az) || 1;
    const tx = h.actor.x + (ax / al) * C.dist;
    const tz = h.actor.z + (az / al) * C.dist;
    const dx = tx - f.actor.x;
    const dz = tz - f.actor.z;
    const l = Math.hypot(dx, dz);
    const v = l > 0.4 ? Math.min(def.move.charge * 0.75, def.move.combat * Math.max(1, l)) : 0;
    enemy.want.vx = l > 1e-3 ? (dx / l) * v : 0;
    enemy.want.vz = l > 1e-3 ? (dz / l) * v : 0;
    brain.face(h);
    T.covers++;
  }

  // ---- the step (after the orc AI's own)
  T.step = (frame) => {
    horns.step(frame);
    if (fire) fire.step(frame);
    if (trees) trees.step(frame);
    if (f.alive) {
      think(frame);
      stepWall(frame);
      stepCover();
      tickSpecial(frame);
    } else if (T.wall) endWall(frame, true);
    stepTorch(frame);
  };
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    torchFire?.remove?.();
    torchFire = null;
    dispose0();
  };
  return T;
}
