// Ú-6, the torch drover, "the barn-burner" (W-41b; TERV-2b 4.3) [értelmezés: FR VI/8 — the strangers burn and cut in
// the Shire; brought earlier]. The brigand rig, its own figure (assets/characters/drover-torch.glb), a short hooked axe
// in the right hand (assets/characters/drover-props/drover-hookaxe.glb) and a burning torch in the left (the hero's
// torch prop; a fire of src/fx/fire.js on it), its own clips (dr_torch_*). It stays behind the band, lights a stack
// first, then fights.
// TERV-2b → data: HP / stance / poise 240 / 30 / 25; fire × 0.6; walk 1.5, run 4.5 m/s, turn 480°/s. Deviation: #2's
// startup 18 → 24 (D-21 fast minimum; data-lint). Fields: see drover-fork.js; beyond them:
//   attacks.<row>.burn     a burning on the hero (fire damage { perSec, frames } after the hit, src/actors/drover/fire.js)
//   attacks.<row>.ignite   the stack-lighting: a flammable spot (an area's `ignitables`) within `within` m — it burns
//                          `frames` with a fire circle of `r` m (`perSec` fire) and a smoke cloud of `smoke` m
//   torch                  the torch: { water } — in a wet ditch / water it goes out for `out` frames (only #1 then)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'drover-torch',
  hu: 'fáklyás hajcsár',
  lore: 'Idegen bérenc kormos zubbonyban, egyik kezében fáklya, a másikban kampós fejsze. A csapat mögött marad, és előbb a szénát gyújtja fel, csak aztán támad. Ha vízbe lép, a fáklyája kialszik.',
  ai: 'drover',
  family: 'brigand',
  role: 'medium',
  model: 'assets/characters/drover-torch.glb',
  weapons: Object.freeze({ main: 'assets/characters/drover-props/drover-hookaxe.glb', off: 'assets/props/weapons/torch.glb', torch: true }),
  surface: 'flesh',
  footIK: true,
  hp: 240,
  stance: 30,
  poise: 25,
  height: 1.78,
  radius: 0.35,
  turnDeg: 480,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 0.6, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.5, combat: 1.8, charge: 4.5 }),
  xp: 28,
  attacks: Object.freeze({
    // #1 Axe chop: 24 / 6 / 28, 55, poise 25, 1.6 m. A + R = 34 → fast.
    chop: Object.freeze({
      S: 24, A: 6, R: 28, dmg: 55, poise: 25, staminaDmg: 20, reach: 1.6, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.6, weight: 45, arc: arc({ kind: 'diagonal', from: 'right' }),
    }),
    // #2 Torch swing: 24 (TERV 18) / 6 / 26, 30 fire + a burning 25 (over 4 s), poise 25, 1.8 m. A + R = 32 → fast.
    torch: Object.freeze({
      S: 24, A: 6, R: 26, dmg: 30, poise: 25, staminaDmg: 20, reach: 1.8, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'fire', step: 0.4, blade: 0.55, weight: 35, hand: 'off', burn: Object.freeze({ total: 25, frames: 240 }), lit: true,
      arc: arc({ kind: 'horizontal', from: 'left', deg: 100 }),
    }),
    // #3 Ignite a stack (a haystack / reeds within 8 m): 30 f kneeling; the stack burns 12 s, a 4 m fire circle 30 / s,
    // smoke 6 m (cover for both sides). No blade.
    ignite: Object.freeze({
      S: 30, A: 2, R: 30, dmg: 0, poise: 0, staminaDmg: 0, reach: 8, track: 8, parry: true, cls: 'fast', tele: 'average',
      type: 'fire', noHit: true, weight: 0, lit: true, trail: false,
      ignite: Object.freeze({ within: 8, frames: 720, r: 4, perSec: 30, smoke: 6 }), arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
    // #4 Ember throw: 28 / 4 / 30, 40 fire + a 1.5 m burning pool 2 s; 12 m; dodged by a roll. A + R = 34 → fast.
    embers: Object.freeze({
      S: 28, A: 4, R: 30, dmg: 40, poise: 25, staminaDmg: 20, reach: 12, track: 12, parry: false, signal: 8, cls: 'fast', tele: 'fast',
      type: 'fire', noHit: true, weight: 0, lit: true, range: Object.freeze([4, 12]),
      projectile: Object.freeze({ speed: 14, arc: 0.35, pool: Object.freeze({ r: 1.5, frames: 120, perSec: 20 }) }), arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
  }),
  torch: Object.freeze({ out: 90 }),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 5.5 }),
  death: Object.freeze({ despawn: 360 }),
  drover: Object.freeze({ of: null, night: 'sleep', light: 1.0, behind: true }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_club_guard', shout: 'br_shout' }),
});
