// W-23: the sound director — everything audible that is not a hit: the hero's footsteps (by surface), jump, landing
// and armour; the progression cues (pick-up, level, the XP wisps, the banners), the UI clicks; and it feeds the
// ambience (src/audio/ambience.js) and the music (src/audio/music.js) with the state of the world.
//
//   const dir = getAudioDirector(ctx);   // created by the hit-feel system (src/combat/hit.js) with the sfx;
//   dir.step(frame)                      // every sim step (footsteps, the world state)
//   dir.render()                         // every render frame (the listener, the music / ambience fades, the UI)
//   dir.stats · dir.state                // QA (qa/audio/audio.mjs)
//   ctx.music                            // the music (setBoss for W-24)
//
// Inputs, all read-only: the hero (ctx.combat.players[0]: actor, body.grounded / landed / fallHeight, act), the camera
// zones (inside a barrow), the atmosphere (ctx.atmos: time.weights night / mist, stats.interior, fires), the terrain
// splat (window.__area.terrain: grass / chalk / soil / rock under the hero), the house (area.json: the hall's wooden
// floor, the flagged yard) and the bus events listed in NOTES-W23-hang-zene.md. Nothing here changes the game state.
//
// W-23b (NOTES-W23b-kis-hangok.md): the brigands' hurt grunts ('combat:hit' on a brigand), the arrows (a whiz when a
// flying arrow passes within BRIGAND.whizWithin of the hero — ctx.brigandArrows, read only — and a thud where one sticks:
// 'brigand:arrow'), the field's crows ('area:crows': wings and caws as the perch takes off), the wind's gusts (the
// field's grass wind, window.__area.field.stats.wind, rising over the time of day's base) and the dawn (time.state).
//
// W-44 (NOTES-W44-megye-hang.md): on the Shire page (window.__shire) the director loads src/areas/shire/audio-zones.js
// (a dynamic import: no other page pays for it) and every world-state tick asks it which zone the hero is in and what
// that zone sounds like — the music's zone bed, the ambience's Shire layer (loops, positional spots, rare calls from the
// Shire bank), the wind level. It also listens for the Rider's cry ('rider:cue' shriek: the rest −18 dB, TERV-2 6.7),
// the banishing at the ferry (the coda), and the journal's 'oath:taken' / 'oath:badge' (W-58: the UI cues).
// W-54 (NOTES-W54-volgyzugoly-hang.md): src/audio/rivendell.js does the same for the road to Rivendell (window.__road)
// and the hub (window.__hub), plays "Az ár" and the new enemies' cues (troll, wargs, orc horn, burning tree, wolf-riders,
// crebain, the ferry Rider's mist / black breath).
import { SHIRE_BANK, createSfx, getSfx } from './sfx.js';
import { createAmbience } from './ambience.js';
import { createMusic } from './music.js';
import { createRivendellAudio } from './rivendell.js';

/** Footsteps: stride (m) by speed (m/s), the speed below which nobody steps, armour rustle every n-th step. */
export const STEP = Object.freeze({ strideWalk: 0.78, strideRun: 1.25, runSpeed: 5.5, minSpeed: 0.45, armourEvery: 2, armourSpeed: 3.5 });
/** Who counts as a hunting enemy for the combat layer: brain state, distance (m). */
export const COMBAT = Object.freeze({ states: ['combat', 'alert'], range: 28 });
/** Splat layer → footstep sound (src/world/terrain.js LAYERS: grass, chalk/path, soil, rock). */
export const SURFACE_STEP = Object.freeze({ grass: 'foot_grass', chalk: 'foot_earth', soil: 'foot_earth', rock: 'foot_stone', stone: 'foot_stone', wood: 'foot_wood' });
const LAYERS = ['grass', 'chalk', 'soil', 'rock'];
/**
 * W-23b, the brigands: the share of plain hits that draw a grunt (a poise / stance break always does), the least gap
 * between two grunts of one man (s), the whiz distance of a passing arrow (m).
 */
export const BRIGAND = Object.freeze({ hurtChance: 0.35, hurtGap: 0.6, whizWithin: 4 });
/** W-23b: the field's wind (src/areas/barrow-downs/field.js WIND) and the rise over it that counts as a gust. */
export const GUST = Object.freeze({ base: Object.freeze({ morning: 1.0, noon: 1.15, mist: 0.45, night: 0.8, dawn: 1.0 }), rise: 1.12, gap: 8, settle: 3 });

/**
 * W-44: the Shire enemies' cue events → the Shire bank (the W-41b / W-41d / W-41e sound hand-offs). `ph` = a placeholder
 * the AI still plays itself ([bank key on ctx, id]): then this sound waits until that line is gone (the AI file's
 * hand-off, NOTES-W44 "Horgok") — never both. `delay` s after the cue (the rail breaks at the blow's contact).
 */
export const SHIRE_CUES = Object.freeze({
  'drover:cue': Object.freeze({ whirl: { id: 'lasso_whirl', db: 0, ph: ['sfx', 'br_bow_draw'] } }),
  'mini:cue': Object.freeze({
    whistle: { id: 'whistle', db: 0, ph: ['sfx', 'br_shout'] }, //            the drover boss calls his men (Ú-10)
    kick: { id: 'fire_kick', db: 0 }, //                                     … kicks the fire apart
    whip: { id: 'chain_swish', db: 0 }, //                                   … the hooked chain
    whipBlocked: { id: 'chain_rattle', db: -2 },
    ring: { id: 'chain_rattle', db: 0 },
    rail: { id: 'rail_crack', db: 0, delay: 0.45 }, //                       the toll-keeper smashes the rail [B: the contact ~27 f]
    fall: { id: 'splash', db: 0 }, //                                         … and falls into the water
    howl: { id: 'howl_winter', db: 0 }, //                                    the white wolf (W-44b: no placeholder any more)
  }),
  'farmdog:cue': Object.freeze({
    bark: { id: 'dog_bark', db: 0, ph: ['wolfSfx', 'wolf_snarl'] },
    growl: { id: 'dog_growl', db: 0, ph: ['wolfSfx', 'wolf_growl'] },
    whine: { id: 'dog_whine', db: 0, ph: ['wolfSfx', 'wolf_whine'] },
    yelp: { id: 'dog_yelp', db: 0, ph: ['wolfSfx', 'wolf_yelp'] },
    bite: { id: 'dog_bite', db: 0, ph: ['wolfSfx', 'wolf_bite'] },
    sniff: { id: 'dog_sniff', db: 0, ph: ['wolfSfx', 'wolf_growl'] },
    sneeze: { id: 'dog_sneeze', db: 0, ph: ['wolfSfx', 'wolf_yelp'] },
  }),
  'hound:cue': Object.freeze({
    bark: { id: 'hound_bay', db: 0, ph: ['wolfSfx', 'wolf_snarl'] },
    growl: { id: 'dog_growl', db: -2, rate: 0.85, ph: ['wolfSfx', 'wolf_growl'] },
    bite: { id: 'dog_bite', db: 0, rate: 0.9, ph: ['wolfSfx', 'wolf_bite'] },
    yelp: { id: 'dog_yelp', db: 0, rate: 0.85, ph: ['wolfSfx', 'wolf_yelp'] },
    whine: { id: 'dog_whine', db: -2, rate: 0.85, ph: ['wolfSfx', 'wolf_whine'] },
    sniff: { id: 'dog_sniff', db: 0, ph: ['wolfSfx', 'wolf_growl'] },
    sneeze: { id: 'dog_sneeze', db: 0, ph: ['wolfSfx', 'wolf_yelp'] },
    death: { id: 'dog_yelp', db: 2, rate: 0.75, ph: ['wolfSfx', 'wolf_death'] },
  }),
});
/** W-44: the sleepers' snore (W-41b 'camp:sleep'): every `every` s while asleep, heard within `range` m of the hero. */
export const SNORE = Object.freeze({ every: [3.2, 5.5], range: 26 });

export function createAudioDirector(ctx) {
  const sfx = getSfx(ctx);
  const audio = sfx.audio;
  const bus = ctx.bus;
  const music = createMusic(ctx, audio);
  ctx.music = music;
  const amb = createAmbience(ctx, audio, sfx);
  const stats = { steps: 0, lands: 0, jumps: 0, surface: '', cues: 0, ui: 0, banners: 0, wisps: 0, brHurt: 0, arrowThuds: 0, whiz: 0, crows: 0, gusts: 0 };
  const state = { inside: 0, night: 0, fog: 0, dark: 0, dawn: false, barrow: 0, combat: 0, rest: false, restMenu: false, dead: false, silence: false, boss: null, fire: null, hx: 0, hy: 0, hz: 0, surface: 'grass' };
  const hero = { x: NaN, z: NaN, dist: 0, air: 0, steps: 0, lastFrame: -1 };
  let banishUntil = -1;
  let tale = null; // the fire tale's duck: { x, z, until }
  let lastRender = 0;
  let wispAt = 0;
  const offs = [];
  const fire = { x: 0, y: 0, z: 0, d: 0 };
  // W-23b
  let seed = 0x5bd1e995;
  const rnd = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 4294967296;
  };
  const hurtAt = new WeakMap(); // brigand fighter → performance.now() of its last grunt
  const whizzed = new Set(); // ids of the arrows that already whizzed past
  const gust = { at: -1e9, stateAt: -1e9, state: '' };
  // W-44: the Shire (null until the page turns out to be the Shire)
  const shire = { checked: false, mod: null, sfx: null, zone: '', spec: null, codaUntil: -1, switches: 0, lastSwitchMs: 0, maxSwitchMs: 0, banks: { shire: null, mount: null } };
  // W-54: Rivendell — the road's and the hub's zones, "Az ár", the new enemies' cues (src/audio/rivendell.js)
  const rivAudio = createRivendellAudio(ctx, { sfx, audio, music, amb, state, on: (ev, fn) => bus && offs.push(bus.on(ev, fn)), rnd: () => rnd(), fighterById: (id) => ctx.combat?.fighters?.find?.((q) => q.id === id || q.owner?.id === id) || null, heroF: () => ctx.combat?.players?.[0] || null });
  function shireBank() {
    if (!shire.sfx) {
      shire.sfx = createSfx(ctx, { url: SHIRE_BANK, seed: 0x44a11e });
      shire.banks.shire = shire.sfx;
    }
    return shire.sfx;
  }

  // ------------------------------------------------------------------------------------------- events
  const on = (ev, fn) => bus && offs.push(bus.on(ev, fn));
  const heroF = () => ctx.combat?.players?.[0] || null;
  on('combat:phase', (e) => {
    if (e.team !== 'player' || e.phase !== 'start' || e.kind !== 'jump') return;
    const f = heroF();
    if (!f) return;
    sfx.play('jump', f.actor.x, f.actor.y + 0.3, f.actor.z);
    stats.jumps++;
  });
  on('progression:loot', (e) => {
    if (e && e.ok) sfx.play('pickup');
  });
  on('progression:levelUp', () => sfx.play('levelup'));
  on('progression:xp', (e) => {
    const v = e && ctx.combat?.fighters?.find?.((f) => f.id === e.id);
    if (v) sfx.play('wisp', v.actor.x, v.actor.y + 1, v.actor.z);
  });
  on('fx:wispAbsorb', () => {
    const now = performance.now();
    if (now - wispAt < 110) return; // a stream of wisps: a soft trickle, not a machine gun
    wispAt = now;
    sfx.play('wisp_absorb');
    stats.wisps++;
  });
  // W-23b: a brigand hit — a living man grunts (a poise / stance break always, a plain hit sometimes; never the killing blow:
  // the death groan is the brigand AI's cue). W-41d: the drovers (Lotho's men, the brigand family) and the southern spy
  // grunt the same way.
  const GRUNTS = /^(brigand|drover)-|^spy$/;
  function brigandHit(e) {
    const v = e?.victim;
    const id = v?.owner?.def?.id;
    if (!id || !GRUNTS.test(id) || e.lethal || e.guard || !(e.damage > 0)) return;
    const now = performance.now();
    if (now - (hurtAt.get(v) ?? -1e9) < BRIGAND.hurtGap * 1000) return;
    if (!(e.poiseBroken || e.stanceBreak || e.flinch) && rnd() >= BRIGAND.hurtChance) return;
    hurtAt.set(v, now);
    sfx.play('br_hurt', v.actor.x, v.actor.y + (v.height ?? 1.75) * 0.88, v.actor.z, 0, 1, 0.03);
    stats.brHurt++;
  }
  on('combat:hit', brigandHit);
  // W-23b: the arrows — a thud where one sticks (a hit / a block sounds through the hit layers)
  on('brigand:arrow', (e) => {
    if (!e) return;
    if (e.kind === 'stuck') {
      sfx.play('br_arrow_thud', e.x, e.y, e.z);
      stats.arrowThuds++;
    }
    if (e.kind !== 'fire') whizzed.delete(e.id);
  });
  // W-23b: the crows take off — the wings at once, then two or three caws from the rising flock
  on('area:crows', (e) => {
    if (!e || state.inside > 0.5) return;
    const x = e.x;
    const y = (e.h ?? 0) + 0.3;
    const z = -e.y;
    sfx.play('crow_flap', x, y, z);
    sfx.play('crow_flap', x + 0.6, y + 0.4, z - 0.4, -3, 1, 0.12 + rnd() * 0.1);
    const n = 2 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) sfx.play('crow_caw', x + (rnd() - 0.5) * 3, y + 1 + i, z + (rnd() - 0.5) * 3, -i * 2, 1, 0.2 + i * (0.45 + rnd() * 0.4));
    stats.crows++;
  });
  on('restmenu:open', () => {
    state.restMenu = true;
  });
  on('restmenu:close', () => {
    state.restMenu = false;
  });
  on('progression:death', () => {
    state.dead = true;
  });
  on('sandbox:heroDied', () => {
    state.dead = true;
  });
  on('progression:respawn', () => {
    state.dead = false;
  });
  on('sandbox:respawn', () => {
    state.dead = false;
  });
  // W-24's boss bar: the boss track (and after the banishing: a cut, 2 s of silence — TERV 3.9 / FE 12.6)
  on('boss:bar', (e) => {
    if (e.op === 'show') music.setBoss(e.id || 'boss', e.phase || 0);
    else if (e.op === 'phase') music.setBoss(music.current === 'boss' ? 'boss' : e.id || 'boss', e.phase || 0);
    else if (e.op === 'hide') music.setBoss(null);
    else if (e.op === 'banished') {
      music.setBoss(null);
      banishUntil = performance.now() + 2000;
      if (shire.mod) shire.codaUntil = performance.now() + 180000; // W-44: the far bank's soft theme, once
    }
  });
  // W-44: the Rider's cry — everything else steps back (TERV-2 6.7 "a kiáltás alatt minden más −18 dB")
  on('rider:cue', (e) => {
    if (e?.cue !== 'shriek' && e?.cue !== 'defeated') return;
    audio.duckMusic(-18, 1.6);
    amb.duck(-18, 1.6);
  });
  // W-44: the Shire enemies' cues (SHIRE_CUES): queued, played on the next step unless the AI played its placeholder
  const cueQueue = [];
  for (const [ev, table] of Object.entries(SHIRE_CUES)) {
    on(ev, (e) => {
      const r = e && table[e.cue];
      if (!r) return;
      if (cueQueue.length < 16) cueQueue.push({ r, x: e.x, y: e.y, z: e.z, frame: ctx.clock ? ctx.clock.frame : 0 });
    });
  }
  // the fire catching (a bale / the reeds) and the lantern's pool (W-41b 'drover:fire')
  on('drover:fire', (e) => {
    if (!e || (e.phase !== 'ignite' && e.phase !== 'land')) return;
    shireBank().play('fire_flare', e.x, (e.y ?? state.hy) + 0.4, e.z, e.phase === 'land' ? -4 : 0);
    stats.shireCues = (stats.shireCues || 0) + 1;
  });
  // the spy's signal (W-41d 'spy:signal' arm): the whistle that calls the band
  on('spy:signal', (e) => {
    if (e?.phase !== 'arm') return;
    shireBank().play('spy_whistle', e.x, e.y + 1.5, e.z);
    stats.shireCues = (stats.shireCues || 0) + 1;
  });
  // the sleepers (W-41b 'camp:sleep'): a snore now and then, a grunt when they stir / wake
  const sleepers = new Map(); // enemy id → next snore (performance.now ms)
  const fighterById = (id) => ctx.combat?.fighters?.find?.((q) => q.id === id || q.owner?.id === id) || null;
  on('camp:sleep', (e) => {
    if (!e) return;
    if (e.phase === 'asleep' || e.phase === 'lieDown') sleepers.set(e.id, performance.now() + 1000 + rnd() * 2500);
    else {
      sleepers.delete(e.id);
      if (e.phase === 'stir' || e.phase === 'wake') {
        const q = fighterById(e.id);
        if (q) shireBank().play('wake_grunt', q.actor.x, q.actor.y + 0.4, q.actor.z, e.phase === 'stir' ? -4 : 0);
      }
    }
  });
  function stepShireCues() {
    if (cueQueue.length) {
      for (let i = 0; i < cueQueue.length; i++) {
        const q = cueQueue[i];
        const r = q.r;
        if (r.ph) {
          const b = ctx[r.ph[0]];
          let played = false;
          if (b?.log) for (const L of b.log) if (L.id === r.ph[1] && Math.abs(L.frame - q.frame) <= 1) played = true;
          if (played) continue; // the AI still plays its placeholder: hand-off pending
        }
        // W-44b (W-42 hand-off): the hero hears worse in the rain (ctx.weather.hearMul, 0.8) — the enemies a little quieter
        const hear = ctx.weather?.rain ? Math.max(0.5, Math.min(1, ctx.weather.hearMul ?? 0.8)) : 1;
        shireBank().play(r.id, q.x, q.y, q.z, (r.db || 0) + 20 * Math.log10(hear), r.rate || 1, r.delay || 0);
        stats.shireCues = (stats.shireCues || 0) + 1;
      }
      cueQueue.length = 0;
    }
    if (sleepers.size) {
      const now = performance.now();
      for (const [id, t] of sleepers) {
        if (now < t) continue;
        sleepers.set(id, now + (SNORE.every[0] + rnd() * (SNORE.every[1] - SNORE.every[0])) * 1000);
        const q = fighterById(id);
        if (!q || !q.alive) {
          sleepers.delete(id);
          continue;
        }
        if (Math.hypot(q.actor.x - state.hx, q.actor.z - state.hz) > SNORE.range) continue;
        shireBank().play('snore', q.actor.x, q.actor.y + 0.3, q.actor.z);
      }
    }
  }
  // W-58: the journal's oath and badge (the UI bus; the Shire bank, loaded on first use)
  on('oath:taken', () => shireBank().playUi('ui_oath'));
  // W-44b: src/progression/oaths.js emits the two cues on this page's bus (its functions stay pure without it)
  import('../progression/oaths.js').then((m) => m.oathEvents?.(ctx.bus)).catch(() => {});
  on('oath:badge', () => shireBank().playUi('ui_badge'));
  // the fire tale (a text card read by the hearth): the music steps back while it is open
  on('area:card', () => {
    const f = heroF();
    if (!f) return;
    tale = { x: f.actor.x, z: f.actor.z, until: performance.now() + 25000 };
    audio.duckTale(true);
  });

  // ------------------------------------------------------------------------------------------- the world state
  const area = () => (typeof window !== 'undefined' ? window.__area : null);
  /** The ground layer under a world point (the splat weights of src/world/terrain.js), the house, the barrows. */
  function surfaceAt(x, y, z) {
    if (state.inside > 0.5) return shire.mod ? 'wood' : 'stone'; // W-44: the Shire's rooms have wooden floors
    const A = area();
    const hd = A?.area?.house;
    if (hd) {
      const mx = x;
      const my = -z;
      const inR = (r) => r && mx >= r.x[0] && mx <= r.x[1] && my >= r.y[0] && my <= r.y[1];
      if (inR(hd.hall) && Math.abs(y - (A.house?.floorY ?? y)) < 0.6) return 'wood';
      if (inR(hd.yard)) return 'stone';
    }
    const T = A?.terrain;
    const splat = T?.uniforms?.uTSplat?.value?.image?.data;
    const tile = T?.heightfield?.tile;
    if (splat && tile) {
      const tx = Math.floor(x / 64);
      const tz = Math.floor(z / 64);
      const t = tile(tx, tz);
      if (t && t.slot !== undefined) {
        const col = Math.min(127, Math.max(0, Math.round((x - tx * 64) * (127 / 64))));
        const row = Math.min(127, Math.max(0, Math.round((z - tz * 64) * (127 / 64))));
        const o = (t.slot * 128 * 128 + row * 128 + col) * 4;
        let best = 0;
        for (let k = 1; k < 4; k++) if (splat[o + k] > splat[o + best]) best = k;
        // standing well above the ground (a stone, a ledge, a barrow roof slab): stone
        const g = T.heightAt(x, z);
        if (g === g && y - g > 0.35) return 'stone';
        return LAYERS[best];
      }
    }
    return 'grass';
  }

  function worldState(f) {
    const at = ctx.atmos;
    const w = at?.time?.weights;
    state.night = w ? w.night || 0 : 0;
    state.fog = ctx.fogOverride != null ? ctx.fogOverride : at?.time ? Math.min(1, (w?.mist ?? 0) + (at.time.local?.valleyEvening ?? 0)) : 0;
    let inside = at?.stats?.interior;
    if (inside === undefined && f && ctx.cameraRig?.zones) {
      const z = ctx.cameraRig.zones.query(f.actor.x, f.actor.y + 0.1, f.actor.z);
      inside = z && z.inside ? 1 : 0;
    }
    state.inside = inside || 0;
    state.barrow = state.inside;
    state.dark = Math.max(state.night, state.fog);
    state.dawn = at?.time?.state === 'dawn'; // W-23b: the first birds (src/audio/ambience.js)
    // the nearest lit fire (a campfire / the hearth; the hand torch is not a fire to rest by)
    state.fire = null;
    const list = at?.fires?.fires;
    if (f && list) {
      let bd = Infinity;
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        if (!q.lit || q.kind === 'torch') continue;
        const d = Math.hypot(q.x - f.actor.x, q.z - f.actor.z);
        if (d < bd) {
          bd = d;
          fire.x = q.x;
          fire.y = q.y;
          fire.z = q.z;
        }
      }
      if (bd < Infinity) {
        fire.d = bd;
        state.fire = fire;
      }
    }
    // hunting enemies near the hero
    let hunt = 0;
    const F = ctx.combat?.fighters;
    if (f && F) {
      for (let i = 0; i < F.length; i++) {
        const e = F[i];
        if (e.team === 'player' || !e.alive) continue;
        const st = e.owner?.brain?.state;
        if (!st || !COMBAT.states.includes(st)) continue;
        if (Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) > COMBAT.range) continue;
        hunt++;
      }
    }
    state.combat = hunt ? Math.min(1, 0.7 + 0.15 * hunt) : 0;
    // by a lit fire with nobody hunting, or in the rest menu: the calm theme
    state.rest = state.restMenu || (!!state.fire && state.fire.d < 6 && hunt === 0);
    state.silence = performance.now() < banishUntil;
    if (f) {
      state.hx = f.actor.x;
      state.hy = f.actor.y;
      state.hz = f.actor.z;
    }
    if (dir.force) Object.assign(state, dir.force);
    if (shire.mod) shireState(f); // W-44: after the QA force (a forced night is the zone's night)
    else rivAudio.worldState(); // W-54: the road to Rivendell / the hub (when it is one of those pages)
    audio.setFog(state.fog);
  }

  // ------------------------------------------------------------------------------------------- W-44: the Shire
  function shireCheck(frame) {
    // the area publishes window.__shire at the end of its createScene: look for it a few times during the first seconds
    // (`&shireaudio=1`: the Shire layer on any page — QA / the audition of the zones without the area)
    const forced = ctx.params?.get?.('shireaudio') === '1';
    if (typeof window === 'undefined' || (!window.__shire && !forced)) {
      if (frame > 900) shire.checked = true;
      return;
    }
    shire.checked = true;
    import('../areas/shire/audio-zones.js')
      .then((m) => {
        shire.mod = m;
        shireBank();
        // the mounted Rider's horse bank (the same ctx key and url as src/actors/ai/rider-mounted.js: one bank per page)
        if (!ctx.riderMountSfx) ctx.riderMountSfx = createSfx(ctx, { url: 'assets/audio/sfx/rider/rider-mount.json', seed: 0x41c3 });
        shire.banks.mount = ctx.riderMountSfx;
      })
      .catch((err) => console.warn('audio: the Shire zones did not load', err));
  }
  const spotsOut = [];
  function shireState(f) {
    const M = shire.mod;
    // QA: `dir.at = { x, y }` (a map point) stands in for the hero's place
    const mx = dir.at ? dir.at.x : state.hx;
    const my = dir.at ? dir.at.y : -state.hz;
    const t0 = performance.now();
    const id = M.zoneAt(mx, my, { inside: state.inside });
    // the world as the zone table needs it
    let riderDist = Infinity;
    const F = ctx.combat?.fighters;
    if (F) {
      for (let i = 0; i < F.length; i++) {
        const e = F[i];
        if (!e.alive || e.owner?.def?.id !== 'rider') continue;
        riderDist = Math.min(riderDist, Math.hypot(e.actor.x - state.hx, e.actor.z - state.hz));
      }
    }
    // the rain: W-42's weather (ctx.weather), else the W-40c Green Hill flag
    const rain = ctx.weather ? !!ctx.weather.rain : !!window.__shire?.greenhill?.R?.raining;
    const w = { night: state.night, dawn: state.dawn, rain, riderDist, elfDist: Math.hypot(mx - M.ELF.at[0], my - M.ELF.at[1]), coda: performance.now() < shire.codaUntil };
    const spec = M.soundOf(id, w);
    // the positional loops: by distance (and through the walls of a room)
    spotsOut.length = 0;
    for (const p of M.SPOTS) {
      const d = Math.hypot(mx - p.at[0], my - p.at[1]);
      if (d > p.r) {
        spotsOut.push({ id: p.id, gain: 0 });
        continue;
      }
      let g = p.level * Math.min(1, (p.r - d) / (p.r * 0.4));
      if (p.night && state.night < 0.3 && !state.dawn) g = 0;
      if (p.inside !== undefined) g *= id === 'M05in' || id === 'M09in' ? p.inside : p.outside;
      else if (state.inside > 0.5) g *= 0.45;
      spotsOut.push({ id: p.id, gain: g, x: p.at[0], y: state.hy + (p.h ?? 0), z: -p.at[1] });
    }
    if (id !== shire.zone) {
      shire.zone = id;
      shire.switches++;
      // the new zone's loops: decode now (off the main thread), before their fade-in asks for them
      amb.preload(Object.keys(spec.loops));
    }
    state.zone = spec;
    state.zoneId = id;
    state.windMul = spec.wind;
    state.cries = spec.cries;
    state.shire = { loops: spec.loops, spots: spotsOut, calls: spec.calls, banks: shire.banks };
    shire.spec = spec;
    const ms = performance.now() - t0;
    shire.lastSwitchMs = ms;
    if (ms > shire.maxSwitchMs) shire.maxSwitchMs = ms;
    if (ms > 2) shire.slowTicks = (shire.slowTicks || 0) + 1; // W-44b QA: how often a tick is slow (a GC pause lands in one now and then)
    shire.ticks = (shire.ticks || 0) + 1;
  }

  // ------------------------------------------------------------------------------------------- footsteps
  function stepHero(f, frame) {
    const a = f.actor;
    const b = f.body;
    if (hero.x !== hero.x || frame - hero.lastFrame > 2) {
      hero.x = a.x;
      hero.z = a.z;
      hero.dist = 0;
    }
    hero.lastFrame = frame;
    const d = Math.hypot(a.x - hero.x, a.z - hero.z);
    hero.x = a.x;
    hero.z = a.z;
    const grounded = b ? b.grounded : !f.act?.airborne;
    if (b && b.landed) {
      // a real fall: the landing thud and a step; a small hop: only the step
      const surf = surfaceAt(a.x, a.y, a.z);
      if (b.fallHeight > 0.5 || hero.air > 12) {
        sfx.play('land', a.x, a.y + 0.1, a.z, Math.min(3, b.fallHeight * 1.5 - 2));
        stats.lands++;
      }
      sfx.play(SURFACE_STEP[surf] || 'foot_grass', a.x, a.y + 0.05, a.z, 0);
      hero.dist = 0;
    }
    hero.air = grounded ? 0 : hero.air + 1;
    if (!grounded || !f.alive) return;
    const kind = f.act?.kind;
    if (kind === 'roll' || kind === 'backstep') {
      hero.dist = 0;
      return;
    }
    const speed = d * 60;
    if (speed < STEP.minSpeed || d > 1.5) return; // standing, or a teleport
    hero.dist += d;
    const k = Math.min(1, speed / STEP.runSpeed);
    const stride = STEP.strideWalk + (STEP.strideRun - STEP.strideWalk) * k;
    if (hero.dist < stride) return;
    hero.dist -= stride;
    hero.steps++;
    const surf = surfaceAt(a.x, a.y, a.z);
    state.surface = surf;
    stats.surface = surf;
    // a light walk is soft; a run is fuller
    sfx.play(SURFACE_STEP[surf] || 'foot_grass', a.x, a.y + 0.05, a.z, -4 + 5 * k);
    if (speed > STEP.armourSpeed && hero.steps % STEP.armourEvery === 0) sfx.play('armour', a.x, a.y + 1.1, a.z, -3 + 3 * k);
    stats.steps++;
  }

  // ------------------------------------------------------------------------------------------- W-23b: arrows, gusts
  /** A flying arrow passing the hero: one whiz per arrow, where it is (ctx.brigandArrows.list, read only). */
  function stepArrows(f) {
    const list = ctx.brigandArrows?.list;
    if (!list || !list.length || !f) return;
    const hy = f.actor.y + 1.3;
    const r2 = BRIGAND.whizWithin * BRIGAND.whizWithin;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.stuck || whizzed.has(a.id)) continue;
      const dx = a.x - f.actor.x;
      const dy = a.y - hy;
      const dz = a.z - f.actor.z;
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      whizzed.add(a.id);
      sfx.play('br_arrow_whiz', a.x, a.y, a.z);
      stats.whiz++;
    }
    if (whizzed.size > 64) whizzed.clear();
  }
  /** The field's gust (its grass wind rising over the time of day's base): one gust sound, outside only. */
  function stepGust(now) {
    const st = ctx.atmos?.time?.state || 'morning';
    if (st !== gust.state) {
      gust.state = st;
      gust.stateAt = now;
    }
    const w = typeof window !== 'undefined' ? window.__area?.field?.stats?.wind : undefined;
    if (!(w > 0) || state.inside > 0.5) return;
    if (now - gust.stateAt < GUST.settle * 1000 || now - gust.at < GUST.gap * 1000) return;
    if (w / (GUST.base[st] ?? 1) < GUST.rise) return;
    gust.at = now;
    // quieter in the fog, a little fuller at night (the wind beds' own colour)
    sfx.play('wind_gust', undefined, 0, 0, -3 * state.fog + 1.5 * state.night);
    stats.gusts++;
  }

  // ------------------------------------------------------------------------------------------- UI (the DOM, read only)
  const ui = { menus: null, menusAt: -1e9, open: new Map(), banner: null, bannerCls: '' };
  function watchUi(now) {
    if (typeof document === 'undefined') return;
    if (now - ui.menusAt > 2000) {
      ui.menus = document.querySelectorAll('.ui-menu');
      ui.banner = document.querySelector('#hud .banner');
      ui.menusAt = now;
    }
    for (const m of ui.menus) {
      const vis = !m.hidden && m.isConnected;
      const prev = ui.open.get(m);
      if (!vis) {
        if (prev) {
          sfx.playUi('ui_back');
          stats.ui++;
          ui.open.delete(m);
        }
        continue;
      }
      const sel = m.querySelector('li.sel');
      const head = m.firstElementChild ? m.firstElementChild.textContent.slice(0, 40) : '';
      const key = sel ? sel.getAttribute('data-i') : '';
      const val = sel ? sel.lastElementChild?.textContent || '' : '';
      if (!prev) {
        sfx.playUi('ui_open');
        stats.ui++;
        ui.open.set(m, { key, head, val });
        continue;
      }
      if (head !== prev.head) sfx.playUi('ui_ok');
      else if (key !== prev.key) sfx.playUi('ui_move');
      else if (val !== prev.val) sfx.playUi('ui_move', -3);
      else continue;
      stats.ui++;
      prev.key = key;
      prev.head = head;
      prev.val = val;
    }
    // the HUD's centred banner restarts its animation class (ba / bb) every time it shows
    const B = ui.banner;
    if (B && B.className !== ui.bannerCls) {
      const was = ui.bannerCls;
      ui.bannerCls = B.className;
      if (was && /\bb[ab]\b/.test(B.className)) {
        sfx.play(B.classList.contains('gold') ? 'banner' : 'banner_death');
        stats.banners++;
      }
    }
  }

  const dir = {
    /** QA: state fields forced over the world's (e.g. { dark: 1 } or { combat: 1 }); null = the world decides. */
    force: null,
    /** W-23b QA: the brigand grunt rule on a (fake) 'combat:hit' payload. */
    brigandHit,
    stats,
    state,
    music,
    ambience: amb,
    /** W-44: the Shire state (QA): zone, spec, the bank, the tick cost. */
    shire,
    /** W-44 QA: a map point { x, y } that stands in for the hero's place in the zone lookup (null: the hero). */
    at: null,
    /** W-54: the Rivendell state (QA): kind, zone, spec, the flood, the bank, the counters. */
    riv: rivAudio.riv,
    step(frame) {
      if (!shire.checked && frame % 30 === 3) shireCheck(frame);
      const f = heroF();
      if (frame % 6 === 0) worldState(f);
      else if (dir.force) Object.assign(state, dir.force);
      if (f) stepHero(f, frame);
      stepArrows(f);
      stepShireCues();
      rivAudio.step(frame);
      if (tale && f && (performance.now() > tale.until || Math.hypot(f.actor.x - tale.x, f.actor.z - tale.z) > 2.6)) {
        tale = null;
        audio.duckTale(false);
      }
    },
    render() {
      const now = performance.now();
      const dt = lastRender ? Math.min(0.1, (now - lastRender) / 1000) : 1 / 60;
      lastRender = now;
      if (ctx.camera) audio.setListener(ctx.camera);
      music.update(state, dt);
      amb.update(state, dt);
      stepGust(now);
      watchUi(now);
    },
    dispose() {
      for (const off of offs) off();
      music.dispose();
      amb.dispose();
      if (ctx.music === music) ctx.music = null;
    },
  };
  rivAudio.bind(dir);
  return dir;
}

/** The sound director of this page (ctx.audioDirector), created on first use. */
export function getAudioDirector(ctx) {
  if (!ctx.audioDirector) ctx.audioDirector = createAudioDirector(ctx);
  return ctx.audioDirector;
}
