// W-58 (TERV-2b 1.8, 5.5): the Wanderer's Journal ("Kósza-napló") — the rest menu's page of a Shire save. A full-screen
// view over the rest menu (the W-34e `view` hook of src/ui/rest-menu.js: while it is on top the menu hides under it and
// hands every input over) with three tabs:
//   Esküvések   the six oaths (TERV-2b 1.8): swear / abandon at the fire (max 2), the hardship, the reward, the parts
//               whose system comes later ("hamarosan"), how often each was completed
//   Kitűzők     the ornate badges of the completed oaths (a rayed silver star brooch [értelmezés] with the oath's sign),
//               the first completion's play time, the 6 / 6 progress towards the Dúnedain steel ring
//   Bestiárium  the enemy knowledge: a card per enemy type (src/data/bestiary.js) — known after its first defeat (its
//               kills, the first defeat's play time, the lesson, the guaranteed material, what the ranger knows of it),
//               an unknown one dark
//
//   journalRow({ prog, go, fire, doc, ctx, holder }) → the main page's row (null: not a Shire save)
//   createJournal({ doc, prog, fire, ctx, onBack })   → the view: show(), hide(), nav / adjust / ok / back / step, and the
//                                                      QA surface (tab, setTab, select, cursor, items, message, act)
//
// Input (the rest menu's rules, W-55: fully playable with the pad): the d-pad / the stick / W A S D / the arrow keys move
// the cursor on the card grid (with repeat); A / E / Enter / a click chooses — on an oath card it swears or abandons;
// LB / RB / Z / X (and a click on a tab) switch the tabs; B / Esc / Backspace goes back to the rest menu. The hint bar
// shows the glyphs of the device in use (src/input/glyphs.js).
//
// Cost: nothing while closed — the DOM is built on the first open and hidden afterwards (display: none), its key
// listener is attached only while it is shown, the rest menu calls step() only while the page is on top; a render
// happens only on a change (innerHTML of the grid / detail / bar). No canvas, no CSS animation, no three.js: no shader.
import { BESTIARY_GROUPS } from '../data/bestiary.js';
import { OATH_IDS, OATH_RULES, OATHS } from '../data/oaths.js';
import { JOURNAL_TEXT as JT, OATH_TEXT as OT } from '../data/strings.hu.js';
import { codeGlyph } from '../input/glyphs.js';
import { abandonOath, badgesOf, journalOf, lastOathNews, oathInfo, oathsOf, oathsOpen, swearOath } from '../progression/oaths.js';
import { derive } from '../progression/state.js';
import { applyTalents } from '../progression/talents.js';

const TABS = Object.freeze(['oaths', 'badges', 'bestiary']);
const COLS = Object.freeze({ oaths: 2, badges: 3, bestiary: 4 });
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ------------------------------------------------------------------------------------------------- the art (inline SVG)
/** The oath's sign in the middle of its badge (viewBox 0 0 100 100, centred at 50 50). */
const SIGN = Object.freeze({
  torch: '<path d="M46 36h8l-2 34h-4z" /><path d="M50 18c6 6 8 10 4 17h-8c-4-7-2-11 4-17z" /><path d="M34 70L66 30" class="x" />',
  flask: '<path d="M45 26h10v8c8 4 11 10 11 17 0 11-7 19-16 19s-16-8-16-19c0-7 3-13 11-17z" /><rect x="43" y="21" width="14" height="5" rx="1" />',
  moon: '<path d="M58 28a22 22 0 1 0 0 44a17 17 0 1 1 0-44z" />',
  hoof: '<path d="M33 66V48c0-11 7-19 17-19s17 8 17 19v18h-8V48c0-6-4-11-9-11s-9 5-9 11v18z" />',
  heart: '<path d="M50 70C34 58 28 50 28 41c0-7 5-12 11-12 5 0 9 3 11 7 2-4 6-7 11-7 6 0 11 5 11 12 0 9-6 17-22 29z" />',
  trees: '<path d="M38 26l11 18h-6l9 14h-8v10h-12V58h-8l9-14h-6z" /><path d="M63 32l9 15h-5l7 12h-6v9h-10v-9h-6l7-12h-5z" />',
});
/** A rayed star brooch (16 rays) with a rim and the oath's sign — `lit` silver, else a dim outline. */
export function badgeSvg(symbol, lit) {
  let rays = '';
  const pt = (ang, r) => `${(50 + Math.cos(ang) * r).toFixed(1)} ${(50 + Math.sin(ang) * r).toFixed(1)}`;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    rays += `M${pt(a - 0.11, 30)}L${pt(a, i % 2 ? 41 : 48)}L${pt(a + 0.11, 30)}Z`;
  }
  return `<svg class="bd${lit ? ' lit' : ''}" viewBox="0 0 100 100" aria-hidden="true"><path class="ray" d="${rays}" /><circle class="rim" cx="50" cy="50" r="31" />`
    + `<circle class="in" cx="50" cy="50" r="26" /><g class="sg">${SIGN[symbol] || ''}</g></svg>`;
}
/** The bestiary group's emblem on a card. */
const EMBLEM = Object.freeze({
  men: '<path d="M30 62c0-17 9-30 20-30s20 13 20 30z" /><rect x="27" y="60" width="46" height="7" rx="2" /><rect x="48" y="30" width="4" height="34" />',
  beasts: '<ellipse cx="50" cy="60" rx="13" ry="10" /><circle cx="34" cy="45" r="6" /><circle cx="45" cy="36" r="6" /><circle cx="56" cy="36" r="6" /><circle cx="66" cy="45" r="6" />',
  orcs: '<path d="M32 70l26-40 8 4-20 38z" /><path d="M56 30l12-4-2 12z" /><rect x="28" y="66" width="14" height="6" rx="2" transform="rotate(-35 35 69)" />',
  dead: '<path d="M50 28c-12 0-20 8-20 19 0 7 4 12 8 14v8h24v-8c4-2 8-7 8-14 0-11-8-19-20-19z" /><circle cx="42" cy="48" r="5" class="x" /><circle cx="58" cy="48" r="5" class="x" />',
  rider: '<path d="M50 24c-12 8-18 22-18 46h36c0-24-6-38-18-46z" /><path d="M42 50c2-6 14-6 16 0-2 4-14 4-16 0z" class="x" />',
  other: '<circle cx="50" cy="50" r="16" />',
});
const emblemSvg = (g, known) => `<svg class="em${known ? ' kn' : ''}" viewBox="0 0 100 100" aria-hidden="true">${EMBLEM[g] || EMBLEM.other}</svg>`;

const CSS = `
#journal { position: fixed; inset: 0; z-index: 24; display: flex; flex-direction: column; box-sizing: border-box; padding: 3vh 4vw 2vh;
  background: radial-gradient(ellipse at 50% 30%, rgb(34, 30, 24), rgb(8, 8, 10) 75%); color: #e6dcc4; font: 15px/1.4 Georgia, serif; }
#journal[hidden] { display: none; }
#journal .jh { display: flex; align-items: center; gap: 18px; border-bottom: 1px solid #c9b88a55; padding-bottom: 8px; }
#journal .jh h2 { margin: 0 18px 0 0; font-weight: normal; font-size: 26px; letter-spacing: .04em; color: #f0e2b8; }
#journal .tabs { display: flex; gap: 6px; align-items: center; }
#journal .tabs .tb { padding: 5px 16px; border: 1px solid #c9b88a44; color: #b9ad8e; cursor: pointer; background: #0b0c10aa; }
#journal .tabs .tb.on { color: #fff6dc; border-color: #f0d48a; box-shadow: 0 0 8px rgba(240, 212, 138, .35); background: #3a321f88; }
#journal .tabs .pb { opacity: .85; }
#journal .line { color: #cfc6ad; font-size: 14px; margin: 8px 0 6px; min-height: 1.3em; }
#journal .jb { flex: 1; display: flex; gap: 24px; min-height: 0; }
#journal .grid { flex: 1.6; overflow-y: auto; padding-right: 6px; }
#journal .grid h3 { margin: 10px 0 4px; font-weight: normal; font-size: 15px; color: #c9b88a; letter-spacing: .05em; }
#journal .row { display: grid; gap: 10px; margin-bottom: 10px; }
#journal .card { position: relative; box-sizing: border-box; padding: 8px 10px; border: 1px solid rgba(154, 132, 86, .45); cursor: pointer; min-height: 72px;
  background: radial-gradient(ellipse at 50% 30%, rgba(52, 46, 36, .7), rgba(9, 9, 11, .75) 75%); }
#journal .card.sel { border-color: #f0d48a; box-shadow: 0 0 10px rgba(240, 212, 138, .55); background: radial-gradient(ellipse at 50% 30%, rgba(90, 78, 52, .8), rgba(12, 12, 14, .8) 75%); }
#journal .card.dim { opacity: .5; }
#journal .card .nm { font-size: 15px; color: #f0e2b8; }
#journal .card .cd { position: absolute; right: 8px; top: 6px; font-size: 11px; color: #a89f88; }
#journal .card .st { font-size: 12px; color: #b9ad8e; margin-top: 2px; }
#journal .card .st.on { color: #f0c870; }
#journal .card.oath { display: flex; gap: 10px; align-items: center; }
#journal .card.oath .bd, #journal .card.badge .bd { width: 54px; height: 54px; flex: none; }
#journal .card.badge { text-align: center; min-height: 150px; }
#journal .card.badge .bd { width: 96px; height: 96px; display: block; margin: 2px auto 4px; }
#journal .card.beast { text-align: center; min-height: 112px; }
#journal .card.beast .em { width: 52px; height: 52px; display: block; margin: 0 auto 2px; }
#journal .bd .ray { fill: #3a3a40; } #journal .bd .rim { fill: none; stroke: #55555c; stroke-width: 2; } #journal .bd .in { fill: #15161a; }
#journal .bd .sg { fill: #4a4a52; } #journal .bd .sg .x, #journal .em .x { fill: none; stroke: currentColor; stroke-width: 4; }
#journal .bd.lit .ray { fill: #cfd6e2; } #journal .bd.lit .rim { stroke: #f0d48a; } #journal .bd.lit .in { fill: #1d2a3a; } #journal .bd.lit .sg { fill: #e8eef8; color: #e07050; }
#journal .bd.lit { filter: drop-shadow(0 0 6px rgba(220, 230, 255, .45)); }
#journal .em { fill: #3d3b37; color: #15161a; } #journal .em.kn { fill: #c9b88a; color: #2a2418; }
#journal .detail { flex: 1; box-sizing: border-box; padding: 14px 18px; border: 1px solid #c9b88a44; background: #0b0c10cc; overflow-y: auto; }
#journal .detail .art .bd, #journal .detail .art .em { width: 120px; height: 120px; display: block; margin: 0 auto 8px; }
#journal .detail h4 { margin: 10px 0 2px; font-weight: normal; color: #c9b88a; font-size: 14px; }
#journal .detail .dn { font-size: 21px; color: #f0e2b8; text-align: center; }
#journal .detail .dk { font-size: 13px; color: #a89f88; text-align: center; margin-bottom: 6px; }
#journal .detail .tx { color: #e0d6bc; }
#journal .detail .pn { color: #a8b8c8; font-size: 13px; margin-top: 8px; }
#journal .detail dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 8px 0; font-size: 14px; }
#journal .detail dt { color: #a89f88; } #journal .detail dd { margin: 0; color: #e6dcc4; }
#journal .detail .act { margin-top: 10px; color: #f0d48a; }
#journal .msg { min-height: 1.3em; color: #e8c27a; font-size: 14px; margin-top: 6px; }
#journal .bar { display: flex; gap: 16px; align-items: center; margin-top: 6px; color: #9c937c; font-size: 13px; flex-wrap: wrap; }
#journal .bar .sp { flex: 1; }
#journal .bar button { font: 13px Georgia, serif; color: #e6dcc4; background: #1a1a1f; border: 1px solid #c9b88a55; padding: 3px 10px; cursor: pointer; }
`;

export function createJournal({ doc = document, prog, fire = null, ctx = {}, onBack = () => {} }) {
  const win = doc.defaultView;
  const s = () => prog.state;
  let root = null;
  const els = {};
  let tab = 'oaths';
  const cur = { oaths: 0, badges: 0, bestiary: 0 };
  let items = []; //  the current tab's items: { key, row, col, … }
  let msg = '';
  let frameNow = 0;
  let openedFrame = -1;
  const rep = { key: 0, held: 0 };
  const stats = { shows: 0, renders: 0, pad: false };

  function build() {
    if (root) return;
    if (!doc.getElementById('journal-css')) {
      const st = doc.createElement('style');
      st.id = 'journal-css';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    root = doc.createElement('div');
    root.id = 'journal';
    root.hidden = true;
    root.innerHTML = '<div class="jh"><h2></h2><div class="tabs"></div></div><div class="line"></div><div class="jb"><div class="grid"></div><div class="detail"></div></div><div class="msg"></div><div class="bar"></div>';
    els.title = root.querySelector('h2');
    els.tabs = root.querySelector('.tabs');
    els.line = root.querySelector('.line');
    els.grid = root.querySelector('.grid');
    els.detail = root.querySelector('.detail');
    els.msg = root.querySelector('.msg');
    els.bar = root.querySelector('.bar');
    els.title.textContent = JT.title;
    doc.body.appendChild(root);
    root.addEventListener('mousemove', (e) => {
      const c = e.target.closest?.('.card');
      if (c && +c.dataset.i !== cur[tab]) {
        cur[tab] = +c.dataset.i;
        render();
      }
    });
    root.addEventListener('click', (e) => {
      const t = e.target.closest?.('[data-tab]');
      if (t) return setTab(t.dataset.tab);
      const b = e.target.closest?.('button[data-act]');
      if (b) {
        const a = b.dataset.act;
        if (a === 'prev') stepTab(-1);
        else if (a === 'next') stepTab(1);
        else if (a === 'back') api.back();
        return;
      }
      const c = e.target.closest?.('.card');
      if (c) {
        cur[tab] = +c.dataset.i;
        ok();
      }
    });
  }

  // -------------------------------------------------------------------------------------------- the items
  /** The current tab's items with their grid places (row / col: the cursor moves on these). */
  function itemsOf() {
    const st = s();
    const out = [];
    if (tab === 'oaths' || tab === 'badges') {
      const cols = COLS[tab];
      const b = tab === 'badges' ? badgesOf(st).list : null;
      OATH_IDS.forEach((id, i) => out.push({ key: id, row: Math.floor(i / cols), col: i % cols, oath: oathInfo(st, id), badge: b ? b[i] : null }));
      return out;
    }
    // the bestiary: each group starts a new row
    const list = journalOf(st);
    let row = -1;
    for (const g of [...BESTIARY_GROUPS, 'other']) {
      const inG = list.filter((x) => x.group === g);
      inG.forEach((x, i) => {
        if (i % COLS.bestiary === 0) row++;
        out.push({ key: x.id, row, col: i % COLS.bestiary, beast: x, head: i === 0 ? g : null });
      });
    }
    return out;
  }

  // -------------------------------------------------------------------------------------------- drawing
  function family() {
    return ctx.input?.intent?.(0)?.family || 'kbm';
  }
  const nameOf = (b) => (b.known ? JT.names[b.id] || b.hu || b.id : JT.unknown);
  function oathState(o) {
    if (o.active) return [JT.state.active, true];
    if (o.reason === 'locked' || o.reason === 'campaign') return [JT.state.locked, false];
    return [o.done ? JT.state.done(o.done) : JT.state.never, false];
  }
  function card(it, i) {
    const sel = i === cur[tab] ? ' sel' : '';
    if (tab === 'oaths') {
      const d = OATHS[it.key];
      const [st, on] = oathState(it.oath);
      return `<div class="card oath${sel}${it.oath.reason === 'locked' ? ' dim' : ''}" data-i="${i}">${badgeSvg(d.symbol, it.oath.done > 0 || it.oath.active)}`
        + `<div><div class="nm">${esc(OT.names[it.key])}</div><div class="st${on ? ' on' : ''}">${esc(st)}</div></div><span class="cd">${esc(d.code)}</span></div>`;
    }
    if (tab === 'badges') {
      const d = OATHS[it.key];
      return `<div class="card badge${sel}${it.badge.done ? '' : ' dim'}" data-i="${i}">${badgeSvg(d.symbol, it.badge.done > 0)}`
        + `<div class="nm">${esc(OT.names[it.key])}</div><div class="st">${esc(it.badge.done ? JT.state.done(it.badge.done) : JT.state.never)}</div></div>`;
    }
    const b = it.beast;
    return `<div class="card beast${sel}${b.known ? '' : ' dim'}" data-i="${i}">${emblemSvg(b.group, b.known)}<div class="nm">${esc(nameOf(b))}</div>`
      + `<div class="st">${b.known ? `${esc(JT.kills)}: ${b.kills}` : '—'}</div></div>`;
  }
  function gridHtml() {
    const open = `<div class="row" style="grid-template-columns:repeat(${COLS[tab]},minmax(0,1fr))">`;
    let html = '';
    let rowNow = null;
    items.forEach((it, i) => {
      if (it.head) {
        if (rowNow !== null) html += '</div>';
        html += `<h3>${esc(JT.groups[it.head] || it.head)}</h3>`;
        rowNow = null;
      }
      if (it.row !== rowNow) {
        if (rowNow !== null) html += '</div>';
        html += open;
        rowNow = it.row;
      }
      html += card(it, i);
    });
    if (rowNow !== null) html += '</div>';
    return html;
  }
  function headLine() {
    const st = s();
    if (tab === 'oaths') return oathsOpen(st) ? `${JT.activeLine(oathsOf(st).active.length, OATH_RULES.maxActive)} · ${OT.rule}` : JT.locked;
    if (tab === 'badges') {
      const b = badgesOf(st);
      return `${JT.badgesLine(b.count, b.total)} · ${b.ring ? JT.ringGot : JT.ringLine}`;
    }
    const list = journalOf(st);
    const known = list.filter((x) => x.known);
    return JT.knowLine(known.length, list.length, known.reduce((a, x) => a + x.lore, 0));
  }
  function detailHtml(it) {
    if (!it) return '';
    if (tab === 'oaths' || tab === 'badges') {
      const d = OATHS[it.key];
      const o = it.oath || oathInfo(s(), it.key);
      const pend = Object.keys(d.live).map((k) => OT.parts[k] || k);
      let h = `<div class="art">${badgeSvg(d.symbol, o.done > 0 || (tab === 'oaths' && o.active))}</div><div class="dn">${esc(OT.names[it.key])}</div><div class="dk">${esc(d.code)} · ${esc(oathState(o)[0])}</div>`;
      h += `<h4>${esc(JT.hardshipH)}</h4><div class="tx">${esc(OT.hardship[it.key])}</div><h4>${esc(JT.rewardH)}</h4><div class="tx">${esc(OT.reward[it.key])}</div>`;
      if (tab === 'badges') h += `<div class="pn">${esc(o.firstAt != null ? JT.badgeFirst(JT.playTime(o.firstAt)) : JT.badgeNone)}</div>`;
      if (pend.length) h += `<div class="pn">${esc(JT.pending(pend.join(', ')))}</div>`;
      if (tab === 'oaths' && fire && !o.reason) h += `<div class="act">${actGlyph()} ${esc(o.active ? JT.abandon : JT.swear)}</div>`;
      else if (tab === 'oaths' && o.reason && o.reason !== 'max') h += `<div class="pn">${esc(JT.reasons[o.reason] || '')}</div>`;
      else if (tab === 'oaths' && o.reason === 'max') h += `<div class="pn">${esc(JT.reasons.max)}</div>`;
      return h;
    }
    const b = it.beast;
    let h = `<div class="art">${emblemSvg(b.group, b.known)}</div><div class="dn">${esc(nameOf(b))}</div><div class="dk">${esc(JT.groups[b.group] || '')}</div>`;
    if (!b.known) return `${h}<div class="tx">${esc(JT.unknownLore)}</div>`;
    const rows = [[JT.kills, String(b.kills)], [JT.lessons, String(b.lore)]];
    if (b.at != null) rows.push([JT.first, JT.playTime(b.at)]);
    if (b.material) rows.push([JT.material, `${b.material[1]} ${JT.materials[b.material[0]] || b.material[0]}`]);
    h += `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    return `${h}<div class="tx">${esc(JT.lore[b.id] || '')}</div>`;
  }
  function actGlyph() {
    const fam = family();
    const pad = fam === 'xbox' || fam === 'ps';
    return pad ? codeGlyph(0, 'pad', fam) : codeGlyph('Enter', 'kbm', fam);
  }
  function bar() {
    const fam = family();
    const pad = fam === 'xbox' || fam === 'ps';
    const dev = pad ? 'pad' : 'kbm';
    const g = (c) => codeGlyph(c, dev, fam);
    const H = JT.hints;
    const parts = pad
      ? [[g(12), H.move], [g(0), tab === 'oaths' ? H.swear : H.choose], [g(4) + g(5), H.tab], [g(1), H.back]]
      : [[g('ArrowUp') + g('ArrowDown'), H.move], [g('Enter'), tab === 'oaths' ? H.swear : H.choose], [g('KeyZ') + g('KeyX'), H.tab], [g('Escape'), H.back]];
    els.bar.innerHTML = parts.map(([k, t]) => `<span class="h">${k} ${esc(t)}</span>`).join('')
      + `<span class="sp"></span><button data-act="prev">‹ ${esc(H.tab)}</button><button data-act="next">${esc(H.tab)} ›</button><button data-act="back">${esc(H.back)}</button>`;
  }
  function render() {
    if (!root) return;
    items = itemsOf();
    if (cur[tab] >= items.length) cur[tab] = Math.max(0, items.length - 1);
    const fam = family();
    const pad = fam === 'xbox' || fam === 'ps';
    const g = (c) => codeGlyph(c, pad ? 'pad' : 'kbm', fam);
    els.tabs.innerHTML = `<span class="pb">${pad ? g(4) : g('KeyZ')}</span>${TABS.map((t) => `<span class="tb${t === tab ? ' on' : ''}" data-tab="${t}">${esc(JT.tabs[t])}</span>`).join('')}<span class="pb">${pad ? g(5) : g('KeyX')}</span>`;
    els.line.textContent = headLine();
    els.grid.innerHTML = gridHtml();
    els.detail.innerHTML = detailHtml(items[cur[tab]]);
    els.msg.textContent = msg;
    bar();
    stats.renders++;
    els.grid.querySelector('.card.sel')?.scrollIntoView?.({ block: 'nearest' });
  }

  // -------------------------------------------------------------------------------------------- the actions
  /** Moves the cursor on the grid: dx (−1 / +1) within the row, dy to the nearest column of the next / previous row. */
  function move(dx, dy) {
    if (!items.length) return;
    const it = items[cur[tab]];
    if (dy) {
      const rows = [...new Set(items.map((x) => x.row))].sort((a, b) => a - b);
      const k = rows.indexOf(it.row) + dy;
      if (k < 0 || k >= rows.length) return;
      const inRow = items.map((x, i) => [x, i]).filter(([x]) => x.row === rows[k]);
      const best = inRow.reduce((a, b) => (Math.abs(b[0].col - it.col) < Math.abs(a[0].col - it.col) ? b : a));
      cur[tab] = best[1];
    } else if (dx) {
      cur[tab] = (cur[tab] + dx + items.length) % items.length;
    }
    msg = '';
    render();
  }
  function setTab(t) {
    if (!TABS.includes(t) || t === tab) return tab;
    tab = t;
    msg = '';
    render();
    return tab;
  }
  const stepTab = (d) => setTab(TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]);

  /**
   * After an oath change: the hero re-bound at once (the registry — E-2's flask −2, E-4's Rider damage — and E-1's
   * torch), the flask's max moved by the change (the campaign's adapter added its camp bonuses to it: only the
   * difference is applied), the save written, the bus told.
   */
  function rebind(flaskBefore, op, id) {
    const st = s();
    const hero = ctx.actors?.hero;
    const f = hero?.fighter;
    if (f) {
      applyTalents(f, st);
      const d = derive(st).flask.charges - flaskBefore;
      if (d) {
        if (typeof hero.flaskMax === 'number') hero.flaskMax = Math.max(1, hero.flaskMax + d);
        if (typeof f.flask === 'number') f.flask = Math.max(0, Math.min(hero.flaskMax ?? f.flask + d, f.flask + d));
        if (f.def?.flask) f.def = Object.freeze({ ...f.def, flask: Object.freeze({ ...f.def.flask, charges: Math.max(1, f.def.flask.charges + d) }) });
      }
    }
    prog.save?.();
    ctx.bus?.emit?.('progression:oath', { op, id, active: oathsOf(st).active.slice() });
  }
  /** Swears / abandons the oath `id` (the A on its card). */
  function act(id) {
    const st = s();
    if (!fire) {
      msg = JT.reasons.fire;
      render();
      return { ok: false, reason: 'fire' };
    }
    const before = derive(st).flask.charges;
    const o = oathInfo(st, id);
    let r;
    if (o.active) {
      r = abandonOath(st, id);
      if (r.ok) msg = JT.abandoned(OT.names[id]);
    } else {
      r = swearOath(st, id, fire);
      msg = r.ok ? JT.sworn(OT.names[id]) : JT.reasons[r.reason] || '';
    }
    if (r.ok) rebind(before, o.active ? 'abandon' : 'swear', id);
    render();
    return r;
  }
  function ok() {
    const it = items[cur[tab]];
    if (!it) return;
    if (tab === 'oaths') act(it.key);
    else render();
  }

  // -------------------------------------------------------------------------------------------- input
  const onKey = (e) => {
    if (!root || root.hidden) return;
    const k = e.code;
    if (k === 'ArrowUp') move(0, -1);
    else if (k === 'ArrowDown') move(0, 1);
    else if (k === 'ArrowLeft') move(-1, 0);
    else if (k === 'ArrowRight') move(1, 0);
    else if (k === 'Enter' || k === 'NumpadEnter') {
      if (!e.repeat) ok();
    } else if (k === 'Backspace') api.back();
    else if (!ctx.input && k === 'Escape') api.back(); // (no intent source: the DOM's Escape, Z / X)
    else if (!ctx.input && k === 'KeyZ') stepTab(-1);
    else if (!ctx.input && k === 'KeyX') stepTab(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // -------------------------------------------------------------------------------------------- the API
  const api = {
    stats,
    get root() {
      return root;
    },
    get isOpen() {
      return !!root && !root.hidden;
    },
    get tab() {
      return tab;
    },
    get cursor() {
      return cur[tab];
    },
    get items() {
      return items.map((x) => x.key);
    },
    get selected() {
      return items[cur[tab]]?.key ?? null;
    },
    get message() {
      return msg;
    },
    show() {
      build();
      stats.shows++;
      root.hidden = false;
      openedFrame = frameNow;
      // the news of the last rest / faint (once): the completed / broken oaths, the lesson, the ring
      const n = lastOathNews(s(), true);
      if (n) {
        const names = n.ids.map((id) => OT.names[id]).join(', ');
        msg = n.kind === 'done' ? [JT.news.done(names), n.lore ? JT.news.lore(n.lore) : '', n.ring ? JT.news.ring : ''].filter(Boolean).join(' ') : JT.news.broken(names);
        if (n.kind === 'done') tab = 'badges';
        prog.save?.();
      } else msg = '';
      render();
      win?.addEventListener('keydown', onKey, true);
      ctx.bus?.emit?.('journal:open', {});
    },
    hide() {
      if (!root || root.hidden) return;
      root.hidden = true;
      win?.removeEventListener('keydown', onKey, true);
    },
    nav(d) {
      move(0, d);
    },
    adjust(d) {
      move(d, 0);
    },
    ok,
    back() {
      onBack();
      return false;
    },
    /** The frame step (the intent of player 0) — called by the rest menu while the page is shown. */
    step(it, frame) {
      frameNow = frame;
      if (!it || !root || root.hidden || frame <= openedFrame) return;
      const pad = it.device === 'pad';
      // the d-pad (the in-game logical buttons: up = throwStone, down = itemNext, left / right = weaponLeft / -Right) and
      // the stick, with the rest menu's repeat
      const B = pad ? it.btn || null : null;
      const dpY = B ? (B.throwStone?.down ? 1 : B.itemNext?.down || B.stealthArtHold?.down ? -1 : 0) : 0;
      const dpX = B ? (B.weaponRight?.down ? 1 : B.weaponLeft?.down ? -1 : 0) : 0;
      const y = Math.abs(it.move.y) > 0.6 ? it.move.y : dpY;
      const x = Math.abs(it.move.x) > 0.6 ? it.move.x : dpX;
      const dy = y > 0.6 ? -1 : y < -0.6 ? 1 : 0;
      const dx = x > 0.6 ? 1 : x < -0.6 ? -1 : 0;
      const key = dy * 10 + dx;
      if (key !== rep.key) {
        rep.key = key;
        rep.held = 0;
        if (dy) move(0, dy);
        else if (dx) move(dx, 0);
      } else if (key) {
        rep.held++;
        if (rep.held > 18 && rep.held % 6 === 0) {
          if (dy) move(0, dy);
          else if (dx) move(dx, 0);
        }
      }
      if (it.cmd.switchLeft || (pad && it.cmd.offhand)) stepTab(-1);
      else if (it.cmd.switchRight || (pad && it.cmd.light)) stepTab(1);
      if (it.cmd.interact || it.cmd.jump) ok();
      else if (it.cmd.roll || it.cmd.pause) api.back();
      if (pad !== stats.pad) {
        stats.pad = pad;
        render();
      }
    },
    // ---- the QA / test surface
    setTab,
    select(key) {
      const i = items.findIndex((x) => x.key === key);
      if (i >= 0) {
        cur[tab] = i;
        render();
      }
      return i;
    },
    act,
    refresh: () => render(),
    dispose() {
      api.hide();
      root?.remove();
      root = null;
    },
  };
  return api;
}

/** The rest menu's main-page row (Shire saves): "Kósza-napló" — its value the active oaths or the news of the last rest. */
export function journalRow({ prog, go, fire, doc = document, ctx = {}, holder }) {
  const st = prog.state;
  if (st?.campaign !== 'shire') return null;
  const page = () => {
    if (holder.view && holder.fire !== fire) {
      holder.view.dispose();
      holder.view = null;
    }
    holder.fire = fire;
    if (!holder.view) holder.view = createJournal({ doc, prog, fire, ctx, onBack: () => go(null) });
    return { id: 'journal', title: JT.row, view: holder.view, info: () => [], rows: () => [] };
  };
  const news = lastOathNews(st);
  const value = news ? (news.kind === 'done' ? JT.rowNews : JT.rowBroken) : JT.rowValue(oathsOf(st).active.length, OATH_RULES.maxActive);
  return { label: JT.row, value, ok: () => go(page()) };
}
