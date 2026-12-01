// W-40d: the data of the Shire's fourth part — M08 Woody End (Erdővég [ellenőrizendő]), Gildor's hill and clearing (TM-3),
// the three elves, the Elbereth scene (ME-R3), MO3 the depths of Woody End, RM-4 the felled oak over the Stock-brook,
// MT-4 the fox's earth, the fox (TERV-2 2.2 row 6, 3.3 M08 / MO3, 3.4 RM-4, 3.5 Alkony → Éj II, 3.6 ME-R3 / ME-W3, 3.7
// TM-3 / MT-4, 3.8 the M08 / MO3 loot, 4.2 the M08 art row). ONE source for the area module (woodyend.js), the layout /
// props generator (tools/shire/gen-woodyend.mjs) and the QA (qa/areas/w40d.mjs). Pure data + geometry (no three, no DOM).
//
// Coordinates: MAP metres (x east, y north; TERV-2 3.3), world X = x, Z = −y. Headings: degrees clockwise from north.
// Canon (FR I/3): Gildor Inglorion and his company of elves on the hills of Woody End; their song turns a Black Rider
// away; a fox passes the sleepers at night. Names: Gildor Inglorion ✔, Elbereth ✔; Erdővég, Erdőlak, Tuskó-patak are
// [ellenőrizendő] (TERV-2 3.2) — kept off the map; own lines [értelmezés], nothing quoted from the book.
import { polyline } from './greenhill-data.js';

export { polyline };

/** The zone (TERV-2 3.3 M08: "erdőszél x 760; lombos erdő 300×280 m") and the forest edge of the story (3.5 Alkony). */
export const ZONE = Object.freeze({ x0: 760, y0: 64, x1: 1088, y1: 400 });
export const FOREST_EDGE_X = 760;
/** Where the trees grow (map rectangle), the area's edge walls of the grown grid (W-40d: tx 0–16 × ty 1–11). */
export const FOREST = Object.freeze({ x0: 776, y0: 68, x1: 1084, y1: 396 });
export const GRID = Object.freeze({ tx: Object.freeze([0, 16]), ty: Object.freeze([1, 11]) });
/**
 * The walkable world after W-40d (the edge walls, map metres): the old W-40c rectangle (x 0–832, y 128–768) plus the
 * Woody End block (x 770–1088, y 64–470). The Stock road north of y 470 is W-40e's (its wall goes with M09).
 */
export const WALLS = Object.freeze([
  Object.freeze([[0.5, 128.5], [770, 128.5]]), //          the old south edge, west of the forest
  Object.freeze([[770, 128.5], [770, 64.5]]), //           the step down to the forest's south edge
  Object.freeze([[770, 64.5], [1087.5, 64.5]]), //         the forest's south edge (ty 1)
  Object.freeze([[1087.5, 64.5], [1087.5, 470]]), //       the east edge (the Marish beyond: W-40e)
  Object.freeze([[1087.5, 470], [832, 470]]), //           the Stock road north of here: W-40e
  Object.freeze([[832, 470], [832, 767.5]]), //            the old east edge north of it
  Object.freeze([[832, 767.5], [0.5, 767.5]]), //          the old north edge
  Object.freeze([[0.5, 767.5], [0.5, 128.5]]), //          the old west edge
]);

/**
 * Gildor's hill (TERV-2 3.3: "Gildor-domb (880, 250), h 60; a tetején 30 m Ø gyepes tisztás, fák gyűrűjében") — a dome
 * add over the base; its top a flat turf clearing. [értelmezés: h ≈ 46 instead of 60 — a dome of 60 m on a 62 m foot
 * would be steeper than the 45° slope limit of the controller; the clearing still crowns the forest.]
 */
export const HILL = Object.freeze({ c: Object.freeze([880, 250]), r: 80, add: 30, flat: 0.3 });
export const GLADE = Object.freeze({ c: Object.freeze([880, 250]), r: 15, ring: 21, safeR: 19 });
/** TM-3 Gildor's camp fire (the flame) and where the hero stands up after a rest (facing the fire). */
export const TM3 = Object.freeze({ id: 'TM-3', fire: Object.freeze([880, 250]), stand: Object.freeze({ at: Object.freeze([876.6, 248.2]), yaw: 62 }) });

/**
 * The Stock-brook (Tuskó-patak [ellenőrizendő]) in Woody End: it springs at the forest's north-west corner and runs
 * east along the hill's north foot, then north-east towards Stock (W-40e) — here in a steep gully (not climbable), so
 * the hill and the Stock road are only joined round the spring (the long way, by Erdőlak) or over RM-4. Map points.
 */
export const BROOK = Object.freeze({
  points: Object.freeze([[836, 308], [862, 318], [892, 326], [924, 333], [952, 352], [982, 388], [1012, 424], [1040, 456], [1064, 480]]),
  depth: 3.3, //     the gully under the lower bank (m)
  floorHalf: 1.0, // the stony floor's half width (m): the field's core radius
  bank: 4.0, //      the bank top from the axis (m): ≈ 55° walls from 1.4 m out
  water: 0.35, //    the water over the floor (m)
  waterWidth: 2.2,
  rampIn: 16, //     the open west end ramps up over this many metres
});
/** The point beside the brook at arc s, `off` metres to its left (+, north-west) / right (−, south-east). */
export function brookSide(s, off) {
  const [x, y, tx, ty] = polyline(BROOK.points).at(s);
  return [x - ty * off, y + tx * off];
}

/**
 * RM-4 (TERV-2 3.4: "kidőlt fa-híd a Tuskó-patakon — a Gildor-domb felől ledönthető fa (nehéz ütés ×2)"): an oak on
 * the south bank at the gully's narrowest bend; two heavy blows from the hill's side fell it over the gully — a
 * bridge to the north bank and the Stock road. `s`: the arc on the brook; the trunk falls across (to the north-west).
 */
export const RM4 = (() => {
  const pl = polyline(BROOK.points);
  const s = pl.nearest(906, 330).s;
  const [x, y, tx, ty] = pl.at(s);
  const foot = [x + ty * 6.4, y - tx * 6.4]; // 6.4 m south-east of the axis: on the bank's top
  const far = [x - ty * 8.2, y + tx * 8.2]; //  where the crown lands on the north bank
  const heading = (Math.atan2(far[0] - foot[0], far[1] - foot[1]) * 180) / Math.PI; // map heading of the fall
  return Object.freeze({
    s,
    foot: Object.freeze(foot.map((v) => Math.round(v * 100) / 100)),
    far: Object.freeze(far.map((v) => Math.round(v * 100) / 100)),
    heading: Math.round(heading * 10) / 10,
    hitR: 2.6, //    the hero within this of the trunk (and facing it) hits it
    hits: 2, //      heavy blows (TERV-2 3.4)
    deckHalf: 0.55, // the walkable trunk's half width
    length: 15.4, // the trunk + crown (m)
  });
})();

/** The paths (painted; the forest leaves them clear; `up`, `north`, `mo3` are cut into the hill — RAMPS). Map points. */
export const RAMPS = Object.freeze(['up', 'north', 'mo3']);
export const PATHS = Object.freeze({
  edge: Object.freeze([[800, 252], [812, 252.5]]), //                                the L1 lane goes on into the trees
  // up the hill: round its south-west flank to the clearing (a cut path, ≈ 15°: the generator gives it explicit heights)
  up: Object.freeze([[812, 252.5], [824, 240], [838, 226], [856, 214], [874, 210], [890, 216], [893, 228], [887, 237]]),
  north: Object.freeze([[886, 264], [900, 272], [912, 287], [908, 304], RM4_PATH_END()]), // from the clearing down to RM-4 (cut)
  mo3: Object.freeze([[892, 241], [918, 214], [944, 178], [964, 144], [978, 122]]), // the deep woods, the foxhole clearing (cut)
  village: Object.freeze([[812, 256], [818, 272], [821, 296], [828, 322], [838, 343]]), // round the spring to Erdőlak
  road: Object.freeze([[838, 343], [852, 352], [872, 366], [892, 384], [906, 397]]), //   the Stock road's start (W-40e goes on)
  roadNorth: Object.freeze([[838, 343], [836, 362], [836, 380]]), //                 Erdőlak ↔ the East Road
  bridgeNorth: Object.freeze([RM4_FAR_PATH(), [911, 360], [908, 390]]), //          RM-4's north end → the Stock road
});
function RM4_PATH_END() {
  return [RM4.foot[0] - 2.2, RM4.foot[1] - 1.4];
}
function RM4_FAR_PATH() {
  return [RM4.far[0], RM4.far[1] + 1.5];
}

/** Erdőlak (Woodhall [ellenőrizendő], TERV-2 3.3: "az erdő ÉNy-i szélén (800, 330) 6 lakkal") — six cottages. */
export const VILLAGE = Object.freeze({
  c: Object.freeze([848, 356]),
  r: 30,
  // [x, y, yaw (front heading − 180: 0 = the door faces south), door colour]
  houses: Object.freeze([
    [826, 349, 270, 'green'], [825, 363, 270, 'yellow'], [851, 361, 90, 'red'], [866, 372, 45, 'blue'], [858, 344, 0, 'green'], [848, 377, 0, 'yellow'],
  ]),
});

/** MO3 — the depths of Woody End (TERV-2 3.3: (980, 120), the foxhole MT-4; at night the white pack — W-41e Ú-12b). */
export const MO3 = Object.freeze({
  c: Object.freeze([982, 112]),
  r: 13,
  den: Object.freeze({ at: Object.freeze([990.5, 103.5]), yaw: 138 }),
  mt4: Object.freeze([989.4, 105.0]),
  // the white pack (TERV-2b 4.5 P-W3 + Ú-12b, owner: this module — bindMini): [id, type, x, y, heading]
  pack: Object.freeze([
    ['U-12b', 'wolf-white-leader', 982, 113, 300],
    ['MO3-n1.1', 'wolf-white', 978, 117, 290],
    ['MO3-n1.2', 'wolf-white', 986, 118, 310],
    ['MO3-n1.3', 'wolf', 976, 108, 270],
    ['MO3-n1.4', 'wolf', 988, 108, 330],
  ]),
});
/** MT-4 (TERV-2 3.7 / 3.8 / 8.4): the Buckland wool cloak + 2 tow. */
export const MT4 = Object.freeze({ at: MO3.mt4, cloak: 'buckland-cloak', tow: 2 });

/** The three elves (TERV-2 4.2: "3 NPC-modell"): kit piece, home by the fire (map), heading, the scene's meet spot. */
export const ELVES = Object.freeze([
  Object.freeze({ id: 'gildor', kit: 'npc_elf_gildor', home: Object.freeze([884.6, 252.4]), yaw: 240, meet: Object.freeze([818.6, 249.6]), lantern: false }),
  Object.freeze({ id: 'elfA', kit: 'npc_elf_a', home: Object.freeze([875.4, 255.8]), yaw: 150, meet: Object.freeze([821.4, 246.6]), lantern: true }),
  Object.freeze({ id: 'elfB', kit: 'npc_elf_b', home: Object.freeze([885.2, 245.0]), yaw: 300, meet: Object.freeze([816.4, 246.2]), lantern: true }),
]);
/** The elves' pale lanterns (TERV-2 3.5 Éj II: "hideg fehér lámpások #dfe8ff"). */
export const ELF_LIGHT = Object.freeze({ color: 0xdfe8ff, intensity: 0.85, radius: 7, handY: 1.0 });
/** The camp's props round the fire (the area's props.json via the generator): [kit, x, y, heading]. */
export const GLADE_PROPS = Object.freeze([
  ['fire_ring', 880, 250, 0],
  ['log_seat', 875.2, 251.6, 70], ['log_seat', 882.4, 254.6, 160], ['log_seat', 883.6, 246.2, 300],
  ['elf_lantern', 868.6, 244.0, 110], ['elf_lantern', 891.0, 257.6, 290], ['elf_lantern', 886.6, 238.2, 340],
  ['bedroll', 872.6, 246.6, 20], ['bedroll', 888.4, 251.8, 200],
]);

/**
 * ME-R3 — the scene at the forest edge (TERV-2 2.2 row 6, 3.6 ME-R3: "szkript: közelít, a tünde-ének hallatán
 * visszavonul"; FR I/3). ≤ 60 s with the words at the fire; skippable ({interact}). Frames at 60 Hz from the start.
 */
export const SCENE = Object.freeze({
  trigger: Object.freeze({ minX: 810, maxX: 832, y0: 242, y1: 264 }), // on the edge path, at the hill's foot
  elvesFrom: 30, //     the elves' lights appear this far up the hill path (m of arc) and come down
  riderFrom: Object.freeze([797, 252.2]), // he comes out of the sunken lane behind the hero
  riderSpeed: 1.5, //   m/s, a slow walk (the menace)
  riderStop: 7.5, //    he halts this far from the hero
  riderBack: Object.freeze([772, 250]), // where he withdraws to (back into the lane) before he fades
  riderPark: Object.freeze([1080, 70]), // where he waits, hidden, until the scene (the walled corner: no path near)
  sniff: 150, //        his first sniff
  cold: 330, //         "a cold breath…"
  song: 540, //         the elves' song rises (9 s)
  lights: 720, //       the pale lights come down the hill (12 s)
  halt: 960, //         the Rider stands, hisses
  turn: 1200, //        he turns away (20 s)
  gone: 1680, //        he is gone (28 s): despawned
  meet: 1860, //        the elves at the meet spots: Gildor's first words (31 s)
  end: 2280, //         the scene is over: follow them up (38 s)
  elfSpeed: 1.45, //    m/s along the path (down, in the scene)
  elfUp: 3.2, //        m/s back up to the fire (they go ahead lightly)
  skipHold: 0, //       the skip is a press (as the intro cards)
  wordsR: 9, //         Gildor's words at the fire within this of the flame
});

/** The fox (TERV-2 3.3 M08: "róka … nem ellenség"; 3.7 MT-4 "rávezetés: a róka oda fut be"). */
export const FOX = Object.freeze({
  spots: Object.freeze([[851, 214, 120], [922, 198, 200], [958, 160, 160], [903, 283, 60]]), // [x, y, heading] — where he sits
  night: Object.freeze([867.6, 239.2, 40]), // at the clearing's rim while the elves are there (FR I/3: he watches the sleepers)
  den: MO3.den.at,
  flee: 5, //      he bolts when the hero comes this close (the {interact} 'watch' prompt reaches 8 m)
  speed: 6.5, //   m/s, a trot to the den
  back: 45, //     he shows up at the next spot once the hero is this far from it
  route: Object.freeze([[944, 178], [964, 144], [978, 122]]), // the last legs to the den (along the deep path)
});

/** The camera (TERV-2 1.2: "M08 Erdővég 0°, a Gildor-tisztáson −20°"). */
export const CAMERA_GLADE = Object.freeze({ id: 'm08-gildor', box: Object.freeze([860, 230, 900, 270]), yaw: -20 });

/** The prompts ({cmd} = the glyph of the current device). */
export const PROMPTS4 = Object.freeze({
  skip: '{interact} Átugrás',
  gildor: '{interact} Szólsz Gildorhoz',
  elf: '{interact} Szólsz a tündéhez',
  fire: '{interact} Pihenés Gildor tüzénél',
  embers: '{interact} Pihenés a parázsnál',
  oak: 'A tölgy a szakadék fölé hajlik — {heavy} két nehéz ütéssel ledöntheted',
  oakFar: 'A túlparton egy tölgy hajlik a szakadék fölé — innen nem éred el.',
  mt4: '{interact} Benyúlsz a rókalyukba',
  fox: '{interact} Figyeled a rókát',
});
/** The lines (own text; the canon scene of FR I/3 retold, not quoted) [értelmezés]. */
export const LINES4 = Object.freeze({
  enter: 'Erdővég. A nap lebukóban; a fák alatt talajköd gyűlik, a levelek közt hosszú, vörös fény.',
  sniff: 'Mögötted, a mélyút felől: szimatolás. A Lovas utolért.',
  cold: 'Hideg lehelet kúszik a fák közé — a sötét alak lassan közeledik.',
  song: 'Ének száll a domb felől — tiszta hangok, közelednek a fák között.',
  lights: 'Halvány, hideg fények ereszkednek a dombról: tündék.',
  halt: 'A Lovas megtorpan. Sziszeg, mintha az ének égetné.',
  turn: 'Megfordul, és visszahúzódik a mélyút sötétjébe.',
  gone: 'A patadobogás elhal nyugat felé.',
  skipped: 'A tündék éneke elűzte a Lovast. A fények a domb felé hívnak.',
  meetTitle: 'Gildor Inglorion',
  meet: 'A tündék megállnak az ösvényen; a legmagasabb előrelép. „Kósza, a Lovas ma éjjel nem jön a dombra. Gyere a tüzünkhöz — ott biztonságban pihenhetsz.”',
  wordsTitle: 'Gildor tüze',
  words: 'Gildor a tűz fölött a köpenyedre néz. „A szag a köpenyeden ül, és a Lovas követi. A víz megtöri a nyomot — keresd a nagy folyót, mielőtt utolér.”',
  elbereth: 'Az ének elhallgat; a tündék a csillagok felé fordulnak. A régi név, amit a kószák is ismernek, most erőt kap: az Elbereth-kiáltás a tiéd.',
  drink: 'Gildor egy fonott kulacsot ad: tünde-ital.',
  owedDrink: 'A tünde-ital a tarisznyádba került (a hatása a következő frissítéssel él).',
  litTitle: 'Gildor tábortüze',
  lit: 'Biztos hely: ide ellenfél nem lép. Pihenj, és várd meg itt a reggelt.',
  gildorAgain: Object.freeze([
    'Gildor: „Pihenj, kósza. A tűz ég, amíg mi itt vagyunk.”',
    'Gildor: „A nyugati tengertől jöttünk, és arra is megyünk. Az utad kelet felé visz — a víz felé.”',
    'Gildor: „Holnapra nem leszünk itt. A parázs megmarad.”',
  ]),
  elfAgain: Object.freeze([
    'A tünde mosolyog, és halkan dúdol tovább — a dallamnak nincsenek szavai, amelyeket érthetnél.',
    'A tünde a fák felé int: „A róka is figyel minket. Nem bánt senkit.”',
  ]),
  morning: 'Reggelre a tündék eltűntek. A tűz helyén parázs izzik; a tisztás csendes.',
  morningAfter: 'A Tuskó-út észak felé visz, Erdőlakon át — vagy a kidöntött tölgyön át, ha ledöntötted.',
  oakHit: 'A fejsze-nyom kimélyül; a tölgy megreccsen.',
  oakLight: 'Könnyű ütéstől meg sem rezdül — nehéz ütés kell.',
  oakFell: 'A tölgy hosszan reccsenve átdől a szakadék fölött — híd lett a Tuskó-út felé.',
  mt4: 'A rókalyuk mélyén, gyökerek közé gyűrve: egy bakföldi gyapjúköpeny és két marék kóc.',
  mt4Owned: 'A rókalyuk mélyén két marék kóc.',
  fox: 'Egy róka figyel a páfrányok közül — aztán megfordul, és eliramlik a fák mélye felé.',
  foxNight: 'A tisztás szélén egy róka ül, és sokáig nézi a tüzet meg az alvókat — aztán eltűnik.',
  mo3: 'Erdővég mélye. Az öreg bükkök alatt sötét; a talajon csapások futnak.',
  packDone: 'A fehér falka szétszóródott.',
  villageEnter: 'Erdőlak — hat ház az erdő szélén; az ablakok sötétek, a kerítések mögött csend.',
});
/** The objectives (the area's top line). */
export const OBJECTIVES4 = Object.freeze({
  enter: 'Erdővég: kövesd az ösvényt a fák közé',
  scene: 'A Lovas a nyomodban — maradj a fák között',
  follow: 'Kövesd a tündéket fel a dombra, a tűzhöz',
  fire: 'Szólj Gildorhoz a tűznél',
  rest: 'Pihenj Gildor tüzénél, és várd meg a reggelt',
  north: 'Tovább észak felé, a Tuskó-útra', // (W-40e: the Stock road is built)
});

/** The places of the script (map metres). */
export const P4 = Object.freeze({
  edge: [818, 252.5], //      the forest edge path
  glade: GLADE.c,
  village: VILLAGE.c,
  mo3: MO3.c,
});

/** A fresh W-40d record (additive: `world.shire.woodyend`). */
export function newWoodyEnd() {
  return {
    v: 1,
    reached: false, //   inside the forest once
    scene: null, //      null | 'rider' | 'met' (the Rider gone, the elves met) | 'words' (Gildor spoke at the fire)
    skipped: false,
    elbereth: false, //  the invocation opened here
    drink: false, //     the elven draught given
    talked: {}, //       { gildor: n, elfA: n, elfB: n }
    morning: false, //   the morning after (the elves gone) seen
    oakHits: 0,
    oak: false, //       RM-4 felled
    mt4: false,
    fox: 0, //           the fox's runs to the den
    foxNight: false,
    village: false,
    mo3: false, //       the depths reached
    pack: false, //      the white pack scattered (the leader defeated)
  };
}

/** Inside M08 (the zone box; the story's forest edge rule is x ≥ 760 inside M08). */
export const inZone = (x, y) => x >= ZONE.x0 && x <= ZONE.x1 && y >= ZONE.y0 && y <= ZONE.y1;
/** Inside the forest proper (east of the edge, inside the trees' box). */
export const inForest = (x, y) => x >= FOREST_EDGE_X && x <= FOREST.x1 && y >= FOREST.y0 && y <= FOREST.y1;
/** On the glade (the safe ring: no enemy steps inside it — TERV-2 3.7 TM-3). */
export const inGlade = (x, y, r = GLADE.safeR) => Math.hypot(x - GLADE.c[0], y - GLADE.c[1]) <= r;
