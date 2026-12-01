// W-PROTO look, since W-30 on the REAL stylized renderer (src/render/style.js). Importing this module forces the
// stylized style for the page (before createRenderCore installs it), so the toon ramp, the albedo stage, the rim light,
// the outline shells (every character, the two-sided cloaks too), the baked stylized LUTs and the warm-up of all of it
// come from the game's own shader family; the 2026-11-20 runtime patches of this file are gone.
// What stays here (prototype-only, W-29 / W-31 / W-35 take them over):
//   - the world material: vertex colours from the Shire palette (SOULS_STY_RAW_ALBEDO: no palette pull on them),
//     faceted (flatShading) normals — the toon stage is the shared one;
//   - OCCLUDER cut-out: occluder materials (roofs, tree crowns, hedges, the mill) dither away inside a screen circle
//     round the hero, but only where they are nearer to the camera than the hero (TERV-2 1.2 "dither-halványítás");
//   - the hero SILHOUETTE: the body drawn once more with depthFunc GREATER (only where something hides it), cold blue
//     #7fa6d9 at 60 % (TERV-2 1.2 "átlátszó körvonal"), pushed 0.35 m towards the camera so the body never x-rays itself;
//   - the water band and the tall grass sway;
//   - the day / dusk blend of the palette (setDusk → style.setStateMix).
// The exported API is the one scene.js / world.js / play.js / rider.js use (unchanged).
import * as THREE from 'three';
import { outlineCharacter, setStateMix, setStyle, STYLE_PARAMS, styleStats } from '../../src/render/style.js';

setStyle('stylized');

const LUM = [0.2126, 0.7152, 0.0722];

/** Look parameters (window.__wp.look, live): the shared style parameters + the cut-out radius. */
export const params = STYLE_PARAMS;
params.cutRadius ??= 0.2; // screen fraction (of the height) of the occluder cut-out circle

export const U = {
  uCut: { value: new THREE.Vector4(-1e4, -1e4, 0, 0) }, // hero screen x, y (px), radius (px), hero view depth (m)
  uWaterT: { value: 0 },
  uWindT: { value: 0 },
};

const CUT_PARS = /* glsl */ `
uniform vec4 uCut;
float wpBayer4( vec2 p ) {
  ivec2 i = ivec2( mod( p, 4.0 ) );
  int k = i.x + i.y * 4;
  int b[16] = int[16]( 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 );
  return ( float( b[ k ] ) + 0.5 ) / 16.0;
}
`;
/** The occluder cut-out: nearer than the hero, inside the circle → dithered away (soft rim). */
const CUT_MAIN = /* glsl */ `
{
  float wpD = length( gl_FragCoord.xy - uCut.xy );
  float wpK = 1.0 - smoothstep( uCut.z * 0.62, uCut.z, wpD );
  wpK *= smoothstep( uCut.w - 0.6, uCut.w - 1.6, vViewPosition.z ); // (vViewPosition.z: the positive view depth)
  if ( wpK * 1.06 > wpBayer4( gl_FragCoord.xy ) ) discard;
}
`;

/**
 * Prototype patches on a world material (in onBeforeCompile): opts.cut (the occluder cut-out), opts.vert(shader) /
 * opts.frag(fs) (water, grass). The toon stage itself is the shared chunk (style.js).
 */
export function wrapMaterial(m, kind, opts = {}) {
  if (m.userData.wpLook) return m;
  m.userData.wpLook = true;
  const obc = m.onBeforeCompile;
  const key = m.customProgramCacheKey;
  const tag = opts.tag || '';
  m.onBeforeCompile = function wpOnBeforeCompile(shader, renderer) {
    obc?.call(this, shader, renderer);
    opts.vert?.(shader);
    // (in the shader text, not material.defines: W-29's occluder clones (material.clone) keep the onBeforeCompile chain
    // but MeshStandardMaterial.copy resets the defines)
    let fs = kind !== 3 ? `#define SOULS_STY_RAW_ALBEDO\n${shader.fragmentShader}` : shader.fragmentShader;
    if (opts.cut) fs = CUT_PARS + fs.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT_MAIN}`);
    if (opts.frag) fs = opts.frag(fs);
    shader.fragmentShader = fs;
    Object.assign(shader.uniforms, U);
  };
  m.customProgramCacheKey = function wpKey() {
    return `${key ? key.call(this) : ''}|wproto${kind}${opts.cut ? 'c' : ''}${tag}`;
  };
  m.needsUpdate = true;
  return m;
}

/** The world material: vertex colours, faceted, toon-lit. `cut` = an occluder (the screen cut-out round the hero). */
export function worldMaterial({ cut = false, name = 'wp-world', emissive = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, name });
  if (emissive) {
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = 0;
  }
  return wrapMaterial(m, 2, { cut });
}

/** The Water: a flat band, dark blue-green, with slow light streaks flowing east and a pale bank rim. */
export function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#4d6f78'), roughness: 0.35, metalness: 0, flatShading: false, name: 'wp-water' });
  return wrapMaterial(m, 2, {
    tag: 'water',
    vert(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWpW;\nattribute float aBank;\nvarying float vWpBank;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWpW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvWpBank = aBank;');
    },
    frag(fs) {
      return fs.replace('#include <common>', '#include <common>\nuniform float uWaterT;\nvarying vec3 vWpW;\nvarying float vWpBank;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float t = uWaterT;
  float s1 = sin( vWpW.x * 0.22 - t * 0.9 + sin( vWpW.z * 2.3 + vWpW.x * 0.05 ) * 2.2 + vWpW.z * 3.1 );
  float s2 = sin( vWpW.x * 0.41 - t * 1.4 + vWpW.z * 5.3 + sin( vWpW.x * 0.13 ) * 3.0 );
  float streak = smoothstep( 0.9, 0.97, s1 * 0.55 + s2 * 0.45 ) * 0.7;
  float rim = smoothstep( 0.55, 0.95, vWpBank ) * ( 0.55 + 0.45 * sin( vWpW.x * 2.0 - t * 1.2 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.72, 0.74 ), clamp( streak * 0.75 + rim * 0.35, 0.0, 0.8 ) );
  diffuseColor.rgb *= 1.0 - 0.25 * smoothstep( 0.2, -0.6, vWpBank - 0.5 );
}`);
    },
  });
}

/** Tall grass (instanced blades): a wind sway in the vertex shader (tip only), vertex colours, toon-lit. */
export function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: false, roughness: 0.95, metalness: 0, name: 'wp-grass' });
  return wrapMaterial(m, 2, {
    tag: 'grass',
    vert(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 wpI = vec4( 0.0 );
#ifdef USE_INSTANCING
  wpI = instanceMatrix[ 3 ];
#endif
  float h = max( position.y, 0.0 );
  float w = sin( uWindT * 1.7 + wpI.x * 0.31 + wpI.z * 0.23 ) * 0.6 + sin( uWindT * 3.1 + wpI.x * 0.9 ) * 0.25;
  transformed.x += w * h * h * 0.16;
  transformed.z += w * h * h * 0.07;
}`);
      s.uniforms.uWindT = U.uWindT;
    },
  });
}

/* ------------------------------------------------------------------------------------------------ silhouette */

let silMat = null;
function silhouetteMaterial() {
  if (silMat) return silMat;
  silMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fa6d9'), transparent: true, opacity: 0.42, depthWrite: false, depthFunc: THREE.GreaterDepth });
  silMat.name = 'wp-silhouette';
  silMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
  mvPosition = modelViewMatrix * mvPosition;
  mvPosition.xyz += normalize( -mvPosition.xyz ) * 0.35;
  gl_Position = projectionMatrix * mvPosition;`);
  };
  silMat.customProgramCacheKey = () => 'wp-silhouette';
  return silMat;
}

const sils = new Set();

/** The outline shells (the real renderer's) + the hero silhouette under every character mesh of a root. */
export function dressCharacter(root, { silhouette = false } = {}) {
  outlineCharacter(root);
  if (!silhouette) return;
  const list = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.wpSil || /^(wp-|souls-outline)/.test(o.name)) return;
    if (![].concat(o.material).some((m) => m?.userData?.character)) return;
    list.push(o);
  });
  for (const o of list) {
    o.userData.wpSil = true;
    const sm = Array.isArray(o.material) ? o.material.map(() => silhouetteMaterial()) : silhouetteMaterial();
    let s;
    if (o.isSkinnedMesh) {
      s = new THREE.SkinnedMesh(o.geometry, sm);
      s.bindMode = o.bindMode;
      s.bind(o.skeleton, o.bindMatrix);
    } else {
      s = new THREE.Mesh(o.geometry, sm);
    }
    s.name = 'wp-silhouette';
    s.castShadow = false;
    s.receiveShadow = false;
    s.frustumCulled = o.frustumCulled;
    s.renderOrder = 50;
    o.add(s);
    sils.add(s);
  }
}

/** Every character material under `root` is the game's (stylized by the shared chunks); dresses it. */
export function styleCharacter(root, opts) {
  dressCharacter(root, opts);
}

/** The display LUTs: since W-30 the pipeline loads the baked stylized set (tools/lutbake); nothing to re-grade. */
export function regradeLuts(ctx) {
  return ctx.core?.pipeline?.lut?.textures?.size ?? 0;
}

/* ------------------------------------------------------------------------------------------------ per frame */

let duskK = 0;
const V = new THREE.Vector3();

/** The palette blend: 0 day … 1 dusk. */
export function setDusk(k) {
  duskK = Math.max(0, Math.min(1, k));
  setStateMix({ day: 1 - duskK, dusk: duskK });
}
setDusk(0);

/**
 * Every render frame: the cut-out circle at the hero's screen position, the water / wind clocks (the palette, rim and
 * outline uniforms are the pipeline's: style.js styleFrame). `hero` = world position of the hero's chest or null.
 */
export function updateLook(camera, size, hero, timeS) {
  U.uWaterT.value = timeS;
  U.uWindT.value = timeS;
  if (hero) {
    V.copy(hero).project(camera);
    const ok = V.z < 1;
    U.uCut.value.set(((V.x + 1) / 2) * size.w, ((V.y + 1) / 2) * size.h, ok ? params.cutRadius * size.h : 0, 0);
    V.copy(hero).applyMatrix4(camera.matrixWorldInverse);
    U.uCut.value.w = -V.z; // the hero's view depth, along the view axis
  }
}

/** Shows / hides the hero silhouettes (when nothing can hide him, the extra draws are skipped). */
export function setSilhouette(on) {
  for (const s of sils) s.visible = on;
}

export function lookStats(renderer) {
  const st = styleStats(renderer);
  return { hulls: st.hulls, silhouettes: sils.size, charPrograms: null, programs: renderer.info.programs?.length ?? 0, duskK, style: st };
}

export function lum(c) {
  return c.r * LUM[0] + c.g * LUM[1] + c.b * LUM[2];
}
