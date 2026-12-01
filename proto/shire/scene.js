// W-PROTO scene: the playable Shire prototype — the world (world.js), the stylized look (look.js), the 3/4 camera
// (W-29: the game's real one, src/camera/topdown.js + occlusion.js through the rig's '34' mode; `&cam=proto` brings
// back the prototype's own camera34.js with look.js's screen cut-out and silhouette for comparison), the hero with the game's own combat (src/actors/player.js, src/combat/**), Lotho's ruffians on the
// brigand AI (W-13d), two wolves at dusk (W-13f), the hiding / backstab and the throwing knife (play.js), the rest
// lantern, death and respawn, the day / dusk switch (N), the help overlay (H).
//
// W-34b: the ranger's invocations (B / Shift+B: play.js; the save block and the rest page: roguelite.js; `&inv=all`).
// W-34c: the roguelite loop (roguelite.js) — the faint rule 75 / 25 with the pile, the xp / treasure / lore of the
// kills, the gate K1, the rest menu with the camp at the lantern, the danger-coloured name plate. Its save lives in the
// prototype's own namespace (SAVE_NS.shireProto; `&save=0` in memory); the settings never persist (main.js).
// window.__wp (QA): { hero, actors, atmos, world, setDusk(on, seconds), rest(), stats(), teleport(x, z, yaw) … }.
import * as THREE from 'three';
import { getAnimWorld } from '../../src/anim/anim.js';
import { getCameraRig } from '../../src/camera/camera.js';
import { getLockOn, getTarget } from '../../src/camera/lockon.js';
import { getActorWorld } from '../../src/actors/spawn.js';
import { equip } from '../../src/combat/actions.js';
import { getCombatWorld } from '../../src/combat/combat.js';
import { PRESETS } from '../../src/data/atmos.js';
import SPEAR from '../../src/data/enemies/brigand-spear.js';
import { createAtmosphere } from '../../src/render/atmosphere.js';
import { createWorldMarkers, createWorldUI } from '../../src/render/worldui.js';
import { createHud } from '../../src/ui/hud.js';
import { createText } from '../../src/ui/text.js';
import { createBot } from '../../src/sandbox/arena.js';
import { createRng } from '../../src/core/rng.js';
import { install34 } from './camera34.js';
import { lookStats, params as lookParams, regradeLuts, setDusk, setSilhouette, styleCharacter, updateLook, worldMaterial } from './look.js';
import { createPlay } from './play.js';
import { createRoguelite } from './roguelite.js';
import { BRIDGE, buildWorld, LANTERNS, REST, SPAWNS } from './world.js';

const P = new URLSearchParams(location.search);
/** W-29: the real 3/4 camera of the game (default) or the prototype's own (`&cam=proto`). */
const REAL_CAM = P.get('cam') !== 'proto';
/** W-34h: `&patrol=1` — the knife ruffian walks its beat (world.js SPAWNS patrol), the decoy stone's test target. */
const PATROL_ON = P.get('patrol') === '1';
/** W-41b: `&drovers=1|all` — the yard ruffians as drovers (+ the lasso and the torch man); `&camp=1` — the night camp
 * of sleeping drovers (proto/shire/drovers.js). */
const DROVERS_ON = !!P.get('drovers') && P.get('drovers') !== '0';
const CAMP_ON = P.get('camp') === '1';
/** W-41d: `&hounds=1` — two hounds with the yard band; `&spy=1|escort` — the southern spy (proto/shire/houndspy.js). */
const W41D_ON = (!!P.get('hounds') && P.get('hounds') !== '0') || (!!P.get('spy') && P.get('spy') !== '0');
/** W-41c: `&rider=patrol|embankment` — the mounted Black Rider (proto/shire/rider-mounted.js; `&rider=1` stays the foot
 * Rider of the dusk finale, as the older QA expects). */
const W41C_ON = ['patrol', 'embankment', 'pass', 'mounted'].includes(P.get('rider'));

/** The two moods (TERV-2 4.1 palette): the day and the dusk replace the `morning` and `night` presets of this page. */
function shirePresets() {
  Object.assign(PRESETS.morning, {
    label: 'Nappal (Megye)',
    sky: { zenith: 0x8db4d6, horizon: 0xe9e2c8, sunGlow: 0.5, stars: 0, moon: 0 },
    light: { color: 0xfff0d2, intensity: 2.7, el: 40, az: 140, shadow: 1, channel: 'sun' },
    hemi: { sky: 0xd4e2ee, ground: 0x76804c, intensity: 1.25 },
    fog: { color: 0xdfe4dc, intensity: 0.5, d0: 0.0018, H: 30, r0: 0, scatter: 0.4, scatterPow: 8 },
    exposure: 1.0,
    mist: 0,
    maxDistance: null,
  });
  Object.assign(PRESETS.night, {
    label: 'Alkony (Megye)',
    sky: { zenith: 0x1c2442, horizon: 0xc77a52, sunGlow: 0.85, stars: 0.35, moon: 0.5 },
    light: { color: 0xffb890, intensity: 0.95, el: 20, az: 245, shadow: 1, channel: 'moon' },
    hemi: { sky: 0x5a6aa0, ground: 0x24242a, intensity: 0.62 },
    fog: { color: 0x3c3a50, intensity: 1.0, d0: 0.022, H: 5, r0: 1.5, scatter: 0.85, scatterPow: 6, clearR: 11, clearK: 0.65 },
    exposure: 1.45,
    mist: 0.35,
    maxDistance: null,
  });
}

/** Ú-2, the pitchfork drover (TERV-2 5.2), on the spear brigand's rig and clips (no shield; a pitchfork prop). */
function forkDef() {
  const A = SPEAR.attacks;
  const row = (o, add) => Object.freeze({ ...o, ...add });
  return Object.freeze({
    ...SPEAR,
    hu: 'vasvillás hajcsár',
    lore: 'Lotho egyik bérence: idegen, nagydarab ember vasvillával. Messzire ér el, a feltöltött döfését nem lehet hárítani.',
    role: 'spear',
    weapons: Object.freeze({ main: SPEAR.weapons.main }),
    shield: undefined,
    stanceGuard: undefined,
    hp: 300,
    stance: 40,
    poise: 30,
    move: Object.freeze({ walk: 1.5, combat: 1.8, charge: 4.6 }),
    xp: 30,
    attacks: Object.freeze({
      thrust: row(A.thrust, { S: 26, A: 6, R: 30, dmg: 60, poise: 25, reach: 2.4, weight: 40 }),
      twin1: row(A.twin1, { S: 26, A: 6, R: 16, dmg: 50, reach: 2.4, weight: 30 }),
      twin2: row(A.twin2, { S: 22, A: 6, R: 32, dmg: 60, reach: 2.4 }),
      // #4 Felnyársalás: the charged skewer — not parryable (a light cue at its frame 28)
      high: row(A.high, { S: 40, A: 8, R: 44, dmg: 110, poise: 100, reach: 2.8, parry: false, weight: 20 }),
    }),
  });
}

/** A low-poly pitchfork laid along the spear prop's long axis (the spear's meshes hidden). */
function forkProp(kit) {
  const main = kit.main;
  const lods = kit.lods[0] || [];
  const m0 = lods[0];
  if (!main || !m0) return null;
  main.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(main.matrixWorld).invert();
  const box = new THREE.Box3();
  m0.geometry.computeBoundingBox();
  box.copy(m0.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m0.matrixWorld));
  const size = box.getSize(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const lo = box.min[axis];
  const hi = box.max[axis];
  const tipSign = Math.abs(hi) >= Math.abs(lo) ? 1 : -1;
  const tip = tipSign > 0 ? hi : lo;
  const butt = tipSign > 0 ? lo : hi;
  const len = Math.abs(tip - butt);
  const parts = [];
  const col = (g, c) => {
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    const cc = new THREE.Color(c);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  // built along +y from 0 (butt) to len (tip), then rotated onto the axis
  const shaftL = len * 0.8;
  parts.push(col(new THREE.CylinderGeometry(0.028, 0.032, shaftL, 6).toNonIndexed().translate(0, shaftL / 2, 0), '#6b5236'));
  parts.push(col(new THREE.BoxGeometry(0.34, 0.035, 0.035).toNonIndexed().translate(0, shaftL, 0), '#4a4a4c'));
  for (const x of [-0.15, 0, 0.15]) parts.push(col(new THREE.CylinderGeometry(0.006, 0.016, len * 0.21, 4).toNonIndexed().translate(x, shaftL + len * 0.105, 0), '#5a5a5e'));
  const g = mergeAll(parts);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(axis === 'x' ? tipSign : 0, axis === 'y' ? tipSign : 0, axis === 'z' ? tipSign : 0));
  g.applyQuaternion(q);
  const off = new THREE.Vector3();
  off[axis] = butt;
  g.translate(off.x, off.y, off.z);
  const c = box.getCenter(new THREE.Vector3());
  for (const k of ['x', 'y', 'z']) if (k !== axis) g.translate(k === 'x' ? c.x : 0, k === 'y' ? c.y : 0, k === 'z' ? c.z : 0);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, worldMaterial({ name: 'wp-fork' }));
  mesh.name = 'wp-fork';
  mesh.castShadow = true;
  for (const l of lods) if (l) l.material = new THREE.MeshBasicMaterial({ visible: false });
  main.add(mesh);
  return mesh;
}
function mergeAll(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A small hat for the ruffians (a dark felt brim + crown) on the head socket. */
function ruffianHat(e) {
  let sock = null;
  e.root.traverse((o) => {
    if (!sock && o.isBone && /head/i.test(o.name)) sock = o;
  });
  if (!sock) return;
  const brim = new THREE.CylinderGeometry(0.2, 0.2, 0.025, 8).toNonIndexed();
  const crown = new THREE.CylinderGeometry(0.1, 0.12, 0.13, 8).toNonIndexed().translate(0, 0.07, 0);
  const tint = (g, c) => {
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    const cc = new THREE.Color(c);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const g = mergeAll([tint(brim, '#3a3530'), tint(crown, '#2e2a26')]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, worldMaterial({ name: 'wp-hat' }));
  m.name = 'wp-hat';
  m.position.set(0, 0.13, 0.01);
  m.castShadow = true;
  sock.add(m);
}

export async function createShireScene(ctx) {
  const t0 = performance.now();
  const scene = new THREE.Scene();
  scene.name = 'wproto-shire';
  ctx.scene = scene;
  shirePresets();
  const startDusk = P.get('time') === 'dusk' || (CAMP_ON && !P.get('time')); // (W-41b: the camp sleeps at night)
  const atmos = await createAtmosphere(ctx, { scene, state: startDusk ? 'night' : 'morning' });
  ctx.atmos = atmos;
  ctx.time = atmos.time;
  const world = buildWorld(ctx, scene);

  // --- lantern lights (off by day)
  const lanternLights = LANTERNS.map((L) => {
    const gy = world.groundY(L.x, L.z);
    return atmos.lights.add({ position: [L.x, gy + L.y - 0.2, L.z], color: 0xffb35c, intensity: 0, radius: L.yard ? 9 : 7, flicker: 0.07, glow: 0.7, kind: 'lantern' });
  });

  // --- actors
  const actors = getActorWorld(ctx, { seed: +(P.get('seed') || 1) });
  const H = REST.hero;
  const hero = await actors.spawnHero({ x: H.x, z: H.z, yaw: H.yaw });
  hero.autoRespawn = false;
  const lib = getAnimWorld(ctx).lib;
  await lib.load(['torch_swing_1', 'spell_fire']).catch(() => {});
  const brigandAi = await import('../../src/actors/ai/brigand.js');
  const FORK = forkDef();
  const droverMod = DROVERS_ON || CAMP_ON ? await import('./drovers.js') : null; // W-41b
  const w41dMod = W41D_ON ? await import('./houndspy.js') : null; // W-41d
  const w41cMod = W41C_ON ? await import('./rider-mounted.js') : null; // W-41c
  const roster = []; // { kind, spec, e }
  let rogue = null; // W-34c (made once the HUD exists; its hooks see every later spawn)
  async function spawnOne(r) {
    const s = r.spec;
    const park = r.kind === 'wolf' && !duskOn;
    const at = park ? { x: SPAWNS.park.x + roster.indexOf(r) * 3, z: SPAWNS.park.z } : s;
    // W-41b: `&drovers=` — the ruffians as drovers; the drover roster entries carry their own spawn options (the camp)
    const dType = droverMod && DROVERS_ON && r.kind === 'ruffian' ? droverMod.droverTypeOf(s.type) : null;
    const e = s.opts
      ? await actors.spawnEnemy(s.type, { x: at.x, z: at.z, yaw: s.yaw, ...s.opts })
      : dType
        ? await actors.spawnEnemy(dType, { x: at.x, z: at.z, yaw: s.yaw, band: 'lotho', patrol: PATROL_ON && s.patrol ? s.patrol : undefined })
        : s.type === 'fork'
          ? await actors.spawnEnemy(FORK, { x: at.x, z: at.z, yaw: s.yaw, ai: brigandAi, band: 'lotho' })
          : await actors.spawnEnemy(s.type, { x: at.x, z: at.z, yaw: s.yaw, band: r.kind === 'wolf' ? 'shire-wolves' : 'lotho', pack: 'shire-wolves', patrol: PATROL_ON && s.patrol ? s.patrol : undefined });
    r.e = e;
    if (dType || r.kind === 'drover' || r.kind === 'w41d') await e.kit?.ready;
    else if (r.kind === 'ruffian') {
      ruffianHat(e);
      if (s.type === 'fork') e.kit?.ready?.then(() => forkProp(e.kit));
      await e.kit?.ready;
    }
    if (park) {
      e.spawn = { x: at.x, z: at.z, yaw: s.yaw };
      e.root.visible = false;
    }
    styleCharacter(e.root);
    if (r.kind === 'w41c') w41cMod?.dress(e, styleCharacter); // W-41c: his horse
    rogue?.hooks.onSpawn(r, e);
    return e;
  }
  let duskOn = startDusk;
  for (const s of SPAWNS.ruffians) roster.push({ kind: 'ruffian', spec: s, e: null });
  for (const s of SPAWNS.wolves) roster.push({ kind: 'wolf', spec: s, e: null });
  if (droverMod) roster.push(...droverMod.droverRoster(ctx, P)); // W-41b: the yard extras, the camp's sleepers
  if (w41dMod) roster.push(...w41dMod.w41dRoster(ctx, P)); // W-41d: the hounds, the spy
  if (w41cMod) roster.push(...w41cMod.w41cRoster(ctx, P)); // W-41c: the mounted Rider
  for (const r of roster) await spawnOne(r);
  if (roster[0].e?.kit) await roster[0].e.kit.ready.then(() => new Promise((res) => setTimeout(res, 0)));
  styleCharacter(hero.root, { silhouette: !REAL_CAM });

  // the torch: lit only at dusk (the game's own snuff mechanism: torchOutUntil); the left hand: shield ↔ torch (key 5)
  const hf = hero.fighter;
  const setTorchLit = (on) => {
    hf.torchOutUntil = on ? 0 : 1e12;
  };
  setTorchLit(startDusk);

  // --- the 3/4 camera: the game's (W-29) — volumes from src/data/camera-volumes.js 'wproto-shire', the merged
  // occluder chunks (hedges, roofs, crowns) tagged for the capsule fade; look.js's screen cut-out switched off
  const rig = getCameraRig(ctx);
  const fight = { target: null, active: 0, big: false };
  let cam34;
  if (REAL_CAM) {
    rig.setMode('34');
    rig.topdown.setFightProvider(() => fight);
    lookParams.cutRadius = 0;
    scene.traverse((o) => {
      if (o.isMesh && o.material === world.occluders) o.userData.occluder = 'occluder';
    });
    // the old capture scripts drive `cam34.state.override` / read `cam34.state.target`
    const td = rig.topdown;
    cam34 = {
      real: true,
      topdown: td,
      params: td.params,
      state: {
        get override() {
          return td.override;
        },
        set override(v) {
          td.override = v;
        },
        get target() {
          return td.state.target;
        },
        get dist() {
          return td.state.dist;
        },
      },
    };
  } else cam34 = install34(ctx, rig, () => fight);
  rig.follow(hero.subject);
  rig.snap();

  // --- UI
  const text = createText();
  text.attach(ctx);
  const hud = createHud({ bus: ctx.bus, getHero: () => hero.fighter, ctx });
  const worldui = createWorldUI({ capacity: 64 });
  const markers = createWorldMarkers({ ctx, ui: worldui, actors });
  scene.add(worldui.mesh);
  if (P.get('hud') === '0') hud.setVisible(false);

  const play = createPlay(ctx, { scene, hero, actors, world, text, hud, roster });
  await play.rider?.loading;
  rogue = createRoguelite(ctx, { hero, actors, roster, text, hud, groundY: (x, z) => world.groundY(x, z), scene });
  for (const r of roster) if (r.e) rogue.hooks.onSpawn(r, r.e);
  // W-41a: Farmer Maggot's dogs on a stand-in farm in the south meadow (`&dogs=1`, `&dogs=hostile`; proto/shire/farmdogs.js)
  const dogsQ = P.get('dogs');
  const farmdogs = dogsQ && dogsQ !== '0' ? await (await import('./farmdogs.js')).createFarmDogs(ctx, { actors, text, getRogue: () => rogue, styleCharacter, hostile: dogsQ === 'hostile' }) : null;

  // W-41b: the drovers' camp props, haystacks, the water, the glyph hints (proto/shire/drovers.js)
  const drovers = droverMod ? await droverMod.createDroverScene(ctx, { scene, world, text, hero }) : null;
  // W-41c: the stand-in causeway of `&rider=embankment` (proto/shire/rider-mounted.js)
  if (w41cMod) await w41cMod.createW41c(ctx, { scene, world, P });

  // --- day / dusk
  const badge = document.getElementById('wp-badge');
  const writeBadge = () => {
    if (P.get('badge') === '0') return;
    badge.hidden = false;
    // W-37: the debug keys are F9 / F2 since W-34g / W-34h (N and H are game bindings now); with a pad the controls are
    // under Szünet → Irányítás (the debug keys stay keyboard-only: prototype aids, not game actions)
    badge.innerHTML = `${duskOn ? 'Alkony' : 'Nappal'} — <b>F9</b>: ${duskOn ? 'nappal' : 'alkony'}<br><b>F2</b>: irányítás`;
  };
  function setDuskOn(on, seconds = 4) {
    duskOn = on;
    atmos.time.set(on ? 'night' : 'morning', seconds, 'wproto');
    setTorchLit(on);
    // the wolves: out at dusk, gone by day
    for (const r of roster) {
      if (r.kind !== 'wolf' || !r.e || !r.e.fighter.alive) continue;
      const s = on ? r.spec : { x: SPAWNS.park.x + roster.indexOf(r) * 3, z: SPAWNS.park.z, yaw: r.spec.yaw };
      r.e.teleport(s.x, s.z, s.yaw);
      r.e.spawn = { x: s.x, z: s.z, yaw: s.yaw };
      r.e.root.visible = on;
      if (r.e.brain) {
        r.e.brain.state = 'idle';
        r.e.brain.target = null;
      }
    }
    play.rider?.setDusk(on);
    writeBadge();
  }
  writeBadge();

  // --- rest, death, respawn
  let resetting = false;
  async function resetEnemies(reason = 'rest') {
    rogue?.hooks.beforeReset(reason);
    // W-34c: a defeated mini-boss stays away; at a rest the guarded lantern (L-1) keeps its dead
    const skip = new Set(roster.filter((r) => rogue?.hooks.skip(r, reason)));
    for (const r of roster) {
      if (r.e && actors.enemies.includes(r.e)) actors.despawn(r.e);
      r.e = null;
    }
    for (const r of roster) if (!skip.has(r)) await spawnOne(r);
  }
  const fade = document.getElementById('wp-fade');
  async function restAndReset(reason) {
    if (resetting) return;
    resetting = true;
    fade.classList.add('on');
    await new Promise((r) => setTimeout(r, 650));
    getLockOn(ctx).release?.(0);
    hero.respawn({ x: H.x, z: H.z, yaw: H.yaw });
    play.refill();
    await resetEnemies(reason);
    rogue?.hooks.afterRespawn(reason);
    fade.classList.remove('on');
    text.show('toast', reason === 'death' ? 'Magadhoz térsz a lámpás mellett.' : 'Megpihentél a lámpásnál — az ellenfelek visszatértek.', { frames: 200 });
    resetting = false;
    if (reason === 'rest' && rogue && P.get('restmenu') !== '0') rogue.openMenu();
  }
  let deadAt = -1;
  ctx.bus.on('sandbox:heroDied', (e) => {
    deadAt = e.frame;
    hud.banner?.('Elestél');
    rogue?.onFaint(e.frame); // W-34c: „Elájultál” — 75 % stays, 25 % in the pile
  });

  // --- keys of the prototype (F9: day / dusk — W-34g: N is the real `invokeNext` binding now; F2: help — W-34h: H is the
  // real `stealthArt` binding now)
  const helpEl = document.getElementById('wp-help');
  // W-37: drawn from the live bindings of the current device (redrawn on a device change; a pad button hides it)
  const drawHelp = () => {
    const it = ctx.input?.intent?.(0);
    helpEl.innerHTML = helpHtml((c) => (ctx.input?.glyph ? ctx.input.glyph(c, 0) : c), it?.device === 'pad');
  };
  drawHelp();
  ctx.bus.on('app:ready', drawHelp);
  ctx.bus.on('input:device', () => {
    drawHelp();
    if (helpUntil && performance.now() > 2500 && !helpEl.hidden && ctx.input?.intent?.(0)?.device === 'pad') {
      helpEl.hidden = true;
      helpUntil = 0;
    }
  });
  let helpUntil = P.get('help') === '0' ? 0 : performance.now() + 14000;
  helpEl.hidden = P.get('help') === '0';
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'F9') {
      e.preventDefault();
      setDuskOn(!duskOn);
    }
    else if (e.code === 'F2' && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      helpEl.hidden = !helpEl.hidden;
      helpUntil = 0;
    } else if (helpUntil && performance.now() > 2500 && !helpEl.hidden && e.code !== 'F2') {
      helpEl.hidden = true;
      helpUntil = 0;
    }
  });

  // --- the autopilot for the perf / capture runs (`&bot=1`, the sandbox's own: src/sandbox/arena.js createBot)
  const bot = P.get('bot') === '1' ? createBot(ctx, actors, createRng(1234)) : null;
  const god = P.get('god') === '1';

  // --- late per-frame updates: after the camera moved (scene.onBeforeRender runs inside the pipeline's scene pass)
  let lastT = performance.now();
  let renderFrames = 0;
  const chest = new THREE.Vector3();
  scene.onBeforeRender = (renderer, sc, camera) => {
    if (renderFrames === 0) {
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    atmos.update(camera, dt);
    world.update(dt);
    const w = atmos.time.weights;
    const k = w ? w.night ?? 0 : duskOn ? 1 : 0;
    setDusk(k);
    world.windows.emissiveIntensity = 2.4 * k;
    for (let i = 0; i < lanternLights.length; i++) {
      const l = lanternLights[i];
      l.intensity = 1.25 * k;
      l.enabled = k > 0.02;
    }
    const hr = hero.root.position;
    chest.set(hr.x, hr.y + 1.0, hr.z);
    const amb = atmos.params?.hemi?.intensity ?? 0.8;
    updateLook(camera, ctx.core.pipeline?.viewport || ctx.core.size, chest, now / 1000, amb);
  };

  const lock = getLockOn(ctx);
  const LP = { x: 0, y: 0, z: 0 };
  const CAMP = { x: 0, y: 0, z: 0 };
  const CHP = { x: 0, y: 0, z: 0 };
  let silOn = false;
  const physLos = (a, b) => ctx.phys.lineOfSight(a, b);
  const stats = { programsAfterWarm: 0, runtimePrograms: 0, loadMs: 0 };
  let warmSet = null;

  const api = {
    scene,
    camera: ctx.camera,
    hero,
    actors,
    atmos,
    world,
    roster,
    play,
    cam34,
    hud,
    text,
    look: lookParams,
    get dusk() {
      return duskOn;
    },
    setDusk: (on, s = 0) => setDuskOn(!!on, s),
    rest: () => restAndReset('rest'),
    get rl() {
      return rogue;
    },
    farmdogs, // W-41a (`&dogs=1`)
    drovers, // W-41b (`&drovers=1|all`, `&camp=1`)
    w41d: w41dMod ? w41dMod.w41dApi(ctx, roster) : null, // W-41d (`&hounds=1`, `&spy=1|escort`)
    w41c: w41cMod ? w41cMod.w41cApi(ctx, roster, P) : null, // W-41c (`&rider=patrol|embankment`)
    onStep: null, // QA: a per-step callback (frame-exact scripting)
    /** QA: a logical button of the game (bindings.js) — 'tap' | 'press' | 'release'. */
    input: (action, type = 'tap') => ctx.input?.qaInput({ player: 0, action, type, value: null }),
    teleport(x, z, yaw = 0) {
      hero.teleport(x, z, yaw);
      rig.snap();
    },
    newPrograms: () => (ctx.renderer.info.programs || []).filter((p) => warmSet && !warmSet.has(p)).map((p) => `${p.name} ${String(p.cacheKey).slice(0, 160)}`),
    stats: () => ({ ...stats, ...lookStats(ctx.renderer), world: world.stats, grass: world.grass.count, calls: ctx.core.pipeline?.sceneCalls, enemies: actors.enemies.length, hidden: play.hidden }),
    step(frame) {
      // the fight state for the camera
      const t = getTarget(ctx, 0);
      fight.target = t;
      fight.big = !!t && (t.height || 0) > 3;
      let active = 0;
      for (const e of actors.enemies) {
        if (!e.fighter.alive || !e.brain) continue;
        const st = e.brain.state;
        if ((st === 'combat' || st === 'alert') && Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) < 25) active++;
      }
      fight.active = active;
      actors.step(frame);
      if (bot) bot.step(frame);
      if (api.onStep) api.onStep(frame);
      if (god && hf.hp < hf.hpMax * 0.5) hf.hp = hf.hpMax;
      play.step(frame);
      drovers?.step(frame); // W-41b
      // rest at the lantern
      const dr = Math.hypot(hero.actor.x - REST.x, hero.actor.z - REST.z);
      const intent = ctx.input?.intent(0);
      // W-34c: the rest menu / the pile come first
      const used = rogue ? rogue.step(frame, intent) : false;
      if (used) {
        if (api.restHint && !rogue.nearPile()) {
          text.hide('hint');
          api.restHint = false;
        }
      } else if (dr < 2.6 && hf.alive && !resetting) {
        if (!api.restHint) {
          text.show('hint', 'E / Y: Pihenés a lámpásnál');
          api.restHint = true;
        }
        if (intent?.cmd.interact) restAndReset('rest');
      } else if (api.restHint) {
        text.hide('hint');
        api.restHint = false;
      }
      if (deadAt >= 0 && frame - deadAt > 170 && !resetting) {
        deadAt = -1;
        restAndReset('death');
      }
      if (helpUntil && performance.now() > helpUntil) {
        helpEl.hidden = true;
        helpUntil = 0;
      }
      hud.update(frame);
      text.tick(frame);
    },
    render(alpha) {
      if (renderFrames++ === 0) worldui.install(ctx);
      actors.render(alpha);
      play.render(alpha);
      rogue?.render();
      worldui.begin(ctx.camera.aspect);
      const t = getTarget(ctx, 0);
      if (t) {
        const hnd = actors.all.find((a) => a.actor === t);
        lock.lockPoint(t, LP);
        const px = hnd ? hnd.root.position.x : t.x;
        const py = (hnd ? hnd.root.position.y : t.y) + (LP.y - t.y);
        const pz = hnd ? hnd.root.position.z : t.z;
        worldui.reticle(px, py, pz, performance.now() / 1600);
      }
      markers.draw(t ? ctx.combat?.fighterOf?.(t) || null : null);
      worldui.end();
      // the silhouette only when something can hide him: in cover, or a solid between the camera and his chest
      // (the real camera brings its own: occlusion.js + fx/xray.js)
      if (!REAL_CAM && renderFrames % 6 === 0) {
        const cp = ctx.camera.position;
        CAMP.x = cp.x; CAMP.y = cp.y; CAMP.z = cp.z;
        CHP.x = hero.root.position.x; CHP.y = hero.root.position.y + 1.1; CHP.z = hero.root.position.z;
        silOn = hf.alive && (play.hidden || !!play.state.cover || !physLos(CAMP, CHP));
      }
      if (!REAL_CAM) setSilhouette(silOn);
      // runtime program compiles (should stay 0 after the warm-up; the pipeline's own full-screen passes compile on
      // the first frames, so the baseline is taken at frame 10)
      if (renderFrames === 10) {
        stats.programsAfterWarm = ctx.renderer.info.programs?.length ?? 0;
        warmSet = new Set(ctx.renderer.info.programs || []);
      }
      if (renderFrames % 30 === 0 && renderFrames > 10) {
        const n = ctx.renderer.info.programs?.length ?? 0;
        if (stats.programsAfterWarm && n > stats.programsAfterWarm + stats.runtimePrograms) {
          stats.runtimePrograms = n - stats.programsAfterWarm;
          console.warn(`wproto: ${stats.runtimePrograms} program(s) compiled after the warm-up`);
        }
      }
    },
    async afterSystems() {
      getCombatWorld(ctx);
    },
    async warm() {
      regradeLuts(ctx);
      // both moods' programs: the look is uniform-only, but warm once in each state anyway (lights on, torch lit)
      for (const l of lanternLights) {
        l.intensity = 1;
        l.enabled = true;
      }
      setTorchLit(true);
      const tw = performance.now(); // W-37: the area-switch breakdown (assets / scene build vs the program warm-up)
      stats.buildMs = Math.round(tw - t0);
      await ctx.core.warm(scene, ctx.camera);
      stats.warmMs = Math.round(performance.now() - tw);
      setTorchLit(duskOn);
      stats.programsAfterWarm = ctx.renderer.info.programs?.length ?? 0;
      warmSet = new Set(ctx.renderer.info.programs || []);
      stats.loadMs = Math.round(performance.now() - t0);
      if (startDusk) setDuskOn(true, 0);
    },
  };
  ctx.wproto = api;
  window.__wp = api;
  return api;
}

/**
 * W-37 (the controller review): the help overlay from the LIVE bindings of the current device — with a pad active
 * every row shows the pad's glyphs (was a keyboard-only table). `g(cmd)`: ctx.input.glyph; `pad`: the pad is active.
 */
function helpHtml(g, pad) {
  const G = (...cmds) => cmds.map((c) => g(c)).filter(Boolean).join(' ');
  const rows = [
    [G('move'), `mozgás (a kamera rögzített: fel = észak) · ${G('sprint')} tartva: futás`],
    ...(pad ? [] : [['kattintás a képre', 'egér befogása (Esc: elengedés, szünet)']]),
    [G('light'), 'könnyű ütés (3-as lánc) · hátulról / rejtekből: hátbaszúrás'],
    [G('heavy'), 'nehéz ütés (tartva: feltöltött, áttöri a blokkot)'],
    [G('roll'), 'gurulás (sebezhetetlen pillanatokkal) · álló helyzetben hátralépés'],
    [G('offhand'), 'pajzs: blokk (tartva)'],
    [G('skill'), 'pajzs: hárítás — utána könnyű ütés: riposzt'],
    [G('lockOn'), `célrögzítés be/ki · ${G('switchLeft')} ${G('switchRight')}: célváltás`],
    [G('throwStone'), `dobás: dobókés (6 db; a lámpásnál pótlódik) · csali-kő · füstölgő kóc · ${G('throwNext')}: következő dobható`],
    [G('stealthArt'), `<b>lopakodó-fogás</b> a helyről${pad ? ' (tartva)' : ''}: néma léptek / nyomolvasás / árnyékba olvadás — a pihenő-menü „Lopakodás” lapján cserélhető`],
    [G('useItem'), `gyógyfüves kulacs vagy a kijelölt főzet · ${G('itemNext')}: kulacs → főzetek`],
    [G('invoke'), `<b>fohász</b> (a kijelölt; töltettel — a lámpásnál töltődik) · tartva: erősített (60 fókusz) · ${G('invokeNext')}: a következő fohász`],
    [G('crouch'), 'guggolás · magas fűben vagy sövény tövében guggolva: <i>rejtve</i>'],
    [G('weaponLeft'), 'bal kéz: pajzs ↔ fáklya (alkonykor ég; a farkasok tartanak tőle)'],
    [G('interact'), 'pihenés a lámpásnál → pihenő-menü (szintlépés, Tábor, a lámpás fejlesztései, Tehetségek, Fohászok, Lopakodás, Tűz-főzés) · a kupac felvétele · gyógyfű szedése'],
    [G('map'), 'térkép · gyorsutazás a meggyújtott lámpáshoz (kontrolleren a View tartva: felszerelés)'], // W-61
    [G('pause'), 'szünet: beállítások, gombkiosztás, irányítás'],
    ...(pad ? [] : [['F9', 'nappal ↔ alkony'], ['F2', 'ez a súgó']]),
  ];
  return `<h3>Megye-prototípus — irányítás</h3><table>${rows.map(([k, t]) => `<tr><td>${k}</td><td>${t}</td></tr>`).join('')}</table>
<div class="foot">Lotho bérencei a malom rakodóudvarán, nyugatra. Alkonykor farkasok jönnek a híd túloldalán, a réten.${pad ? ' A súgó bármely gombra eltűnik; újra: Szünet → Irányítás.' : ''}</div>`;
}
