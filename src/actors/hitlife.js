// W-10b: the hit-life driver of the actor world (spawn.js creates it): every landed blow on an enemy drives the body
// layers of src/anim/hitlife.js on its animator — the additive jolt (always, also while the poise holds or under
// hyper armour), the stumbling steps of a heavy / charged knockback, the physical fall of a death or a knockdown.
// It probes the terrain once when a fall starts (the ground along the fall: slopes; a wall at chest height), turns
// the fall's landing and crumble into bus events for the FX ('hitlife:land', 'hitlife:crumble') and keeps the
// cost in `stats` (TERV budget: ≤ 0.2 ms main thread for 3 falls).
//
// Pose only: nothing here moves a capsule, a hitbox or a timer (the knockback slide itself is the combat's).
import { createBodyLife, fallLimit } from '../anim/hitlife.js';

/** Which enemies get a body life: humanoid27 animators (the crawling hand's rig and the floating shade do not). */
export function hasBodyLife(e) {
  const d = e.def || {};
  return !!(e.anim && Array.isArray(e.anim.layers) && e.anim.rig && !d.static && d.bodyLife !== false);
}

/** The jolt class of a hit. */
export function joltClassOf(e) {
  if (e.crit) return 'critical';
  if (e.guard === 'block') return 'block';
  const f = e.row && e.row.feel;
  return f === 'heavy' || f === 'charged' ? f : 'light';
}

/** The stumble of a knockback by its class (frames.js knockback rows; jump heavies are charged-class). */
export function stumbleClassOf(e) {
  const k = e.row && e.row.knock;
  const f = e.row && e.row.feel;
  if (k === 'charged' || f === 'charged') return 'charged';
  if (k === 'heavy' || f === 'heavy') return 'heavy';
  return null;
}

const DOWN = { x: 0, y: -1, z: 0 };
const DIR = { x: 0, y: 0, z: 0 };
const O = { x: 0, y: 0, z: 0 };
const RAY = {};
const LIM = { thMax: Math.PI / 2, wall: false };

export function createHitLifeDriver(ctx, world) {
  const stats = { jolts: 0, falls: 0, landed: 0, crumbles: 0, probeMs: 0, lastStepMs: 0, maxStepMs: 0 };
  const falling = [];

  const lifeOf = (h) => h.life || (h.life = createBodyLife(h.anim));

  function ground(x, y, z) {
    const ph = ctx.phys;
    if (!ph || !ph.raycast) return y;
    O.x = x;
    O.y = y + 1.2;
    O.z = z;
    ph.raycast(O, DOWN, 3, undefined, RAY);
    return RAY.hit ? RAY.y : NaN;
  }

  /** Starts the fall of `h` along the world direction (wx, wz); probes the ground ahead and a wall. */
  function startFall(h, wx, wz, cls, mode = 'death') {
    const t0 = performance.now();
    const a = h.actor;
    let l = Math.hypot(wx, wz);
    if (l < 1e-4) {
      // no direction (a scripted death): backwards
      wx = -Math.sin(a.yaw);
      wz = -Math.cos(a.yaw);
      l = 1;
    }
    wx /= l;
    wz /= l;
    const g0 = ground(a.x, a.y, a.z);
    const gA = ground(a.x + wx * 1.15, a.y, a.z + wz * 1.15);
    let wall = Infinity;
    const ph = ctx.phys;
    if (ph && ph.raycast) {
      O.x = a.x;
      O.y = a.y + 1.1;
      O.z = a.z;
      DIR.x = wx;
      DIR.y = 0;
      DIR.z = wz;
      ph.raycast(O, DIR, 1.6, undefined, RAY);
      if (RAY.hit) wall = RAY.dist;
    }
    fallLimit(Number.isFinite(g0) ? g0 : a.y, gA, wall, LIM);
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    const life = lifeOf(h);
    life.fallStart({ lx: wx * c - wz * s, lz: wx * s + wz * c, cls, mode, thMax: LIM.thMax, wall: LIM.wall });
    if (falling.indexOf(h) < 0) falling.push(h);
    h.fallPending = false;
    h.fallDir = { x: wx, z: wz, wall: LIM.wall, thMax: LIM.thMax };
    stats.falls++;
    stats.probeMs += performance.now() - t0;
    return life;
  }

  const off = ctx.bus.on('combat:hit', (e) => {
    const h = world.handleOf(e.victim);
    if (!h || h.kind !== 'enemy' || !hasBodyLife(h) || e.guard === 'counter' || e.guard === 'parry') return;
    const a = h.actor;
    const at = e.attacker.actor;
    // the push direction: attacker → victim (a critical has none in its payload)
    let dx = e.dirX;
    let dz = e.dirZ;
    if (!dx && !dz) {
      dx = a.x - at.x;
      dz = a.z - at.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    // the blade's travel across the victim: a swing from the attacker's right sweeps to its left
    let tx = 0;
    const arc = e.row && e.row.arc;
    if (arc && (arc.kind === 'diagonal' || arc.kind === 'horizontal')) {
      const tr = arc.from === 'left' ? -1 : 1; // + = toward the attacker's left
      const ca = Math.cos(at.yaw);
      const sa = Math.sin(at.yaw);
      const wx = tr * ca;
      const wz = -tr * sa;
      tx = wx * c - wz * s;
    }
    const cls = joltClassOf(e);
    const act = e.victim.act;
    const armour = !e.flinch && !e.stanceBreak && act && act.kind === 'attack';
    lifeOf(h).hit(lx, lz, tx, cls, armour ? 0.8 : 1);
    stats.jolts++;
    if (e.lethal) {
      // (W-22: a banished wight does not fall as a body — its data says deathFall: false; D-11)
      if (h.def?.deathFall !== false) startFall(h, dx, dz, cls === 'block' ? 'light' : cls, 'death');
      return;
    }
    if (e.flinch) {
      const st = stumbleClassOf(e);
      if (st) lifeOf(h).stumbleStart(st);
    }
    if (e.reaction === 'knockdown') startFall(h, dx, dz, 'heavy', 'knockdown');
  });

  return {
    stats,
    falling,
    startFall,
    lifeOf,
    /** After the actors' animation choices (spawn.js step): pending falls, fall events → the bus. */
    step(frame) {
      const t0 = performance.now();
      for (let i = falling.length - 1; i >= 0; i--) {
        const h = falling[i];
        if (h.removed || !h.life) {
          falling.splice(i, 1);
          continue;
        }
        const ev = h.life.takeEvents();
        if (ev) {
          const a = h.actor;
          const fd = h.fallDir;
          const mid = h.life.restingOffset(RAY);
          const c = Math.cos(a.yaw);
          const s = Math.sin(a.yaw);
          const x = a.x + mid.x * c + mid.z * s;
          const z = a.z - mid.x * s + mid.z * c;
          if (ev & 1) {
            stats.landed++;
            ctx.bus.emit('hitlife:land', { frame, id: h.id, x, y: a.y, z, dirX: fd ? fd.x : 0, dirZ: fd ? fd.z : 0, mode: h.life.fall.mode, wall: !!(fd && fd.wall) });
          }
          if (ev & 2) {
            stats.crumbles++;
            ctx.bus.emit('hitlife:crumble', { frame, id: h.id, x, y: a.y, z, dirX: fd ? fd.x : 0, dirZ: fd ? fd.z : 0, def: h.def ? h.def.id : null });
          }
        }
        if (!h.life.fall.on) falling.splice(i, 1);
      }
      const ms = performance.now() - t0;
      stats.lastStepMs = ms;
      if (ms > stats.maxStepMs) stats.maxStepMs = ms;
    },
    dispose() {
      off();
    },
  };
}
