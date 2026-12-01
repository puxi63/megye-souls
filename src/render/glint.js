// The loot glint (K-20, W-19b; reused by W-20c for placed world loot): a faint, slowly pulsing dot of light over every
// item lying on the ground, visible up to 8 m and gone once the item is picked up. ONE instanced draw call for all of
// them, its own small program (compiled in the warm-up: the mesh is in the scene from the start, instanceCount 0).
//
// Unlike the world-UI pool (src/render/worldui.js: an overlay with no depth test) the glint IS depth tested — K-20's
// hidden loot ("kívülről nem látszik, közelről a csillogás elárulja") must not shine through the mound or a stone.
// The pulse and the distance fade run in the vertex shader (uTime, cameraPosition): the instance arrays are rewritten
// (and uploaded) only when the set of glints changes, never per frame.
//
//   const g = createGlints({ capacity: 16 });  scene.add(g.mesh)   (before the warm-up)
//   const h = g.add(x, y, z, { color, phase })  → handle (≥ 0) or -1 when full
//   g.move(h, x, y, z) · g.remove(h) · g.clear()
//   each render frame: g.update(seconds, heroPosition)
import * as THREE from 'three';

/** The look (K-20): metres, seconds, linear HDR colour (a little over 1: a faint bloom). */
export const GLINT = Object.freeze({
  size: 0.16, //            m, the quad's half width (the dot itself is the bright core of a soft falloff)
  lift: 0.12, //            m over the given point
  maxDist: 8, //            m: invisible beyond
  fadeFrom: 6, //           m: fades out between fadeFrom and maxDist
  periodS: 2.6, //          s, one slow pulse
  low: 0.35, //             the pulse's minimum brightness (× the colour)
  color: Object.freeze([1.9, 1.6, 1.05]), // warm pale gold
});

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iParams;   // rgb colour, phase 0..1
uniform float uTime;
uniform float uSize;
uniform float uPeriod;
uniform float uLow;
uniform vec2 uFade;       // fadeFrom, maxDist
uniform vec4 uViewer;     // xyz: the point the distance is measured from (the hero); w = 0: the camera
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = position.xy * 2.0;
  float d = distance(uViewer.w > 0.5 ? uViewer.xyz : cameraPosition, iPos);
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, d);
  float pulse = uLow + (1.0 - uLow) * (0.5 + 0.5 * sin(6.2831853 * (uTime / uPeriod + iParams.w)));
  vColor = iParams.rgb * pulse * fade;
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * 2.0 * uSize;
  gl_Position = projectionMatrix * mv;
  if (fade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // beyond maxDist: collapsed
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 >= 1.0) discard;
  // a small bright core and a soft halo
  float a = exp(-r2 * 18.0) + 0.25 * exp(-r2 * 4.0) * (1.0 - r2);
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

export function createGlints({ capacity = 16 } = {}) {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  pos.setUsage(THREE.DynamicDrawUsage);
  params.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iParams', params);
  geo.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    name: 'glint',
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: GLINT.size },
      uPeriod: { value: GLINT.periodS },
      uLow: { value: GLINT.low },
      uFade: { value: new THREE.Vector2(GLINT.fadeFrom, GLINT.maxDist) },
      uViewer: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'glints';
  mesh.frustumCulled = false;
  mesh.renderOrder = 900;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  // slots: handle = slot index; `live` lists the used slots in insertion order (the instance order)
  const slots = new Array(capacity).fill(null);
  const live = [];

  function rebuild() {
    for (let i = 0; i < live.length; i++) {
      const s = slots[live[i]];
      pos.array[i * 3] = s.x;
      pos.array[i * 3 + 1] = s.y + GLINT.lift;
      pos.array[i * 3 + 2] = s.z;
      params.array[i * 4] = s.r;
      params.array[i * 4 + 1] = s.g;
      params.array[i * 4 + 2] = s.b;
      params.array[i * 4 + 3] = s.phase;
    }
    geo.instanceCount = live.length;
    pos.needsUpdate = true;
    params.needsUpdate = true;
  }

  const g = {
    mesh,
    material,
    capacity,
    get count() {
      return live.length;
    },
    /** A glint at a ground point; returns its handle or -1 when all slots are used. */
    add(x, y, z, { color = GLINT.color, phase = 0 } = {}) {
      const k = slots.indexOf(null);
      if (k < 0) return -1;
      slots[k] = { x, y, z, r: color[0], g: color[1], b: color[2], phase: phase % 1 };
      live.push(k);
      rebuild();
      return k;
    },
    move(h, x, y, z) {
      const s = slots[h];
      if (!s) return;
      s.x = x;
      s.y = y;
      s.z = z;
      rebuild();
    },
    remove(h) {
      if (h < 0 || !slots[h]) return false;
      slots[h] = null;
      live.splice(live.indexOf(h), 1);
      rebuild();
      return true;
    },
    clear() {
      for (const k of live) slots[k] = null;
      live.length = 0;
      rebuild();
    },
    /** The world point of a handle (QA). */
    pointOf(h) {
      const s = slots[h];
      return s ? { x: s.x, y: s.y + GLINT.lift, z: s.z } : null;
    },
    /**
     * Every render frame: the pulse clock and the viewer (uniforms only). `viewer` {x, y, z}: the 8 m are measured
     * from it (the hero — the third-person camera stands 3–4 m behind him); without one, from the camera.
     */
    update(t, viewer = null) {
      material.uniforms.uTime.value = t;
      const v = material.uniforms.uViewer.value;
      if (viewer) v.set(viewer.x, viewer.y, viewer.z, 1);
      else v.w = 0;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      quad.dispose();
      material.dispose();
    },
  };
  return g;
}
