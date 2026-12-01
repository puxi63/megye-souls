// Texture tiers of the world materials (W-28): the photo-texture pack each tier loads and its extras. Separate from the
// render tiers of src/data/quality.js: a texture tier switch loads another pack and swaps to a material variant that
// was compiled in the background first (src/render/texpack.js), while a render tier switch never compiles (TERV 7.3).
//
// - label      the Hungarian UI name (settings, Grafika tab)
// - pack       folder under assets/textures/photo/ ('1k' / '2k'); 'proc' = the old procedural textures (QA before/after)
// - high       the material variants with the "Magas" extras (#define SOULS_TEX_HIGH): ORM maps (AO + roughness),
//              parallax on the near stones and paths, textureGrad sampling (anisotropic filtering works)
// - aniso      anisotropic filtering of the world textures (the medium programs sample with textureLod: no effect there)
// - parallax   { depth (m, the height range of the texture), fade (m, where the effect has faded out) }
// - aoK / roughK   strength of the ORM's AO on the indirect light and of its roughness over the layer constants
export const TEXTURE_TIER_IDS = Object.freeze(['medium', 'high']);
export const DEFAULT_TEXTURE_TIER = 'medium';

export const TEXTURE_TIERS = Object.freeze({
  proc: Object.freeze({ label: 'Generált', pack: 'proc', high: false, aniso: 1, parallax: null, aoK: 0, roughK: 0 }),
  medium: Object.freeze({ label: 'Közepes', pack: '1k', high: false, aniso: 4, parallax: null, aoK: 0, roughK: 0 }),
  high: Object.freeze({ label: 'Magas', pack: '2k', high: true, aniso: 16, parallax: Object.freeze({ depth: 0.035, fade: 9 }), aoK: 0.8, roughK: 0.7 }),
});

/** Photo targets (tools/phototex/sources.json) and where their procedural predecessors live (the 'proc' tier). */
export const PHOTO_LEGACY = Object.freeze({
  grass: 'assets/textures/grass',
  chalk: 'assets/textures/chalk',
  soil: 'assets/textures/soil',
  rock: 'assets/textures/rock',
  stone: 'assets/textures/stone',
  drystone: 'assets/props/barrow/drystone',
  floor: 'assets/props/barrow/floor',
  slab: 'assets/props/barrow/slab',
});
