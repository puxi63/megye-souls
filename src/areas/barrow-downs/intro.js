// W-46: the short intro of the Barrow-downs slice in the new game (TERV-2 2.3: „A Fűztekeres felől, Bombadil házából”
// — two stills; the ranger came after the ferry through Buckland and the Old Forest; the thread of the two travellers
// from Bree-land stays). A new game only (area.js: not on the QA pages unless `&intro=1`, never with `&intro=0`).
//
// Each card is a STILL: the game's own picture under a scripted 3/4 vista (topdown.vista: a fixed view of the house and
// the valley, then of the yard and the downs) with the card's text over its lower third. The hero's control is locked
// (fighter.controlLock) while the cards show.
//
// W-46b (the user, 2026-11-25: in-engine stills, no painted assets): once the vista has settled, the game's frame is
// rendered once more and CAPTURED; a light painterly filter (a 4-sector Kuwahara — flat brush areas, soft edges —, a
// faint ink edge, a warm paper tone and grain) turns it into an illustrated story still, shown in a simple double-rule
// frame on a dark matte. The filter runs ONCE per card in its own small WebGL2 canvas (half the game's resolution; not
// the game renderer: no program there, nothing per frame) and only while the intro shows; without WebGL2 the capture is
// shown unfiltered. The live game shows inside the frame until the still fades in.
//
// Buttons (any device, the hero's own commands — nothing new to bind): interact (Y / E) or jump (A / F) turn a card,
// roll (B / Space) skips the whole intro; a card turns by itself after 14 s. The control returns a few frames after the
// end (a release-fired jump / roll of the closing press never reaches the hero).
//
//   const intro = createIntro(ctx, { rig, text, tut, hero, hud });   // (the HUD hidden while the cards show)   // area.js, after the scene is built
//   intro.step(frame) · intro.next() (QA) · intro.skip() · intro.onEnd(fn) · intro.state { idx, shown, captured, filter } · intro.dispose()

/** The two cards (Hungarian; the dates of TERV-2 2.3: the ranger leaves Bombadil's house on the morning of the 26th). */
export const INTRO_CARDS = Object.freeze([
  Object.freeze({
    id: 'withywindle',
    title: 'A Fűztekeres felől',
    // [értelmezés]: the ranger's road between the ferry and the downs (TERV-2 2.3: the areas of Buckland and the Old
    // Forest come later)
    body: 'Szeptember 25. A komp után Bakföldén és az Öregerdőn át jöttél, a Lovas nyomát a folyón túl hagyva. Estére a Fűztekeres völgyéből Bombadil Toma házának fénye vezetett fel a domboldalra.',
    // from the downs' side, high: the yard and the house, the Withywindle valley beyond it (map metres, degrees
    // clockwise from north)
    vista: Object.freeze({ focus: [70, 46, 2], yaw: 200, pitch: -28, dist: 32 }),
  }),
  Object.freeze({
    id: 'bombadil-house',
    title: 'Bombadil házából',
    // TERV 1.3: the travellers' thread (the message-like signs [értelmezés]: ranger marks on a stone)
    body: 'Szeptember 26., reggel. A kapu melletti kövön kószajeleket találsz: két bríföldi utazó tegnap felment a dombokra, és nem tért vissza. Bombadil Toma dalolva indult a dombok közé. Te a Sírbuckák felé veszed az utad.',
    // the yard and the gate, the downs beyond (north-east)
    vista: Object.freeze({ focus: [104, 70, 1.5], yaw: 45, pitch: -26, dist: 24 }),
  }),
]);

/** Frames a card stays at most (the button turns it earlier). */
export const CARD_FRAMES = 60 * 14;
/** Frames after a card's vista started when its still is captured (the vista blends in over 60 frames). */
export const CAPTURE_FRAMES = 80;
/** Frames the hero stays locked after the end. */
const UNLOCK_FRAMES = 10;

/** The painterly filter's parameters (live: intro.filterParams before a capture; QA). */
export const STILL_FILTER = Object.freeze({
  scale: 0.5, //    the filtered still's resolution × the game canvas (the soft upscale is part of the look)
  radius: 3, //     Kuwahara sector radius (texels at that resolution)
  edge: 0.32, //    ink edge darkening
  sat: 1.06, //     saturation
  warm: [1.035, 1.0, 0.93], // paper tone (× rgb)
  grain: 0.03, //   paper grain amplitude
  vignette: 0.32,
});

const CSS = `
#w46-intro { position: fixed; left: 0; right: 0; bottom: 0; z-index: 31; display: flex; justify-content: center; padding: 0 0 7vh;
  background: linear-gradient(to top, rgba(6, 7, 10, .92) 0%, rgba(6, 7, 10, .78) 55%, rgba(6, 7, 10, 0) 100%); color: #efe4c4;
  font-family: var(--ui-serif, Georgia, serif); text-align: center; pointer-events: none; min-height: 38vh; align-items: flex-end; }
#w46-intro[hidden] { display: none; }
#w46-intro .c { width: min(760px, 84vw); animation: w46In .8s ease-out; }
#w46-intro h2 { margin: 0 0 14px; font: 500 28px/1.2 var(--ui-serif, Georgia, serif); letter-spacing: .14em; font-variant: small-caps; color: #e6cf98; }
#w46-intro p { margin: 0; font-size: 19px; line-height: 1.55; font-style: italic; text-shadow: 0 1px 3px #000; }
#w46-intro .keys { margin-top: 22px; font-size: 14px; color: #a89b7c; font-style: normal; }
#w46-intro .keys .g { display: inline-flex; vertical-align: middle; margin: 0 4px; }
#w46-intro .keys .sep { margin: 0 10px; opacity: .6; }
@keyframes w46In { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
#w46b-still { position: fixed; inset: 0; z-index: 30; pointer-events: none; transition: opacity .5s ease; }
#w46b-still[hidden] { display: none; }
#w46b-still .fr { position: absolute; inset: 4.5vmin; border: 2px solid #9c8150;
  box-shadow: 0 0 0 100vmax #110e0a, 0 0 0 1px #2f2617, inset 0 0 0 7px rgba(17, 14, 10, .9), inset 0 0 0 8px #b99d63, inset 0 0 28px 8px rgba(0, 0, 0, .55); }
#w46b-still canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .7s ease; z-index: -1; }
#w46b-still canvas.on { opacity: 1; }
`;

const VERT = `#version 300 es
in vec2 aP;
out vec2 vUv;
void main() { vUv = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uTexel;    // one texel of the OUTPUT (the source is sampled bilinearly at that spacing)
uniform float uEdge, uSat, uGrain, uVig;
uniform vec3 uWarm;
in vec2 vUv;
out vec4 o;
const int R = RADIUS;
vec3 S(vec2 d) { return texture(uSrc, vUv + d * uTexel).rgb; }
void main() {
  // Kuwahara: the mean of the quadrant with the least variance (flat brush areas, the edges kept)
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  for (int j = 0; j <= R; j++) {
    for (int i = 0; i <= R; i++) {
      vec3 c0 = S(vec2(-i, -j)); m[0] += c0; s[0] += c0 * c0;
      vec3 c1 = S(vec2(i, -j)); m[1] += c1; s[1] += c1 * c1;
      vec3 c2 = S(vec2(i, j)); m[2] += c2; s[2] += c2 * c2;
      vec3 c3 = S(vec2(-i, j)); m[3] += c3; s[3] += c3 * c3;
    }
  }
  float n = float((R + 1) * (R + 1));
  vec3 col = vec3(0.0);
  float best = 1e9;
  for (int k = 0; k < 4; k++) {
    vec3 mu = m[k] / n;
    vec3 v = abs(s[k] / n - mu * mu);
    float sv = v.r + v.g + v.b;
    if (sv < best) { best = sv; col = mu; }
  }
  // a faint ink edge (Sobel on the luminance)
  vec3 L = vec3(0.2126, 0.7152, 0.0722);
  float tl = dot(S(vec2(-1, 1)), L), tc = dot(S(vec2(0, 1)), L), tr = dot(S(vec2(1, 1)), L);
  float ml = dot(S(vec2(-1, 0)), L), mr = dot(S(vec2(1, 0)), L);
  float bl = dot(S(vec2(-1, -1)), L), bc = dot(S(vec2(0, -1)), L), br = dot(S(vec2(1, -1)), L);
  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
  col *= 1.0 - uEdge * smoothstep(0.1, 0.45, length(vec2(gx, gy)));
  // the paper: a little more colour, a warm tone, grain and a soft vignette
  float lum = dot(col, L);
  col = mix(vec3(lum), col, uSat) * uWarm;
  vec2 px = gl_FragCoord.xy;
  float g = fract(sin(dot(floor(px), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  float weave = 0.5 * (sin(px.x * 1.7) * sin(px.y * 1.3));
  col += (g + weave * 0.4) * uGrain;
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVig * dot(q, q) * 2.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/**
 * The painterly still: a WebGL2 canvas of its own. filter(srcCanvas) uploads the source (right after the game drew it)
 * and draws the filtered image. Returns null without WebGL2.
 */
function createStillFilter(doc, P = STILL_FILTER) {
  const cv = doc.createElement('canvas');
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`intro still filter: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG.replace('RADIUS', String(P.radius | 0))));
  gl.bindAttribLocation(prog, 0, 'aP');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`intro still filter: ${gl.getProgramInfoLog(prog)}`);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const tex = gl.createTexture();
  const U = (n) => gl.getUniformLocation(prog, n);
  const loc = { src: U('uSrc'), texel: U('uTexel'), edge: U('uEdge'), sat: U('uSat'), grain: U('uGrain'), vig: U('uVig'), warm: U('uWarm') };
  return {
    canvas: cv,
    filter(src) {
      const w = Math.max(2, Math.round(src.width * P.scale));
      const h = Math.max(2, Math.round(src.height * P.scale));
      cv.width = w;
      cv.height = h;
      gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1i(loc.src, 0);
      gl.uniform2f(loc.texel, 1 / w, 1 / h);
      gl.uniform1f(loc.edge, P.edge);
      gl.uniform1f(loc.sat, P.sat);
      gl.uniform1f(loc.grain, P.grain);
      gl.uniform1f(loc.vig, P.vignette);
      gl.uniform3f(loc.warm, P.warm[0], P.warm[1], P.warm[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteBuffer(vb);
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

const D2R = Math.PI / 180;

export function createIntro(ctx, { rig = null, text = null, tut = null, hero = null, hud = null } = {}) {
  const doc = globalThis.document;
  let el = null;
  let style = null;
  let still = null; // the frame overlay
  let stillCanvas = null; // the filtered still (or the unfiltered capture)
  let filt; // undefined: not made yet; null: no WebGL2
  if (doc?.body) {
    style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.appendChild(style);
    still = doc.createElement('div');
    still.id = 'w46b-still';
    still.hidden = true;
    still.innerHTML = '<div class="fr"></div>';
    doc.body.appendChild(still);
    el = doc.createElement('div');
    el.id = 'w46-intro';
    el.hidden = true;
    doc.body.appendChild(el);
  }
  const state = { idx: -1, shown: 0, done: false, vista: false, captured: 0, filter: null, captureMs: 0, skipped: false };
  const ends = [];
  let at = 0;
  let viewAt = -1;
  let capturedIdx = -1;
  let frameNow = 0;
  let started = false;
  let lastPress = true;
  let unlockAt = -1;
  const f = hero?.fighter || null;
  const glyph = (cmd) => (ctx.input?.glyph ? ctx.input.glyph(cmd, 0) || '' : '');

  function draw() {
    const c = INTRO_CARDS[state.idx];
    if (!el || !c) return;
    el.innerHTML = `<div class="c"><h2>${c.title}</h2><p>${c.body}</p><div class="keys"><span class="g">${glyph('interact')}</span><span class="g">${glyph('jump')}</span>tovább<span class="sep">·</span><span class="g">${glyph('roll')}</span>átugrás<span class="sep">·</span>${state.idx + 1} / ${INTRO_CARDS.length}</div></div>`;
    el.hidden = false;
  }
  function view(c) {
    const td = rig?.topdown;
    state.vista = false;
    if (!td || rig.driver !== '34') return;
    const v = c.vista;
    td.endVista?.();
    // a long vista (the card turns it), the hero's own focus height ignored: the still's focus is the place
    state.vista = td.vista({ x: v.focus[0], z: -v.focus[1], fx: v.focus[0], fz: -v.focus[1], up: v.focus[2], yaw: -v.yaw * D2R, pitch: v.pitch, dist: v.dist, dur: CARD_FRAMES / 60 + 2 });
    viewAt = frameNow;
  }
  /** The still of the current card: the game's frame drawn now, read at once (same task), filtered. */
  function capture() {
    capturedIdx = state.idx;
    const src = ctx.renderer?.domElement || ctx.core?.renderer?.domElement || null;
    if (!still || !src || !ctx.core?.render || !ctx.scene || !ctx.camera) return;
    const t0 = performance.now();
    try {
      ctx.core.render(ctx.scene, ctx.camera);
      if (filt === undefined) {
        try {
          filt = createStillFilter(doc);
        } catch (e) {
          console.warn(String(e));
          filt = null;
        }
      }
      let cv;
      if (filt) {
        filt.filter(src);
        cv = filt.canvas;
        state.filter = 'kuwahara';
      } else {
        // no WebGL2 for the filter: the capture as it is
        cv = doc.createElement('canvas');
        cv.width = src.width;
        cv.height = src.height;
        cv.getContext('2d').drawImage(src, 0, 0);
        state.filter = 'none';
      }
      if (stillCanvas !== cv) {
        stillCanvas?.remove();
        stillCanvas = cv;
        still.appendChild(cv);
      }
      cv.classList.remove('on');
      void cv.offsetWidth; // (restart the fade)
      cv.classList.add('on');
      state.captured++;
    } catch (e) {
      console.warn(`intro still: ${e}`);
    }
    state.captureMs = Math.round(performance.now() - t0);
  }
  function show(i) {
    state.idx = i;
    state.shown++;
    at = frameNow;
    capturedIdx = -1;
    stillCanvas?.classList.remove('on');
    if (still) still.hidden = false;
    draw();
    view(INTRO_CARDS[i]);
    ctx.bus?.emit('area:intro', { card: INTRO_CARDS[i].id, idx: i });
  }
  function end() {
    state.idx = -1;
    state.done = true;
    if (el) el.hidden = true;
    if (still) still.hidden = true;
    stillCanvas?.classList.remove('on');
    filt?.dispose();
    filt = null;
    rig?.topdown?.endVista?.();
    // the hero stays locked a few frames (a release-fired jump / roll of the closing press does not reach him)
    unlockAt = frameNow + UNLOCK_FRAMES;
    tut?.setVisible?.(true);
    hud?.setVisible?.(true);
    for (const fn of ends) fn();
    ctx.bus?.emit('area:intro', { card: null, idx: -1 });
  }
  const offDevice = ctx.bus?.on?.('input:device', () => {
    if (state.idx >= 0) draw();
  });

  const api = {
    state,
    cards: INTRO_CARDS,
    get stillCanvas() {
      return stillCanvas;
    },
    onEnd(fn) {
      if (state.done) fn();
      else ends.push(fn);
    },
    /** The next card, or the end after the last one. */
    next() {
      if (state.done) return;
      if (state.idx + 1 < INTRO_CARDS.length) show(state.idx + 1);
      else end();
    },
    /** The whole intro skipped (B / Space). */
    skip() {
      if (state.done) return;
      state.skipped = true;
      end();
    },
    step(frame) {
      frameNow = frame;
      if (state.done) {
        if (unlockAt >= 0 && frame >= unlockAt) {
          unlockAt = -1;
          if (f) f.controlLock = false;
        }
        return;
      }
      if (!started) {
        started = true;
        if (f) f.controlLock = true;
        tut?.setVisible?.(false);
        hud?.setVisible?.(false);
        text?.hide?.('hint');
        show(0);
        lastPress = true; // (a press held from the title does not turn the first card)
        return;
      }
      if (f) f.controlLock = true;
      // (the first card may come before the 3/4 camera's first step: its still starts as soon as that drives)
      if (!state.vista && rig?.driver === '34' && state.idx >= 0) view(INTRO_CARDS[state.idx]);
      if (capturedIdx !== state.idx && (state.vista ? frame - viewAt >= CAPTURE_FRAMES : frame - at >= CAPTURE_FRAMES)) capture();
      const it = ctx.input?.intent ? ctx.input.intent(0) : null;
      const c = it && it.cmd;
      const turn = !!(c && (c.interact || c.jump));
      const skip = !!(c && c.roll);
      const press = turn || skip;
      if (press && !lastPress && frame - at > 20) {
        if (skip) api.skip();
        else api.next();
      } else if (frame - at > CARD_FRAMES) api.next();
      lastPress = press;
    },
    dispose() {
      offDevice?.();
      el?.remove();
      still?.remove();
      style?.remove();
      filt?.dispose();
      if (f && (!state.done || unlockAt >= 0)) f.controlLock = false;
    },
  };
  return api;
}
