// The roguelite block of a save (TERV-2b 1.2–1.5; W-34c) — the additive `roguelite` field of a Shire campaign record
// (src/core/save.js fills it on load; a Barrow-downs record never gets it). Pure functions, no DOM, no three.
//
//   rogueliteDefaults()   the block of a new campaign
//   rl(s)                 the block of a state (created on the fly when missing — older Shire records)
//   wallet(s)             the currencies at a glance: { xp, treasure, materials, lore, herbs }
//   herbCount / addHerb   the herbs, wherever they are stored (data/camp.js HERBS)
//   addLore(s, n, why)    tanulság (TERV-2b 1.3)
//   openShortcut(s, id)   a shortcut opened for good
//
// What a faint keeps (TERV-2b 1.2) is everything here plus the level, the attributes, the treasure, the old materials
// (items), the lit lanterns (world.litFires) and the dead-forever list: src/progression/death.js touches only the xp
// and the pile.
import { CAMP_IDS, HERBS, MATERIALS_NEW, MATERIALS_OLD } from '../data/camp.js';
import { RECIPE_IDS, RECIPES } from '../data/recipes.js';

/** W-34h: the recipes a new campaign knows (TERV-2b 3.6 / 5.4: the poultice, the smoke, the simple recipes). */
const COOKING_START = Object.freeze(RECIPE_IDS.filter((k) => RECIPES[k].source === 'start'));

/** A new roguelite block (every number 0, perseverance on). */
export function rogueliteDefaults() {
  const camp = {};
  for (const id of CAMP_IDS) camp[id] = 0;
  const materials = {};
  for (const id of Object.keys(MATERIALS_NEW)) materials[id] = 0;
  const herbs = {};
  for (const [id, h] of Object.entries(HERBS)) if (h.store === 'herbs') herbs[id] = 0;
  return {
    lore: 0, //              tanulság
    herbs, //                the new herbs (athelas and kóc stay in `items`)
    materials, //            the new materials (the old ones stay in `items`)
    gate: null, //           the gate the hero is working on now (perseverance counts here)
    gates: {}, //            gate id → { faints, crossed }
    perseverance: true, //   Kitartás-jutalom on / off (TERV-2b 1.2)
    camp, //                 camp upgrade id → tier (0 = not bought)
    lanterns: {}, //         lantern id → { l1: true, … }
    minis: {}, //            mini-boss id → { hp (0..1 of its max, the start of the next fight), defeated }
    shortcuts: [], //        opened shortcut ids (RM-1 …)
    seen: [], //             enemy types defeated at least once (ellenfél-ismeret: +1 tanulság each)
    stats: { faints: 0, banked: 0, piled: 0, pileLost: 0, recovered: 0, perseveranceXp: 0 },
    // W-34h (TERV-2b 3.6, 5.4): the campfire cooking — the known recipes, the cooks used since the last rest, the
    // recipe levels, the masters (Gildor), the gather points picked since the last rest (they regrow at a rest)
    cooking: { known: COOKING_START.slice(), cooked: 0, levels: {}, masters: {}, gathered: [] },
    // W-58 (TERV-2b 1.8, src/progression/oaths.js): the oaths sworn at the last fire, the run since the swear, the
    // completions per oath (the journal's badges), the first completion's play time, the broken ones, the 6 / 6 ring,
    // and the last settlement (shown once in the rest menu)
    oaths: { active: [], run: { kills: 0, from: null, at: 0 }, done: {}, firstAt: {}, broken: 0, ring: false, last: null },
    // W-58 (TERV-2b 5.5): the journal's bestiary cards — enemy type → { hu, at, area, lore, material } (the kill counts
    // stay in world.kills; `lore` counts the lessons a type gave — W-59's report fragments can add to it)
    journal: { cards: {} },
  };
}

/** The block of a state; created when missing. */
export function rl(s) {
  if (!s.roguelite || typeof s.roguelite !== 'object') s.roguelite = rogueliteDefaults();
  return s.roguelite;
}

export function herbCount(s, id) {
  const h = HERBS[id];
  if (!h) return 0;
  return Math.max(0, (h.store === 'items' ? s.items?.[id] : rl(s).herbs[id]) ?? 0);
}
export function addHerb(s, id, n) {
  const h = HERBS[id];
  if (!h) return false;
  if (h.store === 'items') s.items[id] = Math.max(0, (s.items[id] ?? 0) + n);
  else rl(s).herbs[id] = Math.max(0, (rl(s).herbs[id] ?? 0) + n);
  return true;
}

export function addLore(s, n = 1) {
  rl(s).lore = Math.max(0, (rl(s).lore ?? 0) + n);
  return rl(s).lore;
}

export function openShortcut(s, id) {
  const r = rl(s);
  if (r.shortcuts.includes(id)) return false;
  r.shortcuts.push(id);
  return true;
}

/** The currencies (TERV-2b 1.3): xp, treasure, the smithing materials (old + new), lore, herbs. */
export function wallet(s) {
  const r = rl(s);
  const materials = {};
  for (const id of MATERIALS_OLD) materials[id] = s.items?.[id] ?? 0;
  for (const id of Object.keys(MATERIALS_NEW)) materials[id] = r.materials[id] ?? 0;
  const herbs = {};
  for (const id of Object.keys(HERBS)) herbs[id] = herbCount(s, id);
  return { xp: s.xp, treasure: s.treasure, materials, lore: r.lore, herbs };
}
