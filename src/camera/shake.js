// Camera trauma shake and FOV punch (TERV 4.9, JK-19; the W-10 hit-feel item drives them).
//
// Trauma ∈ [0, 1]: events add to it, it decays linearly at 1.6/s; the visible shake is trauma² × max, from Perlin noise
// at 18 Hz: up to 0.12 m offset, 1.2° yaw / pitch, 0.8° roll. Under lock-on the rig turns the shake into a rotation
// about the camera → target line (the target does not move on the screen). FOV punch: dealt heavy / charged −1.5° in
// 4 f, back in 10 f (ease-out), critical −3°. Both scale with the shake slider (settings.core.shake, 0…1, default 0.7
// — D-39); 0 turns both off. Advanced per simulation step (frame-exact, deterministic: the noise runs on step time).
// W-10c (K-42): the directional KICK — a short eased rotation of the view along a blow (pitch / yaw / roll in
// degrees, `inF` frames in, `outF` frames out with an ease-out), unlike the trauma noise it has a direction; it is
// scaled by the same slider (0 = off). The hit-feel director (src/combat/hit.js) sends it ('camera:kick').
import { SHAKE } from './config.js';
import { clamp, perlin1 } from './cmath.js';

const STEP_S = 1 / 60;
const D2R = Math.PI / 180;

export function createShake() {
  let trauma = 0;
  let t = 0; // noise time (s), advances per step
  // FOV punch: the deepest active punch drives the curve.
  let punchDeg = 0;
  let punchFrame = -1; // frames since the punch started (−1 = none)

  const out = {
    // read after step(): metres / radians / degrees, already scaled by trauma² × slider
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fovAdd: 0, amount: 0,
    // W-10c: the kick's rotation (radians, scaled by the slider), applied on top of the shake by the rig
    kickPitch: 0, kickYaw: 0, kickRoll: 0, kicking: false,
  };
  // W-10c: the running kick (degrees at its peak; frame −1 = none)
  const kick = { pitch: 0, yaw: 0, roll: 0, inF: 2, outF: 9, f: -1 };
  /** The kick envelope 0 … 1 at frame f: linear in over inF, ease-out (quadratic) back over outF. */
  function kickEnv(f) {
    if (f < 0) return 0;
    if (f < kick.inF) return (f + 1) / kick.inF;
    const g = (f - kick.inF + 1) / kick.outF;
    return g >= 1 ? 0 : (1 - g) * (1 - g);
  }

  /** FOV offset (degrees) of a punch `deg` at frame f of its curve. */
  function punchAt(deg, f) {
    if (f < 0) return 0;
    if (f <= SHAKE.punchInFrames) return deg * (f / SHAKE.punchInFrames);
    const g = (f - SHAKE.punchInFrames) / SHAKE.punchOutFrames;
    if (g >= 1) return 0;
    const e = 1 - (1 - g) * (1 - g); // ease-out back to 0
    return deg * (1 - e);
  }

  const api = {
    out,
    get trauma() {
      return trauma;
    },
    /** Adds trauma (clamped to 1). */
    add(amount) {
      if (amount > 0) trauma = Math.min(1, trauma + amount);
      return trauma;
    },
    /** Adds the trauma of an event kind (SHAKE.add: dealtLight … stanceBreak). */
    addKind(kind) {
      const a = SHAKE.add[kind];
      if (a === undefined) throw new Error(`shake: unknown trauma kind ${kind}`);
      return api.add(a);
    },
    /** Enemy ground slam at distance d (m): 0.6 at 0 m → 0 at 12 m. */
    addSlam(d) {
      return api.add(SHAKE.slamNear * clamp(1 - d / SHAKE.slamFar, 0, 1));
    },
    /** FOV punch: kind 'heavy' | 'charged' | 'critical', or degrees (negative = narrower). */
    punch(kindOrDeg) {
      const deg = typeof kindOrDeg === 'number' ? kindOrDeg : SHAKE.punch[kindOrDeg];
      if (deg === undefined) throw new Error(`shake: unknown punch ${kindOrDeg}`);
      // A new punch replaces a weaker running one (the current offset is never made shallower).
      const cur = punchAt(punchDeg, punchFrame);
      if (punchFrame < 0 || Math.abs(deg) >= Math.abs(cur)) {
        punchDeg = deg;
        // start where the running curve is, so the FOV never jumps
        punchFrame = cur !== 0 && Math.abs(deg) > 0 ? Math.round((cur / deg) * SHAKE.punchInFrames) : 0;
      }
    },
    /**
     * W-10c: a directional kick (degrees; + pitch = the view tips up, + yaw = turns left, + roll = rolls left).
     * A new kick replaces the running one when it is at least as strong as what is left of it; a weaker one is added
     * to the remainder (clamped to the stronger peak), so a chain of light hits never stacks into a big swing.
     */
    kick(pitchDeg, yawDeg, rollDeg = 0, inF = 2, outF = 9) {
      const left = kickEnv(kick.f);
      const curMag = Math.hypot(kick.pitch, kick.yaw, kick.roll) * left;
      const mag = Math.hypot(pitchDeg, yawDeg, rollDeg);
      if (kick.f < 0 || mag >= curMag) {
        kick.pitch = pitchDeg;
        kick.yaw = yawDeg;
        kick.roll = rollDeg;
      } else {
        // remainder + the new one, its size clamped to the remainder's (the stronger) magnitude
        const p = kick.pitch * left + pitchDeg;
        const y = kick.yaw * left + yawDeg;
        const r = kick.roll * left + rollDeg;
        const k = Math.min(1, curMag / Math.max(1e-6, Math.hypot(p, y, r)));
        kick.pitch = p * k;
        kick.yaw = y * k;
        kick.roll = r * k;
      }
      kick.inF = Math.max(1, inF | 0);
      kick.outF = Math.max(1, outF | 0);
      kick.f = 0;
    },
    reset() {
      kick.f = -1;
      trauma = 0;
      punchFrame = -1;
      punchDeg = 0;
    },
    /** One simulation step. `scale` = the shake slider (0…1). */
    step(scale) {
      t += STEP_S;
      if (punchFrame >= 0) {
        punchFrame++;
        if (punchFrame > SHAKE.punchInFrames + SHAKE.punchOutFrames) punchFrame = -1;
      }
      const a = trauma * trauma * scale;
      out.amount = a;
      if (a > 0) {
        const f = t * SHAKE.noiseHz;
        out.x = clamp(perlin1(f, 11), -1, 1) * SHAKE.maxPos * a;
        out.y = clamp(perlin1(f, 23), -1, 1) * SHAKE.maxPos * a;
        out.z = clamp(perlin1(f, 37), -1, 1) * SHAKE.maxPos * a;
        out.yaw = clamp(perlin1(f, 41), -1, 1) * SHAKE.maxYawPitchDeg * D2R * a;
        out.pitch = clamp(perlin1(f, 53), -1, 1) * SHAKE.maxYawPitchDeg * D2R * a;
        out.roll = clamp(perlin1(f, 67), -1, 1) * SHAKE.maxRollDeg * D2R * a;
      } else {
        out.x = out.y = out.z = out.yaw = out.pitch = out.roll = 0;
      }
      out.fovAdd = punchFrame >= 0 ? punchAt(punchDeg, punchFrame) * scale : 0;
      // W-10c: the kick (visible on the step it was sent: frame 0 of its envelope)
      const ke = kickEnv(kick.f) * scale;
      out.kicking = ke > 0;
      out.kickPitch = kick.pitch * D2R * ke;
      out.kickYaw = kick.yaw * D2R * ke;
      out.kickRoll = kick.roll * D2R * ke;
      if (kick.f >= 0) {
        kick.f++;
        if (kick.f >= kick.inF + kick.outF) kick.f = -1;
      }
      // linear decay after this step's sample (an event's trauma is visible on the step it was added)
      trauma = Math.max(0, trauma - SHAKE.decayPerS * STEP_S);
      return out;
    },
    /** For QA: the punch curve value (unscaled) at frame f of a punch of `deg`. */
    punchAt,
    /** For QA: the kick envelope (0 … 1) at frame f of the running kick's timing. */
    kickEnv,
  };
  return api;
}
