// W-52a: the road's built pieces beyond the kit placement (TERV-2 7.4) — all drawn with the kit's own static material
// (vertex colours + the glow attribute: 0 new programs):
//   cave     V05: the troll cave's room behind the kit's cave_shell (12 × 18 m, 3.5 m — the terrain under it cut down to the
//            floor: no hole, the streaming stays on), the 1.0 m crawl at its back (crouch) and the chamber of VT-2, the rock cap over it
//            (a `roof`: hidden inside the cave's interior camera volume), the walls (`wall` occluders: cut to a stub)
//   cellar   V03: the slab over the cellar pit (5.2 m clear under it — NOTES-W51a ≥ 4.8 m), its two pillars, the sun
//            shaft and the rubble of the collapse; the troll's ARENA contract (src/actors/ai/troll.js: props, take,
//            refuges, shade, fire, collapse)
//   ridge    VE-13's arena: two beeches it can uproot (#4), its old fire on the ridge track
//   wargs    V06: ctx.wargArena { ledges, onFall, onEnemyFall } (NOTES-W51b; the fall: > 10 m is lethal, TERV 4.3)
//   ropes    the rope of VT-1 hanging from the Bridge's parapet to the ledge under it
//   rz3      the dead tree on the gully's north rim (two heavy blows → a log bridge; the woodyend.js RM-4 pattern)
import * as THREE from 'three';
import { boxTris } from '../../phys/soup.js';
import { CAT } from '../../phys/math.js';
import { startDeath } from '../../combat/actions.js';
import { ledgeEdges, LINES, P } from './data.js';

/** Box geometry (map coordinates: x0..x1 east, y0..y1 north, h0..h1 up) merged into one mesh, flat colours. */
export function boxesGeometry(boxes) {
  const pos = [];
  const col = [];
  const c3 = new THREE.Color();
  for (const b of boxes) {
    const [x0, y0, h0, x1, y1, h1] = b.box;
    c3.set(b.color).convertSRGBToLinear();
    // world: X = x, Z = −y
    const t = boxTris(x0, h0, -y1, x1, h1, -y0);
    for (let i = 0; i < t.length; i += 3) {
      pos.push(t[i], t[i + 1], t[i + 2]);
      // a little per-face shade jitter for the low-poly look
      const k = 0.92 + (((i / 9) | 0) % 3) * 0.04;
      col.push(c3.r * k, c3.g * k, c3.b * k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function createStructures(ctx, { scene, kit, phys, atmos, mapGround, text, road, hero }) {
  const mat = kit.materials.static;
  const group = new THREE.Group();
  group.name = 'road-structures';
  scene.add(group);
  const cols = [];
  const stats = { meshes: 0, colliders: 0 };
  const addMesh = (name, boxes, o = {}) => {
    const m = new THREE.Mesh(boxesGeometry(boxes), mat);
    m.name = name;
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    if (o.occluder) m.userData.occluder = o.occluder;
    group.add(m);
    stats.meshes++;
    return m;
  };
  const addCol = (boxes, name) => {
    const tris = [];
    for (const b of boxes) {
      const [x0, y0, h0, x1, y1, h1] = b.box || b;
      const t = boxTris(x0, h0, -y1, x1, h1, -y0);
      for (let i = 0; i < t.length; i++) tris.push(t[i]);
    }
    const c = phys.statics.addTriangles(tris, { cat: CAT.SOLID, name });
    cols.push(c);
    stats.colliders++;
    return c;
  };
  const removeCol = (c) => {
    if (!c) return;
    phys.statics.remove(c);
    const i = cols.indexOf(c);
    if (i >= 0) cols.splice(i, 1);
  };
  /** A kit piece's LOD0 as its own mesh (the RM-4 pattern of woodyend.js). */
  function pieceMesh(id, name, { shadow = true } = {}) {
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
      m.name = name;
      m.castShadow = shadow;
      m.receiveShadow = true;
      group.add(m);
      stats.meshes++;
      return m;
    }
    return null;
  }

  // ============================================================================================== V05 the cave
  const C = P.cave;
  const ROCK = '#4a4640';
  const CAP = '#6d675c';
  const [rx0, ry0, rx1, ry1] = C.room;
  const [cx0, cy0, cx1, cy1] = C.chamber;
  const HX0 = 493.1;
  const HX1 = 506.9;
  const HY0 = 590.3;
  const HY1 = 620.1;
  const f = C.floor;
  const caveWalls = [
    // the room's walls (the south one with the tunnel's door, the north one with the crawl)
    { box: [HX0, ry0, f, rx0, ry1 + 1.2, C.roof + 0.2], color: ROCK },
    { box: [rx1, ry0, f, HX1, ry1 + 1.2, C.roof + 0.2], color: ROCK },
    { box: [rx0, ry0 - 0.8, f, 497.6, ry0, C.roof + 0.2], color: ROCK },
    { box: [502.4, ry0 - 0.8, f, rx1, ry0, C.roof + 0.2], color: ROCK },
    { box: [rx0, ry1, f, C.crawl.x0, cy0, C.roof + 0.2], color: ROCK },
    { box: [C.crawl.x1, ry1, f, rx1, cy0, C.roof + 0.2], color: ROCK },
    { box: [C.crawl.x0, ry1, f + C.crawl.h, C.crawl.x1, cy0, C.roof + 0.2], color: ROCK }, // the crawl's lintel
    // the chamber
    { box: [HX0, cy0, f, cx0, HY1, C.roof + 0.2], color: ROCK },
    { box: [cx1, cy0, f, HX1, HY1, C.roof + 0.2], color: ROCK },
    { box: [cx0, cy1, f, cx1, HY1, C.roof + 0.2], color: ROCK },
    // the rock beside the kit's tunnel (the hole's front strip)
    { box: [HX0, HY0, f, 497.6, ry0 - 0.8, C.top - 0.05], color: ROCK },
    { box: [502.4, HY0, f, HX1, ry0 - 0.8, C.top - 0.05], color: ROCK },
  ];
  const caveCap = [{ box: [HX0, HY0, C.roof, HX1, HY1, C.top + 0.04], color: CAP }];
  const cave = {
    walls: addMesh('rr-cave-walls', caveWalls, { occluder: 'wall' }),
    cap: addMesh('rr-cave-cap', caveCap, { occluder: 'roof' }),
  };
  addCol(caveWalls, 'road-cave'); // (the floor is the terrain, cut down to h 74 under the cap)
  // (the cap is walkable from above: its top is the rock heights' ground)
  addCol([{ box: [HX0, HY0, C.top - 0.6, HX1, HY1, C.top + 0.04] }], 'road-cave-cap');
  /** Inside the cave (the room, the crawl, the chamber): the map point and the feet's height. */
  cave.inside = (x, y, h) => x > HX0 && x < HX1 && y > ry0 - 0.8 && y < HY1 && h < C.roof + 0.5;
  cave.volume = { id: 'rr-cave', kind: 'interior', box: [HX0, HY0, HX1, HY1], yaw: 0, floor: f, ceiling: C.roof - f, cut: [HX0, HY0, HX1, HY1], roofs: ['rr-cave-cap'], y: [f - 0.8, C.roof + 0.6] };

  // ============================================================================================== V03 the cellar
  const T = P.tower;
  const CL = T.cellar;
  const SLAB = '#7a7468';
  const sh = T.shaft;
  const hole = [sh.at[0] - 2.2, sh.at[1] - 2.2, sh.at[0] + 2.2, sh.at[1] + 2.2];
  const slabFull = [{ box: [CL.x0 - 0.5, CL.y0 - 0.5, CL.under, CL.x1 + 0.5, CL.y1 + 0.5, CL.top], color: SLAB }];
  const slabHoled = [
    { box: [CL.x0 - 0.5, CL.y0 - 0.5, CL.under, hole[0], CL.y1 + 0.5, CL.top], color: SLAB },
    { box: [hole[2], CL.y0 - 0.5, CL.under, CL.x1 + 0.5, CL.y1 + 0.5, CL.top], color: SLAB },
    { box: [hole[0], CL.y0 - 0.5, CL.under, hole[2], hole[1], CL.top], color: SLAB },
    { box: [hole[0], hole[3], CL.under, hole[2], CL.y1 + 0.5, CL.top], color: SLAB },
  ];
  const cellar = {
    slab: addMesh('rr-cellar-roof', slabFull, { occluder: 'roof' }),
    holed: addMesh('rr-cellar-roof-holed', slabHoled, { occluder: 'roof' }),
    col: null,
    pillars: [],
  };
  const setSlab = (collapsed) => {
    cellar.slab.visible = !collapsed;
    cellar.holed.visible = collapsed;
    removeCol(cellar.col);
    cellar.col = addCol(collapsed ? slabHoled : slabFull, collapsed ? 'road-cellar-slab-holed' : 'road-cellar-slab');
  };
  const pillarBox = (p) => [p[0] - 0.42, p[1] - 0.42, CL.floor, p[0] + 0.42, p[1] + 0.42, CL.under];
  const pillarG = new THREE.CylinderGeometry(0.42, 0.5, CL.under - CL.floor, 8).translate(0, (CL.under - CL.floor) / 2, 0).toNonIndexed();
  {
    const n = pillarG.attributes.position.count;
    const c = new THREE.Color('#6f6a60').convertSRGBToLinear();
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    pillarG.setAttribute('color', new THREE.BufferAttribute(a, 3));
    pillarG.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    pillarG.deleteAttribute('uv');
    pillarG.computeVertexNormals();
  }
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(sh.r, sh.r * 1.15, 16, 16, 1, true).translate(0, 8, 0), shaftMat);
  shaft.position.set(sh.at[0], CL.floor, -sh.at[1]);
  shaft.name = 'rr-cellar-shaft';
  shaft.visible = false;
  group.add(shaft);
  const rubble = addMesh('rr-cellar-rubble', [0, 1, 2, 3, 4].map((i) => {
    const x = sh.at[0] + Math.sin(i * 1.3) * 1.2;
    const y = sh.at[1] + Math.cos(i * 1.3) * 1.2;
    return { box: [x - 0.5, y - 0.4, CL.floor, x + 0.5, y + 0.4, CL.floor + 0.5 + (i % 2) * 0.3], color: '#7a7468' };
  }), { shadow: false });
  rubble.visible = false;
  const day = () => ['dawn', 'morning', 'noon'].includes(atmos.time.state);
  const towerArena = {
    id: 'tower',
    props: [],
    refuges: [{ x: T.refuge[0], z: -T.refuge[1] }],
    fire: null,
    shaft: null,
    shade(x, z) {
      const y = -z;
      if (towerArena.shaft && Math.hypot(x - towerArena.shaft.x, z - towerArena.shaft.z) <= towerArena.shaft.r) return false;
      return x >= CL.x0 && x <= CL.x1 && y >= CL.y0 && y <= CL.y1;
    },
    take(p) {
      if (p.mesh) p.mesh.visible = false;
      removeCol(p.col);
      p.col = null;
    },
    collapse() {
      if (towerArena.shaft) return;
      towerArena.shaft = { x: sh.at[0], z: -sh.at[1], r: sh.r };
      setSlab(true);
      rubble.visible = true;
      road.tower.collapsed = true;
      text?.show('toast', 'A pince mennyezete beszakad — napfény hull a romok közé.', { frames: 220 });
      ctx.bus?.emit('road:collapse', {});
    },
    /** A new life of the cellar (the troll's respawn at night after a rest — never after the collapse's save). */
    reset() {
      for (const p of towerArena.props) {
        if (road.tower.collapsed) continue;
        p.taken = false;
        if (p.mesh) p.mesh.visible = true;
        if (!p.col) p.col = addCol([pillarBox(p.at)], 'road-cellar-pillar');
      }
    },
  };
  for (const at of T.pillars) {
    const m = new THREE.Mesh(pillarG, mat);
    m.position.set(at[0], CL.floor, -at[1]);
    m.name = 'rr-cellar-pillar';
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    stats.meshes++;
    const p = { x: at[0], z: -at[1], at, kind: 'pillar', taken: false, mesh: m, col: addCol([pillarBox(at)], 'road-cellar-pillar') };
    towerArena.props.push(p);
  }
  if (road.tower.collapsed) {
    towerArena.shaft = { x: sh.at[0], z: -sh.at[1], r: sh.r };
    rubble.visible = true;
    for (const p of towerArena.props) {
      p.taken = true;
      towerArena.take(p);
    }
  }
  setSlab(!!road.tower.collapsed);
  cellar.volume = { id: 'rr-cellar', kind: 'interior', box: [CL.x0 - 0.5, CL.y0 - 0.5, CL.x1 + 0.5, CL.y1 + 0.5], yaw: 0, floor: CL.floor, ceiling: CL.under - CL.floor, cut: [CL.x0 - 0.5, CL.y0 - 0.5, CL.x1 + 0.5, CL.y1 + 0.5], roofs: ['rr-cellar-roof', 'rr-cellar-roof-holed'], y: [CL.floor - 0.8, CL.under - 0.4] };

  // ============================================================================================== VE-13 the ridge
  const ridgeArena = { id: 'ridge', props: [], refuges: [], shade: () => false, fire: null, take: null, collapse: null };
  for (const [i, at] of P.ridgeTrees.entries()) {
    const m = pieceMesh('tree_beech_autumn', `rr-ridge-tree-${i}`);
    const g0 = mapGround(at[0], at[1]);
    if (m) {
      m.position.set(at[0], g0 - 0.05, -at[1]);
      m.rotation.y = at[0];
    }
    ridgeArena.props.push({ x: at[0], z: -at[1], kind: 'tree', taken: false, mesh: m, col: addCol([[at[0] - 0.36, at[1] - 0.36, g0, at[0] + 0.36, at[1] + 0.36, g0 + 3]], 'road-ridge-tree'), g0, at });
  }
  ridgeArena.take = (p) => {
    if (p.mesh) p.mesh.visible = false;
    removeCol(p.col);
    p.col = null;
  };
  ridgeArena.reset = () => {
    for (const p of ridgeArena.props) {
      p.taken = false;
      if (p.mesh) p.mesh.visible = true;
      if (!p.col) p.col = addCol([[p.at[0] - 0.36, p.at[1] - 0.36, p.g0, p.at[0] + 0.36, p.at[1] + 0.36, p.g0 + 3]], 'road-ridge-tree');
    }
  };
  {
    const [x, y] = P.ridgeFire;
    const handle = atmos.fires?.add({ position: [x, mapGround(x, y) + 0.15, -y], kind: 'campfire', lit: false }) || null;
    ridgeArena.fire = { x, z: -y, handle, out: false };
  }

  // ============================================================================================== V06 the wargs' edges
  const edges = ledgeEdges();
  const wargArena = {
    ledges: edges,
    falls: [],
    enemyFalls: 0,
    onFall(f, edge, frame, warned) {
      wargArena.falls.push({ frame, warned });
      // TERV 4.3: over 10 m lethal — the ravine is ~46 m (the warning contract: the wargs' rail held him until it showed)
      text?.show('toast', LINES.ledgeFall, { frames: 200 });
      if (f.alive) {
        f.hp = 0;
        startDeath(f, frame);
      }
      ctx.bus?.emit('road:ledgeFall', { frame, warned });
    },
    onEnemyFall(e) {
      wargArena.enemyFalls++;
      ctx.bus?.emit('road:wargFell', { id: e?.id });
    },
  };
  ctx.wargArena = wargArena;
  // the edge strip (lit by the wargs' warning: warg:ledge → none / warn / danger; colour and opacity only)
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xd8d2c4, transparent: true, opacity: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const strip = (() => {
    const pos = [];
    for (const e of edges) {
      const ax = e.ax;
      const az = e.az;
      const bx = e.bx;
      const bz = e.bz;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      // inward (south: +z side) 0.6 m wide
      const nx = (-(bz - az) / l) * 0.6;
      const nz = ((bx - ax) / l) * 0.6;
      const ya = mapGround(ax, -az) + 0.08;
      const yb = mapGround(bx, -bz) + 0.08;
      const yc = mapGround(bx + nx, -(bz + nz)) + 0.08;
      const yd = mapGround(ax + nx, -(az + nz)) + 0.08;
      pos.push(ax, ya, az, bx, yb, bz, bx + nx, yc, bz + nz, ax, ya, az, bx + nx, yc, bz + nz, ax + nx, yd, az + nz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, stripMat);
    m.name = 'rr-edge-strip';
    m.renderOrder = 2;
    group.add(m);
    return m;
  })();
  const STRIP = { none: [0xd8d2c4, 0.0, 0], warn: [0xf2b544, 0.5, 0.05], danger: [0xff4a2a, 0.75, 0.12] };
  let phase = 'none';
  const offLedge = ctx.bus?.on('warg:ledge', (e) => {
    phase = e.phase || 'none';
  });
  strip.visible = false;

  // ============================================================================================== VT-1 the rope under the Bridge
  const V = P.vt1;
  {
    const top = [V.top[0], V.top[1] - 0.8];
    const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 5).toNonIndexed();
    const n = g.attributes.position.count;
    const c = new THREE.Color('#8a7350').convertSRGBToLinear();
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.deleteAttribute('uv');
    const rope = new THREE.Mesh(g, mat);
    const yTop = P.bridge.deck + 0.6;
    const yBot = V.shelf.h + 0.2;
    const bot = V.land;
    const mid = new THREE.Vector3((top[0] + bot[0]) / 2, (yTop + yBot) / 2, -(top[1] + bot[1]) / 2);
    const dir = new THREE.Vector3(bot[0] - top[0], yBot - yTop, -(bot[1] - top[1]));
    rope.scale.set(1, dir.length(), 1);
    rope.position.copy(mid);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    rope.name = 'rr-vt1-rope';
    rope.castShadow = false;
    group.add(rope);
    stats.meshes++;
  }

  // ============================================================================================== RZ-3 the dead tree
  const Z = P.rz3;
  const snag = pieceMesh('tree_dead_snag', 'rr-rz3-snag');
  const footY = mapGround(Z.foot[0], Z.foot[1]);
  const farY = mapGround(Z.far[0], Z.far[1]);
  const fallLen = Math.hypot(Z.far[0] - Z.foot[0], Z.far[1] - Z.foot[1]);
  // it falls south (heading 180): the yaw that turns the piece's +y over towards the far rim
  const heading = (Math.atan2(Z.far[0] - Z.foot[0], Z.far[1] - Z.foot[1]) * 180) / Math.PI;
  const snagYaw = Math.PI - (heading * Math.PI) / 180;
  const fallAngle = Math.PI / 2 - Math.atan2(farY + 0.1 - (footY + 0.3), fallLen);
  let snagCol = null;
  function placeSnag(tilt) {
    if (!snag) return;
    snag.rotation.order = 'YXZ';
    snag.rotation.set(tilt, snagYaw, 0);
    snag.position.set(Z.foot[0], footY - 0.1, -Z.foot[1]);
    snag.updateMatrixWorld();
  }
  function snagCollider(felled) {
    removeCol(snagCol);
    const tris = [];
    if (!felled) {
      const tr = boxTris(-0.32, 0, -0.32, 0.32, 6, 0.32);
      for (let i = 0; i < tr.length; i += 3) tris.push(Z.foot[0] + tr[i], footY + tr[i + 1], -Z.foot[1] + tr[i + 2]);
    } else {
      // local: x across, y up, z along the log (from the foot to the far rim); its top surface = the walk
      const a = snagYaw;
      const ux = [Math.cos(a), 0, -Math.sin(a)];
      const fz = [Math.sin(a), 0, Math.cos(a)];
      const L = fallLen + 1.2;
      const rise = (farY - footY) / fallLen;
      const tr = boxTris(-Z.deckHalf, -0.7, -0.6, Z.deckHalf, 0, L);
      for (let i = 0; i < tr.length; i += 3) {
        const lx = tr[i];
        const ly = tr[i + 1];
        const lz = tr[i + 2];
        tris.push(Z.foot[0] + ux[0] * lx + fz[0] * lz, footY + 0.32 + ly + rise * lz, -Z.foot[1] + ux[2] * lx + fz[2] * lz);
      }
    }
    snagCol = phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: felled ? 'road-rz3-log' : 'road-rz3-snag' });
    cols.push(snagCol);
  }
  placeSnag(road.rz3.felled ? fallAngle : road.rz3.hits > 0 ? 0.07 : 0);
  snagCollider(!!road.rz3.felled);
  const rz3 = { snag, fallAngle, placeSnag, snagCollider, removeCol: () => {
    removeCol(snagCol);
    snagCol = null;
  } };

  // ============================================================================================== per frame
  const col3 = new THREE.Color();
  function step(frame) {
    // the sun shaft shows by day once the slab caved in
    shaft.visible = !!towerArena.shaft && day();
    // the ridge fire burns at night (the troll's old fire: its #5 ember kick)
    const night = atmos.time.state === 'night';
    if (ridgeArena.fire.handle && ridgeArena.fire.handle.lit !== night) ridgeArena.fire.handle.setLit(night);
    ridgeArena.fire.out = !night;
    // the edge strip
    const S = STRIP[phase] || STRIP.none;
    strip.visible = phase !== 'none';
    if (strip.visible) {
      const pulse = S[2] ? 0.5 + 0.5 * Math.sin(frame * S[2] * Math.PI * 2 * 0.6) : 0;
      col3.setHex(S[0]);
      stripMat.color.copy(col3);
      stripMat.opacity = S[1] * (0.7 + 0.3 * pulse);
    }
    void hero;
  }

  return {
    group,
    stats,
    cave,
    cellar,
    towerArena,
    ridgeArena,
    wargArena,
    rz3,
    strip,
    pieceMesh,
    step,
    get phase() {
      return phase;
    },
    dispose() {
      offLedge?.();
      for (const c of [...cols]) phys.statics.remove(c);
      group.removeFromParent();
      if (ctx.wargArena === wargArena) delete ctx.wargArena;
    },
  };
}
