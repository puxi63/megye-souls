// The frame tables of the player's actions (TERV 4.1, 4.3, 4.4, 4.6, 4.9; JK-08/09/12/16/17; D-46, D-47). This file is
// the AUTHORITY for every combat timing: src/combat/** reads it, the clip events of W-08b must equal it
// (qa/anim/events.mjs, the clip's "row": "sword.light1"), qa/combat/data-lint.mjs checks it. No timing is hard-coded
// in the combat code.
//
// An attack row: { S, A, R, RC?, CH?, stam, stance, MV, HS, step, arc, type, feel, knock, … }, frames at 60 Hz:
//   S startup · A active · R recovery (the action is S + A + R animation frames long)
//   RC roll-cancel after the end of the active phase · CH chain window after the end of the active phase (CH = RC − 4,
//   at least 6, only for chainable actions — TERV 4.4). RC and CH are REAL frames from the press (D-46): hitstop does
//   not delay them, and on a hit they open 4 f earlier (`ON_HIT_EARLY`). The free phase (S + A + R) is animation time.
//   stam stamina cost · stance stance damage (poise damage = 4 × stance, JK-06) · MV motion value on the AP ·
//   HS hitstop = clamp(round(2 + 0.4 × stance), 2, 12) (TERV 4.9; crits 14) · step forward step in m in the last 60 %
//   of the startup (Lép, JK-16) · arc the procedural hitbox (src/combat/hitbox.js; W-08b clips replace the shape, not
//   the timing) · type damage type · feel hit-feel class (src/combat/hit.js tables) · knock knockback class.
// Event frames for the clips (src/anim/events.js expectedEvents): hitOn S, hitOff S+A, cancel S+A+RC, chain S+A+CH,
// end S+A+R, trailOn S−2, trailOff S+A+5, smear S.
//
// Arcs (TERV 4.4 "Ív"; JK-12): kind 'diagonal' | 'horizontal' | 'vertical' | 'thrust'; deg = the arc swept during the
// active phase; plane = the tilt of the swing plane from the horizontal (wall catch only if ≤ 30°, TERV 4.1/12);
// from = 'right' | 'left' (where a slash starts, seen from the attacker). Vertical: from/to = elevation in degrees.
// DEVIATION (W-06, documented in NOTES-W06): the sword L1/L2 plane is 30°, not the 35° of TERV 4.4 — with the
// ≤ 30° rule a 35° arc could never catch, but TERV 4.1/12, the 4.9 checklist and W-08b require "hugging the wall:
// catches"; the corridor-centre "no catch" comes from the depth (1.28 m → 0.08 m < 0.20 m), not from the angle.

import { artKeepAway, artKnifeFan, artPackSweep, artRangerThrust, artStaffSweep } from './skills/arts.js';
import { thrKnife, thrSmoke, thrStone } from './skills/thrown.js';
import { EMP_SPEC, empoweredRow, finisherRows, finThrowFinish, kneeSecondRow } from './skills/focus.js';

/**
 * W-34f (TERV-2b 3.2 / 3.8, src/data/skills/focus.js): a class table with its EMPOWERED art rows (`<key>Emp`, one per
 * art of the table that has an EMP_SPEC; the knee strike's 2nd blow `kneeStrikeEmp2`) and its FINISHER rows (from its
 * riposte: `finRangerRiposte`, `finKneel`) merged in — frozen. The rows are ordinary frames.js rows (the clips, the
 * data-lint, the timeline see them).
 */
function withFocus(t) {
  const o = { ...t };
  for (const k of Object.keys(t)) {
    if (!EMP_SPEC[k] || !t[k] || typeof t[k] !== 'object') continue;
    o[`${k}Emp`] = empoweredRow(t[k], k);
    if (k === 'kneeStrike') o.kneeStrikeEmp2 = kneeSecondRow(t[k]);
  }
  if (t.riposte) Object.assign(o, finisherRows(t.riposte));
  return Object.freeze(o);
}

/** TERV 4.9: hitstop of a hit of stance damage `stance`. */
export const hitstopOf = (stance) => Math.max(2, Math.min(12, Math.round(2 + 0.4 * stance)));
/** TERV 4.4 / JK-06: the poise damage of a player hit. */
export const poiseOf = (stance) => 4 * stance;
/** TERV 4.4: the chain window of a chainable action. */
export const chainOf = (RC) => Math.max(6, RC - 4);

/** On a hit, RC and CH open this many real frames earlier (TERV 4.1/6). */
export const ON_HIT_EARLY = 4;

// ---------------------------------------------------------------------------------------------------- arcs
const DIAG_R = Object.freeze({ kind: 'diagonal', deg: 100, plane: 30, from: 'right' });
const DIAG_L = Object.freeze({ kind: 'diagonal', deg: 100, plane: 30, from: 'left' });
const VERT = Object.freeze({ kind: 'vertical', from: 75, to: -40 });
const THRUST = Object.freeze({ kind: 'thrust', len: 0.6, pitch: -8 });
const D_DIAG_R = Object.freeze({ kind: 'diagonal', deg: 80, plane: 45, from: 'right' });
const D_DIAG_L = Object.freeze({ kind: 'diagonal', deg: 80, plane: 45, from: 'left' });
const D_THRUST = Object.freeze({ kind: 'thrust', len: 0.45, pitch: -8 });
const TORCH_R = Object.freeze({ kind: 'horizontal', deg: 110, plane: 0, from: 'left' }); // the left hand swings left → right
const TORCH_L = Object.freeze({ kind: 'horizontal', deg: 110, plane: 0, from: 'right' });

// ---------------------------------------------------------------------------------------------------- straight sword
/** Egyenes kard (TERV 4.4): 1H/2H, reach 1.6 m, crit 100, light chain 3. */
/** TERV 4.6: the critical stomp on the crawling hand (criticals.stomp); also `sword.stomp` / `dagger.stomp`, the keys the
 *  hero's stomp clips name (W-15: an action's clip row is "<class>.<name>", src/actors/actor.js rowKeyOf). */
const STOMP = Object.freeze({ S: 12, A: 2, R: 10, stam: 0, MV: 0, HS: 14, crit: 'stomp', type: 'blunt', feel: 'critical', dist: 1.2, kill: true });

// W-34a (TERV-2 1.3 "Les-szúrás"; src/data/skills/stealth.js): the ambush — the backstab from hiding, MV × 1.25, a
// critical (`crit: 'backstab'`: the victims play their backstabbed reaction; `ambush` the cover variant). 'rise' (tall
// grass, reeds, a ditch): the backstab's 72 f, the hero rises out of the crouch and closes up to 1.6 m (`lunge`);
// 'hedge' (the user, 2026-11-20): a longer wind-up — he bursts through the hedge gap from up to 2.4 m, grabs the shoulder,
// stabs (S 42, 80 f). `lunge` { from, to, standoff }: the capsule moves towards the target over animation frames
// from…to, stopping `standoff` m from its centre (actions.js stepCrit).
const ambushOf = (backstab, MV, variant) => Object.freeze(variant === 'hedge'
  ? { ...backstab, S: 42, R: 36, MV, ambush: 'hedge', lunge: Object.freeze({ from: 4, to: 34, standoff: 0.85 }) }
  : { ...backstab, MV, ambush: 'rise', lunge: Object.freeze({ from: 4, to: 26, standoff: 0.85 }) });

export const sword = withFocus({
  chain: 3,
  rollAttackS: 14,
  light1: Object.freeze({ S: 18, A: 4, R: 24, RC: 16, CH: 12, stam: 13, stance: 5, MV: 1.0, HS: 4, step: 0.5, arc: DIAG_R, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  light2: Object.freeze({ S: 15, A: 4, R: 24, RC: 16, CH: 12, stam: 13, stance: 5, MV: 1.0, HS: 4, step: 0.4, arc: DIAG_L, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  light3: Object.freeze({ S: 18, A: 5, R: 28, RC: 16, CH: 12, stam: 13, stance: 6, MV: 1.1, HS: 4, step: 0.4, arc: VERT, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  // W-34f (TERV-2b 2.4 PE-04 "Negyedik csapás"): the talent's 4th light of the chain — 16 / 5 / 30, MV 1.25, stance 8; a
  // rising backhand. Its own key (not `light4`: the base chain stays 3 — TERV 4.1/8); the controller chains it only
  // with the talent (fighter.mods.fourthLight).
  lightTalent: Object.freeze({ S: 16, A: 5, R: 30, RC: 16, CH: 12, stam: 13, stance: 8, MV: 1.25, HS: 5, step: 0.4, arc: DIAG_L, type: 'slash', feel: 'light', knock: 'light', chainable: true, talent: 'PE-04' }),
  heavy: Object.freeze({ S: 32, A: 5, R: 30, RC: 20, stam: 21, stance: 10, MV: 1.5, HS: 6, step: 0.7, arc: THRUST, type: 'pierce', feel: 'heavy', knock: 'thrust', heavy: true, track: 10 }),
  // Charged: the heavy's startup runs to `gate`; still held → charge up to +chargeMax f; S counts from the release.
  charged: Object.freeze({ S: 14, A: 5, R: 32, RC: 20, stam: 28, stance: 30, MV: 2.1, HS: 12, step: 0.6, arc: VERT, type: 'slash', feel: 'charged', knock: 'charged', heavy: true, track: 10, gate: 18, chargeMax: 30 }),
  running: Object.freeze({ S: 20, A: 5, R: 26, RC: 16, stam: 15, stance: 6, MV: 1.15, HS: 4, step: 1.8, arc: Object.freeze({ kind: 'diagonal', deg: 90, plane: 40, from: 'right' }), type: 'slash', feel: 'light', knock: 'light' }),
  jumpLight: Object.freeze({ S: 20, A: 4, R: 20, stam: 13, stance: 8, MV: 1.15, HS: 5, step: 1.0, arc: VERT, type: 'slash', feel: 'light', knock: 'light', air: true }),
  jumpHeavy: Object.freeze({ S: 30, A: 6, R: 28, stam: 21, stance: 20, MV: 1.7, HS: 10, step: 1.0, arc: VERT, type: 'slash', feel: 'charged', knock: 'charged', heavy: true, air: true, track: 10 }),
  rollAttack: Object.freeze({ S: 14, A: 4, R: 24, RC: 16, stam: 13, stance: 5, MV: 0.95, HS: 4, step: 0.8, arc: THRUST, type: 'pierce', feel: 'light', knock: 'thrust' }),
  // Guard counter (needs a shield block — W-17b drives it; the row is here because it is a sword row).
  guardCounter: Object.freeze({ S: 22, A: 5, R: 30, RC: 18, stam: 16, stance: 30, MV: 1.45, HS: 12, step: 0.5, arc: DIAG_R, type: 'slash', feel: 'charged', knock: 'heavy', heavy: true, track: 10 }),
  // Criticals (TERV 4.4 / 4.6): the whole animation is S + A + R; the damage lands at S [értelmezés: S is ours, the
  // TERV gives only the length 84 / 72 f and the multiplier]. Invulnerable throughout.
  riposte: Object.freeze({ S: 40, A: 2, R: 42, stam: 0, MV: 3.45, HS: 14, crit: 'riposte', type: 'pierce', feel: 'critical' }),
  backstab: Object.freeze({ S: 34, A: 2, R: 36, stam: 0, MV: 2.3, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }),
  ambush: ambushOf({ S: 34, A: 2, R: 36, stam: 0, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }, 2.88, 'rise'),
  ambushHedge: ambushOf({ S: 34, A: 2, R: 36, stam: 0, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }, 2.88, 'hedge'),
  // W-34a (TERV-2b 3.2 #1): the one-handed sword's art "kósza-döfés" (src/data/skills/arts.js)
  artRangerThrust,
  stomp: STOMP,
  // W-17c: the ability of the two-handed grip — "kósza-állás" (TERV 4.4, LT, cd 6 s): a 30 f stance whose window
  // f4–16 catches a PARRYABLE enemy blow from the front (no damage) and answers it at once with the counter cut below;
  // without a blow the stance ends after its 30 f and recovers R 24 [értelmezés: 30 + 24 = 54 f]. Stamina 14 at the
  // start (the counter costs nothing more). Not an attack row (`kind: 'stance'`: data-lint checks it apart).
  stance: Object.freeze({ kind: 'stance', hold: 30, from: 4, to: 16, R: 24, stam: 14, cooldown: 360 }),
  stanceCounter: Object.freeze({ S: 6, A: 4, R: 28, stam: 0, stance: 22, MV: 1.6, HS: 11, step: 0.3, arc: DIAG_R, type: 'slash', feel: 'charged', knock: 'heavy', heavy: true, track: 8, ability: 'stance' }),
});

// ---------------------------------------------------------------------------------------------------- dagger
/** Tőr (TERV 4.4): 1H, reach 1.1 m, crit 130, light chain 4 (L4 a thrust). */
export const dagger = withFocus({
  chain: 4,
  rollAttackS: 10,
  light1: Object.freeze({ S: 12, A: 3, R: 20, RC: 8, CH: 6, stam: 9, stance: 3, MV: 1.0, HS: 3, step: 0.4, arc: D_DIAG_R, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  light2: Object.freeze({ S: 10, A: 3, R: 20, RC: 8, CH: 6, stam: 9, stance: 3, MV: 1.0, HS: 3, step: 0.3, arc: D_DIAG_L, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  light3: Object.freeze({ S: 10, A: 3, R: 20, RC: 8, CH: 6, stam: 9, stance: 3, MV: 1.0, HS: 3, step: 0.3, arc: D_DIAG_R, type: 'slash', feel: 'light', knock: 'light', chainable: true }),
  light4: Object.freeze({ S: 10, A: 3, R: 20, RC: 8, CH: 6, stam: 9, stance: 3, MV: 1.0, HS: 3, step: 0.3, arc: D_THRUST, type: 'pierce', feel: 'light', knock: 'thrust', chainable: true }),
  heavy: Object.freeze({ S: 22, A: 4, R: 28, RC: 14, stam: 15, stance: 6, MV: 1.45, HS: 4, step: 0.6, arc: D_THRUST, type: 'pierce', feel: 'heavy', knock: 'thrust', heavy: true, track: 10 }),
  // Charged: two thrusts (hits: 2 — the once-per-swing list resets in the middle of the active phase).
  charged: Object.freeze({ S: 10, A: 4, R: 30, RC: 16, stam: 20, stance: 18, MV: 2.0, HS: 9, step: 0.7, arc: D_THRUST, type: 'pierce', feel: 'charged', knock: 'thrust', heavy: true, track: 10, gate: 12, chargeMax: 30, hits: 2 }),
  running: Object.freeze({ S: 14, A: 4, R: 22, RC: 10, stam: 11, stance: 6, MV: 1.15, HS: 4, step: 1.6, arc: D_THRUST, type: 'pierce', feel: 'light', knock: 'thrust' }),
  jumpLight: Object.freeze({ S: 20, A: 4, R: 18, stam: 9, stance: 5, MV: 1.1, HS: 4, step: 1.0, arc: VERT, type: 'slash', feel: 'light', knock: 'light', air: true }),
  jumpHeavy: Object.freeze({ S: 26, A: 5, R: 26, stam: 15, stance: 12, MV: 1.6, HS: 7, step: 1.0, arc: VERT, type: 'pierce', feel: 'charged', knock: 'charged', heavy: true, air: true, track: 10 }),
  rollAttack: Object.freeze({ S: 10, A: 3, R: 20, RC: 8, stam: 9, stance: 3, MV: 0.9, HS: 3, step: 0.8, arc: D_THRUST, type: 'pierce', feel: 'light', knock: 'thrust' }),
  guardCounter: Object.freeze({ S: 20, A: 4, R: 26, RC: 14, stam: 12, stance: 18, MV: 1.4, HS: 9, step: 0.4, arc: D_THRUST, type: 'pierce', feel: 'charged', knock: 'heavy', heavy: true, track: 10 }),
  riposte: Object.freeze({ S: 40, A: 2, R: 42, stam: 0, MV: 4.2, HS: 14, crit: 'riposte', type: 'pierce', feel: 'critical' }),
  backstab: Object.freeze({ S: 34, A: 2, R: 36, stam: 0, MV: 2.94, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }),
  // W-34a: the ambush (2.94 × 1.25 = 3.68, TERV-2 1.3) and the alternative art "késlegyező" (TERV-2b 3.2 #4)
  ambush: ambushOf({ S: 34, A: 2, R: 36, stam: 0, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }, 3.68, 'rise'),
  ambushHedge: ambushOf({ S: 34, A: 2, R: 36, stam: 0, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }, 3.68, 'hedge'),
  artKnifeFan,
  stomp: STOMP,
  // W-17c (TERV 4.4): the ability "oldallépő szúrás" (LT, cd 6 s; a dagger cannot be gripped two-handed, so LT is the
  // ability whenever the left hand does not own LT — empty or the second dagger): a 0.9 m side step over f0–10 with
  // i-frames f2–10 (to the stick's side; neutral: to the left), then the thrust — S 18 counts from the press
  // [értelmezés], the forward step over f10–18 (`stepFrom`).
  sideStep: Object.freeze({ S: 18, A: 3, R: 22, stam: 16, stance: 8, MV: 1.3, HS: 5, step: 0.4, stepFrom: 10, side: Object.freeze({ dist: 0.9, to: 10 }), iframes: Object.freeze([2, 10]), arc: D_THRUST, type: 'pierce', feel: 'light', knock: 'thrust', track: 8, ability: 'sideStep' }),
  // W-17c (TERV 4.4 / 5.1 "kettős tőr"): two westernesse daggers — LB parries with the left one (6 / 10 / 26, stamina 10)
  dualParry: Object.freeze({ kind: 'parry', S: 6, A: 10, R: 26, stam: 10 }),
});

// ---------------------------------------------------------------------------------------------------- mace (W-17a)
// Arcs (TERV 4.4 "Ív"): mace L 90° diagonal — a plane of 40° (> 30°: never catches a wall, TERV 4.1/12; the mace is
// the corridor weapon of the barrows), L3 / every heavy vertical. The roll attack and the guard counter are the L1
// diagonal (the mace does not thrust). Every mace blow is blunt (the deep sub layer on every hit: hit.js, striker
// 'blunt'). The charged smash raises a small dust ring of 1.0 m at the impact (`ring`, TERV 4.4; resolve.js).
const M_DIAG_R = Object.freeze({ kind: 'diagonal', deg: 90, plane: 40, from: 'right' });
const M_DIAG_L = Object.freeze({ kind: 'diagonal', deg: 90, plane: 40, from: 'left' });
const M_VERT = Object.freeze({ kind: 'vertical', from: 80, to: -35 });

/** Buzogány (TERV 4.4): 1H/2H, reach 1.4 m, crit 100, blunt, light chain 3 (L3 vertical). */
export const mace = withFocus({
  chain: 3,
  rollAttackS: 17,
  light1: Object.freeze({ S: 21, A: 4, R: 27, RC: 18, CH: 14, stam: 15, stance: 6, MV: 1.05, HS: 4, step: 0.4, arc: M_DIAG_R, type: 'blunt', feel: 'light', knock: 'light', chainable: true }),
  light2: Object.freeze({ S: 18, A: 4, R: 27, RC: 18, CH: 14, stam: 15, stance: 6, MV: 1.05, HS: 4, step: 0.4, arc: M_DIAG_L, type: 'blunt', feel: 'light', knock: 'light', chainable: true }),
  light3: Object.freeze({ S: 21, A: 5, R: 31, RC: 18, CH: 14, stam: 15, stance: 7, MV: 1.15, HS: 5, step: 0.4, arc: M_VERT, type: 'blunt', feel: 'light', knock: 'light', chainable: true }),
  // W-34f (PE-04): the talent's 4th light (16 / 5 / 30, MV 1.25, stance 8 — the TERV gives one row for sword and mace)
  lightTalent: Object.freeze({ S: 16, A: 5, R: 30, RC: 18, CH: 14, stam: 15, stance: 8, MV: 1.25, HS: 5, step: 0.4, arc: M_DIAG_L, type: 'blunt', feel: 'light', knock: 'light', chainable: true, talent: 'PE-04' }),
  heavy: Object.freeze({ S: 38, A: 5, R: 33, RC: 22, stam: 24, stance: 12, MV: 1.6, HS: 7, step: 0.6, arc: M_VERT, type: 'blunt', feel: 'heavy', knock: 'heavy', heavy: true, track: 10 }),
  // Charged: the heavy's startup runs to `gate` (≈ 0.55 S, as the sword 18 / 32 and the dagger 12 / 22), then ≤ +30 f
  charged: Object.freeze({ S: 16, A: 5, R: 35, RC: 22, stam: 31, stance: 34, MV: 2.2, HS: 12, step: 0.4, arc: M_VERT, type: 'blunt', feel: 'charged', knock: 'charged', heavy: true, track: 10, gate: 21, chargeMax: 30, ring: 1.0 }),
  running: Object.freeze({ S: 23, A: 5, R: 29, RC: 18, stam: 17, stance: 7, MV: 1.2, HS: 5, step: 1.8, arc: M_DIAG_R, type: 'blunt', feel: 'light', knock: 'light' }),
  jumpLight: Object.freeze({ S: 23, A: 5, R: 22, stam: 15, stance: 9, MV: 1.15, HS: 6, step: 0.9, arc: M_VERT, type: 'blunt', feel: 'light', knock: 'light', air: true }),
  jumpHeavy: Object.freeze({ S: 34, A: 6, R: 30, stam: 24, stance: 22, MV: 1.75, HS: 11, step: 0.9, arc: M_VERT, type: 'blunt', feel: 'charged', knock: 'charged', heavy: true, air: true, track: 10 }),
  rollAttack: Object.freeze({ S: 17, A: 4, R: 27, RC: 18, stam: 15, stance: 6, MV: 1.0, HS: 4, step: 0.7, arc: M_DIAG_R, type: 'blunt', feel: 'light', knock: 'light' }),
  guardCounter: Object.freeze({ S: 25, A: 5, R: 33, RC: 20, stam: 18, stance: 34, MV: 1.5, HS: 12, step: 0.4, arc: M_DIAG_R, type: 'blunt', feel: 'charged', knock: 'heavy', heavy: true, track: 10 }),
  // Criticals: 84 / 72 f as the sword (the damage lands on the same S); the clips come with W-17b (crit_mace_*).
  riposte: Object.freeze({ S: 40, A: 2, R: 42, stam: 0, MV: 3.45, HS: 14, crit: 'riposte', type: 'blunt', feel: 'critical' }),
  backstab: Object.freeze({ S: 34, A: 2, R: 36, stam: 0, MV: 3.2, HS: 14, crit: 'backstab', type: 'blunt', feel: 'critical' }),
  stomp: STOMP,
  // W-17c (TERV 4.4): the ability of the two-handed grip "pajzstörő csapás" (LT, cd 6 s): an overhead two-handed smash
  // that breaks an enemy's shield guard at once (`breaksGuard`, TERV 6.1) and does × 3 stamina damage on a block
  // (`blockStamina`: the enemies of the slice have no stamina — their shield guard breaks instead)
  shieldBreaker: Object.freeze({ S: 30, A: 5, R: 34, RC: 22, stam: 22, stance: 20, MV: 1.4, HS: 10, step: 0.6, arc: M_VERT, type: 'blunt', feel: 'heavy', knock: 'heavy', heavy: true, track: 10, breaksGuard: true, blockStamina: 3, ability: 'shieldBreaker' }),
});

// ---------------------------------------------------------------------------------------------------- greatsword (W-17a)
// Two-handed only (weapons.js hands '2h': no off hand, strength × 1.5). Arcs: L1 / L2 a 120° HORIZONTAL sweep (plane
// 0°: it catches a wall — from the middle of the 2.4 m corridor too, 2.2 · sin 60° = 1.9 m > 1.2 + 0.2; TERV 4.1/12
// "a valódi fegyverválasztási tét"), the heavy / charged / jumps vertical, the roll attack a rising thrust. Every row
// tracks until S − 10 (TERV 4.1/5: "nagykard és minden nehéz"). The hits are weightier than a sword's: the lights use
// the 'heavy' feel class, the heavy and the charged the 'charged' one (TERV 4.9: greatsword L = mace H in hitstop).
// Hyper armour (TERV 4.4): heavy f10–44 +60 poise; charged: the whole startup from the release (+60).
const GS_H_R = Object.freeze({ kind: 'horizontal', deg: 120, plane: 0, from: 'right' });
const GS_H_L = Object.freeze({ kind: 'horizontal', deg: 120, plane: 0, from: 'left' });
const GS_VERT = Object.freeze({ kind: 'vertical', from: 75, to: -32 });
const GS_DIAG_R = Object.freeze({ kind: 'diagonal', deg: 100, plane: 40, from: 'right' });
const GS_THRUST = Object.freeze({ kind: 'thrust', len: 0.5, pitch: -6 });

/** Nagykard (TERV 4.4): 2H only, reach 2.2 m, crit 100, strength × 1.5, light chain 2. */
export const greatsword = withFocus({
  chain: 2,
  rollAttackS: 20,
  light1: Object.freeze({ S: 28, A: 6, R: 32, RC: 20, CH: 16, stam: 20, stance: 13, MV: 1.0, HS: 7, step: 0.6, arc: GS_H_R, type: 'slash', feel: 'heavy', knock: 'heavy', chainable: true, track: 10 }),
  light2: Object.freeze({ S: 24, A: 6, R: 32, RC: 20, CH: 16, stam: 20, stance: 13, MV: 1.05, HS: 7, step: 0.5, arc: GS_H_L, type: 'slash', feel: 'heavy', knock: 'heavy', chainable: true, track: 10 }),
  heavy: Object.freeze({ S: 44, A: 7, R: 38, RC: 24, stam: 30, stance: 22, MV: 1.55, HS: 11, step: 0.8, arc: GS_VERT, type: 'slash', feel: 'charged', knock: 'heavy', heavy: true, track: 10, armor: Object.freeze({ from: 10, to: 44, poise: 60 }) }),
  charged: Object.freeze({ S: 18, A: 7, R: 40, RC: 26, stam: 40, stance: 36, MV: 2.3, HS: 12, step: 0.6, arc: GS_VERT, type: 'slash', feel: 'charged', knock: 'charged', heavy: true, track: 10, gate: 24, chargeMax: 36, armor: Object.freeze({ from: 0, to: 18, poise: 60 }) }),
  running: Object.freeze({ S: 30, A: 7, R: 34, RC: 22, stam: 24, stance: 14, MV: 1.2, HS: 8, step: 2.0, arc: GS_DIAG_R, type: 'slash', feel: 'heavy', knock: 'heavy', track: 10 }),
  jumpLight: Object.freeze({ S: 24, A: 6, R: 24, stam: 20, stance: 13, MV: 1.1, HS: 7, step: 1.2, arc: GS_VERT, type: 'slash', feel: 'heavy', knock: 'heavy', air: true, track: 10 }),
  jumpHeavy: Object.freeze({ S: 34, A: 7, R: 32, stam: 30, stance: 24, MV: 1.8, HS: 12, step: 1.2, arc: GS_VERT, type: 'slash', feel: 'charged', knock: 'charged', heavy: true, air: true, track: 10 }),
  // JK-08: the greatsword's roll attack S 20 (a big enemy move, A + R ≥ 48, is punishable through a roll: M ≥ 4)
  rollAttack: Object.freeze({ S: 20, A: 6, R: 30, RC: 20, stam: 20, stance: 13, MV: 0.95, HS: 7, step: 0.9, arc: GS_THRUST, type: 'pierce', feel: 'heavy', knock: 'thrust', track: 10 }),
  // Guard counter (only after a 50 % block — the two-handed block, W-17b)
  guardCounter: Object.freeze({ S: 28, A: 7, R: 34, RC: 22, stam: 24, stance: 36, MV: 1.5, HS: 12, step: 0.6, arc: GS_DIAG_R, type: 'slash', feel: 'charged', knock: 'heavy', heavy: true, track: 10 }),
  // Criticals: 90 / 78 f (TERV 4.4); the clips come with W-17b (crit_gs_*). [értelmezés] S = the sword's + 4.
  riposte: Object.freeze({ S: 44, A: 2, R: 44, stam: 0, MV: 2.75, HS: 14, crit: 'riposte', type: 'slash', feel: 'critical' }),
  backstab: Object.freeze({ S: 38, A: 2, R: 38, stam: 0, MV: 2.2, HS: 14, crit: 'backstab', type: 'pierce', feel: 'critical' }),
  stomp: STOMP,
  // W-17c (TERV 4.4): the ability "térdre csapás" (LT, cd 6 s): the overhead cleave that brings the target to its knees
  // — hyper armour f8–40 (+60 poise); a target whose stance is under 30 % of its maximum when it lands breaks at once
  // (`breakBelow`)
  kneeStrike: Object.freeze({ S: 46, A: 7, R: 42, RC: 26, stam: 32, stance: 32, MV: 2.0, HS: 12, step: 0.8, arc: GS_VERT, type: 'slash', feel: 'charged', knock: 'charged', heavy: true, track: 10, armor: Object.freeze({ from: 8, to: 40, poise: 60 }), breakBelow: 0.3, ability: 'kneeStrike' }),
  // W-34a (TERV-2b 3.2 #7): "falka-söprés" — the axe's art (2nd wave); the greatsword carries it as its alternative
  artPackSweep,
});

// ---------------------------------------------------------------------------------------------------- torch (left hand)
/** Fáklya (TERV 4.4): left hand, reach 1.2 m, fire + blunt, swing chain 2 (LB tap). */
export const torch = withFocus({
  chain: 2,
  swing1: Object.freeze({ S: 16, A: 5, R: 22, RC: 12, CH: 8, stam: 10, stance: 3, MV: 1.0, HS: 3, step: 0.3, arc: TORCH_R, type: 'fire', feel: 'light', knock: 'light', chainable: true, burn: 25 }),
  swing2: Object.freeze({ S: 14, A: 5, R: 22, RC: 12, CH: 8, stam: 10, stance: 3, MV: 1.0, HS: 3, step: 0.3, arc: TORCH_L, type: 'fire', feel: 'light', knock: 'light', chainable: true, burn: 25 }),
  // W-17c (TERV 4.4 "Fáklya"): the flame sweep (LT with the lit torch in the hand, cd 6 s; 120°, 2.5 m): a barrow-wight
  // hit takes a 30 f light shock (`lightShock`), a Black Rider −60 resolve (`resolveDmg`, carried on the hit for W-24)
  flameSweep: Object.freeze({ S: 24, A: 10, R: 30, RC: 18, stam: 20, stance: 4, MV: 1.2, HS: 4, step: 0.6, arc: Object.freeze({ kind: 'horizontal', deg: 120, plane: 0, from: 'left' }), reach: 2.5, type: 'fire', feel: 'light', knock: 'light', cooldown: 360, burn: 25, lightShock: 30, resolveDmg: 60, ability: 'flameSweep' }),
  // the raise (LB held ≥ `after` f, no shield): up in 6 f, held, down in 6 f; no stamina; walking 1.8 m/s; the light
  // 8 → 11 m (data/weapons.js torch.lightRaised); within 4 m it breaks the barrow-wight's song (W-22 reads it:
  // combat/weapons.js torchRaisedNear). A tap (released before `after`) is the swing, started at the press: a swing
  // still in its startup when the hold reaches `after` turns into the raise (its stamina refunded) [értelmezés].
  raise: Object.freeze({ kind: 'raise', after: 12, up: 6, down: 6, stam: 0, walk: 1.8, songBreak: 4 }),
  // the relight with the tinderbox (LB with a dark torch in the hand): 60 f, no roll out; the flame takes at `effect`;
  // one tinderbox charge (3, refilled at a fire); a new lighting = the full fuel (data/items.js TORCH.fuelS)
  relight: Object.freeze({ kind: 'relight', total: 60, effect: 44 }),
});

// ---------------------------------------------------------------------------------------------------- staff (W-17d)
// TERV 5.6 / K-22: the staff in the RIGHT hand is a two-handed melee weapon with weak blunt blows (its spells: LB, the
// rows of src/data/spells.js). [értelmezés] the numbers: between the sword and the mace in time, under both in stance
// and MV; two-handed only (data/weapons.js `hands: '2h'`: strength × 1.5, no separate two-handed stance bonus — the
// table holds the two-handed values). Arcs: L1 / L2 a 100° diagonal with a 40° plane (> 30°: the staff never catches a
// corridor wall), the heavies vertical (an overhead blow with the head of the staff), the roll attack a thrust with the
// head. The criticals have the greatsword's lengths (90 / 78 f: player.js borrows its two-handed crit clips).
const ST_DIAG_R = Object.freeze({ kind: 'diagonal', deg: 100, plane: 40, from: 'right' });
const ST_DIAG_L = Object.freeze({ kind: 'diagonal', deg: 100, plane: 40, from: 'left' });
const ST_VERT = Object.freeze({ kind: 'vertical', from: 78, to: -30 });
const ST_THRUST = Object.freeze({ kind: 'thrust', len: 0.5, pitch: -6 });

/** Bot (TERV 5.6, K-22): 2H only in the right hand, reach 1.5 m, crit 80, blunt, light chain 2. */
export const staff = withFocus({
  chain: 2,
  rollAttackS: 14,
  light1: Object.freeze({ S: 16, A: 4, R: 24, RC: 16, CH: 12, stam: 12, stance: 5, MV: 1.0, HS: 4, step: 0.4, arc: ST_DIAG_R, type: 'blunt', feel: 'light', knock: 'light', chainable: true }),
  light2: Object.freeze({ S: 14, A: 4, R: 24, RC: 16, CH: 12, stam: 12, stance: 5, MV: 1.0, HS: 4, step: 0.4, arc: ST_DIAG_L, type: 'blunt', feel: 'light', knock: 'light', chainable: true }),
  heavy: Object.freeze({ S: 30, A: 5, R: 30, RC: 20, stam: 20, stance: 10, MV: 1.4, HS: 6, step: 0.6, arc: ST_VERT, type: 'blunt', feel: 'heavy', knock: 'heavy', heavy: true, track: 10 }),
  charged: Object.freeze({ S: 14, A: 5, R: 32, RC: 20, stam: 26, stance: 26, MV: 1.9, HS: 12, step: 0.5, arc: ST_VERT, type: 'blunt', feel: 'charged', knock: 'charged', heavy: true, track: 10, gate: 17, chargeMax: 30 }),
  running: Object.freeze({ S: 20, A: 5, R: 26, RC: 16, stam: 14, stance: 6, MV: 1.1, HS: 4, step: 1.8, arc: ST_DIAG_R, type: 'blunt', feel: 'light', knock: 'light' }),
  jumpLight: Object.freeze({ S: 20, A: 4, R: 20, stam: 12, stance: 8, MV: 1.1, HS: 5, step: 1.0, arc: ST_VERT, type: 'blunt', feel: 'light', knock: 'light', air: true }),
  jumpHeavy: Object.freeze({ S: 30, A: 6, R: 28, stam: 20, stance: 18, MV: 1.6, HS: 9, step: 1.0, arc: ST_VERT, type: 'blunt', feel: 'charged', knock: 'charged', heavy: true, air: true, track: 10 }),
  rollAttack: Object.freeze({ S: 14, A: 4, R: 24, RC: 16, stam: 12, stance: 5, MV: 0.95, HS: 4, step: 0.8, arc: ST_THRUST, type: 'blunt', feel: 'light', knock: 'thrust' }),
  guardCounter: Object.freeze({ S: 22, A: 5, R: 30, RC: 18, stam: 15, stance: 26, MV: 1.4, HS: 12, step: 0.5, arc: ST_DIAG_R, type: 'blunt', feel: 'charged', knock: 'heavy', heavy: true, track: 10 }),
  riposte: Object.freeze({ S: 44, A: 2, R: 44, stam: 0, MV: 2.4, HS: 14, crit: 'riposte', type: 'blunt', feel: 'critical' }),
  backstab: Object.freeze({ S: 38, A: 2, R: 38, stam: 0, MV: 1.9, HS: 14, crit: 'backstab', type: 'blunt', feel: 'critical' }),
  stomp: STOMP,
  // W-34a (TERV-2b 3.2 #9 / #8): the staff's base art "botsöprés" and the spear's "távoltartó szúrás" (2nd wave: the
  // staff carries it as its alternative)
  artStaffSweep,
  artKeepAway,
});

/** W-34a (TERV-2b 3.4): the throw slot's rows (src/data/skills/thrown.js) — the clip keys `thrown.<id>`. */
export const thrown = Object.freeze({ thrKnife, thrStone, thrSmoke, finThrowFinish }); // (W-34f: + the thrown finisher)

/** W-17c: the weapon abilities (TERV 4.4: every one "cd 6 s") — the cooldown in frames, per ability. */
export const abilities = Object.freeze({ cooldown: 360 });

// ---------------------------------------------------------------------------------------------------- shields (W-17b)
// TERV 4.4 "Pajzsok" (small / medium; the per-shield damping and stability live in src/data/weapons.js — TERV 5.1 gives
// the rusty round shield stability 35 against the table's 40), 4.3 (raise 3 f / lower 4 f, block walk 1.8 m/s, regen
// × 0.35), 4.5 (no regen during a parry or a shield bash), 4.6 (a parried enemy is open 90 f, riposte-able).
//   parry       LT with a shield: S / A / R, stamina; an enemy blow whose contact lands in the active frames (t in
//               [S, S + A)) and is parryable (enemy row `parry: true`) is turned: the enemy is 'parried' for 90 f; the
//               boss needs 3 parries within 6 s, else each one is + 20 stance damage. `kind: 'parry'` (not an attack
//               row: data-lint checks it against the shield table instead).
//   blockstun   the block stagger after a blocked blow (light / heavy / boss: enemy poise < 50 / ≥ 50 or heavy / boss)
//   pushback    m, over `pushFrames` (the victim slides back while the stagger plays)
//   gcWindow    the guard counter: light / heavy within blockstun + 12 f of the contact → the class's guardCounter row
//               (it starts when the stagger ends — a press during the stagger is buffered)
//   guardBreak  the stamina did not cover the blow: 60 f defenceless (the stamina at 0)
//   bash        TERV 4.4 "Pajzslökés (képesség helyett … — opció)": LT = a shield bash instead of the parry when the
//               fighter's skill mode is 'bash' (settings / sandbox `&shieldskill=bash`) — S 14 / A 4 / R 20, blunt
//               MV 0.5, stance 10, stamina 12 (HS = the formula on stance 10)
//   halfDeg     [értelmezés] a blow is blocked only from the front: within ±75° of the facing (the TERV gives no number)
const SHIELD_BLOCKSTUN_S = Object.freeze({ light: 10, heavy: 18, boss: 24 });
const SHIELD_BLOCKSTUN_M = Object.freeze({ light: 8, heavy: 16, boss: 22 });
const PUSHBACK = Object.freeze({ light: 0.3, heavy: 0.6, boss: 1.0 });
export const shield = withFocus({
  raise: 3,
  lower: 4,
  regen: 0.35,
  halfDeg: 75,
  gcWindow: 12,
  guardBreak: 60,
  pushFrames: 8,
  pushback: PUSHBACK,
  parried: 90,
  boss: Object.freeze({ parries: 3, within: 360, stance: 20 }),
  small: Object.freeze({
    damping: 0.8, stability: 40, blockstun: SHIELD_BLOCKSTUN_S,
    parry: Object.freeze({ kind: 'parry', S: 8, A: 20, R: 14, stam: 10 }), // W-17c (user, 2026-11-16): A 12 → 20, total 42 kept (R 22 → 14)
  }),
  medium: Object.freeze({
    damping: 1.0, stability: 60, blockstun: SHIELD_BLOCKSTUN_M,
    parry: Object.freeze({ kind: 'parry', S: 8, A: 17, R: 21, stam: 12 }), // W-17c (user, 2026-11-16): A 12 → 17, total 46 kept
  }),
  // TERV 4.4 "Kétkezes fegyverrel blokk: 50 % csillapítás, stabilitás 20" — the stagger [értelmezés]: the small shield's
  twoHand: Object.freeze({ damping: 0.5, stability: 20, blockstun: SHIELD_BLOCKSTUN_S }),
  bash: Object.freeze({ S: 14, A: 4, R: 20, RC: 12, stam: 12, stance: 10, MV: 0.5, HS: 6, step: 0.3, arc: Object.freeze({ kind: 'thrust', len: 0.35, pitch: 0 }), type: 'blunt', feel: 'light', knock: 'heavy' }),
  // W-34f (TERV-2b 2.4 H-1 "Pajzs mögüli döfés"): with the talent, the light from the raised shield is a short thrust of
  // the main weapon past the shield's rim — 18 / 4 / 26, MV 0.90, stamina 14 (the TERV); stance 8 [értelmezés]; the guard
  // stays up through it (`guardKeep`: actions.js isGuarding)
  thrust: Object.freeze({ S: 18, A: 4, R: 26, RC: 18, stam: 14, stance: 8, MV: 0.9, HS: 5, step: 0.2, arc: Object.freeze({ kind: 'thrust', len: 0.5, pitch: -6 }), type: 'pierce', feel: 'light', knock: 'thrust', guardKeep: true, track: 8 }),
});

/**
 * The two-handed grip (TERV 4.2 / 5.1, W-17b): T / Y held 20 f toggles it; a 12 f animation, the grip changes at
 * `switchAt` (until then the old grip holds). Not cancellable [értelmezés]; the buffer opens at the end.
 */
export const grip = Object.freeze({ total: 12, switchAt: 6 });

/** Every weapon-class table by the class name of src/data/weapons.js. */
export const CLASSES = Object.freeze({ sword, dagger, mace, greatsword, torch, staff });

// ---------------------------------------------------------------------------------------------------- defence, movement
/**
 * Roll and backstep (TERV 4.3 + the 4.1 transition table, JK-08, JK-11). Frames from the press. `open` = the input
 * buffer opens (end of the i-frames, 4.1/3); toRoll / toAttack / toBlock / toItem = the transition frames (the
 * buffered action of that kind starts there; sprint as toItem). The light / medium numbers are TERV's; the heavy roll
 * (56 f, i-frames f1–24) has no transition row in the TERV: [értelmezés] the medium ones + 14 f.
 */
export const defense = Object.freeze({
  roll: Object.freeze({
    light: Object.freeze({ total: 42, iframes: Object.freeze([1, 26]), dist: 3.2, stam: 18, open: 27, toRoll: 32, toAttack: 28, toBlock: 30, toItem: 36 }),
    medium: Object.freeze({ total: 42, iframes: Object.freeze([1, 26]), dist: 2.6, stam: 18, open: 27, toRoll: 32, toAttack: 28, toBlock: 30, toItem: 36 }),
    heavy: Object.freeze({ total: 56, iframes: Object.freeze([1, 24]), dist: 1.8, stam: 18, open: 25, toRoll: 46, toAttack: 42, toBlock: 44, toItem: 50 }),
    // > 100 % load: no roll, a stumble [értelmezés: 30 f, 0.4 m, no i-frames].
    overloaded: Object.freeze({ total: 30, iframes: null, dist: 0.4, stam: 18, open: 20, toRoll: 30, toAttack: 30, toBlock: 30, toItem: 30 }),
  }),
  // Backstep: 30 f, i-frames f3–12, 1.6 m, stamina 10 (TERV 4.3). The transitions are not in the TERV: [értelmezés]
  // buffer opens after the i-frames, backstep attack from f16, roll from f20, item from the end.
  backstep: Object.freeze({ total: 30, iframes: Object.freeze([3, 12]), dist: 1.6, stam: 10, open: 13, toRoll: 20, toAttack: 16, toBlock: 20, toItem: 30 }),
  /** The roll's displacement profile: fraction of the distance done by frame f (ease-out, done at `doneAt`). */
  rollDoneAt: 32,
  /** Jump (TERV 4.3): startup 4 f, ~36 f in the air (physics), stamina 14, +1.5 m from a sprint. */
  jump: Object.freeze({ S: 4, air: 36, stam: 14, sprintBonus: 1.5, land: 0 }),
  /** Sprint (4.3 / 4.1 transitions): 12 stamina / s, running attack after ≥ 12 f of sprint, sprint → roll at once. */
  sprint: Object.freeze({ stamPerFrame: 12 / 60, runAttackAfter: 12 }),
});

/** Items (TERV 4.3): the effect frame opens the buffer; walking speed while drinking. */
export const items = Object.freeze({
  flask: Object.freeze({ total: 42, effect: 20, toRoll: 30, walk: 1.2 }),
  athelas: Object.freeze({ total: 60, effect: 40, toRoll: 60, walk: 1.2 }),
  // W-34h: the campfire dishes at the belt (src/data/recipes.js `use` S / R: total = S + R, the effect at S)
  poultice: Object.freeze({ total: 50, effect: 30, toRoll: 50, walk: 1.2 }),
  bitterDraught: Object.freeze({ total: 42, effect: 24, toRoll: 42, walk: 1.2 }),
  maskSalve: Object.freeze({ total: 60, effect: 40, toRoll: 60, walk: 1.2 }),
  mushroomStew: Object.freeze({ total: 60, effect: 36, toRoll: 60, walk: 1.2 }),
  honeyCake: Object.freeze({ total: 50, effect: 30, toRoll: 50, walk: 1.2 }),
  tarTorch: Object.freeze({ total: 40, effect: 24, toRoll: 40, walk: 1.2 }),
  bestBeer: Object.freeze({ total: 50, effect: 30, toRoll: 50, walk: 1.2 }), // W-59 (recipes.js DRINKS)
  miruvor: Object.freeze({ total: 42, effect: 20, toRoll: 30, walk: 1.2 }), // W-53 (recipes.js DRINKS: a flask's gulp)
});

/**
 * Damage reactions of the PLAYER (TERV 4.6, JK-11b): the frames until a roll is possible. While poise holds there is
 * no reaction, only `holdHitstop` frames of hitstop + shake. `getupRoll`: from a knockdown the roll-out comes at f40,
 * invulnerable throughout. Stunlock protection: from the `stunlockAfter`-th consecutive hit on, the next reaction can be
 * rolled out of at once.
 */
export const reactions = Object.freeze({
  short: Object.freeze({ total: 20 }),
  medium: Object.freeze({ total: 50 }),
  long: Object.freeze({ total: 70 }),
  knockdown: Object.freeze({ total: 186, rollFrom: 40, invulnerable: true }),
  launch: Object.freeze({ total: 168, rollFrom: 40, invulnerable: true }),
  // W-13b (TERV 6.3 #11): the barrow guard's counter turned the hero's heavy blow aside — open for 60 f, no roll
  countered: Object.freeze({ total: 60 }),
  // W-17b (TERV 4.4 "Áttörés"): the block did not hold — 60 f defenceless
  guardBreak: Object.freeze({ total: 60 }),
  // W-22 (TERV 4.7 status meters, src/combat/status.js): FROZEN by the cold — 120 f, no movement, no roll (+20 % damage
  // taken: fighter.takenMul); ASLEEP by the wight's chant — 120 f of sleep (no roll), then the getup clip; `getupAt`
  // is the frame the getup clip starts (player.js)
  frozen: Object.freeze({ total: 120, rollFrom: 120 }),
  asleep: Object.freeze({ total: 150, rollFrom: 120, getupAt: 104 }),
  holdHitstop: 2,
  maxTakenHitstop: 6,
  stunlockAfter: 3,
  /** Poise of the player returns after this many frames without a hit (30 s). */
  poiseRegenAfter: 1800,
});

/** Reactions of ENEMIES to the player's hits (TERV 4.6, 4.4 shields). */
export const enemyReactions = Object.freeze({
  flinch: 16, //                 poise at 0: 16 f flinch (interrupts a startup without hyper armour, never an active)
  poiseResetAfter: 180, //       3 s without a hit → poise back to full
  stanceBreak: 150, //           stance at 0: knees, riposte any time
  stanceBreakBoss: 180,
  stanceRegenPerFrame: 13 / 60, // 13 / s after a delay of stance / 13 s since the last hit
  parried: 90, //                 open after a parry (W-17b)
  guardBreak: 60, //              an enemy's shield guard broken (TERV 6.1 "guard break 60 f", W-13a): open, riposte-able
  critted: 0, //                  a critted target is held for the attacker's whole crit animation
  // W-10b (TERV 4.9 "gyenge cél hanyatt eshet, ha stance < 20 %", K-29): a charged / jump heavy blow that would make a
  // target flinch throws it down instead when its stance is under this share: the physical fall, lying, the getup
  // clip (92 f) at the end — not riposte-able, not invulnerable. Bosses never.
  knockdown: 156,
  knockdownBelow: 0.2,
});

/**
 * W-10b (K-26): the small slide of an enemy struck while its poise HOLDS (or under hyper armour) — by the blow's
 * feel class: metres over frames, eased out (friction). Only when no knockback runs already; a static target never.
 */
export const holdPush = Object.freeze({
  light: Object.freeze({ dist: 0.1, frames: 8 }),
  heavy: Object.freeze({ dist: 0.35, frames: 12 }),
  charged: Object.freeze({ dist: 0.6, frames: 16 }),
});

/** Knockback of the victim (TERV 4.9): metres over frames, applied after the hitstop. */
export const knockback = Object.freeze({
  light: Object.freeze({ dist: 0.25, frames: 8 }),
  heavy: Object.freeze({ dist: 0.6, frames: 12 }),
  charged: Object.freeze({ dist: 1.2, frames: 16 }),
  thrust: Object.freeze({ dist: 0.3, frames: 8 }),
});

/** TERV 4.1/12: the wall catch (FE 3.11, JK-12). */
export const wallCatch = Object.freeze({ depth: 0.2, planeDeg: 30, bounce: 6, recoveryAdd: 8, firstHalfOfActive: true });

/** TERV 4.1/5 (JK-17): turning at the start of an attack. Degrees and frames. */
export const turning = Object.freeze({
  snapStick: 0.5, //       |stick| > 0.5 → f0 snaps to the stick direction (max 180°)
  refineFrames: 6, //       f1–f6: 720°/s towards the stick
  refineDegPerFrame: 720 / 60,
  lockDegPerFrame: 240 / 60, // locked on: track the target at 240°/s …
  lockStopBefore: 8, //     … until S − 8 (greatsword and every heavy: S − 10 — the row's `track`)
  lockStopBeforeHeavy: 10,
});

/** TERV 4.1/9 (JK-16): the forward step and the lock-on magnet. */
export const stepping = Object.freeze({
  startFrac: 0.4, //  the step runs over the last 60 % of the startup (ease-out)
  magnetMin: 0.5,
  magnetMax: 1.6,
  magnetMaxEnemy: 1.3,
  magnetRange: 0.5, // the magnet works when the target is within step + reach + 0.5 m
  edge: 0.1, //       the tip stops at the target's hurtbox edge + 0.1 m
});

/** TERV 4.1/9: animation blends (for W-08a / W-08b; the combat state does not wait for them). */
export const blends = Object.freeze({ attackIn: 3, rollIn: 2, out: 6 });

/** TERV 4.6: criticals — riposte in front of a broken / parried target, backstab from behind an idle one. */
export const criticals = Object.freeze({
  riposteDist: 1.6,
  riposteDeg: 60,
  backstabDist: 1.3,
  backstabDeg: 45,
  // The crawling hand flipped on its back (40 f, W-15): L above it = critical stomp, instant kill (TERV 4.6).
  stomp: STOMP,
});

/** TERV 4.8 / JK-13: the low target (crawling hand): hitbox extended vertically down to `extendToY` at contact. */
export const lowTarget = Object.freeze({ maxHeight: 0.6, nearestRange: 2.5, extendToY: 0.1 });
