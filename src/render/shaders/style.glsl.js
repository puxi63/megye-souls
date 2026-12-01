/* ==== render/shaders/style.glsl.js — the stylized look's shader code (W-30), three-free (node QA reads it).
   The W-STY look test (proto/stylized, 2026-11-19) and the W-PROTO Shire look (proto/shire/look.js) moved into the
   shared shader family: src/render/style.js splices these strings into three's ShaderChunk ONCE, before the first
   program compiles, and only when the page runs the stylized style. Every lit built-in material (and every material
   built on one with onBeforeCompile: terrain, stones, the barrow kit, the characters) then carries:

     - the albedo stage (in front of <lights_physical_fragment>): muted saturation, a soft luminance posterization and a
       pull towards the palette of the moment; faceted (flat) normals on the world (terrain: partly);
     - the toon light stage (after <lights_fragment_end>, i.e. after the sun / moon, the hemisphere and the local lights):
       the direct diffuse banded in log2 steps with soft edges, a terminator gate against the ambient, a lifted ambient,
       a softer specular, and on the characters a thin rim light.

   All of it is gated by uSoulsSty[0].x (the uniform "style on" flag): 0 draws the plain PBR result, no recompile.
   Per-material switches are #defines set by their owners: SOULS_STY_CHAR (character.glsl.js), SOULS_STY_TERRAIN
   (terrain.glsl.js), SOULS_STY_RAW_ALBEDO (a material whose colours are already the palette: the Shire prototype).

   The uniform block (one shared Float32Array, see style.js STY_SLOTS):
     [0] on, saturation, posterize levels, palette pull (world)
     [1] bands per stop, band edge, shadow gate, ambient gain
     [2] specular gain, flat normals (props), flat normals (terrain), rim strength
     [3] palette dark (rgb), palette pull (characters)
     [4] palette mid (rgb), palette pull (terrain, W-35)
     [5] palette light (rgb), dark-albedo lift (characters, W-37)
     [6] rim radiance (rgb, already × the ambient of the moment), -
     [7] outline: width (m), distance gain, min, max ==== */

/** vec4 slots of uSoulsSty. */
export const STY_VEC4S = 8;

/** Declarations + helpers (appended to <lights_pars_begin>: fragment shaders of the lit materials only). */
export const STY_PARS = /* glsl */ `
uniform vec4 uSoulsSty[ ${STY_VEC4S} ];
const vec3 STY_LUM = vec3( 0.2126, 0.7152, 0.0722 );
vec3 styPal( float t ) {
	t = clamp( t, 0.0, 1.0 );
	return t < 0.5 ? mix( uSoulsSty[ 3 ].rgb, uSoulsSty[ 4 ].rgb, t * 2.0 ) : mix( uSoulsSty[ 4 ].rgb, uSoulsSty[ 5 ].rgb, t * 2.0 - 1.0 );
}
/* muted, softly posterized albedo pulled towards the palette (the luminance is kept) */
vec3 styAlbedo( vec3 a, float pull ) {
	float l = max( dot( a, STY_LUM ), 1e-5 );
	a = mix( vec3( l ), a, uSoulsSty[ 0 ].y );
	float s = sqrt( l );
	float q = s * uSoulsSty[ 0 ].z;
	float qs = ( floor( q ) + smoothstep( 0.3, 0.7, fract( q ) ) ) / uSoulsSty[ 0 ].z;
	float lq = max( qs * qs, 0.0015 );
	vec3 p = styPal( s / 0.72 );
	p *= lq / max( dot( p, STY_LUM ), 1e-5 );
	return mix( a * ( lq / l ), p, pull );
}
`;

/** The albedo stage (prepended to <lights_physical_fragment>; diffuseColor and normal are final here). */
export const STY_ALBEDO = /* glsl */ `
if ( uSoulsSty[ 0 ].x > 0.5 ) {
#if defined( SOULS_STY_CHAR )
	diffuseColor.rgb = styAlbedo( diffuseColor.rgb, uSoulsSty[ 3 ].w );
	/* W-37 (the user: dark-clothed figures "a little" lighter from 14 m): the dark albedos are lifted, the light ones
	   keep theirs (the lift fades out by luminance 0.3) */
	diffuseColor.rgb *= 1.0 + uSoulsSty[ 5 ].w * ( 1.0 - smoothstep( 0.02, 0.3, dot( diffuseColor.rgb, STY_LUM ) ) );
#else
#if defined( SOULS_STY_TERRAIN )
	diffuseColor.rgb = styAlbedo( diffuseColor.rgb, uSoulsSty[ 4 ].w );
#elif !defined( SOULS_STY_RAW_ALBEDO )
	diffuseColor.rgb = styAlbedo( diffuseColor.rgb, uSoulsSty[ 0 ].w );
#endif
#ifdef SOULS_STY_TERRAIN
	float styFk = uSoulsSty[ 2 ].z;
#else
	float styFk = uSoulsSty[ 2 ].y;
#endif
	vec3 styFN = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
	normal = normalize( mix( normal, styFN, styFk ) );
#endif
}
`;

/** The toon light stage (appended to <lights_fragment_end>). */
export const STY_TOON = /* glsl */ `
if ( uSoulsSty[ 0 ].x > 0.5 ) {
	float styAL = max( dot( material.diffuseColor, STY_LUM ), 1e-4 );
	vec3 styDD = reflectedLight.directDiffuse;
	float styE = max( dot( styDD, STY_LUM ), 1e-8 ) / styAL;
	float styI = max( dot( reflectedLight.indirectDiffuse, STY_LUM ), 1e-8 ) / styAL;
	float styQ = log2( styE ) * uSoulsSty[ 1 ].x;
	float styQS = ( floor( styQ ) + smoothstep( 0.5 - uSoulsSty[ 1 ].y, 0.5 + uSoulsSty[ 1 ].y, fract( styQ ) ) ) / uSoulsSty[ 1 ].x;
	float styGate = smoothstep( uSoulsSty[ 1 ].z * 0.6, uSoulsSty[ 1 ].z, styE / styI );
	reflectedLight.directDiffuse = styDD * ( exp2( styQS ) / styE ) * styGate;
	reflectedLight.indirectDiffuse *= uSoulsSty[ 1 ].w;
	reflectedLight.directSpecular *= uSoulsSty[ 2 ].x;
	reflectedLight.indirectSpecular *= uSoulsSty[ 2 ].x;
#ifdef SOULS_STY_CHAR
	float styNV = abs( dot( normal, normalize( vViewPosition ) ) );
	/* (into the emissive: the character's own AO, applied after this chunk, must not eat the rim) */
	totalEmissiveRadiance += uSoulsSty[ 6 ].rgb * ( smoothstep( 0.68, 0.9, 1.0 - styNV ) * uSoulsSty[ 2 ].w );
#endif
}
`;

/** Grass (ShaderMaterial, gl_FragColor): the lit colour muted and pulled towards the palette's mid tone. */
export const STY_GRASS_PARS = /* glsl */ `
uniform vec4 uSoulsSty[ ${STY_VEC4S} ];
`;
export const STY_GRASS_POST = /* glsl */ `
if ( uSoulsSty[ 0 ].x > 0.5 ) {
	vec3 styC = gl_FragColor.rgb;
	float styL = max( dot( styC, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
	vec3 styPc = uSoulsSty[ 4 ].rgb;
	styPc *= styL / max( dot( styPc, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
	gl_FragColor.rgb = mix( mix( vec3( styL ), styC, uSoulsSty[ 0 ].y ), styPc, uSoulsSty[ 0 ].w ) * uSoulsSty[ 1 ].w;
}
`;

/**
 * The outline shell (inverted hull) of a character, spliced after <skinning_vertex> of a MeshBasicMaterial: the
 * (skinned) vertex pushed out along its normal by a width that grows a little with the view distance. The SHEET variant
 * (two-sided cloaks, hoods, wolf fur) is drawn two-sided and pushed back along the view ray, so the sheet itself covers
 * the shell except at its silhouette folds.
 */
export const STY_HULL_VERT_PARS = /* glsl */ `
uniform vec4 uSoulsHull; /* width (m), distance gain, min factor, max factor */
uniform float uSoulsHullBack; /* view-ray push-back of the sheet variant (m), 0 for the closed one */
`;
export const STY_HULL_VERT = /* glsl */ `
{
#ifdef USE_SKINNING
	vec3 styN = objectNormal;
#else
	vec3 styN = normal;
#endif
	float styD = -( modelViewMatrix * vec4( transformed, 1.0 ) ).z;
	float styW = uSoulsHull.x * clamp( styD * uSoulsHull.y, uSoulsHull.z, uSoulsHull.w );
	transformed += normalize( styN ) * styW / max( length( modelMatrix[ 0 ].xyz ), 1e-4 );
}
`;
/** After <project_vertex>: the sheet shell moves back along the view ray (its screen position does not change). */
export const STY_HULL_PROJECT = /* glsl */ `
if ( uSoulsHullBack > 0.0 ) {
	vec4 styMv = mvPosition;
	styMv.xyz += normalize( styMv.xyz ) * uSoulsHullBack;
	gl_Position = projectionMatrix * styMv;
}
`;
/** The actor's camera-fade dither (the character material's uChDither) on its outline too. */
export const STY_HULL_FRAG_PARS = /* glsl */ `
uniform float uChDither;
float styBayer( vec2 p ) {
	vec2 q = mod( floor( p ), 4.0 );
	float i = q.x + q.y * 4.0;
	float b = mod( i * 7.0 + floor( i / 4.0 ) * 5.0, 16.0 );
	return ( b + 0.5 ) / 16.0;
}
`;
export const STY_HULL_FRAG = /* glsl */ `
if ( uChDither > 0.0 && styBayer( gl_FragCoord.xy ) < uChDither ) discard;
`;
