// W-40e: the Shire's fifth part, M11 — Farmer Maggot's farm (Zsizsik gazda tanyája [ellenőrizendő]; FR I/4): the yard,
// the house, the barn, the fenced mushroom field, his three dogs (Ú-1, W-41a: defineFarm — the boundary, the gate, the
// field, the barn, the escort), the mushroom gather points (`herb: 'mushroom'`: picking one on his land is a THEFT),
// TM-4 his kitchen (rest; the first visit: a dish of mushrooms), the storm coat (TERV-2 3.8: a gift when the dogs did not
// catch the hero; lost for good when he beat a dog first), the farmer's anger (W-41a farm:angry: the kitchen shut for a
// day — until a rest elsewhere), MT-7 the mushroom barn (only unseen, by day; locked at night), RM-6 the back gate (from
// the yard), and the vignette at the gate (TERV-2 2.2 row 8: the Rider asks for "Zsákos", Maggot sends him off; ≤ 25 s,
// skippable). TERV-2 3.3 M11, 3.4 RM-6, 3.6 ME-D1…D3, 3.7 TM-4 / MT-7, 3.8, 4.2 the M11 row.
// W-40g: the kitchen door leads (a short fade, inns.js) into the buried kitchen (inns-data.js): TM-4 at its hearth (the
// rest), Mrs Maggot at her range (her lines), the supper table (FR I/4's supper with the mushrooms — flavour, once), the
// door back out. Mrs Maggot is inside now (W-40e: a figure by the kitchen door).
// SAVE (additive, no version bump): state.world.shire.farm = newFarm(); TM-4 in world.litFires; the mushrooms in the
// W-34h herb store (roguelite.herbs.mushroom, cooking.gathered); items.mushroomBasket; the coat through giveLoot;
// W-40g: farm.supper, farm.wifeTalked.
import { applyWant } from '../../actors/ai/brain.js';
import { defineFarm, farmsOf } from '../../actors/farmdog/farm.js';
import { gather, gatheredAt } from '../../progression/cooking.js';
import { rl } from '../../progression/roguelite.js';
import * as S from '../../progression/state.js';
import { storyIdx } from './time-story.js';
import {
  COAT, FARM, FARM_BOUNDS, GATE_SCENE, inField, inFarm, inYard, LINES5, MT7, MUSHROOMS, newFarm, PROMPTS5, TM4,
} from './stock-data.js';
import { INNS, KITCHEN_IN, LINES6, PROMPTS6 } from './inns-data.js';
import { boxCollider, boxesMesh, createInteractions, frameOf, pieceMesh, pushBox } from './marish-lib.js';

export const FARM_ID = 'maggot';

export async function createFarm(ctx, o) {
  const { scene, kit, actors, hero, campaign, text, hud, atmos, groundY, mapGround, toWorld, yawOfHeading, phys } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.farm && typeof W.farm === 'object' ? W.farm : (W.farm = newFarm());
  for (const [k, v] of Object.entries(newFarm())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const posW = (p) => toWorld(p[0], p[1]);
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const ts = o.timeStory || null;
  const story = () => ts?.story || 'day';
  const nightNow = () => (ts ? ts.isNight() : (atmos.time.weights?.night ?? 0) >= 0.5);
  const lit = () => state.world.litFires.includes(TM4.id);
  const R = { frame: 0, dogMode: null, lastDogs: 0, sc: null, riderWant: null, escorts: 0 };
  const stats = { used: 0, picks: 0, escorts: 0, scenes: 0, skips: 0, rests: 0, dogSpawns: 0, angry: 0 };

  // --- the grass off the house's and the barn's floors (W-40d pattern) ----------------------------------------------
  if (o.grass?.exclude) {
    const rects = [[1064.6, 414.8, 1081.4, 424.4], [1085.8, 396.8, 1095.4, 412.4]];
    for (const [x0, y0, x1, y1] of rects) for (let y = y0; y <= y1 + 1e-6; y += 0.75) for (let x = x0; x <= x1 + 1e-6; x += 0.75) o.grass.exclude(x, -y, 0.7, { value: 0, soft: 0.2 });
  }

  // --- the farm for the dogs (W-41a) -----------------------------------------------------------------------------------
  const [bx0, by0, bx1, by1] = FARM_BOUNDS;
  const rectW = (r) => ({ cx: (r[0] + r[2]) / 2, cz: -(r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hz: (r[3] - r[1]) / 2, yaw: 0 });
  const gOut = posW(FARM.gateOut);
  const gIn = posW(FARM.gateIn);
  const door = posW(FARM.door);
  const farm = farmsOf(ctx).get(FARM_ID) || defineFarm(ctx, {
    id: FARM_ID,
    bounds: rectW([bx0, by0, bx1, by1]),
    gate: { x: gOut.X, z: gOut.Z, yaw: yawOfHeading(0) },
    gateIn: { x: gIn.X, z: gIn.Z },
    farmer: { x: door.X, z: door.Z },
    field: rectW(FARM.field),
    barn: rectW([FARM.barnDoor[0] - 1.5, FARM.barnDoor[1] - 3, FARM.barnDoor[0] + 11, FARM.barnDoor[1] + 3]),
    wind: { x: 1, z: 0 }, // (the Shire's wind from the west, TERV-2 3.5)
    rule: Q.get('dogs') === 'hostile' ? 'trespass' : 'guard',
    isNight: () => nightNow(),
    onEscort: ({ lost }) => {
      // the mushrooms picked on this visit are lost (the herb store); the dogs caught him (no storm coat as a gift)
      const herbs = rl(state).herbs;
      if (herbs && lost.mushroom > 0) herbs.mushroom = Math.max(0, (herbs.mushroom || 0) - lost.mushroom);
      G.caught = true;
      G.escorts = (G.escorts | 0) + 1;
      stats.escorts++;
      toast(lost.mushroom > 0 ? LINES5.escortedLost(lost.mushroom) : LINES5.escorted, 260);
      save();
    },
    onAngry: () => {
      G.angry = true;
      G.angryRests = 1;
      if (!G.coat) G.coatLost = true;
      stats.angry++;
      toast(LINES5.angry, 320);
      save();
    },
  });

  // --- the farm's people: Maggot (at the gate by day), his wife (W-40g: in the kitchen, inns.js) — static figures --------
  const inns = o.inns || null;
  const inKitchen = () => inns?.inside() === 'kitchen';
  const maggot = pieceMesh(kit, scene, 'npc_hobbit_a', 'shire-maggot', { shadow: true });
  const wifeOut = inns ? null : pieceMesh(kit, scene, 'npc_hobbit_b', 'shire-maggot-wife', { shadow: true });
  const wife = inns?.wife || wifeOut;
  const MG = { at: [FARM.maggot[0], FARM.maggot[1]], yaw: FARM.maggot[2] };
  function placeFig(m, at, hd) {
    if (!m) return;
    const w = posW(at);
    m.position.set(w.X, mapGround(at[0], at[1]), w.Z);
    m.rotation.set(0, yawOfHeading(hd), 0);
    m.updateMatrixWorld();
  }
  const maggotOut = () => !nightNow();
  function placePeople() {
    if (maggot) maggot.visible = maggotOut();
    placeFig(maggot, MG.at, MG.yaw);
    placeFig(wifeOut, [FARM.wife[0], FARM.wife[1]], FARM.wife[2]);
  }
  placePeople();

  // --- RM-6 the back gate (east wall; opens from the yard) -------------------------------------------------------------
  const rmF = frameOf([FARM.rm6[0], FARM.rm6[1], mapGround(FARM.rm6[0] - 1, FARM.rm6[1])], [1, 0], [0, 1]);
  const rmGate = pieceMesh(kit, scene, 'farm_gate', 'shire-rm6-gate', { shadow: true });
  let rmCol = null;
  function setRm6(open) {
    if (rmGate) {
      const w = posW(open ? [FARM.rm6[0] + 1.6, FARM.rm6[1] + 1.9] : FARM.rm6);
      rmGate.position.set(w.X, rmF.o[2], w.Z);
      rmGate.rotation.set(0, open ? yawOfHeading(0) : yawOfHeading(90), 0);
      rmGate.updateMatrixWorld();
    }
    if (rmCol) phys.statics.remove(rmCol);
    rmCol = open ? null : boxCollider(phys, rmF, [0, 0.75, 0], [0.12, 0.75, 1.9], 'shire-rm6-gate');
  }
  setRm6(!!G.rm6);

  // --- the mushroom gather points (one merged mesh; a picked one is collapsed) -----------------------------------------
  const points = MUSHROOMS.map(([id, x, y]) => ({ id, herb: 'mushroom', x, y }));
  const mush = { pos: [], col: [] };
  const ranges = [];
  for (const p of points) {
    const g = mapGround(p.x, p.y);
    const F = frameOf([p.x, p.y, g], [1, 0], [0, 1]);
    const n0 = mush.pos.length;
    pushBox(F, mush, [0, 0.08, 0], [0.05, 0.08, 0.05], '#e8dcc4');
    pushBox(F, mush, [0, 0.19, 0], [0.17, 0.045, 0.17], '#a87a52');
    pushBox(F, mush, [0.22, 0.05, 0.12], [0.035, 0.05, 0.035], '#e8dcc4');
    pushBox(F, mush, [0.22, 0.12, 0.12], [0.11, 0.03, 0.11], '#b88a5e');
    ranges.push([n0, mush.pos.length]);
  }
  const mushMesh = boxesMesh(kit, scene, mush, 'shire-m11-mushrooms', { shadow: false });
  const mushBase = Float32Array.from(mushMesh.geometry.attributes.position.array);
  function showPicked() {
    const arr = mushMesh.geometry.attributes.position.array;
    points.forEach((p, i) => {
      const [a, b] = ranges[i];
      const gone = gatheredAt(state, p.id);
      for (let k = a; k < b; k += 3) {
        arr[k] = mushBase[k];
        arr[k + 1] = gone ? mushBase[k + 1] - 2 : mushBase[k + 1];
        arr[k + 2] = mushBase[k + 2];
      }
    });
    mushMesh.geometry.attributes.position.needsUpdate = true;
  }
  showPicked();
  function pick(p, frame) {
    if (hf.act.kind !== 'idle' && hf.act.kind !== 'block') return false;
    const r = gather(state, p, hf.mods || null);
    if (!r.ok) return false;
    stats.picks++;
    showPicked();
    toast(`+${r.n} gomba`, 120);
    const silent = !!(hf.mods?.silentHerb && hf.crouching);
    if (!silent) ctx.bus.emit('combat:noise', { frame, x: hero.actor.x, y: hero.actor.y, z: hero.actor.z, r: 3, by: hf.id, item: 'herb' });
    ctx.bus.emit('herb:gather', { frame, id: p.id, herb: 'mushroom', n: r.n, silent });
    return true;
  }

  // --- the dogs (ME-D1…D3; owner: this module) ---------------------------------------------------------------------------
  const dogs = new Map();
  async function spawnDogs() {
    despawnDogs();
    if (Q.get('dogs') === '0') return;
    stats.dogSpawns++;
    for (let i = 0; i < FARM.posts.length; i++) {
      const p = FARM.posts[i];
      const w = posW(p.day);
      const n = posW(p.night);
      const night = nightNow();
      const at = night ? n : w;
      try {
        const e = await actors.spawnEnemy('farmdog', { x: at.X, z: at.Z, yaw: yawOfHeading(night ? p.night[2] : p.day[2]), farm: FARM_ID, night: { x: n.X, z: n.Z, yaw: yawOfHeading(p.night[2]) } });
        e.spawn = { x: w.X, z: w.Z, yaw: yawOfHeading(p.day[2]) };
        e.shireId = `ME-D${i + 1}`;
        e.popGroup = night ? 'M11-n1' : 'M11-d1';
        e.shireGate = 'k6';
        e.dogName = FARM.names[i];
        dogs.set(e.shireId, e);
      } catch (err) {
        console.warn(`shire: the farm dog ${i + 1} was not spawned`, err);
      }
    }
  }
  function despawnDogs() {
    for (const e of dogs.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    dogs.clear();
  }
  function stepDogs(frame) {
    if (frame - R.lastDogs < 30) return;
    R.lastDogs = frame;
    const d = distTo(FARM.gate);
    const want = W.stage === 'done' && d < 120 && Q.get('dogs') !== '0';
    if (want && !dogs.size && R.dogMode !== 'busy') {
      R.dogMode = 'busy';
      spawnDogs().finally(() => (R.dogMode = 'up'));
    } else if (dogs.size && d > 170 && farm.escort.phase === 'idle' && !farm.hostile) {
      despawnDogs();
      R.dogMode = null;
    }
  }

  // --- the vignette at the gate: the Rider asks, Maggot sends him off ----------------------------------------------------
  let rider = null;
  const sceneAhead = () => !G.scene && Q.get('rider') !== '0' && !nightNow() && (W.woodyend?.scene === 'words' || storyIdx(story()) >= storyIdx('day2'));
  async function spawnRider() {
    if (rider) return rider;
    const pk = posW(GATE_SCENE.riderPark);
    try {
      rider = await actors.spawnEnemy('rider', {
        x: pk.X, z: pk.Z, yaw: yawOfHeading(0), ownHorse: false, ownCloak: true,
        route: [[pk.X, pk.Z], [pk.X + 2, pk.Z]], allowed: () => true, night: () => true,
      });
      rider.shireId = 'M11-rider';
      rider.shireGate = 'k6';
      if (rider.brain) rider.brain.passive = true;
      rider.root.visible = false;
      rider.lockable = false;
      const ai0 = rider.stepAI;
      rider.stepAI = (frame) => {
        ai0(frame);
        const want = R.riderWant;
        if (!want || !rider?.fighter?.alive || rider.parked) return;
        const dx = want.x - rider.actor.x;
        const dz = want.z - rider.actor.z;
        const dd = Math.hypot(dx, dz);
        if (dd > 0.25 && want.v > 0) {
          const k = Math.min(1, dd / 0.8);
          rider.want.vx = (dx / dd) * want.v * k;
          rider.want.vz = (dz / dd) * want.v * k;
        }
        if (want.face) {
          rider.want.yaw = Math.atan2(want.face.x - rider.actor.x, want.face.z - rider.actor.z);
          rider.want.turn = true;
        } else if (dd > 0.25) {
          rider.want.yaw = Math.atan2(dx, dz);
          rider.want.turn = true;
        }
        applyWant(rider);
      };
    } catch (err) {
      console.warn('shire: the Rider at the farm gate was not spawned', err);
      rider = null;
    }
    return rider;
  }
  function despawnRider() {
    R.riderWant = null;
    if (rider && actors.enemies.includes(rider)) actors.despawn(rider);
    rider = null;
  }
  async function startScene(frame) {
    G.scene = 'running';
    stats.scenes++;
    R.sc = { t0: frame, done: new Set() };
    await spawnRider();
    if (rider) {
      const w = posW(GATE_SCENE.riderAt);
      rider.parked = null;
      rider.teleport(w.X, w.Z, yawOfHeading(180));
      rider.root.visible = true;
      const m = posW(MG.at);
      R.riderWant = { x: w.X, z: w.Z, v: 0, face: { x: m.X, z: m.Z } };
    }
    text.show('hint', PROMPTS5.skip);
    // the camera turns to the gate (a W-29 vista between the hero and the gate: the 3/4 view would leave the gate below
    // the frame when the hero comes from the Marish, north of it); a blow / a roll / a lock-on ends it as any vista
    const gw = posW(GATE_SCENE.riderAt);
    o.rig?.topdown?.vista?.({ fx: (gw.X + hero.actor.x) / 2, fz: (gw.Z + hero.actor.z) / 2, up: 1.4, pitch: -46, dist: Math.max(20, distTo(GATE_SCENE.riderAt) * 1.05), dur: GATE_SCENE.end / 60 + 1 });
    ctx.bus.emit('shire:scene', { id: 'M11-gate', phase: 'start', frame });
    save();
  }
  function endScene(frame, skipped) {
    if (!R.sc && G.scene !== 'running') return;
    R.sc = null;
    despawnRider();
    G.scene = skipped ? 'skipped' : 'done';
    o.rig?.topdown?.endVista?.();
    if (skipped) stats.skips++;
    if (text.slots?.hint?.text === PROMPTS5.skip) text.hide('hint');
    MG.yaw = FARM.maggot[2];
    toast(LINES5.sceneGone, 260);
    ctx.bus.emit('shire:scene', { id: 'M11-gate', phase: skipped ? 'skipped' : 'end', frame });
    save();
  }
  function stepScene(frame, intent) {
    const sc = R.sc;
    if (!sc) return false;
    const t = frame - sc.t0;
    if (intent?.cmd.interact && t > 20) {
      endScene(frame, true);
      return true;
    }
    const once = (k, fn) => {
      if (t >= GATE_SCENE[k] && !sc.done.has(k)) {
        sc.done.add(k);
        fn();
      }
    };
    if (rider) MG.yaw = (Math.atan2(rider.actor.x - posW(MG.at).X, -rider.actor.z - MG.at[1]) * 180) / Math.PI;
    once('ask', () => text.story(LINES5.sceneTitle, LINES5.sceneAsk, { frames: 300 }));
    once('shout', () => {
      text.story(LINES5.sceneTitle, LINES5.sceneShout, { frames: 320 });
      for (const d of dogs.values()) ctx.bus.emit('farmdog:cue', { id: d.id, cue: 'growl', frame, x: d.actor.x, y: d.actor.y, z: d.actor.z });
    });
    once('turn', () => {
      toast(LINES5.sceneTurn, 260);
      if (R.riderWant) {
        const a = posW(GATE_SCENE.riderAway);
        Object.assign(R.riderWant, { x: a.X, z: a.Z, v: GATE_SCENE.riderSpeed, face: null });
      }
    });
    once('gone', () => despawnRider());
    once('end', () => endScene(frame, false));
    placeFig(maggot, MG.at, MG.yaw);
    return true;
  }

  // --- Maggot's welcome: TM-4 lit, the dish, the storm coat -------------------------------------------------------------
  function meet() {
    G.met = true;
    if (!G.scene) G.scene = 'skipped'; // (met before the gate's vignette: it does not run any more)
    text.story(LINES5.maggotTitle, LINES5.maggotMeet, { frames: 480 });
    const lines = [];
    if (!G.dish) {
      G.dish = true;
      const herbs = rl(state).herbs;
      herbs.mushroom = (herbs.mushroom || 0) + TM4.dish;
      lines.push(LINES5.dish);
    }
    if (!G.coat && !G.caught && !G.coatLost && !G.angry) {
      G.coat = true;
      if (!state.owned.includes(COAT)) S.giveLoot(state, { id: COAT, n: 1 });
      campaign.applyHero?.(false);
      lines.push(LINES5.coat);
    } else if (!G.coat && (G.coatLost || G.angry)) lines.push(LINES5.coatLost);
    if (!lit()) {
      state.world.litFires.push(TM4.id);
      ctx.bus.emit('progression:lantern', { fire: TM4.id, lit: true });
    }
    state.world.lastFire = TM4.id;
    setTimeout(() => {
      if (lines.length) toast(lines.join('\n'), 420);
      hud?.banner?.(LINES5.litTitle, true, 'big');
    }, ctx.qa ? 30 : 5000);
    setTimeout(() => toast(LINES5.lit, 260), ctx.qa ? 60 : 11000);
    save();
  }
  const unseen = () => {
    if (farm.hostile) return false;
    for (const d of dogs.values()) {
      if (!d.fighter?.alive) continue;
      const near = Math.hypot(d.actor.x - hero.actor.x, d.actor.z - hero.actor.z);
      if (near < (hf.crouching ? 5 : 12)) return false;
      if (d.brain?.farmdog?.watching || d.brain?.farmdog?.mode === 'chase') return false;
    }
    return true;
  };

  // --- the interactions ------------------------------------------------------------------------------------------------
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      { id: 'maggot', at: () => MG.at, r: 3.2, prompt: PROMPTS5.maggot, when: () => hf.alive && maggotOut() && !R.sc && G.scene !== 'running' && W.stage === 'done', use() {
        if (!G.met) return meet();
        if (G.angry) return toast(LINES5.angry, 260);
        const n = G.talked | 0;
        G.talked = n + 1;
        text.story(LINES5.maggotTitle, LINES5.maggotAgain[n % LINES5.maggotAgain.length]);
      } },
      { id: 'kitchenShut', at: TM4.door, r: 2.4, prompt: PROMPTS5.kitchenShut, when: () => G.angry && !inKitchen() },
      // W-40g: the door → the kitchen (a short fade; the first knock is Maggot's welcome, then in); inside: TM-4 at the
      // hearth, Mrs Maggot, the supper table, the door out
      { id: 'kitchen', at: TM4.door, r: 2.4, prompt: () => (G.met ? PROMPTS6.kitchenEnter : PROMPTS5.kitchenFirst), when: () => hf.alive && !G.angry && W.stage === 'done' && G.scene !== 'running' && !inKitchen() && !inns?.moving, use() {
        if (!G.met) meet();
        if (!inns) {
          state.world.lastFire = TM4.id;
          stats.rests++;
          o.restAndReset('rest');
          return;
        }
        inns.enter('kitchen', !!farm.hostile);
      } },
      { id: 'kitchenExit', at: INNS.kitchen.doorIn, r: 1.6, prompt: PROMPTS6.kitchenLeave, when: () => hf.alive && inKitchen() && !inns.moving, use() {
        inns.leave('kitchen');
      } },
      { id: 'kitchenRest', at: KITCHEN_IN.hearth, r: 2.2, prompt: PROMPTS6.kitchenHearth, when: () => hf.alive && inKitchen() && !G.angry, use() {
        if (!lit()) {
          state.world.litFires.push(TM4.id);
          ctx.bus.emit('progression:lantern', { fire: TM4.id, lit: true });
        }
        state.world.lastFire = TM4.id;
        stats.rests++;
        o.restAndReset('rest');
      } },
      { id: 'supper', at: KITCHEN_IN.table, r: 1.4, prompt: PROMPTS6.supper, when: () => hf.alive && inKitchen(), use() {
        if (!G.supper) {
          G.supper = true;
          text.story(LINES6.supperTitle, LINES6.supper, { frames: 520 });
        } else toast(LINES6.supperAgain, 220);
      } },
      { id: 'wife', at: () => [KITCHEN_IN.wife[0], KITCHEN_IN.wife[1] - 0.6], r: 1.4, prompt: PROMPTS6.wife, when: () => hf.alive && inKitchen(), use() {
        const n = G.wifeTalked | 0;
        G.wifeTalked = n + 1;
        text.story(LINES6.wifeTitle, LINES6.wife[n % LINES6.wife.length]);
      } },
      { id: 'barnShut', at: MT7.at, r: 2.2, prompt: PROMPTS5.barnShut, when: () => !G.mt7 && nightNow() },
      { id: 'mt7', at: MT7.at, r: 2.2, prompt: PROMPTS5.barn, when: () => !G.mt7 && !nightNow() && hf.alive, use() {
        if (!unseen()) return toast(LINES5.barnSeen, 220);
        G.mt7 = true;
        state.items.mushroomBasket = (state.items.mushroomBasket ?? 0) + MT7.baskets;
        toast(LINES5.barn, 300);
      } },
      { id: 'rm6', at: [FARM.rm6[0] - 1.4, FARM.rm6[1]], r: 2.2, prompt: PROMPTS5.rm6, when: () => !G.rm6 && hero.actor.x < FARM.rm6[0], use() {
        G.rm6 = true;
        setRm6(true);
        toast(LINES5.rm6, 300);
        ctx.bus.emit('shire:shortcut', { id: 'RM-6' });
      } },
      { id: 'rm6Far', at: [FARM.rm6[0] + 1.6, FARM.rm6[1]], r: 2.2, prompt: PROMPTS5.rm6Far, when: () => !G.rm6 && hero.actor.x > FARM.rm6[0] },
      ...points.map((p) => ({ id: p.id, at: [p.x, p.y], r: 1.5, prompt: PROMPTS5.mushroom, when: () => hf.alive && !gatheredAt(state, p.id), use: () => pick(p, R.frame) })),
    ],
  });

  // --- the start -------------------------------------------------------------------------------------------------------
  if (G.scene === 'running') G.scene = 'skipped'; // (a reload in the middle: resolved as skipped)
  if (W.stage === 'done' && distTo(FARM.gate) < 120) await spawnDogs();

  return {
    G,
    R,
    stats,
    farm,
    dogs,
    inter,
    points,
    maggot,
    wife,
    mushMesh,
    get rider() {
      return rider;
    },
    startScene: (frame = R.frame) => startScene(frame),
    skipScene: (frame = R.frame) => endScene(frame, true),
    debug: () => ({
      reached: G.reached, scene: G.scene, sceneT: R.sc ? R.frame - R.sc.t0 : null, met: G.met, dish: G.dish, coat: G.coat, coatLost: G.coatLost, caught: G.caught, angry: G.angry, angryRests: G.angryRests,
      mt7: G.mt7, rm6: G.rm6, lit: lit(), hostile: farm.hostile ? farm.hostile.reason : null, escort: farm.escort.phase, stolen: farm.stolen,
      dogs: [...dogs.entries()].map(([id, e]) => ({ id, name: e.dogName, x: +e.actor.x.toFixed(1), y: +(-e.actor.z).toFixed(1), mode: e.brain?.farmdog?.mode || null })),
      picked: points.filter((p) => gatheredAt(state, p.id)).map((p) => p.id), mushrooms: rl(state).herbs?.mushroom ?? 0,
      rider: rider ? { visible: !!rider.root.visible, x: +rider.actor.x.toFixed(1), y: +(-rider.actor.z).toFixed(1) } : null,
      prompt: inter.shown?.id || null, inKitchen: inKitchen(), supper: G.supper, wifeTalked: G.wifeTalked, stats: { ...stats },
    }),
    onKill: () => false,
    async onReset(reason) {
      if (reason === 'caught') return;
      // the farmer's anger lasts a day: one rest (not in his kitchen) and he forgives
      if (G.angry && (reason === 'rest' || reason === 'wait') && state.world.lastFire !== TM4.id) {
        G.angryRests = Math.max(0, (G.angryRests | 0) - 1);
        if (G.angryRests <= 0) {
          G.angry = false;
          farm.angry = false;
          setTimeout(() => toast(LINES5.forgiven, 220), ctx.qa ? 20 : 1500);
        }
      }
      showPicked();
      placePeople();
      despawnDogs();
      R.dogMode = null;
      if (W.stage === 'done' && distTo(FARM.gate) < 120) await spawnDogs();
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      const [x, y] = heroMap();
      const done = W.stage === 'done';
      if (done && !G.reached && inFarm(x, y, 14)) {
        G.reached = true;
        toast(LINES5.farm, 300);
        save();
      }
      if (done && sceneAhead() && hf.alive && !R.sc && distTo(FARM.gate) < GATE_SCENE.trigger && !inYard(x, y) && !inField(x, y)) startScene(frame);
      // Maggot turns to a hero who comes up to him (the gate's spot), else he looks out of the gate
      if (!R.sc && frame % 6 === 0 && maggot?.visible) {
        const near = distTo(MG.at) < 6;
        const want = near ? (Math.atan2(x - MG.at[0], y - MG.at[1]) * 180) / Math.PI : FARM.maggot[2];
        if (Math.abs(want - MG.yaw) > 1) {
          MG.yaw = want;
          placeFig(maggot, MG.at, MG.yaw);
        }
      }
      if (frame % 30 === 0) {
        if (maggot && maggot.visible !== maggotOut()) placePeople();
        if (!R.sc) showPicked();
      }
      stepDogs(frame);
      let used = false;
      if (R.sc) used = stepScene(frame, consumed ? null : intent);
      if (used || R.sc) {
        inter.hide();
        return used;
      }
      if (consumed) {
        inter.hide();
        return false;
      }
      const u = inter.step(intent, false);
      if (u) {
        stats.used++;
        save();
      }
      return u;
    },
    dispose() {
      despawnDogs();
      despawnRider();
      maggot?.removeFromParent();
      wifeOut?.removeFromParent();
      rmGate?.removeFromParent();
      mushMesh?.removeFromParent();
      if (rmCol) phys.statics.remove(rmCol);
      farmsOf(ctx).delete(FARM_ID);
    },
  };
}
