// The frame loop: a fixed 60 Hz simulation driven by requestAnimationFrame (TERV D-04, JK-42).
//
// Two stepping modes, chosen from the median of the last rAF intervals:
// - vsync lock (median 16.0–17.4 ms, a 60 Hz display): exactly ONE simulation step per rendered frame. The difference
//   between real and simulated time is kept as a "debt"; only when it reaches a whole step (a dropped frame, or the
//   slow drift of a 59.94 Hz display) is a step added or skipped. rAF jitter never turns into 0/2-step frames.
// - accumulator (any other rate, e.g. 30, 120, 144 Hz): classic fixed-step accumulator, at most `maxSteps` steps per
//   frame, the rest dropped; render() gets the interpolation factor alpha = leftover / step.
// Pausing (tab hidden, pause menu, focus loss — any number of named reasons) stops the steps but keeps rendering; on
// resume the accumulator and debt are cleared and the first interval is ignored, so there is no catch-up avalanche.
//
// W-10c (K-42): a time scale (setTimeScale(s), 0 < s ≤ 1) slows the simulation's pace against real time — a
// presentation-only slow motion (the kill blow): the steps are the same steps, only fewer per second, so frame data,
// replays and QA (manual stepping) are untouched. While s < 1 the accumulator runs on dt × s in either mode and
// render() gets the interpolation alpha; back at 1 the mode's own timing resumes from a clean slate.
//
// The module does not touch `window` itself: raf / caf / now are injected (main.js passes the browser ones, the node
// unit test qa/smoke/loop-unit.mjs passes a fake clock).

/** The simulation step order inside one 60 Hz step (TERV 8.1); systems sort by these numbers. */
export const STEP_ORDER = Object.freeze({
  qa: 50, input: 100, intent: 200, actions: 300, ai: 400, anim: 500, phys: 600, hit: 700, damage: 800, events: 900, world: 1000,
});

export const SIM_HZ = 60;
export const STEP_MS = 1000 / SIM_HZ;
/** One step in seconds, for systems that integrate. Every gameplay timing is counted in frames, not seconds. */
export const STEP_S = 1 / SIM_HZ;

/**
 * @param {object} o
 * @param {(frame: number) => void} o.step         one fixed simulation step; `frame` is its index (0, 1, 2, …)
 * @param {(alpha: number, info: object) => void} o.render   once per rAF; alpha in [0, 1] (1 = latest state)
 * @param {(cb: Function) => number} o.raf
 * @param {(id: number) => void} [o.caf]
 * @param {() => number} [o.now]                   clock for main-thread timing (performance.now)
 * @param {number} [o.maxSteps]                    cap per rendered frame (4)
 * @param {number} [o.lockLo] / [o.lockHi]         vsync-lock window for the median interval (16.0 / 17.4 ms)
 */
export function createLoop({ step, render, raf, caf = () => {}, now = () => performance.now(), maxSteps = 4, lockLo = 16.0, lockHi = 17.4, history = 30 }) {
  const ring = new Float64Array(history);
  const scratch = new Float64Array(history);
  let ringN = 0;
  let ringI = 0;
  let rafId = 0;
  let running = false;
  let last = -1; // timestamp of the previous frame; -1 = ignore the next interval
  let acc = 0;
  let debt = 0;
  let manual = false;
  let timeScale = 1;
  const pauses = new Set();
  const listeners = { pause: [], resume: [], frame: [] };
  let frameDirty = false; // a frame listener unsubscribed (blanked, compacted after the frame)

  // Everything QA reads; plain numbers, updated in place (no allocation per frame).
  const stats = {
    frame: 0, // simulation steps taken so far (= the next step's index)
    frames: 0, // rendered frames
    locked: false,
    median: 0,
    lastT: 0,
    lastSteps: 0,
    lastDt: 0,
    cpuMs: 0, // main-thread ms of the last rAF callback (steps + render)
    hist: new Uint32Array(maxSteps + 1), // how many frames took 0, 1, … maxSteps steps
    resets: 0,
  };
  const info = { steps: 0, dt: 0, locked: false, t: 0, t0: 0, paused: false };

  function median() {
    scratch.set(ring);
    const v = scratch.subarray(0, ringN);
    v.sort();
    return ringN & 1 ? v[ringN >> 1] : (v[(ringN >> 1) - 1] + v[ringN >> 1]) / 2;
  }

  function pushInterval(dt) {
    // A gap of several frames (a hitch) is not a display rate: keep it out of the median.
    if (dt <= 0 || dt > 100) return;
    ring[ringI] = dt;
    ringI = (ringI + 1) % history;
    if (ringN < history) ringN++;
    if (ringN < 10) return;
    const m = median();
    stats.median = m;
    const lock = m >= lockLo && m <= lockHi;
    if (lock !== stats.locked) {
      stats.locked = lock;
      acc = 0;
      debt = 0;
    }
  }

  function runSteps(n) {
    for (let i = 0; i < n; i++) {
      step(stats.frame);
      stats.frame++;
    }
  }

  function onFrame(t) {
    if (!running) return;
    rafId = raf(onFrame);
    const t0 = now();
    stats.frames++;
    let n = 0;
    let alpha = 1;
    let dt = 0;
    if (last < 0) {
      last = t;
    } else {
      dt = t - last;
      last = t;
      pushInterval(dt);
      if (pauses.size === 0 && !manual) {
        if (timeScale < 1) {
          // slow motion: the accumulator on scaled time (at most one step per frame), interpolated rendering
          acc += dt * timeScale;
          n = Math.floor(acc / STEP_MS);
          if (n > maxSteps) {
            n = maxSteps;
            acc = 0;
          } else acc -= n * STEP_MS;
          alpha = acc <= 0 ? 0 : acc >= STEP_MS ? 1 : acc / STEP_MS;
        } else if (stats.locked) {
          // Vsync lock: one step per frame; a whole step of debt adds or skips one (dropped frame / display drift).
          // (A 1 ms tolerance: a dropped frame's 33.33 ms must count as a whole step despite timestamp rounding.)
          n = 1;
          debt += dt - STEP_MS;
          while (debt >= STEP_MS - 1 && n < maxSteps) {
            n++;
            debt -= STEP_MS;
          }
          if (debt >= STEP_MS - 1) debt = 0; // a long hitch: drop the rest instead of an avalanche
          if (debt <= 1 - STEP_MS) {
            n = 0;
            debt += STEP_MS;
          }
        } else {
          // Accumulator; a 0.5 ms tolerance keeps rAF timestamp rounding (33.3 vs 33.33 ms) from flipping 1/2 steps.
          acc += dt;
          n = Math.floor((acc + 0.5) / STEP_MS);
          if (n > maxSteps) {
            n = maxSteps;
            acc = 0;
          } else acc -= n * STEP_MS;
          // Interpolation factor: render lerp(previous state, latest state, alpha) (one step of latency at high
          // refresh rates; the vsync lock renders the latest state, alpha = 1).
          alpha = acc <= 0 ? 0 : acc >= STEP_MS ? 1 : acc / STEP_MS;
        }
      }
    }
    stats.lastSteps = n;
    stats.hist[n]++;
    stats.lastDt = dt;
    stats.lastT = t;
    runSteps(n);
    info.steps = n;
    info.dt = dt;
    info.locked = stats.locked;
    info.t = t;
    info.t0 = t0;
    info.paused = pauses.size > 0;
    render(alpha, info);
    const fl = listeners.frame;
    for (let i = 0; i < fl.length; i++) if (fl[i]) fl[i](info, stats);
    if (frameDirty) {
      listeners.frame = fl.filter(Boolean);
      frameDirty = false;
    }
    stats.cpuMs = now() - t0;
  }

  /** Clears all timing state: the next rAF interval is ignored (after a pause, a tab switch, a long load). */
  function reset() {
    acc = 0;
    debt = 0;
    last = -1;
    stats.resets++;
  }

  return {
    stats,
    get frame() {
      return stats.frame;
    },
    get paused() {
      return pauses.size > 0;
    },
    get manual() {
      return manual;
    },
    start() {
      if (running) return;
      running = true;
      reset();
      rafId = raf(onFrame);
    },
    stop() {
      running = false;
      caf(rafId);
    },
    /** Pauses the simulation for a named reason ('hidden', 'menu', 'pad', …); rendering goes on. */
    pause(reason = 'user') {
      const was = pauses.size > 0;
      pauses.add(reason);
      if (!was) for (const f of listeners.pause) f(reason);
    },
    resume(reason = 'user') {
      if (!pauses.delete(reason)) return;
      if (pauses.size === 0) {
        reset();
        for (const f of listeners.resume) f(reason);
      }
    },
    pauseReasons: () => [...pauses],
    /** QA (JK-43): manual mode stops the automatic steps; stepN() then advances deterministically. */
    setManual(on) {
      manual = !!on;
      reset();
    },
    stepN(n = 1) {
      runSteps(n);
    },
    reset,
    /** W-10c: the presentation time scale (1 = real time; clamped to 0.05 … 1). Leaving slow motion clears the timing. */
    setTimeScale(s) {
      const v = Math.max(0.05, Math.min(1, +s || 1));
      if (v === timeScale) return;
      const wasSlow = timeScale < 1;
      timeScale = v;
      if (wasSlow !== (v < 1)) {
        acc = 0;
        debt = 0;
      }
    },
    get timeScale() {
      return timeScale;
    },
    /** fn(info, stats) after every rendered frame. Returns an unsubscribe function. */
    onFrame(fn) {
      listeners.frame.push(fn);
      return () => {
        const i = listeners.frame.indexOf(fn);
        if (i >= 0) {
          listeners.frame[i] = null;
          frameDirty = true;
        }
      };
    },
    onPause(fn) {
      listeners.pause.push(fn);
    },
    onResume(fn) {
      listeners.resume.push(fn);
    },
  };
}
