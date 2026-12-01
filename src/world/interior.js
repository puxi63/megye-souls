// W-36: interiors for the 3/4 camera (TERV-2 1.2 "Takarás-kezelés", 4.2 M01 / M04 / M05, 14.1 W-36) — a hobbit-hole,
// an inn taproom, the mill floor, built from the interior kit (assets/props/kit-hole, tools/propbake --kit hole) with
// the W-32 runtime (src/world/kit.js) from a floor-plan file (assets/props/kit-hole/plans/<id>.json).
//
//   const ins = await createInteriors(ctx, { scene, atmos, phys, plans: [{ url, at: [x, y] }], yard?: url });   // BEFORE the warm-up
//   ins.cameraVolumes()      → the volume set for src/data/camera-volumes.js volumesFor() (one interior volume per plan)
//   ins.update(camera, dtS, hero { x, y, z } (world), volume (topdown.volume))      every render frame
//   ins.state                → { inside, room, visible: [room ids], lit, … }; ins.stats; ins.plans (Map id → plan)
//
// What it does
//   - WALLS from the rooms: every room rectangle's edges on the plan grid; an edge two rooms share is one wall (a door
//     piece where the plan puts a door, nothing where it puts an opening), an edge with one room is an outer wall (the
//     hole's south side = the facade: stone outside, panelling inside, the deep-set round windows, the round front
//     door). Runs are filled with 2 m modules stretched to fit, the corners closed by half a wall thickness.
//   - MERGE CELLS (kit.js `cell`): every room's floor + furniture is one draw (`kit-props-<plan>-<room>`), the walls one
//     draw (`kit-wall-<plan>-walls`), the hole's facade one (`kit-wall-<plan>-facade`), the roof / hill cap one
//     (`kit-roof-<plan>-cap` | `-roof`, the W-29 roof cut hides it by that name). A hobbit-hole of 12 rooms ≈ 16 draws.
//   - PER-ROOM PORTALS ("szobánkénti portál-kivágás"): the room the hero stands in and the rooms one door / opening
//     away are drawn and their hearths / lamps lit; the others keep their walls but not their floors and furniture
//     (dark), and the whole interior (walls, rooms, caps) is hidden while the hero is outside the plan (the facade, the
//     hill cap or the roof stand for it). The hearths and lamps are ANCHORS (the kit's `fire` field); a small POOL of
//     the atmosphere's fires (≤ LIT_MAX: one hearth + two lamps, fewer if the scene's fire slots — 8, src/fx/fire.js —
//     are taken) moves to the nearest anchors of the visible rooms (the local-light budget is 8 per view, 4 per
//     draw: src/render/locallights.js).
//   - THE CUT-AWAY (W-29 occlusion): the camera volume of the plan is an INTERIOR volume (11 m, −58°), so the
//     occlusion hides the roof / hill cap by name and cuts the walls on the camera side of the hero to a 1.2 m stub;
//     this module adds the stub CAPS (`interior-wallcaps`, one draw): a dark top face inside every wall at the stub
//     height — invisible while the wall stands, the cut section where the wall is cut away (TERV-2 1.2 "külön wallcap
//     háló").
//   - THE PORTAL FROM OUTSIDE: crossing the front door / building door puts the hero in the interior volume — the
//     camera eases in over 1 s (topdown.js), the atmosphere blends to its `indoor` preset (src/data/atmos.js; no sun,
//     no shadow map, a warm dim ambient), the rooms behind the door appear. No loading, no new program.
//   - THE MOON through the round windows: the window glass and the moonlit floor patches glow with the kit's cool
//     channel (kit.glowCool) — setMoon(0..1) (dusk / night).
// Everything is created before the warm-up; afterwards only visibility, uniforms and light switches change.
// (No top-level three.js import: expandPlan() runs in the node QA, qa/camera/interior.mjs.)
import { TOPDOWN } from '../camera/config.js';

export const INTERIOR_FORMAT = 'souls-interior-1';
/** The trial floor plans (W-36): Bag End, a small inn taproom, the mill floor. */
export const INTERIOR_PLANS = Object.freeze({
  'bag-end': 'assets/props/kit-hole/plans/bag-end.json',
  inn: 'assets/props/kit-hole/plans/inn.json',
  mill: 'assets/props/kit-hole/plans/mill.json',
});
/** At most this many interior fires (hearths, lamps) lit at once, nearest first: the pool's kinds in order. */
export const LIT_MAX = 4;
/**
 * W-37 (the W-36 headroom): the dynamic-resolution CAP inside an interior, per quality tier — the full-screen interior
 * is pixel-bound (the hall 13.9–16.4 ms GPU on the UHD 630, ∝ the pixels: neither the style, the fog, the shadows nor
 * the MSAA moved it). Inside, the pipeline's dynres (render/dynres.js) may not go above this scale; outside: 1.0.
 */
// (measured at Közepes: 2 lights alone 15.6 ms, + the 0.85 cap 15.8 ms — the upscaling composite ate the saving, so
// only the Alacsony tier keeps a cap)
export const INTERIOR_RES_CAP = Object.freeze({ low: 0.85, medium: 1, high: 1 });
/**
 * W-37: the per-draw local-light budget inside (render/locallights.js setPerDraw): measured in the hall at night, each
 * per-pixel light of the shared selection cost ~1.3 ms GPU on the full-screen floor / walls (4 → 2: −2.6 ms). The two
 * most important lights of the view stay (the hearth and the nearest lantern).
 */
export const INTERIOR_LIGHTS = Object.freeze({ low: 2, medium: 2, high: 4 });
export const FIRE_POOL = Object.freeze(['hearth', 'lantern', 'lantern', 'hearth']);
const EPS = 1e-3;

// ------------------------------------------------------------------------------------------------ plan expansion

/**
 * Expands a floor plan into kit placement items (map metres; `at` = the plan origin) + the walls, rooms, portals and
 * the camera volume. Pure (node QA): `meta(id)` returns a kit piece's index entry (length, thick, capGap, opening …).
 */
export function expandPlan(plan, { at = [0, 0], y = 0, meta }) {
  if (plan.format !== INTERIOR_FORMAT) throw new Error(`interior: unknown plan format ${plan.format}`);
  const id = plan.id;
  const ox = at[0];
  const oy = at[1];
  const hole = plan.kind === 'hole';
  const K = plan.kits; // { wall, door, outer?, window?, front?, floor }
  const items = [];
  const walls = []; //   { kit, o, c, s (centre along), len, thick, gap, cell, special }
  const problems = [];
  const rooms = plan.rooms.map((r) => ({ ...r, cell: `${id}-${r.id}`, x0: Math.min(r.rect[0], r.rect[2]), y0: Math.min(r.rect[1], r.rect[3]), x1: Math.max(r.rect[0], r.rect[2]), y1: Math.max(r.rect[1], r.rect[3]) }));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const wallCell = `${id}-walls`;
  const southY = Math.min(...rooms.map((r) => r.y0));
  const facadeCell = hole ? `${id}-facade` : wallCell;

  // --- the wall lines: every room edge (o 'h': along x at y = c; 'v': along y at x = c), side +1 / −1 of the room
  const lines = new Map();
  const addSeg = (o, c, a, b, room, side) => {
    const k = `${o}:${c}`;
    if (!lines.has(k)) lines.set(k, { o, c, segs: [] });
    lines.get(k).segs.push({ a, b, room, side });
  };
  for (const r of rooms) {
    addSeg('h', r.y0, r.x0, r.x1, r.id, 1);
    addSeg('h', r.y1, r.x0, r.x1, r.id, -1);
    addSeg('v', r.x0, r.y0, r.y1, r.id, 1);
    addSeg('v', r.x1, r.y0, r.y1, r.id, -1);
  }
  const onLine = (o, c, p) => (o === 'h' ? Math.abs(p[1] - c) < 0.01 : Math.abs(p[0] - c) < 0.01);
  const along = (o, p) => (o === 'h' ? p[0] : p[1]);
  const portals = [];
  for (const d of plan.doors || []) portals.push({ kind: 'door', at: d.at, rooms: d.rooms });
  for (const d of plan.openings || []) portals.push({ kind: 'opening', at: d.at, w: d.w, rooms: d.rooms });
  if (plan.front) portals.push({ kind: 'front', at: plan.front.at, rooms: [plan.front.room, 'outside'], closed: !!plan.front.closed });
  for (const d of plan.outerDoors || []) portals.push({ kind: 'front', at: d.at, rooms: [d.room, 'outside'], piece: d.kit });

  for (const L of lines.values()) {
    const pts = [...new Set(L.segs.flatMap((s) => [s.a, s.b]))].sort((a, b) => a - b);
    const elems = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const m = (a + b) / 2;
      const plus = L.segs.filter((s) => s.side > 0 && s.a <= m && s.b >= m).map((s) => s.room);
      const minus = L.segs.filter((s) => s.side < 0 && s.a <= m && s.b >= m).map((s) => s.room);
      if (!plus.length && !minus.length) continue;
      // an opening on this line covering the piece: no wall
      const open = (plan.openings || []).some((op) => onLine(L.o, L.c, op.at) && Math.abs(along(L.o, op.at) - m) < op.w / 2 - EPS);
      if (open) continue;
      const shared = plus.length && minus.length;
      // the hole's facade: an outer edge along x on the plan's southmost line whose room lies north of it (the outside
      // is south, towards the camera); every other outer edge runs into the hill (a plain panelled wall)
      const facade = hole && !shared && L.o === 'h' && plus.length > 0 && Math.abs(L.c - southY) < EPS && K.outer;
      elems.push({ a, b, kind: facade ? 'facade' : 'wall', rooms: [...plus, ...minus] });
    }
    // runs of the same kind
    const runs = [];
    for (const e of elems) {
      const last = runs[runs.length - 1];
      if (last && last.kind === e.kind && Math.abs(last.b - e.a) < EPS) last.b = e.b;
      else runs.push({ ...e });
    }
    for (const run of runs) {
      const plain = run.kind === 'facade' ? K.outer : K.wall;
      const thick = meta(plain).thick ?? 0.3;
      // close the corners: half the wall's thickness past each end
      const a = run.a - thick / 2;
      const b = run.b + thick / 2;
      // the special pieces on this run (doors, windows, the front door) at their centres
      const specials = [];
      for (const pt of portals) {
        if (pt.kind === 'opening' || !onLine(L.o, L.c, pt.at)) continue;
        const s = along(L.o, pt.at);
        if (s < run.a - EPS || s > run.b + EPS) continue;
        // W-40a: a CLOSED front door (TERV-2 3.4: Bag End's round door never opens in the prologue) — the plain facade
        // module in the opening, the closed round door laid on its two faces below
        const kit = pt.kind === 'front' ? (pt.closed ? K.outer || K.wall : pt.piece || K.front) : K.door;
        specials.push({ s, kit });
      }
      for (const w of plan.windows || []) {
        if (!onLine(L.o, L.c, w.at)) continue;
        const s = along(L.o, w.at);
        if (s < run.a - EPS || s > run.b + EPS) continue;
        specials.push({ s, kit: w.kit || (run.kind === 'facade' ? K.window : K.innerWindow || K.window) });
      }
      specials.sort((p, q) => p.s - q.s);
      let cur = a;
      const fill = (from, to) => {
        const len = to - from;
        if (len < 0.05) return;
        const L0 = meta(plain).length || 2;
        const n = Math.max(1, Math.round(len / L0));
        const k = len / (n * L0);
        for (let j = 0; j < n; j++) walls.push({ kit: plain, o: L.o, c: L.c, s: from + (j + 0.5) * k * L0, len: k * L0, k, thick, gap: 0, cell: run.kind === 'facade' ? facadeCell : wallCell });
      };
      for (const sp of specials) {
        const m = meta(sp.kit);
        const L0 = m.length || 2;
        const s0 = sp.s - L0 / 2;
        if (s0 < cur - 0.02) problems.push(`${id}: ${sp.kit} at ${sp.s.toFixed(2)} on ${L.o}${L.c} overlaps (${s0.toFixed(2)} < ${cur.toFixed(2)})`);
        fill(cur, s0);
        walls.push({ kit: sp.kit, o: L.o, c: L.c, s: sp.s, len: L0, k: 1, thick: m.thick ?? thick, gap: m.capGap ?? 0, cell: run.kind === 'facade' || sp.kit === K.front ? facadeCell : wallCell, special: true });
        cur = sp.s + L0 / 2;
      }
      fill(cur, b);
    }
  }
  // the wall items (map: h-lines yaw 0 — the front +z faces south; v-lines yaw 90)
  for (const w of walls) {
    const p = w.o === 'h' ? [ox + w.s, oy + w.c] : [ox + w.c, oy + w.s];
    items.push({ kit: w.kit, at: p, yaw: w.o === 'h' ? 0 : 90, y, sink: 0, scale: [w.k, 1, 1], cell: w.cell, layer: 'wall' });
  }
  // W-40a: the closed round front door — the kit-common round door on the facade's outer face (the facade's cell)
  // and, turned round, on its inner face (the entrance room's cell: shown with the room)
  if (plan.front?.closed) {
    const fr = rooms.find((r) => r.id === plan.front.room);
    const th = (meta(K.outer || K.wall).thick ?? 0.6) / 2;
    const dk = plan.front.doorKit || 'house_door_round';
    items.push({ kit: dk, at: [ox + plan.front.at[0], oy + plan.front.at[1] - th - 0.04], yaw: 0, y: y + (plan.front.doorLift ?? 0.1), sink: 0, cell: facadeCell, layer: 'wall' });
    if (fr) items.push({ kit: dk, at: [ox + plan.front.at[0], oy + plan.front.at[1] + th + 0.04], yaw: 180, y: y + (plan.front.doorLift ?? 0.1), sink: 0, cell: fr.cell, layer: 'props' });
  }

  // --- the hall's arch ribs (the tube): on both long walls every `step` m, not at the doors / openings
  if (plan.ribs) {
    const r = roomById.get(plan.ribs.room);
    const t = (meta(K.wall).thick ?? 0.3) / 2;
    const clear = (x, yLine) => portals.every((pt) => !(onLine('h', yLine, pt.at) && Math.abs(pt.at[0] - x) < (pt.w ? pt.w / 2 + 0.3 : 0.85)));
    for (let x = r.x0 + (plan.ribs.step || 2) / 2; x < r.x1 - 0.3; x += plan.ribs.step || 2) {
      if (clear(x, r.y0)) items.push({ kit: 'hole_rib', at: [ox + x, oy + r.y0 + t], yaw: 180, y, sink: 0, cell: wallCell });
      if (clear(x, r.y1)) items.push({ kit: 'hole_rib', at: [ox + x, oy + r.y1 - t], yaw: 0, y, sink: 0, cell: wallCell });
    }
  }

  // --- floors (2 m tiles stretched to the room) and the furniture, one merge cell per room
  for (const r of rooms) {
    const fk = r.floor || K.floor;
    const w = r.x1 - r.x0;
    const d = r.y1 - r.y0;
    const nx = Math.max(1, Math.round(w / 2));
    const ny = Math.max(1, Math.round(d / 2));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        items.push({ kit: fk, at: [ox + r.x0 + (i + 0.5) * (w / nx), oy + r.y0 + (j + 0.5) * (d / ny)], yaw: 0, y, sink: 0, scale: [w / nx / 2, 1, d / ny / 2], cell: r.cell, layer: 'props' });
      }
    }
    for (const it of r.items || []) {
      items.push({ kit: it.kit, at: [ox + it.at[0], oy + it.at[1]], yaw: it.yaw || 0, y: y + (it.lift || 0), sink: 0, scale: it.scale, cell: r.cell, layer: 'props' });
    }
  }
  // the moonlit floor patches inside the round windows (cool glow, dusk / night)
  for (const w of plan.windows || []) {
    if (!w.moon) continue;
    const r = rooms.find((q) => w.at[0] > q.x0 && w.at[0] < q.x1 && Math.abs(w.at[1] - q.y0) < 0.01);
    if (r) items.push({ kit: 'hole_moonpatch', at: [ox + w.at[0], oy + w.at[1] + 1.25], yaw: 0, y, sink: 0, cell: r.cell, layer: 'props' });
  }

  // --- the shell: the earth between the rooms, the hill cap (hole) or the roof (building), the chimney
  const bx0 = Math.min(...rooms.map((r) => r.x0));
  const by0 = Math.min(...rooms.map((r) => r.y0));
  const bx1 = Math.max(...rooms.map((r) => r.x1));
  const by1 = Math.max(...rooms.map((r) => r.y1));
  const sh = plan.shell || {};
  const roofName = hole ? `${id}-cap` : `${id}-roof`;
  const maxThick = Math.max(...walls.map((w) => w.thick), 0.3);
  if (hole) {
    const mx = sh.margin ?? 3;
    const my = sh.marginN ?? 2;
    // the cap's south edge sits just behind the facade's outer face
    const front = by0 - (meta(K.outer).thick ?? 0.6) / 2 + 0.05;
    const back = by1 + my;
    const W = bx1 - bx0 + 2 * mx;
    const D = back - front;
    const cx = (bx0 + bx1) / 2;
    const cy = (front + back) / 2;
    items.push({ kit: 'hole_earth', at: [ox + cx, oy + cy], yaw: 0, y: y + 0.04, sink: 0, scale: [W / 4, 1, D / 4], cell: `${id}-shell`, layer: 'props' });
    // (W-38 / W-40a: `shell.cap` swaps the cap piece — kit-shire's smial_hillcap keeps the hole_hillcap convention)
    items.push({ kit: sh.cap || 'hole_hillcap', at: [ox + cx, oy + cy], yaw: 0, y, sink: 0, scale: [W / 4, sh.capH ?? 5.6, D / 4], group: roofName, layer: 'roof' });
    for (const c of sh.chimneys || []) items.push({ kit: 'house_chimney', at: [ox + c[0], oy + c[1]], yaw: 0, y: y + (c[2] ?? 4.6), sink: 0, group: roofName, layer: 'roof' });
  } else {
    const w = bx1 - bx0;
    const d = by1 - by0;
    const H = sh.wallH ?? 3;
    items.push({ kit: sh.roof || 'house_roof', at: [ox + (bx0 + bx1) / 2, oy + (by0 + by1) / 2], yaw: 0, y: y + H - 0.05, sink: 0, scale: [w / 4, sh.roofH ?? 1.2, d / 4], group: roofName, layer: 'roof' });
    for (const c of sh.chimneys || []) items.push({ kit: 'house_chimney', at: [ox + c[0], oy + c[1]], yaw: 0, y: y + (c[2] ?? H - 0.6), sink: 0, group: roofName, layer: 'roof' });
  }
  // --- the camera volume (map metres): the rooms' box; the cut box = the walls' outer footprint
  const pad = maxThick / 2 + 0.05;
  const volume = {
    id: `w36-${id}`,
    kind: 'interior',
    box: [ox + bx0, oy + by0, ox + bx1, oy + by1],
    yaw: plan.camera?.yaw ?? 0,
    ...(plan.camera?.dist ? { dist: plan.camera.dist } : {}),
    ...(plan.camera?.pitch ? { pitch: plan.camera.pitch } : {}),
    floor: y,
    ceiling: plan.ceiling ?? 2.4,
    cut: [ox + bx0 - pad, oy + by0 - pad, ox + bx1 + pad, oy + by1 + pad],
    roofs: [`kit-roof-${roofName}`],
  };
  // adjacency through the portals
  const adj = new Map(rooms.map((r) => [r.id, new Set()]));
  for (const pt of portals) {
    const [a, b] = pt.rooms;
    if (adj.has(a) && adj.has(b)) {
      adj.get(a).add(b);
      adj.get(b).add(a);
    }
  }
  return { id, plan, items, walls, rooms, portals, adj, volume, problems, origin: [ox, oy], y, roofName, wallCell, facadeCell, shellCell: `${id}-shell`, bbox: [ox + bx0, oy + by0, ox + bx1, oy + by1] };
}

// ------------------------------------------------------------------------------------------------ runtime

/**
 * @param {object} ctx
 * @param {object} o  { scene, atmos?, phys?, plans: [{ url | plan, at: [x, y] (map), y? (world floor) }], yard?: url (a
 *                    kit placement file, souls-kitplace-1, for the outdoor dressing round the interiors) }
 */
export async function createInteriors(ctx, o = {}) {
  const THREE = ctx.THREE || (await import('three'));
  const { createKit } = await import('./kit.js');
  const scene = o.scene || ctx.scene;
  const kit = await createKit(ctx, { scene, terrain: null, atmos: o.atmos || null, phys: o.phys || ctx.phys || null });
  kit.root.name = 'interiors';
  await kit.loadKit('common');
  await kit.loadKit('hole');
  // W-40a (the W-38 hand-over): the Shire kit too when a plan's shell asks for one of its pieces (smial_hillcap) or o.kits does
  const extraKits = new Set(o.kits || []);
  for (const spec of o.plans || []) if (spec.plan?.shell?.cap?.startsWith('smial_')) extraKits.add('shire');
  if (o.shireCap) extraKits.add('shire');
  for (const k of extraKits) if (k !== 'common' && k !== 'hole') await kit.loadKit(k);
  const meta = (pid) => {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(pid);
      if (p) return p.meta;
    }
    throw new Error(`interior: unknown piece ${pid}`);
  };
  const plans = new Map();
  for (const spec of o.plans || []) {
    const plan = spec.plan || (await ctx.assets.json(spec.url));
    if (plan.shell?.cap?.startsWith('smial_')) await kit.loadKit('shire'); // (W-40a; loadKit is idempotent)
    const ex = expandPlan(plan, { at: spec.at || [0, 0], y: spec.y ?? 0, meta });
    if (ex.problems.length) console.warn('interior:', ex.problems.join('; '));
    kit.place(ex.items);
    plans.set(ex.id, ex);
  }
  if (o.yard) {
    const Y = await ctx.assets.json(o.yard);
    kit.place(Y.items || []);
  }
  kit.build();

  // --- per plan: its meshes, its fires, its stub caps
  const byName = new Map(kit.staticMeshes.map((m) => [m.name, m]));
  const capPos = [];
  const capCol = [];
  const CAP = new THREE.Color('#3b2a1c').convertSRGBToLinear();
  const fires = [];
  for (const ex of plans.values()) {
    ex.mesh = {
      walls: byName.get(`kit-wall-${ex.wallCell}`) || null,
      facade: ex.facadeCell !== ex.wallCell ? byName.get(`kit-wall-${ex.facadeCell}`) || null : null,
      roof: byName.get(`kit-roof-${ex.roofName}`) || null,
      shell: byName.get(`kit-props-${ex.shellCell}`) || null,
      rooms: new Map(ex.rooms.map((r) => [r.id, [byName.get(`kit-props-${r.cell}`), byName.get(`kit-wall-${r.cell}`)].filter(Boolean)])),
    };
    // the stub caps: a top face inside each wall piece at floor + the stub height, the doorway left open
    const yc = ex.y + TOPDOWN.wallcapHeight + 0.004;
    for (const w of ex.walls) {
      const half = w.len / 2;
      const t = w.thick / 2 - 0.004;
      const g = (w.gap * w.k) / 2;
      const spans = g > 0 ? [[-half, -g], [g, half]] : [[-half, half]];
      for (const [a, b] of spans) {
        if (b - a < 0.02) continue;
        // corners in (along, across) → map → world (X = x, Z = −y)
        const P = [[a, -t], [b, -t], [b, t], [a, t]].map(([s, q]) => (w.o === 'h' ? [ex.origin[0] + w.s + s, -(ex.origin[1] + w.c + q)] : [ex.origin[0] + w.c + q, -(ex.origin[1] + w.s + s)]));
        for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
          // wind them upwards
          const ax = P[j][0] - P[i][0], az = P[j][1] - P[i][1], bx = P[k][0] - P[i][0], bz = P[k][1] - P[i][1];
          const up = az * bx - ax * bz > 0;
          const tri = up ? [i, j, k] : [i, k, j];
          for (const v of tri) {
            capPos.push(P[v][0], yc, P[v][1]);
            capCol.push(CAP.r, CAP.g, CAP.b);
          }
        }
      }
    }
  }
  const caps = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(capPos.length / 3), 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = 'interior-wallcaps';
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.visible = false;
    kit.root.add(m);
    return m;
  })();
  // the hearths and lamps of the rooms (the kit's `fire` anchors) and the fire pool that visits them
  const pool = [];
  if (o.atmos?.fires) {
    for (const inst of kit.instances) {
      const F = inst.piece.meta.fire;
      if (!F || !inst.cell) continue;
      const ex = [...plans.values()].find((p) => inst.cell.startsWith(`${p.id}-`));
      if (!ex) continue;
      const room = ex.rooms.find((r) => r.cell === inst.cell);
      const c = Math.cos(inst.rotY);
      const sn = Math.sin(inst.rotY);
      const X = inst.X + F[0] * c + F[2] * sn;
      const Z = inst.Z - F[0] * sn + F[2] * c;
      fires.push({ kind: F[3] || 'hearth', plan: ex.id, room: room?.id || null, X, Y: inst.Y + F[1], Z, d: 0, used: false });
    }
    const { MAX_FIRES } = await import('../fx/fire.js');
    const free = Math.max(0, MAX_FIRES - o.atmos.fires.fires.length);
    for (const kind of FIRE_POOL.slice(0, Math.min(LIT_MAX, free))) pool.push({ kind, fire: o.atmos.fires.add({ kind, position: [0, -50, 0], lit: false }), at: null });
  }

  const state = { inside: null, room: null, visible: [], lit: 0, moon: 0, roomDraws: 0, resCap: 1 };
  let resCap = 1; // W-37: the dynres cap in force
  let lightBudget = null; // W-37: the per-draw light budget in force (null: the default)
  const stats = { plans: plans.size, rooms: 0, walls: 0, fires: fires.length, pool: pool.length, caps: capPos.length / 9, updateMs: 0, build: kit.stats };
  for (const ex of plans.values()) {
    stats.rooms += ex.rooms.length;
    stats.walls += ex.walls.length;
  }
  let moon = 0;
  // the first frames draw EVERY interior mesh (no culling, nothing hidden): their buffers reach the GPU now, not with
  // a hitch when the hero first walks through a door
  const warmMeshes = [...kit.staticMeshes, caps];
  let warmFrames = 3;
  let warmCulled = false;
  let warmJustEnded = false;
  for (const m of warmMeshes) m.frustumCulled = false;
  let lastRoom = new Map(); // plan id → room id (holds while the hero stands in a doorway)
  const wantLit = [];

  /** The plan room containing a map point (null: none). */
  function roomAt(ex, x, y) {
    for (const r of ex.rooms) if (x >= r.x0 + ex.origin[0] - EPS && x <= r.x1 + ex.origin[0] + EPS && y >= r.y0 + ex.origin[1] - EPS && y <= r.y1 + ex.origin[1] + EPS) return r.id;
    return null;
  }

  const api = {
    kit,
    plans,
    fires,
    pool,
    caps,
    state,
    stats,
    expandPlan,
    /** The camera volume set (CAMERA_VOLUMES shape, map metres) of these interiors: volumesFor(id, { [id]: set }). */
    cameraVolumes(base = { yaw: 0 }) {
      return { base, volumes: [...plans.values()].map((p) => p.volume), occluders: [], vistas: [] };
    },
    /** The moon through the round windows: 0 (day) … 1 (night). */
    setMoon(k) {
      moon = Math.max(0, Math.min(1, k));
    },
    roomAt(planId, x, y) {
      const ex = plans.get(planId);
      return ex ? roomAt(ex, x, y) : null;
    },
    /**
     * Every render frame: which interior the hero is in (the camera's volume decides — the same box), the visible
     * rooms through the portals, the fires, the stub caps, the atmosphere's indoor blend, then the kit's own update.
     */
    update(camera, dtS, hero, volume = null) {
      const t0 = performance.now();
      const hx = hero ? hero.x : 0;
      const hy = hero ? -hero.z : 0;
      const inside = volume && volume.kind === 'interior' ? [...plans.values()].find((p) => p.volume.id === volume.id) || null : null;
      state.inside = inside ? inside.id : null;
      state.visible.length = 0;
      state.roomDraws = 0;
      wantLit.length = 0;
      for (const ex of plans.values()) {
        const here = ex === inside;
        let room = here ? roomAt(ex, hx, hy) : null;
        if (here && !room) room = lastRoom.get(ex.id) || null;
        if (room) lastRoom.set(ex.id, room);
        if (!here) lastRoom.delete(ex.id);
        if (here) state.room = room;
        const vis = new Set();
        if (room) {
          vis.add(room);
          for (const n of ex.adj.get(room) || []) vis.add(n);
        }
        const hole = ex.plan.kind === 'hole';
        // outside: a hobbit-hole shows only its facade, hill cap and earth; a building keeps its walls (its exterior)
        if (ex.mesh.walls) ex.mesh.walls.userData.kitHidden = hole && !here;
        for (const [rid, meshes] of ex.mesh.rooms) {
          const show = vis.has(rid);
          for (const m of meshes) m.userData.kitHidden = !show;
          if (show && here) {
            state.visible.push(rid);
            state.roomDraws += meshes.length;
          }
        }
        if (here) for (const f of fires) if (f.plan === ex.id && f.room && vis.has(f.room)) wantLit.push(f);
      }
      if (!inside) state.room = null;
      // the pool visits the nearest anchors of the visible rooms, kind by kind
      for (const f of wantLit) {
        f.d = Math.hypot(f.X - (hero?.x ?? 0), f.Z - (hero?.z ?? 0));
        f.used = false;
      }
      wantLit.sort((a, b) => a.d - b.d);
      let lit = 0;
      for (const p of pool) {
        const f = wantLit.find((q) => !q.used && q.kind === p.kind) || null;
        if (f) {
          f.used = true;
          if (p.at !== f) p.fire.setPosition(f.X, f.Y, f.Z);
          if (!p.fire.lit) p.fire.setLit(true);
          lit++;
        } else if (p.fire.lit) p.fire.setLit(false);
        p.at = f;
      }
      state.lit = lit;
      caps.visible = !!inside;
      if (warmFrames > 0) {
        for (const m of warmMeshes) m.userData.kitHidden = false;
        caps.visible = true;
        warmFrames--;
      } else if (warmCulled === false) {
        warmCulled = true;
        warmJustEnded = true;
        for (const m of warmMeshes) m.frustumCulled = true;
      }
      // the atmosphere: the plan's preset inside (a hobbit-hole, the inn, the mill: 'indoor'), back outside
      const atmos = o.atmos;
      if (atmos) {
        if (inside) atmos.setInterior(1, inside.plan.atmos || 'indoor');
        else atmos.setInterior(0);
      }
      // W-37: the resolution cap inside (the dynres auto rule still steps below it; outside the cap is lifted)
      const pipe = o.pipeline || ctx.core?.pipeline || null;
      const want = inside ? INTERIOR_RES_CAP[pipe?.quality?.id || 'medium'] ?? 1 : 1;
      if (pipe?.dynres && want !== resCap) {
        pipe.dynres.setLimits(undefined, want);
        resCap = want;
      }
      const tierId = pipe?.quality?.id || 'medium';
      const lightsWant = inside ? INTERIOR_LIGHTS[tierId] ?? 4 : null;
      if (atmos?.lights?.setPerDraw && lightsWant !== lightBudget) {
        atmos.lights.setPerDraw(lightsWant);
        lightBudget = lightsWant;
      }
      state.lightBudget = lightBudget ?? 4;
      state.resCap = resCap;
      // the moon through the windows (the kit's cool glow channel), a little stronger inside
      const cool = kit.glowCool.value;
      const wantMoon = moon * (inside ? 0.6 : 0.8);
      cool.w += (wantMoon - cool.w) * Math.min(1, dtS * 2);
      state.moon = +cool.w.toFixed(3);
      kit.update(camera, dtS);
      // (the warm frames draw everything, also beyond the fog's far limit kit.update applies)
      if (warmFrames > 0 || warmJustEnded) {
        for (const m of warmMeshes) m.visible = warmFrames > 0 ? true : m.visible;
        warmJustEnded = false;
      }
      stats.updateMs = performance.now() - t0;
    },
    dispose() {
      for (const p of pool) p.fire.remove();
      caps.geometry.dispose();
      kit.dispose();
    },
  };
  return api;
}
