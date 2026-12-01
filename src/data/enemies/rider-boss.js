// The Shire's main boss: "a komp Lovasa" — the Black Rider at the Bucklebury Ferry (W-43a; TERV-2 6.1–6.6). Canon (FR
// I/5): after the hobbits crossed, a dark shape sniffed on the western landing; the Riders shun the water and go round
// by the Bridge. The fight, the lantern posts and the 30 % withdrawal are the TERV's own [értelmezés]; the name is
// descriptive ("a komp Lovasa"), NOT the Witch-king.
//
// It IS the W-25 / W-25b / W-25c Rider (src/data/enemies/rider.js: the figure, the clips, the senses, the fear, the
// life table — fire and the blades of Westernesse wear him down, every other blow 12 %; the dissolve, the empty cloak)
// with the TERV-2 6.1 Shire numbers (the user, TERV-2 14.4 #4: 1400 life, the slice's Rider 2000) and his own boss rows
// (6.4 phase 1 "Szimat", on foot). The AI is src/actors/ai/rider-boss.js (on top of src/actors/ai/rider.js); the arena
// src/areas/shire/boss-ferry.js (+ ferry-data.js). Phase 2 "Patadobogás" (mounted: #7–#12) and the withdrawal / the
// crossing / the return are W-43b's: `fight.phase2` below (the AI: src/actors/bosses/rider-boss-p2.js).
//
// Fields beyond the combat schema (read by rider-boss.js):
//   boss            true: the boss rules (enemy kind 'boss', no backstab / ambush — resolve.js, stealth)
//   fight.phase1     until (the life share where phase 1 ends: 65 %), the AI weights by distance (TERV 6.4 "MI-súlyok"),
//                   the compulsory cry at 85 % (once), the lantern rule (wait outside 5 s, then the cry), the ferry rule
//   fight.transition the 65 % transition: 120 f, untouchable except the mount window 40–100 f (fire × 1.5 there)
//   fight.retreat    the 30 % withdrawal (W-43b): life share; the reward of the withdrawal (TERV-2 3.8)
//   attacks.<row>.next / gap   #2's second blow follows after 0–`gap` f (the hiss of the delay)
//   attacks.lunge.hold         #4's grab: held `frames`, fear +`fear` at once, `perSec` damage while held
//   attacks.sweep.blind        #6: the mist thickens within `r` m for `frames`: the lock-on breaks (and stays off)
//   fight.phase2     W-43b, TERV-2 6.5 "Patadobogás" (65 → 30 %): mounted and on foot in turn — the rhythm, #7 the charge,
//                   #8 the lantern toppling (+ the burning puddle), #9 the passing cut, #10 the mist ring, #11 the black
//                   breath, #12 the dismount / 12 s on foot / the remount; #7–#9 are the W-41c mounted rows (`mounted`
//                   below: the same numbers as TERV-2 6.5 — charge 45/20/60 126, stomp 36/8/44 110, pass 30/10/40 88)
//   mounted          the W-41c mounted mode with the arena's numbers: the corridor is the whole arena (the arena's
//                   `may` bounds him), the horse back from a bolt after 10 s (the 12 s on foot)
import RIDER from './rider.js';

const arc = (o) => Object.freeze(o);

export default Object.freeze({
  ...RIDER,
  id: 'rider-boss',
  hu: 'a komp Lovasa',
  lore: 'A bakvári komp nyugati stégjén kuporgó fekete alak, aki a vízparton szimatolja a nyomot. A víztől irtózik, a lámpás-oszlopok fényébe magától nem lép. A tűz és a nyugathoni penge sebzi igazán.',
  ai: 'rider-boss',
  boss: true,
  tierLock: true, //       W-57: a boss is never thinned out (always tier A)
  hp: 1400, //             TERV-2 6.1 [B] (the user: 1400 in the Shire, 2000 the slice's Rider)
  stance: 100, //          7.7 s to regenerate
  poise: 80,
  // the life table of W-25b (rider.js `resolve`) with the Shire maximum: a torch hit 60 + its damage (≈ 95: the
  // TERV-2 6.6 damage check "≈ 95 / ütés tűz × 3"), a Westernesse blade 40 + its damage, any other blow 12 %
  resolve: Object.freeze({ ...RIDER.resolve, max: 1400 }),
  xp: 900, //              the full defeat (W-43b, at the return): TERV-2 3.8 "+900 tapasztalat"
  retreat: Object.freeze({ at: 0.3 }),
  // W-43b: the W-41c mounted mode in the arena — the "road" is the arena's axis (src/areas/shire/ferry-data.js ARENA_AXIS), the
  // corridor wide enough for the whole yard (the arena's `may` is the real bound); the horse back 10 s after a bolt
  mounted: Object.freeze({
    ...RIDER.mounted,
    maxOff: 40,
    // (the horse's chest a little nearer: in the yard the hero is met head-on, the horse's body (0.6 m) shoves him at
    // 0.95 m — the W-41c 1.5 m box could pass just ahead of a shoved hero [értelmezés])
    charge: Object.freeze({ ...RIDER.mounted.charge, reach: 1.1 }),
    horse: Object.freeze({ ...RIDER.mounted.horse, back: 600 }),
  }),
  attacks: Object.freeze({
    // #1 Sword cut: 30 / 6 / 30, 88, poise 50, 2.5 m, parryable (the sword drawn back, a metal hiss). A + R = 36 → fast.
    cut: Object.freeze({
      S: 30, A: 6, R: 30, dmg: 88, poise: 50, staminaDmg: 40, reach: 2.5, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.6, blade: 1.25, weight: 0, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'right' }),
    }),
    // #2 The double cut: 30 / 6 / 18 → (0–20 f delay, a soft hiss) → 30 / 8 / 38, 80 / 100, both parryable. The gap
    // between the blows (18 + 0–20 + 30 f) is a roll's room.
    double1: Object.freeze({
      S: 30, A: 6, R: 18, dmg: 80, poise: 50, staminaDmg: 40, reach: 2.5, track: 10, parry: true, cls: 'fast', tele: 'average',
      type: 'slash', step: 0.5, blade: 1.25, weight: 0, next: 'double2', gap: 20, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'right' }),
    }),
    double2: Object.freeze({
      S: 30, A: 8, R: 38, dmg: 100, poise: 50, staminaDmg: 40, reach: 2.5, track: 10, parry: true, cls: 'medium', tele: 'average',
      type: 'slash', step: 0.6, blade: 1.25, weight: 0, follow: true, arc: arc({ kind: 'diagonal', deg: 110, plane: 35, from: 'left' }),
    }),
    // #3 The two-handed downstroke: 40 / 8 / 45, 154, poise 100, 2.6 m, NOT parryable — the light cue (a cold flash deep
    // in the hood) at f20 [B: the TERV's "f24" left 16 f; D-20 wants 20 f before the active]. Hyper armour on the
    // wind-up (TERV-2 6.1). A + R = 53 → big.
    smash: Object.freeze({
      S: 40, A: 8, R: 45, dmg: 154, poise: 100, staminaDmg: 80, reach: 2.6, track: 12, parry: false, signal: 20, cls: 'big', tele: 'heavy',
      type: 'slash', heavy: true, step: 0.8, blade: 1.25, weight: 0, armor: Object.freeze({ from: 0, to: 39, poise: 60 }), arc: arc({ kind: 'vertical', from: 80, to: -35 }),
    }),
    // #4 The sniffing lunge (the canon picture: the crouching shape): he crouches and sniffs loudly (f0–30), then a low
    // creeping leap of up to 5 m: 30 + the GRAB (held 90 f: fear +30 at once, 20 / s) — not parryable, not blockable,
    // not dodged by crouching; the light cue at f14 (20 f before the active). A + R = 48 → big.
    lunge: Object.freeze({
      S: 34, A: 8, R: 40, dmg: 30, poise: 0, staminaDmg: 0, reach: 1.4, track: 12, parry: false, unblockable: true, signal: 14, cls: 'big', tele: 'average',
      type: 'slash', step: 3.6, stepFrom: 24, blade: 0.6, weight: 0, range: 5, minRange: 2.2, crouch: 30,
      hold: Object.freeze({ frames: 90, fear: 30, perSec: 20, dist: 0.9, pull: 0.2, throwReaction: 'knockdown' }),
      arc: arc({ kind: 'thrust', pitch: -10, len: 0.6 }),
    }),
    // #6 The cloak sweep: 24 / 10 / 30, 30, poise 25, 3 m, 120°, parryable; the mist thickens within 4 m for 3 s (the
    // lock-on breaks). A + R = 40 → medium.
    sweep: Object.freeze({
      S: 24, A: 10, R: 30, dmg: 30, poise: 25, staminaDmg: 20, reach: 3, track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'blunt', step: 0.3, blade: 1.4, weight: 0, arc: arc({ kind: 'horizontal', deg: 120, plane: 0, from: 'right' }),
      blind: Object.freeze({ r: 4, frames: 180 }),
    }),
  }),
  // #5 The cry (TERV-2 6.4: 30 / 60, fear +40 within 15 m; the hood to the sky). No hitbox — rider.js plays it.
  shriek: Object.freeze({ ...RIDER.shriek, S: 30, R: 60, fear: 40, radius: 15, min: 0, cooldown: 600 }),
  fight: Object.freeze({
    phase1: Object.freeze({
      until: 0.65,
      // TERV 6.4 "MI-súlyok" (per cent): far > 6 m · mid 2–6 m · near < 2 m
      far: Object.freeze({ lunge: 40, approach: 40, shriek: 20 }),
      mid: Object.freeze({ double1: 35, cut: 30, smash: 20, sweep: 15 }),
      near: Object.freeze({ sweep: 30, cut: 40, smash: 30 }),
      farFrom: 6,
      nearUnder: 2,
      shriekAt: 0.85, //     the cry is compulsory once below this
      think: 18, //          frames between two decisions when free (the approach is steered every frame)
      approachFrames: 70, // an "approach" pick walks this long before the next decision
      lanternWait: 300, //   the hero in a lit lantern circle: he waits outside 5 s, then cries (TERV 6.4)
      shelterWait: 300, //   the hero in the ferry house (the door is too low for him): the same
      ferryHold: 480, //     the hero on the ferry longer than 8 s: he hauls it to the landing by the rope (TERV 6.2)
      ferryPull: 60, //      the haul: 60 f, the hero stumbles
    }),
    // 65 %: the sharp cry, the horse comes galloping out of the mist on the approach road, he mounts (W-43b); 120 f
    // untouchable except the mount's frames 40–100, where a fire hit counts × 1.5 [B]
    transition: Object.freeze({ at: 0.65, frames: 120, window: Object.freeze([40, 100]), fireMul: 1.5 }),
    // W-43b, phase 2 "Patadobogás" (65 → 30 %, TERV-2 6.5): mounted and on foot in turn. The rhythm: #7 the charge →
    // #10 the mist ring (ends in a charge from elsewhere) → #7 → #12 the dismount (3 charges) → 12 s on foot (the phase-1
    // rows) → the remount (60 f, his body open to every blow) → again. #8 when a lit post stands within 3 m of him and
    // the hero by it; #9 the W-41c hunt's passing cut on the way; #11 the black breath all through the phase.
    phase2: Object.freeze({
      until: 0.3,
      charges: 3, //         #12: after 3 charges he gets off (the ring's charge counts)
      ringAfter: Object.freeze([1]), // #10 after these charges of a cycle (1: charge → ring → charge → charge → off)
      chargeFrom: 15, //     #7: the run-up 15–30 m (W-41c charge.range); nearer he rides off to a run-up point first
      chargeTo: 30,
      chargeGap: 150, //     frames between two charges at the least (the horse's turn and the hero's breath)
      runUpFrames: 300, //   a run-up that does not reach its distance in 5 s: the charge from where he is
      // #8 the lantern toppling: a lit post within `near` m of him, the hero within `heroNear` m of it → the rearing
      // stomp at the post; the post falls, a burning puddle `r` m for `frames` (40 / s fire — to him too)
      topple: Object.freeze({ near: 3, heroNear: 6, r: 2.5, frames: 180, perSec: 40 }),
      // #10 the mist ring: he gallops off into the mist (one of the arena's run-up points), 4–8 s unseen, the hoofbeats
      // only (positional), then from another point the charge (the hoofbeats `warn` f before he shows)
      ring: Object.freeze({ min: 240, max: 480, fade: 40, warn: 120, hoofEvery: 20, orbit: 24 }),
      // #11 the black breath: fear +6 / s within 4 m (6 m with both land posts out — L3 rides the ferry, beyond his
      // reach [értelmezés]); the athelas ends it for the fight (TERV-2 6.1 "athelas: a fekete lehelet megszűnik")
      breath: Object.freeze({ perSec: 6, r: 4, rDark: 6 }),
      // #12: 12 s on foot; then to the horse and up — the remount 60 f, his body open to every blow (TERV-2 6.5)
      foot: Object.freeze({ frames: 720, remount: 60 }),
      // a hero out of the horse's reach (the ferry, the stage's end, the house's door, the marsh) for `unreach` f: he
      // gets off (#12) — the foot rules (the haul, the wait) take over
      unreach: 300,
      // the 65 % transition's horse: out of the mist `from` m off, at a gallop; the mount at the window's start
      arrive: Object.freeze({ from: 9, frames: 36 }),
    }),
    // 30 %: the withdrawal north along the causeway "to the Bridge" (W-43b: shireRiderLife / shireRiderRetreated);
    // TERV-2 3.8: 600 xp, the ferry lantern (left-hand light), 2 smith's iron, treasure 120
    retreat: Object.freeze({ at: 0.3, reward: Object.freeze({ xp: 600, treasure: 120, smithIron: 2, gear: Object.freeze([]) }) }), // (the ferry lantern item: W-43b)
  }),
});
