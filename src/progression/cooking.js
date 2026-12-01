// W-34h (TERV-2b 3.6, 5.4; T-6, GY-07 / GY-08 / GY-12, IJ-12, H-5): the CAMPFIRE COOKING and the GATHER POINTS in the
// save — pure rules on a Shire record's `roguelite.cooking` block { known, cooked, levels, masters, gathered } and the
// save's items (the products, the herbs through src/progression/roguelite.js herbCount / addHerb). No DOM, no three.
//
//   cookSlots(s, Mo)              the cooks one rest allows: 1 (the ranger's own [értelmezés]) + T-6 + GY-08
//   cookLeft(s, Mo)               the cooks left at this rest
//   cookInfo(s, id, Mo)           { id, ok, reason: 'campaign' | 'unknown' | 'slots' | 'herbs' | null, missing }
//   cook(s, id, Mo)               spends the ingredients, adds the product (items[makes.item] += n), counts the cook
//   learnRecipe(s, id)            a source teaches a recipe (its tanulság: the scent salve 1) — { ok, reason }
//   recipeInfo(s, id) / raiseRecipe(s, id)   a herb recipe's level I → II (2) → III (4 + Gildor)
//   restCooking(s)                at a rest: the cooks back, the picked gather points regrow, the dried athelas off
//   gather(s, point, Mo)          a gather point picked: { ok, herb, n, reason: 'gone' | null } (GY-07 × 2)
//   gatheredAt(s, pointId)        picked since the last rest?
//   bindBelt(f, s)                the fighter's belt from the save: the smoking tow in the throw slot (f.throwOwned /
//                                 f.throwStock.thrSmoke), the recipe levels (f.recipeLevels), the dishes' count
//   beltDishes(s)                 the dish items the save holds (> 0), in the recipes' order
//   flaskBonusOf(s)               the dried athelas's +1 flask charge (until the next rest)
import { BELT_ITEMS, COOKING, RECIPES } from '../data/recipes.js';
import { GATHER } from '../data/herbs.js';
import { HERBS } from '../data/camp.js';
import { STEALTH_MASTER } from './stealth.js';
import { campEffects } from './camp.js';
import { addHerb, herbCount, rl } from './roguelite.js';
import { restOaths } from './oaths.js';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** The cooking block (filled when missing — additive). */
export function cookingOf(s) {
  const r = rl(s);
  if (!isObj(r.cooking)) r.cooking = { known: [], cooked: 0, levels: {}, masters: {}, gathered: [] };
  const c = r.cooking;
  if (!Array.isArray(c.known)) c.known = [];
  for (const id of Object.keys(RECIPES)) if (RECIPES[id].source === 'start' && !c.known.includes(id)) c.known.push(id);
  if (typeof c.cooked !== 'number') c.cooked = 0;
  if (!isObj(c.levels)) c.levels = {};
  if (!isObj(c.masters)) c.masters = {};
  if (!Array.isArray(c.gathered)) c.gathered = [];
  return c;
}

/** The count of an ingredient: a herb (data/camp.js HERBS) or a plain save item. */
export function stockOf(s, key) {
  if (HERBS[key]) return herbCount(s, key);
  return Math.max(0, s.items?.[key] ?? 0);
}
function take(s, key, n) {
  if (HERBS[key]) addHerb(s, key, -n);
  else s.items[key] = Math.max(0, (s.items[key] ?? 0) - n);
}

export function cookSlots(s, Mo = null) {
  return COOKING.baseSlots + (campEffects(s).recipes | 0) + (Mo ? Mo.recipeSlot | 0 : 0);
}
export function cookLeft(s, Mo = null) {
  return Math.max(0, cookSlots(s, Mo) - cookingOf(s).cooked);
}

export function cookInfo(s, id, Mo = null) {
  const r = RECIPES[id];
  if (!r || s.campaign !== 'shire') return { id, ok: false, reason: 'campaign', missing: [] };
  const c = cookingOf(s);
  if (!c.known.includes(id)) return { id, ok: false, reason: 'unknown', missing: [] };
  const missing = Object.entries(r.needs).filter(([k, n]) => stockOf(s, k) < n).map(([k]) => k);
  if (cookLeft(s, Mo) <= 0) return { id, ok: false, reason: 'slots', missing };
  if (missing.length) return { id, ok: false, reason: 'herbs', missing };
  return { id, ok: true, reason: null, missing };
}

export function cook(s, id, Mo = null) {
  const i = cookInfo(s, id, Mo);
  if (!i.ok) return { ok: false, reason: i.reason, missing: i.missing };
  const r = RECIPES[id];
  for (const [k, n] of Object.entries(r.needs)) take(s, k, n);
  const it = r.makes.item;
  if (it === 'flaskBonus') rl(s).flaskBonus = Math.max(rl(s).flaskBonus | 0, r.makes.n);
  else s.items[it] = (s.items[it] ?? 0) + r.makes.n;
  cookingOf(s).cooked++;
  return { ok: true, reason: null, item: it, n: r.makes.n };
}

export function learnRecipe(s, id) {
  const r = RECIPES[id];
  if (!r || s.campaign !== 'shire') return { ok: false, reason: 'campaign' };
  const c = cookingOf(s);
  if (c.known.includes(id)) return { ok: false, reason: 'known' };
  if ((rl(s).lore | 0) < r.lore) return { ok: false, reason: 'lore' };
  rl(s).lore -= r.lore;
  c.known.push(id);
  return { ok: true, reason: null };
}

/** A herb recipe's level (1…3) in the save. */
export const recipeLevelIn = (s, id) => Math.max(1, Math.min(3, (cookingOf(s).levels[id] | 0) || 1));

export function recipeInfo(s, id) {
  const r = RECIPES[id];
  if (!r || r.kind !== 'herb' || s.campaign !== 'shire') return { id, level: 1, next: null, cost: 0, ok: false, reason: 'campaign' };
  const c = cookingOf(s);
  const level = recipeLevelIn(s, id);
  if (!c.known.includes(id)) return { id, level, next: null, cost: 0, ok: false, reason: 'unknown' };
  if (level >= 3) return { id, level, next: null, cost: 0, ok: false, reason: 'max' };
  const cost = COOKING.levelCost[level];
  const masters = isObj(s.combat?.artMasters) ? s.combat.artMasters : {};
  if (level === 2 && !masters[STEALTH_MASTER]) return { id, level, next: 3, cost, ok: false, reason: 'master' };
  if ((rl(s).lore | 0) < cost) return { id, level, next: level + 1, cost, ok: false, reason: 'lore' };
  return { id, level, next: level + 1, cost, ok: true, reason: null };
}

export function raiseRecipe(s, id) {
  const i = recipeInfo(s, id);
  if (!i.ok) return { ok: false, reason: i.reason, level: i.level, cost: i.cost };
  rl(s).lore -= i.cost;
  cookingOf(s).levels[id] = i.next;
  return { ok: true, level: i.next, cost: i.cost, reason: null };
}

export function restCooking(s) {
  const c = cookingOf(s);
  c.cooked = 0;
  const grown = c.gathered.length;
  c.gathered.length = 0;
  rl(s).flaskBonus = 0;
  // W-58: a rest is the run's end for the oaths (both rest paths — the campaign's / the prototype's afterRespawn and
  // progression.js rest() — call this function on a rest and only then): completed → badges, E-2's tanulság, the ring
  const oaths = restOaths(s);
  return { grown, oaths };
}

export const gatheredAt = (s, pointId) => cookingOf(s).gathered.includes(pointId);

/** A gather point { id, herb } picked. */
export function gather(s, point, Mo = null) {
  if (!point || !HERBS[point.herb]) return { ok: false, herb: null, n: 0, reason: 'herb' };
  const c = cookingOf(s);
  if (c.gathered.includes(point.id)) return { ok: false, herb: point.herb, n: 0, reason: 'gone' };
  const n = GATHER.yield * Math.max(1, Mo ? Mo.herbYield | 0 : 1);
  addHerb(s, point.herb, n);
  c.gathered.push(point.id);
  return { ok: true, herb: point.herb, n, reason: null };
}

export const flaskBonusOf = (s) => (s && s.roguelite ? s.roguelite.flaskBonus | 0 : 0);

export function beltDishes(s) {
  return BELT_ITEMS.filter((k) => (s.items?.[k] ?? 0) > 0); // (W-59: + the drinks)
}

export function bindBelt(f, s) {
  if (!s || s.campaign !== 'shire') return f;
  const c = cookingOf(s);
  const lv = {};
  for (const id of Object.keys(c.levels)) if ((c.levels[id] | 0) > 1) lv[id] = c.levels[id] | 0;
  f.recipeLevels = lv;
  // the smoking tow in the throw slot while the save holds some
  const n = Math.max(0, s.items?.smokeTow ?? 0);
  if (!f.throwStock) f.throwStock = {};
  if (!f.throwOwned) f.throwOwned = ['thrKnife', 'thrStone'];
  f.throwStock.thrSmoke = n;
  const has = f.throwOwned.includes('thrSmoke');
  if (n > 0 && !has) f.throwOwned.push('thrSmoke');
  else if (n <= 0 && has) {
    f.throwOwned.splice(f.throwOwned.indexOf('thrSmoke'), 1);
    if (f.throwSel === 'thrSmoke') f.throwSel = f.throwOwned[0] || null;
  }
  return f;
}
