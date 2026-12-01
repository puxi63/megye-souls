// W-42: the Shire's population (TERV-2 3.6 the ME-* placement table + its population check; TERV-2b 4.4 the elite
// modifiers, 4.5 the team compositions, 4.7 the density per zone: ~81 by day / ~100 by night) and the director that
// spawns the groups of the zones that exist. Plain JS (no three, no DOM): the node QA imports it as it is.
//
//   DATA   ZONES (the 3.3 zones: built or not yet — W-40d / e / f switch theirs on with one flag), TEAMS (4.5),
//          ELITES (4.4), DENSITY (4.7), GROUPS (every group of every zone, day and night: the members, the place, the
//          behaviour, WHO spawns it — `owner`), NAMED (the 3.6 ids → their group), SCRIPTED (the Rider scenes + the boss)
//   CHECK  countPopulation(time) · populationTable() (the 4.7 rows: the data's N vs the table's) · namedCheck() (3.6)
//   RUN    createPopulation(ctx, o): the groups whose owner is 'pop' in the built zones are spawned around the hero
//          (within ACT.spawnR of their anchor, despawned beyond ACT.despawnR when no member is engaged), by the
//          time of day (the night groups at night); the members killed stay dead until the next rest / faint (a
//          cycle); the oath effects (W-58: E-3 density +40 %, E-6 one more per team, elite chance × 2); the elite
//          modifiers on every Shire enemy of a known group (whoever spawned it: the prologue, Bywater, the Green
//          Hill module or the director); the Vezér aura, the drops (loot.js) and the elite xp at a kill.
//
// The owners: 'prologue' (Éj I, the mill — prologue.js), 'bywater' (M06 — bywater.js), 'greenhill' (M07 the Rider,
// MO6 — greenhill.js), 'woodyend' (MO3's white pack — woodyend.js), 'stock' (the toll bridge's band — stock.js, W-40e),
// 'farm' (Maggot's dogs — farm.js, W-40e), 'pop' (this director). A zone with `built: false` spawns nothing; its data is complete so a
// later area only flips the flag (and the owner, if its own module takes a group over).
//
// W-65: the density ×2–3 (DENSITY; W-42's table kept as DENSITY_W42) with NEW groups only (W65_GROUPS: new ids, the
// W-42 groups untouched), and the prologue route's groups (`phase: 'prologue'`: Éj I after the pack, the stages
// outside → bridge; 'caught' puts them back). The reach 100 / 145 m (was 115 / 165).
//
// SAVE (additive, no version bump): state.world.shire.pop = { v, cycle, fragments, elites } (newPopRecord): the rest
// cycle (it seeds the elite rolls), the EM-3 lore fragments owed to W-59, the elite kills by modifier.
import { GATES } from '../../data/gates.js';

// --------------------------------------------------------------------------------------------------- the zones
/**
 * The Shire's zones (TERV-2 3.3; map metres, x east / y north): a rectangle, the power gate (data/gates.js), and
 * whether the zone EXISTS on the page now (its terrain and props are baked: W-40a–W-40c). W-40d / W-40e / W-40f set
 * `built: true` for theirs — nothing else changes.
 */
const Z = (id, hu, rect, built, gate) => Object.freeze({ id, hu, rect: Object.freeze(rect), built, gate });
export const ZONES = Object.freeze({
  M01: Z('M01', 'Zsákos-vég belseje', [128, 615, 160, 635], true, 'k0'),
  M02: Z('M02', 'Kert és a Domb háta', [110, 595, 175, 660], true, 'k0'),
  M03: Z('M03', 'Hobbitfalva — a Domb alja', [150, 548, 260, 625], true, 'k1'),
  M04: Z('M04', 'A Víz és a malom', [160, 490, 300, 548], true, 'k1'),
  M05: Z('M05', 'Vízpart', [340, 420, 480, 500], true, 'k2'),
  M06: Z('M06', 'Keleti Út és a földek', [480, 340, 720, 460], true, 'k2'),
  MO6: Z('MO6', 'Hajcsár-tábor', [530, 145, 590, 195], true, 'k2p'),
  M07: Z('M07', 'Zöld-dombvidék', [520, 128, 832, 330], true, 'k3'),
  M08: Z('M08', 'Erdővég', [760, 120, 1060, 400], true, 'k4'), // W-40d
  MO3: Z('MO3', 'Erdővég mélye', [930, 70, 1040, 170], true, 'k4p'), // W-40d
  // W-40e: built; the rectangles follow the W-40e geography (stock-data.js ZONE_RECTS: M09 west of the brook, M10 east)
  M09: Z('M09', 'Tuskó-út és Tuskó', [840, 400, 1092, 640], true, 'k5'),
  M10: Z('M10', 'Mocsárvidék', [1092, 430, 1176, 640], true, 'k5'),
  M11: Z('M11', 'Zsizsik gazda tanyája', [1028, 382, 1104, 432], true, 'k6'),
  // W-40f: built; the rectangles follow the W-40f geography (causeway-data.js ZONE_RECTS: M12 the farm track + the
  // causeway strip, MO5 the reedy bank to the river, M13 W-43a's arena, M14 the river at the ferry + the eastern landing)
  M12: Z('M12', 'A töltés', [1101, 380, 1186, 640], true, 'k6'),
  MO5: Z('MO5', 'Borbuggyan-part', [1184, 384, 1221, 640], true, 'k6'),
  M13: Z('M13', 'Bakvári komp', [1136, 338, 1222, 381], true, 'boss'),
  M14: Z('M14', 'A Borbuggyan és a keleti stég', [1222, 330, 1344, 392], true, 'boss'),
});
/** The zones in the order of TERV-2b 4.7's table. */
export const ZONE_ORDER = Object.freeze(['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'MO6', 'M07', 'M08', 'MO3', 'M09', 'M10', 'M11', 'M12', 'MO5']);
export const zoneBuilt = (id) => !!ZONES[id]?.built;
/** The zone a map point is in (the smaller rectangle wins where they overlap: MO6 inside M07). */
export function zoneAt(x, y) {
  let best = null;
  let area = Infinity;
  for (const z of Object.values(ZONES)) {
    const [x0, y0, x1, y1] = z.rect;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const a = (x1 - x0) * (y1 - y0);
    if (a < area) {
      area = a;
      best = z.id;
    }
  }
  return best;
}

// --------------------------------------------------------------------------------------------------- the types
/** The enemy type ids (src/data/enemies/<id>.js) by the TERV words. */
export const T = Object.freeze({
  knife: 'drover-knife', club: 'drover-club', spear: 'drover-spear', maul: 'drover-maul', archer: 'drover-archer', fork: 'drover-fork',
  torch: 'drover-torch', lasso: 'drover-lasso', hound: 'hound', spy: 'spy', tollman: 'tollman', boss: 'drover-boss',
  wolf: 'wolf', wolfLeader: 'wolf-leader', wolfWhite: 'wolf-white', wolfWhiteLeader: 'wolf-white-leader', dog: 'farmdog', rider: 'rider',
});
/** The 3.6 population-check families of a type. */
export function familyOf(type) {
  if (/^drover-/.test(type) && type !== 'drover-boss') return 'drover';
  if (type === 'spy') return 'spy';
  if (type === 'hound') return 'hound';
  if (type === 'tollman' || type === 'drover-boss' || type === 'wolf-white-leader') return 'mini';
  if (/^wolf/.test(type)) return 'wolf';
  if (type === 'farmdog') return 'dog';
  if (type === 'rider') return 'rider';
  return 'other';
}
/** TERV-2b 4.4 "Kinek": the elite kinds of a type (a mini-boss, the Rider and the dogs never). */
function eliteKinds(type) {
  if (type === 'drover-maul') return ['human', 'heavy'];
  if (/^drover-/.test(type) && type !== 'drover-boss') return ['human'];
  if (type === 'spy') return ['human'];
  if (type === 'hound') return ['hound'];
  if (type === 'wolf' || type === 'wolf-leader') return ['wolf'];
  return []; // tollman, drover-boss, wolf-white(-leader) (already elite / mini), farmdog (not lethal), rider
}

// --------------------------------------------------------------------------------------------------- 4.5 teams
/** TERV-2b 4.5 (the Shire's teams; the V-teams are W-50+'s). day / night: the member types. */
const TM = (id, hu, day, night, where) => Object.freeze({ id, hu, day: Object.freeze(day), night: Object.freeze(night ?? day), where });
export const TEAMS = Object.freeze({
  'P-H1': TM('P-H1', 'malom-rakodók', [T.knife, T.knife, T.club], [T.knife, T.knife, T.club, T.hound], 'M04'),
  'P-H2': TM('P-H2', 'szekér-csapda', [T.knife, T.club, T.lasso], null, 'M06 (nappal)'),
  'P-H3': TM('P-H3', 'hajcsár-tábor', [T.spear, T.maul, T.archer, T.fork, T.torch, T.hound, T.hound], null, 'MO6'),
  'P-H4': TM('P-H4', 'vámosok', [T.tollman, T.club, T.club, T.archer, T.archer, T.archer], null, 'M09'),
  'P-H5': TM('P-H5', 'mocsári szekér', [T.knife, T.knife, T.fork, T.torch, T.hound], null, 'M10'),
  'P-H6': TM('P-H6', 'kém és kísérete', [T.spy, T.hound, T.hound], null, 'M07, M12'),
  // "bunkós + íjász + (éjjel) lámpás vasvillás"
  'P-H7': TM('P-H7', 'járőr', [T.club, T.archer], [T.club, T.archer, T.fork], 'M03, M07 utak'),
  'P-W1': TM('P-W1', 'farkasfalka', [T.wolfLeader, T.wolf, T.wolf], null, 'M08, M10, V02'),
  'P-W2': TM('P-W2', 'nagy éjjeli falka', [T.wolfLeader, T.wolf, T.wolf, T.wolf, T.wolf], null, 'M10, MO5, V02 (éjjel)'),
  'P-W3': TM('P-W3', 'fehér falka', [T.wolfWhite, T.wolfWhite, T.wolf, T.wolf], null, 'MO3 (éjjel)'),
  // not a 4.5 row: the farm's dogs (3.6 ME-D1…D3, Ú-1) and the lone animals / small fills of the 4.7 counts
  DOGS: TM('DOGS', 'Zsizsik gazda kutyái', [T.dog, T.dog, T.dog], null, 'M11'),
  SOLO: TM('SOLO', 'magányos', [], null, '—'),
});

// --------------------------------------------------------------------------------------------------- 4.4 elites
/** TERV-2b 4.4: the elite modifiers (one per team at most; from the K2 gate; never a mini-boss). */
export const ELITES = Object.freeze({
  'EM-1': Object.freeze({ id: 'EM-1', hu: 'Edzett', kinds: Object.freeze(['human', 'hound', 'wolf', 'heavy']), hpMul: 1.5, poise: 20, xpMul: 2.5, loot: 'material' }),
  'EM-2': Object.freeze({ id: 'EM-2', hu: 'Vezér', kinds: Object.freeze(['human']), auraR: 8, auraMul: 1.15, falterFrames: 180, xpMul: 2.5, loot: 'treasure' }),
  'EM-3': Object.freeze({ id: 'EM-3', hu: 'Éber', kinds: Object.freeze(['human', 'wolf']), senseMul: 1.4, xpMul: 2, loot: 'fragment' }),
  'EM-4': Object.freeze({ id: 'EM-4', hu: 'Fürge', kinds: Object.freeze(['wolf', 'hound']), speedMul: 1.2, xpMul: 2, loot: null }),
  'EM-5': Object.freeze({ id: 'EM-5', hu: 'Tüzes', kinds: Object.freeze(['human']), fire: 20, xpMul: 2, loot: 'tow' }),
  'EM-6': Object.freeze({ id: 'EM-6', hu: 'Szívós', kinds: Object.freeze(['heavy']), stanceMul: 1.4, xpMul: 2.5, loot: 'ancient' }),
});
/** "Elit-esély [B]: K2–K3 5 %, K4–K6 10 %, V 15 % csapatonként; E-6 eskü ×2." (K0 / K1: none.) */
export const ELITE_CHANCE = Object.freeze({ k0: 0, k1: 0, k2: 0.05, k2p: 0.05, k3: 0.05, k4: 0.1, k4p: 0.1, k5: 0.1, k6: 0.1, boss: 0 });
/** The elite kinds a type may take (the modifier ids). */
export function elitesFor(type) {
  const k = eliteKinds(type);
  return Object.values(ELITES).filter((m) => m.kinds.some((x) => k.includes(x))).map((m) => m.id);
}

// --------------------------------------------------------------------------------------------------- 4.7 density
/** TERV-2b 4.7: n / N by day and by night (null: the zone has no population at that time — "—"). */
const DN = (dn, dN, nn, nN, teams) => Object.freeze({ day: dN == null ? null : Object.freeze({ n: dn, N: dN }), night: nN == null ? null : Object.freeze({ n: nn, N: nN }), teams });
/**
 * W-65 (the user: "felfedeztem ennyi de semmi enemy. Legyen sokkal több"): the density raised ×2–3 in the built zones
 * (M02–M11; M01 stays empty — Bag End's inside is the Rider's scene; MO6 stays the boss's camp). n: the groups, N: the
 * members (the director's groups and the modules' own). The W-42 table (TERV-2b 4.7) is kept below as DENSITY_W42 (the
 * zones not built yet — M12, MO5 — keep their 4.7 rows). The prologue route (after the pack: the Hill's back, the
 * gardens, the lanes down to the mill — PROLOGUE_DENSITY) is counted apart: it is not a time of day but a story stage.
 */
export const DENSITY = Object.freeze({
  M01: DN(0, 0, 0, 0, 'Lovas-szkript (belül soha)'),
  M02: DN(1, 2, 1, 3, 'W-65: kém + kopó a Domb hátán → lámpás P-H7'),
  M03: DN(5, 13, 6, 14, 'P-H7 ×2, P-H6, P-H1 a B-soron, a gerendaházak → + P-H7 lámpással ×2, kém, P-H1 + kopó'),
  M04: DN(5, 14, 5, 14, 'P-H1, P-H7, P-H2, rakodók a déli földön → + alvó P-H2, lámpás P-H7, kém'),
  M05: DN(1, 2, 1, 3, 'W-65: P-H7 a nyugati úton (a hubtól 45 m)'),
  M06: DN(8, 22, 7, 18, 'P-H2, P-H7 ×2, kém, P-H1, P-H6 → + P-W1 ×2, alvó P-H1, lámpás P-H7'),
  MO6: DN(1, 9, 1, 9, 'P-H3 + Ú-10 (változatlan: a gazda arénája)'),
  M07: DN(10, 31, 10, 27, 'P-H7 ×4, P-H6 ×2, P-H2, P-H1 ×2, úti Lovas → P-W1 ×4, lámpás P-H7 ×2, P-H6, alvó P-H1, Lovas'),
  M08: DN(4, 15, 7, 20, 'P-W1 ×3, P-H6 → P-W2, P-W1 ×3, P-H6, farkaspár, magányos'),
  MO3: DN(null, null, 5, 14, 'P-W3 + Ú-12b, P-W1 ×2, farkaspár, magányos (csak éjjel)'),
  M09: DN(7, 22, 5, 14, 'P-H4, P-H7 ×2, P-H1, P-H6, P-H2, kopó → + alvó P-H1, P-W1, lámpás P-H7'),
  M10: DN(7, 19, 6, 22, 'P-H5, P-H7 ×2, P-H1, P-H2, kém ×2 → + P-W1 ×2, P-W2, lámpás P-H7, P-H2'),
  M11: DN(3, 8, 4, 11, 'kutyák (Ú-1), P-H6 az erdőszélen, P-H7 a dűlőn → + kopó ×2, lámpás P-H7, P-W1'),
  // W-40f (the W-65 open item): M12 / MO5 built with ×2–3 (the W-65 rules: new groups only, ≥ 24 m apart, beasts ≥ 8 m
  // from the water — the river's ribbon x ≥ 1219)
  M12: DN(6, 12, 8, 19, 'P-H6, P-H7 a dűlőn, P-H7 + P-H1 a töltés északi végén, kém → P-W1 ×2, ME-W2, P-H6, lámpás P-H7 + kopó, kém, kopópár, lovas Lovas'),
  MO5: DN(1, 3, 5, 15, 'P-H6 a nádasban (nappal) → P-W2, P-W1 ×2, farkaspár ×2'),
});
/** W-65: the prologue route's groups (Éj I after the pack — stages outside → bridge): members per zone. */
export const PROLOGUE_DENSITY = Object.freeze({ M02: 1, M03: 7 });
/** The stages in which the prologue route's groups are up (data.js STAGES: after the window, before the dawn). */
export const PROLOGUE_STAGES = Object.freeze(['outside', 'gaffer', 'mill', 'bridge']);
/** TERV-2b 4.7 as W-42 had it (the "before" of W-65's table; the QA's before / after). */
export const DENSITY_W42 = Object.freeze({
  M01: DN(0, 0, 0, 0, 'Lovas-szkript'), M02: DN(0, 0, 0, 0, 'Lovas-szkript'),
  M03: DN(3, 6, 4, 7, 'P-H7, kém → P-H7 lámpással'),
  M04: DN(4, 6, 5, 7, 'P-H1 (+kopó éjjel)'),
  M05: DN(0, 0, 0, 0, 'hub'),
  M06: DN(5, 10, 4, 8, 'P-H2, P-H7 → P-W1 a földeken'),
  MO6: DN(7, 9, 7, 9, 'P-H3 + Ú-10 (éjjel alszanak)'),
  M07: DN(5, 14, 6, 12, 'P-H7 ×2, P-H6, úti Lovas → P-W1, Lovas'),
  M08: DN(3, 6, 5, 9, 'P-W1 → P-W2'),
  MO3: DN(null, null, 6, 9, 'P-W3 + Ú-12b (csak éjjel)'),
  M09: DN(6, 10, 3, 5, 'P-H4, P-H7'),
  M10: DN(5, 12, 6, 13, 'P-H5, P-H7 → P-W2, Ú-12'),
  M11: DN(3, 3, 5, 5, 'kutyák (Ú-1) → + kopó ×2'),
  M12: DN(3, 5, 5, 9, 'P-H6 → P-W1, lovas Lovas'),
  MO5: DN(null, null, 5, 7, 'P-W2'),
});
/** The 4.7 totals of W-42 ("Megye összesen ~81 / ~100"). */
export const DENSITY_TOTAL_W42 = Object.freeze({ day: 81, night: 100 });
/** W-65: the totals of DENSITY (W-40f: every zone built). */
export const DENSITY_TOTAL = Object.freeze({
  day: Object.values(DENSITY).reduce((a, r) => a + (r.day ? r.day.N : 0), 0),
  night: Object.values(DENSITY).reduce((a, r) => a + (r.night ? r.night.N : 0), 0),
});

// --------------------------------------------------------------------------------------------------- the groups
// A group: { id, team, zone, time 'day' | 'night', owner, at [x, y] (the anchor, map m), yaw (deg, map heading),
//   members [{ id, type, at?, yaw? }], mode 'patrol' | 'guard' | 'passive' | 'sleep' | 'script', patrol [[x, y] …],
//   camp { x, y } (sleep), extras (E-3 / E-6 may add members), note }. A member id of TERV-2 3.6 is kept (ME-01 …);
//   the others are this table's own (ME-xx.n). Members without `at` stand round the anchor.
// [értelmezés] everywhere the 4.7 N is larger than the 4.5 teams listed for the zone: the fills are noted per group.
const M = (id, type, at = null, yaw = null) => Object.freeze({ id, type, at: at ? Object.freeze(at) : null, yaw });
const GR = (o) => Object.freeze({ mode: 'guard', yaw: 0, patrol: null, camp: null, extras: true, note: '', ...o, at: Object.freeze(o.at), members: Object.freeze(o.members), patrol: o.patrol ? Object.freeze(o.patrol.map((p) => Object.freeze(p))) : null });

export const GROUPS = Object.freeze([
  // ---------------------------------------------------------------- M03 Hobbiton (after the prologue; Éj I is the script)
  GR({ id: 'M03-d1', team: 'P-H7', zone: 'M03', time: 'day', owner: 'pop', at: [200, 592], yaw: 90, mode: 'patrol', patrol: [[200, 592], [232, 592], [234, 612], [202, 612]],
    members: [M('M03-d1.1', T.club), M('M03-d1.2', T.archer), M('M03-d1.3', T.hound)], note: 'a W-40b járőr-kopója [értelmezés]' }),
  GR({ id: 'M03-d2', team: 'P-H6', zone: 'M03', time: 'day', owner: 'pop', at: [244, 580], yaw: 300, mode: 'guard',
    members: [M('M03-d2.1', T.spy), M('M03-d2.2', T.hound, [247, 582]), M('M03-d2.3', T.hound, [241, 577])], note: '„kém” kísérettel (P-H6) [értelmezés]' }),
  GR({ id: 'M03-n1', team: 'P-H7', zone: 'M03', time: 'night', owner: 'pop', at: [200, 592], yaw: 90, mode: 'patrol', patrol: [[200, 592], [232, 592], [234, 612], [202, 612]],
    members: [M('M03-n1.1', T.club), M('M03-n1.2', T.archer), M('M03-n1.3', T.fork)], note: 'lámpással' }),
  GR({ id: 'M03-n2', team: 'P-H7', zone: 'M03', time: 'night', owner: 'pop', at: [196, 572], yaw: 180, mode: 'patrol', patrol: [[196, 572], [198, 552], [214, 560], [200, 578]],
    members: [M('M03-n2.1', T.club), M('M03-n2.2', T.archer), M('M03-n2.3', T.fork)], note: 'lámpással, a malom felé' }),
  GR({ id: 'M03-n3', team: 'SOLO', zone: 'M03', time: 'night', owner: 'pop', at: [208, 620], yaw: 200, mode: 'guard', extras: false,
    members: [M('M03-n3.1', T.hound)], note: '„éjjel kutyaugatás” — egy ébren lévő kopó [értelmezés]' }),
  // ---------------------------------------------------------------- M04 the mill (P-H1 after Éj I: 3.6 "Éj I (után mindig)")
  GR({ id: 'M04-d1', team: 'P-H1', zone: 'M04', time: 'day', owner: 'pop', at: [191, 535], yaw: 80, mode: 'guard',
    members: [M('ME-01', T.knife, [188.6, 533.2], 80), M('ME-02', T.knife, [193.6, 536.2], 250), M('ME-02c', T.club, [190.4, 538.4], 160)] }),
  GR({ id: 'M04-d2', team: 'P-H7', zone: 'M04', time: 'day', owner: 'pop', at: [215, 500], yaw: 110, mode: 'patrol', patrol: [[215, 500], [260, 484], [310, 466], [260, 486]],
    members: [M('M04-d2.1', T.club), M('M04-d2.2', T.archer), M('M04-d2.3', T.hound)], note: 'a híd és Vízpart közti úton' }),
  GR({ id: 'M04-n1', team: 'P-H1', zone: 'M04', time: 'night', owner: 'pop', at: [191, 535], yaw: 80, mode: 'guard',
    members: [M('ME-01', T.knife, [188.6, 533.2], 80), M('ME-02', T.knife, [193.6, 536.2], 250), M('ME-02c', T.club, [190.4, 538.4], 160), M('ME-01h', T.hound, [196.2, 530.4], 250)] }),
  GR({ id: 'M04-n2', team: 'P-H7', zone: 'M04', time: 'night', owner: 'pop', at: [215, 500], yaw: 110, mode: 'patrol', patrol: [[215, 500], [260, 484], [310, 466], [260, 486]],
    members: [M('M04-n2.1', T.club), M('M04-n2.2', T.archer), M('M04-n2.3', T.fork)], note: 'lámpással' }),
  // ---------------------------------------------------------------- M06 (bywater.js owns the W-40b bands)
  GR({ id: 'M06-trap', team: 'P-H2', zone: 'M06', time: 'day', owner: 'bywater', at: [560, 398], mode: 'script', extras: false,
    members: [M('ME-03', T.knife), M('ME-04', T.club), M('ME-04b', T.lasso)], note: 'szekér-csapda (passzív a 4 m-ig)' }),
  GR({ id: 'M06-patrol', team: 'P-H7', zone: 'M06', time: 'day', owner: 'bywater', at: [512, 412], mode: 'patrol',
    members: [M('ME-P1', T.club), M('ME-P2', T.archer), M('ME-PH', T.hound)], note: 'W-40b, kopóval [értelmezés]' }),
  GR({ id: 'M06-spy', team: 'SOLO', zone: 'M06', time: 'day', owner: 'bywater', at: [546, 382], extras: false, members: [M('ME-S1', T.spy)] }),
  GR({ id: 'M06-d4', team: 'P-H7', zone: 'M06', time: 'day', owner: 'pop', at: [610, 425], yaw: 90, mode: 'patrol', patrol: [[610, 425], [650, 418], [680, 428], [640, 440]],
    members: [M('M06-d4.1', T.club), M('M06-d4.2', T.archer), M('M06-d4.3', T.hound)], note: 'második járőr a földeken (4.7 N 10) [értelmezés]' }),
  GR({ id: 'M06-camp', team: 'P-H2', zone: 'M06', time: 'night', owner: 'bywater', at: [557.5, 386.5], mode: 'sleep', extras: false,
    members: [M('ME-03', T.knife), M('ME-04', T.club), M('ME-04b', T.lasso)], note: 'alszanak a tűznél' }),
  GR({ id: 'M06-wolves', team: 'P-W1', zone: 'M06', time: 'night', owner: 'bywater', at: [612, 360], mode: 'guard',
    members: [M('ME-W0', T.wolfLeader), M('ME-W0b', T.wolf), M('ME-W0c', T.wolf)] }),
  GR({ id: 'M06-n3', team: 'SOLO', zone: 'M06', time: 'night', owner: 'pop', at: [660, 393], yaw: 90, mode: 'patrol', patrol: [[660, 393], [700, 384], [660, 393], [630, 396]], extras: false,
    members: [M('M06-n3.1', T.hound), M('M06-n3.2', T.hound)], note: 'két kóbor kopó az Úton, 70 m-re az alvóktól (4.7 N 8) [értelmezés]' }),
  // ---------------------------------------------------------------- MO6 the drovers' camp (greenhill.js: the crew, the boss)
  GR({ id: 'MO6-d', team: 'P-H3', zone: 'MO6', time: 'day', owner: 'greenhill', at: [560, 170], mode: 'guard', extras: false,
    members: [M('ME-05', T.spear), M('ME-06', T.maul), M('ME-07', T.archer), M('ME-08', T.fork), M('ME-08b', T.torch), M('ME-08h', T.hound), M('U-10', T.boss), M('U-10a', T.knife), M('U-10b', T.archer)],
    note: 'P-H3 (egy kopó nappal) + Ú-10 + a síp két embere (késes + íjász, a szekerek mögött)' }),
  GR({ id: 'MO6-n', team: 'P-H3', zone: 'MO6', time: 'night', owner: 'greenhill', at: [560, 170], mode: 'sleep', extras: false,
    members: [M('ME-05', T.spear), M('ME-06', T.maul), M('ME-07', T.archer), M('ME-08', T.fork), M('ME-08b', T.torch), M('U-10a', T.knife), M('ME-08h', T.hound), M('ME-08i', T.hound), M('U-10', T.boss)],
    note: 'hat alvó, a két kopó és a gazda a tűznél „szundít” (passzív, a tábor riadójára kel) [értelmezés]' }),
  // ---------------------------------------------------------------- M07 the Green Hill Country
  GR({ id: 'M07-rider', team: 'SOLO', zone: 'M07', time: 'day', owner: 'greenhill', at: [640, 292], mode: 'script', extras: false, members: [M('ME-R2', T.rider)], note: 'úti Lovas (Ú-3), 2 körös járőr az L1-en' }),
  GR({ id: 'M07-d1', team: 'P-H7', zone: 'M07', time: 'day', owner: 'pop', at: [604, 292], yaw: 90, mode: 'patrol', patrol: [[604, 292], [646, 292], [651, 268], [646, 292]],
    members: [M('M07-d1.1', T.club), M('M07-d1.2', T.archer), M('M07-d1.3', T.hound)], note: 'az L1 nyugati szakaszán' }),
  GR({ id: 'M07-d2', team: 'P-H7', zone: 'M07', time: 'day', owner: 'pop', at: [704, 198], yaw: 270, mode: 'patrol', patrol: [[704, 198], [660, 186], [604, 180], [660, 186]],
    members: [M('M07-d2.1', T.club), M('M07-d2.2', T.archer), M('M07-d2.3', T.hound)], note: 'az L3-on, a tábor felé' }),
  GR({ id: 'M07-d3', team: 'P-H6', zone: 'M07', time: 'day', owner: 'pop', at: [640, 352], yaw: 0, mode: 'patrol', patrol: [[640, 352], [640, 328], [672, 323], [640, 328]],
    members: [M('M07-d3.1', T.spy), M('M07-d3.2', T.hound), M('M07-d3.3', T.hound)], note: 'a kém az L4 legelő-útján (menekülése a táborok felé)' }),
  GR({ id: 'M07-d4', team: 'P-H2', zone: 'M07', time: 'day', owner: 'pop', at: [746, 241], yaw: 270, mode: 'guard',
    members: [M('M07-d4.1', T.knife, [744, 240.4]), M('M07-d4.2', T.club, [748, 239.6]), M('M07-d4.3', T.lasso, [751, 241]), M('M07-d4.4', T.torch, [741, 241.4])], plus: [T.torch], note: 'les az L1 keleti szakaszán, Erdővég felé: a szekér-csapda csapata + egy fáklyás (4.7 N 14) [értelmezés]' }),
  GR({ id: 'M07-nrider', team: 'SOLO', zone: 'M07', time: 'night', owner: 'greenhill', at: [640, 292], mode: 'script', extras: false, members: [M('ME-R2', T.rider)], note: 'a Lovas éjjel is járőrözik (szabad ciklus)' }),
  GR({ id: 'M07-n1', team: 'P-W1', zone: 'M07', time: 'night', owner: 'pop', at: [642, 226], yaw: 180, mode: 'guard', members: [M('M07-n1.1', T.wolfLeader), M('M07-n1.2', T.wolf), M('M07-n1.3', T.wolf)], note: 'az R1 dombháton' }),
  GR({ id: 'M07-n2', team: 'P-W1', zone: 'M07', time: 'night', owner: 'pop', at: [760, 292], yaw: 230, mode: 'guard', members: [M('M07-n2.1', T.wolfLeader), M('M07-n2.2', T.wolf), M('M07-n2.3', T.wolf)], note: 'az R3 dombháton' }),
  GR({ id: 'M07-n3', team: 'P-H7', zone: 'M07', time: 'night', owner: 'pop', at: [604, 292], yaw: 90, mode: 'patrol', patrol: [[604, 292], [646, 292], [651, 268], [646, 292]],
    members: [M('M07-n3.1', T.club), M('M07-n3.2', T.archer), M('M07-n3.3', T.fork)], note: 'lámpással' }),
  GR({ id: 'M07-n4', team: 'SOLO', zone: 'M07', time: 'night', owner: 'pop', at: [640, 352], yaw: 0, mode: 'patrol', patrol: [[640, 352], [640, 328], [672, 323], [640, 328]], extras: false,
    members: [M('M07-n4.1', T.hound), M('M07-n4.2', T.hound)], note: 'két kopó az L4-en [értelmezés]' }),
  // ---------------------------------------------------------------- M08 Woody End (W-40d)
  // (W-40d: the day packs moved off the forest edge path / Erdőlak into the woods — the dusk scene is at the edge)
  GR({ id: 'M08-d1', team: 'P-W1', zone: 'M08', time: 'day', owner: 'pop', at: [834, 176], yaw: 90, members: [M('M08-d1.1', T.wolfLeader), M('M08-d1.2', T.wolf), M('M08-d1.3', T.wolf)], note: 'erdőszéli falka' }),
  GR({ id: 'M08-d2', team: 'P-W1', zone: 'M08', time: 'day', owner: 'pop', at: [968, 268], yaw: 270, members: [M('M08-d2.1', T.wolfLeader), M('M08-d2.2', T.wolf), M('M08-d2.3', T.wolf)] }),
  GR({ id: 'M08-n1', team: 'P-W2', zone: 'M08', time: 'night', owner: 'pop', at: [820, 200], yaw: 90, members: [M('M08-n1.1', T.wolfLeader), M('M08-n1.2', T.wolf), M('M08-n1.3', T.wolf), M('M08-n1.4', T.wolf), M('M08-n1.5', T.wolf)] }),
  GR({ id: 'M08-n2', team: 'P-W1', zone: 'M08', time: 'night', owner: 'pop', at: [960, 320], yaw: 270, members: [M('M08-n2.1', T.wolfLeader), M('M08-n2.2', T.wolf), M('M08-n2.3', T.wolf)] }),
  GR({ id: 'M08-n3', team: 'SOLO', zone: 'M08', time: 'night', owner: 'pop', at: [900, 340], yaw: 180, extras: false, members: [M('M08-n3.1', T.wolf)], note: 'magányos felderítő farkas (4.7 N 9) [értelmezés]' }),
  // ---------------------------------------------------------------- MO3 the depths of Woody End (night only; Ú-12b W-41e)
  GR({ id: 'MO3-n1', team: 'P-W3', zone: 'MO3', time: 'night', owner: 'woodyend', at: [980, 120], yaw: 0, members: [M('MO3-n1.1', T.wolfWhite), M('MO3-n1.2', T.wolfWhite), M('MO3-n1.3', T.wolf), M('MO3-n1.4', T.wolf), M('U-12b', T.wolfWhiteLeader)], note: 'P-W3 + a fehér falkavezér (egyszeri, a rókalyuk-tisztás)' }),
  GR({ id: 'MO3-n2', team: 'P-W1', zone: 'MO3', time: 'night', owner: 'pop', at: [1010, 150], yaw: 200, members: [M('ME-W3', T.wolfLeader), M('ME-W3b', T.wolf), M('ME-W3c', T.wolf)], note: '3.6 ME-W3' }),
  GR({ id: 'MO3-n3', team: 'SOLO', zone: 'MO3', time: 'night', owner: 'pop', at: [955, 95], yaw: 90, extras: false, members: [M('MO3-n3.1', T.wolf)], note: 'a rókalyuk őrző farkasa (4.7 N 9) [értelmezés]' }),
  // ---------------------------------------------------------------- M09 Stock road and the toll bridge (Ú-11 W-41e)
  // (W-40e: the bridge band is stock.js's — the tollman on the deck, the archers on the far bank; anchors moved to the
  // W-40e geography: the bridge (1094, 542), the road (906, 397) → Stock (1058, 562), the dykes, the stuck cart)
  GR({ id: 'M09-d1', team: 'P-H4', zone: 'M09', time: 'day', owner: 'stock', at: [1094, 542], yaw: 45, mode: 'script', extras: false,
    members: [M('U-11', T.tollman), M('ME-09', T.club), M('ME-10', T.club), M('ME-11', T.archer), M('ME-11b', T.archer), M('ME-11c', T.archer)], note: 'a vámos, két bunkós, három íjász a túlparton (3.6 ME-09…ME-11)' }),
  GR({ id: 'M09-d2', team: 'P-H7', zone: 'M09', time: 'day', owner: 'pop', at: [930, 420], yaw: 45, mode: 'patrol', patrol: [[930, 420], [980, 470], [1024, 515], [980, 470]],
    members: [M('M09-d2.1', T.club), M('M09-d2.2', T.archer), M('M09-d2.3', T.hound)] }),
  GR({ id: 'M09-d3', team: 'SOLO', zone: 'M09', time: 'day', owner: 'pop', at: [1072, 550], yaw: 45, extras: false, members: [M('M09-d3.1', T.hound)], note: 'a vámosok kopója (4.7 N 10) [értelmezés]' }),
  GR({ id: 'M09-n1', team: 'P-H7', zone: 'M09', time: 'night', owner: 'pop', at: [930, 420], yaw: 45, mode: 'patrol', patrol: [[930, 420], [980, 470], [1024, 515], [980, 470]],
    members: [M('M09-n1.1', T.club), M('M09-n1.2', T.archer), M('M09-n1.3', T.fork)] }),
  GR({ id: 'M09-n2', team: 'P-H4', zone: 'M09', time: 'night', owner: 'stock', at: [1094, 542], yaw: 45, mode: 'script', extras: false,
    members: [M('U-11', T.tollman), M('ME-09', T.club)], note: 'éjjel a vámos és egy bunkós őrzi a hidat; az íjászok a fogadóban alszanak [értelmezés]' }),
  // ---------------------------------------------------------------- M10 the Marish
  GR({ id: 'M10-d1', team: 'P-H5', zone: 'M10', time: 'day', owner: 'pop', at: [1132, 520], yaw: 90,
    members: [M('ME-12', T.knife), M('ME-13', T.knife), M('ME-14', T.fork), M('M10-d1.4', T.torch), M('M10-d1.5', T.hound)], note: 'az elakadt szekér (3.6 ME-12…ME-14)' }),
  GR({ id: 'M10-d2', team: 'P-H7', zone: 'M10', time: 'day', owner: 'pop', at: [1106, 487], yaw: 90, mode: 'patrol', patrol: [[1106, 487], [1170, 487], [1170, 448], [1106, 448]],
    members: [M('M10-d2.1', T.club), M('M10-d2.2', T.archer), M('M10-d2.3', T.hound)], note: 'a gátakon' }),
  GR({ id: 'M10-d3', team: 'P-H7', zone: 'M10', time: 'day', owner: 'pop', at: [1168, 566], yaw: 270, mode: 'patrol', patrol: [[1168, 566], [1116, 566], [1116, 527], [1168, 527]],
    members: [M('M10-d3.1', T.club), M('M10-d3.2', T.archer), M('M10-d3.3', T.hound)], note: 'második járőr (4.7 N 12) [értelmezés]' }),
  GR({ id: 'M10-d4', team: 'SOLO', zone: 'M10', time: 'day', owner: 'pop', at: [1152, 440], yaw: 0, extras: false, members: [M('M10-d4.1', T.spy)], note: 'a kém (a P-H6 menekülési útja a P-H5 felé)' }),
  GR({ id: 'M10-n1', team: 'P-W2', zone: 'M10', time: 'night', owner: 'pop', at: [1140, 500], yaw: 90,
    members: [M('M10-n1.1', T.wolfLeader), M('M10-n1.2', T.wolf), M('M10-n1.3', T.wolf), M('M10-n1.4', T.wolf), M('M10-n1.5', T.wolfWhite)], note: 'P-W2, az elit-helyen egy fehér farkas (Ú-12)' }),
  GR({ id: 'M10-n2', team: 'P-W1', zone: 'M10', time: 'night', owner: 'pop', at: [1150, 600], yaw: 270, members: [M('ME-W1', T.wolfLeader), M('ME-W1b', T.wolf), M('ME-W1c', T.wolf)], note: '3.6 ME-W1 a nádasban' }),
  GR({ id: 'M10-n3', team: 'P-H5', zone: 'M10', time: 'night', owner: 'pop', at: [1132, 520], yaw: 90, mode: 'sleep', camp: [1132, 520], extras: false,
    members: [M('ME-12', T.knife), M('ME-13', T.knife), M('ME-14', T.fork), M('M10-d1.4', T.torch), M('M10-d1.5', T.hound)], note: 'a szekérnél alszanak, a kopó ébren (4.7 N 13) [értelmezés]' }),
  // ---------------------------------------------------------------- M11 Farmer Maggot's farm
  GR({ id: 'M11-d1', team: 'DOGS', zone: 'M11', time: 'day', owner: 'farm', at: [1080, 410], mode: 'script', extras: false, members: [M('ME-D1', T.dog), M('ME-D2', T.dog), M('ME-D3', T.dog)], note: 'Marok, Agyar, Farkas [ellenőrizendő] — nem ölnek, kikísérnek' }),
  GR({ id: 'M11-n1', team: 'DOGS', zone: 'M11', time: 'night', owner: 'farm', at: [1085, 404], mode: 'script', extras: false, members: [M('ME-D1', T.dog), M('ME-D2', T.dog), M('ME-D3', T.dog)], note: 'éjjel a csűrnél' }),
  GR({ id: 'M11-n2', team: 'SOLO', zone: 'M11', time: 'night', owner: 'pop', at: [1058, 436], mode: 'patrol', patrol: [[1058, 436], [1104, 436], [1104, 392], [1104, 436]], extras: false,
    members: [M('M11-n2.1', T.hound), M('M11-n2.2', T.hound)], note: '+ kopó ×2 (Lotho emberei szaglásznak a tanya körül)' }),
  // ---------------------------------------------------------------- M12 the causeway, MO5 the reeds north
  GR({ id: 'M12-d1', team: 'P-H6', zone: 'M12', time: 'day', owner: 'pop', at: [1180, 520], yaw: 180, mode: 'patrol', patrol: [[1180, 560], [1180, 440]],
    members: [M('M12-d1.1', T.spy), M('M12-d1.2', T.hound), M('M12-d1.3', T.hound)] }),
  // (W-40f: M12-d2's beat moved east of W-65's M11-d3 (1130, 415) on the same track; ME-R4 is the causeway module's
  // script — causeway.js, misty dusk — not the director's; ME-W2 off the wall line y 380 into MO5's south reeds)
  GR({ id: 'M12-d2', team: 'P-H7', zone: 'M12', time: 'day', owner: 'pop', at: [1158, 418], yaw: 90, mode: 'patrol', patrol: [[1142, 417], [1172, 418]],
    members: [M('M12-d2.1', T.club), M('M12-d2.2', T.archer)], note: 'a dűlőúton (4.7 N 5) [értelmezés]' }),
  GR({ id: 'M12-nrider', team: 'SOLO', zone: 'M12', time: 'night', owner: 'causeway', at: [1180, 600], mode: 'script', extras: false, members: [M('ME-R4', T.rider)], note: 'lovas Lovas (Ú-3) ködös alkonykor: 3 elhaladás 40 s-onként' }),
  GR({ id: 'M12-n1', team: 'P-W1', zone: 'M12', time: 'night', owner: 'pop', at: [1150, 560], yaw: 90, members: [M('M12-n1.1', T.wolfLeader), M('M12-n1.2', T.wolf), M('M12-n1.3', T.wolf)] }),
  GR({ id: 'M12-n2', team: 'P-W1', zone: 'M12', time: 'night', owner: 'pop', at: [1200, 452], yaw: 0, members: [M('ME-W2', T.wolfLeader), M('ME-W2b', T.wolf)], note: '3.6 ME-W2 farkaspár' }),
  GR({ id: 'M12-n3', team: 'P-H6', zone: 'M12', time: 'night', owner: 'pop', at: [1180, 480], yaw: 180, mode: 'patrol', patrol: [[1180, 520], [1180, 440]],
    members: [M('M12-n3.1', T.spy), M('M12-n3.2', T.hound), M('M12-n3.3', T.hound)], note: '(4.7 N 9) [értelmezés]' }),
  GR({ id: 'MO5-n1', team: 'P-W2', zone: 'MO5', time: 'night', owner: 'pop', at: [1200, 520], yaw: 180, members: [M('MO5-n1.1', T.wolfLeader), M('MO5-n1.2', T.wolf), M('MO5-n1.3', T.wolf), M('MO5-n1.4', T.wolf), M('MO5-n1.5', T.wolf)] }),
  GR({ id: 'MO5-n2', team: 'P-W1', zone: 'MO5', time: 'night', owner: 'pop', at: [1205, 580], yaw: 180, members: [M('MO5-n2.1', T.wolfLeader), M('MO5-n2.2', T.wolf)], note: 'farkaspár (4.7 N 7) [értelmezés]' }),
  ...W65_GROUPS(),
  ...W40F_GROUPS(),
]);

/**
 * W-40f (the W-65 open item: "Az M12 / MO5 sűrűségét a W-40f-nél emeljük?"): M12 / MO5 ×2–3 with NEW groups only (new
 * ids; the W-42 rows above kept, two of them moved onto the built ground). Two columns 24 m apart — the causeway (x 1180)
 * and MO5's reeds (x ~1204) — each spaced ≥ 24 m along y; nothing within 30 m of the milestone (the boss's restart
 * point) at night; the beasts ≥ 15 m from the river's ribbon. qa/areas/w40f.mjs N3 checks the places.
 */
function W40F_GROUPS() {
  const P = (o) => GR({ owner: 'pop', src: 'W-40f', ...o });
  const ms = (gid, types) => types.map((t, i) => M(`${gid}.${i + 1}`, t));
  return [
    // day
    P({ id: 'M12-d3', team: 'P-H7', zone: 'M12', time: 'day', at: [1196, 585], yaw: 270, members: ms('M12-d3', [T.club, T.archer, T.hound]), note: 'a töltés északi szakaszán, a nádas szélén [értelmezés]' }),
    P({ id: 'M12-d5', team: 'SOLO', zone: 'M12', time: 'day', at: [1180, 456], yaw: 0, extras: false, members: ms('M12-d5', [T.spy]), note: 'kém a töltésen: a kompot lesi [értelmezés]' }),
    P({ id: 'M12-d6', team: 'P-H1', zone: 'M12', time: 'day', at: [1192, 632], yaw: 180, members: ms('M12-d6', [T.knife, T.knife, T.club]), note: 'a töltés északi végén [értelmezés]' }),
    P({ id: 'MO5-d1', team: 'P-H6', zone: 'MO5', time: 'day', at: [1204, 470], yaw: 0, members: ms('MO5-d1', [T.spy, T.hound, T.hound]), note: 'kém kopókkal a nádasban [értelmezés]' }),
    // night
    P({ id: 'M12-n4', team: 'P-W1', zone: 'M12', time: 'night', at: [1180, 604], yaw: 180, members: ms('M12-n4', [T.wolfLeader, T.wolf, T.wolf]), note: 'a töltés északi végén [értelmezés]' }),
    P({ id: 'M12-n5', team: 'SOLO', zone: 'M12', time: 'night', at: [1180, 545], yaw: 180, extras: false, members: ms('M12-n5', [T.spy]), note: 'kém a töltésen [értelmezés]' }),
    P({ id: 'M12-n6', team: 'P-H7', zone: 'M12', time: 'night', at: [1152, 430], yaw: 90, members: ms('M12-n6', [T.club, T.archer, T.fork, T.hound]), note: 'lámpás járőr kopóval a dűlő mellett, 30 m-re a mérföldkőtől [értelmezés]' }),
    P({ id: 'M12-n7', team: 'SOLO', zone: 'M12', time: 'night', at: [1190, 634], yaw: 180, extras: false, members: ms('M12-n7', [T.hound, T.hound]), note: 'kopópár [értelmezés]' }),
    P({ id: 'MO5-n3', team: 'P-W1', zone: 'MO5', time: 'night', at: [1204, 614], yaw: 180, members: ms('MO5-n3', [T.wolfLeader, T.wolf, T.wolf]) }),
    P({ id: 'MO5-n4', team: 'P-W1', zone: 'MO5', time: 'night', at: [1204, 486], yaw: 0, members: ms('MO5-n4', [T.wolfLeader, T.wolf, T.wolf]) }),
    P({ id: 'MO5-n5', team: 'P-W1', zone: 'MO5', time: 'night', at: [1206, 550], yaw: 90, extras: false, members: ms('MO5-n5', [T.wolfLeader, T.wolf]), note: 'farkaspár [értelmezés]' }),
  ];
}

/**
 * W-65: the new groups (new ids only — the W-42 groups above keep theirs, so an old save's elites, kills and the
 * modules' own ids are untouched). `phase: 'prologue'`: Éj I's route after the pack (PROLOGUE_STAGES), else the groups
 * are the story's (after the prologue, like every W-42 group). All owned by this director. The places: on the yards,
 * lanes, fields and ridges of the W-40a–e layouts (qa/areas/w65.mjs N3 checks the ground, the water, the fires, the
 * spacing and the critical path's crowding); hounds and wolves ≥ 8 m from the water (W-66: the dogs' water bug).
 */
function W65_GROUPS() {
  const P = (o) => GR({ owner: 'pop', src: 'W-65', ...o });
  // the members' ids: `<group>.<n>`
  const ms = (gid, types) => types.map((t, i) => M(`${gid}.${i + 1}`, t));
  const lantern = [T.club, T.archer, T.fork];
  const g = [];
  // ---------------------------------------------------------------- the prologue route (Éj I, after the pack)
  // Stealth beats round the Rider's script (the Rider at the gate / the Gaffer's door: none within 22 m of his spots,
  // none within 30 m of the window's outside — the "caught" restart point; the mill yard keeps its own first fight).
  g.push(P({ id: 'M02-p1', team: 'SOLO', zone: 'M02', time: 'night', phase: 'prologue', at: [184, 634], yaw: 250, extras: false,
    members: ms('M02-p1', [T.spy]), note: 'kém a Domb keleti vállán: a Domb hátát figyeli; ha meglát, a mezei járőrhöz fut és fellobbantja a lámpását [értelmezés]' }));
  g.push(P({ id: 'M03-p2', team: 'P-H7', zone: 'M03', time: 'night', phase: 'prologue', at: [240, 608], yaw: 200, mode: 'patrol', extras: false,
    patrol: [[240, 608], [254, 598], [248, 588], [236, 596]], members: ms('M03-p2', [T.club, T.fork]), note: 'lámpás járőr az Ünnepmezőn, az Ünnepfa körül (MT-1) [értelmezés]' }));
  g.push(P({ id: 'M03-p3', team: 'P-H1', zone: 'M03', time: 'night', phase: 'prologue', at: [214, 590.5], yaw: 200, extras: false,
    members: [M('M03-p3.1', T.knife, [213.2, 589.6], 200), M('M03-p3.2', T.club, [215.4, 591.2], 230)], note: 'két ember pipázik az útjelző táblánál, háttal a Dombnak — mellettük el lehet osonni [értelmezés]' }));
  g.push(P({ id: 'M03-p4', team: 'SOLO', zone: 'M03', time: 'night', phase: 'prologue', at: [238, 548], yaw: 270, extras: false,
    members: ms('M03-p4', [T.hound]), note: 'Lotho kopója a gerendaházaknál (a szél nyugatról: a malom-ösvényt nem éri el) [értelmezés]' }));
  g.push(P({ id: 'M03-p5', team: 'P-H7', zone: 'M03', time: 'night', phase: 'prologue', at: [172, 566], yaw: 250, mode: 'patrol', extras: false,
    patrol: [[172, 566], [160, 560], [146, 549], [160, 560]], members: ms('M03-p5', [T.club, T.archer]), note: 'lámpás járőr a B- és a C-sor udvarán, a Lovastól délre (a kúpján kívül) [értelmezés]' }));
  // ---------------------------------------------------------------- M02 the Hill's back (after the prologue)
  g.push(P({ id: 'M02-d1', team: 'P-H6', zone: 'M02', time: 'day', at: [184, 634], yaw: 250, extras: false,
    members: [M('M02-d1.1', T.spy), M('M02-d1.2', T.hound, [186.4, 632.6], 250)], note: 'kém kopóval Zsákos-vég fölött [értelmezés]' }));
  g.push(P({ id: 'M02-n1', team: 'P-H7', zone: 'M02', time: 'night', at: [180, 640], yaw: 250, mode: 'patrol',
    patrol: [[180, 640], [168, 644], [180, 640], [188, 646]], members: ms('M02-n1', lantern), note: 'lámpással a Domb hátán [értelmezés]' }));
  // ---------------------------------------------------------------- M03 Hobbiton
  g.push(P({ id: 'M03-d3', team: 'P-H1', zone: 'M03', time: 'day', at: [213, 566], yaw: 180,
    members: ms('M03-d3', [T.knife, T.knife, T.club]), note: 'rakodók a B-sor udvarán [értelmezés]' }));
  g.push(P({ id: 'M03-d4', team: 'P-H7', zone: 'M03', time: 'day', at: [172, 566], yaw: 250, mode: 'patrol',
    patrol: [[172, 566], [160, 560], [146, 549], [160, 560]], members: ms('M03-d4', [T.club, T.archer]) }));
  g.push(P({ id: 'M03-d5', team: 'P-H1', zone: 'M03', time: 'day', at: [238, 548], yaw: 270,
    members: [M('M03-d5.1', T.knife), M('M03-d5.2', T.hound, [240.6, 549.2], 270)], note: 'a gerendaházak őre kopóval [értelmezés]' }));
  g.push(P({ id: 'M03-n4', team: 'P-H1', zone: 'M03', time: 'night', at: [238, 548], yaw: 270,
    members: [M('M03-n4.1', T.knife), M('M03-n4.2', T.club), M('M03-n4.3', T.hound, [240.6, 549.2], 270)], note: '[értelmezés]' }));
  g.push(P({ id: 'M03-n5', team: 'SOLO', zone: 'M03', time: 'night', at: [244, 600], yaw: 230, extras: false, members: ms('M03-n5', [T.spy]), note: 'kém az Ünnepmezőn [értelmezés]' }));
  g.push(P({ id: 'M03-n6', team: 'P-H7', zone: 'M03', time: 'night', at: [172, 566], yaw: 250, mode: 'patrol',
    patrol: [[172, 566], [160, 560], [146, 549], [160, 560]], members: ms('M03-n6', lantern), note: 'lámpással a C-sor udvarán [értelmezés]' }));
  // ---------------------------------------------------------------- M04 the Water and the mill
  g.push(P({ id: 'M04-d3', team: 'P-H2', zone: 'M04', time: 'day', at: [150, 549], yaw: 180,
    members: ms('M04-d3', [T.knife, T.club, T.lasso]), note: 'a C-sor alatt, a malom-ösvény nyugati végén [értelmezés]' }));
  g.push(P({ id: 'M04-d4', team: 'P-H7', zone: 'M04', time: 'day', at: [172, 488], yaw: 30, members: ms('M04-d4', [T.club, T.archer]), note: 'a sövényes földön a hídtól délnyugatra [értelmezés]' }));
  g.push(P({ id: 'M04-d5', team: 'P-H1', zone: 'M04', time: 'day', at: [236, 467], yaw: 20, members: ms('M04-d5', [T.knife, T.knife, T.club]), note: 'rakodók a déli földön [értelmezés]' }));
  g.push(P({ id: 'M04-n3', team: 'P-H2', zone: 'M04', time: 'night', at: [172, 488], yaw: 30, mode: 'sleep', camp: [172, 488], extras: false,
    members: ms('M04-n3', [T.knife, T.club, T.lasso]), note: 'alszanak a sövény mögött (hátba szúrás) [értelmezés]' }));
  g.push(P({ id: 'M04-n4', team: 'P-H7', zone: 'M04', time: 'night', at: [236, 467], yaw: 20, members: ms('M04-n4', lantern), note: 'lámpás őrség a déli földön [értelmezés]' }));
  g.push(P({ id: 'M04-n5', team: 'SOLO', zone: 'M04', time: 'night', at: [150, 549], yaw: 120, extras: false, members: ms('M04-n5', [T.spy]), note: 'kém a C-sor alatt: a malom emberei felé fut [értelmezés]' }));
  // ---------------------------------------------------------------- M05 Bywater's west road (45 m from TM-2)
  g.push(P({ id: 'M05-d1', team: 'P-H7', zone: 'M05', time: 'day', at: [345, 434], yaw: 270, members: ms('M05-d1', [T.club, T.archer]), note: 'Lotho emberei a falu nyugati bejáratánál [értelmezés]' }));
  g.push(P({ id: 'M05-n1', team: 'P-H7', zone: 'M05', time: 'night', at: [345, 434], yaw: 270, members: ms('M05-n1', lantern), note: '[értelmezés]' }));
  // ---------------------------------------------------------------- M06 the East Road and the fields
  g.push(P({ id: 'M06-d5', team: 'P-H1', zone: 'M06', time: 'day', at: [556, 352], yaw: 90, members: ms('M06-d5', [T.knife, T.knife, T.club]), note: 'a zöld ösvény nyugati földjén [értelmezés]' }));
  g.push(P({ id: 'M06-d6', team: 'P-H7', zone: 'M06', time: 'day', at: [700, 410], yaw: 180, mode: 'patrol',
    patrol: [[700, 410], [714, 440], [690, 452], [700, 410]], members: ms('M06-d6', [T.club, T.archer, T.hound]), note: 'a keleti földeken [értelmezés]' }));
  g.push(P({ id: 'M06-d7', team: 'P-H2', zone: 'M06', time: 'day', at: [505, 448], yaw: 0, members: ms('M06-d7', [T.knife, T.club, T.lasso]), note: 'les a Vízpart-tó keleti szélén, az úttól délre [értelmezés]' }));
  g.push(P({ id: 'M06-d8', team: 'P-H6', zone: 'M06', time: 'day', at: [610, 366], yaw: 0, members: ms('M06-d8', [T.spy, T.hound, T.hound]), note: '[értelmezés]' }));
  g.push(P({ id: 'M06-n4', team: 'P-H7', zone: 'M06', time: 'night', at: [505, 415], yaw: 90, mode: 'patrol',
    patrol: [[505, 415], [540, 405], [505, 415], [482, 422]], members: ms('M06-n4', lantern), note: 'lámpással az Úton Vízpart keleti végén [értelmezés]' }));
  g.push(P({ id: 'M06-n5', team: 'P-W1', zone: 'M06', time: 'night', at: [700, 440], yaw: 270, members: ms('M06-n5', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M06-n6', team: 'P-H1', zone: 'M06', time: 'night', at: [556, 352], yaw: 90, mode: 'sleep', camp: [556, 352], extras: false,
    members: ms('M06-n6', [T.knife, T.knife, T.club, T.hound]), note: 'alszanak, a kopó ébren [értelmezés]' }));
  // ---------------------------------------------------------------- M07 the Green Hill Country
  g.push(P({ id: 'M07-d5', team: 'P-H7', zone: 'M07', time: 'day', at: [584, 262], yaw: 210, mode: 'patrol',
    patrol: [[584, 262], [575, 247], [566, 232], [575, 247]], members: ms('M07-d5', [T.club, T.archer, T.hound]), note: 'az L2-n [értelmezés]' }));
  g.push(P({ id: 'M07-d6', team: 'P-H1', zone: 'M07', time: 'day', at: [642, 226], yaw: 180, members: ms('M07-d6', [T.knife, T.knife, T.club]), note: 'az R1 dombháton [értelmezés]' }));
  g.push(P({ id: 'M07-d7', team: 'P-H2', zone: 'M07', time: 'day', at: [770, 300], yaw: 230, members: ms('M07-d7', [T.knife, T.club, T.lasso]), note: 'az R3 dombháton [értelmezés]' }));
  g.push(P({ id: 'M07-d8', team: 'P-H6', zone: 'M07', time: 'day', at: [535, 248], yaw: 120, members: ms('M07-d8', [T.spy, T.hound, T.hound]), note: 'az R2-n: a kém a tábor felé fut [értelmezés]' }));
  g.push(P({ id: 'M07-d9', team: 'P-H1', zone: 'M07', time: 'day', at: [766, 174], yaw: 270, members: ms('M07-d9', [T.knife, T.knife, T.club]), note: 'az R4 dombháton [értelmezés]' }));
  g.push(P({ id: 'M07-d10', team: 'P-H7', zone: 'M07', time: 'day', at: [556, 300], yaw: 90, members: ms('M07-d10', [T.club, T.archer]), note: 'a legelőn a T7 magas fű mellett [értelmezés]' }));
  g.push(P({ id: 'M07-n5', team: 'P-W1', zone: 'M07', time: 'night', at: [766, 174], yaw: 270, members: ms('M07-n5', [T.wolfLeader, T.wolf, T.wolf]), note: 'az R4 dombháton' }));
  g.push(P({ id: 'M07-n6', team: 'P-W1', zone: 'M07', time: 'night', at: [535, 248], yaw: 120, members: ms('M07-n6', [T.wolfLeader, T.wolf, T.wolf]), note: 'az R2 dombháton' }));
  g.push(P({ id: 'M07-n7', team: 'P-H7', zone: 'M07', time: 'night', at: [704, 198], yaw: 270, mode: 'patrol',
    patrol: [[704, 198], [660, 186], [604, 180], [660, 186]], members: ms('M07-n7', lantern), note: 'lámpással az L3-on' }));
  g.push(P({ id: 'M07-n8', team: 'P-H6', zone: 'M07', time: 'night', at: [556, 300], yaw: 90, members: ms('M07-n8', [T.spy, T.hound, T.hound]), note: '[értelmezés]' }));
  g.push(P({ id: 'M07-n9', team: 'P-H1', zone: 'M07', time: 'night', at: [706, 312], yaw: 200, mode: 'sleep', camp: [706, 312], extras: false,
    members: ms('M07-n9', [T.knife, T.knife, T.club]), note: 'alszanak a T8 magas fű mellett [értelmezés]' }));
  // ---------------------------------------------------------------- M08 Woody End (away from the glade and the edge scene)
  g.push(P({ id: 'M08-d3', team: 'P-W1', zone: 'M08', time: 'day', at: [1006, 326], yaw: 270, members: ms('M08-d3', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M08-d4', team: 'P-H6', zone: 'M08', time: 'day', at: [880, 375], yaw: 230, members: ms('M08-d4', [T.spy, T.hound, T.hound]), note: 'kém Erdőlak mögött a Tuskó-úton [értelmezés]' }));
  g.push(P({ id: 'M08-d5', team: 'P-W1', zone: 'M08', time: 'day', at: [1002, 202], yaw: 180, members: ms('M08-d5', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M08-n4', team: 'P-W1', zone: 'M08', time: 'night', at: [1006, 326], yaw: 270, members: ms('M08-n4', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M08-n5', team: 'P-W1', zone: 'M08', time: 'night', at: [1002, 202], yaw: 180, members: ms('M08-n5', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M08-n6', team: 'P-H6', zone: 'M08', time: 'night', at: [880, 375], yaw: 230, members: ms('M08-n6', [T.spy, T.hound, T.hound]), note: '[értelmezés]' }));
  g.push(P({ id: 'M08-n7', team: 'P-W1', zone: 'M08', time: 'night', at: [862, 144], yaw: 90, members: ms('M08-n7', [T.wolfLeader, T.wolf]), note: 'farkaspár [értelmezés]' }));
  // ---------------------------------------------------------------- MO3 the depths (night)
  g.push(P({ id: 'MO3-n4', team: 'P-W1', zone: 'MO3', time: 'night', at: [1022, 92], yaw: 250, members: ms('MO3-n4', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'MO3-n5', team: 'P-W1', zone: 'MO3', time: 'night', at: [946, 148], yaw: 60, members: ms('MO3-n5', [T.wolfLeader, T.wolf]), note: 'farkaspár [értelmezés]' }));
  // ---------------------------------------------------------------- M09 the Stock road and Stock
  g.push(P({ id: 'M09-d4', team: 'P-H1', zone: 'M09', time: 'day', at: [995, 548], yaw: 90, members: ms('M09-d4', [T.knife, T.knife, T.club]), note: 'Tuskó nyugati szélén [értelmezés]' }));
  g.push(P({ id: 'M09-d5', team: 'P-H7', zone: 'M09', time: 'day', at: [1000, 610], yaw: 90, mode: 'patrol',
    patrol: [[1000, 610], [1040, 625], [1000, 610], [960, 600]], members: ms('M09-d5', [T.club, T.archer, T.hound]), note: 'a déli földeken [értelmezés]' }));
  g.push(P({ id: 'M09-d6', team: 'P-H6', zone: 'M09', time: 'day', at: [900, 470], yaw: 45, members: ms('M09-d6', [T.spy, T.hound, T.hound]), note: '[értelmezés]' }));
  g.push(P({ id: 'M09-d7', team: 'P-H2', zone: 'M09', time: 'day', at: [880, 430], yaw: 45, members: ms('M09-d7', [T.knife, T.club, T.lasso]), note: 'les a Tuskó-út elején [értelmezés]' }));
  g.push(P({ id: 'M09-n3', team: 'P-H1', zone: 'M09', time: 'night', at: [995, 548], yaw: 90, mode: 'sleep', camp: [995, 548], extras: false, members: ms('M09-n3', [T.knife, T.knife, T.club]), note: 'alszanak [értelmezés]' }));
  g.push(P({ id: 'M09-n4', team: 'P-W1', zone: 'M09', time: 'night', at: [900, 470], yaw: 45, members: ms('M09-n4', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M09-n5', team: 'P-H7', zone: 'M09', time: 'night', at: [1000, 610], yaw: 90, mode: 'patrol',
    patrol: [[1000, 610], [1040, 625], [1000, 610], [960, 600]], members: ms('M09-n5', lantern), note: 'lámpással a déli földeken' }));
  // ---------------------------------------------------------------- M10 the Marish (south of the dykes; no new hounds by the ditches)
  g.push(P({ id: 'M10-d5', team: 'P-H1', zone: 'M10', time: 'day', at: [1110, 625], yaw: 90, members: ms('M10-d5', [T.knife, T.knife, T.club]), note: 'a patakon túl délen [értelmezés]' }));
  g.push(P({ id: 'M10-d6', team: 'P-H2', zone: 'M10', time: 'day', at: [1150, 625], yaw: 270, members: ms('M10-d6', [T.knife, T.club, T.lasso]), note: '[értelmezés]' }));
  g.push(P({ id: 'M10-d7', team: 'SOLO', zone: 'M10', time: 'day', at: [1172, 600], yaw: 270, extras: false, members: ms('M10-d7', [T.spy]), note: 'második kém a keleti parton [értelmezés]' }));
  g.push(P({ id: 'M10-n4', team: 'P-W1', zone: 'M10', time: 'night', at: [1110, 625], yaw: 90, members: ms('M10-n4', [T.wolfLeader, T.wolf, T.wolf]) }));
  g.push(P({ id: 'M10-n5', team: 'P-H7', zone: 'M10', time: 'night', at: [1106, 487], yaw: 90, mode: 'patrol',
    patrol: [[1106, 487], [1170, 487], [1170, 448], [1106, 448]], members: ms('M10-n5', lantern), note: 'lámpással a gátakon' }));
  g.push(P({ id: 'M10-n6', team: 'P-H2', zone: 'M10', time: 'night', at: [1150, 625], yaw: 270, members: ms('M10-n6', [T.knife, T.club, T.lasso]), note: '[értelmezés]' }));
  // ---------------------------------------------------------------- M11 round the farm (outside its bounds, ≥ 30 m from the dogs)
  g.push(P({ id: 'M11-d2', team: 'P-H6', zone: 'M11', time: 'day', at: [1058, 368], yaw: 180, members: ms('M11-d2', [T.spy, T.hound, T.hound]), note: 'Lotho kéme a tanyát lesi az erdőszélről [értelmezés]' }));
  g.push(P({ id: 'M11-d3', team: 'P-H7', zone: 'M11', time: 'day', at: [1130, 415], yaw: 270, members: ms('M11-d3', [T.club, T.archer]), note: 'a dűlőúton a tanyától keletre [értelmezés]' }));
  g.push(P({ id: 'M11-n3', team: 'P-H7', zone: 'M11', time: 'night', at: [1130, 415], yaw: 270, members: ms('M11-n3', lantern), note: 'lámpással a dűlőúton' }));
  g.push(P({ id: 'M11-n4', team: 'P-W1', zone: 'M11', time: 'night', at: [1048, 358], yaw: 180, members: ms('M11-n4', [T.wolfLeader, T.wolf, T.wolf]), note: 'az erdőszélen [értelmezés]' }));
  return g;
}
export const GROUP_BY_ID = Object.freeze(Object.fromEntries(GROUPS.map((g) => [g.id, g])));

/**
 * The scripted Rider scenes and the boss (3.6 "Lovas-jelenet 5 + főellenség"): not in the 4.7 counts where 4.7 does
 * not list them (ME-R1, ME-R1b the prologue, ME-R3 the dusk scene of M08, the boss of M13); ME-R2 / ME-R4 are counted
 * in M07 / M12 (4.7 "úti Lovas", "lovas Lovas") — above, as groups.
 */
export const SCRIPTED = Object.freeze([
  Object.freeze({ id: 'ME-R1', type: T.rider, zone: 'M01', time: 'Éj I', owner: 'prologue', note: 'gyalog, nem harcolható' }),
  Object.freeze({ id: 'ME-R1b', type: T.rider, zone: 'M03', time: 'Éj I', owner: 'prologue', note: 'az Öreg Csavardi ajtajánál' }),
  Object.freeze({ id: 'ME-R2', type: T.rider, zone: 'M07', time: 'esős délután', owner: 'greenhill', note: 'úti Lovas lóháton (Ú-3)' }),
  Object.freeze({ id: 'ME-R3', type: T.rider, zone: 'M08', time: 'alkony', owner: 'W-40d', note: 'szkript: a tünde-ének elűzi' }),
  Object.freeze({ id: 'ME-R4', type: T.rider, zone: 'M12', time: 'ködös alkony', owner: 'W-40f', note: 'lovas Lovas a töltésen' }),
  Object.freeze({ id: 'BOSS', type: T.rider, zone: 'M13', time: 'ködös éj', owner: 'W-43', note: 'a komp Lovasa' }),
]);

/**
 * TERV-2 3.6 — the named rows: id → { zone, time ('day' | 'night' | 'both'), types (in 3.6's words, the type ids) }.
 * The population check of 3.6 ("hajcsár 2 + 2 + 4 + 3 + 3 = 14 · farkas 3 + 3 + 2 = 8 · kutya 3 · Lovas-jelenet 5")
 * runs on these: every one of them is in GROUPS (or SCRIPTED) with that zone, time and type.
 */
export const NAMED = Object.freeze({
  'ME-01': { zone: 'M04', time: 'both', type: T.knife }, 'ME-02': { zone: 'M04', time: 'both', type: T.knife },
  'ME-03': { zone: 'M06', time: 'day', type: T.knife }, 'ME-04': { zone: 'M06', time: 'day', type: T.club },
  'ME-05': { zone: 'MO6', time: 'both', type: T.spear }, 'ME-06': { zone: 'MO6', time: 'both', type: T.maul },
  'ME-07': { zone: 'MO6', time: 'both', type: T.archer }, 'ME-08': { zone: 'MO6', time: 'both', type: T.fork },
  'ME-09': { zone: 'M09', time: 'day', type: T.club }, 'ME-10': { zone: 'M09', time: 'day', type: T.club }, 'ME-11': { zone: 'M09', time: 'day', type: T.archer },
  'ME-12': { zone: 'M10', time: 'day', type: T.knife }, 'ME-13': { zone: 'M10', time: 'day', type: T.knife }, 'ME-14': { zone: 'M10', time: 'day', type: T.fork },
  'ME-W1': { zone: 'M10', time: 'night', type: T.wolfLeader, pack: 3 }, 'ME-W2': { zone: 'M12', time: 'night', type: T.wolfLeader, pack: 2 }, 'ME-W3': { zone: 'MO3', time: 'night', type: T.wolfLeader, pack: 3 },
  'ME-D1': { zone: 'M11', time: 'both', type: T.dog }, 'ME-D2': { zone: 'M11', time: 'both', type: T.dog }, 'ME-D3': { zone: 'M11', time: 'both', type: T.dog },
});
/** The 3.6 population check's own line. */
export const CHECK_36 = Object.freeze({ drover: 14, wolf: 8, dog: 3, riderScenes: 5 });

// --------------------------------------------------------------------------------------------------- the checks
/** The members of the groups of one time ('day' | 'night'), optionally of one zone. */
export function membersOf(time, zone = null) {
  const out = [];
  for (const g of GROUPS) if (g.time === time && !g.phase && (!zone || g.zone === zone)) for (const m of g.members) out.push({ ...m, group: g.id, zone: g.zone, owner: g.owner });
  return out;
}
/** W-65: the prologue route's members per zone (the groups of `phase: 'prologue'`). */
export function countPrologue() {
  const zones = {};
  let total = 0;
  for (const g of GROUPS) {
    if (g.phase !== 'prologue') continue;
    zones[g.zone] = (zones[g.zone] || 0) + g.members.length;
    total += g.members.length;
  }
  return { zones, total };
}
/** The counts per zone (and the total) of a time. */
export function countPopulation(time) {
  const zones = {};
  let total = 0;
  for (const id of ZONE_ORDER) zones[id] = 0;
  for (const g of GROUPS) {
    if (g.time !== time || g.phase) continue; // (W-65: the prologue route is counted apart — countPrologue)
    zones[g.zone] = (zones[g.zone] || 0) + g.members.length;
    total += g.members.length;
  }
  return { zones, total };
}
/** TERV-2b 4.7 vs the data: one row per zone and time ({ zone, time, N (table), have (data), ok, built }). */
export function populationTable() {
  const rows = [];
  for (const time of ['day', 'night']) {
    const c = countPopulation(time);
    for (const id of ZONE_ORDER) {
      const want = DENSITY[id][time];
      const N = want ? want.N : 0;
      rows.push({ zone: id, time, N, have: c.zones[id] || 0, ok: (c.zones[id] || 0) === N, built: zoneBuilt(id), n: want ? want.n : 0 });
    }
  }
  const day = countPopulation('day').total;
  const night = countPopulation('night').total;
  return { rows, day, night, ok: rows.every((r) => r.ok) && day === DENSITY_TOTAL.day && night === DENSITY_TOTAL.night };
}
/** TERV-2 3.6: every named id where the table puts it, and the 3.6 check line (14 drovers, 8 wolves, 3 dogs, 5 scenes). */
export function namedCheck() {
  const bad = [];
  const where = new Map();
  for (const g of GROUPS) for (const m of g.members) {
    if (!where.has(m.id)) where.set(m.id, []);
    where.get(m.id).push({ zone: g.zone, time: g.time, type: m.type, group: g });
  }
  let drover = 0;
  let wolf = 0;
  let dog = 0;
  for (const [id, n] of Object.entries(NAMED)) {
    const at = where.get(id) || [];
    const times = n.time === 'both' ? ['day', 'night'] : [n.time];
    for (const t of times) if (!at.some((a) => a.zone === n.zone && a.time === t && a.type === n.type)) bad.push(`${id} ${n.zone}/${t}`);
    if (familyOf(n.type) === 'drover') drover++;
    if (familyOf(n.type) === 'dog') dog++;
    if (n.pack) {
      const g = at.find((a) => a.zone === n.zone)?.group;
      const pack = g ? g.members.filter((m) => m.id === id || m.id.startsWith(`${id}`)).length : 0;
      if (pack !== n.pack) bad.push(`${id} pack ${pack} ≠ ${n.pack}`);
      wolf += n.pack;
    }
  }
  const scenes = SCRIPTED.filter((s) => s.id !== 'BOSS').length;
  const ok = bad.length === 0 && drover === CHECK_36.drover && wolf === CHECK_36.wolf && dog === CHECK_36.dog && scenes === CHECK_36.riderScenes && SCRIPTED.some((s) => s.id === 'BOSS');
  return { ok, bad, drover, wolf, dog, scenes };
}
/** The team rules: the members of a group come from its team (4.5) — an added hound / a fill is noted in `note`. */
export function teamCheck() {
  const bad = [];
  for (const g of GROUPS) {
    const team = TEAMS[g.team];
    if (!team) {
      bad.push(`${g.id}: no team ${g.team}`);
      continue;
    }
    if (g.team === 'SOLO' || g.team === 'DOGS') continue;
    // (+ the noted additions: the patrols' hound, the boss's whistle men, the white elite's place, a group's `plus`)
    const pool = [...team.day, ...team.night, T.hound, T.boss, T.knife, T.archer, T.wolfWhiteLeader, T.wolfWhite, ...(g.plus || [])];
    for (const m of g.members) if (!pool.includes(m.type)) bad.push(`${g.id}: ${m.type} not in ${g.team}`);
    if (!ZONES[g.zone]) bad.push(`${g.id}: zone ${g.zone}`);
    if (g.owner === 'pop' && g.mode === 'patrol' && !(g.patrol && g.patrol.length >= 2)) bad.push(`${g.id}: patrol without points`);
  }
  return { ok: bad.length === 0, bad };
}

// --------------------------------------------------------------------------------------------------- the rolls
/** A small deterministic hash → [0, 1) (the elite roll must not depend on the gameplay rng's order). */
export function hash01(...parts) {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 3266489917) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/**
 * The elite of a group in a rest cycle: { member, mod } or null. The chance is the zone's gate's (ELITE_CHANCE)
 * × the oath's eliteMul (E-6 ×2), once per group; the member is one that may take a modifier (4.4 "Kinek"); at most
 * one per team. `seed`: the campaign's (the save's) — the same cycle rolls the same elites after a reload.
 */
export function rollElite(group, cycle, seed = 0, eliteMul = 1) {
  const chance = Math.min(1, (ELITE_CHANCE[ZONES[group.zone]?.gate] ?? 0) * eliteMul);
  if (!(chance > 0) || hash01(seed, cycle, group.id, 'e') >= chance) return null;
  const able = group.members.filter((m) => elitesFor(m.type).length > 0);
  if (!able.length) return null;
  const m = able[Math.floor(hash01(seed, cycle, group.id, 'm') * able.length)];
  const mods = elitesFor(m.type);
  return { member: m.id, mod: mods[Math.floor(hash01(seed, cycle, group.id, 'k') * mods.length)] };
}
/**
 * The oath additions to a group (W-58 E-3 density +40 % on the group, E-6 +1 per team): the extra members' types
 * (the group's own non-hound melee types in turn; a wolf pack adds wolves). Only groups with `extras`.
 */
export function extrasOf(group, fx = null) {
  if (!group.extras || !fx) return [];
  const n = group.members.length;
  const add = Math.round(n * (fx.density || 0)) + (fx.groupPlus || 0);
  if (add <= 0) return [];
  const pool = group.members.map((m) => m.type).filter((t) => t !== T.hound && t !== T.archer && t !== T.spy && familyOf(t) !== 'mini' && t !== T.rider && t !== T.wolfLeader);
  const list = pool.length ? pool : [group.members[0].type];
  const out = [];
  for (let i = 0; i < add; i++) out.push({ id: `${group.id}+${i + 1}`, type: list[i % list.length], extra: true });
  return out;
}
/** The members a group spawns now (its own + the oath extras). */
export function rosterOf(group, fx = null) {
  return [...group.members, ...extrasOf(group, fx)];
}

// --------------------------------------------------------------------------------------------------- the save
export function newPopRecord() {
  return { v: 1, cycle: 0, fragments: 0, elites: {} };
}

// --------------------------------------------------------------------------------------------------- the director
/** The director's distances (map m) and pacing (frames). */
// (W-65: spawnR 115 → 100, despawnR 165 → 145 — twice the groups, the same live budget round the hero)
export const ACT = Object.freeze({ spawnR: 100, despawnR: 145, notNearR: 34, tick: 20, aura: 15 });

/**
 * The runtime: spawns the 'pop' groups of the built zones round the hero; decorates every known Shire enemy with its
 * elite modifier; the Vezér aura; the kill (the drops: o.loot, the elite xp).
 *
 * @param {object} ctx
 * @param {object} o { actors, hero, state (the save), save(), toWorld(x, y), yawOfHeading(deg), isNight(), stageDone(),
 *                     oathFx() (W-58 oathEffects), defineCamp?(ctx, opts), loot? (loot.js createLoot result), seed,
 *                     stage?() (W-65: the prologue's stage), pack?() (W-65: the Bag End pack picked up) }
 */
export function createPopulation(ctx, o) {
  const { actors, hero, state, toWorld, yawOfHeading } = o;
  const Q = ctx.params;
  const W = state.world.shire;
  const P = W.pop && typeof W.pop === 'object' ? W.pop : (W.pop = newPopRecord());
  for (const [k, v] of Object.entries(newPopRecord())) if (!(k in P)) P[k] = v;
  const seed = o.seed ?? (state.t ?? 0);
  const off = Q?.get?.('pop') === '0';
  const live = new Map(); // group id → { group, ents: Map(member id → enemy), time }
  const dead = new Set(); // member ids dead in this cycle (back at the next rest / faint)
  const decorated = new WeakSet();
  const stats = { spawned: 0, despawned: 0, groupsUp: 0, groupsDown: 0, elites: 0, eliteKills: 0, extras: 0, drops: 0, ticks: 0, maxLive: 0 };
  const queue = [];
  let busy = false;
  let frameNow = 0;
  const camps = new Map();
  const memberGroup = new Map();
  for (const g of GROUPS) for (const m of g.members) if (!memberGroup.has(`${g.owner}:${m.id}`)) memberGroup.set(`${g.owner}:${m.id}`, g);

  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const night = () => !!o.isNight();
  const fx = () => o.oathFx?.() || null;
  const timeNow = () => (night() ? 'night' : 'day');
  /**
   * W-65: is a group's story phase now? The story's groups after the prologue; the prologue route's (`phase:
   * 'prologue'`) only in its stages (window → bridge) and only once the pack is picked up (W-64: nothing before it).
   */
  const phaseOk = (g) => (g.phase === 'prologue' ? PROLOGUE_STAGES.includes(o.stage?.()) && !!o.pack?.() : !!o.stageDone());
  const distMap = (p) => {
    const [x, y] = heroMap();
    return Math.hypot(p[0] - x, p[1] - y);
  };
  /** The world point of a member of a group (its own place, else round the anchor). */
  function memberAt(g, m, i, n) {
    if (m.at) return m.at;
    const a = (i / Math.max(1, n)) * Math.PI * 2;
    const r = n <= 1 ? 0 : 1.6 + 0.2 * n;
    return [g.at[0] + Math.sin(a) * r, g.at[1] + Math.cos(a) * r];
  }
  const elitesOn = () => !(Q?.get?.('elite') === '0');
  function eliteOf(g) {
    const forced = Q?.get?.('elite');
    if (forced && ELITES[forced]) {
      const able = g.members.find((m) => elitesFor(m.type).includes(forced));
      return able ? { member: able.id, mod: forced } : null;
    }
    if (!elitesOn()) return null;
    return rollElite(g, P.cycle, seed, fx()?.eliteMul || 1);
  }

  // --- the elite modifiers on an enemy (TERV-2b 4.4) -------------------------------------------------------------------
  function applyElite(e, mod) {
    const d = ELITES[mod];
    const f = e.fighter;
    if (!d || !f || e.elite) return;
    e.elite = mod;
    e.eliteName = `${d.hu} ${e.def?.hu || ''}`.trim();
    if (d.hpMul) {
      f.hpMax = Math.round(f.hpMax * d.hpMul);
      f.hp = Math.round(f.hp * d.hpMul);
    }
    if (d.poise) {
      f.poiseMax = (f.poiseMax || 0) + d.poise;
      f.poise = (f.poise || 0) + d.poise;
    }
    if (d.stanceMul) {
      f.stanceMax = Math.round((f.stanceMax || 0) * d.stanceMul);
      f.stance = Math.round((f.stance || 0) * d.stanceMul);
    }
    if (d.senseMul) e.senseMul = d.senseMul;
    if (d.speedMul) e.speedMul = d.speedMul;
    if (d.fire) f.fireBonus = d.fire;
    if (mod === 'EM-2') leaders.add(e);
    stats.elites++;
    ctx.bus?.emit?.('shire:elite', { id: e.id, mod, type: e.def?.id, shireId: e.shireId });
  }
  /** Every Shire enemy of a known group gets its group's elite (whoever spawned it). */
  function decorate() {
    for (const e of actors.enemies) {
      if (decorated.has(e) || !e.shireId) continue;
      decorated.add(e);
      const g = e.popGroup ? GROUP_BY_ID[e.popGroup] : findGroup(e);
      if (!g) continue;
      e.popGroup = g.id;
      const el = eliteOf(g);
      if (el && el.member === e.shireId) applyElite(e, el.mod);
    }
  }
  function findGroup(e) {
    const t = timeNow();
    for (const owner of ['bywater', 'greenhill', 'woodyend', 'stock', 'farm', 'prologue', 'pop']) {
      const g = memberGroup.get(`${owner}:${e.shireId}`);
      if (g) {
        // (the same id may be in the day and the night group: the one of the time now)
        const alt = GROUPS.find((x) => x.owner === g.owner && x.time === t && x.members.some((m) => m.id === e.shireId));
        return alt || g;
      }
    }
    return null;
  }

  // --- spawning ---------------------------------------------------------------------------------------------------------
  async function spawnGroup(g) {
    if (live.has(g.id)) return;
    const rec = { group: g, ents: new Map(), time: g.time };
    live.set(g.id, rec);
    const roster = rosterOf(g, fx());
    const ownCount = g.members.length;
    let camp = null;
    if (g.mode === 'sleep' && o.defineCamp) {
      camp = camps.get(g.id);
      if (!camp) {
        const cw = toWorld(...(g.camp || g.at));
        camp = o.defineCamp(ctx, { id: `pop-${g.id}`, x: cw.X, z: cw.Z, fireR: 6 });
        camps.set(g.id, camp);
      }
    }
    for (let i = 0; i < roster.length; i++) {
      const m = roster[i];
      if (dead.has(m.id)) continue;
      const at = memberAt(g, m, i, roster.length);
      const w = toWorld(at[0], at[1]);
      const opts = { x: w.X, z: w.Z, yaw: yawOfHeading(m.yaw ?? g.yaw ?? 0), band: `pop-${g.id}`, pack: `pop-${g.id}`, wind: ctx.wind ? ctx.wind() : { x: 1, z: 0 } };
      if (g.mode === 'patrol' && g.patrol) {
        // each member walks the beat a little behind the one before
        opts.patrol = g.patrol.map(([px, py]) => {
          const pw = toWorld(px - i * 0.9, py - i * 0.6);
          return [pw.X, pw.Z];
        });
      }
      if (camp && /^drover-/.test(m.type)) opts.sleep = { camp: camp.id };
      try {
        const e = await actors.spawnEnemy(m.type, opts);
        e.shireId = m.id;
        e.popGroup = g.id;
        e.popExtra = !!m.extra || i >= ownCount;
        e.shireGate = ZONES[g.zone]?.gate || 'k1';
        if (g.mode === 'passive' && e.brain) e.brain.passive = true;
        rec.ents.set(m.id, e);
        stats.spawned++;
        if (e.popExtra) stats.extras++;
      } catch (err) {
        console.warn(`shire pop: ${g.id} ${m.id} (${m.type}) was not spawned`, err);
      }
      if (!live.has(g.id)) return; // despawned meanwhile
    }
    stats.groupsUp++;
  }
  function despawnGroup(id) {
    const rec = live.get(id);
    if (!rec) return;
    for (const e of rec.ents.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    live.delete(id);
    stats.despawned += rec.ents.size;
    stats.groupsDown++;
  }
  const engaged = (rec) => [...rec.ents.values()].some((e) => e.fighter?.alive && e.brain && e.brain.state && e.brain.state !== 'idle' && e.brain.state !== 'patrol');
  const nearestMember = (rec) => {
    let d = Infinity;
    for (const e of rec.ents.values()) if (e.fighter?.alive) d = Math.min(d, Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z));
    return d;
  };
  /** The groups the director should have up now (built zones, the time, within reach; `all`: the reach ignored). */
  function wanted(all = false) {
    const t = timeNow();
    const out = [];
    if (off) return out;
    for (const g of GROUPS) {
      if (g.owner !== 'pop' || g.time !== t || !zoneBuilt(g.zone) || !phaseOk(g)) continue;
      if (g.members.every((m) => dead.has(m.id))) continue;
      const d = distMap(g.at);
      if (all ? d <= ACT.spawnR : d <= ACT.spawnR) out.push(g);
    }
    return out;
  }
  async function pump() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const g = queue.shift();
        await spawnGroup(g);
      }
    } finally {
      busy = false;
    }
  }
  function tick() {
    stats.ticks++;
    const want = wanted();
    const wantIds = new Set(want.map((g) => g.id));
    // despawn: out of reach (or the other time of day) and nobody fighting, and the hero not close to any of them
    for (const [id, rec] of live) {
      if (wantIds.has(id)) continue;
      const g = rec.group;
      const far = distMap(g.at) > ACT.despawnR || g.time !== timeNow() || !zoneBuilt(g.zone) || off || !phaseOk(g);
      if (!far) continue;
      if (engaged(rec) || nearestMember(rec) < ACT.notNearR + 10) continue;
      despawnGroup(id);
    }
    // spawn: in reach, not yet up — not in the hero's face (a group whose anchor is too near waits)
    for (const g of want) {
      if (live.has(g.id) || queue.includes(g)) continue;
      if (distMap(g.at) < ACT.notNearR) continue;
      queue.push(g);
    }
    if (queue.length) pump();
    stats.maxLive = Math.max(stats.maxLive, [...live.values()].reduce((a, r) => a + r.ents.size, 0));
  }

  // --- the Vezér aura (EM-2: teammates within 8 m +15 % damage; its death: 3 s falter) ---------------------------------
  const faltering = new Map(); // enemy → until frame
  let auraDirty = false;
  const leaders = new Set(); // the EM-2 elites (the aura runs only while one lives or a band falters)
  function aura(frame) {
    for (const L of leaders) if (!L.fighter?.alive || !actors.enemies.includes(L)) leaders.delete(L);
    if (!leaders.size && !faltering.size && !auraDirty) return;
    auraDirty = leaders.size > 0;
    const byBand = new Map();
    for (const e of actors.enemies) {
      if (!e.popGroup || !e.fighter?.alive) continue;
      if (!byBand.has(e.popGroup)) byBand.set(e.popGroup, []);
      byBand.get(e.popGroup).push(e);
    }
    for (const list of byBand.values()) {
      const leaders = list.filter((e) => e.elite === 'EM-2');
      for (const e of list) {
        let mul = 1;
        for (const L of leaders) if (L !== e && Math.hypot(L.actor.x - e.actor.x, L.actor.z - e.actor.z) <= ELITES['EM-2'].auraR) mul = ELITES['EM-2'].auraMul;
        e.fighter.dealtMul = mul;
      }
    }
    for (const [e, until] of faltering) {
      if (frame >= until || !e.fighter?.alive) {
        e.speedMul = e.elite === 'EM-4' ? ELITES['EM-4'].speedMul : 1;
        faltering.delete(e);
      }
    }
  }

  // --- the kill ---------------------------------------------------------------------------------------------------------
  /** campaign.onKill → area → here first. Returns true for the director's own enemies. */
  function onKill(e, g) {
    if (!e) return false;
    let mine = false;
    for (const rec of live.values()) {
      for (const [mid, x] of rec.ents) {
        if (x === e) {
          dead.add(mid);
          mine = true;
        }
      }
    }
    // the drops of the common table (3.8 "Gyakori zsákmány"), any Shire enemy
    if (o.loot) stats.drops += o.loot.onKill(e) ? 1 : 0;
    // the elite: the xp multiplier on the base, the guaranteed loot, the leader's falter
    if (e.elite) {
      const d = ELITES[e.elite];
      stats.eliteKills++;
      P.elites[e.elite] = (P.elites[e.elite] || 0) + 1;
      const extra = Math.round((g?.base ?? 0) * (d.xpMul - 1));
      if (extra > 0) {
        state.xp += extra;
        if (state.stats) state.stats.xpGained = (state.stats.xpGained || 0) + extra;
      }
      if (d.loot === 'fragment') P.fragments = (P.fragments || 0) + 1;
      o.loot?.eliteLoot?.(e, d);
      if (e.elite === 'EM-2') {
        for (const x of actors.enemies) {
          if (x === e || x.popGroup !== e.popGroup || !x.fighter?.alive) continue;
          x.speedMul = 0.15;
          faltering.set(x, frameNow + d.falterFrames);
        }
      }
      ctx.bus?.emit?.('shire:eliteKill', { id: e.id, mod: e.elite, xp: extra });
    }
    if (mine) o.save?.();
    return mine;
  }

  // --- the reset (rest / faint): a new cycle — every group back, new elites --------------------------------------------
  async function onReset(reason) {
    // W-65: caught by the Rider (the prologue's restart on the Hill's back): the prologue route's groups go back to
    // their places, unaware (the dead stay dead — no new cycle); the hunt does not follow the hero to the restart point
    if (reason === 'caught') {
      for (const [id, rec] of [...live]) if (rec.group.phase === 'prologue') despawnGroup(id);
      queue.length = 0;
      for (const g of wanted()) if (!live.has(g.id) && distMap(g.at) >= ACT.notNearR) await spawnGroup(g);
      return;
    }
    P.cycle = (P.cycle | 0) + 1;
    dead.clear();
    for (const id of [...live.keys()]) despawnGroup(id);
    queue.length = 0;
    for (const g of wanted()) await spawnGroup(g);
  }
  /** At once (load, travel): the groups round the hero now (behind the fade). */
  async function settle() {
    for (const [id, rec] of live) if (rec.group.time !== timeNow() || distMap(rec.group.at) > ACT.despawnR || !phaseOk(rec.group)) despawnGroup(id);
    for (const g of wanted()) if (!live.has(g.id)) await spawnGroup(g);
  }

  const api = {
    stats,
    live,
    dead,
    record: P,
    onKill,
    onReset,
    settle,
    decorate,
    applyElite,
    eliteOf,
    wanted,
    /** QA: the members alive now of the director's groups (by zone). */
    liveCount() {
      const z = {};
      for (const rec of live.values()) for (const e of rec.ents.values()) if (e.fighter?.alive && actors.enemies.includes(e)) z[rec.group.zone] = (z[rec.group.zone] || 0) + 1;
      return z;
    },
    step(frame) {
      frameNow = frame;
      if (frame % ACT.tick === 0) {
        tick();
        decorate();
      }
      if (frame % ACT.aura === 0) aura(frame);
    },
    debug: () => ({
      cycle: P.cycle, off, time: timeNow(), live: [...live.entries()].map(([id, r]) => ({ id, zone: r.group.zone, n: r.ents.size, alive: [...r.ents.values()].filter((e) => e.fighter?.alive).length })),
      dead: [...dead], stats: { ...stats }, fragments: P.fragments, elites: { ...P.elites },
    }),
    dispose() {
      for (const id of [...live.keys()]) despawnGroup(id);
    },
  };
  return api;
}
