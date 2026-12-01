// W-53: the Rivendell hub — V10 (the white-stone path up from the Ford), V11 (the valley, the narrow bridge, the three
// falls), V12 (the Last Homely House [ellenőrizendő]: the porch, the Hall of Fire [ellenőrizendő] with TV-5, the
// library, the smithy, the gardens), VO1 (the upper path, the practice yard, VT-3). TERV-2 7.1 #4–#5, 7.4, 7.6, 8.1–8.5,
// 12.2; TERV-2b 5.1. On the road's pattern (src/areas/rivendell-road/area.js): main.js loads it for
// `index.html?area=rivendell` (before the registry is regenerated: `&extra=areas/rivendell/area.js`).
//
//   the hub's own terrain: assets/world/rivendell/hub (tx 15–18 × ty 5–12, preloaded — 32 tiles; tools/rivendell/
//     gen-hub.mjs → tools/terrainbake/bake.mjs --area rivendell/hub), the Bruinen as a wadeable W-35 stream
//   "Völgyzugolyi alkony" (TERV-2 7.6: always, the hub): the warm low sun, the elves' lamps; the Hall's and the
//     library's warm interior light
//   the kits (kit-elven: the house on its terraces, the falls, the cliffs; kit-trollshaws: the V10 white stones and
//     wood; kit-shire: the standing people for the NPC stand-ins), the three falls' scrolling sheets (falls.js), the
//     narrow bridge's walkable deck (W-69's profile slab, its ends flush), the 3/4 camera with the three interiors
//   the campaign (src/areas/shire/campaign.js, imported — the record is the campaign's own): TV-5 (rest, level up,
//     travel; a rest is a night: Gandalf and Glóin come on okt. 24., the miruvor is filled), the NPCs and the services
//     (npcs.js, hub-rules.js), the loot (W-59 caches + the W-64 glints: VT-3, the pavilion), the main objective (W-63),
//     "harc tilos" in the house (the attack presses are dropped there — the weapon stays sheathed)
//
// How the player gets here: from the road's east bank (the Ford → hub hook in src/areas/rivendell-road: after "Az ár"),
// `switchArea('index.html?area=rivendell&extra=areas/rivendell/area.js&from=road', { areaId: 'rivendell' })` — the
// campaign's record continues. Without `&from=road` this page is a DEV / TEST entry on an IN-MEMORY record (`&save=0`
// forced; the "Völgyzugoly felé" chapter preset), the Ford won (`&flood=water|survive`, default water).
//
// URL parameters (optional): &from=road · &at=x,y[,heading] · &fire=TV-5 · &flood=water|survive · &day=N (the hub's day,
// QA) · &cloak=1 (QA: Bilbo's cloak in the pack) · &hilt=N · &mats=N (QA: N of every smithing material, 3000 treasure,
// 8 tanulság) · &grass=0 · &hud=0 · &qa=1&savens=<name> · &god=1.
// window.__hub (QA): { scene, terrain, atmos, kit, npcs, hero, campaign, hub, text, hud, rig, groundY, mapGround, toWorld,
//   teleport(x, y, heading, near), input(action), stats(), state(), noFight(), bridge }.
import * as THREE from 'three';
import { getCameraRig } from '../../camera/camera.js';
import { getLockOn, getTarget } from '../../camera/lockon.js';
import { getCombatWorld } from '../../combat/combat.js';
import { STEP_ORDER } from '../../core/loop.js';
import { volumesFor } from '../../data/camera-volumes.js';
import { PRESETS } from '../../data/atmos.js';
import { getActorWorld } from '../../actors/spawn.js';
import { getPhysWorld } from '../../phys/phys.js';
import { boxTris } from '../../phys/soup.js';
import { CAT } from '../../phys/math.js';
import { createAtmosphere } from '../../render/atmosphere.js';
import { SOFTWARE_RENDERER } from '../../render/pipeline.js';
import { createWorldMarkers, createWorldUI } from '../../render/worldui.js';
import { createHud } from '../../ui/hud.js';
import { createText } from '../../ui/text.js';
import { createKitDressing } from '../../world/props.js';
import { createGrass } from '../../world/grass.js';
import { loadTerrain } from '../../world/terrain.js';
import { createCampaign } from '../shire/campaign.js';
import { cacheOpen, createCaches } from '../shire/caches.js'; // W-59
import { createChestMarks } from '../shire/chest-marks.js'; // W-64
import { adoptOldSave, createTutorial, TUTORIAL } from '../shire/tutorial.js'; // W-73: the hub's one-time hints (W-62 catalogue)
import { createUnstuck } from '../../phys/unstuck.js'; // W-73 (the W-72 net)
import { switchArea } from '../registry.js';
import { createFallSheets } from './falls.js';
import { hubOf, refillMiruvor, restDay } from './hub-rules.js';
import { createNpcs } from './npcs.js';
import {
  AREA_ID, BRIDGE, cameraVolumes, EDGE, FALLS, FIRES, HUB_CACHES, LEVEL, LINES, LOOKOUT, NO_FIGHT, P, POOLS, PROPS_URL, RIM, ROOMS, STEPS, STREAM, TERRAIN_AREA, zoneAt,
} from './data.js';

/** Map heading (degrees clockwise from north) → the actor yaw (W-04: 0 faces +Z = south). */
export const yawOfHeading = (deg) => Math.PI - (deg * Math.PI) / 180;
/** The Rivendell water tones (the W-50b showcase's palette object — W-35, no new program). */
export const RIVENDELL_WATER = Object.freeze({ deep: '#4f7d8a', mid: '#86a8b2', shallow: '#b6cfd4', foam: '#e8f1f2', streak: 0.8, foamW: 0.12, line: 0.9, tint: 0.3 });
/** The attack presses dropped in the house (the input buffer's kinds). */
const FIGHT_KINDS = new Set(['light', 'heavy', 'skill', 'offhand']);

/** TERV-2 7.6 "Völgyzugolyi alkony" (V10–V12 always): the warm low sun #ffcf8a, the lamps, the falls' mist, gold-blue. */
export function applyHubMoods() {
  Object.assign(PRESETS.morning, {
    label: 'Völgyzugolyi alkony',
    sky: { zenith: 0x3d5675, horizon: 0xf0c48a, sunGlow: 0.85, stars: 0.06, moon: 0.05, clouds: 0.3 },
    light: { color: 0xffcf8a, intensity: 2.0, el: 12, az: 250, shadow: 1, channel: 'sun' },
    hemi: { sky: 0x8a9cc0, ground: 0x4c4a36, intensity: 1.1 }, // (the north-facing V11 wall is in the low sun's shadow: more fill)
    fog: { color: 0xc0a88e, intensity: 0.55, d0: 0.005, H: 16, r0: 0, scatter: 0.8, scatterPow: 6 },
    exposure: 1.12,
    lut: 'dawn',
    mist: 0.2,
    rain: 0,
    maxDistance: null,
    glow: null,
  });
}

export async function createScene(ctx) {
  const t0 = performance.now();
  const Q = ctx.params;
  // --- the entry: the road's hook carries the campaign's record; the dev / test entry runs on an in-memory one ----------
  const fromRoad = Q.get('from') === 'road';
  if (!fromRoad && !ctx.qa && Q.get('save') !== '0') Q.set('save', '0');
  if (!fromRoad && !Q.get('chapter')) Q.set('chapter', 'volgyzugoly-fele');
  const devRecord = !fromRoad;
  if (typeof history !== 'undefined' && !new URLSearchParams(location.search).has('maparea')) {
    const u = new URL(location.href);
    u.searchParams.set('maparea', '0'); // (no baked map of the hub yet — W-61)
    history.replaceState(null, '', u.toString());
  }
  ctx.softwareRenderer = SOFTWARE_RENDERER.test(ctx.core?.rendererString || '');
  applyHubMoods();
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

  // --- the terrain (32 tiles, preloaded: no streaming pool to fill on the hub's long jumps) -------------------------------
  const startFire = FIRES[Q.get('fire')] || null;
  const atQ = (Q.get('at') || '').split(',').map(Number);
  const startAt = atQ.length >= 2 && atQ.every(Number.isFinite) ? { at: [atQ[0], atQ[1]], heading: atQ[2] ?? 0 } : startFire ? startFire.stand : fromRoad ? P.fromRoad : P.start;
  let s0 = performance.now();
  const terrain = await loadTerrain(ctx, { scene, phys, area: TERRAIN_AREA, stream: null });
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

  // --- the atmosphere, the water ------------------------------------------------------------------------------------
  s0 = performance.now();
  const atmos = await createAtmosphere(ctx, { scene, terrain, state: 'morning' });
  ctx.atmos = atmos;
  ctx.time = atmos.time;
  atmos.water.add({ name: 'rv-bruinen', path: STREAM.pts.map(([x, y]) => [x, -y]), width: STREAM.width, level: STREAM.level, flow: STREAM.flow, palette: RIVENDELL_WATER });
  for (const w of POOLS) atmos.water.add({ name: `rv-${w.id}`, path: w.pts.map(([x, y]) => [x, -y]), width: w.width, level: w.level, flow: 0.6, palette: RIVENDELL_WATER });
  // the hearth of the Hall (TV-5) and the smithy's forge (the kit pieces' `fire` anchors)
  const F5 = FIRES['TV-5'];
  const hearth = atmos.fires?.add({ kind: 'hearth', position: [F5.fire[0], F5.h + 0.3, -F5.fire[1] + 0.1], lit: true }) || null;
  const forge = atmos.fires?.add({ kind: 'hearth', position: [1162, LEVEL[0] + 1.05, -682.15], lit: true }) || null;
  lap('atmos', s0);

  // --- the kits, the grass ------------------------------------------------------------------------------------------
  s0 = performance.now();
  const kit = await createKitDressing(ctx, { scene, terrain, atmos, area: AREA_ID, url: PROPS_URL });
  lap('kit', s0);
  const grass = Q.get('grass') !== '0' ? await createGrass(ctx, { scene, terrain, atmos }) : null;
  const heroTrample = { t: null };
  if (grass) {
    // stone: the terraces' paved ways and floors, the yard, the rim, the bridge heads (the W-14 blades give way)
    const ex = (x0, y0, x1, y1, step = 1.1) => {
      for (let y = y0; y <= y1 + 1e-6; y += step) for (let x = x0; x <= x1 + 1e-6; x += step) grass.exclude(x, -y, 0.8, { value: 0, soft: 0.25 });
    };
    ex(1052, 696, 1068, 704);
    ex(1089, 697, 1101, 707);
    ex(1071, 734, 1089, 746);
    ex(1116, 740, 1125, 750);
    ex(1157, 676, 1167, 684);
    ex(1056, 606, 1064, 650);
    ex(1090, 798, 1118, 818);
  }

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
    e.teleport(opts.x ?? e.actor.x, opts.z ?? e.actor.z, opts.yaw ?? e.actor.yaw);
    return e;
  };
  const st = toWorld(...startAt.at);
  const startNear = startFire ? startFire.h : null;
  const hero = shimTeleport(await actors.spawnHero({ x: st.X, z: st.Z, yaw: yawOfHeading(startAt.heading) }));
  hero.autoRespawn = false;
  hero.spawn.x = st.X;
  hero.spawn.z = st.Z;
  hero.teleport(st.X, st.Z, yawOfHeading(startAt.heading), startNear != null ? groundY(st.X, st.Z, startNear) : null);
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

  // --- the campaign ------------------------------------------------------------------------------------------------------
  const fires = { 'TV-5': { x: F5.stand.at[0], z: -F5.stand.at[1], yaw: yawOfHeading(F5.stand.heading), h: F5.h } };
  let resetting = false;
  const fade = document.createElement('div');
  fade.id = 'hub-fade';
  fade.style.cssText = 'position:fixed;inset:0;z-index:29;background:#05060a;opacity:0;pointer-events:none;transition:opacity .6s';
  document.body.appendChild(fade);
  const setFade = (on) => {
    fade.style.opacity = on ? '1' : '0';
  };
  const campaign = createCampaign(ctx, {
    hero, actors, text, hud, scene, fires,
    groundY: (X, Z) => groundY(X, Z),
    gateOf: () => 'set',
    travel: async () => false,
    waitInfo: () => ({ ok: false, reason: 'Völgyzugolyban mindig alkony van; a pihenés egy éjszaka.' }),
    waitOptions: () => null,
    wait: () => ({ ok: false }),
  });
  const state = campaign.state;
  state.world.area = AREA_ID;
  const hub = hubOf(state);
  // the dev / test record: the Ford won (the bow's branch unless &flood=survive), the QA switches
  if (devRecord || ctx.qa) {
    if (devRecord) {
      const R0 = state.world.rivendellRoad && typeof state.world.rivendellRoad === 'object' ? state.world.rivendellRoad : (state.world.rivendellRoad = {});
      const branch = Q.get('flood') === 'survive' ? 'survive' : 'water';
      if (!R0.flood || !R0.flood.done) R0.flood = { done: true, branch, tries: 1, reward: true, ...(branch === 'water' ? { bow: true } : {}) };
    }
    if (Q.has('day')) hub.day = Math.max(1, +Q.get('day') | 0);
    if (Q.get('cloak') === '1' && !state.owned.includes('bilbo-cloak')) state.owned.push('bilbo-cloak');
    if (Q.has('hilt')) state.items.riderHilt = Math.max(0, +Q.get('hilt') | 0);
    if (Q.has('mats')) {
      const n = Math.max(0, +Q.get('mats') | 0);
      for (const k of ['smithIron', 'ancientWork', 'westernShard', 'orcIron', 'hideSinew']) state.items[k] = n;
      state.treasure = Math.max(state.treasure, 3000);
      if (state.roguelite) state.roguelite.lore = Math.max(state.roguelite.lore | 0, 8);
    }
  }
  // a load at TV-5 (the hub's only fire) when it is lit and no start point was asked for
  if (!Q.get('at') && !startFire && state.world.lastFire === 'TV-5' && state.world.litFires.includes('TV-5') && !fromRoad) {
    const f = fires['TV-5'];
    hero.teleport(f.x, f.z, f.yaw, groundY(f.x, f.z, f.h));
  }
  // a pile of an older area does not belong on this map
  if (state.world.drop && state.world.drop.area !== AREA_ID) campaign.entities?.pile?.place(null);

  // --- the narrow bridge's deck (W-69's profile slab, the ends flush with the banks) and the edge walls ------------------
  const bridgeTris = [];
  {
    const b = BRIDGE;
    const w = toWorld(...b.c);
    const rotY = -(b.yaw * Math.PI) / 180;
    const c = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const z0 = -(b.width / 2 + 0.05);
    const z1 = b.width / 2 + 0.05;
    const th = 0.4;
    const Y0 = b.ground;
    const put = (x, y, z) => bridgeTris.push(w.X + x * c + z * sn, Y0 + y, w.Z - x * sn + z * c);
    const quad = (p, q, r, s) => {
      put(...p);
      put(...q);
      put(...r);
      put(...p);
      put(...r);
      put(...s);
    };
    for (let k = 0; k + 1 < b.prof.length; k++) {
      const [xa, ya] = b.prof[k];
      const [xb, yb] = b.prof[k + 1];
      quad([xa, ya, z1], [xb, yb, z1], [xb, yb, z0], [xa, ya, z0]);
      quad([xa, ya - th, z0], [xb, yb - th, z0], [xb, yb - th, z1], [xa, ya - th, z1]);
      quad([xa, ya - th, z1], [xb, yb - th, z1], [xb, yb, z1], [xa, ya, z1]);
      quad([xa, ya, z0], [xb, yb, z0], [xb, yb - th, z0], [xa, ya - th, z0]);
    }
    phys.statics.addTriangles(bridgeTris, { cat: CAT.SOLID, name: 'rv-bridge-deck' });
    const seg = ([ax, ay], [bx, by]) => {
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;
      const hx = Math.abs(bx - ax) / 2 + 0.5;
      const hy = Math.abs(by - ay) / 2 + 0.5;
      const tr = boxTris(-hx, -20, -hy, hx, 220, hy);
      const tris = [];
      for (let i = 0; i < tr.length; i += 3) tris.push(cx + tr[i], tr[i + 1], -cy + tr[i + 2]);
      phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'rv-edge' });
    };
    const E = EDGE;
    seg([E.x0, E.y0], [E.x1, E.y0]);
    seg([E.x0, E.y1], [E.x1, E.y1]);
    seg([E.x0, E.y0], [E.x0, E.y1]);
    seg([E.x1, E.y0], [E.x1, E.y1]);
  }
  const falls = createFallSheets(ctx, { scene, falls: FALLS, toWorld, yawOfHeading });

  // --- rest, faint, respawn (TV-5: a rest is a night in Rivendell) --------------------------------------------------------
  let npcs = null;
  async function restAndReset(reason) {
    if (resetting) return false;
    resetting = true;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 120 : 650));
    getLockOn(ctx).release?.(0);
    const lit = state.world.litFires.includes('TV-5');
    const spot = lit ? fires['TV-5'] : { x: st.X, z: st.Z, yaw: yawOfHeading(startAt.heading), h: null };
    hero.respawn({ x: spot.x, z: spot.z, yaw: spot.yaw });
    hero.teleport(spot.x, spot.z, spot.yaw, spot.h != null ? groundY(spot.x, spot.z, spot.h) : null);
    rig.snap();
    campaign.hooks.beforeReset(reason);
    npcs?.stopPractice();
    campaign.hooks.afterRespawn(reason);
    if (reason === 'rest') {
      const d = restDay(state);
      npcs?.syncPresence();
      campaign.prog.save();
      const lines = [LINES.newDay(d.day)];
      if (d.refill) lines.push(LINES.miruvorRefill(state.items.miruvor));
      if (d.arrived.length) lines.push(d.arrived.map((id) => (id === 'gandalf' ? 'Gandalf a tornácon vár.' : id === 'gloin' ? 'Glóin megérkezett a Tanácsra.' : '')).filter(Boolean).join(' '));
      text.show('toast', lines.join('\n'), { frames: 360 });
      ctx.bus.emit('hub:day', { day: d.day, refill: d.refill });
    }
    setFade(false);
    resetting = false;
    if (reason === 'rest' && Q.get('restmenu') !== '0') campaign.openMenu();
    return true;
  }
  let deadAt = -1;
  const offDied = ctx.bus.on('sandbox:heroDied', (e) => {
    deadAt = e.frame;
    campaign.onFaint(e.frame);
    const d = state.world.drop;
    if (d && d.area === 'shire') d.area = AREA_ID;
  });

  // --- the people and the services ------------------------------------------------------------------------------------
  s0 = performance.now();
  npcs = createNpcs(ctx, { scene, kit, hero, campaign, text, mapGround, toWorld, yawOfHeading, actors });
  lap('npcs', s0);
  // the miruvor of a record that has had it (a load after a rest elsewhere): filled in Rivendell at once
  if (refillMiruvor(state)) campaign.prog.save();

  // --- W-73: the W-62 hints of the hub's events (the smith's +5, Elrond's second ring slot); the line hides under the
  // service pages and the rest menu (`&tut=0`: none)
  // W-74: + the double shot's hint (the elf master's lesson) — the hub's own table row on top of the catalogue [the
  // catalogue file is the Shire's (src/areas/shire/tutorial.js): the row moves there with the Shire QA's next pass];
  // the table is not the catalogue itself, so the old-save adoption runs here as createTutorial would
  const HUB_TUT = Object.freeze({ ...TUTORIAL } /* (W-74's doubleShot now lives in the shared catalogue) */);
  if (Q.get('tut') !== '0') adoptOldSave(state);
  const tut = Q.get('tut') === '0' ? null : createTutorial(ctx, { state, save: () => campaign.prog.save(), table: HUB_TUT });
  const tutOffs = tut ? [
    ctx.bus.on('hub:smithPlus5', () => tut.offer('hubSmith5')),
    ctx.bus.on('hub:ringSlot', (e) => (e?.slots | 0) >= 2 && tut.offer('hubRingSlot')),
    ctx.bus.on('hub:service', () => tut.hold('service', true)),
    ctx.bus.on('hub:serviceClose', () => tut.hold('service', false)),
    ctx.bus.on('restmenu:open', () => tut.hold('menu', true)),
    ctx.bus.on('restmenu:close', () => tut.hold('menu', false)),
    ctx.bus.on('hub:doubleShot', (e) => e?.first && tut.offer('doubleShot')), // W-74
    ctx.bus.on('combat:ability', (e) => e?.key === 'artDoubleShot' && e.id === hero.fighter?.id && ((tutEnv.w62 ||= {}).doubleShot = true)), // W-74
  ] : [];
  const tutEnv = {};

  // --- W-59 / W-64: VT-3 behind the 12 m fall, the pavilion's parcel --------------------------------------------------------
  const CACHE_FLOOR = { 'w53-vt3': 90, 'w53-pavilion': LEVEL[2] + 0.3 };
  const caches = createCaches(ctx, { rows: HUB_CACHES, state, hero, text, groundY: (X, Z, n) => groundY(X, Z, n), save: () => campaign.prog.save(), applyHero: () => campaign.applyHero?.(false) });
  const chestRows = HUB_CACHES.map((r) => Object.freeze({ id: r.id, zone: r.zone, inter: r.id, at: r.at, lift: 0.35, opened: (W, s) => cacheOpen(s, r.id), floor: CACHE_FLOOR[r.id] ?? null, can: null, by: 'caches', hu: r.hu }));
  const chestMarks = await createChestMarks(ctx, { scene, hero, state, groundY: (X, Z, n) => groundY(X, Z, n), toWorld, rows: chestRows, built: () => true });

  // --- the hub's own interactions: TV-5, the exit to the Ford, the rim / lookout cards ------------------------------------
  const R = { prompt: null, zone: null, noFightAt: -999, inRoom: 0 };
  const stats = { rests: 0, blocked: 0, exits: 0 };
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const save = () => campaign.prog.save();
  const inters = [
    {
      id: 'tv5', at: F5.stand.at, r: 2.2, prompt: () => LINES.rest, when: () => hero.fighter.alive && Math.abs(hero.actor.y - F5.h) < 1.6,
      use() {
        if (!state.world.litFires.includes('TV-5')) {
          state.world.litFires.push('TV-5');
          ctx.bus.emit('progression:lantern', { fire: 'TV-5', lit: true });
          hud.banner?.(LINES.litTitle, true, 'big');
          text.show('toast', LINES.lit, { frames: 300 });
        }
        state.world.lastFire = 'TV-5';
        save();
        stats.rests++;
        restAndReset('rest');
      },
    },
    {
      id: 'exit', at: P.exit, r: 2.6, prompt: () => (fromRoad ? LINES.exitPrompt : LINES.exitDev), when: () => hero.fighter.alive,
      use() {
        if (!fromRoad) {
          text.show('toast', LINES.exitDev, { frames: 200 });
          return;
        }
        stats.exits++;
        save();
        setFade(true);
        switchArea('index.html?area=rivendell-road&extra=areas/rivendell-road/area.js&from=shire&fire=TV-4', { areaId: 'rivendell-road' });
      },
    },
    { id: 'lookout', at: LOOKOUT.c, r: 3.0, prompt: () => 'E / Y: Kilátás', when: () => hero.actor.y > 85, use: () => text.story('A vízesés pereme', LINES.lookout) },
  ];
  function nearestInter() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const d = distTo(it.at);
      if (d > it.r || d >= bd) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  function showPrompt(it) {
    const want = it ? it.prompt() : null;
    if (want === R.prompt) return;
    if (want) text.show('hint', want);
    else if (R.prompt && text.slots?.hint?.text === R.prompt) text.hide('hint');
    R.prompt = want;
  }
  function stepReach(frame) {
    if (frame % 15) return;
    const x = hero.actor.x;
    const y = -hero.actor.z;
    const z = zoneAt(x, y);
    if (z && !hub.reached[z]) {
      hub.reached[z] = true;
      save();
      if (z === 'V11') {
        hud.banner?.(LINES.rimTitle, true, 'big');
        setTimeout(() => text.show('toast', LINES.rim, { frames: 360 }), ctx.qa ? 0 : 600);
      } else if (z === 'V12') {
        hud.banner?.(LINES.houseTitle, true, 'big');
        setTimeout(() => text.show('toast', LINES.house, { frames: 300 }), ctx.qa ? 0 : 600);
      }
      ctx.bus.emit('hub:reach', { zone: z });
    }
    R.zone = z;
  }
  // the W-63 objective chain
  const flags = () => ({ lit: state.world.litFires, reached: hub.reached, talked: hub.talked });
  const stepOf = () => STEPS.find((s) => !s.done(flags())) || STEPS[STEPS.length - 1];
  function objective() {
    const s = stepOf();
    const w = toWorld(...s.target);
    return { id: s.id, step: s.id, x: w.X, z: w.Z, label: s.line };
  }
  ctx.mainObjective = objective;

  // --- "harc tilos": the attack presses are dropped in the house (the input buffer of player 0, restored on dispose) ------
  const inHouse = () => {
    const x = hero.actor.x;
    const y = -hero.actor.z;
    return x > NO_FIGHT.x0 && x < NO_FIGHT.x1 && y > NO_FIGHT.y0 && y < NO_FIGHT.y1 && hero.actor.y < 80;
  };
  let bufPatched = null;
  function patchBuffer() {
    const buf = ctx.input?.intent?.(0)?.buffer;
    if (!buf || bufPatched?.buf === buf) return;
    const press0 = buf.press;
    buf.press = function pressHub(kind, frame) {
      if (FIGHT_KINDS.has(kind) && inHouse() && !npcs?.R.practice) {
        stats.blocked++;
        if (R.frame - R.noFightAt > 240) {
          R.noFightAt = R.frame;
          text.show('hint', LINES.noFight);
          setTimeout(() => text.slots?.hint?.text === LINES.noFight && text.hide('hint'), 1800);
        }
        return 'hub';
      }
      return press0.call(this, kind, frame);
    };
    bufPatched = { buf, press0 };
  }

  // --- the 3/4 camera: the three interiors, the porch's −30° -------------------------------------------------------------
  rig.installTopdown();
  rig.topdown.setVolumes(volumesFor(AREA_ID, { [AREA_ID]: { base: { yaw: 0 }, volumes: cameraVolumes(), vistas: [] } }));
  rig.follow(hero.subject);
  rig.snap?.();

  // --- the late updates ------------------------------------------------------------------------------------------------
  let lastT = performance.now();
  let renderFrames = 0;
  scene.onBeforeRender = (renderer, sc, camera) => {
    if (renderFrames === 0) {
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    atmos.update(camera, dt);
    terrain.update(camera, dt);
    if (grass) {
      heroTrample.t ||= grass.addTrampler({ radius: 0.5 });
      heroTrample.t.set(hero.actor.x, hero.actor.y, hero.actor.z);
      grass.update(camera, dt);
    }
    kit?.update(camera, dt);
    falls.update(dt);
  };

  const godMode = !!ctx.qa && Q.get('god') === '1';
  const lock = getLockOn(ctx);
  const LP = { x: 0, y: 0, z: 0 };
  const loadMs = Math.round(performance.now() - t0);
  const inRoom = () => {
    const x = hero.actor.x;
    const y = -hero.actor.z;
    for (const k of ['hall', 'library']) {
      const b = ROOMS[k].box;
      if (x > b[0] && x < b[2] && y > b[1] && y < b[3] && Math.abs(hero.actor.y - ROOMS[k].floor) < 2) return k;
    }
    return null;
  };
  const stats2 = () => ({
    loadMs,
    timing: { ...timing },
    terrain: { ...terrain.stats, drawn: [...(terrain.stats.drawn || [])] },
    kit: kit ? { ...kit.stats.static, trees: { ...kit.stats.trees }, kits: [...kit.kits.keys()] } : null,
    calls: ctx.core.pipeline?.sceneCalls,
    renderCalls: ctx.renderer.info.render.calls,
    programs: ctx.renderer.info.programs?.length ?? 0,
    blocked: stats.blocked,
  });

  // --- W-73: the W-72 unstuck net in the hub (the terraces, the bridge, the falls' rocks): a pocket → the last safe spot,
  // else TV-5 when lit, else the arrival point; never during a fade, a scripted move or a boss bar
  const unstuck = createUnstuck(ctx, {
    hero,
    phys,
    blocked: () => resetting || !!hero.fighter.controlLock || !!hud.boss?.state?.on,
    accept: () => true,
    fallback: () => {
      const f = fires['TV-5'];
      if (f && state.world.litFires.includes('TV-5')) return { x: f.x, y: groundY(f.x, f.z, f.h), z: f.z, yaw: f.yaw };
      return { x: st.X, y: startNear != null ? groundY(st.X, st.Z, startNear) : null, z: st.Z, yaw: yawOfHeading(startAt.heading ?? 0) };
    },
    fade: (on) => setFade(on),
    snap: () => rig.snap(),
  });
  const api = {
    scene,
    terrain,
    atmos,
    kit,
    grass,
    npcs,
    tut, // (W-73)
    unstuck, // W-73
    falls,
    caches,
    chestMarks,
    hearth,
    forge,
    actors,
    hero,
    campaign,
    hub,
    text,
    hud,
    rig,
    worldui,
    groundY,
    mapGround,
    toWorld,
    yawOfHeading,
    restAndReset,
    objective,
    bridge: { tris: bridgeTris.length / 9 },
    noFight: inHouse,
    stats: stats2,
    get busy() {
      return resetting;
    },
    /** Puts the hero at a map point (QA): `near` — the floor's height (a terrace, the bridge's deck). */
    async teleport(x, y, heading = 0, near = null) {
      const w = toWorld(x, y);
      getLockOn(ctx).release?.(0);
      hero.teleport(w.X, w.Z, yawOfHeading(heading), near != null ? groundY(w.X, w.Z, near) : null);
      rig.snap();
    },
    input: (action, type = 'tap') => ctx.input?.qaInput({ player: 0, action, type, value: null }),
    state: () => ({
      area: state.world.area,
      zone: R.zone,
      lit: [...state.world.litFires],
      lastFire: state.world.lastFire,
      hub: JSON.parse(JSON.stringify(hub)),
      flags: { ...(state.world.flags || {}) },
      ringSlots: state.equip?.ringSlots ?? null,
      miruvor: state.items?.miruvor ?? 0,
      volume: rig.topdown.volume?.id || null,
      room: inRoom(),
      noFight: inHouse(),
      npcs: npcs.debug(),
      objective: objective().id,
      hero: { x: +hero.actor.x.toFixed(2), y: +(-hero.actor.z).toFixed(2), h: +hero.actor.y.toFixed(2), hp: Math.round(hero.fighter.hp), hpMax: hero.fighter.hpMax, alive: hero.fighter.alive, level: state.level },
    }),
    onStep: null,
    step(frame) {
      R.frame = frame;
      if (!bufPatched) patchBuffer();
      if (hero.fighter.alive && frame % 15 === 0) {
        const g = mapGround(hero.actor.x, -hero.actor.z);
        if (hero.actor.y < g - 4) hero.teleport(hero.actor.x, hero.actor.z, hero.actor.yaw);
      }
      actors.step(frame);
      stepReach(frame);
      // the warm interiors (the Hall of Fire, the library)
      const room = inRoom() ? 1 : 0;
      if (room !== R.inRoom) {
        R.inRoom = room;
        atmos.setInterior(room * 0.65, 'indoor');
      }
      if (api.onStep) api.onStep(frame);
      if (godMode && hero.fighter.alive && hero.fighter.hp < hero.fighter.hpMax * 0.5) hero.fighter.hp = hero.fighter.hpMax;
      const intent = ctx.input?.intent(0);
      let used = resetting || campaign.step(frame, intent);
      used = npcs.step(frame, intent, used) || used;
      if (!used) {
        const it = hero.fighter.alive ? nearestInter() : null;
        showPrompt(it);
        if (it && intent?.cmd?.interact) {
          showPrompt(null);
          it.use();
          used = true;
        }
      } else showPrompt(null);
      caches.step(frame, intent, used);
      unstuck.step(frame); // W-73 (the W-72 net)
      chestMarks.step(frame);
      tut?.step(frame, tutEnv); // (W-73)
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
      chestMarks.render();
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
      if (bufPatched) bufPatched.buf.press = bufPatched.press0;
      offDied();
      npcs?.dispose();
      for (const f of tutOffs) f?.();
      tut?.dispose();
      chestMarks?.dispose();
      falls.dispose();
      delete ctx.mainObjective;
      campaign.dispose();
      hud.dispose();
      text.dispose();
      markers.dispose();
      worldui.dispose();
      fade.remove();
    },
  };
  void RIM;
  // the first entry: the arrival line
  if (!hub.reached.V10 && !startFire && !Q.get('at')) {
    hud.banner?.(LINES.arrive, true, 'big');
    setTimeout(() => text.show('toast', LINES.intro, { frames: 300 }), ctx.qa ? 10 : 1800);
  }
  window.__hub = api;
  window.__area = api;
  return api;
}
