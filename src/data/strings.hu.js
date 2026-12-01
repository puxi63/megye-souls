// The Hungarian UI strings (TERV 8.1, D-35; W-21): the HUD, the title, pause, settings and loading screens, the button
// hints, the boss bar and the item descriptions. Proper names come from data/names.js only; qa/lore/lore.mjs checks
// every string here (and the item names / descriptions) against the name table and the banned-word list (TERV 8.4).
// Style (TERV 1.2): short, dry sentences; an item description is at most 3 sentences; a tutorial line is 1 sentence.
// Identifiers stay English; only the values are Hungarian.

/** HUD labels (src/ui/hud.js). */
export const HUD_TEXT = Object.freeze({
  beltNext: 'váltás', beltActive: 'hat', // W-34h: the belt line (the throwable, the stealth art)
  beltHold: 'tartva', // W-37: the pad's stealth art is the d-pad down HELD
  xp: 'tapasztalat',
  treasure: 'kincs',
  flask: 'kulacs',
  spell: 'varázslat',
  spellEmpty: 'nincs ének',
  empty: 'üres',
  rightHand: 'jobb kéz',
  leftHand: 'bal kéz',
  quick: 'gyorstárgy',
  story: 'Mesélő',
  storyHint: 'Mesélő nehézség',
  torchBelt: 'az övön',
  death: 'Elestél',
  banished: 'Elűzve',
  fireLit: 'Tűz meggyújtva',
  // W-21b: the notices above the equipment cross (W-17c events)
  weapon: 'a fegyver',
  noTinder: 'Nincs több tapló a tűzszerszámban.',
  torchBurntOut: 'A fáklya leégett.',
  torchSnuffed: 'A fáklya kialudt.',
  torchRelit: 'A fáklya újra ég.',
  weaponCrack: 'megrepedt a penge.',
  weaponBreak: 'eltört.',
  torchRaise: 'Felemelted a fáklyát: a fénye messzebb ér.',
  // W-21c (K-30, K-39, K-40): the slot names, the skill line, the grip, the banners
  twoHand: 'két kézben',
  noSkill: 'nincs képesség',
  stamina: 'stamina',
  defeated: 'legyőzve',
  enemy: 'Ellenfél',
  spellsNone: 'nincs varázslat',
});

/**
 * W-21c (K-39): the status row under the bars — the hero's states with small icons and timers (src/fx/status-hud.js;
 * the W-22 cold and sleep meters moved here from that file).
 */
export const STATUS_TEXT = Object.freeze({
  cold: 'Hideg',
  sleep: 'Álom',
  frozen: 'Dermedt',
  asleep: 'Alszik',
  grabbed: 'Megragadva',
  ward: 'Fénypajzs',
  light: 'Vakító fény',
  torch: 'Felemelt fáklya',
  story: 'Mesélő',
  seconds: 'mp',
});

/**
 * W-21c (K-40): the weapon skills (W-17c abilities, the shield's own LT) — names and one-line effects for the HUD skill
 * line and the equipment detail panel.
 */
export const SKILL_TEXT = Object.freeze({
  names: Object.freeze({
    stance: 'kósza-állás',
    sideStep: 'oldallépő szúrás',
    shieldBreaker: 'pajzstörő csapás',
    kneeStrike: 'térdre csapás',
    flameSweep: 'lángsöprés',
    parry: 'hárítás',
    bash: 'pajzslökés',
    spells: 'varázslás',
    // W-34a (TERV-2b 3.2)
    artRangerThrust: 'kósza-döfés',
    artPinShot: 'szegező lövés', // W-17e (the bow's art)
    artDoubleShot: 'kettős lövés', // W-74 (the bow's alternative art, the elf master's lesson)
    artParry: 'hárítás', artShieldBash: 'pajzslökés', // W-34h (the levels page)
    artKnifeFan: 'késlegyező',
    artPackSweep: 'falka-söprés',
    artKeepAway: 'távoltartó szúrás',
    artStaffSweep: 'botsöprés',
  }),
  effects: Object.freeze({
    stance: 'Két kézben: elkapja a hárítható ütést, és azonnal visszavág.',
    sideStep: 'Oldalra lép, és a lépés végén szúr.',
    shieldBreaker: 'Két kézben: fentről lesújt, és áttöri a pajzsot.',
    kneeStrike: 'Fentről hasít, és térdre kényszeríti a megtántorodott ellenfelet.',
    flameSweep: 'Lángívet söpör maga előtt, az élőholtak hátrálnak tőle.',
    parry: 'Elfordítja a hárítható ütést, az ellenfél nyitva marad.',
    bash: 'A pajzs peremével lök, és megingatja az ellenfelet.',
    spells: 'A bal kézben tartott bottal a kiválasztott varázslatot mondod ki.',
    artRangerThrust: 'Egy kézben: hosszú kitöréssel előreszökken, és döf.',
    artKnifeFan: 'Két dobókést hajít legyezőben.',
    artPackSweep: 'Körbepördül, és mindenkit levág maga körül.',
    artKeepAway: 'Messzire döf, és hátralöki az ellenfelet.',
    artStaffSweep: 'Alacsonyan söpör a bottal, és felborítja az ellenfelet.',
    artDoubleShot: 'Két gyors nyilat lő egymás után; a harmadik szinten a második tüzes.', // W-74
  }),
  cooldown: 'újratöltés',
});

/** W-21c (K-37): the rarity of a spell or a skill (the stronger kinds come later — W-21d). */
export const RARITY_TEXT = Object.freeze({ common: 'közönséges', rare: 'ritka', legendary: 'legendás' });

/** The selected item's detail panel beside the rest menu (W-21b). */
export const DETAIL_TEXT = Object.freeze({
  weapon: 'fegyver',
  shield: 'pajzs',
  torch: 'fáklya',
  armour: 'öltözet',
  item: 'tárgy',
  kinds: Object.freeze({ consumable: 'fogyóeszköz', material: 'alapanyag', belt: 'övi szerszám', upgrade: 'erősítő', treasure: 'kincs' }),
  attack: 'Támadóerő',
  scaling: 'Skálázás',
  req: 'Követelmény',
  weight: 'Súly',
  stability: 'Stabilitás',
  // W-21c (K-40): the weapon detail panel — the damage with the current attributes, the skill
  damage: 'Sebzés most',
  skill: 'Képesség',
  spellPower: 'Varázserő',
  wis: 'Bölcs.',
  grip: 'Fogás',
  twoHand: 'csak két kézzel',
  wear: 'Kitart',
  blows: 'csapást',
  absorb: 'Elnyelés',
  res: 'Hideg / álom / félelem',
  value: 'Érték',
  str: 'Erő',
  dex: 'Ügy.',
});

/** The boss bar (TERV 6.8: phase 0 „Ének” has no HP bar). */
export const BOSS_TEXT = Object.freeze({
  phase0: 'Ének',
  names: Object.freeze({ bosswight: 'A nagy halom buckamanója', wight: 'Buckamanó', 'barrowdead-guard': 'Halom-őr sírhalott' }),
});

/** Generic menu words (screens.js, settings.js, title.js). */
export const MENU_TEXT = Object.freeze({
  choose: 'kiválasztás',
  back: 'vissza',
  adjust: 'állítás',
  page: 'lap',
  close: 'bezárás',
  on: 'be',
  off: 'ki',
  yes: 'igen',
  no: 'nem',
  confirm: 'Biztosan?',
  pressKey: 'Nyomd meg az új gombot … (Esc: mégse)',
  pressPad: 'Nyomd meg az új kontroller-gombot … (Esc: mégse)',
  displaced: 'Erről levéve: ',
  reset: 'Alapértékek visszaállítása',
  resetDone: 'Visszaállítva.',
  saved: 'Mentve.',
});

/** The pause menu (screens.js). */
export const PAUSE_TEXT = Object.freeze({
  title: 'Szünet',
  resume: 'Folytatás',
  settings: 'Beállítások',
  controls: 'Irányítás',
  toTitle: 'Kilépés a címképernyőre',
  toTitleConfirm: 'Kilépés a címképernyőre? A legutóbbi mentés megmarad.',
  reasonPointer: 'Az egér elengedve.',
  reasonPad: 'A kontroller lecsatlakozott.',
  clickToResume: 'Kattints a képre a folytatáshoz.',
});

/** The title screen (title.js). */
export const TITLE_TEXT = Object.freeze({
  pressAny: 'Nyomj meg egy gombot',
  continue: 'Folytatás',
  newGame: 'Új játék',
  settings: 'Beállítások',
  controls: 'Irányítás',
  credits: 'Stáblista',
  slot: 'Mentés',
  slotEmpty: 'üres hely',
  slotLevel: 'szint',
  slotReadOnly: 'csak olvasható (újabb verzió)',
  overwrite: 'Ezt a helyet felülírod. Biztosan?',
  areaMissing: 'A Sírbuckák pályája még készül. Addig a homokozóban próbálhatod ki a harcot és a pihenést.',
  sandbox: 'Homokozó',
  version: 'változat',
  credit: Object.freeze([
    'Nem kereskedelmi rajongói játék J. R. R. Tolkien műve nyomán; a nevek a magyar fordításból valók.',
    'Mozgásklipek: Quaternius (CC0). Textúrák: Poly Haven, ambientCG (CC0).',
    'Motor: three.js (MIT), three-mesh-bvh (MIT).',
  ]),
});

/** W-67: the title's campaign start (Új játék → the Shire at Bag End; Folytatás follows the save's area). */
export const TITLE_CAMPAIGN_TEXT = Object.freeze({
  overwrite: 'A Megye mentése felülíródik: új kampány indul Zsákos-végen. Biztosan?',
  protoSave: 'próbapálya',
  hub: 'Völgyzugoly', // W-73: the Folytatás row of a save in the hub
});

/** W-37: the chapter select (src/ui/chapter.js) and the area switch (the chapter names: src/areas/registry.js). */
export const CHAPTER_TEXT = Object.freeze({
  menu: 'Fejezetek',
  title: 'Fejezet választása',
  sub: 'Honnan indul a kósza?',
  start: 'Indítás',
  restart: 'A fejezet újrakezdődik: az ehhez a fejezethez tartozó mentés felülíródik. Biztosan?',
  legacyHint: 'A Sírbuckák-szelet a saját mentéshelyein indul (hely, nehézség, kezdő felszerelés).',
  preset: 'előre beállított hős',
  stub: 'vázlat',
  switching: (name) => `${name} — betöltés`,
  debugKey: 'fejezetek',
});

/** The loading screen (loading.js): the tips are mechanics only, no invented names. */
export const LOADING_TEXT = Object.freeze({
  loading: 'Betöltés',
  preparing: 'A fények és árnyak előkészítése',
  error: 'Hiba az indításkor: ',
  tips: Object.freeze([
    'A tűznél pihenve a kulacs megtelik — de a halottak is visszatérnek.',
    'Halálkor a tapasztalat ott marad, ahol elestél; egyszer visszaszerezheted.',
    'A kincs sosem vész el.',
    'Támadás és gurulás közben a stamina nem töltődik.',
    'A hideg fény a pengén nem hárítható ütést jelez: gurulj.',
    'A napfény sávjában a sírhalott szétesik.',
    'A megingott ellenfél fölött megjelenő jel kritikus döfést kínál.',
    'A zúzó fegyver jobban töri a csontot és a követ.',
    'A fáklya az övön is ég, de fele olyan messzire világít.',
  ]),
});

/** The settings screen (settings.js): sections, row labels, value words and short hints. */
export const SETTINGS_TEXT = Object.freeze({
  title: 'Beállítások',
  sections: Object.freeze({ game: 'Játék', controls: 'Irányítás', binds: 'Gombkiosztás', camera: 'Kamera és rezgés', display: 'Kijelző', graphics: 'Grafika', audio: 'Hang' }),
  difficulty: 'Nehézség',
  difficultyHint: 'Mesélő: fele sebzés, 18 kockás hárítás, 30 kockás gurulás-sérthetetlenség, a tapasztalat halálkor megmarad. Menet közben is állítható.',
  difficultyNoSave: 'Mentett játék nélkül az új játék kezdésekor érvényes.',
  gameSpeed: 'Játéksebesség',
  gameSpeedHint: 'Csak Mesélő nehézségen.',
  damageNumbers: 'Sebzésszámok',
  unparryFlash: 'Nem hárítható ütés villogással is',
  subtitles: 'Feliratok',
  slowmo: 'Lassítás a döntő ütésnél',
  slowmoHint: 'Az utolsó ellenfél vagy egy hátbaszúrás után egy pillanatra lelassul a kép.',
  textSize: 'Mese-szövegek mérete',
  textSizes: Object.freeze({ 1: 'normál', 1.2: 'nagy', 1.4: 'nagyon nagy' }),
  shieldSkill: 'Pajzs-képesség',
  shieldSkills: Object.freeze({ parry: 'hárítás', bash: 'pajzslökés' }),
  shieldSkillHint: 'Pajzzsal a képesség gombja: hárítás (alap) vagy pajzslökés.',
  uiScale: 'Felület mérete',
  layout: 'Kiosztás',
  layouts: Object.freeze({ standard: 'alap (gurulás lenyomásra)', er: 'ER-szerű (gurulás felengedésre)' }),
  mouseSens: 'Egér érzékenysége',
  padLook: 'Kontroller kamera-sebessége',
  invertY: 'Függőleges kamera fordítva',
  camView: 'Kamera-nézet',
  camViews: Object.freeze({ auto: 'a helyszín szerint', shoulder: 'váll mögül', 34: 'magas, rögzített' }),
  camViewHint: 'A helyszín szerint: a Megye és Völgyzugoly felé magas, rögzített kamera, a Sírbuckák-szelet váll mögötti. A Sírbuckák halmaiban mindig a váll mögötti kamera vezet.',
  // R2: the campaign areas fix the high camera (rig.setMode('34')): the row shows it, disabled, with this hint
  camViewFixed: 'Ezen a helyszínen a kamera mindig magas, rögzített.',
  // W-37: the look (applies at the next load) and the Kitartás-jutalom of the Shire campaign (W-34c)
  look: 'Látvány',
  looks: Object.freeze({ auto: 'a helyszín szerint', stylized: 'stilizált', current: 'régi (fotótextúrás)' }),
  lookHint: 'A helyszín szerint: a Megye és Völgyzugoly felé stilizált, a Sírbuckák-szelet a régi látvánnyal. A váltás a következő betöltéskor lép életbe.',
  minimap: 'Minitérkép', // W-61
  minimapHint: 'A kerek sarok-térkép játék közben. A teljes térkép: M / View.',
  mapObjective: 'Fő küldetés jelölője', // W-63
  mapObjectiveHint: 'A térképen és a minitérképen jelzi, merre visz a fő küldetés (felfedezetlen helyen csak az irányt és a tájékot).',
  perseverance: 'Kitartás-jutalom',
  perseveranceHint: 'A Megye-kampányban: ugyanannál az erő-kapunál minden ájulás után +5 % tapasztalat a kapu ellenfeleitől (legfeljebb +25 %). Az új játékokra és a betöltött Megye-mentésre is vonatkozik.',
  lockHold: 'Célrögzítés',
  lockHolds: Object.freeze({ toggle: 'váltás (lenyomásra)', hold: 'tartás (amíg nyomod)' }),
  autoSwitch: 'Automatikus célváltás (ha a cél elesik)',
  shake: 'Kamerarázás és FOV-lökés',
  rumble: 'Rezgés',
  rumbleStrength: 'Rezgés erőssége',
  quality: 'Grafikai fokozat',
  qualities: Object.freeze({ low: 'Alacsony', medium: 'Közepes', high: 'Magas' }),
  // W-28: the texture tier and the GPU-based recommendation
  textures: 'Textúrák',
  textureTiers: Object.freeze({ medium: 'Közepes', high: 'Magas' }),
  recommended: 'ajánlott',
  qualityHint: 'Magas: teljes felbontás, 4× élsimítás, élesebb árnyék.',
  texturesHint: 'Közepes: 1K fotótextúrák. Magas: 2K + érdesség, árnyékolás, parallaxis, 16× anizotróp szűrés (kb. 15 MB letöltés, csak bekapcsolva).',
  gpu: 'Videókártya',
  gpuDiscrete: 'különálló (erős)',
  gpuIntegrated: 'beépített',
  master: 'Fő hangerő',
  sfx: 'Hanghatások',
  music: 'Zene',
  controlsOverview: 'Az irányítás áttekintése',
  bindsKbm: 'Billentyűzet és egér',
  bindsPad: 'Kontroller',
  unbound: '—',
});

/** W-34g (TERV-2b 3.1 / 3.2): the rest menu's "Képesség-szintek" page — the weapon arts' II / III steps. */
export const ART_TEXT = Object.freeze({
  title: 'Képesség-szintek',
  info: (lore) => `Tanulság: ${lore} · II. szint 2, III. szint 4 (+ a kovács, Völgyzugoly)`,
  rowValue: (n, all) => `${n}/${all} fejlesztve`,
  levels: Object.freeze(['—', 'I', 'II', 'III']),
  stepNames: Object.freeze({ 1: 'II', 2: 'III' }),
  raise: (lv, n) => `→ ${lv}: ${n} tanulság`,
  top: 'legfelső szint',
  learnt: (name, lv) => `${name}: ${lv}. szint.`,
  reasons: Object.freeze({
    campaign: 'Csak a Megye-kampányban.',
    max: 'Már a legfelső szinten.',
    master: 'A III. szinthez mester kell (a völgyzugolyi kovács).',
    lore: 'Nincs elég tanulság.',
  }),
  weapon: Object.freeze({
    artRangerThrust: 'kard', stance: 'kard két kézben', sideStep: 'tőr', artKnifeFan: 'tőr', shieldBreaker: 'buzogány',
    kneeStrike: 'nagykard', artPackSweep: 'fejsze', artKeepAway: 'lándzsa', artStaffSweep: 'vándorbot', flameSweep: 'fáklya',
    artParry: 'pajzs', artShieldBash: 'pajzs', // W-34h
  }),
  steps: Object.freeze({
    artRangerThrust: ['lépés 4,0 m, sebzés-szorzó 1,70', 'a felépülésben újra: 2. döfés (16 / 4 / 28, sebzés-szorzó 1,2)'], // (W-37: was "MV")
    stance: ['ablak f4–18', 'ellenvágás után +20 fókusz'],
    sideStep: ['sebezhetetlen f2–12', 'oldalról vagy hátulról hátba-szúrás (×1,5, +30 fókusz)'],
    artKnifeFan: ['3 kés', '4 kés, az íjász megrándul'],
    shieldBreaker: ['blokkon ×4 stamina-sebzés', 'a pajzs-törés után a cél 60 f-ig nem blokkol'],
    kneeStrike: ['törés 35 % alatt', 'trollon a térdhajlatra ×1,5 stance'],
    artPackSweep: ['2,8 m', 'farkason, vargon, kis orkon ×1,4 stance'],
    artKeepAway: ['lökés 2,2 m', 'a meglökött cél 40 f-ig nem támad'],
    artStaffSweep: ['2,6 m', 'a felborult cél riposztolható (90 f)'],
    flameSweep: ['150°', 'égő talajcsík 2 mp-ig (30/mp)'],
    artParry: ['+2 kocka hárító-ablak', 'sikeres hárítás után a következő hárítás ingyen (stamina 0)'], // W-34h
    artShieldBash: ['lökés 1,6 m', '20 kocka kábítás (a pajzslökés-tehetség nélkül is)'],
  }),
});

/** The logical buttons on the rebinding page (input/bindings.js BUTTONS), in display order. */
export const BUTTON_TEXT = Object.freeze({
  moveF: 'Előre', moveB: 'Hátra', moveL: 'Balra', moveR: 'Jobbra',
  roll: 'Gurulás', sprint: 'Futás', jump: 'Ugrás', sprintJump: 'Futás / ugrás', rollSprint: 'Gurulás / futás',
  light: 'Könnyű támadás', heavy: 'Nehéz támadás', offhand: 'Bal kéz (blokk, fáklya)', skill: 'Képesség, hárítás',
  lockOn: 'Célrögzítés', switchLeft: 'Célváltás balra', switchRight: 'Célváltás jobbra',
  interact: 'Interakció', twoHand: 'Kétkezes fogás', interactTwoHand: 'Interakció / kétkezes fogás',
  useItem: 'Tárgy használata', itemNext: 'Következő tárgy', itemPrev: 'Előző tárgy',
  item1: '1. gyorstárgy', item2: '2. gyorstárgy', item3: '3. gyorstárgy', item4: '4. gyorstárgy',
  weaponLeft: 'Bal kéz váltása', weaponRight: 'Jobb kéz váltása', crouch: 'Guggolás', throwStone: 'Dobás (kés, kő, füst)', // (W-37: was 'Dobókő')
  pause: 'Szünet', equipment: 'Felszerelés',
  invoke: 'Fohász (tartva: erősített)', invokeNext: 'Következő fohász', // W-34g
  stealthArt: 'Lopakodó-fogás', stealthArtHold: 'Lopakodó-fogás (tartva)', throwNext: 'Következő dobható', // W-34h
  map: 'Térkép', mapEquipment: 'Térkép / felszerelés (tartva)', // W-61
});

/** The controls overview (pause → Irányítás): command → label (the glyphs come from the live bindings). */
export const CONTROLS_TEXT = Object.freeze([
  ['move', 'mozgás'], ['look', 'kamera'], ['light', 'könnyű támadás'], ['heavy', 'nehéz támadás (tartva: feltöltött)'],
  ['roll', 'gurulás (állva: hátralépés)'], ['sprint', 'futás'], ['jump', 'ugrás'], ['offhand', 'bal kéz: blokk, fáklya'],
  ['skill', 'hárítás, képesség'], ['lockOn', 'célrögzítés'], ['interact', 'interakció, felvétel, pihenés'],
  ['twoHand', 'kétkezes fogás'], ['useItem', 'tárgy használata'], ['itemNext', 'tárgyváltás'],
  ['weaponRight', 'jobb kéz váltása'], ['weaponLeft', 'bal kéz váltása'], ['crouch', 'guggolás'],
  ['equipment', 'felszerelés'], ['map', 'térkép'], ['pause', 'szünet'],
  ['invoke', 'fohász (tartva: erősített, fókuszból)'], ['invokeNext', 'következő fohász'], // W-34g
  ['throwStone', 'dobás (kés, kő, füst)'], ['throwNext', 'következő dobható'], ['stealthArt', 'lopakodó-fogás'], // W-34h
  ['switchRight', 'célváltás (célrögzítés közben)'], // W-37: the controller review — the target switch (the pad: a right-stick flick)
]);

/** The button hint lines of the menus (command → word), drawn with the current device's glyphs. */
export const MENU_HINTS = Object.freeze({
  list: Object.freeze([['interact', 'kiválasztás'], ['roll', 'vissza']]),
  adjust: Object.freeze([['interact', 'kiválasztás'], ['roll', 'vissza'], ['adjust', 'állítás']]),
});

/**
 * Item descriptions (TERV 1.2: at most 3 sentences, dry, our own words). Keys are the ids of data/items.js,
 * data/weapons.js and data/armour.js; qa/lore checks that every one has a text and that none uses a banned word.
 */
export const ITEM_TEXT = Object.freeze({
  // consumables, belt, materials
  flask: 'Kopott bőrkulacs, benne keserű főzet a folyóparti füvekből. A tűznél újra megtelik.',
  athelas: 'Hosszú levelű, édes illatú gyógyfű. Szétmorzsolva felüdít, és elűzi a hideget, az álmot és a félelmet. A kószák ismerik az erejét.',
  honeyBread: 'Puha kenyér, vastagon mézzel. Lassan, de biztosan erőt ad.',
  tow: 'Gyantás kóc. A fáklyát táplálja.',
  // W-41d (the drovers', the hound's and the spy's drops)
  lampOil: 'Agyagkorsóban hordott lámpaolaj. Tűzzel együtt veszedelmes.',
  hideSinew: 'Kikészített bőr és szárított ín. Szíjnak, húrnak jó.',
  spyReport: 'A déli kém összehajtott jelentése, apró, ferde betűkkel. Hármat összeolvasva tanulsz belőle valamit.',
  arrows: 'Tízes köteg vadásznyíl, libatoll-tollazattal. Íjhoz való.', // W-40b
  // W-17e (the bow's own lines; the rest of the W-17e texts: the BOW_TEXT block at the end)
  'hunting-bow': 'Rövid, kőrisből hajlított vadászíj, a tuskói patak-híd íjászáé volt. Bal kézben hordod; mozgás közben is lehet vele célozni.',
  fireArrows: 'Kóccal bekötött, gyantás hegyű nyíl. Meggyújtva lövöd ki — a tüzet a Fekete Lovas is féli.',
  // W-59
  orcIron: 'Rossz, salakos vas az orkok szerszámaiból. Kevés jó kovácsmunka telik ki belőle, de sokból kitelik.',
  miruvor: 'Miruvor, a völgyzugolyi szíverősítő Elrond kulacsából. Egy korty: a lélegzet visszatér, a sebek lassan begyógyulnak, a hideg és a félelem elszáll. Völgyzugolyban újratölthető.', // W-53
  'elven-short-bow': 'Tünde rövid íj, egy tünde úr ajándéka a gázlói győzelem után. Könnyű, feszes húrú; a nyila gyorsabban repül.', // W-53
  bestBeer: 'A tuskói fogadó legjobb söre. Egy kortytól egy percig könnyebben jön vissza a lélegzet, de a lábad kicsit nehezebb.',
  riderHilt: 'Egy fekete kard letört markolata. Hideg, és nem melegszik a kézben; egy jó kovács talán megtisztítja.',
  ferryLantern: 'A bakvári komp lámpása. Esőben és szélben is ég, és a sötétség nem szereti a fényét.',
  'old-elven-dagger': 'Régi tünde tőr, nem világít, de az orkok és a vargok jobban érzik a pengéjét bármi másénál.',
  'troll-hoard-blade': 'Régi tünde-munka a trollok kincséből, a trollok sosem forgatták. Az orkokat különösen keményen sebzi.',
  tinderbox: 'Kova, acél és tapló egy kis dobozban. Kialudt tüzet gyújt.',
  whetstone: 'Sima, szürke kő. Bármely tűznél élezhetsz vele, de csak egy határig.',
  rope: 'Erős kenderkötél. A halmok mélyére vezet.',
  athelasRoot: 'Egy athelas töve, földdel együtt. A kulacs eggyel több kortyot ad tőle.',
  herbBundle: 'Szárított gyógyfüvek kötege. A kulacs főzete erősebb lesz.',
  smithIron: 'Jó vas, kovácsnak való. Egy fegyver élét erősíti.',
  ancientWork: 'Régi kovácsok munkájának töredéke. A mai kéz ritkán bír vele.',
  westernShard: 'Nyugathon acéljának szilánkja. Az élőholtak félnek tőle.',
  dwarfSteel: 'Tömör, sötét acél. A törpök keze nyoma látszik rajta.',
  goldRing: 'Vékony arany gyűrű a halom kincséből. Hideg, mint a kő.',
  goldChain: 'Nehéz arany lánc. Valaki nyakában ért véget egy régi háború.',
  silverBrooch: 'Ezüst melltű zöld kővel. Egy köpenyt fogott össze, régen.',
  silverRing: 'Egyszerű ezüst gyűrű. Megkopott a viselőjén.',
  wornCirclet: 'Kopott arany abroncs. Egy halott homlokáról került a földre.',
  // weapons
  'ranger-sword': 'Egyenes, egykezes kard, a kószák szerszáma. Semmi dísz, csak jó acél.',
  'hunting-knife': 'Rövid vadászkés. Gyors, de közel kell menni vele.',
  'kitchen-knife': 'Konyhai kés. Jobb a semminél.',
  'rusty-barrow-dagger': 'Rozsdás tőr egy sírhalom mélyéről. Az éle még harap.',
  'rusty-ancient-sword': 'Régi kard, a rozsda félig megette. A markolata még kézbe simul.',
  'brittle-ancient-sword': 'Ősi kard, amely mellett ébredtél. Erős, de törékeny: néhány csapás után szétesik.',
  'westernesse-dagger': 'Nyugathon munkája, régen kovácsolták Angmar ellen. Az élőholtak jobban érzik, mint bármi mást.',
  'westernesse-dagger-2': 'A nyugathoni tőr párja ugyanabból a kincsből. A kettő együtt kettős tőrként forgatható.',
  'bronze-mace': 'Nehéz bronz buzogány. Csontot és követ tör.',
  cudgel: 'Régi, kemény fából faragott bunkó a Zöld Sárkány faláról. Azt mondják, egy híres Tuk forgatta valaha.', // W-40b (lore: Bullroarer Took [értelmezés]; the name is not in names.js)
  'smith-hammer': 'Egy törp kovács kalapácsa. Nehéz, de a feje vasat is horpaszt.', // W-40b
  'ancient-greatsword': 'Hosszú, kétkezes ősi kard, rozsdás és súlyos. Lassú, de ahová lesújt, ott nem marad állva semmi.',
  'round-shield': 'Kis kerek pajzs, rozsdás peremmel. Könnyű, a hárításhoz jó.',
  'cardolan-shield': 'Cardolan régi pajzsa. Nehéz, de a hideg érintését is felfogja.',
  torch: 'Gyantás fáklya. Fényt ad, és az élőholtak tartanak a lángtól.',
  // W-17d (TERV 5.6, K-22)
  'wanderer-staff': 'Hosszú, görcsös kőrisbot, a hegye csomóba csavarodott gyökér. Bal kézben a varázslatok eszköze, két kézben gyenge, de hosszú ütésű fegyver.',
  // armour
  'ranger-garb': 'Kopott úti ruha, sok esőt látott. Nem véd sokat, de nem is húz.',
  'grey-hooded-cloak': 'Sötétszürke csuklyás köpeny. Guggolva nehezebb észrevenni.',
  'leather-jerkin': 'Puha bőrből varrt mellény. Alig véd, de nem nehéz, és nem zörög.',
  'hobbit-garb': 'Kényelmes, tarka hobbit-öltözet. Messze van tőle a halmok hidege.',
  'cardolan-mail': 'Cardolan régi láncinge. Jól véd, de a hideg átjárja a gyűrűit.',
  'bronze-circlet': 'Bronz sisak-abroncs. Szerény védelem, szilárd tartás.',
  'gold-circlet': 'Arany abroncs a halom kincséből. A buckamanók szemét vonzza.',
  'white-shroud': 'Fehér halotti ruha. A buckamanó adta rád; a hideg könnyen átjárja.',
  // W-55 (TERV-2 8.3, TERV-2b 5.2): the armour of the Shire and Rivendell (our own words)
  'bilbo-cloak': 'Bilbó régi vándorköpenye, az előszoba fogasáról. Guggolva nehéz észrevenni, de a Lovasok messziről megérzik rajta a gazdája szagát. Völgyzugolyban visszaadható.',
  'leather-vest': 'Vastag bőrmellény, a hajcsárok kedvelt viselete. Fogja az ütést, és nem húz sokat.',
  'buckland-cloak': 'Meleg bakföldi gyapjúköpeny. Nem árulkodik a viselőjéről.',
  'maggot-coat': 'Zsizsik gazda viharkabátja, sok esőt és szelet állt ki. Az eső zaja alatt is jól hallasz benne.',
  'dwarf-mail': 'Sűrű szemű törp lánc-ujjas. Nehéz, de keveset enged át, és a félelmet is tompítja.',
  'rivendell-cloak': 'Völgyzugolyi gyapjúköpeny. Könnyű, mégis meleg, és megnyugtat.',
  'elven-shirt': 'Tünde-szövésű ing, a kézben szinte súlytalan. Könnyebben jön vissza a lélegzet benne.',
  'tollkeeper-helm': 'A hídvámos vassisakja. Horpadt, de kemény.',
  'white-wolf-pelt': 'Fehér farkas bundája. A tél ellen jobb a gyapjúnál.',
  'warg-chief-pelt': 'A nagy szürke varg-vezér bundája. Nehéz és meleg, és a viselője nem fél könnyen.',
  'ranger-hood': 'Mély kósza-csuklya. Árnyékot vet az arcra.',
  'tarred-cloak': 'Kátránnyal kent köpönyeg. Bűzlik, de a lángot nehezen kapja el.',
  'straw-hat': 'Széles karimájú szalmakalap. A hobbit-falvakban senki nem néz rá kétszer.',
  'leather-sleeves': 'Bőr-ujjas, a kovács varrta bőrből és ínból. Szerény, de szívós.',
  'dwarf-helm': 'Törp sisak, Glóin ajándéka. A fejet és a bátorságot is tartja.',
  'silver-fillet': 'Vékony ezüst hajpánt, tünde-munka. Könnyű, és tiszta marad tőle a gondolat.',
  // W-55 (TERV-2 8.4, TERV-2b 5.3): the rings — plain jewellery, no ring of power
  'copper-oak-ring': 'Rézgyűrű, rajta egy apró tölgylevél. Egy megyei kovács munkája.',
  'took-signet-ring': 'Ezüst pecsétgyűrű a Tukok címerével. Bátorságot ad annak, aki régi családok történetén nőtt fel.',
  'amber-silver-ring': 'Ezüstgyűrű egy meleg színű borostyánnal. Szilárdan áll tőle a kéz.',
  'toll-iron-ring': 'A hídvámos vasgyűrűje. A kincs könnyebben akad meg az ujjad körül, de a hajcsárok a sajátjukat ismerik fel rajta.',
  'wolf-tooth-ring': 'Csontgyűrű, beledolgozott farkasfoggal. A falka szaga ellen edz.',
  'ranger-mark-ring': 'Acélgyűrű a kószák titkos jelével. Gyorsabban akad meg rajta a szem a nyomokon.',
  'dunadan-steel-ring': 'Sima dúnadán acélgyűrű. Hidegben is meleg, és az athelas is jobban hat tőle.',
  'orc-bone-ring': 'Az ork-főnök csont-karikája. Erősebben ütsz vele, de a fókusz is gyorsabban elillan.',
  'troll-bronze-ring': 'Bronzgyűrű a trollok régi kincséből. Vaskos, mint egy bilincs; több terhet bírsz tőle.',
  'elven-silver-ring': 'Sima tünde ezüstgyűrű, rovás nélkül. A láng erősebben kap bele, amit a kezed gyújt.',
  'bilbo-key-ring': 'Kis rézgyűrű kulcs-mintával, Bilbó ajándéka. Nem arany, és nem az a gyűrű. Az ellenfelekből többet tanulsz vele.',
  'moonstone-ring': 'Holdkő-gyűrű Völgyzugolyból, halvány, tejfehér kővel. A fohászok könnyebben jönnek, és a fókusz tovább gyűlik.',
});

/** W-55: the equipment page's rings, sets and gear effects (src/ui/inventory-ui.js). */
export const EQUIP_TEXT = Object.freeze({
  ring: (i) => `Gyűrű ${i}`,
  ringKind: 'gyűrű',
  locked1: 'zárva',
  locked2: 'zárva',
  lockedHint1: 'Az első gyűrű megtalálásakor nyílik meg.',
  lockedHint2: 'Elrond nyitja meg Völgyzugolyban.',
  swapHint: 'Balra / jobbra: a két gyűrű cseréje.',
  now: (name, fx) => `Most: ${name}${fx ? ` — ${fx}` : ''}`,
  empty: '(üres)',
  set: 'Készlet',
  setLine: (hu, n, of, bonus) => `Készlet: ${hu} ${n}/${of}${bonus ? ` — ${bonus}` : ''}`,
  setNext: (n) => `${n} darabnál:`,
  setTier: (n) => `${n} darab`,
  setPieces: 'Darabjai',
  special: 'Különleges',
  effect: 'Hatás',
  notWorn: 'nincs felszerelve',
  pendingTag: '(később)',
  noEffect: '—',
  /** Gear-side labels where the talent panel's technical one (e.g. "MV") reads badly (the rest: TALENT_UI_TEXT.mods). */
  labels: Object.freeze({ ambushMul: ['les-szúrás sebzése', '×'] }),
});

/**
 * W-17d (TERV 5.6, K-18 / K-22): the spells — the names (rest menu, HUD slot title, the switch notice), the descriptions
 * (at most 3 sentences, our own words around the canon images: FR I/12, II/4, II/3–4, I/8) and the HUD notices of a
 * refused cast. "Bombadil Toma" and "Elbereth" are in data/names.js.
 */
export const SPELL_TEXT = Object.freeze({
  names: Object.freeze({
    'elbereth-call': 'Elbereth-hívás',
    'staff-light': 'bot-fény',
    'staff-fire': 'tűzcsapás a botból',
    'staff-lightning': 'villám a botból',
    'bombadil-song': 'Bombadil Toma éneke',
  }),
  descriptions: Object.freeze({
    'elbereth-call': 'A csillagok úrnőjének nevét kiáltod a sötétbe. Rövid időre fénypajzs vesz körül: kevesebb sebzés ér, és a hideg markolás nem fog meg. A közeli élőholtak megtorpannak.',
    'staff-light': 'A bot hegye vakító fehér fénnyel lobban. Az élőholtakat égeti és elvakítja, a fény pedig egy ideig a botodon marad, és a ködön is átvilágít.',
    'staff-fire': 'Tűzgolyó csap ki a bot hegyéből, és szétrobban, ahol becsapódik. Ha az ellenfél egészen közel van, lángcsóvaként égeti.',
    'staff-lightning': 'Villám szökken a botból a célpont felé, gyorsabban, mint ahogy kitérhetne előle. Az élőholtak csontjait megrázza.',
    'bombadil-song': 'Egy régi, vidám ének foszlánya. Ahol felhangzik, ott a halmok hatalma megtörik. Pihenésenként egyszer szól.',
  }),
  /** A refused cast (combat:spellRefused reason) above the equipment cross. */
  refused: Object.freeze({
    wisdom: 'Ehhez a varázslathoz nagyobb Bölcsesség kell.',
    uses: 'Ez az ének csak a következő pihenés után szól újra.',
    empty: 'Nincs ének ezen a helyen.',
  }),
  /** The rest menu's spell page. */
  menu: Object.freeze({ slots: 'hely', needWis: 'Bölcsesség', perRest: 'pihenésenként egyszer' }),
  /** W-21c (K-33): the kinds of spell, the detail panel's labels and one-line effects. */
  roles: Object.freeze({ damage: 'sebző varázslat', shield: 'védő varázslat', special: 'különleges ének' }),
  detail: Object.freeze({ cost: 'Stamina', wis: 'Bölcsesség', damage: 'Sebzés most', effect: 'Hatás', rarity: 'Ritkaság', next: 'következő', closeVariant: 'közelről' }),
  effects: Object.freeze({
    'staff-fire': 'tűzgolyó 28 m-ig, robbanás 2 m-en · közelről lángcsóva',
    'staff-lightning': 'gyors villám 30 m-ig · élőholton kétszeres egyensúly-sebzés',
    'staff-light': 'élőholtat éget és vakít 7 m-en · 10 mp fény a boton',
    'elbereth-call': 'fénypajzs 6 mp: −40 % sebzés, nincs markolás · megtorpanás 5 m-en',
    'bombadil-song': 'az élőholtak egyensúlya megtörik 12 m-en',
  }),
});

/**
 * W-21e (K-49): the starting-kit page of a new game (title.js, after the difficulty). Plain Hungarian words — no class
 * names; the hero is the same ranger with a different pack.
 */
export const KIT_TEXT = Object.freeze({
  title: 'Felszerelés',
  sub: 'Mit viszel magaddal a dombok közé? A pályán talált fegyverek ugyanúgy a tieid lesznek.',
  start: 'Indulás',
  attrs: 'Tulajdonságok',
  items: 'Felszerelés',
  spell: 'Ének',
  names: Object.freeze({ kosza: 'Kósza', felderito: 'Felderítő', harcos: 'Harcos', vandor: 'Vándor' }),
  roles: Object.freeze({
    kosza: 'kard és kis kerek pajzs',
    felderito: 'tőr, fáklya, bőrmellény',
    harcos: 'buzogány és közepes pajzs',
    vandor: 'kard és vándorbot',
  }),
  desc: Object.freeze({
    kosza: 'A kószák régi felszerelése: kard a jobb kézben, kis kerek pajzs a balban, a fáklya az övön. Kiegyensúlyozott, megbocsátó kezdet.',
    felderito: 'Könnyű teher, gyors gurulás: tőr, égő fáklya és puha bőrmellény. Több Ügyesség, kevesebb Erő — a lopakodás és a hátbaszúrás útja.',
    harcos: 'Bronz buzogány és cardolani pajzs, láncing. Nehezebb mozgás, de többet bír: több Életerő és Erő.',
    vandor: 'Kard és öreg vándorbot a bal kézben, egy ismert énekkel (bot-fény). Több Bölcsesség; a többi éneket a halmokban talált bot tanítja meg.',
  }),
});

/**
 * W-21e (K-45): the "Jelenlegi cél" line (HUD, pause menu, rest menu) — driven by the progression flags
 * (areas/barrow-downs/guidance.js objectiveOf). Directions only from what the hero can see; no map words.
 */
export const OBJECTIVE_TEXT = Object.freeze({
  label: 'Jelenlegi cél',
  fire2: 'Juss el a kósza-tűzhöz a csészealj-domb túloldalán, északkeletre. Kövesd a kőhalmokat.',
  barrow: 'Keresd meg a nagy halmot a sír-dombon, északra. Az út nyugat felől, a ködös völgyön át és a két dőlt kő között vezet.',
  dawn: 'Gyújtsd meg a hajnal tüzét a nagy halom tetején.',
  gate: 'Bontsd szét a torlaszt a töltés kapujában — arra visz tovább a Keleti Út.',
  tom: 'Térj vissza Bombadil Toma házába: a kandallójánál vár.',
  free: 'A dombok csendesek. Járd be a halmokat — rejtett helyek is vannak még.',
});

/** W-21e (K-46): the story card (text.js 'story' slot) — the skip / close hint under the text. */
export const STORY_TEXT = Object.freeze({
  close: '{interact} bezárás',
});

/** W-34a: the throw slot and hiding (the HUD / toasts). */
export const THROW_TEXT = Object.freeze({
  names: Object.freeze({ thrKnife: 'dobókés', thrStone: 'csali-kő', thrSmoke: 'füstölgő kóc' }),
  empty: 'Elfogytak a dobókések',
  hidden: 'rejtve',
  ambush: 'Les-szúrás!',
  ambushHedge: 'Les-szúrás a sövényből!',
});

/** W-34c (TERV-2b 1.2–1.5): the roguelite loop — the faint, the pile, the camp, the gates, the currencies. */
export const ROGUELITE_TEXT = Object.freeze({
  faint: 'Elájultál',
  wake: 'Magadhoz térsz a tűz mellett.',
  faintLine: (banked, piled) => `${banked} tapasztalat megmaradt · ${piled} a kupacban maradt`,
  pileLost: (n) => `Az előző kupac elveszett (${n} tapasztalat).`,
  pileCarried: 'Az előző kupac kitartott — az újhoz került.',
  pilePrompt: (n) => `A kupac felvétele (${n} tapasztalat)`,
  pileBack: (n) => `Visszaszerezted: ${n} tapasztalat.`,
  pileHint: (m, dir) => `Kupac: ${m} m ${dir}`,
  perseverance: (p) => `Kitartás-jutalom +${p} %`,
  lore: 'Ellenfél-ismeret: +1 tanulság',
  camp: 'Tábor',
  campInfo: 'Kincsből: a fejlesztés minden tűznél hat.',
  lantern: 'A lámpás fejlesztései',
  lanternInfo: 'Kincsből: csak ennél a lámpásnál hat.',
  wallet: 'Valuták',
  gates: 'Kapuk',
  perseveranceRow: 'Kitartás-jutalom',
  on: 'be',
  off: 'ki',
  bought: 'megvéve',
  gateLine: (code, t, hero) => `Kapu ${code}: célszint ${t} · a te szinted ${hero}`,
  reasons: Object.freeze({
    max: 'Már a legfelső fokon.',
    site: 'Itt nem lehet tábort fejleszteni.',
    locked: 'Még nem nyílt meg (egy későbbi tűznél).',
    treasure: 'Nincs elég kincs.',
    herb: 'Hiányzik hozzá a gyógyfű.',
    unlit: 'A lámpás nem ég.',
    unknown: 'Ismeretlen.',
  }),
  currencies: Object.freeze({ xp: 'tapasztalat', treasure: 'kincs', lore: 'tanulság', materials: 'kovácsanyag', herbs: 'gyógyfű' }),
  materials: Object.freeze({ smithIron: 'kovácsvas', ancientWork: 'ősi kovácsmunka', westernShard: 'nyugathoni acélszilánk', dwarfSteel: 'törp acél', orcIron: 'ork-vas', leather: 'bőr és ín' }),
  herbs: Object.freeze({ athelas: 'athelas', thyme: 'kakukkfű', bitterHerb: 'keserű gyógyfű', mushroom: 'gomba', tow: 'kóc' }),
  danger: Object.freeze({ white: 'megfelelő', yellow: 'erős', orange: 'nagyon erős', red: 'korai — túl erős' }),
});

/**
 * W-34b (TERV-2 1.5, TERV-2b 3.5): the ranger's invocations ("fohászok") — the names, the rest-menu page, the HUD
 * notices. The names follow TERV-2 1.5 (canon: Elbereth, athelas; Völgyzugoly fénye [értelmezés]).
 */
export const INV_TEXT = Object.freeze({
  title: 'Fohászok',
  names: Object.freeze({
    invElbereth: 'Elbereth-kiáltás',
    invAthelas: 'Athelas-gyógyítás',
    invTorchFire: 'Lángcsóva a fáklyából',
    invElvenLight: 'Völgyzugoly fénye',
    evBombadilSong: 'Bombadil Toma rigmusa',
    // W-34g
    invElendilCry: 'Elendil-kiáltás',
    invGilthoniel: 'Gilthoniel-ének',
    invBladeWard: 'Penge-bűvölet: Angmar veszte',
    invWatchFire: 'Őrtűz',
  }),
  descriptions: Object.freeze({
    invElbereth: 'A Csillaggyújtó nevét kiáltod a sötétbe, ahogy a tündék éneklik. A Lovas és az élőholtak megtorpannak és hátratántorodnak; a közeli farkasok is meghőkölnek. A félelmed elszáll, és rövid időre fénypajzs vesz körül.',
    invAthelas: 'A királyok levelét morzsolod szét a markodban, és mélyen beszívod az illatát. Lassan visszatér az erőd; a félelem, a hideg és a bódulat elmúlik.',
    invTorchFire: 'A bal kezedben égő fáklyát előrelendíted: lángcsóva csap ki belőle. Égeti, akit ér; a farkasok menekülnek a tűz elől. A fáklya gyorsabban leég.',
    invElvenLight: 'Elrond áldása: fehér fény ragyog körülötted. Benne nem nő a félelem, és a Lovas meg az élőholtak nem lépnek be a körébe.',
    // W-34g (saját szöveg; a himnusz szövegét nem idézzük)
    invElendilCry: 'Nyugathon régi csatakiáltása. Az emberek és az orkok megingnak tőle, te pedig szilárdabban állsz, és hamarabb visszanyered a lélegzeted.',
    invGilthoniel: 'Halkan elénekled a tündék himnuszát a Csillaggyújtóhoz. Amíg szól, körülötted nyugalom van: lassan gyógyulsz, összeszeded magad, és az árnyak nem lépnek a körbe. Ha megmozdulsz, megszakad.',
    invBladeWard: 'Végighúzod a tenyered a pengén, és felébred rajta a régi rovás. A Lovasokat, az élőholtakat és az orkokat mélyebben sebzi, amíg a kék fény ki nem huny.',
    invWatchFire: 'Letérdelsz, és a tűzszerszámmal kis tüzet raksz magad elé. A farkasok és a kopók nem lépnek a fényébe, a félelem pedig enged mellette.',
  }),
  effects: Object.freeze({
    invElbereth: (r) => `${fmt(r.area.r1)} m: a Lovas és az élőholtak ${fmt(r.dread.frames / 60)} mp-re megtorpannak, ${fmt(r.dread.knock)} m-t hátrálnak · farkas, ork ${fmt(r.beast.reach)} m-en belül · fénypajzs ${Math.round(r.ward.frames / 60)} mp (−${Math.round((1 - r.ward.taken) * 100)} %)${r.fireBoost ? ` · a következő ${r.fireBoost.hits} tűz-találat ×${fmt(r.fireBoost.mul)}` : ''}`,
    invAthelas: (r) => `${Math.round(r.heal.frac * 100)} % élet ${Math.round(r.heal.frames / 60)} mp alatt · félelem, hideg, bódulat 0 · gurulással a 40. kockától megszakítható`,
    invTorchFire: (r) => `égő fáklya kell a bal kézben · ${fmt(r.area.reach1)} m, ${Math.round(r.area.halfDeg * 2)}° · ${r.dmg} tűz + égés ${r.burn.total} · a fáklya −${r.fuel} mp${r.groundFire ? ` · égő talaj ${Math.round(r.groundFire.frames / 60)} mp` : ''}`,
    invElvenLight: (r) => `${Math.round(r.aura.frames / 60)} mp, ${fmt(r.aura.r)} m-es fénykör: nem nő a félelem, a Lovas és az élőholtak nem lépnek be${r.aura.allyFire > 1 ? ` · a körben a tűz ×${fmt(r.aura.allyFire)}` : ''}`,
    invElendilCry: (r) => `${fmt(r.area.r1)} m: ember és ork poise −${Math.round(r.cry.poise)}, stance −${Math.round(r.cry.stance)} · te: poise +${r.heroBuff.poise}, stamina-töltődés +${r.heroBuff.regenPct} % ${Math.round(r.heroBuff.frames / 60)} mp-ig${r.pack ? ` · a falka ${fmt(r.pack.frames / 60)} mp-re megtorpan` : ''}`,
    invGilthoniel: (r) => `álló helyzetben, legfeljebb ${Math.round(r.A / 60)} mp (+${r.channel.drain} stamina/mp) · ${fmt(r.channel.r)} m-es kör: élet +${fmt(r.channel.hpPct)} %/mp, fókusz +${r.channel.focusPerSec}/mp, árnyak és sírlidércek nem lépnek be${r.channel.walk > 0 ? ' · lassú séta közben is' : ' · mozgásra megszakad'}`,
    invBladeWard: (r) => `${Math.round(r.blade.frames / 60)} mp: a fegyver ×${fmt(r.blade.mul)} a Lovasokon, élőholtakon, orkokon${r.blade.firstStance > 1 ? ` · az első bűvölt találat stance ×${r.blade.firstStance}` : ''}`,
    invWatchFire: (r) => `kis tűz ${fmt(r.camp.at)} m-re előtted · ${fmt(r.camp.r)} m-es kör ${Math.round(r.camp.frames / 60)} mp-ig: farkas, varg, kopó nem lép be, félelem −${r.camp.fearDps}/mp, élőholt ${r.camp.undeadDps}/mp · tűzszerszám + 1 kóc fogy${r.camp.max > 1 ? ` · ${r.camp.max} tűz egyszerre` : ''}`,
  }),
  levels: Object.freeze(['—', 'I', 'II', 'III']),
  slot: (i) => `${i + 1}. hely`,
  slotsInfo: 'Négy hely; a töltetek pihenéskor (tűznél, lámpásnál) töltődnek újra.',
  pickInfo: 'Válassz fohászt erre a helyre.',
  learnRow: 'Tanulás és fejlesztés',
  learnInfo: (lore) => `Tanulság: ${lore} · nyitás 1, II. fok 2, III. fok 4 (+ mester)`,
  charges: (n, max) => `${n}/${max} töltet`,
  stamina: 'Stamina',
  wis: 'Bölcsesség-szorzó',
  level: 'Fok',
  chargesLabel: 'Töltet',
  kind: 'fohász',
  cost: (n) => `${n} tanulság`,
  open: (n) => `megnyitás: ${n} tanulság`,
  raise: (lv, n) => `→ ${lv}: ${n} tanulság`,
  bought: 'legfelső fok',
  learnt: (name, lv) => `${name}: ${lv}. fok.`,
  sources: Object.freeze({
    gildor: 'Gildor tüzénél nyílik (Erdővég)', elrond: 'Völgyzugolyban, Elrondnál nyílik',
    lastBridge: 'Az Utolsó Hídnál (kósza-rovás) vagy a Megye Lovasának legyőzésével nyílik', // W-34g
    smith: 'Nyugathoni pengével vagy a Lovas törött markolatával a völgyzugolyi kovácsnál nyílik',
  }),
  reasons: Object.freeze({
    unknown: 'Még nem ismered — a forrásánál nyílik meg.',
    max: 'Már a legfelső fokon.',
    master: 'A III. fokhoz mester kell (Elrond, Völgyzugoly).',
    lore: 'Nincs elég tanulság.',
  }),
  /** A refused invocation (combat:spellRefused with `inv`) above the equipment cross. */
  refused: Object.freeze({
    charges: 'Nincs több töltet — pihenj meg a tűznél.',
    torch: 'Ehhez égő fáklya kell a bal kezedben.',
    empty: 'Nincs fohász ezen a helyen.',
    tinder: 'Kifogyott a tűzszerszám.', // W-34g
    tow: 'Nincs kócod a tűzrakáshoz.',
  }),
  hudEmpty: 'fohász',
});
const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

/**
 * W-34d (TERV-2b 2.1–2.3): the talent tree's words — the kinds, the refusal reasons of src/progression/talents.js
 * canBuy / undo / respec, the respec modes, the pending note (the "Hét csillag" page itself is W-34e).
 */
export const TALENT_TEXT = Object.freeze({
  title: 'Tehetségek — Hét csillag',
  kinds: Object.freeze({ small: 'kicsi', notable: 'jelentős', keystone: 'kulcskő', capstone: 'csúcs', bridge: 'híd' }),
  points: (free, total) => `${free} szabad pont (összesen ${total})`,
  reasons: Object.freeze({
    unknown: 'Ismeretlen csomópont.',
    owned: 'Már megvetted.',
    points: 'Nincs elég tehetség-pont.',
    gate: 'Még zárva — a történet nyitja meg.',
    parent: 'Előbb egy szomszédos, megvett csomópont kell.',
    ring: 'Ehhez a gyűrűhöz több pont kell ebben az ágban.',
    bridge: 'A hídhoz mindkét ágban legalább 3 pont kell.',
    keystone: 'Egyszerre legfeljebb 2 kulcskő lehet — előbb adj vissza egyet.',
    notFresh: 'Csak az ebben a pihenésben vett pont vonható vissza ingyen.',
    needed: 'Erre a csomópontra egy másik épül — előbb azt vond vissza.',
    xp: 'Nincs elég tapasztalat.',
    empty: 'Nincs mit visszaadni.',
    site: 'Teljes átrendezés csak a Zöld Sárkányban és Völgyzugolyban.',
    branch: 'Ismeretlen ág.',
    pending: 'Hamarosan — a rendszere még készül, addig nem vehető meg.', // W-34e
  }),
  respec: Object.freeze({
    undo: 'Visszavonás (ingyen)',
    branch: (cost) => `Ág elfelejtése — ${cost} tapasztalat`,
    full: (cost) => (cost ? `Teljes átrendezés — ${cost} tapasztalat` : 'Teljes átrendezés — ingyen'),
  }),
  pending: (w) => `Hatása később érkezik (${w}).`,
  award: (n) => `+${n} tehetség-pont`,
});


/**
 * W-34e: the "Hét csillag" tree screen (src/ui/rest-talents.js) — the page, the states, the detail panel, the respec
 * dialog, the hints, and a label + unit for every modifier key (src/progression/modifiers.js MOD_DEFS) so the panel
 * shows the exact numbers "előtte → utána".
 */
export const TALENT_UI_TEXT = Object.freeze({
  row: 'Tehetségek',
  rowValue: (free) => (free > 0 ? `${free} szabad pont` : ''),
  title: 'Hét csillag',
  sub: 'Tehetségek',
  free: 'szabad pont',
  spent: 'elköltve',
  level: 'szint',
  keystones: 'kulcskő',
  lantern: 'a lámpás',
  branchPoints: (n) => `${n} pont`,
  states: Object.freeze({
    owned: 'Megvéve',
    fresh: 'Megvéve ebben a pihenésben — ingyen visszavonható',
    avail: 'Megvehető',
    points: 'Nincs elég tehetség-pont',
    locked: 'Még nem elérhető',
    gate: 'Történet-kapu',
    pending: 'Hamarosan',
    keystone: 'Kulcskő-korlát',
  }),
  soon: 'hamarosan',
  pendingLine: (w) => `Hamarosan — a rendszere még készül (${w}); addig nem vehető meg.`,
  partialLine: (w) => `Részben él — egy része később érkezik (${w}).`,
  cost: 'Ár',
  costValue: (n) => `${n} pont`,
  ring: 'Gyűrű',
  ringValue: (r, have, need) => (need ? `${r}. · ${have} / ${need} pont az ágban` : `${r}.`),
  bridgeValue: (a, na, b, nb, need) => `${a} ${na} / ${need} · ${b} ${nb} / ${need}`,
  parents: 'Előfeltétel',
  anyOf: 'bármelyik',
  gate: 'Kapu',
  gateOpen: 'nyitva',
  gateClosed: 'zárva',
  keystoneCap: (n, max) => `${n} / ${max} kulcskő aktív`,
  effect: 'Hatás',
  numbers: 'Számok (előtte → utána)',
  synergy: 'Együtt hat',
  none: '—',
  yes: 'van',
  no: 'nincs',
  hold: 'Tartsd a vételhez',
  buying: 'Vétel …',
  bought: (name) => `Megvetted: ${name}.`,
  undone: (name) => `Visszavonva: ${name}.`,
  forgotten: (branch, n, cost) => `${branch}: ${n} csomópont visszaadva (${cost} tapasztalat).`,
  respecDone: (cost) => (cost ? `Teljes átrendezés kész (${cost} tapasztalat).` : 'Teljes átrendezés kész (ingyen).'),
  chargeNow: (n) => `+${n} fohász-töltet most`,
  actions: Object.freeze({
    buy: 'Vétel',
    undo: 'Visszavonás',
    respec: 'Átrendezés',
    branch: 'Ág',
    zoom: 'Nagyítás',
    back: 'Vissza',
  }),
  dialog: Object.freeze({
    title: 'Átrendezés',
    branch: (b, cost, n) => `Ág elfelejtése: ${b} — ${cost} tapasztalat (${n} csomópont vissza)`,
    branchEmpty: (b) => `Ág elfelejtése: ${b} — ebben az ágban nincs megvett csomópont`,
    full: (cost, n) => (cost ? `Teljes átrendezés — ${cost} tapasztalat (${n} csomópont vissza)` : `Teljes átrendezés — ingyen (${n} csomópont vissza)`),
    fullSite: 'Teljes átrendezés — csak a Zöld Sárkányban és Völgyzugolyban',
    cancel: 'Mégse',
    have: (xp) => `Tapasztalatod: ${xp}`,
    sure: 'Biztosan?',
    sureBranch: (b, cost) => `A(z) ${b} ág minden pontja visszajár, és a ráépülő hidak is. Ára: ${cost} tapasztalat.`,
    sureFull: (cost) => `Minden tehetség-pont visszajár.${cost ? ` Ára: ${cost} tapasztalat.` : ' Ezen a helyen az első átrendezés ingyenes.'}`,
    yes: 'Igen, átrendezem',
    no: 'Nem',
  }),
  kinds: Object.freeze({ small: 'kicsi', notable: 'jelentős', keystone: 'kulcskő — hátránnyal', capstone: 'csúcs', bridge: 'híd' }),
  hints: Object.freeze({
    move: 'mozgás',
    buy: 'vétel (tartsd)',
    undo: 'visszavonás',
    respec: 'átrendezés',
    branch: 'ág',
    back: 'vissza',
  }),
  /** [label, unit, factor] of each modifier key (the panel's numbers: value × factor + unit; 'flag' = van / nincs). */
  mods: Object.freeze({
    lightPct: ['könnyű ütés sebzése', ' %'], heavyPct: ['nehéz ütés sebzése', ' %'], meleePct: ['közelharci sebzés', ' %'],
    runRollPct: ['futó / gurulás-támadás', ' %'], critPct: ['riposzt, hátba- és les-szúrás', ' %'], stealthCritPct: ['les- és hátba-szúrás', ' %'],
    stancePct: ['stance-sebzés', ' %'], twoHandStancePct: ['kétkezes stance', ' %'], firePct: ['tűz-sebzés', ' %'], westPct: ['Ny× sebzés', ' %'],
    throwPct: ['dobás-sebzés', ' %'], rangedPct: ['távolsági sebzés', ' %'], riposteMul: ['riposzt és guard counter', '×'], gcMul: ['guard counter sebzés-szorzó', '×'],
    gcStance: ['guard counter stance', ''], gcWindow: ['guard counter ablak', ' f'], ambushMul: ['les-szúrás sebzés-szorzó', '×'], momentum: ['lendület sebzés-szorzó', '×'], // (W-37: the abbreviation "MV" replaced)
    chargeBreak: ['feltöltött guard break', ' f'], bashStun: ['pajzslökés-kábítás', ' f'], parryStance: ['hárítás stance', ''],
    chainStam: ['lánc stamina', ''], bashStam: ['pajzslökés stamina', ''], rollStam: ['gurulás stamina', ''], rollChain: ['2. gurulás ablak', ' f'],
    sprintStam: ['sprint stamina / s', ''], staminaRegenPct: ['stamina-töltődés', ' %'], blockRegen: ['blokk alatti töltődés', ''],
    grassRegenPct: ['fűben töltődés', ' %'], noSprint: ['nincs sprint', 'flag'], stamina: ['max. stamina', ''], hpPct: ['max. HP', ' %'],
    poise: ['poise', ''], poiseMul: ['poise', '×'], chargePoise: ['feltöltés közbeni poise', ''], blockPoise: ['blokk közbeni poise', ''],
    drinkPoise: ['ivás közbeni poise', ''], fearPoise: ['félelem alatti poise', ''], absorbPct: ['fizikai elnyelés', ' %'],
    fireAbsorbPct: ['tűz-elnyelés', ' %'], stability: ['blokk-stabilitás', ''], blockCostMul: ['blokk stamina-ára', '×'],
    blockFireDamp: ['blokk tűz-felfogása', ' %', 100], parryWindow: ['hárítás-ablak', ' f'], parryFree: ['tökéletes hárítás után ingyen ütés', 'flag'],
    secondChance: ['második esély', 'flag'], fearRes: ['félelem-ellenállás', ''], coldRes: ['hideg-ellenállás', ''], sleepRes: ['álom-ellenállás', ''],
    nazgulFearMul: ['félelem nazgûl ellen', '×'], coldDecay: ['hideg-lecsengés / s', ''], wardTaken: ['fény-pajzs sebzés', ' %-pont', 100],
    wardFearDecay: ['félelem-csökkenés a pajzs alatt / s', ''], crouchPct: ['guggoló mozgás', ' %'], movePct: ['mozgás', ' %'],
    rollDist: ['gurulás-táv', ' m'], iframes: ['gurulás i-frame', ' f'], lightLoad: ['könnyű teher-határ', ' %', 100], gripFrames: ['fogás-váltás', ' f'],
    artCd: ['fegyver-képesség cd', ' f'], fanCd: ['késlegyező cd', ' f'], fourthLight: ['4. könnyű ütés', 'flag'], knives: ['dobókés', ' db'],
    aimDeg: ['célsegéd', '°'], throwR: ['dobás utáni R', ' f'], ambushDaze: ['zavart csapat nem riaszt', ' f'],
    chargesElbereth: ['Elbereth-töltet', ' db'], chargesTorchFire: ['lángcsóva-töltet', ' db'], chargesAthelas: ['athelas-töltet', ' db'],
    chargesAll: ['minden fohász töltete', ' db'], invEffectPct: ['fohász-hatás', ' %'], invStamPct: ['fohász stamina-ára', ' %'],
    invStartup: ['fohász startup', ' f'], wis: ['Bölcsesség', ' pont'], elberethR: ['Elbereth-kör', ' m'], elberethKnock: ['Elbereth-lökés', ' m'],
    athelasHeal: ['athelas-gyógyítás', ' %-pont', 100], athelasChannel: ['athelas-csatorna', ' f'], athelasRepel: ['athelas-kör (Lovas, élőhalott)', 'flag'],
    athelasStamina: ['athelas után stamina teli', 'flag'], elvenLightFrames: ['Völgyzugoly fénye', ' f'], elvenLightWight: ['élőhalott-égés / s', ' pont'],
    torchFuelPct: ['fáklya égésideje', ' %'], flaskCharges: ['kulacs-töltet', ' db'], flaskHeal: ['kulacs-gyógyulás', ' %-pont', 100],
    flaskFast: ['kulacs-ivás gyorsabb', ' f'], slowFlask: ['lassú gyógyulás (70 % / 6 s)', 'flag'], athelasLeafPct: ['athelas-levél', ' %'], tinder: ['tűzszerszám-töltet', ' db'],
    focusGainPct: ['fókusz-szerzés', ' %'], focusMeleePct: ['fókusz közelharcból', ' %'], focusLight: ['fókusz könnyű találatra', ' pont'],
    focusParry: ['fókusz hárításra', ' pont'], focusRanged: ['fókusz távolsági találatra', ' pont'], focusMax: ['max. fókusz', ' pont'], focusDecay: ['fókusz-lecsengés / s', ' pont'],
    focusKeep: ['fókusz harcon kívül megmarad', 'flag'], focusToCharge: ['fókusz → töltet / pihenés', ' db'], invFocusMul: ['fohász utáni fókusz', '×'],
    momentumFocus: ['lendület fókusz', ' pont'], empowerCost: ['erősítés fókusz-ára', ' pont'], artLevel: ['fegyver-képesség szint', ' fok'],
    continuation: ['„folytatás”', 'flag'], shieldThrust: ['pajzs mögüli döfés', 'flag'], chThrow: ['CH-dobás startup', ' f'],
    bladeWardPct: ['penge-bűvölet', ' %'], bladeWardSec: ['penge-bűvölet ideje', ' s'], elendilFocus: ['Elendil-kiáltás fókusz', ' pont'],
    gilthonielR: ['Gilthoniel-ének sugara', ' m'], dreadFrames: ['rettegés hossza', ' f'], defiance: ['„dac”', 'flag'],
    hearMul: ['hallási táv guggolva', '×'], sprintNoise: ['sprint-zaj', ' m'], sightMul: ['látási észlelés', '×'], coverSatMul: ['rejtek-telítődés', '×'],
    trackRange: ['nyomok látótávja', ' m'], beastSightMul: ['állatok észlelése', '×'], packFlee: ['falka menekül', ' f'], dogsCalm: ['Zsizsik kutyái nyugodtak', 'flag'],
    windEarly: ['szél-nyíl korábban', ' m'], outlineR: ['körvonal-látás', ' m'], rehide: ['újra-rejtőzés', ' f'], quietHunter: ['észre nem vett célon', ' %'],
    noWaterSlow: ['nincs vízes lassulás', 'flag'], stepNoisePct: ['lépés-zaj', ' %'], silentHerb: ['hangtalan gyógyfű-szedés', 'flag'],
    grassHeal: ['HP magas fűben / s', ' %'], herbYield: ['gyógyfű-hozam', '×'], herbMark: ['gyógyfű-jelölés', ' m'], recipeSlot: ['recept-hely', ' db'],
    brewPct: ['főzet ideje', ' %'], poulticeLevel: ['borogatás szintje', ' fok'], retrieve: ['visszaszedés', 'flag'], oilSec: ['olaj-tócsa', ' s'],
    fireworkR: ['tűzijáték-sugár', ' m'], towArrow: ['kóc-nyíl recept', ' fok'], bowDraw: ['íj húzása', ' f'], arrowPct: ['nyíl-sebzés', ' %'],
    headshot: ['fejlövés', '×'], arrowMax: ['nyíl-max.', ' db'], tripleShot: ['három nyíl', 'flag'], lootPct: ['zsákmány', ' %'],
    foodPct: ['ételek hatása', ' %'], elvenDrinkPct: ['tünde-ital hatása', ' %'], miruvor: ['miruvor-adag', ' db'], elvenWeaponPct: ['tünde-fegyver', ' %'],
    burnTimePct: ['égés-idő', ' %'], heroLightPct: ['a hős fényei', ' %'],
    // W-55: the rings' / armour's own keys
    treasurePct: ['kincs-zsákmány', ' %'], beastPct: ['sebzés farkas, varg, kopó ellen', ' %'], bluntAbsorbPct: ['zúzás-elnyelés', ' %'],
    capacity: ['max. teher', ''], trackCd: ['nyomolvasás cd', ' s'], crouchSightMul: ['guggolva látnak', '×'],
    droverSightMul: ['a hajcsárok észlelése', '×'], droverDisguise: ['a hajcsárok közelebbről észlelnek', ' m'],
    riderScentMul: ['a Lovas szimata', '×'], loreEvery2: ['+1 tanulság minden 2. ellenfél-ismeretnél', 'flag'],
    rainHearing: ['eső alatt nincs hallás-büntetés', 'flag'],
    riderPct: ['sebzés a Lovas ellen', ' %'], // (W-58: the E-4 oath)
  }),
});

// W-34f (TERV-2b 3.1 / 3.2 / 3.5 / 3.8): the focus, the empowered arts / invocations and the finishers.
export const FOCUS_TEXT = Object.freeze({
  focus: 'Fókusz',
  empowered: (name) => `Erősítve: ${name}`,
  finisher: (name) => `Kivégzés: ${name}`,
  toCharge: 'Fókuszból fohász-töltet',
  // the empowered variants by the art / invocation key (src/data/skills/focus.js EMP_SPEC, data/invocations.js focus)
  names: Object.freeze({
    artRangerThrust: 'átütő döfés', stance: 'tükör-állás', sideStep: 'árnyék-lépés', artKnifeFan: 'kés-zápor',
    shieldBreaker: 'föld-rengető', kneeStrike: 'hegyhasító', artPackSweep: 'forgószél', artKeepAway: 'lándzsafal',
    artStaffSweep: 'kettős söprés', flameSweep: 'lángkör', parry: 'visszavágó hárítás', bash: 'roham',
    invElbereth: 'csillag-kiáltás', invAthelas: 'királyok keze', invTorchFire: 'tűzvihar', invElvenLight: 'hajnal-fény',
  }),
  finishers: Object.freeze({ finRangerRiposte: 'Kósza-riposzt', finKneel: 'Térdre kényszerítés', finThrowFinish: 'Kés a résbe' }),
  // the help line of the prototype (proto/shire/focus-debug.js)
  help: 'Fókusz: hárítás, riposzt, találat tölti · LT / G (vagy B) nyomva tartva = erősített képesség / fohász · teli fókusszal a riposzt kivégzés',
});

/** W-34h (TERV-2b 3.7, 3.4, 3.6, 5.4): the stealth arts, the lure, the smoke, the campfire cooking, the herbs. */
export const STEALTH_TEXT = Object.freeze({
  names: Object.freeze({ stlShadowMeld: 'árnyékba olvadás', stlSilentStep: 'néma léptek', stlTrack: 'nyomolvasás' }),
  desc: Object.freeze({
    stlShadowMeld: 'Ha senki sem lát, 1,5 mp-ig nyílt terepen is rejtve vagy (guggolva mozoghatsz). Fókusz 40.',
    stlSilentStep: '5 mp-ig a futásod nem hallatszik, guggolva járás-sebességgel haladsz. Fókusz 20.',
    stlTrack: 'Letérdelsz: 8 mp-ig 25 m-en belül minden ellenfél körvonala, nézési iránya és friss nyoma látszik.',
  }),
  steps: Object.freeze({
    stlShadowMeld: ['2 mp', 'les-szúrás a fogásból: +30 fókusz vissza'],
    stlSilentStep: ['7 mp', 'a néma lépés alatt a les-szúráshoz nem kell rejtek-ablak'],
    stlTrack: ['35 m', 'a Lovas nyoma 60 m-ről is'],
  }),
  refused: Object.freeze({
    none: 'Nincs lopakodó-fogás a helyen.',
    focus: 'Nincs elég fókusz.',
    seen: 'Látnak — az árnyék most nem rejt el.',
    cooldown: 'Még nem lehet újra.',
    busy: '',
  }),
  on: Object.freeze({ stlShadowMeld: 'Árnyékba olvadtál', stlSilentStep: 'Néma léptek', stlTrack: 'Nyomokat olvasol…' }),
  lured: 'Valami zajt hallott…',
  smoke: 'Füst',
  vanish: 'Elvesztettek a szemük elől',
  page: 'Lopakodás',
  pageInfo: (lore) => `Tanulság: ${lore} · a hely tartalma a D-pad le (tartva) / H gombra indul · II. szint 2, III. szint 4 (+ Gildor)`,
  slot: 'Lopakodó-hely',
  inSlot: 'a helyen',
  toSlot: 'a helyre',
  unknown: 'még nem ismert',
  master: 'A III. szinthez mester kell (Gildor).',
  learnt: (name, lv) => `${name}: ${lv}. szint.`,
});

export const COOKING_TEXT = Object.freeze({
  title: 'Tűz-főzés',
  rowValue: (left, slots) => `${left}/${slots} főzés maradt`,
  info: (left, slots) => `A tűznél pihenésenként ${slots} főzés (a tábor T-6 fejlesztése és a Tábori konyha tehetség növeli) · most még ${left}.`,
  herbsLine: (list) => `Gyógyfüvek: ${list}`,
  kinds: Object.freeze({ herb: 'gyógyfű-recept', throw: 'dobható', simple: 'egyszerű recept' }),
  makes: (n, what) => `→ ${n} ${what}`,
  cooked: (name, n) => `${name}: +${n}`,
  reasons: Object.freeze({
    campaign: 'Csak a Megye-kampányban.',
    unknown: 'Még nem ismered ezt a receptet.',
    slots: 'Ennél a pihenésnél már nincs több főzés.',
    herbs: 'Nincs elég hozzávaló.',
    fire: 'Csak tűznél lehet főzni.',
  }),
  items: Object.freeze({
    poultice: 'athelas-borogatás', bitterDraught: 'keserű főzet', maskSalve: 'szag-elfedő kenőcs', fireArrows: 'tüzes nyíl',
    smokeTow: 'füstölgő kóc', mushroomStew: 'gomba-ragu', honeyCake: 'mézes kalács-szelet', flaskBonus: 'athelas-tő (+1 kulacs-töltet)',
    tarTorch: 'kátrányos fáklya-fej',
    bestBeer: 'a legjobb sör', // W-59
    miruvor: 'miruvor', // W-53
  }),
  herbs: Object.freeze({ athelas: 'athelas', thyme: 'kakukkfű', bitterHerb: 'keserű gyógyfű', mushroom: 'gomba', tow: 'kóc', pipeWeed: 'pipafű', honeyBread: 'mézes kenyér', lampOil: 'lámpaolaj', arrows: 'nyíl' }),
  levels: Object.freeze(['—', 'I', 'II', 'III']),
  learn: (lv, n) => `→ ${lv}: ${n} tanulság`,
  master: 'A III. szinthez mester kell (Gildor).',
  steps: Object.freeze({
    herbPoultice: ['1,3 %/mp gyógyulás', 'a félelem sem gyűlik'],
    herbBitterDraught: ['stamina-töltődés +25 %', 'nincs életerő-büntetés'],
    herbTowArrow: ['égés 40', 'becsapódáskor 1,5 m-es tűz-tócsa'],
    herbMaskSalve: ['120 mp', 'a Lovas szimatolása kétszer olyan hosszú'],
  }),
  gather: (hu, n) => `${hu} +${n}`,
  gatherHint: 'E / Y: gyógyfű szedése', // (W-37: the pair → the device glyph, src/ui/text.js)
  gone: 'Ezt már leszedted — a tűznél pihenés után újranő.',
  dishUsed: (hu) => hu,
  dishCombat: 'Harc közben nem lehet.',
  levelPage: 'Recept-szintek',
});

// W-58 (TERV-2b 1.8): the oaths (Esküvések) — names, hardships, rewards; the parts whose system comes later
// ("hamarosan": data/oaths.js `live`)
export const OATH_TEXT = Object.freeze({
  names: Object.freeze({ E1: 'Fáklya nélkül', E2: 'Szűkös kulacs', E3: 'Éjjeli vándor', E4: 'Lovas nyomában', E5: 'Egy élet', E6: 'Sűrű vadon' }),
  hardship: Object.freeze({
    E1: 'Nincs fáklya és nincs lángcsóva: a fáklya kialszik, a tűzszerszám üres.',
    E2: 'A kulacs-töltet kettővel kevesebb.',
    E3: 'A kör mindig éjjel telik: több falka, a sűrűség +40 %.',
    E4: 'A Megyében a Lovas a kör alatt folyamatosan követi a köpeny szagát.',
    E5: 'Ájuláskor a kupac a teljes tapasztalat, és azonnal elvész.',
    E6: 'Minden csapat egy taggal több, az elit-esély kétszeres.',
  }),
  reward: Object.freeze({
    E1: 'Tapasztalat ×1,25.',
    E2: 'Tapasztalat ×1,25; ha élve érsz tűzhöz, +1 tanulság.',
    E3: 'Tapasztalat ×1,4; az éjjeli zsákmány egy szinttel jobb.',
    E4: 'Tapasztalat ×1,5; a Lovasra mért sebzés +20 %.',
    E5: 'Tapasztalat ×1,75.',
    E6: 'Tapasztalat ×1,5; anyag-zsákmány ×1,5.',
  }),
  parts: Object.freeze({
    night: 'mindig éjjel', density: 'sűrűség +40 %', nightLootTier: 'jobb éjjeli zsákmány', riderHunt: 'a Lovas folyamatos követése',
    riderPct: 'Lovas-sebzés +20 %', groupPlus: 'csapatonként +1 tag', eliteMul: 'kétszeres elit-esély', materialMul: 'anyag-zsákmány ×1,5',
  }),
  rule: 'Az eskü a következő pihenésig tart: ha addig élve érsz tűzhöz, teljesül, és díszes kitűzőt kapsz. Ájuláskor megtörik. Egyszerre legfeljebb kettő.',
});

// W-58 (TERV-2b 1.8, 5.5): the Wanderer's Journal — the rest menu's "Kósza-napló" (oaths, badges, bestiary)
export const JOURNAL_TEXT = Object.freeze({
  row: 'Kósza-napló',
  rowValue: (n, max) => (n ? `eskü ${n} / ${max}` : ''),
  rowNews: 'új kitűző!',
  rowBroken: 'megtört eskü',
  // the HUD's oath chip (src/ui/oath-hud.js) and the refusals while an oath stands
  hudTitle: (names) => `Eskü: ${names}`,
  refused: Object.freeze({ oath: 'Fáklya nélküli esküt tettél: ebben a körben nem gyújthatsz fáklyát.' }),
  title: 'Kósza-napló',
  tabs: Object.freeze({ oaths: 'Esküvések', badges: 'Kitűzők', bestiary: 'Bestiárium' }),
  locked: 'Az esküvések a Zöld Sárkány elérése után nyílnak meg.',
  activeLine: (n, max) => `Aktív eskü: ${n} / ${max}`,
  state: Object.freeze({ active: 'aktív', done: (n) => `teljesítve ${n}×`, never: 'még nem teljesült', locked: 'zárva' }),
  hardshipH: 'Nehezítés',
  rewardH: 'Jutalom',
  pending: (list) => `Még nem hat (hamarosan): ${list}.`,
  swear: 'Esküt teszek',
  abandon: 'Feloldom az esküt',
  sworn: (name) => `Esküt tettél: ${name}.`,
  abandoned: (name) => `Feloldottad: ${name}.`,
  reasons: Object.freeze({ locked: 'Még zárva: a Zöld Sárkány után nyílik.', max: 'Egyszerre legfeljebb két esküt tehetsz.', campaign: 'Csak a Megye-kampányban.', fire: 'Esküt csak tűznél tehetsz.' }),
  news: Object.freeze({
    done: (names) => `Teljesített eskü: ${names}. Új kitűző a naplóban.`,
    broken: (names) => `Megtört eskü: ${names}.`,
    lore: (n) => `+${n} tanulság`,
    ring: 'Mind a hat eskü teljesült: a dúnadán acélgyűrű a tiéd.',
  }),
  badgesLine: (n, total) => `Kitűzők: ${n} / ${total}`,
  ringLine: 'mind a hat teljesítése: dúnadán acélgyűrű',
  ringGot: 'A dúnadán acélgyűrű már a tiéd.',
  badgeFirst: (t) => `Először teljesítve (játékidő): ${t}`,
  badgeNone: 'Még nem teljesítetted.',
  knowLine: (n, total, lore) => `Ellenfél-ismeret: ${n} / ${total} · tanulság belőle: ${lore}`,
  unknown: 'Ismeretlen ellenfél',
  unknownLore: 'Még nem győzted le. Az első legyőzés után itt olvashatod, amit róla megtudtál.',
  kills: 'Legyőzve',
  first: 'Első legyőzés (játékidő)',
  lessons: 'Tanulság',
  material: 'Első zsákmány',
  playTime: (sec) => {
    const m = Math.max(0, Math.round((sec || 0) / 60));
    return m >= 60 ? `${Math.floor(m / 60)} ó ${m % 60} p` : m > 0 ? `${m} p` : 'az első perc';
  },
  materials: Object.freeze({ leather: 'bőr és ín', orcIron: 'ork-vas', smithIron: 'kovácsvas' }),
  groups: Object.freeze({ men: 'Emberek', beasts: 'Vadak', orcs: 'Orkok', trolls: 'Trollok', dead: 'A halmok halottai', rider: 'A Fekete Lovas', other: 'Egyebek' }),
  hints: Object.freeze({ move: 'mozgás', choose: 'választás', swear: 'eskü / feloldás', tab: 'lap', back: 'vissza' }),
  // the bestiary's names (the same as the enemies' data `hu`: the QA compares them) and what the ranger knows of them
  names: Object.freeze({
    'brigand-knife': 'késes gazember', 'brigand-club': 'bunkós gazember', 'brigand-spear': 'pajzsos gazember', 'brigand-maul': 'nagydarab gazember',
    'brigand-archer': 'íjász gazember', 'drover-knife': 'késes hajcsár', 'drover-club': 'bunkós hajcsár', 'drover-fork': 'vasvillás hajcsár',
    'drover-spear': 'lándzsás hajcsár', 'drover-maul': 'nagydarab hajcsár', 'drover-archer': 'íjász hajcsár', 'drover-lasso': 'pányvás hajcsár',
    'drover-torch': 'fáklyás hajcsár', 'drover-boss': 'hajcsár-gazda', tollman: 'hídvámos', spy: 'déli kém', wolf: 'farkas', 'wolf-leader': 'nagy farkas',
    'wolf-white': 'fehér farkas', 'wolf-white-leader': 'fehér falkavezér', hound: 'kopó', 'orc-small': 'kis ork',
    'orc-big': 'nagy ork', 'orc-archer': 'ork íjász', 'barrowdead-shield': 'pajzsos sírhalott', 'barrowdead-2h': 'kétkezes sírhalott',
    'barrowdead-guard': 'halom-őr sírhalott', wight: 'buckamanó', boss: 'a nagy halom buckamanója', rider: 'Fekete Lovas', 'rider-boss': 'a komp Lovasa',
    troll: 'kőtroll', 'troll-tower': 'a toronyrom kőtrollja',
    warg: 'varg', 'warg-leader': 'varg-vezér', 'warg-grey-leader': 'nagy szürke varg-vezér',
    // --- W-51c begin
    'orc-scout': 'ork-felderítő', 'orc-shield': 'pajzsos ork', 'orc-torch': 'fáklyás ork', 'orc-chief': 'ork-főnök',
    // --- W-51c end
    // --- W-51d begin
    wolfrider: 'farkaslovas', crebain: 'crebain-csapat', 'hill-troll': 'dombi troll',
    // --- W-51d end
  }),
  lore: Object.freeze({
    'brigand-knife': 'Bérért szolgáló idegen, amilyet a Megye szélén egyre többször látni. Közel jön és gyorsan szúr: tartsd távol.',
    'brigand-club': 'Nehéz bunkóval jár, és nem válogat. Lassabban üt, mint a társai, de minden csapása fáj.',
    'brigand-spear': 'Pajzs mögül döf. Türelmes ellenfél: kivárja, hogy te nyiss először.',
    'brigand-maul': 'Kétkezes pöröllyel csapkodó, nagy termetű ember. Ha elvét egy ütést, sokáig tart, míg újra felemeli.',
    'brigand-archer': 'Takarásból, a társai mögül lő. Előbb őt keresd meg, aztán a többit.',
    'drover-knife': 'Csordát és szekeret hajt az utakon, és a kése mindig kéznél van. Ritkán jár egyedül.',
    'drover-club': 'Terelőbottal és bunkóval jár. A tábortűz mellett is félszemmel figyel.',
    'drover-fork': 'Vasvillával tart távol mindenkit. A villa hosszabb a kardodnál: ne a hegyével szemben állj meg.',
    'drover-spear': 'Hosszú lándzsával vigyázza a csordát és a szekereket. Egyenesen döf; oldalról sebezhető.',
    'drover-maul': 'A hajcsárok legerősebbje, nehéz pöröllyel. Lassú, de ha elkap, a földre visz.',
    'drover-archer': 'Az utak mentén, a szekerek mögül nyilaz, és ritkán lép ki a fedezékből.',
    'drover-lasso': 'Pányvát dob, és aki belegabalyodik, azt magához rántja. Nyílt terepen ne állj meg előtte.',
    'drover-torch': 'Fáklyával jár, és a tüzet fegyvernek használja. Ahol ő megfordul, ott könnyen ég a fű.',
    'drover-boss': 'A hajcsártábor gazdája, buzogánnyal és kampós lánccal. Sípjára jönnek az emberei; ha megsebzik, a tábortüzet is szétrúgja.',
    tollman: 'A patak hídján szedi a vámot. Aki fizet, átmehet; aki nem, azt a buzogánnyal a vízbe veri.',
    spy: 'Idegen délről, aki inkább figyel, mint harcol. Ha észrevesz, fénnyel jelez, és arra a jelre más is felfigyel.',
    wolf: 'Kemény telek után a vadonból a Megye széléig is lejön. Falkában vadászik, és fél a tűztől.',
    'wolf-leader': 'A falka vezére, nagyobb és ravaszabb a többinél. Ha elesik, a falka megtorpan.',
    'wolf-white': 'Egy régi, északról jött falka fehér maradéka. Harapása átfagyaszt, és a tűztől is kevésbé tart.',
    'wolf-white-leader': 'A fehér falka öreg vezére. Üvöltésére a falka megiramodik, jelére három irányból ugranak.',
    hound: 'Szimatra dolgozó, betanított vadászkutya. Nem a házat őrzi: téged keres.',
    'orc-small': 'A Ködhegység orkjainak apróbb fajtája. Egyedül gyáva, csapatban merész.',
    'orc-big': 'Erős, nehéz pengéjű ork, a kisebbek hajcsárja. A napfényt nem szereti.',
    'orc-archer': 'Messziről lő, és a társai mögé húzódik. Közelharcban gyenge.',
    'barrowdead-shield': 'A Sírbuckák régi halottainak egyike, rozsdás pajzzsal. A buckamanó akarata mozgatja.',
    'barrowdead-2h': 'Kétkezes karddal járó sírhalott. Lassan emeli a pengét, de széles ívben vág.',
    'barrowdead-guard': 'Egy halom őre, talán egykor Cardolan harcosa. Ha egyszer legyőzöd, többé nem kel fel.',
    wight: 'Angmar Boszorkányura küldte a Sírbuckákra a gonosz szellemeket. Hideg hangja álmot és félelmet hoz; a fény és az ének megtöri.',
    boss: 'A legnagyobb halom ura. A sötétben várt, amíg valaki el nem jött érte.',
    rider: 'Egy a kilenc közül, aki a Megyében egy hobbit nyomát keresi. Szaglással követ és rettegést hoz, de a tűztől és Elbereth nevétől tart.',
    'rider-boss': 'A bakvári komp nyugati stégjén szimatoló fekete alak, lóháton és gyalog is. A víztől irtózik, a lámpások fényét kerüli; a tűz sebzi igazán.',
    troll: 'Éjjel járó kőbőrű óriás a Troll-vadonból. Ami a kezébe kerül, zsákba gyömöszöli; a térdhajlata a gyenge pontja, a hajnali nap kővé dermeszti.',
    'troll-tower': 'A toronyrom vén kőtrollja, nappal a pince sötétjében. Dühében a pince oszlopait is kitépi; a beeső napfény kővé dermeszti.',
    warg: 'Nem közönséges farkas: a Ködhegységen túlról jött, az orkok szövetségese. Falkában vadászik, és a prédát a szakadék pereme felé szorítja.',
    'warg-leader': 'A vargfalka nagyobb, öregebb vezére. Ha felemeli a fejét és üvölt, a falkája vadabbul mar.',
    'warg-grey-leader': 'A vargok hatalmas, ősz vezére a Völgyzugoly fölötti sziklaperemen. Holdas éjjel üvölt, és a falkájával ék alakban a szakadék felé tereli a prédát.',
    // --- W-51c begin
    'orc-scout': 'A portyázók előtt járó fürge ork, kürttel a nyakában. Ha megfújja, a környék minden orkja felriad: sebezd meg, mielőtt a szájához emeli.',
    'orc-shield': 'Fekete pajzs mögül harcol, és a csapat íjászát takarja. Ketten vállvetve rohannak: ilyenkor oldalra gurulj.',
    'orc-torch': 'Fáklyával üt, égő ágat hajít, és a fenyőket is lángra lobbantja. Éjjel a fáklyája messziről elárulja a csapatot.',
    'orc-chief': 'A troll-barlang előtti tábor ura. Kürtjére a sátrakból előjönnek a kisebbek; ha megsebzik, eldobja a pajzsát, és vadabbul támad.',
    // --- W-51c end
    // --- W-51d begin
    wolfrider: 'Ork a varg hátán: körbevágtat, és elhaladtában lándzsával szúr. Ugró vagy feltöltött ütéssel, dobással vagy tűzzel kiütheted a nyeregből; onnan a varg magában folytatja.',
    crebain: 'Fekete varjak csapata, délről küldött kémek: magasan köröznek, és károgva jelentik, ami alattuk mozog. Fa koronája alatt, füstben vagy a magas páfrányban lapulva nem látnak meg.',
    'hill-troll': 'A kőtroll kisebb, fürgébb rokona a Troll-vadon dombjairól, görcsös bunkóval. Az orkok néha láncon tartják; a napfény őt is kővé dermeszti.',
    // --- W-51d end
  }),
});

// W-59 (TERV-2b 5.1 / 5.2): the smith's rest-menu pages (src/ui/rest-smith.js) and the containers of loot II
export const SMITH_TEXT = Object.freeze({
  row: 'Kovács',
  rowValue: 'átitatás, páncél',
  title: 'Kovácsmunka',
  info: 'Átitatás +3-tól (egy fegyveren egy; a csere az anyagot elviszi). Páncél +3-ig bőrből és ínból.',
  matsLine: (list) => `Anyag: ${list}`,
  mats: Object.freeze({ smithIron: 'kovácsvas', orcIron: 'ork-vas', leather: 'bőr és ín', ancientWork: 'ősi kovácsmunka', westernShard: 'nyugathoni acélszilánk', tow: 'kóc', lampOil: 'lámpaolaj' }),
  infuseRow: 'Fegyver-átitatás',
  armourRow: 'Páncél-fejlesztés',
  craftRow: (hu) => `${hu} készítése`,
  infuseTitle: (hu) => `Átitatás: ${hu}`,
  none: '—',
  current: (hu) => `most: ${hu}`,
  done: (w, b) => `${w}: ${b}`,
  armourDone: (a, lv) => `${a}: +${lv}`,
  crafted: (hu) => `Elkészült: ${hu}`,
  cost: (list) => list,
  places: Object.freeze({ fire: 'bármely tűznél', 'TM-2': 'a Zöld Sárkánynál (vándor törp)', smithy: 'a völgyzugolyi kovácsnál' }),
  fx: Object.freeze({
    sharp: 'vágás / szúrás +10 %, Ügyesség +1 betű, Erő −1 betű',
    heavy: 'Erő +1 betű, egyensúly-sebzés +10 %, Ügyesség −1 betű',
    fire: '+40 tűz-sebzés, a fizikai rész −10 %',
    elven: 'vágás +10 %, orkon és vargon ×1,1',
    western: 'csak nyugathoni pengén: Ny× +0,2, penge-bűvölet +10 mp',
  }),
  reasons: Object.freeze({
    unknown: 'Ismeretlen.',
    noUpgrade: 'Ez nem itatható át.',
    level: 'Átitatás csak +3-tól.',
    westernesse: 'Csak nyugathoni pengén.',
    same: 'Már ezzel van átitatva.',
    smithy: 'Ehhez a völgyzugolyi kovács kell.',
    place: 'Ezt csak a Zöld Sárkánynál lehet (vándor törp).',
    fire: 'Csak tűznél.',
    material: 'Nincs elég anyag.',
    owned: 'Már megvan.',
    max: 'Elérte a legmagasabb szintet.',
  }),
});

// ================================================================================================== W-62 BEGIN
// W-62 ("Beépített tanítás", TODO-QUEUE 2026-11-23): the one-time contextual hints of the Shire (src/areas/shire/
// tutorial.js TUTORIAL + teach.js, the triggers), the "Tanulságok" handbook page of the rest menu (src/ui/
// rest-lessons.js) and the settings row (src/ui/settings.js). {cmd} = the glyph of the device in use; a line given as
// { pad, kbm } has its own wording per device (a pad button held vs. a key pressed). One line = one short sentence.
export const TEACH_TEXT = Object.freeze({
  tag: 'tanács',
  row: 'Tanulságok',
  rowValue: (n) => (n ? `${n} tanács` : 'még üres'),
  title: 'Tanulságok',
  info: (n, all) => `A már megjelent tanácsok, újraolvasva · ${n} / ${all}`,
  empty: 'Még nem jelent meg tanács.',
  toggle: 'Tanácsok a játékban',
  toggleHint: 'Az egyszeri tanács-sorok a képernyő tetején; kikapcsolva egy sem jelenik meg.',
  settingsRow: 'Tanácsok (súgók)',
  settingsHint: 'Egyszeri, helyzethez kötött súgók a játékban. A már látottak a pihenő „Tanulságok” lapján újraolvashatók.',
  titles: Object.freeze({
    move: 'Mozgás', interact: 'Felvétel, használat', hearth: 'A kandalló — a lámpás', crouch: 'Guggolás', hide: 'Rejtőzés',
    window: 'A konyhaablak', sneak: 'Osonás takarásban', lockOn: 'Célrögzítés', roll: 'Gurulás', attack: 'Ütések és pajzs',
    focus: 'Fókusz, erősített fogás', invoke: 'Fohászok', knife: 'Dobókés', decoy: 'Csali-kő', smoke: 'Füstölgő kóc',
    stealthArt: 'Lopakodó-fogás', backstab: 'Hátba szúrás', parry: 'Hárítás', faint: 'Ájulás, a tapasztalat-kupac',
    camp: 'Pihenő, tábor-fejlesztés', talents: 'Tehetségek', cooking: 'Tűz-főzés', rings: 'Gyűrűk',
    map: 'Térkép, felszerelés', smith: 'Kovács', chest: 'Csillogó láda', lessons: 'Tanulságok',
    // W-73
    bow: 'Az íj', arts: 'Harci fogások', hubSmith5: 'A +5-ös fegyver', hubRingSlot: 'A második gyűrű-hely',
    doubleShot: 'Kettős lövés', // W-74
  }),
  lines: Object.freeze({
    focus: 'Gyűlik a fókusz: {skill} vagy {invoke} nyomva tartva erősített változat (40, ill. 60 fókusz)',
    invoke: '{invoke} fohász (a kiválasztott) · {invokeNext} a következő — a töltet pihenéskor telik újra',
    knife: '{throwStone} dobókés a távoli ellenfélre · {throwNext} a dobható váltása',
    decoy: 'Járőr: csali-kőre váltva ({throwNext}) dobd ({throwStone}) a háta mögé — a zajhoz megy, te elosonsz',
    smoke: 'Füstölgő kóc: rá váltva ({throwNext}) dobd ({throwStone}) — a füst elvágja a látásukat',
    stealthArt: Object.freeze({
      pad: '{stealthArt} tartva: lopakodó-fogás (a tűznél, a „Lopakodás” sorban választod)',
      kbm: '{stealthArt} lopakodó-fogás (a tűznél, a „Lopakodás” sorban választod)',
    }),
    backstab: 'Alvó vagy gyanútlan ellenfél: guggolva ({crouch}) a háta mögé, és {light} — egy csapás elég',
    parry: '{skill} pajzzsal, a csapás pillanatában: hárítás — a megnyílt ellenfélbe {light} kritikus döfés',
    faint: 'Elájultál: a tapasztalatod egy része ott maradt, ahol elestél — a térképen ({map}) is jelölve',
    camp: 'A meggyújtott lámpásnál pihenve szintet lépsz, és a „Tábor” sorban fejleszted a pihenőt',
    talents: 'Tehetségpontod van: a tűznél, a „Tehetségek” lapon költheted el',
    cooking: 'Gyógyfüvet szedtél: a tűznél, a „Tűz-főzés” sorban főzhetsz belőle',
    rings: 'Gyűrűt találtál: a „Felszerelés” lapon húzhatod fel',
    map: Object.freeze({
      pad: '{map} röviden: térkép a fő cél jelölőjével · {equipment} tartva: felszerelés',
      kbm: '{map} térkép a fő cél jelölőjével · {equipment} felszerelés',
    }),
    smith: 'Kovácsanyagod van: a tűznél, a „Kovács” sorban átitathatod a fegyvert, erősítheted a páncélt',
    chest: 'Ami aranyosan csillog, az kinyitható: menj oda, és {interact}',
    lessons: 'A látott tanácsokat a tűznél, a „Tanulságok” lapon újraolvashatod',
    // W-73: the bow (W-17e), the combat arts (W-21d), the hub's smith +5 and Elrond's second ring slot (W-53)
    bow: '{weaponLeft} bal kéz: fáklya ↔ íj · {skill} tartva célzás, közben {light} lövés, {heavy} szegező lövés',
    arts: 'Harci fogásod van: a tűznél, a „Harci fogások” sorban teheted a fegyveredre',
    hubSmith5: 'A fegyvered +5-ös: tovább csak törp acéllal — a kovács addig átitat és a fogásaidat erősíti',
    hubRingSlot: 'Két gyűrű-helyed van: a „Felszerelés” lapon ({equipment}) a második gyűrűt is felhúzhatod',
    doubleShot: '{skill} tartva célzás, közben {heavy}: kettős lövés — két gyors nyíl, mindkét íjjal', // W-74
  }),
});
// ==================================================================================================== W-62 END

// ================================================================================================== W-71 BEGIN
// W-71 (the user: "csináljuk meg a mentés és betöltés stb. is"): the save export / import / restore page (src/ui/
// save-page.js — the title's „Mentések” row and the settings' last tab „Mentés”); the logic: src/core/save-transfer.js.
export const SAVE_IO_TEXT = Object.freeze({
  titleRow: 'Mentések',
  tab: 'Mentés',
  title: 'Mentések kezelése',
  sub: 'Másolat fájlba, betöltés fájlból, visszaállítás',
  export: 'Mentés exportálása',
  exportHint: 'Minden mentés (a Megye, a Sírbuckák helyei, a próbapályák) és a beállítások egy fájlba kerülnek, a böngésző letöltései közé.',
  exported: (name) => `Letöltve: ${name}`,
  exportFailed: 'A fájlt nem sikerült letölteni.',
  nothingToExport: 'Még nincs mentés, amit ki lehetne menteni.',
  import: 'Mentés betöltése fájlból',
  importHint: 'Egy korábban exportált fájl betöltése. A fájlválasztó ablak a böngészőé: ott egérrel vagy billentyűzettel válassz. Betöltés előtt a mostani állapot biztonsági másolatba kerül.',
  pickNeedsInput: 'A böngésző csak kattintásra vagy billentyűre nyitja meg a fájlválasztót: kattints erre a sorra, vagy nyomd meg az Enter billentyűt.',
  picking: 'Válaszd ki a fájlt a böngésző ablakában …',
  reading: 'A fájl ellenőrzése …',
  restore: 'Visszaállítás a betöltés előtti állapotra',
  restoreHint: 'A legutóbbi betöltés előtti állapotot hozza vissza (a mostani kerül a helyére, így ez is visszacsinálható).',
  noBackup: 'nincs',
  emptyState: 'üres állapot (még nem volt mentés)',
  backupAt: (d) => `másolat: ${d}`,
  confirmImport: 'Betöltöd ezt a mentést?',
  confirmRestore: 'Visszaállítod a korábbi állapotot?',
  fileFrom: (d) => `A fájl ideje: ${d}`,
  backupFrom: (d) => `A másolat ideje: ${d}`,
  willReplace: 'A mostani mentések helyére ezek kerülnek; a mostaniakat biztonsági másolatba teszem (a „Visszaállítás” sor hozza vissza).',
  willRestore: 'A mostani mentések helyére a másolatban lévők kerülnek; a mostaniak lesznek az új másolat.',
  loadYes: 'Igen, betöltés',
  restoreYes: 'Igen, visszaállítás',
  cancel: 'Mégse',
  padHint: 'Kontrollerrel: a d-paddal válassz sort, A — kiválasztás, B — mégse.',
  done: 'Kész. A játék újraindul a címképernyőre …',
  settings: 'Beállítások',
  slot: (n) => `Mentés ${n}`,
  sandbox: 'Homokozó',
  proto: 'próbapálya',
  trial: (name) => `próba (${name})`,
  bak: 'előző állapot',
  level: (n) => `${n}. szint`,
  prologue: (i, n) => `előjáték ${i} / ${n}`,
  prologueDone: 'előjáték kész',
  fires: (n) => `${n} tűz meggyújtva`,
  savedAt: (d) => `mentve ${d}`,
  playTime: (s) => (s >= 3600 ? `${Math.floor(s / 3600)} óra ${Math.floor((s % 3600) / 60)} perc` : `${Math.floor(s / 60)} perc`),
  older: (v) => `régebbi formátum (v${v}), betöltéskor frissül`,
  qaPage: 'Ezen a próbaoldalon a mentések kezelése nem a valódi mentéseken dolgozik.',
  errors: Object.freeze({
    empty: 'A fájl üres.',
    tooBig: 'A fájl túl nagy: ez nem a játék mentése.',
    notJson: 'Ez nem a játék mentésfájlja (nem olvasható).',
    notOurs: 'Ez a fájl nem a Nyugathon pengéje mentése.',
    newerFile: 'Ezt a fájlt a játék újabb változata készítette: előbb frissítsd a játékot (töltsd újra az oldalt).',
    newerSave: 'A fájlban a játék újabb változatának mentése van: előbb frissítsd a játékot.',
    unknownKey: 'A fájlban ismeretlen adat van, ezért nem töltöm be.',
    noSave: 'A fájlban nincs mentés.',
    badSave: 'A fájlban lévő mentés sérült.',
    badSettings: 'A fájlban lévő beállítások sérültek.',
    backupFailed: 'A biztonsági másolatot nem sikerült elkészíteni (kevés a tárhely?).',
    writeFailed: 'A mentést nem sikerült beírni (kevés a tárhely?); a korábbi állapot visszakerült.',
    noBackup: 'Nincs biztonsági másolat.',
    readFailed: 'A fájlt nem sikerült beolvasni.',
  }),
  unchanged: 'Semmi sem változott.',
});
// ==================================================================================================== W-71 END

// ================================================================================================= W-17e BEGIN
// W-17e (K-32): the ranger's short hunting bow — the HUD's bow slot, the notices, the bow's art (src/combat/bow.js,
// src/actors/hero-bow.js, src/ui/hud.js).
export const BOW_TEXT = Object.freeze({
  name: 'rövid vadászíj',
  art: 'szegező lövés',
  arrows: 'nyíl',
  fireArrows: 'kóc-nyíl',
  got: 'Rövid vadászíj! Bal kézbe: D-pad balra / 5',
  controls: 'Íj: LT / G tartva célzás · RB / bal klikk lövés · RT / jobb klikk szegező lövés',
  gotRecipe: 'Új recept: kóc-nyíl (kóc + 3 nyíl → 3 tüzes nyíl)',
  hand: Object.freeze({ bow: 'Bal kéz: rövid vadászíj', torch: 'Bal kéz: fáklya', shield: 'Bal kéz: pajzs', empty: 'Bal kéz: üres', prefix: 'Bal kéz: ' }), // (W-73: prefix + another bow's name)
  empty: 'Elfogyott a nyíl',
  fireOn: 'Kóc-nyíl (tüzes) a húron',
  fireOff: 'Sima nyíl a húron',
  noFire: 'Nincs kóc-nyíl',
  restock: (n) => `A tűznél nyilat faragtál: ${n} nyíl a tegezben.`,
  retrieved: (n) => `Visszaszedtél ${n} nyilat.`,
  triple: 'Három nyíl egy húron!',
  hint: 'célzás',
});
// =================================================================================================== W-17e END

// ================================================================================================= W-21d BEGIN
// W-21d (K-37): the weapon arts as items — "Harci fogások" (src/ui/rest-art-items.js, src/progression/art-items.js,
// src/data/art-items.js), the toast of a found item, the HUD's "+N".
export const ART_ITEM_TEXT = Object.freeze({
  row: 'Harci fogások',
  rowValue: (n) => (n ? `${n} fogás` : 'még egy sincs'),
  title: 'Harci fogások',
  info: 'Egy fogás a fegyver saját képessége helyére kerül (LT). Fejlesztés bármely tűznél, +3-ig.',
  none: 'Még nincs fogásod. Mini-főellenségektől, rejtekekből és a vándor törptől szerezhetsz.',
  upgradeRow: 'Fogások fejlesztése',
  upgradeTitle: 'Fogások fejlesztése',
  weaponTitle: (w) => `Fogás: ${w}`,
  held: 'kézben',
  own: (art) => `saját: ${art}`,
  ownRow: 'A fegyver saját képessége',
  on: 'rajta',
  onOther: (w) => `most: ${w}`,
  grip: Object.freeze({ one: 'egy kézben', two: 'két kézben' }),
  rarity: Object.freeze({ common: 'közönséges', rare: 'ritka', legendary: 'legendás' }),
  name: (art, rarity, plus) => `${art}${rarity !== 'common' ? ` · ${({ rare: 'ritka', legendary: 'legendás' })[rarity]}` : ''} +${plus}`,
  fx: (mulPct, cdS) => (mulPct || cdS ? `sebzés +${mulPct} %${cdS > 0 ? `, újratöltés −${String(cdS).replace('.', ',')} mp` : ''}` : 'alap erő (még fejletlen)'),
  next: (now, next) => `most: ${now} → következő: ${next}`,
  top: 'legfelső szint',
  // the weapon's own art (what the item replaces) per class
  base: Object.freeze({ sword: 'kósza-döfés; két kézben kósza-állás', dagger: 'oldallépő szúrás', greatsword: 'térdre csapás', staff: 'botsöprés' }),
  attached: (item, w) => `${item} → ${w}`,
  detached: (w) => `${w}: a saját képessége.`,
  upgraded: (item, n) => `${item}: +${n}`,
  found: (hu) => `Új harci fogás: ${hu}. (Tűznél: Harci fogások)`,
  // where each item comes from (the description line)
  from: Object.freeze({
    'tch-keep-away': 'A hajcsár-gazda vasvillás fogása. Kard két kézben, vándorbot.',
    'tch-keep-away-l': 'A szürke varg-vezér ellen tanult fogás. Kard két kézben, vándorbot.',
    'tch-pack-sweep': 'A vándor törp „fejszeforgatás-fogása”. Kard két kézben, kétkezes kard.',
    'tch-pack-sweep-r': 'A fehér falkavezér ellen tanult fogás. Kard két kézben, kétkezes kard.',
    'tch-pack-sweep-l': 'Az ork-főnök táborából. Kard két kézben, kétkezes kard.',
    'tch-knife-fan': 'Kósza-rovás egy erdőszéli láda fedelén. Csak tőrrel.',
    'tch-knife-fan-r': 'Kósza-rovás a toronyrom falánál. Csak tőrrel.',
  }),
  reasons: Object.freeze({
    unknown: 'Ismeretlen.',
    notOwned: 'Nincs meg.',
    weapon: 'Nincs ilyen fegyvered.',
    fit: 'Ez a fogás nem illik erre a fegyverre.',
    campaign: 'Csak a Megye-kampányban.',
    owned: 'Már megvan.',
    max: 'Elérte a +3-at.',
    fire: 'Csak tűznél.',
    place: 'Itt nem lehet.',
    material: 'Nincs elég anyag.',
  }),
});
// =================================================================================================== W-21d END

// ================================================================================================== W-74 BEGIN
// W-74 (TERV-2b 3.3 #14 artDoubleShot, TAN-11 Völgyzugoly): the double shot — the elf master's lesson in the practice
// yard (src/areas/rivendell/npcs.js), the bow art's choice (the yard and src/ui/rest-bow-art.js), the hub's hint
// (src/areas/rivendell/area.js), the lore card. {cmd} = the glyph of the device in use.
export const DOUBLE_SHOT_TEXT = Object.freeze({
  name: 'kettős lövés',
  lesson: 'Kettős lövés',
  lessonSub: 'A tünde-mester íjász-leckéje',
  lessonValue: (cost) => `tanulás · ${cost} tanulság`,
  levelValue: (from, to, cost) => `${from} → ${to} · ${cost} tanulság`,
  top: 'III · a mester mindent megmutatott',
  levels: Object.freeze(['', 'I', 'II', 'III']),
  learnt: 'Megtanultad a kettős lövést. Célzás közben (LT / G) RT / jobb klikk: két gyors nyíl.',
  raised: (lv) => `Kettős lövés: ${lv}. szint`,
  artRow: 'Íj-képesség',
  artTitle: 'Íj-képesség',
  artSub: 'Célzás közben ezt indítja a második gomb — mindkét íjjal',
  artInfo: 'Szegező lövés: a cél a helyén marad · Kettős lövés: két gyors nyíl',
  chosen: (name) => `Íj-képesség: ${name}`,
  on: 'ez van kiválasztva',
  desc: Object.freeze({
    artPinShot: 'Teli húzásból lő, a cél egy ideig nem mozdul (ember, ork, farkas).',
    artDoubleShot: 'Két gyors nyíl egymás után (II: három); a III. szinten a második kóc-nyíl, ha van.',
  }),
  steps: Object.freeze([
    'I: két gyors nyíl, 18 állóképesség, 4 mp újratöltés',
    'II: három nyíl',
    'III: a második nyíl tüzes, ha van kóc-nyíl',
  ]),
  swarm: 'Rajzás: a gombot nyomva tartva, 40 fókuszért öt nyíl két másodperc alatt, járás közben is.',
  reasons: Object.freeze({
    trial: 'Előbb a hárítás-gyakorlat: három jó hárítás a mester előtt.',
    noBow: 'Íj kell hozzá — a vadászíj vagy a tünde rövid íj.',
    lore: 'Nincs elég tanulság.',
    max: 'A mester mindent megmutatott.',
    campaign: 'Ez csak a kampányban megy.',
    unlearnt: 'A kettős lövést a völgyzugolyi tünde-mester tanítja.',
    unknown: '',
  }),
  // the hint (the hub's W-62 line; the catalogue row of src/areas/shire/tutorial.js waits for the Shire's QA owner)
  hintTitle: 'Kettős lövés',
  hint: '{skill} tartva célzás, közben {heavy}: kettős lövés — két gyors nyíl, mindkét íjjal',
  // the lore card of the lesson (≤ 3 lines; the master's words in prose, no quotation)
  loreTitle: 'Kettős lövés',
  lore: Object.freeze([
    'A völgyzugolyi íjászok nem várják ki a teli húzást: a második nyíl már a húron van, mire az első célba ér.',
    'A mester szerint a kósza íja nem a vadászé, hanem az őrszemé, aki egyedül áll a sötétben sokak ellen.',
    'A lecke mindkét íjadra áll; a tűznél vagy itt, az udvaron választod, melyik fogás induljon a második gombra.',
  ]),
});
// =================================================================================================== W-74 END
