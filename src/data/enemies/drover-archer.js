// The archer drover (W-41b; TERV-2 3.6 ME-07, ME-11): the W-13d archer's outfit variant (the aimed / quick shots, the
// keep distance: src/data/enemies/brigand-archer.js; figure assets/characters/drover-archer.glb). [értelmezés],
// FR VI/8. Fields: see drover-knife.js.
import BASE from './brigand-archer.js';

export default Object.freeze({
  ...BASE,
  id: 'drover-archer',
  hu: 'íjász hajcsár',
  lore: 'A karaván szeme: a többiek mögül lő rövid íjával, és hátrál, ha közel érsz hozzá. A nyílvessző útját láthatod, ha figyelsz a húzására, és egy gurulással kitérhetsz előle. Közelről gyenge és ijedős.',
  ai: 'drover',
  model: 'assets/characters/drover-archer.glb',
  drover: Object.freeze({ of: 'brigand-archer', night: 'sleep' }),
});
