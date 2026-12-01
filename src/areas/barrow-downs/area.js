// The Barrow-downs — the first playable level scene (TERV 3, 9 W-20a; registry scene `barrow-downs`). main.js loads it
// in the game mode when the title starts a save slot (`?slot=N[&fresh=1][&diff=story]`; before the registry is
// regenerated: `&extra=areas/barrow-downs/area.js`). It puts together:
//   W-11 the chunked terrain (src/world/terrain.js) · W-12 the atmosphere and the time of day (render/atmosphere.js,
//   world/time.js) · W-14 the grass and the stones (world/props.js) · W-16 the barrow kits, their zones and doors
//   (chamber.js) · W-18 the navigation (nav/nav.js) · W-19 the progression with the fires Tűz-1 and Tűz-2
//   (progression/progression.js) · W-19b the loot glints · W-21 the HUD, the world UI and the text lines ·
//   W-17a/b the hero with his weapons, shield and belt torch (actors/) · W-20a: Bombadil's house (house.js), the Z02
//   ledge, the text cards, the saucer trap and RV-3 (features.js), the data of assets/world/barrow-downs/area.json ·
//   W-20b: Z10-Z17 — RV-1, RV-2, RV-4, the road gate, T-1…T-3, the K-20 hidden loot, the stone colliders (triggers.js).
// W-20c: the population of TERV 3.5 (population.js), the tutorial lines (tutorial.js), the rest of the 3.7 loot.
// W-21e: the guidance (guidance.js: objective line, fire rays, waymark cairns, secret hints) and the starting kit (&kit=).
// W-46: the slice on the new game's look — the 3/4 camera (camera volumes of every zone and barrow space,
// src/data/camera-volumes.js), the barrows' cut-away (cutaway.js) and the short intro of TERV-2 2.3 (intro.js).
//
// URL parameters (all optional):
//   &slot=1..3      the save slot (the title passes it; a loaded game stands at its last fire, TERV 8.5)
//   &fresh=1        a new game in the slot (the old record goes to -bak; dropped from the URL after the start)
//   &diff=story     the "Mesélő" difficulty for a new game
//   &kit=kosza|felderito|harcos|vandor   W-21e (K-49): the starting kit of a new game (none: the old default kit)
//   &time=morning|noon|mist|night   the time of day at the start (QA / bench; saved like any change)
//   &at=x,y[,yaw]   start at a map point instead (QA / debug; yaw in degrees clockwise from north)
//   &pop=0          no population (W-20c; A/B, empty-route QA)
//   &tut=0          no tutorial lines
//   &field=0        no W-20h field dressing (A/B)
//   &guide=0        no W-21e guidance (fire rays, waymarks, objective line, secret hints) (A/B)
//   &enemies=1      debug placeholders of area.json `debugEnemies` (tracked by the progression like a population)
//   &hud=0          no HUD and no world UI (A/B)
//   &intro=0|1      W-46: the two intro cards of a new game (default: a new game outside the QA pages; 1 forces them)
//   &qa=1&savens=<name>   QA: an isolated save namespace (core/save.js; without it the QA page saves in memory)
//
// window.__area (QA / bench): { scene, terrain, atmos, dressing, field, barrows, house, sets, nav, actors, hero, prog, feats, triggers, pop, tut,
//   area, text, hud, groundY(X, Z, nearY?), mapGround(x, y), toMap, stats() }.
import * as THREE from 'three';
import { getCameraRig } from '../../camera/camera.js';
import { getLockOn, getTarget } from '../../camera/lockon.js';
import { STEP_ORDER } from '../../core/loop.js';
import { getActorWorld } from '../../actors/spawn.js';
import { loadNav } from '../../nav/nav.js';
import { getPhysWorld } from '../../phys/phys.js';
import { createProgression } from '../../progression/progression.js';
import { newGame } from '../../progression/state.js';
import { createAtmosphere } from '../../render/atmosphere.js';
import { SOFTWARE_RENDERER } from '../../render/pipeline.js';
import { createWorldMarkers, createWorldUI } from '../../render/worldui.js';
import { createHud } from '../../ui/hud.js';
import { createText } from '../../ui/text.js';
import { BARROWS, floorAt as spaceFloorAt } from '../../world/barrowkit.js';
import { createDownsDressing } from '../../world/props.js';
import { loadTerrain } from '../../world/terrain.js';
import { createBossEncounter } from './boss.js';
import { createBarrows } from './chamber.js';
import { createCutaway } from './cutaway.js';
import { createFeatures } from './features.js';
import { createField } from './field.js';
import { createGuidance, HINT_MARKS } from './guidance.js';
import { createIntro } from './intro.js';
import { createPopulation } from './population.js';
import { createRiderRoad } from './rider.js';
import { buildHouse, buildSetPieces } from './house.js';
import { createTriggers } from './triggers.js';
import { createTutorial } from './tutorial.js';

export const AREA_ID = 'barrow-downs';
const AREA_JSON = 'assets/world/barrow-downs/area.json';
const FIELD_JSON = 'assets/props/field/barrow-downs.json';
const TIME_STATES = ['morning', 'noon', 'mist', 'night'];

/** Map heading (degrees clockwise from north) → the actor yaw (W-04: 0 faces +Z = south). */
export const yawOfHeading = (deg) => Math.PI - (deg * Math.PI) / 180;

/** The floor of the barrow space under a map point (or null outdoors). */
function barrowFloorAt(x, y) {
  for (const b of BARROWS) {
    for (const s of b.spaces) {
      if (s.kind === 'hall') {
        const u = (x - s.hall.c[0]) / s.hall.a, v = (y - s.hall.c[1]) / s.hall.b;
        if (u * u + v * v <= 1) return s.floor;
        continue;
      }
      if (x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) return spaceFloorAt(s, x, y);
    }
  }
  return null;
}

export async function createScene(ctx) {
  const t0 = performance.now();
  const P = ctx.params;
  ctx.softwareRenderer = SOFTWARE_RENDERER.test(ctx.core?.rendererString || '');
  const area = await ctx.assets.json(AREA_JSON);

  const scene = new THREE.Scene();
  scene.name = AREA_ID;
  ctx.scene = scene;
  const phys = getPhysWorld(ctx);
  const rig = getCameraRig(ctx);

  // --- the world: terrain, atmosphere, grass and stones, barrows ---------------------------------------------------
  const terrain = await loadTerrain(ctx, { scene, phys, area: AREA_ID });
  const startTime = TIME_STATES.includes(P.get('time')) ? P.get('time') : 'morning';
  const atmos = await createAtmosphere(ctx, { scene, terrain, state: startTime });
  ctx.atmos = atmos;
  ctx.time = atmos.time;
  const dressing = await createDownsDressing(ctx, { scene, terrain, atmos });
  const barrows = await createBarrows(ctx, { scene, terrain, atmos, phys, rig });

  /** Terrain height at a map point (holes: the surface under the hole). */
  const mapGround = (x, y) => {
    const g = terrain.heightAt(x, -y);
    return g === g ? g : terrain.heightfield.heightNoHole(x, -y);
  };
  /**
   * The ground under a WORLD point: the physics (terrain, house, barrow floors) probed from just above the expected
   * floor — the barrow floor inside a barrow, else the terrain surface (the house floor and the ledge are found from
   * there too). `nearY` (optional) probes from that height instead.
   */
  const groundY = (X, Z, nearY = null) => {
    const bf = barrowFloorAt(X, -Z);
    const from = (nearY ?? (bf ?? mapGround(X, -Z))) + 2.2;
    const g = phys.groundHeight(X, from, Z, 8);
    return Number.isFinite(g) ? g : bf ?? mapGround(X, -Z);
  };

  // --- W-20a set pieces: Bombadil's house, yard and garden; the Z02 ledge ------------------------------------------
  const house = buildHouse(ctx, { scene, phys, rig, grass: dressing.grass, ground: mapGround, data: area.house });
  const sets = buildSetPieces(ctx, { scene, phys, grass: dressing.grass, ground: mapGround, data: area });
  // the hearth's own warm light over the table (a candle) — the fire of Tűz-1 brings its light with the fire entity
  const tb = area.house.table;
  atmos.lights.add({ position: [(tb.x[0] + tb.x[1]) / 2, house.floorY + tb.h + 0.45, -((tb.y[0] + tb.y[1]) / 2 + 0.34)], color: 0xffc27a, intensity: 0.5, radius: 4.5, flicker: 0.08 });
  // no grass in the fire hollow's ash ring (Tűz-2) and at the ring of the trap
  for (const fs of area.fires) dressing.grass?.exclude(fs.at[0], -fs.at[1], 1.0, { value: 0, soft: 0.5 });
  dressing.grass?.exclude(area.trap.ring[0], -area.trap.ring[1], 0.35, { value: 0.2, soft: 0.3 });

  // --- the actors ---------------------------------------------------------------------------------------------------
  const seed = P.has('seed') ? +P.get('seed') >>> 0 : (Math.random() * 4294967296) >>> 0;
  const actors = getActorWorld(ctx, { seed });
  /**
   * W-17c hook stand-in: actor.teleport() / hero.respawn() probe the ground from y = 2 (the sandbox floor); on the
   * Barrow-downs that is under the terrain. Every actor of this scene gets a teleport that finds the real floor.
   */
  const shimTeleport = (h) => {
    const orig = h.teleport;
    h.teleport = (x, z, yaw, yy = null) => orig(x, z, yaw, yy ?? groundY(x, z));
    return h;
  };
  const spawnEnemy0 = actors.spawnEnemy.bind(actors);
  actors.spawnEnemy = async (type, opts = {}) => {
    const e = await spawnEnemy0(type, opts);
    shimTeleport(e);
    e.teleport(opts.x ?? e.actor.x, opts.z ?? e.actor.z, opts.yaw ?? e.actor.yaw);
    return e;
  };
  const st = area.start;
  const hero = shimTeleport(await actors.spawnHero({ x: st.at[0], z: -st.at[1], yaw: yawOfHeading(st.yaw) }));
  hero.spawn.x = st.at[0];
  hero.spawn.z = -st.at[1];
  hero.teleport(st.at[0], -st.at[1], yawOfHeading(st.yaw));
  dressing.follow(hero.root, 0.7);

  // --- W-20h: the open field — bushes, dead trees, ruins, the travellers' traces, crows, wind, mist hollows ----------
  // (`&field=0`: none, for A/B)
  const field = P.get('field') === '0' ? null : await createField(ctx, { scene, data: await ctx.assets.json(FIELD_JSON), mapGround, atmos, dressing, phys, hero });

  // --- navigation (W-18) --------------------------------------------------------------------------------------------
  const nav = await loadNav(ctx, { area: AREA_ID });
  nav.attach(actors);
  nav.bindDoors(barrows.doors);

  // --- UI (W-21) ----------------------------------------------------------------------------------------------------
  const text = createText();
  text.attach(ctx);
  let prog = null;
  const counters = { quick: '', count: 0, xp: 0, treasure: 0 };
  const hud = createHud({
    bus: ctx.bus,
    getHero: () => actors.hero?.fighter || null,
    getCounters: () => {
      if (!prog) return null;
      const s = prog.state;
      const q = s.equip.quick[s.equip.quickIdx] || 'flask';
      counters.quick = q === 'flask' ? 'kulacs' : q;
      counters.count = q === 'flask' ? actors.hero.fighter.flask : s.items[q] ?? 0;
      counters.xp = s.xp;
      counters.treasure = s.treasure;
      return counters;
    },
    ctx,
  });
  const worldui = createWorldUI({ capacity: 64 });
  const markers = createWorldMarkers({ ctx, ui: worldui, actors });
  const hudOff = P.get('hud') === '0';
  if (hudOff) hud.setVisible(false);
  scene.add(worldui.mesh);

  // --- the progression (W-19): the save slot, the fires, the population ---------------------------------------------
  const slot = Math.max(1, Math.min(3, +P.get('slot') || 1));
  const fresh = P.get('fresh') === '1';
  const difficulty = P.get('diff') === 'story' ? 'story' : 'normal';
  let isNew = false;
  const fires = area.fires.map((fs) => {
    const X = fs.at[0], Z = -fs.at[1];
    const y = fs.floor === 'house' ? house.floorY + 0.06 : mapGround(fs.at[0], fs.at[1]);
    return { id: fs.id, x: X, z: Z, y };
  });
  prog = await createProgression(ctx, {
    actors,
    text,
    area: AREA_ID,
    slot,
    time: atmos.time,
    fires,
    fresh: { difficulty },
    prepare(state, loaded) {
      if (fresh || loaded.from === 'new') {
        const keep = state.slot ?? slot;
        for (const k of Object.keys(state)) delete state[k];
        Object.assign(state, newGame({ slot: keep, difficulty, area: AREA_ID, kit: P.get('kit') }));
        // Tűz-1 is the hub (TERV 3.6): a death before the first rest brings the hero back to the hearth
        state.world.lastFire = 'fire-1';
        isNew = true;
      }
    },
  });
  // the time of day of the save (or &time= for QA / the bench), and every change back into the save
  const W = prog.state.world;
  if (P.has('time') && TIME_STATES.includes(P.get('time'))) W.time = P.get('time');
  atmos.time.load({ state: TIME_STATES.includes(W.time) ? W.time : 'morning', flags: { mistDone: !!W.flags.mistDone || W.time === 'mist' || W.time === 'night', banished: !!W.flags.bossBanished } });
  atmos.setState(atmos.time.state, 0);
  atmos.time.onChange(({ to }) => {
    W.time = to;
    W.flags.mistDone = !!atmos.time.flags.mistDone;
    prog.save(false);
  });
  // a new game starts in the yard (TERV 3.2), a loaded one at its last fire (the progression put the hero there)
  const at = P.get('at') ? P.get('at').split(',').map(Number) : null;
  if (at && at.length >= 2 && at.every(Number.isFinite)) hero.teleport(at[0], -at[1], yawOfHeading(at[2] ?? 0));
  else if (isNew) hero.teleport(st.at[0], -st.at[1], yawOfHeading(st.yaw));
  rig.follow(hero.subject);
  rig.snap?.();

  // --- debug placeholders (`&enemies=1`; the population is W-20c's) --------------------------------------------------
  if (P.get('enemies') === '1') {
    for (const d of area.debugEnemies.list) {
      const opts = { x: d.at[0], z: -d.at[1], yaw: yawOfHeading(d.yaw) };
      const e = await actors.spawnEnemy(d.type, opts);
      prog.track(e, d.type, opts);
    }
  }

  // --- W-20c: the population of TERV 3.5 (population.js; `&pop=0`: none, for A/B and the QA of empty routes) -------
  const pop = P.get('pop') === '0' ? null : createPopulation(ctx, { area, prog, actors, hero, atmos, groundY, yawOfHeading, nav, barrowFloorAt });
  if (pop) await pop.ready;
  // W-25: the Black Rider on the East Road, his horse, the fear meter (rider.js; `&rider=0`: none)
  const rider = P.get('rider') === '0' || P.get('pop') === '0' ? null : await createRiderRoad(ctx, { area, prog, actors, hero, atmos, field, groundY, barrowFloorAt });

  // --- the features of Z01-Z09: text cards, the saucer trap, RV-3 -----------------------------------------------------
  // --- W-20b: the shortcuts, secrets and hidden loot of Z10-Z17, the stone colliders (triggers.js) ---------------------
  const triggers = createTriggers(ctx, { area, prog, hero, text, atmos, barrows, dressing, phys, scene, house, sets, groundY });
  // W-24a: the boss's intro and phase 0 in the great barrow (boss.js)
  const boss = createBossEncounter(ctx, { area, prog, hero, actors, atmos, barrows, text, phys, scene, groundY, mapGround, yawOfHeading });
  const guideOff = P.get('guide') === '0';
  const feats = createFeatures(ctx, { area, prog, hero, text, atmos, barrows, glints: prog.glints, groundY, floorY: house.floorY, triggers, hintMarks: guideOff ? [] : HINT_MARKS });
  // W-21e (K-45, K-47): the objective line, the fire rays, the waymark cairns and the secret hints (guidance.js)
  const guidance = guideOff ? null : createGuidance(ctx, { area, prog, hero, scene, mapGround, phys, hud: !hudOff });
  // W-46: the 3/4 camera's cut-away in the barrows (the world above hidden, the earth cap, the kit cut)
  const cutaway = createCutaway(ctx, {
    scene, rig, barrows, actors, hero, barrowFloorAt,
    hide: [terrain.root, dressing.grass?.root, dressing.props?.root, dressing.kit?.root, field?.root, house.root, sets.root],
  });
  // W-20c: the tutorial lines (tutorial.js; `&tut=0`: none)
  const tut = P.get('tut') === '0' ? null : createTutorial(ctx, { area, prog, hero, text, atmos, actors, glintsNear: triggers.glintsNear });
  const offRespawn = ctx.bus.on('progression:respawn', (e) => {
    if (e.fire === 'fire-1') text.show('toast', area.lines.respawnHouse, { frames: 300 });
  });
  // W-46 (TERV-2 2.3): the short intro of a new game — two stills „A Fűztekeres felől, Bombadil házából”
  const introOn = P.get('intro') === '1' || (P.get('intro') !== '0' && isNew && !ctx.qa && !at);
  const intro = introOn ? createIntro(ctx, { rig, text, tut, hero, hud: hudOff ? null : hud }) : null;
  if (isNew && !intro) text.show('toast', area.lines.start, { frames: 360 });
  else if (intro) intro.onEnd(() => text.show('toast', area.lines.start, { frames: 360 }));
  text.show('hint', 'Kattints a képre az egér befogásához', { frames: 60 * 8 });
  ctx.bus.on('input:pointerlock', (e) => {
    if (e.locked && !feats.state.prompt && !prog.stats.lastPrompt) text.hide('hint');
  });
  // a started new game must not start over on a reload: drop &fresh from the address (the real page only)
  if (fresh && !ctx.qa && typeof history !== 'undefined') {
    const u = new URL(location.href);
    u.searchParams.delete('fresh');
    u.searchParams.delete('kit');
    history.replaceState(null, '', u.toString());
  }

  // --- the late updates: after the camera system moved the camera this frame (scene.onBeforeRender runs inside the
  // pipeline's scene render, before culling and the shadow pass) -------------------------------------------------------
  let lastT = performance.now();
  const feet = { x: 0, y: 0, z: 0 };
  scene.onBeforeRender = (renderer, sc, camera) => {
    // not during core.warm(): its preupload draws EVERY object (all made visible) to compile and upload them — the
    // LOD / mist / tile updates here would hide some again before they are drawn (and compile them mid-play later).
    // The shadow pass is on for that draw too (the pipeline renders the map only in its own frames): every caster —
    // all unculled there — gets its depth program now, not when it first enters the shadow box mid-play.
    if (renderFrames === 0) {
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    feet.x = hero.actor.x;
    feet.y = hero.actor.y;
    feet.z = hero.actor.z;
    atmos.update(camera, dt);
    terrain.update(camera);
    dressing.update(camera, dt);
    field?.update(camera, dt);
    barrows.update(camera, dt, feet);
    cutaway.update(dt);
  };

  let inputPlaying = false;
  const lock = getLockOn(ctx);
  const LP = { x: 0, y: 0, z: 0 };
  let renderFrames = 0;
  const loadMs = Math.round(performance.now() - t0);
  const stats = () => ({
    loadMs,
    terrain: { ...terrain.stats, drawn: [...(terrain.stats.drawn || [])] },
    house: house.stats,
    barrows: { ...barrows.stats },
    nav: { searches: nav.stats.searches, avgMs: nav.stats.avgMs, maxMs: nav.stats.maxMs },
    time: atmos.time.state,
    fires: [...prog.entities.fires.values()].map((e) => ({ id: e.id, lit: e.lit, x: e.x, y: e.y, z: e.z })),
  });

  const api = {
    scene,
    camera: ctx.camera,
    order: STEP_ORDER.ai,
    area,
    terrain,
    atmos,
    dressing,
    field,
    barrows,
    cutaway,
    house,
    sets,
    nav,
    actors,
    hero,
    text,
    hud,
    worldui,
    markers,
    feats,
    triggers,
    boss,
    rider,
    pop,
    tut,
    intro,
    guidance,
    groundY,
    mapGround,
    barrowFloorAt,
    yawOfHeading,
    get prog() {
      return prog;
    },
    get progression() {
      return prog;
    },
    stats,
    step(frame) {
      // gameplay is running: a canvas click captures the mouse (the input system is made after the scene, and in the
      // game mode it starts with playing = false — the title owns the page until then); the menus release the lock
      // and screens.js re-requests it on resume while playing
      if (!inputPlaying && ctx.input?.setPlaying) {
        ctx.input.setPlaying(true);
        inputPlaying = true;
      }
      actors.step(frame);
      pop?.step(frame);
      rider?.step(frame);
      prog.step(frame);
      triggers.step(frame);
      boss.step(frame);
      intro?.step(frame);
      feats.step(frame);
      tut?.step(frame);
      guidance?.step(frame);
      atmos.time.updatePlayer(hero.actor.x, -hero.actor.z);
      hud.update(frame);
      text.tick(frame);
    },
    render(alpha) {
      if (renderFrames++ === 0) {
        worldui.install(ctx);
        // a software rasterizer: the cheapest look, every draw routine built inside the first frame (see arena.js)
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
      prog.render(alpha);
      triggers.render(performance.now() / 1000);
      boss.render(performance.now() / 1000);
      rider?.render();
      guidance?.render();
      worldui.begin(ctx.camera.aspect);
      const t = getTarget(ctx, 0);
      if (t) {
        let hnd = null;
        for (let i = 0; i < actors.all.length; i++) if (actors.all[i].actor === t) hnd = actors.all[i];
        lock.lockPoint(t, LP);
        const px = hnd ? hnd.root.position.x : t.x;
        const py = (hnd ? hnd.root.position.y : t.y) + (LP.y - t.y);
        const pz = hnd ? hnd.root.position.z : t.z;
        worldui.reticle(px, py, pz, performance.now() / 1600);
      }
      if (!hudOff) markers.draw(t ? ctx.combat?.fighterOf?.(t) || null : null);
      worldui.end();
    },
    dispose() {
      if (inputPlaying) ctx.input?.setPlaying?.(false);
      offRespawn();
      pop?.dispose();
      rider?.dispose();
      tut?.dispose();
      guidance?.dispose();
      feats.dispose();
      triggers.dispose();
      boss.dispose();
      prog?.dispose();
      hud.dispose();
      text.dispose();
      markers.dispose();
      worldui.dispose();
      intro?.dispose();
      cutaway.dispose();
      house.dispose();
      sets.dispose();
      barrows.dispose();
      dressing.dispose();
      field?.dispose();
    },
  };
  window.__area = api;
  return api;
}
