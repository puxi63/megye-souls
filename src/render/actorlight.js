// Actor light (W-16b): the light of the baked environment on the dynamic, skinned actors (hero, enemies). The barrow
// kit is lit by its own baked vertex channels and the analytic Z04 sun patch (src/areas/barrow-downs/chamber.js);
// the character material (src/render/shaders/character.glsl.js) knows none of them, so inside a barrow the actors
// got only the near-black "Halomban" hemisphere light. This module carries, per actor and per frame:
//   - an ambient cube (6 world faces, linear RGB, "× albedo" units like the barrow walls) sampled from the barrow probe
//     field (src/world/probes.js): the daylight at the mouths / roof hole and its bounces, the cold glow;
//   - a fill from the local lights (the hero's torch, the cold light z13-cold): their light bounced off the close
//     walls of a tomb, which the direct local-light loop alone does not give (the back of a hero who holds the torch
//     in front of him stayed black);
//   - the Z04 sun shaft as a directional term while the actor stands in it (same direction, soft edge, colour and
//     strength as the floor patch of the barrow shader), plus its bounce off the lit floor.
// Everything is weighted by the actor's own interior weight (zones.interiorAt): outdoors every term is exactly 0 and
// the material output is unchanged. Only uniforms change (no program change at any state switch).
//
//   import { setActorEnvironment, updateActorLight } from './render/actorlight.js';
//   const off = setActorEnvironment(env)   // env.sample(x, y, z, cube /* Float32Array(18) */, sun /* Float32Array(8) */)
//                                          //   → true when anything was written (chamber.js registers one)
//   updateActorLight(uniforms, object, frame)   // character material's onBeforeRender (once per actor per frame)
//
// Switch for A/B images: ?actorlight=0 (or setActorLightEnabled(false)) — the uniforms stay 0 (the pre-W-16b look);
// ?actorlight=nocode also leaves the block out of the character shader (GPU cost A/B only).

const envs = [];
let enabled = true;
/** False only for a GPU A/B measurement (?actorlight=nocode): the character shader is built without the W-16b block. */
export let ACTOR_LIGHT_CODE = true;
try {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('actorlight') : null;
  if (q === '0') enabled = false;
  if (q === 'nocode') {
    enabled = false;
    ACTOR_LIGHT_CODE = false;
  }
} catch {
  /* no location (node) */
}

const cube = new Float32Array(18);
const sun = new Float32Array(8);
const stats = { actors: 0, lit: 0, frame: -1, ms: 0 };

/** Registers an environment provider (a barrow set); returns its remover. */
export function setActorEnvironment(env) {
  envs.push(env);
  return () => {
    const i = envs.indexOf(env);
    if (i >= 0) envs.splice(i, 1);
  };
}

/** A/B switch (QA): false keeps every actor's environment uniforms at 0 (the pre-W-16b shading). */
export function setActorLightEnabled(on) {
  enabled = !!on;
}

export function actorLightStats() {
  return { ...stats, enabled, envs: envs.length };
}

/**
 * The uniforms an actor material carries (created by the character material): uChEnv (6 × [x, y, z] objects with
 * set()), uChSunDir ({ x, y, z, w }), uChSunCol ({ r, g, b } via setRGB).
 */
function writeZero(U) {
  const e = U.uChEnv.value;
  for (let f = 0; f < 6; f++) e[f].set(0, 0, 0);
  U.uChSunDir.value.w = 0;
  U.uChSunCol.value.setRGB(0, 0, 0);
}

/**
 * Updates one actor material's environment uniforms from the object's world position (feet; the probe sits at the
 * chest). Called from the material's onBeforeRender; `frame` dedupes the LOD meshes / passes of one frame.
 */
export function updateActorLight(U, object, frame) {
  const st = U.__actorLight || (U.__actorLight = { frame: -1, lit: false });
  if (st.frame === frame) return;
  st.frame = frame;
  if (stats.frame !== frame) {
    stats.frame = frame;
    stats.actors = 0;
    stats.lit = 0;
    stats.ms = 0;
  }
  stats.actors++;
  let lit = false;
  if (enabled && envs.length) {
    const t0 = performance.now();
    const m = object.matrixWorld.elements;
    const x = m[12], y = m[13], z = m[14];
    for (const env of envs) {
      if (env.sample(x, y, z, cube, sun)) {
        lit = true;
        break;
      }
    }
    if (lit) {
      const e = U.uChEnv.value;
      for (let f = 0; f < 6; f++) e[f].set(cube[f * 3], cube[f * 3 + 1], cube[f * 3 + 2]);
      U.uChSunDir.value.set(sun[0], sun[1], sun[2], sun[3]);
      U.uChSunCol.value.setRGB(sun[4], sun[5], sun[6]);
      stats.lit++;
    }
    stats.ms += performance.now() - t0;
  }
  // back to exact zeros once (outdoors the material output is the pre-W-16b one)
  if (!lit && (st.lit || !st.init)) writeZero(U);
  st.init = true;
  st.lit = lit;
}
