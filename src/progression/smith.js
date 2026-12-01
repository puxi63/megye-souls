// W-59 (TERV-2b 5.1; TERV-2 8.1): the smith's rules on a save record — pure, no DOM, no three.
//
//   Save (additive, optional; created on first use, a Shire record only in practice):
//     world.smith = { infuse: { [weaponId]: branchId }, armour: { [pieceId]: level }, late: { [key]: true } }
//     (`late`: W-59 loot owed to a container opened before W-59 — given once, see shire/caches.js grantLate)
//
//   matHave(s, id) / matSpend(s, id, n) / matAdd(s, id, n)
//                     the smithing materials wherever they are kept (data/infusions.js: 'leather' = the roguelite
//                     block's leather + items.hideSinew, 'orcIron' = the roguelite block's + items.orcIron; the rest
//                     are `items` counters)
//   upgradeInfo(s, id, where)  the next weapon level (state.js upgradeInfo) — with the orc-iron substitute for +1 / +2
//                     when the smith's iron is short (TERV-2b 5.1). Same shape: { level, next, item, n, have, ok, reason }
//   upgradeWeapon(s, id, where)
//   infuseInfo(s, id, branch, where) / infuse(s, id, branch, where)   the infusion (from +3; one per weapon)
//   infusionOf(s, id) → branch id | null
//   infusedWeapon(w, branch) → the weapon def with the branch applied (scaling letters, `infuse` fields, `bane`)
//   craftInfo / craft(s, id, where)   the leather sleeves
//   cleanseHilt(s, where)             the Rider's broken hilt → 1 westernesse steel shard (the Rivendell smith)
//   W-53 (the Rivendell smith, V12 — TERV-2b 5.1, TERV-2 8.1):
//   SMITH_CAP / upgradeInfo(…, { smithy })   the smith raises a weapon to +5 (4 ancient work); +6 stays the dwarf
//                     steel's (a Moria candidate): 'cap' at the smith
//   smithArtInfo(s, key, where) / smithArt(s, key, where)   a weapon ART's level (I → II → III) at the smith instead
//                     of tanulság (ART_AT_SMITH: II = 1 ancient work, III = 2 ancient work + 2 tanulság); the smith is
//                     the arts' III master (grantArtMaster). Kept apart from W-21d's art ITEMS (+0 → +3 refining):
//                     this is the art's own level (combat.artLevels), that is the item's +N (combat.artItems)
//   exchangeInfo(s, id, price, where) / exchange(…)   the gift exchange: treasure → a material (TERV-2 8.1 "4:1")
//
// `where` = { fire (the fire id the hero rests at, or null), smithy (the Rivendell smith — V12, W-53) }.
import { ART_AT_SMITH, CRAFTS, HILT, INFUSE_FROM, INFUSIONS, ORC_IRON_STEPS } from '../data/infusions.js';
import { ART_LEVEL_MAX } from '../data/skills/focus.js';
import { ART_KEYS, artLevelIn, grantArtMaster } from './arts.js';
import { UPGRADE } from '../data/progression.js';
import { WEAPONS } from '../data/weapons.js';
import { rl } from './roguelite.js';
import { upgradeInfo as baseUpgradeInfo, weaponOf } from './state.js';

/** The record's smith block (made on first use; additive). */
export function smithOf(s) {
  const w = s.world || (s.world = {});
  const m = w.smith && typeof w.smith === 'object' ? w.smith : (w.smith = {});
  if (!m.infuse || typeof m.infuse !== 'object') m.infuse = {};
  if (!m.armour || typeof m.armour !== 'object') m.armour = {};
  if (!m.late || typeof m.late !== 'object') m.late = {};
  return m;
}
/** Read-only view (no block made): the stored infusion / armour levels of an old record are simply absent. */
const peek = (s) => (s?.world?.smith && typeof s.world.smith === 'object' ? s.world.smith : null);

const ITEM_KEY = Object.freeze({ leather: 'hideSinew', orcIron: 'orcIron' });
const hasRl = (s) => !!s && s.campaign === 'shire';

/** How much of a material the record has (both stores of the new materials). */
export function matHave(s, id) {
  if (ITEM_KEY[id]) {
    const a = hasRl(s) ? rl(s).materials?.[id] ?? 0 : 0;
    return Math.max(0, a) + Math.max(0, s.items?.[ITEM_KEY[id]] ?? 0);
  }
  return Math.max(0, s.items?.[id] ?? 0);
}
/** Spends n (the roguelite store first, then the items counter). False when there is not enough. */
export function matSpend(s, id, n) {
  if (matHave(s, id) < n) return false;
  let left = n;
  if (ITEM_KEY[id]) {
    if (hasRl(s)) {
      const m = rl(s).materials;
      const take = Math.min(left, Math.max(0, m[id] ?? 0));
      m[id] = (m[id] ?? 0) - take;
      left -= take;
    }
    if (left > 0) s.items[ITEM_KEY[id]] = (s.items[ITEM_KEY[id]] ?? 0) - left;
    return true;
  }
  s.items[id] = (s.items[id] ?? 0) - n;
  return true;
}
/** Adds n of a material (the new ones into the roguelite store of a Shire record, else the items counter). */
export function matAdd(s, id, n) {
  if (ITEM_KEY[id] && hasRl(s)) {
    const m = rl(s).materials;
    m[id] = (m[id] ?? 0) + n;
    return;
  }
  const key = ITEM_KEY[id] || id;
  s.items[key] = (s.items[key] ?? 0) + n;
}
/** Can the whole cost list be paid? */
export const canPay = (s, cost) => cost.every(([id, n]) => matHave(s, id) >= n);
function pay(s, cost) {
  if (!canPay(s, cost)) return false;
  for (const [id, n] of cost) matSpend(s, id, n);
  return true;
}
/** Is the action's place met? 'fire' — any fire; 'TM-2' — that hearth; 'smithy' — the Rivendell smith. */
export function placeOk(place, where = {}) {
  if (place === 'smithy') return !!where.smithy;
  if (place === 'fire') return !!(where.fire || where.smithy || where.whetstone);
  return where.fire === place;
}
const placeReason = (place) => (place === 'smithy' ? 'smithy' : place === 'fire' ? 'fire' : 'place');

// ------------------------------------------------------------------------------------------------- weapon levels

/**
 * The next level of a weapon. The TERV 5.5 step (state.js) — and when that step is +1 / +2 and the smith's iron is
 * short, the orc-iron substitute (4 / 6) is offered instead if there is enough of it.
 */
/** W-53: the Rivendell smith's highest level (TERV-2b 5.1: +5 there; +6 the dwarf steel's, later). */
export const SMITH_CAP = 5;

export function upgradeInfo(s, id, where = { whetstone: true }) {
  const u0 = baseUpgradeInfo(s, id, where);
  // W-53: at the smith the +6 step is shown locked ('cap' — the dwarf steel / mithril splinter, a Moria candidate)
  const u = where?.smithy && u0.next > SMITH_CAP ? { ...u0, ok: false, reason: 'cap' } : u0;
  if (u.ok || u.reason !== 'material' || u.item !== 'smithIron') return u;
  const sub = ORC_IRON_STEPS[u.next];
  if (!sub) return u;
  const have = matHave(s, 'orcIron');
  if (have < sub) return { ...u, alt: { item: 'orcIron', n: sub, have } };
  return { ...u, item: 'orcIron', n: sub, have, ok: true, reason: null, sub: true };
}
export function upgradeWeapon(s, id, where = { whetstone: true }) {
  const u = upgradeInfo(s, id, where);
  if (!u.ok) return u;
  matSpend(s, u.item, u.n);
  s.upgrades[id] = u.next;
  return { ...u, level: u.next };
}

// ------------------------------------------------------------------------------------------------- infusions

export function infusionOf(s, id) {
  const b = peek(s)?.infuse?.[id];
  return b && INFUSIONS[b] ? b : null;
}
/** { ok, reason, cost, place, current } — reasons: unknown | noUpgrade | level | westernesse | same | smithy | place | fire | material */
export function infuseInfo(s, id, branch, where = {}) {
  const w = weaponOf(id);
  const I = INFUSIONS[branch];
  const out = { ok: false, reason: null, cost: I ? I.cost : [], place: I ? I.where : null, current: infusionOf(s, id) };
  if (!w || !I) return { ...out, reason: 'unknown' };
  if (w.class === 'torch' || w.class === 'shield' || w.class === 'staff') return { ...out, reason: 'noUpgrade' };
  if ((s.upgrades?.[id] ?? 0) < INFUSE_FROM) return { ...out, reason: 'level' };
  if (I.only === 'westernesse' && !w.westernesse) return { ...out, reason: 'westernesse' };
  if (out.current === branch) return { ...out, reason: 'same' };
  if (!placeOk(I.where, where)) return { ...out, reason: placeReason(I.where) };
  if (!canPay(s, I.cost)) return { ...out, reason: 'material' };
  return { ...out, ok: true };
}
/** Infuses the weapon (replaces an older branch; its material is gone). */
export function infuse(s, id, branch, where = {}) {
  const u = infuseInfo(s, id, branch, where);
  if (!u.ok) return u;
  pay(s, INFUSIONS[branch].cost);
  smithOf(s).infuse[id] = branch;
  return { ...u, branch, previous: u.current };
}

const LETTERS = UPGRADE.letters; // E … A
const shift = (x, d) => {
  if (!d || !x || x === '-') return x;
  const i = LETTERS.indexOf(x);
  return i < 0 ? x : LETTERS[Math.max(0, Math.min(LETTERS.length - 1, i + d))];
};
/** The weapon with an infusion branch applied (frozen copy; null / unknown branch → the weapon itself). */
export function infusedWeapon(w, branch) {
  const I = branch && INFUSIONS[branch];
  if (!w || !I) return w;
  const f = I.fx;
  const sc = { ...w.scaling, str: shift(w.scaling?.str, f.str || 0), dex: shift(w.scaling?.dex, f.dex || 0) };
  const infuse = Object.freeze({ id: I.id, types: f.types || null, mul: f.mul || 1, physMul: f.physMul || 1, fireAp: f.fireAp || 0, stanceMul: f.stanceMul || 1, nyPlus: f.nyPlus || 0, wardS: f.wardS || 0 });
  let bane = w.bane || null;
  if (f.bane) {
    bane = { ...(w.bane || {}) };
    for (const [k, v] of Object.entries(f.bane)) bane[k] = (bane[k] || 1) * v;
    bane = Object.freeze(bane);
  }
  return Object.freeze({ ...w, scaling: Object.freeze(sc), infuse, ...(bane ? { bane } : {}) });
}
/** The weapon def a record's hero swings: its upgrade level (the letters at +3 / +6) and its infusion. */
export function weaponForHero(s, id, upgraded) {
  return infusedWeapon(upgraded || WEAPONS[id], infusionOf(s, id));
}

// ------------------------------------------------------------------------------------------------- crafting

export function craftInfo(s, id, where = {}) {
  const C = CRAFTS[id];
  if (!C) return { ok: false, reason: 'unknown', cost: [] };
  if (s.owned?.includes(id)) return { ok: false, reason: 'owned', cost: C.cost, place: C.where };
  if (!placeOk(C.where, where)) return { ok: false, reason: placeReason(C.where), cost: C.cost, place: C.where };
  if (!canPay(s, C.cost)) return { ok: false, reason: 'material', cost: C.cost, place: C.where };
  return { ok: true, reason: null, cost: C.cost, place: C.where };
}
export function craft(s, id, where = {}) {
  const u = craftInfo(s, id, where);
  if (!u.ok) return u;
  pay(s, u.cost);
  s.owned.push(id);
  return { ...u, id };
}

/** The Rider's broken hilt → 1 westernesse steel shard (the Rivendell smith; TERV-2 3.8). */
export function cleanseHilt(s, where = {}) {
  if ((s.items?.[HILT.item] ?? 0) < 1) return { ok: false, reason: 'material' };
  if (!placeOk(HILT.where, where)) return { ok: false, reason: 'smithy' };
  s.items[HILT.item] -= 1;
  matAdd(s, HILT.gives[0], HILT.gives[1]);
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------- W-53: the arts

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
/** A weapon art's next level at the smith: { key, level, next, cost: { ancientWork, lore }, ok, reason } — reasons:
 *  campaign | unknown | max | smithy | material | lore. */
export function smithArtInfo(s, key, where = {}) {
  const out = { key, level: 1, next: null, cost: null, ok: false, reason: null };
  if (!s || s.campaign !== 'shire' || !isObj(s.combat)) return { ...out, reason: 'campaign' };
  if (!ART_KEYS.includes(key)) return { ...out, reason: 'unknown' };
  const level = artLevelIn(s, key);
  if (level >= ART_LEVEL_MAX) return { ...out, level, reason: 'max' };
  const c = ART_AT_SMITH[level + 1];
  const cost = { ancientWork: c.ancientWork, lore: c.lore };
  const base = { ...out, level, next: level + 1, cost };
  if (!placeOk(ART_AT_SMITH.where, where)) return { ...base, reason: 'smithy' };
  if (matHave(s, 'ancientWork') < cost.ancientWork) return { ...base, reason: 'material' };
  if ((isObj(s.roguelite) ? s.roguelite.lore | 0 : 0) < cost.lore) return { ...base, reason: 'lore' };
  return { ...base, ok: true };
}
/** Raises the art one level at the smith (pays the ancient work and the tanulság; the smith is the III master). */
export function smithArt(s, key, where = {}) {
  const u = smithArtInfo(s, key, where);
  if (!u.ok) return u;
  matSpend(s, 'ancientWork', u.cost.ancientWork);
  if (u.cost.lore) s.roguelite.lore -= u.cost.lore;
  grantArtMaster(s);
  if (!isObj(s.combat.artLevels)) s.combat.artLevels = {};
  s.combat.artLevels[key] = u.next;
  return { ...u, level: u.next };
}

// ------------------------------------------------------------------------------------------------- W-53: the exchange

/** The gift exchange at the smith: `price` treasure → 1 of the material. { ok, reason: smithy | treasure | unknown }. */
export function exchangeInfo(s, id, price, where = {}) {
  if (!['smithIron', 'ancientWork', 'orcIron', 'leather'].includes(id) || !(price > 0)) return { ok: false, reason: 'unknown', price };
  if (!placeOk('smithy', where)) return { ok: false, reason: 'smithy', price };
  if ((s.treasure ?? 0) < price) return { ok: false, reason: 'treasure', price };
  return { ok: true, reason: null, price };
}
export function exchange(s, id, price, where = {}) {
  const u = exchangeInfo(s, id, price, where);
  if (!u.ok) return u;
  s.treasure -= price;
  matAdd(s, id, 1);
  return { ...u, id };
}
