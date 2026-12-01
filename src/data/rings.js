// W-55 (TERV-2 8.4, TERV-2b 5.3 — W-19c): the rings and the armour sets. Pure data.
//
// Lore rule (TERV-2 8.4): the canon's rings of power (the One, the Three, the Seven, the Nine) are NEVER items; our
// rings are plain jewellery with a modest, down-to-earth effect. Forbidden looks: a plain gold band in the Shire (it
// would recall the One), a blue stone (Vilya), a green stone (Barahir's ring). The names are descriptive (lower case,
// like data/items.js); [értelmezés] marks our own reading, [ellenőrizendő] a name to check.
//
// A ring:   { id, hu, metal, fx: [[modifier key, value] …], where (TERV placement, W-59 places it), note }
//           `fx` uses the keys of src/progression/modifiers.js MOD_DEFS — the same registry as the talents, so a ring is
//           read by exactly the systems a talent with that key is read by (no new per-frame code).
// A set:    { id, hu, pieces: [armour ids], bonus: { 2: fx, 3: fx } } (TERV-2b 5.2): the worn pieces of the body / head /
//           cloak slots are counted; a tier's fx apply from that count on (the 3-piece tier ADDS to the 2-piece one).

/** The ring slots (W-19c): two; the first opens when the first ring is picked up (the Shire), the second at Elrond. */
export const RING_SLOTS = 2;

const R = (id, hu, metal, fx, where, note = '') => Object.freeze({ id, hu, metal, fx: Object.freeze(fx.map((p) => Object.freeze(p))), where, note });

export const RINGS = Object.freeze({
  // --- the Shire (TERV-2 8.4 / TERV-2b 5.3)
  'copper-oak-ring': R('copper-oak-ring', 'rézgyűrű tölgylevéllel', 'copper', [['staminaRegenPct', 6]], 'M03 MT-1'),
  'took-signet-ring': R('took-signet-ring', 'ezüst pecsétgyűrű Tuk-címerrel', 'silver', [['fearRes', 15]], 'MO4 MT-5', '[értelmezés] a Tuk-címer'),
  'amber-silver-ring': R('amber-silver-ring', 'borostyánköves ezüstgyűrű', 'silver', [['poise', 8]], 'M10 MT-6'),
  'toll-iron-ring': R('toll-iron-ring', 'a vámos vasgyűrűje', 'iron', [['treasurePct', 15], ['droverSightMul', 1.1]], 'Ú-11', '[értelmezés] Lotho egyik „nagy embere” hordta'),
  'wolf-tooth-ring': R('wolf-tooth-ring', 'csontgyűrű farkasfoggal', 'bone', [['beastPct', 10]], 'Ú-12b', '[értelmezés]'),
  'ranger-mark-ring': R('ranger-mark-ring', 'kósza-jelölő gyűrű', 'steel', [['trackCd', -8]], 'M07 (a 6. kósza-rovás)', '[értelmezés] a kószák titkos jelei'),
  'dunadan-steel-ring': R('dunadan-steel-ring', 'dúnadán acélgyűrű', 'steel', [['coldRes', 15], ['athelasLeafPct', 10]], 'esküvések 6/6 vagy Sírbuckák', '[értelmezés]'),
  'orc-bone-ring': R('orc-bone-ring', 'az ork-főnök csont-karikája', 'bone', [['stancePct', 8], ['focusDecay', 1]], 'Ú-18'),
  // --- towards Rivendell
  'troll-bronze-ring': R('troll-bronze-ring', 'troll-kincs bronzgyűrűje', 'bronze', [['capacity', 4]], 'V03'),
  'elven-silver-ring': R('elven-silver-ring', 'tünde ezüstgyűrű', 'silver', [['firePct', 8]], 'VO1 VT-3', 'sima, rovás nélkül'),
  'bilbo-key-ring': R('bilbo-key-ring', 'kis rézgyűrű kulcs-mintával', 'copper', [['loreEvery2', 1]], 'V12 (a köpeny visszaadása után)', '[értelmezés] Bilbó ajándéka; nem arany, nem az Egy'),
  'moonstone-ring': R('moonstone-ring', 'völgyzugolyi holdkő-gyűrű', 'silver', [['focusMax', 15], ['invStartup', -2]], 'V12 Elrond, a Gázló után', '[értelmezés] nem kék, nem zöld kő'),
});
export const RING_IDS = Object.freeze(Object.keys(RINGS));

/** The ring of an id, or null. */
export const ring = (id) => (id && RINGS[id]) || null;

const S = (id, hu, pieces, bonus, where, note = '') => Object.freeze({
  id,
  hu,
  pieces: Object.freeze(pieces),
  bonus: Object.freeze(Object.fromEntries(Object.entries(bonus).map(([n, fx]) => [n, Object.freeze(fx.map((p) => Object.freeze(p)))]))),
  where,
  note,
});

/** TERV-2b 5.2. (The Vadon furs are cloak pieces, not a set: data/armour.js.) */
export const ARMOUR_SETS = Object.freeze({
  ranger: S('ranger', 'Kósza', ['ranger-garb', 'ranger-hood', 'grey-hooded-cloak'], { 2: [['crouchSightMul', 0.9]], 3: [['ambushMul', 1.1], ['trackRange', 4]] }, 'kezdő; a csuklya M07 MT-3'),
  drover: S('drover', 'Hajcsár', ['leather-vest', 'tollkeeper-helm', 'tarred-cloak'], { 2: [['poise', 10]], 3: [['fireAbsorbPct', 6], ['droverDisguise', 3]] }, 'M05, Ú-11, MO6', '[értelmezés]'),
  wanderer: S('wanderer', 'Megyei vándor', ['maggot-coat', 'buckland-cloak', 'straw-hat'], { 2: [['coldRes', 10]], 3: [['staminaRegenPct', 6], ['rainHearing', 1]] }, 'M11, MO3, M06'),
  dwarf: S('dwarf', 'Törp', ['dwarf-mail', 'dwarf-helm'], { 2: [['poise', 15], ['bluntAbsorbPct', 8]] }, 'V12 Glóin', '2 darabos készlet'),
  rivendell: S('rivendell', 'Völgyzugolyi', ['elven-shirt', 'rivendell-cloak', 'silver-fillet'], { 2: [['fearRes', 10]], 3: [['focusGainPct', 10], ['staminaRegenPct', 5]] }, 'V12, VO1'),
  cardolan: S('cardolan', 'Cardolani', ['cardolan-mail', 'bronze-circlet'], { 2: [['coldRes', 10]] }, 'Sírbuckák-szelet'),
});
export const SET_IDS = Object.freeze(Object.keys(ARMOUR_SETS));

/** The set an armour piece belongs to (id), or null. */
export const SET_OF = Object.freeze(Object.fromEntries(SET_IDS.flatMap((s) => ARMOUR_SETS[s].pieces.map((p) => [p, s]))));
