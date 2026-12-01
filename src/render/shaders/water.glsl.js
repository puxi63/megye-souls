// The stylized water (W-35, TERV-2 4.2 M04 "a víz lapos sávos shader", 12.2 V07–V09 "sávos szín, hab-vonalak, nincs
// tükör"; 14.1 W-35: ≤ 0.6 ms for one large surface). Three-free (node QA reads it); src/render/shaders/water.js builds
// the meshes and the material.
//
// No mirror, no depth texture, no refraction: the water is an OPAQUE grid lying at the water level over the bed. Every
// vertex carries the water depth (level − terrain height, from the CPU at build time) and a flow frame (the distance
// along the river and across it, the flow direction), so the fragment needs no scene information:
//   - colour BANDS by depth: shallow → mid → deep, three flat tones with a thin anti-aliased edge;
//   - FOAM LINES along the banks: a solid foam rim where the depth is under `foamW`, and a second thin foam line a
//     little further out that breathes in and out with the time (both wobble along the bank);
//   - FLOW: long light streaks stretched along the flow, scrolled downstream (one 3D noise fetch, two thresholds);
//   - the light: the state's ambient + sun on a flat surface (no specular), a little sky tint at grazing angles (a
//     band, not a reflection) — uniforms written by atmosphere.js from the blended state each frame;
//   - the fog: per vertex (FOG_FUNCS in the vertex shader, like three's built-ins after W-12), so the water fogs exactly
//     like the terrain round it (the W-35 fog eye included).
//
// uWater (vec4[6]):
//   0  deep colour (linear), time (s)          3  sky tint (linear, × the light), tint strength
//   1  mid colour, foam width (m)              4  light: ambient + sun (linear irradiance / π), flow speed (m/s)
//   2  shallow colour, streak scale (1/m)      5  foam colour (linear), foam line strength

export const WATER_VEC4S = 6;

export const WATER_VERT = /* glsl */ `
attribute vec4 aWater;   /* depth (m), along (m), across (m), - */
uniform vec4 uWater[ ${WATER_VEC4S} ];
varying vec4 vWater;
varying vec3 vWWorld;
varying float vWFogT;
varying vec3 vWFogC;
\${FOG}
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWater = aWater;
  vWWorld = wp.xyz;
  soulsFogParts( wp.xyz, vWFogT, vWFogC );
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const WATER_FRAG = /* glsl */ `
uniform vec4 uWater[ ${WATER_VEC4S} ];
uniform highp sampler3D uSoulsNoise;
varying vec4 vWater;
varying vec3 vWWorld;
varying float vWFogT;
varying vec3 vWFogC;
float wStep( float e, float x ) {
  float w = max( fwidth( x ) * 0.75, 1e-4 );
  return smoothstep( e - w, e + w, x );
}
void main() {
  float t = uWater[ 0 ].w;
  float depth = vWater.x;
  float along = vWater.y;
  float across = vWater.z;
  /* the bank wobble: the foam follows the bank but never as a ruler line */
  float wob = 0.022 * sin( along * 0.9 + t * 1.1 ) + 0.014 * sin( along * 2.3 - t * 1.7 + across );
  float d = depth + wob;
  /* depth bands */
  vec3 col = mix( uWater[ 2 ].rgb, uWater[ 1 ].rgb, wStep( 0.45, d ) );
  col = mix( col, uWater[ 0 ].rgb, wStep( 1.1, d ) );
  /* flow streaks: long light dashes along the flow, scrolled downstream (one noise fetch) */
  float sc = uWater[ 2 ].w;
  float n = textureLod( uSoulsNoise, vec3( ( along - t * uWater[ 4 ].w ) * sc * 0.16, across * sc * 1.6, 0.31 ), 0.0 ).r;
  float streak = wStep( 0.7, n );
  col = mix( col, mix( uWater[ 1 ].rgb, uWater[ 5 ].rgb, 0.4 ), streak * 0.6 * wStep( 0.3, d ) );
  /* foam: the rim and a breathing second line */
  float fw = uWater[ 1 ].w;
  float rim = 1.0 - wStep( fw, d );
  float line2 = fw * ( 2.6 + 0.6 * sin( t * 0.8 + along * 0.15 ) );
  float line = ( 1.0 - wStep( fw * 0.28, abs( d - line2 ) ) ) * uWater[ 5 ].w;
  float foam = max( rim, line );
  /* lit flat (no specular, no mirror), then a band of sky tint at grazing angles */
  vec3 lit = col * uWater[ 4 ].rgb;
  vec3 v = normalize( cameraPosition - vWWorld );
  lit = mix( lit, uWater[ 3 ].rgb, uWater[ 3 ].w * wStep( 0.6, 1.0 - v.y ) );
  lit = mix( lit, uWater[ 5 ].rgb * uWater[ 4 ].rgb, foam );
  gl_FragColor = vec4( lit * vWFogT + vWFogC, 1.0 );
}
`;

/**
 * The flow frame of a grid vertex for a river polyline (world X, Z points): the nearest segment gives the distance
 * along the river (m from the first point), the signed distance across it and the flow direction. Pure JS.
 */
export function flowFrame(points, X, Z) {
  let best = Infinity;
  let along = 0;
  let across = 0;
  let fx = 1;
  let fz = 0;
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const dx = bx - ax;
    const dz = bz - az;
    const L = Math.hypot(dx, dz) || 1e-6;
    const ux = dx / L;
    const uz = dz / L;
    const s = Math.max(0, Math.min(L, (X - ax) * ux + (Z - az) * uz));
    const px = ax + ux * s;
    const pz = az + uz * s;
    const dd = Math.hypot(X - px, Z - pz);
    if (dd < best) {
      best = dd;
      along = acc + s;
      across = (X - ax) * -uz + (Z - az) * ux;
      fx = ux;
      fz = uz;
    }
    acc += L;
  }
  return { along, across, fx, fz };
}
