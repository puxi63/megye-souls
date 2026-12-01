// W-42: the Shire's story-driven time of day (TERV-2 3.5; the TERV 3.8 machine's pattern — src/world/time.js keeps
// blending its five slots over 20 s, this module decides which LOOK the page shows and puts that look's preset into
// the slot it uses):
//
//   Éj I (the prologue) ─(the Water's bridge, M04 → M05)─► Hajnal (40 s) ─► Reggel / Dél ─(M07)─► Esős délután
//   ─(the M08 forest edge)─► Alkony ─(the Gildor clearing)─► Éj II ─(the rest at TM-3, "Várakozás reggelig",
//   compulsory)─► Reggel 2 / Dél 2 ─(M12 the causeway)─► Ködös alkony ─(the ferry's 40 m)─► Ködös éj (the boss)
//   ─(the boss withdrew / fell: event 'bossDone')─► the FREE CYCLE: 1 game day = 48 min, the rest menu's
//   "Várakozás reggelig" / "Várakozás estig".
//
// The story keeps its furthest state (`story`, saved); the LOOK is that state's, except: in 'rain' the shower stays
// over M07 (TERV-2 3.5 "Eső: csak M07"): outside it the day look [értelmezés — W-40c's behaviour]; the W-58 E-3 oath
// ("mindig éjjel") shows the night look whatever the story; `&time=<look>` fixes a look (QA). A story step whose zone is
// not built yet (M08 …) waits for it (ZONES.built in population.js).
//
// The slots of the page's atmosphere (src/data/atmos.js STATE_IDS): night (Éj I / Éj II / Ködös éj / the free night),
// dawn, morning (Reggel / Reggel 2), mist (Esős délután / Ködös alkony), noon (Alkony). A look's preset is written into
// its slot (atmos.setPreset) only while that slot's weight is ~0 — no pop; the drovers' night (`time.state === 'night'`)
// and the areas' night tests (`weights.night`) keep working.
//
// The rain (3.5): only M07 in the story and 15 % of the free days (12–17 h); the torch burns 1.5× faster but does not
// go out (`hero.fighter.torchBurnMul`, combat.js), the lantern is untouched; the hearing × 0.8 for the hero and the
// enemies (`hero.fighter.noiseMul`: the brains' hearing radii; the hero's scripted cues × 0.8 — `ctx.weather`).
// The wind from the west (grass.setWind per look). The fog places (FOG_PLACES) are data for the later zones.
//
// SAVE (additive, no version bump): state.world.shire.time = { v, story, free: { clock, day } } (newTimeRecord). A W-40c
// save without it starts from its progress (stage, Bywater, M07 reached).
import { PRESETS } from '../../data/atmos.js';

/** The order of the story states. */
export const STORY = Object.freeze(['night1', 'dawn', 'day', 'rain', 'dusk', 'night2', 'day2', 'mistyDusk', 'mistyNight', 'free']);
export const storyIdx = (s) => STORY.indexOf(s);

const hex = (h) => h;
/**
 * The looks (TERV-2 3.5 table): the slot, the preset (src/data/atmos.js format; null = the page's own slot preset made
 * by area.js / greenhill.js), the rain, the wind, the night flag, the Hungarian label.
 */
export const LOOKS = Object.freeze({
  night1: Object.freeze({ id: 'night1', hu: 'Éj I', slot: 'night', preset: null, rain: 0, wind: 0.7, night: true }),
  dawn: Object.freeze({ id: 'dawn', hu: 'Hajnal', slot: 'dawn', preset: null, rain: 0, wind: 0.6, night: false }),
  day: Object.freeze({ id: 'day', hu: 'Reggel / Dél', slot: 'morning', preset: null, rain: 0, wind: 1.0, night: false }),
  rain: Object.freeze({ id: 'rain', hu: 'Esős délután', slot: 'mist', preset: null, rain: 0.85, wind: 1.6, night: false }),
  dusk: Object.freeze({
    id: 'dusk', hu: 'Alkony', slot: 'noon', rain: 0, wind: 0.8, night: false,
    preset: Object.freeze({
      label: 'Alkony (Megye)',
      sky: { zenith: hex(0x4a4f7c), horizon: hex(0xf09a6a), sunGlow: 1.0, stars: 0.05, moon: 0.1, clouds: 0.45 },
      // W-40g: the sun 8° → 16° (the W-40e review: at 8° the long shadows over the low-poly hill facets made the Woody End
      // edge a dark mass); still low and warm from the west, the shadows still long (≈ 3.5 × the height)
      light: { color: 0xff9f6a, intensity: 1.6, el: 21, az: 260, shadow: 1, channel: 'sun' }, // (W-40g 8° → 16°; user 2026-11-26: 21° so the forest edge reads)
      hemi: { sky: 0x9a8cb0, ground: 0x4a3c30, intensity: 0.75 },
      fog: { color: 0xb8907e, intensity: 0.75, d0: 0.006, H: 6, r0: 1.5, scatter: 0.9, scatterPow: 6, clearR: 12, clearK: 0.6 },
      exposure: 1.25, lut: 'dawn', mist: 0.25, rain: 0, maxDistance: null, glow: null,
    }),
  }),
  night2: Object.freeze({
    id: 'night2', hu: 'Éj II', slot: 'night', rain: 0, wind: 0.6, night: true,
    preset: Object.freeze({
      label: 'Éj II (Megye)',
      sky: { zenith: 0x0a1330, horizon: 0x16223a, sunGlow: 0.45, stars: 1, moon: 1, clouds: 0.2 },
      // W-68 (the user: "túlságosan sötét van, a road alig látszik"): more moon / sky fill (effective ambient × 1.47),
      // still a cool night well under the dusk's
      light: { color: 0xa4b8dc, intensity: 0.5, el: 42, az: 160, shadow: 1, channel: 'moon' },
      hemi: { sky: 0x3e5076, ground: 0x181c20, intensity: 0.5 },
      fog: { color: 0x2a3440, intensity: 1.0, d0: 0.014, H: 1.5, r0: 1.5, scatter: 1.0, scatterPow: 8, clearR: 10, clearK: 0.6 },
      exposure: 1.7, lut: 'night', mist: 0.3, rain: 0, maxDistance: null, glow: null,
    }),
  }),
  day2: Object.freeze({
    id: 'day2', hu: 'Reggel 2 / Dél 2', slot: 'morning', rain: 0, wind: 0.9, night: false,
    preset: Object.freeze({
      label: 'Reggel 2 (Megye)',
      sky: { zenith: 0x92b4d2, horizon: 0xe6e2cc, sunGlow: 0.5, stars: 0, moon: 0, clouds: 0.55 },
      light: { color: 0xfff1d6, intensity: 2.7, el: 34, az: 120, shadow: 1, channel: 'sun' },
      hemi: { sky: 0xd0dce6, ground: 0x707a4a, intensity: 1.2 },
      fog: { color: 0xdfe4dc, intensity: 0.55, d0: 0.004, H: 12, r0: 0, scatter: 0.4, scatterPow: 8 },
      exposure: 1.0, lut: 'morning', mist: 0.08, rain: 0, maxDistance: null, glow: null,
    }),
  }),
  mistyDusk: Object.freeze({
    id: 'mistyDusk', hu: 'Ködös alkony', slot: 'mist', rain: 0, wind: 0.3, night: false,
    preset: Object.freeze({
      label: 'Ködös alkony (Megye)',
      sky: { zenith: 0x6c7676, horizon: 0xb09080, sunGlow: 0.3, stars: 0, moon: 0, clouds: 0.8 },
      light: { color: 0xe8a070, intensity: 0.9, el: 10, az: 255, shadow: 0, channel: 'none' }, // (W-40g: 4° → 10°: no shadow here, but the grazing light darkened the facets)
      hemi: { sky: 0x9aa6a6, ground: 0x3c4638, intensity: 0.95 },
      fog: { color: 0x8b9a9b, intensity: 0.85, d0: 0.05, H: 4, r0: 0, scatter: 0.3, scatterPow: 4, clearR: 10, clearK: 0.7 },
      exposure: 1.15, lut: 'mist', mist: 0.6, rain: 0, maxDistance: 110, glow: null,
    }),
  }),
  mistyNight: Object.freeze({
    id: 'mistyNight', hu: 'Ködös éj', slot: 'night', rain: 0, wind: 0.2, night: true,
    preset: Object.freeze({
      label: 'Ködös éj (Megye)',
      sky: { zenith: 0x080c14, horizon: 0x1a2228, sunGlow: 0.3, stars: 0.4, moon: 0.8, clouds: 0.6 },
      // W-68 (the user: "a ködös éj nagyon sötét, és a fekete Lovas nehezen látszik"): more fill (× 2.1), a thinner
      // and paler cool fog (d0 0.055 → 0.034: the 3/4 camera's 14 m keeps 62 % of a figure, was 46 %), so the black
      // Rider stands as a dark shape against the mist instead of dissolving into it; the far mist and maxDistance kept
      light: { color: 0x98acd0, intensity: 0.42, el: 30, az: 150, shadow: 1, channel: 'moon' },
      hemi: { sky: 0x3c4a5c, ground: 0x161c1e, intensity: 0.56 },
      fog: { color: 0x3c4a52, intensity: 1.0, d0: 0.034, H: 4, r0: 0, scatter: 1.0, scatterPow: 8, clearR: 10, clearK: 0.7 },
      exposure: 1.85, lut: 'night', mist: 0.6, rain: 0, maxDistance: 96, glow: null,
    }),
  }),
});
/** The look a story state shows (before the zone / oath / QA rules). */
export const STORY_LOOK = Object.freeze({ night1: 'night1', dawn: 'dawn', day: 'day', rain: 'rain', dusk: 'dusk', night2: 'night2', day2: 'day2', mistyDusk: 'mistyDusk', mistyNight: 'mistyNight', free: null });

/**
 * The story transitions (data; the area module fires the events). `zone`: the step needs that zone built; `at` / `r`:
 * a place trigger (map m); `inZone`: the hero inside a zone; `minX`: the M08 forest edge (x ≥ 760 inside M08).
 */
export const TRANSITIONS = Object.freeze([
  Object.freeze({ from: 'night1', to: 'dawn', event: 'bridge', seconds: 40, note: 'a Vízpart-híd déli vége (prologue.js)' }),
  Object.freeze({ from: 'dawn', to: 'day', event: 'bywater', seconds: 20, note: 'Vízpart (bywater.js), vagy a hajnal 40 s-a után' }),
  Object.freeze({ from: 'day', to: 'rain', event: 'm07', seconds: 20, inZone: 'M07', note: 'belépés a Zöld-dombvidékre' }),
  Object.freeze({ from: 'rain', to: 'dusk', event: 'forestEdge', seconds: 20, zone: 'M08', inZone: 'M08', minX: 760, note: 'az M08 erdőszél' }),
  Object.freeze({ from: 'dusk', to: 'night2', event: 'gildor', seconds: 20, zone: 'M08', at: Object.freeze([880, 250]), r: 20, note: 'a Gildor-tisztás' }),
  Object.freeze({ from: 'night2', to: 'day2', event: 'restTM3', seconds: 0, zone: 'M08', note: 'pihenés a TM-3-nál: „Várakozás reggelig” (kötelező)' }),
  Object.freeze({ from: 'day2', to: 'mistyDusk', event: 'causeway', seconds: 20, zone: 'M12', inZone: 'M12', note: 'a töltés' }),
  Object.freeze({ from: 'mistyDusk', to: 'mistyNight', event: 'ferry', seconds: 20, zone: 'M13', at: Object.freeze([1215, 360]), r: 40, note: 'a stég 40 m-es körzete' }),
  Object.freeze({ from: 'mistyNight', to: 'free', event: 'bossDone', seconds: 20, note: 'a főellenség elvonult / legyőzve (W-43 hívja)' }),
]);

/** The free cycle (TERV-2 3.5: 1 day = 48 min; the rest "Reggel" / "Este"; the rain 15 % — of the day's 12–17 h). */
export const FREE = Object.freeze({
  dayMinutes: 48,
  dawnAt: 5, dayAt: 5.5, duskAt: 17.5, nightAt: 20,
  rainChance: 0.15, rainFrom: 12, rainTo: 17,
  morning: 7, evening: 18.5,
});
/** Game hours per real second in the free cycle. */
export const HOURS_PER_S = 24 / (FREE.dayMinutes * 60);

/** TERV-2 3.5 "Köd-helyek" — data for the zones that bring them (the Water at night is in the Éj I / Éj II presets). */
export const FOG_PLACES = Object.freeze([
  Object.freeze({ id: 'water-night', zone: 'M04', looks: Object.freeze(['night1', 'night2', 'mistyNight']), d0: 0.03, H: 2, note: 'a Víz fölött éjjel (az Éj I preset köde, H 5 → W-35 vízpára)' }),
  Object.freeze({ id: 'woody-end-ground', zone: 'M08', looks: Object.freeze(['dusk', 'night2', 'mistyDusk', 'mistyNight']), d0: 0.02, H: 1.5, note: 'Erdővég talajköde alkonytól (W-40d)' }),
  Object.freeze({ id: 'marish-morning', zone: 'M10', looks: Object.freeze(['day2']), d0: 0.01, H: 3, note: 'a Mocsárvidék reggeli párája, délre eltűnik (W-40e)' }),
  Object.freeze({ id: 'marish-dusk', zone: 'M10', looks: Object.freeze(['dusk', 'mistyDusk']), d0: 0.02, H: 3, note: 'alkonytól (W-40e)' }),
  Object.freeze({ id: 'causeway-ferry', zone: 'M12', looks: Object.freeze(['mistyDusk', 'mistyNight']), d0: 0.05, H: 4, note: 'a töltés és a komp (W-40f, W-43)' }),
]);
/** The rain's effects (TERV-2 3.5). */
export const RAIN_FX = Object.freeze({ torchBurnMul: 1.5, hearMul: 0.8 });
/** `&time=` (QA / debug) → a fixed look (the W-40a…c values kept: night = Éj I, morning = the day, rain = the shower). */
export const FIXED_LOOK = Object.freeze({ night: 'night1', dawn: 'dawn', morning: 'day', rain: 'rain', dusk: 'dusk', night2: 'night2', day2: 'day2', mistyDusk: 'mistyDusk', mistyNight: 'mistyNight' });

export function newTimeRecord(story = 'night1') {
  return { v: 1, story, free: { clock: FREE.morning, day: 0 } };
}
/** The story of an older save without the record (its progress). */
export function storyFromProgress(W) {
  if (!W || W.stage !== 'done') return 'night1';
  if (W.greenhill?.reached) return 'rain';
  return 'day';
}

/** A tiny deterministic hash → [0, 1) (the free cycle's rain days). */
function h01(a, b) {
  let h = (Math.imul(a | 0, 2654435761) ^ Math.imul((b | 0) + 0x9e37, 1597334677)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** Is the free day `day` a rainy one (TERV-2 3.5: 15 %)? */
export const rainDay = (seed, day) => h01(seed, day) < FREE.rainChance;
/** The look of the free cycle at `clock` hours of day `day`. */
export function freeLook(clock, day, seed = 0) {
  const c = ((clock % 24) + 24) % 24;
  if (c >= FREE.nightAt || c < FREE.dawnAt) return 'night2';
  if (c < FREE.dayAt) return 'dawn';
  if (c >= FREE.duskAt) return 'dusk';
  if (rainDay(seed, day) && c >= FREE.rainFrom && c < FREE.rainTo) return 'rain';
  return 'day';
}
/**
 * The look of a moment (pure): { story, zone (the hero's), clock, day, seed, oathNight, fixed }.
 */
export function lookOf({ story, zone = null, clock = 7, day = 0, seed = 0, oathNight = false, fixed = null }) {
  if (fixed && LOOKS[fixed]) return fixed;
  let L = story === 'free' ? freeLook(clock, day, seed) : STORY_LOOK[story] || 'day';
  if (story === 'rain' && zone !== 'M07') L = 'day'; // the shower stays over the Green Hill Country
  if (oathNight && !LOOKS[L].night) L = 'night2'; // W-58 E-3: "mindig éjjel"
  return L;
}

/**
 * The runtime. o: { atmos, state (the save), hero, interiors?, grass?, zoneAt(x, y), zoneBuilt(id), oathNight(),
 * fixed (a FIXED_LOOK key or null), seed, save() }.
 */
export function createTimeStory(ctx, o) {
  const { atmos, state, hero } = o;
  const W = state.world.shire;
  const T = W.time && typeof W.time === 'object' ? W.time : (W.time = newTimeRecord(storyFromProgress(W)));
  if (!STORY.includes(T.story)) T.story = storyFromProgress(W);
  if (!T.free || typeof T.free !== 'object') T.free = { clock: FREE.morning, day: 0 };
  const fixed = o.fixed && FIXED_LOOK[o.fixed] ? FIXED_LOOK[o.fixed] : null;
  const seed = o.seed ?? 0;
  const R = { look: null, zone: null, raining: false, pendingSlot: null, frame: 0, qaRain: null };
  const stats = { looks: 0, presets: 0, deferred: 0, events: 0 };
  // which look's preset each slot holds now (the page's own presets at the start)
  const slotLook = { night: 'night1', dawn: 'dawn', morning: 'day', mist: 'rain', noon: null };
  const canSet = typeof atmos.setPreset === 'function';
  const qaSunEl = ctx.qa && ctx.params?.has?.('sunel') && Number.isFinite(+ctx.params.get('sunel')) ? +ctx.params.get('sunel') : null;
  const listeners = [];

  function ensurePreset(lookId, force = false) {
    const L = LOOKS[lookId];
    if (slotLook[L.slot] === lookId) return true;
    let p = L.preset || PAGE_PRESET[lookId];
    // W-40g QA only (`&qa=1&sunel=8`): the dusk / misty dusk sun at another elevation (the before / after shots)
    if (p && qaSunEl != null && (lookId === 'dusk' || lookId === 'mistyDusk')) p = { ...p, light: { ...p.light, el: qaSunEl } };
    if (!p || !canSet) {
      slotLook[L.slot] = lookId;
      return true;
    }
    const w = atmos.time.weights?.[L.slot] ?? 0;
    if (!force && w > 0.01) {
      stats.deferred++;
      return false;
    }
    atmos.setPreset(L.slot, p);
    slotLook[L.slot] = lookId;
    stats.presets++;
    return true;
  }
  // the page's own presets (area.js applyShireMoods / greenhill.js applyGreenhillMood) — copied before any rewrite
  const PAGE_PRESET = {
    night1: structuredClone(PRESETS.night),
    dawn: structuredClone(PRESETS.dawn),
    day: structuredClone(PRESETS.morning),
    rain: structuredClone(PRESETS.mist),
  };

  function applyLook(lookId, seconds, force = false) {
    const L = LOOKS[lookId];
    const ok = ensurePreset(lookId, force);
    R.pendingSlot = ok ? null : lookId;
    const prev = R.look;
    R.look = lookId;
    // the dawn holds 40 s and turns to the morning by itself (world/time.js) — the story follows it (step)
    atmos.time.set(L.slot, seconds, 'shire-story');
    const rain = R.qaRain != null ? R.qaRain : L.rain;
    atmos.setRain(rain, Math.max(0.01, seconds * 0.4));
    R.raining = rain > 0;
    o.grass?.setWind?.(L.wind);
    o.interiors?.setMoon?.(L.night ? 1 : 0);
    weather();
    stats.looks++;
    if (prev !== lookId) for (const f of listeners.slice()) f({ from: prev, to: lookId, seconds });
    ctx.bus?.emit?.('shire:time', { look: lookId, story: T.story, seconds });
  }
  function weather() {
    const rain = R.raining;
    const w = { rain, look: R.look, hearMul: rain ? RAIN_FX.hearMul : 1, torchBurnMul: rain ? RAIN_FX.torchBurnMul : 1, wind: LOOKS[R.look]?.wind ?? 1 };
    ctx.weather = w;
    const f = hero?.fighter;
    if (f) {
      f.torchBurnMul = w.torchBurnMul;
      f.noiseMul = w.hearMul;
    }
  }
  const lookNow = () => lookOf({ story: T.story, zone: R.zone, clock: T.free.clock, day: T.free.day, seed, oathNight: !!o.oathNight?.(), fixed });

  function setStory(to, seconds, why) {
    if (to === T.story) return false;
    const from = T.story;
    T.story = to;
    stats.events++;
    ctx.bus?.emit?.('shire:story', { from, to, why });
    const want = lookNow();
    if (want !== R.look) applyLook(want, seconds);
    o.save?.();
    return true;
  }
  /** A story event (the modules call it): moves on when the current state has that transition and its zone exists. */
  function event(name, seconds = null) {
    const tr = TRANSITIONS.find((t) => t.from === T.story && t.event === name);
    if (!tr) return false;
    if (tr.zone && !o.zoneBuilt(tr.zone)) return false;
    return setStory(tr.to, seconds ?? tr.seconds, name);
  }
  /** The place / zone triggers of the transitions. */
  function triggers(x, y) {
    for (const tr of TRANSITIONS) {
      if (tr.from !== T.story || !(tr.inZone || tr.at)) continue;
      if (tr.zone && !o.zoneBuilt(tr.zone)) continue;
      if (tr.event === 'm07' && W.stage !== 'done') continue;
      let hit = false;
      if (tr.inZone) hit = R.zone === tr.inZone || o.zoneAt?.(x, y) === tr.inZone;
      if (hit && tr.minX != null) hit = x >= tr.minX;
      if (tr.at) hit = Math.hypot(x - tr.at[0], y - tr.at[1]) <= tr.r;
      if (hit) return setStory(tr.to, tr.seconds, tr.event);
    }
    return false;
  }

  // --- the start: the look at once (behind the loading screen a slot's preset may be swapped while in use) -----------
  ensurePreset('dusk', true);
  R.zone = o.zoneAt?.(hero.actor.x, -hero.actor.z) ?? null;
  applyLook(lookNow(), 0, true);

  const api = {
    record: T,
    R,
    stats,
    get story() {
      return T.story;
    },
    get look() {
      return R.look;
    },
    get raining() {
      return R.raining;
    },
    get fixed() {
      return fixed;
    },
    /** The night population / configs: the look's night flag (the slot weights follow it over 20 s). */
    isNight() {
      return !!LOOKS[R.look]?.night;
    },
    event,
    onChange(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },
    /** W-43: the boss withdrew / fell → the free cycle starts in the morning after it. */
    startFree() {
      if (T.story === 'free') return false;
      T.free.clock = FREE.morning;
      T.story = 'mistyNight';
      return event('bossDone');
    },
    /** QA: force the shower on / off (null: the look's own). */
    qaRain(on) {
      R.qaRain = on == null ? null : on ? LOOKS.rain.rain : 0;
      applyLook(R.look, 1);
    },
    /** QA / debug: set the story state directly. */
    setStory: (s, seconds = 0) => STORY.includes(s) && setStory(s, seconds, 'qa'),
    /** The rest menu's "Várakozás" rows (W-42: the free cycle "Reggel" / "Este"; the story's compulsory TM-3 wait). */
    waitInfo(fire) {
      if (fixed) return { ok: false, reason: 'A napszak most rögzített (QA).' };
      if (T.story === 'free') return { ok: true, reason: '' };
      if (T.story === 'night2' && fire === 'TM-3') return { ok: true, reason: '' };
      return { ok: false, reason: 'A Megyében a napszak a történettel halad.' };
    },
    waitOptions(fire) {
      if (!api.waitInfo(fire).ok) return null;
      if (T.story === 'free') return [{ id: 'morning', label: 'Várakozás reggelig', done: 'Reggel van.' }, { id: 'evening', label: 'Várakozás estig', done: 'Esteledik.' }];
      return [{ id: 'morning', label: 'Várakozás reggelig', done: 'Pirkad.' }];
    },
    /** Waits at a fire: 'morning' | 'evening'. Returns { ok, look }. */
    wait(fire, to = 'morning') {
      if (!api.waitInfo(fire).ok) return { ok: false };
      if (T.story === 'night2') {
        event('restTM3');
        return { ok: true, look: R.look };
      }
      const target = to === 'evening' ? FREE.evening : FREE.morning;
      if (T.free.clock >= target) T.free.day++;
      T.free.clock = target;
      const want = lookNow();
      applyLook(want, 2, true);
      o.save?.();
      return { ok: true, look: want };
    },
    step(frame) {
      R.frame = frame;
      if (T.story === 'free' && !fixed) {
        T.free.clock += HOURS_PER_S / 60;
        if (T.free.clock >= 24) {
          T.free.clock -= 24;
          T.free.day++;
        }
      }
      // the dawn of the story turns into the day with the machine's own 40 s hold
      if (T.story === 'dawn' && atmos.time.state === 'morning' && !fixed) setStory('day', 20, 'dawn-over'); // (re-aims the running 20 s blend: no snap)
      if (frame % 15 !== 0) return;
      const x = hero.actor.x;
      const y = -hero.actor.z;
      R.zone = o.zoneAt?.(x, y) ?? null;
      if (!fixed) triggers(x, y);
      const want = lookNow();
      if (want !== R.look) applyLook(want, LOOKS[want].slot === 'dawn' ? 40 : ctx.qa ? 1 : 20);
      else if (R.pendingSlot) ensurePreset(R.pendingSlot) && (R.pendingSlot = null);
      if (frame % 60 === 0) weather();
    },
    debug: () => ({ story: T.story, look: R.look, zone: R.zone, raining: R.raining, fixed, clock: +T.free.clock.toFixed(2), day: T.free.day, slot: { ...slotLook }, pending: R.pendingSlot, stats: { ...stats }, weather: ctx.weather ? { ...ctx.weather } : null }),
  };
  return api;
}
