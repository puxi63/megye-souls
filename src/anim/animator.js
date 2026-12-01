// The per-character animation runtime (TERV 7.5/7, 4.1/9, 4.9): sampled in the fixed 60 Hz simulation step (no
// AnimationMixer timing), so the frame numbers of the clip data and of the picture are the same.
//
// Layers, in order:
//   base       — 2 slots: the current state and the one fading out (a state is a clip or the locomotion blendspace;
//                a third transition during a blend freezes the blended pose as the outgoing slot, so at most two
//                states are ever sampled). Blend times in FRAMES: into an attack ≤ 3 (the clip's "blendIn" event),
//                into a roll 2, out of an action 6 (TERV 4.1/9).
//   upper      — an upper-body clip over the base (mask: spine upwards, faded over the spine), e.g. block while walking
//   additive   — a clip applied as a difference to its reference frame (flinch, recoil), weight faded
//   crouch     — W-16c: the locomotion blendspace crossfades into the crouch set (crouch_idle / crouch_walk) by
//                `anim.crouch.w` (the actor drives it with its capsule transition); under a base CLIP (an attack from
//                the crouch) the overlay puts the crouch's legs and pelvis under it and adds its forward lean to the
//                spine, so the standing clip plays crouched with its timing unchanged (per slot, before the base
//                blend; clips in `anim.crouch.skip` — the roll, a knockdown — play as they are)
//   hold       — W-08d: the carry pose of the arms over the LOCOMOTION pose (the weapon hand keeps ~half of the gait's
//                swing, the torch arm is raised and keeps ~a fifth), per arm and per bone; faded out under the crouch
//   procedural — W-08d locomotion dynamics (acceleration lean, stop dip, turn bank, turn lead; `anim.dyn.on`),
//                breathing, head look-at (≤ 70°), hip spring at contacts, weapon tremble during hitstop (JK-29)
//   IK         — foot IK on the ground (±25 cm), optional left-hand IK (two-handed grip); see ik.js
// Hitstop: freeze(n) stops this character's animation time (and its events, root motion and hitbox time) for n
// steps; the tremble keeps moving so the frozen pose reads as impact (TERV 4.9, D-46).
//
//   const anim = createAnimator({ rig, lib });
//   anim.play('roll_f', { blend: 2 });   anim.locomotion(speed, dirDeg);   each step: anim.step(); anim.apply(bones)
import { forEachEvent, sampleClip, sampleRoot } from './clip.js';
import { lookAt, twoBoneIK } from './ik.js';
import { BONE, BONE_COUNT, BONES, HIPS_T, UPPER_BODY, createPose, maskWeights, poseFK, socketFK } from './rig.js';
import { DEG, clamp, quatAxisAngle, quatInv, quatMul, quatNlerp, quatSlerp, quatTwist } from './qmath.js';

/** Frames of the standard blends (TERV 4.1/9). */
export const BLEND = Object.freeze({ attack: 3, roll: 2, out: 6, loco: 8 });
/**
 * W-10c (K-42): the hitstop tremble of the root (the combat's `shakeCm`, alternating each frame): × scale, split into
 * a share along the blow and a share sideways to it (a camera behind the attacker sees the sideways part).
 */
export const TREMOR = Object.freeze({ scale: 2.0, along: 0.45, side: 0.9 });

const SPINE_CHAIN = [BONE.spine, BONE.spine2, BONE.chest];
/** W-16c crouch overlay: bones taken from the crouch pose, and bones that get its lean added. */
const CROUCH_LEGS = [BONE.hips, BONE.thigh_l, BONE.calf_l, BONE.foot_l, BONE.toe_l, BONE.thigh_r, BONE.calf_r, BONE.foot_r, BONE.toe_r];
const CROUCH_LEAN = [BONE.spine, BONE.spine2, BONE.chest, BONE.neck, BONE.head];
/** The crouch locomotion set (W-16c): idle + one gait. */
export const LOCO_CROUCH = Object.freeze({ idle: 'crouch_idle', walk: 'crouch_walk' });
const smoothstep = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** W-08d hold layer: the arm bones and the weight of the carry pose on each (the rest is the gait's own motion). */
const HOLD_BONES = {
  r: [BONE.clavicle_r, BONE.upperarm_r, BONE.lowerarm_r, BONE.hand_r],
  l: [BONE.clavicle_l, BONE.upperarm_l, BONE.lowerarm_l, BONE.hand_l],
};
export const HOLD_WEIGHTS = Object.freeze({ r: [0.4, 0.58, 0.75, 0.9], l: [0.6, 0.85, 0.9, 0.92] });

/**
 * W-08d locomotion dynamics. lean: a damped spring (per frame) kicked by the speed change — forward when speeding
 * up, back when braking (then a small rock forward); dip: the hips' spring kicked down when braking (m per m/s);
 * bank: into a turn, atan(v·ω / g) clamped (degrees, full at `bankFullV` m/s), eased in / out per frame; lead: the
 * trunk and the head turn toward the movement direction while the body turns (fraction of the angle, clamped).
 */
export const DYN = Object.freeze({
  kick: 0.8, brake: 0.8, k: 0.035, d: 0.22, leanMin: -8, leanMax: 10,
  dip: 0.004, bankMax: 8, bankMaxSprint: 12, bankFullV: 4, bankIn: 0.3, bankOut: 0.08,
  lead: 0.4, leadMax: 24, leadEase: 0.25,
});

/** Locomotion sets: gait clips by speed, and the lock-on direction set (TERV 4.3: strafe 3.2 m/s). */
export const LOCO_DEFAULT = Object.freeze({
  idle: 'idle',
  gaits: ['walk', 'jog', 'sprint'],
  dirs: { fwd: 'walk', left: 'strafe_l', right: 'strafe_r', back: 'strafe_b' },
});

/**
 * @param {object} o
 * @param {object} o.rig      createRig()
 * @param {object} o.lib      createClipLibrary() with the clips loaded
 * @param {object} [o.loco]   locomotion set (LOCO_DEFAULT)
 * @param {Function} [o.onEvent]  (event, clipName, layer) for every clip event crossed in a step
 */
export function createAnimator({ rig, lib, loco = LOCO_DEFAULT, onEvent = null } = {}) {
  const pose = createPose(); // the final pose of the last step
  const tmpA = createPose();
  const tmpB = createPose();
  const tmpC = createPose();
  const tmpD = createPose();
  const frozenPose = createPose(); // snapshot slot for the 3rd-transition case
  const upperMask = maskWeights(UPPER_BODY);
  const ROOT = new Float64Array(3);
  const ROOT0 = new Float64Array(3);
  const Q = new Float32Array(8);
  const fkRot = new Float32Array(BONE_COUNT * 4);
  const fkPos = new Float32Array(BONE_COUNT * 3);
  const fk = { rot: fkRot, pos: fkPos };
  const listeners = onEvent ? [onEvent] : [];

  const mkSlot = () => ({ kind: null, clip: null, t: 0, rate: 1, w: 0, blendFrames: 0, blendAge: 0, started: false, loop: false, frozen: false });
  let cur = mkSlot();
  let prev = mkSlot();

  const locoState = { speed: 0, dir: 0, strafe: false, yawRate: 0, phase: 0, wIdle: 1, a: null, b: null, wb: 0, rate: 1, sector: null, warp: 0, prevSector: null, prevWarp: 0, fade: 1 };

  const A = {
    rig, lib, pose, fk, listeners,
    /** Animation-local frame counter (stops in hitstop). */
    localFrame: 0,
    /** Remaining hitstop frames. */
    frozen: 0,
    /** Root motion of the last step, character space: x (left), z (forward), yaw (radians, + = left). */
    rootDelta: { x: 0, z: 0, yaw: 0 },
    /** Multiplier for the root translation of the current action (the lock-on "magnet", TERV 4.1/9: ×0.5…×1.6). */
    rootScale: 1,
    upper: { clip: null, t: 0, rate: 1, w: 0, target: 0, fade: 6, mask: upperMask },
    additive: { clip: null, t: 0, rate: 1, w: 0, target: 0, fade: 4, ref: 0, refPose: createPose(), once: true },
    breath: { amount: 1, rate: 1, phase: 0 },
    look: { on: false, x: 0, y: 0, z: 0, w: 0, maxDeg: 70, speed: 1 / 8 },
    spring: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, k: 0.09, d: 0.22 },
    tremble: { amp: 1.6, on: true, shakeCm: 0, shakeDir: [1, 0] },
    /** Visual offset for the victim shake during hitstop (character space x/z, metres); the renderer adds it. */
    shakeOffset: [0, 0],
    footIK: null, // { ik: createFootIK(), actor, ground } (anim.js add() attaches it)
    /** true: step() leaves the IK pass to finishIK() (the anim world calls it after the physics step). */
    deferIK: false,
    handIK: { on: false, w: 0, target: new Float32Array(3) },
    /** W-08d: the carry pose over the locomotion (clip name; per-arm on/off); w fades to `on` in `fade` frames. */
    hold: { clip: null, clipL: null, on: false, w: 0, fade: 8, sides: { l: true, r: true }, weights: null },
    /** W-08d: locomotion dynamics (off by default; the hero turns it on). State in degrees / m/s. */
    dyn: { on: false, vPrev: 0, lean: 0, leanV: 0, bank: 0, lead: 0 },
    /** W-16c: w = the crouch weight of the locomotion (0 standing … 1 crouched); overlay = its weight over a base clip. */
    crouch: { w: 0, phase: 0, skip: null, active: false },
    /**
     * W-10b: extra procedural layers, run after the built-in ones each step: fn(pose, dt, frozen, A) (the hit jolt,
     * the stumble, the physical fall, the hero's swing momentum — src/anim/hitlife.js). Pose only, no timing.
     */
    layers: [],
    /** W-10b: true = the foot IK is skipped (a body that falls over has no feet on the ground). */
    footIKOff: false,
    stats: { sampled: 0 },

    on(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },

    /** The current base-layer state: { kind: 'clip'|'loco', name, t, frames }. */
    get state() {
      return { kind: cur.kind, name: cur.kind === 'clip' ? cur.clip.name : 'loco', t: cur.t, frames: cur.clip ? cur.clip.frames : 0, blend: cur.w };
    },

    /**
     * Plays a clip on the base layer. blend: frames to fade in (default: the clip's blendIn event, else 3);
     * rate: playback speed; t: start frame. Frame-0 events fire in the next step() (the step of the press).
     */
    play(name, { blend = null, rate = 1, t = 0 } = {}) {
      const clip = typeof name === 'string' ? lib.get(name) : name;
      let bf = blend;
      if (bf === null) {
        const e = clip.events.find((ev) => ev.type === 'blendIn');
        bf = e ? e.frames : BLEND.attack;
      }
      pushOut();
      cur.kind = 'clip';
      cur.clip = clip;
      cur.t = t;
      cur.rate = rate;
      cur.loop = clip.loop;
      startBlend(bf);
      A.rootScale = 1;
      return A;
    },

    /**
     * W-10b: holds the current pose as the base state (a body gone limp: the physical fall works on top of it).
     * blend: frames from the old state (0 = at once).
     */
    holdPose(blend = 0) {
      frozenPose.set(pose);
      pushOut();
      cur.kind = 'frozen';
      cur.clip = null;
      cur.t = 0;
      cur.rate = 1;
      startBlend(blend);
      return A;
    },

    /** Back to locomotion (blend out of an action: 6 frames by default). */
    toLocomotion(blend = BLEND.out) {
      if (cur.kind === 'loco') return A;
      pushOut();
      cur.kind = 'loco';
      cur.clip = null;
      cur.t = 0;
      cur.rate = 1;
      startBlend(blend);
      return A;
    },

    /**
     * Locomotion input: speed (m/s) and direction relative to facing (degrees; 0 forward, +90 left, -90 right,
     * 180 back). strafe = lock-on (the direction set); otherwise the gait set by speed. yawRate: the body's turn this
     * step (radians, + = left; the W-08d turn bank).
     */
    locomotion(speed, dirDeg = 0, strafe = false, yawRate = 0) {
      locoState.speed = speed;
      locoState.dir = dirDeg;
      locoState.strafe = strafe;
      locoState.yawRate = yawRate;
      return A;
    },

    /** Upper-body layer: a clip over the base from the spine up; weight fades in `fade` frames. null = fade out. */
    playUpper(name, { fade = 6, rate = 1, t = 0 } = {}) {
      const u = A.upper;
      if (name) {
        u.clip = lib.get(name);
        u.t = t;
        u.rate = rate;
        u.target = 1;
      } else u.target = 0;
      u.fade = fade;
      return A;
    },

    /** Additive layer: the clip's difference to its frame `ref` is added on top (once: fades out at its end). */
    playAdditive(name, { fade = 3, rate = 1, ref = 0, once = true, weight = 1 } = {}) {
      const ad = A.additive;
      if (!name) {
        ad.target = 0;
        return A;
      }
      ad.clip = lib.get(name);
      ad.t = 0;
      ad.rate = rate;
      ad.ref = ref;
      ad.once = once;
      ad.target = weight;
      ad.fade = fade;
      sampleClip(ad.clip, ref, ad.refPose);
      return A;
    },

    /** Hitstop (TERV 4.9): the animation time stops for n steps (the longer freeze wins). */
    freeze(n, { shakeCm = 0, shakeDir = null } = {}) {
      if (n > A.frozen) A.frozen = n | 0;
      A.tremble.shakeCm = shakeCm;
      if (shakeDir) A.tremble.shakeDir = shakeDir;
      return A;
    },

    /** Hip spring impulse at a contact (metres per frame, character space): a small give that settles in ~10 f. */
    hipKick(x, y, z) {
      A.spring.vx += x;
      A.spring.vy += y;
      A.spring.vz += z;
      return A;
    },

    /** Head look-at target (character space) or null to release; weight eases over 8 frames. */
    lookAt(p) {
      if (!p) A.look.on = false;
      else {
        A.look.on = true;
        A.look.x = p[0];
        A.look.y = p[1];
        A.look.z = p[2];
      }
      return A;
    },

    /** One simulation step. Returns the pose. */
    step() {
      const frozen = A.frozen > 0;
      const dt = frozen ? 0 : 1;
      if (frozen) A.frozen--;
      else A.localFrame++;
      A.rootDelta.x = 0;
      A.rootDelta.z = 0;
      A.rootDelta.yaw = 0;
      A.stats.sampled = 0;

      // --- base layer ---
      const ho = A.hold;
      if (ho.clip) ho.w = stepFade(ho.w, ho.on ? 1 : 0, ho.fade, dt);
      advanceSlot(cur, dt, true);
      if (prev.kind) advanceSlot(prev, dt, false);
      evalSlot(cur, tmpA);
      crouchSlot(cur, tmpA);
      const w = cur.w;
      if (prev.kind && w < 1) {
        if (prev.frozen) pose.set(frozenPose);
        else {
          evalSlot(prev, pose);
          crouchSlot(prev, pose);
        }
        blendPose(pose, pose, tmpA, w);
      } else pose.set(tmpA);
      if (w >= 1 && prev.kind) {
        prev.kind = null;
        prev.frozen = false;
      }

      // --- upper body ---
      const u = A.upper;
      if (u.clip && (u.w > 0 || u.target > 0)) {
        u.w = stepFade(u.w, u.target, u.fade, dt);
        if (dt) u.t += u.rate * dt;
        sampleClip(u.clip, u.t, tmpB, u.mask);
        A.stats.sampled++;
        // only bones the upper clip keys (an unkeyed spine stays on the base)
        const km = u.clip.boneMask;
        for (let b = 0; b < BONE_COUNT; b++) {
          const m = u.mask[b] * km[b] * u.w;
          if (m > 0) quatSlerp(pose, b * 4, pose, b * 4, tmpB, b * 4, m);
        }
        fireEvents(u.clip, u.t - u.rate * dt, u.t, 'upper', dt);
        if (u.w <= 0 && u.target <= 0) u.clip = null;
      }

      // --- additive ---
      const ad = A.additive;
      if (ad.clip && (ad.w > 0 || ad.target > 0)) {
        if (dt) ad.t += ad.rate * dt;
        if (ad.once && !ad.clip.loop && ad.t >= ad.clip.frames - ad.fade) ad.target = 0;
        ad.w = stepFade(ad.w, ad.target, ad.fade, dt);
        sampleClip(ad.clip, ad.t, tmpB);
        A.stats.sampled++;
        addPose(pose, ad.refPose, tmpB, ad.w);
        if (ad.w <= 0 && ad.target <= 0) ad.clip = null;
      }

      // --- procedural ---
      procedural(dt, frozen);

      // --- IK (deferred: run finishIK() after the physics step moved the capsule, see anim.js) ---
      if (!A.deferIK) A.finishIK();
      return pose;
    },

    /**
     * The IK pass: foot IK on the ground (with foot locking), the left-hand IK, the forearm twist. It must see the
     * capsule where it will be drawn, so the anim world runs it after STEP_ORDER.phys (anim.js, animpost.js).
     */
    finishIK() {
      if (A.footIK && !A.footIKOff) A.footIK.ik.solve(rig, pose, A.footIK.actor, A.footIK.ground);
      if (A.handIK.on || A.handIK.w > 0) {
        A.handIK.w = stepFade(A.handIK.w, A.handIK.on ? 1 : 0, 4, 1);
        if (A.handIK.w > 0) twoBoneIK(rig, pose, BONE.upperarm_l, BONE.lowerarm_l, BONE.hand_l, A.handIK.target, 0, { weight: A.handIK.w });
      }
      twistBones(pose);
      return pose;
    },

    /** Writes the pose to three.js bones (prepareCharacter().bones: Map name → Bone). */
    apply(bones) {
      if (!A._boneList) A._boneList = BONES.map((n) => bones.get(n));
      const list = A._boneList;
      for (let b = 1; b < BONE_COUNT; b++) {
        const bone = list[b];
        bone.quaternion.set(pose[b * 4], pose[b * 4 + 1], pose[b * 4 + 2], pose[b * 4 + 3]);
      }
      const h = list[BONE.hips];
      h.position.set(rig.local[3] + pose[HIPS_T], rig.local[4] + pose[HIPS_T + 1], rig.local[5] + pose[HIPS_T + 2]);
    },

    /** Forward kinematics of the current pose (character space). */
    computeFK() {
      return poseFK(rig, pose, fkRot, fkPos);
    },

    /** A socket's character-space transform from the current pose (call computeFK() first in this step). */
    socket(name, outPos, outRot) {
      return socketFK(rig, fk, name, outPos, outRot);
    },
  };

  // ------------------------------------------------------------ internals

  function pushOut() {
    if (!cur.kind) return;
    if (prev.kind && cur.w < 1) {
      // a third state during a blend: freeze the blended pose as the outgoing one (two sampled states at most)
      frozenPose.set(pose);
      prev.kind = 'frozen';
      prev.frozen = true;
    } else {
      const t = prev;
      prev = cur;
      cur = t;
      prev.frozen = false;
    }
    cur.kind = null;
  }

  function startBlend(frames) {
    cur.blendFrames = Math.max(0, frames | 0);
    cur.blendAge = 0;
    cur.started = false;
    cur.w = cur.blendFrames === 0 || !prev.kind ? 1 : 0;
    if (cur.w >= 1) prev.kind = null;
  }

  function stepFade(w, target, frames, dt) {
    if (!dt) return w;
    const s = frames > 0 ? 1 / frames : 1;
    return w < target ? Math.min(target, w + s) : Math.max(target, w - s);
  }

  function advanceSlot(s, dt, isCur) {
    if (s.kind === 'clip') {
      if (!s.started) {
        // the frame-0 step: no time advance; frame-0 events fire
        s.started = true;
        if (isCur) fireEvents(s.clip, -1, 0, 'base', 1);
        sampleRoot(s.clip, 0, ROOT0);
      } else if (dt) {
        const t0 = s.t;
        s.t += s.rate * dt;
        if (!s.loop && s.t > s.clip.frames) s.t = s.clip.frames;
        if (isCur) {
          fireEvents(s.clip, t0, s.t, 'base', dt);
        }
        // root motion, weighted by the slot's blend weight
        const wgt = isCur ? cur.w : 1 - cur.w;
        if (s.clip.root && s.t !== t0) {
          sampleRoot(s.clip, t0, ROOT0);
          sampleRoot(s.clip, s.t, ROOT);
          const k = isCur ? A.rootScale : 1;
          A.rootDelta.x += (ROOT[0] - ROOT0[0]) * wgt * k;
          A.rootDelta.z += (ROOT[1] - ROOT0[1]) * wgt * k;
          A.rootDelta.yaw += (ROOT[2] - ROOT0[2]) * DEG * wgt;
        }
      }
    } else if (s.kind === 'loco' && dt) {
      advanceLoco(dt);
    }
    if (isCur && dt && s.blendFrames > 0 && s.w < 1) {
      s.blendAge++;
      s.w = smoothstep(s.blendAge / s.blendFrames);
    }
    if (isCur && s.blendFrames === 0) s.w = 1;
  }

  let evClip = null;
  let evLayer = null;
  const evCb = (e) => {
    for (let i = 0; i < listeners.length; i++) listeners[i](e, evClip.name, evLayer);
  };
  function fireEvents(clip, t0, t1, layer, dt) {
    if (!dt || !listeners.length) return;
    evClip = clip;
    evLayer = layer;
    forEachEvent(clip, t0, t1, evCb);
  }

  function evalSlot(s, out) {
    if (s.kind === 'clip') {
      sampleClip(s.clip, s.t, out);
      A.stats.sampled++;
    } else if (s.kind === 'loco') evalLoco(out);
    else if (s.kind === 'frozen') out.set(frozenPose);
    else {
      // nothing yet: bind pose
      out.fill(0);
      for (let b = 0; b < BONE_COUNT; b++) out[b * 4 + 3] = 1;
    }
  }

  // --- locomotion blendspace (phase-synchronised, TERV 7.5/8: foot sliding < 2 cm/frame) ---
  // Free mode: the gait set by speed — two adjacent gaits phase-synchronised (between gait speeds) or one gait whose
  // rate follows the speed. Lock-on (strafe): ORIENTATION WARPING — the nearest of the four direction clips (fwd
  // gait, strafe_l, strafe_r, strafe_b) plays with the lower body turned by the remaining angle (≤ 45°) and the spine
  // turned back, so the feet move exactly along the movement direction; changing sector crossfades over 8 frames.
  const gaitPair = { a: null, b: null, wb: 0, rate: 1, wIdle: 0 };
  let gaitClips = null; // resolved once (no allocation per step)
  const gaits = () => gaitClips || (gaitClips = loco.gaits.map((n) => lib.get(n)));
  function pickGaits(v, out) {
    const g = gaits();
    if (v <= g[0].speed) {
      out.a = g[0];
      out.b = g[0];
      out.wb = 0;
      out.rate = Math.max(0.55, v / g[0].speed);
      out.wIdle = 1 - clamp(v / (g[0].speed * 0.55), 0, 1);
      return out;
    }
    out.wIdle = 0;
    let i = 0;
    while (i < g.length - 2 && v > g[i + 1].speed) i++;
    out.a = g[i];
    out.b = g[i + 1];
    out.wb = clamp((v - g[i].speed) / (g[i + 1].speed - g[i].speed), 0, 1);
    const vn = out.a.speed + (out.b.speed - out.a.speed) * out.wb;
    out.rate = v / vn; // 1 between gaits; above the top gait it speeds up
    return out;
  }
  const SECTOR_NAMES = ['back', 'right', 'fwd', 'left', 'back'];
  function locoPick() {
    const L = locoState;
    const v = Math.abs(L.speed);
    pickGaits(v, gaitPair);
    let sector = 'fwd';
    let warp = 0;
    if (L.strafe && v > 0.05) {
      const d = (((L.dir % 360) + 540) % 360) - 180; // -180..180, + = left
      const k = Math.round(d / 90); // -2..2
      sector = SECTOR_NAMES[k + 2];
      warp = d - k * 90;
      if (sector !== 'fwd' && !lib.has(loco.dirs[sector])) {
        sector = 'fwd';
        warp = clamp(d, -90, 90);
      }
    }
    if (sector !== L.sector) {
      if (L.sector) {
        L.prevSector = L.sector;
        L.prevWarp = L.warp;
        L.fade = 0;
      }
      L.sector = sector;
      L.warp = warp;
    } else L.warp += (warp - L.warp) * 0.3;
    if (sector === 'fwd' && L.strafe && v > 0.05) {
      // lock-on forward: ONE gait clip at a scaled rate (a gait blend under orientation warping would slide)
      const g = gaits();
      let best = g[0];
      for (let i = 1; i < g.length; i++) if (Math.abs(Math.log(v / g[i].speed)) < Math.abs(Math.log(v / best.speed))) best = g[i];
      L.a = best;
      L.b = best;
      L.wb = 0;
      L.rate = v / best.speed;
      L.wIdle = 0;
    } else if (sector === 'fwd') {
      L.a = gaitPair.a;
      L.b = gaitPair.b;
      L.wb = gaitPair.wb;
      L.rate = gaitPair.rate;
      L.wIdle = L.strafe ? 0 : gaitPair.wIdle;
    } else {
      L.a = lib.get(loco.dirs[sector]);
      L.b = L.a;
      L.wb = 0;
      L.rate = v / (L.a.speed || 1);
      L.wIdle = 0;
    }
  }

  function advanceLoco(dt) {
    locoPick();
    const L = locoState;
    const len = L.a.frames + (L.b.frames - L.a.frames) * L.wb;
    L.phase = (L.phase + (L.rate * dt) / len) % 1;
    if (L.fade < 1) L.fade = Math.min(1, L.fade + dt / 8);
    // the crouch walk keeps its own phase (its stride and length differ from the standing gaits); the two phases are
    // synchronised at the ends of a transition (both clips put the left foot down at phase ~0), so the blend
    // crosses between matching strides
    const c = A.crouch;
    if (c.w > 0 && lib.has(LOCO_CROUCH.walk)) {
      const cw = lib.get(LOCO_CROUCH.walk);
      if (!c.active) c.phase = L.phase;
      c.active = true;
      c.phase = (c.phase + (crouchRate(cw) * dt) / cw.frames) % 1;
      if (c.w >= 1) L.phase = c.phase;
    } else c.active = false;
  }

  /** Playback rate of the crouch walk at the locomotion speed (as the lowest standing gait: ≥ 0.55). */
  function crouchRate(cw) {
    return Math.max(0.55, Math.abs(locoState.speed) / (cw.speed || 1));
  }

  /** The crouch locomotion pose (crouch_walk at its phase, the idle mixed in at low speed) → out. */
  function evalCrouch(out) {
    const cw = lib.get(LOCO_CROUCH.walk);
    const v = Math.abs(locoState.speed);
    sampleClip(cw, A.crouch.phase * cw.frames, out);
    A.stats.sampled++;
    const wIdle = 1 - clamp(v / ((cw.speed || 1) * 0.55), 0, 1);
    if (wIdle > 0) {
      const idle = lib.get(LOCO_CROUCH.idle);
      sampleClip(idle, A.localFrame % idle.frames, tmpC);
      A.stats.sampled++;
      blendPose(out, out, tmpC, wIdle);
    }
  }

  /**
   * W-16c: the crouch under a base clip — the legs, the pelvis rotation and height from crouch_idle, the clip's own
   * pelvis shift (x / z) kept, the crouch's forward lean added to the spine, neck and head. Weight `w`.
   */
  function crouchOverlay(p, w) {
    const idle = lib.get(LOCO_CROUCH.idle);
    sampleClip(idle, A.localFrame % idle.frames, tmpB);
    A.stats.sampled++;
    for (let i = 0; i < CROUCH_LEGS.length; i++) {
      const b = CROUCH_LEGS[i] * 4;
      quatSlerp(p, b, p, b, tmpB, b, w);
    }
    p[HIPS_T + 1] += (tmpB[HIPS_T + 1] - p[HIPS_T + 1]) * w;
    for (let i = 0; i < CROUCH_LEAN.length; i++) {
      const b = CROUCH_LEAN[i] * 4;
      Q[4] = 0;
      Q[5] = 0;
      Q[6] = 0;
      Q[7] = 1;
      quatSlerp(Q, 0, Q, 4, tmpB, b, w);
      quatMul(p, b, Q, 0, p, b);
    }
  }

  /** The crouch overlay on a base slot's pose, when that slot is a clip not in crouch.skip. */
  function crouchSlot(s, p) {
    const c = A.crouch;
    if (c.w <= 0 || s.kind !== 'clip' || (c.skip && c.skip.has(s.clip.name)) || !lib.has(LOCO_CROUCH.idle)) return;
    crouchOverlay(p, c.w);
  }

  function evalSector(sector, warp, out) {
    const L = locoState;
    if (sector === 'fwd' || !sector) {
      const P = sector === L.sector || L.strafe ? L : gaitPair;
      sampleClip(P.a, L.phase * P.a.frames, out);
      A.stats.sampled++;
      if (P.b !== P.a && P.wb > 0) {
        sampleClip(P.b, L.phase * P.b.frames, tmpC);
        A.stats.sampled++;
        blendPose(out, out, tmpC, P.wb);
      }
      if (L.wIdle > 0 && lib.has(loco.idle)) {
        const idle = lib.get(loco.idle);
        sampleClip(idle, A.localFrame % idle.frames, tmpC);
        A.stats.sampled++;
        blendPose(out, out, tmpC, L.wIdle);
      }
    } else {
      const c = lib.get(loco.dirs[sector]);
      sampleClip(c, L.phase * c.frames, out);
      A.stats.sampled++;
    }
    if (warp) warpPose(out, warp);
  }

  /** Orientation warping: the lower body turns by `deg` about +y, the spine chain turns back (a third each). */
  function warpPose(p, deg) {
    const r = deg * DEG;
    quatAxisAngle(Q, 4, 0, 1, 0, r);
    quatMul(p, BONE.hips * 4, Q, 4, p, BONE.hips * 4);
    const c = Math.cos(r);
    const s = Math.sin(r);
    const x = p[HIPS_T];
    const z = p[HIPS_T + 2];
    p[HIPS_T] = x * c + z * s;
    p[HIPS_T + 2] = -x * s + z * c;
    quatAxisAngle(Q, 4, 0, 1, 0, -r / 3);
    for (let i = 0; i < SPINE_CHAIN.length; i++) quatMul(p, SPINE_CHAIN[i] * 4, Q, 4, p, SPINE_CHAIN[i] * 4);
  }

  function evalLoco(out) {
    const L = locoState;
    if (!L.a) locoPick();
    const cw = A.crouch.w > 0 && lib.has(LOCO_CROUCH.walk) ? A.crouch.w : 0;
    if (cw >= 1) {
      evalCrouch(out);
      return;
    }
    evalSector(L.sector, L.warp, out);
    if (L.fade < 1 && L.prevSector) {
      evalSector(L.prevSector, L.prevWarp, tmpD);
      blendPose(out, tmpD, out, smoothstep(L.fade));
    }
    if (cw > 0) {
      evalCrouch(tmpD);
      blendPose(out, out, tmpD, cw);
    }
    applyHold(out, 1 - cw);
  }

  /** W-08d: the carry pose over a locomotion pose (per arm, per bone; × k, e.g. 1 − the crouch weight). */
  function applyHold(p, k) {
    const ho = A.hold;
    const w = ho.w * k;
    if (!ho.clip || w <= 0) return;
    if (!ho.clipL) {
      sampleClip(lib.get(ho.clip), 0, tmpC);
      A.stats.sampled++;
    }
    for (const s of ['l', 'r']) {
      if (!ho.sides[s]) continue;
      // W-17b: the left arm may carry its own clip (`hold.clipL`: a shield on the arm) — one sample per side then
      if (ho.clipL) {
        sampleClip(lib.get(s === 'l' ? ho.clipL : ho.clip), 0, tmpC);
        A.stats.sampled++;
      }
      const bones = HOLD_BONES[s];
      const ws = (ho.weights && ho.weights[s]) || HOLD_WEIGHTS[s]; // W-17a: a carry may bring its own (the shouldered greatsword)
      for (let i = 0; i < 4; i++) {
        const b = bones[i] * 4;
        quatSlerp(p, b, p, b, tmpC, b, ws[i] * w);
      }
    }
  }

  /** How much of the final pose is locomotion (the base slots' weights). */
  function locoWeight() {
    const a = cur.kind === 'loco' ? cur.w : 0;
    const b = prev.kind === 'loco' ? 1 - cur.w : 0;
    return Math.min(1, a + b);
  }

  /** W-08d: acceleration lean, stop dip, turn bank and turn lead over the locomotion (anim.dyn.on). */
  function dynamics(dt) {
    const dy = A.dyn;
    const L = locoState;
    const wl = locoWeight();
    const v = Math.abs(L.speed);
    if (dt) {
      if (wl > 0) {
        const a = v - dy.vPrev;
        dy.leanV += a * DYN.kick * (a < 0 ? DYN.brake : 1);
        if (a < -0.05) A.hipKick(0, a * DYN.dip, 0);
        const om = L.yawRate * 60;
        const full = v >= 5 ? DYN.bankMaxSprint : DYN.bankMax;
        const lim = full * Math.min(1, v / DYN.bankFullV);
        const tgt = -clamp(Math.atan((v * om) / 9.81) / DEG, -lim, lim);
        dy.bank += (tgt - dy.bank) * (Math.abs(tgt) > Math.abs(dy.bank) ? DYN.bankIn : DYN.bankOut);
        const lt = !L.strafe && v > 0.3 ? clamp((((L.dir % 360) + 540) % 360) - 180, -60, 60) * DYN.lead : 0;
        dy.lead += (clamp(lt, -DYN.leadMax, DYN.leadMax) - dy.lead) * DYN.leadEase;
      } else {
        dy.bank *= 1 - DYN.bankOut;
        dy.lead *= 1 - DYN.leadEase;
      }
      dy.vPrev = v;
      dy.leanV += -DYN.k * dy.lean - DYN.d * dy.leanV;
      dy.lean = clamp(dy.lean + dy.leanV, DYN.leanMin, DYN.leanMax);
    }
    if (wl <= 0) return;
    const lean = dy.lean * wl;
    const bank = dy.bank * wl;
    const lead = dy.lead * wl;
    if (lean) {
      rotBone(BONE.spine, 1, 0, 0, lean * 0.3);
      rotBone(BONE.spine2, 1, 0, 0, lean * 0.35);
      rotBone(BONE.chest, 1, 0, 0, lean * 0.35);
      rotBone(BONE.head, 1, 0, 0, -lean * 0.4);
    }
    if (bank) {
      rotBone(BONE.spine, 0, 0, 1, bank * 0.35);
      rotBone(BONE.spine2, 0, 0, 1, bank * 0.35);
      rotBone(BONE.chest, 0, 0, 1, bank * 0.3);
      rotBone(BONE.head, 0, 0, 1, -bank * 0.4);
    }
    if (lead) {
      rotBone(BONE.spine, 0, 1, 0, lead * 0.2);
      rotBone(BONE.spine2, 0, 1, 0, lead * 0.25);
      rotBone(BONE.chest, 0, 1, 0, lead * 0.25);
      rotBone(BONE.head, 0, 1, 0, lead * 0.4);
    }
  }

  function blendPose(out, a, b, w) {
    if (w <= 0) {
      if (out !== a) out.set(a);
      return;
    }
    if (w >= 1) {
      out.set(b);
      return;
    }
    for (let i = 0; i < BONE_COUNT; i++) quatNlerp(out, i * 4, a, i * 4, b, i * 4, w);
    for (let k = 0; k < 3; k++) out[HIPS_T + k] = a[HIPS_T + k] + (b[HIPS_T + k] - a[HIPS_T + k]) * w;
  }

  /** pose ← pose · (ref⁻¹ · add)^w per bone; hips offset += (add − ref) · w. */
  function addPose(p, ref, add, w) {
    if (w <= 0) return;
    for (let b = 1; b < BONE_COUNT; b++) {
      quatInv(Q, 0, ref, b * 4);
      quatMul(Q, 0, Q, 0, add, b * 4);
      Q[4] = 0;
      Q[5] = 0;
      Q[6] = 0;
      Q[7] = 1;
      quatSlerp(Q, 0, Q, 4, Q, 0, w);
      quatMul(p, b * 4, p, b * 4, Q, 0);
    }
    for (let k = 0; k < 3; k++) p[HIPS_T + k] += (add[HIPS_T + k] - ref[HIPS_T + k]) * w;
  }

  function rotBone(b, ax, ay, az, deg) {
    quatAxisAngle(Q, 0, ax, ay, az, deg * DEG);
    quatMul(pose, b * 4, pose, b * 4, Q, 0);
  }

  function procedural(dt, frozen) {
    if (A.dyn.on) dynamics(dt);
    // breathing: a slow chest/spine pitch and a clavicle lift (amount 0..1; rate rises after exertion)
    const br = A.breath;
    if (dt) br.phase += (br.rate * dt) / 240; // 4 s per breath at rate 1
    if (br.amount > 0) {
      const s = Math.sin(br.phase * Math.PI * 2);
      const a = br.amount;
      rotBone(BONE.spine2, 1, 0, 0, -0.6 * s * a);
      rotBone(BONE.chest, 1, 0, 0, -0.9 * s * a);
      rotBone(BONE.neck, 1, 0, 0, 0.9 * s * a);
      rotBone(BONE.clavicle_l, 0, 0, 1, 0.8 * s * a);
      rotBone(BONE.clavicle_r, 0, 0, 1, -0.8 * s * a);
    }
    // hip spring: damped oscillator on the hips offset (impulses from hipKick)
    const sp = A.spring;
    if (dt) {
      sp.vx += -sp.k * sp.x - sp.d * sp.vx;
      sp.vy += -sp.k * sp.y - sp.d * sp.vy;
      sp.vz += -sp.k * sp.z - sp.d * sp.vz;
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.z += sp.vz;
    }
    pose[HIPS_T] += sp.x;
    pose[HIPS_T + 1] += sp.y;
    pose[HIPS_T + 2] += sp.z;
    if (sp.z || sp.y) rotBone(BONE.spine, 1, 0, 0, clamp(sp.z * 120, -6, 6));
    // weapon tremble during hitstop: a fast alternating twitch of the weapon hand and forearm
    const tr = A.tremble;
    if (frozen && tr.on) {
      const sgn = A.frozen % 2 === 0 ? 1 : -1;
      rotBone(BONE.hand_r, 1, 0, 0, tr.amp * sgn);
      rotBone(BONE.hand_r, 0, 0, 1, tr.amp * 0.6 * -sgn);
      rotBone(BONE.lowerarm_r, 1, 0, 0, tr.amp * 0.4 * sgn);
      rotBone(BONE.hand_l, 1, 0, 0, tr.amp * 0.5 * -sgn);
      // W-10c (K-42): the tremble reads from the game camera too — it is TREMOR.scale × larger and mostly sideways
      // to the blow (along the blow it moved away from a camera behind the attacker, where nobody saw it)
      const c = ((tr.shakeCm * TREMOR.scale) / 100) * sgn;
      const dx = tr.shakeDir[0];
      const dz = tr.shakeDir[1];
      A.shakeOffset[0] = (dx * TREMOR.along - dz * TREMOR.side) * c;
      A.shakeOffset[1] = (dz * TREMOR.along + dx * TREMOR.side) * c;
    } else {
      A.shakeOffset[0] = 0;
      A.shakeOffset[1] = 0;
    }
    // head look-at, eased weight
    const lk = A.look;
    if (dt) lk.w = clamp(lk.w + (lk.on ? lk.speed : -lk.speed), 0, 1);
    if (lk.w > 0) lookAt(rig, pose, lk.x, lk.y, lk.z, { maxDeg: lk.maxDeg, weight: smoothstep(lk.w) });
    // W-10b layers (hit jolt, stumble, physical fall, swing momentum)
    const ls = A.layers;
    for (let i = 0; i < ls.length; i++) ls[i](pose, dt, frozen, A);
  }

  const twistBones = (p) => applyTwist(rig, p);

  return A;
}

const TQ = new Float32Array(4);
/** Forearm twist bones take `factor` (40 %) of the hand's twist about the forearm axis (TERV 7.5/1). */
const SIDES = ['l', 'r'];
export function applyTwist(rig, p) {
  for (let k = 0; k < 2; k++) {
    const t = rig.twist[SIDES[k]];
    const hb = BONE[t.driver];
    const tb = BONE[t.bone];
    const ang = quatTwist(TQ, 0, p, hb * 4, t.axis[0], t.axis[1], t.axis[2]);
    quatAxisAngle(p, tb * 4, t.axis[0], t.axis[1], t.axis[2], ang * t.factor);
  }
  return p;
}
