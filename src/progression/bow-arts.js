// W-74 (TERV-2b 3.3 #14 artDoubleShot "Kettős lövés": íj (alternatív); TAN-11 Völgyzugoly): the bow's arts on a save
// record — pure (no DOM, no three; the node QA runs it). The user's decision: the ranger learns the double shot from
// the ELF MASTER of the Rivendell practice yard (VO1, W-53) once his 3-parry trial is passed; it works with either bow
// (the hunting bow W-17e, the elven short bow W-73): the choice belongs to the ranger, not to one bow.
//
// SAVE (additive, optional; no version bump):
//   combat.artLevels.artDoubleShot   1 … 3 — present = learnt (W-34f's existing map; a record without it: not learnt)
//   combat.bowArt                    'artDoubleShot' when the double shot is the bow art RT starts; absent = the pin
//                                    shot (every older record)
// The levels (TERV-2b 3.1): the lesson itself = the source + 1 tanulság; I → II 2, II → III 4 tanulság — the elf master
// is the bow arts' III master (TERV-2b 3.1 "a tünde-mester VO1-ben"), so his yard raises it, no smith needed.
//
//   doubleShotInfo(s) → { learnt, level, next, cost, ok, reason: campaign | trial | noBow | lore | max | null }
//   learnDoubleShot(s) → { ok, level, cost, reason, first }   the lesson (I) or the next level; the first lesson also
//                                                             chooses the double shot as the bow art
//   bowArtIn(s) → 'artPinShot' | 'artDoubleShot'  ·  setBowArt(s, key) → { ok, reason: campaign | unknown | unlearnt }
//   bindBowArts(f, s)   fighter.bowArt + fighter.artLevels.artDoubleShot (> I) — src/progression/arts.js bindArts
//                       calls it, so every place that binds the arts' levels (the Shire campaign, the hub, the road,
//                       the prototype) binds this too
import { BOW_ARTS } from '../data/skills/bow.js';
import { ownsBow } from './bow.js';

export const DOUBLE_SHOT = 'artDoubleShot';
/** The tanulság of the lesson and of each step: [the lesson (I), I → II, II → III] (TERV-2b 3.1). */
export const DOUBLE_SHOT_COST = Object.freeze([1, 2, 4]);

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const combatOf = (s) => (s && isObj(s.combat) ? s.combat : null);
const levelsOf = (s) => {
  const c = combatOf(s);
  if (!c) return null;
  if (!isObj(c.artLevels)) c.artLevels = {};
  return c.artLevels;
};
const loreOf = (s) => (isObj(s?.roguelite) ? s.roguelite.lore | 0 : 0);
/** The yard's trial passed (W-53: 3 good parries → the master's flag). */
export const trialPassed = (s) => !!s?.world?.flags?.rivendellElfMaster;

/** The double shot's level in the save (0: not learnt). */
export function doubleShotLevel(s) {
  const n = combatOf(s)?.artLevels?.[DOUBLE_SHOT] | 0;
  return Math.max(0, Math.min(3, n));
}

/** The state of the lesson / the next level for the yard's page. */
export function doubleShotInfo(s) {
  const level = doubleShotLevel(s);
  const base = { learnt: level > 0, level, next: null, cost: 0 };
  if (!s || s.campaign !== 'shire' || !combatOf(s)) return { ...base, ok: false, reason: 'campaign' };
  if (level >= 3) return { ...base, ok: false, reason: 'max' };
  const out = { ...base, next: level + 1, cost: DOUBLE_SHOT_COST[level] };
  if (!trialPassed(s)) return { ...out, ok: false, reason: 'trial' };
  if (level === 0 && !ownsBow(s)) return { ...out, ok: false, reason: 'noBow' };
  if (loreOf(s) < out.cost) return { ...out, ok: false, reason: 'lore' };
  return { ...out, ok: true, reason: null };
}

/** The lesson (I) or the next level (pays the tanulság). The first lesson chooses the double shot for RT. */
export function learnDoubleShot(s) {
  const i = doubleShotInfo(s);
  if (!i.ok) return { ok: false, level: i.level, cost: i.cost, reason: i.reason, first: false };
  s.roguelite.lore -= i.cost;
  levelsOf(s)[DOUBLE_SHOT] = i.next;
  const first = i.level === 0;
  if (first) combatOf(s).bowArt = DOUBLE_SHOT;
  return { ok: true, level: i.next, cost: i.cost, reason: null, first };
}

/** The bow art RT starts (a record without the field, or an unlearnt double shot: the pin shot). */
export function bowArtIn(s) {
  return combatOf(s)?.bowArt === DOUBLE_SHOT && doubleShotLevel(s) > 0 ? DOUBLE_SHOT : 'artPinShot';
}

/** Chooses the bow art (the pin shot removes the optional field: the record is as before). */
export function setBowArt(s, key) {
  const c = combatOf(s);
  if (!c || s.campaign !== 'shire') return { ok: false, reason: 'campaign' };
  if (!BOW_ARTS.includes(key)) return { ok: false, reason: 'unknown' };
  if (key === DOUBLE_SHOT && doubleShotLevel(s) === 0) return { ok: false, reason: 'unlearnt' };
  if (key === DOUBLE_SHOT) c.bowArt = DOUBLE_SHOT;
  else delete c.bowArt;
  return { ok: true, reason: null, key };
}

/** The other bow art (the toggle of the pages). */
export const otherBowArt = (s) => (bowArtIn(s) === DOUBLE_SHOT ? 'artPinShot' : DOUBLE_SHOT);

/** fighter.bowArt and the double shot's level (above I) onto the fighter (its artLevels object is bindArts' fresh one). */
export function bindBowArts(f, s) {
  if (!f) return null;
  const key = bowArtIn(s);
  f.bowArt = key;
  const lv = doubleShotLevel(s);
  if (lv > 1) {
    if (!f.artLevels) f.artLevels = {};
    f.artLevels[DOUBLE_SHOT] = lv;
  }
  return key;
}
