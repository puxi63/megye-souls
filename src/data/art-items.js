// W-21d (K-37; TERV-2 1.4 "a többi tárgyként cserélhető"; TERV-2b 3.1 "fegyver-képesség a fegyverhez kötött (W-21d
// tárgy cserélhető)"): the weapon arts as ITEMS — "harci fogás" [értelmezés: TERV-2 1.4 names the wandering dwarf's
// item a "fejszeforgatás-fogás", a descriptive name; the ranger's carved marks (kósza-rovás, TAN-xx) and the masters
// teach the others]. Pure data + two pure helpers; the rules: src/progression/art-items.js.
//
//   ART_ITEMS        { id, art (the art key of src/data/skills/arts.js), rarity: common | rare | legendary }
//   ART_PLUS         the item's own upgrade +0 → +3 at a fire (W-59 materials) — the costs per rarity
//   ART_SOURCES      where an item comes from: a mini-boss's first defeat (the save's roguelite.minis), a cache (the
//                    save's world.caches), a shop row — the Shire ones and the Rivendell road's (already live: they
//                    read existing flags, so W-52b / W-53 need not place anything for the mini / cache ones)
//   artPlusFx(rarity, plus) → { mul, cd }   the damage factor (MV ×) and the cooldown cut (frames)
//   artPlusRow(f, key, row) / artPlusCd(f, key)   the combat hook (controller.js): the row with its MV scaled and the
//                    cooldown cut of the art the held weapon carries (f.artPlus — none: the row itself, 0)
//
// The two axes of an art (no contradiction with W-34g): the art's LEVEL I → III (tanulság, TERV-2b 3.1 — the
// technique: new effects) is per art; the item's "+N" (this file — K-37 "fejlesztés a tűznél +0 → +3") is the
// refinement of one item: damage and cooldown only. TERV-2 1.4's smith numbers (+10 % / level, cd −0.5 s / level) are
// halved for the damage [B]: the levels already exist on top.

/** The rarity tiers (K-37: közönséges / ritka / legendás) — an inherent bonus on top of the +N. */
export const ART_RARITY = Object.freeze({
  common: Object.freeze({ mv: 0, cd: 0 }),
  rare: Object.freeze({ mv: 0.05, cd: 0 }),
  legendary: Object.freeze({ mv: 0.1, cd: 30 }),
});
export const ART_RARITY_ORDER = Object.freeze(['common', 'rare', 'legendary']);

/** The item upgrade: MV +5 % and cooldown −0.5 s (30 f) per step; at any fire; the cost rows per rarity [B]. */
const C = (...rows) => Object.freeze(rows.map((r) => Object.freeze(r.map((c) => Object.freeze(c)))));
export const ART_PLUS = Object.freeze({
  max: 3,
  mvPer: 0.05,
  cdPer: 30,
  where: 'fire', // [értelmezés: like the armour upgrade and the whetstone — any fire; K-37 "a tűznél"]
  steps: Object.freeze({
    //               +1                         +2                                          +3
    common: C([['smithIron', 2]], [['smithIron', 3]], [['ancientWork', 1]]),
    rare: C([['smithIron', 3]], [['smithIron', 2], ['ancientWork', 1]], [['ancientWork', 2]]),
    legendary: C([['ancientWork', 1]], [['ancientWork', 2]], [['westernShard', 1]]),
  }),
});

const RAR_HU = Object.freeze({ common: '', rare: ', ritka', legendary: ', legendás' });
const ART_HU = Object.freeze({ artKeepAway: 'távoltartó szúrás', artPackSweep: 'falka-söprés', artKnifeFan: 'késlegyező' });
/** `hu`: the loot / shop name ("harci fogás: <the art's name>[, rarity]" — lower case, TERV 1.5). */
const I = (id, art, rarity) => Object.freeze({ id, art, rarity, hu: `harci fogás: ${ART_HU[art]}${RAR_HU[rarity]}` });
/** The items. A variant of the same art is the same art at a higher rarity (no invented names — the art's own). */
export const ART_ITEMS = Object.freeze({
  'tch-keep-away': I('tch-keep-away', 'artKeepAway', 'common'),
  'tch-keep-away-l': I('tch-keep-away-l', 'artKeepAway', 'legendary'),
  'tch-pack-sweep': I('tch-pack-sweep', 'artPackSweep', 'common'),
  'tch-pack-sweep-r': I('tch-pack-sweep-r', 'artPackSweep', 'rare'),
  'tch-pack-sweep-l': I('tch-pack-sweep-l', 'artPackSweep', 'legendary'),
  'tch-knife-fan': I('tch-knife-fan', 'artKnifeFan', 'common'),
  'tch-knife-fan-r': I('tch-knife-fan-r', 'artKnifeFan', 'rare'),
});
export const ART_ITEM_IDS = Object.freeze(Object.keys(ART_ITEMS));

/**
 * Where the items come from. kind 'mini' — the first defeat of that mini-boss (roguelite.minis[mini].defeated);
 * 'cache' — that container opened (world.caches[cache]); 'shop' — a stock row (src/areas/shire/data.js SHOP; bought,
 * not granted here). `area`: 'shire' | 'road'. Given once (an old save whose mini / cache is done already gets it).
 */
const S = (o) => Object.freeze(o);
export const ART_SOURCES = Object.freeze([
  // the Shire (TERV-2b 3.2: the keep-away thrust "lándzsa / vasvilla; MO6", the pack sweep "fejsze; MO6" — TERV-2 1.4:
  // the wandering dwarf's "fejszeforgatás-fogás"; the knife fan "kósza-rovás TAN-03")
  S({ key: 'mini:drover-boss', item: 'tch-keep-away', kind: 'mini', mini: 'drover-boss', area: 'shire' }),
  S({ key: 'shop:tm2', item: 'tch-pack-sweep', kind: 'shop', area: 'shire' }),
  S({ key: 'mini:wolf-white-leader', item: 'tch-pack-sweep-r', kind: 'mini', mini: 'wolf-white-leader', area: 'shire' }),
  S({ key: 'cache:w59-m08', item: 'tch-knife-fan', kind: 'cache', cache: 'w59-m08', area: 'shire' }),
  // the Rivendell road (the late, stronger variants: a secret, the elites — K-37)
  S({ key: 'cache:w59-v03', item: 'tch-knife-fan-r', kind: 'cache', cache: 'w59-v03', area: 'road' }),
  S({ key: 'mini:orc-chief', item: 'tch-pack-sweep-l', kind: 'mini', mini: 'orc-chief', area: 'road' }),
  S({ key: 'mini:warg-grey-leader', item: 'tch-keep-away-l', kind: 'mini', mini: 'warg-grey-leader', area: 'road' }),
]);

/** The damage factor and the cooldown cut (frames) of an item of `rarity` at `plus`. */
export function artPlusFx(rarity, plus) {
  const R = ART_RARITY[rarity] || ART_RARITY.common;
  const p = Math.max(0, Math.min(ART_PLUS.max, plus | 0));
  return { mul: +(1 + R.mv + ART_PLUS.mvPer * p).toFixed(4), cd: R.cd + ART_PLUS.cdPer * p };
}

const PLUS_ROWS = new WeakMap(); // base row → Map(mul → the scaled row), built once per factor
/** The art's row with the item's damage factor (the fighter's f.artPlus[key]); unchanged without one. */
export function artPlusRow(f, key, row) {
  const p = f && f.artPlus ? f.artPlus[key] : null;
  if (!p || !row || !(p.mul > 1) || typeof row.MV !== 'number') return row;
  let m = PLUS_ROWS.get(row);
  if (!m) PLUS_ROWS.set(row, (m = new Map()));
  let r = m.get(p.mul);
  if (!r) m.set(p.mul, (r = Object.freeze({ ...row, MV: +(row.MV * p.mul).toFixed(4), artPlus: p.plus })));
  return r;
}
/** The cooldown change (frames, ≤ 0) of the art the item carries. */
export const artPlusCd = (f, key) => -((f && f.artPlus && f.artPlus[key] && f.artPlus[key].cd) || 0);
