// Ú-5, the warg (W-51b; TERV-2 11.2, 7.7 VE-08…12 "varg-falka (éjjel), V06 perem"; TERV-2b 4.2 #29). Canon basis: the
// wargs of the Wilderland beyond the Misty Mountains, the goblins' allies, who speak their own tongue (The Hobbit ch. 6
// "Out of the Frying-Pan …"); "no ordinary wolves" in Hollin (FR II/4). That a pack hunts the cliff path above the
// Bruinen in October 3018 is ours [értelmezés]. The Hungarian "varg" [ellenőrizendő: HL 3 — TERV-2 név-tábla].
// The W-13f wolf (its AI src/actors/ai/wolf.js under src/actors/ai/warg.js, the quadruped animator, the pack — and
// the pack's W-51b PINNING at a ledge, src/actors/wolf/pack.js) × 1.35 (1.2 m at the withers): its own model
// assets/characters/warg.glb (tools/wolfbake/warg.mjs: a longer muzzle, raised hackles, soot-dark #2c2b2e + rust
// #6b3a2a). Format: src/data/enemies/wolf.js. The TERV rows on the wolf AI's keys:
//   bite       #1 Harapás              lunge   #3 Ugró rávetődés
//   hamstring  #2 Oldalharapás (a hős mögé kerülve; flankOnly, NO slow — the wolf's hamstring field is left out)
//   legDrag    #4 Lábba kapás + rángatás (warg.js: in place of a bite / flank bite; the hold drags towards the edge)
//   howl       #5 Üvöltés (the leader only: warg-leader.js)
// Deviations from TERV-2 11.2 (marked): the bite's S 22 → 24 (D-21: a 'fast' telegraph is at least 24 f — the
// combat lint); the run speeds on the wolf AI's fields (walk 2.0; the trot 6.0 = `combat` 4.3 × the AI's 1.4 run-in;
// the gallop 9.0 = `charge`).
// Beyond the wolf's fields: attacks.legDrag.drag { frames, perSec, speed, perPress, toEdge } (the hold), `loot` (the
// TERV drop rates — W-59 reads them; nothing rolls them yet), `look` (the paint).
import { WOLF_BASE } from './wolf.js';

const arc = (o) => Object.freeze(o);
const F = Object.freeze;

/** The warg's size over the W-13f wolf (TERV-2 11.2 "farkas-rig ×1,35"). */
export const WARG_SCALE = 1.35;
export const WARG_LOOK = F({ fur: '#2c2b2e', rust: '#6b3a2a' });

/** The wolf's capsules × k (root space, facing −z). */
export const scaledHurtbox = (k) => F(WOLF_BASE.hurtbox.map((c) => F({ part: c.part, a: F(c.a.map((v) => +(v * k).toFixed(3))), b: F(c.b.map((v) => +(v * k).toFixed(3))), r: +(c.r * k).toFixed(3) })));

/**
 * The four rows of a warg of size k (× the wolf) with its damage { bite, flank, leap, drag }. The frames are the
 * TERV's (the same for the warg, the leader and Ú-22); the reach / blade / pivot scale with the body.
 */
export function wargRows(k, dmg) {
  const s = (v) => +(v * k).toFixed(2);
  return F({
    // #1 Bite: 24 (TERV 22, D-21) / 5 / 30, 1.4 m (× size), parryable. A + R = 35 → fast. Telegraph: the ears back,
    // the snarl (the wolf's bite clip on its own warp).
    bite: F({
      S: 24, A: 5, R: 30, dmg: dmg.bite, poise: 25, staminaDmg: 20, reach: s(1.04), track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: s(0.75), blade: s(0.42), radius: s(0.14), pivotY: s(0.66), weight: 50, arc: arc({ kind: 'thrust', pitch: -8, len: 0.35 }),
      clip: F({ name: 'wolf_bite', warp: F([[0, 0], [24, 22], [29, 28], [59, 80]]) }),
    }),
    // #2 Flank bite (round behind the hero): 26 / 6 / 34, 1.3 m. A + R = 40 → medium. Telegraph: the sidelong trot in.
    hamstring: F({
      S: 26, A: 6, R: 34, dmg: dmg.flank, poise: 25, staminaDmg: 20, reach: s(0.96), track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', step: s(0.8), blade: s(0.42), radius: s(0.14), pivotY: s(0.6), weight: 60, flankOnly: true, crouch: 0.3,
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.35 }), clip: F({ name: 'wolf_bite', warp: F([[0, 0], [26, 22], [32, 28], [66, 80]]) }),
    }),
    // #3 The leaping pounce: 40 / 8 / 44 from up to 6 m, poise 100 → knockdown. A + R = 52 → big. Telegraph (heavy):
    // it crouches with a 20 f growl, then springs (the step from f20). Roll through, block it, or the torch face on.
    lunge: F({
      S: 40, A: 8, R: 44, dmg: dmg.leap, poise: 100, staminaDmg: 80, reach: s(1.19), range: 6, minRange: 3, track: 10, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', step: s(3.4), stepFrom: 20, blade: s(0.5), radius: s(0.18), pivotY: s(0.72), weight: 30, react: 'knockdown', crouch: 1,
      crouchFrames: 20, cooldown: 300, arc: arc({ kind: 'thrust', pitch: -12, len: 0.4 }),
      clip: F({ name: 'wolf_jump', from: 20, warp: F([[0, 0], [10, 12], [28, 34], [42, 55]]) }),
    }),
    // #4 The leg grab and drag: 30 / 6 / 40, 40 + the hold (90 f, 15 / s, dragged 0.8 m/s — towards the edge when one
    // is near and the fall warning has shown long enough; else backwards). NOT parryable (D-20: the glow signal at
    // f10). A + R = 46 → medium. Telegraph: the head low, the rump up (crouch 0.6) and the bluish glint at the jaws.
    // Counterplay: roll (i-frames), block (a shield takes it: no hold), the presses shorten the hold (−8 f each).
    legDrag: F({
      S: 30, A: 6, R: 40, dmg: dmg.drag, poise: 0, staminaDmg: 0, reach: s(0.96), track: 8, parry: false, signal: 10, cls: 'medium', tele: 'average',
      type: 'pierce', step: s(0.75), blade: s(0.42), radius: s(0.15), pivotY: s(0.38), weight: 0, crouch: 0.6,
      drag: F({ frames: 90, perSec: 15, speed: 0.8, perPress: 8, toEdge: 6 }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.35 }), clip: F({ name: 'wolf_bite', warp: F([[0, 0], [30, 22], [36, 28], [76, 80]]) }),
    }),
  });
}

export const WARG_BASE = F({
  ...WOLF_BASE,
  ai: 'warg',
  family: 'warg',
  role: 'warg',
  model: 'assets/characters/warg.glb',
  scale: WARG_SCALE,
  height: +(0.95 * WARG_SCALE).toFixed(2),
  radius: +(0.36 * WARG_SCALE).toFixed(2),
  length: +(1.55 * WARG_SCALE).toFixed(2),
  turnDeg: 600,
  hurtbox: scaledHurtbox(WARG_SCALE),
  res: F({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.5, westernesse: 1.0 }),
  move: F({ walk: 2.0, combat: 4.3, charge: 9.0 }),
  senses: F({ ...WOLF_BASE.senses, sight: 20 }),
  leash: F({ dist: 50, unseen: 540 }),
  ring: F({ r: 5.6, torchR: 7.0, trot: 4.3, pace: 1.6, feintEvery: F([150, 320]), feintIn: 1.6 }),
  // TERV-2 11.2 "fáklya 4 m-en belül: nem támad szemből, oldalra kerül"
  fire: F({ ...WOLF_BASE.fire, torchKeep: 4.0, raisedFlee: 80, sweepFlee: 110, hitFlee: 130, fleeTo: 9 }),
  retreat: F({ dist: F([5, 7]), frames: 70, speed: 7 }),
  look: WARG_LOOK,
  loot: F({ tow: 0.25, treasure: 0.1 }),
});

export default F({
  ...WARG_BASE,
  id: 'warg',
  hu: 'varg',
  lore: 'Nem közönséges farkas: a Ködhegységen túlról jött, az orkok szövetségese, és a maga nyelvén beszél. Falkában vadászik, és a prédát a szakadék pereme felé szorítja. A tűztől fél, de csak ha szemből éri.',
  hp: 300,
  stance: 40,
  poise: 35,
  xp: 45,
  attacks: wargRows(WARG_SCALE, { bite: 70, flank: 60, leap: 110, drag: 40 }),
});
