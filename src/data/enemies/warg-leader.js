// Ú-5, the warg leader (W-51b; TERV-2 11.2 "varg-vezér", 7.7 VE-08…12: the leader + 3 wargs on the V06 cliff path at
// night; TERV-2b 4.2 #29, 4.5 P-V1). The warg (warg.js) bigger and tougher [értelmezés: × 1.45 of the wolf, the TERV
// gives no size]: 520 / 60 / 55, the rows' damage 85 / 75 / 130 / 40 (+ the drag), and #5 the HOWL (cd 20 s): its
// pack within 30 m deals +15 % for 10 s (fighter.dealtMul, src/combat/resolve.js). The name "varg-vezér" is a
// descriptive common noun. It is a finKneel big target (src/data/skills/focus.js BIG_TARGETS). Format: warg.js.
import { scaledHurtbox, WARG_BASE, wargRows } from './warg.js';

const arc = (o) => Object.freeze(o);
const F = Object.freeze;
const K = 1.45;

export default F({
  ...WARG_BASE,
  id: 'warg-leader',
  hu: 'varg-vezér',
  lore: 'A vargfalka vezére, nagyobb és öregebb a többinél. Ha felemeli a fejét és üvölt, a falkája vadabbul mar. Elsőként ő ad jelt a szorításra.',
  scale: K,
  height: +(0.95 * K).toFixed(2),
  radius: +(0.36 * K).toFixed(2),
  length: +(1.55 * K).toFixed(2),
  hurtbox: scaledHurtbox(K),
  hp: 520,
  stance: 60,
  poise: 55,
  xp: 120,
  move: F({ walk: 2.0, combat: 4.4, charge: 9.2 }),
  fire: F({ ...WARG_BASE.fire, raisedFlee: 60, sweepFlee: 90, hitFlee: 110 }),
  ring: F({ ...WARG_BASE.ring, r: 6.0 }),
  // (TERV-2 11.2: the leader's first kill also gives 1 ancient smith-work — W-59 reads `loot.firstSmith`)
  loot: F({ tow: 0.25, treasure: 0.1, firstSmith: 1 }),
  attacks: F({
    ...wargRows(K, { bite: 85, flank: 75, leap: 130, drag: 40 }),
    // #5 The howl (the leader only, cd 20 s): S 30 the head raised, the howl held [értelmezés: TERV "30 / 60" = S / R];
    // its pack within 30 m deals +15 % for 10 s. No blade. A + R = 61 → big (a free punish).
    howl: F({
      S: 30, A: 1, R: 60, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'big', tele: 'average',
      type: 'pierce', noHit: true, weight: 0, buff: F({ frames: 600, dmg: 1.15, r: 30 }), cooldown: 1200, trail: false,
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }), clip: F({ name: 'wolf_idle2', warp: F([[0, 0], [91, 88]]) }),
    }),
  }),
});
