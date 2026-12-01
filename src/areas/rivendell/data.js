// W-53: the Rivendell hub — V10 (the path up from the Ford), V11 (the valley, the narrow bridge, the falls), V12 (the
// Last Homely House [ellenőrizendő]: the porch, the Hall of Fire [ellenőrizendő] with TV-5, the library, the smithy by
// the stream, the gardens on three terraces), VO1 (the upper falls path, the practice yard, VT-3). TERV-2 7.1 #4–#5,
// 7.4 V10–V12 / VO1, 7.6 "Völgyzugolyi alkony", 8.1 (the hub's services), 8.2–8.5, 12.2; TERV-2b 5.1 (the smith).
// Pure data (node and browser): the area (area.js), its generator (tools/rivendell/gen-hub.mjs) and the QA read it.
//
// Map metres: x east, y north (world X = x, Z = −y); heights are map metres over the baked datum. The tiles are the
// hub's own terrain under assets/world/rivendell/hub/ (tx 15–18 × ty 5–12 — the road's tiles end at x 959).
// Every text here is the game's own Hungarian (canon names only; [ellenőrizendő] / [értelmezés] marked in comments);
// the NPC cards are ≤ 3 lines, no quotation from the books.

export const AREA_ID = 'rivendell';
export const TERRAIN_AREA = 'rivendell/hub';
export const PROPS_URL = 'assets/world/rivendell/hub/props.json';
export const TILES = Object.freeze({ tx: Object.freeze([15, 18]), ty: Object.freeze([5, 12]), size: 64 });
/** The walkable rectangle (tall walls round it, area.js). */
export const EDGE = Object.freeze({ x0: 961, y0: 321, x1: 1215, y1: 831 });
/** The save block: state.world.rivendell (additive, optional). */
export const SAVE_KEY = 'rivendell';
/** The first day in Rivendell (October 1418 S.R. — 3018 T.A.: the hero arrives the evening after the Ford, okt. 21.). */
export const ARRIVAL_DAY = 21;
/** Gandalf (after Frodo wakes, okt. 24.) and Glóin (before the Council) from this day [értelmezés: a rest = a day]. */
export const LATE_DAY = 24;

export function newHubWorld() {
  return {
    reached: {}, //       zone id → true
    day: ARRIVAL_DAY, //  a rest at TV-5 is a night: +1 [értelmezés]
    talked: {}, //        npc id → times
    gifts: {}, //         gift key → true (once each)
    seen: {}, //          card key → true
    yard: { parries: 0, done: false },
    exchanged: 0, //      the smith's gift exchange: materials taken so far
  };
}

// ------------------------------------------------------------------------------------------------ the levels

/** The house's terrace levels (TERV-2 1.2 / 6: no level over another, offset in plan): 0 the gardens, 1 porch, 2 Hall. */
export const LEVEL = Object.freeze([54, 56.4, 58.8]);
/** elf_floor_4 slab top over its level. */
export const FLOOR = 0.3;
/** VO1: the plateau over the north wall (TERV-2 7.4: h 90) — the top of the 35 m fall. */
export const VO1_H = 90;
/**
 * The W-50b showcase's arrangement placed in the valley: showcase (x, y, h) → hub (x + SHOW.dx, y + SHOW.dy, h + SHOW.dh)
 * (qa/props/w50b-place.mjs built it for the fixed 3/4 camera looking north — TERV-2 1.2 "V12 a Ház termei 0°").
 */
export const SHOW = Object.freeze({ dx: -1120, dy: -1920, dh: LEVEL[0] });

// ------------------------------------------------------------------------------------------------ the ways

/** V10: the path up from the Ford, white stones marking it [értelmezés], switchbacks, h 7 → 120 (TERV-2 7.4). */
export const V10 = Object.freeze({
  half: 1.7,
  pts: Object.freeze([
    [960.5, 322, 7], [978, 334, 7], [1012, 366, 17], [1070, 384, 32], [1018, 414, 50], [1074, 440, 70], [1022, 470, 92], [1066, 496, 108], [1044, 516, 120],
  ].map((p) => Object.freeze(p))),
});
/** The rim (V10's end): the valley opens to the north all at once (TERV-2 7.4 "a hirtelen mélység", H 3). */
export const RIM = Object.freeze({ c: Object.freeze([1044, 524]), half: Object.freeze([12, 7]), h: 120 });
/** V11: the descent from the rim to the narrow bridge's south head (h 120 → 54.2). */
export const V11 = Object.freeze({
  half: 1.6,
  pts: Object.freeze([
    [1044, 530, 120], [1082, 543, 108], [1032, 558, 93], [1084, 573, 78], [1034, 588, 64], [1054, 601, 55.2], [1060, 607, 54.2],
  ].map((p) => Object.freeze(p))),
});
/** The south bank strip under the descent (the bridge's south head). */
export const SOUTH_BANK = Object.freeze({ c: Object.freeze([1060, 606]), half: Object.freeze([26, 4.5]), h: 54.2 });
/** VO1: the path up the valley's west side from level 0 to the plateau (h 54 → 90), then the plateau to the yard. */
export const VO1 = Object.freeze({
  half: 1.7,
  pts: Object.freeze([
    [1024, 660, 54], [1006, 668, 54.5], [1004, 702, 63], [1012, 738, 73], [1004, 770, 84], [1016, 790, VO1_H],
  ].map((p) => Object.freeze(p))),
});
/** The plateau over the north wall (VO1): x 996–1196, y 784–830. */
export const PLATEAU = Object.freeze({ c: Object.freeze([1096, 807]), half: Object.freeze([100, 23]), h: VO1_H });
/** The practice yard on the plateau (TERV-2 7.4 VO1 [értelmezés]: ≥ 24 × 18 m — 1.2 rule 2). */
export const YARD = Object.freeze({ c: Object.freeze([1104, 808]), half: Object.freeze([14, 10]), h: VO1_H });
/** The lookout at the 35 m fall's lip (VO1: "kilátó"). */
export const LOOKOUT = Object.freeze({ c: Object.freeze([1168, 786]), h: VO1_H });

// ------------------------------------------------------------------------------------------------ the water

/** The Bruinen in the valley (TERV-2 7.4 V11: a 10 m stream): from the falls down the east side, then west. */
export const STREAM = Object.freeze({
  width: 10,
  level: 50.6,
  bed: 49.9, //       0.7 m: wadeable everywhere (W-69 river rules: no deep water in the hub — nothing to drown in)
  bank: 54.2,
  pts: Object.freeze([
    [1176, 770], [1177, 720], [1179, 680], [1180, 640], [1166, 624], [1120, 620], [1060, 621], [1010, 618], [962, 612],
  ].map((p) => Object.freeze(p))),
  flow: 0.9,
});
/** The pools under the falls and the brook from the 20 m fall (the showcase's pool b) and the VO1 brook to the 35 m lip. */
export const POOLS = Object.freeze([
  Object.freeze({ id: 'pool-b', pts: Object.freeze([[1197, 740], [1180, 736]]), width: 7, level: 50.6 }),
  Object.freeze({ id: 'brook-vo1', pts: Object.freeze([[1190, 810], [1178, 800], [1176, 786]]), width: 4, level: 89.55 }),
]);

/** The narrow bridge without a parapet (TERV-2 7.4 V11, H 3): 18 m over the stream, N–S, onto the gate's way. */
export const BRIDGE = Object.freeze({
  c: Object.freeze([1060, 621]),
  yaw: 90, //            the kit piece spans its local x: turned to run south → north
  half: 10.4, //         the piece's half length (20.8 m with its feet)
  deck: 2.1,
  ground: 54.2,
  // W-69's profile slab: a walkable deck over the piece's stepped boxes (their tops 0.99 / 1.70 / 2.06 m) — the ends
  // flush with the banks (W-72's stuck pockets: no lip to catch on), local x along the span
  prof: Object.freeze([[-10.6, 0.02], [-9.0, 1.0], [-6.0, 1.72], [-3.0, 2.08], [0, 2.12], [3.0, 2.08], [6.0, 1.72], [9.0, 1.0], [10.6, 0.02]].map((p) => Object.freeze(p))),
  width: 1.5, //         the walkable deck's half width is width / 2 + 0.05
});

/** The three falls (TERV-2 7.4 V11: 12, 20, 35 m on the north and east walls): the kit pieces and the scrolling sheets. */
export const FALLS = Object.freeze([
  Object.freeze({ id: 'falls-35', kit: 'waterfall_c', at: Object.freeze([1176, 774]), base: LEVEL[0], h: 35, yaw: 0, sheet: Object.freeze({ w: 4.0 }) }),
  Object.freeze({ id: 'falls-20', kit: 'waterfall_b', at: Object.freeze([1200, 740]), base: LEVEL[0], h: 20, yaw: 90, sheet: Object.freeze({ w: 2.8 }) }),
  Object.freeze({ id: 'falls-12', kit: 'waterfall_a', at: Object.freeze([1194, 812]), base: VO1_H, h: 12, yaw: 90, sheet: Object.freeze({ w: 2.0 }) }),
]);

// ------------------------------------------------------------------------------------------------ the house

/** The interiors (W-29 interior volumes: the roof hidden, the camera-side wall cut to a stub; TERV-2 12.2). */
export const ROOMS = Object.freeze({
  // Hall of Fire 16 × 10 (TERV-2 7.4), level 2; the hearth on its north wall: TV-5
  hall: Object.freeze({ box: Object.freeze([1072.2, 735.2, 1087.8, 744.8]), floor: LEVEL[2] + FLOOR, roof: 'kit-roof-hall' }),
  // the library 10 × 7, level 1
  library: Object.freeze({ box: Object.freeze([1090.2, 698.7, 1099.8, 705.3]), floor: LEVEL[1] + FLOOR, roof: 'kit-roof-library' }),
  // the smithy 8 × 6, open on its south side, by the stream (level 0)
  smithy: Object.freeze({ box: Object.freeze([1158.2, 677.2, 1165.8, 683.0]), floor: LEVEL[0], roof: 'kit-roof-smithy' }),
  // the porch 14 × 8 (the Council's place): open arcades — no volume, its own camera yaw −30° (TERV-2 1.2)
  porch: Object.freeze({ box: Object.freeze([1053, 696.6, 1067, 703.4]), floor: LEVEL[1] + FLOOR, roof: null }),
});
/** "Harc tilos" (TERV-2 7.4 V12): the house and its terraces — the weapon stays sheathed (area.js). */
export const NO_FIGHT = Object.freeze({ x0: 1020, y0: 628, x1: 1200, y1: 778 });

/** TV-5: the hearth of the Hall of Fire (hub III; rest, level up, travel). */
export const FIRES = Object.freeze({
  'TV-5': Object.freeze({ id: 'TV-5', fire: Object.freeze([1080, 744.0]), stand: Object.freeze({ at: Object.freeze([1080, 740.4]), heading: 0 }), zone: 'V12', h: LEVEL[2] + FLOOR, hearth: true }),
});

/** Points of the hub (start, the arrival from the Ford, the cards' spots). */
export const P = Object.freeze({
  start: Object.freeze({ at: Object.freeze([970, 328]), heading: 60 }),
  fromRoad: Object.freeze({ at: Object.freeze([966, 325]), heading: 60 }),
  gate: Object.freeze([1060, 642]),
  stairUp: Object.freeze([1060, 678.4]),
  hallDoor: Object.freeze([1078, 734]),
  pavilion: Object.freeze([1120, 745]),
  niche: Object.freeze({ c: Object.freeze([1197.6, 812]), half: Object.freeze([1.6, 1.8]), loot: Object.freeze([1198.2, 812]) }), // VT-3 behind the 12 m fall
  // the exit back to the Ford (the road's east bank, its TV-4 side)
  exit: Object.freeze([964, 323.5]),
  // the bridge's two heads
  bridgeS: Object.freeze([1060, 609.6]),
  bridgeN: Object.freeze([1060, 632.4]),
});

// ------------------------------------------------------------------------------------------------ the people

/**
 * The NPCs (TERV-2 7.1 #5, 8.1). `kit`: the stand-in figure (kit-shire's people — the hub has no figures of its own yet
 * [értelmezés]); `tint`: a cloth colour mixed over the figure's own (skin kept); `day`: present from that day on.
 * `at`, `heading` (degrees clockwise from north), `h`: the floor (null = the ground).
 */
export const NPCS = Object.freeze([
  Object.freeze({ id: 'escort', hu: 'völgyzugolyi tünde', kit: 'npc_elf_a', at: Object.freeze([1048, 519.5]), heading: 0, tint: null, card: 'escort' }),
  Object.freeze({ id: 'glorfindel', hu: 'Glorfindel', kit: 'npc_elf_gildor', at: Object.freeze([1058.5, 701.2]), heading: 190, tint: Object.freeze({ color: '#e8dcb0', k: 0.55 }), scale: 1.04, h: LEVEL[1] + FLOOR, card: 'glorfindel' }),
  Object.freeze({ id: 'elrond', hu: 'Elrond', kit: 'npc_elf_gildor', at: Object.freeze([1075.6, 742.2]), heading: 160, tint: Object.freeze({ color: '#5a3c52', k: 0.6 }), scale: 1.03, h: LEVEL[2] + FLOOR, card: 'elrond' }),
  Object.freeze({ id: 'bilbo', hu: 'Bilbó', kit: 'npc_hobbit_a', at: Object.freeze([1084.6, 741.6]), heading: 200, tint: null, h: LEVEL[2] + FLOOR, card: 'bilbo' }),
  Object.freeze({ id: 'gandalf', hu: 'Gandalf', kit: 'npc_elf_b', at: Object.freeze([1064.4, 700.4]), heading: 170, tint: Object.freeze({ color: '#8d8f93', k: 0.8 }), scale: 1.06, h: LEVEL[1] + FLOOR, card: 'gandalf', day: LATE_DAY }),
  Object.freeze({ id: 'gloin', hu: 'Glóin', kit: 'npc_dwarf', at: Object.freeze([1055.2, 699.0]), heading: 150, tint: null, h: LEVEL[1] + FLOOR, card: 'gloin', day: LATE_DAY }),
  Object.freeze({ id: 'smith', hu: 'a völgyzugolyi kovács', kit: 'npc_elf_b', at: Object.freeze([1161.0, 679.2]), heading: 180, tint: Object.freeze({ color: '#6a5440', k: 0.55 }), card: 'smith', service: 'smith' }),
  Object.freeze({ id: 'lorekeeper', hu: 'a könyvtár őre', kit: 'npc_elf_a', at: Object.freeze([1096.6, 702.6]), heading: 200, tint: Object.freeze({ color: '#3f5470', k: 0.5 }), h: LEVEL[1] + FLOOR, card: 'lorekeeper', service: 'library' }),
  Object.freeze({ id: 'master', hu: 'a tünde-mester', kit: 'npc_elf_b', at: Object.freeze([1104, 815.5]), heading: 180, tint: Object.freeze({ color: '#556b4a', k: 0.5 }), card: 'master', service: 'yard' }),
]);
export const NPC_BY_ID = Object.freeze(Object.fromEntries(NPCS.map((n) => [n.id, n])));
/** How near (m) the {interact} prompt of an NPC comes up. */
export const TALK_R = 2.4;

/**
 * The NPC cards (TERV-2 14.3 W-53: "minden NPC-kártya ≤ 3 sor, nincs idézet"): a title and ≤ 3 lines of the game's own
 * words. Canon: Elrond's refuge, Bilbo in the Hall of Fire, Glorfindel at the Ford, Gandalf after Frodo wakes (okt. 24.),
 * Glóin come for the Council (FR II/1–2). [értelmezés]: the hero's encounters with them.
 */
export const CARDS = Object.freeze({
  escort: Object.freeze({ title: 'Völgyzugolyi tünde', lines: Object.freeze([
    'Egy tünde vár a Gázló fölött: Elrond küldte a Kilenc után kószálók elé.',
    'Fehér kövek jelölik a rejtett ösvényt a völgy pereméig.',
    'Onnan lefelé vezet az út, a keskeny kőhídon át a Házig.',
  ]) }),
  elrond: Object.freeze({ title: 'Elrond', lines: Object.freeze([
    'Völgyzugoly ura fogad: a Házban menedékre lelsz, a hideg és a félelem itt nem ér el.',
    'Meleg köpenyt és miruvort ad az útra, és Völgyzugoly fényét is megtanítja.',
    'A második gyűrűdnek is helyet nyit.',
  ]) }),
  bilbo: Object.freeze({ title: 'Bilbó', lines: Object.freeze([
    'Bilbó a Tűzcsarnokban jegyzetel, és verset farag a tűz mellett.',
    'Ha nálad van a régi vándorköpenye, nagy örömmel veszi vissza.',
    'Cserébe az útijegyzeteit adja, meg egy kis rézgyűrűt.',
  ]) }),
  glorfindel: Object.freeze({ title: 'Glorfindel', lines: Object.freeze([
    'A tünde úr a tornácon áll; a Gázlónál ő tartotta a tüzet a Lovasok ellen.',
    'Látta, hogyan söpörte el őket az ár, és hogy te is kitartottál fent a zátonyon.',
    'Ha a vízbe szorítottad őket, a tünde íját adja neked.',
  ]) }),
  gandalf: Object.freeze({ title: 'Gandalf', lines: Object.freeze([
    'A szürke vándor csak Frodó felépülése után ér rá.',
    'Röviden kikérdez az útról, az orkokról és a vargokról a Ködhegység alján.',
    'Figyelmeztet: a Kilenc lova elveszett, de ők maguk nem pusztultak el.',
  ]) }),
  gloin: Object.freeze({ title: 'Glóin', lines: Object.freeze([
    'Glóin, Gróin fia a Magányos Hegyről jött a Tanácsra.',
    'Kovácstanácsot ad: a legjobb törp acélt Mória mélyén sejti.',
    'Egy törp sisakot ad ajándékba, és egy láncinget is eladna.',
  ]) }),
  smith: Object.freeze({ title: 'A völgyzugolyi kovács', lines: Object.freeze([
    'Egy névtelen tünde kovács dolgozik a patak melletti műhelyben.',
    'Ötödik fokig erősíti a fegyvert, tünde-élezést és nyugathoni átitatást ad.',
    'Megtisztítja a Lovas törött markolatát, és a fegyver-képességeket is csiszolja.',
  ]) }),
  lorekeeper: Object.freeze({ title: 'A könyvtár őre', lines: Object.freeze([
    'A könyvtár őre leírásokat őriz a Megyéről, a Sírbuckákról és a Troll-vadonról.',
    'Itt hallhatod Gildor dalát is, és újrarendezheted a tehetségeidet.',
  ]) }),
  master: Object.freeze({ title: 'A tünde-mester', lines: Object.freeze([
    'A gyakorlóudvar mestere a hárítást tanítja az edzőbábun.',
    'Három jó hárítás után tünde-szövésű inget ad, és megnyitja a mester-tehetségeket.',
  ]) }),
});

/** The library's lore cards (TERV-2 8.1: own words; ≤ 3 lines too). */
export const LORE = Object.freeze([
  Object.freeze({ id: 'shire', title: 'A Megye', lines: Object.freeze(['Kis, zöld ország a Baranduin mentén, hobbitok lakják.', 'A szomszédaik alig ismerik; ők maguk a nagyvilágot még kevésbé.', 'A kószák évszázadok óta őrzik a határait — csendben.']) }),
  Object.freeze({ id: 'downs', title: 'A Sírbuckák', lines: Object.freeze(['Ősi királyok halmai a Megyétől keletre.', 'Az angmari háború után gonosz lelkek fészkeltek a sírokba.', 'Köd ül a dombokon; aki eltéved, könnyen nem jön vissza.']) }),
  Object.freeze({ id: 'trollshaws', title: 'A Troll-vadon', lines: Object.freeze(['Erdős dombvidék a Mitheithel és a Brúinen között.', 'Régi várak romjai állnak benne, trollok járnak éjjel.', 'A napfény kővé dermeszti őket.']) }),
  Object.freeze({ id: 'nine', title: 'A Kilenc Lovas', lines: Object.freeze(['A Sötét Úr kilenc szolgája, fekete köpenyben, fekete lovon.', 'A tűz és a víz árt nekik; Elbereth neve megrettenti őket.', 'A Gázlónál a lovaikat vesztették el — ők maguk visszatérnek.']) }),
]);

// ------------------------------------------------------------------------------------------------ the services

/** The smith's gift exchange (TERV-2 8.1: "a kincset a kovács anyagra váltja 4:1") [értelmezés: 4 × the dwarf's price]. */
export const EXCHANGE = Object.freeze([
  Object.freeze({ id: 'smithIron', price: 200 }), //      the dwarf sells it for 50 (TERV-2 8.6)
  Object.freeze({ id: 'ancientWork', price: 800 }), //    [értelmezés] 4 × a smith's iron
]);
/** Glóin's dwarf mail (TERV-2 8.3 "vétel"; W-60: bought for treasure, not experience) [értelmezés: the price]. */
export const GLOIN_SALE = Object.freeze({ id: 'dwarf-mail', price: 900 });
/** The parry practice (VO1): good parries to the shirt and the master's flag (TERV-2b 2.1 elfMaster). */
export const YARD_RULE = Object.freeze({ parries: 3, dummyAt: Object.freeze([1104, 812.8]), dummyHeading: 180, practice: Object.freeze([[1097, 805], [1111, 805]]) });
/** Miruvor (TERV-2 8.5): 3 doses (TU-14 +1), filled in Rivendell at TV-5. */
export const MIRUVOR = Object.freeze({ doses: 3 });

/** The hub's loot spots (W-59 cache rows; the W-64 glint): VT-3 behind the 12 m fall, the pavilion's chest (V12). */
export const HUB_CACHES = Object.freeze([
  Object.freeze({ id: 'w53-vt3', zone: 'VO1', at: Object.freeze([...P.niche.loot]), hu: 'egy fülke a vízesés mögött', items: Object.freeze([Object.freeze(['elven-silver-ring', 1])]), treasure: 0 }),
  Object.freeze({ id: 'w53-pavilion', zone: 'V12', at: Object.freeze([1122.6, 746.6]), hu: 'egy csomag a pavilon padja alatt', items: Object.freeze([Object.freeze(['silver-fillet', 1])]), treasure: 0 }),
]);

// ------------------------------------------------------------------------------------------------ zones, objective

export const ZONES = Object.freeze([
  Object.freeze({ id: 'V10', hu: 'Ösvény a völgybe', test: (x, y) => y < 530 }),
  Object.freeze({ id: 'VO1', hu: 'Felső vízesés-ösvény', test: (x, y) => y >= 776 || (x < 1016 && y > 664) }),
  Object.freeze({ id: 'V12', hu: 'Az Utolsó Meghitt Ház', test: (x, y) => y >= 630 && x >= 1016 }),
  Object.freeze({ id: 'V11', hu: 'Völgyzugoly völgye', test: () => true }),
]);
export const zoneAt = (x, y) => ZONES.find((z) => z.test(x, y))?.id || null;

/** The main objective chain (W-63): the rim → over the bridge → the Hall of Fire → Elrond; then the house is free. */
export const STEPS = Object.freeze([
  Object.freeze({ id: 'rim', target: Object.freeze([...RIM.c]), line: 'Kövesd a fehér köveket fel a völgy pereméig.', done: (R) => !!R.reached.V11 || !!R.reached.V12 }),
  Object.freeze({ id: 'bridge', target: Object.freeze([...P.bridgeN]), line: 'Le a völgybe, át a keskeny kőhídon.', done: (R) => !!R.reached.V12 }),
  Object.freeze({ id: 'hall', target: Object.freeze([...FIRES['TV-5'].stand.at]), line: 'A Tűzcsarnok kandallója: pihenj meg.', done: (R) => R.lit.includes('TV-5') }),
  Object.freeze({ id: 'elrond', target: Object.freeze([...NPC_BY_ID.elrond.at]), line: 'Beszélj Elronddal a Tűzcsarnokban.', done: (R) => !!R.talked.elrond }),
  Object.freeze({ id: 'free', target: Object.freeze([...FIRES['TV-5'].stand.at]), line: 'Völgyzugoly: a kovács, a könyvtár, a gyakorlóudvar.', done: () => false }),
]);

/** The 3/4 camera (TERV-2 1.2): V10–V11 0°, the halls 0°, the porch −30° (an outdoor volume over the porch). */
export function cameraVolumes() {
  const R = ROOMS;
  const vol = (id, r, y, ceiling = 5.0) => ({ id: `rv-${id}`, kind: 'interior', box: [...r.box], yaw: 0, floor: r.floor, ceiling, y, cut: [r.box[0] - 0.4, r.box[1] - 0.4, r.box[2] + 0.4, r.box[3] + 0.4], roofs: [r.roof] });
  return [
    vol('hall', R.hall, [LEVEL[2] - 0.4, LEVEL[2] + 3.7]),
    vol('library', R.library, [LEVEL[1] - 0.4, LEVEL[1] + 3.6]),
    vol('smithy', R.smithy, [LEVEL[0] - 0.6, LEVEL[0] + 3.0]),
    { id: 'rv-porch', kind: 'outdoor', box: [1050, 693, 1070, 707], yaw: -30, blend: 30 },
  ];
}

// ------------------------------------------------------------------------------------------------ the lines

export const LINES = Object.freeze({
  arrive: 'Völgyzugoly',
  intro: 'A Gázló fölött egy tünde vár rád. Kövesd a fehér köveket.',
  rimTitle: 'Völgyzugoly völgye',
  rim: 'A perem alatt hirtelen nyílik a mélység: fenyők, nyírek, vízesések, lent a Ház fényei.',
  houseTitle: 'Az Utolsó Meghitt Ház',
  house: 'A tündék Háza: itt nem vonsz fegyvert.',
  noFight: 'Völgyzugolyban a fegyver hüvelyben marad.',
  hearthLight: 'Pihenés a Tűzcsarnok kandallójánál',
  rest: 'E / Y: Pihenés a kandallónál',
  litTitle: 'A Tűzcsarnok',
  lit: 'A kandalló tüze sosem alszik ki. Itt megpihenhetsz, és innen utazhatsz.',
  talk: (name) => `E / Y: Beszélgetés (${name})`,
  service: (name) => `E / Y: ${name}`,
  newDay: (d) => `Október ${d}. — Völgyzugolyban lassabban telik az idő.`,
  miruvorRefill: (n) => `A miruvoros kulacs megtelt (${n} adag).`,
  exitPrompt: 'E / Y: Vissza a Gázlóhoz',
  exitDev: 'A Gázlóhoz vezető út (a fejlesztői belépőnél nincs visszaút).',
  lootPrompt: 'E / Y: Átkutatás',
  niche: 'Fülke a vízesés mögött',
  lookout: 'A vízesés pereméről az egész völgy látszik, lent a Ház teraszai.',
  // gifts and services
  gotCloak: 'Elrond ajándéka: völgyzugolyi gyapjúköpeny.',
  gotMiruvor: (n) => `Miruvor ×${n} — a völgyzugolyi szíverősítő.`,
  gotRingSlot: 'Megnyílt a második gyűrű-hely.',
  gotMoonstone: 'Völgyzugolyi holdkő-gyűrű.',
  gotLight: 'Új fohász: Völgyzugoly fénye.',
  gotBow: 'Glorfindel ajándéka: tünde rövid íj.',
  noBow: 'Glorfindel bólint: a Lovasokat nem te szorítottad a vízbe, de kitartottál.',
  bilboTook: 'Bilbó visszakapta a vándorköpenyét. Cserébe: útijegyzetek és egy kis rézgyűrű.',
  bilboNoCloak: 'Bilbó a köpenyéről kérdez — nincs nálad.',
  gotHelm: 'Glóin ajándéka: törp sisak.',
  gloinSold: 'Glóin eladta a törp láncinget.',
  gloinNo: 'Nincs elég kincsed.',
  shirt: 'A tünde-mester ajándéka: tünde-szövésű ing.',
  parryGood: (n, k) => `Jó hárítás (${n} / ${k}).`,
  parryStart: 'A bábu támad: hárítsd a csapását (LT a pajzzsal vagy a kardon).',
  parryDone: 'A mester elégedett: a tünde-mester tehetségei megnyíltak.',
  gildorSong: 'Gildor dala a könyvtárban: a tünde-tudás csúcsa megnyílt.',
  libraryRespec: 'A tehetségeid újrarendezve.',
  noBowYet: 'A tünde rövid íj a felszerelésed közé került. Bal kézbe: D-pad balra / 5 (fáklya → íjak).',
});

/** The hub's numbers checked by the QA (N2). */
export const CHECK = Object.freeze({
  bridgeLen: 18, //       TERV-2 7.4 V11
  falls: Object.freeze([12, 20, 35]),
  porch: Object.freeze([14, 8]),
  hall: Object.freeze([16, 10]),
  library: Object.freeze([10, 7]),
  smithy: Object.freeze([8, 6]),
  cardLines: 3,
});
