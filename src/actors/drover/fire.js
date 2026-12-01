// W-41b: the drovers' fire — the thrown fire (Ú-2 #5 the belt lantern, Ú-6 #4 the embers), the burning pools they
// leave, the burning on the hero (Ú-6 #2's `burn`), and the stacks a torch man lights (Ú-6 #3: an area's IGNITABLES —
// a haystack, a reed bed: a 12 s fire circle of 4 m and a 6 m smoke cloud, cover for both sides).
//
//   const fire = getDroverFire(ctx)          one per scene (ctx.droverFire)
//   fire.throwAt(owner, row, x, y, z, tx, tz, frame)   a lantern / ember throw from the hand towards a ground point
//   fire.burn(hero, row, owner, frame)       a burning on the hero (the torch swing): `row.burn` { total, frames }
//   fire.addIgnitable({ x, z, r, kind })     an area / scene registers a flammable spot → handle { lit, until, … }
//   fire.nearestIgnitable(x, z, within)      an unlit one within reach (the torch man's choice)
//   fire.ignite(ig, owner, row, frame)       sets it alight (the row's `ignite` numbers)
//   fire.step(frame)                         once per frame (every drover AI calls it; it runs once)
//   fire.stats · fire.pools · fire.flying · fire.ignitables (QA)
//
// The DIRECT hit of a thrown fire goes through the combat's own chain (resolve.js projectileHit: the roll's i-frames
// dodge it, the hero's fire absorption, the hitstop). The pools, the stacks and the burning are damage over time
// (the hero's fire absorption and difficulty — damage.js takenDamage — but no hitstop, no stagger), like the
// invocations' burns (spells.js); the TERV-2b PJ-09 "Tűzálló" talent shortens the burning (`mods.burnTimePct`, the
// key W-34d left pending for W-41b). Events: 'drover:fire' { phase: 'throw' | 'land' | 'hit' | 'pool' | 'poolEnd' |
// 'ignite' | 'stackEnd' | 'burn' | 'burnEnd' | 'tick', … }.
// The look: src/fx/fire.js fires (an 'embers' fire on a pool, a 'campfire' on a burning stack — MAX_FIRES 12 is
// shared, a fire that cannot be added is simply not drawn), a small glowing ball for a flying lantern / ember clump.
import { startDeath } from '../../combat/actions.js';
import { takenDamage } from '../../combat/damage.js';

const G = 9.8;
/** Damage-over-time numbers (frames at 60 Hz). */
export const FIRE = Object.freeze({
  tickEvery: 15, //   a pool / stack / burn damages every 15 f (4 times a second)
  hitR: 0.55, //      a flying fire hits a hero within this of its path (m)
  maxFlight: 120, //  frames
  poolY: 0.05,
});

export function getDroverFire(ctx) {
  if (ctx.droverFire) return ctx.droverFire;
  const bus = ctx.bus || null;
  const emit = (t, e) => bus?.emit(t, e);
  const pools = [];
  const flying = [];
  const ignitables = [];
  const burns = new Map(); // hero fighter → { perTick, ticksLeft, next, owner }
  const stats = { thrown: 0, hits: 0, dodged: 0, pools: 0, poolTicks: 0, stackTicks: 0, ignites: 0, burns: 0, burnTicks: 0 };
  let lastFrame = -1;
  let THREE = null;
  let ballGeo = null;
  let ballMat = null;
  import('three').then((m) => {
    THREE = m;
    // a parked ball far below the world: its program compiles with the scene's warm-up, not at the first throw
    const warm = ballOf();
    if (warm) warm.position.set(0, -1000, 0);
  }).catch(() => {});

  const fires = () => ctx.atmos?.fires || null;
  const heroes = () => ctx.combat?.players || [];
  const groundY = (x, z, y0) => {
    const hf = ctx.phys?.terrain || null;
    const h = hf && hf.heightAt ? hf.heightAt(x, z) : null;
    return typeof h === 'number' && Number.isFinite(h) ? h : y0;
  };

  function ballOf() {
    if (!THREE || !ctx.scene) return null;
    if (!ballGeo) {
      ballGeo = new THREE.SphereGeometry(0.11, 10, 8);
      ballMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(4), toneMapped: false });
    }
    const m = new THREE.Mesh(ballGeo, ballMat);
    m.name = 'drover-fire-ball';
    ctx.scene.add(m);
    return m;
  }

  /** Fire damage over time on a hero: the fire absorption, the difficulty, a frozen hero's × 1.2; death at 0. */
  function dot(h, raw, owner, frame, kind) {
    if (!h.alive) return 0;
    const Mv = h.mods || null;
    const lc = h.loadClass;
    const dmg = takenDamage({ raw, type: 'fire', fireAbsorb: (lc?.fireAbsorb ?? 0) + (Mv ? Mv.fireAbsorbPct / 100 : 0), difficulty: h.difficulty?.taken ?? 1 }) * (h.takenMul ?? 1);
    h.hp -= dmg;
    const lethal = h.hp <= 0;
    if (lethal) {
      h.hp = 0;
      startDeath(h, frame);
    }
    emit('drover:fire', { phase: 'tick', kind, frame, victim: h.id, owner: owner?.id ?? null, damage: dmg, lethal, hp: h.hp });
    return dmg;
  }

  const api = {
    stats,
    pools,
    flying,
    ignitables,
    burns,
    /** A lantern / ember throw towards the ground point (tx, tz): a ballistic arc reaching it in `dist / speed` s. */
    throwAt(owner, row, x, y, z, tx, tz, frame) {
      const P = row.projectile;
      const dx = tx - x;
      const dz = tz - z;
      const d = Math.hypot(dx, dz) || 1;
      const T = Math.max(0.25, d / P.speed);
      const ty = groundY(tx, tz, y - 1.2);
      const vy = (ty - y) / T + 0.5 * G * T;
      const p = { owner, row, x, y, z, vx: dx / T, vy, vz: dz / T, t: 0, from: frame, mesh: ballOf(), hit: false, act: { kind: 'attack', name: 'droverFire', row, weapon: null, hand: 'main', projectile: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 } };
      flying.push(p);
      stats.thrown++;
      emit('drover:fire', { phase: 'throw', frame, owner: owner.id, row: row === owner.def?.attacks?.lantern ? 'lantern' : 'embers', x, y, z, tx, tz });
      return p;
    },
    /** A burning on the hero (Ú-6 #2): `row.burn.total` fire over `row.burn.frames` (PJ-09: × (1 + burnTimePct / 100)). */
    burn(h, row, owner, frame) {
      const B = row.burn;
      if (!B || !h.alive) return null;
      const k = Math.max(0.1, 1 + (h.mods?.burnTimePct ?? 0) / 100);
      const ticks = Math.max(1, Math.round((B.frames * k) / FIRE.tickEvery));
      const b = { perTick: (B.total * k) / ticks, ticksLeft: ticks, next: frame + FIRE.tickEvery, owner };
      burns.set(h, b);
      stats.burns++;
      emit('drover:fire', { phase: 'burn', frame, victim: h.id, owner: owner?.id ?? null, total: B.total * k, frames: ticks * FIRE.tickEvery });
      return b;
    },
    /**
     * W-41e: a burning field laid directly (the drover-boss's kicked camp fire): { x, y, z, r, frames, perSec, owner }
     * — a pool like a thrown fire's, without the throw. Returns it.
     */
    field(o, frame) {
      const pool = { x: o.x, y: o.y, z: o.z, r: o.r, until: frame + o.frames, next: frame + FIRE.tickEvery, perTick: (o.perSec * FIRE.tickEvery) / 60, owner: o.owner || null, fire: fires()?.add({ position: [o.x, o.y + 0.05, o.z], kind: 'embers' }) || null };
      pools.push(pool);
      stats.pools++;
      emit('drover:fire', { phase: 'land', frame, owner: o.owner?.id ?? null, x: o.x, y: o.y, z: o.z, r: o.r, until: pool.until, hit: false, field: true });
      return pool;
    },
    addIgnitable(o) {
      const ig = { x: o.x, z: o.z, r: o.r ?? 1.5, kind: o.kind || 'stack', lit: false, from: 0, until: 0, next: 0, burned: false, cfg: null, fire: null, smoke: null, owner: null };
      ignitables.push(ig);
      return ig;
    },
    nearestIgnitable(x, z, within) {
      let best = null;
      let bd = within;
      for (const ig of ignitables) {
        if (ig.lit || ig.burned) continue;
        const d = Math.hypot(ig.x - x, ig.z - z);
        if (d <= bd) {
          bd = d;
          best = ig;
        }
      }
      return best;
    },
    ignite(ig, owner, row, frame) {
      if (!ig || ig.lit || ig.burned) return false;
      const I = row.ignite;
      ig.lit = true;
      ig.from = frame;
      ig.until = frame + I.frames;
      ig.next = frame + FIRE.tickEvery;
      ig.cfg = I;
      ig.owner = owner;
      const gy = groundY(ig.x, ig.z, owner?.actor?.y ?? 0);
      ig.fire = fires()?.add({ position: [ig.x, gy + 0.2, ig.z], kind: 'campfire' }) || null;
      // the smoke: the W-34h cloud (cover for both sides: sight lines through it are cut), stretched to the stack's 6 m
      const st = ctx.combat?.stealth;
      if (st && st.smokeAt) {
        const c = st.smokeAt(ig.x, gy, ig.z, owner, frame);
        if (c) {
          c.r = I.smoke;
          c.until = ig.until;
          ig.smoke = c;
        }
      }
      stats.ignites++;
      emit('drover:fire', { phase: 'ignite', frame, owner: owner?.id ?? null, x: ig.x, z: ig.z, r: I.r, until: ig.until, kind: ig.kind });
      return true;
    },
    step(frame) {
      if (frame === lastFrame) return;
      lastFrame = frame;
      const dt = 1 / 60;
      const H = heroes();
      const resolver = ctx.combat?.resolver || null;
      // --- the flying fires
      for (let i = flying.length - 1; i >= 0; i--) {
        const p = flying[i];
        p.vy -= G * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.t++;
        if (p.mesh) p.mesh.position.set(p.x, p.y, p.z);
        let done = false;
        for (const h of H) {
          if (!h.alive || p.hit) continue;
          const cy = h.actor.y + (h.height ?? 1.8) * 0.5;
          if (Math.hypot(h.actor.x - p.x, h.actor.z - p.z) <= FIRE.hitR + (h.radius ?? 0.35) * 0.5 && Math.abs(p.y - cy) <= (h.height ?? 1.8) * 0.6) {
            const hs = resolver ? resolver.projectileHit(p.owner, p.act, h, p.x, p.y, p.z, frame) : 0;
            if (hs > 0 || p.act.hit) {
              p.hit = true;
              stats.hits++;
              emit('drover:fire', { phase: 'hit', frame, owner: p.owner.id, victim: h.id, x: p.x, y: p.y, z: p.z });
              done = true;
            } else stats.dodged++;
          }
        }
        const gy = groundY(p.x, p.z, p.owner.actor?.y ?? 0);
        if (!done && (p.y <= gy + FIRE.poolY || p.t >= FIRE.maxFlight)) done = true;
        if (done) {
          flying.splice(i, 1);
          if (p.mesh) p.mesh.removeFromParent();
          const y = gy;
          const P = p.row.projectile.pool;
          const pool = { x: p.x, y, z: p.z, r: P.r, until: frame + P.frames, next: frame + FIRE.tickEvery, perTick: (P.perSec * FIRE.tickEvery) / 60, owner: p.owner, fire: fires()?.add({ position: [p.x, y + 0.05, p.z], kind: 'embers' }) || null };
          pools.push(pool);
          stats.pools++;
          emit('drover:fire', { phase: 'land', frame, owner: p.owner.id, x: p.x, y, z: p.z, r: P.r, until: pool.until, hit: p.hit });
        }
      }
      // --- the burning pools
      for (let i = pools.length - 1; i >= 0; i--) {
        const q = pools[i];
        if (frame >= q.until) {
          q.fire?.remove?.();
          pools.splice(i, 1);
          emit('drover:fire', { phase: 'poolEnd', frame, x: q.x, z: q.z });
          continue;
        }
        if (frame < q.next) continue;
        q.next = frame + FIRE.tickEvery;
        for (const h of H) {
          if (!h.alive || Math.hypot(h.actor.x - q.x, h.actor.z - q.z) > q.r) continue;
          dot(h, q.perTick, q.owner, frame, 'pool');
          stats.poolTicks++;
        }
      }
      // --- the burning stacks
      for (const ig of ignitables) {
        if (!ig.lit) continue;
        if (frame >= ig.until) {
          ig.lit = false;
          ig.burned = true;
          ig.fire?.remove?.();
          ig.fire = null;
          emit('drover:fire', { phase: 'stackEnd', frame, x: ig.x, z: ig.z });
          continue;
        }
        if (frame < ig.next) continue;
        ig.next = frame + FIRE.tickEvery;
        for (const h of H) {
          if (!h.alive || Math.hypot(h.actor.x - ig.x, h.actor.z - ig.z) > ig.cfg.r) continue;
          dot(h, (ig.cfg.perSec * FIRE.tickEvery) / 60, ig.owner, frame, 'stack');
          stats.stackTicks++;
        }
      }
      // --- the burning on the heroes
      for (const [h, b] of burns) {
        if (!h.alive || b.ticksLeft <= 0) {
          burns.delete(h);
          emit('drover:fire', { phase: 'burnEnd', frame, victim: h.id });
          continue;
        }
        if (frame < b.next) continue;
        b.next = frame + FIRE.tickEvery;
        b.ticksLeft--;
        dot(h, b.perTick, b.owner, frame, 'burn');
        stats.burnTicks++;
      }
    },
    /** QA: everything out. */
    clear() {
      for (const p of flying) p.mesh?.removeFromParent();
      for (const q of pools) q.fire?.remove?.();
      for (const ig of ignitables) ig.fire?.remove?.();
      flying.length = 0;
      pools.length = 0;
      burns.clear();
    },
  };
  ctx.droverFire = api;
  return api;
}
