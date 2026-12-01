// QA hooks (JK-43): `window.__sim` exists ONLY with ?qa=1. Scripted QA steps the simulation itself, independent of
// requestAnimationFrame, so a combat test is frame-exact even at 3 fps on SwiftShader.
//
//   __sim.manual(true); __sim.input([{ at: 5, player: 0, action: 'attack', type: 'press' }]); __sim.step(60);
//   __sim.events()       // [{ frame, type, payload }] since the last call (bus tap)
//   __sim.stats()        // loop counters (steps, frames, lock state, steps-per-frame histogram)
//   await __sim.measureSteps(10000)   // steps and frames over 10 s of rAF time (qa/smoke/loop.mjs)
//
// Scripted input: entries are delivered at the START of their step, in the `qa` step slot (before input). W-02 plugs
// its input module in with setInputSink(fn); until then the entries are emitted on the bus as 'qa:input'.
import { STEP_ORDER } from './loop.js';

export function installQaHooks(ctx) {
  const { loop, bus } = ctx;
  const script = [];
  let sink = null;
  const log = [];
  const LOG_MAX = 20000;
  bus.tap((type, payload) => {
    if (log.length >= LOG_MAX) log.splice(0, LOG_MAX / 2);
    log.push({ frame: loop.frame, type, payload: payload === undefined ? null : safe(payload) });
  });

  // A system in the qa slot: feeds the scripted inputs due this step.
  const system = {
    id: 'qahooks',
    order: STEP_ORDER.qa,
    step(frame) {
      while (script.length && script[0].at <= frame) {
        const e = script.shift();
        if (sink) sink(e);
        else bus.emit('qa:input', e);
      }
    },
  };

  const sim = {
    /** Advances n steps right now (works in manual mode and while paused). */
    step(n = 1) {
      loop.stepN(n);
      return loop.frame;
    },
    /** Manual mode on/off: the rAF loop keeps rendering but takes no steps by itself. */
    manual(on = true) {
      loop.setManual(on);
      return loop.manual;
    },
    /**
     * Queues scripted inputs. Each entry: { at | in, player, action, type: 'press' | 'release' | 'axis', value }.
     * `at` is an absolute step index, `in` is relative to the current step. Returns the queue length.
     */
    input(entries) {
      for (const e of [].concat(entries)) {
        const at = e.at ?? loop.frame + (e.in ?? 0);
        script.push({ player: 0, type: 'press', ...e, at });
      }
      script.sort((a, b) => a.at - b.at);
      return script.length;
    },
    /** Events logged since the last call (or all with keep = true). */
    events(keep = false) {
      const out = log.slice();
      if (!keep) log.length = 0;
      return out;
    },
    get frame() {
      return loop.frame;
    },
    stats() {
      const s = loop.stats;
      return { frame: s.frame, frames: s.frames, locked: s.locked, median: s.median, lastT: s.lastT, hist: Array.from(s.hist), paused: loop.paused, pauseReasons: loop.pauseReasons(), manual: loop.manual, resets: s.resets };
    },
    /**
     * Counts steps over `ms` of rAF time, starting at the next frame: { steps, frames, elapsed, perFrame: {n: count},
     * maxPerFrame }. Frame-aligned, so 10 s at 60 Hz is 600 steps (± 1) when the loop keeps time.
     */
    measureSteps(ms = 10000) {
      return new Promise((resolve) => {
        let t0 = -1;
        let s0 = 0;
        let frames = 0;
        const perFrame = {};
        let maxPerFrame = 0;
        // Frames that did not take exactly one step: [interval ms, steps] (a dropped frame shows ~33 ms and 2 steps).
        const irregular = [];
        // Frames with a normal 60 Hz interval (12–21 ms) that still took 0 or 2+ steps: the vsync lock's failures.
        let normalNotOne = 0;
        const off = loop.onFrame((info, s) => {
          if (t0 < 0) {
            t0 = info.t;
            s0 = s.frame;
            return;
          }
          frames++;
          perFrame[info.steps] = (perFrame[info.steps] || 0) + 1;
          maxPerFrame = Math.max(maxPerFrame, info.steps);
          if (info.steps !== 1) {
            if (irregular.length < 50) irregular.push([+info.dt.toFixed(2), info.steps]);
            if (info.dt >= 12 && info.dt <= 21) normalNotOne++;
          }
          if (info.t - t0 >= ms) {
            off();
            resolve({ steps: s.frame - s0, frames, elapsed: info.t - t0, perFrame, maxPerFrame, irregular, normalNotOne, locked: s.locked, median: s.median });
          }
        });
      });
    },
    /** Records the steps of every frame for `frames` frames (visibility test). */
    recordFrames(frames = 120) {
      return new Promise((resolve) => {
        const out = [];
        const off = loop.onFrame((info) => {
          out.push([Math.round(info.t), info.steps, info.paused ? 1 : 0]);
          if (out.length >= frames) {
            off();
            resolve(out);
          }
        });
      });
    },
    pause: (r = 'qa') => loop.pause(r),
    resume: (r = 'qa') => loop.resume(r),
    /** The context object of main.js (renderer core, scene, camera, systems) for deeper tests. */
    ctx,
  };
  window.__sim = sim;
  return {
    system,
    /** W-02: fn(entry) receives every scripted input at its step. */
    setInputSink(fn) {
      sink = fn;
    },
  };
}

/** Payload copy for the log: plain data only (objects with methods or three.js objects become their id / type). */
function safe(p) {
  if (p === null || typeof p !== 'object') return p;
  const out = {};
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (v === null || typeof v !== 'object') out[k] = v;
    else if (v.id !== undefined) out[k] = v.id;
    else if (Array.isArray(v) && v.length <= 16 && v.every((x) => typeof x !== 'object')) out[k] = v.slice();
    else out[k] = '[obj]';
  }
  return out;
}
