// The knife drover (W-41b; TERV-2 3.6 ME-01 / ME-02, ME-12 / ME-13): the W-13d knife man's OUTFIT VARIANT — the same
// rows, numbers and band rules (src/data/enemies/brigand-knife.js), a carter's figure (assets/characters/drover-knife.glb).
// Canon basis: [értelmezés] the strangers who come into the Shire and cart the leaf away south (FR VI/8; the timing —
// already in 3018 — is ours). The name "késes hajcsár" is descriptive.
//
// The drover fields (src/actors/ai/drover.js reads them; the family stays 'brigand': the band, the W-55 drover-set
// disguise and the stealth rules of the brigands hold for the drovers too):
//   drover.of     the brigand twin: its authored clips are aliased onto this id's rows at load time (no new files),
//                 (W-41d: the drovers have their own drop tables in src/data/drops.js)
//   drover.night  the night behaviour: 'sleep' at a camp's fire (spawn option `sleep`, src/actors/drover/camp.js)
//   drover.light  how lightly it sleeps (× every disturbance on its wake meter; 1 = default, the spear man 1.3, the
//                 heavy 0.7) [értelmezés]
import BASE from './brigand-knife.js';

export default Object.freeze({
  ...BASE,
  id: 'drover-knife',
  hu: 'késes hajcsár',
  lore: 'Délről jött idegen, akit a Megyébe hoztak szekeret hajtani és pipafüvet rakodni. Gyors és alattomos: oldalra lép, hátba kerül, és a késével a réseket keresi. Éjjel a szekerek mellett alszik a tűznél.',
  ai: 'drover',
  model: 'assets/characters/drover-knife.glb',
  drover: Object.freeze({ of: 'brigand-knife', night: 'sleep' }),
});
