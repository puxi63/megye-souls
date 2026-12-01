// The stylized look of the FX (W-35, TERV-2 14.1 W-35: "tűz/parázs/köd-lap/varázslat lapos formában"). Three-free:
// the FX modules are imported by node QA without three, so they cannot import src/render/style.js; that module writes
// the page's style to globalThis.__soulsStyle when it loads (and on setStyle, before the install), and the FX read it
// here when they build their materials (once, before the warm-up — the program text decides, no runtime switch).
//
//   import { fxStylized, FX_FLAT } from './fxstyle.js';
//   const frag = fxStylized() ? stylizeParticleFrag(PARTICLE_FRAG) : PARTICLE_FRAG;
//
// The flat look: an effect's soft alpha is posterized into flat steps with a thin anti-aliased edge (a cel-shaded
// shape instead of a gaussian blob) — the same rule for sparks, embers, motes, rings, the blade trail, the mist sheets
// and the flames, so every effect speaks one visual language next to the toon-lit world. The colours, sizes, timings
// and counts of the effects are not touched (the gameplay reads of the invocations and the hit feel stay).

/** True when the page runs the stylized style. */
export function fxStylized() {
  return globalThis.__soulsStyle === 'stylized';
}

/**
 * GLSL: `fxFlat( a )` → the alpha posterized into flat quarter steps (0, ¼, ½, ¾, 1, … — above 1 the HDR flares keep
 * their level) with an edge of about one pixel (fwidth). Mean-preserving: a soft dust puff keeps its average cover, it
 * only becomes a stack of flat discs. Needs the derivatives (fragment shaders, WebGL 2).
 */
export const FX_FLAT = /* glsl */ `
float fxFlat( float a ) {
  float q = a * 4.0;
  float w = clamp( fwidth( q ) * 0.75, 1e-3, 0.5 );
  return ( floor( q ) + smoothstep( 0.5 - w, 0.5 + w, fract( q ) ) ) * 0.25;
}
`;

/** The particle pool's fragment shader (src/render/shaders/fx.glsl.js PARTICLE_FRAG) with the flat tones. */
export function stylizeParticleFrag(src) {
  const anchor = '  if ( a < 0.004 ) discard;';
  if (!src.includes(anchor) || !src.includes('void main() {')) throw new Error('fxstyle: the particle shader changed (no discard anchor)');
  return src
    .replace('void main() {', `${FX_FLAT}\nvoid main() {`)
    .replace(anchor, `  a = fxFlat( a );\n${anchor}`);
}

/** The blade trail's fragment shader (fx.glsl.js TRAIL_FRAG): the ribbon in flat tones. */
export function stylizeTrailFrag(src) {
  const anchor = '  if ( a < 0.003 ) discard;';
  if (!src.includes(anchor) || !src.includes('void main() {')) throw new Error('fxstyle: the trail shader changed (no discard anchor)');
  return src.replace('void main() {', `${FX_FLAT}\nvoid main() {`).replace(anchor, `  a = fxFlat( a );\n${anchor}`);
}
