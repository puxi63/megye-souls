// Fires: the hearth (Tűz-1), the bonfires (Tűz-2, Tűz-3), the camp fire of the road and the hero's torch (TERV 3.2,
// 7.1, 7.6; W-12). Each fire is a local light (src/render/locallights.js: #ff9a3c, 1.2 / 8 m, flicker 7/11/17 Hz
// ±15 %, glow in the fog) plus flames and embers in ONE instanced, additive draw for all fires: 4 camera-facing flame
// quads (a teardrop shape eaten by the scrolling fog noise, HDR > 1 so the bloom catches it) and 10 embers rising and
// cooling #ffb060 → #ff5a20. Everything moves in the vertex shader from the time uniform: no per-frame CPU work but
// the fire positions (a torch follows its socket).
//
//   const fires = createFires(THREE, { lights, fogUniforms });          // atmosphere.js creates it: atmos.fires
//   const f = fires.add({ position: [X, Y, Z], kind: 'campfire' });      // 'campfire' | 'hearth' | 'torch' | 'embers'
//   const t = fires.add({ kind: 'torch', attach: hero.sockets.get('weapon_l'), offset: [0, 0.05, -0.32] });
//   f.setPosition(X, Y, Z); f.setLit(false); f.setLightScale(1.05); f.remove();
//   fires.update(camera, timeS);                                        // atmosphere.update() calls it
//
// W-35 (the stylized style, src/fx/fxstyle.js): the flames are FLAT — three nested tongue shapes (red-orange rim,
// orange body, a pale-yellow core) with crisp anti-aliased edges instead of the noise-eaten gaussian teardrop; the
// embers are small flat diamonds; the new `lantern` kind (TERV-2 4.1 ablakfény / lámpás #ffb35c) has no flame, only a
// flat two-ring glow disc round the light. The light, the flicker, the counts and the single draw are unchanged.
import { fxStylized } from './fxstyle.js';

// W-37: 8 → 12 (W-36: an interior + lantern posts + the torch outgrew 8). W-68: 12 → 24 — the count is only the
// instance buffer of the ONE fire draw (the shader does not know it; only lit fires are drawn) and the local lights
// already pick the 8 most important per view / 4 per draw (src/render/locallights.js): the Shire's 12 were full and the
// ferry's lanterns lost their glow disc (bare lights)
export const MAX_FIRES = 24;
const FLAMES = 4;
const EMBERS = 10;
const PER_FIRE = FLAMES + EMBERS;

/** Fire kinds: flame size (m), light (TERV 7.1: fire #ff9a3c 1.2 / 8 m), light height above the base. */
export const FIRE_KINDS = Object.freeze({
  // (W-68: the campfire / hearth reach 8 → 10 / 9.5 m, a touch stronger: the pools read at night)
  campfire: { size: 1.0, color: 0xff9a3c, intensity: 1.3, radius: 10, lightY: 0.6, glow: 1.0, embers: 1 },
  hearth: { size: 0.8, color: 0xff9a3c, intensity: 1.25, radius: 9.5, lightY: 0.5, glow: 0.6, embers: 0.6 },
  torch: { size: 0.32, color: 0xff9a3c, intensity: 1.0, radius: 8, lightY: 0.15, glow: 1.0, embers: 0.5 },
  embers: { size: 0.6, color: 0xff5a20, intensity: 0.35, radius: 4, lightY: 0.2, glow: 0.3, embers: 1, noFlame: true },
  // W-35: a lantern (a post, a window, the ferry lamp): a warm flat glow disc, no flames, no embers
  // (W-68: 0.9 / 7 m → 1.1 / 9 m: the windows and posts light the lanes round them)
  lantern: { size: 0.34, color: 0xffb35c, intensity: 1.1, radius: 9, lightY: 0, glow: 0.8, embers: 0, lantern: true },
});

const VERT = /* glsl */ `
attribute vec4 aFire;   /* base x, y, z, size (0 = unlit) */
attribute vec4 aPart;   /* kind (0 flame, 1 ember), index 0..1, seed, flags (1 = no flame) */
uniform float uFireTime;
varying vec2 vFUv;
varying float vFKind;
varying float vFSeed;
varying float vFLife;
varying vec3 vFW;
void main() {
  float S = aFire.w;
  vec3 camR = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
  vec3 camU = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
  vec3 c;
  vec2 size;
  float k = aPart.y;
  if ( aPart.x < 0.5 ) {
    float sway = sin( uFireTime * 2.3 + aPart.z * 6.0 ) * 0.06;
    c = aFire.xyz + vec3( ( k - 0.5 ) * 0.32 * S + sway * S, 0.42 * S * ( 0.75 + 0.5 * k ), cos( k * 9.0 + aPart.z ) * 0.1 * S );
    float pulse = 0.85 + 0.15 * sin( uFireTime * ( 7.0 + 4.0 * k ) + aPart.z * 9.0 );
    size = vec2( 0.55, 0.95 ) * S * ( 1.0 - 0.35 * abs( k - 0.5 ) ) * pulse;
    if ( aPart.w > 0.5 ) size *= 0.0;
    vFLife = 0.0;
    if ( aPart.w > 1.5 ) {
      /* a lantern: the first flame slot is the glow disc round the light, centred on it */
      c = aFire.xyz;
      size = vec2( 1.0 ) * S * ( k < 0.01 ? 1.0 + 0.04 * sin( uFireTime * 3.1 + aPart.z * 7.0 ) : 0.0 );
      vFLife = 2.0;
    }
  } else {
    float life = fract( uFireTime * ( 0.32 + 0.3 * k ) + aPart.z );
    float sw = sin( k * 40.0 + uFireTime * 1.7 ) * 0.3 + sin( uFireTime * 0.9 + aPart.z * 20.0 ) * 0.2;
    c = aFire.xyz + vec3( sw * S * life, ( 0.2 + life * 2.4 ) * S, cos( k * 31.0 + uFireTime * 1.3 ) * 0.3 * S * life );
    size = vec2( 0.045 ) * max( S, 0.5 ) * ( 1.0 - life * 0.6 );
    if ( aPart.w > 1.5 ) size *= 0.0;
    vFLife = life;
  }
  vFUv = position.xy + 0.5;
  vFKind = aPart.x;
  vFSeed = aPart.z;
  vec3 wp = c + camR * position.x * size.x + camU * position.y * size.y;
  vFW = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

const FRAG = /* glsl */ `
uniform float uFireTime;
varying vec2 vFUv;
varying float vFKind;
varying float vFSeed;
varying float vFLife;
varying vec3 vFW;
${'${FOG}'}
#ifdef SOULS_FX_STY
float fireStep( float e, float x ) {
  float w = max( fwidth( x ) * 0.8, 1e-3 );
  return smoothstep( e - w, e + w, x );
}
#endif
void main() {
  vec3 col;
#ifdef SOULS_FX_STY
  if ( vFLife > 1.5 ) {
    /* the lantern's glow disc: two flat rings, the inner one brighter */
    float d = length( vFUv - 0.5 ) * 2.0;
    float a = 0.35 * ( 1.0 - fireStep( 1.0, d ) ) + 0.65 * ( 1.0 - fireStep( 0.42, d ) );
    if ( a < 0.01 ) discard;
    col = vec3( 1.0, 0.45, 0.1 ) * a * 1.6;
  } else if ( vFKind < 0.5 ) {
    /* three nested tongues (rim, body, core), crisp edges; the noise only sways their outline a little */
    vec2 uv = vFUv;
    float n = textureLod( uSoulsNoise, vec3( uv.x * 0.3 + vFSeed, uv.y * 0.4 - uFireTime * 0.7, vFSeed * 0.3 ), 0.0 ).r;
    vec2 p = vec2( ( uv.x - 0.5 ) * 2.0, uv.y );
    float w = mix( 0.85, 0.05, pow( p.y, 0.75 ) );
    float edge = abs( p.x + ( n - 0.5 ) * 0.25 * p.y ) / max( w, 1e-3 );
    float top = p.y + ( n - 0.5 ) * 0.18;
    float rim = ( 1.0 - fireStep( 0.95, edge ) ) * ( 1.0 - fireStep( 0.9, top ) ) * fireStep( 0.06, p.y );
    if ( rim < 0.01 ) discard;
    float body = ( 1.0 - fireStep( 0.62, edge ) ) * ( 1.0 - fireStep( 0.62, top ) );
    float core = ( 1.0 - fireStep( 0.3, edge ) ) * ( 1.0 - fireStep( 0.36, top ) );
    vec3 cRim = vec3( 1.0, 0.12, 0.02 );   /* #ff5a20-ish */
    vec3 cBody = vec3( 1.0, 0.36, 0.05 );  /* #ff9a3c */
    vec3 cCore = vec3( 1.0, 0.8, 0.42 );   /* pale yellow */
    col = mix( mix( cRim * 2.4, cBody * 3.4, body ), cCore * 5.5, core ) * rim;
  } else {
    /* an ember: a flat diamond, cooling */
    vec2 q = abs( vFUv - 0.5 ) * 2.0;
    float a = 1.0 - fireStep( 0.9, q.x + q.y );
    if ( a < 0.01 ) discard;
    col = mix( vec3( 1.0, 0.43, 0.117 ), vec3( 1.0, 0.1, 0.014 ), step( 0.5, vFLife ) ) * a * 4.0 * ( 1.0 - vFLife );
  }
#else
  if ( vFLife > 1.5 ) {
    /* the lantern's glow (the current style): a soft disc */
    float d = length( vFUv - 0.5 ) * 2.0;
    float a = 1.0 - smoothstep( 0.0, 1.0, d );
    if ( a < 0.01 ) discard;
    col = vec3( 1.0, 0.45, 0.1 ) * a * a * 2.0;
  } else if ( vFKind < 0.5 ) {
    vec2 uv = vFUv;
    float n = textureLod( uSoulsNoise, vec3( uv.x * 0.45 + vFSeed, uv.y * 0.55 - uFireTime * 0.85, vFSeed * 0.3 ), 0.0 ).r;
    /* teardrop: wide at the bottom, a tongue at the top, eaten from the edges by the rising noise */
    vec2 p = vec2( ( uv.x - 0.5 ) * 2.0, uv.y );
    float w = mix( 0.85, 0.08, pow( p.y, 0.8 ) );
    float edge = abs( p.x ) / max( w, 1e-3 ) + ( n - 0.5 ) * 0.9 * p.y;
    float body = ( 1.0 - smoothstep( 0.55, 1.0, edge ) ) * smoothstep( 0.0, 0.12, p.y ) * ( 1.0 - smoothstep( 0.75, 1.0, p.y + ( n - 0.5 ) * 0.3 ) );
    if ( body < 0.01 ) discard;
    float core = ( 1.0 - smoothstep( 0.0, 0.55, edge ) ) * ( 1.0 - smoothstep( 0.1, 0.6, p.y ) );
    vec3 hot = vec3( 1.0, 0.85, 0.55 );
    vec3 mid = vec3( 1.0, 0.33, 0.045 );  /* #ff9a3c linear */
    vec3 tip = vec3( 1.0, 0.1, 0.014 );   /* #ff5a20 linear */
    col = mix( mix( mid, tip, smoothstep( 0.3, 0.9, p.y ) ), hot, core ) * body * ( 2.2 + 5.0 * core );
  } else {
    float d = length( vFUv - 0.5 ) * 2.0;
    float a = 1.0 - smoothstep( 0.2, 1.0, d );
    if ( a < 0.01 ) discard;
    vec3 c0 = vec3( 1.0, 0.43, 0.117 );   /* #ffb060 */
    vec3 c1 = vec3( 1.0, 0.1, 0.014 );    /* #ff5a20 */
    col = mix( c0, c1, vFLife ) * a * 5.0 * ( 1.0 - vFLife ) * ( 1.0 - vFLife );
  }
#endif
  gl_FragColor = vec4( col * soulsFogT( vFW ), 1.0 );
}
`;

/**
 * @param {object} THREE
 * @param {object} o
 * @param {object} o.lights        createLocalLights()
 * @param {object} o.fogUniforms   shared fog uniforms (the flames fade into the fog: transmittance only)
 * @param {string} o.fogFuncs      the GLSL of the fog functions (shaders/fog.glsl.js FOG_FUNCS)
 */
export function createFires(THREE, { lights, fogUniforms, fogFuncs, stylized = fxStylized() }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setIndex(quad.getIndex());
  const aFire = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FIRES * PER_FIRE * 4), 4);
  aFire.setUsage(THREE.DynamicDrawUsage);
  const partData = new Float32Array(MAX_FIRES * PER_FIRE * 4);
  for (let f = 0; f < MAX_FIRES; f++) {
    for (let i = 0; i < PER_FIRE; i++) {
      const o = (f * PER_FIRE + i) * 4;
      const ember = i >= FLAMES;
      const k = ember ? (i - FLAMES) / (EMBERS - 1) : i / (FLAMES - 1);
      partData.set([ember ? 1 : 0, k, ((f * 7 + i) * 0.618034) % 1, 0], o);
    }
  }
  const aPart = new THREE.InstancedBufferAttribute(partData, 4);
  geo.setAttribute('aFire', aFire);
  geo.setAttribute('aPart', aPart);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uniforms = { uFireTime: { value: 0 }, ...fogUniforms };
  const material = new THREE.ShaderMaterial({
    name: 'souls-fire', vertexShader: VERT, fragmentShader: (stylized ? '#define SOULS_FX_STY\n' : '') + FRAG.replace('${FOG}', fogFuncs), uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'fires';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;

  const fires = [];
  const v = new THREE.Vector3();
  const stats = { fires: 0, lit: 0 };

  function add(spec = {}) {
    if (fires.length >= MAX_FIRES) throw new Error(`fire: at most ${MAX_FIRES} fires`);
    const kind = FIRE_KINDS[spec.kind || 'campfire'] || FIRE_KINDS.campfire;
    const p = spec.position || [0, 0, 0];
    const f = {
      kind: spec.kind || 'campfire',
      x: p[0], y: p[1], z: p[2],
      size: spec.size ?? kind.size,
      lit: spec.lit ?? true,
      attach: spec.attach || null,
      offset: spec.offset || [0, 0, 0],
      noFlame: !!kind.noFlame,
      lantern: !!kind.lantern,
      light: lights.add({ position: [p[0], p[1] + kind.lightY, p[2]], color: spec.color ?? kind.color, intensity: spec.intensity ?? kind.intensity, radius: spec.radius ?? kind.radius, flicker: 0.15, glow: kind.glow, kind: 'fire' }),
      lightY: kind.lightY,
      baseIntensity: spec.intensity ?? kind.intensity,
      baseRadius: spec.radius ?? kind.radius,
      setPosition(x, y, z) {
        f.x = x;
        f.y = y;
        f.z = z;
      },
      setLit(on) {
        f.lit = !!on;
        f.light.enabled = f.lit;
      },
      /**
       * W-35: scales this fire's light (intensity, radius) by k — e.g. the hero's torch / lantern under the talent
       * TU-09 "Csillagfény" (modifiers.heroLightPct: +5 % → k = 1.05). The flames are not resized.
       */
      setLightScale(k) {
        const s = Math.max(0, +k || 0);
        f.light.intensity = f.baseIntensity * s;
        f.light.radius = f.baseRadius * Math.sqrt(s);
      },
      remove() {
        f.light.remove();
        fires.splice(fires.indexOf(f), 1);
      },
    };
    f.light.enabled = f.lit;
    fires.push(f);
    return f;
  }

  return {
    mesh,
    material,
    fires,
    stats,
    add,
    update(camera, tS) {
      uniforms.uFireTime.value = tS;
      let n = 0;
      let lit = 0;
      for (const f of fires) {
        if (f.attach) {
          v.set(f.offset[0], f.offset[1], f.offset[2]);
          f.attach.updateWorldMatrix(true, false);
          v.applyMatrix4(f.attach.matrixWorld);
          f.x = v.x;
          f.y = v.y;
          f.z = v.z;
        }
        f.light.setPosition(f.x, f.y + f.lightY, f.z);
        if (!f.lit) continue;
        lit++;
        for (let i = 0; i < PER_FIRE; i++) {
          aFire.array.set([f.x, f.y, f.z, f.size], (n * PER_FIRE + i) * 4);
          aPart.array[(n * PER_FIRE + i) * 4 + 3] = f.lantern ? 2 : f.noFlame && i < FLAMES ? 1 : 0;
        }
        n++;
      }
      if (n) {
        aFire.clearUpdateRanges();
        aFire.addUpdateRange(0, n * PER_FIRE * 4);
        aFire.needsUpdate = true;
        aPart.needsUpdate = true;
      }
      geo.instanceCount = n * PER_FIRE;
      mesh.visible = n > 0;
      stats.fires = fires.length;
      stats.lit = lit;
    },
    dispose() {
      for (const f of fires.slice()) f.remove();
      geo.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
