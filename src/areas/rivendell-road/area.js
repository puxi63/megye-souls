// W-52a: "Völgyzugoly felé I" — the road to Rivendell, V01–V06 (TERV-2 7.1–7.7, 11.1–11.2, 12.1–12.2, 14.3 W-52a;
// registry scene `rivendell-road`). main.js loads it in the game mode for `index.html?area=rivendell-road` (before the
// registry is regenerated: `&extra=areas/rivendell-road/area.js`). It puts together, on the Shire area's pattern:
//   the streamed low-poly terrain of assets/world/rivendell (tx 0–11 × ty 2–11; tools/rivendell/gen-road.mjs →
//     tools/terrainbake/bake.mjs --area rivendell), the Mitheithel as W-35 water (palette `bruinen`)
//   the moods of 7.6 (time.js: the rainy day → the rainy night after a rest or 18 min → a dawn by a wait at night)
//   the kit placement (kit-trollshaws + the elven valley pines of the V06 vista — their impostors: W-52a's per-kit
//     impostor material in src/world/kit.js), the canopy thinning, the W-14 grass
//   the built pieces (structures.js: the cave room, the cellar with its slab / pillars / sun shaft, the troll arenas,
//     the wargs' edges, the VT-1 rope, the RZ-3 tree), the interactions (features.js: TV-1 / TV-2, the lore cards,
//     the ropes, RZ-1 / RZ-3, VT-1 / VT-2, the hoard, the river, the falls, the lookout, the pile, the objective)
//   the population of 7.7 (population.js: the director; VE-13 / VE-14 with their arenas, VE-08…12 and Ú-22 on the ledge)
//   the hero and the campaign's roguelite loop (src/areas/shire/campaign.js, imported — the save record is the
//     campaign's own; this area adds `world.rivendellRoad`, additive), the HUD / world UI / text, the 3/4 camera with
//     the cave's and the cellar's interior volumes
//
// How the player gets here: the Shire's exit (the ferry / east, M12–M14) is not built yet. Until then this page is a
// DEV / TEST entry: without `&from=shire` it runs on an IN-MEMORY record (`&save=0` forced; the chapter preset of
// "Völgyzugoly felé" — a level-15 ranger) so the user's Shire save is never touched. THE HOOK the Shire's exit calls
// later: `switchArea('index.html?area=rivendell-road&extra=areas/rivendell-road/area.js&from=shire', { areaId:
// 'rivendell-road' })` (src/areas/registry.js) — then the campaign's record (SAVE_NS.shire) continues here.
//
// URL parameters (optional): &from=shire (the real campaign record) · &time=day|night|dawn (a fixed mood, QA) ·
// &at=x,y[,heading] start at a map point · &fire=TV-1|TV-2 start at a fire · &stream=0 (the terrain preloaded) ·
// &pop=0 (no groups) · &grass=0 · &hud=0 · &canopy=0 · &qa=1&savens=<name> (QA: an isolated persistent save) ·
// &god=1 (QA only: the hero does not faint).
// window.__road (QA): { scene, terrain, atmos, kit, structures, features, population, time, actors, hero, campaign,
//   text, hud, rig, groundY, mapGround, toWorld, teleport(x, y, heading), input(action, type), stats(), state() }.
import * as THREE from 'three';
import { getCameraRig } from '../../camera/camera.js';
import { getLockOn, getTarget } from '../../camera/lockon.js';
import { getCombatWorld } from '../../combat/combat.js';
import { STEP_ORDER } from '../../core/loop.js';
import { volumesFor } from '../../data/camera-volumes.js';
import { getActorWorld } from '../../actors/spawn.js';
import { getPhysWorld } from '../../phys/phys.js';
import { boxTris } from '../../phys/soup.js';
import { CAT } from '../../phys/math.js';
import { createAtmosphere } from '../../render/atmosphere.js';
import { SOFTWARE_RENDERER } from '../../render/pipeline.js';
import { createNightTerrainPalette } from '../../render/night-terrain.js';
import { setStateMix } from '../../render/style.js';
import { createWorldMarkers, createWorldUI } from '../../render/worldui.js';
import { createHud } from '../../ui/hud.js';
import { createText } from '../../ui/text.js';
import { createKitDressing } from '../../world/props.js';
import { createGrass } from '../../world/grass.js';
import { loadTerrain } from '../../world/terrain.js';
import { setGate } from '../../progression/gates.js';
import { rl } from '../../progression/roguelite.js';
import { gainBirdXp } from '../../progression/death.js'; // W-75
import { createCampaign } from '../shire/campaign.js';
import { AREA_ID, BRUINEN, EDGE, FIRES, GROUPS, LINES, LINES_FORD, newRoadWorld, P, PROPS_URL, SAVE_KEY, TERRAIN_AREA, WATER, zoneBuilt } from './data.js';
import { createFord } from './ford.js'; // W-52b
import { createFlood } from './flood.js'; // W-52b
import { createUnstuck } from '../../phys/unstuck.js'; // W-73 (the W-72 net)
import { getOrcHorns } from '../../actors/orc/tactics.js'; // W-52b (W-51c)
import { getBurningTrees } from '../../world/burning-tree.js'; // W-52b (W-51c)
import { createFeatures } from './features.js';
import { createCaches, ROAD_CACHES, ROAD_CHEST_ROWS } from '../shire/caches.js'; // W-59
import { createChestMarks } from '../shire/chest-marks.js'; // W-59 (the W-64 glint, the road's own rows)
import { createRoadPopulation } from './population.js';
import { HUB_EXIT, HUB_URL, LINES_HUB } from './data.js'; // W-53: the Ford → hub hook
import { switchArea } from '../registry.js'; // W-53
import { createStructures } from './structures.js';
import { applyRoadMoods, createRoadTime } from './time.js';

/**
 * The terrain stream's layer pool. 52 > every tile whose box lies within the unload radius (192 m) of a point (≤ 49):
 * a flush (a teleport, a rope, the travel) can then never wait for a free slot — with a full pool the build of
 * src/world/terrain.js waits for a slot in a generator loop that src/world/tiles.js flushAll runs without a budget, and
 * the page hangs (seen in the W-52a QA with 30 layers; the Shire's 30 is the same latent case — reported).
 */
const STREAM_POOL = 52;

/** Map heading (degrees clockwise from north) → the actor yaw (W-04: 0 faces +Z = south). */
export const yawOfHeading = (deg) => Math.PI - (deg * Math.PI) / 180;

export async function createScene(ctx) {
  const t0 = performance.now();
  const Q = ctx.params;
  // --- the entry: the dev / test entry runs on an in-memory record until the Shire's exit calls the hook (see above) ---
  const fromShire = Q.get('from') === 'shire';
  if (!fromShire && !ctx.qa && Q.get('save') !== '0') Q.set('save', '0');
  if (!fromShire && !Q.get('chapter')) Q.set('chapter', 'volgyzugoly-fele');
  // (the map of this road is not baked yet — W-61 / mapbake: no map rather than the prototype's Shire map)
  if (typeof history !== 'undefined' && !new URLSearchParams(location.search).has('maparea')) {
    const u = new URL(location.href);
    u.searchParams.set('maparea', '0');
    history.replaceState(null, '', u.toString());
  }
  ctx.softwareRenderer = SOFTWARE_RENDERER.test(ctx.core?.rendererString || '');
  applyRoadMoods();
  const scene = new THREE.Scene();
  scene.name = AREA_ID;
  ctx.scene = scene;
  const phys = getPhysWorld(ctx);
  getCombatWorld(ctx);
  const rig = getCameraRig(ctx);
  rig.setMode('34');
  const timing = {};
  const lap = (k, s) => (timing[k] = Math.round(performance.now() - s));
  const toWorld = (x, y) => ({ X: x, Z: -y });

  // --- the terrain (streamed round the focus) ---------------------------------------------------------------------
  if (Q.get('setpiece') === '1' && !Q.get('fire') && !Q.get('at')) Q.set('fire', 'TV-3'); // W-52b: the set-piece's test entry
  const startFire = FIRES[Q.get('fire')] || null;
  const atQ = (Q.get('at') || '').split(',').map(Number);
  const startAt = atQ.length >= 2 && atQ.every(Number.isFinite) ? { at: [atQ[0], atQ[1]], heading: atQ[2] ?? 90 } : startFire ? startFire.stand : P.start;
  const focus = { x: startAt.at[0], z: -startAt.at[1] };
  let s0 = performance.now();
  const terrain = await loadTerrain(ctx, { scene, phys, area: TERRAIN_AREA, stream: Q.get('stream') === '0' ? null : { pool: STREAM_POOL, focus: () => focus } });
  lap('terrain', s0);
  const mapGround = (x, y) => {
    const g = terrain.heightAt(x, -y);
    return g === g ? g : terrain.heightfield.heightNoHole(x, -y);
  };
  const groundY = (X, Z, nearY = null) => {
    const from = (nearY ?? mapGround(X, -Z)) + 2.2;
    const g = phys.groundHeight(X, from, Z, 8);
    return Number.isFinite(g) ? g : mapGround(X, -Z);
  };

  // --- the atmosphere, the water -----------------------------------------------------------------------------------
  s0 = performance.now();
  const atmos = await createAtmosphere(ctx, { scene, terrain, state: 'morning' });
  ctx.atmos = atmos;
  ctx.time = atmos.time;
  for (const w of WATER) atmos.water.add({ name: w.name, path: w.path.map(([x, y]) => [x, -y]), width: w.width, level: w.level, flow: w.flow, palette: 'bruinen' });
  // W-52b: the Bruinen (N → S) past the upper shoal and over the Ford
  atmos.water.add({ name: 'bruinen', path: BRUINEN.pts.map(([x, y]) => [x, -y]), width: BRUINEN.width, level: BRUINEN.level, flow: BRUINEN.flow, palette: 'bruinen' });
  lap('atmos', s0);

  // --- the kits -----------------------------------------------------------------------------------------------------
  s0 = performance.now();
  const kit = await createKitDressing(ctx, { scene, terrain, atmos, area: AREA_ID, url: PROPS_URL });
  lap('kit', s0);
  const grass = Q.get('grass') !== '0' ? await createGrass(ctx, { scene, terrain, atmos }) : null;
  const heroTrample = { t: null };

  // --- the streaming: the start's tiles (their physics) behind the loading screen -----------------------------------
  s0 = performance.now();
  await terrain.stream?.flush(focus.x, focus.z);
  lap('flush', s0);

  // --- the actors -------------------------------------------------------------------------------------------------
  s0 = performance.now();
  const seed = Q.has('seed') ? +Q.get('seed') >>> 0 : (Math.random() * 4294967296) >>> 0;
  const actors = getActorWorld(ctx, { seed });
  const shimTeleport = (h) => {
    const orig = h.teleport;
    h.teleport = (x, z, yaw, yy = null) => orig(x, z, yaw, yy ?? groundY(x, z));
    return h;
  };
  const spawnEnemy0 = actors.spawnEnemy.bind(actors);
  actors.spawnEnemy = async (type, opts = {}) => {
    const e = await spawnEnemy0(type, opts);
    shimTeleport(e);
    // an enemy on a tile whose physics is not streamed in is PARKED (no AI, held on the baked height): the Shire's rule
    const ai0 = e.stepAI;
    e.stepAI = (frame) => {
      if (!e.parked) ai0(frame);
    };
    e.teleport(opts.x ?? e.actor.x, opts.z ?? e.actor.z, opts.yaw ?? e.actor.yaw);
    return e;
  };
  const st = toWorld(...startAt.at);
  const hero = shimTeleport(await actors.spawnHero({ x: st.X, z: st.Z, yaw: yawOfHeading(startAt.heading) }));
  hero.autoRespawn = false;
  hero.spawn.x = st.X;
  hero.spawn.z = st.Z;
  hero.teleport(st.X, st.Z, yawOfHeading(startAt.heading));
  lap('hero', s0);

  // --- UI ---------------------------------------------------------------------------------------------------------------
  const text = createText();
  text.attach(ctx);
  const hud = createHud({ bus: ctx.bus, getHero: () => actors.hero?.fighter || null, ctx });
  const worldui = createWorldUI({ capacity: 64 });
  const markers = createWorldMarkers({ ctx, ui: worldui, actors });
  const hudOff = Q.get('hud') === '0';
  if (hudOff) hud.setVisible(false);
  scene.add(worldui.mesh);

  // --- the campaign (the record, the roguelite loop, the rest menu) ----------------------------------------------------
  const fires = Object.fromEntries(Object.values(FIRES).map((F) => [F.id, { x: F.stand.at[0], z: -F.stand.at[1], yaw: yawOfHeading(F.stand.heading) }]));
  let resetting = false;
  let population = null;
  let features = null;
  let time = null;
  let structures = null;
  let ford = null; // W-52b
  let flood = null; // W-52b
  const fade = document.createElement('div');
  fade.id = 'road-fade';
  fade.style.cssText = 'position:fixed;inset:0;z-index:29;background:#05060a;opacity:0;pointer-events:none;transition:opacity .6s';
  document.body.appendChild(fade);
  const setFade = (on) => {
    fade.style.opacity = on ? '1' : '0';
  };
  async function travelTo(id) {
    const f = fires[id];
    if (!f || resetting) return false;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 60 : 500));
    focus.x = f.x;
    focus.z = f.z;
    if (terrain.stream && !terrain.stream.resident(f.x, f.z)) await terrain.stream.flush(f.x, f.z);
    getLockOn(ctx).release?.(0);
    hero.teleport(f.x, f.z, f.yaw);
    rig.snap();
    campaign.state.world.lastFire = id;
    campaign.prog.save();
    await population?.settle();
    setFade(false);
    resetting = false;
    ctx.bus.emit('road:travel', { fire: id });
    return true;
  }
  /** A short fade: the hero to a world point (its tiles streamed in) — the ropes. */
  async function moveHero(X, Z, yaw, ms = 450, nearY = null) {
    if (resetting) return false;
    resetting = true;
    hero.fighter.controlLock = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 60 : ms));
    focus.x = X;
    focus.z = Z;
    if (terrain.stream && !terrain.stream.resident(X, Z)) await terrain.stream.flush(X, Z);
    getLockOn(ctx).release?.(0);
    // (`nearY`: the floor to stand on where the terrain lies below it — the Bridge's deck over the gorge)
    hero.teleport(X, Z, yaw, nearY != null ? groundY(X, Z, nearY) : null);
    rig.snap();
    hero.fighter.controlLock = false;
    setFade(false);
    resetting = false;
    return true;
  }
  const campaign = createCampaign(ctx, {
    hero, actors, text, hud, scene, fires,
    groundY: (X, Z) => groundY(X, Z),
    gateOf: (e) => e?.shireGate || 'k8',
    onKill: (e) => {
      population?.onKill(e);
    },
    travel: (id) => travelTo(id),
    waitInfo: (fire) => time?.waitInfo(fire) || { ok: false, reason: LINES.waitNo },
    waitOptions: (fire) => time?.waitOptions(fire) || null,
    wait: (fire, to) => {
      const r = time?.wait(fire, to) || { ok: false };
      if (r.ok) timeJump();
      return r;
    },
  });
  const state = campaign.state;
  // the area of this record now (the XP pile's place: src/progression/death.js reads state.world.area)
  state.world.area = AREA_ID;
  const W0 = state.world[SAVE_KEY] && typeof state.world[SAVE_KEY] === 'object' ? state.world[SAVE_KEY] : (state.world[SAVE_KEY] = newRoadWorld());
  for (const [k, v] of Object.entries(newRoadWorld())) if (!(k in W0)) W0[k] = v;
  for (const k of ['rz3', 'tower', 'time']) for (const [kk, v] of Object.entries(newRoadWorld()[k])) if (!(kk in W0[k])) W0[k][kk] = v;
  const road = W0;
  // the gate of the road (TERV-2b K7…): a record arriving without one of the road's gates starts at K7
  if (!/^k(7|8|8p|9|10)$|^set$/.test(rl(state).gate || '')) setGate(state, 'k7');
  // a Shire pile shown on this map would sit at the Shire's coordinates: hide it (it stays in the record for the Shire)
  if (state.world.drop && state.world.drop.area !== AREA_ID) campaign.entities?.pile?.place(null);
  // a load at a lit fire of the road (its last fire) — not for a dev start point
  if (!Q.get('at') && !startFire && state.world.lastFire && fires[state.world.lastFire] && state.world.litFires.includes(state.world.lastFire)) {
    const f = fires[state.world.lastFire];
    focus.x = f.x;
    focus.z = f.z;
    if (terrain.stream && !terrain.stream.resident(f.x, f.z)) await terrain.stream.flush(f.x, f.z);
    hero.teleport(f.x, f.z, f.yaw);
  }

  // --- the time (7.6) -----------------------------------------------------------------------------------------------
  time = createRoadTime(ctx, { atmos, record: road.time, save: () => campaign.prog.save(), fixed: ['day', 'night', 'dawn'].includes(Q.get('time')) ? Q.get('time') : null });
  ctx.text = ctx.text || text;
  async function timeJump() {
    if (resetting) return;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 60 : 500));
    await population?.settle();
    setFade(false);
    resetting = false;
  }

  // --- the built pieces, the interactions ---------------------------------------------------------------------------
  s0 = performance.now();
  structures = createStructures(ctx, { scene, kit, phys, atmos, mapGround, text, road, hero });
  lap('structures', s0);
  // the W-14 grass gives way inside the cave, the cellar and its ramp (stone floors)
  if (grass) {
    const C = P.cave;
    const CL = P.tower.cellar;
    for (const [x0, y0, x1, y1] of [[C.room[0] - 1, C.mouth[1] - 1, C.room[2] + 1, C.chamber[3] + 1], [CL.x0 - 0.5, CL.y0 - 13.5, CL.x1 + 0.5, CL.y1 + 0.5]]) {
      for (let y = y0; y <= y1 + 1e-6; y += 0.75) for (let x = x0; x <= x1 + 1e-6; x += 0.75) grass.exclude(x, -y, 0.7, { value: 0, soft: 0.2 });
    }
  }

  // --- rest, faint, respawn -------------------------------------------------------------------------------------------
  async function restAndReset(reason, at = null) {
    if (resetting) return false;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 120 : 650));
    getLockOn(ctx).release?.(0);
    const fid = campaign.currentFire();
    const spot = at || (fid && fires[fid] ? fires[fid] : { x: st.X, z: st.Z, yaw: yawOfHeading(startAt.heading) });
    focus.x = spot.x;
    focus.z = spot.z;
    if (terrain.stream && !terrain.stream.resident(spot.x, spot.z)) await terrain.stream.flush(spot.x, spot.z);
    hero.respawn({ x: spot.x, z: spot.z, yaw: spot.yaw });
    rig.snap();
    campaign.hooks.beforeReset(reason);
    structures.ridgeArena.reset();
    structures.towerArena.reset();
    flood?.onReset(reason); // W-52b: a try of "Az ár" ends with the faint / the rest
    await population?.onReset(reason);
    campaign.hooks.afterRespawn(reason);
    features?.syncPile();
    setFade(false);
    resetting = false;
    if (reason === 'rest' && Q.get('restmenu') !== '0') campaign.openMenu();
    return true;
  }
  let deadAt = -1;
  const offDied = ctx.bus.on('sandbox:heroDied', (e) => {
    deadAt = e.frame;
    features.onFaint(e.frame);
  });
  features = createFeatures(ctx, { hero, campaign, text, hud, road, groundY, mapGround, toWorld, yawOfHeading, structures, restAndReset, moveHero, time, atmos, snap: () => rig.snap() });
  features.syncPile();
  // W-59: the road's 7 loot II caches (no prop: a ranger's cache / a pack on the ground) and their W-64 glints
  const caches = createCaches(ctx, { rows: ROAD_CACHES, state: campaign.state, hero, text, groundY, save: () => campaign.prog.save(), applyHero: () => campaign.applyHero?.(false) });
  const chestMarks = await createChestMarks(ctx, { scene, hero, state: campaign.state, groundY: (X, Z) => groundY(X, Z), toWorld, rows: ROAD_CHEST_ROWS, built: (z) => zoneBuilt(z) });


  // --- W-52b: the W-51c / W-51d hooks (the orc horns, the burning pines, the chief's camp, the crebain's hiding spots) --
  // the kit's trees of the road (props.json: their places for the torch orc's pines and the crebain's shelter)
  const treeGrid = new Map();
  try {
    const props = await (await fetch(PROPS_URL)).json();
    let n = 0;
    for (const it of props.items || []) {
      if (!it.kit || !/^tree_/.test(it.kit) || !it.at) continue;
      const [x, y] = it.at;
      const k = `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
      if (!treeGrid.has(k)) treeGrid.set(k, []);
      treeGrid.get(k).push({ x, y, s: it.scale || 1, kind: it.kit, id: `road-tree-${n++}` });
    }
  } catch (err) {
    console.warn('road: the tree list was not read', err);
  }
  const treesNear = (x, y, r) => {
    const out = [];
    for (let gx = Math.floor((x - r) / 16); gx <= Math.floor((x + r) / 16); gx++) {
      for (let gy = Math.floor((y - r) / 16); gy <= Math.floor((y + r) / 16); gy++) {
        for (const t of treeGrid.get(`${gx},${gy}`) || []) if (Math.hypot(t.x - x, t.y - y) <= r) out.push(t);
      }
    }
    return out;
  };
  // W-51c: the torch orc's pines (ctx.treeSource — the burning tree registers them on first sight)
  ctx.treeSource = (X, Z, within) =>
    treesNear(X, -Z, within)
      .filter((t) => /pine/.test(t.kind))
      .map((t) => ({ x: t.x, z: -t.y, h: 11 * t.s, id: t.id, kind: 'pine' }));
  const burningTrees = getBurningTrees(ctx);
  const orcHorns = getOrcHorns(ctx);
  // the orc horn's answer: the nearest band of a built zone that is not up yet (population.reinforce)
  ctx.orcHorn = { reinforce: (e) => population?.reinforce(e.x, -e.z) || null };
  // V05: the camp fire of the orc band (night) — the chief's kick (Ú-18 #5) and the chained hill troll's arena
  const campAt = P.cave.campFire;
  const campFireFx = atmos.fires?.add({ position: [campAt[0], mapGround(...campAt) + 0.18, -campAt[1]], kind: 'campfire', lit: false }) || null;
  const campFire = { x: campAt[0], z: -campAt[1], handle: campFireFx, out: true };
  const campArena = { props: [], take() {}, refuges: [], shade: () => false, fire: campFire, collapse() {} };
  // W-51d: the crebain's hiding spots — under a tree's crown (2.5 m), inside the cave or the cellar, at the foot of the
  // cliff path's rock (its south side)
  ctx.crebainArena = {
    shelter(X, Z) {
      const x = X;
      const y = -Z;
      if (treesNear(x, y, 2.6).length) return true;
      const CL = P.tower.cellar;
      if (structures?.cave?.inside?.(x, y, hero.actor.y) || (x > CL.x0 && x < CL.x1 && y > CL.y0 && y < CL.y1 && hero.actor.y < CL.under)) return true;
      return false;
    },
    groundY: (X, Z) => groundY(X, Z),
    onAlarm: () => false, // (the nearest unaware group answers: W-51d's default)
    // W-75: a bird shot down (an arrow / a throw) — its 5 xp into the record (TERV-2b #32)
    onBird(e) {
      const xp = gainBirdXp(state, e.xp);
      if (!xp) return;
      ctx.bus.emit('progression:xp', { xp, total: state.xp, type: 'crebain-bird', id: null }); // (no remains: no wisps from the flock's hidden figure)
      campaign.prog.save();
    },
  };

  // --- the population (7.7) -------------------------------------------------------------------------------------------
  s0 = performance.now();
  population = createRoadPopulation(ctx, {
    actors, hero, road, toWorld, yawOfHeading,
    isNight: () => time.isNight(),
    arenas: { ridge: structures.ridgeArena, tower: structures.towerArena, camp: campArena },
    // W-52b: Ú-18's camp (W-51c): the fire and the sleepers its horn wakes (the band's passive members)
    chiefArena: (rec) => ({
      fire: campFire,
      get adds() {
        return [...rec.ents.values()].filter((e) => e.brain?.passive && e.fighter?.alive);
      },
    }),
    save: () => campaign.prog.save(),
    onOnce(g, e) {
      if (g.once === 'tower') {
        road.tower.slain = true;
        road.tower.petrified = !!(e.petrified || e.fighter?.petrified);
        campaign.crossGate('k10');
        text.show('toast', e.petrified ? `${LINES.petrified}\n${LINES.towerSlain}` : LINES.towerSlain, { frames: 300 });
      } else if (g.once === 'grey') {
        road.grey = true;
        text.show('toast', LINES.greySlain, { frames: 300 });
      } else if (g.once === 'chief') {
        text.show('toast', LINES_FORD.chiefSlain, { frames: 300 }); // W-52b (the reward: the campaign's KILL_MINIS)
      }
    },
  });
  await population.settle();
  // the types the director spawns later: one of each, parked off the play area for the warm-up, gone after a second
  const warmCast = [];
  if (Q.get('pop') !== '0') {
    const have = new Set(actors.enemies.map((e) => e.def?.id));
    const types = new Set(GROUPS.flatMap((g) => g.members.map((m) => m.type)));
    if (!road.flood.done) types.add('rider'); // W-52b: the set-piece's Riders (no hitch when they come up the bank)
    for (const t of types) {
      if (have.has(t)) continue;
      try {
        const e = await actors.spawnEnemy(t, { x: 24 + warmCast.length * 3, z: -140, yaw: 0, ownHorse: false });
        if (e.brain) e.brain.passive = true;
        warmCast.push(e);
      } catch (err) {
        console.warn(`road: the warm cast ${t} was not spawned`, err);
      }
    }
  }
  lap('population', s0);

  // --- W-52b: V07–V09 (ford.js: the river's walls, the fences, the V07 bar, RZ-4) and the set-piece "Az ár" (flood.js) ---
  // the test entry: `&setpiece=1` → at TV-3 (the white stone at the trail's foot); `&flood=done` → after it (QA)
  if (Q.get('flood') === 'done' && !road.flood.done) Object.assign(road.flood, { done: true, branch: 'survive', reward: true });
  s0 = performance.now();
  ford = createFord(ctx, { scene, kit, phys, mapGround, toWorld, hero, road, text, features, save: () => campaign.prog.save(), snap: () => rig.snap() });
  flood = await createFlood(ctx, { scene, kit, atmos, actors, hero, campaign, road, text, hud, features, ford, mapGround, groundY, toWorld, yawOfHeading, save: () => campaign.prog.save() });
  lap('ford', s0);

  // --- the edge of the baked world: tall walls round the walkable rectangle --------------------------------------------
  {
    const seg = ([ax, ay], [bx, by]) => {
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      const hx = Math.abs(bx - ax) / 2 + 0.5;
      const hy = Math.abs(by - ay) / 2 + 0.5;
      const tr = boxTris(-hx, -40, -hy, hx, 160, hy);
      const tris = [];
      for (let i = 0; i < tr.length; i += 3) tris.push(cx + tr[i], tr[i + 1], -cy + tr[i + 2]);
      phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'road-edge' });
    };
    const E = EDGE;
    seg([E.x0, E.y0], [E.x1, E.y0]);
    seg([E.x0, E.y1], [E.x1, E.y1]);
    seg([E.x0, E.y0], [E.x0, E.y1]);
    seg([E.x1, E.y0], [E.x1, E.y1]);
  }

  // --- the 3/4 camera: the cave's and the cellar's interior volumes; the canopy ------------------------------------------
  rig.installTopdown();
  const vset = { base: { yaw: 0 }, volumes: [structures.cave.volume, structures.cellar.volume], vistas: [] };
  rig.topdown.setVolumes(volumesFor(AREA_ID, { [AREA_ID]: vset }));
  rig.follow(hero.subject);
  rig.snap?.();
  if (kit?.setCanopy && Q.get('canopy') !== '0') {
    const chest = { x: 0, y: 0, z: 0 };
    kit.setCanopy({
      regions: [[0, 128, 960, 768]],
      focus: () => {
        if (rig.mode && rig.mode !== '34') return null;
        chest.x = hero.actor.x;
        chest.y = hero.actor.y + 1.1;
        chest.z = hero.actor.z;
        return chest;
      },
    });
  }
  ctx.mainObjective = () => features?.objective() || null;

  // --- the late updates ------------------------------------------------------------------------------------------------
  let lastT = performance.now();
  let renderFrames = 0;
  let caveW = 0;
  // W-68: the night road a pale wet grey earth (its brown path read like the grass at night; the Shire's W-40b way)
  const nightPalette = createNightTerrainPalette(terrain, { 0: '#394632', 1: '#4d5939', 2: '#5a623f', 4: '#9a968a', 5: '#6e665a', 10: '#6c6e58' });
  scene.onBeforeRender = (renderer, sc, camera) => {
    if (renderFrames === 0) {
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    atmos.update(camera, dt);
    const w = atmos.time.weights;
    setStateMix(w.night > 0.02 ? { dusk: Math.min(1, w.night) } : null);
    nightPalette(Math.min(1, w.night || 0) * 0.9);
    terrain.update(camera, dt);
    if (grass) {
      heroTrample.t ||= grass.addTrampler({ radius: 0.5 });
      heroTrample.t.set(hero.actor.x, hero.actor.y, hero.actor.z);
      grass.update(camera, dt);
    }
    kit?.update(camera, dt);
  };

  let inputPlaying = false;
  let rescues = 0;
  let parkedNow = 0;
  function parkEnemies() {
    if (!terrain.stream) return;
    parkedNow = 0;
    for (const e of actors.enemies) {
      const a = e.actor;
      if (!terrain.stream.resident(a.x, a.z)) {
        if (!e.parked) e.parked = { x: a.x, z: a.z, yaw: a.yaw };
        const pk = e.parked;
        if (Math.abs(a.y - mapGround(pk.x, -pk.z)) > 0.05 || a.x !== pk.x || a.z !== pk.z) e.teleport(pk.x, pk.z, pk.yaw, mapGround(pk.x, -pk.z));
        parkedNow++;
      } else if (e.parked) {
        const pk = e.parked;
        e.parked = null;
        e.teleport(pk.x, pk.z, pk.yaw);
      }
    }
  }
  const godMode = !!ctx.qa && Q.get('god') === '1';
  const lock = getLockOn(ctx);
  const LP = { x: 0, y: 0, z: 0 };
  const loadMs = Math.round(performance.now() - t0);
  const stats = () => ({
    loadMs,
    timing: { ...timing },
    terrain: { ...terrain.stats, drawn: [...(terrain.stats.drawn || [])], stream: terrain.stream ? { ...terrain.stream.streamer.stats, ...terrain.stream.stats, pool: terrain.stream.pool } : null },
    kit: kit ? { ...kit.stats.static, trees: { ...kit.stats.trees }, kits: [...kit.kits.keys()] } : null,
    structures: { ...structures.stats },
    calls: ctx.core.pipeline?.sceneCalls,
    renderCalls: ctx.renderer.info.render.calls,
    programs: ctx.renderer.info.programs?.length ?? 0,
    time: atmos.time.state,
    rescues,
    parked: parkedNow,
  });

  // --- W-73: the W-72 unstuck net (src/phys/unstuck.js) on the road: a hero wedged in a pocket goes back to his last safe
  // spot (or the current fire) — never during "Az ár" (its fight / warning / flood), a boss fight (the boss bar), a fade
  // or a rope move; the net itself holds off in a fight (a hit / a combat action in the last 5 s)
  const unstuck = createUnstuck(ctx, {
    hero,
    phys,
    blocked: () => {
      if (resetting || hero.fighter.controlLock) return true;
      const fm = flood?.state?.().mode;
      if (fm && fm !== 'idle' && fm !== 'done') return true;
      return !!hud.boss?.state?.on;
    },
    accept: () => true,
    fallback: () => {
      const fid = campaign.currentFire();
      if (fid && fires[fid]) {
        travelTo(fid);
        return true;
      }
      return { x: st.X, z: st.Z, yaw: yawOfHeading(startAt.heading) };
    },
    fade: (on) => setFade(on),
    snap: () => rig.snap(),
  });
  const api = {
    scene,
    caches, // W-59
    chestMarks, // W-59
    camera: ctx.camera,
    order: STEP_ORDER.ai,
    terrain,
    atmos,
    kit,
    grass,
    structures,
    get features() {
      return features;
    },
    get population() {
      return population;
    },
    ford, // W-52b
    flood,
    unstuck, // W-73
    get time() {
      return time;
    },
    actors,
    hero,
    campaign,
    road,
    fires,
    travelTo,
    moveHero,
    text,
    hud,
    rig,
    worldui,
    groundY,
    mapGround,
    toWorld,
    yawOfHeading,
    restAndReset,
    stats,
    /** QA: a fade / move / rest in progress. */
    get busy() {
      return resetting;
    },
    /** Puts the hero at a map point (QA, debug): the stream loads the tiles there first; `near`: the floor's height (the Bridge's deck). */
    async teleport(x, y, heading = 90, near = null) {
      const w = toWorld(x, y);
      focus.x = w.X;
      focus.z = w.Z;
      if (terrain.stream && !terrain.stream.resident(w.X, w.Z)) await terrain.stream.flush(w.X, w.Z);
      // (a flush that raced loads in flight can leave the tile a few frames short: wait for its physics)
      for (let i = 0; i < 240 && terrain.stream && !terrain.stream.resident(w.X, w.Z); i++) await new Promise((r) => setTimeout(r, 16));
      hero.teleport(w.X, w.Z, yawOfHeading(heading), near != null ? groundY(w.X, w.Z, near) : null);
      rig.snap();
    },
    input: (action, type = 'tap') => ctx.input?.qaInput({ player: 0, action, type, value: null }),
    state: () => ({
      area: state.world.area,
      gate: rl(state).gate,
      lastFire: state.world.lastFire,
      lit: [...state.world.litFires],
      time: time.debug(),
      pop: population.debug(),
      flood: flood.state(), // W-52b
      ford: ford.debug(),
      features: features.debug(),
      volume: rig.topdown.volume?.id || null,
      ledge: structures.phase,
      hero: { x: +hero.actor.x.toFixed(2), y: +(-hero.actor.z).toFixed(2), h: +hero.actor.y.toFixed(2), hp: Math.round(hero.fighter.hp), hpMax: hero.fighter.hpMax, alive: hero.fighter.alive, level: state.level, crouch: !!hero.crouch?.on },
    }),
    onStep: null,
    step(frame) {
      if (!inputPlaying && ctx.input?.setPlaying) {
        ctx.input.setPlaying(true);
        inputPlaying = true;
      }
      focus.x = hero.actor.x;
      focus.z = hero.actor.z;
      if (terrain.stream && hero.fighter.alive && frame % 15 === 0) {
        const g = mapGround(hero.actor.x, -hero.actor.z);
        // (the cave's room is under the rock heights' terrain: its floor is the area's own)
        const inCave = structures.cave.inside(hero.actor.x, -hero.actor.z, hero.actor.y);
        if (!inCave && hero.actor.y < g - 4 && terrain.stream.resident(hero.actor.x, hero.actor.z)) {
          hero.teleport(hero.actor.x, hero.actor.z, hero.actor.yaw);
          rescues++;
        }
      }
      parkEnemies();
      if (frame === 60 && warmCast.length) for (const e of warmCast.splice(0)) if (actors.enemies.includes(e)) actors.despawn(e);
      actors.step(frame);
      time.step(frame);
      population.step(frame);
      structures.step(frame);
      // W-52b: the Bruinen's valley in the clear afternoon until the set-piece is done (TERV-2 7.6)
      if (frame % 30 === 0) time.override(!road.flood.done && hero.actor.x > 768 && !['day', 'night', 'dawn'].includes(Q.get('time')) ? 'noon' : null);
      ford.step(frame);
      flood.step(frame);
      orcHorns.step(frame); // W-51c: the horn's reinforcements come even after the scout died
      burningTrees.step(frame); // W-51c: a pine burns on after its torch man died
      unstuck.step(frame); // W-73 (the W-72 net: a pocket → the last safe spot)
      if (campFire.handle && frame % 30 === 0) {
        const night = time.isNight();
        if (campFire.handle.lit !== night) campFire.handle.setLit?.(night);
        campFire.out = !night;
      }
      // the cave's own light: the barrows' interior preset while the hero is in it
      const inCave = structures.cave.inside(hero.actor.x, -hero.actor.z, hero.actor.y) ? 1 : 0;
      if (inCave !== caveW) {
        caveW = inCave;
        atmos.setInterior(inCave, 'barrow');
      }
      if (api.onStep) api.onStep(frame);
      if (godMode && hero.fighter.alive && hero.fighter.hp < hero.fighter.hpMax * 0.5) hero.fighter.hp = hero.fighter.hpMax;
      const intent = ctx.input?.intent(0);
      const used = resetting || campaign.step(frame, intent);
      const usedF = features.step(frame, intent, used);
      caches.step(frame, intent, used || usedF); // W-59
      // W-53: the Ford → Rivendell hook — at the Road's end above the east bank, after "Az ár": the hub page (the
      // campaign's record goes on with `&from=road`; the dev entry's in-memory record cannot: the hub's own dev entry)
      {
        const nearExit = hero.fighter.alive && road.flood.done && !used && !usedF && Math.hypot(hero.actor.x - HUB_EXIT.at[0], -hero.actor.z - HUB_EXIT.at[1]) <= HUB_EXIT.r;
        if (nearExit !== !!api.hubPrompt) {
          api.hubPrompt = nearExit;
          if (nearExit) text.show('hint', LINES_HUB.prompt);
          else if (text.slots?.hint?.text === LINES_HUB.prompt) text.hide('hint');
        }
        if (nearExit && intent?.cmd.interact && !resetting) {
          resetting = true;
          campaign.prog.save();
          setFade(true);
          const branch = road.flood.branch === 'water' ? 'water' : 'survive';
          api.hubSwitch = switchArea(`${HUB_URL}${fromShire ? '&from=road' : `&flood=${branch}`}`, { areaId: 'rivendell', navigate: !ctx.qa || Q.get('hubgo') === '1' });
          if (ctx.qa && Q.get('hubgo') !== '1') {
            resetting = false; // (QA: the switch is recorded, the page stays)
            setFade(false);
          }
        }
      }
      chestMarks.step(frame); // W-59
      if (deadAt >= 0 && frame - deadAt > 170 && !resetting) {
        deadAt = -1;
        restAndReset('death');
      }
      hud.update(frame);
      text.tick(frame);
    },
    render(alpha) {
      if (renderFrames++ === 0) {
        worldui.install(ctx);
        if (ctx.softwareRenderer) ctx.core.pipeline?.dynres?.force?.(0.75);
      }
      actors.render(alpha);
      campaign.render();
      flood.render(); // W-52b (the Riders' horses)
      chestMarks.render(); // W-59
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
      offDied();
      features?.dispose();
      chestMarks?.dispose(); // W-59
      population?.dispose();
      flood?.dispose(); // W-52b
      ford?.dispose();
      delete ctx.treeSource;
      delete ctx.crebainArena;
      delete ctx.orcHorn;
      structures?.dispose();
      delete ctx.mainObjective;
      campaign.dispose();
      hud.dispose();
      text.dispose();
      markers.dispose();
      worldui.dispose();
      fade.remove();
    },
  };
  // the first entry: the arrival line
  if (!road.reached.V01 && !['TV-3', 'TV-4'].includes(startFire?.id)) {
    hud.banner?.(LINES.arrive, true, 'big');
    setTimeout(() => text.show('toast', LINES.intro, { frames: 300 }), ctx.qa ? 10 : 1800);
  }
  window.__road = api;
  window.__area = api;
  return api;
}
