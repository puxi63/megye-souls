// The barrow interiors at run time (W-16, TERV 3.2 / 3.4 / 4.8 / 7.1 / 7.4): loads the baked kit of
// tools/lightbake/barrowbake.mjs (assets/props/barrow/<id>.{json,bin}) and puts it into the scene, the physics and the
// camera / AI zones; drives the barrow atmosphere (W-12 setInterior), the cold glow, the Z04 sun shaft and the doors.
//
//   import { createBarrows } from './areas/barrow-downs/chamber.js';
//   // in the area scene, after the terrain and the atmosphere, BEFORE the warm-up (one new program: the barrow material)
//   const barrows = await createBarrows(ctx, { scene, terrain, atmos, phys, rig /* W-07 getCameraRig(ctx), optional */,
//                                               only: ['z04', 'z13'] /* default: all five */ });
//   barrows.update(camera, dtS, subject)   // every render frame; subject = { x, y, z } (world feet) of the player — the
//                                          // interior weight (atmos.setInterior) follows it; without one: the camera
//   barrows.zones                          // src/world/zones.js (query / interiorAt / list); also added to rig.zones
//   barrows.doors.get('rv2-slab' | 'rv3-wedge' | 'rv4-crack' | 'rv4-plug' | 't1-slab').set(t)   // 0 closed … 1 open
//   barrows.openRv4(on)                    // W-24b: the end wall falls (crack panel + rubble plug gone, the mouth lets light in)
//   barrows.meshes / barrows.pillars       // three objects (pillars: userData.cameraTransparent, CAT.CAM_PASS colliders)
//   barrows.material                       // the shared barrow material (MeshStandardMaterial + onBeforeCompile)
//   barrows.actorEnv                       // W-16b: the actor light provider (src/render/actorlight.js; registered at
//                                          // creation, unless opts.actorLight === false): .field (probes.js), .stats
//   barrows.stats                          // { barrows, triangles, draws, colliders, interior }
//   barrows.dispose()
//
// The material: one program for every barrow mesh (dry-stone walls, capstones, floors, slabs, cloth, gold, bone …;
// the vertex attribute aMat picks the texture layer or a constant colour). Lighting: the scene's lights (W-12
// hemisphere + local lights + fog come through the shared chunks), the BAKED vertex channels (R AO on the indirect
// light, G² the daylight that falls in at the mouths, scaled by the time of day; A the cold glow #6fcf9a) and the
// analytic sun patch of the Z04 roof hole (the shaft's direction; soft edge).
//
// W-46b: the stylized look (the default game) draws the FLAT KIT instead (flatkit.js: dry-stone blocks, flagstones and
// capstone slabs modelled from the same baked meshes; flat palette colours with a per-stone variation, the joints dark
// earth; no photo texture is loaded). The old look (`&style=current`) keeps the photo kit. `&bkit=photo | flat` forces
// one (A/B). Same meshes, same draws, one program either way (the flat GLSL is put in by the one barrow material's onBeforeCompile).
import * as THREE from 'three';
import { CAT } from '../../phys/math.js';
import { createShafts } from '../../fx/shafts.js';
import { setActorEnvironment } from '../../render/actorlight.js';
import { LL_UNIT } from '../../render/locallights.js';
import { TEXTURE_TIERS } from '../../data/quality/textures.js';
import { styleActive } from '../../render/style.js';
import { getTexPack, sceneOf } from '../../render/texpack.js';
import { BARROWS, barrowById } from '../../world/barrowkit.js';
import { createProbeField } from '../../world/probes.js';
import { createBarrowZones } from '../../world/zones.js';
import { buildFlatKit } from './flatkit.js';

const BASE = 'assets/props/barrow/';
/**
 * W-28: the kit's layers come from the photo pack of the texture tier (src/render/texpack.js; 1024² "Közepes", 2048²
 * "Magas" + a 1024² ORM array; ?tex=proc: the procedural 512² files of tools/lightbake/texgen.mjs). The photo walls are
 * stored upright (the image's top at the top of the wall).
 */
const TEX_LAYERS = ['drystone', 'floor', 'slab'];
/** Texture period per layer (m) — tools/lightbake/texgen.mjs TEX_PERIOD. */
const TEX_PERIOD = [2, 3, 2.5];
/**
 * W-16e: the terrain's own grass and soil layers (assets/textures, SCALE_NEAR 2 m period, downsampled to the kit's 512²)
 * as array layers 3 and 4: the ground-coloured mouth surfaces (CAP: turf on the flat / earth on the cut faces, TURF,
 * EARTH, the brows and tufts) match the terrain around them.
 */
const GROUND_LAYERS = ['grass', 'soil'];
const COLD = 0x6fcf9a;
/** Strength of the baked cold glow (emissive on the albedo). */
const COLD_K = 0.7;

/** Daylight let in at the mouths per time-of-day state (linear RGB × intensity). */
const DAYLIGHT = {
  morning: [1.0, 0.95, 0.86, 1.25],
  noon: [1.0, 0.98, 0.93, 1.45],
  mist: [0.86, 0.87, 0.85, 0.7],
  night: [0.45, 0.55, 0.8, 0.06],
  dawn: [1.0, 0.85, 0.7, 0.55],
};

/**
 * W-16b actor light (src/render/actorlight.js, src/world/probes.js): how the barrow lights the actors in it.
 * env: the baked ambient cube's strength; fill: the share of a local light (torch, cold light) that comes back from
 * the close tomb walls as an even fill, × the probe's enclosure (a corridor ≈ 0.85-0.9, the great chamber ≈ 0.35; its
 * distance is clamped to fillMinD, the walls' distance, not the hand's);
 * sunEdge: the soft edge (m) of the Z04 shaft on an actor; floorAlb / floorEdge: the shaft's floor patch bounced up.
 */
const ACTOR_LIGHT = Object.freeze({ env: 1.0, fill: 0.4, fillMinD: 1.1, chest: 1.1, sunEdge: 0.3, floorAlb: 0.35, floorEdge: 0.9 });

// ------------------------------------------------------------------------------------------------ material

const VERT_PARS = /* glsl */ `
attribute vec4 aBake;
attribute float aMat;
varying vec4 vBake;
varying vec3 vBWorld;
varying vec3 vBNrm;
flat varying int vBMat;
`;
const VERT_MAIN = /* glsl */ `
vBake = aBake;
vBMat = int( aMat + 0.5 );
vBWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vBNrm = normalize( mat3( modelMatrix ) * objectNormal );
`;
// W-46b: the flat kit's extras, put in by onBeforeCompile itself (not by a define: a clone of the material — the
// camera-transparent dither variants — gets MeshStandardMaterial's own defines back from copy())
const VERT_PARS_FLAT = /* glsl */ `
attribute float aVar;
varying float vBVar;
`;
const VERT_MAIN_FLAT = /* glsl */ `
vBVar = aVar;
`;
const FRAG_SAMPLERS = /* glsl */ `
uniform highp sampler2DArray uBAlb;
uniform highp sampler2DArray uBNrm;
`;
const FRAG_PARS_FLAT = /* glsl */ `
varying float vBVar;
`;
const FRAG_PARS = /* glsl */ `
uniform vec3 uBPeriod;
uniform vec3 uBDay;       // daylight let in at the mouths (linear, scaled by the time of day)
uniform vec3 uBCold;      // the cold glow (emissive, scaled)
uniform vec4 uBSunBox;    // Z04 roof hole: x0, x1, z0, z1 (world)
uniform vec4 uBSunY;      // hole y, intensity, softness, active (0/1)
uniform vec3 uBSunDir;    // towards the sun (the shaft's direction)
uniform vec3 uBSunCol;    // linear
uniform vec4 uBCutBox;    // W-46 cut-away (3/4 camera inside a barrow): x0, z0, x1, z1 (world)
uniform vec4 uBCut;       // stub y (camera side), ceiling cut y, on (0 / 1), -
uniform vec2 uBCutHero;   // the hero (world x, z): the camera side is measured from him
#ifdef SOULS_TEX_HIGH
uniform highp sampler2DArray uBOrm;
uniform vec2 uBHigh;      // W-28 "Magas": ORM AO strength, ORM roughness strength
#endif
varying vec4 vBake;
varying vec3 vBWorld;
varying vec3 vBNrm;
flat varying int vBMat;
`;
// mats: 0 WALL, 1 CEIL, 2 FLOOR, 3 STONE, 4 CLOTH, 5 GOLD, 6 METAL, 7 BONE, 8 CRACK, 9 CAP (ground: turf / earth by
// the slope), 10 WOOD, 11 TURF, 12 EARTH, 13 SARSEN (weathered outdoor stone); layers 0 drystone, 1 floor, 2 slab,
// 3 grass, 4 soil (W-16e)
const FRAG_MAP = /* glsl */ `
// W-46: the 3/4 camera's cut-away inside a barrow — inside the barrow's box everything above the ceiling cut goes, and
// on the camera's side of the hero everything above the wall stub (the walls stay as 1.2 m stubs, TERV-2 1.2)
if ( uBCut.z > 0.5 && vBWorld.x > uBCutBox.x && vBWorld.x < uBCutBox.z && vBWorld.z > uBCutBox.y && vBWorld.z < uBCutBox.w ) {
  bool bCamSide = dot( vBWorld.xz - uBCutHero, cameraPosition.xz - uBCutHero ) > 0.0;
  if ( vBWorld.y > uBCut.y || ( bCamSide && vBWorld.y > uBCut.x ) ) discard;
}
int bm = vBMat;
vec3 bN = normalize( vBNrm );
vec3 bA = abs( bN );
int bProj = bA.y > 0.7 ? 0 : ( bA.x > bA.z ? 1 : 2 );
vec2 bUv = bProj == 0 ? vBWorld.xz : bProj == 1 ? vec2( vBWorld.z * sign( bN.x ), vBWorld.y ) : vec2( -vBWorld.x * sign( bN.z ), vBWorld.y );
// CAP: turf (a grassed bank) up to ~75 deg, bare earth only on the near-vertical cuts (one layer per fragment, dithered)
float bTurf = smoothstep( 0.12, 0.3, bN.y + ( fract( sin( dot( floor( vBWorld.xz * 9.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * 0.12 );
float bLayer = ( bm == 0 || bm == 8 ) ? 0.0 : bm == 2 ? 1.0 : bm == 11 ? 3.0 : bm == 12 ? 4.0 : bm == 9 ? ( bTurf > 0.5 ? 3.0 : 4.0 ) : 2.0;
float bPer = bLayer < 0.5 ? uBPeriod.x : bLayer < 1.5 ? uBPeriod.y : bLayer < 2.5 ? uBPeriod.z : 2.0;
vec3 bUvw = vec3( bUv / bPer, bLayer );
vec3 bAlb = texture( uBAlb, bUvw ).rgb;
vec3 bTn = texture( uBNrm, bUvw ).xyz * 2.0 - 1.0;
float bRough = 0.92;
float bMetal = 0.0;
float bTnK = 1.0;
if ( bm == 4 ) { bAlb = vec3( 0.66, 0.64, 0.58 ) * ( 0.85 + 0.3 * bAlb.r ); bRough = 0.95; bTnK = 0.25; }
else if ( bm == 5 ) { bAlb = vec3( 0.78, 0.56, 0.2 ); bRough = 0.35; bMetal = 1.0; bTnK = 0.2; }
else if ( bm == 6 ) { bAlb = vec3( 0.32, 0.31, 0.29 ) * ( 0.7 + 0.6 * bAlb.r ); bRough = 0.55; bMetal = 0.8; bTnK = 0.3; }
else if ( bm == 7 ) { bAlb = vec3( 0.55, 0.52, 0.45 ); bRough = 0.8; bTnK = 0.2; }
else if ( bm == 10 ) { bAlb = vec3( 0.16, 0.12, 0.085 ) * ( 0.8 + 0.4 * bAlb.r ); bRough = 0.9; bTnK = 0.4; }
else if ( bm == 8 ) {
  // a crack point (TERV 3.4): a dark fissure wandering down the walling
  float cx = fract( vBWorld.y * 0.37 + sin( vBWorld.y * 3.1 ) * 0.08 + sin( vBWorld.y * 7.3 ) * 0.03 );
  float lat = bProj == 1 ? vBWorld.z : vBWorld.x;
  float d = abs( fract( lat * 0.55 + 0.5 * sin( vBWorld.y * 2.3 ) * 0.25 ) - 0.5 );
  bAlb *= mix( 0.15, 1.0, smoothstep( 0.015, 0.05, d ) ) * ( 0.8 + 0.2 * cx );
}
else if ( bm == 1 ) { bAlb *= 0.9; }
else if ( bm == 13 ) {
  // sarsen: the slab stone darkened and browned by weather, lichen blotches, moss on the up-facing parts
  float bLi = texture( uBAlb, vec3( bUv / 6.7 + 0.37, 2.0 ) ).r;
  bAlb *= vec3( 0.4, 0.39, 0.355 );
  bAlb = mix( bAlb, vec3( 0.36, 0.38, 0.27 ), smoothstep( 0.55, 0.72, bLi ) * 0.55 );
  bAlb = mix( bAlb, vec3( 0.12, 0.15, 0.07 ), smoothstep( 0.55, 0.95, bN.y ) * 0.6 );
  bRough = 0.9; bTnK = 0.8;
}
else if ( bLayer > 3.5 ) { bAlb *= vec3( 0.6, 0.55, 0.5 ); bTnK = 0.8; }
else if ( bLayer > 2.5 ) { bTnK = 0.9; }
// W-28 "Magas": the photo's AO (on the baked indirect light) and roughness on the textured stone and ground surfaces
float bOrmAo = 1.0;
#ifdef SOULS_TEX_HIGH
if ( bm <= 3 || bm == 8 || bm == 9 || bm >= 11 ) {
  vec4 bOrm = texture( uBOrm, bUvw );
  bOrmAo = mix( 1.0, bOrm.r, uBHigh.x );
  bRough = mix( bRough, clamp( bOrm.g, 0.35, 1.0 ), uBHigh.y );
}
#endif
// the texture normal on the projection plane
vec3 bT = bProj == 0 ? vec3( 1.0, 0.0, 0.0 ) : bProj == 1 ? vec3( 0.0, 0.0, sign( bN.x ) ) : vec3( -sign( bN.z ), 0.0, 0.0 );
vec3 bB = bProj == 0 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
vec3 bNw = normalize( bN + ( bT * bTn.x + bB * bTn.y ) * bTnK );
diffuseColor.rgb = bAlb;
`;
/**
 * W-46b: the flat kit's palette (sRGB; the cold, damp, dark barrow): two tones per surface, a stone's variation picks
 * between them, the joint (vBVar = 1) is dark packed earth. The outdoor ground of the mouths uses the downs palette of
 * assets/world/barrow-downs/layout.json (lowpoly.palette: grass, grassDark, mud, bank, rock).
 */
export const FLAT_PALETTE = Object.freeze({
  wall: Object.freeze(['#636862', '#50554f']), //   dry stone, grey with a cold green cast
  moss: '#46523f', //                                damp blocks (a share of the wall stones)
  ceil: Object.freeze(['#53575a', '#43474a']), //   capstones
  floor: Object.freeze(['#5e5950', '#514c44']), //  flagstones
  stone: Object.freeze(['#66655e', '#55544e']), //  props, pillars, slabs, doors
  joint: '#221d18', //                               the joint behind the stones (packed earth)
  floorJoint: '#2a241d',
  turf: Object.freeze(['#6a7b51', '#4b5d3f']), //   downs: grass, grassDark
  earth: Object.freeze(['#5c5141', '#6c604d']), //  downs: mud, bank
  sarsen: Object.freeze(['#7b7972', '#666660']), // downs: rock, weathered
  lichen: '#777a5f',
  cloth: '#cdc9bd',
  wood: '#4a3c2e',
  bone: '#c1bba9',
  gold: '#e3c26a',
  metal: '#9a9890',
});
const srgbLin1 = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => srgbLin1(c / 255));
};
const glv = (hex) => `vec3( ${linOf(hex).map((c) => c.toFixed(4)).join(', ')} )`;
const FP = FLAT_PALETTE;
const FRAG_MAP_FLAT = /* glsl */ `
// W-46 cut-away (as FRAG_MAP)
if ( uBCut.z > 0.5 && vBWorld.x > uBCutBox.x && vBWorld.x < uBCutBox.z && vBWorld.z > uBCutBox.y && vBWorld.z < uBCutBox.w ) {
  bool bCamSide = dot( vBWorld.xz - uBCutHero, cameraPosition.xz - uBCutHero ) > 0.0;
  if ( vBWorld.y > uBCut.y || ( bCamSide && vBWorld.y > uBCut.x ) ) discard;
}
int bm = vBMat;
vec3 bN = normalize( vBNrm );
bool bJoint = vBVar > 0.998;
float bV = bJoint ? 0.5 : vBVar;
vec3 bAlb;
float bRough = 0.92;
float bMetal = 0.0;
float bOrmAo = 1.0;
if ( bm == 0 || bm == 8 ) {
  bAlb = mix( ${glv(FP.wall[0])}, ${glv(FP.wall[1])}, bV );
  bAlb = mix( bAlb, ${glv(FP.moss)}, step( 0.8, bV ) * 0.65 );
  if ( bm == 8 ) {
    // a crack point (TERV 3.4): a dark fissure wandering down the walling
    float cx = fract( vBWorld.y * 0.37 + sin( vBWorld.y * 3.1 ) * 0.08 + sin( vBWorld.y * 7.3 ) * 0.03 );
    float lat = abs( bN.x ) > abs( bN.z ) ? vBWorld.z : vBWorld.x;
    float d = abs( fract( lat * 0.55 + 0.5 * sin( vBWorld.y * 2.3 ) * 0.25 ) - 0.5 );
    bAlb *= mix( 0.15, 1.0, smoothstep( 0.015, 0.05, d ) ) * ( 0.8 + 0.2 * cx );
  }
}
else if ( bm == 1 ) { bAlb = mix( ${glv(FP.ceil[0])}, ${glv(FP.ceil[1])}, bV ); }
else if ( bm == 2 ) { bAlb = mix( ${glv(FP.floor[0])}, ${glv(FP.floor[1])}, bV ); }
else if ( bm == 4 ) { bAlb = ${glv(FP.cloth)} * ( 0.9 + 0.2 * bV ); bRough = 0.95; }
else if ( bm == 5 ) { bAlb = ${glv(FP.gold)}; bRough = 0.35; bMetal = 1.0; }
else if ( bm == 6 ) { bAlb = ${glv(FP.metal)} * ( 0.8 + 0.4 * bV ); bRough = 0.55; bMetal = 0.8; }
else if ( bm == 7 ) { bAlb = ${glv(FP.bone)} * ( 0.9 + 0.2 * bV ); bRough = 0.8; }
else if ( bm == 10 ) { bAlb = ${glv(FP.wood)} * ( 0.85 + 0.3 * bV ); bRough = 0.9; }
else if ( bm == 9 || bm == 11 || bm == 12 ) {
  // the ground of the mouths: turf on the flat, bare earth on the steep cuts (CAP by the slope; TURF / EARTH forced)
  bool bTurf = bm == 11 || ( bm == 9 && bN.y > 0.22 );
  bAlb = bTurf ? mix( ${glv(FP.turf[0])}, ${glv(FP.turf[1])}, bV ) : mix( ${glv(FP.earth[0])}, ${glv(FP.earth[1])}, bV );
}
else if ( bm == 13 ) {
  // sarsen: weathered stone, lichen patches (a share of the vertices), moss on the up-facing parts
  bAlb = mix( ${glv(FP.sarsen[0])}, ${glv(FP.sarsen[1])}, bV );
  bAlb = mix( bAlb, ${glv(FP.lichen)}, step( 0.78, bV ) * 0.6 );
  bAlb = mix( bAlb, ${glv(FP.turf[1])}, smoothstep( 0.55, 0.95, bN.y ) * 0.6 );
}
else { bAlb = mix( ${glv(FP.stone[0])}, ${glv(FP.stone[1])}, bV ); }
if ( bJoint ) {
  // the joint behind the stones: dark packed earth, in the stones' shade
  bAlb = bm == 2 ? ${glv(FP.floorJoint)} : ${glv(FP.joint)};
  bOrmAo = 0.6;
  bRough = 1.0;
}
vec3 bNw = bN;
diffuseColor.rgb = bAlb;
`;

const FRAG_NORMAL = /* glsl */ `
float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
vec3 normal = normalize( ( viewMatrix * vec4( bNw, 0.0 ) ).xyz );
vec3 nonPerturbedNormal = normal;
`;
const FRAG_AO = /* glsl */ `
#include <aomap_fragment>
{
  float bAo = vBake.r * bOrmAo;
  float bSky = vBake.g * vBake.g;
  reflectedLight.indirectDiffuse *= bAo;
  reflectedLight.indirectSpecular *= bAo;
  // W-16e: the ground-coloured and sarsen surfaces outside (B = the direct sky fraction, baked) take their sky light
  // from the hemisphere like the terrain does; the mouth daylight term is for the interior only
  float bOut = ( vBMat == 9 || vBMat >= 11 ) ? 1.0 - smoothstep( 0.12, 0.35, vBake.b ) : 1.0;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uBDay * bSky * ( 0.35 + 0.65 * bAo ) * bOut;
  totalEmissiveRadiance += diffuseColor.rgb * uBCold * vBake.a;
  // the sun patch under the Z04 roof hole: follow the point up to the hole plane along the shaft's direction
  if ( uBSunY.w > 0.5 ) {
    float up = ( uBSunY.x - vBWorld.y ) / max( uBSunDir.y, 0.2 );
    vec3 q = vBWorld + uBSunDir * up;
    float e = uBSunY.z;
    float m = smoothstep( -e, e, min( q.x - uBSunBox.x, uBSunBox.y - q.x ) ) * smoothstep( -e, e, min( q.z - uBSunBox.z, uBSunBox.w - q.z ) );
    float ndl = max( dot( bNw, uBSunDir ), 0.0 );
    reflectedLight.directDiffuse += diffuseColor.rgb * uBSunCol * ( m * ndl * uBSunY.y * step( 0.0, up ) );
  }
}
`;

function makeMaterial(texAlb, texNrm, U0 = null, high = false, flat = false) {
  const U = U0 || {
    uBAlb: { value: texAlb },
    uBNrm: { value: texNrm },
    uBOrm: { value: null },
    uBHigh: { value: new THREE.Vector2(0, 0) },
    uBPeriod: { value: new THREE.Vector3(...TEX_PERIOD) },
    uBDay: { value: new THREE.Color(0, 0, 0) },
    uBCold: { value: new THREE.Color(0, 0, 0) },
    uBSunBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBSunY: { value: new THREE.Vector4(0, 0, 0.25, 0) },
    uBSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uBSunCol: { value: new THREE.Color(0, 0, 0) },
    // W-46: the cut-away of the 3/4 camera (off: uBCut.z = 0 — the shoulder camera and the outside see the full kit)
    uBCutBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBCut: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBCutHero: { value: new THREE.Vector2(0, 0) },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.name = flat ? 'souls-barrow-flat' : high ? 'souls-barrow-high' : 'souls-barrow';
  if (high && !flat) m.defines = { SOULS_TEX_HIGH: '' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    const need = (src, inc) => {
      if (!src.includes(inc)) throw new Error(`barrow material: ${inc} missing`);
    };
    for (const inc of ['#include <common>', '#include <project_vertex>']) need(shader.vertexShader, inc);
    for (const inc of ['#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>', '#include <normal_fragment_begin>', '#include <normal_fragment_maps>', '#include <aomap_fragment>']) need(shader.fragmentShader, inc);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}${flat ? VERT_PARS_FLAT : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_MAIN}${flat ? VERT_MAIN_FLAT : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${flat ? FRAG_PARS_FLAT : FRAG_SAMPLERS}${FRAG_PARS}`)
      .replace('#include <map_fragment>', flat ? FRAG_MAP_FLAT : FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <normal_fragment_begin>', FRAG_NORMAL)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <aomap_fragment>', FRAG_AO);
  };
  m.customProgramCacheKey = () => (flat ? 'souls-barrow:3:flat' : high ? 'souls-barrow:3:hi' : 'souls-barrow:3');
  return { material: m, U };
}

// ------------------------------------------------------------------------------------------------ data helpers

async function decodeImage(buf, type, size = 0) {
  const opt = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  if (size) Object.assign(opt, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  const bmp = await createImageBitmap(new Blob([buf], { type }), opt);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const out = { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
  bmp.close();
  return out;
}

function arrayTex(imgs, srgb, aniso = 4) {
  const S = imgs[0].w;
  const data = new Uint8Array(S * S * 4 * imgs.length);
  imgs.forEach((im, i) => data.set(im.data, i * S * S * 4));
  const t = new THREE.DataArrayTexture(data, S, S, imgs.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * W-28: the kit's texture arrays of a texture tier: { tid, imgs (the three kit layers' albedo / normal images, for the
 * actor-light albedo means), alb, nrm, orm (Magas only) } — layers 0 drystone, 1 floor, 2 slab, 3 grass, 4 soil.
 */
async function loadKitLayers(pack, tid) {
  const tier = TEXTURE_TIERS[tid];
  const get = async (name, kind, size = 0) => decodeImage(await pack.bin(pack.url(name, kind, tid)), 'image/jpeg', size);
  const imgs = await Promise.all(TEX_LAYERS.flatMap((l) => ['albedo', 'normal'].map((k) => get(l, k))));
  const kitS = imgs[0].w;
  const ground = await Promise.all(GROUND_LAYERS.flatMap((l) => ['albedo', 'normal'].map((k) => get(l, k, kitS))));
  const layers = [...imgs, ...ground];
  const nL = TEX_LAYERS.length + GROUND_LAYERS.length;
  const alb = arrayTex(Array.from({ length: nL }, (_, i) => layers[i * 2]), true, tier.aniso);
  const nrm = arrayTex(Array.from({ length: nL }, (_, i) => layers[i * 2 + 1]), false, tier.aniso);
  let orm = null;
  if (tier.high) {
    const o = await Promise.all([...TEX_LAYERS, ...GROUND_LAYERS].map((l) => get(l, 'orm')));
    orm = arrayTex(o, false, tier.aniso);
  }
  return { tid, imgs, size: kitS, alb, nrm, orm };
}

const view = (buf, c) => {
  const T = { Float32Array, Int8Array, Uint8Array, Uint16Array, Uint32Array }[c.type];
  return new T(buf, c.offset, c.length);
};

function meshGeometry(buf, chunks, name) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(view(buf, chunks[`${name}.pos`]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(view(buf, chunks[`${name}.nrm`]), 4, true));
  g.setAttribute('aBake', new THREE.BufferAttribute(view(buf, chunks[`${name}.bake`]), 4, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(view(buf, chunks[`${name}.mat`]), 1, false));
  g.setIndex(new THREE.BufferAttribute(view(buf, chunks[`${name}.index`]), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * W-46b: the flat kit's geometry of one baked mesh (flatkit.js: the stones modelled on the walls, floors, ceilings; the
 * variation attribute aVar on every vertex).
 */
function flatGeometry(buf, chunks, name, seed) {
  const f = buildFlatKit({ pos: view(buf, chunks[`${name}.pos`]), nrm: view(buf, chunks[`${name}.nrm`]), bake: view(buf, chunks[`${name}.bake`]), mat: view(buf, chunks[`${name}.mat`]), index: view(buf, chunks[`${name}.index`]) }, { seed });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(f.nrm, 4, true));
  g.setAttribute('aBake', new THREE.BufferAttribute(f.bake, 4, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(f.mat, 1, false));
  g.setAttribute('aVar', new THREE.BufferAttribute(f.vari, 1, true));
  g.setIndex(new THREE.BufferAttribute(f.index, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.userData.flat = f.stats;
  return g;
}

/** Local-space collider geometry of a door (centre-relative) and its rest matrix. */
function doorCollider(tris, centre) {
  const p = new Float32Array(tris.length);
  const cX = centre[0], cY = centre[2], cZ = -centre[1];
  for (let i = 0; i < tris.length; i += 3) {
    p[i] = tris[i] - cX;
    p[i + 1] = tris[i + 1] - cY;
    p[i + 2] = tris[i + 2] - cZ;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return { geo: g, rest: new THREE.Matrix4().makeTranslation(cX, cY, cZ) };
}

// ------------------------------------------------------------------------------------------------ actor light (W-16b)

const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Mean linear albedo of a decoded sRGB image (every 7th pixel). */
function meanAlbedo(img) {
  const d = img.data;
  let r = 0, g = 0, b = 0, k = 0;
  for (let i = 0; i < d.length; i += 28) {
    r += srgbToLin(d[i] / 255);
    g += srgbToLin(d[i + 1] / 255);
    b += srgbToLin(d[i + 2] / 255);
    k++;
  }
  return [r / k, g / k, b / k];
}

/** Mean albedo per kit material id (as FRAG_MAP of the barrow shader picks it). layers: [wall, floor, slab] means. */
function kitAlbedo(layers) {
  const [wall, floor, slab] = layers;
  const k = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
  return (id) => {
    switch (id) {
      case 0: case 8: return wall;
      case 1: return k(slab, 0.9);
      case 2: return floor;
      case 4: return [0.66, 0.64, 0.58];
      case 5: return [0.78, 0.56, 0.2];
      case 6: return [0.32, 0.31, 0.29];
      case 7: return [0.55, 0.52, 0.45];
      case 10: return [0.16, 0.12, 0.085];
      case 9: case 11: return [0.09, 0.11, 0.04];
      case 12: return [0.1, 0.075, 0.05];
      case 13: return k(slab, 0.5);
      default: return slab;
    }
  };
}

/** W-46b: the flat kit's mean linear albedo per material id (the actor light's probe field). */
function flatAlbedo(id) {
  const mean = (pair) => {
    const a = linOf(pair[0]), b = linOf(pair[1]);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  };
  switch (id) {
    case 0: case 8: return mean(FP.wall);
    case 1: return mean(FP.ceil);
    case 2: return mean(FP.floor);
    case 4: return linOf(FP.cloth);
    case 5: return linOf(FP.gold);
    case 6: return linOf(FP.metal);
    case 7: return linOf(FP.bone);
    case 10: return linOf(FP.wood);
    case 9: case 11: return mean(FP.turf);
    case 12: return mean(FP.earth);
    case 13: return mean(FP.sarsen);
    default: return mean(FP.stone);
  }
}

const smooth01 = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The environment provider of src/render/actorlight.js for this barrow set: the probe field (baked day light + cold
 * glow, × the live uBDay / uBCold), the local lights' wall-bounce fill and the Z04 sun shaft — all × the actor's own
 * interior weight (0 outdoors → nothing written, the material stays as it was).
 */
function createActorEnv({ field, zones, U, atmos }) {
  const pr = new Float32Array(25);
  const stats = { samples: 0 };
  const sunPatch = (x, y, z, e) => {
    const box = U.uBSunBox.value;
    const sy = U.uBSunY.value;
    const dir = U.uBSunDir.value;
    const up = (sy.x - y) / Math.max(dir.y, 0.2);
    if (up < 0) return 0;
    const qx = x + dir.x * up;
    const qz = z + dir.z * up;
    return smooth01(-e, e, Math.min(qx - box.x, box.y - qx)) * smooth01(-e, e, Math.min(qz - box.z, box.w - qz));
  };
  return {
    stats,
    field,
    sample(x, y, z, cube, sun) {
      const w = zones.interiorAt(x, y + 0.2, z);
      if (!(w > 0)) return false;
      stats.samples++;
      const cy = y + ACTOR_LIGHT.chest;
      field.sample(x, cy, z, pr);
      const day = U.uBDay.value;
      const cold = U.uBCold.value;
      const kE = ACTOR_LIGHT.env * w;
      for (let f = 0; f < 6; f++) {
        const d = pr[f * 4];
        cube[f * 3] = (d * day.r + pr[f * 4 + 1] * cold.r) * kE;
        cube[f * 3 + 1] = (d * day.g + pr[f * 4 + 2] * cold.g) * kE;
        cube[f * 3 + 2] = (d * day.b + pr[f * 4 + 3] * cold.b) * kE;
      }
      // local lights (torch, cold light) bounced off the close walls: an even fill
      let fr = 0, fg = 0, fb = 0;
      const encl = pr[24];
      const L = atmos?.lights?.lights;
      if (L) {
        const minD2 = ACTOR_LIGHT.fillMinD * ACTOR_LIGHT.fillMinD;
        for (const l of L) {
          if (!l.enabled || !(l.intensity > 0)) continue;
          const dx = l.x - x, dy = l.y - cy, dz = l.z - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const r = l.radius;
          if (d2 >= r * r) continue;
          const dd = Math.max(d2, minD2);
          const q = dd / (r * r);
          const win = Math.max(0, 1 - q * q);
          const a = (win * win) / (1 + dd * 0.25);
          const k = l.intensity * LL_UNIT * (l.f || 1) * a * ACTOR_LIGHT.fill * encl * w;
          fr += l.color[0] * k;
          fg += l.color[1] * k;
          fb += l.color[2] * k;
        }
      }
      // the Z04 sun shaft: direct on the actor where it stands in the beam, and the lit floor patch bounced up
      sun[3] = 0;
      sun[4] = sun[5] = sun[6] = 0;
      const sy = U.uBSunY.value;
      if (sy.w > 0.5 && sy.y > 0) {
        const col = U.uBSunCol.value;
        const I = sy.y * w;
        const m = sunPatch(x, cy, z, ACTOR_LIGHT.sunEdge);
        const dir = U.uBSunDir.value;
        sun[0] = dir.x;
        sun[1] = dir.y;
        sun[2] = dir.z;
        sun[3] = m;
        sun[4] = col.r * I;
        sun[5] = col.g * I;
        sun[6] = col.b * I;
        const mf = sunPatch(x, y + 0.02, z, ACTOR_LIGHT.floorEdge) * ACTOR_LIGHT.floorAlb * Math.max(dir.y, 0.2) * I;
        if (mf > 0) {
          // surfaces facing down get the floor's light, the sides a third of it
          cube[3 * 3] += col.r * mf;
          cube[3 * 3 + 1] += col.g * mf;
          cube[3 * 3 + 2] += col.b * mf;
          for (const f of [0, 1, 4, 5]) {
            cube[f * 3] += col.r * mf * 0.33;
            cube[f * 3 + 1] += col.g * mf * 0.33;
            cube[f * 3 + 2] += col.b * mf * 0.33;
          }
        }
      }
      for (let f = 0; f < 6; f++) {
        cube[f * 3] += fr;
        cube[f * 3 + 1] += fg;
        cube[f * 3 + 2] += fb;
      }
      return true;
    },
  };
}

// ------------------------------------------------------------------------------------------------ the barrows

export async function createBarrows(ctx, o = {}) {
  const t0 = performance.now();
  const scene = o.scene || ctx.scene;
  const atmos = o.atmos || null;
  const phys = o.phys ?? ctx.phys ?? null;
  const rig = o.rig || null;
  const only = o.only || null;
  const assets = ctx.assets;
  const bin = (u) => (assets ? assets.bin(u) : fetch(u).then((r) => r.arrayBuffer()));
  const json = (u) => (assets ? assets.json(u) : fetch(u).then((r) => r.json()));

  // textures: the W-28 photo pack of the texture tier (one program variant per tier, the "Magas" one made on demand)
  // W-46b: the flat stylized kit in the stylized look (no textures at all); the photo kit in the old look
  const bkit = ctx.params?.get?.('bkit');
  const flat = o.flat ?? (bkit === 'flat' ? true : bkit === 'photo' ? false : styleActive());
  const pack = flat ? null : getTexPack(ctx);
  let kit = flat ? null : await loadKitLayers(pack, pack.id);
  const imgs = kit?.imgs || null;
  const { material: materialMedium, U } = makeMaterial(kit?.alb || null, kit?.nrm || null, null, false, flat);
  const ormStandIn = flat ? null : arrayTex([{ w: 1, h: 1, data: new Uint8Array([255, 217, 128, 255]) }], false, 1);
  let materialHigh = null;
  const variant = (tid) => (!flat && TEXTURE_TIERS[tid].high ? (materialHigh ||= makeMaterial(null, null, U, true).material) : materialMedium);
  const useKit = (K) => {
    const tier = TEXTURE_TIERS[K.tid];
    U.uBAlb.value = K.alb;
    U.uBNrm.value = K.nrm;
    U.uBOrm.value = K.orm || ormStandIn;
    U.uBHigh.value.set(tier.aoK, tier.roughK);
  };
  if (kit) useKit(kit);
  let material = kit ? variant(kit.tid) : materialMedium;
  const geoOf = (buf, C, name, seed) => (flat ? flatGeometry(buf, C, name, seed) : meshGeometry(buf, C, name));
  const flatStats = { blocks: 0, tris: 0, srcTris: 0, ms: 0 };

  const root = new THREE.Group();
  root.name = 'barrows';
  scene?.add(root);
  const index = await json(`${BASE}index.json`);
  const ids = index.barrows.map((b) => b.id).filter((id) => !only || only.includes(id));
  const meshes = [];
  const pillars = [];
  const doors = new Map();
  const colliders = [];
  const kitData = []; // W-16b: the static kit meshes (main + pillars) for the actor probe field
  const kitOf = (buf, C, name) => ({ pos: view(buf, C[`${name}.pos`]), nrm: view(buf, C[`${name}.nrm`]), bake: view(buf, C[`${name}.bake`]), mat: view(buf, C[`${name}.mat`]), index: view(buf, C[`${name}.index`]) });
  let triangles = 0;
  const statics = phys?.statics || null;

  await Promise.all(ids.map(async (id) => {
    const meta = await json(`${BASE}${id}.json`);
    const buf = await bin(`${BASE}${id}.bin`);
    const C = meta.chunks;
    const tf = performance.now();
    const main = new THREE.Mesh(geoOf(buf, C, 'main', ids.indexOf(id) + 1), material);
    if (flat) {
      const fs = main.geometry.userData.flat;
      flatStats.blocks += fs.blocks;
      flatStats.tris += fs.tris;
      flatStats.srcTris += fs.srcTris;
      flatStats.ms += performance.now() - tf;
    }
    main.name = `barrow-${id}`;
    main.receiveShadow = true;
    main.castShadow = false;
    main.userData.barrow = id;
    root.add(main);
    meshes.push(main);
    triangles += meta.meshes[0].triangles;
    kitData.push(kitOf(buf, C, 'main'));
    if (statics) colliders.push(statics.addTriangles(view(buf, C.solid), { cat: CAT.SOLID, name: `barrow ${id}` }));
    for (const p of meta.pillars) {
      const m = new THREE.Mesh(geoOf(buf, C, p.id, 97), material);
      m.name = p.id;
      m.receiveShadow = true;
      m.userData.cameraTransparent = true;
      root.add(m);
      pillars.push(m);
      kitData.push(kitOf(buf, C, p.id));
      triangles += p.triangles;
      if (statics) colliders.push(statics.addTriangles(view(buf, C[`${p.id}.tris`]), { cat: CAT.CAM_PASS, name: p.id }));
    }
    for (const d of meta.doors) {
      const m = new THREE.Mesh(geoOf(buf, C, d.id, 98), material);
      m.name = d.id;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      root.add(m);
      triangles += d.triangles;
      const { geo, rest } = doorCollider(view(buf, C[`${d.id}.tris`]), d.centre);
      const col = statics ? statics.addGeometry(geo, { cat: CAT.SOLID, name: d.id, dynamic: true, matrix: rest }) : null;
      if (col) colliders.push(col);
      const restInv = rest.clone().invert();
      const M = new THREE.Matrix4();
      const tmpQ = new THREE.Quaternion();
      const door = {
        id: d.id,
        mesh: m,
        collider: col,
        t: 0,
        /** 0 closed … 1 open: slides by open.move (world) and tilts by open.tilt (rad about X); hide = gone at 1. */
        set(t) {
          door.t = Math.max(0, Math.min(1, t));
          const op = d.open || {};
          if (op.hide) {
            const gone = door.t >= 0.999;
            m.visible = !gone;
            if (col) {
              col.enabled = !gone;
              statics.touch();
            }
            return door;
          }
          const mv = op.move || [0, 0, 0];
          tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (op.tilt || 0) * door.t);
          M.compose(new THREE.Vector3(mv[0] * door.t, mv[1] * door.t, mv[2] * door.t), tmpQ, new THREE.Vector3(1, 1, 1));
          // pivot at the door centre: rest · R · rest⁻¹, then the slide
          const W = rest.clone().multiply(new THREE.Matrix4().makeRotationFromQuaternion(tmpQ)).multiply(restInv);
          W.premultiply(new THREE.Matrix4().makeTranslation(mv[0] * door.t, mv[1] * door.t, mv[2] * door.t));
          m.matrix.copy(W);
          m.matrixWorldNeedsUpdate = true;
          if (col) col.setMatrix(W.clone().multiply(rest));
          return door;
        },
      };
      doors.set(d.id, door);
    }
  }));

  // zones (camera tunnel mode, AI corridor queueing, the interior weight)
  const zones = createBarrowZones({ only: ids });
  if (rig?.zones) for (const z of zones.list) rig.zones.add(z);
  if (rig?.scanScene) rig.scanScene(root);

  // local lights (the cold glow of the grave chamber), sun shafts, mist anchors at the barrow feet
  const lightHandles = [];
  const shafts = createShafts(ctx, { scene: root, atmos });
  let sunShaft = null;
  for (const id of ids) {
    const def = barrowById(id);
    for (const L of def.lights || []) {
      if (atmos?.lights) lightHandles.push(atmos.lights.add({ position: [L.at[0], def.floor + L.hgt, -L.at[1]], color: L.color, intensity: L.intensity, radius: L.radius, flicker: 0.04, glow: L.glow }));
    }
    for (const s of def.shafts || []) {
      const top = s.ceiling + 0.25;
      sunShaft = shafts.add({ hole: s.hole, top, floor: s.floor });
      const [cx, cy] = s.hole.c;
      const [hx, hy] = s.hole.half;
      U.uBSunBox.value.set(cx - hx, cx + hx, -cy - hy, -cy + hy);
      U.uBSunY.value.set(s.ceiling, 0, 0.18, 1);
    }
  }

  // W-16b: the actors in the barrows (hero, enemies) get the baked light, the local lights' fill and the shaft
  const field = createProbeField(kitData, { albedo: flat ? flatAlbedo : kitAlbedo([0, 2, 4].map((i) => meanAlbedo(imgs[i]))) });
  const actorEnv = createActorEnv({ field, zones, U, atmos });
  const offActorEnv = o.actorLight === false ? () => {} : setActorEnvironment(actorEnv);

  let interior = 0;
  let lastSent = -1;
  const sub = { x: 0, y: 0, z: 0 };
  const coldLin = new THREE.Color(COLD).convertSRGBToLinear();
  const stats = { barrows: ids.length, triangles, draws: meshes.length + pillars.length + doors.size + shafts.list.length, colliders: colliders.length, interior: 0, loadMs: 0, flat: flat ? { ...flatStats, ms: Math.round(flatStats.ms) } : null };

  // W-28: a texture tier switch: load the pack, compile the other variant in the background, swap in one step
  let lastCamera = null;
  let switchSeq = 0;
  const allMeshes = () => [...meshes, ...pillars, ...[...doors.values()].map((d) => d.mesh)];
  const offTex = flat ? () => {} : pack.onChange(async (tid) => {
    const my = ++switchSeq;
    const K = await loadKitLayers(pack, tid);
    if (my === switchSeq) await pack.upload(ctx.renderer || ctx.core?.renderer, [K.alb, K.nrm, K.orm]);
    const next = variant(tid);
    if (my === switchSeq && next !== material) {
      // a stand-in with a real kit mesh's geometry and flags: the program parameters must match the real draw
      const stand = new THREE.Mesh(meshes[0].geometry, next);
      stand.receiveShadow = meshes[0].receiveShadow;
      await pack.compile(ctx.renderer || ctx.core?.renderer, stand, lastCamera, sceneOf(root));
    }
    if (my !== switchSeq) {
      for (const t of [K.alb, K.nrm, K.orm]) t?.dispose();
      return;
    }
    const old = kit;
    kit = K;
    useKit(K);
    material = next;
    for (const m of allMeshes()) m.material = next;
    for (const t of [old.alb, old.nrm, old.orm]) t?.dispose();
  });

  const api = {
    root,
    meshes,
    pillars,
    doors,
    zones,
    shafts,
    get material() {
      return material;
    },
    /** W-28: the texture tier of the kit's arrays and their size — QA. */
    get texTier() {
      return kit ? { tid: kit.tid, size: kit.size } : { tid: null, size: 0, flat: true };
    },
    /** W-46b: true when the flat stylized kit is drawn (no photo textures loaded). */
    flat,
    uniforms: U,
    actorEnv,
    stats,
    get interior() {
      return interior;
    },
    /** Per render frame: the interior weight from the subject (or the camera), daylight and the shaft from the time of day. */
    update(camera, dtS = 0, subject = null) {
      if (camera) lastCamera = camera;
      if (subject) {
        sub.x = subject.x;
        sub.y = subject.y + 0.2;
        sub.z = subject.z;
      } else if (camera) {
        sub.x = camera.position.x;
        sub.y = camera.position.y - 1.4;
        sub.z = camera.position.z;
      }
      interior = zones.interiorAt(sub.x, sub.y, sub.z);
      stats.interior = interior;
      if (atmos && Math.abs(interior - lastSent) > 0.01) {
        atmos.setInterior(interior);
        lastSent = interior;
      }
      // daylight at the mouths and the cold glow
      const w = atmos?.time?.weights || { morning: 1 };
      let r = 0, g = 0, b = 0;
      for (const [id, d] of Object.entries(DAYLIGHT)) {
        const wi = w[id] || 0;
        r += d[0] * d[3] * wi;
        g += d[1] * d[3] * wi;
        b += d[2] * d[3] * wi;
      }
      U.uBDay.value.setRGB(r, g, b);
      U.uBCold.value.setRGB(coldLin.r * COLD_K, coldLin.g * COLD_K, coldLin.b * COLD_K);
      shafts.update(dtS);
      if (sunShaft) {
        U.uBSunDir.value.copy(shafts.direction);
        U.uBSunY.value.y = shafts.intensity * 2.2;
        const c = sunShaft.colour;
        U.uBSunCol.value.setRGB(c[0], c[1], c[2]);
      }
    },
    /**
     * W-46: the 3/4 camera's cut-away (src/areas/barrow-downs/cutaway.js drives it): c = { box: [x0, z0, x1, z1] (world),
     * stubY, ceilY, hx, hz } or null (off). Uniforms only — the program is the same with and without it.
     */
    setCut(c) {
      if (!c) {
        U.uBCut.value.z = 0;
        return;
      }
      U.uBCutBox.value.set(c.box[0], c.box[1], c.box[2], c.box[3]);
      U.uBCut.value.set(c.stubY, c.ceilY, 1, 0);
      U.uBCutHero.value.set(c.hx, c.hz);
    },
    /** W-24b: the east end wall of the great chamber falls (RV-4). */
    openRv4(on = true) {
      doors.get('rv4-crack')?.set(on ? 1 : 0);
      doors.get('rv4-plug')?.set(on ? 1 : 0);
      zones.setRv4Open(on);
    },
    dispose() {
      root.removeFromParent();
      for (const m of [...meshes, ...pillars, ...[...doors.values()].map((d) => d.mesh)]) m.geometry.dispose();
      offTex();
      switchSeq++;
      for (const m of [materialMedium, materialHigh]) m?.dispose();
      for (const t of [kit?.alb, kit?.nrm, kit?.orm, ormStandIn]) t?.dispose();
      shafts.dispose();
      offActorEnv();
      for (const h of lightHandles) h.remove?.();
      if (statics) for (const c of colliders) statics.remove(c);
      if (rig?.zones) for (const z of zones.list) rig.zones.remove(z);
    },
  };
  stats.loadMs = Math.round(performance.now() - t0);
  return api;
}

export { BARROWS };
