// W-40g: the data of the Shire's two small interiors — the Golden Perch's taproom in Stock (Arany Sügér [ellenőrizendő])
// and Farmer Maggot's kitchen (Zsizsik gazda konyhája [ellenőrizendő]; FR I/4) — and the Golden Perch landlord's shop.
// Pure data (no three, no DOM): inns.js, stock.js, farm.js, area.js and the node QA (qa/areas/w40g.mjs) import it.
//
// THE BURIED INTERIOR [értelmezés — the W-40g brief: "door interact → short fade → interior; leave via the door"]: the
// exteriors stay the kit-shire buildings of W-40e (inn_perch, farmhouse); each door is an interaction that fades and puts
// the hero into a W-36 floor plan (src/world/interior.js, kit-hole / kit-common pieces: no new shader program) laid
// UNDER the map at the fixed world height FLOOR_Y. The physics' one-sided terrain (src/phys/heightcollide.js
// BELOW_TOLERANCE, the barrows' rule) ignores the hero there; the plan's camera volume carries a world-height range (so
// the hero on the surface above never "enters" it) and `noGuard` (no terrain guard: the camera stays in the room). The
// terrain round Stock / the farm is 0.9–5.5 m high (W-40e layout): the floor 30 m under the map keeps the 3/4 camera
// (≈ 9.5 m over the floor) ≥ 20 m under the ground.
//
// Coordinates: MAP metres (x east, y north), world X = x, Z = −y; headings: degrees clockwise from north.

/** The world height of the buried floors (both plans). */
export const FLOOR_Y = -30;

/**
 * The two plans (assets/interiors/shire/*.json; `at` = the plan origin, its south-west corner). The Golden Perch lies
 * under its own building (PERCH.at (1060, 582), 14.2 × 9.6 m); Maggot's kitchen 16 m north of the farmhouse, OUTSIDE the
 * farm's boundary (stock-data.js FARM_BOUNDS y ≤ 430 + the dogs' 1.5 m margin): the W-41a dogs judge "on the farm" by the
 * hero's map x / y only, so a blow swung in the kitchen must not count as one drawn on the farm.
 */
export const INNS = Object.freeze({
  perch: Object.freeze({
    id: 'golden-perch',
    url: 'assets/interiors/shire/golden-perch.json',
    at: Object.freeze([1053.2, 577.4]),
    size: Object.freeze([13.6, 9.0]),
    zone: 'M09in',
    // outside: the exterior door (W-40e PERCH.door) and where the hero stands after leaving (facing south, away)
    doorOut: Object.freeze([1060, 576.6]),
    standOut: Object.freeze({ at: Object.freeze([1060, 575.2]), yaw: 180 }),
    // inside: the closed front door's inner face (plan (6.8, 0)) and the arrival spot in front of it (facing north)
    doorIn: Object.freeze([1060, 577.9]),
    standIn: Object.freeze({ at: Object.freeze([1060, 578.6]), yaw: 0 }),
  }),
  kitchen: Object.freeze({
    id: 'maggot-kitchen',
    url: 'assets/interiors/shire/maggot-kitchen.json',
    at: Object.freeze([1062, 436]),
    size: Object.freeze([10, 6.4]),
    zone: 'M11in',
    doorOut: Object.freeze([1069.5, 414.6]),
    standOut: Object.freeze({ at: Object.freeze([1069.5, 413.0]), yaw: 180 }),
    doorIn: Object.freeze([1067.2, 436.5]),
    standIn: Object.freeze({ at: Object.freeze([1067.2, 437.2]), yaw: 0 }),
  }),
});
/** The dark floor round a buried plan (m beyond its walls): the 3/4 camera sees it, not the sky's lower half. */
export const PLINTH = Object.freeze({ margin: 16, color: '#120d09' });

/** The map box of a plan's rooms ([x0, y0, x1, y1]; `m` widens it). */
export function innBox(inn, m = 0) {
  return [inn.at[0] - m, inn.at[1] - m, inn.at[0] + inn.size[0] + m, inn.at[1] + inn.size[1] + m];
}
/** The buried plan whose rooms (+ m) hold the map point (null: none). */
export function innAt(x, y, m = 0) {
  for (const inn of Object.values(INNS)) {
    const b = innBox(inn, m);
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return inn;
  }
  return null;
}

/**
 * The places inside (map; from the plans: the Golden Perch's hearth at plan (0.72, 3.1) facing east, the bar at
 * (10.9, 3.2) along y; Maggot's hearth at (0.5, 3.2), the range at (4.2, 5.9), the table at (3.6, 2.6)).
 * TM-2b / TM-4 stand here now (W-40e: at the doors) — the rest, the faint and the travel put the hero inside.
 */
export const PERCH_IN = Object.freeze({
  hearth: Object.freeze([1054.4, 580.5]), //   the interaction (TM-2b lit / rest)
  stand: Object.freeze({ at: Object.freeze([1055.8, 580.5]), yaw: 270 }), // TM-2b's stand, facing the hearth
  bar: Object.freeze([1062.7, 580.6]), //       the landlord's errand + his shop (in front of the bar)
  landlord: Object.freeze([1065.3, 580.6, 270]), // the landlord behind the bar, facing west
});
export const KITCHEN_IN = Object.freeze({
  hearth: Object.freeze([1063.0, 439.2]),
  stand: Object.freeze({ at: Object.freeze([1063.8, 439.7]), yaw: 270 }), //  TM-4's stand, facing the hearth
  table: Object.freeze([1065.6, 437.9]), //     the supper (in front of the table's south side)
  wife: Object.freeze([1066.6, 441.1, 200]), // Mrs Maggot at the range
});
/** The old (W-40e) door stands of TM-2b / TM-4 — the W-61 map's baked travel points still name them (area.js alias). */
export const OLD_STANDS = Object.freeze({ 'TM-2b': Object.freeze([1060, 574.6]), 'TM-4': Object.freeze([1069.5, 412.6]) });

/** No entering while hunted: an enemy within this (m) out of its idle state keeps the door shut. */
export const ENTER_SAFE_R = 30;
/** The fade's hold (ms; QA: shorter). */
export const FADE_MS = 450;

/**
 * The Golden Perch landlord's shop [értelmezés: TERV-2 3.3 M09 "sör, ételek" — the W-40e note's open question 3]. Paid
 * in treasure like the wandering dwarf's (data.js SHOP: athelas 120, tow 15, pipe-weed 40): an inn's goods — food,
 * herbs from the kitchen garden, the simple things a traveller asks for. `n`: limited stock (the save counts it in
 * world.shire.stock.shop), null = unlimited. `desc`: the shop's description line (the herbs have none in ITEM_TEXT).
 * NOT sold: the lamp oil (the landlord's own errand wants it back). W-59: the "best beer" is sold now (MT-5 still gives 3).
 */
export const PERCH_SHOP = Object.freeze([
  Object.freeze({ id: 'honeyBread', kind: 'item', price: 45, n: 4 }),
  Object.freeze({ id: 'mushroom', kind: 'herb', price: 35, n: 3, desc: 'Zsizsik gazda gombája — a kocsmáros tőle veszi. Főzéshez.' }),
  Object.freeze({ id: 'thyme', kind: 'herb', price: 25, n: 5, desc: 'Kakukkfű a kocsma kertjéből. Főzéshez, gyógyfőzethez.' }),
  Object.freeze({ id: 'pipeWeed', kind: 'herb', price: 40, n: null, desc: 'Déli Farthing-i pipafű [ellenőrizendő] — egy pipányi nyugalom.' }),
  Object.freeze({ id: 'tow', kind: 'item', price: 15, n: null }),
  Object.freeze({ id: 'tinderbox', kind: 'item', price: 60, n: 1, needs: 'item' }),
  // W-59 (the user, 2026-11-26: "shop OK, beer with W-59"): the house's best beer — a belt drink (data/recipes.js DRINKS)
  // [B: 50 kincs a korsó, unlimited]
  Object.freeze({ id: 'bestBeer', kind: 'item', price: 50, n: null }),
]);

/** The prompts ({interact} = the glyph of the current device). */
export const PROMPTS6 = Object.freeze({
  perchEnter: '{interact} Belépsz az Arany Sügérbe',
  perchLeave: '{interact} Kimész az utcára',
  perchHearthFirst: '{interact} Leülsz a kandalló mellé',
  perchHearth: '{interact} Pihenés az Arany Sügér kandallójánál',
  landlord: '{interact} Kocsmáros: beszéd és vásárlás',
  oil: '{interact} Átadod a lámpaolajat a kocsmárosnak',
  kitchenEnter: '{interact} Belépsz a konyhába',
  kitchenLeave: '{interact} Kimész az udvarra',
  kitchenHearth: '{interact} Pihenés Zsizsik gazda tűzhelyénél',
  supper: '{interact} Asztalhoz ülsz',
  wife: '{interact} Szólsz Zsizsik gazdánéhoz',
});
/** The lines (own text) [értelmezés]. */
export const LINES6 = Object.freeze({
  hunted: 'Most nem mehetsz be — üldöznek.',
  perchIn: 'Az Arany Sügér ivója: alacsony gerendák, pipafüst, a kandallóban tűz.',
  kitchenIn: 'Zsizsik gazda konyhája: meleg, a tűzhelyen serpenyő sistereg; gombaillat.',
  shopTitle: 'Az Arany Sügér kocsmárosa',
  shopSub: 'kincsért',
  supperTitle: 'Vacsora Zsizsik gazdánál',
  // (FR I/4: the supper in Maggot's kitchen, the beer, and Mrs Maggot's basket of mushrooms — our words, not quoted)
  supper: 'Zsizsik gazdáné bőséges vacsorát tesz az asztalra: kenyér, vaj, sör, és egy nagy tál vajban pirított gomba. A gazda közben mesél — a fekete alakról, a kompról, a folyó menti ködről.',
  supperAgain: 'Az asztalon még ott a kenyér és a gombás tál maradéka.',
  wifeTitle: 'Zsizsik gazdáné',
  wife: Object.freeze([
    'Zsizsik gazdáné: „Egyél csak, van még a serpenyőben. Az uram gombájából mindig jut a vendégnek.”',
    'Zsizsik gazdáné: „A kutyák csak a tolvajokra haragszanak. Aki köszön, annak nincs mitől tartania.”',
    'Zsizsik gazdáné: „Ha a komp felé mész, vigyázz a töltésen: estére köd száll a folyóra.”',
  ]),
});

/** The additive save fields of W-40g (no version bump): world.shire.stock.shop, world.shire.farm.supper / wifeTalked. */
export const SAVE6 = Object.freeze({ stock: Object.freeze({ shop: Object.freeze({}) }), farm: Object.freeze({ supper: false, wifeTalked: 0 }) });
