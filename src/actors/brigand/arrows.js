// W-13d: the archer's arrows — a small projectile pool per scene (ctx.brigandArrows) and the draw of every bow's
// string and nocked arrow. Pure simulation in step (60 Hz, frame-exact for the replays and the QA), the meshes in two
// instanced draws (arrows + strings, one Lambert material) that exist from the first archer's spawn (the warm-up
// compiles their program; a zero-scaled instance keeps them drawn).
//
//   const A = getArrows(ctx);
//   A.fire({ owner (the archer's fighter), row, x, y, z, vx, vy, vz, gravity, radius, maxFlight, frame }) → arrow
//   A.step(frame, heroes, resolver, phys)      once per step (the brigand AI calls it from the first archer's step)
//   A.bow(enemy, state)                         the archer's string / nocked arrow this frame: state = { draw 0…1, nocked }
//   A.stats { fired, hits, dodged, blocked, stuck, live }   A.list (the live arrows, QA)
//
// A hit: the arrow's segment of this step passes within `radius` + the hero's radius of the hero's axis (between his
// feet and his head): resolver.areaHit(owner, hero, row, …) — the shot's own action is still running (its recovery
// covers the flight), so the hit goes through the combat's normal path: the i-frames of a roll let it pass (the arrow
// flies on), a raised shield from the front blocks it (W-17b), the damage, poise, the hit feel. Into the ground or a
// wall: it sticks for `STUCK_F` frames.
export const ARROW = Object.freeze({ max: 24, stuckFrames: 240, length: 0.72, shaft: 0.009, strings: 16 });

const UP = { x: 0, y: 1, z: 0 };
const P0 = { x: 0, y: 0, z: 0 };
const DIR = { x: 0, y: 0, z: 0 };

export function getArrows(ctx) {
  if (ctx.brigandArrows) return ctx.brigandArrows;
  const list = [];
  const pool = [];
  const stats = { fired: 0, hits: 0, dodged: 0, blocked: 0, stuck: 0, live: 0, missed: 0 };
  const bows = new Map(); // enemy → { draw, nocked }
  let lastStep = -1;
  let meshes = null;

  function makeMeshes() {
    const T = ctx.THREE;
    if (!T || !ctx.scene || meshes) return;
    const mat = new T.MeshLambertMaterial({ color: 0x6b5236 });
    // the arrow: a shaft along −z (0 … −length), a dark iron head, grey fletching at the nock end (+z)
    const shaft = new T.CylinderGeometry(ARROW.shaft, ARROW.shaft, ARROW.length, 5, 1, true);
    shaft.rotateX(Math.PI / 2);
    shaft.translate(0, 0, -ARROW.length / 2);
    const head = new T.ConeGeometry(0.018, 0.07, 5);
    head.rotateX(-Math.PI / 2);
    head.translate(0, 0, -ARROW.length - 0.03);
    const fl = new T.BoxGeometry(0.002, 0.03, 0.1);
    fl.translate(0, 0.012, -0.06);
    const fl2 = fl.clone().rotateZ((2 * Math.PI) / 3);
    const fl3 = fl.clone().rotateZ((-2 * Math.PI) / 3);
    const parts = [shaft, head, fl, fl2, fl3];
    const shades = [[0.42, 0.32, 0.21], [0.16, 0.16, 0.17], [0.62, 0.6, 0.55], [0.62, 0.6, 0.55], [0.62, 0.6, 0.55]];
    const merged = mergeColoured(T, parts, shades);
    mat.vertexColors = true;
    mat.color.set(0xffffff);
    const arrows = new T.InstancedMesh(merged, mat, ARROW.max + 8);
    arrows.name = 'brigand-arrows';
    arrows.frustumCulled = false;
    arrows.castShadow = false;
    arrows.receiveShadow = false;
    const str = new T.CylinderGeometry(0.0022, 0.0022, 1, 3, 1, true);
    str.translate(0, 0.5, 0); // from its origin up +y, length 1 (scaled to the segment)
    const sc = str.attributes.position.count;
    str.setAttribute('color', new T.BufferAttribute(new Float32Array(sc * 3).fill(0.78), 3));
    const strings = new T.InstancedMesh(str, mat, ARROW.strings * 2);
    strings.name = 'brigand-bowstrings';
    strings.frustumCulled = false;
    strings.castShadow = false;
    const zero = new T.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < arrows.count; i++) arrows.setMatrixAt(i, zero);
    for (let i = 0; i < strings.count; i++) strings.setMatrixAt(i, zero);
    ctx.scene.add(arrows, strings);
    const M = new T.Matrix4();
    const Q = new T.Quaternion();
    const V = new T.Vector3();
    const S = new T.Vector3(1, 1, 1);
    const A = new T.Vector3();
    const B = new T.Vector3();
    const C = new T.Vector3();
    const D = new T.Vector3();
    const Z = new T.Vector3(0, 0, -1);
    const Y = new T.Vector3(0, 1, 0);
    meshes = { arrows, strings, mat, zero };
    // the flying / stuck arrows are written in step; the strings and the nocked arrows here (the skeletons are posed)
    strings.onBeforeRender = () => {
      let si = 0;
      let ai = ARROW.max; // the nocked arrows after the flying ones
      for (const [en, st] of bows) {
        if (en.removed || !en.kit || !en.kit.off) continue;
        const meta = en.kit.meta.off || {};
        const nk = meta.nocks;
        if (!nk) continue;
        const bow = en.kit.off;
        bow.updateWorldMatrix(true, false);
        A.set(nk[0][0], nk[0][1], nk[0][2]).applyMatrix4(bow.matrixWorld);
        B.set(nk[1][0], nk[1][1], nk[1][2]).applyMatrix4(bow.matrixWorld);
        // the nock point: at rest the middle of the string; drawn, the right hand
        C.copy(A).add(B).multiplyScalar(0.5);
        const hand = en.character?.sockets?.get('weapon_r');
        if (hand && st.draw > 0) {
          hand.getWorldPosition(D);
          C.lerp(D, Math.min(1, st.draw));
        }
        for (const [p, q] of [[A, C], [C, B]]) {
          if (si >= strings.count) break;
          V.subVectors(q, p);
          const len = V.length();
          Q.setFromUnitVectors(Y, V.normalize());
          S.set(1, len, 1);
          M.compose(p, Q, S);
          strings.setMatrixAt(si++, M);
        }
        if (st.nocked && ai < arrows.count) {
          // the nocked arrow: from the nock point through the bow's grip
          bow.getWorldPosition(D);
          V.subVectors(D, C).normalize();
          Q.setFromUnitVectors(Z, V);
          S.set(1, 1, 1);
          M.compose(C, Q, S);
          arrows.setMatrixAt(ai++, M);
          st.headX = C.x + V.x * (ARROW.length + 0.05);
          st.headY = C.y + V.y * (ARROW.length + 0.05);
          st.headZ = C.z + V.z * (ARROW.length + 0.05);
        }
      }
      for (let i = si; i < strings.count; i++) strings.setMatrixAt(i, meshes.zero);
      for (let i = ai; i < arrows.count; i++) arrows.setMatrixAt(i, meshes.zero);
      strings.instanceMatrix.needsUpdate = true;
      arrows.instanceMatrix.needsUpdate = true;
    };
    meshes.write = () => {
      for (let i = 0; i < ARROW.max; i++) {
        const a = list[i];
        if (!a) {
          arrows.setMatrixAt(i, meshes.zero);
          continue;
        }
        V.set(a.vx, a.vy, a.vz);
        if (a.stuck) V.set(a.dx, a.dy, a.dz);
        Q.setFromUnitVectors(Z, V.normalize());
        // the arrow's origin is its nock: the head leads (the position is the head's)
        A.set(a.x - V.x * ARROW.length, a.y - V.y * ARROW.length, a.z - V.z * ARROW.length);
        S.set(1, 1, 1);
        M.compose(A, Q, S);
        arrows.setMatrixAt(i, M);
      }
      arrows.instanceMatrix.needsUpdate = true;
    };
  }

  /** The distance² between the segment p0 → p1 and the vertical segment (hx, y0 … y1, hz); out.t: the segment param. */
  function segToAxis(a, x1, y1, z1, hx, hy0, hy1, hz) {
    // sample the arrow's short step (≤ 0.5 m) at 6 points: cheap and exact enough for a 0.3 m capsule
    let best = Infinity;
    let bt = 0;
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const x = a.x + (x1 - a.x) * t;
      const y = a.y + (y1 - a.y) * t;
      const z = a.z + (z1 - a.z) * t;
      const dy = y < hy0 ? hy0 - y : y > hy1 ? y - hy1 : 0;
      const d = (x - hx) ** 2 + (z - hz) ** 2 + dy * dy;
      if (d < best) {
        best = d;
        bt = t;
      }
    }
    a.hitT = bt;
    return best;
  }

  const api = {
    list,
    stats,
    bows,
    ensureMeshes: makeMeshes,
    fire(o) {
      makeMeshes();
      let a = pool.pop() || {};
      Object.assign(a, { owner: o.owner, row: o.row, x: o.x, y: o.y, z: o.z, vx: o.vx, vy: o.vy, vz: o.vz, g: o.gravity ?? 3, r: o.radius ?? 0.32, born: o.frame, life: o.maxFlight ?? 90, stuck: false, stuckAt: -1, passed: false, dx: 0, dy: 0, dz: -1, hitT: 0, id: stats.fired });
      if (list.length >= ARROW.max) {
        // the oldest (a stuck one first) gives way
        const i = list.findIndex((x) => x.stuck);
        pool.push(list.splice(i >= 0 ? i : 0, 1)[0]);
      }
      list.push(a);
      stats.fired++;
      stats.live = list.length;
      ctx.bus?.emit('brigand:arrow', { kind: 'fire', id: a.id, frame: o.frame, x: a.x, y: a.y, z: a.z, owner: o.owner?.id });
      return a;
    },
    step(frame, heroes, resolver, phys) {
      if (frame === lastStep) return;
      lastStep = frame;
      for (let i = list.length - 1; i >= 0; i--) {
        const a = list[i];
        if (a.stuck) {
          if (frame - a.stuckAt > ARROW.stuckFrames) {
            list.splice(i, 1);
            pool.push(a);
          }
          continue;
        }
        if (frame - a.born > a.life) {
          stats.missed++;
          list.splice(i, 1);
          pool.push(a);
          ctx.bus?.emit('brigand:arrow', { kind: 'gone', id: a.id, frame });
          continue;
        }
        a.vy -= a.g / 60;
        const x1 = a.x + a.vx / 60;
        const y1 = a.y + a.vy / 60;
        const z1 = a.z + a.vz / 60;
        let done = false;
        // the heroes first (an arrow that passes through a roll flies on)
        for (const h of heroes) {
          if (!h.alive || done) continue;
          const rr = a.r + (h.radius ?? 0.35) * 0.6;
          const d = segToAxis(a, x1, y1, z1, h.actor.x, h.actor.y + 0.1, h.actor.y + (h.height ?? 1.85) - 0.05, h.actor.z);
          if (d > rr * rr) continue;
          if (a.passed) continue;
          const hx = a.x + (x1 - a.x) * a.hitT;
          const hy = a.y + (y1 - a.y) * a.hitT;
          const hz = a.z + (z1 - a.z) * a.hitT;
          const o = a.owner;
          const before = resolver ? resolver.stats?.hits : 0;
          const ok = !!(resolver && resolver.areaHit && o && o.alive && o.act.kind === 'attack' && resolver.areaHit(o, h, a.row, hx, hy, hz, frame));
          void before;
          if (ok) {
            const blocked = h.blockedFrame === frame || (h.act && (h.act.kind === 'blockstun' || h.act.kind === 'guardBreak'));
            if (blocked) stats.blocked++;
            else stats.hits++;
            ctx.bus?.emit('brigand:arrow', { kind: blocked ? 'blocked' : 'hit', id: a.id, frame, x: hx, y: hy, z: hz });
            done = true;
          } else {
            // the roll's i-frames (or a dead archer): the arrow flies on past him
            a.passed = true;
            stats.dodged++;
            ctx.bus?.emit('brigand:arrow', { kind: 'dodged', id: a.id, frame, x: hx, y: hy, z: hz });
          }
        }
        if (done) {
          list.splice(i, 1);
          pool.push(a);
          continue;
        }
        // the ground / a wall: it sticks
        if (phys && phys.raycast) {
          P0.x = a.x;
          P0.y = a.y;
          P0.z = a.z;
          const dx = x1 - a.x;
          const dy = y1 - a.y;
          const dz = z1 - a.z;
          const len = Math.hypot(dx, dy, dz) || 1e-6;
          DIR.x = dx / len;
          DIR.y = dy / len;
          DIR.z = dz / len;
          const hit = phys.raycast(P0, DIR, len);
          if (hit && hit.hit && hit.dist <= len) {
            a.x = P0.x + DIR.x * hit.dist;
            a.y = P0.y + DIR.y * hit.dist;
            a.z = P0.z + DIR.z * hit.dist;
            a.dx = DIR.x;
            a.dy = DIR.y;
            a.dz = DIR.z;
            a.stuck = true;
            a.stuckAt = frame;
            stats.stuck++;
            ctx.bus?.emit('brigand:arrow', { kind: 'stuck', id: a.id, frame, x: a.x, y: a.y, z: a.z });
            continue;
          }
          const g = phys.groundHeight ? phys.groundHeight(x1, y1 + 0.5, z1) : -Infinity;
          if (Number.isFinite(g) && y1 <= g) {
            a.x = x1;
            a.y = g + 0.02;
            a.z = z1;
            a.dx = DIR.x;
            a.dy = DIR.y;
            a.dz = DIR.z;
            a.stuck = true;
            a.stuckAt = frame;
            stats.stuck++;
            ctx.bus?.emit('brigand:arrow', { kind: 'stuck', id: a.id, frame, x: a.x, y: a.y, z: a.z });
            continue;
          }
        }
        a.x = x1;
        a.y = y1;
        a.z = z1;
      }
      stats.live = list.length;
      if (meshes) meshes.write();
    },
    /** The archer's string / nocked arrow state this step. */
    bow(enemy, draw, nocked) {
      makeMeshes();
      let st = bows.get(enemy);
      if (!st) {
        st = { draw: 0, nocked: false, headX: 0, headY: 0, headZ: 0 };
        bows.set(enemy, st);
      }
      st.draw = draw;
      st.nocked = nocked;
      return st;
    },
    forget(enemy) {
      bows.delete(enemy);
      for (const a of list) if (a.owner === enemy.fighter) a.owner = null;
    },
    clear() {
      while (list.length) pool.push(list.pop());
      stats.live = 0;
    },
    dispose() {
      if (meshes) {
        meshes.arrows.removeFromParent();
        meshes.strings.removeFromParent();
      }
      ctx.brigandArrows = null;
    },
  };
  void UP;
  ctx.brigandArrows = api;
  return api;
}

/** Merges geometries (position + normal) into one with a per-part vertex colour. */
function mergeColoured(T, parts, shades) {
  let n = 0;
  let ni = 0;
  const gs = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  gs.forEach((g, k) => {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, ni * 3);
    nrm.set(g.attributes.normal.array, ni * 3);
    for (let i = 0; i < c; i++) col.set(shades[k], (ni + i) * 3);
    ni += c;
  });
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  out.setAttribute('color', new T.BufferAttribute(col, 3));
  return out;
}
