// The training dummy of the sandbox (TERV 4.10, D-44): a straw-stuffed sackcloth figure bound to a wooden post that
// swivels — infinite HP, a stance bar that only the debug view shows, and a "strikes back" mode with a marked 30-frame
// blow. Enemy data format: src/combat/schema.js (qa/combat/data-lint.mjs and punish-lint.mjs check this file).
//
// Fields beyond the combat schema (read by src/actors/**, W-08a):
//   ai        the AI module of src/actors/ai/ (registry `ai`; here 'dummy')
//   model     the character GLB (W-03 figbake)
//   static    true: never walks (the post); turning only (turnDeg)
//   modes     the AI modes the sandbox cycles with F4 (passive / counter / attack); `mode` = the default
//   clips     the animation of each action: reactions from the W-04 humanoid27 set; an attack without a clip of its
//             own gets the procedural placeholder swing of src/actors/actor.js until clips exist
//   footIK    false: the feet hang on the post
//   weight    an attack's AI weight in 'attack' mode
export default Object.freeze({
  id: 'dummy',
  hu: 'edzőbábu',
  ai: 'dummy',
  model: 'assets/characters/dummy.glb',
  static: true,
  footIK: false,
  hp: 320,
  infiniteHp: true,
  stance: 45,
  poise: 20,
  height: 1.8,
  radius: 0.35,
  turnDeg: 180,
  res: Object.freeze({ slash: 1.0, pierce: 0.8, blunt: 1.25, fire: 1.2, westernesse: 1.0 }),
  modes: Object.freeze(['counter', 'attack', 'passive']),
  mode: 'counter',
  // "Strikes back" (TERV 4.10): the 30 f marked blow. A + R = 30 → fast (TERV 6 intro).
  attacks: Object.freeze({
    counter: Object.freeze({
      S: 30, A: 6, R: 24, dmg: 62, poise: 25, staminaDmg: 20, reach: 2.0, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', arc: Object.freeze({ kind: 'diagonal', deg: 100, plane: 35, from: 'right' }), weight: 3,
    }),
    // A slow overhead blow for the 'attack' mode. A + R = 48 → big: every weapon class punishes it through a roll.
    overhead: Object.freeze({
      S: 42, A: 8, R: 40, dmg: 120, poise: 50, staminaDmg: 40, reach: 2.2, track: 12, parry: true, cls: 'big', tele: 'heavy',
      type: 'blunt', heavy: true, arc: Object.freeze({ kind: 'vertical', from: 80, to: -30 }), weight: 1,
    }),
  }),
  clips: Object.freeze({ flinch: 'hit_front', broken: 'hit_head', death: 'death', idle: null }),
});
