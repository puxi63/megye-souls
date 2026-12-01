// The intent object (D-38): what ONE player wants in this simulation step, independent of the device. The input
// system fills one per player at STEP_ORDER.input; everything after it (player actions, camera, HUD glyphs) reads the
// intent, never a device. Allocated once per player, rewritten in place every step (no allocation).
//
// intent = {
//   player, active,            // slot 0 / 1; an inactive slot keeps an all-zero intent
//   frame,                     // the step this intent was written in
//   device, family, padIndex,  // last used device: 'kbm' | 'pad'; glyph family 'kbm' | 'xbox' | 'ps'; pad index or -1
//   move: { x, y, mag },       // left stick / W A S D: x right, y forward, |(x, y)| = mag ≤ 1 (stick space, see moveToWorld)
//   look: { x, y },            // camera delta of this step in radians: x yaw right, y pitch down (invertY applied)
//   lookDevice,                // 'mouse' | 'pad' | null (who moved the camera this step)
//   sprint,                    // held: sprint (pad A held > 12 f, ER: B held > 12 f; Shift)
//   cmd: { roll, jump, light, heavy, offhand, skill, lockOn, switchLeft, switchRight, interact, twoHand, useItem,
//          itemNext, itemPrev, item1…item4, weaponLeft, weaponRight, crouch, throwStone, pause, equipment },
//                              // true on the one step the command happens
//   itemSlot,                  // 0…3 when item1…item4 was pressed this step, else −1
//   btn: { <logical button>: { down, pressed, released, frames, heldFor } },
//                              // raw states: frames = steps held so far (0 when up), heldFor = frames at the release
//                              // (heavy charge, torch tap / raise ≥ 12 f, two-hand hold)
//   buffer,                    // the player's input buffer (buffer.js) — combat consumes from here
// }
import { BUTTON_NAMES, COMMANDS } from './bindings.js';

export function createIntent(player) {
  const cmd = {};
  for (const c of COMMANDS) cmd[c] = false;
  const btn = {};
  for (const b of BUTTON_NAMES) btn[b] = { down: false, pressed: false, released: false, frames: 0, heldFor: 0, swallowed: false };
  return {
    player,
    active: player === 0,
    frame: -1,
    device: 'kbm',
    family: 'kbm',
    padIndex: -1,
    move: { x: 0, y: 0, mag: 0 },
    look: { x: 0, y: 0 },
    lookDevice: null,
    sprint: false,
    cmd,
    itemSlot: -1,
    btn,
    buffer: null,
  };
}

/** Clears the per-step outputs (commands, look, move) of an intent. */
export function clearIntent(it) {
  const c = it.cmd;
  for (let i = 0; i < COMMANDS.length; i++) c[COMMANDS[i]] = false;
  it.itemSlot = -1;
  it.sprint = false;
  it.look.x = 0;
  it.look.y = 0;
  it.lookDevice = null;
  it.move.x = 0;
  it.move.y = 0;
  it.move.mag = 0;
}

/**
 * Camera-relative movement on the ground plane: `yaw` is the camera's rotation about +Y (three.js: yaw 0 looks along
 * −Z). Writes { x, z } (metres per unit of stick) into `out`.
 */
export function moveToWorld(move, yaw, out) {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  // right = (cos, 0, −sin), forward = (−sin, 0, −cos)
  out.x = move.x * c - move.y * s;
  out.z = -move.x * s - move.y * c;
  return out;
}
