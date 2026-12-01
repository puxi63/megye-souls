// Per-actor time for hitstop (TERV 4.9, D-46). The simulation itself never slows down: every step is one 60 Hz frame.
// An actor's clock decides whether its animation and hitbox time advance in this step (scale 0 during hitstop, 1
// otherwise); cancel and chain windows (RC, CH) are counted in real frames by the combat code, not by this clock.
//
//   const c = createActorClock();
//   c.freeze(8);            // 8 frames of hitstop
//   each step: const s = c.tick();   // 0 while frozen, 1 otherwise; c.local = this actor's own frame count

export function createActorClock() {
  return {
    /** Frames of this actor's own (animation / hitbox) time; does not advance while frozen. */
    local: 0,
    /** Remaining hitstop frames. */
    frozen: 0,
    /** Starts or extends hitstop: the longer of the running and the new freeze wins (one hitstop for many targets). */
    freeze(frames) {
      if (frames > this.frozen) this.frozen = frames | 0;
    },
    /** Advances one simulation step; returns the time scale of this step for the actor (0 or 1). */
    tick() {
      if (this.frozen > 0) {
        this.frozen--;
        return 0;
      }
      this.local++;
      return 1;
    },
    reset() {
      this.local = 0;
      this.frozen = 0;
    },
  };
}

/** The global clock of the simulation, owned by main.js and advanced once per step. Times are in frames. */
export const simClock = {
  frame: 0,
  /** Seconds of simulated time (frame / 60), for shaders and ambient effects only. */
  get seconds() {
    return this.frame / 60;
  },
};
