// W-37: the chapter presets applied to a fresh Shire save record (src/areas/registry.js CHAPTER_PRESETS). Pure state
// edits (node-testable): the attributes (→ the level), the talent-point award that tops the level points up to the
// preset's total, the tanulság, the weapon's upgrade, the gate (the earlier ones crossed). Only on a NEW record —
// a continued chapter keeps its progress.
import { CHAPTER_PRESETS } from './registry.js';
import { crossGate, setGate } from '../progression/gates.js';
import { rl } from '../progression/roguelite.js';
import { levelOf } from '../progression/state.js';
import { levelPoints } from '../progression/talents.js';

/**
 * Applies a preset to a Shire state. Returns { level, points, lore, weapon } (what was set) or null for an unknown
 * preset. `settings` (optional): the ui section — `perseverance` is the default of a new game's Kitartás-jutalom.
 */
export function applyChapterPreset(state, presetId) {
  const P = CHAPTER_PRESETS[presetId];
  if (!P || !state) return null;
  for (const [k, n] of Object.entries(P.attrs)) state.attrs[k] = (state.attrs[k] | 0) + n;
  state.level = levelOf(state);
  const fromLevel = levelPoints(state.level);
  state.talentPointsBonus = Math.max(0, P.talentPoints - fromLevel);
  rl(state).lore = P.lore;
  state.upgrades = state.upgrades || {};
  state.upgrades[P.weapon.id] = Math.max(state.upgrades[P.weapon.id] | 0, P.weapon.plus);
  for (const g of P.crossed) {
    setGate(state, g);
    crossGate(state, g);
  }
  setGate(state, P.gate);
  state.world.flags = state.world.flags || {};
  state.world.flags.chapter = presetId;
  return { level: state.level, points: fromLevel + state.talentPointsBonus, lore: rl(state).lore, weapon: `${P.weapon.id} +${state.upgrades[P.weapon.id]}` };
}
