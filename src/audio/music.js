// W-23 (K-51): the background music — quiet, melancholic beds that follow the place and the moment, a combat layer
// that rises while enemies are hunting the hero, a calm theme by the fire, a hook for the boss (W-24).
//
//   const music = createMusic(ctx, audio);       // src/audio/director.js owns it (ctx.music)
//   music.update(state, dtS)                     // every RENDER frame (the seams run in the pause menu too):
//                                                //   { dark 0..1, barrow 0..1, combat 0..1, rest, dead,
//                                                //   boss (id | null), silence (true: everything out, e.g. a banishing) }
//   music.setBoss(id, phase)                     // W-24: the boss track (null = off); the 'boss:bar' event does it too
//   music.stats / music.current                  // QA: the bed playing, the layer level, the transitions
//
// Streaming, not decoding: every track is an <audio> element (lazily created the first time its state comes up,
// `preload = 'auto'` only then) feeding a MediaElementAudioSourceNode → its own gain → the music bus. Nothing is
// fetched at boot and no PCM is held in memory. A track loops with TWO elements: the baked file is the loop plus its
// own first `tail` seconds (qa/audio/bake.mjs), so at `loop` seconds the other element starts from 0 and the old one
// fades out over the tail — the seam is covered by identical music, there is never a gap.
//
// Beds (one at a time, cross-faded): boss > rest (by a lit fire / in the rest menu) > barrow (inside a mound) > dark
// (night or mist) > explore (day; the two day pieces take turns, with a silent stretch of wind between them — the
// downs are still mostly quiet, TERV 3.9 / KUTATÁS §5). The combat layer (low drums, ~90 bpm) is added on top of the
// bed and the bed dips under it.
//
// W-44 (the Shire, NOTES-W44-megye-hang.md): the original synthesized Shire pieces (assets/audio/music/shire/,
// tools/audio/bake-shire.mjs). On the Shire page the director passes `zone` = the zone's sound (src/areas/shire/
// audio-zones.js soundOf): its `bed` replaces the dark / explore choice (null = silence), `bedDb` / `bedLevel` set the
// bed's level (e.g. the soft theme at −14 dB in Hobbiton, the Rider's drone by his distance), `once` plays the bed one
// pass per visit (Bag End: the theme once, then silence), `rest` / `combat` replace the fire theme and the combat layer.
// The ferry boss (TERV-2 6.7) has its own phases: BOSS_SCORES. W-44b: the pieces are played by sampled instruments now
// (CC0 VSCO 2 CE / VCSL — the same notes), and Hobbiton has a night piece (shire_night).
// W-54 (NOTES-W54-volgyzugoly-hang.md): the road's dark string pad (riv_road), the Rivendell theme, the Hall of Fire's
// song without words (riv_hall), the set-piece "Az ár" (flood, a boss score); the zones of the road / the hub pass them
// the same way as the Shire's (src/areas/rivendell-road/audio-zones.js, src/areas/rivendell/audio-zones.js).

/** The tracks (assets/audio/rec/music/<id>.ogg): level (linear, before the music slider), loop length, tail (s). */
export const TRACKS = Object.freeze({
  explore: { file: 'mus_explore', gain: 0.32, loop: 85.33, tail: 3 },
  explore2: { file: 'mus_explore2', gain: 0.3, loop: 101.5, tail: 3 },
  dark: { file: 'mus_dark', gain: 0.34, loop: 144.065, tail: 3 },
  barrow: { file: 'mus_barrow', gain: 0.42, loop: 65.9, tail: 3 },
  rest: { file: 'mus_rest', gain: 0.32, loop: 105.3, tail: 3 },
  boss: { file: 'mus_boss', gain: 0.42, loop: 60, tail: 3 },
  combat: { file: 'mus_combat', gain: 0.3, loop: 21.405, tail: 2 },
  // W-44: the Shire (synthesized, original; loop = the baked loop length, qa/audio/out/w44-bake.json)
  shire_theme: { file: 'mus_shire_theme', base: 'assets/audio/music/shire/', gain: 0.34, loop: 68.5714, tail: 3 },
  shire_soft: { file: 'mus_shire_soft', base: 'assets/audio/music/shire/', gain: 0.34, loop: 40, tail: 3 },
  shire_fire: { file: 'mus_shire_fire', base: 'assets/audio/music/shire/', gain: 0.32, loop: 43.6364, tail: 3 },
  shire_country: { file: 'mus_shire_country', base: 'assets/audio/music/shire/', gain: 0.32, loop: 51.4286, tail: 2 },
  elf: { file: 'mus_elf', base: 'assets/audio/music/shire/', gain: 0.36, loop: 48, tail: 3 },
  rider_drone: { file: 'mus_rider_drone', base: 'assets/audio/music/shire/', gain: 0.42, loop: 24, tail: 3 },
  boss_p1: { file: 'mus_boss_p1', base: 'assets/audio/music/shire/', gain: 0.42, loop: 32, tail: 3 },
  boss_p2: { file: 'mus_boss_p2', base: 'assets/audio/music/shire/', gain: 0.42, loop: 30, tail: 2 },
  shire_combat: { file: 'mus_shire_combat', base: 'assets/audio/music/shire/', gain: 0.32, loop: 17.1429, tail: 1.5 },
  // W-44b: Hobbiton's night (M02–M03): a sparse nocturne (sampled tenor recorder, harp, low strings; original)
  shire_night: { file: 'mus_shire_night', base: 'assets/audio/music/shire/', gain: 0.3, loop: 53.3333, tail: 3 },
  // W-54: Rivendell (original, sampled CC0 instruments — tools/audio/rivendell/music.mjs; loop = qa/audio/out/w54-bake.json)
  riv_theme: { file: 'mus_riv_theme', base: 'assets/audio/music/rivendell/', gain: 0.34, loop: 58.1818, tail: 3 },
  riv_hall: { file: 'mus_riv_hall', base: 'assets/audio/music/rivendell/', gain: 0.34, loop: 53.3333, tail: 3 },
  riv_road: { file: 'mus_riv_road', base: 'assets/audio/music/rivendell/', gain: 0.36, loop: 48, tail: 3 },
  flood: { file: 'mus_flood', base: 'assets/audio/music/rivendell/', gain: 0.4, loop: 27.6923, tail: 2 },
});
/**
 * W-44: a boss with its own score — the id prefix → the bed of each phase (null: no music, e.g. the ferry's intro
 * "only the river and the sniffing", and the mist ring "only the hooves" = phase 3). TERV-2 6.7. Other bosses play `boss`.
 */
export const BOSS_SCORES = Object.freeze({
  'shire-rider': Object.freeze({ 0: null, 1: 'boss_p1', 2: 'boss_p2', 3: null }),
  // W-54: the ferry's boss bar is 'ferry' (src/areas/shire/boss-ferry.js) — the same score; 3 = the mist ring (the
  // director sets it while the Rider is unseen: only the hooves)
  ferry: Object.freeze({ 0: null, 1: 'boss_p1', 2: 'boss_p2', 3: null }),
  // W-54: "Az ár" (src/areas/rivendell-road/flood.js 'boss:bar' 'flood'): 1 = the fight's 120 s, 2 = the rumble and the
  // flood (the water is the sound: no music)
  flood: Object.freeze({ 0: null, 1: 'flood', 2: null }),
});
/** The score of a boss id ('shire-rider', 'shire-rider:ferry' …), or null. */
export const bossScore = (id) => (id ? BOSS_SCORES[Object.keys(BOSS_SCORES).find((k) => id === k || id.startsWith(`${k}:`))] || null : null);
/** Timing (s): bed cross-fade, combat layer in / out, the hold after the last hunting enemy, the day's silent gap. */
export const MUSIC = Object.freeze({ xfade: 4, combatIn: 1.5, combatOut: 5, combatHold: 4, bedDipDb: -4, silence: 45, deathOut: 1.5 });
const BASE = 'assets/audio/rec/music/';

export function createMusic(ctx, audio) {
  const players = new Map(); // track id → player
  const stats = { bed: null, layer: 0, switches: 0, started: 0, loops: 0, errors: 0, transitions: [] };
  let bed = null; // current bed id (null: silence)
  let dayTurn = 0; // which day piece plays next
  let dayGapUntil = 0; // seconds of the day's silent gap left
  let bossId = null;
  let zoneOnce = null; // W-44: the `once` bed that has had its pass in this zone visit
  let zoneKey = '';
  let zoneLevel = 1; // W-44: the bed's level (dB × bedLevel) of the zone
  let combatLevel = 0;
  let combatHeldUntil = 0;
  let clock = 0;
  const allowed = audio.allowed && typeof Audio !== 'undefined';

  /** One looping track: two <audio> elements, one gain each, a track gain. Created on first use. */
  function player(id) {
    let p = players.get(id);
    if (p) return p;
    const T = TRACKS[id];
    p = { id, T, els: [], gains: [], out: null, active: 0, level: 0, target: 0, playing: false, nextAt: 0, ready: false };
    players.set(id, p);
    if (!allowed) return p;
    audio.onContext((ac) => {
      p.out = ac.createGain();
      p.out.gain.value = 0;
      p.out.connect(audio.music);
      for (let i = 0; i < 2; i++) {
        const el = new Audio();
        el.preload = 'auto';
        el.src = `${T.base || BASE}${T.file}.ogg`;
        el.addEventListener('error', () => stats.errors++);
        const src = ac.createMediaElementSource(el);
        const g = ac.createGain();
        g.gain.value = 0;
        src.connect(g).connect(p.out);
        p.els.push(el);
        p.gains.push(g);
      }
      p.ready = true;
    });
    return p;
  }

  function startPass(p, i) {
    const ac = audio.context;
    const el = p.els[i];
    el.currentTime = 0;
    const g = p.gains[i].gain;
    g.cancelScheduledValues(ac.currentTime);
    g.setValueAtTime(1, ac.currentTime);
    el.play().catch(() => {});
    p.active = i;
    p.nextAt = p.T.loop;
    stats.started++;
  }
  function fadePass(p, i, seconds) {
    const ac = audio.context;
    const g = p.gains[i].gain;
    g.cancelScheduledValues(ac.currentTime);
    g.setValueAtTime(g.value, ac.currentTime);
    g.linearRampToValueAtTime(0, ac.currentTime + seconds);
    const el = p.els[i];
    setTimeout(() => {
      if (p.active !== i || !p.playing) el.pause();
    }, seconds * 1000 + 100);
  }

  /** Fades a track's level to `level` (0..1 of its TRACKS gain) over `seconds`; starts / stops its elements. */
  function setLevel(p, level, seconds) {
    p.target = level;
    if (!p.ready) return;
    const ac = audio.context;
    if (level > 0 && !p.playing) {
      p.playing = true;
      startPass(p, 0);
    }
    const g = p.out.gain;
    g.cancelScheduledValues(ac.currentTime);
    g.setValueAtTime(g.value, ac.currentTime);
    g.linearRampToValueAtTime(level * p.T.gain, ac.currentTime + Math.max(0.05, seconds));
    if (level === 0 && p.playing) {
      p.stopAt = clock + seconds + 0.1;
    } else p.stopAt = 0;
  }

  /** Per step: the seam (start the other element at `loop` s), stopping faded-out tracks. */
  function service() {
    for (const p of players.values()) {
      if (!p.ready || !p.playing) continue;
      if (p.stopAt && clock >= p.stopAt) {
        p.playing = false;
        p.stopAt = 0;
        for (const el of p.els) el.pause();
        continue;
      }
      const el = p.els[p.active];
      if (el.currentTime >= p.nextAt) {
        // the day pieces take turns at their seams (a silent gap between them)
        if (onceBed && bed === p.id && p.id === onceBed) {
          // W-44: a `once` bed has had its pass: fade out over the tail, silence until the zone changes
          fadePass(p, p.active, p.T.tail);
          zoneOnce = p.id;
          bed = null;
          p.playing = false;
          p.stopAt = clock + p.T.tail + 0.1;
          stats.loops++;
          continue;
        }
        if ((p.id === 'explore' || p.id === 'explore2') && bed === p.id) {
          fadePass(p, p.active, p.T.tail);
          bed = null;
          dayGapUntil = clock + MUSIC.silence;
          dayTurn = 1 - dayTurn;
          p.playing = false;
          p.stopAt = clock + p.T.tail + 0.1;
          stats.loops++;
          continue;
        }
        const other = 1 - p.active;
        fadePass(p, p.active, p.T.tail);
        startPass(p, other);
        stats.loops++;
      }
    }
  }

  let onceBed = null; // W-44: the zone bed that plays one pass only (or null)
  function chooseBed(s) {
    if (s.silence || s.dead) return null;
    const score = bossScore(bossId);
    if (score) return score[music.bossPhase] ?? null;
    const Z = s.zone;
    if (bossId && !(Z && String(bossId).startsWith('mini:'))) return 'boss';
    if (s.rest) return (Z && Z.rest) || 'rest';
    if (Z) {
      // W-44: the Shire's zone decides (a Shire mini-boss keeps the zone's bed; its fight is the combat layer)
      if (Z.bed === undefined) return s.dark > 0.5 ? 'dark' : null;
      if (Z.once && zoneOnce === Z.bed) return null;
      return Z.bed;
    }
    if (s.barrow > 0.5) return 'barrow';
    if (s.dark > 0.5) return 'dark';
    if (clock < dayGapUntil) return null;
    return dayTurn === 0 ? 'explore' : 'explore2';
  }

  const music = {
    stats,
    players,
    get current() {
      return bed;
    },
    get layer() {
      return combatLevel;
    },
    /** W-24: the boss track (id = the boss, null = off); phase is kept for the boss's own score later. */
    setBoss(id, phase = 0) {
      bossId = id || null;
      music.bossPhase = phase;
    },
    bossPhase: 0,
    update(s, dtS) {
      clock += dtS;
      if (!audio.context || audio.state !== 'running') return;
      // W-44: a new zone (or zone bed) clears the `once` memory; the bed's level follows the zone
      const Z = s.zone;
      const key = Z ? `${s.zoneId || ''}:${Z.bed}` : '';
      if (key !== zoneKey) {
        if (!Z || (s.zoneId || '') !== zoneKey.split(':')[0]) zoneOnce = null;
        zoneKey = key;
      }
      onceBed = Z && Z.once ? Z.bed : null;
      const want = chooseBed(s);
      const lvl = Z && want && want === Z.bed ? 10 ** ((Z.bedDb || 0) / 20) * (Z.bedLevel ?? 1) : 1;
      if (want !== bed) {
        const quick = s.dead || s.silence;
        if (bed) setLevel(player(bed), 0, quick ? (s.silence ? 0.15 : MUSIC.deathOut) : MUSIC.xfade);
        // a day piece that just ended its pass leaves the gap; a state change ends the gap
        if (want && want !== 'explore' && want !== 'explore2') dayGapUntil = 0;
        if (want) setLevel(player(want), lvl, bed ? MUSIC.xfade : 3);
        zoneLevel = lvl;
        stats.transitions.push(`${clock.toFixed(1)}:${bed || '-'}>${want || '-'}`);
        if (stats.transitions.length > 32) stats.transitions.shift();
        bed = want;
        stats.switches++;
      } else if (bed && Math.abs(lvl - zoneLevel) > 0.02) {
        // W-44: the same bed at a new level (the drone by the Rider's distance, the elf song by the clearing's)
        zoneLevel = lvl;
        const bp = player(bed);
        if (bp.ready) {
          bp.target = lvl;
          bp.out.gain.setTargetAtTime(bp.T.gain * lvl, audio.context.currentTime, 0.6);
        }
      }
      // the combat layer: up fast, held a few seconds after the last hunter, down slowly; never with the boss track
      const layerId = (s.zone && s.zone.combat) || 'combat';
      const shireMini = !!(s.zone && bossId && String(bossId).startsWith('mini:'));
      const hunting = !s.dead && !s.silence && (!bossId || shireMini) && (s.combat > 0 || shireMini);
      if (hunting) combatHeldUntil = clock + MUSIC.combatHold;
      const cv = shireMini ? 1 : s.combat;
      const target = hunting || clock < combatHeldUntil ? Math.min(1, Math.max(cv, hunting ? cv : combatLevel)) : 0;
      const prev = combatLevel;
      if (target > combatLevel) combatLevel = Math.min(target, combatLevel + dtS / MUSIC.combatIn);
      else combatLevel = Math.max(target, combatLevel - dtS / MUSIC.combatOut);
      if (combatLevel !== prev) {
        const cp = player(layerId);
        if (combatLevel > 0 || cp.playing) setLevel(cp, combatLevel, 0.1);
        // W-44: switching layer tracks (the Barrow drums ↔ the Shire's light percussion) — the other one goes out
        for (const other of ['combat', 'shire_combat']) {
          if (other === layerId) continue;
          const op = players.get(other);
          if (op && op.playing && op.target > 0) setLevel(op, 0, 1);
        }
        if (bed) {
          const bp = player(bed);
          if (bp.ready && bp.target > 0) bp.out.gain.setTargetAtTime(bp.T.gain * bp.target * 10 ** ((MUSIC.bedDipDb * combatLevel) / 20), audio.context.currentTime, 0.3);
        }
      }
      stats.bed = bed;
      stats.layer = +combatLevel.toFixed(3);
      service();
    },
    dispose() {
      for (const p of players.values()) for (const el of p.els) {
        el.pause();
        el.removeAttribute('src');
      }
      players.clear();
    },
  };
  return music;
}
