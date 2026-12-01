// W-34b (TERV-2 1.5, TERV-2b 3.1 / 3.5 / 3.9): the save block of the invocations ("fohászok") — a Shire record's
// `invocations`, its defaults, the migration from the old spell fields, learning / upgrading with tanulság, the four
// slots, the charges, and binding it all to the hero's fighter. Pure: no DOM, no three (node tests run it).
//
//   state.invocations = {
//     known    { id: level }  0 = the source was reached, not opened yet ("tanulható"); 1–3 = I–III. Missing = unknown.
//     slots    [id | null] × 4 (only opened ones) · sel  the selected slot
//     charges  { id: left } (refilled at a rest / a faint at the lantern; kept in the save between sessions)
//     masters  { elrond: true } (III needs the master: TERV-2b 3.1) · events  { evBombadilSong: 1 } (event items)
//     migratedFrom  null | 'spells' (an old Shire record's spell fields were mapped once; the old fields stay as
//              they were — readable, TERV-2 1.5)
//   }
//   invocationDefaults()                  a new Shire campaign: the torch fire and athelas at I, in slots 1–2
//   migrateInvocations(rec)               normalize(): fills the block (additive), maps the old spell ids once
//   invInfo(state, id)                    { known, level, next, cost, ok, reason: 'unknown' | 'max' | 'master' | 'lore' }
//   learnInvocation(state, id)            spends the tanulság of the next step (→ I, → II, → III)
//   grantSource(state, id)                the area / NPC (Gildor, Elrond): level 0 ("learnable") if unknown
//   equipInvocation(state, i, id | null)  a slot (moves it if it sat in another)
//   bindInvocations(f, state, { refill }) the hero's fighter.inv (the combat reads it; the charges write back to the save)
//   refillInvocations(state, f)           at a rest: every charge full
//   grantAll(state, level)                the prototype's `&inv=all` (QA / test): every invocation at `level`, slots full
import { INV_ALL, INV_IDS, INV_MASTER, INV_SLOTS, INV_SOURCES, INVOCATIONS, LIGHTNING_COMPENSATION, LORE_COST, SPELL_TO_INV, chargesOf } from '../data/invocations.js';
import { chargeBonus } from './modifiers.js';
import { talentMods } from './talents.js';

/** W-34d: the charges of an invocation at a level for this record (+ the talents: NY-04 / NY-08 / GY-04 / NY-11). */
export const chargeMax = (s, id, level) => chargesOf(id, level) + chargeBonus(talentMods(s), id);

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** The block of a new Shire campaign. */
export function invocationDefaults() {
  const known = {};
  const charges = {};
  for (const id of INV_ALL) {
    if (INVOCATIONS[id] && sourceKind(id) === 'start') {
      known[id] = 1;
      charges[id] = chargesOf(id, 1);
    }
  }
  return { known, slots: ['invTorchFire', 'invAthelas', null, null], sel: 0, charges, masters: {}, events: {}, migratedFrom: null };
}
const sourceKind = (id) => INV_SOURCES[id]?.kind || 'npc';

/** The block of a record (null for a non-Shire record). */
export const invOf = (s) => (s && isObj(s.invocations) ? s.invocations : null);

/**
 * normalize() of a Shire record (src/core/save.js): the block filled with its defaults (a missing sub-field added, a
 * present one kept, unknown fields kept), the slots padded to 4 and cleaned, and — ONCE — the old spell fields mapped
 * (spellsKnown / equip.spells; the code ids of src/data/spells.js): Elbereth → invElbereth, the fire → invTorchFire,
 * the light → invElvenLight (known at I), the song → the event item, the lightning deleted (equipped: +1 ősi
 * kovácsmunka). The old fields stay untouched. Returns the record.
 */
export function migrateInvocations(rec) {
  const fresh = !isObj(rec.invocations);
  const b = fresh ? invocationDefaults() : rec.invocations;
  const def = invocationDefaults();
  for (const k of Object.keys(def)) if (!(k in b) || b[k] === undefined) b[k] = JSON.parse(JSON.stringify(def[k]));
  for (const k of ['known', 'charges', 'masters', 'events']) if (!isObj(b[k])) b[k] = {};
  const slots = Array.isArray(b.slots) ? b.slots.slice(0, INV_SLOTS) : [];
  while (slots.length < INV_SLOTS) slots.push(null);
  b.slots = slots.map((id) => (id && INVOCATIONS[id] ? id : null));
  if (!(b.sel >= 0 && b.sel < INV_SLOTS)) b.sel = 0;
  rec.invocations = b;
  // W-34g: an invocation known from the start that the record predates (the watch fire) — added at I (additive)
  if (!fresh) {
    for (const id of INV_ALL) {
      if (sourceKind(id) === 'start' && !(id in b.known)) {
        b.known[id] = 1;
        b.charges[id] = chargesOf(id, 1);
      }
    }
  }
  if (fresh || b.migratedFrom == null) {
    const known = Array.isArray(rec.spellsKnown) ? rec.spellsKnown : [];
    const equipped = Array.isArray(rec.equip?.spells) ? rec.equip.spells.filter(Boolean) : [];
    if (known.length || equipped.length) {
      for (const sid of new Set([...known, ...equipped])) {
        if (!(sid in SPELL_TO_INV)) continue;
        const to = SPELL_TO_INV[sid];
        if (to === null) continue; // the lightning: deleted
        if (EVENT(to)) {
          b.events[to] = Math.max(1, b.events[to] || 0);
          continue;
        }
        if (!(b.known[to] >= 1)) b.known[to] = 1;
        if (b.charges[to] == null) b.charges[to] = chargesOf(to, b.known[to]);
      }
      // the equipped ones keep their order in the first free slots
      for (const sid of equipped) {
        const to = SPELL_TO_INV[sid];
        if (!to || EVENT(to) || b.slots.includes(to)) continue;
        const k = b.slots.indexOf(null);
        if (k >= 0) b.slots[k] = to;
      }
      if (equipped.includes('staff-lightning')) {
        rec.items = isObj(rec.items) ? rec.items : {};
        rec.items[LIGHTNING_COMPENSATION.item] = (rec.items[LIGHTNING_COMPENSATION.item] || 0) + LIGHTNING_COMPENSATION.n;
      }
      b.migratedFrom = 'spells';
    } else if (!fresh) b.migratedFrom = b.migratedFrom ?? null;
  }
  // charges: never above the max of the level, an opened one without a count starts full
  for (const id of INV_ALL) {
    const lv = b.known[id] | 0;
    if (lv >= 1) {
      const max = chargeMax(rec, id, lv);
      if (typeof b.charges[id] !== 'number' || !Number.isFinite(b.charges[id])) b.charges[id] = max;
      b.charges[id] = Math.max(0, Math.min(max, b.charges[id]));
    }
  }
  // a slot holding an unopened one is emptied
  b.slots = b.slots.map((id) => (id && b.known[id] >= 1 ? id : null));
  return rec;
}
const EVENT = (id) => typeof id === 'string' && id.startsWith('ev');

/** The lore (tanulság) of a record (the roguelite block, W-34c). */
const loreOf = (s) => (isObj(s.roguelite) ? s.roguelite.lore | 0 : 0);

/**
 * The state of one invocation for the menu: { id, known (bool: source reached), level (0–3), next (the level a buy
 * gives, or null at III), cost (tanulság), ok, reason }.
 */
export function invInfo(s, id) {
  const b = invOf(s);
  if (!b || !INVOCATIONS[id]) return { id, known: false, level: 0, next: null, cost: 0, ok: false, reason: 'unknown' };
  const has = id in b.known;
  const level = has ? b.known[id] | 0 : 0;
  if (!has) return { id, known: false, level: 0, next: 1, cost: LORE_COST[0], ok: false, reason: 'unknown' };
  if (level >= 3) return { id, known: true, level, next: null, cost: 0, ok: false, reason: 'max' };
  const cost = LORE_COST[level];
  if (level === 2 && !b.masters[INV_MASTER]) return { id, known: true, level, next: 3, cost, ok: false, reason: 'master' };
  if (loreOf(s) < cost) return { id, known: true, level, next: level + 1, cost, ok: false, reason: 'lore' };
  return { id, known: true, level, next: level + 1, cost, ok: true, reason: null };
}

/** Opens / raises an invocation (spends its tanulság). { ok, level, cost, reason }. The new level's charges are full. */
export function learnInvocation(s, id) {
  const i = invInfo(s, id);
  if (!i.ok) return { ok: false, reason: i.reason, level: i.level, cost: i.cost };
  const b = invOf(s);
  s.roguelite.lore -= i.cost;
  b.known[id] = i.next;
  b.charges[id] = chargeMax(s, id, i.next);
  // the first opened one goes into the first free slot
  if (i.next === 1 && !b.slots.includes(id)) {
    const k = b.slots.indexOf(null);
    if (k >= 0) b.slots[k] = id;
  }
  return { ok: true, level: i.next, cost: i.cost, reason: null };
}

/** The area / an NPC reached the source (Gildor: invElbereth; Elrond: invElvenLight + the master). True if new. */
export function grantSource(s, id, { master = false } = {}) {
  const b = invOf(s);
  if (!b || !INVOCATIONS[id]) return false;
  if (master) b.masters[INV_MASTER] = true;
  if (id in b.known) return false;
  b.known[id] = 0;
  return true;
}

/** A slot (i 0–3): an opened invocation or null; an id already in another slot moves. { ok, reason }. */
export function equipInvocation(s, i, id) {
  const b = invOf(s);
  if (!b) return { ok: false, reason: 'campaign' };
  if (!(i >= 0 && i < INV_SLOTS)) return { ok: false, reason: 'slot' };
  if (id !== null && !(b.known[id] >= 1)) return { ok: false, reason: 'unknown' };
  if (id !== null) {
    const k = b.slots.indexOf(id);
    if (k >= 0) b.slots[k] = null;
  }
  b.slots[i] = id;
  if (!b.slots[b.sel]) b.sel = Math.max(0, b.slots.findIndex(Boolean));
  return { ok: true };
}

/** Every opened invocation's charges full (a rest; a faint wakes at the lantern too). */
export function refillInvocations(s, f = null) {
  const b = invOf(s);
  if (!b) return;
  for (const id of INV_ALL) if (b.known[id] >= 1) b.charges[id] = chargeMax(s, id, b.known[id]);
  if (f) f.defianceUsed = false; // W-34g (NY-15): the "dac" once per rest
  if (f && f.inv) syncFighter(f, b);
}

/**
 * The prototype's `&inv=all` (QA / test): every invocation opened at `level`, the master, the four slots — the W-34b
 * four by default, `slots` another list (W-34g: `&inv=all2` → the invocations II).
 */
export function grantAll(s, level = 1, { slots = INV_IDS } = {}) {
  const b = invOf(s);
  if (!b) return;
  const lv = Math.max(1, Math.min(3, level | 0 || 1));
  for (const id of INV_ALL) {
    b.known[id] = Math.max(b.known[id] | 0, lv);
    b.charges[id] = chargeMax(s, id, b.known[id]);
  }
  if (lv >= 3) b.masters[INV_MASTER] = true;
  b.slots = slots.slice(0, INV_SLOTS);
  while (b.slots.length < INV_SLOTS) b.slots.push(null);
}

function syncFighter(f, b) {
  const inv = f.inv;
  for (let i = 0; i < INV_SLOTS; i++) inv.slots[i] = b.slots[i] || null;
  for (const k of Object.keys(inv.level)) delete inv.level[k];
  for (const k of Object.keys(inv.charges)) delete inv.charges[k];
  for (const id of INV_ALL) {
    if (b.known[id] >= 1) {
      inv.level[id] = b.known[id];
      inv.charges[id] = b.charges[id] ?? chargesOf(id, b.known[id]);
    }
  }
  inv.idx = inv.slots[b.sel] ? b.sel : Math.max(0, inv.slots.findIndex(Boolean));
}

/**
 * The hero's `fighter.inv` from the save (src/combat/spells.js reads it): { slots, idx, level, charges, store }. The
 * combat writes the charges back into `store` (the save block) at each cast. `refill`: every charge full first.
 */
export function bindInvocations(f, s, { refill = false } = {}) {
  const b = invOf(s);
  if (!b) {
    f.inv = null;
    return null;
  }
  if (refill) {
    refillInvocations(s);
    f.defianceUsed = false; // W-34g (NY-15)
  }
  if (!f.inv) f.inv = { slots: [null, null, null, null], idx: 0, level: {}, charges: {}, store: b };
  f.inv.store = b;
  syncFighter(f, b);
  return f.inv;
}
