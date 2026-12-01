// Display LUTs (TERV 7.1 / 7.6): 32³ RGBA8 3D textures holding the whole HDR → display transform of a zone or
// time-of-day state — AgX tone mapping, sRGB encoding and the colour grade — indexed by the log2 of the HDR colour
// (shaders/composite.glsl.js: the shaper, bakeDisplayLut()). Baked by tools/lutbake into assets/luts/<name>.bin
// (index.json lists them); the neutral one (plain AgX + sRGB) is baked here at start-up, no fetch. The composite blends
// two LUTs during a transition (2 s by default; the W-12 time-of-day state machine passes its own 20 s).
//
//   const lut = ctx.core.pipeline.lut;
//   await lut.preload(['morning', 'mist', 'night', 'barrow']);   // behind the loading screen
//   lut.set('mist', 2);                                           // blend over 2 s
//
// Binary layout: size³ texels, RGBA8, red fastest, then green, then blue (Data3DTexture x = r, y = g, z = b).
import * as THREE from 'three';
import { bakeDisplayLut, LUT_SIZE } from './shaders/composite.glsl.js';
import { styleLutFolder } from './style.js';

export { LUT_SIZE };

export function createLutTexture(data, size = LUT_SIZE) {
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** The folder of the baked LUTs, relative to this module (works from the game page and from QA pages alike). */
export const LUT_BASE = new URL('../../assets/luts/', import.meta.url).href;

// W-30: the stylized style reads its own baked set (assets/luts/stylized/<name>.bin: the zone grade + the stylized
// split tone, tools/lutbake --style), resolved at creation (the style is fixed before the pipeline is made).
export function createLuts({ base = null, fetchFn = (u) => fetch(u), renderer = null } = {}) {
  base = base ?? `${LUT_BASE}${styleLutFolder()}`;
  const textures = new Map([['neutral', createLutTexture(bakeDisplayLut())]]);
  // upload at load time, not at the first composite that uses it
  renderer?.initTexture(textures.get('neutral'));
  const loading = new Map();
  const uniforms = {
    uLutA: { value: textures.get('neutral') },
    uLutB: { value: textures.get('neutral') },
    uLutMix: { value: 0 },
  };
  let a = 'neutral';
  let b = 'neutral';
  let t = 0;
  let dur = 0;

  async function load(name) {
    if (textures.has(name)) return textures.get(name);
    if (!loading.has(name)) {
      loading.set(name, (async () => {
        const r = await fetchFn(`${base}${name}.bin`);
        if (!r.ok) throw new Error(`lut: ${name}.bin → ${r.status}`);
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.length !== LUT_SIZE ** 3 * 4) throw new Error(`lut: ${name}.bin has ${buf.length} bytes, expected ${LUT_SIZE ** 3 * 4}`);
        const tex = createLutTexture(buf);
        renderer?.initTexture(tex);
        textures.set(name, tex);
        api.onLoaded?.(tex);
        return tex;
      })());
    }
    return loading.get(name);
  }

  const api = {
    /** The folder the LUT files come from (W-30: assets/luts/stylized/ for the stylized style). */
    base,
    uniforms,
    textures,
    /** Set by the pipeline: draws one pixel with a freshly loaded LUT (the first sampling of a 3D texture stalled a
     *  frame by ~40 ms on ANGLE/D3D11, measured; this moves it to the load). */
    onLoaded: null,
    get current() {
      return dur > 0 && t < dur ? b : a;
    },
    load,
    /** Loads several LUTs (call behind the loading screen; the pipeline uploads them in its warm-up). */
    preload(names) {
      return Promise.all(names.map(load));
    },
    /**
     * Switches to the named LUT over `seconds` (0 = at once). A LUT not loaded yet is loaded first; the switch
     * happens when it arrives.
     */
    async set(name, seconds = 2) {
      const tex = await load(name);
      if (name === b && dur > 0) return;
      if (name === a && !(dur > 0 && t < dur)) return;
      // mid-transition: continue from whichever end dominates (a small step, never a pop to an unrelated LUT)
      if (dur > 0 && t < dur && t / dur > 0.5) a = b;
      b = name;
      uniforms.uLutA.value = textures.get(a);
      uniforms.uLutB.value = tex;
      t = 0;
      dur = Math.max(0, seconds);
      uniforms.uLutMix.value = dur > 0 ? 0 : 1;
      if (dur === 0) api.update(0);
    },
    /** Advances the blend (seconds of real time). */
    update(dtS) {
      if (a === b) return;
      t += dtS;
      const k = dur > 0 ? Math.min(1, t / dur) : 1;
      uniforms.uLutMix.value = k * k * (3 - 2 * k);
      if (k >= 1) {
        a = b;
        uniforms.uLutA.value = textures.get(a);
        uniforms.uLutMix.value = 0;
        dur = 0;
      }
    },
  };
  return api;
}
