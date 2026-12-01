// The starting kits of a new game (W-21e, K-49): after the difficulty the title offers a "Felszerelés" page — the
// equipment only, ER starting-class style (no class, no story change: the hero stays the ranger, `hero.kind`).
// Pure data. state.js newGame({ kit }) applies one over the ranger's START_KIT; the save keeps the id in `hero.kit`.
// A save WITHOUT `hero.kit` (every save made before W-21e, and every new game started without a kit — QA, bench,
// sandbox) is the old ranger kit exactly (START_KIT.ranger): additive, no version bump.
//
// attrs: the starting attributes of the kit. They always add up to the ranger's 52 points, so every kit starts at
// level 1 (state.js levelOf measures from the kit's own attrs). The numbers are [értelmezés] (K-49), tuned after the
// playtest. Every listed weapon / armour id must exist in data/weapons.js / data/armour.js (qa/ui/w21e.mjs checks).

/** The kit ids in the page's order (the first one is the default selection). */
export const KIT_IDS = Object.freeze(['kosza', 'felderito', 'harcos', 'vandor']);

export const KITS = Object.freeze({
  // (1) the ranger's own kit: sword + small round shield, the torch on the belt (K-49 "alap"). The round shield is
  // E-01's guaranteed drop (TERV 3.7): for this kit E-01 leaves the rusty ancient sword instead (`guaranteed`, the
  // TERV 5.1 "rozsdás ősi kard — Z04, sírhalott"; W-21e question 0).
  kosza: Object.freeze({
    id: 'kosza',
    right: Object.freeze(['ranger-sword', 'hunting-knife', null]),
    left: Object.freeze(['round-shield', 'torch', null]),
    body: 'ranger-garb',
    cloak: 'grey-hooded-cloak',
    attrs: Object.freeze({ vig: 10, end: 10, str: 12, dex: 11, wis: 9 }),
    spells: Object.freeze([]),
    guaranteed: Object.freeze({ 'E-01': 'rusty-ancient-sword' }),
  }),
  // (2) the scout: dagger + torch in hand, the light leather jerkin (W-kis-javitasok) — the lightest load (light rolls),
  // more dexterity. A felderítő save from before keeps its ranger garb (the kit is applied at the new game only).
  felderito: Object.freeze({
    id: 'felderito',
    right: Object.freeze(['hunting-knife', null, null]),
    left: Object.freeze(['torch', null, null]),
    body: 'leather-jerkin',
    cloak: 'grey-hooded-cloak',
    attrs: Object.freeze({ vig: 10, end: 11, str: 9, dex: 14, wis: 8 }),
    spells: Object.freeze([]),
  }),
  // (3) the warrior: mace + the medium (Cardolan) shield, the mail shirt — heavier, more vigour and strength
  harcos: Object.freeze({
    id: 'harcos',
    right: Object.freeze(['bronze-mace', null, null]),
    left: Object.freeze(['cardolan-shield', 'torch', null]),
    body: 'cardolan-mail',
    cloak: 'grey-hooded-cloak',
    attrs: Object.freeze({ vig: 12, end: 10, str: 14, dex: 8, wis: 8 }),
    spells: Object.freeze([]),
  }),
  // (4) the wanderer: sword + the wanderer's staff in the left hand, one spell (the staff light), more wisdom. The
  // starting staff teaches only its light; the other staff spells come with the staff found in the barrows (state.js)
  vandor: Object.freeze({
    id: 'vandor',
    right: Object.freeze(['ranger-sword', null, null]),
    left: Object.freeze(['wanderer-staff', 'torch', null]),
    body: 'ranger-garb',
    cloak: 'grey-hooded-cloak',
    attrs: Object.freeze({ vig: 10, end: 9, str: 10, dex: 10, wis: 13 }),
    spells: Object.freeze(['staff-light']),
  }),
});

/**
 * The kit's own guaranteed drop of an enemy (population id, e.g. 'E-01') — given when the area's TERV 3.7 guaranteed
 * drop is already in the kit (progression.js: until the hero owns it, like the area's own drops) — or null.
 */
export const kitGuaranteedDrop = (kitId, enemyId) => (kitId && KITS[kitId]?.guaranteed?.[enemyId]) || null;

/** A kit by id, or null (an unknown / missing id means the old default kit). */
export const kitOf = (id) => (id && KITS[id]) || null;

/** What a kit-owned weapon / armour found again in the world turns into (state.js giveLoot) [értelmezés]. */
export const KIT_DUPLICATE = Object.freeze({ id: 'smithIron', n: 2 });
