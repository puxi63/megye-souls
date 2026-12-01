// Armour and garb (TERV 5.3; slots Test / Fej / Köpeny). Pure data. `absorb`: physical absorption (fraction); `res`:
// cold / sleep / fear resistance; `notes` describes the special effect (the AI reads the numeric fields when the
// perception code takes them over: `sightCrouch`, `stepHearing`, `wightNotice`).

export const ARMOUR_SLOTS = Object.freeze([
  Object.freeze({ id: 'body', hu: 'Test' }),
  Object.freeze({ id: 'head', hu: 'Fej' }),
  Object.freeze({ id: 'cloak', hu: 'Köpeny' }),
]);

/** W-55: a piece of the Shire / Rivendell (res = [cold, sleep, fear]; fx = the modifier pairs of its special effect). */
function A(id, hu, slot, weight, absorb, [cold, sleep, fear], where, fx = null, extra = {}) {
  const o = { id, hu, slot, weight, absorb, res: Object.freeze({ cold, sleep, fear }), where, ...extra };
  if (fx) o.fx = Object.freeze(fx.map((p) => Object.freeze(p)));
  return Object.freeze(o);
}

export const ARMOUR = Object.freeze({
  'ranger-garb': Object.freeze({ id: 'ranger-garb', hu: 'kósza-öltözet', slot: 'body', weight: 5, absorb: 0.06, res: Object.freeze({ cold: 10, sleep: 10, fear: 10 }) }),
  'grey-hooded-cloak': Object.freeze({ id: 'grey-hooded-cloak', hu: 'sötétszürke csuklyás köpeny', slot: 'cloak', weight: 1.5, absorb: 0.01, res: Object.freeze({ cold: 15, sleep: 0, fear: 5 }), sightCrouch: 0.7 }),
  // W-kis-javitasok (W-21e question 4): the scout's light body piece — lighter than the ranger garb, a little quieter
  // steps (stepHearing), less absorption [értelmezés; the name: ellenőrizendő]
  'leather-jerkin': Object.freeze({ id: 'leather-jerkin', hu: 'könnyű bőrmellény', slot: 'body', weight: 2.5, absorb: 0.04, res: Object.freeze({ cold: 5, sleep: 10, fear: 10 }), stepHearing: 0.85 }),
  'hobbit-garb': Object.freeze({ id: 'hobbit-garb', hu: 'hobbit-öltözet', slot: 'body', weight: 2, absorb: 0.03, res: Object.freeze({ cold: 5, sleep: 15, fear: 15 }), stepHearing: 0.6 }),
  'cardolan-mail': Object.freeze({ id: 'cardolan-mail', hu: 'cardolani láncing', slot: 'body', weight: 11, absorb: 0.14, res: Object.freeze({ cold: -10, sleep: 5, fear: 10 }) }),
  'bronze-circlet': Object.freeze({ id: 'bronze-circlet', hu: 'bronz sisak-abroncs', slot: 'head', weight: 2, absorb: 0.03, res: Object.freeze({ cold: 0, sleep: 0, fear: 10 }) }),
  'gold-circlet': Object.freeze({ id: 'gold-circlet', hu: 'arany abroncs', slot: 'head', weight: 0.5, absorb: 0, res: Object.freeze({ cold: 0, sleep: 0, fear: 0 }), wightNotice: 1.5, treasure: 40 }),
  // worn in phase 0 of the boss; overrides the body slot; removable
  'white-shroud': Object.freeze({ id: 'white-shroud', hu: 'fehér halotti ruha', slot: 'body', weight: 0.5, absorb: 0, res: Object.freeze({ cold: -30, sleep: -20, fear: 0 }), undeadNotice: 0.5 }),
  // W-55 (TERV-2 8.3, TERV-2b 5.2): the armour of the Shire and Rivendell. `fx` = [modifier key, value] pairs of the
  // piece's special effect (src/progression/modifiers.js — read only on a Shire record, like the talents); `where` is the
  // TERV placement (W-59 places the loot); `set` comes from data/rings.js ARMOUR_SETS. Pieces marked [új] are the
  // TERV-2b 5.2 new pieces: their res numbers are ours [B].
  'bilbo-cloak': A('bilbo-cloak', 'Bilbó vándorköpenye', 'cloak', 1, 0.01, [10, 5, 10], 'M01', [['crouchSightMul', 0.7], ['riderScentMul', 1.5]], { story: true }),
  'leather-vest': A('leather-vest', 'bőrmellény', 'body', 4, 0.07, [5, 5, 5], 'M05 kereskedő'),
  'buckland-cloak': A('buckland-cloak', 'bakföldi gyapjúköpeny', 'cloak', 1.5, 0.02, [20, 0, 5], 'MO3 MT-4'),
  'maggot-coat': A('maggot-coat', 'Zsizsik gazda viharkabátja', 'body', 5, 0.09, [15, 5, 10], 'M11 (ajándék)', [['rainHearing', 1]]),
  'dwarf-mail': A('dwarf-mail', 'törp lánc-ujjas', 'body', 8, 0.14, [-5, 5, 15], 'Glóin (vétel)'),
  'rivendell-cloak': A('rivendell-cloak', 'völgyzugolyi gyapjúköpeny', 'cloak', 1.2, 0.02, [25, 10, 15], 'V12 (Elrond)'),
  'elven-shirt': A('elven-shirt', 'tünde-szövésű ing', 'body', 1.5, 0.06, [15, 20, 20], 'VO1 (gyakorlás jutalma)', [['staminaRegenPct', 5]]),
  'tollkeeper-helm': A('tollkeeper-helm', 'a vámos sisakja', 'head', 2, 0.04, [0, 0, 5], 'Ú-11'),
  'white-wolf-pelt': A('white-wolf-pelt', 'fehér farkasbunda', 'cloak', 2, 0.03, [30, 0, 10], 'Ú-12b'),
  'warg-chief-pelt': A('warg-chief-pelt', 'a varg-vezér bundája', 'cloak', 2.5, 0.04, [30, 0, 15], 'Ú-22'),
  // [új] (TERV-2b 5.2): W-59 places them (the leather sleeves: the smith, 6 bőr és ín)
  'ranger-hood': A('ranger-hood', 'kósza-csuklya', 'head', 1, 0.02, [5, 0, 5], 'M07 MT-3'),
  'tarred-cloak': A('tarred-cloak', 'kátrányos köpönyeg', 'cloak', 2, 0.02, [10, 0, 0], 'MO6'),
  'straw-hat': A('straw-hat', 'szalmakalap', 'head', 0.5, 0, [0, 5, 0], 'M06'),
  'leather-sleeves': A('leather-sleeves', 'bőr-ujjas', 'body', 3, 0.06, [10, 5, 5], 'kovács (6 bőr és ín)'),
  'dwarf-helm': A('dwarf-helm', 'törp sisak', 'head', 3, 0.05, [0, 0, 10], 'V12 Glóin'),
  'silver-fillet': A('silver-fillet', 'ezüst hajpánt', 'head', 0.3, 0.01, [0, 10, 10], 'V12'),
});

/** The armour definition of an id, or null for an unknown / empty id. */
export function armour(id) {
  return (id && ARMOUR[id]) || null;
}
