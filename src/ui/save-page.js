// W-71: the save export / import / restore page of the shared menu (screens.js createMenu: pad D-pad / stick + A / B,
// keyboard, mouse). Reached from the title („Mentések”, the last row) and from the settings' last tab („Mentés”) —
// the settings are open from the title and from the pause menu in the game. The logic: src/core/save-transfer.js.
//
//   menu.push(savePage(ctx, menu))          the title's page
//   saveRows(ctx, menu)                      the same rows for the settings tab
//
// The pad drives everything except the browser's own file dialog: a browser opens it only on a real click / key press
// (a pad button is not one), so the import row asks for a click or Enter when it was chosen by pad (the row's hint
// says so). After an import / restore the page stops writing (lockWrites) and goes to the title (the game's root page).
// A QA page (`?qa=1`) / a bench page works on an empty in-memory storage — never on the real saves (R9).
import { AREAS } from '../areas/registry.js';
import { STAGES } from '../areas/shire/data.js';
import { createMemoryStorage, SAVE_NS } from '../core/save.js';
import { applyImport, buildExport, exportFileName, exportText, knownKeys, lockWrites, parseImport, readBackup, restoreBackup } from '../core/save-transfer.js';
import { SAVE_IO_TEXT as T } from '../data/strings.hu.js';

const qaStorage = createMemoryStorage();
/** The storage the page works on: localStorage on a real page, an in-memory one on QA / bench pages. */
export function transferStorage(ctx) {
  if (ctx.qa || ctx.mode === 'bench' || ctx.saveIo?.storage) return ctx.saveIo?.storage || qaStorage;
  try {
    return globalThis.localStorage || qaStorage;
  } catch {
    return qaStorage;
  }
}

const pad2 = (n) => String(n).padStart(2, '0');
/** 2026. 11. 27. 14:05 (local time). */
export function fmtDate(t) {
  const d = new Date(t);
  if (!Number.isFinite(d.getTime()) || d.getTime() <= 0) return '—';
  return `${d.getFullYear()}. ${pad2(d.getMonth() + 1)}. ${pad2(d.getDate())}. ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** The name of a save's place: „A Megye”, „Mentés 2 · A Sírbuckák”, „Homokozó”, „próba (wproto-rv)” … */
function placeOf(s) {
  const area = AREAS[s.area]?.hu || s.area;
  if (s.ns === SAVE_NS.shire) return area;
  if (s.ns === SAVE_NS.shireProto) return `${area} · ${T.proto}`;
  if (s.ns === SAVE_NS.game) return `${T.slot(s.slot)} · ${area}`;
  if (s.ns === SAVE_NS.sandbox) return `${T.sandbox} · ${T.slot(s.slot)}`;
  const qa = /^kozepfold-souls-qa-(.+)-save-v1$/.exec(s.ns || '');
  return `${area} · ${T.trial(qa ? qa[1] : '?')}`;
}

/** One readable line per main save record (the `-bak` copies and the settings are counted, not listed). */
export function summaryLines(summary) {
  const lines = [];
  // (the campaign first, then the barrows slots, the prototype, the sandbox, the trial pages)
  const rank = (s) => [SAVE_NS.shire, SAVE_NS.game, SAVE_NS.shireProto, SAVE_NS.sandbox].indexOf(s.ns) >>> 0;
  const list = summary.slice().sort((a, b) => rank(a) - rank(b) || (a.slot || 0) - (b.slot || 0));
  for (const s of list) {
    if (s.kind !== 'save' || s.bak || s.error) continue;
    const parts = [placeOf(s), T.level(s.level)];
    if (s.area === 'shire') {
      const i = STAGES.indexOf(s.stage);
      parts.push(s.stage === 'done' ? T.prologueDone : T.prologue(Math.max(1, i + 1), STAGES.length - 1));
    } else if (s.fires) parts.push(T.fires(s.fires));
    if (s.seconds) parts.push(T.playTime(s.seconds));
    if (s.t) parts.push(T.savedAt(fmtDate(s.t)));
    if (s.migratedFrom) parts.push(T.older(s.migratedFrom));
    lines.push(`• ${parts.join(' · ')}`);
  }
  if (summary.some((s) => s.kind === 'settings')) lines.push(`• ${T.settings}`);
  return lines;
}

/** Saves `text` as a download (the browser's download list). Returns the file name or null. */
function download(doc, name, text) {
  try {
    const win = doc.defaultView;
    const blob = new win.Blob([text], { type: 'application/json' });
    const url = win.URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    a.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 10000);
    return name;
  } catch (e) {
    console.warn('save export: no download', e);
    return null;
  }
}

/** The hidden file input (one per document). */
function fileInput(doc) {
  let el = doc.getElementById('saveio-file');
  if (!el) {
    el = doc.createElement('input');
    el.type = 'file';
    el.id = 'saveio-file';
    el.accept = '.json,application/json';
    el.style.display = 'none';
    doc.body.appendChild(el);
  }
  return el;
}

/** The title of the game (the root page): where the page goes after an import / restore. */
export const titleUrl = () => new URL('../../', import.meta.url).href;

/** The shared state of the page (the stats the QA reads). */
function ioOf(ctx) {
  const io = (ctx.saveIo = ctx.saveIo || {});
  if (!io.stats) io.stats = { exports: [], imports: [], restores: [], errors: [], picks: 0 };
  return io;
}

/** The rows (export · import · restore) — the settings tab and the title page both use them. */
export function saveRows(ctx, menu) {
  const doc = ctx.doc || globalThis.document;
  const io = ioOf(ctx);
  const st = () => transferStorage(ctx);
  const now = () => (ctx.saveIo?.now ? ctx.saveIo.now() : Date.now());
  const fail = (key, detail = '') => {
    io.stats.errors.push({ key, detail });
    menu.say(`${T.errors[key] || key} ${T.unchanged}`);
  };
  /** After an import / restore: nothing of this page's old state may be written; go to the title. */
  const finish = () => {
    lockWrites();
    menu.say(T.done);
    if (!ctx.qa && ctx.saveIo?.navigate !== false) doc.defaultView.setTimeout(() => doc.defaultView.location.assign(titleUrl()), 700);
  };

  function doExport() {
    const storage = st();
    if (!knownKeys(storage).length) return menu.say(T.nothingToExport);
    const t = now();
    const obj = buildExport(storage, { now: t, version: ctx.VERSION });
    const name = exportFileName(t);
    const text = exportText(obj);
    const got = ctx.saveIo?.onDownload ? ctx.saveIo.onDownload(name, text) : download(doc, name, text);
    io.stats.exports.push({ name, keys: Object.keys(obj.keys).length, bytes: text.length });
    menu.say(got ? T.exported(name) : T.exportFailed);
  }

  /** A file's text → checked → the confirm page (or the reason it cannot be loaded). */
  function onText(text) {
    const r = parseImport(text);
    io.stats.imports.push({ ok: r.ok, error: r.error || null });
    if (!r.ok) return fail(r.error, r.detail);
    menu.push(confirmImportPage(r.data));
  }
  function doPick() {
    const win = doc.defaultView;
    // a browser opens its file dialog only inside a real click / key press (a pad button is not one)
    const act = win.navigator?.userActivation;
    if (act && !act.isActive) return menu.say(T.pickNeedsInput);
    const el = fileInput(doc);
    el.value = '';
    el.onchange = () => {
      const f = el.files && el.files[0];
      if (!f) return;
      menu.say(T.reading);
      f.text().then(onText, () => fail('readFailed'));
    };
    io.stats.picks++;
    el.click();
    menu.say(T.picking);
  }
  function doRestore() {
    if (!readBackup(st())) return fail('noBackup');
    menu.push(confirmRestorePage());
  }

  function confirmImportPage(data) {
    return {
      id: 'saveio-confirm-import',
      title: T.confirmImport,
      info: () => [...(data.exportedAt ? [T.fileFrom(fmtDate(Date.parse(data.exportedAt)))] : []), ...summaryLines(data.summary), '', T.willReplace, T.padHint],
      rows: () => [
        { label: T.cancel, ok: () => menu.pop() },
        {
          label: T.loadYes,
          ok: () => {
            const r = applyImport(st(), data, { now: now(), version: ctx.VERSION });
            io.stats.imports.push({ applied: r.ok, error: r.error || null });
            if (!r.ok) return fail(r.error, r.detail);
            finish();
          },
        },
      ],
    };
  }
  function confirmRestorePage() {
    const b = readBackup(st());
    const lines = summaryLines(b?.summary || []);
    return {
      id: 'saveio-confirm-restore',
      title: T.confirmRestore,
      info: () => [...(b?.savedAt ? [T.backupFrom(fmtDate(Date.parse(b.savedAt)))] : []), ...(lines.length ? lines : [`• ${T.emptyState}`]), '', T.willRestore, T.padHint],
      rows: () => [
        { label: T.cancel, ok: () => menu.pop() },
        {
          label: T.restoreYes,
          ok: () => {
            const r = restoreBackup(st(), { now: now(), version: ctx.VERSION });
            io.stats.restores.push({ ok: r.ok, error: r.error || null });
            if (!r.ok) return fail(r.error, r.detail);
            finish();
          },
        },
      ],
    };
  }
  // (exposed for the QA: a fixture's text goes the same way a picked file does)
  io.loadText = onText;

  const backup = readBackup(st());
  return [
    { label: T.export, value: '', desc: T.exportHint, ok: doExport },
    { label: T.import, value: '', desc: T.importHint, ok: doPick },
    { label: T.restore, value: backup ? T.backupAt(fmtDate(Date.parse(backup.savedAt))) : T.noBackup, disabled: !backup, hint: T.errors.noBackup, desc: T.restoreHint, ok: doRestore },
  ];
}

/** The title's page („Mentések”). */
export function savePage(ctx, menu) {
  return {
    id: 'saveio',
    title: T.title,
    sub: T.sub,
    info: () => (ctx.qa ? [T.qaPage] : []),
    rows: () => saveRows(ctx, menu),
  };
}
