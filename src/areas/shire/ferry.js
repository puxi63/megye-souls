// W-40f: the Shire's end, M14 — the Brandywine (a Borbuggyan) at the Bucklebury Ferry, the crossing, the eastern stage
// with TM-5, the closing picture and the exit hook east.
//
//   river      one wide still ribbon (causeway-data.js RIVER; the bed is baked: tools/shire/gen-causeway.mjs); W-43a's
//              arena module leaves its own river and walls to this world (boss-ferry.js `o.world6`)
//   crossing   once the ferry's Rider has withdrawn (W-43a 'boss:ferry' 'gone' → world.shire.crossing.freed) or fell:
//              at the raft's end {interact} unties the mooring rope (90 f), then the hero POLES across — the interact
//              button HELD (pad Y / E) or the left stick pushed: the raft speeds up to 1 m/s, released it slows; 68 m in
//              ≈ 72 s with the pole held (TERV-2 3.3 "átkelés 90 s"); the hero rides the raft (control held; the area
//              moves him with it). Back west the same way from the eastern stage.
//   closing    half way over (the first crossing; not after the Rider's full defeat): the camera cuts back to the western
//              stage — a dark shape crouched there, sniffing at the water (FR I/5's picture: on the landing they had
//              left, a black shape stooping); a passive Rider figure, gone when the raft docks
//   TM-5       the eastern stage's lantern: {interact} lights it ("Kijutottál a Megyéből", the lore line "A víz megtörte a
//              nyomot"), then the rest; a travel point
//   exit hook  east of TM-5 the path to Buck Hill: `exitToRivendellRoad()` → W-52a's area (registry switchArea). OFF
//              until the road is ready (causeway-data.js EXIT.live; `&exit=1` for a test) — a toast says so
// The raft is moored on the side the hero is on (a load / a travel sets it behind the fade) [értelmezés].
// SAVE (additive, no version bump): state.world.shire.crossing = newCrossing() ({ v, freed, raft, crossings, best,
// scene, tm5 }); TM-5 in world.litFires.
import * as THREE from 'three';
import { switchArea } from '../registry.js';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { boxCollider, createInteractions, frameOf } from './marish-lib.js';
import { LEVEL, LANTERN } from './ferry-data.js';
import {
  BERTH, BERTH_WALLS, CROSS, CROSS_LEN, EAST, EXIT, LINES7, newCrossing, PROMPTS7, RIVER, SHAPE,
} from './causeway-data.js';

const D2R = Math.PI / 180;

export async function createFerry(ctx, o) {
  const { scene, kit, atmos, actors, hero, campaign, text, hud, phys, rig, groundY, mapGround, yawOfHeading, bossFerry } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.crossing && typeof W.crossing === 'object' ? W.crossing : (W.crossing = newCrossing());
  for (const [k, v] of Object.entries(newCrossing())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const lit = () => state.world.litFires.includes('TM-5');
  const raft = bossFerry?.raft || null;
  const deckH = LEVEL.water + 0.35; // ferry_raft deck.y
  // QA only: a time-lapse of the crossing (`&crossk=6`: speed, accel, drag × k, the untie ÷ k) — the real 90 s is node QA's
  const K = ctx.qa && Q.get('crossk') ? Math.max(1, +Q.get('crossk') || 1) : 1;
  const R = { mode: 'idle', side: 'west', t0: 0, frame: 0, pos: 0, v: 0, dir: 1, poling: false, poleT: 0, poleFrames: 0, startFrame: 0, scene: null, shape: null, hintShown: false, lastSeconds: 0 };
  const stats = { crossings: 0, untie: 0, scenes: 0, poleFrames: 0, coastFrames: 0, tm5: 0, rests: 0, exits: 0, lights: 0, bareLights: 0 };
  const statics = [];
  const meshes = [];

  // --- the river's surface ---------------------------------------------------------------------------------------------
  let river = null;
  try {
    river = atmos?.water?.add?.({ name: RIVER.name, path: [[RIVER.x, -RIVER.y0], [RIVER.x, -RIVER.y1]], width: RIVER.width, level: RIVER.level, flow: RIVER.flow, palette: 'shire' }) || null;
  } catch (err) {
    console.warn('shire: the Brandywine was not added', err);
  }
  // ctx.waterAt (torches, the hounds' trails): the river's ribbon (not on the raft or a stage)
  const prevWaterAt = ctx.waterAt;
  ctx.waterAt = (X, Z) => {
    if (Math.abs(X - RIVER.x) <= RIVER.width / 2) {
      const [cx, cy] = raftCentre();
      const onRaftDeck = Math.abs(X - cx) <= 5.2 && Math.abs(-Z - cy) <= 2.2;
      const onStage = Math.abs(-Z - 360) <= 3.2 && (X <= 1222.3 || X >= EAST.jetty[0] - 0.2);
      if (!onRaftDeck && !onStage) return true;
    }
    return prevWaterAt ? prevWaterAt(X, Z) : false;
  };

  // --- the eastern stage and its two lantern posts (kit-shire pieces, their colliders) -------------------------------
  const pieceOf = (id) => {
    for (const k of kit?.kits?.values?.() || []) {
      const p = k.pieces.get(id);
      if (p) return p;
    }
    return null;
  };
  function placePiece(id, x, y, Y, yawDeg, name) {
    const p = pieceOf(id);
    if (!p || !kit?.materials?.static) return null;
    const L = p.lods[0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    const rot = -yawDeg * D2R;
    m.position.set(x, Y, -y);
    m.rotation.y = rot;
    m.updateMatrixWorld();
    scene.add(m);
    meshes.push(m);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const F = frameOf([x, y, Y], [c, sn], [sn, -c]);
    for (const b of p.meta.collide || []) statics.push(boxCollider(phys, F, b.c, b.h, name));
    return p;
  }
  const J = EAST.jetty;
  placePiece('ferry_jetty', (J[0] + J[2]) / 2, (J[1] + J[3]) / 2, LEVEL.deck, 180, 'shire-east-stage');
  const lamps = [];
  for (const L of EAST.lanterns) {
    const Y = Math.min(mapGround(L.at[0], L.at[1]), LEVEL.deck) - 0.02;
    const p = placePiece('lantern_post_ferry', L.at[0], L.at[1], Y, L.yaw, `shire-${L.id}-post`);
    const a = p?.meta.light || [0.55, 2.35, 0];
    const rot = -L.yaw * D2R;
    const lx = L.at[0] + a[0] * Math.cos(rot) + a[2] * Math.sin(rot);
    const ly = L.at[1] + a[0] * Math.sin(rot) - a[2] * Math.cos(rot);
    const h = Y + a[1];
    let fire = null;
    try {
      fire = atmos?.fires?.add?.({ kind: 'lantern', position: [lx, h, -ly], color: LANTERN.color, intensity: LANTERN.intensity, radius: LANTERN.radius, lit: false }) || null;
      if (fire) stats.lights++;
    } catch {
      const hl = atmos?.lights?.add?.({ position: [lx, h, -ly], color: LANTERN.color, intensity: LANTERN.intensity, radius: LANTERN.radius, flicker: 0.12, glow: 0.8 }) || null;
      if (hl) {
        fire = { bare: true, setLit: (on) => (hl.enabled = !!on), remove: () => hl.remove() };
        stats.bareLights++;
      }
    }
    lamps.push({ id: L.id, x: lx, y: ly, fire });
  }
  const setLamps = (on) => {
    for (const l of lamps) l.fire?.setLit?.(on);
  };
  setLamps(lit());

  // --- the berth walls (the raft's outline where it lies, the other stage's end shut) --------------------------------
  let berth = [];
  function wallSeg([ax, ay], [bx, by]) {
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    const hx = Math.abs(bx - ax) / 2 + 0.5;
    const hy = Math.abs(by - ay) / 2 + 0.5;
    const tr = boxTris(-hx, -40, -hy, hx, 80, hy);
    const tris = [];
    for (let i = 0; i < tr.length; i += 3) tris.push(cx + tr[i], tr[i + 1], -cy + tr[i + 2]);
    return phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'shire-berth' });
  }
  function setBerth(side) {
    for (const s of berth) phys.statics.remove(s);
    berth = [];
    const segs = [...(side === 'west' ? BERTH_WALLS.west.raft : BERTH_WALLS.west.shut), ...(side === 'east' ? BERTH_WALLS.east.raft : BERTH_WALLS.east.shut)];
    for (const [a, b] of segs) berth.push(wallSeg(a, b));
  }
  /** The raft moored at a side (its mesh, L3, its colliders, the berth walls). */
  function moor(side) {
    R.side = side;
    R.pos = side === 'east' ? 1 : 0;
    raft?.set(side === 'east' ? CROSS_LEN : 0, true);
    raft?.bob(0);
    setBerth(side);
  }
  const sideOfHero = () => (heroMap()[0] > RIVER.x ? 'east' : 'west');
  moor(sideOfHero());

  // --- the pole: a thin box in the hero's hands, dipping with the stroke (1 draw, only while crossing) ---------------
  let pole = null;
  if (kit?.materials?.static) {
    const g = new THREE.BoxGeometry(0.07, 4.2, 0.07).toNonIndexed();
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new THREE.Color('#6b5236').convertSRGBToLinear();
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    pole = new THREE.Mesh(g, kit.materials.static);
    pole.name = 'shire-ferry-pole';
    pole.castShadow = true;
    pole.visible = false;
    scene.add(pole);
    meshes.push(pole);
  }
  function placePole(x, y, phase, dir) {
    if (!pole) return;
    // the stroke: the pole's foot goes in ahead, the hero pushes it back along the raft (phase 0 → 1)
    const along = (0.9 - phase * 2.4) * dir;
    const tilt = (0.35 + 0.25 * Math.sin(phase * Math.PI)) * dir;
    pole.position.set(x + along, deckH + 1.1, -(y - 0.9));
    pole.rotation.set(0, 0, -tilt);
    pole.visible = true;
  }

  // --- the closing picture: the dark shape on the western stage (FR I/5) ---------------------------------------------
  async function spawnShape() {
    if (R.shape) return R.shape;
    try {
      const [x, y] = SHAPE.at;
      const e = await actors.spawnEnemy('rider', {
        x, z: -y, yaw: yawOfHeading(SHAPE.heading), ownHorse: false, ownCloak: true,
        route: [[x, -y], [x - 1, -y]], allowed: () => false, night: () => true,
      });
      e.shireId = 'M14-shape';
      e.shireGate = 'boss';
      e.lockable = false;
      if (e.brain) e.brain.passive = true;
      const ai0 = e.stepAI;
      e.stepAI = (frame) => {
        ai0(frame);
        if (e.brain?.rd) e.brain.rd.mode = 'sniff';
        e.want.vx = 0;
        e.want.vz = 0;
        e.want.yaw = yawOfHeading(SHAPE.heading);
        e.want.turn = true;
      };
      R.shape = e;
    } catch (err) {
      console.warn('shire: the shape on the stage was not spawned', err);
      R.shape = null;
    }
    return R.shape;
  }
  function despawnShape() {
    if (R.shape && actors.enemies.includes(R.shape)) actors.despawn(R.shape);
    R.shape = null;
  }
  function startScene(frame) {
    R.scene = { t0: frame };
    G.scene = true;
    stats.scenes++;
    spawnShape();
    const [x, y] = SHAPE.at;
    rig?.topdown?.vista?.({ fx: x + 0.5, fz: -y, up: 0.9, yaw: Math.PI / 2, pitch: -14, dist: 12, dur: CROSS.sceneFrames / 60 + 0.5 });
    toast(LINES7.shape, 300);
    ctx.bus.emit('shire:scene', { id: 'ferry-closing', phase: 'start', frame });
  }
  function endScene(frame) {
    if (!R.scene) return;
    R.scene = null;
    rig?.topdown?.endVista?.();
    toast(LINES7.shapeAfter, 260);
    ctx.bus.emit('shire:scene', { id: 'ferry-closing', phase: 'end', frame });
  }

  // --- the crossing ------------------------------------------------------------------------------------------------
  const freed = () => !!G.freed || !!bossFerry?.R?.gone || !!bossFerry?.R?.defeated || !!state.world.shireRiderDefeated || Q.get('rider') === '0';
  const crossOpen = () => !!raft && freed();
  const offs = [
    ctx.bus.on('boss:ferry', (e) => {
      if (e.phase === 'gone' && !G.freed) {
        G.freed = true;
        save();
      }
    }),
    ctx.bus.on('rider:defeated', (e) => {
      if (bossFerry?.boss && e.id === bossFerry.boss.id && !G.freed) {
        G.freed = true;
        save();
      }
    }),
  ];
  const raftCentre = () => [BERTH.west[0] + CROSS_LEN * R.pos, BERTH.west[1]];
  function heroOnRaft() {
    const [cx, cy] = raftCentre();
    const x = cx + CROSS.heroOn[0] * R.dir;
    const y = cy + CROSS.heroOn[1];
    hero.teleport(x, -y, yawOfHeading(R.dir > 0 ? 90 : 270), deckH);
    return [x, y];
  }
  function startCrossing(frame) {
    R.mode = 'untie';
    R.dir = R.side === 'west' ? 1 : -1;
    R.t0 = frame;
    R.startFrame = frame;
    R.v = 0;
    R.poleFrames = 0;
    stats.untie++;
    hf.controlLock = true;
    raft?.set(CROSS_LEN * R.pos, false);
    setBerth(null);
    heroOnRaft();
    rig?.snap?.();
    toast(LINES7.untied, 200);
    ctx.bus.emit('shire:ferry', { phase: 'untie', dir: R.dir, frame });
  }
  function dock(frame) {
    const side = R.dir > 0 ? 'east' : 'west';
    R.mode = 'idle';
    hf.controlLock = false;
    if (pole) pole.visible = false;
    if (R.scene) endScene(frame);
    despawnShape();
    moor(side);
    // off the raft onto the stage's end
    const st = side === 'east' ? [J[0] + 2.2, 360] : [1219.2, 360];
    hero.teleport(st[0], -st[1], yawOfHeading(side === 'east' ? 90 : 270), LEVEL.deck);
    rig?.snap?.();
    const secs = (frame - R.startFrame) / 60;
    R.lastSeconds = secs;
    G.raft = side;
    G.crossings = (G.crossings | 0) + 1;
    if (!G.best || secs < G.best) G.best = +secs.toFixed(1);
    stats.crossings++;
    if (R.hintShown && text.slots?.hint?.text === PROMPTS7.pole) text.hide('hint');
    R.hintShown = false;
    toast(side === 'east' ? LINES7.docked : LINES7.backDocked, 220);
    save();
    ctx.bus.emit('shire:ferry', { phase: 'docked', side, seconds: secs, frame });
  }
  function stepCrossing(frame, intent) {
    if (R.mode === 'untie') {
      heroOnRaft();
      if (frame - R.t0 >= CROSS.untie / K) {
        R.mode = 'cross';
        text.show('hint', PROMPTS7.pole);
        R.hintShown = true;
      }
      return;
    }
    const b = intent?.btn || {};
    const held = !!(b.interact?.down || b.interactTwoHand?.down) || (intent?.move?.mag ?? 0) > 0.5 || Q.get('autopole') === '1';
    R.poling = held;
    if (held) {
      R.v = Math.min(CROSS.speed * K, R.v + (CROSS.accel * K * K) / 60);
      R.poleFrames++;
      stats.poleFrames++;
    } else {
      R.v = Math.max(0, R.v - (CROSS.drag * K * K) / 60);
      stats.coastFrames++;
    }
    R.pos = Math.max(0, Math.min(1, R.pos + (R.v / 60 / CROSS_LEN) * R.dir));
    raft?.set(CROSS_LEN * R.pos, false);
    R.poleT = held ? (R.poleT + 1) % CROSS.stroke : R.poleT;
    raft?.bob(held ? -0.04 * Math.sin((R.poleT / CROSS.stroke) * Math.PI) : 0);
    const [hx, hy] = heroOnRaft();
    placePole(hx, hy, R.poleT / CROSS.stroke, R.dir);
    // the closing picture half way over (east, the first time; not after the Rider's full defeat)
    const share = R.dir > 0 ? R.pos : 1 - R.pos;
    if (R.dir > 0 && !G.scene && !R.scene && share >= CROSS.scene && !state.world.shireRiderDefeated && Q.get('shape') !== '0') startScene(frame);
    if (R.scene && frame - R.scene.t0 >= CROSS.sceneFrames / Math.min(K, 2)) endScene(frame);
    if ((R.dir > 0 && R.pos >= 1) || (R.dir < 0 && R.pos <= 0)) dock(frame);
  }

  // --- TM-5, the way back, the exit hook ---------------------------------------------------------------------------
  function lightTM5() {
    if (!lit()) {
      state.world.litFires.push('TM-5');
      ctx.bus.emit('progression:lantern', { fire: 'TM-5', lit: true });
    }
    state.world.lastFire = 'TM-5';
    G.tm5 = true;
    stats.tm5++;
    setLamps(true);
    hud?.banner?.(LINES7.tm5Title, true, 'big');
    setTimeout(() => toast(LINES7.tm5Lore, 320), ctx.qa ? 40 : 4200);
    ctx.bus.emit('shire:end', { fire: 'TM-5' });
    save();
  }
  /** The hook towards W-52a's Rivendell road (registry switchArea). OFF until the road is ready: EXIT.live / &exit=1. */
  function exitToRivendellRoad() {
    stats.exits++;
    if (!(EXIT.live || Q.get('exit') === '1')) {
      toast(PROMPTS7.exitShut, 300);
      return false;
    }
    save();
    switchArea(EXIT.url, { areaId: EXIT.areaId, navigate: !ctx.qa });
    return true;
  }
  const idle = () => R.mode === 'idle' && hf.alive;
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      { id: 'raftWest', at: () => [BERTH.west[0] - 3.6, 360], r: 3.0, prompt: PROMPTS7.untie, when: () => idle() && R.side === 'west' && crossOpen(), use() {
        startCrossing(R.frame);
      } },
      { id: 'raftEast', at: () => [BERTH.east[0] + 3.6, 360], r: 3.0, prompt: PROMPTS7.backWest, when: () => idle() && R.side === 'east' && crossOpen(), use() {
        startCrossing(R.frame);
      } },
      { id: 'tm5', at: EAST.lanterns[0].at, r: 3.6, prompt: () => (lit() ? PROMPTS7.tm5Rest : PROMPTS7.tm5Light), when: () => idle(), use() {
        if (!lit() || !G.tm5) return lightTM5();
        state.world.lastFire = 'TM-5';
        stats.rests++;
        o.restAndReset('rest');
      } },
      { id: 'exit', at: EXIT.at, r: EXIT.r, prompt: PROMPTS7.exit, when: () => idle() && lit(), use() {
        exitToRivendellRoad();
      } },
    ],
  });

  const api = {
    G,
    R,
    stats,
    crossOpen,
    freed,
    lamps,
    exitToRivendellRoad,
    get mode() {
      return R.mode;
    },
    get side() {
      return R.side;
    },
    /** QA: start a crossing from where the raft lies (the hero put on it). */
    qaCross() {
      if (R.mode !== 'idle') return false;
      startCrossing(R.frame);
      return true;
    },
    async onReset(reason) {
      // (a fall / a rest / a travel: a crossing in progress is dropped; the raft lies on the hero's side)
      if (R.mode !== 'idle') {
        R.mode = 'idle';
        hf.controlLock = false;
        if (pole) pole.visible = false;
        if (R.scene) endScene(R.frame);
        if (R.hintShown && text.slots?.hint?.text === PROMPTS7.pole) text.hide('hint');
        R.hintShown = false;
      }
      despawnShape();
      moor(sideOfHero());
      setLamps(lit());
      void reason;
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      if (R.mode !== 'idle') {
        stepCrossing(frame, intent);
        inter.hide();
        return true;
      }
      // (a load / a travel put the hero on the other bank — the placement comes after this module's start: the raft
      // follows him there while it is far out of his sight)
      if (frame % 30 === 0) {
        const s = sideOfHero();
        const [cx, cy] = raftCentre();
        if (s !== R.side && distTo([cx, cy]) > 45) moor(s);
      }
      if (consumed) {
        inter.hide();
        return false;
      }
      return inter.step(intent, false);
    },
    debug: () => ({ G: { ...G }, mode: R.mode, side: R.side, pos: +R.pos.toFixed(3), v: +R.v.toFixed(2), poling: R.poling, open: crossOpen(), freed: freed(), scene: !!R.scene, shape: !!R.shape, lastSeconds: +R.lastSeconds.toFixed(1), lit: lit(), lamps: lamps.map((l) => ({ id: l.id, light: !!l.fire })), stats: { ...stats } }),
    dispose() {
      for (const off of offs) off?.();
      despawnShape();
      for (const s of statics) phys.statics.remove(s);
      for (const s of berth) phys.statics.remove(s);
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      for (const l of lamps) l.fire?.remove?.();
      river?.remove?.();
      if (ctx.waterAt !== prevWaterAt) ctx.waterAt = prevWaterAt;
      if (R.mode !== 'idle') hf.controlLock = false;
      inter.hide();
    },
  };
  return api;
}
