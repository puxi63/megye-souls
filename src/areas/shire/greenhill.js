// W-40c: the Shire's third part — M07 the Green Hill Country and MO6 the drovers' camp (TERV-2 2.2 row 5, 3.3 M07 /
// MO6, 3.4 RM-3, 3.5 "Esős délután" + the rain, 3.6 ME-05…ME-08 / ME-R2 / "korai túl erős ellenfél", 3.7 MT-3, 3.8
// the loot, 4.2 the M07 art row). The data and the lane geometry: greenhill-data.js (the layout / props generator
// tools/shire/gen-greenhill.mjs reads the same). It runs after the prologue and Bywater on the same area page and owns:
//   - the weather of the zone: entering M07 the afternoon turns rainy ("Esős délután": the page's `mist` state is the
//     Shire's rain light — applyGreenhillMood; the W-35 shower, one instanced draw); leaving it the day comes back;
//   - ME-R2, the Rider on horseback on the main sunken lane L1 (W-41c `mounted: { road, beat: 'patrol' }`): road-bound,
//     never over a hedge; the root hollow is a ditch / cover (crouched: unseen beyond 2.5 m, the scent × 0.35), the
//     hedge gaps and the tall grass hide through the hero's cover; in the rain the scent reaches × 0.8 [értelmezés].
//     He can be fought ("korai túl erős ellenfél"): his life is kept in `world.shireRiderLife` (shared with the ferry
//     boss, TERV-2 6.6), a withdrawal keeps him away until the next rest, a defeat for good;
//   - the canon scene (FR I/3, another tree [értelmezés]): the hoofbeats, the hint to the great tree's root hollow;
//     the Rider passing the hidden hero → "hid"; MT-3 deep in the hollow (a smith's iron, honey bread);
//   - RM-3: the rope-closed pasture gate on L4 — cut from the east (the tree's side), it swings open (its collider
//     goes): the great tree ↔ M06 directly;
//   - MO6: the drovers' camp (ME-05 spear, ME-06 maul, ME-07 archer, ME-08 pitchfork — the W-13d band AI); at night
//     asleep round their fire (the W-41b camp, the M06_NIGHT code of W-40b); the cart's loot (the woodcutter's axe,
//     pipe-weed, smith's irons), the pitchfork of ME-08 (both owed until W-59's weapon data exists), the bales as
//     ignitables, the camp fire can be lit; the slot of the Ú-10 mini-boss (W-41e: `bossSlot`);
//   - the lane graph (`graph`: the lanes, the gap edges — crouch / hound only —, the RM-3 gate edge) for the QA and
//     the later AI.
// SAVE (additive, no version bump): state.world.shire.greenhill = newGreenhill() (greenhill-data.js), plus
// state.world.shireRiderLife / shireRiderRetreated / shireRiderDefeated (the Rider's life across the Shire).
import * as THREE from 'three';
import { defineCamp } from '../../actors/drover/camp.js';
import { bindMini, miniGone } from '../../actors/minis/encounter.js';
import { loadEnemyType } from '../../actors/spawn.js';
import { getDroverFire } from '../../actors/drover/fire.js';
import { PRESETS } from '../../data/atmos.js';
import { WEAPONS } from '../../data/weapons.js';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { addHerb, rl } from '../../progression/roguelite.js';
import * as S from '../../progression/state.js';
import {
  buildLaneGraph, CAMERA_M07, CAMP, gapsResolved, inZone, LANES, LINES3, MO6_BANDS, MO6_BOSS, MO6_EXTRA, MO6_IGNITABLES, MO6_LOOT, MO6_NIGHT, MT3,
  newGreenhill, OBJECTIVES3, P3, polyline, PROMPTS3, RAIN, RM3, TREE,
} from './greenhill-data.js';

const D2R = Math.PI / 180;
const NIGHT_W = 0.5;

/**
 * The Shire's "Esős délután" (TERV-2 3.5: diffuse #c9ced0 1.0, no shadow; rain mist 0.012/m ≈ 80 m; the grey-green
 * #6b7a6a tone) on the page's `mist` state (PRESETS is per page; the Shire's own moods: area.js applyShireMoods).
 */
export function applyGreenhillMood() {
  Object.assign(PRESETS.mist, {
    label: 'Esős délután (Megye)',
    sky: { zenith: 0x7d8784, horizon: 0xaeb5b0, sunGlow: 0.08, stars: 0, moon: 0, clouds: 0.9 },
    light: { color: 0xc9ced0, intensity: 1.0, el: 58, az: 200, shadow: 0, channel: 'none' },
    hemi: { sky: 0xb8c2bc, ground: 0x4c5a44, intensity: 1.15 },
    fog: { color: 0x8c9890, intensity: 0.7, d0: 0.012, H: 22, r0: 0, scatter: 0.15, scatterPow: 4, clearR: 12, clearK: 0.6 },
    exposure: 1.12,
    lut: 'mist',
    mist: 0.12,
    rain: RAIN.amount,
    maxDistance: null,
    glow: null,
  });
}

export async function createGreenhill(ctx, o) {
  const { scene, kit, actors, hero, campaign, text, hud, atmos, groundY, toWorld, yawOfHeading, prologue, phys } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.greenhill && typeof W.greenhill === 'object' ? W.greenhill : (W.greenhill = newGreenhill());
  for (const [k, v] of Object.entries(newGreenhill())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 240) => text.show('toast', m, { frames });
  const posW = (p) => toWorld(p[0], p[1]);
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const R = { frame: 0, prompt: null, mode: null, lastMode: 0, raining: false, dead: new Set(), passHidden: 0, riderNear: Infinity };
  const stats = { spawned: 0, respawns: 0, used: 0, rainOn: 0, rainOff: 0, riderSpawns: 0, hidPasses: 0, found: 0, gateCuts: 0 };
  const graph = buildLaneGraph();
  const timeFixed = ['night', 'dawn', 'morning', 'rain'].includes(Q.get('time'));
  const nightNow = () => (o.timeStory ? o.timeStory.isNight() : (atmos.time.weights?.night ?? 0) >= NIGHT_W); // (W-42: the story's look)

  // --- a kit piece as its own mesh (the kit-static program: no new shader) -----------------------------------------
  function pieceMesh(id, name) {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(id);
      if (!p) continue;
      const L = p.lods[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
      g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, kit.materials.static);
      m.name = name;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    return null;
  }
  /** A small box in the kit-static look (vertex colour, no glow): the rope. */
  function boxMesh(w, h, d, color, name) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const n = g.attributes.position.count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.deleteAttribute('uv');
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = name;
    scene.add(m);
    return m;
  }

  // --- the weather: the rainy afternoon of the zone ------------------------------------------------------------------
  function setRain(on, seconds) {
    // W-42: the story's time owns the weather (time-story.js: the shower over M07); this is its QA override
    if (o.timeStory) {
      o.timeStory.qaRain(on);
      return;
    }
    if (on === R.raining) return;
    R.raining = on;
    if (on) {
      stats.rainOn++;
      if (!timeFixed || Q.get('time') === 'rain') atmos.time.set('mist', seconds, 'shire-greenhill');
      atmos.setRain(RAIN.amount, Math.max(0.01, seconds * 0.4));
    } else {
      stats.rainOff++;
      if (!timeFixed) atmos.time.set('morning', seconds, 'shire-greenhill');
      atmos.setRain(null, Math.max(0.01, seconds * 0.4));
    }
  }
  const rainNow = () => R.raining && !nightNow();

  // --- RM-3: the rope gate on L4 ---------------------------------------------------------------------------------------
  const l4 = polyline(LANES[RM3.lane].points);
  const gs = l4.nearest(RM3.at[0], RM3.at[1]).s;
  const [gx, gy, tx, ty] = l4.at(gs);
  const gateRot = Math.atan2(tx, -ty); // the gate's local x across the lane (its long side)
  const gateW = posW([gx, gy]);
  const gateY = groundY(gateW.X, gateW.Z);
  const gate = pieceMesh('farm_gate', 'shire-rm3-gate');
  const rope = boxMesh(0.08, 0.08, 0.55, '#6b5a3a', 'shire-rm3-rope');
  let gateCol = null;
  function placeGate(open) {
    // the hinge post at the west / north end: an open gate swings 90° along the lane, out of the way
    const hx = gateW.X - Math.cos(gateRot) * 1.87;
    const hz = gateW.Z + Math.sin(gateRot) * 1.87;
    const rot = open ? gateRot + Math.PI / 2 : gateRot;
    if (gate) {
      gate.rotation.y = rot;
      gate.position.set(hx + Math.cos(rot) * 1.87, gateY - 0.04, hz - Math.sin(rot) * 1.87);
      gate.updateMatrixWorld();
    }
    rope.visible = !open;
    rope.position.set(gateW.X + Math.cos(gateRot) * 1.75, gateY + 0.95, gateW.Z - Math.sin(gateRot) * 1.75);
    rope.rotation.y = gateRot;
    if (!open && !gateCol) {
      const tr = boxTris(-1.95, 0, -0.18, 1.95, 2.0, 0.18);
      const c = Math.cos(gateRot);
      const s = Math.sin(gateRot);
      const tris = [];
      for (let i = 0; i < tr.length; i += 3) tris.push(gateW.X + tr[i] * c + tr[i + 2] * s, gateY + tr[i + 1], gateW.Z - tr[i] * s + tr[i + 2] * c);
      gateCol = phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'shire-rm3-gate' });
    } else if (open && gateCol) {
      phys.statics.remove(gateCol);
      gateCol = null;
    }
  }
  placeGate(!!G.rm3);
  /** The hero on the gate's east side (the tree's), at the rope. */
  const atRopeEast = () => {
    const [x, y] = heroMap();
    return x > RM3.at[0] + 0.6 && Math.hypot(x - RM3.cutFrom[0], y - RM3.cutFrom[1]) < 2.0;
  };
  const atRopeWest = () => {
    const [x, y] = heroMap();
    return x < RM3.at[0] - 0.6 && Math.hypot(x - RM3.at[0], y - RM3.at[1]) < 2.6;
  };

  // --- the crouch gaps: the kit's gap piece stands on the lowest ground round its foot, which at a gap is the ramp's
  // groove (down towards the lane) — its 1.0 m bar would sink below a standing head. Each gap gets its own bar over
  // the opening, 1.0–2.3 m above the groove's ground at the hedge line (the crouched capsule is 0.85 m: it passes).
  const gapBars = [];
  for (const g of gapsResolved()) {
    const [, , gtx, gty] = polyline(LANES[g.lane].points).at(g.s);
    const W0 = posW(g.at);
    const y0 = (o.mapGround ? o.mapGround(g.at[0], g.at[1]) : groundY(W0.X, W0.Z)) + 1.0;
    const tr = boxTris(-1.25, 0, -0.35, 1.25, 1.3, 0.35);
    // local x along the hedge line (the lane's tangent), z across it
    const ax = gtx;
    const az = -gty;
    const tris = [];
    for (let i = 0; i < tr.length; i += 3) tris.push(W0.X + tr[i] * ax - tr[i + 2] * az, y0 + tr[i + 1], W0.Z + tr[i] * az + tr[i + 2] * ax);
    gapBars.push(phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: `shire-gap-bar-${g.id}` }));
  }

  // --- the root hollow: a ditch for the Rider, a cover for the ambush (the hidden icon) -------------------------------
  const inHollow = (X, Z, Y = null) => {
    if (Math.hypot(X - TREE.hollow[0], -Z - TREE.hollow[1]) > TREE.hollowR) return false;
    return Y == null || Math.abs(Y - groundY(X, Z, Y)) < 0.8;
  };
  const unCover = ctx.combat?.ambush?.registerCover?.((x, z) => (inHollow(x, z) ? 'ditch' : null)) || null;

  // --- the Rider (ME-R2) -------------------------------------------------------------------------------------------------
  const road = LANES.L1.points.map(([x, y]) => [x, -y]);
  const roadPl = polyline(LANES.L1.points);
  let rider = null;
  const riderGone = () => state.world.shireRiderDefeated || G.rider === 'driven';
  async function spawnRider() {
    if (rider || riderGone() || Q.get('rider') === '0') return null;
    const s0 = Q.has('riderAt') ? +Q.get('riderAt') : 120;
    const [x, y] = roadPl.at(s0);
    try {
      rider = await actors.spawnEnemy('rider', {
        x, z: -y, yaw: Math.PI / 2,
        mounted: { road, beat: 'patrol', start: s0 },
        wind: () => ({ x: 1, z: 0, k: rainNow() ? RAIN.scentK : 1 }),
        night: () => nightNow(),
        fog: () => false,
        ditch: (X, Z, Y) => inHollow(X, Z, Y),
        // on foot (after a dismount): the lanes and the fields next to his lane — not the whole zone (W-41c)
        allowed: (X, Z) => {
          const n = roadPl.nearest(X, -Z);
          return n.d < 22 || Object.values(LANES).some((L) => polyline(L.points).nearest(X, -Z).d < 3.5);
        },
        life: Number.isFinite(state.world.shireRiderLife) ? state.world.shireRiderLife : undefined,
        retreated: !!state.world.shireRiderRetreated,
        keep: true,
      });
      rider.shireId = 'ME-R2';
      rider.shireGate = 'k2';
      stats.riderSpawns++;
    } catch (err) {
      console.warn('shire: ME-R2 (the mounted Rider) was not spawned', err);
      rider = null;
    }
    return rider;
  }
  function despawnRider() {
    if (rider && actors.enemies.includes(rider)) actors.despawn(rider);
    rider = null;
  }
  const offRetreat = ctx.bus.on('rider:retreat', (e) => {
    if (!rider || e.id !== rider.id) return;
    state.world.shireRiderLife = e.life;
    state.world.shireRiderRetreated = true;
    save();
  });
  const offDriven = ctx.bus.on('rider:driven', (e) => {
    if (!rider || e.id !== rider.id) return;
    G.rider = 'driven';
    state.world.shireRiderLife = e.life;
    toast(LINES3.riderDriven, 300);
    save();
  });
  const offDefeated = ctx.bus.on('rider:defeated', (e) => {
    if (!rider || e.id !== rider.id) return;
    G.rider = 'defeated';
    state.world.shireRiderDefeated = true;
    state.world.shireRiderLife = 0;
    toast(LINES3.riderDefeated, 300);
    save();
  });
  /** The Rider's life after a fight (kept between the visits; the ferry boss reads it — TERV-2 6.6). */
  function keepRiderLife() {
    // (W-43b: the Rider fell elsewhere — at the ferry: this one is only the same Rider's leftover; it leaves, no write)
    if (state.world.shireRiderDefeated && G.rider !== 'defeated') {
      if (rider) despawnRider();
      return;
    }
    const life = rider?.brain?.rd?.resolve;
    if (Number.isFinite(life) && life > 0 && life !== state.world.shireRiderLife) {
      const max = rider.def?.resolve?.max ?? Infinity;
      if (life < max) state.world.shireRiderLife = life;
    }
  }

  // --- MO6: the drovers' camp -----------------------------------------------------------------------------------------
  const campW = posW(CAMP.fire);
  const camp = defineCamp(ctx, { id: 'mo6-camp', x: campW.X, z: campW.Z, fireR: CAMP.fireR });
  const campFire = atmos.fires?.add?.({ position: [campW.X, groundY(campW.X, campW.Z) + 0.15, campW.Z], kind: 'campfire' }) || null;
  const dfire = getDroverFire(ctx);
  const ignitables = MO6_IGNITABLES.map(([x, y, r]) => {
    const w = posW([x, y]);
    return dfire.addIgnitable({ x: w.X, z: w.Z, r, kind: 'stack' });
  });
  // W-42 (the W-41e hand-over): the Ú-10 arena — the camp fire he kicks apart, the carts and the bales that stop his
  // chain whip (their colliders are the kit's), his whistle men (`adds`, filled at the spawn)
  const coverOf = ([kit, x, y, yaw]) => {
    const w = posW([x, y]);
    const cart = kit === 'cart_lotho';
    return { x: w.X, z: w.Z, hx: cart ? 1.7 : 0.6, hz: cart ? 0.95 : 0.6, yaw: yawOfHeading(yaw), kind: cart ? 'cart' : 'bale' };
  };
  const arena = {
    fire: { x: campW.X, z: campW.Z, handle: campFire, out: false },
    covers: CAMP.props.filter((p) => p[0] === 'cart_lotho' || p[0] === 'pipeweed_bale').map(coverOf),
    adds: [],
  };
  const live = new Map();
  async function despawnCamp() {
    for (const e of live.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    live.clear();
  }
  async function spawnMO6() {
    await despawnCamp();
    R.dead.clear();
    const night = nightNow();
    R.mode = night ? 'night' : 'day';
    campFire?.setLit?.(night || !!G.campFire);
    const sleepersN = [...MO6_BANDS, ...MO6_EXTRA.adds.filter((a) => MO6_EXTRA.nightSleepers.includes(a.id))];
    for (const m of night ? sleepersN : MO6_BANDS) {
      let at = m.at;
      let yaw = m.yaw;
      const opts = { band: 'mo6', wind: { x: 1, z: 0 } };
      if (night) {
        const s = MO6_NIGHT.sleepers.find((x) => x[0] === m.id);
        if (!s) continue;
        at = [CAMP.fire[0] + Math.sin(s[1] * D2R) * s[2], CAMP.fire[1] + Math.cos(s[1] * D2R) * s[2]];
        yaw = s[1] + 180;
        opts.sleep = { camp: camp.id };
      }
      const w = posW(at);
      try {
        const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(yaw), ...opts });
        e.shireId = m.id;
        e.shireGate = 'k2';
        live.set(m.id, e);
        stats.spawned++;
      } catch (err) {
        console.warn(`shire: ${m.id} (${m.type}) was not spawned`, err);
      }
    }
    // W-42: the camp's hounds (by day one at the tent; at night two dozing by the fire)
    for (const m of night ? MO6_EXTRA.night : MO6_EXTRA.day) {
      const w = posW(m.at);
      try {
        const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(m.yaw), band: 'mo6', pack: 'mo6', wind: { x: 1, z: 0 } });
        e.shireId = m.id;
        e.shireGate = 'k2';
        if (night && e.brain) e.brain.passive = true;
        live.set(m.id, e);
        stats.spawned++;
      } catch (err) {
        console.warn(`shire: ${m.id} (${m.type}) was not spawned`, err);
      }
    }
    if (bossSlot.enabled) await bossSlot.spawn();
  }
  /**
   * The Ú-10 mini-boss slot (W-41e builds the drover boss: its proto flag and its spawn call come with it). Turned on
   * by MO6_BOSS.enabled or `&mo6boss=1`; `bossSlot.spawn()` places him at the tent with the camp's band; `onKill` /
   * the respawn go through the camp's own code (`live`).
   */
  const bossSlot = {
    ...MO6_BOSS,
    enabled: MO6_BOSS.enabled || Q.get('mo6boss') === '1',
    entity: null,
    opts: {},
    enc: null,
    async spawn(type = MO6_BOSS.type, extra = {}) {
      const w = posW(MO6_BOSS.at);
      try {
        // W-42 (the W-41e hand-over): a defeated drover boss never comes back (his whistle men neither)
        bossSlot.enc?.dispose?.();
        bossSlot.enc = null;
        bossSlot.entity = null;
        const { def } = await loadEnemyType(ctx, type);
        if (miniGone(state, def)) return null;
        const night = nightNow();
        arena.adds = [];
        arena.fire.out = false;
        const e = await actors.spawnEnemy(type, { x: w.X, z: w.Z, yaw: yawOfHeading(MO6_BOSS.yaw), band: MO6_BOSS.band, wind: { x: 1, z: 0 }, arena, ...bossSlot.opts, ...extra });
        e.shireId = MO6_BOSS.id;
        e.shireGate = 'k2p';
        if (night && e.brain) e.brain.passive = true; // dozing by the fire; the camp's alarm wakes him
        live.set(MO6_BOSS.id, e);
        bossSlot.entity = e;
        // the whistle's two men behind the carts by day (passive until his #4: W-41e `arena.adds`)
        if (!night) {
          for (const a of MO6_EXTRA.adds) {
            const aw = posW(a.at);
            const x = await actors.spawnEnemy(a.type, { x: aw.X, z: aw.Z, yaw: yawOfHeading(a.yaw), band: 'mo6-carts', wind: { x: 1, z: 0 } });
            x.shireId = a.id;
            x.shireGate = 'k2p';
            if (x.brain) x.brain.passive = true;
            live.set(a.id, x);
            arena.adds.push(x);
          }
        }
        bossSlot.enc = bindMini(ctx, e, { state, name: 'a hajcsár-gazda', getHero: () => hf, banner: (t, g, k) => hud?.banner?.(t, g, k) });
        return e;
      } catch (err) {
        console.warn(`shire: the MO6 boss slot (${type}) was not spawned`, err);
        return null;
      }
    },
  };

  /**
   * W-42: the dozing hounds and the boss at the night camp (passive) wake with the camp: a sleeper up, one of them hurt,
   * or the hero within 4 m of one of them.
   */
  function wakeCamp(frame) {
    const dozing = [...live.values()].filter((e) => e.brain?.passive && e.fighter?.alive && !e.brain.sleep);
    if (!dozing.length) return;
    const alarm = [...live.values()].some((e) => e.fighter?.alive && e.brain?.sleep && e.brain.sleep.state !== 'asleep')
      || dozing.some((e) => e.fighter.hp < e.fighter.hpMax || Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) < 4);
    if (!alarm) return;
    for (const e of dozing) {
      e.brain.passive = false;
      e.brain.alert?.(frame, true);
    }
    R.campWoke = (R.campWoke | 0) + 1;
  }
  const offMini = ctx.bus.on('mini:fight', (e) => {
    if (e.phase === 'defeated' && bossSlot.entity && e.id === bossSlot.entity.def?.mini?.id) save();
  });

  // --- loot that may be owed (the weapon ids are W-59's) ----------------------------------------------------------------
  function giveWeapon(id, owedKey) {
    if (WEAPONS[id]) {
      if (!state.owned.includes(id)) S.giveLoot(state, { id, n: 1 });
      G[owedKey] = false;
      return true;
    }
    G[owedKey] = true;
    return false;
  }
  if (G.forkOwed) giveWeapon(MO6_LOOT.fork, 'forkOwed');
  if (G.axeOwed) giveWeapon(MO6_LOOT.axe, 'axeOwed');

  function onKill(e) {
    if (!e?.shireId || ![...live.values()].includes(e)) return false;
    R.dead.add(e.shireId);
    if (e.shireId === 'ME-08' && !G.forkGot) {
      G.forkGot = true;
      const ok = giveWeapon(MO6_LOOT.fork, 'forkOwed');
      toast(ok ? 'A hajcsár vasvillája a tiéd.' : `A hajcsár vasvillája — ${LINES3.owed}`, 260);
    }
    if (MO6_BANDS.every((m) => R.dead.has(m.id)) && !G.camp) {
      G.camp = true;
      setTimeout(() => toast(LINES3.campDone, 240), ctx.qa ? 20 : 2400);
    }
    campaign.applyHero?.(false);
    save();
    return true;
  }

  // --- the interactions ---------------------------------------------------------------------------------------------------
  const inters = [
    { id: 'mt3', at: MT3.at, r: 1.5, prompt: PROMPTS3.mt3, when: () => !G.mt3, use() {
      G.mt3 = true;
      S.giveLoot(state, { id: 'smithIron', n: MT3.smithIron });
      state.items.honeyBread = (state.items.honeyBread ?? 0) + MT3.honeyBread;
      toast(LINES3.mt3);
    } },
    { id: 'rm3', at: RM3.cutFrom, r: 2.0, prompt: PROMPTS3.rm3, when: () => !G.rm3 && atRopeEast(), use() {
      G.rm3 = true;
      stats.gateCuts++;
      placeGate(true);
      toast(LINES3.rm3);
      ctx.bus.emit('shire:shortcut', { id: 'RM-3' });
    } },
    { id: 'rm3West', at: RM3.westAt, r: 2.0, prompt: PROMPTS3.rm3Closed, info: true, when: () => !G.rm3 && atRopeWest(), use() {} },
    { id: 'cart', at: MO6_LOOT.cart, r: 2.0, prompt: PROMPTS3.cart, when: () => !G.cart, use() {
      G.cart = true;
      addHerb(state, 'pipeWeed', MO6_LOOT.pipeWeed);
      S.giveLoot(state, { id: 'smithIron', n: MO6_LOOT.smithIron });
      const ok = giveWeapon(MO6_LOOT.axe, 'axeOwed');
      toast(ok ? LINES3.cart : `${LINES3.cart}\nA fejsze ${LINES3.owed}`, 320);
    } },
    { id: 'campFire', at: [CAMP.fire[0], CAMP.fire[1] - 1.6], r: 1.8, prompt: PROMPTS3.campFire, when: () => !G.campFire && !nightNow() && hf.alive, use() {
      G.campFire = true;
      campFire?.setLit?.(true);
      toast(LINES3.campFire);
    } },
  ];
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const d = distTo(it.at);
      if (d > it.r || d >= bd) continue;
      const w = posW(it.at);
      if (Math.abs(groundY(w.X, w.Z, hero.actor.y) - hero.actor.y) > 1.6) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  function showPrompt(it) {
    if (it === R.prompt) return;
    if (it) text.show('hint', it.prompt);
    else if (R.prompt && text.slots?.hint?.text === R.prompt.prompt) text.hide('hint');
    R.prompt = it;
  }

  // --- the objective (after K2: M07; before it Bywater's) -------------------------------------------------------------
  function objective() {
    if (W.stage !== 'done' || !rl(state).gates?.k2?.crossed) return null;
    if (!G.reached) return null;
    if (!G.hid && !riderGone()) return G.heard ? OBJECTIVES3.hide : OBJECTIVES3.enter;
    return OBJECTIVES3.east;
  }
  if (prologue) {
    const prev = prologue.objectiveHook;
    prologue.objectiveHook = () => objective() || (prev ? prev() : null);
  }

  // --- the scene (the hoofbeats, the hiding) ---------------------------------------------------------------------------
  function stepScene(frame) {
    if (!rider || !rider.fighter.alive) return;
    const d = Math.hypot(rider.actor.x - hero.actor.x, rider.actor.z - hero.actor.z);
    R.riderNear = d;
    const rd = rider.brain?.rd;
    if (!G.heard && G.reached && d < 45 * (ctx.weather?.hearMul ?? 1)) { // (W-42: the rain muffles the hoofbeats × 0.8)
      G.heard = true;
      toast(`${LINES3.hoof}\n${LINES3.hoofHint}`, 360);
      save();
    }
    const crouched = !!hero.crouch?.on;
    const hidden = crouched && (!!hf.hidden || inHollow(hero.actor.x, hero.actor.z, hero.actor.y));
    const hunting = rd && (rd.mode === 'hunt' || rd.mode === 'charge');
    if (rd && rd.found > stats.found) stats.found = rd.found;
    // a pass: the Rider came within 9 m of the hidden hero and rode on without finding him
    if (hidden && d < 9 && !hunting) R.passHidden = Math.max(R.passHidden, 1);
    if (R.passHidden === 1 && d > 14 && hidden && !hunting) {
      R.passHidden = 0;
      stats.hidPasses++;
      if (!G.hid) {
        G.hid = true;
        toast(LINES3.hidden, 300);
        ctx.bus.emit('shire:hid', { frame });
        save();
      }
    }
    if (!hidden) R.passHidden = 0;
    if (frame % 60 === 0) keepRiderLife();
  }

  // --- the start ------------------------------------------------------------------------------------------------------
  if (Q.get('time') === 'rain' && !o.timeStory) setRain(true, 0);
  if (Q.get('mo6') !== '0') await spawnMO6();
  await spawnRider();

  const api = {
    G,
    R,
    stats,
    graph,
    inters,
    live,
    camp,
    campFire,
    ignitables,
    bossSlot,
    gate,
    rope,
    get rider() {
      return rider;
    },
    get gateClosed() {
      return !!gateCol;
    },
    camera: CAMERA_M07,
    objective,
    onKill,
    nearest,
    spawnMO6,
    spawnRider,
    inHollow,
    setRain,
    /** QA only (`?qa=1`): the camp's crew die where they stand. */
    qaKill() {
      if (!ctx.qa) return 0;
      let n = 0;
      for (const [, e] of live) {
        if (!e?.fighter.alive) continue;
        e.fighter.hp = 0;
        import('../../combat/actions.js').then((A) => A.startDeath(e.fighter, R.frame));
        n++;
      }
      return n;
    },
    debug: () => ({
      reached: G.reached, heard: G.heard, hid: G.hid, mt3: G.mt3, rm3: G.rm3, cart: G.cart, campDone: G.camp, forkOwed: G.forkOwed, axeOwed: G.axeOwed,
      rider: rider ? { alive: rider.fighter.alive, mode: rider.brain?.rd?.mode || null, found: rider.brain?.rd?.found || 0, hidden: !!rider.brain?.rd?.hidden, mounted: !!rider.brain?.mounted?.m?.active, parked: !!rider.parked, x: +rider.actor.x.toFixed(1), y: +(-rider.actor.z).toFixed(1), life: rider.brain?.rd?.resolve } : null,
      riderState: G.rider, riderLife: state.world.shireRiderLife ?? null,
      raining: R.raining, mode: R.mode, gateClosed: !!gateCol, prompt: R.prompt?.id || null,
      live: [...live.entries()].map(([id, e]) => ({ id, alive: e.fighter.alive, sleep: e.brain?.sleep?.state || null })),
      dead: [...R.dead], objective: objective(), stats: { ...stats },
    }),
    /** After a respawn (rest / faint): the camp back (by the time of day); the Rider back after a withdrawal. */
    async onReset(reason) {
      if (reason === 'caught') return;
      stats.respawns++;
      if (reason === 'rest' && G.rider === 'driven' && !state.world.shireRiderDefeated) G.rider = null;
      despawnRider();
      await spawnRider();
      bossSlot.enc?.remember?.(); // (W-41e: the 50 % memory of a fight left by a rest / a faint)
      if (Q.get('mo6') !== '0') await spawnMO6();
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      const [x, y] = heroMap();
      const inside = inZone(x, y) && W.stage === 'done';
      if (inside && !G.reached) {
        G.reached = true;
        toast(LINES3.enter, 280);
        save();
      }
      if (o.timeStory) {
        // W-42: the shower is the story's (time-story.js); the module only mirrors it
        const rn = o.timeStory.raining;
        if (rn !== R.raining) stats[rn ? 'rainOn' : 'rainOff']++;
        R.raining = rn;
      } else setRain(inside || Q.get('time') === 'rain', ctx.qa ? 1 : 20);
      if (inside && !G.exit && distTo(P3.exitEast) < 10) {
        G.exit = true;
        toast(LINES3.exit, 260);
      }
      stepScene(frame);
      bossSlot.enc?.step?.(frame);
      if (frame % 10 === 0 && R.mode === 'night') wakeCamp(frame);
      if (rider && !actors.enemies.includes(rider)) rider = null;
      // the camp's day / night config follows the time when the hero is far from it
      if (frame - R.lastMode > 90) {
        R.lastMode = frame;
        const want = nightNow() ? 'night' : 'day';
        if (want !== R.mode && distTo(CAMP.c) > 90 && Q.get('mo6') !== '0') spawnMO6();
      }
      const it = consumed || !hf.alive ? null : nearest();
      showPrompt(it);
      if (it && !it.info && intent?.cmd.interact) {
        stats.used++;
        it.use();
        save();
        showPrompt(null);
        return true;
      }
      return false;
    },
    dispose() {
      offMini();
      bossSlot.enc?.dispose?.();
      offRetreat();
      offDriven();
      offDefeated();
      unCover?.();
      campFire?.remove?.();
      gate?.removeFromParent();
      rope.removeFromParent();
      if (gateCol) phys.statics.remove(gateCol);
      for (const b of gapBars) phys.statics.remove(b);
    },
  };
  void hud;
  return api;
}
