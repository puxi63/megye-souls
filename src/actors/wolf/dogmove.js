// W-66: the dogs' ground sense — the movement filter of the hound (src/actors/ai/hound.js) and Maggot's dogs
// (src/actors/ai/farmdog.js). NOT used by the wolves, the white wolves, the wargs or the mini-bosses (their movement is
// unchanged). The user (2026-11-26): "ha felé megyek elmenekül, valamin bele megy, vízbe … furán mozog".
//
// The dogs' AIs steered a straight line at a goal point (a ring slot, a retreat point, a wander point) with no look at
// the ground: the Shire has no nav grid, so a goal across the Water was walked into, and a prop in the way was pushed
// against (the capsule stops at the dog's shoulders — its head and its hindquarters, 0.7 m either side, went into the
// prop). The quadruped animator plays the gait by the ground SPEED only (no strafe, no back-step), so a wish that did
// not point where the dog faced — a 180° turn at 600°/s, a slow step while facing the hero — slid the body sideways or
// backwards under a forward gait. This filter runs after the AI's decision (brain.step) on enemy.want:
//
//   ground    the heading is probed ahead (the half body length + DOG_MOVE.nose): water (ctx.waterAt, two points) and
//             the static colliders (one chest-high ray, MASK.ACTOR; a steep terrain face too). Blocked → the nearest
//             free deflection within ± DOG_MOVE.tries (still making headway, the side kept for hysteresis); none → it
//             stops and faces its target (at the bank, at the wall).
//   wet       a dog that stands in water (a knockback, a spawn) walks straight out to the nearest dry ground.
//   gait      a wish to walk where it does not face: it turns first (the speed × 1 up to turnFirstDeg off its facing,
//             → 0 at stopDeg — it turns on the spot), a sideways / backwards step while facing the hero is a slow shuffle.
//   body      the facing it turns to keeps its nose and its hindquarters clear of the colliders (the long body:
//             the capsule guards only the shoulders) — turned as little as it takes, else it keeps its facing.
//   goal()    a goal point in the water is moved round the centre it was dealt from (the hero) to dry ground.
//
//   const dm = createDogMove(enemy, env)   dm.filter(frame) (after brain.step) · dm.goal(x, z, cx, cz, out) → out
//   dm.wet(x, z) · dm.free(x, z, ux, uz) · dm.stats
// Pure (no three): the node QA (qa/enemies/w66-dogs.mjs) runs it with a soup world and a fake waterAt.
//
// W-70 (the user, 2026-11-27: "farkasok bele tudnak klippelni a dolgokba"): the wolves, the white wolves and the wargs
// use the same filter through createDogMove(enemy, env, wolfMoveOpts(def)) — every addition below is opt-in, the dogs
// (no opts) run exactly as in W-66:
//   front / rear   the body's real extents ahead of / behind the capsule (from the long hurtbox: the head reaches
//                  farther forward than the hindquarters back) instead of the half length either way
//   climbDeg       the terrain under the nose (half way and at the nose) rising steeper than this is a wall (a bank, a
//                  terrain step): the body would sink into it (the slope fit — the pitch — only follows up to this)
//   gait 'arc'     a wish to run where it does not face: it moves at most arcDeg off its facing (the facing swings round
//                  as it goes — an arc, not a stop), slowed by how far off; never a sideways / backwards slide
//   shuffle        the cap of a step it does not face (a want.hop — the ring feint's quick hop back — is exempt)
//   solidGoals     goal(): a point behind a collider (seen from the centre it was dealt round) is turned round too
//   clamp()        the move of the frame (any action: a lunge, a knockback, the walk) cut along the body's axis so that
//                  the nose / the hindquarters stop at a collider instead of going in; a body already in is eased out
//   groundFit()    the slope pitch + the root lift from the ground under the fore / hind paws (wolfGroundFit below)
import { wrapAngle, yawOf } from '../../combat/actions.js';
import { MASK } from '../../phys/math.js';

const D2R = Math.PI / 180;

/** Tunables (m, degrees, m/s). */
export const DOG_MOVE = Object.freeze({
  nose: 0.45, //          the probe reaches this far beyond the half body length
  chestY: 0.42, //        the collider ray's height above the feet
  steepNy: 0.55, //       a terrain hit with a normal flatter than this is no wall (a slope it walks up)
  tries: Object.freeze([28, 56, 80, 105]), // the deflections tried (degrees, both sides); the last one (beyond 90°: no
  //                                          headway) only while already going round an obstacle (a wall across the way)
  escapeR: Object.freeze([1.2, 2.4, 3.6]), // the rings searched for dry ground when it stands in water
  turnFirstDeg: 25, //    the full speed up to this far off its facing …
  stopDeg: 75, //         … none beyond this (it turns on the spot first)
  shuffle: 0.7, //        a step while facing the hero, not where it walks: at most this fast
  shuffleDeg: 45,
  keepFrames: 20, //      a deflection this recent: the next one keeps the heading (going round, not to and fro)
  bodyPad: 0.08, //       the nose / the hindquarters kept this clear of a collider when it turns (beyond the half length)
  bodyTries: Object.freeze([20, 40, 60, 90, 120]),
  arcFrom: 25, //         a turn wider than this is checked along its arc (every arcStep degrees) …
  arcStep: 30,
  stepClear: 0.8, //      … and when neither way round is clear, it steps along its length this fast (m/s) first
  goalDeg: Object.freeze([20, -20, 40, -40, 65, -65, 90, -90, 120, -120, 150, -150]),
});

/**
 * W-66: the way to a ring slot on the far side of the hero — the straight line (x, z) → (tx, tz) passing within `rMin`
 * of the hero (hx, hz) ran into him (the body pushed him along); instead it goes ROUND him on the slot's side at a
 * radius of at least rMin + 0.4. Returns false (the straight line is fine) or true with out { x, z } a unit direction.
 */
export function roundHero(x, z, tx, tz, hx, hz, rMin, out) {
  const sx = tx - x;
  const sz = tz - z;
  const l2 = sx * sx + sz * sz;
  if (l2 < 1e-6) return false;
  const u = Math.max(0, Math.min(1, ((hx - x) * sx + (hz - z) * sz) / l2));
  if (Math.hypot(x + sx * u - hx, z + sz * u - hz) >= rMin || u <= 0 || u >= 1) return false;
  const rx = x - hx;
  const rz = z - hz;
  const r = Math.hypot(rx, rz) || 1e-6;
  const ap = Math.atan2(rx, rz);
  const at = Math.atan2(tx - hx, tz - hz);
  const sg = wrapAngle(at - ap) >= 0 ? 1 : -1;
  // the tangent towards the slot's side (+ turns the radial left in the yaw convention) and a pull to the radius
  let dx = (rz / r) * sg;
  let dz = (-rx / r) * sg;
  const k = Math.max(-1, Math.min(1, (rMin + 0.4 - r) * 0.9));
  dx += (rx / r) * k;
  dz += (rz / r) * k;
  const l = Math.hypot(dx, dz) || 1;
  out.x = dx / l;
  out.z = dz / l;
  return true;
}

/** W-70: the wolves' / wargs' tunables (on top of DOG_MOVE). */
export const WOLF_MOVE = Object.freeze({
  climbDeg: 40, //       steeper terrain under the nose is a wall (the capsule itself climbs up to 45°)
  look: 0.3, //          the terrain gate judges the ground this far ahead of where it stands …
  sinkTol: 0.04, //      … and lets the underside come this close to the slope
  flank: 0.2, //         the flanks' terrain sampled this far beyond the capsule
  underMound: 1.6, //    a rise beyond this is no bank but a mound over it (a barrow interior): ignored
  onTerrain: 0.35, //    the gate only counts while the feet are this close to the terrain (not on a deck)
  arcDeg: 55, //         the arc gait: the move at most this far off its facing
  shuffle: 0.7, //       a step it does not face (the slow sidle by its slot, facing the hero) — as the dogs
  clampPad: 0.06, //     the nose / the hindquarters kept this clear of a collider by the move clamp
  ease: 0.06, //         a body already in a collider is eased out this fast (m / frame)
  clearMargin: 0.6, //   both ends clear by this much: …
  clearFrames: 3, //     … no rays for this many frames
  goalBeyond: 0.6, //    goal(): the line from the centre must be clear this far past the point
  walkNy: 0.7, //        a mesh hit flatter than this (≤ 45°, a ramp) is no wall for them
  fitEvery: 4, //        the slope fit every this many frames (as before) …
  refitDeg: 4, //        … at once after a turn of this much …
  refitM: 0.2, //        … or a step this long since the last one …
  fitEase: 0.4, //       … eased this fast in the animator (the dogs: 0.15)
  pitchMax: 0.75, //     the animator's pitch clamp for them (rad; the dogs keep 0.45)
  paw: 0.36, //          the paws sampled for the fit at this part of front / rear (the fore and hind legs)
  liftMax: 0.45, //      the root lifted at most this (× scale) at the foot of a bank (the line of the paws above the centre)
});

/** W-70: the fore / hind paws' distance from the centre (the slope fit's samples) for a body extent. */
export const fitLen = (ext, extra) => Math.max(0.45, ext * (1 - WOLF_MOVE.paw) + extra);

/** W-70: the createDogMove options of a wolf / warg def (its long hurtbox gives the body's front and rear). */
export function wolfMoveOpts(def) {
  let front = 0;
  let rear = 0;
  for (const c of def.hurtbox || []) {
    // (root space, facing −z as every hurtbox def)
    front = Math.max(front, -c.a[2] + c.r, -c.b[2] + c.r);
    rear = Math.max(rear, c.a[2] + c.r, c.b[2] + c.r);
  }
  const half = (def.length ?? 1.55) * 0.5;
  // the underside ahead of the centre: [s (m forward), height above the feet] at the capsules' ends (the chest, the
  // head) and the nose tip at the head's centre height
  const profile = [];
  const rearProfile = [];
  for (const c of def.hurtbox || []) {
    for (const p of [c.a, c.b]) {
      if (-p[2] > 0.05) profile.push([-p[2], p[1] - c.r]);
      else if (p[2] > 0.05) rearProfile.push([p[2], p[1] - c.r]);
    }
    if (c.part === 'head') profile.push([Math.max(-c.a[2], -c.b[2]) + c.r * 0.8, Math.min(c.a[1], c.b[1])]);
  }
  return {
    profile,
    rearProfile,
    scale: def.scale ?? 1,
    front: front || half,
    rear: rear || half,
    climbDeg: WOLF_MOVE.climbDeg,
    gait: 'arc',
    shuffle: WOLF_MOVE.shuffle,
    solidGoals: true,
    walkMesh: true,
  };
}

export function createDogMove(enemy, env, opts = null) {
  const f = enemy.fighter;
  const def = enemy.def;
  const half = (def.length ?? 1.4) * 0.5;
  const o = opts || {};
  // (W-70: the wolves' real extents; the dogs: the half length either way, as W-66)
  const front = o.front ?? half;
  const rear = o.rear ?? half;
  const reach = front + DOG_MOVE.nose;
  const climbTan = o.climbDeg ? Math.tan(o.climbDeg * D2R) : 0;
  const profile = o.profile || [];
  const rearProfile = o.rearProfile || [];
  const scale = o.scale ?? 1;
  // (the dogs: every mesh hit is a wall; W-70 the wolves: a walkable mesh slope — a bridge's ramp, a deck's stair — is
  // ground, only a steep face is a wall)
  const walkNy = o.walkMesh ? WOLF_MOVE.walkNy : 2;
  const isWall = (r) => (r.kind === 'mesh' && r.ny < walkNy) || r.ny < DOG_MOVE.steepNy;
  const arc = o.gait === 'arc';
  const shuffleCap = o.shuffle ?? DOG_MOVE.shuffle;
  const stats = { bodyTurns: 0, bodyHolds: 0, longTurns: 0, stepClear: 0, probes: 0, blocked: 0, wetBlocks: 0, solidBlocks: 0, deflects: 0, holds: 0, escapes: 0, goalMoves: 0, turnFirst: 0, shuffles: 0, climbBlocks: 0, arcs: 0, clamps: 0, clampM: 0, eases: 0, solidGoals: 0, yawHolds: 0 };
  const O = { x: 0, y: 0, z: 0 };
  const D = { x: 0, y: 0, z: 0 };
  const RAY = { hit: false, dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, kind: null };
  let side = 1;
  const last = { ux: 0, uz: 0, frame: -1e9 }; // the last deflected heading (going round an obstacle)

  const waterFn = () => {
    const c = enemy.ctx;
    if (c && typeof c.waterAt === 'function') return c.waterAt;
    return typeof env.waterAt === 'function' ? env.waterAt : null;
  };
  function wet(x, z) {
    const w = waterFn();
    return !!w && !!w(x, z);
  }
  /** A static collider (or a steep terrain face) within `len` (default: the probe reach) along (ux, uz) at chest height? */
  function solid(x, z, ux, uz, len = reach) {
    const ph = env.phys;
    if (!ph || typeof ph.raycast !== 'function') return false;
    O.x = x;
    O.y = (f.actor.y ?? 0) + DOG_MOVE.chestY;
    O.z = z;
    D.x = ux;
    D.y = 0;
    D.z = uz;
    const r = ph.raycast(O, D, len, MASK.ACTOR, RAY);
    if (!r.hit) return false;
    return isWall(r);
  }
  /** Is the heading (ux, uz) from (x, z) free of water and colliders? (the water only counts from dry ground) */
  function free(x, z, ux, uz, dry = true) {
    stats.probes++;
    if (dry && (wet(x + ux * reach, z + uz * reach) || wet(x + ux * reach * 0.5, z + uz * reach * 0.5))) {
      stats.wetBlocks++;
      return false;
    }
    if (solid(x, z, ux, uz)) {
      stats.solidBlocks++;
      return false;
    }
    if (climbTan && climbs(x, z, ux, uz)) {
      stats.climbBlocks++;
      return false;
    }
    return true;
  }

  /**
   * W-70: does the terrain ahead (half way to the nose and at the nose) rise steeper than climbDeg? (Only while the
   * feet stand on the terrain; a rise beyond WOLF_MOVE.underMound is a mound over it, not a bank.)
   */
  function climbs(x, z, ux, uz) {
    const T = env.phys && env.phys.terrain;
    if (!T || typeof T.heightAt !== 'function') return false;
    const y0 = f.actor.y ?? 0;
    const hs = T.heightAt(x, z);
    if (!(hs === hs) || Math.abs(hs - y0) > WOLF_MOVE.onTerrain) return false;
    // (judged a step ahead: it stops before the body touches, not after)
    const px = x + ux * WOLF_MOVE.look;
    const pz = z + uz * WOLF_MOVE.look;
    const h0 = T.heightAt(px, pz);
    if (!(h0 === h0)) return false;
    // the paws: the slope under them steeper than climbDeg
    const lf = fitLen(front, 0);
    const lr = fitLen(rear, 0.1);
    let g1 = T.heightAt(px + ux * lf, pz + uz * lf);
    let g0 = T.heightAt(px - ux * lr, pz - uz * lr);
    if (!(g1 === g1)) g1 = h0;
    if (!(g0 === g0)) g0 = h0;
    if (g1 - g0 > (lf + lr) * climbTan && g1 - h0 < WOLF_MOVE.underMound) return true;
    // the flanks: running along the foot of a bank with the shoulder on it, the capsule is shoved off it (a sideways
    // slide) — a heading that keeps a flank on a slope steeper than climbDeg is no way either
    const sd = (def.radius ?? 0.36) + WOLF_MOVE.flank;
    for (const sg of [1, -1]) {
      const h = T.heightAt(px - uz * sg * sd, pz + ux * sg * sd);
      if (h === h && h - h0 > sd * climbTan && h - h0 < WOLF_MOVE.underMound) return true;
    }
    // the body's underside ahead (the chest, the head) with the slope fit it would take there
    return sinks(x, z, ux, uz, WOLF_MOVE.look);
  }

  /**
   * W-70: facing (ux, uz) at (x, z) + look ahead, would the terrain rise into the body's underside (o.profile ahead,
   * o.rearProfile behind: [s, height above the feet]) with the slope fit it takes there (the paws' pitch, the root
   * lift)? A bank that rises into it is a wall, a turn on the spot into it is no turn.
   */
  function sinks(x, z, ux, uz, look) {
    const T = env.phys && env.phys.terrain;
    if (!T || typeof T.heightAt !== 'function') return false;
    const hs = T.heightAt(x, z);
    if (!(hs === hs) || Math.abs(hs - (f.actor.y ?? 0)) > WOLF_MOVE.onTerrain) return false;
    const px = x + ux * look;
    const pz = z + uz * look;
    const h0 = T.heightAt(px, pz);
    if (!(h0 === h0)) return false;
    const lf = fitLen(front, 0);
    const lr = fitLen(rear, 0.1);
    let g1 = T.heightAt(px + ux * lf, pz + uz * lf);
    let g0 = T.heightAt(px - ux * lr, pz - uz * lr);
    if (!(g1 === g1)) g1 = h0;
    if (!(g0 === g0)) g0 = h0;
    const pitch = Math.max(-WOLF_MOVE.pitchMax, Math.min(WOLF_MOVE.pitchMax, Math.atan2(g1 - g0, lf + lr)));
    const tp = Math.tan(pitch);
    const lift = Math.max(0, Math.min(WOLF_MOVE.liftMax * scale, g0 + ((g1 - g0) * lr) / (lf + lr) - h0));
    for (const [s, yu] of profile) {
      const h = T.heightAt(px + ux * s, pz + uz * s);
      if (h === h && h - h0 < WOLF_MOVE.underMound && h - h0 > lift + yu + s * tp + WOLF_MOVE.sinkTol) return true;
    }
    for (const [s, yu] of rearProfile) {
      const h = T.heightAt(px - ux * s, pz - uz * s);
      if (h === h && h - h0 < WOLF_MOVE.underMound && h - h0 > lift + yu - s * tp + WOLF_MOVE.sinkTol) return true;
    }
    return false;
  }

  /** W-66: the long body — facing `yaw` here, are its nose and its hindquarters clear of the colliders? */
  function bodyFree(x, z, yaw) {
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    if (solid(x, z, ux, uz, front + DOG_MOVE.bodyPad) || solid(x, z, -ux, -uz, rear + DOG_MOVE.bodyPad)) return false;
    // (W-70: the wolves — nor the head / the hindquarters into a bank)
    return !(climbTan && sinks(x, z, ux, uz, 0));
  }
  /** The wished facing turned (as little as it takes) to one whose body is clear; the current one when none is. */
  function guardYaw(w) {
    if (!w.turn) return;
    const a = f.actor;
    if (!bodyFree(a.x, a.z, w.yaw)) {
      let ok = false;
      for (const deg of DOG_MOVE.bodyTries) {
        for (const sg of [1, -1]) {
          const y = w.yaw + sg * deg * D2R;
          if (bodyFree(a.x, a.z, y)) {
            stats.bodyTurns++;
            w.yaw = y;
            ok = true;
            break;
          }
        }
        if (ok) break;
      }
      if (!ok) {
        stats.bodyHolds++;
        w.turn = false;
        return;
      }
    }
    // the turn itself: the short way round swings the nose or the hindquarters through a collider → the long way; both
    // blocked (too close to it to turn at all) → it first steps clear along its own length, then turns
    const rem = wrapAngle(w.yaw - a.yaw);
    if (Math.abs(rem) <= DOG_MOVE.arcFrom * D2R) return;
    const sg = rem >= 0 ? 1 : -1;
    if (arcClear(a.x, a.z, a.yaw, rem)) return;
    const longWay = rem - sg * Math.PI * 2;
    if (arcClear(a.x, a.z, a.yaw, longWay)) {
      stats.longTurns++;
      w.yaw = a.yaw - sg * Math.min(Math.PI / 2, Math.abs(longWay));
      return;
    }
    stats.stepClear++;
    w.turn = false;
    const ux = Math.sin(a.yaw);
    const uz = Math.cos(a.yaw);
    const k = solid(a.x, a.z, ux, uz, front + DOG_MOVE.bodyPad + 0.3) ? -1 : 1;
    const v = free(a.x, a.z, ux * k, uz * k) ? DOG_MOVE.stepClear : 0;
    w.vx = ux * k * v;
    w.vz = uz * k * v;
  }
  /** Is the body clear all along a turn from y0 by d (radians, signed), sampled every arcStep degrees? */
  function arcClear(x, z, y0, d) {
    const n = Math.ceil(Math.abs(d) / (DOG_MOVE.arcStep * D2R));
    for (let i = 1; i < n; i++) if (!bodyFree(x, z, y0 + (d * i) / n)) return false;
    return true;
  }

  function faceTarget(w) {
    const t = enemy.brain && enemy.brain.target;
    if (!t) return;
    w.yaw = yawOf(t.actor.x - f.actor.x, t.actor.z - f.actor.z);
    w.turn = true;
  }

  /** Standing in water: the heading to the nearest dry ground (into out { x, z }), or null. */
  const ESC = { x: 0, z: 0 };
  function escapeDir(x, z, px, pz) {
    const a0 = yawOf(px, pz);
    for (const r of DOG_MOVE.escapeR) {
      for (let k = 0; k < 16; k++) {
        const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 22.5 * D2R;
        const ux = Math.sin(a);
        const uz = Math.cos(a);
        if (wet(x + ux * r, z + uz * r) || solid(x, z, ux, uz)) continue;
        ESC.x = ux;
        ESC.z = uz;
        return ESC;
      }
    }
    return null;
  }

  /** After the AI's decision: the ground, the water, the gait (enemy.want changed in place). */
  function filter(frame = env.frame ?? 0) {
    const w = enemy.want;
    if (!f.alive || f.act.kind !== 'idle') return;
    const a = f.actor;
    let v = Math.hypot(w.vx, w.vz);
    if (wet(a.x, a.z)) {
      const e = escapeDir(a.x, a.z, v > 0.05 ? w.vx : Math.sin(a.yaw), v > 0.05 ? w.vz : Math.cos(a.yaw));
      if (e) {
        stats.escapes++;
        const sp = Math.max(v, 2.4);
        w.vx = e.x * sp;
        w.vz = e.z * sp;
        w.yaw = yawOf(e.x, e.z);
        w.turn = true;
        return;
      }
    }
    if (v < 0.05) {
      guardYaw(w);
      return;
    }
    let ux = w.vx / v;
    let uz = w.vz / v;
    const faceWay = w.turn && Math.abs(wrapAngle(w.yaw - yawOf(ux, uz))) < 0.05;
    if (!free(a.x, a.z, ux, uz)) {
      stats.blocked++;
      // the deflections (side-major: it keeps going round the obstacle the way it started); while it is going round
      // (a deflection within the last few frames) the free one nearest its last heading wins — the wish swings from
      // one side of the obstacle's normal to the other as it passes, and a choice relative to the wish flipped with it
      const recent = frame - last.frame <= DOG_MOVE.keepFrames;
      let bx = 0;
      let bz = 0;
      let bs = 0;
      let best = -Infinity;
      for (const s of [side, -side]) {
        for (const deg of DOG_MOVE.tries) {
          if (deg > 90 && !recent) continue;
          const t = s * deg * D2R;
          const c = Math.cos(t);
          const sn = Math.sin(t);
          // (a rotation by t in the yaw convention atan2(x, z): + turns the heading left)
          const rx = ux * c + uz * sn;
          const rz = -ux * sn + uz * c;
          if (!free(a.x, a.z, rx, rz)) continue;
          const score = recent ? rx * last.ux + rz * last.uz : 1;
          if (score > best) {
            best = score;
            bx = rx;
            bz = rz;
            bs = s;
          }
          if (!recent) break;
        }
        if (!recent && best > -Infinity) break;
      }
      const found = best > -Infinity;
      if (found) {
        ux = bx;
        uz = bz;
        side = bs;
        last.ux = ux;
        last.uz = uz;
        last.frame = frame;
      }
      if (!found) {
        stats.holds++;
        w.vx = 0;
        w.vz = 0;
        faceTarget(w);
        guardYaw(w);
        return;
      }
      stats.deflects++;
      v *= 0.85;
    }
    // the gait: turn first, then go; a step it does not face is a slow shuffle
    const my = yawOf(ux, uz);
    const off = Math.abs(wrapAngle(my - a.yaw)) / D2R;
    if (arc && faceWay) {
      // W-70 (the wolves): the arc — the facing swings to the heading while the body moves at most arcDeg off it,
      // slowed by the cosine of what is left over (180° off: it pivots on the spot for a few frames)
      w.yaw = my;
      w.turn = true;
      if (off > WOLF_MOVE.arcDeg) {
        stats.arcs++;
        const sg = wrapAngle(my - a.yaw) >= 0 ? 1 : -1;
        const ay = a.yaw + sg * WOLF_MOVE.arcDeg * D2R;
        const ax = Math.sin(ay);
        const az = Math.cos(ay);
        v *= Math.max(0, Math.cos((off - WOLF_MOVE.arcDeg) * D2R));
        if (v > 0.05 && free(a.x, a.z, ax, az)) {
          ux = ax;
          uz = az;
        } else v = 0;
      }
    } else if (faceWay) {
      w.yaw = my;
      w.turn = true;
      if (off > DOG_MOVE.turnFirstDeg) {
        stats.turnFirst++;
        v *= Math.max(0, Math.min(1, (DOG_MOVE.stopDeg - off) / (DOG_MOVE.stopDeg - DOG_MOVE.turnFirstDeg)));
      }
    } else if (off > DOG_MOVE.shuffleDeg && v > shuffleCap && !w.hop) {
      stats.shuffles++;
      v = shuffleCap;
    }
    w.vx = ux * v;
    w.vz = uz * v;
    guardYaw(w);
  }

  /** A goal point (x, z) dealt round (cx, cz): in water → turned round (cx, cz) to dry ground (else where it stands). */
  function goal(x, z, cx, cz, out = { x: 0, z: 0 }) {
    out.x = x;
    out.z = z;
    // (W-70 solidGoals: a point behind a collider, seen from the centre, is no goal either — a ring slot past a hedge)
    const bad = (px, pz) => wet(px, pz) || (o.solidGoals && behind(cx, cz, px, pz));
    if (!bad(x, z)) return out;
    stats.goalMoves++;
    const dx = x - cx;
    const dz = z - cz;
    const r = Math.hypot(dx, dz);
    const a0 = Math.atan2(dx, dz);
    for (const k of [1, 0.75, 0.5]) {
      for (const deg of DOG_MOVE.goalDeg) {
        const a = a0 + deg * D2R;
        const px = cx + Math.sin(a) * r * k;
        const pz = cz + Math.cos(a) * r * k;
        if (!bad(px, pz)) {
          out.x = px;
          out.z = pz;
          return out;
        }
      }
    }
    out.x = f.actor.x;
    out.z = f.actor.z;
    return out;
  }

  /** W-70: is (px, pz) behind a collider seen from (cx, cz) (the line clear WOLF_MOVE.goalBeyond past the point)? */
  function behind(cx, cz, px, pz) {
    const dx = px - cx;
    const dz = pz - cz;
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) return false;
    const hit = solid(cx, cz, dx / l, dz / l, l + WOLF_MOVE.goalBeyond);
    if (hit) stats.solidGoals++;
    return hit;
  }

  /** W-70: the clearance of the nose / the hindquarters facing `yaw` (the smaller one; ≥ bodyPad: clear). */
  function bodyGap(x, z, yaw) {
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const L = DOG_MOVE.bodyPad;
    const tf = wallDist(x, z, ux, uz, front + L);
    const tb = wallDist(x, z, -ux, -uz, rear + L);
    return Math.min(tf >= 0 ? tf - front : L, tb >= 0 ? tb - rear : L);
  }

  /** The distance to a collider (a mesh or a steep terrain face) along (ux, uz) at chest height within len, or −1. */
  function wallDist(x, z, ux, uz, len) {
    const ph = env.phys;
    if (!ph || typeof ph.raycast !== 'function') return -1;
    O.x = x;
    O.y = (f.actor.y ?? 0) + DOG_MOVE.chestY;
    O.z = z;
    D.x = ux;
    D.y = 0;
    D.z = uz;
    const r = ph.raycast(O, D, len, MASK.ACTOR, RAY);
    if (!r.hit || !isWall(r)) return -1;
    return r.dist;
  }

  /**
   * W-70: the move of this frame (f.move, any action) cut along the body's axis so that the nose / the hindquarters
   * stop WOLF_MOVE.clampPad short of a collider (the capsule only guards the shoulders: a lunge, a knockback or a step
   * at a hedge put the head 0.6 m into it); every few frames a body already in is eased out. Hands the cut move to the
   * body. Returns the metres cut.
   */
  let clearUntil = -1;
  let lastYaw = f.actor.yaw;
  function clamp(frame = env.frame ?? 0) {
    const m = f.move;
    const a = f.actor;
    // an action's turn (an attack's tracking, a special) that swings the nose / the hindquarters into a collider is
    // held (the free walk's turns are guarded by the filter already)
    if (f.act.kind !== 'idle' && Math.abs(wrapAngle(a.yaw - lastYaw)) > 1e-3) {
      const g = bodyGap(a.x, a.z, a.yaw);
      if (g < DOG_MOVE.bodyPad && g < bodyGap(a.x, a.z, lastYaw) - 1e-3) {
        a.yaw = lastYaw;
        stats.yawHolds++;
      }
    }
    const turned = Math.abs(wrapAngle(a.yaw - lastYaw)) > 0.02;
    lastYaw = a.yaw;
    const ux = Math.sin(a.yaw);
    const uz = Math.cos(a.yaw);
    const al = m.x * ux + m.z * uz;
    // clear of everything by a margin a few frames ago (both rays missed) and not turning: nothing to do for a few frames
    if (frame < clearUntil && !turned && Math.abs(al) < WOLF_MOVE.clearMargin * 0.25) return 0;
    const pad = WOLF_MOVE.clampPad;
    const M = WOLF_MOVE.clearMargin;
    const tf = wallDist(a.x, a.z, ux, uz, front + pad + Math.max(0, al) + M);
    const tb = wallDist(a.x, a.z, -ux, -uz, rear + pad + Math.max(0, -al) + M);
    if (tf < 0 && tb < 0) {
      clearUntil = frame + WOLF_MOVE.clearFrames;
      return 0;
    }
    clearUntil = -1;
    // the move cut where the nose / the hindquarters would reach the collider
    let cut = 0;
    if (al > 1e-4 && tf >= 0) cut = al - Math.max(0, tf - front - pad);
    else if (al < -1e-4 && tb >= 0) cut = al + Math.max(0, tb - rear - pad);
    if (cut > 0 === al > 0 && Math.abs(cut) > 1e-5) {
      m.x -= ux * cut;
      m.z -= uz * cut;
      stats.clamps++;
      stats.clampM += Math.abs(cut);
    } else cut = 0;
    // already in (shoved by a body — the hero, a pack mate —, a spawn, a turn the guard could not avoid): eased out along
    // the axis, as far as the other end has room
    const inF = tf >= 0 ? front - tf : -1;
    const inB = tb >= 0 ? rear - tb : -1;
    let e = 0;
    if (inF > 0.01 && inF >= inB) e = -Math.min(WOLF_MOVE.ease, inF, tb >= 0 ? Math.max(0, tb - rear - pad) : Infinity);
    else if (inB > 0.01) e = Math.min(WOLF_MOVE.ease, inB, tf >= 0 ? Math.max(0, tf - front - pad) : Infinity);
    if (e) {
      m.x += ux * e;
      m.z += uz * e;
      stats.eases++;
      cut += e;
    }
    if (cut && enemy.body) enemy.body.setMove(m.x, m.z);
    return cut;
  }

  return { filter, goal, wet, free, clamp, stats, reach, front, rear, bodyFree, get side() { return side; } };
}

/**
 * W-70: the slope fit of a long quadruped body (the wolves' / wargs' animator: ctl.pitch, ctl.groundLift). The ground
 * under the fore and hind paws (± WOLF_MOVE.paw of the front / rear extents; statics and terrain, sampled from a little
 * above the feet so that a hedge top is not "ground") gives the pitch; at the foot of a bank (the paws' line above the
 * centre) the root is lifted so that the chest does not sink into the slope. out { pitch, lift } (lift ≥ 0).
 */
export function wolfGroundFit(phys, actor, front, rear, scale = 1, out = { pitch: 0, lift: 0 }) {
  out.pitch = 0;
  out.lift = 0;
  if (!phys || typeof phys.groundHeight !== 'function') return out;
  const fx = Math.sin(actor.yaw);
  const fz = Math.cos(actor.yaw);
  const lf = fitLen(front, 0);
  const lr = fitLen(rear, 0.1);
  const y = actor.y ?? 0;
  const from = y + 0.75 * scale;
  const g1 = phys.groundHeight(actor.x + fx * lf, from, actor.z + fz * lf, 3);
  const g0 = phys.groundHeight(actor.x - fx * lr, from, actor.z - fz * lr, 3);
  if (!Number.isFinite(g1) || !Number.isFinite(g0)) return out;
  out.pitch = Math.atan2(g1 - g0, lf + lr);
  // the paws' line under the centre (a concave foot of a bank lies below it: lift; a crest above: none)
  const mid = g0 + ((g1 - g0) * lr) / (lf + lr);
  out.lift = Math.max(0, Math.min(WOLF_MOVE.liftMax * scale, mid - y));
  return out;
}
