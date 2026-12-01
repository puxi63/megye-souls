// W-34h (TERV-2b 3.7 #35–37, 3.4 #20–21, 2.4 the Kósza / bridge talents): the STEALTH ARTS of the one stealth slot
// (keyboard H, pad d-pad down held — src/input/bindings.js `stealthArt`), the SMOKE clouds of the smoking tow and the
// small stealth talents that need a per-step look. Pure: no DOM, no three (the look: src/fx/stealth.js).
//
//   const st = createStealth(world)      combat.js makes one: world.stealth
//   st.press(f, frame)                   the slot's art (f.stealthSlot) — refused with 'combat:stealthRefused'
//                                        { reason: 'none' | 'focus' | 'seen' | 'cooldown' | 'busy' }
//   st.step(frame)                       the arts' startups and ends, the smoke pool, H-5's heal in the grass
//   st.smokeAt(x, y, z, owner, frame)    a cloud where a smoking tow landed (throw.js)
//   st.inSmoke(x, z, y?)                 inside a live cloud?
//   st.smokeBlocks(ax, ay, az, bx, by, bz)  does a sight line cross a cloud (or start / end inside one)?
//   st.seenBy(f)                         the number of enemies whose eyes are on the hero now (brain.js f.aiSeesHero)
//   st.info(f)                           the HUD's slot: { id, level, ready, active, cdLeft, cost }
//   st.levelOf(f, id) / st.rowOf(f, id)  the art's level (f.stealthLevels) and its row at that level
//
// The fighter's stealth state (bound by src/progression/stealth.js from the save; a fighter without `stealthOwned` has
// no arts): f.stealthOwned [ids], f.stealthSlot id, f.stealthLevels { id: 1…3 }. Runtime fields: f.meldUntil,
// f.silentUntil, f.silentNoWindow, f.trackUntil, f.trackR, f.trackRiderR, f.kneelUntil (the track's kneel: the
// controller holds the hero), f.stealthCd { id: frame }, f.meldAmbushFocus (III), f.outlineR (KO-15), f.inSmoke.
// Events: 'combat:stealth' { phase: 'start' | 'on' | 'end', art, id, player, frame, until } · 'combat:smoke'
// { phase: 'on' | 'end' | 'cough', x, y, z, r, until, victim }.
import { SMOKE, STEALTH_ARTS, STEALTH_START, STEALTH_TALENTS } from '../data/skills/stealth.js';

const ROWS = new Map();
/** An art's row at a level (the lv rows merged in order; frozen, cached). */
export function stealthRowOf(id, level = 1) {
  const base = STEALTH_ARTS[id];
  if (!base) return null;
  const key = `${id}:${level}`;
  let r = ROWS.get(key);
  if (!r) {
    const o = { ...base, level };
    for (let i = 1; i < level; i++) if (base.lv[i]) Object.assign(o, base.lv[i]);
    r = Object.freeze(o);
    ROWS.set(key, r);
  }
  return r;
}

/** A fighter's level of an art (1…3). */
export const stealthLevelOf = (f, id) => Math.max(1, Math.min(3, (f && f.stealthLevels && f.stealthLevels[id]) || 1));

export function createStealth(world) {
  const bus = world.bus;
  const stats = { started: 0, refused: 0, melds: 0, silents: 0, tracks: 0, smokes: 0, coughs: 0, grassHeal: 0 };
  const smokes = [];
  for (let i = 0; i < SMOKE.max; i++) smokes.push({ live: false, x: 0, y: 0, z: 0, r: SMOKE.r, from: 0, until: 0, owner: null, level: 1, coughed: new Set() });

  const emit = (type, e) => bus.emit(type, e);
  const refuse = (f, frame, art, reason) => {
    stats.refused++;
    emit('combat:stealthRefused', { frame, id: f.id, player: f.player, art, reason });
    return false;
  };

  function seenBy(f) {
    const F = world.fighters;
    let n = 0;
    for (let i = 0; i < F.length; i++) if (F[i].alive && F[i].team !== f.team && F[i].aiSeesHero === f) n++;
    return n;
  }

  function inSmoke(x, z, y = null) {
    for (let i = 0; i < smokes.length; i++) {
      const c = smokes[i];
      if (!c.live) continue;
      if (y != null && (y < c.y - 0.5 || y > c.y + SMOKE.h)) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= c.r * c.r) return true;
    }
    return false;
  }

  /** A segment a → b (the eyes → the chest) against every cloud's disc (below the cloud's top): crossing cuts it. */
  function smokeBlocks(ax, ay, az, bx, by, bz) {
    for (let i = 0; i < smokes.length; i++) {
      const c = smokes[i];
      if (!c.live) continue;
      const top = c.y + SMOKE.h;
      if (ay > top && by > top) continue;
      const sx = bx - ax;
      const sz = bz - az;
      const ll = sx * sx + sz * sz;
      let u = ll > 1e-9 ? ((c.x - ax) * sx + (c.z - az) * sz) / ll : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const qx = ax + sx * u - c.x;
      const qz = az + sz * u - c.z;
      if (qx * qx + qz * qz <= c.r * c.r) return true;
    }
    return false;
  }

  const api = {
    stats,
    smokes,
    seenBy,
    inSmoke,
    smokeBlocks,
    levelOf: stealthLevelOf,
    rowOf: (f, id) => stealthRowOf(id, stealthLevelOf(f, id)),
    /** The HUD's slot of a fighter (null without arts). */
    info(f) {
      const id = f.stealthSlot;
      if (!id || !f.stealthOwned) return null;
      const row = stealthRowOf(id, stealthLevelOf(f, id));
      const frame = world.frame;
      const cd = (f.stealthCd && f.stealthCd[id]) || 0;
      const active = (id === 'stlShadowMeld' && f.meldUntil > frame) || (id === 'stlSilentStep' && f.silentUntil > frame) || (id === 'stlTrack' && f.trackUntil > frame);
      const cost = row.cost;
      const focusOk = cost <= 0 || !f.focus || f.focus.value >= cost;
      return { id, level: row.level, active, cdLeft: Math.max(0, cd - frame), ready: frame >= cd && focusOk && !active, cost };
    },
    /** The slot's art. True when it started. */
    press(f, frame) {
      const id = f.stealthSlot;
      if (!id || !f.stealthOwned || !f.stealthOwned.includes(id)) return refuse(f, frame, id || null, 'none');
      if (!f.alive || (f.act.kind !== 'idle' && f.act.kind !== 'block') || f.kneelUntil > frame) return refuse(f, frame, id, 'busy');
      const row = stealthRowOf(id, stealthLevelOf(f, id));
      const cd = f.stealthCd || (f.stealthCd = {});
      if (frame < (cd[id] || 0)) return refuse(f, frame, id, 'cooldown');
      // the meld: only when no enemy sees him (TERV-2b 3.7: "nincs „!”")
      if (id === 'stlShadowMeld' && seenBy(f) > 0) return refuse(f, frame, id, 'seen');
      if (row.cost > 0 && f.focus && world.focus) {
        if (!world.focus.spend(f, row.cost, frame, 'stealth', id)) return refuse(f, frame, id, 'focus');
      }
      const S = row.S;
      f.stealthPending = { id, row, at: frame + S, start: frame };
      // (W-55: the ranger-mark ring: stlTrack's cooldown 20 → 12 s)
      const ringCd = id === 'stlTrack' && f.mods ? Math.round(f.mods.trackCd * 60) : 0;
      cd[id] = frame + S + Math.max(60, row.cd + ringCd) + (id === 'stlTrack' ? row.frames : 0);
      if (id === 'stlTrack' || id === 'stlShadowMeld') {
        // the kneel / the drop into the shadow: crouched (the meld moves at the crouch walk)
        if (f.crouch && !f.crouch.on) f.crouch.set(true, frame, 'stealth');
        else if (!f.crouch) f.crouching = true;
      }
      if (id === 'stlTrack') f.kneelUntil = frame + S;
      stats.started++;
      emit('combat:stealth', { phase: 'start', art: id, id: f.id, player: f.player, frame, until: frame + S, level: row.level });
      return true;
    },
    smokeAt(x, y, z, owner, frame) {
      let c = null;
      for (let i = 0; i < smokes.length; i++) if (!smokes[i].live) {
        c = smokes[i];
        break;
      }
      if (!c) {
        c = smokes[0];
        for (let i = 1; i < smokes.length; i++) if (smokes[i].until < c.until) c = smokes[i];
      }
      const level = owner && owner.recipeLevels ? Math.max(1, Math.min(3, owner.recipeLevels.thrSmoke || 1)) : 1;
      c.live = true;
      c.x = x;
      c.y = y;
      c.z = z;
      c.r = SMOKE.r;
      c.from = frame;
      c.until = frame + (level >= 2 ? SMOKE.framesII : SMOKE.frames);
      c.owner = owner;
      c.level = level;
      c.coughed.clear();
      stats.smokes++;
      emit('combat:smoke', { phase: 'on', frame, x, y, z, r: c.r, until: c.until, level });
      return c;
    },
    step(frame) {
      // the smoke clouds: their ends; III: an enemy inside coughs once (stance −20)
      for (let i = 0; i < smokes.length; i++) {
        const c = smokes[i];
        if (!c.live) continue;
        if (frame >= c.until) {
          c.live = false;
          emit('combat:smoke', { phase: 'end', frame, x: c.x, y: c.y, z: c.z, r: c.r, until: c.until });
          continue;
        }
        if (c.level >= 3) {
          const F = world.fighters;
          for (let k = 0; k < F.length; k++) {
            const v = F[k];
            if (!v.alive || v.team === 'player' || c.coughed.has(v)) continue;
            if (Math.hypot(v.actor.x - c.x, v.actor.z - c.z) > c.r) continue;
            c.coughed.add(v);
            if (v.stanceMax > 0) v.stance = Math.max(1, v.stance - SMOKE.cough);
            stats.coughs++;
            emit('combat:smoke', { phase: 'cough', frame, x: v.actor.x, y: v.actor.y, z: v.actor.z, r: 0, until: c.until, victim: v.id });
          }
        }
      }
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        f.inSmoke = inSmoke(f.actor.x, f.actor.z, f.actor.y);
        const Mo = f.mods;
        f.outlineR = Mo ? Mo.outlineR : 0; // (KO-15: the outlines within 15 m always)
        // the art's startup → its effect
        const pend = f.stealthPending;
        if (pend && frame >= pend.at) {
          f.stealthPending = null;
          if (f.alive) {
            const r = pend.row;
            const until = frame + r.frames;
            if (pend.id === 'stlShadowMeld') {
              f.meldUntil = until;
              f.meldAmbushFocus = r.ambushFocus || 0;
              stats.melds++;
            } else if (pend.id === 'stlSilentStep') {
              f.silentUntil = until;
              f.silentNoWindow = !!r.noWindow;
              stats.silents++;
            } else if (pend.id === 'stlTrack') {
              f.trackUntil = until;
              f.trackR = r.r + (Mo ? Mo.trackRange : 0);
              f.trackRiderR = r.riderR || 0;
              stats.tracks++;
            }
            emit('combat:stealth', { phase: 'on', art: pend.id, id: f.id, player: f.player, frame, until, level: r.level });
          }
        }
        // the ends (one event each)
        if (f.meldUntil > 0 && frame >= f.meldUntil) {
          f.meldUntil = 0;
          emit('combat:stealth', { phase: 'end', art: 'stlShadowMeld', id: f.id, player: f.player, frame, until: frame });
        }
        if (f.silentUntil > 0 && frame >= f.silentUntil) {
          f.silentUntil = 0;
          emit('combat:stealth', { phase: 'end', art: 'stlSilentStep', id: f.id, player: f.player, frame, until: frame });
        }
        if (f.trackUntil > 0 && frame >= f.trackUntil) {
          f.trackUntil = 0;
          emit('combat:stealth', { phase: 'end', art: 'stlTrack', id: f.id, player: f.player, frame, until: frame });
        }
        // a blow taken / an attack started breaks the meld
        if (f.meldUntil > frame && (f.act.kind === 'stagger' || f.act.kind === 'attack' || !f.alive)) f.meldUntil = frame;
        // H-5 "Vadon-kamra": in tall grass, out of combat, HP +0.5 %/s
        if (Mo && Mo.grassHeal && f.alive && f.cover === 'grass' && f.hp < f.hpMax && seenBy(f) === 0) {
          const last = f.focus ? f.focus.lastCombat ?? -1e9 : -1e9;
          if (frame - last >= STEALTH_TALENTS.outOfCombat) {
            f.hp = Math.min(f.hpMax, f.hp + (f.hpMax * Mo.grassHeal) / 100 / 60);
            stats.grassHeal++;
          }
        }
      }
    },
    /** A rest / a faint: the arts' timers and the clouds off. */
    reset(f) {
      f.meldUntil = f.silentUntil = f.trackUntil = f.kneelUntil = 0;
      f.stealthPending = null;
      f.stealthCd = {};
    },
  };
  // the smoke is a cover too (a crouched hero inside it is hidden)
  if (world.ambush) world.ambush.registerCover((x, z) => (inSmoke(x, z) ? 'smoke' : null));
  return api;
}

/** The default stealth state of a fighter that has none (the sandbox / QA): the two starting arts, silent step slotted. */
export function ensureStealthState(f) {
  if (!f.stealthOwned) f.stealthOwned = STEALTH_START.slice();
  if (!f.stealthSlot || !f.stealthOwned.includes(f.stealthSlot)) f.stealthSlot = f.stealthOwned[0] || null;
  if (!f.stealthLevels) f.stealthLevels = {};
  return f;
}
