// The time-of-day / weather state machine (TERV 3.8; W-12). Plain JS without three, steppable from the fixed 60 Hz
// simulation (node tests run it directly).
//
//   Reggel (morning) ──(within 60 m of the saucer, Z08)──► Dél (noon)
//   Reggel / Dél ──(the saucer trap: trap()  OR  first entry into Z11)──► Ködös délután (mist)   [once: flags.mistDone
//                                                                                                   for the Z11 entry]
//   Ködös délután ──(crossing the two leaning stones northwards, Z12; darkness in 1.5 s)──► Éjszaka (night)
//   Éjszaka ──(banish()  OR  waitForDawn(), the latter only after the banishing)──► Hajnal (dawn, 40 s) ──► Reggel
//
// Every change blends over 20 s (TERV 3.8: fog, light, LUT and the soundscape together); the two stones 1.5 s. The
// blend is a set of weights over the states: a change in the middle of a blend starts from the current mix (no pop).
//
//   const time = createTimeOfDay({ state: 'morning' });
//   time.step(1 / 60);                     // every simulation step (TERV 8.1: last, "napszak/triggerek")
//   time.updatePlayer(x, y);               // map metres of the player (x east, y north): the position triggers
//   time.trap(); time.banish(); time.waitForDawn();   // story events (W-20c, W-24b, the rest menu of W-19)
//   time.state / time.weights / time.blend / time.local.valleyEvening / time.flags
//   time.onChange(({ from, to, seconds, cause }) => …)   // W-23 sound, W-20c enemy lists
//   time.save() → { state, flags };  time.load(saved)   // W-19
import { BLEND_S, DAWN_HOLD_S, STATE_IDS, TRIGGERS, TWO_STONES_S } from '../data/atmos.js';

const smooth = (k) => k * k * (3 - 2 * k);

/** Weight of a point inside a rectangle with a soft border of `fade` metres outside it (1 inside, 0 beyond). */
export function rectWeight(x, y, r) {
  const dx = Math.max(r.x[0] - x, 0, x - r.x[1]);
  const dy = Math.max(r.y[0] - y, 0, y - r.y[1]);
  const d = Math.hypot(dx, dy);
  return d <= 0 ? 1 : 1 - smooth(Math.min(1, d / r.fade));
}

/**
 * Did the step (x0, y0) -> (x1, y1) cross the gate segment a-b in the +y direction (northwards)? The gate is the
 * horizontal gap between the two stones (y = a[1]); `margin` widens it on both sides.
 */
export function crossedGateNorth(x0, y0, x1, y1, gate) {
  const gy = gate.a[1];
  if (!(y0 < gy && y1 >= gy)) return false;
  const t = (gy - y0) / (y1 - y0);
  const x = x0 + (x1 - x0) * t;
  return x >= Math.min(gate.a[0], gate.b[0]) - gate.margin && x <= Math.max(gate.a[0], gate.b[0]) + gate.margin;
}

/**
 * @param {object} [o]
 * @param {string} [o.state]       start state (default 'morning')
 * @param {object} [o.triggers]    trigger geometry (default src/data/atmos.js TRIGGERS)
 * @param {object} [o.bus]         the event bus (core/events.js): emits 'atmos:state' { from, to, seconds, cause }
 */
export function createTimeOfDay(o = {}) {
  const T = o.triggers || TRIGGERS;
  const bus = o.bus || null;
  const listeners = [];
  let state = STATE_IDS.includes(o.state) ? o.state : 'morning';
  // blend: start weights, target state, elapsed / duration (seconds)
  const weights = Object.fromEntries(STATE_IDS.map((s) => [s, s === state ? 1 : 0]));
  let w0 = { ...weights };
  let dur = 0;
  let t = 0;
  let cause = 'start';
  let from = state;
  // dawn hold timer (seconds since the dawn transition began)
  let dawnT = 0;
  const flags = { mistDone: state === 'mist' || state === 'night', banished: false };
  const local = { valleyEvening: 0 };
  let px = null;
  let py = null;

  function recompute() {
    const k = dur > 0 ? smooth(Math.min(1, t / dur)) : 1;
    for (const s of STATE_IDS) weights[s] = w0[s] * (1 - k) + (s === state ? k : 0);
  }

  function go(to, seconds, why) {
    if (!STATE_IDS.includes(to)) throw new Error(`time: unknown state ${to}`);
    if (to === state && (dur === 0 || t >= dur)) return false;
    w0 = { ...weights };
    from = state;
    state = to;
    dur = Math.max(0, seconds);
    t = 0;
    cause = why;
    if (to === 'dawn') dawnT = 0;
    recompute();
    const ev = { from, to, seconds: dur, cause: why };
    for (const f of listeners.slice()) f(ev);
    bus?.emit?.('atmos:state', ev);
    return true;
  }

  const api = {
    /** The logical (target) state. */
    get state() {
      return state;
    },
    /** The state we blend from (the previous target). */
    get from() {
      return from;
    },
    /** Blend weights per state (they sum to 1). */
    weights,
    /** { from, to, k (eased 0..1), t, seconds, cause } of the running (or last) blend. */
    get blend() {
      return { from, to: state, k: dur > 0 ? smooth(Math.min(1, t / dur)) : 1, t: Math.min(t, dur), seconds: dur, cause };
    },
    /** True while a blend runs. */
    get blending() {
      return dur > 0 && t < dur;
    },
    flags,
    /** Position weights of the local presets (0..1): valleyEvening (Z11 "ködös este"). */
    local,
    /** Advances the blend and the dawn hold (seconds). */
    step(dtS) {
      if (dur > 0 && t < dur) {
        t = Math.min(dur, t + dtS);
        recompute();
      }
      if (state === 'dawn') {
        dawnT += dtS;
        if (dawnT >= DAWN_HOLD_S) go('morning', BLEND_S, 'dawn-over');
      }
    },
    /** The player's map position (x east, y north, metres): the position triggers of TERV 3.8. */
    updatePlayer(x, y) {
      local.valleyEvening = rectWeight(x, y, T.valleyEvening);
      if (state === 'morning' && Math.hypot(x - T.saucer.at[0], y - T.saucer.at[1]) < T.saucer.radius) go('noon', BLEND_S, 'saucer');
      if ((state === 'morning' || state === 'noon') && !flags.mistDone && x < T.valley.xMax && y > T.valley.yMin) {
        flags.mistDone = true;
        go('mist', BLEND_S, 'valley');
      }
      if (px !== null && state === 'mist' && crossedGateNorth(px, py, x, y, T.twoStones)) go('night', TWO_STONES_S, 'two-stones');
      px = x;
      py = y;
    },
    /** Only the position weights (no trigger): a teleport, a QA view. */
    updateLocal(x, y) {
      local.valleyEvening = rectWeight(x, y, T.valleyEvening);
    },
    /** Teleports / respawns: the next updatePlayer() does not count as a gate crossing. */
    resetPlayer() {
      px = null;
      py = null;
    },
    /** The saucer trap (sleep under the lone stone, Z08): -> mist. */
    trap() {
      if (state !== 'morning' && state !== 'noon') return false;
      flags.mistDone = true;
      return go('mist', BLEND_S, 'trap');
    },
    /** The boss is banished (W-24b): -> dawn (40 s) -> morning. */
    banish() {
      flags.banished = true;
      return go('dawn', BLEND_S, 'banish');
    },
    /** "Várakozás hajnalig" in the rest menu: only at night after the banishing. */
    waitForDawn() {
      if (state !== 'night' || !flags.banished) return false;
      return go('dawn', BLEND_S, 'wait');
    },
    /** Sets a state directly (load, QA): over `seconds` (0 = at once). */
    set(to, seconds = 0, why = 'set') {
      if (to === 'mist' || to === 'night') flags.mistDone = true;
      if (!go(to, seconds, why) && seconds === 0) {
        // already the target: finish a running blend at once
        t = dur;
        recompute();
      }
      if (seconds === 0) {
        t = dur;
        recompute();
      }
    },
    onChange(fn) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    /** The save fields (W-19, TERV 8.5): the target state and the story flags. */
    save() {
      return { state, flags: { ...flags } };
    },
    load(s) {
      if (!s) return;
      Object.assign(flags, { mistDone: !!s.flags?.mistDone, banished: !!s.flags?.banished });
      api.set(STATE_IDS.includes(s.state) ? s.state : 'morning', 0, 'load');
      api.resetPlayer();
    },
  };
  return api;
}
