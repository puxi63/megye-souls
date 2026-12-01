// Stick processing (TERV 4.2): radial dead zone 0.15 inner / 0.95 outer, response curve x² for the camera, camera
// speed 240°/s at full deflection, ×1.6 after 0.4 s of full deflection, smoothing over 50 ms (3 steps); the target
// switch flicks of the right stick (|x| > 0.6, re-armed below 0.3) and of the mouse (> 600 px/s over ~120 ms).
// Pure functions and small state objects: no DOM, no allocation per step (tested in node, qa/input/unit.mjs).

export const DEAD_INNER = 0.15;
export const DEAD_OUTER = 0.95;

/**
 * Radial dead zone: magnitude ≤ inner → 0; ≥ outer → 1; between: (m − inner) / (outer − inner), raised to `curve`.
 * The direction is kept. Writes { x, y, mag } into `out` and returns it.
 */
export function radial(x, y, out, inner = DEAD_INNER, outer = DEAD_OUTER, curve = 1) {
  const m = Math.hypot(x, y);
  if (!(m > inner)) {
    out.x = 0;
    out.y = 0;
    out.mag = 0;
    return out;
  }
  const t = Math.min(1, (m - inner) / (outer - inner));
  const r = curve === 1 ? t : curve === 2 ? t * t : Math.pow(t, curve);
  out.x = (x / m) * r;
  out.y = (y / m) * r;
  out.mag = r;
  return out;
}

/**
 * The pad camera: right stick → radians per step. Base speed `speedDeg`/s at full deflection with the x² curve;
 * after `boostAfter` frames at full deflection (raw magnitude ≥ outer) the speed is ×`boost`; the output is the mean of
 * the last `smooth` steps (3 steps = 50 ms).
 */
export function createPadLook({ speedDeg = 240, boost = 1.6, boostAfter = 24, smooth = 3, curve = 2, inner = DEAD_INNER, outer = DEAD_OUTER } = {}) {
  const hx = new Float64Array(smooth);
  const hy = new Float64Array(smooth);
  const tmp = { x: 0, y: 0, mag: 0 };
  let hi = 0;
  const look = {
    speedDeg,
    boost,
    boostAfter,
    /** Frames the stick has been at full deflection without a break. */
    fullFrames: 0,
    /** rx, ry: raw right-stick axes. Writes the smoothed radians of this step into out { x, y }. */
    step(rx, ry, out) {
      radial(rx, ry, tmp, inner, outer, curve);
      this.fullFrames = tmp.mag >= 1 ? this.fullFrames + 1 : 0;
      const k = this.fullFrames > this.boostAfter ? this.boost : 1;
      const rate = ((this.speedDeg * Math.PI) / 180 / 60) * k;
      hx[hi] = tmp.x * rate;
      hy[hi] = tmp.y * rate;
      hi = (hi + 1) % smooth;
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < smooth; i++) {
        sx += hx[i];
        sy += hy[i];
      }
      out.x = sx / smooth;
      out.y = sy / smooth;
      return out;
    },
    reset() {
      hx.fill(0);
      hy.fill(0);
      this.fullFrames = 0;
    },
  };
  return look;
}

/** Right-stick target switch: a flick past |x| > `on` gives −1 / +1 once; the stick must come back below `off`. */
export function createStickFlick({ on = 0.6, off = 0.3 } = {}) {
  return {
    armed: true,
    /** Raw x axis of the right stick → −1 (left), +1 (right) or 0. */
    step(x) {
      const a = Math.abs(x);
      if (this.armed) {
        if (a > on) {
          this.armed = false;
          return x < 0 ? -1 : 1;
        }
      } else if (a < off) this.armed = true;
      return 0;
    },
    reset() {
      this.armed = true;
    },
  };
}

/**
 * Mouse target switch: the horizontal movement of the last `steps` steps (7 steps ≈ 117 ms) faster than `pxPerS`
 * gives −1 / +1 once; it re-arms when the windowed speed falls below a third of the threshold.
 */
export function createMouseFlick({ pxPerS = 600, steps = 7 } = {}) {
  const h = new Float64Array(steps);
  const threshold = (pxPerS * steps) / 60;
  let hi = 0;
  return {
    armed: true,
    threshold,
    /** dx: raw horizontal mouse movement of this step (px) → −1, +1 or 0. */
    step(dx) {
      h[hi] = dx;
      hi = (hi + 1) % steps;
      let s = 0;
      for (let i = 0; i < steps; i++) s += h[i];
      const a = Math.abs(s);
      if (this.armed) {
        if (a > threshold) {
          this.armed = false;
          return s < 0 ? -1 : 1;
        }
      } else if (a < threshold / 3) this.armed = true;
      return 0;
    },
    reset() {
      h.fill(0);
      this.armed = true;
    },
  };
}
