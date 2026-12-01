// Barrow light probes for the dynamic actors (W-16b): the baked per-vertex light of the barrow kit
// (tools/lightbake/barrowbake.mjs: R AO, G sqrt(daylight), A the cold-glow mask) turned into an "ambient cube" at any
// point in the air, so a hero or an enemy standing in a barrow is lit like the walls around it. No three.js: the
// node QA runs it too.
//
//   import { createProbeField } from './probes.js';
//   const field = createProbeField([{ pos, nrm, bake, mat, index }, …], { albedo: (matId) => [r, g, b] });
//   field.sample(X, Y, Z, out)   // out: Float32Array(24) = 6 faces × [day, coldR, coldG, coldB] (+ out[24] = the
//                                // enclosure when out has 25 floats); returns the coverage (0 where no kit surface is
//                                // near — outdoors, far from a barrow)
//
// Faces: +X, -X, +Y, -Y, +Z, -Z (world). A face value is "what a surface of the actor facing that direction receives",
// in the barrow material's radiance-equivalent units (the wall shader adds albedo × uBDay × G²; an actor adds
// albedo × face value):
//   day  — the baked daylight irradiance (G²) of the nearby kit surfaces that face the same way: an up-facing actor
//          surface gets what the floor next to it gets (the sky through a mouth or the Z04 roof hole + the bounces), a
//          down-facing one what the ceiling gets (the floor's bounce), a side one what the wall behind the actor gets.
//          Scaled by the time of day at run time (× uBDay).
//   cold — the cold glow ("A hideg fény"): the walls glow (emissive albedo × mask), so this is a form-factor sum of the
//          glowing surfaces seen in that hemisphere (radiance × solid angle × cos / π). Scaled by uBCold at run time.
// Probes sit on a 0.5 m lattice, are computed lazily when an actor first comes near (≈ 30-60 µs each) and cached;
// sample() blends the 8 lattice probes around the point trilinearly. Only surfaces that face the probe count (a wall
// between two rooms is seen from one side only), within GATHER_R.

/** Lattice spacing (m). */
export const PROBE_STEP = 0.5;
/** Gather radius (m) and the vertex hash cell (m). */
export const GATHER_R = 3.5;
const CELL = 1.0;
/** Probe faces (world). */
export const FACES = Object.freeze([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]);
/** Floats per probe / per sample: 6 faces × (day, cold rgb). */
export const PROBE_FLOATS = 24;

/**
 * @param {Array<{pos: Float32Array, nrm: Int8Array, bake: Uint8Array, mat: Uint8Array, index: Uint16Array|Uint32Array}>} meshes
 *   world-space kit meshes (normals 4 × Int8 per vertex, bake RGBA8, material id per vertex)
 * @param {object} [o]  { albedo(matId) → [r, g, b] linear (the mean albedo of the material: texture layer or constant) }
 */
export function createProbeField(meshes, o = {}) {
  const albedoOf = o.albedo || (() => [0.4, 0.4, 0.4]);
  // ---- flatten the vertices: position, normal, area, day (G²), cold emission (albedo × mask) ----
  let n = 0;
  for (const m of meshes) n += m.pos.length / 3;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const AREA = new Float32Array(n);
  const DAY = new Float32Array(n);
  const COLD = new Float32Array(n * 3);
  const albCache = new Map();
  let base = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const m of meshes) {
    const vn = m.pos.length / 3;
    for (let v = 0; v < vn; v++) {
      const i = base + v;
      const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
      let nx = m.nrm[v * 4] / 127, ny = m.nrm[v * 4 + 1] / 127, nz = m.nrm[v * 4 + 2] / 127;
      const l = Math.hypot(nx, ny, nz) || 1;
      N[i * 3] = nx / l;
      N[i * 3 + 1] = ny / l;
      N[i * 3 + 2] = nz / l;
      const g = m.bake[v * 4 + 1] / 255;
      DAY[i] = g * g;
      const a = m.bake[v * 4 + 3] / 255;
      if (a > 0) {
        const id = m.mat[v];
        let alb = albCache.get(id);
        if (!alb) albCache.set(id, (alb = albedoOf(id)));
        COLD[i * 3] = alb[0] * a;
        COLD[i * 3 + 1] = alb[1] * a;
        COLD[i * 3 + 2] = alb[2] * a;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    // vertex area = a third of the incident triangles' areas
    const I = m.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = m.pos[b] - m.pos[a], uy = m.pos[b + 1] - m.pos[a + 1], uz = m.pos[b + 2] - m.pos[a + 2];
      const wx = m.pos[c] - m.pos[a], wy = m.pos[c + 1] - m.pos[a + 1], wz = m.pos[c + 2] - m.pos[a + 2];
      const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
      const ar = Math.hypot(cx, cy, cz) / 6;
      AREA[base + I[t]] += ar;
      AREA[base + I[t + 1]] += ar;
      AREA[base + I[t + 2]] += ar;
    }
    base += vn;
  }

  // ---- vertex hash (1 m cells over the bounding box) ----
  const empty = n === 0;
  const gx = empty ? 1 : Math.max(1, Math.ceil((maxX - minX) / CELL) + 1);
  const gy = empty ? 1 : Math.max(1, Math.ceil((maxY - minY) / CELL) + 1);
  const gz = empty ? 1 : Math.max(1, Math.ceil((maxZ - minZ) / CELL) + 1);
  const cellOf = (x, y, z) => {
    const ix = Math.floor((x - minX) / CELL), iy = Math.floor((y - minY) / CELL), iz = Math.floor((z - minZ) / CELL);
    return (iz * gy + iy) * gx + ix;
  };
  const start = new Uint32Array(gx * gy * gz + 1);
  for (let i = 0; i < n; i++) start[cellOf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) + 1]++;
  for (let c = 0; c < gx * gy * gz; c++) start[c + 1] += start[c];
  const fill = start.slice(0, gx * gy * gz);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[fill[cellOf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])]++] = i;

  // ---- one probe ----
  const R2 = GATHER_R * GATHER_R;
  const wDay = new Float64Array(6);
  const sDay = new Float64Array(6);
  const sCold = new Float64Array(18);
  /** Computes the probe at (x, y, z) into out[off … off + 24); returns the coverage (0 … 1). */
  function computeProbe(x, y, z, out, off) {
    wDay.fill(0);
    sDay.fill(0);
    sCold.fill(0);
    let wAll = 0;
    let sAll = 0;
    let solid = 0;
    if (!empty && x > minX - GATHER_R && x < maxX + GATHER_R && y > minY - GATHER_R && y < maxY + GATHER_R && z > minZ - GATHER_R && z < maxZ + GATHER_R) {
      const ix0 = Math.max(0, Math.floor((x - GATHER_R - minX) / CELL)), ix1 = Math.min(gx - 1, Math.floor((x + GATHER_R - minX) / CELL));
      const iy0 = Math.max(0, Math.floor((y - GATHER_R - minY) / CELL)), iy1 = Math.min(gy - 1, Math.floor((y + GATHER_R - minY) / CELL));
      const iz0 = Math.max(0, Math.floor((z - GATHER_R - minZ) / CELL)), iz1 = Math.min(gz - 1, Math.floor((z + GATHER_R - minZ) / CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let iy = iy0; iy <= iy1; iy++) {
          const row = (iz * gy + iy) * gx;
          for (let c = row + ix0; c <= row + ix1; c++) {
            for (let k = start[c], e = start[c + 1]; k < e; k++) {
              const i = order[k];
              const dx = x - P[i * 3], dy = y - P[i * 3 + 1], dz = z - P[i * 3 + 2];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > R2) continue;
              const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
              // the surface must face the probe
              const facing = nx * dx + ny * dy + nz * dz;
              if (facing <= 0) continue;
              const r2 = Math.max(d2, 0.09);
              const inv = 1 / Math.sqrt(r2);
              const cosV = facing * inv;
              // solid angle of the vertex patch seen from the probe (the near-field clamp keeps it finite)
              const sa = (AREA[i] * cosV) / r2;
              const fall = 1 - d2 / R2; // smooth edge of the gather sphere
              const w = sa * fall;
              solid += sa;
              wAll += w;
              sAll += w * DAY[i];
              // day: the surfaces that face like the actor surface (normal alignment²)
              const ax = nx * nx, ay = ny * ny, az = nz * nz;
              if (nx > 0) { wDay[0] += w * ax; sDay[0] += w * ax * DAY[i]; } else if (nx < 0) { wDay[1] += w * ax; sDay[1] += w * ax * DAY[i]; }
              if (ny > 0) { wDay[2] += w * ay; sDay[2] += w * ay * DAY[i]; } else if (ny < 0) { wDay[3] += w * ay; sDay[3] += w * ay * DAY[i]; }
              if (nz > 0) { wDay[4] += w * az; sDay[4] += w * az * DAY[i]; } else if (nz < 0) { wDay[5] += w * az; sDay[5] += w * az * DAY[i]; }
              // cold: the glowing surface lies in direction -d from the probe (towards the vertex): a face f gets it
              // with cos(f, towards vertex)
              const cr = COLD[i * 3], cg = COLD[i * 3 + 1], cb = COLD[i * 3 + 2];
              if (cr + cg + cb > 0) {
                const tx = -dx * inv, ty = -dy * inv, tz = -dz * inv;
                const k0 = (sa * fall) / Math.PI;
                const fx = tx > 0 ? 0 : 1, fy = ty > 0 ? 2 : 3, fz = tz > 0 ? 4 : 5;
                const cx = Math.abs(tx) * k0, cy = Math.abs(ty) * k0, cz = Math.abs(tz) * k0;
                sCold[fx * 3] += cr * cx; sCold[fx * 3 + 1] += cg * cx; sCold[fx * 3 + 2] += cb * cx;
                sCold[fy * 3] += cr * cy; sCold[fy * 3 + 1] += cg * cy; sCold[fy * 3 + 2] += cb * cy;
                sCold[fz * 3] += cr * cz; sCold[fz * 3 + 1] += cg * cz; sCold[fz * 3 + 2] += cb * cz;
              }
            }
          }
        }
      }
    }
    // coverage: how much of the surroundings the kit fills (a closed room ≈ 2π sr of facing surfaces nearby)
    const cov = Math.min(1, wAll / 1.5);
    const mean = wAll > 1e-6 ? sAll / wAll : 0;
    for (let f = 0; f < 6; f++) {
      // a face with no aligned surface near (an open trench has no ceiling) takes the mean of everything around
      const a = Math.min(1, wDay[f] / 0.15);
      const own = wDay[f] > 1e-9 ? sDay[f] / wDay[f] : mean;
      out[off + f * 4] = (own * a + mean * (1 - a)) * cov;
      out[off + f * 4 + 1] = Math.min(4, sCold[f * 3]);
      out[off + f * 4 + 2] = Math.min(4, sCold[f * 3 + 1]);
      out[off + f * 4 + 3] = Math.min(4, sCold[f * 3 + 2]);
    }
    // enclosure: the share of the full sphere filled by kit surfaces within GATHER_R (a corridor ≈ 0.85-0.9, the middle
    // of the great chamber ≈ 0.35: how much of a local light comes back off close walls)
    out[off + PROBE_FLOATS] = Math.min(1, solid / (4 * Math.PI));
    return cov;
  }

  // ---- the lazy lattice ----
  const cache = new Map(); // key -> Float32Array(25): 24 values + coverage
  const stats = { vertices: n, probes: 0, computeMs: 0 };
  const key = (ix, iy, iz) => (ix + 32768) * 4294967296 + (iy + 2048) * 65536 + (iz + 32768);
  function probeAt(ix, iy, iz) {
    const k = key(ix, iy, iz);
    let p = cache.get(k);
    if (!p) {
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      p = new Float32Array(PROBE_FLOATS + 2);
      p[PROBE_FLOATS + 1] = computeProbe(ix * PROBE_STEP, iy * PROBE_STEP, iz * PROBE_STEP, p, 0);
      cache.set(k, p);
      stats.probes++;
      if (t0) stats.computeMs += performance.now() - t0;
    }
    return p;
  }

  const api = {
    stats,
    bounds: empty ? null : { minX, minY, minZ, maxX, maxY, maxZ },
    /** Is the point near the kit at all (inside the bounds grown by the gather radius)? */
    near(x, y, z) {
      return !empty && x > minX - GATHER_R && x < maxX + GATHER_R && y > minY - GATHER_R && y < maxY + GATHER_R && z > minZ - GATHER_R && z < maxZ + GATHER_R;
    },
    /** Trilinear blend of the 8 lattice probes around (x, y, z) into out (24 floats); returns the blended coverage. */
    sample(x, y, z, out) {
      out.fill(0);
      const n1 = Math.min(out.length, PROBE_FLOATS + 1);
      if (!api.near(x, y, z)) return 0;
      const fx = x / PROBE_STEP, fy = y / PROBE_STEP, fz = z / PROBE_STEP;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      const tx = fx - ix, ty = fy - iy, tz = fz - iz;
      let cov = 0;
      for (let c = 0; c < 8; c++) {
        const ox = c & 1, oy = (c >> 1) & 1, oz = (c >> 2) & 1;
        const w = (ox ? tx : 1 - tx) * (oy ? ty : 1 - ty) * (oz ? tz : 1 - tz);
        if (w <= 0) continue;
        const p = probeAt(ix + ox, iy + oy, iz + oz);
        for (let j = 0; j < n1; j++) out[j] += p[j] * w;
        cov += p[PROBE_FLOATS + 1] * w;
      }
      return cov;
    },
    /** A single probe (QA). */
    probe(x, y, z, out = new Float32Array(PROBE_FLOATS + 1)) {
      return { coverage: computeProbe(x, y, z, out, 0), values: out };
    },
    clear() {
      cache.clear();
      stats.probes = 0;
    },
  };
  return api;
}
