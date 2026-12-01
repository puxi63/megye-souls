// The render chain (TERV 7.1–7.3, D-26, JK-26…28; W-09). Replaces W-01's BasicPipeline via core.setPipeline():
//
//   scene ──► HDR target (fixed size, MSAA 2×/4×, R11F_G11F_B10F or RGBA16F, depth renderbuffer)
//             drawn into a viewport/scissor sub-rectangle (dynamic resolution, dynres.js); the shadow map
//             (shadows.js) is drawn first inside the scene pass
//        ──► resolve: one blitFramebuffer of only that sub-rectangle into a sampled texture
//        ──► bloom: dual filter, half resolution, 5 levels (3 on "low"), prefilter threshold 1.0
//        ──► ONE composite pass to the canvas (shaders/composite.glsl.js): upscale, FXAA ("low") or CAS-like
//             sharpening (scale < 1), bloom, exposure, then one 32³ display LUT holding AgX + sRGB + the zone grade
//             (two blended during a transition; lut.js), vignette, damage vignette, grain, dither
//
// Quality tiers (quality.js, src/data/quality.js) only change uniforms, pass counts and target sizes — never a
// program. GPU time per pass via EXT_disjoint_timer_query_webgl2 (GpuTimer below; `pipeline.timer`).
//
// The MSAA framebuffer is managed here with raw WebGL2 calls (three's own multisampled target always resolves the
// whole target; this one resolves only the dynamic-resolution rectangle) and handed to three with
// setRenderTargetFramebuffer(); every framebuffer binding goes through three's state cache.
//
// API for later items (ctx.core.pipeline is this object once the SYSTEM below ran):
//   pipeline.quality            createQuality(): id, tier, pick(table), set(id), onChange(fn)
//   pipeline.shadows            attach(light), setDirection(v), stats
//   pipeline.lut                preload(names), set(name, seconds)
//   pipeline.dynres             scale, stats, setMode('auto'|'timer'|'notimer'|'off'), force(s)
//   pipeline.timer              mode ('off'|'frame'|'pass'), avg (ms per pass, last 60 frames), last
//   pipeline.params             exposure, bloomStrength, bloomThreshold, bloomKnee, vignette, grain, dither,
//                               sharpen, damage (0..1), damageColor — plain values, read every frame
//   pipeline.addOverlay(scene, camera?)   drawn into the HDR target after the scene, before the resolve (the
//                               world-space UI of W-08a/W-21: "before the composite", TERV 7.1)
//   pipeline.target             the HDR draw target (three render target wrapper; core.preupload uses it)
//   pipeline.registerOverlayPass({ id, order, render(renderer, scene, camera) })   W-30 hook (for W-29's x-ray):
//                               a callback drawn into the HDR target after the scene and the addOverlay scenes,
//                               before the resolve, in `order` (ascending); autoClear is off, the depth buffer is the
//                               scene's. Returns an unregister function. pipeline.overlayPasses lists them (QA).
//   pipeline.style              W-30 (style.js): the page's look ('current' | 'stylized'); the stylized one gets its
//                               palette / rim / outline uniforms each frame here (styleFrame) and its own LUT folder
import * as THREE from 'three';
import { STEP_ORDER } from '../core/loop.js';
import { createDynRes } from './dynres.js';
import { createLuts } from './lut.js';
import { createQuality } from './quality.js';
import { createShadows } from './shadows.js';
import { currentStyle, styleFrame, stylePipelineParams, STYLE_SETTINGS, DEFAULT_STYLE } from './style.js';
import { BLOOM_DOWN_FRAG, BLOOM_UP_FRAG, COMPOSITE_FRAG, COMPOSITE_VERT, FULLSCREEN_VERT } from './shaders/composite.glsl.js';

/** The HDR colour formats, in order of preference (TERV 7.1: R11F_G11F_B10F [measured], fallback RGBA16F). */
const FORMATS = {
  r11: { name: 'R11F_G11F_B10F', gl: 'R11F_G11F_B10F', format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, bytes: 4 },
  rgba16: { name: 'RGBA16F', gl: 'RGBA16F', format: THREE.RGBAFormat, type: THREE.HalfFloatType, bytes: 8 },
};

/**
 * Probes which HDR colour formats are renderable with MSAA on this GPU/driver (the [mérendő] of TERV 7.1): the sample
 * counts the driver reports, an MSAA colour + depth framebuffer per count, a sampled texture of the same format and a
 * resolve blit between them. Raw GL; restores the framebuffer and renderbuffer bindings it touches.
 */
export function probeHdrFormats(gl) {
  const report = { colorBufferFloat: !!gl.getExtension('EXT_color_buffer_float'), floatBlend: !!gl.getExtension('EXT_float_blend'), maxSamples: gl.getParameter(gl.MAX_SAMPLES), formats: {} };
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  const prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const prevRb = gl.getParameter(gl.RENDERBUFFER_BINDING);
  const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
  for (const [key, f] of Object.entries(FORMATS)) {
    const internal = gl[f.gl];
    const r = { samples: [], complete: {}, texture: false, blit: {} };
    try {
      r.samples = Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, internal, gl.SAMPLES) || []);
    } catch {
      r.samples = [];
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, 16, 16);
    const texFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, texFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    r.texture = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    for (const n of [2, 4]) {
      const fb = gl.createFramebuffer();
      const crb = gl.createRenderbuffer();
      const drb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, crb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, internal, 16, 16);
      const err = gl.getError();
      gl.bindRenderbuffer(gl.RENDERBUFFER, drb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, 16, 16);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, crb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, drb);
      r.complete[n] = err === gl.NO_ERROR && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (r.complete[n] && r.texture) {
        gl.clearColor(2.0, 0.5, 0.25, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, texFb);
        gl.blitFramebuffer(0, 0, 16, 16, 0, 0, 16, 16, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        r.blit[n] = gl.getError() === gl.NO_ERROR;
      } else r.blit[n] = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      gl.deleteRenderbuffer(crb);
      gl.deleteRenderbuffer(drb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(texFb);
    gl.deleteTexture(tex);
    report.formats[key] = r;
  }
  gl.clearColor(0, 0, 0, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
  gl.bindRenderbuffer(gl.RENDERBUFFER, prevRb);
  gl.bindTexture(gl.TEXTURE_2D, prevTex);
  return report;
}

/** Picks the HDR format: the preferred one when it works with the needed sample counts (2 and 4), else RGBA16F. */
export function pickHdrFormat(report, want = 'auto') {
  const ok = (k) => {
    const r = report.formats[k];
    return r && r.texture && r.complete[2] && r.complete[4] && r.blit[2] && r.blit[4];
  };
  if (want === 'rgba16') return 'rgba16';
  if (want === 'r11') return ok('r11') ? 'r11' : 'rgba16';
  return ok('r11') ? 'r11' : 'rgba16';
}

/**
 * GPU time per pass with EXT_disjoint_timer_query_webgl2. The segments of a frame are sequential (not nested):
 * begin(name) ends the running one. Results arrive a few frames later; poll() collects them.
 * mode 'frame': one query around the whole frame (the dynamic-resolution input, little overhead);
 * mode 'pass': one query per segment (shadow, scene, resolve, bloom, composite; QA and the debug line).
 */
export class GpuTimer {
  constructor(gl, mode = 'frame') {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.mode = this.ext ? mode : 'off';
    this.free = [];
    this.pending = [];
    this.cur = null;
    this.active = null;
    this.window = 60;
    this.hist = [];
    /** ms per pass of the last completed frame ({ total, shadow, scene, … }), or null. */
    this.last = null;
    /** mean ms per pass over the last `window` completed frames. */
    this.avg = {};
    this.dropped = 0;
    /** One segment per bloom pass ('bloom.d0' …) instead of one 'bloom' (QA). */
    this.detail = false;
  }

  get available() {
    return !!this.ext;
  }

  startFrame() {
    if (this.mode === 'off') return;
    if (this.pending.length > 6) {
      // results are not coming back (a stalled or lost context): stop issuing until they do
      this.cur = null;
      this.dropped++;
      return;
    }
    this.cur = { seg: [] };
  }

  begin(name) {
    if (!this.cur) return;
    if (this.mode === 'frame' && name !== 'frame') return;
    const gl = this.gl;
    if (this.active) gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    const q = this.free.pop() || gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
    this.cur.seg.push(name, q);
  }

  endFrame() {
    if (!this.cur) return;
    if (this.active) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.active = null;
    if (this.cur.seg.length) this.pending.push(this.cur);
    this.cur = null;
  }

  /** Collects finished frames; returns the newest frame's total GPU ms, or null when none finished. */
  poll() {
    if (!this.ext || !this.pending.length) return null;
    const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    let newest = null;
    while (this.pending.length) {
      const f = this.pending[0];
      const lastQ = f.seg[f.seg.length - 1];
      if (!disjoint && !gl.getQueryParameter(lastQ, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      const res = { total: 0 };
      for (let i = 0; i < f.seg.length; i += 2) {
        const q = f.seg[i + 1];
        if (!disjoint) {
          const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
          res[f.seg[i]] = (res[f.seg[i]] || 0) + ms;
          res.total += ms;
        }
        this.free.push(q);
      }
      if (disjoint) continue;
      this.last = res;
      newest = res.total;
      this.hist.push(res);
      if (this.hist.length > this.window) this.hist.shift();
    }
    if (newest !== null) {
      const sum = {};
      for (const h of this.hist) for (const k in h) sum[k] = (sum[k] || 0) + h[k];
      for (const k in sum) sum[k] = +(sum[k] / this.hist.length).toFixed(3);
      this.avg = sum;
    }
    return newest;
  }

  reset() {
    this.hist.length = 0;
    this.avg = {};
    this.last = null;
  }

  dispose() {
    for (const f of this.pending) for (let i = 1; i < f.seg.length; i += 2) this.gl.deleteQuery(f.seg[i]);
    for (const q of this.free) this.gl.deleteQuery(q);
    this.pending.length = 0;
    this.free.length = 0;
  }
}

function rawMaterial(frag, uniforms, extra = {}, vert = FULLSCREEN_VERT) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra,
  });
}

const DEFAULT_PARAMS = Object.freeze({
  exposure: 1.0,
  bloomStrength: 0.8, // total, spread over the levels
  bloomThreshold: 1.0,
  bloomKnee: 0.5,
  vignette: 0.22,
  grain: 0.03,
  dither: 1 / 255,
  sharpen: 0.3, // CAS strength while the image is upscaled (dynamic scale < 1 or a canvas larger than the target)
  damage: 0,
  damageColor: 0x5a0606,
});

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} [o]
 * @param {object} [o.settings]   game settings (core.quality)
 * @param {string} [o.tier]       start tier (wins over the settings; ?quality= on QA pages)
 * @param {'auto'|'r11'|'rgba16'} [o.format]
 * @param {'off'|'frame'|'pass'} [o.timing]
 * @param {'auto'|'timer'|'notimer'|'off'} [o.dynres]
 * @param {number} [o.msaa]       overrides the tier's MSAA sample count (QA, software renderers)
 * @param {boolean} [o.fxaa]      overrides the tier's FXAA switch
 */
export function createPipeline(renderer, o = {}) {
  const gl = renderer.getContext();
  const state = renderer.state;
  const quality = createQuality({ settings: o.settings || null, tier: o.tier || null });
  const formatReport = probeHdrFormats(gl);
  const fmtKey = pickHdrFormat(formatReport, o.format || 'auto');
  const fmt = FORMATS[fmtKey];
  const shadows = createShadows(renderer);
  const lut = createLuts({ renderer });
  const timer = new GpuTimer(gl, o.timing || 'frame');
  const params = stylePipelineParams({ ...DEFAULT_PARAMS });
  const damageColor = new THREE.Color(params.damageColor);
  let tier = quality.tier;
  let samples = o.msaa ?? tier.msaa;
  const dynres = createDynRes({ mode: o.dynres || 'auto', min: tier.minScale, max: 1 });

  // --- targets ---
  const canvas = { w: 1, h: 1 };
  const internal = { w: 1, h: 1 };
  const vp = { w: 1, h: 1 };
  // the sampled scene texture (resolve destination); three-managed, no depth
  let sceneRT = null;
  // the draw target wrapper (its framebuffer is ours)
  const drawRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
  drawRT.texture.name = 'hdr-draw (external framebuffer)';
  let raw = null; // { fbo, color, depth, resolveFbo }
  const bloom = []; // WebGLRenderTargets, half resolution down
  const MAX_MIPS = 5;

  function makeRT(w, h) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      format: fmt.format, type: fmt.type, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  }

  function freeRaw() {
    if (!raw) return;
    state.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(raw.fbo);
    if (raw.color) gl.deleteRenderbuffer(raw.color);
    gl.deleteRenderbuffer(raw.depth);
    raw = null;
  }

  function buildTargets() {
    freeRaw();
    sceneRT?.dispose();
    for (const b of bloom) b.dispose();
    bloom.length = 0;
    const W = internal.w;
    const H = internal.h;
    sceneRT = makeRT(W, H);
    sceneRT.texture.name = 'hdr-scene';
    renderer.initRenderTarget(sceneRT);
    const resolveFbo = renderer.properties.get(sceneRT).__webglFramebuffer;
    const sceneTex = renderer.properties.get(sceneRT.texture).__webglTexture;
    const fbo = gl.createFramebuffer();
    const depth = gl.createRenderbuffer();
    let color = null;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    state.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (samples > 0) {
      color = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl[fmt.gl], W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    } else {
      // no MSAA ("low"): draw straight into the sampled texture, no resolve
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    }
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    state.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`pipeline: HDR framebuffer incomplete (0x${status.toString(16)}, ${fmt.name}, ${samples}×)`);
    raw = { fbo, color, depth, resolveFbo };
    drawRT.setSize(W, H);
    renderer.setRenderTargetFramebuffer(drawRT, fbo);
    let bw = W;
    let bh = H;
    for (let i = 0; i < MAX_MIPS; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      const b = makeRT(bw, bh);
      b.texture.name = `bloom-${i}`;
      renderer.initRenderTarget(b);
      bloom.push(b);
    }
    applyScale();
  }

  function sizeInternal() {
    const H = Math.min(tier.height, canvas.h);
    const W = Math.max(1, Math.min(canvas.w, Math.round((H * canvas.w) / canvas.h)));
    if (W === internal.w && H === internal.h && raw) return false;
    internal.w = W;
    internal.h = H;
    buildTargets();
    return true;
  }

  let appliedScale = 1;
  function applyScale() {
    const s = dynres.scale;
    appliedScale = s;
    vp.w = Math.max(1, Math.round(internal.w * s));
    vp.h = Math.max(1, Math.round(internal.h * s));
    drawRT.viewport.set(0, 0, vp.w, vp.h);
    drawRT.scissor.set(0, 0, vp.w, vp.h);
    drawRT.scissorTest = true;
  }

  // --- full-screen passes ---
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(triGeo);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const srcUniforms = () => ({ uSrc: { value: null }, uSrcScale: { value: new THREE.Vector2(1, 1) }, uSrcMax: { value: new THREE.Vector2(1, 1) }, uSrcTexel: { value: new THREE.Vector2(1, 1) } });
  const downMats = [];
  const upMats = [];
  for (let i = 0; i < MAX_MIPS; i++) {
    downMats.push(rawMaterial(BLOOM_DOWN_FRAG, { ...srcUniforms(), uPrefilter: { value: i === 0 ? 1 : 0 }, uTapOffset: { value: i === 0 ? 0.5 : 1 }, uExposure: { value: 1 }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } }));
    upMats.push(rawMaterial(BLOOM_UP_FRAG, { ...srcUniforms(), uWeight: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  }
  const cu = {
    uScene: { value: null }, uSceneScale: { value: new THREE.Vector2(1, 1) }, uSceneMax: { value: new THREE.Vector2(1, 1) }, uSceneTexel: { value: new THREE.Vector2(1, 1) },
    uBloom: { value: null }, uBloomScale: { value: new THREE.Vector2(1, 1) }, uBloomMax: { value: new THREE.Vector2(1, 1) }, uBloomTexel: { value: new THREE.Vector2(1, 1) }, uBloomStrength: { value: 0 },
    uLutA: lut.uniforms.uLutA, uLutB: lut.uniforms.uLutB, uLutMix: lut.uniforms.uLutMix,
    uExposure: { value: 1 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uSharpen: { value: 0 }, uFxaa: { value: 0 },
    uDamage: { value: 0 }, uDamageColor: { value: new THREE.Vector3() }, uDither: { value: 1 / 255 }, uNoiseOffset: { value: new THREE.Vector2() }, uVigScale: { value: new THREE.Vector2(1, 1) },
  };
  const compositeMat = rawMaterial(COMPOSITE_FRAG, cu, {}, COMPOSITE_VERT);
  const allMats = [...downMats, ...upMats, compositeMat];

  /** Points a pass's source uniforms at a target's valid sub-rectangle (vw × vh of its w × h). */
  function setSrc(u, tex, w, h, vw, vh) {
    u.uSrc.value = tex;
    u.uSrcScale.value.set(vw / w, vh / h);
    u.uSrcMax.value.set((vw - 0.5) / w, (vh - 0.5) / h);
    u.uSrcTexel.value.set(1 / w, 1 / h);
  }

  function drawQuad(mat, target, vw, vh) {
    quad.material = mat;
    if (target) {
      target.viewport.set(0, 0, vw, vh);
      target.scissorTest = false;
    }
    renderer.setRenderTarget(target);
    if (!target) {
      renderer.setViewport(0, 0, canvas.w, canvas.h);
      renderer.setScissorTest(false);
    }
    renderer.render(quadScene, quadCam);
  }

  function resolve() {
    if (samples === 0) return;
    state.setScissorTest(false); // a scissor box would clip the blit
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, raw.fbo);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, raw.resolveFbo);
    gl.blitFramebuffer(0, 0, vp.w, vp.h, 0, 0, vp.w, vp.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // nothing of the multisampled buffers is needed after the resolve (each frame clears them)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  let nMips = tier.bloomMips;
  function bloomPasses() {
    const n = nMips;
    const mipVp = [];
    let w = vp.w;
    let h = vp.h;
    for (let i = 0; i < n; i++) {
      w = Math.max(1, Math.ceil(w / 2));
      h = Math.max(1, Math.ceil(h / 2));
      mipVp.push([Math.min(w, bloom[i].width), Math.min(h, bloom[i].height)]);
    }
    for (let i = 0; i < n; i++) {
      const u = downMats[i].uniforms;
      if (i === 0) {
        setSrc(u, sceneRT.texture, internal.w, internal.h, vp.w, vp.h);
        u.uExposure.value = params.exposure;
        u.uThreshold.value = params.bloomThreshold;
        u.uKnee.value = params.bloomKnee;
      } else setSrc(u, bloom[i - 1].texture, bloom[i - 1].width, bloom[i - 1].height, mipVp[i - 1][0], mipVp[i - 1][1]);
      if (timer.detail) timer.begin(`bloom.d${i}`);
      drawQuad(downMats[i], bloom[i], mipVp[i][0], mipVp[i][1]);
    }
    for (let i = n - 1; i >= 1; i--) {
      setSrc(upMats[i].uniforms, bloom[i].texture, bloom[i].width, bloom[i].height, mipVp[i][0], mipVp[i][1]);
      if (timer.detail) timer.begin(`bloom.u${i}`);
      drawQuad(upMats[i], bloom[i - 1], mipVp[i - 1][0], mipVp[i - 1][1]);
    }
    return mipVp[0];
  }

  // measurement hooks (qa/perf experiments only): another composite material / target
  const exp = { compositeMat: null, compositeTarget: null };
  let frame = 0;
  function composite(mip0) {
    cu.uScene.value = sceneRT.texture;
    cu.uSceneScale.value.set(vp.w / internal.w, vp.h / internal.h);
    cu.uSceneMax.value.set((vp.w - 0.5) / internal.w, (vp.h - 0.5) / internal.h);
    cu.uSceneTexel.value.set(1 / internal.w, 1 / internal.h);
    const b = bloom[0];
    cu.uBloom.value = b.texture;
    cu.uBloomScale.value.set(mip0[0] / b.width, mip0[1] / b.height);
    cu.uBloomMax.value.set((mip0[0] - 0.5) / b.width, (mip0[1] - 0.5) / b.height);
    cu.uBloomTexel.value.set(1 / b.width, 1 / b.height);
    cu.uBloomStrength.value = params.bloomStrength / nMips;
    cu.uExposure.value = params.exposure;
    cu.uVignette.value = params.vignette;
    cu.uGrain.value = params.grain;
    cu.uDither.value = params.dither;
    cu.uFxaa.value = samples === 0 && (o.fxaa ?? tier.fxaa) ? 1 : 0;
    // sharpen only while the picture is upscaled (TERV 7.1: "csak skála < 1")
    cu.uSharpen.value = vp.w < canvas.w * 0.99 ? params.sharpen : 0;
    cu.uDamage.value = params.damage;
    damageColor.set(params.damageColor);
    cu.uDamageColor.value.set(damageColor.r, damageColor.g, damageColor.b);
    // a new noise pattern every frame (golden-ratio steps; whole pixels keep the pattern's structure)
    cu.uNoiseOffset.value.set((frame * 61) % 1021, (frame * 113) % 1019);
    // vignette vector: dot(v, v) = 1 in the corners, aspect-correct
    const asp = canvas.w / canvas.h;
    const norm = 1 / Math.hypot(asp * 0.5, 0.5);
    cu.uVigScale.value.set(asp * norm, norm);
    drawQuad(exp.compositeMat || compositeMat, exp.compositeTarget, canvas.w, canvas.h);
  }

  function applyTier() {
    tier = quality.tier;
    nMips = tier.bloomMips;
    shadows.setTier(tier.shadow);
    dynres.setLimits(tier.minScale, 1);
    const nextSamples = o.msaa ?? tier.msaa;
    const samplesChanged = nextSamples !== samples;
    samples = nextSamples;
    // a new internal size rebuilds every target; a new sample count alone only the HDR ones (both: no program change)
    if (!sizeInternal() && samplesChanged) buildTargets();
    applyScale();
  }
  shadows.setTier(tier.shadow);
  quality.onChange(applyTier);

  // The shadow map is drawn inside renderer.render(scene): wrap it to time it as its own segment and count its draws.
  const shadowRender = renderer.shadowMap.render;
  renderer.shadowMap.render = function timedShadowRender(lights, scene, camera) {
    if (!(renderer.shadowMap.enabled && (renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate)) || !lights.length) return shadowRender.call(this, lights, scene, camera);
    const c0 = renderer.info.render.calls;
    timer.begin('shadow');
    shadowRender.call(this, lights, scene, camera);
    timer.begin('scene');
    shadows.stats.draws = renderer.info.render.calls - c0;
    return undefined;
  };

  // LUTs loaded since the last frame: one composite pixel with each (into the smallest bloom level, overwritten by
  // the next frame), so the driver's first-use work happens at load time, not at the zone change
  const lutTouch = [];
  lut.onLoaded = (tex) => lutTouch.push(tex);
  function touchLuts() {
    const b0 = cu.uLutB.value;
    const m0 = cu.uLutMix.value;
    const last = bloom[bloom.length - 1];
    while (lutTouch.length) {
      cu.uLutB.value = lutTouch.pop();
      cu.uLutMix.value = 0.001;
      drawQuad(compositeMat, last, 1, 1);
    }
    cu.uLutB.value = b0;
    cu.uLutMix.value = m0;
  }

  const overlays = [];
  const overlayPasses = [];
  let lastScene = null;
  let lastT = 0;

  const pipeline = {
    kind: 'w09',
    quality,
    shadows,
    lut,
    dynres,
    timer,
    params,
    formatReport,
    get format() {
      return fmt.name;
    },
    get samples() {
      return samples;
    },
    get target() {
      return drawRT;
    },
    get internalSize() {
      return { ...internal };
    },
    get viewport() {
      return { ...vp };
    },
    /** Main-thread ms of the last scene pass and its draw calls including the shadow map (bench harness). */
    sceneMs: 0,
    sceneCalls: 0,
    /** Main-thread ms of the post passes (resolve, bloom, composite submission). */
    postMs: 0,
    materials: allMats,
    exp,
    style: currentStyle(),
    overlayPasses,
    registerOverlayPass(pass) {
      if (!pass || typeof pass.render !== 'function') throw new Error('pipeline: an overlay pass needs render(renderer, scene, camera)');
      const p = { id: pass.id || `pass${overlayPasses.length}`, order: pass.order ?? 0, render: pass.render };
      overlayPasses.push(p);
      overlayPasses.sort((a, b) => a.order - b.order);
      return () => {
        const i = overlayPasses.indexOf(p);
        if (i >= 0) overlayPasses.splice(i, 1);
      };
    },
    addOverlay(scene, camera = null) {
      overlays.push({ scene, camera });
      return () => overlays.splice(overlays.findIndex((x) => x.scene === scene), 1);
    },
    setSize(w, h) {
      canvas.w = Math.max(1, w);
      canvas.h = Math.max(1, h);
      sizeInternal();
    },
    render(r, scene, camera) {
      const t0 = performance.now();
      const dt = lastT ? t0 - lastT : 0;
      lastT = t0;
      frame++;
      const gpuMs = timer.poll();
      // (also a scale forced from outside: QA, the first-start probe)
      if (dynres.frame({ dtMs: dt, gpuMs, tMs: t0 }) || dynres.scale !== appliedScale) applyScale();
      lut.update(Math.min(dt, 100) / 1000);
      if (scene !== lastScene) {
        lastScene = scene;
        shadows.autoAttach(scene);
      }
      shadows.update(camera);
      shadows.stats.draws = 0;
      styleFrame(r, scene, lut);

      timer.startFrame();
      timer.begin(timer.mode === 'frame' ? 'frame' : 'scene');
      const autoClear = r.autoClear;
      r.setRenderTarget(drawRT);
      r.render(scene, camera);
      if (overlays.length || overlayPasses.length) {
        r.autoClear = false;
        for (const ov of overlays) r.render(ov.scene, ov.camera || camera);
        for (const op of overlayPasses) {
          r.setRenderTarget(drawRT);
          op.render(r, scene, camera);
        }
        r.autoClear = autoClear;
      }
      const t1 = performance.now();
      this.sceneMs = t1 - t0;
      this.sceneCalls = r.info.render.calls;

      timer.begin('resolve');
      resolve();
      r.autoClear = false;
      const shadowUpdate = r.shadowMap.needsUpdate;
      r.shadowMap.needsUpdate = false;
      timer.begin('bloom');
      const mip0 = bloomPasses();
      timer.begin('composite');
      composite(mip0);
      timer.endFrame();
      if (lutTouch.length) touchLuts();
      r.shadowMap.needsUpdate = shadowUpdate;
      r.autoClear = autoClear;
      this.postMs = performance.now() - t1;
    },
    /** One line for the debug HUD. */
    debugText() {
      const a = timer.avg;
      const g = a.total != null ? ` gpu ${a.total.toFixed(1)}` : '';
      const p = a.scene != null ? ` (sh ${(a.shadow || 0).toFixed(2)} sc ${a.scene.toFixed(2)} rs ${(a.resolve || 0).toFixed(2)} bl ${(a.bloom || 0).toFixed(2)} co ${(a.composite || 0).toFixed(2)})` : '';
      return `${quality.id} ${internal.w}×${internal.h} ×${dynres.scale.toFixed(2)} ${fmt.name} ${samples ? `MSAA ${samples}×` : cu.uFxaa.value ? 'FXAA' : 'no AA'}${g}${p}`;
    },
    dispose() {
      renderer.shadowMap.render = shadowRender;
      freeRaw();
      sceneRT?.dispose();
      for (const b of bloom) b.dispose();
      drawRT.dispose();
      for (const m of allMats) m.dispose();
      triGeo.dispose();
      timer.dispose();
    },
  };
  return pipeline;
}

/** WebGL renderer strings of software rasterizers. */
export const SOFTWARE_RENDERER = /SwiftShader|llvmpipe|Software Rasterizer|Microsoft Basic Render/i;

/**
 * Installs the pipeline in the game (registered by tools/gen-registry.mjs; until then ?extra=render/pipeline.js).
 * URL switches for QA: ?quality=low|medium|high, ?hdr=auto|r11|rgba16, ?gputime=off|frame|pass,
 * ?dynres=auto|timer|notimer|off, ?msaa=<n>.
 */
export const SYSTEM = {
  id: 'render-pipeline',
  order: STEP_ORDER.world + 900,
  modes: ['game', 'sandbox', 'bench'],
  create(ctx) {
    const P = ctx.params;
    const pick = (k, allowed) => (allowed.includes(P.get(k)) ? P.get(k) : undefined);
    // A software rasterizer (SwiftShader in the headless smoke, a browser without GPU acceleration) gets the cheapest
    // chain: "low" without MSAA and FXAA (the full chain ran the smoke's bench page at 8–10 fps on SwiftShader).
    const software = SOFTWARE_RENDERER.test(ctx.core.rendererString || '');
    const tier = pick('quality', ['low', 'medium', 'high']) ?? (software ? 'low' : undefined);
    const pipeline = createPipeline(ctx.renderer, {
      settings: ctx.settings,
      tier,
      format: pick('hdr', ['auto', 'r11', 'rgba16']),
      timing: pick('gputime', ['off', 'frame', 'pass']),
      dynres: pick('dynres', ['auto', 'timer', 'notimer', 'off']),
      msaa: P.has('msaa') ? Math.max(0, Math.min(8, +P.get('msaa') | 0)) : software ? 0 : undefined,
      fxaa: software ? false : undefined,
    });
    ctx.core.setPipeline(pipeline);
    // W-30: the stored look (read before the boot by style.js; a change applies at the next load)
    // W-37: `chosen` (additive) marks a look the player picked (the „Látvány” row); without it the area decides
    ctx.settings?.define?.(STYLE_SETTINGS.section, { [STYLE_SETTINGS.key]: DEFAULT_STYLE, chosen: false });
    ctx.debug?.add('render', () => pipeline.debugText());
    return {
      dispose() {
        pipeline.dispose();
      },
    };
  },
};

