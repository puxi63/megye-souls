// The shortcuts, secrets and hidden loot of Z10-Z17 (W-20b; TERV 3.2, 3.4, 3.6, 3.7, K-20), and the colliders of the
// stones. Everything here is data-driven from assets/world/barrow-downs/area.json and saved additively in the W-19
// save (state.world.shortcuts, .secrets, .pickedLoot — fields of TERV 8.5; an older save without them gets them):
//
//   RV-1  the fallen capstone of the sunken lane (Z14): pushed over from the forecourt side (60 f), it falls flat on
//         the lane floor (a 0.3 m step). The W-14 stone `z14-capstone` is moved to the lane's cut through the south
//         chalk scarp (layout.json W-20b) and posed by props.setPose(); a dynamic box collider closes the lane.
//   RV-2  the slab door of the great barrow (W-16 door rv2-slab): rolled aside from the antechamber (60 f).
//   RV-4  the east end wall falls when the boss is banished (W-24b calls barrows.openRv4; a load with
//         flags.bossBanished opens it here).
//   Kijárat  the barricade in the dike's gate gap (Z17): broken from the downs side (90 f), it topples outwards.
//   T-1   the protruding slab of Z10's end chamber: 3 crushing / heavy blows → it falls, the niche behind it opens.
//   T-2   the small closed barrow of Z15 (kit z15t2): its slab sinks once the treasure is scattered (flags).
//   T-3   the buried crawl of Z11 (kit z11t3): found when the hero enters its chamber.
//   K-20  three hidden loot spots (a ledge, a jump-reachable outcrop, behind a stone on a mound top) + the loot of
//         the secrets: placed items with the K-20 glint (one instanced draw, its program compiled in the warm-up).
//   The time lines: the mist rising in Z11, the darkness falling between the two leaning stones (Z12).
//
//   const tr = createTriggers(ctx, { area, prog, hero, text, atmos, barrows, dressing, phys, sets, house, groundY });
//   tr.nearby() → { kind: 'tr', id, label, disabled? } | null   (features.js asks it first: one 'hint' line)
//   tr.use(n) · tr.step(frame) · tr.render(t) · tr.state (QA) · tr.dispose()
import * as THREE from 'three';
import { CAT } from '../../phys/math.js';
import { giveLoot, lootKind, lootLabel } from '../../progression/state.js';
import { createGlints } from '../../render/glint.js';
import { builder, toGeometry, W as WP } from './house.js';

const DEG = Math.PI / 180;
const smooth = (k) => k * k * (3 - 2 * k);
const inRect = (p, r) => p.x >= r.x[0] && p.x <= r.x[1] && p.y >= r.y[0] && p.y <= r.y[1];

/** A box collider geometry (local: centred, len along x, h along y, depth along z). */
const boxGeometry = (len, h, depth) => new THREE.BoxGeometry(len, h, depth).toNonIndexed();

export function createTriggers(ctx, o) {
  const { area, prog, hero, text, atmos, barrows, dressing, phys } = o;
  const f = hero.fighter;
  const state = prog.state;
  const Wd = state.world;
  // additive save fields (TERV 8.5 lists them; an older save may lack one)
  Wd.shortcuts = { rv1: false, rv2: false, rv3: false, rv4: false, roadGate: false, ...(Wd.shortcuts || {}) };
  Wd.secrets = { t1: false, t2: false, t3: false, ...(Wd.secrets || {}) };
  if (!Array.isArray(Wd.pickedLoot)) Wd.pickedLoot = [];
  const flags = Wd.flags;
  const L = area.lines;
  const statics = phys?.statics || null;
  const props = dressing?.props || null;
  const toMap = () => ({ x: hero.actor.x, y: -hero.actor.z, h: hero.actor.y });
  let frameNow = 0;
  const st = {
    rv1: { t: Wd.shortcuts.rv1 ? 1 : 0, open: !!Wd.shortcuts.rv1, moving: false, at: -1 },
    rv2: { t: Wd.shortcuts.rv2 ? 1 : 0, open: !!Wd.shortcuts.rv2, moving: false, at: -1 },
    gate: { t: Wd.shortcuts.roadGate ? 1 : 0, open: !!Wd.shortcuts.roadGate, moving: false, at: -1 },
    t1: { hits: 0, open: !!Wd.secrets.t1, moving: false, at: -1, t: Wd.secrets.t1 ? 1 : 0, counted: false, lastBlowAt: -999 },
    t2: { open: false, moving: false, at: -1, t: 0 },
    t3: { found: !!Wd.secrets.t3 },
    loot: [],
    stoneColliders: 0,
  };

  // ------------------------------------------------------------------------------------------- the stones
  // K-20's mound-top stone (area.json `stones`) joins the W-14 set; then every stone gets its collider (the LOD2 hull,
  // one BVH per 64 m tile — before W-20b the stones of the level had none and the hero walked through them).
  if (props && area.stones?.length) props.addStones(area.stones);
  const R1 = area.rv1;
  let capId = null;
  if (props && R1 && props.find(R1.stone)) {
    // the W-14 capstone (at the lane's end) stands where the lane cuts the south scarp: re-added there
    props.remove(R1.stone);
    capId = 'rv1-capstone';
    props.addStones([{ id: capId, shape: 'capstone', at: R1.at, yaw: R1.inward, leanDir: (R1.inward + 180) % 360, lean: R1.closed.lean, sink: R1.closed.sink, scale: R1.scale, lichen: 0.55 }]);
  }
  const stoneCols = [];
  if (props && statics) {
    const byTile = new Map();
    const meshes = props.collisionMeshes();
    for (let i = 0; i < meshes.length; i++) {
      const s = props.stones[i];
      if (s.id === capId) continue;
      const k = `${Math.floor(s.x / 64)},${Math.floor(s.y / 64)}`;
      if (!byTile.has(k)) byTile.set(k, []);
      byTile.get(k).push(meshes[i]);
    }
    for (const [k, list] of byTile) stoneCols.push(statics.addMeshes(list, { cat: CAT.SOLID, name: `stones ${k}` }));
    st.stoneColliders = meshes.length - (capId ? 1 : 0);
  }

  // ------------------------------------------------------------------------------------------- RV-1
  const inward = R1 ? { x: Math.sin(R1.inward * DEG), y: Math.cos(R1.inward * DEG) } : null;
  let capCol = null;
  if (R1 && statics) {
    const g = o.groundY(R1.at[0], -R1.at[1]);
    const geo = boxGeometry(R1.collider.len, R1.collider.h, R1.collider.depth);
    const M = new THREE.Matrix4().makeRotationY(-R1.inward * DEG).setPosition(R1.at[0], g + R1.collider.h / 2 - 0.2, -R1.at[1]);
    capCol = statics.addGeometry(geo, { cat: CAT.SOLID, name: 'rv1-capstone', dynamic: true, matrix: M });
  }
  function poseCap(t) {
    if (!capId) return;
    const k = smooth(t);
    const c = R1.closed, op = R1.open;
    const shift = c.shift + (op.shift - c.shift) * k;
    props.setPose(capId, {
      at: [R1.at[0] - inward.x * shift, R1.at[1] - inward.y * shift],
      lean: c.lean + (op.lean - c.lean) * k,
      sink: c.sink + (op.sink - c.sink) * k,
    });
  }
  function setRv1(t) {
    st.rv1.t = t;
    poseCap(t);
    if (capCol) {
      const on = t < 0.6;
      if (capCol.enabled !== on) {
        capCol.enabled = on;
        statics.touch();
      }
    }
  }
  if (st.rv1.open) setRv1(1);

  // ------------------------------------------------------------------------------------------- RV-2, RV-4, T-1, T-2
  const doors = barrows?.doors;
  const rv2Door = doors?.get(area.rv2?.door) || null;
  if (rv2Door && st.rv2.open) rv2Door.set(1);
  if (flags.bossBanished) barrows?.openRv4?.(true);
  const t1Door = doors?.get(area.t1?.door) || null;
  if (t1Door && st.t1.open) t1Door.set(1);
  const t2Door = doors?.get(area.t2?.door) || null;
  if (t2Door && flags.treasureScattered) {
    t2Door.set(1);
    st.t2.open = true;
    st.t2.t = 1;
  }

  // ------------------------------------------------------------------------------------------- the road gate
  const G = area.roadGate;
  let gateGroup = null;
  let gateCol = null;
  const gateBase = G ? Math.min(o.groundY(G.x[0] + 0.8, -(G.y[0] + G.y[1]) / 2), o.groundY((G.x[0] + G.x[1]) / 2, -(G.y[0] + G.y[1]) / 2), o.groundY(G.x[1] - 0.8, -(G.y[0] + G.y[1]) / 2)) : 0;
  if (G && o.house?.materials) {
    const wood = builder();
    const stone = builder();
    const [x0, x1] = G.x;
    const [y0, y1] = G.y;
    const b = gateBase;
    // the lower courses: rough blocks of stone, the joints staggered
    const course = (h0, h1, cuts, inset) => {
      for (let i = 0; i + 1 < cuts.length; i++) stone.box(cuts[i] + 0.03, cuts[i + 1] - 0.03, y0 + inset + (i % 2) * 0.06, y1 - inset - ((i + 1) % 2) * 0.05, h0, h1 - (i % 3) * 0.07);
    };
    course(b - 0.3, b + 0.62, [x0, x0 + 1.1, x0 + 2.0, x0 + 3.3, x0 + 4.2, x0 + 5.6, x1], 0.02);
    course(b + 0.62, b + 1.18, [x0 + 0.3, x0 + 1.5, x0 + 2.6, x0 + 3.8, x0 + 5.0, x1 - 0.3], 0.14);
    course(b + 1.18, b + 1.55, [x0 + 1.0, x0 + 2.3, x0 + 3.6, x0 + 4.6, x1 - 1.1], 0.22);
    // the beams: two posts, three rails (one end lower), two braces — all on the road (north) face of the stones
    const beam = (xa, ya, ha, xb, yb, hb, w = 0.24) => {
      const dx = xb - xa, dy = yb - ya;
      const L2 = Math.hypot(dx, dy) || 1;
      // the side vector: horizontal, perpendicular to the beam in plan (a vertical post: east-west)
      const sx = L2 > 0.01 ? -dy / L2 : 1;
      const sy = L2 > 0.01 ? dx / L2 : 0;
      const h = w / 2;
      const P = (x, y, z) => WP(x, y, z);
      const a0 = P(xa - sx * h, ya - sy * h, ha - h), a1 = P(xa + sx * h, ya + sy * h, ha - h), a2 = P(xa + sx * h, ya + sy * h, ha + h), a3 = P(xa - sx * h, ya - sy * h, ha + h);
      const b0 = P(xb - sx * h, yb - sy * h, hb - h), b1 = P(xb + sx * h, yb + sy * h, hb - h), b2 = P(xb + sx * h, yb + sy * h, hb + h), b3 = P(xb - sx * h, yb - sy * h, hb + h);
      for (const q of [[a0, a1, b1, b0], [a1, a2, b2, b1], [a2, a3, b3, b2], [a3, a0, b0, b3], [a3, a2, a1, a0], [b0, b1, b2, b3]]) wood.quad(q[0], q[1], q[2], q[3], null, false);
    };
    const yf = y1 - 0.1;
    beam(x0 + 0.55, yf, b - 0.2, x0 + 0.55, yf, b + G.height, 0.26);
    beam(x1 - 0.55, yf, b - 0.2, x1 - 0.5, yf - 0.05, b + G.height - 0.2, 0.26);
    beam(x0 + 0.1, yf + 0.18, b + 1.35, x1 - 0.1, yf + 0.18, b + 1.15);
    beam(x0 + 0.05, yf + 0.18, b + 1.95, x1 - 0.2, yf + 0.18, b + 2.12);
    beam(x0 + 0.4, yf + 0.18, b + 2.55, x1 - 0.6, yf + 0.18, b + 2.35, 0.2);
    beam(x0 + 0.9, yf + 0.38, b + 0.2, x1 - 1.2, yf + 0.38, b + 2.3, 0.18);
    beam(x1 - 1.0, yf + 0.38, b + 0.25, x0 + 1.6, yf + 0.38, b + 2.0, 0.18);
    // a group pivoting on the north bottom edge: it topples outwards (onto the road side)
    const pivot = new THREE.Vector3((x0 + x1) / 2, b, -y1);
    gateGroup = new THREE.Group();
    gateGroup.name = 'z17-road-gate';
    gateGroup.position.copy(pivot);
    for (const [B, mat, name] of [[stone, o.house.materials.stone, 'z17-gate-stones'], [wood, o.house.materials.wood, 'z17-gate-beams']]) {
      const geo = toGeometry(B);
      geo.translate(-pivot.x, -pivot.y, -pivot.z);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      gateGroup.add(m);
    }
    o.scene.add(gateGroup);
    if (statics) {
      const bx = builder();
      bx.box(x0 - 0.2, x1 + 0.2, y0, y1, b - 0.6, b + G.height + 0.2);
      gateCol = statics.addTriangles(bx.tris, { cat: CAT.SOLID, name: 'z17-road-gate' });
    }
  }
  function setGate(t) {
    st.gate.t = t;
    if (!gateGroup) return;
    const k = t * t; // a fall: slow start, fast end
    gateGroup.rotation.x = -1.32 * k;
    gateGroup.position.y = gateBase - 0.55 * k;
    if (gateCol && t > 0.35 && gateCol.enabled !== false) {
      gateCol.enabled = false;
      statics.touch();
    }
  }
  if (st.gate.open) setGate(1);

  // ------------------------------------------------------------------------------------------- placed loot
  const glints = createGlints({ capacity: 48 }); // W-20c: + the 3.7 list (25 placed items); W-20h: + the field spots (7)
  glints.mesh.name = 'w20b-glints';
  o.scene.add(glints.mesh);
  const requiresMet = (r) => !r || (r === 't1' ? st.t1.open : r === 't2' ? st.t2.open : r === 't3' ? true : !!Wd.secrets[r]);
  for (const e of area.placedLoot?.list || []) {
    const h = e.h ?? o.groundY(e.at[0], -e.at[1]);
    st.loot.push({ ...e, hAt: h, glint: -1, taken: Wd.pickedLoot.includes(e.id) });
  }
  function syncGlints() {
    for (const it of st.loot) {
      const want = !it.taken && requiresMet(it.requires);
      if (want && it.glint < 0) it.glint = glints.add(it.at[0], it.hAt + 0.02, -it.at[1], { phase: (it.at[0] * 0.13) % 1 });
      else if (!want && it.glint >= 0) {
        glints.remove(it.glint);
        it.glint = -1;
      }
    }
  }
  syncGlints();
  /** Gives a placed item (state.js giveLoot; W-20c: it handles the upgrade items too); the hero follows. */
  function giveItem(e) {
    const r = giveLoot(state, { id: e.item, n: e.n });
    if (r.ok && (r.kind === 'weapon' || r.kind === 'armour' || r.kind === 'upgrade')) prog.applyToHero?.();
    return r;
  }
  function take(it) {
    const r = giveItem(it);
    it.taken = true;
    if (!Wd.pickedLoot.includes(it.id)) Wd.pickedLoot.push(it.id);
    syncGlints();
    prog.save();
    text?.show('toast', `Felvetted: ${r.hu}`, { frames: 180 });
    ctx.bus.emit('progression:loot', { id: it.item, n: it.n, ok: r.ok, kind: r.kind, frame: frameNow, placed: it.id, hidden: it.hidden || null });
    return r.ok;
  }

  // ------------------------------------------------------------------------------------------- the time lines
  const offTime = atmos.time.onChange((e) => {
    if (e.cause === 'valley' && L.valleyMist) text?.show('sub', L.valleyMist, { frames: 240 });
    if (e.cause === 'two-stones' && L.twoStones) {
      text?.show('sub', L.twoStones, { frames: 240 });
      flags.nightFell = true;
    }
    if (e.cause === 'valley') flags.mistRisen = true;
  });

  // ------------------------------------------------------------------------------------------- nearby / use
  // W-20c: a placed item is offered only in sight (not through a barrow wall: the Z07 bier's mace is 1.3 m from the
  // RV-3 crawl behind the wedge stone)
  const RO = { x: 0, y: 0, z: 0 };
  const RD = { x: 0, y: 0, z: 0 };
  function ray(p, it, from, to) {
    RO.x = p.x;
    RO.y = p.h + from;
    RO.z = -p.y;
    const dy = it.hAt + to - RO.y;
    const L = Math.hypot(it.at[0] - p.x, dy, it.at[1] - p.y) || 1;
    RD.x = (it.at[0] - p.x) / L;
    RD.y = dy / L;
    RD.z = -(it.at[1] - p.y) / L;
    const r = o.phys.raycast(RO, RD, L);
    return !(r && r.hit && r.dist < L - 0.3);
  }
  // (the opened secrets' and the hidden spots' items are reached from their own openings — not tested)
  // in sight from the chest or the eyes, to the item or a little over it (a niche's lip, a shelf's edge)
  const seen = (p, it, d) => !o.phys?.raycast || d < 0.2 || it.requires || it.hidden || ray(p, it, 0.9, 0.1) || ray(p, it, 1.6, 0.35) || ray(p, it, 0.9, 0.35);
  function nearby() {
    if (!f.alive) return null;
    const p = toMap();
    // placed loot first (the nearest within 1.6 m)
    let best = null;
    let bd = 1.6;
    for (const it of st.loot) {
      if (it.glint < 0) continue;
      const d = Math.hypot(p.x - it.at[0], p.y - it.at[1]);
      if (d <= bd && Math.abs(p.h - it.hAt) < 1.6 && seen(p, it, d)) {
        bd = d;
        best = it;
      }
    }
    if (best) return { kind: 'tr', id: `loot:${best.id}`, label: `Felvenni: ${lootLabel({ id: best.item, n: best.n })}`, item: best };
    // RV-1
    if (R1 && capId && !st.rv1.open && !st.rv1.moving) {
      const dx = p.x - R1.at[0], dy = p.y - R1.at[1];
      if (Math.hypot(dx, dy) <= R1.reach) {
        const side = dx * inward.x + dy * inward.y;
        return side > 0.2 ? { kind: 'tr', id: 'rv1', label: L.rv1Push } : { kind: 'tr', id: 'rv1-closed', label: L.rv1Closed, disabled: true };
      }
    }
    // RV-2
    const R2 = area.rv2;
    if (rv2Door && !st.rv2.open && !st.rv2.moving && Math.abs(p.h - R2.floor) < 1.5) {
      if (inRect(p, R2.inside)) return { kind: 'tr', id: 'rv2', label: L.rv2Roll };
      if (inRect(p, R2.outside)) return { kind: 'tr', id: 'rv2-closed', label: L.rv2Closed, disabled: true };
    }
    // the road gate
    if (gateGroup && !st.gate.open && !st.gate.moving && Math.abs(p.h - gateBase) < 2.2) {
      if (inRect(p, G.inside)) return { kind: 'tr', id: 'gate', label: L.gateBreak };
      if (inRect(p, G.outside)) return { kind: 'tr', id: 'gate-closed', label: L.gateClosed, disabled: true };
    }
    return null;
  }

  function use(n) {
    if (!n || n.disabled) return false;
    if (n.id.startsWith('loot:')) return take(n.item);
    if (n.id === 'rv1') {
      st.rv1.moving = true;
      st.rv1.at = frameNow;
      ctx.bus.emit('area:shortcut', { id: 'rv1', phase: 'push', frame: frameNow });
      return true;
    }
    if (n.id === 'rv2') {
      st.rv2.moving = true;
      st.rv2.at = frameNow;
      ctx.bus.emit('area:shortcut', { id: 'rv2', phase: 'roll', frame: frameNow });
      return true;
    }
    if (n.id === 'gate') {
      st.gate.moving = true;
      st.gate.at = frameNow;
      f.controlLock = true;
      ctx.bus.emit('area:shortcut', { id: 'roadGate', phase: 'break', frame: frameNow });
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------------------------------- per step
  /** A blow counts on T-1 when a heavy / crushing attack reaches its active frames close in front of the slab. */
  function stepT1() {
    const T1 = area.t1;
    if (!t1Door || st.t1.open) return;
    if (st.t1.moving) {
      const k = Math.min(1, (frameNow - st.t1.at) / T1.frames);
      st.t1.t = 0.12 + 0.88 * smooth(k);
      t1Door.set(st.t1.t);
      if (k >= 1) {
        st.t1.moving = false;
        st.t1.open = true;
        Wd.secrets.t1 = true;
        syncGlints();
        prog.save();
        text?.show('toast', L.t1Open, { frames: 200 });
        ctx.bus.emit('area:secret', { id: 't1', phase: 'open', frame: frameNow });
      }
      return;
    }
    // the slab settles back from a knock
    if (st.t1.hits > 0 && frameNow - st.t1.lastBlowAt < 14) t1Door.set(0.04 * st.t1.hits * Math.sin(((frameNow - st.t1.lastBlowAt) / 14) * Math.PI));
    const a = f.act;
    if (!a || a.kind !== 'attack') {
      st.t1.counted = false;
      return;
    }
    if (a.t < (a.S ?? 0)) {
      st.t1.counted = false;
      return;
    }
    if (st.t1.counted) return;
    const row = a.row || {};
    const crush = !!row.heavy || row.type === 'blunt' || a.weapon?.class === 'mace';
    const p = toMap();
    const dx = T1.at[0] - p.x, dy = T1.at[1] - p.y;
    const d = Math.hypot(dx, dy);
    if (d > T1.reach || Math.abs(p.h - T1.floor) > 1.2) return;
    const yaw = hero.actor.yaw;
    const fx = Math.sin(yaw), fy = -Math.cos(yaw);
    if ((dx * fx + dy * fy) / (d || 1) < 0.5) return;
    st.t1.counted = true;
    if (!crush) return;
    st.t1.hits++;
    st.t1.lastBlowAt = frameNow;
    ctx.bus.emit('area:secret', { id: 't1', phase: 'blow', hits: st.t1.hits, frame: frameNow });
    if (st.t1.hits >= T1.hits) {
      st.t1.moving = true;
      st.t1.at = frameNow;
    } else text?.show('toast', L.t1Hit, { frames: 120 });
  }

  function stepMovers() {
    // RV-1
    if (st.rv1.moving) {
      const k = Math.min(1, (frameNow - st.rv1.at) / R1.frames);
      setRv1(k);
      if (k >= 1) {
        st.rv1.moving = false;
        st.rv1.open = true;
        Wd.shortcuts.rv1 = true;
        prog.save(false);
        text?.show('toast', L.rv1Open, { frames: 220 });
        ctx.bus.emit('area:shortcut', { id: 'rv1', phase: 'open', frame: frameNow });
      }
    }
    // RV-2
    if (st.rv2.moving) {
      const k = Math.min(1, (frameNow - st.rv2.at) / area.rv2.frames);
      st.rv2.t = smooth(k);
      rv2Door.set(st.rv2.t);
      if (k >= 1) {
        st.rv2.moving = false;
        st.rv2.open = true;
        Wd.shortcuts.rv2 = true;
        prog.save(false);
        text?.show('toast', L.rv2Open, { frames: 220 });
        ctx.bus.emit('area:shortcut', { id: 'rv2', phase: 'open', frame: frameNow });
      }
    }
    // the road gate
    if (st.gate.moving) {
      const k = Math.min(1, (frameNow - st.gate.at) / G.frames);
      setGate(k);
      if (k >= 1) {
        st.gate.moving = false;
        st.gate.open = true;
        f.controlLock = false;
        Wd.shortcuts.roadGate = true;
        prog.save(false);
        text?.show('toast', L.gateOpen, { frames: 240 });
        ctx.bus.emit('area:shortcut', { id: 'roadGate', phase: 'open', frame: frameNow });
      }
    }
    // T-2: the slab sinks when the treasure has been scattered (W-24 sets the flag)
    if (t2Door && !st.t2.open && !st.t2.moving && flags.treasureScattered) {
      st.t2.moving = true;
      st.t2.at = frameNow;
    }
    if (st.t2.moving) {
      const k = Math.min(1, (frameNow - st.t2.at) / area.t2.frames);
      st.t2.t = smooth(k);
      t2Door.set(st.t2.t);
      if (k >= 1) {
        st.t2.moving = false;
        st.t2.open = true;
        syncGlints();
        text?.show('toast', L.t2Open, { frames: 200 });
        ctx.bus.emit('area:secret', { id: 't2', phase: 'open', frame: frameNow });
      }
    }
  }

  const api = {
    state: st,
    glints,
    get capstoneId() {
      return capId;
    },
    nearby,
    use,
    /** W-20c (the tutorial): is a placed item's glint within r m of a map point? */
    glintsNear(x, y, r) {
      for (const it of st.loot) if (it.glint >= 0 && Math.hypot(x - it.at[0], y - it.at[1]) <= r) return true;
      return false;
    },
    step(frame) {
      frameNow = frame;
      stepMovers();
      stepT1();
      if (frame % 10 === 0) {
        const p = toMap();
        if (!st.t3.found && area.t3 && inRect(p, area.t3.chamber) && p.h < 31.5) {
          st.t3.found = true;
          Wd.secrets.t3 = true;
          prog.save(false);
          ctx.bus.emit('area:secret', { id: 't3', phase: 'found', frame });
        }
        if (st.t2.open && !Wd.secrets.t2 && area.t2 && inRect(p, area.t2.chamber) && p.h < 51.5) {
          Wd.secrets.t2 = true;
          prog.save(false);
          ctx.bus.emit('area:secret', { id: 't2', phase: 'found', frame });
        }
      }
    },
    render(t) {
      glints.update(t, hero.root?.position || null);
    },
    /** QA / W-24: open a shortcut or a secret at once ('rv1' | 'rv2' | 'roadGate' | 't1' | 't2'). */
    force(id) {
      if (id === 'rv1') {
        setRv1(1);
        st.rv1.open = true;
        Wd.shortcuts.rv1 = true;
      } else if (id === 'rv2') {
        rv2Door?.set(1);
        st.rv2.open = true;
        Wd.shortcuts.rv2 = true;
      } else if (id === 'roadGate') {
        setGate(1);
        st.gate.open = true;
        Wd.shortcuts.roadGate = true;
      } else if (id === 't1') {
        t1Door?.set(1);
        st.t1.open = true;
        Wd.secrets.t1 = true;
      } else if (id === 't2') {
        t2Door?.set(1);
        st.t2.open = true;
        st.t2.t = 1;
      }
      syncGlints();
    },
    dispose() {
      offTime();
      glints.dispose();
      gateGroup?.removeFromParent();
      gateGroup?.traverse((m) => m.geometry?.dispose());
      if (statics) {
        for (const c of stoneCols) statics.remove(c);
        if (capCol) statics.remove(capCol);
        if (gateCol) statics.remove(gateCol);
      }
    },
  };
  return api;
}
