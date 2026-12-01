// The progression state (TERV 5.5, 5.6, 8.5; K-05, K-18, K-22, K-23, D-14, D-40, D-43) — pure functions over the
// save-shaped object of src/core/save.js. No DOM, no three: node QA (qa/save/unit.mjs) runs all of it.
//
//   const s = newGame({ kind: 'ranger', difficulty: 'normal', slot: 1 });
//   derive(s)                 → { level, hpMax, staminaMax, capacity, load, loadRatio, loadClass, main, off, … }
//   levelUp(s, { vig: 1 })    → { ok, cost, … } (spends xp, raises attributes)
//   upgradeWeapon(s, id, { atFire, smithy }) · equipSlot(s, 'right', 0, id) · selectHand(s, 'left', 1)
//   gainXp(s, enemyType, def) · onDeath(s, { x, y, h, area, pit }) · recoverDrop(s)
//   torchState(s) → 'hand' | 'belt' | 'none'   (K-23)
//   heldHands(s) → { right, left, twoHand }   (W-17c: the left slot's weapon even under the two-handed grip — it is
//                  stowed, not gone) · breakWeapon(s, id) (the brittle sword) · s.wear (optional: landed blows by id)
//   rollDrops(s, type, uid, onGround) → [{ id, n, kind }] · giveLoot(s, { id, n }) → { ok, hu, … }   (K-24, W-19b)
//   learnSpell(s, id) · learnStaffSpells(s) · equipSpell(s, i, id)   (W-17d: the spells, TERV 5.6)
//
// Coordinates in the save are map metres (TERV preface): x = east (three X), y = north (three −Z), h = height (three Y).
import { createRng } from '../core/rng.js';
import { ARMOUR } from '../data/armour.js';
import { DROPS, LOOT, TIERS } from '../data/drops.js';
import { ARMOUR_UPGRADE } from '../data/infusions.js';
import { FLASK, flaskOf, ITEMS, START_KIT, TORCH } from '../data/items.js';
import { KIT_DUPLICATE, kitOf } from '../data/kits.js';
import { loadClass } from '../data/player.js';
import { ATTR_IDS, ATTR_MAX, BASE, capacityAt, DIFFICULTIES, ENEMY_XP, FIRES, HANDS, hpAt, levelCost, START_ATTRS, spellSlotsAt, staminaAt, UPGRADE } from '../data/progression.js';
import { SPELLS, STAFF_SPELLS } from '../data/spells.js';
import { WEAPONS } from '../data/weapons.js';
import { talentMods } from './talents.js';
import { RINGS } from '../data/rings.js';
import { giveRing } from './equipment.js';
import { ART_ITEMS } from '../data/art-items.js'; // W-21d
import { grantArtItem } from './art-items.js'; // W-21d

/** The current save format version (8.5 + the W-19 additions; core/save.js migrates older ones). */
export const SAVE_VERSION = 2;

const clone = (o) => JSON.parse(JSON.stringify(o));

/**
 * A new game (TERV 8.5 layout, v2). W-21e (K-49): `kit` (data/kits.js id) puts a chosen starting kit over the ranger's
 * (hands, body, cloak, attributes, spells) and is kept in `hero.kit`; without it the save is the old default exactly.
 */
export function newGame({ kind = 'ranger', difficulty = 'normal', slot = 1, area = 'barrow-downs', now = Date.now(), kit: kitId = null } = {}) {
  const kit = START_KIT[kind] || START_KIT.ranger;
  const pick = kind === 'ranger' ? kitOf(kitId) : null;
  const s = {
    v: SAVE_VERSION,
    t: now,
    slot,
    difficulty: DIFFICULTIES[difficulty] ? difficulty : 'normal',
    hero: { kind, name: '' },
    level: 1,
    attrs: { ...(START_ATTRS[kind] || START_ATTRS.ranger) },
    xp: 0,
    treasure: 0,
    equip: {
      right: kit.right.slice(),
      left: kit.left.slice(),
      rightIdx: 0,
      leftIdx: 0,
      twoHand: false,
      body: kit.body,
      head: kit.head,
      cloak: kit.cloak,
      belt: kit.belt.slice(),
      quick: kit.quick.slice(),
      quickIdx: 0,
      spells: [null, null, null],
      torch: 'hand', // K-23: 'hand' | 'belt' | 'none' — kept in step with the hands by syncTorch()
    },
    owned: kit.owned.slice(),
    upgrades: {},
    items: { ...kit.items },
    spellsKnown: [],
    world: {
      area,
      lastFire: null,
      litFires: [],
      visitedFires: [],
      time: 'morning',
      flags: { trapDone: false, mistRisen: false, nightFell: false, bossPhase0Done: false, victimsSaved: 0, bossBanished: false, treasureScattered: false },
      shortcuts: { rv1: false, rv2: false, rv3: false, rv4: false, roadGate: false },
      secrets: { t1: false, t2: false, t3: false },
      pickedLoot: [],
      deadForever: [],
      kills: {},
      drop: null,
      torchFuel: TORCH.fuelS, // K-23: seconds of torch fuel left (it drains on the belt too)
      // W-19b (K-24): the drop rolls' seed (an older save gets one from its `t` through normalize) and what the drops
      // have given so far (the per-save material budget, data/drops.js LOOT.budget)
      loot: { seed: lootSeedOf(now), got: {} },
    },
    stats: { playSeconds: 0, deaths: 0, xpLost: 0, xpGained: 0 },
  };
  if (pick) applyKit(s, pick);
  for (const id of s.owned) if (WEAPONS[id] && !(id in s.upgrades)) s.upgrades[id] = 0;
  syncTorch(s);
  return s;
}

/** W-21e (K-49): a starting kit over a fresh ranger state (hands, body, cloak, attributes, spells; `hero.kit`). */
function applyKit(s, k) {
  s.hero.kit = k.id;
  s.equip.right = k.right.slice();
  s.equip.left = k.left.slice();
  s.equip.body = k.body;
  s.equip.cloak = k.cloak;
  s.attrs = { ...k.attrs };
  const owned = [...k.right, ...k.left, k.body, k.cloak].filter(Boolean);
  s.owned = [...new Set(owned)];
  for (const id of k.spells) learnSpell(s, id);
}

/** The starting attributes the level is measured from: the chosen kit's (W-21e), else the kind's (TERV 5.5). */
export function startAttrsOf(s) {
  return kitOf(s.hero?.kit)?.attrs || START_ATTRS[s.hero?.kind] || START_ATTRS.ranger;
}

// ------------------------------------------------------------------------------------------------- equipment

/** A weapon definition (or null for an empty / not yet existing id — W-17b/d bring shields and the staff). */
export const weaponOf = (id, table = WEAPONS) => (id && table[id]) || null;

/** The active right / left weapon ids (the left hand is empty while a two-handed-only weapon is active, TERV 5.1). */
export function activeHands(s, table = WEAPONS) {
  const e = s.equip;
  const right = e.right[e.rightIdx] ?? null;
  const rw = weaponOf(right, table);
  let left = e.left[e.leftIdx] ?? null;
  if (rw && rw.hands === '2h') left = null;
  if (e.twoHand) left = null;
  return { right, left };
}

/**
 * W-17c: the hands the fighter holds — the active right weapon, the active LEFT SLOT's weapon even while the
 * two-handed grip stows it (combat/actions.js applyGrip puts it on the back / the belt and gives it back when the grip
 * ends), and the grip. A two-handed-only weapon still empties the left hand (TERV 5.1).
 */
export function heldHands(s, table = WEAPONS) {
  const e = s.equip;
  const right = e.right[e.rightIdx] ?? null;
  const rw = weaponOf(right, table);
  let left = e.left[e.leftIdx] ?? null;
  if (rw && rw.hands === '2h') left = null;
  return { right, left, twoHand: !!e.twoHand && !!rw && rw.hands === '1h2h' };
}

/**
 * Is `id` allowed in `hand` ('right' | 'left')? By weapon class (HANDS). Unknown ids are refused. W-17c: a `dual`
 * weapon (the westernesse daggers) fits the left hand too (TERV 5.1 "kettős tőr").
 */
export function fitsHand(id, hand, table = WEAPONS) {
  const w = weaponOf(id, table);
  if (!w) return false;
  return HANDS[hand].includes(w.class) || (hand === 'left' && !!w.dual);
}

/**
 * W-17c (TERV 5.1): a weapon broke for good (the brittle sword after 8 blows) — gone from the owned list, the slots and
 * the wear count; the hand's active index moves to a filled slot when there is one. Returns true if it was owned.
 */
export function breakWeapon(s, id, table = WEAPONS) {
  const had = s.owned.includes(id);
  s.owned = s.owned.filter((x) => x !== id);
  const e = s.equip;
  for (const h of ['right', 'left']) {
    const k = e[h].indexOf(id);
    if (k < 0) continue;
    e[h][k] = null;
    if (e[`${h}Idx`] === k) {
      const n = e[h].findIndex((x) => x != null);
      if (n >= 0) e[`${h}Idx`] = n;
    }
  }
  if (s.wear) delete s.wear[id];
  syncTorch(s, table);
  return had;
}

/**
 * K-23: the torch's place — 'hand' while it is the active left weapon (and the left hand is free), 'belt' while the
 * hero owns a torch but it is not in the hand (greatsword, two-handed grip, shield, staff: it hangs on the belt, burns
 * with about half the light, cannot be swung, the fuel still drains), 'none' without a torch. W-17b renders it.
 */
export function torchState(s, table = WEAPONS) {
  const { left } = activeHands(s, table);
  if (left && weaponOf(left, table)?.class === 'torch') return 'hand';
  return s.owned.some((id) => weaponOf(id, table)?.class === 'torch') ? 'belt' : 'none';
}
export function syncTorch(s, table = WEAPONS) {
  s.equip.torch = torchState(s, table);
  return s.equip.torch;
}

/**
 * Puts an owned weapon into a hand slot (null empties it). The same id cannot be in two slots: it moves. Returns
 * { ok, reason }.
 */
export function equipSlot(s, hand, i, id, table = WEAPONS) {
  const e = s.equip;
  if (hand !== 'right' && hand !== 'left') return { ok: false, reason: 'hand' };
  if (i < 0 || i >= HANDS.slots) return { ok: false, reason: 'slot' };
  if (id !== null) {
    if (!s.owned.includes(id)) return { ok: false, reason: 'notOwned' };
    if (!fitsHand(id, hand, table)) return { ok: false, reason: 'class' };
    for (const h of ['right', 'left']) {
      const k = e[h].indexOf(id);
      if (k >= 0) e[h][k] = null;
    }
  }
  e[hand][i] = id;
  if (e[`${hand}Idx`] === i || e[hand][e[`${hand}Idx`]] == null) {
    // keep the active index on a filled slot when possible
    if (e[hand][e[`${hand}Idx`]] == null) {
      const k = e[hand].findIndex((x) => x != null);
      if (k >= 0) e[`${hand}Idx`] = k;
    }
  }
  syncTorch(s, table);
  return { ok: true };
}

/** Makes slot i of a hand the active one. */
export function selectHand(s, hand, i, table = WEAPONS) {
  if (i < 0 || i >= HANDS.slots) return { ok: false, reason: 'slot' };
  s.equip[`${hand}Idx`] = i;
  syncTorch(s, table);
  return { ok: true };
}

/** Armour: puts an owned piece in its slot (null empties it). */
export function equipArmour(s, slot, id) {
  if (id !== null) {
    const a = ARMOUR[id];
    if (!a || a.slot !== slot || !s.owned.includes(id)) return { ok: false, reason: 'armour' };
  }
  s.equip[slot] = id;
  return { ok: true };
}

/** A quick-item slot (consumables only). */
export function equipQuick(s, i, id) {
  if (i < 0 || i >= s.equip.quick.length) return { ok: false, reason: 'slot' };
  if (id !== null) {
    const k = s.equip.quick.indexOf(id);
    if (k >= 0) s.equip.quick[k] = null;
  }
  s.equip.quick[i] = id;
  return { ok: true };
}

/** Count of a consumable (the flask counts its max charges here; the live charges live on the fighter). */
export function itemCount(s, id) {
  if (id === 'flask') return flaskOf(s.items).charges;
  return Math.max(0, s.items[id] ?? 0);
}

/** A spell slot (W-17d brings the spells; only known ones fit; the slot count follows Bölcsesség). */
export function equipSpell(s, i, id) {
  if (i < 0 || i >= spellSlotsAt(s.attrs.wis)) return { ok: false, reason: 'slot' };
  if (id !== null && !s.spellsKnown.includes(id)) return { ok: false, reason: 'unknown' };
  if (id !== null) {
    const k = s.equip.spells.indexOf(id);
    if (k >= 0) s.equip.spells[k] = null;
  }
  s.equip.spells[i] = id;
  return { ok: true };
}

/**
 * W-17d (TERV 5.6): learns a spell — the staff's spells when a staff is first owned, the song only from an item or an
 * event (`learnSpell(s, 'bombadil-song')`). An unknown id is refused. When no slot holds a spell yet, the new one goes
 * into the first slot (the hero can cast it before the next fire) [értelmezés]. Returns true if it was new.
 */
export function learnSpell(s, id) {
  if (!SPELLS[id] || s.spellsKnown.includes(id)) return false;
  s.spellsKnown.push(id);
  const n = spellSlotsAt(s.attrs.wis);
  if (!s.equip.spells.slice(0, n).some(Boolean)) s.equip.spells[0] = id;
  else {
    const k = s.equip.spells.slice(0, n).indexOf(null);
    if (k >= 0 && s.spellsKnown.length <= n) s.equip.spells[k] = id;
  }
  return true;
}

/** W-17d: the staff teaches its spells when it is owned (STAFF_SPELLS — the song is never learnt this way). */
export function learnStaffSpells(s, table = WEAPONS) {
  if (!s.owned.some((id) => weaponOf(id, table)?.class === 'staff')) return 0;
  // W-21e (K-49): the wanderer's starting staff teaches only the kit's spell; the rest once the barrows' staff is found
  if (kitOf(s.hero?.kit)?.spells.length && !s.world?.flags?.staffFound) return 0;
  let n = 0;
  for (const id of STAFF_SPELLS) if (learnSpell(s, id)) n++;
  return n;
}

// ------------------------------------------------------------------------------------------------- derived numbers

/** The level is 1 + the points bought over the start. */
export function levelOf(s) {
  const a0 = startAttrsOf(s);
  let n = 0;
  for (const k of ATTR_IDS) n += Math.max(0, (s.attrs[k] ?? a0[k]) - a0[k]);
  return 1 + n;
}

/** A weapon with its upgrade applied: the scaling letters one step better at +3 and +6 (TERV 5.5). */
export function upgradedWeapon(w, level) {
  if (!w || !level) return w;
  const steps = UPGRADE.letterSteps.filter((l) => level >= l).length;
  if (!steps) return w;
  const L = UPGRADE.letters;
  const up = (x) => {
    const i = L.indexOf(x);
    return i < 0 ? x : L[Math.min(L.length - 1, i + steps)];
  };
  // (W-17d: the staff's Wisdom letter improves too; a weapon without one keeps its two letters only)
  const sc = w.scaling?.wis ? { str: up(w.scaling?.str), dex: up(w.scaling?.dex), wis: up(w.scaling.wis) } : { str: up(w.scaling?.str), dex: up(w.scaling?.dex) };
  return Object.freeze({ ...w, scaling: Object.freeze(sc), upgraded: level });
}

/** Everything the fighter needs, from the state (TERV 5.5, 5.3, 4.7). */
export function derive(s, table = WEAPONS) {
  const kind = s.hero.kind;
  const b = BASE[kind] || BASE.ranger;
  const a = s.attrs;
  // W-34d: the talents of a Shire record (PJ-06 HP +3 %, PJ-13 stamina +4; the flask below) — a record without
  // talents (every Barrow-downs one) gets the neutral registry: bit-identical numbers
  const Mo = talentMods(s);
  const hpMax = Mo.hpPct ? Math.round(hpAt(a.vig, b.vig, b.hp) * (1 + Mo.hpPct / 100)) : hpAt(a.vig, b.vig, b.hp);
  const staminaMax = staminaAt(a.end, b.end, b.stamina) + Mo.stamina;
  const capacity = capacityAt(a.end, b.end, b.capacity) + Mo.capacity; // (W-55: the troll-hoard bronze ring +4)
  const { right, left } = activeHands(s, table);
  // every weapon in a slot counts (TERV 5.3: sword + knife + torch …), plus the worn armour
  const ids = new Set([...s.equip.right, ...s.equip.left].filter(Boolean));
  let weapons = 0;
  for (const id of ids) weapons += weaponOf(id, table)?.weight ?? 0;
  let armourW = 0;
  let absorb = 0;
  for (const slot of ['body', 'head', 'cloak']) {
    const p = ARMOUR[s.equip[slot]];
    if (p) {
      armourW += p.weight;
      absorb += p.absorb;
      // W-59: the piece's armour upgrade (+1 %-point per level; world.smith.armour — none on an older record)
      const up = s.world?.smith?.armour?.[s.equip[slot]];
      if (up > 0) absorb += Math.min(ARMOUR_UPGRADE.max, up | 0) * ARMOUR_UPGRADE.perLevel;
    }
  }
  const load = weapons + armourW;
  const ratio = capacity ? load / capacity : 0;
  const flask0 = flaskOf(s.items);
  // W-34d: GY-09 +1 / NY-11 −1 charge, GY-01 +2 / NY-11 −5 %-points heal (TERV-2b 2.4)
  const flask = Mo.flaskCharges || Mo.flaskHeal ? { ...flask0, charges: Math.max(1, Math.min(Math.max(8, flask0.charges), flask0.charges + Mo.flaskCharges)), heal: Math.round((flask0.heal + Mo.flaskHeal) * 1e4) / 1e4 } : flask0;
  const spare = [...ids].filter((id) => id !== right && id !== left && weaponOf(id, table));
  return {
    level: levelOf(s),
    hpMax,
    staminaMax,
    capacity,
    load: +load.toFixed(2),
    loadRatio: ratio,
    loadClass: loadClass(ratio),
    armourWeight: armourW,
    armourAbsorb: +absorb.toFixed(4),
    right,
    left,
    spare,
    upgrade: right ? s.upgrades[right] ?? 0 : 0,
    flask,
    spellSlots: spellSlotsAt(a.wis),
    torch: torchState(s, table),
    difficulty: DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal,
  };
}

// ------------------------------------------------------------------------------------------------- level up

/** The xp a set of attribute raises costs from the current level: { cost, levels }. */
export function levelUpCost(s, raise) {
  let n = 0;
  for (const k of ATTR_IDS) n += Math.max(0, raise[k] | 0);
  const L0 = levelOf(s);
  let cost = 0;
  for (let i = 0; i < n; i++) cost += levelCost(L0 + i);
  return { cost, levels: n, from: L0, to: L0 + n };
}

/** Buys the raises (TERV 5.5: at a fire only — the caller checks). Returns { ok, reason, cost }. */
export function levelUp(s, raise) {
  const { cost, levels } = levelUpCost(s, raise);
  if (!levels) return { ok: false, reason: 'none', cost: 0 };
  for (const k of ATTR_IDS) if ((s.attrs[k] + Math.max(0, raise[k] | 0)) > ATTR_MAX) return { ok: false, reason: 'max', cost };
  if (s.xp < cost) return { ok: false, reason: 'xp', cost };
  s.xp -= cost;
  for (const k of ATTR_IDS) s.attrs[k] += Math.max(0, raise[k] | 0);
  s.level = levelOf(s);
  return { ok: true, cost };
}

// ------------------------------------------------------------------------------------------------- weapon upgrades

/**
 * The next upgrade step of a weapon: { level, next, item, n, have, ok, reason }. `where` = { whetstone (the belt has
 * one and we are at a fire), smithy }.
 */
export function upgradeInfo(s, id, where = {}, table = WEAPONS) {
  const w = weaponOf(id, table);
  const level = s.upgrades[id] ?? 0;
  if (!w) return { level, ok: false, reason: 'unknown' };
  if (w.class === 'torch') return { level, ok: false, reason: 'noUpgrade' };
  const branch = w.westernesse ? UPGRADE.westernesse : null;
  const max = branch ? branch.max : UPGRADE.max;
  if (level >= max) return { level, next: null, ok: false, reason: 'max' };
  const step = branch ? { item: branch.item, n: branch.n } : UPGRADE.steps[level + 1];
  const have = s.items[step.item] ?? 0;
  let reason = null;
  if (step.smithy && !where.smithy) reason = 'smithy';
  else if (!where.smithy && !where.whetstone) reason = 'noWhetstone';
  else if (have < step.n) reason = 'material';
  return { level, next: level + 1, item: step.item, n: step.n, have, ok: !reason, reason };
}

/** Upgrades a weapon by one level (spends the material). */
export function upgradeWeapon(s, id, where = {}, table = WEAPONS) {
  const u = upgradeInfo(s, id, where, table);
  if (!u.ok) return u;
  s.items[u.item] -= u.n;
  s.upgrades[id] = u.next;
  return { ...u, level: u.next };
}

// ------------------------------------------------------------------------------------------------- xp, death

/** The xp an enemy kill is worth (TERV 5.5; the wight's first kill 150, later 40). Counts the kill. */
export function xpFor(s, type, def = null) {
  const k = s.world.kills;
  const n = k[type] ?? 0;
  k[type] = n + 1;
  const t = ENEMY_XP[type];
  if (t && typeof t === 'object') return n === 0 ? t.first : t.then;
  // W-59: an enemy sheet's `xpAgain` (the stone-troll 600 / 200, the grey warg-leader 900 / 250) for the later kills
  if (typeof def?.xp === 'number') return n > 0 && typeof def.xpAgain === 'number' ? def.xpAgain : def.xp;
  return typeof t === 'number' ? t : 0;
}

/** An enemy died: the xp goes to the hero. Returns the gained amount. */
export function gainXp(s, type, def = null) {
  const xp = xpFor(s, type, def);
  s.xp += xp;
  s.stats.xpGained += xp;
  return xp;
}

/**
 * The hero died (TERV 5.5, D-14, D-40). at = { x, y, h, area } in map metres (the pit rule already applied by the
 * caller). The xp goes to a new pile (an unrecovered older pile is lost); "Mesélő" keeps the xp (no pile). Treasure is
 * never lost. Returns { dropped, lost }.
 */
export function onDeath(s, at) {
  s.stats.deaths++;
  const diff = DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal;
  let lost = 0;
  if (diff.keepXp) return { dropped: 0, lost };
  if (s.world.drop) {
    lost = s.world.drop.xp;
    s.stats.xpLost += lost;
  }
  const xp = s.xp;
  s.xp = 0;
  s.world.drop = xp > 0 ? { x: +at.x.toFixed(3), y: +at.y.toFixed(3), h: +at.h.toFixed(3), xp, area: at.area || s.world.area } : null;
  return { dropped: xp, lost };
}

/** The pile is picked up: its xp comes back (once). Returns the amount. */
export function recoverDrop(s) {
  const d = s.world.drop;
  if (!d) return 0;
  s.xp += d.xp;
  s.world.drop = null;
  return d.xp;
}

// ------------------------------------------------------------------------------------------------- fires

/** Can this fire be lit now? ('start' ones are lit from the beginning, 'banish' only after the banishing.) */
export function canLight(s, fireId) {
  const f = FIRES[fireId];
  if (!f) return false;
  if (f.lights === 'banish') return !!s.world.flags.bossBanished;
  return true;
}

/** Lights a fire (idempotent). */
export function lightFire(s, fireId) {
  if (!canLight(s, fireId)) return false;
  if (!s.world.litFires.includes(fireId)) s.world.litFires.push(fireId);
  return true;
}

/**
 * A rest at a fire (TERV 3.6, 5.5, D-13): the last fire, the first-visit gifts. Returns { firstVisit: {…} | null }.
 * (The live part — HP, flask, the enemies — is src/progression/progression.js.)
 */
export function restAt(s, fireId) {
  lightFire(s, fireId);
  s.world.lastFire = fireId;
  let gifts = null;
  if (!s.world.visitedFires.includes(fireId)) {
    s.world.visitedFires.push(fireId);
    const g = FIRES[fireId]?.firstVisit;
    if (g) {
      gifts = { ...g };
      for (const [k, n] of Object.entries(g)) s.items[k] = (s.items[k] ?? 0) + n;
    }
  }
  return { firstVisit: gifts };
}

/** The enemies that stay dead (D-43: one-time elites, bosses) — by spawn uid. */
export function markDeadForever(s, uid) {
  if (!s.world.deadForever.includes(uid)) s.world.deadForever.push(uid);
}

// ------------------------------------------------------------------------------------------------- loot (K-24)

/** A 32-bit seed from the new game's time stamp. */
export function lootSeedOf(now) {
  return hash32(`loot|${Math.floor(Number(now) || 0)}`);
}

/** FNV-1a over a string (32 bit). */
export function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** What an id is: 'treasure' | 'material' | 'consumable' (… ITEMS kinds) | 'weapon' | 'armour' | null. */
export function lootKind(id) {
  if (ITEMS[id]) return ITEMS[id].kind;
  if (WEAPONS[id]) return 'weapon';
  if (ARMOUR[id]) return 'armour';
  if (RINGS[id]) return 'ring'; // W-55
  if (ART_ITEMS[id]) return 'art'; // W-21d: a weapon art as an item ("harci fogás")
  return null;
}

const pickWeighted = (rng, pool) => {
  let sum = 0;
  for (const e of pool) sum += e[0];
  let x = rng.next() * sum;
  for (const e of pool) {
    x -= e[0];
    if (x < 0) return e;
  }
  return pool[pool.length - 1];
};

/**
 * The drops of a kill (K-24; data/drops.js). Call it AFTER gainXp (the kill is counted: kills[type] − 1 is this
 * kill's index, 0 = the type's first kill). Deterministic: a private generator seeded from the save's loot seed, the
 * type, the spawn uid and the kill index — the game-wide rng (and so every replay) is never touched.
 * `onGround` = { [id]: n } of the items lying on the ground now (the budget and the unique gear count them).
 * Returns [{ id, n, kind, tier }].
 */
export function rollDrops(s, type, uid = '', onGround = {}) {
  const table = DROPS[type];
  if (!table) return [];
  const loot = s.world.loot || (s.world.loot = { seed: lootSeedOf(s.t), got: {} });
  if (!loot.got) loot.got = {};
  const index = Math.max(0, (s.world.kills[type] ?? 1) - 1);
  const rng = createRng(hash32(`${loot.seed}|${type}|${uid}|${index}`));
  const out = [];
  const pending = { ...onGround };
  const fallback = () => ({ id: LOOT.fallback, n: 1 });
  const push = (e, tier) => {
    let id = e[1];
    let n = e[2];
    const kind = lootKind(id);
    if (!kind) return;
    // unique gear: already owned or already on the ground → the fallback
    if ((kind === 'weapon' || kind === 'armour') && (s.owned.includes(id) || pending[id] > 0)) ({ id, n } = fallback());
    // the per-save material budget (data/drops.js LOOT.budget)
    const cap = LOOT.budget[id];
    if (cap !== undefined && (loot.got[id] ?? 0) + (pending[id] ?? 0) + n > cap) ({ id, n } = fallback());
    pending[id] = (pending[id] ?? 0) + n;
    out.push({ id, n, kind: lootKind(id), tier });
  };
  const first = index === 0 && table.first;
  for (const tier of TIERS) {
    const t = table[tier];
    if (!t) continue;
    // every tier draws its numbers even when guaranteed: the stream stays the same shape for every kill
    const hit = rng.next() < t.p;
    const e = pickWeighted(rng, t.pool);
    if (hit || (tier === 'rare' && first && first.rare)) push(e, tier);
  }
  if (first) for (const e of first.extra) push(e, 'first');
  return out;
}

/** The UI name of a ground item ("3 arany gyűrű"). */
export function lootLabel({ id, n = 1 }) {
  const hu = ITEMS[id]?.hu || WEAPONS[id]?.hu || ARMOUR[id]?.hu || RINGS[id]?.hu || ART_ITEMS[id]?.hu || id;
  return n > 1 ? `${n} ${hu}` : hu;
}

/**
 * Picks up one ground item: materials / consumables into `items`, treasure onto the kincs counter (count × value),
 * gear into `owned` (a weapon gets its upgrade level 0). Counts it in world.loot.got. Returns { ok, id, n, hu, kind }.
 */
export function giveLoot(s, { id, n = 1 }) {
  const kind = lootKind(id);
  if (!kind) return { ok: false, id, n, kind: null, hu: id };
  const loot = s.world.loot || (s.world.loot = { seed: lootSeedOf(s.t), got: {} });
  if (!loot.got) loot.got = {};
  const hu = lootLabel({ id, n });
  if (kind === 'ring') {
    // W-55: a ring (a Shire record: the first opens ring slot 1 and goes into an empty open slot)
    const r = giveRing(s, id);
    if (!r.ok) return { ok: false, id, n, kind, hu, reason: r.reason };
    loot.got[id] = (loot.got[id] ?? 0) + 1;
    return { ok: true, id, n: 1, kind, hu, opened: r.opened, slot: r.slot };
  }
  if (kind === 'art') {
    // W-21d: an art item (a Shire record's combat.artItems; an owned one is refused like owned gear)
    const r = grantArtItem(s, id);
    if (!r.ok) return { ok: false, id, n, kind, hu, reason: r.reason };
    loot.got[id] = (loot.got[id] ?? 0) + 1;
    return { ok: true, id, n: 1, kind, hu };
  }
  if (kind === 'weapon' || kind === 'armour') {
    // W-21e (K-49): a starting-kit weapon found again — the wanderer's second staff teaches the other staff spells;
    // any other kit item turns into smithing iron (a save without a kit keeps the old 'owned' refusal)
    const k = s.owned.includes(id) ? kitOf(s.hero?.kit) : null;
    if (k && kind === 'weapon' && WEAPONS[id]?.class === 'staff' && k.spells.length && !s.world.flags.staffFound) {
      s.world.flags.staffFound = true;
      return { ok: true, id, n, kind, hu, staff: true };
    }
    if (k) {
      const r = giveLoot(s, KIT_DUPLICATE);
      return { ...r, from: id };
    }
    if (s.owned.includes(id)) return { ok: false, id, n, kind, hu, reason: 'owned' };
    s.owned.push(id);
    if (kind === 'weapon' && !(id in s.upgrades)) s.upgrades[id] = 0;
  } else if (kind === 'treasure') {
    // (W-55: the toll-keeper's iron ring: treasure +15 % — a Shire record's gear; 0 otherwise)
    const tp = talentMods(s).treasurePct;
    s.treasure += tp ? Math.round((ITEMS[id].value || 0) * n * (1 + tp / 100)) : (ITEMS[id].value || 0) * n;
  } else if (kind === 'upgrade') {
    // W-20c: the herb bundle / athelas root (TERV 5.4) raise a hero number (flaskPower, flaskMax …) named by `effect`
    const eff = ITEMS[id].effect;
    if (!eff) return { ok: false, id, n, kind, hu, reason: 'noKey' };
    s.items[eff] = (s.items[eff] ?? 0) + n;
  } else {
    const key = ITEMS[id].key;
    if (!key) return { ok: false, id, n, kind, hu, reason: 'noKey' };
    s.items[key] = (s.items[key] ?? 0) + n;
  }
  loot.got[id] = (loot.got[id] ?? 0) + n;
  return { ok: true, id, n, kind, hu };
}

export { clone, FLASK };
