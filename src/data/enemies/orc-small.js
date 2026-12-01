// The small orc (W-13e; K-48 ork-portyázók: "kis ork — gyors, tőr / szablya"). Canon basis: the orcs of the Misty
// Mountains that roam into Eriador [értelmezés: a raiding band, TERV K-48]; orcs hate the Sun and go by night
// (The Hobbit ch. 4, TT III/3) — the user (2026-11-19): the small ones and the archers may be out by day too, they
// endure it [értelmezés]. Swart, squat, crook-legged, long-armed (TT III/3) — they must read differently from the
// brigands: hunched, quick, scuttling. The name "kis ork" is descriptive (names.js DESCRIPTIVE).
// Format: see brigand-knife.js (the orcs run on the brigand family's AI through src/actors/ai/orc.js); beyond it:
//   sun          'flee' (breaks off and retreats to its band's lair in daylight) | 'endure' (fights on by day)
//   sunWeak      'endure' types are weaker in daylight: { dmg, poiseDmg, recovery, poise, move } multipliers (orc.js)
//   skitter      the hit-and-run hop: after one of its own blows ends, with `chance` a back hop (the dodge row) —
//                { chance, within } (only when the hero is within `within` m)
//   dodge.back   it only ever hops backwards (it scuttles away rather than sidesteps)
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'orc-small',
  hu: 'kis ork',
  lore: 'Ködhegységi ork, a portyázó csapat fürge katonája: görnyedten, csámpás lábon szalad, és rövid görbe kardjával egymás után háromszor is lecsap. Megüt, aztán visszaugrik, és újra nekiront. A napfényt gyűlöli, de a kisebbek nappal is kóborolnak.',
  ai: 'orc',
  family: 'orc',
  role: 'light',
  model: 'assets/characters/orc-small.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/orc-scimitar.glb' }),
  surface: 'flesh', //   living flesh: blood — TERV 4.9
  footIK: true,
  sun: 'endure',
  // weaker by day (the user, 2026-11-19): × damage, × poise damage dealt, × recovery frames, × own poise, × movement
  sunWeak: Object.freeze({ dmg: 0.8, poiseDmg: 0.75, recovery: 1.2, poise: 0.6, move: 0.85 }),
  hp: 130,
  stance: 18,
  poise: 8,
  height: 1.52,
  radius: 0.33,
  turnDeg: 320,
  res: Object.freeze({ slash: 1.1, pierce: 1.05, blunt: 1.0, fire: 1.3, westernesse: 1.15 }),
  move: Object.freeze({ walk: 1.6, combat: 2.7, charge: 5.0 }),
  xp: 16,
  attacks: Object.freeze({
    // #1 Hack: 24 / 5 / 20, 32, 1.6 m — a quick diagonal chop; the scimitar cocked over the shoulder, the head ducks.
    hack: Object.freeze({
      S: 24, A: 5, R: 20, dmg: 32, poise: 25, staminaDmg: 20, reach: 1.6, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.6, blade: 0.6, weight: 30, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'right' }),
    }),
    // #2 Frenzy: three blows in a row (26 / 4 / 12 → 24 / 4 / 12 → 24 / 4 / 30): a cut, a backhand, a stab. The orc
    // crouches and snarls before the first (the telegraph); the third leaves it open (A + R = 34).
    frenzy1: Object.freeze({
      S: 26, A: 4, R: 12, dmg: 24, poise: 25, staminaDmg: 20, reach: 1.6, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.6, weight: 22, next: 'frenzy2', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'right' }),
    }),
    frenzy2: Object.freeze({
      S: 24, A: 4, R: 12, dmg: 24, poise: 25, staminaDmg: 20, reach: 1.6, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'slash', step: 0.45, blade: 0.6, weight: 0, follow: true, next: 'frenzy3', arc: arc({ kind: 'diagonal', deg: 100, plane: 30, from: 'left' }),
    }),
    frenzy3: Object.freeze({
      S: 24, A: 4, R: 30, dmg: 30, poise: 25, staminaDmg: 20, reach: 1.5, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.5, blade: 0.6, weight: 0, follow: true, arc: arc({ kind: 'thrust', pitch: -6, len: 0.4 }),
    }),
    // #3 Leap: from 3.2–5.6 m a hop into a downward cut (36 / 6 / 44, 48, poise 50). A + R = 50 → big: roll, punish.
    leap: Object.freeze({
      S: 36, A: 6, R: 44, dmg: 48, poise: 50, staminaDmg: 40, reach: 1.5, range: 5.6, minRange: 3.2, track: 10, parry: true, cls: 'big', tele: 'average',
      type: 'slash', step: 3.4, blade: 0.6, weight: 22, arc: arc({ kind: 'vertical', from: 75, to: -35 }),
    }),
  }),
  // the back hop when the hero's blow comes (30 %, 2.0 m, i-frames 3–11)
  dodge: Object.freeze({ chance: 0.3, frames: 22, dist: 2.0, iframes: Object.freeze([3, 11]), cooldown: 100, within: 2.4, back: true }),
  skitter: Object.freeze({ chance: 0.5, within: 2.4 }),
  flank: true,
  bands: Object.freeze({ think: 16, faceDeg: 30, circle: 3.0 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'or_small_guard', carry: 'or_small_carry', dodgeL: 'or_hop_b', dodgeR: 'or_hop_b', dodgeB: 'or_hop_b', shout: 'or_shout' }),
});
