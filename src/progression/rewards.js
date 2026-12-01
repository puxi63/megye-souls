// W-59: the campaign's kill rewards (TERV-2b 5.5; TERV-2 11.1 / 11.2) — what a kill gives beyond the xp, the lore and
// the W-58 first-kill material: the road families' drops (data/drops.js FIELD_DROPS), the wargs' sheet `loot`
// (tow / treasure / the leader's first-kill ancient work), the stone-troll's sheet `reward` (treasure, 20 % ancient
// work; × the petrify factor `fighter.xpMul`), and a mini-boss's one-time `mini.reward` (ancient work, a talent point,
// its gear — the grey warg-leader's pelt). Pure (no DOM, no three); the campaign (src/areas/shire/campaign.js) calls it
// from its kill handler and shows the toast.
//
//   killRewards(s, def, { rnd, mul, killIndex }) → { lines: [text], items: { id: n }, treasure, talent, gear: [ids] }
//     rnd()      → [0, 1)  (the caller's forked stream; the replay's rng is never touched)
//     mul        the kill's reward factor (fighter.xpMul; 1)
//     killIndex  this kill's index of its type (0 = the first) — the caller reads it after gainXpRL counted the kill
//
// Save (additive): a mini's reward once — world.flags['w59mini:<id>'] = true.
import { FIELD_DROPS, GEAR_ALIAS, KILL_MINIS, REWARD_IS_HOARD, WARG_TREASURE } from '../data/drops.js';
import { ARMOUR } from '../data/armour.js';
import { ITEMS } from '../data/items.js';
import { RINGS } from '../data/rings.js';
import { WEAPONS } from '../data/weapons.js';
import { matAdd } from './smith.js';
import { giveLoot } from './state.js';
import { awardTalent } from './talents.js';

const HU = { orcIron: 'ork-vas', leather: 'bőr és ín', ancientWork: 'ősi kovácsmunka', smithIron: 'kovácsvas', tow: 'kóc' };
const NEW_MATS = new Set(['orcIron', 'leather']);
const range = (rnd, [lo, hi]) => lo + Math.floor(rnd() * (hi - lo + 1));

export function killRewards(s, def, { rnd = Math.random, mul = 1, killIndex = 0 } = {}) {
  const out = { lines: [], items: {}, treasure: 0, talent: 0, gear: [] };
  if (!s || !def) return out;
  const type = def.id;
  const add = (id, n) => {
    if (!(n > 0)) return;
    if (NEW_MATS.has(id)) matAdd(s, id, n);
    else giveLoot(s, { id, n });
    out.items[id] = (out.items[id] ?? 0) + n;
    out.lines.push(`${HU[id] || ITEMS[id]?.hu || id} ×${n}`);
  };
  const gold = (n) => {
    if (!(n > 0)) return;
    s.treasure += n;
    out.treasure += n;
    out.lines.push(`${n} kincs`);
  };
  // the road families' table
  for (const r of FIELD_DROPS[type] || []) {
    if (rnd() >= r.p) continue;
    if (r.treasure) gold(range(rnd, r.treasure));
    else add(r.id, r.n);
  }
  // a sheet's `loot` (the wargs — NOTES-W51b: tow 25 %, treasure 10 %; the leader's first kill: 1 ancient work)
  const L = def.loot;
  if (L) {
    if (L.tow && rnd() < L.tow) add('tow', 1);
    if (L.treasure && rnd() < L.treasure) gold(range(rnd, WARG_TREASURE));
    if (L.firstSmith && killIndex === 0) add('ancientWork', L.firstSmith);
  }
  // a sheet's `reward` at every kill (the wandering stone-troll: treasure 100, 20 % ancient work; × the petrify 1.5) —
  // except a reward that is the area's guarded hoard
  const R = def.reward;
  if (R && !REWARD_IS_HOARD[type]) {
    const k = mul > 0 ? mul : 1;
    if (R.treasure) gold(Math.round(R.treasure * k));
    if (R.smithworkP && rnd() < Math.min(1, R.smithworkP * k)) add('ancientWork', 1);
    if (R.smithwork) add('ancientWork', R.smithwork);
  }
  // a mini-boss's one-time reward (Ú-22: 1 ancient work, +1 talent point, the warg-leader's pelt)
  const M = KILL_MINIS[type] ? def.mini?.reward : null; // (the Shire's minis: their encounter gives it)
  const flag = def.mini ? `w59mini:${def.mini.id || type}` : null;
  if (M && flag && !s.world.flags?.[flag]) {
    (s.world.flags || (s.world.flags = {}))[flag] = true;
    if (M.treasure) gold(M.treasure);
    if (M.smithWork) add('ancientWork', M.smithWork);
    if (M.talent) {
      const n = awardTalent(s, `mini:${def.mini.id || type}`, M.talent);
      out.talent += n;
      if (n) out.lines.push(`+${n} tehetség-pont`);
    }
    for (const g0 of M.gear || []) {
      const g = GEAR_ALIAS[g0] || g0;
      if (!(WEAPONS[g] || ARMOUR[g] || RINGS[g] || ITEMS[g])) continue;
      if (s.owned.includes(g)) continue;
      const r = giveLoot(s, { id: g, n: 1 });
      if (r.ok) {
        out.gear.push(g);
        out.lines.push(r.hu);
      }
    }
  }
  return out;
}
