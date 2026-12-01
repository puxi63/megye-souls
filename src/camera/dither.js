// Screen-door dither for camera fades (TERV 4.8): `cameraTransparent` pillars at 30 % while they stand between the
// camera and the character, and the hero at 30 % when the camera is pushed closer than 0.6 m (tunnel: 0.9 m).
// Opaque rendering stays opaque (no sorting, no blending): a 4×4 ordered (Bayer) pattern discards 1 − alpha of the
// pixels. The patch is ALWAYS in the shader (alpha 1 discards nothing), so fading never switches programs at runtime
// (perf `firstuse` = 0); the patched materials share one program per base program (customProgramCacheKey).
//
//   const fade = installDither(object3D);   // clones the object's materials once (per-object uniform), patches them
//   fade(0.3);                              // alpha 1 … 0
//
// A material that brings its own fade (W-03 character shader) sets `material.userData.camFadeUniform = { value: 1 }`
// before installDither: then it is not cloned or patched, only that uniform is driven. Systems that do not want the
// generic patch can read `object.userData.camFade` (written by the camera every render) instead.

const GLSL = /* glsl */ `
uniform float uCamFade;
float camBayer4(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int k = i.x + i.y * 4;
  const float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[k] + 0.5) / 16.0;
}
`;
const DISCARD = /* glsl */ `
  if (uCamFade < 0.999 && camBayer4(gl_FragCoord.xy) >= uCamFade) discard;
`;

/** Patches one material in place (shader source only; the caller decides about cloning). Returns its uniform. */
export function patchMaterial(material) {
  if (material.userData.camFadeUniform) return material.userData.camFadeUniform;
  const u = { value: 1 };
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uCamFade = u;
    let fs = shader.fragmentShader;
    fs = fs.replace('void main() {', `${GLSL}\nvoid main() {`);
    if (fs.includes('#include <clipping_planes_fragment>')) fs = fs.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${DISCARD}`);
    else fs = fs.replace(/void main\(\) \{/, `void main() {\n${DISCARD}`);
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = function key() {
    return `camfade|${prevKey ? prevKey.call(this) : ''}`;
  };
  material.userData.camFadeUniform = u;
  material.needsUpdate = true;
  return u;
}

/**
 * Installs the dither on every mesh under object (materials cloned once, so the fade is per object). Returns
 * fade(alpha). Idempotent: a second call returns the same setter.
 */
export function installDither(object) {
  if (object.userData.camFadeSet) return object.userData.camFadeSet;
  const uniforms = [];
  object.traverse((o) => {
    if (!o.isMesh && !o.isSkinnedMesh) return;
    const one = (m) => {
      if (m.userData.camFadeUniform) {
        uniforms.push(m.userData.camFadeUniform);
        return m;
      }
      const c = m.clone();
      // Material.clone() drops these hooks; keep a custom shader's own patch in the chain.
      if (m.onBeforeCompile) c.onBeforeCompile = m.onBeforeCompile;
      if (m.customProgramCacheKey) c.customProgramCacheKey = m.customProgramCacheKey;
      uniforms.push(patchMaterial(c));
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  });
  const set = (alpha) => {
    object.userData.camFade = alpha;
    for (let i = 0; i < uniforms.length; i++) uniforms[i].value = alpha;
  };
  object.userData.camFadeSet = set;
  object.userData.camFade = 1;
  return set;
}
