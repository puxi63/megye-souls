// copied from kozepfold-asas/game/src/ui/glyphs.js on 2026-11-12, adapted: souls commands instead of the digging actions, glyphs built from the live binding tables, PlayStation glyphs (pad family from Gamepad.id), keyboard labels from the user's layout (Keyboard Map API)
//
// Button glyphs per device family (TERV 4.2): 'kbm' (keyboard + mouse), 'xbox' (also every other standard pad) and
// 'ps' (Sony pads, detected from Gamepad.id). The HUD asks for the glyph of a COMMAND ('roll', 'light', 'sprint', …);
// the glyph is built from the current binding tables, so rebinding and the ER layout change the glyphs too.
//
//   import { commandGlyph, installGlyphCss } from './input/glyphs.js';
//   installGlyphCss();  el.innerHTML = commandGlyph('roll', 'ps', input.tables);   // or input.glyph('roll', player)
import { BUTTONS, chordParts } from './bindings.js';

/** The glyph family of a pad from its Gamepad.id: Sony vendor 054c or a Sony name → 'ps'; everything else 'xbox'. */
export function padFamily(id = '') {
  const s = String(id);
  // (W-55: an Xbox pad first — the Xbox Wireless Controller's id also says "Wireless Controller", like a DualShock 4)
  if (/xbox|xinput|045e/i.test(s)) return 'xbox';
  if (/054c|dualsense|dualshock|playstation|wireless controller/i.test(s)) return 'ps';
  return 'xbox';
}

const PAD_LABELS = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Xbox'],
  ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'],
};
// Face-button colour classes (CSS below): Xbox A green, B red, X blue, Y yellow; PS ✕ blue, ○ red, □ pink, △ green.
const FACE_CLASS = {
  xbox: ['pa', 'pbb', 'px', 'py'],
  ps: ['psx', 'pso', 'psq', 'pst'],
};

/** Plain-text label of a pad button (standard mapping index) for a family. */
export function padLabel(index, family = 'xbox') {
  const ch = chordParts(index); // (W-34g: a chord "Y + RB")
  if (ch) return `${padLabel(ch[0], family)} + ${padLabel(ch[1], family)}`;
  return (PAD_LABELS[family] || PAD_LABELS.xbox)[index] ?? `#${index}`;
}

// Keyboard labels: the user's layout when the Keyboard Map API gives it (Chrome, secure context), else US labels.
let layoutMap = null;
const NAMED = {
  Space: 'Szóköz', ShiftLeft: 'Shift', ShiftRight: 'j.Shift', AltLeft: 'Alt', AltRight: 'AltGr', ControlLeft: 'Ctrl',
  ControlRight: 'j.Ctrl', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse1: 'Középső gomb', Mouse3: 'Egér-4', Mouse4: 'Egér-5', WheelUp: 'Görgő', WheelDown: 'Görgő',
};

/** Sets the code → key map of the user's keyboard (a Map from navigator.keyboard.getLayoutMap(), or null). */
export function setKeyboardLayoutMap(map) {
  layoutMap = map || null;
}

/** Reads the layout map once (async; harmless if the API is missing or refused). */
export async function loadKeyboardLayout(nav = globalThis.navigator) {
  try {
    if (nav?.keyboard?.getLayoutMap) setKeyboardLayoutMap(await nav.keyboard.getLayoutMap());
  } catch {
    /* not available: US labels */
  }
  return layoutMap;
}

/** Plain-text label of a keyboard / mouse code ('KeyZ' → 'Y' on a Hungarian layout, 'Z' otherwise). */
export function keyLabel(code) {
  if (NAMED[code]) return NAMED[code];
  if (code === 'Mouse0') return 'Bal egérgomb';
  if (code === 'Mouse2') return 'Jobb egérgomb';
  const mapped = layoutMap?.get?.(code);
  if (mapped && mapped.length === 1) return mapped.toUpperCase();
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

const k = (t) => `<span class="k${t.length > 2 ? ' kw' : ''}">${t}</span>`;
const or = '<span class="or">/</span>';
const MOUSE = (side) => `<span class="k km" title="${side === 'L' ? 'Bal egérgomb' : side === 'R' ? 'Jobb egérgomb' : 'Középső egérgomb'}"><svg viewBox="0 0 16 22" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="19" rx="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 1.5v7M1.5 8.5h13" stroke="currentColor" stroke-width="1.3"/>${
  side === 'L' ? '<path d="M2.4 8V7.6A5.6 5.6 0 0 1 7.2 2.4V8z" fill="currentColor"/>'
    : side === 'R' ? '<path d="M13.6 8V7.6A5.6 5.6 0 0 0 8.8 2.4V8z" fill="currentColor"/>'
      : '<rect x="6.6" y="3.2" width="2.8" height="4.6" rx="1.2" fill="currentColor"/>'}</svg></span>`;
const pb = (t, cls) => `<span class="pb ${cls}">${t}</span>`;
const DPAD = (dirs) => `<span class="pb pd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2.5h6v6.5h6.5v6H15v6.5H9V15H2.5V9H9z" fill="#2a2620" stroke="#d8ccb0" stroke-width="1.2"/>${dirs.map((d) => ({
  up: '<path d="M9.8 3.3h4.4v5.7H9.8z"/>', down: '<path d="M9.8 15h4.4v5.7H9.8z"/>', left: '<path d="M3.3 9.8h5.7v4.4H3.3z"/>', right: '<path d="M15 9.8h5.7v4.4H15z"/>',
})[d]).join('').replace(/<path /g, '<path fill="#f0d890" ')}</svg></span>`;
const STICK = (t) => `<span class="pb ps-stick">${t}</span>`;

/** HTML of one physical code. device 'kbm' | 'pad'; family for pads 'xbox' | 'ps'. */
export function codeGlyph(code, device, family = 'xbox') {
  if (device === 'pad') {
    const fam = family === 'ps' ? 'ps' : 'xbox';
    const ch = chordParts(code); // W-34g: a chord — the two buttons with a plus
    if (ch) return `${codeGlyph(ch[0], device, family)}<span class="or">+</span>${codeGlyph(ch[1], device, family)}`;
    if (code >= 12 && code <= 15) return DPAD([['up', 'down', 'left', 'right'][code - 12]]);
    const label = padLabel(code, fam);
    if (code <= 3) return pb(label, FACE_CLASS[fam][code]);
    return pb(label, 'pt');
  }
  if (code === 'Mouse0') return MOUSE('L');
  if (code === 'Mouse2') return MOUSE('R');
  if (code === 'Mouse1') return MOUSE('M');
  return k(keyLabel(code));
}

/** The logical buttons that produce a command (press, tap, long hold or held state). */
export function buttonsOf(command) {
  const out = [];
  for (const [name, b] of Object.entries(BUTTONS)) {
    if (b.cmd === command || b.tap === command || b.long === command || b.hold === command) out.push(name);
  }
  return out;
}

/** Physical codes of a command in a table (deduplicated, in table order). */
function codesOfCommand(command, table) {
  const out = [];
  for (const b of buttonsOf(command)) for (const c of table[b] || []) if (!out.includes(c)) out.push(c);
  return out;
}

/**
 * HTML glyph of a command for a family: 'kbm' uses tables.kbm, 'xbox' / 'ps' use tables.pad. The pseudo-commands
 * 'move', 'look' and the stick flick of the target switch have fixed glyphs. Returns '' for an unbound command.
 */
export function commandGlyph(command, family, tables) {
  const pad = family === 'xbox' || family === 'ps';
  if (command === 'move') return pad ? STICK(family === 'ps' ? 'L' : 'LS') : k('W') + k('A') + k('S') + k('D');
  if (command === 'look') return pad ? STICK(family === 'ps' ? 'R' : 'RS') : '<span class="k kw">Egér</span>';
  const codes = codesOfCommand(command, pad ? tables.pad : tables.kbm);
  const parts = codes.map((c) => codeGlyph(c, pad ? 'pad' : 'kbm', family));
  if (pad && (command === 'switchLeft' || command === 'switchRight')) parts.unshift(STICK(`${family === 'ps' ? 'R' : 'RS'} ${command === 'switchLeft' ? '←' : '→'}`));
  return parts.join(or);
}

/** Plain-text label of a command ('B', '○', 'Szóköz', 'Egér-4 / Alt'), for logs and aria labels. */
export function commandLabel(command, family, tables) {
  const pad = family === 'xbox' || family === 'ps';
  if (command === 'move') return pad ? 'bal bot' : 'W A S D';
  if (command === 'look') return pad ? 'jobb bot' : 'egér';
  return codesOfCommand(command, pad ? tables.pad : tables.kbm).map((c) => (pad ? padLabel(c, family) : keyLabel(c))).join(' / ');
}

/** The stylesheet of the glyph spans (key caps, mouse, pad buttons, D-pad). */
export const GLYPH_CSS = `
.k{display:inline-flex;align-items:center;justify-content:center;min-width:1.5em;height:1.5em;padding:0 .3em;margin:0 .1em;border:1px solid #d8ccb0;border-radius:.25em;font:600 .85em/1 Georgia,serif;color:#f0e6cc;background:#2a2620;box-sizing:border-box;vertical-align:middle}
.k.kw{padding:0 .5em}
.k.km{padding:0 .15em;min-width:1.2em}
.k.km svg{width:.9em;height:1.25em}
.or{margin:0 .25em;opacity:.7}
.pb{display:inline-flex;align-items:center;justify-content:center;min-width:1.5em;height:1.5em;padding:0 .25em;margin:0 .1em;border-radius:.75em;font:700 .8em/1 system-ui,sans-serif;color:#f4f0e6;background:#3a3832;box-sizing:border-box;vertical-align:middle}
.pb.pt{border-radius:.3em;background:#4a463e}
.pb.pa{background:#3d8a3d}.pb.pbb{background:#b83a32}.pb.px{background:#2f63b8}.pb.py{background:#c9a227;color:#221d10}
.pb.psx{background:#2a2a34;color:#8fb8f0}.pb.pso{background:#2a2a34;color:#f08a8a}.pb.psq{background:#2a2a34;color:#e0a0e0}.pb.pst{background:#2a2a34;color:#6ad0b0}
.pb.pd{background:none;padding:0}.pb.pd svg{width:1.5em;height:1.5em}
.pb.ps-stick{border-radius:50%;background:#2a2620;border:1px solid #d8ccb0}
`;

/** Adds the glyph stylesheet to the document once. */
export function installGlyphCss(doc = globalThis.document) {
  if (!doc || doc.getElementById('glyph-css')) return;
  const st = doc.createElement('style');
  st.id = 'glyph-css';
  st.textContent = GLYPH_CSS;
  doc.head.appendChild(st);
}
