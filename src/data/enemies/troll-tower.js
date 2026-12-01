// Ú-4b, the stone-troll of the tower ruin (W-51a; TERV-2 11.1, 7.7 VE-14, V03; TERV-2b 4.2 #34 elit-egyedi)
// [értelmezés: a troll lairing in one of the "old fortresses of evil men" on the Trollshaws' hills, FR I/12]. The
// Ú-4 stone-troll (troll.js) stronger: HP / stance / poise 4200 / 160 / 140, HYPER ARMOUR on every heavy wind-up; at
// night it is out among the ruin's walls, by day in the dark cellar (the arena puts it there). Below 50 % "rage": the
// fist slam → stomp → fist slam chain, the trunk blow (#4) at any time — in the cellar it tears out the PILLARS (2),
// after the second the cellar's roof caves in at one point and by day a SHAFT OF SUNLIGHT falls in (the arena's
// `collapse()`): lured into it, it turns to stone — the key of the "fair" victory [értelmezés]. A one-off elite: it
// never comes back once beaten (progression.js reads `elite.once`). Reward (TERV): the troll-hoard's old blade, the
// troll-hoard's bronze ring, 2 ancient smithwork — W-59's items (none of them in data/items.js yet).
import TROLL from './troll.js';

const F = (o) => Object.freeze(o);
const A = TROLL.attacks;
/** The heavy rows with hyper armour on their wind-up (TERV "hyper armor minden nehéz mozdulat felhúzásán"). */
const ha = (row, poise = 80) => F({ ...row, armor: F({ from: 0, to: row.S - 1, poise }) });

export default Object.freeze({
  ...TROLL,
  id: 'troll-tower',
  hu: 'a toronyrom kőtrollja',
  lore: 'A toronyrom vén kőtrollja: nappal a pince sötétjében lapul, éjjel a romfalak között jár. Dühében kitépi a pince oszlopait. Ha a beomló mennyezeten át a napfény ráesik, kővé dermed.',
  ai: 'troll',
  hp: 4200,
  stance: 160,
  poise: 140,
  xp: 1400,
  xpAgain: 0,
  elite: F({ once: true }),
  tierLock: true, //      W-57: a one-off elite is never thinned out
  reward: F({ treasure: 150, smithwork: 2, gear: Object.freeze(['trollHoardBlade', 'trollHoardRing']) }), // W-59's items
  attacks: F({
    ...A,
    slam: ha(A.slam),
    slap: ha(A.slap, 60),
    tree: ha(A.tree, 100),
    leap: ha(A.leap, 100),
    stomp: ha(A.stomp, 60),
  }),
  // below 50 %: the rage chain and the trunk at any time (the pillars in the cellar)
  rage: F({ below: 0.5, chain: Object.freeze(['slam', 'stomp', 'slam']), chainP: 0.5, roar: 60 }),
});
