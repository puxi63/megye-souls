// W-69: the Shire's deep waters are not crossable — the Water (a Víz [ellenőrizendő]) and Bywater pool. The user
// (playtest): "folyón ne lehessen átmenni". The shallow waters stay wadeable as the design has them: the mill race (a
// dead-end inlet by the mill), the Marish ditches (W-40e: slow × 0.6, the TU-7 `noWaterSlow` talent), the Stock-brook's
// ford at the toll bridge (W-40e: its steep banks elsewhere already keep it a barrier); the Brandywine has its own walls
// (W-40f causeway-data.js WALLS: 78 m, not swimmable).
//
// The mechanism is W-40f's: invisible walls — here ACTOR_ONLY (actors are stopped; the camera, the weapons, the sight,
// the arrows pass) — along the deep waters' shores (rivers-data.js: where the ground meets the surface − 0.25 m, at
// most the drawn water's reach; the hero's feet get wet, never the deep bed). The crossings the design intends keep the walls but LOWERED under their walking surface:
//   bridge   the two-arched stone bridge (M04, the prologue's route: the mill → over the bridge → dawn)
//   rm2      RM-2, the sluice plank (lowered from the south bank, prologue.js); while it is raised the wall is whole
// Never a death trap: a hero (or an enemy) that ends up in the deep water anyway (an old drop pile, a QA / debug jump)
// is put back on the nearer dry bank; the first touch of a bank wall shows a short hint (once per 25 s).
//
// SAVE: nothing new; a drop pile (state.world.drop) lying in the deep water is moved to the dry bank on the load
// (additive: the same record, its x / y / h changed).
//
// Pure data + pure functions above `createShireRivers` (no three): the node QA (qa/areas/w69.mjs) builds the same walls.
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';
import { WATER } from './data.js';
import { RINGS } from './rivers-data.js';

/** The deep waters (data.js WATER names; their wall rings: rivers-data.js, tools/shire/gen-rivers.mjs). */
export const DEEP = Object.freeze(['shire-water', 'bywater-pool']);
export const WALL = Object.freeze({ half: 0.2, below: 4, above: 60, step: 0.25, overlap: 0.1, cap: 10 });

/**
 * The crossings (map metres): a rectangle round the crossing's axis (`c` its centre, `dir` the walking direction,
 * `half` [along, across]); the walls inside it stand only up to `top` (under the walking surface — qa/areas/w69.mjs
 * N2 checks the margin). `dynamic`: opened / shut at run time (setOpen).
 */
export const CROSSINGS = Object.freeze([
  // the two-arched bridge: its deck 3.6 m wide (the parapets' outer faces at ±1.8), the banks h ≈ 9.4. W-72: the
  // rectangle is the bridge's own footprint (14 m: its parapets' ends) — it reached 2 m past each end over the
  // embankment, and there the lowered wall left an opening beside the parapet's end down the embankment's flank
  Object.freeze({ id: 'bridge', c: Object.freeze([200, 519]), dir: Object.freeze([0, 1]), half: Object.freeze([7, 1.8]), top: 8.9, dynamic: false }),
  // RM-2: the plank (1.3 m) + its two ramps (prologue.js), x 345, from the south bank (y 486.5) to the north (y 511)
  Object.freeze({ id: 'rm2', c: Object.freeze([345, 498.75]), dir: Object.freeze([0, 1]), half: Object.freeze([13, 0.75]), top: 8.4, dynamic: true }),
]);
/**
 * Shallows cut out of the deep water (map rectangles [x0, y0, x1, y1]): the walls go round them. `millFront`: the
 * mill's south door (MO2) opens onto the Water's edge (W-40a) — its frontage stays wadeable from the mill race (the
 * yard → the race → the door), the Water beyond it does not.
 */
export const SHALLOWS = Object.freeze([
  Object.freeze({ id: 'millFront', rect: Object.freeze([163.0, 527.6, 182.6, 531.4]) }),
]);
const inShallow = (x, y) => SHALLOWS.some(({ rect: r }) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);

/** RM-2's walkway (prologue.js builds it when the plank is down): the plank's deck top and its ramps' far ends. */
export const RM2_WALK = Object.freeze({ x: 345, deck: 9.05, plank: Object.freeze([494.95, 505.45]), south: 486.5, north: 511.0, half: 0.65 });

export const HINT = 'Itt mély a Víz, nem lehet átgázolni. Kelj át a kőhídon!';
export const HINT_RM2 = 'Itt mély a Víz, nem lehet átgázolni. Kelj át a kőhídon vagy a zsilippallón!';

const bodies = () => WATER.filter((w) => DEEP.includes(w.name));

/** A ring's edges with its bounding box (cached). */
const RING = new Map();
function ringOf(w) {
  let r = RING.get(w.name);
  if (!r) {
    const pts = RINGS[w.name];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    r = { pts, box: [x0, y0, x1, y1] };
    RING.set(w.name, r);
  }
  return r;
}

/** Point in a ring (even–odd) and the nearest point of its outline: { inside, d, px, py }. */
export function ringNear(x, y, pts) {
  let inside = false;
  let best = Infinity;
  let px = x;
  let py = y;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j];
    const [bx, by] = pts[i];
    if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    const ex = bx - ax;
    const ey = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    const qx = ax + ex * t;
    const qy = ay + ey * t;
    const d = Math.hypot(x - qx, y - qy);
    if (d < best) {
      best = d;
      px = qx;
      py = qy;
    }
  }
  return { inside, d: best, px, py };
}

/** The crossing a map point lies in (its rectangle), or null. */
export function crossingAt(x, y, list = CROSSINGS) {
  for (const c of list) {
    const dx = x - c.c[0];
    const dy = y - c.c[1];
    const a = dx * c.dir[0] + dy * c.dir[1];
    const b = -dx * c.dir[1] + dy * c.dir[0];
    if (Math.abs(a) <= c.half[0] && Math.abs(b) <= c.half[1]) return c;
  }
  return null;
}

/**
 * Deep water at a map point: inside a deep body's wall ring, at least `margin` m from it (margin < 0: also up to
 * −margin m outside it). Returns { body, n: the ring's nearest point, depth: m inside (negative: outside) } or null.
 */
export function deepAt(x, y, margin = 0) {
  if (inShallow(x, y)) return null;
  for (const w of bodies()) {
    const R = ringOf(w);
    const m = Math.max(0, -margin);
    if (x < R.box[0] - m || x > R.box[2] + m || y < R.box[1] - m || y > R.box[3] + m) continue;
    const n = ringNear(x, y, R.pts);
    const depth = n.inside ? n.d : -n.d;
    if (depth > margin || (margin < 0 && depth >= margin)) return { body: w, n, depth };
  }
  return null;
}

/**
 * The wall pieces: [{ a: [x, y], b: [x, y], top, bottom, crossing: id | null, body }] — the deep bodies' rings without
 * the parts inside another deep body, cut where they enter / leave a crossing (there: `top` = the crossing's).
 */
export function riverWalls() {
  const list = bodies();
  const out = [];
  for (const w of list) {
    const ring = ringOf(w).pts;
    const level = w.level;
    for (let k = 0; k < ring.length; k++) {
      const A = ring[k];
      const B = ring[(k + 1) % ring.length];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1e-6) continue;
      const n = Math.max(1, Math.ceil(L / WALL.step));
      let run = null;
      const flush = () => {
        if (run && run.keep) out.push({ a: run.a, b: run.b, top: run.cross ? run.cross.top : level + WALL.above, bottom: level - WALL.below, crossing: run.cross?.id || null, body: w.name });
        run = null;
      };
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = A[0] + (B[0] - A[0]) * t;
        const y = A[1] + (B[1] - A[1]) * t;
        const inOther = list.some((o) => {
          if (o === w) return false;
          const q = ringNear(x, y, ringOf(o).pts);
          return q.inside && q.d > 0.05;
        });
        const keep = !inOther && !inShallow(x, y);
        const cross = keep ? crossingAt(x, y) : null;
        if (!run || run.keep !== keep || run.cross !== cross) {
          flush();
          run = { keep, cross, a: [x, y], b: [x, y] };
        } else run.b = [x, y];
      }
      flush();
    }
  }
  // the shallows' own edges where they stand in the deep water
  for (const sh of SHALLOWS) {
    const [x0, y0, x1, y1] = sh.rect;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (let k = 0; k < 4; k++) {
      const A = corners[k];
      const B = corners[(k + 1) % 4];
      const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / WALL.step));
      let run = null;
      for (let i = 0; i <= n; i++) {
        const x = A[0] + ((B[0] - A[0]) * i) / n;
        const y = A[1] + ((B[1] - A[1]) * i) / n;
        const w = list.find((o) => ringNear(x, y, ringOf(o).pts).inside);
        if (w && run) run.b = [x, y];
        else if (w) run = { a: [x, y], b: [x, y], w };
        else if (run) {
          out.push({ a: run.a, b: run.b, top: run.w.level + WALL.above, bottom: run.w.level - WALL.below, crossing: null, body: run.w.name });
          run = null;
        }
      }
      if (run) out.push({ a: run.a, b: run.b, top: run.w.level + WALL.above, bottom: run.w.level - WALL.below, crossing: null, body: run.w.name });
    }
  }
  return out.filter((p) => Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > 1e-3 || p.crossing);
}

/** The triangles of a wall piece (world: X = x, Z = −y), a thin box from `bottom` to `top`, overlapping its ends. */
export function wallTris(p, top = p.top) {
  const dx = p.b[0] - p.a[0];
  const dy = p.b[1] - p.a[1];
  const L = Math.hypot(dx, dy);
  const ux = L > 1e-6 ? dx / L : 1;
  const uy = L > 1e-6 ? dy / L : 0;
  const ov = p.crossing ? 0.02 : WALL.overlap; // (a crossing's lowered piece does not reach into the high wall's gap)
  const hl = L / 2 + ov;
  const cx = (p.a[0] + p.b[0]) / 2;
  const cy = (p.a[1] + p.b[1]) / 2;
  const t = boxTris(-hl, p.bottom, -WALL.half, hl, top, WALL.half);
  const tris = [];
  // local (a along, b across) → map (x, y) → world (X, Z = −y)
  for (let i = 0; i < t.length; i += 3) tris.push(cx + t[i] * ux - t[i + 2] * uy, t[i + 1], -(cy + t[i] * uy + t[i + 2] * ux));
  return tris;
}

/** The nearest dry point on the bank (map), `pad` m outside the wall ring, for a point in the deep water. */
export function dryBank(x, y, pad = 1.2) {
  let px = x;
  let py = y;
  for (let it = 0; it < 6; it++) {
    const hit = deepAt(px, py, -pad);
    if (!hit) break;
    const { n } = hit;
    // out through the nearest outline point (from inside: towards it; from just outside: away from it)
    let ox = n.px - px;
    let oy = n.py - py;
    let l = Math.hypot(ox, oy);
    if (!n.inside) {
      ox = -ox;
      oy = -oy;
    }
    if (l < 1e-3) {
      ox = 1;
      oy = 0;
      l = 1;
    }
    px = n.px + (ox / l) * (pad + 0.05);
    py = n.py + (oy / l) * (pad + 0.05);
  }
  return [px, py];
}

/** RM-2's ramps (prologue.js): a slab from (y0, h0) to (y1, h1) along x = RM2_WALK.x — world triangles. */
export function rampTris(y0, h0, y1, h1, half = RM2_WALK.half, th = 0.3) {
  const x0 = RM2_WALK.x - half;
  const x1 = RM2_WALK.x + half;
  const P = (x, y, h) => [x, h, -y];
  const tris = [];
  const quad = (a, b, c, d) => tris.push(...a, ...b, ...c, ...a, ...c, ...d);
  const t0 = [P(x0, y0, h0), P(x1, y0, h0)];
  const t1 = [P(x0, y1, h1), P(x1, y1, h1)];
  const b0 = [P(x0, y0, h0 - th), P(x1, y0, h0 - th)];
  const b1 = [P(x0, y1, h1 - th), P(x1, y1, h1 - th)];
  quad(t0[0], t0[1], t1[1], t1[0]);
  quad(b0[0], b1[0], b1[1], b0[1]);
  quad(b0[0], t0[0], t1[0], b1[0]);
  quad(b0[1], b1[1], t1[1], t0[1]);
  quad(b0[0], b0[1], t0[1], t0[0]);
  quad(b1[0], t1[0], t1[1], b1[1]);
  return tris;
}

/**
 * The run-time part: the walls into phys.statics (ACTOR_ONLY), RM-2's piece swapped when the plank goes down, the
 * bank hint, the deep-water rescue, the drop pile's move on the load. `o`: { phys, hero, text, campaign, groundY }.
 */
export function createShireRivers(ctx, o) {
  const { phys, hero, text, campaign } = o;
  const pieces = riverWalls();
  const open = { rm2: !!campaign?.state?.world?.shire?.opened?.rm2 };
  const handles = new Map(); // piece → static handle
  const stats = { pieces: pieces.length, tris: 0, hints: 0, rescues: 0, pileMoved: 0 };
  const add = (p) => {
    const lowered = p.crossing && (!CROSSINGS.find((c) => c.id === p.crossing).dynamic || open[p.crossing]);
    const tris = wallTris(p, lowered ? p.top : (WATER.find((w) => w.name === p.body)?.level ?? 7.8) + WALL.above);
    stats.tris += tris.length / 9;
    handles.set(p, phys.statics.addTriangles(tris, { cat: CAT.ACTOR_ONLY, name: `shire-river-${p.crossing || 'bank'}` }));
  };
  for (const p of pieces) add(p);
  /** A dynamic crossing opened / shut (RM-2: the plank lowered): its wall pieces rebuilt. */
  function setOpen(id, on) {
    if (open[id] === !!on) return;
    open[id] = !!on;
    for (const p of pieces) {
      if (p.crossing !== id) continue;
      const h = handles.get(p);
      if (h) phys.statics.remove(h);
      add(p);
    }
  }

  // the drop pile in the deep water (an older save) → the dry bank (the same record)
  {
    const d = campaign?.state?.world?.drop;
    if (d && d.area === 'shire' && Number.isFinite(d.x) && Number.isFinite(d.y) && deepAt(d.x, d.y)) {
      const [x, y] = dryBank(d.x, d.y);
      d.x = +x.toFixed(3);
      d.y = +y.toFixed(3);
      const g = o.groundY ? o.groundY(x, -y) : NaN;
      if (Number.isFinite(g)) d.h = +g.toFixed(3);
      campaign.prog?.entities?.pile?.place?.({ X: d.x, Y: d.h, Z: -d.y });
      campaign.prog?.save?.();
      stats.pileMoved++;
    }
  }

  let near = 0;
  let lastHint = -1e9;
  function step(frame) {
    if (!hero?.fighter?.alive || frame % 6 !== 0) return;
    const x = hero.actor.x;
    const y = -hero.actor.z;
    // the rescue: deep in, down in the water (a crossing's deck stands higher: off it — a fall from the plank — counts)
    const hit = deepAt(x, y, 0.15);
    const cr = hit ? crossingAt(x, y) : null;
    if (hit && hero.actor.y < (cr ? cr.top : hit.body.level + 1.0)) {
      const [bx, by] = dryBank(x, y);
      hero.teleport(bx, -by, hero.actor.yaw);
      stats.rescues++;
      lastHint = -1e9;
    }
    // the hint: at the wall (within 0.7 m of its line: pressed against it) for half a second
    const atWall = !crossingAt(x, y) && !!deepAt(x, y, -0.7);
    near = atWall ? near + 1 : 0;
    if (near >= 5 && frame - lastHint > 25 * 60) {
      lastHint = frame;
      stats.hints++;
      text?.show?.('toast', Math.abs(x - RM2_WALK.x) < Math.abs(x - 200) ? HINT_RM2 : HINT, { frames: 240 }); // (RM-2 named near it)
    }
  }
  return {
    pieces,
    stats,
    setOpen,
    isOpen: (id) => !!open[id],
    step,
    dispose() {
      for (const h of handles.values()) phys.statics.remove(h);
      handles.clear();
    },
  };
}
