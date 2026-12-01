// W-58 (TERV-2b 1.8, 5.5): the oaths (Esküvések) and the Wanderer's Journal's records (Kósza-napló: the bestiary
// cards, the badges) — pure functions over a Shire save record (the `roguelite.oaths` / `roguelite.journal` blocks,
// additive: src/progression/roguelite.js defaults, filled by core/save.js normalize). No DOM, no three, no combat.
//
//   oathsOpen(s)              the oaths unlocked (the Green Dragon reached: TM-2 lit, or a prototype lantern standing for it)
//   oathInfo(s, id)           { active, can, reason, done, firstAt } — reason: locked | max | active | campaign
//   swearOath(s, id, fire)    sworn at a fire (max 2): the run starts (kills 0). → { ok, reason }
//   abandonOath(s, id)        dropped at the fire (free, no badge). → { ok }
//   oathEffects(s)            the frozen effects of the active oaths: { ids, xpBonus, noTorch, night, density,
//                             nightLootTier, riderHunt, pileAll, groupPlus, eliteMul, materialMul, flaskCharges, riderPct }
//                             — the hand-off surface the other systems read (cached by the active list)
//   oathSources(s)            ['oath:E2', …] the active oaths with registry pairs (talents.js talentMods folds them in)
//   noteKill(s, type, def)    a kill (death.js gainXpRL): the run's kill count, the journal's card on the first defeat
//                             (+ the guaranteed material). → { card, material }
//   breakOaths(s)             a faint: every active oath broken (no badge). → [ids]
//   restOaths(s)              a rest (cooking.js restCooking — both rest paths call it): the run's end — a run with a
//                             kill completes every active oath (the badge, E-2's +1 tanulság, 6 / 6 → the ring); a rest
//                             with no kill since the swear keeps them. → { done: [ids], lore, ring } | null
//   bindOaths(f, s)           onto the hero's fighter (talents.js applyTalents): E-1 puts the torch out and empties the
//                             tinderbox for the run (restored when the oath is gone)
//   journalOf(s)              the bestiary list for the screen: [{ id, group, known, hu, kills, at, lore, material }]
//   badgesOf(s)               [{ id, done, firstAt }] + the ring progress
//   oathEvents(bus)           W-44b: the event bus the oath cues go to (src/audio/director.js sets ctx.bus): 'oath:taken'
//                             { id } on a swear, 'oath:badge' { id } on a badge earned the first time (null: none)
import { BESTIARY, BESTIARY_IDS } from '../data/bestiary.js';
import { LANTERNS, MATERIALS_NEW } from '../data/camp.js';
import { OATH_IDS, OATH_RULES, OATHS } from '../data/oaths.js';
import { giveRing } from './equipment.js';
import { addLore, rl } from './roguelite.js';

const shire = (s) => !!s && s.campaign === 'shire';
/** W-44b: the bus of the oath cues (the UI sounds); the functions stay pure without it (the node QA). */
let events = null;
export function oathEvents(bus) {
  events = bus || null;
}

/** The oaths block (filled when an older record lacks a part). */
export function oathsOf(s) {
  const R = rl(s);
  const o = R.oaths && typeof R.oaths === 'object' ? R.oaths : (R.oaths = {});
  if (!Array.isArray(o.active)) o.active = [];
  if (!o.run || typeof o.run !== 'object') o.run = { kills: 0, from: null, at: 0 };
  if (!o.done || typeof o.done !== 'object') o.done = {};
  if (!o.firstAt || typeof o.firstAt !== 'object') o.firstAt = {};
  if (typeof o.broken !== 'number') o.broken = 0;
  if (typeof o.ring !== 'boolean') o.ring = false;
  if (o.last === undefined) o.last = null;
  return o;
}
/** The journal block. */
export function journalBlock(s) {
  const R = rl(s);
  const j = R.journal && typeof R.journal === 'object' ? R.journal : (R.journal = {});
  if (!j.cards || typeof j.cards !== 'object') j.cards = {};
  return j;
}

/** Are the oaths open? (TERV-2b 1.8: after the Green Dragon — or a QA / debug flag.) */
export function oathsOpen(s) {
  if (!shire(s)) return false;
  if (s.world?.flags?.oathsOpen) return true;
  const lit = s.world?.litFires || [];
  return lit.some((id) => id === OATH_RULES.unlockAt || (LANTERNS[id]?.stands || []).includes(OATH_RULES.unlockAt));
}

export function oathInfo(s, id) {
  const d = OATHS[id];
  if (!d) return { ok: false, reason: 'unknown' };
  const o = shire(s) ? oathsOf(s) : null;
  const active = !!o && o.active.includes(id);
  let reason = null;
  if (!shire(s)) reason = 'campaign';
  else if (!oathsOpen(s)) reason = 'locked';
  else if (!active && o.active.length >= OATH_RULES.maxActive) reason = 'max';
  return { id, active, can: !reason && !active, reason, done: o ? o.done[id] | 0 : 0, firstAt: o ? o.firstAt[id] ?? null : null };
}

export function swearOath(s, id, fire = null) {
  const i = oathInfo(s, id);
  if (i.reason === 'unknown') return { ok: false, reason: 'unknown' };
  if (i.active) return { ok: false, reason: 'active' };
  if (!i.can) return { ok: false, reason: i.reason };
  const o = oathsOf(s);
  // the run starts with the first oath of this fire (a second one sworn at the same fire joins the same run)
  if (!o.active.length) o.run = { kills: 0, from: fire ?? s.world?.lastFire ?? null, at: Math.round(s.stats?.playSeconds ?? 0) };
  o.active.push(id);
  o.active.sort();
  events?.emit('oath:taken', { id });
  return { ok: true, id, active: o.active.slice() };
}

export function abandonOath(s, id) {
  if (!shire(s)) return { ok: false, reason: 'campaign' };
  const o = oathsOf(s);
  const k = o.active.indexOf(id);
  if (k < 0) return { ok: false, reason: 'notActive' };
  o.active.splice(k, 1);
  return { ok: true, id, active: o.active.slice() };
}

// ------------------------------------------------------------------------------------------------- the effects
const NONE = Object.freeze({
  ids: Object.freeze([]), xpBonus: 0, noTorch: 0, night: 0, density: 0, nightLootTier: 0, riderHunt: 0, pileAll: 0,
  groupPlus: 0, eliteMul: 1, materialMul: 1, flaskCharges: 0, riderPct: 0, any: false,
});
const EFFECTS = new Map();
const SOURCES = new Map();
const keyOf = (s) => (shire(s) && Array.isArray(s.roguelite?.oaths?.active) ? s.roguelite.oaths.active.join(',') : '');

/** The effects of the active oaths (frozen, cached per active list; NONE for no oath / a non-Shire record). */
export function oathEffects(s) {
  const key = keyOf(s);
  if (!key) return NONE;
  let e = EFFECTS.get(key);
  if (e) return e;
  const o = { ...NONE, ids: Object.freeze(key.split(',').filter((id) => OATHS[id])), any: true };
  for (const id of o.ids) {
    const d = OATHS[id];
    o.xpBonus += d.xp;
    for (const [k, v] of Object.entries(d.flags)) {
      if (k === 'eliteMul' || k === 'materialMul') o[k] *= v;
      else o[k] = Math.max(o[k], v);
    }
    for (const [k, v] of d.fx) if (k in o) o[k] += v;
  }
  o.xpBonus = Math.round(o.xpBonus * 1000) / 1000;
  e = Object.freeze(o);
  EFFECTS.set(key, e);
  return e;
}

/** The modifier sources of the active oaths (the ones with registry pairs): talents.js talentMods folds them in. */
export function oathSources(s) {
  const key = keyOf(s);
  if (!key) return [];
  let l = SOURCES.get(key);
  if (!l) {
    l = Object.freeze(key.split(',').filter((id) => OATHS[id]?.fx.length).map((id) => `oath:${id}`));
    SOURCES.set(key, l);
  }
  return l;
}

// ------------------------------------------------------------------------------------------------- the run
/** A kill of `type` (gainXpRL; `first`: the type's first defeat — the ellenfél-ismeret). */
export function noteKill(s, type, def = null, first = false) {
  if (!shire(s)) return { card: false, material: null };
  const o = oathsOf(s);
  if (o.active.length) o.run.kills = (o.run.kills | 0) + 1;
  if (!first) return { card: false, material: null };
  const j = journalBlock(s);
  if (j.cards[type]) return { card: false, material: null };
  const b = BESTIARY[type];
  let material = null;
  if (b?.material) {
    const [id, n] = b.material;
    if (MATERIALS_NEW[id]) rl(s).materials[id] = (rl(s).materials[id] ?? 0) + n;
    else s.items[id] = (s.items[id] ?? 0) + n;
    material = [id, n];
  }
  j.cards[type] = { hu: def?.hu || null, at: Math.round(s.stats?.playSeconds ?? 0), area: s.world?.area || null, lore: 1, material };
  return { card: true, material };
}

export function breakOaths(s) {
  if (!shire(s)) return [];
  const o = oathsOf(s);
  if (!o.active.length) return [];
  const ids = o.active.splice(0);
  o.broken += ids.length;
  o.run = { kills: 0, from: null, at: 0 };
  o.last = { kind: 'broken', ids, lore: 0, ring: false, seen: false };
  return ids;
}

export function restOaths(s) {
  if (!shire(s)) return null;
  const o = oathsOf(s);
  if (!o.active.length) return null;
  if ((o.run.kills | 0) < OATH_RULES.minKills) return { done: [], lore: 0, ring: false, kept: o.active.slice() };
  const ids = o.active.splice(0);
  let lore = 0;
  for (const id of ids) {
    o.done[id] = (o.done[id] | 0) + 1;
    if (o.firstAt[id] == null) {
      o.firstAt[id] = Math.round(s.stats?.playSeconds ?? 0);
      events?.emit('oath:badge', { id });
    }
    lore += OATHS[id].lore | 0;
  }
  if (lore) addLore(s, lore);
  let ring = false;
  if (!o.ring && OATH_IDS.every((id) => (o.done[id] | 0) > 0)) {
    const g = giveRing(s, OATH_RULES.ring);
    // (already owned — e.g. from the Barrow-downs later — still marks the 6 / 6 reward as given)
    o.ring = g.ok || g.reason === 'owned';
    ring = g.ok;
  }
  o.run = { kills: 0, from: null, at: 0 };
  o.last = { kind: 'done', ids, lore, ring, seen: false };
  return { done: ids, lore, ring };
}

/** The last settlement not yet shown (the rest menu's row); `markSeen` clears it. */
export function lastOathNews(s, markSeen = false) {
  if (!shire(s)) return null;
  const o = oathsOf(s);
  const l = o.last && !o.last.seen ? o.last : null;
  if (l && markSeen) l.seen = true;
  return l;
}

// ------------------------------------------------------------------------------------------------- the hero
/**
 * E-1 "Fáklya nélkül": the torch is out (fuel 0) and the tinderbox empty while the oath stands — the flame sweep, the
 * torch flame invocation, the relight and the light refuse it by their own rules (combat/weapons.js torchLit). The
 * values before are kept on the fighter and come back when the oath is gone (only if still the oath's zero).
 */
export function bindOaths(f, s) {
  if (!f) return;
  const on = !!oathEffects(s).noTorch;
  const keep = f.oathTorch;
  if (on) {
    if (!keep) f.oathTorch = { fuel: f.torchFuel ?? null, tinder: f.tinder ?? null };
    f.torchFuel = 0;
    f.tinder = 0;
  } else if (keep) {
    if (f.torchFuel === 0) f.torchFuel = keep.fuel;
    if (f.tinder === 0) f.tinder = keep.tinder;
    f.oathTorch = null;
  }
}

// ------------------------------------------------------------------------------------------------- the journal
/**
 * The bestiary for the screen: every card of data/bestiary.js in its group order, then any other type defeated (a
 * later enemy without a card yet). `known`: defeated at least once (the record's `seen` list or a card).
 */
export function journalOf(s) {
  const R = rl(s);
  const cards = journalBlock(s).cards;
  const seen = new Set([...(R.seen || []), ...Object.keys(cards)]);
  const kills = s.world?.kills || {};
  const row = (id, group) => {
    const c = cards[id] || null;
    return { id, group, known: seen.has(id), hu: c?.hu || null, kills: kills[id] | 0, at: c ? c.at : null, lore: c ? c.lore | 0 : seen.has(id) ? 1 : 0, material: c?.material || null };
  };
  const out = BESTIARY_IDS.map((id) => row(id, BESTIARY[id].group));
  for (const id of seen) if (!BESTIARY[id]) out.push(row(id, 'other'));
  return out;
}

export function badgesOf(s) {
  const o = shire(s) ? oathsOf(s) : { done: {}, firstAt: {}, ring: false };
  const list = OATH_IDS.map((id) => ({ id, done: o.done[id] | 0, firstAt: o.firstAt[id] ?? null }));
  return { list, count: list.filter((b) => b.done > 0).length, total: OATH_IDS.length, ring: !!o.ring };
}
