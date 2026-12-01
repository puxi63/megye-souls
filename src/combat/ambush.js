// W-34a: hiding and the ambush (TERV-2 1.3 "Les-szúrás", 1.2 rule 4; numbers: src/data/skills/stealth.js). Pure: no
// DOM, no three — the darkened silhouette is the hero's (actors/player.js, a second src/fx/xray.js instance), the
// brain's concealment hook reads `fighter.hidden` (src/actors/ai/brain.js sense()).
//
//   const am = createAmbush(world)        combat.js makes one: world.ambush
//   am.registerCover(fn)                  an area / scene: fn(x, z) → 'grass' | 'hedge' | 'reeds' | 'ditch' | null (the
//                                         tall-grass patches, the hedge foot, the reeds, a ditch); returns an unregister
//   am.step(frame)                        after the players' commands (combat.js): every player fighter's `cover`,
//                                         `hidden`, `hiddenAt` (the last frame it was hidden) — 'combat:hidden' { on }
//   am.find(f, frame)                     the light press (controller.js, before findCrit): the ambush critical when
//                                         the hero was hidden within `window` f and an UNAWARE foe stands within reach
//                                         with its back to him → { target, row, name: 'backstab', variant } | null
//   am.began(f, target, frame)            the ambush started: the victim's group is dazed (its alarm comes 3 s late)
//   am.coverAt(x, z)                      the cover kind at a point (QA)
//
// "Has not noticed": fighter.unaware or fighter.aiIdle (the brain's idle / return state, src/actors/ai/brain.js).
// Fighter fields: f.cover (the kind or null), f.hidden (bool), f.hiddenAt (frame), f.hiddenReveal (m — the kind's
// reveal distance, for the brain); enemies: f.dazeUntil (an alert before it is put off) and f.dazeAlertAt (when the
// put-off alarm sounds).
import { CLASSES } from '../data/frames.js';
import { COVER, STEALTH } from '../data/skills/stealth.js';

const D2R = Math.PI / 180;
const BACK_COS = Math.cos(STEALTH.backDeg * D2R);
const OUT = { target: null, row: null, name: 'backstab', variant: null };
const P0 = { x: 0, y: 0, z: 0 };
const P1 = { x: 0, y: 0, z: 0 };

// the ambush row of a class without its own (mace / greatsword / staff): its backstab × 1.25, the 'rise' variant
const DERIVED = new Map();
function derivedRow(cls, tbl) {
  let r = DERIVED.get(cls);
  if (!r && tbl.backstab) {
    r = Object.freeze({ ...tbl.backstab, MV: Math.round(tbl.backstab.MV * STEALTH.mult * 100) / 100, ambush: 'rise', lunge: Object.freeze({ from: 4, to: Math.max(8, tbl.backstab.S - 8), standoff: 0.85 }) });
    DERIVED.set(cls, r);
  }
  return r || null;
}

/** The ambush row of a weapon class for a cover variant ('rise' | 'hedge'). */
export function ambushRowOf(cls, variant) {
  const tbl = CLASSES[cls];
  if (!tbl) return null;
  if (variant === 'hedge' && tbl.ambushHedge) return tbl.ambushHedge;
  if (tbl.ambush) return tbl.ambush;
  return derivedRow(cls, tbl);
}

/** May this enemy be ambushed at all (TERV-2 1.3: never a boss, the Rider, a troll)? */
export function ambushable(v) {
  if (!v || v.boss || v.def?.boss || v.def?.noAmbush) return false;
  return !STEALTH.noAmbush.includes(v.def?.id);
}

export function createAmbush(world) {
  const covers = [];
  const stats = { ambushes: 0, hiddenFrames: 0 };

  function coverAt(x, z) {
    for (let i = 0; i < covers.length; i++) {
      const k = covers[i](x, z);
      if (k) return k;
    }
    return null;
  }

  /** Is the fighter in a state that keeps it hidden (crouched, not attacking / rolling / sprinting, alive)? */
  function stillEnough(f) {
    if (!f.alive || !f.crouching) return false;
    const k = f.act.kind;
    if (k === 'attack' || k === 'roll' || k === 'backstep' || k === 'jump' || k === 'cast') return false;
    return f.sprintFrames === 0;
  }

  const api = {
    stats,
    covers,
    coverAt,
    registerCover(fn) {
      covers.push(fn);
      return () => {
        const i = covers.indexOf(fn);
        if (i >= 0) covers.splice(i, 1);
      };
    },
    step(frame) {
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        const area = covers.length && f.alive ? coverAt(f.actor.x, f.actor.z) : null;
        f.cover = area;
        // W-34h: the shadow meld hides him in the open too (stealth-arts.js f.meldUntil)
        const kind = area || (f.alive && f.meldUntil > frame ? 'meld' : null);
        const on = !!kind && stillEnough(f);
        if (on) {
          f.hiddenAt = frame;
          f.hiddenKind = kind;
          // (W-34h KO-07 "Árnyék a fűben": the reveal distance × 0.6 — [értelmezés] the "észlelés-telítődés")
          f.hiddenReveal = (COVER[kind]?.reveal ?? 2.2) * (f.mods ? f.mods.coverSatMul : 1);
          stats.hiddenFrames++;
        }
        if (on !== !!f.hidden) {
          f.hidden = on;
          world.emit('combat:hidden', { frame, id: f.id, player: f.player, on, cover: kind });
          // W-34h KO-15: rolled back into cover within 2 s of an ambush — the enemies lose him (brain.js f.vanishAt)
          if (on && frame <= (f.rehideUntil ?? -1)) {
            f.rehideUntil = -1;
            f.vanishAt = frame;
            world.emit('combat:vanish', { frame, id: f.id, player: f.player, cover: kind });
          }
        }
      }
    },
    /** The ambush critical for the light press now, or null (see the header). Shared result object. */
    find(f, frame) {
      // (W-34h stlSilentStep III: during the silent step no hiding window is needed)
      const noWindow = f.silentNoWindow && f.silentUntil > frame;
      if (!noWindow && !(frame - (f.hiddenAt ?? -1e9) <= STEALTH.window)) return null;
      const cls = f.main?.class;
      if (!cls || !CLASSES[cls]?.backstab) return null;
      const variant = (frame - (f.hiddenAt ?? -1e9) <= STEALTH.window && COVER[f.hiddenKind]?.clip) || 'rise';
      const reach = STEALTH.reach[variant] ?? STEALTH.reach.rise;
      const F = world.fighters;
      const phys = world.getPhys();
      let best = null;
      let bd = Infinity;
      for (let i = 0; i < F.length; i++) {
        const e = F[i];
        if (e === f || e.team === f.team || !e.alive || !(e.unaware || e.aiIdle) || !ambushable(e)) continue;
        const k = e.act.kind;
        if (k === 'attack' || k === 'critted' || k === 'broken') continue;
        const dx = f.actor.x - e.actor.x;
        const dz = f.actor.z - e.actor.z;
        const d = Math.hypot(dx, dz);
        if (d < 1e-6 || d > reach + (e.radius ?? 0.35) || d >= bd) continue;
        if (Math.abs(f.actor.y - e.actor.y) > 1.2) continue;
        // the hero behind it: within ± backDeg of its back
        const behind = -((dx / d) * Math.sin(e.actor.yaw) + (dz / d) * Math.cos(e.actor.yaw));
        if (behind < BACK_COS) continue;
        // the lunge's path must be free (a hedge without a gap, a wall): knee and chest rays
        if (phys && phys.lineOfSight) {
          let blocked = false;
          for (const hy of [0.5, 1.1]) {
            P0.x = f.actor.x; P0.y = f.actor.y + hy; P0.z = f.actor.z;
            P1.x = e.actor.x; P1.y = e.actor.y + hy; P1.z = e.actor.z;
            if (!phys.lineOfSight(P0, P1)) blocked = true;
          }
          if (blocked) continue;
        }
        best = e;
        bd = d;
      }
      if (!best) return null;
      OUT.target = best;
      OUT.row = ambushRowOf(cls, variant);
      OUT.variant = variant;
      return OUT.row ? OUT : null;
    },
    /** The ambush began on `target`: its group (TERV 6: the 12 m alert radius) raises the alarm 3 s late. */
    began(f, target, frame) {
      stats.ambushes++;
      const F = world.fighters;
      for (let i = 0; i < F.length; i++) {
        const e = F[i];
        if (e.team === f.team || !e.alive) continue;
        if (Math.hypot(e.actor.x - target.actor.x, e.actor.z - target.actor.z) > 12) continue;
        // (counted from the blow: the critical lands at its S)
        const at = frame + (f.act.kind === 'crit' ? f.act.S : 0);
        e.dazeUntil = at + STEALTH.dazeWindow;
        e.dazeAlertAt = at + STEALTH.dazeDelay + (f.mods ? f.mods.ambushDaze : 0); // (W-34d KO-08: 3 → 5 s)
      }
      // W-34h: KO-15's re-hide window opens; stlShadowMeld III: an ambush out of the meld gives +30 focus back
      if (f.mods && f.mods.rehide) f.rehideUntil = frame + Math.max(0, (f.act.endT ?? 0) - (f.act.t ?? 0)) + f.mods.rehide; // (counted from the ambush's end)
      if (f.hiddenKind === 'meld' && f.meldAmbushFocus > 0 && world.focus && f.focus) world.focus.gain(f, 'crit', frame, { n: f.meldAmbushFocus });
      world.emit('combat:ambush', { frame, id: f.id, player: f.player, target: target.id, variant: f.act.ambush, cover: f.hiddenKind || null });
    },
  };
  return api;
}
