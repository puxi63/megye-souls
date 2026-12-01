// W-64: the empty start of the Shire campaign. Until the hero picks up his pack (the chest by the bed in Bag End's
// guest room — prologue.js 'pack'), he carries NOTHING: no weapon in either hand, no owned weapons, no armour in the
// equipment, an empty belt and quick bar, no flask charges, no athelas, no tinder (the throwing knives are the
// fighter's own stock: prologue.js keeps them at 0 until the pack). Picking the pack up gives the whole kit back,
// equipped as before (the right hand's sword, the torch in the left hand, …).
//
// The worn clothes: the hero model's garb does not follow `equip.body` / `equip.cloak` (player.js draws the ranger's
// clothes always), so the body / cloak slots are emptied too — the inventory is empty, the model stays dressed.
//
// SAVE (additive, no version bump): the stripped kit waits in `state.world.shire.packKit` (null / absent when there is
// nothing waiting). Only a run that has not picked the pack up and stands at the 'intro' / 'house' stage is stripped;
// an older record past the house (or with the pack picked) is never touched. stash → restore is lossless.
//
// Plain JS (no three): the node QA (qa/areas/w64.mjs) imports it.
import { START_KIT } from '../../data/items.js';
import { syncTorch } from '../../progression/state.js';
import { WEAPONS } from '../../data/weapons.js';

/** The stages before the pack can matter (data.js STAGES order): the intro cards and the house. */
export const PRE_PACK_STAGES = Object.freeze(['intro', 'house']);

/** The item counters the pack holds (the ranger's START_KIT items with a count: flask charges, athelas, tinder). */
export const PACK_ITEM_KEYS = Object.freeze(Object.keys(START_KIT.ranger.items).filter((k) => START_KIT.ranger.items[k] > 0));

/** Should this Shire world strip the hero now? (not picked, not stripped yet, still in the intro / the house) */
export function needsStrip(W) {
  return !!W && !W.got?.pack && !W.packKit && PRE_PACK_STAGES.includes(W.stage);
}

/** Is the hero's gear in the pack (stripped and not given back yet)? */
export const kitWaiting = (W) => !!W?.packKit;

/**
 * Moves the hero's gear into the pack: every equipped hand / armour / belt / quick slot, the owned START_KIT pieces
 * and the slots' own ids, the pack's item counters. Returns the stash (also kept in W.packKit) or null when the world
 * does not need it.
 */
export function stripKit(state, W) {
  if (!needsStrip(W)) return null;
  const e = state.equip;
  const kitOwned = START_KIT.ranger.owned;
  const inSlots = [...e.right, ...e.left, e.body, e.head, e.cloak].filter(Boolean);
  const moved = state.owned.filter((id) => kitOwned.includes(id) || inSlots.includes(id));
  const items = {};
  for (const k of PACK_ITEM_KEYS) {
    const n = state.items[k] ?? 0;
    if (n > 0) items[k] = n;
  }
  const stash = {
    right: e.right.slice(),
    left: e.left.slice(),
    rightIdx: e.rightIdx | 0,
    leftIdx: e.leftIdx | 0,
    twoHand: !!e.twoHand,
    body: e.body ?? null,
    head: e.head ?? null,
    cloak: e.cloak ?? null,
    belt: (e.belt || []).slice(),
    quick: (e.quick || []).slice(),
    quickIdx: e.quickIdx | 0,
    owned: moved,
    items,
  };
  e.right = e.right.map(() => null);
  e.left = e.left.map(() => null);
  e.rightIdx = 0;
  e.leftIdx = 0;
  e.twoHand = false;
  e.body = null;
  e.head = null;
  e.cloak = null;
  e.belt = [];
  e.quick = (e.quick || []).map(() => null);
  e.quickIdx = 0;
  state.owned = state.owned.filter((id) => !moved.includes(id));
  for (const k of Object.keys(items)) state.items[k] = 0;
  syncTorch(state);
  W.packKit = stash;
  return stash;
}

/** Puts ids into the empty places of a slot list (the ones not there yet), in order. */
function fillSlots(cur, ids) {
  const out = cur.slice();
  for (const id of ids) {
    if (!id || out.includes(id)) continue;
    const k = out.indexOf(null);
    if (k >= 0) out[k] = id;
  }
  return out;
}

/**
 * The pack picked up: the stash back into the state. An untouched (empty) slot list takes the stash's list and its
 * active index as they were; a slot the hero filled meanwhile (the study's cloak, a weapon picked up) is kept and the
 * stash's pieces fill the free places. Returns true when something was given back.
 */
export function restoreKit(state, W) {
  const k = W?.packKit;
  if (!k) return false;
  const e = state.equip;
  for (const id of k.owned) if (!state.owned.includes(id)) state.owned.push(id);
  for (const id of state.owned) if (WEAPONS[id] && !(id in state.upgrades)) state.upgrades[id] = 0;
  for (const hand of ['right', 'left']) {
    if (e[hand].every((x) => x == null)) {
      e[hand] = k[hand].slice();
      e[`${hand}Idx`] = k[`${hand}Idx`];
    } else e[hand] = fillSlots(e[hand], k[hand]);
  }
  if (e.right.every((x, i) => x === k.right[i]) && e.left.every((x, i) => x === k.left[i])) e.twoHand = k.twoHand;
  for (const sl of ['body', 'head', 'cloak']) if (e[sl] == null) e[sl] = k[sl];
  e.belt = [...k.belt, ...(e.belt || []).filter((id) => !k.belt.includes(id))];
  if ((e.quick || []).every((x) => x == null)) {
    e.quick = k.quick.slice();
    e.quickIdx = k.quickIdx;
  } else e.quick = fillSlots(e.quick, k.quick);
  for (const [id, n] of Object.entries(k.items)) state.items[id] = (state.items[id] ?? 0) + n;
  syncTorch(state);
  W.packKit = null;
  return true;
}
