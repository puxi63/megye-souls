// W-10b "élőbb ütés" (K-26, K-29): the procedural body-life layers of a humanoid27 character, on top of its clips
// (animator.js `layers`): pose only — no timing, no hitboxes (the weapon hitboxes are procedural, frames.js), so the
// combat timeline and the replays never see them.
//
//   jolt     the additive hit jolt on EVERY landed hit, also while the poise holds or the enemy is in hyper armour
//            (Elden Ring reference: the torso arches / twists 20–40° away from the blow and recovers in ~0.3 s,
//            qa/ref/er-hits d-1 247.2–247.6): three damped angular springs (pitch, roll, twist) spread over the spine
//            chain, the head whipping behind, the arms flung, the hips giving along the blow. A part of the peak shows
//            at once (the frozen hitstop frame reads as impact), the rest after the hitstop. Repeated hits add up.
//   stumble  the stumbling steps of a knockback (heavy: 1 step, charged / jump: 2–3): the legs lift in turn while the
//            capsule slides (the slide itself is the combat's knockback).
//   fall     a light physical fall: the limp body topples about its feet (an inverted pendulum kicked by the blow,
//            gravity, knees buckling), stops on the ground of the terrain profile along the fall (slopes) or leans on a
//            wall, bounces a little; the spine, head and arms flop on springs; then (death) it crumbles: the bones sink
//            and fold into the dust. The probes (ground ahead, wall distance) are measured once by the caller.
//   swing    the hero's momentum through an attack (anticipation crouch and coil by weight, the unwinding through the
//            active frames, the held follow-through), a pure function of the action's frame — deterministic.
//
// Conventions (rig.js): character space x = the figure's left, y up, z forward; every bind rotation is the identity,
// so a rotation about +x bends a bone forward, about +z tips it to the figure's RIGHT, about +y turns it to the LEFT.
// Node-testable (no three.js): qa/hitlife/unit.mjs.
import { BONE, HIPS_T } from './rig.js';
import { DEG, clamp, quatAxisAngle, quatMul, vecRotate } from './qmath.js';

/**
 * The jolt by hit class: deg = peak bend away from the blow (pitch / roll by its direction), twist = peak turn along
 * the blade's travel, arms = the arms' fling, hips = the hips' give along the blow (m at the peak), pre = the share of
 * the peak shown on the contact frame itself (the hitstop holds it). `armour`: the scale while the poise holds under
 * hyper armour (the attack goes on — the body still takes it, a little less).
 */
export const JOLT = Object.freeze({
  light: Object.freeze({ deg: 22, twist: 10, arms: 16, hips: 0.035 }),
  heavy: Object.freeze({ deg: 30, twist: 14, arms: 22, hips: 0.06 }),
  charged: Object.freeze({ deg: 38, twist: 16, arms: 28, hips: 0.09 }),
  critical: Object.freeze({ deg: 34, twist: 12, arms: 26, hips: 0.08 }),
  block: Object.freeze({ deg: 9, twist: 5, arms: 10, hips: 0.02 }),
  pre: 0.45,
  armour: 0.8,
  /** spring per frame: x'' = −k·x − d·x' (≈ 0.3 s to settle under 10 %) */
  k: 0.042,
  d: 0.21,
  /** share of the bend on each bone of the chain (sums to 1); the head gets its own whip on top */
  chain: Object.freeze([[BONE.spine, 0.26], [BONE.spine2, 0.3], [BONE.chest, 0.3], [BONE.neck, 0.14]]),
  headWhip: 2.2,
});

/** Stumbling steps by knockback class (frames: of the knockback; lift: thigh degrees; steps: how many). */
export const STUMBLE = Object.freeze({
  heavy: Object.freeze({ steps: 1, lift: 26, frames: 16 }),
  charged: Object.freeze({ steps: 3, lift: 34, frames: 30 }),
});

/**
 * The physical fall. speed: the blow's initial angular speed (rad/s) by class; L: the pendulum length (m, the centre
 * of mass); body: the body's length from the feet (m, where it meets the ground / a wall); slide: the feet's slide
 * along the fall (m) by class, eased out (friction); buckle: frames for the knees to give fully; bounce: the angular
 * speed kept (reversed) when the body meets the ground; settleBelow: rad/frame under which it stops; thick: the lying
 * body's half thickness (m); crumble: frames after settling before the bones sink, and how long the sinking takes.
 */
export const FALL = Object.freeze({
  speed: Object.freeze({ light: 1.4, heavy: 2.2, charged: 3.0, critical: 1.8 }),
  slide: Object.freeze({ light: 0.15, heavy: 0.3, charged: 0.55, critical: 0.25 }),
  L: 0.95,
  body: 1.55,
  buckle: 26,
  bounce: 0.22,
  settleBelow: 0.004,
  thick: 0.13,
  crumbleAfter: 40,
  crumbleFrames: 54,
  sink: 0.32,
});

/**
 * The hero's swing momentum by weight: drop = the anticipation crouch (m), coil = the trunk's wind-up turn (deg),
 * lean = the forward lean through the strike (deg), hold = the share of the recovery the follow-through is held.
 */
export const SWING = Object.freeze({
  light: Object.freeze({ drop: 0.03, coil: 9, lean: 6, hold: 0.35 }),
  heavy: Object.freeze({ drop: 0.08, coil: 16, lean: 11, hold: 0.45 }),
  charged: Object.freeze({ drop: 0.12, coil: 20, lean: 14, hold: 0.5 }),
  jump: Object.freeze({ drop: 0.1, coil: 6, lean: 16, hold: 0.45 }),
});

// the unit response of the jolt spring: the initial speed that makes the peak 1 when the contact frame shows `pre`
const JOLT_V0 = (() => {
  const peakOf = (v0) => {
    let x = JOLT.pre;
    let v = v0;
    let m = x;
    for (let i = 0; i < 60; i++) {
      v += -JOLT.k * x - JOLT.d * v;
      x += v;
      if (x > m) m = x;
    }
    return m;
  };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (peakOf(mid) < 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
})();

const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/**
 * The body-life of one animator. rig: its rig (createRig — the hips bind position for the fall). The returned object
 * registers its layer on the animator.
 */
export function createBodyLife(anim, rig = anim.rig) {
  const Q = new Float32Array(8);
  const V = new Float32Array(6);
  // jolt springs (degrees)
  const j = { p: 0, pv: 0, r: 0, rv: 0, t: 0, tv: 0, a: 0, av: 0, hx: 0, hz: 0, hv: 0, hvx: 0, hvz: 0, n: 0 };
  // stumble
  const st = { on: false, t: 0, frames: 0, steps: 0, lift: 0, first: 0 };
  // fall
  const fl = {
    on: false, mode: 'death', t: 0, th: 0, w: 0, ux: 0, uz: 1, thMax: Math.PI / 2, wall: false, landed: -1, settled: -1,
    slide: 0, slideTo: 0, buckle: 0, b: 0, bv: 0, h: 0, hv: 0, ar: 0, arv: 0, crumble: 0, weight: 1, fadeOut: 0, events: 0,
  };
  // swing (set each step by the owner; pure)
  const sw = { on: false, t: 0, S: 1, A: 1, R: 1, cls: 'light', side: -1, vertical: false, wound: false };
  const bind = [rig?.local ? rig.local[3] : 0, rig?.local ? rig.local[4] : 0.935, rig?.local ? rig.local[5] : 0];

  function rot(p, b, ax, ay, az, deg) {
    if (!deg) return;
    quatAxisAngle(Q, 0, ax, ay, az, deg * DEG);
    quatMul(p, b * 4, p, b * 4, Q, 0);
  }

  const life = {
    jolt: j,
    stumble: st,
    fall: fl,
    swing: sw,
    stats: { jolts: 0, falls: 0, landed: 0 },
    /**
     * A landed hit. lx, lz: the blow's push direction in character space (attacker → victim, unit); tx: the blade's
     * travel across the body (character x, −1 … 1, + = to the figure's left); cls: a JOLT row; scale: 0 … 1+ (hyper
     * armour, multi-target).
     */
    hit(lx, lz, tx, cls = 'light', scale = 1) {
      const J = JOLT[cls] || JOLT.light;
      const s = scale;
      const pP = J.deg * lz * s; // + = thrown forward (a blow from behind), − = arched back
      const pR = -J.deg * lx * s; // a push to its left bends it left (− about z)
      const pT = J.twist * clamp(tx, -1, 1) * s;
      const pA = J.arms * s;
      const pre = JOLT.pre;
      // superposition: add the new impulse to what is still moving
      j.p += pP * pre;
      j.pv += pP * JOLT_V0;
      j.r += pR * pre;
      j.rv += pR * JOLT_V0;
      j.t += pT * pre;
      j.tv += pT * JOLT_V0;
      j.a += pA * pre;
      j.av += pA * JOLT_V0;
      const hp = J.hips * s;
      j.hx += lx * hp * pre;
      j.hz += lz * hp * pre;
      j.hvx += lx * hp * JOLT_V0;
      j.hvz += lz * hp * JOLT_V0;
      j.n++;
      life.stats.jolts++;
      return life;
    },
    /** Stumbling steps during a knockback (`cls` a STUMBLE row): the legs lift in turn. */
    stumbleStart(cls, frames = 0) {
      const S = STUMBLE[cls];
      if (!S) return life;
      st.on = true;
      st.t = 0;
      st.frames = frames || S.frames;
      st.steps = S.steps;
      st.lift = S.lift;
      st.first = st.first ? 0 : 1; // alternate the leading leg between stumbles
      return life;
    },
    /**
     * Starts the physical fall. o = { lx, lz (fall direction, character space), cls (FALL.speed row), mode ('death' |
     * 'knockdown'), thMax (rad: where the body meets the ground along the fall — the terrain profile), wall (true: it
     * stops against a wall at thMax and slumps), slide (m, else by class) }.
     */
    fallStart(o) {
      const l = Math.hypot(o.lx, o.lz) || 1;
      fl.on = true;
      fl.mode = o.mode || 'death';
      fl.t = 0;
      fl.ux = o.lx / l;
      fl.uz = o.lz / l;
      fl.th = 0.04;
      fl.w = (FALL.speed[o.cls] ?? FALL.speed.light) / 60 / FALL.L * 0.7;
      fl.thMax = clamp(o.thMax ?? Math.PI / 2, 0.35, Math.PI / 2 + 0.5);
      fl.wall = !!o.wall;
      fl.landed = -1;
      fl.settled = -1;
      fl.slide = 0;
      fl.slideTo = o.slide ?? FALL.slide[o.cls] ?? FALL.slide.light;
      fl.buckle = 0;
      fl.b = 0;
      fl.bv = 0;
      fl.h = 0;
      fl.hv = 0;
      fl.ar = 0;
      fl.arv = 0;
      fl.crumble = 0;
      fl.weight = 1;
      fl.fadeOut = 0;
      fl.events = 0;
      anim.footIKOff = true;
      life.stats.falls++;
      return life;
    },
    /** Fades the fall out over n frames (a knockdown getting up: the getup clip takes over). */
    fallRelease(n = 14) {
      fl.fadeOut = Math.max(1, n);
      return life;
    },
    /**
     * The hero's attack this step: t (action frame), S, A, R, cls (SWING row), side (+1: the swing starts on the
     * left), vertical, wound (true: the startup begins already wound — a charged blow released from its charge).
     */
    swingSet(t, S, A, R, cls, side, vertical, wound = false) {
      sw.wound = wound;
      sw.on = true;
      sw.t = t;
      sw.S = S;
      sw.A = A;
      sw.R = R;
      sw.cls = cls;
      sw.side = side;
      sw.vertical = vertical;
    },
    swingOff() {
      sw.on = false;
    },
    /** The fall's events since the last call: 1 = landed (bit 0), 2 = crumble started (bit 1). */
    takeEvents() {
      const e = fl.events;
      fl.events = 0;
      return e;
    },
    /** World-independent resting point of the body (character space, m): where its middle lies (the shroud). */
    restingOffset(out) {
      const s = Math.sin(fl.th);
      out.x = fl.ux * (fl.slide + s * FALL.body * 0.5);
      out.z = fl.uz * (fl.slide + s * FALL.body * 0.5);
      return out;
    },
    /** True while the jolt or a fall still moves anything (QA). */
    get busy() {
      return fl.on || st.on || Math.abs(j.p) + Math.abs(j.r) + Math.abs(j.t) + Math.abs(j.a) > 0.05;
    },
    layer(p, dt, frozen) {
      if (sw.on) applySwing(p);
      if (dt) stepJolt();
      applyJolt(p);
      if (st.on) applyStumble(p, dt);
      if (fl.on) {
        if (dt) stepFall();
        applyFall(p);
      }
    },
  };

  function stepJolt() {
    const k = JOLT.k;
    const d = JOLT.d;
    j.pv += -k * j.p - d * j.pv;
    j.p += j.pv;
    j.rv += -k * j.r - d * j.rv;
    j.r += j.rv;
    j.tv += -k * j.t - d * j.tv;
    j.t += j.tv;
    j.av += -k * j.a - d * j.av;
    j.a += j.av;
    j.hvx += -k * j.hx - d * j.hvx;
    j.hx += j.hvx;
    j.hvz += -k * j.hz - d * j.hvz;
    j.hz += j.hvz;
    const tiny = (v) => (Math.abs(v) < 1e-3 ? 0 : v);
    if (!tiny(j.p) && !tiny(j.pv) && !tiny(j.r) && !tiny(j.rv) && !tiny(j.t) && !tiny(j.tv) && !tiny(j.a) && !tiny(j.av)) {
      j.p = j.pv = j.r = j.rv = j.t = j.tv = j.a = j.av = 0;
    }
  }

  function applyJolt(p) {
    if (!j.p && !j.r && !j.t && !j.a && !j.hx && !j.hz) return;
    const C = JOLT.chain;
    for (let i = 0; i < C.length; i++) {
      const b = C[i][0];
      const w = C[i][1];
      rot(p, b, 1, 0, 0, j.p * w);
      rot(p, b, 0, 0, 1, j.r * w);
      rot(p, b, 0, 1, 0, j.t * w);
    }
    // the head whips behind the chest (its lag = the springs' speed), clamped
    rot(p, BONE.head, 1, 0, 0, clamp(j.p * 0.25 - j.pv * JOLT.headWhip, -30, 30));
    rot(p, BONE.head, 0, 0, 1, clamp(j.r * 0.25 - j.rv * JOLT.headWhip, -24, 24));
    // the arms are flung: out (abduction) and against the bend
    const a = j.a;
    if (a) {
      rot(p, BONE.clavicle_l, 0, 0, 1, a * 0.25);
      rot(p, BONE.clavicle_r, 0, 0, 1, -a * 0.25);
      rot(p, BONE.upperarm_l, 0, 0, 1, a * 0.7);
      rot(p, BONE.upperarm_r, 0, 0, 1, -a * 0.7);
      rot(p, BONE.upperarm_l, 1, 0, 0, -j.p * 0.35);
      rot(p, BONE.upperarm_r, 1, 0, 0, -j.p * 0.35);
      rot(p, BONE.lowerarm_l, 1, 0, 0, -a * 0.35);
      rot(p, BONE.lowerarm_r, 1, 0, 0, -a * 0.35);
    }
    // the hips give along the blow and drop a little (knees)
    p[HIPS_T] += j.hx;
    p[HIPS_T + 2] += j.hz;
    p[HIPS_T + 1] -= (Math.abs(j.hx) + Math.abs(j.hz)) * 0.5;
  }

  function applyStumble(p, dt) {
    if (dt) st.t++;
    if (st.t >= st.frames) {
      st.on = false;
      return;
    }
    const per = st.frames / st.steps;
    const k = Math.floor(st.t / per);
    const u = (st.t - k * per) / per;
    const s = Math.sin(Math.PI * u) * (1 - 0.25 * k);
    const left = (k + st.first) % 2 === 0;
    const th = left ? BONE.thigh_l : BONE.thigh_r;
    const ca = left ? BONE.calf_l : BONE.calf_r;
    const ft = left ? BONE.foot_l : BONE.foot_r;
    rot(p, th, 1, 0, 0, -st.lift * s);
    rot(p, ca, 1, 0, 0, st.lift * 1.7 * s);
    rot(p, ft, 1, 0, 0, -st.lift * 0.4 * s);
    // the trunk catches itself: a lean against the step
    rot(p, BONE.spine, 1, 0, 0, st.lift * 0.25 * s);
    p[HIPS_T + 1] -= 0.03 * s;
  }

  function stepFall() {
    fl.t++;
    if (fl.fadeOut > 0) {
      fl.weight = Math.max(0, fl.weight - 1 / fl.fadeOut);
      if (fl.weight <= 0) {
        fl.on = false;
        anim.footIKOff = false;
        return;
      }
    }
    // knees give
    fl.buckle = Math.min(1, fl.buckle + 1 / FALL.buckle);
    // the feet slide along the fall (friction: eased out over ~20 f)
    fl.slide += (fl.slideTo - fl.slide) * 0.12;
    const prevW = fl.w;
    if (fl.settled < 0) {
      // inverted pendulum about the feet, the knees giving shorten it (it falls faster)
      const L = FALL.L * (1 - 0.35 * fl.buckle);
      fl.w += (9.81 / L / 3600) * Math.sin(Math.max(0.02, fl.th));
      fl.th += fl.w;
      if (fl.th >= fl.thMax) {
        fl.th = fl.thMax;
        if (fl.landed < 0) {
          fl.landed = fl.t;
          fl.events |= 1;
          life.stats.landed++;
          // the impact: the spine and the arms flop on, the head knocks
          fl.bv += fl.w * 60 * 4;
          fl.arv += fl.w * 60 * 9;
          fl.hv += fl.w * 60 * 6;
        }
        if (fl.wall || Math.abs(fl.w) < FALL.settleBelow) {
          fl.w = 0;
          fl.settled = fl.t;
        } else fl.w = -fl.w * FALL.bounce;
      }
    }
    // the floppy parts: driven by the body's angular acceleration (they lag), damped springs (degrees)
    const acc = (fl.w - prevW) * 60 * 60; // rad/s²
    fl.bv += -0.08 * fl.b - 0.2 * fl.bv - acc * 0.25;
    fl.b += fl.bv;
    fl.arv += -0.05 * fl.ar - 0.16 * fl.arv - acc * 0.6;
    fl.ar += fl.arv;
    fl.hv += -0.07 * fl.h - 0.18 * fl.hv - acc * 0.4;
    fl.h += fl.hv;
    // the crumble (death): the bones sink and fold into the dust
    if (fl.mode === 'death' && fl.settled >= 0 && fl.t - fl.settled >= FALL.crumbleAfter) {
      if (fl.crumble === 0) fl.events |= 2;
      fl.crumble = Math.min(1, fl.crumble + 1 / FALL.crumbleFrames);
    }
  }

  function applyFall(p) {
    const w = smooth(fl.weight);
    if (w <= 0) return;
    // the fall axis: y × u (it turns up toward u)
    const ax = fl.uz;
    const az = -fl.ux;
    const th = fl.th * w;
    // limpness: the knees and hips bend as they give, the arms hang loose
    const bk = fl.buckle * w;
    const cr = fl.crumble;
    rot(p, BONE.thigh_l, 1, 0, 0, -(28 + 40 * cr) * bk);
    rot(p, BONE.thigh_r, 1, 0, 0, -(22 + 44 * cr) * bk);
    rot(p, BONE.calf_l, 1, 0, 0, (55 + 50 * cr) * bk);
    rot(p, BONE.calf_r, 1, 0, 0, (48 + 56 * cr) * bk);
    // the spine flops about the fall axis (+ = toward the fall), the head lolls, the arms trail and then flop out
    const bend = clamp(fl.b, -35, 35) * w + 30 * cr * w;
    for (let i = 0; i < JOLT.chain.length; i++) rot(p, JOLT.chain[i][0], ax, 0, az, bend * JOLT.chain[i][1]);
    rot(p, BONE.head, ax, 0, az, clamp(fl.h, -45, 45) * w);
    const arm = clamp(fl.ar, -70, 70) * w;
    rot(p, BONE.upperarm_l, ax, 0, az, -arm);
    rot(p, BONE.upperarm_r, ax, 0, az, -arm);
    const out = (12 + 26 * Math.min(1, th / 1.2)) * w;
    rot(p, BONE.upperarm_l, 0, 0, 1, out);
    rot(p, BONE.upperarm_r, 0, 0, 1, -out);
    rot(p, BONE.lowerarm_l, 1, 0, 0, -(20 + 40 * cr) * w);
    rot(p, BONE.lowerarm_r, 1, 0, 0, -(20 + 40 * cr) * w);
    // the whole body about the feet: hips rotation pre-multiplied, hips position rotated about the pivot
    quatAxisAngle(Q, 4, ax, 0, az, th);
    quatMul(p, BONE.hips * 4, Q, 4, p, BONE.hips * 4);
    V[0] = bind[0] + p[HIPS_T];
    V[1] = bind[1] + p[HIPS_T + 1] - 0.18 * bk; // the knees bent: the hips lower
    V[2] = bind[2] + p[HIPS_T + 2];
    vecRotate(V, 3, Q, 4, V, 0);
    const slide = fl.slide * w;
    const lift = FALL.thick * Math.sin(Math.min(th, Math.PI / 2)) * w;
    p[HIPS_T] = V[3] + fl.ux * slide - bind[0];
    p[HIPS_T + 1] = V[4] + lift - cr * FALL.sink - bind[1];
    p[HIPS_T + 2] = V[5] + fl.uz * slide - bind[2];
  }

  function applySwing(p) {
    const S = SWING[sw.cls] || SWING.light;
    const t = sw.t;
    const s0 = sw.S;
    const a1 = sw.S + sw.A;
    const end = a1 + sw.R;
    let wind = 0; // 0 … 1 the anticipation
    let through = 0; // −1 (wound) … +1 (through)
    let lean = 0;
    if (t < s0) {
      // the crouch and the coil grow to the hold before the strike (S − 4: JK-18) — eased in
      wind = sw.wound ? 1 : smooth(t / Math.max(1, s0 - 3));
      through = -wind;
      lean = -0.3 * wind;
    } else if (t < a1) {
      const u = (t - s0) / Math.max(1, sw.A);
      wind = 1 - 0.3 * u;
      through = -1 + 2 * smooth(Math.min(1, u * 1.6));
      lean = smooth(Math.min(1, u * 2));
    } else if (t < end) {
      const u = (t - a1) / Math.max(1, sw.R);
      const k = u < S.hold ? 1 : 1 - smooth((u - S.hold) / (1 - S.hold));
      wind = 0.7 * k;
      through = 0.8 * k;
      lean = k;
    } else return;
    const coil = S.coil * through * (sw.vertical ? 0.3 : 1) * (sw.side > 0 ? -1 : 1);
    // + about y turns left; a swing from the right winds to the right (−) and unwinds to the left (+)
    rot(p, BONE.hips, 0, 1, 0, coil * 0.35);
    rot(p, BONE.spine, 0, 1, 0, coil * 0.2);
    rot(p, BONE.spine2, 0, 1, 0, coil * 0.22);
    rot(p, BONE.chest, 0, 1, 0, coil * 0.23);
    const ld = S.lean * lean + (sw.vertical ? -6 * Math.max(0, -through) : 0);
    rot(p, BONE.spine, 1, 0, 0, ld * 0.35);
    rot(p, BONE.spine2, 1, 0, 0, ld * 0.35);
    rot(p, BONE.chest, 1, 0, 0, ld * 0.3);
    rot(p, BONE.head, 1, 0, 0, -ld * 0.5);
    p[HIPS_T + 1] -= S.drop * wind;
  }

  anim.layers.push(life.layer);
  anim.life = life;
  return life;
}

/**
 * The fall's stopping angle from the terrain profile along the fall: g0 = the ground at the feet, gAt(d) = the
 * ground at d m along the fall (null: no data), wallDist = the distance of a wall along the fall at chest height
 * (Infinity: none). Returns { thMax, wall }.
 */
export function fallLimit(g0, gAhead, wallDist, out = { thMax: Math.PI / 2, wall: false }) {
  const d = FALL.body * 0.75;
  // the ground under the body's upper part: a slope down lets it fall past the horizontal, a slope up stops it early
  const dy = Number.isFinite(gAhead) ? gAhead - g0 : 0;
  out.thMax = Math.PI / 2 - Math.atan2(dy, d);
  out.wall = false;
  if (Number.isFinite(wallDist) && wallDist < FALL.body * 0.95) {
    const tw = Math.asin(clamp((wallDist - 0.12) / (FALL.body * 0.9), 0.15, 1));
    if (tw < out.thMax) {
      out.thMax = tw;
      out.wall = true;
    }
  }
  return out;
}
