// W-29: the camera volumes of the 3/4 camera (TERV-2 1.2) per area — where the fixed camera yaw changes, which rooms
// are interiors (closer, steeper camera; roof hidden, camera-side walls cut to a stub), which props are `occluder`s,
// and the scripted vista cameras. Read by src/camera/topdown.js through volumesFor(areaId).
//
// Coordinates are MAP metres like area.json (x east, y north; world = (x, −y)). Yaw: degrees CLOCKWISE from north,
// the TERV-2 convention — 0 = the camera stands south and looks north, +90 = it stands west and looks east.
//
//   volume  { id, box: [x0, y0, x1, y1] (map), yaw?, dist?, pitch?, fov?, kind?: 'outdoor' | 'interior',
//             floor?: world y of the interior floor, ceiling?: room height (m, default 2.6),
//             cut?: [x0, y0, x1, y1] (the walls' outer footprint),
//             roofs?: [object names hidden inside], y?: [y0, y1] (world, optional),
//             barrow?: W-46 the barrow id (cutaway.js), noGuard?: W-46 no terrain guard (the mound above is cut away) }
//   occluder { name (scene object name), kind: 'occluder' | 'crown' | 'roof' | 'wall' | 'ceiling' }
//             occluder / crown: dithered away inside the camera → hero capsule (crown: a wider circle);
//             roof: an occluder outside, hidden inside an interior volume that lists it;
//             wall: an occluder outside, cut to a stub on the camera side inside an interior volume;
//             ceiling: an occluder outside, cut above the room height inside an interior volume (the furniture of
//             the same merged mesh stays).
//   vista   { id, trigger: [x, y, r] (map), focus: [x, y, up], yaw, pitch?, dist?, dur? (s), once? (default true) }
//
// When several volumes contain the hero the smallest one wins. Outside every volume the area's `base` applies.
// W-46: the whole Barrow-downs slice on the 3/4 camera — the W-29 test volumes became its outdoor volumes (plus the
// saucer climb and the great barrow's forecourt), and every barrow SPACE (src/world/barrowkit.js BARROWS) is an interior
// volume of its own (barrowInteriorVolumes below: the hero's feet height range keeps the downs above a barrow outside),
// so the camera never falls back to the shoulder camera's tunnel mode in the slice; the cut-away inside (roof, ceiling,
// camera-side walls to a stub, the earth around the rooms) is src/areas/barrow-downs/cutaway.js.
import { BARROWS, spaceCeilingMin } from '../world/barrowkit.js';

/**
 * W-46: the camera yaw inside each barrow (TERV-2 1.2: the corridor runs along the view, away from the camera — the
 * entrance at the bottom of the picture, the depth up): Z04 entered from the east (the camera stands east, looks west),
 * Z07 from the south, Z10 from the west, Z11 T-3 from the east, Z15 T-2 from the west, Z13 from the west (the great
 * chamber and RV-4 further east, the passage to the grave chamber across the view).
 */
export const BARROW_YAW = Object.freeze({ z04: 270, z07: 0, z10: 90, z11t3: 270, z15t2: 90, z13: 90 });
/** W-46: the cut-away's ceiling: at most this much above the floor stays (the great chamber's walls, not its vault). */
export const BARROW_CUT_MAX = 3.0;

const spaceFloors = (s) => (typeof s.floor === 'number' ? [s.floor, s.floor] : [Math.min(s.floor.f0, s.floor.f1), Math.max(s.floor.f0, s.floor.f1)]);

/**
 * W-46: one interior volume per barrow space (map box, the feet's world y range floor − 0.6 … top floor + 1.4), with the
 * barrow's yaw, `floor` (the space's lowest floor), `ceiling` (the room height the cut keeps: the space's lowest
 * ceiling above its floor, ≤ BARROW_CUT_MAX), `cut` (the whole barrow's plan + 1 m: the occlusion's x-ray rays start at
 * the stub there) and `barrow` (its id; cutaway.js shows that barrow's earth cap).
 */
export function barrowInteriorVolumes(barrows = BARROWS) {
  const out = [];
  for (const b of barrows) {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const boxes = b.spaces.map((s) => (s.kind === 'hall' ? [s.hall.c[0] - s.hall.a, s.hall.c[1] - s.hall.b, s.hall.c[0] + s.hall.a, s.hall.c[1] + s.hall.b] : [s.x0, s.y0, s.x1, s.y1]));
    for (const q of boxes) {
      bx0 = Math.min(bx0, q[0]); by0 = Math.min(by0, q[1]); bx1 = Math.max(bx1, q[2]); by1 = Math.max(by1, q[3]);
    }
    const cut = [bx0 - 1, by0 - 1, bx1 + 1, by1 + 1];
    b.spaces.forEach((s, i) => {
      const [f0, f1] = s.kind === 'hall' ? [s.floor, s.floor] : spaceFloors(s);
      // (a niche or a door gap is a step through the wall: the cut keeps the room height of the barrow there)
      const ceiling = s.kind === 'niche' || s.kind === 'door' ? 2.8 : Math.min(BARROW_CUT_MAX, (spaceCeilingMin(s) - f0) || 2.6);
      // the feet's range: up to 2 m above the top floor (a jump, the antechamber's standing stone), always below the
      // room's ceiling (the downs above the barrow stay outside)
      const head = Math.max(0.8, Math.min(2.0, (spaceCeilingMin(s) - f1) - 0.2));
      out.push(Object.freeze({ id: `${s.id}`, kind: 'interior', box: boxes[i], y: [f0 - 0.6, f1 + head], yaw: BARROW_YAW[b.id] ?? 0, floor: f0, ceiling, cut, roofs: [], barrow: b.id, noGuard: true }));
    });
  }
  return out;
}

/** Area id → camera volume set. */
export const CAMERA_VOLUMES = Object.freeze({
  // The Barrow-downs slice (src/areas/barrow-downs/area.js, AREA_ID): W-29's volumes + W-46 (the whole slice).
  'barrow-downs': Object.freeze({
    base: Object.freeze({ yaw: 0 }),
    volumes: Object.freeze([
      // Z01 Bombadil's hall (area.json house.hall / footprint; floor 12.25): the interior camera, the thatch hidden,
      // the south (camera-side) wall cut to a 1.2 m stub
      Object.freeze({ id: 'z01-hall', kind: 'interior', box: [61, 41.5, 81, 48.5], yaw: 0, floor: 12.25, ceiling: 2.6, cut: [57.5, 40.5, 82.5, 49.5], roofs: ['house-thatch'] }),
      // Z02 the chalk path from the garden gate up to the lookout: it climbs to the north-east → the camera looks NE
      // (TERV-2 1.2 rule 1: the height rises towards the top of the picture)
      Object.freeze({ id: 'z02-path', box: [113, 66, 166, 118], yaw: 45 }),
      // Z06 the rolling downs between the decoy barrows, the route to the saucer runs NNE
      Object.freeze({ id: 'z06-downs', box: [176, 130, 300, 290], yaw: 30 }),
      // Z11 the misty valley (bench downs-mist-fight): looking north up the valley to its closed head
      Object.freeze({ id: 'z11-valley', box: [160, 295, 205, 350], yaw: 0 }),
      // W-46: Z08 the saucer hill climbed from its south-west side up to the Z09 hollow (the route 281,287 → 329,344)
      Object.freeze({ id: 'z08-saucer', box: [272, 276, 345, 352], yaw: 35 }),
      // W-46: Z13 the forecourt of the great barrow, reached from the west (the saddle track): the camera stands west and
      // looks east, the facade and its mouth at the top of the picture — the same yaw as inside
      Object.freeze({ id: 'z13-forecourt', box: [236, 418, 264, 446], yaw: 90 }),
      // W-46: the forecourt in front of each barrow mouth already has the barrow's yaw (the stick's "up" does not turn
      // on the threshold): Z07 from the south, Z04 from the east, Z10 from the west, T-3 from the east, T-2 from the west
      Object.freeze({ id: 'z07-forecourt', box: [263, 166, 277, 178], yaw: 0 }),
      Object.freeze({ id: 'z04-forecourt', box: [245, 88, 257, 102], yaw: 270 }),
      Object.freeze({ id: 'z10-forecourt', box: [428, 207, 439, 223], yaw: 90 }),
      Object.freeze({ id: 't3-forecourt', box: [166, 374, 176, 386], yaw: 270 }),
      Object.freeze({ id: 't2-forecourt', box: [419, 463, 429, 477], yaw: 90 }),
      // W-46: every barrow space (src/world/barrowkit.js) — the interior camera, the cut-away (cutaway.js)
      ...barrowInteriorVolumes(),
    ]),
    occluders: Object.freeze([
      Object.freeze({ name: 'house-thatch', kind: 'roof' }),
      Object.freeze({ name: 'house-stone', kind: 'wall' }),
      // the ceiling planks share the merged wood mesh with the table and the benches: cut, not hidden
      Object.freeze({ name: 'house-wood', kind: 'ceiling' }),
    ]),
    vistas: Object.freeze([
      // Z03 the lookout (TERV 3.2 "z03-south" view): the Withywindle valley and Bombadil's ridge, once per visit
      Object.freeze({ id: 'z03-lookout', trigger: [170, 122, 3.5], focus: [170, 116, 1.5], yaw: 185, pitch: -15, dist: 11, dur: 6 }),
    ]),
  }),
  // The W-PROTO Shire page (proto/shire/): north up, like the prototype the user liked.
  'wproto-shire': Object.freeze({
    base: Object.freeze({ yaw: 0 }),
    volumes: Object.freeze([]),
    occluders: Object.freeze([]), // the page tags its merged occluder chunks itself (world.occluderMaterial)
    vistas: Object.freeze([]),
  }),
});

const D2R = Math.PI / 180;

/**
 * The volume set of an area in WORLD coordinates for the camera (null when the area has none):
 * { base, volumes: [{ id, kind, x0, z0, x1, z1, yaw (rig radians), dist, pitch, fov, floor, cut, roofs, area }],
 *   occluders, vistas: [{ id, x, z, r, fx, fz, up, yaw, pitch, dist, dur, once }] }.
 * Missing numbers are left undefined (topdown.js fills them from TOPDOWN by kind).
 */
export function volumesFor(areaId, table = CAMERA_VOLUMES) {
  const set = table[areaId];
  if (!set) return null;
  const rigYaw = (deg) => (Number.isFinite(deg) ? -deg * D2R : undefined);
  const box = (b) => ({ x0: Math.min(b[0], b[2]), x1: Math.max(b[0], b[2]), z0: -Math.max(b[1], b[3]), z1: -Math.min(b[1], b[3]) });
  return {
    id: areaId,
    base: { ...set.base, yaw: rigYaw(set.base?.yaw ?? 0) },
    volumes: (set.volumes || []).map((v) => {
      const b = box(v.box);
      return {
        id: v.id,
        kind: v.kind || 'outdoor',
        ...b,
        y0: v.y ? v.y[0] : -Infinity,
        y1: v.y ? v.y[1] : Infinity,
        yaw: rigYaw(v.yaw),
        dist: v.dist,
        pitch: v.pitch,
        fov: v.fov,
        floor: v.floor,
        ceiling: v.ceiling,
        cut: v.cut ? box(v.cut) : null,
        roofs: v.roofs ? [...v.roofs] : [],
        barrow: v.barrow ?? null,
        noGuard: v.noGuard === true,
        area: (b.x1 - b.x0) * (b.z1 - b.z0),
      };
    }).sort((a, b) => a.area - b.area),
    occluders: (set.occluders || []).map((o) => ({ ...o })),
    vistas: (set.vistas || []).map((v) => ({
      id: v.id, x: v.trigger[0], z: -v.trigger[1], r: v.trigger[2] ?? 3, fx: v.focus[0], fz: -v.focus[1], up: v.focus[2] ?? 1.5,
      yaw: rigYaw(v.yaw), pitch: v.pitch, dist: v.dist, dur: v.dur, once: v.once !== false,
    })),
  };
}
