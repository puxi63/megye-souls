// The damage formula (TERV 4.7, 4.6 criticals):
//   damage = AP × (1 + 0.08 × upgrade) × MV × scaling × type multiplier × light multiplier × difficulty
//   scaling = 1 + Σ letter × (attribute − 10) / 40   (E 0.15 · D 0.3 · C 0.5 · B 0.7; the letters add up — W-17d: the
//   Wisdom letter too, K-18; a weapon without one and an attribute set without `wis` are unchanged)
//   a missing requirement: −40 % damage and no stance bonus; the armour absorption is subtracted at the end.
//   Criticals: MV = the crit multiplier × crit / 100 (riposte / backstab).
// Enemy resistances: 5 multipliers per enemy — slash / pierce / blunt / fire / westernesse (V / Sz / Zú / T / Ny×);
// on stance they act only within 0.8–1.2. Enemy hits on the player: raw damage × difficulty × (1 − absorption).
import { REQUIREMENT_PENALTY, SCALING, UPGRADE_STEP } from '../data/weapons.js';
import { twoHandOnly, twoHandStanceBonus } from './weapons.js';

/** The scaling factor of a weapon for attributes { str, dex, wis? } (two-handed: strength × 1.5). */
export function scalingOf(weapon, attrs, twoHand = false) {
  const str = twoHand || twoHandOnly(weapon) ? attrs.str * 1.5 : attrs.str;
  const ls = SCALING[weapon.scaling?.str ?? '-'] ?? 0;
  const ld = SCALING[weapon.scaling?.dex ?? '-'] ?? 0;
  const s = 1 + (ls * (str - 10)) / 40 + (ld * (attrs.dex - 10)) / 40;
  // W-17d (K-18): the Wisdom letter (the staff); added only when the weapon has one (the others: bit-identical)
  const lw = weapon.scaling?.wis ? SCALING[weapon.scaling.wis] ?? 0 : 0;
  return lw ? s + (lw * ((attrs.wis ?? 10) - 10)) / 40 : s;
}

/** Does the wielder meet the weapon's requirements? (two-handed strength × 1.5; W-17d: Wisdom when the weapon asks) */
export function meetsRequirements(weapon, attrs, twoHand = false) {
  const str = twoHand || twoHandOnly(weapon) ? attrs.str * 1.5 : attrs.str;
  return str >= (weapon.req?.str ?? 0) && attrs.dex >= (weapon.req?.dex ?? 0) && (!weapon.req?.wis || (attrs.wis ?? 10) >= weapon.req.wis);
}

/**
 * W-17d (TERV 5.6, K-18 / K-22): the scaling of a spell — the catalyst's Wisdom letter only (the grip and strength do
 * not count: the same in one or two hands).
 */
export function spellScalingOf(catalyst, attrs) {
  const lw = SCALING[catalyst?.scaling?.wis ?? '-'] ?? 0;
  return 1 + (lw * ((attrs.wis ?? 10) - 10)) / 40;
}

/**
 * W-17d: the damage of a spell on a target (src/data/spells.js): the catalyst's `spell` power × (1 + 0.08 × upgrade) ×
 * MV × the Wisdom scaling × the type multiplier × difficulty; the catalyst's Wisdom requirement unmet → −40 %.
 * o = { catalyst, row, attrs, upgrade, res, difficulty }.
 */
export function spellDamage({ catalyst, row, attrs, upgrade = 0, res = null, difficulty = 1 }) {
  if (!catalyst || !(row.MV > 0)) return 0;
  let d = (catalyst.spell ?? catalyst.ap) * (1 + UPGRADE_STEP * upgrade) * row.MV * spellScalingOf(catalyst, attrs) * typeMultiplier(res, row.type || 'holy') * difficulty;
  if (catalyst.req?.wis && (attrs.wis ?? 10) < catalyst.req.wis) d *= REQUIREMENT_PENALTY;
  return d;
}

/** The resistance multiplier of a target for a damage type (default 1). */
export function typeMultiplier(res, type) {
  if (!res) return 1;
  const v = res[type];
  return typeof v === 'number' ? v : 1;
}

/**
 * A player hit on an enemy. o = { weapon, row, attrs, upgrade, twoHand, res (target resistances), light (target light
 * multiplier, 1), difficulty (dealt, 1), crit (true: MV = row.MV × weapon.crit / 100) }.
 * Returns the damage before the target's own absorption (enemies have none in the slice).
 */
export function playerDamage({ weapon, row, attrs, upgrade = 0, twoHand = false, res = null, light = 1, difficulty = 1, crit = false }) {
  const mv = crit ? row.MV * ((weapon.crit || 100) / 100) : row.MV;
  let d = weapon.ap * (1 + UPGRADE_STEP * upgrade) * mv * scalingOf(weapon, attrs, twoHand) * typeMultiplier(res, row.type || 'slash') * light * difficulty;
  if (weapon.westernesse && res && typeof res.westernesse === 'number') d *= res.westernesse;
  // W-59: the weapon's infusion (src/progression/smith.js infusedWeapon) — none on a plain weapon: unchanged
  const inf = weapon.infuse;
  if (inf) {
    if (inf.mul !== 1 && (!inf.types || inf.types.includes(row.type || 'slash'))) d *= inf.mul;
    d *= inf.physMul;
    if (inf.nyPlus && weapon.westernesse && res && typeof res.westernesse === 'number' && res.westernesse > 0) d *= (res.westernesse + inf.nyPlus) / res.westernesse;
    // the fire part: its own AP through the target's fire multiplier (the Rider's weakness acts on this part only)
    if (inf.fireAp) d += inf.fireAp * (1 + UPGRADE_STEP * upgrade) * mv * typeMultiplier(res, 'fire') * light * difficulty;
  }
  if (!meetsRequirements(weapon, attrs, twoHand)) d *= REQUIREMENT_PENALTY;
  return d;
}

/**
 * The stance damage of a player hit (TERV 4.6): the row's stance × two-hand bonus (light +30 %, heavy / guard counter
 * +10 %; not for a two-handed-only weapon) × unaware +20 % × the type multiplier clamped to 0.8–1.2; no bonus with a missing requirement.
 */
export function stanceDamage({ weapon, row, attrs, twoHand = false, unaware = false, res = null }) {
  let s = row.stance || 0;
  const bonusOk = meetsRequirements(weapon, attrs, twoHand);
  if (bonusOk) {
    // (a two-handed-only weapon's table already holds its two-handed values — W-17a, combat/weapons.js)
    if (twoHandStanceBonus(weapon, twoHand)) s *= row.heavy ? 1.1 : 1.3;
    if (unaware) s *= 1.2;
  }
  if (weapon.infuse && weapon.infuse.stanceMul !== 1) s *= weapon.infuse.stanceMul; // W-59: the heavy infusion
  return s * Math.min(1.2, Math.max(0.8, typeMultiplier(res, row.type || 'slash')));
}

/** An enemy hit on the player: raw × difficulty (taken) × (1 − absorption of the type). */
export function takenDamage({ raw, type = 'slash', absorb = 0, fireAbsorb = 0, difficulty = 1 }) {
  const a = type === 'fire' ? fireAbsorb : absorb;
  return raw * difficulty * (1 - a);
}
