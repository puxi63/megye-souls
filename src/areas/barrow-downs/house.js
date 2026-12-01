// Bombadil's house, its yard and garden (TERV 3.2 Z01, E-15, D-37; W-20a): built from area.json `house` at load —
// the hall (20 x 7 m, 2.6 m to the ceiling), thick dry-stone walls, a thatched gable roof (4 m), the hearth of Tűz-1
// on the east wall with its chimney, two north windows to the downs, the north door onto the flagged yard, the table
// with bread and honey, two benches, and the garden's low dry-stone wall with its gate. No NPC models (D-37).
//
//   const house = buildHouse(ctx, { scene, phys, rig, grass, terrain, data: area.house });
//   house.floorY                 // the hall floor (world Y)
//   house.root / house.stats     // { draws, triangles, colliders }
//
// Every surface is a hexahedron (8 corners: boxes, roof slabs, gable wedges, wall pieces that follow the ground) with
// planar texture coordinates from the world position (1 texture period = 2 m), merged per material: stone, thatch,
// wood, flagstone (one MeshStandardMaterial program, four draws) and a vertex-coloured one for the small things on the
// table. The colliders are the same hexahedra (one SOLID static), the hall is a camera zone with its ceiling (W-07).
// Everything is created before the warm-up (TERV 8.4: no program compiled mid-play).
import * as THREE from 'three';
import { CAT } from '../../phys/math.js';

/** Texture period (m) of every procedural texture here. */
const PERIOD = 2;

// ------------------------------------------------------------------------------------------------ textures

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A seeded 512² sRGB texture from a per-texel colour function f(u, v, rnd) → [r, g, b] (0…255). */
function makeTexture(f, seed, aniso) {
  const N = 256;
  const d = new Uint8Array(N * N * 4);
  const rnd = rng(seed);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const c = f(x / N, y / N, rnd);
      const i = (y * N + x) * 4;
      d[i] = Math.max(0, Math.min(255, c[0]));
      d[i + 1] = Math.max(0, Math.min(255, c[1]));
      d[i + 2] = Math.max(0, Math.min(255, c[2]));
      d[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** A smooth value noise on a wrapped lattice (period 1 in u, v). */
function lattice(seed, n) {
  const r = rng(seed);
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * n;
    const y = (((v % 1) + 1) % 1) * n;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = g[(y0 % n) * n + (x0 % n)], b = g[(y0 % n) * n + ((x0 + 1) % n)];
    const c = g[((y0 + 1) % n) * n + (x0 % n)], d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/** Dry-stone courses (pale limestone, lime-washed joints): 2 m × 2 m = 5 courses of irregular blocks. */
function stoneTex(aniso) {
  const n1 = lattice(11, 16);
  const n2 = lattice(12, 64);
  const courses = 5;
  const offs = [0.13, 0.61, 0.32, 0.87, 0.45];
  return makeTexture((u, v) => {
    const row = Math.floor(v * courses);
    const fy = v * courses - row;
    const bw = row % 2 ? 0.26 : 0.21;
    const uu = u + offs[row % offs.length];
    const col = Math.floor(uu / bw);
    const fx = uu / bw - col;
    const edge = Math.min(fx * bw * courses, (1 - fx) * bw * courses, fy, 1 - fy);
    const joint = edge < 0.05 ? 0.62 : edge < 0.09 ? 0.86 : 1;
    const tone = 0.86 + 0.14 * Math.sin(col * 12.9898 + row * 78.233);
    const n = 0.8 + 0.2 * n1(u, v) + 0.12 * (n2(u, v) - 0.5);
    const k = tone * n * joint;
    return [196 * k, 189 * k, 172 * k];
  }, 1101, aniso);
}

/** Thatch: long straw streaks down the slope (v), weathered grey-brown with darker bands. */
function thatchTex(aniso) {
  const n1 = lattice(21, 128);
  const n2 = lattice(22, 8);
  return makeTexture((u, v) => {
    const streak = n1(u * 1.0, v * 0.06);
    const band = 0.85 + 0.15 * Math.sin(v * Math.PI * 2 * 6 + n2(u, v) * 3);
    const k = (0.62 + 0.38 * streak) * band * (0.85 + 0.3 * n2(u, v));
    return [128 * k, 108 * k, 74 * k];
  }, 1201, aniso);
}

/** Wood: planks 0.25 m wide along u with grain. */
function woodTex(aniso) {
  const n1 = lattice(31, 64);
  return makeTexture((u, v) => {
    const plank = Math.floor(v * 8);
    const fv = v * 8 - plank;
    const gap = fv < 0.04 ? 0.55 : 1;
    const grain = 0.82 + 0.18 * Math.sin((u * 40 + n1(u * 0.3, v) * 6 + plank * 3.1) * Math.PI);
    const tone = 0.85 + 0.15 * Math.sin(plank * 7.31);
    const k = gap * grain * tone;
    return [112 * k, 80 * k, 54 * k];
  }, 1301, aniso);
}

/** Flagstones: irregular slabs with grassy joints. */
function flagTex(aniso) {
  const n1 = lattice(41, 16);
  return makeTexture((u, v, rnd) => {
    const cells = 3;
    const cx = u * cells;
    const cy = v * cells + (Math.floor(cx) % 2) * 0.5;
    const fx = cx - Math.floor(cx);
    const fy = cy - Math.floor(cy);
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const tone = 0.82 + 0.18 * Math.sin(Math.floor(cx) * 3.7 + Math.floor(cy) * 9.1);
    const n = 0.85 + 0.15 * n1(u, v) + (rnd() - 0.5) * 0.08;
    if (edge < 0.035) return [70, 84, 52];
    const k = tone * n;
    return [150 * k, 146 * k, 134 * k];
  }, 1401, aniso);
}

// ------------------------------------------------------------------------------------------------ geometry

/** Map point (x east, y north, h up) → world vector. */
export const W = (x, y, h) => [x, h, -y];

/**
 * A mesh builder: hexahedra with planar world UVs (and an optional vertex colour), plus their collider triangles.
 * Corners (world [X, Y, Z]): 0-3 bottom, 4-7 top, each ring counter-clockwise seen from above.
 */
export function builder() {
  const pos = [];
  const nrm = [];
  const uv = [];
  const col = [];
  const tris = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  function quad(p0, p1, p2, p3, colour, collide) {
    a.fromArray(p1).sub(b.fromArray(p0));
    c.fromArray(p3).sub(b);
    n.crossVectors(a, c);
    if (n.lengthSq() < 1e-12) {
      // a degenerate first corner (a gable wedge): take the normal from the other diagonal
      a.fromArray(p2).sub(b.fromArray(p1));
      c.fromArray(p0).sub(b);
      n.crossVectors(c, a).negate();
      if (n.lengthSq() < 1e-12) return;
    }
    n.normalize();
    // planar UVs: the ground plane for flat faces, else (along the wall, height)
    const flat = Math.abs(n.y) > 0.7;
    if (!flat) t.set(-n.z, 0, n.x).normalize();
    const UV = (p) => (flat ? [p[0] / PERIOD, p[2] / PERIOD] : [(p[0] * t.x + p[2] * t.z) / PERIOD, p[1] / PERIOD]);
    for (const p of [p0, p1, p2, p0, p2, p3]) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(n.x, n.y, n.z);
      uv.push(...UV(p));
      if (colour) col.push(colour[0], colour[1], colour[2]);
    }
    if (collide) tris.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  }
  /** A hexahedron from 8 world corners (bottom ring 0-3, top ring 4-7, counter-clockwise from above). */
  function hexa(v, { colour = null, collide = true, skipBottom = true } = {}) {
    quad(v[4], v[5], v[6], v[7], colour, collide); // top (CCW from above → normal up with this winding in world)
    if (!skipBottom) quad(v[3], v[2], v[1], v[0], colour, collide);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(v[i], v[j], v[j + 4], v[i + 4], colour, collide);
    }
  }
  /** An axis-aligned box in MAP coordinates. */
  function box(x0, x1, y0, y1, h0, h1, o) {
    // map CCW from above (x east, y north) = (x0,y0) (x1,y0) (x1,y1) (x0,y1); world Z = -y keeps the ring CCW seen
    // from +Y when listed as below (the X/Z handedness flip is undone by the -y)
    const ring = (h) => [W(x0, y0, h), W(x1, y0, h), W(x1, y1, h), W(x0, y1, h)];
    hexa([...ring(h0), ...ring(h1)].map((p) => p), o);
  }
  return { pos, nrm, uv, col, tris, quad, hexa, box };
}

/** Fixes the winding so that every face's normal points away from the box centre (cheap, per builder). */
export function toGeometry(B, colours = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
  if (colours) g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------------------------ the house

/**
 * @param {object} ctx
 * @param {object} o  { scene, phys, rig (camera rig, optional), grass (optional), ground(x, y) → h (map), data: area.json house }
 */
export function buildHouse(ctx, o) {
  const D = o.data;
  const ground = o.ground;
  const scene = o.scene;
  const soft = !!ctx.softwareRenderer;
  const aniso = soft ? 1 : Math.min(4, ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  const root = new THREE.Group();
  root.name = 'bombadil-house';

  const stone = builder();
  const thatch = builder();
  const wood = builder();
  const flag = builder();
  const small = builder();

  const F = D.floor;
  const C = F + D.ceiling;
  const T = C + 0.35; // wall top (the ceiling's beams sit in the wall)
  const [fx0, fx1] = D.footprint.x;
  const [fy0, fy1] = D.footprint.y;
  const [hx0, hx1] = D.hall.x;
  const [hy0, hy1] = D.hall.y;
  const G0 = Math.min(ground(fx0, fy0), ground(fx1, fy0), ground(fx0, fy1), ground(fx1, fy1), F - 0.3) - 0.6;

  // --- the floor slab (stone foundation outside the hall, planks inside) and the ceiling
  stone.box(fx0, fx1, fy0, fy1, G0, F - 0.02);
  wood.box(hx0, hx1, hy0, hy1, F - 0.02, F, { collide: false });
  wood.box(hx0, hx1, hy0, hy1, C, C + 0.3, { skipBottom: false });

  // --- walls: south, west block, east, north (with the door and the windows cut out)
  stone.box(fx0, fx1, fy0, hy0, G0, T);
  stone.box(fx0, hx0, hy0, hy1, G0, T);
  stone.box(hx1, fx1, hy0, hy1, G0, T);
  const cuts = [{ x: D.door.x, h0: F, h1: F + D.door.h }, ...D.windows.map((w) => ({ x: w.x, h0: F + w.sill, h1: F + w.top }))].sort((p, q) => p.x[0] - q.x[0]);
  let x = fx0;
  for (const c of cuts) {
    stone.box(x, c.x[0], hy1, fy1, G0, T);
    if (c.h0 > F + 0.01) stone.box(c.x[0], c.x[1], hy1, fy1, G0, c.h0);
    stone.box(c.x[0], c.x[1], hy1, fy1, c.h1, T);
    // the wooden frame (lintel and sill)
    wood.box(c.x[0] - 0.06, c.x[1] + 0.06, hy1 - 0.04, fy1 + 0.04, c.h1, c.h1 + 0.14, { collide: false });
    if (c.h0 > F + 0.01) wood.box(c.x[0] - 0.04, c.x[1] + 0.04, hy1 - 0.08, fy1 + 0.1, c.h0 - 0.06, c.h0, { collide: false });
    x = c.x[1];
  }
  stone.box(x, fx1, hy1, fy1, G0, T);
  // the window bars (two thin mullions: light comes in, nothing walks through)
  for (const w of D.windows) {
    const m = (w.x[0] + w.x[1]) / 2;
    wood.box(m - 0.04, m + 0.04, hy1 + 0.4, hy1 + 0.5, F + w.sill, F + w.top);
    wood.box(w.x[0], w.x[1], hy1 + 0.4, hy1 + 0.5, F + (w.sill + w.top) / 2 - 0.03, F + (w.sill + w.top) / 2 + 0.03, { collide: false });
  }
  // the door step
  stone.box(D.door.x[0] - 0.2, D.door.x[1] + 0.2, fy1, fy1 + 0.6, G0 + 0.3, F - 0.1);

  // --- the hearth (Tűz-1): jambs, mantel, hearth stone; the chimney breast in the east wall
  const H = D.hearth;
  const hm = (H.y[0] + H.y[1]) / 2;
  stone.box(H.x[0], H.x[1], H.y[0], H.y[0] + 0.5, F, F + H.h);
  stone.box(H.x[0], H.x[1], H.y[1] - 0.5, H.y[1], F, F + H.h);
  stone.box(H.x[0] - 0.15, H.x[1], H.y[0] - 0.1, H.y[1] + 0.1, F + H.h, F + H.h + H.mantel);
  stone.box(H.x[0] + 0.3, H.x[1], H.y[0] + 0.5, H.y[1] - 0.5, F + H.h + H.mantel, C);
  stone.box(H.x[0] - 0.6, H.x[1], H.y[0], H.y[1], F, F + 0.06, { collide: false });
  // the soot-dark back of the fireplace
  small.box(H.x[1] - 0.05, H.x[1], H.y[0] + 0.5, H.y[1] - 0.5, F, F + H.h, { colour: [0.05, 0.045, 0.04], collide: false });

  // --- the roof: two thatch slabs from the eaves to the ridge, the gables in stone, the chimney through it
  const R = D.roof;
  const oh = R.overhang;
  const ym = (fy0 + fy1) / 2;
  const ridge = T + R.rise;
  const ex0 = fx0 - oh, ex1 = fx1 + oh;
  const eaveS = fy0 - oh, eaveN = fy1 + oh;
  const slope = R.rise / (ym - fy0);
  const eaveH = T - oh * slope;
  const th = R.thick;
  // south slab: bottom ring (eave → ridge), top ring lifted by the thickness
  const slab = (yEave, sgn) => {
    const lift = th / Math.cos(Math.atan(slope));
    const b = [W(ex0, yEave, eaveH), W(ex1, yEave, eaveH), W(ex1, ym, ridge), W(ex0, ym, ridge)];
    const t = b.map((p) => [p[0], p[1] + lift, p[2]]);
    const v = sgn > 0 ? [...b, ...t] : [b[1], b[0], b[3], b[2], t[1], t[0], t[3], t[2]];
    thatch.hexa(v, { skipBottom: false });
  };
  slab(eaveS, 1);
  slab(eaveN, -1);
  // gables (triangular stone walls at the two ends), as wedges with the ridge edge collapsed
  for (const [g0, g1] of [[fx0, fx0 + 0.6], [fx1 - 0.6, fx1]]) {
    const b = [W(g0, fy0, T), W(g1, fy0, T), W(g1, fy1, T), W(g0, fy1, T)];
    const t = [W(g0, ym - 0.001, ridge), W(g1, ym - 0.001, ridge), W(g1, ym + 0.001, ridge), W(g0, ym + 0.001, ridge)];
    stone.hexa([...b, ...t]);
  }
  // the ridge cap and the chimney
  thatch.box(ex0, ex1, ym - 0.25, ym + 0.25, ridge + th * 0.6, ridge + th * 1.3, { skipBottom: false });
  const CH = D.chimney;
  stone.box(CH.x[0], CH.x[1], CH.y[0], CH.y[1], T - 0.1, ridge + CH.above);
  small.box(CH.x[0] + 0.15, CH.x[1] - 0.15, CH.y[0] + 0.15, CH.y[1] - 0.15, ridge + CH.above, ridge + CH.above + 0.02, { colour: [0.03, 0.03, 0.03], collide: false });

  // --- the furniture: the table, two benches, bread, honey, a bowl, a candle
  const TB = D.table;
  const tTop = F + TB.h;
  wood.box(TB.x[0], TB.x[1], TB.y[0], TB.y[1], tTop - 0.07, tTop, { skipBottom: false });
  for (const lx of [TB.x[0] + 0.12, TB.x[1] - 0.2]) for (const ly of [TB.y[0] + 0.1, TB.y[1] - 0.18]) wood.box(lx, lx + 0.08, ly, ly + 0.08, F, tTop - 0.07);
  for (const bn of D.benches) {
    wood.box(bn.x[0], bn.x[1], bn.y[0], bn.y[1], F + bn.h - 0.06, F + bn.h, { skipBottom: false });
    for (const lx of [bn.x[0] + 0.15, bn.x[1] - 0.23]) wood.box(lx, lx + 0.08, bn.y[0] + 0.1, bn.y[1] - 0.1, F, F + bn.h - 0.06, { collide: false });
  }
  const cx = (TB.x[0] + TB.x[1]) / 2;
  const cy = (TB.y[0] + TB.y[1]) / 2;
  // bread loaves, a honeycomb on a board, a bowl of cream, a candle (vertex colours)
  small.box(cx - 0.75, cx - 0.42, cy - 0.12, cy + 0.08, tTop, tTop + 0.13, { colour: [0.55, 0.36, 0.17], collide: false });
  small.box(cx - 0.36, cx - 0.1, cy - 0.2, cy - 0.02, tTop, tTop + 0.11, { colour: [0.6, 0.4, 0.2], collide: false });
  small.box(cx + 0.05, cx + 0.42, cy - 0.15, cy + 0.12, tTop, tTop + 0.02, { colour: [0.35, 0.24, 0.14], collide: false });
  small.box(cx + 0.1, cx + 0.36, cy - 0.1, cy + 0.07, tTop + 0.02, tTop + 0.05, { colour: [0.95, 0.66, 0.12], collide: false });
  small.box(cx + 0.55, cx + 0.75, cy - 0.05, cy + 0.15, tTop, tTop + 0.08, { colour: [0.92, 0.88, 0.78], collide: false });
  small.box(cx - 0.02, cx + 0.02, cy + 0.32, cy + 0.36, tTop, tTop + 0.2, { colour: [0.93, 0.9, 0.82], collide: false });

  // --- the yard: flagstones (12 x 8 m)
  const Y = D.yard;
  flag.box(Y.x[0], Y.x[1], Y.y[0], Y.y[1], G0 + 0.4, Y.top);

  // --- the garden wall (dry stone, 0.8 m), its pieces following the ground, the gate gap with two posts
  const GW = D.garden;
  const gate = GW.gate;
  const P = GW.wall;
  const ht = GW.thick / 2;
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    const nx = -uy * ht, ny = ux * ht;
    // the gate gap on this edge?
    const gt = (gate.at[0] - a[0]) * ux + (gate.at[1] - a[1]) * uy;
    const gd = Math.abs((gate.at[0] - a[0]) * -uy + (gate.at[1] - a[1]) * ux);
    const hasGate = gd < 0.5 && gt > 0 && gt < len;
    const spans = hasGate ? [[0, gt - gate.width / 2], [gt + gate.width / 2, len]] : [[0, len]];
    for (const [s0, s1] of spans) {
      const n = Math.max(1, Math.ceil((s1 - s0) / 2.2));
      for (let k = 0; k < n; k++) {
        const t0 = s0 + ((s1 - s0) * k) / n, t1 = s0 + ((s1 - s0) * (k + 1)) / n;
        const p0 = [a[0] + ux * t0, a[1] + uy * t0];
        const p1 = [a[0] + ux * t1, a[1] + uy * t1];
        const g0 = ground(...p0), g1 = ground(...p1);
        const top0 = g0 + GW.height + 0.04 * Math.sin(i * 3 + k), top1 = g1 + GW.height + 0.04 * Math.sin(i * 3 + k + 1);
        const ring = (hA, hB) => [W(p0[0] - nx, p0[1] - ny, hA), W(p1[0] - nx, p1[1] - ny, hB), W(p1[0] + nx, p1[1] + ny, hB), W(p0[0] + nx, p0[1] + ny, hA)];
        // (the ring order (−n side first) is CCW from above for a CCW polygon; the reversed winding of a CW edge is
        // harmless: the material is double-sided for the wall pieces)
        stone.hexa([...ring(g0 - 0.4, g1 - 0.4), ...ring(top0, top1)]);
      }
    }
    if (hasGate) {
      for (const s of [-1, 1]) {
        const t0 = gt + (s * gate.width) / 2;
        const px = a[0] + ux * t0, py = a[1] + uy * t0;
        const g = ground(px, py);
        stone.box(px - 0.22, px + 0.22, py - 0.22, py + 0.22, g - 0.3, g + 1.3);
      }
      // the gate leaf, swung open against the wall inside (planks 1.5 x 1.1 m)
      const hx = a[0] + ux * (gt - gate.width / 2), hy = a[1] + uy * (gt - gate.width / 2);
      const ix = -uy, iy = ux; // into the garden (the polygon is counter-clockwise)
      const l = 1.45;
      const ex = hx + ix * l * 0.98 - ux * 0.1, ey = hy + iy * l * 0.98 - uy * 0.1;
      const g = ground(hx, hy);
      const q = [W(hx, hy, g + 0.12), W(ex, ey, g + 0.12), W(ex + ux * 0.06, ey + uy * 0.06, g + 0.12), W(hx + ux * 0.06, hy + uy * 0.06, g + 0.12)];
      wood.hexa([...q, ...q.map((p) => [p[0], p[1] + 1.08, p[2]])], { collide: false, skipBottom: false });
    }
  }

  // --- materials and meshes
  const mats = {
    stone: new THREE.MeshStandardMaterial({ map: stoneTex(aniso), roughness: 0.93, metalness: 0, side: THREE.DoubleSide }),
    thatch: new THREE.MeshStandardMaterial({ map: thatchTex(aniso), roughness: 1, metalness: 0, side: THREE.DoubleSide }),
    wood: new THREE.MeshStandardMaterial({ map: woodTex(aniso), roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
    flag: new THREE.MeshStandardMaterial({ map: flagTex(aniso), roughness: 0.9, metalness: 0 }),
    small: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 }),
  };
  for (const [k, m] of Object.entries(mats)) m.name = `house-${k}`;
  const meshes = [];
  let triangles = 0;
  const add = (B, mat, name, { colours = false, cast = true } = {}) => {
    if (!B.pos.length) return null;
    const m = new THREE.Mesh(toGeometry(B, colours), mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
    meshes.push(m);
    triangles += B.pos.length / 9;
    return m;
  };
  add(stone, mats.stone, 'house-stone');
  add(thatch, mats.thatch, 'house-thatch');
  add(wood, mats.wood, 'house-wood');
  add(flag, mats.flag, 'house-yard', { cast: false });
  add(small, mats.small, 'house-small', { colours: true, cast: false });
  scene.add(root);

  // --- physics: one SOLID static for everything that collides
  const tris = [...stone.tris, ...thatch.tris, ...wood.tris, ...flag.tris];
  const collider = o.phys?.statics ? o.phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'bombadil-house' }) : null;

  // --- the camera zone of the hall (W-07: the ceiling limit from data, the close "small chamber" camera)
  let zone = null;
  if (o.rig?.zones) {
    zone = { cx: (hx0 + hx1) / 2, cz: -(hy0 + hy1) / 2, hx: (hx1 - hx0) / 2, hz: (hy1 - hy0) / 2, yaw: 0, y0: F - 0.5, y1: C, tags: ['smallChamber'], ceiling: C, axisYaw: NaN };
    o.rig.zones.add(zone);
  }

  // --- the grass: none under the house and the yard (discs on a 2.5 m grid over the rectangles)
  if (o.grass) {
    const clear = (x0, x1, y0, y1) => {
      for (let yy = y0 + 1.25; yy < y1 + 1.25; yy += 2.5) for (let xx = x0 + 1.25; xx < x1 + 1.25; xx += 2.5) o.grass.exclude(xx, -yy, 1.8, { value: 0, soft: 0.4 });
    };
    clear(fx0 - 0.6, fx1 + 0.6, fy0 - 0.6, fy1 + 0.6);
    clear(Y.x[0], Y.x[1], Y.y[0], Y.y[1]);
  }

  return {
    root,
    meshes,
    materials: mats,
    collider,
    zone,
    floorY: F,
    ceilingY: C,
    stats: { draws: meshes.length, triangles, colliderTriangles: tris.length / 9 },
    /** Is a map point inside the hall (for the indoor rules: no grass trampler, the camera zone)? */
    inHall: (px, py) => px >= hx0 && px <= hx1 && py >= hy0 && py <= hy1,
    dispose() {
      root.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      for (const m of Object.values(mats)) {
        m.map?.dispose();
        m.dispose();
      }
      if (collider && o.phys?.statics) o.phys.statics.remove(collider);
      if (zone && o.rig?.zones) o.rig.zones.remove(zone);
    },
  };
}

/**
 * The small set pieces of Z02-Z09 that the terrain does not carry (W-20a): the Z02 stone ledge across the path (the
 * tutorial jump, 0.6 m), the ash and charcoal of the Z09 hollow. Returns { root, collider, stats }.
 */
export function buildSetPieces(ctx, o) {
  const { scene, ground, data } = o;
  const aniso = ctx.softwareRenderer ? 1 : Math.min(4, ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  const root = new THREE.Group();
  root.name = 'set-pieces';
  const stone = builder();
  // the ledge: a weathered limestone slab across the path, its top level at 0.6 m above the path's upper side
  const L = data.ledge;
  if (L) {
    const [len, depth, hgt] = L.size;
    const yr = (L.yaw * Math.PI) / 180; // degrees clockwise from north: the slab's long axis
    const ax = Math.sin(yr), ay = Math.cos(yr);
    const bx = ay, by = -ax;
    const [cx, cy] = L.at;
    const corner = (s, t) => [cx + ax * (s * len) / 2 + bx * (t * depth) / 2, cy + ay * (s * len) / 2 + by * (t * depth) / 2];
    const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const gs = cs.map((p) => ground(...p));
    const top = Math.min(...gs) + hgt;
    const bot = Math.min(...gs) - 0.5;
    // CCW from above: (−1,−1) (1,−1) (1,1) (−1,1) in the (a, b) frame is CW when b = a rotated −90°: reverse it
    const ring = (h) => [W(...cs[3], h), W(...cs[2], h), W(...cs[1], h), W(...cs[0], h)];
    stone.hexa([...ring(bot), ...ring(top)]);
    o.ledgeTop = top;
  }
  // W-20b: the stone blocks of the level (area.json `blocks`: K-20's ledge and outcrop): an oriented box each, from
  // `bottom` to `top` (absolute map heights), `size` [length along yaw, depth], yaw degrees clockwise from north
  for (const b of data.blocks || []) {
    const [len, depth] = b.size;
    const yr = ((b.yaw || 0) * Math.PI) / 180;
    const ax = Math.sin(yr), ay = Math.cos(yr);
    const bx = ay, by = -ax;
    const [cx, cy] = b.at;
    const corner = (s, t) => [cx + (ax * s * len) / 2 + (bx * t * depth) / 2, cy + (ay * s * len) / 2 + (by * t * depth) / 2];
    const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    // a slightly narrower top (a weathered edge), the same footprint below
    const top = cs.map(([x, y]) => [cx + (x - cx) * (b.taper ?? 0.94), cy + (y - cy) * (b.taper ?? 0.94)]);
    const ring = (pts, h) => [W(...pts[3], h), W(...pts[2], h), W(...pts[1], h), W(...pts[0], h)];
    stone.hexa([...ring(cs, b.bottom), ...ring(top, b.top)]);
    if (o.grass) o.grass.exclude(cx, -cy, Math.max(len, depth) * 0.6, { value: 0, soft: 0.4 });
  }
  const mat = new THREE.MeshStandardMaterial({ map: stoneTex(aniso), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'setpiece-stone';
  const mesh = new THREE.Mesh(toGeometry(stone), mat);
  mesh.name = 'z02-ledge';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  scene.add(root);
  const collider = o.phys?.statics && stone.tris.length ? o.phys.statics.addTriangles(stone.tris, { cat: CAT.SOLID, name: 'z02-ledge' }) : null;
  if (o.grass && L) o.grass.exclude(L.at[0], -L.at[1], 1.6, { value: 0, soft: 0.4 });
  return {
    root,
    collider,
    ledgeTop: o.ledgeTop ?? null,
    material: mat,
    stats: { draws: 1, triangles: stone.pos.length / 9 },
    dispose() {
      root.removeFromParent();
      mesh.geometry.dispose();
      mat.map?.dispose();
      mat.dispose();
      if (collider && o.phys?.statics) o.phys.statics.remove(collider);
    },
  };
}
