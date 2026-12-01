// W-PROTO boot: a trimmed copy of src/main.js boot() (2026-11-20) that runs the game's systems in the `sandbox` mode
// with the prototype's own scene (proto/shire/scene.js) instead of the arena. Differences from src/main.js:
//   - the settings never persist (the prototype must not touch the user's stored settings or save);
//   - no title / bench modes; the registry is the generated one (systems: input, combat, camera, lock-on, physics,
//     animation, pipeline, pause screens).
// ?qa=1 installs window.__sim (src/core/qahooks.js) like the game does; the capture scripts use it.
import * as THREE from 'three';
import { assets } from '../../src/core/assets.js';
import { simClock } from '../../src/core/clock.js';
import { createDebug } from '../../src/core/debug.js';
import { bus } from '../../src/core/events.js';
import { createLoop, STEP_ORDER } from '../../src/core/loop.js';
import { installQaHooks } from '../../src/core/qahooks.js';
import { reseed, seedMathRandom } from '../../src/core/rng.js';
import { createSettings } from '../../src/core/settings.js';
import { createRenderCore } from '../../src/render/renderer.js';
import { createShireScene } from './scene.js';
import './focus-debug.js'; // W-34f: the focus switched on for the prototype's hero, &focus= / &focuslock= / &bigfoe=, the B hold

export const VERSION = '0.1.0-wproto';
const params = new URLSearchParams(location.search);
const MODE = 'sandbox';
const QA = params.get('qa') === '1';

async function boot() {
  const seed = +(params.get('seed') || 1);
  seedMathRandom(seed);
  reseed(seed);
  const settings = createSettings({ persist: false });
  const core = createRenderCore(document.getElementById('view'));
  assets.init({ renderer: core.renderer });
  const ctx = {
    THREE, VERSION, params, mode: MODE, qa: QA, bench: null, bus, settings, assets, core, renderer: core.renderer, clock: simClock,
    scene: null, camera: new THREE.PerspectiveCamera(34, core.size.w / core.size.h, 0.5, 220), loop: null, debug: null, registry: null, systems: [], qaHooks: null,
  };
  const stepList = [];
  const renderList = [];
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
      ctx.onRendered?.(info);
    },
  });
  ctx.loop = loop;
  loop.onPause((reason) => bus.emit('loop:pause', { reason }));
  loop.onResume((reason) => bus.emit('loop:resume', { reason }));
  ctx.debug = createDebug({ el: document.getElementById('debugline'), rendererString: core.rendererString, mode: MODE, loop, enabled: params.get('debug') === '1' });
  const gen = await import('../../src/registry.gen.js');
  ctx.registry = { systems: { ...gen.systems }, ai: { ...gen.ai }, enemies: { ...gen.enemies }, scenes: {}, benchModes: {} };
  // (the title screen system is the game mode's only; it is not created in `sandbox`)

  const sceneObj = await createShireScene(ctx);
  ctx.scene = sceneObj.scene;

  const entries = [];
  if (QA) {
    ctx.qaHooks = installQaHooks(ctx);
    entries.push(ctx.qaHooks.system);
  }
  for (const [id, load] of Object.entries(ctx.registry.systems)) {
    const { SYSTEM } = await load();
    if (!SYSTEM.modes || SYSTEM.modes.includes(MODE)) entries.push({ order: SYSTEM.order ?? STEP_ORDER.world, id: SYSTEM.id || id, ...(await SYSTEM.create(ctx)) });
  }
  entries.push({ id: 'scene', order: STEP_ORDER.ai, step: sceneObj.step.bind(sceneObj), render: sceneObj.render.bind(sceneObj) });
  entries.sort((a, b) => a.order - b.order);
  ctx.systems = entries;
  for (const e of entries) {
    if (e.step) stepList.push(e);
    if (e.render) renderList.push(e);
  }
  await sceneObj.afterSystems?.();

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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') loop.pause('hidden');
    else loop.resume('hidden');
  });

  // Warm-up behind the loading screen: every program (both looks, all props, the hulls, the FX) compiled here.
  await sceneObj.warm();
  document.getElementById('loading').classList.add('gone');
  if (document.visibilityState === 'hidden') loop.pause('hidden');
  window.__app = { mode: 'wproto', version: VERSION, ready: false, rendererString: core.rendererString };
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
