// W-51c: the burning tree (TERV-2b 4.3 Ú-23 #2 "fenyő-gyújtás": a pine within 8 m, 40 f, then 15 s of a burning tree —
// a 3 m fire circle 30 / s, branches falling: every 2 s one MARKED 1 m circle) [kánon: The Hobbit ch. 6, the goblins
// light fires under the trees]. The torch orc lights it (src/actors/orc/tactics.js); an area registers its pines.
//
//   const trees = getBurningTrees(ctx)        one per scene (ctx.burningTrees)
//   trees.add({ x, z, h, r, kind, id })       a tree that may burn (kind 'pine'); → the tree record
//   ctx.treeSource(x, z, within) → [{ x, z, h, id }]   optional: an area's own lookup (its kit-placed pines) — the
//                                             trees it returns are added on first sight (by id)
//   trees.nearest(x, z, within)               the nearest unburned pine
//   trees.ignite(tree, owner, cfg, frame)     cfg = the row's `ignite` { frames, r, perSec, branchEvery }
//   trees.step(frame)                         once per frame (the W-51c orcs call it; an area should too — a tree burns on
//                                             after its torch man died); it also steps the drovers' fire (the ground circle)
//   trees.stats · trees.trees · trees.marks (QA) · trees.clear()
//
// The fire circle at the foot is the drovers' burning field (src/actors/drover/fire.js `field`: the hero's fire
// absorption and difficulty, damage over time, no hitstop); the crown gets a 'campfire' fire of src/fx/fire.js up in the
// branches (its light: the burning tree lights the glade). A FALLING BRANCH: a ring on the ground (an orange 1 m circle)
// `branchWarn` frames before it lands (≥ 20 f: TERV-2b D-21 fairness), aimed at the hero when he stands under the
// crown (else a random spot under it); it hits through the combat's projectileHit (a roll's i-frames dodge it, a shield
// takes it). After the fire the tree is burned (it never burns again). Events: 'tree:fire' { phase: 'ignite' | 'mark' |
// 'branch' | 'out', frame, id, x, z, … }.
import { getDroverFire } from '../actors/drover/fire.js';

/** Numbers (frames at 60 Hz, metres) [B]: the branch's damage and its warning are ours (TERV: "jelölt 1 m-es kör"). */
export const TREE_FIRE = Object.freeze({
  branchWarn: 40, //   the ring shows this long before the branch lands
  branchR: 1.0, //     the marked circle
  branchReach: 2.6, // under the crown: a mark lands within this of the trunk
  crown: 0.62, //      the crown fire's height (× the tree's height)
  maxMarks: 6,
  // the falling branch's blow (its own row through projectileHit)
  branch: Object.freeze({
    S: 0, A: 1, R: 0, dmg: 40, poise: 25, staminaDmg: 20, reach: 1, track: 8, parry: false, signal: 0, cls: 'fast', tele: 'fast',
    type: 'fire', step: 0, blade: 0, weight: 0, trail: false,
  }),
});

export function getBurningTrees(ctx) {
  if (ctx.burningTrees) return ctx.burningTrees;
  const bus = ctx.bus || null;
  const trees = [];
  const byId = new Map();
  const marks = [];
  const stats = { ignites: 0, marks: 0, branches: 0, branchHits: 0, branchDodged: 0, out: 0 };
  let last = -1;
  let seed = 0x5eed1234;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // the rings: pooled meshes, made once three is in (parked far below the world: their program compiles with the
  // scene's warm-up, not at the first fall)
  let THREE = null;
  let ringGeo = null;
  let ringMat = null;
  const pool = [];
  import('three').then((m) => {
    THREE = m;
    for (let i = 0; i < TREE_FIRE.maxMarks; i++) pool.push(ringOf());
  }).catch(() => {});
  function ringOf() {
    if (!THREE || !ctx.scene) return null;
    if (!ringGeo) {
      ringGeo = new THREE.RingGeometry(TREE_FIRE.branchR * 0.82, TREE_FIRE.branchR, 28).rotateX(-Math.PI / 2);
      ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a2a).multiplyScalar(2.2), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    }
    const m = new THREE.Mesh(ringGeo, ringMat);
    m.name = 'burning-tree-mark';
    m.position.set(0, -1000, 0);
    m.frustumCulled = false;
    ctx.scene.add(m);
    return m;
  }
  const fires = () => ctx.atmos?.fires || null;
  const heroes = () => ctx.combat?.players || [];
  const groundY = (x, z, y0 = 0) => {
    const hf = ctx.phys?.terrain || null;
    const h = hf && hf.heightAt ? hf.heightAt(x, z) : null;
    return typeof h === 'number' && Number.isFinite(h) ? h : y0;
  };
  const emit = (e) => bus?.emit('tree:fire', e);

  function add(o) {
    const id = o.id ?? `tree-${trees.length}`;
    if (byId.has(id)) return byId.get(id);
    const t = { id, x: o.x, z: o.z, h: o.h ?? 8, r: o.r ?? 2.2, kind: o.kind || 'pine', lit: false, burned: false, from: 0, until: 0, nextBranch: 0, cfg: null, owner: null, crown: null, field: null };
    trees.push(t);
    byId.set(id, t);
    return t;
  }

  const api = {
    trees,
    marks,
    stats,
    add,
    nearest(x, z, within) {
      if (typeof ctx.treeSource === 'function') {
        for (const s of ctx.treeSource(x, z, within) || []) add({ ...s, kind: s.kind || 'pine' });
      }
      let best = null;
      let bd = within;
      for (const t of trees) {
        if (t.lit || t.burned || t.kind !== 'pine') continue;
        const d = Math.hypot(t.x - x, t.z - z);
        if (d <= bd) {
          bd = d;
          best = t;
        }
      }
      return best;
    },
    ignite(t, owner, cfg, frame) {
      if (!t || t.lit || t.burned) return false;
      t.lit = true;
      t.from = frame;
      t.until = frame + cfg.frames;
      t.cfg = cfg;
      t.owner = owner || null;
      t.nextBranch = frame + cfg.branchEvery;
      const gy = groundY(t.x, t.z, owner?.actor?.y ?? 0);
      try {
        t.crown = fires()?.add({ position: [t.x, gy + t.h * TREE_FIRE.crown, t.z], kind: 'campfire', size: 1.6 }) || null;
      } catch {
        t.crown = null; // (the scene's fire budget is full: the circle still burns)
      }
      try {
        t.field = getDroverFire(ctx).field({ x: t.x, y: gy, z: t.z, r: cfg.r, frames: cfg.frames, perSec: cfg.perSec, owner: owner || null }, frame);
      } catch {
        t.field = null;
      }
      stats.ignites++;
      emit({ phase: 'ignite', frame, id: t.id, x: t.x, z: t.z, r: cfg.r, until: t.until });
      return true;
    },
    step(frame) {
      if (frame === last) return;
      last = frame;
      getDroverFire(ctx).step(frame);
      const H = heroes();
      for (const t of trees) {
        if (!t.lit) continue;
        if (frame >= t.until) {
          t.lit = false;
          t.burned = true;
          t.crown?.remove?.();
          t.crown = null;
          stats.out++;
          emit({ phase: 'out', frame, id: t.id, x: t.x, z: t.z });
          continue;
        }
        // a branch: marked now, landing after the warning (none in the fire's last warning stretch)
        if (frame >= t.nextBranch && frame + TREE_FIRE.branchWarn < t.until) {
          t.nextBranch = frame + t.cfg.branchEvery;
          let mx = t.x;
          let mz = t.z;
          const under = H.find((h) => h.alive && Math.hypot(h.actor.x - t.x, h.actor.z - t.z) <= TREE_FIRE.branchReach + 1.0);
          if (under) {
            const dx = under.actor.x - t.x;
            const dz = under.actor.z - t.z;
            const d = Math.hypot(dx, dz);
            const k = d > TREE_FIRE.branchReach ? TREE_FIRE.branchReach / d : 1;
            mx = t.x + dx * k;
            mz = t.z + dz * k;
          } else {
            const a = rnd() * Math.PI * 2;
            const r = 0.6 + rnd() * (TREE_FIRE.branchReach - 0.6);
            mx = t.x + Math.sin(a) * r;
            mz = t.z + Math.cos(a) * r;
          }
          const my = groundY(mx, mz, 0);
          const mesh = pool.pop() || ringOf();
          if (mesh) mesh.position.set(mx, my + 0.06, mz);
          marks.push({ tree: t, x: mx, y: my, z: mz, from: frame, land: frame + TREE_FIRE.branchWarn, mesh });
          stats.marks++;
          emit({ phase: 'mark', frame, id: t.id, x: mx, z: mz, land: frame + TREE_FIRE.branchWarn });
        }
      }
      // the marks: the ring pulses; the branch lands
      const resolver = ctx.combat?.resolver || null;
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i];
        if (m.mesh) m.mesh.scale.setScalar(0.85 + 0.15 * Math.sin((frame - m.from) * 0.5));
        if (frame < m.land) continue;
        marks.splice(i, 1);
        if (m.mesh) {
          m.mesh.position.set(0, -1000, 0);
          pool.push(m.mesh);
        }
        stats.branches++;
        let hit = 0;
        const owner = m.tree.owner;
        for (const h of H) {
          if (!h.alive || Math.hypot(h.actor.x - m.x, h.actor.z - m.z) > TREE_FIRE.branchR + (h.radius ?? 0.35) * 0.5) continue;
          if (!resolver || !owner) continue;
          const act = { kind: 'attack', name: 'treeBranch', row: TREE_FIRE.branch, weapon: null, hand: 'main', projectile: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 };
          const hs = resolver.projectileHit(owner, act, h, h.actor.x, h.actor.y + 1.2, h.actor.z, frame);
          if (hs > 0 || act.hit) {
            hit++;
            stats.branchHits++;
          } else stats.branchDodged++;
        }
        emit({ phase: 'branch', frame, id: m.tree.id, x: m.x, z: m.z, hits: hit, warned: m.land - m.from });
        const p = ctx.feel?.particles;
        if (p) {
          p.now = frame + 1;
          p.burst('spark', m.x, m.y + 0.2, m.z, 0, 0.6, 0, 0);
        }
      }
    },
    clear() {
      for (const t of trees) {
        t.crown?.remove?.();
        t.crown = null;
        t.lit = false;
      }
      for (const m of marks) if (m.mesh) m.mesh.position.set(0, -1000, 0);
      marks.length = 0;
    },
  };
  ctx.burningTrees = api;
  return api;
}
