// W-41b: the lasso drover's noose (TERV-2b 4.3 Ú-7 #2 / #3). The row `drover-lasso.lasso` has no blade: at its S the
// noose is cast at the hero (≤ reach m, a free line of sight); a hero in his roll's i-frames slips it (combat
// isInvulnerable) — it cannot be parried or blocked. A CAUGHT hero (`catch.frames` f):
//   - has no control (fighter.controlLock — the farm dogs' escort uses the same lock) and is jolted (a medium stagger);
//   - is dragged towards the drover at `catch.pull` m/s (a one-frame knockback each step, stops 1.4 m from it);
//   - shakes it off by pressing: every press of roll / light / heavy −`catch.mash` f; with a dagger in the hand a light
//     press is a cut, −`catch.knife` f;
//   - a companion of the band (≤ 5 m) is forced into its quickest row as soon as it reaches him: the "rántás-ütés"
//     (#3; once per catch).
// The caught hold ends early when the drover is hit out of it (flinch, stance break, critical) or dies. One lasso per
// band at a time: the band's `lassoReadyAt` (the row's `catch.cooldown`).
//
//   const L = getLasso(ctx);   L.cast(enemy, row, frame) → 'caught' | 'rolled' | 'far' | 'blocked' | 'none'
//   L.step(frame)   (the lasso AI calls it; once per frame)   L.caught(hero) → the hold or null   L.stats
// Events: 'drover:lasso' { phase: 'spin' | 'cast' | 'caught' | 'miss' | 'press' | 'free', … } — the proto shows the
// glyph hint on 'caught'. The rope: a line from the drover's left hand (whirled noose: a loop over the head during the
// startup) — three.js on demand, two shared line objects per drover.
import { isInvulnerable, startStagger } from '../../combat/actions.js';

const P0 = { x: 0, y: 0, z: 0 };
const P1 = { x: 0, y: 0, z: 0 };
const WARM = Object.freeze({ id: 'warm' });
export const LASSO = Object.freeze({ standoff: 1.4, yankWithin: 5, stagger: 'medium' });

export function getLasso(ctx) {
  if (ctx.droverLasso) return ctx.droverLasso;
  const bus = ctx.bus || null;
  const emit = (t, e) => bus?.emit(t, e);
  const holds = new Map(); // hero fighter → { owner (enemy), row, from, until, presses, cut, locked }
  const stats = { casts: 0, caught: 0, rolled: 0, far: 0, blocked: 0, presses: 0, freedEarly: 0, yanks: 0, pulled: 0 };
  let lastFrame = -1;
  let THREE = null;
  const ropes = new Map(); // enemy → { line, loop }
  import('three').then((m) => {
    THREE = m;
    // a parked rope far below the world: the programs compile with the scene's warm-up, not at the first cast
    const w = ropeOf(WARM);
    if (w) {
      w.line.position.set(0, -1000, 0);
      w.line.visible = true;
      w.loop.position.set(0, -1000, 0);
      w.loop.visible = true;
    }
  }).catch(() => {});

  function handOf(enemy, out) {
    const s = enemy.character?.sockets?.get('weapon_l');
    if (s && THREE) {
      const v = new THREE.Vector3();
      s.getWorldPosition(v);
      out.x = v.x;
      out.y = v.y;
      out.z = v.z;
      return out;
    }
    const f = enemy.fighter;
    out.x = f.actor.x + Math.cos(f.actor.yaw) * 0.25;
    out.y = f.actor.y + 1.3;
    out.z = f.actor.z - Math.sin(f.actor.yaw) * 0.25;
    return out;
  }
  function ropeOf(enemy) {
    let r = ropes.get(enemy);
    if (r || !THREE || !ctx.scene) return r || null;
    const mat = new THREE.LineBasicMaterial({ color: 0x9a8662 });
    // the taut rope: a thin cylinder (a 1-px line is lost at the 3/4 camera's distance), unit length along +y
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xb8a27a }));
    const n = 18;
    const loop = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), mat);
    line.frustumCulled = false;
    loop.frustumCulled = false;
    line.visible = false;
    loop.visible = false;
    line.name = 'drover-lasso-rope';
    loop.name = 'drover-lasso-noose';
    ctx.scene.add(line, loop);
    r = { line, loop, n, up: new THREE.Vector3(0, 1, 0), dir: new THREE.Vector3() };
    ropes.set(enemy, r);
    return r;
  }
  function setLine(r, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const L = Math.hypot(dx, dy, dz) || 1e-3;
    r.line.position.set(a.x, a.y, a.z);
    r.dir.set(dx / L, dy / L, dz / L);
    r.line.quaternion.setFromUnitVectors(r.up, r.dir);
    r.line.scale.set(1, L, 1);
    r.line.visible = true;
  }
  function setLoop(r, c, rad, phase) {
    const p = r.loop.geometry.attributes.position;
    for (let i = 0; i < r.n; i++) {
      const a = (i / r.n) * Math.PI * 2 + phase;
      p.setXYZ(i, c.x + Math.cos(a) * rad, c.y + Math.sin(a * 2) * 0.04, c.z + Math.sin(a) * rad);
    }
    p.needsUpdate = true;
    r.loop.visible = true;
  }

  function release(h, frame, why) {
    const H = holds.get(h);
    if (!H) return;
    holds.delete(h);
    if (H.locked) h.controlLock = false;
    h.knock.f = h.knock.frames;
    if (why !== 'time') stats.freedEarly++;
    const r = ropes.get(H.owner);
    if (r) r.line.visible = false;
    emit('drover:lasso', { phase: 'free', frame, id: H.owner.id, hero: h.id, why, held: frame - H.from });
  }

  /** The quickest blow of a companion that reaches the hero (the yank strike, #3: it must land while he is held). */
  function yank(owner, h, frame) {
    const band = owner.brain?.band;
    if (!band) return null;
    let best = null;
    let bd = LASSO.yankWithin;
    for (const m of band.members) {
      if (m === owner || !m.fighter.alive || !m.brain?.force) continue;
      const d = Math.hypot(m.fighter.actor.x - h.actor.x, m.fighter.actor.z - h.actor.z);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    if (!best || !best.fighter || best.fighter.act.kind !== 'idle') return null;
    let name = null;
    let quick = Infinity;
    for (const [k, r] of Object.entries(best.def.attacks || {})) {
      if (r.noHit || r.weight === 0 || r.ranged || r.arrow) continue;
      if (r.dmg > 0 && (r.reach ?? 2) + 0.6 >= bd && r.S < quick) {
        quick = r.S;
        name = k;
      }
    }
    if (!name) return null;
    best.brain.force(name);
    stats.yanks++;
    emit('drover:lasso', { phase: 'yank', frame, id: owner.id, by: best.id, row: name });
    return best;
  }

  const api = {
    stats,
    holds,
    caught: (h) => holds.get(h) || null,
    /** The noose leaves the hand (the row's S): caught, rolled through, out of reach / sight. */
    cast(owner, row, frame) {
      stats.casts++;
      const f = owner.fighter;
      const C = row.catch;
      let best = null;
      let bd = Infinity;
      for (const h of ctx.combat?.players || []) {
        if (!h.alive) continue;
        const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      const h = best;
      let res = 'none';
      if (!h) res = 'none';
      else if (bd > row.reach + (h.radius ?? 0.35)) res = 'far';
      else {
        const ph = ctx.phys;
        P0.x = f.actor.x;
        P0.y = f.actor.y + 1.3;
        P0.z = f.actor.z;
        P1.x = h.actor.x;
        P1.y = h.actor.y + 1.1;
        P1.z = h.actor.z;
        if (ph && ph.lineOfSight && !ph.lineOfSight(P0, P1)) res = 'blocked';
        else if (isInvulnerable(h) || holds.has(h)) res = 'rolled';
        else res = 'caught';
      }
      emit('drover:lasso', { phase: 'cast', frame, id: owner.id, hero: h?.id ?? null, result: res, dist: bd });
      if (res !== 'caught') {
        stats[res === 'rolled' ? 'rolled' : res === 'far' ? 'far' : 'blocked']++;
        emit('drover:lasso', { phase: 'miss', frame, id: owner.id, result: res });
        return res;
      }
      const locked = !h.controlLock;
      if (locked) h.controlLock = true;
      startStagger(h, LASSO.stagger, frame);
      holds.set(h, { owner, row, from: frame, until: frame + C.frames, presses: 0, cut: 0, locked, yanked: null });
      stats.caught++;
      emit('drover:lasso', { phase: 'caught', frame, id: owner.id, hero: h.id, until: frame + C.frames });
      return res;
    },
    /** The startup's whirl (the rope over the head) — the AI calls it while the lasso row winds up. */
    spin(owner, t, S) {
      const r = ropeOf(owner);
      if (!r) return;
      handOf(owner, P0);
      P0.y += 0.35;
      setLoop(r, P0, 0.42, (t / Math.max(1, S)) * Math.PI * 4);
    },
    hideLoop(owner) {
      const r = ropes.get(owner);
      if (r) r.loop.visible = false;
    },
    step(frame) {
      if (frame === lastFrame) return;
      lastFrame = frame;
      for (const [h, H] of holds) {
        const o = H.owner.fighter;
        const k = o.act.kind;
        if (!h.alive) {
          release(h, frame, 'dead');
          continue;
        }
        if (!o.alive || k === 'flinch' || k === 'broken' || k === 'critted' || k === 'knockdown' || k === 'dead') {
          release(h, frame, 'owner');
          continue;
        }
        // the presses: roll / light / heavy −mash f; a dagger's light is a cut (−knife f)
        const it = ctx.combat?.getIntent ? ctx.combat.getIntent(h.player) : null;
        const b = it?.btn || null;
        if (b) {
          const dagger = h.main?.class === 'dagger';
          let off = 0;
          if (b.light?.pressed) off += dagger ? H.row.catch.knife : H.row.catch.mash;
          if (b.roll?.pressed) off += H.row.catch.mash;
          if (b.heavy?.pressed) off += H.row.catch.mash;
          if (off > 0) {
            H.presses++;
            if (dagger && b.light?.pressed) H.cut++;
            H.until -= off;
            stats.presses++;
            emit('drover:lasso', { phase: 'press', frame, id: H.owner.id, hero: h.id, left: H.until - frame, cut: dagger && !!b.light?.pressed });
          }
        }
        if (frame >= H.until) {
          release(h, frame, H.presses ? 'shaken' : 'time');
          continue;
        }
        // #3: the first companion that reaches him strikes (once per catch)
        if (!H.yanked) H.yanked = yank(H.owner, h, frame);
        // the drag: towards the drover, stopping at the standoff
        const dx = o.actor.x - h.actor.x;
        const dz = o.actor.z - h.actor.z;
        const d = Math.hypot(dx, dz);
        if (d > LASSO.standoff) {
          h.knock.dx = dx / d;
          h.knock.dz = dz / d;
          h.knock.dist = Math.min(H.row.catch.pull / 60, d - LASSO.standoff);
          h.knock.frames = 1;
          h.knock.f = 0;
          stats.pulled += h.knock.dist;
        }
        const r = ropeOf(H.owner);
        if (r) {
          handOf(H.owner, P0);
          P1.x = h.actor.x;
          P1.y = h.actor.y + (h.height ?? 1.8) * 0.55;
          P1.z = h.actor.z;
          setLine(r, P0, P1);
        }
      }
    },
    /** QA: free everyone. */
    clear(frame = 0) {
      for (const h of [...holds.keys()]) release(h, frame, 'clear');
    },
  };
  ctx.droverLasso = api;
  return api;
}
