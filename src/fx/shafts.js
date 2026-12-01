// Light shafts (W-16, TERV 3.2 Z04 / 7.1 "Fénysávok"): a beam of sunlight falling through a hole in a barrow roof,
// drawn as ONE additive volume per shaft with an ANALYTIC soft edge — no depth texture, no screen-space god rays.
//
// The shaft is a sheared box: its top is the roof hole (a rectangle at `top` m), it runs along the sun direction down
// to the floor plane (`floor` m). Only its back faces are drawn (each pixel once, also when the camera stands in the
// beam); the fragment sheares the view ray into the box's frame, where the beam is axis aligned, intersects it with
// the box analytically and integrates a soft-edged density (smoothstep to the four sides, fading at the floor and the
// top) in 8 steps, with a slow drifting dust noise. Scene objects in front occlude the back face (the depth test).
// The fog (W-12 FOG_FUNCS) attenuates the beam like any other additive effect.
//
//   const shafts = createShafts(ctx, { scene, atmos });
//   const s = shafts.add({ hole: { c: [x, y], half: [hx, hy] } (MAP metres), top, floor, colour?, strength? });
//   shafts.update(dtS)         // every frame: direction from the time of day, intensity from the state weights
//   shafts.direction           // the beam's world direction TOWARDS the sun (shared with the barrow shader's sun patch)
//   shafts.intensity           // 0 … 1 (morning and noon only, TERV 3.8: "a napfény-sávok (Z04) csak reggel és délben élnek")
//
// Direction: the real sun is low in the morning (18°): a beam through a 2.8 m high roof would land 8.6 m away, outside
// the 5 × 5 m chamber. The TERV wants "a 2 m wide band in the middle of the floor", so the beam takes the sun's azimuth
// but at least MIN_ELEVATION (an [értelmezés], NOTES-W16).
import * as THREE from 'three';
import { PRESETS } from '../data/atmos.js';
import { FOG_FUNCS } from '../render/shaders/fog.glsl.js';

export const MIN_ELEVATION = 72;
/** Shaft strength per state (linear multiplier of the sun colour). */
const STATE_K = { morning: 1, noon: 1.1, dawn: 0, mist: 0, night: 0 };

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
${FOG_FUNCS}
uniform vec4 uBox;      // x0, x1, z0, z1 of the hole (world)
uniform vec4 uYs;       // top y, floor y, edge softness (m), time (s)
uniform vec3 uShear;    // dir.x / dir.y, dir.z / dir.y (dir towards the sun)
uniform vec3 uColour;   // linear, intensity included
varying vec3 vWorld;

// sheared frame: the beam becomes the vertical box [x0,x1] x [floor,top] x [z0,z1]
vec3 toBox( vec3 p ) { return vec3( p.x - ( p.y - uYs.x ) * uShear.x, p.y, p.z - ( p.y - uYs.x ) * uShear.y ); }

float hash3( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
float vnoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = mix( mix( hash3( i ), hash3( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 0 ) ), hash3( i + vec3( 1, 1, 0 ) ), f.x ), f.y );
  float b = mix( mix( hash3( i + vec3( 0, 0, 1 ) ), hash3( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 1 ) ), hash3( i + vec3( 1, 1, 1 ) ), f.x ), f.y );
  return mix( a, b, f.z );
}

void main() {
  vec3 ro = toBox( cameraPosition );
  vec3 re = toBox( vWorld );
  vec3 rd = re - ro;
  float L = length( rd );
  rd /= L;
  // slab intersection with the box (analytic)
  vec3 bmin = vec3( uBox.x, uYs.y, uBox.z );
  vec3 bmax = vec3( uBox.y, uYs.x, uBox.w );
  vec3 inv = 1.0 / rd;
  vec3 t0 = ( bmin - ro ) * inv;
  vec3 t1 = ( bmax - ro ) * inv;
  vec3 tn = min( t0, t1 );
  vec3 tf = max( t0, t1 );
  float ta = max( max( tn.x, tn.y ), max( tn.z, 0.0 ) );
  float tb = min( min( tf.x, tf.y ), min( tf.z, L ) );
  if ( tb <= ta ) discard;
  float e = uYs.z;
  float acc = 0.0;
  float dt = ( tb - ta ) / 8.0;
  for ( int i = 0; i < 8; i++ ) {
    vec3 p = ro + rd * ( ta + ( float( i ) + 0.5 ) * dt );
    float sx = min( p.x - bmin.x, bmax.x - p.x );
    float sz = min( p.z - bmin.z, bmax.z - p.z );
    float edge = smoothstep( 0.0, e, sx ) * smoothstep( 0.0, e, sz );
    // brighter near the hole, fading into the floor's dust
    float vert = smoothstep( 0.0, 0.35, p.y - bmin.y ) * ( 0.55 + 0.45 * smoothstep( bmin.y, bmax.y, p.y ) );
    float dust = 0.6 + 0.8 * vnoise( p * 2.3 + vec3( 0.0, -uYs.w * 0.05, uYs.w * 0.03 ) );
    acc += edge * vert * dust;
  }
  // world length of the in-box segment (the shear changes lengths a little — fine for a soft beam)
  float density = acc * dt;
  vec3 mid = ( ro + rd * ( 0.5 * ( ta + tb ) ) );
  vec3 wmid = vec3( mid.x + ( mid.y - uYs.x ) * uShear.x, mid.y, mid.z + ( mid.y - uYs.x ) * uShear.y );
  vec3 col = uColour * density * soulsFogT( wmid );
  gl_FragColor = vec4( col, 1.0 );
}
`;

const DEG = Math.PI / 180;

function hexLin(hex) {
  const c = new THREE.Color(hex);
  c.convertSRGBToLinear();
  return [c.r, c.g, c.b];
}

export function createShafts(ctx, { scene, atmos = null } = {}) {
  const list = [];
  const direction = new THREE.Vector3(0, 1, 0);
  const shear = new THREE.Vector3();
  let time = 0;
  let intensity = 0;
  // the beam's direction for a state: the sun's azimuth, the elevation clamped up (see the header)
  const dirOf = (p, out) => {
    const el = Math.max(MIN_ELEVATION, p.light.el) * DEG;
    const az = p.light.az * DEG;
    out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    return out;
  };
  const tmp = new THREE.Vector3();
  const sunCol = hexLin(PRESETS.morning.light.color);

  const api = {
    list,
    direction,
    get intensity() {
      return intensity;
    },
    add({ hole, top, floor, colour = null, strength = 1.0, softness = 0.22 }) {
      const [cx, cy] = hole.c;
      const [hx, hy] = hole.half;
      // world box of the hole: X = x, Z = -y
      const box = new THREE.Vector4(cx - hx, cx + hx, -cy - hy, -cy + hy);
      const U = {
        ...(atmos ? atmos.uniforms : {}),
        uBox: { value: box },
        uYs: { value: new THREE.Vector4(top, floor, softness, 0) },
        uShear: { value: shear },
        uColour: { value: new THREE.Color(0, 0, 0) },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: U,
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        fog: false,
      });
      mat.name = 'souls-shaft';
      // geometry: a unit box sheared per frame by updating its vertices (8 corners, cheap)
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const unit = Float32Array.from(geo.attributes.position.array); // the unit-box template (corner signs)
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'shaft';
      mesh.frustumCulled = false;
      mesh.renderOrder = 900; // after the opaque world, before the overlays
      scene?.add(mesh);
      const s = { mesh, mat, U, box, top, floor, strength, unit, colour: colour ? hexLin(colour) : sunCol };
      list.push(s);
      api.updateGeometry(s);
      return s;
    },
    /** Rebuilds a shaft's sheared box from the current direction (grows the box by the soft edge). */
    updateGeometry(s) {
      const p = s.mesh.geometry.attributes.position;
      const [x0, x1, z0, z1] = [s.box.x - 0.05, s.box.y + 0.05, s.box.z - 0.05, s.box.w + 0.05];
      for (let i = 0; i < p.count; i++) {
        const top = s.unit[i * 3 + 1] > 0;
        const y = top ? s.top + 0.02 : s.floor - 0.02;
        const bx = s.unit[i * 3] > 0 ? x1 : x0;
        const bz = s.unit[i * 3 + 2] > 0 ? z1 : z0;
        p.setXYZ(i, bx + (y - s.top) * shear.x, y, bz + (y - s.top) * shear.y);
      }
      p.needsUpdate = true;
      s.mesh.geometry.computeBoundingSphere();
    },
    /** Per frame: direction and intensity from the time of day (the state weights). */
    update(dtS = 0) {
      time += dtS;
      let k = 0;
      tmp.set(0, 0, 0);
      const w = atmos?.time?.weights || { morning: 1 };
      for (const id of Object.keys(STATE_K)) {
        const wi = w[id] || 0;
        if (!wi) continue;
        k += wi * STATE_K[id];
        if (STATE_K[id] > 0) tmp.addScaledVector(dirOf(PRESETS[id], new THREE.Vector3()), wi);
      }
      if (tmp.lengthSq() < 1e-6) dirOf(PRESETS.morning, tmp);
      tmp.normalize();
      const changed = tmp.distanceToSquared(direction) > 1e-8;
      direction.copy(tmp);
      shear.set(direction.x / direction.y, direction.z / direction.y, 0);
      intensity = k;
      for (const s of list) {
        if (changed) api.updateGeometry(s);
        s.U.uYs.value.w = time;
        const g = s.strength * k * 0.13;
        s.U.uColour.value.setRGB(s.colour[0] * g, s.colour[1] * g, s.colour[2] * g);
        s.mesh.visible = k > 0.002;
      }
    },
    dispose() {
      for (const s of list) {
        s.mesh.removeFromParent();
        s.mesh.geometry.dispose();
        s.mat.dispose();
      }
      list.length = 0;
    },
  };
  return api;
}
