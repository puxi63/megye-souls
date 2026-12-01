// W-43b: the ferry boss's phase 2 "Patadobogás" (TERV-2 6.5, 65 → 30 %) — mounted and on foot in turn, on top of the
// W-41c mounted mode (src/actors/ai/rider-mounted.js: the horse, the seat, the charge / passing cut / rearing stomp rows,
// the horse-hit rule, the bolt) that the boss carries from his spawn without a horse (`mounted.unmounted`). Created by
// src/actors/ai/rider-boss.js (`brain.boss.p2`); the data: src/data/enemies/rider-boss.js `fight.phase2`.
//
//   arrive     the 65 % transition: the black horse out of the mist (`arrive.from` m off) at a gallop, it stops beside him,
//              he mounts at the window's start (the 40–100 f window stays open to every blow: `open()`)
//   ride       the W-41c hunt (the approach, #9 the passing cut, #4 the stomp up close) with the boss's own picks over it:
//              #7 the CHARGE when the hero is 15–30 m off (nearer: he rides off to a run-up point first); #8 the TOPPLING
//              (a lit post within 3 m of him and the hero by it: the rearing stomp at the post — it falls, a burning
//              puddle, the arena's `topple`); the house's wall rammed when the hero shelters in its door (`ramHouse`)
//   ring       #10 the MIST RING after the cycle's first charge: he gallops off into the mist, 4–8 s unseen (no lock-on, no
//              hit), only his hoofbeats circle the hero (positional), the last 2 s from where he comes; then from another
//              run-up point the charge
//   breath     #11 the BLACK BREATH all through the phase: fear +6 / s within 4 m (6 m with both land posts out); a lit
//              circle wards it; the athelas ('combat:cleanse') ends it for the fight
//   foot       #12 after 3 charges (or thrown by a bolting horse, or the hero out of the horse's reach for 5 s): he gets
//              off — 12 s of the phase-1 rows and refuges (rider-boss.js stepFight) — then walks to the horse and mounts
//              (the remount: 60 f, his body open to every blow)
//
// core = { enemy, env, ctx, bus, def, f, S, brain, B, arena, may, go, face, cue, stepFight, rng, anim, has, hero }.
// arena (the area's hooks, world coordinates; optional): runUps() → [{ x, z }] (the arena's run-up points, in the mist),
// posts() → [{ x, z, on, land }] (the lantern posts), topple(i, frame, x, z), houseDoor() → { x, z } | null, ramHouse(frame).
import { isFree, startKnockback, startStagger, yawOf } from '../../combat/actions.js';

const D2R = Math.PI / 180;

/** The next step of the cycle after `n` charges (TERV-2 6.5 "roham → köd-kör → roham → leszállás"). */
export function cycleNext(P2, n, ringsDone = 0) {
  if (n >= P2.charges) return 'dismount';
  const due = P2.ringAfter.filter((k) => k <= n).length;
  if (ringsDone < due) return 'ring';
  return 'charge';
}

/** The black breath's radius: 4 m, 6 m when no LAND post burns (L3 rides the ferry, beyond his reach). */
export function breathRadius(P2, posts) {
  const lit = posts.some((p) => p.land && p.on);
  return lit ? P2.breath.r : P2.breath.rDark;
}

/** #8: the lit land post he should topple — the hero within `heroNear` of it (index, or −1). */
export function toppleTarget(P2, posts, hx, hz) {
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    if (!p.on || !p.land) continue;
    const d = Math.hypot(hx - p.x, hz - p.z);
    if (d <= P2.topple.heroNear && d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** A run-up point 15–30 m from the hero (the farthest within the band; else the farthest of all). */
export function runUpPoint(points, hx, hz, from, to, not = null) {
  let best = null;
  let bd = -1;
  let far = null;
  let fd = -1;
  for (const p of points) {
    if (not && Math.hypot(p.x - not.x, p.z - not.z) < 3) continue;
    const d = Math.hypot(p.x - hx, p.z - hz);
    if (d > fd) {
      fd = d;
      far = p;
    }
    if (d >= from && d <= to && d > bd) {
      bd = d;
      best = p;
    }
  }
  return best || far;
}

export function createPhase2(core) {
  const { enemy, env, ctx, bus, def, f, S, brain, B, arena, may, go, face, cue, stepFight, rng, anim, has, hero } = core;
  const P2 = def.fight.phase2;
  const M = brain.mounted;
  const T = def.fight.transition;
  const MV = def.mounted.move;
  let lockMod = null;
  if (ctx && typeof window !== 'undefined') import('../../camera/lockon.js').then((m) => (lockMod = m)).catch(() => {});

  const st = {
    sub: 'off', //       'off' | 'arrive' | 'ride' | 'ring' | 'foot' | 'remount'
    charges: 0, //       this cycle's
    seen: 0, //          the mounted mode's charge count last seen
    chargeAt: -1e9,
    rings: 0, //         this cycle's
    ringsAll: 0,
    ring: null,
    runTo: null,
    runFrom: -1,
    topple: null, //     { i, at } the post he rides at
    topples: 0,
    rams: 0,
    unreach: 0,
    footUntil: -1,
    remountFrom: -1,
    openUntil: -1,
    dismounts: 0,
    remounts: 0,
    bolts: 0,
    cycles: 0,
    breathOff: false,
    breathR: P2.breath.r,
    breathFrames: 0,
    breathFear: 0,
    arrive: null,
    hoofs: 0,
    unseen: false,
    frame: 0,
    log: [],
  };
  const note = (k, frame, v = 0) => {
    st.log.push({ k, f: frame, v });
    if (st.log.length > 60) st.log.shift();
    cue(k, frame, v);
  };
  const postsW = () => (arena?.posts ? arena.posts() : []);

  // the athelas ends the black breath for the fight (TERV-2 6.1 "athelas 1 töltet: a fekete lehelet megszűnik")
  const offCleanse = bus?.on('combat:cleanse', (e) => {
    const h = hero();
    if (!h || st.breathOff || B.phase !== 2) return;
    if (e.id === h.id || e.player === h.player) {
      st.breathOff = true;
      note('breathOff', env.frame ?? 0);
    }
  });

  // ------------------------------------------------------------------------------------------------ the transition
  /** The horse out of the mist (the transition's start): `from` m off along the approach road's side, at a gallop. */
  function arrive(frame) {
    if (!M) return false;
    const m = M.m;
    const ax = f.actor.x;
    const az = f.actor.z;
    // from the approach road's way (west), or straight away from the hero
    const h = hero();
    let dx = -1;
    let dz = 0;
    if (h) {
      const hx = ax - h.actor.x;
      const hz = az - h.actor.z;
      const l = Math.hypot(hx, hz) || 1;
      dx = (dx + hx / l) * 0.5;
      dz = (dz + hz / l) * 0.5;
    }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const sx = ax + dx * P2.arrive.from;
    const sz = az + dz * P2.arrive.from;
    const hyaw = yawOf(ax - sx, az - sz);
    // the horse stops with its mount point (its left, 1 m beside the saddle) at him
    const gx = ax - Math.cos(hyaw) * 1.0;
    const gz = az + Math.sin(hyaw) * 1.0;
    m.hx = sx;
    m.hz = sz;
    m.hy = f.actor.y;
    m.hyaw = hyaw;
    m.hv = MV.gallop;
    m.horseState = 'arrive'; // (a host state: the rig steps and renders at (hx, hz); no W-41c logic runs on it)
    st.arrive = { t0: frame, sx, sz, gx, gz };
    st.sub = 'arrive';
    M.rig?.setFade?.(1);
    M.sound('neigh', sx, f.actor.y + 1.8, sz, 2);
    M.sound('charge', sx, f.actor.y + 1, sz);
    note('arrive', frame);
    return true;
  }
  /** Each transition step (`t` its frame): the horse comes in; he mounts at the window's start. */
  function stepTransition(frame, t) {
    st.frame = frame;
    if (!M || !st.arrive) return;
    const m = M.m;
    const A = st.arrive;
    if (m.horseState === 'arrive') {
      const k = Math.min(1, (frame - A.t0) / P2.arrive.frames);
      const e = 1 - (1 - k) * (1 - k);
      m.hx = A.sx + (A.gx - A.sx) * e;
      m.hz = A.sz + (A.gz - A.sz) * e;
      m.hv = MV.gallop * (1 - k) + 0.5;
      M.rig?.setFade?.(Math.max(0, 1 - (frame - A.t0) / 24));
      if (t >= T.window[0]) {
        m.horseState = 'stand';
        m.hv = 0;
        M.rig?.setFade?.(0);
        M.mount(frame);
        st.openUntil = Math.max(st.openUntil, frame + (T.window[1] - T.window[0]));
        if (anim && has('rider_mounted')) {
          anim.play('rider_mounted', { blend: 8 });
          enemy.base = 'rider_mounted';
          if (has(def.clips.shriek)) anim.playUpper(def.clips.shriek, { fade: 4 });
        }
        note('mount', frame, 1);
      }
      return;
    }
    if (m.mountT >= 0) M.decide(brain, frame); // (the seat eases him up; the horse stands)
  }

  // ------------------------------------------------------------------------------------------------ the phase
  /** Phase 2 begins (after the transition; or the return's fight in the saddle). */
  function begin(frame) {
    st.frame = frame;
    if (!M) {
      st.sub = 'off';
      return false;
    }
    if (M.active || M.m.mountT >= 0) st.sub = 'ride';
    else if (M.m.horseState === 'arrive') {
      // (the transition was cut short: the horse there at once, he up)
      M.m.hx = st.arrive?.gx ?? f.actor.x;
      M.m.hz = st.arrive?.gz ?? f.actor.z;
      M.m.horseState = 'stand';
      M.rig?.setFade?.(0);
      M.mount(frame);
      st.sub = 'ride';
    } else st.sub = 'foot';
    st.seen = M.m.charges;
    st.footUntil = frame + P2.foot.frames;
    note('p2', frame);
    return true;
  }
  const open = () => st.frame <= st.openUntil;

  function toFoot(frame, why) {
    st.sub = 'foot';
    st.footUntil = frame + P2.foot.frames;
    st.charges = 0;
    st.rings = 0;
    st.runTo = null;
    st.topple = null;
    st.unreach = 0;
    st.cycles++;
    if (why === 'bolt') st.bolts++;
    else st.dismounts++;
    B.plan = null;
    B.chain = null;
    B.nextThink = frame + 30;
    note('dismount', frame, why === 'bolt' ? 2 : why === 'unreach' ? 3 : 1);
  }
  function dismount(frame, why) {
    if (M.active && isFree(f)) M.dismount(frame);
    if (!M.active) toFoot(frame, why);
  }

  /** #11 the black breath: +6 / s within its radius (a lit circle wards it; the dread blocks it; the clothing's resistance). */
  function breath(frame) {
    st.breathR = breathRadius(P2, postsW());
    if (st.breathOff || st.unseen) return;
    const P = ctx?.combat?.players || [];
    const fear = ctx?.riderFear || null;
    for (const p of P) {
      if (!p.alive || p.team !== 'player') continue;
      if (Math.hypot(p.actor.x - f.actor.x, p.actor.z - f.actor.z) > st.breathR) continue;
      if (fear?.wardAt?.(p.actor.x, p.actor.z)) continue;
      if ((p.dread || 0) > 0 || p.fearBlockUntil > frame) continue;
      if (typeof p.fear !== 'number') p.fear = 0;
      const res = Math.max(0, Math.min(100, p.statusRes?.fear ?? 0)) / 100;
      const add = (P2.breath.perSec / 60) * (1 - res);
      p.fear = Math.min(100, p.fear + add);
      st.breathFear += add;
      st.breathFrames++;
    }
  }

  /** A straight run from him to the hero on the horse's ground (the charge needs one). */
  function clearRun(h) {
    const ax = f.actor.x;
    const az = f.actor.z;
    for (let i = 1; i <= 8; i++) {
      const k = i / 8;
      if (!may(ax + (h.actor.x - ax) * k, az + (h.actor.z - az) * k)) return false;
    }
    return true;
  }

  /** The charge — turned to the hero first (the W-41c rear turns him only 75°: a hero behind him would end it at once). */
  function startCharge(frame) {
    const h = hero();
    if (h) {
      const off = Math.abs(((yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z) - f.actor.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (off > 0.6) {
        M.ride(h.actor.x, h.actor.z, 0, frame, true);
        st.facing = (st.facing || 0) + 1;
        if (st.facing < 120) return false; // (≤ 2 s of turning on the spot, then the rear turns the rest)
      }
    }
    st.facing = 0;
    if (!M.force('rear', frame)) return false;
    st.runTo = null;
    st.chargeAt = frame;
    note('rear', frame, st.charges + 1);
    return true;
  }

  // the stomp's active frame: a lit post within reach falls (#8); the house's wall at the door gives (the ram)
  function stompHit(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || a.name !== 'stomp' || a.t !== a.row.S) return;
    const fx = f.actor.x + Math.sin(f.actor.yaw) * 1.4;
    const fz = f.actor.z + Math.cos(f.actor.yaw) * 1.4;
    const posts = postsW();
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      if (!p.on || !p.land) continue;
      if (Math.hypot(p.x - fx, p.z - fz) <= P2.topple.near) {
        arena?.topple?.(i, frame, f.actor.x, f.actor.z);
        st.topples++;
        note('topple', frame, i);
      }
    }
    const door = arena?.houseDoor?.();
    if (door && st.topple?.house && Math.hypot(door.x - fx, door.z - fz) <= 3.2) {
      arena.ramHouse?.(frame);
      st.rams++;
      note('ram', frame);
      const h = hero();
      if (h && h.alive && (h.act.kind === 'idle' || h.act.kind === 'move')) {
        startStagger(h, 'heavy', frame);
        startKnockback(h, 'heavy', f.actor.x, f.actor.z);
      }
    }
    st.topple = null;
  }

  function stepRide(frame, h) {
    const m = M.m;
    if (m.mountT >= 0) {
      M.decide(brain, frame);
      return;
    }
    if (!M.active) {
      // thrown off: the horse bolted (two fire hits within 6 s — W-41c) → on foot
      toFoot(frame, m.horseState === 'bolt' || m.horseState === 'away' ? 'bolt' : 'dismount');
      return;
    }
    if (m.charges > st.seen) {
      st.charges += m.charges - st.seen;
      st.seen = m.charges;
      st.chargeAt = frame;
      note('charge', frame, st.charges);
    }
    stompHit(frame);
    const busy = f.act.kind === 'attack' || !!m.act;
    if (busy) {
      M.decide(brain, frame);
      return;
    }
    // the cycle (TERV-2 6.5): charge → the ring (its charge) → charge → off
    const next = cycleNext(P2, st.charges, st.rings);
    if (next === 'dismount') {
      dismount(frame, 'cycle');
      return;
    }
    if (next === 'ring') {
      startRing(frame, h);
      return;
    }
    // the hero out of the horse's reach (the ferry, the stage's end, the house's door, the marsh)
    const R = arena?.hero ? arena.hero(h) : null;
    const door = R?.door && !arena?.houseDown?.();
    const unreach = !!R && (R.raft || door || !may(h.actor.x, h.actor.z));
    st.unreach = unreach ? st.unreach + 1 : Math.max(0, st.unreach - 2);
    if (st.unreach >= P2.unreach) {
      dismount(frame, 'unreach');
      return;
    }
    // the house's door (TERV-2 6.2: in phase 2 the horse rams its wall — the house sags, no shelter any more)
    if (door) {
      const d0 = arena.houseDoor();
      if (d0) {
        st.topple = { i: -1, house: true };
        const dd = M.ride(d0.x, d0.z, MV.trot, frame);
        if (dd < 1.6) {
          M.ride(d0.x, d0.z + 3, 0, frame, true);
          if (M.force('stomp', frame)) note('ramTry', frame);
        }
        return;
      }
    }
    // #8 the toppling: a lit land post by the hero
    const posts = postsW();
    const ti = toppleTarget(P2, posts, h.actor.x, h.actor.z);
    if (ti >= 0) {
      const p = posts[ti];
      st.topple = { i: ti };
      const dp = Math.hypot(p.x - f.actor.x, p.z - f.actor.z);
      if (dp <= P2.topple.near - 0.8) {
        // turned to the post, the rearing stomp (the hooves come down on it)
        const off = Math.abs(((yawOf(p.x - f.actor.x, p.z - f.actor.z) - f.actor.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (off > 25 * D2R) M.ride(p.x, p.z, 0, frame, true);
        else if (M.force('stomp', frame)) note('toppleTry', frame, ti);
        return;
      }
      M.ride(p.x, p.z, dp > 10 ? MV.gallop : MV.trot, frame);
      return;
    }
    st.topple = null;
    // #7 the charge (the cycle's next)
    const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
    if (frame - st.chargeAt >= P2.chargeGap) {
      if (d >= P2.chargeFrom && d <= P2.chargeTo && clearRun(h)) {
        st.runAt = null;
        startCharge(frame);
        return;
      }
      if (d < P2.chargeFrom) {
        // a run-up: off to a point of the arena 15–30 m from the hero, then round and the charge
        if (!st.runTo || frame - st.runFrom > P2.runUpFrames) {
          if (st.runTo && d >= 8 && clearRun(h)) {
            startCharge(frame); // (the run-up took too long: the charge from where he is)
            return;
          }
          st.runTo = runUpPoint(arena?.runUps ? arena.runUps() : [], h.actor.x, h.actor.z, P2.chargeFrom, P2.chargeTo);
          st.runFrom = frame;
        }
        if (st.runTo) {
          const dd = M.ride(st.runTo.x, st.runTo.z, MV.gallop, frame);
          if (dd < 2.5) {
            st.runAt = st.runTo;
            st.runTo = null;
          }
          return;
        }
        if (st.runAt) {
          // at the run-up point: round to the hero, then the charge
          if (d >= 8 && clearRun(h)) {
            if (startCharge(frame)) st.runAt = null;
          } else {
            st.runAt = null;
            st.chargeAt = frame - P2.chargeGap + 60;
          }
          return;
        }
      }
    }
    // otherwise the W-41c hunt (the approach, #9 the passing cut, the stomp up close)
    M.decide(brain, frame);
  }

  // ------------------------------------------------------------------------------------------------ #10 the mist ring
  function startRing(frame, h) {
    const pts = arena?.runUps ? arena.runUps() : [];
    const exit = pts.length ? farthestFrom(pts, h.actor.x, h.actor.z) : { x: f.actor.x - 25, z: f.actor.z };
    const entry = runUpPoint(pts, h.actor.x, h.actor.z, P2.chargeFrom, P2.chargeTo, exit) || exit;
    const unseen = Math.round(P2.ring.min + rng() * (P2.ring.max - P2.ring.min));
    st.ring = { phase: 'out', at: frame, exit, entry, unseen, hidAt: -1, a0: rng() * Math.PI * 2 };
    st.sub = 'ring';
    st.rings++;
    st.ringsAll++;
    note('ring', frame, unseen);
  }
  const farthestFrom = (pts, x, z) => pts.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) > Math.hypot(b.x - x, b.z - z) ? p : b), pts[0]);
  function hide(on) {
    st.unseen = on;
    const L = lockMod && ctx ? lockMod.getLockOn(ctx) : null;
    if (on) {
      L?.removeTarget?.(f.actor);
      if (L) for (let p = 0; p < 2; p++) if (lockMod.getTarget(ctx, p) === f.actor) L.release?.(p, 'mist');
    } else L?.addTarget?.(f.actor);
  }
  function stepRing(frame, h) {
    const R = st.ring;
    const t = frame - R.at;
    if (R.phase === 'out') {
      // into the mist at a gallop; the shape thins as he goes
      M.ride(R.exit.x, R.exit.z, MV.gallop, frame, false, false);
      const k = Math.max(0, Math.min(1, (t - 30) / P2.ring.fade));
      enemy.dither = k;
      const there = t > 30 && Math.hypot(R.exit.x - f.actor.x, R.exit.z - f.actor.z) < 3;
      if (k >= 1 || there) {
        enemy.dither = 1;
        R.phase = 'unseen';
        R.hidAt = frame;
        hide(true);
        // elsewhere: the entry point, turned to the hero (unseen)
        enemy.teleport?.(R.entry.x, R.entry.z, yawOf(h.actor.x - R.entry.x, h.actor.z - R.entry.z));
        M.m.v = 0;
        M.m.act = null;
        note('unseen', frame, R.unseen);
      }
      return;
    }
    if (R.phase === 'unseen') {
      f.act.invulnerable = true;
      enemy.dither = 1;
      M.drive(0, frame);
      M.ride(h.actor.x, h.actor.z, 0, frame, true);
      const u = frame - R.hidAt;
      // only the hoofbeats: round the hero at `orbit` m; the last `warn` frames from where he comes
      if (u % P2.ring.hoofEvery === 0) {
        let x;
        let z;
        if (u >= R.unseen - P2.ring.warn) {
          x = R.entry.x;
          z = R.entry.z;
        } else {
          const a = R.a0 + (u / 60) * 0.9;
          x = h.actor.x + Math.sin(a) * P2.ring.orbit;
          z = h.actor.z + Math.cos(a) * P2.ring.orbit;
        }
        M.sound('hoofGallop', x, f.actor.y + 0.2, z);
        st.hoofs++;
        if (u >= R.unseen - P2.ring.warn && !R.warned) {
          R.warned = frame;
          M.sound('neigh', x, f.actor.y + 1.8, z, -2);
          note('hoofWarn', frame);
        }
      }
      if (u >= R.unseen) {
        R.phase = 'in';
        R.inAt = frame;
        f.act.invulnerable = false;
        hide(false);
        startCharge(frame);
        note('ringOut', frame);
      }
      return;
    }
    // 'in': the shape comes back out of the mist while the horse rears and runs (the W-41c sequence)
    enemy.dither = Math.max(0, 1 - (frame - R.inAt) / P2.ring.fade);
    M.decide(brain, frame);
    if (m0().charges > st.seen) {
      st.charges += m0().charges - st.seen;
      st.seen = m0().charges;
      st.chargeAt = frame;
      note('charge', frame, st.charges);
    }
    if (enemy.dither <= 0 && !m0().act && f.act.kind !== 'attack') {
      enemy.dither = 0;
      st.ring = null;
      st.sub = 'ride';
    }
  }
  const m0 = () => M.m;

  // ------------------------------------------------------------------------------------------------ #12 on foot
  function stepFoot(frame, h) {
    stepFight(frame);
    const m = M.m;
    if (frame < st.footUntil || !isFree(f)) return;
    if (m.horseState === 'stand') {
      st.sub = 'remount';
      st.remountFrom = frame;
      note('remountGo', frame);
    }
    void h;
  }
  function stepRemount(frame) {
    const m = M.m;
    if (m.mountT >= 0) {
      M.decide(brain, frame);
      return;
    }
    if (M.active) {
      st.sub = 'ride';
      st.seen = m.charges;
      st.remounts++;
      note('remounted', frame);
      return;
    }
    if (m.horseState !== 'stand') {
      st.sub = 'foot';
      return;
    }
    const mp = M.m;
    const px = mp.hx + Math.cos(mp.hyaw) * 1.0;
    const pz = mp.hz - Math.sin(mp.hyaw) * 1.0;
    const d = Math.hypot(px - f.actor.x, pz - f.actor.z);
    if (!isFree(f)) return;
    if (d <= 1.7 || frame - st.remountFrom > 240) {
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      M.mount(frame);
      st.openUntil = frame + P2.foot.remount;
      note('mount', frame, 2);
      return;
    }
    go(px, pz, def.move.combat);
  }

  /** Each step of phase 2 (rider-boss.js, after the rider's step and the hold / the mist checks). */
  function step(frame) {
    st.frame = frame;
    const h = hero();
    if (!M || st.sub === 'off') {
      stepFight(frame);
      return;
    }
    breath(frame);
    if (!h || !h.alive) {
      if (M.active) M.drive(0, frame);
      return;
    }
    S.lastSeen = frame;
    S.lastX = h.actor.x;
    S.lastZ = h.actor.z;
    if (brain.state !== 'combat') brain.state = 'combat';
    // (QA: brain.boss.qaIdle — no decision of his own: the horse stands, only the forced rows and a mount in progress)
    if (B.qaIdle && st.sub !== 'ring') {
      if (M.m.mountT >= 0 || (M.active && (f.act.kind === 'attack' || M.m.act))) M.decide(brain, frame);
      else if (M.active) M.drive(0, frame);
      if (M.active) stompHit(frame);
      return;
    }
    switch (st.sub) {
      case 'ride':
        stepRide(frame, h);
        break;
      case 'ring':
        stepRing(frame, h);
        break;
      case 'foot':
        stepFoot(frame, h);
        break;
      case 'remount':
        stepRemount(frame);
        break;
      default:
        stepFight(frame);
    }
  }

  /** The withdrawal in the saddle (TERV-2 6.6: north up the causeway at a gallop); false when on foot. */
  function retreatRide(frame, x, z) {
    if (!M || !M.active) return false;
    if (st.unseen) hide(false);
    st.unseen = false;
    M.ride(x, z, MV.gallop, frame, false, false);
    return true;
  }
  /** On foot at the withdrawal / the defeat of a dismounted Rider: the horse runs off. */
  function horseAway(frame) {
    if (!M || M.active) return;
    const m = M.m;
    if (m.horseState === 'stand' || m.horseState === 'back' || m.horseState === 'arrive') {
      m.horseState = 'leave';
      m.horseAt = frame;
    }
  }

  /** QA: back to the plain ride (a ring / a run-up / a cycle dropped; seen again). */
  function qaRide(frame = st.frame) {
    if (!M || !M.active) return false;
    if (st.unseen) hide(false);
    st.unseen = false;
    st.ring = null;
    st.runTo = null;
    st.runAt = null;
    st.topple = null;
    st.charges = 0;
    st.rings = 0;
    st.unreach = 0;
    st.sub = 'ride';
    enemy.dither = 0;
    if (f.act.invulnerable && f.act.kind === 'idle') f.act.invulnerable = false;
    M.m.act = null;
    void frame;
    return true;
  }

  const api = {
    st,
    qaRide,
    arrive,
    stepTransition,
    begin,
    step,
    open,
    retreatRide,
    horseAway,
    get mounted() {
      return !!M && (M.active || M.m.mountT >= 0);
    },
    info: () => ({ sub: st.sub, charges: st.charges, rings: st.ringsAll, unseen: st.unseen, topples: st.topples, rams: st.rams, dismounts: st.dismounts, bolts: st.bolts, remounts: st.remounts, cycles: st.cycles, breathOff: st.breathOff, breathR: st.breathR, breathFear: +st.breathFear.toFixed(1), hoofs: st.hoofs, open: open(), mounted: api.mounted, horse: M ? M.m.horseState : null, act: M ? M.m.act : null, mCharges: M ? M.m.charges : 0, passCuts: M ? M.m.passCuts : 0, stomps: M ? M.m.stomps : 0 }),
    dispose() {
      offCleanse?.();
    },
  };
  return api;
}
