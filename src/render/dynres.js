// Dynamic resolution (TERV 7.3, JK-28): the HDR target keeps its size (re-allocating the MSAA renderbuffers would stall
// a frame); the scene is drawn into a sub-rectangle via viewport/scissor and the composite upscales that rectangle.
// This module only decides the scale; pipeline.js applies it. Pure logic (no DOM, no GL), so node tests drive it.
//
// A "miss" is a stutter the player sees: 2 consecutive rAF intervals > 18 ms. Single late frames are not counted:
// measured on this machine, 0.3–1.4 % of the frames come late even with an idle GPU (the compositor; also with W-01's
// basic pipeline), so a rule on single frames never sees 10 s "without a miss" (NOTES-W09).
//
// Two rules:
// - with a GPU timer (EXT_disjoint_timer_query_webgl2): the mean GPU ms of the last 30 frames > 15.0 → scale −0.05
//   (not below the tier's minimum, 0.75); the mean of the last 120 frames < 12.0 → +0.05 (max 1.0). After every change
//   the history restarts (a full window at the new scale decides the next step).
//   Measured on the UHD 630: the Intel GPU lowers its clock while it idles part of the frame, so at 60 Hz a light scene
//   reads 11–14 ms and a downclocked one can cross 15 ms with every frame on time — the plain rule stepped down and,
//   as 12 ms is rarely reached on a downclocked GPU, came back only slowly. Two guards from the frame intervals: a step
//   down needs ≥ 2 late frames (> 18 ms) in the 30-frame window as well, unless the mean is beyond 16.5 ms (no clock
//   can hide that); and a step up also happens after 4 s without a miss while the 120-frame mean is < 14.5 ms.
// - without one (at 60 Hz vsync the rAF interval is always 16.7 ms and shows no headroom): down on a miss; up only as
//   a trial after 10 s without a miss (+0.05); the first miss of a trial goes back, and that failed level is not tried
//   again for 60 s.
// Intervals > 250 ms (a paused or hidden tab, a load hitch) are ignored: they restart the counters, never step down.

export const DYNRES_RULES = Object.freeze({
  step: 0.05,
  min: 0.75,
  max: 1.0,
  timer: Object.freeze({ downWindow: 30, downAvgMs: 15.0, downLate: 2, hardAvgMs: 16.5, upWindow: 120, upAvgMs: 12.0, cleanUpAvgMs: 14.5, cleanUpMs: 4000 }),
  noTimer: Object.freeze({ missMs: 18, upAfterMs: 10000, banMs: 60000 }),
  ignoreMs: 250,
});

const q = (s) => Math.round(s * 100) / 100;

/**
 * @param {object} [o]
 * @param {'auto'|'timer'|'notimer'|'off'} [o.mode]  'auto': the timer rule whenever GPU times arrive, else the other
 * @param {number} [o.min] lower limit (tier), default 0.75
 * @param {number} [o.max] upper limit, default 1.0
 * @param {number} [o.scale] start scale (default max)
 */
export function createDynRes({ mode = 'auto', min = DYNRES_RULES.min, max = DYNRES_RULES.max, scale = null } = {}) {
  const R = DYNRES_RULES;
  const gpu = new Float32Array(R.timer.upWindow);
  let gpuN = 0;
  let gpuHead = 0;
  let s = q(scale ?? max);
  // no-timer state
  let cleanMs = 0;
  let trialFrom = null; // the scale we came from while trying one step up
  const bans = new Map(); // level → time until it may be tried again
  let tNow = 0;
  let sawTimer = false; // 'auto': once GPU times arrive, the timer rule (results come a few frames late, not every frame)
  const stats = { frames: 0, below1: 0, ups: 0, downs: 0, reverts: 0, rule: null, log: [] };

  // frame intervals: late frames in the last 30, the previous frame late (pairs make a miss), time since the last miss
  const lateRing = new Uint8Array(R.timer.downWindow);
  let lateHead = 0;
  let late30 = 0;
  let prevLate = false;
  let sinceMissMs = 0;

  function set(next, why) {
    next = q(Math.min(max, Math.max(min, next)));
    if (next === s) return false;
    if (next > s) stats.ups++;
    else {
      stats.downs++;
      // after a step down the clean-run way up needs a fresh 10 s (no ping-pong around a threshold)
      sinceMissMs = 0;
    }
    if (stats.log.length < 200) stats.log.push({ t: Math.round(tNow), from: s, to: next, why });
    s = next;
    gpuN = 0;
    gpuHead = 0;
    cleanMs = 0;
    prevLate = false;
    return true;
  }

  function avgLast(n) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += gpu[(gpuHead - 1 - i + gpu.length) % gpu.length];
    return sum / n;
  }

  /** Books one interval; returns true when it completes a miss (the second of two consecutive late frames). */
  function noteInterval(dtMs) {
    const late = dtMs > R.noTimer.missMs ? 1 : 0;
    late30 += late - lateRing[lateHead];
    lateRing[lateHead] = late;
    lateHead = (lateHead + 1) % lateRing.length;
    const miss = late === 1 && prevLate;
    prevLate = late === 1 && !miss; // a pair is consumed; a third late frame starts a new pair
    if (miss) sinceMissMs = 0;
    else sinceMissMs += dtMs;
    return miss;
  }

  function timerRule(gpuMs) {
    if (gpuMs != null) {
      gpu[gpuHead] = gpuMs;
      gpuHead = (gpuHead + 1) % gpu.length;
      gpuN = Math.min(gpuN + 1, gpu.length);
    }
    const T = R.timer;
    if (gpuN >= T.downWindow && s > min) {
      const m = avgLast(T.downWindow);
      if (m > T.hardAvgMs || (m > T.downAvgMs && late30 >= T.downLate)) return set(s - R.step, m > T.hardAvgMs ? 'gpu>16.5' : 'gpu>15+late');
    }
    if (gpuN >= T.upWindow && s < max) {
      const m = avgLast(T.upWindow);
      if (m < T.upAvgMs) return set(s + R.step, 'gpu<12');
      if (m < T.cleanUpAvgMs && sinceMissMs >= T.cleanUpMs) {
        sinceMissMs = 0;
        return set(s + R.step, 'clean4s');
      }
    }
    return false;
  }

  function noTimerRule(dtMs) {
    const miss = noteInterval(dtMs);
    if (miss) {
      cleanMs = 0;
      if (trialFrom !== null) {
        // the trial failed at its first miss: back, and ban the level for 60 s
        bans.set(s, tNow + R.noTimer.banMs);
        const back = trialFrom;
        trialFrom = null;
        stats.reverts++;
        return set(back, 'trial-miss');
      }
      return s > min ? set(s - R.step, 'miss') : false;
    }
    cleanMs += dtMs;
    if (cleanMs >= R.noTimer.upAfterMs) {
      cleanMs = 0;
      if (trialFrom !== null) trialFrom = null; // the trial level held for 10 s: it is the new normal
      const up = q(s + R.step);
      if (s < max && !((bans.get(up) ?? 0) > tNow)) {
        const from = s;
        const changed = set(up, 'trial');
        if (changed) trialFrom = from;
        return changed;
      }
    }
    return false;
  }

  return {
    get scale() {
      return s;
    },
    get mode() {
      return mode;
    },
    stats,
    /**
     * One rendered frame. dtMs = the rAF interval, gpuMs = this frame's GPU time when a timer result is available
     * (null otherwise), tMs = a monotonic clock. Returns true when the scale changed.
     */
    frame({ dtMs, gpuMs = null, tMs = 0 }) {
      tNow = tMs;
      stats.frames++;
      if (s < 1) stats.below1++;
      if (mode === 'off') return false;
      if (!(dtMs > 0) || dtMs > R.ignoreMs) {
        prevLate = false;
        cleanMs = 0;
        return false;
      }
      if (gpuMs != null) sawTimer = true;
      const useTimer = mode === 'timer' || (mode === 'auto' && sawTimer);
      if (useTimer) {
        stats.rule = 'timer';
        noteInterval(dtMs);
        return timerRule(gpuMs);
      }
      stats.rule = 'notimer';
      return noTimerRule(dtMs);
    },
    /** New limits (a tier switch). The scale is clamped into them. */
    setLimits(nextMin = min, nextMax = max) {
      min = nextMin;
      max = nextMax;
      set(s, 'limits');
      s = q(Math.min(max, Math.max(min, s)));
    },
    setMode(m) {
      mode = m;
      trialFrom = null;
      if (m === 'off') set(max, 'off');
    },
    /** Forces a scale (QA, the first-start probe). */
    force(next) {
      trialFrom = null;
      set(next, 'force');
      s = q(Math.min(max, Math.max(min, next)));
    },
    reset() {
      gpuN = 0;
      gpuHead = 0;
      prevLate = false;
      cleanMs = 0;
      trialFrom = null;
      bans.clear();
      stats.frames = 0;
      stats.below1 = 0;
    },
  };
}
