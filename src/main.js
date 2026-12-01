// Start-up, mode selection and the frame loop (TERV 8.1; owned by W-01 and W-27 only).
//
// Modes (URL parameters):
//   (none)          the game — for now the title screen placeholder (W-21 brings the real title, W-20 the area)
//   ?sandbox=1      the combat sandbox: registry scene `sandbox` (src/sandbox/arena.js, W-08a), else a bare placeholder
//   ?bench=<id>     a bench mode from qa/perf/modes/<id>.mjs (&dur=<s per phase>&warm=<s>); results in window.__bench
// Switches: ?debug=1 (debug line + debug keys), ?qa=1 (window.__sim, src/core/qahooks.js), ?seed=<n> (bench/QA seed),
//           ?extra=<path below src/>[,<path>…] (load modules that are not in registry.gen.js yet; JK-31).
//
// Extension points for later items (no edit of this file needed):
// - systems: a module under src/ exporting SYSTEM = { id, order, modes, create(ctx) → { step(frame), render(alpha,
//   info), dispose() } }; `order` from STEP_ORDER (core/loop.js). Found by tools/gen-registry.mjs.
// - scenes: src/sandbox/arena.js and src/areas/<name>/area.js export `createScene(ctx)` → { scene, camera, step?,
//   render?, dispose? } (they may also set ctx.scene / ctx.camera).
// - the render path: ctx.core.setPipeline() (W-09); settings sections: ctx.settings.define(); assets: ctx.assets.
import * as THREE from 'three';
import { assets } from './core/assets.js';
import { simClock } from './core/clock.js';
import { createDebug } from './core/debug.js';
import { bus } from './core/events.js';
import { createLoop, STEP_ORDER } from './core/loop.js';
import { installQaHooks } from './core/qahooks.js';
import { reseed, seedMathRandom } from './core/rng.js';
import { createSettings } from './core/settings.js';
import { CHAPTER_TITLE, GAME_TITLE } from './data/names.js';
import { createRenderCore } from './render/renderer.js';

export const VERSION = '0.1.0-w01';

const params = new URLSearchParams(location.search);
const benchId = params.get('bench');
const MODE = benchId ? 'bench' : params.get('sandbox') === '1' ? 'sandbox' : 'game';
const QA = params.get('qa') === '1';

async function loadRegistry() {
  const gen = await import('./registry.gen.js');
  const reg = { systems: { ...gen.systems }, ai: { ...gen.ai }, enemies: { ...gen.enemies }, scenes: { ...gen.scenes }, benchModes: { ...gen.benchModes } };
  // ?extra=: modules of a work item that the generated registry does not list yet (only the conductor regenerates it).
  for (const p of (params.get('extra') || '').split(',').filter(Boolean)) {
    if (!/^[a-z0-9_\-/]+\.js$/i.test(p) || p.includes('..')) throw new Error(`?extra: bad module path ${p}`);
    const mod = await import(`./${p}`);
    const id = p.replace(/\.js$/, '');
    const base = id.slice(id.lastIndexOf('/') + 1);
    const load = () => Promise.resolve(mod);
    if (p.startsWith('actors/ai/')) reg.ai[base] = load;
    if (p.startsWith('data/enemies/')) reg.enemies[base] = load;
    if (p === 'sandbox/arena.js') reg.scenes.sandbox = load;
    if (/^areas\/[^/]+\/area\.js$/.test(p)) reg.scenes[p.split('/')[1]] = load;
    if (mod.SYSTEM) reg.systems[id] = load;
  }
  return reg;
}

/** The sandbox before W-08a: a lit floor and a hero-sized capsule, so the render path has something to draw. */
function placeholderSandbox(ctx) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x30343c);
  scene.add(new THREE.HemisphereLight(0xc8d0e0, 0x2a2620, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.0);
  sun.position.set(-6, 10, 4);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const hero = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.2, 4, 12), new THREE.MeshStandardMaterial({ color: 0x5a6a4a, roughness: 0.8 }));
  hero.position.y = 0.95;
  scene.add(hero);
  ctx.camera.position.set(0, 2.6, 5.5);
  ctx.camera.lookAt(0, 1.2, 0);
  return { scene, camera: ctx.camera };
}

/** The game mode before W-20/W-21: the title placeholder with the debug line (renderer string, TERV 7.3). */
function titleScene(ctx) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0d11);
  const title = document.getElementById('title');
  title.querySelector('h1').textContent = GAME_TITLE.hu;
  title.querySelector('p').textContent = CHAPTER_TITLE.hu;
  title.hidden = false;
  ctx.debug.force(true);
  return { scene, camera: ctx.camera };
}

/**
 * The bench harness: per phase of the mode, `warm` s of warm-up then `dur` s of measurement; frame intervals, the
 * main-thread ms of each frame (steps + render submission) and of the scene pass. Result in window.__bench.
 */
function benchHarness(ctx, mode, bench) {
  const dur = +(params.get('dur') || mode.meta?.dur || 30) * 1000;
  const warm = +(params.get('warm') || mode.meta?.warm || 2) * 1000;
  const phases = bench.phases || [benchId];
  let pi = -1;
  let state = 'next';
  let t0 = 0;
  let rec = null;
  const results = [];
  window.__bench = { done: false, phase: null };
  const stat = (a) => {
    const f = [...a].sort((x, y) => x - y);
    const q = (x) => f[Math.min(f.length - 1, Math.floor(f.length * x))];
    const avg = f.reduce((s, v) => s + v, 0) / f.length;
    return { avg: +avg.toFixed(3), p50: +q(0.5).toFixed(3), p99: +q(0.99).toFixed(3), max: +f[f.length - 1].toFixed(3) };
  };
  return function onRendered(info, cpuMs) {
    if (state === 'done') return;
    if (state === 'next') {
      pi++;
      if (pi >= phases.length) {
        state = 'done';
        window.__bench = {
          done: true,
          result: { mode: benchId, renderer: ctx.core.rendererString, size: `${ctx.core.size.w}x${ctx.core.size.h}`, durS: dur / 1000, phases: results, extra: bench.result?.() ?? null },
        };
        return;
      }
      bench.enterPhase?.(pi);
      window.__bench.phase = phases[pi];
      state = 'warm';
      t0 = info.t;
      return;
    }
    if (state === 'warm') {
      if (info.t - t0 >= warm) {
        state = 'run';
        t0 = info.t;
        rec = { dt: [], cpu: [], scene: [], calls: 0, n: 0 };
      }
      return;
    }
    rec.dt.push(info.dt);
    rec.cpu.push(cpuMs);
    rec.scene.push(ctx.core.pipeline.sceneMs);
    rec.calls += ctx.core.pipeline.sceneCalls;
    rec.n++;
    if (info.t - t0 < dur) return;
    const dt = stat(rec.dt);
    results.push({
      phase: phases[pi], frames: rec.n, fps: +(1000 / dt.avg).toFixed(2), frameMs: dt, cpuMs: stat(rec.cpu), sceneMs: stat(rec.scene),
      drawCalls: Math.round(rec.calls / rec.n), over18: +((rec.dt.filter((v) => v > 18).length / rec.n) * 100).toFixed(2),
    });
    state = 'next';
  };
}

async function boot() {
  const benchOrQa = MODE === 'bench' || QA;
  const seed = +(params.get('seed') || 1);
  if (benchOrQa) {
    seedMathRandom(seed);
    reseed(seed);
  }
  // Bench and QA pages never write settings or saves (TERV 8.5, R9).
  const settings = createSettings({ persist: !benchOrQa });
  const core = createRenderCore(document.getElementById('view'));
  assets.init({ renderer: core.renderer });

  const ctx = {
    THREE, VERSION, params, mode: MODE, qa: QA, bench: benchId, bus, settings, assets, core, renderer: core.renderer, clock: simClock,
    scene: null, camera: new THREE.PerspectiveCamera(60, core.size.w / core.size.h, 0.1, 600), loop: null, debug: null, registry: null, systems: [], qaHooks: null,
  };

  const stepList = [];
  const renderList = [];
  let onRendered = null;
  const loop = createLoop({
    raf: (cb) => requestAnimationFrame(cb),
    caf: (id) => cancelAnimationFrame(id),
    step(frame) {
      simClock.frame = frame;
      for (let i = 0; i < stepList.length; i++) stepList[i].step(frame);
    },
    render(alpha, info) {
      for (let i = 0; i < renderList.length; i++) renderList[i].render(alpha, info);
      core.render(ctx.scene, ctx.camera);
      if (onRendered) onRendered(info, performance.now() - info.t0);
    },
  });
  ctx.loop = loop;
  loop.onPause((reason) => bus.emit('loop:pause', { reason }));
  loop.onResume((reason) => bus.emit('loop:resume', { reason }));

  ctx.debug = createDebug({ el: document.getElementById('debugline'), rendererString: core.rendererString, mode: MODE, loop, enabled: params.get('debug') === '1' || settings.core.debug });
  ctx.registry = await loadRegistry();

  // The scene of the mode.
  let sceneObj;
  let bench = null;
  if (MODE === 'bench') {
    const load = ctx.registry.benchModes[benchId];
    if (!load) throw new Error(`unknown bench mode "${benchId}" (qa/perf/modes/<id>.mjs; known: ${Object.keys(ctx.registry.benchModes).join(', ') || 'none'})`);
    const mode = await load();
    bench = await mode.setup(ctx);
    sceneObj = { scene: bench.scene, camera: bench.camera || ctx.camera, step: bench.step, render: bench.render };
    onRendered = benchHarness(ctx, mode, bench);
  } else if (MODE === 'sandbox') {
    sceneObj = ctx.registry.scenes.sandbox ? await (await ctx.registry.scenes.sandbox()).createScene(ctx) : placeholderSandbox(ctx);
  } else if (params.has('slot') && ctx.registry.scenes['barrow-downs']) {
    // W-20a: the title started a save slot (?slot=N[&fresh=1]) — the area scene (src/areas/barrow-downs/area.js)
    sceneObj = await (await ctx.registry.scenes['barrow-downs']()).createScene(ctx);
  } else if (params.get('area') && params.get('area') !== 'barrow-downs' && ctx.registry.scenes[params.get('area')]) {
    // W-40a: an area page of the campaign (?area=shire — src/areas/<id>/area.js; W-37 src/areas/registry.js)
    sceneObj = await (await ctx.registry.scenes[params.get('area')]()).createScene(ctx);
  } else {
    sceneObj = titleScene(ctx);
  }
  ctx.scene = sceneObj.scene || ctx.scene;
  ctx.camera = sceneObj.camera || ctx.camera;

  // Systems of this mode, in step order.
  const entries = [];
  if (QA) {
    // ctx.qaHooks.setInputSink(fn): W-02 receives the scripted inputs of __sim.input() here.
    ctx.qaHooks = installQaHooks(ctx);
    entries.push(ctx.qaHooks.system);
  }
  for (const [id, load] of Object.entries(ctx.registry.systems)) {
    const { SYSTEM } = await load();
    if (!SYSTEM.modes || SYSTEM.modes.includes(MODE)) entries.push({ order: SYSTEM.order ?? STEP_ORDER.world, id: SYSTEM.id || id, ...(await SYSTEM.create(ctx)) });
  }
  if (sceneObj.step || sceneObj.render) entries.push({ id: 'scene', order: sceneObj.order ?? STEP_ORDER.world, step: sceneObj.step?.bind(sceneObj), render: sceneObj.render?.bind(sceneObj) });
  entries.sort((a, b) => a.order - b.order);
  ctx.systems = entries;
  for (const e of entries) {
    if (e.step) stepList.push(e);
    if (e.render) renderList.push(e);
  }

  const onResize = () => {
    if (core.resize()) {
      ctx.camera.aspect = core.size.w / core.size.h;
      ctx.camera.updateProjectionMatrix();
    }
  };
  window.addEventListener('resize', onResize);
  onResize();
  ctx.camera.aspect = core.size.w / core.size.h;
  ctx.camera.updateProjectionMatrix();

  // A hidden tab pauses the simulation; on return the loop drops the gap (no step avalanche; D-04).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') loop.pause('hidden');
    else loop.resume('hidden');
  });

  // Warm-up behind the loading screen: compile every program, upload every buffer (TERV R8).
  await core.warm(ctx.scene, ctx.camera);
  document.getElementById('loading').classList.add('gone');
  if (document.visibilityState === 'hidden') loop.pause('hidden');
  window.__app = { mode: MODE, version: VERSION, ready: false, rendererString: core.rendererString };
  const offFirst = loop.onFrame(() => {
    offFirst();
    window.__app.ready = true;
    bus.emit('app:ready', { mode: MODE });
  });
  loop.start();
}

boot().catch((e) => {
  console.error('boot failed:', e);
  const el = document.querySelector('#loading p');
  if (el) el.textContent = `Hiba az indításkor: ${e.message}`;
});
