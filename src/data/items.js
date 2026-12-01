// Items of the slice (TERV 5.4, 3.7; K-06): consumables, belt tools, upgrade materials and treasure. Pure data.
// `hu` is the UI name (descriptive, lower case — TERV 1.5; proper names only from data/names.js). The save keeps
// counts in `items` (TERV 8.5) under the `key` of each entry; weapons and armour are kept by id in `owned`.
//
// kinds: 'consumable' (a quick slot can hold it), 'belt' (a tool, never used up unless it has charges), 'material'
// (weapon upgrades), 'upgrade' (a permanent hero upgrade used at once), 'treasure' (kincs value on pickup), 'key'.

/** The herb flask (TERV 5.4): 4 charges (max 6), 45 % max HP (max 60 %), refilled at the fire; 42 f (frames.js). */
export const FLASK = Object.freeze({ charges: 4, maxCharges: 6, heal: 0.45, perPower: 0.04, maxHeal: 0.6 });

/** Athelas (TERV 5.4): 25 % HP at once + 25 % over 10 s; cold, sleep, fear → 0; ranger-lore × 1.5; 60 f. */
export const ATHELAS = Object.freeze({ now: 0.25, over: 0.25, overFrames: 600, rangerLore: 1.5 });

/** Honey bread (TERV 5.4): 20 % HP over 5 s, only out of combat. */
export const HONEY_BREAD = Object.freeze({ over: 0.2, overFrames: 300 });

/** The torch (K-23): fuel seconds of one lighting (data/weapons.js torch.burnSeconds) and the belt light factor. */
export const TORCH = Object.freeze({ fuelS: 300, beltLight: 0.5 });

export const ITEMS = Object.freeze({
  flask: Object.freeze({ id: 'flask', key: null, hu: 'gyógyfüves kulacs', kind: 'consumable', quick: true }),
  athelas: Object.freeze({ id: 'athelas', key: 'athelas', hu: 'athelas', kind: 'consumable', quick: true }),
  honeyBread: Object.freeze({ id: 'honeyBread', key: 'honeyBread', hu: 'mézes kenyér', kind: 'consumable', quick: true }),
  tow: Object.freeze({ id: 'tow', key: 'tow', hu: 'kóc', kind: 'material' }),
  tinderbox: Object.freeze({ id: 'tinderbox', key: 'tinder', hu: 'tűzszerszám', kind: 'belt', charges: 3 }),
  whetstone: Object.freeze({ id: 'whetstone', key: null, hu: 'köszörűkő', kind: 'belt' }),
  rope: Object.freeze({ id: 'rope', key: null, hu: 'kötél', kind: 'belt' }),
  athelasRoot: Object.freeze({ id: 'athelasRoot', key: null, hu: 'athelas-tő', kind: 'upgrade', effect: 'flaskMax' }),
  herbBundle: Object.freeze({ id: 'herbBundle', key: null, hu: 'szárított gyógyfű-köteg', kind: 'upgrade', effect: 'flaskPower' }),
  smithIron: Object.freeze({ id: 'smithIron', key: 'smithIron', hu: 'kovácsvas', kind: 'material' }),
  ancientWork: Object.freeze({ id: 'ancientWork', key: 'ancientWork', hu: 'ősi kovácsmunka', kind: 'material' }),
  westernShard: Object.freeze({ id: 'westernShard', key: 'westernShard', hu: 'nyugathoni acélszilánk', kind: 'material' }),
  dwarfSteel: Object.freeze({ id: 'dwarfSteel', key: 'dwarfSteel', hu: 'törp acél', kind: 'material' }),
  goldRing: Object.freeze({ id: 'goldRing', key: null, hu: 'arany gyűrű', kind: 'treasure', value: 30 }),
  goldChain: Object.freeze({ id: 'goldChain', key: null, hu: 'arany lánc', kind: 'treasure', value: 50 }),
  silverBrooch: Object.freeze({ id: 'silverBrooch', key: null, hu: 'zöld köves ezüst melltű', kind: 'treasure', value: 60 }),
  // W-19b drops (data/drops.js; descriptive names [ellenőrizendő]: rings and gold circlets of the barrow treasure, FR I/8)
  silverRing: Object.freeze({ id: 'silverRing', key: null, hu: 'ezüst gyűrű', kind: 'treasure', value: 10 }),
  wornCirclet: Object.freeze({ id: 'wornCirclet', key: null, hu: 'kopott arany abroncs', kind: 'treasure', value: 40 }),
  // W-41d (TERV-2 5.2 / TERV-2b 4.3 drops of the drovers, the hound and the spy; additive save keys in `items`):
  //   lampOil     the thrOil throwable's stock (the throw itself: W-59) · hideSinew  a crafting material ("bőr és ín")
  //   spyReport   the southern spy's folded report — a lore fragment (TERV-2b Ú-9: 3 = 1 tanulság; the conversion
  //               on pickup is state.js giveLoot's — handed over, see NOTES-W41d) [értelmezés]
  lampOil: Object.freeze({ id: 'lampOil', key: 'lampOil', hu: 'lámpaolaj', kind: 'material' }),
  hideSinew: Object.freeze({ id: 'hideSinew', key: 'hideSinew', hu: 'bőr és ín', kind: 'material' }),
  spyReport: Object.freeze({ id: 'spyReport', key: 'spyReport', hu: 'összehajtott jelentés', kind: 'material' }),
  // W-40b (TERV-2 8.6: the wandering dwarf sells them by ten): arrows for the hunting bow of W-17e — kept until a bow exists
  arrows: Object.freeze({ id: 'arrows', key: 'arrows', hu: 'nyíl', kind: 'material' }),
  // W-17e (TERV-2b 3.6 #33 herbTowArrow: 1 tow + 3 arrows → 3): the tow arrows, cooked at a fire — the bow's fire shot
  fireArrows: Object.freeze({ id: 'fireArrows', key: 'fireArrows', hu: 'kóc-nyíl', kind: 'material' }),
  // W-59 (TERV-2b 1.3 / 5.1, TERV-2 8.5 / 3.8; additive save keys in `items`):
  //   orcIron       "ork-vas" — the cheap substitute of the +1 / +2 steps (the road's orcs; also kept in the roguelite
  //                 block by the W-58 first kills — src/progression/smith.js counts both)
  //   bestBeer      "a legjobb sör" (the Golden Perch: MT-5 ×3, the landlord's shop) — a belt drink: stamina regen +15 %
  //                 for 60 s (data/recipes.js DRINKS; the effect: src/combat/dishes.js)
  //   riderHilt     the Rider's broken hilt (the ferry boss's full defeat — W-43b grants it): the Rivendell smith
  //                 cleanses it into a westernesse steel shard (smith.js cleanseHilt)
  //   ferryLantern  the ferry lantern (the ferry boss driven off — W-43b grants it): a left-hand light [the light itself
  //                 is W-43b's / the weapons' work; the item is the record of owning it]
  orcIron: Object.freeze({ id: 'orcIron', key: 'orcIron', hu: 'ork-vas', kind: 'material' }),
  bestBeer: Object.freeze({ id: 'bestBeer', key: 'bestBeer', hu: 'a legjobb sör', kind: 'consumable' }),
  riderHilt: Object.freeze({ id: 'riderHilt', key: 'riderHilt', hu: 'a Lovas törött kardmarkolata', kind: 'key' }),
  ferryLantern: Object.freeze({ id: 'ferryLantern', key: 'ferryLantern', hu: 'a komp lámpása', kind: 'key' }),
  // W-53 (TERV-2 8.5; additive save key in `items`): Elrond's cordial — a belt drink (data/recipes.js DRINKS.miruvor)
  miruvor: Object.freeze({ id: 'miruvor', key: 'miruvor', hu: 'miruvor', kind: 'consumable' }),
});

/** The quick-item cycle (d-pad down / wheel): consumables the hero can drink / eat with the item button. */
export const QUICK_ITEMS = Object.freeze(['flask', 'athelas', 'honeyBread']);

/**
 * The starting kit (TERV 3.7, the ranger): sword, hunting knife, torch, ranger garb, dark grey hooded cloak, flask (4),
 * 1 athelas, tinderbox (3 charges), whetstone.
 */
export const START_KIT = Object.freeze({
  ranger: Object.freeze({
    right: Object.freeze(['ranger-sword', 'hunting-knife', null]),
    left: Object.freeze(['torch', null, null]),
    body: 'ranger-garb',
    head: null,
    cloak: 'grey-hooded-cloak',
    belt: Object.freeze(['tinderbox', 'whetstone']),
    owned: Object.freeze(['ranger-sword', 'hunting-knife', 'torch', 'ranger-garb', 'grey-hooded-cloak']),
    items: Object.freeze({ flaskMax: 4, flaskPower: 0, athelas: 1, honeyBread: 0, tow: 0, tinder: 3, smithIron: 0, ancientWork: 0, westernShard: 0, dwarfSteel: 0 }),
    quick: Object.freeze(['flask', 'athelas', null, null]),
  }),
  hobbit: Object.freeze({
    right: Object.freeze(['kitchen-knife', null, null]),
    left: Object.freeze(['torch', null, null]),
    body: 'hobbit-garb',
    head: null,
    cloak: null,
    belt: Object.freeze(['tinderbox']),
    owned: Object.freeze(['kitchen-knife', 'torch', 'hobbit-garb']),
    items: Object.freeze({ flaskMax: 4, flaskPower: 0, athelas: 0, honeyBread: 0, tow: 0, tinder: 3, smithIron: 0, ancientWork: 0, westernShard: 0, dwarfSteel: 0 }),
    quick: Object.freeze(['flask', null, null, null]),
  }),
});

/** Flask charges and heal fraction from the save's `items` (athelas roots / herb bundles applied). */
export function flaskOf(items) {
  const charges = Math.min(FLASK.maxCharges, Math.max(0, items?.flaskMax ?? FLASK.charges));
  const heal = Math.min(FLASK.maxHeal, FLASK.heal + FLASK.perPower * Math.max(0, items?.flaskPower ?? 0));
  return { charges, heal };
}
