// What a hit shows ON a character and on the screen (TERV 4.9, 4.6; W-10):
// - the hit flash: the victim's emissive rim (the W-03 character shader's uniform) set to a level on the contact frame
//   and eased to 0 — light 6 f, heavier hits a little brighter and longer, a stance break WHITE for 10 f (JK-19b);
//   tinted by what the victim is made of (cold blue-white on the undead, warm on straw and on men);
// - the damage vignette: when the hero is hurt, the W-09 composite's red vignette (pipeline.params.damage) for 12 f,
//   stronger when the poise broke (TERV 4.6: at least 4 f at full);
// - the stance warning (JK-19b): while an enemy's stance is under 25 % it sways at 1 Hz (an additive pose on the
//   spine, chest and neck — the W-04 additive layer; a flinch takes the layer for its 16 f and the sway returns).
//
//   const F = createFlash({ getPipeline: () => ctx.core.pipeline });
//   F.step();                                   // first thing in the feel step: every running flash advances
//   F.hit(handle, 'heavy', 'undead');           // handle: the actor (src/actors/actor.js) — its .flash is driven
//   F.damage(0.8, 12);  F.sway(handle, true);
// The actor's own minimal flash (actor.js hitFlash, FLASH 0.9 / 8 f) is overridden while one of these runs.

/** Flash level and length by hit class (TERV 4.9: emissive → 0 over 6 f; stance break: white, 10 f). The levels are tuned on the
 * stills: at 1.0 the whole figure washed out in the HDR chain's bloom. */
export const HIT_FLASH = Object.freeze({
  light: Object.freeze({ level: 0.28, frames: 6, pop: 2.0 }),
  heavy: Object.freeze({ level: 0.42, frames: 8, pop: 1.8 }),
  charged: Object.freeze({ level: 0.6, frames: 10, pop: 1.5 }),
  critical: Object.freeze({ level: 0.65, frames: 10, pop: 1.5 }),
  stanceBreak: Object.freeze({ level: 1.1, frames: 10, color: 0xffffff }),
  taken: Object.freeze({ level: 0.3, frames: 6, pop: 1.3 }),
  takenHeavy: Object.freeze({ level: 0.45, frames: 8, pop: 1.3 }),
});

/**
 * W-10c (K-42): the "pop" — the first POP_FRAMES of a flash shine at level × pop (the white hit frame of the juice
 * talks), then the old envelope takes over from `level`. A row without `pop` has none.
 */
export const POP_FRAMES = 2;

/** The level of a flash row at `age` frames (the pop, then flashCurve). */
export function flashLevel(def, age) {
  if (age < POP_FRAMES && def.pop) return def.level * def.pop;
  return def.level * flashCurve(age, def.frames);
}

/** Flash tint by the victim's surface. */
export const FLASH_COLOR = Object.freeze({ undead: 0xcfe2ff, straw: 0xffe2b0, flesh: 0xffd9c4, metal: 0xfff0d0, shield: 0xffe8c0, stone: 0xffffff });

/** The hero's damage vignette (TERV 4.9: 12 f in the composite pass; 4.6: poise break ≥ 4 f). */
export const VIGNETTE = Object.freeze({ light: 0.5, heavy: 0.85, poiseBreak: 1.0, frames: 12, hold: 4 });

/** The flash envelope: 1 on the contact frame, eased to 0 at `frames`. */
export function flashCurve(age, frames) {
  if (age >= frames) return 0;
  const u = 1 - age / frames;
  return u * Math.sqrt(u);
}

/** The 1 Hz stance sway (JK-19b): an additive, looping clip made in code (60 f; spine / chest / neck sideways). */
export const SWAY_CLIP = Object.freeze({
  name: 'fx_stance_sway', rig: 'humanoid27', fps: 60, frames: 60, loop: true, events: [],
  keys: {
    spine: [[0, [0, 0, 0], 'smooth'], [15, [2.5, 0, 4.5], 'smooth'], [30, [0, 0, 0], 'smooth'], [45, [2.5, 0, -4.5], 'smooth'], [60, [0, 0, 0]]],
    chest: [[0, [0, 0, 0], 'smooth'], [18, [1.5, 1.5, 3.5], 'smooth'], [33, [0, 0, 0], 'smooth'], [48, [1.5, -1.5, -3.5], 'smooth'], [60, [0, 0, 0]]],
    neck: [[0, [0, 0, 0], 'smooth'], [20, [3, 0, -3], 'smooth'], [35, [0, 0, 0], 'smooth'], [50, [3, 0, 3], 'smooth'], [60, [0, 0, 0]]],
  },
});

const SLOTS = 12;

export function createFlash({ getPipeline = () => null, lib = null, pop = true } = {}) {
  // W-10c: pop = false → the W-10 envelope only (the `&w10c=0` A/B page)
  const levelOf = (def, age) => (!def ? 0 : pop ? flashLevel(def, age) : def.level * flashCurve(age, def.frames));
  const slots = [];
  for (let i = 0; i < SLOTS; i++) slots.push({ handle: null, level: 0, frames: 0, age: 0, def: null });
  const vig = { level: 0, frames: 0, age: 0, hold: 0, on: false };
  const stats = { hits: 0, lastFrameHit: -1, damage: 0, sways: 0 };
  let swayReady = false;

  function ensureSway() {
    if (swayReady) return true;
    if (!lib) return false;
    if (!lib.has(SWAY_CLIP.name)) lib.add(JSON.parse(JSON.stringify(SWAY_CLIP)));
    swayReady = true;
    return true;
  }

  const api = {
    slots,
    stats,
    vignette: vig,
    /** Starts (or restarts) the flash of an actor handle. kind: a HIT_FLASH key; surface: a FLASH_COLOR key. */
    hit(handle, kind = 'light', surface = 'undead', frame = -1) {
      if (!handle || handle.removed) return;
      const def = HIT_FLASH[kind] || HIT_FLASH.light;
      let sl = null;
      for (let i = 0; i < SLOTS; i++) if (slots[i].handle === handle) sl = slots[i];
      if (!sl) for (let i = 0; i < SLOTS && !sl; i++) if (!slots[i].handle) sl = slots[i];
      if (!sl) sl = slots[0];
      // a weaker hit never dims a stronger flash that is still brighter
      const cur = sl.handle === handle && sl.def ? levelOf(sl.def, sl.age) : 0;
      const start = levelOf(def, 0);
      if (cur > start) return;
      sl.handle = handle;
      sl.level = def.level;
      sl.frames = def.frames;
      sl.def = def;
      sl.age = 0;
      handle.flash = start;
      const cu = handle.material?.userData?.character;
      if (cu) cu.setHitFlash(start, def.color ?? FLASH_COLOR[surface] ?? FLASH_COLOR.undead);
      handle._flashShown = start;
      stats.hits++;
      stats.lastFrameHit = frame;
    },
    /** The current flash level of a handle (QA). */
    levelOf(handle) {
      for (let i = 0; i < SLOTS; i++) if (slots[i].handle === handle) return levelOf(slots[i].def, slots[i].age);
      return 0;
    },
    /** The hero was hurt: the red vignette at `level` (0…1), held `hold` frames, gone after `frames`. */
    damage(level, frames = VIGNETTE.frames, hold = 0) {
      const cur = vig.on ? vig.level * (vig.age <= vig.hold ? 1 : Math.max(0, 1 - (vig.age - vig.hold) / Math.max(1, vig.frames - vig.hold))) : 0;
      if (level < cur) return;
      vig.level = level;
      vig.frames = frames;
      vig.hold = hold;
      vig.age = 0;
      vig.on = true;
      const p = getPipeline();
      if (p && p.params) p.params.damage = level;
      stats.damage++;
    },
    /** The stance sway of an enemy on / off (JK-19b). Safe to call every step. */
    sway(handle, on) {
      const anim = handle?.anim;
      if (!anim || !anim.additive) return false;
      const ad = anim.additive;
      const mine = ad.clip && ad.clip.name === SWAY_CLIP.name;
      if (on) {
        if (!ensureSway()) return false;
        // the additive layer is shared with the flinch: wait until it is free, then (re)start
        if (mine && ad.target > 0) return true;
        if (ad.clip && !mine && (ad.w > 0 || ad.target > 0)) return false;
        anim.playAdditive(SWAY_CLIP.name, { fade: 12, once: false });
        stats.sways++;
        return true;
      }
      if (mine && ad.target > 0) anim.playAdditive(null);
      return false;
    },
    /** One sim step: every running flash and the vignette advance. Call BEFORE this step's new hits. */
    step() {
      for (let i = 0; i < SLOTS; i++) {
        const sl = slots[i];
        const h = sl.handle;
        if (!h) continue;
        sl.age++;
        if (h.removed || sl.age >= sl.frames) {
          if (!h.removed) h.flash = 0;
          sl.handle = null;
          sl.def = null;
          continue;
        }
        h.flash = levelOf(sl.def, sl.age);
      }
      if (vig.on) {
        vig.age++;
        let v = 0;
        if (vig.age <= vig.hold) v = vig.level;
        else if (vig.age < vig.frames) v = vig.level * (1 - (vig.age - vig.hold) / (vig.frames - vig.hold));
        else vig.on = false;
        const p = getPipeline();
        if (p && p.params) p.params.damage = v;
      }
    },
  };
  return api;
}
