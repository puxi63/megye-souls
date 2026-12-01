// The active quality tier (TERV 7.3): one shared object every system reads. The render chain (pipeline.js) applies
// its own switches; other systems subscribe and pick their values from their src/data/quality/<system>.js table:
//
//   const q = ctx.core.pipeline.quality;          // (or createQuality() in a tool page)
//   const grass = q.pick(GRASS_TIERS);            // GRASS_TIERS = { low: {...}, medium: {...}, high: {...} }
//   q.onChange((id, tier) => { uniforms.uBladeRadius.value = q.pick(GRASS_TIERS).radius; });
//
// Rule for every system: a tier switch only changes uniforms, draw counts or buffer sizes — never a #define or a
// material property that changes the program (TERV 7.3: firstuse = 0 after a tier switch; qa/perf/firstuse.mjs checks).
import { DEFAULT_TIER, TIER_IDS, tierOf } from '../data/quality.js';

/**
 * @param {object} [o]
 * @param {object} [o.settings]  the game settings (core.quality is the stored tier); changes there are followed
 * @param {string} [o.tier]      an explicit start tier (URL ?quality= on QA pages), wins over the settings
 */
export function createQuality({ settings = null, tier = null } = {}) {
  const listeners = [];
  let id = TIER_IDS.includes(tier) ? tier : TIER_IDS.includes(settings?.core?.quality) ? settings.core.quality : DEFAULT_TIER;

  const api = {
    get id() {
      return id;
    },
    /** The render chain's tier object (src/data/quality.js). */
    get tier() {
      return tierOf(id);
    },
    ids: TIER_IDS,
    /** table[activeTier] (falls back to the medium entry). */
    pick(table) {
      return table[id] ?? table[DEFAULT_TIER];
    },
    /** Switches the tier; listeners run synchronously. Persisted through the settings when they are given. */
    set(next) {
      if (!TIER_IDS.includes(next)) throw new Error(`quality: unknown tier ${next}`);
      if (next === id) return;
      id = next;
      for (const f of listeners.slice()) f(id, tierOf(id));
      if (settings && settings.core?.quality !== next) settings.set('core', 'quality', next);
    },
    /** fn(id, tier) after every switch; returns an unsubscribe function. */
    onChange(fn) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    /**
     * The first-start choice (TERV 7.3, K-12): from the GPU ms per frame measured at "medium" in the 3 s probe scene,
     * or from the missed-frame share when no timer query exists. Returns a tier id; the caller decides to apply it.
     */
    suggest({ gpuMs = null, missedShare = null } = {}) {
      if (gpuMs != null) return gpuMs <= 10.5 ? 'high' : gpuMs <= 14.5 ? 'medium' : 'low';
      if (missedShare != null) return missedShare < 0.02 ? 'medium' : 'low';
      return DEFAULT_TIER;
    },
  };
  // The settings screen (W-21) writes core.quality; follow it.
  settings?.onChange?.((section, key, value) => {
    if (section === 'core' && key === 'quality' && value !== id && TIER_IDS.includes(value)) api.set(value);
  });
  return api;
}
