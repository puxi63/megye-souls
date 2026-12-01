// The heavy drover (W-41b; TERV-2 3.6 ME-06 "nehéz, kétkezes buzogány"): the W-13d maul man's outfit variant (rows,
// hyper armour, the grab: src/data/enemies/brigand-maul.js; figure assets/characters/drover-maul.glb). [értelmezés],
// FR VI/8. Fields: see drover-knife.js.
import BASE from './brigand-maul.js';

export default Object.freeze({
  ...BASE,
  id: 'drover-maul',
  hu: 'nagydarab hajcsár',
  lore: 'Hatalmas idegen bőrsapkában, aki egymaga emel fel egy teli pipafüves bálát. Kétkezes buzogánnyal söpör maga körül, és ha elkap, a földhöz vág. Alváskor horkol, de nehezen ébred.',
  ai: 'drover',
  model: 'assets/characters/drover-maul.glb',
  drover: Object.freeze({ of: 'brigand-maul', night: 'sleep', light: 0.7 }),
});
