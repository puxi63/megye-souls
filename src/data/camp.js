// Camp and lantern upgrades (TERV-2b 1.5; W-34c), the roguelite currencies of the save (1.3) and the lanterns of the
// Shire (TERV-2 5. TM-1…TM-5). Pure data: no DOM, no three. Logic: src/progression/camp.js.
//
//   CAMP            the global camp upgrades T-1…T-8 (bought with treasure at a camp site, then working at every fire):
//                   tiers I–III, the price of each tier, the extra herb / item a tier asks for, the lantern after which
//                   the upgrade is offered, and the effect value per tier (index 0 = not bought)
//   LANTERN_UPS     the per-lantern upgrades L-1…L-4 ("őrtűz-jel"), one fire each, bought with treasure
//   LANTERNS        the Shire's lanterns / fires: name, zone, whether the camp can be bought there
//   HERBS           the herbs (TERV-2b 1.3: athelas, kakukkfű, keserű gyógyfű, gomba, kóc) and where each one is kept
//   MATERIALS_NEW   the new smithing materials (ork-vas, bőr és ín) beside the old ones (items.js)
//
// [értelmezés] (W-34c): the athelas-tő of T-1 is an `upgrade` item (it turns into flaskMax when picked up, items.js),
// so T-1 asks for a gathered athelas instead; T-2's "szárított gyógyfű-köteg" likewise → 2 kakukkfű. Each tier asks
// for the extra once.

const T = (o) => Object.freeze({ ...o, price: Object.freeze(o.price), value: Object.freeze(o.value), extra: o.extra ? Object.freeze(o.extra) : null });

export const CAMP = Object.freeze({
  t1: T({ id: 't1', code: 'T-1', hu: 'Kulacs-töltet', effect: 'flaskCharges', value: [0, 1, 2, 3], show: ['4', '5', '6', '7'], price: [150, 400, 900], extra: { herb: 'athelas', n: 1 }, opensAt: 'TM-2' }),
  t2: T({ id: 't2', code: 'T-2', hu: 'Kulacs-erő', effect: 'flaskPower', value: [0, 0.04, 0.08, 0.12], show: ['45 %', '49 %', '53 %', '57 %'], price: [120, 350, 800], extra: { herb: 'thyme', n: 2 }, opensAt: 'TM-2' }),
  t3: T({ id: 't3', code: 'T-3', hu: 'Késöv', effect: 'knives', value: [6, 8, 10, 12], show: ['6', '8', '10', '12'], price: [80, 250, 600], opensAt: 'TM-2' }),
  t4: T({ id: 't4', code: 'T-4', hu: 'Olajos tarisznya', effect: 'oilMax', value: [3, 4, 5, 6], show: ['3', '4', '5', '6'], price: [100, 300, 700], opensAt: 'TM-2' }),
  t5: T({ id: 't5', code: 'T-5', hu: 'Kósza-batyu', effect: 'kit', value: [0, 1, 2, 3], show: ['—', '+1 gomba-kosár', '+1 lámpaolaj', '+1 tüzes nyíl-köteg (6)'], price: [200, 500, 1000], opensAt: 'TM-3' }),
  t6: T({ id: 't6', code: 'T-6', hu: 'Tűz-főzés helyek', effect: 'recipes', value: [0, 1, 2, 3], show: ['0', '1 recept', '2', '3'], price: [150, 450, 900], opensAt: 'TM-2' }),
  t7: T({ id: 't7', code: 'T-7', hu: 'Zsákmány-szerencse', effect: 'lootLuck', value: [0, 0.05, 0.1, 0.15], show: ['0', '+5 % anyag', '+10 %', '+15 %'], price: [250, 600, 1200], opensAt: 'TM-4' }),
  t8: T({ id: 't8', code: 'T-8', hu: 'Kupac-jelző', effect: 'pileMarker', value: [0, 1, 2], show: ['—', 'jelző + irány', 'a kupac 2 ájulást kibír'], price: [200, 800], opensAt: 'TM-2' }),
});
export const CAMP_IDS = Object.freeze(Object.keys(CAMP));
export const campMax = (id) => CAMP[id]?.price.length ?? 0;

/** What the T-5 tiers put in the bag at each rest (cumulative). */
export const KIT_TIERS = Object.freeze([
  Object.freeze({}),
  Object.freeze({ mushroomBasket: 1 }),
  Object.freeze({ mushroomBasket: 1, lampOil: 1 }),
  Object.freeze({ mushroomBasket: 1, lampOil: 1, fireArrows: 6 }),
]);

export const LANTERN_UPS = Object.freeze({
  l1: Object.freeze({ id: 'l1', code: 'L-1', hu: 'Őrzött tűz', effect: 'guarded', radius: 25, price: 120, info: 'a tűz 25 m-es körében pihenéskor nem élednek újra az ellenfelek' }),
  l2: Object.freeze({ id: 'l2', code: 'L-2', hu: 'Kósza-rejtek', effect: 'stash', slots: 20, price: 80, info: 'láda a tűznél: 20 hely, a tüzek között közös' }),
  l3: Object.freeze({ id: 'l3', code: 'L-3', hu: 'Útjelző', effect: 'waymark', price: 60, info: 'a tűz fénye a következő kapu felé mutat; látszik a kapu célszintje' }),
  l4: Object.freeze({ id: 'l4', code: 'L-4', hu: 'Gyógyfű-ágyás', effect: 'herbBed', grow: Object.freeze({ athelas: 2, thyme: 3 }), max: Object.freeze({ athelas: 2, thyme: 3 }), price: 200, info: 'pihenésenként 2 athelas / 3 kakukkfű nő a tűz mellett (legfeljebb 2 / 3)' }),
});
export const LANTERN_UP_IDS = Object.freeze(Object.keys(LANTERN_UPS));

/**
 * The Shire's lanterns (TERV-2 5., the TM ids). `camp`: the camp upgrades can be bought here (TERV-2b 1.5: the Green
 * Dragon, Gildor's fire; Rivendell later). `gate`: the gate the lantern stands before (the waymark L-3 points to it).
 * `proto`: the W-PROTO mill lantern (proto/shire) — it stands in for the hub so that the camp is testable there; its
 * `stands` lists the lanterns it counts as lit for the camp's "opens at" rule.
 */
export const LANTERNS = Object.freeze({
  'TM-1': Object.freeze({ id: 'TM-1', hu: 'Zsákos-vég kandallója', zone: 'M01', camp: false, gate: 'k1' }),
  'TM-2': Object.freeze({ id: 'TM-2', hu: 'A Zöld Sárkány kandallója', zone: 'M05', camp: true, gate: 'k2' }),
  'TM-2b': Object.freeze({ id: 'TM-2b', hu: 'Az Arany Sügér kandallója', zone: 'M09', camp: false, gate: 'k6' }),
  'TM-3': Object.freeze({ id: 'TM-3', hu: 'Gildor tábortüze', zone: 'M08', camp: true, gate: 'k5' }),
  'TM-4': Object.freeze({ id: 'TM-4', hu: 'Zsizsik gazda konyhája', zone: 'M11', camp: false, gate: 'k6' }),
  'TM-5': Object.freeze({ id: 'TM-5', hu: 'A keleti stég lámpása', zone: 'M14', camp: false, gate: null }),
  // W-52a: the road to Rivendell (TERV-2 7.4 TV-1 / TV-2; src/areas/rivendell-road)
  'TV-1': Object.freeze({ id: 'TV-1', hu: 'A hídfő tábortüze', zone: 'V01', camp: false, gate: 'k7' }),
  'TV-2': Object.freeze({ id: 'TV-2', hu: 'A trollok régi tűzhelye', zone: 'V04', camp: false, gate: 'k8' }),
  // W-52b: the white stone at the game trail's foot (the set-piece's restart point) and the fire on the Ford's east bank
  'TV-3': Object.freeze({ id: 'TV-3', hu: 'A fehér kő a vadcsapás alján', zone: 'V08', camp: false, gate: null }),
  'TV-4': Object.freeze({ id: 'TV-4', hu: 'A keleti part tüze a Gázlónál', zone: 'V09', camp: false, gate: 'set' }),
  // W-53: the Rivendell hub (TERV-2 7.4 V12: the hearth of the Hall of Fire [ellenőrizendő] — hub III)
  'TV-5': Object.freeze({ id: 'TV-5', hu: 'A Tűzcsarnok kandallója', zone: 'V12', camp: false, gate: null }),
  'wp-mill': Object.freeze({ id: 'wp-mill', hu: 'A malom lámpása', zone: 'M04', camp: true, gate: 'k1', proto: true, stands: Object.freeze(['TM-2', 'TM-3', 'TM-4']) }),
});

/** Herbs (TERV-2b 1.3): `store` = where the count lives in the save ('items' = the old inventory, 'herbs' = new). */
export const HERBS = Object.freeze({
  athelas: Object.freeze({ id: 'athelas', hu: 'athelas', store: 'items' }),
  thyme: Object.freeze({ id: 'thyme', hu: 'kakukkfű', store: 'herbs' }),
  bitterHerb: Object.freeze({ id: 'bitterHerb', hu: 'keserű gyógyfű', store: 'herbs' }),
  mushroom: Object.freeze({ id: 'mushroom', hu: 'gomba', store: 'herbs' }),
  tow: Object.freeze({ id: 'tow', hu: 'kóc', store: 'items' }),
  // W-34h: pipe-weed (FR Prologue 2, Longbottom leaf) for the scent-masking salve — found / traded, never gathered
  pipeWeed: Object.freeze({ id: 'pipeWeed', hu: 'pipafű', store: 'herbs' }),
});
export const HERB_IDS = Object.freeze(Object.keys(HERBS));

/** The new materials (TERV-2b 1.3): kept in `roguelite.materials`; the old ones stay in `items` (items.js). */
export const MATERIALS_NEW = Object.freeze({
  orcIron: Object.freeze({ id: 'orcIron', hu: 'ork-vas' }),
  leather: Object.freeze({ id: 'leather', hu: 'bőr és ín' }),
});
export const MATERIALS_OLD = Object.freeze(['smithIron', 'ancientWork', 'westernShard', 'dwarfSteel']);
