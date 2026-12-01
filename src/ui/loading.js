// The loading screen (TERV 8.1 index.html "töltőképernyő", R8 warm-up; W-21): index.html loads this module before
// main.js, so the themed screen is up while the scene loads and the programs compile behind it. It dresses the
// existing `#loading` element (main.js removes it with the `gone` class and writes a boot error into its <p>): the game
// and chapter titles, a thin progress rule fed by the asset loader (core/assets.js stats: loaded / requested), and one
// short tip (strings.hu.js LOADING_TEXT). Polling stops when the screen is gone; nothing runs during play.
//
//   import { showLoading, hideLoading } from './loading.js';   // later scene changes (W-27): the same screen again
//
// W-37 (the campaign frame): the chapter line names the page's AREA (src/areas/registry.js pageArea: the Shire page
// „A Megye”, the old slice its chapter title); showLoading(text, doc, areaId) puts it up for an area switch; when the
// screen goes on a page reached through switchArea(), the switch time is reported: window.__areaSwitch
// { ms, from, to, withinBudget } and the bus-free DOM event 'souls:areaswitch' (QA, the debug line).
import { AREAS, pageArea, takeSwitch } from '../areas/registry.js';
import { assets } from '../core/assets.js';
import { CHAPTER_TITLE, GAME_TITLE } from '../data/names.js';
import { LOADING_TEXT } from '../data/strings.hu.js';
import { installTheme } from './theme.js';

const CSS = `
#loading { background: radial-gradient(ellipse 80% 70% at 50% 40%, #151a23 0%, #0b0d12 55%, #060709 100%) !important; font-family: var(--ui-serif); }
#loading .ld-title { font-size: clamp(1.8rem, 3.6vw, 3.2rem); letter-spacing: .12em; color: #e6dabb; font-variant: small-caps; margin: 0 0 6px; }
#loading .ld-chapter { font-style: italic; color: #a99f84; letter-spacing: .06em; margin: 0 0 34px; }
#loading .ld-rule { position: relative; width: min(420px, 60vw); height: 1px; background: rgba(125, 106, 69, 0.35); overflow: hidden; }
#loading .ld-rule i { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; transform-origin: 0 50%; transform: scaleX(0.02); background: linear-gradient(90deg, #7d6a45, #e2c27a); transition: transform .25s ease-out; }
#loading p { margin: 14px 0 0 !important; font-size: 14px; letter-spacing: .14em !important; color: #b9ae92; opacity: .9 !important; }
#loading .ld-tip { position: absolute; left: 0; right: 0; bottom: 9vh; text-align: center; font-style: italic; font-size: 15px; color: #8f876f; padding: 0 10vw; }
`;

let state = null;

/** Dresses #loading (once) and starts the progress polling. Returns the state (QA). */
export function installLoading(doc = globalThis.document) {
  if (!doc) return null;
  const el = doc.getElementById('loading');
  if (!el) return null;
  installTheme(doc);
  if (!doc.getElementById('loading-css')) {
    const st = doc.createElement('style');
    st.id = 'loading-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  if (!state) {
    let p = el.querySelector('p');
    if (!p) {
      p = doc.createElement('p');
      el.appendChild(p);
    }
    if (/^Betöltés/.test(p.textContent || '') || !p.textContent) p.textContent = `${LOADING_TEXT.loading} …`;
    const title = doc.createElement('div');
    title.className = 'ld-title';
    title.textContent = GAME_TITLE.hu;
    const chapter = doc.createElement('div');
    chapter.className = 'ld-chapter';
    chapter.textContent = chapterLine(pageArea());
    const rule = doc.createElement('div');
    rule.className = 'ld-rule';
    rule.innerHTML = '<i></i>';
    const tip = doc.createElement('div');
    tip.className = 'ld-tip';
    const tips = LOADING_TEXT.tips;
    tip.textContent = tips[Math.floor(Math.random() * tips.length)];
    el.insertBefore(rule, p);
    el.insertBefore(chapter, rule);
    el.insertBefore(title, chapter);
    el.appendChild(tip);
    state = { el, p, bar: rule.firstChild, tip, chapter, shown: -1, polls: 0, phase: 'load' };
    watchGone(el);
  }
  poll();
  return state;
}

/** The chapter line of an area (the old slice and a page without an area: the slice's chapter title). */
function chapterLine(areaId) {
  const a = AREAS[areaId];
  return a && !a.legacy ? a.hu : CHAPTER_TITLE.hu;
}

/** W-37: when the screen goes, a pending area switch (switchArea on the previous page) is measured once. */
function watchGone(el) {
  const view = el.ownerDocument?.defaultView;
  if (!view?.MutationObserver) return;
  const mo = new view.MutationObserver(() => {
    if (!el.classList.contains('gone')) return;
    mo.disconnect();
    const sw = takeSwitch();
    if (!sw) return;
    view.__areaSwitch = sw;
    view.dispatchEvent(new view.CustomEvent('souls:areaswitch', { detail: sw }));
    console.info(`area switch ${sw.from || '-'} → ${sw.to || '-'}: ${sw.ms} ms`);
  });
  mo.observe(el, { attributes: true, attributeFilter: ['class'] });
}

function poll() {
  if (!state) return;
  const { el, bar, p } = state;
  if (el.classList.contains('gone')) return;
  state.polls++;
  const s = assets.stats;
  // loading counts up to 85 %, the program warm-up (requests settled) fills the rest
  const frac = s.requested > 0 ? (s.loaded + s.failed) / s.requested : 0;
  const settled = s.requested > 0 && s.loaded + s.failed >= s.requested;
  const v = settled ? 0.92 : 0.04 + 0.81 * frac;
  if (Math.abs(v - state.shown) > 0.01) {
    bar.style.transform = `scaleX(${v.toFixed(3)})`;
    state.shown = v;
  }
  if (settled && state.phase === 'load' && /^Betöltés/.test(p.textContent || '')) {
    state.phase = 'warm';
    p.textContent = `${LOADING_TEXT.preparing} …`;
  }
  setTimeout(poll, 120);
}

/** Shows the loading screen again (a later scene change). */
export function showLoading(text = `${LOADING_TEXT.loading} …`, doc = globalThis.document, areaId = undefined) {
  const st = installLoading(doc);
  if (!st) return;
  st.p.textContent = text;
  if (areaId !== undefined) st.chapter.textContent = chapterLine(areaId);
  st.phase = 'load';
  st.shown = -1;
  st.el.classList.remove('gone');
  poll();
}

export function hideLoading(doc = globalThis.document) {
  doc?.getElementById('loading')?.classList.add('gone');
}

// index.html loads this module first: dress the screen at once
if (globalThis.document) installLoading(globalThis.document);
