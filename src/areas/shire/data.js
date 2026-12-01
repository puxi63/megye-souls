// W-40a: the data of the Shire's first part (TERV-2 3.3 M01–M04, 3.4, 3.6–3.8, 2.1–2.2 rows 1–3) — places, the
// prologue's script points, the loot, the Hungarian lines. Pure data (no three, no DOM): the node QA imports it.
//
// Coordinates: MAP metres (x east, y north; TERV-2 3.3), world X = x, Z = −y. Headings: degrees clockwise from north.
// Names: canon names only; uncertain ones [ellenőrizendő] (TERV-2 3.2), own interpretations [értelmezés] — in the
// comments; the UI strings carry the names the TERV-2 name table allows in the UI.

export const AREA_ID = 'shire';
export const TERRAIN_AREA = 'shire';
export const PROPS_URL = 'assets/world/shire/props.json';

/** The interiors (W-36 plans, the W-40a copies: closed front door, kitchen window, smial_hillcap). */
export const INTERIORS = Object.freeze({
  bagEnd: Object.freeze({ id: 'bag-end', url: 'assets/interiors/shire/bag-end.json', at: [131.7, 626.0], floor: 33.0 }),
  mill: Object.freeze({ id: 'mill', url: 'assets/interiors/shire/mill.json', at: [166.0, 530.5], floor: 9.3 }),
  // W-40b: the Green Dragon (the W-40a 18 × 10 m building plan; its origin = the south-west corner; TERV-2 3.3 M05
  // (395, 452) is its centre; floor h 9.0 — TERV-2 says h 6, lifted above the Water's surface 7.8)
  dragon: Object.freeze({ id: 'green-dragon', url: 'assets/interiors/shire/green-dragon.json', at: [386.2, 447.2], floor: 9.0 }),
});

/** The Water (a Víz [ellenőrizendő]) and the mill race as stylized water (W-35 atmos.water). */
export const WATER = Object.freeze([
  Object.freeze({ name: 'shire-water', level: 7.8, width: 11, flow: 0.55, path: [[-4, 544], [60, 538], [120, 530], [160, 522], [185, 520], [205, 519], [240, 516], [290, 509], [340, 500], [390, 487], [452, 472]] }),
  Object.freeze({ name: 'shire-millrace', level: 7.8, width: 3.2, flow: 1.1, path: [[180.4, 541.5], [180.4, 528], [181, 521]] }),
  // W-40b: Bywater pool (the Water runs into it; one wide still ribbon under its banks)
  Object.freeze({ name: 'bywater-pool', level: 7.8, width: 38, flow: 0.05, path: [[428, 476.5], [484, 475.5]] }),
]);

/** Places (map metres) and headings of the script. */
export const P = Object.freeze({
  start: Object.freeze({ at: [132.7, 623.1], yaw: 20 }), // the guest room (TERV-2 3.3 M01: "a kósza ágya") [értelmezés]
  pack: [134.1, 623.35], //            the ranger's own gear on the chest by the bed
  hearth: [146.6, 625.38], //          TM-1, the parlour hearth (its anchor)
  hearthStand: Object.freeze({ at: [146.6, 624.0], yaw: 0 }), // where the hero stands up after a rest / faint
  staff: [150.1, 628.3], //            the umbrella stand by the hall pegs: the old walking staff (TERV-2 3.8 M01)
  pantry: [137.45, 630.5], //          honey bread ×2, seed-cake
  study: [145.0, 629.4], //            Bilbo's package: the cloak + 1 firework
  window: [142.7, 632.1], //           the kitchen window (inside)
  windowOut: Object.freeze({ at: [142.7, 640.4], yaw: 30 }), // the Hill's back behind the kitchen
  doorIn: [150.0, 622.7], //           the round front door from inside (the entrance)
  riderDoor: Object.freeze({ at: [150.0, 619.6], yaw: 0 }), //   ME-R1: outside the round door, sniffing
  riderGate: Object.freeze({ at: [150.0, 595.6], yaw: 180 }), // ME-R1 (M02): at the green gate, looking down the lane
  riderGaffer: Object.freeze({ at: [158.0, 585.9], yaw: 0 }), // ME-R1b: at the Gaffer's door, Row A [értelmezés: the red door]
  riderPark: Object.freeze({ at: [60, 700], yaw: 180 }), //     off the play area (spawned at load: his programs in the warm-up)
  eastFlank: [204, 618], //            the Hill's east flank: the Rider goes down to the Gaffer's door
  partyTree: [232, 604],
  mt1: [230.4, 601.6], //              MT-1: the hollow between the Party Tree's roots
  millDoor: [169.0, 530.5], //         the mill's south door (MO2, locked: the key of ME-02)
  mt2: [176.6, 537.6], //              MT-2: the money chest in the niche under the wheel
  yard: [192, 534], //                 the mill yard (M04)
  rm1: [167.0, 607.0], //              RM-1: the kitchen-garden back gate in the garden's east fence (opens from inside)
  rm2: [345.0, 500.2], //              RM-2: the sluice plank over the Water towards Bywater (lowered from the south)
  rm2Lever: [346.6, 488.0], //         the plank's winch on the south (Bywater) bank (W-69: was 493.6, down in the bed)
  bridgeEnd: [200, 508.5], //          the bridge's south end: Éj I ends (TERV-2 3.5 → Hajnal)
  vistaTop: [143, 652], //             the Hill top (TERV-2 1.2 vista "a Domb teteje")
});

/** The drovers at the mill (TERV-2 3.6 ME-01 / ME-02: W-13d "light" knife brigands; W-41b's drovers come later). */
// W-40b (the W-41b hand-over): the W-41b knife drover — the W-13d light knife brigand's outfit variant (the same rows
// and numbers), Lotho's men [értelmezés]
export const MILL_MEN = Object.freeze([
  Object.freeze({ id: 'ME-01', type: 'drover-knife', at: [188.6, 533.2], yaw: 80, drop: Object.freeze({ lampOil: 1 }) }),
  // W-40b (the W-41d hand-over; TERV-2b 4.5 P-H1 "malom-rakodók … kopó"): Lotho's hound with the mill men [értelmezés:
  // by day too]; it drops nothing — K1 is crossed when the hound lies dead as well
  Object.freeze({ id: 'ME-01h', type: 'hound', at: [196.2, 530.4], yaw: 250, drop: Object.freeze({}) }),
  Object.freeze({ id: 'ME-02', type: 'drover-knife', at: [193.6, 536.2], yaw: 250, drop: Object.freeze({ millKey: 1 }) }),
]);

/** Hiding spots inside Bag End (TERV-2 3.6 ME-R1: "kamra, ágy alatt"): rectangles / discs (map), the cover kind. */
export const HIDES = Object.freeze([
  Object.freeze({ id: 'pantry2', rect: [133.75, 628.75, 136.05, 630.95], kind: 'hedge' }),
  Object.freeze({ id: 'pantry1', rect: [136.35, 628.75, 138.55, 630.95], kind: 'hedge' }),
  Object.freeze({ id: 'bed1', c: [137.3, 624.6], r: 1.25, kind: 'hedge' }),
  Object.freeze({ id: 'bed2', c: [134.1, 624.6], r: 1.25, kind: 'hedge' }),
]);

/** The prologue's tunables (frames at 60 Hz, metres). [B] — playtest tunes them. */
export const PROLOGUE = Object.freeze({
  sniffEvery: 360, //      a sniff at the door every 6 s
  sniffs: 3, //            three sniffs, then the cloak gives him away (TERV-2 2.2 row 1)
  sniffHear: 9.0, //       un-hidden within this of the door at a sniff's end → found
  forceFrames: 60 * 40, // the door forced: 40 s to get out through the window
  r1bSee: 14, //           R1b: un-hidden within this of the Rider → seen
  r1bCone: 22, //          … or standing (not crouched) in his 110° cone within this
  r1bTalkFrames: 60 * 50, // the Gaffer talk lasts 50 s at most
  pickup: 1.6, //          interaction reach
  millNear: 24, //         the mill fight's tutorial lines start within this of the yard
  endR: 3.5,
});

/** The intro cards (TERV-2 2.1: 4 stills, ≤ 60 s, skippable). */
export const INTRO = Object.freeze([
  Object.freeze({ title: 'A Megye határa', body: 'A kószák titokban őrzik a Megye határait. Egy határ-őrhely tüzénél ülsz — a hobbitok mit sem tudnak rólatok.' }),
  Object.freeze({ title: 'Szeptember eleje', body: 'A déli határon idegen szekerek kísérőivel kerültél harcba, és megsebesültél. Hobbit szekeresek Hobbitfalvára vittek; Frodó befogadott Zsákos-végre.' }),
  Object.freeze({ title: 'Szeptember 23., este', body: 'Frodó, Samu és Pippin a hátsó kerten át indultak útnak. A küszöbön Frodó még visszaszólt: Bilbó régi köpenye a dolgozószobában vár rád — „add vissza neki egyszer”.' }),
  Object.freeze({ title: 'Szag a köpenyen', body: 'Zsákos-vég, az éjszaka. A ház félig üres, a ládák az ajtóig érnek. A kerek ajtón túl csend van.' }),
]);

/** The Hungarian lines of the prologue (TERV-2 2.2 rows 1–3; the Rider's words [értelmezés]). */
export const LINES = Object.freeze({
  start: 'Zsákos-vég, éjjel. Szedd össze a holmidat.',
  pack: 'Összeszedted a felszerelésed: kard, vadászkés, fáklya, kósza-ruha és köpeny, kulacs, athelas, dobókések, tűzszerszám, köszörűkő.', // (W-64: the whole kit)
  packAuto: 'A holmidat magadhoz vetted, mielőtt kiléptél.', // W-64: the safety net when the house is left without it
  studyNeedsPack: 'Bilbó csomagja — előbb vedd fel a holmidat a vendégszobában.', // W-64: an info line (no button)
  hearthLit: 'Feléleszted a kandalló parazsát. Itt pihenhetsz — és ide térsz vissza, ha elájulsz.',
  staff: 'Az esernyőtartóban egy öreg vándorbot áll.',
  pantry: 'A kamrában maradt két mézes kenyér és egy köménymagos kalács.',
  cloak: 'Bilbó csomagja: a régi vándorköpeny, és benne egy ott felejtett tűzijáték.',
  silence: 'Csend. Aztán szimatolás a kerek ajtó előtt.',
  hide: 'Valaki — valami — áll az ajtó előtt. Bújj el!',
  sniff: 'Szimatolás…',
  zsakos: '„Zsákos?”',
  cloakSmell: 'A köpeny… A Lovas megérezte rajtad a Zsákos-szagot.',
  force: 'Az ajtót feszegetik! Menekülj a konyhaablakon!',
  caught: 'Rettegés — a Lovas rád talált.',
  restart: 'Újra Zsákos-végen.',
  restartHill: 'Újra a Domb hátán.',
  window: 'Kimászol a konyhaablakon a Domb hátára.',
  windowBack: 'A konyhaablakot kívülről nem éred el.',
  gate: 'A sötét alak a kertkapuban áll, és a Domb alja felé fordul. Kerüld meg a Dombot keletről.',
  gaffer: 'Lent a Domb alján a Lovas az egyik kerek ajtó előtt áll. Valaki résnyire nyitotta.',
  gafferTalk: Object.freeze(['„…Zsákos…”', '„Elment. Nem lakik itt többé.”', '„…hová?”', '„…Bakföldére, azt mondják…”']),
  riderGone: 'Patadobogás távolodik keletre. A Lovas elment — egyelőre.',
  millSeen: 'Lent a malomnál lámpafény: két idegen, nagydarab ember rakodik.',
  millDone: 'A malomudvar elcsendesedett.',
  millKey: 'A hajcsárnál egy nagy vaskulcs volt: a malom kulcsa.',
  lampOil: 'Lámpaolaj-korsó.',
  millLocked: 'A malom ajtaja zárva.',
  millOpen: 'Kinyitod a malom ajtaját.',
  mt1Hint: 'Az Ünnepfa tövében frissen kiásott föld…',
  mt1: 'A gyökerek közti üregben: egy tűzijáték és egy rézgyűrű tölgylevéllel.',
  mt2: 'Lotho pénzesládája: kincs és egy darab kovácsvas.',
  rm1: 'Kinyitod a konyhakert hátsó kiskapuját.',
  rm1Closed: 'A kiskapu belülről nyílik.',
  rm2Up: 'A zsilip-pallót a túlpartról lehet leengedni.',
  rm2: 'Leengeded a zsilip-pallót: most átjárhatsz rajta.',
  end: 'Hajnalodik. Hobbitfalva mögötted alszik — a Lovas a köpeny szagát követi.',
  endNote: 'A prológus vége. Tovább: a Vízpart és a Zöld Sárkány.',
});

/** The objective lines (top of the screen, the area's own; W-42 / W-21e bring the real guidance). */
export const OBJECTIVES = Object.freeze({
  pack: 'Vedd fel a holmidat a vendégszobában',
  hearth: 'Éleszd fel a kandallót a nappaliban',
  cloak: 'Bilbó csomagja a dolgozószobában vár',
  hide: 'Bújj el — a kamrában vagy egy ágy mellett',
  window: 'Menekülj a konyhaablakon',
  outside: 'Kerüld meg a Dombot keletről, és juss le a Domb aljára',
  gaffer: 'Oson el a Lovas mögött a kerteken át, le a malomhoz',
  mill: 'A malomnál két idegen rakodik',
  bridge: 'Kelj át a kőhídon a Víz túlpartjára',
  done: 'Tovább Vízpartra, a Zöld Sárkányhoz',
});

/** The prompt lines ({cmd} = the button glyph of the current device: src/ui/text.js). */
export const PROMPTS = Object.freeze({
  pack: '{interact} Felveszed a holmidat',
  hearth: '{interact} Feléleszted a parazsat',
  rest: '{interact} Pihenés a kandallónál',
  staff: '{interact} Elveszed a vándorbotot',
  pantry: '{interact} Kiveszed az ételt',
  study: '{interact} Kibontod Bilbó csomagját',
  window: '{interact} Kimászol az ablakon',
  door: 'A kerek ajtó zárva — soha nem nyílik.',
  rm1: '{interact} Kinyitod a kiskaput',
  mt1: '{interact} Benyúlsz a gyökerek közé',
  millDoor: '{interact} Kinyitod a malom ajtaját',
  mt2: '{interact} Kinyitod a ládát',
  rm2: '{interact} Leengeded a pallót',
});

/** The prologue's stages, in order (save: state.world.shire.stage). */
export const STAGES = Object.freeze(['intro', 'house', 'rider', 'escape', 'outside', 'gaffer', 'mill', 'bridge', 'done']);

/**
 * W-63 (a W-40g leftover): the load caption names the place the save resumes at — Bag End before the escape (the run
 * stands in the hole) or at TM-1, else the lit fire it stands at; none when the place is not a known fire (a
 * checkpoint on the Hill: the area's own reset line speaks there).
 */
export const RESTART_AT = Object.freeze({
  'TM-1': LINES.restart,
  'TM-2': 'Újra a Zöld Sárkányban.',
  'TM-2b': 'Újra az Arany Sügérben.',
  'TM-3': 'Újra Gildor tábortüzénél.',
  'TM-4': 'Újra Zsizsik gazda konyhájában.',
  'TM-5': 'Újra a keleti stégen.', // W-40f
});
export function restartLine(stage, fireId) {
  const i = STAGES.indexOf(stage);
  if (i >= 0 && i < STAGES.indexOf('outside')) return LINES.restart;
  return (fireId && RESTART_AT[fireId]) || null;
}

/** A fresh prologue record (additive save field `world.shire`; W-40a). */
export function newShireWorld() {
  return { v: 1, stage: 'intro', got: {}, opened: {}, checkpoint: null, millMen: {} };
}

// ------------------------------------------------------------------------------------------------- W-40b: M05–M06
// TERV-2 3.3 M05 (Bywater, the Green Dragon hub TM-2, the wandering dwarf merchant K-35, the cudgel task) and M06 (the
// East Road and the fields: ME-03 / ME-04 at the overturned cart, TERV-2b 4.5 P-H2 with the lasso man, P-H7 the road
// patrol, P-W1 at night); 3.7 TM-2; 3.8 the loot of M05 / M06; 8.6 the merchant's stock. Names: Vízpart, Zöld Sárkány,
// Keleti Út — TERV-2 3.2 ([ellenőrizendő] where marked there); the landlord and the dwarf stay unnamed.

/** The Bywater / East Road places (map metres). */
export const P2 = Object.freeze({
  hearth: [386.95, 450.8], //            TM-2, the taproom hearth on the inn's west wall (plan [0.72, 3.6])
  hearthStand: Object.freeze({ at: [388.4, 450.8], yaw: 270 }), // where the hero stands up after a rest (facing the fire)
  innDoor: [389.2, 446.6], //            the taproom's round door (outside)
  landlord: [396.4, 450.8], //           the counter's taproom side (the landlord stands behind it)
  cudgel: [391.8, 453.6], //             the cudgel on the taproom's north wall
  dwarf: [402.4, 436.4], //              the merchant's stall (in front of his cart)
  hobbitsYard: [391.8, 439.6], //        two hobbits gossiping in the yard
  hobbitsIn: [392.6, 450.2], //          two hobbits in the taproom
  arrive: [372, 444], //                 the lane reaches Bywater: the morning comes, the hub's objective
  cart: [560, 398], //                   the overturned cart of the trap (M06)
  camp: [557.5, 386.5], //               the crew's fire south of the cart (their night camp [értelmezés])
  barnLoft: [588.5, 421.0], //           the barn: the loot (2 tow, a mushroom basket) at its door
  roadEast: [700, 384], //               the East Road leaves the map east (later areas)
  laneSE: [588, 324], //                 the green lane leaves towards the Green Hill Country (W-40c)
});

/** The M06 day bands (TERV-2b 4.5 / 4.7: P-H2 the cart trap, P-H7 the road patrol). Ids: TERV-2 3.6 ME-03 / ME-04. */
export const M06_BANDS = Object.freeze([
  Object.freeze({ id: 'ME-03', band: 'cart', type: 'drover-knife', at: [557.6, 400.6], yaw: 200, trap: true }),
  Object.freeze({ id: 'ME-04', band: 'cart', type: 'drover-club', at: [562.8, 401.2], yaw: 160, trap: true }),
  // TERV-2b 4.5 P-H2 adds the lasso man (Ú-7) to the trap [értelmezés: ME-04b]
  Object.freeze({ id: 'ME-04b', band: 'cart', type: 'drover-lasso', at: [565.4, 396.2], yaw: 230, trap: true }),
  // P-H7: a club man and an archer walking the road between Bywater's east end and the fields
  Object.freeze({ id: 'ME-P1', band: 'patrol', type: 'drover-club', at: [512, 412], yaw: 110, patrol: [[512, 412], [540, 404], [600, 392], [650, 387]] }),
  Object.freeze({ id: 'ME-P2', band: 'patrol', type: 'drover-archer', at: [508, 414], yaw: 110, patrol: [[508, 414], [536, 406], [596, 394], [646, 389]] }),
  // W-41d hand-over: a hound walks with the patrol (Ú-8: it scents the hero upwind — the Shire's wind blows from the
  // west, ctx.wind) [értelmezés: TERV-2b P-H7 has none by day]
  Object.freeze({ id: 'ME-PH', band: 'patrol', type: 'hound', at: [516, 410], yaw: 110, patrol: [[516, 410], [544, 403], [604, 391], [654, 386]] }),
  // W-41d hand-over: the southern spy (Ú-9) of the zone, by day on the green lane south of the road — seen, he runs to
  // the nearest band and signals with his lantern
  Object.freeze({ id: 'ME-S1', band: 'spy', type: 'spy', at: [546, 382], yaw: 330 }),
]);
/** The night (TERV-2b 4.7 M06 night: P-W1 in the fields; the cart crew asleep at their fire [értelmezés]). */
export const M06_NIGHT = Object.freeze({
  wolves: Object.freeze([
    Object.freeze({ id: 'ME-W0', type: 'wolf-leader', at: [612, 360], yaw: 300 }),
    Object.freeze({ id: 'ME-W0b', type: 'wolf', at: [616, 356], yaw: 320 }),
    Object.freeze({ id: 'ME-W0c', type: 'wolf', at: [607, 355], yaw: 280 }),
  ]),
  // the sleepers round the crew's fire: [band member id, angle round the fire (deg, 0 = north, clockwise), distance]
  sleepers: Object.freeze([['ME-03', 300, 2.7], ['ME-04', 200, 2.8], ['ME-04b', 120, 2.6]]),
  // the camp's awake hounds (TERV-2b 4.5 P-H3 "kopó ×2"): the code spawns them (W-40c's MO6 camp uses it); the M06
  // crew's small fire keeps none — tested: an awake hound at the fire notices a crouched hero at 13 m even downwind
  // with the torch stowed, so the W-41b coup de grâce could never be reached here [értelmezés]
  guards: Object.freeze([]),
});
/** The Shire's wind (TERV-2 3.5 "Szél: Ny-ról"): the direction it blows TOWARDS (world x, z) — the W-41d hounds' noses. */
export const WIND = Object.freeze({ x: 1, z: 0 });
/** The trap (TERV-2 3.6 ME-03 / ME-04: "segítséget kérnek, 4 m-en támadnak"). */
export const TRAP = Object.freeze({ call: 18, strike: 4 });

/** Flammable spots for the torch drovers (W-41b fire.addIgnitable): the M06 haystacks, the pool's reeds. */
export const IGNITABLES = Object.freeze([
  ...[[612, 416], [620, 434], [569, 437], [606, 442], [566, 369], [585, 359], [660, 415], [684, 424]].map(([x, y]) => Object.freeze({ x, y, r: 1.6, kind: 'haystack' })),
  Object.freeze({ x: 433, y: 474, r: 2.4, kind: 'reeds' }),
]);

/**
 * The wandering dwarf's stock (TERV-2 8.6; paid in treasure — TERV-2b 1.3 "Kincs → kereskedő" [the newer table: K-38's
 * "tapasztalatért" read as the treasure counter]). `n`: limited stock (the save counts what is bought), null =
 * unlimited. `needs`: the data table that must hold the id (a weapon / item not in the game data yet is not offered).
 * `athelasRoot` = TERV-2 8.6 "kulacs-töltet-növelő" [értelmezés: the existing flaskMax upgrade item].
 */
export const SHOP = Object.freeze([
  Object.freeze({ id: 'athelas', kind: 'item', price: 120, n: 2 }),
  Object.freeze({ id: 'tow', kind: 'item', price: 15, n: null }),
  Object.freeze({ id: 'lampOil', kind: 'item', price: 80, n: 4 }),
  Object.freeze({ id: 'smithIron', kind: 'item', price: 150, n: 3 }),
  Object.freeze({ id: 'pipeWeed', kind: 'herb', price: 40, n: null }),
  Object.freeze({ id: 'athelasRoot', kind: 'item', price: 900, n: 1 }),
  Object.freeze({ id: 'leather-vest', kind: 'armour', price: 350, n: 1 }),
  Object.freeze({ id: 'smith-hammer', kind: 'weapon', price: 600, n: 1, needs: 'weapon' }),
  Object.freeze({ id: 'arrows', kind: 'item', price: 60, n: null, pack: 10, needs: 'item' }),
  // W-21d (TERV-2 1.4: the dwarf's "fejszeforgatás-fogás" — the pack sweep as an art item; K-37 "megvehetők") [B: price]
  Object.freeze({ id: 'tch-pack-sweep', kind: 'art', price: 600, n: 1, desc: 'Fejszeforgatás-fogás: körbepördülsz, és mindenkit levágsz magad körül. Kard két kézben. Tűznél: Harci fogások.' }),
]);

/** The cudgel task (TERV-2 3.3 M05: "a malom pénzesládája a kocsmárosnak"); the weapon id the data will carry. */
export const CUDGEL = Object.freeze({ weapon: 'cudgel' });

/** The prompts of M05 / M06 ({cmd} = the button glyph of the current device). */
export const PROMPTS2 = Object.freeze({
  hearth: '{interact} Feléleszted a Zöld Sárkány tüzét',
  rest: '{interact} Pihenés a kandallónál',
  landlord: '{interact} Beszélsz a kocsmárossal',
  dwarf: '{interact} Kereskedés a vándor törppel',
  hobbits: '{interact} Odafigyelsz a hobbitokra',
  cudgel: '{interact} Megnézed a fabunkót',
  cudgelTake: '{interact} Leakasztod a fabunkót',
  barn: '{interact} Átkutatod a csűrt',
});

/** The lines of M05 / M06 (own text; the rumours in the manner of FR I/2's inn talk, not quoted) [értelmezés]. */
export const LINES2 = Object.freeze({
  arrive: 'Vízpart. A tó fölött oszlik a köd; a Zöld Sárkány kéményei már füstölnek.',
  hearthLit: 'A Zöld Sárkány kandallójánál megmelegszel. Itt pihenhetsz, szintet léphetsz, élesítheted a fegyvered — és innen utazhatsz a meggyújtott tüzek között.',
  landlordTitle: 'A kocsmáros',
  landlordAsk: '„Lotho emberei? Múlt héten elvitték a fogadó pénzesládáját — azt mondták, »adó«. A malomba hordanak mindent. Ha visszahozod a ládát, tiéd a bunkó ott a falon. Régi darab; azt mondják, Bikaordító Tuk korából való.”',
  landlordWait: '„A láda a malomban lesz, ha még megvan. Lotho emberei ott rakodnak.”',
  landlordDone: '„Ez az! Üres, persze — ami benne volt, az a tiéd, megdolgoztál érte. A bunkó a falon a tiéd, ahogy ígértem.”',
  landlordAfter: '„Vigyázz magadra a Keleti Úton. Idegenek járnak arra, nagydarab emberek, és fekete lovasok is, azt beszélik.”',
  cudgelLook: 'Egy régi fabunkó lóg a falon két fogason. A kocsmárosé — tőle kell megkérdezni.',
  cudgelTook: 'Leakasztod a fabunkót a falról.',
  cudgelPending: 'A fabunkó a tiéd — a fegyvereid közé a következő frissítéssel kerül.',
  hobbitsTitle: 'Hobbitok beszélgetnek',
  hobbitsYard: Object.freeze(['„…egy fekete ember lóháton, mondom neked, és szimatolt, mint a kutya…”', '„…a Zsákos-vég most üres, Frodó úr Bakföldére költözött, azt mondják…”', '„…Lotho szekerei hetente kétszer mennek délnek, a Keleti Úton…”']),
  hobbitsIn: Object.freeze(['„…a malmot most Lotho bérelte ki, és nagydarab idegenek őrzik éjjel…”', '„…tegnap éjjel valaki kérdezősködött Zsákos után a Domb alján…”', '„…a Keleti Úton törpök vonultak nyugat felé, a Hegyekbe, azt mondják…”']),
  shopTitle: 'A vándor törp',
  shopSub: 'kincsért',
  shopNone: 'Nincs elég kincsed.',
  shopSold: 'Elfogyott.',
  shopBought: (hu) => `Megvetted: ${hu}.`,
  trapCall: '„Hé, te ott! Segíts már! Felborult a szekerünk!”',
  trapStrike: 'Csapda! A hajcsárok rád támadnak.',
  k2Done: 'A Keleti Út szabad — tovább a Zöld-dombvidék felé.',
  barn: 'A csűrben: két csomó kóc és egy gomba-kosár.',
  edge: 'Erre most nem vezet tovább út.',
});

/** The objectives after the prologue (the area's top line). */
export const OBJECTIVES2 = Object.freeze({
  bywater: 'Vízpart: keresd fel a Zöld Sárkányt',
  hearth: 'Éleszd fel a Zöld Sárkány tüzét (az ivó nyugati falánál)',
  road: 'Keleti Út: tovább kelet felé, a földek közt',
  beyond: 'Tovább dél-kelet felé, a zöld ösvényen a Zöld-dombvidékre', // W-40c: M07 is there now
});

/** A fresh W-40b record (additive: `world.shire.bywater`). */
export function newBywater() {
  return { v: 1, reached: false, cudgel: null, shop: {}, barn: false, talked: {} };
}

/** Distance from a point to a polyline (map metres). */
function distToPath(x, y, pts) {
  let best = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k];
    const ex = pts[k + 1][0] - ax;
    const ey = pts[k + 1][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t));
  }
  return best;
}

/**
 * `ctx.waterAt(X, Z)` (world): the stylized waters of the area (the Water, the mill race, Bywater pool) — the bridges'
 * decks and the RM-2 plank are dry. W-41b's torch drovers put their torches out in it.
 */
export function makeWaterAt(water = WATER) {
  return (X, Z) => {
    const x = X;
    const y = -Z;
    if (Math.abs(x - 200) < 2.2 && y > 504 && y < 533) return false; // the two-arched bridge
    if (Math.abs(x - 345) < 1.2 && y > 494 && y < 506) return false; // the RM-2 plank
    for (const w of water) if (distToPath(x, y, w.path) <= w.width / 2) return true;
    return false;
  };
}

