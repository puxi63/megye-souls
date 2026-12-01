// The open field of the Barrow-downs (W-20h; K-43 "a nyílt mező üres"): what the downs carry besides the grass and
// the W-14 stones, and the little life they have. The book's downs are silent and nearly birdless (FR I/8), so the
// life here is wind, grass, crows and mist — no songbirds, no insects.
//
//   bushes     gorse and broom tussocks (assets/props/field/barrow-downs.json `bushes`): two instanced draws, a near LOD
//              (three lobes, ~470 triangles, casts a shadow) within NEAR_M and a far LOD (one lobe, 80 triangles) out to
//              the fog's distance; the grass thins under them
//   pieces     the dead trees, the ruin fragments [értelmezés: old Dúnedain / Cardolan walls], the abandoned camp, the
//              broken cart and the dead traveller: built here from primitives, merged per site (one vertex-coloured
//              material, one draw per site in view); box colliders and nav footprints from the file's `blocks`
//   crows      a few crows on the dead trees, the cart, the body and a fallen stone; they lift off when the hero comes
//              near (or sprints, or fights near them), circle, and come back when he has gone ('area:crows' on the bus)
//   wind       the grass sway follows the time of day, with a strong gust every 20-35 s (grass.setWind)
//   mist       the field's hollows join the mist sheets' anchors (atmos.mist.addAnchors)
// The text cards are area.json `fieldCards` (features.js), the loot is area.json `placedLoot` w20h-* (triggers.js), the
// ambushes are area.json `population.field` (population.js). The stones are W-14's set (props.js).
//
//   const field = await createField(ctx, { scene, data, mapGround, atmos, dressing, phys, hero });   // before the warm-up
//   field.update(camera, dtS)   // every render frame (the scene's onBeforeRender, after the camera moved)
//   field.stats · field.crows (QA) · field.dispose()
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAT } from '../../phys/math.js';

const DEG = Math.PI / 180;
/** The near LOD of a bush within this distance (m); the far LOD beyond, up to the fog's distance. */
const NEAR_M = 34;
const FAR_M = 140;
/** Crows: take-off distance (m; × 1.6 while the hero sprints or fights), how long they stay away (s). */
const CROW = { near: 9, flee: 2.4, circleMin: 9, circleMax: 16, back: 22, wingHz: 7.5, glideHz: 2.2 };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _c = new THREE.Color();
/** Paints every vertex of a geometry with an sRGB colour (± a seeded jitter per vertex). */
function paint(g, rgb, jitter = 0, R = null) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = jitter && R ? 1 + (R() - 0.5) * 2 * jitter : 1;
    _c.setRGB(rgb[0] * j, rgb[1] * j, rgb[2] * j, THREE.SRGBColorSpace);
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** Non-indexed, position / normal / color only (so different primitives merge). */
function clean(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') out.deleteAttribute(k);
  return out;
}
/** A box from (len along local x, h, depth along z), transformed. */
function box(len, h, depth, M, rgb, R = null, jitter = 0.08) {
  const g = new THREE.BoxGeometry(len, h, depth);
  g.applyMatrix4(M);
  return clean(paint(g, rgb, jitter, R));
}
function cyl(r0, r1, len, seg, M, rgb, R = null, jitter = 0.06) {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  g.translate(0, len / 2, 0);
  g.applyMatrix4(M);
  return clean(paint(g, rgb, jitter, R));
}
const mat4 = () => new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
/** A matrix from a map position (x east, y north), height, heading (deg clockwise from north) and extra rotations. */
function place(x, y, h, yawDeg = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  E.set(rx, -yawDeg * DEG, rz, 'YXZ');
  Q.setFromEuler(E);
  return mat4().compose(V.set(x, h, -y), Q, S.set(sx, sy, sz));
}

// ----------------------------------------------------------------------------------------------- bush geometry
/** A lumpy lobe: an icosphere whose vertices are pushed by a seeded noise (spiky gorse, softer broom). */
function lobe(detail, r, R, spike) {
  // indexed (shared corners): one displacement and one colour per corner — smooth, no faceted shards
  const ico = new THREE.IcosahedronGeometry(r, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const p = g.attributes.position;
  const ph = [R() * 6.28, R() * 6.28, R() * 6.28];
  for (let i = 0; i < p.count; i++) {
    V.fromBufferAttribute(p, i);
    const n = V.clone().normalize();
    // a function of the direction only: the non-indexed icosphere's shared corners move together (no cracks); the
    // high-frequency term gives the gorse its bristly outline
    const k = 1 + 0.18 * Math.sin(n.x * 5 + ph[0]) * Math.cos(n.z * 4 + ph[1]) + 0.1 * Math.sin(n.y * 7 + ph[2]) + spike * Math.sin(n.x * 23 + ph[1]) * Math.sin(n.y * 19 + ph[0]) * Math.sin(n.z * 21 + ph[2]);
    V.multiplyScalar(k);
    // flattened on the ground side
    if (V.y < 0) V.y *= 0.45;
    p.setXYZ(i, V.x, V.y, V.z);
  }
  g.computeVertexNormals();
  return g;
}
function bushGeometry(near) {
  const R = rng(near ? 91 : 92);
  const parts = [];
  const green = [0.15, 0.21, 0.09];
  const add = (g, x, y, z, flowers) => {
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const top = g.attributes.position.getY(i) > y + 0.05;
      // gorse is rarely without a few flowers (sparse yellow on the upper side), dark needles elsewhere
      // autumn on the downs: the gorse mostly out of bloom — dark needles, the tips a little lighter and browner
      const j = 0.75 + R() * 0.45;
      const tip = flowers && top && R() < 0.25 ? 1 : 0;
      _c.setRGB(green[0] * j + tip * 0.06, green[1] * j + tip * 0.03, green[2] * j, THREE.SRGBColorSpace);
      col.set([_c.r, _c.g, _c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(clean(g));
  };
  if (near) {
    add(lobe(2, 0.58, R, 0.3), 0, 0.42, 0, true);
    add(lobe(2, 0.4, R, 0.32), 0.45, 0.3, 0.18, true);
    add(lobe(1, 0.36, R, 0.3), -0.38, 0.26, -0.28, true);
    add(lobe(1, 0.3, R, 0.3), -0.1, 0.62, 0.3, true);
  } else {
    const g = lobe(1, 0.72, R, 0.1);
    g.scale(1.15, 0.85, 1.05);
    add(g, 0, 0.38, 0, false);
  }
  const m = mergeGeometries(parts);
  m.computeBoundingSphere();
  return m;
}

// ----------------------------------------------------------------------------------------------- set pieces
const BARK = [0.3, 0.27, 0.23];
const WOOD = [0.36, 0.27, 0.18];
const STONE = [0.5, 0.49, 0.45];

/** A dead tree: a bent trunk and two orders of bare branches (no leaves). */
function deadTree(t, ground) {
  const R = rng(t.seed * 977 + 13);
  const parts = [];
  const g0 = ground(t.at[0], t.at[1]) - 0.25;
  const branch = (M, len, r0, depth) => {
    const r1 = r0 * (depth === 0 ? 0.35 : 0.3);
    parts.push(cyl(r0, r1, len, depth === 0 ? 7 : 5, M, depth === 0 ? BARK : [BARK[0] * 0.9, BARK[1] * 0.9, BARK[2] * 0.9], R));
    if (depth >= 2) return;
    const n = depth === 0 ? 5 : 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const at = depth === 0 ? 0.45 + (i / n) * 0.5 : 0.5 + R() * 0.4;
      const yaw = R() * Math.PI * 2;
      const tilt = (depth === 0 ? 45 : 35) * DEG + R() * 25 * DEG;
      const sub = mat4().makeTranslation(0, len * at, 0).multiply(mat4().makeRotationY(yaw)).multiply(mat4().makeRotationZ(tilt));
      branch(M.clone().multiply(sub), len * (depth === 0 ? 0.45 : 0.5) * (0.7 + R() * 0.5), r0 * (1 - at * 0.8) * 0.55 + 0.012, depth + 1);
    }
  };
  // the trunk leans a little, away from the north-west wind
  const M = place(t.at[0], t.at[1], g0, t.yaw, 6 * DEG, -4 * DEG);
  branch(M, t.h, 0.13 + t.h * 0.012, 0);
  return parts;
}

/** A drystone wall fragment: rows of jittered blocks with a broken top. */
function ruinPiece(r, ground) {
  const R = rng(r.seed);
  const parts = [];
  const g0 = ground(r.at[0], r.at[1]);
  const base = place(r.at[0], r.at[1], g0 - 0.12, r.yaw - 90);
  if (r.kind === 'wall') {
    const rows = Math.max(1, Math.round((r.h + 0.12) / 0.26));
    for (let row = 0; row < rows; row++) {
      let x = -r.len / 2 + (row % 2) * 0.25;
      while (x < r.len / 2) {
        const L = Math.min(0.35 + R() * 0.4, r.len / 2 - x);
        if (L < 0.12) break;
        // the broken top: the upper rows thin out towards the ends and at random
        const keep = row < 2 || R() > r.broken * (row / rows) * 1.6 - (1 - Math.abs((x + L / 2) / (r.len / 2))) * 0.6;
        if (keep) {
          const h = 0.22 + R() * 0.06;
          const M = base.clone().multiply(place(0, 0, 0)).multiply(mat4().compose(V.set(x + L / 2, row * 0.26 + h / 2, (R() - 0.5) * 0.06), Q.setFromEuler(E.set((R() - 0.5) * 0.08, (R() - 0.5) * 0.12, (R() - 0.5) * 0.08)), S.set(1, 1, 1)));
          const tone = 0.85 + R() * 0.3;
          parts.push(box(L * 0.96, h, r.depth * (0.85 + R() * 0.15), M, [STONE[0] * tone, STONE[1] * tone, STONE[2] * tone * 0.95], R, 0.05));
        }
        x += L;
      }
    }
    // a few fallen blocks at its foot
    for (let i = 0; i < 4; i++) {
      const M = base.clone().multiply(mat4().compose(V.set((R() - 0.5) * r.len, 0.12, (R() < 0.5 ? -1 : 1) * (r.depth / 2 + 0.3 + R() * 0.6)), Q.setFromEuler(E.set(R() * 0.5, R() * 3, R() * 0.4)), S.set(1, 1, 1)));
      parts.push(box(0.35 + R() * 0.2, 0.22, 0.4, M, STONE, R, 0.1));
    }
  } else if (r.kind === 'post') {
    // a dressed gate post, its top broken off
    parts.push(box(r.len, r.h, r.depth, base.clone().multiply(mat4().makeTranslation(0, r.h / 2, 0)), [STONE[0] * 0.95, STONE[1] * 0.95, STONE[2] * 0.9], R, 0.06));
    parts.push(box(r.len * 0.8, 0.18, r.depth * 0.75, base.clone().multiply(mat4().compose(V.set(0.05, r.h + 0.06, 0), Q.setFromEuler(E.set(0.12, 0, 0.18)), S.set(1, 1, 1))), STONE, R, 0.08));
  } else if (r.kind === 'lintel') {
    // a fallen lintel, half sunk and tilted
    parts.push(box(r.len, r.h, r.depth, base.clone().multiply(mat4().compose(V.set(0, r.h * 0.3, 0), Q.setFromEuler(E.set(0.15, 0, 0.06)), S.set(1, 1, 1))), [STONE[0] * 1.05, STONE[1] * 1.05, STONE[2]], R, 0.05));
  }
  return parts;
}

/** The abandoned camp: an ash patch with charred sticks, a bedroll, a pack, a fallen lean-to of a pole and a canvas. */
function campPiece(c, ground) {
  const R = rng(311);
  const parts = [];
  const [x, y] = c.at;
  const g = (dx, dy) => ground(x + dx, y + dy);
  // ash and the burnt ground
  const ash = new THREE.CircleGeometry(0.62, 12);
  ash.rotateX(-Math.PI / 2);
  ash.applyMatrix4(place(x, y, g(0, 0) + 0.035, 0));
  parts.push(clean(paint(ash, [0.12, 0.11, 0.1], 0.2, R)));
  for (let i = 0; i < 5; i++) parts.push(cyl(0.03, 0.025, 0.55, 5, place(x + (R() - 0.5) * 0.4, y + (R() - 0.5) * 0.4, g(0, 0) + 0.05, R() * 360, 0, 82 * DEG), [0.08, 0.07, 0.06], R));
  // the bedroll (a rolled blanket) and a pack
  const bx = x - 1.6, by = y + 1.2;
  parts.push(cyl(0.16, 0.16, 1.0, 9, place(bx, by, g(-1.6, 1.2) + 0.15, c.yaw, 0, 90 * DEG), [0.42, 0.2, 0.14], R, 0.05));
  parts.push(box(0.42, 0.32, 0.26, place(x + 1.0, y + 1.6, g(1.0, 1.6) + 0.14, c.yaw + 20, 0.2, 0.1), [0.34, 0.27, 0.17], R));
  // the lean-to: one pole still stands askew, the other lies; the canvas sags between them onto the ground
  const px = x + 2.2, py = y - 0.4;
  parts.push(cyl(0.035, 0.03, 1.7, 5, place(px, py, g(2.2, -0.4) - 0.1, c.yaw, 0, -22 * DEG), WOOD, R));
  parts.push(cyl(0.035, 0.03, 1.8, 5, place(px + 0.6, py + 1.5, g(2.8, 1.1) + 0.03, c.yaw + 70, 0, 88 * DEG), WOOD, R));
  const cv = new THREE.PlaneGeometry(1.9, 1.5, 6, 5);
  const p = cv.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + 0.95) / 1.9;
    const v = (p.getY(i) + 0.75) / 1.5;
    // high at the standing pole's corner, on the ground elsewhere, with folds
    const hgt = 0.04 + 0.55 * (1 - u) ** 2 * (1 - v * 0.7) + 0.06 * Math.sin(u * 13 + v * 5) * (1 - u * 0.5);
    p.setXYZ(i, p.getX(i), p.getY(i), hgt);
  }
  cv.rotateX(-Math.PI / 2);
  cv.computeVertexNormals();
  cv.applyMatrix4(place(px + 0.5, py + 0.6, g(2.7, 0.2), c.yaw + 15));
  parts.push(clean(paint(cv, [0.46, 0.42, 0.33], 0.08, R)));
  return parts;
}

/** The broken cart: a tilted bed of planks, one wheel on, one off and lying in the grass, the shafts on the ground. */
function cartPiece(c, ground) {
  const R = rng(523);
  const parts = [];
  const [x, y] = c.at;
  const g0 = ground(x, y);
  // the bed tips towards the lost wheel (its left side)
  const bed = place(x, y, g0 + 0.55, c.yaw, 0, 13 * DEG);
  const add = (M, len, h, d, rgb = WOOD) => parts.push(box(len, h, d, bed.clone().multiply(M), rgb, R, 0.1));
  for (let i = 0; i < 6; i++) add(mat4().makeTranslation(0, 0, -0.62 + i * 0.25), 2.4, 0.05, 0.22);
  add(mat4().makeTranslation(0, 0.22, -0.72), 2.4, 0.38, 0.05);
  add(mat4().makeTranslation(0, 0.18, 0.72), 2.4, 0.3, 0.05);
  add(mat4().makeTranslation(1.18, 0.2, 0), 0.05, 0.36, 1.45);
  add(mat4().makeTranslation(0, -0.12, 0), 2.2, 0.1, 0.12, [0.3, 0.22, 0.15]); // the axle beam
  // the wheel still on (right side)
  const wheel = (M) => {
    const rim = new THREE.TorusGeometry(0.48, 0.045, 5, 18);
    rim.applyMatrix4(M);
    parts.push(clean(paint(rim, [0.3, 0.23, 0.16], 0.08, R)));
    parts.push(cyl(0.09, 0.09, 0.16, 8, M.clone().multiply(mat4().makeRotationX(Math.PI / 2)).multiply(mat4().makeTranslation(0, -0.08, 0)), [0.25, 0.2, 0.15], R));
    for (let k = 0; k < 8; k++) parts.push(box(0.035, 0.9, 0.035, M.clone().multiply(mat4().makeRotationZ((k / 8) * Math.PI)), WOOD, R, 0.06));
  };
  wheel(bed.clone().multiply(mat4().makeTranslation(0, -0.14, 0.84)));
  // the lost wheel lies flat beside the cart, half in the grass
  const lw = place(x - 1.6, y + 1.2, ground(x - 1.6, y + 1.2) + 0.06, c.yaw + 40, Math.PI / 2 - 0.08, 0);
  wheel(lw);
  // the shafts rest on the ground in front
  for (const s of [-0.45, 0.45]) {
    const M = bed.clone().multiply(mat4().compose(V.set(1.2, -0.05, s), Q.setFromEuler(E.set(0, 0, -0.42)), S.set(1, 1, 1)));
    parts.push(box(2.0, 0.07, 0.07, M.multiply(mat4().makeTranslation(0.95, 0, 0)), WOOD, R));
  }
  // a split cask and a sack left in the bed
  parts.push(cyl(0.22, 0.22, 0.5, 9, bed.clone().multiply(mat4().compose(V.set(-0.5, 0.06, -0.2), Q.setFromEuler(E.set(Math.PI / 2, 0, 0.3)), S.set(1, 1, 1))), [0.33, 0.24, 0.15], R));
  parts.push(box(0.5, 0.25, 0.35, bed.clone().multiply(mat4().compose(V.set(0.4, 0.14, 0.25), Q.setFromEuler(E.set(0, 0.4, 0.1)), S.set(1, 1, 1))), [0.48, 0.42, 0.3], R));
  return parts;
}

/** The dead traveller: a cloaked shape face-down in the grass, the hood over the skull, a staff and a satchel beside. */
function bodyPiece(b, ground) {
  const R = rng(733);
  const parts = [];
  const [x, y] = b.at;
  const g0 = ground(x, y);
  const M = place(x, y, g0 + 0.12, b.yaw);
  const cloak = new THREE.CapsuleGeometry(0.24, 1.05, 4, 9);
  cloak.rotateZ(Math.PI / 2);
  cloak.scale(1, 0.5, 1.15);
  const p = cloak.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.03 * Math.sin(p.getX(i) * 9) + (p.getY(i) < 0 ? 0 : 0.02 * Math.cos(p.getZ(i) * 13)));
  cloak.computeVertexNormals();
  cloak.applyMatrix4(M);
  parts.push(clean(paint(cloak, [0.19, 0.21, 0.17], 0.1, R)));
  // the cloak spread on the ground
  const sp = new THREE.CircleGeometry(0.75, 10);
  sp.rotateX(-Math.PI / 2);
  sp.scale(1.3, 1, 0.8);
  sp.applyMatrix4(place(x, y, g0 + 0.04, b.yaw + 90));
  parts.push(clean(paint(sp, [0.16, 0.18, 0.14], 0.08, R)));
  // the skull under the hood's edge, a bony hand
  const skull = new THREE.SphereGeometry(0.11, 8, 6);
  skull.scale(1, 0.9, 1.15);
  skull.applyMatrix4(M.clone().multiply(mat4().makeTranslation(0.82, 0.02, 0.05)));
  parts.push(clean(paint(skull, [0.72, 0.68, 0.58], 0.06, R)));
  for (let k = 0; k < 4; k++) parts.push(cyl(0.012, 0.01, 0.12, 4, M.clone().multiply(mat4().compose(V.set(0.55 + k * 0.02, -0.04, 0.42 + k * 0.03), Q.setFromEuler(E.set(Math.PI / 2, 0, 0.2 * k)), S.set(1, 1, 1))), [0.7, 0.66, 0.56], R));
  // the staff and the satchel
  parts.push(cyl(0.025, 0.02, 1.55, 5, place(x + 0.5, y - 0.6, g0 + 0.04, b.yaw + 20, 0, 89 * DEG), WOOD, R));
  parts.push(box(0.3, 0.12, 0.22, place(x - 0.45, y + 0.45, g0 + 0.08, b.yaw - 30, 0.1, 0.05), [0.35, 0.26, 0.16], R));
  return parts;
}

// ----------------------------------------------------------------------------------------------- crows
function crowGeometries() {
  const R = rng(5);
  // the body along +z (head forward), ~0.45 m long
  const body = new THREE.OctahedronGeometry(0.1, 1);
  body.scale(0.9, 0.85, 2.0);
  const head = new THREE.SphereGeometry(0.065, 6, 5);
  head.translate(0, 0.05, 0.2);
  const beak = new THREE.ConeGeometry(0.025, 0.09, 4);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, 0.04, 0.29);
  const tail = new THREE.PlaneGeometry(0.12, 0.16);
  tail.rotateX(-Math.PI / 2 + 0.15);
  tail.translate(0, 0.01, -0.25);
  const b = mergeGeometries([body, head, beak, tail].map((g) => clean(paint(g, [0.06, 0.06, 0.07], 0.15, R))));
  // one wing: a fan from the shoulder (x = 0) outwards to +x, 0.38 m
  const wing = new THREE.BufferGeometry();
  const P = [0, 0, 0.07, 0.38, 0, 0.02, 0.3, 0, -0.1, 0, 0, 0.07, 0.3, 0, -0.1, 0, 0, -0.08];
  wing.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  wing.computeVertexNormals();
  paint(wing, [0.05, 0.05, 0.06], 0, null);
  return { body: b, wing };
}

export async function createField(ctx, o) {
  const { scene, data, mapGround, atmos, dressing, phys, hero } = o;
  const root = new THREE.Group();
  root.name = 'w20h-field';
  scene.add(root);
  const stats = { bushes: data.bushes.length, near: 0, far: 0, pieces: 0, piecesDrawn: 0, triangles: 0, crows: 0, crowsFlying: 0, takeoffs: 0, gusts: 0, colliders: 0, updateMs: 0 };

  // --- bushes ------------------------------------------------------------------------------------------------------
  const bushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  bushMat.name = 'w20h-bush';
  const geoNear = bushGeometry(true);
  const geoFar = bushGeometry(false);
  const N = data.bushes.length;
  const near = new THREE.InstancedMesh(geoNear, bushMat, N);
  const far = new THREE.InstancedMesh(geoFar, bushMat, N);
  near.name = 'w20h-bushes-near';
  far.name = 'w20h-bushes-far';
  for (const m of [near, far]) {
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(m);
  }
  near.castShadow = true;
  far.castShadow = false;
  const bush = data.bushes.map(([x, y, s, yaw, kind], i) => {
    const h = mapGround(x, y) - 0.12 * s;
    const sy = kind === 1 ? 1.25 : 0.85 + ((i * 0.37) % 0.3);
    const M = place(x, y, h, yaw, 0, 0, s, s * sy, s);
    // broom: brighter, yellower green; gorse: darker, varied
    const tint = kind === 1 ? new THREE.Color().setRGB(1.12, 1.18, 0.82) : new THREE.Color().setRGB(0.88 + ((i * 0.61) % 0.25), 0.9 + ((i * 0.29) % 0.2), 0.9);
    return { x, y, X: x, Z: -y, H: h, M, tint, r: 0.9 * s };
  });
  // every instance in both LODs for the warm-up (both programs and the shadow depth program compile at the load)
  bush.forEach((b, i) => {
    near.setMatrixAt(i, b.M);
    far.setMatrixAt(i, b.M);
    near.setColorAt(i, b.tint);
    far.setColorAt(i, b.tint);
  });
  near.count = N;
  far.count = N;
  // thinner grass under the bushes
  if (dressing?.grass) for (const b of bush) dressing.grass.exclude(b.X, b.Z, b.r * 0.8, { value: 0.35, soft: 0.4 });

  // --- set pieces: one merged mesh per site ---------------------------------------------------------------------------
  const pieceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  pieceMat.name = 'w20h-pieces';
  const pieces = [];
  const addPiece = (id, parts, castShadow = true) => {
    const g = mergeGeometries(parts);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, pieceMat);
    m.name = `w20h-${id}`;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
    pieces.push({ id, mesh: m, c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius });
    stats.triangles += g.attributes.position.count / 3;
  };
  for (const t of data.trees) addPiece(t.id.replace('w20h-', ''), deadTree(t, mapGround));
  const ruinsBySite = new Map();
  for (const r of data.ruins) {
    const k = Math.hypot(r.at[0] - data.sites.find((s) => s.id === 'ruinRidge').at[0], r.at[1] - data.sites.find((s) => s.id === 'ruinRidge').at[1]) < 15 ? 'ruin-ridge' : 'ruin-hollow';
    if (!ruinsBySite.has(k)) ruinsBySite.set(k, []);
    ruinsBySite.get(k).push(...ruinPiece(r, mapGround));
  }
  for (const [k, parts] of ruinsBySite) addPiece(k, parts);
  addPiece('camp', campPiece(data.camp, mapGround));
  addPiece('cart', cartPiece(data.cart, mapGround));
  addPiece('body', bodyPiece(data.body, mapGround));
  stats.pieces = pieces.length;
  if (dressing?.grass) {
    const ex = (at, r, v = 0) => dressing.grass.exclude(at[0], -at[1], r, { value: v, soft: 0.5 });
    ex(data.camp.at, 1.4, 0);
    ex([data.camp.at[0] + 2.4, data.camp.at[1] - 0.1], 1.3, 0.3);
    ex(data.cart.at, 1.6, 0.3);
    ex(data.body.at, 1.0, 0.4);
    for (const r of data.ruins) ex(r.at, Math.max(0.6, r.len * 0.4), 0.4);
  }

  // --- colliders (the hero and the enemies) — the nav grid has the same footprints (tools/navbake) ---------------------
  const colliders = [];
  if (phys?.statics && data.blocks?.length) {
    const meshes = data.blocks.map((b) => {
      const g = new THREE.BoxGeometry(b.depth, b.h, b.len).toNonIndexed();
      const m = new THREE.Mesh(g);
      const gy = mapGround(b.at[0], b.at[1]);
      m.matrixAutoUpdate = false;
      m.matrix.copy(place(b.at[0], b.at[1], gy + b.h / 2 - 0.15, b.yaw));
      m.matrixWorld.copy(m.matrix);
      m.name = `collider-${b.id}`;
      return m;
    });
    colliders.push(phys.statics.addMeshes(meshes, { cat: CAT.SOLID, name: 'w20h-field' }));
    stats.colliders = meshes.length;
  }

  // --- mist: the field's hollows (world X, Z) --------------------------------------------------------------------
  if (atmos?.mist?.addAnchors && data.mist?.length) atmos.mist.addAnchors(data.mist.map(([x, y]) => [x, -y]));

  // --- crows ---------------------------------------------------------------------------------------------------------
  const cg = crowGeometries();
  const crowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  crowMat.name = 'w20h-crow';
  const crows = [];
  const RC = rng(9001);
  for (const p of data.perches) {
    for (let k = 0; k < p.n; k++) {
      const a = RC() * Math.PI * 2;
      const off = p.n > 1 ? 0.35 + RC() * 0.5 : 0;
      const px = p.at[0] + Math.sin(a) * off, py = p.at[1] + Math.cos(a) * off;
      crows.push({ perch: p.id, home: { x: px, y: py, h: mapGround(p.at[0], p.at[1]) + p.h + (p.h > 1 ? RC() * 0.6 : 0) }, x: 0, y: 0, h: 0, yaw: RC() * 360, state: 'perch', t: 0, vx: 0, vy: 0, vh: 0, ang: 0, rad: 0, cx: 0, cy: 0, ch: 0, flap: RC(), away: 0, hop: 2 + RC() * 4 });
    }
  }
  for (const c of crows) Object.assign(c, { x: c.home.x, y: c.home.y, h: c.home.h });
  const NC = crows.length;
  const crowBody = new THREE.InstancedMesh(cg.body, crowMat, NC);
  const wingL = new THREE.InstancedMesh(cg.wing, crowMat, NC);
  const wingR = new THREE.InstancedMesh(cg.wing, crowMat, NC);
  for (const m of [crowBody, wingL, wingR]) {
    m.frustumCulled = false;
    m.castShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(m);
  }
  crowBody.name = 'w20h-crows';
  stats.crows = NC;
  const MB = new THREE.Matrix4();
  const MW = new THREE.Matrix4();
  function poseCrow(i, c, wingDeg, fold) {
    const yaw = c.yaw * DEG;
    E.set(c.pitch || 0, -yaw + Math.PI, c.bank || 0, 'YXZ');
    Q.setFromEuler(E);
    MB.compose(V.set(c.x, c.h + 0.1, -c.y), Q, S.set(1, 1, 1));
    crowBody.setMatrixAt(i, MB);
    // the wings: a flap angle about the body's long axis; folded on a perch (swept back, along the body)
    const w = wingDeg * DEG;
    MW.copy(MB).multiply(mat4().compose(V.set(0.05, 0.04, 0.02), Q.setFromEuler(E.set(0, fold * 1.2, w)), S.set(1 - fold * 0.55, 1, 1)));
    wingR.setMatrixAt(i, MW);
    MW.copy(MB).multiply(mat4().compose(V.set(-0.05, 0.04, 0.02), Q.setFromEuler(E.set(0, -fold * 1.2, Math.PI - w)), S.set(1 - fold * 0.55, 1, 1)));
    wingL.setMatrixAt(i, MW);
  }
  crows.forEach((c, i) => poseCrow(i, c, 0, 1));

  // --- wind ----------------------------------------------------------------------------------------------------------
  const WIND = { morning: 1.0, noon: 1.15, mist: 0.45, night: 0.8 };
  const RW = rng(77);
  let clock = 0;
  let gustAt = 12 + RW() * 10;
  let windNow = 1;

  // --- per frame -------------------------------------------------------------------------------------------------
  const camP = new THREE.Vector3();
  let lastBushX = Infinity, lastBushZ = Infinity, lastMaxD = -1;
  const heroAt = { x: 0, y: 0 };
  function updateBushes(maxD) {
    let nn = 0, nf = 0;
    const farR = Math.min(FAR_M, maxD);
    for (let i = 0; i < N; i++) {
      const b = bush[i];
      const d = Math.hypot(b.X - camP.x, b.Z - camP.z);
      if (d < NEAR_M) {
        near.setMatrixAt(nn, b.M);
        near.setColorAt(nn, b.tint);
        nn++;
      } else if (d < farR) {
        far.setMatrixAt(nf, b.M);
        far.setColorAt(nf, b.tint);
        nf++;
      }
    }
    near.count = nn;
    far.count = nf;
    for (const m of [near, far]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    stats.near = nn;
    stats.far = nf;
  }
  function flee(c, fromX, fromY) {
    c.state = 'flee';
    c.t = 0;
    const dx = c.x - fromX, dy = c.y - fromY;
    const d = Math.hypot(dx, dy) || 1;
    c.vx = (dx / d) * 5 + (RC() - 0.5) * 2;
    c.vy = (dy / d) * 5 + (RC() - 0.5) * 2;
    c.vh = 3.2 + RC() * 1.2;
    c.cx = c.home.x;
    c.cy = c.home.y;
    c.ch = c.home.h + 11 + RC() * 6;
    c.rad = CROW.circleMin + RC() * (CROW.circleMax - CROW.circleMin);
    c.ang = Math.atan2(c.x - c.cx, c.y - c.cy);
    stats.takeoffs++;
  }
  function stepCrows(dt) {
    const hx = heroAt.x, hy = heroAt.y;
    const f = hero?.fighter;
    const loud = !!f && (f.sprintFrames > 0 || (f.act && f.act.kind === 'attack'));
    let flying = 0;
    let spooked = null;
    for (let i = 0; i < NC; i++) {
      const c = crows[i];
      c.t += dt;
      let wing = 0;
      let fold = 0;
      if (c.state === 'perch') {
        fold = 1;
        // now and then it turns on its perch
        c.hop -= dt;
        if (c.hop < 0) {
          c.hop = 2 + RC() * 5;
          c.yaw += (RC() - 0.5) * 120;
        }
        c.pitch = Math.sin(c.t * 1.3 + i) * 0.06;
        const near2 = CROW.near * (loud ? 1.6 : 1);
        if (Math.hypot(hx - c.x, hy - c.y) < near2) spooked = c.perch;
      } else if (c.state === 'flee') {
        flying++;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.h += c.vh * dt;
        c.vh = Math.max(0.8, c.vh - 1.2 * dt);
        c.yaw = Math.atan2(c.vx, c.vy) / DEG;
        c.pitch = -0.35;
        c.bank = 0;
        wing = 55 * Math.sin(c.t * CROW.wingHz * Math.PI * 2 + c.flap * 6);
        if (c.t > CROW.flee) {
          c.state = 'circle';
          c.t = 0;
          c.ang = Math.atan2(c.x - c.cx, c.y - c.cy);
        }
      } else if (c.state === 'circle') {
        flying++;
        const w = (5.5 / c.rad) * (i % 2 ? 1 : -1);
        c.ang += w * dt;
        const tx = c.cx + Math.sin(c.ang) * c.rad, ty = c.cy + Math.cos(c.ang) * c.rad;
        const k = 1 - Math.exp(-dt * 1.5);
        c.x += (tx - c.x) * k;
        c.y += (ty - c.y) * k;
        c.h += (c.ch + Math.sin(c.t * 0.7 + i) * 1.5 - c.h) * k;
        c.yaw = Math.atan2(Math.cos(c.ang) * w, -Math.sin(c.ang) * w) / DEG;
        c.bank = -Math.sign(w) * 0.45;
        c.pitch = 0;
        // glide with a few beats
        const beat = Math.sin(c.t * CROW.glideHz * Math.PI * 2 + c.flap * 6);
        wing = beat > 0.4 ? 40 * Math.sin(c.t * CROW.wingHz * Math.PI * 2) : 8;
        // back to the perch when the hero has gone and it has circled a while
        if (c.t > 8 && Math.hypot(hx - c.home.x, hy - c.home.y) > CROW.back) {
          c.state = 'land';
          c.t = 0;
        }
      } else if (c.state === 'land') {
        flying++;
        const dx = c.home.x - c.x, dy = c.home.y - c.y, dh = c.home.h - c.h;
        const d = Math.hypot(dx, dy, dh);
        const sp = Math.min(6, 1 + d * 0.6);
        if (d < 0.08) {
          c.x = c.home.x;
          c.y = c.home.y;
          c.h = c.home.h;
          c.state = 'perch';
          c.t = 0;
          c.bank = 0;
        } else {
          c.x += (dx / d) * sp * dt;
          c.y += (dy / d) * sp * dt;
          c.h += (dh / d) * sp * dt;
          c.yaw = Math.atan2(dx, dy) / DEG;
          c.bank = 0;
          c.pitch = 0.15;
          wing = d < 2 ? 50 * Math.sin(c.t * 9 * Math.PI * 2) : 10 + 30 * Math.max(0, Math.sin(c.t * CROW.glideHz * Math.PI * 2));
        }
        // the hero is back: up again
        if (Math.hypot(hx - c.x, hy - c.y) < CROW.near) flee(c, hx, hy);
      }
      poseCrow(i, c, wing, fold);
    }
    if (spooked) {
      // the whole perch goes up together, a caw for the sound work ('area:crows')
      let at = null;
      for (const c of crows) {
        if (c.perch === spooked && c.state === 'perch') {
          flee(c, hx, hy);
          at = c;
        }
      }
      if (at) ctx.bus?.emit('area:crows', { perch: spooked, x: at.x, y: at.y, h: at.h });
    }
    stats.crowsFlying = flying;
    for (const m of [crowBody, wingL, wingR]) m.instanceMatrix.needsUpdate = true;
  }

  const api = {
    root,
    stats,
    crows,
    pieces,
    bushes: bush,
    near,
    far,
    /** Every render frame, after the camera moved (the scene's onBeforeRender). */
    update(camera, dtS = 1 / 60) {
      const t0 = performance.now();
      const dt = Math.min(0.1, Math.max(0, dtS));
      clock += dt;
      camera.getWorldPosition(camP);
      const maxD = atmos?.params?.maxDistance ?? Infinity;
      // the bush LODs: re-sorted when the camera moved 1.5 m or the fog distance changed (a cheap loop over ~350)
      if (Math.hypot(camP.x - lastBushX, camP.z - lastBushZ) > 1.5 || maxD !== lastMaxD) {
        lastBushX = camP.x;
        lastBushZ = camP.z;
        lastMaxD = maxD;
        updateBushes(maxD);
      }
      // set pieces beyond the fog are not drawn
      let drawn = 0;
      for (const p of pieces) {
        const v = Math.hypot(p.c.x - camP.x, p.c.z - camP.z) - p.r < Math.min(FAR_M + 40, maxD);
        p.mesh.visible = v;
        if (v) drawn++;
      }
      stats.piecesDrawn = drawn;
      // crows (visual only: real time)
      if (hero) {
        heroAt.x = hero.actor.x;
        heroAt.y = -hero.actor.z;
      }
      stepCrows(dt);
      // wind: the grass sway of the time of day and a strong gust now and then
      const st = atmos?.time?.state || 'morning';
      let k = WIND[st] ?? 1;
      if (clock > gustAt) {
        const gp = (clock - gustAt) / 3.2;
        if (gp >= 1) {
          gustAt = clock + 20 + RW() * 15;
          stats.gusts++;
        } else k *= 1 + 0.75 * Math.sin(gp * Math.PI) ** 2;
      }
      if (Math.abs(k - windNow) > 0.002) {
        windNow += (k - windNow) * Math.min(1, dt * 3);
        dressing?.grass?.setWind?.(windNow);
      }
      stats.wind = +windNow.toFixed(2);
      stats.updateMs = performance.now() - t0;
    },
    dispose() {
      root.removeFromParent();
      for (const c of colliders) phys.statics.remove(c);
      for (const m of [near, far, crowBody, wingL, wingR]) m.dispose?.();
      geoNear.dispose();
      geoFar.dispose();
      cg.body.dispose();
      cg.wing.dispose();
      for (const p of pieces) p.mesh.geometry.dispose();
      for (const m of [bushMat, pieceMat, crowMat]) m.dispose();
    },
  };
  return api;
}
