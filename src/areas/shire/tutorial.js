// W-40a: the in-flow tutorial of the Shire's start (TERV-2 3.3 M01: movement, interaction, crouch, lighting the
// hearth — the first "lámpás", hiding; M04: the first fight — lock-on, roll). One hint API that W-62 ("Beépített
// tanítás") extends with the hints of every other system and the "Tanulságok" page:
//
//   const tut = createTutorial(ctx, { state, save, doc });      // the save record (state.tutorial: additive)
//   tut.offer(id)          the hint `id` becomes eligible (TUTORIAL[id]: its line, its done-test); shown when the line
//                          is free and it was never completed — once per save (state.tutorial.seen)
//   tut.complete(id)       done by the player (or skipped by the story): it leaves the line, never comes back
//   tut.step(frame, env)   every simulation step: the active hint's `done(env)` test, the queue, the timeouts
//   tut.hold(reason, on)   W-62: hides the line while a menu / the map / a story card is up (the timeout waits too)
//   tut.active / tut.seen(id) / tut.dispose()
//
// The line: its own DOM element under the top hint line (the prompts of the interactions keep #gametext .hint); the
// {cmd} templates become the CURRENT device's glyphs (ctx.input.glyph: Xbox / keyboard, rebinding followed), redrawn
// on a device change. Settings: ui.tutorial === false hides every hint (W-62: the settings row + the handbook's row).
// SAVE (additive, no version bump): state.tutorial = { seen: [ids], w62: 1 } — a record without it starts with none.
//
// W-62: the hints of the later systems (teach.js offers them at the first fitting situation and completes them when
// the player does the thing), a priority (a fight's hint goes before a menu's), a queued hint that waited too long
// for the line drops out unseen (offered again at the next fitting situation), a line per device ({ pad, kbm }), the
// handbook's HTML (hintHtml) and the old-save adoption (adoptOldSave: what a veteran save already did counts as seen).
import { TEACH_TEXT as TT } from '../../data/strings.hu.js';

/** W-62: a hint completed by teach.js (the player did the thing): its done-test reads env.w62[id]. */
const W62 = (id, timeout, o = {}) => Object.freeze({ line: TT.lines[id], done: (e) => !!e.w62?.[id], timeout, prio: o.prio ?? 1, stale: o.stale ?? 60 * 20, w62: true });

/**
 * The hints. `line`: the text ({cmd} templates; or { pad, kbm }); `done(env)`: completed when true (env = the area's
 * getters: moved, crouched, hidden, locked, rolled, attacked …; W-62: env.w62 flags); `timeout`: frames it stays at
 * most (then it counts as seen); W-62: `prio` (higher first), `stale` (frames a queued hint may wait for the line).
 */
export const TUTORIAL = Object.freeze({
  move: Object.freeze({ line: '{move} Mozgás · {sprint} tartva: futás', done: (e) => e.moved > 3, timeout: 60 * 25 }),
  interact: Object.freeze({ line: '{interact} Felvétel, használat — állj közel a tárgyhoz', done: (e) => e.used > 0, timeout: 60 * 40 }),
  hearth: Object.freeze({ line: '{interact} A kandalló a te „lámpásod”: itt pihensz, szintet lépsz — és ide térsz vissza', done: (e) => e.hearthLit, timeout: 60 * 40 }),
  crouch: Object.freeze({ line: '{crouch} Guggolás — guggolva halkan jársz, és elbújhatsz', done: (e) => e.crouched, timeout: 60 * 20 }),
  hide: Object.freeze({ line: '{crouch} Guggolj le egy rejtekben: a kamrában vagy egy ágy mellett — „rejtve” leszel', done: (e) => e.hidden, timeout: 60 * 30 }),
  window: Object.freeze({ line: '{interact} A konyhaablak: azon jutsz ki a Domb hátára', done: (e) => e.outside, timeout: 60 * 40 }),
  sneak: Object.freeze({ line: '{crouch} Guggolva a sövények, a magas fű takarásában nem lát meg', done: (e) => e.hidden || e.pastGaffer, timeout: 60 * 20 }),
  lockOn: Object.freeze({ line: '{lockOn} Célrögzítés — a kamera és a kósza a célra figyel · {switchRight} célváltás', done: (e) => e.locked, timeout: 60 * 25, prio: 3, stale: 60 * 8 }),
  roll: Object.freeze({ line: '{roll} Gurulás — kitérés a csapás alól (a gurulás elején sebezhetetlen vagy)', done: (e) => e.rolled > 0, timeout: 60 * 25 }),
  attack: Object.freeze({ line: '{light} Könnyű ütés · {heavy} nehéz ütés · {offhand} tartva: pajzs', done: (e) => e.attacked > 1, timeout: 60 * 20 }),
  // ---- W-62: the later systems (teach.js: the triggers; the fight's hints first, with a short wait in the queue)
  focus: W62('focus', 60 * 25, { prio: 2, stale: 60 * 10 }),
  invoke: W62('invoke', 60 * 25, { prio: 2, stale: 60 * 10 }),
  knife: W62('knife', 60 * 20, { prio: 2, stale: 60 * 8 }),
  decoy: W62('decoy', 60 * 30, { prio: 2, stale: 60 * 10 }),
  smoke: W62('smoke', 60 * 25, { prio: 1 }),
  stealthArt: W62('stealthArt', 60 * 25, { prio: 2, stale: 60 * 10 }),
  backstab: W62('backstab', 60 * 30, { prio: 3, stale: 60 * 8 }),
  parry: W62('parry', 60 * 25, { prio: 3, stale: 60 * 8 }),
  faint: W62('faint', 60 * 40, { prio: 4, stale: 60 * 30 }),
  camp: W62('camp', 60 * 25),
  talents: W62('talents', 60 * 25),
  cooking: W62('cooking', 60 * 25),
  rings: W62('rings', 60 * 25),
  map: W62('map', 60 * 30),
  smith: W62('smith', 60 * 25),
  chest: W62('chest', 60 * 20, { prio: 2, stale: 60 * 10 }),
  lessons: W62('lessons', 60 * 20, { prio: 0 }),
  // ---- W-73: the bow (W-17e) and the combat arts (W-21d) — teach.js; the hub's events (rivendell/area.js: the line
  // shows its time, nothing to do — a timeout counts as seen)
  bow: W62('bow', 60 * 30, { prio: 2, stale: 60 * 20 }),
  doubleShot: W62('doubleShot', 60 * 30, { prio: 2, stale: 60 * 60 }), // W-74 (taught by the Rivendell elf master)
  arts: W62('arts', 60 * 25),
  hubSmith5: W62('hubSmith5', 60 * 14, { stale: 60 * 60 }),
  hubRingSlot: W62('hubRingSlot', 60 * 14, { stale: 60 * 60 }),
});
/** The handbook's order (the catalogue's). */
export const HINT_IDS = Object.freeze(Object.keys(TUTORIAL));

const CSS = `
#tut-line { position: fixed; left: 50%; top: 112px; transform: translateX(-50%) scale(var(--ui-scale, 1)); transform-origin: 50% 0; z-index: 13;
  padding: 6px 26px 7px; color: #f2e6c2; font: 15px/1.4 var(--ui-serif, Georgia, serif); text-align: center; white-space: nowrap; pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(30, 26, 14, 0.86) 16%, rgba(30, 26, 14, 0.86) 84%, transparent); text-shadow: 0 1px 3px #000;
  border-top: 1px solid rgba(201, 184, 138, 0.35); border-bottom: 1px solid rgba(201, 184, 138, 0.35); transition: opacity .3s; }
#tut-line[hidden] { display: none; }
#tut-line .tag { color: #c9b88a; font-size: 12px; letter-spacing: .14em; margin-right: 10px; font-variant: small-caps; }
#tut-line .g { display: inline-flex; vertical-align: middle; margin: 0 2px; }
`;

/** The tutorial block of a record (created on first use; additive). */
export function tutorialOf(state) {
  if (!state.tutorial || typeof state.tutorial !== 'object') state.tutorial = { seen: [] };
  if (!Array.isArray(state.tutorial.seen)) state.tutorial.seen = [];
  return state.tutorial;
}

/** {cmd} templates → glyph HTML of the current device (`glyph(cmd)` returns HTML or ''). Exported for the QA. */
export function renderLine(line, glyph) {
  return line.replace(/\{([a-zA-Z]+)\}/g, (m, cmd) => {
    const g = glyph(cmd);
    return g ? `<span class="g">${g}</span>` : '';
  });
}

/** W-62: the text of a hint for a device family ('kbm' | 'xbox' | 'ps'): a { pad, kbm } line picks its wording. */
export function lineOf(id, family = 'kbm', table = TUTORIAL) {
  const l = table[id]?.line;
  if (!l) return '';
  if (typeof l === 'string') return l;
  return family === 'kbm' ? l.kbm : l.pad;
}

/** W-62: the current device family of player 0 (the hint line and the handbook follow it). */
export const familyOf = (ctx) => ctx?.input?.intent?.(0)?.family || 'kbm';

/** W-62: a hint's HTML with the device's glyphs (the handbook page; the line uses the same). */
export function hintHtml(ctx, id, table = TUTORIAL) {
  const glyph = (cmd) => (ctx?.input?.glyph ? ctx.input.glyph(cmd, 0) || '' : `[${cmd}]`);
  return renderLine(lineOf(id, familyOf(ctx), table), glyph);
}

/** W-62: the settings switch (default on; `ui.tutorial` is defined so a stored OFF is read back). */
export function hintsEnabled(ctx) {
  const ui = ctx?.settings?.define ? ctx.settings.define('ui', { tutorial: true }) : ctx?.settings?.get?.('ui');
  return ui?.tutorial !== false && ctx?.params?.get?.('tut') !== '0';
}

const STAGE_ORDER = ['intro', 'house', 'rider', 'escape', 'outside', 'gaffer', 'mill', 'bridge', 'done'];
/**
 * W-62: what an old save already did counts as seen (a veteran save is not spammed). Evidence only, except the
 * fight's two basics on a save past the second fire [értelmezés]: the knife and the focus come with every fight.
 * Returns the ids marked now. Pure (node QA).
 */
export const VETERAN = Object.freeze({
  move: (v) => v.stage > 1,
  interact: (v) => v.stage > 1,
  hearth: (v) => v.stage > 1 || !!v.W.got?.hearth,
  crouch: (v) => v.stage > 2,
  hide: (v) => v.stage > 2,
  window: (v) => v.stage >= 4,
  sneak: (v) => v.stage > 5,
  lockOn: (v) => v.stage > 6 || !!v.W.cleared,
  roll: (v) => v.stage > 6 || !!v.W.cleared,
  attack: (v) => v.stage > 6 || !!v.W.cleared,
  focus: (v) => v.fires >= 2,
  knife: (v) => v.fires >= 2,
  invoke: (v) => Object.values(v.s.invocations?.known || {}).some((l) => l >= 2) || Object.keys(v.s.invocations?.known || {}).length > 2,
  stealthArt: (v) => Object.values(v.s.combat?.stealthLevels || {}).some((l) => l >= 2),
  faint: (v) => (v.rl.stats?.faints | 0) > 0,
  camp: (v) => Object.values(v.rl.camp || {}).some((t) => t > 0) || Object.keys(v.rl.lanterns || {}).length > 0,
  talents: (v) => (v.s.talents || []).length > 0,
  cooking: (v) => (v.rl.cooking?.cooked | 0) > 0 || Object.keys(v.rl.cooking?.levels || {}).length > 0,
  rings: (v) => (v.s.equip?.rings || []).some(Boolean),
  smith: (v) => Object.keys(v.s.world?.smith?.infuse || {}).length > 0 || Object.keys(v.s.world?.smith?.armour || {}).length > 0,
  map: (v) => v.fires >= 2,
  chest: (v) => Object.keys(v.W.opened || {}).length > 0,
  bow: (v) => !!v.s.world?.flags?.bowHand, // (W-73: the bow taken into the left hand once)
  arts: (v) => Object.keys(v.s.combat?.artItems?.on || {}).length > 0, // (W-73: an art item put on a weapon)
});
export function adoptOldSave(state) {
  const T = tutorialOf(state);
  if (T.w62) return [];
  const W = state.world?.shire && typeof state.world.shire === 'object' ? state.world.shire : {};
  const v = { s: state, W, rl: state.roguelite || {}, stage: Math.max(0, STAGE_ORDER.indexOf(W.stage || 'intro')), fires: (state.world?.litFires || []).length };
  const fresh = v.stage <= 1 && v.fires <= 1 && !(v.rl.stats?.faints > 0);
  const marked = [];
  if (!fresh) for (const [id, f] of Object.entries(VETERAN)) if (!T.seen.includes(id) && f(v)) {
    T.seen.push(id);
    marked.push(id);
  }
  T.w62 = 1;
  return marked;
}

export function createTutorial(ctx, { state, save = () => {}, doc = globalThis.document, table = TUTORIAL } = {}) {
  const T = tutorialOf(state);
  const adopted = table === TUTORIAL ? adoptOldSave(state) : [];
  const queue = [];
  const queuedAt = new Map();
  const holds = new Set();
  let active = null;
  let shownAt = -1;
  let frame = 0;
  let el = null;
  const stats = { shown: 0, completed: 0, timeouts: 0, redraws: 0, stale: 0, adopted: adopted.length };
  const enabled = () => hintsEnabled(ctx);

  function ensureEl() {
    if (el || !doc) return el;
    if (!doc.getElementById('tut-css')) {
      const st = doc.createElement('style');
      st.id = 'tut-css';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    el = doc.createElement('div');
    el.id = 'tut-line';
    el.hidden = true;
    doc.body.appendChild(el);
    return el;
  }
  const glyph = (cmd) => (ctx.input?.glyph ? ctx.input.glyph(cmd, 0) || '' : `[${cmd}]`);
  function draw() {
    if (!ensureEl()) return;
    if (!active || !enabled()) {
      el.hidden = true;
      return;
    }
    el.innerHTML = `<span class="tag">${TT.tag}</span>${renderLine(lineOf(active, familyOf(ctx), table), glyph)}`;
    el.hidden = holds.size > 0;
    stats.redraws++;
  }
  const offDevice = ctx.bus?.on?.('input:device', () => draw());
  const offReady = ctx.bus?.on?.('app:ready', () => draw());
  const offSettings = ctx.settings?.onChange?.((sec) => (sec === 'input' || sec === 'ui') && draw());

  const isSeen = (id) => T.seen.includes(id);
  function finish(id, how) {
    if (!isSeen(id)) T.seen.push(id);
    if (how === 'timeout') stats.timeouts++;
    else stats.completed++;
    const qi = queue.indexOf(id);
    if (qi >= 0) queue.splice(qi, 1);
    queuedAt.delete(id);
    if (active === id) {
      active = null;
      draw();
    }
    save();
  }

  const api = {
    table,
    stats,
    get active() {
      return active;
    },
    /** The text of the active line ({cmd} templates kept; the device's wording) — QA. */
    get line() {
      return active ? lineOf(active, familyOf(ctx), table) : null;
    },
    /** The HTML on screen ('' when hidden) — QA. */
    get html() {
      return el && !el.hidden ? el.innerHTML : '';
    },
    /** W-62: the queued ids (QA). */
    get queue() {
      return queue.slice();
    },
    get held() {
      return [...holds];
    },
    get enabled() {
      return enabled();
    },
    seen: isSeen,
    /** W-62: the seen ids in the catalogue's order (the handbook). */
    seenList: () => HINT_IDS.filter((id) => table[id] && isSeen(id)),
    offer(id) {
      if (!table[id]) throw new Error(`tutorial: unknown hint ${id}`);
      if (isSeen(id) || active === id || queue.includes(id)) return false;
      queue.push(id);
      queuedAt.set(id, frame);
      return true;
    },
    complete(id) {
      if (!table[id] || isSeen(id)) return;
      finish(id, 'done');
    },
    /** Every simulation step; `env` = the area's state getters for the done-tests. */
    step(f, env) {
      const dt = Math.max(0, f - frame);
      frame = f;
      const on = enabled();
      // hidden (a menu, the map) or switched off: the active line's time and the queue's wait stop, nothing new comes up
      if (holds.size || !on) {
        if (active) shownAt += dt;
        for (const [id, at] of queuedAt) queuedAt.set(id, at + dt);
      }
      if (active && table[active].done(env)) finish(active, 'done');
      else if (active && frame - shownAt > (table[active].timeout ?? 60 * 30)) finish(active, 'timeout');
      // queued hints already done before they got the line: completed silently; a stale one drops out (unseen)
      for (let i = queue.length - 1; i >= 0; i--) {
        const id = queue[i];
        if (id === active) continue;
        if (table[id].done(env)) finish(id, 'done');
        else if (table[id].stale && !holds.size && on && frame - (queuedAt.get(id) ?? frame) > table[id].stale) {
          queue.splice(i, 1);
          queuedAt.delete(id);
          stats.stale++;
        }
      }
      if (!active && queue.length && on && !holds.size) {
        // the highest priority first (the order of offering within one priority)
        let bi = 0;
        for (let i = 1; i < queue.length; i++) if ((table[queue[i]].prio ?? 1) > (table[queue[bi]].prio ?? 1)) bi = i;
        active = queue.splice(bi, 1)[0];
        queuedAt.delete(active);
        shownAt = frame;
        stats.shown++;
        draw();
      }
    },
    /** Hides the line for a while (a story card, a menu) — the hint stays active. */
    setVisible(on) {
      api.hold('api', !on);
    },
    /** W-62: a named hold (the rest menu, the map, a story card): the line is hidden while any is on. */
    hold(reason, on) {
      if (on) holds.add(reason);
      else holds.delete(reason);
      if (!ensureEl()) return;
      el.hidden = holds.size > 0 || !active || !enabled();
    },
    dispose() {
      offDevice?.();
      offReady?.();
      offSettings?.();
      el?.remove();
    },
  };
  return api;
}
