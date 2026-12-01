// The one dynamic shadow map (TERV 7.1, D-24): sun or moon, 2048², an orthographic box of 30 m ("medium") / 40 m
// ("high") in front of the camera, texel-snapped so the shadow edges do not crawl when the camera moves.
//
// It uses three's own DirectionalLight shadow with PCFShadowMap: in r186 that is exactly the planned filter — a depth
// texture with hardware comparison (sampler2DShadow, bilinear) and 5 taps on a rotated Vogel disk. Two edits to the
// shared shader chunk (made once, before the first program compiles):
// - the dynamic shadow fades out over the last 10 % of the box (no hard edge where the baked G/B channel of the light
//   map takes over, W-11 / W-16);
// - the tap count is a compile-time constant SOULS_PCF_TAPS (5, or 3 as the G3 fallback: setPcfTaps(3) before warm-up).
// Outside the box the PCF does not run at all (three's frustum test is a branch).
//
// Tier switches stay uniform-only (no program change, firstuse = 0): the light keeps castShadow = true; "off" stops
// rendering the map and moves the box far below the world, so every receiver fails the frustum test (no texture
// fetch, shadow = 1). Only objects with castShadow = true are drawn into the map — systems set it for dynamic and near
// things only (the saucer stone never casts, TERV 3.x / GM 2.3).
//
//   const sh = ctx.core.pipeline.shadows;
//   sh.attach(sunLight);                     // the W-12 sun/moon DirectionalLight (castShadow is set here); the light
//                                            // must sit at the scene root: its position/target are set every frame
//   sh.setDirection(dirTowardsLight);        // optional; else the light's position − target at attach time
//   sh.stats → { draws, ms (GPU, when timed), extent, texelCm }
import * as THREE from 'three';

let pcfTaps = 5;
let chunkPatched = false;

/** Patches three's PCF shadow chunk (edge fade + tap count). Idempotent; must run before the first compile. */
export function patchShadowChunk(taps = pcfTaps) {
  pcfTaps = taps === 3 ? 3 : 5;
  const C = THREE.ShaderChunk;
  let src = C.shadowmap_pars_fragment;
  if (!chunkPatched) {
    const sum5 = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/;
    if (!sum5.test(src)) {
      console.warn('shadows: three shadow chunk changed, edge fade / tap count not applied');
      return false;
    }
    src = src.replace(sum5, [
      '#if SOULS_PCF_TAPS == 3',
      'shadow = (',
      '  texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 3, phi ) * radius, shadowCoord.z ) ) +',
      '  texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 3, phi ) * radius, shadowCoord.z ) ) +',
      '  texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 3, phi ) * radius, shadowCoord.z ) )',
      ') * ( 1.0 / 3.0 );',
      '#else',
      'shadow = (',
      ...[0, 1, 2, 3, 4].map((i) => `  texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z ) )${i < 4 ? ' +' : ''}`),
      ') * 0.2;',
      '#endif',
      // soft end of the dynamic box (the last 10 % on each side)
      'vec2 soulsEdge = abs( shadowCoord.xy * 2.0 - 1.0 );',
      'shadow = mix( shadow, 1.0, smoothstep( 0.9, 1.0, max( soulsEdge.x, soulsEdge.y ) ) );',
    ].join('\n'));
    src = `#ifndef SOULS_PCF_TAPS\n#define SOULS_PCF_TAPS ${pcfTaps}\n#endif\n${src}`;
    chunkPatched = true;
  } else {
    src = src.replace(/#define SOULS_PCF_TAPS \d/, `#define SOULS_PCF_TAPS ${pcfTaps}`);
  }
  C.shadowmap_pars_fragment = src;
  return true;
}

/** The G3 fallback: 3 taps instead of 5. Only before the programs compile (start-up), never mid-game. */
export function setPcfTaps(n) {
  return patchShadowChunk(n);
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _c = new THREE.Vector3();
const _f = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const UP_Z = new THREE.Vector3(0, 0, 1);

/**
 * The texel-snapped box centre (pure math, exported for the unit test). Builds the same basis as three's lookAt for the
 * shadow camera (z = towards the light, x = up × z, y = z × x) and rounds the centre's x/y in that basis to whole
 * texels, so a moving camera shifts the shadow map by whole texels only.
 */
export function snapCentre(centre, dirToLight, extent, size, out = new THREE.Vector3(), up = null) {
  _z.copy(dirToLight).normalize();
  const u = up || (Math.abs(_z.y) > 0.999 ? UP_Z : UP);
  _x.crossVectors(u, _z).normalize();
  _y.crossVectors(_z, _x);
  const texel = extent / size;
  const a = centre.dot(_x);
  const b = centre.dot(_y);
  const da = Math.round(a / texel) * texel - a;
  const db = Math.round(b / texel) * texel - b;
  return out.copy(centre).addScaledVector(_x, da).addScaledVector(_y, db);
}

export function createShadows(renderer) {
  patchShadowChunk();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The pipeline renders the map only when the box is on (needsUpdate per frame).
  renderer.shadowMap.autoUpdate = false;

  let light = null;
  const dir = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
  let dirSet = false;
  let on = true;
  let extent = 30;
  let size = 2048;
  let warmed = false;
  /** Depth of the box along the light (metres): casters up to this far "above" the centre are captured. */
  const DEPTH = 60;
  const stats = { draws: 0, ms: null, extent, size, texelCm: 0, on };

  function configure() {
    if (!light) return;
    const sh = light.shadow;
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size);
      sh.map?.dispose();
      sh.map = null;
    }
    const cam = sh.camera;
    const h = extent / 2;
    cam.left = -h;
    cam.right = h;
    cam.top = h;
    cam.bottom = -h;
    cam.near = 0.5;
    cam.far = DEPTH * 2;
    cam.updateProjectionMatrix();
    // radius in texels of the Vogel disk: ~1.5 texels → soft but tight contact shadows at 1.5 cm texels
    sh.radius = 1.5;
    // bias in normalised depth (120 m range): ~1.2 cm; plus a normal offset of 2 cm for grazing light
    sh.bias = -0.0001;
    sh.normalBias = 0.02;
    stats.extent = extent;
    stats.size = size;
    stats.texelCm = +((extent / size) * 100).toFixed(2);
  }

  const api = {
    stats,
    get light() {
      return light;
    },
    get on() {
      return on;
    },
    /** Uses this DirectionalLight for the dynamic shadow (W-12's sun / moon). */
    attach(l) {
      if (light === l) return;
      light = l;
      light.castShadow = true;
      if (!dirSet) {
        dir.subVectors(light.position, light.target.position);
        if (dir.lengthSq() < 1e-6) dir.set(-0.45, 0.8, 0.4);
        dir.normalize();
      }
      configure();
    },
    /** Finds the first shadow-casting DirectionalLight of a scene when none is attached (scenes from other items). */
    autoAttach(scene) {
      if (light) return light;
      let found = null;
      scene.traverse((o) => {
        if (!found && o.isDirectionalLight && o.castShadow) found = o;
      });
      if (found) api.attach(found);
      return found;
    },
    /** The direction towards the light (sun or moon), world space. */
    setDirection(v) {
      dir.copy(v).normalize();
      dirSet = true;
    },
    /** Tier settings: { on, size, extent }. No program changes. */
    setTier({ on: nextOn = true, size: nextSize = 2048, extent: nextExtent = 30 } = {}) {
      on = nextOn;
      size = nextSize;
      extent = nextExtent;
      stats.on = on;
      configure();
    },
    /**
     * Places the box for this frame (before the scene pass) and tells three whether to render the map. The box sits
     * ahead of the camera on the ground plane: the camera at ~20 % from the back edge, so the 30 m box covers ~24 m
     * in front (the fog hides the rest; beyond it the baked shadow).
     */
    update(camera) {
      if (!light) return false;
      // Always render the map once (warm-up of the depth programs, also for a game that starts on "low").
      const render = on || !warmed;
      renderer.shadowMap.needsUpdate = render;
      if (on || !warmed) {
        camera.getWorldDirection(_f);
        _f.y = 0;
        if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1);
        _f.normalize();
        camera.getWorldPosition(_c);
        _c.addScaledVector(_f, extent * 0.3);
        snapCentre(_c, dir, extent, size, _c);
      } else {
        // far below the world: every receiver's shadow coordinate is outside the box → no PCF fetch, shadow = 1
        _c.set(0, -1e5, 0);
      }
      if (Math.abs(dir.y) > 0.999) light.shadow.camera.up.copy(UP_Z);
      else light.shadow.camera.up.copy(UP);
      light.target.position.copy(_c);
      light.position.copy(_c).addScaledVector(dir, DEPTH);
      light.updateMatrixWorld();
      // the target need not be in the scene: its matrix is kept here
      light.target.updateMatrixWorld();
      // three updates the shadow matrix only when it renders the map: keep it current when the map is skipped
      if (!render) light.shadow.updateMatrices(light);
      warmed = true;
      return render;
    },
  };
  return api;
}
