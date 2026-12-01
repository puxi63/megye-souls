// The stone shader (W-14, TERV 7.4, 7.6): MeshStandardMaterial + onBeforeCompile for the instanced sarsens.
//
// World-space triplanar sandstone (colour: the planes whose weight matters, each in a dynamic branch with an explicit
// LOD; the detail normal only from the dominant plane and only near the camera), crustose lichen in pale grey and
// yellow-green on the faces that look up (one more fetch, masks), a darker "wet" lower third, grass stain at the
// foot, baked vertex AO. Fog and local lights come from the shared chunks of the atmosphere (W-12).
//
// Per-instance attribute aStone: ground height (world y), height above the ground (m), random 0..1, lichen share.
// Geometry attribute aAO: baked ambient occlusion 0..1.
//
// W-28 "Magas" texture tier (#define SOULS_TEX_HIGH, its own program; the "Közepes" one samples as before): textureGrad
// everywhere (anisotropic filtering), a one-tap parallax offset of the sampling position along the surface within
// uSHigh.y metres (the dominant plane's height), and the ORM map (R AO on the indirect light, G roughness).

export const STONE_VERT_PARS = /* glsl */ `
attribute float aAO;
attribute vec4 aStone;
varying vec3 vSWorld;
varying vec3 vSNormal;
varying vec4 vSInfo;   /* height above the ground / stone height, AO, random, lichen share */
`;

export const STONE_VERT_MAIN = /* glsl */ `
{
  vec4 sW = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
  vSWorld = sW.xyz;
  vSNormal = inverseTransformDirection( transformedNormal, viewMatrix );
  vSInfo = vec4( ( sW.y - aStone.x ) / max( aStone.y, 0.1 ), aAO, aStone.z, aStone.w );
}
`;

export const STONE_FRAG_PARS = /* glsl */ `
uniform sampler2D uSAlbedo;
uniform sampler2D uSNormal;
uniform sampler2D uSLichen;
uniform vec4 uSScale;      /* stone period (m), lichen period (m), log2(stone size / period), log2(lichen size / period) */
uniform vec4 uSParams;     /* detail normal strength, normal fade start (m), normal fade end (m), wet darkening */
uniform vec3 uSTint;       /* the stone colour gain (TERV 7.6: #8d8a80 by day) */
uniform vec3 uSLichenA;    /* pale grey lichen (linear) */
uniform vec3 uSLichenB;    /* yellow-green lichen (linear) */
#ifdef SOULS_TEX_HIGH
uniform sampler2D uSOrm;
uniform vec4 uSHigh;       /* parallax depth (m), parallax fade end (m), ORM AO strength, ORM roughness strength */
#endif
varying vec3 vSWorld;
varying vec3 vSNormal;
varying vec4 vSInfo;
`;

/** Replaces <map_fragment>: sets diffuseColor.rgb and the locals sN (world normal), sRough, sAO. */
export const STONE_FRAG_MAIN = /* glsl */ `
vec3 sDx = dFdx( vSWorld );
vec3 sDy = dFdy( vSWorld );
vec3 sNg = normalize( vSNormal );
vec3 sAw = abs( sNg );
sAw = sAw * sAw;
sAw = sAw * sAw;
sAw /= ( sAw.x + sAw.y + sAw.z );
float sLod = 0.5 * log2( max( max( dot( sDx, sDx ), dot( sDy, sDy ) ), 1e-12 ) );
float sL = sLod + uSScale.z;
int sDom = sAw.x > sAw.y ? ( sAw.x > sAw.z ? 0 : 2 ) : ( sAw.y > sAw.z ? 1 : 2 );
float sDist = length( vViewPosition );
vec3 sWp = vSWorld;
#ifdef SOULS_TEX_HIGH
/* gradients of the dominant plane's coordinates (per metre) */
vec2 sGx = sDom == 0 ? sDx.zy : sDom == 1 ? sDx.xz : sDx.xy;
vec2 sGy = sDom == 0 ? sDy.zy : sDom == 1 ? sDy.xz : sDy.xy;
#define S_SMP( T, UV, L, GX, GY ) textureGrad( T, UV, GX, GY )
/* parallax: the visible point of a raised texel lies towards the camera along the surface */
if ( sDist < uSHigh.y ) {
  vec2 sUv0 = ( sDom == 0 ? vSWorld.zy : sDom == 1 ? vSWorld.xz : vSWorld.xy ) / uSScale.x;
  float sPh = textureGrad( uSNormal, sUv0, sGx / uSScale.x, sGy / uSScale.x ).z;
  vec3 sV = normalize( cameraPosition - vSWorld );
  float sVn = dot( sV, sNg );
  sWp += ( sV - sNg * sVn ) / max( sVn, 0.3 ) * ( ( sPh - 0.5 ) * uSHigh.x * ( 1.0 - smoothstep( uSHigh.y * 0.55, uSHigh.y, sDist ) ) );
}
#else
#define S_SMP( T, UV, L, GX, GY ) textureLod( T, UV, L )
#endif
vec3 sP = sWp / uSScale.x;
vec3 sAlb = vec3( 0.0 );
if ( sAw.x > 0.04 ) sAlb += S_SMP( uSAlbedo, sP.zy, sL, sDx.zy / uSScale.x, sDy.zy / uSScale.x ).rgb * sAw.x;
if ( sAw.y > 0.04 ) sAlb += S_SMP( uSAlbedo, sP.xz, sL, sDx.xz / uSScale.x, sDy.xz / uSScale.x ).rgb * sAw.y;
if ( sAw.z > 0.04 ) sAlb += S_SMP( uSAlbedo, sP.xy, sL, sDx.xy / uSScale.x, sDy.xy / uSScale.x ).rgb * sAw.z;
sAlb /= ( step( 0.04, sAw.x ) * sAw.x + step( 0.04, sAw.y ) * sAw.y + step( 0.04, sAw.z ) * sAw.z );
/* the dominant plane: detail normal + height (near only), lichen masks */
vec2 sUv = sDom == 0 ? sWp.zy : sDom == 1 ? sWp.xz : sWp.xy;
float sNw = uSParams.x * ( 1.0 - smoothstep( uSParams.y, uSParams.z, sDist ) );
vec3 sN = sNg;
float sH = 0.5;
float sOrmAo = 1.0;
float sOrmR = -1.0;
if ( sNw > 0.0 ) {
  vec4 n4 = S_SMP( uSNormal, sUv / uSScale.x, sL, sGx / uSScale.x, sGy / uSScale.x );
#ifdef SOULS_TEX_HIGH
  vec4 o4 = textureGrad( uSOrm, sUv / uSScale.x, sGx / uSScale.x, sGy / uSScale.x );
  float sOk = sNw / uSParams.x;
  sOrmAo = mix( 1.0, o4.r, uSHigh.z * sOk );
  sOrmR = o4.g;
#endif
  vec2 tn = ( n4.xy * 2.0 - 1.0 ) * sNw;
  sH = mix( 0.5, n4.z, sNw / uSParams.x );
  vec3 pert = sDom == 0 ? vec3( 0.0, tn.y, tn.x ) : sDom == 1 ? vec3( tn.x, 0.0, tn.y ) : vec3( tn.x, tn.y, 0.0 );
  sN = normalize( sNg + pert );
}
vec3 sLm = S_SMP( uSLichen, sUv / uSScale.y + vSInfo.z * 7.3, sLod + uSScale.w, sGx / uSScale.y, sGy / uSScale.y ).rgb;
/* lichen grows on what looks up and catches rain: the tops and shoulders, less on the sheer faces, none at the wet foot */
float sUp = smoothstep( -0.15, 0.75, sNg.y );
float sCov = vSInfo.w * ( 0.25 + 0.75 * sUp ) * smoothstep( 0.12, 0.45, vSInfo.x );
float sGrey = smoothstep( 1.0 - sCov, 1.08 - sCov * 0.75, sLm.r * ( 0.75 + 0.5 * sLm.b ) );
float sYel = smoothstep( 1.0 - sCov * 0.8, 1.06 - sCov * 0.6, sLm.g * ( 0.7 + 0.6 * sLm.b ) ) * sUp;
vec3 sCol = sAlb * uSTint * ( 0.82 + 0.36 * sH );
sCol = mix( sCol, uSLichenA * ( 0.75 + 0.5 * sLm.b ), sGrey * 0.85 );
sCol = mix( sCol, uSLichenB * ( 0.7 + 0.6 * sLm.b ), sYel * 0.9 );
/* the lower third is darker and wet; the first hand-breadth is stained by soil and turf */
float sWet = ( 1.0 - smoothstep( 0.05, 0.4, vSInfo.x + ( sLm.b - 0.5 ) * 0.12 ) ) * uSParams.w;
sCol *= 1.0 - 0.42 * sWet;
float sFoot = 1.0 - smoothstep( 0.0, 0.07, vSInfo.x + ( sLm.b - 0.5 ) * 0.05 );
sCol = mix( sCol, vec3( 0.05, 0.065, 0.03 ), sFoot * 0.65 );
float sAO = vSInfo.y;
sCol *= 0.6 + 0.4 * sAO;
sAO *= sOrmAo;
float sRough = mix( 0.88, 0.62, sWet ) + 0.08 * ( sGrey + sYel );
#ifdef SOULS_TEX_HIGH
if ( sOrmR >= 0.0 ) sRough = mix( sRough, clamp( sOrmR, 0.4, 1.0 ), uSHigh.w * ( 1.0 - max( sGrey, sYel ) ) * ( 1.0 - sWet ) );
#endif
diffuseColor.rgb = sCol;
`;

const NORMAL_BEGIN = /* glsl */ `
float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
vec3 normal = normalize( ( viewMatrix * vec4( sN, 0.0 ) ).xyz );
vec3 nonPerturbedNormal = normal;
`;

/** Splices the stone chunks into a MeshStandardMaterial shader (onBeforeCompile). */
export function patchStoneShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  const v = shader.vertexShader;
  const f = shader.fragmentShader;
  for (const inc of ['#include <common>', '#include <project_vertex>']) if (!v.includes(inc)) throw new Error(`stone shader: vertex ${inc} missing`);
  for (const inc of ['#include <map_fragment>', '#include <normal_fragment_begin>', '#include <normal_fragment_maps>', '#include <roughnessmap_fragment>', '#include <aomap_fragment>']) {
    if (!f.includes(inc)) throw new Error(`stone shader: ${inc} missing`);
  }
  shader.vertexShader = v
    .replace('#include <common>', `#include <common>\n${STONE_VERT_PARS}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${STONE_VERT_MAIN}`);
  shader.fragmentShader = f
    .replace('#include <common>', `#include <common>\n${STONE_FRAG_PARS}`)
    .replace('#include <map_fragment>', STONE_FRAG_MAIN)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
    .replace('#include <normal_fragment_begin>', NORMAL_BEGIN)
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= sAO;\nreflectedLight.indirectSpecular *= sAO;');
  return shader;
}
