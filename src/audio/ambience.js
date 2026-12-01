// W-23 (TERV 3.9): the ambience of the downs — loops on the ambience bus of src/audio/audio.js.
//
//   const amb = createAmbience(ctx, audio, sfx);   // src/audio/director.js owns it
//   amb.update({ inside 0..1, night 0..1, fog 0..1, fire: { x, y, z, d } | null, hx, hy, hz }, dtS)
//
//   wind     two mono loops of different length (they never line up), slowly swelling; outside only. At night the
//            wind is colder (TERV 3.9: 2–4 kHz band-passed); no birdsong by day (E-19).
//   fire     the crackle of the nearest lit fire (a panner at the fire, within 14 m)
//   barrow   a low, dry room tone inside a mound (no dripping — TERV 3.9)
//   mist     a cold bed in the fog, and now and then a far, directionless cry (the common bank's `mist_cry`)
//   dawn     W-23b (TERV 3.9 / FE 12.6, E-19): the first birds — only in the dawn (time.state 'dawn', after the
//            banishing / the wait for dawn), never by day: the first one AMB.dawn.first s in (after the banishing's
//            2 s of silence), then one every few seconds from a distant bush, ever more often; with the morning, silence
//            again. One-shots of the common bank's `dawn_bird` (no loop, nothing decoded here).
//   shire    W-44 (NOTES-W44-megye-hang.md): the Shire's own layer — `s.shire` = { loops: { ambId: level }, spots:
//            [{ id, x, y, z, gain }], calls: [...], banks: { shire, mount } } from src/audio/director.js (the zone's sound,
//            src/areas/shire/audio-zones.js). Each loop (assets/audio/amb/shire/<id>.ogg, synthesized) is fetched and
//            decoded the first time a zone asks for it (off the main thread), then plays from one looping source per use
//            (W-44b: the loops are cut from real CC0 recordings now — assets/audio/LICENSES.md)
//            (flat beds; the spots through a panner at their map point); a source silent for SHIRE.idle s is stopped and
//            dropped. The calls are rare one-shots (a dog, a skylark, an owl…) around the hero. `s.windMul` scales the W-23
//            wind, `s.cries === false` stops the barrow-downs' mist cries (not in the Shire).
//            W-54: the same layer carries the road to Rivendell's and the hub's zones (AMB_RIV: their own loops in
//            assets/audio/amb/rivendell/, the calls from the Rivendell bank — `bank: 'riv'`).
// The loops are small (Opus, 4–21 s, assets/audio/rec/amb/) and decoded once at creation; each plays from one
// AudioBufferSourceNode for the whole session (no allocation per frame).

/** Loop files and their levels (linear, before the sfx slider). */
export const AMB = Object.freeze({
  windA: { file: 'amb_wind_a', gain: 0.5 },
  windB: { file: 'amb_wind_b', gain: 0.42 },
  fire: { file: 'amb_fire', gain: 0.9, range: 14 },
  barrow: { file: 'amb_barrow', gain: 0.55 },
  mist: { file: 'amb_mist', gain: 0.35 },
  /** seconds between the mist's cries (random in the range), and their distance (m) */
  cry: { min: 14, max: 32, dist: [25, 45] },
  /** W-23b: the dawn's birds — the first after `first` s, then every `gap` s (shrinking to `gapEnd`), `dist` m away */
  dawn: { first: 2.5, gap: [6, 10], gapEnd: [2.5, 5], ramp: 30, dist: [16, 38] },
});
const BASE = 'assets/audio/rec/amb/';
/** W-44: the Shire's loops (assets/audio/amb/shire/<id>.ogg, −20 dBFS rms baked): level (linear, before the sfx slider). */
export const AMB_SHIRE = Object.freeze({
  amb_shire_brook: 0.5,
  amb_shire_river: 0.6,
  amb_shire_rain: 0.55,
  amb_shire_crickets: 0.35,
  amb_shire_clock: 0.7,
  amb_shire_grain: 0.45,
  amb_shire_frogs: 0.4,
  amb_shire_forest: 0.4,
  amb_shire_tavern: 0.5,
  amb_shire_mill: 0.6,
  // W-44b: Hobbiton's night air (the wind in a hedge, under the crickets)
  amb_shire_night: 0.4,
});
/** W-44: the fade (s) of the Shire loops, the idle time (s) after which a silent loop's source is stopped, the folder. */
export const SHIRE = Object.freeze({ fade: 1.2, idle: 8, base: 'assets/audio/amb/shire/' });
/**
 * W-54: the Rivendell loops (assets/audio/amb/rivendell/<id>.ogg, CC0 recordings, tools/audio/bake-rivendell.mjs) —
 * the road's and the hub's zone layer plays them through the same machinery as the Shire's (and re-uses the Shire's
 * rain / forest / night / brook / river loops). Level (linear, before the ambience bus).
 */
export const AMB_RIV = Object.freeze({
  amb_riv_roar: 0.6,
  amb_riv_falls: 0.6,
  amb_riv_falls_far: 0.5,
  amb_riv_ledge: 0.5,
  amb_riv_cave: 0.5,
  amb_riv_flood: 0.8,
  amb_riv_smithy: 0.45,
});
export const RIV_BASE = 'assets/audio/amb/rivendell/';
/** W-54: a zone loop's level and folder (the Shire's or Rivendell's), or null for an unknown id. */
export function zoneLoop(id) {
  if (AMB_SHIRE[id] !== undefined) return { level: AMB_SHIRE[id], base: SHIRE.base };
  if (AMB_RIV[id] !== undefined) return { level: AMB_RIV[id], base: RIV_BASE };
  return null;
}

export function createAmbience(ctx, audio, sfx) {
  const stats = { loaded: 0, cries: 0, fire: false, wind: 0, inside: 0, mist: 0, birds: 0, shireLoaded: 0, shireLive: 0, shireCalls: 0, shireErrors: 0, shireDecodeMs: 0 };
  // W-44: the Shire layer (built by the first update that carries `s.shire`)
  const SH = { bufs: new Map(), loading: new Set(), live: new Map(), timers: new Map(), bus: null, duck: null, dec: null };
  const bufs = {};
  const L = {};
  let built = false;
  let nextCry = 20;
  let dawnT = -1; // seconds into the dawn (−1: not dawn)
  let nextBird = 0;
  let clock = 0;
  let seed = 0x1f2e3d4c;
  const rnd = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 4294967296;
  };

  const ready = (async () => {
    if (!audio.allowed || typeof OfflineAudioContext === 'undefined') return;
    const dec = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: 48000 });
    await Promise.all(Object.entries(AMB).filter(([, a]) => a.file).map(async ([k, a]) => {
      try {
        const bytes = await (await fetch(`${BASE}${a.file}.ogg`)).arrayBuffer();
        bufs[k] = await dec.decodeAudioData(bytes);
        stats.loaded++;
      } catch (e) {
        console.warn(`ambience: ${a.file}`, e);
      }
    }));
  })();

  function build(ac) {
    built = true;
    const bus = audio.ambience;
    const loop = (k, out) => {
      const b = bufs[k];
      if (!b) return null;
      const s = ac.createBufferSource();
      s.buffer = b;
      s.loop = true;
      const g = ac.createGain();
      g.gain.value = 0;
      s.connect(g).connect(out);
      s.start(ac.currentTime + 0.05, rnd() * b.duration);
      return { s, g };
    };
    // wind: both loops through one filter pair (day: a gentle low-pass; night: the cold band)
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 80;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5000;
    hp.connect(lp).connect(bus);
    L.windHp = hp;
    L.windLp = lp;
    L.windA = loop('windA', hp);
    L.windB = loop('windB', hp);
    L.barrow = loop('barrow', bus);
    L.mist = loop('mist', bus);
    // the fire: a panner that moves to the nearest lit fire
    const pan = ac.createPanner();
    pan.panningModel = 'equalpower';
    pan.distanceModel = 'inverse';
    pan.refDistance = 2;
    pan.rolloffFactor = 1.2;
    pan.connect(bus);
    L.firePan = pan;
    L.fire = loop('fire', pan);
  }

  const set = (n, v, tc = 0.8) => {
    if (n) n.g.gain.setTargetAtTime(v, audio.context.currentTime, tc);
  };

  // ------------------------------------------------------------------------------------------- W-44: the Shire layer
  function shireLoad(id) {
    const Z = zoneLoop(id); // W-54: the Shire's or Rivendell's loop
    if (SH.bufs.has(id) || SH.loading.has(id) || !Z || typeof OfflineAudioContext === 'undefined') return;
    SH.loading.add(id);
    if (!SH.dec) SH.dec = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: 48000 });
    fetch(`${Z.base}${id}.ogg`)
      .then((r) => r.arrayBuffer())
      .then((bytes) => {
        const t0 = performance.now();
        return SH.dec.decodeAudioData(bytes).then((b) => {
          stats.shireDecodeMs += performance.now() - t0;
          SH.bufs.set(id, b);
          stats.shireLoaded++;
        });
      })
      .catch((e) => {
        stats.shireErrors++;
        console.warn(`ambience: ${id}`, e);
      })
      .finally(() => SH.loading.delete(id));
  }
  /** The live loop under `key` (a flat bed, or a spot through its panner), created once its buffer is decoded. */
  function shireVoice(ac, key, id, spot) {
    let v = SH.live.get(key);
    if (v) return v;
    const b = SH.bufs.get(id);
    if (!b) {
      shireLoad(id);
      return null;
    }
    if (!SH.bus) {
      SH.duck = ac.createGain();
      SH.duck.connect(audio.ambience);
      SH.bus = SH.duck;
    }
    const src = ac.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const g = ac.createGain();
    g.gain.value = 0;
    let pan = null;
    if (spot) {
      pan = ac.createPanner();
      pan.panningModel = 'equalpower';
      pan.distanceModel = 'inverse';
      pan.refDistance = 5;
      pan.rolloffFactor = 1;
      src.connect(g).connect(pan).connect(SH.bus);
    } else src.connect(g).connect(SH.bus);
    src.start(ac.currentTime + 0.02, rnd() * b.duration);
    v = { src, g, pan, quietSince: -1, level: 0 };
    SH.live.set(key, v);
    return v;
  }
  function shireUpdate(ac, S, s) {
    const want = new Map(); // key → [id, level, spot]
    for (const [id, lv] of Object.entries(S.loops || {})) if (lv > 0.001) want.set(id, [id, lv, null]);
    (S.spots || []).forEach((p, i) => {
      if (p.gain > 0.001) want.set(`spot:${i}`, [p.id, p.gain, p]);
    });
    for (const [key, [id, lv, spot]] of want) {
      const v = shireVoice(ac, key, id, spot);
      if (!v) continue;
      const target = lv * (zoneLoop(id)?.level ?? 0.5);
      if (Math.abs(target - v.level) > 0.002) {
        v.g.gain.setTargetAtTime(target, ac.currentTime, SHIRE.fade / 3);
        v.level = target;
      }
      v.quietSince = -1;
      if (spot && v.pan) {
        const P = v.pan;
        if (P.positionX) {
          P.positionX.setTargetAtTime(spot.x, ac.currentTime, 0.05);
          P.positionY.setTargetAtTime(spot.y, ac.currentTime, 0.05);
          P.positionZ.setTargetAtTime(spot.z, ac.currentTime, 0.05);
        } else P.setPosition(spot.x, spot.y, spot.z);
      }
    }
    for (const [key, v] of SH.live) {
      if (want.has(key)) continue;
      if (v.level > 0) {
        v.g.gain.setTargetAtTime(0, ac.currentTime, SHIRE.fade / 3);
        v.level = 0;
      }
      if (v.quietSince < 0) v.quietSince = clock;
      else if (clock - v.quietSince > SHIRE.idle) {
        try {
          v.src.stop();
        } catch {
          /* stopped */
        }
        v.src.disconnect();
        SH.live.delete(key);
      }
    }
    stats.shireLive = SH.live.size;
    // the rare one-shots around the hero (a dog, a skylark, an owl …)
    const seen = new Set();
    for (const c of S.calls || []) {
      const k = `${c.bank || 'shire'}:${c.id}${c.key ? `:${c.key}` : ''}`; // (W-54: `key` tells two calls of one id apart)
      seen.add(k);
      let t = SH.timers.get(k);
      if (t === undefined) {
        t = clock + 2 + rnd() * Math.min(12, c.every[0]);
        SH.timers.set(k, t);
      }
      if (clock < t) continue;
      SH.timers.set(k, clock + c.every[0] + rnd() * (c.every[1] - c.every[0]));
      const bank = S.banks?.[c.bank || 'shire'];
      if (!bank) continue;
      let x;
      let z;
      const a = rnd() * Math.PI * 2;
      if (c.at) {
        const r = rnd() * (c.r || 0);
        x = c.at[0] + Math.cos(a) * r;
        z = -(c.at[1] + Math.sin(a) * r);
      } else {
        const d = c.dist[0] + rnd() * (c.dist[1] - c.dist[0]);
        x = s.hx + Math.cos(a) * d;
        z = s.hz + Math.sin(a) * d;
      }
      bank.play(c.id, x, s.hy + (c.h ?? 1), z, c.db ?? 0);
      stats.shireCalls++;
    }
    for (const k of SH.timers.keys()) if (!seen.has(k)) SH.timers.delete(k);
  }

  return {
    stats,
    ready,
    /** W-44: the Shire layer (QA: the live loops, the decoded buffers). */
    shire: SH,
    /** W-44: ducks the Shire layer by `db` for `seconds` (the Rider's cry: "everything else −18 dB", TERV-2 6.7). */
    duck(db = -18, seconds = 1.5) {
      const ac = audio.context;
      if (!ac || !SH.duck) return;
      const g = SH.duck.gain;
      g.cancelScheduledValues(ac.currentTime);
      g.setTargetAtTime(10 ** (db / 20), ac.currentTime, 0.03);
      g.setTargetAtTime(1, ac.currentTime + seconds, 0.4);
    },
    /** W-44: fetch + decode the Shire loops a zone will need (before it asks). */
    preload(ids) {
      for (const id of ids) shireLoad(id);
    },
    update(s, dtS) {
      clock += dtS;
      // W-23b: the dawn's first birds (the clock runs even before the audio is unlocked: no burst afterwards)
      if (s.dawn) {
        if (dawnT < 0) {
          dawnT = 0;
          nextBird = AMB.dawn.first;
        }
        dawnT += dtS;
        if (dawnT >= nextBird) {
          const D = AMB.dawn;
          const k = Math.min(1, dawnT / D.ramp);
          const g0 = D.gap[0] + (D.gapEnd[0] - D.gap[0]) * k;
          const g1 = D.gap[1] + (D.gapEnd[1] - D.gap[1]) * k;
          nextBird = dawnT + g0 + rnd() * (g1 - g0);
          if (sfx && s.inside < 0.5 && audio.context && audio.state === 'running') {
            const a = rnd() * Math.PI * 2;
            const d = D.dist[0] + rnd() * (D.dist[1] - D.dist[0]);
            sfx.play('dawn_bird', s.hx + Math.cos(a) * d, s.hy + 1.5, s.hz + Math.sin(a) * d, -3 + 3 * k);
            stats.birds++;
          }
        }
      } else dawnT = -1;
      const ac = audio.context;
      if (!ac || audio.state !== 'running' || stats.loaded === 0) return;
      if (!built) build(ac);
      const out = 1 - s.inside;
      // the wind swells slowly (two incommensurate sines), a little stronger at night
      const swell = 0.75 + 0.18 * Math.sin(clock * 0.21) + 0.07 * Math.sin(clock * 0.53 + 1.3);
      const wind = out * swell * (1 + 0.25 * s.night) * (1 - 0.3 * s.fog) * (s.windMul ?? 1);
      stats.wind = +wind.toFixed(3);
      stats.inside = +s.inside.toFixed(3);
      stats.mist = +s.fog.toFixed(3);
      // ~10 Hz is plenty for the slow beds
      if ((clock * 10) % 1 < dtS * 10) {
        set(L.windA, AMB.windA.gain * wind);
        set(L.windB, AMB.windB.gain * wind * (0.8 + 0.2 * Math.sin(clock * 0.37)));
        L.windHp.frequency.setTargetAtTime(80 + 1900 * s.night, ac.currentTime, 1.5);
        L.windLp.frequency.setTargetAtTime(5000 - 1000 * s.night, ac.currentTime, 1.5);
        set(L.barrow, AMB.barrow.gain * s.inside, 1.0);
        set(L.mist, AMB.mist.gain * s.fog * out, 1.5);
        const f = s.fire;
        const near = !!f && f.d < AMB.fire.range;
        stats.fire = near;
        if (near) {
          const p = L.firePan;
          if (p.positionX) {
            p.positionX.setTargetAtTime(f.x, ac.currentTime, 0.05);
            p.positionY.setTargetAtTime(f.y + 0.3, ac.currentTime, 0.05);
            p.positionZ.setTargetAtTime(f.z, ac.currentTime, 0.05);
          } else p.setPosition(f.x, f.y + 0.3, f.z);
        }
        set(L.fire, near ? AMB.fire.gain * Math.min(1, (AMB.fire.range - f.d) / 4) : 0, 0.5);
      }
      // the mist's far cries: only out in the fog, never two close together
      if (s.shire && (clock * 10) % 1 < dtS * 10) shireUpdate(ac, s.shire, s); // W-44: ~10 Hz
      if (s.fog > 0.5 && out > 0.5 && sfx && s.cries !== false) {
        nextCry -= dtS;
        if (nextCry <= 0) {
          const a = rnd() * Math.PI * 2;
          const d = AMB.cry.dist[0] + rnd() * (AMB.cry.dist[1] - AMB.cry.dist[0]);
          sfx.play('mist_cry', s.hx + Math.cos(a) * d, s.hy + 2, s.hz + Math.sin(a) * d, -4 + 4 * (s.fog - 0.5));
          stats.cries++;
          nextCry = AMB.cry.min + rnd() * (AMB.cry.max - AMB.cry.min);
        }
      }
    },
    dispose() {
      for (const v of SH.live.values()) {
        try {
          v.src.stop();
        } catch {
          /* stopped */
        }
      }
      SH.live.clear();
      for (const k of ['windA', 'windB', 'barrow', 'mist', 'fire']) {
        try {
          L[k]?.s.stop();
        } catch {
          /* stopped */
        }
      }
    },
  };
}
