// W-21e — guidance and secret hints of the Barrow-downs (K-45, K-47). A scene module of area.js (like field.js), not a
// system. Nothing here is a compass, a map or a marker on the HUD (K-45: no compass bar, no minimap):
//
//   objective   the "Jelenlegi cél" line from the progression flags (objectiveOf — a pure function, node QA runs it):
//               Tűz-2 → the great barrow → the dawn fire → the road gate → back to Bombadil Toma → free roaming. Shown
//               for a while on the HUD (top left, under the bars) when it changes, after a rest and a respawn; always in
//               the pause menu and the rest menu (ctx.guidance.objectiveLine()).
//   fire rays   standing at (or resting by) a lit fire, golden sparks and motes leave the flame and drift towards the next
//               objective — along the known route (area.json route.*), not through the hill (Elden Ring grace style).
//   waymarks    ranger cairns with a burning tar-pot on a stake along the routes Tűz-1 → Tűz-2 → the great barrow and at
//               the road gate [értelmezés: the rangers keep the old track marked]: seen by day as pale-topped cairns, by
//               night and in the mist as small flames.
//   hints       (K-47, never the solution): ranger scratch marks (kósza-rovás) near T-1, T-2, T-3 with a short story card
//               (features.js reads HINT_MARKS like the field cards); dust trickling from T-1's loose slab; a draught of
//               mist drawn into T-3's buried crawl with a low whistle (an existing sound id); crows circling over the
//               three hidden K-20 spots until their loot is taken.
//
//   const g = createGuidance(ctx, { area, prog, hero, scene, mapGround, phys, hud: true });
//   g.step(frame) (scene step) · g.render() (scene render) · g.objective() · g.objectiveLine() · g.stats · g.dispose()
//   W-63: ctx.mainObjective() → { id, x, z, label } (world) the current objective for a MAP marker (src/ui/map.js, on
//   pages with a baked map; the slice's in-game HUD stays K-45: no compass, no marker)
//
// Cost: the cairns, stakes and mark stones merged per 150 m map cell (vertex colours, the crow material's program;
// only cells within 240 m of the camera, frustum culled, no shadow casting — 1–3 draws in view), ONE instanced mesh
// for the circling crows (only near), ONE particle pool (the shared fx program) — ≤ 5 draws, 0 new shader programs
// (all made before the warm-up). No three.js light. Real-time animation only for the crows; the particles are stamped
// with the simulation frame.
// W-21f (perf, NOTES-W21f-utmutatas-perf.md): one small collider per cairn (the merged map-wide one made every ray and
// shapecast of the slice walk its BVH); the guidance's own particle pool uploads only the slots written since the last
// frame (guidance-fx.js, the same program); the waymark flames have a distance LOD (full flicker within FLAME.near m,
// beyond it a rare soft glow, only in front of the camera); no per-frame iterator / string allocation in the fire
// lookup.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getSfx } from '../../audio/sfx.js';
import { OBJECTIVE_TEXT } from '../../data/strings.hu.js';
import { SHAPE } from '../../fx/particles.js';
import { CAT } from '../../phys/math.js';
import { CROW_SPOTS, guidePoint, HINT_MARKS, mainObjectiveOf, objectiveOf, WAYMARK_EXTRA, WAYMARK_RUNS } from './guidance-data.js';
import { createGuideParticles } from './guidance-fx.js';

export { CROW_SPOTS, guidePoint, HINT_MARKS, mainObjectiveOf, objectiveOf, OBJECTIVES } from './guidance-data.js';

/** Tuning (frames are simulation steps at 60 Hz). */
const RAYS = Object.freeze({ near: 9, every: 3, moteEvery: 16, speed: 2.0, life: 300 });
/** near: the full flicker; near … far: one soft glow every `glowEvery` flame ticks, only in front of the camera. */
const FLAME = Object.freeze({ every: 5, near: 60, far: 170, glowEvery: 4 });
const DRAFT = Object.freeze({ near: 16, every: 9, soundEveryS: 7, soundNear: 13 });
const DUST = Object.freeze({ near: 10, every: 50 });
const HUD_FRAMES = 60 * 10;
/** The waymark meshes: one per CELL × CELL m map cell, drawn only within FAR m of the camera. */
const CELL = 150;
const FAR = 240;

// ------------------------------------------------------------------------------------------------- geometry

/** A tiny deterministic generator (the scene's look must not depend on the gameplay rng). */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
/** Paints a geometry with one colour (± a little per vertex) → its own `color` attribute. */
function paint(g, rgb, jitter, R) {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  const j = R ? (R() - 0.5) * jitter : 0;
  for (let i = 0; i < n; i++) {
    c[i * 3] = rgb[0] * (1 + j);
    c[i * 3 + 1] = rgb[1] * (1 + j);
    c[i * 3 + 2] = rgb[2] * (1 + j);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}
const STONE = [0.36, 0.35, 0.32];
const CHALK = [0.78, 0.76, 0.7];
const WOOD = [0.2, 0.14, 0.09];
const IRON = [0.09, 0.085, 0.08];
const SCRATCH = [0.86, 0.84, 0.76];

/** A ranger cairn (0.9 m) with a stake and a tar-pot at its top: geometries placed at (X, Y, Z), the flame point. */
function cairnParts(X, Y, Z, R) {
  const out = [];
  const rings = [[5, 0.42, 0.24], [4, 0.3, 0.2], [2, 0.16, 0.17]];
  let y = 0.12;
  rings.forEach(([n, rad, sz], k) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.7 + R() * 0.4;
      const g = new THREE.DodecahedronGeometry(sz * (0.85 + R() * 0.3), 0);
      g.scale(1, 0.7, 1);
      g.rotateY(R() * 6);
      g.translate(X + Math.cos(a) * rad, Y + y, Z + Math.sin(a) * rad);
      out.push(paint(g, STONE, 0.25, R));
    }
    y += sz * 1.15;
  });
  const top = new THREE.DodecahedronGeometry(0.15, 0);
  top.scale(1, 0.8, 1);
  top.translate(X, Y + y + 0.02, Z);
  out.push(paint(top, CHALK, 0.1, R)); // the pale top stone: the day mark
  const stake = new THREE.CylinderGeometry(0.035, 0.045, 1.95, 5);
  stake.translate(X + 0.16, Y + 0.97, Z + 0.08);
  out.push(paint(stake, WOOD, 0.2, R));
  const pot = new THREE.CylinderGeometry(0.11, 0.07, 0.16, 6, 1, true);
  pot.translate(X + 0.16, Y + 2.0, Z + 0.08);
  out.push(paint(pot, IRON, 0.1, R));
  return { parts: out, flame: [X + 0.16, Y + 2.1, Z + 0.08], top: Y + y };
}

/** A small mark stone (0.7 m) with pale scratch lines on its face towards (fx, fz). */
function markParts(X, Y, Z, fx, fz, R) {
  const out = [];
  const yaw = Math.atan2(fx, fz);
  const st = new THREE.BoxGeometry(0.42, 0.75, 0.2, 1, 2, 1);
  const p = st.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (p.getY(i) > 0.2 ? 0.8 : 1)); // a tapered top
  st.rotateY(yaw);
  st.translate(X, Y + 0.33, Z);
  out.push(paint(st, STONE, 0.15, R));
  // three short cuts, one above the other, on the front face
  for (let k = 0; k < 3; k++) {
    const c = new THREE.BoxGeometry(0.2 - k * 0.02, 0.022, 0.01);
    c.rotateZ((R() - 0.5) * 0.2);
    c.translate(0, 0.5 - k * 0.11, 0.105);
    c.rotateY(yaw);
    c.translate(X, Y, Z);
    out.push(paint(c, SCRATCH, 0.05, null));
  }
  const arc = new THREE.TorusGeometry(0.09, 0.011, 3, 8, Math.PI);
  arc.translate(0, 0.13, 0.105);
  arc.rotateY(yaw);
  arc.translate(X, Y, Z);
  out.push(paint(arc, SCRATCH, 0.05, null));
  return out;
}

/** A gliding crow (wings spread): body along +z, wings out to ±x. */
function crowGeometry() {
  const body = new THREE.OctahedronGeometry(0.1, 0);
  body.scale(0.9, 0.8, 2.1);
  const head = new THREE.OctahedronGeometry(0.06, 0);
  head.translate(0, 0.04, 0.22);
  const tail = new THREE.PlaneGeometry(0.13, 0.17);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0.0, -0.26);
  const wing = new THREE.BufferGeometry();
  const W = [0, 0, 0.08, 0.42, 0.03, 0.0, 0.3, 0.02, -0.11, 0, 0, 0.08, 0.3, 0.02, -0.11, 0, 0, -0.08];
  wing.setAttribute('position', new THREE.Float32BufferAttribute(W, 3));
  wing.computeVertexNormals();
  const wingR = wing.clone();
  wingR.scale(-1, 1, 1);
  const parts = [body, head, tail, wing, wingR].map((g) => {
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    return paint(geo, [0.05, 0.05, 0.06], 0, null);
  });
  return mergeGeometries(parts);
}

// ------------------------------------------------------------------------------------------------- route helpers

/** Points every `every` m along a polyline (map metres) between `from` and `to` m, with the track direction. */
function samplesAlong(pts, from, to, every) {
  const out = [];
  let acc = 0;
  let next = from;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    while (L > 0 && next <= acc + L && next <= to) {
      const t = (next - acc) / L;
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: (bx - ax) / L, dy: (by - ay) / L });
      next += every;
    }
    acc += L;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the module

export function createGuidance(ctx, o) {
  const { area, prog, hero, scene, mapGround, phys } = o;
  const doc = o.doc || document;
  const state = prog.state;
  const routes = area.route || {};
  const R = rng(0x21e);
  // W-21f profiling toggles (dev only): &guideoff=marks,coll,flames,rays,crows,parts,line|all
  const offArg = globalThis.location?.search?.match(/[?&]guideoff=([^&]*)/)?.[1];
  const OFF = new Set(String(offArg || '').split(','));
  const off = (k) => OFF.has(k) || OFF.has('all');
  const raysOn = !off('rays');
  const flamesOn = !off('flames');
  if (offArg != null) globalThis.__w21f = { get pipe() { return ctx.core?.pipeline; }, statics: phys?.statics, renderer: ctx.renderer, get api() { return ctx.guidance; } };
  const stats = { waymarks: 0, marks: 0, crows: 0, rays: 0, flames: 0, flameGlows: 0, drafts: 0, dust: 0, whistles: 0, objective: '', shows: 0, colliders: 0 };

  // --- the waymarks and the mark stones: one merged mesh per 150 m cell (frustum + distance culled, no shadow cast) --
  const cells = new Map();
  const partsAt = (x, y) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    if (!cells.has(k)) cells.set(k, []);
    return cells.get(k);
  };
  const flames = [];
  const boxes = [];
  const addCairn = (x, y) => {
    const g = mapGround(x, y);
    if (!Number.isFinite(g)) return;
    const c = cairnParts(x, g - 0.05, -y, R);
    partsAt(x, y).push(...c.parts);
    flames.push({ X: c.flame[0], Y: c.flame[1], Z: c.flame[2], x, y });
    boxes.push({ X: x, Y: g + 0.4, Z: -y, w: 0.9, h: 0.9 });
    stats.waymarks++;
  };
  for (const run of WAYMARK_RUNS) {
    const pts = run.path === 'points' ? routes.points : routes[run.path]?.points;
    if (!pts) continue;
    for (const s of samplesAlong(pts, run.from, run.to, run.every)) addCairn(s.x + s.dy * run.side, s.y - s.dx * run.side);
  }
  for (const [x, y] of WAYMARK_EXTRA) addCairn(x, y);
  for (const m of HINT_MARKS) {
    const [sx, sy] = m.stone;
    const gy = m.h ?? mapGround(sx, sy);
    // the face looks at the reading spot
    partsAt(sx, sy).push(...markParts(sx, gy, -sy, m.at[0] - sx, -(m.at[1] - sy), R));
    stats.marks++;
  }
  // the crow material's look and program (W-20h field.js): vertex colours, double sided
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'w21e-marks';
  const marksMesh = new THREE.Group();
  marksMesh.name = 'w21e-waymarks';
  const clusters = [];
  for (const parts of cells.values()) {
    const geo = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    // small props: they receive the shadows but do not cast (a caster in every cascade cost ~1 ms on the UHD 630)
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    marksMesh.add(m);
    clusters.push(m);
  }
  marksMesh.matrixAutoUpdate = false;
  marksMesh.updateMatrixWorld(true);
  if (!off('marks')) scene.add(marksMesh);
  stats.clusters = clusters.length;
  // the cairns block the hero (small boxes; the nav grid does not know them — they stand 3 m off the tracks)
  let collider = null;
  if (phys?.statics && boxes.length && !off('coll')) {
    const meshes = boxes.map((b) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.w).toNonIndexed());
      m.position.set(b.X, b.Y, b.Z);
      m.updateMatrixWorld(true);
      return m;
    });
    // one collider per cairn (W-21f): its box is the cairn's own, so a ray or a body query elsewhere skips it at the
    // box test instead of walking a BVH that spans the whole map
    collider = meshes.map((m, i) => phys.statics.addMeshes([m], { cat: CAT.SOLID, name: `w21e-waymark-${i}` }));
    for (const m of meshes) m.geometry.dispose();
    stats.colliders = boxes.length;
  }

  // --- the crows over the hidden spots ----------------------------------------------------------------------------
  const crows = [];
  for (const sp of CROW_SPOTS) {
    const base = (sp.h ?? mapGround(sp.at[0], sp.at[1])) + 8;
    for (let i = 0; i < sp.n; i++) crows.push({ spot: sp, X: sp.at[0], Z: -sp.at[1], Y: base + R() * 3, r: 4.5 + R() * 2.5, w: (0.45 + R() * 0.2) * (i % 2 ? -1 : 1), a0: R() * Math.PI * 2, on: true });
  }
  const crowGeo = crowGeometry();
  const crowMesh = new THREE.InstancedMesh(crowGeo, mat, Math.max(1, crows.length));
  crowMesh.name = 'w21e-crows';
  crowMesh.frustumCulled = false;
  crowMesh.castShadow = false;
  if (!off('crows')) scene.add(crowMesh);
  stats.crows = crows.length;
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const V = new THREE.Vector3();
  const S1 = new THREE.Vector3(1, 1, 1);
  const S0 = new THREE.Vector3(0, 0, 0);
  function poseCrows(t) {
    for (let i = 0; i < crows.length; i++) {
      const c = crows[i];
      if (!c.on) {
        M.compose(V.set(c.X, c.Y, c.Z), Q.identity(), S0);
        crowMesh.setMatrixAt(i, M);
        continue;
      }
      const a = c.a0 + t * c.w;
      const x = c.X + Math.cos(a) * c.r;
      const z = c.Z + Math.sin(a) * c.r;
      const y = c.Y + Math.sin(t * 0.7 + c.a0) * 0.6;
      // heading along the circle, banked into the turn
      const yaw = Math.atan2(-Math.sin(a) * Math.sign(c.w), Math.cos(a) * Math.sign(c.w));
      E.set(0, yaw, -0.35 * Math.sign(c.w), 'YXZ');
      M.compose(V.set(x, y, z), Q.setFromEuler(E), S1);
      crowMesh.setMatrixAt(i, M);
    }
    crowMesh.instanceMatrix.needsUpdate = true;
  }
  poseCrows(0);

  // --- the particles: rays, flames, draught, dust (one pool, the shared fx program) ----------------------------------
  const P = createGuideParticles(THREE, { capacity: 448, seed: 0x21e0c0de });
  P.mesh.name = 'w21e-particles';
  if (!off('parts')) scene.add(P.mesh);
  let frameNow = 0;
  let t0 = performance.now();

  // --- the objective line (HUD) ------------------------------------------------------------------------------------
  const CSS = `
#objective { position: fixed; left: 34px; top: 76px; z-index: 12; max-width: 430px; pointer-events: none; padding: 6px 26px 7px 12px;
  background: linear-gradient(90deg, rgba(8, 9, 12, 0.62), rgba(8, 9, 12, 0.42) 70%, transparent);
  color: #e9ddbd; font: 15.5px/1.38 var(--ui-serif, Georgia, serif); text-shadow: 0 1px 3px #000, 0 0 10px rgba(0, 0, 0, 0.9);
  border-left: 1px solid rgba(201, 184, 138, 0.55); opacity: 0; transition: opacity .9s ease; transform: scale(var(--ui-scale, 1)); transform-origin: 0 0; }
#objective.on { opacity: 1; }
#objective .ob-k { display: block; margin-bottom: 1px; font-size: 12.5px; letter-spacing: .16em; font-variant: small-caps; color: #c9b88a; }
`;
  if (!doc.getElementById('objective-css')) {
    const st = doc.createElement('style');
    st.id = 'objective-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const line = doc.createElement('div');
  line.id = 'objective';
  line.innerHTML = '<span class="ob-k"></span><span class="ob-t"></span>';
  line.querySelector('.ob-k').textContent = OBJECTIVE_TEXT.label;
  doc.body.appendChild(line);
  const hudOn = o.hud !== false;
  let current = objectiveOf(state);
  let showUntil = -1;
  const textOf = (obj) => OBJECTIVE_TEXT[obj.id] || '';
  function showLine(frames = HUD_FRAMES) {
    if (!hudOn || off('line')) return;
    line.querySelector('.ob-t').textContent = textOf(current);
    line.classList.add('on');
    showUntil = frameNow + frames;
    stats.shows++;
  }
  const offs = [
    ctx.bus.on('progression:rest', () => showLine()),
    ctx.bus.on('progression:respawn', () => showLine()),
  ];
  stats.objective = current.id;

  // --- the rays from a fire ----------------------------------------------------------------------------------------
  // the fire entities, refreshed every 30 frames into one reused array (no iterator per frame)
  const fireList = [];
  const refreshFires = () => {
    fireList.length = 0;
    const m = prog.entities?.fires;
    if (m?.forEach) m.forEach((e) => fireList.push(e));
  };
  refreshFires();
  const fireNear = () => {
    const a = hero.actor;
    let best = null;
    let bd = RAYS.near;
    for (let i = 0; i < fireList.length; i++) {
      const e = fireList[i];
      if (!e.lit) continue;
      const d = Math.hypot(e.x - a.x, e.z - a.z);
      if (d < bd && Math.abs(e.y - a.y) < 4) {
        bd = d;
        best = e;
      }
    }
    return best;
  };
  // the guide point of the last (fire, objective) pair
  let gFire = null;
  let gObj = null;
  let gPoint = null;
  const guideCache = { clear: () => (gFire = null) };
  function rays(frame) {
    const fe = fireNear();
    if (!fe) return;
    if (fe !== gFire || current !== gObj) {
      gFire = fe;
      gObj = current;
      gPoint = guidePoint(current, fe.x, -fe.z, routes);
    }
    const g = gPoint;
    if (!g) return;
    let dx = g[0] - fe.x;
    let dz = -g[1] - fe.z;
    const L = Math.hypot(dx, dz);
    if (L < 3) return; // this fire IS the objective: nothing to point at
    dx /= L;
    dz /= L;
    const fy = fe.y + 0.55;
    if (frame % RAYS.every === 0) {
      // a thin stream of sparks: a narrow fan along the way, rising a little, slowing
      const sp = RAYS.speed * (0.8 + R() * 0.45);
      const side = (R() - 0.5) * 0.35;
      const vx = (dx - dz * side) * sp;
      const vz = (dz + dx * side) * sp;
      P.spawn(SHAPE.puff, fe.x + (R() - 0.5) * 0.3, fy + R() * 0.3, fe.z + (R() - 0.5) * 0.3, vx, 0.18 + R() * 0.25, vz, RAYS.life - Math.round(R() * 60), 0.05 + R() * 0.025, 0.55, 4.2, 2.7, 1.0, 0, 0.12, -0.04, 0, 0.9);
      stats.rays++;
    }
    if (frame % RAYS.moteEvery === 0) {
      // a larger soft mote now and then (the "light" leaving the fire)
      P.spawn(SHAPE.puff, fe.x, fy + 0.4, fe.z, dx * RAYS.speed * 0.75, 0.28, dz * RAYS.speed * 0.75, RAYS.life + 60, 0.2, 0.4, 2.0, 1.4, 0.6, 0, 0.1, -0.03, 0, 0.55);
    }
  }

  // --- the flames of the waymarks ----------------------------------------------------------------------------------
  const camFwd = new THREE.Vector3();
  function flamesStep(frame) {
    if (frame % FLAME.every !== 0) return;
    const a = hero.actor;
    const tick = frame / FLAME.every;
    const cam = ctx.camera;
    if (cam) cam.getWorldDirection(camFwd);
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      if ((tick + i) % 2 !== 0) continue; // half of them each time: a flicker
      const d = Math.hypot(f.X - a.x, f.Z - a.z);
      if (d > FLAME.far) continue;
      if (d > FLAME.near) {
        // far LOD: the flicker is below a pixel there — one soft, longer glow now and then, only in front of the camera
        if (Math.floor(tick / 2) % FLAME.glowEvery !== i % FLAME.glowEvery) continue;
        if (cam && (f.X - cam.position.x) * camFwd.x + (f.Z - cam.position.z) * camFwd.z < 0) continue;
        P.spawn(SHAPE.puff, f.X, f.Y + 0.08, f.Z, 0, 0.2, 0, 64, 0.3, 0.7, 2.6, 1.05, 0.3, 0, 1.2, -0.1, 0, 0.75);
        stats.flames++;
        stats.flameGlows++;
        continue;
      }
      P.spawn(SHAPE.puff, f.X + (R() - 0.5) * 0.06, f.Y, f.Z + (R() - 0.5) * 0.06, (R() - 0.5) * 0.12, 0.55 + R() * 0.3, (R() - 0.5) * 0.12, 30 + Math.round(R() * 14), 0.13, 0.35, 4.2, 1.7, 0.45, 0, 1.2, -0.3, 0, 0.9);
      if (R() < 0.25) P.spawn(SHAPE.streak, f.X, f.Y + 0.05, f.Z, (R() - 0.5) * 0.4, 1.2 + R(), (R() - 0.5) * 0.4, 40, 0.012, 0.6, 4.5, 2.4, 0.8, 0, 0.6, -0.4, 0.02, 1);
      stats.flames++;
    }
  }

  // --- K-47: the draught at T-3, the dust at T-1 --------------------------------------------------------------------
  const secrets = () => state.world.secrets || {};
  const T3 = { x: 166.3, y: 380, h: 30.4 };
  const T1 = area.t1 ? { x: area.t1.at[0] - 0.15, y: area.t1.at[1], h: (area.t1.floor ?? 35.1) + 1.8 } : null;
  let lastWhistle = -1e9;
  const sfxOf = () => {
    try {
      return getSfx(ctx);
    } catch {
      return null;
    }
  };
  function hints(frame) {
    const a = hero.actor;
    const hx = a.x;
    const hy = -a.z;
    const S = secrets();
    if (!S.t3 && Math.hypot(hx - T3.x, hy - T3.y) < DRAFT.near) {
      if (frame % DRAFT.every === 0) {
        // pale wisps drawn west into the mouth of the buried crawl
        const sx = T3.x + 1.6 + R() * 1.8;
        const sy = T3.y + (R() - 0.5) * 1.6;
        P.spawn(SHAPE.puff, sx, T3.h + 0.15 + R() * 0.6, -sy, -(0.7 + R() * 0.5), (R() - 0.5) * 0.08, (sy - T3.y) * 0.25, 130, 0.14, 2.4, 0.5, 0.52, 0.56, 1, 0.25, 0.02, 0, 0.22);
        stats.drafts++;
      }
      const now = frame / 60;
      if (Math.hypot(hx - T3.x, hy - T3.y) < DRAFT.soundNear && now - lastWhistle > DRAFT.soundEveryS) {
        lastWhistle = now;
        // the low whistle of the draught (an existing id, slowed: W-23's bank is not touched)
        sfxOf()?.play?.('cue_swish', T3.x, T3.h + 0.4, -T3.y, -15, 0.42, 0, 0);
        stats.whistles++;
        ctx.bus.emit('area:draught', { id: 't3', frame });
      }
    }
    if (T1 && !S.t1 && frame % DUST.every === 0 && Math.hypot(hx - T1.x, hy - T1.y) < DUST.near && Math.abs(a.y - (T1.h - 1.8)) < 3) {
      // a trickle of dust from the loose slab's top edge
      for (let i = 0; i < 6; i++) P.spawn(SHAPE.puff, T1.x + (R() - 0.5) * 0.12, T1.h + R() * 0.2, -(T1.y + (R() - 0.5) * 0.9), -0.05 - R() * 0.1, -0.1, (R() - 0.5) * 0.05, 70, 0.035, 2.4, 0.55, 0.5, 0.42, 1, 0.8, 1.6, 0, 0.35);
      stats.dust++;
    }
  }

  const api = {
    stats,
    particles: P,
    marksMesh,
    crowMesh,
    crows,
    flames,
    line,
    objective: () => current,
    objectiveText: () => textOf(current),
    /** "Jelenlegi cél: …" — the pause / rest menu line. */
    objectiveLine: () => `${OBJECTIVE_TEXT.label}: ${textOf(current)}`,
    guidePoint: (fireId) => {
      const fe = prog.entities?.fires?.get?.(fireId);
      return fe ? guidePoint(current, fe.x, -fe.z, routes) : null;
    },
    showLine,
    step(frame) {
      frameNow = frame;
      P.now = frame + 1;
      if (frame % 30 === 0) {
        const next = objectiveOf(state);
        if (next !== current) {
          current = next;
          stats.objective = current.id;
          guideCache.clear();
          showLine();
        }
        for (const c of crows) c.on = !(state.world.pickedLoot || []).includes(c.spot.loot);
        refreshFires();
      }
      if (frame === 90) showLine(); // a loaded game says where it was going
      if (showUntil >= 0 && frame >= showUntil) {
        line.classList.remove('on');
        showUntil = -1;
      }
      if (raysOn) rays(frame);
      if (flamesOn) flamesStep(frame);
      hints(frame);
    },
    render() {
      P.update(frameNow + 1);
      const cam = ctx.camera?.position;
      if (cam) {
        for (const m of clusters) {
          const c = m.geometry.boundingSphere.center;
          m.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < FAR + m.geometry.boundingSphere.radius;
        }
      }
      const t = (performance.now() - t0) / 1000;
      const a = hero.actor;
      let near = false;
      for (let i = 0; i < crows.length; i++) {
        const c = crows[i];
        if (c.on && Math.hypot(c.X - a.x, c.Z - a.z) < 160) near = true;
      }
      crowMesh.visible = near;
      if (near) poseCrows(t);
    },
    dispose() {
      for (const off of offs) off?.();
      if (collider) for (const c of collider) phys.statics.remove(c);
      P.dispose();
      scene.remove(marksMesh, crowMesh);
      for (const m of clusters) m.geometry.dispose();
      crowGeo.dispose();
      mat.dispose();
      line.remove();
      if (ctx.mainObjective === mainObjective) delete ctx.mainObjective;
    },
  };
  ctx.guidance = api;
  // W-63: the uniform main-objective hook of the areas (the save's flags read now: a rare call)
  function mainObjective() {
    const m = mainObjectiveOf(state);
    return m ? { id: m.id, x: m.at[0], z: -m.at[1], label: textOf(objectiveOf(state)) } : null;
  }
  ctx.mainObjective = mainObjective;
  t0 = performance.now();
  return api;
}
