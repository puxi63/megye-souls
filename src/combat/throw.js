// W-34a: the throw slot (TERV-2 1.3 "Dobás-hely", TERV-2b 3.4 `thr*`) — the throwing knife (and the stone) as REAL
// combat: the throw is an attack row of the fighter (frames.js `thrown.thrKnife`: S 14 the release, R 20; stamina,
// the buffer windows, RC in real frames, its own clip skill-throw-knife) and every knife in flight reaches its target
// through the resolve chain (resolve.js projectileHit: the enemy guard / block / counter, i-frames = a dodge, poise /
// stance, the victim's hitstop, the hit feel) — the two weaknesses of the prototype (no throw clip, the damage written
// straight onto the HP) are gone. The knife fan (frames.js `dagger.artKnifeFan`, the art) is the same release with 2
// knives 15° apart. Pure: no DOM, no three (the meshes: combat/throw-view.js).
//
//   const th = createThrows(world)       combat.js makes one: world.throws
//   th.start(f, frame, s)                V / d-pad up (controller.js): the selected throwable — refused with
//                                        'combat:throwRefused' { reason: 'empty' | 'stamina' }
//   th.cycle(f)                          the next owned throwable of the slot ('combat:throwSelect')
//   th.refill(f)                         a rest at a fire: the knives back to the stock maximum
//   th.step(frame)                       the hit step (resolve.js, after the sweeps): the releases (a throw row at
//                                        its S), then every projectile — gravity, a body (the first one on the path,
//                                        invulnerable ones skipped), a wall / the ground, the range
//   th.count(f, id) / th.selected(f)     the HUD / QA
//
// The fighter's throw state (src/progression or the sandbox / the proto set it; defaults on first use):
//   f.throwStock { thrKnife: n, thrStone: null (endless) } · f.throwSel 'thrKnife' · f.throwOwned ['thrKnife', 'thrStone']
// Events: 'combat:throw' { phase: 'launch' | 'impact' | 'land', item, pid, fid, player, x, y, z, vx, vy, vz, victim,
//   guard } and 'combat:noise' { x, y, z, r, by } (the stone's landing — the lure is W-34h's AI work).
// Deterministic (no rng, a fixed pool): the replay stays as it was.
// W-34h: the smoking tow (thrSmoke, row `smoke`) makes a smoke cloud where it lands or strikes (world.stealth.smokeAt);
// IJ-08 "Visszaszedés" (fighter.mods.retrieve): a landed knife lies 60 s and the hero within 2 m picks it up; a knife
// that struck a foe stays in it (victim.knivesIn) and comes back from the body once it is dead.
// W-34f: a throw row with `throw.free` (the empowered fan "kés-zápor") takes no knife from the stock; the thrown
// finisher "kés a résbe" (frames.js thrown.finThrowFinish, a critical held by focus.js) launches a VISUAL knife at its
// `release` frame — it flies at the target and only reports its impact; the damage is the critical's, timed to the
// arrival (the action's S is moved to the release + the flight).
import { thrown as THROWN_ROWS } from '../data/frames.js';
import { THROW_ORDER, THROW_STOCK, THROWN_WEAPONS } from '../data/skills/thrown.js';
import { isInvulnerable, MAPS, startAttack, yawOf } from './actions.js';

export const THROW_POOL = 12;
/** W-34h (IJ-08): the pick-up distance of a landed knife / a body with knives in it, and how long a knife lies. */
export const RETRIEVE = Object.freeze({ reach: 2.0, lies: 3600 });
/** The knife leaves the hand this far in front of the chest (m) and this high (× the fighter height; crouched lower). */
export const THROW_FORWARD = 0.45;
export const THROW_HEIGHT = 0.78;
const D2R = Math.PI / 180;
/** W-34f: the thrown finisher's knife speed (m/s) — faster than a plain throw: the critical lands within its 30 f. */
const FIN_KNIFE_SPEED = 40;

/** The default stock of a fighter that has none yet (the sandbox, a QA fighter): the knives full, the stone endless. */
export function ensureThrowState(f) {
  if (!f.throwStock) {
    f.throwStock = {};
    for (const id of THROW_ORDER) f.throwStock[id] = THROW_STOCK[id].max;
  }
  if (!f.throwOwned) f.throwOwned = THROW_ORDER.slice();
  if (!f.throwSel || !f.throwOwned.includes(f.throwSel)) f.throwSel = f.throwOwned[0] || null;
  return f;
}

export function createThrows(world) {
  const pool = [];
  for (let i = 0; i < THROW_POOL; i++) {
    pool.push({
      live: false, pid: 0, item: null, row: null, owner: null, target: null, born: 0, dist: 0,
      x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, spin: 0,
      // the projectile's own action record for resolve.js (the thrower may be doing something else by then)
      act: { kind: 'attack', name: null, row: null, weapon: null, hand: 'main', projectile: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 },
      // landed: lies on the ground / sticks in a wall for a while (the view shows it)
      landed: false, landedUntil: 0, lx: 0, ly: 0, lz: 0, visual: null, visualAt: 0,
    });
  }
  let seq = 0;
  const stats = { launched: 0, hits: 0, blocked: 0, missed: 0 };
  const P0 = { x: 0, y: 0, z: 0 };
  const P1 = { x: 0, y: 0, z: 0 };
  const PM = { x: 0, y: 0, z: 0 };
  const emit = (t, p) => world.emit(t, p);

  function count(f, id) {
    ensureThrowState(f);
    const n = f.throwStock[id];
    return n === undefined ? 0 : n; // null = endless
  }
  const has = (f, id, n = 1) => {
    const c = count(f, id);
    return c === null || c >= n;
  };
  function take(f, id, n) {
    const c = count(f, id);
    if (c === null) return n;
    const k = Math.min(c, n);
    f.throwStock[id] = c - k;
    return k;
  }

  /** The throwable a press throws now: the selected one, or (out of it) the next owned one with stock. */
  function selected(f) {
    ensureThrowState(f);
    if (f.throwSel && has(f, f.throwSel)) return f.throwSel;
    for (const id of f.throwOwned) if (has(f, id)) return id;
    return f.throwSel;
  }

  /** The soft aim (TERV 4.1 style, ER's): the lock-on target, else the nearest foe within ± aimDeg and range ahead. */
  function aimTarget(f, row) {
    const t = world.lockTargetOf(f);
    if (t && t.actor && t.alive !== false) return t;
    const pr = row.projectile || THROWN_ROWS.thrKnife.projectile;
    const F = world.fighters;
    const fa = f.actor;
    const fx = Math.sin(fa.yaw);
    const fz = Math.cos(fa.yaw);
    const cosA = Math.cos((pr.aimDeg + (f.mods ? f.mods.aimDeg : 0)) * D2R); // (W-34d IJ-05: 15 → 20°)
    let best = null;
    let bd = pr.range;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      const dx = v.actor.x - fa.x;
      const dz = v.actor.z - fa.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3 || d >= bd) continue;
      if ((dx * fx + dz * fz) / d < cosA) continue;
      if (Math.abs(v.actor.y - fa.y) > 4) continue;
      best = v;
      bd = d;
    }
    return best;
  }

  const api = {
    pool,
    stats,
    count,
    selected,
    /** V / d-pad up: the throw starts (an attack row), or it is refused. Returns true when it started. */
    start(f, frame, s = null) {
      ensureThrowState(f);
      const id = selected(f);
      const row = id ? THROWN_ROWS[id] : null;
      if (!row || !has(f, id)) {
        emit('combat:throwRefused', { frame, id: f.id, player: f.player, item: f.throwSel, reason: 'empty' });
        return false;
      }
      if (f.stamina && !f.stamina.canStart()) {
        emit('combat:throwRefused', { frame, id: f.id, player: f.player, item: id, reason: 'stamina' });
        return false;
      }
      const tgt = aimTarget(f, row);
      let turnYaw = null;
      if (tgt) turnYaw = yawOf(tgt.actor.x - f.actor.x, tgt.actor.z - f.actor.z);
      else if (s && s.mag > 0.5) turnYaw = s.yaw;
      f.chain.index = 0;
      f.speed = 0;
      f.sprintFrames = 0;
      const a = startAttack(f, row, { name: id, cls: THROWN_ROWS, weapon: THROWN_WEAPONS[id], hand: 'main', frame, turnYaw, target: tgt, map: MAPS.MAP_PLAIN });
      a.throwTarget = tgt;
      // W-34d (IJ-11 −6 f, IJ-14 −4 f): the throw's recovery shorter
      if (f.mods && f.mods.throwR) {
        const cut = Math.min(a.R - 2, -f.mods.throwR);
        a.R -= cut;
        a.endT -= cut;
      }
      emit('combat:throwStart', { frame, id: f.id, player: f.player, item: id, left: count(f, id) });
      return true;
    },
    /** The slot's cycle (TERV-2 1.3 "a hely tartalma ciklikus"): the next owned throwable. */
    cycle(f) {
      ensureThrowState(f);
      const list = f.throwOwned;
      if (!list.length) return null;
      const i = list.indexOf(f.throwSel);
      f.throwSel = list[(i + 1) % list.length];
      emit('combat:throwSelect', { id: f.id, player: f.player, item: f.throwSel, left: count(f, f.throwSel) });
      return f.throwSel;
    },
    /** A rest at a fire: every throwable with `refillAtRest` back to its maximum (`max` override: a talent's 12). */
    refill(f, max = null) {
      ensureThrowState(f);
      for (const id of THROW_ORDER) {
        const st = THROW_STOCK[id];
        if (st.refillAtRest) f.throwStock[id] = max?.[id] ?? st.max;
      }
      emit('combat:throwRefill', { id: f.id, player: f.player, knives: f.throwStock.thrKnife });
    },
    step(frame) {
      // 1. the releases: a throw row (a throw or the knife fan) at its S, on an advancing animation step
      const F = world.fighters;
      for (let i = 0; i < F.length; i++) {
        const f = F[i];
        const a = f.act;
        if (a.kind === 'crit' && a.row && a.row.release && f.dt === 1 && a.t === a.row.release && !a.thrown) {
          finRelease(f, a, frame);
          continue;
        }
        if (a.kind !== 'attack' || !a.row || !a.row.throw || f.dt !== 1 || a.t !== a.S || a.thrown) continue;
        release(f, a, frame);
      }
      // 2. the flights
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (p.landed && frame >= p.landedUntil) p.landed = false;
        if (p.live) fly(p, frame);
      }
      // 3. W-34h IJ-08: the hero picks up his knives (on the ground within 2 m, in a dead body within 2 m)
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        if (!f.alive || !f.mods || !f.mods.retrieve || !f.throwStock) continue;
        let got = 0;
        for (let k = 0; k < pool.length; k++) {
          const p = pool[k];
          if (!p.landed || p.owner !== f || p.item !== 'thrKnife') continue;
          if (Math.hypot(p.lx - f.actor.x, p.lz - f.actor.z) > RETRIEVE.reach) continue;
          p.landed = false;
          got++;
        }
        for (let k = 0; k < F.length; k++) {
          const v = F[k];
          if (v.alive || !(v.knivesIn > 0) || v.knivesOwner !== f) continue;
          if (Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) > RETRIEVE.reach) continue;
          got += v.knivesIn;
          v.knivesIn = 0;
        }
        if (got > 0) {
          f.throwStock.thrKnife = (f.throwStock.thrKnife ?? 0) + got;
          emit('combat:throwRetrieve', { frame, id: f.id, player: f.player, item: 'thrKnife', n: got, left: f.throwStock.thrKnife });
        }
      }
    },
  };

  function slot() {
    let p = null;
    for (let i = 0; i < pool.length; i++) if (!pool[i].live && !pool[i].landed) return pool[i];
    for (let i = 0; i < pool.length; i++) if (!pool[i].live && (!p || pool[i].landedUntil < p.landedUntil)) p = pool[i];
    if (p) return p;
    p = pool[0];
    for (let i = 1; i < pool.length; i++) if (pool[i].born < p.born) p = pool[i];
    return p;
  }

  function release(f, a, frame) {
    const t = a.row.throw;
    const item = t.item;
    const row = THROWN_ROWS[item];
    const n = t.free ? t.n : take(f, item, t.n);
    a.thrown = Math.max(1, n);
    if (n <= 0) return;
    const fa = f.actor;
    const tgt = a.throwTarget && a.throwTarget.alive ? a.throwTarget : a.target && a.target.alive !== false && a.target.actor ? a.target : null;
    const crouchK = f.crouching ? 0.55 : 1;
    const hy = fa.y + f.height * THROW_HEIGHT * crouchK;
    // the centre direction: at the target's chest, else straight ahead and level
    let cx = Math.sin(fa.yaw);
    let cz = Math.cos(fa.yaw);
    let cy = 0;
    if (tgt) {
      const dx = tgt.actor.x - fa.x;
      const dz = tgt.actor.z - fa.z;
      const dh = Math.hypot(dx, dz) || 1;
      cx = dx / dh;
      cz = dz / dh;
      // aim the chest; the gravity drop over the flight time is compensated (the knife arrives where it was aimed)
      const pr = row.projectile;
      const tFlight = dh / pr.speed;
      const ty = tgt.actor.y + tgt.height * 0.62 + 0.5 * pr.gravity * tFlight * tFlight;
      cy = (ty - hy) / dh;
    }
    for (let k = 0; k < n; k++) {
      const off = n > 1 ? (k / (n - 1) - 0.5) * (t.fanDeg || 0) * D2R : 0;
      const c = Math.cos(off);
      const sn = Math.sin(off);
      // rotate (cx, cz) by `off` about y
      const dx = cx * c + cz * sn;
      const dz = -cx * sn + cz * c;
      launch(f, item, row, a, fa.x + dx * THROW_FORWARD, hy, fa.z + dz * THROW_FORWARD, dx, cy, dz, n > 1 ? null : tgt, frame);
    }
  }

  /** W-34f: the thrown finisher's knife — a visual flight at the held target; the critical lands on its arrival. */
  function finRelease(f, a, frame) {
    const v = a.target;
    a.thrown = 1;
    if (!v) return;
    const fa = f.actor;
    const row = THROWN_ROWS.thrKnife;
    const hy = fa.y + f.height * THROW_HEIGHT;
    const tx = v.actor.x;
    const tz = v.actor.z;
    const ty = v.actor.y + v.height * 0.62;
    const dx = tx - fa.x;
    const dz = tz - fa.z;
    const dh = Math.hypot(dx, dz) || 1;
    const speed = FIN_KNIFE_SPEED;
    const flight = Math.max(2, Math.round(((dh - THROW_FORWARD) / speed) * 60));
    // the critical's damage frame = the arrival (never past the action's end)
    a.S = Math.min(a.endT - a.A - 1, a.t + flight);
    a.activeEnd = a.S + a.A;
    const p = slot();
    p.live = true;
    p.landed = false;
    p.pid = ++seq;
    p.item = 'thrKnife';
    p.row = row;
    p.owner = f;
    p.target = v;
    p.visual = v;
    p.visualAt = frame + (a.S - a.t);
    p.born = frame;
    p.dist = 0;
    p.x = p.px = fa.x + (dx / dh) * THROW_FORWARD;
    p.y = p.py = hy;
    p.z = p.pz = fa.z + (dz / dh) * THROW_FORWARD;
    const T = Math.max(1, a.S - a.t) / 60;
    p.vx = (tx - p.x) / T;
    p.vy = (ty - p.y) / T;
    p.vz = (tz - p.z) / T;
    p.spin = 0;
    stats.launched++;
    emit('combat:throw', { phase: 'launch', frame, item: 'thrKnife', pid: p.pid, fid: f.id, player: f.player, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, victim: null, guard: null, fin: true });
  }

  function launch(f, item, row, a, x, y, z, dx, dy, dz, tgt, frame) {
    const p = slot();
    const pr = row.projectile;
    const l = Math.hypot(dx, dy, dz) || 1;
    p.live = true;
    p.landed = false;
    p.pid = ++seq;
    p.item = item;
    p.row = row;
    p.owner = f;
    p.target = tgt;
    p.visual = null;
    p.born = frame;
    p.dist = 0;
    p.x = p.px = x;
    p.y = p.py = y;
    p.z = p.pz = z;
    p.vx = (dx / l) * pr.speed;
    p.vy = (dy / l) * pr.speed;
    p.vz = (dz / l) * pr.speed;
    p.spin = 0;
    const pa = p.act;
    pa.name = a.name === item ? item : `${a.name}:${item}`;
    pa.row = a.row.throw && a.row !== row && a.row.MV != null ? a.row : row; // (the fan's own numbers: MV 1.0 × 2, stance 4)
    pa.weapon = THROWN_WEAPONS[item];
    pa.hit = false;
    pa.opened = true;
    pa.broken = false;
    pa.warded = false;
    pa.t = pa.S = pa.row.S;
    pa.A = pa.row.A;
    stats.launched++;
    emit('combat:throw', { phase: 'launch', frame, item, pid: p.pid, fid: f.id, player: f.player, x, y, z, vx: p.vx, vy: p.vy, vz: p.vz, victim: null, guard: null });
  }

  function chestY(v) {
    return v.actor.y + v.height * 0.62;
  }

  /** The first body on the step p → x within the knife's radius (an invulnerable one — a roll, a dodge — is passed). */
  function victimOn(p) {
    const f = p.owner;
    const F = world.fighters;
    const r0 = p.row.projectile.radius;
    let best = null;
    let bestU = 2;
    const sx = p.x - p.px;
    const sy = p.y - p.py;
    const sz = p.z - p.pz;
    const ll = sx * sx + sz * sz;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      const ox = v.actor.x - p.px;
      const oz = v.actor.z - p.pz;
      let u = ll > 1e-9 ? (ox * sx + oz * sz) / ll : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const qx = p.px + sx * u - v.actor.x;
      const qz = p.pz + sz * u - v.actor.z;
      const rr = r0 + (v.radius ?? 0.35);
      if (qx * qx + qz * qz > rr * rr) continue;
      const y = p.py + sy * u;
      if (y < v.actor.y - r0 || y > v.actor.y + v.height + r0) continue;
      if (u < bestU) {
        bestU = u;
        best = v;
      }
    }
    if (best) {
      p.x = p.px + sx * bestU;
      p.y = p.py + sy * bestU;
      p.z = p.pz + sz * bestU;
    }
    return best;
  }

  /** A wall or the ground on the step: true when it struck (the position moved to the contact). */
  function struck(p) {
    const phys = world.getPhys();
    if (!phys) return false;
    if (phys.groundHeight) {
      const g = phys.groundHeight(p.x, p.y + 0.4, p.z, 0.5);
      if (Number.isFinite(g) && p.y <= g + 0.03) {
        p.y = g + 0.03;
        return true;
      }
    }
    if (!phys.lineOfSight) return false;
    P0.x = p.px;
    P0.y = p.py;
    P0.z = p.pz;
    P1.x = p.x;
    P1.y = p.y;
    P1.z = p.z;
    if (phys.lineOfSight(P0, P1)) return false;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 4; k++) {
      const m = (lo + hi) / 2;
      PM.x = P0.x + (P1.x - P0.x) * m;
      PM.y = P0.y + (P1.y - P0.y) * m;
      PM.z = P0.z + (P1.z - P0.z) * m;
      if (phys.lineOfSight(P0, PM)) lo = m;
      else hi = m;
    }
    p.x = P0.x + (P1.x - P0.x) * lo;
    p.y = P0.y + (P1.y - P0.y) * lo;
    p.z = P0.z + (P1.z - P0.z) * lo;
    return true;
  }

  function land(p, frame, why) {
    p.live = false;
    p.landed = true;
    p.landedUntil = frame + (p.item === 'thrKnife' && p.owner.mods && p.owner.mods.retrieve ? RETRIEVE.lies : 180);
    p.lx = p.x;
    p.ly = p.y;
    p.lz = p.z;
    stats.missed++;
    emit('combat:throw', { phase: 'land', frame, item: p.item, pid: p.pid, fid: p.owner.id, player: p.owner.player, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, victim: null, guard: null, why });
    if (p.row.noise) emit('combat:noise', { frame, x: p.x, y: p.y, z: p.z, r: p.row.noise, by: p.owner.id, item: p.item });
    if (p.row.smoke && world.stealth) {
      p.landed = false;
      world.stealth.smokeAt(p.x, p.y, p.z, p.owner, frame);
    }
  }

  function fly(p, frame) {
    const pr = p.row.projectile;
    const dt = 1 / 60;
    if (p.visual) {
      // W-34f: the finisher's knife — a straight flight timed to the critical; its impact is reported, no hit here
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spin += pr.spin * dt;
      if (frame >= p.visualAt) {
        p.live = false;
        p.landed = false;
        const v = p.visual;
        p.visual = null;
        emit('combat:throw', { phase: 'impact', frame, item: p.item, pid: p.pid, fid: p.owner.id, player: p.owner.player, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, victim: v.id, guard: null, fin: true });
      }
      return;
    }
    p.vy -= pr.gravity * dt;
    p.px = p.x;
    p.py = p.y;
    p.pz = p.z;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.spin += pr.spin * dt;
    p.dist += Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz);
    const v = victimOn(p);
    if (v) {
      const hs = world.resolver.projectileHit(p.owner, p.act, v, p.x, p.y, p.z, frame);
      p.live = false;
      p.landed = false;
      if (hs > 0 || p.act.hit) stats.hits++;
      emit('combat:throw', { phase: 'impact', frame, item: p.item, pid: p.pid, fid: p.owner.id, player: p.owner.player, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, victim: v.id, guard: null });
      if (p.row.noise) emit('combat:noise', { frame, x: p.x, y: p.y, z: p.z, r: p.row.noise, by: p.owner.id, item: p.item });
      if (p.row.smoke && world.stealth) world.stealth.smokeAt(v.actor.x, v.actor.y, v.actor.z, p.owner, frame);
      // W-34h IJ-08: the knife stays in the body (back from the corpse)
      if (p.item === 'thrKnife' && p.owner.mods && p.owner.mods.retrieve && p.act.hit) {
        v.knivesIn = (v.knivesIn | 0) + 1;
        v.knivesOwner = p.owner;
      }
      return;
    }
    if (struck(p)) return land(p, frame, 'wall');
    if (p.dist >= pr.range * 1.6 || p.y < -50) land(p, frame, 'range');
  }

  return api;
}
