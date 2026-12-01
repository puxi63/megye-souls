// W-21d (K-37): the art items ("harci fogás") on a save record — pure, no DOM, no three.
//
//   Save (additive, optional; made on the first item — a Shire record's combat block only):
//     combat.artItems = { own: { [itemId]: plus 0…3 }, on: { [weaponId]: itemId }, got: { [sourceKey]: true } }
//   A record without it (every save before W-21d): nothing is bound — the hero's arts stay exactly the weapons' own.
//
//   artItemsOf(s) / ownedArtItems(s) / artPlusIn(s, id)
//   grantArtItem(s, id) → { ok, reason: unknown | campaign | owned }        a find / a purchase (state.js giveLoot)
//   grantArtSources(s) → [{ id, key }]   the mini-boss / cache sources that are done and not given yet (once each)
//   attachInfo(s, weaponId, itemId) → { ok, reason: unknown | notOwned | weapon | fit, grip }
//   attachArtItem(s, weaponId, itemId | null)   puts the item on the weapon (taken off any other one); null → the
//                                               weapon's own art again
//   attachedTo(s, weaponId) → itemId | null · itemWeapon(s, itemId) → weaponId | null
//   artUpgradeInfo(s, itemId, where) / upgradeArtItem(s, itemId, where)   +0 → +3 (data/art-items.js ART_PLUS)
//   fitsWeapon(itemId, weaponId) → { grip, home } | null
//   bindArtItems(f, s)   fighter.arts { class: art } + fighter.artPlus { art: { item, plus, rarity, mul, cd } } for the
//                        HELD main weapon (combat/weapons.js abilityOf, controller.js read them)
import { ART_ITEMS, ART_PLUS, ART_SOURCES, artPlusFx } from '../data/art-items.js';
import { artFit } from '../data/skills/arts.js';
import { WEAPONS } from '../data/weapons.js';
import { canPay, matSpend, placeOk } from './smith.js';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const peek = (s) => (s && isObj(s.combat) && isObj(s.combat.artItems) ? s.combat.artItems : null);

/** The record's art-item block (made on first use; additive). Null for a record without a combat block. */
export function artItemsOf(s) {
  if (!s || !isObj(s.combat)) return null;
  const c = s.combat;
  if (!isObj(c.artItems)) c.artItems = {};
  const b = c.artItems;
  if (!isObj(b.own)) b.own = {};
  if (!isObj(b.on)) b.on = {};
  if (!isObj(b.got)) b.got = {};
  return b;
}

export const ownedArtItems = (s) => Object.keys(peek(s)?.own || {}).filter((id) => ART_ITEMS[id]);
export const ownsArtItem = (s, id) => !!ART_ITEMS[id] && !!peek(s)?.own && id in peek(s).own;
export const artPlusIn = (s, id) => Math.max(0, Math.min(ART_PLUS.max, (peek(s)?.own?.[id] | 0) || 0));

/** A find or a purchase. */
export function grantArtItem(s, id) {
  if (!ART_ITEMS[id]) return { ok: false, reason: 'unknown', id };
  if (!s || s.campaign !== 'shire') return { ok: false, reason: 'campaign', id };
  const b = artItemsOf(s);
  if (!b) return { ok: false, reason: 'campaign', id };
  if (id in b.own) return { ok: false, reason: 'owned', id };
  b.own[id] = 0;
  return { ok: true, reason: null, id };
}

const sourceDone = (s, src) => {
  if (src.kind === 'mini') return !!s.roguelite?.minis?.[src.mini]?.defeated;
  if (src.kind === 'cache') return !!s.world?.caches?.[src.cache];
  return false; // 'shop': bought, never granted here
};
/** Gives every source's item whose mini-boss is down / cache is open (once; an owned item only sets the flag). */
export function grantArtSources(s) {
  if (!s || s.campaign !== 'shire' || !isObj(s.combat)) return [];
  const out = [];
  for (const src of ART_SOURCES) {
    if (peek(s)?.got?.[src.key] || !sourceDone(s, src)) continue;
    const b = artItemsOf(s);
    b.got[src.key] = true;
    if (grantArtItem(s, src.item).ok) out.push({ id: src.item, key: src.key });
  }
  return out;
}

/** Does the item fit the weapon (its class, artFit)? */
export function fitsWeapon(itemId, weaponId) {
  const it = ART_ITEMS[itemId];
  const w = WEAPONS[weaponId];
  if (!it || !w) return null;
  return artFit(it.art, w.class);
}

export function attachedTo(s, weaponId) {
  const id = peek(s)?.on?.[weaponId];
  return id && ownsArtItem(s, id) && fitsWeapon(id, weaponId) ? id : null;
}
export function itemWeapon(s, itemId) {
  const on = peek(s)?.on;
  if (!on) return null;
  for (const [wid, id] of Object.entries(on)) if (id === itemId) return wid;
  return null;
}

export function attachInfo(s, weaponId, itemId) {
  if (itemId === null) return { ok: !!WEAPONS[weaponId], reason: WEAPONS[weaponId] ? null : 'weapon', grip: null };
  if (!ART_ITEMS[itemId]) return { ok: false, reason: 'unknown', grip: null };
  if (!ownsArtItem(s, itemId)) return { ok: false, reason: 'notOwned', grip: null };
  if (!WEAPONS[weaponId]) return { ok: false, reason: 'weapon', grip: null };
  const fit = fitsWeapon(itemId, weaponId);
  if (!fit) return { ok: false, reason: 'fit', grip: null };
  return { ok: true, reason: null, grip: fit.grip };
}
/** Puts the item on the weapon (off any other weapon first); null takes the weapon's item off. */
export function attachArtItem(s, weaponId, itemId) {
  const u = attachInfo(s, weaponId, itemId);
  if (!u.ok) return u;
  const b = artItemsOf(s);
  if (itemId === null) {
    const prev = b.on[weaponId] || null;
    delete b.on[weaponId];
    return { ...u, previous: prev, moved: null };
  }
  const from = itemWeapon(s, itemId);
  if (from && from !== weaponId) delete b.on[from];
  const prev = b.on[weaponId] || null;
  b.on[weaponId] = itemId;
  return { ...u, previous: prev, moved: from && from !== weaponId ? from : null };
}

/** { ok, reason: unknown | notOwned | max | fire | place | material, plus, next, cost } */
export function artUpgradeInfo(s, itemId, where = {}) {
  const it = ART_ITEMS[itemId];
  if (!it) return { ok: false, reason: 'unknown', plus: 0, next: null, cost: [] };
  if (!ownsArtItem(s, itemId)) return { ok: false, reason: 'notOwned', plus: 0, next: null, cost: [] };
  const plus = artPlusIn(s, itemId);
  if (plus >= ART_PLUS.max) return { ok: false, reason: 'max', plus, next: null, cost: [] };
  const cost = ART_PLUS.steps[it.rarity][plus];
  const out = { plus, next: plus + 1, cost };
  if (!placeOk(ART_PLUS.where, where)) return { ...out, ok: false, reason: ART_PLUS.where === 'fire' ? 'fire' : 'place' };
  if (!canPay(s, cost)) return { ...out, ok: false, reason: 'material' };
  return { ...out, ok: true, reason: null };
}
export function upgradeArtItem(s, itemId, where = {}) {
  const u = artUpgradeInfo(s, itemId, where);
  if (!u.ok) return u;
  for (const [id, n] of u.cost) matSpend(s, id, n);
  artItemsOf(s).own[itemId] = u.next;
  return { ...u, level: u.next };
}

/** The held main weapon's item onto the fighter (a record without the block: nothing is touched). */
export function bindArtItems(f, s) {
  const b = peek(s);
  if (!f || !b) return null;
  const arts = {};
  const plus = {};
  const w = f.main;
  const id = w && w.id ? attachedTo(s, w.id) : null;
  if (id) {
    const it = ART_ITEMS[id];
    const p = artPlusIn(s, id);
    arts[w.class] = it.art;
    plus[it.art] = Object.freeze({ item: id, plus: p, rarity: it.rarity, ...artPlusFx(it.rarity, p) });
  }
  f.arts = arts;
  f.artPlus = plus;
  return id;
}
