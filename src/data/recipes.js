// W-34h (TERV-2b 3.6, 5.4; T-6 / GY-08): the CAMPFIRE COOKING ("tűz-főzés") — the 4 herb-lore recipes (`herb*`, with
// levels I–III), the smoking tow (thrSmoke, a throwable) and the 4 simple recipes (no levels: they only need a recipe
// slot). Pure data; the rules: src/progression/cooking.js; the dishes' effects at use: src/combat/dishes.js.
//
//   RECIPES[id]
//     hu, kind          'herb' (a levelled herb-lore recipe) · 'throw' (thrSmoke) · 'simple'
//     source            where it is learnt: 'start' (known from the start), or a place / person (TERV-2b 3.6):
//                       'TM-4' Mrs Maggot, 'TM-3' Gildor (+ 1 tanulság), 'M09' beside the hunting bow
//     lore              the tanulság the learning costs at the source (0 = free)
//     needs             the ingredients of ONE cook: { herb / item key: n } (data/camp.js HERBS keys or save items)
//     makes             { item, n } — the product's save item key (`items[item]`) and the count of one cook
//     use               { S, R } the use frames at the belt (the item button) — frames.js `items[makes.item]` rows
//     fx                the effect (combat/dishes.js): see there; `lv` [I, II, III] rows merged over `fx` (herb only)
//
// Interpretations [értelmezés] (W-34h):
//   - The "recipe slots" of T-6 (0 / 1 / 2 / 3) + GY-08 (+1): the COOKS one rest at a fire allows. The ranger knows one
//     slot of cooking from the start (the poultice is a "kezdő recept") — so 1 + T-6 + GY-08.
//   - GY-08 "minden főzet ideje +30 %" = the dishes' effect duration +30 % (brewPct).
//   - herbTowArrow needs arrows (the bow: W-17e) — it is in the list, cookable once there are arrows in the save.
//   - The "Gomba-ragu" is Mrs Maggot's mushrooms (FR I/4) [ellenőrizendő: a ragout as such is not named in the book];
//     the "mézes kalács" honey-cakes are Beorn's (Hobbit 7) — a Shire version [értelmezés].
export const RECIPES = Object.freeze({
  herbPoultice: Object.freeze({
    id: 'herbPoultice', hu: 'Athelas-borogatás', kind: 'herb', source: 'start', lore: 0,
    needs: Object.freeze({ athelas: 1, thyme: 1 }), makes: Object.freeze({ item: 'poultice', n: 2 }), use: Object.freeze({ S: 30, R: 20 }),
    fx: Object.freeze({ kind: 'heal', pctPerS: 1.0, frames: 1200, noCold: true, noFear: false, combat: true }),
    lv: Object.freeze([null, Object.freeze({ pctPerS: 1.3 }), Object.freeze({ noFear: true })]),
  }),
  herbBitterDraught: Object.freeze({
    id: 'herbBitterDraught', hu: 'Keserű főzet', kind: 'herb', source: 'TM-4', lore: 0,
    needs: Object.freeze({ bitterHerb: 2, mushroom: 1 }), makes: Object.freeze({ item: 'bitterDraught', n: 2 }), use: Object.freeze({ S: 24, R: 18 }),
    fx: Object.freeze({ kind: 'stamina', regenPct: 20, hpMaxPct: -5, frames: 2700, combat: true }),
    lv: Object.freeze([null, Object.freeze({ regenPct: 25 }), Object.freeze({ hpMaxPct: 0 })]),
  }),
  herbTowArrow: Object.freeze({
    id: 'herbTowArrow', hu: 'Kóc-nyíl (tüzes nyíl)', kind: 'herb', source: 'M09', lore: 0,
    needs: Object.freeze({ tow: 1, arrows: 3 }), makes: Object.freeze({ item: 'fireArrows', n: 3 }), use: null,
    fx: Object.freeze({ kind: 'arrow', pierce: 40, fire: 30, burn: 25, riderFireMul: 3 }),
    lv: Object.freeze([null, Object.freeze({ burn: 40 }), Object.freeze({ pool: 1.5 })]),
  }),
  herbMaskSalve: Object.freeze({
    id: 'herbMaskSalve', hu: 'Szag-elfedő kenőcs', kind: 'herb', source: 'TM-3', lore: 1,
    needs: Object.freeze({ thyme: 1, pipeWeed: 1, mushroom: 1 }), makes: Object.freeze({ item: 'maskSalve', n: 1 }), use: Object.freeze({ S: 40, R: 20 }),
    fx: Object.freeze({ kind: 'scent', riderMul: 0.6, beastMul: 0.7, frames: 5400, combat: false }),
    lv: Object.freeze([null, Object.freeze({ frames: 7200 }), Object.freeze({ riderSniff: 120 })]),
  }),
  thrSmoke: Object.freeze({
    id: 'thrSmoke', hu: 'Füstölgő kóc', kind: 'throw', source: 'start', lore: 0,
    needs: Object.freeze({ tow: 2, bitterHerb: 1 }), makes: Object.freeze({ item: 'smokeTow', n: 2 }), use: null, fx: null,
  }),
  // --- the simple recipes (TERV-2b 5.4: "nem képességek, csak recept-hely kell")
  mushroomStew: Object.freeze({
    id: 'mushroomStew', hu: 'Gomba-ragu', kind: 'simple', source: 'start', lore: 0,
    needs: Object.freeze({ mushroom: 3 }), makes: Object.freeze({ item: 'mushroomStew', n: 2 }), use: Object.freeze({ S: 36, R: 24 }),
    fx: Object.freeze({ kind: 'meal', healPct: 25, healFrames: 360, staminaPct: 10, frames: 3600, combat: false }),
  }),
  honeyCake: Object.freeze({
    id: 'honeyCake', hu: 'Mézes kalács-szelet', kind: 'simple', source: 'start', lore: 0,
    needs: Object.freeze({ honeyBread: 1, thyme: 1 }), makes: Object.freeze({ item: 'honeyCake', n: 2 }), use: Object.freeze({ S: 30, R: 20 }),
    fx: Object.freeze({ kind: 'meal', healPct: 20, healFrames: 300, staminaPct: 0, frames: 0, combat: true }),
  }),
  driedAthelas: Object.freeze({
    id: 'driedAthelas', hu: 'Szárított athelas', kind: 'simple', source: 'start', lore: 0,
    needs: Object.freeze({ athelas: 2 }), makes: Object.freeze({ item: 'flaskBonus', n: 1 }), use: null,
    fx: Object.freeze({ kind: 'flask', charges: 1 }),
  }),
  tarTorch: Object.freeze({
    id: 'tarTorch', hu: 'Kátrányos fáklya-fej', kind: 'simple', source: 'start', lore: 0,
    needs: Object.freeze({ tow: 1, lampOil: 1 }), makes: Object.freeze({ item: 'tarTorch', n: 2 }), use: Object.freeze({ S: 24, R: 16 }),
    fx: Object.freeze({ kind: 'torch', fuelS: 120, rainProof: true, combat: true }),
  }),
});
export const RECIPE_IDS = Object.freeze(Object.keys(RECIPES));
export const HERB_RECIPES = Object.freeze(RECIPE_IDS.filter((k) => RECIPES[k].kind === 'herb'));
export const SIMPLE_RECIPES = Object.freeze(RECIPE_IDS.filter((k) => RECIPES[k].kind === 'simple'));

/** The dishes a belt can hold (the item button uses them): save item key → its recipe. */
/**
 * W-59 (TERV-2 8.5): bought / found DRINKS at the belt — not cooked, no recipe slot, no level; the same effect rows as
 * the dishes (src/combat/dishes.js). "A legjobb sör" (the Golden Perch): stamina regen +15 % for 60 s; `rollPct`: the
 * roll 5 % longer [the roll part is data only — not wired in the controller yet].
 */
export const DRINKS = Object.freeze({
  bestBeer: Object.freeze({
    id: 'bestBeer', hu: 'a legjobb sör', kind: 'drink', makes: Object.freeze({ item: 'bestBeer', n: 1 }), use: Object.freeze({ S: 30, R: 20 }),
    fx: Object.freeze({ kind: 'stamina', regenPct: 15, hpMaxPct: 0, frames: 3600, rollPct: 5, combat: true }),
  }),
  // W-53 (TERV-2 8.5): the miruvor, Elrond's cordial of Rivendell — stamina full, 30 % HP over 5 s, cold / fear → 0;
  // 3 doses (TU-14 +1), filled again at TV-5; TU-06 "Tünde-ízlés" +15 % (src/combat/dishes.js kind 'miruvor')
  miruvor: Object.freeze({
    id: 'miruvor', hu: 'miruvor', kind: 'drink', makes: Object.freeze({ item: 'miruvor', n: 1 }), use: Object.freeze({ S: 20, R: 22 }),
    fx: Object.freeze({ kind: 'miruvor', healPct: 30, frames: 300, combat: true }),
  }),
});
export const DISHES = Object.freeze(Object.fromEntries(RECIPE_IDS.filter((k) => RECIPES[k].use).map((k) => [RECIPES[k].makes.item, k])));
export const DISH_ITEMS = Object.freeze(Object.keys(DISHES));
/** W-59: everything the belt's item button can use beyond the flask: the dishes + the drinks (item → recipe / drink id). */
export const BELT_USES = Object.freeze({ ...DISHES, ...Object.fromEntries(Object.keys(DRINKS).map((k) => [DRINKS[k].makes.item, k])) });
export const BELT_ITEMS = Object.freeze(Object.keys(BELT_USES));

/** The cooking slots (TERV-2b T-6, GY-08; [értelmezés] 1 known from the start), the recipe levels' tanulság. */
export const COOKING = Object.freeze({
  baseSlots: 1, //            the ranger's own (the poultice is a "kezdő recept")
  levelCost: Object.freeze([0, 2, 4]), // I → II 2, II → III 4 + the master (TERV-2b 3.1)
  master: 'gildor', //        the herb lore's master (TM-3)
  slowFrames: 0, //           (the cook itself happens in the rest menu: no world time)
});
