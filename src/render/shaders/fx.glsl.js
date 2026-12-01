// Shaders of the hit-feel FX (TERV 4.9 "Vizuális", 7.1 "típusonként 1 instancolt pool"; W-10): three programs —
// the particle pool, the blade trail, the decal pool. Each pool is ONE draw call; everything animates in the vertex
// shader from a time uniform (frames), so the CPU only writes an instance when it is born.
//
// All three write premultiplied colour: rgb = colour × a, alpha = a × opacity. With the material's premultiplied
// blending (ONE, ONE_MINUS_SRC_ALPHA) opacity 0 is pure additive light (sparks, flares: HDR > 1 blooms in the W-09
// chain) and opacity 1 is ordinary cover (dust, chaff, blood) — both in the same draw call.
//
// PARTICLES — instance attributes:
//   aP0  origin x, y, z · birth (frames)
//   aV0  velocity x, y, z (m/s) · life (frames; 0 = dead).  Shape 3 (slash mark): direction × length, it does not move
//   aK   shape · size (m) · seed 0..1 · grow (size factor at the end of the life)
//   aC   colour r, g, b (linear, HDR) · opacity (0 additive … 1 cover)
//   aD   drag (1/s) · gravity (m/s², + = down) · stretch (s: streak length per m/s of screen speed) · w: streaks: how
//        much the colour cools to red; other shapes: density (alpha scale)
// Shapes: 0 puff (soft disc) · 1 streak (stretched along its velocity: sparks, droplets, embers) · 2 flare (the
// contact flash: a core with four thin arms) · 3 slash mark (a thin line along a world direction) · 4 chaff (a small
// tumbling fleck).
// Motion: linear drag + gravity in closed form: p = p0 + v0 (1 − e^(−kt)) / k + g (t / k − (1 − e^(−kt)) / k²).

export const PARTICLE_VERT = /* glsl */ `
attribute vec4 aP0;
attribute vec4 aV0;
attribute vec4 aK;
attribute vec4 aC;
attribute vec4 aD;
uniform float uFxTime;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vInfo;
void main() {
  float life = aV0.w;
  float born = uFxTime - aP0.w;
  float age = clamp( born / max( life, 1.0 ), 0.0, 1.0 );
  if ( life <= 0.0 || born < -1.0 || born >= life ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  float t = max( born, 0.0 ) / 60.0;
  float shape = aK.x;
  float k = max( aD.x, 0.01 );
  float e = exp( -k * t );
  vec3 g = vec3( 0.0, -aD.y, 0.0 );
  vec3 pos = aP0.xyz;
  vec3 vel = aV0.xyz;
  if ( shape < 2.5 || shape > 3.5 ) {
    pos += aV0.xyz * ( 1.0 - e ) / k + g * ( t / k - ( 1.0 - e ) / ( k * k ) );
    vel = aV0.xyz * e + g * ( 1.0 - e ) / k;
  }
  vec4 mv = viewMatrix * vec4( pos, 1.0 );
  float size = aK.y * mix( 1.0, aK.w, age );
  vec2 q = position.xy;
  vec2 off = q * size;
  if ( shape > 0.5 && shape < 1.5 ) {
    vec3 vv = ( viewMatrix * vec4( vel, 0.0 ) ).xyz;
    float sp = length( vv.xy );
    vec2 d = sp > 1e-4 ? vv.xy / sp : vec2( 0.0, 1.0 );
    off = d * q.x * ( size + aD.z * sp ) + vec2( -d.y, d.x ) * q.y * size;
  } else if ( shape > 2.5 && shape < 3.5 ) {
    vec3 dv = ( viewMatrix * vec4( vel, 0.0 ) ).xyz;
    float dl = length( dv.xy );
    vec2 d = dl > 1e-4 ? dv.xy / dl : vec2( 1.0, 0.0 );
    off = d * q.x * length( vel ) * min( 1.0, 0.4 + age * 4.0 ) + vec2( -d.y, d.x ) * q.y * size;
  } else if ( shape > 3.5 ) {
    float a = aK.z * 6.2831853 + age * ( aK.z - 0.5 ) * 22.0;
    float c = cos( a );
    float s = sin( a );
    vec2 qq = vec2( q.x, q.y * 0.4 );
    off = vec2( qq.x * c - qq.y * s, qq.x * s + qq.y * c ) * size;
  }
  mv.xy += off;
  gl_Position = projectionMatrix * mv;
  vUv = q * 2.0;
  vCol = aC;
  vInfo = vec4( shape, age, aK.z, aD.w );
}
`;

export const PARTICLE_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uFxAmbient;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vInfo;
void main() {
  float shape = vInfo.x;
  float age = vInfo.y;
  vec3 col = vCol.rgb;
  float r = length( vUv );
  float a;
  if ( shape < 0.5 ) {
    /* puff: a soft disc that thins as it grows */
    a = smoothstep( 1.0, 0.1, r );
    a *= a * min( 1.0, age * 8.0 + 0.35 ) * pow( 1.0 - age, 1.4 ) * vInfo.w;
  } else if ( shape < 1.5 ) {
    /* streak: head at +x, tapered tail; sparks cool towards red */
    float w = 1.0 - abs( vUv.y );
    a = w * w * smoothstep( -1.0, 0.5, vUv.x ) * smoothstep( 1.0, 0.75, vUv.x ) * ( 1.0 - age * age );
    col = mix( col, col * vec3( 1.0, 0.3, 0.05 ), vInfo.w * age );
  } else if ( shape < 2.5 ) {
    /* flare: the contact flash */
    float core = max( 0.0, 1.0 - r );
    vec2 p = abs( vUv );
    float arms = max( 0.0, 1.0 - p.x ) * exp( -p.y * 16.0 ) + max( 0.0, 1.0 - p.y ) * exp( -p.x * 16.0 );
    float f = 1.0 - age;
    a = ( core * core * core * 1.7 + arms * max( 0.0, 1.0 - r ) ) * f * f * vInfo.w;
  } else if ( shape < 3.5 ) {
    /* slash mark: a thin line pointed at both ends */
    float along = max( 0.0, 1.0 - abs( vUv.x ) );
    float f = 1.0 - age;
    a = exp( -vUv.y * vUv.y * 10.0 ) * sqrt( along ) * smoothstep( 0.0, 0.3, along ) * f * f * vInfo.w;
  } else {
    /* chaff */
    a = ( 1.0 - smoothstep( 0.7, 1.0, max( abs( vUv.x ), abs( vUv.y ) ) ) ) * ( 1.0 - smoothstep( 0.6, 1.0, age ) ) * vInfo.w;
  }
  if ( a < 0.004 ) discard;
  col *= mix( vec3( 1.0 ), uFxAmbient, vCol.a );
  gl_FragColor = vec4( col * a, a * vCol.a );
}
`;

// TRAIL — a ribbon in world space, rebuilt on the CPU while a swing is live (src/fx/trail.js).
//   position  world · aT: u along the ribbon (0 tail … 1 head) · v across (0 inner … 1 the blade's tip) · alpha · seed
//   aCol      colour (linear, HDR)
export const TRAIL_VERT = /* glsl */ `
attribute vec4 aT;
attribute vec3 aCol;
varying vec4 vT;
varying vec3 vTC;
void main() {
  vT = aT;
  vTC = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
}
`;

export const TRAIL_FRAG = /* glsl */ `
precision highp float;
varying vec4 vT;
varying vec3 vTC;
void main() {
  float v = vT.y;
  /* bright along the tip's path, falling off towards the inner edge; faint streaks along the motion */
  float edge = pow( v, 3.0 );
  float streak = 0.82 + 0.18 * sin( v * 41.0 + vT.w * 30.0 ) * sin( v * 17.0 + vT.w * 11.0 );
  float a = vT.z * ( 0.05 * smoothstep( 0.0, 0.5, v ) + 0.95 * edge ) * streak;
  if ( a < 0.003 ) discard;
  gl_FragColor = vec4( vTC * a, a * 0.85 );
}
`;

// DECALS — instanced quads lying on a surface (src/fx/decals.js).
//   aDP  centre x, y, z · size (m, half extent)
//   aDN  surface normal x, y, z · rotation about it (radians)
//   aDK  kind · seed 0..1 · birth (frames) · life (frames; 0 = free)
// Kinds: 0 blood splash (living men only) · 1 blade scratch on stone · 2 pale dust smudge (the undead) · 3 scorch.
export const DECAL_VERT = /* glsl */ `
attribute vec4 aDP;
attribute vec4 aDN;
attribute vec4 aDK;
uniform float uFxTime;
varying vec2 vUv;
varying vec4 vDK;
void main() {
  float born = uFxTime - aDK.z;
  if ( aDK.w <= 0.0 || born < -1.0 || born >= aDK.w ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  vec3 n = normalize( aDN.xyz );
  vec3 t = normalize( abs( n.y ) < 0.99 ? cross( vec3( 0.0, 1.0, 0.0 ), n ) : vec3( 1.0, 0.0, 0.0 ) );
  vec3 b = cross( n, t );
  float c = cos( aDN.w );
  float s = sin( aDN.w );
  vec2 q = position.xy * 2.0;
  vec2 qr = vec2( q.x * c - q.y * s, q.x * s + q.y * c );
  vec3 wp = aDP.xyz + ( t * qr.x + b * qr.y ) * aDP.w + n * 0.012;
  vUv = q;
  vDK = vec4( aDK.x, aDK.y, max( born, 0.0 ), clamp( born / aDK.w, 0.0, 1.0 ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

export const DECAL_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uFxAmbient;
varying vec2 vUv;
varying vec4 vDK;
float fxHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float fxNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( fxHash( i ), fxHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( fxHash( i + vec2( 0.0, 1.0 ) ), fxHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  float kind = vDK.x;
  float seed = vDK.y;
  vec2 p = vUv;
  float r = length( p );
  vec3 col;
  vec3 glow = vec3( 0.0 );
  float a;
  if ( kind < 0.5 ) {
    /* blood: an irregular pool that spreads in 8 frames, with satellite drops */
    float grow = 0.35 + 0.65 * min( 1.0, vDK.z / 8.0 );
    float ang = atan( p.y, p.x );
    float edge = 0.42 + 0.2 * fxNoise( vec2( ang * 1.6 + seed * 10.0, seed * 7.0 ) ) + 0.1 * fxNoise( vec2( ang * 5.0, seed * 3.0 ) );
    float blob = smoothstep( edge, edge - 0.07, r / grow );
    vec2 g = p * 3.2 + seed * 17.0;
    vec2 id = floor( g );
    float h = fxHash( id );
    vec2 f = fract( g ) - 0.5 + ( vec2( fxHash( id + 3.1 ), fxHash( id + 7.7 ) ) - 0.5 ) * 0.4;
    float drop = step( 0.7, h ) * smoothstep( 0.2 * h, 0.2 * h - 0.06, length( f ) ) * step( r, 0.92 ) * step( 0.5, grow );
    a = max( blob, drop ) * 0.86;
    col = vec3( 0.15, 0.011, 0.009 );
  } else if ( kind < 1.5 ) {
    /* scratch: a dark gash along x with pale chipped stone around it */
    float along = smoothstep( 1.0, 0.75, abs( p.x ) );
    float y = p.y + 0.05 * sin( p.x * 9.0 + seed * 30.0 );
    float w = 0.035 + 0.05 * ( 1.0 - abs( p.x ) );
    float gash = smoothstep( w, w * 0.35, abs( y ) ) * along;
    float chip = smoothstep( 0.3, 0.0, abs( y ) ) * fxNoise( p * 13.0 + seed * 5.0 ) * along * 0.55;
    a = max( gash * 0.9, chip );
    col = mix( vec3( 0.6, 0.58, 0.54 ), vec3( 0.03 ), gash / max( a, 1e-4 ) * 0.9 );
  } else if ( kind < 2.5 ) {
    /* pale dust settled on the ground */
    a = smoothstep( 1.0, 0.15, r ) * ( 0.45 + 0.55 * fxNoise( p * 4.0 + seed * 9.0 ) ) * 0.34;
    col = vec3( 0.6, 0.64, 0.7 );
  } else {
    /* scorch with embers that die in a second */
    a = smoothstep( 1.0, 0.25, r ) * ( 0.55 + 0.45 * fxNoise( p * 5.0 + seed * 3.0 ) ) * 0.62;
    col = vec3( 0.014, 0.012, 0.01 );
    float em = step( 0.9, fxHash( floor( p * 9.0 + seed * 31.0 ) ) ) * max( 0.0, 1.0 - vDK.z / 55.0 ) * smoothstep( 0.9, 0.3, r );
    glow = vec3( 3.2, 0.95, 0.16 ) * em;
  }
  a *= 1.0 - smoothstep( 0.82, 1.0, vDK.w );
  if ( a < 0.004 && glow.r < 0.004 ) discard;
  gl_FragColor = vec4( col * uFxAmbient * a + glow, a );
}
`;
