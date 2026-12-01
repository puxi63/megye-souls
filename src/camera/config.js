// Every camera, lock-on, shake and FOV-punch value of TERV 4.8 / 4.9 (+ JK-14, JK-19, JK-20b) in one table. The code
// reads only from here; QA (qa/camera/unit.mjs) checks these numbers against the plan. Angles in degrees, distances in
// metres, times in frames (60 Hz) unless the name says _S (seconds).

export const CAMERA = Object.freeze({
  // --- the free orbit (4.8) ---
  pivotHeight: 1.45, //            above the feet (hobbit: 0.95, set per subject)
  pivotHeightHobbit: 0.95,
  sideOffset: 0, //                souls centre, also under lock-on
  basePitch: -10, //               default pitch (negative = looking down, camera above the pivot)
  pitchMin: -60,
  pitchMax: 40,
  // distance and vertical FOV derive from the pitch (piecewise linear between these anchors, clamped outside)
  pitchCurve: Object.freeze([
    Object.freeze({ pitch: -45, dist: 4.8, fov: 52 }),
    Object.freeze({ pitch: -10, dist: 4.2, fov: 55 }),
    Object.freeze({ pitch: 30, dist: 3.0, fov: 62 }),
  ]),
  recenterFrames: 8, //            R3 / lock-on press without a target: behind the character in 8 f
  nearOutside: 0.1, //             camera.near outside tunnels (JK-14 modified: 24-bit depth at 300 m)
  nearTunnel: 0.05, //             camera.near only in tunnel mode
  far: 600,

  // --- collision (4.8) ---
  sphereRadius: 0.25, //           sphere sweep from the pivot
  outTime_S: 0.3, //               coming in: 1 frame; going out: 0.3 s
  whiskerDeg: Object.freeze([25, 50]), // side rays ±25°, ±50°; the player's own rotation wins
  whiskerSteerDegPerS: 30, //      [interpretation] how fast the whiskers turn the free camera away from a side wall
  heroFadeDist: 0.6, //            below this the hero fades to 30 %
  heroFadeDistTunnel: 0.9, //      in tunnel mode (JK-14)
  heroFadeAlpha: 0.3,
  transparentFadeAlpha: 0.3, //    `cameraTransparent` pillars: dither to 30 %, no collision

  // --- tunnel mode (4.8, JK-14) ---
  tunnelDist: 2.6,
  tunnelPivotHeight: 1.35, //      hobbit: scaled by pivotHeight / 1.45
  tunnelBasePitch: -20,
  tunnelFovAdd: 5,
  tunnelBlend_S: 0.5,
  ceilingMargin: 0.35, //          camera height ≤ ceiling − 0.35 (from the zone data, not a raycast)
  shoulderTrigger: 1.5, //         lock-on: when the distance would be pushed below 1.5 m …
  shoulderSide: 0.45, //           … side offset 0.45 m towards the freer side,
  shoulderPitch: -28, //           pitch −28°,
  shoulderMinDist: 1.4, //         distance at least 1.4 m (where the geometry allows it)
  corridorAlign_S: 0.6, //         without lock-on: yaw eases onto the corridor axis in 0.6 s while the stick points forward

  // --- large chamber (boss, 4.8) ---
  chamberWallPitch: -25, //        near a wall under lock-on the pitch rises to −25°
  chamberWallFovAdd: 6,

  // --- lock-on camera (4.8) ---
  lockScreenY: 0.4, //             the target at 40 % of the picture height (from the top)
  lockYawSpring_S: 0.12, //        critically damped yaw spring
  giantDist: 3, //                 a close giant: < 3 m away …
  giantHeight: 3, //               … and > 3 m tall →
  giantCamDist: 4, //              camera distance 4 m,
  giantPitch: 10, //               pitch +10°

  // --- lock-on (4.8, JK-20b) ---
  lockConeDeg: 60, //              acquisition: ±60° cone around the camera's forward direction
  lockAcquireDist: 15, //          15 m
  lockScoreAngle: 0.7, //          score = 0.7 · (1 − angle / 60°) + 0.3 · (1 − dist / 15 m)
  lockScoreDist: 0.3,
  lockBreakDist: 22, //            lock breaks beyond 22 m …
  lockBreakOccluded: 120, //       … or after 2 s (120 f) hidden
  switchDist: 22, //               switch candidates: visible targets within 22 m
  switchSectorDeg: 45, //          within ±45° of the flick direction on the screen, the nearest on the screen
  switchMinFrames: 10, //          at least 10 f between two switches
  autoSwitchDist: 10, //           automatic switch ONLY when the target dies: the best score within 10 m (can be turned off)
  lowTargetHeight: 0.6, //         low (crawling hand) and ceiling targets: lock point = capsule centre
  chestFraction: 0.72, //          [interpretation] lock point of an ordinary target: feet + 0.72 · height (chest)
});

export const SHAKE = Object.freeze({
  // trauma ∈ [0, 1], linear decay, visible shake = trauma² × max, Perlin noise (4.9)
  decayPerS: 1.6,
  noiseHz: 18,
  maxPos: 0.12, //                 m
  maxYawPitchDeg: 1.2,
  maxRollDeg: 0.8,
  // trauma added per event
  add: Object.freeze({
    dealtLight: 0.12,
    dealtHeavy: 0.25,
    dealtCharged: 0.4,
    critical: 0.5,
    takenLight: 0.3,
    takenHeavy: 0.55,
    stanceBreak: 0.35,
  }),
  slamNear: 0.6, //                enemy ground slam: 0.6 at 0 m …
  slamFar: 12, //                  … 0 at 12 m
  // FOV punch (JK-19): dealt heavy / charged −1.5° in 4 f, back in 10 f (ease-out); critical −3°
  punch: Object.freeze({ heavy: -1.5, charged: -1.5, critical: -3 }),
  punchInFrames: 4,
  punchOutFrames: 10,
});

/** Zone tags that switch the camera into tunnel mode (W-16 tags its corridors, crawlways and the small chamber). */
export const TUNNEL_TAGS = Object.freeze(['corridor', 'tunnel', 'smallChamber']);
/** Zone tag of the large (boss) chamber: wall pitch / FOV under lock-on. */
export const BIG_CHAMBER_TAG = 'bigChamber';

export const DEG = Math.PI / 180;

/** Distance and FOV of the free orbit at a pitch (degrees), from CAMERA.pitchCurve. Writes { dist, fov } to out. */
export function pitchCurveAt(pitchDeg, out = {}) {
  const c = CAMERA.pitchCurve;
  if (pitchDeg <= c[0].pitch) {
    out.dist = c[0].dist;
    out.fov = c[0].fov;
    return out;
  }
  for (let i = 1; i < c.length; i++) {
    if (pitchDeg <= c[i].pitch) {
      const t = (pitchDeg - c[i - 1].pitch) / (c[i].pitch - c[i - 1].pitch);
      out.dist = c[i - 1].dist + (c[i].dist - c[i - 1].dist) * t;
      out.fov = c[i - 1].fov + (c[i].fov - c[i - 1].fov) * t;
      return out;
    }
  }
  const l = c[c.length - 1];
  out.dist = l.dist;
  out.fov = l.fov;
  return out;
}

/**
 * Lock-on score of a candidate (4.8): angle in degrees from the camera's forward direction, dist in metres. The 3/4
 * camera (W-29) passes its own cone and range (TOPDOWN.lockConeDeg / lockAcquireDist).
 */
export function lockScore(angleDeg, dist, coneDeg = CAMERA.lockConeDeg, acquireDist = CAMERA.lockAcquireDist) {
  return CAMERA.lockScoreAngle * (1 - angleDeg / coneDeg) + CAMERA.lockScoreDist * (1 - dist / acquireDist);
}

// ------------------------------------------------------------------------------------------------------------------
// W-29: the high fixed 3/4 camera (TERV-2 1.2). Every number of the mode is here; the per-place yaw, distance and
// interior rules come from the camera volumes (src/data/camera-volumes.js). Angles in degrees, distances in metres.
export const TOPDOWN = Object.freeze({
  // --- the base pose outside
  pivot: 1.0, //                   the focus point above the feet
  // TERV-2 1.2 says 16 m; the W-PROTO notes found the figures small at 16 m. 14 m makes every figure 16/14 = 1.14×
  // taller on the screen (the hero: 12 % → 14 % of the picture height) and still shows ≈ 15 × 11 m of ground (wider
  // with the fight distance). Data, so the playtest can retune it.
  dist: 14,
  pitch: -50, //                   negative = looking down
  fov: 34, //                      vertical
  near: 0.5,
  screenY: 0.55, //                the hero at 55 % of the picture height from the top (more room in front)
  follow_S: 0.16, //               focus smoothing (time constant)
  followY_S: 0.27, //              vertical focus smoothing (steps, jumps)
  // --- fight / lock-on framing
  distFight: 20, //                TERV-2: 20 m in a fight (the whole group in the picture; the 14 m base is for walking)
  fightFitX: 0.9, //               … more (up to distFightMax) while the lock-on target's chest is outside
  fightFitY: 0.85, //              … these NDC bounds of the frame
  distFightMax: 26, //            (a target 9 m away and 5 m up the Z02 slope needed ~25 m)
  fightRatioInterior: 1.25, //     inside: the interior distance × 1.25 (11 → 13.75 m), no fitting
  fightFarDist: 8, //              a lock-on target beyond 8 m …
  fightActive: 3, //               … or at least 3 enemies in combat within fightRadius
  fightRadius: 25,
  bigHeight: 3, //                 a big target (troll, mounted Rider) …
  bigExtra: 2, //                  … +2 m
  dist_S: 0.6, //                  distance blend (≈ settles in 0.6 s)
  midK: 0.42, //                   the frame slides this fraction of the way towards the lock-on target …
  midMax: 4.5, //                  … at most 4.5 m from the hero (proto value) …
  heroKeep: 0.5, //                … and the hero stays inside the middle half of the frame (25 % margins)
  // --- interiors (house, hobbit-hole, Hall of Fire)
  interiorDist: 11,
  interiorPitch: -58,
  wallcapHeight: 1.2, //           camera-side walls cut to a 1.2 m stub inside
  // --- volumes and transitions
  yawBlend_S: 1.0, //              ease-in-out between two volumes' yaw / distance / pitch
  volumeExit: 1.0, //              hysteresis: the current volume holds until the hero is 1 m outside it
  moveHold_S: 0.4, //              camera-relative movement keeps the old yaw this long when a transition starts
  modeBlend_S: 0.5, //             3/4 ↔ shoulder (tunnel fallback, settings switch)
  // --- peek (right stick / mouse)
  peekYaw: 30,
  peekPitch: 8,
  peekGain: 0.6, //                look input (radians per step) → peek (the mouse is fast)
  peekRelease: 8, //               steps without look input before the return starts
  peekBack_S: 1.5,
  // --- vista cameras
  vistaPitch: -15,
  vistaDur_S: 6,
  vistaBlend_S: 1.0,
  // --- lock-on acquisition in this mode (lockon.js reads them through the view)
  lockConeDeg: 70, //              around the hero's facing / the left stick, seen from above
  lockAcquireDist: 18,
  // --- shake
  rotShake: 0.35, //               the shake's rotation scaled down (14 m away a degree is a lot of ground)
  fovPunch: 0.4,
});

/** W-29: the see-through helpers of the 3/4 camera (occlusion.js, fx/xray.js, arrows.js). */
export const OCCLUSION = Object.freeze({
  // `occluder` props (hedge top, roof outside, rock rim, hill cap) inside the camera → hero capsule
  occluderRadius: 2.5,
  occluderAlpha: 0.15,
  fadeIn_S: 0.25,
  fadeOut_S: 0.4,
  // tree crowns: a wider circle round the hero (TERV: an 8 m screen circle → 4 m radius)
  crownRadius: 4,
  crownAlpha: 0.2,
  // the see-through silhouette (xray): the hero, the lock-on target, enemies within 6 m, only when really occluded
  xrayColour: 0x7fa6d9,
  xrayOpacity: 0.6,
  xrayNear: 6,
  xrayPush: 0.35, //               pulled this far towards the camera (no self-overlap: own arm behind own body)
  xrayEvery: 4, //                 occlusion rays every 4 render frames per character
  // off-screen enemy arrows
  arrowMax: 8,
  arrowDist: 30,
  arrowInset: 0.92, //             NDC of the arrow ring
  arrowSize: 0.045, //             of the picture height
  arrowIdle: 0xd8d2c4,
  arrowStartup: 0xf2c84b,
  arrowActive: 0xe0453a,
});
