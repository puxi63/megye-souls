// Controls of TERV 4.2: the logical buttons, their behaviour (press, tap / hold), the default keyboard + mouse and
// standard-gamepad tables of both layouts (standard and the ER-style option, K-07) and rebinding.
//
// Three layers:
//   physical code  — a keyboard `KeyboardEvent.code` ('KeyW', 'Space'), a mouse button ('Mouse0'…'Mouse4'), a wheel
//                    notch ('WheelUp' / 'WheelDown'), or a standard-mapping pad button index (0…16)
//   logical button — the rebindable unit (`roll`, `sprintJump`, `light`, …), one table per device and layout
//   command        — what the intent reports for the step (`cmd.roll`, `cmd.jump`, `sprint`, …), see BUTTONS
// Rebinding changes only the physical codes of a logical button; the behaviour of a button never changes.

/** Standard gamepad mapping (https://w3c.github.io/gamepad/#remapping). Xbox names; PS: A = ✕, B = ○, X = □, Y = △. */
export const PAD = Object.freeze({
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16,
});
export const PAD_BUTTON_COUNT = 17;

/**
 * W-34g: a pad CHORD — a modifier button held + a main button pressed — as ONE integer code (so the tables, the
 * settings JSON and rebinding stay integer-only): CHORD_BASE + mod × PAD_BUTTON_COUNT + main. The input engine
 * (input.js) reports the chord's logical button while both are down and swallows the two buttons' own commands while
 * the chord holds (the modifier's tap / long hold never fires). The invocation pair is Y + RB (cast, held = empowered)
 * and Y + LB (the next invocation): every plain pad button is taken (TERV 4.2), Y is the one face button whose own
 * action (interact / two-hand) is a tap or a long hold, never a held state the fight depends on.
 */
export const CHORD_BASE = 1000;
export const padChord = (mod, main) => CHORD_BASE + mod * PAD_BUTTON_COUNT + main;
/** The [mod, main] of a chord code, or null for a plain button. */
export function chordParts(code) {
  if (!Number.isInteger(code) || code < CHORD_BASE) return null;
  const k = code - CHORD_BASE;
  const mod = Math.floor(k / PAD_BUTTON_COUNT);
  const main = k % PAD_BUTTON_COUNT;
  return mod < PAD_BUTTON_COUNT ? [mod, main] : null;
}
/** A valid pad code: a button index or a chord of two different buttons. */
export function isPadCode(c) {
  if (Number.isInteger(c) && c >= 0 && c < PAD_BUTTON_COUNT) return true;
  const p = chordParts(c);
  return !!p && p[0] !== p[1];
}

/** A tap: released after at most this many frames held (TERV 4.2: jump on A tap ≤ 12 f, sprint after 12 f). */
export const TAP_MAX = 12;
/** Y held this many frames toggles the two-handed grip (TERV 4.2). */
export const TWO_HAND_HOLD = 20;

/**
 * Every logical button and its behaviour:
 *   press    → `cmd[cmd]` on the step the button goes down
 *   hold     → `intent[hold]` true while the button is down
 *   tapHold  → released after ≤ `frames` frames: `cmd[tap]` on the release step; held longer: `intent[hold]` true
 *              from frame `frames + 1` while down (no command on that release)
 *   tapLong  → released before `frames` frames: `cmd[tap]` on the release step; reaching `frames`: `cmd[long]` once
 *   long     → W-34h: reaching `frames` held: `cmd[long]` once (no tap command of its own — the same physical code may
 *              also be a press button: the pad's d-pad down is the next quick item on the press AND the stealth art
 *              held 20 f)
 *   axis     → movement keys (W A S D), no command
 * Every button also has its raw state in `intent.btn[name]` (down, pressed, released, frames, heldFor).
 */
export const BUTTONS = Object.freeze({
  moveF: { kind: 'axis' },
  moveB: { kind: 'axis' },
  moveL: { kind: 'axis' },
  moveR: { kind: 'axis' },
  roll: { kind: 'press', cmd: 'roll' },
  jump: { kind: 'press', cmd: 'jump' },
  sprint: { kind: 'hold', hold: 'sprint' },
  sprintJump: { kind: 'tapHold', tap: 'jump', hold: 'sprint', frames: TAP_MAX },
  rollSprint: { kind: 'tapHold', tap: 'roll', hold: 'sprint', frames: TAP_MAX },
  light: { kind: 'press', cmd: 'light' },
  heavy: { kind: 'press', cmd: 'heavy' },
  offhand: { kind: 'press', cmd: 'offhand' },
  skill: { kind: 'press', cmd: 'skill' },
  lockOn: { kind: 'press', cmd: 'lockOn' },
  switchLeft: { kind: 'press', cmd: 'switchLeft' },
  switchRight: { kind: 'press', cmd: 'switchRight' },
  interact: { kind: 'press', cmd: 'interact' },
  twoHand: { kind: 'press', cmd: 'twoHand' },
  interactTwoHand: { kind: 'tapLong', tap: 'interact', long: 'twoHand', frames: TWO_HAND_HOLD },
  useItem: { kind: 'press', cmd: 'useItem' },
  itemNext: { kind: 'press', cmd: 'itemNext' },
  itemPrev: { kind: 'press', cmd: 'itemPrev' },
  item1: { kind: 'press', cmd: 'item1' },
  item2: { kind: 'press', cmd: 'item2' },
  item3: { kind: 'press', cmd: 'item3' },
  item4: { kind: 'press', cmd: 'item4' },
  weaponLeft: { kind: 'press', cmd: 'weaponLeft' },
  weaponRight: { kind: 'press', cmd: 'weaponRight' },
  crouch: { kind: 'press', cmd: 'crouch' },
  throwStone: { kind: 'press', cmd: 'throwStone' },
  // W-34g (TERV-2 1.5, TERV-2b 3.1 / 3.5): the invocations — pressed: the selected one (held 10 f: empowered with 60
  // focus; held 40 f with no charge: TU-04); the next filled slot
  invoke: { kind: 'press', cmd: 'invoke' },
  invokeNext: { kind: 'press', cmd: 'invokeNext' },
  // W-34h (TERV-2b 3.1 / 3.4 / 3.7): the stealth slot's art (keyboard press; the pad's d-pad down HELD 20 f — TERV-2b
  // 3.1 "lopakodó-fogás 1 hely (D-pad le tartva)") and the next throwable of the throw slot
  stealthArt: { kind: 'press', cmd: 'stealthArt' },
  stealthArtHold: { kind: 'long', long: 'stealthArt', frames: 20 },
  throwNext: { kind: 'press', cmd: 'throwNext' },
  pause: { kind: 'press', cmd: 'pause' },
  equipment: { kind: 'press', cmd: 'equipment' },
  // W-61 (merged in W-37): the map — the keyboard M; the pad's View: tap = the map, held 20 f = the equipment
  map: { kind: 'press', cmd: 'map' },
  mapEquipment: { kind: 'tapLong', tap: 'map', long: 'equipment', frames: 20 },
});
export const BUTTON_NAMES = Object.freeze(Object.keys(BUTTONS));

/** Every command an intent can report (`intent.cmd[name]`, true for the one step it happens). */
export const COMMANDS = Object.freeze([
  'roll', 'jump', 'light', 'heavy', 'offhand', 'skill', 'lockOn', 'switchLeft', 'switchRight', 'interact', 'twoHand',
  'useItem', 'itemNext', 'itemPrev', 'item1', 'item2', 'item3', 'item4', 'weaponLeft', 'weaponRight', 'crouch',
  'throwStone', 'pause', 'equipment', 'invoke', 'invokeNext', 'stealthArt', 'throwNext', 'map',
]);

/** The two layouts (K-07): standard = roll on press, separate sprint; 'er' = roll on release of a tap, held = sprint. */
export const LAYOUTS = Object.freeze(['standard', 'er']);

// Keyboard + mouse, TERV 4.2. Mouse3 / Mouse4 are the side buttons ("Egér-4" back / "Egér-5" forward). The target
// switch keys are the PHYSICAL keys right of the left Shift (codes KeyZ / KeyX): labelled Z / X on a US keyboard,
// Y / X on a Hungarian one — the glyphs show the label of the user's layout (glyphs.js, Keyboard Map API).
const KBM_STANDARD = Object.freeze({
  moveF: ['KeyW'], moveB: ['KeyS'], moveL: ['KeyA'], moveR: ['KeyD'],
  roll: ['Space'], sprint: ['ShiftLeft'], jump: ['KeyF'],
  light: ['Mouse0'], heavy: ['Mouse2'], offhand: ['Mouse3', 'AltLeft'], skill: ['Mouse4', 'KeyG'],
  lockOn: ['Mouse1', 'KeyQ'], switchLeft: ['KeyZ'], switchRight: ['KeyX'],
  interact: ['KeyE'], twoHand: ['KeyT'], useItem: ['KeyR'],
  itemNext: ['WheelDown'], itemPrev: ['WheelUp'], item1: ['Digit1'], item2: ['Digit2'], item3: ['Digit3'], item4: ['Digit4'],
  weaponLeft: ['Digit5'], weaponRight: ['Digit6'], crouch: ['KeyC'], throwStone: ['KeyV'],
  pause: ['Escape'], equipment: ['Tab'],
  // W-34g: the invocation beside the throw (V) on the bottom row — B, held = empowered; N the next one
  invoke: ['KeyB'], invokeNext: ['KeyN'],
  // W-34h: the stealth art on H (beside G, the art); the next throwable on the physical KeyY (beside T; labelled Z on a
  // Hungarian keyboard — the glyphs show the user's label)
  stealthArt: ['KeyH'], throwNext: ['KeyY'],
  map: ['KeyM'], // W-61
});
// ER-style on the keyboard too: Space tapped = roll, held = sprint (left Shift still sprints); F = jump.
const KBM_ER = Object.freeze({ ...KBM_STANDARD, roll: [], rollSprint: ['Space'] });

// Standard gamepad, TERV 4.2.
const P = PAD;
const PAD_STANDARD = Object.freeze({
  roll: [P.B], sprintJump: [P.A],
  light: [P.RB], heavy: [P.RT], offhand: [P.LB], skill: [P.LT], lockOn: [P.RS],
  interactTwoHand: [P.Y], useItem: [P.X], itemNext: [P.DOWN], weaponLeft: [P.LEFT], weaponRight: [P.RIGHT],
  crouch: [P.LS], throwStone: [P.UP], pause: [P.MENU], equipment: [], mapEquipment: [P.VIEW], // (W-61: View tap = map, hold = equipment)
  invoke: [padChord(P.Y, P.RB)], invokeNext: [padChord(P.Y, P.LB)], // (W-34g: the chords)
  // W-34h: the stealth art = d-pad down held 20 f (the press is still the next quick item); the next throwable Y + d-pad up
  stealthArtHold: [P.DOWN], throwNext: [padChord(P.Y, P.UP)],
});
// ER-style: B released after a tap = roll, B held = sprint; A = jump at once.
const PAD_ER = Object.freeze({ ...PAD_STANDARD, roll: [], sprintJump: [], rollSprint: [P.B], jump: [P.A] });

const DEFAULTS = { kbm: { standard: KBM_STANDARD, er: KBM_ER }, pad: { standard: PAD_STANDARD, er: PAD_ER } };

/** The default table of a device ('kbm' | 'pad') and layout, as { button: [codes] } (a fresh copy). */
export function defaultTable(device, layout = 'standard') {
  const src = DEFAULTS[device]?.[layout];
  if (!src) throw new Error(`bindings: unknown device/layout ${device}/${layout}`);
  const out = {};
  for (const k of Object.keys(src)) out[k] = src[k].slice();
  return out;
}

/**
 * The effective table: the default of the layout with the user's overrides over it. `overrides` is the stored
 * { button: [codes] } of this device and layout (settings `input.binds['kbm.standard']` …).
 */
export function resolveTable(device, layout, overrides = null) {
  const t = defaultTable(device, layout);
  if (overrides) {
    for (const [button, codes] of Object.entries(overrides)) {
      if (!BUTTONS[button] || !Array.isArray(codes)) continue;
      t[button] = codes.filter((c) => (device === 'pad' ? isPadCode(c) : typeof c === 'string'));
    }
  }
  return t;
}

/**
 * Rebinds one logical button: `codes` replace its physical codes; a code taken by another button of the same table
 * is removed from there (the displaced buttons are returned so a settings screen can show them). Returns
 * { table, displaced: [button] } and does not touch the arguments.
 */
export function rebind(table, button, codes) {
  if (!BUTTONS[button]) throw new Error(`bindings: unknown button ${button}`);
  const out = {};
  const displaced = [];
  for (const k of Object.keys(table)) {
    if (k === button) continue;
    const kept = table[k].filter((c) => !codes.includes(c));
    if (kept.length !== table[k].length) displaced.push(k);
    out[k] = kept;
  }
  out[button] = codes.slice();
  return { table: out, displaced };
}

/** The overrides of `table` against the layout default (what the settings store): only the changed buttons. */
export function diffTable(device, layout, table) {
  const def = defaultTable(device, layout);
  const out = {};
  for (const k of new Set([...Object.keys(def), ...Object.keys(table)])) {
    const a = def[k] || [];
    const b = table[k] || [];
    if (a.length !== b.length || a.some((c, i) => c !== b[i])) out[k] = b.slice();
  }
  return out;
}

/** Compiles a table to a flat list for the per-step scan: [[buttonIndex, code], …] (no allocation per step). */
export function compileTable(table) {
  const out = [];
  for (const [button, codes] of Object.entries(table)) {
    const bi = BUTTON_NAMES.indexOf(button);
    if (bi < 0) continue;
    for (const c of codes) out.push([bi, c]);
  }
  return out;
}

/** The physical codes of a button on a device in the current table (for the glyphs). */
export function codesOf(table, button) {
  return table[button] || [];
}
