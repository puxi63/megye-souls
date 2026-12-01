// W-40a: the prologue of the Shire (TERV-2 2.1, 2.2 rows 1–3, 3.3 M01–M04, 3.4, 3.6 ME-R1 / ME-R1b / ME-01 / ME-02,
// 3.7 TM-1 / MT-1 / MT-2 / RM-1 / RM-2) and the interactions of the area. Stages (state.world.shire.stage):
//   intro    the four cards (2.1; skippable: the interact button or 12 s each)
//   house    Bag End by night: the ranger's own gear (the chest by his bed), the hearth TM-1 (the first "lámpás"), the
//            walking staff, the pantry, Bilbo's package in the study (the cloak + a firework) — the tutorial's move,
//            interact, hearth lines
//   rider    ME-R1: silence, then sniffing at the round door; the hero hides (crouched in the pantries or by a bed:
//            the hiding spots are W-34a covers). Three sniffs: the first a warning, at the end of the 2nd and 3rd an
//            un-hidden hero is found → "rettegés", back to TM-1 (or the guest room before it is lit)
//   escape   the cloak gives him away: the door is forced, 40 s to climb out of the kitchen window (one-way: the inside
//            only; afterwards it always works outwards)
//   outside  M02: the Rider at the green gate; the hero on the Hill's back goes round its east flank
//   gaffer   ME-R1b: the Rider at the Gaffer's door (Row A) [értelmezés: the red door], the talk in fragments; the
//            hero sneaks down through the gardens (6 hedge gaps, 4 tall-grass patches); seen → back on the Hill's back
//   mill     M04: two of Lotho's men load at the mill — the first fight (lock-on, roll); K1 crossed when both lie dead;
//            ME-01 drops a lamp-oil jar, ME-02 the mill key (MO2, MT-2)
//   bridge   over the two-arched bridge: at its south end "Éj I" ends → dawn (TERV-2 3.5), the prologue is done
// The Rider never fights here (TERV-2 3.6: "nem harcolható", the ranger is level 1): he is the W-25 Rider, PASSIVE,
// placed by the script (spawned at load, parked off the map: his programs are in the warm-up).
// SAVE (additive): state.world.shire = { v, stage, got {}, opened {}, checkpoint, millMen {}, cleared } (data.js
// newShireWorld); items `lampOil`, `firework`, `seedCake` counted in state.items (additive keys).
import * as THREE from 'three';
import { boxTris } from '../../phys/soup.js';
import { CAT } from '../../phys/math.js';
import * as S from '../../progression/state.js';
import { equip, startDeath } from '../../combat/actions.js';
import { HIDES, INTRO, LINES, MILL_MEN, newShireWorld, OBJECTIVES, P as PL, PROLOGUE as PR, PROMPTS, restartLine, STAGES } from './data.js';
import { kitWaiting, restoreKit, stripKit } from './start-kit.js';
import { rampTris, RM2_WALK } from './rivers.js'; // W-69

const D2R = Math.PI / 180;
const stageIdx = (s) => STAGES.indexOf(s);

const CSS = `
#shire-obj { position: fixed; left: 50%; top: 28px; transform: translateX(-50%); z-index: 12; color: #d9cba4; font: italic 14px/1.3 var(--ui-serif, Georgia, serif);
  letter-spacing: .03em; text-shadow: 0 1px 3px #000, 0 0 8px #000; pointer-events: none; white-space: nowrap; }
#shire-obj::before { content: '◆ '; color: #a8915c; font-style: normal; font-size: 11px; }
#shire-obj[hidden] { display: none; }
#shire-intro { position: fixed; inset: 0; z-index: 31; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at 50% 60%, #141820, #040508 70%);
  color: #efe4c4; font-family: var(--ui-serif, Georgia, serif); text-align: center; pointer-events: none; }
#shire-intro[hidden] { display: none; }
#shire-intro .c { width: min(760px, 84vw); animation: shireIn .8s ease-out; }
#shire-intro h2 { margin: 0 0 18px; font: 500 30px/1.2 var(--ui-serif, Georgia, serif); letter-spacing: .14em; font-variant: small-caps; color: #e6cf98; }
#shire-intro p { margin: 0; font-size: 20px; line-height: 1.55; font-style: italic; }
/* W-64: the key row is '.keys' — '.k' is the input glyphs' key-cap class (glyphs.js), which boxed the whole row */
#shire-intro .keys { margin-top: 30px; font-size: 14px; color: #a89b7c; font-style: normal; display: inline-flex; align-items: center; gap: 6px; line-height: 1.6; }
#shire-intro .keys .g { display: inline-flex; align-items: center; }
@keyframes shireIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;

export async function createPrologue(ctx, o) {
  const { scene, kit, interiors, actors, hero, campaign, tut, text, hud, phys, atmos, groundY, toWorld, yawOfHeading, restAndReset, setFade, mapGround } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire && typeof state.world.shire === 'object' ? state.world.shire : (state.world.shire = newShireWorld());
  for (const [k, v] of Object.entries(newShireWorld())) if (!(k in W)) W[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 220) => text.show('toast', m, { frames });
  const R = { frame: 0, stageAt: 0, sniffs: 0, sniffAt: 0, forceAt: 0, talkAt: 0, talkIdx: 0, lastCheck: 0, prompt: null, mt1Hinted: false, millSeen: false, caughtAt: -1, busy: false };
  const stats = { caught: 0, sniffs: 0, used: 0, windowExits: 0, restarts: 0 };
  const env = { moved: 0, used: 0, hearthLit: false, crouched: false, hidden: false, locked: false, rolled: 0, attacked: 0, outside: false, pastGaffer: false };
  const posW = (p) => toWorld(p[0], p[1]);
  const distTo = (p) => {
    const w = posW(p);
    return Math.hypot(hero.actor.x - w.X, hero.actor.z - w.Z);
  };
  const heroMap = () => ({ x: hero.actor.x, y: -hero.actor.z });
  const insideBagEnd = () => interiors.state.inside === 'bag-end';

  // --- QA jump: &stage=<id> (debug / QA: the earlier stages counted as done) -----------------------------------------
  if (Q.get('stage') && STAGES.includes(Q.get('stage'))) {
    W.stage = Q.get('stage');
    const i = stageIdx(W.stage);
    if (i > stageIdx('house')) Object.assign(W.got, { pack: true, hearth: true, cloak: true });
    if (i > stageIdx('escape')) Object.assign(W.got, { window: true });
    if (i > stageIdx('rider') && !state.world.litFires.includes('TM-1')) state.world.litFires.push('TM-1');
  }
  if (Q.get('intro') === '0' && W.stage === 'intro') W.stage = 'house';
  const isNew = campaign.loaded.from === 'new' || campaign.carried;

  // --- DOM: the objective line, the intro overlay ---------------------------------------------------------------------
  if (!document.getElementById('shire-css')) {
    const st = document.createElement('style');
    st.id = 'shire-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const objEl = document.createElement('div');
  objEl.id = 'shire-obj';
  objEl.hidden = true;
  document.body.appendChild(objEl);
  const introEl = document.createElement('div');
  introEl.id = 'shire-intro';
  introEl.hidden = true;
  document.body.appendChild(introEl);
  let objKey = '';
  function objective() {
    const s = W.stage;
    if (s === 'intro') return '';
    if (s === 'house') return !W.got.pack ? OBJECTIVES.pack : !W.got.hearth ? OBJECTIVES.hearth : OBJECTIVES.cloak;
    if (s === 'done' && api.objectiveHook) return api.objectiveHook() || OBJECTIVES.done; // W-40b: Bywater / the East Road
    return OBJECTIVES[s === 'rider' ? 'hide' : s === 'escape' ? 'window' : s] || '';
  }
  function writeObjective() {
    const t = Q.get('hud') === '0' ? '' : objective();
    if (t === objKey) return;
    objKey = t;
    objEl.textContent = t;
    objEl.hidden = !t;
  }

  // --- the hiding spots of Bag End (W-34a covers: crouched → hidden) --------------------------------------------------
  const hideAt = (x, z) => {
    const mx = x;
    const my = -z;
    for (const h of HIDES) {
      if (h.rect ? mx >= h.rect[0] && mx <= h.rect[2] && my >= h.rect[1] && my <= h.rect[3] : Math.hypot(mx - h.c[0], my - h.c[1]) <= h.r) return h.kind;
    }
    return null;
  };
  let unregisterHide = null;
  const ensureCover = () => {
    if (!unregisterHide && ctx.combat?.ambush) unregisterHide = ctx.combat.ambush.registerCover(hideAt);
  };
  ensureCover();

  // --- meshes from kit pieces (the same kit-static program: no new shader) --------------------------------------------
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
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    throw new Error(`prologue: no kit piece ${id}`);
  }
  /** A static box collider (world centre, half sizes, yaw) → a handle for phys.statics.remove. */
  function boxCollider(X, Y, Z, hx, hy, hz, rotY = 0, name = 'shire-box') {
    const t = boxTris(-hx, -hy, -hz, hx, hy, hz);
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const tris = [];
    for (let i = 0; i < t.length; i += 3) tris.push(X + t[i] * c + t[i + 2] * s, Y + t[i + 1], Z - t[i] * s + t[i + 2] * c);
    return phys.statics.addTriangles(tris, { cat: CAT.SOLID, name });
  }
  /** A plain coloured plank (the RM-2 sluice plank): the kit-static program with a flat colour. */
  function plankMesh(len, wid, th, hex, name) {
    const g = new THREE.BoxGeometry(wid, th, len).toNonIndexed();
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new THREE.Color(hex).convertSRGBToLinear();
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  // the closed round door of Bag End: its plain facade module collides already; a box in the doorway for safety
  const doorW = posW(PL.doorIn);
  boxCollider(doorW.X, 34.0, doorW.Z - 0.9, 1.1, 1.2, 0.2, 0, 'bag-end-front-door');
  // the cap ring: the hill cap over Bag End has no collider — a wall round the hole's pit keeps the hero out of it
  {
    const b = interiors.plans.get('bag-end').bbox; // [x0, y0, x1, y1] map
    const pad = 0.5;
    const y = 33 + 2.6;
    const x0 = b[0] - pad;
    const x1 = b[2] + pad;
    const y0 = b[1] - 0.35;
    const y1 = b[3] + pad;
    boxCollider((x0 + x1) / 2, y + 1.4, -y1, (x1 - x0) / 2, 2.2, 0.25, 0, 'bag-end-ring-n');
    boxCollider(x0, y + 1.4, -(y0 + y1) / 2, 0.25, 2.2, (y1 - y0) / 2, 0, 'bag-end-ring-w');
    boxCollider(x1, y + 1.4, -(y0 + y1) / 2, 0.25, 2.2, (y1 - y0) / 2, 0, 'bag-end-ring-e');
    boxCollider((x0 + x1) / 2, y + 1.4, -y0, (x1 - x0) / 2, 2.2, 0.25, 0, 'bag-end-ring-s');
  }
  // the mill's locked door (MO2): a box in the doorway until the key of ME-02
  const millDoorW = posW(PL.millDoor);
  let millLock = W.opened.mill ? null : boxCollider(millDoorW.X, 9.3 + 1.4, millDoorW.Z, 1.0, 1.4, 0.3, 0, 'mill-door-lock');
  // RM-1: the kitchen-garden back gate (a gap in the garden's east fence; the gate swings open → hidden)
  const rm1W = posW(PL.rm1);
  const rm1Y = groundY(rm1W.X, rm1W.Z);
  const rm1Mesh = pieceMesh('gate_green', 'shire-rm1-gate');
  rm1Mesh.position.set(rm1W.X, rm1Y - 0.04, rm1W.Z);
  rm1Mesh.rotation.y = -90 * D2R;
  let rm1Col = W.opened.rm1 ? null : boxCollider(rm1W.X, rm1Y + 0.75, rm1W.Z, 0.1, 0.8, 1.1, 0, 'rm1-gate');
  const rm1Open = () => {
    rm1Mesh.rotation.y = -90 * D2R + 1.9;
    rm1Mesh.position.z += 0.85;
    rm1Mesh.position.x += 0.65;
  };
  if (W.opened.rm1) rm1Open();
  // RM-2: the sluice plank over the Water (raised on the north side until lowered from the south bank)
  const rm2W = posW(PL.rm2);
  const plank = plankMesh(10.5, 1.3, 0.16, '#6b5236', 'shire-rm2-plank');
  const leverW = posW(PL.rm2Lever);
  const lever = pieceMesh('signpost', 'shire-rm2-winch');
  lever.position.set(leverW.X, groundY(leverW.X, leverW.Z) - 0.04, leverW.Z);
  let rm2Col = null;
  // W-69: the plank's ends hung over the Water's bed (the banks are 6–8 m away): two ramp planks from the banks up to
  // its deck (shown and colliding with the plank down); the river walls (rivers.js) open their RM-2 piece then
  const ramps = [];
  function placeRamps() {
    if (ramps.length) return;
    const deck = RM2_WALK.deck;
    for (const [far, near] of [[RM2_WALK.south, RM2_WALK.plank[0]], [RM2_WALK.north, RM2_WALK.plank[1]]]) {
      const h = mapGround(RM2_WALK.x, far) + 0.02;
      const len = Math.abs(near - far);
      const m = plankMesh(Math.hypot(len, deck - h), 1.3, 0.16, '#5e4a32', 'shire-rm2-ramp');
      const W0 = posW([RM2_WALK.x, (far + near) / 2]);
      m.position.set(W0.X, (h + deck) / 2 - 0.08, W0.Z);
      // (the box runs along world Z = −y: its far end lower)
      m.rotation.set((far < near ? 1 : -1) * Math.atan2(deck - h, len), 0, 0);
      m.updateMatrixWorld(true);
      const col = phys.statics.addTriangles(rampTris(far, h, near, deck), { cat: CAT.SOLID, name: 'rm2-ramp' });
      ramps.push({ m, col });
    }
  }
  function placePlank(down) {
    const top = 9.0;
    ctx.shireRivers?.setOpen('rm2', !!down);
    if (down) {
      plank.position.set(rm2W.X, top, rm2W.Z);
      plank.rotation.set(0, 0, 0);
      if (!rm2Col) rm2Col = boxCollider(rm2W.X, top - 0.05, rm2W.Z, 0.65, 0.1, 5.25, 0, 'rm2-plank');
      placeRamps();
    } else {
      plank.position.set(rm2W.X, top + 4.2, rm2W.Z - 4.9);
      plank.rotation.set(-1.45, 0, 0);
    }
  }
  placePlank(!!W.opened.rm2);
  plank.updateMatrixWorld(true);

  // --- the Rider (W-25, passive, placed by the script) ------------------------------------------------------------------
  let rider = null;
  try {
    const pk = posW(PL.riderPark.at);
    rider = await actors.spawnEnemy('rider', {
      x: pk.X, z: pk.Z, yaw: yawOfHeading(PL.riderPark.yaw), ownHorse: false, ownCloak: true,
      route: [[pk.X, pk.Z], [pk.X + 2, pk.Z]],
      allowed: () => true,
      night: () => true,
    });
    if (rider.brain) rider.brain.passive = true;
    rider.root.visible = false;
  } catch (e) {
    console.warn('shire: the Rider was not spawned', e);
  }
  let riderAt = 'park';
  function placeRider(where) {
    if (!rider) return;
    riderAt = where;
    const spot = where === 'door' ? PL.riderDoor : where === 'gate' ? PL.riderGate : where === 'gaffer' ? PL.riderGaffer : PL.riderPark;
    const w = posW(spot.at);
    rider.teleport(w.X, w.Z, yawOfHeading(spot.yaw));
    rider.spawn = { x: w.X, z: w.Z, yaw: yawOfHeading(spot.yaw) };
    rider.root.visible = where !== 'park';
    if (rider.brain) {
      rider.brain.passive = true;
      rider.brain.state = 'idle';
      rider.brain.target = null;
    }
  }
  const cue = (c) => {
    if (!rider) return;
    ctx.bus.emit('rider:cue', { id: rider.fighter?.id, cue: c, frame: R.frame, x: rider.actor.x, y: rider.actor.y, z: rider.actor.z, value: 1 });
  };

  // --- Lotho's men at the mill (ME-01, ME-02) ------------------------------------------------------------------------
  const men = new Map(); // id → enemy
  async function spawnMen() {
    for (const m of MILL_MEN) {
      const old = men.get(m.id);
      if (old && actors.enemies.includes(old)) actors.despawn(old);
      men.delete(m.id);
      if (W.cleared || W.stage === 'done') continue; // (W-42: after the prologue the M04 crew is the director's P-H1)
      const w = posW(m.at);
      const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(m.yaw), band: 'lotho', wind: { x: 1, z: 0 } }); // (W-40b: + the hound)
      e.shireId = m.id;
      men.set(m.id, e);
    }
  }
  await spawnMen();

  // --- stages ---------------------------------------------------------------------------------------------------------
  function setStage(s) {
    if (W.stage === s) return;
    // W-64: the safety net — the house is never left without the pack (the study needs it first; a QA / debug jump)
    if (!W.got.pack && stageIdx(s) > stageIdx('house')) takePack(LINES.packAuto);
    W.stage = s;
    R.stageAt = R.frame;
    save();
    ctx.bus.emit('shire:stage', { stage: s, frame: R.frame });
  }
  function placeForStage() {
    const s = W.stage;
    if (s === 'rider' || s === 'escape') placeRider('door');
    else if (s === 'outside') placeRider('gate');
    else if (s === 'gaffer') placeRider('gaffer');
    else placeRider('park');
  }
  placeForStage();
  // the knives and the flask are in the pack until the hero picks it up (a new run in Bag End)
  function packGone() {
    hf.flask = 0;
    if (hf.throwStock) hf.throwStock.thrKnife = 0;
  }
  // W-64: the EMPTY start — until the pack is picked up the hero carries nothing (start-kit.js: the save's equipment,
  // owned pieces and the pack's counters wait in W.packKit). The fighter's hands are the player sheet's (the Shire does
  // not drive them from the save): they are emptied here (the W-27a boss strip's way) and given back with the pack.
  const HANDS0 = { main: hf.main?.id ?? null, off: (hf.off ?? hf.offStowed)?.id ?? null, torchState: hf.torchState, gripTwo: !!hf.gripTwo };
  let handsEmpty = false;
  function emptyHands() {
    handsEmpty = true;
    equip(hf, null, null);
    hf.gripTwo = false;
    hf.torchState = 'none';
    Promise.resolve(hero.setWeapons?.(null, null)).catch((err) => console.warn('prologue: empty hands', err));
  }
  function giveHands() {
    if (!handsEmpty) return;
    handsEmpty = false;
    hf.torchState = HANDS0.torchState;
    hf.gripTwo = HANDS0.gripTwo;
    equip(hf, HANDS0.main, HANDS0.off);
    Promise.resolve(hero.setWeapons?.(HANDS0.main, HANDS0.off)).catch((err) => console.warn('prologue: hands back', err));
  }
  /** The pack picked up (the chest, or the safety net when the house is left without it): the whole kit back. */
  function takePack(line = LINES.pack) {
    W.got.pack = true;
    restoreKit(state, W);
    giveHands();
    campaign.applyHero(false);
    hf.flask = hero.flaskMax ?? hf.flask;
    ctx.combat?.throws?.refill(hf);
    toast(line);
    save();
  }
  // (a stripped record whose pack counts as picked — a QA `&stage=` jump past the house: the kit back at once)
  if (W.got.pack && kitWaiting(W)) {
    restoreKit(state, W);
    campaign.applyHero(true);
    save();
  }
  if (stripKit(state, W)) {
    campaign.applyHero(true);
    save();
  }
  if (kitWaiting(W)) emptyHands();
  // W-64: without the torch Bag End's rooms went black around the hero (the torch was the house's light before the
  // hearth): while his hands are empty a soft warm fill follows him [értelmezés: the house's candle-light] — a local
  // light (a uniform: no program), the torch's place in the light budget, no flare of its own; gone with the pack
  const FILL = Object.freeze({ color: 0xffc98a, intensity: 0.6, radius: 7, lift: 1.7 });
  let fill = handsEmpty && atmos?.lights ? atmos.lights.add({ position: [hero.actor.x, hero.actor.y + FILL.lift, hero.actor.z], color: FILL.color, intensity: FILL.intensity, radius: FILL.radius, flicker: 0.03, glow: 0, kind: 'fill' }) : null;
  function stepFill() {
    if (!fill) return;
    if (!handsEmpty) {
      fill.remove();
      fill = null;
      return;
    }
    fill.setPosition(hero.actor.x, hero.actor.y + FILL.lift, hero.actor.z);
  }
  if (!W.got.pack && stageIdx(W.stage) <= stageIdx('house')) packGone();

  /** Caught by the Rider ("rettegés"): the stage's restart (R1: TM-1 / the guest room; R1b: the Hill's back). */
  async function caught() {
    if (R.busy) return;
    R.busy = true;
    stats.caught++;
    R.caughtAt = R.frame;
    cue('found');
    hud.banner?.(LINES.caught);
    toast(LINES.caught, 160);
    await new Promise((r) => setTimeout(r, ctx.qa ? 50 : 900));
    let at = null;
    if (W.stage === 'gaffer' || W.stage === 'outside') {
      const c = posW(PL.windowOut.at);
      at = { x: c.X, z: c.Z, yaw: yawOfHeading(PL.windowOut.yaw) };
      W.stage = 'outside';
    } else {
      W.stage = 'rider';
    }
    await restAndReset('caught', at);
    R.busy = false;
  }

  // --- the interactions ----------------------------------------------------------------------------------------------
  const giveItem = (id, n) => {
    state.items[id] = (state.items[id] ?? 0) + n;
  };
  const inters = [
    { id: 'pack', at: PL.pack, prompt: PROMPTS.pack, when: () => !W.got.pack, use: () => takePack() },
    { id: 'hearth', at: PL.hearth, r: 2.2, prompt: PROMPTS.hearth, when: () => !W.got.hearth, use() {
      W.got.hearth = true;
      if (!state.world.litFires.includes('TM-1')) state.world.litFires.push('TM-1');
      state.world.lastFire = 'TM-1';
      env.hearthLit = true;
      toast(LINES.hearthLit, 300);
    } },
    { id: 'rest', at: PL.hearth, r: 2.2, prompt: PROMPTS.rest, when: () => W.got.hearth && (W.stage === 'house' || stageIdx(W.stage) >= stageIdx('outside')) && hf.alive, use() {
      state.world.lastFire = 'TM-1';
      restAndReset('rest');
    } },
    { id: 'staff', at: PL.staff, prompt: PROMPTS.staff, when: () => !W.got.staff, use() {
      W.got.staff = true;
      S.giveLoot(state, { id: 'wanderer-staff', n: 1 });
      toast(LINES.staff);
    } },
    { id: 'pantry', at: PL.pantry, prompt: PROMPTS.pantry, when: () => !W.got.pantry, use() {
      W.got.pantry = true;
      S.giveLoot(state, { id: 'honeyBread', n: 2 });
      giveItem('seedCake', 1);
      toast(LINES.pantry);
    } },
    // W-64: Bilbo's package starts the Rider — only once the hero has his gear (an info line until then)
    { id: 'studyLater', at: PL.study, prompt: LINES.studyNeedsPack, when: () => !W.got.cloak && W.stage === 'house' && !W.got.pack, use() {} },
    { id: 'study', at: PL.study, prompt: PROMPTS.study, when: () => !W.got.cloak && W.stage === 'house' && !!W.got.pack, use() {
      W.got.cloak = true;
      S.giveLoot(state, { id: 'bilbo-cloak', n: 1 });
      S.equipArmour(state, 'cloak', 'bilbo-cloak');
      giveItem('firework', 1);
      campaign.applyHero(false);
      toast(LINES.cloak, 260);
      startRider();
    } },
    { id: 'window', at: PL.window, prompt: PROMPTS.window, when: () => insideBagEnd() && (W.stage === 'escape' || W.got.window), use: () => exitWindow() },
    { id: 'rm1', at: PL.rm1, r: 1.8, prompt: PROMPTS.rm1, when: () => !W.opened.rm1, use() {
      if (hero.actor.x > posW(PL.rm1).X) {
        toast(LINES.rm1Closed, 140);
        return;
      }
      W.opened.rm1 = true;
      if (rm1Col) phys.statics.remove(rm1Col);
      rm1Col = null;
      rm1Open();
      toast(LINES.rm1);
    } },
    { id: 'mt1', at: PL.mt1, r: 1.8, prompt: PROMPTS.mt1, when: () => !W.got.mt1, use() {
      W.got.mt1 = true;
      giveItem('firework', 1);
      S.giveLoot(state, { id: 'copper-oak-ring', n: 1 });
      campaign.applyHero(false);
      toast(LINES.mt1, 260);
    } },
    { id: 'millDoor', at: [PL.millDoor[0], PL.millDoor[1] - 0.9], r: 1.8, prompt: PROMPTS.millDoor, when: () => !W.opened.mill, use() {
      if (!W.got.millKey) {
        toast(LINES.millLocked, 140);
        return;
      }
      W.opened.mill = true;
      if (millLock) phys.statics.remove(millLock);
      millLock = null;
      toast(LINES.millOpen);
    } },
    { id: 'mt2', at: PL.mt2, prompt: PROMPTS.mt2, when: () => !W.got.mt2 && W.opened.mill, use() {
      W.got.mt2 = true;
      state.treasure += 80;
      S.giveLoot(state, { id: 'smithIron', n: 1 });
      toast(LINES.mt2);
    } },
    { id: 'rm2', at: PL.rm2Lever, r: 2.0, prompt: PROMPTS.rm2, when: () => !W.opened.rm2, use() {
      W.opened.rm2 = true;
      placePlank(true);
      toast(LINES.rm2);
    } },
  ];
  for (const it of inters) it.r ??= PR.pickup;

  /** The nearest usable interaction within its reach (null). */
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const d = distTo(it.at);
      if (d <= it.r && d < bd && Math.abs(groundY(posW(it.at).X, posW(it.at).Z, hero.actor.y) - hero.actor.y) < 1.6) {
        bd = d;
        best = it;
      }
    }
    return best;
  }
  function showPrompt(it) {
    if (it === R.prompt) return;
    if (it) text.show('hint', it.prompt);
    else if (R.prompt && text.slots?.hint?.text === R.prompt.prompt) text.hide('hint');
    R.prompt = it;
  }

  // --- the intro cards -------------------------------------------------------------------------------------------------
  let introIdx = -1;
  let introAt = 0;
  const glyph = (cmd) => (ctx.input?.glyph ? ctx.input.glyph(cmd, 0) || '' : '');
  function drawIntro() {
    const c = INTRO[introIdx];
    introEl.innerHTML = `<div class="c"><h2>${c.title}</h2><p>${c.body}</p><div class="keys"><span class="g">${glyph('interact')}</span>tovább · ${introIdx + 1} / ${INTRO.length}</div></div>`;
    introEl.hidden = false;
  }
  function startIntro() {
    introIdx = 0;
    introAt = R.frame;
    drawIntro();
    tut.setVisible(false);
  }
  function endIntro() {
    introIdx = -1;
    introEl.hidden = true;
    tut.setVisible(true);
    setStage('house');
    toast(LINES.start, 260);
    tut.offer('move');
    tut.offer('interact');
  }
  const offDevice = ctx.bus.on('input:device', () => {
    if (introIdx >= 0) drawIntro();
  });

  // --- the script ------------------------------------------------------------------------------------------------------
  function startRider() {
    setStage('rider');
    R.sniffs = 0;
    R.sniffAt = R.frame + 150;
    toast(LINES.silence, 220);
    placeRider('door');
    tut.offer('crouch');
    tut.offer('hide');
  }
  async function exitWindow() {
    if (R.busy) return;
    R.busy = true;
    stats.windowExits++;
    setFade(true);
    await new Promise((r) => setTimeout(r, ctx.qa ? 80 : 500));
    const w = posW(PL.windowOut.at);
    hero.teleport(w.X, w.Z, yawOfHeading(PL.windowOut.yaw));
    o.rig.snap();
    W.got.window = true;
    env.outside = true;
    W.checkpoint = PL.windowOut.at.slice();
    if (stageIdx(W.stage) < stageIdx('outside')) {
      setStage('outside');
      placeRider('gate');
      toast(LINES.window, 160);
      setTimeout(() => toast(LINES.gate, 300), ctx.qa ? 10 : 2600);
    } else toast(LINES.window, 140);
    setFade(false);
    save();
    R.busy = false;
  }
  function seenByRider() {
    if (!rider || riderAt !== 'gaffer' || hf.hidden) return false;
    const dx = hero.actor.x - rider.actor.x;
    const dz = hero.actor.z - rider.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < PR.r1bSee) return true;
    if (hero.crouch?.on || d > PR.r1bCone) return false;
    // his facing (actor yaw 0 faces +Z) and the 110° cone
    const fx = Math.sin(rider.actor.yaw);
    const fz = Math.cos(rider.actor.yaw);
    return (dx * fx + dz * fz) / Math.max(1e-3, d) > Math.cos(55 * D2R);
  }

  function stepScript(frame) {
    const s = W.stage;
    if (s === 'rider') {
      if (frame >= R.sniffAt) {
        R.sniffs++;
        stats.sniffs++;
        R.sniffAt = frame + PR.sniffEvery;
        cue('sniff');
        toast(R.sniffs === 2 ? `${LINES.sniff} ${LINES.zsakos}` : R.sniffs === 1 ? `${LINES.sniff} ${LINES.hide}` : LINES.sniff, 150);
        // the first sniff is the warning; at the 2nd and 3rd an un-hidden hero inside is found
        if (R.sniffs >= 2 && insideBagEnd() && !hf.hidden) {
          caught();
          return;
        }
        if (R.sniffs >= PR.sniffs) {
          setStage('escape');
          R.forceAt = frame;
          toast(`${LINES.cloakSmell} ${LINES.force}`, 300);
          tut.offer('window');
        }
      }
    } else if (s === 'escape') {
      if ((frame - R.forceAt) % 240 === 120) {
        cue('signal');
        hud.notice?.('Dörömbölés a kerek ajtón…');
      }
      if (frame - R.forceAt > PR.forceFrames && insideBagEnd()) caught();
    } else if (s === 'outside') {
      // The east flank is the intended way down; a hero who reached the Hill's foot some other way (the west side,
      // straight down through the gardens, or already at the Water) must not leave the stage stuck: below the Hill's
      // back (map y < 594, the M02 zone's south edge) the stage advances too, with a short grace from the Rider's eye.
      const flank = distTo(PL.eastFlank) < 16 || (heroMap().x > 186 && heroMap().y < 612 && heroMap().y > 590);
      const below = heroMap().y < 594;
      if (flank || below) {
        if (!flank) R.graceUntil = frame + 180;
        setStage('gaffer');
        placeRider('gaffer');
        R.talkAt = frame;
        R.talkIdx = 0;
        toast(LINES.gaffer, 260);
        tut.offer('sneak');
      }
    } else if (s === 'gaffer') {
      const d = rider ? Math.hypot(hero.actor.x - rider.actor.x, hero.actor.z - rider.actor.z) : 99;
      if (d < 45 && frame - R.talkAt > 240 + R.talkIdx * 360 && R.talkIdx < LINES.gafferTalk.length) {
        text.show('sub', LINES.gafferTalk[R.talkIdx++], { frames: 240 });
        toast(LINES.gafferTalk[R.talkIdx - 1], 200);
      }
      if (frame - R.lastCheck >= 6 && frame >= (R.graceUntil ?? 0)) {
        R.lastCheck = frame;
        if (seenByRider()) {
          caught();
          return;
        }
      }
      if (heroMap().y < 556 || frame - R.talkAt > PR.r1bTalkFrames) {
        env.pastGaffer = true;
        placeRider('park');
        cue('flee');
        toast(LINES.riderGone, 260);
        setStage('mill');
      }
    } else if (s === 'mill') {
      if (!R.millSeen && distTo(PL.yard) < PR.millNear) {
        R.millSeen = true;
        toast(LINES.millSeen, 220);
        tut.offer('lockOn');
        tut.offer('roll');
        tut.offer('attack');
      }
      // A man of the crew who died outside campaign.onKill (an ally's / a W-65 group's / an environment kill) or is gone
      // from the actor list counts as down too; the stage must never wait on a death it was not told about.
      if (!W.cleared && frame % 30 === 0) {
        for (const m of MILL_MEN) {
          if (W.millMen[m.id]) continue;
          const e = men.get(m.id);
          if (e && (!e.fighter?.alive || !actors.enemies.includes(e))) onKill({ shireId: m.id });
        }
        // the objective names the two men: the hound is not required for K1 (it may still be roaming)
        if (!W.cleared && MILL_MEN.filter((m) => m.type !== 'hound').every((m) => W.millMen[m.id])) {
          W.cleared = true;
          campaign.crossGate('k1');
          setTimeout(() => toast(LINES.millDone, 200), ctx.qa ? 20 : 3200);
          save();
        }
      }
      if (W.cleared) setStage('bridge');
    } else if (s === 'bridge') {
      if (distTo(PL.bridgeEnd) < PR.endR) {
        setStage('done');
        // W-42: the story's time (time-story.js: Éj I → Hajnal); without it the old direct dawn
        if (!o.timeStory?.event('bridge')) atmos.time.set('dawn', 40, 'shire-prologue');
        interiors.setMoon(0);
        hud.banner?.('Hajnalodik', true, 'big');
        toast(`${LINES.end}\n${LINES.endNote}`, 420);
      }
    }
  }

  // --- the bus: the tutorial's counters --------------------------------------------------------------------------------
  const offs = [];
  offs.push(ctx.bus.on('combat:phase', (e) => {
    if (e.id !== hf.id) return;
    if (e.phase === 'startup' || e.phase === 'active') {
      if (hf.act?.kind === 'roll' || e.kind === 'roll') env.rolled++;
    }
  }));
  let lastAct = null;

  // --- kills (campaign.onKill) -----------------------------------------------------------------------------------------
  function onKill(e) {
    const m = e && e.shireId ? MILL_MEN.find((x) => x.id === e.shireId) : null;
    if (!m) return;
    W.millMen[m.id] = true;
    if (m.drop?.lampOil) {
      giveItem('lampOil', m.drop.lampOil);
      toast(LINES.lampOil, 140);
    }
    if (m.drop?.millKey) {
      W.got.millKey = true;
      setTimeout(() => toast(LINES.millKey, 220), ctx.qa ? 10 : 1500);
    }
    if (MILL_MEN.every((x) => W.millMen[x.id])) {
      W.cleared = true;
      campaign.crossGate('k1');
      setTimeout(() => toast(LINES.millDone, 200), ctx.qa ? 20 : 3200);
    }
    save();
  }

  // --- start ------------------------------------------------------------------------------------------------------------
  let started = false;
  function start(frame) {
    started = true;
    R.frame = frame;
    R.stageAt = frame;
    if (W.stage === 'intro') {
      if (Q.get('intro') === '0') endIntro();
      else startIntro();
    } else {
      if (stageIdx(W.stage) <= stageIdx('house')) {
        tut.offer('move');
        tut.offer('interact');
      }
      if (W.stage === 'rider') startRider();
      // (W-63: the caption names where the save resumes — not Bag End when it stands at another fire)
      if (isNew === false && W.stage !== 'house') {
        const line = restartLine(W.stage, campaign.currentFire());
        if (line) toast(line, 160);
      }
    }
    // a loaded run stands at its lantern or its checkpoint (before TM-1: the guest room)
    if (!isNew || Q.get('stage')) {
      const fid = campaign.currentFire();
      if (stageIdx(W.stage) >= stageIdx('outside') && W.checkpoint && !fid) o.restAndReset('caught', (() => {
        const c = posW(W.checkpoint);
        return { x: c.X, z: c.Z, yaw: 0 };
      })());
      else if (fid && stageIdx(W.stage) >= stageIdx('outside')) {
        const f = o.fires[fid];
        // (W-40b: a fire far from Bag End — TM-2 — streams its tiles in first: placeHero flushes behind the fade)
        if (o.placeHero) o.placeHero(f.x, f.z, f.yaw);
        else {
          hero.teleport(f.x, f.z, f.yaw);
          o.rig.snap();
        }
      }
    }
    const at = Q.get('at') ? Q.get('at').split(',').map(Number) : null;
    if (at && at.length >= 2 && at.every(Number.isFinite)) {
      const w = posW(at);
      if (o.placeHero) o.placeHero(w.X, w.Z, yawOfHeading(at[2] ?? 0));
      else {
        hero.teleport(w.X, w.Z, yawOfHeading(at[2] ?? 0));
        o.rig.snap();
      }
    }
  }

  let lastX = null;
  let lastZ = null;
  const api = {
    /** W-40b: the objective after the prologue (bywater.js sets it). */
    objectiveHook: null,
    /** W-63: the objective line's current text (the map's main-objective label). */
    objectiveText: () => objective(),
    W,
    R,
    stats,
    env,
    inters,
    get rider() {
      return rider;
    },
    get riderAt() {
      return riderAt;
    },
    men,
    plank,
    onKill,
    caught,
    exitWindow,
    placeRider,
    setStage,
    nearest,
    /** QA: the intro's next card (or its end). */
    nextCard() {
      if (introIdx < 0) return;
      if (++introIdx >= INTRO.length) endIntro();
      else {
        introAt = R.frame;
        drawIntro();
      }
    },
    get introCard() {
      return introIdx;
    },
    /** QA only (`?qa=1`): the mill men die where they stand (the real fight is the gamepad QA's). */
    qaKillMen() {
      if (!ctx.qa) return 0;
      let n = 0;
      for (const e of men.values()) {
        if (!e.fighter.alive) continue;
        e.fighter.hp = 0;
        startDeath(e.fighter, R.frame);
        n++;
      }
      return n;
    },
    /** W-64 (QA): is the kit still in the pack / are the fighter's hands emptied? */
    get kitWaiting() {
      return kitWaiting(W);
    },
    get handsEmpty() {
      return handsEmpty;
    },
    /** W-64 (QA): the empty-handed hero's fill light (null once the pack is taken). */
    get fill() {
      return fill;
    },
    takePack,
    debug: () => ({ stage: W.stage, got: { ...W.got }, opened: { ...W.opened }, millMen: { ...W.millMen }, cleared: !!W.cleared, riderAt, sniffs: R.sniffs, prompt: R.prompt?.id || null, intro: introIdx, objective: objKey, stats: { ...stats }, env: { ...env } }),
    /** After a respawn (the area's restAndReset): the stage's own reset — the mill men back, the Rider's place. */
    async onReset(reason) {
      stats.restarts++;
      if (reason === 'caught' && W.stage === 'rider') {
        R.sniffs = 0;
        R.sniffAt = R.frame + 240;
        toast(LINES.restart, 160);
      }
      if (reason === 'caught' && W.stage === 'outside') toast(LINES.restartHill, 160);
      if (reason !== 'caught' && !W.cleared) await spawnMen();
      placeForStage();
      if (W.stage === 'rider') R.sniffAt = R.frame + 240;
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      if (!started) start(frame);
      ensureCover();
      // the intro: the interact button (or 12 s) turns the card
      if (introIdx >= 0) {
        if (intent?.cmd.interact || frame - introAt > 60 * 12) api.nextCard();
        return;
      }
      // the tutorial's environment
      if (lastX !== null) env.moved += Math.hypot(hero.actor.x - lastX, hero.actor.z - lastZ);
      lastX = hero.actor.x;
      lastZ = hero.actor.z;
      env.crouched = env.crouched || !!hero.crouch?.on;
      env.hidden = !!hf.hidden;
      env.locked = env.locked || !!ctx.combat?.lockTargetOf?.(hf);
      const ak = hf.act?.kind || null;
      if (ak !== lastAct) {
        if (ak === 'roll') env.rolled++;
        if (ak === 'attack' || ak === 'light' || ak === 'heavy') env.attacked++;
        lastAct = ak;
      }
      env.hearthLit = env.hearthLit || !!W.got.hearth;
      stepFill();
      // W-64: no knives before the pack (a rest at TM-1 refills the fighter's stock)
      if (!W.got.pack && hf.throwStock?.thrKnife) hf.throwStock.thrKnife = 0;
      env.outside = env.outside || stageIdx(W.stage) >= stageIdx('outside');
      tut.step(frame, env);
      if (!R.busy && hf.alive) stepScript(frame);
      // the interactions (the campaign's pile / menu first)
      const it = consumed || R.busy || !hf.alive ? null : nearest();
      showPrompt(it);
      if (it && intent?.cmd.interact) {
        stats.used++;
        env.used++;
        it.use();
        save();
        showPrompt(null);
      }
      // MT-1's lead: the dug earth and the squirrel (TERV-2 3.7) once within 7 m
      if (!R.mt1Hinted && !W.got.mt1 && distTo(PL.mt1) < 7) {
        R.mt1Hinted = true;
        hud.notice?.(LINES.mt1Hint);
      }
      if (frame % 10 === 0) writeObjective();
    },
    render() {},
    renderLate() {},
    dispose() {
      offDevice();
      for (const f of offs) f();
      unregisterHide?.();
      fill?.remove();
      objEl.remove();
      introEl.remove();
    },
  };
  return api;
}
