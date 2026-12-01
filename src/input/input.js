// copied from kozepfold-asas/game/src/input.js on 2026-11-12, adapted: souls commands of TERV 4.2 from rebindable tables (standard / ER layout), radial dead zone and pad camera curve, Pointer Lock raw mouse, one intent per player (D-38), input buffer, glyph device switching, rumble, focus pauses
//
// The input system (W-02): keyboard + mouse and the gamepads → one intent per player per simulation step.
// It runs at STEP_ORDER.input (100), after the QA script slot (50) and before the player actions (300), so a press
// reaches the intent — and the buffer — in the step it happened (TERV 8.4 `input`).
//
// Registration: the registry finds the SYSTEM export below; until the conductor regenerates src/registry.gen.js, pages
// load it with `?extra=input/input.js`. The API lives on `ctx.input` (and `__sim.ctx.input` on QA pages):
//   ctx.input.intent(p)                    the intent object of player p (intent.js)
//   ctx.input.buffer(p)                    the input buffer of player p (buffer.js; W-06 drives its windows)
//   ctx.input.setStaminaQuery(p, fn)       fn() → current stamina (0: stamina actions are not buffered)
//   ctx.input.setLockOn(p, on)             W-07: flicks of the right stick / mouse switch targets only while locked on
//   ctx.input.setLayout('standard'|'er'), rebind(device, button, codes), resetBindings(device), tables
//   ctx.input.glyph(command, p) / label(command, p)   HUD glyphs of the player's current device
//   ctx.input.rumble(p, kind, amount)      (or bus 'rumble' { player, kind, amount })
//   ctx.input.bind(p, { kbm, pad }), join(p), setActive(p, on)   2 players (D-38)
//   ctx.input.setPlaying(on), requestPointerLock(), releasePointerLock(), resumeFocus()   (focus.js)
// Bus events: input:device { player, device, family, padIndex }, input:buffer { player, op, kind, frame, reason },
// input:noStamina { player, kind, frame }, input:join { player, padIndex }, pause:request { reason, player }
// (focus.js), input:pointerlock { locked, raw }, input:pad { index, id, connected }.
import { STEP_ORDER } from '../core/loop.js';
import { BUTTON_NAMES, BUTTONS, chordParts, compileTable, diffTable, PAD, PAD_BUTTON_COUNT, rebind as rebindTable, resolveTable } from './bindings.js';
import { COMMAND_KIND, createInputBuffer } from './buffer.js';
import { createFocus } from './focus.js';
import { commandGlyph, commandLabel, installGlyphCss, loadKeyboardLayout, padFamily } from './glyphs.js';
import { clearIntent, createIntent } from './intent.js';
import { createRumble } from './rumble.js';
import { createMouseFlick, createPadLook, createStickFlick, DEAD_INNER, DEAD_OUTER, radial } from './stick.js';

export const MAX_PLAYERS = 2;

/** The settings section `input` (settings.define; only additive changes once the user plays). */
export const INPUT_DEFAULTS = Object.freeze({
  layout: 'standard', // 'standard' | 'er' (K-07)
  mouseSens: 0.0022, // radians per raw mouse pixel (no smoothing, no acceleration)
  padLookDeg: 240, // pad camera °/s at full deflection (TERV 4.2)
  invertY: false,
  moveCurve: 1, // left stick response exponent (1 = linear after the dead zone; the walk / jog threshold is 0.5)
  lookCurve: 2, // right stick response exponent (x², TERV 4.2)
  binds: {}, // overrides: { 'kbm.standard': { button: [codes] }, 'pad.er': … }
});

/** Scripted-input aliases (__sim.input): older names and plain words for the logical buttons. */
const QA_ALIAS = { attack: 'light', block: 'offhand', parry: 'skill', item: 'useItem', dodge: 'roll' };

const NB = BUTTON_NAMES.length;
const BEHAVIOUR = BUTTON_NAMES.map((n) => BUTTONS[n]);
const KIND_OF = Object.entries(COMMAND_KIND); // [command, buffer kind]
const ITEM_CMDS = ['item1', 'item2', 'item3', 'item4'];
const BI = Object.fromEntries(BUTTON_NAMES.map((n, i) => [n, i]));
// Codes the browser must not act on while playing (Tab focus walk, Space scroll, Alt menu bar, side-button navigation).
const ALWAYS_PREVENT = new Set(['Space', 'Tab', 'AltLeft', 'AltRight']);

const isDown = (b, i) => (b ? (i === PAD.LT || i === PAD.RT ? (b.value ?? (b.pressed ? 1 : 0)) > 0.5 : b.pressed || b.value > 0.5) : false);

/**
 * The input engine. Everything browser-facing is injected, so a test can run it on a fake window / document.
 * @param {object} o
 * @param {Window} o.win
 * @param {Document} o.doc
 * @param {HTMLCanvasElement} o.canvas   the pointer-lock target
 * @param {object} o.bus
 * @param {object} o.loop                pause / resume (focus.js)
 * @param {object} o.settings            the settings store (settings.js); the `input` section is defined here
 * @param {boolean} [o.playing]          gameplay is running: pointer lock on click, focus pauses
 */
export function createInput({ win, doc, canvas, bus, loop, settings, playing = false }) {
  const cfg = settings.define('input', INPUT_DEFAULTS);
  const core = settings.core || settings.get('core');

  // --- keyboard + mouse state (written by DOM events, read and cleared by step) ---
  const keysDown = new Set();
  const keysLatch = new Set(); // went down since the last step (a tap shorter than a step still counts)
  let mouseDX = 0;
  let mouseDY = 0;
  let kbmActivity = false;

  // --- tables ---
  const tables = { kbm: null, pad: null };
  let kbmList = [];
  let padList = [];
  let padChords = []; // W-34g: [buttonIndex, mod, main] of the chord codes (bindings.js padChord)
  let preventCodes = new Set();
  function loadTables() {
    const layout = cfg.layout === 'er' ? 'er' : 'standard';
    tables.kbm = resolveTable('kbm', layout, cfg.binds?.[`kbm.${layout}`]);
    tables.pad = resolveTable('pad', layout, cfg.binds?.[`pad.${layout}`]);
    kbmList = compileTable(tables.kbm);
    const all = compileTable(tables.pad);
    padList = all.filter((e) => !chordParts(e[1]));
    padChords = all.filter((e) => chordParts(e[1])).map((e) => [e[0], ...chordParts(e[1])]);
    for (const pl of players || []) pl.chordOn.fill(0);
    preventCodes = new Set([...ALWAYS_PREVENT, ...kbmList.map((e) => e[1]).filter((c) => c !== 'Escape' && !/^F\d+$/.test(c))]);
  }
  let players = null;
  loadTables();

  // --- players ---
  const explicitPad = new Int8Array(16).fill(-1); // pad index → the player it is explicitly bound to (−1: none)
  players = [];
  for (let p = 0; p < MAX_PLAYERS; p++) {
    const intent = createIntent(p);
    const pl = {
      intent,
      kbm: p === 0,
      pad: p === 0 ? 'auto' : null, // 'auto' (every pad not bound to another player), a pad index, or null
      joining: false,
      lockOn: false,
      down: new Uint8Array(NB),
      latch: new Uint8Array(NB),
      qaDown: new Uint8Array(NB),
      qaLatch: new Uint8Array(NB),
      qaMove: { x: 0, y: 0 },
      qaLook: { x: 0, y: 0 },
      qaMouse: { x: 0, y: 0 },
      padLook: createPadLook({ speedDeg: cfg.padLookDeg, curve: cfg.lookCurve }),
      stickFlick: createStickFlick(),
      mouseFlick: createMouseFlick(),
      tmp: { x: 0, y: 0, mag: 0 },
      tmpLook: { x: 0, y: 0 },
      usedPads: new Set(), // pads this player has used since they connected (focus: disconnect → pause)
      padSup: new Uint8Array(PAD_BUTTON_COUNT), // W-34g: pad buttons swallowed by a chord until released
      chordOn: new Uint8Array(32), //                W-34g: the chords held now (by padChords index)
      bufPayload: { player: p, op: '', kind: '', frame: 0, reason: null },
    };
    intent.buffer = createInputBuffer({
      onEvent(op, kind, frame, reason) {
        const e = pl.bufPayload;
        e.op = op;
        e.kind = kind;
        e.frame = frame;
        e.reason = reason;
        bus.emit('input:buffer', e);
        if (op === 'drop' && reason === 'stamina') bus.emit('input:noStamina', { player: p, kind, frame });
      },
    });
    players.push(pl);
  }

  // --- pads ---
  const padPrev = new Map(); // index → Uint8Array of the last step's button states (edges for device detection)
  const padStickOut = new Map(); // index → true while a stick is out of the dead zone (device detection on crossing)
  const emptyPads = [];
  const getPads = () => (win.navigator.getGamepads ? win.navigator.getGamepads() || emptyPads : emptyPads);
  const padOwned = (pl, i) => (pl.pad === 'auto' ? explicitPad[i] < 0 || explicitPad[i] === pl.intent.player : pl.pad === i);

  const devicePayload = { player: 0, device: 'kbm', family: 'kbm', padIndex: -1 };
  function setDevice(pl, device, family, padIndex) {
    const it = pl.intent;
    if (it.device === device && it.family === family && it.padIndex === padIndex) return;
    it.device = device;
    it.family = family;
    it.padIndex = padIndex;
    devicePayload.player = it.player;
    devicePayload.device = device;
    devicePayload.family = family;
    devicePayload.padIndex = padIndex;
    bus.emit('input:device', devicePayload);
  }

  /** Raw down / latch of every logical button of a player from all its devices (no edges). */
  function gather(pl, pads) {
    const d = pl.down;
    const l = pl.latch;
    d.fill(0);
    l.fill(0);
    if (pl.kbm) {
      for (let i = 0; i < kbmList.length; i++) {
        const e = kbmList[i];
        if (keysDown.has(e[1])) d[e[0]] = 1;
        if (keysLatch.has(e[1])) l[e[0]] = 1;
      }
    }
    if (pl.pad !== null) {
      // W-34g: the chords first (a modifier held + the main pressed while it is down; held on while both stay down) —
      // their two buttons are swallowed until each is released, and the logical buttons they drive alone get no
      // command on that release (st.swallowed)
      const sup = pl.padSup;
      for (let k = 0; k < PAD_BUTTON_COUNT; k++) {
        if (!sup[k]) continue;
        let any = false;
        for (let pi = 0; pi < pads.length && !any; pi++) {
          const pad = pads[pi];
          if (pad && pad.connected && padOwned(pl, pad.index) && isDown(pad.buttons[k], k)) any = true;
        }
        if (!any) sup[k] = 0;
      }
      for (let ci = 0; ci < padChords.length; ci++) {
        const [bi, mod, main] = padChords[ci];
        let on = false;
        for (let pi = 0; pi < pads.length && !on; pi++) {
          const pad = pads[pi];
          if (!pad || !pad.connected || !padOwned(pl, pad.index)) continue;
          const b = pad.buttons;
          if (!isDown(b[mod], mod) || !isDown(b[main], main)) continue;
          const prev = padPrev.get(pad.index);
          if (pl.chordOn[ci] || !(prev && prev[main])) on = true;
        }
        if (on && !pl.chordOn[ci]) {
          for (const k of [mod, main]) {
            if (sup[k]) continue;
            sup[k] = 1;
            for (let i = 0; i < padList.length; i++) if (padList[i][1] === k) pl.intent.btn[BUTTON_NAMES[padList[i][0]]].swallowed = true;
          }
        }
        pl.chordOn[ci] = on ? 1 : 0;
        if (on) d[bi] = 1;
      }
      for (let pi = 0; pi < pads.length; pi++) {
        const pad = pads[pi];
        if (!pad || !pad.connected || !padOwned(pl, pad.index)) continue;
        const b = pad.buttons;
        for (let i = 0; i < padList.length; i++) {
          const e = padList[i];
          if (!sup[e[1]] && isDown(b[e[1]], e[1])) d[e[0]] = 1;
        }
      }
    }
    for (let i = 0; i < NB; i++) {
      if (pl.qaDown[i]) d[i] = 1;
      if (pl.qaLatch[i]) l[i] = 1;
    }
  }

  function step(frame) {
    const pads = getPads();
    // 2P join: a Menu press on a pad no player has explicitly → that pad becomes the joining player's (D-38).
    for (let p = 0; p < MAX_PLAYERS; p++) {
      const pl = players[p];
      if (!pl.joining) continue;
      for (let pi = 0; pi < pads.length; pi++) {
        const pad = pads[pi];
        if (!pad || !pad.connected || explicitPad[pad.index] >= 0) continue;
        const prev = padPrev.get(pad.index);
        if (isDown(pad.buttons[PAD.MENU], PAD.MENU) && !(prev && prev[PAD.MENU])) {
          api.bind(p, { kbm: false, pad: pad.index });
          pl.joining = false;
          bus.emit('input:join', { player: p, padIndex: pad.index });
          break;
        }
      }
    }

    for (let p = 0; p < MAX_PLAYERS; p++) {
      const pl = players[p];
      const it = pl.intent;
      clearIntent(it);
      it.frame = frame;
      if (!it.active) continue;
      gather(pl, pads);

      // Device detection (glyph switching): keyboard / mouse activity, or a pad button edge / stick leaving the dead zone.
      if (pl.kbm && kbmActivity) setDevice(pl, 'kbm', 'kbm', -1);

      // Sticks: the owned pad with the larger deflection drives each stick.
      let lx = 0;
      let ly = 0;
      let rx = 0;
      let ry = 0;
      if (pl.pad !== null) {
        for (let pi = 0; pi < pads.length; pi++) {
          const pad = pads[pi];
          if (!pad || !pad.connected || !padOwned(pl, pad.index)) continue;
          const ax = pad.axes;
          const a0 = ax[0] || 0;
          const a1 = ax[1] || 0;
          const a2 = ax[2] || 0;
          const a3 = ax[3] || 0;
          if (a0 * a0 + a1 * a1 > lx * lx + ly * ly) {
            lx = a0;
            ly = a1;
          }
          if (a2 * a2 + a3 * a3 > rx * rx + ry * ry) {
            rx = a2;
            ry = a3;
          }
          let active = false;
          const prev = padPrev.get(pad.index);
          const b = pad.buttons;
          for (let i = 0; i < b.length && i < PAD_BUTTON_COUNT; i++) {
            if (isDown(b[i], i) && !(prev && prev[i])) {
              active = true;
              break;
            }
          }
          const out = Math.hypot(a0, a1) > DEAD_INNER || Math.hypot(a2, a3) > DEAD_INNER;
          if (out && !padStickOut.get(pad.index)) active = true;
          padStickOut.set(pad.index, out);
          if (active) {
            pl.usedPads.add(pad.index);
            setDevice(pl, 'pad', padFamily(pad.id), pad.index);
          }
        }
      }
      if (pl.qaMove.x || pl.qaMove.y) {
        lx = pl.qaMove.x;
        ly = -pl.qaMove.y; // scripted move is { x right, y forward }; the pad axis is y down
      }
      if (pl.qaLook.x || pl.qaLook.y) {
        rx = pl.qaLook.x;
        ry = pl.qaLook.y;
      }

      // Logical buttons: edges, hold frames, behaviours.
      const btn = it.btn;
      const cmd = it.cmd;
      let sprint = false;
      for (let i = 0; i < NB; i++) {
        const st = btn[BUTTON_NAMES[i]];
        const d = pl.down[i] === 1 || pl.latch[i] === 1;
        st.pressed = d && !st.down;
        st.released = !d && st.down;
        if (st.released) st.heldFor = st.frames;
        st.frames = d ? st.frames + 1 : 0;
        st.down = d;
        if (st.swallowed) {
          // Held through a pause / focus return: no command until it is released once.
          if (!d) st.swallowed = false;
          continue;
        }
        const b = BEHAVIOUR[i];
        switch (b.kind) {
          case 'press':
            if (st.pressed) cmd[b.cmd] = true;
            break;
          case 'hold':
            if (d) sprint = true;
            break;
          case 'tapHold':
            if (st.released && st.heldFor <= b.frames) cmd[b.tap] = true;
            if (d && st.frames > b.frames) sprint = true;
            break;
          case 'long':
            if (d && st.frames === b.frames) cmd[b.long] = true;
            break;
          case 'tapLong':
            if (d && st.frames === b.frames) cmd[b.long] = true;
            if (st.released && st.heldFor < b.frames) cmd[b.tap] = true;
            break;
          default:
            break;
        }
      }
      it.sprint = sprint;
      for (let i = 0; i < 4; i++) if (cmd[ITEM_CMDS[i]]) it.itemSlot = i;

      // Movement: the keys (normalised, always full speed) when any is held, else the left stick.
      let kx = 0;
      let ky = 0;
      if (btn.moveR.down) kx += 1;
      if (btn.moveL.down) kx -= 1;
      if (btn.moveF.down) ky += 1;
      if (btn.moveB.down) ky -= 1;
      radial(lx, -ly, pl.tmp, DEAD_INNER, DEAD_OUTER, cfg.moveCurve);
      if (kx || ky) {
        const m = Math.hypot(kx, ky);
        it.move.x = kx / m;
        it.move.y = ky / m;
        it.move.mag = 1;
      } else {
        it.move.x = pl.tmp.x;
        it.move.y = pl.tmp.y;
        it.move.mag = pl.tmp.mag;
      }

      // Camera: raw mouse (no smoothing, no acceleration) + the pad's curve / boost / 50 ms smoothing.
      const mdx = (pl.kbm ? mouseDX : 0) + pl.qaMouse.x;
      const mdy = (pl.kbm ? mouseDY : 0) + pl.qaMouse.y;
      pl.padLook.speedDeg = cfg.padLookDeg;
      pl.padLook.step(rx, ry, pl.tmpLook);
      const inv = cfg.invertY ? -1 : 1;
      it.look.x = mdx * cfg.mouseSens + pl.tmpLook.x;
      it.look.y = (mdy * cfg.mouseSens + pl.tmpLook.y) * inv;
      it.lookDevice = mdx || mdy ? 'mouse' : pl.tmpLook.x || pl.tmpLook.y ? 'pad' : null;

      // Target switch by flick (only while locked on, W-07 calls setLockOn).
      const fs = pl.stickFlick.step(rx);
      const fm = pl.mouseFlick.step(mdx);
      if (pl.lockOn) {
        const f = fs || fm;
        if (f < 0) cmd.switchLeft = true;
        else if (f > 0) cmd.switchRight = true;
      }

      // The buffer: expire, then the buffered commands of this step (TERV 4.1/3).
      const buf = it.buffer;
      buf.tick(frame);
      for (let i = 0; i < KIND_OF.length; i++) if (cmd[KIND_OF[i][0]]) buf.press(KIND_OF[i][1], frame);
    }

    // End of step: clear the accumulators.
    keysLatch.clear();
    mouseDX = 0;
    mouseDY = 0;
    kbmActivity = false;
    for (let p = 0; p < MAX_PLAYERS; p++) {
      const pl = players[p];
      pl.qaLatch.fill(0);
      pl.qaMouse.x = 0;
      pl.qaMouse.y = 0;
    }
    for (let pi = 0; pi < pads.length; pi++) {
      const pad = pads[pi];
      if (!pad || !pad.connected) continue;
      let prev = padPrev.get(pad.index);
      if (!prev) padPrev.set(pad.index, (prev = new Uint8Array(PAD_BUTTON_COUNT)));
      for (let i = 0; i < PAD_BUTTON_COUNT; i++) prev[i] = isDown(pad.buttons[i], i) ? 1 : 0;
    }
  }

  /** Buttons held now count as already held: no press edge, no tap on release (after a pause / focus return). */
  function swallow() {
    keysLatch.clear();
    mouseDX = 0;
    mouseDY = 0;
    const pads = getPads();
    for (const pl of players) {
      pl.qaLatch.fill(0);
      gather(pl, pads);
      for (let i = 0; i < NB; i++) {
        const st = pl.intent.btn[BUTTON_NAMES[i]];
        const d = pl.down[i] === 1;
        if (d) {
          st.swallowed = true;
          if (!st.down) st.frames = 0;
        }
        st.down = d;
        if (!d) st.frames = 0;
      }
      pl.padLook.reset();
      pl.mouseFlick.reset();
    }
  }

  // --- DOM events ---
  const isTyping = (e) => {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  const locked = () => doc.pointerLockElement === canvas;
  const listeners = [];
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  };
  on(win, 'keydown', (e) => {
    if (isTyping(e)) return;
    keysDown.add(e.code);
    if (!e.repeat) {
      keysLatch.add(e.code);
      kbmActivity = true;
      // May resume a focus pause; the resume swallows this key (held, no press edge), so it is already in keysDown.
      focus.onKey();
    }
    if (api.playing && preventCodes.has(e.code)) e.preventDefault();
  });
  on(win, 'keyup', (e) => {
    keysDown.delete(e.code);
  });
  on(win, 'mousedown', (e) => {
    if (!locked()) return;
    const code = `Mouse${e.button}`;
    keysDown.add(code);
    keysLatch.add(code);
    kbmActivity = true;
    if (e.button >= 3) e.preventDefault();
  });
  on(win, 'mouseup', (e) => {
    keysDown.delete(`Mouse${e.button}`);
    if (e.button >= 3 && api.playing) e.preventDefault();
  });
  // Side buttons would navigate back / forward.
  on(win, 'auxclick', (e) => {
    if (e.button >= 3 && api.playing) e.preventDefault();
  });
  on(win, 'mousemove', (e) => {
    if (!locked()) return;
    mouseDX += e.movementX || 0;
    mouseDY += e.movementY || 0;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) kbmActivity = true;
  });
  on(win, 'wheel', (e) => {
    if (!locked()) return;
    if (e.deltaY) keysLatch.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    kbmActivity = true;
    e.preventDefault();
  }, { passive: false });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'click', () => {
    if (api.playing) api.requestPointerLock();
    focus.onClick();
  });
  on(win, 'blur', () => api.clearKeys());

  const rumble = createRumble({
    padOf(p) {
      const it = players[p]?.intent;
      if (!it || !it.active || it.device !== 'pad') return null;
      const pads = getPads();
      for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected && pads[i].index === it.padIndex) return pads[i];
      return null;
    },
    enabled: () => core?.rumble !== false,
    strength: () => settings.get?.('ui')?.rumbleStrength ?? 1, // W-21
  });
  const offRumble = bus.on('rumble', (e) => rumble.play(e.player ?? 0, e.kind, e.amount ?? 1));
  const offResume = bus.on('loop:resume', () => swallow());

  const api = {
    players,
    tables,
    playing,
    /** Whether the last pointer lock got raw (unadjusted) movement: true, false (fallback) or null (never locked). */
    rawMouse: null,
    rumbleEngine: rumble,
    step,
    swallow,
    intent: (p = 0) => players[p].intent,
    buffer: (p = 0) => players[p].intent.buffer,
    setStaminaQuery(p, fn) {
      players[p].intent.buffer.setStaminaQuery(fn);
    },
    setLockOn(p, onOff) {
      players[p].lockOn = !!onOff;
      if (!onOff) players[p].stickFlick.reset();
    },
    /** Binds a player to devices: kbm true/false, pad 'auto' | index | null. Activates the player. */
    bind(p, { kbm = players[p].kbm, pad = players[p].pad } = {}) {
      const pl = players[p];
      if (typeof pl.pad === 'number' && explicitPad[pl.pad] === p) explicitPad[pl.pad] = -1;
      pl.kbm = !!kbm;
      pl.pad = pad;
      if (typeof pad === 'number') {
        explicitPad[pad] = p;
        const pd = [...getPads()].find((x) => x && x.index === pad);
        setDevice(pl, 'pad', padFamily(pd?.id), pad);
      } else if (pl.kbm) setDevice(pl, 'kbm', 'kbm', -1);
      pl.intent.active = true;
    },
    /** The next Menu (Start) press on a pad that no player has explicitly binds it to player p (2P join). */
    join(p) {
      players[p].joining = true;
    },
    setActive(p, onOff) {
      players[p].intent.active = !!onOff;
      if (!onOff) {
        const pl = players[p];
        if (typeof pl.pad === 'number' && explicitPad[pl.pad] === p) explicitPad[pl.pad] = -1;
        clearIntent(pl.intent);
        pl.intent.buffer.reset();
      }
    },
    /** The pad is in use by an active player (focus: its disconnect pauses the game). */
    padInUse(index) {
      for (const pl of players) {
        if (!pl.intent.active) continue;
        if (pl.pad === index || (pl.pad === 'auto' && pl.usedPads.has(index)) || (pl.intent.device === 'pad' && pl.intent.padIndex === index)) return pl.intent.player;
      }
      return -1;
    },
    forgetPad(index) {
      padPrev.delete(index);
      padStickOut.delete(index);
      for (const pl of players) pl.usedPads.delete(index);
    },
    // --- bindings ---
    setLayout(layout) {
      settings.set('input', 'layout', layout === 'er' ? 'er' : 'standard');
      loadTables();
    },
    /** Rebinds a logical button of 'kbm' or 'pad' in the current layout; returns the displaced buttons. */
    rebind(device, button, codes) {
      const layout = cfg.layout === 'er' ? 'er' : 'standard';
      const { table, displaced } = rebindTable(tables[device], button, codes);
      settings.set('input', 'binds', { ...cfg.binds, [`${device}.${layout}`]: diffTable(device, layout, table) });
      loadTables();
      return displaced;
    },
    resetBindings(device = null) {
      const layout = cfg.layout === 'er' ? 'er' : 'standard';
      const binds = { ...cfg.binds };
      for (const d of device ? [device] : ['kbm', 'pad']) delete binds[`${d}.${layout}`];
      settings.set('input', 'binds', binds);
      loadTables();
    },
    reloadSettings: loadTables,
    // --- glyphs ---
    glyph: (command, p = 0) => commandGlyph(command, players[p].intent.family, tables),
    label: (command, p = 0) => commandLabel(command, players[p].intent.family, tables),
    // --- rumble ---
    rumble: (p, kind, amount = 1) => rumble.play(p, kind, amount),
    // --- QA (scripted input, __sim.input) ---
    qaInput(e) {
      const pl = players[e.player ?? 0];
      if (!pl) return false;
      const v = e.value;
      const vx = Array.isArray(v) ? +v[0] || 0 : +(v?.x ?? 0) || 0;
      const vy = Array.isArray(v) ? +v[1] || 0 : +(v?.y ?? 0) || 0;
      if (e.type === 'axis') {
        if (e.action === 'move') Object.assign(pl.qaMove, { x: vx, y: vy });
        else if (e.action === 'look') Object.assign(pl.qaLook, { x: vx, y: vy });
        else if (e.action === 'mouse') {
          pl.qaMouse.x += vx;
          pl.qaMouse.y += vy;
        } else return false;
        return true;
      }
      const bi = BI[QA_ALIAS[e.action] || e.action];
      if (bi === undefined) return false;
      if (e.type === 'release') pl.qaDown[bi] = 0;
      else if (e.type === 'tap') pl.qaLatch[bi] = 1;
      else {
        pl.qaDown[bi] = 1;
        pl.qaLatch[bi] = 1;
      }
      return true;
    },
    clearKeys() {
      keysDown.clear();
      keysLatch.clear();
      mouseDX = 0;
      mouseDY = 0;
    },
    dispose() {
      for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
      offRumble();
      offResume();
      focus.dispose();
    },
  };

  const focus = createFocus({ win, doc, canvas, bus, loop, input: api, getPads, rumble });
  Object.assign(api, {
    setPlaying: (onOff) => focus.setPlaying(onOff),
    requestPointerLock: () => focus.requestLock(),
    releasePointerLock: () => focus.releaseLock(),
    resumeFocus: () => focus.resumeAll(),
    focus,
  });
  focus.setPlaying(playing);
  return api;
}

export const SYSTEM = {
  id: 'input',
  order: STEP_ORDER.input,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const input = createInput({
      win: window,
      doc: document,
      canvas: ctx.core?.renderer?.domElement || document.getElementById('view'),
      bus: ctx.bus,
      loop: ctx.loop,
      settings: ctx.settings,
      // Gameplay runs in the sandbox now; the game mode turns it on when the area starts (W-20 / W-21).
      playing: ctx.mode === 'sandbox',
    });
    ctx.input = input;
    installGlyphCss(document);
    loadKeyboardLayout(navigator);
    // Scripted input of the QA hooks (__sim.input) — the bus event of W-01 is kept for the log.
    ctx.qaHooks?.setInputSink((e) => {
      ctx.bus.emit('qa:input', e);
      input.qaInput(e);
    });
    return {
      step: (frame) => input.step(frame),
      render: (alpha, info) => input.focus.render(info),
      dispose: () => input.dispose(),
    };
  },
};
