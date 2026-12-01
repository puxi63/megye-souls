// W-72: the hero's "unstuck" safety net. The user (playtest, the Shire): "hídról visszafelé bele lehet ragadni; meg
// máshol is már beragadtam a textúrába" — a pocket between colliders the capsule can walk (or slide) into but not out
// of. The geometry is fixed where found (NOTES-W72-beragadas.md); this net catches whatever is left.
//
//   const net = createUnstuck(ctx, { hero, blocked, accept, fallback, fade });
//   net.step(frame)      // every simulation step, after the physics moved the hero (an area's step is fine)
//   net.stats / net.debug()
//
// Rules (TERV 4.3 capsule; nothing is saved — save compatible by construction):
//   - every UNSTUCK.saveEvery frames a SAFE SPOT is remembered when the hero stands on walkable ground (grounded, not
//     on a steep face), his capsule free of the statics, `accept(spot)` (the area: e.g. not in the deep water) — the
//     last UNSTUCK.history spots, only where he really walked (a jump > UNSTUCK.teleportJump in one frame — a door, a
//     fast travel, a rescue — forgets them: the spots are always on his own side of any wall or river)
//   - STUCK: movement input (the fighter's wanted move ≥ UNSTUCK.inputMin per frame) for UNSTUCK.stuckFrames (~2 s)
//     while his position stays within UNSTUCK.moveMax; or his capsule inside a collider for UNSTUCK.penFrames. Then a
//     physics probe (the real controller, src/phys/controller.js moveBody, on a scratch body that is not in the world)
//     walks 8 directions from where he stands (and once more from each end): if any walk gets UNSTUCK.escape m away it
//     is NOT a pocket (pressing into a plain wall: nothing happens)
//   - a pocket: the newest safe spot at least UNSTUCK.minAway away (its capsule free now) — or the area's
//     `fallback()` (the Shire: the last lit fire) — behind a short fade (`fade(on)`, optional)
//   - never while `blocked()` (the area: menus, cutscenes, the Rider's script catch logic, a boss arena), while the
//     hero fights (hit in the last 5 s, his focus in combat, an attack / roll / stagger running) or is dead
import { Body, moveBody } from './controller.js';
import { MASK } from './math.js';

export const UNSTUCK = Object.freeze({
  saveEvery: 30, //      frames between safe-spot samples (0.5 s)
  history: 12, //        safe spots kept
  saveMinStep: 0.4, //   a new spot only this far from the newest one (standing still keeps the history)
  stuckFrames: 120, //   ~2 s of movement input without displacement
  inputMin: 0.012, //    m per frame wanted (≥ 0.72 m/s; the walk is 1.7 m/s)
  moveMax: 0.35, //      net displacement over the window below this = no progress
  penFrames: 45, //      the capsule inside a collider this long (with input or not)
  penTol: 0.08, //       m of penetration tolerated (a resting contact is 0.02)
  escape: 2.0, //        a probe walk this far away = free (not a pocket)
  probeFrames: 30, //    frames per probe walk (4 m/s: 2 m)
  probeSpeed: 4.0,
  minAway: 0.8, //       a rescue spot at least this far from where he is stuck
  teleportJump: 3.0, //  m in one frame = a teleport: the history is forgotten
  cooldown: 240, //      frames after a rescue (or a probe that found him free) before the next probe
  fadeFrames: 14, //     the fade's dark frames before the move
  combatHold: 300, //    frames after a hit taken / a combat action
});

const DIR8 = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];

/**
 * The probe: does a capsule at (x, y, z) get UNSTUCK.escape m away walking in any of 8 directions (and once more from
 * each end)? Pure physics on a scratch body. Returns { free, reach, walks }.
 */
export function probeEscape(world, at, o = {}) {
  const U = { ...UNSTUCK, ...o };
  const b = new Body({ kind: 'probe', radius: at.radius ?? 0.35, height: at.height ?? 1.85, sleepable: false });
  const step = (U.probeSpeed ?? 4) / 60;
  const ends = [];
  let reach = 0;
  let walks = 0;
  const run = (sx, sy, sz, depth) => {
    for (const [dx, dz] of DIR8) {
      b.teleport(sx, sy, sz);
      b.grounded = true;
      for (let f = 0; f < U.probeFrames; f++) moveBody(world, b, dx * step, dz * step, 1 / 60);
      walks++;
      const d = Math.hypot(b.x - at.x, b.z - at.z);
      reach = Math.max(reach, d);
      if (d >= U.escape) return true;
      if (depth === 0) ends.push([b.x, b.y, b.z]);
    }
    return false;
  };
  if (run(at.x, at.y, at.z, 0)) return { free: true, reach, walks };
  // once more from each end that got somewhere (a pocket's own floor: they all stay inside it)
  const seen = new Set();
  for (const [x, y, z] of ends) {
    const k = `${Math.round(x / 0.3)},${Math.round(z / 0.3)}`;
    if (seen.has(k) || Math.hypot(x - at.x, z - at.z) < 0.3) continue;
    seen.add(k);
    if (run(x, y, z, 1)) return { free: true, reach, walks };
  }
  return { free: false, reach, walks };
}

/**
 * o: { hero (an actor with .fighter, .actor, .body / .fighter.body, .teleport(x, z, yaw, y)), phys (default ctx.phys),
 *      blocked(frame) → bool, accept(spot) → bool (spot: { x, y, z } world feet),
 *      fallback() → { x, y?, z, yaw? } | true (the area moved him itself) | null,
 *      fade(on) (optional), onRescue(info) (optional), snap() (optional: the camera) }
 */
export function createUnstuck(ctx, o) {
  const hero = o.hero;
  const phys = () => o.phys || ctx.phys;
  const hist = [];
  const stats = { spots: 0, probes: 0, probesFree: 0, rescues: 0, fallbacks: 0, pen: 0, last: null };
  let lastX = NaN;
  let lastZ = NaN;
  let win = null; // { frame, x, z } the no-progress window's start
  let pen = 0;
  let coolUntil = -1;
  let pending = null; // { at, frame } the fade's move

  const body = () => hero.fighter?.body || hero.body;
  // (R1: lastCombat === focus.born is the frame the focus was enabled (the boot), not a fight — the net slept for the
  // first combatHold frames after every load and remembered no safe spot there)
  const fighting = (frame) => {
    const f = hero.fighter;
    if (!f) return false;
    if (frame - (f.lastHitFrame ?? -1e9) < UNSTUCK.combatHold) return true;
    if (f.focus && f.focus.lastCombat !== f.focus.born && frame - (f.focus.lastCombat ?? -1e9) < UNSTUCK.combatHold) return true;
    const k = f.act?.kind;
    if (k && k !== 'idle') return true;
    return !!body()?.rolling;
  };
  const freeAt = (x, y, z, b) => phys().capsuleFree(x, y + 0.04, z, b.radius, 0.04, b.height, MASK.ACTOR, UNSTUCK.penTol);

  function reset() {
    hist.length = 0;
    win = null;
    pen = 0;
  }

  function rescue(frame, why) {
    const b = body();
    const a = hero.actor;
    let target = null;
    for (let i = hist.length - 1; i >= 0; i--) {
      const s = hist[i];
      if (Math.hypot(s.x - a.x, s.z - a.z) < UNSTUCK.minAway) continue;
      if (!freeAt(s.x, s.y, s.z, b)) continue;
      if (o.accept && !o.accept(s)) continue;
      target = s;
      hist.length = i + 1; // the spots after it led into the pocket
      break;
    }
    let fb = false;
    if (!target && o.fallback) {
      target = o.fallback();
      fb = !!target;
      hist.length = 0;
      if (target === true) {
        // the area moved him itself (the Shire: a fast travel to the current fire, its tiles streamed in)
        stats.rescues++;
        stats.fallbacks++;
        stats.last = { frame, why, from: [+a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2)], to: null, fallback: true };
        coolUntil = frame + UNSTUCK.cooldown;
        win = null;
        pen = 0;
        return true;
      }
    }
    if (!target) return false;
    stats.rescues++;
    if (fb) stats.fallbacks++;
    stats.last = { frame, why, from: [+a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2)], to: [+target.x.toFixed(2), +(target.y ?? NaN).toFixed(2), +target.z.toFixed(2)], fallback: fb };
    if (o.fade) {
      o.fade(true);
      pending = { at: target, frame: frame + UNSTUCK.fadeFrames };
    } else move(target);
    coolUntil = frame + UNSTUCK.cooldown;
    win = null;
    pen = 0;
    return true;
  }
  function move(t) {
    hero.teleport(t.x, t.z, t.yaw ?? hero.actor.yaw, t.y ?? null);
    lastX = hero.actor.x;
    lastZ = hero.actor.z;
    o.snap?.();
    o.onRescue?.(stats.last);
  }

  function step(frame) {
    const a = hero.actor;
    const b = body();
    if (!a || !b) return;
    // a teleport (a door, a travel, a rescue of another module): the history belongs to the old place
    if (Number.isFinite(lastX) && Math.hypot(a.x - lastX, a.z - lastZ) > UNSTUCK.teleportJump) reset();
    lastX = a.x;
    lastZ = a.z;
    if (pending) {
      if (frame >= pending.frame) {
        const t = pending.at;
        pending = null;
        move(t);
        o.fade?.(false);
      }
      return;
    }
    if (!hero.fighter?.alive || fighting(frame)) {
      win = null;
      pen = 0;
      return;
    }
    const P = phys();
    if (!P) return;
    // the safe spots
    if (frame % UNSTUCK.saveEvery === 0 && b.grounded && !b.onSteep && Math.abs(b.vy) < 1.0) {
      const s = hist[hist.length - 1];
      if (!s || Math.hypot(s.x - a.x, s.z - a.z) >= UNSTUCK.saveMinStep) {
        const spot = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, frame };
        if (freeAt(a.x, a.y, a.z, b) && (!o.accept || o.accept(spot)) && !(o.blocked && o.blocked(frame))) {
          hist.push(spot);
          if (hist.length > UNSTUCK.history) hist.shift();
          stats.spots++;
        }
      }
    }
    if (frame < coolUntil) return;
    // inside a collider (checked every 3rd frame)
    if (frame % 3 === 0) {
      if (!freeAt(a.x, a.y, a.z, b)) pen += 3;
      else pen = 0;
    }
    // no progress despite the stick
    const f = hero.fighter;
    const want = Math.hypot(f.move?.x ?? 0, f.move?.z ?? 0);
    if (want >= UNSTUCK.inputMin) {
      if (!win || Math.hypot(a.x - win.x, a.z - win.z) > UNSTUCK.moveMax) win = { frame, x: a.x, z: a.z };
    } else win = null;
    const stuck = win && frame - win.frame >= UNSTUCK.stuckFrames;
    const inside = pen >= UNSTUCK.penFrames;
    if (!stuck && !inside) return;
    // (the area's rule is asked only now: a menu, a cutscene, the Rider's script, a boss arena — the window restarts)
    if (o.blocked && o.blocked(frame)) {
      win = null;
      pen = 0;
      return;
    }
    stats.probes++;
    if (inside) stats.pen++;
    const r = inside ? { free: false } : probeEscape(P, { x: a.x, y: a.y, z: a.z, radius: b.radius, height: b.height });
    if (r.free) {
      // a plain wall pressed: nothing to do (probe again only after the cooldown)
      stats.probesFree++;
      coolUntil = frame + UNSTUCK.cooldown;
      win = null;
      return;
    }
    rescue(frame, inside ? 'inside' : 'pocket');
  }

  return {
    step,
    reset,
    stats,
    get history() {
      return hist;
    },
    debug: () => ({ ...stats, hist: hist.length, win: win ? { frames: win.frame } : null, pen, pending: !!pending, coolUntil }),
  };
}
