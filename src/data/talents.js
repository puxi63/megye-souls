// W-34d (TERV-2b 2.1–2.6): the "Hét csillag" talent tree — 7 branches × 15 nodes + 7 bridges = 112 nodes, 126 points.
// This file is the AUTHORITY for the tree: the ids (exactly TERV-2b 2.4), the Hungarian names, the kinds, the costs,
// the prerequisites, the story gates and every node's effect numbers. src/progression/talents.js runs the rules
// (points, buying, the keystone cap, respec, the old-18 migration); src/progression/modifiers.js turns the effects into
// the central modifier registry the combat / stamina / poise / skills / invocations / roguelite code reads.
//
// A node:
//   id       'PE-01' … 'IJ-15', 'H-1' … 'H-7' (TERV-2b 2.4 — never renamed: the save keeps them)
//   branch   PE / PJ / NY / TU / GY / KO / IJ, or 'H' for a bridge (`between`: its two branches)
//   ring     1–5 (a bridge sits at ring 3's height: ring 3)
//   kind     'small' (k) · 'notable' (J) · 'keystone' (KK) · 'capstone' (CS) · 'bridge'
//   cost     1 (small / notable / bridge) or 2 (keystone / capstone)
//   req      any-of parent ids (an owned one of them must be bought first; ring 1 and the bridges have none)
//   min      the points needed IN THE BRANCH (ring 2 ≥ 2, ring 3 ≥ 5, ring 4 ≥ 8, ring 5 ≥ 13; a bridge: ≥ 3 in BOTH)
//   gate     a story gate (TALENT_GATES) or null — the capstones, and the Tünde-tudás branch's first ring (TM-3 Gildor)
//   fx       the effects: [modifier key, value] pairs (src/progression/modifiers.js MOD_DEFS: the key's mode, default,
//            and — for the systems not built yet — its `pending` work item)
//   hu       the name · desc  the effect as TERV-2b 2.4 words it · old  the TERV-2 1.6 id it replaces (2.6 table)
//
// [értelmezés] notes of this file:
//   - The capstones whose TERV row names no parent (PJ-15 … IJ-15: "≥ 13; gate") take PE-15's rule: any ring-4 node
//     of the branch (the tree stays a graph: the reachability check needs an edge).
//   - Percentages of the same kind ADD (PE-11 +18 % and IJ-11 −12 % melee → +6 %); "× n" factors multiply.

/** The branches in the clockwise order of the sky (TERV-2b 2.3), with their colours. */
export const BRANCHES = Object.freeze([
  Object.freeze({ id: 'PE', hu: 'Penge', color: '#8fa6bf' }),
  Object.freeze({ id: 'PJ', hu: 'Pajzs', color: '#b08a4a' }),
  Object.freeze({ id: 'NY', hu: 'Nyugathon öröksége', color: '#4a6fb5' }),
  Object.freeze({ id: 'TU', hu: 'Tünde-tudás', color: '#cfd8e8' }),
  Object.freeze({ id: 'GY', hu: 'Gyógyfű-tudás', color: '#7fb07a' }),
  Object.freeze({ id: 'KO', hu: 'Kósza', color: '#5f7a4a' }),
  Object.freeze({ id: 'IJ', hu: 'Íj és dobás', color: '#9a6b3f' }),
]);
export const BRANCH_IDS = Object.freeze(BRANCHES.map((b) => b.id));

/** The node kinds (TERV-2b 2.1) and their cost. */
export const KINDS = Object.freeze({ small: 1, notable: 1, keystone: 2, capstone: 2, bridge: 1 });

/** The in-branch point threshold of each ring (TERV-2b 2.1); a bridge needs BRIDGE_MIN in both of its branches. */
export const RING_MIN = Object.freeze({ 1: 0, 2: 2, 3: 5, 4: 8, 5: 13 });
export const BRIDGE_MIN = 3;
/** At most this many keystones at once (TERV-2b 2.1). */
export const KEYSTONE_CAP = 2;

/**
 * The story gates (TERV-2b 2.1 "Csúcs-kapuk"; TU ring 1: TM-3 Gildor). A gate is open when ANY of its flags is true in
 * `state.world.flags` (the areas set them: W-38 / W-40 / W-50; the prototype sets `shireRiderDone`).
 */
export const TALENT_GATES = Object.freeze({
  rider: Object.freeze({ hu: 'a Megye Lovasa (elvonulás vagy legyőzés, és az átkelés)', flags: Object.freeze(['shireRiderDone']) }),
  gildor: Object.freeze({ hu: 'Gildor tüze (TM-3)', flags: Object.freeze(['gildorMet']) }),
  elrond: Object.freeze({ hu: 'Völgyzugoly (Elrond)', flags: Object.freeze(['rivendellElrond']) }),
  gildorSong: Object.freeze({ hu: 'Völgyzugoly (Gildor-dal a könyvtárban)', flags: Object.freeze(['rivendellGildorSong']) }),
  elfMaster: Object.freeze({ hu: 'Völgyzugoly (tünde-mester, VO1)', flags: Object.freeze(['rivendellElfMaster']) }),
});

/**
 * The point sources (TERV-2b 2.1 [B]): 1 per level, +1 on every 5th level; the one-off awards (talentAwards keys,
 * src/progression/talents.js awardTalent): a mini-boss's first defeat +1 each, the Shire Rider's retreat +1 / defeat
 * +2, "Az ár" +2; every 3 ranger runes ("kósza-rovás") +1.
 */
export const TALENT_POINTS = Object.freeze({
  perLevel: 1,
  every: 5,
  everyBonus: 1,
  awards: Object.freeze({ mini: 1, riderRetreat: 1, riderDefeat: 2, ford: 2 }),
  runesPerPoint: 3,
});

/** Respec (TERV-2b 2.2): the fresh points of this rest free; a branch for level × 20 xp; full: first free per site, then level × 40. */
export const RESPEC = Object.freeze({
  branchPerLevel: 20,
  fullPerLevel: 40,
  sites: Object.freeze({ tm2: 'Zöld Sárkány (TM-2)', tv5: 'Völgyzugoly, könyvtár (TV-5)' }),
});

/** TERV-2b 2.6: the old 18 talents (TERV-2 1.6) → the new ids. */
export const OLD_TALENTS = Object.freeze({
  'P-1': 'PE-04', 'P-2': 'PJ-04', 'P-3': 'PJ-07', 'P-4': 'PE-08', 'P-5': 'PJ-08', 'P-6': 'PJ-15',
  'K-1': 'KO-04', 'K-2': 'KO-07', 'K-3': 'KO-08', 'K-4': 'IJ-04', 'K-5': 'KO-10', 'K-6': 'KO-15',
  'N-1': 'NY-04', 'N-2': 'NY-07', 'N-3': 'GY-04', 'N-4': 'NY-08', 'N-5': 'NY-12', 'N-6': 'NY-15',
});

const RING_OF = (n) => (n <= 3 ? 1 : n <= 6 ? 2 : n <= 10 ? 3 : n <= 14 ? 4 : 5);
const KIND_BY_CODE = { k: 'small', J: 'notable', KK: 'keystone', CS: 'capstone' };

/** A branch node: [num, code, name, req nums, effects, desc, gate?, old?]. */
function node(branch, num, code, hu, req, fx, desc, gate = null, old = null) {
  const kind = KIND_BY_CODE[code];
  const ring = RING_OF(num);
  const id = `${branch}-${String(num).padStart(2, '0')}`;
  return Object.freeze({
    id, branch, ring, kind, cost: KINDS[kind], hu, desc, gate, old,
    req: Object.freeze(req.map((r) => `${branch}-${String(r).padStart(2, '0')}`)),
    min: RING_MIN[ring],
    fx: Object.freeze(fx.map((e) => Object.freeze(e.slice()))),
  });
}
const R4 = [11, 12, 13, 14];

const PE = [
  node('PE', 1, 'k', 'Éles szem', [], [['lightPct', 4]], 'könnyű ütés sebzése +4 %'),
  node('PE', 2, 'k', 'Erős markolat', [], [['heavyPct', 5]], 'nehéz és feltöltött ütés sebzése +5 %'),
  node('PE', 3, 'k', 'Penge-ritmus', [], [['chainStam', -2]], 'a lánc 2.+ ütése stamina −2'),
  node('PE', 4, 'J', 'Negyedik csapás', [1, 3], [['fourthLight', 1]], 'kard és buzogány könnyű lánca +1 ütés: 16 / 5 / 30, MV 1,25, stance 8', null, 'P-1'),
  node('PE', 5, 'k', 'Gyors kéz', [2], [['artCd', -30]], 'fegyver-képesség cd −0,5 s'),
  node('PE', 6, 'k', 'Törő él', [2], [['stancePct', 5]], 'stance-sebzés +5 %'),
  node('PE', 7, 'J', 'Lendület', [4], [['momentum', 1.15], ['momentumFocus', 6]], '3 találat ≤ 2 s-on belül → a 4. ütés MV ×1,15 és +6 fókusz (cd 4 s)'),
  node('PE', 8, 'J', 'Törő lendület', [5, 6], [['chargeBreak', 30], ['chargePoise', 40]], 'feltöltött nehéz guard break 60 → 90 f; feltöltés közben poise +40', null, 'P-4'),
  node('PE', 9, 'k', 'Kegyelemdöfés', [7], [['critPct', 6]], 'riposzt, hátba- és les-szúrás +6 %'),
  node('PE', 10, 'k', 'Harci láz', [8], [['focusLight', 1]], 'könnyű találatra fókusz +1 (4 → 5)'),
  node('PE', 11, 'KK', 'Vakmerő penge', [7, 8], [['meleePct', 18], ['focusGainPct', 20], ['stability', -30], ['parryWindow', -4]], '+18 % minden közelharci sebzés, fókusz-szerzés +20 %; hátrány: blokk-stabilitás −30, hárítás aktív ablaka −4 f'),
  node('PE', 12, 'J', 'Fegyvermester', [9, 10], [['empowerCost', -10], ['artLevel', 1]], 'az erősített fegyver-képesség fókusz-ára 40 → 30; minden fegyver-képesség +1 szinten számít (max. III)'),
  node('PE', 13, 'k', 'Két kézzel', [11, 12], [['twoHandStancePct', 5], ['gripFrames', -4]], 'kétkezes fogásban stance +5 %, kétkezes fogás-váltás 12 → 8 f'),
  node('PE', 14, 'k', 'Futó vágás', [12], [['runRollPct', 10]], 'gurulás- és futó támadás MV +10 %'),
  node('PE', 15, 'CS', 'Kósza-kardforgató', R4, [['continuation', 1], ['focusMeleePct', 10]], 'a lánc utolsó ütése után 20 f-en belül LT = „folytatás”: a fegyver-képesség stamina nélkül indul (cd 8 s); fókusz-szerzés közelharcból +10 %', 'rider'),
];

const PJ = [
  node('PJ', 1, 'k', 'Biztos fogás', [], [['stability', 5]], 'blokk-stabilitás +5'),
  node('PJ', 2, 'k', 'Szilárd állás', [], [['poise', 5]], 'poise +5'),
  node('PJ', 3, 'k', 'Edzett bőr', [], [['absorbPct', 2]], 'fizikai elnyelés +2 %'),
  node('PJ', 4, 'J', 'Szélesebb hárítás', [1], [['parryWindow', 4]], 'hárítás aktív ablaka +4 f (kis pajzs 20 → 24, közepes 17 → 21)', null, 'P-2'),
  node('PJ', 5, 'k', 'Pihenő pajzs', [2], [['blockRegen', 0.10]], 'blokk alatti stamina-töltődés ×0,35 → ×0,45'),
  node('PJ', 6, 'k', 'Kitartó test', [3], [['hpPct', 3]], 'max. HP +3 %'),
  node('PJ', 7, 'J', 'Riposzt-mester', [4], [['riposteMul', 1.2], ['parryStance', 20]], 'riposzt és guard counter MV ×1,20; sikeres hárítás +20 stance-sebzés', null, 'P-3'),
  node('PJ', 8, 'J', 'Pajzsütés-kábítás', [5, 6], [['bashStun', 40], ['bashStam', -2]], 'pajzslökés 40 f kábítás (nem főellenségen), stamina 12 → 10', null, 'P-5'),
  node('PJ', 9, 'k', 'Tűzálló', [6], [['fireAbsorbPct', 3], ['burnTimePct', -30]], 'tűz-elnyelés +3 %, égés-idő −30 %'),
  node('PJ', 10, 'k', 'Éber védő', [7], [['focusParry', 5]], 'sikeres hárítás +5 fókusz (20 → 25)'),
  node('PJ', 11, 'KK', 'Élő fal', [7, 8], [['blockCostMul', 0.7], ['blockPoise', 30], ['blockFireDamp', 0.15], ['noSprint', 1], ['rollStam', 6]], 'blokk stamina-költsége ×0,7, blokk közben poise +30, a blokk 15 % tűzet is felfog; hátrány: nincs sprint, gurulás stamina 18 → 24'),
  node('PJ', 12, 'J', 'Guard counter', [8, 9], [['gcMul', 1.3], ['gcStance', 20], ['gcWindow', 30]], 'blokkolt ütés után 30 f-en belül a nehéz ütés guard counter: MV ×1,30, +20 stance'),
  node('PJ', 13, 'k', 'Mély lélegzet', [11, 12], [['stamina', 4]], 'max. stamina +4'),
  node('PJ', 14, 'k', 'Rendíthetetlen', [12], [['poise', 8]], 'poise +8'),
  node('PJ', 15, 'CS', 'Kitartó fal', R4, [['parryFree', 1]], 'tökéletes hárítás után 90 f-ig a következő ütés stamina-mentes és hyper armor (+60 poise); 3 egymás utáni hárítás után 4 s-ig a blokk stamina-költsége −50 %', 'rider', 'P-6'),
];

const NY = [
  node('NY', 1, 'k', 'Dacos szív', [], [['fearRes', 5]], 'félelem-ellenállás +5'),
  node('NY', 2, 'k', 'Tűz ismerője', [], [['firePct', 4]], 'tűz-sebzés +4 %'),
  node('NY', 3, 'k', 'Kátrányos fáklya', [], [['torchFuelPct', 15]], 'fáklya égésideje +15 %'),
  node('NY', 4, 'J', 'Második kiáltás', [1], [['chargesElbereth', 1]], 'Elbereth-kiáltás töltete 2 → 3', null, 'N-1'),
  node('NY', 5, 'k', 'Ősök bölcsessége', [1, 2], [['wis', 1]], 'Bölcsesség +1'),
  node('NY', 6, 'k', 'Nyugathon acélja', [2], [['westPct', 5], ['bladeWardPct', 5]], 'Ny× sebzés +5 % (nyugathoni penge, penge-bűvölet)'),
  node('NY', 7, 'J', 'Messzehangzó név', [4], [['elberethR', 2], ['elberethKnock', 1]], 'Elbereth-kör 6 → 8 m, hátralökés 2 → 3 m', null, 'N-2'),
  node('NY', 8, 'J', 'Kósza-tűz', [3, 6], [['torchFuelPct', 50], ['firePct', 15], ['chargesTorchFire', 1]], 'fáklya égésideje +50 %; tűz-sebzés +15 %; lángcsóva töltete 3 → 4', null, 'N-4'),
  node('NY', 9, 'k', 'Tiszta hang', [7], [['invStamPct', -10]], 'minden fohász stamina-ára −10 %'),
  node('NY', 10, 'k', 'Északi vér', [8], [['coldRes', 8]], 'hideg-ellenállás +8'),
  node('NY', 11, 'KK', 'Elendil öröksége', [7, 8], [['chargesAll', 1], ['invEffectPct', 15], ['flaskCharges', -1], ['flaskHeal', -0.05]], 'minden fohász +1 töltet és +15 % hatás; hátrány: kulacs-töltet −1, kulacs-gyógyulás −5 %-pont'),
  node('NY', 12, 'J', 'Dac a sötétség ellen', [9, 10], [['nazgulFearMul', 0.65], ['dreadFrames', -40]], 'félelem-felhalmozás nazgûl ellen ×0,65; rettegés 120 → 80 f', null, 'N-5'),
  node('NY', 13, 'k', 'Mély bűvölet', [11, 12], [['bladeWardSec', 10]], 'penge-bűvölet ideje +10 s'),
  node('NY', 14, 'k', 'Csatakiáltás', [12], [['elendilFocus', 10]], 'Elendil-kiáltás után +10 fókusz'),
  node('NY', 15, 'CS', 'Nyugathon vére', R4, [['defiance', 1]], 'ha a félelem-mérő telik, rettegés helyett 6 s „dac”: tűz-sebzés +20 %, a következő Elbereth-kiáltás nem fogyaszt töltetet (pihenésenként 1×)', 'elrond', 'N-6'),
];

const TU = [
  node('TU', 1, 'k', 'Csillagnéző', [], [['focusMax', 10]], 'max. fókusz +10', 'gildor'),
  node('TU', 2, 'k', 'Nyugodt elme', [], [['focusDecay', -1]], 'fókusz harcon kívüli lecsengése 5 → 4/s', 'gildor'),
  node('TU', 3, 'k', 'Éber álom', [], [['sleepRes', 10]], 'álom-ellenállás +10', 'gildor'),
  node('TU', 4, 'J', 'Csillagfény-emlékezet', [1], [['focusToCharge', 2]], '100 fókusz → 1 fohász-töltet (a fohász-gomb tartva 40 f, a kiválasztott fohászra; pihenésenként max. 2×)'),
  node('TU', 5, 'k', 'Gyors ének', [2], [['invStartup', -2]], 'minden fohász startupja −2 f'),
  node('TU', 6, 'k', 'Tünde-ízlés', [3], [['elvenDrinkPct', 15]], 'tünde-ital és miruvor hatása +15 %'),
  node('TU', 7, 'J', 'Könnyű léptek', [4, 5], [['noWaterSlow', 1], ['stepNoisePct', -30]], 'vízes árok, sár, nád: nincs lassulás (40 % → 0); lépés-zaj −30 %'),
  node('TU', 8, 'J', 'Fény a sötétben', [5, 6], [['elvenLightFrames', 600], ['elvenLightWight', 10], ['gilthonielR', 1]], 'Völgyzugoly fénye 20 → 30 s, élőhalott-sebzés 15 → 25/s; Gilthoniel-ének sugara +1 m'),
  node('TU', 9, 'k', 'Csillagfény', [7], [['heroLightPct', 5]], 'a hős fényforrásai (fáklya, lámpás, fohászok) fény-szorzója +5 % (TERV 4.7)'),
  node('TU', 10, 'k', 'Tünde-mesterség', [8], [['elvenWeaponPct', 5]], 'tünde-munka fegyveren (régi tünde tőr, troll-kincs pengéje, völgyzugolyi rövidkard) +5 %'),
  node('TU', 11, 'KK', 'Az idősebb nép türelme', [7, 8], [['focusKeep', 1], ['focusMax', 50], ['focusGainPct', -30]], 'a fókusz harcon kívül nem csökken, max. fókusz +50; hátrány: fókusz-szerzés −30 %'),
  node('TU', 12, 'J', 'Elbereth fénye', [9, 10], [['wardTaken', -0.15], ['wardFearDecay', 10]], 'az Elbereth-kiáltás fény-pajzsa −40 → −55 % sebzés, és a pajzs alatt a félelem-mérő csökken 10/s'),
  node('TU', 13, 'k', 'Tünde-lélegzet', [11, 12], [['staminaRegenPct', 4]], 'stamina-töltődés +4 %'),
  node('TU', 14, 'k', 'Bőkezű kulacs', [12], [['miruvor', 1]], 'miruvor +1 adag (3 → 4)'),
  node('TU', 15, 'CS', 'Elrond áldása', R4, [['secondChance', 1]], 'pihenésenként egyszer a halálos ütés helyett 30 f-es fény-villanás: HP 30 %-ra, félelem 0, 3 m-es lökés (poise 100) — „második esély”', 'gildorSong'),
];

const GY = [
  node('GY', 1, 'k', 'Kósza-kulacs', [], [['flaskHeal', 0.02]], 'kulacs-gyógyulás +2 %-pont'),
  node('GY', 2, 'k', 'Athelas-ismeret', [], [['athelasLeafPct', 10]], 'athelas-levél gyógyulás +10 %'),
  node('GY', 3, 'k', 'Hobbit-konyha', [], [['foodPct', 15]], 'gomba-kosár, mézes kenyér, kalács hatása +15 %'),
  node('GY', 4, 'J', 'Királyok keze', [2], [['athelasHeal', 0.15], ['athelasChannel', -20], ['chargesAthelas', 1]], 'athelas-gyógyítás 40 → 55 %, csatorna 70 → 50 f, töltet +1', null, 'N-3'),
  node('GY', 5, 'k', 'Gyors korty', [1], [['flaskFast', 4]], 'kulacs-ivás 42 → 38 f (hatás f20 → f18)'),
  node('GY', 6, 'k', 'Melegítő fű', [3], [['coldDecay', 3]], 'hideg-lecsengés −5 → −8/s'),
  node('GY', 7, 'J', 'Gyűjtögető', [4, 5], [['herbYield', 2], ['herbMark', 15]], 'gyógyfű-pontok hozama ×2, 15 m-ről jelölve a világ-UI-ban'),
  node('GY', 8, 'J', 'Tábori konyha', [5, 6], [['recipeSlot', 1], ['brewPct', 30]], 'tűz-főzés +1 recept-hely; minden főzet ideje +30 %'),
  node('GY', 9, 'k', 'Mélyebb kulacs', [7], [['flaskCharges', 1]], 'kulacs-töltet +1 (a T-1 fölé, max. 8)'),
  node('GY', 10, 'k', 'Nyugodt ivás', [8], [['drinkPoise', 30]], 'ivás közben poise +30'),
  node('GY', 11, 'KK', 'Lassú gyógyulás', [7, 8], [['slowFlask', 1]], 'a kulacs 45 % helyett 70 %-ot gyógyít 6 s alatt (azonnal 0); hátrány: ha közben ütést kapsz, a hátralévő rész felére esik'),
  node('GY', 12, 'J', 'Athelas-borogatás', [9, 10], [['poulticeLevel', 3]], 'a herbPoultice recept III. szintre ugrik; borogatás alatt hideg és félelem nem gyűlik'),
  node('GY', 13, 'k', 'Vadász-szem', [11, 12], [['lootPct', 10]], 'gyógyfű- és anyag-zsákmány +10 %'),
  node('GY', 14, 'k', 'Tartalék tapló', [12], [['tinder', 1]], 'tűzszerszám +1 töltet (3 → 4)'),
  node('GY', 15, 'CS', 'Az athelas illata', R4, [['athelasRepel', 1]], 'az athelas-gyógyítás 6 m-es körben 3 s-ig hátratolja a Lovasokat és élőhalottakat (2 m, félelem-aura megszűnik), és a fekete lehelet / morgul-seb azonnal megszűnik a hősön', 'rider'),
];

const KO = [
  node('KO', 1, 'k', 'Puha léptek', [], [['crouchPct', 10]], 'guggolva mozgás +10 %'),
  node('KO', 2, 'k', 'Hosszú lélegzet', [], [['sprintStam', -1]], 'sprint 12 → 11 stamina/s'),
  node('KO', 3, 'k', 'Fürge test', [], [['rollStam', -1]], 'gurulás 18 → 17 stamina'),
  node('KO', 4, 'J', 'Halk léptek', [1], [['hearMul', 0.6], ['sprintNoise', -2]], 'guggolva hallási táv ×0,6; sprint-zaj 8 → 6 m', null, 'K-1'),
  node('KO', 5, 'k', 'Szürke köpeny', [1, 2], [['sightMul', 0.95]], 'látási észlelés ×0,95'),
  node('KO', 6, 'k', 'Nyomolvasó szem', [3], [['trackRange', 4]], 'friss nyomok láthatók 10 → 14 m-ig (TERV 5.4 kósza-tudás)'),
  node('KO', 7, 'J', 'Árnyék a fűben', [4], [['coverSatMul', 0.6]], 'rejtekben az észlelés-telítődés ×0,6', null, 'K-2'),
  node('KO', 8, 'J', 'Les-szúrás', [4, 5], [['ambushMul', 1.2], ['ambushDaze', 120]], 'les-szúrás MV további ×1,20 (kard 2,88 → 3,46); a zavart csapat 3 → 5 s-ig nem riaszt', null, 'K-3'),
  node('KO', 9, 'k', 'Csendes kéz', [8], [['stealthCritPct', 5]], 'les- és hátba-szúrás +5 %'),
  node('KO', 10, 'k', 'Kósza-gurulás', [6], [['rollDist', 0.4], ['rollChain', 30]], 'gurulás-táv +0,4 m; a 2. gurulás 30 f-en belül −30 % stamina', null, 'K-5'),
  node('KO', 11, 'KK', 'Vadon fia', [7, 8], [['lightLoad', 0.4], ['iframes', 3], ['movePct', 6], ['poiseMul', 0.5], ['absorbPct', -4]], 'könnyű teher-határ 30 → 40 %, gurulás i-frame +3 f, mozgás +6 %; hátrány: poise ×0,5, fizikai elnyelés −4 %-pont'),
  node('KO', 12, 'J', 'Állat-tudás', [9, 10], [['beastSightMul', 0.7], ['packFlee', 240], ['dogsCalm', 1]], 'farkas, varg, kutya, kopó észlelése ×0,7; falkavezér halálakor a falka 4 s-ig menekül; Zsizsik kutyái nem rontanak rád, amíg nem lopsz'),
  node('KO', 13, 'k', 'Éles fül', [11, 12], [['windEarly', 8]], 'a képen kívüli ellenfelek szél-nyila 8 m-rel korábban jelenik meg (hangjel +10 f-fel előbb)'),
  node('KO', 14, 'k', 'Fűben pihenő', [12], [['grassRegenPct', 15]], 'magas fűben, guggolva stamina-töltődés +15 %'),
  node('KO', 15, 'CS', 'Dúnadán nyomolvasó', R4, [['outlineR', 15], ['rehide', 120]], '15 m-en belül az ellenfelek körvonala látszik füvön, sövényen, ködön át; les-szúrás után ha 2 s-on belül rejtekbe gurulsz, az ellenfelek elvesztenek', 'rider', 'K-6'),
];

const IJ = [
  node('IJ', 1, 'k', 'Teli öv', [], [['knives', 1]], 'dobókés +1 db'),
  node('IJ', 2, 'k', 'Pontos dobás', [], [['throwPct', 5]], 'dobás-sebzés +5 %'),
  node('IJ', 3, 'k', 'Erős ideg', [], [['bowDraw', -2]], 'íj teljes húzása −2 f'),
  node('IJ', 4, 'J', 'Teli késöv', [1], [['knives', 4], ['throwPct', 15], ['fanCd', -60]], 'dobókés +4 db; dobás-sebzés +15 %; késlegyező cd 4 → 3 s', null, 'K-4'),
  node('IJ', 5, 'k', 'Vadász-szem', [2], [['aimDeg', 5]], 'puha célsegéd 15 → 20°'),
  node('IJ', 6, 'k', 'Éles hegy', [3], [['arrowPct', 5]], 'nyíl-sebzés +5 %'),
  node('IJ', 7, 'J', 'Fejlövés', [5, 6], [['headshot', 1.5]], 'teli húzással fejre talált nyíl ×1,5 és flinch emberen / orkon (poise-tól függetlenül)'),
  node('IJ', 8, 'J', 'Visszaszedés', [4], [['retrieve', 1]], 'a kések 100 %-a, a nyilak 60 %-a visszaszedhető (2 m-ről automatikusan, tetemről is)'),
  node('IJ', 9, 'k', 'Olajos kéz', [4, 8], [['oilSec', 1], ['fireworkR', 0.5]], 'lámpaolaj-tócsa +1 s, tűzijáték-sugár +0,5 m'),
  node('IJ', 10, 'k', 'Távoli ritmus', [7], [['focusRanged', 2]], 'dobás vagy nyíl-találat +2 fókusz'),
  node('IJ', 11, 'KK', 'Távolsági vadász', [7, 8], [['rangedPct', 25], ['throwR', -6], ['meleePct', -12], ['focusMeleePct', -50]], 'távolsági sebzés +25 %, a dobás R −6 f; hátrány: közelharci sebzés −12 %, közelharcból fókusz −50 %'),
  node('IJ', 12, 'J', 'Kóc-nyíl', [9, 10], [['towArrow', 2]], 'a herbTowArrow recept II-n indul; tüzes nyíl a Lovason tűz ×3 (W-25b)'),
  node('IJ', 13, 'k', 'Teli tegez', [11, 12], [['arrowMax', 10]], 'nyíl-max. 30 → 40'),
  node('IJ', 14, 'k', 'Gyors csukló', [12], [['throwR', -4]], 'dobás utáni R −4 f'),
  node('IJ', 15, 'CS', 'Három nyíl egy húron', R4, [['tripleShot', 1]], 'teli húzás után L tartva: 3 nyíl 10°-os legyezőben 1 nyíl áráért (cd 6 s); a találat 10 s-ra „jelöli” a célt: minden sebzés rajta +10 %', 'elfMaster'),
];

/** A bridge: [n, a, b, name, effects, desc]. Ring 3's height, cost 1, ≥ 3 points in both branches. */
function bridge(n, a, b, hu, fx, desc) {
  return Object.freeze({
    id: `H-${n}`, branch: 'H', between: Object.freeze([a, b]), ring: 3, kind: 'bridge', cost: KINDS.bridge, hu, desc, gate: null, old: null,
    req: Object.freeze([]), min: BRIDGE_MIN, fx: Object.freeze(fx.map((e) => Object.freeze(e.slice()))),
  });
}
const H = [
  bridge(1, 'PE', 'PJ', 'Pajzs mögüli döfés', [['shieldThrust', 1]], 'blokk tartva a könnyű ütés szúrás a pajzs mögül: 18 / 4 / 26, MV 0,90, stamina 14; a blokk közben megmarad'),
  bridge(2, 'PJ', 'NY', 'Dúnadán vért', [['fearPoise', 20]], 'rettegés és félelem 50 % fölött poise +20'),
  bridge(3, 'NY', 'TU', 'Az Utolsó Szövetség emléke', [['invFocusMul', 2]], 'bármely fohász után 5 s-ig fókusz-szerzés ×2'),
  bridge(4, 'TU', 'GY', 'Tünde-gyógyfű', [['athelasStamina', 1]], 'athelas-gyógyítás után stamina teli'),
  bridge(5, 'GY', 'KO', 'Vadon-kamra', [['silentHerb', 1], ['grassHeal', 0.5]], 'guggolva a gyógyfű-szedés hangtalan; magas fűben harcon kívül HP +0,5 %/s'),
  bridge(6, 'KO', 'IJ', 'Csendes vadász', [['quietHunter', 20]], 'rejtekből leadott dobás / lövés nem fed fel, ha a cél meghal; észre nem vett célon +20 %'),
  bridge(7, 'IJ', 'PE', 'Kés a kardhoz', [['chThrow', 6]], 'a könnyű lánc CH-ablakában a dobás startupja 14 → 6 f'),
];

/** Every node in the sky's order (the branches clockwise, then the bridges). */
export const TALENT_LIST = Object.freeze([...PE, ...PJ, ...NY, ...TU, ...GY, ...KO, ...IJ, ...H]);
/** The nodes by id. */
export const TALENTS = Object.freeze(Object.fromEntries(TALENT_LIST.map((n) => [n.id, n])));
/** The node ids of each branch (ring order) and the bridges. */
export const BRANCH_NODES = Object.freeze(Object.fromEntries([...BRANCH_IDS, 'H'].map((b) => [b, Object.freeze(TALENT_LIST.filter((n) => n.branch === b).map((n) => n.id))])));
/** The bridges touching a branch. */
export const BRIDGES_OF = Object.freeze(Object.fromEntries(BRANCH_IDS.map((b) => [b, Object.freeze(H.filter((h) => h.between.includes(b)).map((h) => h.id))])));
