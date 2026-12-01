// copied from kozepfold-asas/game/src/game.js (setOpaqueSort, warmPrograms, preuploadScene) on 2026-11-12, adapted:
// canvas without MSAA/depth/stencil/alpha (D-26, JK-27), compileAsync warm-up, a replaceable render pipeline.
//
// The WebGL renderer and the frame's render path.
// - The canvas is only the final output: `antialias: false, depth: false, stencil: false, alpha: false` (the MSAA and
//   the depth buffer live on the HDR render target of the pipeline; the old game's `antialias: true` would add a second
//   MSAA). Pixel ratio 1.
// - A pipeline object draws a frame: `{ render(renderer, scene, camera), setSize(w, h), dispose() }`. W-01 ships the
//   minimal BasicPipeline (scene → half-float target with depth → tone mapping + sRGB to the canvas); W-09
//   (src/render/pipeline.js) replaces it with setPipeline(): MSAA, bloom, LUT, dynamic resolution.
import * as THREE from 'three';
import { afterWarm, installStyle, prepareScene } from './style.js';

/** The canvas context flags (TERV 7.1, D-26). QA reads them back from gl.getContextAttributes(). */
export const CANVAS_FLAGS = Object.freeze({ antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' });

/**
 * Opaque objects front to back (three sorts by material first): near surfaces fill the depth buffer first, so hidden
 * fragments behind them skip the expensive shading. A measured gain in the old game (NOTES-1f-perf).
 */
export function frontToBack(a, b) {
  return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.material.id - b.material.id || a.materialVariant - b.materialVariant || a.id - b.id;
}

/** The interim pipeline: one half-float colour target with a depth buffer, blitted to the canvas with tone mapping. */
export class BasicPipeline {
  constructor(w, h) {
    this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    this.blitScene = new THREE.Scene();
    this.blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // One triangle covering the screen (cheaper than a quad: no diagonal seam to shade twice).
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.blitMat = new THREE.MeshBasicMaterial({ map: this.target.texture, depthTest: false, depthWrite: false });
    const m = new THREE.Mesh(g, this.blitMat);
    m.frustumCulled = false;
    this.blitScene.add(m);
    /** Main-thread ms of the last scene pass and its draw calls (bench `draws`, debug line). */
    this.sceneMs = 0;
    this.sceneCalls = 0;
  }

  setSize(w, h) {
    this.target.setSize(w, h);
  }

  render(r, scene, camera) {
    const t0 = performance.now();
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    this.sceneMs = performance.now() - t0;
    this.sceneCalls = r.info.render.calls;
    r.setRenderTarget(null);
    r.render(this.blitScene, this.blitCam);
  }

  dispose() {
    this.target.dispose();
    this.blitMat.dispose();
  }
}

/**
 * Creates the renderer on the canvas. Returns the render core used by main.js and every later system.
 * @param {HTMLCanvasElement} canvas
 */
export function createRenderCore(canvas) {
  // W-30: the page's look (style.js) goes into three's shader chunks before anything can compile
  installStyle();
  // The context is made here, not by three: r186 always asks for `alpha: true` on its own context (it emulates an
  // opaque canvas with the clear alpha), while D-26 wants a truly opaque canvas (the compositor need not blend it).
  // three takes the given context's attributes as they are.
  const context = canvas.getContext('webgl2', { ...CANVAS_FLAGS, premultipliedAlpha: true, preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: false });
  if (!context) throw new Error('WebGL2 is not available');
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...CANVAS_FLAGS });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Applied by the built-in materials when drawing to the canvas: the BasicPipeline's blit. W-09 brings AgX + LUT.
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.info.autoReset = false;
  renderer.setOpaqueSort(frontToBack);
  const gl = renderer.getContext();

  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererString = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));

  const size = { w: 1, h: 1 };
  let pipeline = null;

  function resize() {
    const w = Math.max(1, Math.floor(canvas.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.floor(canvas.clientHeight || window.innerHeight));
    if (w === size.w && h === size.h && pipeline) return false;
    size.w = w;
    size.h = h;
    renderer.setSize(w, h, false);
    pipeline?.setSize(w, h);
    return true;
  }
  resize();
  pipeline = new BasicPipeline(size.w, size.h);

  const core = {
    THREE,
    renderer,
    gl,
    canvas,
    size,
    /** The unmasked WebGL renderer string ("ANGLE (Intel, Intel(R) UHD Graphics 630 …)"); TERV 7.3, question #6. */
    rendererString,
    /** The context attributes the browser really gave (QA checks the CANVAS_FLAGS). */
    contextFlags() {
      const a = gl.getContextAttributes();
      return { antialias: a.antialias, depth: a.depth, stencil: a.stencil, alpha: a.alpha, webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext };
    },
    get pipeline() {
      return pipeline;
    },
    /** Replaces the frame's render path (W-09). The previous pipeline is disposed. */
    setPipeline(p) {
      if (pipeline && pipeline !== p) pipeline.dispose?.();
      pipeline = p;
      p.setSize?.(size.w, size.h);
    },
    /** Resizes the canvas and the pipeline to the window; returns true when the size changed. */
    resize,
    /** Draws one frame. Resets renderer.info first, so info.render.calls is this frame's total. */
    render(scene, camera) {
      renderer.info.reset();
      pipeline.render(renderer, scene, camera);
    },
    /**
     * Compiles every program the scene needs, in parallel where KHR_parallel_shader_compile allows (TERV R8: the first
     * compile of a program stalls ~150 ms on ANGLE/D3D11). Extra materials (other quality tiers, skinned shadow
     * variants) can be added to `extra`; they are compiled on a stand-in mesh.
     */
    async warmPrograms(scene, camera, extra = []) {
      const stands = extra.map((m) => {
        const s = new THREE.Mesh(new THREE.BufferGeometry(), m);
        s.frustumCulled = false;
        scene.add(s);
        return s;
      });
      try {
        await renderer.compileAsync(scene, camera);
      } finally {
        for (const s of stands) {
          scene.remove(s);
          s.geometry.dispose();
        }
      }
    },
    /**
     * Hands every geometry and texture in the scene to the GPU once (three uploads on first draw, which stalled a frame
     * by 200–280 ms in the old game): everything is drawn unculled into a 1 × 1 viewport, then put back.
     */
    preupload(scene, camera) {
      const restore = [];
      scene.traverse((o) => {
        restore.push(o, o.visible, o.frustumCulled);
        o.visible = true;
        o.frustumCulled = false;
      });
      // Into the pipeline's own target when it has one (a render target keeps its own viewport), else the canvas.
      const target = pipeline.target || null;
      if (target) {
        const vp = target.viewport.clone();
        target.viewport.set(0, 0, 1, 1);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        target.viewport.copy(vp);
      } else {
        const vp = renderer.getViewport(new THREE.Vector4());
        renderer.setViewport(0, 0, 1, 1);
        renderer.render(scene, camera);
        renderer.setViewport(vp);
      }
      for (let i = 0; i < restore.length; i += 3) {
        restore[i].visible = restore[i + 1];
        restore[i].frustumCulled = restore[i + 2];
      }
    },
    /** Both of the above; called behind the loading screen. */
    async warm(scene, camera, extra = []) {
      // W-30: the stylized style's outlines / grass / outline stand-ins join the scene BEFORE the compile
      const unstage = prepareScene(scene);
      try {
        await core.warmPrograms(scene, camera, extra);
        core.preupload(scene, camera);
      } finally {
        unstage();
      }
      afterWarm(renderer, scene);
    },
  };
  return core;
}
