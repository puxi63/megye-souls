// W-52a: the time of the road (TERV-2 7.6, "eső-éj"): the first entry is the RAINY DAY (okt. 18–19.), a rest or 18
// minutes of play bring the RAINY NIGHT (the orcs' and the wargs' night), and a wait at a fire by night ("Várakozás
// hajnalig") brings a short clear DAWN (40 s) — the stone-trolls' bane (Ú-4: 180 lit frames → stone) — before the
// rain comes back with the day. The moods live in the atmosphere's slots (this page's PRESETS): `morning` = the rainy
// day (daylight: the trolls turn to stone in it even under the clouds [értelmezés]), `night` = the rainy night,
// `dawn` = the clear dawn. The free cycle of 7.6 ("a set-piece után") is W-52b's.
//
//   applyRoadMoods()                       the page's presets (before createAtmosphere)
//   createRoadTime(ctx, { atmos, record, save, fixed })  → { story, slot, isNight(), isDay(), step(frame), onRest(),
//                                            waitInfo(fire), waitOptions(fire), wait(fire, to), set(story, s), debug() }
import { PRESETS } from '../../data/atmos.js';
import { LINES, TIME } from './data.js';

/** The rain's strength in the two rainy moods (src/fx/rain.js: 0..1). */
export const RAIN = Object.freeze({ day: 0.75, night: 0.6 });

/** The road's moods (TERV-2 7.6 / 12.1: wet greys #5a5f5a, the rain sky #6b7378; the night #1c2326, the moon behind the clouds #7f8fa8 0.2). */
export function applyRoadMoods() {
  Object.assign(PRESETS.morning, {
    label: 'Esős nap (Troll-vadon)',
    sky: { zenith: 0x5d666b, horizon: 0x8d969a, sunGlow: 0.05, stars: 0, moon: 0, clouds: 0.95 },
    light: { color: 0xb9c0c4, intensity: 0.9, el: 55, az: 200, shadow: 0, channel: 'none' },
    hemi: { sky: 0xa8b2b6, ground: 0x4a5240, intensity: 1.05 },
    fog: { color: 0x7d878a, intensity: 0.75, d0: 0.015, H: 20, r0: 0, scatter: 0.15, scatterPow: 4, clearR: 12, clearK: 0.6 },
    exposure: 1.12,
    lut: 'mist',
    mist: 0.18,
    rain: RAIN.day,
    maxDistance: null,
    glow: null,
  });
  Object.assign(PRESETS.night, {
    label: 'Esős éj (Troll-vadon)',
    sky: { zenith: 0x0c1215, horizon: 0x1c2326, sunGlow: 0.2, stars: 0, moon: 0.25, clouds: 0.95 },
    // W-68: more fill (effective ambient × 1.44), the same rain-night; the road's night palette in area.js
    light: { color: 0x8797b0, intensity: 0.5, el: 35, az: 160, shadow: 0, channel: 'moon' },
    hemi: { sky: 0x40506a, ground: 0x182018, intensity: 0.68 },
    fog: { color: 0x2a363e, intensity: 1.0, d0: 0.024, H: 8, r0: 2, scatter: 0.9, scatterPow: 8, clearR: 12, clearK: 0.6 },
    exposure: 1.75,
    lut: 'night',
    mist: 0.3,
    rain: RAIN.night,
    maxDistance: null,
  });
  // W-52b (TERV-2 7.6 "Tiszta, hideg délután", V07–V09, okt. 20 — the set-piece): the low sun #ffe0b0 at 20°, long
  // shadows, no fog, the river's mist; the cold blue water, golden light (the `noon` slot, unused by the road)
  Object.assign(PRESETS.noon, {
    label: 'Tiszta, hideg délután (a Brúinen völgye)',
    sky: { zenith: 0x6f93b8, horizon: 0xe8d6b8, sunGlow: 0.6, stars: 0, moon: 0, clouds: 0.2 },
    light: { color: 0xffe0b0, intensity: 2.6, el: 20, az: 235, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xb8c8d8, ground: 0x5a5a44, intensity: 0.85 },
    fog: { color: 0xc8d0d4, intensity: 0.45, d0: 0.004, H: 12, r0: 0, scatter: 0.4, scatterPow: 8 },
    exposure: 1.0,
    lut: 'noon',
    mist: 0.12,
    rain: 0,
    maxDistance: null,
    glow: null,
  });
  Object.assign(PRESETS.dawn, {
    label: 'Hajnal (Troll-vadon)',
    sky: { zenith: 0x56688a, horizon: 0xf0b48c, sunGlow: 0.9, stars: 0.05, moon: 0.1, clouds: 0.55 },
    light: { color: 0xffd2a0, intensity: 1.5, el: 9, az: 95, shadow: 1, channel: 'sun' },
    hemi: { sky: 0x9aa8c8, ground: 0x4a4434, intensity: 0.85 },
    fog: { color: 0xb8a08e, intensity: 0.8, d0: 0.01, H: 6, r0: 1, scatter: 0.7, scatterPow: 6, clearR: 14, clearK: 0.6 },
    exposure: 1.2,
    mist: 0.35,
    rain: 0,
    maxDistance: null,
  });
}

export function createRoadTime(ctx, { atmos, record, save, fixed = null }) {
  const T = record;
  const slotOf = (story) => TIME.slots[story] || 'morning';
  const stats = { nights: 0, dawns: 0, days: 0 };
  let dawnUntil = -1;
  let frameNow = 0;
  // the start: the saved story (a dawn left in the middle comes back as the day)
  if (!['rainDay', 'rainNight', 'dawn'].includes(T.story)) T.story = 'rainDay';
  if (T.story === 'dawn') T.story = 'rainDay';
  const QA_FIX = { day: 'rainDay', night: 'rainNight', dawn: 'dawn' };
  if (fixed && QA_FIX[fixed]) T.story = QA_FIX[fixed];
  atmos.setState(slotOf(T.story), 0);

  function set(story, seconds = 8) {
    if (story === T.story && atmos.time.state === slotOf(story)) return;
    T.story = story;
    if (story === 'rainDay') {
      T.t = 0;
      stats.days++;
    }
    if (story === 'rainNight') stats.nights++;
    if (story === 'dawn') {
      stats.dawns++;
      T.dawns = (T.dawns | 0) + 1;
      dawnUntil = frameNow + TIME.dawnS * 60;
    }
    if (!over) atmos.setState(slotOf(story), seconds); // (W-52b: not under the Bruinen's override)
    ctx.bus?.emit('road:time', { story, frame: frameNow });
    save?.();
  }

  // W-52b: the Bruinen's valley before the set-piece is always the clear cold afternoon of Oct 20 (TERV-2 7.6): an
  // override (the area sets it while the hero is east of the old edge) — the road's own cycle is kept and comes back
  let over = null;
  const api = {
    stats,
    /** W-52b: a fixed slot over the road's cycle (null: back to the cycle's slot). Not saved. */
    override(slot, seconds = 6) {
      if (slot === over) return;
      over = slot;
      atmos.setState(slot || slotOf(T.story), seconds);
      ctx.bus?.emit('road:time', { story: slot ? `override:${slot}` : T.story, frame: frameNow });
    },
    get overridden() {
      return over;
    },
    get story() {
      return T.story;
    },
    get slot() {
      return slotOf(T.story);
    },
    isNight: () => !over && T.story === 'rainNight',
    isDay: () => !!over || T.story !== 'rainNight',
    record: T,
    set,
    step(frame) {
      frameNow = frame;
      if (fixed) return;
      if (T.story === 'rainDay') {
        T.t = (T.t || 0) + 1 / 60;
        if (T.t >= TIME.nightAfterS) {
          set('rainNight', 20);
          ctx.text?.show?.('toast', LINES.waitSoon, { frames: 220 });
        }
      } else if (T.story === 'dawn' && dawnUntil >= 0 && frame >= dawnUntil) {
        dawnUntil = -1;
        set('rainDay', 15);
      }
    },
    /** A rest at a fire: by day the night falls (7.6 "pihenés … után"); the night stays night. */
    onRest() {
      if (fixed) return;
      if (T.story !== 'rainNight') set('rainNight', 0);
    },
    waitInfo() {
      if (fixed) return { ok: false, reason: 'A napszak most rögzített (QA).' };
      if (T.story !== 'rainNight') return { ok: false, reason: LINES.waitNo };
      return { ok: true, reason: '' };
    },
    waitOptions(fire) {
      if (!api.waitInfo(fire).ok) return null;
      return [{ id: 'dawn', label: LINES.waitDawn, done: LINES.waitDawnDone }];
    },
    /** The wait at a fire: 'dawn' (night only). Returns { ok, look }. */
    wait(fire, to = 'dawn') {
      if (!api.waitInfo(fire).ok || to !== 'dawn') return { ok: false };
      set('dawn', 0);
      return { ok: true, look: 'dawn' };
    },
    debug: () => ({ story: T.story, slot: slotOf(T.story), t: +(T.t || 0).toFixed(1), dawns: T.dawns | 0, state: atmos.time.state }),
  };
  return api;
}
