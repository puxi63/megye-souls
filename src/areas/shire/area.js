// W-40a: the Shire — the real campaign area (TERV-2 3, 14.2 W-40a; registry scene `shire`, src/areas/registry.js
// AREAS.shire). main.js loads it in the game mode for `index.html?area=shire` (before the registry is regenerated:
// `&extra=areas/shire/area.js` — the chapter URL carries it). This first part: the relief of tx 0–6 (the Hill, Bag End,
// Hobbiton, the Party Field, the Water, the mill, the bridge — assets/world/shire/, tools/terrainbake), M01–M04, TM-1,
// RM-1 / RM-2, MT-1 / MT-2, the prologue (ME-R1 / ME-R1b, the mill's first fight: prologue.js) and the in-flow
// tutorial of M01 / M04 (tutorial.js). It puts together:
//   W-31 the low-poly terrain — STREAMED (src/world/terrain.js `stream`: a pool of array layers, the physics per tile)
//   W-35 the atmosphere (the Shire's night "Éj I", the dawn; the stylized water of the Water and the mill race)
//   W-32 / W-38 the kits (common + shire: assets/world/shire/props.json; the crouch-gap prompts, src/world/kit-hints.js)
//   W-36 the interiors (Bag End under kit-shire's smial_hillcap with its CLOSED round door and the kitchen window;
//        the mill floor, MO2) — assets/interiors/shire/
//   W-29 the 3/4 camera with the interiors' volumes and a vista on the Hill top; W-29 occlusion (installTopdown)
//   W-34a… the hero and the combat; the campaign's roguelite loop (campaign.js, from the W-PROTO glue): the save
//        (SAVE_NS.shire), the faint, the rest menu at TM-1; W-21 HUD / world UI / text; W-61 map (when baked)
//
// URL parameters (all optional): &fresh=1 a new campaign · &time=night|dawn|morning · &at=x,y[,yaw] start at a map
// point · &stage=<prologue stage> (QA / debug: jump the script) · &intro=0 no intro cards · &tut=0 no tutorial ·
// &stream=0 the terrain preloaded (A/B) · &hud=0 · &qa=1&savens=<name> (QA: an isolated save) · &save=0 in memory ·
// &rlbox=1 the campaign's debug box. W-42: &time=dusk|night2|day2|mistyDusk|mistyNight (a fixed look) · &time=free (the
// free cycle; &clock=<hours>) · &pop=0 (no director groups) · &elite=0 (no elites) · &elite=EM-n (that elite on every
// group that may take it) · &story=<state> (QA: the story's state).
// window.__shire (QA): { scene, terrain, atmos, kit, interiors, actors, hero, campaign, prologue, tut, text, hud, rig,
//   groundY, mapGround, toWorld, teleport(x, y, yaw), input(action, type), stats(), state() }.
import * as THREE from 'three';
import { getCameraRig } from '../../camera/camera.js';
import { getLockOn, getTarget } from '../../camera/lockon.js';
import { getCombatWorld } from '../../combat/combat.js';
import { STEP_ORDER } from '../../core/loop.js';
import { volumesFor } from '../../data/camera-volumes.js';
import { PRESETS } from '../../data/atmos.js';
import { getActorWorld } from '../../actors/spawn.js';
import { getPhysWorld } from '../../phys/phys.js';
import { createAtmosphere } from '../../render/atmosphere.js';
import { SOFTWARE_RENDERER } from '../../render/pipeline.js';
import { createNightTerrainPalette } from '../../render/night-terrain.js';
import { setStateMix } from '../../render/style.js';
import { createWorldMarkers, createWorldUI } from '../../render/worldui.js';
import { createHud } from '../../ui/hud.js';
import { createText } from '../../ui/text.js';
import { createInteriors } from '../../world/interior.js';
import { createKitHints } from '../../world/kit-hints.js';
import { createKitDressing } from '../../world/props.js';
import { createGrass } from '../../world/grass.js';
import { loadTerrain } from '../../world/terrain.js';
import { createCampaign, FIRST_LANTERN } from './campaign.js';
import { AREA_ID, INTERIORS, LINES2, newShireWorld, P as PL, P2, PROPS_URL, TERRAIN_AREA, WATER } from './data.js';
import { createBywater } from './bywater.js'; // W-40b: M05–M06, TM-2, the merchant, the cudgel task
import { applyGreenhillMood, createGreenhill } from './greenhill.js'; // W-40c: M07, MO6, RM-3, MT-3, ME-R2
import { createWoodyEnd } from './woodyend.js'; // W-40d: M08 Woody End, TM-3, the elves, ME-R3, MO3, RM-4, MT-4, the fox
import { TM3 } from './woodyend-data.js';
// W-40e: M09 Stock, the Golden Perch (TM-2b), the toll bridge (Ú-11); M10 the Marish (RM-5, MT-6); M11 the farm (TM-4, the dogs)
import { createStock } from './stock.js';
import { createMarish } from './marish.js';
import { createFarm } from './farm.js';
import { createInns } from './inns.js'; // W-40g: the Golden Perch's taproom, Maggot's kitchen (buried interiors)
import { createBossFerry } from './boss-ferry.js'; // W-43a: the ferry boss's arena (the test entry &boss=ferry, or M13 built)
// W-40f: M12 the causeway + MO5 the reedy bank (ME-R4's passes, the milestone, the objective line), M14 the crossing (the
// river, the poled ferry, the closing picture, TM-5, the exit hook towards W-52a's Rivendell road)
import { createCauseway } from './causeway.js';
import { createFerry } from './ferry.js';
import { CAMERA as CAMERA7, EAST, WALLS as WALLS7 } from './causeway-data.js';
import { FLOOR_Y as INN_FLOOR, innAt, innBox, INNS as INN_PLANS, OLD_STANDS, PLINTH as INN_PLINTH } from './inns-data.js';
import { CANOPY_REGIONS, TM2B, TM4, WALLS as WALLS5 } from './stock-data.js';
import { createShireRivers, deepAt as riverDeepAt } from './rivers.js';
import { createUnstuck } from '../../phys/unstuck.js'; // W-72
import { boxTris } from '../../phys/soup.js';
import { CAT } from '../../phys/math.js';
import { createPrologue } from './prologue.js';
// W-42: the population (3.6 / 4.7), the loot (3.8), the story's time of day (3.5), the guidance at the fires (W-21e)
import { defineCamp } from '../../actors/drover/camp.js';
import { oathEffects } from '../../progression/oaths.js';
import { rl } from '../../progression/roguelite.js';
import * as PS from '../../progression/state.js';
import { createShireGuidance } from './guidance.js';
import { createChestMarks } from './chest-marks.js'; // W-64: the openable containers' glint
import { createLoot } from './loot.js';
import { createPopulation, GROUPS, zoneAt, zoneBuilt } from './population.js';
import { createTimeStory } from './time-story.js';
import { createTutorial } from './tutorial.js';
import { createTeach } from './teach.js'; // W-62: the contextual hints' triggers
import { createCaches, CRATE_PLACEMENTS, SHIRE_CACHES } from './caches.js'; // W-59

/** Map heading (degrees clockwise from north) → the actor yaw (W-04: 0 faces +Z = south). */
export const yawOfHeading = (deg) => Math.PI - (deg * Math.PI) / 180;

/**
 * The Shire's moods on this page (TERV-2 3.5 / 4.1): `night` = "Éj I" (the prologue: moon #9fb2d6 0.4 at 40°, the blue-
 * violet sky #1a2433, river mist), `dawn` = "Hajnal" (the sun #ffd2a0 low from the east, the mist thinning), `morning`
 * = the Shire day. Values from the W-35 / W-PROTO Shire presets; the page's own copy (PRESETS is per page).
 */
export function applyShireMoods() {
  Object.assign(PRESETS.night, {
    label: 'Éj I (Megye)',
    sky: { zenith: 0x0b1226, horizon: 0x1a2433, sunGlow: 0.5, stars: 1, moon: 1, clouds: 0.25 },
    // W-68: more moon / sky fill (effective ambient × 1.42), still clearly night (NOTES-W68)
    light: { color: 0xa4b8dc, intensity: 0.55, el: 40, az: 150, shadow: 1, channel: 'moon' },
    hemi: { sky: 0x44567a, ground: 0x1a201c, intensity: 0.52 },
    fog: { color: 0x2e3a44, intensity: 1.0, d0: 0.012, H: 5, r0: 2, scatter: 1.0, scatterPow: 8, clearR: 10, clearK: 0.6 },
    exposure: 1.7,
    lut: 'night',
    mist: 0.25,
    maxDistance: null,
  });
  Object.assign(PRESETS.dawn, {
    label: 'Hajnal (Megye)',
    sky: { zenith: 0x5a6f96, horizon: 0xf0b48c, sunGlow: 0.9, stars: 0.1, moon: 0.2, clouds: 0.45 },
    light: { color: 0xffd2a0, intensity: 1.4, el: 8, az: 90, shadow: 1, channel: 'sun' },
    hemi: { sky: 0x9aa8c8, ground: 0x4a4434, intensity: 0.85 },
    fog: { color: 0xc8a89a, intensity: 0.8, d0: 0.008, H: 4, r0: 1, scatter: 0.7, scatterPow: 6, clearR: 14, clearK: 0.6 },
    exposure: 1.2,
    mist: 0.3,
    rain: 0,
    maxDistance: null,
  });
  Object.assign(PRESETS.morning, {
    label: 'Nappal (Megye)',
    sky: { zenith: 0x8db4d6, horizon: 0xe9e2c8, sunGlow: 0.5, stars: 0, moon: 0, clouds: 0.5 },
    light: { color: 0xfff0d2, intensity: 2.7, el: 40, az: 140, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xd4e2ee, ground: 0x76804c, intensity: 1.25 },
    fog: { color: 0xdfe4dc, intensity: 0.5, d0: 0.0018, H: 30, r0: 0, scatter: 0.4, scatterPow: 8 },
    exposure: 1.0,
    mist: 0,
    maxDistance: null,
  });
}

export async function createScene(ctx) {
  const t0 = performance.now();
  const Q = ctx.params;
  ctx.softwareRenderer = SOFTWARE_RENDERER.test(ctx.core?.rendererString || '');
  applyShireMoods();
  applyGreenhillMood(); // W-40c: the page's `mist` state is the Shire's rainy afternoon (M07)
  const scene = new THREE.Scene();
  scene.name = AREA_ID;
  ctx.scene = scene;
  const phys = getPhysWorld(ctx);
  getCombatWorld(ctx);
  const rig = getCameraRig(ctx);
  rig.setMode('34');
  const timing = {};
  const lap = (k, s) => (timing[k] = Math.round(performance.now() - s));

  // --- the terrain: streamed around the focus (the hero; until he exists, Bag End) ---------------------------------
  const focus = { x: PL.hearth[0], z: -PL.hearth[1] };
  let s0 = performance.now();
  const terrain = await loadTerrain(ctx, { scene, phys, area: TERRAIN_AREA, stream: Q.get('stream') === '0' ? null : { pool: 30, focus: () => focus } });
  lap('terrain', s0);
  const toWorld = (x, y) => ({ X: x, Z: -y });
  const mapGround = (x, y) => {
    const g = terrain.heightAt(x, -y);
    return g === g ? g : terrain.heightfield.heightNoHole(x, -y);
  };
  /** The ground under a WORLD point: the physics (terrain, floors, bridge) probed from just above the expected floor. */
  const groundY = (X, Z, nearY = null) => {
    const from = (nearY ?? mapGround(X, -Z)) + 2.2;
    const g = phys.groundHeight(X, from, Z, 8);
    return Number.isFinite(g) ? g : mapGround(X, -Z);
  };

  // --- the atmosphere, the water ------------------------------------------------------------------------------------
  // W-40c: `&time=rain` starts in the rainy afternoon of M07 (the page's `mist` state)
  const startTime = ['night', 'dawn', 'morning'].includes(Q.get('time')) ? Q.get('time') : Q.get('time') === 'rain' ? 'mist' : 'night';
  s0 = performance.now();
  const atmos = await createAtmosphere(ctx, { scene, terrain, state: startTime });
  ctx.atmos = atmos;
  ctx.time = atmos.time;
  for (const w of WATER) atmos.water.add({ name: w.name, path: w.path.map(([x, y]) => [x, -y]), width: w.width, level: w.level, flow: w.flow, palette: 'shire' });
  lap('atmos', s0);

  // --- the kits: Hobbiton, the garden, the mill yard, the bridge (common + shire) -----------------------------------
  s0 = performance.now();
  const kit = await createKitDressing(ctx, { scene, terrain, atmos, area: AREA_ID, url: PROPS_URL, extra: Q.get('caches') === '0' ? null : CRATE_PLACEMENTS }); // (W-59: + the loot II crates)
  lap('kit', s0);
  // W-40b: the W-14 grass on the STREAMED terrain (its tile-slot map follows the stream: grass.js setSlot) — ON by
  // default (the user, 2026-11-24; measured 60 fps on the UHD 630, +5 draws); `&grass=0` leaves it out (A/B)
  const grass = Q.get('grass') !== '0' ? await createGrass(ctx, { scene, terrain, atmos }) : null;
  const heroTrample = { t: null };
  // --- the interiors: Bag End (closed round door, kitchen window, smial_hillcap) and the mill (MO2) ------------------
  s0 = performance.now();
  const interiors = await createInteriors(ctx, {
    scene, atmos, phys,
    plans: [
      ...[INTERIORS.bagEnd, INTERIORS.mill, INTERIORS.dragon].map((p) => ({ url: p.url, at: p.at, y: p.floor })),
      // W-40g: the two buried interiors (inns-data.js: under the map, entered through their doors by a fade)
      ...Object.values(INN_PLANS).map((p) => ({ url: p.url, at: p.at, y: INN_FLOOR })),
    ],
  });
  // W-40g: a buried plan's shell is never seen from outside: its roof leaves the scene (the occlusion would show it
  // again on the way out), its walls are hidden while the hero is not in it (buriedShell, before interiors.update)
  const buried = Object.values(INN_PLANS).map((p) => interiors.plans.get(p.id)).filter(Boolean);
  for (const ex of buried) ex.mesh.roof?.removeFromParent();
  // their floors: the kit's floor tiles do not collide (the W-36 plans stand on the terrain or its pads) — one slab per
  // plan under its rooms + the plinth's margin (its top = the floor), before the hero is placed (a load at TM-2b / TM-4)
  for (const inn of Object.values(INN_PLANS)) {
    const b = innBox(inn, INN_PLINTH.margin);
    const hx = (b[2] - b[0]) / 2;
    const hz = (b[3] - b[1]) / 2;
    const t = boxTris(-hx, -0.5, -hz, hx, 0.5, hz);
    const tris = [];
    for (let i = 0; i < t.length; i += 3) tris.push((b[0] + b[2]) / 2 + t[i], INN_FLOOR - 0.5 + t[i + 1], -(b[1] + b[3]) / 2 + t[i + 2]);
    phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: `shire-inn-floor-${inn.id}` });
  }
  const buriedShell = (inId) => {
    for (const ex of buried) {
      const hide = ex.id !== inId;
      for (const m of [ex.mesh.walls, ex.mesh.facade, ex.mesh.shell]) if (m) m.userData.occHidden = hide;
    }
  };
  interiors.setMoon(startTime === 'night' ? 1 : 0);
  lap('interiors', s0);
  // W-40d (the W-42 observation: grass blades on the Green Dragon's taproom floor): the streamed W-14 grass is masked
  // out under the buildings that stand on the terrain (the inn, the mill) — not Bag End, whose plan lies under the Hill's turf
  if (grass) {
    for (const v of interiors.cameraVolumes().volumes) {
      if (!/green-dragon|mill/.test(v.id) || !v.cut) continue;
      const [x0, y0, x1, y1] = v.cut;
      for (let y = y0 - 0.3; y <= y1 + 0.3 + 1e-6; y += 0.75) for (let x = x0 - 0.3; x <= x1 + 0.3 + 1e-6; x += 0.75) grass.exclude(x, -y, 0.7, { value: 0, soft: 0.2 });
    }
  }

  // --- the streaming: everything around Bag End behind the loading screen (the physics tiles too) -------------------
  s0 = performance.now();
  await terrain.stream?.flush(focus.x, focus.z);
  lap('flush', s0);

  // --- the actors ---------------------------------------------------------------------------------------------------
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
    // W-40b: an enemy on a tile whose physics is not streamed in is PARKED (no AI, held on the baked height) — it
    // used to fall through the world (the mill man ME-01 of W-40a, the M06 bands far from the start)
    const ai0 = e.stepAI;
    e.stepAI = (frame) => {
      if (!e.parked) ai0(frame);
    };
    e.teleport(opts.x ?? e.actor.x, opts.z ?? e.actor.z, opts.yaw ?? e.actor.yaw);
    return e;
  };
  const st = toWorld(...PL.start.at);
  const hero = shimTeleport(await actors.spawnHero({ x: st.X, z: st.Z, yaw: yawOfHeading(PL.start.yaw) }));
  {
    // W-40g: a hero put into a buried interior's rooms (TM-2b / TM-4 inside, its doors' inner stands) stands on its
    // floor — the respawn, the travel and the load call teleport without a height
    const orig = hero.teleport;
    hero.teleport = (x, z, yaw, yy = null) => orig(x, z, yaw, yy ?? (innAt(x, -z, 0.3) ? groundY(x, z, INN_FLOOR) : null));
  }
  hero.autoRespawn = false;
  hero.spawn.x = st.X;
  hero.spawn.z = st.Z;
  hero.teleport(st.X, st.Z, yawOfHeading(PL.start.yaw));
  lap('hero', s0);

  // --- UI (W-21) ----------------------------------------------------------------------------------------------------
  const text = createText();
  text.attach(ctx);
  const hud = createHud({ bus: ctx.bus, getHero: () => actors.hero?.fighter || null, ctx });
  const worldui = createWorldUI({ capacity: 64 });
  const markers = createWorldMarkers({ ctx, ui: worldui, actors });
  const hudOff = Q.get('hud') === '0';
  if (hudOff) hud.setVisible(false);
  scene.add(worldui.mesh);
  const hints = kit ? createKitHints({ kit, text }) : null;

  // --- the campaign (the save, the roguelite loop, the rest menu) ----------------------------------------------------
  const tmW = toWorld(...PL.hearthStand.at);
  const tm2W = toWorld(...P2.hearthStand.at);
  const fires = {
    [FIRST_LANTERN]: { x: tmW.X, z: tmW.Z, yaw: yawOfHeading(PL.hearthStand.yaw) },
    'TM-2': { x: tm2W.X, z: tm2W.Z, yaw: yawOfHeading(P2.hearthStand.yaw) }, // W-40b: the Green Dragon (hub I)
    [TM3.id]: { x: TM3.stand.at[0], z: -TM3.stand.at[1], yaw: yawOfHeading(TM3.stand.yaw) }, // W-40d: Gildor's camp fire
    [TM2B.id]: { x: TM2B.stand.at[0], z: -TM2B.stand.at[1], yaw: yawOfHeading(TM2B.stand.yaw) }, // W-40e: the Golden Perch
    [TM4.id]: { x: TM4.stand.at[0], z: -TM4.stand.at[1], yaw: yawOfHeading(TM4.stand.yaw) }, //    W-40e: Maggot's kitchen
    'TM-5': { x: EAST.stand[0], z: -EAST.stand[1], yaw: yawOfHeading(EAST.standHeading) }, //         W-40f: the eastern stage's lantern
  };
  let prologue = null;
  let bywater = null;
  let greenhill = null;
  let woodyend = null; // W-40d
  let stock = null; // W-40e
  let marish = null; // W-40e
  let farmM = null; // W-40e
  let timeStory = null; // W-42
  let inns = null; // W-40g
  let population = null; // W-42
  let guidance = null; // W-42
  let chestMarks = null; // W-64
  let teach = null; // W-62
  let caches = null; // W-59
  let bossFerry = null; // W-43a
  let causeway = null; // W-40f
  let ferry = null; // W-40f
  /** W-40b: fast travel to a lit fire (the rest menu, the W-61 map): the stream loads the tiles there first. */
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
    await population?.settle(); // W-42: the groups round the fire, behind the fade
    setFade(false);
    resetting = false;
    ctx.bus.emit('shire:travel', { fire: id });
    return true;
  }
  /** W-40g: a door's short fade — the hero to a world point (its tiles streamed in), the lantern unchanged. */
  async function moveHero(X, Z, yaw, ms = 450) {
    if (resetting) return false;
    resetting = true;
    hero.fighter.controlLock = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ms));
    focus.x = X;
    focus.z = Z;
    if (terrain.stream && !terrain.stream.resident(X, Z)) await terrain.stream.flush(X, Z);
    getLockOn(ctx).release?.(0);
    hero.teleport(X, Z, yaw);
    rig.snap();
    hero.fighter.controlLock = false;
    setFade(false);
    resetting = false;
    return true;
  }
  ctx.mapTeleport = (x, z, yaw) => {
    // (the W-61 map's travel: the hero is put at the fire's arrival point — by its id when it is one of ours)
    // (W-40g: the map's baked travel points of TM-2b / TM-4 still name the W-40e door stands — OLD_STANDS)
    const id = Object.keys(fires).find((k) => Math.hypot(fires[k].x - x, fires[k].z - z) < 3 || (OLD_STANDS[k] && Math.hypot(OLD_STANDS[k][0] - x, -OLD_STANDS[k][1] - z) < 3));
    if (id) travelTo(id);
    else api.teleport(x, -z, (180 - (yaw * 180) / Math.PI));
  };
  const campaign = createCampaign(ctx, {
    hero, actors, text, hud, scene, fires,
    groundY: (X, Z) => groundY(X, Z),
    gateOf: (e) => e?.shireGate || 'k1',
    onKill: (e, g) => {
      // (W-42: the director first — its own groups, the drops and the elites of every Shire enemy)
      if (!population?.onKill(e, g) && !stock?.onKill(e, g) && !farmM?.onKill(e, g) && !woodyend?.onKill(e, g) && !greenhill?.onKill(e, g) && !bywater?.onKill(e, g)) prologue?.onKill(e, g);
    },
    travel: (id) => travelTo(id),
    waitInfo: (fire) => timeStory?.waitInfo(fire) || { ok: false, reason: 'A Megyében a napszak a történettel halad.' },
    waitOptions: (fire) => timeStory?.waitOptions(fire) || null,
    wait: (fire, to) => {
      const r = timeStory?.wait(fire, to) || { ok: false };
      if (r.ok) timeJump();
      return r;
    },
  });
  // --- W-69: the deep waters (the Water, Bywater pool) are not crossable: ACTOR_ONLY walls on their banks, lowered
  // under the bridge's deck and RM-2's plank (rivers.js; prologue.js opens RM-2's piece when the plank goes down)
  const rivers = createShireRivers(ctx, { phys, hero, text, campaign, groundY });
  ctx.shireRivers = rivers;
  // --- W-72: the unstuck net (src/phys/unstuck.js): a hero wedged in a pocket (no progress for 2 s despite the stick,
  // nowhere to walk out) goes back to his last safe spot on his own side — never in a fight, during the Rider's script
  // (the prologue's catch: rider / escape / gaffer), the ferry boss's arena, the crossing, a fade; the current fire
  // (a fast travel) when no safe spot is remembered
  const unstuck = createUnstuck(ctx, {
    hero,
    phys,
    blocked: () => {
      if (resetting) return true;
      const stage = campaign.state.world.shire?.stage;
      if (stage === 'rider' || stage === 'escape' || stage === 'gaffer') return true;
      if (bossFerry && /^(intro|fight)$/.test(bossFerry.debug().mode)) return true;
      return !!ferry && ferry.debug().mode !== 'idle';
    },
    accept: (s) => !riverDeepAt(s.x, -s.z, -0.3),
    fallback: () => {
      const fid = campaign.currentFire();
      if (fid && fires[fid]) {
        travelTo(fid);
        return true;
      }
      return { x: st.X, z: st.Z, yaw: yawOfHeading(PL.start.yaw) };
    },
    fade: (on) => setFade(on),
    snap: () => rig.snap(),
  });
  // --- W-42: the story's time of day (TERV-2 3.5): Éj I → … → the free cycle; the rain, the wind, the hearing -------
  {
    // (the prologue's record first: the story reads the progress of an older save — the same fill as prologue.js)
    const sw = campaign.state.world;
    if (!sw.shire || typeof sw.shire !== 'object') sw.shire = newShireWorld();
    for (const [k, v] of Object.entries(newShireWorld())) if (!(k in sw.shire)) sw.shire[k] = v;
  }
  timeStory = createTimeStory(ctx, {
    atmos, state: campaign.state, hero, interiors, grass, zoneAt, zoneBuilt,
    oathNight: () => !!oathEffects(campaign.state).night,
    fixed: Q.get('time'),
    seed: (campaign.state.t ?? 0) >>> 0,
    save: () => campaign.prog.save(),
  });
  if (ctx.qa && Q.get('story')) timeStory.setStory(Q.get('story'), 0);
  if (Q.get('time') === 'free') {
    timeStory.setStory('free', 0);
    if (Q.has('clock')) timeStory.record.free.clock = +Q.get('clock');
  }
  /** W-42: a wait at the fire moved the time: the modules' day / night configs and the groups, behind a fade. */
  async function timeJump() {
    if (resetting) return;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 60 : 500));
    await bywater?.onReset('wait');
    await greenhill?.onReset('wait');
    await woodyend?.onReset('wait'); // W-40d: the TM-3 wait — the elves gone in the morning
    await stock?.onReset('wait'); // W-40e
    await marish?.onReset('wait');
    await farmM?.onReset('wait');
    await population?.onReset('wait');
    await bossFerry?.onReset('wait'); // W-43a
    await causeway?.onReset('wait'); // W-40f
    await ferry?.onReset('wait');
    setFade(false);
    resetting = false;
  }
  const tut = createTutorial(ctx, { state: campaign.state, save: () => campaign.prog.save() });
  // a started new campaign must not start over on a reload: drop &fresh from the address (the real page only)
  if (Q.get('fresh') === '1' && !ctx.qa && typeof history !== 'undefined') {
    const u = new URL(location.href);
    u.searchParams.delete('fresh');
    history.replaceState(null, '', u.toString());
  }

  // --- rest, faint and the respawn (the proto's loop on the real area) -----------------------------------------------
  const fade = document.createElement('div');
  fade.id = 'shire-fade';
  fade.style.cssText = 'position:fixed;inset:0;z-index:29;background:#05060a;opacity:0;pointer-events:none;transition:opacity .6s';
  document.body.appendChild(fade);
  const setFade = (on) => {
    fade.style.opacity = on ? '1' : '0';
  };
  let resetting = false;
  /** Back at the current lantern (or the start, before TM-1 is lit): rest / faint / the prologue's "caught". */
  async function restAndReset(reason, at = null) {
    if (resetting) return false;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 120 : 650));
    getLockOn(ctx).release?.(0);
    const fid = campaign.currentFire();
    const spot = at || (fid ? fires[fid] : { x: st.X, z: st.Z, yaw: yawOfHeading(PL.start.yaw) });
    if (terrain.stream && !terrain.stream.resident(spot.x, spot.z)) await terrain.stream.flush(spot.x, spot.z);
    hero.respawn({ x: spot.x, z: spot.z, yaw: spot.yaw });
    rig.snap();
    if (reason !== 'caught') campaign.hooks.beforeReset(reason);
    await prologue?.onReset(reason);
    await bywater?.onReset(reason);
    await greenhill?.onReset(reason);
    await woodyend?.onReset(reason); // W-40d
    await stock?.onReset(reason); // W-40e
    await marish?.onReset(reason);
    await farmM?.onReset(reason);
    await population?.onReset(reason); // W-42
    await bossFerry?.onReset(reason); // W-43a: the Rider back on the stage with the fight's start life
    await causeway?.onReset(reason); // W-40f
    await ferry?.onReset(reason); // W-40f: a crossing in progress dropped, the raft on the hero's side
    if (reason !== 'caught') campaign.hooks.afterRespawn(reason);
    setFade(false);
    resetting = false;
    if (reason === 'rest' && Q.get('restmenu') !== '0') campaign.openMenu();
    return true;
  }
  let deadAt = -1;
  const offDied = ctx.bus.on('sandbox:heroDied', (e) => {
    deadAt = e.frame;
    campaign.onFaint(e.frame);
  });

  // --- the prologue (ME-R1 / ME-R1b, the mill, the interactions, the tutorial's steps) -------------------------------
  s0 = performance.now();
  /** W-40b: puts the hero at a world point after its tiles are streamed in (behind the fade): a load at TM-2, `&at`. */
  async function placeHero(X, Z, yaw) {
    focus.x = X;
    focus.z = Z;
    const far = terrain.stream && !terrain.stream.resident(X, Z);
    if (far) setFade(true);
    hero.teleport(X, Z, yaw);
    rig.snap();
    if (far) {
      await terrain.stream.flush(X, Z);
      hero.teleport(X, Z, yaw);
      rig.snap();
      setFade(false);
    }
  }
  prologue = await createPrologue(ctx, {
    scene, terrain, atmos, kit, interiors, actors, hero, campaign, tut, text, hud, phys, rig,
    groundY, mapGround, toWorld, yawOfHeading, restAndReset, setFade, fires, placeHero, timeStory,
  });
  lap('prologue', s0);
  // W-42: a jump past the prologue (`&stage=…`, a QA / debug start) — the story follows the progress
  if (timeStory.story === 'night1' && campaign.state.world.shire.stage === 'done' && !ctx.params.get('story')) timeStory.setStory('day', 0);
  // --- W-40b: Bywater, the Green Dragon (TM-2), the merchant, the cudgel task; M06 the East Road's bands -------------
  s0 = performance.now();
  bywater = await createBywater(ctx, {
    scene, terrain, atmos, kit, interiors, actors, hero, campaign, text, hud, phys, rig, prologue,
    groundY, mapGround, toWorld, yawOfHeading, restAndReset, setFade, fires, dragonFloor: INTERIORS.dragon.floor, timeStory,
  });
  lap('bywater', s0);
  // --- W-40c: M07 the Green Hill Country (the rain, the mounted Rider ME-R2, the root hollow, RM-3, MT-3), MO6 ------
  s0 = performance.now();
  greenhill = await createGreenhill(ctx, {
    scene, terrain, atmos, kit, interiors, actors, hero, campaign, text, hud, phys, rig, prologue, bywater,
    groundY, mapGround, toWorld, yawOfHeading, restAndReset, setFade, fires, timeStory,
  });
  lap('greenhill', s0);
  // --- W-40d: M08 Woody End (the Elbereth scene ME-R3, Gildor's clearing TM-3, the elves, RM-4, MT-4, the fox, MO3) ----
  s0 = performance.now();
  woodyend = await createWoodyEnd(ctx, {
    scene, terrain, atmos, kit, interiors, actors, hero, campaign, text, hud, phys, rig, prologue, bywater, greenhill,
    groundY, mapGround, toWorld, yawOfHeading, restAndReset, setFade, fires, timeStory, grass,
  });
  lap('woodyend', s0);
  // --- W-40e: M09 Stock + the toll bridge, M10 the Marish, M11 Farmer Maggot's farm -------------------------------------
  s0 = performance.now();
  {
    const env = {
      scene, terrain, atmos, kit, interiors, actors, hero, campaign, text, hud, phys, rig, prologue, bywater, greenhill, woodyend,
      groundY, mapGround, toWorld, yawOfHeading, restAndReset, setFade, fires, timeStory, grass,
    };
    inns = createInns(ctx, { ...env, moveHero }); // W-40g (before the farm and Stock: their doors use it)
    env.inns = inns;
    farmM = await createFarm(ctx, env);
    marish = await createMarish(ctx, { ...env, getStock: () => stock });
    stock = await createStock(ctx, env); // (last: its objective line wraps the others')
    // W-43a: the ferry boss — the test entry `&boss=ferry`, or once W-40f builds M13 (population.js ZONES)
    // (W-40f: with M14 built the walls and the river are the W-40f world's; W-43b: the Rider's fate — withdrawn /
    // defeated — is read from the save by the module itself: ferry-data.js riderFate, the W-40f flag included)
    if (Q.get('boss') === 'ferry' || zoneBuilt('M13')) bossFerry = await createBossFerry(ctx, { ...env, world6: zoneBuilt('M14') });
    // W-40f: the causeway / MO5 and the crossing (after Stock: the causeway's objective line wraps the others')
    if (zoneBuilt('M12')) causeway = await createCauseway(ctx, { ...env, crossOpen: () => !!ferry?.crossOpen() });
    if (zoneBuilt('M14')) ferry = await createFerry(ctx, { ...env, bossFerry });
  }
  lap('stock', s0);
  // --- W-42: the loot, the population director, the guidance at the fires ---------------------------------------------
  s0 = performance.now();
  const lootRng = actors.rng.fork();
  const loot = createLoot(ctx, {
    state: campaign.state, text, rnd: lootRng.next,
    giveLoot: (st, d) => PS.giveLoot(st, d),
    addMaterial: (id, n) => {
      const m = rl(campaign.state).materials;
      m[id] = (m[id] ?? 0) + n;
    },
  });
  population = createPopulation(ctx, {
    actors, hero, state: campaign.state, toWorld, yawOfHeading, loot, defineCamp,
    save: () => campaign.prog.save(),
    isNight: () => timeStory.isNight(),
    stageDone: () => campaign.state.world.shire?.stage === 'done',
    // W-65: the prologue route's groups (after the pack, the window → the bridge)
    stage: () => campaign.state.world.shire?.stage,
    pack: () => !!campaign.state.world.shire?.got?.pack,
    oathFx: () => oathEffects(campaign.state),
    seed: (campaign.state.t ?? 0) >>> 0,
  });
  await population.settle();
  population.decorate();
  guidance = createShireGuidance(ctx, { scene, hero, state: campaign.state, groundY, toWorld, built: zoneBuilt });
  chestMarks = await createChestMarks(ctx, { scene, hero, state: campaign.state, groundY, toWorld, built: zoneBuilt }); // W-64
  teach = createTeach(ctx, { tut, hero, actors, campaign, prologue, chestMarks }); // W-62
  // W-59: the 11 loot II caches (their crates are in the kit) and the owed 5.2 pieces of the old containers
  caches = createCaches(ctx, { rows: SHIRE_CACHES, state: campaign.state, hero, text, groundY, late: true, save: () => campaign.prog.save(), applyHero: () => campaign.applyHero?.(false) });
  // W-63: the main quest's current objective for the map / minimap marker (src/ui/map.js; not the in-game HUD) — the
  // guidance's step target in world metres, labelled with the objective line the prologue shows
  ctx.mainObjective = () => {
    const ob = guidance?.objective();
    return ob ? { ...ob, label: prologue?.objectiveText?.() || '' } : null;
  };
  // the types the director may spawn later in the built zones: one of each, parked off the play area for the warm-up
  // (their programs / textures before the first frame), gone after the first second
  const warmCast = [];
  if (Q.get('pop') !== '0') {
    const have = new Set(actors.enemies.map((e) => e.def?.id));
    // (W-40d: + the white pack of MO3, owned by the Woody End module)
    // (W-40e: + the toll bridge's band (stock.js) and the farm's dogs (farm.js))
    const types = new Set(GROUPS.filter((g) => ['pop', 'woodyend', 'stock', 'farm'].includes(g.owner) && zoneBuilt(g.zone)).flatMap((g) => g.members.map((m) => m.type)));
    const park = toWorld(...PL.riderPark.at);
    for (const t of types) {
      if (have.has(t)) continue;
      try {
        const e = await actors.spawnEnemy(t, { x: park.X + warmCast.length * 2, z: park.Z, yaw: 0 });
        if (e.brain) e.brain.passive = true;
        warmCast.push(e);
      } catch (err) {
        console.warn(`shire: the warm cast ${t} was not spawned`, err);
      }
    }
  }
  lap('population', s0);
  // the edge of the baked world: tall walls round the walkable part of the tile grid (nothing beyond it to stand on);
  // W-40d: the grid is tx 0–16 × ty 1–11 — the walls follow the old rectangle plus the Woody End block (woodyend-data.js);
  // W-40e: tx 0–18 — plus the Stock / Marish block (stock-data.js WALLS)
  {
    const wallSeg = ([ax, ay], [bx, by]) => {
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      const hx = Math.abs(bx - ax) / 2 + 0.5;
      const hy = Math.abs(by - ay) / 2 + 0.5;
      const tr = boxTris(-hx, -40, -hy, hx, 80, hy);
      const tris = [];
      for (let i = 0; i < tr.length; i += 3) tris.push(cx + tr[i], tr[i + 1], -cy + tr[i + 2]);
      phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'shire-edge' });
    };
    // W-40f: tx 0–20 — the Marish's east edge opened at the farm track, the causeway / MO5 block, the arena, the eastern
    // island (causeway-data.js WALLS; the raft's berths are the ferry module's)
    for (const [a, b] of zoneBuilt('M12') ? WALLS7 : WALLS5) wallSeg(a, b);
  }
  void LINES2;

  // --- the 3/4 camera: the interiors' volumes, the vista on the Hill top; the occlusion over the built scene ----------
  rig.installTopdown();
  const vset = interiors.cameraVolumes({ yaw: 0 });
  // W-40g: the buried plans' volumes hold only a hero at their floor's height (the surface above stays outdoors) and
  // switch the terrain guard off (the ground is 30 m above the room: the camera must stay in it)
  const buriedIds = new Set(buried.map((ex) => ex.volume.id));
  vset.volumes = vset.volumes.map((v) => (buriedIds.has(v.id) ? { ...v, y: [INN_FLOOR - 0.6, INN_FLOOR + 3.4], noGuard: true } : v));
  // W-40c (TERV-2 1.2): M07 at +45° (the camera stands south-west and looks north-east over the lanes)
  vset.volumes = [...(vset.volumes || []), { id: greenhill.camera.id, box: [...greenhill.camera.box], yaw: greenhill.camera.yaw }];
  // W-40d (TERV-2 1.2): M08 at 0° (the base), Gildor's clearing at −20°
  vset.volumes.push({ id: woodyend.camera.id, box: [...woodyend.camera.box], yaw: woodyend.camera.yaw });
  // W-43a (TERV-2 1.2): M13 the ferry at +90° (the camera west of the hero, the river at the top of the frame)
  if (bossFerry) vset.volumes.push({ id: bossFerry.camera.id, box: [...bossFerry.camera.box], yaw: bossFerry.camera.yaw });
  // W-40f (TERV-2 1.2): M12 the causeway +90°, M14 the crossing +90°
  if (causeway || ferry) for (const v of CAMERA7) vset.volumes.push({ id: v.id, box: [...v.box], yaw: v.yaw });
  vset.vistas = [{ id: 'domb-teteje', trigger: [PL.vistaTop[0], PL.vistaTop[1], 4], focus: [196, 588, 18], yaw: 20, pitch: -16, dist: 14, dur: 6 }];
  rig.topdown.setVolumes(volumesFor(AREA_ID, { [AREA_ID]: vset }));
  rig.follow(hero.subject);
  rig.snap?.();
  // W-40e (the coordinator's W-40d review): the canopy thinning in the woods (src/world/kit.js setCanopy) — the crowns
  // between the 3/4 camera and the hero dither out; `&canopy=0` leaves it off (the before / after A/B)
  if (kit?.setCanopy && Q.get('canopy') !== '0') {
    const chest = { x: 0, y: 0, z: 0 };
    kit.setCanopy({
      regions: CANOPY_REGIONS,
      focus: () => {
        if (rig.mode && rig.mode !== '34') return null;
        chest.x = hero.actor.x;
        chest.y = hero.actor.y + 1.1;
        chest.z = hero.actor.z;
        return chest;
      },
    });
  }

  // --- the late updates (after the camera moved; scene.onBeforeRender runs inside the pipeline's scene pass) --------
  // W-40b (the W-40a note "night paths too reddish"): the warm path / mud / path-edge browns of the low-poly palette
  // read red-brown under the night LUT; at night they shift towards a cool grey earth (uniform values only, no program)
  // W-68 (the user: "a road alig látszik"): the night road a PALE moonlit grey earth (it was darker than the grass at
  // night), the path edge and the mud lighter, the grass ramp a little darker — the paths separate from the turf
  const NIGHT_PAL = Object.freeze({ 0: '#41683a', 1: '#5f8646', 2: '#618843', 4: '#b0b0a8', 5: '#7a7266', 10: '#7e866a' });
  // (W-68: the shared helper — the old inline copy converted the hex to linear TWICE (THREE.Color(hex) is already
  // linear under the colour management), so the night road came out far darker than its colour: "a road alig látszik")
  const nightPalette = createNightTerrainPalette(terrain, NIGHT_PAL);
  let lastT = performance.now();
  let renderFrames = 0;
  const feet = { x: 0, y: 0, z: 0 };
  scene.onBeforeRender = (renderer, sc, camera) => {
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
    // the style's dusk mix follows the night weight (the window glow, the cool rim)
    const w = atmos.time.weights;
    setStateMix(w.night > 0.02 ? { dusk: Math.min(1, w.night) } : null);
    nightPalette(Math.min(1, w.night || 0) * 0.9); // (W-68: 0.75 → 0.9)
    terrain.update(camera);
    if (grass) {
      heroTrample.t ||= grass.addTrampler({ radius: 0.5 });
      heroTrample.t.set(hero.actor.x, hero.actor.y, hero.actor.z);
      grass.update(camera, dt);
    }
    kit?.update(camera, dt);
    buriedShell(interiors.state.inside); // W-40g (the plan the camera's volume put the hero in last frame)
    interiors.update(camera, dt, feet, rig.topdown.volume);
    prologue.renderLate(dt);
  };

  let inputPlaying = false;
  let rescues = 0;
  let parkedNow = 0;
  /** W-40b: holds the enemies whose ground tile has no physics yet; places them on the ground when it comes. */
  function parkEnemies() {
    if (!terrain.stream) return;
    parkedNow = 0;
    for (const e of actors.enemies) {
      const a = e.actor;
      const res = terrain.stream.resident(a.x, a.z);
      if (!res) {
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
    kit: kit ? { ...kit.stats.static, buildings: kit.stats.buildings, trees: { ...kit.stats.trees } } : null,
    interiors: { ...interiors.state, visible: [...interiors.state.visible] },
    calls: ctx.core.pipeline?.sceneCalls,
    renderCalls: ctx.renderer.info.render.calls,
    programs: ctx.renderer.info.programs?.length ?? 0,
    time: atmos.time.state,
    rescues,
    parked: parkedNow,
  });

  const api = {
    scene,
    camera: ctx.camera,
    order: STEP_ORDER.ai,
    terrain,
    atmos,
    kit,
    grass,
    interiors,
    actors,
    hero,
    campaign,
    prologue,
    get bywater() {
      return bywater;
    },
    get greenhill() {
      return greenhill;
    },
    get woodyend() {
      return woodyend;
    },
    get stock() {
      return stock;
    },
    get marish() {
      return marish;
    },
    get farm() {
      return farmM;
    },
    get timeStory() {
      return timeStory;
    },
    get population() {
      return population;
    },
    get guidance() {
      return guidance;
    },
    get caches() {
      return caches;
    },
    get chestMarks() {
      return chestMarks;
    },
    get teach() {
      return teach; // W-62
    },
    rivers, // W-69
    unstuck, // W-72
    get causeway() {
      return causeway;
    },
    get ferryCross() {
      return ferry;
    },
    get bossFerry() {
      return bossFerry;
    },
    loot,
    fires,
    travelTo,
    tut,
    text,
    hud,
    rig,
    worldui,
    hints,
    groundY,
    mapGround,
    toWorld,
    yawOfHeading,
    restAndReset,
    stats,
    /**
     * Puts the hero at a map point (QA, debug; the camera snaps). A streamed area first makes the tiles there resident
     * (their physics) — a jump into an unloaded tile would drop him through the world.
     */
    async teleport(x, y, yawDeg = 0) {
      const w = toWorld(x, y);
      if (terrain.stream && !terrain.stream.resident(w.X, w.Z)) {
        focus.x = w.X;
        focus.z = w.Z;
        await terrain.stream.flush(w.X, w.Z);
      }
      hero.teleport(w.X, w.Z, yawOfHeading(yawDeg));
      rig.snap();
    },
    /** QA: a logical button of the game (bindings.js) — 'tap' | 'press' | 'release'. */
    input: (action, type = 'tap') => ctx.input?.qaInput({ player: 0, action, type, value: null }),
    state: () => ({ stage: campaign.state.world.shire?.stage, prologue: prologue.debug(), bywater: bywater?.debug() || null, greenhill: greenhill?.debug() || null, woodyend: woodyend?.debug() || null, stock: stock?.debug() || null, marish: marish?.debug() || null, farm: farmM?.debug() || null, ferry: bossFerry?.debug() || null, causeway: causeway?.debug() || null, crossing: ferry?.debug() || null, inns: inns?.debug() || null, time: timeStory?.debug() || null, pop: population?.debug() || null, guide: guidance ? { step: guidance.current.id, fire: guidance.stats.fire, point: guidance.stats.point, rays: guidance.stats.rays } : null, lastFire: campaign.state.world.lastFire, lit: [...campaign.state.world.litFires], tut: { active: tut.active, seen: [...campaign.state.tutorial.seen] }, hero: { x: +hero.actor.x.toFixed(2), y: +(-hero.actor.z).toFixed(2), h: +hero.actor.y.toFixed(2), hp: hero.fighter.hp, hidden: !!hero.fighter.hidden, crouch: !!hero.crouch?.on }, volume: rig.topdown.volume?.id || null, inside: interiors.state.inside, room: interiors.state.room }),
    onStep: null,
    step(frame) {
      if (!inputPlaying && ctx.input?.setPlaying) {
        ctx.input.setPlaying(true);
        inputPlaying = true;
      }
      focus.x = hero.actor.x;
      focus.z = hero.actor.z;
      // the streaming's safety net: a hero below the terrain of a resident tile (a jump that beat the stream) is put back
      if (terrain.stream && hero.fighter.alive && frame % 15 === 0) {
        const g = mapGround(hero.actor.x, -hero.actor.z);
        if (hero.actor.y < g - 4 && terrain.stream.resident(hero.actor.x, hero.actor.z) && !inns?.inside()) {
          hero.teleport(hero.actor.x, hero.actor.z, hero.actor.yaw);
          rescues++;
        }
      }
      parkEnemies();
      if (frame === 60 && warmCast.length) for (const e of warmCast.splice(0)) if (actors.enemies.includes(e)) actors.despawn(e);
      actors.step(frame);
      timeStory.step(frame); // W-42
      population.step(frame);
      guidance.step(frame);
      chestMarks.step(frame); // W-64
      teach.step(frame); // W-62
      rivers.step(frame); // W-69 (the bank hint, the deep-water rescue)
      unstuck.step(frame); // W-72 (a pocket → the last safe spot)
      if (api.onStep) api.onStep(frame);
      // QA / bench only (`?qa=1&god=1`): the hero does not faint while a measurement fights
      if (godMode && hero.fighter.alive && hero.fighter.hp < hero.fighter.hpMax * 0.5) hero.fighter.hp = hero.fighter.hpMax;
      const intent = ctx.input?.intent(0);
      const shopOpen = !!bywater?.modal || !!stock?.modal; // (W-40g: + the Golden Perch landlord's shop)
      inns?.step(frame);
      const used = shopOpen || campaign.step(frame, intent);
      prologue.step(frame, intent, used);
      const usedB = bywater?.step(frame, intent, used);
      const usedG = greenhill?.step(frame, intent, used || usedB);
      const usedW = woodyend?.step(frame, intent, used || usedB || usedG); // W-40d
      // W-40e (the farm first: its vignette holds the interact button while it runs)
      const usedF = farmM?.step(frame, intent, used || usedB || usedG || usedW);
      const usedM = marish?.step(frame, intent, used || usedB || usedG || usedW || usedF);
      const usedS = stock?.step(frame, intent, used || usedB || usedG || usedW || usedF || usedM);
      const usedX = ferry?.step(frame, intent, used || usedB || usedG || usedW || usedF || usedM || usedS); // W-40f (the crossing holds the hero)
      const usedBF = bossFerry?.step(frame, intent, used || usedB || usedG || usedW || usedF || usedM || usedS || usedX); // W-43a
      const usedC = causeway?.step(frame, intent, used || usedB || usedG || usedW || usedF || usedM || usedS || usedX || usedBF); // W-40f
      caches?.step(frame, intent, used || usedB || usedG || usedW || usedF || usedM || usedS || usedX || usedBF || usedC); // W-59
      hints?.update(hero.actor.x, hero.actor.z, !!hero.crouch?.on);
      if (deadAt >= 0 && frame - deadAt > 170 && !resetting) {
        deadAt = -1;
        restAndReset('death', bossFerry?.respawnAt?.() || null); // (W-43a: a fall in the ferry fight → the milestone)
      }
      hud.update(frame);
      text.tick(frame);
    },
    render(alpha) {
      if (renderFrames++ === 0) {
        worldui.install(ctx);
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
      guidance.render(); // W-42
      chestMarks.render(); // W-64
      campaign.render();
      prologue.render(alpha);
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
      prologue.dispose();
      bywater?.dispose();
      greenhill?.dispose();
      woodyend?.dispose();
      stock?.dispose();
      marish?.dispose();
      farmM?.dispose();
      inns?.dispose();
      population?.dispose();
      guidance?.dispose();
      chestMarks?.dispose();
      teach?.dispose(); // W-62
      bossFerry?.dispose(); // W-43a
      causeway?.dispose(); // W-40f
      ferry?.dispose();
      delete ctx.mapTeleport;
      delete ctx.mainObjective; // W-63
      tut.dispose();
      campaign.dispose();
      hud.dispose();
      text.dispose();
      markers.dispose();
      worldui.dispose();
      fade.remove();
    },
  };
  window.__shire = api;
  window.__area = api;
  // W-43a: the ferry boss's test entry — a misty night (unless &time= fixes a look), the hero at the milestone (the
  // module re-places him in its first steps: the prologue's load placement / checkpoint reset may land after this)
  if (bossFerry && Q.get('boss') === 'ferry') {
    // (W-43b `&ferry=retreated`: the return — the free cycle's night, 22 h; `&ferry=defeated`: the free cycle's night too)
    if (!Q.get('time') && /^(retreated|defeated)$/.test(Q.get('ferry') || '')) {
      timeStory.record.free.clock = Q.has('clock') ? +Q.get('clock') : 22;
      timeStory.setStory('free', 0);
    } else if (!Q.get('time')) timeStory.setStory('mistyNight', 0);
    // (placeHero: the hero first, then the stream behind the fade — the stream follows him, no tug of war)
    bossFerry.testEntry((x, y, yaw) => placeHero(x, -y, yawOfHeading(yaw)), () => resetting);
  }
  return api;
}
