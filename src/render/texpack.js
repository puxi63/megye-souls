// The texture tier of the world materials (W-28): which photo-texture pack the terrain, the stones and the barrow kit
// load, the switch between the packs at run time, and the GPU-based recommendation of the settings screen.
//
//   const pack = getTexPack(ctx);              // one per context (ctx.texpack)
//   pack.id / pack.tier                         // 'medium' | 'high' (| 'proc' on QA pages: ?tex=proc)
//   pack.url('grass', 'albedo')                 // 'assets/textures/photo/1k/grass_albedo.jpg' (kind: albedo | normal | orm)
//   pack.bin(url)                               // fetch through ctx.assets, remembered in pack.fetched (QA)
//   pack.onChange(async (id, tier) => …)        // a consumer loads the new pack, compiles its variant, swaps
//   pack.set('high')                            // persisted in settings.textures.tier unless ?tex= forces a tier
//   await pack.settled()                        // every consumer has finished the last switch (QA, tests)
//   await pack.compile(renderer, standIn, camera, scene)   // background compile of a material variant
//   await pack.upload(renderer, [textures])     // GPU upload before a swap (one texture per frame)
//   pack.recommend()                            // { gpu, render: 'high' | 'medium', textures: 'high' | 'medium' }
//
// The "Magas" pack (photo/2k, +~15 MB) is fetched only while that tier is on: a game on "Közepes" never requests it.
// Settings: the new section `textures: { tier }` (additive; default 'medium' — the recommendation is shown, not
// applied, so no player gets an unasked download).
import { DEFAULT_TEXTURE_TIER, PHOTO_LEGACY, TEXTURE_TIER_IDS, TEXTURE_TIERS } from '../data/quality/textures.js';

export const TEXTURE_SETTINGS = Object.freeze({ tier: DEFAULT_TEXTURE_TIER });
const BASE = 'assets/textures/photo/';
/** Discrete desktop / laptop GPUs that carry the "Magas" tier at 60 fps (the reference: NVIDIA T1000). */
const DISCRETE = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon\s*(rx|pro|r9|vii)|arc\(tm\)\s*a\d|intel.*\barc\b/i;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;

/** The recommended tiers for a WebGL renderer string (WEBGL_debug_renderer_info). */
export function recommendTiers(rendererString = '') {
  const s = String(rendererString);
  const discrete = DISCRETE.test(s) && !SOFTWARE.test(s);
  return { gpu: s, discrete, render: discrete ? 'high' : 'medium', textures: discrete ? 'high' : 'medium' };
}

export function getTexPack(ctx) {
  if (!ctx.texpack) ctx.texpack = createTexPack(ctx);
  return ctx.texpack;
}

export function createTexPack(ctx) {
  const settings = ctx.settings?.define ? ctx.settings.define('textures', { ...TEXTURE_SETTINGS }) : { ...TEXTURE_SETTINGS };
  const params = ctx.params || (typeof location !== 'undefined' ? new URLSearchParams(location.search) : null);
  const forced = params?.get?.('tex') || null;
  const valid = (t) => t === 'proc' || TEXTURE_TIER_IDS.includes(t);
  let id = valid(forced) ? forced : valid(settings.tier) ? settings.tier : DEFAULT_TEXTURE_TIER;
  const listeners = [];
  const fetched = new Set();
  let pending = Promise.resolve();

  const api = {
    get id() {
      return id;
    },
    get tier() {
      return TEXTURE_TIERS[id];
    },
    ids: TEXTURE_TIER_IDS,
    fetched,
    /** The file of a photo target in the active (or the given) tier; kind: 'albedo' | 'normal' | 'orm'. */
    url(name, kind, tierId = id) {
      const t = TEXTURE_TIERS[tierId];
      if (t.pack === 'proc') {
        if (!PHOTO_LEGACY[name] || kind === 'orm') throw new Error(`texpack: no procedural ${name} ${kind}`);
        return `${PHOTO_LEGACY[name]}_${kind}.jpg`;
      }
      return `${BASE}${t.pack}/${name}_${kind}.jpg`;
    },
    bin(url) {
      fetched.add(url);
      return ctx.assets ? ctx.assets.bin(url) : fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: HTTP ${r.status}`))));
    },
    /** Switches the tier; the consumers load and swap in the background (see settled()). */
    set(next) {
      if (!valid(next)) throw new Error(`texpack: unknown tier ${next}`);
      if (next === id) return pending;
      id = next;
      if (TEXTURE_TIER_IDS.includes(next) && ctx.settings?.set && settings.tier !== next && !forced) ctx.settings.set('textures', 'tier', next);
      const tier = TEXTURE_TIERS[id];
      pending = Promise.allSettled(listeners.map((f) => Promise.resolve().then(() => f(next, tier)))).then((rs) => {
        for (const r of rs) if (r.status === 'rejected') console.error('texpack: switch failed', r.reason);
      });
      return pending;
    },
    onChange(fn) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    settled() {
      return pending;
    },
    recommend() {
      return recommendTiers(ctx.core?.rendererString || '');
    },
    /**
     * Compiles `standIn`'s material(s) for `scene` (lights, fog) without drawing (KHR_parallel_shader_compile: no
     * frame waits for the link). The stand-in is NOT added to the scene, so no frame can meet the half-built program.
     */
    async compile(renderer, standIn, camera, scene) {
      if (!renderer || !camera || !scene) return;
      // the program depends on the bound target (output colour space, tone mapping): compile for the pipeline's HDR
      // target the scene is drawn into, not for the canvas — else the first draw compiles the real variant
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(ctx.core?.pipeline?.target || null);
      let ready;
      try {
        ready = renderer.compileAsync(standIn, camera, scene);
      } finally {
        renderer.setRenderTarget(prev);
      }
      await ready;
    },
    /** Hands new textures to the GPU before the swap (their first draw would otherwise upload and build the mips). */
    async upload(renderer, textures) {
      if (!renderer?.initTexture) return;
      // one texture per frame: a 2048² array with its mips is a 60–110 MB upload; all at once stalled ~0.3 s
      for (const t of textures) {
        if (!t) continue;
        renderer.initTexture(t);
        if (typeof requestAnimationFrame === 'function') await new Promise((r) => requestAnimationFrame(() => r()));
      }
    },
  };
  // the settings screen writes textures.tier: follow it (a ?tex= QA override stays)
  ctx.settings?.onChange?.((section, key, value) => {
    if (section === 'textures' && key === 'tier' && !forced && value !== id && valid(value)) api.set(value);
  });
  return api;
}

/** The top scene of an object (or null while it is not in one). */
export function sceneOf(obj) {
  let o = obj;
  while (o && !o.isScene) o = o.parent;
  return o || null;
}

/** Decodes a JPG/PNG to RGBA bytes without colour or alpha processing (optionally resized to size²). */
export async function decodeImage(buf, type = 'image/jpeg', size = 0) {
  const opt = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  if (size) Object.assign(opt, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  const bmp = await createImageBitmap(new Blob([buf], { type }), opt);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const out = { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
  bmp.close();
  return out;
}
