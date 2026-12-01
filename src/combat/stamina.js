// Stamina (TERV 4.5, D-47, JK-05). Max 100 (150 at most), regen 45 / s (0.75 / f). NO regen during an action that
// blocks it (every attack's S + A + R, roll, backstep, jump, parry, shield bash): the 18 f delay starts at the end of
// the action or at its cancel frame. While blocking × 0.35, heavy load × 0.8, sprinting 0. An action may start when
// stamina > 0; its cost stops at 0 (1 stamina is enough for a roll). At 0 a press does not start (and is not buffered,
// W-02): the HUD flashes the bar 2× (6 f on / 6 f off) and a tired sound plays — `onEmpty` reports it.
import { STAMINA } from '../data/player.js';

export function createStamina({ max = STAMINA.start, cfg = STAMINA, onEmpty = null } = {}) {
  const st = {
    value: max,
    max,
    /** Frames left before regeneration restarts (counts down only while no blocking action runs). */
    delay: 0,
    /** True while an action that blocks regeneration runs (set by the action machine). */
    blocked: false,
    /** Regen multiplier for this step (block 0.35, heavy load 0.8, sprint 0); reset to `base` each step. */
    factor: 1,
    base: 1,
    /** Frames of regeneration since the last spend (QA). */
    regenFrames: 0,

    /** Can an action start now? (stamina > 0 — TERV 4.5) */
    canStart() {
      return st.value > 0;
    },
    /** Spends `cost` (stops at 0). Returns false (nothing spent) when the stamina is already 0. */
    spend(cost, kind = null, frame = 0) {
      if (!(st.value > 0)) {
        if (onEmpty) onEmpty(kind, frame);
        return false;
      }
      st.value = Math.max(0, st.value - cost);
      st.regenFrames = 0;
      return true;
    },
    /** Continuous drain (sprint: 0.2 / f); no regen in that step. */
    drain(amount) {
      st.value = Math.max(0, st.value - amount);
      st.factor = 0;
      st.regenFrames = 0;
    },
    /** A blocking action starts. */
    block() {
      st.blocked = true;
    },
    /** The blocking action ended or was cancelled on this frame: the 18 f delay starts now. */
    release() {
      st.blocked = false;
      st.delay = cfg.delay;
    },
    /** One simulation step (after the actions of the step). */
    step() {
      if (st.blocked) {
        st.factor = st.base;
        return;
      }
      if (st.delay > 0) {
        st.delay--;
        st.factor = st.base;
        return;
      }
      if (st.factor > 0 && st.value < st.max) {
        st.value = Math.min(st.max, st.value + cfg.regenPerFrame * st.factor);
        st.regenFrames++;
      }
      st.factor = st.base;
    },
  };
  return st;
}
