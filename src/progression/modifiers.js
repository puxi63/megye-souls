// W-34d (TERV-2b 2.4): the central MODIFIER REGISTRY — the talents' effects as one flat, frozen object of numbers the
// combat core reads (`fighter.mods`). Built once per talent set (on a buy / a respec / a load), never per hit: the
// readers do plain property reads (`(f.mods || NO_MODS).lightPct`), no allocation, no lookups by string at run time.
// Pure: no DOM, no three, no combat imports (src/combat imports this file, never the other way round).
//
//   MOD_DEFS[key] = { mode, def, sys, pending }
//     mode     'add' (the values add up) · 'mul' (they multiply) · 'max' (the largest wins; flags are 0 / 1)
//     def      the neutral value (add 0, mul 1, max 0)
//     sys      the system that reads it (for the NOTES table and the QA)
//     pending  null — a reader exists and applies it now; or the work item whose system is not built yet
//              ('W-34f' focus / empowered arts, 'W-34g' invocations II, 'W-34h' stealth / herbs / throwables,
//              'W-17e' the bow, 'W-59' loot II, 'W-35' the hero's light, 'fear.js' the Rider fear file, not ours). A
//              pending key is STORED with its value all the same (mods[key]) and listed in mods.pending — the system
//              that comes later reads it from here.
//
//   buildMods(ids)            → the frozen registry for a set of node ids (unknown ids ignored)
//   modsFor(ids)              → the same, cached by the sorted id list (a handful of sets per session)
//   NO_MODS                   → the registry of no talents (every key neutral) — the readers' default
//   dealtMul(M, a, row, weapon, twoHand, v) / stanceMul(M, a, twoHand)   the hero's blow (resolve.js)
//   invRowMod(row, M)         → an invocation row with the talents applied (cached on M: one frozen row per row)
//   flaskDefOf(M, base)       → the flask's item row (GY-05 faster drinking; frozen, cached)
import { ARMOUR } from '../data/armour.js';
import { ARMOUR_SETS, RINGS } from '../data/rings.js';
import { TALENTS } from '../data/talents.js';
import { OATHS } from '../data/oaths.js';

const A = (sys, pending = null) => Object.freeze({ mode: 'add', def: 0, sys, pending });
const M = (sys, pending = null) => Object.freeze({ mode: 'mul', def: 1, sys, pending });
const X = (sys, pending = null) => Object.freeze({ mode: 'max', def: 0, sys, pending });

export const MOD_DEFS = Object.freeze({
  // --- the hero's blows (resolve.js applyHit / applyCrit)
  lightPct: A('combat'), heavyPct: A('combat'), meleePct: A('combat'), runRollPct: A('combat'), critPct: A('combat'),
  stealthCritPct: A('combat'), stancePct: A('combat'), twoHandStancePct: A('combat'), firePct: A('combat'),
  westPct: A('combat'), throwPct: A('combat'), rangedPct: A('combat'),
  riposteMul: M('combat'), gcMul: M('combat'), gcStance: A('combat'), gcWindow: X('combat'), ambushMul: M('combat'),
  momentum: X('combat'), chargeBreak: A('combat'), bashStun: X('combat'), parryStance: A('combat'),
  // --- stamina, poise, defence (actions.js, controller.js, resolve.js, combat.js)
  chainStam: A('stamina'), bashStam: A('stamina'), rollStam: A('stamina'), rollChain: X('stamina'), sprintStam: A('stamina'),
  staminaRegenPct: A('stamina'), blockRegen: A('stamina'), grassRegenPct: A('stamina'), noSprint: X('stamina'),
  stamina: A('stamina'), hpPct: A('stamina'),
  poise: A('poise'), poiseMul: M('poise'), chargePoise: A('poise'), blockPoise: A('poise'), drinkPoise: A('poise'), fearPoise: A('poise'),
  absorbPct: A('defence'), fireAbsorbPct: A('defence'), stability: A('defence'), blockCostMul: M('defence'),
  blockFireDamp: A('defence'), parryWindow: A('defence'), parryFree: X('defence'), secondChance: X('defence'),
  fearRes: A('status'), coldRes: A('status'), sleepRes: A('status'), nazgulFearMul: M('status'), coldDecay: A('status'),
  wardTaken: A('invocations'), wardFearDecay: A('invocations'),
  // --- movement, the roll, the grip (controller.js, actions.js)
  crouchPct: A('move'), movePct: A('move'), rollDist: A('move'), iframes: A('move'), lightLoad: X('move'), gripFrames: A('move'),
  // --- the arts, the throws (controller.js, throw.js, ambush.js)
  artCd: A('skills'), fanCd: A('skills'), fourthLight: X('skills'), knives: A('skills'), aimDeg: A('skills'), throwR: A('skills'),
  ambushDaze: A('skills'),
  // --- the invocations (spells.js via invRowMod; progression/invocations.js charges)
  chargesElbereth: A('invocations'), chargesTorchFire: A('invocations'), chargesAthelas: A('invocations'), chargesAll: A('invocations'),
  invEffectPct: A('invocations'), invStamPct: A('invocations'), invStartup: A('invocations'), wis: A('invocations'),
  elberethR: A('invocations'), elberethKnock: A('invocations'), athelasHeal: A('invocations'), athelasChannel: A('invocations'),
  athelasRepel: X('invocations'), athelasStamina: X('invocations'), elvenLightFrames: A('invocations'), elvenLightWight: A('invocations'),
  // --- the torch, the flask, the items (combat.js, state.js derive, progression.js)
  torchFuelPct: A('items'), flaskCharges: A('items'), flaskHeal: A('items'), flaskFast: X('items'), slowFlask: X('items'),
  athelasLeafPct: A('items'), tinder: A('items'),
  // --- the focus resource, the empowered arts, the art levels, the 4th-light / continuation / shield thrust / CH throw
  //     talents (W-34f: src/combat/focus.js, controller.js, resolve.js)
  focusGainPct: A('focus'), focusMeleePct: A('focus'), focusLight: A('focus'), focusParry: A('focus'),
  focusRanged: A('focus'), focusMax: A('focus'), focusDecay: A('focus'), focusKeep: X('focus'),
  focusToCharge: X('focus'), invFocusMul: X('focus'), momentumFocus: A('focus'),
  empowerCost: A('skills'), artLevel: A('skills'), continuation: X('skills'), shieldThrust: X('skills'),
  chThrow: X('skills'),
  // --- invocations II (W-34g: invRowMod / spells.js) and the Rider's fear file (W-34g: src/actors/rider/fear.js)
  bladeWardPct: A('invocations'), bladeWardSec: A('invocations'), elendilFocus: A('invocations'),
  gilthonielR: A('invocations'), dreadFrames: A('status'), defiance: X('status'),
  // --- W-34h: stealth / AI senses (brain.js, wolf.js, ambush.js, stealth-arts.js, occlusion.js arrows, fx/stealth.js),
  //     herbs and cooking (progression/cooking.js, combat/dishes.js), the knives' retrieval (throw.js). Still pending:
  //     Maggot's dogs (W-41a), the wet ground's slow (no such slow exists yet: the Marish, W-40e), the lamp oil and the
  //     firework (the throwables II of the loot: W-59)
  hearMul: M('stealth'), sprintNoise: A('stealth'), sightMul: M('stealth'), coverSatMul: M('stealth'),
  trackRange: A('stealth'), beastSightMul: M('stealth'), packFlee: X('stealth'), dogsCalm: X('stealth', 'W-41a'),
  windEarly: A('stealth'), outlineR: X('stealth'), rehide: X('stealth'), quietHunter: A('stealth'),
  noWaterSlow: X('move', 'W-40e'), stepNoisePct: A('stealth'), silentHerb: X('herbs'), grassHeal: A('herbs'),
  herbYield: X('herbs'), herbMark: X('herbs'), recipeSlot: A('herbs'), brewPct: A('herbs'),
  poulticeLevel: X('herbs'), retrieve: X('skills'), oilSec: A('skills', 'W-59'), fireworkR: A('skills', 'W-59'),
  towArrow: X('herbs'),
  // --- the bow (W-17e: live — src/combat/bow.js reads them; arrowPct: dealtMul) · PENDING: loot II / items (W-59);
  //     burnTimePct is live since W-41b (src/actors/drover/fire.js burn)
  bowDraw: A('bow'), arrowPct: A('bow'), headshot: X('bow'), arrowMax: A('bow'), tripleShot: X('bow'),
  lootPct: A('loot', 'W-59'), foodPct: A('items', 'W-59'), elvenDrinkPct: A('items', 'W-59'), miruvor: A('items', 'W-59'),
  elvenWeaponPct: A('combat', 'W-59'), burnTimePct: A('status'),
  // --- the hero's light (W-34f binds the W-35 hook: src/actors/player.js scales the torch light)
  heroLightPct: A('light'),
  // --- W-55: the rings', the armour pieces' and the sets' own keys (TERV-2 8.3 / 8.4, TERV-2b 5.2 / 5.3)
  treasurePct: A('loot'), //          treasure picked up +n % (state.js giveLoot)
  beastPct: A('combat'), //           the hero's blows on wolves / wargs / dogs / hounds +n % (resolve.js)
  bluntAbsorbPct: A('defence'), //    blunt (crush) damage absorbed +n % (resolve.js)
  capacity: A('items'), //            max. load +n (state.js derive)
  trackCd: A('stealth'), //           stlTrack's cooldown +n s (stealth-arts.js)
  crouchSightMul: M('stealth'), //    an enemy's sight of the crouched hero × (brain.js)
  droverSightMul: M('stealth'), //    the drovers' (Lotho's men: the brigand family) sight × (brain.js)
  droverDisguise: A('stealth'), //    the drovers notice him n m closer (brain.js)
  riderScentMul: M('stealth'), //     the Rider's scent cone × (rider.js)
  loreEvery2: X('loot'), //           +1 tanulság at every 2nd enemy knowledge (death.js)
  rainHearing: X('stealth', 'W-40'), // no hearing penalty in the rain (no rain-hearing system yet: the Shire weather)
  // --- W-58: the oaths' own keys (data/oaths.js `fx`)
  riderPct: A('combat', 'resolve.js'), // the hero's blows on the Black Rider +n % (E-4; resolve.js reads it — hand-off)
});
export const MOD_KEYS = Object.freeze(Object.keys(MOD_DEFS));

/** Is a modifier key live now (a reader applies it)? */
export const isLiveKey = (k) => !!MOD_DEFS[k] && !MOD_DEFS[k].pending;

/** The status of a node: 'done' (every effect live) · 'partial' · 'pending'; + the pending work items. */
export function nodeStatus(id) {
  const n = TALENTS[id];
  if (!n) return null;
  const pend = n.fx.filter(([k]) => MOD_DEFS[k]?.pending).map(([k]) => MOD_DEFS[k].pending);
  const status = pend.length === 0 ? 'done' : pend.length === n.fx.length ? 'pending' : 'partial';
  return { status, pending: [...new Set(pend)] };
}

function blank() {
  const o = {};
  for (const k of MOD_KEYS) o[k] = MOD_DEFS[k].def;
  return o;
}

/**
 * W-55: the effect pairs of a gear source — 'ring:<id>' (data/rings.js), 'piece:<armour id>' (data/armour.js `fx`),
 * 'set:<set id>:<tier>' (data/rings.js ARMOUR_SETS bonus of that tier); null for an unknown one.
 */
export function gearFx(src) {
  const [kind, id, tier] = String(src).split(':');
  if (kind === 'ring') return RINGS[id]?.fx || null;
  if (kind === 'piece') return ARMOUR[id]?.fx || null;
  if (kind === 'set') return ARMOUR_SETS[id]?.bonus?.[tier] || null;
  if (kind === 'oath') return OATHS[id]?.fx || null; // W-58: an active oath's pairs (src/progression/oaths.js)
  return null;
}

/**
 * The registry of a set of node ids (frozen). Extra fields: ids, pending [{ key, w, value }], cache (a Map).
 * W-55: `gear` — the worn gear's sources (src/progression/equipment.js gearSources): their pairs fold into the same
 * registry (kept apart in `gear`; `ids` stays the talents only).
 */
export function buildMods(ids = [], gear = []) {
  const o = blank();
  const own = [];
  const add = (fx, who) => {
    for (const [k, v] of fx) {
      const d = MOD_DEFS[k];
      if (!d) throw new Error(`modifiers: unknown key ${k} (${who})`);
      if (d.mode === 'add') o[k] += v;
      else if (d.mode === 'mul') o[k] *= v;
      else o[k] = Math.max(o[k], v);
    }
  };
  for (const id of ids) {
    const n = TALENTS[id];
    if (!n || own.includes(id)) continue;
    own.push(id);
    add(n.fx, id);
  }
  const worn = [];
  for (const src of gear) {
    const fx = gearFx(src);
    if (!fx || worn.includes(src)) continue;
    worn.push(src);
    add(fx, src);
  }
  for (const k of MOD_KEYS) if (MOD_DEFS[k].mode !== 'max') o[k] = Math.round(o[k] * 1e6) / 1e6;
  o.ids = Object.freeze(own.slice().sort());
  o.gear = Object.freeze(worn.slice().sort());
  o.pending = Object.freeze(MOD_KEYS.filter((k) => MOD_DEFS[k].pending && o[k] !== MOD_DEFS[k].def).map((k) => Object.freeze({ key: k, w: MOD_DEFS[k].pending, value: o[k] })));
  o.any = own.length > 0 || worn.length > 0;
  o.cache = new Map(); // derived rows (invRowMod, flaskDefOf): built once per registry
  return Object.freeze(o);
}

export const NO_MODS = buildMods([]);

const CACHE = new Map();
/** The registry of an id list (+ W-55 the gear sources), cached by its sorted key (a few sets per session). */
export function modsFor(ids, gear = null) {
  const g = gear && gear.length ? gear : null;
  if ((!ids || !ids.length) && !g) return NO_MODS;
  const key = `${(ids || []).slice().sort().join(',')}|${g ? g.slice().sort().join(',') : ''}`;
  let m = CACHE.get(key);
  if (!m) {
    if (CACHE.size > 64) CACHE.clear();
    m = buildMods(ids || [], g || []);
    CACHE.set(key, m);
  }
  return m;
}

// ------------------------------------------------------------------------------------------------- the hero's blows

/**
 * The talent multiplier of a hero blow on `v` (resolve.js applyHit): `a` the action record (its name: light1…,
 * heavy, charged, running, rollAttack, guardCounter, a throw id; `projectile`), `row` its row (type), `weapon`.
 * Percentages of the same kind add; the factors multiply. 1 for no talents.
 */
export function dealtMul(Mo, a, row, weapon) {
  if (!Mo.any) return 1;
  const name = a.name || '';
  const thrown = !!a.projectile || !!row.throw;
  let pct = 0;
  let mul = 1;
  if (a.arrow) pct += Mo.arrowPct + Mo.rangedPct; // W-17e: an arrow (IJ-06 / IJ-11; the head shot's × is the row's)
  else if (thrown) pct += Mo.throwPct + Mo.rangedPct;
  else {
    pct += Mo.meleePct;
    if (name.startsWith('light')) pct += Mo.lightPct;
    else if (name === 'heavy' || name === 'charged' || name === 'jumpHeavy') pct += Mo.heavyPct;
    if (name === 'running' || name === 'rollAttack') pct += Mo.runRollPct;
    if (name === 'guardCounter') mul *= Mo.riposteMul * Mo.gcMul;
  }
  if ((row.type || '') === 'fire') pct += Mo.firePct;
  if (weapon && weapon.westernesse) pct += Mo.westPct;
  return (1 + pct / 100) * mul;
}

/** The talent multiplier of a hero blow's stance damage. */
export function stanceMul(Mo, twoHand) {
  if (!Mo.any) return 1;
  return 1 + (Mo.stancePct + (twoHand ? Mo.twoHandStancePct : 0)) / 100;
}

/** The talent multiplier of a hero critical (riposte / backstab / ambush: `a.name`, `a.ambush`). */
export function critMul(Mo, a) {
  if (!Mo.any) return 1;
  const stealth = a.name === 'backstab';
  let mul = 1 + (Mo.critPct + (stealth ? Mo.stealthCritPct : 0)) / 100;
  if (a.name === 'riposte' || a.name === 'finRangerRiposte') mul *= Mo.riposteMul; // (W-34f: the finisher is a riposte)
  if (a.ambush) mul *= Mo.ambushMul;
  return mul;
}

// ------------------------------------------------------------------------------------------------- the invocations

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** The extra charges of an invocation (NY-04 / NY-08 / GY-04 / NY-11). */
export function chargeBonus(Mo, id) {
  if (!Mo || !Mo.any) return 0;
  const own = id === 'invElbereth' ? Mo.chargesElbereth : id === 'invTorchFire' ? Mo.chargesTorchFire : id === 'invAthelas' ? Mo.chargesAthelas : 0;
  return own + Mo.chargesAll;
}

/**
 * An invocation cast row with the talents applied (frozen; cached on the registry — one per row object): NY-07 the
 * ring and its knock, NY-09 the stamina, NY-11 +15 % (the damage, the heal, the ward / aura / stagger frames), TU-05
 * the startup, TU-08 the light's time and wight burn, TU-12 the ward, GY-04 the heal and the channel, GY-15 the
 * athelas ring (the dread kinds pushed back); W-34g NY-06 / NY-13 the blade ward, TU-08 Gilthoniel's circle. The same
 * row when no talent touches it.
 */
export function invRowMod(row, Mo) {
  if (!row || !Mo || !Mo.any) return row;
  let r = Mo.cache.get(row);
  if (r) return r;
  const o = { ...row };
  const eff = 1 + Mo.invEffectPct / 100;
  const inv = row.inv;
  if (Mo.invStamPct) o.stam = Math.max(0, Math.round((row.stam || 0) * (1 + Mo.invStamPct / 100) * 10) / 10);
  if (Mo.invStartup) o.S = Math.max(4, row.S + Mo.invStartup);
  if (row.dmg > 0) o.dmg = row.dmg * eff * (1 + (row.type === 'fire' ? Mo.firePct : 0) / 100);
  if (isObj(row.burn) && row.type === 'fire') o.burn = Object.freeze({ ...row.burn, total: row.burn.total * eff * (1 + Mo.firePct / 100) });
  if (inv === 'invElbereth') {
    if (row.area) o.area = Object.freeze({ ...row.area, r1: row.area.r1 + Mo.elberethR });
    if (row.dread) o.dread = Object.freeze({ ...row.dread, knock: row.dread.knock + Mo.elberethKnock, frames: Math.round(row.dread.frames * eff) });
    if (row.ward) o.ward = Object.freeze({ ...row.ward, taken: Math.max(0.05, row.ward.taken + Mo.wardTaken), frames: Math.round(row.ward.frames * eff), fearDecay: Mo.wardFearDecay });
  }
  if (inv === 'invAthelas') {
    if (row.heal) o.heal = Object.freeze({ ...row.heal, frac: (row.heal.frac + Mo.athelasHeal) * eff });
    if (Mo.athelasChannel) o.R = Math.max(20, row.R + Mo.athelasChannel);
    if (Mo.athelasStamina) o.staminaFull = true;
    if (Mo.athelasRepel) {
      o.area = Object.freeze({ shape: 'ring', r0: 0.5, r1: 6.0 });
      o.dread = Object.freeze({ frames: 180, knock: 2.0 });
      o.beast = Object.freeze({ frames: 0, reach: -1 });
      o.immune = 180;
      o.clearsFear = true;
    }
  }
  if (inv === 'invElvenLight' && row.aura) o.aura = Object.freeze({ ...row.aura, frames: Math.round((row.aura.frames + Mo.elvenLightFrames) * eff), wightDps: row.aura.wightDps + Mo.elvenLightWight });
  // W-34g: the invocations II — NY-06 the ward's bite +5 %, NY-13 its time +10 s, TU-08 the song's circle +1 m, NY-11
  // +15 % (the cry's poise / stance and the hero's buff time, the song's heal, the ward's and the fire's time)
  if (inv === 'invElendilCry') {
    if (row.cry && eff !== 1) o.cry = Object.freeze({ ...row.cry, poise: row.cry.poise * eff, stance: row.cry.stance * eff });
    if (row.heroBuff && eff !== 1) o.heroBuff = Object.freeze({ ...row.heroBuff, frames: Math.round(row.heroBuff.frames * eff) });
  }
  if (inv === 'invGilthoniel' && row.channel) o.channel = Object.freeze({ ...row.channel, r: row.channel.r + Mo.gilthonielR, hpPct: row.channel.hpPct * eff });
  if (inv === 'invBladeWard' && row.blade) o.blade = Object.freeze({ ...row.blade, frames: Math.round((row.blade.frames + Mo.bladeWardSec * 60) * eff), mul: Math.round(row.blade.mul * (1 + Mo.bladeWardPct / 100) * 1e4) / 1e4 });
  if (inv === 'invWatchFire' && row.camp && eff !== 1) o.camp = Object.freeze({ ...row.camp, frames: Math.round(row.camp.frames * eff) });
  r = Object.freeze(o);
  Mo.cache.set(row, r);
  return r;
}

/** The flask's item row with GY-05 (42 → 38 f, the effect f20 → f18): frozen, cached per registry. */
export function flaskDefOf(Mo, base) {
  if (!Mo || !Mo.flaskFast || !base) return base;
  const key = 'flaskDef';
  let r = Mo.cache.get(key);
  if (!r) {
    const k = Mo.flaskFast;
    r = Object.freeze({ ...base, total: base.total - k, effect: Math.max(1, base.effect - Math.round(k / 2)), toRoll: Math.max(1, (base.toRoll ?? base.total) - k) });
    Mo.cache.set(key, r);
  }
  return r;
}
