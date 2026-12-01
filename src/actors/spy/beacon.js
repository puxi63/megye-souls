// W-41d: the southern spy's signal lantern (TERV-2b 4.3 Ú-9: "lámpással jelez — ködben / éjjel 60 m-ről látszik").
// A small pool per scene (ctx.spyBeacons) of camera-facing additive quads sharing ONE program of their own: a hot core,
// a soft halo and four short rays, HDR bright (the bloom catches it), blinking in the signal's pattern (three short
// flashes, a long one). It is NOT fogged — a lantern swung in the fog reads as a smudge of light far beyond what the fog
// lets the ground show [értelmezés: the TERV's 60 m in fog] — and its size never falls below `minPx` × the camera
// distance (a few pixels wide at 60 m). Depth-tested (a hill or a wall hides it), no depth write.
//
//   const B = getBeacons(ctx)
//   const h = B.show(id, { frames, arm })   → a handle: h.set(x, y, z, frame) every step (the spy's hand) · h.hide()
//   B.step(frame)                             (the spies call it; harmless twice a frame)
// `arm: true` is the startup's glow (the lantern being unshuttered — dim, small, steady): the telegraph the hero can
// read; the flare is the signal itself. The program compiles with the scene's warm-up: the first slot is created at
// once, parked below the world and drawn at zero intensity (as the drovers' lasso parks its rope).

const MAX = 4;
export const BEACON = Object.freeze({
  size: 1.1, //        m: the flare's quad
  armSize: 0.45, //    m: the arming glow
  minPx: 0.024, //     × the camera distance: the quad's floor (≈ 14 px at 60 m on 810 p, 60° fov)
  hdr: 7.0, //         the core's brightness (linear HDR)
  armHdr: 2.2,
  pattern: Object.freeze([10, 8, 10, 8, 10, 8, 46, 20]), // on / off frames: · · · —
});

const VERT = /* glsl */ `
uniform vec4 uBeacon;     /* x y z, size (m) */
uniform float uMinPx;
varying vec2 vUv;
void main() {
  vec3 camR = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
  vec3 camU = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
  float d = length( cameraPosition - uBeacon.xyz );
  float s = max( uBeacon.w, d * uMinPx );
  vUv = position.xy * 2.0;
  vec3 wp = uBeacon.xyz + ( camR * position.x + camU * position.y ) * s;
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}
`;
const FRAG = /* glsl */ `
uniform float uBeaconI;
uniform float uBeaconT;
varying vec2 vUv;
void main() {
  float r = length( vUv );
  if ( r > 1.0 || uBeaconI <= 0.0 ) discard;
  float core = 1.0 - smoothstep( 0.0, 0.22, r );
  float halo = 1.0 - smoothstep( 0.1, 1.0, r );
  halo *= halo;
  /* four soft rays, slowly turning */
  float a = atan( vUv.y, vUv.x ) + uBeaconT * 0.6;
  float rays = pow( abs( cos( a * 2.0 ) ), 24.0 ) * ( 1.0 - smoothstep( 0.2, 1.0, r ) );
  vec3 warm = vec3( 1.0, 0.62, 0.22 );
  vec3 col = warm * ( core + halo * 0.35 + rays * 0.5 ) + vec3( 1.0, 0.9, 0.7 ) * core * 0.6;
  gl_FragColor = vec4( col * uBeaconI, 1.0 );
}
`;

export function getBeacons(ctx) {
  if (ctx.spyBeacons) return ctx.spyBeacons;
  const slots = [];
  const stats = { shown: 0, flares: 0, arms: 0, frame: -1 };
  let THREE = null;
  const newSlot = () => ({ id: null, on: false, mesh: null, x: 0, y: -1000, z: 0, from: -1, frames: 0, arm: false });
  const B = {
    stats,
    slots,
    /** A beacon for `id`: { frames (the flare's life; 0 = until hidden), arm (the dim startup glow) }. */
    show(id, o = {}) {
      let s = slots.find((x) => x.id === id) || slots.find((x) => !x.on);
      if (!s && slots.length < MAX) {
        s = newSlot();
        slots.push(s);
      }
      if (!s) s = slots[0];
      s.id = id;
      s.on = true;
      s.arm = !!o.arm;
      s.from = -1;
      s.frames = o.frames || 0;
      stats.shown++;
      if (s.arm) stats.arms++;
      else stats.flares++;
      ensure(s);
      return {
        slot: s,
        set(x, y, z, frame) {
          s.x = x;
          s.y = y;
          s.z = z;
          if (s.from < 0) s.from = frame;
        },
        hide() {
          s.on = false;
          if (s.mesh) s.mesh.material.uniforms.uBeaconI.value = 0;
        },
        get on() {
          return s.on;
        },
      };
    },
    /** Per frame: the positions, the blink, the life. */
    step(frame) {
      if (stats.frame === frame) return;
      stats.frame = frame;
      for (const s of slots) {
        if (!s.mesh) ensure(s);
        if (!s.mesh) continue;
        const u = s.mesh.material.uniforms;
        if (!s.on) {
          u.uBeaconI.value = 0;
          u.uBeacon.value.set(0, -1000, 0, 0.001);
          continue;
        }
        const t = s.from < 0 ? 0 : frame - s.from;
        if (s.frames > 0 && t >= s.frames) {
          s.on = false;
          u.uBeaconI.value = 0;
          continue;
        }
        let on = 1;
        if (!s.arm) {
          const P = BEACON.pattern;
          let k = t % P.reduce((a, b) => a + b, 0);
          for (let i = 0; i < P.length; i++) {
            if (k < P[i]) {
              on = i % 2 === 0 ? 1 : 0.18;
              break;
            }
            k -= P[i];
          }
        }
        u.uBeacon.value.set(s.x, s.y, s.z, s.arm ? BEACON.armSize : BEACON.size);
        u.uBeaconI.value = (s.arm ? BEACON.armHdr * (0.85 + 0.15 * Math.sin(frame * 0.3)) : BEACON.hdr) * on;
        u.uBeaconT.value = frame / 60;
      }
    },
    /** QA: the live beacons. */
    active() {
      return slots.filter((s) => s.on).map((s) => ({ id: s.id, arm: s.arm, x: s.x, y: s.y, z: s.z, i: s.mesh ? s.mesh.material.uniforms.uBeaconI.value : 0 }));
    },
  };

  let material = null;
  function ensure(s) {
    if (s.mesh || !THREE || !ctx.scene) return;
    if (!material) {
      material = new THREE.ShaderMaterial({
        name: 'souls-spy-beacon',
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uBeacon: { value: new THREE.Vector4(0, -1000, 0, 0.001) }, uMinPx: { value: BEACON.minPx }, uBeaconI: { value: 0 }, uBeaconT: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        side: THREE.DoubleSide,
      });
    }
    // (every slot its own uniforms on a clone — the same program)
    const mat = slots.indexOf(s) === 0 ? material : material.clone();
    s.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    s.mesh.name = 'spy-beacon';
    s.mesh.frustumCulled = false;
    s.mesh.renderOrder = 21;
    ctx.scene.add(s.mesh);
  }

  import('three')
    .then((m) => {
      THREE = m;
      // the warm-up slot: parked below the world, drawn at zero intensity from the first frame
      if (!slots.length) slots.push(newSlot());
      for (const s of slots) ensure(s);
    })
    .catch(() => {});
  ctx.spyBeacons = B;
  return B;
}
