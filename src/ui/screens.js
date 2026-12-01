// The menu screens (TERV 4.2 "Szünet", 8.4 input/focus; W-21): a small page-stack menu shared by the pause menu, the
// settings (settings.js) and the title (title.js), and the pause menu itself as a system.
//
// Menu model (the same shape as the W-19 rest menu's pages): page = { id, title, sub?, tabs?: [label], tab?, info() →
// [lines], rows() → [{ label, value?, valueHtml?, slider? (0..1), disabled?, hint?, desc?, head?, ok?(), adjust?(d) }],
// onTab?(d), hints?: 'list' | 'adjust', wide?, extra?(selRow, cursor) → trusted html under the list (W-21e) }.
// Navigation works everywhere and also while the simulation is paused:
//   keyboard  ↑ ↓ / W S choose · ← → / A D adjust · Enter, Space, E select · Esc, Backspace back · Z / X, PgUp / PgDn tabs
//   pad       D-pad / left stick (repeat after 18 frames, then every 6) · A select · B back · LB / RB tabs · Menu closes
//   mouse     hover chooses, click selects, a click on a tab switches
// The pad is polled per rendered frame from the Gamepad API (not the input system: it does not step while paused).
// DOM only, written on navigation — no shader program, nothing per frame unless a pad is connected (one poll).
//
// The pause system (SYSTEM below; modes game + sandbox): opens on the focus pause (bus `pause:request`: Pointer Lock
// lost, a pad disconnected) and on the pause command (Esc / Menu while playing, input not grabbed by the rest menu);
// pauses the loop ('menu'), turns the focus auto-resume off (input/focus.js: W-21 owns the resume), and resumes on
// „Folytatás” one frame later (so the closing key never reaches the game). QA pages (`?qa=1`) get it only with
// `&menus=1` — the older focus / input QA keeps W-02's auto-resume.
import { STEP_ORDER } from '../core/loop.js';
import { codeGlyph, commandGlyph, padFamily } from '../input/glyphs.js';
import { CHAPTER_TEXT, CONTROLS_TEXT, MENU_TEXT, PAUSE_TEXT } from '../data/strings.hu.js';
import { attachDowns } from './art.js';
import { installTheme, setUiScale } from './theme.js';

const CSS = `
.ui-menu { left: 50%; top: 50%; width: min(620px, 92vw); max-height: 84vh; overflow-y: auto; z-index: 26; transform: translate(-50%, -50%) scale(var(--ui-scale, 1)); scrollbar-width: thin; scrollbar-color: #7d6a45 transparent; }
.ui-menu.wide { width: min(760px, 94vw); }
.ui-menu .ui-list li .v .k, .ui-menu .ui-list li .v .pb { font-size: 13px; }
#pausemenu-veil { z-index: 25; }
`;

/** Repeat timing of a held direction (rendered frames). */
const REPEAT = Object.freeze({ first: 18, every: 6, stick: 0.6 });
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The default menu-key glyphs of a family (the menus use fixed keys, not the game bindings). */
export function menuHintHtml(family, kind = 'list', hasTabs = false) {
  const pad = family === 'xbox' || family === 'ps';
  const dev = pad ? 'pad' : 'kbm';
  const g = (c) => codeGlyph(c, dev, family);
  const parts = [
    `${pad ? g(0) : g('Enter')} ${MENU_TEXT.choose}`,
    `${pad ? g(1) : g('Escape')} ${MENU_TEXT.back}`,
  ];
  if (kind === 'adjust') parts.push(`${pad ? g(14) + g(15) : g('ArrowLeft') + g('ArrowRight')} ${MENU_TEXT.adjust}`);
  if (hasTabs) parts.push(`${pad ? g(4) + g(5) : g('KeyZ') + g('KeyX')} ${MENU_TEXT.page}`);
  return parts.map((p) => `<span class="h">${p}</span>`).join('');
}

/**
 * A page-stack menu. o.id: the panel's DOM id; o.onClose(): the stack emptied (back on the first page or close());
 * o.family(): the glyph family to show ('kbm' | 'xbox' | 'ps'; the menu tracks the last device itself by default).
 */
export function createMenu({ doc = document, id, wide = false, onClose = null, veil = false, win = doc.defaultView }) {
  installTheme(doc);
  if (!doc.getElementById('ui-menu-css')) {
    const st = doc.createElement('style');
    st.id = 'ui-menu-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  let veilEl = null;
  if (veil) {
    veilEl = doc.createElement('div');
    veilEl.className = 'ui-veil';
    veilEl.id = `${id}-veil`;
    veilEl.hidden = true;
    doc.body.appendChild(veilEl);
  }
  const root = doc.createElement('div');
  root.id = id;
  root.className = `ui-panel ui-menu${wide ? ' wide' : ''}`;
  root.hidden = true;
  doc.body.appendChild(root);

  const stack = [];
  let cursor = 0;
  let msg = '';
  let rowsNow = [];
  let family = 'kbm';
  let capture = null; // { device, done(code|null) } while rebinding
  let fresh = false; // the next draw is a new page's first
  const pads = new Map(); // index → Uint8Array of last button states
  const rep = { key: 0, held: 0 };
  const stats = { draws: 0, opens: 0, paintMs: 0 };

  const page = () => stack[stack.length - 1] || null;
  const selectable = (r) => r && !r.head;
  function firstSelectable(from = 0, d = 1) {
    const n = rowsNow.length;
    for (let k = 0; k < n; k++) {
      const i = (((from + d * k) % n) + n) % n;
      if (selectable(rowsNow[i])) return i;
    }
    return 0;
  }

  function draw() {
    const p = page();
    if (!p) return;
    rowsNow = p.rows();
    if (cursor >= rowsNow.length) cursor = Math.max(0, rowsNow.length - 1);
    if (!selectable(rowsNow[cursor])) cursor = firstSelectable(cursor, 1);
    if (fresh) {
      // a new page starts on its first enabled row
      fresh = false;
      const i = rowsNow.findIndex((r) => selectable(r) && !r.disabled);
      if (i >= 0) cursor = i;
    }
    const info = p.info ? p.info() : [];
    const sel = rowsNow[cursor];
    const tabs = p.tabs ? `<div class="ui-tabs">${p.tabs.map((t, i) => `<span data-tab="${i}" class="${i === p.tab ? 'sel' : ''}">${esc(t)}</span>`).join('')}</div>` : '';
    const li = rowsNow.map((r, i) => {
      if (r.head) return `<li class="head">${esc(r.label)}</li>`;
      let v = r.valueHtml ?? esc(r.value ?? '');
      if (typeof r.slider === 'number') v = `<span class="ui-slider"><i style="width:${Math.round(Math.max(0, Math.min(1, r.slider)) * 100)}%"></i></span>${v}`;
      return `<li data-i="${i}" class="${i === cursor ? 'sel' : ''}${r.disabled ? ' off' : ''}"><span>${esc(r.label)}</span><span class="v">${v}</span></li>`;
    }).join('');
    const hint = msg || (sel?.disabled && sel.hint ? sel.hint : '');
    const desc = capture ? '' : (sel?.desc ?? '');
    root.innerHTML = `${p.title ? `<h2>${esc(p.title)}</h2>` : ''}${p.sub ? `<div class="ui-sub">${esc(p.sub)}</div>` : ''}${tabs}`
      + `${info.length ? `<div class="ui-info">${info.map(esc).join('\n')}</div>` : ''}<ul class="ui-list">${li}</ul>`
      + `${p.extra ? p.extra(sel, cursor) : ''}<div class="ui-desc">${esc(desc)}</div><div class="ui-msg">${esc(capture ? capture.prompt : hint)}</div>`
      + `<div class="ui-hints">${menuHintHtml(family, p.hints || (rowsNow.some((r) => r.adjust) ? 'adjust' : 'list'), !!p.tabs)}</div>`;
    // W-21e: a page may widen the panel (the kit page) and add a trusted detail block under the list (`extra`)
    root.classList.toggle('xwide', !!p.wide);
    root.querySelector('li.sel')?.scrollIntoView?.({ block: 'nearest' });
    stats.draws++;
  }

  const api = {
    root,
    stats,
    get isOpen() {
      return !root.hidden;
    },
    get page() {
      return page()?.id ?? null;
    },
    get rows() {
      return rowsNow;
    },
    get cursor() {
      return cursor;
    },
    get message() {
      return msg;
    },
    get family() {
      return family;
    },
    get capturing() {
      return !!capture;
    },
    set family(f) {
      if (f && f !== family) {
        family = f;
        if (!root.hidden) draw();
      }
    },
    open(p) {
      stack.length = 0;
      stack.push(p);
      cursor = 0;
      fresh = true;
      msg = '';
      root.hidden = false;
      if (veilEl) {
        veilEl.hidden = false;
        // W-21b: the painted downs behind the menu (painted on the first open only; a 2D canvas, no shader program)
        if (!veilEl.firstChild) stats.paintMs = attachDowns(veilEl, doc);
      }
      stats.opens++;
      draw();
    },
    push(p) {
      stack.push(p);
      cursor = 0;
      fresh = true;
      msg = '';
      draw();
    },
    /** Replaces the top page (a tab switch) keeping the cursor at the top. */
    replace(p) {
      stack[stack.length - 1] = p;
      cursor = 0;
      draw();
    },
    pop() {
      stack.pop();
      if (!stack.length) return api.close();
      cursor = 0;
      msg = '';
      draw();
    },
    close() {
      if (root.hidden) return;
      capture = null;
      root.hidden = true;
      if (veilEl) veilEl.hidden = true;
      stack.length = 0;
      onClose?.();
    },
    say(t) {
      msg = t || '';
      if (!root.hidden) draw();
    },
    redraw: draw,
    nav(d) {
      if (!rowsNow.length || capture) return;
      cursor = firstSelectable(cursor + d, d);
      msg = '';
      draw();
    },
    adjust(d) {
      if (capture) return;
      const r = rowsNow[cursor];
      if (r?.adjust && !r.disabled) {
        r.adjust(d);
        if (!root.hidden) draw();
      } else if (page()?.onTab && !r?.adjust) {
        // nothing to adjust on this row: ← → do nothing (tabs are Z / X, LB / RB)
      }
    },
    ok() {
      if (capture) return;
      const r = rowsNow[cursor];
      if (!r || r.head) return;
      if (r.disabled) {
        msg = r.hint || '';
        draw();
        return;
      }
      if (r.ok) r.ok();
      else if (r.adjust) r.adjust(1);
      if (!root.hidden) draw();
    },
    back() {
      if (capture) {
        const c = capture;
        capture = null;
        c.done(null);
        draw();
        return;
      }
      api.pop();
    },
    tab(d) {
      const p = page();
      if (p?.onTab && !capture) {
        p.onTab(d);
      }
    },
    /** Rebinding: the next key / mouse button (device 'kbm') or pad button ('pad') goes to done(code); Esc cancels. */
    capture(device, prompt, done) {
      capture = { device, prompt, done };
      draw();
    },
    /** Per rendered frame: polls the pads (navigation, capture). */
    poll() {
      if (root.hidden) return;
      const list = win?.navigator?.getGamepads ? win.navigator.getGamepads() : [];
      let dir = 0;
      let adj = 0;
      for (let pi = 0; pi < list.length; pi++) {
        const pad = list[pi];
        if (!pad || !pad.connected) continue;
        let prev = pads.get(pad.index);
        const fresh = !prev;
        if (fresh) pads.set(pad.index, (prev = new Uint8Array(pad.buttons.length)));
        for (let i = 0; i < pad.buttons.length && i < prev.length; i++) {
          const b = pad.buttons[i];
          const down = b && (b.pressed || b.value > 0.5) ? 1 : 0;
          if (down && !prev[i] && !fresh) onPadButton(pad, i);
          prev[i] = down;
        }
        const ax = pad.axes || [];
        if (pad.buttons[12]?.pressed || (ax[1] ?? 0) < -REPEAT.stick) dir = -1;
        else if (pad.buttons[13]?.pressed || (ax[1] ?? 0) > REPEAT.stick) dir = 1;
        if (pad.buttons[14]?.pressed || (ax[0] ?? 0) < -REPEAT.stick) adj = -1;
        else if (pad.buttons[15]?.pressed || (ax[0] ?? 0) > REPEAT.stick) adj = 1;
      }
      // held directions repeat (the first step happens on the edge, in onPadButton / the stick crossing)
      const key = dir * 10 + adj;
      if (key !== rep.key) {
        const stickEdge = key !== 0 && rep.key === 0;
        rep.key = key;
        rep.held = 0;
        if (stickEdge && !padDpadDown(list)) {
          if (dir) api.nav(dir);
          else if (adj) api.adjust(adj);
        }
      } else if (key) {
        rep.held++;
        if (rep.held > REPEAT.first && rep.held % REPEAT.every === 0) {
          if (dir) api.nav(dir);
          else if (adj) api.adjust(adj);
        }
      }
    },
    /** The window keydown handler (installed by createMenu; exposed for tests). */
    onKey,
    dispose() {
      win?.removeEventListener('keydown', onKey, true);
      win?.removeEventListener('mousedown', onMouse, true);
      win?.removeEventListener('wheel', onWheel, true);
      root.remove();
      veilEl?.remove();
    },
  };

  function padDpadDown(list) {
    for (const pad of list) if (pad && pad.connected && [12, 13, 14, 15].some((i) => pad.buttons[i]?.pressed)) return true;
    return false;
  }
  function onPadButton(pad, i) {
    const fam = padFamily(pad.id);
    if (fam !== family) api.family = fam;
    if (capture) {
      if (capture.device === 'pad') {
        const c = capture;
        capture = null;
        c.done(i);
        draw();
      }
      return;
    }
    if (i === 12) api.nav(-1);
    else if (i === 13) api.nav(1);
    else if (i === 14) api.adjust(-1);
    else if (i === 15) api.adjust(1);
    else if (i === 0) api.ok();
    else if (i === 1) api.back();
    else if (i === 4) api.tab(-1);
    else if (i === 5) api.tab(1);
    else if (i === 9 || i === 8) api.onMenuButton?.(i);
  }
  function onKey(e) {
    if (root.hidden) return;
    if (family !== 'kbm') api.family = 'kbm';
    const k = e.code;
    if (capture) {
      e.preventDefault();
      e.stopPropagation();
      if (k === 'Escape') return api.back();
      if (capture.device === 'kbm') {
        const c = capture;
        capture = null;
        c.done(k);
        draw();
      }
      return;
    }
    if (k === 'ArrowUp' || k === 'KeyW') api.nav(-1);
    else if (k === 'ArrowDown' || k === 'KeyS') api.nav(1);
    else if (k === 'ArrowLeft' || k === 'KeyA') api.adjust(-1);
    else if (k === 'ArrowRight' || k === 'KeyD') api.adjust(1);
    else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space' || k === 'KeyE') api.ok();
    else if (k === 'Escape' || k === 'Backspace') api.back();
    else if (k === 'KeyZ' || k === 'PageUp') api.tab(-1);
    else if (k === 'KeyX' || k === 'PageDown') api.tab(1);
    else return;
    e.preventDefault();
  }
  function onMouse(e) {
    if (root.hidden || !capture || capture.device !== 'kbm') return;
    if (!root.contains(e.target) && e.target !== doc.body && !doc.getElementById('view')?.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    const c = capture;
    capture = null;
    c.done(`Mouse${e.button}`);
    draw();
  }
  function onWheel(e) {
    if (root.hidden || !capture || capture.device !== 'kbm' || !e.deltaY) return;
    const c = capture;
    capture = null;
    c.done(e.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    draw();
  }
  win?.addEventListener('keydown', onKey, true);
  win?.addEventListener('mousedown', onMouse, true);
  win?.addEventListener('wheel', onWheel, true);
  root.addEventListener('mousemove', (e) => {
    if (capture) return;
    const li = e.target.closest?.('li[data-i]');
    if (li && +li.dataset.i !== cursor) {
      cursor = +li.dataset.i;
      draw();
    }
  });
  root.addEventListener('click', (e) => {
    if (capture) return;
    const tab = e.target.closest?.('[data-tab]');
    if (tab) {
      const p = page();
      if (p?.onTab) p.onTab(+tab.dataset.tab - (p.tab ?? 0));
      return;
    }
    const li = e.target.closest?.('li[data-i]');
    if (!li) return;
    cursor = +li.dataset.i;
    api.ok();
  });
  return api;
}

/** The controls overview (Irányítás): every command with the glyph of the family, from the live bindings. */
export function controlsPage(ctx, menu) {
  return {
    id: 'controls',
    title: PAUSE_TEXT.controls,
    hints: 'list',
    info: () => [],
    rows: () => CONTROLS_TEXT.map(([cmd, label]) => ({
      label,
      valueHtml: ctx.input ? commandGlyph(cmd, menu.family, ctx.input.tables) || '—' : '—',
      ok: () => {},
    })),
  };
}

// ---------------------------------------------------------------------------------------------- the pause system
/** Opens the pause menu (exported for QA): reason 'menu' | 'pointerlock' | 'pad'. */
export function createPauseMenu(ctx, { doc = document } = {}) {
  const loop = ctx.loop;
  let resumeAt = -1; // a close asks for the resume on the next rendered frame
  let guardUntil = -1; // the pause command is ignored until this step (a rest-menu close, a just-closed pause)
  let reason = '';
  let settingsPageFn = null;
  const stats = { opens: 0, resumes: 0 };
  const menu = createMenu({
    doc,
    id: 'pausemenu',
    veil: true,
    onClose: () => {
      resumeAt = 1;
    },
  });
  menu.onMenuButton = () => menu.close();

  function mainPage() {
    const sub = reason === 'pointerlock' ? PAUSE_TEXT.reasonPointer : reason === 'pad' ? PAUSE_TEXT.reasonPad : '';
    return {
      id: 'pause',
      title: PAUSE_TEXT.title,
      sub,
      // W-21e (K-45): the "Jelenlegi cél" line (the area's guidance, when there is one)
      info: () => (ctx.guidance?.objectiveLine ? [ctx.guidance.objectiveLine()] : []),
      rows: () => [
        { label: PAUSE_TEXT.resume, ok: () => menu.close() },
        { label: PAUSE_TEXT.settings, ok: async () => menu.push((await settingsPage())(ctx, menu)) },
        { label: PAUSE_TEXT.controls, ok: () => menu.push(controlsPage(ctx, menu)) },
        { label: PAUSE_TEXT.toTitle, ok: () => menu.push(confirmPage()) },
        // W-37: the chapter select on a debug page (last row: the older rows keep their places; also the F7 key)
        ...(debugOn() ? [{ label: CHAPTER_TEXT.menu, ok: () => pushChapters() }] : []),
      ],
    };
  }
  const debugOn = () => ctx.params?.get?.('debug') === '1' || !!ctx.settings?.core?.debug;
  async function pushChapters() {
    const { chapterPage } = await import('./chapter.js');
    ctx.progression?.save?.();
    ctx.settings?.flush?.();
    menu.push(chapterPage(ctx, menu));
  }
  function confirmPage() {
    return {
      id: 'confirm-title',
      title: MENU_TEXT.confirm,
      info: () => [PAUSE_TEXT.toTitleConfirm],
      rows: () => [
        { label: MENU_TEXT.no, ok: () => menu.pop() },
        {
          label: MENU_TEXT.yes,
          ok: () => {
            ctx.progression?.save?.();
            ctx.settings?.flush?.();
            ctx.bus.emit('ui:toTitle', {});
            if (!ctx.qa) location.href = location.pathname;
          },
        },
      ],
    };
  }
  async function settingsPage() {
    if (!settingsPageFn) settingsPageFn = (await import('./settings.js')).settingsPage;
    return settingsPageFn;
  }

  const api = {
    menu,
    stats,
    get isOpen() {
      return menu.isOpen;
    },
    open(why = 'menu') {
      if (menu.isOpen) return;
      reason = why;
      loop.pause('menu');
      ctx.input?.releasePointerLock?.();
      const fam = ctx.input?.intent?.(0)?.family;
      if (fam) menu.family = fam;
      menu.open(mainPage());
      stats.opens++;
      ctx.bus.emit('pausemenu:open', { reason: why });
    },
    close() {
      menu.close();
    },
    step(frame) {
      const it = ctx.input?.intent?.(0);
      if (!it || !ctx.input.playing) return;
      if (it.cmd.pause && frame > guardUntil && !ctx.progression?.menu?.isOpen) api.open('menu');
    },
    render() {
      if (resumeAt >= 0) {
        // the closing key / button has been handled by every listener: now resume (the input system swallows
        // whatever is still held, input.js swallow())
        resumeAt = -1;
        guardUntil = loop.frame + 10;
        loop.resume('menu');
        ctx.input?.resumeFocus?.();
        if (menu.family === 'kbm' && ctx.input?.playing) ctx.input.requestPointerLock?.();
        stats.resumes++;
        ctx.bus.emit('pausemenu:close', {});
      }
      menu.poll();
    },
    dispose() {
      for (const off of offs) off();
      menu.dispose();
    },
  };
  // W-37: F7 on a debug page — the pause menu with the chapter select on top
  ctx.debug?.key?.('F7', CHAPTER_TEXT.debugKey, () => {
    if (!debugOn()) return;
    api.open('menu');
    pushChapters();
  });
  const offs = [
    ctx.bus.on('pause:request', (e) => api.open(e.reason)),
    ctx.bus.on('restmenu:close', () => {
      guardUntil = loop.frame + 2;
    }),
  ];
  return api;
}

/** The `ui` settings section (HÉ 9.1 extras; only additive changes once the user plays). */
export const UI_DEFAULTS = Object.freeze({
  scale: 1, //              "Nagyobb UI": 1 / 1.15 / 1.3
  subtitles: true, //       subtitle lines (text.js 'sub')
  unparryFlash: false, //   the "nem hárítható" chevron over the enemy (worldui.js)
  rumbleStrength: 1, //     0…1, scales every rumble (input/rumble.js)
  gameSpeed: 1, //          Mesélő only: 1 / 0.9 / 0.8 (this file: the speed driver)
  difficulty: 'normal', //  the difficulty a new game starts with (the title)
  shieldSkill: 'parry', //  LT with a shield: 'parry' (the user's default, 2026-11-16) | 'bash' (W-17b's option)
  textSize: 1, //           W-21e (K-46): the story cards, narration and toast lines: 1 / 1.2 / 1.4 (text.js)
  perseverance: true, //    W-37 (W-34c): the Kitartás-jutalom of new Shire games (a loaded Shire save keeps its own)
});

/** Applies the shield-skill setting to the hero (W-17b fighter.skillMode); the URL `&shieldskill=` wins. */
export function applyShieldSkill(ctx) {
  const f = ctx.actors?.hero?.fighter;
  if (!f || ctx.params?.has('shieldskill')) return false;
  const want = ctx.settings.get('ui')?.shieldSkill === 'bash' ? 'bash' : 'parry';
  if (f.skillMode === want) return false;
  f.skillMode = want;
  return true;
}

/**
 * Mesélő's game speed (HÉ 9.1: 100 / 90 / 80 %): the loop's manual mode, one step per rendered frame scaled by the
 * speed (an accumulator, so 90 % skips every 10th step). Off at 100 %, on QA pages, while paused or in the debug
 * frame stepping (F10 / F11 take the manual mode then).
 */
function createSpeedDriver(ctx) {
  let acc = 0;
  let mine = false;
  return {
    get active() {
      return mine;
    },
    frame(info) {
      const ui = ctx.settings.get('ui');
      const story = (ctx.progression?.state?.difficulty || 'normal') === 'story';
      const speed = story ? ui?.gameSpeed ?? 1 : 1;
      const want = speed < 0.999 && !ctx.qa;
      if (want && !mine && !ctx.loop.manual) {
        ctx.loop.setManual(true);
        mine = true;
        acc = 0;
      } else if (!want && mine) {
        ctx.loop.setManual(false);
        mine = false;
      }
      if (!mine || ctx.loop.paused) return;
      acc += speed * Math.min(4, Math.max(0, info.dt / (1000 / 60)));
      const n = Math.floor(acc);
      if (n > 0) {
        acc -= n;
        ctx.loop.stepN(n);
      }
    },
  };
}

export const SYSTEM = {
  id: 'ui/screens',
  order: STEP_ORDER.events + 50,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const ui = ctx.settings.define('ui', UI_DEFAULTS);
    // the camera section gets the lock-on hold option (camera/lockon.js reads cfg.lockHold)
    ctx.settings.define('camera', { autoSwitch: true, lockHold: false });
    installTheme(document);
    setUiScale(document, ui.scale);
    const offScale = ctx.settings.onChange((s, k, v) => {
      if (s === 'ui' && k === 'scale') setUiScale(document, v);
      if (s === 'ui' && k === 'shieldSkill') applyShieldSkill(ctx);
    });
    // a stored 'bash' choice reaches the hero once it exists (the default 'parry' changes nothing)
    let shieldApplied = false;
    const offShield = ctx.loop.onFrame(() => {
      if (shieldApplied || !ctx.actors?.hero?.fighter) return;
      shieldApplied = true;
      applyShieldSkill(ctx);
    });
    // Older QA pages keep W-02's focus behaviour (auto-resume) unless they ask for the menus.
    if (ctx.qa && ctx.params?.get('menus') !== '1') return { dispose: () => (offScale(), offShield()) };
    const pause = createPauseMenu(ctx);
    ctx.pauseMenu = pause;
    if (ctx.input?.focus) ctx.input.focus.autoResume = false;
    const speed = createSpeedDriver(ctx);
    const offFrame = ctx.loop.onFrame((info) => speed.frame(info));
    return {
      step: (frame) => pause.step(frame),
      render: () => pause.render(),
      dispose: () => {
        offScale();
        offShield();
        offFrame();
        pause.dispose();
      },
    };
  },
};
