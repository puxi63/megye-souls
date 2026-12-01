// Poise, flinch, stance, hyper armour, damage reactions (TERV 4.6, JK-06, JK-11b, 4.9 knockback).
//
// Player: poise by the load class (light 25, medium 55, heavy 85); returns to full 30 s after the last hit. While the
//   poise HOLDS there is no reaction — only damage + 2 f hitstop + shake; when it BREAKS: a reaction by the weight of
//   the hit (short 20 f, medium 50 f, long 70 f, knockdown 186 f, launch 168 f — frames until a roll is possible), and
//   the poise resets. Stunlock protection: from the 4th consecutive hit (3 already taken while reacting) the reaction
//   can be rolled out of at once.
// Enemy: poise from the data sheet; a player hit's poise damage = 4 × stance. At 0: 16 f flinch (from the direction of
//   the hit) and the poise resets; it also resets after 3 s without a hit. The flinch INTERRUPTS a startup (unless
//   hyper armour), never an active phase. Stance: from the sheet; regen 13 / s after a delay of stance / 13 s since the
//   last hit; at 0 a stance break (150 f, boss 180 f): riposte any time; the stance is full again after the break.
// Hyper armour (rows / enemy moves with `armor: { from, to, poise }`): an extra poise pool for those animation frames;
// damage empties the pool first.
import { enemyReactions, reactions } from '../data/frames.js';

/** The player's reaction class for an enemy hit (row.react overrides): poise damage ≥ 100 → medium, ≥ 50 → medium, else short; boss → long. */
export function reactionOf(row, attackerBoss = false) {
  if (row.react && reactions[row.react]) return row.react;
  if (attackerBoss) return 'long';
  return (row.poise ?? 0) >= 50 ? 'medium' : 'short';
}

/**
 * Applies poise damage to a fighter; returns true if the poise broke (≤ 0) — the caller decides on the reaction.
 * Hyper armour of the current action (act.armorPool) absorbs first.
 */
export function damagePoise(f, dmg, frame) {
  f.lastHitFrame = frame;
  const a = f.act;
  if (a.armorPool > 0 && a.t >= a.armorFrom && a.t <= a.armorTo) {
    const take = Math.min(a.armorPool, dmg);
    a.armorPool -= take;
    dmg -= take;
  }
  f.poise -= dmg;
  return f.poise <= 0;
}

/** Can this enemy flinch now? Not in an active phase, not under hyper armour; dead / broken / critted no. */
export function canFlinch(f) {
  const a = f.act;
  if (!f.alive) return false;
  if (a.kind === 'broken' || a.kind === 'critted' || a.kind === 'dead') return false;
  if (a.kind === 'attack') {
    if (a.t >= a.S && a.t < a.activeEnd) return false; // the active phase is never interrupted
    if (a.armorPool > 0 && a.t >= a.armorFrom && a.t <= a.armorTo) return false;
  }
  return true;
}

/** Stance damage on an enemy; returns true when it breaks (the caller starts the break). */
export function damageStance(f, s, frame) {
  if (f.stanceMax <= 0) return false;
  f.lastStanceHit = frame;
  if (f.act.kind === 'broken') return false;
  f.stance -= s;
  return f.stance <= 0;
}

/** Per-step regeneration of poise and stance (both sides). */
export function regenStep(f, frame) {
  if (f.team === 'player') {
    if (f.poise < f.poiseMax && frame - f.lastHitFrame >= reactions.poiseRegenAfter) f.poise = f.poiseMax;
    return;
  }
  if (f.poise < f.poiseMax && frame - f.lastHitFrame >= enemyReactions.poiseResetAfter) f.poise = f.poiseMax;
  if (f.stanceMax > 0 && f.stance < f.stanceMax && f.act.kind !== 'broken') {
    const delay = Math.round((f.stanceMax / 13) * 60);
    if (frame - f.lastStanceHit >= delay) f.stance = Math.min(f.stanceMax, f.stance + enemyReactions.stanceRegenPerFrame);
  }
}
