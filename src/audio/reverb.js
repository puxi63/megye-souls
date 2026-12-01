// Reverb (TERV 4.9 "Halom-zengés RT60 0,8 s"; 3.9): one convolver with a generated impulse response — a short stone
// room: a few early reflections, then exponentially decaying noise that darkens as it decays. Under the open sky the
// send is almost closed (dry); in a barrow corridor / chamber it opens. Nothing is loaded: the response is computed.
//
//   const rev = createReverb(ac, { rt60: 0.8 });   rev.input (connect a send to it) · rev.output (connect to the master)
//   rev.setAmount(0..1, seconds)                   the wet level, eased (zone changes)
//   impulseResponse(sampleRate, rt60, seed)        the response itself: [left, right] Float32Arrays (node-testable)

/** Wet level (linear send gain) outdoors and in a barrow (W-16 zones: corridor / tunnel / chamber tags). */
export const REVERB = Object.freeze({ rt60: 0.8, dry: 0.05, barrow: 0.42, ease: 0.6, preDelay: 0.008 });

/** A small xorshift generator (the gameplay rng and Math.random are never touched by audio code). */
function xorshift(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * The impulse response: stereo, `rt60` seconds to −60 dB. Early reflections at fixed taps (a 2.4 m wide stone
 * corridor: 7–35 ms), then the diffuse tail; a one-pole low-pass whose cutoff falls with time darkens the tail.
 */
export function impulseResponse(sampleRate, rt60 = REVERB.rt60, seed = 7) {
  const len = Math.ceil(sampleRate * (rt60 * 1.25 + REVERB.preDelay));
  const out = [new Float32Array(len), new Float32Array(len)];
  const pre = Math.round(REVERB.preDelay * sampleRate);
  // amplitude decay: 60 dB in rt60 — the darkening low-pass below takes energy too, so the raw envelope is set
  // 15.6 % longer (measured: measureRt60 then gives rt60 ± 0.03 s)
  const k = (3 * Math.LN10) / (rt60 * 1.156);
  for (let c = 0; c < 2; c++) {
    const r = xorshift(seed * 31 + c * 977 + 1);
    const d = out[c];
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sampleRate;
      // diffuse tail fades in over the first 25 ms (the early reflections own that time)
      const n = (r() * 2 - 1) * Math.exp(-k * t) * Math.min(1, t / 0.025);
      const a = 0.25 + 0.7 * Math.exp(-t * 5); // low-pass coefficient: bright at first, darker later
      lp += a * (n - lp);
      d[i] = lp;
    }
    // early reflections (different taps per ear)
    const taps = c === 0 ? [0.007, 0.0135, 0.021, 0.0345] : [0.0085, 0.0155, 0.0235, 0.031];
    taps.forEach((tt, j) => {
      const i = pre + Math.round(tt * sampleRate);
      if (i < len) d[i] += (j % 2 ? -1 : 1) * 0.55 * Math.exp(-k * tt) * (1 - j * 0.12);
    });
  }
  // normalize the energy so the wet level means the same at every sample rate
  let e = 0;
  for (let i = 0; i < len; i++) e += out[0][i] * out[0][i] + out[1][i] * out[1][i];
  const g = 1 / Math.sqrt(e / 2 || 1);
  for (let c = 0; c < 2; c++) for (let i = 0; i < len; i++) out[c][i] *= g;
  return out;
}

/** The measured RT60 of a response (Schroeder backward integration, a line through −5 … −35 dB) — QA. */
export function measureRt60(ir, sampleRate) {
  const n = ir[0].length;
  const edc = new Float64Array(n);
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) {
    acc += ir[0][i] * ir[0][i] + (ir[1] ? ir[1][i] * ir[1][i] : 0);
    edc[i] = acc;
  }
  const db = (i) => 10 * Math.log10(edc[i] / edc[0] + 1e-30);
  let i5 = 0;
  while (i5 < n && db(i5) > -5) i5++;
  let i35 = i5;
  while (i35 < n && db(i35) > -35) i35++;
  if (i35 >= n) return NaN;
  return (((i35 - i5) / sampleRate) * 60) / 30;
}

export function createReverb(ac, { rt60 = REVERB.rt60, seed = 7 } = {}) {
  const ir = impulseResponse(ac.sampleRate, rt60, seed);
  const buffer = ac.createBuffer(2, ir[0].length, ac.sampleRate);
  buffer.copyToChannel(ir[0], 0);
  buffer.copyToChannel(ir[1], 1);
  const input = ac.createGain();
  const conv = ac.createConvolver();
  conv.normalize = false;
  conv.buffer = buffer;
  const output = ac.createGain();
  input.gain.value = REVERB.dry;
  input.connect(conv).connect(output);
  let amount = 0;
  return {
    input,
    output,
    rt60,
    get amount() {
      return amount;
    },
    /** 0 = open sky (almost dry) … 1 = barrow; eased over `seconds`. */
    setAmount(a, seconds = REVERB.ease) {
      const v = Math.max(0, Math.min(1, a));
      if (v === amount) return;
      amount = v;
      const g = REVERB.dry + (REVERB.barrow - REVERB.dry) * v;
      const t = ac.currentTime;
      input.gain.cancelScheduledValues(t);
      input.gain.setTargetAtTime(g, t, Math.max(0.01, seconds / 3));
    },
  };
}
