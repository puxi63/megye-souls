// The crawling hand's AI and its own animator (TERV 6.4; W-15). Data: src/data/enemies/crawlhand.js. Canon (FR I/8):
// it comes round a corner walking on its fingers; cut off, it still writhes.
//
// The rig is its own (16 bones: `hand` + 5 fingers × 3, assets/characters/crawlhand.glb), so this module brings an
// ANIMATOR (createAnimator, registered through src/anim/anim.js `add({ animator })`) instead of the humanoid one:
//   gait       procedural finger IK: the palm rides 0.12 m above its surface (0.085 m at a run), the five fingertips are
//              planted in the world and step in two alternating groups (thumb · middle · little / index · ring), each
//              group lifting as one when one of its tips falls behind its rest point (or out of reach) — a swing arc
//              of 3–8 frames landing ahead of the rest point; every finger is a 3-bone chain solved in its own plane
//              (the knuckle raised, the two joints curling 1 : 0.75), on the FLOOR and on WALLS (the surface is
//              found with a ray along the palm's up axis) up to 2 m (the fingertips' highest point);
//   clips      key poses of assets/anims/crawlhand/ch_*.json (tools/animedit/gen/crawlhand-clips.mjs) over the gait:
//              the palm's offset / rotation, the four angles of every finger, the hop (the leaps' flight), a weight
//              track that fades between the gait and the clip (per-finger masks: the theft's grip, the idle tap);
//   output     the palm's world frame each step (after the physics: STEP_ORDER.phys + 50) → the `hand` bone in the
//              actor's root space (the actor root keeps the body's position and yaw), the finger quaternions.
//
// The AI (createAI, on the shared brain.js — tokens, alert, the helpers — with its own decision, cfg.decide):
//   senses     no eyes: hearing 10 m (walking, attacking, rolling; crouching × 0.3), vibration 12 m (a sprint); a hit
//   moves      #1 ankle leap (24/8/30, the 2.6 m flight is the combat's forward step × the magnet; the hitbox is the
//              palm → fingertips segment: fighter.bladeSource): 30 + slow 120 f 60 % + cold 15; 30 % it CLINGS (#2):
//              it rides the hero's heel, cold +5/s, the hero's stamina regen × 0.5, one roll throws it off — on its
//              back. #3 finger sweep (24/6/24, on its side, a flat sweep). #4 throat leap (30/8/40) only at a lying /
//              sleeping / frozen hero (fighter.asleep / frozen / lying — the chant of W-22 sets them).
//   flipped    a flinch (poise 5: almost every blow) or a parried leap turns it on its back for 40 f: fighter.flipped
//              = true → the combat's critical stomp (traits.stompable, src/combat/crit.js) kills it at once.
//   theft (#5) a weapon / treasure lying on the ground (ctx.groundItems; the sandbox: &loot=x,z) is dragged towards
//              the nearest wight / ctx.barrowGoal / its home at 0.5 m/s; struck or with the hero close, it lets go.
//   writhe(#6) cut down (not stomped), it writhes 0–180 f on its back; stepping on it (≤ 0.6 m) → 20 % it grabs the
//              ankle: slow 60 f; then it curls up and crumbles to grey dust, its gold rings roll away.
//   walls      spawned with mode 'wall' (sandbox &dummy=wall) it clings to the nearest wall (the palm 1.5 m up),
//              crawls along it, and leaps from the wall when the hero comes within reach.
//   the hurtbox  ONE flat capsule along the hand and forearm, following the palm's frame (floor, wall, its back);
//              the lock-on point is that capsule's centre (actor.lockPoint).
// Statuses go out as 'combat:status' { kind: 'cold' | 'slow' | 'latch' } (the meters come later, W-17); the slow is
// applied here (the hero body's walking displacement × factor, after the combat step) and the latch's regen through
// the hero stamina's `base`. Cues: 'crawlhand:cue' { id, cue, frame, x, y, z, value } + the sound bank
// (assets/audio/sfx/crawlhand/crawlhand.json).
// QA / debug: brain.ch (the state), brain.force(move), brain.passive, brain.attachWall(), brain.latchAlways.
import { isFree, startAttack, startEnemyReaction, wrapAngle, yawOf } from '../../combat/actions.js';
import { bladeWorld } from '../../combat/hitbox.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createBrain } from './brain.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The clip files (assets/anims/crawlhand). */
export const CH_CLIPS = Object.freeze(['ch_leap', 'ch_sweep', 'ch_throat', 'ch_flipped', 'ch_latch', 'ch_crushed', 'ch_writhe', 'ch_death', 'ch_drag', 'ch_tap']);
export const FINGERS = Object.freeze(['thumb', 'index', 'middle', 'ring', 'little']);
/** The row → clip of the moves. */
const ROW_CLIP = Object.freeze({ leap: 'ch_leap', sweep: 'ch_sweep', throat: 'ch_throat' });

/** Animator / gait numbers (metres, frames). */
export const CH_ANIM = Object.freeze({
  palmH: 0.12, //       the palm centre above its surface while standing / walking …
  palmRun: 0.085, //    … and at a run (lower: the fingers reach further fore and aft)
  bob: 0.012, //        the palm's bob over a step cycle
  restReach: 0.5, //   the planted tip at this fraction of the finger's length from its knuckle (the rest stance)
  restDrop: 0.0, //     the tips on the surface
  backMin: 0.03, //     a planted tip lifts this far behind its rest point (+ per m/s) …
  backPerMps: 0.012,
  aheadPerMps: 0.02, // … and lands this far ahead of it (≤ aheadMax)
  aheadMax: 0.06,
  window: 0.13, //      or when it is this far from the rest point in any direction
  swingMin: 3,
  swingMax: 8,
  swingPerMps: 1.4,
  lift: 0.045,
  smooth: 0.35, //      palm frame smoothing per step (surface changes)
  spreadMax: 55,
  tapEvery: [140, 320], // idle groping
  shrink: 48, //         dust: frames the body shrinks over
});

/** The AI's own numbers. */
export const CH_AI = Object.freeze({
  hoverMin: 2.8, //     without a token: skitter at this distance from the hero …
  hoverMax: 4.2,
  hoverFlip: [50, 130],
  faceDeg: 30,
  leashDist: 22,
  leashUnheard: 360,
  wallReach: 3.4, //    from a wall it leaps when the hero is within this (horizontal) distance
  wallDropAfter: 180, // in combat on a wall with the hero out of reach this long → it drops to the floor
  wallSearch: 20,
  wallCrawl: 0.35, //   idle crawl speed along a wall (m/s)
  throwOff: 0.7, //     a roll throws a clinging hand this far
  coldEvery: 30, //     the latch's cold in packets (+5/s → 2.5 per 30 f)
  tapCue: 3, //         a finger-tap sound at most every n frames
});

// ---------------------------------------------------------------------------------------------- small math (no alloc)
function qAxis(o, oi, ax, ay, az, ang) {
  const h = ang * 0.5;
  const s = Math.sin(h);
  o[oi] = ax * s;
  o[oi + 1] = ay * s;
  o[oi + 2] = az * s;
  o[oi + 3] = Math.cos(h);
}
function qMul(o, oi, a, ai, b, bi) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3];
  const bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by;
  o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** v' = q v q* into o[oi..]. */
function qRot(o, oi, q, qi, x, y, z) {
  const qx = q[qi], qy = q[qi + 1], qz = q[qi + 2], qw = q[qi + 3];
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  o[oi] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  o[oi + 1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  o[oi + 2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
}
/** Quaternion of the basis (X, Y, Z columns). */
function qBasis(o, oi, X, Y, Z) {
  const m00 = X[0], m01 = Y[0], m02 = Z[0], m10 = X[1], m11 = Y[1], m12 = Z[1], m20 = X[2], m21 = Y[2], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  o[oi] = x / l;
  o[oi + 1] = y / l;
  o[oi + 2] = z / l;
  o[oi + 3] = w / l;
}
function qSlerp(o, a, b, t) {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (c < 0) {
    c = -c;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let k0 = 1 - t;
  let k1 = t;
  if (c < 0.9995) {
    const th = Math.acos(c);
    const s = Math.sin(th);
    k0 = Math.sin((1 - t) * th) / s;
    k1 = Math.sin(t * th) / s;
  }
  o[0] = a[0] * k0 + bx * k1;
  o[1] = a[1] * k0 + by * k1;
  o[2] = a[2] * k0 + bz * k1;
  o[3] = a[3] * k0 + bw * k1;
  const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
  o[0] /= l;
  o[1] /= l;
  o[2] /= l;
  o[3] /= l;
}
/** Euler degrees (pitch about x, yaw about y, roll about z; applied yaw · pitch · roll) → quaternion. */
const QA = new Float64Array(4);
const QB = new Float64Array(4);
function qEuler(o, pitch, yaw, roll) {
  qAxis(QA, 0, 0, 1, 0, yaw * D2R);
  qAxis(QB, 0, 1, 0, 0, pitch * D2R);
  qMul(o, 0, QA, 0, QB, 0);
  qAxis(QB, 0, 0, 0, 1, roll * D2R);
  qMul(o, 0, o, 0, QB, 0);
}

// ---------------------------------------------------------------------------------------------- clips
const CURVE = { linear: (u) => u, smooth: (u) => u * u * (3 - 2 * u), easeIn: (u) => u * u, easeOut: (u) => 1 - (1 - u) * (1 - u) };
/** Samples a key track [[f, value | [values], curve]] at time t into out (array) or returns the scalar. */
function sampleTrack(track, t, out = null, n = 1) {
  if (!track || !track.length) return out;
  let i = 0;
  while (i < track.length - 1 && track[i + 1][0] <= t) i++;
  const k0 = track[i];
  const k1 = track[Math.min(i + 1, track.length - 1)];
  let u = 0;
  if (k1 !== k0 && k1[0] > k0[0] && t > k0[0]) {
    const c = k0[2] || 'smooth';
    u = c === 'hold' || c === 'snap' ? 0 : (CURVE[c] || CURVE.linear)(clamp((t - k0[0]) / (k1[0] - k0[0]), 0, 1));
  }
  if (t >= k1[0] && k1 !== k0) u = 1;
  if (!out) {
    const a = Array.isArray(k0[1]) ? k0[1][0] : k0[1];
    const b = Array.isArray(k1[1]) ? k1[1][0] : k1[1];
    return a + (b - a) * u;
  }
  for (let j = 0; j < n; j++) out[j] = k0[1][j] + (k1[1][j] - k0[1][j]) * u;
  return out;
}
/** Linear weight track [[f, w]]. */
function sampleW(track, t) {
  if (!track || !track.length) return 1;
  if (t <= track[0][0]) return track[0][1];
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    if (t <= b[0]) return b[0] > a[0] ? a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0])) : b[1];
  }
  return track[track.length - 1][1];
}

/** The clip store of a page (the JSON files, loaded once). */
function clipStore(ctx) {
  if (ctx.crawlhandClips) return ctx.crawlhandClips;
  const store = { map: new Map(), ready: null };
  const get = (url) => (ctx.assets && ctx.assets.json ? ctx.assets.json(url) : fetch(url).then((r) => r.json()));
  store.ready = Promise.all(CH_CLIPS.map((n) => get(`assets/anims/crawlhand/${n}.json`).then((j) => store.map.set(n, j)))).catch((err) => console.warn('crawlhand: clips not loaded', err));
  ctx.crawlhandClips = store;
  return store;
}

// ---------------------------------------------------------------------------------------------- the animator

/**
 * The crawling hand's animator (src/anim/anim.js `add({ animator })`). character = prepareCharacter(…) of
 * crawlhand.glb; actor = the actor transform. The AI drives it through `anim.ctl` (surface, overrides) and play().
 */
export function createAnimator(ctx, character, def, actor) {
  const meta = character.meta || {};
  const FM = meta.fingers || [];
  const store = ctx ? clipStore(ctx) : { map: new Map() };
  const PALM_Y = meta.palm ? meta.palm[1] : 0.17;
  // the fingers in the palm's frame (bind: palm centre at the origin)
  const F = FM.map((m) => {
    const base = [m.base[0], m.base[1] - PALM_Y, m.base[2]];
    const dir = m.dir;
    const beta = Math.atan2(dir[0], dir[2]);
    const len = m.lens[0] + m.lens[1] + m.lens[2];
    return { name: m.name, base, dir, beta, lens: m.lens, len, n: [dir[2], 0, -dir[0]] };
  });
  const NF = F.length;
  const S = {
    // the palm's world frame (sim time): P position, Q orientation (basis X thumb side, Y up, Z the fingers)
    P: new Float64Array(3),
    Q: new Float64Array([0, 0, 0, 1]),
    X: new Float64Array([1, 0, 0]),
    Y: new Float64Array([0, 1, 0]),
    Z: new Float64Array([0, 0, 1]),
    valid: false,
    // finger angles [spread, a1, c2, c3] (degrees) after blending; the tips' world positions
    ang: new Float64Array(NF * 4),
    tipW: new Float64Array(NF * 3),
    // the gait
    tips: F.map(() => ({ x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, ex: 0, ey: 0, ez: 0, t: 0, dur: 0, swing: false, planted: false })),
    phase: 0,
    plants: 0,
    lastTap: -99,
    // the base frame's smoothing
    QS: new Float64Array([0, 0, 0, 1]),
    PS: new Float64Array(3),
    smoothInit: false,
    // the playing clip
    clip: null,
    clipName: null,
    t: 0,
    speedMul: 1,
    hold: false,
    blendIn: 0,
    blendT: 0,
    // an overlay clip (idle tap)
    over: null,
    overT: 0,
    // freeze (hitstop) and shake
    frozen: 0,
    shakeCm: 0,
    shakeDir: [0, 0],
    shrink: 1,
    sink: 0,
    frame: 0,
    palmH: CH_ANIM.palmH,
  };
  const ctl = {
    // 'floor' | 'wall'; the wall's outward normal and the palm's height on it; heading on the wall (° from up)
    surface: 'floor',
    wallN: [0, 0, 1],
    wallH: 1.5,
    wallHeading: 0,
    // the surface frame blends over `blend` frames after a change (climbing, dropping, the leap from a wall)
    blend: 0,
    blendFrom: null,
    // an override of the base frame (the latch: the hero's heel) — { P: [x, y, z], fwd: [x, y, z], up: [x, y, z] }
    override: null,
    speed: 0,
    vx: 0,
    vz: 0,
    gaitOn: true,
  };
  const T3 = new Float64Array(3);
  const T3b = new Float64Array(3);
  const QT = new Float64Array(4);
  const QC = new Float64Array(4);
  const PALM6 = new Float64Array(6);
  const ANG4 = new Float64Array(4);
  const IK = new Float64Array(NF * 4);
  const RAY_O = { x: 0, y: 0, z: 0 };
  const RAY_D = { x: 0, y: 0, z: 0 };
  const phys = ctx?.phys || null;
  const bus = ctx?.bus || null;
  const BONES = character.bones;
  const handBone = BONES ? BONES.get('hand') : null;
  const fingerBones = F.map((m) => [1, 2, 3].map((k) => (BONES ? BONES.get(`${m.name}_${k}`) : null)));
  const boneQ = new Float64Array(NF * 3 * 4);
  const handLocalP = new Float64Array(3);
  const handLocalQ = new Float64Array([0, 0, 0, 1]);

  // ------------------------------------------------------------------ the surface frame
  /** The base frame of the palm on its surface (before the clip's offsets): into S.PS / S.QS (smoothed). */
  function baseFrame(body) {
    const o = ctl.override;
    let px, py, pz;
    const X = T3;
    let fx, fy, fz, ux, uy, uz;
    if (o) {
      px = o.P[0];
      py = o.P[1];
      pz = o.P[2];
      fx = o.fwd[0];
      fy = o.fwd[1];
      fz = o.fwd[2];
      ux = o.up[0];
      uy = o.up[1];
      uz = o.up[2];
    } else if (ctl.surface === 'wall') {
      const n = ctl.wallN;
      ux = n[0];
      uy = n[1];
      uz = n[2];
      // forward: world up turned by the heading about the wall normal
      const h = ctl.wallHeading * D2R;
      // tangent (horizontal along the wall): up × n
      const tx = -n[2];
      const tz = n[0];
      fx = tx * Math.sin(h);
      fy = Math.cos(h);
      fz = tz * Math.sin(h);
      // the body's centre is (radius + 1 cm) off the wall plane: the palm palmH off it
      const off = CH_ANIM.palmH - (body.radius ?? 0.15) - 0.01;
      px = body.x + n[0] * off;
      py = body.y + ctl.wallH;
      pz = body.z + n[2] * off;
    } else {
      ux = 0;
      uy = 1;
      uz = 0;
      fx = Math.sin(actor.yaw);
      fy = 0;
      fz = Math.cos(actor.yaw);
      px = body.x;
      py = body.y + S.palmH;
      pz = body.z;
    }
    // X = up × fwd
    X[0] = uy * fz - uz * fy;
    X[1] = uz * fx - ux * fz;
    X[2] = ux * fy - uy * fx;
    const xl = Math.hypot(X[0], X[1], X[2]) || 1;
    X[0] /= xl;
    X[1] /= xl;
    X[2] /= xl;
    // re-orthogonalise the forward: X × up… fwd = X × up? (Z = X × Y)
    const zx = X[1] * uz - X[2] * uy;
    const zy = X[2] * ux - X[0] * uz;
    const zz = X[0] * uy - X[1] * ux;
    qBasis(QT, 0, X, [ux, uy, uz], [zx, zy, zz]);
    if (!S.smoothInit) {
      S.QS.set(QT);
      S.PS[0] = px;
      S.PS[1] = py;
      S.PS[2] = pz;
      S.smoothInit = true;
      return;
    }
    if (ctl.blend > 0 && ctl.blendFrom) {
      // a surface change: from the stored frame to the new one over `blend` frames (with a small hop)
      const b = ctl.blendFrom;
      b.t++;
      const u = clamp(b.t / ctl.blend, 0, 1);
      const e = u * u * (3 - 2 * u);
      qSlerp(S.QS, b.Q, QT, e);
      S.PS[0] = b.P[0] + (px - b.P[0]) * e;
      S.PS[1] = b.P[1] + (py - b.P[1]) * e + (b.hop || 0) * 4 * u * (1 - u);
      S.PS[2] = b.P[2] + (pz - b.P[2]) * e;
      if (u >= 1) {
        ctl.blend = 0;
        ctl.blendFrom = null;
      }
      return;
    }
    const k = o ? 0.6 : CH_ANIM.smooth;
    qSlerp(S.QS, S.QS, QT, ctl.surface === 'floor' && !o ? 1 : k);
    S.PS[0] = px;
    S.PS[1] = py;
    S.PS[2] = pz;
  }

  /** Starts a blend of the base frame from where the palm is now (a surface change), with a hop of h m. */
  function blendFromHere(frames, hop = 0) {
    ctl.blendFrom = { P: Float64Array.from(S.PS), Q: Float64Array.from(S.QS), t: 0, hop };
    ctl.blend = frames;
  }

  // ------------------------------------------------------------------ finger IK
  /** Planar 3-link chain: the tip at (h forward, dn down) from the knuckle → [a1, c2, c3] (rad) into ANG4[1..3]. */
  function solveFinger(fi, h, dn) {
    const m = F[fi];
    const l1 = m.lens[0];
    const l2 = m.lens[1];
    const l3 = m.lens[2];
    const L = Math.hypot(h, dn);
    const th = Math.atan2(dn, h);
    const chord = (c2) => {
      const c3 = 0.75 * c2;
      const x = l1 + l2 * Math.cos(c2) + l3 * Math.cos(c2 + c3);
      const y = l2 * Math.sin(c2) + l3 * Math.sin(c2 + c3);
      return [Math.hypot(x, y), Math.atan2(y, x)];
    };
    let lo = 0;
    let hi = 2.2;
    let c2 = 0;
    if (L >= l1 + l2 + l3 - 1e-4) c2 = 0;
    else {
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) * 0.5;
        if (chord(mid)[0] > L) lo = mid;
        else hi = mid;
      }
      c2 = (lo + hi) * 0.5;
    }
    const phi = chord(c2)[1];
    ANG4[1] = th - phi;
    ANG4[2] = c2;
    ANG4[3] = 0.75 * c2;
  }

  /** The fingertip of finger fi with angles a[4] (deg) in the palm's frame → out[3]. */
  function tipLocal(fi, a, ai, out) {
    const m = F[fi];
    const a1 = a[ai + 1] * D2R;
    const a2 = a1 + a[ai + 2] * D2R;
    const a3 = a2 + a[ai + 3] * D2R;
    const h = m.lens[0] * Math.cos(a1) + m.lens[1] * Math.cos(a2) + m.lens[2] * Math.cos(a3);
    const dn = m.lens[0] * Math.sin(a1) + m.lens[1] * Math.sin(a2) + m.lens[2] * Math.sin(a3);
    const yaw = m.beta + a[ai] * D2R;
    out[0] = m.base[0] + Math.sin(yaw) * h;
    out[1] = m.base[1] - dn;
    out[2] = m.base[2] + Math.cos(yaw) * h;
    return out;
  }

  /** World ← palm-local point (with the final palm frame S.P / S.Q). */
  function toWorld(lx, ly, lz, out) {
    qRot(out, 0, S.Q, 0, lx, ly, lz);
    out[0] += S.P[0];
    out[1] += S.P[1];
    out[2] += S.P[2];
    return out;
  }
  /** Palm-local ← world point. */
  const QI = new Float64Array(4);
  function toLocal(x, y, z, out) {
    QI[0] = -S.Q[0];
    QI[1] = -S.Q[1];
    QI[2] = -S.Q[2];
    QI[3] = S.Q[3];
    qRot(out, 0, QI, 0, x - S.P[0], y - S.P[1], z - S.P[2]);
    return out;
  }

  /** The surface point under a desired tip (a ray along −up from 0.25 m above it), into tip end (ex, ey, ez). */
  function project(tp, x, y, z) {
    const ux = S.Y[0];
    const uy = S.Y[1];
    const uz = S.Y[2];
    tp.ex = x;
    tp.ey = y;
    tp.ez = z;
    if (!phys || ctl.override) return;
    if (ctl.surface === 'floor' && !ctl.blend) {
      const g = phys.groundHeight ? phys.groundHeight(x, y + 0.4, z) : NaN;
      if (Number.isFinite(g) && Math.abs(g - (S.PS[1] - CH_ANIM.palmH)) < 0.3) tp.ey = g + 0.006;
      return;
    }
    RAY_O.x = x + ux * 0.25;
    RAY_O.y = y + uy * 0.25;
    RAY_O.z = z + uz * 0.25;
    RAY_D.x = -ux;
    RAY_D.y = -uy;
    RAY_D.z = -uz;
    const hit = phys.raycast(RAY_O, RAY_D, 0.55);
    if (hit && hit.hit) {
      tp.ex = hit.x + ux * 0.006;
      tp.ey = hit.y + uy * 0.006;
      tp.ez = hit.z + uz * 0.006;
    }
  }

  /** The gait: plants, swings and the IK angles of every finger (into IK). */
  function gait(body, w) {
    const sp = Math.hypot(ctl.vx, ctl.vz);
    const vhx = sp > 0.05 ? ctl.vx / sp : 0;
    const vhz = sp > 0.05 ? ctl.vz / sp : 0;
    // the planted window along the motion: land `ahead` past the rest point, lift `back` behind it
    const back = CH_ANIM.backMin + CH_ANIM.backPerMps * sp;
    const ahead = Math.min(CH_ANIM.aheadMax, CH_ANIM.aheadPerMps * sp);
    const dur = Math.round(clamp(CH_ANIM.swingMax - sp * CH_ANIM.swingPerMps, CH_ANIM.swingMin, CH_ANIM.swingMax));
    const palmH = S.palmH;
    // pass 1: every finger's rest point (palm-local y = −palmH: on the surface), landing point and need to step
    let swingA = false;
    let swingB = false;
    let dueA = false;
    let dueB = false;
    const lead = dur / 60;
    for (let i = 0; i < NF; i++) {
      const m = F[i];
      const tp = S.tips[i];
      if (tp.swing) (i === 1 || i === 3 ? (swingB = true) : (swingA = true));
      const r = CH_ANIM.restReach * m.len;
      const lx = m.base[0] + Math.sin(m.beta + (i === 0 ? 0.25 : 0)) * r;
      const lz = m.base[2] + Math.cos(m.beta) * r;
      toWorld(lx, -palmH, lz, T3b);
      // the landing point: where the rest point will be when the swing ends, + the margin ahead
      tp.dx = T3b[0] + ctl.vx * lead + vhx * ahead;
      tp.dy = T3b[1];
      tp.dz = T3b[2] + ctl.vz * lead + vhz * ahead;
      if (!tp.planted) {
        project(tp, tp.dx, tp.dy, tp.dz);
        tp.x = tp.ex;
        tp.y = tp.ey;
        tp.z = tp.ez;
        tp.planted = true;
      }
      tp.due = false;
      if (!tp.swing && w > 0.01) {
        const off = Math.hypot(tp.x - T3b[0], tp.y - T3b[1], tp.z - T3b[2]);
        const along = (tp.x - T3b[0]) * vhx + (tp.z - T3b[2]) * vhz;
        tp.due = sp >= 0.05 ? along < -back || off > CH_ANIM.window || !!tp.strain : off > 0.035 && (S.frame + i * 7) % 23 === 0;
        if (tp.due) (i === 1 || i === 3 ? (dueB = true) : (dueA = true));
      }
    }
    // the two groups (thumb · middle · little / index · ring) step in turn, each as one: when neither swings, the
    // group that waits (the other one stepped last) lifts every finger it has — a tripod gait that never starves
    if (!swingA && !swingB && (dueA || dueB)) {
      const g = dueA && dueB ? (S.lastGroup === 'A' ? 'B' : 'A') : dueA ? 'A' : 'B';
      S.lastGroup = g;
      for (let i = 0; i < NF; i++) {
        const tp = S.tips[i];
        if ((i === 1 || i === 3 ? 'B' : 'A') !== g || tp.swing) continue;
        if (sp < 0.05 && !tp.due) continue; // standing: only the fingers that need it settle
        tp.swing = true;
        tp.t = 0;
        tp.dur = dur;
        tp.sx = tp.x;
        tp.sy = tp.y;
        tp.sz = tp.z;
        project(tp, tp.dx, tp.dy, tp.dz);
      }
    }
    // pass 2: the swings and the IK
    for (let i = 0; i < NF; i++) {
      const m = F[i];
      const tp = S.tips[i];
      let x = tp.x;
      let y = tp.y;
      let z = tp.z;
      if (tp.swing) {
        if (S.frozen <= 0) tp.t++;
        const u = clamp(tp.t / tp.dur, 0, 1);
        const e = u * u * (3 - 2 * u);
        const lift = CH_ANIM.lift * (0.6 + 0.4 * Math.min(1, sp / 3)) * Math.sin(Math.PI * u);
        x = tp.sx + (tp.ex - tp.sx) * e + S.Y[0] * lift;
        y = tp.sy + (tp.ey - tp.sy) * e + S.Y[1] * lift;
        z = tp.sz + (tp.ez - tp.sz) * e + S.Y[2] * lift;
        if (u >= 1) {
          tp.swing = false;
          tp.x = tp.ex;
          tp.y = tp.ey;
          tp.z = tp.ez;
          S.plants++;
          if (bus && S.frame - S.lastTap >= CH_AI.tapCue && w > 0.5) {
            S.lastTap = S.frame;
            anim.onPlant?.(i, tp.x, tp.y, tp.z);
          }
        }
      }
      // IK in the palm's frame
      toLocal(x, y, z, T3);
      const vx = T3[0] - m.base[0];
      const vy = T3[1] - m.base[1];
      const vz = T3[2] - m.base[2];
      let spread = Math.atan2(vx, vz) - m.beta;
      spread = clamp(wrapAngle(spread), -CH_ANIM.spreadMax * D2R, CH_ANIM.spreadMax * D2R);
      solveFinger(i, Math.hypot(vx, vz), -vy);
      // a planted tip the chain can barely reach is due for a step (the window's far end)
      tp.strain = !tp.swing && Math.hypot(vx, vy, vz) > m.len * 0.985;
      IK[i * 4] = spread / D2R;
      IK[i * 4 + 1] = ANG4[1] / D2R;
      IK[i * 4 + 2] = ANG4[2] / D2R;
      IK[i * 4 + 3] = ANG4[3] / D2R;
    }
  }

  /** After a full-weight clip: re-plant every tip where the clip left it (the gait picks up from there). */
  function replant() {
    for (let i = 0; i < NF; i++) {
      const tp = S.tips[i];
      tipLocal(i, S.ang, i * 4, T3);
      toWorld(T3[0], T3[1], T3[2], T3b);
      tp.sx = T3b[0];
      tp.sy = T3b[1];
      tp.sz = T3b[2];
      tp.x = tp.sx;
      tp.y = tp.sy;
      tp.z = tp.sz;
      tp.swing = true;
      tp.t = 0;
      tp.dur = 6 + i;
      tp.ex = tp.x;
      tp.ey = tp.y;
      tp.ez = tp.z;
      tp.planted = false;
    }
  }

  const anim = {
    kind: 'crawlhand',
    rig: 'crawlhand16',
    deferIK: true,
    // the anim world defers the pose of animators with a foot IK to after the physics (deferIK = !!footIK): ours
    footIK: Object.freeze({ custom: 'finger IK' }),
    lib: null,
    S,
    ctl,
    F,
    shakeOffset: [0, 0],
    frozen: 0,
    state: { kind: 'loco', name: null, t: 0, frames: 0 },
    onPlant: null,
    onEvent: null,
    get ready() {
      return store.map.size === CH_CLIPS.length;
    },
    has: (name) => store.map.has(name),
    clipJson: (name) => store.map.get(name) || null,
    /** Plays a crawlhand clip (an unknown / humanoid name is ignored: the default actor code may call these). */
    play(name, o = {}) {
      const j = store.map.get(name);
      if (!j) return false;
      if (S.clip && S.clip.ik && sampleW(S.clip.ik, S.t) > 0.99 && !S.clip.mask) replant();
      S.clip = j;
      S.clipName = name;
      S.t = o.from || 0;
      S.hold = false;
      S.blendIn = o.blend ?? (j.events?.find((e) => e.type === 'blendIn')?.frames || 3);
      S.blendT = 0;
      anim.state.kind = 'clip';
      anim.state.name = name;
      anim.state.t = S.t;
      anim.state.frames = j.frames;
      return true;
    },
    /** Back to the plain gait (fading the clip out over its own weight track's end, or `frames`). */
    stop(frames = 6) {
      if (!S.clip) return;
      S.fadeOut = frames;
      S.fadeT = 0;
    },
    overlay(name) {
      const j = store.map.get(name);
      if (!j || S.over) return false;
      S.over = j;
      S.overT = 0;
      return true;
    },
    playUpper() {},
    playAdditive() {},
    toLocomotion() {
      if (S.clip && !S.clip.loop) anim.stop(6);
    },
    locomotion(speed) {
      ctl.speed = speed;
    },
    freeze(frames, o = {}) {
      S.frozen = Math.max(S.frozen, frames);
      anim.frozen = S.frozen;
      S.shakeCm = o.shakeCm || 0;
      if (o.shakeDir) {
        S.shakeDir[0] = o.shakeDir[0];
        S.shakeDir[1] = o.shakeDir[1];
      }
    },
    /** A surface change blend from where the palm is (frames, hop m). */
    blendFromHere,
    /** Holds the clip's time (the AI's coil hold). */
    holdClip(on) {
      S.hold = on;
    },
    /** STEP_ORDER.anim: the clock (the pose waits for the capsule: finishIK). */
    step() {
      S.frame++;
      if (S.frozen > 0) {
        S.frozen--;
        anim.frozen = S.frozen;
        const k = S.frozen > 0 ? ((S.frozen & 1) ? 1 : -1) * (S.shakeCm / 100) : 0;
        anim.shakeOffset[0] = S.shakeDir[0] * k;
        anim.shakeOffset[1] = S.shakeDir[1] * k;
        return;
      }
      anim.shakeOffset[0] = 0;
      anim.shakeOffset[1] = 0;
      if (S.clip && !S.hold) {
        S.t += S.speedMul;
        if (S.blendT < S.blendIn) S.blendT++;
        if (S.fadeOut) {
          S.fadeT++;
          if (S.fadeT >= S.fadeOut) {
            if (sampleW(S.clip.ik, S.t) > 0.99 && !S.clip.mask) replant();
            S.clip = null;
            S.clipName = null;
            S.fadeOut = 0;
            anim.state.kind = 'loco';
            anim.state.name = null;
          }
        } else if (S.t >= S.clip.frames) {
          if (S.clip.loop) S.t -= S.clip.frames;
          else {
            S.t = S.clip.frames;
            // a one-shot clip ends: its weight track already faded to the gait (or it holds its last pose)
            if (sampleW(S.clip.ik, S.t) < 0.01) {
              S.clip = null;
              S.clipName = null;
              anim.state.kind = 'loco';
              anim.state.name = null;
            }
          }
        }
        if (S.clip) anim.state.t = S.t;
      }
      if (S.over) {
        S.overT++;
        if (S.overT >= S.over.frames) S.over = null;
      }
    },
    /** After the physics: the palm's frame on the moved capsule, the gait, the finger angles. */
    finishIK() {
      const body = actorBody();
      if (!body) return;
      // the palm rides lower at a run
      const want = CH_ANIM.palmH + (CH_ANIM.palmRun - CH_ANIM.palmH) * clamp(Math.hypot(ctl.vx, ctl.vz) / 3.8, 0, 1);
      S.palmH += (want - S.palmH) * 0.12;
      baseFrame(body);
      // the clip's weight and the palm's offsets
      const c = S.clip;
      let w = 0;
      PALM6.fill(0);
      let hop = 0;
      if (c) {
        w = sampleW(c.ik, S.t) * Math.min(1, S.blendIn ? S.blendT / S.blendIn : 1);
        if (S.fadeOut) w *= 1 - S.fadeT / S.fadeOut;
        sampleTrack(c.palm, S.t, PALM6, 6);
        hop = c.hop && c.hop.length ? sampleTrack(c.hop, S.t) : 0;
      }
      // the final palm frame: base · offset (in the base frame) · the clip's rotation; the hop along the base's up
      qRot(T3, 0, S.QS, 0, PALM6[0] * w, PALM6[1] * w + hop, PALM6[2] * w);
      S.P[0] = S.PS[0] + T3[0];
      S.P[1] = S.PS[1] + T3[1] + (ctl.surface === 'floor' && !ctl.override && !c ? CH_ANIM.bob * Math.sin(S.plants * 1.7 + S.frame * 0.05) * Math.min(1, ctl.speed / 2) : 0) - S.sink;
      S.P[2] = S.PS[2] + T3[2];
      qEuler(QC, PALM6[3] * w, PALM6[4] * w, PALM6[5] * w);
      qMul(S.Q, 0, S.QS, 0, QC, 0);
      qRot(S.X, 0, S.Q, 0, 1, 0, 0);
      qRot(S.Y, 0, S.Q, 0, 0, 1, 0);
      qRot(S.Z, 0, S.Q, 0, 0, 0, 1);
      S.valid = true;
      // the gait's IK (also under a masked / partial clip: the unmasked fingers keep walking)
      const gw = c ? (c.mask ? 1 : 1 - w) : 1;
      const needGait = ctl.gaitOn && gw > 0.001;
      if (needGait) gait(body, gw);
      for (let i = 0; i < NF; i++) {
        const name = F[i].name;
        const mk = c ? (c.mask ? c.mask[name] ?? 0 : 1) : 0;
        const wi = c ? (c.mask ? sampleW(c.ik, S.t) * mk * Math.min(1, S.blendIn ? S.blendT / S.blendIn : 1) : w) : 0;
        const tr = c && c.fingers[name] && c.fingers[name].length ? sampleTrack(c.fingers[name], S.t, ANG4, 4) : null;
        for (let k = 0; k < 4; k++) {
          const g = needGait ? IK[i * 4 + k] : S.ang[i * 4 + k];
          S.ang[i * 4 + k] = tr ? g + (ANG4[k] - g) * wi : g;
        }
        // the idle tap overlay (a masked finger)
        const ov = S.over;
        if (ov && ov.mask && ov.mask[name]) {
          const wo = sampleW(ov.ik, S.overT);
          sampleTrack(ov.fingers[name], S.overT, ANG4, 4);
          for (let k = 0; k < 4; k++) S.ang[i * 4 + k] += (ANG4[k] - S.ang[i * 4 + k]) * wo;
        }
        tipLocal(i, S.ang, i * 4, T3);
        toWorld(T3[0], T3[1], T3[2], T3b);
        S.tipW[i * 3] = T3b[0];
        S.tipW[i * 3 + 1] = T3b[1];
        S.tipW[i * 3 + 2] = T3b[2];
      }
      // clip events (sounds) on the step they pass
      if (c && c.events && anim.onEvent && S.frozen <= 0) {
        for (const e of c.events) if (e.type === 'sfx' && e.f === Math.floor(S.t) && S.lastEvT !== S.t) anim.onEvent(e);
        S.lastEvT = S.t;
      }
      computeBones(body);
    },
    apply(bones) {
      if (!handBone || !S.valid) return;
      handBone.position.set(handLocalP[0], handLocalP[1], handLocalP[2]);
      handBone.quaternion.set(handLocalQ[0], handLocalQ[1], handLocalQ[2], handLocalQ[3]);
      handBone.scale.setScalar(S.shrink);
      for (let i = 0; i < NF; i++) {
        for (let k = 0; k < 3; k++) {
          const b = fingerBones[i][k];
          if (!b) continue;
          const o = (i * 3 + k) * 4;
          b.quaternion.set(boneQ[o], boneQ[o + 1], boneQ[o + 2], boneQ[o + 3]);
        }
      }
      void bones;
    },
    /** The world position of finger i's tip (sim time). */
    tip(i, out) {
      out.x = S.tipW[i * 3];
      out.y = S.tipW[i * 3 + 1];
      out.z = S.tipW[i * 3 + 2];
      return out;
    },
    /** A palm-local point → world (sim time). */
    palmPoint(lx, ly, lz, out) {
      toWorld(lx, ly, lz, T3);
      out.x = T3[0];
      out.y = T3[1];
      out.z = T3[2];
      return out;
    },
    replant,
    /** A teleport: the palm frame and every planted tip start over at the new spot. */
    reset() {
      S.smoothInit = false;
      ctl.blend = 0;
      ctl.blendFrom = null;
      for (const tp of S.tips) {
        tp.planted = false;
        tp.swing = false;
      }
    },
  };

  let bodyRef = null;
  function actorBody() {
    if (bodyRef) return bodyRef;
    // the actor's physics body: the AI hands it over (createAI); before that, the actor transform
    return actor ? { x: actor.x, y: actor.y, z: actor.z } : null;
  }
  anim.setBody = (b) => {
    bodyRef = b;
  };

  /** The bones: the palm's frame in the actor root's space, the finger rotations from the angles. */
  function computeBones(body) {
    // root: the body's position, yaw about +y (the actor's render transform)
    const yaw = actor ? actor.yaw : 0;
    qAxis(QT, 0, 0, 1, 0, -yaw);
    qRot(handLocalP, 0, QT, 0, S.P[0] - body.x, S.P[1] - body.y, S.P[2] - body.z);
    handLocalP[1] -= 0; // the hand bone's bind position is the palm (its parent is the root at the feet point)
    qMul(handLocalQ, 0, QT, 0, S.Q, 0);
    for (let i = 0; i < NF; i++) {
      const m = F[i];
      const a = S.ang;
      const o = i * 12;
      // knuckle: yaw (spread) about the palm's up · bend about the finger's lateral axis
      qAxis(QA, 0, 0, 1, 0, a[i * 4] * D2R);
      qAxis(QB, 0, m.n[0], m.n[1], m.n[2], a[i * 4 + 1] * D2R);
      qMul(boneQ, o, QA, 0, QB, 0);
      qAxis(boneQ, o + 4, m.n[0], m.n[1], m.n[2], a[i * 4 + 2] * D2R);
      qAxis(boneQ, o + 8, m.n[0], m.n[1], m.n[2], a[i * 4 + 3] * D2R);
    }
  }
  return anim;
}

// ---------------------------------------------------------------------------------------------- the AI

/** Slows by hero (module-wide: several hands, one hero): fighter → { until, factor, frame }. */
const SLOW = new WeakMap();

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim && enemy.anim.kind === 'crawlhand' ? enemy.anim : null;
  const rng = () => enemy.rng || env.rng;
  const roll = () => {
    const r = rng();
    return r ? r.next() : 0.5;
  };
  const atk = def.attacks;
  const S = {
    move: null,
    forced: null,
    flipped: 0, //       frames left on its back
    flips: 0,
    latch: null, //      { hero, from, coldAt, base }
    latches: 0,
    throws: 0,
    theft: null, //      { item, goal }
    thefts: 0,
    drops: 0,
    surf: 'floor',
    wallTime: 0,
    wallDir: 1,
    wallFlipAt: 0,
    wallLeaps: 0,
    hoverDir: 1,
    hoverFlipAt: 0,
    deadAt: -1,
    writhe: 0, //        writhe frames (rolled at death)
    writheEnd: -1,
    crumbleAt: -1,
    grabbed: false,
    writheGrabs: 0,
    crit: null,
    cueCount: 0,
    lastCue: null,
    hits: 0,
    slowsApplied: 0,
    tapAt: 0,
    heard: false,
    lastHeard: -1,
    launched: false,
    rings: null,
  };

  // -------------------------------------------------------------- the body, the hurtbox, the lock point
  if (anim && enemy.body) anim.setBody(enemy.body);
  if (enemy.body) {
    enemy.body.mass = 6;
    enemy.body.separation = false; // small: no soft separation steering (the actor push still applies)
  }
  const HB = def.hurtbox[0];
  const hb = createCustomHurtbox(def.hurtbox);
  const fromT0 = hb.fromTransform;
  const FWD = Math.abs(HB.a[2]); //  the fingertips ahead of the palm
  const BACK = Math.abs(HB.b[2]); // the arm's end behind it
  hb.fromTransform = (x, y, z, yaw) => {
    if (!anim || !anim.S.valid) return fromT0(x, y, z, yaw);
    const P = anim.S.P;
    const Z = anim.S.Z;
    const Y = anim.S.Y;
    const c = hb.caps;
    c[0] = P[0] + Z[0] * FWD - Y[0] * 0.02;
    c[1] = P[1] + Z[1] * FWD - Y[1] * 0.02;
    c[2] = P[2] + Z[2] * FWD - Y[2] * 0.02;
    c[3] = P[0] - Z[0] * BACK - Y[0] * 0.05;
    c[4] = P[1] - Z[1] * BACK - Y[1] * 0.05;
    c[5] = P[2] - Z[2] * BACK - Y[2] * 0.05;
    c[6] = HB.r;
    hb.updateBound();
    return hb;
  };
  f.hurtbox = hb;
  f.updateHurtbox = () => hb.fromTransform(f.actor.x, f.actor.y, f.actor.z, f.actor.yaw + Math.PI);
  // the lock-on point: the capsule's centre (TERV 4.8: low and ceiling targets)
  enemy.actor.lockPoint = (out) => {
    const c = hb.caps;
    out.x = (c[0] + c[3]) * 0.5;
    out.y = (c[1] + c[4]) * 0.5;
    out.z = (c[2] + c[5]) * 0.5;
    return out;
  };

  // the hitbox of the leaps: the palm → the fingertips (the procedural arcs for the sweep)
  const GEOM = { reach: 1, blade: 0.45, pivotY: 0.18, pivotSide: 0 };
  f.bladeSource = (fi, a, tau, outB, outT) => {
    const row = a.row;
    if (anim && anim.S.valid && (a.name === 'leap' || a.name === 'throat')) {
      const P = anim.S.P;
      const Z = anim.S.Z;
      outB.x = P[0] - Z[0] * 0.02;
      outB.y = P[1] - Z[1] * 0.02;
      outB.z = P[2] - Z[2] * 0.02;
      outT.x = P[0] + Z[0] * (row.blade ?? 0.3);
      outT.y = P[1] + Z[1] * (row.blade ?? 0.3);
      outT.z = P[2] + Z[2] * (row.blade ?? 0.3);
      return;
    }
    GEOM.reach = row.reach ?? 1;
    GEOM.blade = row.blade ?? 0.45;
    GEOM.pivotY = row.pivotY ?? 0.18;
    bladeWorld(fi.actor, row.arc, GEOM, tau, a.A, outB, outT);
  };

  // -------------------------------------------------------------- cues
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  const sound = createSound(ctx, def);
  function cue(name, frame, value = 0, x = f.actor.x, y = f.actor.y + 0.15, z = f.actor.z) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = y;
    CUE.z = z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('crawlhand:cue', CUE);
    sound.play(name, x, y, z, value);
  }
  if (anim) {
    anim.onPlant = (i, x, y, z) => cue('tap', env.frame ?? 0, i, x, y, z);
    anim.onEvent = (e) => cue(e.id, env.frame ?? 0);
  }
  const rings = createRings(enemy, def);
  S.rings = rings.state;
  installLoot(ctx);

  // -------------------------------------------------------------- the brain
  const brain = createBrain(enemy, env, {
    decide,
    kind: 'melee',
    // struck: it knows where the blow came from (the leash's "unheard" clock restarts)
    onHit: () => {
      S.lastHeard = env.frame ?? 0;
    },
  });
  brain.ch = S;
  brain.passive = false;
  brain.stand = false;
  brain.latchAlways = null; // QA: true → every landed leap clings, false → never
  brain.writheFrames = null; // QA: a fixed writhe length

  /** Starts a move in the next free step (QA). */
  brain.force = (name) => {
    S.forced = name;
  };

  /** Clings to the nearest wall (mode 'wall'): rays from the palm in 32 directions up to `range` m. */
  brain.attachWall = (range = CH_AI.wallSearch, height = def.wall.attach) => {
    const phys = env.phys;
    if (!phys || !enemy.body) return false;
    const b = enemy.body;
    const O = { x: b.x, y: b.y + 0.5, z: b.z };
    const Dd = { x: 0, y: 0, z: 0 };
    let best = null;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      Dd.x = Math.sin(a);
      Dd.z = Math.cos(a);
      const h = phys.raycast(O, Dd, range);
      if (h && h.hit && Math.abs(h.ny ?? 0) < 0.3 && (!best || h.dist < best.dist)) best = { dist: h.dist, x: h.x, z: h.z, nx: h.nx, nz: h.nz };
    }
    if (!best) return false;
    const nl = Math.hypot(best.nx, best.nz) || 1;
    const nx = best.nx / nl;
    const nz = best.nz / nl;
    enemy.teleport(best.x + nx * (b.radius + 0.01), best.z + nz * (b.radius + 0.01), Math.atan2(-nx, -nz));
    setWall(nx, nz, Math.min(height, def.wall.maxTip - 0.26), 0, 0);
    return true;
  };

  function setWall(nx, nz, h, heading, blend = 20) {
    S.surf = 'wall';
    if (!anim) return;
    if (blend) anim.blendFromHere(blend, 0.1);
    anim.ctl.surface = 'wall';
    anim.ctl.wallN = [nx, 0, nz];
    anim.ctl.wallH = h;
    anim.ctl.wallHeading = heading;
  }
  function setFloor(blend = 16, hop = 0.15) {
    S.surf = 'floor';
    if (!anim) return;
    if (blend && anim.ctl.surface !== 'floor') anim.blendFromHere(blend, hop);
    anim.ctl.surface = 'floor';
  }
  brain.setFloor = setFloor;

  if (enemy.opts?.mode === 'wall') {
    // the sandbox: cling to the nearest wall (after the first step: the colliders exist by then)
    S.wantWall = true;
  }

  // -------------------------------------------------------------- reactions
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    switch (act.kind) {
      case 'attack': {
        S.move = act.name;
        S.launched = false;
        anim?.play(ROW_CLIP[act.name] || 'ch_leap', { blend: 3 });
        return;
      }
      case 'flinch':
      case 'parried': {
        // TERV 4.6 / 6.4: a flinch or a parried leap turns it on its back for 40 f — stompable
        act.endT = def.flip.frames;
        act.R = def.flip.frames;
        act.name = 'flipped';
        flip(env.frame ?? 0);
        return;
      }
      case 'broken': {
        act.endT = Math.max(def.flip.frames, act.endT);
        flip(env.frame ?? 0);
        return;
      }
      case 'critted': {
        let name = null;
        for (const h of env.heroes()) if (h.act.kind === 'crit' && h.act.target === f) name = h.act.name;
        S.crit = name;
        S.stompBy = null;
        for (const h of env.heroes()) if (h.act.kind === 'crit' && h.act.target === f) S.stompBy = name === 'stomp' ? h : null;
        anim?.play('ch_crushed', { blend: 2 });
        if (name === 'stomp') cue('crush', env.frame ?? 0);
        return;
      }
      case 'dead': {
        onAction0(fi, act);
        die(env.frame ?? 0);
        return;
      }
      case 'idle': {
        if (S.flipped > 0 || f.flipped) unflip(env.frame ?? 0);
        S.move = null;
        if (anim && anim.S.clip && !anim.S.clip.loop) anim.stop(6);
        if (S.theft && anim) anim.play('ch_drag', { blend: 8 });
        return;
      }
      default:
        break;
    }
  };

  function flip(frame) {
    if (S.latch) endLatch(frame, false);
    if (S.theft) dropLoot(frame);
    if (S.surf === 'wall') setFloor(10, 0.1);
    f.flipped = true;
    S.flipped = def.flip.frames;
    S.flips++;
    anim?.play('ch_flipped', { blend: 5 });
    cue('flip', frame);
  }
  function unflip(frame) {
    f.flipped = false;
    S.flipped = 0;
    if (anim && anim.S.clipName === 'ch_flipped') anim.stop(8);
    void frame;
  }

  // hits: this one struck (wake, drop the loot); its own leap landing (the statuses, the latch)
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed) return;
      if (e.victim === f) {
        S.hits++;
        if (S.theft) dropLoot(e.frame);
        return;
      }
      if (e.attacker !== f || e.victim.team !== 'player') return;
      const row = e.row || atk[e.rowName];
      if (!row) return;
      const v = e.victim;
      if (row.cold) bus.emit('combat:status', { frame: e.frame, id: v.id, player: v.player, kind: 'cold', amount: row.cold, source: enemy.id });
      if (row.slow) slowHero(v, row.slow, e.frame);
      if (row.latch && v.alive) {
        const p = brain.latchAlways === true ? 1 : brain.latchAlways === false ? 0 : row.latch;
        if (roll() < p) S.pendingLatch = v;
      }
    });
  }

  function slowHero(v, sl, frame) {
    const cur = SLOW.get(v);
    const until = frame + sl.frames;
    if (!cur || cur.until < until || cur.factor > sl.factor) SLOW.set(v, { until: Math.max(until, cur?.until ?? 0), factor: Math.min(sl.factor, cur && cur.until > frame ? cur.factor : 1), frame: -1 });
    S.slowsApplied++;
    bus?.emit('combat:status', { frame, id: v.id, player: v.player, kind: 'slow', amount: sl.factor, frames: sl.frames, source: enemy.id });
  }

  // -------------------------------------------------------------- the latch (#2)
  function startLatch(hero, frame) {
    S.latch = { hero, from: frame, coldAt: frame + CH_AI.coldEvery, base: hero.stamina ? hero.stamina.base : 1 };
    if (hero.stamina) hero.stamina.base = S.latch.base * def.latch.regen;
    S.latches++;
    if (enemy.body) enemy.body.passable = true;
    anim?.play('ch_latch', { blend: 4 });
    cue('grab', frame);
    bus?.emit('combat:status', { frame, id: hero.id, player: hero.player, kind: 'latch', amount: 1, source: enemy.id });
  }
  function endLatch(frame, thrown) {
    const L = S.latch;
    if (!L) return;
    if (L.hero.stamina) L.hero.stamina.base = L.base;
    S.latch = null;
    if (anim) {
      anim.ctl.override = null;
      anim.blendFromHere(12, 0.25);
      if (anim.S.clipName === 'ch_latch') anim.stop(8);
    }
    bus?.emit('combat:status', { frame, id: L.hero.id, player: L.hero.player, kind: 'latch', amount: 0, source: enemy.id });
    if (thrown) {
      S.throws++;
      // thrown off sideways onto its back
      const h = L.hero.actor;
      const side = roll() < 0.5 ? -1 : 1;
      const yx = Math.cos(h.yaw) * side;
      const yz = -Math.sin(h.yaw) * side;
      enemy.teleport(f.actor.x + yx * CH_AI.throwOff, f.actor.z + yz * CH_AI.throwOff, f.actor.yaw);
      if (anim) anim.blendFromHere(10, 0.3);
      if (isFree(f)) startEnemyReaction(f, 'flinch', frame, def.flip.frames, 'flipped');
      cue('thrown', frame);
    }
    if (enemy.body) enemy.body.passable = true;
  }
  const HP = { x: 0, y: 0, z: 0 };
  /** The latch each step after the physics (from the anim post hook): the palm rides the hero's heel. */
  function latchPose() {
    const L = S.latch;
    if (!L || !anim) return;
    const h = L.hero.actor;
    const fx = Math.sin(h.yaw);
    const fz = Math.cos(h.yaw);
    const back = (L.hero.radius ?? 0.35) + 0.12;
    HP.x = h.x - fx * back;
    HP.z = h.z - fz * back;
    HP.y = h.y;
    const b = enemy.body;
    if (b) {
      b.x = HP.x;
      b.z = HP.z;
      b.y = HP.y;
      f.actor.x = HP.x;
      f.actor.z = HP.z;
      f.actor.y = HP.y;
      f.actor.yaw = h.yaw;
    }
    const o = anim.ctl.override || (anim.ctl.override = { P: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] });
    o.P[0] = h.x - fx * (back - 0.06);
    o.P[1] = h.y + 0.13;
    o.P[2] = h.z - fz * (back - 0.06);
    o.fwd[0] = fx;
    o.fwd[1] = 0;
    o.fwd[2] = fz;
  }

  /** The stomp's victim slides under the hero's right heel by the contact frame (the crit range is up to 1.2 m). */
  function stompSlide() {
    const h = S.stompBy;
    const a = h.act;
    const b = enemy.body;
    if (!b || a.kind !== 'crit' || a.t > a.S) {
      if (a.kind !== 'crit') S.stompBy = null;
      return;
    }
    const ha = h.actor;
    const fx = Math.sin(ha.yaw);
    const fz = Math.cos(ha.yaw);
    // the heel lands 0.42 m ahead and 0.1 m to the right (−x of the hero); the palm under it
    const tx = ha.x + fx * 0.42 - Math.cos(ha.yaw) * 0.1;
    const tz = ha.z + fz * 0.42 + Math.sin(ha.yaw) * 0.1;
    const k = 1 / Math.max(1, a.S - a.t + 1);
    b.x += (tx - b.x) * k;
    b.z += (tz - b.z) * k;
    f.actor.x = b.x;
    f.actor.z = b.z;
  }

  // -------------------------------------------------------------- theft (#5)
  function nearestItem() {
    const items = ctx?.groundItems;
    if (!items || !items.length) return null;
    let best = null;
    let bd = def.theft.notice;
    for (const it of items) {
      if (it.carriedBy && it.carriedBy !== enemy.id) continue;
      const d = Math.hypot(it.x - f.actor.x, it.z - f.actor.z);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best;
  }
  function theftGoal(out) {
    let best = null;
    let bd = Infinity;
    for (const e of env.enemies()) {
      if (e === enemy || !e.fighter.alive || e.def.id !== 'wight') continue;
      const d = Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z);
      if (d < bd) {
        bd = d;
        best = e.actor;
      }
    }
    const g = best || ctx?.barrowGoal || enemy.spawn;
    out.x = g.x;
    out.z = g.z;
    return out;
  }
  function dropLoot(frame) {
    const T = S.theft;
    if (!T) return;
    if (T.item && T.item.carriedBy === enemy.id) T.item.carriedBy = null;
    S.theft = null;
    S.drops++;
    if (anim && anim.S.clipName === 'ch_drag') anim.stop(8);
    cue('drop', frame);
  }
  const GOAL = { x: 0, z: 0 };
  const TIP = { x: 0, y: 0, z: 0 };
  function stepTheft(frame) {
    const T = S.theft;
    const it = T.item;
    const d = Math.hypot(it.x - f.actor.x, it.z - f.actor.z);
    if (!T.held) {
      // go to it
      if (d <= def.theft.grab + 0.2) {
        T.held = true;
        it.carriedBy = enemy.id;
        S.thefts++;
        anim?.play('ch_drag', { blend: 8 });
        cue('grab', frame);
      } else {
        steerTo(it.x, it.z, def.move.walk);
      }
      return;
    }
    // drag it backwards towards the goal: the hand walks backwards, the loot in its grip in front
    theftGoal(GOAL);
    const gx = GOAL.x - f.actor.x;
    const gz = GOAL.z - f.actor.z;
    const gd = Math.hypot(gx, gz);
    if (gd < 1.0) {
      dropLoot(frame);
      return;
    }
    enemy.want.vx = (gx / gd) * def.theft.speed;
    enemy.want.vz = (gz / gd) * def.theft.speed;
    enemy.want.yaw = yawOf(-gx, -gz); // facing away from the goal: it drags the loot after it
    enemy.want.turn = true;
    if (frame % 20 === 0) cue('drag', frame);
  }
  /** After the physics: the dragged loot in the gripping fingers. */
  function carryLoot() {
    const T = S.theft;
    if (!T || !T.held || !anim) return;
    anim.palmPoint(0.02, -0.12, 0.22, TIP);
    const it = T.item;
    it.x = TIP.x;
    it.z = TIP.z;
    it.y = f.actor.y;
    it.yaw = f.actor.yaw + Math.PI * 0.5;
    if (it.mesh) {
      it.mesh.position.set(it.x, it.y + (it.lift ?? 0.02), it.z);
      it.mesh.rotation.y = it.yaw;
    }
  }

  // -------------------------------------------------------------- death, writhing, dust
  function die(frame) {
    S.deadAt = frame;
    if (S.latch) endLatch(frame, false);
    if (S.theft) dropLoot(frame);
    f.flipped = false;
    if (S.surf === 'wall') setFloor(10, 0.05);
    if (S.crit === 'stomp') {
      S.writhe = 0;
    } else {
      const wf = def.writhe.frames;
      S.writhe = brain.writheFrames ?? Math.round(wf[0] + roll() * (wf[1] - wf[0]));
    }
    S.writheEnd = frame + S.writhe;
    if (S.writhe > 0) {
      anim?.play('ch_writhe', { blend: 6 });
      cue('writhe', frame);
    } else crumble(frame);
  }
  function crumble(frame) {
    S.crumbleAt = frame;
    if (anim && S.crit !== 'stomp') anim.play('ch_death', { blend: 6 });
    cue('dust', frame);
    rings.drop(frame, roll);
    const fe = ctx?.feel;
    if (fe && fe.particles && anim) {
      for (const k of [0.1, -0.35, -0.8]) {
        anim.palmPoint(0, 0.02, k, TIP);
        fe.particles.burst('coldDust', TIP.x, TIP.y + 0.05, TIP.z, 0, 1, 0, 0.6);
      }
    }
  }
  /** Dead: the writhe (a 20 % ankle grab when stepped on), then the dust; despawn. */
  function stepDead(frame) {
    if (S.crumbleAt < 0 && frame >= S.writheEnd) crumble(frame);
    if (S.crumbleAt < 0) {
      // the writhe: stepping on it
      for (const h of env.heroes()) {
        if (!h.alive) continue;
        const near = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= def.writhe.dist + (h.radius ?? 0.35) * 0.5;
        if (near && !S.grabbed) {
          S.grabbed = true;
          if (roll() < def.writhe.chance || brain.writheGrabAlways) {
            S.writheGrabs++;
            slowHero(h, def.writhe.slow, frame);
            cue('grab', frame);
          }
        } else if (!near) S.grabbed = false;
      }
      return;
    }
    const t = frame - S.crumbleAt;
    if (anim) {
      const u = clamp(t / CH_ANIM.shrink, 0, 1);
      anim.S.shrink = 1 - 0.85 * u * u;
      anim.S.sink = 0.06 * u;
    }
    if (t >= def.death.despawn) env.despawn?.(enemy);
  }

  // -------------------------------------------------------------- senses (no eyes)
  function heard(t, frame) {
    if (!t) return false;
    const d = brain.dist;
    const c = t.crouching ? 0.3 : 1;
    let ok = false;
    if (t.sprintFrames > 0 && d <= def.hearing.sprint * c) ok = true;
    else if ((t.speed > 0.1 || t.act.kind === 'attack' || t.act.kind === 'roll' || t.act.kind === 'jump') && d <= def.hearing.any * c) ok = true;
    if (ok) S.lastHeard = frame;
    S.heard = ok;
    return ok;
  }

  // -------------------------------------------------------------- movement helpers
  function steerTo(x, z, v) {
    const dx = x - f.actor.x;
    const dz = z - f.actor.z;
    const d = Math.hypot(dx, dz) || 1;
    enemy.want.vx = (dx / d) * v;
    enemy.want.vz = (dz / d) * v;
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
  }
  function hover(frame) {
    const t = brain.target;
    const dx = f.actor.x - t.actor.x;
    const dz = f.actor.z - t.actor.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    if (frame >= S.hoverFlipAt) {
      S.hoverDir = roll() < 0.5 ? -1 : 1;
      S.hoverFlipAt = frame + Math.round(CH_AI.hoverFlip[0] + roll() * (CH_AI.hoverFlip[1] - CH_AI.hoverFlip[0]));
    }
    const want = (CH_AI.hoverMin + CH_AI.hoverMax) * 0.5;
    const rx = dx / d;
    const rz = dz / d;
    const radial = clamp((want - d) * 1.2, -1, 1);
    let mx = rz * S.hoverDir * 0.8 + rx * radial;
    let mz = -rx * S.hoverDir * 0.8 + rz * radial;
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    enemy.want.vx = mx * def.move.combat * 0.55;
    enemy.want.vz = mz * def.move.combat * 0.55;
    brain.face(t);
  }

  function attack(name, frame) {
    const row = atk[name];
    if (!row || !isFree(f) || !brain.target) return false;
    f.aiTarget = brain.target;
    startAttack(f, row, { name, frame, target: brain.target });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    return true;
  }

  function helpless(t) {
    return !!(t && (t.asleep || t.frozen || t.lying));
  }

  function pick() {
    const t = brain.target;
    const d = brain.dist;
    const r = t.radius ?? 0.35;
    if (helpless(t) && d <= atk.throat.reach + 0.2 + r) return 'throat';
    const canLeap = d <= atk.leap.reach + 0.2 + r && d >= atk.leap.minRange;
    const canSweep = d <= atk.sweep.reach + 0.2 + r;
    if (canLeap && canSweep) return roll() < 0.5 ? 'leap' : 'sweep';
    if (canSweep) return 'sweep';
    if (canLeap) return 'leap';
    return null;
  }

  // -------------------------------------------------------------- the wall
  function stepWall(frame) {
    const b = enemy.body;
    const n = anim ? anim.ctl.wallN : [0, 0, 1];
    const t = brain.target;
    // in combat: leap from the wall once the hero is near
    if (brain.state === 'combat' && t) {
      const d = brain.dist;
      if (d <= CH_AI.wallReach && (brain.token || brain.request(frame))) {
        f.actor.yaw = yawOf(t.actor.x - f.actor.x, t.actor.z - f.actor.z);
        if (attack('leap', frame)) {
          S.wallLeaps++;
          S.wallLaunch = true;
          return;
        }
      }
      S.wallTime++;
      if (S.wallTime > CH_AI.wallDropAfter && d > CH_AI.wallReach + 2) {
        setFloor(20, 0.25);
        f.actor.yaw = yawOf(n[0], n[2]);
        S.wallTime = 0;
      }
      return;
    }
    // idle: crawl along the wall, turning at random
    if (frame >= S.wallFlipAt) {
      S.wallDir = -S.wallDir;
      S.wallFlipAt = frame + 120 + Math.round(roll() * 180);
    }
    const tx = -n[2] * S.wallDir;
    const tz = n[0] * S.wallDir;
    enemy.want.vx = tx * CH_AI.wallCrawl;
    enemy.want.vz = tz * CH_AI.wallCrawl;
    enemy.want.turn = false;
    if (anim) {
      // the heading turns towards the crawl (±70° from up), and back up when it stops
      const want = 70 * S.wallDir;
      anim.ctl.wallHeading += clamp(want - anim.ctl.wallHeading, -3, 3);
      if (b && b.blocked) S.wallFlipAt = frame;
    }
  }

  // -------------------------------------------------------------- the decision (cfg.decide)
  function decide(br, frame) {
    const w = enemy.want;
    if (S.wantWall && frame > 2) {
      S.wantWall = false;
      brain.attachWall();
    }
    // a forced move (QA)
    if (S.forced && isFree(f) && br.target) {
      const name = S.forced;
      S.forced = null;
      br.face(br.target);
      f.actor.yaw = yawOf(br.target.actor.x - f.actor.x, br.target.actor.z - f.actor.z);
      if (S.surf === 'wall' && name === 'leap') S.wallLaunch = true;
      attack(name, frame);
      return;
    }
    if (S.latch) return; // the hero carries it
    if (S.pendingLatch && f.act.kind === 'attack') return;
    if (S.flipped > 0 || !isFree(f)) return;
    if (brain.passive) {
      if (!brain.stand && br.target) br.face(br.target);
      return;
    }
    const t = br.target;
    if (S.surf === 'wall') {
      if (br.state === 'idle' && t && (heard(t, frame) || br.dist < 2)) br.alert(frame);
      else if (br.state === 'alert' && frame >= br.alertUntil) br.state = 'combat';
      stepWall(frame);
      return;
    }
    switch (br.state) {
      case 'idle': {
        if (t && heard(t, frame)) {
          br.alert(frame);
          return;
        }
        // theft
        if (!S.theft) {
          const it = nearestItem();
          if (it) S.theft = { item: it, held: false };
        }
        if (S.theft) {
          stepTheft(frame);
          return;
        }
        // idle groping: a finger taps now and then
        if (anim && frame >= S.tapAt) {
          S.tapAt = frame + CH_ANIM.tapEvery[0] + Math.round(roll() * (CH_ANIM.tapEvery[1] - CH_ANIM.tapEvery[0]));
          if (S.tapAt > 0 && frame > 60) anim.overlay('ch_tap');
        }
        return;
      }
      case 'alert':
        if (t) br.face(t);
        if (frame >= br.alertUntil) br.state = 'combat';
        S.lastHeard = frame;
        return;
      case 'combat': {
        if (!t) {
          br.state = 'return';
          return;
        }
        if (S.lastHeard < 0) S.lastHeard = frame; // put into combat directly (a summons, QA): it starts hearing now
        if (heard(t, frame) || br.dist < 3) S.lastHeard = frame;
        const home = Math.hypot(f.actor.x - enemy.spawn.x, f.actor.z - enemy.spawn.z);
        if (home > CH_AI.leashDist || frame - S.lastHeard > CH_AI.leashUnheard) {
          env.tokens.drop(enemy);
          br.token = false;
          br.state = 'return';
          return;
        }
        // a thief with the hero close: let go and fight; far: keep dragging
        if (S.theft) {
          if (br.dist <= def.theft.flee) dropLoot(frame);
          else {
            stepTheft(frame);
            return;
          }
        }
        const hasToken = br.token || br.request(frame);
        if (hasToken) {
          const name = pick();
          if (name && Math.abs(br.angle) <= CH_AI.faceDeg * D2R) {
            attack(name, frame);
            return;
          }
          br.face(t);
          // approach: to the leap's band (helpless: anywhere in reach), fast on its fingers
          const stop = helpless(t) ? atk.throat.reach : atk.leap.reach;
          if (br.dist > stop) steerTo(t.actor.x, t.actor.z, def.move.combat);
          else if (br.dist < atk.leap.minRange && br.dist > atk.sweep.reach + 0.3) steerTo(t.actor.x, t.actor.z, def.move.combat * 0.5);
          else w.turn = true;
          return;
        }
        hover(frame);
        return;
      }
      case 'return': {
        const sp = enemy.spawn;
        const d = Math.hypot(sp.x - f.actor.x, sp.z - f.actor.z);
        if (d < 0.4) {
          br.state = 'idle';
          f.hp = f.hpMax;
          return;
        }
        steerTo(sp.x, sp.z, def.move.walk);
        if (t && heard(t, frame) && br.dist < 8) br.state = 'combat';
        return;
      }
      default:
        break;
    }
  }

  // -------------------------------------------------------------- the step wrappers
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    // the slows of every hero this hand slowed (once per hero per frame, after the combat step wrote the walk)
    for (const h of env.heroes()) {
      const sl = SLOW.get(h);
      if (!sl || sl.frame === frame) continue;
      sl.frame = frame;
      if (frame >= sl.until) {
        SLOW.delete(h);
        continue;
      }
      if (h.body && (h.act.kind === 'idle' || h.act.kind === 'move')) {
        h.body.moveX *= sl.factor;
        h.body.moveZ *= sl.factor;
      }
    }
    if (!f.alive) {
      stepDead(frame);
      return;
    }
    if (S.flipped > 0) S.flipped--;
    // a landed leap that clings
    if (S.pendingLatch) {
      const h = S.pendingLatch;
      if (f.act.kind !== 'attack' || f.act.t >= f.act.S + f.act.A) {
        S.pendingLatch = null;
        if (f.act.kind === 'attack') {
          // the clinging cuts the recovery short
          f.act.endT = f.act.t + 1;
        }
        startLatch(h, frame);
      }
    }
    if (S.latch) {
      const L = S.latch;
      if (!L.hero.alive) endLatch(frame, false);
      else if (L.hero.act.kind === 'roll' || L.hero.act.kind === 'backstep') endLatch(frame, true); // TERV 6.4: one roll knocks it off (a backstep too)
      else if (frame - L.from > def.latch.maxFrames) endLatch(frame, true);
      else if (frame >= L.coldAt) {
        L.coldAt = frame + CH_AI.coldEvery;
        bus?.emit('combat:status', { frame, id: L.hero.id, player: L.hero.player, kind: 'cold', amount: (def.latch.coldPerSec * CH_AI.coldEvery) / 60, source: enemy.id });
      }
    }
    // a leap from a wall: off the wall at the launch frame (the forward step starts there)
    if (S.wallLaunch && f.act.kind === 'attack') {
      const launch = anim?.clipJson(ROW_CLIP[f.act.name])?.marks?.launch ?? Math.round(f.act.S * 0.4);
      if (f.act.t >= launch) {
        S.wallLaunch = false;
        setFloor(Math.max(4, f.act.S - launch), 0.25);
      }
    } else if (S.wallLaunch && isFree(f)) S.wallLaunch = false;
    // the walking speed for the gait
    if (anim) {
      anim.ctl.vx = enemy.want.vx;
      anim.ctl.vz = enemy.want.vz;
    }
  };
  enemy.stepAnim = (frame) => {
    if (!anim) return;
    anim.ctl.speed = Math.hypot(enemy.want.vx, enemy.want.vz);
    if (S.latch) latchPose();
    void frame;
  };
  // after the physics (the anim post hook runs the animator's finishIK): the latch's body, the dragged loot
  if (anim) {
    const fin = anim.finishIK;
    anim.finishIK = () => {
      if (S.latch) latchPose();
      if (S.stompBy) stompSlide();
      fin();
      carryLoot();
      rings.follow();
    };
  }
  const teleport0 = enemy.teleport;
  enemy.teleport = (x, z, yaw, yy) => {
    teleport0(x, z, yaw, yy);
    anim?.reset();
  };
  // `&hold=1` (bench / stills): it never dies (the HP is topped up by the combat)
  if (ctx?.params?.get('hold') === '1') f.infiniteHp = true;
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    if (S.latch) endLatch(env.frame ?? 0, false);
    if (S.theft) dropLoot(env.frame ?? 0);
    rings.dispose();
    dispose0();
  };
  applyMaterialTier(enemy, ctx);
  return brain;
}

// ---------------------------------------------------------------------------------------------------- the rings

/** The 2–3 gold rings on the fingers (runtime meshes on the finger bones; they roll away when it crumbles). */
function createRings(enemy, def) {
  const st = { meshes: [], dropped: false, rolls: [], frame: 0 };
  const ctx = enemy.ctx;
  const T = ctx?.THREE;
  const meta = enemy.character?.meta || {};
  if (T && enemy.character && meta.rings) {
    const mat = new T.MeshStandardMaterial({ color: def.ringColor, metalness: 1, roughness: 0.32 });
    const geo = new T.TorusGeometry(1, 0.22, 6, 14);
    const fingers = meta.fingers || [];
    for (const r of meta.rings) {
      const bone = enemy.character.bones.get(r.bone);
      const fm = fingers.find((m) => r.bone.startsWith(m.name));
      if (!bone || !fm) continue;
      const m = new T.Mesh(geo, mat);
      m.name = 'crawlhand-ring';
      m.scale.setScalar(r.r);
      m.position.set(fm.dir[0] * r.at, fm.dir[1] * r.at + 0.0, fm.dir[2] * r.at);
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(fm.dir[0], fm.dir[1], fm.dir[2]));
      m.castShadow = false;
      bone.add(m);
      st.meshes.push(m);
    }
    st.material = mat;
    st.geometry = geo;
  }
  const V = T ? new T.Vector3() : null;
  return {
    state: st,
    drop(frame, rnd = () => 0.5) {
      if (st.dropped || !T) return;
      st.dropped = true;
      st.frame = frame;
      const scene = ctx.scene;
      for (const m of st.meshes) {
        m.updateWorldMatrix(true, false);
        m.getWorldPosition(V);
        const s = m.scale.x;
        m.removeFromParent();
        scene?.add(m);
        m.position.copy(V);
        m.scale.setScalar(s);
        const a = rnd() * Math.PI * 2;
        const dist = 0.4 + rnd() * 0.5;
        st.rolls.push({ m, x: V.x, z: V.z, y0: enemy.actor.y + s * 1.2, dx: Math.sin(a) * dist, dz: Math.cos(a) * dist, a, t: 0 });
        m.rotation.set(0, a, 0);
      }
    },
    /** The rolling (the render clock is the step: one call per sim step after the physics). */
    follow() {
      if (!st.rolls.length) return;
      for (const r of st.rolls) {
        if (r.t >= def.death.rings) continue;
        r.t++;
        const u = r.t / def.death.rings;
        const e = 1 - (1 - u) * (1 - u);
        r.m.position.set(r.x + r.dx * e, r.y0 * (1 - u) + 0.003 * u, r.z + r.dz * e);
        // rolling on its edge, then toppling flat
        r.m.rotation.set(u > 0.85 ? (Math.PI / 2) * ((u - 0.85) / 0.15) : 0, r.a, r.t * 0.35 * (1 - u));
      }
    },
    dispose() {
      for (const m of st.meshes) m.removeFromParent();
      st.material?.dispose();
      st.geometry?.dispose();
    },
  };
}

/** The character material on this hand: closed solids → front faces only (the W-13a G5 fix). */
function applyMaterialTier(enemy, ctx) {
  const m = enemy.material;
  if (!m || !ctx?.THREE) return;
  if (enemy.def.material?.side === 'front') {
    m.side = ctx.THREE.FrontSide;
    m.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------------- sandbox hooks

/**
 * `&loot=x,z[;x,z…]` (sandbox): a sword lying on the floor for the theft (#5): ctx.groundItems gets { id, kind, x, y,
 * z, yaw, mesh, carriedBy }. Other code (W-18 loot, the boss arena's sword) fills ctx.groundItems the same way.
 */
function installLoot(ctx) {
  if (!ctx || ctx.groundItems) return;
  ctx.groundItems = [];
  const q = ctx.params?.get('loot');
  if (!q) return;
  const T = ctx.THREE;
  q.split(';').forEach((s, i) => {
    const [x, z] = s.split(',').map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const it = { id: `loot-${i + 1}`, kind: 'weapon', x, y: 0, z, yaw: 0.6, mesh: null, carriedBy: null, lift: 0.02 };
    if (T && ctx.scene) {
      const g = new T.Group();
      g.name = 'ground-sword';
      const steel = new T.MeshStandardMaterial({ color: 0x8e979e, metalness: 0.85, roughness: 0.4 });
      const blade = new T.Mesh(new T.BoxGeometry(0.045, 0.01, 0.8), steel);
      blade.position.z = 0.42;
      const guard = new T.Mesh(new T.BoxGeometry(0.16, 0.025, 0.03), steel);
      const grip = new T.Mesh(new T.BoxGeometry(0.03, 0.03, 0.18), new T.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 }));
      grip.position.z = -0.1;
      g.add(blade, guard, grip);
      g.position.set(x, it.lift, z);
      g.rotation.y = it.yaw;
      ctx.scene.add(g);
      it.mesh = g;
    }
    ctx.groundItems.push(it);
  });
}

// ---------------------------------------------------------------------------------------------------- sound

/**
 * The hand's sound bank (assets/audio/sfx/crawlhand/crawlhand.json, synthesized by
 * tools/animedit/gen/crawlhand-sfx.mjs) on a second instance of the common sfx player (src/audio/sfx.js).
 */
const CUE_SOUND = Object.freeze({ tap: 'ch_tap', scrape: 'ch_scrape', leap: 'ch_leap', grab: 'ch_grab', flip: 'ch_flip', crush: 'ch_crush', dust: 'ch_dust', writhe: 'ch_writhe', drag: 'ch_drag', drop: 'ch_drop', thrown: 'ch_flip', ring: 'ch_ring' });
const CUE_GAIN = Object.freeze({ tap: -22, scrape: -10, leap: -9, grab: -7, flip: -8, crush: -2, dust: -6, writhe: -12, drag: -14, drop: -10, thrown: -6, ring: -12 });
const BANKS = new Map();
function createSound(ctx, def) {
  if (!ctx || !ctx.bus || typeof window === 'undefined' || ctx.params?.get('fx') === '0' || !def.sounds?.bank) return { play() {} };
  let b = BANKS.get(def.sounds.bank);
  if (!b || b.ctx !== ctx) {
    b = { ctx, sfx: null };
    BANKS.set(def.sounds.bank, b);
    import('../../audio/sfx.js').then((m) => {
      b.sfx = m.createSfx(ctx, { url: def.sounds.bank, seed: 0x3c41a5d7 });
      ctx.chSfx = b.sfx;
    }).catch((err) => console.warn('crawlhand: sound bank not loaded', err));
  }
  return {
    play(name, x, y, z) {
      const id = CUE_SOUND[name];
      if (!id || !b.sfx) return;
      b.sfx.play(id, x, y, z, CUE_GAIN[name] || 0);
    },
  };
}
