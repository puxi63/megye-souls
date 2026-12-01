// The input log and its replay (TERV 4.10, 8.1 core/replay.js, 8.4 `replay`, JK-44): every simulation step, the
// player's intent as W-02 produced it (stick, camera delta, held buttons, the one-step commands) is recorded; with the
// seed and the sandbox parameters it replays the same fight step for step. F8 / F12 in the sandbox saves the log as a
// JSON file; `?replay=<path>` (relative to the game folder, e.g. qa/replay/fixtures/basic-fight.json) plays it back.
//
//   const rep = createReplay({ meta: { seed, params } });     // record mode
//   const rep = createReplay({ log: json });                  // replay mode
//   rep.attach(ctx.input)      wraps input.step: recording reads the intent right after it; replay overwrites it there
//   rep.toJSON() → the log · rep.download(name) · rep.state ('record' | 'play' | 'done') · rep.frame0 · rep.steps
//
// Where it hooks in: W-02's system calls `input.step(frame)` through the api object at STEP_ORDER.input (100); the
// wrapper runs the original and then records / replays, so the intent every later system reads (lock-on 250, combat
// 300, camera 950) is exactly the recorded one, and the presses go into the buffer the same way input.js feeds it
// (after its tick). In replay mode player 0 is unbound from the keyboard, mouse and pads until the log ends.
//
// Determinism needs, besides the input: the same seed for the gameplay rng (the sandbox seeds its actor rng from the
// log), the same spawn parameters (stored in the log) and the same camera aspect (lock-on scoring; stored, re-applied
// by the sandbox while replaying). A pause in the recording is invisible: no steps, no rows.
//
// Storage: a row only when something changed since the previous step; rows live in preallocated Float64Array chunks
// (4096 rows each), so recording does not allocate per step.
import { BUTTON_NAMES, COMMANDS } from '../input/bindings.js';
import { COMMAND_KIND } from '../input/buffer.js';

export const REPLAY_VERSION = 1;
const STRIDE = 10; // k, move x, move y, move mag, look x, look y, flags, buttons down, commands, item slot
const CHUNK = 4096;
const LOOK_DEVICE = ['', 'mouse', 'pad'];
const POW2 = Array.from({ length: 53 }, (_, i) => 2 ** i);
const BUFFERED = Object.entries(COMMAND_KIND); // [command, buffer kind]

/** Bit i of a float mask (≤ 53 bits; bitwise ops would stop at 32). */
const bit = (mask, i) => Math.floor(mask / POW2[i]) % 2 === 1;

export function createReplay({ log = null, meta = {}, onEnd = null } = {}) {
  const play = !!log;
  if (play) validate(log);
  const chunks = [];
  let rows = 0;
  const cur = new Float64Array(STRIDE); // the row of this step (record) / the active row (play)
  const prev = new Float64Array(STRIDE).fill(NaN);
  let input = null;
  let frame0 = -1;
  let steps = 0;
  let ri = 0; // replay: the next row index
  // replay: the button states (down, frames) as the recording saw them
  const bDown = new Uint8Array(BUTTON_NAMES.length);
  const bFrames = new Int32Array(BUTTON_NAMES.length);
  const data = play ? log.rows : null;
  const buttons = play ? log.buttons : BUTTON_NAMES;
  const commands = play ? log.commands : COMMANDS;
  const bIndex = buttons.map((n) => BUTTON_NAMES.indexOf(n));
  const stats = { rows: 0, steps: 0, chunks: 0 };

  if (!play) chunks.push(new Float64Array(CHUNK * STRIDE));

  function record(frame, it) {
    const k = frame - frame0;
    cur[0] = k;
    cur[1] = it.move.x;
    cur[2] = it.move.y;
    cur[3] = it.move.mag;
    cur[4] = it.look.x;
    cur[5] = it.look.y;
    cur[6] = (it.sprint ? 1 : 0) + 2 * (it.lookDevice === 'mouse' ? 1 : it.lookDevice === 'pad' ? 2 : 0);
    let down = 0;
    for (let i = 0; i < BUTTON_NAMES.length; i++) if (it.btn[BUTTON_NAMES[i]].down) down += POW2[i];
    cur[7] = down;
    let cmd = 0;
    for (let i = 0; i < COMMANDS.length; i++) if (it.cmd[COMMANDS[i]]) cmd += POW2[i];
    cur[8] = cmd;
    cur[9] = it.itemSlot;
    let same = rows > 0;
    for (let i = 1; i < STRIDE && same; i++) if (!(cur[i] === prev[i])) same = false;
    if (same) return;
    const c = (rows / CHUNK) | 0;
    if (c >= chunks.length) {
      chunks.push(new Float64Array(CHUNK * STRIDE));
      stats.chunks = chunks.length;
    }
    const o = (rows % CHUNK) * STRIDE;
    const arr = chunks[c];
    for (let i = 0; i < STRIDE; i++) {
      arr[o + i] = cur[i];
      prev[i] = cur[i];
    }
    rows++;
    stats.rows = rows;
  }

  function apply(frame, it) {
    const k = frame - frame0;
    while (ri < data.length && data[ri][0] <= k) {
      const r = data[ri++];
      for (let i = 0; i < STRIDE; i++) cur[i] = r[i] ?? 0;
    }
    it.move.x = cur[1];
    it.move.y = cur[2];
    it.move.mag = cur[3];
    it.look.x = cur[4];
    it.look.y = cur[5];
    it.sprint = bit(cur[6], 0);
    it.lookDevice = LOOK_DEVICE[Math.floor(cur[6] / 2) % 4] || null;
    it.itemSlot = cur[9];
    for (let i = 0; i < buttons.length; i++) {
      const b = bIndex[i];
      if (b < 0) continue;
      const st = it.btn[BUTTON_NAMES[b]];
      const d = bit(cur[7], i);
      const was = bDown[b] === 1;
      st.pressed = d && !was;
      st.released = !d && was;
      if (st.released) st.heldFor = bFrames[b];
      bFrames[b] = d ? bFrames[b] + 1 : 0;
      bDown[b] = d ? 1 : 0;
      st.frames = bFrames[b];
      st.down = d;
      st.swallowed = false;
    }
    for (let i = 0; i < commands.length; i++) {
      const name = commands[i];
      if (name in it.cmd) it.cmd[name] = bit(cur[8], i);
    }
    // the buffered commands, as input.js feeds them (its tick for this frame already ran)
    const buf = it.buffer;
    if (buf) for (let i = 0; i < BUFFERED.length; i++) if (it.cmd[BUFFERED[i][0]]) buf.press(BUFFERED[i][1], frame);
  }

  const api = {
    get state() {
      if (!play) return 'record';
      return api.ended ? 'done' : 'play';
    },
    ended: false,
    stats,
    meta: play ? log.meta || {} : meta,
    get frame0() {
      return frame0;
    },
    get steps() {
      return steps;
    },
    /** Replay: the relative step the log ends at. */
    get length() {
      return play ? log.frames : steps;
    },
    /** Hooks into W-02's input (once). */
    attach(inp) {
      if (input === inp || !inp) return;
      input = inp;
      const orig = inp.step;
      if (play) inp.bind(0, { kbm: false, pad: null });
      inp.step = function replayStep(frame) {
        // replay: the button states we wrote last step must not look like releases to input.js (its tap behaviours
        // would push commands into the buffer) — it sees every button up and idle, then apply() writes the log's
        if (play && !api.ended && frame0 >= 0) {
          const it0 = inp.intent(0);
          for (let i = 0; i < BUTTON_NAMES.length; i++) {
            const st = it0.btn[BUTTON_NAMES[i]];
            st.down = false;
            st.frames = 0;
          }
        }
        orig.call(inp, frame);
        if (frame0 < 0) frame0 = frame;
        steps++;
        stats.steps = steps;
        const it = inp.intent(0);
        if (!play) record(frame, it);
        else if (!api.ended) {
          if (frame - frame0 > log.frames) {
            api.ended = true;
            for (let i = 0; i < BUTTON_NAMES.length; i++) {
              const st = it.btn[BUTTON_NAMES[i]];
              st.down = false;
              st.frames = 0;
            }
            inp.bind(0, { kbm: true, pad: 'auto' });
            onEnd?.(frame);
          } else apply(frame, it);
        }
      };
    },
    /** The log as a plain JSON object (record mode: everything so far). */
    toJSON() {
      if (play) return log;
      const out = [];
      for (let r = 0; r < rows; r++) {
        const arr = chunks[(r / CHUNK) | 0];
        const o = (r % CHUNK) * STRIDE;
        const row = new Array(STRIDE);
        for (let i = 0; i < STRIDE; i++) row[i] = arr[o + i];
        // trailing defaults trimmed (item slot −1, no commands …) keep the file small
        out.push(row);
      }
      return {
        v: REPLAY_VERSION,
        kind: 'kozepfold-souls-input-log',
        created: new Date().toISOString(),
        meta,
        frames: steps,
        buttons: BUTTON_NAMES.slice(),
        commands: COMMANDS.slice(),
        stride: ['k', 'moveX', 'moveY', 'moveMag', 'lookX', 'lookY', 'flags(sprint+2*lookDevice)', 'buttonsDown', 'commands', 'itemSlot'],
        rows: out,
      };
    },
    /** Saves the log as a file (the browser's download). */
    download(name = null) {
      const json = api.toJSON();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name || `kozepfold-replay-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return a.download;
    },
  };
  return api;
}

/** Throws on a log this version cannot play. */
export function validate(log) {
  if (!log || log.kind !== 'kozepfold-souls-input-log') throw new Error('replay: not an input log');
  if (log.v !== REPLAY_VERSION) throw new Error(`replay: version ${log.v} (this game plays ${REPLAY_VERSION})`);
  if (!Array.isArray(log.rows) || !Array.isArray(log.buttons) || !Array.isArray(log.commands)) throw new Error('replay: rows / buttons / commands missing');
  return true;
}

/** Loads a log from a URL (the game folder is the base). */
export async function loadReplay(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`replay: ${url}: ${r.status}`);
  const log = await r.json();
  validate(log);
  return log;
}
