// Hit feel (TERV 4.9; pillar 1: "tömör, súlyos ütés — minden találat egyetlen kockán: hitstop + rázkódás + hang +
// szikra/por + rezgés"). W-06 built the event plumbing here; W-10 owns the file now and directs every layer of a hit
// from this one place, so that they all start in the same simulation step.
//
// Every contact is resolved at STEP_ORDER.hit (700, resolve.js: damage, hitstop, the victim's shake) and published as
// 'combat:hit'. This system (STEP_ORDER.events = 900, before the camera at 950) queues the hits and in its step starts,
// per hit and on the contact frame:
//   camera   'camera:trauma' { kind, player } (dealt light / heavy / charged / critical, taken light / heavy, stance
//            break) and 'camera:punch' (heavy / charged / critical; JK-19)
//   rumble   W-02's RUMBLE table (hitLight … critical, damageTaken); a kill or a stance break plays the next class up
//   flash    the victim's emissive flash (src/fx/flash.js: 6 f, heavier = brighter and longer, stance break white 10 f),
//            the hero's damage vignette
//   FX       the contact flare + cut line, and the particles of the victim's surface — cold dust on the undead, chaff
//            on the straw dummy, blood only on living men, sparks on metal and stone — thrown along the blade's motion
//            (src/fx/particles.js), decals (src/fx/decals.js), the dust ring at a stance break / kill
//   sound    layer 2 impact by material pair, layer 3 sub (heavy / charged / critical, every blunt hit, deeper on a
//            kill), layer 4 vocal (30 % on light hits, always at a stance break) (src/audio/sfx.js)
//   body     a hip-spring kick on the victim along the blow (W-04 anim.hipKick) — pose only, no timing
//   'combat:feel'  the summary (same frame as the contact: QA "0 f difference")
// Outside the hits it also plays: layer 1 swoosh at the 'swish' phase (S − 2) and arms the blade trail
// (src/fx/trail.js: the swept hitbox, active frames + 5 f, clipped at walls); the wall catch ('combat:wallCatch':
// sparks + ring + scratch, no bounce); the roll's rustle; the refused press at 0 stamina; the stance warning under
// 25 % (1 Hz sway + bone creak, JK-19b); the barrow-wight's cues ('wight:cue') through the same mix; the reverb send
// by camera zone (barrow corridors: RT60 0.8 s). W-17c: the special weapons and the items from their own bank
// (assets/audio/sfx/weapons, tools/animedit/gen/weapon-sfx.mjs) — the brittle sword's crack and its shattering (metal
// shards), the flame sweep's roar and embers along the sweep, the torch raised, the tinderbox strikes and the flame
// catching, the flask's gulp and the athelas rustle, the green herbal glints on a heal (the existing particle program:
// only new presets) — every one on its event's frame or a fixed offset from its action's start.
//
// W-10c (K-42, KUTATAS-harc-elvezet.md): on top of that — a DIRECTIONAL camera kick on every hit the player deals
// or takes ('camera:kick': the view jerks along the blade's screen motion, KICK below; the shake slider scales it), a
// soft low thud under the light hits too (THUD: the "deep blow + high cut" pair), the hit's bright core drawn on top
// (CORE: seen through the hero who stands between the camera and the contact), and the kill blow's slow motion
// (SLOWMO: the last enemy of a fight, a riposte or a backstab — presentation only, src/core/loop.js setTimeScale +
// the anim world's bone interpolation; the simulation's frames do not change).
//
// 'combat:hit' payload (one object per hit): { frame, attacker, victim (fighters), row, rowName, damage, stance, poise,
//   hs (attacker hitstop), victimHs, lethal, crit ('riposte' | 'backstab' | 'stomp' | null), part, x, y, z (contact point),
//   dirX, dirZ (hit direction, attacker → victim), shakeCm (victim shake ±cm), poiseBroken, flinch, stanceBreak, reaction,
//   guard ('block' | 'break' | null — an enemy's shield took the blow, W-13a: the shield surface; a break feels like a
//   stance break) }.
//
// Node QA imports this file (FEEL, createHitFeel): everything that needs three.js or a browser is imported inside
// SYSTEM.create. Tuning lives in the tables below (FEEL, SURFACE, SWOOSH, CUES) — no timing: frames.js owns that.
import { STEP_ORDER } from '../core/loop.js';
import { knockback } from '../data/frames.js';
import { impactOf as layerImpact, LOW_LAYER, lowOf, strikerOf, WEAPON_SOUND } from '../audio/layers.js';

/**
 * The feel of a hit by its class (frames row `feel`): camera trauma / punch and rumble kinds for the attacking
 * player (`taken`: the victim player's trauma); flash = the HIT_FLASH row (src/fx/flash.js); fx = particle scale
 * 0 … 1 (count and speed between the preset's light and charged ends); flare / slash = size of the contact flare and
 * length of the cut line (m); sub = the layer-3 sound (null: none); pitch / gain = the impact's rate and extra dB
 * (heavier = lower and louder); kick = the victim's hip-spring impulse (m per frame); slowmo: data only (not applied).
 * Every column grows from light to charged (qa/combat/data-lint.mjs and qa/feel/unit.mjs check "heavy > light").
 */
export const FEEL = Object.freeze({
  light: Object.freeze({ trauma: 'dealtLight', punch: null, rumble: 'hitLight', taken: 'takenLight', flash: 'light', fx: 0, flare: 0.36, slash: 0.8, sub: null, pitch: 1, gain: 0, kick: 0.012 }),
  heavy: Object.freeze({ trauma: 'dealtHeavy', punch: 'heavy', rumble: 'hitHeavy', taken: 'takenHeavy', flash: 'heavy', fx: 0.5, flare: 0.52, slash: 1.05, sub: LOW_LAYER.heavy.id, pitch: 0.94, gain: 1.5, kick: 0.02 }),
  charged: Object.freeze({ trauma: 'dealtCharged', punch: 'charged', rumble: 'hitCharged', taken: 'takenHeavy', flash: 'charged', fx: 1, flare: 0.74, slash: 1.4, sub: LOW_LAYER.charged.id, pitch: 0.88, gain: 3, kick: 0.03 }),
  critical: Object.freeze({ trauma: 'critical', punch: 'critical', rumble: 'critical', taken: 'takenHeavy', flash: 'critical', fx: 1, flare: 0.8, slash: 1.2, sub: LOW_LAYER.critical.id, pitch: 0.9, gain: 3, kick: 0.03, slowmo: Object.freeze({ scale: 0.4, frames: 20 }) }),
});

/** The rumble class one step up (a kill / a stance break is felt in the hand too). */
const RUMBLE_UP = Object.freeze({ hitLight: 'hitHeavy', hitHeavy: 'hitCharged', hitCharged: 'hitCharged', critical: 'critical' });

/** The feel class of an enemy hit on the player: poise damage ≥ 50 → heavy. */
export const takenClass = (row) => ((row.poise ?? 0) >= 50 ? 'heavy' : 'light');

/** W-17c: the flame sweep's roar — 4 f before its active phase (frames.js torch.flameSweep S 24). */
const FLAME_SWEEP_SOUND_AT = 20;

/** Knockback table, re-exported for the FX (dust ring, slide). */
export { knockback as KNOCKBACK };

/**
 * What the victim is made of: the particle burst (src/fx/particles.js BURSTS), the flare tint (linear HDR), the
 * vocal layer, the decal under it on a heavy hit. Blood ONLY on living men (TERV 4.9; checklist: "élőhalotton nincs
 * vér"). The sound of the pair: src/audio/sfx.js PAIRS[striker][surface].
 */
export const SURFACE = Object.freeze({
  undead: Object.freeze({ burst: 'coldDust', flare: [1.5, 2.1, 3.0], vocal: 'vocal_undead', vocalBreak: 'vocal_break', decal: 'dust', blood: false }),
  straw: Object.freeze({ burst: 'straw', flare: [2.8, 2.3, 1.5], vocal: null, vocalBreak: null, decal: null, blood: false }),
  flesh: Object.freeze({ burst: 'blood', flare: [2.4, 1.7, 1.4], vocal: null, vocalBreak: null, decal: 'blood', blood: true }),
  metal: Object.freeze({ burst: 'spark', flare: [3.6, 2.7, 1.3], vocal: null, vocalBreak: null, decal: null, blood: false }),
  shield: Object.freeze({ burst: 'spark', flare: [3.2, 2.5, 1.4], vocal: null, vocalBreak: null, decal: null, blood: false }),
  stone: Object.freeze({ burst: 'spark', flare: [3.6, 2.9, 1.6], vocal: null, vocalBreak: null, decal: 'scratch', blood: false }),
});

/** Surface by enemy id; an enemy sheet may also say `surface: '<key>'` itself. Unknown enemies of the slice: undead. */
export const SURFACE_OF = Object.freeze({ dummy: 'straw', wight: 'undead' });

/** The surface of a fighter. */
export function surfaceOf(f) {
  if (!f) return 'undead';
  if (f.team === 'player') return 'flesh';
  const d = f.def || {};
  return (d.surface && SURFACE[d.surface] ? d.surface : SURFACE_OF[d.id]) || 'undead';
}

/** The impact sound of a hit: the row's damage type against the victim's surface. */
/** W-10c: the impact id comes from src/audio/layers.js (weapon class × surface, else the damage type's striker). */
export const impactOf = (row, surface, weaponClass = null) => layerImpact(weaponClass, row?.type, surface);

/** Layer 1: the swoosh of a swing (2 f before the active phase; ids: src/audio/layers.js) and its trail colour / width. */
export const SWOOSH = Object.freeze({
  sword: Object.freeze({ light: WEAPON_SOUND.sword.whoosh.light, heavy: WEAPON_SOUND.sword.whoosh.heavy, trail: [1.25, 1.3, 1.42], width: 0.32, heavyWidth: 0.45 }),
  dagger: Object.freeze({ light: WEAPON_SOUND.dagger.whoosh.light, heavy: WEAPON_SOUND.dagger.whoosh.heavy, trail: [1.2, 1.25, 1.35], width: 0.6, heavyWidth: 0.7 }),
  // W-17a: the mace (a short dull swoosh, a bronze-warm trail) and the greatsword (deep and long, a wide trail)
  mace: Object.freeze({ light: WEAPON_SOUND.mace.whoosh.light, heavy: WEAPON_SOUND.mace.whoosh.heavy, trail: [1.3, 1.12, 0.85], width: 0.3, heavyWidth: 0.4 }),
  greatsword: Object.freeze({ light: WEAPON_SOUND.greatsword.whoosh.light, heavy: WEAPON_SOUND.greatsword.whoosh.heavy, trail: [1.2, 1.25, 1.35], width: 0.5, heavyWidth: 0.62 }),
  torch: Object.freeze({ light: WEAPON_SOUND.torch.whoosh.light, heavy: WEAPON_SOUND.torch.whoosh.heavy, trail: [2.6, 1.05, 0.28], width: 0.45, heavyWidth: 0.45 }),
  enemy: Object.freeze({ light: WEAPON_SOUND.enemy.whoosh.light, heavy: WEAPON_SOUND.enemy.whoosh.heavy, trail: [0.75, 1.0, 1.15], width: 0.4, heavyWidth: 0.45 }),
});

/**
 * W-17b: the feel of an enemy blow on the hero's guard (combat:hit `guard`): the rumble of TERV 4.9 (block 90 ms,
 * successful parry 120 ms, guard break 300 ms) and the camera jolt (a block is lighter than a hit; a parry is the
 * hero's own success: the dealt-light jolt; a guard break as a heavy hit taken); `pitch` raises the impact (the parry:
 * its own high metallic ring), `flare` / `fx` the spark burst (the parry: a bigger one).
 */
export const GUARD_FEEL = Object.freeze({
  block: Object.freeze({ rumble: 'block', trauma: 'dealtLight', pitch: 1.0, flare: 0.42, fx: 0.4 }),
  parry: Object.freeze({ rumble: 'parry', trauma: 'dealtLight', pitch: 1.32, flare: 0.8, fx: 1 }),
  break: Object.freeze({ rumble: 'guardBreak', trauma: 'takenHeavy', pitch: 0.9, flare: 0.6, fx: 0.8 }),
});

/**
 * W-10b (K-29): the critical's white streak (riposte / backstab — the ER reference c-stag / c-backstab): a long white
 * line across the body, tilted, plus a white flare; HDR white (it blooms), held `frames`.
 */
export const CRIT_FLASH = Object.freeze({ length: 2.2, width: 0.12, tilt: 0.35, flare: 1.1, frames: 9, color: Object.freeze([4.2, 4.2, 4.4]) });

/**
 * W-10c: the directional camera kick by feel class (degrees at the peak, frames in / out). The kick follows the
 * blade's motion on the screen (yaw / pitch), `roll` of it twists the view, `push` is a constant dip of the image
 * (the blow drives in), `thrust` the extra dip of a blow going straight into the screen. Dealt light ≈ 0.6° × the
 * shake slider (0.7 by default) ≈ 6 px at 810 p; a kill / stance break × `big`. A taken hit kicks along the
 * attacker → hero line; a blow on the guard by `guard` (W-17b rows).
 */
export const KICK = Object.freeze({
  light: Object.freeze({ deg: 0.6, inF: 2, outF: 8 }),
  heavy: Object.freeze({ deg: 0.95, inF: 2, outF: 10 }),
  charged: Object.freeze({ deg: 1.3, inF: 2, outF: 12 }),
  critical: Object.freeze({ deg: 1.45, inF: 3, outF: 14 }),
  takenLight: Object.freeze({ deg: 0.7, inF: 2, outF: 9 }),
  takenHeavy: Object.freeze({ deg: 1.2, inF: 2, outF: 12 }),
  guard: Object.freeze({ block: 0.4, parry: 0.6, break: 1.1 }),
  big: 1.3,
  roll: 0.35,
  push: 0.25,
  thrust: 0.7,
});

/**
 * The kick of a blow (pure, node-testable): `deg` along the screen motion of (vx, vy, vz) — `right` / `up` are the
 * camera's world axes ({ x, y, z }) — into `out` { pitch, yaw, roll } (degrees). The image moves WITH the blow: a
 * blade going right turns the view left (+ yaw), a blade going down tips it up (+ pitch).
 */
export function kickOf(deg, vx, vy, vz, right, up, out) {
  let r = vx * right.x + vy * right.y + vz * right.z;
  let u = vx * up.x + vy * up.y + vz * up.z;
  const l = Math.hypot(r, u);
  const v = Math.hypot(vx, vy, vz);
  // the share of the motion that is across the screen (a thrust straight in has none: it only dips the image)
  const across = v > 1e-6 ? Math.min(1, l / v) : 0;
  if (l > 1e-4) {
    r /= l;
    u /= l;
  } else {
    r = 0;
    u = 0;
  }
  out.yaw = r * deg * across;
  out.pitch = -u * deg * across + (KICK.push + KICK.thrust * (1 - across)) * deg;
  out.roll = -r * deg * across * KICK.roll;
  return out;
}

/** W-10c: the light hit's low thud — the layer table's `light` row (src/audio/layers.js LOW_LAYER). */
export const THUD = LOW_LAYER.light;

/** W-10c: the hit's bright core, drawn on top (m, frames, brightness × the surface flare colour) — dealt hits. */
export const CORE = Object.freeze({ light: 0.2, heavy: 0.27, charged: 0.34, critical: 0.36, frames: 3, gain: 1.15 });

/**
 * W-10c: the kill blow's slow motion — `scale` of real time, starting when the hitstop ends, held `hold` sim frames
 * then eased back to 1 over `ease` sim frames (≈ 0.65 s of real time in all). Only the last living enemy within
 * `alone` m, or a riposte / backstab kill. `&slowmo=0` or settings.core.slowmo === false turn it off.
 */
export const SLOWMO = Object.freeze({ scale: 0.35, hold: 9, ease: 9, alone: 20 });

/** Vocal layer chances (TERV 4.9 layer 4: 30 % on a light hit, always at a stance break). */
export const VOCAL = Object.freeze({ light: 0.3, heavy: 0.6 });

/** Stance warning (JK-19b): below this share of the stance the enemy sways at 1 Hz and its bones creak. */
export const STANCE_WARN = Object.freeze({ below: 0.25, creakEvery: 60 });

/** Wall catch (TERV 4.1/12): a small jolt in the camera and the hand. */
export const WALL_FEEL = Object.freeze({ trauma: 0.08, rumble: Object.freeze({ ms: 60, weak: 0.5, strong: 0.15 }) });

/** The barrow-wight's cues → sounds of the common bank (W-08c's stand-ins; W-22's own moves in WIGHT_CUES below). */
export const CUES = Object.freeze({ chain: 'cue_chain', chant: 'cue_chant', swish: 'cue_swish', sigh: 'cue_sigh', ring: 'cue_ring', hold: 'cue_grab', release: 'roll' });

/**
 * W-22: the wight's own sound bank (assets/audio/sfx/wight/wight.json, tools/animedit/gen/wight-sfx.mjs) — its song
 * (#4: the channel, the held effect, the broken song), the hand let down (#6), the song fragment of the false memory
 * (#7), the two hands raised and the lights going out (#8), the shriek going into the ground (the banishing), the
 * listening pause. The W-08c cues (chain, ring, sigh …) stay in the common bank (the bank also has wt_chain /
 * wt_ring / wt_sigh variants for a later mix pass). [id, gain dB, height above the feet m]
 */
export const WIGHT_CUES = Object.freeze({
  song: ['wt_song', -2, 1.9], songHold: ['wt_song_hold', -4, 1.9], songBroken: ['wt_song_break', -1, 1.8], summon: ['wt_summon', -4, 0.4],
  armOut: ['wt_scrape', -6, 0.1], memory: ['wt_memory', -3, 1.9], shades: ['wt_whisper', -6, 1.4], quench: ['wt_quench', -3, 2.2],
  quenched: ['wt_snuff', 0, 1.6], banish: ['wt_shriek', 0, 1.2], listen: ['wt_listen', -10, 1.9],
});

/**
 * The event plumbing (node-testable). `director` (optional) gets capture(e, q) inside 'combat:hit' and hit(q, fe,
 * frame) in the step — the browser's FX / sound side (createDirector below).
 */
export function createHitFeel({ bus, rumble = null, director = null }) {
  const queue = [];
  const pool = [];
  const off = bus.on('combat:hit', (e) => {
    let q = pool[queue.length];
    if (!q) {
      q = { vx: 0, vy: 0, vz: 0 };
      pool[queue.length] = q;
    }
    q.frame = e.frame;
    q.attackerPlayer = e.attacker.team === 'player' ? e.attacker.player : -1;
    q.victimPlayer = e.victim.team === 'player' ? e.victim.player : -1;
    q.feel = e.crit ? 'critical' : e.row.feel || 'light';
    q.taken = e.attacker.team !== 'player' ? takenClass(e.row) : null;
    q.stanceBreak = e.stanceBreak;
    q.lethal = e.lethal;
    q.attackerId = e.attacker.id;
    q.victimId = e.victim.id;
    q.x = e.x;
    q.y = e.y;
    q.z = e.z;
    q.hs = e.hs;
    q.victimHs = e.victimHs;
    q.shakeCm = e.shakeCm;
    q.damage = e.damage;
    q.part = e.part;
    q.crit = e.crit;
    q.attacker = e.attacker;
    q.victim = e.victim;
    q.row = e.row;
    q.dirX = e.dirX;
    q.dirZ = e.dirZ;
    q.poiseBroken = e.poiseBroken;
    q.flinch = e.flinch;
    q.guard = e.guard || null;
    if (director) director.capture(e, q);
    queue.push(q);
  });
  const stats = { emitted: 0 };

  const sys = {
    step(frame) {
      for (let i = 0; i < queue.length; i++) {
        const q = queue[i];
        const fe = FEEL[q.feel] || FEEL.light;
        if (q.attackerPlayer >= 0) {
          bus.emit('camera:trauma', { kind: fe.trauma, player: q.attackerPlayer });
          if (fe.punch) bus.emit('camera:punch', { kind: fe.punch, player: q.attackerPlayer });
          const kind = q.lethal || q.stanceBreak ? RUMBLE_UP[fe.rumble] || fe.rumble : fe.rumble;
          if (rumble) rumble(q.attackerPlayer, kind);
          else bus.emit('rumble', { player: q.attackerPlayer, kind });
          if (q.stanceBreak) bus.emit('camera:trauma', { kind: 'stanceBreak', player: q.attackerPlayer });
        }
        if (q.victimPlayer >= 0 && GUARD_FEEL[q.guard]) {
          // W-17b: the hero's guard took it — the block / parry / guard-break rumble (TERV 4.9), a lighter jolt
          const gf = GUARD_FEEL[q.guard];
          if (gf.trauma) bus.emit('camera:trauma', { kind: gf.trauma, player: q.victimPlayer });
          if (rumble) rumble(q.victimPlayer, gf.rumble);
          else bus.emit('rumble', { player: q.victimPlayer, kind: gf.rumble });
        } else if (q.victimPlayer >= 0) {
          const tk = q.taken === 'heavy' ? 'takenHeavy' : 'takenLight';
          bus.emit('camera:trauma', { kind: tk, player: q.victimPlayer });
          const amount = q.taken === 'heavy' ? 1 : 0.3;
          if (rumble) rumble(q.victimPlayer, 'damageTaken', amount);
          else bus.emit('rumble', { player: q.victimPlayer, kind: 'damageTaken', amount });
        }
        if (director) director.hit(q, fe, frame);
        bus.emit('combat:feel', {
          frame, contactFrame: q.frame, feel: q.feel, crit: q.crit, lethal: q.lethal, attacker: q.attackerId, victim: q.victimId,
          x: q.x, y: q.y, z: q.z, hs: q.hs, victimHs: q.victimHs, shakeCm: q.shakeCm, part: q.part, slowmo: fe.slowmo || null,
        });
        q.attacker = null;
        q.victim = null;
        q.row = null;
        stats.emitted++;
      }
      queue.length = 0;
    },
    stats,
    dispose() {
      off();
    },
  };
  return sys;
}

// ------------------------------------------------------------------------------------------------- the director
/**
 * The browser side of the feel: FX, sound, flash. Created by SYSTEM.create (three.js and the audio modules are
 * imported there). ctx.feel = this object (QA and tuning read it).
 */
function createDirector(ctx, mods) {
  const { THREE, createParticles, createTrail, createDecals, DECAL, createFlash, VIGNETTE, getSfx, getAnimWorld, createSfx } = mods;
  const bus = ctx.bus;
  const sfx = getSfx(ctx);
  // W-17c: the weapons / items bank (loaded with the common one; a missing bank only stays silent)
  const wsfx = createSfx ? createSfx(ctx, { url: 'assets/audio/sfx/weapons/weapons.json', seed: 0x2545f491 }) : null;
  // W-22: the barrow-wight's bank (loaded only on a page with a wight; a missing bank keeps the common stand-ins)
  let wtsfx = null;
  const wightBank = () => {
    if (!wtsfx && createSfx) wtsfx = createSfx(ctx, { url: 'assets/audio/sfx/wight/wight.json', seed: 0x3b9d0c27 });
    return wtsfx;
  };
  const audio = sfx.audio;
  const particles = createParticles(THREE);
  // W-10c: the on-top pool for the hit's bright core (CORE) — the same program, depth test off
  const core = createParticles(THREE, { capacity: 24, seed: 0x2f6b9e13, onTop: true });
  const decals = createDecals(THREE);
  const B0 = { x: 0, y: 0, z: 0 };
  const T0 = { x: 0, y: 0, z: 0 };
  const B1 = { x: 0, y: 0, z: 0 };
  const T1 = { x: 0, y: 0, z: 0 };
  const RAY = {};
  const O = { x: 0, y: 0, z: 0 };
  const DOWN = { x: 0, y: -1, z: 0 };
  const trail = createTrail(THREE, {
    blade: (f, tau, ob, ot) => ctx.combat.resolver.blade(f, tau, ob, ot),
    raycast: (o, d, far, out) => (ctx.phys && ctx.phys.raycast ? ctx.phys.raycast(o, d, far, undefined, out) : null),
  });
  // W-10c: `&w10c=0` = the W-10 / W-10b feel without the W-10c layers (A/B images, bench; not a user setting)
  const w10c = ctx.params?.get('w10c') !== '0';
  const flash = createFlash({ getPipeline: () => ctx.core?.pipeline || null, lib: getAnimWorld(ctx).lib, pop: w10c });
  if (ctx.scene) ctx.scene.add(decals.mesh, trail.mesh, particles.mesh, core.mesh);

  // a private generator for the 30 % vocal roll (never the gameplay rng, never Math.random)
  let rs = 0x7f4a7c15;
  const rnd = () => {
    rs ^= rs << 13;
    rs >>>= 0;
    rs ^= rs >>> 17;
    rs ^= rs << 5;
    rs >>>= 0;
    return rs / 4294967296;
  };
  const stats = { hits: 0, swooshes: 0, wallCatches: 0, rings: 0, creaks: 0, cues: 0, kicks: 0, crits: 0, lands: 0, crumbles: 0, lastHitFrame: -1, camKicks: 0, thuds: 0, cores: 0, slowmos: 0 };
  // W-10c: the camera kick's scratch (no allocation per hit)
  const KO = { pitch: 0, yaw: 0, roll: 0 };
  const CR = { x: 1, y: 0, z: 0 };
  const CU = { x: 0, y: 1, z: 0 };
  const KICK_EV = { pitch: 0, yaw: 0, roll: 0, inF: 2, outF: 9, player: 0 };
  /** Sends the kick of `deg` along (vx, vy, vz) to a player's camera. */
  const sendKick = (player, deg, inF, outF, vx, vy, vz) => {
    const cam = ctx.camera;
    if (!cam || !(deg > 0) || !w10c) return;
    const e = cam.matrixWorld.elements;
    CR.x = e[0];
    CR.y = e[1];
    CR.z = e[2];
    CU.x = e[4];
    CU.y = e[5];
    CU.z = e[6];
    kickOf(deg, vx, vy, vz, CR, CU, KO);
    KICK_EV.pitch = KO.pitch;
    KICK_EV.yaw = KO.yaw;
    KICK_EV.roll = KO.roll;
    KICK_EV.inF = inF;
    KICK_EV.outF = outF;
    KICK_EV.player = player;
    bus.emit('camera:kick', KICK_EV);
    stats.camKicks++;
  };
  // W-10c: the kill blow's slow motion (sim frames: it starts when the hitstop ends; −1 = none)
  const slow = { start: -1, hold: 0, ease: 0 };
  const slowmoOff = () => ctx.params?.get('slowmo') === '0' || ctx.settings?.core?.slowmo === false;
  const setScale = (v) => {
    if (ctx.loop && ctx.loop.setTimeScale) ctx.loop.setTimeScale(v);
    const aw = ctx.anim;
    if (aw && aw.setInterp) aw.setInterp(v < 1);
  };
  /** The slow motion of this step (director.step). */
  const stepSlow = (frame) => {
    if (slow.start < 0 || frame < slow.start) return;
    const t = frame - slow.start;
    if (t < slow.hold) setScale(SLOWMO.scale);
    else if (t < slow.hold + slow.ease) {
      const u = (t - slow.hold + 1) / slow.ease;
      setScale(SLOWMO.scale + (1 - SLOWMO.scale) * u * u);
    } else {
      setScale(1);
      slow.start = -1;
    }
  };
  /** True when no other living enemy stands within SLOWMO.alone of the victim. */
  const lastAlive = (v) => {
    const F = ctx.combat ? ctx.combat.fighters : null;
    if (!F) return false;
    const r2 = SLOWMO.alone * SLOWMO.alone;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (f === v || f.team === 'player' || !f.alive) continue;
      const dx = f.actor.x - v.actor.x;
      const dz = f.actor.z - v.actor.z;
      if (dx * dx + dz * dz < r2) return false;
    }
    return true;
  };
  // the last hits, for QA: which layers started and on which frame
  const LOG = 32;
  const log = [];
  for (let i = 0; i < LOG; i++) log.push({ frame: -1, contactFrame: -1, feel: '', surface: '', sound: '', sub: '', vocal: '', particles: 0, burst: '', flash: 0, decal: -1, lethal: false, stanceBreak: false, attacker: '', victim: '', kick: 0, thud: false, core: 0, slowmo: -1 });
  let logN = 0;
  const creakAt = new Map(); // fighter → next creak frame
  let now = 0;
  let noStaminaAt = -100;
  const TRAIL_OPTS = { r: 1, g: 1, b: 1, width: 0.55 };
  // the step being simulated (main.js stamps the sim clock at the start of every step; listeners at 300 / 700 run
  // before this system's own step at 900)
  const cur = () => (ctx.clock ? ctx.clock.frame : now);

  const handleOf = (f) => (f && f.owner && !f.owner.removed ? f.owner : null);
  const fighterById = (id) => {
    const F = ctx.combat ? ctx.combat.fighters : null;
    if (!F) return null;
    for (let i = 0; i < F.length; i++) if (F[i].id === id) return F[i];
    return null;
  };

  /** The ground under a point: y and normal into RAY (flat fallback). */
  function groundAt(x, y, z) {
    RAY.hit = false;
    if (ctx.phys && ctx.phys.raycast) {
      O.x = x;
      O.y = y + 0.5;
      O.z = z;
      ctx.phys.raycast(O, DOWN, 4, undefined, RAY);
    }
    if (!RAY.hit) {
      RAY.x = x;
      RAY.y = y;
      RAY.z = z;
      RAY.nx = 0;
      RAY.ny = 1;
      RAY.nz = 0;
    }
    return RAY;
  }

  // ---- swings: swoosh + trail (the phase payload is a reused object: read it now)
  const offPhase = bus.on('combat:phase', (e) => {
    if (e.phase === 'swish') {
      const f = fighterById(e.id);
      if (!f || !f.act || !f.act.row) return;
      const a = f.act;
      const row = a.row;
      const cls = f.team === 'player' && a.weapon ? SWOOSH[a.weapon.class] || SWOOSH.sword : SWOOSH.enemy;
      const heavy = !!row.heavy || row.cls === 'big' || row.cls === 'medium';
      sfx.play(heavy ? cls.heavy : cls.light, f.actor.x, f.actor.y + 1.3, f.actor.z, f.team === 'player' ? 0 : -2);
      stats.swooshes++;
      // the trail: weapon swings only (not a grasping hand, not a breath cone)
      const isWeapon = f.team === 'player' ? !!a.weapon : (row.type === 'slash' || row.type === 'pierce') && (row.blade ?? 0.9) <= 2 && (row.radius ?? 0.05) <= 0.12;
      if (isWeapon && row.trail !== false && ctx.combat) {
        TRAIL_OPTS.r = cls.trail[0];
        TRAIL_OPTS.g = cls.trail[1];
        TRAIL_OPTS.b = cls.trail[2];
        TRAIL_OPTS.width = heavy ? cls.heavyWidth : cls.width;
        trail.begin(f, TRAIL_OPTS);
      }
    } else if (e.phase === 'start' && (e.kind === 'roll' || e.kind === 'backstep')) {
      const f = fighterById(e.id);
      if (f) sfx.play('roll', f.actor.x, f.actor.y + 0.6, f.actor.z, e.kind === 'backstep' ? -3 : 0);
    }
  });

  // ---- the wall catch: sparks + ring + a scratch, a small jolt (TERV 4.1/12; no bounce — the combat decides that)
  const offWall = bus.on('combat:wallCatch', (e) => {
    const f = fighterById(e.id);
    const torch = !!(f && f.act && f.act.weapon && f.act.weapon.class === 'torch');
    particles.now = decals.now = cur() + 1;
    // sparks leave along the wall normal, slightly up
    const nl = Math.hypot(e.nx, e.ny + 0.25, e.nz) || 1;
    const px = e.x + e.nx * 0.03;
    const py = e.y + e.ny * 0.03;
    const pz = e.z + e.nz * 0.03;
    particles.burst(torch ? 'ember' : 'spark', px, py, pz, e.nx / nl, (e.ny + 0.25) / nl, e.nz / nl, 0.6);
    particles.flare(px + e.nx * 0.05, py, pz + e.nz * 0.05, 0.4, 3.6, 2.9, 1.6, 4, 1);
    decals.add(torch ? DECAL.scorch : DECAL.scratch, e.x, e.y, e.z, e.nx, e.ny, e.nz, torch ? 0.16 : 0.2);
    sfx.play('hit_blade_stone', e.x, e.y, e.z, 0);
    if (e.player >= 0) {
      bus.emit('camera:trauma', { amount: WALL_FEEL.trauma, player: e.player });
      if (ctx.input) ctx.input.rumble(e.player, WALL_FEEL.rumble);
      else bus.emit('rumble', { player: e.player, kind: WALL_FEEL.rumble });
    }
    stats.wallCatches++;
  });

  // ---- W-17a: the dust ring of a smash (the mace's charged blow, row.ring): dust on the ground + a dull thud
  const offRing = bus.on('combat:ring', (e) => {
    particles.now = cur() + 1;
    particles.ring(e.x, e.y, e.z, Math.min(1, (e.r ?? 1) * 0.6));
    sfx.play('sub_heavy', e.x, e.y + 0.2, e.z, -2);
    stats.rings++;
  });

  // ---- W-10b: a body that fell (src/actors/hitlife.js) — dust where it meets the ground; the crumble's pale cloud
  const offLand = bus.on('hitlife:land', (e) => {
    particles.now = cur() + 1;
    particles.ring(e.x, e.y, e.z, e.mode === 'death' ? 0.45 : 0.3);
    particles.burst('coldDust', e.x, e.y + 0.1, e.z, e.dirX, 0.4, e.dirZ, 0.3);
    sfx.play('sub_heavy', e.x, e.y + 0.2, e.z, -7, 0.85);
    stats.lands++;
  });
  const offCrumble = bus.on('hitlife:crumble', (e) => {
    particles.now = cur() + 1;
    // along the lying body: three puffs from its middle toward both ends
    for (let i = -1; i <= 1; i++) particles.burst('crumble', e.x + e.dirX * 0.5 * i, e.y + 0.15, e.z + e.dirZ * 0.5 * i, 0, 1, 0, i === 0 ? 1 : 0.4);
    particles.ring(e.x, e.y, e.z, 0.35);
    sfx.play('death_dust', e.x, e.y + 0.3, e.z, -3, 0.9);
    stats.crumbles++;
  });

  // ---- a press refused at 0 stamina (the bar flashes; the button is not swallowed in silence)
  const onNoStamina = () => {
    if (cur() - noStaminaAt < 10) return;
    noStaminaAt = cur();
    sfx.play('nostamina');
  };
  const offNs1 = bus.on('input:noStamina', onNoStamina);
  const offNs2 = bus.on('combat:noStamina', onNoStamina);

  // ---- the barrow-wight's cues through the same mix
  const offCue = bus.on('wight:cue', (e) => {
    const id = CUES[e.cue];
    if (e.cue === 'silence') audio.duckMusic(e.value || -12, 0.3);
    // W-22: the wight's own voice (its bank) — the song's length follows the move (value = frames)
    const own = WIGHT_CUES[e.cue];
    const wb = own ? wightBank() : null;
    if (own && wb && wb.has(own[0])) {
      const dur = e.cue === 'song' || e.cue === 'songHold' || e.cue === 'memory' ? (e.value || 60) / 60 : 0;
      wb.play(own[0], e.x, e.y + own[2], e.z, own[1] + (e.cue === 'chain' && e.value ? -5 : 0), 1, 0, dur);
      stats.cues++;
    }
    if (e.cue === 'banish') {
      // the shroud turns to mist: pale cold puffs rising along the body, a ring of cold dust where it sank
      for (let i = 0; i < 3; i++) particles.burst('crumble', e.x, e.y + 0.4 + i * 0.6, e.z, 0, 1, 0, 1);
      particles.burst('coldDust', e.x, e.y + 0.1, e.z, 0, 0.4, 0, 0.6);
    } else if (e.cue === 'quenched') particles.burst('coldDust', e.x, e.y + 2.0, e.z, 0, 1, 0, 0.4);
    if (own && wb && wb.has(own[0])) return;
    if (!id) return;
    if (e.cue === 'chain') sfx.play(id, e.x, e.y + 1.4, e.z, e.value ? -5 : 0);
    else if (e.cue === 'chant') sfx.play(id, e.x, e.y + 1.9, e.z, 0, 1, 0, Math.max(0.3, (e.value || 0) / 60 + 0.22));
    else if (e.cue === 'release') {
      if (e.value) sfx.play(id, e.x, e.y + 1.2, e.z, 4);
    } else sfx.play(id, e.x, e.y + (e.cue === 'ring' ? 0.2 : 1.6), e.z, 0);
    stats.cues++;
  });

  // ---- W-17c: the special weapons, the abilities, the torch, the items
  const later = []; // { at, id, fid, dy, db } — sounds at a fixed offset from an action's start (reused records)
  const laterPool = [];
  const schedule = (at, id, fid, dy, db = 0) => {
    const q = laterPool.pop() || {};
    q.at = at;
    q.id = id;
    q.fid = fid;
    q.dy = dy;
    q.db = db;
    later.push(q);
  };
  const wplay = (id, x, y, z, db = 0) => wsfx && wsfx.play(id, x, y, z, db);
  const offCrack = bus.on('combat:weaponCrack', (e) => {
    wplay('w_crack', e.x, e.y, e.z, 0);
    particles.now = cur() + 1;
    particles.burst('spark', e.x, e.y, e.z, 0, 1, 0, 0);
  });
  const offBreak = bus.on('combat:weaponBreak', (e) => {
    wplay('w_shatter', e.x, e.y, e.z, 2);
    particles.now = cur() + 1;
    particles.burst('shard', e.x, e.y, e.z, 0, 1, 0, 1);
    particles.burst('spark', e.x, e.y, e.z, 0, 1, 0, 1);
    const f = fighterById(e.id);
    if (f && f.player >= 0) {
      bus.emit('camera:trauma', { kind: 'dealtHeavy', player: f.player });
      bus.emit('rumble', { player: f.player, kind: 'hitHeavy' });
    }
  });
  // W-34f (TERV-2b 3.1 "az erősítés jele a fegyveren 6 f-es arany villanás"; 3.8): the empowering — a gold flare at the
  // weapon hand and a short gold line along the facing (the same pool, no new program); a finisher — a gold flare on
  // the target and the dust ring; finRangerRiposte's falter — a ring of the 4 m reach
  const offFocus = bus.on('combat:focus', (e) => {
    if (e.phase !== 'empower' && e.phase !== 'finisher') return;
    const f = fighterById(e.id);
    if (!f) return;
    particles.now = cur() + 1;
    const fx = Math.sin(f.actor.yaw);
    const fz = Math.cos(f.actor.yaw);
    const hx = f.actor.x + fx * 0.35 - fz * 0.22;
    const hz = f.actor.z + fz * 0.35 + fx * 0.22;
    const hy = f.actor.y + f.height * 0.62;
    if (e.phase === 'empower') {
      particles.flare(hx, hy, hz, 0.55, 3.4, 2.7, 1.1, 6, 1);
      particles.slash(hx, hy + 0.1, hz, fx, 0.55, fz, 0.9, 0.05, 3.0, 2.4, 0.9, 6);
      particles.burst('ember', hx, hy, hz, 0, 1, 0, 0.3);
    } else {
      const v = f.act && f.act.target;
      const tx = v ? v.actor.x : hx;
      const tz = v ? v.actor.z : hz;
      const ty = v ? v.actor.y + v.height * 0.55 : hy;
      particles.flare(tx, ty, tz, 0.8, 3.6, 2.9, 1.3, 10, 1);
      particles.ring(tx, v ? v.actor.y : f.actor.y, tz, 0.7);
      if (f.player >= 0) bus.emit('rumble', { player: f.player, kind: 'hitHeavy' });
    }
  });
  const offFinDread = bus.on('combat:finisherDread', (e) => {
    particles.now = cur() + 1;
    particles.ring(e.x, e.y, e.z, 1);
  });
  const offTorchUp = bus.on('combat:torchRaise', (e) => {
    if (!e.up) return;
    const f = fighterById(e.id);
    if (f) wplay('w_torch_up', f.actor.x, f.actor.y + 1.9, f.actor.z, -2);
  });
  const offRelight = bus.on('combat:relight', (e) => {
    const f = fighterById(e.id);
    if (!f) return;
    wplay('w_catch', f.actor.x, f.actor.y + 1.2, f.actor.z, 0);
    particles.now = cur() + 1;
    particles.burst('ember', f.actor.x + Math.sin(f.actor.yaw) * 0.35, f.actor.y + 1.2, f.actor.z + Math.cos(f.actor.yaw) * 0.35, 0, 1, 0, 0.5);
  });
  const offHeal = bus.on('combat:heal', (e) => {
    const f = fighterById(e.id);
    if (!f) return;
    particles.now = cur() + 1;
    particles.burst('herb', f.actor.x, f.actor.y + f.height * 0.62, f.actor.z, 0, 1, 0, e.item === 'athelas' ? 1 : 0.4);
  });
  const offAct = bus.on('combat:phase', (e) => {
    if (e.phase !== 'start' || e.team !== 'player') return;
    const t = cur();
    if (e.kind === 'relight') {
      // the three strikes of the tinderbox (hero-abilities.mjs: f18, f30, f44 — the last one is the flame)
      for (const at of [18, 30, 44]) schedule(t + at, 'w_tinder', e.id, 1.15, -2);
    } else if (e.kind === 'item' && e.name === 'flask') schedule(t + 17, 'w_gulp', e.id, 1.6, -4);
    else if (e.kind === 'item' && e.name === 'athelas') {
      for (const at of [15, 22, 29]) schedule(t + at, 'w_herb', e.id, 1.3, -6);
    } else if (e.kind === 'attack' && e.name === 'flameSweep') schedule(t + FLAME_SWEEP_SOUND_AT, 'w_flame', e.id, 1.3, 0);
  });
  // the flame sweep's embers: along the torch's arc through its active frames
  const flameEmbers = (f, frame) => {
    const a = f.act;
    if (a.kind !== 'attack' || a.name !== 'flameSweep' || a.t < a.S || a.t >= a.activeEnd || (frame & 1)) return;
    ctx.combat.resolver.blade(f, a.t - a.S, B0, T0);
    particles.now = cur() + 1;
    particles.burst('ember', T0.x, T0.y, T0.z, T0.x - f.actor.x, 0.3, T0.z - f.actor.z, 0.2);
  };
  const stepLater = (frame) => {
    for (let i = later.length - 1; i >= 0; i--) {
      const q = later[i];
      if (frame < q.at) continue;
      const f = fighterById(q.fid);
      if (f && f.alive) wplay(q.id, f.actor.x, f.actor.y + q.dy, f.actor.z, q.db);
      later.splice(i, 1);
      laterPool.push(q);
    }
    const P = ctx.combat ? ctx.combat.players : null;
    if (P) for (let i = 0; i < P.length; i++) flameEmbers(P[i], frame);
  };

  const director = {
    particles,
    core,
    trail,
    decals,
    flash,
    sfx,
    audio,
    stats,
    log,
    /** The wight's own WebAudio stand-in stays silent while this is true (src/actors/ai/wight.js checks it). */
    handlesCues: true,
    /** Inside 'combat:hit' (700): the blade's motion at the contact (the attacker's state is still this step's). */
    capture(e, q) {
      let vx = e.dirX;
      let vy = 0;
      let vz = e.dirZ;
      const f = e.attacker;
      const a = f.act;
      if (!e.crit && a && a.kind === 'attack' && a.row && ctx.combat && ctx.combat.resolver) {
        const tau = a.t - a.S;
        ctx.combat.resolver.blade(f, tau, B0, T0);
        ctx.combat.resolver.blade(f, tau + 1, B1, T1);
        const dx = T1.x - T0.x;
        const dy = T1.y - T0.y;
        const dz = T1.z - T0.z;
        const l = Math.hypot(dx, dy, dz);
        if (l > 1e-4) {
          vx = dx / l;
          vy = dy / l;
          vz = dz / l;
        }
      }
      q.vx = vx;
      q.vy = vy;
      q.vz = vz;
    },
    /** One hit, in the 900 step of its contact frame: every FX and sound layer. */
    hit(q, fe, frame) {
      const v = q.victim;
      const at = q.attacker;
      const surfaceKey = q.guard ? 'shield' : surfaceOf(v);
      const surf = SURFACE[surfaceKey];
      const guardBreak = q.guard === 'break';
      const row = q.row;
      const dealt = q.attackerPlayer >= 0;
      // enemy blows use the taken class for their weight
      // W-17b: a blow on the hero's guard has its own weight (GUARD_FEEL)
      const gfe = !dealt && q.victimPlayer >= 0 ? GUARD_FEEL[q.guard] || null : null;
      const k = dealt ? fe.fx : gfe ? gfe.fx : q.taken === 'heavy' ? 0.7 : 0.2;
      const striker = strikerOf(row?.type);
      const L = log[logN % LOG];
      logN++;
      L.frame = frame;
      L.contactFrame = q.frame;
      L.feel = q.feel;
      L.surface = surfaceKey;
      L.lethal = !!q.lethal;
      L.stanceBreak = !!q.stanceBreak;
      L.attacker = q.attackerId;
      L.victim = q.victimId;
      L.sub = '';
      L.vocal = '';
      L.decal = -1;
      L.kick = 0;
      L.thud = false;
      L.core = 0;
      L.slowmo = -1;

      // --- flash (victim), vignette (hero)
      const vh = handleOf(v);
      const flashKind = q.stanceBreak || guardBreak ? 'stanceBreak' : dealt ? fe.flash : q.taken === 'heavy' ? 'takenHeavy' : 'taken';
      if (!gfe || q.guard === 'break') flash.hit(vh, flashKind, surfaceKey, frame);
      L.flash = flash.levelOf(vh);
      if (q.victimPlayer >= 0 && (!gfe || q.guard === 'break')) {
        if (q.poiseBroken) flash.damage(VIGNETTE.poiseBreak, VIGNETTE.frames, VIGNETTE.hold);
        else flash.damage(q.taken === 'heavy' ? VIGNETTE.heavy : VIGNETTE.light, VIGNETTE.frames, 0);
      }

      // --- FX: flare + cut line at the contact (pulled towards the camera so the body does not hide them), particles
      particles.now = decals.now = frame + 1;
      const cam = ctx.camera;
      let cx = q.x;
      let cy = q.y;
      let cz = q.z;
      if (cam) {
        const ex = cam.position.x - q.x;
        const ey = cam.position.y - q.y;
        const ez = cam.position.z - q.z;
        const el = Math.hypot(ex, ey, ez) || 1;
        cx += (ex / el) * 0.2;
        cy += (ey / el) * 0.2;
        cz += (ez / el) * 0.2;
      }
      const fc = surf.flare;
      const big = q.stanceBreak || q.lethal ? 1.25 : 1;
      // the surface's particles: along the blade's motion, opened away from the body, a little up
      let nx = q.x - v.actor.x;
      let nz = q.z - v.actor.z;
      const nl = Math.hypot(nx, nz);
      if (nl > 1e-3) {
        nx /= nl;
        nz /= nl;
      } else {
        nx = -q.dirX;
        nz = -q.dirZ;
      }
      const wv = surf.blood ? 0.8 : 0.6;
      let sx = q.vx * wv + nx * (1 - wv);
      let sy = q.vy * wv + 0.18;
      let sz = q.vz * wv + nz * (1 - wv);
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;
      const px = q.x + nx * 0.06;
      const pz = q.z + nz * 0.06;
      let count = particles.burst(surf.burst, px, q.y, pz, sx, sy, sz, k);
      if (striker === 'fire') count += particles.burst('ember', px, q.y, pz, sx, sy + 0.3, sz, k);
      L.burst = surf.burst;
      // knees on the ground / a body that falls: the dust ring
      if (q.stanceBreak || q.lethal) count += particles.ring(v.actor.x, v.actor.y, v.actor.z, q.lethal ? 0.6 : 0.2);
      particles.flare(cx, cy, cz, (dealt ? fe.flare : gfe ? gfe.flare : 0.3 + 0.3 * k) * big, fc[0], fc[1], fc[2], q.feel === 'light' ? 4 : 5, 1);
      particles.slash(cx, cy, cz, q.vx, q.vy, q.vz, (dealt ? fe.slash : 0.7 + 0.5 * k) * big, 0.07 + 0.05 * k, fc[0], fc[1], fc[2], 5, 0.9);
      // W-10c: the bright core on top (dealt hits only: the hero's own blows are the ones hidden behind the hero)
      if (dealt && w10c) {
        const cs = (CORE[q.feel] || CORE.light) * big;
        core.now = frame + 1;
        core.flare(cx, cy, cz, cs, fc[0] * CORE.gain, fc[1] * CORE.gain, fc[2] * CORE.gain, CORE.frames, 1);
        L.core = cs;
        stats.cores++;
      }
      // W-10b: bone chips off an undead struck hard (heavy / charged / a kill), thrown along the blade
      if (dealt && surf === SURFACE.undead && (k >= 0.5 || q.lethal)) count += particles.burst('boneChip', px, q.y, pz, sx, sy, sz, k);
      // W-10b: the critical's own mark — a long white streak across the body and a white burst (CRIT_FLASH)
      if (q.crit && q.crit !== 'stomp') {
        const C = CRIT_FLASH;
        const vy0 = v.actor.y + v.height * 0.6;
        // the streak lies across the camera view, tilted (the ER reference's white slash of a riposte / backstab)
        let ax = 1;
        let az = 0;
        if (cam) {
          const ex = cam.position.x - v.actor.x;
          const ez = cam.position.z - v.actor.z;
          const el = Math.hypot(ex, ez) || 1;
          ax = -ez / el;
          az = ex / el;
        }
        particles.slash(cx, vy0, cz, ax, C.tilt, az, C.length, C.width, C.color[0], C.color[1], C.color[2], C.frames, 1);
        particles.slash(cx, vy0, cz, ax, -C.tilt * 0.6, az, C.length * 0.7, C.width * 0.6, C.color[0], C.color[1], C.color[2], C.frames - 2, 0.8);
        particles.flare(cx, vy0, cz, C.flare, C.color[0], C.color[1], C.color[2], C.frames, 1);
        stats.crits++;
      }
      L.particles = count;

      // --- decals: blood under a wounded man; pale dust under an undead struck hard
      if (surf.decal === 'blood') {
        const g = groundAt(v.actor.x + q.vx * 0.45, v.actor.y, v.actor.z + q.vz * 0.45);
        decals.add(DECAL.blood, g.x, g.y, g.z, g.nx, g.ny, g.nz, 0.2 + 0.16 * k);
        L.decal = DECAL.blood;
      } else if (surf.decal === 'dust' && (k >= 0.5 || q.stanceBreak || q.lethal)) {
        const g = groundAt(v.actor.x + q.vx * 0.3, v.actor.y, v.actor.z + q.vz * 0.3);
        decals.add(DECAL.dust, g.x, g.y, g.z, g.nx, g.ny, g.nz, 0.4 + 0.25 * k);
        L.decal = DECAL.dust;
      }

      // --- sound: impact of the pair, sub, vocal — all now
      // the layers come from src/audio/layers.js (W-23 swaps the samples there): weapon class × surface
      const wcls = dealt ? (at.act && at.act.weapon ? at.act.weapon.class : 'sword') : 'enemy';
      const impact = impactOf(row, surfaceKey, wcls);
      const pitch = dealt ? fe.pitch : gfe ? gfe.pitch : q.taken === 'heavy' ? 0.92 : 1;
      const gain = dealt ? fe.gain : q.taken === 'heavy' ? 2 : 0;
      sfx.play(impact, q.x, q.y, q.z, gain, pitch);
      L.sound = impact;
      // layer 3 (the low layer) by situation: LOW_LAYER key; 'light' / 'takenLight' = the W-10c soft thud
      let lowKey = null;
      if (q.lethal && !q.crit) lowKey = 'kill';
      else if (q.stanceBreak || guardBreak) lowKey = 'stanceBreak';
      else if (dealt) lowKey = fe.sub ? q.feel : striker === 'blunt' ? 'blunt' : 'light';
      else if (gfe) lowKey = q.taken === 'heavy' ? 'takenHeavy' : 'guard';
      else if (q.victimPlayer >= 0) lowKey = q.taken === 'heavy' ? 'takenHeavy' : 'takenLight';
      const thud = lowKey === 'light' || lowKey === 'takenLight';
      const low = thud && !w10c ? null : lowOf(lowKey);
      if (low) {
        sfx.play(low.id, q.x, q.y, q.z, low.db || 0, low.rate || 1);
        if (thud) {
          L.thud = true;
          stats.thuds++;
        } else L.sub = low.id;
      }
      if (q.lethal && v.team !== 'player') sfx.play('death_dust', v.actor.x, v.actor.y + 0.8, v.actor.z, 0, 1, 0.1);
      if (q.stanceBreak && surf.vocalBreak) {
        sfx.play(surf.vocalBreak, v.actor.x, v.actor.y + v.height * 0.85, v.actor.z, 0, 1, 0.05);
        L.vocal = surf.vocalBreak;
      } else if (surf.vocal && !q.lethal && rnd() < (q.feel === 'light' ? VOCAL.light : VOCAL.heavy)) {
        sfx.play(surf.vocal, v.actor.x, v.actor.y + v.height * 0.85, v.actor.z, 0, 1, 0.03);
        L.vocal = surf.vocal;
      }
      if (q.victimPlayer >= 0 && q.poiseBroken) sfx.play('poise_break');
      if (q.crit) audio.duckMusic(-4, 0.3);

      // --- body: the victim's hips give along the blow (the spring runs when its hitstop ends); an enemy with a body
      // life (W-10b, src/actors/hitlife.js) already got its full jolt in the combat step
      if (vh && vh.anim && vh.anim.hipKick && !(vh.anim.life && vh.kind === 'enemy')) {
        const kick = dealt ? fe.kick : q.taken === 'heavy' ? 0.02 : 0.01;
        const c = Math.cos(v.actor.yaw);
        const s = Math.sin(v.actor.yaw);
        vh.anim.hipKick((q.dirX * c - q.dirZ * s) * kick, -kick * 0.25, (q.dirX * s + q.dirZ * c) * kick);
        stats.kicks++;
      }
      // --- W-10c: the directional camera kick (the attacking player along the blade; the hit player along the blow)
      if (dealt) {
        const kd = KICK[q.feel] || KICK.light;
        const deg = kd.deg * (q.lethal || q.stanceBreak ? KICK.big : 1);
        sendKick(q.attackerPlayer, deg, kd.inF, kd.outF, q.vx, q.vy, q.vz);
        L.kick = deg;
      }
      if (q.victimPlayer >= 0) {
        const kd = q.taken === 'heavy' || guardBreak ? KICK.takenHeavy : KICK.takenLight;
        const deg = gfe ? KICK.guard[q.guard] || kd.deg : kd.deg;
        sendKick(q.victimPlayer, deg, kd.inF, kd.outF, q.dirX, 0, q.dirZ);
        if (!dealt) L.kick = deg;
      }
      // --- W-10c: the kill blow's slow motion (the last enemy of the fight, a riposte / backstab kill)
      if (w10c && dealt && q.lethal && v.team !== 'player' && !slowmoOff() && ((q.crit && q.crit !== 'stomp') || lastAlive(v))) {
        slow.start = frame + Math.max(1, q.hs | 0);
        slow.hold = SLOWMO.hold;
        slow.ease = SLOWMO.ease;
        L.slowmo = slow.start;
        stats.slowmos++;
      }
      stats.hits++;
      stats.lastHitFrame = frame;
    },
    /** The step's other work (after the hits): trail samples, the stance warning, the reverb zone. */
    step(frame) {
      now = frame;
      particles.now = decals.now = core.now = frame + 1;
      stepSlow(frame);
      trail.step();
      stepLater(frame);
      const F = ctx.combat ? ctx.combat.fighters : null;
      if (F) {
        for (let i = 0; i < F.length; i++) {
          const f = F[i];
          if (f.team === 'player' || !(f.stanceMax > 0)) continue;
          const h = handleOf(f);
          if (!h) continue;
          const low = f.alive && f.act.kind !== 'broken' && f.act.kind !== 'critted' && f.stance / f.stanceMax < STANCE_WARN.below;
          flash.sway(h, low);
          if (low) {
            const next = creakAt.get(f) ?? frame;
            if (frame >= next) {
              sfx.play('creak', f.actor.x, f.actor.y + f.height * 0.6, f.actor.z, 0);
              creakAt.set(f, frame + STANCE_WARN.creakEvery);
              stats.creaks++;
            }
          } else if (creakAt.size && creakAt.has(f)) creakAt.delete(f);
        }
      }
      if (frame % 10 === 0) {
        // reverb by the camera zone of the first player (barrow corridors, chambers: wet; open sky: dry)
        const p = ctx.combat && ctx.combat.players[0];
        const rig = ctx.cameraRig;
        if (p && rig && rig.zones) {
          const z = rig.zones.query(p.actor.x, p.actor.y + 0.1, p.actor.z);
          audio.setReverb(z.inside && (z.tunnel || z.bigChamber) ? 1 : 0);
        }
      }
    },
    /** Render frame: the FX clocks and buffers. `time` = sim frames, fractional. */
    render(alpha) {
      const t = now + (alpha > 1 ? 1 : alpha < 0 ? 0 : alpha);
      particles.update(t);
      core.update(t);
      decals.update(t);
      trail.update();
    },
    /** The last n hit records, oldest first (QA; allocates). */
    logSince(fromFrame = 0) {
      const out = [];
      const n = Math.min(logN, LOG);
      for (let i = 0; i < n; i++) {
        const e = log[(logN - n + i) % LOG];
        if (e.frame >= fromFrame) out.push({ ...e });
      }
      return out;
    },
    dispose() {
      offPhase();
      offWall();
      offRing();
      offCrack();
      offFocus();
      offFinDread();
      offBreak();
      offTorchUp();
      offRelight();
      offHeal();
      offAct();
      offNs1();
      offNs2();
      offCue();
      offLand();
      offCrumble();
      if (slow.start >= 0) setScale(1);
      particles.dispose();
      core.dispose();
      decals.dispose();
      trail.dispose();
      if (ctx.feel === director) ctx.feel = null;
    },
  };
  return director;
}

/**
 * The hit-feel system (STEP_ORDER.events). It also brings the FX pools and the sound effects with it: nothing else
 * has to be registered for the feel (the sandbox bench mode, which lists its systems by hand, gets them too).
 * `&fx=0` leaves the FX and the sounds out (A/B, debugging).
 */
export const SYSTEM = {
  id: 'combat-hit',
  order: STEP_ORDER.events,
  modes: ['game', 'sandbox'],
  async create(ctx) {
    // ctx.input is read per call: the registry may create this system before the input system exists.
    const rumble = (p, kind, amount) => {
      if (ctx.input) ctx.input.rumble(p, kind, amount);
      else ctx.bus.emit('rumble', { player: p, kind, amount });
    };
    let director = null;
    let sound = null;
    if (ctx.scene && ctx.THREE && ctx.params?.get('fx') !== '0') {
      const [P, T, D, F, S, A] = await Promise.all([
        import('../fx/particles.js'), import('../fx/trail.js'), import('../fx/decals.js'), import('../fx/flash.js'), import('../audio/sfx.js'), import('../anim/anim.js'),
      ]);
      director = createDirector(ctx, {
        THREE: ctx.THREE, createParticles: P.createParticles, createTrail: T.createTrail, createDecals: D.createDecals, DECAL: D.DECAL,
        createFlash: F.createFlash, VIGNETTE: F.VIGNETTE, getSfx: S.getSfx, getAnimWorld: A.getAnimWorld, createSfx: S.createSfx,
      });
      ctx.feel = director;
      // W-23: the sound director (footsteps, ambience, music, UI clicks) comes with the sound effects
      sound = (await import('../audio/director.js')).getAudioDirector(ctx);
      await director.sfx.ready;
    }
    const sys = createHitFeel({ bus: ctx.bus, rumble, director });
    return {
      step(frame) {
        if (director) director.flash.step();
        sys.step(frame);
        if (director) director.step(frame);
        if (sound) sound.step(frame);
      },
      render: director ? (alpha) => {
        director.render(alpha);
        sound.render();
      } : undefined,
      dispose() {
        sys.dispose();
        if (director) director.dispose();
        if (sound) sound.dispose();
        if (ctx.audioDirector === sound) ctx.audioDirector = null;
      },
    };
  },
};
