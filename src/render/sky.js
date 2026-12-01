// The sky (TERV 7.1 / 7.2 "Ég, hold, csillagok — utoljára, csak ahol látszik"; W-12): one full-screen triangle at the
// far plane, drawn LAST among the opaque objects (renderOrder) with the depth test, so only the background pixels
// shade it. Zenith → horizon gradient, sun glow, the moon (disc + halo; the moon light of the night state comes from
// the same direction), procedural stars (a cube-face cell hash, sub-pixel discs, slow twinkle) and the same fog as
// the world (src/render/shaders/fog.glsl.js) towards a point `skyDistance` away, so the horizon meets the terrain.
//
//   const sky = createSky(THREE, { fogUniforms });   // atmosphere.js creates it: atmos.sky
//   scene.add(sky.mesh);
//   sky.update(camera, params, timeS);               // params: the blended atmosphere (zenith, horizon, sun …)
//
// W-35, the stylized style (createSky(THREE, { stylized: true }), atmosphere.js passes it): the gradient in flat bands
// (4 steps zenith → horizon, soft-edged), a warm sun band at the horizon towards the sun (the dusk), flat CLOUD CARDS
// (the fog noise projected onto a cloud deck, cut at a threshold into flat shapes with a lit top edge and a shaded
// belly, drifting with the wind; params.sky.clouds 0..1 per state), stars as flat points with four short rays for the
// bright ones, a moon disc with a crisp edge and flat maria. Same single draw, same fog to the horizon.
import { FOG_FUNCS } from './shaders/fog.glsl.js';

/** uSky layout (vec4[6]). */
const SKY_VEC4S = 7;

const VERT = /* glsl */ `
uniform mat4 uSkyInvVP;
varying vec3 vSkyDir;
void main() {
  /* at the far plane (just inside it): only pixels nothing else covered pass the depth test */
  gl_Position = vec4( position.xy, 0.99999, 1.0 );
  vec4 w = uSkyInvVP * vec4( position.xy, 1.0, 1.0 );
  vSkyDir = w.xyz / w.w - cameraPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec4 uSky[ ${SKY_VEC4S} ];
varying vec3 vSkyDir;
${FOG_FUNCS}

float skyHash( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}

#ifdef SOULS_SKY_STY
float skyStep( float e, float x ) {
  float w = max( fwidth( x ) * 0.75, 1e-4 );
  return smoothstep( e - w, e + w, x );
}
#endif
void main() {
  vec3 v = normalize( vSkyDir );
  vec4 z = uSky[ 0 ];   /* zenith.rgb, stars */
  vec4 hz = uSky[ 1 ];  /* horizon.rgb, moon disc */
  vec4 sd = uSky[ 2 ];  /* dir to the sun / moon light, glow */
  vec4 sc = uSky[ 3 ];  /* light colour (linear), time */
  vec4 md = uSky[ 4 ];  /* moon dir, moon angular radius (rad) */
  vec4 mc = uSky[ 5 ];  /* moon colour, star brightness */
  float h = v.y;
  float cs = max( dot( v, sd.xyz ), 0.0 );
#ifdef SOULS_SKY_STY
  /* flat bands from the horizon to the zenith */
  float gt = pow( clamp( h, 0.0, 1.0 ), 0.55 ) * 4.0;
  float gw = clamp( fwidth( gt ) * 0.75, 1e-4, 0.5 );
  float gq = ( floor( gt ) + smoothstep( 0.5 - gw, 0.5 + gw, fract( gt ) ) ) * 0.25;
  vec3 col = mix( hz.rgb, z.rgb, min( gq, 1.0 ) );
  col *= mix( 0.8, 1.0, skyStep( -0.08, h ) );
  /* the sun band: a warm flat stripe on the horizon towards the light, two steps; the sun / moon disc crisp */
  vec2 hzd = normalize( v.xz + 1e-5 );
  vec2 sdd = normalize( sd.xz + 1e-5 );
  float az = 0.5 + 0.5 * dot( hzd, sdd );
  float band = ( 1.0 - skyStep( 0.06 + 0.16 * az * az, max( h, 0.0 ) ) ) * skyStep( 0.35, az );
  col += sc.rgb * sd.w * ( 0.05 * band + 0.06 * band * skyStep( 0.8, az ) + 0.22 * skyStep( 0.9975, cs ) );
  col += sc.rgb * sd.w * 6.0 * skyStep( 0.99989, cs ) * step( 0.5, 1.0 - hz.w );
#else
  vec3 col = mix( hz.rgb, z.rgb, pow( clamp( h, 0.0, 1.0 ), 0.55 ) );
  col *= mix( 0.75, 1.0, smoothstep( -0.25, 0.0, h ) );
  /* sun / moon light glow */
  col += sc.rgb * sd.w * ( 0.08 * pow( cs, 6.0 ) + 0.5 * pow( cs, 90.0 ) + 6.0 * smoothstep( 0.99985, 0.99993, cs ) * step( 0.5, 1.0 - hz.w ) );
#endif
  /* stars: one cell per direction on a cube face (derivatives before any branch) */
  vec3 a = abs( v );
  vec2 uv;
  float face;
  if ( a.x > a.y && a.x > a.z ) { uv = v.yz / a.x; face = v.x > 0.0 ? 0.0 : 1.0; }
  else if ( a.y > a.z ) { uv = v.xz / a.y; face = v.y > 0.0 ? 2.0 : 3.0; }
  else { uv = v.xy / a.z; face = v.z > 0.0 ? 4.0 : 5.0; }
  vec2 g = uv * 110.0;
  float px = max( fwidth( g.x ), fwidth( g.y ) );
  if ( z.w > 0.01 && h > -0.02 ) {
    vec2 cell = floor( g );
    float r = skyHash( vec3( cell, face * 17.0 ) );
    if ( r > 0.982 ) {
      vec2 c = 0.2 + 0.6 * vec2( skyHash( vec3( cell, face + 3.1 ) ), skyHash( vec3( cell.yx, face + 7.7 ) ) );
      float d = length( fract( g ) - c );
      float s = max( 0.55 * px, 0.035 );
      float m = ( r - 0.982 ) / 0.018;
      float tw = 0.75 + 0.25 * sin( sc.w * ( 1.3 + 2.0 * r ) + r * 91.0 );
#ifdef SOULS_SKY_STY
      /* flat points; the brightest with four short rays */
      /* (px: the cell's pixel size from outside the branch — no derivative in non-uniform flow) */
      vec2 dd = abs( fract( g ) - c );
      float e = 0.5 * px;
      float rays = step( 0.75, m ) * ( 1.0 - smoothstep( s * 0.6 - e, s * 0.6 + e, min( dd.x, dd.y ) ) ) * ( 1.0 - smoothstep( s * ( 3.0 + 3.0 * m ) - e, s * ( 3.0 + 3.0 * m ) + e, max( dd.x, dd.y ) ) );
      float sr = s * ( 1.1 + 0.8 * m );
      float star = max( 1.0 - smoothstep( sr - e, sr + e, d ), rays * 0.7 ) * ( 0.35 + 2.0 * m * m ) * tw;
#else
      float star = exp( - d * d / ( s * s ) ) * ( 0.15 + 2.4 * m * m * m ) * tw;
#endif
      vec3 tint = mix( vec3( 0.75, 0.85, 1.0 ), vec3( 1.0, 0.92, 0.8 ), skyHash( vec3( cell, 5.0 ) ) );
      /* fewer near the horizon (haze) and near the moon */
      float moonVeil = 1.0 - 0.85 * smoothstep( 0.85, 0.995, dot( v, md.xyz ) );
      col += tint * star * z.w * mc.w * smoothstep( -0.02, 0.25, h ) * moonVeil;
    }
  }
  /* the moon: disc with soft limb and darker maria (the fog noise as texture), halo */
  if ( hz.w > 0.01 ) {
    float cm = dot( v, md.xyz );
    float ang = acos( clamp( cm, -1.0, 1.0 ) );
#ifdef SOULS_SKY_STY
    float disc = 1.0 - smoothstep( md.w - 0.0012, md.w + 0.0012, ang );
#else
    float disc = 1.0 - smoothstep( md.w * 0.92, md.w, ang );
#endif
    if ( disc > 0.0 ) {
      vec3 e1 = normalize( cross( md.xyz, vec3( 0.0, 1.0, 0.0 ) ) );
      vec3 e2 = cross( e1, md.xyz );
      vec2 q = vec2( dot( v, e1 ), dot( v, e2 ) ) / md.w;
      float maria = textureLod( uSoulsNoise, vec3( q * 0.35 + 0.5, 0.37 ), 0.0 ).r;
      float limb = sqrt( max( 0.0, 1.0 - dot( q, q ) ) );
#ifdef SOULS_SKY_STY
      col = mix( col, mc.rgb * ( 0.62 + 0.38 * smoothstep( 0.53, 0.57, maria ) ), disc * hz.w );
#else
      col = mix( col, mc.rgb * ( 0.55 + 0.45 * smoothstep( 0.35, 0.7, maria ) ) * ( 0.75 + 0.25 * limb ), disc * hz.w );
#endif
    }
    col += mc.rgb * hz.w * ( 0.02 * pow( max( cm, 0.0 ), 24.0 ) + 0.06 * pow( max( cm, 0.0 ), 400.0 ) );
  }
#ifdef SOULS_SKY_STY
  /* flat cloud cards: the fog noise on a deck above, cut into shapes; a lit edge towards the light, a shaded belly */
  /* (no branch round the derivatives: the sky covers few pixels in the 3/4 camera, 4 fetches are cheap) */
  vec4 ck = uSky[ 6 ];  /* clouds amount, drift (deck units), -, - */
  vec2 cuv = v.xz / ( max( h, 0.0 ) + 0.08 ) * 0.11 + vec2( ck.y, ck.y * 0.37 );
  float cn = textureLod( uSoulsNoise, vec3( cuv, 0.61 ), 0.0 ).r * 0.7 + textureLod( uSoulsNoise, vec3( cuv * 2.7, 0.23 ), 0.0 ).r * 0.3;
  float thr = mix( 0.78, 0.5, ck.x );
  float shape = skyStep( thr, cn ) * skyStep( 0.03, h ) * step( 0.01, ck.x );
  vec2 tow = normalize( sd.xz + 1e-5 ) * 0.035;
  float cn2 = textureLod( uSoulsNoise, vec3( cuv - tow, 0.61 ), 0.0 ).r * 0.7 + textureLod( uSoulsNoise, vec3( ( cuv - tow ) * 2.7, 0.23 ), 0.0 ).r * 0.3;
  float lit = 1.0 - skyStep( thr + 0.02, cn2 );
  vec3 belly = mix( z.rgb, hz.rgb, 0.55 ) * 0.82;
  vec3 ctop = hz.rgb * 1.08 + sc.rgb * sd.w * 0.06;
  vec3 cc = mix( belly, ctop, max( lit, 0.35 * skyStep( thr + 0.12, cn ) ) );
  col = mix( col, cc, shape * min( 1.0, ck.x * 1.6 ) );
#endif
  /* the world's fog towards a far point at the camera's floor level (the horizon meets the terrain) */
  if ( uSoulsFog[ 11 ].y > 0.5 ) {
    float L = uSoulsFog[ 11 ].z;
    vec3 wp = cameraPosition + v * L;
    vec4 f1 = uSoulsFog[ 1 ];
    float rc = cameraPosition.y - uSoulsFog[ 11 ].x;
    float rp = rc + v.y * L;
    float dr = rp - rc;
    float avgS = abs( dr ) > 0.05 ? ( soulsFogAnti( rp, f1.y, f1.x ) - soulsFogAnti( rc, f1.y, f1.x ) ) / dr : exp( - max( rc - f1.y, 0.0 ) / f1.x );
    float T = exp( - uSoulsFog[ 0 ].w * L * avgS );
    col = col * T + soulsFogColour( v ) * ( 1.0 - T );
  }
  gl_FragColor = vec4( col, 1.0 );
}
`;

/**
 * @param {object} THREE           the three module
 * @param {object} o
 * @param {object} o.fogUniforms   { uSoulsFog, uSoulsNoise, uSoulsFloor } (shared with every material)
 */
export function createSky(THREE, { fogUniforms, stylized = false }) {
  const data = new Float32Array(SKY_VEC4S * 4);
  const uniforms = {
    uSky: { value: data },
    uSkyInvVP: { value: new THREE.Matrix4() },
    ...fogUniforms,
  };
  const material = new THREE.ShaderMaterial({
    name: 'souls-sky',
    vertexShader: VERT,
    fragmentShader: (stylized ? '#define SOULS_SKY_STY\n' : '') + FRAG,
    uniforms,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  // the opaque sort is front to back by renderOrder first (render/renderer.js): the sky is the last opaque draw
  mesh.renderOrder = 100000;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const inv = uniforms.uSkyInvVP.value;
  let drift = 0;
  let lastT = null;
  return {
    mesh,
    material,
    data,
    stylized,
    /** Per frame: the camera's inverse view-projection and the blended sky parameters. */
    update(camera, p, tS) {
      inv.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      const s = p.sky;
      data.set([s.zenith[0], s.zenith[1], s.zenith[2], s.stars], 0);
      data.set([s.horizon[0], s.horizon[1], s.horizon[2], s.moon], 4);
      data.set([p.lightDir[0], p.lightDir[1], p.lightDir[2], s.sunGlow], 8);
      data.set([p.light.color[0] * p.light.intensity, p.light.color[1] * p.light.intensity, p.light.color[2] * p.light.intensity, tS], 12);
      data.set([p.moonDir[0], p.moonDir[1], p.moonDir[2], s.moonRadius], 16);
      data.set([s.moonColor[0], s.moonColor[1], s.moonColor[2], s.starBrightness], 20);
      // the cloud deck drifts with the wind (deck units / s; wrapped: the noise tiles)
      if (lastT !== null) drift = (drift + Math.max(0, tS - lastT) * 0.0045) % 1;
      lastT = tS;
      data.set([s.clouds ?? 0, drift, 0, 0], 24);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
