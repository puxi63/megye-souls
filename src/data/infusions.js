// W-59 (TERV-2b 5.1, 5.2; TERV-2 8.1): the smith's tables — the infusion branches of a weapon, the orc-iron substitute
// of the +1 / +2 steps, the armour upgrade +0 → +3, the leather sleeves' crafting and the Rider's broken hilt. Pure data;
// the rules: src/progression/smith.js, src/progression/armour-upgrade.js.
//
// Material ids of a cost row ([id, n]):
//   smithIron · ancientWork · westernShard · tow · lampOil   the save's `items` counters (data/items.js)
//   leather   "bőr és ín" — the roguelite block's material (W-58 first kills, W-42 elites) PLUS the `items.hideSinew`
//             counter of the W-41d drops: one material in two stores, counted and spent together (smith.js matHave)
//   orcIron   "ork-vas" — the roguelite block's material (W-58 first kills) plus `items.orcIron` (W-59 drops / caches)
//
// Where an action may be done (`where`): 'fire' — at any fire (the rest menu); 'TM-2' — at the Green Dragon's hearth
// (the wandering dwarf of TERV-2 8.6 [értelmezés: he does the fire infusion and the leather work]); 'smithy' — the
// Rivendell smith (V12, W-53: not built yet — the rows show, locked, with the reason).

/** The infusion branches (TERV-2b 5.1: from +3, one per weapon, changeable at the fire, the material is not returned). */
const I = (o) => Object.freeze({ ...o, cost: Object.freeze(o.cost.map((c) => Object.freeze(c))), fx: Object.freeze(o.fx) });
export const INFUSIONS = Object.freeze({
  // slash / pierce +10 %, Dexterity +1 letter, Strength −1 letter
  sharp: I({ id: 'sharp', hu: 'Éles', cost: [['smithIron', 2], ['leather', 1]], where: 'fire', fx: { types: Object.freeze(['slash', 'pierce']), mul: 1.1, dex: 1, str: -1 } }),
  // Strength +1 letter, stance damage +10 %, Dexterity −1 letter
  heavy: I({ id: 'heavy', hu: 'Nehéz', cost: [['smithIron', 3]], where: 'fire', fx: { str: 1, dex: -1, stanceMul: 1.1 } }),
  // +40 fire part (the Rider's fire weakness acts on this part only), the physical part −10 %
  fire: I({ id: 'fire', hu: 'Tüzes', cost: [['tow', 2], ['lampOil', 2]], where: 'TM-2', fx: { fireAp: 40, physMul: 0.9 } }),
  // TERV-2 8.1 "tünde-élezés": slash +10 %, orcs / wargs × 1.1
  elven: I({ id: 'elven', hu: 'Tünde-élezés', cost: [['ancientWork', 1]], where: 'smithy', fx: { types: Object.freeze(['slash']), mul: 1.1, bane: Object.freeze({ orc: 1.1, warg: 1.1 }) } }),
  // only on a westernesse blade: Ny× +0.2, the blade ward +10 s
  western: I({ id: 'western', hu: 'Nyugathoni', cost: [['westernShard', 1]], where: 'smithy', only: 'westernesse', fx: { nyPlus: 0.2, wardS: 10 } }),
});
export const INFUSION_IDS = Object.freeze(Object.keys(INFUSIONS));
/** An infusion needs at least this weapon level. */
export const INFUSE_FROM = 3;

/** TERV-2b 5.1: orc-iron, the cheap substitute of the +1 / +2 steps (level → orc-iron count). */
export const ORC_IRON_STEPS = Object.freeze({ 1: 4, 2: 6 });

/** TERV-2b 5.2 "Páncél-fejlesztés": +0 → +3, physical absorption +1 %-point per level; bőr és ín 2 / 3 / 5 (+3: + 1 smith's iron). */
export const ARMOUR_UPGRADE = Object.freeze({
  max: 3,
  perLevel: 0.01,
  where: 'fire', // [értelmezés: the TERV names no place — like the whetstone, at any fire]
  steps: Object.freeze([
    null,
    Object.freeze([Object.freeze(['leather', 2])]),
    Object.freeze([Object.freeze(['leather', 3])]),
    Object.freeze([Object.freeze(['leather', 5]), Object.freeze(['smithIron', 1])]),
  ]),
});

/** TERV-2b 5.2: the leather sleeves are made from 6 bőr és ín ("kovács" — the wandering dwarf at TM-2 [értelmezés]). */
export const CRAFTS = Object.freeze({
  'leather-sleeves': Object.freeze({ id: 'leather-sleeves', cost: Object.freeze([Object.freeze(['leather', 6])]), where: 'TM-2' }),
});

/** TERV-2 3.8 / 8.1: the Rider's broken hilt — the Rivendell smith "cleanses" it → 1 westernesse steel shard [értelmezés]. */
export const HILT = Object.freeze({ item: 'riderHilt', gives: Object.freeze(['westernShard', 1]), where: 'smithy' });

/** TERV-2b 5.1: a weapon art's level at the smith instead of tanulság (II = 1 ancient work; III = 2 + 2 tanulság) — V12. */
export const ART_AT_SMITH = Object.freeze({ 2: Object.freeze({ ancientWork: 1, lore: 0 }), 3: Object.freeze({ ancientWork: 2, lore: 2 }), where: 'smithy' });
