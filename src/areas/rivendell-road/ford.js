// W-52b: the world rules of V07–V09 (TERV-2 7.4 V07–V09, 7.5 RZ-2 / RZ-4; W-69's river rule): the Bruinen is a
// barrier — invisible ACTOR_ONLY walls on both banks where the baked ground meets the surface − 0.25 m (the actors stop;
// the camera, the weapons, the sight pass) — except at the Ford (its stones 0.5 m under the water: wadeable), with
// cross walls at the Ford's north and south edges over the deep bed; a hero who ends up in the deep water anyway (a
// debug jump, an old pile) is put back on the nearer dry bank. Also:
//   fences    data.js FENCES — the old map edge at x 767 (but the descent's gully), the game trail's corridor and the
//             rim of the shoal's 12 m wall (no lethal fall off it), the east bank's camp, the beaches south of the Ford
//   V07 bar   before the set-piece the Road's descent is barred by broken branches (three logs: kit `log_fallen` as the
//             area's own meshes + a wall) — after it the logs lie at the gully's side and the way is free
//   RZ-4      the bank path from the shoal to the Ford: shut (a wall at BANK_PATH.gateY) until the set-piece is over
//   fight     flood.js shuts the trail's foot during the fight (setTrailShut): the Riders bar the way back
//   cloaks    V09's lore card (after the set-piece): the drifting black cloaks on the Ford's stones
// Pure world pieces: no save fields of its own (it reads world.rivendellRoad.flood.done).
//
//   const ford = createFord(ctx, { scene, kit, phys, mapGround, toWorld, hero, road, text, features });
//   ford.step(frame) · ford.sync() (after the set-piece) · ford.setTrailShut(on) · ford.stats · ford.debug() · ford.dispose()
import * as THREE from 'three';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { BANK_PATH, bankRings, BRUINEN, bruinenX, FENCES, FORD_OPEN, FORD_P, LINES_FORD, SHOAL, TRAIL, V07_BAR, WALL } from './data.js';

export { bankRings, FORD_OPEN, WALL };

/** The ACTOR_ONLY triangles of a thin wall from map a to map b (h0 … h1). */
export function wallTris(a, b, h0, h1, half = WALL.half, out = []) {
  const dx = b[0] - a[0];
  const dZ = -(b[1] - a[1]);
  const L = Math.hypot(dx, dZ);
  if (L < 1e-3) return out;
  const ux = dx / L;
  const uz = dZ / L;
  const cx = (a[0] + b[0]) / 2;
  const cz = -(a[1] + b[1]) / 2;
  const t = boxTris(-L / 2 - 0.05, h0, -half, L / 2 + 0.05, h1, half);
  for (let i = 0; i < t.length; i += 3) out.push(cx + t[i] * ux - t[i + 2] * uz, t[i + 1], cz + t[i] * uz + t[i + 2] * ux);
  return out;
}

export function createFord(ctx, o) {
  const { scene, kit, phys, mapGround, toWorld, hero, road, text } = o;
  const hf = hero.fighter;
  const stats = { bankWalls: 0, fences: 0, rescues: 0, hints: 0, barHints: 0 };
  const handles = [];
  const add = (tris, name) => {
    if (!tris.length) return null;
    const h = phys.statics.addTriangles(tris, { cat: CAT.ACTOR_ONLY, name });
    handles.push(h);
    return h;
  };
  const drop = (h) => {
    if (!h) return;
    phys.statics.remove(h);
    const i = handles.indexOf(h);
    if (i >= 0) handles.splice(i, 1);
  };
  const lo = BRUINEN.level - WALL.below;
  const hi = BRUINEN.level + WALL.above;

  // --- the bank walls and the Ford's cross walls ------------------------------------------------------------------
  const rings = bankRings((x, y) => mapGround(x, y));
  {
    const tris = [];
    for (const list of [rings.west, rings.east]) {
      for (let i = 0; i + 1 < list.length; i++) {
        if (!list[i] || !list[i + 1]) continue;
        wallTris(list[i], list[i + 1], lo, hi, WALL.half, tris);
        stats.bankWalls++;
      }
    }
    // the cross walls over the deep bed at the Ford's north and south edges (bank to bank)
    for (const y of [FORD_OPEN.y0 - 0.5, FORD_OPEN.y1 + 0.5]) {
      const i = Math.round((y - 130) / WALL.step);
      const w = rings.west[Math.max(0, Math.min(rings.west.length - 1, i))] || [bruinenX(y) - BRUINEN.half, y];
      const e = rings.east[Math.max(0, Math.min(rings.east.length - 1, i))] || [bruinenX(y) + BRUINEN.half, y];
      wallTris([w[0] - 0.5, y], [e[0] + 0.5, y], lo, hi, WALL.half, tris);
      stats.bankWalls++;
    }
    add(tris, 'ford-bruinen-banks');
  }
  // --- the fences -------------------------------------------------------------------------------------------------
  {
    const tris = [];
    for (const f of FENCES) {
      for (let i = 0; i + 1 < f.pts.length; i++) {
        const a = f.pts[i];
        const b = f.pts[i + 1];
        const h0 = Math.min(mapGround(...a), mapGround(...b)) - 6;
        wallTris(a, b, h0, h0 + 140, WALL.half, tris);
        stats.fences++;
      }
    }
    add(tris, 'ford-fences');
  }

  // --- the V07 bar (broken branches: three logs + a wall) and the RZ-4 gate -----------------------------------------
  const mat = kit.materials.static;
  const group = new THREE.Group();
  group.name = 'ford-pieces';
  scene.add(group);
  function pieceMesh(id) {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(id);
      if (!p) continue;
      const L = p.lods[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
      g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    }
    return null;
  }
  const B = V07_BAR;
  const logs = [0, 1, 2].map((i) => {
    const m = pieceMesh('log_fallen');
    if (m) m.name = `v07-branch-${i}`;
    return m;
  });
  /** Lays the logs: across the gully (barred) or along its south wall (open). */
  function placeLogs(open) {
    logs.forEach((m, i) => {
      if (!m) return;
      const x = B.c[0] + (open ? 3 + i * 4.2 : (i - 1) * 1.1);
      const y = open ? B.c[1] - B.half[1] + 0.9 : B.c[1] + (i - 1) * 4.2;
      const g = mapGround(x, y);
      m.position.set(x, g + (open ? 0.05 : 0.15 + i * 0.25), -y);
      m.rotation.set(0, open ? 0.08 * i : Math.PI / 2 + (i - 1) * 0.35, open ? 0 : (i - 1) * 0.12);
    });
  }
  const done = () => !!road.flood?.done;
  let barWall = null;
  let bankWall = null;
  let trailWall = null;
  function sync() {
    placeLogs(done());
    if (!done() && !barWall) {
      const a = [B.c[0], B.c[1] - B.half[1]];
      const b = [B.c[0], B.c[1] + B.half[1]];
      const g = mapGround(...B.c) - 3;
      barWall = add(wallTris(a, b, g, g + 60, 0.6), 'ford-v07-bar');
    } else if (done() && barWall) {
      drop(barWall);
      barWall = null;
    }
    if (!done() && !bankWall) {
      const y = BANK_PATH.gateY;
      bankWall = add(wallTris([874, y], [SHOAL.waterX + 1, y], -2, 60, 0.4), 'ford-rz4-gate');
    } else if (done() && bankWall) {
      drop(bankWall);
      bankWall = null;
    }
  }
  sync();
  /** flood.js: the trail's foot shut while the Riders fight (TERV-2 10.1 — the hero stays on the shoal and its first 6 m). */
  function setTrailShut(on) {
    if (on && !trailWall) {
      const x = TRAIL.safe6.x0 - 0.3;
      trailWall = add(wallTris([x, TRAIL.safe6.y0 - 1.5], [x, TRAIL.safe6.y1 + 1.5], -2, 80, 0.4), 'ford-trail-shut');
    } else if (!on && trailWall) {
      drop(trailWall);
      trailWall = null;
    }
  }

  // --- the cloaks' lore card (V09, after the set-piece) -------------------------------------------------------------
  o.features?.inters?.push({
    id: 'ford-cloaks', at: FORD_P.cloaks, r: 2.4, prompt: LINES_FORD.cloaksPrompt, when: () => done(),
    use() {
      road.seen.cloaks = true;
      text.story(LINES_FORD.cloaksTitle, LINES_FORD.cloaksBody);
      o.save?.();
    },
  });

  // --- the deep water's rescue and the hints ----------------------------------------------------------------------
  const R = { hintAt: -1e9, barAt: -1e9, trailAt: -1e9, bankAt: -1e9 };
  const inFord = (x, y) => x >= FORD_OPEN.x0 && x <= FORD_OPEN.x1 && y >= FORD_OPEN.y0 && y <= FORD_OPEN.y1;
  function step(frame) {
    if (frame % 6 || !hf.alive) return;
    const x = hero.actor.x;
    const y = -hero.actor.z;
    if (x < 760) return;
    const c = bruinenX(y);
    const d = x - c;
    // in the deep water (debug jumps, an old record): back to the nearer dry bank
    if (Math.abs(d) < BRUINEN.half - 1 && !inFord(x, y) && mapGround(x, y) < BRUINEN.level - 0.6) {
      const i = Math.max(0, Math.min(rings.west.length - 1, Math.round((y - 130) / WALL.step)));
      const p = (d < 0 ? rings.west[i] : rings.east[i]) || [c + Math.sign(d || -1) * (BRUINEN.half + 2), y];
      const w = toWorld(p[0] + Math.sign(d || -1) * 1.6, p[1]);
      hero.teleport(w.X, w.Z, hero.actor.yaw);
      o.snap?.();
      stats.rescues++;
    }
    // the bank: a short hint (once per 25 s)
    if (Math.abs(Math.abs(d) - (BRUINEN.half - 1)) < 2.2 && !inFord(x, y) && frame - R.hintAt > 1500 && Math.abs(y - 302) > 14) {
      R.hintAt = frame;
      stats.hints++;
      text.show('toast', LINES_FORD.deep, { frames: 200 });
    }
    // the V07 bar and the bank path's gate (before the set-piece)
    if (!done()) {
      if (Math.abs(x - B.c[0]) < 6 && Math.abs(y - B.c[1]) < B.half[1] + 2 && frame - R.barAt > 1200) {
        R.barAt = frame;
        stats.barHints++;
        text.show('toast', LINES_FORD.v07Bar, { frames: 360 });
      }
      if (Math.abs(y - BANK_PATH.gateY) < 3 && x > 874 && x < SHOAL.waterX && frame - R.bankAt > 1200) {
        R.bankAt = frame;
        text.show('toast', LINES_FORD.bankShut, { frames: 240 });
      }
    }
    if (trailWall && x < TRAIL.safe6.x0 + 1.2 && x > TRAIL.safe6.x0 - 3 && Math.abs(y - 449) < 4 && frame - R.trailAt > 900) {
      R.trailAt = frame;
      text.show('toast', LINES_FORD.trailBack, { frames: 220 });
    }
  }

  return {
    stats,
    rings,
    logs,
    sync,
    setTrailShut,
    step,
    debug: () => ({ bankWalls: stats.bankWalls, fences: stats.fences, bar: !!barWall, bank: !!bankWall, trail: !!trailWall, rescues: stats.rescues }),
    dispose() {
      for (const h of handles.splice(0)) phys.statics.remove(h);
      scene.remove(group);
      for (const m of logs) m?.geometry.dispose();
    },
  };
}
