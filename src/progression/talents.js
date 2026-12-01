// W-34d (TERV-2b 2.1–2.6): the "Hét csillag" talent tree's RULES over a Shire save record — points, buying, the
// prerequisites (ring thresholds, any-of parents, the bridges between neighbouring branches), the keystone cap, the
// story-gated capstones, the three respec modes, the old-18 migration, and binding the result to the hero's fighter
// (the modifier registry, src/progression/modifiers.js). Pure: no DOM, no three (node QA: qa/progression/talents.mjs).
//
//   the save (additive, a Shire record only — src/core/save.js normalize → migrateTalents):
//     talents            [id]   the bought nodes (TERV-2b 2.3)
//     talentRespecs      { tm2, tv5 }   full respecs done at the Green Dragon / in Rivendell (the first one free each)
//     talentPointsBonus  number  the points from the one-off awards (mini-bosses, the Rider, "Az ár", the runes)
//     talentAwards       { key: true }  which awards were given (idempotent) · talentRunes  ranger runes found
//     talentFreeRespec   number  free full respecs owed (the migration gives one when it refunded a node)
//
//   pointsOf(s)                  { level, fromLevel, bonus, total, spent, free }
//   canBuy(s, id, o)             { ok, reason: 'unknown' | 'owned' | 'points' | 'gate' | 'parent' | 'ring' | 'bridge' | 'keystone' }
//   buyTalent(s, id, o)          buys (the fresh list of this rest gets it: the free undo)
//   beginTalentSession(s) / endTalentSession(s)   the rest menu opened / closed (the free undo's scope)
//   undoTalent(s, id)            a fresh node back for free (only a leaf: nothing else bought relies on it)
//   forgetBranch(s, branch, o)   a whole branch back for level × 20 xp (and the bridges that lose their footing)
//   fullRespec(s, site, o)       everything back: the first one free at each site, then level × 40 xp
//   awardTalent(s, key, n)       a one-off point source (idempotent by key) · addRune(s)  a ranger rune (3 → +1)
//   gateOpen(s, gate)            a story gate (TALENT_GATES) open?
//   migrateTalents(rec)          normalize(): the block's defaults + the old 18 ids → the new ones (TERV-2b 2.6)
//   talentMods(s)                the registry of the record's talents (cached)
//   applyTalents(f, s)           the hero's fighter: f.mods + the derived bits (status resistances, poise, light load,
//                                the effective Wisdom, the tinder) — call it after every (re)bind of the hero
//   grantDebug(s, spec)          the prototype's `&talents=` / `&tp=` (QA / test)
//   W-34e (the coordinator's answer to W-34d question 4): a charge talent (NY-04 / NY-08 / GY-04 / NY-11) acts at once —
//   buying it adds the extra invocation charge now; taking it back (undo / forget / respec) clips the charges to the
//   new maximum. `canBuy(s, id, { live: true })` (the tree UI) also refuses a node whose every effect still waits for its
//   system ('pending': src/progression/modifiers.js nodeStatus) — the rules themselves (QA, debug grants) keep them.
import { BRANCH_IDS, BRANCH_NODES, BRIDGE_MIN, BRIDGES_OF, KEYSTONE_CAP, OLD_TALENTS, RESPEC, TALENT_GATES, TALENT_LIST, TALENT_POINTS, TALENTS } from '../data/talents.js';
import { LOAD_CLASSES } from '../data/player.js';
import { chargesOf, INV_ALL } from '../data/invocations.js';
import { chargeBonus, modsFor, NO_MODS, nodeStatus } from './modifiers.js';
import { gearSources } from './equipment.js';
import { bindOaths, oathSources } from './oaths.js';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** The block's fields with their defaults (a Shire record). */
export function talentDefaults() {
  return { talents: [], talentRespecs: { tm2: 0, tv5: 0 }, talentPointsBonus: 0, talentAwards: {}, talentRunes: 0, talentFreeRespec: 0 };
}

/** Does a record carry the talent block (a Shire record)? */
export const hasTalents = (s) => !!s && s.campaign === 'shire' && Array.isArray(s.talents);

// ------------------------------------------------------------------------------------------------- points

/** The points of a level (TERV-2b 2.1): 1 per level gained, +1 on every 5th level. */
export function levelPoints(level) {
  const L = Math.max(1, level | 0);
  return (L - 1) * TALENT_POINTS.perLevel + Math.floor(L / TALENT_POINTS.every) * TALENT_POINTS.everyBonus;
}

const costOf = (ids) => ids.reduce((n, id) => n + (TALENTS[id]?.cost ?? 0), 0);

/** { level, fromLevel, bonus, total, spent, free }. */
export function pointsOf(s) {
  const level = s.level | 0 || 1;
  const fromLevel = levelPoints(level);
  const bonus = Math.max(0, s.talentPointsBonus | 0);
  const spent = costOf(s.talents || []);
  const total = fromLevel + bonus;
  return { level, fromLevel, bonus, total, spent, free: total - spent };
}

/** The points spent in a branch (bridges count for none). */
export function branchPoints(ids, branch) {
  let n = 0;
  for (const id of ids) {
    const t = TALENTS[id];
    if (t && t.branch === branch) n += t.cost;
  }
  return n;
}

/** A story gate open? (any of its flags in world.flags; `o.gates` 'all' — the QA / debug switch) */
export function gateOpen(s, gate, o = {}) {
  if (!gate) return true;
  if (o.gates === 'all' || s?.world?.flags?.talentGatesAll) return true;
  const g = TALENT_GATES[gate];
  if (!g) return false;
  return g.flags.some((k) => !!s?.world?.flags?.[k]);
}

/**
 * Would `id` be valid on top of the set `own` (an array)? The structural rules only (no points): null or the reason —
 * 'gate' | 'parent' | 'ring' | 'bridge'.
 */
function structuralBlock(s, own, id, o = {}) {
  const t = TALENTS[id];
  if (t.kind === 'bridge') {
    const [a, b] = t.between;
    if (branchPoints(own, a) < BRIDGE_MIN || branchPoints(own, b) < BRIDGE_MIN) return 'bridge';
    return null;
  }
  if (!gateOpen(s, t.gate, o)) return 'gate';
  if (t.req.length && !t.req.some((r) => own.includes(r))) return 'parent';
  if (branchPoints(own, t.branch) < t.min) return 'ring';
  return null;
}

const keystones = (ids) => ids.filter((id) => TALENTS[id]?.kind === 'keystone').length;

/** Can `id` be bought now? { ok, reason, cost, free }. o = { gates: 'all' } (debug), { live: true } (the UI: no 'pending'). */
export function canBuy(s, id, o = {}) {
  const t = TALENTS[id];
  const p = pointsOf(s);
  if (!t) return { ok: false, reason: 'unknown', cost: 0, free: p.free };
  const own = s.talents || [];
  if (own.includes(id)) return { ok: false, reason: 'owned', cost: t.cost, free: p.free };
  const why = structuralBlock(s, own, id, o);
  if (why) return { ok: false, reason: why, cost: t.cost, free: p.free };
  if (t.kind === 'keystone' && keystones(own) >= KEYSTONE_CAP) return { ok: false, reason: 'keystone', cost: t.cost, free: p.free };
  if (o.live && nodeStatus(id).status === 'pending') return { ok: false, reason: 'pending', cost: t.cost, free: p.free };
  if (p.free < t.cost) return { ok: false, reason: 'points', cost: t.cost, free: p.free };
  return { ok: true, reason: null, cost: t.cost, free: p.free };
}

// the fresh points of the open rest menu (the free undo): kept beside the record, never saved
const SESSION = new WeakMap();
export function beginTalentSession(s) {
  SESSION.set(s, []);
}
export function endTalentSession(s) {
  SESSION.delete(s);
}
export const freshTalents = (s) => (SESSION.get(s) || []).slice();

/**
 * W-34e: the invocation charges after the talents changed (`before`: the registry before the change). A gained charge
 * is given at once; a lost one is taken back (never below 0, never above the new maximum — so buy + undo cannot refill
 * a spent charge). No-op without the invocation block.
 */
function syncCharges(s, before) {
  const b = s.invocations;
  if (!b || !isObj(b.known) || !isObj(b.charges)) return;
  const after = talentMods(s);
  for (const id of INV_ALL) {
    const lv = b.known[id] | 0;
    if (lv < 1) continue;
    const d = chargeBonus(after, id) - chargeBonus(before, id);
    if (d > 0) b.charges[id] = (b.charges[id] ?? 0) + d;
    else if (d < 0) b.charges[id] = Math.max(0, Math.min((b.charges[id] ?? 0) + d, chargesOf(id, lv) + chargeBonus(after, id)));
  }
}

/** Buys a node (a charge talent gives its charge at once). { ok, reason, cost }. */
export function buyTalent(s, id, o = {}) {
  const c = canBuy(s, id, o);
  if (!c.ok) return c;
  const before = talentMods(s);
  s.talents.push(id);
  const fresh = SESSION.get(s);
  if (fresh) fresh.push(id);
  syncCharges(s, before);
  return { ok: true, reason: null, cost: c.cost };
}

/**
 * Is the set valid as a whole (every node's structural rule holds against the others, the keystone cap)? The order
 * does not matter: a node's rule is checked against the set without it. Returns the first offending id or null.
 */
export function invalidIn(s, ids, o = {}) {
  if (keystones(ids) > KEYSTONE_CAP) return ids.find((id) => TALENTS[id]?.kind === 'keystone');
  for (const id of ids) {
    if (!TALENTS[id]) return id;
    const rest = ids.filter((x) => x !== id);
    const t = TALENTS[id];
    // a node's own branch points count for the ring rule (the rule is "≥ N before buying it")
    if (t.kind !== 'bridge') {
      if (!gateOpen(s, t.gate, o)) return id;
      if (t.req.length && !t.req.some((r) => rest.includes(r))) return id;
      if (branchPoints(rest, t.branch) < t.min) return id;
    } else if (branchPoints(rest, t.between[0]) < BRIDGE_MIN || branchPoints(rest, t.between[1]) < BRIDGE_MIN) return id;
  }
  return null;
}

/** A fresh node (bought in this rest) back for free — only when the rest stays valid. { ok, reason }. */
export function undoTalent(s, id) {
  const fresh = SESSION.get(s);
  if (!fresh || !fresh.includes(id)) return { ok: false, reason: 'notFresh' };
  const rest = s.talents.filter((x) => x !== id);
  if (invalidIn(s, rest, { gates: 'all' })) return { ok: false, reason: 'needed' };
  const before = talentMods(s);
  s.talents = rest;
  syncCharges(s, before);
  fresh.splice(fresh.indexOf(id), 1);
  return { ok: true, reason: null };
}

/** The xp price of a branch forget / a full respec at the current level. */
export function respecCost(s, mode, site = null) {
  const L = s.level | 0 || 1;
  if (mode === 'branch') return L * RESPEC.branchPerLevel;
  const done = (s.talentRespecs && s.talentRespecs[site]) | 0;
  if ((s.talentFreeRespec | 0) > 0) return 0;
  return done === 0 ? 0 : L * RESPEC.fullPerLevel;
}

/** Removes the nodes that lost their footing (bridges, and anything whose parent / ring rule broke) — repeatedly. */
function prune(s, ids) {
  let out = ids.slice();
  for (;;) {
    const bad = invalidIn(s, out, { gates: 'all' });
    if (!bad) return out;
    out = out.filter((x) => x !== bad);
  }
}

/** A whole branch back (TERV-2b 2.2): level × 20 xp, at any fire. { ok, reason, cost, refunded }. */
export function forgetBranch(s, branch, o = {}) {
  if (!BRANCH_IDS.includes(branch)) return { ok: false, reason: 'branch', cost: 0 };
  const mine = s.talents.filter((id) => TALENTS[id].branch === branch);
  if (!mine.length) return { ok: false, reason: 'empty', cost: 0 };
  const cost = respecCost(s, 'branch');
  if (!o.free && s.xp < cost) return { ok: false, reason: 'xp', cost };
  const before = s.talents.slice();
  const mods0 = talentMods(s);
  s.talents = prune(s, s.talents.filter((id) => TALENTS[id].branch !== branch));
  syncCharges(s, mods0);
  if (!o.free) s.xp -= cost;
  const fresh = SESSION.get(s);
  if (fresh) for (let i = fresh.length - 1; i >= 0; i--) if (!s.talents.includes(fresh[i])) fresh.splice(i, 1);
  return { ok: true, reason: null, cost: o.free ? 0 : cost, refunded: before.filter((id) => !s.talents.includes(id)) };
}

/** Everything back (TERV-2b 2.2) at the Green Dragon ('tm2') or in Rivendell ('tv5'). { ok, reason, cost }. */
export function fullRespec(s, site, o = {}) {
  if (!RESPEC.sites[site]) return { ok: false, reason: 'site', cost: 0 };
  if (!s.talents.length) return { ok: false, reason: 'empty', cost: 0 };
  const owed = (s.talentFreeRespec | 0) > 0;
  const cost = respecCost(s, 'full', site);
  if (s.xp < cost) return { ok: false, reason: 'xp', cost };
  s.xp -= cost;
  const mods0 = talentMods(s);
  s.talents = [];
  syncCharges(s, mods0);
  if (owed) s.talentFreeRespec -= 1;
  else s.talentRespecs[site] = (s.talentRespecs[site] | 0) + 1;
  const fresh = SESSION.get(s);
  if (fresh) fresh.length = 0;
  return { ok: true, reason: null, cost, owed };
}

// ------------------------------------------------------------------------------------------------- awards

/**
 * A one-off point source (TERV-2b 2.1): `key` e.g. 'mini:drover-boss', 'riderRetreat', 'riderDefeat', 'ford' — the
 * points by its kind (TALENT_POINTS.awards; the part before ':'), or `n`. Idempotent. Returns the points given (0: had).
 */
export function awardTalent(s, key, n = null) {
  if (!hasTalents(s)) return 0;
  if (s.talentAwards[key]) return 0;
  const kind = key.split(':')[0];
  const pts = n ?? TALENT_POINTS.awards[kind] ?? 0;
  s.talentAwards[key] = true;
  s.talentPointsBonus = (s.talentPointsBonus | 0) + pts;
  return pts;
}

/** A ranger rune found: every 3rd gives +1 point. Returns the points given now. */
export function addRune(s) {
  if (!hasTalents(s)) return 0;
  s.talentRunes = (s.talentRunes | 0) + 1;
  if (s.talentRunes % TALENT_POINTS.runesPerPoint === 0) {
    s.talentPointsBonus = (s.talentPointsBonus | 0) + 1;
    return 1;
  }
  return 0;
}

// ------------------------------------------------------------------------------------------------- the save

/**
 * normalize() of a Shire record: the block's defaults (additive; present fields kept); the TERV-2 1.6 ids mapped to the
 * new ones (TERV-2b 2.6); an unknown id dropped; then any node that is no longer reachable in the new tree is refunded
 * (its point is free again — the points are derived) and one free full respec is owed. An old `talentRespecs: number`
 * (TERV-2 1.6) becomes { tm2: 0, tv5: n }. Idempotent. Returns { mapped, refunded }.
 */
export function migrateTalents(rec) {
  const def = talentDefaults();
  if (typeof rec.talentRespecs === 'number') rec.talentRespecs = { tm2: 0, tv5: Math.max(0, rec.talentRespecs | 0) };
  for (const k of Object.keys(def)) {
    if (!(k in rec) || rec[k] === undefined || rec[k] === null) rec[k] = JSON.parse(JSON.stringify(def[k]));
  }
  if (!Array.isArray(rec.talents)) rec.talents = [];
  if (!isObj(rec.talentRespecs)) rec.talentRespecs = { tm2: 0, tv5: 0 };
  for (const k of ['tm2', 'tv5']) if (typeof rec.talentRespecs[k] !== 'number') rec.talentRespecs[k] = 0;
  if (!isObj(rec.talentAwards)) rec.talentAwards = {};
  for (const k of ['talentPointsBonus', 'talentRunes', 'talentFreeRespec']) if (typeof rec[k] !== 'number' || !Number.isFinite(rec[k])) rec[k] = 0;
  const mapped = [];
  const ids = [];
  for (const raw of rec.talents) {
    let id = raw;
    if (OLD_TALENTS[id]) {
      mapped.push([id, OLD_TALENTS[id]]);
      id = OLD_TALENTS[id];
    }
    if (TALENTS[id] && !ids.includes(id)) ids.push(id);
  }
  const kept = prune(rec, ids.filter((id) => gateOpen(rec, TALENTS[id].gate)));
  // over budget (a record from an economy with more points): the last bought go back first
  while (kept.length && costOf(kept) > levelPoints(rec.level | 0 || 1) + (rec.talentPointsBonus | 0)) {
    kept.pop();
    const p = prune(rec, kept);
    kept.length = 0;
    kept.push(...p);
  }
  const refunded = ids.filter((id) => !kept.includes(id));
  rec.talents = kept;
  if (refunded.length && !rec.talentAwards['migration:refund']) {
    rec.talentAwards['migration:refund'] = true;
    rec.talentFreeRespec = (rec.talentFreeRespec | 0) + 1;
  }
  return { mapped, refunded };
}

/**
 * The registry of a record's talents (NO_MODS for a record without the block). W-55: + the worn gear's sources (the
 * rings, the armour pieces' specials, the set bonuses — src/progression/equipment.js), folded into the same registry.
 */
export function talentMods(s) {
  if (!hasTalents(s)) return NO_MODS;
  // W-58: the active oaths' registry pairs ('oath:E2' the flask −2, 'oath:E4' the Rider damage) ride with the gear
  const os = oathSources(s);
  return modsFor(s.talents, os.length ? [...gearSources(s), ...os] : gearSources(s));
}

// ------------------------------------------------------------------------------------------------- the hero

const RES0 = Object.freeze({ fear: 0, cold: 0, sleep: 0 });

/**
 * Binds the talents to the hero's fighter (after the progression / the prototype set its HP, stamina, equipment and
 * load class): `f.mods` (the registry the combat reads), the status resistances (`f.statusRes`: NY-01 / NY-10 / TU-03,
 * NY-12's ×0.65 folded into the fear resistance), the light-load threshold (KO-11) and the poise (PJ-02 / PJ-14 /
 * KO-11), the effective Wisdom (NY-05: `f.attrs.wis`), the tinderbox's max (GY-14), the second chance (TU-15: ready
 * again at every bind with `refill`). Returns the registry.
 */
export function applyTalents(f, s, { refill = false } = {}) {
  bindOaths(f, s); // W-58: E-1 puts the torch out for the run (restored when the oath is gone)
  const Mo = talentMods(s);
  const had = f.mods || NO_MODS;
  f.mods = Mo.any ? Mo : null;
  if (!Mo.any && !had.any) return Mo;
  // status resistances (0–100)
  const fearMul = (1 - Mo.fearRes / 100) * Mo.nazgulFearMul;
  f.statusRes = Mo.any ? Object.freeze({ fear: Math.round((1 - fearMul) * 1000) / 10, cold: Mo.coldRes, sleep: Mo.sleepRes }) : RES0;
  // KO-11: the light load up to 40 %
  if (f.loadClass && Mo.lightLoad > 0 && f.loadRatio < Mo.lightLoad && f.loadClass.id !== 'light') {
    f.loadClass = LOAD_CLASSES[0];
    if (f.stamina) f.stamina.base = 1;
  }
  // poise: (the load class's + PJ-02 / PJ-14) × KO-11
  if (f.loadClass) f.poiseMax = f.poise = Math.max(1, Math.round((f.loadClass.poise + Mo.poise) * Mo.poiseMul));
  // NY-05: the effective Wisdom (the invocations' scaling, the staff letter)
  if (f.attrs && s.attrs) f.attrs = { ...f.attrs, wis: (s.attrs.wis ?? 10) + Mo.wis };
  if (refill || f.secondChanceUsed == null) f.secondChanceUsed = false;
  return Mo;
}

/** The knives the belt holds at a rest (the camp's T-3 count + IJ-01 / IJ-04). */
export const knivesWith = (s, base) => base + talentMods(s).knives;

/**
 * The prototype's debug switches (QA / test): `spec.points` extra points (`&tp=N`), `spec.ids` nodes to own — each
 * bought with its prerequisites first (the shortest parent chain; free points and the gates forced), 'all' = the
 * whole tree; `spec.gates` true opens every story gate. Returns the owned list.
 */
export function grantDebug(s, { points = 0, ids = [], gates = false } = {}) {
  if (!hasTalents(s)) return [];
  if (gates) s.world.flags.talentGatesAll = true;
  if (points > 0) s.talentPointsBonus = (s.talentPointsBonus | 0) + points;
  const want = ids === 'all' || (Array.isArray(ids) && ids.includes('all')) ? TALENT_LIST.map((n) => n.id) : ids;
  const o = { gates: 'all' };
  const ensure = (id, depth = 0) => {
    const t = TALENTS[id];
    if (!t || s.talents.includes(id) || depth > 20) return;
    if (t.kind === 'bridge') {
      for (const b of t.between) for (const x of BRANCH_NODES[b].slice(0, 3)) ensure(x, depth + 1);
    } else {
      if (t.req.length && !t.req.some((r) => s.talents.includes(r))) ensure(t.req[0], depth + 1);
      // the ring threshold: the cheapest nodes of the branch, in ring order
      for (const x of BRANCH_NODES[t.branch]) {
        if (branchPoints(s.talents, t.branch) >= t.min) break;
        if (x !== id && TALENTS[x].kind !== 'keystone' && TALENTS[x].ring < t.ring) ensure(x, depth + 1);
      }
    }
    const c = canBuy(s, id, o);
    if (!c.ok && c.reason === 'points') s.talentPointsBonus += c.cost - c.free;
    if (c.ok || c.reason === 'points') buyTalent(s, id, o);
  };
  for (const id of want) ensure(id);
  return s.talents.slice();
}

export { BRIDGES_OF };
