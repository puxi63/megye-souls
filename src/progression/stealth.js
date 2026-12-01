// W-34h (TERV-2b 3.7, 3.1): the stealth arts in the save — the known arts (`combat.stealthOwned`), the one in the
// stealth slot (`combat.stealthSlot`), their levels I–III (`combat.stealthLevels`; II 2 tanulság, III 4 + Gildor as the
// master: `combat.artMasters.gildor`). The combat reads the fighter's fields (src/combat/stealth-arts.js). Pure: no
// DOM, no three.
//
//   stealthInfo(s, id)        { id, known, level, next, cost, ok, reason: 'campaign' | 'unknown' | 'max' | 'master' | 'lore' | null }
//   learnStealth(s, id)       raises an art one level (spends its tanulság)
//   grantStealth(s, id)       a source teaches an art (the meld: the M07 root hollow, TAN-04) — true when new
//   slotStealth(s, id)        puts a known art in the slot
//   grantStealthMaster(s)     Gildor teaches the III step (TM-3; the prototype's `&artmaster=1`)
//   bindStealth(f, s)         fighter.stealthOwned / stealthSlot / stealthLevels from the save
import { STEALTH_ART_IDS, STEALTH_START } from '../data/skills/stealth.js';
import { ART_COST } from '../data/skills/focus.js';

export const STEALTH_MASTER = 'gildor';
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** The combat block with the stealth fields (filled when missing — additive). */
function blockOf(s) {
  if (!s || !isObj(s.combat)) return null;
  const c = s.combat;
  if (!Array.isArray(c.stealthOwned)) c.stealthOwned = STEALTH_START.slice();
  if (!c.stealthSlot || !c.stealthOwned.includes(c.stealthSlot)) c.stealthSlot = c.stealthOwned[0] || null;
  if (!isObj(c.stealthLevels)) c.stealthLevels = {};
  if (!isObj(c.artMasters)) c.artMasters = {};
  return c;
}

export const stealthLevelIn = (s, id) => Math.max(1, Math.min(3, (blockOf(s)?.stealthLevels?.[id] | 0) || 1));

export function stealthInfo(s, id) {
  const c = blockOf(s);
  if (!c || s.campaign !== 'shire' || !STEALTH_ART_IDS.includes(id)) return { id, known: false, level: 1, next: null, cost: 0, ok: false, reason: 'campaign' };
  const known = c.stealthOwned.includes(id);
  const level = stealthLevelIn(s, id);
  if (!known) return { id, known, level, next: null, cost: 0, ok: false, reason: 'unknown' };
  if (level >= 3) return { id, known, level, next: null, cost: 0, ok: false, reason: 'max' };
  const cost = ART_COST[level];
  if (level === 2 && !c.artMasters[STEALTH_MASTER]) return { id, known, level, next: 3, cost, ok: false, reason: 'master' };
  if ((s.roguelite?.lore | 0) < cost) return { id, known, level, next: level + 1, cost, ok: false, reason: 'lore' };
  return { id, known, level, next: level + 1, cost, ok: true, reason: null };
}

export function learnStealth(s, id) {
  const i = stealthInfo(s, id);
  if (!i.ok) return { ok: false, reason: i.reason, level: i.level, cost: i.cost };
  s.roguelite.lore -= i.cost;
  blockOf(s).stealthLevels[id] = i.next;
  return { ok: true, level: i.next, cost: i.cost, reason: null };
}

export function grantStealth(s, id) {
  const c = blockOf(s);
  if (!c || !STEALTH_ART_IDS.includes(id) || c.stealthOwned.includes(id)) return false;
  c.stealthOwned.push(id);
  return true;
}

export function slotStealth(s, id) {
  const c = blockOf(s);
  if (!c || !c.stealthOwned.includes(id)) return { ok: false, reason: 'unknown' };
  c.stealthSlot = id;
  return { ok: true, reason: null };
}

export function grantStealthMaster(s) {
  const c = blockOf(s);
  if (!c || c.artMasters[STEALTH_MASTER]) return false;
  c.artMasters[STEALTH_MASTER] = true;
  return true;
}

export function bindStealth(f, s) {
  const c = blockOf(s);
  if (!c) return f;
  f.stealthOwned = c.stealthOwned.slice();
  f.stealthSlot = c.stealthSlot;
  const lv = {};
  for (const id of STEALTH_ART_IDS) if ((c.stealthLevels[id] | 0) > 1) lv[id] = stealthLevelIn(s, id);
  f.stealthLevels = lv;
  return f;
}
