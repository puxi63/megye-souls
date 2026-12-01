// The audio engine (TERV 8.1 audio/; W-10 brought the engine, the sound effects and the reverb; W-23 the 3D voices,
// the voice budget, the buses of the ambience, the music and the UI). WebAudio only; nothing plays before a user
// gesture, and `&mute=1` never even creates a context.
//
//   const audio = getAudio(ctx);                 // ctx.audio, created on first use
//   audio.voice(spec)                            → true if a voice started (false: muted / locked / refused)
//       spec = { buffer, offset, dur (s, of the buffer), gain (linear), rate, delay (s), cut (s: fade out and stop),
//                x, y, z (world; omit = flat), prio (0 ambient … 3 combat / UI), ui (true: the UI bus) }
//   audio.play(buffer, gain, rate, pan, delayS, durS)  the W-10 call (a flat voice; kept for old callers)
//   audio.setListener(camera)                    // every render frame (src/audio/director.js does it)
//   audio.setReverb(0..1) · audio.setFog(0..1)   // barrow wet send · the mist's low-pass (TERV 3.9: 2.5 kHz)
//   audio.duckMusic(-4, 0.3) · audio.duckTale(on) // a critical hit · the fire tale (W-23)
//   audio.state                                  // 'off' | 'locked' (no gesture yet) | 'running' | 'suspended'
//
// Graph (W-23):
//   24 positional voices: gain → PannerNode (equal-power, inverse distance from REF m) ─┐
//    6 flat voices: gain ───────────────────────────────────────────────────────────────┼→ sfx bus → pause gate →
//      fog low-pass → master;  sfx bus → reverb send → convolver → master
//   ambience bus (src/audio/ambience.js; its loops and the fire's panner) ─────→ fog low-pass (sfx level)
//   music bus (src/audio/music.js) → tale duck → hit duck → master
//   UI bus (4 flat voices of their own) → master — never paused, never filtered
//   master → compressor → out
// A voice is ONE AudioBufferSourceNode per play (one-shot by design); the channel nodes are permanent. When every
// channel is busy, the lowest-priority voice that ends soonest is stolen (a 6 ms fade) — but never one of a higher
// priority than the new sound: then the new sound is refused (stats.refused). The source of a stolen channel is
// stopped, so a channel never carries two sounds.
//
// When does it run: normal pages after the first user gesture. Never with `&mute=1`. QA / bench / replay pages and
// software renderers stay silent unless `&audio=1` asks for it. A hidden tab suspends the context; the pause menu
// only closes the sfx gate (the menu's own clicks and the music go on).
// Settings (section `audio`): master 0…1, sfx 0…1, music 0…1 (W-23: music defaults lower); W-44b: ambience 0…1 — the
// ambience bus's own level on top of the sfx slider (1 = the level it had before the slider existed; additive field).
import { createReverb } from './reverb.js';

export const AUDIO_DEFAULTS = Object.freeze({ master: 0.8, sfx: 1.0, music: 0.5, ambience: 1.0 });
/** Positional voices, flat voices, UI voices (the voice budget; QA: the cap holds). */
export const CHANNELS = 24;
export const FLAT_CHANNELS = 6;
export const UI_CHANNELS = 4;
/** Distance model (the W-10 one, now in the panner): full level within REF m, then REF / d. */
export const DISTANCE = Object.freeze({ ref: 6, rolloff: 1, max: 120 });
/** The mist's low-pass (TERV 3.9 "Köd: hangok alul-áteresztve 2,5 kHz"): open → misty cutoff. */
export const FOG_LP = Object.freeze({ open: 20000, mist: 2500 });

/** May this page make sound at all? (see the header) */
export function audioAllowed(ctx) {
  const P = ctx.params;
  if (typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext)) return false;
  if (!P) return true;
  if (P.get('mute') === '1') return false;
  if (P.get('audio') === '1') return true;
  if (P.get('qa') === '1' || P.has('bench') || P.has('replay')) return false;
  return !ctx.softwareRenderer;
}

export function createAudio(ctx) {
  const allowed = audioAllowed(ctx);
  const forced = allowed && ctx.params?.get('audio') === '1';
  const settings = ctx.settings ? ctx.settings.define('audio', { ...AUDIO_DEFAULTS }) : { ...AUDIO_DEFAULTS };
  let ac = null;
  let master = null;
  let sfxBus = null;
  let gate = null;
  let fogLp = null;
  let ambBus = null;
  let uiBus = null;
  let musicBus = null;
  let taleDuck = null;
  let duck = null;
  let reverb = null;
  let failed = false;
  let wantReverb = 0;
  let wantFog = 0;
  // the channel pools: 3D, flat, UI
  const pools = [
    { n: CHANNELS, gain: [], pan: [], src: [], end: new Float64Array(CHANNELS), prio: new Int8Array(CHANNELS) },
    { n: FLAT_CHANNELS, gain: [], pan: [], src: [], end: new Float64Array(FLAT_CHANNELS), prio: new Int8Array(FLAT_CHANNELS) },
    { n: UI_CHANNELS, gain: [], pan: [], src: [], end: new Float64Array(UI_CHANNELS), prio: new Int8Array(UI_CHANNELS) },
  ];
  const stats = { voices: 0, stolen: 0, refused: 0, created: 0, peakBusy: 0, busy: 0 };
  const onBuilt = [];

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    ac = new AC({ latencyHint: 'interactive' });
    master = ac.createGain();
    master.gain.value = settings.master;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;
    master.connect(comp).connect(ac.destination);
    fogLp = ac.createBiquadFilter();
    fogLp.type = 'lowpass';
    fogLp.Q.value = 0.5;
    fogLp.frequency.value = FOG_LP.open * (FOG_LP.mist / FOG_LP.open) ** wantFog;
    fogLp.connect(master);
    gate = ac.createGain();
    gate.connect(fogLp);
    sfxBus = ac.createGain();
    sfxBus.gain.value = settings.sfx;
    sfxBus.connect(gate);
    reverb = createReverb(ac);
    sfxBus.connect(reverb.input);
    reverb.output.connect(gate);
    reverb.setAmount(wantReverb, 0.01);
    ambBus = ac.createGain();
    ambBus.gain.value = settings.sfx * (settings.ambience ?? 1);
    ambBus.connect(gate);
    uiBus = ac.createGain();
    uiBus.gain.value = settings.sfx;
    uiBus.connect(master);
    duck = ac.createGain();
    taleDuck = ac.createGain();
    musicBus = ac.createGain();
    musicBus.gain.value = settings.music;
    musicBus.connect(taleDuck).connect(duck).connect(master);
    const L = ac.listener;
    if (L.positionX) {
      L.positionX.value = 0;
      L.forwardZ.value = -1;
    }
    for (let k = 0; k < pools.length; k++) {
      const P = pools[k];
      for (let i = 0; i < P.n; i++) {
        const g = ac.createGain();
        g.gain.value = 0;
        if (k === 0) {
          const p = ac.createPanner();
          p.panningModel = 'equalpower';
          p.distanceModel = 'inverse';
          p.refDistance = DISTANCE.ref;
          p.rolloffFactor = DISTANCE.rolloff;
          p.maxDistance = DISTANCE.max;
          g.connect(p).connect(sfxBus);
          P.pan.push(p);
        } else {
          const p = ac.createStereoPanner();
          g.connect(p).connect(k === 1 ? sfxBus : uiBus);
          P.pan.push(p);
        }
        P.gain.push(g);
        P.src.push(null);
      }
    }
    // the first sound must not pay for the graph: one silent sample through every bus now
    const warm = ac.createBuffer(1, 1, ac.sampleRate);
    for (const bus of [sfxBus, uiBus]) {
      const s = ac.createBufferSource();
      s.buffer = warm;
      s.connect(bus);
      s.start();
    }
    stats.created++;
    for (const f of onBuilt) f(ac);
  }

  /** Is a context running (creating it when the page may)? */
  function ensure() {
    if (!allowed || failed) return false;
    if (!ac) {
      if (!forced && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return false;
      try {
        build();
      } catch (e) {
        failed = true;
        console.warn('audio: no AudioContext', e);
        return false;
      }
    }
    if (ac.state === 'suspended' && !hidden) ac.resume().catch(() => {});
    return ac.state === 'running';
  }

  let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  let paused = false;
  const onGesture = () => {
    ensure();
    if (ac) {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    }
  };
  const onVisibility = () => {
    hidden = document.visibilityState === 'hidden';
    if (!ac) return;
    if (hidden && ac.state === 'running') ac.suspend().catch(() => {});
    else if (!hidden && ac.state === 'suspended') ac.resume().catch(() => {});
  };
  if (allowed) {
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    document.addEventListener('visibilitychange', onVisibility);
  }
  /** The pause gate: a paused game's world is silent; the music dips, the UI stays. */
  function setPaused(on) {
    paused = on;
    if (!ac) return;
    const t = ac.currentTime;
    gate.gain.cancelScheduledValues(t);
    gate.gain.setTargetAtTime(on ? 0 : 1, t, on ? 0.02 : 0.08);
  }
  const offs = [];
  if (ctx.bus) {
    offs.push(ctx.bus.on('loop:pause', () => setPaused(true)));
    offs.push(ctx.bus.on('loop:resume', () => setPaused(false)));
  }
  if (ctx.settings?.onChange) {
    offs.push(ctx.settings.onChange((section, key, value) => {
      if (section !== 'audio' || !ac) return;
      const nodes = key === 'master' ? [master] : key === 'sfx' ? [sfxBus, uiBus] : key === 'music' ? [musicBus] : [];
      for (const node of nodes) node.gain.setTargetAtTime(value, ac.currentTime, 0.03);
      // W-44b: the ambience bus = the sfx slider × the ambience slider
      if (key === 'sfx' || key === 'ambience') ambBus.gain.setTargetAtTime(settings.sfx * (settings.ambience ?? 1), ac.currentTime, 0.03);
    }));
  }

  /** A channel of pool k for a sound of priority `prio` (−1: refused). */
  function channel(k, prio, now) {
    const P = pools[k];
    let free = -1;
    let victim = -1;
    let busy = 0;
    for (let i = 0; i < P.n; i++) {
      if (P.end[i] <= now) {
        if (free < 0) free = i;
        continue;
      }
      busy++;
      if (P.prio[i] > prio) continue;
      if (victim < 0 || P.prio[i] < P.prio[victim] || (P.prio[i] === P.prio[victim] && P.end[i] < P.end[victim])) victim = i;
    }
    if (k === 0) {
      stats.busy = busy;
      if (busy + 1 > stats.peakBusy) stats.peakBusy = Math.min(P.n, busy + 1);
    }
    if (free >= 0) return free;
    if (victim < 0) return -1;
    stats.stolen++;
    return victim;
  }

  function voice(s) {
    if (!s.buffer || !ensure()) {
      stats.refused++;
      return false;
    }
    const now = ac.currentTime;
    const flat = s.x === undefined || s.x !== s.x;
    const k = s.ui ? 2 : flat ? 1 : 0;
    const prio = s.prio ?? 2;
    const ch = channel(k, prio, now);
    if (ch < 0) {
      stats.refused++;
      return false;
    }
    const P = pools[k];
    const g = P.gain[ch].gain;
    const old = P.src[ch];
    // a stolen channel: its sound fades out in 6 ms and stops; the new one starts after it
    let t = now + (s.delay || 0);
    g.cancelScheduledValues(now);
    if (old && P.end[ch] > now) {
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 0.006);
      try {
        old.stop(now + 0.007);
      } catch {
        /* already stopped */
      }
      t = Math.max(t, now + 0.007);
    }
    const rate = s.rate || 1;
    const offset = s.offset || 0;
    const bufDur = s.dur > 0 ? s.dur : s.buffer.duration - offset;
    let len = bufDur / rate;
    if (s.cut > 0) len = Math.min(len, s.cut);
    const gain = s.gain ?? 1;
    g.setValueAtTime(gain, t);
    if (s.cut > 0 && s.cut < bufDur / rate) {
      g.setValueAtTime(gain, t + Math.max(0, len - 0.09));
      g.linearRampToValueAtTime(0, t + len);
    }
    if (k === 0) {
      const p = P.pan[ch];
      if (p.positionX) {
        p.positionX.setValueAtTime(s.x, now);
        p.positionY.setValueAtTime(s.y, now);
        p.positionZ.setValueAtTime(s.z, now);
      } else p.setPosition(s.x, s.y, s.z);
    } else P.pan[ch].pan.setValueAtTime(s.pan ? Math.max(-1, Math.min(1, s.pan)) : 0, now);
    const src = ac.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.value = rate;
    src.connect(P.gain[ch]);
    src.start(t, offset, bufDur);
    if (s.cut > 0) src.stop(t + len + 0.01);
    P.src[ch] = src;
    P.end[ch] = t + len;
    P.prio[ch] = prio;
    stats.voices++;
    return true;
  }

  const audio = {
    settings,
    stats,
    allowed,
    pools,
    get context() {
      return ac;
    },
    get state() {
      if (!allowed || failed) return 'off';
      if (!ac) return 'locked';
      return ac.state === 'running' ? 'running' : 'suspended';
    },
    /** The music bus (src/audio/music.js connects its sources here). Null until the context exists. */
    get music() {
      return musicBus;
    },
    /** The ambience bus (src/audio/ambience.js). Null until the context exists. */
    get ambience() {
      return ambBus;
    },
    get reverb() {
      return reverb;
    },
    get paused() {
      return paused;
    },
    ensure,
    /** fn(ac) once the context exists (at once when it does). */
    onContext(fn) {
      if (ac) fn(ac);
      else onBuilt.push(fn);
    },
    /** A buffer for `seconds` of mono sound at `rate` (a context is not needed for it). */
    createBuffer(samples, rate) {
      const b = new AudioBuffer({ length: samples.length, sampleRate: rate, numberOfChannels: 1 });
      b.copyToChannel(samples, 0);
      return b;
    },
    voice,
    /** The W-10 call: a flat voice (pan −1…1), durS > 0 cuts it with a fade. */
    play(buffer, gain = 1, rate = 1, pan = 0, delayS = 0, durS = 0) {
      return voice({ buffer, gain, rate, pan, delay: delayS, cut: durS, prio: 2 });
    },
    /** Busy positional voices now (QA: the cap). */
    busyVoices() {
      if (!ac) return 0;
      const now = ac.currentTime;
      let n = 0;
      for (const P of pools) for (let i = 0; i < P.n; i++) if (P.end[i] > now) n++;
      return n;
    },
    /** The listener follows the camera (position, forward, up from its world matrix). */
    setListener(cam) {
      if (!ac || !cam) return;
      const e = cam.matrixWorld.elements;
      const L = ac.listener;
      const fx = -e[8];
      const fy = -e[9];
      const fz = -e[10];
      if (L.positionX) {
        L.positionX.value = e[12];
        L.positionY.value = e[13];
        L.positionZ.value = e[14];
        L.forwardX.value = fx;
        L.forwardY.value = fy;
        L.forwardZ.value = fz;
        L.upX.value = e[4];
        L.upY.value = e[5];
        L.upZ.value = e[6];
      } else {
        L.setPosition(e[12], e[13], e[14]);
        L.setOrientation(fx, fy, fz, e[4], e[5], e[6]);
      }
    },
    /** 0 = open sky, 1 = barrow (the wet send eases; remembered until the context exists). */
    setReverb(amount, seconds) {
      wantReverb = amount;
      if (reverb) reverb.setAmount(amount, seconds);
    },
    /** 0 = clear … 1 = thick mist: the world's sounds through the mist's low-pass (eased). */
    setFog(amount) {
      const a = Math.max(0, Math.min(1, amount));
      if (Math.abs(a - wantFog) < 0.01) return;
      wantFog = a;
      if (fogLp) fogLp.frequency.setTargetAtTime(FOG_LP.open * (FOG_LP.mist / FOG_LP.open) ** a, ac.currentTime, 0.4);
    },
    get fog() {
      return wantFog;
    },
    /** Ducks the music bus by `db` (negative) for `seconds` (TERV 4.9: a critical hit, −4 dB / 300 ms). */
    duckMusic(db = -4, seconds = 0.3) {
      if (!ac || !duck) return;
      const t = ac.currentTime;
      duck.gain.cancelScheduledValues(t);
      duck.gain.setTargetAtTime(10 ** (db / 20), t, 0.015);
      duck.gain.setTargetAtTime(1, t + seconds, 0.08);
    },
    /** W-23: the music under the fire tale (a text card): −db while on. */
    duckTale(on, db = -10) {
      if (!ac || !taleDuck) return;
      taleDuck.gain.setTargetAtTime(on ? 10 ** (db / 20) : 1, ac.currentTime, on ? 0.3 : 1.0);
    },
    dispose() {
      for (const off of offs) off();
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
      document.removeEventListener('visibilitychange', onVisibility);
      if (ac) ac.close().catch(() => {});
      ac = null;
    },
  };
  return audio;
}

/** The audio engine of this page (ctx.audio), created on first use. */
export function getAudio(ctx) {
  if (!ctx.audio) ctx.audio = createAudio(ctx);
  return ctx.audio;
}
