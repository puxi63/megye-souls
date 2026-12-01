// W-34h (TERV-2b 3.6, 5.4): the campfire DISHES at the belt — what a cooked herb poultice, bitter draught, scent salve,
// mushroom stew, honey-cake slice or tarred torch head does when the item button uses it (frames.js `items.<dish>`:
// the effect frame calls world.itemEffect → the fighter's onItemEffect → dishes.use). Pure: no DOM, no three.
//
//   const d = createDishes(world)        combat.js makes one: world.dishes
//   d.use(f, item, frame)                the effect (the recipe row of data/recipes.js DISHES[item], at the fighter's
//                                        recipe level f.recipeLevels[id] + GY-12 / IJ-12, the duration × GY-08)
//   d.step(frame)                        the heal over time, the stamina factor, the ends (the max HP back)
//   d.clear(f)                           a rest / a faint: every dish effect off
//   d.rowOf(f, id)                       the recipe's effect row at the fighter's level (QA, the menu)
//
// Fighter fields: f.dish { heal: { perFrame, until }, stam: { pct, until }, cut: { hp, until }, meal: { pct, until } },
// f.scent { rider, beast, until } (src/actors/ai/rider.js, wolf.js read it), f.coldBlockUntil / f.fearBlockUntil
// (src/combat/status.js, src/actors/rider/fear.js: the meters do not build while it holds).
// Events: 'combat:dish' { frame, id, player, item, recipe, level }.
import { BELT_USES as DISHES, DRINKS, RECIPES } from '../data/recipes.js'; // (W-59: DISHES here = the dishes + the drinks)

const LEVELS = new Map(); // `${id}:${level}` → the merged effect row (frozen, made once)

/** The level of a recipe on a fighter (1…3): the save's levels (f.recipeLevels) and the talents (GY-12, IJ-12). */
export function recipeLevelOf(f, id) {
  let lv = (f && f.recipeLevels && f.recipeLevels[id]) || 1;
  const Mo = f && f.mods;
  if (Mo) {
    if (id === 'herbPoultice' && Mo.poulticeLevel) lv = Math.max(lv, Mo.poulticeLevel);
    if (id === 'herbTowArrow' && Mo.towArrow) lv = Math.max(lv, Mo.towArrow);
  }
  return Math.max(1, Math.min(3, lv));
}

/** The effect row of a recipe at a level (the lv rows merged over fx in order). */
export function recipeFx(id, level = 1) {
  const r = RECIPES[id] || DRINKS[id]; // (W-59: + the drinks — the best beer)
  if (!r || !r.fx) return null;
  const key = `${id}:${level}`;
  let o = LEVELS.get(key);
  if (!o) {
    o = { ...r.fx };
    if (r.lv) for (let i = 1; i < level; i++) if (r.lv[i]) Object.assign(o, r.lv[i]);
    o = Object.freeze(o);
    LEVELS.set(key, o);
  }
  return o;
}

export function createDishes(world) {
  const bus = world.bus;
  const stats = { used: 0, healFrames: 0 };
  const dishOf = (f) => f.dish || (f.dish = { heal: { perFrame: 0, until: -1 }, stam: { pct: 0, until: -1 }, cut: { hp: 0, until: -1 }, meal: { pct: 0, until: -1 } });
  const inCombat = (f, frame) => !!f.focus && frame - (f.focus.lastCombat ?? -1e9) < 480;

  const api = {
    stats,
    rowOf(f, id) {
      return recipeFx(id, recipeLevelOf(f, id));
    },
    /** The dish's effect now (the item's effect frame). True when it worked. */
    use(f, item, frame) {
      const id = DISHES[item];
      if (!id) return false;
      const level = recipeLevelOf(f, id);
      const fx = recipeFx(id, level);
      if (!fx) return false;
      const brew = 1 + (f.mods ? f.mods.brewPct : 0) / 100; // (GY-08: "minden főzet ideje +30 %")
      const d = dishOf(f);
      switch (fx.kind) {
        case 'heal': {
          const n = Math.round(fx.frames * brew);
          d.heal.perFrame = (f.hpMax * fx.pctPerS) / 100 / 60;
          d.heal.until = frame + n;
          if (fx.noCold) f.coldBlockUntil = frame + n;
          if (fx.noFear) f.fearBlockUntil = frame + n;
          break;
        }
        case 'stamina': {
          const n = Math.round(fx.frames * brew);
          d.stam.pct = fx.regenPct;
          d.stam.until = frame + n;
          // the max HP −5 % while it lasts (III: 0) — given back at its end
          if (d.cut.hp > 0) f.hpMax += d.cut.hp;
          d.cut.hp = fx.hpMaxPct < 0 ? Math.round((f.hpMax * -fx.hpMaxPct) / 100) : 0;
          if (d.cut.hp > 0) {
            f.hpMax -= d.cut.hp;
            f.hp = Math.min(f.hp, f.hpMax);
          }
          d.cut.until = frame + n;
          break;
        }
        case 'scent': {
          const n = Math.round(fx.frames * brew);
          f.scent = { rider: fx.riderMul, beast: fx.beastMul, until: frame + n };
          break;
        }
        case 'meal': {
          // the mushroom stew: only out of combat (TERV-2b 5.4) — in a fight it is refused before the use (cooking.js)
          const n = Math.round(fx.healFrames * brew);
          d.heal.perFrame = (f.hpMax * fx.healPct) / 100 / fx.healFrames;
          d.heal.until = frame + n;
          if (fx.staminaPct > 0) {
            d.meal.pct = fx.staminaPct;
            d.meal.until = frame + Math.round(fx.frames * brew);
          }
          break;
        }
        case 'miruvor': {
          // W-53 (TERV-2 8.5): stamina full, the HP over `frames`, cold / sleep / fear → 0 (the athelas' event);
          // TU-06 "Tünde-ízlés": the effect +15 % (mods.elvenDrinkPct)
          const pct = fx.healPct * (1 + (f.mods ? f.mods.elvenDrinkPct || 0 : 0) / 100);
          const n = fx.frames;
          d.heal.perFrame = (f.hpMax * pct) / 100 / n;
          d.heal.until = frame + n;
          if (f.stamina) f.stamina.value = f.stamina.max;
          if (typeof f.fear === 'number') f.fear = 0;
          bus.emit('combat:cleanse', { frame, id: f.id, player: f.player, item });
          break;
        }
        case 'torch': {
          if (f.oathTorch) return false; // W-58: the E-1 oath (no torch for the run) — refused before the use (refusal)
          if (f.torchFuel != null) f.torchFuel += fx.fuelS;
          break;
        }
        default:
          return false;
      }
      stats.used++;
      bus.emit('combat:dish', { frame, id: f.id, player: f.player, item, recipe: id, level });
      return true;
    },
    /** May this dish be used now? (the stew and the salve: out of combat only; W-58: no tarred torch head under E-1) */
    usable(f, item, frame) {
      return !api.refusal(f, item, frame);
    },
    /** Why a dish cannot be used now: 'combat' | 'oath' (W-58: the E-1 oath's torch, `f.oathTorch`) | null. */
    refusal(f, item, frame) {
      const id = DISHES[item];
      const fx = id ? recipeFx(id, recipeLevelOf(f, id)) : null;
      if (!fx) return 'combat';
      if (fx.kind === 'torch' && f.oathTorch) return 'oath';
      return fx.combat !== false || !inCombat(f, frame) ? null : 'combat';
    },
    clear(f) {
      const d = f.dish;
      if (!d) return;
      if (d.cut.hp > 0) f.hpMax += d.cut.hp;
      d.cut.hp = 0;
      d.heal.until = d.stam.until = d.cut.until = d.meal.until = -1;
      f.scent = null;
      f.coldBlockUntil = f.fearBlockUntil = -1;
    },
    step(frame) {
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        const d = f.dish;
        if (!d || !f.alive) continue;
        if (frame < d.heal.until) {
          f.hp = Math.min(f.hpMax, f.hp + d.heal.perFrame);
          stats.healFrames++;
        }
        if (f.stamina) {
          if (frame < d.stam.until) f.stamina.factor *= 1 + d.stam.pct / 100;
          if (frame < d.meal.until) f.stamina.factor *= 1 + d.meal.pct / 100;
        }
        if (d.cut.hp > 0 && frame >= d.cut.until) {
          f.hpMax += d.cut.hp;
          d.cut.hp = 0;
        }
      }
    },
  };
  return api;
}
