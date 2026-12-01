// W-34e (TERV-2b 2.1–2.5): the "Hét csillag" talent tree screen — the rest menu's "Tehetségek" page of a Shire save.
// A full-screen view over the rest menu: a painted night sky with a faint map of Eriador, the lantern in the middle and
// the seven star-branches (Penge → Pajzs → Nyugathon öröksége → Tünde-tudás → Gyógyfű-tudás → Kósza → Íj és dobás,
// clockwise from the top) with their rings, links and the seven bridges; the detail panel on the right (name, kind,
// cost, the exact numbers before → after, the prerequisites, the gate, synergies); the free points, the keystone cap.
//
//   talentRow({ prog, go, say, fire, doc, ctx }) → the main page's row (null: not a Shire save / no talent block); its
//                                                 page carries `view` (the tree): the rest menu hands its input over
//   createTalentTree({ doc, prog, fire, ctx, onBack }) → the view: show(), hide(), nav / adjust / ok / back / step, and
//                                                 the QA surface (select, buyNow, undoNow, openRespec, stateOf, …)
//
// Node states (TERV-2b 2.3 + the coordinator's W-34d decision): owned (full colour, a lit link to its parent) ·
// available (a pulsing rim, 1 Hz) · reachable but no points · locked (the ring threshold / the parent / a bridge's 3 + 3:
// dark) · gated by the story (a padlock + the gate's name) · pending system ("hamarosan": shown, NOT buyable until its
// system exists — src/progression/modifiers.js nodeStatus, canBuy(…, { live: true })) · the keystone cap.
//
// Input: the stick / W A S D / the arrow keys jump the cursor to the nearest node in that direction (the mouse: hover);
// A / E / Enter / the left mouse button HELD 0.4 s buys (the hold is the confirmation); X / R undoes a node bought in
// this rest (free); View / T / Tab opens the respec dialog (branch forget, full respec — both confirmed twice, the price
// shown); LB / RB / Z / X zoom to the previous / next branch; B / Esc / Backspace zooms out, then goes back.
//
// Cost: nothing while closed — the DOM is built on the first open, hidden afterwards (display: none), its key listener
// is attached only while it is shown; no canvas animation (the sky is painted once per size), the only animation is the
// available nodes' CSS pulse (opacity: compositor only). A state change re-sets the 112 nodes' class strings (only the
// changed ones are written). No three.js, no shader: opening it compiles nothing.
import { LANTERNS } from '../data/camp.js';
import { BRANCHES, BRANCH_IDS, BRIDGE_MIN, KEYSTONE_CAP, RESPEC, TALENT_GATES, TALENT_LIST, TALENTS } from '../data/talents.js';
import { TALENT_TEXT as TT, TALENT_UI_TEXT as UT } from '../data/strings.hu.js';
import { codeGlyph } from '../input/glyphs.js';
import { buildMods, MOD_DEFS, nodeStatus } from '../progression/modifiers.js';
import { branchPoints, buyTalent, canBuy, forgetBranch, freshTalents, fullRespec, gateOpen, hasTalents, pointsOf, respecCost, talentMods, undoTalent } from '../progression/talents.js';
import { iconHtml, talentIconKey } from './icons.js';

// ------------------------------------------------------------------------------------------------- the layout (pure)
/** The design box (px): the tree is laid out in it once, then scaled to the screen. */
export const TREE_SIZE = 1380;
const CX = TREE_SIZE / 2;
/** Ring radii (TERV-2b 2.3: 5 rings); a node that hangs on a node of its own ring is staggered DS further out. */
const RING_R = Object.freeze({ 1: 200, 2: 285, 3: 375, 4: 480, 5: 622 });
const DS = 28;
/** The arc between two neighbouring slots of a ring (px). */
const SPACING = Object.freeze({ 1: 60, 2: 76, 3: 78, 4: 88, 5: 0 });
/** The node sizes (design px; TERV-2b 2.3: small 40 · notable 56 · keystone 64 · capstone 80 on the screen, here ×1.3
 *  so a 1080p screen — the tree scaled to ~0.75 — keeps them about that big). */
export const NODE_PX = Object.freeze({ small: 52, notable: 70, keystone: 82, capstone: 104, bridge: 48 });
const BRANCH_COLOR = Object.fromEntries(BRANCHES.map((b) => [b.id, b.color]));
const BRANCH_HU = Object.fromEntries(BRANCHES.map((b) => [b.id, b.hu]));
const axisOf = (b) => -Math.PI / 2 + (BRANCH_IDS.indexOf(b) * Math.PI * 2) / BRANCH_IDS.length;

/**
 * { pos: { id: { x, y, r, a, size } }, links, guides, labels } — built once (module). Each ring of a branch is one arc
 * of slots (every node its own slot, ordered by its parents' barycentre so the links barely cross); the keystone sits on
 * the axis (TERV-2b 2.3), the capstone at the ray's end; a node hanging on a node of its own ring is staggered outwards.
 */
function buildLayout() {
  const pos = {};
  const depth = {};
  const depthOf = (id) => {
    if (depth[id] != null) return depth[id];
    const t = TALENTS[id];
    depth[id] = t.req.length ? 1 + Math.max(...t.req.map(depthOf)) : 1;
    return depth[id];
  };
  /** All orders of a small list (a ring has at most 4 nodes: 24). */
  const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  /** The slots of a ring of n nodes (in SPACING units); with a keystone: integer slots, the keystone's at 0. */
  const slotsOf = (n, ks) => (ks ? null : Array.from({ length: n }, (_, i) => i - (n - 1) / 2));
  for (const b of BRANCH_IDS) {
    const lat = {};
    const rad = {};
    const xy = (id) => {
      const a = axisOf(b) + (lat[id] * SPACING[TALENTS[id].ring]) / rad[id];
      return [rad[id] * Math.cos(a), rad[id] * Math.sin(a)];
    };
    for (let ring = 1; ring <= 5; ring++) {
      const nodes = TALENT_LIST.filter((n) => n.branch === b && n.ring === ring);
      const d0 = Math.min(...nodes.map((n) => depthOf(n.id)));
      for (const n of nodes) rad[n.id] = RING_R[ring] + (ring === 5 ? 0 : (depthOf(n.id) - d0) * DS);
      if (ring === 1 || ring === 5) {
        nodes.forEach((n, i) => (lat[n.id] = ring === 5 ? 0 : i - (nodes.length - 1) / 2));
        continue;
      }
      // the best order: the shortest links to the parents (+ a penalty per crossing pair), the keystone on the axis
      const ks = nodes.find((n) => n.kind === 'keystone');
      let best = null;
      let bestCost = Infinity;
      for (const order of perms(nodes)) {
        if (ks) {
          const k = order.indexOf(ks);
          if (k < 1 || k > order.length - 2) continue; // never at the end: at most two slots on one side
          order.forEach((n, i) => (lat[n.id] = i - k));
        } else {
          const sl = slotsOf(order.length);
          order.forEach((n, i) => (lat[n.id] = sl[i]));
        }
        let cost = 0;
        const segs = [];
        for (const n of nodes) {
          for (const p of n.req) {
            const [x0, y0] = xy(p);
            const [x1, y1] = xy(n.id);
            cost += Math.hypot(x1 - x0, y1 - y0);
            segs.push([x0, y0, x1, y1]);
          }
        }
        // crossings among this ring's links and the previous ring's links into it
        for (let i = 0; i < segs.length; i++) {
          for (let j = i + 1; j < segs.length; j++) {
            const [a0, a1, a2, a3] = segs[i];
            const [b0, b1, b2, b3] = segs[j];
            const d = (a2 - a0) * (b3 - b1) - (a3 - a1) * (b2 - b0);
            if (Math.abs(d) < 1e-6) continue;
            const t = ((b0 - a0) * (b3 - b1) - (b1 - a1) * (b2 - b0)) / d;
            const u = ((b0 - a0) * (a3 - a1) - (b1 - a1) * (a2 - a0)) / d;
            if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) cost += 120;
          }
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = order.map((n) => [n.id, lat[n.id]]);
        }
      }
      for (const [id, v] of best) lat[id] = v;
    }
    for (const n of TALENT_LIST.filter((t) => t.branch === b)) {
      const [x, y] = xy(n.id);
      const a = axisOf(b) + (lat[n.id] * SPACING[n.ring]) / rad[n.id];
      pos[n.id] = { x: CX + x, y: CX + y, r: rad[n.id], a, size: NODE_PX[n.kind] };
    }
  }
  // bridges: between two neighbouring axes, at ring 3's height
  const guides = [];
  for (const n of TALENT_LIST.filter((t) => t.kind === 'bridge')) {
    const [a, b] = n.between;
    let a0 = axisOf(a);
    let a1 = axisOf(b);
    if (a1 < a0) a1 += Math.PI * 2;
    const ang = (a0 + a1) / 2;
    const r = (RING_R[2] + RING_R[3]) / 2 - 4;
    pos[n.id] = { x: CX + r * Math.cos(ang), y: CX + r * Math.sin(ang), r, a: ang, size: NODE_PX.bridge };
    for (const br of n.between) {
      // the guide: to the nearest node of rings 2–3 of each branch
      let best = null;
      let bd = Infinity;
      for (const t of TALENT_LIST) {
        if (t.branch !== br || t.ring < 2 || t.ring > 3) continue;
        const d = Math.hypot(pos[t.id].x - pos[n.id].x, pos[t.id].y - pos[n.id].y);
        if (d < bd) {
          bd = d;
          best = t.id;
        }
      }
      guides.push([best, n.id, br]);
    }
  }
  const links = [];
  for (const n of TALENT_LIST) for (const p of n.req) links.push([p, n.id, n.branch]);
  // the branch names: in the empty outer gap clockwise of each branch's capstone
  const labels = BRANCH_IDS.map((b) => {
    const a = axisOf(b) + 0.36;
    const r = 640;
    return { b, x: CX + r * Math.cos(a), y: CX + r * Math.sin(a) };
  });
  return { pos, links, guides, labels };
}
export const TREE_LAYOUT = buildLayout();

// ------------------------------------------------------------------------------------------------- the CSS
const CSS = `
#talenttree { position: fixed; inset: 0; z-index: 30; color: #e6dcc4; font: 15px/1.4 Georgia, serif; user-select: none; overflow: hidden; background: #05070d; }
#talenttree[hidden] { display: none; }
#talenttree .tt-sky { position: absolute; inset: 0; width: 100%; height: 100%; }
#talenttree .tt-stage { position: absolute; left: 0; top: 0; width: ${TREE_SIZE}px; height: ${TREE_SIZE}px; transform-origin: 0 0; transition: transform .28s ease-out; }
#talenttree svg.tt-links { position: absolute; left: 0; top: 0; width: ${TREE_SIZE}px; height: ${TREE_SIZE}px; overflow: visible; pointer-events: none; }
#talenttree .tt-links line { stroke-linecap: round; }
#talenttree .tt-links .l-dim { stroke: rgba(190, 205, 235, .16); stroke-width: 2.5; }
#talenttree .tt-links .l-next { stroke-width: 3.5; stroke-dasharray: 7 7; opacity: .75; }
#talenttree .tt-links .l-own { stroke-width: 5; opacity: 1; }
#talenttree .tt-links .g-dim { stroke: rgba(190, 205, 235, .12); stroke-width: 2; stroke-dasharray: 3 9; }
#talenttree .tt-links .g-own { stroke-width: 3; stroke-dasharray: 3 9; opacity: .8; }
#talenttree .tt-links .glow { stroke-width: 14; opacity: .22; }
#talenttree .tt-links .glow.off { display: none; }
#talenttree .tt-ring { fill: none; stroke: rgba(200, 215, 245, .07); stroke-width: 2; stroke-dasharray: 2 10; }
#talenttree .tn { position: absolute; transform: translate(-50%, -50%); cursor: pointer; }
#talenttree .tn .ic48 { width: 100%; height: 100%; transition: filter .2s, opacity .2s; }
#talenttree .tn.st-locked .ic48, #talenttree .tn.st-gate .ic48, #talenttree .tn.st-pending .ic48, #talenttree .tn.st-keystone .ic48 { filter: grayscale(.8) brightness(.56); opacity: .72; }
#talenttree .tn.st-points .ic48 { filter: grayscale(.35) brightness(.72); opacity: .9; }
#talenttree .tn.st-owned .ic48 { filter: drop-shadow(0 0 7px var(--bc)) brightness(1.08); }
#talenttree .tn.st-avail::after { content: ''; position: absolute; inset: -7px; border-radius: 50%; box-shadow: 0 0 14px 4px var(--bc), inset 0 0 8px 2px var(--bc); animation: tt-pulse 1s ease-in-out infinite alternate; pointer-events: none; }
@keyframes tt-pulse { from { opacity: .2; } to { opacity: 1; } }
#talenttree .tn.sel::before { content: ''; position: absolute; inset: -12px; border-radius: 50%; border: 3px solid #fff2c8; box-shadow: 0 0 16px #ffe6a0; pointer-events: none; }
#talenttree .tn .tn-lock { position: absolute; right: -4px; bottom: -4px; width: 26px; height: 26px; }
#talenttree .tn .tn-hg { position: absolute; right: -5px; bottom: -5px; width: 22px; height: 22px; pointer-events: none; }
#talenttree .tn .tn-soon { position: absolute; left: 50%; top: 100%; transform: translate(-50%, 3px); font: italic 15px/1 Georgia, serif; color: #e0d0a8; background: #0b0d14e0; padding: 2px 6px; border: 1px solid #c9b88a66; border-radius: 3px; white-space: nowrap; pointer-events: none; display: none; }
#talenttree .tt-stage.zoom .tn .tn-soon, #talenttree .tn.sel .tn-soon { display: block; }
#talenttree .tn .tn-fresh { position: absolute; left: -6px; top: -6px; width: 14px; height: 14px; border-radius: 50%; background: #ffe08a; box-shadow: 0 0 8px #ffd060; }
#talenttree .tt-label { position: absolute; transform: translate(-50%, -50%); font: 22px/1.15 Georgia, serif; letter-spacing: .04em; text-align: center; white-space: nowrap; text-shadow: 0 0 6px #000, 0 0 12px #000; pointer-events: none; }
#talenttree .tt-label small { display: block; font-size: 16px; color: #cfc6ad; letter-spacing: 0; }
#talenttree .tt-label.focus { font-size: 26px; }
#talenttree .tt-center { position: absolute; left: ${CX}px; top: ${CX}px; width: 220px; height: 220px; transform: translate(-50%, -50%); pointer-events: none; }
#talenttree .tt-hold { position: absolute; width: 140px; height: 140px; transform: translate(-50%, -50%); pointer-events: none; display: none; }
#talenttree .tt-hold circle { fill: none; stroke: #fff0c0; stroke-width: 6; stroke-linecap: round; filter: drop-shadow(0 0 6px #ffd070); }
#talenttree .tt-head { position: absolute; left: 22px; top: 16px; max-width: 420px; text-shadow: 0 0 6px #000; }
#talenttree .tt-head h2 { margin: 0; font-weight: normal; font-size: 30px; letter-spacing: .05em; color: #f3e6bf; }
#talenttree .tt-head .sub { color: #b9ad8e; font-size: 15px; }
#talenttree .tt-head .pts { margin-top: 8px; font-size: 17px; }
#talenttree .tt-head .pts b { font-size: 34px; font-weight: normal; color: #ffe8a8; margin-right: 6px; }
#talenttree .tt-head .ks { margin-top: 6px; display: flex; align-items: center; gap: 6px; font-size: 15px; color: #d6c8a6; }
#talenttree .tt-head .ks i { display: inline-block; width: 20px; height: 22px; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: #3a2a20; border: 0; box-shadow: inset 0 0 0 2px #a0663a; }
#talenttree .tt-head .ks i.on { background: linear-gradient(160deg, #ffc890, #a0582c); }
#talenttree .tt-panel { position: absolute; right: 18px; top: 16px; bottom: 74px; width: 380px; box-sizing: border-box; padding: 16px 18px; overflow-y: auto; background: #0a0c12f4; border: 1px solid #c9b88a55; box-shadow: 0 0 24px #000a; }
#talenttree .tt-panel .art { width: 96px; height: 96px; margin: 0 auto 6px; }
#talenttree .tt-panel .art .ic48 { width: 96px; height: 96px; }
#talenttree .tt-panel .nm { text-align: center; font-size: 22px; color: #f6e8c0; }
#talenttree .tt-panel .kd { text-align: center; font-size: 14px; color: #b9ad8e; margin-bottom: 6px; }
#talenttree .tt-panel .stt { text-align: center; font-size: 15px; margin: 4px 0 10px; padding: 3px 6px; border-radius: 3px; background: #ffffff0d; }
#talenttree .tt-panel .stt.owned { color: #ffe39a; } #talenttree .tt-panel .stt.avail { color: #bfeaa0; }
#talenttree .tt-panel .stt.pending { color: #d8c8a0; font-style: italic; } #talenttree .tt-panel .stt.bad { color: #d89a7a; }
#talenttree .tt-panel dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 0 0 8px; font-size: 14px; }
#talenttree .tt-panel dt { color: #a89f88; } #talenttree .tt-panel dd { margin: 0; color: #e6dcc4; }
#talenttree .tt-panel dd .ok { color: #bfeaa0; } #talenttree .tt-panel dd .no { color: #d89a7a; }
#talenttree .tt-panel h4 { margin: 10px 0 4px; font-weight: normal; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; color: #a89f88; border-bottom: 1px solid #c9b88a33; }
#talenttree .tt-panel .ef { font-size: 15px; line-height: 1.4; color: #e8d6a0; }
#talenttree .tt-panel table { width: 100%; border-collapse: collapse; font-size: 14px; }
#talenttree .tt-panel td { padding: 2px 0; } #talenttree .tt-panel td.v { text-align: right; white-space: nowrap; color: #fff0c8; }
#talenttree .tt-panel td.v s { color: #8d8470; text-decoration: none; }
#talenttree .tt-panel .pn { margin-top: 8px; font-size: 14px; font-style: italic; color: #d8c8a0; }
#talenttree .tt-panel .syn { font-size: 14px; color: #cfc6ad; }
#talenttree .tt-panel .msg { margin-top: 10px; min-height: 1.3em; color: #ffd890; font-size: 14px; }
#talenttree .tt-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 58px; display: flex; align-items: center; gap: 18px; padding: 0 22px; background: linear-gradient(transparent, #000c 40%); font-size: 15px; color: #cfc6ad; }
#talenttree .tt-bar .h { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
#talenttree .tt-bar button { font: 15px Georgia, serif; color: #f0e2b8; background: #1a1a20; border: 1px solid #c9b88a77; padding: 5px 12px; cursor: pointer; }
#talenttree .tt-bar button:hover { background: #2a2820; } #talenttree .tt-bar button:disabled { opacity: .4; cursor: default; }
#talenttree .tt-bar .sp { flex: 1; }
#talenttree .tt-veil { position: absolute; inset: 0; background: #000a; }
#talenttree .tt-veil[hidden] { display: none; }
#talenttree .tt-dlg { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(620px, 92vw); padding: 20px 24px; background: #0b0c10f4; border: 1px solid #e0c88a99; box-shadow: 0 0 40px #000; }
#talenttree .tt-dlg[hidden] { display: none; }
#talenttree .tt-dlg h3 { margin: 0 0 6px; font-weight: normal; font-size: 22px; color: #f3e6bf; }
#talenttree .tt-dlg .info { color: #cfc6ad; font-size: 14px; margin-bottom: 10px; }
#talenttree .tt-dlg ul { list-style: none; margin: 0; padding: 0; }
#talenttree .tt-dlg li { padding: 7px 10px; border-left: 3px solid transparent; cursor: pointer; font-size: 16px; }
#talenttree .tt-dlg li.sel { background: #c9b88a22; border-left-color: #e8d49a; color: #fff6dc; }
#talenttree .tt-dlg li.off { color: #7d7666; cursor: default; }
#talenttree .tt-dlg .warn { color: #ffcf9a; margin: 6px 0 12px; font-size: 15px; }
`;

const HOURGLASS_SVG = '<svg class="tn-hg" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10" fill="#141824" stroke="#d8c8a0" stroke-width="1.4"/><path d="M7 5h8M7 17h8M8 5c0 4 6 4 6 6s-6 2-6 6M14 5c0 4-6 4-6 6s6 2 6 6" fill="none" stroke="#e8d8b0" stroke-width="1.3"/></svg>';
const LOCK_SVG = '<svg class="tn-lock" viewBox="0 0 26 26"><rect x="5" y="11" width="16" height="12" rx="2" fill="#c9a860" stroke="#3a2a10" stroke-width="1.5"/><path d="M8.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="#e8d090" stroke-width="2.4"/><circle cx="13" cy="16.5" r="1.8" fill="#3a2a10"/></svg>';
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
/** The full-respec site of a lantern (TERV-2b 2.2: the Green Dragon TM-2, Rivendell TV-5), or null. */
export function respecSiteOf(fire) {
  const st = LANTERNS[fire]?.stands || [];
  if (st.includes('TM-2')) return 'tm2';
  if (st.includes('TV-5')) return 'tv5';
  return null;
}

/** A modifier value as the panel shows it (label, before, after). */
function modLine(key, before, after) {
  const [label, unit = '', factor = 1] = UT.mods[key] || [key, ''];
  const d = MOD_DEFS[key];
  if (unit === 'flag') return [label, before ? UT.yes : UT.no, after ? UT.yes : UT.no];
  if (d?.mode === 'mul') return [label, `×${fmt(before)}`, `×${fmt(after)}`];
  if (d?.mode === 'max' && unit === '×') return [label, before ? `×${fmt(before)}` : UT.none, after ? `×${fmt(after)}` : UT.none];
  const sgn = (v) => (v > 0 && d?.mode === 'add' ? '+' : '') + fmt(v * factor) + unit;
  return [label, before === d?.def ? '0' + unit : sgn(before), sgn(after)];
}
/** Nodes sharing a modifier key with `id` (the synergy line). */
const SHARES = (() => {
  const by = {};
  for (const n of TALENT_LIST) for (const [k] of n.fx) (by[k] ||= []).push(n.id);
  const out = {};
  for (const n of TALENT_LIST) out[n.id] = [...new Set(n.fx.flatMap(([k]) => by[k]).filter((x) => x !== n.id))];
  return out;
})();

// ------------------------------------------------------------------------------------------------- the sky
function paintSky(cv, w, h) {
  cv.width = w;
  cv.height = h;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(w * 0.42, h * 0.5, 0, w * 0.42, h * 0.5, Math.max(w, h) * 0.75);
  g.addColorStop(0, '#16223e');
  g.addColorStop(0.5, '#0b1226');
  g.addColorStop(1, '#03050b');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // a faint map of Eriador: a coastline in the west, the rivers, the Misty Mountains' ridge in the east (shapes only)
  x.save();
  x.strokeStyle = 'rgba(170, 160, 130, 0.09)';
  x.lineWidth = 2;
  const line = (pts) => {
    x.beginPath();
    pts.forEach(([px, py], i) => (i ? x.lineTo(px * w, py * h) : x.moveTo(px * w, py * h)));
    x.stroke();
  };
  line([[0.05, 0.05], [0.09, 0.2], [0.06, 0.34], [0.1, 0.5], [0.07, 0.66], [0.12, 0.82], [0.1, 0.98]]);
  line([[0.2, 0.12], [0.26, 0.3], [0.3, 0.46], [0.36, 0.62], [0.4, 0.8], [0.43, 0.98]]);
  line([[0.5, 0.1], [0.52, 0.28], [0.58, 0.44], [0.6, 0.62], [0.66, 0.86]]);
  x.strokeStyle = 'rgba(170, 160, 130, 0.07)';
  for (let i = 0; i < 26; i++) {
    const px = 0.86 + Math.sin(i * 1.7) * 0.02;
    const py = 0.06 + i * 0.035;
    line([[px - 0.015, py + 0.02], [px, py - 0.01], [px + 0.015, py + 0.02]]);
  }
  x.restore();
  // stars
  for (let i = 0; i < 520; i++) {
    const px = rnd() * w;
    const py = rnd() * h;
    const r = rnd() < 0.08 ? 1.6 : 0.8;
    x.fillStyle = `rgba(${200 + rnd() * 55 | 0}, ${210 + rnd() * 45 | 0}, 255, ${0.25 + rnd() * 0.6})`;
    x.beginPath();
    x.arc(px, py, r, 0, Math.PI * 2);
    x.fill();
  }
}

/** The lantern in the middle and the seven stars of Elendil (one per branch, in its colour). */
function centerSvg() {
  let s = '<svg viewBox="-110 -110 220 220" width="220" height="220"><defs><radialGradient id="ttlamp"><stop offset="0" stop-color="#fff4c8"/><stop offset=".25" stop-color="#ffc860" stop-opacity=".85"/><stop offset="1" stop-color="#ff9a30" stop-opacity="0"/></radialGradient></defs>';
  s += '<circle r="100" fill="url(#ttlamp)" opacity=".55"/>';
  BRANCH_IDS.forEach((b) => {
    const a = axisOf(b);
    const x = Math.cos(a) * 66;
    const y = Math.sin(a) * 66;
    let d = '';
    for (let i = 0; i < 12; i++) {
      const r = i % 2 ? 4 : 11;
      const aa = -Math.PI / 2 + (i * Math.PI) / 6;
      d += `${i ? 'L' : 'M'}${(x + r * Math.cos(aa)).toFixed(1)} ${(y + r * Math.sin(aa)).toFixed(1)}`;
    }
    s += `<path d="${d}z" fill="${BRANCH_COLOR[b]}" stroke="#fff8e0" stroke-width="1"/>`;
  });
  // the lantern: a small cage round a flame
  s += '<path d="M-14 -24h28l-4 -8h-20z" fill="#3a2c1c" stroke="#c9a860" stroke-width="2"/><rect x="-16" y="-24" width="32" height="44" rx="4" fill="#ffcf70" fill-opacity=".35" stroke="#c9a860" stroke-width="2.5"/>';
  s += '<path d="M0 12c-7-6-6-14 0-22 6 8 7 16 0 22z" fill="#fff2b0"/><path d="M-18 20h36" stroke="#c9a860" stroke-width="3"/>';
  return `${s}</svg>`;
}

// ------------------------------------------------------------------------------------------------- the view
export function createTalentTree({ doc = document, prog, fire = null, ctx = {}, onBack = () => {} }) {
  const s = () => prog.state;
  const site = respecSiteOf(fire);
  const L = TREE_LAYOUT;
  let root = null;
  let els = null;
  let cursor = null;
  let focus = null; // a branch id (zoomed) or null
  let msg = '';
  let dlg = null; // { stage: 'pick' | 'sure', i, opts, pick }
  let skySize = '';
  let classes = {};
  const hold = { srcs: new Set(), t0: 0, raf: 0, done: false, padRelease: false };
  const rep = { key: 0, held: 0 };
  let openedFrame = -1;
  let frameNow = 0;
  const stats = { builds: 0, shows: 0, renders: 0, panel: 0, writes: 0 };
  const win = doc.defaultView || globalThis;

  // -------------------------------------------------------------------------------------------- state of a node
  function stateOf(id) {
    const st = s();
    const own = st.talents || [];
    if (own.includes(id)) return 'owned';
    const ns = nodeStatus(id);
    const c = canBuy(st, id, { live: true });
    if (c.ok) return 'avail';
    if (ns.status === 'pending') return 'pending';
    if (c.reason === 'gate') return 'gate';
    if (c.reason === 'keystone') return 'keystone';
    if (c.reason === 'points') return 'points';
    return 'locked';
  }

  // -------------------------------------------------------------------------------------------- the DOM (lazy)
  function build() {
    if (root) return;
    stats.builds++;
    if (!doc.getElementById('talenttree-css')) {
      const st = doc.createElement('style');
      st.id = 'talenttree-css';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    root = doc.createElement('div');
    root.id = 'talenttree';
    root.hidden = true;
    let links = '';
    for (const [rr] of [[RING_R[2] - 38], [RING_R[3] - 34], [RING_R[4] - 40], [RING_R[5] - 64]]) links += `<circle class="tt-ring" cx="${CX}" cy="${CX}" r="${rr}"/>`;
    L.guides.forEach(([a, b, br], i) => {
      const p = L.pos[a];
      const q = L.pos[b];
      links += `<line class="g-dim" data-g="${i}" x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" style="stroke:${BRANCH_COLOR[br]}"/>`;
    });
    L.links.forEach(([a, b, br], i) => {
      const p = L.pos[a];
      const q = L.pos[b];
      const xy = `x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}"`;
      links += `<line class="glow off" data-w="${i}" ${xy} style="stroke:${BRANCH_COLOR[br]}"/><line class="l-dim" data-l="${i}" ${xy} style="stroke:${BRANCH_COLOR[br]}"/>`;
    });
    let nodes = '';
    for (const n of TALENT_LIST) {
      const p = L.pos[n.id];
      const color = n.kind === 'bridge' ? BRANCH_COLOR[n.between[0]] : BRANCH_COLOR[n.branch];
      nodes += `<div class="tn tk-${n.kind}" data-id="${n.id}" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;width:${p.size}px;height:${p.size}px;--bc:${color}">${iconHtml(talentIconKey(n.id))}</div>`;
    }
    const labels = L.labels.map((l) => `<div class="tt-label" data-b="${l.b}" style="left:${l.x.toFixed(1)}px;top:${l.y.toFixed(1)}px;color:${BRANCH_COLOR[l.b]}">${esc(BRANCH_HU[l.b])}<small></small></div>`).join('');
    root.innerHTML = '<canvas class="tt-sky"></canvas>'
      + `<div class="tt-stage"><svg class="tt-links" viewBox="0 0 ${TREE_SIZE} ${TREE_SIZE}">${links}</svg><div class="tt-center">${centerSvg()}</div>${labels}${nodes}`
      + '<svg class="tt-hold" viewBox="0 0 140 140"><circle cx="70" cy="70" r="60" transform="rotate(-90 70 70)" stroke-dasharray="377" stroke-dashoffset="377"/></svg></div>'
      + '<div class="tt-head"></div><div class="tt-panel"></div><div class="tt-bar"></div>'
      + '<div class="tt-veil" hidden></div><div class="tt-dlg" hidden></div>';
    doc.body.appendChild(root);
    els = {
      sky: root.querySelector('.tt-sky'),
      stage: root.querySelector('.tt-stage'),
      head: root.querySelector('.tt-head'),
      panel: root.querySelector('.tt-panel'),
      bar: root.querySelector('.tt-bar'),
      dlg: root.querySelector('.tt-dlg'),
      veil: root.querySelector('.tt-veil'),
      hold: root.querySelector('.tt-hold'),
      holdC: root.querySelector('.tt-hold circle'),
      nodes: Object.fromEntries([...root.querySelectorAll('.tn')].map((e) => [e.dataset.id, e])),
      links: [...root.querySelectorAll('line[data-l]')],
      glows: [...root.querySelectorAll('line[data-w]')],
      guides: [...root.querySelectorAll('line[data-g]')],
      labels: Object.fromEntries([...root.querySelectorAll('.tt-label')].map((e) => [e.dataset.b, e])),
    };
    // the mouse: hover selects, a held left button buys, the bar's buttons, the dialog's rows
    root.addEventListener('mousemove', (e) => {
      if (dlg) return;
      const n = e.target.closest?.('.tn');
      if (n && n.dataset.id !== cursor) select(n.dataset.id);
    });
    root.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const li = e.target.closest?.('.tt-dlg li');
      if (li) {
        dlg.i = +li.dataset.i;
        dlgOk();
        return;
      }
      const btn = e.target.closest?.('button[data-act]');
      if (btn) {
        act(btn.dataset.act);
        return;
      }
      const n = e.target.closest?.('.tn');
      if (n && !dlg) {
        select(n.dataset.id);
        holdBegin('mouse');
      }
    });
    root.addEventListener('mouseup', () => holdEnd('mouse'));
    root.addEventListener('mouseleave', () => holdEnd('mouse'));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // -------------------------------------------------------------------------------------------- the view's fit
  function fit() {
    const w = win.innerWidth || 1920;
    const h = win.innerHeight || 1080;
    const key = `${w}x${h}`;
    if (key !== skySize) {
      skySize = key;
      paintSky(els.sky, w, h);
    }
    const panelW = 380 + 36;
    const availW = Math.max(200, w - panelW - 20);
    const availH = Math.max(200, h - 58 - 10);
    const sc = Math.min(availW / TREE_SIZE, availH / TREE_SIZE);
    let tx = (availW - TREE_SIZE * sc) / 2 + 10;
    let ty = (availH - TREE_SIZE * sc) / 2 + 4;
    let k = sc;
    if (focus) {
      k = sc * 1.8;
      const a = axisOf(focus);
      const fx = CX + Math.cos(a) * 400;
      const fy = CX + Math.sin(a) * 400;
      tx = availW / 2 + 10 - fx * k;
      ty = availH / 2 + 4 - fy * k;
    }
    els.stage.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})`;
    stats.scale = k;
    els.stage.classList.toggle('zoom', !!focus);
    for (const b of BRANCH_IDS) els.labels[b].classList.toggle('focus', b === focus);
  }

  // -------------------------------------------------------------------------------------------- rendering
  function render() {
    stats.renders++;
    const st = s();
    const own = st.talents || [];
    const fresh = freshTalents(st);
    const next = {};
    for (const n of TALENT_LIST) {
      const state = stateOf(n.id);
      next[n.id] = state;
      const cls = `tn tk-${n.kind} st-${state}${n.id === cursor ? ' sel' : ''}`;
      const e = els.nodes[n.id];
      if (e.className !== cls) {
        e.className = cls;
        stats.writes++;
      }
      const soon = state === 'pending';
      const lock = state === 'gate';
      const fr = fresh.includes(n.id);
      const extra = `${soon ? 1 : 0}${lock ? 1 : 0}${fr ? 1 : 0}`;
      if (e.dataset.x !== extra) {
        e.dataset.x = extra;
        e.querySelectorAll('.tn-soon, .tn-hg, .tn-lock, .tn-fresh').forEach((x) => x.remove());
        // pending: an hourglass badge; the word "hamarosan" under it when zoomed in or selected
        if (soon) e.insertAdjacentHTML('beforeend', `${HOURGLASS_SVG}<b class="tn-soon">${esc(UT.soon)}</b>`);
        if (lock) e.insertAdjacentHTML('beforeend', LOCK_SVG);
        if (fr) e.insertAdjacentHTML('beforeend', '<i class="tn-fresh"></i>');
      }
    }
    classes = next;
    L.links.forEach(([a, b], i) => {
      const cls = own.includes(a) && own.includes(b) ? 'l-own' : own.includes(a) && next[b] === 'avail' ? 'l-next' : 'l-dim';
      const e = els.links[i];
      if (e.getAttribute('class') !== cls) e.setAttribute('class', cls);
      const g = cls === 'l-own' ? 'glow' : 'glow off';
      if (els.glows[i].getAttribute('class') !== g) els.glows[i].setAttribute('class', g);
    });
    L.guides.forEach(([a, b], i) => {
      const cls = own.includes(b) ? 'g-own' : 'g-dim';
      if (els.guides[i].getAttribute('class') !== cls) els.guides[i].setAttribute('class', cls);
    });
    for (const b of BRANCH_IDS) {
      const sm = els.labels[b].querySelector('small');
      const t = UT.branchPoints(branchPoints(own, b));
      if (sm.textContent !== t) sm.textContent = t;
    }
    head();
    panel();
    bar();
    drawDialog();
  }

  function head() {
    const st = s();
    const p = pointsOf(st);
    const ks = (st.talents || []).filter((id) => TALENTS[id].kind === 'keystone').length;
    const where = LANTERNS[fire]?.hu || '';
    els.head.innerHTML = `<h2>${esc(UT.title)}</h2><div class="sub">${esc(UT.sub)}${where ? ` · ${esc(where)}` : ''}</div>`
      + `<div class="pts"><b data-free>${p.free}</b>${esc(UT.free)} · ${esc(UT.spent)} ${p.spent} / ${p.total} · ${esc(UT.level)} ${p.level}</div>`
      + `<div class="ks" data-ks="${ks}">${Array.from({ length: KEYSTONE_CAP }, (_, i) => `<i class="${i < ks ? 'on' : ''}"></i>`).join('')}<span>${esc(UT.keystoneCap(ks, KEYSTONE_CAP))}</span></div>`;
  }

  /** Why a node cannot be bought now (a pending node: "hamarosan" first, whatever else holds it). */
  function refusal(id) {
    const state = stateOf(id);
    if (state === 'owned') return UT.states.owned;
    if (state === 'pending') return TT.reasons.pending;
    return TT.reasons[canBuy(s(), id, { live: true }).reason] || '';
  }

  function statusLine(id, state) {
    const S = UT.states;
    if (state === 'owned') return [freshTalents(s()).includes(id) ? S.fresh : S.owned, 'owned'];
    if (state === 'avail') return [S.avail, 'avail'];
    if (state === 'pending') return [S.pending, 'pending'];
    return [refusal(id) || S.locked, 'bad'];
  }

  function panel() {
    stats.panel++;
    const id = cursor;
    const n = TALENTS[id];
    if (!n) {
      els.panel.innerHTML = '';
      return;
    }
    const st = s();
    const own = st.talents || [];
    const state = classes[id] || stateOf(id);
    const [line, lcls] = statusLine(id, state);
    const kindHu = UT.kinds[n.kind];
    const branchHu = n.kind === 'bridge' ? `${BRANCH_HU[n.between[0]]} / ${BRANCH_HU[n.between[1]]}` : BRANCH_HU[n.branch];
    const rows = [[UT.cost, UT.costValue(n.cost)]];
    if (n.kind === 'bridge') {
      const [a, b] = n.between;
      rows.push([UT.ring, UT.bridgeValue(BRANCH_HU[a], branchPoints(own, a), BRANCH_HU[b], branchPoints(own, b), BRIDGE_MIN)]);
    } else {
      rows.push([UT.ring, UT.ringValue(n.ring, branchPoints(own, n.branch), n.min)]);
      if (n.req.length) {
        const ps = n.req.map((r) => `<span class="${own.includes(r) ? 'ok' : 'no'}">${esc(TALENTS[r].hu)}</span>`).join(', ');
        rows.push([UT.parents, `${ps}${n.req.length > 1 ? ` (${esc(UT.anyOf)})` : ''}`, true]);
      }
      if (n.gate) {
        const open = gateOpen(st, n.gate);
        rows.push([UT.gate, `<span class="${open ? 'ok' : 'no'}">${esc(TALENT_GATES[n.gate].hu)} — ${esc(open ? UT.gateOpen : UT.gateClosed)}</span>`, true]);
      }
      if (n.kind === 'keystone') {
        const ks = own.filter((x) => TALENTS[x].kind === 'keystone').length;
        rows.push([UT.keystones, UT.keystoneCap(ks, KEYSTONE_CAP)]);
      }
    }
    // the numbers: the registry now → with (or, owned: without → now) this node
    const now = talentMods(st);
    // (W-55: the worn gear stays in both sides, so only this node's numbers move)
    const gear = now.gear || [];
    const other = own.includes(id) ? buildMods(own.filter((x) => x !== id), gear) : buildMods([...own, id], gear);
    const [before, after] = own.includes(id) ? [other, now] : [now, other];
    const nums = n.fx.map(([k]) => modLine(k, before[k], after[k]));
    const ns = nodeStatus(id);
    let pn = '';
    if (ns.status === 'pending') pn = UT.pendingLine(ns.pending.join(', '));
    else if (ns.status === 'partial') pn = UT.partialLine(ns.pending.join(', '));
    const syn = SHARES[id].slice(0, 5).map((x) => TALENTS[x].hu);
    els.panel.innerHTML = `<div class="art">${iconHtml(talentIconKey(id))}</div><div class="nm">${esc(n.hu)}</div>`
      + `<div class="kd">${esc(kindHu)} · ${esc(branchHu)} · ${esc(id)}</div><div class="stt ${lcls}" data-state="${state}">${esc(line)}</div>`
      + `<dl>${rows.map(([k, v, html]) => `<dt>${esc(k)}</dt><dd>${html ? v : esc(v)}</dd>`).join('')}</dl>`
      + `<h4>${esc(UT.effect)}</h4><div class="ef">${esc(n.desc)}</div>`
      + `<h4>${esc(UT.numbers)}</h4><table>${nums.map(([l, b, a]) => `<tr><td>${esc(l)}</td><td class="v"><s>${esc(b)}</s> → ${esc(a)}</td></tr>`).join('')}</table>`
      + (pn ? `<div class="pn">${esc(pn)}</div>` : '')
      + (syn.length ? `<h4>${esc(UT.synergy)}</h4><div class="syn">${esc(syn.join(', '))}</div>` : '')
      + `<div class="msg">${esc(msg)}</div>`;
  }

  function family() {
    return ctx.input?.intent?.(0)?.family || 'kbm';
  }
  function bar() {
    const fam = family();
    const pad = fam === 'xbox' || fam === 'ps';
    const dev = pad ? 'pad' : 'kbm';
    const g = (c) => codeGlyph(c, dev, fam);
    const H = UT.hints;
    const parts = pad
      ? [[g(0), H.buy], [g(2), H.undo], [g(8), H.respec], [g(4) + g(5), H.branch], [g(1), H.back]]
      : [[g('Enter') + g('KeyE'), H.buy], [g('KeyR'), H.undo], [g('KeyT'), H.respec], [g('KeyZ') + g('KeyX'), H.branch], [g('Escape'), H.back]];
    const canUndo = cursor && freshTalents(s()).includes(cursor);
    const A = UT.actions;
    els.bar.innerHTML = parts.map(([k, t]) => `<span class="h">${k} ${esc(t)}</span>`).join('')
      + `<span class="sp"></span><button data-act="undo"${canUndo ? '' : ' disabled'}>${esc(A.undo)}</button><button data-act="respec">${esc(A.respec)}</button>`
      + `<button data-act="prev">‹ ${esc(A.branch)}</button><button data-act="next">${esc(A.branch)} ›</button><button data-act="back">${esc(A.back)}</button>`;
  }

  // -------------------------------------------------------------------------------------------- the respec dialog
  function openRespec() {
    const st = s();
    const br = focus || TALENTS[cursor]?.branch;
    const b = BRANCH_IDS.includes(br) ? br : (TALENTS[cursor]?.between?.[0] || 'PE');
    const mine = (st.talents || []).filter((id) => TALENTS[id].branch === b).length;
    const bc = respecCost(st, 'branch');
    const opts = [];
    opts.push(mine
      ? { label: UT.dialog.branch(BRANCH_HU[b], bc, mine), ok: st.xp >= bc, kind: 'branch', b, cost: bc, why: st.xp < bc ? TT.reasons.xp : '' }
      : { label: UT.dialog.branchEmpty(BRANCH_HU[b]), ok: false, kind: 'branch', b, why: TT.reasons.empty });
    if (site) {
      const fc = respecCost(st, 'full', site);
      const n = (st.talents || []).length;
      opts.push({ label: UT.dialog.full(fc, n), ok: n > 0 && st.xp >= fc, kind: 'full', cost: fc, why: !n ? TT.reasons.empty : st.xp < fc ? TT.reasons.xp : '' });
    } else opts.push({ label: UT.dialog.fullSite, ok: false, kind: 'full', why: TT.reasons.site });
    opts.push({ label: UT.dialog.cancel, ok: true, kind: 'cancel' });
    dlg = { stage: 'pick', i: opts.findIndex((o) => o.ok), opts, pick: null };
    msg = '';
    drawDialog();
  }
  function drawDialog() {
    if (!els) return;
    els.veil.hidden = !dlg;
    if (!dlg) {
      els.dlg.hidden = true;
      return;
    }
    els.dlg.hidden = false;
    const D = UT.dialog;
    if (dlg.stage === 'pick') {
      els.dlg.innerHTML = `<h3>${esc(D.title)}</h3><div class="info">${esc(D.have(s().xp))}</div><ul>${dlg.opts.map((o, i) => `<li data-i="${i}" class="${i === dlg.i ? 'sel' : ''}${o.ok ? '' : ' off'}">${esc(o.label)}${!o.ok && o.why ? ` <small>· ${esc(o.why)}</small>` : ''}</li>`).join('')}</ul>`;
    } else {
      const o = dlg.pick;
      const warn = o.kind === 'branch' ? D.sureBranch(BRANCH_HU[o.b], o.cost) : D.sureFull(o.cost);
      els.dlg.innerHTML = `<h3>${esc(D.sure)}</h3><div class="warn">${esc(warn)}</div><div class="info">${esc(D.have(s().xp))}</div><ul>`
        + `<li data-i="0" class="${dlg.i === 0 ? 'sel' : ''}">${esc(D.yes)}</li><li data-i="1" class="${dlg.i === 1 ? 'sel' : ''}">${esc(D.no)}</li></ul>`;
    }
  }
  function dlgNav(d) {
    if (!dlg) return;
    const n = dlg.stage === 'pick' ? dlg.opts.length : 2;
    dlg.i = (dlg.i + d + n) % n;
    drawDialog();
  }
  function dlgOk() {
    if (!dlg) return;
    if (dlg.stage === 'pick') {
      const o = dlg.opts[dlg.i];
      if (!o) return;
      if (o.kind === 'cancel') {
        dlg = null;
        drawDialog();
        return;
      }
      if (!o.ok) {
        msg = o.why || '';
        panel();
        return;
      }
      dlg = { stage: 'sure', i: 1, pick: o }; // "Nem" preselected: a respec is never one press away
      drawDialog();
      return;
    }
    const o = dlg.pick;
    const yes = dlg.i === 0;
    dlg = null;
    if (yes) {
      const r = o.kind === 'branch' ? doForget(o.b) : doRespec();
      if (r.ok) msg = o.kind === 'branch' ? UT.forgotten(BRANCH_HU[o.b], r.refunded?.length ?? 0, r.cost) : UT.respecDone(r.cost);
      else msg = TT.reasons[r.reason] || r.reason || '';
    }
    render();
  }

  // -------------------------------------------------------------------------------------------- actions
  const T = () => prog.talents || null;
  const chargesSum = () => Object.values(s().invocations?.charges || {}).reduce((a, b) => a + (b | 0), 0);
  function afterPure() {
    prog.save?.();
    prog.afterTalents?.();
  }
  function doBuy(id) {
    const c = canBuy(s(), id, { live: true });
    if (!c.ok) return c;
    const ch0 = chargesSum();
    const r = T() ? T().buy(id) : (() => {
      const x = buyTalent(s(), id);
      if (x.ok) afterPure();
      return x;
    })();
    if (r.ok) {
      const dc = chargesSum() - ch0;
      msg = UT.bought(TALENTS[id].hu) + (dc > 0 ? ` ${UT.chargeNow(dc)}` : '');
      ctx.bus?.emit?.('talents:buy', { id });
    }
    return r;
  }
  function doUndo(id) {
    const r = T() ? T().undo(id) : (() => {
      const x = undoTalent(s(), id);
      if (x.ok) afterPure();
      return x;
    })();
    msg = r.ok ? UT.undone(TALENTS[id].hu) : TT.reasons[r.reason] || '';
    return r;
  }
  function doForget(b) {
    if (T()) return T().forget(b);
    const r = forgetBranch(s(), b);
    if (r.ok) afterPure();
    return r;
  }
  function doRespec() {
    if (T()) return T().respec(site);
    const r = fullRespec(s(), site);
    if (r.ok) afterPure();
    return r;
  }
  function act(a) {
    if (a === 'undo') undoSel();
    else if (a === 'respec') openRespec();
    else if (a === 'prev') branchJump(-1);
    else if (a === 'next') branchJump(1);
    else if (a === 'back') api.back();
  }
  function undoSel() {
    if (!cursor) return;
    if (!freshTalents(s()).includes(cursor)) msg = TT.reasons.notFresh;
    else doUndo(cursor);
    render();
  }

  // -------------------------------------------------------------------------------------------- the hold-to-buy
  const HOLD_MS = 400;
  function holdBegin(src) {
    if (dlg) return;
    if (!hold.srcs.size) {
      hold.t0 = performance.now();
      hold.done = false;
      const state = classes[cursor];
      if (state !== 'avail') {
        // not buyable: say why at once (no ring)
        msg = refusal(cursor);
        panel();
        hold.srcs.add(src);
        hold.done = true;
        return;
      }
      msg = UT.buying;
      panel();
    }
    hold.srcs.add(src);
    if (!hold.raf && !hold.done) hold.raf = win.requestAnimationFrame(holdTick);
  }
  function holdTick() {
    hold.raf = 0;
    if (!hold.srcs.size || hold.done || !els) return;
    const t = Math.min(1, (performance.now() - hold.t0) / HOLD_MS);
    const p = L.pos[cursor];
    els.hold.style.display = 'block';
    els.hold.style.left = `${p.x}px`;
    els.hold.style.top = `${p.y}px`;
    els.holdC.style.strokeDashoffset = String(377 * (1 - t));
    if (t >= 1) {
      hold.done = true;
      els.hold.style.display = 'none';
      const r = doBuy(cursor);
      if (!r.ok) msg = refusal(cursor);
      render();
      return;
    }
    hold.raf = win.requestAnimationFrame(holdTick);
  }
  function holdEnd(src) {
    if (!hold.srcs.delete(src) || hold.srcs.size) return;
    if (hold.raf) win.cancelAnimationFrame(hold.raf);
    hold.raf = 0;
    if (els) els.hold.style.display = 'none';
    if (!hold.done && msg === UT.buying) {
      msg = UT.hold;
      panel();
    }
  }

  // -------------------------------------------------------------------------------------------- navigation
  function select(id) {
    if (!TALENTS[id] || id === cursor) return;
    const prev = cursor;
    cursor = id;
    if (hold.srcs.size) {
      if (hold.srcs.has('pad')) hold.padRelease = true; // (the held button must be released before the next hold)
      for (const k of [...hold.srcs]) holdEnd(k);
    }
    msg = '';
    if (prev && els.nodes[prev]) els.nodes[prev].classList.remove('sel');
    els.nodes[id].classList.add('sel');
    panel();
    bar();
  }
  /** The nearest node in a direction (dx, dy: screen space, y down) from the cursor. */
  function nearest(dx, dy) {
    const p = L.pos[cursor];
    const m = Math.hypot(dx, dy) || 1;
    const ux = dx / m;
    const uy = dy / m;
    let best = null;
    let bs = Infinity;
    for (const n of TALENT_LIST) {
      if (n.id === cursor) continue;
      if (focus && n.branch !== focus && !(n.between || []).includes(focus)) continue;
      const q = L.pos[n.id];
      const vx = q.x - p.x;
      const vy = q.y - p.y;
      const d = Math.hypot(vx, vy);
      const cos = (vx * ux + vy * uy) / d;
      if (cos < 0.4) continue;
      const sc = d * (1 + 2.2 * (1 - cos));
      if (sc < bs) {
        bs = sc;
        best = n.id;
      }
    }
    return best;
  }
  function move(dx, dy) {
    if (dlg) {
      if (dy) dlgNav(dy > 0 ? 1 : -1);
      return;
    }
    const id = nearest(dx, dy);
    if (id) select(id);
  }
  function firstIn(b) {
    const ids = TALENT_LIST.filter((n) => n.branch === b).map((n) => n.id);
    return ids.find((id) => classes[id] === 'avail') || ids.find((id) => classes[id] === 'owned') || ids[0];
  }
  function branchJump(d) {
    if (dlg) return;
    const cur = focus || TALENTS[cursor]?.branch;
    const i = BRANCH_IDS.indexOf(BRANCH_IDS.includes(cur) ? cur : 'PE');
    focus = focus ? BRANCH_IDS[(i + d + BRANCH_IDS.length) % BRANCH_IDS.length] : BRANCH_IDS.includes(cur) ? cur : 'PE';
    fit();
    if (TALENTS[cursor]?.branch !== focus) select(firstIn(focus));
  }

  // -------------------------------------------------------------------------------------------- keys (while shown)
  const onKey = (e) => {
    if (!root || root.hidden) return;
    const k = e.code;
    if (e.type === 'keyup') {
      if (k === 'Enter' || k === 'NumpadEnter') holdEnd('enter');
      return;
    }
    if (k === 'ArrowUp') move(0, -1);
    else if (k === 'ArrowDown') move(0, 1);
    else if (k === 'ArrowLeft') move(-1, 0);
    else if (k === 'ArrowRight') move(1, 0);
    else if (k === 'Enter' || k === 'NumpadEnter') {
      if (!e.repeat) {
        if (dlg) dlgOk();
        else holdBegin('enter');
      }
    } else if (k === 'Backspace') api.back();
    else if (!ctx.input && k === 'Escape') api.back(); // (no intent source: the DOM's Escape)
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // -------------------------------------------------------------------------------------------- the API
  const api = {
    get root() {
      return root;
    },
    stats,
    get isOpen() {
      return !!root && !root.hidden;
    },
    get cursor() {
      return cursor;
    },
    get focus() {
      return focus;
    },
    get dialog() {
      return dlg ? { stage: dlg.stage, i: dlg.i, opts: (dlg.opts || []).map((o) => ({ label: o.label, ok: o.ok, kind: o.kind })) } : null;
    },
    get message() {
      return msg;
    },
    get site() {
      return site;
    },
    show() {
      build();
      stats.shows++;
      root.hidden = false;
      focus = null;
      dlg = null;
      msg = '';
      hold.srcs.clear();
      hold.padRelease = true; // the press that opened the page must be released before a hold counts
      openedFrame = frameNow;
      classes = {};
      for (const n of TALENT_LIST) classes[n.id] = stateOf(n.id);
      if (!cursor || !TALENTS[cursor]) cursor = TALENT_LIST.find((n) => classes[n.id] === 'avail')?.id || TALENT_LIST.find((n) => classes[n.id] === 'owned')?.id || 'PE-01';
      fit();
      render();
      win.addEventListener('keydown', onKey, true);
      win.addEventListener('keyup', onKey, true);
      win.addEventListener('resize', fit);
      ctx.bus?.emit?.('talents:open', {});
    },
    hide() {
      if (!root || root.hidden) return;
      root.hidden = true;
      hold.srcs.clear();
      if (hold.raf) win.cancelAnimationFrame(hold.raf);
      hold.raf = 0;
      dlg = null;
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('keyup', onKey, true);
      win.removeEventListener('resize', fit);
    },
    nav(d) {
      move(0, d);
    },
    adjust(d) {
      move(d, 0);
    },
    ok() {
      if (dlg) dlgOk();
    },
    back() {
      if (dlg) {
        dlg = null;
        drawDialog();
        return true;
      }
      if (focus) {
        focus = null;
        fit();
        return true;
      }
      onBack();
      return false;
    },
    /** The frame step (the intent of player 0) — called by the rest menu while the page is shown. */
    step(it, frame) {
      frameNow = frame;
      if (!it || !root || root.hidden || frame <= openedFrame) return;
      const B = it.btn || {};
      const down = (n) => !!B[n]?.down;
      // (A = sprintJump / jump on the pad, E = interact, F = jump on the keyboard; Y's long press is the respec)
      const heldNow = down('interact') || down('jump') || down('sprintJump');
      if (hold.padRelease) {
        if (!heldNow) hold.padRelease = false;
      } else if (heldNow && !hold.srcs.has('pad')) {
        if (dlg) {
          dlgOk();
          hold.padRelease = true;
        } else holdBegin('pad');
      } else if (!heldNow && hold.srcs.has('pad')) holdEnd('pad');
      // the stick / W A S D: a direction (with repeat)
      const x = it.move.x;
      const y = it.move.y;
      const on = Math.hypot(x, y) > 0.6;
      const key = on ? Math.round(Math.atan2(-y, x) / (Math.PI / 4)) + 10 : 0;
      if (key !== rep.key) {
        rep.key = key;
        rep.held = 0;
        if (on) move(x, -y);
      } else if (on) {
        rep.held++;
        if (rep.held > 16 && rep.held % 7 === 0) move(x, -y);
      }
      const pad = it.device === 'pad';
      if (it.cmd.switchLeft || (pad && it.cmd.offhand)) branchJump(-1);
      else if (it.cmd.switchRight || (pad && it.cmd.light)) branchJump(1);
      if (it.cmd.useItem) undoSel();
      if (it.cmd.equipment || it.cmd.twoHand) openRespec();
      if (it.cmd.roll || it.cmd.pause) api.back();
      if (pad !== (stats.pad || false)) {
        stats.pad = pad;
        bar();
      }
    },
    // ---- the QA / test surface
    select(id) {
      select(id);
      return cursor;
    },
    /** Buys the selected (or `id`) node at once — the hold's end (QA). */
    buyNow(id = cursor) {
      if (id !== cursor) select(id);
      const r = doBuy(id);
      if (!r.ok) msg = refusal(id);
      render();
      return r;
    },
    undoNow(id = cursor) {
      if (id !== cursor) select(id);
      const r = doUndo(id);
      render();
      return r;
    },
    openRespec() {
      openRespec();
      return api.dialog;
    },
    dialogPick(i) {
      if (!dlg) return null;
      dlg.i = i;
      dlgOk();
      return api.dialog;
    },
    focusBranch(b) {
      focus = b || null;
      fit();
      if (focus && TALENTS[cursor]?.branch !== focus) select(firstIn(focus));
      return focus;
    },
    stateOf: (id) => classes[id] || stateOf(id),
    states: () => ({ ...classes }),
    holdBegin,
    holdEnd,
    move,
    refresh: () => render(),
    dispose() {
      api.hide();
      root?.remove();
      root = null;
      els = null;
    },
  };
  return api;
}

/** The rest menu's main row (a Shire save with the talent block), or null. Its page carries the tree as `view`. */
export function talentRow({ prog, go, fire, doc = document, ctx = {}, holder }) {
  const st = prog.state;
  if (!hasTalents(st)) return null;
  const p = pointsOf(st);
  const page = () => {
    if (holder.tree && holder.fire !== fire) {
      holder.tree.dispose();
      holder.tree = null;
    }
    holder.fire = fire;
    if (!holder.tree) holder.tree = createTalentTree({ doc, prog, fire, ctx, onBack: () => go(null) });
    return { id: 'talents', title: UT.row, view: holder.tree, info: () => [], rows: () => [] };
  };
  return { label: UT.row, value: UT.rowValue(p.free), ok: () => go(page()) };
}

export { RESPEC };
