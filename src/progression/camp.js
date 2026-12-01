// Camp and lantern upgrades at play (TERV-2b 1.5; W-34c) — pure functions over the save state (roguelite block);
// no DOM, no three. Data: src/data/camp.js.
//
//   campLevel(s, id)              → the bought tier (0 … 3)
//   campInfo(s, id, lanternId)    → { id, level, max, next, price, extra, have, ok, reason } — `reason`:
//                                   'max' | 'site' (not a camp site) | 'locked' (its lantern not reached yet) |
//                                   'treasure' | 'herb'
//   buyCamp(s, id, lanternId)     → campInfo + { ok } — spends the treasure (and the herb), raises the tier
//   campEffects(s)                → { flaskCharges, flaskPower, knives, oilMax, kit, recipes, lootLuck, pileMarker,
//                                     pileLives } — what the bought tiers give now
//   lanternHas(s, lanternId, up)  → bought?
//   lanternInfo / buyLantern      the per-lantern upgrades L-1…L-4 (one fire each)
//   restLantern(s, lanternId)     → { grown: { athelas, thyme } } — the herb bed (L-4) at a rest; call it on every rest
//   guardedAt(s, lanternId)       → the L-1 radius (m) or 0
//
// A lantern counts as reached when it is lit (world.litFires); the proto's stand-in lantern also opens the lanterns
// it `stands` for (data/camp.js LANTERNS 'wp-mill').
import { CAMP, campMax, KIT_TIERS, LANTERN_UPS, LANTERNS } from '../data/camp.js';
import { addHerb, herbCount, rl } from './roguelite.js';

export function campLevel(s, id) {
  return Math.max(0, Math.min(campMax(id), rl(s).camp?.[id] ?? 0));
}

/** Is a lantern reached (lit, or stood in for by a lit proto lantern)? */
export function lanternReached(s, id) {
  const lit = s.world?.litFires || [];
  if (lit.includes(id)) return true;
  return lit.some((l) => LANTERNS[l]?.stands?.includes(id));
}

export function campInfo(s, id, lanternId = null) {
  const d = CAMP[id];
  if (!d) return { id, ok: false, reason: 'unknown' };
  const level = campLevel(s, id);
  const max = campMax(id);
  const base = { id, level, max, hu: d.hu, code: d.code, now: d.show[level], next: level < max ? level + 1 : null, after: level < max ? d.show[level + 1] : null };
  if (level >= max) return { ...base, ok: false, reason: 'max' };
  const price = d.price[level];
  const extra = d.extra || null;
  const have = s.treasure;
  let reason = null;
  if (lanternId && !LANTERNS[lanternId]?.camp) reason = 'site';
  else if (!lanternReached(s, d.opensAt)) reason = 'locked';
  else if (have < price) reason = 'treasure';
  else if (extra && herbCount(s, extra.herb) < extra.n) reason = 'herb';
  return { ...base, price, extra, have, ok: !reason, reason };
}

export function buyCamp(s, id, lanternId = null) {
  const i = campInfo(s, id, lanternId);
  if (!i.ok) return i;
  s.treasure -= i.price;
  if (i.extra) addHerb(s, i.extra.herb, -i.extra.n);
  rl(s).camp[id] = i.level + 1;
  return { ...i, level: i.level + 1, ok: true };
}

export function campEffects(s) {
  const v = (id) => CAMP[id].value[campLevel(s, id)];
  return {
    flaskCharges: v('t1'),
    flaskPower: v('t2'),
    knives: v('t3'),
    oilMax: v('t4'),
    kit: KIT_TIERS[campLevel(s, 't5')],
    recipes: v('t6'),
    lootLuck: v('t7'),
    pileMarker: campLevel(s, 't8') >= 1,
    pileLives: campLevel(s, 't8') >= 2 ? 2 : 1,
  };
}

export function lanternHas(s, lanternId, up) {
  return !!rl(s).lanterns?.[lanternId]?.[up];
}

export function lanternInfo(s, lanternId, up) {
  const d = LANTERN_UPS[up];
  if (!d || !LANTERNS[lanternId]) return { up, ok: false, reason: 'unknown' };
  const base = { up, hu: d.hu, code: d.code, info: d.info, price: d.price, have: s.treasure };
  if (lanternHas(s, lanternId, up)) return { ...base, bought: true, ok: false, reason: 'max' };
  if (!(s.world?.litFires || []).includes(lanternId)) return { ...base, ok: false, reason: 'unlit' };
  if (s.treasure < d.price) return { ...base, ok: false, reason: 'treasure' };
  return { ...base, ok: true, reason: null };
}

export function buyLantern(s, lanternId, up) {
  const i = lanternInfo(s, lanternId, up);
  if (!i.ok) return i;
  s.treasure -= i.price;
  const L = rl(s).lanterns;
  L[lanternId] = { ...(L[lanternId] || {}), [up]: true };
  return { ...i, ok: true, bought: true };
}

/** A rest at a lantern: the herb bed grows (L-4: +2 athelas / +3 thyme; the bed never raises the stock over 2 / 3 — [értelmezés] of "max. 2 / 3"). */
export function restLantern(s, lanternId) {
  const grown = { athelas: 0, thyme: 0 };
  if (!lanternHas(s, lanternId, 'l4')) return { grown };
  const d = LANTERN_UPS.l4;
  for (const id of Object.keys(d.grow)) {
    const room = Math.max(0, d.max[id] - herbCount(s, id));
    const n = Math.min(d.grow[id], room);
    if (n > 0) addHerb(s, id, n);
    grown[id] = n;
  }
  return { grown };
}

export function guardedAt(s, lanternId) {
  return lanternHas(s, lanternId, 'l1') ? LANTERN_UPS.l1.radius : 0;
}
