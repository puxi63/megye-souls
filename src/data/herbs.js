// W-34h (TERV-2b 1.3, 5.4; 3.6): the herbs and the GATHER POINTS ("gyűjtőpontok") — pure data. The counts live in the
// save as data/camp.js HERBS says (athelas and tow in `items`, the others in `roguelite.herbs`); the logic is
// src/progression/cooking.js (gather, regrowth at a rest, the GY-07 yield / marker, H-5 the silent gathering).
//
// Canon notes:
//   athelas      kingsfoil (FR I/12, RotK V/8)
//   kakukkfű     thyme — Sam's herbs for the stewed rabbit (TT IV/4: "a few bay-leaves, some thyme and sage")
//   keserű gyógyfű  [értelmezés] a bitter field herb of the Shire's hedgerows (no named canon plant)
//   gomba        mushrooms — Farmer Maggot's (FR I/4); gathering them on Maggot's land is THEFT (his dogs, KO-12)
//   pipafű       pipe-weed (FR Prologue 2: Longbottom leaf of the Southfarthing) — not gathered here: found / traded
//   kóc          tow (TERV 5.4) — from loot, not a plant
//
//   GATHER        the rules of a gather point: yield per pick (GY-07 × 2), the noise of a standing pick (H-5: a
//                 crouched pick is silent with the talent), the pick distance, the marker distance of GY-07
//   GATHER_KINDS  each gatherable herb: its colour on the map / the plant mesh, its icon key
//   TERV_POINTS   TERV-2b 5.4's counts per region (the areas place their points with these totals: W-38 / W-40)
export const GATHER = Object.freeze({
  yield: 1, //        herbs per pick (GY-07 herbYield 2 → × 2)
  reach: 1.6, //      m: the E press picks within this distance
  noise: 3, //        m: a standing pick rustles (combat:noise → the lure of an unaware enemy within it)
  pickFrames: 36, //  the pick (the hero crouches over the plant; a free hero only)
});

export const GATHER_KINDS = Object.freeze({
  athelas: Object.freeze({ id: 'athelas', hu: 'athelas', color: 0x9fd08a, icon: 'athelas' }),
  thyme: Object.freeze({ id: 'thyme', hu: 'kakukkfű', color: 0xb08ac8, icon: 'thyme' }),
  bitterHerb: Object.freeze({ id: 'bitterHerb', hu: 'keserű gyógyfű', color: 0xc8c050, icon: 'bitterHerb' }),
  mushroom: Object.freeze({ id: 'mushroom', hu: 'gomba', color: 0xd8c8a8, icon: 'mushroom', theft: 'maggot' }),
});
export const GATHER_KIND_IDS = Object.freeze(Object.keys(GATHER_KINDS));

/** TERV-2b 5.4: the gather points per region (the areas place them). */
export const TERV_POINTS = Object.freeze({
  shire: Object.freeze({ athelas: 6, thyme: 10, bitterHerb: 8, mushroom: 14 }),
  toRivendell: Object.freeze({ athelas: 10, thyme: 6, bitterHerb: 10, mushroom: 4 }),
});
