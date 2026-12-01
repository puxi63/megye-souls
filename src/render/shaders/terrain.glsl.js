// The terrain shader (W-11, TERV 7.1 / 7.4, JK-22): MeshStandardMaterial + onBeforeCompile, one program for every
// tile and LOD. src/world/terrain.js owns the textures and uniforms; patchTerrainShader() splices these chunks in.
//
// Vertex: shared grid geometry per LOD (positions = metres inside the tile, y = 1 on the skirt), instanced per tile
// (aTile = origin x, z relative to the mesh, tile slot, own grid step; aNb = the neighbours' grid steps W, E, N, S).
// The height comes from a 65 x 65 R32F texture layer per tile (texelFetch). On an edge whose neighbour is coarser the
// vertex is moved onto the neighbour's segment (stitching), and the skirts hang `uTSkirt` metres below the edges —
// both against cracks between LODs (TERV 7.4).
//
// Fragment — the fetch budget of TERV 7.4 / JK-22, kept small because the Intel compiler drops a large shader to
// SIMD8 (measured: the first, triplanar version cost 4.2-5.6 ms full-screen; NOTES-W11):
//   always:    tile data (macro normal, macro variation, cavity) · splat · light map (W-16 bake: R sky/AO, G sun, B moon)
//   layers:    only the TWO largest splat weights; near: layer-1 colour + normal/height, layer-2 colour; far: colours
//   scale:     2 m period near, 9 m beyond 22 m, both only in the 18-22 m band ("Közepes"; W-16 narrowed it from
//              16-24 m) and there the second layer takes the far scale alone; the detail normal only within 20 m
//   steep:     ONE projection per pixel — the ground plane, above ~40 deg the dominant vertical plane (no blend)
//   => near 6, band 7, far 5 texture fetches + the shadow PCF (3 taps inside the 30 m box — W-16, terrain only). The
//   optional fetches sit in dynamic branches and use textureLod with a LOD from the world-position derivatives taken
//   before any branch.
// Lighting: the MeshStandardMaterial family (fog, shadows, hemisphere, W-12 IBL), but the DIRECT light is Lambert only
// (TERRAIN_DIRECT_LAMBERT: at roughness 0.8-0.95 the GGX lobe is a faint sheen and cost 0.5-0.8 ms).
// Debug views (uniform, no program change): 1 LOD colours, 2 splat weights, 3 macro normal, 4 flat grey, 5 layer index.
//
// W-28 "Magas" texture tier (#define SOULS_TEX_HIGH, its own program; the "Közepes" program is unchanged): every
// detail fetch is a textureGrad (anisotropic filtering works; the LOD bias scales the gradients), the near layer-1 fetch
// reads the ORM array too (R AO on the indirect light, G roughness), and the path layers (chalk, soil, rock) get a
// two-tap parallax offset on the ground plane within uTHigh.y metres.
//
// W-31 low-poly branch (the stylized style only; src/world/lowpoly.js): the program text of the current style is not
// touched — patchTerrainShader() splices another fragment chunk when styleActive(). Vertex: unchanged (the heights
// in uTHeight are the snapped ones: 2 m facets where the ground is smooth). Fragment: no detail textures — the facet
// normal from the position derivatives, a palette grass ramp (height, macro, the facet's slope, a jitter per 2 m
// triangle), a bank colour on steep facets, the painted patches of the baked paint
// map and the splat layers (path, mud, rock), each thresholded per pixel at 0.5 with an anti-aliased step (clean path
// edges at any facet size), the baked light map / cavity as before. Fetches: tile data, splat, light map, paint = 4.
import { styleActive } from '../style.js';

export const TERRAIN_VERT_PARS = /* glsl */ `
attribute vec4 aTile;
attribute vec4 aNb;
uniform highp sampler2DArray uTHeight;
uniform float uTSkirt;
uniform float uTStitch;
varying vec3 vTWorld;
varying vec2 vTLocal;
flat varying float vTSlot;
flat varying float vTStep;
`;

export const TERRAIN_VERT_NORMAL = /* glsl */ `
vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );
`;

export const TERRAIN_VERT_BEGIN = /* glsl */ `
vec2 tLocal = position.xz;
float tStep = aTile.w;
int tSlot = int( aTile.z + 0.5 );
ivec2 tIp = ivec2( tLocal + 0.5 );
float tCoarse = tStep;
float tAlong = -1.0;
bool tVert = false;
if ( tLocal.x < 0.5 ) { tCoarse = max( tCoarse, aNb.x ); tAlong = tLocal.y; tVert = true; }
else if ( tLocal.x > 63.5 ) { tCoarse = max( tCoarse, aNb.y ); tAlong = tLocal.y; tVert = true; }
else if ( tLocal.y < 0.5 ) { tCoarse = max( tCoarse, aNb.z ); tAlong = tLocal.x; }
else if ( tLocal.y > 63.5 ) { tCoarse = max( tCoarse, aNb.w ); tAlong = tLocal.x; }
float tH;
if ( tAlong >= 0.0 && tCoarse > tStep && uTStitch > 0.5 ) {
  float a0 = floor( tAlong / tCoarse ) * tCoarse;
  float a1 = min( a0 + tCoarse, 64.0 );
  float f = ( tAlong - a0 ) / tCoarse;
  ivec2 p0 = tVert ? ivec2( tIp.x, int( a0 ) ) : ivec2( int( a0 ), tIp.y );
  ivec2 p1 = tVert ? ivec2( tIp.x, int( a1 ) ) : ivec2( int( a1 ), tIp.y );
  tH = mix( texelFetch( uTHeight, ivec3( p0, tSlot ), 0 ).r, texelFetch( uTHeight, ivec3( p1, tSlot ), 0 ).r, f );
} else {
  tH = texelFetch( uTHeight, ivec3( tIp, tSlot ), 0 ).r;
}
// no skirt between two LOD0 tiles (their edges match exactly): a skirt would hang through the barrow chambers under
// a tile edge (W-16); skirts stay wherever a coarser LOD meets the edge
float tEdgeNb = tLocal.x < 0.5 ? aNb.x : tLocal.x > 63.5 ? aNb.y : tLocal.y < 0.5 ? aNb.z : aNb.w;
float tSkirtK = ( tStep < 1.5 && tEdgeNb < 1.5 ) ? 0.0 : 1.0;
tH -= position.y * uTSkirt * tSkirtK;
vec3 transformed = vec3( aTile.x + tLocal.x, tH, aTile.y + tLocal.y );
vTWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vTLocal = tLocal;
vTSlot = aTile.z;
vTStep = tStep;
`;

export const TERRAIN_FRAG_PARS = /* glsl */ `
uniform highp sampler2DArray uTData;
uniform highp sampler2DArray uTSplat;
uniform highp sampler2DArray uTLight;
uniform highp sampler2DArray uTAlbedo;
uniform highp sampler2DArray uTNormal;
uniform vec4 uTScale;
uniform vec4 uTBand;
uniform vec4 uTSteep;
uniform vec4 uTLayerRough;
uniform vec4 uTLayerNrm;
uniform vec4 uTMacro;
uniform vec2 uTShadowMask;
uniform int uTDebug;
#ifdef SOULS_TEX_HIGH
uniform highp sampler2DArray uTOrm;
uniform vec4 uTHigh;   /* parallax depth (m), parallax fade end (m), ORM AO strength, ORM roughness strength */
#endif
varying vec3 vTWorld;
varying vec2 vTLocal;
flat varying float vTSlot;
flat varying float vTStep;
`;

/** W-31: the fragment declarations of the low-poly branch (no detail layer samplers). */
export const TERRAIN_FRAG_PARS_STY = /* glsl */ `
uniform highp sampler2DArray uTData;
uniform highp sampler2DArray uTSplat;
uniform highp sampler2DArray uTLight;
uniform highp sampler2DArray uTPaint;
uniform vec3 uTPal[ 13 ];
uniform vec4 uTLP[ 4 ];
uniform vec4 uTMacro;
uniform vec2 uTShadowMask;
uniform int uTDebug;
varying vec3 vTWorld;
varying vec2 vTLocal;
flat varying float vTSlot;
flat varying float vTStep;
float tAaStep( float e, float v ) {
  float w = max( fwidth( v ) * 0.75, 1e-3 );
  return smoothstep( e - w, e + w, v );
}
`;

/**
 * W-31: replaces <map_fragment> in the low-poly branch. uTPal: grassDark, grass, grassLight, bank, path, mud, rock,
 * dry, lush, flower, pathEdge, shore, bankGrass (linear). uTLP: see src/world/lowpoly.js shaderParams.
 */
export const TERRAIN_FRAG_MAIN_STY = /* glsl */ `
vec3 tDx = dFdx( vTWorld );
vec3 tDy = dFdy( vTWorld );
vec3 tFN = normalize( cross( tDx, tDy ) );
tFN *= tFN.y < 0.0 ? -1.0 : 1.0;
float tSlotF = vTSlot;
vec4 tData = texture( uTData, vec3( ( vTLocal + 0.5 ) / 65.0, tSlotF ) );
vec2 tSplatUv = ( vTLocal * ( 127.0 / 64.0 ) + 0.5 ) / 128.0;
vec4 tW = texture( uTSplat, vec3( tSplatUv, tSlotF ) );
vec4 tLm = texture( uTLight, vec3( tSplatUv, tSlotF ) );
vec3 tPt = texture( uTPaint, vec3( tSplatUv, tSlotF ) ).rgb;
float tDist = length( vViewPosition );
// the facet jitter: one value per 2 m TRIANGLE (cell + which side of the grid diagonal), so the four coplanar 1 m
// triangles of a snapped 2 m facet share it (a per-vertex value drew a 1 m checker)
vec2 tCell = floor( vTWorld.xz * 0.5 );
vec2 tCf = vTWorld.xz * 0.5 - tCell;
float tSide = step( 1.0, tCf.x + tCf.y );
float tHash = fract( sin( dot( tCell + tSide * vec2( 0.37, 0.71 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
float tJit = ( tHash - 0.5 ) * uTLP[ 0 ].w * ( 1.0 - smoothstep( uTLP[ 1 ].w * 0.6, uTLP[ 1 ].w, tDist ) );
// the grass ramp: height (light tops, dark hollows: the landform reads from above), slope (per facet), macro, jitter
float tSl = 1.0 - tFN.y;
float tHn = clamp( ( vTWorld.y - uTLP[ 0 ].x ) * uTLP[ 0 ].y, 0.0, 1.0 );
float tT = clamp( 0.5 + ( tHn - 0.5 ) * uTLP[ 0 ].z + ( tData.b - 0.5 ) * uTLP[ 1 ].z + tJit - tSl * uTLP[ 2 ].x, 0.0, 1.0 );
vec3 tAlbedo = tT < 0.5 ? mix( uTPal[ 0 ], uTPal[ 1 ], tT * 2.0 ) : mix( uTPal[ 1 ], uTPal[ 2 ], tT * 2.0 - 1.0 );
// painted patches (per pixel, edge at 0.5)
tAlbedo = mix( tAlbedo, uTPal[ 7 ], tAaStep( 0.5, tPt.r ) * uTLP[ 3 ].x );
tAlbedo = mix( tAlbedo, uTPal[ 8 ], tAaStep( 0.5, tPt.g ) * uTLP[ 3 ].y );
tAlbedo = mix( tAlbedo, uTPal[ 9 ], tAaStep( 0.5, tPt.b ) * uTLP[ 3 ].z );
// steep facets (a per-facet step: the facet decides, so the bank follows the facet edges). W-35: a darker bank GREEN;
// bare soil only on the steepest facets and on a few worn facets of the bank (per-facet hash), so a Shire turf bank
// reads green from the 3/4 camera instead of a big brown patch
float tBank = smoothstep( uTLP[ 1 ].x, uTLP[ 1 ].y, tSl );
tAlbedo = mix( tAlbedo, uTPal[ 12 ] * ( 1.0 + tJit * 0.8 ), tBank );
float tWorn = step( 1.0 - uTLP[ 3 ].w, fract( tHash * 7.13 ) ) * tBank;
tAlbedo = mix( tAlbedo, uTPal[ 3 ], max( smoothstep( uTLP[ 2 ].z, uTLP[ 2 ].w, tSl ), tWorn ) );
// splat layers: a worn ring around the paths, then path, mud, rock — smooth anti-aliased contours of the splat field
float tPathE = tAaStep( uTLP[ 2 ].y, tW.y ) * ( 1.0 - tAaStep( 0.5, tW.y ) );
tAlbedo = mix( tAlbedo, uTPal[ 10 ], tPathE * 0.7 );
tAlbedo = mix( tAlbedo, uTPal[ 4 ] * ( 1.0 + tJit * 0.6 ), tAaStep( 0.5, tW.y ) );
tAlbedo = mix( tAlbedo, uTPal[ 5 ] * ( 1.0 + tJit * 0.6 ), tAaStep( 0.5, tW.z ) );
tAlbedo = mix( tAlbedo, uTPal[ 6 ] * ( 1.0 + tJit ), tAaStep( 0.5, tW.w ) );
vec3 tN = tFN;
float tRough = 0.95;
float tAO = mix( 1.0, tData.a, uTMacro.y ) * tLm.r;
float tBaked = dot( tLm.gb, uTShadowMask ) + ( 1.0 - uTShadowMask.x - uTShadowMask.y );
if ( uTDebug == 1 ) tAlbedo = vTStep < 1.5 ? vec3( 0.8, 0.15, 0.1 ) : vTStep < 3.0 ? vec3( 0.15, 0.7, 0.15 ) : vTStep < 6.0 ? vec3( 0.15, 0.3, 0.85 ) : vec3( 0.85, 0.75, 0.1 );
else if ( uTDebug == 2 ) tAlbedo = tW.x * vec3( 0.15, 0.45, 0.1 ) + tW.y * vec3( 0.9 ) + tW.z * vec3( 0.4, 0.22, 0.08 ) + tW.w * vec3( 0.45, 0.45, 0.6 );
else if ( uTDebug == 4 ) tAlbedo = vec3( 0.5 );
diffuseColor.rgb = tAlbedo;
`;

/** Replaces <map_fragment>: computes the terrain colour, normal (tN, world), roughness (tRough), AO (tAO), baked shadow. */
export const TERRAIN_FRAG_MAIN = /* glsl */ `
// derivatives first, outside every branch
vec3 tDx = dFdx( vTWorld );
vec3 tDy = dFdy( vTWorld );
float tSlotF = vTSlot;
vec4 tData = texture( uTData, vec3( ( vTLocal + 0.5 ) / 65.0, tSlotF ) );
vec2 tSplatUv = ( vTLocal * ( 127.0 / 64.0 ) + 0.5 ) / 128.0;
vec4 tW = texture( uTSplat, vec3( tSplatUv, tSlotF ) );
vec4 tLm = texture( uTLight, vec3( tSplatUv, tSlotF ) );
vec3 tNm = vec3( tData.r * 2.0 - 1.0, 0.0, tData.g * 2.0 - 1.0 );
tNm.y = sqrt( max( 1e-4, 1.0 - dot( tNm.xz, tNm.xz ) ) );
float tDist = length( vViewPosition );
float tFar = smoothstep( uTBand.x, uTBand.y, tDist );
float tNrmW = 1.0 - smoothstep( uTBand.z, uTBand.w, tDist );
// the two largest splat weights
int tI1 = 0; float tW1 = tW.x;
if ( tW.y > tW1 ) { tI1 = 1; tW1 = tW.y; }
if ( tW.z > tW1 ) { tI1 = 2; tW1 = tW.z; }
if ( tW.w > tW1 ) { tI1 = 3; tW1 = tW.w; }
vec4 tWo = tW; tWo[ tI1 ] = -1.0;
int tI2 = 0; float tW2 = tWo.x;
if ( tWo.y > tW2 ) { tI2 = 1; tW2 = tWo.y; }
if ( tWo.z > tW2 ) { tI2 = 2; tW2 = tWo.z; }
if ( tWo.w > tW2 ) { tI2 = 3; tW2 = tWo.w; }
float tB = tW2 / max( tW1 + tW2, 1e-4 );
bool tTwo = tB > 0.05;
// ONE planar projection per pixel: the ground plane, or above uTSteep.x (cos of ~40 deg) the dominant vertical plane
int tProj = ( uTSteep.w > 0.5 && tNm.y < uTSteep.x ) ? ( abs( tNm.x ) > abs( tNm.z ) ? 1 : 2 ) : 0;
vec2 tUv = tProj == 0 ? vTWorld.xz : tProj == 1 ? vTWorld.zy : vTWorld.xy;
float tRho = tProj == 0 ? max( dot( tDx.xz, tDx.xz ), dot( tDy.xz, tDy.xz ) ) : max( dot( tDx, tDx ), dot( tDy, tDy ) );
float tLod = 0.5 * log2( max( tRho, 1e-12 ) ) + uTSteep.z;
float tL1 = float( tI1 );
float tL2 = float( tI2 );
vec4 tA1 = vec4( 0.0 );
vec4 tA2 = vec4( 0.0 );
vec4 tN1 = vec4( 0.5, 0.5, 0.5, 1.0 );
#ifdef SOULS_TEX_HIGH
vec4 tO1 = vec4( 1.0, 0.85, 0.5, 1.0 );
vec2 tGx = ( tProj == 0 ? tDx.xz : tProj == 1 ? tDx.zy : tDx.xy ) * exp2( uTSteep.z );
vec2 tGy = ( tProj == 0 ? tDy.xz : tProj == 1 ? tDy.zy : tDy.xy ) * exp2( uTSteep.z );
#define T_SMP( T, P, L, S ) textureGrad( T, P, tGx / S, tGy / S )
#else
#define T_SMP( T, P, L, S ) textureLod( T, P, L )
#endif
// near scale (2 m): both layers' colour, the first layer's normal + height; far scale (9 m): colour only
if ( tFar < 1.0 ) {
  vec2 uv = tUv / uTScale.x;
  float l = tLod + uTScale.z;
#ifdef SOULS_TEX_HIGH
  // parallax: the path layers on the ground plane, near only; uv + V.xz / V.y * (h - 0.5) * depth (two taps)
  if ( tProj == 0 && tI1 > 0 && tDist < uTHigh.y ) {
    vec3 tV = normalize( cameraPosition - vTWorld );
    vec2 tOff = tV.xz / max( tV.y, 0.3 ) * ( uTHigh.x / uTScale.x ) * ( 1.0 - smoothstep( uTHigh.y * 0.55, uTHigh.y, tDist ) );
    float tPh = T_SMP( uTNormal, vec3( uv, tL1 ), l, uTScale.x ).z;
    tPh = 0.5 * ( tPh + T_SMP( uTNormal, vec3( uv + tOff * ( tPh - 0.5 ), tL1 ), l, uTScale.x ).z );
    uv += tOff * ( tPh - 0.5 );
  }
#endif
  tA1 = T_SMP( uTAlbedo, vec3( uv, tL1 ), l, uTScale.x );
  if ( tNrmW > 0.0 ) tN1 = T_SMP( uTNormal, vec3( uv, tL1 ), l, uTScale.x );
#ifdef SOULS_TEX_HIGH
  if ( tNrmW > 0.0 ) tO1 = T_SMP( uTOrm, vec3( uv, tL1 ), l, uTScale.x );
#endif
  if ( tTwo && tFar <= 0.0 ) tA2 = T_SMP( uTAlbedo, vec3( uv, tL2 ), l, uTScale.x );
}
if ( tFar > 0.0 ) {
  vec2 uv = tUv / uTScale.y;
  float l = tLod + uTScale.w;
  tA1 = mix( tA1, T_SMP( uTAlbedo, vec3( uv, tL1 ), l, uTScale.y ), tFar );
  // inside the band the second layer takes the far scale alone (W-16 G3 trim: one fetch less in the band)
  if ( tTwo ) tA2 = T_SMP( uTAlbedo, vec3( uv, tL2 ), l, uTScale.y );
}
// height blend near (the first layer's high points stay on top at the transition), smooth far
float tH1 = mix( 0.5, tN1.z, tNrmW );
float tHb = clamp( ( 2.0 * tB - 1.0 + ( 0.5 - tH1 ) * 1.2 ) / 0.35 + 0.5, 0.0, 1.0 );
tHb = tTwo ? mix( tB, tHb, tNrmW ) : 0.0;
vec3 tAlbedo = mix( tA1.rgb, tA2.rgb, tHb );
// macro variation against tiling (baked per 1 m in the tile data) and a dry, yellower turf on the grass
float tMac = tData.b;
tAlbedo *= mix( 1.0 - uTMacro.x, 1.0 + uTMacro.x, tMac );
tAlbedo = mix( tAlbedo, tAlbedo * vec3( 1.10, 1.03, 0.78 ), clamp( ( tMac - 0.45 ) * 2.0, 0.0, 1.0 ) * uTMacro.z * tW.x );
// detail normal (UDN on the projection plane) of the first layer, fading out with distance and into layer 2
vec2 tTn = ( tN1.xy * 2.0 - 1.0 ) * ( uTLayerNrm[ tI1 ] * tNrmW * ( 1.0 - 0.7 * tHb ) );
vec3 tPert = tProj == 0 ? vec3( tTn.x, 0.0, tTn.y ) : tProj == 1 ? vec3( 0.0, tTn.y, tTn.x ) : vec3( tTn.x, tTn.y, 0.0 );
vec3 tN = normalize( tNm + tPert );
float tRough = clamp( mix( uTLayerRough[ tI1 ], uTLayerRough[ tI2 ], tHb ) + ( 0.5 - tH1 ) * 0.12, 0.3, 1.0 );
float tAO = mix( 1.0, tData.a, uTMacro.y ) * tLm.r;
float tBaked = dot( tLm.gb, uTShadowMask ) + ( 1.0 - uTShadowMask.x - uTShadowMask.y );
#ifdef SOULS_TEX_HIGH
tAO *= mix( 1.0, tO1.r, uTHigh.z * tNrmW * ( 1.0 - tHb ) );
tRough = mix( tRough, clamp( tO1.g, 0.3, 1.0 ), uTHigh.w * tNrmW * ( 1.0 - tHb ) );
#endif
if ( uTDebug == 1 ) tAlbedo = vTStep < 1.5 ? vec3( 0.8, 0.15, 0.1 ) : vTStep < 3.0 ? vec3( 0.15, 0.7, 0.15 ) : vTStep < 6.0 ? vec3( 0.15, 0.3, 0.85 ) : vec3( 0.85, 0.75, 0.1 );
else if ( uTDebug == 2 ) tAlbedo = tW.x * vec3( 0.15, 0.45, 0.1 ) + tW.y * vec3( 0.9 ) + tW.z * vec3( 0.4, 0.22, 0.08 ) + tW.w * vec3( 0.45, 0.45, 0.6 );
else if ( uTDebug == 3 ) tAlbedo = tNm * 0.5 + 0.5;
else if ( uTDebug == 4 ) tAlbedo = vec3( 0.5 );
else if ( uTDebug == 5 ) tAlbedo = vec3( float( tProj ) * 0.5, tB, float( tI1 ) / 3.0 );
if ( uTDebug >= 1 && uTDebug != 4 ) tN = tNm;
diffuseColor.rgb = tAlbedo;
`;

/**
 * The direct light of the terrain: Lambert diffuse only (replaces <lights_physical_pars_fragment>'s RE_Direct). The
 * terrain's roughness is 0.8-0.95, where the GGX lobe of the physical model is a faint sheen; it cost ~0.5-1 ms of
 * the G3 budget on the UHD 630 (NOTES-W11). Indirect light (hemisphere, W-12's IBL) stays physical.
 */
export const TERRAIN_DIRECT_LAMBERT = /* glsl */ `
#include <lights_physical_pars_fragment>
void RE_Direct_Terrain( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
  reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseColor );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Terrain
`;

/** Shadow PCF taps of the terrain program (src/render/shadows.js reads SOULS_PCF_TAPS; 5 everywhere else). */
export const TERRAIN_PCF_TAPS = 3;

/** Lines spliced into three's chunks (see patchTerrainShader). */
const NORMAL_BEGIN = /* glsl */ `
float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
vec3 normal = normalize( ( viewMatrix * vec4( tN, 0.0 ) ).xyz );
vec3 nonPerturbedNormal = normal;
`;

/**
 * Splices the terrain chunks into a MeshStandardMaterial shader (onBeforeCompile). `chunks` = THREE.ShaderChunk
 * (for the lights chunk); `extra` = further patch functions (W-12 fog / local lights, W-14 grass noise layer) that
 * receive the shader after this one.
 */
export function patchTerrainShader(shader, chunks, uniforms, extra = []) {
  Object.assign(shader.uniforms, uniforms);
  const v = shader.vertexShader;
  if (!v.includes('#include <begin_vertex>') || !v.includes('#include <beginnormal_vertex>')) throw new Error('terrain shader: three vertex chunks changed');
  shader.vertexShader = v
    .replace('#include <common>', `#include <common>\n${TERRAIN_VERT_PARS}`)
    .replace('#include <beginnormal_vertex>', TERRAIN_VERT_NORMAL)
    .replace('#include <begin_vertex>', TERRAIN_VERT_BEGIN);
  const dirHook = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (!chunks.lights_fragment_begin.includes(dirHook)) throw new Error('terrain shader: three lights chunk changed');
  const f = shader.fragmentShader;
  for (const inc of ['#include <map_fragment>', '#include <normal_fragment_begin>', '#include <normal_fragment_maps>', '#include <lights_fragment_begin>', '#include <aomap_fragment>']) {
    if (!f.includes(inc)) throw new Error(`terrain shader: ${inc} missing`);
  }
  // the terrain alone takes the 3-tap shadow PCF (W-16 G3 trim, TERV 7.4 "árnyék 3 tap"); every other program keeps 5
  // W-30: the stylized style's terrain facets (style.glsl.js reads SOULS_STY_TERRAIN; nothing for the current style)
  // W-31: the stylized style draws the low-poly branch (its own chunks; the current style's text is unchanged)
  const lowpoly = styleActive();
  const sty = lowpoly ? '#define SOULS_STY_TERRAIN\n' : '';
  shader.fragmentShader = `${sty}#define SOULS_PCF_TAPS ${TERRAIN_PCF_TAPS}\n${f}`
    .replace('#include <common>', `#include <common>\n${lowpoly ? TERRAIN_FRAG_PARS_STY : TERRAIN_FRAG_PARS}`)
    .replace('#include <lights_physical_pars_fragment>', TERRAIN_DIRECT_LAMBERT)
    .replace('#include <map_fragment>', lowpoly ? TERRAIN_FRAG_MAIN_STY : TERRAIN_FRAG_MAIN)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
    .replace('#include <normal_fragment_begin>', NORMAL_BEGIN)
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <lights_fragment_begin>', chunks.lights_fragment_begin.replace(dirHook, `${dirHook}\n\t\tdirectLight.color *= tBaked;`))
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= tAO;\nreflectedLight.indirectSpecular *= tAO;');
  for (const fn of extra) fn(shader);
  return shader;
}
