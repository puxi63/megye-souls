// The spear drover (W-41b; TERV-2 3.6 ME-05 "lándzsás"): the W-13d shield-bearer's outfit variant — spear and plank
// shield, the front block and the guard break unchanged (src/data/enemies/brigand-spear.js; figure
// assets/characters/drover-spear.glb). [értelmezés], FR VI/8. Fields: see drover-knife.js.
import BASE from './brigand-spear.js';

export default Object.freeze({
  ...BASE,
  id: 'drover-spear',
  hu: 'lándzsás hajcsár',
  lore: 'A szekérkaraván őre: fapajzs mögül döf a lándzsával, és messzebbről ér el, mint a kard. A könnyű ütéseket felfogja a pajzsa; nehéz vagy feltöltött csapással kell áttörni. Éjjel ő alszik a legéberebben.',
  ai: 'drover',
  model: 'assets/characters/drover-spear.glb',
  drover: Object.freeze({ of: 'brigand-spear', night: 'sleep', light: 1.3 }),
});
