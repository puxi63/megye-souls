// W-46b: the FLAT STYLIZED barrow kit — the interiors of the stylized look (the default 3/4 + stylized game) without the
// W-28 photo textures, matching the Shire buildings' low-poly look (W-32: shape from geometry, colour from flat
// materials with a gentle per-vertex variation).
//
// The baked kit of tools/lightbake/barrowbake.mjs (assets/props/barrow/<id>.bin) stays the source: the same colliders,
// the same baked vertex channels (AO, mouth daylight, sky, cold glow). At load time this module turns its plain
// surfaces into MODELLED forms:
//   - walls (and stair risers, the hall's corbel courses): dry-stone blocks — every wall quad of the kit's 0.5 m grid
//     becomes a block standing 1.5–5 cm proud of the wall, neighbours randomly joined into longer stones (staggered
//     courses), the edges inset by an irregular joint and a small bevel, the face tilted a little;
//   - floors: flagstones (5–16 mm proud, joined in pairs), the joints between them;
//   - ceilings: heavy capstone slabs (3–8 cm down, joined into longer slabs);
//   - the original surface stays BEHIND the stones as the joint (dark packed earth: aVar = JOINT).
// Every other surface (props, mouths, turf, sarsens, doors, pillars) keeps its geometry and only gets the variation
// attribute. The baked channels of a new vertex are interpolated from the source triangle under it (the sides of a
// stone a little darker at its foot), so the lighting of the kit is unchanged.
//
// Pure JS (no three.js): the node QA runs it too.
//
//   import { buildFlatKit, JOINT } from './flatkit.js';
//   const out = buildFlatKit({ pos, nrm /* Int8 ×4 */, bake /* Uint8 ×4 */, mat /* Uint8 */, index }, { seed });
//   out.pos (Float32 ×3) · out.nrm (Int8 ×4) · out.bake (Uint8 ×4) · out.mat (Uint8) · out.vari (Uint8: 0…254 a
//   stone's / a vertex's colour variation, JOINT = the joint surface) · out.index (Uint32) · out.stats

/** aVar value of the joint surface behind the stones. */
export const JOINT = 255;

/** Kit material ids (src/world/barrowkit.js MAT). */
const M_WALL = 0, M_CEIL = 1, M_FLOOR = 2;

/**
 * The stone forms per surface kind: depth (m, how far the stone stands proud), gap (m, the whole joint between two
 * stones: each stone insets by half of it), bevel (m, the top face inset on top of that), tilt (m per m, the face's
 * random lean), merge (the share of neighbour pairs joined into one stone), mergeUp (walls: only joins along the course).
 */
export const FLAT_FORMS = Object.freeze({
  wall: Object.freeze({ depth: [0.015, 0.05], gap: [0.018, 0.045], bevel: 0.014, tilt: 0.035, merge: 0.55, course: Object.freeze({ row: [0.2, 0.4], len: [0.3, 0.85] }) }),
  floor: Object.freeze({ depth: [0.005, 0.016], gap: [0.016, 0.034], bevel: 0.006, tilt: 0.008, merge: 0.5, course: Object.freeze({ row: [0.45, 0.75], len: [0.45, 1.0] }) }),
  ceil: Object.freeze({ depth: [0.03, 0.08], gap: [0.02, 0.045], bevel: 0.016, tilt: 0.03, merge: 0.7 }),
});

/** AO factor of a stone side at its foot / its top edge (the joint stays as baked). */
const SIDE_AO = [0.72, 0.94];

// ------------------------------------------------------------------------------------------------ helpers

function hash(a, b, c, s) {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ Math.imul(s | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** A hash of a world point (quantised to 1 cm) — deterministic over runs and machines. */
const hashP = (x, y, z, s) => hash(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), s);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Newell normal of a ring (not normalised: its length is twice the area). */
function newell(ring) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return [x, y, z];
}

/** Drops the ring points where the two edges are collinear (or a zero edge). */
function simplify(ring) {
  let r = ring;
  for (let pass = 0; pass < 2; pass++) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const p = r[(i + r.length - 1) % r.length], c = r[i], n = r[(i + 1) % r.length];
      const e0 = sub(c, p), e1 = sub(n, c);
      if (len(e0) < 1e-5) continue;
      if (len(cross(e0, e1)) < 1e-4 * len(e0) * (len(e1) + 1e-9) && dot(e0, e1) > 0) continue;
      out.push(c);
    }
    r = out;
  }
  return r;
}

/** True when the ring is convex about the normal n (every corner turns the same way). */
function convex(ring, n) {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], c = ring[(i + 2) % ring.length];
    if (dot(cross(sub(b, a), sub(c, b)), n) < -1e-7) return false;
  }
  return true;
}

/**
 * The ring inset by a distance per edge (in the plane of the normal n): the edge lines moved inwards, their
 * intersections the new corners. null when the inset turns an edge round (too small a stone).
 */
function inset(ring, n, d) {
  const m = ring.length;
  const lines = [];
  for (let i = 0; i < m; i++) {
    const a = ring[i], b = ring[(i + 1) % m];
    const e = norm(sub(b, a));
    const w = norm(cross(n, e)); // inwards for a counter-clockwise ring about n
    lines.push({ p: add(a, mul(w, d[i])), e });
  }
  const out = [];
  for (let i = 0; i < m; i++) {
    const L0 = lines[(i + m - 1) % m], L1 = lines[i];
    // L0.p + s L0.e = L1.p + t L1.e (in the plane): solve with the cross products against n
    const ce = cross(L0.e, L1.e);
    const den = dot(ce, n);
    if (Math.abs(den) < 1e-6) return null;
    const s = dot(cross(sub(L1.p, L0.p), L1.e), n) / den;
    out.push(add(L0.p, mul(L0.e, s)));
  }
  // every edge keeps its direction and the area does not collapse
  for (let i = 0; i < m; i++) {
    const a0 = sub(ring[(i + 1) % m], ring[i]);
    const a1 = sub(out[(i + 1) % m], out[i]);
    if (dot(a0, a1) <= 0) return null;
  }
  if (len(newell(out)) < 0.25 * len(newell(ring))) return null;
  return out;
}

/** Signed area of a 2D ring (CCW positive). */
function area2(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const A = r[i], B = r[(i + 1) % r.length];
    a += A[0] * B[1] - B[0] * A[1];
  }
  return a / 2;
}

/** A 2D polygon clipped by a convex CCW polygon (Sutherland–Hodgman). */
function clip2(subject, clipper) {
  let out = subject;
  for (let i = 0; i < clipper.length && out.length; i++) {
    const A = clipper[i], B = clipper[(i + 1) % clipper.length];
    const ex = B[0] - A[0], ey = B[1] - A[1];
    const side = (p) => ex * (p[1] - A[1]) - ey * (p[0] - A[0]); // > 0: inside (left of the edge)
    const inp = out;
    out = [];
    for (let k = 0; k < inp.length; k++) {
      const P = inp[k], Q = inp[(k + 1) % inp.length];
      const sp = side(P), sq = side(Q);
      if (sp >= -1e-9) out.push(P);
      if ((sp >= -1e-9) !== (sq >= -1e-9)) {
        const t = sp / (sp - sq);
        out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the builder

export function buildFlatKit(src, { seed = 1, forms = FLAT_FORMS } = {}) {
  const sp = src.pos, sn = src.nrm, sb = src.bake, sm = src.mat, si = src.index;
  const nV = sp.length / 3;
  const nT = si.length / 3;
  // the output (the source vertices first, at their own index): growable typed arrays
  let cap = Math.max(1024, nV * 4);
  let P = new Float32Array(cap * 3), N = new Int8Array(cap * 4), B = new Uint8Array(cap * 4), Mt = new Uint8Array(cap), V = new Uint8Array(cap);
  let nOut = nV;
  P.set(sp);
  N.set(sn);
  B.set(sb);
  Mt.set(sm);
  for (let v = 0; v < nV; v++) V[v] = Math.floor(hashP(Math.floor(sp[v * 3] / 0.35), Math.floor(sp[v * 3 + 1] / 0.35), Math.floor(sp[v * 3 + 2] / 0.35), seed + 7) * 254.99);
  let icap = Math.max(3072, nT * 3 * 6);
  let I = new Uint32Array(icap);
  I.set(si);
  let nI = si.length;
  const grow = () => {
    cap *= 2;
    const g = (A, k) => {
      const X = new A.constructor(cap * k);
      X.set(A);
      return X;
    };
    P = g(P, 3); N = g(N, 4); B = g(B, 4); Mt = g(Mt, 1); V = g(V, 1);
  };
  const pushI = (a, b, c) => {
    if (nI + 3 > icap) {
      icap *= 2;
      const X = new Uint32Array(icap);
      X.set(I);
      I = X;
    }
    I[nI++] = a; I[nI++] = b; I[nI++] = c;
  };
  const stats = { srcTris: nT, blocks: 0, merged: 0, dropped: 0, joints: 0 };

  const SP = new Array(nV);
  for (let v = 0; v < nV; v++) SP[v] = [sp[v * 3], sp[v * 3 + 1], sp[v * 3 + 2]];
  const vp = (v) => SP[v];
  const vn = (v) => [sn[v * 4] / 127, sn[v * 4 + 1] / 127, sn[v * 4 + 2] / 127];

  // --- 1. classify the triangles
  const kind = new Array(nT).fill(null);
  const fn = new Array(nT);
  for (let t = 0; t < nT; t++) {
    const a = si[t * 3], b = si[t * 3 + 1], c = si[t * 3 + 2];
    const pa = vp(a), pb = vp(b), pc = vp(c);
    let f = cross(sub(pb, pa), sub(pc, pa));
    const area2 = len(f);
    if (area2 < 2e-4) continue;
    f = mul(f, 1 / area2);
    const avg = add(add(vn(a), vn(b)), vn(c));
    if (dot(f, avg) < 0) f = mul(f, -1);
    fn[t] = f;
    const m = sm[a];
    if (m !== sm[b] || m !== sm[c]) continue;
    let k = null;
    if ((m === M_WALL || m === M_CEIL) && Math.abs(f[1]) < 0.6) k = 'wall';
    else if (m === M_FLOOR && f[1] > 0.6) k = 'floor';
    else if ((m === M_CEIL || m === M_WALL) && f[1] < -0.6) k = 'ceil';
    kind[t] = k;
  }

  // --- 2. pair the grid triangles into quads (the kit's grid emits a cell's two triangles one after the other)
  const polys = []; // { kind, ring: [vertex ids], tris: [t], n }
  const taken = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    if (!kind[t] || taken[t]) continue;
    taken[t] = 1;
    const ra = [si[t * 3], si[t * 3 + 1], si[t * 3 + 2]];
    let ring = ra;
    const tris = [t];
    const u = t + 1;
    if (u < nT && !taken[u] && kind[u] === kind[t] && dot(fn[t], fn[u]) > 0.995) {
      const rb = [si[u * 3], si[u * 3 + 1], si[u * 3 + 2]];
      const shared = rb.filter((x) => ra.includes(x));
      if (shared.length === 2) {
        const d = rb.find((x) => !ra.includes(x));
        // insert d between the shared pair, in tri t's winding
        for (let i = 0; i < 3; i++) {
          const p = ra[i], q = ra[(i + 1) % 3];
          if (shared.includes(p) && shared.includes(q)) {
            ring = [...ra.slice(0, i + 1), d, ...ra.slice(i + 1)];
            break;
          }
        }
        if (ring.length === 4 && convex(ring.map(vp), fn[t])) {
          taken[u] = 1;
          tris.push(u);
        } else ring = ra;
      }
    }
    polys.push({ kind: kind[t], ring, tris, n: fn[t], dead: false });
  }

  // --- 2b. the planar walls and the level floors: stones laid out in WORLD courses (not on the kit's 0.5 m grid) —
  // per plane, rows of random height, stones of random length, every row offset (a staggered bond); each stone is the
  // course cell clipped to the surface (the plane's quads); where a cell runs over the edge of the surface it is cut
  // into the parts on the quads it touches
  const laid = [];
  const groups = new Map();
  for (const p of polys) {
    const n = p.n;
    const flatFloor = p.kind === 'floor' && n[1] > 0.999;
    const flatWall = p.kind === 'wall' && Math.abs(n[1]) < 0.02;
    if (!flatFloor && !flatWall) continue;
    const ring = p.ring.map(vp);
    const d = dot(n, ring[0]);
    const key = `${p.kind}:${Math.round(n[0] * 50)}:${Math.round(n[1] * 50)}:${Math.round(n[2] * 50)}:${Math.round(d * 50)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { kind: p.kind, n, polys: [] }));
    g.polys.push(p);
    p.laid = true;
  }
  let gi = 0;
  for (const g of groups.values()) {
    gi++;
    const C = forms[g.kind].course;
    const n = g.n;
    const u = g.kind === 'floor' ? [1, 0, 0] : norm(cross([0, 1, 0], n));
    const w = cross(n, u); // v: up the wall / along -Z on a floor (u, w, n right-handed: the 2D rings stay CCW)
    const o = vp(g.polys[0].ring[0]);
    const to2 = (q) => [dot(sub(q, o), u), dot(sub(q, o), w)];
    const to3 = (x, y) => add(add(o, mul(u, x)), mul(w, y));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const P2 = g.polys.map((p) => {
      const r = p.ring.map((v) => to2(vp(v)));
      let a = 0;
      for (let i = 0; i < r.length; i++) {
        const A = r[i], B = r[(i + 1) % r.length];
        a += A[0] * B[1] - B[0] * A[1];
        x0 = Math.min(x0, A[0]); x1 = Math.max(x1, A[0]); y0 = Math.min(y0, A[1]); y1 = Math.max(y1, A[1]);
      }
      if (a < 0) r.reverse();
      let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
      for (const q of r) {
        bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); by0 = Math.min(by0, q[1]); by1 = Math.max(by1, q[1]);
      }
      return { r, box: [bx0, bx1, by0, by1], tris: p.tris };
    });
    // the rows (a wall's courses start at its foot)
    let y = y0, row = 0;
    const gs = seed * 977 + gi * 131;
    while (y < y1 - 1e-4) {
      let h = C.row[0] + (C.row[1] - C.row[0]) * hash(gs, row, 1, 7);
      if (y1 - (y + h) < C.row[0] * 0.6) h = y1 - y;
      const ya = y, yb = y + h;
      let x = x0 - (C.len[0] + (C.len[1] - C.len[0]) * hash(gs, row, 2, 7)) * hash(gs, row, 3, 7);
      let k = 0;
      while (x < x1 - 1e-4) {
        let l = C.len[0] + (C.len[1] - C.len[0]) * hash(gs, row, 10 + k, 7);
        if (x1 - (x + l) < C.len[0] * 0.5) l = x1 - x;
        const xa = Math.max(x, x0 - 1), xb = x + l;
        const cell = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]];
        const cellA = (xb - xa) * (yb - ya);
        const parts = [];
        let sum = 0;
        for (const q of P2) {
          if (q.box[1] <= xa || q.box[0] >= xb || q.box[3] <= ya || q.box[2] >= yb) continue;
          const c = clip2(cell, q.r);
          if (c.length < 3) continue;
          const a = area2(c);
          if (a < 1e-6) continue;
          sum += a;
          parts.push({ c, a, tris: q.tris });
        }
        if (parts.length) {
          if (sum >= cellA * 0.995) {
            laid.push({ kind: g.kind, pts: cell.map(([px, py]) => to3(px, py)), tris: parts.flatMap((p) => p.tris), n });
          } else {
            for (const p of parts) if (p.a > 0.004) laid.push({ kind: g.kind, pts: p.c.map(([px, py]) => to3(px, py)), tris: p.tris, n });
          }
        }
        x = xb;
        k++;
      }
      y = yb;
      row++;
    }
  }
  stats.laid = laid.length;

  // --- 3. join neighbours into longer stones (a full shared edge, the same plane; walls only along the course)
  const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const byEdge = new Map();
  polys.forEach((p, pi) => {
    for (let i = 0; i < p.ring.length; i++) {
      const k = edgeKey(p.ring[i], p.ring[(i + 1) % p.ring.length]);
      const l = byEdge.get(k);
      if (l) l.push(pi);
      else byEdge.set(k, [pi]);
    }
  });
  const joined = new Uint8Array(polys.length);
  for (let pi = 0; pi < polys.length; pi++) {
    const p = polys[pi];
    if (joined[pi] || p.laid || p.ring.length !== 4) continue;
    const F = forms[p.kind];
    // candidate edges, the course direction first for the walls (a vertical shared edge → a longer stone)
    const cands = [];
    for (let i = 0; i < 4; i++) {
      const a = p.ring[i], b = p.ring[(i + 1) % 4];
      const e = norm(sub(vp(b), vp(a)));
      if (p.kind === 'wall' && Math.abs(e[1]) < 0.8) continue;
      const mid = mul(add(vp(a), vp(b)), 0.5);
      cands.push({ i, a, b, r: hashP(mid[0], mid[1], mid[2], seed + 31) });
    }
    cands.sort((x, y) => x.r - y.r);
    for (const c of cands) {
      if (c.r >= F.merge) break;
      const other = (byEdge.get(edgeKey(c.a, c.b)) || []).find((q) => q !== pi && !joined[q] && !polys[q].laid && polys[q].kind === p.kind && polys[q].ring.length === 4 && dot(polys[q].n, p.n) > 0.995);
      if (other === undefined) continue;
      const o = polys[other];
      // p rotated to [b … a] (ends with the shared edge a→b reversed: starts at b), o rotated to [a … b]
      const pr = [];
      const j = p.ring.indexOf(c.b);
      for (let k = 0; k < 4; k++) pr.push(p.ring[(j + k) % 4]);
      const jo = o.ring.indexOf(c.a);
      if (jo < 0 || o.ring[(jo + 1) % 4] === c.b) continue; // (the other winding: not the same face side)
      const or = [];
      for (let k = 0; k < 4; k++) or.push(o.ring[(jo + k) % 4]);
      if (or[3] !== c.b) continue;
      const ring = [...pr, ...or.slice(1, 3)];
      if (!convex(ring.map(vp), p.n)) continue;
      p.ring = ring;
      p.tris = [...p.tris, ...o.tris];
      o.dead = true;
      joined[pi] = joined[other] = 1;
      stats.merged++;
      break;
    }
  }

  // --- 4. the joint: every vertex of a relief triangle is the joint surface behind the stones
  for (const p of polys) {
    for (const t of p.tris) for (let c = 0; c < 3; c++) V[si[t * 3 + c]] = JOINT;
  }

  // --- 5. the stones
  const baryOf = new Map();
  const basis = (t) => {
    let e = baryOf.get(t);
    if (e) return e;
    const a = si[t * 3], b = si[t * 3 + 1], c = si[t * 3 + 2];
    const pa = vp(a), v0 = sub(vp(b), pa), v1 = sub(vp(c), pa);
    const d00 = dot(v0, v0), d01 = dot(v0, v1), d11 = dot(v1, v1);
    e = { a, b, c, pa, v0, v1, d00, d01, d11, den: d00 * d11 - d01 * d01 };
    baryOf.set(t, e);
    return e;
  };
  const baryBake = (q, tris) => {
    // the source triangle under q (largest smallest barycentric), its interpolated bake
    let best = null, bestMin = -Infinity;
    for (const t of tris) {
      const { a, b, c, pa, v0, v1, d00, d01, d11, den } = basis(t);
      if (Math.abs(den) < 1e-12) continue;
      const x = q[0] - pa[0], y = q[1] - pa[1], z = q[2] - pa[2];
      const d20 = x * v0[0] + y * v0[1] + z * v0[2], d21 = x * v1[0] + y * v1[1] + z * v1[2];
      const w1 = (d11 * d20 - d01 * d21) / den, w2 = (d00 * d21 - d01 * d20) / den, w0 = 1 - w1 - w2;
      const mn = Math.min(w0, w1, w2);
      if (mn > bestMin) {
        bestMin = mn;
        best = [a, b, c, w0, w1, w2];
      }
    }
    const out = [0, 0, 0, 0];
    if (!best) return out;
    let [a, b, c, w0, w1, w2] = best;
    w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2);
    const s = w0 + w1 + w2 || 1;
    for (let k = 0; k < 4; k++) out[k] = (sb[a * 4 + k] * w0 + sb[b * 4 + k] * w1 + sb[c * 4 + k] * w2) / s;
    return out;
  };
  const pushV = (p, n, bk, m, vr) => {
    if (nOut >= cap) grow();
    const v = nOut++;
    P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2];
    N[v * 4] = Math.round(n[0] * 127); N[v * 4 + 1] = Math.round(n[1] * 127); N[v * 4 + 2] = Math.round(n[2] * 127); N[v * 4 + 3] = 0;
    B[v * 4] = Math.round(bk[0]); B[v * 4 + 1] = Math.round(bk[1]); B[v * 4 + 2] = Math.round(bk[2]); B[v * 4 + 3] = Math.round(bk[3]);
    Mt[v] = m;
    V[v] = vr;
    return v;
  };
  /** A flat convex face (ring of points) with its own normal, wound to face along `out`. */
  const face = (ring, out, bks, m, vr) => {
    let n = newell(ring);
    if (len(n) < 1e-9) return;
    n = norm(n);
    if (dot(n, out) < 0) n = mul(n, -1);
    const ids = ring.map((p, k) => pushV(p, n, bks[k], m, vr));
    for (let k = 1; k + 1 < ids.length; k++) {
      const a = ring[0], b = ring[k], c = ring[k + 1];
      const f = cross(sub(b, a), sub(c, a));
      if (dot(f, n) >= 0) pushI(ids[0], ids[k], ids[k + 1]);
      else pushI(ids[0], ids[k + 1], ids[k]);
    }
  };

  for (const p of [...polys, ...laid]) {
    if (p.dead || p.laid) continue;
    const F = forms[p.kind];
    let ring = simplify(p.pts || p.ring.map(vp));
    if (ring.length < 3) continue;
    let n = norm(newell(ring));
    if (dot(n, p.n) < 0) {
      ring = ring.reverse();
      n = mul(n, -1);
    }
    const c = mul(ring.reduce((s, q) => add(s, q), [0, 0, 0]), 1 / ring.length);
    const h0 = hashP(c[0], c[1], c[2], seed);
    const rnd = (k) => hashP(c[0], c[1], c[2], seed + 101 + k * 17);
    // the joint per edge (half of the whole joint: the neighbour insets by its own half)
    const g = ring.map((_, k) => (F.gap[0] + (F.gap[1] - F.gap[0]) * rnd(k)) / 2);
    let base = inset(ring, n, g);
    if (!base) base = inset(ring, n, g.map((x) => x * 0.35));
    if (!base) {
      stats.dropped++;
      continue;
    }
    let top = inset(base, n, base.map(() => F.bevel));
    if (!top) top = inset(base, n, base.map(() => F.bevel * 0.3)) || base;
    // the stone's height over the surface and its lean (a plane: the top stays flat)
    const depth = F.depth[0] + (F.depth[1] - F.depth[0]) * rnd(9);
    let tl = cross(n, [rnd(10) - 0.5, rnd(11) - 0.5, rnd(12) - 0.5]);
    tl = mul(tl, (F.tilt * 2) / (len(tl) || 1) * (rnd(13) - 0.5));
    top = top.map((q) => add(q, mul(n, Math.max(depth * 0.35, depth + dot(tl, sub(q, c))))));
    const m = sm[si[p.tris[0] * 3]];
    const vr = Math.min(254, Math.floor(h0 * 255));
    // top face (the baked light of the surface under it)
    face(top, n, top.map((q) => baryBake(sub(q, mul(n, dot(sub(q, ring[0]), n))), p.tris)), m, vr);
    // the sides (darker at the foot)
    for (let k = 0; k < base.length; k++) {
      const k1 = (k + 1) % base.length;
      const quad = [base[k], base[k1], top[k1], top[k]];
      const mid = mul(add(base[k], base[k1]), 0.5);
      const out = norm(sub(mid, c));
      const bk = quad.map((q, j) => {
        const b0 = baryBake(sub(q, mul(n, dot(sub(q, ring[0]), n))), p.tris);
        b0[0] *= j < 2 ? SIDE_AO[0] : SIDE_AO[1];
        return b0;
      });
      face(quad, add(out, mul(n, 0.05)), bk, m, vr);
    }
    stats.blocks++;
  }
  for (let v = 0; v < nOut; v++) if (V[v] === JOINT) stats.joints++;

  const out = {
    pos: P.slice(0, nOut * 3),
    nrm: N.slice(0, nOut * 4),
    bake: B.slice(0, nOut * 4),
    mat: Mt.slice(0, nOut),
    vari: V.slice(0, nOut),
    index: nOut < 65536 ? Uint16Array.from(I.subarray(0, nI)) : I.slice(0, nI),
    stats,
  };
  stats.vertices = nOut;
  stats.tris = nI / 3;
  return out;
}
