// The live progression of a page (TERV 5.5, 3.6, 8.5; D-13, D-14, D-40, D-43): binds the save state
// (src/progression/state.js, src/core/save.js) to the hero, the enemies and the fires, and runs resting, death, the
// glowing pile, respawn, the quick items (flask / athelas) and the rest menu (src/ui/rest-menu.js).
//
//   const prog = await createProgression(ctx, { actors, text, fires: [{ id: 'fire-1', x, z }], slot: 1 });
//   prog.step(frame)   in the scene's step (STEP_ORDER.ai, after combat): prompts, interaction, menus, death, regen
//   prog.render(alpha) fire flames, the pile
//   prog.track(enemy, type)   an enemy of the area's population (respawned on rest / death, D-43)
//
// Rules:
//   rest      E / Y near a fire: (an unlit one is lit first — Tűz-2 by the hero, Tűz-3 only after the banishing) →
//             HP, stamina and the flask full, every non-boss enemy that is not a one-time elite respawns (D-13, D-43),
//             the last fire is this one, the first-visit gifts (Tűz-1: 2 honey bread), the save, the rest menu.
//   death     the xp goes into the pile at the death point (the last safe ground point after a pit death); an older
//             pile not recovered is lost; "Mesélő" keeps the xp (D-40); treasure never drops. The save is written at
//             once; "Újra" is offered after ≤ 1 s → the hero stands at the last fire, the flask is full, the enemies
//             respawn (as at a rest).
//   pile      E / Y within 1.6 m: the xp comes back (once).
//   loot      (W-19b, K-24) a killed enemy's xp is credited at once; its drops (data/drops.js, a seeded roll per kill)
//             lie at the remains with the K-20 glint; E / Y within 1.6 m picks one up ("Felvetted: …", saved at
//             once); gone after 120 s, on a rest or "Újra"; at most 8 on the ground (the oldest goes).
//   saving    on rest, death, pile recovery, level up, upgrade, equipment change (rotating `-bak`) and every 60 s
//             (playing time, no rotation). Bench / QA pages: core/save.js keeps them off the real keys (R9).
//   W-17c     the equipment ↔ combat wiring (NOTES-W17b open question 1): the live torch fuel (`world.torchFuel`), the
//             tinderbox charges (`items.tinder`) and the brittle weapons' wear (`wear`, optional) are the fighter's
//             while playing and are written back on every save; a fire (rest, "Újra") refuels the torch and refills
//             the tinderbox; the two-handed grip (`combat:grip`) is saved in `equip.twoHand` and handed back to the
//             fighter (setTwoHandGrip: the shield / torch of the left slot is stowed, not dropped — it returns when
//             the grip ends); the left weapon's own upgrade (the dual dagger); a broken weapon leaves the save.
//             Every field is the 8.5 / W-19 one or optional (additive: an older save loads unchanged).
//   W-34c     a Shire campaign record (campaign 'shire') faints by TERV-2b 1.2 (src/progression/death.js: 75 % of the
//             unspent xp stays, 25 % in the pile) and earns its kills' xp with the gate's perseverance bonus and the
//             first-defeat lore; a Barrow-downs record keeps the TERV 5.5 rule above unchanged. (The Shire area's
//             gates / lanterns / camp arrive with W-37 / W-40; the prototype runs them now: proto/shire/roguelite.js.)
import { endAction, equip } from '../combat/actions.js';
import { gripAllowed, offHandKind } from '../combat/weapons.js';
import { SPELLS } from '../data/spells.js';
import { createSaveStore, saveOptionsFor } from '../core/save.js';
import { ATHELAS, HONEY_BREAD, ITEMS, QUICK_ITEMS, TORCH } from '../data/items.js';
import { kitGuaranteedDrop } from '../data/kits.js';
import { DIFFICULTY, HOBBIT, RANGER } from '../data/player.js';
import { DEATH, FIRE_USE, FIRES, REST_OFFSET, spellSlotsAt, WAIT } from '../data/progression.js';
import { WEAPONS } from '../data/weapons.js';
import { createGlints } from '../render/glint.js';
import { createRestMenu } from '../ui/rest-menu.js';
import { faint, gainXpRL } from './death.js';
import { createEntities } from './entities.js';
import { createLoot } from './loot.js';
import * as S from './state.js';
import { applyTalents, talentMods } from './talents.js';
import { equipRing, swapRings } from './equipment.js';
import { bindArts } from './arts.js';
import { bindBelt, flaskBonusOf, restCooking } from './cooking.js';
import { bindStealth } from './stealth.js';
import { BELT_ITEMS } from '../data/recipes.js'; // (W-59: the dishes + the drinks)

const HERO_DEFS = { ranger: RANGER, hobbit: HOBBIT };
const STATS_SAVE_FRAMES = 3600;
/** Quick items the item button can use now (a frames.js `items` row each; the honey bread has none yet). */
const USABLE = new Set(['flask', 'athelas', ...BELT_ITEMS]); // (W-34h: + the campfire dishes, frames.js items rows)

/** Map metres (save) ↔ three.js: x = X, y = −Z, h = Y. */
export const toMap = (X, Y, Z) => ({ x: X, y: -Z, h: Y });
export const toWorld = (p) => ({ X: p.x, Y: p.h, Z: -p.y });

export async function createProgression(ctx, o) {
  const { actors, text = null, area = 'barrow-downs', slot = 1, fresh = {} } = o;
  const store = o.store || createSaveStore(saveOptionsFor(ctx));
  const loaded = store.load(slot, { kind: 'ranger', area, ...fresh });
  const state = loaded.state;
  if (o.prepare) o.prepare(state, loaded);
  const spots = o.fires || [];
  const ents = createEntities(ctx, spots);
  // the loot glints: in the scene from the start (instanceCount 0) so the warm-up compiles their program (TERV 8.4)
  const glints = createGlints({ capacity: 16 });
  ctx.scene?.add(glints.mesh);
  const loot = createLoot(ctx, { glints, viewer: () => actors.hero?.root?.position || actors.hero?.actor || null });
  const hero = actors.hero;
  const f = hero.fighter;
  const population = [];
  const regen = { perFrame: 0, frames: 0 };
  const fade = { el: null, until: -1, at: -1, fn: null };
  const lastSafe = { X: hero.actor.x, Y: hero.actor.y, Z: hero.actor.z, ok: false };
  const stats = { rests: 0, deaths: 0, recovered: 0, resets: 0, saves: 0, lastPrompt: '' };
  let frameNow = 0;
  let deathAt = -1;
  let lastStatsSave = 0;
  let pending = Promise.resolve();
  let menu = null;

  // the black fade (travel 3 s, respawn): a DOM layer, opacity by CSS transition (no shader)
  const doc = o.doc || document;
  fade.el = doc.createElement('div');
  fade.el.id = 'prog-fade';
  fade.el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:30;transition:opacity .5s linear';
  doc.body.appendChild(fade.el);

  /**
   * W-17c: the live state the fighter owns while playing → the save object: the torch fuel, the tinderbox charges,
   * the wear of the brittle weapons. (Only once the fighter has been bound: a fresh fighter has nothing of it yet.)
   */
  const syncFromHero = () => {
    if (!f.progBound) return;
    if (typeof f.torchFuel === 'number') state.world.torchFuel = Math.round(f.torchFuel * 100) / 100;
    if (typeof f.tinder === 'number' && state.equip.belt.includes('tinderbox')) state.items.tinder = f.tinder;
    const worn = Object.keys(f.wear || {}).filter((id) => f.wear[id] > 0);
    if (worn.length || state.wear) {
      state.wear = state.wear || {};
      for (const id of worn) state.wear[id] = f.wear[id];
    }
  };
  /** W-17c: a fire refuels the torch and refills the tinderbox (TERV 4.4 "3 töltet, tűznél feltöltődik"). */
  const refuel = () => {
    state.world.torchFuel = TORCH.fuelS;
    // (W-34d GY-14: +1 tinderbox charge — a Shire record's talents; 0 for every other record)
    if (state.equip.belt.includes('tinderbox')) state.items.tinder = ITEMS.tinderbox.charges + talentMods(state).tinder;
    f.torchFuel = state.world.torchFuel;
    f.tinder = state.equip.belt.includes('tinderbox') ? state.items.tinder : 0;
    f.torchOutUntil = -1;
  };
  const save = (rotate = true) => {
    syncFromHero();
    state.stats.playSeconds = Math.round(state.stats.playSeconds);
    const ok = store.save(state, { rotate });
    if (ok) stats.saves++;
    ctx.bus.emit('save:written', { slot: state.slot, rotate, ok });
    return ok;
  };
  const toast = (msg, frames = 180) => text?.show('toast', msg, { frames });
  /** Puts the hero at a point (a fire's rest point) with the camera snapped behind him (rig.follow snaps the yaw). */
  const placeHero = (p) => {
    hero.respawn(p);
    ctx.cameraRig?.follow?.(hero.subject);
  };

  // ------------------------------------------------------------------------------------------- hero binding
  /** Applies the state to the hero's fighter (attributes, HP, stamina, equipment, flask) and its props. */
  function applyToHero({ full = false } = {}) {
    syncFromHero(); // (W-17c: the live fuel / tinder / wear are kept across a re-bind)
    const d = S.derive(state);
    const base = HERO_DEFS[state.hero.kind] || RANGER;
    const right = WEAPONS[d.right] ? d.right : null;
    // W-17c: the left SLOT's weapon even in the two-handed grip (stowed by the fighter, back when the grip ends)
    const held = S.heldHands(state);
    const left = WEAPONS[held.left] ? held.left : null;
    f.def = Object.freeze({
      ...base,
      hp: d.hpMax,
      stamina: d.staminaMax,
      capacity: d.capacity,
      armourWeight: d.armourWeight,
      armourAbsorb: d.armourAbsorb,
      spare: Object.freeze(d.spare),
      attrs: Object.freeze({ ...state.attrs }),
      flask: Object.freeze({ charges: d.flask.charges, heal: d.flask.heal }),
    });
    f.attrs = { ...state.attrs };
    const hpFrac = f.hpMax > 0 ? f.hp / f.hpMax : 1;
    f.hpMax = d.hpMax;
    f.hp = full ? d.hpMax : Math.min(d.hpMax, Math.max(1, Math.round(hpFrac * d.hpMax)));
    f.stamina.max = d.staminaMax;
    f.stamina.value = full ? d.staminaMax : Math.min(f.stamina.value, d.staminaMax);
    // the saved grip first: equip → applyGrip stows the left weapon when it is on (W-17b setTwoHandGrip semantics)
    f.gripTwo = !!held.twoHand && gripAllowed(WEAPONS[right]);
    equip(f, right, left);
    if (f.main) f.main = S.upgradedWeapon(f.main, d.upgrade);
    f.upgrade = d.upgrade;
    // W-17c: the left weapon's own upgrade (the dual dagger; a torch / shield has none → 0)
    const offUp = left ? state.upgrades[left] ?? 0 : 0;
    if (f.off) f.off = S.upgradedWeapon(f.off, offUp);
    if (f.offStowed) f.offStowed = S.upgradedWeapon(f.offStowed, offUp);
    f.offUpgrade = offUp;
    // W-17c (K-23): the torch fuel, the tinderbox and the wear — from the save on a full bind, else the fighter keeps
    // its live values
    if (full || !f.progBound) {
      f.torchFuel = typeof state.world.torchFuel === 'number' ? state.world.torchFuel : TORCH.fuelS;
      f.tinder = state.equip.belt.includes('tinderbox') ? Math.max(0, state.items.tinder ?? 0) : 0;
      f.wear = { ...(state.wear || {}) };
      f.torchOutUntil = -1;
    }
    f.progBound = true;
    f.poiseMax = f.poise = f.loadClass.poise;
    f.difficulty = DIFFICULTY[state.difficulty] || DIFFICULTY.normal;
    hero.flaskMax = d.flask.charges;
    if (full) f.flask = d.flask.charges;
    else f.flask = Math.min(f.flask, d.flask.charges);
    f.torchState = d.torch; // K-23: W-17b renders the belt torch from this
    // W-17d (TERV 5.6): the spells — an owned staff teaches its three; the slots set at a fire (as many as Bölcsesség
    // allows), the selected one kept if it is still there; the song's uses back at a fire (a full bind: rest, "Újra",
    // the load at the last fire — so no save field is needed)
    S.learnStaffSpells(state);
    f.spellSlots = state.equip.spells.slice(0, spellSlotsAt(state.attrs.wis));
    if (!(f.spellIdx >= 0) || !f.spellSlots[f.spellIdx]) f.spellIdx = Math.max(0, f.spellSlots.findIndex(Boolean));
    if (full || !f.spellUses) {
      f.spellUses = {};
      for (const id of Object.keys(SPELLS)) if (SPELLS[id].uses != null) f.spellUses[id] = SPELLS[id].uses;
    }
    // W-34d: the talents (a Shire record; the modifier registry `f.mods`, the status resistances, the poise, the
    // effective Wisdom; TU-15's second chance ready again on a full bind) — a no-op without talents
    applyTalents(f, state, { refill: full });
    if (state.campaign === 'shire') {
      bindArts(f, state); // W-34g: the arts' levels (combat.artLevels)
      // W-34h: the stealth slot, the smoking tow in the throw slot, the recipe levels; the dried athelas's +1 charge
      bindStealth(f, state);
      bindBelt(f, state);
      const fb = flaskBonusOf(state);
      if (fb) {
        hero.flaskMax = d.flask.charges + fb;
        if (full) f.flask = hero.flaskMax;
      }
    }
    pending = pending.then(() => hero.setWeapons(right, left)).catch((e) => console.warn('progression: weapons', e));
    return d;
  }

  // quick items (the item button uses the selected one; d-pad down / wheel cycles)
  const quickId = () => state.equip.quick[state.equip.quickIdx] || 'flask';
  f.itemChoice = () => {
    const id = quickId();
    // only items with an animation row (frames.js items: flask, athelas); the honey bread waits for its row
    return USABLE.has(id) ? id : 'flask';
  };
  f.itemCount = (id) => S.itemCount(state, id);
  // W-34g: an invocation's material (the watch fire's tow) — taken from the save's items
  f.spendItem = (id, n = 1) => {
    if (id === 'flask' || !(id in state.items)) return false;
    state.items[id] = Math.max(0, (state.items[id] ?? 0) - n);
    return true;
  };
  f.onItemEffect = (name, frame) => {
    if (name === 'athelas' && state.items.athelas > 0) {
      state.items.athelas--;
      // kósza-tudás (TERV 5.4); W-34d GY-02: +10 % with the talent
      const lore = (state.hero.kind === 'ranger' ? ATHELAS.rangerLore : 1) * (1 + talentMods(state).athelasLeafPct / 100);
      const now = ATHELAS.now * lore * f.hpMax;
      f.hp = Math.min(f.hpMax, f.hp + now);
      regen.frames = ATHELAS.overFrames;
      regen.perFrame = (ATHELAS.over * lore * f.hpMax) / ATHELAS.overFrames;
      // cold, sleep, fear → 0 (the meters arrive with W-22 / W-24: they listen to this event)
      for (const k of ['cold', 'sleep', 'fear']) if (typeof f[k] === 'number') f[k] = 0;
      ctx.bus.emit('combat:cleanse', { frame, id: f.id, player: f.player, item: name });
      ctx.bus.emit('combat:heal', { frame, id: f.id, player: f.player, item: name, amount: now, charges: state.items.athelas });
      save(false);
    }
  };
  function cycleQuick(dir) {
    const q = state.equip.quick;
    for (let i = 1; i <= q.length; i++) {
      const k = (state.equip.quickIdx + dir * i + q.length * 4) % q.length;
      if (q[k] && USABLE.has(q[k])) {
        state.equip.quickIdx = k;
        ctx.bus.emit('progression:quick', { item: q[k] });
        return q[k];
      }
    }
    return quickId();
  }

  // ------------------------------------------------------------------------------------------- fires
  const fireSpot = (id) => ents.fires.get(id) || null;
  /** Where the hero stands at a fire: REST_OFFSET m from it, facing it (toward the arena centre side). */
  function restPoint(id) {
    const e = fireSpot(id);
    if (!e) return null;
    const dx = -e.x;
    const dz = -e.z;
    const l = Math.hypot(dx, dz) || 1;
    const x = e.x + (dx / l) * REST_OFFSET;
    const z = e.z + (dz / l) * REST_OFFSET;
    // W-04 yaw: 0 faces +z → face the fire
    return { x, z, yaw: Math.atan2(e.x - x, e.z - z) };
  }
  function syncFires() {
    for (const e of ents.fires.values()) {
      const lit = state.world.litFires.includes(e.id) || (FIRES[e.id].lights === 'start' && S.lightFire(state, e.id));
      e.setLit(lit);
    }
  }

  /**
   * Keeps every compiled program alive (three's program cache releases one when no material uses it any more): the
   * programs of the warm-up stay, so enemies despawned and spawned again (rest, respawn) find theirs in the cache.
   */
  const pinned = new WeakSet();
  function pinPrograms() {
    const list = ctx.renderer?.info?.programs;
    if (!list) return 0;
    let n = 0;
    for (const p of list) {
      if (pinned.has(p)) continue;
      pinned.add(p);
      p.usedTimes++;
      n++;
    }
    return n;
  }

  /** The population reset (D-13, D-43): every tracked non-boss enemy not dead forever is despawned and spawned anew. */
  function resetEnemies() {
    stats.resets++;
    const jobs = population.filter((p) => !p.boss && !state.world.deadForever.includes(p.uid));
    pending = pending.then(async () => {
      const olds = actors.enemies.filter((e) => jobs.some((p) => p.uid === e.id));
      const fresh = [];
      for (const p of jobs) {
        const e = await actors.spawnEnemy(p.type, { ...p.opts, id: p.uid });
        e.progType = p.type;
        fresh.push(e);
      }
      // three deletes a program when its last material is disposed: the old enemies' disposal would drop the
      // programs the new ones need, and their first view would compile them again mid-play (TERV 8.4 firstuse)
      pinPrograms();
      for (const e of olds) actors.despawn(e);
      // the one-time elites / bosses killed for good stay away (a reload may have brought them)
      for (const e of actors.enemies.slice()) if (state.world.deadForever.includes(e.id) && !e.fighter.alive) actors.despawn(e);
      ctx.bus.emit('progression:enemiesReset', { n: jobs.length });
    });
    return pending;
  }

  function restoreHero() {
    refuel(); // W-17c: the fire refuels the torch, refills the tinderbox
    applyToHero({ full: true });
    f.flask = hero.flaskMax;
    regen.frames = 0;
  }

  /** Rests at a fire (lights it first when needed). Returns false when it cannot be used now. */
  function rest(id, { openMenu = true } = {}) {
    const e = fireSpot(id);
    if (!e || !f.alive) return false;
    if (!state.world.litFires.includes(id)) {
      if (!S.lightFire(state, id)) {
        toast('A tűz nem gyújtható meg — még nem.');
        return false;
      }
      toast(FIRES[id].lights === 'hero' ? 'Meggyújtottad a tüzet.' : 'A tűz lángra kapott.');
    }
    const r = S.restAt(state, id);
    if (state.campaign === 'shire') {
      restCooking(state); // W-34h: the cooks back, the gather points regrow, the dried athelas's charge off
      ctx.combat?.stealth?.reset(f);
      ctx.combat?.dishes?.clear(f);
    }
    e.setLit(true);
    endAction(f, frameNow);
    restoreHero();
    resetEnemies();
    loot.clear();
    stats.rests++;
    if (r.firstVisit?.honeyBread) toast(`Az asztalon ${r.firstVisit.honeyBread} mézes kenyér vár. A kulacs megtelt.`, 300);
    save();
    ctx.bus.emit('progression:rest', { fire: id, frame: frameNow });
    if (openMenu) menu.open({ fire: id });
    return true;
  }

  /** Travel between lit fires (TERV 3.3): a 3 s fade, the hero stands at the other fire, a rest there. */
  function travel(id) {
    if (!state.world.litFires.includes(id) || !fireSpot(id)) return false;
    menu.close();
    f.controlLock = true;
    const half = Math.round((FIRE_USE.travelFadeS * 60) / 2);
    fade.el.style.transitionDuration = `${FIRE_USE.travelFadeS / 2}s`;
    fade.el.style.opacity = '1';
    fade.at = frameNow + half;
    fade.until = frameNow + 2 * half;
    fade.fn = () => {
      placeHero(restPoint(id));
      rest(id, { openMenu: false });
      fade.el.style.opacity = '0';
    };
    ctx.bus.emit('progression:travel', { to: id, frame: frameNow });
    return true;
  }

  // ------------------------------------------------------------------------------------------- death and the pile
  function pileWorld() {
    const d = state.world.drop;
    return d && d.area === state.world.area ? toWorld(d) : null;
  }
  const syncPile = () => ents.pile.place(pileWorld());

  function onHeroDeath(frame) {
    deathAt = frame;
    const a = hero.actor;
    const phys = ctx.phys;
    const g = phys ? phys.groundHeight(a.x, a.y + 0.5, a.z) : a.y;
    const pit = !Number.isFinite(g) || (lastSafe.ok && lastSafe.Y - a.y > DEATH.pitDrop);
    const at = pit && lastSafe.ok ? toMap(lastSafe.X, lastSafe.Y, lastSafe.Z) : toMap(a.x, Number.isFinite(g) ? g : a.y, a.z);
    const shire = state.campaign === 'shire'; // W-34c
    const r0 = shire ? faint(state, { ...at, area: state.world.area }) : null;
    const r = r0 ? { dropped: r0.piled, lost: r0.lost, banked: r0.banked } : S.onDeath(state, { ...at, area: state.world.area });
    stats.deaths++;
    syncPile();
    save();
    menu.close();
    ctx.bus.emit('progression:death', { frame, dropped: r.dropped, lost: r.lost, pit });
  }

  function retry() {
    if (deathAt < 0 || frameNow - deathAt < DEATH.retryAfter) return false;
    deathAt = -1;
    text?.hide('hint');
    const id = state.world.lastFire;
    placeHero((id && restPoint(id)) || null);
    restoreHero();
    resetEnemies();
    loot.clear();
    syncPile();
    fade.el.style.transitionDuration = '0.5s';
    fade.el.style.opacity = '0';
    ctx.bus.emit('progression:respawn', { frame: frameNow, fire: id });
    return true;
  }

  function recover() {
    const xp = S.recoverDrop(state);
    if (!xp) return 0;
    stats.recovered++;
    syncPile();
    save();
    toast(`Visszaszerezted: ${xp} tapasztalat.`);
    ctx.bus.emit('progression:recover', { xp, frame: frameNow });
    return xp;
  }

  /** Picks up a ground item (K-24): into the inventory / onto the kincs counter / into `owned`; saved at once. */
  function pickUp(uid) {
    const it = loot.items.find((x) => x.uid === uid);
    if (!it) return false;
    const r = S.giveLoot(state, it);
    loot.take(it);
    if (!r.ok) {
      ctx.bus.emit('progression:loot', { id: it.id, n: it.n, ok: false, reason: r.reason, frame: frameNow });
      return false;
    }
    if (r.kind === 'weapon' || r.kind === 'armour') applyToHero(); // the load counts it only when worn; keeps in step
    save();
    toast(`Felvetted: ${r.hu}`);
    ctx.bus.emit('progression:loot', { id: it.id, n: it.n, ok: true, kind: r.kind, frame: frameNow });
    return true;
  }

  // W-17c: the two-handed grip is part of the equipment (saved, no -bak rotation: it toggles often in a fight)
  const offGrip = ctx.bus.on('combat:grip', (e) => {
    if (e.id !== f.id) return;
    state.equip.twoHand = !!e.gripTwo;
    S.syncTorch(state);
    save(false);
  });
  // W-17c: a tinderbox charge used; a weapon broke for good (the brittle sword) → out of the save, the next right slot
  const offRelight = ctx.bus.on('combat:relight', (e) => {
    if (e.id === f.id) save(false);
  });
  const offBreak = ctx.bus.on('combat:weaponBreak', (e) => {
    if (e.id !== f.id) return;
    delete f.wear[e.weapon];
    S.breakWeapon(state, e.weapon);
    applyToHero();
    save();
    toast('A kard darabokra tört.');
    ctx.bus.emit('progression:weaponBroken', { id: e.weapon, frame: frameNow });
  });
  // the deaths of the combat
  const offPhase = ctx.bus.on('combat:phase', (e) => {
    if (e.phase !== 'death') return;
    if (e.id === f.id) {
      onHeroDeath(e.frame);
      return;
    }
    if (e.team !== 'enemy') return;
    const en = actors.enemies.find((x) => x.fighter.id === e.id);
    if (!en) return;
    // W-22: what a wight summons (its crawling hands #6; the shades #7 have 0 xp anyway) gives no xp and no drops
    if (en.summoned) return;
    const type = en.progType || en.def.id;
    const xp = state.campaign === 'shire' ? gainXpRL(state, type, en.def).xp : S.gainXp(state, type, en.def); // W-34c
    if (en.def.boss || en.def.elite?.once) S.markDeadForever(state, en.id);
    ctx.bus.emit('progression:xp', { xp, total: state.xp, type, id: en.id });
    // K-24: the drops of the remains (a private seeded roll: the game rng and the replays are untouched)
    const drops = S.rollDrops(state, type, en.id, loot.onGround());
    // W-kis-javitasok: the guaranteed drop of this enemy for the chosen kit (the kósza starts with the round shield of
    // E-01, so it gets the rusty ancient sword), until the hero owns it; same rule as the TERV 3.7 area drops (population.js)
    const kitDrop = kitGuaranteedDrop(state.hero?.kit, en.id);
    if (kitDrop && !state.owned.includes(kitDrop) && !loot.onGround()[kitDrop] && !drops.some((d) => d.id === kitDrop)) {
      drops.push({ id: kitDrop, n: 1, kind: S.lootKind(kitDrop), tier: 'rare' });
    }
    if (drops.length) loot.schedule(drops, en.actor, e.frame);
  });

  // ------------------------------------------------------------------------------------------- interaction
  /** The nearest thing the hero can use now: { kind: 'fire' | 'pile', id, label } or null. */
  function nearby() {
    if (!f.alive) return null;
    const a = hero.actor;
    const pw = pileWorld();
    if (pw && Math.hypot(pw.X - a.x, pw.Z - a.z) <= DEATH.pickup && Math.abs(pw.Y - a.y) < 1.5) return { kind: 'pile', id: 'pile', label: `Tapasztalat visszaszerzése (${state.world.drop.xp})` };
    const it = loot.nearest(a.x, a.y, a.z);
    if (it) return { kind: 'loot', id: it.uid, label: `Felvenni: ${S.lootLabel(it)}` };
    let best = null;
    let bd = FIRE_USE.radius;
    for (const e of ents.fires.values()) {
      const d = Math.hypot(e.x - a.x, e.z - a.z);
      if (d <= bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return null;
    const lit = state.world.litFires.includes(best.id);
    if (!lit && !S.canLight(state, best.id)) return { kind: 'fire', id: best.id, label: `${FIRES[best.id].hu} — kialudt`, disabled: true };
    return { kind: 'fire', id: best.id, label: lit ? `Pihenés — ${FIRES[best.id].hu}` : `Tűzgyújtás — ${FIRES[best.id].hu}` };
  }

  function use(n) {
    if (!n || n.disabled) return false;
    if (n.kind === 'pile') return recover() > 0;
    if (n.kind === 'loot') return pickUp(n.id);
    return rest(n.id);
  }

  // ------------------------------------------------------------------------------------------- the API
  const api = {
    state,
    store,
    loaded,
    entities: ents,
    loot,
    glints,
    pickUp,
    population,
    stats,
    get menu() {
      return menu;
    },
    get pending() {
      return pending;
    },
    get deathAt() {
      return deathAt;
    },
    derive: () => S.derive(state),
    save,
    applyToHero,
    rest,
    travel,
    retry,
    recover,
    resetEnemies,
    nearby,
    cycleQuick,
    restPoint,
    /** An enemy of the population (respawned on rest / death unless a boss or a one-time elite killed, D-43). */
    track(e, type, opts) {
      const uid = e.id;
      population.push({ uid, type, opts: { x: opts.x, z: opts.z, yaw: opts.yaw ?? 0, mode: opts.mode }, boss: !!e.def.boss, once: !!e.def.elite?.once });
      e.progType = type;
      if (state.world.deadForever.includes(uid)) {
        actors.despawn(e);
      }
    },
    // --- menu actions (src/ui/rest-menu.js, src/ui/inventory-ui.js; every one saves)
    levelUp(raise) {
      const r = S.levelUp(state, raise);
      if (r.ok) {
        applyToHero({ full: true });
        save();
        ctx.bus.emit('progression:levelUp', { level: state.level, cost: r.cost });
      }
      return r;
    },
    upgrade(id) {
      const where = { whetstone: state.equip.belt.includes('whetstone'), smithy: false };
      const r = S.upgradeWeapon(state, id, where);
      if (r.ok) {
        applyToHero();
        save();
        ctx.bus.emit('progression:upgrade', { id, level: r.level });
      }
      return r;
    },
    upgradeInfo(id) {
      return S.upgradeInfo(state, id, { whetstone: state.equip.belt.includes('whetstone'), smithy: false });
    },
    equipSlot(hand, i, id) {
      const r = S.equipSlot(state, hand, i, id);
      if (r.ok) {
        applyToHero();
        save();
      }
      return r;
    },
    selectHand(hand, i) {
      const r = S.selectHand(state, hand, i);
      if (r.ok) {
        applyToHero();
        save();
      }
      return r;
    },
    equipArmour(slot, id) {
      const r = S.equipArmour(state, slot, id);
      if (r.ok) {
        applyToHero();
        save();
      }
      return r;
    },
    // W-55: the ring slots (a Shire record; src/progression/equipment.js)
    equipRing(i, id) {
      const r = equipRing(state, i, id);
      if (r.ok) {
        applyToHero();
        save();
      }
      return r;
    },
    swapRings() {
      const r = swapRings(state);
      if (r.ok) save();
      return r;
    },
    equipQuick(i, id) {
      const r = S.equipQuick(state, i, id);
      if (r.ok) save();
      return r;
    },
    equipSpell(i, id) {
      const r = S.equipSpell(state, i, id);
      if (r.ok) {
        applyToHero(); // (W-17d: the fighter's slots follow at once)
        save();
      }
      return r;
    },
    /** W-17d (TERV 5.6): a spell given by an item or an event (the song: W-20 / W-22 place it). Returns true if new. */
    learnSpell(id) {
      const ok = S.learnSpell(state, id);
      if (ok) {
        applyToHero();
        save();
        ctx.bus.emit('progression:spellLearnt', { id, frame: frameNow });
      }
      return ok;
    },
    /** "Várakozás" (TERV 3.8, 3.6): { ok, reason } — night → dawn only after the banishing; Tűz-2 after the trap. */
    waitInfo(fireId) {
      const w = WAIT.dawn;
      const need = FIRES[fireId]?.waitAfter;
      if (need && !state.world.flags[need]) return { ok: false, reason: 'A csapda után lehet itt várakozni.' };
      const t = ctx.time || api.time;
      const now = t ? t.state : state.world.time;
      if (now !== w.from) return { ok: false, reason: 'Csak éjjel lehet hajnalig várni.' };
      if (!state.world.flags[w.needs]) return { ok: false, reason: 'Az éjszaka a halom elűzéséig nem ér véget.' };
      return { ok: true, reason: null };
    },
    wait(fireId) {
      const w = api.waitInfo(fireId);
      if (!w.ok) return w;
      const t = ctx.time || api.time;
      if (t?.waitForDawn) t.waitForDawn();
      state.world.time = 'dawn';
      save();
      ctx.bus.emit('progression:wait', { to: 'dawn' });
      return w;
    },
    time: o.time || null,
    quickItems: QUICK_ITEMS,
    // W-34h: the cooking / stealth pages rebind the hero after a change (src/ui/rest-cooking.js)
    mods: () => f.mods || null,
    afterCooking: () => applyToHero({ full: false }),

    step(frame) {
      frameNow = frame;
      if (!stats.pinned) stats.pinned = pinPrograms(); // the warm-up's programs (the first step runs after it)
      state.stats.playSeconds += 1 / 60;
      const it = ctx.input?.intent ? ctx.input.intent(0) : null;
      // fades (travel)
      if (fade.at >= 0 && frame >= fade.at) {
        const fn = fade.fn;
        fade.at = -1;
        fade.fn = null;
        fn?.();
      }
      loot.step(frame);
      if (fade.until >= 0 && frame >= fade.until) {
        fade.until = -1;
        if (!menu.isOpen) f.controlLock = false;
      }
      // the athelas / bread heal over time
      if (regen.frames > 0 && f.alive) {
        regen.frames--;
        f.hp = Math.min(f.hpMax, f.hp + regen.perFrame);
      }
      // the last safe ground point (the pit rule)
      if (f.alive && frame % DEATH.safeEvery === 0 && ctx.phys) {
        const a = hero.actor;
        const g = ctx.phys.groundHeight(a.x, a.y + 0.5, a.z);
        if (Number.isFinite(g) && Math.abs(g - a.y) < 0.25) {
          lastSafe.X = a.x;
          lastSafe.Y = a.y;
          lastSafe.Z = a.z;
          lastSafe.ok = true;
        }
      }
      if (menu.isOpen) {
        menu.step(it, frame);
      } else if (deathAt >= 0) {
        if (frame - deathAt === DEATH.retryAfter) text?.show('hint', 'Elestél — E / Y: Újra', { frames: 0 });
        if (frame - deathAt >= DEATH.retryAfter && it && (it.cmd.interact || it.cmd.jump)) retry();
      } else if (f.alive && fade.until < 0) {
        if (it?.cmd.itemNext) cycleQuick(1);
        // (W-17d: with a staff the wheel-up / d-pad-up switches the spell — combat/controller.js — not the item)
        if (it?.cmd.itemPrev && offHandKind(f) !== 'staff') cycleQuick(-1);
        const n = frame % 6 === 0 || it?.cmd.interact ? nearby() : null;
        if (frame % 6 === 0) {
          const label = n ? `E / Y: ${n.label}` : '';
          if (label !== stats.lastPrompt) {
            stats.lastPrompt = label;
            if (label) text?.show('hint', label, { frames: 0 });
            else text?.hide('hint');
          }
        }
        if (it?.cmd.interact && n && f.act.kind === 'idle') {
          stats.lastPrompt = '';
          text?.hide('hint');
          use(n);
        } else if (it?.cmd.equipment && f.act.kind === 'idle') {
          menu.open({ fire: null, page: 'equip' });
        }
      }
      if (frame - lastStatsSave >= STATS_SAVE_FRAMES) {
        lastStatsSave = frame;
        save(false);
      }
    },
    render() {
      const t = performance.now() / 1000;
      ents.render(t);
      loot.render(t);
    },
    dispose() {
      offPhase();
      offGrip();
      offRelight();
      offBreak();
      menu.dispose();
      glints.dispose();
      fade.el.remove();
    },
  };

  menu = createRestMenu({ doc, prog: api, ctx });
  // the first bind: a loaded game stands at its last fire (TERV 8.5: the position is not saved)
  syncFires();
  applyToHero({ full: true });
  syncPile();
  if (state.world.lastFire && fireSpot(state.world.lastFire)) {
    placeHero(restPoint(state.world.lastFire));
    applyToHero({ full: true });
  }
  hero.autoRespawn = false;
  await pending;
  ctx.progression = api;
  return api;
}
