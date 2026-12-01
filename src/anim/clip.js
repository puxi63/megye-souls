// Animation clips: the JSON format (TERV 7.5/5, GM 3.3), compilation, sampling and mirroring.
//
// File format (assets/anims/humanoid27/<name>.json):
//   {
//     "name": "sword_light_1", "rig": "humanoid27", "fps": 60, "frames": 46, "loop": false,
//     "keys":  { "<bone>": [[frame, [x, y, z], "curve"], …] },   local rotation, Euler XYZ degrees (bind = [0,0,0])
//     "hips":  [[frame, [dx, dy, dz], "curve"], …],              hips offset from the bind position, metres
//     "root":  [[frame, x, z, yawDeg, "curve"], …],              root motion: cumulative, character space (+x = the
//                                                                 character's left, +z = forward), yaw + = turn left
//     "events": [{ "f": 18, "type": "hitOn", "box": "blade" }, …],
//     "mirror": { "name": "sword_light_2", "mode": "full" | "swing" }   (or true → "<name>_mirror"), optional
//     "mirrorOf": "strafe_l"      a file that is only the mirror of another clip (no keys of its own), optional
//     "speed": 1.7                locomotion: metres per second of the root track (informational, computed if absent)
//     "source": { … }             provenance (retargeted clips), ignored by the runtime
//   }
// A key's curve shapes the segment FROM that key to the next one: linear (default), easeIn, easeOut, smooth,
// hold (stays until the next key — the telegraph pose), snap (strongly accelerating — the strike), spline
// (Catmull-Rom through the neighbouring keys). `frames` is the length: frame indices run 0 … frames; a loop clip
// wraps at `frames` (its pose there equals frame 0).
// Mirroring (JK-29): "full" swaps left and right (a right-hand swing becomes a left-hand one); "swing" mirrors the
// body but keeps the arms on their side, reflecting their rotation (a forehand becomes a backhand with the same hand).
import { BONE, BONE_COUNT, BONES, HIPS_T, MIRROR } from './rig.js';
import { quatFromEulerDeg, quatSlerp } from './qmath.js';

export const CURVES = Object.freeze(['linear', 'easeIn', 'easeOut', 'smooth', 'hold', 'snap', 'spline']);
const CURVE_ID = Object.fromEntries(CURVES.map((c, i) => [c, i]));
const C_LINEAR = 0;
const C_HOLD = 4;
const C_SPLINE = 6;

/** The curve's eased parameter for u in [0, 1]. */
export function ease(curve, u) {
  switch (curve) {
    case 1: return u * u; // easeIn
    case 2: return 1 - (1 - u) * (1 - u); // easeOut
    case 3: return u * u * (3 - 2 * u); // smooth
    case 4: return 0; // hold
    case 5: return u * u * u; // snap: slow out of the hold, fastest into the next key
    default: return u; // linear, spline (spline is handled separately)
  }
}

const ARM_BONES = new Set(BONES.filter((n) => /^(clavicle|upperarm|lowerarm|lowerarm_twist|hand|fist)_/.test(n)));

/** The mirrored JSON of a clip (a new object; the source is untouched). */
export function mirrorClipJson(json, { name = null, mode = 'full' } = {}) {
  const swap = (bone) => {
    if (mode === 'swing' && ARM_BONES.has(bone)) return bone;
    const i = BONE[bone];
    return i === undefined ? bone : BONES[MIRROR[i]];
  };
  const keys = {};
  for (const [bone, list] of Object.entries(json.keys || {})) {
    keys[swap(bone)] = list.map((k) => [k[0], [k[1][0], -k[1][1], -k[1][2]], ...k.slice(2)]);
  }
  const swapSide = (s) => (s === 'l' ? 'r' : s === 'r' ? 'l' : s);
  const events = (json.events || []).map((e) => {
    const o = { ...e };
    if (o.side && mode === 'full') o.side = swapSide(o.side);
    if (typeof o.box === 'string' && mode === 'full') o.box = o.box.replace(/_(l|r)$/, (m, s) => `_${swapSide(s)}`);
    return o;
  });
  const out = {
    ...json, name: name || `${json.name}_mirror`, keys, events,
    hips: (json.hips || []).map((k) => [k[0], [-k[1][0], k[1][1], k[1][2]], ...k.slice(2)]),
    root: (json.root || []).map((k) => [k[0], -k[1], k[2], -(k[3] || 0), ...k.slice(4)]),
    mirroredFrom: json.name,
  };
  delete out.mirror;
  delete out.mirrorOf;
  return out;
}

/** Structural problems of a clip JSON (empty array = valid). */
export function validateClip(json) {
  const errs = [];
  if (!json || typeof json !== 'object') return ['not an object'];
  if (!json.name) errs.push('no name');
  if (json.mirrorOf) return errs;
  if (!(json.frames > 0)) errs.push('frames must be > 0');
  if (json.fps && json.fps !== 60) errs.push('fps must be 60 (the simulation rate)');
  const checkTrack = (label, list, width) => {
    let last = -1;
    for (const k of list) {
      if (!Array.isArray(k)) { errs.push(`${label}: key is not an array`); return; }
      if (!(k[0] >= 0 && k[0] <= json.frames) || k[0] !== Math.round(k[0])) errs.push(`${label}: frame ${k[0]} outside 0..${json.frames} or not whole`);
      if (k[0] <= last) errs.push(`${label}: frames not ascending at ${k[0]}`);
      last = k[0];
      const c = width === 1 ? k[2] : k[4];
      if (c !== undefined && CURVE_ID[c] === undefined) errs.push(`${label}: unknown curve ${c}`);
    }
  };
  for (const [bone, list] of Object.entries(json.keys || {})) {
    if (BONE[bone] === undefined) errs.push(`unknown bone ${bone}`);
    else if (bone === 'root') errs.push('root is not keyed: use the "root" track');
    checkTrack(bone, list, 1);
  }
  if (json.hips) checkTrack('hips', json.hips, 1);
  if (json.root) checkTrack('root', json.root, 3);
  for (const e of json.events || []) {
    if (!(e.f >= 0 && e.f <= json.frames)) errs.push(`event ${e.type} at ${e.f} outside 0..${json.frames}`);
    if (!e.type) errs.push('event without type');
  }
  return errs;
}

function compileVecTrack(list) {
  const n = list.length;
  const f = new Float32Array(n);
  const v = new Float32Array(n * 3);
  const c = new Uint8Array(n);
  list.forEach((k, i) => {
    f[i] = k[0];
    v[i * 3] = k[1][0];
    v[i * 3 + 1] = k[1][1];
    v[i * 3 + 2] = k[1][2];
    c[i] = CURVE_ID[k[2]] ?? C_LINEAR;
  });
  return { n, f, v, c };
}

/** Adds the wrap key (a copy of the first key at `frames`) to a looping track that lacks it. */
function withWrap(list, frames, loop) {
  if (!loop || !list.length) return list;
  const last = list[list.length - 1];
  if (last[0] === frames) return list;
  const first = list[0];
  const wrap = [frames, ...first.slice(1)];
  return [...list, wrap];
}

/**
 * Compiles a clip JSON into the sampling form. `byName` (Map name → JSON) resolves "mirrorOf" files.
 * The result: { name, frames, loop, bones: [track|null], boneMask, hips, root, events, speed, rootTotal, json }.
 */
export function compileClip(json, byName = null) {
  if (json.mirrorOf) {
    const src = byName?.get(json.mirrorOf);
    if (!src) throw new Error(`clip ${json.name}: mirrorOf ${json.mirrorOf} not loaded`);
    const m = mirrorClipJson(src, { name: json.name, mode: json.mode || 'full' });
    return compileClip({ ...m, ...Object.fromEntries(Object.entries(json).filter(([k]) => !['mirrorOf', 'mode', 'name'].includes(k))) }, byName);
  }
  const frames = json.frames;
  const loop = !!json.loop;
  const bones = new Array(BONE_COUNT).fill(null);
  const boneMask = new Float32Array(BONE_COUNT);
  for (const [bone, list0] of Object.entries(json.keys || {})) {
    const bi = BONE[bone];
    if (bi === undefined || !list0.length) continue;
    const list = withWrap(list0, frames, loop);
    const t = compileVecTrack(list);
    t.q = new Float32Array(t.n * 4);
    for (let i = 0; i < t.n; i++) quatFromEulerDeg(t.q, i * 4, t.v[i * 3], t.v[i * 3 + 1], t.v[i * 3 + 2]);
    bones[bi] = t;
    boneMask[bi] = 1;
  }
  const hips = json.hips?.length ? compileVecTrack(withWrap(json.hips, frames, loop)) : null;
  let root = null;
  let rootTotal = [0, 0, 0];
  if (json.root?.length) {
    // The root track is cumulative and never wraps back: a loop's last key is the distance of one cycle.
    root = compileVecTrack(json.root.map((k) => [k[0], [k[1] || 0, k[2] || 0, k[3] || 0], k[4]]));
    const l = root.n - 1;
    rootTotal = [root.v[l * 3], root.v[l * 3 + 1], root.v[l * 3 + 2]];
  }
  const events = (json.events || []).slice().sort((a, b) => a.f - b.f);
  const dist = Math.hypot(rootTotal[0], rootTotal[1]);
  const speed = json.speed ?? (frames ? (dist * 60) / frames : 0);
  return { name: json.name, frames, loop, bones, boneMask, hips, root, rootTotal, events, speed, json, mirror: json.mirror || null };
}

/** Finds the segment index k with f[k] <= t < f[k+1] (or the last key). */
function seg(f, n, t) {
  if (t <= f[0]) return 0;
  if (t >= f[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (f[m] <= t) lo = m;
    else hi = m;
  }
  return lo;
}

const EUL = new Float32Array(3);

function catmull(p0, p1, p2, p3, u) {
  const u2 = u * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u2 * u);
}

/** Samples a rotation track at time t (frames) into out[oi..oi+3]. */
function sampleRot(tr, t, out, oi) {
  const k = seg(tr.f, tr.n, t);
  if (k >= tr.n - 1 || t <= tr.f[0]) {
    const i = t <= tr.f[0] ? 0 : tr.n - 1;
    out[oi] = tr.q[i * 4];
    out[oi + 1] = tr.q[i * 4 + 1];
    out[oi + 2] = tr.q[i * 4 + 2];
    out[oi + 3] = tr.q[i * 4 + 3];
    return;
  }
  const c = tr.c[k];
  const u = (t - tr.f[k]) / (tr.f[k + 1] - tr.f[k]);
  if (c === C_SPLINE) {
    const a = Math.max(0, k - 1);
    const d = Math.min(tr.n - 1, k + 2);
    for (let j = 0; j < 3; j++) EUL[j] = catmull(tr.v[a * 3 + j], tr.v[k * 3 + j], tr.v[(k + 1) * 3 + j], tr.v[d * 3 + j], u);
    quatFromEulerDeg(out, oi, EUL[0], EUL[1], EUL[2]);
    return;
  }
  quatSlerp(out, oi, tr.q, k * 4, tr.q, (k + 1) * 4, ease(c, u));
}

/** Samples a vector track (hips offset, root) at time t into out[oi..oi+2]. */
function sampleVec(tr, t, out, oi) {
  const k = seg(tr.f, tr.n, t);
  if (k >= tr.n - 1 || t <= tr.f[0]) {
    const i = t <= tr.f[0] ? 0 : tr.n - 1;
    out[oi] = tr.v[i * 3];
    out[oi + 1] = tr.v[i * 3 + 1];
    out[oi + 2] = tr.v[i * 3 + 2];
    return;
  }
  const c = tr.c[k];
  const u = (t - tr.f[k]) / (tr.f[k + 1] - tr.f[k]);
  if (c === C_SPLINE) {
    const a = Math.max(0, k - 1);
    const d = Math.min(tr.n - 1, k + 2);
    for (let j = 0; j < 3; j++) out[oi + j] = catmull(tr.v[a * 3 + j], tr.v[k * 3 + j], tr.v[(k + 1) * 3 + j], tr.v[d * 3 + j], u);
    return;
  }
  const e = ease(c, u);
  for (let j = 0; j < 3; j++) out[oi + j] = tr.v[k * 3 + j] + (tr.v[(k + 1) * 3 + j] - tr.v[k * 3 + j]) * e;
}

/** Wraps (loop) or clamps a time in frames into the clip's range. */
export function clipTime(clip, t) {
  if (clip.loop) {
    const r = t % clip.frames;
    return r < 0 ? r + clip.frames : r;
  }
  return t < 0 ? 0 : t > clip.frames ? clip.frames : t;
}

/**
 * Samples the clip's pose at time t (frames, fractional allowed) into `out` (a pose). Bones without keys get the
 * bind (identity) rotation. Only bones with mask[b] > 0 are written when a mask is given.
 */
export function sampleClip(clip, t, out, mask = null) {
  const tt = clipTime(clip, t);
  for (let b = 0; b < BONE_COUNT; b++) {
    if (mask && mask[b] <= 0) continue;
    const tr = clip.bones[b];
    if (tr) sampleRot(tr, tt, out, b * 4);
    else {
      out[b * 4] = 0;
      out[b * 4 + 1] = 0;
      out[b * 4 + 2] = 0;
      out[b * 4 + 3] = 1;
    }
  }
  if (!mask || mask[BONE.hips] > 0) {
    if (clip.hips) sampleVec(clip.hips, tt, out, HIPS_T);
    else {
      out[HIPS_T] = 0;
      out[HIPS_T + 1] = 0;
      out[HIPS_T + 2] = 0;
    }
  }
  return out;
}

/**
 * The root track at time t (frames): cumulative [x, z, yawDeg] in character space into out[0..2]. For a loop the
 * cycles before t are added (t may be any number of frames past the start).
 */
export function sampleRoot(clip, t, out) {
  if (!clip.root) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    return out;
  }
  if (clip.loop) {
    const cyc = Math.floor(t / clip.frames);
    sampleVec(clip.root, t - cyc * clip.frames, out, 0);
    out[0] += cyc * clip.rootTotal[0];
    out[1] += cyc * clip.rootTotal[1];
    out[2] += cyc * clip.rootTotal[2];
    return out;
  }
  sampleVec(clip.root, t < 0 ? 0 : t > clip.frames ? clip.frames : t, out, 0);
  return out;
}

/**
 * Calls fn(event) for every event with t0 < f <= t1 (frames of this clip). Loop clips wrap; t0 = -1 at the start of
 * a clip makes the frame-0 events fire. No allocation.
 */
export function forEachEvent(clip, t0, t1, fn) {
  const ev = clip.events;
  if (!ev.length || t1 <= t0) return;
  if (!clip.loop) {
    for (let i = 0; i < ev.length; i++) if (ev[i].f > t0 && ev[i].f <= t1) fn(ev[i]);
    return;
  }
  const F = clip.frames;
  let c0 = Math.floor(t0 / F);
  const c1 = Math.floor(t1 / F);
  for (; c0 <= c1; c0++) {
    const base = c0 * F;
    for (let i = 0; i < ev.length; i++) {
      const f = base + ev[i].f;
      if (ev[i].f === F) continue; // the frame-F event is the next cycle's frame 0
      if (f > t0 && f <= t1) fn(ev[i]);
    }
  }
}

/**
 * A clip library: JSON by name (with the mirrored twins of clips that declare "mirror"), compiled on demand.
 *   const lib = createClipLibrary(); lib.add(json) …; lib.get('walk')
 */
export function createClipLibrary() {
  const json = new Map();
  const compiled = new Map();
  const inflight = new Map(); // name → the promise of the load() call fetching it
  const lib = {
    json,
    add(j) {
      json.set(j.name, j);
      compiled.delete(j.name);
      if (j.mirror) {
        const m = j.mirror === true ? {} : j.mirror;
        const mj = mirrorClipJson(j, { name: m.name || `${j.name}_mirror`, mode: m.mode || 'full' });
        json.set(mj.name, mj);
        compiled.delete(mj.name);
      }
      return lib;
    },
    has: (n) => json.has(n),
    names: () => [...json.keys()],
    get(name) {
      let c = compiled.get(name);
      if (!c) {
        const j = json.get(name);
        if (!j) throw new Error(`clip ${name} not loaded`);
        c = compileClip(j, json);
        compiled.set(name, c);
      }
      return c;
    },
    /**
     * Loads clip files by name from a base URL (browser: fetch). Each name is fetched ONCE per library: names already
     * in the library are skipped, names another call is still fetching share that call's request (a band of six
     * spawning at once used to ask ~100 files in parallel — net::ERR_INSUFFICIENT_RESOURCES, W-13d). A failed fetch is
     * forgotten, so a later call retries it. `reload: true` (4th argument) fetches every name again (tools).
     */
    async load(names, base = 'assets/anims/humanoid27/', fetchJson = (u) => fetch(u).then((r) => {
      if (!r.ok) throw new Error(`${u}: ${r.status}`);
      return r.json();
    }), { reload = false } = {}) {
      const waits = [];
      const todo = [];
      for (const n of names) {
        if (!reload && json.has(n)) continue;
        const p = reload ? null : inflight.get(n);
        if (p) waits.push(p);
        else if (!todo.includes(n)) todo.push(n);
      }
      if (todo.length) {
        const batch = Promise.all(todo.map((n) => fetchJson(`${base}${n}.json`))).then((list) => {
          // Plain clips first, so that "mirrorOf" files find their source.
          for (const j of list.filter((x) => !x.mirrorOf)) lib.add(j);
          for (const j of list.filter((x) => x.mirrorOf)) lib.add(j);
        });
        const done = batch.finally(() => {
          for (const n of todo) if (inflight.get(n) === done) inflight.delete(n);
        });
        for (const n of todo) inflight.set(n, done);
        waits.push(done);
      }
      await Promise.all(waits);
      return lib;
    },
  };
  return lib;
}

/**
 * Serialises a clip JSON in the project's layout: top-level fields one per line, one line per bone track, so the
 * files stay readable and diff-able (tools/retarget and tools/animedit both write with this).
 */
export function formatClipJson(c) {
  const order = ['name', 'rig', 'fps', 'frames', 'loop', 'speed', 'mirror', 'mirrorOf', 'mode'];
  const lines = ['{'];
  const rest = Object.keys(c).filter((k) => !order.includes(k) && !['keys', 'hips', 'root', 'events', 'source'].includes(k));
  const top = [...order.filter((k) => c[k] !== undefined), ...rest];
  const parts = [];
  for (const k of top) parts.push(`  ${JSON.stringify(k)}: ${JSON.stringify(c[k])}`);
  if (c.keys) {
    const ks = Object.entries(c.keys);
    parts.push(`  "keys": {\n${ks.map(([b, list]) => `    ${JSON.stringify(b)}: ${JSON.stringify(list)}`).join(',\n')}\n  }`);
  }
  if (c.hips) parts.push(`  "hips": ${JSON.stringify(c.hips)}`);
  if (c.root) parts.push(`  "root": ${JSON.stringify(c.root)}`);
  if (c.events) parts.push(`  "events": [${c.events.length ? `\n${c.events.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ` : ''}]`);
  if (c.source !== undefined) parts.push(`  "source": ${JSON.stringify(c.source)}`);
  lines.push(parts.join(',\n'));
  lines.push('}');
  return `${lines.join('\n')}\n`;
}
