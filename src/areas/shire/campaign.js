// W-40a: the Shire campaign's roguelite loop on the REAL Shire area (src/areas/shire/area.js) — promoted from the
// W-PROTO page's glue (proto/shire/roguelite.js, W-34b…W-34h / W-55 / W-37; the rules themselves live in
// src/progression/{death,gates,camp,roguelite,talents,invocations,stealth,cooking,equipment}.js): the save record,
// the hero bound from it (applyHero), the faint (75 % / 25 % with the pile), the xp / treasure / lore of the kills, the
// rest menu (src/ui/rest-menu.js) through the progression adapter, the talents, the invocations, the belt.
// Differences from the prototype's copy:
//   - the save: the campaign's OWN namespace SAVE_NS.shire (slot 1). A first start with an empty Shire slot and a
//     prototype record (SAVE_NS.shireProto, the user's running save) COPIES that record over once (the hero's level,
//     talents, gear, lore … carry on; the prototype's slot is never written) — `world.flags.fromProto` (additive);
//     `&fresh=1` a new campaign; `?qa=1&savens=<name>` the isolated QA namespace, `&save=0` in memory;
//   - the lanterns are the area's fires (`fires`: { id → { x, z, yaw } } world metres; TM-1 … from src/data/camp.js),
//     the current one = state.world.lastFire; the rest menu opens at it;
//   - no roster, no mini-boss, no herb beds, no status box (the area's own objective line and the rest menu show it);
//     the kills report to `onKill(enemy, gain)` (the area's gates).
import { createMemoryStorage, createSaveStore, SAVE_NS } from '../../core/save.js';
import { carryProtoRecord } from './save.js';

export { carryProtoRecord };
import { QUICK_ITEMS } from '../../data/items.js';
import { DEATH } from '../../data/progression.js';
import { GATE_BY_ID, KILL_XP } from '../../data/gates.js';
import { LANTERNS } from '../../data/camp.js';
import { ROGUELITE_TEXT as RT, TALENT_TEXT as TT, TALENT_UI_TEXT as TUT } from '../../data/strings.hu.js';
import { getTarget } from '../../camera/lockon.js';
import { buyCamp, buyLantern, campEffects, guardedAt, restLantern } from '../../progression/camp.js';
import { faint, gainXpRL, miniDefeated, miniRemember, miniStart, recoverPile } from '../../progression/death.js';
import { createEntities } from '../../progression/entities.js';
import { advanceGate, crossGate, dangerOf, perseveranceOf, setGate } from '../../progression/gates.js';
import { catchUpShireGates, crossBanner } from './gate-evidence.js'; // W-73
import { rl } from '../../progression/roguelite.js';
import { GILDOR_INVOCATIONS, INV_IDS_II } from '../../data/invocations.js';
import { bindArts, grantArtMaster, learnArt } from '../../progression/arts.js';
import { attachArtItem, bindArtItems, grantArtSources, upgradeArtItem } from '../../progression/art-items.js'; // W-21d
import { ART_ITEMS } from '../../data/art-items.js'; // W-21d
import { ART_ITEM_TEXT } from '../../data/strings.hu.js'; // W-21d
import { bindInvocations, equipInvocation, grantAll, grantSource, learnInvocation, refillInvocations } from '../../progression/invocations.js';
import * as S from '../../progression/state.js';
import { createRng } from '../../core/rng.js'; // W-59
import { WEAPONS } from '../../data/weapons.js'; // W-59
import { killRewards } from '../../progression/rewards.js'; // W-59
import { craft, craftInfo, infuse, infuseInfo, upgradeInfo as smithUpgradeInfo, upgradeWeapon as smithUpgrade, weaponForHero } from '../../progression/smith.js'; // W-59
import { armourUpgradeInfo, upgradeArmour } from '../../progression/armour-upgrade.js'; // W-59
import { applyTalents, awardTalent, beginTalentSession, buyTalent, canBuy, endTalentSession, forgetBranch, fullRespec, grantDebug, knivesWith, pointsOf, undoTalent } from '../../progression/talents.js';
import { nodeStatus } from '../../progression/modifiers.js';
import { equipRing, grantGearDebug, swapRings } from '../../progression/equipment.js';
import { loadClass } from '../../data/player.js';
import { createRestMenu } from '../../ui/rest-menu.js';
import { STEALTH_ART_IDS } from '../../data/skills/stealth.js';
import { BELT_USES, DISH_ITEMS, RECIPE_IDS, RECIPES } from '../../data/recipes.js';
import { COOKING_TEXT as CT, STEALTH_TEXT as STT } from '../../data/strings.hu.js';
import { bindStealth, grantStealth, grantStealthMaster, learnStealth, slotStealth } from '../../progression/stealth.js';
import { beltDishes, bindBelt, cook, cookingOf, flaskBonusOf, raiseRecipe, restCooking } from '../../progression/cooking.js';
import { addHerb } from '../../progression/roguelite.js';
import { CHAPTER_BY_ID } from '../../areas/registry.js'; // W-37
import { applyChapterPreset } from '../../areas/chapter-preset.js'; // W-37

/** The first lantern of the campaign (TERV-2 3.7: Bag End's hearth, the prologue's restart point). */
export const FIRST_LANTERN = 'TM-1';
const MINI_ID = 'drover-boss';
// (W-40b: + the W-41b drovers of the real Shire)
const TREASURE = Object.freeze({ fork: 12, 'brigand-club': 12, 'brigand-knife': 12, 'drover-knife': 12, 'drover-club': 12, 'drover-lasso': 12, 'drover-archer': 12, 'drover-torch': 12, 'drover-fork': 12, wolf: 4, 'wolf-leader': 4, rider: 120, 'rider-boss': 200, mini: 20 }); // (W-43b: the ferry boss's full defeat — TERV-2 3.8 kincs 200)
/** Map metres (save) ↔ three.js (src/progression/progression.js): x = X, y = −Z, h = Y. */
const toMap = (X, Y, Z) => ({ x: X, y: -Z, h: Y });
const toWorld = (p) => ({ X: p.x, Y: p.h, Z: -p.y });
const DIRS = ['É', 'ÉK', 'K', 'DK', 'D', 'DNy', 'Ny', 'ÉNy'];

function storeOf(ctx) {
  const P = ctx.params;
  if (P.get('save') === '0') return createSaveStore({ ns: SAVE_NS.qa('memory'), storage: createMemoryStorage(), persist: false, qa: true });
  let storage = null;
  try {
    storage = globalThis.localStorage || null;
  } catch {
    storage = null;
  }
  if (ctx.qa) {
    const n = /^[a-z0-9-]{1,32}$/.test(P.get('savens') || '') ? P.get('savens') : 'memory';
    return createSaveStore({ ns: SAVE_NS.qa(n), storage: storage || createMemoryStorage(), persist: !!storage, qa: true });
  }
  // W-43a: the ferry boss's test entry (`&boss=ferry`) plays a COPY of the running Shire record in memory — the hero's
  // own level and gear, but nothing of the test (a faint's pile at the ferry, the fight) reaches the real save.
  // `&save=1` plays on the real record.
  if (P.get('boss') === 'ferry' && P.get('save') !== '1') {
    const mem = createMemoryStorage();
    const copy = createSaveStore({ ns: SAVE_NS.qa('memory'), storage: mem, persist: false, qa: true });
    let rec = null;
    try {
      rec = storage ? storage.getItem(createSaveStore({ ns: SAVE_NS.shire, storage, persist: false }).key(1)) : null;
    } catch {
      rec = null;
    }
    if (rec !== null) mem.setItem(copy.key(1), rec);
    return copy;
  }
  return createSaveStore({ ns: SAVE_NS.shire, storage: storage || createMemoryStorage(), persist: !!storage });
}


/**
 * @param {object} ctx
 * @param {object} o  { hero, actors, text, hud, groundY(X, Z), scene, fires: { [id]: { x, z, yaw } } (world), onKill(e, gain),
 *                    gateOf(e) → gate id }
 */
export function createCampaign(ctx, { hero, actors, text, hud, groundY, scene = null, fires = {}, onKill = null, gateOf = null, travel = null, waitInfo = null, wait = null, waitOptions = null }) {
  const P = ctx.params;
  const roster = [];
  const store = storeOf(ctx);
  if (P.get('fresh') === '1') {
    try {
      store.storage.removeItem(store.key(1));
      store.storage.removeItem(store.bakKey(1));
    } catch {
      /* nothing stored */
    }
  }
  const carried = P.get('fresh') === '1' ? false : carryProtoRecord(store, store.persist ? store.storage : null);
  const loaded = store.load(1, { campaign: 'shire', kind: 'ranger' });
  const state = loaded.state;
  if (state.campaign !== 'shire') {
    // (a foreign record in the slot: never touched — the prototype plays a fresh campaign in memory)
    console.warn('shire: the slot is not a Shire record');
  }
  state.world.area = 'shire';
  // the prototype's lantern does not exist on the real map: its lit mark and its "last fire" go
  state.world.litFires = (state.world.litFires || []).filter((id) => id !== 'wp-mill');
  if (state.world.lastFire && !fires[state.world.lastFire]) state.world.lastFire = null;
  if (!rl(state).gate) setGate(state, 'k1');
  /** The lantern the hero comes back to: the last one rested at, else the first lit one, else null (the start). */
  const currentFire = () => (state.world.lastFire && state.world.litFires.includes(state.world.lastFire) ? state.world.lastFire : state.world.litFires.find((id) => fires[id]) || null);
  // W-37: a new record — the player's Kitartás default (settings ui.perseverance) and the chapter's preset
  // (src/areas/registry.js: `&chapter=volgyzugoly-fele` → the level-15 ranger)
  if (loaded.from === 'new') {
    rl(state).perseverance = ctx.settings?.get?.('ui')?.perseverance !== false;
    const chapterPreset = CHAPTER_BY_ID[P.get('chapter')]?.preset;
    if (chapterPreset) ctx.chapterPreset = applyChapterPreset(state, chapterPreset);
  }
  // W-34b: the test switches of the invocations (the real sources are Gildor's fire and Elrond — W-38 / W-50)
  // W-34g: `&inv=all2` — every invocation, the four of W-34g in the slots; Gildor also teaches Gilthoniel's song
  if (P.get('inv') === 'all') grantAll(state, +(P.get('invlvl') || 1));
  else if (P.get('inv') === 'all2') grantAll(state, +(P.get('invlvl') || 1), { slots: INV_IDS_II });
  else if (P.get('inv') === 'gildor') for (const id of GILDOR_INVOCATIONS) grantSource(state, id);
  if (P.get('artmaster') === '1') {
    grantArtMaster(state); // W-34g: the smith (Rivendell) as the arts' III master
    grantStealthMaster(state); // W-34h: Gildor, the stealth arts' and the herb recipes' III master
  }
  // W-34h: the stealth / cooking test switches
  if (P.get('stl') === 'all') for (const id of STEALTH_ART_IDS) grantStealth(state, id);
  if (P.has('stlslot')) slotStealth(state, P.get('stlslot'));
  if (P.has('stllvl')) for (const id of state.combat.stealthOwned) state.combat.stealthLevels[id] = Math.max(1, Math.min(3, +P.get('stllvl') | 0));
  if (P.has('herbs')) {
    const n = Math.max(0, +P.get('herbs') | 0);
    for (const k of ['thyme', 'bitterHerb', 'mushroom', 'pipeWeed']) rl(state).herbs[k] = n;
    for (const k of ['athelas', 'tow', 'honeyBread', 'lampOil']) state.items[k] = n;
  }
  if (P.get('recipes') === 'all') for (const id of RECIPE_IDS) if (!cookingOf(state).known.includes(id)) cookingOf(state).known.push(id);
  if (P.has('smoke')) state.items.smokeTow = Math.max(0, +P.get('smoke') | 0);
  if (P.has('dishes')) for (const k of DISH_ITEMS) state.items[k] = Math.max(0, +P.get('dishes') | 0);
  void addHerb;
  if (P.has('lore') && Number.isFinite(+P.get('lore'))) rl(state).lore = Math.max(0, Math.round(+P.get('lore')));
  // W-34d: the talent test switches (`&tp=N`, `&talents=…|all`, `&tgates=1`)
  if (P.has('tp') || P.has('talents') || P.get('tgates') === '1') {
    const ids = (P.get('talents') || '').split(',').map((x) => x.trim()).filter(Boolean);
    grantDebug(state, { points: Math.max(0, +P.get('tp') | 0), ids: ids.includes('all') ? 'all' : ids, gates: P.get('tgates') === '1' });
    refillInvocations(state); // (the charge talents: full at once, as after a rest)
  }
  // W-55: the gear test switches (the real loot placement is W-59): `&gear=all` every ring and every Shire / Rivendell
  // armour piece owned, both ring slots open; `&rings=all|id,id` rings owned; `&ringslots=0|1|2`; `&wear=id,id,…`
  // rings into the slots in order, armour pieces into their slots
  if (P.has('gear') || P.has('rings') || P.has('ringslots') || P.has('wear')) {
    const list = (k) => (P.get(k) === 'all' ? 'all' : (P.get(k) || '').split(',').map((x) => x.trim()).filter(Boolean));
    const all = P.get('gear') === 'all';
    grantGearDebug(state, {
      rings: all ? 'all' : list('rings'),
      armour: all ? 'all' : [],
      slots: P.has('ringslots') ? +P.get('ringslots') : all ? 2 : null,
      wear: list('wear') === 'all' ? [] : list('wear'),
    });
  }
  const miniOn = P.get('mini') === '1';
  const hf = hero.fighter;
  const ents = createEntities(ctx, []); // the pile only (its programs are compiled in the scene's warm-up)
  const R = { faintAt: -1, lastFaint: null, run: new Set(), miniStart: 1, menuOpen: false, frame: 0, targetKey: '', boxKey: '' };
  const stats = { faints: 0, recovered: 0, rests: 0, saves: 0, kills: 0, crossed: 0 };

  const save = () => {
    state.stats.playSeconds = Math.round(state.stats.playSeconds);
    const ok = store.save(state);
    if (ok) stats.saves++;
    return ok;
  };
  const toast = (m, frames = 200) => text.show('toast', m, { frames });

  // ------------------------------------------------------------------------------------------- the hero
  function applyHero(full = false) {
    const d = S.derive(state);
    const eff = campEffects(state);
    const charges = d.flask.charges + eff.flaskCharges + flaskBonusOf(state); // (W-34h: + the dried athelas)
    const heal = d.flask.heal + eff.flaskPower;
    // W-55: the worn armour's weight / absorption and the capacity (the troll ring) — the load class follows (the same
    // numbers as the old fixed def for the starting kit: 40 / 6.5 / 0.07)
    const oldLoad = (hf.loadRatio ?? 0) * (hf.def.capacity || 0) - (hf.def.armourWeight ?? 0);
    hf.def = Object.freeze({ ...hf.def, hp: d.hpMax, stamina: d.staminaMax, attrs: Object.freeze({ ...state.attrs }), flask: Object.freeze({ charges, heal }), capacity: d.capacity, armourWeight: d.armourWeight, armourAbsorb: d.armourAbsorb });
    if (hf.loadClass && d.capacity > 0) {
      hf.loadRatio = Math.max(0, oldLoad + d.armourWeight) / d.capacity;
      hf.loadClass = loadClass(hf.loadRatio);
      if (hf.stamina) hf.stamina.base = hf.loadClass.id === 'heavy' ? 0.8 : 1;
    }
    hf.attrs = { ...state.attrs };
    const frac = hf.hpMax > 0 ? hf.hp / hf.hpMax : 1;
    hf.hpMax = d.hpMax;
    hf.hp = full ? d.hpMax : Math.max(1, Math.round(frac * d.hpMax));
    hf.stamina.max = d.staminaMax;
    if (full) hf.stamina.value = d.staminaMax;
    hero.flaskMax = charges;
    if (full) hf.flask = charges;
    else hf.flask = Math.min(hf.flask ?? charges, charges);
    // W-34d: the talents onto the hero (the registry, the resistances, the poise, the Wisdom; TU-15 ready on a full bind)
    applyTalents(hf, state, { refill: full });
    // W-34h: the stealth slot, the belt (the smoking tow in the throw slot, the recipe levels)
    bindStealth(hf, state);
    bindBelt(hf, state);
    bindSmith();
    bindArtItemsNow(); // W-21d (after bindSmith: the held weapon's final def)
  }
  /** W-21d: the held weapon's art item onto the hero (`&art=` of player.js wins in a test; an old record: untouched). */
  function bindArtItemsNow() {
    if (!P.has('art')) bindArtItems(hf, state);
  }
  /** W-21d: the art items owed by a defeated mini-boss / an opened cache (once each) — a toast, a save. */
  /**
   * W-73: the Shire's gate crossings K3 … BOSS (+ K2+ / K4+) from the save's evidence — at the trigger (the module's record
   * written) and, for an old save already past a gate, once on its load. One banner for all crossed now.
   */
  function checkGates() {
    const got = catchUpShireGates(state);
    if (!got.length) return;
    stats.crossed += got.length;
    hud.banner(crossBanner(got), true, 'big');
    ctx.bus.emit('progression:gates', { gates: got.map((g) => g.id) });
    save();
  }
  function checkArtSources() {
    const got = grantArtSources(state);
    if (!got.length) return;
    save();
    toast(got.map((g) => ART_ITEM_TEXT.found(ART_ITEMS[g.id].hu)).join('\n'), 320);
    ctx.bus.emit('progression:artItem', { items: got.map((g) => g.id) });
  }
  /**
   * W-59: the held main weapon's upgrade level and infusion from the save (the hands themselves stay the player
   * sheet's in the Shire — W-64; only the weapon in the hand gets its level: the +3 / +6 letters, AP × level, the
   * infusion's fields). A weapon never upgraded / infused is the plain def: unchanged.
   */
  function bindSmith() {
    const id = hf.main?.id;
    const base = id && WEAPONS[id];
    if (!base || base.class === 'torch') return;
    const lv = state.upgrades?.[id] ?? 0;
    hf.main = weaponForHero(state, id, S.upgradedWeapon(base, lv));
    hf.upgrade = lv;
  }
  /** W-34g: the arts' levels onto the hero (the save's combat.artLevels; `&artlvl=N` of player.js wins in a test). */
  function bindArtLevels() {
    if (!P.has('artlvl')) bindArts(hf, state);
  }
  /** W-34b: the invocations onto the hero (fighter.inv; `refill`: every charge full first — a rest / a faint). */
  function bindInv(refill = false) {
    bindInvocations(hf, state, { refill });
  }
  function refillKnives() {
    ctx.combat?.throws?.refill(hf, { thrKnife: knivesWith(state, campEffects(state).knives) }); // (W-34d IJ-01 / IJ-04)
  }

  // ------------------------------------------------------------------------------------------- the pile
  function pileWorld() {
    const d = state.world.drop;
    return d && d.area === 'shire' ? toWorld(d) : null;
  }
  const syncPile = () => ents.pile.place(pileWorld());

  // ------------------------------------------------------------------------------------------- gates, names
  /** The gate an enemy belongs to in the prototype (the mill yard and the meadow are K1; the Rider is the boss). */
  function gateOfEnemy(e) {
    const id = e?.def?.id;
    if (id === 'rider') return 'boss';
    return gateOf?.(e) || 'k1';
  }
  function nameOf(e) {
    if (e?.wpMini) return 'a hajcsár-gazda';
    return e?.eliteName || e?.def?.hu || ''; // (W-42: an elite's name carries its modifier: "Edzett …")
  }

  // ------------------------------------------------------------------------------------------- kills
  const offPhase = ctx.bus.on('combat:phase', (e) => {
    if (e.phase !== 'death' || e.team !== 'enemy') return;
    const en = actors.enemies.find((x) => x.fighter.id === e.id);
    if (!en) return;
    const gate = gateOfEnemy(en);
    const type = en.def.id || 'enemy';
    const xpMul = en.fighter?.xpMul > 0 ? en.fighter.xpMul : 1; // W-59: the petrified troll × 1.5 (NOTES-W51a)
    // W-60: the density factor of the campaign's ordinary kills (data/gates.js KILL_XP; not the minis, not the Riders)
    const ordinary = !en.def.mini && !en.def.boss && !en.wpMini && type !== 'rider';
    const kx = ordinary ? KILL_XP[GATE_BY_ID[gate]?.campaign] ?? 1 : 1;
    const g = gainXpRL(state, type, en.def, gate, xpMul * kx);
    // W-59: the kill's rewards beyond the xp (the road's orcs, the wargs' loot, the troll's reward, a mini's reward)
    const killIndex = Math.max(0, (state.world.kills[type] ?? 1) - 1);
    const rr = createRng(S.hash32(`w59|${state.world.loot?.seed ?? state.t ?? 0}|${type}|${killIndex}|${en.id ?? ''}`));
    const rw = killRewards(state, en.def, { rnd: () => rr.next(), mul: xpMul, killIndex });
    if (rw.lines.length) setTimeout(() => toast(`Zsákmány: ${rw.lines.join(', ')}`, 220), ctx.qa ? 0 : 900);
    if (rw.talent) toast(TT.award(rw.talent), 160);
    if (rw.lines.length) ctx.bus.emit('progression:killReward', { type, id: en.id, items: rw.items, treasure: rw.treasure, gear: rw.gear, talent: rw.talent });
    const tr0 = en.wpMini ? TREASURE.mini : TREASURE[type === 'brigand-spear' ? 'fork' : type] ?? 8;
    const tr = hf.mods && hf.mods.treasurePct ? Math.round(tr0 * (1 + hf.mods.treasurePct / 100)) : tr0; // (W-55: the toll ring)
    state.treasure += tr;
    stats.kills++;
    if (g.lore) toast(RT.lore, 160);
    // W-34d: the Shire Rider defeated → the capstone gate + 2 points; a mini-boss's first defeat +1
    if (type === 'rider' || type === 'rider-boss') riderDone('riderDefeat'); // (W-43b: the ferry boss is the same Rider)
    if (en.wpMini) {
      if (awardTalent(state, `mini:${MINI_ID}`)) toast(TT.award(1), 160);
      miniDefeated(state, MINI_ID, en.id);
      hud.banner('A hajcsár-gazda legyőzve', true, 'big');
    }
    onKill?.(en, g);
    ctx.bus.emit('progression:xp', { xp: g.xp, total: state.xp, type, id: en.id });
    save();
  });

  /** W-34d: the Shire Rider driven off / defeated — the capstone gate (TERV-2b 2.1) and its points (+1 / +2). */
  function riderDone(kind) {
    state.world.flags.shireRiderDone = true;
    const n = awardTalent(state, kind);
    if (n) toast(TT.award(n), 160);
    save();
  }
  const offRider = ctx.bus.on('rider:retreat', () => riderDone('riderRetreat'));

  // the boss bar's name in the danger colour (a boss of the gate BOSS; the HUD's own listener showed it first)
  const offBoss = ctx.bus.on('boss:bar', (e) => {
    if (e.op !== 'show' || e.color) return;
    hud.boss.show({ ...e, color: dangerOf('boss', state.level).color });
  });

  // ------------------------------------------------------------------------------------------- faint, recover
  function onFaint(frame) {
    R.faintAt = frame;
    rememberMini();
    const a = hero.actor;
    const g = groundY ? groundY(a.x, a.z) : a.y;
    const at = toMap(a.x, Number.isFinite(g) ? g : a.y, a.z);
    const r = faint(state, { ...at, area: 'shire' }, { gate: rl(state).gate });
    R.lastFaint = r;
    stats.faints++;
    syncPile();
    save();
    ctx.bus.emit('progression:death', { frame, dropped: r.piled, banked: r.banked, lost: r.lost });
    hud.banner(RT.faint);
    const lines = [RT.faintLine(r.banked, r.piled)];
    if (r.lost) lines.push(RT.pileLost(r.lost));
    if (r.carried) lines.push(RT.pileCarried);
    const p = Math.round(perseveranceOf(state) * 100);
    if (p) lines.push(RT.perseverance(p));
    toast(lines.join('\n'), 300);
    return r;
  }
  function recover() {
    const xp = recoverPile(state);
    if (!xp) return 0;
    stats.recovered++;
    syncPile();
    save();
    toast(RT.pileBack(xp));
    ctx.bus.emit('progression:recover', { xp });
    return xp;
  }
  function nearPile() {
    const pw = pileWorld();
    if (!pw || !hf.alive) return false;
    const a = hero.actor;
    return Math.hypot(pw.X - a.x, pw.Z - a.z) <= DEATH.pickup && Math.abs(pw.Y - a.y) < 1.6;
  }

  // ------------------------------------------------------------------------------------------- mini-boss
  function rememberMini() {
    const r = roster.find((x) => x.e?.wpMini);
    const e = r?.e;
    if (!e || !e.fighter.alive) return;
    const now = e.fighter.hp / e.fighter.hpMax;
    if (now < R.miniStart - 1e-4) miniRemember(state, MINI_ID, R.miniStart, now);
  }

  // ------------------------------------------------------------------------------------------- the scene hooks
  const hooks = {
    /** A roster entry spawned (scene.js spawnOne). */
    onSpawn(r, e) {
      if (!miniOn || r.spec.type !== 'fork') return;
      e.wpMini = true;
      const k = miniStart(state, MINI_ID);
      R.miniStart = k;
      e.fighter.hp = Math.max(1, Math.round(e.fighter.hpMax * k));
    },
    /** Should this roster entry stay away at a reset? (a defeated mini-boss; L-1 at a rest) */
    skip(r, reason) {
      if (miniOn && r.spec.type === 'fork' && rl(state).minis[MINI_ID]?.defeated) return true;
      if (reason === 'rest' && r.e && !r.e.fighter.alive) {
        const f = fires[currentFire()];
        const rad = f ? guardedAt(state, currentFire()) : 0;
        if (rad && Math.hypot(r.e.actor.x - f.x, r.e.actor.z - f.z) <= rad) return true;
      }
      return false;
    },
    /** Before the enemies reset (rest or faint). */
    beforeReset(reason) {
      if (reason === 'rest') rememberMini();
      R.run.clear();
    },
    /** After the hero stood up at the lantern (rest or faint). */
    afterRespawn(reason) {
      R.faintAt = -1;
      applyHero(true);
      refillKnives();
      refillInvocations(state, hf); // W-34b: the charges come back at the lantern
      if (reason === 'rest') {
        stats.rests++;
        // W-34h: the cooks back, the gather points regrow, the dried athelas's charge off; the arts' timers / dishes off
        restCooking(state);
        ctx.combat?.stealth?.reset(hf);
        ctx.combat?.dishes?.clear(hf);
        applyHero(true);
        const g = restLantern(state, currentFire()).grown;
        if (g.athelas || g.thyme) toast(`A gyógyfű-ágyás: +${g.athelas} athelas, +${g.thyme} kakukkfű`);
      }
      save();
    },
  };

  // ------------------------------------------------------------------------------------------- the rest menu adapter
  const prog = {
    state,
    store,
    // W-40b: the area's fires (TM-1, TM-2 …) — the rest menu's „Utazás” lists the lit ones among them
    entities: { fires: new Map(Object.keys(fires).map((id) => [id, fires[id]])), pile: ents.pile },
    quickItems: QUICK_ITEMS,
    save,
    derive: () => S.derive(state),
    levelUp(raise) {
      const r = S.levelUp(state, raise);
      if (r.ok) {
        applyHero(true);
        save();
        ctx.bus.emit('progression:levelUp', { level: state.level, cost: r.cost });
      }
      return r;
    },
    // W-59: the smith's rules (the orc-iron substitute of +1 / +2; src/progression/smith.js)
    upgradeInfo: (id) => smithUpgradeInfo(state, id, { whetstone: true }),
    upgrade(id) {
      const r = smithUpgrade(state, id, { whetstone: true });
      if (r.ok) {
        applyHero(false);
        save();
      }
      return r;
    },
    // W-59: the smith page (src/ui/rest-smith.js): infusions, armour upgrades, the leather sleeves — `fire` the fire id
    smith: {
      infuseInfo: (id, branch, fire) => infuseInfo(state, id, branch, { fire }),
      infuse(id, branch, fire) {
        const r = infuse(state, id, branch, { fire });
        if (r.ok) {
          applyHero(false);
          save();
          ctx.bus.emit('progression:infuse', { id, branch });
        }
        return r;
      },
      armourInfo: (id, fire) => armourUpgradeInfo(state, id, { fire }),
      upgradeArmour(id, fire) {
        const r = upgradeArmour(state, id, { fire });
        if (r.ok) {
          applyHero(false);
          save();
          ctx.bus.emit('progression:armourUp', { id, level: r.level });
        }
        return r;
      },
      craftInfo: (id, fire) => craftInfo(state, id, { fire }),
      craft(id, fire) {
        const r = craft(state, id, { fire });
        if (r.ok) save();
        return r;
      },
    },
    // (the prototype's hands are its own — key 5 swaps shield / torch; the equipment page edits the save only)
    equipSlot: (h, i, id) => done(S.equipSlot(state, h, i, id)),
    selectHand: (h, i) => done(S.selectHand(state, h, i)),
    // W-55: the armour and the rings re-bind the hero (the set bonuses, the rings' modifiers, the load)
    equipArmour(slot, id) {
      const r = S.equipArmour(state, slot, id);
      if (r.ok) {
        applyHero(false);
        save();
      }
      return r;
    },
    equipRing(i, id) {
      const r = equipRing(state, i, id);
      if (r.ok) {
        applyHero(false);
        save();
      }
      return r;
    },
    swapRings() {
      const r = swapRings(state);
      if (r.ok) save();
      return r;
    },
    equipQuick: (i, id) => done(S.equipQuick(state, i, id)),
    equipSpell: (i, id) => done(S.equipSpell(state, i, id)),
    // W-34b: the "Fohászok" page (src/ui/rest-invocations.js)
    equipInvocation(i, id) {
      const r = equipInvocation(state, i, id);
      if (r.ok) {
        bindInv(false);
        save();
      }
      return r;
    },
    // W-21d: the "Harci fogások" page (src/ui/rest-art-items.js)
    artItems: {
      held: () => hf.main?.id ?? null,
      attach(weaponId, itemId) {
        const r = attachArtItem(state, weaponId, itemId);
        if (r.ok) {
          bindArtItemsNow();
          save();
          ctx.bus.emit('progression:artAttach', { weapon: weaponId, item: itemId });
        }
        return r;
      },
      upgrade(itemId, fire) {
        const r = upgradeArtItem(state, itemId, { fire });
        if (r.ok) {
          bindArtItemsNow();
          save();
          ctx.bus.emit('progression:artUpgrade', { item: itemId, level: r.level });
        }
        return r;
      },
    },
    // W-34g: the "Képesség-szintek" page (src/ui/rest-arts.js)
    learnArt(key) {
      const r = learnArt(state, key);
      if (r.ok) {
        bindArtLevels();
        save();
        ctx.bus.emit('progression:artLevel', { key, level: r.level, cost: r.cost });
      }
      return r;
    },
    learnInvocation(id) {
      const r = learnInvocation(state, id);
      if (r.ok) {
        bindInv(false);
        save();
        ctx.bus.emit('progression:invocation', { id, level: r.level, cost: r.cost });
      }
      return r;
    },
    waitInfo: (fire) => waitInfo?.(fire) || { ok: false, reason: 'A prológus éjszakája alatt nem várhatsz reggelig.' },
    // W-42: the free cycle's "Várakozás reggelig / estig" and the story's compulsory wait at TM-3 (time-story.js)
    wait: (fire, to) => wait?.(fire, to) || { ok: false },
    waitOptions: (fire) => waitOptions?.(fire) || null,
    // W-40b: fast travel between the lit fires (the area moves the hero; the menu closes)
    travel(id) {
      if (!travel) return false;
      getMenu().close();
      travel(id);
      return true;
    },
    buyCamp(id, fire) {
      const r = buyCamp(state, id, fire);
      if (r.ok) {
        applyHero(false);
        if (id === 't3') refillKnives();
        save();
        ctx.bus.emit('progression:camp', { id, level: r.level });
      }
      return r;
    },
    buyLantern(fire, up) {
      const r = buyLantern(state, fire, up);
      if (r.ok) {
        save();
        ctx.bus.emit('progression:lantern', { fire, up });
      }
      return r;
    },
    setPerseverance(on) {
      rl(state).perseverance = !!on;
      save();
    },
    // W-34h: the cooking and the stealth pages (src/ui/rest-cooking.js)
    mods: () => hf.mods || null,
    cook(id) {
      const r = cook(state, id, hf.mods || null);
      if (r.ok) {
        applyHero(false);
        if (r.item === 'flaskBonus') hf.flask = Math.min(hero.flaskMax, (hf.flask ?? 0) + 1);
        save();
        ctx.bus.emit('progression:cook', { id, item: r.item, n: r.n });
      }
      return r;
    },
    raiseRecipe(id) {
      const r = raiseRecipe(state, id);
      if (r.ok) {
        applyHero(false);
        save();
      }
      return r;
    },
    slotStealth(id) {
      const r = slotStealth(state, id);
      if (r.ok) {
        bindStealth(hf, state);
        save();
      }
      return r;
    },
    learnStealth(id) {
      const r = learnStealth(state, id);
      if (r.ok) {
        bindStealth(hf, state);
        save();
      }
      return r;
    },
  };
  function done(r) {
    if (r.ok) save();
    return r;
  }
  // ------------------------------------------------------------------------------------------- W-34h: the belt
  const belt = { idx: 0 };
  const beltList = () => ['flask', ...beltDishes(state)];
  hf.itemChoice = () => {
    const list = beltList();
    if (belt.idx >= list.length) belt.idx = 0;
    return list[belt.idx];
  };
  // (the dishes only: the prototype keeps no tow count for the watch fire — W-34g; other items are not limited here)
  hf.itemCount = (id) => (id === 'flask' ? hf.flask : BELT_USES[id] ? Math.max(0, state.items[id] ?? 0) : Infinity);
  const spend0 = hf.spendItem;
  hf.spendItem = (id, n = 1) => {
    if (BELT_USES[id] || id in state.items) {
      state.items[id] = Math.max(0, (state.items[id] ?? 0) - n);
      save();
      return true;
    }
    return spend0 ? spend0(id, n) : false;
  };
  function cycleBelt() {
    const list = beltList();
    belt.idx = (belt.idx + 1) % list.length;
    const id = list[belt.idx];
    hud.notice?.(id === 'flask' ? 'Kulacs' : `${CT.items[id] || id} (${state.items[id] ?? 0})`);
    ctx.bus.emit('progression:quick', { item: id });
    return id;
  }
  // the smoking tow thrown: the save's count follows the throw slot's stock
  const offThrow = ctx.bus.on('combat:throw', (e) => {
    if (e.fid !== hf.id || e.phase !== 'launch' || e.item !== 'thrSmoke') return;
    state.items.smokeTow = Math.max(0, (state.items.smokeTow ?? 0) - 1);
    if (state.items.smokeTow <= 0) bindBelt(hf, state);
    save();
  });
  const offRefused = ctx.bus.on('combat:stealthRefused', (e) => {
    if (e.id === hf.id && STT.refused[e.reason]) hud.notice?.(STT.refused[e.reason]);
  });
  const offStealth = ctx.bus.on('combat:stealth', (e) => {
    if (e.id === hf.id && e.phase === 'on' && STT.on[e.art]) hud.notice?.(STT.on[e.art]);
  });
  const offItemRefused = ctx.bus.on('combat:itemRefused', (e) => {
    if (e.id === hf.id && e.reason === 'combat') hud.notice?.(CT.dishCombat);
  });
  // (the herb beds of the prototype: the Shire's gather points come with the loot placement, W-59 / W-42)
  const herbs = { step: () => false, regrow() {}, dispose() {} };
  void scene;
  void RECIPES;

  // the menu is made on first use: the systems (input …) join ctx after the scene is built; the menu reads them live
  let menu = null;
  const getMenu = () => menu || (menu = createRestMenu({ doc: document, prog, ctx: Object.create(ctx, { actors: { value: { hero } } }) }));
  Object.defineProperty(prog, 'menu', { get: getMenu, enumerable: true });
  ctx.progression = prog; // the HUD's currencies (xp, treasure) and quick item read it

  // ------------------------------------------------------------------------------------------- the small status box
  // (W-40a: a debug box only — `&rlbox=1`; the page's top right belongs to the minimap, W-61 / W-37 `--mm-top`)
  const box = document.createElement('div');
  box.id = 'shire-rl';
  box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:40;font:12px/1.35 Georgia,serif;color:#e6dcc4;background:#0009;padding:4px 10px;border-radius:3px;pointer-events:none;white-space:pre';
  box.hidden = P.get('rlbox') !== '1';
  document.body.appendChild(box);
  function writeBox() {
    const g = GATE_BY_ID[rl(state).gate];
    const lines = [];
    if (g) {
      const d = dangerOf(g.id, state.level);
      const p = Math.round(perseveranceOf(state) * 100);
      lines.push(`Kapu ${g.code} · célszint ${g.target.join('–')} · szint ${state.level}${p ? ` · 🔥 +${p} %` : ''}${rl(state).gates[g.id]?.crossed ? ' ✓' : ''}`);
      void d;
    }
    lines.push(`Tanulság ${rl(state).lore}`);
    const tp = pointsOf(state); // W-34d
    if (tp.total > 0 || state.talents.length) lines.push(`Tehetség ${tp.free} szabad · ${state.talents.length} csomópont`);
    const pw = pileWorld();
    if (pw && campEffects(state).pileMarker) {
      const a = hero.actor;
      const dx = pw.X - a.x;
      const dz = pw.Z - a.z;
      const m = Math.round(Math.hypot(dx, dz));
      const ang = Math.atan2(dx, -dz); // 0 = north (−z), clockwise
      const dir = DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
      lines.push(RT.pileHint(m, dir));
    }
    const key = lines.join('\n');
    if (key !== R.boxKey) {
      R.boxKey = key;
      box.textContent = key;
    }
  }

  function writeTarget() {
    const t = getTarget(ctx, 0);
    const e = t ? actors.enemies.find((x) => x.actor === t) : null;
    if (!e || !e.fighter.alive) {
      hud.target.clear();
      return;
    }
    const gate = gateOfEnemy(e);
    const d = dangerOf(gate, state.level);
    hud.target.set({ name: nameOf(e), color: d.color, sub: `célszint ${d.target} · ${RT.danger[d.key]}` });
  }

  // ------------------------------------------------------------------------------------------- W-34d: the talents
  /** The talent actions (the W-34e tree UI and the console `__talents` call these): re-bind + save on a change. */
  const talents = {
    info: () => ({ ...pointsOf(state), owned: state.talents.slice(), respecs: { ...state.talentRespecs }, pending: hf.mods ? hf.mods.pending.map((x) => `${x.key}:${x.w}`) : [] }),
    can: (id) => canBuy(state, id),
    status: (id) => nodeStatus(id),
    buy(id) {
      const r = buyTalent(state, id);
      if (r.ok) changed();
      return r;
    },
    undo(id) {
      const r = undoTalent(state, id);
      if (r.ok) changed();
      return r;
    },
    forget(branch) {
      const r = forgetBranch(state, branch);
      if (r.ok) changed();
      return r;
    },
    respec(site = 'tm2') {
      const r = fullRespec(state, site);
      if (r.ok) changed();
      return r;
    },
    /** QA: the Rider's outcome as the bus events give it ('riderRetreat' | 'riderDefeat'). */
    rider: (kind) => riderDone(kind),
  };
  function changed() {
    applyHero(false);
    bindInv(false);
    save();
    ctx.bus.emit('progression:talents', { owned: state.talents.length, free: pointsOf(state).free });
  }
  Object.assign(prog, { talents });
  if (typeof window !== 'undefined') window.__talents = talents;

  // first bind
  applyHero(true);
  refillKnives();
  bindInv(false); // W-34b (the charges as saved)
  bindArtLevels(); // W-34g
  syncPile();
  if (loaded.from === 'new') save();
  if (P.get('tree') === '1') setTimeout(() => api.openTree(), 0); // W-34e (QA / test)

  const api = {
    state,
    store,
    loaded,
    prog,
    get menu() {
      return getMenu();
    },
    hooks,
    stats,
    R,
    entities: ents,
    get lantern() {
      return LANTERNS[currentFire()] || null;
    },
    currentFire,
    carried,
    fires,
    onFaint,
    recover,
    nearPile,
    pileWorld,
    applyHero,
    bindInv,
    gateOfEnemy,
    checkGates, // (W-73: QA — one look now)
    nameOf,
    /** Opens the rest menu at the lantern (after the rest itself). */
    openMenu() {
      beginTalentSession(state); // W-34d: the points bought from now until the menu closes can be undone for free
      R.talentSession = true;
      getMenu().open({ fire: currentFire() || FIRST_LANTERN });
    },
    /** W-34e: the rest menu opened on its "Tehetségek" page (the tree). Returns the tree view (or null). */
    openTree() {
      if (!getMenu().isOpen) this.openMenu();
      const m = getMenu();
      const i = m.rows.findIndex((r) => r.label === TUT.row);
      if (i < 0) return null;
      m.nav(i - m.cursor);
      m.ok();
      return m.talentTree;
    },
    talents,
    /** A story gate crossed (the area: K1 when the mill's two men lie dead): the banner and the save. */
    crossGate(id) {
      const c = crossGate(state, id);
      if (c.first) {
        stats.crossed++;
        advanceGate(state); // (W-73: the current gate moves on — the road's own `advance` finds it done)
        hud.banner(crossBanner([{ code: GATE_BY_ID[id]?.code || id, xp: c.xp, smith: c.smith }]), true, 'big'); // (W-60: crossSmith)
        save();
      }
      return c;
    },
    /** Every step: the menu, the pile prompt (returns true when it consumed the interact), the plate, the box. */
    step(frame, intent) {
      R.frame = frame;
      state.stats.playSeconds += 1 / 60;
      if (menu?.isOpen) {
        menu.step(intent, frame);
        return true;
      }
      if (R.talentSession) {
        endTalentSession(state);
        R.talentSession = false;
      }
      if (frame % 30 === 7) checkArtSources(); // (W-21d)
      if (frame % 30 === 19 && frame >= 180) checkGates(); // (W-73: after the load caption)
      if (frame % 6 === 0) {
        writeTarget();
        writeBox();
      }
      if (intent?.cmd.itemNext) cycleBelt(); // W-34h: the belt (flask → the dishes)
      if (nearPile()) {
        text.show('hint', `E / Y: ${RT.pilePrompt(state.world.drop.xp)}`);
        R.pileHint = true;
        if (intent?.cmd.interact) {
          recover();
          text.hide('hint');
          R.pileHint = false;
        }
        return true;
      }
      if (R.pileHint) {
        text.hide('hint');
        R.pileHint = false;
      }
      // W-34h: the gather points (E / Y within 1.6 m)
      if (herbs.step(frame, intent)) return true;
      // W-64 leftover: Tab / the pad's View held opens the equipment page during play, as in the Barrow-downs
      // (src/progression/progression.js); the same key / View hold closes it (rest-menu.js)
      if (intent?.cmd.equipment && hf.alive && hf.act.kind === 'idle' && !hf.controlLock) {
        getMenu().open({ fire: null, page: 'equip' });
        R.equipOpens = (R.equipOpens | 0) + 1;
        return true;
      }
      return false;
    },
    herbs,
    belt: { cycle: cycleBelt, list: beltList, get idx() {
      return belt.idx;
    } },
    render() {
      ents.render(performance.now() / 1000);
    },
    dispose() {
      offPhase();
      offBoss();
      offRider();
      offThrow();
      offRefused();
      offStealth();
      offItemRefused();
      herbs.dispose();
      menu?.dispose();
      box.remove();
    },
  };
  return api;
}
