// The outdoor navigation grid (W-18, TERV 8.1 "Navigáció", D-29, JK-41): one byte per 1 m map cell over the playable
// tiles of an area, baked offline by tools/navbake/navbake.mjs from the W-11 heightfield, the W-14 stone set and the
// W-11 hole cells (barrow mouths). No three.js here: the module runs in node (the bake, qa/nav) and in the browser.
//
// Coordinates: MAP metres (x east, y north; TERV 3.1). Cell (cx, cy) covers [x0 + cx, x0 + cx + 1) × [y0 + cy, …).
// World: X = x, Z = -y (NOTES-W11).
//
// Cell byte:
//   bits 0-1  cost class: 0 blocked, 1 normal (1.0), 2 slope 25-35° or next to a blocked cell (1.6), 3 slope 35-40° (2.5)
//   bit 2     HOLE      a hole cell of the terrain (barrow trench / mouth): the barrow layer (waypoints.js) owns it
//   bit 3     STONE     a stone footprint (inflated by the agent radius)
//   bit 4     STEEP     steeper than the walk limit (40°; the controller's own limit is 45°)
//   bit 5     BOMBADIL  Bombadil's land (TERV 6.4 "nem lép Bombadil földjére"): walkable, avoided by enemy groups
//   bit 6     EDGE      outside the terrain or on the border ring
//
//   const g = createGrid({ x0, y0, w, h }, bytes);
//   g.cellOf(x, y) → index or -1 · g.walk(i, avoid) · g.cost(i) · g.lineClear(x0, y0, x1, y1, avoid)
export const CELL = Object.freeze({ COST: 3, HOLE: 4, STONE: 8, STEEP: 16, BOMBADIL: 32, EDGE: 64 });
/** Step cost of each cost class (index = the low two bits). */
export const COST = Object.freeze([0, 1, 1.6, 2.5]);
/** Region flags a group may avoid (group.avoid names → bits). */
export const REGION = Object.freeze({ bombadil: CELL.BOMBADIL });

/** 8-neighbour offsets (dx, dy) in direction order; the flow fields store these indices. */
export const DIRS = Object.freeze([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]);

/**
 * @param {{ x0: number, y0: number, w: number, h: number }} meta   map origin of cell (0, 0) and the size in cells
 * @param {Uint8Array} cells                                      w × h bytes, row-major (row = +y)
 */
export function createGrid(meta, cells) {
  const { x0, y0, w, h } = meta;
  if (cells.length !== w * h) throw new Error(`nav grid: ${cells.length} bytes for ${w} × ${h}`);

  const grid = {
    x0,
    y0,
    w,
    h,
    cells,
    /** Cell index of a map point, -1 outside. */
    cellOf(x, y) {
      const cx = Math.floor(x - x0);
      const cy = Math.floor(y - y0);
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return -1;
      return cy * w + cx;
    },
    /** Walkable for a mover avoiding the region bits `avoid`. */
    walk(i, avoid = 0) {
      if (i < 0) return false;
      const c = cells[i];
      return (c & CELL.COST) !== 0 && (c & avoid) === 0;
    },
    /** Step cost factor of a cell (0 = blocked). */
    cost(i) {
      return COST[cells[i] & CELL.COST];
    },
    /** Map centre of a cell index. */
    centreX: (i) => x0 + (i % w) + 0.5,
    centreY: (i) => y0 + Math.floor(i / w) + 0.5,
    /**
     * Is the straight walk from (ax, ay) to (bx, by) free? Every cell the segment touches (a supercover traversal,
     * Amanatides-Woo) must be walkable; a segment through a cell corner checks both side cells.
     */
    lineClear(ax, ay, bx, by, avoid = 0) {
      let cx = Math.floor(ax - x0);
      let cy = Math.floor(ay - y0);
      const ex = Math.floor(bx - x0);
      const ey = Math.floor(by - y0);
      if (!inside(cx, cy) || !inside(ex, ey)) return false;
      if (!ok(cx, cy, avoid)) return false;
      const dx = bx - ax;
      const dy = by - ay;
      const sx = dx > 0 ? 1 : -1;
      const sy = dy > 0 ? 1 : -1;
      const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
      const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
      const fx = ax - x0 - cx;
      const fy = ay - y0 - cy;
      let tmx = dx !== 0 ? (dx > 0 ? 1 - fx : fx) * tdx : Infinity;
      let tmy = dy !== 0 ? (dy > 0 ? 1 - fy : fy) * tdy : Infinity;
      let n = Math.abs(ex - cx) + Math.abs(ey - cy);
      while (n > 0) {
        if (Math.abs(tmx - tmy) < 1e-9) {
          // exactly through a corner: both side cells must be free (no squeezing between two blocked cells)
          if (!ok(cx + sx, cy, avoid) || !ok(cx, cy + sy, avoid)) return false;
          cx += sx;
          cy += sy;
          tmx += tdx;
          tmy += tdy;
          n -= 2;
        } else if (tmx < tmy) {
          cx += sx;
          tmx += tdx;
          n--;
        } else {
          cy += sy;
          tmy += tdy;
          n--;
        }
        if (!ok(cx, cy, avoid)) return false;
      }
      return true;
    },
  };

  function inside(cx, cy) {
    return cx >= 0 && cy >= 0 && cx < w && cy < h;
  }
  function ok(cx, cy, avoid) {
    if (!inside(cx, cy)) return false;
    const c = cells[cy * w + cx];
    return (c & CELL.COST) !== 0 && (c & avoid) === 0;
  }
  return grid;
}

/** The avoid mask of a list of region names (group.avoid). */
export function avoidMask(names) {
  let m = 0;
  for (const n of names || []) m |= REGION[n] || 0;
  return m;
}
