// The combat data rules — what qa/combat/data-lint.mjs and punish-lint.mjs check (TERV 8.4), as functions, so the same
// rules can run in a debug page (F9 data reload) too. Pure: no DOM, no three.
//
// ENEMY DATA (src/data/enemies/<type>.js, W-08a / W-08c / W-13+): `export default {
//   id, hp, stance, poise, res: { slash, pierce, blunt, fire, westernesse }, boss?, height?, radius?, turnDeg?,
//   traits?: { low, stompable }, hurtbox?: [{ part, a, b, r }],
//   attacks: { <name>: ROW } }`
// ENEMY ATTACK ROW (TERV 6, "S / A / R · raw damage · poise damage · reach · tracking stop · parry"):
//   { S, A, R,             frames (startup includes the telegraph; follow-ups of a chain are their own rows)
//     dmg, poise,          raw damage, poise damage (25 / 50 / 100)
//     staminaDmg,          stamina damage on a block (default round5(0.8 × poise) + the row's extra, JK-07)
//     reach, track,        reach (m) and the tracking stop before the active phase (8 / 10 / 12 f, D-21)
//     parry,               parryable (D-20: false → the bluish-white weapon glow 20 f before the active)
//     cls,                 punish class 'fast' | 'medium' | 'big' (A + R ≤ 39 / 40–47 / ≥ 48, TERV 6 intro)
//     tele,                telegraph class 'fast' | 'average' | 'heavy' | 'grab' (D-21 minimum startups)
//     type?, arc?, blade?, radius?, HS?, react?, armor?: { from, to, poise }, heavy?, signal? (grab light frame) }
import { BUFFER_GRACE, BUFFER_MAX } from '../input/buffer.js';
import { chainOf, hitstopOf, ON_HIT_EARLY, poiseOf } from '../data/frames.js';

/** D-21: minimum startups by telegraph class (heavy 40–60: the upper end is a guideline, reported as info). */
export const TELEGRAPH_MIN = Object.freeze({ fast: 24, average: 30, heavy: 40, grab: 36 });
export const TELEGRAPH_MAX = Object.freeze({ fast: Infinity, average: Infinity, heavy: 60, grab: Infinity });
/** D-21: the tracking stops 8 / 10 / 12 f before the active phase. */
export const TRACK_STOPS = Object.freeze([8, 10, 12]);
/** TERV 6 intro: punish classes by A + R. */
export const punishClassOf = (A, R) => (A + R <= 39 ? 'fast' : A + R <= 47 ? 'medium' : 'big');
/** JK-07: stamina damage on a block = 0.8 × poise rounded to 5. */
export const staminaDamageOf = (poise) => Math.round((0.8 * poise) / 5) * 5;
/** TERV 6 intro: the punish margin through a roll: M = (A + R) − (24 + S of the class's roll attack). */
export const punishMargin = (A, R, rollAttackS) => A + R - (24 + rollAttackS);

/** Every frame-table row of a module (objects with numeric S, A, R), as [path, row]. */
export function rowsOf(mod, prefix = '') {
  const out = [];
  const walk = (o, path, depth) => {
    if (!o || typeof o !== 'object' || depth > 5) return;
    if (typeof o.S === 'number' && typeof o.A === 'number' && typeof o.R === 'number') {
      out.push([path, o]);
      return;
    }
    for (const [k, v] of Object.entries(o)) walk(v, path ? `${path}.${k}` : k, depth + 1);
  };
  walk(mod, prefix, 0);
  return out;
}

const ARC_KINDS = new Set(['diagonal', 'horizontal', 'vertical', 'thrust']);
const TYPES = new Set(['slash', 'pierce', 'blunt', 'fire']);
const FEELS = new Set(['light', 'heavy', 'charged', 'critical']);

/**
 * Checks one player frame row. Returns { errors: [], info: [] }.
 * Rules: HS = formula (criticals 14); CH = max(6, RC − 4) on chainable rows only; CH ≤ RC ≤ R; the buffer lifetime
 * covers RC and CH (a press on the buffer-opening frame survives until the window: miss RC ≤ 30, hit A + RC − 4 ≤ 30);
 * the on-hit RC never opens inside the active phase (RC − 4 ≥ HS); poise damage = 4 × stance; fields present.
 */
export function lintPlayerRow(path, r) {
  const errors = [];
  const info = [];
  const e = (m) => errors.push(`${path}: ${m}`);
  for (const k of ['S', 'A', 'R', 'stam', 'MV', 'HS']) if (typeof r[k] !== 'number') e(`missing ${k}`);
  if (r.crit) {
    if (r.HS !== 14) e(`a critical's hitstop is 14 (has ${r.HS})`);
    return { errors, info };
  }
  if (typeof r.stance !== 'number') e('missing stance');
  if (r.HS !== hitstopOf(r.stance)) e(`HS ${r.HS} ≠ clamp(round(2 + 0.4 × ${r.stance}), 2, 12) = ${hitstopOf(r.stance)}`);
  if (poiseOf(r.stance) !== 4 * r.stance) e('poise damage ≠ 4 × stance');
  if (!r.arc || !ARC_KINDS.has(r.arc.kind)) e('missing / unknown arc');
  if (!TYPES.has(r.type)) e(`unknown damage type ${r.type}`);
  if (!FEELS.has(r.feel)) e(`unknown feel ${r.feel}`);
  if (typeof r.step !== 'number') e('missing step (Lép)');
  if (r.chainable) {
    if (r.CH !== chainOf(r.RC)) e(`CH ${r.CH} ≠ max(6, RC − 4) = ${chainOf(r.RC)}`);
  } else if (r.CH != null) e('CH on a non-chainable action');
  if (r.RC != null) {
    if (r.CH != null && !(r.CH <= r.RC)) e(`CH ${r.CH} > RC ${r.RC}`);
    if (!(r.RC <= r.R)) e(`RC ${r.RC} > R ${r.R}`);
    if (r.RC > BUFFER_MAX) e(`a roll pressed when the buffer opens (miss: end of active) would expire before RC (${r.RC} > ${BUFFER_MAX})`);
    if (r.A + r.RC - ON_HIT_EARLY > BUFFER_MAX) e(`… on a hit (buffer opens at contact): A + RC − 4 = ${r.A + r.RC - ON_HIT_EARLY} > ${BUFFER_MAX}`);
    if (r.RC - ON_HIT_EARLY < r.HS) e(`the on-hit RC (RC − 4 = ${r.RC - ON_HIT_EARLY}) opens inside the hitstop-extended active (HS ${r.HS})`);
    if (r.CH != null && r.CH - ON_HIT_EARLY < r.HS) info.push(`${path}: on a hit CH − 4 (${r.CH - ON_HIT_EARLY}) < HS ${r.HS} → CH waits for the end of the active (clamped in actions.js)`);
  }
  if (r.RC == null && !r.air && !r.crit) info.push(`${path}: no RC (only the free phase ends it)`);
  void BUFFER_GRACE;
  return { errors, info };
}

/** Checks one enemy attack row (D-21, JK-07, TERV 6 intro). Returns { errors, info }. */
export function lintEnemyRow(path, r) {
  const errors = [];
  const info = [];
  const e = (m) => errors.push(`${path}: ${m}`);
  for (const k of ['S', 'A', 'R', 'dmg', 'poise', 'reach', 'track']) if (typeof r[k] !== 'number') e(`missing ${k}`);
  if (typeof r.parry !== 'boolean') e('missing parry (true / false)');
  if (!['fast', 'medium', 'big'].includes(r.cls)) e(`missing / unknown punish class cls ${r.cls}`);
  if (!TELEGRAPH_MIN[r.tele]) e(`missing / unknown telegraph class tele ${r.tele}`);
  if (typeof r.staminaDmg !== 'number') e('missing staminaDmg (JK-07: round5(0.8 × poise) + extra)');
  else if (r.staminaDmg < staminaDamageOf(r.poise)) e(`staminaDmg ${r.staminaDmg} < 0.8 × poise rounded to 5 (${staminaDamageOf(r.poise)})`);
  if (r.track != null && !TRACK_STOPS.includes(r.track)) e(`tracking stop ${r.track} not in 8 / 10 / 12 (D-21)`);
  if (TELEGRAPH_MIN[r.tele] && r.S < TELEGRAPH_MIN[r.tele]) e(`startup ${r.S} < the ${r.tele} telegraph minimum ${TELEGRAPH_MIN[r.tele]} (D-21)`);
  if (TELEGRAPH_MAX[r.tele] && r.S > TELEGRAPH_MAX[r.tele]) info.push(`${path}: startup ${r.S} above the ${r.tele} guideline ${TELEGRAPH_MAX[r.tele]}`);
  if (r.tele === 'grab' && typeof r.signal !== 'number') e('a grab needs its light signal frame (signal)');
  if (r.parry === false && typeof r.signal !== 'number') e('an unparryable move needs its glow signal frame (D-20: 20 f before the active)');
  if (typeof r.HS === 'number' && r.HS !== hitstopOf((r.poise ?? 0) / 4)) e(`HS ${r.HS} ≠ the formula on poise / 4 (${hitstopOf((r.poise ?? 0) / 4)})`);
  return { errors, info };
}

/**
 * Punish check of an enemy row (TERV 6 intro): the A + R class equals `cls`; big → every weapon class punishes
 * through a roll (M ≥ 0), medium → dagger and sword (M ≥ 0). rollAttackS: { dagger: 10, sword: 14, mace: 17, greatsword: 20 }.
 */
export function punishRow(path, r, rollAttackS) {
  const errors = [];
  const info = [];
  const cls = punishClassOf(r.A, r.R);
  if (r.cls !== cls) errors.push(`${path}: A + R = ${r.A + r.R} is "${cls}", the data says "${r.cls}"`);
  const margins = {};
  for (const [w, s] of Object.entries(rollAttackS)) margins[w] = punishMargin(r.A, r.R, s);
  const need = cls === 'big' ? Object.keys(rollAttackS) : cls === 'medium' ? ['dagger', 'sword'] : [];
  for (const w of need) if (margins[w] < 0) errors.push(`${path}: ${w} cannot punish through a roll (M = ${margins[w]})`);
  const comfy = Object.entries(margins).filter(([, m]) => m >= 4).map(([w]) => w);
  info.push(`${path}: A+R ${r.A + r.R} ${cls}; M ${Object.entries(margins).map(([w, m]) => `${w} ${m}`).join(', ')}${comfy.length ? ` (comfortable ≥ 4: ${comfy.join(', ')})` : ''}`);
  return { errors, info };
}
