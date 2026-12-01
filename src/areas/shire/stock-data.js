// W-40e: the data of the Shire's fifth part — M09 the Stock road and Stock (Tuskó [ellenőrizendő]) with the Golden Perch
// (Arany Sügér, TM-2b, MO4 / MT-5) and the toll bridge over the Stock-brook (Ú-11 the tollman, W-41e), M10 the Marish
// (Mocsárvidék: dykes, wet ditches, reeds, pollard willows, the stuck cart, MT-6 the sunk punt, RM-5 the sluice gate)
// and M11 Farmer Maggot's farm (Zsizsik gazda tanyája: the house, the barn, the mushroom field, the dogs Ú-1, TM-4, MT-7,
// RM-6 the back gate) — TERV-2 2.2 rows 7–8, 3.3 M09–M11, 3.4 RM-5 / RM-6, 3.6 ME-09…ME-14 / ME-W1 / ME-D1…D3, 3.7
// TM-2b / TM-4 / MT-5…MT-7, 3.8 the M09–M11 loot, 4.2 the M09–M11 art rows. ONE source for the area modules
// (stock.js, marish.js, farm.js), the layout / props generator (tools/shire/gen-stock.mjs) and the QA
// (qa/areas/w40e.mjs). Pure data + geometry (no three, no DOM).
//
// Coordinates: MAP metres (x east, y north; TERV-2 3.3), world X = x, Z = −y. Headings: degrees clockwise from north.
// Canon (FR I/4): Farmer Maggot, his wife, his dogs (Grip, Fang, Wolf — the Hungarian names [ellenőrizendő]), his
// mushrooms, the Black Rider asking at his gate; the Golden Perch of Stock (Pippin's "best beer in the Eastfarthing").
// Names: Zsizsik gazda / Arany Sügér / Tuskó / Mocsárvidék / Tuskó-patak [ellenőrizendő] (TERV-2 3.2); own lines
// [értelmezés], nothing quoted from the book. The geography between the TERV points is [értelmezés] (NOTES-W40e).
import { BROOK as BROOK4, polyline } from './woodyend-data.js';
import { KITCHEN_IN, PERCH_IN } from './inns-data.js';

export { polyline };

/** The grown tile grid (W-40e: tx 0–18 × ty 1–11 — the Marish up to x 1216; the river beyond is W-40f's). */
export const GRID = Object.freeze({ tx: Object.freeze([0, 18]), ty: Object.freeze([1, 11]) });
/** The base table's two new columns (x 1152, 1216; rows y 64 … 768): the Marish falling to the river. */
export const BASE_EAST = Object.freeze({
  1152: Object.freeze([28, 26, 22, 16, 9, 4.2, 3.2, 3, 3, 3, 3, 3]),
  1216: Object.freeze([26, 24, 19, 13, 6, 3, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6]),
});

/**
 * The walkable world after W-40e (the edge walls, map metres): the old W-40c rectangle, the Woody End block and the
 * Stock / Marish block (x 832–1176, y 380–640). The farm's track east of x 1176 and the river are W-40f's.
 */
export const WALLS = Object.freeze([
  Object.freeze([[0.5, 128.5], [770, 128.5]]),
  Object.freeze([[770, 128.5], [770, 64.5]]),
  Object.freeze([[770, 64.5], [1087.5, 64.5]]),
  Object.freeze([[1087.5, 64.5], [1087.5, 380]]), //       Woody End's east edge
  Object.freeze([[1087.5, 380], [1175.5, 380]]), //        south of the farm's track
  Object.freeze([[1175.5, 380], [1175.5, 639.5]]), //      the Marish's east edge (the causeway and the river: W-40f)
  Object.freeze([[1175.5, 639.5], [832, 639.5]]), //       north of Stock
  Object.freeze([[832, 639.5], [832, 767.5]]),
  Object.freeze([[832, 767.5], [0.5, 767.5]]),
  Object.freeze([[0.5, 767.5], [0.5, 128.5]]),
]);

/** The zones (population.js / the story; the smaller rectangle wins): M09 west of the brook, M10 east, M11 the farm. */
export const ZONE_RECTS = Object.freeze({
  M09: Object.freeze([840, 400, 1092, 640]),
  M10: Object.freeze([1092, 430, 1176, 640]),
  M11: Object.freeze([1028, 382, 1104, 432]),
});

// ------------------------------------------------------------------------------------------------ M09 the Stock road, Stock
/** The Stock road (TERV-2 3.3: "út (850, 340) → (1060, 560), 4 m széles, a Tuskó-patak mentén"): from W-40d's painted start. */
export const ROAD = Object.freeze([[906, 397], [930, 420], [955, 445], [980, 470], [1004, 494], [1024, 515], [1040, 535], [1052, 550], [1058, 560]]);
/** Stock's square and the village (TERV-2 3.3: "falu (1070, 560), h 4–8; 8 lak + 5 gerendaház"). */
export const VILLAGE = Object.freeze({
  c: Object.freeze([1058, 568]),
  r: 30,
  square: Object.freeze({ c: Object.freeze([1058, 562]), r: 9 }),
  // the cottages of the modules: [x, y, yaw (0 = the door faces south), door colour]
  houses: Object.freeze([
    [1034, 552, 90, 'green'], [1034, 568, 90, 'yellow'], [1040, 590, 0, 'red'], [1072, 600, 0, 'blue'],
    [1052, 604, 0, 'green'], [1083, 568, 270, 'yellow'], [1044, 538, 45, 'red'], [1030, 584, 90, 'blue'],
  ]),
  // the timber houses (kit-shire timber_house 7 × 6): [x, y, heading of the front]
  timber: Object.freeze([[1016, 560, 90], [1020, 600, 0], [1068, 616, 180], [1004, 578, 90], [1078, 536, 200]]),
});
/** The Golden Perch (TERV-2 3.3: "Arany Sügér fogadó (1060, 575) 14×9 m"; kit-shire inn_perch + roof). The door faces south. */
export const PERCH = Object.freeze({
  at: Object.freeze([1060, 582]),
  yaw: 0,
  half: Object.freeze([7.1, 4.8]),
  door: Object.freeze([1060, 576.6]), //       the front door (south)
  sign: Object.freeze([1066.5, 576.2]), //     the golden fish on its post
  innkeeper: Object.freeze([1056.6, 575.4, 160]), // (W-40e: the landlord at the door — W-40g: behind his bar inside, inns-data.js PERCH_IN)
  cellar: Object.freeze([1068.2, 581.5]), //   MO4: the cellar hatch on the east side (TERV-2 1.2/6: behind, not under)
  cellarYaw: 90,
});
/**
 * TM-2b the Golden Perch's hearth (TERV-2 3.7 "opcionális tűz"). W-40g: the hearth is inside now (the buried taproom,
 * inns-data.js) — `stand` is its stand there (the rest / faint / travel put the hero inside); `door` the exterior door.
 */
export const TM2B = Object.freeze({ id: 'TM-2b', door: PERCH.door, stand: PERCH_IN.stand });
/** MO4 / MT-5 (TERV-2 3.3: "a pince (zárt; kulcs: a kocsmáros feladata, 3 lámpaolaj-korsót kér a hajcsároktól vissza)"). */
export const MO4 = Object.freeze({ oilWanted: 3, beer: 3, ring: 'took-signet-ring' });

/**
 * The Stock-brook beyond W-40d's gully (TERV-2 3.3 M09 "a Tuskó-patak mentén"): from the gully's mouth (1064, 480) it runs
 * north past Stock's east side towards the river (the wall at x 1176; W-40f takes it on). [értelmezés: a low channel —
 * 0.35 m of water over a stony bed, steep 1.6 m banks; fordable only in the toll bridge's pool, where the banks are
 * gentle — so the crossings are the toll bridge, its ford (the tollman sees it) and RM-5 the sluice footway.]
 */
export const BROOK = Object.freeze({
  points: Object.freeze([[1064, 480], [1076, 494], [1086, 512], [1092, 532], [1096, 552], [1102, 572], [1114, 592], [1134, 606], [1158, 614], [1176, 618]]),
  depth: 1.6, //     the bed under the banks (m)
  floorHalf: 1.2,
  bank: 3.4, //      the bank's top from the axis (m)
  water: 0.35,
  waterWidth: 2.6,
  gullyEnd: BROOK4.points[BROOK4.points.length - 1],
});
/** The point beside the brook at arc s, `off` metres to its left (+, the Stock side) / right (−, the Marish side). */
export function brookSide(s, off) {
  const [x, y, tx, ty] = polyline(BROOK.points).at(s);
  return [x - ty * off, y + tx * off];
}

/**
 * The toll bridge (TERV-2 3.6 ME-09…ME-11 "M09 patak-híd"; W-41e Ú-11: "14 × 5 m-es palló-híd törhető korláttal,
 * oldalanként 7 szakasz; a túlparton 3 íjász"): a plank deck across the brook (perpendicular to it), the parapets as
 * breakable segments, the tollman on the deck, his two cudgel men at the west end, three archers on the far bank.
 * `pool`: the stretch of the brook round it with gentle banks (the ford, wading × 0.6).
 */
export const TOLL = (() => {
  const pl = polyline(BROOK.points);
  const s = pl.nearest(1094, 542).s;
  const [x, y, tx, ty] = pl.at(s);
  // the deck's axis: across the brook, from the Stock side (left, +) to the Marish side (right, −)
  const ax = -ty;
  const ay = tx;
  const L = 14;
  const W = 5;
  const west = [x + ax * (L / 2), y + ay * (L / 2)];
  const east = [x - ax * (L / 2), y - ay * (L / 2)];
  const heading = (Math.atan2(east[0] - west[0], east[1] - west[1]) * 180) / Math.PI; // map heading west → east
  const at = (along, side) => [x + ax * (L / 2 - along) + tx * side, y + ay * (L / 2 - along) + ty * side];
  const r2 = (p) => Object.freeze(p.map((v) => Math.round(v * 100) / 100));
  return Object.freeze({
    s, c: r2([x, y]), axis: r2([-ax, -ay]), along: r2([tx, ty]), west: r2(west), east: r2(east), heading: Math.round(heading * 10) / 10,
    length: L, width: W, lift: 0.75, ramp: 2.6, segs: 7,
    tollman: r2(at(L / 2, 0)),
    guards: Object.freeze([r2(at(-2.6, 3.4)), r2(at(-2.6, -3.4))]),
    archers: Object.freeze([r2(at(L + 4.5, 4.2)), r2(at(L + 5.2, 0)), r2(at(L + 4.5, -4.2))]),
    barrier: r2(at(-1.2, 3.1)),
    poolHalf: 13, //  m of arc on either side of the deck with gentle banks
    passR: 9,
  });
})();

/** RM-5 (TERV-2 3.4: "zsilipkapu a gáton — Zsizsik felől nyitható, Tuskó ↔ tanya rövidítés"): the sluice footway. */
export const RM5 = (() => {
  const pl = polyline(BROOK.points);
  const s = pl.nearest(1080, 502).s;
  const [x, y, tx, ty] = pl.at(s);
  const L = 9.6;
  const r2 = (p) => Object.freeze(p.map((v) => Math.round(v * 100) / 100));
  return Object.freeze({
    s, c: r2([x, y]),
    west: r2([x - ty * (L / 2), y + tx * (L / 2)]), // the Stock side
    east: r2([x + ty * (L / 2), y - tx * (L / 2)]), // the farm side
    gate: r2([x + ty * (L / 2 - 0.9), y - tx * (L / 2 - 0.9)]), // the gate stands at the farm end of the walk
    heading: Math.round((Math.atan2(ty, -tx) * 180) / Math.PI * 10) / 10, // the walk's heading (Stock → farm)
    width: 1.8, lift: 0.55, length: L,
    sluice: r2([x + tx * 1.6, y + ty * 1.6]), // the sluice gate itself just downstream
    useR: 2.2,
  });
})();

// ------------------------------------------------------------------------------------------------ M10 the Marish
/** The dykes (TERV-2 3.3 M10: "4 töltés-gát (1,2 m magas, 2 m széles) K–Ny"): [id, y, x0, x1]. */
export const DYKES = Object.freeze([
  Object.freeze({ id: 'd1', y: 448, x0: 1100, x1: 1174 }),
  Object.freeze({ id: 'd2', y: 487, x0: 1100, x1: 1174 }),
  Object.freeze({ id: 'd3', y: 527, x0: 1104, x1: 1174 }),
  Object.freeze({ id: 'd4', y: 566, x0: 1112, x1: 1174 }),
]);
export const DYKE = Object.freeze({ h: 1.2, top: 1.0, slope: 1.9 });
/**
 * The wet ditches between the dykes ("vizes árkok (0,5–1,0 m víz, lassít 40 %)"): they drain into the brook; one plank
 * crossing each at its east end (the dry long way). [id, y, x0, x1, plank x]
 */
export const DITCHES = Object.freeze([
  Object.freeze({ id: 'a1', y: 467, x0: 1090, x1: 1174, plank: 1164 }),
  Object.freeze({ id: 'a2', y: 507, x0: 1094, x1: 1174, plank: 1166 }),
]);
export const DITCH = Object.freeze({ depth: 1.05, floorHalf: 1.6, edge: 1.7, water: 0.8, width: 5.4 });
/** The wet ground's slow (TERV-2 3.3 M10 "lassít 40 %"; the TU-7 talent `noWaterSlow` cancels it). */
export const WET = Object.freeze({ slow: 0.6 });
/** The reed beds (hiding: "nádas foltok (2,2 m magas nád, takar)", 6–15 m Ø every 30–60 m): [x, y, r]. */
export const REEDS = Object.freeze([[1122, 518, 6.5], [1158, 497, 5.5], [1136, 458, 6.5], [1164, 547, 6], [1118, 596, 5.5], [1146, 584, 5], [1108, 476, 4.5]]);
/** The pollard willows (22, "fűzfák csonkolva"): along the dykes, both sides alternating. */
export const WILLOW_N = 22;
/** The stuck cart (3.6 ME-12…ME-14 "elakadt szekér"; [értelmezés] moved from (1050, 470) — the gully runs there). */
export const CART = Object.freeze({ at: Object.freeze([1128, 513.5]), yaw: 78, camp: Object.freeze([1132, 520]) });
/** MT-6 the sunk punt (TERV-2 3.3: (1150, 500); in the a2 ditch): 2 lamp oil, the amber silver ring. */
export const MT6 = Object.freeze({ at: Object.freeze([1149, 507.5]), yaw: 100, oil: 2, ring: 'amber-silver-ring' });

// ------------------------------------------------------------------------------------------------ M11 the farm
/**
 * Farmer Maggot's farm (TERV-2 3.3 M11: "ház (1080, 410), h 5; téglaház zsúptetővel 16×9 m, csűr 14×8, ól, udvar
 * 30×25 m, kőfal 1,2 m, kapu; gombaföld 30×40 m (1055, 400)"). The yard's stone wall with the main gate north (to the
 * Marish) and RM-6 the back gate east (to the track — the causeway is W-40f's).
 */
export const FARM = Object.freeze({
  yard: Object.freeze([1060, 396, 1100, 428]), //  x0, y0, x1, y1
  house: Object.freeze({ at: Object.freeze([1073, 419.6]), yaw: 0 }), // kit-shire farmhouse (16.4 × 9.3) + roof
  door: Object.freeze([1069.5, 414.6]), //         the kitchen door (south side)
  barn: Object.freeze({ at: Object.freeze([1090.6, 404.6]), yaw: 270 }), // barn_big (15 × 9; its door faces west)
  barnDoor: Object.freeze([1085.2, 404.6]),
  kennels: Object.freeze([[1064, 400.5, 30], [1066.5, 399.6, 10]]),
  gate: Object.freeze([1092, 428]), //            the main gate (north wall), open
  gateOut: Object.freeze([1092, 432.6]), //       an escorted hero stands here, facing north
  gateIn: Object.freeze([1092, 424.6]),
  rm6: Object.freeze([1100, 412]), //             RM-6 the back gate (east wall)
  field: Object.freeze([1036, 388, 1058, 420]), // the mushroom field (fenced, west of the yard)
  hedge: Object.freeze([[1087.5, 383.5], [1030, 383.5], [1030, 432], [1040, 446], [1046.4, 454.6]]), // the woods' side
  maggot: Object.freeze([1092, 425.6, 0]), //     Maggot's spot at the gate (x, y, heading)
  wife: Object.freeze([1066.2, 413.2, 160]),
  // the dogs' posts (day / night: by the barn at night), map [x, y, heading]
  posts: Object.freeze([
    Object.freeze({ day: Object.freeze([1080, 410, 0]), night: Object.freeze([1084, 401.5, 270]) }),
    Object.freeze({ day: Object.freeze([1066, 406, 300]), night: Object.freeze([1085, 407.6, 270]) }),
    Object.freeze({ day: Object.freeze([1094, 418, 30]), night: Object.freeze([1083.5, 404.5, 250]) }),
  ]),
  names: Object.freeze(['Marok', 'Agyar', 'Farkas']), // Grip, Fang, Wolf [ellenőrizendő]
});
/** The farm's boundary for the dogs (W-41a defineFarm: yard + mushroom field), map rectangle. */
export const FARM_BOUNDS = Object.freeze([1032, 384, 1101, 430]);
/** The mushroom gather points (W-41a: `herb: 'mushroom'` → a theft on the farm): [id, x, y]. */
export const MUSHROOMS = Object.freeze([
  ['m11-g1', 1040, 392], ['m11-g2', 1047, 395], ['m11-g3', 1054, 391], ['m11-g4', 1041, 402],
  ['m11-g5', 1050, 405], ['m11-g6', 1056, 410], ['m11-g7', 1043, 414], ['m11-g8', 1052, 417],
]);
/**
 * TM-4 (TERV-2 3.7: "Zsizsik gazda konyhája; az első látogatáskor gomba-tál (3 gomba)"). W-40g: the rest is at the
 * kitchen's hearth inside (the buried kitchen, inns-data.js) — `stand` is there; `door` the exterior kitchen door.
 */
export const TM4 = Object.freeze({ id: 'TM-4', door: FARM.door, stand: KITCHEN_IN.stand, dish: 3 });
/** MT-7 the mushroom barn (TERV-2 3.7: "4 gomba-kosár (csak észrevétlenül)"). */
export const MT7 = Object.freeze({ at: FARM.barnDoor, baskets: 4 });
/** The storm coat (TERV-2 3.8: "Zsizsik gazda viharkabátja (ajándék, ha a kutyák nem fogták el a hőst a gombaföldön)"). */
export const COAT = 'maggot-coat';
/** The farm track east of RM-6 (to the causeway's milestone (1180, 420), W-40f). */
export const TRACK = Object.freeze([[1100, 412], [1120, 414], [1145, 416], [1174, 418]]);
/** From the yard's gate to the toll bridge's far end (the Marish lane) and to the sluice. */
export const LANES = Object.freeze({
  bridge: Object.freeze([[1058, 562], [1070, 553], [1082, 547]]), // the square → the toll bridge's west end (joins at TOLL.west)
  marish: Object.freeze([[1104, 538], [1116, 532], [1132, 529], [1148, 528]]), // the far end → along dyke d3
  farm: Object.freeze([[1092, 432.6], [1094, 440], [1100, 446]]), //        the gate → dyke d1
  sluiceWest: Object.freeze([[1040, 535], [1056, 520], [1066, 508]]), //    the road → RM-5's west end
  sluiceEast: Object.freeze([[1086, 496], [1090, 470], [1091, 446], [1092, 432.6]]), // RM-5's east end → the farm gate
});

/**
 * The scene at the gate (TERV-2 2.2 row 8: "A Lovas épp a tanya kapujánál; Zsizsik gazda elzavarja; a hős a gombaföld
 * szélén lát mindent" — FR I/4, the Rider asked Maggot about Baggins). A short vignette (≤ 25 s, skippable): the Rider on
 * foot at the gate, Maggot facing him, the dogs growling; he turns away north. Frames at 60 Hz from the start.
 */
export const GATE_SCENE = Object.freeze({
  trigger: 30, //        the hero within this of the gate (outside the yard), first time in the day after TM-3
  riderAt: Object.freeze([1093, 434.6]),
  riderAway: Object.freeze([1118, 470]),
  riderPark: Object.freeze([1170, 386]),
  ask: 60, shout: 330, turn: 660, gone: 1080, end: 1260,
  riderSpeed: 1.6,
});

/** The camera (TERV-2 1.2: "M09 0° · M10–M11 0°") — the base yaw; no volumes of its own. */
export const CAMERA = Object.freeze({ yaw: 0 });

/** The canopy readability (the coordinator's W-40d review): the woods whose crowns thin out in front of the hero. */
export const CANOPY_REGIONS = Object.freeze([
  Object.freeze([770, 64, 1090, 400]), //  Woody End (M08, MO3)
  Object.freeze([1000, 380, 1176, 640]), // the Marish's willows, Stock's trees (W-40e)
]);

/** The prompts ({cmd} = the glyph of the current device). */
export const PROMPTS5 = Object.freeze({
  perch: '{interact} Pihenés az Arany Sügér kandallójánál',
  perchFirst: '{interact} Belépsz az Arany Sügérbe',
  innkeeper: '{interact} Szólsz a kocsmároshoz',
  oil: '{interact} Átadod a lámpaolajat a kocsmárosnak',
  cellarLocked: 'A pince ajtaja zárva — a kulcs a kocsmárosnál.',
  cellar: '{interact} Lemész az Arany Sügér pincéjébe',
  toll: '{interact} Vámot fizetsz ({price} kincs)',
  sluiceOpen: '{interact} Kinyitod a zsilipkaput',
  sluiceShut: 'A zsilipkapu a túloldalról van bereteszelve.',
  punt: '{interact} Átkutatod az elsüllyedt csónakot',
  mushroom: '{interact} Gombát szedsz',
  kitchen: '{interact} Pihenés Zsizsik gazda konyhájában',
  kitchenFirst: '{interact} Bekopogsz a konyhaajtón',
  kitchenShut: 'A konyhaajtó zárva. Zsizsik gazda haragszik a kutyája miatt.',
  maggot: '{interact} Szólsz Zsizsik gazdához',
  barn: '{interact} Benézel a gomba-pajtába',
  barnShut: 'A csűr ajtaján lakat — éjjel zárva.',
  rm6: '{interact} Kinyitod a hátsó kaput',
  rm6Far: 'A tanya hátsó kapuja belülről van bereteszelve.',
  skip: '{interact} Átugrás',
});
/** The lines (own text) [értelmezés]. */
export const LINES5 = Object.freeze({
  road: 'A Tuskó-út: kocsinyomok a puha földben, a patak a fák alatt csobog.',
  stock: 'Tuskó. Kis falu a patak mentén; az Arany Sügér cégérén a hal megcsillan.',
  perchTitle: 'Az Arany Sügér',
  perch: 'A kandallóban tűz ég; a söntés mögül sör illata száll. A kocsmáros biccent: itt megpihenhetsz.',
  innkeeper: Object.freeze([
    'Kocsmáros: „A Mocsárvidék felől jöttek a nagy emberek, és elvitték a lámpaolajamat — három korsót. Hozd vissza, és megmutatom, mit tartogatok a pincében.”',
    'Kocsmáros: „A hídnál vámot szednek. A Megyében! Sosem volt ilyen.”',
    'Kocsmáros: „Zsizsik gazda kutyáival nem jó tréfálni — főleg, ha valaki a gombáihoz nyúl.”',
  ]),
  oilNeed: (have, want) => `Kocsmáros: „Még ${want - have} korsó hiányzik. A hajcsároknál keresd.”`,
  oilDone: 'A kocsmáros átveszi a három korsót, és egy nagy vaskulcsot nyom a kezedbe: „A pincéé. Ami ott van, a tiéd.”',
  cellar: 'A pince hűvös; hordók sorban. A legjobb sör három korsója, és egy kis ládában egy ezüst pecsétgyűrű Tuk-címerrel.',
  tollPaid: 'Megfizetted a vámot — a hídvámos félreáll.',
  tollPoor: 'Nincs elég kincsed a vámra.',
  tollDone: 'A hídvámos elesett. A híd szabad.',
  bow: 'Az íjásznál egy rövid vadászíj és tizenkét nyíl volt — mindkettőt elteszed.', // (W-17e: the bow is usable now)
  marish: 'Mocsárvidék. Lapos, nedves rét; gátak és vizes árkok, a nád zizeg a szélben.',
  wet: 'Bokáig érő víz — lassan haladsz.',
  sluiceOpened: 'A retesz csikorogva enged: a zsilip pallóján átjárás nyílt Tuskó felé.',
  punt: 'Az elsüllyedt csónak orrában, a sár alatt: két lámpaolaj-korsó és egy borostyánköves ezüstgyűrű.',
  cart: 'Egy elakadt szekér a sárban — körülötte hajcsárok.',
  farm: 'Zsizsik gazda tanyája. Téglaház zsúptetővel, nagy csűr, a kerítés mögött a gombaföld.',
  sceneTitle: 'A tanya kapujában',
  sceneAsk: 'A kapuban egy fekete köpenyes alak hajol a gazda felé. Sziszegő hang: „Zsákos?”',
  sceneShout: 'Zsizsik gazda a kapufélfának támaszkodik: „Itt nincs semmiféle Zsákos. Takarodj a földemről!” A kutyák morognak.',
  sceneTurn: 'A fekete alak egy pillanatig mozdulatlan — aztán megfordul, és a gát felé indul.',
  sceneGone: 'A Lovas eltűnt a mocsár felé. A gazda utánanéz, aztán észrevesz téged.',
  maggotTitle: 'Zsizsik gazda',
  maggotMeet: 'Zsizsik gazda: „Te is erre vetődtél? Az előbb egy fekete alak kérdezősködött. Gyere be, az asszony épp gombát süt.”',
  dish: 'Zsizsik gazdáné egy tál gombát tesz eléd (3 gomba).',
  coat: 'A gazda egy viharkabátot akaszt a válladra: „Erre még szükséged lesz, ha a folyó felé mész.”',
  coatLost: 'A gazda hűvösen bólint; a kutyája miatt nem felejtett.',
  maggotAgain: Object.freeze([
    'Zsizsik gazda: „A gombáimhoz ne nyúlj, és a kutyák sem bántanak.”',
    'Zsizsik gazda: „A töltésen túl a komp. Ha arra mész, siess — ködös este lesz.”',
    'Zsizsik gazda: „Az a fekete alak… nem e világból való. Ne állj meg vele szóba.”',
  ]),
  litTitle: 'Zsizsik gazda konyhája',
  lit: 'Meleg konyha, tűz a tűzhelyben: pihenőhely.',
  angry: 'Zsizsik gazda dühös: „Megverted a kutyámat! Ma be nem teszed a lábad a konyhámba!”',
  forgiven: 'Zsizsik gazda a kapuból int: megbocsátott.',
  escorted: 'A kutyák kikísértek a kapun.',
  escortedLost: (n) => `A kutyák kikísértek a kapun — a ${n} gomba odaveszett.`,
  barn: 'A gomba-pajta polcain kosarak: négy gomba-kosarat elteszel.',
  barnSeen: 'A kutyák figyelnek — ilyenkor nem nyúlhatsz a kosarakhoz.',
  rm6: 'A hátsó kapu kinyílt: a dűlőút kelet felé, a töltés felé visz.',
  rm6Beyond: 'A dűlőút a töltés felé — a folyó mentén köd ül.', // (W-40f: the causeway is built)
});
/** The objectives (the area's top line). */
export const OBJECTIVES5 = Object.freeze({
  road: 'A Tuskó-úton észak felé, Tuskóba',
  toll: 'A Tuskó-patak hídján vámot szednek — fizess, vagy törj át',
  marish: 'Át a Mocsárvidéken Zsizsik gazda tanyájára',
  farm: 'Szólj Zsizsik gazdához',
  rest: 'Pihenj meg Zsizsik gazda konyhájában',
  next: 'Tovább kelet felé, a töltés és a komp felé', // (W-40f: built)
});

/** A fresh W-40e record (additive: `world.shire.stock`). */
export function newStock() {
  return {
    v: 1,
    road: false, //       on the Stock road once
    stock: false, //      in Stock once
    perch: false, //      the Golden Perch's hearth found (TM-2b lit)
    talked: 0, //         the landlord's lines
    oilGiven: 0, //       lamp oil handed over (MO4's key at MO4.oilWanted)
    key: false, //        the cellar key
    cellar: false, //     MT-5 taken
    toll: null, //        null | 'paid' | 'fought' | 'done' (the tollman defeated)
    bow: false, //        the guaranteed bow archer's arrows given
    dead: [], //          the bridge band's dead (until the next rest)
    shop: {}, //          W-40g: the landlord's shop, { id: bought } of the limited rows (inns-data.js PERCH_SHOP)
  };
}
/** A fresh W-40e record (additive: `world.shire.marish`). */
export function newMarish() {
  return { v: 1, reached: false, sluice: false, mt6: false, cart: false };
}
/** A fresh W-40e record (additive: `world.shire.farm`). */
export function newFarm() {
  return {
    v: 1,
    reached: false,
    scene: null, //       null | 'done' | 'skipped' (the Rider at the gate)
    met: false, //        Maggot spoken to (TM-4 lit, the dish)
    dish: false,
    coat: false, //       the storm coat given
    coatLost: false, //   beaten a dog before the gift (TERV-2 3.8: the gift is lost)
    caught: false, //     escorted out for a theft at least once
    angry: false, //      W-41a farm:angry → the kitchen shut …
    angryRests: 0, //     … until this many rests elsewhere (one day)
    mt7: false,
    rm6: false,
    talked: 0,
    escorts: 0,
    supper: false, //     W-40g: the supper at the kitchen table (inns-data.js; flavour only)
    wifeTalked: 0, //     W-40g: Mrs Maggot's lines
  };
}

/** The zones' tests (map metres). */
export const inRect = (r, x, y, m = 0) => x >= r[0] - m && x <= r[2] + m && y >= r[1] - m && y <= r[3] + m;
export const inYard = (x, y, m = 0) => inRect(FARM.yard, x, y, m);
export const inField = (x, y, m = 0) => inRect(FARM.field, x, y, m);
export const inFarm = (x, y, m = 0) => inRect(FARM_BOUNDS, x, y, m);
/** On the Marish's wet ground: in a ditch's water or in the brook's water (not on a deck). */
export function ditchAt(x, y) {
  for (const d of DITCHES) if (x >= d.x0 && x <= d.x1 && Math.abs(y - d.y) <= DITCH.width / 2) return d;
  return null;
}
