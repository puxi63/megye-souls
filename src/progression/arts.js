// W-34g (TERV-2b 3.1 / 3.2): the weapon arts' LEVELS (I → II → III) bought with tanulság at a rest — the save's
// `combat.artLevels` { art key: 1…3 } (W-34f made it; empty = every art at I) and `combat.artMasters` { smith }
// (additive). The combat reads fighter.artLevels (src/combat/focus.js artLevelOf / artRowOf: the level rows of
// src/data/skills/focus.js ART_LEVELS, + PE-12). Pure: no DOM, no three.
//
//   ART_KEYS                      the arts with levels (ART_LEVELS keys), in the rest menu's order
//   artInfo(s, key)               { key, level, next, cost, ok, reason: 'campaign' | 'max' | 'master' | 'lore' | null }
//   learnArt(s, key)              spends the tanulság of the next step (I → II 2, II → III 4 + the master)
//   grantArtMaster(s)             the smith teaches the masters' step (Rivendell; the prototype's `&artmaster=1`)
//   bindArts(f, s)                fighter.artLevels from the save (a fresh object: the combat reads it per art);
//                                 W-74: + fighter.bowArt and the double shot's level (src/progression/bow-arts.js)
import { ART_COST, ART_LEVEL_MAX, ART_LEVELS, ART_MASTER, SHIELD_ART_LEVELS } from '../data/skills/focus.js';
import { bindBowArts } from './bow-arts.js'; // W-74

/** The arts with levels: the ten weapon arts + (W-34h) the shield's parry and bash. */
export const ART_KEYS = Object.freeze([...Object.keys(ART_LEVELS), ...Object.keys(SHIELD_ART_LEVELS)]);

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const loreOf = (s) => (isObj(s.roguelite) ? s.roguelite.lore | 0 : 0);
/** The combat block with its W-34f / W-34g level fields (filled when missing — additive). */
function blockOf(s) {
  if (!s || !isObj(s.combat)) return null;
  const c = s.combat;
  if (!isObj(c.artLevels)) c.artLevels = {};
  if (!isObj(c.artMasters)) c.artMasters = {};
  return c;
}

/** The level of an art in the save (1 by default). */
export const artLevelIn = (s, key) => Math.max(1, Math.min(ART_LEVEL_MAX, (blockOf(s)?.artLevels?.[key] | 0) || 1));

/** The state of one art for the menu. */
export function artInfo(s, key) {
  const c = blockOf(s);
  if (!c || s.campaign !== 'shire' || !ART_KEYS.includes(key)) return { key, level: 1, next: null, cost: 0, ok: false, reason: 'campaign' };
  const level = artLevelIn(s, key);
  if (level >= ART_LEVEL_MAX) return { key, level, next: null, cost: 0, ok: false, reason: 'max' };
  const cost = ART_COST[level];
  if (level === 2 && !c.artMasters[ART_MASTER]) return { key, level, next: 3, cost, ok: false, reason: 'master' };
  if (loreOf(s) < cost) return { key, level, next: level + 1, cost, ok: false, reason: 'lore' };
  return { key, level, next: level + 1, cost, ok: true, reason: null };
}

/** Raises an art one level (spends its tanulság). { ok, level, cost, reason }. */
export function learnArt(s, key) {
  const i = artInfo(s, key);
  if (!i.ok) return { ok: false, reason: i.reason, level: i.level, cost: i.cost };
  s.roguelite.lore -= i.cost;
  blockOf(s).artLevels[key] = i.next;
  return { ok: true, level: i.next, cost: i.cost, reason: null };
}

/** The smith (Rivendell) — the III step of the arts opens. True if new. */
export function grantArtMaster(s) {
  const c = blockOf(s);
  if (!c || c.artMasters[ART_MASTER]) return false;
  c.artMasters[ART_MASTER] = true;
  return true;
}

/** fighter.artLevels from the save (the arts above I only). */
export function bindArts(f, s) {
  const c = blockOf(s);
  const out = {};
  if (c) for (const k of ART_KEYS) if ((c.artLevels[k] | 0) > 1) out[k] = artLevelIn(s, k);
  f.artLevels = out;
  bindBowArts(f, s); // W-74: the bow art RT starts and the double shot's level (src/progression/bow-arts.js)
  return out;
}
