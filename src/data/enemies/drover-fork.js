// Ú-2, the pitchfork drover (W-41b; TERV-2 5.2): one of the strangers' "big men" with a farm fork (FR VI/8
// [értelmezés]: Lotho's men in the Shire; that they are here already in 3018 is ours). A new variant of the W-13d
// brigand family: the brigand rig, its own figure (assets/characters/drover-fork.glb), the pitchfork in both hands
// (assets/characters/drover-props/drover-pitchfork.glb, the left fist on the haft as the maul's), its own clips
// (assets/anims/humanoid27/dr_fork_*.json, tools/animedit/gen/drover-clips.mjs).
// TERV-2 5.2 → data: HP / stance / poise 300 / 40 / 30; V / Sz / Zú / T / Ny× 1.0 / 1.0 / 1.0 / 1.2 / 1.0; walk 1.5,
// combat step 1.8, run 4.6 m/s, turn 420°/s; the rows below. Deviation: #2's second thrust S 22 → 24 (D-21: the fast
// telegraph's minimum startup; data-lint). Fields: see drover-knife.js and brigand-knife.js; beyond them:
//   attacks.<row>.delay   [min, max] frames the startup may be held at the clip's peak (the skewer's charge)
//   attacks.<row>.night   only at night (the belt lantern), `once` per life; `projectile` its flight (drover.js)
//   attacks.<row>.knock   the sweep's push class (actions.js KNOCK 'heavy': ~1 m)
//   attacks.<row>.low     a knee-high sweep [értelmezés: a jump clears it — the combat has no jump-over rule yet]
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'drover-fork',
  hu: 'vasvillás hajcsár',
  lore: 'Nagydarab idegen vasvillával, a szekérkaraván rakodója. Messzire ér el, a nyelével a lábad alá söpör, és a feltöltött felnyársalását nem lehet hárítani. Éjjel az övén lámpás lóg, amit hozzád is vághat.',
  ai: 'drover',
  family: 'brigand',
  role: 'medium',
  model: 'assets/characters/drover-fork.glb',
  weapons: Object.freeze({ main: 'assets/characters/drover-props/drover-pitchfork.glb', twoHand: true }),
  surface: 'flesh',
  footIK: true,
  hp: 300,
  stance: 40,
  poise: 30,
  height: 1.86,
  radius: 0.38,
  turnDeg: 420,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.5, combat: 1.8, charge: 4.6 }),
  xp: 30,
  attacks: Object.freeze({
    // #1 Fork thrust: 26 / 6 / 30, 60, poise 25, 2.4 m. A + R = 36 → fast.
    thrust: Object.freeze({
      S: 26, A: 6, R: 30, dmg: 60, poise: 25, staminaDmg: 20, reach: 2.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.4, blade: 1.2, weight: 35, arc: arc({ kind: 'thrust', pitch: -4, len: 0.5 }),
    }),
    // #2 Twin thrust: 26 / 6 / 16 → 24 / 6 / 32 (TERV 22: D-21 minimum), 50 / 60.
    twin1: Object.freeze({
      S: 26, A: 6, R: 16, dmg: 50, poise: 25, staminaDmg: 20, reach: 2.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.35, blade: 1.2, weight: 25, next: 'twin2', arc: arc({ kind: 'thrust', pitch: -3, len: 0.45 }),
    }),
    twin2: Object.freeze({
      S: 24, A: 6, R: 32, dmg: 60, poise: 25, staminaDmg: 20, reach: 2.4, track: 10, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.35, blade: 1.2, weight: 0, follow: true, arc: arc({ kind: 'thrust', pitch: -8, len: 0.45 }),
    }),
    // #3 Haft sweep: 30 / 8 / 34, 45 + 1 m push, poise 50, 2.2 m, 90° at knee height. A + R = 42 → medium.
    sweep: Object.freeze({
      S: 30, A: 8, R: 34, dmg: 45, poise: 50, staminaDmg: 40, reach: 2.2, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'blunt', step: 0.3, blade: 1.6, radius: 0.12, weight: 20, knock: 'heavy', low: true, pivotY: 0.45, trail: false, arc: arc({ kind: 'horizontal', from: 'right', deg: 90, pitch: 0 }),
    }),
    // #4 Skewer (charged, +0–20 held): 40 / 8 / 44, 110, poise 100, 2.8 m, NOT parryable (the light cue at f28).
    // A + R = 52 → big.
    skewer: Object.freeze({
      S: 40, A: 8, R: 44, dmg: 110, poise: 100, staminaDmg: 80, reach: 2.8, track: 12, parry: false, signal: 28, cls: 'big', tele: 'heavy',
      type: 'pierce', heavy: true, step: 0.9, blade: 1.2, weight: 15, delay: Object.freeze([0, 20]), arc: arc({ kind: 'thrust', pitch: -6, len: 0.6 }),
    }),
    // #5 Lantern throw (night, once): 34 / 4 / 30, 40 fire + a 2 m burning pool 3 s, 20 / s; 10 m; dodged by a roll.
    // A + R = 34 → fast. No blade: the lantern flies (src/actors/drover/fire.js).
    lantern: Object.freeze({
      S: 34, A: 4, R: 30, dmg: 40, poise: 25, staminaDmg: 20, reach: 10, track: 12, parry: false, signal: 14, cls: 'fast', tele: 'average',
      type: 'fire', noHit: true, weight: 0, night: true, once: true, range: Object.freeze([4, 10]),
      projectile: Object.freeze({ speed: 12, arc: 0.45, pool: Object.freeze({ r: 2, frames: 180, perSec: 20 }) }), arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
  }),
  combos: Object.freeze([Object.freeze({ from: 'sweep', to: 'thrust', within: 2.4, p: 0.45 })]),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 3.9 }),
  death: Object.freeze({ despawn: 360 }),
  drover: Object.freeze({ of: null, night: 'sleep' }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'dr_fork_guard', carry: 'dr_fork_carry', shout: 'br_shout' }),
});
