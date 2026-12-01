// W-61: the round corner minimap — hero-centred, north up, the baked map (assets/world/<map>/map.webp) under a soft
// fog, the lit fires, the known gates, the pile (T-8), the stlTrack marks; a dusk tint follows the light.
//
// Cost (TERV 7.2, the W-61 budget ≤ 0.2 ms CPU + GPU): no canvas redraw per frame. The map, the fog and the static
// markers live in ONE layer that only MOVES (a compositor `translate3d`), written only when the hero moved by ≥ ¼ px;
// the hero arrow rotates only when the yaw changed by ≥ 1°. The fog layer is a cols × rows canvas (one pixel per fog
// cell, bilinear-scaled by the compositor) repainted only when a cell opens; the static markers are rebuilt only when
// their signature changes (a fire lit, a gate crossed, the pile moved). The track marks (a pool of 8 dots) are
// written only while the hero's tracking runs.
// W-63: the main objective — its diamond (or, under the fog, its vague circle) is one more static marker of the moving
// layer; off the disc an amber rim arrow points to it, its rotation written only when the whole-degree angle changes.
//
// W-40b: a SHEETED map (meta.sheets: the mapbake's 640 px sheets of a big area) — the layer holds only the 3 × 3 sheets
// round the hero's sheet (nine <img> re-pointed when he crosses into another sheet), not the whole map; a small map
// keeps the one image.
//
//   const mm = createMinimap({ doc, meta, imageUrl, fog, sheetUrl })   sheetUrl(row, col) → the sheet's URL
//   mm.update(hero, frame, nightK, marks)   every rendered frame (cheap, see above)
//   mm.setMarkers(markers)                  markersOf() result (rare)
//   mm.setVisible(on) · mm.stats · mm.dispose()
import { arrowAngle, OBJECTIVE_TUNING } from './map-core.js';
import { MAP_TEXT } from './map-text.js';

/** Size (CSS px) and scale (CSS px per metre) of the minimap. */
export const MINIMAP = Object.freeze({ size: 176, pxPerM: 3, top: 164, right: 18, maxMarks: 8 });

const CSS = `
#minimap { position: fixed; top: var(--mm-top, ${MINIMAP.top}px); right: ${MINIMAP.right}px; width: ${MINIMAP.size}px; height: ${MINIMAP.size}px; z-index: 18;
  pointer-events: none; transform: scale(var(--ui-scale, 1)); transform-origin: top right; contain: strict; }
#minimap[hidden] { display: none; }
#minimap .mm-clip { position: absolute; inset: 6px; border-radius: 50%; overflow: hidden; background: #3b4a2e; isolation: isolate; }
#minimap .mm-world { position: absolute; left: 0; top: 0; will-change: transform; transform-origin: 0 0; }
#minimap .mm-world img, #minimap .mm-world canvas { position: absolute; left: 0; top: 0; display: block; }
#minimap .mm-world canvas { image-rendering: auto; }
#minimap .mm-dusk { position: absolute; inset: 0; background: radial-gradient(circle at 50% 50%, rgba(28, 32, 66, 0.35), rgba(14, 16, 34, 0.75)); opacity: 0; }
#minimap .mm-edge { position: absolute; inset: 0; border-radius: 50%; box-shadow: inset 0 0 18px 6px rgba(10, 9, 7, 0.7); }
#minimap .mm-ring { position: absolute; inset: 0; border-radius: 50%; border: 3px solid #7d6a45;
  box-shadow: 0 0 0 1px rgba(10, 9, 7, 0.85), inset 0 0 0 1px rgba(226, 194, 122, 0.45), 0 3px 10px rgba(0, 0, 0, 0.55); }
#minimap .mm-n { position: absolute; left: 50%; top: -3px; width: 20px; height: 20px; margin-left: -10px; border-radius: 50%; background: #1c1914;
  border: 1px solid #a48c58; color: #e2c27a; font: 600 11px/18px var(--ui-serif, Georgia, serif); text-align: center; }
#minimap .mm-hero { position: absolute; left: 50%; top: 50%; width: 0; height: 0; will-change: transform; }
#minimap .mm-hero::before { content: ''; position: absolute; left: -7px; top: -9px; border-left: 7px solid transparent; border-right: 7px solid transparent;
  border-bottom: 17px solid #f3d27a; filter: drop-shadow(0 0 2px rgba(0,0,0,0.9)); }
#minimap .mk { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; }
#minimap .mk.fire { background: radial-gradient(circle, #fff1b8 0 25%, #f0a040 45%, rgba(240, 120, 40, 0) 72%); width: 18px; height: 18px; margin: -9px 0 0 -9px; }
#minimap .mk.cold { background: #6d675a; border: 1px solid #2a2620; width: 8px; height: 8px; margin: -4px 0 0 -4px; }
#minimap .mk.gate { border-radius: 2px; transform: rotate(45deg); border: 1px solid #1c1914; width: 9px; height: 9px; margin: -5px 0 0 -5px; }
#minimap .mk.gate.done { opacity: 0.45; }
#minimap .mk.pile { background: radial-gradient(circle, #ffffff 0 22%, #9fd0ff 45%, rgba(120, 180, 255, 0) 72%); width: 16px; height: 16px; margin: -8px 0 0 -8px; }
#minimap .mk.pilev { border: 1px dashed rgba(170, 210, 255, 0.85); background: rgba(120, 170, 230, 0.12); }
#minimap .mk.spy { background: #d8432f; border: 1px solid #2a0d08; width: 7px; height: 7px; margin: -4px 0 0 -4px; box-shadow: 0 0 5px rgba(255, 80, 40, 0.8); }
#minimap .mk.spy.eye { background: #f2d35a; }
#minimap .mm-arrow { position: absolute; left: 50%; top: 50%; width: 0; height: 0; }
#minimap .mm-arrow i { position: absolute; left: -5px; top: ${-MINIMAP.size / 2 + 12}px; border-left: 5px solid transparent; border-right: 5px solid transparent; border-bottom: 9px solid #9fd0ff; }
#minimap .mk.obj { width: 13px; height: 13px; margin: -7px 0 0 -7px; border-radius: 2px; transform: rotate(45deg); background: #f0b43a; border: 2px solid #5a140c;
  box-shadow: 0 0 0 2px rgba(190, 52, 28, 0.75), 0 0 6px rgba(255, 200, 90, 0.9); }
#minimap .mk.objv { border: 2px dashed rgba(220, 90, 40, 0.95); background: rgba(240, 180, 58, 0.2); }
#minimap .mm-oarrow { position: absolute; left: 50%; top: 50%; width: 0; height: 0; }
#minimap .mm-oarrow i { position: absolute; left: -8px; top: ${-MINIMAP.size / 2 + OBJECTIVE_TUNING.rimInset}px; border-left: 8px solid transparent; border-right: 8px solid transparent;
  border-bottom: 13px solid #f0b43a; filter: drop-shadow(0 0 1px #5a140c) drop-shadow(0 0 2px rgba(0, 0, 0, 0.9)); }
`;

export function createMinimap({ doc = document, meta, imageUrl, fog, sheetUrl = null }) {
  if (!doc.getElementById('minimap-css')) {
    const st = doc.createElement('style');
    st.id = 'minimap-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const s = MINIMAP.pxPerM;
  const R = MINIMAP.size / 2 - 6;
  const wW = (meta.world.x1 - meta.world.x0) * s;
  const wH = (meta.world.z1 - meta.world.z0) * s;
  const root = doc.createElement('div');
  root.id = 'minimap';
  root.innerHTML = `<div class="mm-clip"><div class="mm-world"><img alt="" draggable="false"><canvas class="mm-fog"></canvas><div class="mm-mk"></div><div class="mm-tr"></div></div>`
    + `<div class="mm-dusk"></div><div class="mm-edge"></div><div class="mm-hero"></div><div class="mm-arrow" hidden><i></i></div><div class="mm-oarrow" hidden><i></i></div></div><div class="mm-ring"></div><div class="mm-n">${MAP_TEXT.north}</div>`;
  doc.body.appendChild(root);
  const q = (sel) => root.querySelector(sel);
  const world = q('.mm-world');
  const img = q('img');
  const SH = meta.sheets && sheetUrl ? meta.sheets : null;
  const sheetImgs = [];
  const sheetAt = { r: -1, c: -1 };
  if (SH) {
    img.remove();
    for (let k = 0; k < 9; k++) {
      const im = doc.createElement('img');
      im.alt = '';
      im.draggable = false;
      im.decoding = 'async';
      im.hidden = true;
      world.insertBefore(im, world.firstChild);
      sheetImgs.push(im);
    }
  } else {
    img.src = imageUrl;
    img.style.width = `${wW}px`;
    img.style.height = `${wH}px`;
  }
  /** W-40b: the 3 × 3 sheets round the sheet under a world point. */
  function placeSheets(X, Z) {
    const mPer = SH.px / meta.pxPerM; // metres per sheet
    const c = Math.floor((X - meta.world.x0) / mPer);
    const r = Math.floor((Z - meta.world.z0) / mPer);
    if (r === sheetAt.r && c === sheetAt.c) return;
    sheetAt.r = r;
    sheetAt.c = c;
    stats.sheetMoves = (stats.sheetMoves || 0) + 1;
    let k = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const im = sheetImgs[k++];
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= SH.rows || cc >= SH.cols) {
          im.hidden = true;
          continue;
        }
        const wpx = Math.min(SH.px, meta.w - cc * SH.px);
        const hpx = Math.min(SH.px, meta.h - rr * SH.px);
        const url = sheetUrl(rr, cc);
        if (im.dataset.u !== url) {
          im.dataset.u = url;
          im.src = url;
          stats.sheetLoads = (stats.sheetLoads || 0) + 1;
        }
        im.style.left = `${(cc * mPer) * s}px`;
        im.style.top = `${(rr * mPer) * s}px`;
        im.style.width = `${(wpx / meta.pxPerM) * s}px`;
        im.style.height = `${(hpx / meta.pxPerM) * s}px`;
        im.hidden = false;
      }
    }
  }
  const fogCv = q('.mm-fog');
  fogCv.width = fog.cols;
  fogCv.height = fog.rows;
  fogCv.style.width = `${fog.cols * fog.cell * s}px`;
  fogCv.style.height = `${fog.rows * fog.cell * s}px`;
  const fogX = fogCv.getContext('2d');
  const mkEl = q('.mm-mk');
  const trEl = q('.mm-tr');
  const heroEl = q('.mm-hero');
  const duskEl = q('.mm-dusk');
  const arrowEl = q('.mm-arrow');
  const oArrowEl = q('.mm-oarrow');
  const trPool = [];
  for (let i = 0; i < MINIMAP.maxMarks; i++) {
    const e = doc.createElement('div');
    e.className = 'mk spy';
    e.hidden = true;
    trEl.appendChild(e);
    trPool.push(e);
  }
  const stats = { updates: 0, writes: 0, fogPaints: 0, markerBuilds: 0, ms: 0, maxMs: 0, frames: 0 };
  const shown = { tx: NaN, ty: NaN, rot: NaN, night: -1, fogV: -1, marks: 0, arrow: null, oArrow: null };
  let visible = true;
  let pile = null;
  let objective = null; // W-63

  function paintFog() {
    const im = fogX.createImageData(fog.cols, fog.rows);
    const d = im.data;
    for (let cy = 0; cy < fog.rows; cy++) {
      for (let cx = 0; cx < fog.cols; cx++) {
        const i = (cy * fog.cols + cx) * 4;
        const open = fog.has(cx, cy);
        d[i] = 196;
        d[i + 1] = 184;
        d[i + 2] = 150;
        d[i + 3] = open ? 0 : 238;
      }
    }
    fogX.putImageData(im, 0, 0);
    shown.fogV = fog.version;
    stats.fogPaints++;
  }

  const px = (X) => (X - meta.world.x0) * s;
  const pz = (Z) => (Z - meta.world.z0) * s;
  const api = {
    root,
    stats,
    setMarkers(m) {
      let h = '';
      for (const f of m.fires) {
        if (!f.lit && !fog.discoveredAt(f.x, f.z)) continue;
        h += `<div class="mk ${f.lit ? 'fire' : 'cold'}" style="left:${px(f.x).toFixed(1)}px;top:${pz(f.z).toFixed(1)}px"></div>`;
      }
      for (const g of m.gates) {
        if (!g.known) continue;
        h += `<div class="mk gate${g.crossed ? ' done' : ''}" style="left:${px(g.x).toFixed(1)}px;top:${pz(g.z).toFixed(1)}px;background:${g.color}"></div>`;
      }
      pile = m.pile;
      if (m.pile) {
        const p = m.pile;
        if (p.exact) h += `<div class="mk pile" style="left:${px(p.x).toFixed(1)}px;top:${pz(p.z).toFixed(1)}px"></div>`;
        else {
          const d = p.r * 2 * s;
          h += `<div class="mk pilev" style="left:${px(p.x).toFixed(1)}px;top:${pz(p.z).toFixed(1)}px;width:${d}px;height:${d}px;margin:${-d / 2}px 0 0 ${-d / 2}px"></div>`;
        }
      }
      // W-63: the main objective (last: drawn over the others)
      objective = m.objective || null;
      if (objective) {
        const o = objective;
        if (o.exact) h += `<div class="mk obj" style="left:${px(o.x).toFixed(1)}px;top:${pz(o.z).toFixed(1)}px"></div>`;
        else {
          const d = o.r * 2 * s;
          h += `<div class="mk objv" style="left:${px(o.x).toFixed(1)}px;top:${pz(o.z).toFixed(1)}px;width:${d}px;height:${d}px;margin:${-d / 2}px 0 0 ${-d / 2}px"></div>`;
        }
      }
      shown.oArrow = undefined; // (re-evaluated on the next update)
      mkEl.innerHTML = h;
      stats.markerBuilds++;
    },
    /** Every rendered frame: hero (fighter), frame, the night weight 0…1, the track marks (map-core trackMarks). */
    update(hero, frame, nightK = 0, marks = null) {
      if (!visible || !hero?.actor) return;
      const t0 = performance.now();
      stats.updates++;
      const a = hero.actor;
      if (SH) placeSheets(a.x, a.z);
      if (fog.version !== shown.fogV) paintFog();
      // the moving layer: quarter-pixel steps (sub-pixel translate is composited smoothly)
      const tx = Math.round((R - px(a.x)) * 4) / 4;
      const ty = Math.round((R - pz(a.z)) * 4) / 4;
      if (tx !== shown.tx || ty !== shown.ty) {
        world.style.transform = `translate3d(${tx}px,${ty}px,0)`;
        shown.tx = tx;
        shown.ty = ty;
        stats.writes++;
      }
      const rot = Math.round((arrowAngle(a.yaw || 0) * 180) / Math.PI);
      if (rot !== shown.rot) {
        heroEl.style.transform = `rotate(${rot}deg)`;
        shown.rot = rot;
        stats.writes++;
      }
      const nk = Math.round(nightK * 20) / 20;
      if (nk !== shown.night) {
        duskEl.style.opacity = String(nk);
        shown.night = nk;
        stats.writes++;
      }
      // the pile off the disc: an arrow on the rim (T-8: „jelző + irány”)
      let ang = null;
      if (pile && pile.exact) {
        const dx = pile.x - a.x;
        const dz = pile.z - a.z;
        if (dx * dx + dz * dz > (R / s) * (R / s)) ang = Math.round((Math.atan2(dx, -dz) * 180) / Math.PI);
      }
      if (ang !== shown.arrow) {
        arrowEl.hidden = ang === null;
        if (ang !== null) arrowEl.style.transform = `rotate(${ang}deg)`;
        shown.arrow = ang;
        stats.writes++;
      }
      // W-63: the main objective off the disc → the amber rim arrow (a vague one: once its circle leaves the disc too)
      let oAng = null;
      if (objective) {
        const dx = objective.x - a.x;
        const dz = objective.z - a.z;
        const lim = (R - OBJECTIVE_TUNING.rimInset) / s + (objective.exact ? 0 : objective.r);
        if (dx * dx + dz * dz > lim * lim) oAng = Math.round((Math.atan2(dx, -dz) * 180) / Math.PI);
      }
      if (oAng !== shown.oArrow) {
        oArrowEl.hidden = oAng === null;
        if (oAng !== null) oArrowEl.style.transform = `rotate(${oAng}deg)`;
        shown.oArrow = oAng;
        stats.writes++;
        stats.objArrow = oAng;
      }
      const n = marks ? Math.min(marks.length, trPool.length) : 0;
      if (n || shown.marks) {
        for (let i = 0; i < trPool.length; i++) {
          const e = trPool[i];
          if (i < n) {
            const m = marks[i];
            e.hidden = false;
            e.className = m.spy ? 'mk spy eye' : 'mk spy';
            e.style.transform = `translate3d(${px(m.x).toFixed(1)}px,${pz(m.z).toFixed(1)}px,0)`;
          } else if (!e.hidden) e.hidden = true;
        }
        shown.marks = n;
        stats.writes++;
      }
      const ms = performance.now() - t0;
      stats.ms += ms;
      stats.frames++;
      if (ms > stats.maxMs) stats.maxMs = ms;
    },
    setVisible(on) {
      visible = !!on;
      root.hidden = !visible;
      if (visible) shown.tx = shown.ty = shown.rot = NaN;
    },
    get visible() {
      return visible;
    },
    /** W-63 (QA): the objective marker shown and the rim arrow's angle (degrees clockwise from north, null: none). */
    get objective() {
      return objective ? { ...objective, arrow: shown.oArrow ?? null, arrowShown: !oArrowEl.hidden } : null;
    },
    /** W-40b (QA): the sheet under the hero and the sheets shown. */
    get sheets() {
      return SH ? { at: { ...sheetAt }, shown: sheetImgs.filter((m) => !m.hidden).map((m) => m.dataset.u) } : null;
    },
    dispose() {
      root.remove();
    },
  };
  // the track marks are positioned by translate from the layer's origin (left/top 0)
  for (const e of trPool) {
    e.style.left = '0px';
    e.style.top = '0px';
  }
  paintFog();
  return api;
}
