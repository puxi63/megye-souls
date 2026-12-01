// The faint rule of the roguelite loop (TERV-2b 1.2; W-34c) — pure functions over the save state; no DOM, no three.
// The old rule (TERV 5.5: all the unspent xp into the pile) stays for the Barrow-downs slice (state.js onDeath);
// a Shire campaign record uses this one.
//
//   faint(s, at, { gate })   the hero fainted at `at` = { x, y, h, area } (map metres, the pit rule already applied):
//                            75 % of the unspent xp stays at once (it is spendable at the next fire like any xp), 25 %
//                            lies in a new pile there. An older pile not picked up is lost — only its own xp (the
//                            T-8 II pile survives one more faint: it is carried into the new pile). The "Mesélő"
//                            difficulty keeps everything (no pile). The gate's perseverance counter goes up.
//                            Returns { banked, piled, lost, carried, faints }.
//   recoverPile(s)           the pile picked up: its xp back (once). Returns the amount.
//   gainXpRL(s, type, def, gate, mul?)  an enemy killed (W-59: × mul, the petrified troll's 1.5): the TERV 5.5 xp (state.js xpFor) + the perseverance bonus of its
//                            gate; the first defeat of a type is ellenfél-ismeret (+1 tanulság). Returns
//                            { xp, bonus, lore }.
//   mini-boss memory         miniStart(s, id) → the HP fraction the mini-boss starts its next fight with;
//                            miniRemember(s, id, start, now) — a fight ended without its defeat (the hero fainted or
//                            rested): 50 % of the HP it lost in that fight (from `start`) stays lost;
//                            miniDefeated(s, id, uid) — for good (never respawns; world.deadForever)
import { DIFFICULTIES } from '../data/progression.js';
import { ROGUELITE } from '../data/gates.js';
import { campLevel } from './camp.js';
import { faintAt, perseveranceOf } from './gates.js';
import { breakOaths, noteKill, oathEffects } from './oaths.js';
import { addLore, rl } from './roguelite.js';
import { markDeadForever, xpFor } from './state.js';
import { talentMods } from './talents.js';

const r3 = (v) => +(+v).toFixed(3);

export function faint(s, at, { gate = null } = {}) {
  const R = rl(s);
  s.stats.deaths++;
  R.stats.faints++;
  const faints = faintAt(s, gate || R.gate);
  // W-58: a faint breaks every active oath; E-5 "Egy élet" — the pile is 100 % and lost at once (the old pile with it;
  // the oath is a free choice, so it holds on "Mesélő" too [értelmezés])
  const pileAll = !!oathEffects(s).pileAll;
  const broken = breakOaths(s);
  if (pileAll) {
    const old = s.world.drop ? s.world.drop.xp : 0;
    const lost = Math.max(0, s.xp) + old;
    s.xp = 0;
    s.world.drop = null;
    s.stats.xpLost += lost;
    R.stats.pileLost += lost;
    return { banked: 0, piled: 0, lost, carried: 0, faints, broken, oneLife: true };
  }
  const diff = DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal;
  if (diff.keepXp) return { banked: s.xp, piled: 0, lost: 0, carried: 0, faints, broken };
  // the old pile: lost — unless the T-8 II pile still has a life left (then it joins the new one)
  let lost = 0;
  let carried = 0;
  const old = s.world.drop;
  if (old) {
    const lives = old.lives ?? 1;
    if (lives > 1) carried = old.xp;
    else {
      lost = old.xp;
      s.stats.xpLost += lost;
      R.stats.pileLost += lost;
    }
  }
  const xp = Math.max(0, s.xp);
  const piled = Math.round(xp * ROGUELITE.pile);
  const banked = xp - piled;
  s.xp = banked;
  R.stats.banked += banked;
  R.stats.piled += piled;
  const total = piled + carried;
  const lives = campLevel(s, 't8') >= 2 && !carried ? 2 : 1;
  s.world.drop = total > 0 ? { x: r3(at.x), y: r3(at.y), h: r3(at.h), xp: total, area: at.area || s.world.area, lives } : null;
  return { banked, piled, lost, carried, faints, broken };
}

export function recoverPile(s) {
  const d = s.world.drop;
  if (!d) return 0;
  s.xp += d.xp;
  s.world.drop = null;
  rl(s).stats.recovered += d.xp;
  return d.xp;
}

/**
 * W-75: a crebain bird shot down (TERV-2b #32 "5 / madár") — its flat xp into the record. Not a kill: no kill count,
 * no enemy knowledge, no oath (the flock's scatter is the kill: +40 through gainXpRL). Returns the gained amount.
 */
export function gainBirdXp(s, xp) {
  const n = Math.max(0, Math.round(+xp || 0));
  s.xp += n;
  if (s.stats) s.stats.xpGained += n;
  return n;
}

export function gainXpRL(s, type, def = null, gate = null, mul = 1) {
  const first = !(s.world.kills[type] > 0);
  // W-59: `mul` — the kill's own reward factor (the stone-troll turned to stone by the dawn: fighter.xpMul 1.5)
  const base = mul > 0 && mul !== 1 ? Math.round(xpFor(s, type, def) * mul) : xpFor(s, type, def);
  const k = perseveranceOf(s, gate || rl(s).gate);
  const bonus = Math.round(base * k);
  // W-58: the active oaths' xp bonus (TERV-2b 1.8: ×1.25 … ×1.75; two oaths add) on the kill's base xp
  const ob = oathEffects(s).xpBonus;
  const oath = ob ? Math.round(base * ob) : 0;
  const xp = base + bonus + oath;
  s.xp += xp;
  s.stats.xpGained += xp;
  const R = rl(s);
  R.stats.perseveranceXp += bonus;
  let lore = 0;
  if (first && base > 0 && !R.seen.includes(type)) {
    R.seen.push(type);
    addLore(s, 1);
    lore = 1;
    // W-55: Bilbo's little key-patterned ring — +1 tanulság at every 2nd enemy knowledge
    if (talentMods(s).loreEvery2 && R.seen.length % 2 === 0) {
      addLore(s, 1);
      lore = 2;
    }
  }
  // W-58: the run's kill count (the oaths) and the journal's card + the guaranteed material on the first defeat
  const nk = noteKill(s, type, def, lore > 0);
  return { xp, base, bonus, oath, lore, card: nk.card, material: nk.material };
}

export function miniStart(s, id) {
  const m = rl(s).minis[id];
  if (!m) return 1;
  return m.defeated ? 0 : Math.max(0.05, Math.min(1, m.hp ?? 1));
}

export function miniRemember(s, id, start, now) {
  const R = rl(s);
  const m = R.minis[id] || (R.minis[id] = { hp: 1, defeated: false });
  if (m.defeated) return 0;
  const lostInFight = Math.max(0, start - Math.max(0, now));
  m.hp = r3(Math.max(0.05, start - ROGUELITE.miniMemory * lostInFight));
  return m.hp;
}

export function miniDefeated(s, id, uid = id) {
  const R = rl(s);
  R.minis[id] = { hp: 0, defeated: true };
  markDeadForever(s, uid);
}
