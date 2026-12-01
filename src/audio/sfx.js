// Sound effects (TERV 4.9 "Hangrétegek"; JK-34: the common bank of W-10; W-23 / K-50: recorded CC0 samples). A bank is
// an index (json: per sound id its variants as [offset, length] samples) plus ONE audio file holding every variant one
// after the other. Two generations:
//   - W-23 recorded banks: assets/audio/rec/<bank>.json + .ogg (Opus, mono 48 kHz, baked by qa/audio/bake.mjs from the
//     downloaded recordings — assets/audio/LICENSES/CREDITS.md). Decoded ONCE at load (an OfflineAudioContext: off the
//     main thread, before the first gesture), and every variant plays straight out of that one buffer (no copies).
//   - the synthesized W-10 … W-22 banks (assets/audio/sfx/<family>/*.wav, 16-bit PCM): the fallback when a recorded
//     bank cannot be decoded (or `&sfx=synth`, A/B).
// createSfx(ctx, { url }) keeps taking the OLD synthesized url; REC maps it to its recorded bank.
//
// Playing an id picks a variant that is never the one played last, detunes it by ±6 % and trims it by ±2 dB (the SFX
// row may narrow that), and hands it to the audio engine (src/audio/audio.js) at its world point — the engine's panner
// does the distance and the direction. Every play is also logged in a small ring (frame, id, variant) whether or not
// the page is audible — the feel QA reads the log ("every layer starts on the contact frame").
//
//   const sfx = getSfx(ctx);  await sfx.ready;
//   sfx.play('hit_blade_undead', x, y, z, gainDb, rate, delayS, durS)   → the variant index played (−1: unknown id)
//   sfx.playUi('ui_move', gainDb)                                       → the UI bus (never paused)
//   sfx.pairOf('blade', 'undead')      // the impact sound of a material pair (PAIRS below)
// The random numbers come from a private generator: the gameplay rng and Math.random are never touched (replays).
import { getAudio } from './audio.js';
import { HIT_BY_STRIKER as PAIRS, strikerOf } from './layers.js';

/** Variation of every play (TERV 4.9): pitch ±6 %, level ±2 dB. */
export const VARIATION = Object.freeze({ pitch: 0.06, db: 2 });

/**
 * The mix: level (dB) of each sound, and optional overrides: pitch (± fraction), db (± dB), flat (true: no position —
 * the hero's own body sounds), prio (voice priority 0 ambient … 3 must-hear; default 2), max (instances of this id at
 * once; default 4).
 */
export const SFX = Object.freeze({
  // layer 1: the swoosh, at S − 2 (W-23: the recorded swooshes peak within 12 ms of their start)
  swoosh_light: { gain: -11 },
  swoosh_heavy: { gain: -9 },
  swoosh_dagger: { gain: -13 },
  swoosh_torch: { gain: -10 },
  swoosh_big: { gain: -7 },
  // layer 2: the impact of the material pair
  hit_blade_undead: { gain: -2, prio: 3 },
  hit_blade_straw: { gain: -3, prio: 3 },
  hit_blunt_undead: { gain: -1, prio: 3 },
  hit_fire: { gain: -5, prio: 3 },
  hit_blade_flesh: { gain: -2, prio: 3 },
  hit_blunt_flesh: { gain: -1, prio: 3 },
  hit_blade_metal: { gain: -3, prio: 3 },
  hit_shield: { gain: -2, prio: 3 },
  hit_blade_stone: { gain: -3, prio: 3 },
  parry: { gain: -2, prio: 3 },
  // layer 3: the sub under heavy / charged / critical hits and every blunt hit; the kill-confirm
  sub_heavy: { gain: -4, pitch: 0.04 },
  sub_charged: { gain: -3, pitch: 0.04 },
  sub_kill: { gain: -2, pitch: 0.03, prio: 3 },
  // stance feedback (JK-19b)
  stance_break: { gain: 0, pitch: 0.03, prio: 3 },
  creak: { gain: -13 },
  // layer 4: vocal
  vocal_undead: { gain: -10 },
  vocal_break: { gain: -8 },
  poise_break: { gain: -6, flat: true, prio: 3 },
  // movement / UI
  roll: { gain: -12, flat: true },
  nostamina: { gain: -10, flat: true, pitch: 0.02, db: 0.5 },
  death_dust: { gain: -6 },
  // the barrow-wight's cues (stand-ins; W-22's own bank comes first)
  cue_chain: { gain: -13 },
  cue_ring: { gain: -9, pitch: 0.01, db: 0.5 },
  cue_chant: { gain: -9, pitch: 0.02, db: 0.5 },
  cue_sigh: { gain: -8 },
  cue_swish: { gain: -12 },
  cue_grab: { gain: -4 },
});

/**
 * W-23: the mix rows of the ids that only the recorded banks have (the same fields as SFX; kept apart so the W-10
 * tables and their QA — every SFX id in the synthesized common bank — stay as they were).
 */
export const SFX_REC = Object.freeze({
  // W-23: the hero's movement (src/audio/director.js)
  foot_grass: { gain: -8, prio: 1, max: 2, pitch: 0.05 },
  foot_stone: { gain: -9, prio: 1, max: 2, pitch: 0.05 },
  foot_earth: { gain: -8, prio: 1, max: 2, pitch: 0.05 },
  foot_wood: { gain: -7, prio: 1, max: 2, pitch: 0.05 },
  jump: { gain: -9, prio: 1, max: 1 },
  land: { gain: -5, prio: 2, max: 1 },
  armour: { gain: -8, prio: 0, max: 1 },
  // W-23: progression, banners, wisps, UI
  pickup: { gain: -5, flat: true, prio: 3, max: 2 },
  levelup: { gain: -3, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  wisp: { gain: -8, prio: 0, max: 2 },
  wisp_absorb: { gain: -9, flat: true, prio: 1, max: 3 },
  banner: { gain: -5, flat: true, prio: 3, max: 1, pitch: 0.01, db: 0.5 },
  banner_death: { gain: -4, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  ui_move: { gain: -2, flat: true, max: 2, pitch: 0.02, db: 0.5 },
  ui_ok: { gain: -1, flat: true, max: 2, pitch: 0.02, db: 0.5 },
  ui_back: { gain: -2, flat: true, max: 2, pitch: 0.02, db: 0.5 },
  ui_open: { gain: -2, flat: true, max: 1, pitch: 0.02, db: 0.5 },
  // W-23: the mist's far voices (src/audio/ambience.js)
  mist_cry: { gain: -6, prio: 0, max: 1, pitch: 0.08 },
  // W-23b: the brigands (src/actors/ai/brigand.js cues; the hurt grunt and the arrow's flight from src/audio/director.js)
  br_shout: { gain: -2, prio: 3, max: 2, pitch: 0.05 },
  br_hurt: { gain: -8, prio: 2, max: 2, pitch: 0.05 },
  br_death: { gain: -5, prio: 2, max: 2, pitch: 0.04 },
  br_roar: { gain: -3, prio: 3, max: 1, pitch: 0.04 },
  br_bow_draw: { gain: -11, prio: 1, max: 2 },
  br_bow_release: { gain: -7, prio: 2, max: 2 },
  br_arrow_whiz: { gain: -5, prio: 3, max: 3 },
  br_arrow_thud: { gain: -10, prio: 1, max: 3 },
  // W-23b: the field's crows (W-20h 'area:crows'), the wind's gusts, the first birds of the dawn (src/audio/ambience.js)
  crow_caw: { gain: -7, prio: 0, max: 3, pitch: 0.08 },
  crow_flap: { gain: -9, prio: 0, max: 2, pitch: 0.08 },
  wind_gust: { gain: -9, flat: true, prio: 0, max: 1, pitch: 0.08, db: 2 },
  dawn_bird: { gain: -12, prio: 0, max: 2, pitch: 0.04 },
});
/**
 * W-25: the mix rows of the ids of an enemy's OWN recorded bank (not the common one — SFX_REC is the common bank's):
 * the Black Rider's (src/actors/ai/rider.js cues; assets/audio/rec/rider.json) and his horse's.
 */
export const SFX_OWN = Object.freeze({
  rider_sniff: { gain: -6, prio: 3, max: 1, pitch: 0.04 },
  rider_shriek: { gain: 0, prio: 3, max: 1, pitch: 0.03 },
  rider_hiss: { gain: -9, prio: 2, max: 1, pitch: 0.05 },
  horse_snort: { gain: -8, prio: 1, max: 1, pitch: 0.06 },
  horse_gallop: { gain: -4, prio: 2, max: 1, pitch: 0.03, db: 1 },
  // W-13e: the orc raiders (src/actors/ai/orc.js cues and hurt snarls; assets/audio/rec/orc.json)
  orc_shout: { gain: -2, prio: 3, max: 2, pitch: 0.05 },
  orc_snarl: { gain: -6, prio: 2, max: 2, pitch: 0.06 },
  orc_hurt: { gain: -8, prio: 2, max: 2, pitch: 0.06 },
  orc_death: { gain: -5, prio: 2, max: 2, pitch: 0.05 },
  // W-13f: the wolves (src/actors/ai/wolf.js cues; assets/audio/rec/wolf.json)
  wolf_howl: { gain: -2, prio: 3, max: 2, pitch: 0.05 },
  wolf_growl: { gain: -8, prio: 1, max: 3, pitch: 0.06 },
  wolf_snarl: { gain: -5, prio: 2, max: 2, pitch: 0.06 },
  wolf_bite: { gain: -6, prio: 2, max: 2, pitch: 0.06 },
  wolf_yelp: { gain: -5, prio: 2, max: 2, pitch: 0.07 },
  wolf_whine: { gain: -9, prio: 1, max: 2, pitch: 0.06 },
  wolf_death: { gain: -5, prio: 2, max: 2, pitch: 0.05 },
});
/**
 * W-44: the mix rows of the Shire bank (assets/audio/sfx/shire/shire.json — synthesized, tools/audio/bake-shire.mjs):
 * the zones' rare calls (src/areas/shire/audio-zones.js; prio 0, stealable), the farm dogs / the hound (W-41a / W-41d
 * hand-off), the drovers' and the minibosses' cues (W-41b / W-41e hand-off), the journal's oath / badge (W-58, UI bus).
 */
export const SFX_SHIRE = Object.freeze({
  dog_bark: { gain: -4, prio: 2, max: 2, pitch: 0.06 },
  dog_growl: { gain: -8, prio: 1, max: 2, pitch: 0.06 },
  dog_whine: { gain: -9, prio: 1, max: 2, pitch: 0.06 },
  dog_yelp: { gain: -5, prio: 2, max: 2, pitch: 0.06 },
  dog_bite: { gain: -5, prio: 2, max: 2, pitch: 0.05 },
  dog_sniff: { gain: -12, prio: 1, max: 2, pitch: 0.08 },
  dog_sneeze: { gain: -10, prio: 1, max: 1, pitch: 0.08 },
  hound_bay: { gain: -3, prio: 3, max: 2, pitch: 0.04 },
  hen_cluck: { gain: -10, prio: 0, max: 2, pitch: 0.08 },
  skylark: { gain: -12, prio: 0, max: 1, pitch: 0.06 },
  bird_day: { gain: -11, prio: 0, max: 2, pitch: 0.06 },
  reed_bird: { gain: -12, prio: 0, max: 1, pitch: 0.06 },
  owl: { gain: -10, prio: 0, max: 1, pitch: 0.03 },
  fox_rustle: { gain: -8, prio: 0, max: 1, pitch: 0.1 },
  frog: { gain: -12, prio: 0, max: 2, pitch: 0.08 },
  horse_neigh: { gain: 0, prio: 2, max: 1, pitch: 0.04 },
  mug_clink: { gain: -12, prio: 0, max: 2, pitch: 0.06 },
  lasso_whirl: { gain: -8, prio: 2, max: 1, pitch: 0.04 },
  fire_flare: { gain: -5, prio: 2, max: 2, pitch: 0.06 },
  snore: { gain: -12, prio: 1, max: 2, pitch: 0.06 },
  wake_grunt: { gain: -7, prio: 2, max: 2, pitch: 0.06 },
  spy_whistle: { gain: -3, prio: 3, max: 1, pitch: 0.02, db: 1 },
  whistle: { gain: -3, prio: 3, max: 1, pitch: 0.02, db: 1 },
  chain_swish: { gain: -7, prio: 2, max: 2, pitch: 0.06 },
  chain_rattle: { gain: -9, prio: 1, max: 2, pitch: 0.06 },
  rail_crack: { gain: -3, prio: 3, max: 1, pitch: 0.04 },
  splash: { gain: -5, prio: 2, max: 2, pitch: 0.06 },
  fire_kick: { gain: -5, prio: 2, max: 1, pitch: 0.05 },
  howl_winter: { gain: -4, prio: 2, max: 1, pitch: 0.04 },
  ui_oath: { gain: -4, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  ui_badge: { gain: -5, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  clock_chime: { gain: -14, prio: 0, max: 1, pitch: 0, db: 1 },
  // W-44b: a nightingale far off (Hobbiton at night)
  nightbird: { gain: -12, prio: 0, max: 1, pitch: 0.03 },
});
/** W-44: the Shire bank's url (its own Opus bank: REC maps it to itself). */
export const SHIRE_BANK = 'assets/audio/sfx/shire/shire.json';
/**
 * W-54: the mix rows of the Rivendell bank (assets/audio/sfx/rivendell/rivendell.json — CC0 recordings + sampled
 * instruments, tools/audio/bake-rivendell.mjs): the new enemies (the stone troll W-51a, the wargs' deep layer W-51b,
 * the orc horn and the burning tree W-51c, the crebain W-51d), "Az ár" (the rumble, the foam horses, the stings, the
 * far horn), the ferry Rider's black breath / mist (W-43b), the road's and the hub's zone calls (src/audio/director.js).
 */
export const SFX_RIV = Object.freeze({
  troll_grumble: { gain: -3, prio: 2, max: 2, pitch: 0.05 },
  troll_roar: { gain: 0, prio: 3, max: 1, pitch: 0.04 },
  troll_hurt: { gain: -5, prio: 2, max: 2, pitch: 0.05 },
  troll_crunch: { gain: -4, prio: 2, max: 2, pitch: 0.06 },
  troll_thump: { gain: -2, prio: 2, max: 2, pitch: 0.06 },
  rock_land: { gain: -2, prio: 3, max: 2, pitch: 0.05 },
  troll_petrify: { gain: -2, prio: 3, max: 1, pitch: 0.02, db: 0.5 },
  troll_whoosh: { gain: -7, prio: 2, max: 2, pitch: 0.06 },
  warg_growl: { gain: -7, prio: 1, max: 2, pitch: 0.05 },
  warg_howl: { gain: -3, prio: 2, max: 1, pitch: 0.04 },
  orc_horn: { gain: -1, prio: 3, max: 1, pitch: 0.03, db: 0.5 },
  tree_ignite: { gain: -4, prio: 2, max: 2, pitch: 0.05 },
  tree_burn: { gain: -6, prio: 0, max: 3, pitch: 0.06 },
  branch_crack: { gain: -2, prio: 3, max: 2, pitch: 0.05 },
  crebain_caw: { gain: -7, prio: 1, max: 4, pitch: 0.08 },
  flood_rumble: { gain: 0, flat: true, prio: 3, max: 1, pitch: 0.02, db: 0.5 },
  foam_slap: { gain: -4, prio: 2, max: 4, pitch: 0.08 },
  sting_water: { gain: -3, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  sting_survive: { gain: -3, flat: true, prio: 3, max: 1, pitch: 0, db: 0 },
  elf_horn: { gain: -8, flat: true, prio: 2, max: 1, pitch: 0.01, db: 0.5 },
  black_breath: { gain: -8, prio: 2, max: 1, pitch: 0.06 },
  mist_whoosh: { gain: -6, prio: 2, max: 2, pitch: 0.06 },
  drip: { gain: -12, prio: 0, max: 3, pitch: 0.12 },
  flies: { gain: -16, prio: 0, max: 1, pitch: 0.06 },
  owl_far: { gain: -10, prio: 0, max: 1, pitch: 0.03 },
  bird_dusk: { gain: -12, prio: 0, max: 2, pitch: 0.06 },
  page_turn: { gain: -10, prio: 0, max: 1, pitch: 0.06 },
  yard_clack: { gain: -8, prio: 0, max: 2, pitch: 0.06 },
  whetstone: { gain: -12, prio: 0, max: 1, pitch: 0.05 },
});
/** W-54: the Rivendell bank's url (its own Opus bank: REC maps it to itself). */
export const RIV_BANK = 'assets/audio/sfx/rivendell/rivendell.json';
const defOf = (id) => SFX[id] || SFX_REC[id] || SFX_OWN[id] || SFX_SHIRE[id] || SFX_RIV[id] || { gain: 0 };

/** What strikes: the damage type of the row (frames.js / enemy data `type`). */
export const STRIKERS = Object.freeze(['blade', 'blunt', 'fire']);
/** What is struck: the surface of the victim (hit.js surfaceOf) or of the world. */
export const SURFACES = Object.freeze(['undead', 'straw', 'flesh', 'metal', 'shield', 'stone']);

/**
 * Impact sound by material pair (TERV 4.9 layer 2): striker × surface → sound id. Every pair has an entry; every
 * entry has ≥ 3 variants in the bank (qa/feel/unit.mjs). W-10c: the table lives in src/audio/layers.js (the
 * data-driven layer table, weapon class × material); re-exported here.
 */
export { PAIRS, strikerOf };

/** W-23: the recorded bank of each synthesized one (createSfx's url → assets/audio/rec/). */
export const REC = Object.freeze({
  'assets/audio/sfx/common/common.json': 'assets/audio/rec/common.json',
  'assets/audio/sfx/weapons/weapons.json': 'assets/audio/rec/weapons.json',
  'assets/audio/sfx/spells/spells.json': 'assets/audio/rec/spells.json',
  'assets/audio/sfx/barrowdead/barrowdead.json': 'assets/audio/rec/barrowdead.json',
  'assets/audio/sfx/barrowdead/barrowdead-2h.json': 'assets/audio/rec/barrowdead-2h.json',
  'assets/audio/sfx/crawlhand/crawlhand.json': 'assets/audio/rec/crawlhand.json',
  'assets/audio/sfx/crawlhand/shade.json': 'assets/audio/rec/shade.json',
  'assets/audio/sfx/wight/wight.json': 'assets/audio/rec/wight.json',
  'assets/audio/sfx/rider/rider.json': 'assets/audio/rec/rider.json', // W-25: the Black Rider and his horse
  'assets/audio/sfx/orc/orc.json': 'assets/audio/rec/orc.json', // W-13e: the orc raiders
  'assets/audio/sfx/wolf/wolf.json': 'assets/audio/rec/wolf.json', // W-13f: the wolves
  // W-44: the Shire bank (synthesized, Opus) — no WAV twin; and the mounted Rider's horse: W-41c's hooves + W-44's neigh
  // as Opus (the W-41c WAV, 1.1 MB, is the `&sfx=synth` A/B and the fallback)
  'assets/audio/sfx/shire/shire.json': 'assets/audio/sfx/shire/shire.json',
  'assets/audio/sfx/rider/rider-mount.json': 'assets/audio/sfx/shire/rider-mount.json',
  // W-54: the Rivendell bank (recorded, Opus) — no WAV twin
  'assets/audio/sfx/rivendell/rivendell.json': 'assets/audio/sfx/rivendell/rivendell.json',
});
/** Ids that only the recorded banks have, and what a synthesized fallback bank plays instead ([id, rate]). */
export const FALLBACK = Object.freeze({
  s_bolt: ['s_light', 1.7],
  s_bolt_hit: ['s_light', 2.1],
  // W-23b: the brigands' stand-ins of W-13d (the crows, the gusts and the dawn birds stay silent on the fallback)
  br_bow_draw: ['creak', 1],
  br_bow_release: ['swoosh_dagger', 1],
  br_roar: ['creak', 0.8],
  br_shout: ['poise_break', 0.9],
  br_hurt: ['poise_break', 1],
  br_death: ['poise_break', 0.8],
});

const LOG_SIZE = 128;
/** Beyond this many metres from the camera a sound is not started at all (it would be < −24 dB anyway). */
const CULL = 96;

/** The shared decoder (an OfflineAudioContext decodes without a gesture and off the main thread). */
let decoder = null;
function decodeFile(bytes) {
  if (!decoder) decoder = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: 48000 });
  return decoder.decodeAudioData(bytes);
}

export function createSfx(ctx, { url = 'assets/audio/sfx/common/common.json', seed = 0x9e3779b9 } = {}) {
  const audio = getAudio(ctx);
  const sounds = new Map(); // id → { buffer, offs: [s], durs: [s], n, last, count, def, ends: Float64Array }
  const log = [];
  for (let i = 0; i < LOG_SIZE; i++) log.push({ frame: -1, id: '', variant: -1, played: false, rate: 1, gainDb: 0 });
  let logN = 0;
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const stats = { plays: 0, audible: 0, unknown: 0, loaded: false, sounds: 0, variants: 0, seconds: 0, recorded: false, decodeMs: 0, url: '', capped: 0, culled: 0 };
  let index = null;
  const wantSynth = ctx.params?.get('sfx') === 'synth';
  // W-44: the Shire bank has no synthesized-WAV twin: it is always the Opus one
  const recUrl = !wantSynth || url === SHIRE_BANK || url === RIV_BANK ? REC[url] : null; // (W-54: the Rivendell bank too)

  const record = (id) => sounds.get(id) || { buffer: null, offs: [], durs: [], n: 0, last: -1, count: 0, def: defOf(id), ends: new Float64Array(defOf(id).max ?? 4) };
  function adoptIndex(ix) {
    index = ix;
    for (const [id, e] of Object.entries(ix.sounds)) {
      const rec = record(id);
      rec.n = e.variants.length;
      rec.offs = e.variants.map(([o]) => o / ix.rate);
      rec.durs = e.variants.map(([, n]) => n / ix.rate);
      sounds.set(id, rec);
    }
    stats.sounds = sounds.size;
    stats.variants = [...sounds.values()].reduce((a, r) => a + r.n, 0);
    stats.seconds = ix.seconds;
  }

  /** The synthesized bank's 16-bit WAV → one AudioBuffer (the variants play out of it by offset, like the recorded). */
  function adoptWav(ix, wav) {
    const dv = new DataView(wav);
    let off = 12;
    let dataAt = -1;
    let dataLen = 0;
    while (off + 8 <= dv.byteLength) {
      const id = String.fromCharCode(dv.getUint8(off), dv.getUint8(off + 1), dv.getUint8(off + 2), dv.getUint8(off + 3));
      const size = dv.getUint32(off + 4, true);
      if (id === 'data') {
        dataAt = off + 8;
        dataLen = size;
        break;
      }
      off += 8 + size + (size & 1);
    }
    if (dataAt < 0) throw new Error('sfx: the bank has no data chunk');
    const pcm = new Int16Array(wav, dataAt, dataLen >> 1);
    const f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    return audio.createBuffer(f, ix.rate);
  }

  async function loadBank(u, recorded) {
    const res = await fetch(u);
    if (!res.ok) throw new Error(`sfx: ${u} ${res.status}`);
    const ix = await res.json();
    sounds.clear();
    adoptIndex(ix);
    stats.url = u;
    stats.recorded = recorded;
    if (!audio.allowed || typeof AudioBuffer === 'undefined') return;
    const bytes = await (await fetch(new URL(ix.file, new URL(u, location.href)))).arrayBuffer();
    const t0 = performance.now();
    const buffer = recorded ? await decodeFile(bytes) : adoptWav(ix, bytes);
    stats.decodeMs = Math.round(performance.now() - t0);
    for (const rec of sounds.values()) rec.buffer = buffer;
  }

  async function load() {
    if (recUrl) {
      try {
        await loadBank(recUrl, true);
        stats.loaded = true;
        return;
      } catch (err) {
        console.warn(`sfx: the recorded bank ${recUrl} did not load — the synthesized one plays`, err);
      }
    }
    await loadBank(url, false);
    stats.loaded = true;
  }

  const getFrame = () => (ctx.clock ? ctx.clock.frame : 0);
  const spec = { buffer: null, offset: 0, dur: 0, gain: 1, rate: 1, delay: 0, cut: 0, x: undefined, y: 0, z: 0, prio: 2, ui: false, pan: 0 };

  function playId(id, x, y, z, gainDb, rate, delayS, durS, ui) {
    let rec = sounds.get(id);
    let fr = 1;
    if ((!rec || rec.n === 0) && FALLBACK[id]) {
      rec = sounds.get(FALLBACK[id][0]);
      fr = FALLBACK[id][1];
    }
    if (!rec || rec.n === 0) {
      stats.unknown++;
      return -1;
    }
    // a variant other than the last one (TERV 4.9: never the same twice in a row)
    let v = 0;
    if (rec.n > 1) {
      v = Math.floor(rnd() * (rec.n - 1));
      if (v >= rec.last && rec.last >= 0) v++;
      if (v >= rec.n) v = rec.n - 1;
    }
    rec.last = v;
    rec.count++;
    const def = rec.def;
    const pr = def.pitch ?? VARIATION.pitch;
    const dr = def.db ?? VARIATION.db;
    const r = rate * fr * (1 + (rnd() * 2 - 1) * pr);
    const g = def.gain + gainDb + (rnd() * 2 - 1) * dr;
    let played = false;
    if (rec.buffer) {
      const ac = audio.context;
      const now = ac ? ac.currentTime : 0;
      // the per-id cap: the oldest instance slot must have ended (a flood of the same sound is refused)
      let slot = 0;
      for (let i = 1; i < rec.ends.length; i++) if (rec.ends[i] < rec.ends[slot]) slot = i;
      const positional = !ui && !def.flat && x !== undefined && x === x;
      const c = ctx.camera;
      const far = positional && c ? Math.hypot(x - c.position.x, y - c.position.y, z - c.position.z) > CULL : false;
      if (far) stats.culled++;
      else if (ac && rec.ends[slot] > now) stats.capped++;
      else {
        spec.buffer = rec.buffer;
        spec.offset = rec.offs[v];
        spec.dur = rec.durs[v];
        spec.gain = 10 ** (g / 20);
        spec.rate = r;
        spec.delay = delayS;
        spec.cut = durS;
        spec.x = positional ? x : undefined;
        spec.y = y;
        spec.z = z;
        spec.prio = def.prio ?? 2;
        spec.ui = !!ui;
        played = audio.voice(spec);
        if (played) rec.ends[slot] = audio.context.currentTime + delayS + (durS > 0 ? Math.min(durS, rec.durs[v] / r) : rec.durs[v] / r);
      }
    }
    const L = log[logN % LOG_SIZE];
    logN++;
    L.frame = getFrame();
    L.id = id;
    L.variant = v;
    L.played = played;
    L.rate = r;
    L.gainDb = g;
    stats.plays++;
    if (played) stats.audible++;
    return v;
  }

  const sfx = {
    audio,
    sounds,
    stats,
    log,
    ready: null,
    get index() {
      return index;
    },
    has: (id) => sounds.has(id) || (!!FALLBACK[id] && sounds.has(FALLBACK[id][0])),
    variantsOf: (id) => sounds.get(id)?.n ?? 0,
    pairOf: (striker, surface) => (PAIRS[striker] || PAIRS.blade)[surface] || PAIRS.blade.undead,
    /**
     * Plays a sound at a world point (omit x for a non-positional one). gainDb is added to the SFX row's level,
     * `rate` multiplies the pitch, delayS delays the start, durS > 0 cuts it with a fade. Returns the variant index.
     */
    play(id, x, y, z, gainDb = 0, rate = 1, delayS = 0, durS = 0) {
      return playId(id, x, y, z, gainDb, rate, delayS, durS, false);
    },
    /** A UI sound (the UI bus: plays in the pause menu too). */
    playUi(id, gainDb = 0) {
      return playId(id, undefined, 0, 0, gainDb, 1, 0, 0, true);
    },
    /** The log entries (oldest first) with frame ≥ fromFrame — QA only (allocates). */
    logSince(fromFrame = 0) {
      const out = [];
      const n = Math.min(logN, LOG_SIZE);
      for (let i = 0; i < n; i++) {
        const e = log[(logN - n + i) % LOG_SIZE];
        if (e.frame >= fromFrame) out.push({ ...e });
      }
      return out;
    },
  };
  sfx.ready = load().catch((err) => {
    console.warn('sfx: no bank loaded', err);
  });
  return sfx;
}

/** The sound effects of this page (ctx.sfx), created on first use. */
export function getSfx(ctx) {
  if (!ctx.sfx) ctx.sfx = createSfx(ctx);
  return ctx.sfx;
}
