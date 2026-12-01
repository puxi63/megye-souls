// Save slots (TERV 8.5, R9). localStorage, the game's own key namespace only; nothing else in the storage is read,
// written or removed (the user plays other games in the same browser).
//
//   keys      `kozepfold-souls-save-v1-<slot>` (slot 1–3) and the previous state `…-<slot>-bak`. The `v1` in the key is
//             the key namespace; the format version is the record's own `v` (now 2, src/progression/state.js), raised
//             only by a migration function (MIGRATIONS). Settings live apart (core/settings.js).
//   pages     the game writes the game namespace. The sandbox (`?sandbox=1`) writes its OWN namespace
//             `kozepfold-souls-sandbox-save-v1-*` — trying the rest menu there never touches the game's save. Bench and
//             QA pages (`?bench=`, `?qa=1`) never write the game or sandbox keys: in-memory storage, or with
//             `&savens=<name>` an isolated `kozepfold-souls-qa-<name>-save-v1-*` namespace (qa/save uses it).
//   writes    rotate: the stored record (only if it parses and validates) is copied to `-bak` first, then the new one
//             is written and read back. `{ rotate: false }` (the 60 s statistics save) keeps the `-bak`.
//   loads     main → (unreadable / invalid) `-bak` → a new game. A record of a FUTURE version is never overwritten:
//             the slot turns read-only (an older build must not destroy a newer save).
//   versions  only additive changes once the user plays (8.5): normalize() fills every missing field with its
//             default and keeps unknown fields untouched.
//
//   campaign  W-34a (TERV-2 14.1 W-34a): `campaign` 'barrow-downs' (every record before it: filled in by normalize) or
//             'shire' (newShireGame) — additive. The Shire campaign lives in its own key namespace (SAVE_NS.shire), so
//             a Barrow-downs slot is never overwritten by it (W-37's chapter select picks the namespace). The combat
//             block `combat` { throwStock, throwSel, throwOwned, arts, artLevels (W-34f) } (the throw slot's knives, the chosen
//             alternative arts) is filled with its defaults on any record; nothing older is changed.
//   roguelite W-34c (TERV-2b 1.2–1.5): a Shire record (campaign 'shire') gets the `roguelite` block
//             (src/progression/roguelite.js: tanulság, herbs, new materials, gates + perseverance, camp tiers,
//             per-lantern upgrades, mini-boss memory, shortcuts, first kills) — filled with its defaults by
//             normalize(), deep (a missing sub-field is added, a present one kept). A Barrow-downs record never gets
//             it. The pile (`world.drop`) may carry an optional `lives` (T-8 II). SAVE_NS.shireProto: the Shire
//             prototype's own slots (proto/shire), apart from the campaign's.
//   invocations W-34b (TERV-2 1.5, TERV-2b 3.9): a Shire record gets the `invocations` block (the ranger's
//             "fohászok": known levels, the 4 slots, the charges, masters, event items — src/progression/
//             invocations.js), filled by normalize() like the roguelite block. An older Shire record that carried the
//             staff spells (spellsKnown / equip.spells) is mapped ONCE (Elbereth → invElbereth, the fire →
//             invTorchFire, the light → invElvenLight, the song → the event item evBombadilSong, the lightning deleted
//             — equipped: +1 ősi kovácsmunka); the old fields stay untouched and readable. A Barrow-downs record never
//             gets the block (its spells keep working, frozen).
//   talents   W-34d (TERV-2b 2.3 / 2.6): a Shire record gets the talent fields (src/progression/talents.js):
//             `talents` [id], `talentRespecs` { tm2, tv5 }, `talentPointsBonus`, `talentAwards`, `talentRunes`,
//             `talentFreeRespec` — filled by normalize(); the old TERV-2 1.6 ids (P-1 … N-6) are mapped to the new
//             ones once, an unreachable node is refunded (+1 free full respec). A Barrow-downs record never gets them.
//   rings     W-55 (TERV-2 8.4 W-19c): a Shire record gets `equip.rings` [id | null, id | null] and `equip.ringSlots`
//             (0–2 open) — filled by normalize() (src/progression/equipment.js ensureRings); rings are owned in `owned`.
//             A Barrow-downs record never gets them.
//   the Shire Rider  W-25c / W-43b (TERV-2 6.6), all OPTIONAL and additive — never filled by normalize(), absent in an
//             older record (read with defaults): `world.shireRiderLife` (the Rider's life on the W-25 Rider's scale of
//             2000 — the M07 / ME-R4 Riders read it as theirs, the ferry boss as a share of his 1400; 420 of 1400 at the
//             ferry's withdrawal is stored as 600), `world.shireRiderRetreated` (the Rider's one W-25c withdrawal is used —
//             set by the M07 Rider or the ferry), `world.shireRiderDefeated` (for good); the ferry's own outcome
//             `world.shire.ferry.fate` ('retreated' | 'defeated') + `retreatLife`, `back`, `reward1`, `reward2`,
//             `cloak` [x, y, h, yaw]; the key items `items.ferryLantern`, `items.riderHilt`. The rules:
//             src/areas/shire/ferry-data.js ("W-43b: the save"; the W-40f flag world.shire.crossing.freed still read).
//
//   const store = createSaveStore(saveOptionsFor(ctx));
//   const { state, from, migratedFrom } = store.load(1);   store.save(state);
import { TORCH } from '../data/items.js';
import { STEALTH_START } from '../data/skills/stealth.js';
import { ATTR_IDS, HANDS, START_ATTRS } from '../data/progression.js';
import { newGame, SAVE_VERSION, syncTorch } from '../progression/state.js';
import { THROW_ORDER, THROW_STOCK } from '../data/skills/thrown.js';
import { rogueliteDefaults } from '../progression/roguelite.js';
import { invocationDefaults, migrateInvocations } from '../progression/invocations.js';
import { migrateTalents, talentDefaults } from '../progression/talents.js';
import { ensureRings } from '../progression/equipment.js';

export const SAVE_NS = Object.freeze({
  game: 'kozepfold-souls-save-v1',
  sandbox: 'kozepfold-souls-sandbox-save-v1',
  qa: (name) => `kozepfold-souls-qa-${name}-save-v1`,
  shire: 'kozepfold-souls-shire-save-v1', // W-34a: the Shire campaign's slots
  shireProto: 'kozepfold-souls-shire-proto-save-v1', // W-34c: the Shire prototype's slots (proto/shire)
});

/** W-34a: the campaigns (`campaign` of a record) — the old records are the Barrow-downs slice. */
export const CAMPAIGNS = Object.freeze({ barrow: 'barrow-downs', shire: 'shire' });

/** W-34a: the combat block of a record (the throw slot, the chosen alternative arts) — its defaults. */
export function combatDefaults() {
  const throwStock = {};
  for (const id of THROW_ORDER) throwStock[id] = THROW_STOCK[id].max;
  // (W-34f: `artLevels` { art key: 1…3 } — the arts' levels, TERV-2b 3.2; additive, empty = every art at I)
  // (W-34g: `artMasters` { smith: true } — the master the arts' III needs, TERV-2b 3.1; additive)
  // (W-34h: the stealth slot — `stealthOwned` the known arts, `stealthSlot` the one in the slot, `stealthLevels`
  // { id: 1…3 } — TERV-2b 3.7 / 3.1; additive)
  return { throwStock, throwSel: THROW_ORDER[0], throwOwned: THROW_ORDER.slice(), arts: {}, artLevels: {}, artMasters: {}, stealthOwned: STEALTH_START.slice(), stealthSlot: STEALTH_START[0], stealthLevels: {} };
}

/** W-34a: a new Shire campaign (TERV-2: the ranger at Bag End; the Shire's own start comes with W-38 / W-40). */
export function newShireGame(o = {}) {
  const s = newGame({ ...o, area: 'shire' });
  s.campaign = CAMPAIGNS.shire;
  s.combat = combatDefaults();
  s.roguelite = rogueliteDefaults(); // W-34c
  s.invocations = invocationDefaults(); // W-34b
  Object.assign(s, talentDefaults()); // W-34d
  ensureRings(s); // W-55: equip.rings [null, null], equip.ringSlots 0
  return s;
}
export const SLOTS = Object.freeze([1, 2, 3]);
const NS_NAME = /^[a-z0-9-]{1,32}$/;

export const keyOf = (ns, slot) => `${ns}-${slot}`;
export const bakKeyOf = (ns, slot) => `${ns}-${slot}-bak`;

/** A Storage-like object in memory (bench / QA pages without their own namespace, node tests). */
export function createMemoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    dump: () => Object.fromEntries(m),
  };
}

/**
 * Where a page saves (R9): { ns, persist, reason }. `persist: false` → in-memory storage.
 * o = { mode: 'game' | 'sandbox' | 'bench', qa, params (URLSearchParams) }.
 */
export function saveTarget({ mode, qa = false, params = null }) {
  if (mode === 'bench') return { ns: SAVE_NS.qa('bench'), persist: false, reason: 'bench: no save' };
  if (qa) {
    const n = params?.get?.('savens');
    if (n && NS_NAME.test(n)) return { ns: SAVE_NS.qa(n), persist: true, reason: 'qa: isolated namespace' };
    return { ns: SAVE_NS.qa('memory'), persist: false, reason: 'qa: no save' };
  }
  if (mode === 'sandbox') return { ns: SAVE_NS.sandbox, persist: true, reason: 'sandbox namespace' };
  return { ns: SAVE_NS.game, persist: true, reason: 'game' };
}

/** The store options of a page (ctx of main.js). */
export function saveOptionsFor(ctx) {
  const t = saveTarget({ mode: ctx.mode, qa: !!ctx.qa, params: ctx.params });
  let storage = null;
  if (t.persist) {
    try {
      storage = globalThis.localStorage || null;
    } catch {
      storage = null;
    }
  }
  return { ns: t.ns, storage: storage || createMemoryStorage(), persist: !!storage, reason: t.reason, qa: !!ctx.qa || ctx.mode === 'bench' };
}

// ------------------------------------------------------------------------------------------------- format

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** Missing fields get the default's value (deep, objects only); present fields and unknown fields stay. */
function fillDefaults(dst, def) {
  for (const k of Object.keys(def)) {
    if (!(k in dst) || dst[k] === undefined) dst[k] = JSON.parse(JSON.stringify(def[k]));
    else if (isObj(dst[k]) && isObj(def[k])) fillDefaults(dst[k], def[k]);
  }
  return dst;
}

const pad = (a, n) => {
  const out = Array.isArray(a) ? a.slice(0, Math.max(n, a.length)) : [];
  while (out.length < n) out.push(null);
  return out;
};

/** Migrations: MIGRATIONS[v](record) → the record of version v + 1. */
export const MIGRATIONS = Object.freeze({
  /**
   * v1 (TERV 8.5 as written) → v2 (W-19): three right / left slots with an active index, the quick-item slots, the
   * spell slots (K-18), Bölcsesség (K-18), the torch state (K-23), the visited fires, the kill counts, the torch fuel,
   * the lost / gained xp statistics. Nothing of v1 is dropped.
   */
  1(r) {
    const kind = r.hero?.kind || 'ranger';
    r.attrs = { ...(r.attrs || {}) };
    if (typeof r.attrs.wis !== 'number') r.attrs.wis = (START_ATTRS[kind] || START_ATTRS.ranger).wis;
    const e = (r.equip = { ...(r.equip || {}) });
    e.right = pad(e.right, HANDS.slots);
    e.left = pad(e.left, HANDS.slots);
    if (typeof e.rightIdx !== 'number') e.rightIdx = 0;
    if (typeof e.leftIdx !== 'number') e.leftIdx = 0;
    if (!Array.isArray(e.quick)) e.quick = ['flask', (r.items?.athelas ?? 0) > 0 ? 'athelas' : null, null, null];
    if (r.world) {
      if (!Array.isArray(r.world.visitedFires)) r.world.visitedFires = (r.world.litFires || []).slice();
    }
    r.v = 2;
    return r;
  },
});

/** Brings a parsed record to SAVE_VERSION. Throws on a missing / future version. */
export function migrate(rec) {
  if (!isObj(rec) || typeof rec.v !== 'number') throw new Error('save: no version');
  if (rec.v > SAVE_VERSION) {
    const e = new Error(`save: version ${rec.v} is newer than this build (${SAVE_VERSION})`);
    e.future = true;
    throw e;
  }
  const from = rec.v;
  let r = rec;
  while (r.v < SAVE_VERSION) {
    const m = MIGRATIONS[r.v];
    if (!m) throw new Error(`save: no migration from v${r.v}`);
    r = m(r);
  }
  return { record: r, from };
}

/** Fills every missing field (additive rule) and keeps the derived torch state in step. */
export function normalize(rec) {
  const kind = rec.hero?.kind || 'ranger';
  const def = newGame({ kind, slot: rec.slot ?? 1, now: rec.t ?? 0 });
  fillDefaults(rec, def);
  const e = rec.equip;
  e.right = pad(e.right, HANDS.slots);
  e.left = pad(e.left, HANDS.slots);
  e.quick = pad(e.quick, 4);
  e.spells = pad(e.spells, 3);
  if (!(e.rightIdx >= 0 && e.rightIdx < HANDS.slots)) e.rightIdx = 0;
  if (!(e.leftIdx >= 0 && e.leftIdx < HANDS.slots)) e.leftIdx = 0;
  if (!(e.quickIdx >= 0 && e.quickIdx < e.quick.length)) e.quickIdx = 0;
  if (typeof rec.world.torchFuel !== 'number') rec.world.torchFuel = TORCH.fuelS;
  // W-34a (additive): the campaign (a record without one is the Barrow-downs slice) and the combat block
  if (typeof rec.campaign !== 'string') rec.campaign = CAMPAIGNS.barrow;
  if (!isObj(rec.combat)) rec.combat = combatDefaults();
  else fillDefaults(rec.combat, combatDefaults());
  // W-34c (additive): the roguelite block of a Shire record
  if (rec.campaign === CAMPAIGNS.shire) {
    if (!isObj(rec.roguelite)) rec.roguelite = rogueliteDefaults();
    else fillDefaults(rec.roguelite, rogueliteDefaults());
    migrateTalents(rec); // W-34d (additive; the old 18 ids mapped once) — before the charges (their talent bonus)
    migrateInvocations(rec); // W-34b (additive; the old spell fields mapped once)
    ensureRings(rec); // W-55 (additive: the two ring slots; an owned ring opens the first)
  }
  syncTorch(rec);
  return rec;
}

/** Type checks of the fields the game relies on: [] when valid. */
export function validate(r) {
  const err = [];
  const num = (v, path) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) err.push(`${path}: not a number`);
  };
  if (!isObj(r)) return ['record: not an object'];
  num(r.v, 'v');
  num(r.level, 'level');
  num(r.xp, 'xp');
  num(r.treasure, 'treasure');
  if (!isObj(r.attrs)) err.push('attrs: missing');
  else for (const k of ATTR_IDS) if (k in r.attrs) num(r.attrs[k], `attrs.${k}`);
  if (!isObj(r.equip)) err.push('equip: missing');
  if (!Array.isArray(r.owned)) err.push('owned: not a list');
  if (!isObj(r.items)) err.push('items: missing');
  if (!isObj(r.world)) err.push('world: missing');
  else {
    const d = r.world.drop;
    if (d !== null && d !== undefined) {
      if (!isObj(d)) err.push('world.drop: not an object');
      else for (const k of ['x', 'y', 'h', 'xp']) num(d[k], `world.drop.${k}`);
    }
  }
  if (r.xp < 0) err.push('xp: negative');
  return err;
}

/** Parses, migrates, normalises and validates a stored string: { state, from } or throws. */
export function decode(text) {
  const raw = JSON.parse(text);
  const { record, from } = migrate(raw);
  const state = normalize(record);
  const err = validate(state);
  if (err.length) throw new Error(`save: invalid (${err.join('; ')})`);
  return { state, from };
}

// ------------------------------------------------------------------------------------------------- the store

/**
 * o = { ns, storage, persist, now }. A store writes only `ns` keys. Returns { ns, persist, load(slot), save(state,
 * { rotate }), peek(slot), readOnly(slot), stats }.
 */
export function createSaveStore({ ns = SAVE_NS.game, storage = createMemoryStorage(), persist = true, now = () => Date.now(), qa = false } = {}) {
  if (qa && (ns === SAVE_NS.game || ns === SAVE_NS.sandbox)) throw new Error('save: a QA / bench page may not use the game or sandbox namespace (R9)');
  const ro = new Set();
  const stats = { writes: 0, bakWrites: 0, loads: 0, errors: [] };
  const get = (k) => {
    try {
      return storage.getItem(k);
    } catch {
      return null;
    }
  };
  const store = {
    ns,
    persist,
    storage,
    stats,
    key: (slot) => keyOf(ns, slot),
    bakKey: (slot) => bakKeyOf(ns, slot),
    readOnly: (slot) => ro.has(slot),
    /** Is there anything stored in a slot? { main, bak } (raw presence). */
    peek(slot) {
      return { main: get(keyOf(ns, slot)) !== null, bak: get(bakKeyOf(ns, slot)) !== null };
    },
    /**
     * Loads a slot: { state, from: 'main' | 'bak' | 'new', migratedFrom, errors }. `fresh` makes the new game when
     * nothing usable is stored.
     */
    load(slot = 1, fresh = {}) {
      stats.loads++;
      const errors = [];
      for (const [which, k] of [['main', keyOf(ns, slot)], ['bak', bakKeyOf(ns, slot)]]) {
        const text = get(k);
        if (text === null) continue;
        try {
          const { state, from } = decode(text);
          state.slot = slot;
          return { state, from: which, migratedFrom: from !== SAVE_VERSION ? from : null, errors };
        } catch (e) {
          errors.push(`${which}: ${e.message}`);
          if (e.future) {
            ro.add(slot);
            break;
          }
        }
      }
      stats.errors.push(...errors);
      // (W-34c: `fresh.campaign === 'shire'` makes a new Shire campaign — the roguelite block included)
      const neu = fresh.campaign === CAMPAIGNS.shire ? newShireGame({ ...fresh, slot, now: now() }) : newGame({ ...fresh, slot, now: now() });
      return { state: neu, from: 'new', migratedFrom: null, errors };
    },
    /** Writes the state (rotating the previous valid record into `-bak` unless rotate is false). */
    save(state, { rotate = true } = {}) {
      const slot = state.slot ?? 1;
      if (ro.has(slot)) return false;
      if (globalThis.__kfsWriteLock === true) return false; // W-71: an import / restore was applied, the page reloads
      const k = keyOf(ns, slot);
      state.v = SAVE_VERSION;
      state.t = now();
      const text = JSON.stringify(state);
      try {
        if (rotate) {
          const prev = get(k);
          if (prev !== null && prev !== text) {
            let good = false;
            try {
              decode(prev);
              good = true;
            } catch {
              good = false; // a broken record never replaces a good backup
            }
            if (good) {
              storage.setItem(bakKeyOf(ns, slot), prev);
              stats.bakWrites++;
            }
          }
        }
        storage.setItem(k, text);
        stats.writes++;
        return get(k) === text;
      } catch (e) {
        stats.errors.push(`write: ${e.message}`);
        console.warn('save: not written', e);
        return false;
      }
    },
  };
  return store;
}
