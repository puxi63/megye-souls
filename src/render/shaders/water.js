// The stylized water surfaces (W-35): the Water at the mill and the Shire streams, later the Brandywine and the Bruinen
// (TERV-2 4.1 víz #4d6f78; 12.1 Brúinen #6f8f99, hab #f2f6f7). The shader is src/render/shaders/water.glsl.js (bands by
// depth, foam lines at the banks, flow streaks, no mirror); this module builds one grid mesh per water body and feeds
// the light of the moment. atmosphere.js owns one instance (atmos.water) and updates it every frame.
//
//   const water = createWater(THREE, { fogUniforms, fogFuncs, heightAt });     // atmosphere.js: atmos.water
//   const w = water.add({ name: 'stream', path: [[X, Z], …], width: 22, level: 9.15, flow: 0.6, palette: 'shire' });
//   water.add({ name: 'pond', rect: [x0, z0, x1, z1], level, flowDir: [1, 0], flow: 0.1 });
//   water.update(params, timeS);   // params: atmosphere.params (the blended state)
//   w.mesh.visible = false; w.remove();
//
// A body is ONE draw (its own material instance: the same program for every body — only the uniform array differs, so
// adding a body after the warm-up compiles nothing). The grid keeps only the cells whose corners reach the water (the
// bed under the level, with a margin): the banks above the level are never drawn twice. The depth per vertex comes from
// heightAt() at build time; the surface does not move vertically (a stylized flat sheet, flow in the colour only).
import { WATER_FRAG, WATER_VEC4S, WATER_VERT, flowFrame } from './water.glsl.js';

/** Palettes (sRGB): deep / mid / shallow / foam; flow streak scale (1/m), foam rim width (m), foam line strength. */
export const WATER_PALETTES = Object.freeze({
  // the Water, the Shire streams (TERV-2 4.1 víz #4d6f78)
  shire: { deep: '#2c4c57', mid: '#4d6f78', shallow: '#7d9a8f', foam: '#e9efe8', streak: 0.5, foamW: 0.06, line: 0.7, tint: 0.3 },
  // the Brandywine: wider, browner, slower
  brandywine: { deep: '#2f4a4c', mid: '#4f6a64', shallow: '#8a9478', foam: '#e6ebe2', streak: 0.35, foamW: 0.07, line: 0.55, tint: 0.3 },
  // the Bruinen (TERV-2 12.1: hideg folyó #6f8f99, hab #f2f6f7): cold, fast, a lot of foam
  bruinen: { deep: '#3b5f6b', mid: '#6f8f99', shallow: '#a3bcbf', foam: '#f2f6f7', streak: 0.8, foamW: 0.1, line: 0.9, tint: 0.35 },
});

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function hexLin(hex) {
  const v = parseInt(String(hex).replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => srgbToLinear(c / 255));
}

/**
 * @param {object} THREE
 * @param {object} o
 * @param {object} o.fogUniforms   { uSoulsFog, uSoulsNoise, uSoulsFloor } (shared)
 * @param {string} o.fogFuncs      FOG_FUNCS (the water fogs per vertex)
 * @param {(X: number, Z: number) => number} o.heightAt  terrain height (NaN outside)
 */
export function createWater(THREE, { fogUniforms, fogFuncs, heightAt }) {
  const group = new THREE.Group();
  group.name = 'water';
  const bodies = [];
  const stats = { bodies: 0, cells: 0, triangles: 0, drawn: 0 };
  const vert = WATER_VERT.replace('${FOG}', fogFuncs);
  const light = [0, 0, 0];
  const tint = [0, 0, 0];

  function buildGeometry(spec, cell) {
    const margin = 1.5;
    let x0;
    let z0;
    let x1;
    let z1;
    let frame;
    if (spec.path) {
      const half = spec.width / 2 + margin;
      x0 = Math.min(...spec.path.map((p) => p[0])) - half;
      x1 = Math.max(...spec.path.map((p) => p[0])) + half;
      z0 = Math.min(...spec.path.map((p) => p[1])) - half;
      z1 = Math.max(...spec.path.map((p) => p[1])) + half;
      frame = (X, Z) => flowFrame(spec.path, X, Z);
    } else {
      [x0, z0, x1, z1] = spec.rect;
      const fd = spec.flowDir || [1, 0];
      const l = Math.hypot(fd[0], fd[1]) || 1;
      const ux = fd[0] / l;
      const uz = fd[1] / l;
      frame = (X, Z) => ({ along: (X - x0) * ux + (Z - z0) * uz, across: (X - x0) * -uz + (Z - z0) * ux });
    }
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell));
    const nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    const vx = nx + 1;
    const vz = nz + 1;
    const pos = new Float32Array(vx * vz * 3);
    const attr = new Float32Array(vx * vz * 4);
    const wet = new Uint8Array(vx * vz);
    for (let j = 0; j < vz; j++) {
      for (let i = 0; i < vx; i++) {
        const X = x0 + (i * (x1 - x0)) / nx;
        const Z = z0 + (j * (z1 - z0)) / nz;
        const k = j * vx + i;
        const g = heightAt(X, Z);
        const depth = g === g ? spec.level - g : 4;
        const f = frame(X, Z);
        const inside = !spec.path || Math.abs(f.across) <= spec.width / 2 + margin;
        pos.set([X, spec.level, Z], k * 3);
        attr.set([Math.max(-1, Math.min(6, depth)), f.along, f.across, 0], k * 4);
        wet[k] = inside && depth > -0.3 ? 1 : 0;
      }
    }
    const idx = [];
    let cells = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * vx + i;
        const b = a + 1;
        const c = a + vx;
        const d = c + 1;
        if (!(wet[a] || wet[b] || wet[c] || wet[d])) continue;
        idx.push(a, c, b, b, c, d);
        cells++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aWater', new THREE.BufferAttribute(attr, 4));
    geo.setIndex(vx * vz > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return { geo, cells };
  }

  function add(spec = {}) {
    const P = typeof spec.palette === 'object' ? spec.palette : WATER_PALETTES[spec.palette || 'shire'];
    const { geo, cells } = buildGeometry(spec, spec.cell || 1.5);
    const data = new Float32Array(WATER_VEC4S * 4);
    const pal = { deep: hexLin(P.deep), mid: hexLin(P.mid), shallow: hexLin(P.shallow), foam: hexLin(P.foam) };
    data.set([...pal.deep, 0], 0);
    data.set([...pal.mid, P.foamW], 4);
    data.set([...pal.shallow, P.streak], 8);
    data.set([...pal.foam, P.line], 20);
    const material = new THREE.ShaderMaterial({
      name: 'souls-water',
      vertexShader: vert,
      fragmentShader: WATER_FRAG,
      uniforms: { uWater: { value: data }, ...fogUniforms },
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `water-${spec.name || bodies.length}`;
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    // after the terrain in the opaque front-to-back sort (it is mostly covered by its banks)
    mesh.renderOrder = 5;
    group.add(mesh);
    const body = {
      name: spec.name || mesh.name,
      mesh,
      material,
      data,
      cells,
      palette: P,
      flow: spec.flow ?? 0.5,
      tint: P.tint ?? 0.3,
      remove() {
        group.remove(mesh);
        geo.dispose();
        material.dispose();
        bodies.splice(bodies.indexOf(body), 1);
      },
    };
    bodies.push(body);
    return body;
  }

  return {
    group,
    bodies,
    stats,
    add,
    /** Per frame: the light and the sky tint of the blended state, the time. */
    update(p, tS) {
      const sunCos = Math.max(0, p.lightDir[1]);
      for (let i = 0; i < 3; i++) {
        const hemi = (p.hemi.sky[i] * 0.8 + p.hemi.ground[i] * 0.2) * p.hemi.intensity + p.glow[i];
        light[i] = (hemi + p.light.color[i] * p.light.intensity * sunCos * 0.8) / Math.PI;
        tint[i] = p.sky.horizon[i] * 0.55 + p.sky.zenith[i] * 0.25;
      }
      let drawn = 0;
      let cells = 0;
      for (const b of bodies) {
        const d = b.data;
        d[3] = tS;
        d[12] = tint[0];
        d[13] = tint[1];
        d[14] = tint[2];
        d[15] = b.tint;
        d[16] = light[0];
        d[17] = light[1];
        d[18] = light[2];
        d[19] = b.flow;
        cells += b.cells;
        if (b.mesh.visible) drawn++;
      }
      stats.bodies = bodies.length;
      stats.cells = cells;
      stats.triangles = cells * 2;
      stats.drawn = drawn;
    },
    dispose() {
      for (const b of bodies.slice()) b.remove();
    },
  };
}
