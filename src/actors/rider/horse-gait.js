// W-41c (TERV-2 5.3 Ú-3, the W-25 open "rig R12"): the mounted Rider's horse in motion — walk, trot, gallop, rearing,
// the stomp, the bolt — for the three rigid horse props (assets/characters/horse-{body,neck,tail}.glb) turned into one
// skinned horse at runtime (src/actors/rider/horse-rig.js: the body's legs get an upper and a lower bone each). This
// module is the PURE part (no three.js; the node QA runs it): the gait clock, the hoof plants and the two-bone IK.
//
//   const g = createGait(GAITS);                // GAITS: assets/anims/horse/gaits.json
//   g.step({ x, y, z, yaw, v, ground(x, z) })   // once per 60 Hz step; v = forward speed m/s (the horse never strafes)
//   g.play('rear' | 'stomp' | 'bolt' | 'flinch')  // a keyed clip over the gait (the body pitched round the hind legs)
//   g.pose  { lift, pitch, pivotY, pivotZ, legs: [{ u, l (rad, the bones' x rotations), planted, hx, hy, hz (the
//            hoof's world point by forward kinematics) }], neck: { pitch, yaw }, tail: { pitch, yaw }, gait, clip }
//   g.stats { slipMax (m: the largest drift of a planted hoof since its touch-down), plants, gait }
//
// NO FOOT SLIDING: a hoof that touches down is PLANTED at its world point and held there by the IK until it lifts (the
// gait's phase, or it falls out of reach). The body drops just enough for every planted hoof to stay within the leg's
// reach (the stance sweep of the gait at that speed: v × duty / freq), so the IK never has to let a hoof drift.
// Space: horse space = +z the front, +x its left, +y up, the ground at y 0 (the bake's units, metres). The root frame is
// the actor's feet point turned by its yaw (yaw 0 faces +z, + turns left: world = root + (x cos + z sin, y, −x sin + z cos)).
// Angles: a positive body pitch lifts the nose; a positive leg angle ψ swings the hoof forward (the three.js bone x
// rotation is −Δψ).

/** The legs (horse space, metres): the upper pivot (scapula / hip), the knee (carpus / hock), the hoof's contact point. */
export const HORSE_LEGS = Object.freeze([
  Object.freeze({ id: 'FL', x: 0.17, front: true, pivot: [1.42, 0.64], knee: [0.6, 0.74], hoof: [0, 0.83], bend: 1 }),
  Object.freeze({ id: 'FR', x: -0.17, front: true, pivot: [1.42, 0.64], knee: [0.6, 0.74], hoof: [0, 0.83], bend: 1 }),
  Object.freeze({ id: 'HL', x: 0.19, front: false, pivot: [1.4, -0.7], knee: [0.62, -0.94], hoof: [0, -0.81], bend: -1 }),
  Object.freeze({ id: 'HR', x: -0.19, front: false, pivot: [1.4, -0.7], knee: [0.62, -0.94], hoof: [0, -0.81], bend: -1 }),
]);
/** The body bone's pivot (y, z), the neck's and the tail's (as the bake's PIVOT). */
export const HORSE_BODY = Object.freeze({ pivot: Object.freeze([1.25, 0]), neck: Object.freeze([1.5, 0.62]), tail: Object.freeze([1.48, -1.04]), saddle: Object.freeze([1.7, 0.02]) });

const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const REACH = 0.985; // the IK never straightens a leg fully
const CENTRE = 0.6; //  a moving horse's stance sweep is centred this share of the way from the rest hoof to under the pivot
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const frac = (x) => x - Math.floor(x);
/** ψ of a sagittal vector (dy, dz): 0 straight down, + towards the front. */
const psi = (dy, dz) => Math.atan2(dz, -dy);

/** A keyed track [[frame, value], …] at frame t (smooth between the keys). */
export function keyAt(track, t) {
  if (!track || !track.length) return 0;
  if (t <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    const [f1, v1] = track[i];
    if (t <= f1) {
      const [f0, v0] = track[i - 1];
      return v0 + (v1 - v0) * smooth((t - f0) / Math.max(1e-6, f1 - f0));
    }
  }
  return track[track.length - 1][1];
}

/** The rest geometry of a leg: the bone lengths, the rest angles, the reach. */
function legRest(L) {
  const [py, pz] = L.pivot;
  const [ky, kz] = L.knee;
  const [hy, hz] = L.hoof;
  const a = Math.hypot(ky - py, kz - pz);
  const b = Math.hypot(hy - ky, hz - kz);
  return { a, b, u0: psi(ky - py, kz - pz), l0: psi(hy - ky, hz - kz), reach: (a + b) * REACH, offZ: hz - pz };
}

export function createGait(G, opts = {}) {
  const LEGS = HORSE_LEGS.map((L) => ({ L, R: legRest(L) }));
  const P = HORSE_BODY.pivot;
  const pose = {
    lift: 0,
    pitch: 0,
    pivotY: P[0],
    pivotZ: P[1],
    legs: LEGS.map(() => ({ u: 0, l: 0, planted: true, hx: 0, hy: 0, hz: 0 })),
    neck: { pitch: 0, yaw: 0 },
    tail: { pitch: 0, yaw: 0 },
    gait: 'stand',
    clip: null,
  };
  const stats = { slipMax: 0, slipLast: 0, plants: 0, lifts: 0, gait: 'stand', unreach: 0 };
  // per leg: planted world point, the swing's start (root-frame z, y), the phase state
  const S = LEGS.map(() => ({ planted: true, wx: NaN, wy: 0, wz: NaN, sz: 0, sy: 0, q: 0, settle: -1, ex: NaN, ey: 0, ez: 0 }));
  let phase = 0;
  let gaitName = 'walk';
  let drop = 0;
  let clip = null; // { name, def, t, w }
  let idle = { state: 'stand', t: 0, len: 240, pitch: 0, from: 0, to: 0, yaw: 0, yFrom: 0, yTo: 0 };
  let seed = (opts.seed ?? 0x9e37) >>> 0 || 1;
  const rnd = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / 4294967296;
  };
  let first = true;
  let still = 0;

  // the body transform (horse space): pitch round (py, pz), then the lift
  let bPitch = 0;
  let bPy = P[0];
  let bPz = P[1];
  let bLift = 0;
  const cosP = () => Math.cos(bPitch);
  const sinP = () => Math.sin(bPitch);
  /** body-local (rest) → root frame (y, z) */
  function toRoot(y, z, out) {
    const c = cosP();
    const s = sinP();
    const dy = y - bPy;
    const dz = z - bPz;
    out[0] = bPy + dy * c + dz * s + bLift;
    out[1] = bPz - dy * s + dz * c;
    return out;
  }
  /** root frame (y, z) → body-local (rest) */
  function toBody(y, z, out) {
    const c = cosP();
    const s = sinP();
    const dy = y - bLift - bPy;
    const dz = z - bPz;
    out[0] = bPy + dy * c - dz * s;
    out[1] = bPz + dy * s + dz * c;
    return out;
  }
  const T2 = [0, 0];
  const T3 = [0, 0];

  /** Two-bone IK in the body's sagittal plane: the bone angles for a hoof target (body-local y, z). */
  function solve(i, ty, tz, out) {
    const { L, R } = LEGS[i];
    const [py, pz] = L.pivot;
    let dy = ty - py;
    let dz = tz - pz;
    let d = Math.hypot(dy, dz);
    const lo = Math.abs(R.a - R.b) + 0.02;
    let short = 0;
    if (d > R.reach) {
      short = d - R.reach;
      dy *= R.reach / d;
      dz *= R.reach / d;
      d = R.reach;
    } else if (d < lo) {
      dy *= lo / Math.max(d, 1e-6);
      dz *= lo / Math.max(d, 1e-6);
      d = lo;
    }
    const A = Math.acos(Math.max(-1, Math.min(1, (R.a * R.a + d * d - R.b * R.b) / (2 * R.a * d))));
    const pu = psi(dy, dz) + L.bend * A;
    const ky = py - R.a * Math.cos(pu);
    const kz = pz + R.a * Math.sin(pu);
    const pl = psi(py + dy - ky, pz + dz - kz);
    out.u = -(pu - R.u0);
    out.l = -(pl - R.l0) - out.u;
    return short;
  }
  /** Forward kinematics: the hoof's body-local (y, z) from the bone angles. */
  function fk(i, u, l, out) {
    const { L, R } = LEGS[i];
    const pu = R.u0 - u;
    const pl = R.l0 - (u + l);
    const ky = L.pivot[0] - R.a * Math.cos(pu);
    const kz = L.pivot[1] + R.a * Math.sin(pu);
    out[0] = ky - R.b * Math.cos(pl);
    out[1] = kz + R.b * Math.sin(pl);
    return out;
  }

  function gaitOf(v) {
    const g = G.gaits;
    // hysteresis: keep the current gait 0.4 m/s past its bounds
    const cur = g[gaitName];
    if (cur && v >= cur.from - 0.4 && v < cur.to + 0.4) return gaitName;
    for (const k of Object.keys(g)) if (v >= g[k].from && v < g[k].to) return k;
    return 'gallop';
  }

  /** The world point of a root-frame (x, y, z) of the horse. */
  function toWorld(st, lx, ly, lz, out) {
    const c = Math.cos(st.yaw);
    const s = Math.sin(st.yaw);
    out.x = st.x + lx * c + lz * s;
    out.y = st.y + ly;
    out.z = st.z - lx * s + lz * c;
    return out;
  }
  const W = { x: 0, y: 0, z: 0 };
  /** The root-frame (y, z) of a world point (x on the leg's own column is ignored: the legs swing in the sagittal plane). */
  function toLocal(st, wx, wy, wz, out) {
    const c = Math.cos(st.yaw);
    const s = Math.sin(st.yaw);
    const dx = wx - st.x;
    const dz = wz - st.z;
    out[0] = wy - st.y;
    out[1] = dx * s + dz * c;
    return out;
  }
  const groundRel = (st, lx, lz) => {
    if (!st.ground) return 0;
    toWorld(st, lx, 0, lz, W);
    const g = st.ground(W.x, W.z);
    return Number.isFinite(g) ? g - st.y : 0;
  };

  const ANG = { u: 0, l: 0 };
  const api = {
    pose,
    stats,
    legs: LEGS,
    get phase() {
      return phase;
    },
    /** A keyed clip over the gait (assets/anims/horse/gaits.json clips). */
    play(name) {
      const def = G.clips[name];
      if (!def) return false;
      clip = { name, def, t: 0 };
      pose.clip = name;
      if (name !== 'flinch') for (const s of S) if (!s.planted) s.q = 0.999; // land what is in the air
      return true;
    },
    get clip() {
      return clip ? clip.name : null;
    },
    get clipT() {
      return clip ? clip.t : -1;
    },
    /** One 60 Hz step. st = { x, y, z, yaw, v, ground?(x, z), idle? (an unmounted horse may graze) }. */
    step(st) {
      const v = Math.max(0, st.v || 0);
      const name = gaitOf(v);
      gaitName = name;
      const g = G.gaits[name];
      const moving = v > G.settle.speed;
      const freq = g.freq[0] + g.freq[1] * v;
      if (moving) phase = frac(phase + freq / 60);
      const half = moving ? (v * g.duty) / freq / 2 : 0;
      pose.gait = moving ? name : 'stand';
      stats.gait = pose.gait;
      // the body drop that keeps every planted hoof within reach (and the cosmetic pitch / bob below it)
      let need = 0;
      for (const { L, R } of LEGS) {
        const dz = Math.abs(R.offZ * (1 - CENTRE)) + half + 0.04;
        const h = Math.sqrt(Math.max(0.01, R.reach * R.reach - dz * dz));
        need = Math.max(need, L.pivot[0] - h);
      }
      const pAmp = moving ? g.pitch * D2R : 0;
      need += Math.sin(pAmp) * 0.75 + (moving ? g.bob : 0);
      drop += Math.max(-0.006, Math.min(0.006, need - drop));
      if (need > drop) drop = need; // never short of reach
      const wave = Math.sin(phase * TAU * 2);
      bLift = -drop + (moving ? g.bob * 0.5 * (1 + wave) : 0);
      bPitch = moving ? pAmp * Math.sin(phase * TAU) : 0;
      bPy = P[0];
      bPz = P[1];
      // the clip: the body pitched round the hind quarters, the front legs folded (FK), the neck, the tail
      let cw = 0;
      let cPitch = 0;
      if (clip) {
        const d = clip.def;
        clip.t++;
        const t = clip.t;
        cw = Math.min(1, t / 6, Math.max(0, d.frames - t) / 6);
        cPitch = keyAt(d.keys.pitch, t) * D2R;
        if (d.pivot && Math.abs(cPitch) > 1e-4) {
          bPitch += cPitch;
          bPy = d.pivot[0];
          bPz = d.pivot[1];
        }
        if (t >= d.frames) {
          clip = null;
          pose.clip = null;
          // the front hooves come down to their rest points
          for (let i = 0; i < 2; i++) {
            S[i].planted = false;
            S[i].settle = 0;
          }
        }
      }
      pose.lift = bLift;
      pose.pitch = bPitch;
      pose.pivotY = bPy;
      pose.pivotZ = bPz;

      // the legs
      for (let i = 0; i < LEGS.length; i++) {
        const { L, R } = LEGS[i];
        const s = S[i];
        const o = pose.legs[i];
        const restZ = L.hoof[1];
        const midZ = restZ + (L.pivot[1] - restZ) * CENTRE * Math.min(1, half / 0.2);
        if (first || !Number.isFinite(s.wx)) {
          toWorld(st, L.x, groundRel(st, L.x, restZ), restZ, W);
          s.wx = W.x;
          s.wy = W.y;
          s.wz = W.z;
          s.planted = true;
        }
        const frontFold = clip && L.front && clip.def.keys.fu;
        let p = frac(phase + g.phase[i]);
        let stance = p < g.duty;
        if (!moving) stance = s.settle < 0 ? s.planted : false;
        if (clip && !L.front) stance = true; // the hind hooves stay put under a rearing body
        if (frontFold) stance = false;
        // the hoof now (root frame)
        let ty;
        let tz;
        if (s.planted) {
          toLocal(st, s.wx, s.wy, s.wz, T2);
          ty = T2[0];
          tz = T2[1];
          // out of reach behind (a turn, a stop): lift it
          const overreach = tz < midZ - half - 0.3 || tz > midZ + half + 0.35;
          if (!stance || overreach) {
            s.planted = false;
            stats.lifts++;
            s.sz = tz;
            s.sy = ty;
            s.q = 0;
            if (!moving && s.settle < 0) s.settle = 0;
          }
        }
        if (!s.planted) {
          // the swing: from the lift to the landing ahead (rest + half the stance sweep), an arc over the ground
          let q;
          if (!moving || frontFold) {
            s.settle = Math.max(0, s.settle) + 1;
            q = Math.min(1, s.settle / G.settle.frames);
          } else {
            q = Math.min(1, (p - g.duty) / (1 - g.duty));
            if (p < g.duty) q = 1;
          }
          s.q = Math.max(s.q, q);
          const zLand = midZ + half;
          tz = s.sz + (zLand - s.sz) * smooth(s.q);
          const gy = groundRel(st, L.x, tz);
          const lift = (moving ? g.lift : G.settle.lift) * Math.sin(Math.PI * s.q);
          ty = gy + (s.sy - groundRel(st, L.x, s.sz)) * (1 - smooth(s.q)) + lift;
          if (!frontFold && (s.q >= 1 || (moving && stance && s.q > 0.5))) {
            // touch-down: planted at its world point
            toWorld(st, L.x, gy, tz, W);
            s.wx = W.x;
            s.wy = W.y;
            s.wz = W.z;
            s.planted = true;
            s.settle = -1;
            s.ex = NaN;
            stats.plants++;
            ty = gy;
          }
        }
        // the settle (standing): a planted hoof far from its rest point steps over to it, one at a time
        if (!moving && s.planted && !clip) {
          const off = Math.abs(tz - restZ);
          if (off > G.settle.reach && !S.some((x) => !x.planted)) {
            s.planted = false;
            s.sz = tz;
            s.sy = ty;
            s.q = 0;
            s.settle = 0;
          }
        }
        toBody(ty, tz, T3);
        const short = solve(i, T3[0], T3[1], ANG);
        if (s.planted && short > 0.002) stats.unreach++;
        o.u = ANG.u;
        o.l = ANG.l;
        if (frontFold) {
          // the folded front legs (FK) blended in over the clip's ramp
          const t = clip ? clip.t : 0;
          const fu = keyAt(clip.def.keys.fu, t) * D2R;
          const fl = keyAt(clip.def.keys.fl, t) * D2R;
          o.u = o.u + (-fu - o.u) * cw;
          o.l = o.l + (-fl - o.l) * cw;
          s.sz = restZ;
          s.sy = 0;
        }
        o.planted = s.planted;
        // the hoof's world point by FK (the QA's slip measure)
        fk(i, o.u, o.l, T3);
        toRoot(T3[0], T3[1], T2);
        toWorld(st, L.x, T2[0], T2[1], W);
        o.hx = W.x;
        o.hy = W.y;
        o.hz = W.z;
        if (s.planted) {
          if (!Number.isFinite(s.ex)) {
            s.ex = W.x;
            s.ey = W.y;
            s.ez = W.z;
          }
          const slip = Math.hypot(W.x - s.ex, W.z - s.ez);
          stats.slipLast = slip;
          if (slip > stats.slipMax) stats.slipMax = slip;
        }
      }
      first = false;

      // the neck and the tail: the gait's carriage and its nod, the clip on top; an idle horse grazes and looks round
      still = moving ? 0 : still + 1;
      let np = g.neck[0] + (moving ? g.neck[1] * Math.sin(phase * TAU * (name === 'walk' ? 2 : 1) + 1.2) : 0);
      let ny = 0;
      if (!moving) np = 4;
      if (!moving && st.idle && still > 120 && !clip) {
        idle.t++;
        if (idle.t >= idle.len) {
          const r = rnd();
          idle.state = r < 0.4 ? 'graze' : r < 0.7 ? 'look' : 'stand';
          idle.t = 0;
          idle.len = Math.round((idle.state === 'graze' ? 300 : 180) + rnd() * 240);
          idle.from = idle.pitch;
          idle.to = idle.state === 'graze' ? 58 : idle.state === 'look' ? -2 : 4;
          idle.yFrom = idle.yaw;
          idle.yTo = idle.state === 'look' ? (rnd() < 0.5 ? -28 : 28) : 0;
        }
        const k = smooth(Math.min(1, idle.t / 60));
        idle.pitch = idle.from + (idle.to - idle.from) * k;
        idle.yaw = idle.yFrom + (idle.yTo - idle.yFrom) * k;
        np = idle.pitch + (idle.state === 'graze' ? Math.sin(idle.t * 0.21) * 2.5 : 0);
        ny = idle.yaw;
      } else if (moving || clip) {
        idle.pitch += (np - idle.pitch) * 0.1;
        idle.yaw *= 0.9;
        idle.t = idle.len;
      }
      let tp = moving ? g.tail[0] + g.tail[1] * Math.sin(phase * TAU + 2.0) : -6;
      let tyaw = moving ? Math.sin(phase * TAU * 0.5) * 6 : 0;
      if (clip) {
        np += keyAt(clip.def.keys.neck, clip.t);
        tp += keyAt(clip.def.keys.tail, clip.t);
      }
      pose.neck.pitch += (np * D2R - pose.neck.pitch) * 0.25;
      pose.neck.yaw += (ny * D2R - pose.neck.yaw) * 0.25;
      pose.tail.pitch += (tp * D2R - pose.tail.pitch) * 0.2;
      pose.tail.yaw = tyaw * D2R;
    },
    /** QA: forget the plants (a teleport). */
    reset() {
      first = true;
      drop = 0;
      clip = null;
      pose.clip = null;
      stats.slipMax = 0;
      stats.unreach = 0;
      for (const s of S) {
        s.planted = true;
        s.wx = NaN;
        s.settle = -1;
        s.ex = NaN;
      }
    },
    /** QA: restart the slip / reach statistics. */
    resetStats() {
      stats.slipMax = 0;
      stats.unreach = 0;
      stats.plants = 0;
      stats.lifts = 0;
      for (const s of S) s.ex = NaN;
    },
    /** The saddle's root-frame point and the body pitch (the rider sits on it). */
    saddle(out = { y: 0, z: 0, pitch: 0 }) {
      toRoot(HORSE_BODY.saddle[0], HORSE_BODY.saddle[1], T2);
      out.y = T2[0];
      out.z = T2[1];
      out.pitch = bPitch;
      return out;
    },
    /** The body-local → root-frame transform of a rest point (the rig places the body bone with it). */
    bodyToRoot: (y, z, out = [0, 0]) => toRoot(y, z, out),
  };
  return api;
}
