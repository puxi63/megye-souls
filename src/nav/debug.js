// The navigation debug view (W-18): a top-down picture of the nav data — the outdoor grid (cost classes, steep, stones,
// holes, Bombadil's land) over a hillshade, the spawn groups (leash circles, flow fields, homes, spawn points), the
// barrow graph (spaces, portals, doors open / closed, mouths and their outside points) and agent paths. Pure JS (an
// RGBA buffer): qa/nav writes it to PNG in node, a debug page can put it on a canvas (ImageData).
// createNavLines() gives the same graph and paths as world-space line segments for an in-scene three.js overlay.
//
//   const img = drawNav(nav, { x0, y0, x1, y1, ppm, heightAt(x, y), paths: [{ pts: [[x, y] …], color }], marks })
//   img → { w, h, rgba: Uint8ClampedArray }
//   const lines = createNavLines(ctx, nav, scene)   // THREE.LineSegments (ctx.THREE); lines.update() each render frame
import { CELL } from './grid.js';
import { FLOW } from './astar.js';

/** The colour of a grid cell (r, g, b). */
const COL = Object.freeze({
  c1: [196, 206, 172],
  c2: [222, 206, 140],
  c3: [228, 160, 96],
  steep: [96, 72, 56],
  hole: [210, 40, 40],
  stone: [24, 24, 28],
  edge: [120, 120, 120],
  bombadil: [120, 170, 235],
  space: [70, 64, 60],
  spaceEdge: [230, 230, 220],
  portal: [40, 220, 220],
  door: [235, 60, 200],
  doorOpen: [80, 235, 120],
  mouth: [40, 220, 220],
  leash: [255, 255, 255],
  flow: [70, 90, 200],
  home: [255, 230, 30],
  point: [230, 30, 30],
});
export { COL as NAV_COLOURS };

/**
 * Draws a map window (map metres x0..x1, y0..y1; north up) at ppm pixels per metre.
 * o: { heightAt?(x, y) (hillshade), groups?: true, graph?: true, flowArrows?: true, paths?: [{ pts, color }],
 *      marks?: [{ at: [x, y], color, r }], labels? (ignored: no font in a raw buffer) }
 */
export function drawNav(nav, o) {
  const { x0, y0, x1, y1 } = o;
  const ppm = o.ppm ?? 1;
  const w = Math.round((x1 - x0) * ppm);
  const h = Math.round((y1 - y0) * ppm);
  const rgba = new Uint8ClampedArray(w * h * 4);
  const grid = nav.grid;
  // --- the grid with a hillshade
  for (let py = 0; py < h; py++) {
    const y = y1 - (py + 0.5) / ppm;
    for (let px = 0; px < w; px++) {
      const x = x0 + (px + 0.5) / ppm;
      const i = grid.cellOf(x, y);
      let c = COL.edge;
      if (i >= 0) {
        const v = grid.cells[i];
        const k = v & CELL.COST;
        c = v & CELL.HOLE ? COL.hole : v & CELL.STONE ? COL.stone : v & CELL.STEEP ? COL.steep : v & CELL.EDGE ? COL.edge : k === 3 ? COL.c3 : k === 2 ? COL.c2 : COL.c1;
        if (v & CELL.BOMBADIL && k) c = mix(c, COL.bombadil, 0.45);
      }
      let shade = 1;
      if (o.heightAt) {
        const a = o.heightAt(x - 0.5, y + 0.5);
        const b = o.heightAt(x + 0.5, y - 0.5);
        if (a === a && b === b) shade = Math.max(0.55, Math.min(1.25, 1 + (a - b) * 0.35));
      }
      const q = (py * w + px) * 4;
      rgba[q] = c[0] * shade;
      rgba[q + 1] = c[1] * shade;
      rgba[q + 2] = c[2] * shade;
      rgba[q + 3] = 255;
    }
  }
  const P = (x, y) => [(x - x0) * ppm, (y1 - y) * ppm];
  const put = (px, py, c, a = 1) => {
    px = Math.round(px);
    py = Math.round(py);
    if (px < 0 || py < 0 || px >= w || py >= h) return;
    const q = (py * w + px) * 4;
    rgba[q] = rgba[q] * (1 - a) + c[0] * a;
    rgba[q + 1] = rgba[q + 1] * (1 - a) + c[1] * a;
    rgba[q + 2] = rgba[q + 2] * (1 - a) + c[2] * a;
  };
  const line = (ax, ay, bx, by, c, thick = 1, a = 1) => {
    const [pa, qa] = P(ax, ay);
    const [pb, qb] = P(bx, by);
    const n = Math.max(1, Math.ceil(Math.hypot(pb - pa, qb - qa)));
    const r = (thick - 1) / 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = pa + (pb - pa) * t;
      const py = qa + (qb - qa) * t;
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r + 0.25) put(px + dx, py + dy, c, a);
    }
  };
  const disc = (x, y, rPx, c, a = 1) => {
    const [px, py] = P(x, y);
    for (let dy = -Math.ceil(rPx); dy <= Math.ceil(rPx); dy++) for (let dx = -Math.ceil(rPx); dx <= Math.ceil(rPx); dx++) if (dx * dx + dy * dy <= rPx * rPx) put(px + dx, py + dy, c, a);
  };
  const ring = (x, y, r, c, a = 1) => {
    const n = Math.max(24, Math.ceil(r * ppm * 6));
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Math.PI * 2;
      const t1 = ((i + 1) / n) * Math.PI * 2;
      line(x + Math.cos(t0) * r, y + Math.sin(t0) * r, x + Math.cos(t1) * r, y + Math.sin(t1) * r, c, 1, a);
    }
  };
  // --- the barrow graph
  const wp = nav.waypoints;
  if (o.graph !== false) {
    for (const s of wp.spaces) {
      if (s.hall) {
        for (let py = 0; py < h; py++) {
          for (let px = 0; px < w; px++) {
            const x = x0 + (px + 0.5) / ppm;
            const y = y1 - (py + 0.5) / ppm;
            const u = (x - s.hall.c[0]) / s.hall.a;
            const v = (y - s.hall.c[1]) / s.hall.b;
            if (u * u + v * v <= 1) put(px, py, COL.space, 0.75);
          }
        }
        ring(s.hall.c[0], s.hall.c[1], s.hall.a, COL.spaceEdge, 0.6); // the oval's width (the outline is approximate)
        for (const ob of s.obstacles) disc(ob[0], ob[1], ob[2] * ppm, COL.stone);
        continue;
      }
      const [pa, qa] = P(s.x0, s.y1);
      const [pb, qb] = P(s.x1, s.y0);
      for (let py = Math.max(0, Math.floor(qa)); py < Math.min(h, Math.ceil(qb)); py++) for (let px = Math.max(0, Math.floor(pa)); px < Math.min(w, Math.ceil(pb)); px++) put(px, py, s.h < 1.85 ? mix(COL.space, COL.hole, 0.35) : COL.space, 0.75);
      line(s.x0, s.y0, s.x1, s.y0, COL.spaceEdge, 1, 0.6);
      line(s.x1, s.y0, s.x1, s.y1, COL.spaceEdge, 1, 0.6);
      line(s.x1, s.y1, s.x0, s.y1, COL.spaceEdge, 1, 0.6);
      line(s.x0, s.y1, s.x0, s.y0, COL.spaceEdge, 1, 0.6);
      for (const ob of s.obstacles) disc(ob[0], ob[1], Math.max(1.5, ob[2] * ppm), COL.stone);
    }
    // edges: the portals of each space joined (the walkable graph)
    for (const s of wp.spaces) {
      for (let a = 0; a < s.portals.length; a++) {
        for (let b = a + 1; b < s.portals.length; b++) {
          const pa = wp.portals[s.portals[a]];
          const pb = wp.portals[s.portals[b]];
          const ok = wp.open[s.portals[a]] && wp.open[s.portals[b]];
          line(pa.x, pa.y, pb.x, pb.y, ok ? COL.portal : COL.door, Math.max(1, ppm / 6), ok ? 0.55 : 0.4);
        }
      }
    }
    wp.portals.forEach((p, i) => {
      const c = p.door ? (wp.open[i] ? COL.doorOpen : COL.door) : COL.portal;
      disc(p.x, p.y, Math.max(2, ppm * 0.35), c);
      if (p.mouth && p.mouth.outside) {
        line(p.x, p.y, p.mouth.outside[0], p.mouth.outside[1], COL.mouth, Math.max(1, ppm / 4));
        disc(p.mouth.outside[0], p.mouth.outside[1], Math.max(2, ppm * 0.3), COL.mouth);
      }
    });
  }
  // --- the spawn groups
  if (o.groups !== false) {
    for (const g of nav.groups.values()) {
      const ff = g.flow;
      if (ff && o.flowArrows !== false) {
        const step = Math.max(1, Math.round(o.flowStep ?? 4));
        for (let cy = 0; cy < ff.h; cy += step) {
          for (let cx = 0; cx < ff.w; cx += step) {
            const code = ff.dir[cy * ff.w + cx];
            if (code > 7) continue;
            const x = grid.x0 + ff.cx0 + cx + 0.5;
            const y = grid.y0 + ff.cy0 + cy + 0.5;
            const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][code];
            const L = 0.8 / Math.hypot(D[0], D[1]);
            line(x, y, x + D[0] * L, y + D[1] * L, COL.flow, 1, 0.8);
            disc(x, y, Math.max(0.6, ppm * 0.12), COL.flow, 0.9);
          }
        }
        ring(ff.hx, ff.hy, ff.r, COL.flow, 0.5);
      }
      ring(g.anchor.x, g.anchor.y, g.leash, COL.leash, 0.8);
      disc(g.home.x, g.home.y, Math.max(2.5, ppm * 0.5), COL.home);
      for (const p of g.points) disc(p.at[0], p.at[1], Math.max(2, ppm * 0.35), COL.point);
      void FLOW;
    }
  }
  // --- paths and marks
  for (const p of o.paths || []) {
    for (let i = 1; i < p.pts.length; i++) line(p.pts[i - 1][0], p.pts[i - 1][1], p.pts[i][0], p.pts[i][1], p.color || [255, 255, 255], p.thick ?? Math.max(1, ppm / 3));
    for (const q of p.pts) disc(q[0], q[1], Math.max(1.5, ppm * 0.2), p.color || [255, 255, 255]);
  }
  for (const m of o.marks || []) disc(m.at[0], m.at[1], (m.r ?? 0.5) * ppm, m.color || [255, 255, 255]);
  return { w, h, rgba };
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * The in-scene overlay (?debug view): the barrow graph and every agent's current path as world-space lines, 0.15 m
 * above the floor. One LineSegments, rewritten each update(); add it to the scene only in debug mode.
 */
export function createNavLines(ctx, nav, scene, { heightAt = () => 0 } = {}) {
  const THREE = ctx.THREE;
  const max = 4096;
  const pos = new Float32Array(max * 6);
  const col = new Float32Array(max * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 999;
  lines.name = 'nav-debug';
  scene.add(lines);
  let n = 0;
  const seg = (ax, ay, ah, bx, by, bh, c) => {
    if (n >= max) return;
    const o = n * 6;
    pos.set([ax, ah + 0.15, -ay, bx, bh + 0.15, -by], o);
    col.set([c[0] / 255, c[1] / 255, c[2] / 255, c[0] / 255, c[1] / 255, c[2] / 255], o);
    n++;
  };
  const wp = nav.waypoints;
  const floorOf = (si) => {
    const s = wp.spaces[si];
    return typeof s.floor === 'number' ? s.floor : Math.min(s.floor.f0, s.floor.f1);
  };
  return {
    lines,
    update() {
      n = 0;
      for (let si = 0; si < wp.spaces.length; si++) {
        const s = wp.spaces[si];
        const f = floorOf(si);
        for (let a = 0; a < s.portals.length; a++) {
          for (let b = a + 1; b < s.portals.length; b++) {
            const pa = wp.portals[s.portals[a]];
            const pb = wp.portals[s.portals[b]];
            const ok = wp.open[s.portals[a]] && wp.open[s.portals[b]];
            seg(pa.x, pa.y, f, pb.x, pb.y, f, ok ? COL.portal : COL.door);
          }
        }
      }
      for (const ag of nav.agents.values()) {
        const a = ag.enemy.fighter.actor;
        let px = a.x;
        let py = -a.z;
        let ph = a.y;
        for (let i = ag.i; i < ag.n; i++) {
          const x = ag.path[2 * i];
          const y = ag.path[2 * i + 1];
          const hh = ag.layer >= 0 ? ph : heightAt(x, y);
          seg(px, py, ph, x, y, hh, ag.mode === 2 ? COL.home : COL.point);
          px = x;
          py = y;
          ph = hh;
        }
      }
      geo.setDrawRange(0, n * 2);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() {
      scene.remove(lines);
      geo.dispose();
      mat.dispose();
    },
  };
}
