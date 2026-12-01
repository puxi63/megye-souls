// The Black Rider (W-25; TERV 6.7, K-14, E-50; D-11: not killable). In the slice he walks the East Road ON FOOT, his
// black horse standing at the roadside (R12: no horse rig yet — the mounted charge comes later). A hiding, wandering
// threat: fighting him is possible but costly. Canon (FR I/3–4, I/11–12): a tall black-cloaked, hooded figure with no
// face to be seen, who sniffs the air for his quarry, rides a black horse, and whose presence brings dread; fire and
// the blades of Westernesse hurt them. "Fekete Lovas" is a title (no personal name in the UI — TERV 6.7). The numbers
// are the TERV's; everything not in TERV 6.7 is marked [értelmezés].
// Enemy data format: src/combat/schema.js (data-lint / punish-lint check `attacks`).
//
// Fields beyond the combat schema (read by src/actors/ai/rider.js):
//   resolve     "elszántság" instead of HP (D-11): the fighter's hp mirrors it; at 0 he walks off to his horse and
//               rides away, not to return that day. `cut` = what a hit takes off (TERV 6.7).
//   senses      the scent cone (upwind, its reach × the field's wind strength), sight by day / at night, the ditch.
//   fear        the dread he spreads (src/actors/rider/fear.js: TERV 4.7 "Félelem").
//   shriek      #3 the cry (an action without a hitbox: the fear burst).
//   sniff       the sniffing stop (the hiding window).
//   patrol      walking speeds, how often he stops to sniff, how long he searches.
//   mounted     W-41c: the mounted mode (TERV-2 5.3 Ú-3) — speeds, the road, the charge / passing cut / stomp rows.
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'rider',
  hu: 'Fekete Lovas',
  lore: 'Fekete köpenyes, csuklyás alak, aki az utat járja; arcát senki sem látja. Szimatolva keresi, akit üldöz, és aki a közelébe kerül, azt rettegés fogja el. Kard alig árt neki, a tűz és a nyugathoni penge inkább; legyőzni csak nagy áron lehet.',
  ai: 'rider',
  family: 'rider',
  model: 'assets/characters/rider.glb',
  surface: 'flesh',
  footIK: true,
  deathFall: false, // never falls as a body: defeated, his shape dissolves (W-25b)
  hp: 2000, //              W-25b: his life (the TERV 6.7 resolve of 600 made a real, very long life; see `resolve`)
  stance: 120, //           [értelmezés] hard to break: only a long fight stance-breaks him
  poise: 90, //             [értelmezés] heavy blows only flinch him
  height: 2.1,
  radius: 0.42,
  turnDeg: 240,
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.0, westernesse: 1.0 }), // the resolve has its own table
  move: Object.freeze({ walk: 1.25, combat: 1.7, charge: 4.0 }),
  xp: 900, //               W-25b: a big reward (≈ 5 levels for an early hero) + the drops (data/drops.js rider)
  // TERV 6.7: torso r 0.38, head r 0.2 (root space, the feet point, facing −z)
  hurtbox: Object.freeze([
    Object.freeze({ part: 'legs', a: [0, 0.3, 0], b: [0, 0.95, 0], r: 0.32 }),
    Object.freeze({ part: 'torso', a: [0, 1.1, 0], b: [0, 1.6, 0], r: 0.38 }),
    Object.freeze({ part: 'head', a: [0, 1.88, -0.03], b: [0, 1.88, -0.03], r: 0.2 }),
  ]),
  attacks: Object.freeze({
    // #1 Sword cut: 30 / 6 / 30, 125 (W-25b: TERV 90 → heavier), the long straight sword (2.5 m), parryable. A + R = 36 → fast.
    slash: Object.freeze({
      S: 30, A: 6, R: 30, dmg: 125, poise: 50, staminaDmg: 40, reach: 2.5, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.6, blade: 1.25, weight: 55, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'right' }),
    }),
    // #2 Two-handed downstroke: 40 / 8 / 45, 220 (W-25b: TERV 160 → heavier), NOT parryable (the glow 20 f before: signal 20). A + R = 53 → big.
    smash: Object.freeze({
      S: 40, A: 8, R: 45, dmg: 220, poise: 100, staminaDmg: 80, reach: 2.6, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 20,
      type: 'slash', heavy: true, step: 0.8, blade: 1.25, weight: 30, arc: arc({ kind: 'vertical', from: 80, to: -35 }),
    }),
  }),
  // #3 The cry (TERV 6.7 "kiáltás 30 / 60"): a piercing cry at S that adds 40 fear within 15 m [értelmezés: the same
  // cry that drives the hobbits to the ground in FR I/11]. No hitbox. Only when the hero is 3.5–15 m away, ≥ 9 s apart.
  shriek: Object.freeze({ S: 30, R: 60, fear: 40, radius: 15, min: 3.5, cooldown: 540, weight: 25 }),
  // W-25b: his LIFE (the W-25 resolve made a real one; the user, 2026-11-19: "le lehessen győzni, csak nagyon nehéz,
  // az elején szinte esélyed sincs"). A hit takes off: a torch hit 60 + its damage, the flame sweep 90 + its damage,
  // any other fire 30 + its damage, a Westernesse blade 40 + its damage, any other blow only 12 % of its damage
  // [értelmezés: fire and the blades of Westernesse hurt the Nazgûl, FR I/12, II/1]. Shown on the enemy's bar.
  resolve: Object.freeze({ max: 2000, torch: 60, flameSweep: 90, fire: 30, fireShare: 1.0, westernesse: 40, westernesseShare: 1.0, otherShare: 0.12 }),
  // W-25b: defeated — the shape fades over `fade` f, the empty cloak is laid down at `cloakAt` (src/actors/rider/cloak.js)
  defeat: Object.freeze({ fade: 150, cloakAt: 70 }),
  // W-25c (the user, 2026-11-19): once, at 30 % of his life, he withdraws (cries, rides off) and comes back the next day
  // with the life he has left [értelmezés: as the Nine draw off at Weathertop when Frodo strikes, FR I/11]
  retreat: Object.freeze({ at: 0.3 }),
  senses: Object.freeze({
    scent: 20, //            m along the wind into it (× the wind strength, clamped below)
    scentHalfDeg: 32, //     the cone's half angle [értelmezés]
    scentWind: Object.freeze([0.6, 1.4]), // the wind strength's effect on the reach (calm mist → gusts)
    scentDitch: 0.35, //     crouched in the ditch the scent reaches this share (the wind passes over) [értelmezés]
    scentNear: 3, //         within this he smells you in any direction [értelmezés]
    sightDay: 8,
    sightNight: 16,
    sightHalfDeg: 55,
    sightCrouch: 0.6, //     crouched: × this
    ditchSight: 2.5, //      crouched in the ditch: unseen beyond this
    sense: 12, //            [értelmezés] within this (any direction) he grows uneasy: he stops to sniff at once
    sightFog: 10, //         W-41c (TERV-2 5.3): in fog (the area's world.fog()) he sees this far
  }),
  // The dread (TERV 4.7 "Félelem"): +4 / s within 15 m, +10 / s within 6 m (the cry +40); decay −8 / s, −20 / s at a
  // fire; full → "rettegés" 120 f: no attacks, the roll × 0.8, the sprint at most 4 m/s. Remedy: fire, athelas.
  fear: Object.freeze({ far: 15, farRate: 4, near: 6, nearRate: 10, decay: 8, fireDecay: 20, dread: 120, after: 60, rollMul: 0.8, sprintMax: 4 }),
  sniff: Object.freeze({ frames: 60, every: Object.freeze([420, 780]), turnDeg: 50 }),
  patrol: Object.freeze({ searchFrames: 600, lostFrames: 360, leash: 6 }),
  flee: Object.freeze({ speed: 4.2, fade: 110 }),
  // W-41c (TERV-2 5.3 Ú-3): the same Rider ON HORSEBACK (src/actors/ai/rider-mounted.js; the horse's rig:
  // src/actors/rider/horse-rig.js + horse-gait.js, assets/anims/horse/gaits.json). Road-bound (≤ maxOff m from the road
  // axis, never over a hedge, water or a ditch), turns at 90°/s. On horseback the rider's body (2.2–3.2 m) is reached
  // only by a jump attack, a charged blow, a throw or fire; every other blow hits the horse (no life lost) [értelmezés,
  // TERV-2 5.3]. Two fire hits on the horse within 6 s: it rears and bolts, the Rider dismounts (#6), the horse comes
  // back after 20 s. The rows below are not in `attacks` (the foot AI never picks them); they pass the same lints.
  mounted: Object.freeze({
    move: Object.freeze({ walk: 2.0, trot: 5.0, gallop: 12.0, turnDeg: 90, accel: 7, brake: 10 }),
    maxOff: 3, //             m from the road axis
    height: 3.2, //            the lock-on height (> 3 m: the camera's big-target +2 m, TERV-2 1.2)
    radius: 0.6, //            the body capsule on horseback (the horse's barrel) [értelmezés]
    seat: 0.62, //             the rider's feet point above the saddle's top (his seated hips on the saddle)
    sightFog: 10, //           TERV-2 5.3: in fog he sees 10 m (day 8, night 16 as on foot)
    sniffEvery: Object.freeze([480, 900]),
    shriekEvery: 540,
    // #2 the charge: 15–30 m along a straight run; the hoofbeats from `telegraph` f before the contact, the horse rears
    // first (`rear` f); the horse's chest is the hitbox (`reach` m in front, `width` m across); NOT parryable, thrown flat
    charge: Object.freeze({
      S: 45, A: 20, R: 60, dmg: 126, poise: 100, staminaDmg: 100, reach: 1.5, width: 1.3, track: 12, parry: false, cls: 'big', tele: 'heavy', signal: 25,
      type: 'blunt', react: 'knockdown', knock: 'charged', step: 0, weight: 0, trail: false, range: Object.freeze([15, 30]), cone: 20, rear: 50, telegraph: 120, cooldown: 480,
    }),
    // #3 the passing cut: the long sword swept back along the horse's right side at head height — `high`: crouched, it
    // passes over the hero (the blade's lowest point `low` m above the ground); parryable
    pass: Object.freeze({
      S: 30, A: 10, R: 40, dmg: 88, poise: 50, staminaDmg: 40, reach: 2.6, track: 12, parry: true, cls: 'big', tele: 'average',
      type: 'slash', high: true, low: 1.25, step: 0, weight: 0, trail: true,
    }),
    // #4 the rearing stomp: the front hooves come down at S (the hit `reach` m in front) and the dust ring of `ring` m
    stomp: Object.freeze({
      S: 36, A: 8, R: 44, dmg: 110, poise: 100, staminaDmg: 80, reach: 1.8, track: 12, parry: false, cls: 'big', tele: 'average', signal: 16,
      type: 'blunt', react: 'knockdown', knock: 'charged', ring: 1.8, step: 0, weight: 0, trail: false, within: 2.4,
    }),
    // #6 the dismount: when the hero stays near the road for `after` f but the horse cannot reach him (a hedge between)
    dismount: Object.freeze({ frames: 50, after: 600, near: 25 }),
    // the horse-hit [értelmezés]: `fireHits` fire hits within `within` f → it rears and bolts (`bolt` f), back after `back` f
    horse: Object.freeze({ fireHits: 2, within: 360, bolt: 90, back: 1200, boltSpeed: 12 }),
    // ME-R4 (the M12 causeway): `passes` gallops end to end, one every `every` f, then he rides off
    beat: Object.freeze({ passes: 3, every: 2400 }),
  }),
  death: Object.freeze({ despawn: 1 }),
  sounds: Object.freeze({ bank: 'assets/audio/sfx/rider/rider.json' }),
  clips: Object.freeze({
    flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r',
    broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed',
    shriek: 'rider_shriek', death: 'rider_shriek', sniff: 'rider_sniff', carry: 'rider_carry', guard: 'rider_guard',
  }),
});
