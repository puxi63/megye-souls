// Low mist sheets (TERV 7.1: 12–24 sheets of 8 × 3 m in the valley bottoms and at the feet of the barrows; W-12).
// ONE instanced draw (alpha blended, after the opaque pass). Each sheet turns about the vertical axis to face the
// camera. The soft bottom edge is ANALYTIC (JK-25, no depth texture): the CPU gives every sheet the terrain height at
// its left end, middle and right end, the vertex shader interpolates it along the sheet, and the fragment fades the
// sheet out over the last 0.9 m above that ground line. Where a character stands in a sheet the edge is hard (barely
// visible in the fog, TERV 7.1). The sheets scroll the fog's 3D noise, fade near the camera and are fogged like the
// world. Tier: the sheet count is the instance count (no program change).
//
//   const mist = createMist(THREE, { fogUniforms, heightAt, floorAt });   // atmosphere.js creates it: atmos.mist
//   mist.update(camera, { amount, rise, colour, count, timeS });          // amount 0 → nothing is drawn
//   mist.addAnchors([[X, Z], …])   // W-16: barrow feet etc. (world metres) where sheets prefer to spawn
//
// W-35 (the 3/4 camera, the stylized style): with a fog EYE (p.eye = { x, y, z }, p.eyeW 0..1; atmosphere.js passes
// the 3/4 camera's focus) the sheets spawn in an annulus of EYE_NEAR…EYE_FAR m round the hero instead of ahead of the
// camera (which hangs 14–26 m above him), become wide low bands lying along the ground (EYE_WS × EYE_HS of the sheet),
// and fade out within EYE_CLEAR m of the hero — depth layers round the clear fight space, never over the hero. In the
// stylized style (src/fx/fxstyle.js) a sheet's alpha is posterized into flat quarter steps: flat mist cards.
import { FOG_FUNCS } from '../render/shaders/fog.glsl.js';
import { FX_FLAT, fxStylized } from './fxstyle.js';

export const MAX_SHEETS = 24;
const W = 8;
const H = 3;
/** Spawn annulus around the camera (m) and the distance beyond which a sheet respawns. */
const NEAR = 9;
const FAR = 52;
const DROP = 60;
/** W-35, the fog eye (3/4 camera): annulus round the hero (m), respawn distance, the clear core, the band shape. */
const EYE_NEAR = 12;
const EYE_FAR = 34;
const EYE_DROP = 42;
const EYE_CLEAR = [7, 12];
const EYE_WS = 1.7;
const EYE_HS = 0.55;

const VERT = /* glsl */ `
attribute vec4 aSheet;   /* centre x, base y, centre z, phase */
attribute vec4 aRight;   /* right.x, right.z, width scale, height scale */
attribute vec4 aGround;  /* ground y at left, middle, right; alpha */
uniform vec4 uMist;      /* amount, rise (m), time, - */
varying vec3 vMW;
varying vec2 vMUv;
varying float vMGround;
varying float vMAlpha;
varying float vMPhase;
void main() {
  vec3 right = vec3( aRight.x, 0.0, aRight.y );
  float x = position.x * aRight.z;
  float y = position.y * aRight.w;
  vec3 wp = vec3( aSheet.x, aSheet.y + uMist.y, aSheet.z ) + right * x + vec3( 0.0, y, 0.0 );
  float t = position.x / ${W / 2}.0;
  vMGround = t < 0.0 ? mix( aGround.y, aGround.x, - t ) : mix( aGround.y, aGround.z, t );
  vMW = wp;
  vMUv = vec2( t * 0.5 + 0.5, position.y / ${H}.0 );
  vMAlpha = aGround.w;
  vMPhase = aSheet.w;
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

const FRAG = /* glsl */ `
uniform vec4 uMist;
uniform vec4 uMistC;     /* colour.rgb (linear), - */
uniform vec4 uMistE;     /* fog eye xyz, eye weight */
varying vec3 vMW;
varying vec2 vMUv;
varying float vMGround;
varying float vMAlpha;
varying float vMPhase;
${FOG_FUNCS}
${'${FLAT}'}
void main() {
  float soft = smoothstep( 0.0, 0.9, vMW.y - vMGround );
  float sides = smoothstep( 0.0, 0.28, vMUv.x ) * ( 1.0 - smoothstep( 0.72, 1.0, vMUv.x ) );
  float top = 1.0 - smoothstep( 0.2, 1.0, vMUv.y );
  vec3 q = vec3( vMW.x * 0.045 + uMist.z * 0.012, vMW.y * 0.09 - uMist.z * 0.004, vMW.z * 0.045 + vMPhase );
  float n = textureLod( uSoulsNoise, q, 0.0 ).r;
  float n2 = textureLod( uSoulsNoise, q * 2.3 + 0.37, 0.0 ).r;
  float shape = smoothstep( 0.22, 0.8, n * 0.7 + n2 * 0.3 );
  float near = smoothstep( 2.5, 8.0, length( vMW - cameraPosition ) );
  /* the 3/4 camera: the clear core round the hero (horizontal distance to the eye) */
  near *= mix( 1.0, smoothstep( ${EYE_CLEAR[0]}.0, ${EYE_CLEAR[1]}.0, length( vMW.xz - uMistE.xz ) ), uMistE.w );
  float a = uMist.x * vMAlpha * soft * sides * top * shape * near * 0.75;
#ifdef SOULS_FX_STY
  a = fxFlat( a );
#endif
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( soulsFog( uMistC.rgb, vMW ), a );
}
`;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * @param {object} THREE
 * @param {object} o
 * @param {object} o.fogUniforms            shared fog uniforms
 * @param {(X: number, Z: number) => number} o.heightAt   terrain height (no holes); NaN outside
 * @param {(X: number, Z: number) => number} o.floorAt    the regional fog floor (valley level)
 */
export function createMist(THREE, { fogUniforms, heightAt, floorAt, stylized = fxStylized() }) {
  const base = new THREE.PlaneGeometry(W, H, 4, 2);
  base.translate(0, H / 2, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setIndex(base.getIndex());
  const aSheet = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHEETS * 4), 4);
  const aRight = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHEETS * 4), 4);
  const aGround = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHEETS * 4), 4);
  for (const a of [aSheet, aRight, aGround]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aSheet', aSheet);
  geo.setAttribute('aRight', aRight);
  geo.setAttribute('aGround', aGround);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = {
    uMist: { value: new THREE.Vector4(0, 0, 0, 0) },
    uMistC: { value: new THREE.Vector4(1, 1, 1, 0) },
    uMistE: { value: new THREE.Vector4(0, 0, 0, 0) },
    ...fogUniforms,
  };
  const material = new THREE.ShaderMaterial({
    name: 'souls-mist', vertexShader: VERT, fragmentShader: (stylized ? '#define SOULS_FX_STY\n' : '') + FRAG.replace('${FLAT}', stylized ? FX_FLAT : ''), uniforms,
    transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'mist-sheets';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;

  const rand = rng(77);
  const sheets = [];
  for (let i = 0; i < MAX_SHEETS; i++) sheets.push({ x: 0, z: 0, live: false, phase: rand() * 7, ws: 0.8 + rand() * 0.5, hs: 0.8 + rand() * 0.5, a: 0, age: 0 });
  const anchors = [];
  const stats = { drawn: 0, respawns: 0 };
  const cam = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const eye = new THREE.Vector3();
  let eyeMode = false;

  const groundAt = (X, Z) => {
    const g = heightAt(X, Z);
    return g === g ? g : 0;
  };

  /** A new spot ahead of the camera, preferring low ground (relative to the fog floor) and the anchors. */
  function spawn(s) {
    let best = null;
    let bestScore = Infinity;
    for (let k = 0; k < 7; k++) {
      let x;
      let z;
      if (anchors.length && rand() < 0.35) {
        const a = anchors[(rand() * anchors.length) | 0];
        x = a[0] + (rand() - 0.5) * 10;
        z = a[1] + (rand() - 0.5) * 10;
      } else if (eyeMode) {
        // round the hero (the 3/4 camera sees all sides of him), a little more often beyond him than in front
        const ang = Math.atan2(fwd.x, fwd.z) + (rand() - 0.5) * 2 * Math.PI * (rand() < 0.6 ? 0.45 : 1);
        const d = EYE_NEAR + rand() * (EYE_FAR - EYE_NEAR);
        x = eye.x + Math.sin(ang) * d;
        z = eye.z + Math.cos(ang) * d;
      } else {
        const ang = Math.atan2(fwd.x, fwd.z) + (rand() - 0.5) * 2.4;
        const d = NEAR + rand() * (FAR - NEAR);
        x = cam.x + Math.sin(ang) * d;
        z = cam.z + Math.cos(ang) * d;
      }
      const g = heightAt(x, z);
      if (!(g === g)) continue;
      const score = g - floorAt(x, z) + rand() * 1.5;
      if (score < bestScore) {
        bestScore = score;
        best = [x, z];
      }
    }
    if (!best) {
      s.live = false;
      return;
    }
    s.x = best[0];
    s.z = best[1];
    s.live = true;
    s.a = 0;
    s.age = 0;
    s.phase = rand() * 7;
    stats.respawns++;
  }

  return {
    mesh,
    material,
    uniforms,
    stats,
    sheets,
    addAnchors(list) {
      for (const a of list) anchors.push([a[0], a[1]]);
    },
    /** p: { amount (0..1), rise (m, negative = still below), colour [r, g, b] linear, count, timeS, dtS, eye, eyeW } */
    update(camera, p) {
      const count = Math.min(MAX_SHEETS, p.count | 0);
      if (!(p.amount > 0.003) || count === 0) {
        mesh.visible = false;
        geo.instanceCount = 0;
        stats.drawn = 0;
        return;
      }
      camera.getWorldPosition(cam);
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      const eyeW = p.eye ? Math.min(1, Math.max(0, p.eyeW ?? 1)) : 0;
      const wasEye = eyeMode;
      eyeMode = eyeW > 0.5;
      if (p.eye) eye.set(p.eye.x, p.eye.y, p.eye.z);
      const dt = p.dtS ?? 1 / 60;
      for (let i = 0; i < count; i++) {
        const s = sheets[i];
        let dx = s.x - cam.x;
        let dz = s.z - cam.z;
        let d = Math.hypot(dx, dz);
        if (eyeMode) {
          const de = Math.hypot(s.x - eye.x, s.z - eye.z);
          if (!s.live || de > EYE_DROP || wasEye !== eyeMode) spawn(s);
        } else {
          const behind = dx * fwd.x + dz * fwd.z < -8;
          if (!s.live || d > DROP || (behind && d > 20) || wasEye !== eyeMode) spawn(s);
        }
        dx = s.x - cam.x;
        dz = s.z - cam.z;
        d = Math.hypot(dx, dz);
        // fade in after a respawn (no pop)
        s.age += dt;
        s.a = Math.min(1, s.age / 2.5);
        // face the camera: right = perpendicular to the camera->sheet direction in the ground plane
        const l = Math.max(1e-3, d);
        const rx = -dz / l;
        const rz = dx / l;
        const ws = s.ws * (eyeMode ? EYE_WS : 1);
        const hs = s.hs * (eyeMode ? EYE_HS : 1);
        const hw = (W / 2) * ws;
        const gl = groundAt(s.x - rx * hw, s.z - rz * hw);
        const gm = groundAt(s.x, s.z);
        const gr = groundAt(s.x + rx * hw, s.z + rz * hw);
        const by = Math.min(gl, gm, gr) - 0.6;
        aSheet.array.set([s.x, by, s.z, s.phase], i * 4);
        aRight.array.set([rx, rz, ws, hs], i * 4);
        aGround.array.set([gl, gm, gr, s.live ? s.a : 0], i * 4);
      }
      for (const a of [aSheet, aRight, aGround]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, count * 4);
        a.needsUpdate = true;
      }
      geo.instanceCount = count;
      mesh.visible = true;
      stats.drawn = count;
      uniforms.uMist.value.set(p.amount, p.rise || 0, p.timeS || 0, 0);
      uniforms.uMistC.value.set(p.colour[0], p.colour[1], p.colour[2], 0);
      uniforms.uMistE.value.set(eye.x, eye.y, eye.z, eyeW);
    },
    dispose() {
      geo.dispose();
      base.dispose();
      material.dispose();
    },
  };
}
