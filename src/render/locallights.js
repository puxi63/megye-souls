// Local lights — fire, torch, ember glow (TERV 7.1, JK-24; W-12). No three.js PointLight: one shared uniform array,
// at most 8 lights per view, at most 4 per draw. The CPU picks, for every draw, the lights whose range reaches it and
// the shader loop runs only up to that count (the old engine's per-pixel fire loop cost 2.4 ms). On the terrain the
// lights are per pixel within ~20 m of the camera and per vertex beyond (src/render/atmosphere.js patches the
// terrain). Flicker 7 / 11 / 17 Hz ±15 % as a uniform (no per-pixel noise).
//
//   const ll = createLocalLights({ renderer });            // atmosphere.js creates one: atmos.lights
//   const h = ll.add({ position: [x, y, z], color: 0xff9a3c, intensity: 1.2, radius: 8, flicker: 0.15, glow: 1 });
//   h.setPosition(x, y, z); h.intensity = 0.8; h.enabled = false; h.remove();
//   ll.addReceiver(material, (out) => { out[0] = x; out[1] = y; out[2] = z; out[3] = r; })   // a draw with its own
//        material (a character): its own ≤ 4 lights in range of its bounding sphere; every other material (terrain,
//        instanced stones, grass) shares the view's 4 most important lights
//   ll.update(camera, timeS);                               // once per render frame, before the scene is drawn
//   ll.stats → { lights, view, shared, receivers, perDrawMax }
//
// "Per draw" = per material: three uploads material uniforms when the material changes between draws, so a material
// that is used by one draw gets its own selection; a shared material (one terrain draw per LOD, instanced props) gets
// the view selection. No three import (node QA runs the selection).
//
// Uniform uSoulsLL (vec4[9], a Float32Array per selection):
//   [0]          count, pixel-near (m), pixel-far (m), falloff knee k (W-68: 0.25 by day, softer at night)
//   [1 + 2i]     view-space position.xyz, radius (m)
//   [2 + 2i]     colour.rgb (linear · intensity · LL_UNIT · flicker), 0

export const MAX_VIEW = 8;
export const MAX_PER_DRAW = 4;
export const LL_VEC4S = 1 + 2 * MAX_PER_DRAW;
/** Shader brightness of intensity 1 (TERV 7.1 numbers: fire 1.2 / 8 m; tuned on the screenshots). */
export const LL_UNIT = 2.0;
/** The terrain lights per pixel within this band of camera distance, per vertex beyond (TERV 7.1: 20 m). */
export const TERRAIN_PIXEL_BAND = Object.freeze([18, 22]);
/** Flicker frequencies (Hz) and weights (TERV 7.1: 7 / 11 / 17 Hz). */
export const FLICKER = Object.freeze([[7, 0.5], [11, 0.3], [17, 0.2]]);

/** Declarations (fragment: appended to lights_pars_begin; the terrain vertex gets it from atmosphere.js). */
export const LL_PARS = /* glsl */ `
uniform vec4 uSoulsLL[ ${LL_VEC4S} ];
`;

/** The falloff knee by day and at full night (W-68: the night pools wider and softer; setNight). */
export const LL_KNEE = Object.freeze({ day: 0.25, night: 0.13 });

/** Falloff: a smooth window to the radius × a soft inverse square (knee k: the selection header's w, 0.25 by day). */
export const LL_ATTEN = /* glsl */ `
float soulsLLAtten( float d2, float r, float k ) {
  float q = d2 / ( r * r );
  float w = clamp( 1.0 - q * q, 0.0, 1.0 );
  return w * w / ( 1.0 + d2 * ( k > 0.0 ? k : 0.25 ) );
}
`;

/** Prepended to lights_fragment_end: the per-pixel loop through RE_Direct (physical, Lambert or the terrain's). */
export const LL_FRAGMENT = /* glsl */ `
#if defined( RE_Direct )
{
  float llN = uSoulsLL[ 0 ].x;
  float llPix = 1.0 - smoothstep( uSoulsLL[ 0 ].y, uSoulsLL[ 0 ].z, length( geometryPosition ) );
  if ( llN > 0.5 && llPix > 0.0 ) {
    for ( int i = 0; i < ${MAX_PER_DRAW}; i ++ ) {
      if ( float( i ) >= llN ) break;
      vec4 lp = uSoulsLL[ 1 + 2 * i ];
      vec3 lv = lp.xyz - geometryPosition;
      float d2 = dot( lv, lv );
      if ( d2 < lp.w * lp.w ) {
        IncidentLight llL;
        llL.direction = lv * inversesqrt( max( d2, 1e-6 ) );
        llL.color = uSoulsLL[ 2 + 2 * i ].rgb * ( soulsLLAtten( d2, lp.w, uSoulsLL[ 0 ].w ) * llPix );
        llL.visible = true;
        RE_Direct( llL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      }
    }
  }
#ifdef SOULS_LL_VERTEX
  reflectedLight.directDiffuse += vSoulsLLVert * BRDF_Lambert( material.diffuseColor ) * ( 1.0 - llPix );
#endif
}
#endif
`;

/** The terrain's per-vertex part (after project_vertex; Lambert with the vertex normal). */
export const LL_VERTEX = /* glsl */ `
vSoulsLLVert = vec3( 0.0 );
{
  float llN = uSoulsLL[ 0 ].x;
  if ( llN > 0.5 && - mvPosition.z > uSoulsLL[ 0 ].y - 4.0 ) {
    vec3 llNrm = normalize( transformedNormal );
    for ( int i = 0; i < ${MAX_PER_DRAW}; i ++ ) {
      if ( float( i ) >= llN ) break;
      vec4 lp = uSoulsLL[ 1 + 2 * i ];
      vec3 lv = lp.xyz - mvPosition.xyz;
      float d2 = dot( lv, lv );
      if ( d2 < lp.w * lp.w ) vSoulsLLVert += uSoulsLL[ 2 + 2 * i ].rgb * ( soulsLLAtten( d2, lp.w, uSoulsLL[ 0 ].w ) * max( dot( llNrm, lv * inversesqrt( max( d2, 1e-6 ) ) ), 0.0 ) );
    }
  }
}
`;

/** sRGB hex → linear [r, g, b]. */
export function hexToLinear(hex) {
  const f = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

/** The flicker factor at time t (seconds) for phases p[3] and amplitude amp: 1 ± amp. */
export function flickerAt(t, p, amp) {
  let s = 0;
  for (let i = 0; i < 3; i++) s += FLICKER[i][1] * Math.sin(2 * Math.PI * FLICKER[i][0] * t + p[i]);
  return 1 + amp * s;
}

/** A new empty selection array (header: count 0, per pixel everywhere). */
export function newSelection(near = 1e6, far = 2e6) {
  const a = new Float32Array(LL_VEC4S * 4);
  a[1] = near;
  a[2] = far;
  return a;
}

/**
 * @param {object} [o]
 * @param {object} [o.renderer]   the three renderer (receivers' material uniforms are found via renderer.properties)
 */
export function createLocalLights(o = {}) {
  const renderer = o.renderer || null;
  const lights = [];
  const view = []; // the lights of this frame's view (≤ MAX_VIEW), most important first
  const shared = newSelection();
  const terrain = newSelection(TERRAIN_PIXEL_BAND[0], TERRAIN_PIXEL_BAND[1]);
  const receivers = [];
  const glow = []; // view lights with glow > 0, most important first (≤ 2 used by the fog)
  const stats = { lights: 0, view: 0, shared: 0, receivers: 0, perDrawMax: 0 };
  const cam = { x: 0, y: 0, z: 0 };
  let seed = 1;

  function add(spec = {}) {
    const p = spec.position || [0, 0, 0];
    const h = {
      x: p[0] ?? p.x, y: p[1] ?? p.y, z: p[2] ?? p.z,
      color: hexToLinear(spec.color ?? 0xff9a3c),
      intensity: spec.intensity ?? 1.2,
      radius: spec.radius ?? 8,
      flicker: spec.flicker === true ? 0.15 : spec.flicker || 0,
      glow: spec.glow ?? 0,
      enabled: spec.enabled ?? true,
      kind: spec.kind || 'fire',
      phases: [((seed * 2.39) % 6.283), ((seed * 4.11) % 6.283), ((seed * 1.77) % 6.283)],
      // per frame
      vx: 0, vy: 0, vz: 0, f: 1, score: 0,
      setPosition(x, y, z) {
        h.x = x;
        h.y = y;
        h.z = z;
      },
      setColor(hex) {
        h.color = hexToLinear(hex);
      },
      remove() {
        const i = lights.indexOf(h);
        if (i >= 0) lights.splice(i, 1);
      },
    };
    seed++;
    lights.push(h);
    return h;
  }

  // W-37: a per-draw light budget below MAX_PER_DRAW (the interiors: the full-screen floor and walls paid ~4 ms GPU
  // for 4 per-pixel lights on the UHD 630) — only the count uniform changes, never a program
  let perDraw = MAX_PER_DRAW;
  let knee = LL_KNEE.day;
  /** Writes up to the per-draw budget of lights of `list` into a selection array. */
  function write(arr, list) {
    const n = Math.min(perDraw, list.length);
    arr[0] = n;
    arr[3] = knee;
    for (let i = 0; i < n; i++) {
      const l = list[i];
      const o4 = 4 + i * 8;
      arr[o4] = l.vx;
      arr[o4 + 1] = l.vy;
      arr[o4 + 2] = l.vz;
      arr[o4 + 3] = l.radius;
      const k = l.intensity * LL_UNIT * l.f;
      arr[o4 + 4] = l.color[0] * k;
      arr[o4 + 5] = l.color[1] * k;
      arr[o4 + 6] = l.color[2] * k;
      arr[o4 + 7] = 0;
    }
    return n;
  }

  const tmp = [];
  const sphere = new Float32Array(4);

  const api = {
    lights,
    /** W-37: the per-draw light budget (1…MAX_PER_DRAW; null → MAX_PER_DRAW). The interiors lower it inside. */
    setPerDraw(n) {
      perDraw = n == null ? MAX_PER_DRAW : Math.max(1, Math.min(MAX_PER_DRAW, n | 0));
    },
    get perDraw() {
      return perDraw;
    },
    /**
     * W-68: the night weight 0…1 (atmosphere.js, every frame): the falloff knee eases from the day's 0.25 (the old
     * curve exactly) to LL_KNEE.night — the lanterns, windows and fires light wider, softer pools in the dark.
     */
    setNight(k) {
      const w = Math.min(1, Math.max(0, +k || 0));
      knee = LL_KNEE.day + (LL_KNEE.night - LL_KNEE.day) * w;
    },
    get knee() {
      return knee;
    },
    view,
    glow,
    shared,
    terrain,
    stats,
    add,
    /** A material drawn by one draw (a character): its own ≤ 4 lights in range of the sphere getSphere(out[4]). */
    addReceiver(material, getSphere) {
      const r = { material, getSphere, arr: newSelection() };
      receivers.push(r);
      return () => {
        const i = receivers.indexOf(r);
        if (i >= 0) receivers.splice(i, 1);
      };
    },
    /**
     * Once per render frame: flicker, view-space positions, the view list (≤ 8: in front of the camera, most
     * important first), the shared selection (the 4 most important), the terrain selection and each receiver's.
     * `camera` needs matrixWorld, matrixWorldInverse and projectionMatrix (three's, or plain { elements }).
     */
    update(camera, tS) {
      const V = camera.matrixWorldInverse.elements;
      const W = camera.matrixWorld.elements;
      const P = camera.projectionMatrix.elements;
      cam.x = W[12];
      cam.y = W[13];
      cam.z = W[14];
      const tx = 1 / P[0];
      const ty = 1 / P[5];
      const sx = Math.sqrt(1 + tx * tx);
      const sy = Math.sqrt(1 + ty * ty);
      tmp.length = 0;
      for (const l of lights) {
        if (!l.enabled || l.intensity <= 0) continue;
        l.f = l.flicker ? flickerAt(tS, l.phases, l.flicker) : 1;
        l.vx = V[0] * l.x + V[4] * l.y + V[8] * l.z + V[12];
        l.vy = V[1] * l.x + V[5] * l.y + V[9] * l.z + V[13];
        l.vz = V[2] * l.x + V[6] * l.y + V[10] * l.z + V[14];
        const r = l.radius;
        const depth = -l.vz;
        // sphere of influence against the view frustum (side planes and the near side)
        if (depth < -r) continue;
        if (Math.abs(l.vx) > depth * tx + r * sx) continue;
        if (Math.abs(l.vy) > depth * ty + r * sy) continue;
        const d2 = l.vx * l.vx + l.vy * l.vy + l.vz * l.vz;
        l.score = (l.intensity * r * r) / (d2 + 1);
        tmp.push(l);
      }
      tmp.sort((a, b) => b.score - a.score);
      view.length = 0;
      for (let i = 0; i < tmp.length && i < MAX_VIEW; i++) view.push(tmp[i]);
      glow.length = 0;
      for (const l of view) if (l.glow > 0) glow.push(l);
      stats.lights = lights.length;
      stats.view = view.length;
      stats.shared = write(shared, view);
      write(terrain, view);
      let perDrawMax = stats.shared;
      // receivers: lights whose range reaches the receiver's sphere, nearest-weighted
      for (const rc of receivers) {
        rc.getSphere(sphere);
        tmp.length = 0;
        for (const l of view) {
          const dx = l.x - sphere[0];
          const dy = l.y - sphere[1];
          const dz = l.z - sphere[2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d - sphere[3] >= l.radius) continue;
          l.score = (l.intensity * l.radius * l.radius) / (Math.max(0, d - sphere[3]) ** 2 + 1);
          tmp.push(l);
        }
        tmp.sort((a, b) => b.score - a.score);
        const n = write(rc.arr, tmp);
        if (n > perDrawMax) perDrawMax = n;
        if (renderer) {
          const u = renderer.properties.get(rc.material)?.uniforms?.uSoulsLL;
          if (u && u.value !== rc.arr) u.value = rc.arr;
        }
      }
      stats.receivers = receivers.length;
      stats.perDrawMax = perDrawMax;
      return view.length;
    },
    /** The selection of a receiver's material (QA). */
    selectionOf(material) {
      return receivers.find((r) => r.material === material)?.arr || shared;
    },
  };
  return api;
}
