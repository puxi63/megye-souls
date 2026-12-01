// W-55 (TERV-2 8.3 / 8.4, TERV-2b 5.2 / 5.3 — W-19c): the ring slots, the armour sets and the worn gear's modifier
// sources. Pure rules on a save record (no DOM, no three).
//
//   Save (additive, a Shire record only — a Barrow-downs record never gets it):
//     equip.rings      [id | null, id | null]   the two ring slots
//     equip.ringSlots  0 | 1 | 2                how many are open: the 1st opens with the first ring picked up (the
//                                               Shire), the 2nd at Elrond's first talk (TERV-2 8.1 [értelmezés])
//     rings are owned like any gear: their ids sit in `owned`.
//   gearSources(s)   → the worn gear's modifier sources ('ring:…', 'piece:…', 'set:<id>:<tier>'), folded into the
//                      talents' registry by talents.js talentMods (so `fighter.mods` carries them; no new readers per
//                      frame)
//   setsOf(s)        → the sets with at least one worn piece: [{ id, hu, worn, of, tier, next }]
//   equipRing(s, i, id) · swapRings(s) · openRingSlot(s, n) · giveRing(s, id) · grantGearDebug(s, spec)
import { ARMOUR } from '../data/armour.js';
import { ARMOUR_SETS, RING_SLOTS, RINGS, SET_IDS, SET_OF } from '../data/rings.js';

const ARMOUR_SLOT_IDS = ['body', 'head', 'cloak'];

/** Does the record carry the ring slots (a Shire record)? */
export const hasRings = (s) => !!s && s.campaign === 'shire';

/** Fills the ring fields of a Shire record (additive; a present value is kept, a bad one repaired). */
export function ensureRings(s) {
  if (!hasRings(s)) return s;
  const e = s.equip || (s.equip = {});
  const r = Array.isArray(e.rings) ? e.rings.slice(0, RING_SLOTS) : [];
  while (r.length < RING_SLOTS) r.push(null);
  for (let i = 0; i < r.length; i++) if (r[i] !== null && (!RINGS[r[i]] || !s.owned?.includes(r[i]) || r.indexOf(r[i]) !== i)) r[i] = null;
  e.rings = r;
  const n = Number.isFinite(e.ringSlots) ? Math.max(0, Math.min(RING_SLOTS, e.ringSlots | 0)) : 0;
  // an older record that owns a ring already: its first slot is open
  e.ringSlots = Math.max(n, (s.owned || []).some((id) => RINGS[id]) ? 1 : 0);
  return s;
}

/** The ring ids worn in the open slots. */
export function wornRings(s) {
  if (!hasRings(s) || !Array.isArray(s.equip?.rings)) return [];
  const n = s.equip.ringSlots | 0;
  return s.equip.rings.slice(0, n).filter((id) => id && RINGS[id]);
}

/** The armour sets with at least one worn piece: [{ id, hu, worn: [ids], of, tier (0 / 2 / 3), next }]. */
export function setsOf(s) {
  const worn = ARMOUR_SLOT_IDS.map((sl) => s?.equip?.[sl]).filter((id) => id && ARMOUR[id]);
  const out = [];
  for (const id of SET_IDS) {
    const set = ARMOUR_SETS[id];
    const w = set.pieces.filter((p) => worn.includes(p));
    if (!w.length) continue;
    const tiers = Object.keys(set.bonus).map(Number).sort((a, b) => a - b);
    const tier = tiers.filter((t) => w.length >= t).pop() || 0;
    const next = tiers.find((t) => t > w.length) || null;
    out.push({ id, hu: set.hu, worn: w, of: set.pieces.length, tier, next, tiers });
  }
  return out;
}

/** The worn gear's modifier sources (sorted; [] for a record without the Shire's gear rules). */
export function gearSources(s) {
  if (!hasRings(s)) return [];
  const out = [];
  for (const sl of ARMOUR_SLOT_IDS) {
    const a = ARMOUR[s.equip?.[sl]];
    if (a && a.fx) out.push(`piece:${a.id}`);
  }
  for (const id of wornRings(s)) out.push(`ring:${id}`);
  for (const st of setsOf(s)) for (const t of st.tiers) if (st.worn.length >= t) out.push(`set:${st.id}:${t}`);
  return out.sort();
}

/** The set an armour id belongs to (data/rings.js), or null. */
export const setOfPiece = (id) => (SET_OF[id] ? ARMOUR_SETS[SET_OF[id]] : null);

/** Puts an owned ring into an open slot (null empties it). The same ring cannot be in two slots: it moves. */
export function equipRing(s, i, id) {
  ensureRings(s);
  if (!hasRings(s)) return { ok: false, reason: 'campaign' };
  if (!(i >= 0 && i < RING_SLOTS)) return { ok: false, reason: 'slot' };
  if (i >= (s.equip.ringSlots | 0)) return { ok: false, reason: 'locked' };
  if (id !== null) {
    if (!RINGS[id] || !s.owned.includes(id)) return { ok: false, reason: 'ring' };
    const k = s.equip.rings.indexOf(id);
    if (k >= 0 && k !== i) s.equip.rings[k] = null;
  }
  s.equip.rings[i] = id;
  return { ok: true };
}

/** Swaps the two ring slots' rings (both slots open). */
export function swapRings(s) {
  ensureRings(s);
  if (!hasRings(s) || (s.equip.ringSlots | 0) < 2) return { ok: false, reason: 'locked' };
  const r = s.equip.rings;
  [r[0], r[1]] = [r[1], r[0]];
  return { ok: true };
}

/** Opens the ring slots up to n (the first ring: 1; Elrond: 2). Returns true if one opened. */
export function openRingSlot(s, n) {
  ensureRings(s);
  if (!hasRings(s)) return false;
  const want = Math.max(0, Math.min(RING_SLOTS, n | 0));
  if ((s.equip.ringSlots | 0) >= want) return false;
  s.equip.ringSlots = want;
  return true;
}

/**
 * A ring found / given: into `owned`, the first slot opens (TERV-2 8.1), and it goes into the first open empty slot.
 * Returns { ok, id, opened, slot } (ok false: unknown / already owned / not a Shire record).
 */
export function giveRing(s, id) {
  if (!RINGS[id] || !hasRings(s)) return { ok: false, id, reason: RINGS[id] ? 'campaign' : 'ring' };
  ensureRings(s);
  if (s.owned.includes(id)) return { ok: false, id, reason: 'owned' };
  const before = s.equip.ringSlots | 0;
  s.owned.push(id);
  openRingSlot(s, 1);
  const opened = (s.equip.ringSlots | 0) > before;
  const slot = s.equip.rings.slice(0, s.equip.ringSlots).indexOf(null);
  if (slot >= 0) s.equip.rings[slot] = id;
  return { ok: true, id, opened, slot };
}

/**
 * The test page's switches (proto/shire `&gear=…`): `rings` 'all' | [ids] — owned (not worn), `slots` 0–2 open,
 * `armour` 'all' | [ids] owned, `wear` [ids] — rings into the slots in order, armour pieces into their slots.
 */
export function grantGearDebug(s, { rings = [], slots = null, armour = [], wear = [] } = {}) {
  if (!hasRings(s)) return false;
  ensureRings(s);
  const rs = rings === 'all' ? Object.keys(RINGS) : rings;
  const as = armour === 'all' ? Object.keys(ARMOUR).filter((id) => ARMOUR[id].where) : armour;
  for (const id of [...rs, ...as]) if ((RINGS[id] || ARMOUR[id]) && !s.owned.includes(id)) s.owned.push(id);
  if (slots !== null) s.equip.ringSlots = Math.max(0, Math.min(RING_SLOTS, slots | 0));
  else if (rs.length) openRingSlot(s, 1);
  let ri = 0;
  for (const id of wear) {
    if (RINGS[id]) {
      if (!s.owned.includes(id)) s.owned.push(id);
      openRingSlot(s, Math.max(s.equip.ringSlots, ri + 1));
      equipRing(s, ri++, id);
    } else if (ARMOUR[id]) {
      if (!s.owned.includes(id)) s.owned.push(id);
      s.equip[ARMOUR[id].slot] = id;
    }
  }
  return true;
}
