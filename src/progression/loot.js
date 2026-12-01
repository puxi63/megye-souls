// The ground items of a page (K-24, K-20; W-19b): drops from the remains of the killed enemies, each marked with the
// loot glint (src/render/glint.js), picked up with E / Y within LOOT.pickup m (through progression.js nearby()),
// gone after LOOT.lifeS s, on a rest / "Újra", or pushed out by a newer one past LOOT.cap. Ground items are not saved:
// a reload is a rest at the last fire, where they would be gone anyway.
//
//   const loot = createLoot(ctx, { glints })
//   loot.schedule(drops, actor, frame)   the roll of a kill (state.js rollDrops) → items LOOT.spawnDelay frames later
//   loot.step(frame) · loot.nearest(x, y, z) · loot.take(item) · loot.clear() · loot.onGround() → { id: n }
//
// W-20c's placed world loot can use the same glints (createGlints) with its own list; this module is only the
// short-lived drops.
import { LOOT } from '../data/drops.js';

export function createLoot(ctx, { glints, viewer = null }) {
  const items = []; //   live: { uid, id, n, kind, x, y, z, born, glint }
  const queue = []; //   scheduled: { at, drops, actor, x, y, z }
  const stats = { spawned: 0, taken: 0, expired: 0, pushedOut: 0 };
  let seq = 0;
  let frameNow = 0;

  const groundAt = (x, y, z) => {
    const g = ctx.phys?.groundHeight ? ctx.phys.groundHeight(x, y + 0.5, z) : NaN;
    return Number.isFinite(g) && Math.abs(g - y) < 2 ? g : y;
  };

  function drop(it) {
    glints.remove(it.glint);
    items.splice(items.indexOf(it), 1);
  }

  function spawn(q) {
    // the remains: where the body lies now (it fell during the delay); else the death point
    const a = q.actor;
    const cx = a && Number.isFinite(a.x) ? a.x : q.x;
    const cy = a && Number.isFinite(a.y) ? a.y : q.y;
    const cz = a && Number.isFinite(a.z) ? a.z : q.z;
    const n = q.drops.length;
    for (let i = 0; i < n; i++) {
      const d = q.drops[i];
      // several items of one kill on a small ring around the remains (deterministic angles)
      const ang = (i / Math.max(1, n)) * Math.PI * 2 + 0.7;
      const r = n > 1 ? LOOT.spread : 0;
      const x = cx + Math.cos(ang) * r;
      const z = cz + Math.sin(ang) * r;
      const y = groundAt(x, cy, z);
      while (items.length >= LOOT.cap) {
        stats.pushedOut++;
        drop(items[0]);
      }
      const it = { uid: `loot-${++seq}`, id: d.id, n: d.n, kind: d.kind, tier: d.tier, x, y, z, born: frameNow, glint: -1 };
      it.glint = glints.add(x, y, z, { phase: (seq * 0.37) % 1 });
      items.push(it);
      stats.spawned++;
      ctx.bus?.emit('progression:lootDropped', { uid: it.uid, id: it.id, n: it.n, x, y, z, frame: frameNow });
    }
  }

  return {
    items,
    stats,
    /** A kill's drops appear at the remains after LOOT.spawnDelay frames. */
    schedule(drops, actor, frame) {
      if (!drops?.length) return;
      queue.push({ at: frame + LOOT.spawnDelay, drops, actor, x: actor?.x ?? 0, y: actor?.y ?? 0, z: actor?.z ?? 0 });
    },
    /** { [id]: n } of what lies on the ground or is about to (the drop budget and the unique gear count them). */
    onGround() {
      const out = {};
      for (const it of items) out[it.id] = (out[it.id] ?? 0) + it.n;
      for (const q of queue) for (const d of q.drops) out[d.id] = (out[d.id] ?? 0) + d.n;
      return out;
    },
    step(frame) {
      frameNow = frame;
      for (let i = 0; i < queue.length; ) {
        if (frame >= queue[i].at) spawn(queue.splice(i, 1)[0]);
        else i++;
      }
      const life = LOOT.lifeS * 60;
      for (let i = items.length - 1; i >= 0; i--) {
        if (frame - items[i].born >= life) {
          stats.expired++;
          drop(items[i]);
        }
      }
    },
    /** The nearest item within the pickup radius (and 1.5 m of height), or null. */
    nearest(x, y, z) {
      let best = null;
      let bd = LOOT.pickup;
      for (const it of items) {
        const d = Math.hypot(it.x - x, it.z - z);
        if (d <= bd && Math.abs(it.y - y) < 1.5) {
          bd = d;
          best = it;
        }
      }
      return best;
    },
    /** Removes a picked-up item (its glint goes with it). */
    take(it) {
      if (!items.includes(it)) return false;
      drop(it);
      stats.taken++;
      return true;
    },
    /** A rest / "Újra": every ground item and every pending drop is gone. */
    clear() {
      queue.length = 0;
      for (const it of items) glints.remove(it.glint);
      items.length = 0;
    },
    render(t) {
      glints.update(t, viewer ? viewer() : null);
    },
  };
}
