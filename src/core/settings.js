// Player settings, kept in localStorage under their own key (TERV 8.5: `kozepfold-souls-settings-v1`, separate from
// the save slots). Settings are grouped in sections; every system defines its own section with defaults, so no later
// work item has to edit this file:
//
//   const audio = settings.define('audio', { master: 1, music: 0.6 });   // stored values merged over the defaults
//   audio.master;                     // read directly (a plain object)
//   settings.set('audio', 'master', 0.5);   // writes, notifies onChange listeners, saves (debounced)
//
// Bench and QA pages never write (persist: false); they still read seeded values (tools/lib.mjs seedStorage).
// Only additive changes once the user plays: a new field gets a default, nothing is renamed or removed.

export const SETTINGS_KEY = 'kozepfold-souls-settings-v1';

/** The core section: what W-01 itself needs. Quality ids are defined by src/data/quality.js (W-09). */
export const CORE_DEFAULTS = Object.freeze({
  quality: 'medium',
  debug: false, // the debug line outside the title screen (also ?debug=1)
  shake: 0.7, // camera shake + FOV punch strength (D-39)
  rumble: true,
  damageNumbers: true,
  slowmo: true, // W-10c's slow motion on the deciding kill (combat/hit.js reads it; W-21e: the settings toggle)
});

export function createSettings({ persist = true, storage = globalThis.localStorage } = {}) {
  let stored = {};
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (e) {
    console.warn('settings: unreadable, using defaults', e);
    stored = {};
  }
  const sections = {};
  const listeners = [];
  let timer = 0;

  function save() {
    if (!persist || !storage) return;
    if (globalThis.__kfsWriteLock === true) return; // W-71: an import / restore was applied, the page reloads
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify({ ...stored, ...sections, v: 1 }));
    } catch (e) {
      console.warn('settings: not saved', e);
    }
  }

  const api = {
    persist,
    /** Defines (or returns) a section: the defaults with the stored values of known keys over them. */
    define(name, defaults) {
      if (sections[name]) {
        // (a key new to the section takes its stored value too — W-63: a second define of `map` with more keys)
        const st = stored[name] && typeof stored[name] === 'object' ? stored[name] : {};
        for (const k of Object.keys(defaults)) if (!(k in sections[name])) sections[name][k] = k in st && typeof st[k] === typeof defaults[k] ? st[k] : defaults[k];
        return sections[name];
      }
      const from = stored[name] && typeof stored[name] === 'object' ? stored[name] : {};
      const s = { ...defaults };
      for (const k of Object.keys(defaults)) if (k in from && typeof from[k] === typeof defaults[k]) s[k] = from[k];
      sections[name] = s;
      return s;
    },
    get(name) {
      return sections[name];
    },
    set(name, key, value) {
      const s = sections[name];
      if (!s) throw new Error(`settings: unknown section ${name}`);
      if (s[key] === value) return;
      s[key] = value;
      for (const f of listeners) f(name, key, value);
      clearTimeout(timer);
      timer = setTimeout(save, 300);
    },
    /** fn(section, key, value) on every change. */
    onChange(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },
    flush() {
      clearTimeout(timer);
      save();
    },
  };
  api.core = api.define('core', CORE_DEFAULTS);
  return api;
}
