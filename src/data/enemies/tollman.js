// Ú-11, the bridge tollman (W-41e; TERV-2b 4.3, mini-boss of gate K5, the M09 Stock-brook bridge) [értelmezés: one of
// the strangers' "big men", the W-13d heavy ruffian's elite; the name "a hídvámos" is descriptive]. His own figure
// (assets/characters/tollman.glb: the iron skullcap, the grey-green coat), the brigand two-handed maul; the maul man's
// moves (src/data/enemies/brigand-maul.js: the same frames, the brigand clips aliased onto these keys at load — no
// files) with × 1.2 damage, + #6 the rail smash and #7 the toll shout (their clips: tools/animedit/gen/mini-clips.mjs
// → tm_*.json). AI: src/actors/ai/tollman.js. TERV-2b 4.3 → data: 1300 / 110 / 90; hyper armour on every heavy wind-up
// (the sweeps, the slam, the rail smash); a slow turn 240°/s (he can be got behind); in the brook his poise − 30.
// Damage for K5 (target 9–11, 505–515 HP, medium armour 15 %): the slam 153 = 30 %, the sweep 112 = 22 %, the full
// sweep → return 210 = 41 % (not lethal; qa/boss/shire-minis.mjs).
// Fields beyond the brigand sheets (see drover-boss.js for `mini`, `noHit`):
//   drover.of            the twin whose authored clips are aliased onto this id's rows (as the drover variants)
//   attacks.rail.breach  the parapet broken where he strikes (max per fight); a hero within `near` m of the breach and
//                        hit by the blow falls into the brook (`fall` frames slow × `slow`, the tollman wades after)
//   attacks.shout.archers  the three archers on the far bank shoot for `frames` (the P-H4 band, held until the cry)
//   toll                 he demands it first (faces the hero within `faceWithin` m, no fight); the prompt within
//                        `within` m; closer than `close` m, past him or a blow: the fight. Pay `price` treasure and he
//                        lets you pass (the fight can be taken up later: strike him)
//   brook                in the water: his poise − `poiseLoss`, everyone's walk × `slow` (the arena's waterAt)
import BASE from './brigand-maul.js';

const arc = (o) => Object.freeze(o);
const x12 = (r) => Object.freeze({ ...r, dmg: Math.round(r.dmg * 1.2) });

export default Object.freeze({
  ...BASE,
  id: 'tollman',
  hu: 'hídvámos',
  lore: 'Az idegenek embere a patak hídján: vámot szed, és aki nem fizet, azt a buzogányával a vízbe veri. Lassan fordul, de alig lehet megrendíteni. A túlparton íjászok várják a kiáltását.',
  ai: 'tollman',
  model: 'assets/characters/tollman.glb',
  hp: 1300,
  stance: 110,
  poise: 90,
  height: 2.0,
  radius: 0.45,
  turnDeg: 240,
  xp: 450,
  tierLock: true,
  // the reward: the helmet (data/armour.js), the toll chest's treasure, +1 talent point; the iron ring (data/rings.js
  // 'toll-iron-ring', TERV-2b 5.3: Ú-11)
  mini: Object.freeze({ id: 'tollman', gate: 'k5', phase2: 0.5, reward: Object.freeze({ treasure: 200, smithIron: 0, lore: 0, gear: Object.freeze(['tollkeeper-helm', 'toll-iron-ring']) }) }),
  drover: Object.freeze({ of: 'brigand-maul' }),
  attacks: Object.freeze({
    sweep: x12(BASE.attacks.sweep),
    sweep2: x12(BASE.attacks.sweep2),
    slam: x12(BASE.attacks.slam),
    shove: x12(BASE.attacks.shove),
    grab: x12(BASE.attacks.grab),
    // #6 Rail smash: the maul brought down on the parapet beside him (only near a rail, with the hero by it): 44 / 8 /
    // 48, 120, poise 100. Hyper armour. A + R = 56 → big. The rail breaks (2 places at most); the hero by the breach,
    // struck, goes into the brook.
    rail: Object.freeze({
      S: 44, A: 8, R: 48, dmg: 120, poise: 100, staminaDmg: 80, reach: 2.4, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, step: 0.4, blade: 1.6, weight: 0, armor: Object.freeze({ from: 0, to: 43, poise: 40 }), knock: 'heavy',
      breach: Object.freeze({ max: 2, near: 2.6, railWithin: 2.2, heroWithin: 2.8, fall: 120, slow: 0.4 }), arc: arc({ kind: 'vertical', from: 80, to: -40 }),
    }),
    // #7 The toll cry: an arm raised to the far bank — its archers shoot for 20 s. Once per fight.
    shout: Object.freeze({
      S: 30, A: 1, R: 29, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'average',
      type: 'blunt', noHit: true, weight: 0, once: true, archers: Object.freeze({ frames: 1200 }), trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.2 }),
    }),
  }),
  toll: Object.freeze({ price: 30, within: 4.5, close: 1.6, faceWithin: 12 }),
  brook: Object.freeze({ poiseLoss: 30, slow: 0.6 }),
  death: Object.freeze({ despawn: 600 }),
  clips: Object.freeze({ ...BASE.clips }),
});
