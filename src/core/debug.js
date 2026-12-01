// The debug line: one fixed DOM line with the WebGL renderer string, the mode and the loop state (TERV 7.3: the title
// screen's debug line shows which GPU draws — UHD 630 or T1000, question #6). Visible on the title screen always, and
// everywhere with ?debug=1 or settings.core.debug. The DOM is written at most 4 times a second and only when the text
// changed (the old game's HUD-DOM writes cost 14–24 ms hitches).
//
// Extension points for later items:
//   debug.add('hero', () => `hp ${hp}`);        // one more field on the line
//   debug.key('F9', 'reload data', fn);        // a debug hotkey (only active while debugging)

export function createDebug({ el, rendererString, mode, loop, enabled = false }) {
  const fields = [];
  const keys = new Map();
  let visible = false;
  let shownText = '';
  let frames = 0;
  let windowT = -1;
  let fps = 0;
  let forced = false; // the title screen keeps it on

  console.info(`[renderer] ${rendererString}`);

  function text() {
    const s = loop.stats;
    let t = `${rendererString}\n${mode} · ${fps.toFixed(1)} fps · ${s.locked ? 'vsync-lock' : 'accum'} (median ${s.median.toFixed(2)} ms) · step ${s.frame}`;
    if (loop.paused) t += ` · paused: ${loop.pauseReasons().join(',')}`;
    for (const [name, fn] of fields) {
      try {
        t += ` · ${name} ${fn()}`;
      } catch (e) {
        t += ` · ${name} ?`;
      }
    }
    return t;
  }

  function apply() {
    el.hidden = !visible;
    if (!visible) return;
    const t = text();
    if (t !== shownText) {
      el.textContent = t;
      shownText = t;
    }
  }

  loop.onFrame((info) => {
    frames++;
    if (windowT < 0) windowT = info.t;
    const span = info.t - windowT;
    if (span >= 250) {
      fps = (frames * 1000) / span;
      frames = 0;
      windowT = info.t;
      apply();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!enabled) return;
    const k = keys.get(e.code);
    if (k) {
      e.preventDefault();
      k.fn();
    }
  });

  const debug = {
    get visible() {
      return visible;
    },
    /** On / off (?debug=1, the settings switch). */
    setEnabled(on) {
      enabled = !!on;
      visible = enabled || forced;
      apply();
    },
    /** The title screen forces the line on (renderer string), whatever the setting. */
    force(on) {
      forced = on;
      visible = on || enabled;
      apply();
    },
    add(name, fn) {
      fields.push([name, fn]);
    },
    key(code, label, fn) {
      keys.set(code, { label, fn });
    },
    /** The current text (QA). */
    text,
  };
  visible = enabled;
  apply();
  return debug;
}
