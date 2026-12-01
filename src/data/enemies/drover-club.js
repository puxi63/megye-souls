// The cudgel drover (W-41b; TERV-2 3.6 ME-03, ME-09 / ME-10): the W-13d cudgel man's outfit variant (rows and numbers
// of src/data/enemies/brigand-club.js; figure assets/characters/drover-club.glb). [értelmezés], FR VI/8. Fields: see
// drover-knife.js.
import BASE from './brigand-club.js';

export default Object.freeze({
  ...BASE,
  id: 'drover-club',
  hu: 'bunkós hajcsár',
  lore: 'Zömök szekérhajtó idegen, széles karimájú kalapban. Nehéz bunkóval üt, kétszer egymás után, és ha túl közel mersz menni, ellök magától. Az utakon ő kéri a „vámot” a megyeiektől.',
  ai: 'drover',
  model: 'assets/characters/drover-club.glb',
  drover: Object.freeze({ of: 'brigand-club', night: 'sleep' }),
});
