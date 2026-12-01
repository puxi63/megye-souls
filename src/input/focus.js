// Focus handling of the input system (TERV 8.4 `input/focus`):
// - tab hidden → main.js pauses the loop ('hidden'); here: held keys are dropped and the rumble stops;
// - Pointer Lock lost while playing (Esc, alt-tab, the browser took it) → loop.pause('pointerlock') + bus
//   'pause:request' { reason: 'pointerlock' } (the pause menu, W-21); resumes when the lock is back (a click on the
//   canvas) or on a pad button;
// - a pad in use by a player disconnects → loop.pause('pad') + 'pause:request' { reason: 'pad', player }; resumes on a
//   pad button (a reconnected or another pad), a key or a click.
// On every resume the input system swallows the buttons held at that moment (no press edge, no tap on release), and
// the loop itself drops the paused time (no step avalanche, core/loop.js).
// `autoResume` (default on) is the stand-in until the pause menu exists: W-21 sets it false and calls resumeAll().

export function createFocus({ win, doc, canvas, bus, loop, input, getPads, rumble }) {
  let playing = false;
  let hadLock = false;
  let releasing = false;
  const prev = new Map(); // pad index → Uint8Array of the button states of the last rendered frame
  const req = { reason: '', player: 0 };
  const lockEvt = { locked: false, raw: null };
  const padEvt = { index: 0, id: '', connected: false };
  const paused = (reason) => loop.pauseReasons().includes(reason);
  const listeners = [];
  const on = (t, type, fn) => {
    t.addEventListener(type, fn);
    listeners.push([t, type, fn]);
  };

  function pauseFor(reason, player = 0) {
    if (paused(reason)) return;
    loop.pause(reason);
    req.reason = reason;
    req.player = player;
    bus.emit('pause:request', req);
  }

  function resume(reason) {
    if (paused(reason)) loop.resume(reason);
  }

  function plainLock() {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* refused without a user gesture: harmless */
    }
  }

  const focus = {
    autoResume: true,
    get playing() {
      return playing;
    },
    get locked() {
      return doc.pointerLockElement === canvas;
    },
    /** Gameplay on / off: pointer lock on click and the focus pauses only while playing. */
    setPlaying(onOff) {
      playing = !!onOff;
      input.playing = playing;
      if (!playing) {
        resume('pointerlock');
        resume('pad');
        if (focus.locked) focus.releaseLock();
      }
    },
    /** Pointer Lock with raw (unadjusted) movement; falls back to a plain lock where the OS has no raw input. */
    requestLock() {
      if (!canvas.requestPointerLock || focus.locked) return;
      let p;
      try {
        p = canvas.requestPointerLock({ unadjustedMovement: true });
      } catch {
        input.rawMouse = false;
        plainLock();
        return;
      }
      if (p && typeof p.then === 'function') {
        p.then(
          () => {
            input.rawMouse = true;
          },
          (e) => {
            if (e && e.name === 'NotSupportedError') {
              input.rawMouse = false;
              plainLock();
            }
          },
        );
      }
    },
    /** Leaves the lock on purpose (a menu): no pause. */
    releaseLock() {
      if (!focus.locked) return;
      releasing = true;
      doc.exitPointerLock?.();
    },
    resumeAll() {
      resume('pointerlock');
      resume('pad');
    },
    /** A key went down (input.js). */
    onKey() {
      if (focus.autoResume && paused('pad')) resume('pad');
    },
    /** A click on the canvas (input.js; the lock request is made there). */
    onClick() {
      if (focus.autoResume && paused('pad')) resume('pad');
    },
    /** Every rendered frame (also while paused): a pad button resumes a focus pause. */
    render() {
      const pads = getPads();
      let edge = false;
      for (let pi = 0; pi < pads.length; pi++) {
        const pad = pads[pi];
        if (!pad || !pad.connected) continue;
        let pv = prev.get(pad.index);
        const fresh = !pv;
        if (fresh) prev.set(pad.index, (pv = new Uint8Array(pad.buttons.length)));
        for (let i = 0; i < pad.buttons.length && i < pv.length; i++) {
          const b = pad.buttons[i];
          const d = b && (b.pressed || b.value > 0.5) ? 1 : 0;
          if (d && !pv[i] && !fresh) edge = true;
          pv[i] = d;
        }
      }
      if (edge && focus.autoResume && (paused('pad') || paused('pointerlock'))) focus.resumeAll();
    },
    dispose() {
      for (const [t, type, fn] of listeners) t.removeEventListener(type, fn);
    },
  };

  on(doc, 'pointerlockchange', () => {
    const locked = focus.locked;
    lockEvt.locked = locked;
    lockEvt.raw = input.rawMouse;
    bus.emit('input:pointerlock', lockEvt);
    if (locked) {
      hadLock = true;
      resume('pointerlock');
      return;
    }
    input.clearKeys(); // mouse buttons held at the moment of the loss would stick
    if (releasing) {
      releasing = false;
      return;
    }
    if (playing && hadLock) pauseFor('pointerlock', 0);
  });
  on(doc, 'pointerlockerror', () => {
    lockEvt.locked = false;
    lockEvt.raw = input.rawMouse;
    bus.emit('input:pointerlock', lockEvt);
  });
  on(win, 'gamepadconnected', (e) => {
    const g = e.gamepad;
    padEvt.index = g?.index ?? -1;
    padEvt.id = g?.id ?? '';
    padEvt.connected = true;
    bus.emit('input:pad', padEvt);
  });
  on(win, 'gamepaddisconnected', (e) => {
    const g = e.gamepad;
    const idx = g?.index ?? -1;
    const player = input.padInUse(idx);
    input.forgetPad(idx);
    prev.delete(idx);
    padEvt.index = idx;
    padEvt.id = g?.id ?? '';
    padEvt.connected = false;
    bus.emit('input:pad', padEvt);
    if (playing && player >= 0) pauseFor('pad', player);
  });
  on(doc, 'visibilitychange', () => {
    if (doc.visibilityState !== 'hidden') return;
    input.clearKeys();
    const pads = getPads();
    for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) rumble.stopPad(pads[i]);
  });
  return focus;
}
