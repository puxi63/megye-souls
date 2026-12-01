// Progression data (TERV 5.5, 5.6, 3.6, 8.5; D-13, D-14, D-40, D-43, K-05, K-18, K-22). Pure data and closed-form
// formulas: no DOM, no three. src/progression/** derives the hero's numbers from these; src/core/save.js stores the
// state they act on.
//
// Attributes (5): Életerő (vig), Kitartás (end), Erő (str), Ügyesség (dex), Bölcsesség (wis, K-18). The level is
// 1 + the points bought; a level costs `round(80 + 20·L + 2·L²)` tapasztalat (L = the current level: 102, 128, …).
// Two currencies (K-05, D-14): tapasztalat (xp — dropped at death, recoverable once from the glowing pile) and kincs
// (treasure — never lost). "Mesélő" difficulty (D-40) keeps the xp at death (no pile).

/** The attribute ids in UI order, with their Hungarian names and the cap of one attribute. */
export const ATTRS = Object.freeze([
  Object.freeze({ id: 'vig', hu: 'Életerő' }),
  Object.freeze({ id: 'end', hu: 'Kitartás' }),
  Object.freeze({ id: 'str', hu: 'Erő' }),
  Object.freeze({ id: 'dex', hu: 'Ügyesség' }),
  Object.freeze({ id: 'wis', hu: 'Bölcsesség' }),
]);
export const ATTR_IDS = Object.freeze(ATTRS.map((a) => a.id));
export const ATTR_MAX = 60;

/**
 * Starting attributes per hero kind (TERV 5.5: the ranger 10 / 10 / 12 / 11, 5.6: Bölcsesség 9). The hobbit (K-01)
 * is prepared; its wisdom is our [értelmezés] (10, the same as its vigour).
 */
export const START_ATTRS = Object.freeze({
  ranger: Object.freeze({ vig: 10, end: 10, str: 12, dex: 11, wis: 9 }),
  hobbit: Object.freeze({ vig: 10, end: 11, str: 8, dex: 14, wis: 10 }),
});

/** Base numbers at the starting vigour / endurance (TERV 5.5: HP 400, stamina 100, load 40 at 10 / 10). */
export const BASE = Object.freeze({
  ranger: Object.freeze({ hp: 400, stamina: 100, capacity: 40, vig: 10, end: 10 }),
  hobbit: Object.freeze({ hp: 400, stamina: 100, capacity: 34, vig: 10, end: 11 }),
});

/**
 * Vigour (TERV 5.5): +22 HP per point for the first 10 points over the start, then +14, over 20 points +6.
 * Endurance: +4 stamina per point (max 150), +1.5 load per point.
 */
export const VIGOUR_STEPS = Object.freeze([
  Object.freeze({ upTo: 10, hp: 22 }),
  Object.freeze({ upTo: 20, hp: 14 }),
  Object.freeze({ upTo: Infinity, hp: 6 }),
]);
export const ENDURANCE = Object.freeze({ stamina: 4, staminaMax: 150, capacity: 1.5 });

/** The price of the next level from level L (TERV 5.5): round(80 + 20·L + 2·L²). */
export function levelCost(L) {
  return Math.round(80 + 20 * L + 2 * L * L);
}

/** Total xp from level `from` to level `to` (exclusive of `to`'s own price). */
export function levelCostRange(from, to) {
  let s = 0;
  for (let L = from; L < to; L++) s += levelCost(L);
  return s;
}

/** Max HP at a vigour value (start vigour `v0`, base HP `hp0`). */
export function hpAt(vig, v0 = 10, hp0 = 400) {
  let hp = hp0;
  let prev = 0;
  const pts = Math.max(0, vig - v0);
  for (const s of VIGOUR_STEPS) {
    const n = Math.max(0, Math.min(pts, s.upTo) - prev);
    hp += n * s.hp;
    prev = s.upTo;
    if (pts <= s.upTo) break;
  }
  return hp;
}

/** Max stamina and load capacity at an endurance value. */
export function staminaAt(end, e0 = 10, st0 = 100) {
  return Math.min(ENDURANCE.staminaMax, st0 + ENDURANCE.stamina * Math.max(0, end - e0));
}
export function capacityAt(end, e0 = 10, cap0 = 40) {
  return cap0 + ENDURANCE.capacity * Math.max(0, end - e0);
}

/**
 * Weapon upgrade (TERV 5.5): +0 → +6, AP +8 % per level (data/weapons.js UPGRADE_STEP); the scaling letters improve
 * one step at +3 and at +6. The material of each step; `whetstone`: reachable at any fire with the whetstone in the
 * belt (≤ +4); +5 needs the smithy (not in the slice), +6 dwarf steel / a mithril splinter (a Moria candidate).
 */
export const UPGRADE = Object.freeze({
  max: 6,
  whetstoneMax: 4,
  letterSteps: Object.freeze([3, 6]),
  letters: Object.freeze(['E', 'D', 'C', 'B', 'A']),
  steps: Object.freeze([
    null, // +0
    Object.freeze({ item: 'smithIron', n: 2 }), //   +1
    Object.freeze({ item: 'smithIron', n: 3 }), //   +2
    Object.freeze({ item: 'smithIron', n: 5 }), //   +3
    Object.freeze({ item: 'ancientWork', n: 2 }), // +4
    Object.freeze({ item: 'ancientWork', n: 4, smithy: true }), // +5 (smithy, not in the slice)
    Object.freeze({ item: 'dwarfSteel', n: 1, smithy: true }), //  +6 (Moria candidate)
  ]),
  // the westernesse dagger: its own branch +0 → +5, one westernesse steel shard per level
  westernesse: Object.freeze({ max: 5, item: 'westernShard', n: 1 }),
  // shields (W-17b): stability +3, damping +2 % per level
  shield: Object.freeze({ stability: 3, damping: 0.02 }),
});

/**
 * Experience per enemy kind (TERV 5.5): shield barrow-dead 22, two-handed 45, mound-guard 90, crawling hand 8,
 * barrow-wight 150 the first time / 40 after, southern ruffian 20, shade 0. An enemy's own `xp` field wins.
 */
export const ENEMY_XP = Object.freeze({
  'barrowdead-shield': 22,
  'barrowdead-2h': 45,
  'barrowdead-guard': 90,
  crawlhand: 8,
  wight: Object.freeze({ first: 150, then: 40 }),
  ruffian: 20,
  shade: 0,
  dummy: 0,
});

/** Death and the glowing pile (TERV 5.5, D-14): the column of cold-blue light, the pickup radius. */
export const DEATH = Object.freeze({
  column: 1.2, //              m, the light column over the pile
  columnColor: 0x8fc4ff, //    cold blue
  pickup: 1.6, //              m, "E: visszaszerzés" within this distance
  retryAfter: 30, //           frames: "Újra" can be chosen within ≤ 1 s of the death (TERV 5.5)
  safeEvery: 15, //            frames between the samples of the last safe ground point (the pit rule)
  pitDrop: 3.0, //             m: a death this far below the last safe point (or over no ground) counts as a pit death
});

/**
 * The resting places (TERV 3.6). `lights`: how the fire is lit — 'start' (lit from the beginning), 'hero' (the hero
 * lights it; the tinderbox is not used up), 'banish' (lights after the banishing). `firstVisit`: items given at the
 * first rest. `waitAfter`: the flag that enables "Várakozás" here (Tűz-2: after the trap sequence). „Hamis tűz” (Z08)
 * is a trap, not a fire — it is deliberately not in this list.
 */
export const FIRES = Object.freeze({
  'fire-1': Object.freeze({ id: 'fire-1', hu: 'Bombadil kandallója', zone: 'Z01', kind: 'hearth', lights: 'start', hub: true, firstVisit: Object.freeze({ honeyBread: 2 }), waitAfter: null }),
  'fire-2': Object.freeze({ id: 'fire-2', hu: 'Kósza-tűz', zone: 'Z09', kind: 'campfire', lights: 'hero', hub: false, firstVisit: null, waitAfter: 'trapDone' }),
  'fire-3': Object.freeze({ id: 'fire-3', hu: 'Hajnal a halom tetején', zone: 'Z13', kind: 'campfire', lights: 'banish', hub: false, firstVisit: null, waitAfter: null }),
});
export const FIRE_IDS = Object.freeze(Object.keys(FIRES));

/** Interaction radius of a fire (m) and the travel fade (TERV 3.3: 3 s, FE 8.2). */
export const FIRE_USE = Object.freeze({ radius: 2.2, travelFadeS: 3, restFadeS: 0.6 });

/**
 * The sandbox layout of the fires (`?sandbox=1&fire=N`, N = 1…3: the first N fires): metres in the arena frame
 * (three.js X / Z); the hero rests standing `rest` m from the fire, facing it.
 */
export const SANDBOX_FIRES = Object.freeze([
  Object.freeze({ id: 'fire-1', x: -3.0, z: 8.5 }),
  Object.freeze({ id: 'fire-2', x: 9.0, z: 12.0 }),
  Object.freeze({ id: 'fire-3', x: -12.0, z: -12.0 }),
]);
export const REST_OFFSET = 1.4;

/**
 * Equipment slots (TERV 8.5, 5.6 K-22): 3 right-hand and 3 left-hand weapon slots, one active of each. The left hand
 * holds a torch, a staff (K-22: instead of the torch) or a shield (W-17b); the right hand a sword, dagger, mace,
 * greatsword (two-handed only: the left hand is empty while it is active) — and the staff (5.6: a weapon class that
 * can also be used two-handed in melee) [értelmezés].
 */
export const HANDS = Object.freeze({
  slots: 3,
  right: Object.freeze(['sword', 'dagger', 'mace', 'greatsword', 'staff']),
  left: Object.freeze(['torch', 'staff', 'shield', 'bow']), // (W-17e: the short hunting bow)
});

/** Spell slots set at the fire (TERV 5.6: 2–3): 2, the third from Bölcsesség 15 [értelmezés]. */
export const SPELL_SLOTS = Object.freeze({ base: 2, max: 3, thirdAtWis: 15 });
export function spellSlotsAt(wis) {
  return wis >= SPELL_SLOTS.thirdAtWis ? SPELL_SLOTS.max : SPELL_SLOTS.base;
}

/** Difficulty ids of the save (D-40): 'normal' | 'story' ("Mesélő": damage taken × 0.5, xp kept at death). */
export const DIFFICULTIES = Object.freeze({
  normal: Object.freeze({ id: 'normal', hu: 'Normál', keepXp: false }),
  story: Object.freeze({ id: 'story', hu: 'Mesélő', keepXp: true }),
});

/** The time states the rest menu's "Várakozás" can lead to (W-12 src/world/time.js; TERV 3.8). */
export const WAIT = Object.freeze({
  // "várakozás hajnalig": only at night and only after the banishing (time.waitForDawn())
  dawn: Object.freeze({ from: 'night', needs: 'bossBanished', hu: 'Várakozás hajnalig' }),
});
