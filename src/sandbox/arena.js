// The combat sandbox (TERV 9 W-08a; `?sandbox=1`): a 40 × 40 m stone floor, 4 low (1 m) pillars, a 10 m long,
// 2.4 m wide, 2.8 m high corridor piece tagged `corridor` (the camera's tunnel mode, the AI's queueing), the hero
// (W-03 ranger, W-04 clips, W-06 controller, W-07 camera) and the training dummy (TERV 4.10). The registry finds this
// file as the `sandbox` scene (tools/gen-registry.mjs); until the conductor regenerates it: `?extra=sandbox/arena.js`.
//
// URL parameters (all optional):
//   &enemy=<type>&n=<count>   summon any registered enemy type (src/data/enemies/<type>.js + its AI) — default dummy × 1
//   &dummy=counter|attack|passive   the dummy's starting mode (F4 cycles it)
//   &seed=<n>                 the gameplay rng (else random; stored in the input log)
//   &replay=<path>            play an input log back (core/replay.js; F8 / F12 saves one) — the log's own seed and
//                             spawn parameters are used, the URL's are ignored
//   &bot=1                    an autopilot fights (alloc QA, the `sandbox` bench mode); its inputs are logged too
//                             (W-17c: &botskill=<n> — it presses LT every n frames: the abilities / the flame sweep)
//   &boxes=1 / &debug=1       the capsule / hitbox wireframes (F1) / the debug panel (F2) from the start
//   &help=0                   no controls panel at the start
//   &bare=1                   the empty pre-W-08a stage (older items' QA pages get it automatically: wantsBareSandbox)
//   &fire=1|2|3               W-19: resting places (data/progression.js SANDBOX_FIRES: Tűz-1, + Tűz-2, + Tűz-3) and the
//                             whole progression — rest menu, level up, upgrades, equipment, death pile, "Újra" at the
//                             last fire, enemy respawn, saving into the SANDBOX namespace (never the game's save; QA:
//                             `&qa=1&savens=<name>`). Extras: &newgame=1 (start over), &xp=<n> (with newgame), &diff=story,
//                             &slot=1..3, &banished=1 / &trap=1 / &time=night (story flags for Tűz-3 and "Várakozás")
//   &shield=round|cardolan    W-17b: a shield in the left hand (the torch on the belt, K-23); &grip=2 starts in the
//                             two-handed grip; &shieldskill=bash: LT = the shield bash instead of the parry
//   &dark=1                   W-17b: the W-12 atmosphere at night inside a barrow instead of the daylight (the hero's
//                             torch lights the arena — in the hand or, half as bright, on the belt)
//   &weapon=western|brittle   W-17c (read by src/actors/player.js): the westernesse dagger / the brittle sword; &dual=1
//                             with &weapon=western: the second dagger in the left hand (the dual daggers); &fuel=<s>
//                             the torch fuel in seconds (default endless), &tinder=<n> the tinderbox charges
//   &loot=<n>                 W-19b (with &fire): n test ground items (treasure, glinting) on a ring in front of the
//                             hero — the glint's look / perf check; kills drop their own loot anyway (data/drops.js)
//   &hud=0                    W-21: no HUD and no world-UI markers (damage numbers, HP bars) — the A/B perf check
//   &bossbar=1                W-21: the first enemy shows in the HUD's boss bar (&bossphase=0: phase 0 „Ének”, name only)
//
// The scene step runs at STEP_ORDER.ai (400): the actor world (AI, animation choices), the bot, the HUD. The render
// hook draws the actors interpolated, the world-space UI (lock-on reticle every frame) and the debug wireframes.
import * as THREE from 'three';
import { getCameraRig } from '../camera/camera.js';
import { getLockOn, getTarget } from '../camera/lockon.js';
import { STEP_ORDER } from '../core/loop.js';
import { createReplay, loadReplay } from '../core/replay.js';
import { createRng } from '../core/rng.js';
import { CAT, getPhysWorld } from '../phys/phys.js';
import { SOFTWARE_RENDERER } from '../render/pipeline.js';
import { boxTris } from '../phys/soup.js';
import { createWorldMarkers, createWorldUI } from '../render/worldui.js';
import { getActorWorld } from '../actors/spawn.js';
import { createDebugHud } from '../ui/debug-hud.js';
import { createHud } from '../ui/hud.js';
import { createText } from '../ui/text.js';

/** The layout (metres; y up, the floor top at y = 0). QA reads it. */
export const ARENA = Object.freeze({
  floor: Object.freeze({ size: 40, thickness: 1 }),
  pillars: Object.freeze([
    Object.freeze({ x: -6, z: -6 }), Object.freeze({ x: -6, z: 6 }), Object.freeze({ x: 6, z: 6 }), Object.freeze({ x: 6, z: -6 }),
  ]),
  pillar: Object.freeze({ w: 0.8, h: 1.0 }),
  // the corridor piece: inner x ∈ [x0, x1] (2.4 m), z ∈ [z0, z1] (10 m), 2.8 m high, 0.3 m walls and ceiling
  corridor: Object.freeze({ x0: 10.8, x1: 13.2, z0: -15, z1: -5, h: 2.8, wall: 0.3 }),
  hero: Object.freeze({ x: 0, z: 5, yaw: Math.PI }),
  // the enemies stand a little to the right of the hero's line of sight, so the camera behind the hero sees them
  enemies: Object.freeze({ x: 1.4, z: 1.4, spacing: 2.4 }),
  sky: 0x9aa4ad,
});

const HELP = `<h3>Homokozó — irányítás</h3><table>
<tr><td>WASD / bal bot</td><td>mozgás (Shift / A tartva: futás)</td></tr>
<tr><td>egér / jobb bot</td><td>kamera (kattints a képre az egér befogásához)</td></tr>
<tr><td>bal egérgomb / RB</td><td>könnyű ütés (lánc)</td></tr>
<tr><td>jobb egérgomb / RT</td><td>nehéz ütés (tartva: feltöltött)</td></tr>
<tr><td>Szóköz / B</td><td>gurulás (álló helyzetben hátralépés)</td></tr>
<tr><td>Q, középső gomb / R3</td><td>célrögzítés be/ki · Z / X: célváltás</td></tr>
<tr><td>Alt, Egér-4 / LB</td><td>fáklya-suhintás · pajzzsal / két kézben: blokk (tartva)</td></tr>
<tr><td>G, Egér-5 / LT</td><td>pajzzsal: hárítás (vagy pajzslökés)</td></tr>
<tr><td>LB tartva (fáklyával)</td><td>fáklya felemelése · kialudt fáklyánál: újragyújtás (tűzszerszám) · két tőrrel: hárítás</td></tr>
<tr><td>LT (képesség)</td><td>fáklya: lángsöprés · tőr: oldallépő szúrás · két kézben: kósza-állás / pajzstörő csapás / térdre csapás</td></tr>
<tr><td>T / Y tartva</td><td>kétkezes fogás be/ki</td></tr>
<tr><td>F / A koppintva</td><td>ugrás · R / X: kulacs</td></tr>
<tr><td>C / L3</td><td>guggolás be/ki (alacsony járatban magától; felállni csak ha van hely)</td></tr>
<tr><td>F1</td><td>kapszulák és hitboxok</td></tr>
<tr><td>F2</td><td>debug-panel (kocka, fázis)</td></tr>
<tr><td>F4</td><td>bábu módja: visszaüt / támad / passzív</td></tr>
<tr><td>F6</td><td>újrakezdés · F8: bemenet-napló mentése</td></tr>
<tr><td>F10 / F11</td><td>léptetés / lassítás</td></tr>
<tr><td>H</td><td>ez a súgó · Esc: egér elengedése</td></tr></table>`;

/** A procedural flagstone texture (sRGB) — seeded, the same every run. */
function stoneTexture({ tint = [141, 138, 128], cells = 4, seed = 12345, repeat = 8, aniso = 4 } = {}) {
  const N = 512;
  const d = new Uint8Array(N * N * 4);
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = (x / N) * cells;
      const cy = (y / N) * cells;
      const fx = cx - Math.floor(cx);
      const fy = cy - Math.floor(cy) + (Math.floor(cx) % 2) * 0.5;
      const gy = fy - Math.floor(fy);
      const edge = Math.min(fx, 1 - fx, gy, 1 - gy);
      const joint = edge < 0.03 ? 0.45 : edge < 0.05 ? 0.8 : 1;
      const n = 0.82 + 0.18 * Math.sin(x * 0.37 + Math.sin(y * 0.11) * 3) * Math.cos(y * 0.29 + Math.sin(x * 0.07) * 2) + (rnd() - 0.5) * 0.12;
      const v = Math.max(0, Math.min(1, n * joint));
      const i = (y * N + x) * 4;
      d[i] = Math.round(tint[0] * v);
      d[i + 1] = Math.round(tint[1] * v);
      d[i + 2] = Math.round(tint[2] * v);
      d[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Builds the arena geometry, its colliders (one per category, W-05) and the camera zone of the corridor (W-07). */
export function buildArena(ctx, scene) {
  const phys = getPhysWorld(ctx);
  const rig = getCameraRig(ctx);
  const aniso = ctx.softwareRenderer ? 1 : Math.min(4, ctx.renderer.capabilities.getMaxAnisotropy());
  const boxes = [];
  const box = (name, x0, y0, z0, x1, y1, z1) => boxes.push({ name, x0, y0, z0, x1, y1, z1 });

  // floor
  const F = ARENA.floor;
  const h = F.size / 2;
  // (a software rasterizer gets plain colours: texture filtering is its most expensive per-pixel work)
  const soft = !!ctx.softwareRenderer;
  const floorMat = new THREE.MeshStandardMaterial(soft ? { color: 0x8a877e, roughness: 0.88 } : { map: stoneTexture({ aniso }), roughness: 0.88, metalness: 0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(F.size, F.size), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  scene.add(floor);
  box('floor', -h, -F.thickness, -h, h, 0, h);

  // pillars and the corridor share a darker block texture
  const wallMat = new THREE.MeshStandardMaterial(soft ? { color: 0x78746a, roughness: 0.92 } : { map: stoneTexture({ tint: [120, 116, 106], cells: 3, seed: 777, repeat: 1, aniso }), roughness: 0.92, metalness: 0 });
  // The static casters get their own shadow depth material: three's shared one would otherwise switch its program
  // variant (skinned ↔ static, map ↔ no map) between the characters and these blocks on every shadow pass — a
  // per-frame allocation (program parameters, cache key strings) the sandbox/alloc QA counts.
  const staticDepth = new THREE.MeshDepthMaterial();
  const P = ARENA.pillar;
  const pillarGeo = new THREE.BoxGeometry(P.w, P.h, P.w);
  for (const p of ARENA.pillars) {
    const m = new THREE.Mesh(pillarGeo, wallMat);
    m.position.set(p.x, P.h / 2, p.z);
    m.castShadow = m.receiveShadow = true;
    m.customDepthMaterial = staticDepth;
    m.name = 'pillar';
    scene.add(m);
    box('pillar', p.x - P.w / 2, 0, p.z - P.w / 2, p.x + P.w / 2, P.h, p.z + P.w / 2);
  }

  // the corridor piece: two walls and a ceiling slab
  const C = ARENA.corridor;
  const len = C.z1 - C.z0;
  const cz = (C.z0 + C.z1) / 2;
  const corridor = new THREE.Group();
  corridor.name = 'corridor';
  const wallGeo = new THREE.BoxGeometry(C.wall, C.h, len);
  for (const x of [C.x0 - C.wall / 2, C.x1 + C.wall / 2]) {
    const w = new THREE.Mesh(wallGeo, wallMat);
    w.position.set(x, C.h / 2, cz);
    w.castShadow = w.receiveShadow = true;
    w.customDepthMaterial = staticDepth;
    corridor.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(C.x1 - C.x0 + 2 * C.wall, C.wall, len), wallMat);
  ceil.position.set((C.x0 + C.x1) / 2, C.h + C.wall / 2, cz);
  ceil.castShadow = ceil.receiveShadow = true;
  ceil.customDepthMaterial = staticDepth;
  corridor.add(ceil);
  scene.add(corridor);
  box('corridor-left', C.x0 - C.wall, 0, C.z0, C.x0, C.h, C.z1);
  box('corridor-right', C.x1, 0, C.z0, C.x1 + C.wall, C.h, C.z1);
  box('corridor-ceiling', C.x0 - C.wall, C.h, C.z0, C.x1 + C.wall, C.h + C.wall, C.z1);

  // one SOLID collider for the whole arena (W-05: one per tile and category)
  const tris = [];
  for (const b of boxes) tris.push(...boxTris(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1));
  phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'sandbox' });
  // the corridor zone: tunnel camera (W-07), corridor queueing (brain.js); axis along −z (camera yaw 0)
  const zone = rig.zones.addBox(C.x0, 0, C.z0, C.x1, C.h, C.z1, { tags: ['corridor'], ceiling: C.h, axisYaw: 0 });
  return { boxes, zone, floor, corridor };
}

/**
 * Pages that use `?sandbox=1` only as an empty stage for their own scripted world (the QA of W-02…W-09, written before
 * the arena existed: `?sandbox=1&qa=1&extra=<their modules>`) keep the pre-W-08a bare sandbox, so the arena's hero,
 * dummy, colliders and lock-on target never get into their scenarios. Explicit: `&bare=1` / `&bare=0`. Implicit
 * (backward compatibility): a QA page whose `extra` list loads modules but none of the sandbox's own (sandbox/,
 * actors/, data/enemies/) and that asks for no enemy.
 */
export function wantsBareSandbox(P) {
  if (P.get('bare') === '1') return true;
  if (P.get('bare') === '0') return false;
  if (P.get('qa') !== '1' || P.has('enemy') || P.has('replay')) return false;
  const extra = (P.get('extra') || '').split(',').filter(Boolean);
  return extra.length > 0 && !extra.some((m) => /^(sandbox|actors|data\/enemies)\//.test(m));
}

/** The bare sandbox (the same as main.js's placeholder before W-08a): a lit floor and a hero-sized capsule. */
function bareScene(ctx) {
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
  return { scene, camera: ctx.camera, bare: true };
}

/** The sandbox scene (main.js: registry scene `sandbox`). */
export async function createScene(ctx) {
  const P = ctx.params;
  if (wantsBareSandbox(P)) return bareScene(ctx);
  let log = null;
  const replayUrl = P.get('replay');
  if (replayUrl) log = await loadReplay(replayUrl);
  const prm = (k, d = null) => (log ? log.meta?.params?.[k] ?? d : P.get(k) ?? d);
  const seed = log ? log.meta.seed : P.has('seed') ? +P.get('seed') >>> 0 : (Math.random() * 4294967296) >>> 0;
  const params = {
    enemy: prm('enemy', 'dummy'),
    n: Math.max(0, Math.min(12, +(prm('n', 1)) | 0)),
    dummy: prm('dummy', null),
  };

  // A software rasterizer (SwiftShader in the headless QA, a browser without GPU acceleration): the cheapest look —
  // characters on their lowest LOD, no anisotropic filtering (the W-09 chain picks "low" there too).
  ctx.softwareRenderer = SOFTWARE_RENDERER.test(ctx.core?.rendererString || '');

  // --- scene ---
  const scene = new THREE.Scene();
  scene.name = 'sandbox';
  // W-17b (`&dark=1`, K-23 check): the W-12 atmosphere at night inside a barrow instead of the arena's daylight — the
  // hero's torch (in the hand / on the belt) is the light (its W-12 fire and local light, src/actors/player.js)
  let atmos = null;
  if (P.get('dark') === '1' && !log) {
    const { createAtmosphere } = await import('../render/atmosphere.js');
    atmos = await createAtmosphere(ctx, { scene, state: 'night' });
    atmos.setInterior(1);
    ctx.atmos = atmos;
  } else {
    scene.background = new THREE.Color(ARENA.sky);
    scene.add(new THREE.HemisphereLight(0xc4ccd6, 0x3a342a, 0.9));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(-8, 10, 6);
    sun.castShadow = true; // the W-09 pipeline attaches its shadow map to it (shadows.autoAttach)
    scene.add(sun);
  }
  ctx.scene = scene;
  const layout = buildArena(ctx, scene);

  // --- actors ---
  const actors = getActorWorld(ctx, { seed });
  const H = ARENA.hero;
  await actors.spawnHero({ x: H.x, z: H.z, yaw: H.yaw });
  const E = ARENA.enemies;
  for (let i = 0; i < params.n; i++) {
    const k = i - (params.n - 1) / 2;
    await actors.spawnEnemy(params.enemy, { x: E.x + k * E.spacing, z: E.z - Math.abs(k) * 0.6, yaw: 0, mode: params.dummy || undefined });
  }

  // --- UI ---
  const text = createText();
  let prog = null;
  const counters = { quick: '', count: 0, xp: 0, treasure: 0 };
  const hud = createHud({
    bus: ctx.bus,
    getHero: () => actors.hero?.fighter || null,
    getCounters: P.has('fire') && !log ? () => {
      if (!prog) return null;
      const st = prog.state;
      const q = st.equip.quick[st.equip.quickIdx] || 'flask';
      counters.quick = q === 'flask' ? 'kulacs' : q;
      counters.count = q === 'flask' ? actors.hero.fighter.flask : st.items[q] ?? 0;
      counters.xp = st.xp;
      counters.treasure = st.treasure;
      return counters;
    } : null,
    ctx, // W-21: glyphs, settings, the progression's quick item / currencies
  });
  text.attach(ctx); // W-21: button glyphs of the current device in the hint lines
  const worldui = createWorldUI({ capacity: 64 });
  const markers = createWorldMarkers({ ctx, ui: worldui, actors }); // W-21: HP bars, damage numbers, critical mark
  const hudOff = P.get('hud') === '0';
  if (hudOff) hud.setVisible(false);
  if (P.get('bossbar') === '1' && actors.enemies[0]) {
    const b = actors.enemies[0];
    hud.boss.show({ name: b.def?.hu ? b.def.hu[0].toUpperCase() + b.def.hu.slice(1) : '', fighter: b.fighter, phase: P.get('bossphase') === '0' ? 0 : 1 });
  }
  scene.add(worldui.mesh); // compiled in the warm-up; moved into the pipeline's overlay on the first frame
  const meta = { seed, params, aspect: null, version: ctx.VERSION, url: location.search };
  const replay = createReplay(log ? {
    log,
    onEnd: () => {
      text.hide('hint');
      text.show('toast', 'A visszajátszás véget ért — a játékos irányít.', { frames: 300 });
    },
  } : { meta });
  const reset = () => {
    actors.hero?.respawn();
    for (const e of actors.enemies) {
      e.fighter.stance = e.fighter.stanceMax;
      e.fighter.poise = e.fighter.poiseMax;
    }
  };
  const debugHud = createDebugHud(ctx, { actors, text, replay, onReset: reset, boxes: P.get('boxes') === '1', panel: P.get('debug') === '1' });
  if (P.get('help') !== '0' && !log) text.show('help', HELP, { html: true, frames: 60 * 20 });
  text.show('hint', log ? 'Visszajátszás …' : 'Kattints a képre az egér befogásához · H: súgó', { frames: log ? 0 : 60 * 12 });
  ctx.bus.on('input:pointerlock', (e) => {
    if (e.locked) text.hide('hint');
  });
  ctx.bus.on('sandbox:heroDied', () => {
    if (!prog) text.show('toast', 'Elestél — újrakezdés 3 másodperc múlva', { frames: 180 });
  });

  // --- W-19: fires and the progression (`&fire=N`; not in a replay: the logs predate it) ---
  if (P.has('fire') && !log) prog = await sandboxProgression(ctx, P, actors, text, params);

  // W-02 creates ctx.input after the scene: hook the input log into it the moment it appears (core/replay.js).
  let input = ctx.input || null;
  Object.defineProperty(ctx, 'input', {
    configurable: true,
    enumerable: true,
    get: () => input,
    set: (v) => {
      input = v;
      if (v) replay.attach(v);
    },
  });
  if (input) replay.attach(input);

  const bot = P.get('bot') === '1' && !log ? createBot(ctx, actors, createRng(seed ^ 0x5bd1e995)) : null;
  const lock = getLockOn(ctx);
  const LP = { x: 0, y: 0, z: 0 };
  const markerAt = { x: 0, y: 0, z: 0, target: null, frame: -1 };
  let renderFrames = 0;

  const api = {
    scene,
    camera: ctx.camera,
    order: STEP_ORDER.ai,
    layout,
    actors,
    hud,
    text,
    worldui,
    markers, // W-21
    debugHud,
    replay,
    bot,
    params,
    seed,
    markerAt,
    step(frame) {
      if (log && meta.aspect === null && log.meta.aspect && ctx.camera.aspect !== log.meta.aspect) {
        // lock-on scoring sees the camera's aspect: replay with the recorded one
        ctx.camera.aspect = log.meta.aspect;
        ctx.camera.updateProjectionMatrix();
      }
      if (!log && meta.aspect === null) meta.aspect = ctx.camera.aspect;
      actors.step(frame);
      if (prog) prog.step(frame);
      if (bot) bot.step(frame);
      hud.update(frame);
      text.tick(frame);
      debugHud.update(frame);
    },
    render(alpha) {
      if (renderFrames++ === 0) {
        worldui.install(ctx);
        // a software rasterizer starts at the dynamic resolution's floor instead of stepping down to it frame by frame,
        // and draws the whole frame twice now, reading a pixel back: that makes it build every draw routine (0.3–0.6 s
        // on SwiftShader) inside this first frame instead of in the first played second
        if (ctx.softwareRenderer) {
          ctx.core.pipeline?.dynres?.force?.(0.75);
          const gl = ctx.renderer.getContext();
          const px = new Uint8Array(4);
          for (let i = 0; i < 2; i++) {
            ctx.core.render(ctx.scene, ctx.camera);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          }
        }
      }
      actors.render(alpha);
      if (prog) prog.render(alpha);
      if (atmos) atmos.update(ctx.camera, 1 / 60);
      // world-space UI, every frame at the rendered positions
      worldui.begin(ctx.camera.aspect);
      const t = getTarget(ctx, 0);
      markerAt.target = null;
      if (t) {
        const hnd = handleOfActor(actors, t);
        lock.lockPoint(t, LP);
        const px = hnd ? hnd.root.position.x : t.x;
        const py = (hnd ? hnd.root.position.y : t.y) + (LP.y - t.y);
        const pz = hnd ? hnd.root.position.z : t.z;
        worldui.reticle(px, py, pz, performance.now() / 1600);
        markerAt.x = px;
        markerAt.y = py;
        markerAt.z = pz;
        markerAt.target = t.id;
        markerAt.frame = renderFrames;
      }
      const dbg = debugHud.state.boxes || debugHud.state.panel;
      // W-21: enemy HP bars, damage numbers, the critical mark 6 f after a stance break (TERV 4.6), the warning flash
      if (!hudOff) markers.draw(t ? ctx.combat?.fighterOf?.(t) || null : null);
      for (let i = 0; i < actors.enemies.length; i++) {
        const e = actors.enemies[i];
        const f = e.fighter;
        if (!f.alive) continue;
        const r = e.root.position;
        // TERV 4.10: the dummy's stance bar only in the debug view
        if (dbg && f.stanceMax > 0) worldui.bar(r.x, r.y + e.actor.height + 0.2, r.z, f.stance / f.stanceMax);
      }
      worldui.end();
      debugHud.render();
    },
    get progression() {
      return prog;
    },
    dispose() {
      prog?.dispose();
      debugHud.dispose();
      hud.dispose();
      text.dispose();
      markers.dispose();
      worldui.dispose();
    },
  };
  window.__sandbox = api;
  return api;
}

/**
 * W-19: the sandbox's progression — the fires of `&fire=N`, the hero bound to the sandbox save slot, the summoned
 * enemies as the population (respawned on rest and after a death). A W-12 time-of-day machine stands in for the
 * area's (the "Várakozás" rules read it).
 */
async function sandboxProgression(ctx, P, actors, text, params) {
  const [{ createProgression }, { SANDBOX_FIRES }, { newGame }, { createTimeOfDay }, { WEAPON_PARAM }] = await Promise.all([
    import('../progression/progression.js'),
    import('../data/progression.js'),
    import('../progression/state.js'),
    import('../world/time.js'),
    import('../actors/player.js'),
  ]);
  const n = Math.max(1, Math.min(SANDBOX_FIRES.length, +P.get('fire') || 1));
  const time = createTimeOfDay({ state: ['morning', 'noon', 'mist', 'night'].includes(P.get('time')) ? P.get('time') : 'morning' });
  const prog = await createProgression(ctx, {
    actors,
    text,
    time,
    slot: Math.max(1, Math.min(3, +P.get('slot') || 1)),
    fires: SANDBOX_FIRES.slice(0, n),
    fresh: { difficulty: P.get('diff') === 'story' ? 'story' : 'normal' },
    prepare(state, loaded) {
      if (P.get('newgame') === '1' || loaded.from === 'new') {
        const keep = state.slot;
        for (const k of Object.keys(state)) delete state[k];
        Object.assign(state, newGame({ slot: keep, difficulty: P.get('diff') === 'story' ? 'story' : 'normal' }));
        if (P.has('xp')) state.xp = Math.max(0, +P.get('xp') | 0);
        // W-19b: with &seed the drop rolls repeat too (the loot seed is the save's, not the gameplay rng's)
        if (P.has('seed')) state.world.loot.seed = (Math.imul((+P.get('seed') | 0) ^ 0x6c6f6f74, 0x9e3779b1) >>> 0);
        const w = WEAPON_PARAM[P.get('weapon')];
        if (w && !state.owned.includes(w)) {
          state.owned.push(w);
          state.upgrades[w] = 0;
          state.equip.right[2] = state.equip.right[1];
          state.equip.right[1] = state.equip.right[0];
          state.equip.right[0] = w;
        }
      }
      if (P.get('banished') === '1') state.world.flags.bossBanished = true;
      if (P.get('trap') === '1') state.world.flags.trapDone = true;
      if (P.get('time')) state.world.time = time.state;
      if (P.get('banished') === '1') time.flags.banished = true;
    },
  });
  const E = ARENA.enemies;
  actors.enemies.slice().forEach((e, i) => {
    const k = i - (params.n - 1) / 2;
    prog.track(e, params.enemy, { x: E.x + k * E.spacing, z: E.z - Math.abs(k) * 0.6, yaw: 0, mode: params.dummy || undefined });
  });
  const nLoot = Math.max(0, Math.min(16, +P.get('loot') || 0));
  for (let i = 0; i < nLoot; i++) {
    const a = (i / nLoot) * Math.PI * 2;
    prog.loot.schedule([{ id: i % 2 ? 'silverRing' : 'goldRing', n: 1, kind: 'treasure', tier: 'test' }], { x: Math.cos(a) * 2.5, y: 0, z: 2 + Math.sin(a) * 2.5 }, -1000);
  }
  return prog;
}

function handleOfActor(actors, t) {
  for (let i = 0; i < actors.all.length; i++) if (actors.all[i].actor === t) return actors.all[i];
  return null;
}

/**
 * The autopilot (`&bot=1`): a seeded, simple fighter through W-02's scripted input (input.qaInput — the same path as
 * the QA hooks): lock on, close in, light chains and the odd heavy, a roll when the target's swing is on its way, back
 * off on low stamina, strafe now and then. Deterministic with the seed; used by qa/sandbox/alloc.mjs and the `sandbox`
 * bench mode (it gives a 60 s fight without a player).
 */
export function createBot(ctx, actors, rng) {
  let mode = 'approach';
  let until = 0;
  const skillEvery = +(ctx.params?.get('botskill') || 0) | 0; // W-17c: no rng draw — the old fights stay the same
  let strafe = 1;
  let sprinting = false;
  let yaw = 0;
  const mv = { x: 0, y: 0 };
  const W = { x: 0, z: 0 };
  const ENTRY = { player: 0, action: '', type: '', value: null };
  // one reused entry object: input.qaInput reads it at once
  const send = (action, type, value = null) => {
    ENTRY.action = action;
    ENTRY.type = type;
    ENTRY.value = value;
    ctx.input?.qaInput(ENTRY);
  };
  // world direction → stick (inverse of moveToWorld: right = (cos, −sin), forward = (−sin, −cos))
  const toStick = (wx, wz) => {
    mv.x = wx * Math.cos(yaw) - wz * Math.sin(yaw);
    mv.y = -wx * Math.sin(yaw) - wz * Math.cos(yaw);
  };
  return {
    get mode() {
      return mode;
    },
    step(frame) {
      const inp = ctx.input;
      const h = actors.hero;
      if (!inp || !h) return;
      const f = h.fighter;
      if (!f.alive) return;
      // the target: the locked one or the nearest live enemy
      let tgt = getTarget(ctx, 0);
      let best = null;
      let bd = Infinity;
      for (let i = 0; i < actors.enemies.length; i++) {
        const e = actors.enemies[i];
        if (!e.fighter.alive) continue;
        const d = Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) return;
      if (!tgt && frame % 20 === 0) send('lockOn', 'tap');
      tgt = tgt || best.actor;
      const dx = tgt.x - f.actor.x;
      const dz = tgt.z - f.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      W.x = dx / d;
      W.z = dz / d;
      yaw = ctx.cameraRig ? ctx.cameraRig.yaw : 0;
      const foe = best.fighter;
      const incoming = foe.act.kind === 'attack' && foe.act.t < foe.act.S - 4 && foe.act.t > foe.act.S - 16 && bd < 3.2;
      if (frame >= until) {
        if (incoming && rng.chance(0.7)) {
          mode = 'evade';
          until = frame + 30;
          strafe = rng.chance(0.5) ? 1 : -1;
        } else if (f.stamina.value < 22) {
          mode = 'backoff';
          until = frame + 50;
        } else if (d > 2.3) {
          mode = 'approach';
          until = frame + 10;
        } else if (rng.chance(0.15)) {
          mode = 'strafe';
          until = frame + rng.int(30, 70);
          strafe = rng.chance(0.5) ? 1 : -1;
        } else {
          mode = 'fight';
          until = frame + 12;
        }
      }
      let wantSprint = false;
      switch (mode) {
        case 'approach':
          toStick(W.x, W.z);
          wantSprint = d > 7;
          break;
        case 'backoff':
          toStick(-W.x, -W.z);
          break;
        case 'strafe':
          toStick(W.z * strafe, -W.x * strafe);
          break;
        case 'evade':
          toStick(W.z * strafe, -W.x * strafe);
          if (frame === until - 29 || f.act.kind === 'idle') send('roll', 'tap');
          break;
        default:
          mv.x = 0;
          mv.y = 0;
          if (f.act.kind === 'idle' || (f.act.kind === 'attack' && f.act.t > f.act.S + f.act.A)) {
            if (frame % 6 === 0) send(rng.chance(0.18) ? 'heavy' : 'light', 'tap');
          }
          if (rng.chance(0.004)) send('offhand', 'tap');
          if (rng.chance(0.002)) send('useItem', 'tap');
          // W-17c (`&botskill=<n>`): LT every n frames (the ability / the flame sweep; its 6 s cooldown refuses the rest)
          if (skillEvery && frame % skillEvery === 0) send('skill', 'tap');
      }
      send('move', 'axis', mv);
      if (wantSprint !== sprinting) {
        sprinting = wantSprint;
        send('sprint', sprinting ? 'press' : 'release');
      }
    },
  };
}
