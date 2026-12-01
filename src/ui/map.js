// W-61: the full-screen map (M / the pad's View button) and the corner minimap (minimap.js), mounted by the HUD
// (hud.js: one hook) on pages whose area has a baked map (map-core.js MAP_AREAS; tools/mapbake).
//
// The full map: the painted top view (assets/world/<map>/map.webp), the fog over the undiscovered cells (state.map,
// additive save field), the zone names (certain canon names only), the hero's place and facing, the lit fires (fast
// travel — W-20d absorbed), the known power gates with their target level in the danger colour (TERV-2b 1.4; the L-3
// waymark shows the next gate even under the fog), the faint pile (T-8: exact, else a vague circle), the stlTrack marks
// (W-34h: every enemy the tracking shows, the spy as an eye), W-63: the main quest's current objective (the area's
// ctx.mainObjective(); under the fog only its rough area; an edge arrow when it is out of view). It pauses the loop ('map') while open; the pad is polled
// per rendered frame from the Gamepad API (the input system does not step while paused), like the menus (screens.js).
//
// Controls (no mouse-only step — the user's standing rule):
//   pad   View / B close · left stick pan · LT / RT (or the right stick) zoom · d-pad ← → / LB RB the next lit fire ·
//         A on a fire: select → A again: travel · X minimap on / off · Y the view to the main objective (W-63)
//   kbm   M / Esc close · W A S D / arrows / mouse drag pan · wheel / + − zoom · Tab / Q E the next fire · Enter or a
//         click on a fire: select → again: travel · K minimap on / off · O the view to the main objective (W-63)
//
// Opening: the input action `map` when the bindings have it (the W-37 merge, see NOTES-W61), else a TEMPORARY local
// listener — key M (no game binding uses it) and a View TAP on the pad (released within 20 frames; in the Shire page the
// View press — `equipment` — does nothing during play). Never while the loop is paused for anything else (the pause
// menu), the rest menu is open, or the hero is down.
//
//   const m = mountMap({ doc, bus, ctx, getHero });   // null when the page has no baked map
//   m.open() · m.close() · m.isOpen · m.travel(fireId) · m.minimap · m.fog · m.meta · m.ready (a promise) · m.stats
import { BUTTONS } from '../input/bindings.js';
import { codeGlyph, padFamily } from '../input/glyphs.js';
import { createFog, edgeArrow, heroInCombat, MAP_DEFAULTS, MAP_TUNING, mapIdFor, markersOf, nearestFire, toImage, trackMarks, arrowAngle } from './map-core.js';
import { MAP_TEXT as T } from './map-text.js';
import { createMinimap } from './minimap.js';
import { installTheme } from './theme.js';

const ROOT = new URL('../../', import.meta.url);
/** A View TAP: released within 20 rendered frames (≈ 0.33 s at 60 fps; frames, not ms, so a slow page still taps). */
const VIEW_TAP_FRAMES = 20;
const PAD = Object.freeze({ A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 });

const CSS = `
#map-screen { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: rgba(8, 8, 10, 0.82); }
#map-screen[hidden] { display: none; }
#map-screen .mp-frame { position: relative; width: min(1500px, 96vw); height: min(900px, 92vh); box-sizing: border-box; padding: 14px;
  background-image: var(--ui-corners), var(--ui-grain), var(--ui-parchment);
  background-position: 5px 5px, right 5px top 5px, left 5px bottom 5px, right 5px bottom 5px, 0 0, 0 0;
  background-repeat: no-repeat, no-repeat, no-repeat, no-repeat, repeat, no-repeat;
  box-shadow: 0 0 0 1px rgba(125, 106, 69, 0.45), 0 0 0 4px rgba(6, 6, 8, 0.75), 0 0 0 5px rgba(125, 106, 69, 0.22), 0 24px 70px rgba(0, 0, 0, 0.7); }
#map-screen .mp-view { position: absolute; left: 14px; top: 14px; right: 330px; bottom: 14px; overflow: hidden; border: 1px solid #5d4f34; background: #c4b896; cursor: grab; }
#map-screen .mp-view.drag { cursor: grabbing; }
#map-screen canvas { display: block; width: 100%; height: 100%; }
#map-screen .mp-side { position: absolute; top: 14px; right: 14px; bottom: 14px; width: 302px; color: var(--ui-text); font: 15px/1.4 var(--ui-serif); display: flex; flex-direction: column; gap: 10px; }
#map-screen .mp-title { color: var(--ui-gold); font-size: 26px; letter-spacing: .04em; text-align: center; padding-top: 6px; }
#map-screen .mp-sub { color: var(--ui-muted); font-style: italic; text-align: center; font-size: 14px; margin-top: -8px; }
#map-screen .mp-rule { height: 1px; background: var(--ui-rule); margin: 2px 12px; }
#map-screen .mp-legend div { display: flex; align-items: center; gap: 10px; color: #d8ccb0; font-size: 14px; min-height: 22px; }
#map-screen .mp-legend i { flex: 0 0 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; }
#map-screen .mp-info { min-height: 84px; padding: 8px 12px; border-left: 1px solid var(--ui-line); background: rgba(201, 184, 138, 0.06); }
#map-screen .mp-info b { color: var(--ui-gold); font-weight: normal; font-size: 17px; }
#map-screen .mp-info .warn { color: #e08a6a; font-style: italic; }
#map-screen .mp-info .ask { color: #f0e4c4; }
#map-screen .mp-keys { margin-top: auto; display: flex; flex-direction: column; gap: 4px; font-size: 13.5px; color: var(--ui-muted); }
#map-screen .mp-keys div { display: flex; align-items: center; gap: 8px; }
#map-screen .mp-keys span.g { display: inline-flex; gap: 2px; min-width: 64px; justify-content: flex-end; }
`;

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The keys / buttons of the map screen (fixed, like the menus): [pad codes], [kbm codes], text. */
const KEYS = [
  [['LS'], ['KeyW', 'KeyA', 'KeyS', 'KeyD'], 'pan'],
  [[PAD.LT, PAD.RT], ['WheelUp'], 'zoom'],
  [[PAD.LEFT, PAD.RIGHT], ['Tab'], 'cycle'],
  [[PAD.A], ['Enter'], 'travel'],
  [[PAD.X], ['KeyK'], 'minimap'],
  [[PAD.Y], ['KeyO'], 'objective'], // W-63
  [[PAD.B], ['KeyM', 'Escape'], 'close'],
];

export function mountMap({ doc = document, bus, ctx, getHero }) {
  const mapId = mapIdFor(ctx?.params ? `?${ctx.params.toString()}` : undefined);
  if (!mapId || !ctx?.loop) return null;
  installTheme(doc);
  const cfg = ctx.settings?.define ? ctx.settings.define('map', MAP_DEFAULTS) : { ...MAP_DEFAULTS };
  if (ctx.params?.get?.('minimap') === '0') cfg.minimap = false;
  const base = new URL(`assets/world/${mapId}/`, ROOT);
  const stats = { opens: 0, closes: 0, travels: 0, refused: 0, revealed: 0, padOpens: 0, keyOpens: 0, padPolls: 0, padEdges: 0, frames: 0, draws: 0, saves: 0 };
  const hasAction = !!BUTTONS.map;
  const offs = [];
  let meta = null;
  let fog = null;
  let mm = null;
  let img = null;
  let markers = null;
  let markerSig = '';
  let restOpen = false;
  let lastReveal = -1e9;
  let saveDirty = false;
  const marks = [];
  const state = () => ctx.progression?.state || null;
  const hero = () => (getHero ? getHero() : null);
  const fighters = () => ctx.combat?.fighters || hero()?.world?.fighters || [];
  const frameNow = () => ctx.loop.frame ?? ctx.clock?.frame ?? 0;

  // ------------------------------------------------------------------------------------------- the full screen
  if (!doc.getElementById('map-css')) {
    const st = doc.createElement('style');
    st.id = 'map-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.id = 'map-screen';
  root.hidden = true;
  root.innerHTML = `<div class="mp-frame"><div class="mp-view"><canvas></canvas></div><div class="mp-side"><div class="mp-title"></div><div class="mp-sub"></div><div class="mp-rule"></div>`
    + '<div class="mp-legend"></div><div class="mp-rule"></div><div class="mp-info"></div><div class="mp-keys"></div></div></div>';
  doc.body.appendChild(root);
  const viewEl = root.querySelector('.mp-view');
  const cv = root.querySelector('canvas');
  const g = cv.getContext('2d');
  const titleEl = root.querySelector('.mp-title');
  const subEl = root.querySelector('.mp-sub');
  const legendEl = root.querySelector('.mp-legend');
  const infoEl = root.querySelector('.mp-info');
  const keysEl = root.querySelector('.mp-keys');
  /** View: the image point at the canvas centre (cu, cv) and the zoom (canvas px per image px). */
  const view = { cu: 0, cv: 0, z: 1, fit: 1, W: 0, H: 0, dpr: 1 };
  let open = false;
  let family = 'kbm';
  let sel = null; // the selected fire
  let ask = false; // the travel question is up
  let msg = '';
  let dirty = true;
  let fogCanvas = null;
  let fogV = -1;
  let resumeAt = false;
  let guard = 0;

  function fitView() {
    const r = viewEl.getBoundingClientRect();
    view.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    view.W = Math.max(1, Math.round(r.width * view.dpr));
    view.H = Math.max(1, Math.round(r.height * view.dpr));
    cv.width = view.W;
    cv.height = view.H;
    view.fit = Math.min(view.W / meta.w, view.H / meta.h);
  }
  function clampView() {
    view.z = Math.max(view.fit, Math.min(view.fit * 4, view.z));
    const hw = view.W / 2 / view.z;
    const hh = view.H / 2 / view.z;
    view.cu = hw * 2 >= meta.w ? meta.w / 2 : Math.max(hw, Math.min(meta.w - hw, view.cu));
    view.cv = hh * 2 >= meta.h ? meta.h / 2 : Math.max(hh, Math.min(meta.h - hh, view.cv));
  }
  const sx = (u) => (u - view.cu) * view.z + view.W / 2;
  const sy = (v) => (v - view.cv) * view.z + view.H / 2;

  function buildFogCanvas() {
    const c = doc.createElement('canvas');
    // W-40b: a big map's fog at ≤ 2048 px wide (drawn scaled over the image rect; a full 3520 × 2240 canvas is 31 MB)
    const fs = Math.min(1, 2048 / meta.w);
    const FW = Math.round(meta.w * fs);
    const FH = Math.round(meta.h * fs);
    c.width = FW;
    c.height = FH;
    const x = c.getContext('2d');
    // the clouds: a parchment-grey mottle
    x.fillStyle = '#c9bc9a';
    x.fillRect(0, 0, FW, FH);
    const n = doc.createElement('canvas');
    n.width = 64;
    n.height = 64;
    const nx = n.getContext('2d');
    const im = nx.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) {
      const v = (Math.sin(i * 12.9898 + (i >> 6) * 78.233) * 43758.5453) % 1;
      const a = Math.abs(v);
      im.data[i * 4] = 150;
      im.data[i * 4 + 1] = 138;
      im.data[i * 4 + 2] = 110;
      im.data[i * 4 + 3] = 40 + a * 60;
    }
    nx.putImageData(im, 0, 0);
    x.imageSmoothingEnabled = true;
    x.globalAlpha = 0.55;
    x.drawImage(n, 0, 0, FW, FH);
    x.globalAlpha = 0.35;
    x.drawImage(n, 0, 0, 32, 32, 0, 0, FW, FH);
    x.globalAlpha = 1;
    // the opened cells cut out, soft
    const m = doc.createElement('canvas');
    m.width = fog.cols;
    m.height = fog.rows;
    const mx = m.getContext('2d');
    const mi = mx.createImageData(fog.cols, fog.rows);
    for (let cy = 0; cy < fog.rows; cy++) for (let cx = 0; cx < fog.cols; cx++) mi.data[(cy * fog.cols + cx) * 4 + 3] = fog.has(cx, cy) ? 255 : 0;
    mx.putImageData(mi, 0, 0);
    const cellPx = fog.cell * meta.pxPerM * fs;
    x.globalCompositeOperation = 'destination-out';
    x.filter = `blur(${Math.round(cellPx * 0.45)}px)`;
    x.drawImage(m, 0, 0, fog.cols * cellPx, fog.rows * cellPx);
    x.filter = 'none';
    x.globalCompositeOperation = 'source-over';
    fogCanvas = c;
    fogV = fog.version;
  }

  // W-40b: a SHEETED map (meta.sheets): `img` is the downscaled overview; zoomed in past its resolution, the full-
  // resolution sheets in view are drawn over it (loaded on demand, the view redrawn when one arrives)
  const sheetCache = new Map();
  const sheetUrl = (r, c) => new URL((meta.sheets.pattern || 'sheets/{row}_{col}.webp').replace('{row}', r).replace('{col}', c), base).href;
  function sheetImage(r, c) {
    const k = `${r}_${c}`;
    let e = sheetCache.get(k);
    if (!e) {
      const im = new Image();
      e = { im, ok: false };
      im.onload = () => {
        e.ok = true;
        dirty = true;
      };
      im.src = sheetUrl(r, c);
      sheetCache.set(k, e);
      stats.sheetLoads = (stats.sheetLoads || 0) + 1;
    }
    return e;
  }
  function drawSheets() {
    const S = meta.sheets;
    if (!S || view.z <= (meta.overviewW || meta.w) / meta.w * 1.05) return;
    const u0 = Math.max(0, view.cu - view.W / 2 / view.z);
    const u1 = Math.min(meta.w, view.cu + view.W / 2 / view.z);
    const v0 = Math.max(0, view.cv - view.H / 2 / view.z);
    const v1 = Math.min(meta.h, view.cv + view.H / 2 / view.z);
    for (let r = Math.floor(v0 / S.px); r <= Math.min(S.rows - 1, Math.floor(v1 / S.px)); r++) {
      for (let c = Math.floor(u0 / S.px); c <= Math.min(S.cols - 1, Math.floor(u1 / S.px)); c++) {
        const e = sheetImage(r, c);
        if (!e.ok) continue;
        g.drawImage(e.im, sx(c * S.px), sy(r * S.px), e.im.width * view.z, e.im.height * view.z);
      }
    }
  }

  const P = { u: 0, v: 0 };
  function drawFire(f, hi) {
    toImage(meta, f.x, f.z, P);
    const x = sx(P.u);
    const y = sy(P.v);
    const r = 11 * view.dpr;
    if (f.lit) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.2);
      gr.addColorStop(0, 'rgba(255,235,160,0.95)');
      gr.addColorStop(0.35, 'rgba(240,150,50,0.75)');
      gr.addColorStop(1, 'rgba(240,120,40,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r * 2.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2a1d10';
      g.beginPath();
      g.moveTo(x, y - r);
      g.quadraticCurveTo(x + r * 0.75, y - r * 0.1, x + r * 0.45, y + r * 0.55);
      g.lineTo(x - r * 0.45, y + r * 0.55);
      g.quadraticCurveTo(x - r * 0.75, y - r * 0.1, x, y - r);
      g.fill();
      g.fillStyle = '#ffcf6a';
      g.beginPath();
      g.moveTo(x, y - r * 0.7);
      g.quadraticCurveTo(x + r * 0.45, y, x + r * 0.25, y + r * 0.4);
      g.lineTo(x - r * 0.25, y + r * 0.4);
      g.quadraticCurveTo(x - r * 0.45, y, x, y - r * 0.7);
      g.fill();
    } else {
      g.fillStyle = '#5e584c';
      g.strokeStyle = '#2a2620';
      g.lineWidth = 1.5 * view.dpr;
      g.beginPath();
      g.arc(x, y, r * 0.55, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    if (hi) {
      g.strokeStyle = '#f3d27a';
      g.lineWidth = 2.5 * view.dpr;
      g.setLineDash([5 * view.dpr, 4 * view.dpr]);
      g.beginPath();
      g.arc(x, y, r * 1.9, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
  }
  /** W-63: the quest diamond (exact) or the vague circle (under the fog); off the view: the edge arrow. */
  const OBJ_COL = Object.freeze({ fill: '#f0b43a', line: '#5a140c', ring: 'rgba(190, 52, 28, 0.9)', vague: 'rgba(240, 180, 58, 0.16)' });
  function objectiveDiamond(x, y, r) {
    g.fillStyle = OBJ_COL.fill;
    g.strokeStyle = OBJ_COL.line;
    g.lineWidth = 2.5 * view.dpr;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r * 0.78, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r * 0.78, y);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = OBJ_COL.line;
    g.beginPath();
    g.arc(x, y, r * 0.24, 0, Math.PI * 2);
    g.fill();
  }
  function drawObjective() {
    const o = markers.objective;
    stats.objArrow = null;
    if (!o) return;
    const dpr = view.dpr;
    toImage(meta, o.x, o.z, P);
    const x = sx(P.u);
    const y = sy(P.v);
    const r = 14 * dpr;
    const rr = o.exact ? r * 1.9 : Math.max(20 * dpr, o.r * meta.pxPerM * view.z);
    const arrow = edgeArrow(view.W / 2, view.H / 2, x, y, view.W / 2, view.H / 2, 8 * dpr);
    if (!arrow || o.exact) {
      // (the vague circle is drawn even when its centre is off the view: the part in view still shows the area)
      g.lineWidth = 3 * dpr;
      g.strokeStyle = OBJ_COL.ring;
      g.fillStyle = o.exact ? 'rgba(0,0,0,0)' : OBJ_COL.vague;
      g.setLineDash(o.exact ? [] : [7 * dpr, 6 * dpr]);
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.setLineDash([]);
      if (o.exact) objectiveDiamond(x, y, r);
      else label('?', x, y, { size: 24, color: OBJ_COL.line, halo: 'rgba(240, 220, 170, 0.9)' });
    }
    if (!arrow) return;
    // the edge arrow: pulled 34 px in from the edge so the whole arrow (in its dark disc) stays in view
    const a = edgeArrow(view.W / 2, view.H / 2, x, y, view.W / 2, view.H / 2, 34 * dpr);
    stats.objArrow = { x: Math.round(a.x), y: Math.round(a.y), deg: Math.round((a.ang * 180) / Math.PI) };
    g.save();
    g.translate(a.x, a.y);
    g.fillStyle = 'rgba(20, 14, 8, 0.55)';
    g.beginPath();
    g.arc(0, 0, 23 * dpr, 0, Math.PI * 2);
    g.fill();
    g.rotate(a.ang);
    g.fillStyle = OBJ_COL.fill;
    g.strokeStyle = OBJ_COL.line;
    g.lineWidth = 2.5 * dpr;
    g.beginPath();
    g.moveTo(0, -21 * dpr);
    g.lineTo(13 * dpr, -3 * dpr);
    g.lineTo(5 * dpr, -3 * dpr);
    g.lineTo(5 * dpr, 6 * dpr);
    g.lineTo(-5 * dpr, 6 * dpr);
    g.lineTo(-5 * dpr, -3 * dpr);
    g.lineTo(-13 * dpr, -3 * dpr);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  function label(text, x, y, o = {}) {
    g.font = `${o.italic ? 'italic ' : ''}${o.size * view.dpr}px ${getComputedStyle(doc.body).getPropertyValue('--ui-serif') || 'Georgia, serif'}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 4 * view.dpr;
    g.strokeStyle = o.halo || 'rgba(232, 220, 190, 0.85)';
    g.strokeText(text, x, y);
    g.fillStyle = o.color || '#3a2a18';
    g.fillText(text, x, y);
  }

  function draw() {
    dirty = false;
    stats.draws++;
    if (!meta || !img) return;
    if (fog.version !== fogV || !fogCanvas) buildFogCanvas();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#2a251c';
    g.fillRect(0, 0, view.W, view.H);
    const x0 = sx(0);
    const y0 = sy(0);
    g.imageSmoothingEnabled = true;
    g.drawImage(img, x0, y0, meta.w * view.z, meta.h * view.z);
    drawSheets();
    g.drawImage(fogCanvas, x0, y0, meta.w * view.z, meta.h * view.z);
    const dpr = view.dpr;
    // zone names (in the discovered parts only)
    for (const zn of meta.zones || []) {
      if (zn.check || !fog.discoveredAt(zn.x, zn.z)) continue;
      toImage(meta, zn.x, zn.z, P);
      const size = zn.size === 'l' ? 30 : zn.size === 'm' ? 21 : 16;
      label(zn.hu, sx(P.u), sy(P.v), { size, italic: !!zn.water || zn.size !== 'l', color: zn.water ? '#1f3d58' : '#3a2a18' });
    }
    // the waymark line (L-3): from the nearest lit fire to the gate
    for (const gt of markers.gates) {
      if (!gt.waymark) continue;
      const f = markers.fires.find((ff) => ff.lit);
      if (!f) continue;
      toImage(meta, f.x, f.z, P);
      const ax = sx(P.u);
      const ay = sy(P.v);
      toImage(meta, gt.x, gt.z, P);
      g.strokeStyle = 'rgba(243, 210, 122, 0.85)';
      g.lineWidth = 2.5 * dpr;
      g.setLineDash([3 * dpr, 7 * dpr]);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(sx(P.u), sy(P.v));
      g.stroke();
      g.setLineDash([]);
    }
    // gates
    for (const gt of markers.gates) {
      if (!gt.known) continue;
      toImage(meta, gt.x, gt.z, P);
      const x = sx(P.u);
      const y = sy(P.v);
      const r = 13 * dpr;
      g.globalAlpha = gt.crossed ? 0.55 : 1;
      g.fillStyle = gt.color;
      g.strokeStyle = '#1c1914';
      g.lineWidth = 2 * dpr;
      g.beginPath(); // a shield
      g.moveTo(x - r, y - r);
      g.lineTo(x + r, y - r);
      g.lineTo(x + r, y + r * 0.1);
      g.quadraticCurveTo(x + r * 0.9, y + r * 0.9, x, y + r * 1.3);
      g.quadraticCurveTo(x - r * 0.9, y + r * 0.9, x - r, y + r * 0.1);
      g.closePath();
      g.fill();
      g.stroke();
      g.globalAlpha = 1;
      label(gt.code, x, y - r * 0.05, { size: 12, color: '#1c1914', halo: 'rgba(0,0,0,0)' });
      label(`${gt.crossed ? '✓ ' : ''}${T.target(gt.target)}`, x, y + r * 2.05, { size: 13, color: '#1c1914', halo: gt.color });
    }
    // the pile
    if (markers.pile) {
      const p = markers.pile;
      toImage(meta, p.x, p.z, P);
      const x = sx(P.u);
      const y = sy(P.v);
      if (p.exact) {
        const gr = g.createRadialGradient(x, y, 0, x, y, 16 * dpr);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.4, 'rgba(160,210,255,0.85)');
        gr.addColorStop(1, 'rgba(120,180,255,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, 16 * dpr, 0, Math.PI * 2);
        g.fill();
      } else {
        g.strokeStyle = 'rgba(60,110,170,0.9)';
        g.fillStyle = 'rgba(120,170,230,0.14)';
        g.lineWidth = 2 * dpr;
        g.setLineDash([6 * dpr, 5 * dpr]);
        g.beginPath();
        g.arc(x, y, p.r * meta.pxPerM * view.z, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.setLineDash([]);
      }
    }
    // fires
    for (const f of markers.fires) {
      if (!f.lit && !fog.discoveredAt(f.x, f.z)) continue;
      drawFire(f, sel && sel.id === f.id);
    }
    // the stlTrack marks
    for (const m of marks) {
      toImage(meta, m.x, m.z, P);
      const x = sx(P.u);
      const y = sy(P.v);
      g.fillStyle = 'rgba(216,67,47,0.25)';
      g.beginPath(); // the view cone
      g.moveTo(x, y);
      g.arc(x, y, 34 * dpr, Math.PI / 2 - m.yaw - 0.5, Math.PI / 2 - m.yaw + 0.5);
      g.closePath();
      g.fill();
      if (m.spy) {
        g.fillStyle = '#f2d35a';
        g.strokeStyle = '#2a0d08';
        g.lineWidth = 2 * dpr;
        g.beginPath();
        g.ellipse(x, y, 11 * dpr, 6 * dpr, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#2a0d08';
        g.beginPath();
        g.arc(x, y, 3 * dpr, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = '#d8432f';
        g.strokeStyle = '#2a0d08';
        g.lineWidth = 2 * dpr;
        g.beginPath();
        g.arc(x, y, 6 * dpr, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
    drawObjective();
    // the hero
    const h = hero();
    if (h?.actor) {
      toImage(meta, h.actor.x, h.actor.z, P);
      const x = sx(P.u);
      const y = sy(P.v);
      g.save();
      g.translate(x, y);
      g.rotate(arrowAngle(h.actor.yaw || 0));
      const r = 15 * dpr;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.arc(0, 2 * dpr, r * 1.05, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f3d27a';
      g.strokeStyle = '#2a1d10';
      g.lineWidth = 2.5 * dpr;
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.7, r * 0.75);
      g.lineTo(0, r * 0.35);
      g.lineTo(-r * 0.7, r * 0.75);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
    // the pad cursor (the selection point)
    if (family !== 'kbm') {
      const x = view.W / 2;
      const y = view.H / 2;
      g.strokeStyle = 'rgba(40,28,16,0.85)';
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.arc(x, y, 9 * dpr, 0, Math.PI * 2);
      g.moveTo(x - 16 * dpr, y);
      g.lineTo(x - 5 * dpr, y);
      g.moveTo(x + 5 * dpr, y);
      g.lineTo(x + 16 * dpr, y);
      g.moveTo(x, y - 16 * dpr);
      g.lineTo(x, y - 5 * dpr);
      g.moveTo(x, y + 5 * dpr);
      g.lineTo(x, y + 16 * dpr);
      g.stroke();
    }
  }

  // ------------------------------------------------------------------------------------------- side panel
  const glyph = (codes, dev) => codes.map((c) => (c === 'LS' ? `<span class="pb pt">LS</span>` : codeGlyph(c, dev, family))).join('');
  function writeSide() {
    titleEl.textContent = meta.hu || T.title;
    subEl.textContent = T.explored(Math.round(fog.ratio() * 100));
    const sw = (inner) => `<i>${inner}</i>`;
    legendEl.innerHTML = [
      [sw('<svg width="18" height="20" viewBox="0 0 18 20"><path d="M9 1 L16 17 L9 13 L2 17Z" fill="#f3d27a" stroke="#2a1d10" stroke-width="1.6"/></svg>'), T.you],
      [sw('<svg width="20" height="20"><circle cx="10" cy="10" r="9" fill="#f0a040" opacity=".55"/><path d="M10 3 Q15 10 13 15 L7 15 Q5 10 10 3Z" fill="#ffcf6a" stroke="#2a1d10" stroke-width="1.4"/></svg>'), T.fire],
      [sw('<svg width="20" height="22"><path d="M3 3 H17 V11 Q16 17 10 20 Q4 17 3 11Z" fill="#f2d35a" stroke="#1c1914" stroke-width="1.6"/></svg>'), T.gate],
      [sw('<svg width="20" height="20"><circle cx="10" cy="10" r="8" fill="#9fd0ff"/><circle cx="10" cy="10" r="3" fill="#fff"/></svg>'), T.pile],
      [sw('<svg width="20" height="20"><circle cx="10" cy="10" r="6" fill="#d8432f" stroke="#2a0d08" stroke-width="1.6"/></svg>'), `${T.spy} · <svg width="20" height="12" style="vertical-align:middle"><ellipse cx="10" cy="6" rx="9" ry="5" fill="#f2d35a" stroke="#2a0d08"/><circle cx="10" cy="6" r="2.4" fill="#2a0d08"/></svg> ${T.spyEye}`],
      [sw('<svg width="20" height="20"><rect x="1" y="1" width="18" height="18" fill="#c9bc9a" stroke="#7d6a45"/></svg>'), T.fog],
      ...(cfg.objective !== false ? [[sw('<svg width="20" height="22" viewBox="0 0 20 22"><path d="M10 2 L18 11 L10 20 L2 11Z" fill="#f0b43a" stroke="#5a140c" stroke-width="1.8"/><circle cx="10" cy="11" r="2.2" fill="#5a140c"/></svg>'), T.objective]] : []), // W-63
    ].map(([i, t]) => `<div>${i}<span>${t}</span></div>`).join('');
    const pad = family !== 'kbm';
    keysEl.innerHTML = KEYS.map(([pc, kc, k]) => `<div><span class="g">${pad ? glyph(pc, 'pad') : glyph(kc, 'kbm')}</span><span>${esc(T.controls[k])}</span></div>`).join('')
      + `<div><span class="g"></span><span>${cfg.minimap ? T.minimapOn : T.minimapOff}</span></div>`;
    writeInfo();
  }
  function writeInfo() {
    const pad = family !== 'kbm';
    let h = '';
    if (sel) {
      h += `<b>${esc(sel.hu)}</b><br>`;
      if (ask) h += `<span class="ask">${esc(T.travelAsk(sel.hu))}</span><br>${pad ? codeGlyph(PAD.A, 'pad', family) : codeGlyph('Enter', 'kbm')} ${T.travelYes} · ${pad ? codeGlyph(PAD.B, 'pad', family) : codeGlyph('Escape', 'kbm')} ${T.travelNo}`;
      else h += `${pad ? codeGlyph(PAD.A, 'pad', family) : codeGlyph('Enter', 'kbm')} ${T.controls.travel}`;
    }
    if (!sel) h += objectiveInfo(); // W-63
    if (msg) h += `${h ? '<br>' : ''}<span class="warn">${esc(msg)}</span>`;
    infoEl.innerHTML = h;
  }

  /** W-63: the main objective's lines of the info box (the label only when its place is discovered — fog-safe). */
  function objectiveInfo() {
    if (cfg.objective === false) return '';
    const o = markers?.objective;
    const pad = family !== 'kbm';
    const key = pad ? codeGlyph(PAD.Y, 'pad', family) : codeGlyph('KeyO', 'kbm');
    if (!o) return `<b>${esc(T.objectiveHead)}</b><br>${esc(T.objectiveNone)}`;
    return `<b>${esc(T.objectiveHead)}</b><br>${esc(o.exact && o.label ? o.label : o.exact ? T.objective : T.objectiveVague)}<br>${key} ${esc(T.controls.objective)}`;
  }

  // ------------------------------------------------------------------------------------------- actions
  /** W-63: the area's current main objective (ctx.mainObjective — { id, x, z, label }) unless switched off. */
  function mainObjective() {
    if (cfg.objective === false || typeof ctx.mainObjective !== 'function') return null;
    try {
      return ctx.mainObjective() || null;
    } catch (e) {
      console.warn('map: mainObjective', e);
      return null;
    }
  }
  function refreshMarkers(force = false) {
    if (!meta) return;
    const s = state();
    const m = markersOf(meta, s, { fog, objective: mainObjective() });
    const o = m.objective;
    const sig = JSON.stringify([m.fires.map((f) => f.lit), m.gates.map((gt) => [gt.known, gt.crossed, gt.color, gt.waymark]), m.pile, o ? [o.id, Math.round(o.x), Math.round(o.z), o.exact] : null]);
    markers = m;
    if (sig !== markerSig || force) {
      markerSig = sig;
      mm?.setMarkers(m);
      if (open) {
        writeInfo();
        dirty = true;
      }
    }
  }
  /** W-63: centres the open map's view on the main objective (pad Y / key O). */
  function focusObjective() {
    const o = markers?.objective;
    if (!o) {
      msg = cfg.objective === false ? T.objectiveOff : T.objectiveNone;
      writeInfo();
      return false;
    }
    sel = null;
    ask = false;
    msg = '';
    toImage(meta, o.x, o.z, P);
    view.cu = P.u;
    view.cv = P.v;
    clampView();
    stats.objFocus = (stats.objFocus || 0) + 1;
    writeInfo();
    dirty = true;
    return true;
  }
  function litFires() {
    return markers ? markers.fires.filter((f) => f.lit) : [];
  }
  function select(f, center = false) {
    sel = f;
    ask = false;
    msg = '';
    if (f && center) {
      toImage(meta, f.x, f.z, P);
      view.cu = P.u;
      view.cv = P.v;
      clampView();
    }
    writeInfo();
    dirty = true;
  }
  function cycle(d) {
    const L = litFires();
    if (!L.length) return;
    const i = sel ? L.findIndex((f) => f.id === sel.id) : -1;
    select(L[(i + d + L.length * 2) % L.length], true);
  }
  function confirm() {
    if (!sel) {
      // the pad cursor: the lit fire at the view centre
      const f = nearestFire(meta, markers.fires, view.cu, view.cv, 40 * view.dpr / view.z);
      if (f) select(f);
      return;
    }
    if (!ask) {
      ask = true;
      msg = '';
      writeInfo();
      return;
    }
    api.travel(sel.id);
  }
  function save() {
    fog?.save(state());
    try {
      ctx.progression?.save?.();
      stats.saves++;
    } catch (e) {
      console.warn('map: save failed', e);
    }
    saveDirty = false;
  }

  function onKey(e) {
    if (!open) return;
    if (e.code !== 'Tab' && e.code.startsWith('F') && e.code.length <= 3) return; // (F keys: debug)
    e.preventDefault();
    e.stopPropagation();
    if (e.type !== 'keydown') return;
    if (family !== 'kbm') {
      family = 'kbm';
      writeSide();
      dirty = true;
    }
    const c = e.code;
    if (c === 'Escape' || c === 'Backspace') {
      if (ask) {
        ask = false;
        writeInfo();
      } else api.close();
    } else if (c === 'KeyM' && !e.repeat) api.close();
    else if (c === 'Enter' || c === 'Space') confirm();
    else if (c === 'Tab' || c === 'KeyE') cycle(e.shiftKey ? -1 : 1);
    else if (c === 'KeyQ') cycle(-1);
    else if (c === 'KeyK') toggleMinimap();
    else if (c === 'KeyO') focusObjective(); // W-63
    else if (c === 'Equal' || c === 'NumpadAdd') zoomBy(1.25);
    else if (c === 'Minus' || c === 'NumpadSubtract') zoomBy(0.8);
    else keyHeld.add(c);
  }
  const keyHeld = new Set();
  function onKeyUp(e) {
    keyHeld.delete(e.code);
    if (open) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function zoomBy(f, cx = view.W / 2, cy = view.H / 2) {
    const u = (cx - view.W / 2) / view.z + view.cu;
    const v = (cy - view.H / 2) / view.z + view.cv;
    view.z *= f;
    clampView();
    view.cu = u - (cx - view.W / 2) / view.z;
    view.cv = v - (cy - view.H / 2) / view.z;
    clampView();
    dirty = true;
  }
  function toggleMinimap() {
    const on = !cfg.minimap;
    if (ctx.settings?.set && ctx.settings.get?.('map')) ctx.settings.set('map', 'minimap', on);
    else cfg.minimap = on;
    mm?.setVisible(on && !open);
    msg = on ? T.minimapOn : T.minimapOff;
    writeSide();
  }
  // mouse
  let drag = null;
  viewEl.addEventListener('mousedown', (e) => {
    if (!open) return;
    family = family === 'kbm' ? family : 'kbm';
    drag = { x: e.clientX, y: e.clientY, cu: view.cu, cv: view.cv, moved: false };
    viewEl.classList.add('drag');
  });
  doc.defaultView?.addEventListener('mousemove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) * view.dpr;
    const dy = (e.clientY - drag.y) * view.dpr;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    view.cu = drag.cu - dx / view.z;
    view.cv = drag.cv - dy / view.z;
    clampView();
    dirty = true;
  });
  doc.defaultView?.addEventListener('mouseup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    viewEl.classList.remove('drag');
    if (d.moved || !open) return;
    const r = viewEl.getBoundingClientRect();
    const u = ((e.clientX - r.left) * view.dpr - view.W / 2) / view.z + view.cu;
    const v = ((e.clientY - r.top) * view.dpr - view.H / 2) / view.z + view.cv;
    const f = nearestFire(meta, markers.fires, u, v, (24 * view.dpr) / view.z);
    if (f && sel && sel.id === f.id) confirm();
    else select(f || null);
  });
  viewEl.addEventListener('wheel', (e) => {
    if (!open) return;
    e.preventDefault();
    const r = viewEl.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, (e.clientX - r.left) * view.dpr, (e.clientY - r.top) * view.dpr);
  }, { passive: false });
  doc.defaultView?.addEventListener('keydown', onKey, true);
  doc.defaultView?.addEventListener('keyup', onKeyUp, true);
  offs.push(() => {
    doc.defaultView?.removeEventListener('keydown', onKey, true);
    doc.defaultView?.removeEventListener('keyup', onKeyUp, true);
  });
  // the TEMPORARY opening key (until the `map` action is merged into the bindings)
  const onOpenKey = (e) => {
    if (open || hasAction || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (api.open('key')) stats.keyOpens++;
  };
  doc.defaultView?.addEventListener('keydown', onOpenKey);
  offs.push(() => doc.defaultView?.removeEventListener('keydown', onOpenKey));

  // ------------------------------------------------------------------------------------------- the pads
  const prevPad = new Map();
  const viewDownAt = new Map();
  const REP = { first: 16, every: 6 };
  let rep = { key: 0, held: 0 };
  function pollPads(dtS) {
    const list = globalThis.navigator?.getGamepads ? globalThis.navigator.getGamepads() : [];
    let ax = 0;
    let ay = 0;
    let zoom = 0;
    let dir = 0;
    for (const pad of list) {
      if (!pad || !pad.connected) continue;
      stats.padPolls++;
      let prev = prevPad.get(pad.index);
      const fresh = !prev;
      if (fresh) prevPad.set(pad.index, (prev = new Uint8Array(pad.buttons.length)));
      for (let i = 0; i < pad.buttons.length && i < prev.length; i++) {
        const b = pad.buttons[i];
        const down = b && (b.pressed || b.value > 0.5) ? 1 : 0;
        if (down && !prev[i] && !fresh) padDown(pad, i);
        if (!down && prev[i]) padUp(pad, i);
        prev[i] = down;
      }
      if (!open) continue;
      const a = pad.axes || [];
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
      ax += dz(a[0] ?? 0) + dz(a[2] ?? 0) * 0.6;
      ay += dz(a[1] ?? 0);
      zoom += (pad.buttons[PAD.RT]?.value ?? 0) - (pad.buttons[PAD.LT]?.value ?? 0) - dz(a[3] ?? 0);
      if (pad.buttons[PAD.LEFT]?.pressed) dir = -1;
      else if (pad.buttons[PAD.RIGHT]?.pressed) dir = 1;
    }
    if (!open) return;
    if (ax || ay) {
      view.cu += (ax * 520 * dtS * view.dpr) / view.z;
      view.cv += (ay * 520 * dtS * view.dpr) / view.z;
      clampView();
      if (sel && !ask) {
        sel = null;
        writeInfo();
      }
      dirty = true;
    }
    if (Math.abs(zoom) > 0.05) zoomBy(1 + zoom * 1.6 * dtS);
    // a held d-pad direction repeats
    if (dir !== rep.key) rep = { key: dir, held: 0 };
    else if (dir) {
      rep.held++;
      if (rep.held > REP.first && rep.held % REP.every === 0) cycle(dir);
    }
    // keyboard pan (held keys)
    let kx = 0;
    let ky = 0;
    if (keyHeld.has('KeyA') || keyHeld.has('ArrowLeft')) kx--;
    if (keyHeld.has('KeyD') || keyHeld.has('ArrowRight')) kx++;
    if (keyHeld.has('KeyW') || keyHeld.has('ArrowUp')) ky--;
    if (keyHeld.has('KeyS') || keyHeld.has('ArrowDown')) ky++;
    if (kx || ky) {
      view.cu += (kx * 480 * dtS * view.dpr) / view.z;
      view.cv += (ky * 480 * dtS * view.dpr) / view.z;
      clampView();
      dirty = true;
    }
  }
  function padDown(pad, i) {
    stats.padEdges++;
    if (!open) {
      if (i === PAD.VIEW && !hasAction) viewDownAt.set(pad.index, stats.frames);
      return;
    }
    const fam = padFamily(pad.id);
    if (family !== fam) {
      family = fam;
      writeSide();
      dirty = true;
    }
    if (i === PAD.B) {
      if (ask) {
        ask = false;
        writeInfo();
      } else api.close();
    } else if (i === PAD.VIEW) api.close();
    else if (i === PAD.A) confirm();
    else if (i === PAD.X) toggleMinimap();
    else if (i === PAD.Y) focusObjective(); // W-63
    else if (i === PAD.LEFT || i === PAD.LB) cycle(-1);
    else if (i === PAD.RIGHT || i === PAD.RB) cycle(1);
    else if (i === PAD.UP) zoomBy(1.25);
    else if (i === PAD.DOWN) zoomBy(0.8);
  }
  function padUp(pad, i) {
    if (i !== PAD.VIEW || open || hasAction) return;
    const t = viewDownAt.get(pad.index);
    viewDownAt.delete(pad.index);
    if (t !== undefined && stats.frames - t <= VIEW_TAP_FRAMES) {
      family = padFamily(pad.id);
      if (api.open('pad')) stats.padOpens++;
    }
  }

  // ------------------------------------------------------------------------------------------- per frame
  let lastT = performance.now();
  const offFrame = ctx.loop.onFrame(() => {
    stats.frames++;
    const now = performance.now();
    const dtS = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    pollPads(dtS);
    if (resumeAt) {
      resumeAt = false;
      ctx.loop.resume('map');
      ctx.input?.resumeFocus?.();
      if (family === 'kbm' && ctx.input?.playing) ctx.input.requestPointerLock?.();
      guard = 10;
    }
    if (guard > 0) guard--;
    if (!meta) return;
    const h = hero();
    const fr = frameNow();
    // the action of the bindings (after the W-37 merge): cmd.map of the last step
    if (hasAction && !open && !guard && ctx.input?.intent?.(0)?.cmd?.map) {
      family = ctx.input.intent(0).family || family;
      api.open('action');
    }
    if (h?.actor && fr - lastReveal >= 10) {
      lastReveal = fr;
      const n = fog.revealAt(h.actor.x, h.actor.z, MAP_TUNING.revealR);
      if (n) {
        stats.revealed += n;
        saveDirty = true;
        fog.save(state());
        if (n && markers) refreshMarkers();
      }
      if (fr % 120 < 10) refreshMarkers();
    }
    trackMarks(h, fighters(), fr, marks);
    if (open) {
      if (dirty) draw();
    } else if (mm && cfg.minimap) {
      const w = ctx.time?.weights;
      mm.update(h, fr, w ? (w.night ?? 0) : 0, marks);
    }
  });
  offs.push(offFrame);
  offs.push(bus.on('restmenu:open', () => (restOpen = true)));
  offs.push(bus.on('restmenu:close', () => {
    restOpen = false;
    refreshMarkers();
  }));
  for (const ev of ['progression:rest', 'progression:death', 'progression:lantern', 'progression:pile']) offs.push(bus.on(ev, () => refreshMarkers()));
  if (ctx.settings?.onChange) {
    offs.push(ctx.settings.onChange((sec, key, v) => {
      if (sec === 'map' && key === 'minimap') mm?.setVisible(!!v && !open);
      if (sec === 'map' && key === 'objective') {
        cfg.objective = v !== false; // (W-63: the settings page may own another copy of the section)
        refreshMarkers(true);
      }
    }));
  }

  // ------------------------------------------------------------------------------------------- load
  const ready = (async () => {
    const r = await fetch(new URL('map.json', base));
    if (!r.ok) throw new Error(`map: ${mapId}/map.json ${r.status}`);
    meta = await r.json();
    const im = new Image();
    im.src = new URL(meta.image || 'map.webp', base).href;
    await im.decode();
    img = im;
    fog = createFog(meta, state());
    // the fires already lit open their surroundings
    for (const f of markersOf(meta, state(), {}).fires) if (f.lit) fog.revealAt(f.x, f.z, MAP_TUNING.fireR);
    mm = createMinimap({ doc, meta, imageUrl: im.src, fog, sheetUrl: meta.sheets ? sheetUrl : null }); // (W-40b: the sheets)
    mm.setVisible(!!cfg.minimap);
    refreshMarkers(true);
    return true;
  })().catch((e) => {
    console.warn(e.message || e);
    return false;
  });

  const api = {
    root,
    stats,
    ready,
    view,
    get meta() {
      return meta;
    },
    get fog() {
      return fog;
    },
    get minimap() {
      return mm;
    },
    get markers() {
      return markers;
    },
    /** The stlTrack marks of the last frame (map-core trackMarks). */
    get marks() {
      return marks;
    },
    get isOpen() {
      return open;
    },
    get selected() {
      return sel;
    },
    get asking() {
      return ask;
    },
    get message() {
      return msg;
    },
    get family() {
      return family;
    },
    /** Opens the full map; false when it cannot open now. */
    open(why = 'api') {
      if (open || !meta || !img) return false;
      const lp = ctx.loop;
      if (lp.paused || restOpen || guard > 0) return false;
      const h = hero();
      if (h && h.alive === false) return false;
      open = true;
      stats.opens++;
      if (why !== 'pad' && why !== 'action') family = ctx.input?.intent?.(0)?.family || 'kbm';
      lp.pause('map');
      ctx.input?.releasePointerLock?.();
      keyHeld.clear();
      if (saveDirty) fog.save(state());
      refreshMarkers();
      root.hidden = false;
      mm?.setVisible(false);
      fitView();
      view.z = Math.min(view.fit * 1.6, view.fit * 4);
      if (h?.actor) {
        toImage(meta, h.actor.x, h.actor.z, P);
        view.cu = P.u;
        view.cv = P.v;
      }
      clampView();
      sel = null;
      ask = false;
      msg = '';
      writeSide();
      dirty = true;
      draw();
      bus.emit('map:open', { map: meta.id, why });
      return true;
    },
    close() {
      if (!open) return false;
      open = false;
      stats.closes++;
      root.hidden = true;
      keyHeld.clear();
      mm?.setVisible(!!cfg.minimap);
      if (saveDirty) save();
      resumeAt = true; // the loop resumes on the next frame (the closing key never reaches the game)
      bus.emit('map:close', { map: meta.id });
      return true;
    },
    /** Fast travel to a lit fire (refused in a fight / to an unlit one). Returns { ok, reason }. */
    travel(fireId) {
      const f = markers?.fires.find((x) => x.id === fireId);
      const h = hero();
      if (!f || !f.lit) {
        msg = T.travelCold;
        stats.refused++;
        writeInfo();
        return { ok: false, reason: 'cold' };
      }
      if (heroInCombat(h, fighters(), frameNow())) {
        msg = T.travelFight;
        ask = false;
        stats.refused++;
        writeInfo();
        dirty = true;
        return { ok: false, reason: 'combat' };
      }
      const to = f.hero || { x: f.x, z: f.z + 2, yaw: 0 };
      if (ctx.wproto?.teleport) ctx.wproto.teleport(to.x, to.z, to.yaw);
      else if (ctx.mapTeleport) ctx.mapTeleport(to.x, to.z, to.yaw); // W-40b: a streamed area loads the tiles there first
      else if (h?.actor?.teleport) {
        h.actor.teleport(to.x, to.z, to.yaw);
        import('../camera/camera.js').then((m) => m.getCameraRig?.(ctx)?.snap?.()).catch(() => {});
      }
      fog.revealAt(to.x, to.z, MAP_TUNING.revealR);
      stats.travels++;
      saveDirty = true;
      bus.emit('map:travel', { map: meta.id, fire: f.id, x: to.x, z: to.z });
      if (open) api.close();
      else save();
      try {
        hudNotice?.(T.travelGo(f.hu));
      } catch {
        /* no HUD line */
      }
      return { ok: true };
    },
    refreshMarkers,
    toggleMinimap,
    focusObjective,
    /** W-40b (QA): redraw the open map on the next frame (after a view change made from outside). */
    redraw() {
      dirty = true;
    },
    dispose() {
      for (const off of offs) off?.();
      root.remove();
      mm?.dispose();
    },
  };
  let hudNotice = null;
  api.setNotice = (fn) => (hudNotice = fn);
  return api;
}
