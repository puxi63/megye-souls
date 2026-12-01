// The input buffer of TERV 4.1/3 (JK-02, JK-03), one per player. Pure logic: no DOM, no allocation per step; the
// node test qa/input/unit.mjs drives it with a stub of the combat windows.
//
// Rules:
// - ONE stored action. Priority roll > parry/skill = block/offhand > attack > item; the same priority: the latest wins;
//   a lower priority never replaces a stored higher one.
// - The buffer is CLOSED during a startup (a press is dropped) and OPENS on the first contact frame OR at the end of the
//   active phase, whichever comes first (items / healing: on the effect frame — flask f20, athelas f40; roll: at the
//   end of the i-frames, f27). Combat calls open() at that frame; a press on that very frame counts (input runs
//   before the actions in a step, so the press waits until the end of its frame). Outside any action ('idle') every
//   press is stored.
// - Lifetime: until the NEXT opening of the window that belongs to the stored action + 6 frames (roll → RC, block →
//   RC, attack → CH, item → free), at most 30 frames after the press. Consumable on frames
//   [press, min(press + 30, max(windowOpen, press) + 6)] inclusive. A window already open at the press counts as
//   opening on the press frame.
// - A press during hitstop is stored (the buffer is already open from the first contact); RC and CH are real frames,
//   so combat calls windowOpen() on the real frame and the stored action runs then.
// - At 0 stamina a press of a stamina action is NOT stored (TERV 4.5): it is dropped with reason 'stamina' (the HUD
//   flashes the bar, W-08a). The stamina is read through an injected query.
//
// The combat state machine (W-06) drives the windows:
//   buf.beginAction({ light: 'free' })  // an action starts (startup): closed, slot cleared; optional kind → window map
//   buf.open()                           // first contact / end of active / effect frame / end of roll i-frames
//   buf.windowOpen('rc' | 'ch' | 'free') // a cancel / chain / free window opens (real frame for RC and CH)
//   const k = buf.peek(); if (k && canStart(k)) buf.consume();   // or buf.consume(['roll', 'light'])
//   buf.endAction()                      // the action is over: idle (everything may start)
// The input system calls buf.tick(frame) at the start of its step and buf.press(kind) for each buffered command.

/** Grace frames after the window opens, and the cap from the press (TERV 4.1/3). */
export const BUFFER_GRACE = 6;
export const BUFFER_MAX = 30;

/**
 * The buffered action kinds: priority, the window they wait for, and whether they need stamina > 0. `offhand` is a
 * block with a shield (no stamina to raise it) but a swing with the torch: combat may set
 * `buf.kinds.offhand.stamina = true` when the left hand holds a torch.
 */
export const BUFFER_KINDS = Object.freeze({
  roll: Object.freeze({ prio: 4, window: 'rc', stamina: true }),
  skill: Object.freeze({ prio: 3, window: 'rc', stamina: true }),
  offhand: Object.freeze({ prio: 3, window: 'rc', stamina: false }),
  light: Object.freeze({ prio: 2, window: 'ch', stamina: true }),
  heavy: Object.freeze({ prio: 2, window: 'ch', stamina: true }),
  item: Object.freeze({ prio: 1, window: 'free', stamina: false }),
});

/** The intent command that feeds each kind (input.js). */
export const COMMAND_KIND = Object.freeze({ roll: 'roll', skill: 'skill', offhand: 'offhand', light: 'light', heavy: 'heavy', useItem: 'item' });

const NOT_YET = -1;
const ALWAYS = -1e9;

/**
 * @param {object} [o]
 * @param {() => number} [o.stamina]  current stamina of the player (null: no check)
 * @param {(op: string, kind: string, frame: number, reason: string|null) => void} [o.onEvent]
 *        ops: 'store', 'replace' (reason = the replaced kind), 'drop' (reason 'startup' | 'stamina' | 'priority'),
 *        'consume', 'expire'
 */
export function createInputBuffer({ stamina = null, onEvent = null, grace = BUFFER_GRACE, max = BUFFER_MAX } = {}) {
  const kinds = {};
  for (const [k, v] of Object.entries(BUFFER_KINDS)) kinds[k] = { ...v };
  const map = {};
  const resetMap = () => {
    for (const k of Object.keys(kinds)) map[k] = kinds[k].window;
  };
  resetMap();
  const emit = (op, kind, frame, reason = null) => {
    if (onEvent) onEvent(op, kind, frame, reason);
  };

  const buf = {
    kinds,
    /** 'idle' (no action), 'closed' (startup: presses dropped) or 'open'. */
    state: 'idle',
    /** The frame of the last tick (the current step). */
    frame: 0,
    /** The stored kind (null: empty) and its press frame. */
    kind: null,
    at: NOT_YET,
    /** A press while closed, kept until the end of its frame (see press). */
    pending: null,
    pendingAt: NOT_YET,
    /** Frame each window of the current action first opened (-1: not yet). */
    windows: { rc: ALWAYS, ch: ALWAYS, free: ALWAYS },
    /** The current kind → window map (the defaults of BUFFER_KINDS, overridable per action in beginAction). */
    map,
    grace,
    max,
    stamina,

    setStaminaQuery(fn) {
      this.stamina = fn;
    },

    /** The last frame on which the stored action can still be consumed (-1: empty). */
    expiry() {
      if (!this.kind) return NOT_YET;
      const cap = this.at + this.max;
      const w = this.windows[this.map[this.kind]];
      if (w === undefined || w === NOT_YET) return cap;
      return Math.min(cap, Math.max(w, this.at) + this.grace);
    },

    /** Start of the input step: drops an expired action (and a startup press its frame did not open). */
    tick(frame) {
      this.frame = frame;
      if (this.pending && this.pendingAt < frame) {
        const k = this.pending;
        this.pending = null;
        emit('drop', k, this.pendingAt, 'startup');
      }
      if (this.kind && frame > this.expiry()) {
        const k = this.kind;
        this.kind = null;
        this.at = NOT_YET;
        emit('expire', k, frame);
      }
    },

    /**
     * A buffered command was pressed. Returns 'store', 'replace', 'pending' or the drop reason. While closed the press
     * is held until the end of its frame: if combat opens the buffer in the same step (the first-contact frame —
     * input runs before the actions), it is stored; otherwise the next tick drops it ('startup').
     */
    press(kind, frame = this.frame) {
      const def = this.kinds[kind];
      if (!def) throw new Error(`input buffer: unknown kind ${kind}`);
      if (def.stamina && this.stamina && !(this.stamina() > 0)) {
        emit('drop', kind, frame, 'stamina');
        return 'stamina';
      }
      if (this.state === 'closed') {
        if (!this.pending || def.prio >= this.kinds[this.pending].prio) {
          this.pending = kind;
          this.pendingAt = frame;
        }
        return 'pending';
      }
      return this.store(kind, frame);
    },

    /** Stores a press (priority rule). */
    store(kind, frame) {
      const def = this.kinds[kind];
      if (this.kind && def.prio < this.kinds[this.kind].prio) {
        emit('drop', kind, frame, 'priority');
        return 'priority';
      }
      const old = this.kind;
      this.kind = kind;
      this.at = frame;
      emit(old ? 'replace' : 'store', kind, frame, old);
      return old ? 'replace' : 'store';
    },

    /** The stored kind (null if empty or expired). */
    peek() {
      if (this.kind && this.frame > this.expiry()) this.tick(this.frame);
      return this.kind;
    },

    /**
     * Takes the stored action: any kind (no argument), or only one of `kinds` (a kind or an array of kinds).
     * Returns the kind, or null (empty, expired or not allowed now; a not-allowed action stays stored).
     */
    consume(allowed = null) {
      const k = this.peek();
      if (!k) return null;
      if (allowed !== null && (typeof allowed === 'string' ? allowed !== k : !allowed.includes(k))) return null;
      this.kind = null;
      this.at = NOT_YET;
      emit('consume', k, this.frame);
      return k;
    },

    clear() {
      this.kind = null;
      this.at = NOT_YET;
    },

    // --- the combat side ---

    /** An action starts (its startup): the buffer closes, the slot and the windows are cleared. */
    beginAction(windowsOfKinds = null) {
      this.state = 'closed';
      this.clear();
      for (const w of Object.keys(this.windows)) this.windows[w] = NOT_YET;
      resetMap();
      if (windowsOfKinds) {
        for (const k of Object.keys(windowsOfKinds)) {
          if (!(k in map)) continue;
          map[k] = windowsOfKinds[k];
          if (this.windows[map[k]] === undefined) this.windows[map[k]] = NOT_YET;
        }
      }
    },

    /** First contact / end of active / effect frame / end of the roll i-frames: presses are stored from now on. */
    open() {
      if (this.state !== 'closed') return;
      this.state = 'open';
      if (this.pending) {
        const k = this.pending;
        this.pending = null;
        if (this.pendingAt === this.frame) this.store(k, this.pendingAt);
        else emit('drop', k, this.pendingAt, 'startup');
      }
    },

    /**
     * A window of the current action opens (the first opening counts; RC and CH on their real frame). The names are
     * free: 'rc', 'ch', 'free' by default, plus any the action maps in beginAction (e.g. the roll's 'block' at f30).
     */
    windowOpen(name) {
      if (this.windows[name] === undefined || this.windows[name] === NOT_YET) this.windows[name] = this.frame;
      this.open();
    },

    /** The action is over: idle, every window counts as open. A stored action keeps its press frame. */
    endAction() {
      this.open();
      this.state = 'idle';
      for (const w of Object.keys(this.windows)) if (this.windows[w] === NOT_YET) this.windows[w] = this.frame;
    },

    reset() {
      this.state = 'idle';
      this.pending = null;
      this.clear();
      for (const w of Object.keys(this.windows)) this.windows[w] = ALWAYS;
      resetMap();
    },
  };
  return buf;
}
