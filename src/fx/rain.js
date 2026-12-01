// Rain (W-35; TERV-2 3.5 "Eső: stilizált csík-részecske (1 instancolt draw)", 4.2 M07 "eső-csíkok 1 draw"). ONE
// instanced draw for the whole shower: falling STREAKS (thin flat lines along the fall, slanted by the wind) and
// SPLASH RINGS on the ground (flat rings that open and fade). It must read from the 3/4 camera, which looks down at
// 50°: a vertical streak is short on screen from there, so the ground rings carry the "it rains" message and the
// streaks give the motion.
//
//   const rain = createRain(THREE, { fogUniforms, fogFuncs, heightAt });   // atmosphere.js: atmos.rain
//   rain.setAmount(0..1, seconds)      // fades the shower in / out (the instance count follows: no program change)
//   rain.update(camera, { eye, timeS, dtS, light })   // every frame (atmosphere.update): eye = the fog eye / the camera
//
// The streaks live in a box of BOX m round the eye (the hero in the 3/4 camera, else a point ahead of the camera),
// wrapped in the vertex shader from fixed seeds and the time — no CPU work. The splashes are placed by the CPU (a new
// random spot in the box every cycle, the terrain height there): SPLASHES × one heightAt() per cycle, not per frame.
// The instances are interleaved (every SPLASH_EVERY-th one is a splash), so a partial instance count keeps the mix.
// Colour: a cold grey-blue lit by the ambient of the moment; fogged per vertex (transmittance, like the other FX).
// Stylized and current style share it (the shapes are already flat).
import { fxStylized } from './fxstyle.js';

/** Instance budget: streaks + splashes in one draw (the full shower). */
export const RAIN_INSTANCES = 1200;
export const SPLASH_EVERY = 6;
/** The box round the eye (m, horizontal), the fall (m above / below the eye), fall speed (m/s), the wind slant (m/s). */
const BOX = 30;
const TOP = 11;
const FALL = 18;
const SPEED = 11;
const WIND = [1.6, 0.9];
/** Streak length / width (m), splash life (s) and radius (m). */
const STREAK_L = 0.85;
const STREAK_W = 0.022;
const SPLASH_S = 0.42;
const SPLASH_R = 0.32;

const VERT = /* glsl */ `
attribute vec4 aRain;    /* seed x, seed z, phase, kind (0 streak, 1 splash) */
attribute vec4 aSplash;  /* splash: world x, y, z, birth (s) */
uniform vec4 uRain;      /* eye x, y, z, time (s) */
uniform vec4 uRainK;     /* amount, -, -, - */
varying vec2 vRUv;
varying float vRKind;
varying float vRAge;
varying float vRFade;
varying float vRFogT;
\${FOG}
void main() {
  vec3 wp;
  vec2 q = position.xy;
  float t = uRain.w;
  if ( aRain.w < 0.5 ) {
    /* a streak: wrapped round the eye, falling, slanted by the wind; a camera-facing line along its fall */
    float ph = fract( t * ${SPEED}.0 / ${FALL}.0 + aRain.z );
    vec3 vel = vec3( ${WIND[0]}, -${SPEED}.0, ${WIND[1]} );
    vec2 off = vec2( aRain.x, aRain.y ) * ${BOX}.0 - vel.xz * ph * ${FALL}.0 / ${SPEED}.0;
    vec2 rel = mod( off - uRain.xz + 0.5 * ${BOX}.0, ${BOX}.0 ) - 0.5 * ${BOX}.0;
    vec3 c = vec3( uRain.x + rel.x, uRain.y + ${TOP}.0 - ph * ${FALL}.0, uRain.z + rel.y );
    vec3 dir = normalize( vel );
    vec3 side = normalize( cross( dir, c - cameraPosition ) );
    wp = c + dir * q.y * ${STREAK_L} + side * q.x * ${STREAK_W} * ( 1.0 + 0.03 * length( c - cameraPosition ) );
    vRFade = ( 1.0 - smoothstep( 0.38, 0.5, max( abs( rel.x ), abs( rel.y ) ) / ${BOX}.0 ) ) * smoothstep( 1.5, 4.0, length( c - cameraPosition ) );
    vRAge = 0.0;
  } else {
    /* a splash ring lying on the ground */
    float age = ( t - aSplash.w ) / ${SPLASH_S};
    float r = ${SPLASH_R} * ( 0.25 + 0.75 * sqrt( clamp( age, 0.0, 1.0 ) ) );
    wp = aSplash.xyz + vec3( q.x * 2.0 * r, 0.03, q.y * 2.0 * r );
    vRAge = age;
    vRFade = step( 0.0, age ) * step( age, 1.0 );
  }
  vRUv = q * 2.0;
  vRKind = aRain.w;
  vRFade *= uRainK.x;
  vRFogT = soulsFogT( wp );
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

const FRAG = /* glsl */ `
uniform vec4 uRainC;     /* colour (linear, lit), - */
varying vec2 vRUv;
varying float vRKind;
varying float vRAge;
varying float vRFade;
varying float vRFogT;
float rStep( float e, float x ) {
  float w = max( fwidth( x ) * 0.75, 1e-4 );
  return smoothstep( e - w, e + w, x );
}
void main() {
  float a;
  if ( vRKind < 0.5 ) {
    /* flat line, pointed ends */
    a = 0.55 * ( 1.0 - rStep( 0.8, abs( vRUv.y ) + abs( vRUv.x ) * 0.15 ) );
  } else {
    /* a flat ring: thin, opening, fading in two steps */
    float r = length( vRUv );
    float ring = rStep( 0.78, r ) * ( 1.0 - rStep( 0.98, r ) );
    a = ring * ( vRAge < 0.55 ? 0.75 : 0.4 );
  }
  a *= vRFade;
  if ( a < 0.01 ) discard;
  gl_FragColor = vec4( uRainC.rgb * a * vRFogT, a );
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
 * @param {object} o.fogUniforms
 * @param {string} o.fogFuncs
 * @param {(X: number, Z: number) => number} o.heightAt  terrain height (NaN outside)
 */
export function createRain(THREE, { fogUniforms, fogFuncs, heightAt }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setIndex(quad.getIndex());
  const rand = rng(3517);
  const rainData = new Float32Array(RAIN_INSTANCES * 4);
  const splashData = new Float32Array(RAIN_INSTANCES * 4);
  const splashIdx = [];
  for (let i = 0; i < RAIN_INSTANCES; i++) {
    const splash = i % SPLASH_EVERY === SPLASH_EVERY - 1;
    rainData.set([rand(), rand(), rand(), splash ? 1 : 0], i * 4);
    if (splash) {
      splashIdx.push(i);
      splashData[i * 4 + 3] = -1e3;
    }
  }
  const aRain = new THREE.InstancedBufferAttribute(rainData, 4);
  const aSplash = new THREE.InstancedBufferAttribute(splashData, 4);
  aSplash.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aRain', aRain);
  geo.setAttribute('aSplash', aSplash);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = {
    uRain: { value: new THREE.Vector4() },
    uRainK: { value: new THREE.Vector4() },
    uRainC: { value: new THREE.Vector4(0.5, 0.55, 0.6, 0) },
    ...fogUniforms,
  };
  const material = new THREE.ShaderMaterial({
    name: 'souls-rain',
    vertexShader: VERT.replace('${FOG}', fogFuncs),
    fragmentShader: FRAG,
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'rain';
  mesh.frustumCulled = false;
  mesh.renderOrder = 25;
  mesh.visible = false;
  // splash cycles: every splash slot restarts at its own phase
  const splashPhase = splashIdx.map(() => rand());
  const splashCycle = splashIdx.map(() => -1);
  let amount = 0;
  let target = 0;
  let rate = 0;
  const stats = { instances: 0, splashes: 0, amount: 0, stylized: fxStylized() };

  return {
    mesh,
    material,
    stats,
    /** The shower 0..1, faded over `seconds`. */
    setAmount(a, seconds = 0) {
      target = Math.max(0, Math.min(1, a));
      rate = seconds > 0 ? Math.abs(target - amount) / seconds : Infinity;
      if (!(seconds > 0)) amount = target;
    },
    get amount() {
      return amount;
    },
    /**
     * p: { eye { x, y, z }, timeS, dtS, light [r, g, b] (linear: the ambient + sun of the moment), cover 0…1 (W-68:
     * under a roof — the shower thins out to nothing; the amount itself is kept for when the hero steps out) }
     */
    update(camera, p) {
      const dt = p.dtS ?? 1 / 60;
      if (amount !== target) amount += Math.sign(target - amount) * Math.min(Math.abs(target - amount), rate * dt);
      const cover = Math.min(1, Math.max(0, p.cover || 0));
      const n = Math.round(RAIN_INSTANCES * amount * (1 - cover));
      stats.amount = amount;
      if (n === 0) {
        mesh.visible = false;
        geo.instanceCount = 0;
        stats.instances = 0;
        return;
      }
      const e = p.eye;
      const t = p.timeS;
      uniforms.uRain.value.set(e.x, e.y, e.z, t);
      uniforms.uRainK.value.set(Math.min(1, amount * 1.5) * (1 - cover), 0, 0, 0);
      const L = p.light || [1, 1, 1];
      uniforms.uRainC.value.set(0.55 * L[0] + 0.02, 0.6 * L[1] + 0.025, 0.68 * L[2] + 0.03, 0);
      // splashes: a new random spot in the box at each new cycle
      let changed = false;
      let live = 0;
      for (let k = 0; k < splashIdx.length; k++) {
        const i = splashIdx[k];
        if (i >= n) break;
        live++;
        const cyc = Math.floor(t / SPLASH_S + splashPhase[k]);
        if (cyc === splashCycle[k]) continue;
        splashCycle[k] = cyc;
        const x = e.x + (rand() - 0.5) * BOX * 0.8;
        const z = e.z + (rand() - 0.5) * BOX * 0.8;
        const g = heightAt(x, z);
        splashData.set([x, g === g ? g : e.y - 1.5, z, (cyc - splashPhase[k]) * SPLASH_S], i * 4);
        changed = true;
      }
      if (changed) aSplash.needsUpdate = true;
      geo.instanceCount = n;
      mesh.visible = true;
      stats.instances = n;
      stats.splashes = live;
    },
    dispose() {
      geo.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
