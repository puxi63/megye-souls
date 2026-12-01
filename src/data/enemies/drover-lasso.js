// Ú-7, the lasso drover (W-41b; TERV-2b 4.3) [értelmezés]: the brigand rig, its own figure with a coil of rope over the
// shoulder (assets/characters/drover-lasso.glb), a short cudgel (the brigand club prop), its own clips (dr_lasso_*).
// The lasso is the band's combo opener: it sets its companions (the fork man, the cudgel man) to the FRONT, casts the
// noose, and a caught hero is dragged towards it for 60 f without a roll while a companion strikes (#3) — so one
// lasso man per band and a 10 s cooldown.
// TERV-2b → data: HP / stance / poise 220 / 30 / 20; fire × 1.2. Fields: see drover-fork.js; beyond them:
//   attacks.lasso.catch   { frames (held), pull (m/s), mash (frames off per press of roll / light / heavy), knife
//                          (frames off a dagger's light: the rope cut), cooldown, perBand } — src/actors/drover/lasso.js
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'drover-lasso',
  hu: 'pányvás hajcsár',
  lore: 'Szekérhajtó idegen, vállán kötéltekercs, kezében rövid bunkó. Ha a kötél kétszer megpördül a feje fölött, gurulj: aki hurokba kerül, azt magához rántja, és a társai lecsapnak rá. Csapatonként csak egy ilyen jár.',
  ai: 'drover',
  family: 'brigand',
  role: 'medium',
  model: 'assets/characters/drover-lasso.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/brigand-club.glb' }),
  surface: 'flesh',
  footIK: true,
  hp: 220,
  stance: 30,
  poise: 20,
  height: 1.78,
  radius: 0.35,
  turnDeg: 300,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.4, combat: 1.8, charge: 4.2 }),
  xp: 26,
  attacks: Object.freeze({
    // #1 Cudgel blow: 22 → 24 (D-21) / 6 / 28, 50, poise 25, 1.5 m. A + R = 34 → fast.
    club: Object.freeze({
      S: 24, A: 6, R: 28, dmg: 50, poise: 25, staminaDmg: 20, reach: 1.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'blunt', step: 0.45, blade: 0.7, weight: 50, arc: arc({ kind: 'diagonal', from: 'right' }),
    }),
    // #2 Lasso: 34 / 6 / 34, 0 damage + caught 60 f (pulled at 1.5 m/s; −8 f per press, a dagger's cut −30 f); 8 m;
    // dodged by a roll, NOT parryable (the telegraph: the noose whirls twice over the head, a whistle 30 f).
    // A + R = 40 → medium.
    lasso: Object.freeze({
      S: 34, A: 6, R: 34, dmg: 0, poise: 0, staminaDmg: 0, reach: 8, track: 12, parry: false, signal: 14, cls: 'medium', tele: 'average',
      type: 'blunt', noHit: true, weight: 0, trail: false, range: Object.freeze([2.5, 8]),
      catch: Object.freeze({ frames: 60, pull: 1.5, mash: 8, knife: 30, cooldown: 600, perBand: 1, spinFrom: 4, spins: 2 }),
      arc: arc({ kind: 'vertical', pitch: 0 }),
    }),
  }),
  bands: Object.freeze({ think: 18, faceDeg: 30, circle: 5.0 }),
  death: Object.freeze({ despawn: 360 }),
  drover: Object.freeze({ of: null, night: 'sleep', behind: true }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_club_guard', shout: 'br_shout' }),
});
