// Loot from the remains (K-24, W-19b; TERV 3.7 "Gyakori zsákmány", 5.4, 5.5 slice economy). Pure data.
//
// A kill rolls each tier of its type once, independently: with probability `p` one entry of the tier's `pool` is
// picked by weight. Every picked entry becomes one ground item at the remains (K-20 glint, E / Y pickup, gone after
// `LOOT.lifeS` or on rest). `first`: the type's first kill in this save gives a guaranteed rare (plus the listed extra
// entries) instead of the rare roll. A pool entry is [weight, id, n]:
//   id  an ITEMS id (data/items.js: materials, consumables, treasure) or a WEAPONS / ARMOUR id (gear → `owned`)
//   n   count (treasure: count × the item's value goes to the kincs counter)
//
// Economy (TERV 5.5, 3.7 "Anyagmérleg"): drops give no xp, so the 8–10 levels of the slice are untouched. Upgrade
// materials and athelas are capped per save (`LOOT.budget`: what the drops may add over the fixed placed counts);
// past the cap an uncommon roll gives `LOOT.fallback` (treasure) instead. Gear is unique: a piece already owned (or
// already lying on the ground) is replaced by the fallback too. The 2h barrow-dead never drops its greatsword (E-16's
// guaranteed one at Z10 stays the place to find it); the guard's mail / circlet stay E-34 / E-35 / the boss's.
//
// Treasure names are descriptive (TERV 1.5): "circlets of gold" and rings are in the barrow treasure (FR I/8); the
// silver ring and the worn circlet as separate pieces are [értelmezés].

/** Rules of the ground items and the drop rolls. */
export const LOOT = Object.freeze({
  lifeS: 120, //         s on the ground, then it fades away (also: every rest / "Újra")
  cap: 8, //             live ground items at most; a new one pushes out the oldest
  pickup: 1.6, //        m (the W-19 pile's radius): "E / Y: Felvenni: …"
  spawnDelay: 45, //     frames after the death: the drop appears when the body has fallen (the remains)
  spread: 0.35, //       m between several items of one kill (around the remains)
  budget: Object.freeze({ smithIron: 3, athelas: 2 }), // max. added by drops per save (3.7: 11–13 placed iron → ≤ 16)
  fallback: 'silverRing', // what an exhausted budget / an owned piece of gear turns into
});

const T = (p, pool) => Object.freeze({ p, pool: Object.freeze(pool.map((e) => Object.freeze(e))) });

/** Common pool of the barrow-dead (K-24: tow, silver / gold treasure). */
const DEAD_COMMON = [[3, 'tow', 1], [2, 'silverRing', 1], [1, 'goldRing', 1]];
/** Uncommon pool (K-24: smith iron, athelas). */
const DEAD_UNCOMMON = [[3, 'smithIron', 1], [1, 'athelas', 1]];

/** W-13d: the brigands' common pool — stolen silver, tow, road bread [értelmezés]. */
const BRIGAND_COMMON = [[3, 'silverRing', 1], [2, 'tow', 1], [1, 'honeyBread', 1]];

/** W-13e: the orcs' common pool — plundered silver, scrap iron, tow [értelmezés]. */
const ORC_COMMON = [[3, 'silverRing', 1], [2, 'smithIron', 1], [2, 'tow', 1]];

/** Per enemy type (data/enemies/<type>.js `id`). Types missing here drop nothing (dummy). */
export const DROPS = Object.freeze({
  'barrowdead-shield': Object.freeze({
    common: T(0.3, DEAD_COMMON),
    uncommon: T(0.1, DEAD_UNCOMMON),
    // its own gear (TERV 6.1: gold circlet, sword at the side, shield; 5.1: rozsdás ősi kard "Z04, sírhalott")
    rare: T(0.04, [[2, 'round-shield', 1], [2, 'rusty-ancient-sword', 1], [1, 'rusty-barrow-dagger', 1], [1, 'wornCirclet', 1]]),
  }),
  'barrowdead-2h': Object.freeze({
    common: T(0.35, DEAD_COMMON),
    uncommon: T(0.12, DEAD_UNCOMMON),
    rare: T(0.05, [[2, 'rusty-ancient-sword', 1], [1, 'rusty-barrow-dagger', 1], [1, 'wornCirclet', 1]]),
  }),
  // the one-off elite (D-43): its first (and in the sandbox only) kill gives a guaranteed rare
  'barrowdead-guard': Object.freeze({
    common: T(0.5, [[2, 'silverRing', 1], [2, 'goldRing', 1], [1, 'goldChain', 1]]),
    uncommon: T(0.25, DEAD_UNCOMMON),
    rare: T(0.25, [[2, 'wornCirclet', 1], [1, 'rusty-ancient-sword', 1]]),
    first: Object.freeze({ rare: true, extra: Object.freeze([]) }),
  }),
  // the night elite: the first kill — a guaranteed rare + 3 gold rings (TERV 3.7 FE 11); later kills are cheaper (40 xp)
  wight: Object.freeze({
    common: T(0.5, [[1, 'goldRing', 1], [1, 'silverRing', 1]]),
    uncommon: T(0.15, [[1, 'athelas', 1], [1, 'smithIron', 1]]),
    rare: T(0.08, [[1, 'wornCirclet', 1]]),
    first: Object.freeze({ rare: true, extra: Object.freeze([Object.freeze([1, 'goldRing', 3])]) }),
  }),
  // tiny: TERV 3.7 "kúszó kar: 10 % arany gyűrű"
  crawlhand: Object.freeze({ common: T(0.1, [[1, 'goldRing', 1]]) }),
  // W-13d (K-48 / K-52): the brigand band — living men with a robber's purse: stolen silver, road food, a little
  // iron; the rare is the band's own loot (gold) or, for the knife man, a spare knife (unique gear: owned → the fallback)
  'brigand-knife': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.1, [[2, 'tow', 2], [1, 'smithIron', 1]]),
    rare: T(0.04, [[2, 'goldRing', 1], [1, 'hunting-knife', 1]]),
  }),
  'brigand-club': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.12, [[2, 'honeyBread', 1], [1, 'smithIron', 1]]),
    rare: T(0.04, [[1, 'goldRing', 1]]),
  }),
  'brigand-spear': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.15, [[2, 'smithIron', 1], [1, 'tow', 2]]),
    rare: T(0.05, [[2, 'goldRing', 1], [1, 'goldChain', 1]]),
  }),
  // the heavy carries the band's take
  'brigand-maul': Object.freeze({
    common: T(0.6, [[2, 'silverRing', 2], [1, 'goldRing', 1], [1, 'honeyBread', 1]]),
    uncommon: T(0.25, [[2, 'smithIron', 1], [1, 'athelas', 1]]),
    rare: T(0.1, [[2, 'goldChain', 1], [1, 'silverBrooch', 1]]),
  }),
  'brigand-archer': Object.freeze({
    common: T(0.35, BRIGAND_COMMON),
    uncommon: T(0.1, [[2, 'tow', 2], [1, 'athelas', 1]]),
    rare: T(0.03, [[1, 'goldRing', 1]]),
  }),
  // W-13e (K-48): the orc raiders — plunder from the road and the farms (silver, iron, tow) [értelmezés]; no food
  // (orc fare is not for the hero), the big one carries the band's take
  'orc-small': Object.freeze({
    common: T(0.35, ORC_COMMON),
    uncommon: T(0.08, [[2, 'smithIron', 1], [1, 'tow', 2]]),
    rare: T(0.03, [[1, 'goldRing', 1]]),
  }),
  'orc-big': Object.freeze({
    common: T(0.55, [[2, 'silverRing', 2], [1, 'goldRing', 1], [1, 'smithIron', 1]]),
    uncommon: T(0.2, [[2, 'smithIron', 1], [1, 'athelas', 1]]),
    rare: T(0.08, [[2, 'goldChain', 1], [1, 'silverBrooch', 1]]),
  }),
  'orc-archer': Object.freeze({
    common: T(0.3, ORC_COMMON),
    uncommon: T(0.08, [[2, 'tow', 2], [1, 'smithIron', 1]]),
    rare: T(0.03, [[1, 'goldRing', 1]]),
  }),
  // W-41d (the coordinator's hand-over from W-41b; TERV-2 5.2, TERV-2b 4.3): the drovers. The five outfit variants keep
  // their brigand twin's purse (copies; since W-41d a drover's kill counts and drops under its own id); the three new
  // ones carry what their trade needs [értelmezés on the treasure picks]
  'drover-knife': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.1, [[2, 'tow', 2], [1, 'smithIron', 1]]),
    rare: T(0.04, [[2, 'goldRing', 1], [1, 'hunting-knife', 1]]),
  }),
  'drover-club': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.12, [[2, 'honeyBread', 1], [1, 'smithIron', 1]]),
    rare: T(0.04, [[1, 'goldRing', 1]]),
  }),
  'drover-spear': Object.freeze({
    common: T(0.4, BRIGAND_COMMON),
    uncommon: T(0.15, [[2, 'smithIron', 1], [1, 'tow', 2]]),
    rare: T(0.05, [[2, 'goldRing', 1], [1, 'goldChain', 1]]),
  }),
  'drover-maul': Object.freeze({
    common: T(0.6, [[2, 'silverRing', 2], [1, 'goldRing', 1], [1, 'honeyBread', 1]]),
    uncommon: T(0.25, [[2, 'smithIron', 1], [1, 'athelas', 1]]),
    rare: T(0.1, [[2, 'goldChain', 1], [1, 'silverBrooch', 1]]),
  }),
  'drover-archer': Object.freeze({
    common: T(0.35, BRIGAND_COMMON),
    uncommon: T(0.1, [[2, 'tow', 2], [1, 'athelas', 1]]),
    rare: T(0.03, [[1, 'goldRing', 1]]),
  }),
  // Ú-2 (TERV-2 5.2): 20 % treasure, 10 % lamp oil; ME-08's first kill: the pitchfork (the weapon id is W-59's — until
  // then the first kill gives the rare roll, a gold ring)
  'drover-fork': Object.freeze({
    common: T(0.2, [[2, 'silverRing', 2], [1, 'goldRing', 1]]),
    uncommon: T(0.1, [[1, 'lampOil', 1]]),
    rare: T(0.03, [[1, 'goldRing', 1]]),
  }),
  // Ú-6 (TERV-2b 4.3): 25 % lamp oil, 15 % tow × 2, 10 % treasure 15–30
  'drover-torch': Object.freeze({
    common: T(0.25, [[1, 'lampOil', 1]]),
    uncommon: T(0.15, [[1, 'tow', 2]]),
    rare: T(0.1, [[2, 'silverRing', 2], [1, 'goldRing', 1]]),
  }),
  // Ú-7 (TERV-2b 4.3): 20 % hide and sinew, 10 % treasure
  'drover-lasso': Object.freeze({
    common: T(0.2, [[1, 'hideSinew', 1]]),
    uncommon: T(0.1, [[2, 'silverRing', 2], [1, 'goldRing', 1]]),
  }),
  // W-41d Ú-8 the hound: 10 % hide and sinew
  hound: Object.freeze({ common: T(0.1, [[1, 'hideSinew', 1]]) }),
  // W-41d Ú-9 the southern spy: ALWAYS the folded report (a lore fragment) + treasure 20–40
  spy: Object.freeze({
    common: T(1, [[1, 'spyReport', 1]]),
    uncommon: T(1, [[2, 'silverRing', 2], [2, 'goldRing', 1], [1, 'wornCirclet', 1]]),
  }),
  // W-25b: the Black Rider defeated (once in the slice) — a big reward [értelmezés]: everything is guaranteed at the
  // first (and only) kill — gold and the green-stone brooch, two smith's irons (the budget's fallback past the cap)
  rider: Object.freeze({
    common: T(1, [[1, 'goldChain', 2]]),
    uncommon: T(1, [[1, 'smithIron', 2]]),
    rare: T(1, [[1, 'silverBrooch', 1]]),
    first: Object.freeze({ rare: true, extra: Object.freeze([Object.freeze([1, 'goldRing', 3]), Object.freeze([1, 'wornCirclet', 1]), Object.freeze([1, 'athelas', 1])]) }),
  }),
  // summoned (the wight's false memory, 0 xp): nothing
  shade: null,
  dummy: null,
});

export const TIERS = Object.freeze(['common', 'uncommon', 'rare']);

// ---------------------------------------------------------------------------------------------------------------------
// W-59 (TERV-2b 5.5 "Ismétlődő ölés", 1.3 ork-vas; TERV-2 11.1 / 11.2): the CAMPAIGN's kill rewards beyond the Shire's
// own table (src/areas/shire/loot.js: the drovers, the wolves) — the Rivendell road's families. The campaign record
// has no ground loot: the rewards go straight into the pack with a toast (src/progression/rewards.js).
//
//   FIELD_DROPS[type]  rows { p, id, n } (an item / material) or { p, treasure: [lo, hi] }, each rolled on its own
//   (the wargs' rows come from their sheets' `loot` — data/enemies/warg*.js, read by rewards.js — not from here)
//   WARG_TREASURE      the treasure of a warg's `loot.treasure` roll [B]
//   GEAR_ALIAS         an enemy sheet's reward id → the item / armour id (the warg-leader's pelt is W-55's 'warg-chief-pelt')
//   REWARD_IS_HOARD    a sheet whose `reward` is a guarded container of its area (not given at the kill): the tower
//                      troll's reward IS the troll-hoard (rivendell-road features.js 'hoard': opens after its death)
const FR = (rows) => Object.freeze(rows.map((r) => Object.freeze({ ...r, ...(r.treasure ? { treasure: Object.freeze(r.treasure) } : {}) })));
export const FIELD_DROPS = Object.freeze({
  // the orcs of the road: ork-vas (the +1 / +2 substitute "Völgyzugoly felé"), some plunder [B]
  'orc-small': FR([{ p: 0.35, id: 'orcIron', n: 1 }, { p: 0.1, treasure: [10, 30] }]),
  'orc-archer': FR([{ p: 0.3, id: 'orcIron', n: 1 }, { p: 0.1, id: 'tow', n: 1 }]),
  'orc-big': FR([{ p: 0.6, id: 'orcIron', n: 2 }, { p: 0.2, treasure: [20, 40] }, { p: 0.05, id: 'smithIron', n: 1 }]),
  // --- W-51c begin: the new orcs (TERV-2b 4.3 "Zsákmány"; the treasure ranges [B]); the chief's 3 orc-iron (its
  // reward, TERV "3 ork-vas") — it is killed once (gate K8+), so the row is certain
  'orc-scout': FR([{ p: 0.2, id: 'orcIron', n: 1 }, { p: 0.05, treasure: [10, 30] }]),
  'orc-shield': FR([{ p: 0.25, id: 'orcIron', n: 1 }, { p: 0.1, treasure: [15, 35] }]),
  'orc-torch': FR([{ p: 0.2, id: 'tow', n: 2 }, { p: 0.15, id: 'orcIron', n: 1 }]),
  'orc-chief': FR([{ p: 1, id: 'orcIron', n: 3 }]),
  // --- W-51c end
  // --- W-51d begin: the wolf-rider's warg (TERV-2b Ú-19 "varg: 25 % kóc, 10 % bőr és ín"; the rider is a small orc: its row)
  wolfrider: FR([{ p: 0.25, id: 'tow', n: 1 }, { p: 0.1, id: 'hideSinew', n: 1 }]),
  // --- W-51d end
});
export const WARG_TREASURE = Object.freeze([15, 40]);
export const GEAR_ALIAS = Object.freeze({ 'warg-leader-pelt': 'warg-chief-pelt', trollHoardBlade: 'troll-hoard-blade', trollHoardRing: 'troll-bronze-ring' });
export const REWARD_IS_HOARD = Object.freeze({ 'troll-tower': 'hoard' });
//   KILL_MINIS        the mini-bosses whose `mini.reward` the kill handler gives (the Shire's minis are bound to an
//                     encounter — src/actors/minis/encounter.js gives theirs; the road's Ú-22 has none)
export const KILL_MINIS = Object.freeze({ 'warg-grey-leader': true, 'orc-chief': true /* W-51c */ });
