// The grass shaders (W-14, TERV 7.1 / 7.4, JK-23): blades and clumps as instanced geometry, far tufts as alpha-tested
// cards, and the turf-noise layer spliced into the terrain shader. src/world/grass.js owns the uniforms.
//
// Two stages, because everything expensive is the same for all vertices of an instance:
//
// 1. PLACEMENT (GRASS_PLACE_FRAG) — one small off-screen pass per frame, ONE PIXEL PER INSTANCE into three RGBA32F
//    targets (256 texels wide; a layer owns a block of rows). For its instance the pixel shader finds the position
//    (random points of a square that wraps around the camera with `mod`, stratified into cells; the CPU only lists
//    the cells the camera can see, so neither stage touches what is behind the camera — no buffers), rejects it
//    when it is out of range, outside the view, on chalk / soil / stone, in a barrow mouth or under a stone, and
//    otherwise computes the ground height on the terrain's own triangles, the turf colour (the terrain's macro
//    variation), the sun / moon light with ONE hardware-PCF shadow tap at the root, the baked shadow, the hemisphere
//    and local lights, and the analytic fog with its 3D noise:
//      target 0: root position (world xyz), w = stable instance id + keep / 2 (0 = rejected)
//      target 1: lit colour at the root × fog transmittance (rgb), gain towards the tip
//      target 2: in-scattered fog colour (rgb), terrain normal x / z packed
// 2. DRAW (GRASS_BLADE_* / GRASS_CARD_*) — the instanced vertex shaders read those three texels (texelFetch by
//    gl_InstanceID) and only shape the blade: facing, lean, wind, trampling. The blade fragment shader writes the
//    interpolated colour; the cards add one texture fetch and the alpha test (TERV 7.1: alpha test, no A2C).
//
// So the shadow, the fog and the lights on the grass are evaluated once per tuft ("per vertex" of TERV 7.4, 15-19
// times cheaper: measured on the UHD 630 the per-vertex version of the same maths cost 1.8-3.3 ms, NOTES-W14).
// Geometry `position`: x = side (-1 … 1), y = height along the blade (0 … 1), z = blade index inside the tuft.
import { FOG_FUNCS } from './fog.glsl.js';

export const MAX_TRAMPLERS = 8;
/** Width of the placement targets in texels (a power of two: the vertex shaders split gl_InstanceID by shifts). */
export const PLACE_WIDTH = 256;

/** Cells per side of a layer's wrapped square at most (the visible-cell list is a uniform array of MAX_CELLS²). */
export const MAX_CELLS = 10;

export const GRASS_PLACE_VERT = /* glsl */ `
uniform vec2 uGQuad;   /* the layer's rows in the target this frame: NDC y of the first row, of the end */
void main() {
  gl_Position = vec4( position.x, mix( uGQuad.x, uGQuad.y, position.y ), 0.0, 1.0 );
}
`;

export const GRASS_PLACE_FRAG = /* glsl */ `
layout( location = 0 ) out highp vec4 gOut0;
layout( location = 1 ) out highp vec4 gOut1;
layout( location = 2 ) out highp vec4 gOut2;

uniform highp sampler2DArray uTHeight;
uniform highp sampler2DArray uTData;
uniform highp sampler2DArray uTSplat;
uniform highp sampler2DArray uTLight;
uniform vec2 uTShadowMask;
uniform highp sampler2D uGSlot;      /* R8: tile slot per world tile (255 = no tile) */
uniform vec4 uGArea;                 /* first tile x, first tile z, tiles in x, tiles in z */
uniform highp sampler2D uGMask;      /* R8: density mask (holes, stones, worn ground), 0.5 m per texel */
uniform vec4 uGMaskMap;              /* origin x, origin z, 1 / width, 1 / depth */
uniform vec4 uGPatch;                /* patch centre x, z; side S (m); outer range R (m) */
uniform vec4 uGRange;                /* inner fade start, inner fade end, outer fade width (share of R), density cut */
uniform vec2 uGPatchy;               /* tussock patches: instances live where the patch field is above x … y */
uniform vec4 uGRows;                 /* first row of the layer's block, instance count, seed, instances per cell */
uniform float uGCells[ ${MAX_CELLS * MAX_CELLS} ];   /* the cells in view, nearest first: cell x + cell z * cells per side */
uniform float uGGrid;                /* cells per side of the wrapped square */
uniform vec4 uGView;                 /* camera forward x, z, y (unit); the camera's height above the ground (m) */
uniform vec4 uGCull;                 /* camera right x, z (horizontal, unit); tan of half the horizontal FOV; margin (m) */
uniform highp sampler2D uGWindTex;   /* R8 128² noise (the gusts; here the still patch field) */
uniform vec3 uGColour;               /* the turf colour (linear): mean of the terrain's grass layer */
uniform vec4 uGMacro;                /* the terrain's uTMacro: variation amplitude, cavity, dry tint */
uniform vec4 uGLitA;                 /* root colour: direct × n·l, direct constant, ambient, - */
uniform vec4 uGLitB;                 /* tip gain:    direct × n·l, direct constant, ambient, backlight */
/* lights (world space; src/world/grass.js copies them from the sun / moon and the hemisphere light) */
uniform vec3 uGSunDir;
uniform vec3 uGSunCol;
uniform vec3 uGHemiSky;
uniform vec3 uGHemiGround;
uniform highp sampler2DShadow uGShadowMap;
uniform mat4 uGShadowMatrix;
uniform vec4 uGShadowP;              /* on (0/1), intensity, bias, - */
uniform vec4 uSoulsLL[ 9 ];
${FOG_FUNCS}

vec4 gHash4( float n ) {
  vec4 p = fract( vec4( n ) * vec4( 0.1031, 0.1030, 0.0973, 0.1099 ) );
  p += dot( p, p.wzxy + 33.33 );
  return fract( ( p.xxyz + p.yzzw ) * p.zywx );
}

float gLLAtten( float d2, float r ) {
  float q = d2 / ( r * r );
  float w = clamp( 1.0 - q * q, 0.0, 1.0 );
  /* (W-68: the knee from the selection header — 0.25 by day, softer at night: src/render/locallights.js) */
  return w * w / ( 1.0 + d2 * ( uSoulsLL[ 0 ].w > 0.0 ? uSoulsLL[ 0 ].w : 0.25 ) );
}

void main() {
  gOut0 = vec4( 0.0 );
  gOut1 = vec4( 0.0 );
  gOut2 = vec4( 0.0 );
  ivec2 px = ivec2( gl_FragCoord.xy );
  float idx = float( px.x ) + ( float( px.y ) - uGRows.x ) * ${PLACE_WIDTH}.0;
  if ( idx >= uGRows.y ) return;
  /* the texels are compact: slot-th visible cell, j-th instance of that cell (stratified: every cell of the wrapped
     square holds the same number of instances; a lower tier uses the first ones of each cell) */
  float vSlot = floor( idx / uGRows.w );
  float cellId = uGCells[ int( vSlot ) ];
  float inst = cellId * 1024.0 + ( idx - vSlot * uGRows.w );
  vec4 base = gHash4( inst + uGRows.z );
  float cz = floor( cellId / uGGrid );
  base.xy = ( vec2( cellId - cz * uGGrid, cz ) + base.xy ) / uGGrid;

  /* ---- where: the wrapped unit square, own end of range, the view ---- */
  float S = uGPatch.z;
  /* the copy of the point nearest to the camera: world = base * S + k * S (the lattice src/world/grass.js lists by cell) */
  vec2 rel = mod( base.xy * S - uGPatch.xy + 0.5 * S, S ) - 0.5 * S;
  float dist = length( rel );
  /* own threshold: the field thins out over the last part of the range instead of ending in a ring */
  float th = 1.0 - uGRange.z * base.z;
  float keep = 1.0 - smoothstep( th - 0.1, th, dist / uGPatch.w );
  keep *= smoothstep( uGRange.x, uGRange.y, dist + ( base.w - 0.5 ) * ( uGRange.y - uGRange.x ) );
  if ( keep <= 0.0 ) return;
  /* outside the left / right frustum planes or behind the camera: clip w = forward · (p - camera); the unknown
     height of the ground point enters through forward.y, bounded by the camera height plus a 35 deg slope */
  float cw = dot( rel, uGView.xy ) + abs( uGView.z ) * ( uGView.w + 0.7 * dist );
  if ( cw < - uGCull.w || abs( dot( rel, uGCull.xy ) ) > cw * uGCull.z + uGCull.w ) return;
  vec2 w = uGPatch.xy + rel;
  vec2 tile = floor( w / 64.0 );
  vec2 tIdx = tile - uGArea.xy;
  if ( tIdx.x < 0.0 || tIdx.y < 0.0 || tIdx.x >= uGArea.z || tIdx.y >= uGArea.w ) return;
  float slotF = texelFetch( uGSlot, ivec2( tIdx ), 0 ).r * 255.0;
  if ( slotF > 254.5 ) return;
  int slot = int( slotF + 0.5 );
  vec2 loc = w - tile * 64.0;
  vec4 td = textureLod( uTData, vec3( ( loc + 0.5 ) / 65.0, slotF ), 0.0 );
  if ( uGPatchy.x > -1.0 ) {
    /* tussocks stand in drifts with open lawn between: the terrain's macro field (so the drifts read on the ground
       too) plus a finer still field (2-7 m) */
    float pn = textureLod( uGWindTex, w * 0.031, 0.0 ).r;
    keep *= smoothstep( uGPatchy.x, uGPatchy.y, 0.45 * td.b + 0.75 * pn + ( fract( base.w * 13.7 ) - 0.5 ) * 0.22 );
    if ( keep <= 0.0 ) return;
  }
  /* where grass grows: the splat's grass weight and the density mask against the instance's own threshold */
  vec4 sp = textureLod( uTSplat, vec3( ( loc * ( 127.0 / 64.0 ) + 0.5 ) / 128.0, slotF ), 0.0 );
  float mask = textureLod( uGMask, ( w - uGMaskMap.xy ) * uGMaskMap.zw, 0.0 ).r;
  float grow = sp.x * mask;
  float cut = uGRange.w + 0.3 * fract( base.z * 7.31 + base.w * 3.17 );
  if ( grow < cut ) return;
  keep *= 0.55 + 0.45 * smoothstep( cut, cut + 0.3, grow );

  /* ---- the ground: height on the terrain's own triangles (diagonal from (i+1, j) to (i, j+1)), normal, light map ---- */
  vec2 cell = min( floor( loc ), 63.0 );
  vec2 f = loc - cell;
  ivec3 ip = ivec3( ivec2( cell ), slot );
  float h10 = texelFetch( uTHeight, ip + ivec3( 1, 0, 0 ), 0 ).r;
  float h01 = texelFetch( uTHeight, ip + ivec3( 0, 1, 0 ), 0 ).r;
  float h;
  if ( f.x + f.y < 1.0 ) {
    float h00 = texelFetch( uTHeight, ip, 0 ).r;
    h = h00 + ( h10 - h00 ) * f.x + ( h01 - h00 ) * f.y;
  } else {
    float h11 = texelFetch( uTHeight, ip + ivec3( 1, 1, 0 ), 0 ).r;
    h = h11 + ( h01 - h11 ) * ( 1.0 - f.x ) + ( h10 - h11 ) * ( 1.0 - f.y );
  }
  vec3 root = vec3( w.x, h, w.y );
  vec3 n = vec3( td.r * 2.0 - 1.0, 0.0, td.g * 2.0 - 1.0 );
  n.y = sqrt( max( 1e-4, 1.0 - dot( n.xz, n.xz ) ) );
  vec4 lm = textureLod( uTLight, vec3( ( loc * ( 127.0 / 64.0 ) + 0.5 ) / 128.0, slotF ), 0.0 );
  float ao = mix( 1.0, td.a, uGMacro.y ) * lm.r;
  float sh = dot( lm.gb, uTShadowMask ) + ( 1.0 - uTShadowMask.x - uTShadowMask.y );

  /* ---- light: sun / moon with one shadow tap, hemisphere, local lights (all divided by pi) ---- */
  if ( uGShadowP.x > 0.5 ) {
    /* the same 2 cm normal offset as the terrain's shadow (the light's shadow.normalBias): the edges agree */
    vec4 sc = uGShadowMatrix * vec4( root + n * 0.02, 1.0 );
    sc.xyz /= sc.w;
    vec2 e = abs( sc.xy * 2.0 - 1.0 );
    float edge = max( e.x, e.y );
    if ( edge < 1.0 && sc.z < 1.0 ) {
      float tap = textureLod( uGShadowMap, vec3( sc.xy, sc.z + uGShadowP.z ), 0.0 );
      tap = mix( tap, 1.0, smoothstep( 0.9, 1.0, edge ) );
      sh *= mix( 1.0, tap, uGShadowP.y );
    }
  }
  vec3 direct = uGSunCol * ( sh * 0.3183 );
  vec3 ambient = mix( uGHemiGround, uGHemiSky, 0.5 * n.y + 0.5 ) * ( ao * 0.3183 );
  float llN = uSoulsLL[ 0 ].x;
  if ( llN > 0.5 ) {
    vec3 vp = ( viewMatrix * vec4( root + vec3( 0.0, 0.08, 0.0 ), 1.0 ) ).xyz;
    vec3 vn = normalize( ( viewMatrix * vec4( n, 0.0 ) ).xyz );
    for ( int i = 0; i < 4; i ++ ) {
      if ( float( i ) >= llN ) break;
      vec4 lp = uSoulsLL[ 1 + 2 * i ];
      vec3 lv = lp.xyz - vp;
      float d2 = dot( lv, lv );
      /* grass stands up into the light: half-Lambert instead of the ground's cosine */
      if ( d2 < lp.w * lp.w ) ambient += uSoulsLL[ 2 + 2 * i ].rgb * ( gLLAtten( d2, lp.w ) * ( 0.5 + 0.5 * max( dot( vn, lv * inversesqrt( max( d2, 1e-6 ) ) ), 0.0 ) ) * 0.3183 );
    }
  }

  /* ---- colour: the terrain's macro variation and dry tint (terrain.glsl.js), own tint ---- */
  vec3 col = uGColour * mix( 1.0 - uGMacro.x, 1.0 + uGMacro.x, td.b );
  col = mix( col, col * vec3( 1.10, 1.03, 0.78 ), clamp( ( td.b - 0.45 ) * 2.0, 0.0, 1.0 ) * uGMacro.z );
  col *= 0.86 + 0.28 * fract( base.z * 5.77 + base.w * 9.1 );
  float ndl = max( dot( n, uGSunDir ), 0.0 );
  /* thin blades let the low sun through when the camera looks towards it */
  float back = pow( max( dot( normalize( root - cameraPosition ), uGSunDir ), 0.0 ), 3.0 ) * uGLitB.w;
  vec3 cA = col * ( direct * ( ndl * uGLitA.x + uGLitA.y ) + ambient * uGLitA.z );
  vec3 cB = col * ( direct * ( ndl * uGLitB.x + uGLitB.y + back ) + ambient * uGLitB.z );
  float gain = dot( cB, vec3( 0.3, 0.6, 0.1 ) ) / max( dot( cA, vec3( 0.3, 0.6, 0.1 ) ), 1e-5 );

  /* ---- fog (the same analytic fog as everything else, evaluated once per tuft) ---- */
  float fT;
  vec3 fC;
  soulsFogParts( root + vec3( 0.0, 0.06, 0.0 ), fT, fC );
  /* w: the instance's stable id (the draw's random numbers) + keep / 2 in the fraction */
  gOut0 = vec4( root, inst + 0.5 * keep );
  gOut1 = vec4( cA * fT, min( gain, 8.0 ) );
  gOut2 = vec4( fC, floor( n.x * 127.0 + 128.0 ) * 256.0 + floor( n.z * 127.0 + 128.0 ) );
}
`;

/** Shared by the draw vertex shaders: the placement texel of this instance. */
const PLACED = /* glsl */ `
uniform highp sampler2D uGP0;
uniform highp sampler2D uGP1;
uniform highp sampler2D uGP2;
uniform float uGRow0;
uniform vec4 uGWind;                 /* direction x, z; strength; time (s) */
uniform highp sampler2D uGWindTex;   /* R8 128² scrolling gust noise */
float gHash( float n ) { return fract( sin( n ) * 43758.5453 ); }
`;

/** Blades and clumps: one program, two materials (uniform sets). */
export const GRASS_BLADE_VERT = /* glsl */ `
uniform vec4 uGSize;       /* blade height min, max (m); half width at the root (m); tuft spread (m) */
uniform vec4 uGShape;      /* lean (share of height), wind sway (share of height), flutter, facing spread (rad) */
uniform vec4 uGTint;       /* root shade, tip shade, dry share, - */
uniform vec4 uGTrample[ ${MAX_TRAMPLERS} ];   /* world xyz, radius */
uniform float uGTrampleN;
varying vec3 vGCol;
${PLACED}
void main() {
  ivec2 px = ivec2( gl_InstanceID & ${PLACE_WIDTH - 1}, int( uGRow0 ) + ( gl_InstanceID >> ${Math.log2(PLACE_WIDTH)} ) );
  vec4 p0 = texelFetch( uGP0, px, 0 );
  if ( p0.w <= 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  vec4 p1 = texelFetch( uGP1, px, 0 );
  vec4 p2 = texelFetch( uGP2, px, 0 );
  float id = floor( p0.w );
  float keep = ( p0.w - id ) * 2.0;
  float pn = p2.a;
  vec3 nrm = vec3( ( floor( pn / 256.0 ) - 128.0 ) / 127.0, 0.0, ( mod( pn, 256.0 ) - 128.0 ) / 127.0 );
  nrm.y = sqrt( max( 1e-4, 1.0 - dot( nrm.xz, nrm.xz ) ) );
  float b = position.z;
  float t = position.y;
  float r1 = gHash( id * 0.917 + b * 13.1 );
  float r2 = gHash( id * 0.573 + b * 7.7 + 3.1 );
  float r3 = gHash( id * 0.239 + b * 3.3 + 7.9 );
  /* the blade's own root inside the tuft */
  float ta = r2 * 6.2832;
  vec3 root = p0.xyz + vec3( cos( ta ), 0.0, sin( ta ) ) * ( uGSize.w * sqrt( r1 ) );
  float hgt = mix( uGSize.x, uGSize.y, r1 * r1 ) * ( 0.6 + 0.4 * keep );
  float dist = length( root.xz - cameraPosition.xz );
  /* facing: towards the camera, turned by its own random angle (never edge-on from everywhere) */
  vec2 toCam = ( cameraPosition.xz - root.xz ) / max( dist, 1e-3 );
  float fa = ( r3 - 0.5 ) * uGShape.w;
  vec2 fwd = vec2( toCam.x * cos( fa ) - toCam.y * sin( fa ), toCam.x * sin( fa ) + toCam.y * cos( fa ) );
  vec3 right = vec3( - fwd.y, 0.0, fwd.x );
  /* lean (own direction), wind (gust noise scrolling down-wind, flutter), trampling */
  float la = r2 * 12.57 + b;
  vec2 bend = vec2( cos( la ), sin( la ) ) * ( uGShape.x * ( 0.4 + r3 ) );
  float gust = textureLod( uGWindTex, root.xz * 0.045 - uGWind.xy * ( uGWind.w * 0.11 ), 0.0 ).r;
  float fl = sin( uGWind.w * ( 5.0 + 4.0 * r1 ) + r2 * 6.28 + root.x * 1.7 ) * uGShape.z;
  bend += uGWind.xy * ( uGWind.z * uGShape.y * ( gust * 1.6 - 0.35 + fl ) );
  float flat_ = 0.0;
  for ( int i = 0; i < ${MAX_TRAMPLERS}; i ++ ) {
    if ( float( i ) >= uGTrampleN ) break;
    vec4 tp = uGTrample[ i ];
    vec3 dv = root - tp.xyz;
    float d = length( dv );
    if ( d < tp.w ) {
      float p = 1.0 - d / tp.w;
      p = p * p * ( 3.0 - 2.0 * p );
      bend += normalize( dv.xz + vec2( 1e-4 ) ) * ( p * 1.7 );
      flat_ = max( flat_, p );
    }
  }
  float bl = length( bend );
  /* a bent blade keeps its length: it lies down instead of stretching */
  float rise = sqrt( max( 0.04, 1.0 - min( bl * bl, 0.96 ) ) ) * ( 1.0 - 0.8 * flat_ );
  vec3 up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), nrm, 0.6 ) );
  float wid = uGSize.z * ( 0.75 + 0.5 * r3 ) * ( 1.0 - 0.45 * t ) * ( 0.7 + 0.3 * keep ) * ( 1.0 + 0.045 * dist );
  vec3 wp = root + right * ( position.x * wid ) + up * ( hgt * t * mix( 1.0, rise, t ) ) + vec3( bend.x, 0.0, bend.y ) * ( hgt * t * t );
  /* colour: the tuft's lit colour (already fogged), own shade, darker root and lighter tip; a few dry blades */
  vec3 col = p1.rgb * ( 0.84 + 0.32 * r1 );
  col = mix( col, col * vec3( 1.9, 1.4, 0.8 ), step( 1.0 - uGTint.z, r3 ) );
  float shade = mix( uGTint.x, uGTint.y, t ) * ( 1.0 - 0.35 * flat_ * t );
  /* far tussocks lose their dark foot: at a distance they are a soft mottle on the turf, not dots */
  shade = mix( shade, 0.9 + 0.2 * t, smoothstep( 7.0, 20.0, dist ) );
  vGCol = col * ( shade * ( 1.0 + ( p1.a - 1.0 ) * t ) ) + p2.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

export const GRASS_BLADE_FRAG = /* glsl */ `
varying vec3 vGCol;
void main() {
  gl_FragColor = vec4( vGCol, 1.0 );
}
`;

/** Far tufts: camera-facing alpha-tested cards. */
export const GRASS_CARD_VERT = /* glsl */ `
uniform vec4 uGSize;       /* card height min, max (m); width / height; - */
varying vec3 vGCol;
varying vec3 vGFog;
varying vec3 vGUv;         /* u, v, straw share */
${PLACED}
void main() {
  ivec2 px = ivec2( gl_InstanceID & ${PLACE_WIDTH - 1}, int( uGRow0 ) + ( gl_InstanceID >> ${Math.log2(PLACE_WIDTH)} ) );
  vec4 p0 = texelFetch( uGP0, px, 0 );
  if ( p0.w <= 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  vec4 p1 = texelFetch( uGP1, px, 0 );
  vec4 p2 = texelFetch( uGP2, px, 0 );
  float id = floor( p0.w );
  float keep = ( p0.w - id ) * 2.0;
  float r1 = gHash( id * 0.917 );
  float r2 = gHash( id * 0.573 + 3.1 );
  vec3 root = p0.xyz;
  float hgt = mix( uGSize.x, uGSize.y, r1 * r1 ) * ( 0.5 + 0.5 * keep );
  vec2 toCam = normalize( cameraPosition.xz - root.xz + vec2( 1e-4 ) );
  vec3 right = vec3( - toCam.y, 0.0, toCam.x );
  float gust = textureLod( uGWindTex, root.xz * 0.045 - uGWind.xy * ( uGWind.w * 0.11 ), 0.0 ).r;
  vec2 sway = uGWind.xy * ( uGWind.z * 0.12 * ( gust * 1.6 - 0.35 ) * hgt * position.y );
  vec3 wp = root + right * ( position.x * hgt * uGSize.z ) + vec3( sway.x, position.y * hgt - 0.02, sway.y );
  vGCol = p1.rgb * ( 0.88 + 0.24 * r2 ) * ( 1.0 + ( p1.a - 1.0 ) * position.y );
  vGFog = p2.rgb;
  float variant = floor( r2 * 4.0 );
  vGUv = vec3( ( variant + 0.02 + 0.96 * ( position.x + 0.5 ) ) * 0.25, position.y, step( 0.5, gHash( id * 0.311 + 1.7 ) ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;

export const GRASS_CARD_FRAG = /* glsl */ `
uniform sampler2D uGCard;   /* R shade, G alpha, B straw mask */
uniform vec4 uGTint;        /* root shade, tip shade, -, - */
varying vec3 vGCol;
varying vec3 vGFog;
varying vec3 vGUv;
void main() {
  vec4 tx = texture2D( uGCard, vGUv.xy );
  if ( tx.g < 0.4 ) discard;
  vec3 col = vGCol * mix( uGTint.x, uGTint.y, tx.r );
  col = mix( col, col * vec3( 1.9, 1.5, 0.75 ), tx.b * vGUv.z );
  gl_FragColor = vec4( col + vGFog, 1.0 );
}
`;

/**
 * The turf-noise layer of the terrain (TERV 7.4): between the end of the blade field and ~25 m the grass layer of the
 * terrain gets a fine streak texture (blade tips and gaps) so the mown look of the bare texture does not start where
 * the blades end. ONE extra fetch in a dynamic branch, only on grass pixels inside the band; the LOD comes from the
 * derivative the terrain already computed (tLod). Spliced after the terrain's own albedo (src/world/grass.js).
 */
export const TURF_FRAG_PARS = /* glsl */ `
uniform sampler2D uGTurf;    /* R streaks, G mottle, B dry blades */
uniform vec4 uGTurfBand;     /* fade-in start, fade-in end, fade-out start, fade-out end (m) */
uniform vec4 uGTurfK;        /* strength, period (m), log2(size / period), dry gain */
`;

export const TURF_FRAG = /* glsl */ `
{
  float gT = uGTurfK.x * tW.x * smoothstep( uGTurfBand.x, uGTurfBand.y, tDist ) * ( 1.0 - smoothstep( uGTurfBand.z, uGTurfBand.w, tDist ) );
  if ( gT > 0.02 && uTDebug == 0 ) {
    vec3 gN = textureLod( uGTurf, vTWorld.xz / uGTurfK.y, tLod + uGTurfK.z ).rgb;
    tAlbedo *= 1.0 + gT * ( ( gN.r - 0.5 ) * 1.6 + ( gN.g - 0.5 ) * 0.5 );
    tAlbedo = mix( tAlbedo, tAlbedo * vec3( 1.5, 1.3, 0.8 ), gT * gN.b * uGTurfK.w );
  }
}
diffuseColor.rgb = tAlbedo;
`;

/** Splices the turf-noise layer into the terrain shader (a terrain.addShaderPatch callback). */
export function patchTerrainTurf(shader, uniforms) {
  const hook = 'diffuseColor.rgb = tAlbedo;';
  if (!shader.fragmentShader.includes(hook)) throw new Error('grass: the terrain shader changed (turf hook missing)');
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${TURF_FRAG_PARS}`)
    .replace(hook, TURF_FRAG);
}
