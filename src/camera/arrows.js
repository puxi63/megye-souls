// W-29: off-screen enemy arrows of the 3/4 camera (TERV-2 1.2 "szél-nyíl"): an enemy in the fight that the frame does
// not show gets a small arrow on a ring near the picture's edge, pointing at it; the colour tells the attack phase
// (startup / wind-up: yellow, active: red, otherwise pale). One instanced mesh, one draw, positioned in clip space by
// its own vertex shader (no depth test, no fog), drawn last in the scene pass; 0 instances = no draw.
//
//   const ar = createEdgeArrows(THREE, { capacity: 8 });
//   scene.add(ar.mesh);
//   ar.update(camera, list, count)   // list: [{ x, y, z, phase }] world points (render frame, after the camera moved)
import { OCCLUSION } from './config.js';

const VS = /* glsl */ `
attribute vec4 aArrow; // ndc x, ndc y, angle (rad), size (of the picture height)
attribute vec3 aColour;
uniform float uAspect;
varying vec3 vColour;
void main() {
  float c = cos(aArrow.z), s = sin(aArrow.z);
  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aArrow.w;
  p.x /= uAspect;
  vColour = aColour;
  gl_Position = vec4(aArrow.xy + p * 2.0, 0.0, 1.0);
}`;
const FS = /* glsl */ `
varying vec3 vColour;
void main() {
  gl_FragColor = vec4(vColour, 0.92);
}`;

/** Where the arrow of a clip-space point sits: writes { x, y, angle } (NDC, radians); false when it is on screen. */
export function edgePlace(ndcX, ndcY, behind, aspect, inset, out) {
  let x = ndcX, y = ndcY;
  if (behind) {
    x = -x;
    y = -y;
    if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) y = -1;
  } else if (Math.abs(x) <= 1 && Math.abs(y) <= 1) return false;
  // the direction in true screen proportions, then onto the inset rectangle
  const sx = x * aspect, sy = y;
  const k = Math.min((inset * aspect) / Math.max(Math.abs(sx), 1e-6), inset / Math.max(Math.abs(sy), 1e-6));
  out.x = (sx * k) / aspect;
  out.y = sy * k;
  out.angle = Math.atan2(sy, sx);
  return true;
}

export function createEdgeArrows(THREE, { capacity = OCCLUSION.arrowMax } = {}) {
  // an arrow head pointing +x: a notched triangle in unit size
  const g = new THREE.InstancedBufferGeometry();
  const verts = new Float32Array([0.5, 0, 0, -0.35, 0.32, 0, -0.18, 0, 0, 0.5, 0, 0, -0.18, 0, 0, -0.35, -0.32, 0]);
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  const arrow = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const colour = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  arrow.setUsage(THREE.DynamicDrawUsage);
  colour.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aArrow', arrow);
  g.setAttribute('aColour', colour);
  g.instanceCount = 0;
  const uAspect = { value: 16 / 9 };
  const material = new THREE.ShaderMaterial({
    name: 'w29-arrows',
    uniforms: { uAspect },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'w29-edge-arrows';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1001;
  mesh.userData.noStyle = true;
  const V = new THREE.Vector3();
  const P = { x: 0, y: 0, angle: 0 };
  const C = new THREE.Color();
  const cols = { idle: new THREE.Color(OCCLUSION.arrowIdle), startup: new THREE.Color(OCCLUSION.arrowStartup), active: new THREE.Color(OCCLUSION.arrowActive) };
  const stats = { shown: 0 };

  return {
    mesh,
    material,
    stats,
    /** list: [{ x, y, z, phase: 'startup' | 'active' | other }] — the first `count` are the enemies to consider. */
    update(camera, list, count = list.length) {
      uAspect.value = camera.aspect;
      let n = 0;
      for (let i = 0; i < count && n < capacity; i++) {
        const e = list[i];
        V.set(e.x, e.y, e.z).applyMatrix4(camera.matrixWorldInverse);
        const behind = V.z > -1e-3;
        V.applyMatrix4(camera.projectionMatrix);
        if (!edgePlace(V.x, V.y, behind, camera.aspect, OCCLUSION.arrowInset, P)) continue;
        const k = e.phase === 'active' || e.phase === 'release' ? 'active' : e.phase === 'startup' || e.phase === 'windup' || e.phase === 'charge' ? 'startup' : 'idle';
        C.copy(cols[k]);
        arrow.array[n * 4] = P.x;
        arrow.array[n * 4 + 1] = P.y;
        arrow.array[n * 4 + 2] = P.angle;
        arrow.array[n * 4 + 3] = OCCLUSION.arrowSize * (k === 'idle' ? 0.8 : 1.1);
        colour.array[n * 3] = C.r;
        colour.array[n * 3 + 1] = C.g;
        colour.array[n * 3 + 2] = C.b;
        n++;
      }
      if (n > 0 || g.instanceCount > 0) {
        arrow.needsUpdate = true;
        colour.needsUpdate = true;
      }
      g.instanceCount = n;
      stats.shown = n;
    },
    dispose() {
      mesh.removeFromParent();
      g.dispose();
      material.dispose();
    },
  };
}
