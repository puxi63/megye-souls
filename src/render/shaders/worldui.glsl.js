// The world-space UI shader (TERV 4.8 / JK-15; W-08a minimal version, finished by W-21): one instanced quad per marker,
// placed at a world point and sized as a fraction of the screen height (the same on-screen size at any distance),
// drawn into the HDR target after the scene and before the composite (pipeline.addOverlay). Shapes are procedural in
// the fragment shader, glyphs come from one SDF atlas (digits, '+', the critical button label), so ONE program and ONE
// draw call serve all of them.
//
// Instance attributes: iPos (world point), iSize (vec2: width, height as fractions of the screen height),
// iColor (linear RGB, HDR: > 1 blooms), iParams (x = kind, y = value, z = alpha, w = kind-specific).
// Kinds: 0 lock-on reticle (ring + centre dot; w = breathing phase) · 1 bar (y = fill, debug stance bar) ·
// 2 diamond (the critical mark's frame) · 3 enemy HP bar (y = HP, w = the lagging "lost" part; framed, end caps — W-21b) ·
// 4 SDF glyph (y = atlas cell, w = horizontal offset in quad widths: a number is a row of glyphs) ·
// 5 warning chevron (the "nem hárítható" flash, HÉ 9.1; the flashing is the alpha).

export const WORLDUI_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSize;
attribute vec3 iColor;
attribute vec4 iParams;
uniform float uAspect;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vParams;
varying vec2 vSize;
void main() {
  vUv = position.xy * 2.0;          // −1 … 1 across the quad
  vColor = iColor;
  vParams = iParams;
  vSize = iSize;
  vec4 clip = projectionMatrix * viewMatrix * vec4(iPos, 1.0);
  // behind the camera: collapse the quad
  if (clip.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 off = position.xy * iSize * 2.0;   // NDC: 2 = the screen height
  // glyphs: shifted sideways by w quad widths (the digits of one number share the world point)
  if (iParams.x > 3.5 && iParams.x < 4.5) off.x += iParams.w * iSize.x * 2.0;
  off.x /= uAspect;
  clip.xy += off * clip.w;
  clip.z = clip.w * 0.0;                   // in front of everything (no depth test anyway)
  gl_Position = clip;
}
`;

export const WORLDUI_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uAtlas;
uniform float uCells;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vParams;
varying vec2 vSize;
float aa(float d, float w) { return clamp(0.5 - d / w, 0.0, 1.0); }
void main() {
  float kind = vParams.x;
  float alpha = vParams.z;
  vec3 col = vColor;
  float a = 0.0;
  if (kind < 0.5) {
    // the reticle: a thin ring (breathing a little) and a centre dot, with a soft dark halo for contrast
    float r = length(vUv);
    float px = fwidth(r) * 1.5;
    float ringR = 0.72 + 0.06 * sin(vParams.w * 6.2831853);
    float ring = aa(abs(r - ringR) - 0.07, px);
    float dot = aa(r - 0.2, px);
    float halo = aa(abs(r - ringR) - 0.16, px * 4.0) * 0.45;
    a = max(max(ring, dot), halo);
    col = mix(vec3(0.0), vColor, max(ring, dot) / max(a, 1e-4));
  } else if (kind < 1.5) {
    // the bar: dark plate, the fill from the left
    vec2 p = vUv * 0.5 + 0.5;
    float fill = step(p.x, vParams.y);
    col = mix(vec3(0.02), vColor, fill);
    a = 0.85;
    // a thin bright border
    vec2 e = min(p, 1.0 - p) * vSize / vSize.y;
    float b = step(min(e.x, e.y), 0.08);
    col = mix(col, vec3(0.8), b * 0.6);
  } else if (kind < 2.5) {
    // the diamond: a thin bright frame and a faint inner glow (the critical glyph sits inside)
    float d = abs(vUv.x) + abs(vUv.y);
    float px = fwidth(d) * 1.5;
    float frame = aa(abs(d - 0.84) - 0.06, px);
    float inner = aa(d - 0.78, px) * 0.55;
    a = max(frame, inner);
    col = mix(vec3(0.015, 0.012, 0.01), vColor, frame / max(a, 1e-4));
  } else if (kind < 3.5) {
    // the enemy HP bar (W-21b): a thin bronze frame with diamond end caps, a dark plate, the lagging pale "lost" part
    // (y = HP, w = the band), the fill with a soft vertical light; measured in bar heights (q.y −1 … 1)
    vec2 q = vUv * vec2(vSize.x / vSize.y, 1.0);
    float A = vSize.x / vSize.y;
    float L = A - 1.25;                       // half length of the bar body (the caps sit outside)
    float hb = 0.42;                          // half height of the bar body
    float px = fwidth(q.y) * 1.2;
    float body = max(abs(q.x) - L, abs(q.y) - hb);
    float frameIn = aa(abs(body) - 0.09, px);              // the bronze line on the body's edge
    float halo = aa(body - 0.26, px * 2.0);                // a dark rim for contrast
    float capD = abs(abs(q.x) - (L + 0.62)) + abs(q.y);    // the end diamonds
    float cap = aa(capD - 0.42, px);
    float capIn = aa(capD - 0.2, px);
    float inside = aa(body, px);
    float t = (q.x + L) / (2.0 * L);
    float fill = step(t, vParams.y);
    float ghost = step(t, vParams.w) * (1.0 - fill);
    float yl = q.y / hb;                                    // −1 … 1 across the body
    vec3 plate = vec3(0.012, 0.011, 0.012);
    vec3 fillC = vColor * (0.32 + 0.3 * smoothstep(-1.0, 0.7, yl)) + vec3(0.16, 0.05, 0.03) * smoothstep(0.4, 0.95, yl);
    vec3 ghostC = vec3(1.25, 1.02, 0.72) * (0.75 + 0.25 * smoothstep(-1.0, 1.0, yl));
    col = plate;
    col = mix(col, ghostC, ghost * 0.8);
    col = mix(col, fillC, fill);
    col *= inside;
    vec3 bronze = vec3(0.62, 0.5, 0.3);
    col = mix(col, bronze, frameIn);
    col = mix(col, bronze * 0.55, cap);
    col = mix(col, vec3(1.0, 0.86, 0.55), capIn);
    a = max(max(halo * 0.75, inside * 0.92), max(frameIn, cap));
  } else if (kind < 4.5) {
    // an SDF glyph from the atlas: a soft dark outline under the fill, crisp at any size
    vec2 p = vUv * 0.5 + 0.5;
    float d = texture2D(uAtlas, vec2((vParams.y + p.x) / uCells, p.y)).r;
    float w = max(fwidth(d) * 0.75, 0.01);
    float fill = smoothstep(0.5 - w, 0.5 + w, d);
    float outline = smoothstep(0.24 - w, 0.24 + w, d) * 0.85;
    a = max(fill, outline);
    col = mix(vec3(0.0), vColor, fill / max(a, 1e-4));
  } else {
    // the warning chevron (pointing down at the enemy)
    vec2 p = vUv;
    float d = max(abs(p.x) * 0.9 + p.y * 0.55 - 0.45, -p.y - 0.55);
    float px = fwidth(d) * 1.5;
    float body = aa(d, px);
    float halo = aa(d - 0.18, px * 3.0) * 0.5;
    a = max(body, halo);
    col = mix(vec3(0.0), vColor, body / max(a, 1e-4));
  }
  a *= alpha;
  if (a <= 0.003) discard;
  gl_FragColor = vec4(col, a);
}
`;
