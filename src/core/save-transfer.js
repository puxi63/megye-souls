// W-71: the save EXPORT / IMPORT / RESTORE (the user: "csináljuk meg a mentés és betöltés stb. is"). Pure logic over a
// Storage-like object (localStorage on the page, core/save.js createMemoryStorage in the node QA); no DOM here — the menu
// page is src/ui/save-page.js.
//
//   export    every KNOWN key of the game's namespace (isKnownKey: the save slots of every namespace with their `-bak`,
//             the settings) as its RAW stored string, under a header { game, kind, format, version, saveVersion,
//             exportedAt, summary [per key: area / stage / level / play time / saved at], keys { key: raw } }. Raw strings
//             make the round trip byte-identical: an exported file imported into an empty storage gives the same values.
//   import    parseImport(text) checks EVERYTHING before anything is written: our header, a format this build reads,
//             known keys only (a single unknown key rejects the file), each save decodes through the normal loader
//             (core/save.js decode: migrate → normalize → validate, so an OLDER export loads through the migrations; a
//             newer save version is refused), the settings parse. applyImport() then backs the CURRENT data up into
//             BACKUP_KEY, replaces the known keys with the file's (the current known keys missing from the file are
//             removed: the result is exactly the exported state) and reads every key back; any failed write restores
//             the previous state from memory.
//   restore   restoreBackup() puts the backup back — and stores the state it replaces as the new backup, so a second
//             restore undoes the first.
//   lock      after a successful apply the page must not write its old in-memory state over the new data before the
//             reload: lockWrites() sets globalThis.__kfsWriteLock, which core/save.js store.save() and core/settings.js
//             honour.
//
// The save format itself is unchanged (no version bump): the file carries the stored strings as they are.
import { decode, SAVE_NS } from './save.js';
import { SETTINGS_KEY } from './settings.js';
import { SAVE_VERSION } from '../progression/state.js';

export const EXPORT_GAME = 'kozepfold-souls';
export const EXPORT_KIND = 'save-export';
export const BACKUP_KIND = 'save-backup';
/** The export file's own format (raised only if the file layout changes; the records keep their own `v`). */
export const EXPORT_FORMAT = 1;
/** The in-storage backup of the state before the last import / restore. */
export const BACKUP_KEY = 'kozepfold-souls-backup-v1';
/** A file bigger than this is not ours (the whole localStorage of an origin is ~5 MB). */
export const MAX_FILE_BYTES = 6 * 1024 * 1024;

const PREFIX = 'kozepfold-souls-';
const NAMESPACES = [SAVE_NS.game, SAVE_NS.sandbox, SAVE_NS.shire, SAVE_NS.shireProto];
const esc = (s) => s.replace(/[-]/g, '\\-');
/** A save slot key: one of the fixed namespaces or a QA / chapter namespace (`kozepfold-souls-qa-<name>-save-v1`). */
const SAVE_KEY = new RegExp(`^(?:(${NAMESPACES.map(esc).join('|')})|(kozepfold\\-souls\\-qa\\-([a-z0-9-]{1,32})\\-save\\-v1))\\-(\\d{1,2})(\\-bak)?$`);

/** Is `k` one of the keys the game itself writes to localStorage (and so may be exported / imported)? */
export function isKnownKey(k) {
  return typeof k === 'string' && (k === SETTINGS_KEY || SAVE_KEY.test(k));
}

/** { kind: 'save' | 'settings', ns, slot, bak, qaName } of a known key, else null. */
export function keyInfo(k) {
  if (k === SETTINGS_KEY) return { kind: 'settings' };
  const m = typeof k === 'string' ? SAVE_KEY.exec(k) : null;
  if (!m) return null;
  return { kind: 'save', ns: m[1] || m[2], slot: +m[4], bak: !!m[5], qaName: m[3] || null };
}

const getItem = (st, k) => {
  try {
    return st.getItem(k);
  } catch {
    return null;
  }
};

/** Every known key stored now (sorted, so an export is stable). */
export function knownKeys(storage) {
  const out = [];
  let n = 0;
  try {
    n = storage.length;
  } catch {
    n = 0;
  }
  for (let i = 0; i < n; i++) {
    let k = null;
    try {
      k = storage.key(i);
    } catch {
      k = null;
    }
    if (k && k.startsWith(PREFIX) && isKnownKey(k)) out.push(k);
  }
  return out.sort();
}

/** The known keys with their raw strings: { key: raw }. */
export function snapshot(storage) {
  const keys = {};
  for (const k of knownKeys(storage)) {
    const v = getItem(storage, k);
    if (v !== null) keys[k] = v;
  }
  return keys;
}

/**
 * The summary line of one stored key (read only, on a copy): a save → { key, kind 'save', ns, slot, bak, area, campaign,
 * stage, fires, level, seconds, t, migratedFrom } or { key, kind 'save', error }; the settings → { key, kind 'settings' }.
 * Throws nothing.
 */
export function summarizeKey(key, raw) {
  const info = keyInfo(key);
  if (!info) return { key, kind: 'unknown' };
  if (info.kind === 'settings') return { key, kind: 'settings' };
  const base = { key, kind: 'save', ns: info.ns, slot: info.slot, bak: info.bak };
  try {
    const { state, from } = decode(raw);
    const shire = state.campaign === 'shire' || state.world?.area === 'shire';
    return {
      ...base,
      area: shire ? 'shire' : 'barrow-downs',
      campaign: state.campaign,
      stage: shire ? state.world?.shire?.stage || 'intro' : null,
      fires: Array.isArray(state.world?.litFires) ? state.world.litFires.length : 0,
      level: state.level,
      seconds: Math.round(state.stats?.playSeconds ?? 0),
      t: state.t ?? 0,
      migratedFrom: from !== SAVE_VERSION ? from : null,
    };
  } catch (e) {
    return { ...base, error: String(e.message || e), future: !!e.future };
  }
}

/** The export object of the given keys (default: the storage's known keys). o = { now (ms), version }. */
export function buildExport(storage, { now = Date.now(), version = '', keys = null } = {}) {
  const k = keys || snapshot(storage);
  return {
    game: EXPORT_GAME,
    title: 'Nyugathon pengéje',
    kind: EXPORT_KIND,
    format: EXPORT_FORMAT,
    version: String(version || ''),
    saveVersion: SAVE_VERSION,
    exportedAt: new Date(now).toISOString(),
    summary: Object.keys(k).map((key) => summarizeKey(key, k[key])),
    keys: k,
  };
}

/** The export file's text (pretty enough to read, the raw values unchanged inside their JSON strings). */
export const exportText = (obj) => `${JSON.stringify(obj, null, 1)}\n`;

const two = (n) => String(n).padStart(2, '0');
/** nyugathon-mentes-YYYY-MM-DD-HHMM.json (local time); `prefix` for the backup file. */
export function exportFileName(now = Date.now(), prefix = 'nyugathon-mentes') {
  const d = new Date(now);
  return `${prefix}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
}

/**
 * Checks an import file's text: { ok: true, data: { keys, summary, exportedAt, version } } or { ok: false, error, detail }.
 * `error` is a key of SAVE_IO_TEXT.errors (strings.hu.js). Nothing is written.
 */
export function parseImport(text, { kinds = [EXPORT_KIND, BACKUP_KIND] } = {}) {
  const fail = (error, detail = '') => ({ ok: false, error, detail });
  if (typeof text !== 'string' || !text.trim()) return fail('empty');
  if (text.length > MAX_FILE_BYTES) return fail('tooBig');
  let obj = null;
  try {
    obj = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return fail('notJson');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.game !== EXPORT_GAME || !kinds.includes(obj.kind)) return fail('notOurs');
  if (typeof obj.format !== 'number' || obj.format < 1) return fail('notOurs');
  if (obj.format > EXPORT_FORMAT) return fail('newerFile');
  const keys = obj.keys;
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return fail('notOurs');
  const names = Object.keys(keys);
  const unknown = names.filter((k) => !isKnownKey(k));
  if (unknown.length) return fail('unknownKey', unknown.slice(0, 3).join(', '));
  if (!names.some((k) => keyInfo(k).kind === 'save')) return fail('noSave');
  const summary = [];
  for (const k of names.sort()) {
    const raw = keys[k];
    if (typeof raw !== 'string') return fail('badSave', k);
    const info = keyInfo(k);
    if (info.kind === 'settings') {
      try {
        const s = JSON.parse(raw);
        if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('badSettings');
      } catch {
        return fail('badSettings');
      }
      summary.push({ key: k, kind: 'settings' });
      continue;
    }
    const sum = summarizeKey(k, raw);
    if (sum.error) {
      // (a broken `-bak` beside a good main record is how the store itself may leave a slot: it is carried as it is;
      // a broken MAIN record, or any record of a newer version, rejects the file)
      if (sum.future) return fail('newerSave', k);
      const mainKey = k.replace(/-bak$/, '');
      const mainOk = info.bak && typeof keys[mainKey] === 'string' && !summarizeKey(mainKey, keys[mainKey]).error;
      if (!mainOk) return fail('badSave', k);
    }
    summary.push(sum);
  }
  const ordered = {};
  for (const k of names) ordered[k] = keys[k];
  return { ok: true, data: { keys: ordered, summary, exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null, version: obj.version || '', kind: obj.kind } };
}

/** Writes exactly `keys` as the known-key state of the storage (removes the known keys not in it). Throws on a failure. */
function writeState(storage, keys) {
  for (const k of knownKeys(storage)) if (!(k in keys)) storage.removeItem(k);
  for (const [k, v] of Object.entries(keys)) storage.setItem(k, v);
  for (const [k, v] of Object.entries(keys)) if (getItem(storage, k) !== v) throw new Error(`read-back ${k}`);
}

/** Puts `keys` in place; on any failure the previous state `prev` comes back. Returns null or the error message. */
function replaceState(storage, keys, prev) {
  try {
    writeState(storage, keys);
    return null;
  } catch (e) {
    try {
      writeState(storage, prev);
    } catch {
      /* the best effort: the in-storage backup still holds it */
    }
    return String(e.message || e);
  }
}

/** The stored backup: { savedAt, keys, summary } or null (none / unreadable). */
export function readBackup(storage) {
  const raw = getItem(storage, BACKUP_KEY);
  if (raw === null) return null;
  const r = parseImport(raw, { kinds: [BACKUP_KIND] });
  if (!r.ok) return null;
  return { savedAt: r.data.exportedAt, keys: r.data.keys, summary: r.data.summary };
}

/** Writes the current state into BACKUP_KEY. Returns the backup object; throws when it cannot be stored. */
export function writeBackup(storage, { now = Date.now(), version = '' } = {}) {
  const cur = snapshot(storage);
  const obj = { ...buildExport(storage, { now, version, keys: cur }), kind: BACKUP_KIND };
  if (!Object.keys(cur).length) {
    // nothing stored yet: the backup is "an empty game" (restoring it clears the imported keys)
    obj.summary = [];
  }
  const text = JSON.stringify(obj);
  storage.setItem(BACKUP_KEY, text);
  if (getItem(storage, BACKUP_KEY) !== text) throw new Error('backup read-back');
  return obj;
}

/**
 * Applies a checked import (parseImport().data): backup → replace → read back. { ok, error?, backup? }. The backup is
 * written first; when that fails nothing else is touched.
 */
export function applyImport(storage, data, { now = Date.now(), version = '' } = {}) {
  const prev = snapshot(storage);
  let backup = null;
  try {
    backup = writeBackup(storage, { now, version });
  } catch (e) {
    return { ok: false, error: 'backupFailed', detail: String(e.message || e) };
  }
  const err = replaceState(storage, data.keys, prev);
  if (err) return { ok: false, error: 'writeFailed', detail: err };
  return { ok: true, backup };
}

/**
 * Restores the backup (the state before the last import / restore); the state it replaces becomes the new backup, so
 * a second restore undoes the first. { ok, error? }.
 */
export function restoreBackup(storage, { now = Date.now(), version = '' } = {}) {
  const b = readBackup(storage);
  if (!b) return { ok: false, error: 'noBackup' };
  const prev = snapshot(storage);
  const prevBackupRaw = getItem(storage, BACKUP_KEY);
  try {
    writeBackup(storage, { now, version });
  } catch (e) {
    return { ok: false, error: 'backupFailed', detail: String(e.message || e) };
  }
  const err = replaceState(storage, b.keys, prev);
  if (err) {
    try {
      storage.setItem(BACKUP_KEY, prevBackupRaw);
    } catch {
      /* keep what is there */
    }
    return { ok: false, error: 'writeFailed', detail: err };
  }
  return { ok: true };
}

/** Stops every further save / settings write of this page (until it reloads). */
export function lockWrites() {
  globalThis.__kfsWriteLock = true;
}
export const writesLocked = () => globalThis.__kfsWriteLock === true;
