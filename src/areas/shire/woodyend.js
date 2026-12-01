// W-40d: the Shire's fourth part — M08 Woody End, Gildor's hill and clearing (TM-3), the elves, the Elbereth scene
// (ME-R3), MO3 the depths with the white pack (W-41e Ú-12b), RM-4 the oak felled over the Stock-brook, MT-4 the fox's
// earth, the fox (TERV-2 2.2 row 6, 3.3 M08 / MO3, 3.4 RM-4, 3.5 Alkony → Éj II, 3.6 ME-R3 / ME-W3, 3.7 TM-3 / MT-4, 3.8,
// 4.2 the M08 row). The data: woodyend-data.js (the layout / props generator tools/shire/gen-woodyend.mjs reads the
// same). It runs after the Green Hill module on the same area page and owns:
//   - the scene (≤ 60 s, skippable with {interact}): on the edge path the Rider (ME-R3, on foot, scripted — W-25 brain
//     passive, the walk written into its wish) comes out of the sunken lane behind the hero and closes in; the elves'
//     song rises, their pale lights come down the hill, he halts, hisses, turns back into the lane and is gone; the
//     elves meet the hero on the path (Gildor's first words), then lead him up. At the fire Gildor speaks once ("a víz
//     megtöri a nyomot" [értelmezés]); the Elbereth cry opens (TERV-2 1.5: its power from the elves' song [értelmezés]),
//     the elven draught, the TM-3 fire is lit (rest, travel; the camp upgrades). The story's time: the forest edge →
//     Alkony, the clearing → Éj II, the compulsory "Várakozás reggelig" at TM-3 → Reggel 2 (time-story.js, W-42);
//   - the elves: three static figures moved as whole meshes (walk = slide + bob) [értelmezés: until animated NPCs —
//     W-60], two carry a pale lantern (#dfe8ff, a local light each); there for one night only (dusk / Éj II) — in the
//     morning the fire is embers;
//   - the safe clearing (TERV-2 3.7 "ellenfél nem lép a tisztásra"): every enemy that steps inside its ring is put back
//     on the rim;
//   - RM-4: the oak on the gully's south bank — two heavy blows from the hill's side and it falls across: a log bridge
//     (its own collider) to the Stock road; from the north bank it only shows a line;
//   - MT-4 at the fox's earth (the Buckland cloak, 2 tow); the fox (sits at its spots, bolts to the den when the hero
//     comes near — the way to MT-4; at night it watches the elves' fire [FR I/3]);
//   - MO3 at night: the white pack (P-W3 + Ú-12b, W-41e bindMini: the 50 % memory, defeated for good, saved at once);
//   - the brook's water (stepped W-35 ribbons from the generator), ctx.waterAt extended with it.
// SAVE (additive, no version bump): state.world.shire.woodyend = newWoodyEnd() (woodyend-data.js); TM-3 in
// world.litFires; the invocation through progression/invocations.js (grantSource + level I), world.flags.gildorMet (the
// talent gate TU-1), the stealth master (Gildor, W-34h); items.elvenDrink (a counter until W-59's item exists).
import * as THREE from 'three';
import { applyWant } from '../../actors/ai/brain.js';
import { bindMini, miniGone } from '../../actors/minis/encounter.js';
import { loadEnemyType } from '../../actors/spawn.js';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { chargeMax, grantSource, invOf } from '../../progression/invocations.js';
import * as S from '../../progression/state.js';
import { grantStealthMaster } from '../../progression/stealth.js';
import { GILDOR_INVOCATIONS } from '../../data/invocations.js';
import { storyIdx } from './time-story.js';
import {
  BROOK, CAMERA_GLADE, ELF_LIGHT, ELVES, FOREST as FOREST_RECT, FOX, GLADE, inForest, inGlade, inZone, LINES4, MO3, MT4, newWoodyEnd, OBJECTIVES4, P4, PATHS, polyline,
  PROMPTS4, RM4, SCENE, TM3, VILLAGE,
} from './woodyend-data.js';

const D2R = Math.PI / 180;
const WATER_URL = 'assets/world/shire/woodyend-water.json';

export async function createWoodyEnd(ctx, o) {
  const { scene, kit, actors, hero, campaign, text, hud, atmos, groundY, mapGround, toWorld, yawOfHeading, prologue, phys } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.woodyend && typeof W.woodyend === 'object' ? W.woodyend : (W.woodyend = newWoodyEnd());
  for (const [k, v] of Object.entries(newWoodyEnd())) if (!(k in G)) G[k] = v;
  if (!G.talked || typeof G.talked !== 'object') G.talked = {};
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const posW = (p) => toWorld(p[0], p[1]);
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const ts = o.timeStory || null;
  const story = () => ts?.story || 'day';
  const nightNow = () => (ts ? ts.isNight() : (atmos.time.weights?.night ?? 0) >= 0.5);
  const R = { frame: 0, prompt: null, sc: null, wordsAt: -1, packMode: null, lastPack: 0, dead: new Set(), elvesShown: null, oakFall: -1, oakHitKey: null, hint: null, fox: null };
  const stats = { used: 0, scenes: 0, skips: 0, pushed: 0, oakHits: 0, oakLight: 0, foxRuns: 0, packSpawns: 0, rests: 0, words: 0 };
  const lit = () => state.world.litFires.includes(TM3.id);

  // --- a kit piece as its own mesh (the kit-static program: no new shader) -----------------------------------------
  function pieceMesh(id, name, { shadow = false } = {}) {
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
      m.castShadow = shadow;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    return null;
  }

  // --- the brook: its water (stepped flat ribbons) and the waterAt of the torches / hounds ---------------------------
  const brookPl = polyline(BROOK.points);
  const waterBodies = [];
  try {
    const wj = await ctx.assets.json(WATER_URL);
    for (const b of wj.bodies || []) waterBodies.push(atmos.water.add({ name: b.name, path: b.path.map(([x, y]) => [x, -y]), width: b.width, level: b.level, flow: b.flow, palette: 'shire' }));
  } catch (err) {
    console.warn('shire: the Stock-brook water was not loaded', err);
  }
  const onLog = (x, y) => G.oak && polyline([RM4.foot, RM4.far]).nearest(x, y).d <= RM4.deckHalf + 0.4;
  const prevWaterAt = ctx.waterAt;
  ctx.waterAt = (X, Z) => {
    const x = X;
    const y = -Z;
    if (brookPl.nearest(x, y).d <= BROOK.waterWidth / 2 && !onLog(x, y)) return true;
    return prevWaterAt ? prevWaterAt(X, Z) : false;
  };

  // --- the forest floor: no W-14 grass blades under the canopy (leaf litter, fern and hazel instead) — the clearing's
  // turf and the edge keep theirs. Measured (UHD 630, the deep woods at night): the blades cost the last 1–3 fps there.
  if (o.grass?.exclude && Q.get('forestgrass') !== '1') {
    const F = FOREST_RECT;
    for (let y = F.y0; y <= F.y1; y += 1.5) {
      for (let x = 800; x <= F.x1; x += 1.5) {
        if (inGlade(x, y, GLADE.r + 2) || Math.hypot(x - VILLAGE.c[0], y - VILLAGE.c[1]) < VILLAGE.r + 4) continue;
        o.grass.exclude(x, -y, 1.1, { value: 0, soft: 0.4 });
      }
    }
  }

  // --- TM-3: Gildor's camp fire (lit while the elves are there; embers by day — TERV-2 3.4 "nappal parázs") -----------
  const fireW = posW(TM3.fire);
  const fireY = mapGround(TM3.fire[0], TM3.fire[1]);
  // (the fire pool is small — fx/fire.js: 12 at most: one fire here; by day the fire ring's own ember glow is the "parázs")
  const addFire = (spec) => {
    try {
      return atmos.fires?.add?.(spec) || null;
    } catch (err) {
      console.warn('shire: a Woody End fire / light was not added', err.message);
      return null;
    }
  };
  const campFire = addFire({ position: [fireW.X, fireY + 0.15, fireW.Z], kind: 'campfire' });
  const embers = null;

  // --- the elves ----------------------------------------------------------------------------------------------------
  const elves = ELVES.map((d) => {
    // (a figure walks its `path` at `speed`; `face`: a point it turns to while it stands)
    const mesh = pieceMesh(d.kit, `shire-elf-${d.id}`, { shadow: true });
    // (one local light for the company — the first lantern bearer's; the other lantern glows by its glass)
    const light = d.lantern && d.id === 'elfA' ? addFire({ position: [0, 0, 0], kind: 'lantern', color: ELF_LIGHT.color, intensity: ELF_LIGHT.intensity, radius: ELF_LIGHT.radius }) : null;
    return { d, mesh, light, at: [...d.home], yaw: d.yaw, path: null, speed: SCENE.elfSpeed, phase: Math.random() * 6, face: null };
  });
  // the hill path (foot → the clearing's rim) and its arcs
  const upPl = polyline(PATHS.up);
  const upCum = upPl.cum;
  /** Up: from the meet spot by the foot along the whole path to the rim, then home. */
  function walkUp(e) {
    e.path = [[...e.at], ...PATHS.up.map((p) => [...p]), [...e.d.home]];
    e.speed = SCENE.elfUp;
  }
  /** The scene: the elf's lights appear `elvesFrom` m up the path (a little apart) and come down to the meet spot. */
  function comeDown(e, i) {
    const s0 = SCENE.elvesFrom + i * 2.2;
    const [x, y] = upPl.at(s0);
    e.at = [x, y];
    const below = PATHS.up.filter((_, k) => upCum[k] < s0).reverse();
    e.path = [[x, y], ...below.map((p) => [...p]), [...e.d.meet]];
    e.speed = SCENE.elfSpeed;
  }
  /** The elves are on the hill this one night: the dusk and Éj II of the story, until the TM-3 wait. */
  const elvesHere = () => (story() === 'dusk' || story() === 'night2') && G.scene !== 'gone';
  function placeElf(e, dt) {
    if (e.path && e.path.length > 1) {
      const [tx, ty] = e.path[1];
      const dx = tx - e.at[0];
      const dy = ty - e.at[1];
      const d = Math.hypot(dx, dy);
      const step = e.speed * dt;
      if (d <= step) {
        e.at = [tx, ty];
        e.path.shift();
        if (e.path.length <= 1) e.path = null;
      } else {
        e.at = [e.at[0] + (dx / d) * step, e.at[1] + (dy / d) * step];
        e.yaw = (Math.atan2(dx, dy) * 180) / Math.PI;
      }
      e.phase += dt * 7.5;
    } else if (e.face) {
      e.yaw = (Math.atan2(e.face[0] - e.at[0], e.face[1] - e.at[1]) * 180) / Math.PI;
    }
    const w = posW(e.at);
    const moving = !!e.path;
    const y = mapGround(e.at[0], e.at[1]) + (moving ? Math.abs(Math.sin(e.phase)) * 0.05 : 0);
    if (e.mesh) {
      e.mesh.position.set(w.X, y - 0.02, w.Z);
      e.mesh.rotation.set(0, yawOfHeading(e.yaw), moving ? Math.sin(e.phase) * 0.035 : 0, 'YXZ');
      e.mesh.updateMatrixWorld();
    }
    if (e.light) {
      // the lantern in the left hand (piece space: x −0.27, y 1.0, z 0.38)
      const a = yawOfHeading(e.yaw);
      const lx = -0.27;
      const lz = 0.38;
      const X = w.X + Math.cos(a) * lx + Math.sin(a) * lz;
      const Z = w.Z - Math.sin(a) * lx + Math.cos(a) * lz;
      e.light.setPosition(X, y + ELF_LIGHT.handY, Z);
    }
  }
  function showElves(on) {
    if (R.elvesShown === on) return;
    R.elvesShown = on;
    for (const e of elves) {
      if (e.mesh) e.mesh.visible = on;
      e.light?.setLit?.(on);
    }
  }
  function elvesHome() {
    for (const e of elves) {
      e.at = [...e.d.home];
      e.yaw = e.d.yaw;
      e.path = null;
      e.face = null;
    }
  }
  function fireLook() {
    const burning = elvesHere() && (nightNow() || story() === 'dusk');
    campFire?.setLit?.(burning);
  }

  // --- ME-R3: the Rider on foot at the forest edge (spawned at load while the scene is ahead: his programs warm) -------
  let rider = null;
  const sceneAhead = () => !G.scene && Q.get('rider') !== '0';
  async function spawnRider() {
    if (rider || !sceneAhead()) return null;
    // (waiting far off any path — the walled south-east corner of the woods: his fear reaches 15 m)
    const pk = posW(SCENE.riderPark);
    try {
      rider = await actors.spawnEnemy('rider', {
        x: pk.X, z: pk.Z, yaw: yawOfHeading(90), ownHorse: false, ownCloak: true,
        route: [[pk.X, pk.Z], [pk.X + 2, pk.Z]],
        allowed: () => true,
        night: () => true,
      });
      rider.shireId = 'ME-R3';
      rider.shireGate = 'k4';
      if (rider.brain) rider.brain.passive = true;
      rider.root.visible = false;
      rider.lockable = false;
      // the script's walk: written into the wish after the (passive) brain step, then applied like the brain's own
      const ai0 = rider.stepAI;
      rider.stepAI = (frame) => {
        ai0(frame);
        const want = R.riderWant;
        if (!want || !rider?.fighter?.alive || rider.parked) return;
        const dx = want.x - rider.actor.x;
        const dz = want.z - rider.actor.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.25 && want.v > 0) {
          const k = Math.min(1, d / 0.8);
          rider.want.vx = (dx / d) * want.v * k;
          rider.want.vz = (dz / d) * want.v * k;
        }
        if (want.face) {
          rider.want.yaw = Math.atan2(want.face.x - rider.actor.x, want.face.z - rider.actor.z);
          rider.want.turn = true;
        } else if (d > 0.25) {
          rider.want.yaw = Math.atan2(dx, dz);
          rider.want.turn = true;
        }
        applyWant(rider);
      };
    } catch (err) {
      console.warn('shire: ME-R3 (the Rider at the forest edge) was not spawned', err);
      rider = null;
    }
    return rider;
  }
  function despawnRider() {
    R.riderWant = null;
    if (rider && actors.enemies.includes(rider)) actors.despawn(rider);
    rider = null;
  }
  const riderCue = (c) => {
    if (!rider) return;
    ctx.bus.emit('rider:cue', { id: rider.fighter?.id, cue: c, frame: R.frame, x: rider.actor.x, y: rider.actor.y, z: rider.actor.z, value: 1 });
  };

  // --- the scene ----------------------------------------------------------------------------------------------------------
  function startScene(frame) {
    G.scene = 'rider';
    stats.scenes++;
    R.sc = { t0: frame, done: new Set() };
    // the story's dusk (the hero may have come by Erdőlak, not through M07)
    if (ts && storyIdx(story()) < storyIdx('dusk')) ts.setStory('dusk', ctx.qa ? 1 : 12);
    if (rider) {
      const w = posW(SCENE.riderFrom);
      rider.parked = null;
      rider.teleport(w.X, w.Z, yawOfHeading(90));
      rider.parked = null;
      rider.root.visible = true;
      R.riderWant = { x: w.X, z: w.Z, v: 0, face: null };
    }
    ctx.bus.emit('shire:scene', { id: 'ME-R3', phase: 'start', frame });
    save();
  }
  function endScene(frame, skipped) {
    if (!R.sc && G.scene !== 'rider') return;
    R.sc = null;
    despawnRider();
    G.scene = 'met';
    G.skipped = G.skipped || !!skipped;
    if (skipped) {
      stats.skips++;
      toast(LINES4.skipped, 300);
    }
    // the elves go back up to their fire; the hero follows
    for (const e of elves) {
      if (skipped) e.at = [...e.d.meet];
      e.face = null;
      walkUp(e);
    }
    showPrompt(null);
    if (text.slots?.hint?.text === PROMPTS4.skip) text.hide('hint');
    ctx.bus.emit('shire:scene', { id: 'ME-R3', phase: skipped ? 'skipped' : 'end', frame });
    save();
  }
  function stepScene(frame, intent) {
    const sc = R.sc;
    if (!sc) return false;
    const t = frame - sc.t0;
    const once = (k, fn) => {
      if (t >= SCENE[k] && !sc.done.has(k)) {
        sc.done.add(k);
        fn();
      }
    };
    // the skip ({interact}: a press, as the intro cards)
    if (!sc.hint) {
      sc.hint = true;
      text.show('hint', PROMPTS4.skip);
    }
    if (intent?.cmd.interact && t > 20) {
      endScene(frame, true);
      return true;
    }
    const hx = hero.actor.x;
    const hz = hero.actor.z;
    if (rider && R.riderWant) {
      const W0 = R.riderWant;
      if (t < SCENE.halt) {
        // he closes in on the hero, stops riderStop short
        const dx = hx - rider.actor.x;
        const dz = hz - rider.actor.z;
        const d = Math.hypot(dx, dz);
        const k = Math.max(0, d - SCENE.riderStop) / (d || 1);
        W0.x = rider.actor.x + dx * k;
        W0.z = rider.actor.z + dz * k;
        W0.v = t < SCENE.sniff ? 0.6 : SCENE.riderSpeed;
        W0.face = d <= SCENE.riderStop + 0.5 ? { x: hx, z: hz } : null;
      } else if (t < SCENE.turn) {
        W0.v = 0;
        W0.x = rider.actor.x;
        W0.z = rider.actor.z;
        const g = posW(ELVES[0].meet);
        W0.face = { x: g.X, z: g.Z };
      } else {
        const b = posW(SCENE.riderBack);
        W0.x = b.X;
        W0.z = b.Z;
        W0.v = SCENE.riderSpeed * 1.3;
        W0.face = null;
      }
    }
    once('sniff', () => {
      riderCue('sniff');
      toast(LINES4.sniff, 240);
    });
    once('cold', () => toast(LINES4.cold, 220));
    once('song', () => {
      toast(LINES4.song, 260);
      ctx.bus.emit('shire:elfSong', { on: true, frame });
    });
    once('lights', () => {
      toast(LINES4.lights, 240);
      elves.forEach((e, i) => comeDown(e, i));
    });
    once('halt', () => {
      riderCue('found');
      toast(LINES4.halt, 220);
    });
    once('turn', () => {
      riderCue('flee');
      toast(LINES4.turn, 220);
    });
    once('gone', () => {
      despawnRider();
      toast(LINES4.gone, 200);
    });
    once('meet', () => {
      for (const e of elves) e.face = heroMap();
      text.story(LINES4.meetTitle, LINES4.meet, { frames: 600 });
    });
    once('end', () => endScene(frame, false));
    return true;
  }

  /** Gildor's words at the fire: the invocation, the draught, TM-3 lit. */
  function words(frame) {
    G.scene = 'words';
    stats.words++;
    R.wordsAt = frame;
    text.story(LINES4.wordsTitle, LINES4.words, { frames: 540 });
    // the elves' gifts (TERV-2 1.5 / 3.8): the Elbereth cry opens (level I — the elves' song gives it its power
    // [értelmezés]); Gildor is the source of Gilthoniel's song too (W-34g) and the stealth arts' / herb lore's master
    for (const id of GILDOR_INVOCATIONS) grantSource(state, id);
    const b = invOf(state);
    if (b && !(b.known.invElbereth >= 1)) {
      b.known.invElbereth = 1;
      b.charges.invElbereth = chargeMax(state, 'invElbereth', 1);
      if (!b.slots.includes('invElbereth')) {
        const k = b.slots.indexOf(null);
        if (k >= 0) b.slots[k] = 'invElbereth';
      }
    }
    G.elbereth = true;
    grantStealthMaster(state);
    state.world.flags = state.world.flags || {};
    state.world.flags.gildorMet = true; // (the talent gate "Gildor tüze (TM-3)", src/data/talents.js)
    if (!G.drink) {
      G.drink = true;
      state.items.elvenDrink = (state.items.elvenDrink ?? 0) + 1; // (the item's effect is W-59's — a counter until then)
    }
    campaign.bindInv?.(true);
    if (!lit()) {
      state.world.litFires.push(TM3.id);
      ctx.bus.emit('progression:lantern', { fire: TM3.id, lit: true });
    }
    state.world.lastFire = TM3.id;
    ctx.bus.emit('shire:gildor', { frame, elbereth: true });
    setTimeout(() => {
      toast(`${LINES4.elbereth}\n${LINES4.drink}`, 420);
      hud?.banner?.(LINES4.litTitle, true, 'big');
    }, ctx.qa ? 30 : 5200);
    setTimeout(() => toast(LINES4.lit, 300), ctx.qa ? 60 : 12000);
    save();
  }

  // --- the safe clearing ------------------------------------------------------------------------------------------------
  function guardGlade() {
    const c = posW(GLADE.c);
    for (const e of actors.enemies) {
      if (!e.fighter?.alive || e === rider || e.parked) continue;
      const dx = e.actor.x - c.X;
      const dz = e.actor.z - c.Z;
      const d = Math.hypot(dx, dz);
      if (d >= GLADE.safeR || d < 1e-3) continue;
      const k = (GLADE.safeR + 0.2) / d;
      e.teleport(c.X + dx * k, c.Z + dz * k, e.actor.yaw);
      stats.pushed++;
    }
  }

  // --- RM-4: the oak over the gully ------------------------------------------------------------------------------------
  const oakW = posW(RM4.foot);
  const oakY = mapGround(RM4.foot[0], RM4.foot[1]);
  const farY = mapGround(RM4.far[0], RM4.far[1]);
  const oakYaw = yawOfHeading(RM4.heading);
  const oak = pieceMesh('oak_fellable', 'shire-rm4-oak', { shadow: true });
  const fallLen = Math.hypot(RM4.far[0] - RM4.foot[0], RM4.far[1] - RM4.foot[1]);
  // the felled angle: the trunk (its top at r 0.45 above its axis) rests on the far bank
  const fallAngle = Math.PI / 2 - Math.atan2(farY + 0.1 - (oakY + 0.45), fallLen);
  let oakCol = null;
  function placeOak(tilt) {
    if (!oak) return;
    oak.rotation.order = 'YXZ';
    oak.rotation.set(tilt, oakYaw, 0);
    oak.position.set(oakW.X, oakY - 0.1, oakW.Z);
    oak.updateMatrixWorld();
  }
  /** The collider: standing — the trunk; felled — the log (its top a walkable deck from the foot to the far bank). */
  function oakCollider(felled) {
    if (oakCol) phys.statics.remove(oakCol);
    const tris = [];
    if (!felled) {
      const tr = boxTris(-0.45, 0, -0.45, 0.45, 6, 0.45);
      for (let i = 0; i < tr.length; i += 3) tris.push(oakW.X + tr[i], oakY + tr[i + 1], oakW.Z + tr[i + 2]);
    } else {
      // local: x across, y up, z along the log (from the foot to the far bank); its top surface = the walk
      const a = oakYaw;
      const ux = [Math.cos(a), 0, -Math.sin(a)];
      const fz = [Math.sin(a), 0, Math.cos(a)];
      const L = fallLen + 1.2;
      const rise = (farY + 0.55 - (oakY + 0.55)) / fallLen;
      const tr = boxTris(-RM4.deckHalf, -0.7, -0.4, RM4.deckHalf, 0, L);
      for (let i = 0; i < tr.length; i += 3) {
        const lx = tr[i];
        const ly = tr[i + 1];
        const lz = tr[i + 2];
        tris.push(oakW.X + ux[0] * lx + fz[0] * lz, oakY + 0.6 + ly + rise * lz, oakW.Z + ux[2] * lx + fz[2] * lz);
      }
    }
    oakCol = phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: felled ? 'shire-rm4-log' : 'shire-rm4-oak' });
  }
  placeOak(G.oak ? fallAngle : G.oakHits > 0 ? 0.07 : 0);
  oakCollider(!!G.oak);
  /** The hero on the hill's side of the gully, near the trunk. */
  const oakSide = () => {
    const [x, y] = heroMap();
    return brookPl.nearest(x, y).side < 0 && Math.hypot(x - RM4.foot[0], y - RM4.foot[1]) <= RM4.hitR + 0.6;
  };
  const oakFarSide = () => {
    const [x, y] = heroMap();
    return brookPl.nearest(x, y).side > 0 && Math.hypot(x - RM4.far[0], y - RM4.far[1]) <= 6;
  };
  function stepOak(frame) {
    if (R.oakFall >= 0) {
      const k = Math.min(1, (frame - R.oakFall) / 100);
      placeOak(0.07 + (fallAngle - 0.07) * k * k);
      if (k >= 1) {
        R.oakFall = -1;
        oakCollider(true);
        toast(LINES4.oakFell, 320);
        ctx.bus.emit('shire:shortcut', { id: 'RM-4' });
      }
      return;
    }
    if (G.oak) return;
    // a blow: the hero's attack in its active frames, near the trunk on the hill side, facing it
    // (one blow per active window: the window's first frame counts, the rest of it is the same blow)
    const a = hf.act;
    const live = !!a && a.kind === 'attack' && !a.charging && a.t >= a.S && a.t < a.activeEnd;
    if (!live) {
      R.oakHitKey = null;
      return;
    }
    if (R.oakHitKey || !oakSide()) return;
    const key = 'blow';
    const fx = Math.sin(hero.actor.yaw);
    const fz = Math.cos(hero.actor.yaw);
    const dx = oakW.X - hero.actor.x;
    const dz = oakW.Z - hero.actor.z;
    const d = Math.hypot(dx, dz) || 1;
    if ((dx * fx + dz * fz) / d < 0.35) return;
    R.oakHitKey = key;
    const heavy = a.name === 'heavy' || a.name === 'charged' || /heavy|charged|jump/.test(a.name || '');
    if (!heavy) {
      stats.oakLight++;
      toast(LINES4.oakLight, 160);
      return;
    }
    stats.oakHits++;
    G.oakHits = (G.oakHits | 0) + 1;
    ctx.bus.emit('shire:oakHit', { n: G.oakHits, frame });
    if (G.oakHits >= RM4.hits) {
      G.oak = true;
      R.oakFall = frame;
      if (oakCol) phys.statics.remove(oakCol);
      oakCol = null;
    } else {
      placeOak(0.07);
      toast(LINES4.oakHit, 200);
    }
    save();
  }

  // --- the fox --------------------------------------------------------------------------------------------------------
  const foxMesh = pieceMesh('fox', 'shire-fox', { shadow: false });
  const FX = { mode: 'sit', spot: G.fox % FOX.spots.length, at: [...FOX.spots[G.fox % FOX.spots.length]], path: null, yaw: FOX.spots[G.fox % FOX.spots.length][2], phase: 0, hidden: false };
  R.fox = FX;
  function foxRoute(from) {
    const den = FOX.den;
    const dFrom = Math.hypot(from[0] - den[0], from[1] - den[1]);
    const via = FOX.route.filter((p) => Math.hypot(p[0] - den[0], p[1] - den[1]) < dFrom - 4);
    return [[from[0], from[1]], ...via.map((p) => [...p]), [den[0], den[1]]];
  }
  function foxBolt(night = false) {
    if (FX.mode === 'run') return;
    FX.mode = 'run';
    FX.path = foxRoute(FX.at);
    stats.foxRuns++;
    if (night) {
      G.foxNight = true;
      toast(LINES4.foxNight, 300);
    } else toast(LINES4.fox, 260);
    save();
  }
  function stepFox(dt) {
    if (!foxMesh) return;
    const nightSpot = elvesHere() && G.scene === 'words' && nightNow() && !G.foxNight;
    if (FX.mode === 'run' && FX.path) {
      const [tx, ty] = FX.path[1];
      const dx = tx - FX.at[0];
      const dy = ty - FX.at[1];
      const d = Math.hypot(dx, dy);
      const step = FOX.speed * dt;
      FX.phase += dt * 16;
      if (d <= step) {
        FX.at = [tx, ty];
        FX.path.shift();
        if (FX.path.length <= 1) {
          // into the den: gone until the hero is far, then at the next spot
          FX.mode = 'den';
          FX.path = null;
          G.fox = (G.fox | 0) + 1;
          FX.spot = G.fox % FOX.spots.length;
          save();
        }
      } else {
        FX.at = [FX.at[0] + (dx / d) * step, FX.at[1] + (dy / d) * step];
        FX.yaw = (Math.atan2(dx, dy) * 180) / Math.PI;
      }
    } else if (FX.mode === 'den') {
      const s = nightSpot ? FOX.night : FOX.spots[FX.spot];
      if (distTo(s) > FOX.back && distTo(FOX.den) > FOX.back * 0.6) {
        FX.mode = 'sit';
        FX.at = [s[0], s[1]];
        FX.yaw = s[2];
      }
    } else if (FX.mode === 'sit') {
      if (nightSpot && distTo(FOX.night) > 6 && distTo(FX.at) > FOX.back) {
        FX.at = [FOX.night[0], FOX.night[1]];
        FX.yaw = FOX.night[2];
      }
      if (distTo(FX.at) < (nightSpot ? 4.5 : FOX.flee)) foxBolt(nightSpot);
      FX.phase += dt * 1.2;
    }
    const vis = FX.mode !== 'den';
    foxMesh.visible = vis;
    if (vis) {
      const w = posW(FX.at);
      const run = FX.mode === 'run';
      const y = mapGround(FX.at[0], FX.at[1]) + (run ? Math.abs(Math.sin(FX.phase)) * 0.12 : 0);
      foxMesh.position.set(w.X, y, w.Z);
      foxMesh.rotation.set(run ? Math.sin(FX.phase) * 0.08 : 0, yawOfHeading(FX.yaw), 0, 'YXZ');
      foxMesh.updateMatrixWorld();
    }
  }

  // --- MO3: the white pack at night (P-W3 + Ú-12b; owner: this module) -------------------------------------------------
  const pack = new Map();
  let leaderEnc = null;
  let leaderDef = null;
  try {
    leaderDef = (await loadEnemyType(ctx, 'wolf-white-leader')).def;
  } catch (err) {
    console.warn('shire: the white pack leader type was not loaded', err);
  }
  const packGone = () => G.pack || (leaderDef ? miniGone(state, leaderDef) : false);
  function despawnPack() {
    leaderEnc?.dispose?.();
    leaderEnc = null;
    for (const e of pack.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    pack.clear();
  }
  async function spawnPack() {
    despawnPack();
    if (packGone() || Q.get('mo3') === '0') return;
    stats.packSpawns++;
    for (const [id, type, x, y, hd] of MO3.pack) {
      if (R.dead.has(id)) continue;
      const w = posW([x, y]);
      try {
        const e = await actors.spawnEnemy(type, { x: w.X, z: w.Z, yaw: yawOfHeading(hd), band: 'mo3-white', pack: 'mo3-white', wind: ctx.wind ? ctx.wind() : { x: 1, z: 0 } });
        e.shireId = id;
        e.popGroup = 'MO3-n1';
        e.shireGate = 'k4p';
        pack.set(id, e);
        if (id === 'U-12b') leaderEnc = bindMini(ctx, e, { state, name: 'a fehér falkavezér', getHero: () => hf, banner: (t, g, k) => hud?.banner?.(t, g, k) });
      } catch (err) {
        console.warn(`shire: ${id} (${type}) was not spawned`, err);
      }
    }
  }
  const offMini = ctx.bus.on('mini:fight', (e) => {
    if (e.phase !== 'defeated' || !leaderDef?.mini || e.id !== leaderDef.mini.id) return;
    G.pack = true;
    setTimeout(() => toast(LINES4.packDone, 260), ctx.qa ? 20 : 2400);
    save();
  });
  function stepPack(frame) {
    if (frame - R.lastPack < 30) return;
    R.lastPack = frame;
    const near = distTo(MO3.c) < 115;
    const want = nightNow() && near && !packGone() && Q.get('mo3') !== '0';
    const engaged = [...pack.values()].some((e) => e.fighter?.alive && e.brain?.state && e.brain.state !== 'idle');
    if (want && !pack.size && R.packMode !== 'busy') {
      R.packMode = 'busy';
      spawnPack().finally(() => (R.packMode = 'up'));
    } else if (!want && pack.size && !engaged && (distTo(MO3.c) > 165 || !nightNow() || packGone())) {
      despawnPack();
      R.packMode = null;
    }
  }

  // --- the interactions -------------------------------------------------------------------------------------------------
  function talk(id, lines, title) {
    const n = G.talked[id] ?? 0;
    G.talked[id] = n + 1;
    text.story(title, lines[n % lines.length]);
  }
  const elfAt = (id) => elves.find((e) => e.d.id === id);
  const inters = [
    { id: 'gildor', at: () => elfAt('gildor').at, r: 2.2, prompt: PROMPTS4.gildor, when: () => elvesHere() && G.scene === 'words' && !elfAt('gildor').path, use: () => talk('gildor', LINES4.gildorAgain, LINES4.meetTitle) },
    { id: 'elfA', at: () => elfAt('elfA').at, r: 2.0, prompt: PROMPTS4.elf, when: () => elvesHere() && G.scene === 'words' && !elfAt('elfA').path, use: () => talk('elfA', LINES4.elfAgain, 'Tünde') },
    { id: 'elfB', at: () => elfAt('elfB').at, r: 2.0, prompt: PROMPTS4.elf, when: () => elvesHere() && G.scene === 'words' && !elfAt('elfB').path, use: () => talk('elfB', LINES4.elfAgain, 'Tünde') },
    { id: 'rest3', at: () => TM3.stand.at, r: 2.4, prompt: () => (elvesHere() ? PROMPTS4.fire : PROMPTS4.embers), when: () => lit() && hf.alive, use() {
      state.world.lastFire = TM3.id;
      stats.rests++;
      o.restAndReset('rest');
    } },
    { id: 'mt4', at: () => MT4.at, r: 1.7, prompt: PROMPTS4.mt4, when: () => !G.mt4, use() {
      G.mt4 = true;
      const has = state.owned.includes(MT4.cloak);
      if (!has) S.giveLoot(state, { id: MT4.cloak, n: 1 });
      S.giveLoot(state, { id: 'tow', n: MT4.tow });
      campaign.applyHero?.(false);
      toast(has ? LINES4.mt4Owned : LINES4.mt4, 320);
    } },
    { id: 'fox', at: () => FX.at, r: 8, prompt: PROMPTS4.fox, when: () => FX.mode === 'sit', use: () => foxBolt(elvesHere() && nightNow() && G.scene === 'words') },
  ];
  const atOf = (it) => (typeof it.at === 'function' ? it.at() : it.at);
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const p = atOf(it);
      const d = distTo(p);
      if (d > it.r || d >= bd) continue;
      const w = posW(p);
      if (Math.abs(groundY(w.X, w.Z, hero.actor.y) - hero.actor.y) > 1.8) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  const promptOf = (it) => (typeof it.prompt === 'function' ? it.prompt() : it.prompt);
  function showPrompt(it) {
    if (it === R.prompt) return;
    if (it) text.show('hint', promptOf(it));
    else if (R.prompt && text.slots?.hint?.text === promptOf(R.prompt)) text.hide('hint');
    R.prompt = it;
  }
  /** The oak's line (an info hint, no button). */
  function oakHint() {
    const want = !G.oak && R.oakFall < 0 ? (oakSide() ? PROMPTS4.oak : oakFarSide() ? PROMPTS4.oakFar : null) : null;
    if (want === R.hint) return;
    if (want) text.show('hint', want);
    else if (R.hint && text.slots?.hint?.text === R.hint) text.hide('hint');
    R.hint = want;
  }

  // --- the objective --------------------------------------------------------------------------------------------------
  function objective() {
    if (W.stage !== 'done') return null;
    const gh = W.greenhill || {};
    if (!G.reached && !gh.hid && !gh.exit) return null;
    if (G.scene === 'rider') return OBJECTIVES4.scene;
    if (G.scene === 'met') return elvesHere() ? OBJECTIVES4.follow : OBJECTIVES4.fire;
    if (G.scene === 'words' && story() === 'night2') return OBJECTIVES4.rest;
    if (G.scene === 'words' || storyIdx(story()) >= storyIdx('day2')) return OBJECTIVES4.north;
    return OBJECTIVES4.enter;
  }
  if (prologue) {
    const prev = prologue.objectiveHook;
    prologue.objectiveHook = () => objective() || (prev ? prev() : null);
  }

  // --- the start ------------------------------------------------------------------------------------------------------
  await spawnRider();
  fireLook();
  elvesHome();
  // a scene left in the middle (a reload): it resolves as skipped — the Rider gone, the elves at their fire
  if (G.scene === 'rider') {
    G.scene = 'met';
    G.skipped = true;
  }
  showElves(elvesHere());
  for (const e of elves) placeElf(e, 0);
  if (nightNow() && Q.get('mo3') !== '0' && distTo(MO3.c) < 115) await spawnPack();

  let lastT = performance.now();
  const api = {
    G,
    R,
    stats,
    elves,
    inters,
    pack,
    get rider() {
      return rider;
    },
    get leader() {
      return pack.get('U-12b') || null;
    },
    oak,
    fox: FX,
    campFire,
    embers,
    waterBodies,
    camera: CAMERA_GLADE,
    objective,
    nearest,
    spawnPack,
    startScene: (frame = R.frame) => startScene(frame),
    skipScene: (frame = R.frame) => endScene(frame, true),
    /** QA: the oak's state { hits, felled, falling, tilt }. */
    oakState: () => ({ hits: G.oakHits | 0, felled: !!G.oak, falling: R.oakFall >= 0, tilt: oak ? +oak.rotation.x.toFixed(3) : null, collider: !!oakCol }),
    debug: () => ({
      reached: G.reached, scene: G.scene, skipped: G.skipped, sceneT: R.sc ? R.frame - R.sc.t0 : null, elbereth: G.elbereth, drink: G.drink, lit: lit(),
      elvesHere: elvesHere(), elvesShown: R.elvesShown, elves: elves.map((e) => ({ id: e.d.id, at: e.at.map((v) => +v.toFixed(1)), walking: !!e.path })),
      rider: rider ? { visible: !!rider.root.visible, x: +rider.actor.x.toFixed(1), y: +(-rider.actor.z).toFixed(1), parked: !!rider.parked } : null,
      oak: api.oakState(), mt4: G.mt4, fox: { mode: FX.mode, at: FX.at.map((v) => +v.toFixed(1)), runs: G.fox, night: G.foxNight },
      pack: [...pack.entries()].map(([id, e]) => ({ id, alive: e.fighter.alive })), packGone: packGone(), dead: [...R.dead],
      story: story(), objective: objective(), prompt: R.prompt?.id || null, stats: { ...stats },
    }),
    /** The kill chain: the white pack's members stay dead until the next rest / faint. */
    onKill(e) {
      if (!e?.shireId || ![...pack.values()].includes(e)) return false;
      R.dead.add(e.shireId);
      save();
      return true;
    },
    /** After a rest / faint / the TM-3 wait: the elves' night (or the morning), the pack by the time of day. */
    async onReset(reason) {
      if (reason === 'caught') return;
      if (reason !== 'wait') leaderEnc?.remember?.(); // (W-41e: the 50 % memory of a fight left by a rest / a faint)
      R.dead.clear();
      despawnPack();
      R.packMode = null;
      if (!elvesHere()) elvesHome();
      fireLook();
      if (nightNow() && distTo(MO3.c) < 115) await spawnPack();
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const [x, y] = heroMap();
      const done = W.stage === 'done';
      if (done && !G.reached && inForest(x, y) && x >= FOREST_EDGE_X()) {
        G.reached = true;
        toast(LINES4.enter, 300);
        save();
      }
      if (done && !G.village && Math.hypot(x - VILLAGE.c[0], y - VILLAGE.c[1]) < VILLAGE.r) {
        G.village = true;
        toast(LINES4.villageEnter, 260);
      }
      if (done && !G.mo3 && distTo(MO3.c) < MO3.r + 4) {
        G.mo3 = true;
        toast(LINES4.mo3, 260);
        save();
      }
      // the story's dusk for a hero who came by Erdőlak (not through M07's rain)
      if (done && ts && inForest(x, y) && x >= 790 && y < 330 && storyIdx(story()) < storyIdx('dusk')) ts.setStory('dusk', ctx.qa ? 1 : 20);
      // the scene: its trigger on the edge path; a hero who reaches the clearing some other way meets the elves there
      const T = SCENE.trigger;
      // (not in the middle of a fight: the Green Hill's ambush at the lane's end may follow the hero in)
      const fighting = () => actors.enemies.some((e) => e !== rider && e.fighter?.alive && (e.brain?.state === 'combat' || e.brain?.state === 'alert') && Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) < 35);
      if (done && sceneAhead() && hf.alive && x >= T.minX && x <= T.maxX && y >= T.y0 && y <= T.y1 && !fighting()) startScene(frame);
      else if (done && !G.scene && inGlade(x, y, 26)) {
        G.scene = 'met';
        despawnRider();
        save();
      }
      let used = false;
      if (R.sc) used = stepScene(frame, consumed ? null : intent);
      // the words at the fire
      if (G.scene === 'met' && elvesHere() && distTo(TM3.fire) <= SCENE.wordsR) {
        // (a hero quicker than the elves: after 5 s at the fire the last of them are there too)
        R.atFire = R.atFire ?? frame;
        if (frame - R.atFire > 300) for (const e of elves) if (e.path) {
          e.at = [...e.d.home];
          e.path = null;
          e.yaw = e.d.yaw;
        }
        if (!elves.some((e) => e.path)) words(frame);
      } else R.atFire = null;
      // the morning after the TM-3 wait: the elves are gone
      if (G.scene === 'words' && !elvesHere() && !G.morning && storyIdx(story()) >= storyIdx('day2')) {
        G.morning = true;
        toast(`${LINES4.morning}\n${LINES4.morningAfter}`, 420);
        save();
      }
      const here = elvesHere();
      showElves(here);
      if (here) for (const e of elves) placeElf(e, dt);
      if (frame % 30 === 0) fireLook();
      if (frame % 2 === 0) guardGlade();
      stepOak(frame);
      stepFox(dt);
      stepPack(frame);
      leaderEnc?.step?.(frame);
      if (used) return true;
      const it = consumed || !hf.alive ? null : nearest();
      showPrompt(it);
      if (!it) oakHint();
      else if (R.hint) {
        R.hint = null;
      }
      if (it && intent?.cmd.interact) {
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
      despawnPack();
      despawnRider();
      campFire?.remove?.();
      embers?.remove?.();
      for (const e of elves) {
        e.mesh?.removeFromParent();
        e.light?.remove?.();
      }
      oak?.removeFromParent();
      foxMesh?.removeFromParent();
      if (oakCol) phys.statics.remove(oakCol);
      for (const b of waterBodies) b?.remove?.();
      ctx.waterAt = prevWaterAt;
    },
  };
  void P4;
  void inZone;
  void D2R;
  return api;
}

/** The forest edge of the story (TERV-2 3.5 Alkony: x ≥ 760). */
function FOREST_EDGE_X() {
  return 760;
}
