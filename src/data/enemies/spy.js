// The southern spy (W-41d; TERV-2b 4.3 Ú-9 "déli kém") [értelmezés: modelled on the "squint-eyed southerner", Saruman's
// spy at Bree (FR I/9–11); in the Shire our own]. An ALARM-RAISER, not a fighter: once it has seen the hero (14 m, 2 s of
// unbroken sight) it RUNS for the nearest drover band and SIGNALS with its lantern — a flare seen from 60 m in fog or
// at night; within 20 s a band comes to the signal and the Black Rider (if he walks this zone) draws 20 m nearer on his
// sniffing beat. Counterplay (TERV-2b): the ambush, the dagger thrown into the signal's startup (a flinch → no signal,
// the lantern must be lit again), the decoy stone III (2 s confused), stlTrack (the spy on the map — `spy: true`),
// artPinShot (W-17e: the `combat:pin` hook). Zone-wise one, by day (M03, M07, M09, M12; P-H6 with two hounds).
// Model: the brigand archer's figure (assets/characters/brigand-archer.glb — the hooded southerner; the TERV's "útonálló-
// rig") with its mantle recoloured DARK GREEN at runtime (src/actors/ai/spy.js; no new figure — the coordinator's
// decision), the hunting knife in the right hand and the short bow on the left.
// Format: the brigand family's (src/data/enemies/brigand-knife.js / brigand-archer.js; the AI is the brigand family's
// with the spy's own mode machine on top: src/actors/ai/spy.js).
//
// Deviations from the TERV-2b 4.3 table (the shared rules and the reused clips):
//   bash (#1 the dagger)  S 18 → 24 (D-21 fast minimum); the clip is the brigand knife man's jab (24 / 4 / 18 + 6 held)
//   shoot (#2 the bow)    S 30 → 36: the brigand archer's snap-shot clip draws for 36 f (the release is at its S);
//                         R 24 → 44: an arrow hits through its archer's running shot (src/actors/brigand/arrows.js —
//                         the archer "follows its arrow"), so the recovery must outlast the flight (18 m ≈ 42 f)
// (The row names follow the brigand archer AI: `shoot` in the band, `bash` when cornered.)
//
// The spy's own numbers (`spy`, read by src/actors/ai/spy.js):
//   notice   range m / half cone ° / frames of unbroken sight before it knows the hero (TERV: 14 m, 2 s)
//   flee     run speed m/s (TERV 6.5: faster than the hero's jog, slower than his sprint); the hero at least `minDist` m
//            away and `minRun` frames run → it stops to signal; `bandR`: the bands it runs for (m)
//   signal   the lantern: the startup S (the lantern lifted and unshuttered — a flinch inside it = no signal), A / R,
//            `lit` frames the flare burns, `relight` frames to light the lantern again after an interrupted signal;
//            `summonR` the bands that come (m), `come` frames they have to arrive, `riderPull` m the Rider's beat moves
//   stone    the decoy stone's level needed (III) and the confusion's frames (TERV-2b 3.4: "kémet 2 s-ig megzavar")
//   pin      artPinShot's anchor shot (TERV-2b 3.3 #13 III: 120 f) — when a `combat:pin` reaches it
//   cloak    the runtime recolour: the mantle's paint (sRGB) ± tol and above `minY` m → the dark green
const arc = (o) => Object.freeze(o);

export default Object.freeze({
  id: 'spy',
  hu: 'déli kém',
  lore: 'Kancsal szemű, sötétzöld köpenyes idegen délről, aki a Megye útjait figyeli. Nem harcol szívesen: ha meglát, elfut a legközelebbi bandához, és a lámpásával jelez. Ha a jelzés előtt megzavarod, nem hív segítséget.',
  ai: 'spy',
  family: 'brigand',
  role: 'archer',
  tokenKind: 'ranged',
  spy: true,
  model: 'assets/characters/brigand-archer.glb',
  weapons: Object.freeze({ main: 'assets/props/weapons/hunting-knife.glb', off: 'assets/props/weapons/brigand-bow.glb', bow: true }),
  surface: 'flesh',
  footIK: true,
  hp: 160,
  stance: 20,
  poise: 10,
  height: 1.76,
  radius: 0.32,
  turnDeg: 320,
  // TERV-2b 4.3: V / Sz / Zú / T / Ny × 1.0 / 1.0 / 1.0 / 1.2 / 1.0
  res: Object.freeze({ slash: 1.0, pierce: 1.0, blunt: 1.0, fire: 1.2, westernesse: 1.0 }),
  move: Object.freeze({ walk: 1.6, combat: 2.2, charge: 4.2 }),
  xp: 30,
  attacks: Object.freeze({
    // #1 The dagger: 24 / 4 / 24 (TERV 18 → 24, D-21), 40, poise 25, 1.3 m, parryable. A + R = 28 → fast.
    bash: Object.freeze({
      S: 24, A: 4, R: 24, dmg: 40, poise: 25, staminaDmg: 20, reach: 1.3, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.5, blade: 0.3, weight: 10, arc: arc({ kind: 'thrust', pitch: -4, len: 0.35 }),
    }),
    // #2 The short bow: the draw 36 f (TERV 30 → 36, the clip), R 44 (TERV 24: the arrow's flight), the arrow 50, poise 25, 3–18 m, rollable, never parried
    // (an arrow); the glint on the head at f16 (D-20).
    shoot: Object.freeze({
      S: 36, A: 1, R: 44, dmg: 50, poise: 25, staminaDmg: 20, reach: 0.01, range: 18, minRange: 3, track: 10, parry: false, cls: 'medium', tele: 'average', signal: 16,
      type: 'pierce', step: 0, blade: 0.01, weight: 0, noHit: true, arrow: true, trail: false, arc: arc({ kind: 'thrust', pitch: 0, len: 0.01 }),
    }),
  }),
  ranged: Object.freeze({ keep: Object.freeze([8, 14]), flee: 6, bashWithin: 1.8, speed: 26, gravity: 3.0, lead: 0.5, behind: 4, maxFlight: 150, radius: 0.32 }),
  spy: Object.freeze({
    notice: Object.freeze({ range: 14, halfDeg: 55, frames: 120 }),
    flee: Object.freeze({ speed: 6.5, minDist: 9, minRun: 45, bandR: 90, arrive: 5 }),
    // the signal: the clips' placeholder (a vertical swing: the lantern arm lifted high through the startup)
    signal: Object.freeze({ S: 40, A: 2, R: 30, lit: 360, relight: 240, summonR: 70, come: 1200, riderPull: 20 }),
    stone: Object.freeze({ level: 3, frames: 120 }),
    pin: Object.freeze({ frames: 120 }),
    lose: 600, //      frames without seeing the hero in the flight → it gives up and goes home (forgets him)
    cloak: Object.freeze({ from: Object.freeze([0x4e, 0x4a, 0x33]), tol: 16, minY: 1.0, to: Object.freeze([0x2b, 0x40, 0x27]) }),
  }),
  bands: Object.freeze({ think: 24, faceDeg: 20, circle: 10 }),
  death: Object.freeze({ despawn: 360 }),
  clips: Object.freeze({ flinch: 'bd_common_flinch_f', flinchBack: 'bd_common_flinch_b', flinchLeft: 'bd_common_flinch_l', flinchRight: 'bd_common_flinch_r', broken: 'bd_common_broken', riposted: 'bd_common_riposted', backstabbed: 'bd_common_backstabbed', guard: 'br_bow_guard', carry: 'br_bow_carry', shout: 'br_shout' }),
});
