// W-13f: the quadruped animator (the "wolf52" rig of assets/characters/wolf.glb — tools/wolfbake/wolfbake.mjs from the
// Quaternius CC0 wolf). Registered through src/anim/anim.js `add({ animator })` (as the crawling hand's, W-15), so the
// humanoid animator, its rig and its clip library stay untouched.
//
//   clips      assets/anims/wolf/wolf_*.json — joint-local quaternions (+ the translations the source moves) at 30 Hz,
//              sampled here at the 60 Hz step and slerped between samples (createWolfClips: one store per page).
//   base       one clip at a time (play: blend frames, a playback rate, an optional time WARP — piecewise-linear
//              [game frame, clip frame] pairs: an attack row's S / A / R stretched onto the clip's own wind-up, contact
//              and recovery; a reversed warp plays it backwards), cross-faded from the pose it replaces.
//   locomotion idle ↔ walk ↔ gallop by the ground speed: walk and gallop share one normalised stride phase (no foot
//              pops while the blend moves), the stride length is blended too, so the paws roughly keep pace.
//   overlay    a short partial clip over the base (the hit reacts) with a sine envelope (playAdditive).
//   procedural the crouch (the lunge's telegraph and the stalk: the body lowered, the head pulled down — `ctl.crouch`
//              0..1, eased), the head's look towards a target (`ctl.look` rad, the neck chain), the ground pitch on a
//              slope (`ctl.pitch` rad, the root joint), the sink into the ground after death (`ctl.sink` m), the
//              hitstop freeze + shake (freeze()).
//   events     the clips' foot events go out through anim.onEvent (the step sounds); every one-shot clip's end is
//              reported in anim.state (kind 'clip' → 'loco' when it ends, unless held).
// The humanoid names the shared actor code plays (enemy.js: 'hit_front', 'hit_knockdown', 'getup', 'death', …) are
// mapped onto the wolf's clips (ALIAS); unknown names are ignored.
//
// Pure: no three (the bones are written through their .quaternion / .position), no allocation per step. node QA runs it
// on a fake skeleton (qa/enemies/wolves.mjs).

/** The shipped clip names (tools/wolfbake/wolfbake.mjs CLIPS). */
export const WOLF_CLIPS = Object.freeze(['wolf_idle', 'wolf_idle2', 'wolf_headlow', 'wolf_eat', 'wolf_walk', 'wolf_gallop', 'wolf_bite', 'wolf_jump', 'wolf_land', 'wolf_hit_l', 'wolf_hit_r', 'wolf_death']);

/** Animator numbers: speeds m/s, frames at 60 Hz, metres, degrees. */
export const WOLF_ANIM = Object.freeze({
  walkSpeed: 1.45, //   the walk clip's own pace (m/s at rate 1)
  gallopSpeed: 7.2, //  the gallop clip's own pace
  walkFrom: 0.12, //    below: idle
  gallopFrom: 2.4, //   walk → gallop blend from here …
  gallopFull: 4.0, //   … to here
  minRate: 0.55,
  maxRate: 1.35,
  locoBlend: 8, //      frames: a clip → locomotion
  crouchDrop: 0.11, //  the body lowered at crouch 1 (m, × the model scale)
  crouchNeck: 18, //    the neck pitched down at crouch 1 (degrees, over the 3 neck joints)
  crouchEase: 0.14, //  per step towards the target
  lookMax: 55, //       the head's look limit (degrees)
  lookEase: 0.18,
  overlayW: 0.75, //    the hit overlay's peak weight
});

/** Humanoid names of the shared actor code → the wolf's clips (+ how they are played). */
const ALIAS = Object.freeze({
  death: { name: 'wolf_death' },
  hit_front: { name: 'wolf_hit_l' },
  hit_head: { name: 'wolf_hit_r' },
  // a stance break / critical / knockdown: thrown on its side (the death clip's fall, held) …
  hit_knockdown: { name: 'wolf_death', warp: [[0, 0], [40, 40], [130, 40], [170, 0]] },
  // … and back up (the fall reversed)
  getup: { name: 'wolf_death', warp: [[0, 40], [40, 0]] },
});

/** The clip store of a page: compiled clips by name (fetched once). */
export function createWolfClips(ctx) {
  if (ctx && ctx.wolfClips) return ctx.wolfClips;
  const store = { map: new Map(), ready: null, failed: false };
  const get = (url) => (ctx && ctx.assets && ctx.assets.json ? ctx.assets.json(url) : fetch(url).then((r) => r.json()));
  store.add = (json) => {
    store.map.set(json.name, compileClip(json));
    return store;
  };
  if (ctx) {
    store.ready = Promise.all(WOLF_CLIPS.map((n) => get(`assets/anims/wolf/${n}.json`).then((j) => store.add(j)))).catch((err) => {
      store.failed = true;
      console.warn('wolf: clips not loaded', err);
    });
    ctx.wolfClips = store;
  }
  return store;
}

/** A clip JSON → { name, n, fps, frames, loop, joints: Map(name → { r: Float32Array, rn, t: Float32Array|null, tn }), marks, events }. */
export function compileClip(j) {
  const joints = new Map();
  for (const [name, arr] of Object.entries(j.r || {})) {
    joints.set(name, { r: Float32Array.from(arr), rn: arr.length / 4, t: null, tn: 0 });
  }
  for (const [name, arr] of Object.entries(j.t || {})) {
    const e = joints.get(name) || { r: null, rn: 0, t: null, tn: 0 };
    e.t = Float32Array.from(arr);
    e.tn = arr.length / 3;
    joints.set(name, e);
  }
  return { name: j.name, n: j.n, fps: j.fps, frames: j.frames, loop: !!j.loop, joints, marks: j.marks || {}, events: j.events || [] };
}

const D2R = Math.PI / 180;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The animator. character = prepareCharacter(…) of wolf.glb (character.bones: Map name → Bone with .quaternion /
 * .position), store = createWolfClips(ctx). The AI drives it through play / locomotion / anim.ctl.
 */
export function createWolfAnimator(character, actor, store, o = {}) {
  const bones = character.bones;
  const names = [...bones.keys()];
  const NB = names.length;
  const idx = new Map(names.map((n, i) => [n, i]));
  const scale = o.scale ?? 1;
  // the bind locals (the pose before we touch the bones)
  const BQ = new Float32Array(NB * 4);
  const BP = new Float32Array(NB * 3);
  names.forEach((n, i) => {
    const b = bones.get(n);
    BQ[i * 4] = b.quaternion.x;
    BQ[i * 4 + 1] = b.quaternion.y;
    BQ[i * 4 + 2] = b.quaternion.z;
    BQ[i * 4 + 3] = b.quaternion.w;
    BP[i * 3] = b.position.x;
    BP[i * 3 + 1] = b.position.y;
    BP[i * 3 + 2] = b.position.z;
  });
  // pose buffers: the output, the base clip, the previous base (cross-fade), the locomotion sources, scratch
  const mk = () => ({ q: new Float32Array(NB * 4), p: new Float32Array(NB * 3) });
  const OUT = mk();
  const CUR = mk();
  const PREV = mk();
  const TMP = mk();
  const TMP2 = mk();
  const I_ROOT = idx.get('root') ?? -1;
  const I_BODY = idx.get('Body') ?? -1;
  const NECK = ['Neck1', 'Neck2', 'Neck3'].map((n) => idx.get(n) ?? -1);
  const I_HEAD = idx.get('Head') ?? -1;

  const S = {
    clip: null, //      the base clip (compiled) or null = locomotion
    clipName: null,
    t: 0, //            game frames into the clip
    rate: 1,
    warp: null,
    loop: false,
    hold: false, //     holds its last frame (the knockdown on its side)
    blend: 0,
    blendT: 0,
    havePrev: false,
    // locomotion
    speed: 0,
    phase: 0, //        the shared stride phase 0..1
    idlePhase: 0,
    idleClip: 'wolf_idle',
    idleSwitchAt: 600,
    frame: 0,
    // overlay
    over: null,
    overT: 0,
    overW: 0,
    // freeze / hold
    frozen: 0,
    shakeCm: 0,
    shakeDir: [0, 0],
    held: false,
    // procedural (eased)
    crouch: 0,
    look: 0,
    pitch: 0,
    glift: 0,
    lastEvT: -1,
  };
  const ctl = { crouch: 0, look: 0, pitch: 0, sink: 0, lift: 0, idle: 'wolf_idle' };

  /** Samples clip c at game frame tf (warped / looped by the caller) into pose P (bind for the joints it lacks). */
  function sample(c, tf, P) {
    let u = (tf * c.fps) / 60;
    const last = c.n - 1;
    if (c.loop) {
      u %= last;
      if (u < 0) u += last;
    } else u = clamp(u, 0, last);
    const i0 = Math.floor(u);
    const i1 = Math.min(last, i0 + 1);
    const a = u - i0;
    for (let b = 0; b < NB; b++) {
      const jt = c.joints.get(names[b]);
      const qo = b * 4;
      const po = b * 3;
      if (!jt || !jt.r) {
        P.q[qo] = BQ[qo];
        P.q[qo + 1] = BQ[qo + 1];
        P.q[qo + 2] = BQ[qo + 2];
        P.q[qo + 3] = BQ[qo + 3];
      } else if (jt.rn === 1) {
        P.q[qo] = jt.r[0];
        P.q[qo + 1] = jt.r[1];
        P.q[qo + 2] = jt.r[2];
        P.q[qo + 3] = jt.r[3];
      } else nlerpInto(P.q, qo, jt.r, Math.min(i0, jt.rn - 1) * 4, jt.r, Math.min(i1, jt.rn - 1) * 4, a);
      if (!jt || !jt.t) {
        P.p[po] = BP[po];
        P.p[po + 1] = BP[po + 1];
        P.p[po + 2] = BP[po + 2];
      } else if (jt.tn === 1) {
        P.p[po] = jt.t[0];
        P.p[po + 1] = jt.t[1];
        P.p[po + 2] = jt.t[2];
      } else {
        const k0 = Math.min(i0, jt.tn - 1) * 3;
        const k1 = Math.min(i1, jt.tn - 1) * 3;
        P.p[po] = jt.t[k0] + (jt.t[k1] - jt.t[k0]) * a;
        P.p[po + 1] = jt.t[k0 + 1] + (jt.t[k1 + 1] - jt.t[k0 + 1]) * a;
        P.p[po + 2] = jt.t[k0 + 2] + (jt.t[k1 + 2] - jt.t[k0 + 2]) * a;
      }
    }
  }

  /** The clip frame of the base at game time t (the warp, the rate). */
  function clipTime(t) {
    const w = S.warp;
    if (!w) return t * S.rate;
    if (t <= w[0][0]) return w[0][1];
    for (let i = 1; i < w.length; i++) {
      if (t <= w[i][0]) {
        const a = (t - w[i - 1][0]) / Math.max(1e-6, w[i][0] - w[i - 1][0]);
        return w[i - 1][1] + (w[i][1] - w[i - 1][1]) * a;
      }
    }
    return w[w.length - 1][1];
  }
  /** The base's length in game frames. */
  function baseLength() {
    if (!S.clip) return 0;
    if (S.warp) return S.warp[S.warp.length - 1][0];
    return S.clip.frames / S.rate;
  }

  /** The locomotion pose (idle / walk / gallop by the speed) into P. */
  function locoPose(P) {
    const v = S.speed;
    const walk = store.map.get('wolf_walk');
    const gal = store.map.get('wolf_gallop');
    const idle = store.map.get(S.idleClip) || store.map.get('wolf_idle');
    if (!walk || !gal || !idle) {
      bindPose(P);
      return;
    }
    if (v < WOLF_ANIM.walkFrom) {
      sample(idle, S.idlePhase, P);
      return;
    }
    const g = clamp((v - WOLF_ANIM.gallopFrom) / (WOLF_ANIM.gallopFull - WOLF_ANIM.gallopFrom), 0, 1);
    const ph = S.phase;
    if (g <= 0) sample(walk, ph * walk.frames, P);
    else if (g >= 1) sample(gal, ph * gal.frames, P);
    else {
      sample(walk, ph * walk.frames, P);
      sample(gal, ph * gal.frames, TMP2);
      mix(P, TMP2, g);
    }
    // the low end: walk ↔ idle
    const wIdle = clamp(1 - (v - WOLF_ANIM.walkFrom) / 0.5, 0, 1);
    if (wIdle > 0) {
      sample(idle, S.idlePhase, TMP2);
      mix(P, TMP2, wIdle);
    }
  }
  function bindPose(P) {
    P.q.set(BQ);
    P.p.set(BP);
  }
  /** P = slerp(P, Q, w) per joint (nlerp, shortest way); positions lerped. */
  function mix(P, Q, w) {
    if (w <= 0) return;
    for (let b = 0; b < NB; b++) nlerpInto(P.q, b * 4, P.q, b * 4, Q.q, b * 4, w);
    for (let i = 0; i < NB * 3; i++) P.p[i] += (Q.p[i] - P.p[i]) * w;
  }

  const anim = {
    kind: 'wolf',
    rig: 'wolf52',
    deferIK: false,
    footIK: null,
    lib: null,
    S,
    ctl,
    store,
    shakeOffset: [0, 0],
    frozen: 0,
    state: { kind: 'loco', name: null, t: 0, frames: 0 },
    onEvent: null,
    get ready() {
      return store.map.size >= WOLF_CLIPS.length;
    },
    has: (name) => store.map.has(name) || !!ALIAS[name],
    clip: (name) => store.map.get(name) || null,
    /**
     * Plays a clip on the base (o: blend frames, rate, warp [[game f, clip f] …], loop, hold (keep the last frame),
     * from (start frame)). A humanoid alias is mapped; an unknown name is ignored (→ false).
     */
    play(name, o = {}) {
      const al = ALIAS[name];
      const nm = al ? al.name : name;
      const c = store.map.get(nm);
      if (!c) return false;
      // the pose being left is the cross-fade's source
      PREV.q.set(OUT.q);
      PREV.p.set(OUT.p);
      S.havePrev = S.frame > 0;
      S.clip = c;
      S.clipName = name;
      S.t = o.from || 0;
      S.rate = o.rate || 1;
      S.warp = o.warp || (al && al.warp) || null;
      S.loop = o.loop ?? c.loop;
      S.hold = !!(o.hold ?? (al && name === 'hit_knockdown'));
      S.blend = o.blend ?? 4;
      S.blendT = 0;
      S.held = false;
      S.lastEvT = -1;
      anim.state.kind = 'clip';
      anim.state.name = name;
      anim.state.t = S.t;
      anim.state.frames = baseLength();
      return true;
    },
    /** Back to locomotion (cross-fade over `frames`). */
    toLocomotion(frames = WOLF_ANIM.locoBlend) {
      if (!S.clip && !S.held) return;
      PREV.q.set(OUT.q);
      PREV.p.set(OUT.p);
      S.havePrev = true;
      S.clip = null;
      S.clipName = null;
      S.warp = null;
      S.held = false;
      S.blend = frames;
      S.blendT = 0;
      anim.state.kind = 'loco';
      anim.state.name = null;
    },
    /** The locomotion's ground speed (m/s); the direction and the combat flag of the humanoid call are not used. */
    locomotion(speed) {
      S.speed = Math.max(0, speed || 0);
    },
    playUpper() {},
    /** A short hit react over the base (the humanoid flinch names map onto the wolf's left / right reacts). */
    playAdditive(name) {
      if (!name) {
        S.over = null;
        return;
      }
      const al = ALIAS[name];
      const nm = al ? al.name : name;
      const c = store.map.get(nm);
      if (!c || c.loop) return;
      S.over = c;
      S.overT = 0;
    },
    /** The hitstop: the pose stops for `frames`, the body shakes along shakeDir by ± shakeCm. */
    freeze(frames, o = {}) {
      S.frozen = Math.max(S.frozen, frames);
      anim.frozen = S.frozen;
      S.shakeCm = o.shakeCm || 0;
      if (o.shakeDir) {
        S.shakeDir[0] = o.shakeDir[0];
        S.shakeDir[1] = o.shakeDir[1];
      }
    },
    /** Holds the current pose until the next play (the knockdown's struck pose). */
    holdPose() {
      S.held = true;
    },
    /** STEP_ORDER.anim: the clocks and the pose. */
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
      if (S.held) {
        finish();
        return;
      }
      // clocks
      const v = S.speed;
      const moving = v >= WOLF_ANIM.walkFrom;
      if (moving) {
        const g = clamp((v - WOLF_ANIM.gallopFrom) / (WOLF_ANIM.gallopFull - WOLF_ANIM.gallopFrom), 0, 1);
        const walk = store.map.get('wolf_walk');
        const gal = store.map.get('wolf_gallop');
        const lenF = walk && gal ? walk.frames + (gal.frames - walk.frames) * g : 60;
        const natural = WOLF_ANIM.walkSpeed + (WOLF_ANIM.gallopSpeed - WOLF_ANIM.walkSpeed) * g;
        const rate = clamp(v / natural, WOLF_ANIM.minRate, WOLF_ANIM.maxRate);
        S.phase = (S.phase + rate / lenF) % 1;
      }
      S.idlePhase++;
      if (S.idlePhase >= S.idleSwitchAt) {
        // an idle variant now and then (the second idle looks round)
        S.idlePhase = 0;
        S.idleClip = ctl.idle !== 'wolf_idle' ? ctl.idle : S.idleClip === 'wolf_idle' ? 'wolf_idle2' : 'wolf_idle';
        S.idleSwitchAt = S.idleClip === 'wolf_idle' ? 600 : 200;
      }
      if (ctl.idle !== 'wolf_idle' && S.idleClip !== ctl.idle) {
        S.idleClip = ctl.idle;
        S.idlePhase = 0;
      }
      // the base
      if (S.clip) {
        S.t++;
        const len = baseLength();
        if (S.t >= len) {
          if (S.loop) S.t -= len;
          else if (S.hold) S.t = len;
          else {
            anim.toLocomotion(WOLF_ANIM.locoBlend);
          }
        }
        if (S.clip) {
          anim.state.t = S.t;
          sample(S.clip, clipTime(S.t), CUR);
          // the clip's events on the step they pass
          if (anim.onEvent && S.clip.events.length) {
            const ct = Math.floor(clipTime(S.t));
            if (ct !== S.lastEvT) {
              for (const e of S.clip.events) if (e.f === ct) anim.onEvent(e);
              S.lastEvT = ct;
            }
          }
        } else locoPose(CUR);
      } else {
        locoPose(CUR);
        if (anim.onEvent && moving) {
          // the walk / gallop foot events on the shared phase
          const c = store.map.get(S.speed >= (WOLF_ANIM.gallopFrom + WOLF_ANIM.gallopFull) / 2 ? 'wolf_gallop' : 'wolf_walk');
          if (c) {
            const ct = Math.floor(S.phase * c.frames);
            if (ct !== S.lastEvT) {
              for (const e of c.events) if (e.f === ct) anim.onEvent(e);
              S.lastEvT = ct;
            }
          }
        }
      }
      OUT.q.set(CUR.q);
      OUT.p.set(CUR.p);
      // the cross-fade from the pose that was left
      if (S.havePrev && S.blendT < S.blend) {
        S.blendT++;
        const w = 1 - S.blendT / S.blend;
        mix(OUT, PREV, w * w * (3 - 2 * w));
        if (S.blendT >= S.blend) S.havePrev = false;
      }
      // the hit overlay
      if (S.over) {
        S.overT++;
        if (S.overT >= S.over.frames) S.over = null;
        else {
          sample(S.over, S.overT, TMP);
          const w = Math.sin((Math.PI * S.overT) / S.over.frames) * WOLF_ANIM.overlayW;
          mix(OUT, TMP, w);
        }
      }
      finish();
    },
    finishIK() {},
    /** Writes the pose into the bones. */
    apply(bs) {
      const B = bs || bones;
      for (let i = 0; i < NB; i++) {
        const b = B.get(names[i]);
        if (!b) continue;
        b.quaternion.set(OUTF.q[i * 4], OUTF.q[i * 4 + 1], OUTF.q[i * 4 + 2], OUTF.q[i * 4 + 3]);
        b.position.set(OUTF.p[i * 3], OUTF.p[i * 3 + 1], OUTF.p[i * 3 + 2]);
      }
    },
    /** The world position of a model-space point under the root (no bones: the actor's frame; QA / the eyeshine). */
    pointOf(lx, ly, lz, out) {
      const c = Math.cos(actor.yaw);
      const s = Math.sin(actor.yaw);
      out.x = actor.x + lx * c + lz * s;
      out.y = actor.y + ly - ctl.sink;
      out.z = actor.z - lx * s + lz * c;
      return out;
    },
    /** The final pose (QA: the quaternion / position of a joint). */
    pose: () => OUTF,
    jointIndex: (n) => idx.get(n) ?? -1,
  };

  // the final pose after the procedural layers (OUT stays the clean blend for the next cross-fade)
  const OUTF = mk();
  function finish() {
    OUTF.q.set(OUT.q);
    OUTF.p.set(OUT.p);
    S.crouch += (ctl.crouch - S.crouch) * WOLF_ANIM.crouchEase;
    S.look += (clamp(ctl.look, -WOLF_ANIM.lookMax * D2R, WOLF_ANIM.lookMax * D2R) - S.look) * WOLF_ANIM.lookEase;
    // (W-70: the wolves / wargs set ctl.pitchMax, ctl.pitchEase and ctl.groundLift — the slope fit, dogmove.js wolfGroundFit; the
    // dogs leave them unset: 0.45 and no lift, as before)
    const pm = ctl.pitchMax ?? 0.45;
    const pe = ctl.pitchEase ?? 0.15;
    S.pitch += (clamp(ctl.pitch, -pm, pm) - S.pitch) * pe;
    S.glift += ((ctl.groundLift || 0) - S.glift) * pe;
    // crouch: the body lowered (bind space is the model space for the joints under the root), the neck pitched down
    if (S.crouch > 0.001 && I_BODY >= 0) {
      OUTF.p[I_BODY * 3 + 1] -= WOLF_ANIM.crouchDrop * scale * S.crouch;
      // (about the model's +x, the wolf's left: a positive angle tips the head down)
      const a = (WOLF_ANIM.crouchNeck * D2R * S.crouch) / 3;
      for (const ni of NECK) if (ni >= 0) modelRotOnto(ni, 1, 0, 0, a);
    }
    // the head's look: a yaw about the model's up, split between the first neck joint and the head
    if (Math.abs(S.look) > 0.002 && NECK[0] >= 0) {
      const share = S.look / 2;
      modelRotOnto(NECK[0], 0, 1, 0, share);
      if (I_HEAD >= 0) modelRotOnto(I_HEAD, 0, 1, 0, share);
    }
    // the slope pitch and the death sink / a lift (the root joint)
    if (I_ROOT >= 0) {
      // (a positive pitch lifts the head: the ground rises ahead)
      OUTF.q[I_ROOT * 4] = Math.sin(-S.pitch / 2);
      OUTF.q[I_ROOT * 4 + 1] = 0;
      OUTF.q[I_ROOT * 4 + 2] = 0;
      OUTF.q[I_ROOT * 4 + 3] = Math.cos(-S.pitch / 2);
      OUTF.p[I_ROOT * 3 + 1] = ctl.lift + S.glift - ctl.sink;
    }
  }
  // a rotation about a MODEL-space axis applied to joint j (in its parent's frame: the axis is brought there through
  // the parent chain's current rotation — local' = R(inv(PQ) · axis) · local)
  const PQ = new Float32Array(4);
  const parentOf = names.map((n) => {
    const b = bones.get(n);
    return b && b.parent && idx.has(b.parent.name) ? idx.get(b.parent.name) : -1;
  });
  const CHAIN = new Int32Array(64);
  function modelRotOnto(j, x, y, z, angle) {
    PQ[0] = 0;
    PQ[1] = 0;
    PQ[2] = 0;
    PQ[3] = 1;
    let n = 0;
    for (let p = parentOf[j]; p >= 0 && n < 64; p = parentOf[p]) CHAIN[n++] = p;
    for (let i = n - 1; i >= 0; i--) mulInto(PQ, PQ, OUTF.q, CHAIN[i] * 4);
    const ax = rotInv(PQ, x, y, z);
    preRotate(OUTF.q, j * 4, ax[0], ax[1], ax[2], angle);
  }
  const AX = [0, 0, 0];
  function rotInv(q, x, y, z) {
    // rotate (x, y, z) by the conjugate of q
    const qx = -q[0];
    const qy = -q[1];
    const qz = -q[2];
    const qw = q[3];
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    AX[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    AX[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    AX[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return AX;
  }

  return anim;
}

// ---------------------------------------------------------------------------------------------- quaternion helpers
/** out[o] = nlerp(a[ai], b[bi], t) along the short way. */
function nlerpInto(out, o, a, ai, b, bi, t) {
  let bx = b[bi];
  let by = b[bi + 1];
  let bz = b[bi + 2];
  let bw = b[bi + 3];
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  if (ax * bx + ay * by + az * bz + aw * bw < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  const x = ax + (bx - ax) * t;
  const y = ay + (by - ay) * t;
  const z = az + (bz - az) * t;
  const w = aw + (bw - aw) * t;
  const l = Math.hypot(x, y, z, w) || 1;
  out[o] = x / l;
  out[o + 1] = y / l;
  out[o + 2] = z / l;
  out[o + 3] = w / l;
}
/** q[o] = axisAngle(axis, a) · q[o] (a rotation in the parent's frame, before the local one). */
function preRotate(q, o, ax, ay, az, a) {
  const l = Math.hypot(ax, ay, az) || 1;
  const s = Math.sin(a / 2) / l;
  const rx = ax * s;
  const ry = ay * s;
  const rz = az * s;
  const rw = Math.cos(a / 2);
  const x = q[o];
  const y = q[o + 1];
  const z = q[o + 2];
  const w = q[o + 3];
  q[o] = rw * x + rx * w + ry * z - rz * y;
  q[o + 1] = rw * y - rx * z + ry * w + rz * x;
  q[o + 2] = rw * z + rx * y - ry * x + rz * w;
  q[o + 3] = rw * w - rx * x - ry * y - rz * z;
}
/** out = out · q[o] (out a 4-array). */
function mulInto(out, a, q, o) {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const aw = a[3];
  const bx = q[o];
  const by = q[o + 1];
  const bz = q[o + 2];
  const bw = q[o + 3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
}
