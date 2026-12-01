// Ú-18, the orc chief (W-51c; TERV-2b 4.2 #28, the Ú-18 sheet; mini-boss of gate K8+, the V05 camp before the troll
// cave, at night) [kánon-szó: "ork-főnök", FR II/5; this one is ours, értelmezés]. The big orc's figure × 1.1 with a
// black scimitar and the tarred shield; the AI src/actors/ai/orc-chief.js (the orc AI + the W-51c tactics + its own).
// TERV → data: HP / stance / poise 1600 / 120 / 90; hyper armour on the wind-ups of #3 (the shield rush) and #5 (the
// fire kick); V / Sz / Zú / T / Ny × 1.0 / 1.0 / 1.0 / 1.2 / 1.1; xp 700 (again 200). Damage against the K8+ target
// level 19 (595 HP): the biggest single blow (the grab, 180) is 30 % — nothing kills from full HP.
// Deviations (D-21): #2's second startup 22 → 24; #6 the grab's startup 30 → 36 (the "grab" telegraph minimum; the
// TERV's 20 f growl is its glow from f16). [B]: #2's poise, #5's frames (TERV gives none), the phase-2 4th blow.
// Fields beyond the orc sheets (orc-scout.js, orc-shield.js, drover-boss.js):
//   mini            { id (gates.js k8p), gate, phase2 (40 %), night, reward } — the reward: 1 ancient smith-work, +1
//                   talent point, the bone ring (data/rings.js 'orc-bone-ring'); the 3 orc-iron are its FIELD_DROPS row
//                   (data/drops.js). `pendingGear`: the black shield (TERV "ork-főnök fekete pajzsa") — the item is
//                   W-55 / W-59's to make (not in data/armour.js / weapons.js yet; rewards.js skips unknown ids)
//   attacks.horn    #4 the horn: `adds` small orcs come out of the tents (the arena's `adds`), `times` per fight
//   attacks.kick    #5 the fire kick: only with the arena's camp fire within `within` m; a `cone` of embers (r m, ±deg)
//                   in front through the combat's projectileHit (rolled through), + the burning
//   attacks.rush    #3 phase 1 only (`phase: 1`); phase 2 (below 40 %): the shield thrown away, +20 % speed
//                   (`phase2.speed`), the #2 chain becomes four blows (chain3p2 → chain4)
const arc = (o) => Object.freeze(o);
const F = Object.freeze;

export default F({
  id: 'orc-chief',
  hu: 'ork-főnök',
  lore: 'A troll-barlang előtt táborozó orkok főnöke: termetes, fekete pajzsos, széles görbe kardú ork. Kürtjére a sátrakból előjönnek a kisebbek, és ha a tűz közelében harcolsz, a parazsat az arcodba rúgja. Ha megsebzik, eldobja a pajzsát, és vadabbul támad.',
  ai: 'orc-chief',
  family: 'orc',
  role: 'heavy',
  model: 'assets/characters/orc-big.glb',
  weapons: F({ main: 'assets/props/weapons/orc-scimitar.glb', off: 'assets/props/weapons/orc-shield.glb' }),
  surface: 'flesh',
  footIK: true,
  sun: null,
  scale: 1.1,
  sizeK: 1.1,
  hp: 1600,
  stance: 120,
  poise: 90,
  height: 2.09,
  radius: 0.48,
  turnDeg: 200,
  res: F({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.1 }),
  move: F({ walk: 1.3, combat: 1.7, charge: 4.2 }),
  xp: 700,
  xpAgain: 200,
  tierLock: true,
  mini: F({ id: 'orc-chief', gate: 'k8p', phase2: 0.4, night: true, reward: F({ treasure: 0, smithWork: 1, talent: 1, lore: 1, gear: F(['orc-bone-ring']) }), pendingGear: F(['orc-chief-shield']) }),
  phase2: F({ speed: 1.2 }),
  attacks: F({
    // #1 Wide scimitar cut: 24 / 8 / 30, 120, poise 50, 2.4 m. A + R = 38 → fast.
    sweep: F({
      S: 24, A: 8, R: 30, dmg: 120, poise: 50, staminaDmg: 40, reach: 2.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.6, blade: 0.7, weight: 30, arc: arc({ kind: 'horizontal', deg: 140, plane: 10, from: 'right' }),
    }),
    // #2 The chain of three: 24 / 6 / 12 → 24 (TERV 22) / 6 / 12 → 30 / 8 / 36, 100 / 100 / 150; every blow parryable.
    chain1: F({
      S: 24, A: 6, R: 12, dmg: 100, poise: 50, staminaDmg: 40, reach: 2.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.7, weight: 25, next: 'chain2', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'right' }),
    }),
    chain2: F({
      S: 24, A: 6, R: 12, dmg: 100, poise: 50, staminaDmg: 40, reach: 2.2, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.7, weight: 0, follow: true, next: 'chain3', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'left' }),
    }),
    chain3: F({
      S: 30, A: 8, R: 36, dmg: 150, poise: 75, staminaDmg: 60, reach: 2.3, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'slash', heavy: true, step: 0.6, blade: 0.7, weight: 0, follow: true, arc: arc({ kind: 'vertical', from: 85, to: -30 }),
    }),
    // phase 2: the third blow recovers at once into a fourth [B]: 30 / 8 / 12 → 24 / 8 / 40, 150 / 130
    chain3p2: F({
      S: 30, A: 8, R: 12, dmg: 150, poise: 75, staminaDmg: 60, reach: 2.3, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', heavy: true, step: 0.6, blade: 0.7, weight: 0, follow: true, next: 'chain4', phase: 2, arc: arc({ kind: 'vertical', from: 85, to: -30 }),
    }),
    chain4: F({
      S: 24, A: 8, R: 40, dmg: 130, poise: 75, staminaDmg: 60, reach: 2.4, track: 8, parry: true, cls: 'big', tele: 'fast',
      type: 'slash', step: 0.6, blade: 0.7, weight: 0, follow: true, phase: 2, arc: arc({ kind: 'horizontal', deg: 140, plane: 10, from: 'left' }),
    }),
    // #3 Shield rush (phase 1): 34 / 20 / 44, 150, poise 100, from 3–8 m; NOT parryable (glow f14), knockdown, HA.
    rush: F({
      S: 34, A: 20, R: 44, dmg: 150, poise: 100, staminaDmg: 80, reach: 1.6, range: 8, minRange: 3.0, track: 12, parry: false, signal: 14, cls: 'big', tele: 'average',
      type: 'blunt', step: 6.0, blade: 0.5, radius: 0.34, weight: 18, trail: false, react: 'knockdown', phase: 1, armor: F({ from: 0, to: 33, poise: 60 }),
      arc: arc({ kind: 'thrust', pitch: 0, len: 0.6 }),
    }),
    // #4 The horn: 2 small orcs out of the tents, twice per fight (below 80 % and below 50 % HP) [B].
    horn: F({
      S: 30, A: 1, R: 29, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, track: 8, parry: true, cls: 'fast', tele: 'average',
      type: 'blunt', noHit: true, weight: 0, adds: 2, times: 2, below: F([0.8, 0.5]), trail: false, arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
    // #5 The fire kick (the camp fire within 4 m): a 6 m cone of embers, 60 fire + a burning 30 (4 s), poise 50; not
    // parryable (glow f12), rolled through; HA on the wind-up. A + R = 40 → medium.
    kick: F({
      S: 32, A: 6, R: 34, dmg: 60, poise: 50, staminaDmg: 40, reach: 0, track: 10, parry: false, signal: 12, cls: 'medium', tele: 'average',
      type: 'fire', noHit: true, weight: 0, within: 4, cone: F({ r: 6, deg: 35 }), burn: F({ total: 30, frames: 240 }), cooldown: 480,
      armor: F({ from: 0, to: 31, poise: 60 }), trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.3 }),
    }),
    // #6 Grab and slam down: 36 (TERV 30) / 8 / 50, 180, not parryable, not blockable (the arms spread + a growl, glow
    // f16), knockdown. A + R = 58 → big.
    grab: F({
      S: 36, A: 8, R: 50, dmg: 180, poise: 100, staminaDmg: 80, reach: 1.5, track: 12, parry: false, signal: 16, cls: 'big', tele: 'grab',
      type: 'blunt', step: 0.7, blade: 0.5, radius: 0.2, weight: 12, unblockable: true, trail: false, react: 'knockdown',
      arc: arc({ kind: 'thrust', pitch: -4, len: 0.8 }),
    }),
  }),
  combos: F([F({ from: 'sweep', to: 'chain1', within: 3.0, p: 0.25 })]),
  shield: F({ halfDeg: 70, stance: 60, breakFrames: 60, damage: 0, stanceMult: 0.5, regenAfter: 240, breakFeel: F(['heavy', 'charged']) }),
  clipAlias: F({
    sweep: F(['or_big_hack', 30, 6, 34]),
    chain1: F(['or_small_frenzy_1', 26, 4, 12]),
    chain2: F(['or_small_frenzy_2', 24, 4, 12]),
    chain3: F(['or_big_chop', 42, 7, 44]),
    chain3p2: F(['or_big_chop', 42, 7, 44]),
    chain4: F(['or_big_hack', 30, 6, 34]),
    rush: F(['or_big_rush', 40, 8, 46]),
    horn: F(['mb_whistle', 30, 1, 29]),
    kick: F(['mb_kick', 30, 4, 30]),
    grab: F(['br_maul_grab', 40, 6, 54]),
  }),
  clipSet: F(['or_big_guard', 'or_big_carry', 'bd_shield_block', 'bd_shield_guardbreak', 'getup', 'hit_knockdown']),
  bands: F({ think: 18, faceDeg: 30, circle: 3.8 }),
  death: F({ despawn: 600 }),
  clips: F({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_big_guard', carry: 'or_big_carry', shout: 'or_shout' }),
});
