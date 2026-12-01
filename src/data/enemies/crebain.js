// Ú-20, the crebain flock (W-51d; TERV-2b 4.2 #32, the Ú-20 sheet, 4.1 "Crebain csak Völgyzugoly felé", 4.5 "(+)
// crebain: bármely V-csapat fölött 1 csapat", 4.8 "Crebain: 1 instancolt draw, boid CPU ≤ 0,1 ms 30 madárig").
// Canon basis: the crebain out of Dunland, Saruman's spies, over Hollin in January 3019 (FR II/3: the company hides
// under the holly bushes). A flock farther north, in October 3018, on the Rivendell road is ours [értelmezés]; here
// the holly is a fern / a pine. The name "crebain" (plural; "crebain-csapat") [ellenőrizendő: HL — the TERV-2b form].
// It does NOT fight (src/actors/ai/crebain.js): a flock of 12–30 birds circling high (one instanced draw) with a SKY
// EYE on the ground — a 35 m circle (a faint dark patch in the 3/4 picture, its rim a little darker; it reddens as
// the birds take notice) + their cawing. The hero in it, not hidden, for 2 s on end → the ALARM: within 20 s a warg
// pack or an orc band comes (the area's hook `ctx.crebainArena.onAlarm`, else the nearest unaware group). Hidden:
// under a tree's crown / at a cliff's foot (the area's `shelter(x, z)`), in the smoke (the smoking tow), crouched in
// tall fern (the cover system's `hidden`). Shot (a throw / an arrow through a bird): one bird down → the alarm —
// unless 3 hits land within 0.5 s: the flock SCATTERS without a cry (+40 xp, the bestiary card) [értelmezés: the
// alarm of a single hit is held for that 0.5 s window].
// W-75: the arrows hit them — the bow's flying-target assist (src/combat/bow.js) lobs an arrow at the bird nearest the
// aim; one volley (the double shot II / III, the "rajzás", IJ-15's fan) counts as the same 0.5 s; 5 xp a bird is paid.
// The flock is an enemy of the actor world only for its life cycle (spawn, the alarm system, the kill credit): its
// fighter sits out of reach (no body, no lock-on, never hit by a blade; the figure hidden).
const F = Object.freeze;

export default F({
  id: 'crebain',
  hu: 'crebain-csapat',
  lore: 'Fekete varjak csapata, délről küldött kémek: magasan köröznek, és ami alattuk mozog, azt károgva jelentik. Fa koronája alatt, sziklafal tövében, füstben vagy a magas páfrányban lapulva nem vesznek észre. Egy lelőtt madár riasztja a csapatot — három egyszerre szétrebbenti.',
  ai: 'crebain',
  family: 'bird',
  role: 'scout',
  model: 'assets/characters/hero-ranger.glb', // (never shown: the figure is hidden; the hero's figure is loaded anyway)
  static: true,
  footIK: false,
  deathFall: false,
  bodyLife: false,
  noAmbush: true,
  hp: 20,
  stance: 0,
  poise: 0,
  height: 0.4,
  radius: 0.2,
  turnDeg: 0,
  res: F({ slash: 1, pierce: 1, blunt: 1, fire: 1, westernesse: 1 }),
  xp: 40, //          the scatter (TERV "a csapat szétrebbentése +40 tap."); 5 / bird shot: `flock.birdXp`
  attacks: F({}),
  flock: F({
    birds: 18, //     TERV 12–30 (spawn option `birds`)
    min: 12,
    max: 30,
    birdHp: 20,
    birdXp: 5,
    height: 6, //     the flock's height over the ground (m; higher would put the birds into the 3/4 camera's face)
    spread: 4.5, //   the birds' orbit radius round the flock's centre (m)
    speed: 3.2, //    the flock's drift along its beat (m/s)
    wander: 18, //    its beat: a circle of this radius round its home (m)
    sight: 35, //     TERV "35 m sugarú kör a talajon"
    see: 120, //      TERV "2 s folyamatos látás → riasztás"
    decay: 2, //      the notice meter falls this fast out of sight (per frame; continuous sight is what counts)
    call: 1200, //    TERV "20 s-on belül +1 varg-falka vagy ork-csapat": the summoned group's run-in budget
    summonR: F({ beasts: 150, others: 90 }), // the nearest unaware group within this (a warg runs 150 m in ~17 s)
    follow: 1200, //  after an alarm it circles over the hero this long (cawing), then back to its beat
    rearm: 1800, //   frames after an alarm before it can raise another
    followSpeed: 6,
    // TERV "ugyanabban a 0,5 s-ban 3 nyíl (artDoubleShot III / IJ-15)"; W-75 [értelmezés]: ONE volley (a double shot
    // II / III, the "rajzás", the IJ-15 fan) counts as the same 0.5 s — its hits add up while its arrows are still on
    // the string or in the air (the held alarm waits for them, at most `burstHold` f more)
    scatter: F({ hits: 3, window: 30, burstHold: 150 }),
    birdR: 0.45, //   a bird's hit sphere for a projectile (m)
  }),
  clips: F({ death: 'rest_bind' }),
});
