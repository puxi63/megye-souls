// W-17e (K-32; TERV-2 3.x M09 / MO4 "rövid vadászíj + 12 nyíl (a patak-híd hajcsár-íjászától, garantált)", TERV-2 8.6
// the merchant's "nyíl ×10", K-32 "fogyó nyíl (tűznél pótolható)"): the bow on the save record. Pure rules (no DOM, no
// three). ADDITIVE only — no new version: the bow is an id in `owned`, the arrows are `items.arrows` (W-40b's key, the
// merchant already sells them) and `items.fireArrows` (the herbTowArrow recipe's product), the hand is the optional flag
// `world.flags.bowHand`. An older record loads the same (it simply has none of them).
//
//   BOW_ID                               'hunting-bow' (src/data/weapons.js)
//   ownsBow(s)                           the bow is in `owned`
//   grantBowFromStock(s)                 the Stock bridge archer (ME-11, src/areas/shire/stock.js) is down — `world.stock.bow`
//                                        set by W-40e, which gave the 12 arrows and promised the bow "with the next
//                                        update": the bow into `owned` (giveLoot) and the herbTowArrow recipe learnt
//                                        (TERV-2b 3.6 "M09 a vadászíj mellé"). Idempotent. → { granted, recipe }
//   grantBowDebug(s, { arrows, fire })   the QA / test page switch (`&bow=1`)
//   quiverFrom(s, mods)                  { arrows, fire } the hero carries: the quiver holds at most 30 (IJ-13 40), the
//                                        rest stays in the pack (`items.arrows` is the whole stock)
//   restockAtFire(s)                     a rest / a faint at a fire: fewer than 12 arrows → 12 (the ranger fletches)
//                                        [értelmezés] → the arrows added
//   spendArrow(s, fire) · addArrows(s, n)
// W-73 (W-53 follow-up): a second bow — Glorfindel's elven short bow (src/data/weapons.js `elven-short-bow`: AP 55,
// E / B, the arrow 50 m/s — TERV-2 8.2). BOW_IDS (the d-pad left order: the torch → the hunting bow → the elven bow →
// the torch, only the owned ones); ownsBow(s) = ANY bow owned (the quiver, the fletching, the hint); ownsBowId(s, id);
// ownedBows(s); handBow(s) = the bow the save keeps in the hand (the optional flag `world.flags.bowId` — absent = the
// hunting bow, every older record); setBowHand(s, on, id).
import { BOW } from '../data/skills/bow.js';
import { learnRecipe } from './cooking.js';
import { giveLoot } from './state.js';

export const BOW_ID = 'hunting-bow';
export const ELVEN_BOW_ID = 'elven-short-bow'; // W-73
export const BOW_IDS = Object.freeze([BOW_ID, ELVEN_BOW_ID]);

const flags = (s) => (s.world && s.world.flags) || null;

export const ownsBowId = (s, id) => !!s && Array.isArray(s.owned) && s.owned.includes(id);
/** The owned bows in the d-pad order. */
export const ownedBows = (s) => BOW_IDS.filter((id) => ownsBowId(s, id));
/** Any bow owned (W-73: the hunting bow or the elven one). */
export const ownsBow = (s) => ownedBows(s).length > 0;

/** Is a bow the chosen left-hand weapon (the optional flag; absent = the torch)? */
export const bowInHand = (s) => ownsBow(s) && !!flags(s)?.bowHand;

/** W-73: which bow the save keeps in the hand — `flags.bowId` when owned, else the first owned (null: none). */
export function handBow(s) {
  const id = flags(s)?.bowId;
  if (id && BOW_IDS.includes(id) && ownsBowId(s, id)) return id;
  return ownedBows(s)[0] || null;
}

export function setBowHand(s, on, id = null) {
  const fl = flags(s);
  if (!fl) return false;
  if (on) {
    fl.bowHand = true;
    if (id && id !== BOW_ID && BOW_IDS.includes(id)) fl.bowId = id; // (W-73: optional; absent = the hunting bow)
    else if (id === BOW_ID) delete fl.bowId;
  } else delete fl.bowHand;
  return true;
}

/** The Stock archer's bow (W-40e kept only the flag and the 12 arrows): the bow and the tow-arrow recipe. */
export function grantBowFromStock(s) {
  const out = { granted: false, recipe: false };
  if (!s || s.campaign !== 'shire' || !s.world || !s.world.stock || !s.world.stock.bow) return out;
  if (!ownsBowId(s, BOW_ID)) out.granted = !!giveLoot(s, { id: BOW_ID, n: 1 }).ok;
  out.recipe = !!learnRecipe(s, 'herbTowArrow').ok;
  return out;
}

/** The test page's switch: the bow, `arrows` plain and `fire` tow arrows (at least). */
export function grantBowDebug(s, { arrows = BOW.max, fire = 0 } = {}) {
  if (!s || !Array.isArray(s.owned)) return false;
  if (!ownsBowId(s, BOW_ID)) giveLoot(s, { id: BOW_ID, n: 1 });
  s.items.arrows = Math.max(s.items.arrows ?? 0, arrows);
  if (fire > 0) s.items.fireArrows = Math.max(s.items.fireArrows ?? 0, fire);
  if (s.campaign === 'shire') learnRecipe(s, 'herbTowArrow');
  return true;
}

export const arrowMaxWith = (mods) => BOW.max + (mods ? mods.arrowMax || 0 : 0);

/** What the hero carries: the quiver (at most the max) and the tow arrows. */
export function quiverFrom(s, mods = null) {
  const all = Math.max(0, s?.items?.arrows ?? 0);
  return { arrows: Math.min(all, arrowMaxWith(mods)), fire: Math.max(0, s?.items?.fireArrows ?? 0) };
}

/** A fire: fewer than BOW.restFloor arrows → that many (only with the bow owned). Returns the arrows added. */
export function restockAtFire(s) {
  if (!ownsBow(s)) return 0;
  const n = Math.max(0, s.items.arrows ?? 0);
  if (n >= BOW.restFloor) return 0;
  s.items.arrows = BOW.restFloor;
  return BOW.restFloor - n;
}

export function spendArrow(s, fire = false) {
  const k = fire ? 'fireArrows' : 'arrows';
  s.items[k] = Math.max(0, (s.items[k] ?? 0) - 1);
  return s.items[k];
}

export function addArrows(s, n) {
  s.items.arrows = Math.max(0, (s.items.arrows ?? 0) + n);
  return s.items.arrows;
}
