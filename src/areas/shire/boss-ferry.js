// W-43a: the Shire's main boss, "a komp Lovasa" — the arena at the western landing of the Bucklebury Ferry (TERV-2 6.2),
// the intro (6.3), phase 1 (6.4; the AI: src/actors/ai/rider-boss.js), the lantern posts, the ferry house, the restart
// at the milestone (6.1 "Újrakezdés"). Data and rules: ferry-data.js (pure; the node QA reads it).
//
// M12–M14 (the causeway, the crossing, the far landing) are W-40f's: this module builds what the fight needs ON TOP of
// the baked background slope of tx 17–18 — kit-shire pieces merged into one mesh (the stage, the lantern posts, the
// milestone, the willows, the reeds), the ferry house (its own mesh: a 3/4-camera `wall` occluder) and the ferry (its
// own mesh: W-40f / W-43b move it), the river's surface, the edge walls, the colliders of the pieces — and runs when
//   - the page is the test entry `index.html?area=shire&boss=ferry` (the hero is put at the milestone; a misty night;
//     the save is a COPY in memory — campaign.js), or
//   - W-40f has built M13 (population.js ZONES.M13.built) — then W-40f brings the hero down the causeway.
//
//   intro     once (state.world.shire.ferry.intro): the hero steps into the yard → ≤ 7 s, skippable (E / Y): the camera
//             turns to the stage, the crouched shape sniffs, rises, turns to him; L1's flame bends; the title banner
//   fight     the boss bar (W-21 'boss:bar'), the lit lantern circles (5 m: src/actors/rider/fear.js wards, −20 / s; the
//             Rider waits outside), the ferry (8 s → he hauls it in), the house's door (too low for him), the marsh
//             (wading × 0.6 — he never steps in), the reed beds (a cover)
//   restart   the hero falls: he wakes at the milestone (70 m, his own gear — area.js restAndReset(…, respawnAt()));
//             the Rider is back on the stage with the life he had when the fight began (6.1), no intro the second time
//   phase 2   W-43b (TERV-2 6.5; the AI src/actors/bosses/rider-boss-p2.js): the horse out of the mist at 65 %, the charges,
//             the mist ring, the black breath (fx: src/fx/rider-boss-fx.js), the lantern TOPPLING (the post falls — L1 /
//             L2 are their own meshes — its light onto a burning puddle 3 s, 40 / s fire to the hero AND him), the
//             RELIGHT ({interact} at a fallen post with a torch or lamp oil: 60 f, at most 2× a post), the house's wall
//             rammed (the door no shelter any more in phase 2)
//   withdraw  30 %: north up the causeway at a gallop into the mist; the save (ferry-data.js retreatSave), the reward
//             (TERV-2 3.8: 600 xp, the ferry lantern, 2 smith's iron, 120 treasure), the free time cycle
//             (timeStory.startFree); the crossing (W-40f ferry.js) opens — its closing picture is the canon shape
//   return    TERV-2 6.6: once the hero is back (a rest / a wait / a travel / a later session) and the free cycle's night
//             comes, the Rider waits in the saddle on the causeway's foot (RETURN) with the life he kept; L1–L3 burn again;
//             the fight starts in phase 2 and goes to the end. The full defeat: he dissolves, the empty cloak (kept in the
//             save and laid again on every later load), the horse runs; ferry-data.js defeatSave; the kill's own reward
//             (campaign.js: 900 xp, 200 treasure) + the broken hilt (items.riderHilt)
//
// SAVE (additive, optional, no version bump): state.world.shire.ferry = { intro, oil, tries } (ferry-data.js newFerry)
// + W-43b's optional { fate, retreatLife, back, reward1, reward2, cloak } and world.shireRiderLife / Retreated / Defeated
// (the rules: ferry-data.js "W-43b: the save"). Test entry: `&ferry=retreated` (the return at night), `&ferry=defeated`,
// `&phase=2` (the first fight from 60 %: the transition at once).
//
// W-40f hooks (the fight itself unchanged): with M14 built (`o.world6`) the edge walls and the river surface are the
// W-40f world's (causeway-data.js WALLS, ferry.js's river); `api.raft` lets ferry.js move the raft (its mesh, its L3
// light, its colliders) for the crossing. W-43b: the W-40f flag world.shire.crossing.freed still reads as the
// withdrawal (ferry-data.js riderFate / legacyFate).
import * as THREE from 'three';
import { getLockOn } from '../../camera/lockon.js';
import { getFear } from '../../actors/rider/fear.js';
import { startDeath } from '../../combat/actions.js';
import * as PS from '../../progression/state.js';
import { takenDamage } from '../../combat/damage.js';
import { createRiderBossFx } from '../../fx/rider-boss-fx.js';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { createInteractions, frameOf, boxCollider } from './marish-lib.js';
import {
  ARENA_AXIS, CAMERA, CAUSEWAY, defeatSave, FIGHT, firstLife, HOUSE, HOUSE_FRONT, inDoor, INTRO, inLantern, inRect, inReeds, JETTY, LANTERN, LANTERNS,
  legacyFate, LEVEL, LINES, MILESTONE, newFerry, onRaft, PUDDLE, RAFT, REED_STEP, REEDS, retreatSave, RETURN, returnDue, RIDER_START, riderFate,
  RIVER, riderMay, ROAD, RUN_UPS, solidAt, startLife, WADE, wadeAt, WALLS, WILLOWS, YARD,
} from './ferry-data.js';

const D2R = Math.PI / 180;
/** A deterministic hash of two numbers → [0, 1). */
const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export async function createBossFerry(ctx, o) {
  const { scene, kit, atmos, actors, hero, campaign, text, hud, phys, rig, groundY, mapGround, yawOfHeading, grass } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.ferry && typeof W.ferry === 'object' ? W.ferry : (W.ferry = newFerry());
  for (const [k, v] of Object.entries(newFerry())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const R = { mode: 'idle', boss: null, intro: null, rise: -1, bar: false, slowed: 0, wading: false, startLife: 0, fightLife: 0, lifeKind: null, restarts: 0, gone: false, defeated: false, frame: 0, lastHaul: -1, back: false, backArmed: false, spawning: false, houseDown: false, relight: null, puddles: [], cloak: null };
  const stats = { spawns: 0, intros: 0, skips: 0, restarts: 0, haulJolts: 0, slowedFrames: 0, lights: 0, bareLights: 0, lightFail: 0, tris: 0, colliders: 0, walls: 0, reeds: 0, topples: 0, relights: 0, rams: 0, burnHero: 0, burnBoss: 0, backs: 0, rewards: 0 };
  // W-43b: an older save with only the W-40f flag → the withdrawal's fields (once); the test entry's states
  if (legacyFate(state.world)) campaign.prog.save();
  if (Q.get('boss') === 'ferry' && riderFate(state.world) === 'none') {
    if (Q.get('ferry') === 'retreated') {
      retreatSave(state.world, Math.round(1400 * 0.3), 1400);
      G.intro = true;
    } else if (Q.get('ferry') === 'defeated') {
      defeatSave(state.world, [RETURN.at[0], RETURN.at[1] + 4, mapGround(RETURN.at[0], RETURN.at[1] + 4), 0.3]);
      G.intro = true;
    }
  }
  const fate = () => riderFate(state.world);
  R.backArmed = fate() === 'retreated'; // (withdrawn in an earlier session: the next night he waits)
  const tsNow = () => o.timeStory || null;
  const returnNow = () => R.backArmed && returnDue(fate(), tsNow()?.story, tsNow()?.isNight?.());
  const statics = [];
  const meshes = [];
  let api = null; // (the module's api: assigned at the end; the W-43b helpers use its setLantern)

  // --- the pieces: kit-shire LOD0, merged into one mesh (+ the house and the ferry on their own) ------------------------
  const pieceOf = (id) => {
    for (const k of kit?.kits?.values?.() || []) {
      const p = k.pieces.get(id);
      if (p) return p;
    }
    return null;
  };
  /** The lowest ground under a footprint (no edge hangs in the air on the slope). */
  const groundUnder = (x, y, r) => {
    let g = mapGround(x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g = Math.min(g, mapGround(x + dx * r, y + dy * r));
    return g;
  };
  function transformed(p, x, y, Y, yawDeg, s = 1) {
    const L = p.lods[0];
    const rot = -yawDeg * D2R;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const n = L.pos.length / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const px = L.pos[i * 3] * s;
      const py = L.pos[i * 3 + 1] * s;
      const pz = L.pos[i * 3 + 2] * s;
      pos[i * 3] = x + px * c + pz * sn;
      pos[i * 3 + 1] = Y + py;
      pos[i * 3 + 2] = -y - px * sn + pz * c;
    }
    return { pos, col: L.col, glow: L.glow };
  }
  function meshOf(parts, name, { shadow = true, occluder = null } = {}) {
    if (!parts.length || !kit?.materials?.static) return null;
    let n = 0;
    for (const q of parts) n += q.pos.length;
    const pos = new Float32Array(n);
    const col = new Float32Array(n);
    const glow = new Float32Array(n / 3);
    let k = 0;
    for (const q of parts) {
      pos.set(q.pos, k);
      col.set(q.col, k);
      glow.set(q.glow, k / 3);
      k += q.pos.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    if (occluder) m.userData.occluder = occluder;
    scene.add(m);
    meshes.push(m);
    stats.tris += n / 9;
    return m;
  }
  /** The piece's collide boxes at a placement (oriented with the yaw; boxCollider frames). */
  function collide(p, x, y, Y, yawDeg, name, s = 1) {
    const rot = -yawDeg * D2R;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    // (piece local (px, pz) → map (x + c·px + sn·pz, y + sn·px − c·pz): the frame's u and v, b = pz)
    const F = frameOf([x, y, Y], [c, sn], [sn, -c]);
    for (const b of p.meta.collide || []) {
      statics.push(boxCollider(phys, F, [b.c[0] * s, b.c[1] * s, b.c[2] * s], [b.h[0] * s, b.h[1] * s, b.h[2] * s], name));
      stats.colliders++;
    }
  }
  const merged = [];
  const place = (id, x, y, Y, yawDeg, { s = 1, solid = true, into = merged } = {}) => {
    const p = pieceOf(id);
    if (!p) return null;
    into.push(transformed(p, x, y, Y, yawDeg, s));
    if (solid) collide(p, x, y, Y, yawDeg, `ferry-${id}`, s);
    return p;
  };
  // the stage (its deck at LEVEL.deck), the two lantern posts at its foot, the milestone
  place('ferry_jetty', (JETTY[0] + JETTY[2]) / 2, (JETTY[1] + JETTY[3]) / 2, LEVEL.deck, 0);
  const posts = [];
  const postMeshes = [];
  for (const L of LANTERNS) {
    if (!L.at) continue;
    const Y = groundUnder(L.at[0], L.at[1], 0.3);
    // (W-43b: each land post its own mesh, pivoted at its foot — it can fall)
    const parts = [];
    const p = place('lantern_post_ferry', L.at[0], L.at[1], Y, L.yaw, { into: parts });
    postMeshes.push([L, Y, parts]);
    const a = p?.meta.light || [0.55, 2.35, 0];
    const rot = -L.yaw * D2R;
    posts.push({ id: L.id, x: L.at[0] + a[0] * Math.cos(rot) + a[2] * Math.sin(rot), y: L.at[1] + a[0] * Math.sin(rot) - a[2] * Math.cos(rot), h: Y + a[1], on: true, fire: null, ward: null, land: true, base: [L.at[0], L.at[1], Y], mesh: null, relights: 0, fall: null, puddle: null });
  }
  place('milestone', MILESTONE.at[0], MILESTONE.at[1], groundUnder(MILESTONE.at[0], MILESTONE.at[1], 0.3) - 0.05, 200);
  for (const [x, y, id, h] of WILLOWS) place(id, x, y, mapGround(x, y) - 0.05, h);
  // the reed beds: a jittered grid (the clumps are a cover — registered below — and never block)
  for (const r of REEDS) {
    for (let y = r[1] + REED_STEP / 2; y < r[3]; y += REED_STEP) {
      for (let x = r[0] + REED_STEP / 2; x < r[2]; x += REED_STEP) {
        const jx = x + (hash(x, y) - 0.5) * REED_STEP * 0.7;
        const jy = y + (hash(y, x) - 0.5) * REED_STEP * 0.7;
        if (solidAt(jx, jy) || !inRect(r, jx, jy)) continue;
        place('reed_clump', jx, jy, mapGround(jx, jy) - 0.06, hash(jx, jy) * 360, { s: 0.85 + hash(jy, jx) * 0.3, solid: false });
        stats.reeds++;
      }
    }
  }
  meshOf(merged, 'ferry-arena');
  for (let i = 0; i < postMeshes.length; i++) {
    const [L, Y, parts] = postMeshes[i];
    const m = meshOf(parts, `ferry-post-${L.id}`);
    if (!m) continue;
    m.geometry.translate(-L.at[0], -Y, L.at[1]);
    m.geometry.computeBoundingSphere();
    m.position.set(L.at[0], Y, -L.at[1]);
    posts[i].mesh = m;
  }
  // the ferry house: its own mesh (the 3/4 camera fades it as a wall)
  const houseY = groundUnder(HOUSE.c[0], HOUSE.c[1], 2.4);
  const houseParts = [];
  place('ferry_house', HOUSE.c[0], HOUSE.c[1], houseY, HOUSE.yaw, { into: houseParts });
  const houseMesh = meshOf(houseParts, 'ferry-house', { occluder: 'wall' });
  if (houseMesh) {
    // (W-43b: pivoted at its middle — the ram makes it sag)
    houseMesh.geometry.translate(-HOUSE.c[0], -houseY, HOUSE.c[1]);
    houseMesh.geometry.computeBoundingSphere();
    houseMesh.position.set(HOUSE.c[0], houseY, -HOUSE.c[1]);
  }
  // the ferry: its own mesh at the water line (L3 is its lantern)
  const raftParts = [];
  const raftC = [(RAFT[0] + RAFT[2]) / 2, (RAFT[1] + RAFT[3]) / 2];
  const raftStatic0 = statics.length;
  const raftP = place('ferry_raft', raftC[0], raftC[1], LEVEL.water, 0, { into: raftParts });
  const raftStatics = statics.splice(raftStatic0); // (W-40f: the raft's own colliders — they move with it)
  const raftMesh = meshOf(raftParts, 'ferry-raft');
  {
    const a = raftP?.meta.light || [3.8, 2.15, 1.65];
    posts.push({ id: 'L3', x: raftC[0] + a[0], y: raftC[1] - a[2], h: LEVEL.water + a[1], on: true, fire: null, ward: null, land: false, relights: 0, fall: null, puddle: null });
  }
  // the river's surface east of the landing (the baked tiles end at x 1216: the water hides the edge)
  let river = null;
  if (!o.world6) try {
    river = atmos?.water?.add?.({ name: RIVER.name, path: RIVER.path.map(([x, y]) => [x, -y]), width: RIVER.width, level: RIVER.level, flow: RIVER.flow, palette: 'shire' }) || null;
  } catch (err) {
    console.warn('shire: the ferry river was not added', err);
  }
  // the lantern lights (#ffb35c 1.2 / 6 m) and their fear wards (5 m, −20 / s)
  const fear = getFear(ctx);
  for (const p of posts) {
    try {
      p.fire = atmos?.fires?.add?.({ kind: 'lantern', position: [p.x, p.h, -p.y], color: LANTERN.color, intensity: LANTERN.intensity, radius: LANTERN.radius, lit: true }) || null;
      if (p.fire) stats.lights++;
    } catch {
      // the page's fire pool (fx/fire.js MAX_FIRES 12) is full: a bare local light (no glow disc — the post's glass
      // glows by the kit's night glow), the same handle shape
      const h = atmos?.lights?.add?.({ position: [p.x, p.h, -p.y], color: LANTERN.color, intensity: LANTERN.intensity, radius: LANTERN.radius, flicker: 0.12, glow: 0.8 }) || null;
      if (h) {
        p.fire = {
          bare: true,
          setPosition: (x, y, z) => h.setPosition?.(x, y, z), // (W-40f: L3 rides the raft)
          setLit: (on) => (h.enabled = !!on),
          setLightScale: (k) => (h.intensity = LANTERN.intensity * k),
          remove: () => h.remove(),
        };
        stats.bareLights++;
      } else stats.lightFail++;
    }
    p.ward = fear.addWard({ x: p.x, z: -p.y, r: LANTERN.circle, on: true, decay: LANTERN.fearDecay, id: p.id });
  }
  // the edge walls (the walled world of W-40e ends at x 1175.5; the river and the marsh beyond)
  for (const [[ax, ay], [bx, by]] of o.world6 ? [] : WALLS) {
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    const hx = Math.abs(bx - ax) / 2 + 0.5;
    const hy = Math.abs(by - ay) / 2 + 0.5;
    const tr = boxTris(-hx, -40, -hy, hx, 80, hy);
    const tris = [];
    for (let i = 0; i < tr.length; i += 3) tris.push(cx + tr[i], tr[i + 1], -cy + tr[i + 2]);
    statics.push(phys.statics.addTriangles(tris, { cat: CAT.SOLID, name: 'ferry-edge' }));
    stats.walls++;
  }
  // the W-14 grass off the gravel yard, the causeway, the road and under the house (the area's own way: exclude discs)
  if (grass?.exclude) {
    for (const r of [YARD, CAUSEWAY, ROAD, [HOUSE.c[0] - 3.4, HOUSE.c[1] - 2.4, HOUSE.c[0] + 3.4, HOUSE.c[1] + 2.4], [JETTY[0] - 1, JETTY[1], JETTY[0] + 2, JETTY[3]]]) {
      for (let y = r[1] - 0.3; y <= r[3] + 0.3 + 1e-6; y += 0.75) for (let x = r[0] - 0.3; x <= r[2] + 0.3 + 1e-6; x += 0.75) grass.exclude(x, -y, 0.7, { value: 0, soft: 0.2 });
    }
  }
  // the reed beds hide a crouched hero (W-34a cover)
  const unCover = ctx.combat?.ambush?.registerCover?.((X, Z) => (inReeds(X, -Z) ? 'reeds' : null)) || null;

  // --- the Rider ---------------------------------------------------------------------------------------------------
  const lanternsW = () => posts.map((p) => ({ x: p.x, z: -p.y, on: p.on }));
  const arena = {
    may: (X, Z) => riderMay(X, -Z),
    lanterns: lanternsW,
    circle: LANTERN.circle,
    hero: (h) => {
      const x = h.actor.x;
      const y = -h.actor.z;
      return { lantern: inLantern(x, y, posts), raft: onRaft(x, y), door: inDoor(x, y) && !R.houseDown };
    },
    // W-43b (phase 2): the posts, the run-up points, the toppling, the house's door / the ram
    posts: () => posts.map((p) => ({ x: p.x, z: -p.y, on: p.on, land: !!p.land })),
    runUps: () => RUN_UPS.map(([x, y]) => ({ x, z: -y })),
    topple: (i, frame, bx, bz) => toppleAt(i, frame, bx, bz),
    houseDoor: () => (R.houseDown ? null : { x: HOUSE_FRONT[0], z: -HOUSE_FRONT[1] }),
    houseDown: () => R.houseDown,
    ramHouse: (frame) => ramHouse(frame),
    haul: (frame) => {
      // the ferry jerks against the stage (a short jolt of its mesh); the hero's stumble is the AI's
      R.lastHaul = frame;
      stats.haulJolts++;
      text.show('toast', LINES.ferryHaul, { frames: 200 });
    },
    away: [1180, -428], // (north up the causeway, into the mist)
  };
  // W-43b: the fate decides — defeated: never again; withdrawn: only at the return's night (an earlier session, or after
  // a rest / a wait / a travel); not fought out: on the stage (the first fight)
  const bossGone = () => R.defeated || fate() === 'defeated' || (fate() === 'retreated' && !returnNow());
  async function spawnBoss() {
    if (R.boss || R.spawning || bossGone() || Q.get('rider') === '0') return R.boss;
    const back = fate() === 'retreated';
    const [x, y] = back ? RETURN.at : RIDER_START.at;
    R.spawning = true;
    try {
      const def = (await import('../../data/enemies/rider-boss.js')).default;
      const kind = back ? 'back' : 'first';
      if (!R.startLife || R.lifeKind !== kind) {
        const max = def.resolve.max;
        R.startLife = back ? startLife(state.world, max) : Q.get('boss') === 'ferry' && Q.get('phase') === '2' ? Math.round(max * 0.6) : firstLife(state.world, max);
        R.fightLife = 0;
        R.lifeKind = kind;
      }
      R.fightLife = R.fightLife || R.startLife;
      R.back = back;
      if (back) relightAll(true);
      const e = await actors.spawnEnemy('rider-boss', {
        x, z: -y, yaw: yawOfHeading(back ? RETURN.heading : RIDER_START.heading),
        life: R.fightLife,
        arena,
        // W-43b: the W-41c mounted mode — no horse until the 65 % transition (the first fight); in the saddle at the return
        mounted: { road: ARENA_AXIS.map(([ax, ay]) => [ax, -ay]), noSnap: true, unmounted: !back, beat: 'patrol', slide: true, allowed: (X, Z) => riderMay(X, -Z) },
        returnFight: back,
        wind: () => ({ x: 1, z: 0, k: 0.8 }),
        night: () => true,
        fog: () => true,
        ditch: (X, Z) => inReeds(X, -Z),
      });
      e.shireId = 'BOSS-ferry';
      e.shireGate = 'boss';
      R.boss = e;
      stats.spawns++;
      if (back) stats.backs++;
    } catch (err) {
      console.warn('shire: the ferry boss was not spawned', err);
      R.boss = null;
    }
    R.spawning = false;
    return R.boss;
  }
  function despawnBoss() {
    hideBar();
    if (R.boss && actors.enemies.includes(R.boss)) actors.despawn(R.boss);
    R.boss = null;
  }
  const brainOf = () => R.boss?.brain || null;
  function showBar(phase = 1) {
    if (!R.boss) return;
    R.bar = true;
    ctx.bus.emit('boss:bar', { op: 'show', id: 'ferry', name: LINES.title, fighter: R.boss.fighter, phase });
  }
  function hideBar() {
    if (!R.bar) return;
    R.bar = false;
    ctx.bus.emit('boss:bar', { op: 'hide', id: 'ferry' });
  }
  const offs = [
    ctx.bus.on('boss:ferry', (e) => {
      if (!R.boss || e.id !== R.boss.id) return;
      if (e.phase === 'start') R.fightLife = e.life; // (the life when the fight began: the restart's)
      if (e.phase === 'phase2' && R.bar) ctx.bus.emit('boss:bar', { op: 'phase', id: 'ferry', phase: 2 });
      if (e.phase === 'transition') text.show('toast', LINES.transition, { frames: 200 });
      if (e.phase === 'gone') {
        R.gone = true;
        R.mode = 'gone';
        hideBar();
        hud?.banner?.(LINES.retreat, true, 'big');
      }
    }),
    // W-43b: the withdrawal's save and reward (TERV-2 6.6 1. / 3.8), the free time cycle
    ctx.bus.on('rider:retreat', (e) => {
      if (!R.boss || e.id !== R.boss.id) return;
      const def = R.boss.def;
      retreatSave(state.world, e.life, def.resolve.max);
      R.backArmed = false; // (the return: after the hero has been away — a rest, a wait, a travel, a later session)
      if (!G.reward1) {
        G.reward1 = true;
        const rw = def.fight.retreat.reward;
        state.xp += rw.xp;
        if (state.stats) state.stats.xpGained = (state.stats.xpGained || 0) + rw.xp;
        state.treasure = (state.treasure | 0) + rw.treasure;
        state.items.smithIron = (state.items.smithIron | 0) + rw.smithIron;
        PS.giveLoot(state, { id: 'ferryLantern', n: 1 }); // (the key item "a komp lámpása" — W-59 items.js; its left-hand light is not built yet)
        stats.rewards++;
        ctx.bus.emit('progression:xp', { xp: rw.xp, total: state.xp, type: 'rider-boss-retreat', id: e.id });
        text.show('toast', LINES.retreatReward(rw.xp), { frames: 300 });
      }
      tsNow()?.startFree?.();
      save();
    }),
    // W-43b: the full defeat (the kill's xp / treasure are the campaign's): for good, the cloak's place, the hilt
    ctx.bus.on('rider:defeated', (e) => {
      if (!R.boss || e.id !== R.boss.id) return;
      R.defeated = true;
      R.mode = 'gone';
      hideBar();
      defeatSave(state.world, [e.x, -e.z, e.y, e.yaw]);
      if (!G.reward2) {
        G.reward2 = true;
        PS.giveLoot(state, { id: 'riderHilt', n: 1 }); // (the key item "a Lovas törött kardmarkolata" — W-59 infusions.js HILT: Rivendell's smith)
        stats.rewards++;
      }
      hud?.banner?.(LINES.defeated, true, 'big');
      text.show('toast', LINES.defeatReward, { frames: 320 });
      tsNow()?.startFree?.();
      save();
    }),
    ctx.bus.on('boss:cue', (e) => {
      if (!R.boss || e.id !== R.boss.id) return;
      if (e.cue === 'arrive') text.show('toast', LINES.horse, { frames: 180 });
      if (e.cue === 'vanish' || e.cue === 'ringOut') fx?.puff(e.x, e.y, e.z, R.frame);
      if (e.cue === 'breathOff') text.show('toast', LINES.breathOff, { frames: 200 });
    }),
  ];

  // --- the intro (TERV-2 6.3) and the fight's start ------------------------------------------------------------------
  function startIntro(frame) {
    R.mode = 'intro';
    R.intro = { t0: frame, done: new Set() };
    stats.intros++;
    hf.controlLock = true;
    text.show('hint', LINES.skip);
    const [sx, sy] = RIDER_START.at;
    rig?.topdown?.vista?.({ fx: sx - 5, fz: -sy, up: 1.3, pitch: -22, dist: 11, dur: INTRO.frames / 60 + 1 });
    ctx.bus.emit('shire:scene', { id: 'ferry-intro', phase: 'start', frame });
  }
  function endIntro(frame, skipped) {
    if (!R.intro) return;
    R.intro = null;
    hf.controlLock = false;
    rig?.topdown?.endVista?.();
    if (text.slots?.hint?.text === LINES.skip) text.hide('hint');
    for (const p of posts) p.fire?.setLightScale?.(1);
    if (skipped) stats.skips++;
    G.intro = true;
    save();
    ctx.bus.emit('shire:scene', { id: 'ferry-intro', phase: skipped ? 'skipped' : 'end', frame });
    beginFight(frame);
  }
  function stepIntro(frame, intent) {
    const I = R.intro;
    const t = frame - I.t0;
    const b = brainOf();
    if (intent?.cmd.interact && t > INTRO.skipAfter) {
      if (b?.boss && b.boss.pose !== 'rise') b.boss.setPose('rise');
      endIntro(frame, true);
      return;
    }
    const once = (k, at, fn) => {
      if (t >= at && !I.done.has(k)) {
        I.done.add(k);
        fn();
      }
    };
    // L1's flame bends towards the shape as he rises
    const L1 = posts[0];
    if (L1?.fire?.setLightScale && t >= INTRO.bend && t < INTRO.bend + 120) L1.fire.setLightScale(0.55 + 0.45 * Math.abs(Math.cos((t - INTRO.bend) * 0.11)));
    once('rise', INTRO.rise, () => b?.boss?.setPose('rise'));
    once('title', INTRO.title, () => hud?.banner?.(LINES.title, true, 'big'));
    if (t >= INTRO.frames) endIntro(frame, false);
  }
  function beginFight(frame) {
    const b = brainOf();
    if (!b?.boss) return;
    R.mode = 'fight';
    b.boss.start(frame);
    showBar(b.boss.phase === 2 ? 2 : 1);
    G.tries = (G.tries | 0) + 1;
    if (R.back) G.back = (G.back | 0) + 1;
  }

  // --- W-43b: the toppling, the burning puddle, the relight, the ram ---------------------------------------------------
  let fx = null;
  try {
    fx = createRiderBossFx(scene);
  } catch (err) {
    console.warn('shire: the ferry boss fx', err);
  }
  function lightHome(p) {
    p.fire?.setPosition?.(p.x, p.h, -p.y);
    p.fire?.setLightScale?.(1);
  }
  function toppleAt(i, frame, bx, bz) {
    const p = posts[i];
    if (!p || !p.on || !p.land) return false;
    let ux = p.base[0] - bx;
    let uy = p.base[1] + bz;
    const l = Math.hypot(ux, uy) || 1;
    ux /= l;
    uy /= l;
    p.on = false;
    if (p.ward) p.ward.on = false;
    p.fall = { t0: frame, ux, uy };
    // the oil burns on the ground where the lantern fell: the post's own light goes with it (no new light)
    const qx = p.base[0] + ux * PUDDLE.off;
    const qy = p.base[1] + uy * PUDDLE.off;
    const qh = mapGround(qx, qy);
    p.puddle = { x: qx, y: qy, h: qh, until: frame + PUDDLE.frames };
    R.puddles.push({ post: p, ...p.puddle });
    p.fire?.setPosition?.(qx, qh + 0.4, -qy);
    p.fire?.setLit?.(true);
    p.fire?.setLightScale?.(1.35);
    fx?.puddle(qx, qh, -qy, PUDDLE.r, PUDDLE.frames, frame);
    stats.topples++;
    text.show('toast', LINES.topple, { frames: 160 });
    ctx.bus.emit('boss:post', { id: p.id, on: false, frame, x: qx, y: qy });
    return true;
  }
  function stepPosts(frame) {
    for (const p of posts) {
      if (!p.mesh) continue;
      if (p.fall) {
        const k = Math.min(1, (frame - p.fall.t0) / 30);
        // (the fall direction (ux, 0, −uy) world; the axis up × dir)
        const ax = -p.fall.uy;
        const az = -p.fall.ux;
        const al = Math.hypot(ax, az) || 1;
        p.mesh.quaternion.setFromAxisAngle({ x: ax / al, y: 0, z: az / al }, 82 * D2R * k * k);
      } else if (p.mesh.quaternion.w !== 1) p.mesh.quaternion.identity();
    }
  }
  function stepPuddles(frame) {
    if (!R.puddles.length) return;
    const b = R.boss;
    for (let i = R.puddles.length - 1; i >= 0; i--) {
      const q = R.puddles[i];
      if (frame >= q.until) {
        R.puddles.splice(i, 1);
        q.post.puddle = null;
        if (!q.post.on) q.post.fire?.setLit?.(false);
        lightHome(q.post);
        continue;
      }
      const per = PUDDLE.perSec / 60;
      // the hero burns (his armour takes its share)
      if (hf.alive && !hf.infiniteHp && Math.hypot(hero.actor.x - q.x, -hero.actor.z - q.y) <= PUDDLE.r) {
        const dmg = takenDamage({ raw: per, type: 'fire', absorb: hf.def?.armourAbsorb ?? hf.loadClass?.absorb ?? 0, difficulty: hf.difficulty?.taken ?? 1 }) * (hf.takenMul ?? 1);
        hf.hp -= dmg;
        stats.burnHero += dmg;
        if (hf.hp <= 0) {
          hf.hp = 0;
          startDeath(hf, frame);
        }
      }
      // and he burns too (TERV-2 6.5 #8 "ha a tócsában marad, ő is ég")
      if (b && b.fighter.alive && b.brain?.rd && Math.hypot(b.actor.x - q.x, -b.actor.z - q.y) <= PUDDLE.r) {
        const S = b.brain.rd;
        S.resolve = Math.max(1, S.resolve - per);
        b.fighter.hp = Math.max(1, S.resolve);
        stats.burnBoss += per;
      }
    }
  }
  function ramHouse(frame) {
    if (R.houseDown) return;
    R.houseDown = true;
    stats.rams++;
    if (houseMesh) {
      houseMesh.rotation.set(-0.05, 0, 0.07);
      houseMesh.position.y -= 0.28;
    }
    text.show('toast', LINES.ram, { frames: 200 });
    ctx.bus.emit('boss:post', { id: 'house', on: false, frame });
  }
  function restoreHouse() {
    if (!R.houseDown) return;
    R.houseDown = false;
    if (houseMesh) {
      houseMesh.rotation.set(0, 0, 0);
      houseMesh.position.y += 0.28;
    }
  }
  /** Every post upright and lit (a new fight; the return: "L1–L3 újra égnek"); the relights counted afresh. */
  function relightAll() {
    for (const q of R.puddles.splice(0)) q.post.puddle = null;
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      p.fall = null;
      p.relights = 0;
      lightHome(p);
      api?.setLantern(i, true);
    }
    restoreHouse();
  }
  const fireTool = () => state.owned?.includes?.('torch') || (state.items.lampOil ?? 0) > 0;
  function startRelight(i) {
    R.relight = { i, t0: R.frame };
    hf.controlLock = true;
    text.show('hint', LINES.relight.replace('{interact} ', '…'));
  }
  function stepRelight(frame) {
    const L = R.relight;
    if (!L) return;
    // a blow breaks it off
    if (!hf.alive || (hf.act.kind !== 'idle' && hf.act.kind !== 'move')) {
      R.relight = null;
      hf.controlLock = false;
      return;
    }
    if (frame - L.t0 >= 60) {
      R.relight = null;
      hf.controlLock = false;
      const p = posts[L.i];
      if (!state.owned?.includes?.('torch')) state.items.lampOil = Math.max(0, (state.items.lampOil ?? 0) - 1);
      p.relights++;
      p.fall = null;
      lightHome(p);
      api.setLantern(L.i, true);
      stats.relights++;
      text.show('toast', LINES.relit, { frames: 160 });
      ctx.bus.emit('boss:post', { id: p.id, on: true, frame, relights: p.relights });
    }
  }

  // --- the ferry house's oil jars (TERV-2 3.8 "M12 / M13 a kompház: 3 lámpaolaj-korsó") ----------------------------------
  const doorAt = [HOUSE.c[0] + 0.4, HOUSE.c[1] - HOUSE.half[1] + 0.6];
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      { id: 'oil', at: doorAt, r: 2.0, prompt: LINES.oil, when: () => !G.oil && hf.alive && R.mode !== 'intro', use() {
        G.oil = true;
        state.items.lampOil = (state.items.lampOil ?? 0) + 3;
        text.show('toast', LINES.oilTaken, { frames: 220 });
        save();
      } },
      // W-43b: a fallen / dark land post relit (a torch or a jar of lamp oil; 60 f; at most 2× a post)
      ...posts.map((p, i) => ({ p, i })).filter(({ p }) => p.land).map(({ p, i }) => ({
        id: `relight-${p.id}`,
        at: () => [p.base[0] - 1.1, p.base[1]],
        r: 2.4,
        prompt: LINES.relight,
        when: () => hf.alive && !p.on && !p.puddle && !R.relight && p.relights < LANTERN.maxRelights && R.mode !== 'intro' && fireTool(),
        use: () => startRelight(i),
      })),
    ],
  });

  // --- the restart (TERV-2 6.1): the milestone, the fight's own start life -----------------------------------------
  const inFight = () => R.mode === 'fight' || R.mode === 'intro';
  const respawnAt = () => {
    const [x, y] = heroMap();
    if (!inFight() && !(R.boss && inRect([1130, 336, 1236, 434], x, y))) return null;
    return { x: MILESTONE.stand[0], z: -MILESTONE.stand[1], yaw: yawOfHeading(MILESTONE.heading) };
  };
  async function onReset(reason) {
    if (R.intro) endIntro(R.frame, true);
    const wasFight = inFight();
    R.rise = -1;
    despawnBoss();
    if (R.mode !== 'gone') R.mode = 'idle';
    if (R.relight) {
      R.relight = null;
      hf.controlLock = false;
    }
    relightAll();
    // W-43b: away and back (a rest, a wait, a travel): the withdrawn Rider's return is armed for the next night
    if (reason !== 'death' && reason !== 'caught' && fate() === 'retreated') R.backArmed = true;
    if (wasFight && reason === 'death') {
      R.restarts++;
      stats.restarts++;
      text.show('toast', LINES.restart, { frames: 160 });
    }
    if (!bossGone()) await spawnBoss();
  }

  // --- W-40f: the raft for the crossing (ferry.js): an offset along the map x from its mooring ------------------------
  const L3 = posts[2];
  const L3base = L3 ? { x: L3.x, y: L3.y } : null;
  const raftCollide = (dx) => {
    if (!raftP) return;
    const k0 = statics.length;
    collide(raftP, raftC[0] + dx, raftC[1], LEVEL.water, 0, 'ferry-ferry_raft');
    raftStatics.push(...statics.splice(k0));
  };
  const raft = {
    dx: 0,
    solid: true,
    centre: raftC,
    mesh: raftMesh,
    /** The raft `dx` metres east of its mooring; `solid`: its colliders there (off while it moves — the hero rides it). */
    set(dx, solid = true) {
      const moved = Math.abs(dx - raft.dx) > 1e-4;
      raft.dx = dx;
      if (raftMesh) {
        raftMesh.position.x = dx;
        raftMesh.position.y = 0;
        raftMesh.updateMatrixWorld?.();
      }
      if (L3 && L3base) {
        L3.x = L3base.x + dx;
        L3.fire?.setPosition?.(L3.x, L3.h, -L3.y);
        if (L3.ward) L3.ward.x = L3.x;
      }
      if (moved || solid !== raft.solid) {
        for (const st of raftStatics.splice(0)) phys.statics.remove(st);
        if (solid) raftCollide(dx);
        raft.solid = solid;
      }
    },
    /** A small bob (the poling: the deck dips with the stroke; the mesh is in world space — no rotation). */
    bob(y) {
      if (raftMesh) raftMesh.position.y = y;
    },
  };

  await spawnBoss();
  // W-43b: the empty cloak of an earlier full defeat, laid again where his shape dissolved
  if (fate() === 'defeated' && Array.isArray(G.cloak) && G.cloak.length >= 4 && ctx.assets) {
    import('../../actors/rider/cloak.js').then((m) => m.createCloak(ctx, { x: G.cloak[0], y: G.cloak[2], z: -G.cloak[1], yaw: G.cloak[3] })).then((c) => {
      if (R.disposed) c?.dispose?.();
      else R.cloak = c;
    }).catch((err) => console.warn('shire: the ferry cloak', err));
  }

  api = {
    raft,
    camera: CAMERA,
    posts,
    stats,
    R,
    get boss() {
      return R.boss;
    },
    get mode() {
      return R.mode;
    },
    respawnAt,
    onReset,
    /**
     * The test entry (`&boss=ferry`, area.js): the hero is put at the milestone — and again in the first 10 s while a
     * load placement of the prologue (a lit fire, a checkpoint reset) moves him away before he ever reached the arena.
     */
    testEntry(teleport, resetting) {
      R.test = { teleport, resetting, until: 600, placed: 0, busy: false, from: -1 };
    },
    /** QA: the intro skipped, the fight on (the hero where he is). */
    qaStart(frame = R.frame) {
      if (R.intro) endIntro(frame, true);
      else if (R.mode !== 'fight') {
        G.intro = true;
        brainOf()?.boss?.setPose('rise');
        beginFight(frame);
      }
    },
    /** QA / W-43b: a lantern post lit / out (its light, its ward). */
    setLantern(i, on) {
      const p = posts[i];
      if (!p) return false;
      p.on = !!on;
      p.fire?.setLit?.(p.on);
      if (p.ward) p.ward.on = p.on;
      return true;
    },
    debug: () => ({ mode: R.mode, intro: G.intro, oil: G.oil, tries: G.tries, restarts: R.restarts, startLife: R.startLife, fightLife: R.fightLife, gone: R.gone, defeated: R.defeated, wading: R.wading, slowed: R.slowed, bar: R.bar, fate: fate(), back: R.back, backArmed: R.backArmed, returnNow: returnNow(), houseDown: R.houseDown, relight: !!R.relight, puddles: R.puddles.length, cloak: !!R.cloak, lanterns: posts.map((p) => ({ id: p.id, on: p.on, light: !!p.fire, x: +p.x.toFixed(2), y: +p.y.toFixed(2), fallen: !!p.fall, relights: p.relights })), boss: R.boss?.brain?.boss?.info?.() || null, fx: fx ? { ...fx.stats } : null, stats: { ...stats } }),
    /** QA: a lantern post toppled (as the horse does it: from the boss's side). */
    qaTopple(i) {
      const b = R.boss;
      return toppleAt(i, R.frame, b ? b.actor.x : posts[i].x - 2, b ? b.actor.z : -posts[i].y);
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      const [x, y] = heroMap();
      const TE = R.test;
      if (TE && TE.until > 0) {
        TE.until--;
        if (TE.from < 0) TE.from = frame;
        // (after the prologue's first step placed him at his lantern; again if a later load placement moved him off)
        if (!TE.busy && !TE.resetting() && frame - TE.from >= 3 && Math.hypot(x - MILESTONE.stand[0], y - MILESTONE.stand[1]) > 120 && frame % 10 === 0) {
          TE.busy = true;
          TE.placed++;
          Promise.resolve(TE.teleport(MILESTONE.stand[0], MILESTONE.stand[1], MILESTONE.heading)).finally(() => (TE.busy = false));
        }
      }
      // the marsh: the hero wades (× 0.6, after the controller wrote the walk — the Marish's rule)
      const wade = hf.alive && wadeAt(x, y);
      R.wading = wade;
      R.slowed = 0;
      if (wade && !hf.mods?.noWaterSlow && hf.body && (hf.act.kind === 'idle' || hf.act.kind === 'move')) {
        hf.body.moveX *= WADE.slow;
        hf.body.moveZ *= WADE.slow;
        R.slowed = WADE.slow;
        stats.slowedFrames++;
      }
      // the ferry's jolt after a haul (a short sway of its mesh)
      if (raftMesh) {
        const k = R.lastHaul >= 0 ? Math.max(0, 1 - (frame - R.lastHaul) / 60) : 0;
        raftMesh.position.x = raft.dx - Math.sin(k * 9) * 0.35 * k;
      }
      if (R.mode === 'intro') {
        stepIntro(frame, intent);
        return true;
      }
      // W-43b: the posts falling, the puddles, a relight, the black breath / the mist puffs
      stepPosts(frame);
      stepPuddles(frame);
      stepRelight(frame);
      if (fx) {
        const b = R.boss;
        const p2 = b?.brain?.boss?.p2;
        const on = !!(b && b.fighter.alive && b.brain.boss.phase === 2 && p2 && p2.st.sub !== 'off' && !p2.st.breathOff && !p2.st.unseen && (b.dither ?? 0) < 0.5);
        fx.step(frame, on ? { on, x: b.actor.x, y: b.actor.y, z: b.actor.z, r: p2.st.breathR } : null);
      }
      // W-43b: the return — at the free cycle's night the withdrawn Rider waits on the causeway; by day he is not there
      if (frame % 60 === 0) {
        if (!R.boss && !R.spawning && R.mode !== 'fight' && returnNow()) spawnBoss();
        else if (R.boss && R.back && R.mode === 'idle' && !returnNow()) despawnBoss();
      }
      if (R.mode === 'idle' && R.boss && R.back && hf.alive && R.rise < 0 && (Math.hypot(R.boss.actor.x - hero.actor.x, R.boss.actor.z - hero.actor.z) <= RETURN.trigger || inRect(INTRO.trigger, x, y))) {
        R.rise = frame;
        brainOf()?.boss?.setPose('rise');
        hud?.banner?.(LINES.back, false, 'big');
      }
      if (R.mode === 'idle' && R.boss && !R.back && hf.alive && inRect(INTRO.trigger, x, y)) {
        if (!G.intro && Q.get('intro') !== '0') startIntro(frame);
        else if (R.rise < 0) {
          // (the second time: no intro — he rises and comes)
          R.rise = frame;
          brainOf()?.boss?.setPose('rise');
        }
      }
      if (R.rise >= 0 && R.mode === 'idle' && frame - R.rise >= 50) {
        R.rise = -1;
        beginFight(frame);
      }
      if (R.mode === 'fight' && R.boss && R.bar && Math.hypot(R.boss.actor.x - hero.actor.x, R.boss.actor.z - hero.actor.z) > FIGHT.leave) hideBar();
      else if (R.mode === 'fight' && R.boss && !R.bar && !R.gone && !R.defeated && Math.hypot(R.boss.actor.x - hero.actor.x, R.boss.actor.z - hero.actor.z) <= FIGHT.bar) showBar(brainOf()?.boss?.phase === 2 ? 2 : 1);
      if (R.mode === 'gone' && R.boss && R.gone && frame % 30 === 0) {
        // the withdrawn shape is taken away once it faded (the fear source is already off)
        if ((R.boss.dither ?? 0) >= 1) despawnBoss();
      }
      if (consumed) {
        inter.hide();
        return false;
      }
      return inter.step(intent, false);
    },
    dispose() {
      R.disposed = true;
      hideBar();
      fx?.dispose();
      R.cloak?.dispose?.();
      if (R.relight) hf.controlLock = false;
      for (const off of offs) off?.();
      unCover?.();
      for (const s of statics) phys.statics.remove(s);
      for (const s of raftStatics) phys.statics.remove(s);
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      for (const p of posts) {
        p.fire?.remove?.();
        if (p.ward) fear.removeWard(p.ward);
      }
      river?.remove?.();
      if (hf.controlLock && R.intro) hf.controlLock = false;
    },
  };
  void getLockOn;
  void houseMesh;
  return api;
}
