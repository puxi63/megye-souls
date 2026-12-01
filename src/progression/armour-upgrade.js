// W-59 (TERV-2b 5.2 "Páncél-fejlesztés"): an armour piece +0 → +3, physical absorption +1 %-point per level; the
// material bőr és ín 2 / 3 / 5 (+3: + 1 smith's iron). Pure rules on a save record (no DOM, no three).
//
//   Save (additive): world.smith.armour { [pieceId]: level } (src/progression/smith.js smithOf). The worn pieces'
//   bonus is read by state.js derive (armourAbsorb) through armourBonus — a record without the block: +0, the same
//   numbers as before.
//
//   armourLevel(s, id) · armourBonus(s, id) → the extra absorption (fraction)
//   armourUpgradeInfo(s, id, where) → { level, next, cost, ok, reason }   reasons: unknown | owned | max | fire | material
//   upgradeArmour(s, id, where)
import { ARMOUR } from '../data/armour.js';
import { ARMOUR_UPGRADE } from '../data/infusions.js';
import { canPay, matSpend, placeOk, smithOf } from './smith.js';

export function armourLevel(s, id) {
  const v = s?.world?.smith?.armour?.[id];
  return Number.isFinite(v) ? Math.max(0, Math.min(ARMOUR_UPGRADE.max, v | 0)) : 0;
}
export function armourBonus(s, id) {
  return +(armourLevel(s, id) * ARMOUR_UPGRADE.perLevel).toFixed(4);
}
export function armourUpgradeInfo(s, id, where = {}) {
  const level = armourLevel(s, id);
  if (!ARMOUR[id]) return { level, ok: false, reason: 'unknown', cost: [] };
  if (!s.owned?.includes(id)) return { level, ok: false, reason: 'owned', cost: [] };
  if (level >= ARMOUR_UPGRADE.max) return { level, next: null, ok: false, reason: 'max', cost: [] };
  const cost = ARMOUR_UPGRADE.steps[level + 1];
  if (!placeOk(ARMOUR_UPGRADE.where, where)) return { level, next: level + 1, ok: false, reason: 'fire', cost };
  if (!canPay(s, cost)) return { level, next: level + 1, ok: false, reason: 'material', cost };
  return { level, next: level + 1, ok: true, reason: null, cost };
}
export function upgradeArmour(s, id, where = {}) {
  const u = armourUpgradeInfo(s, id, where);
  if (!u.ok) return u;
  for (const [m, n] of u.cost) matSpend(s, m, n);
  smithOf(s).armour[id] = u.next;
  return { ...u, level: u.next };
}
