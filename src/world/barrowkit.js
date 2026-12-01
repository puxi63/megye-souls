// The barrow kit (W-16, TERV 3.2 / 3.4 / 7.4 "Halom-készlet"): the interiors of the five enterable barrow spaces of the
// slice — Z04 (the fallen barrow), Z07 (the small long barrow + the RV-3 crawl), Z10 (the cross-plan barrow + the T-1
// niche), Z11 T-3 (the half-buried crawl and its 3 × 3 m chamber) and Z13 (the great barrow: corridor, side chambers,
// slab door RV-2, antechamber, passage, the small grave chamber, the great oval chamber, RV-4).
//
// No three.js here: the module runs in node (tools/lightbake/barrowbake.mjs builds and bakes the meshes offline, the QA
// checks the sizes) and in the browser (src/world/zones.js reads the space list for the camera / AI / atmosphere zones).
//
// Coordinates: MAP metres (x east, y north, h up) as TERV 3.1 / NOTES-W11; the generated meshes are WORLD
// (X = x, Y = h, Z = -y). Every interior is a set of axis-aligned spaces (rectangles in plan, a floor function and a
// ceiling function) plus custom pieces (the oval hall). buildBarrow() rasterises the plan at 5 cm and emits, from the
// raster, the floors, the ceilings, the walls (void | solid edges), the steps (floor or ceiling jumps between spaces)
// and — where the terrain has hole cells (layout.json `openings`, NOTES-W11) — the open trench: walls up to the
// terrain surface, flat stone caps over the solid part of the hole cells and the lining faces between a covered and an
// open terrain cell. So the terrain and the kit meet exactly on the 1 m hole-cell edges (no gap, no z-fight).
//
//   import { BARROWS, buildBarrow, MAT } from './barrowkit.js';
//   const out = buildBarrow(BARROWS[0], { terrainAt(x, y), isHole(cx, cy) });   // map metres; cx, cy = floor(x), floor(y)
//   out.render  { pos: Float32Array (world), nrm: Float32Array, mat: Uint8Array, index: Uint32Array }
//   out.solid   Float32Array world triangles (9 per tri) — the SOLID collider (structure + the larger props)
//   out.pillars [{ id, render, tris }]  — cameraTransparent pillars + the standing stone (CAT.CAM_PASS), own meshes (dither)
//   out.doors   [{ id, render, tris, open: { move: [dx, dy, dz] world, tilt } }]  — dynamic (RV-2, RV-3, RV-4, T-1)
//   out.issues  [] — a geometry check (a ceiling above the terrain where the terrain is not a hole, …)

// W-16e: CAP is no longer a white capstone — the solid tops of the hole cells are the ground itself (turf on the flat,
// bare earth on the steep cut faces, picked per pixel by the slope in the barrow shader); TURF / EARTH force one of the
// two; SARSEN is the weathered, lichen-patched stone of the mouth jambs, lintels and the stones outdoors.
export const MAT = Object.freeze({ WALL: 0, CEIL: 1, FLOOR: 2, STONE: 3, CLOTH: 4, GOLD: 5, METAL: 6, BONE: 7, CRACK: 8, CAP: 9, WOOD: 10, TURF: 11, EARTH: 12, SARSEN: 13 });

/** Raster resolution (m) and tessellation step (m) of the kit. */
export const RES = 0.05;
export const TESS = 0.5;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------------------------------------ barrow data

/** A stair floor: `steps` treads between f0 (at `from`) and f1 (at `to`), then f1. */
const stair = (axis, from, to, f0, f1, steps) => ({ axis, from, to, f0, f1, steps });
/** A sloped floor (crawl): linear from f0 at `from` to f1 at `to`. */
const slope = (axis, from, to, f0, f1) => ({ axis, from, to, f0, f1, linear: true });

// Camera yaw convention (W-07): yaw 0 looks along -Z (north); yaw +90 deg looks along -X (west).
const YAW = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };

/**
 * The five interiors. Sizes from TERV 3.2 / 3.4 (width × depth × height in metres); where the TERV and the baked terrain
 * do not fit together the floor is sunk below the ground (NOTES-W16 "Eltérések") and a stair leads down at the mouth.
 * `opening` mirrors the layout.json entry the terrain bake uses for its hole cells (tools/terrainbake; QA compares them).
 */
export const BARROWS = [
  {
    id: 'z04',
    name: 'Z04 fallen barrow',
    ground: 34,
    floor: 32.9,
    openings: [
      { id: 'Z04 entrance (rubble gap, east)', mouth: [245, 95], dir: 180, width: 2.5, height: 2.8, floor: 32.9, depth: 7.5, lip: 0 },
      { id: 'Z04 collapsed roof 2 x 3 m', rect: { c: [235, 95.5], half: [1, 1.5] } },
    ],
    // W-16e: the rubble gap framed by two leaning jambs and a cracked lintel (TERV 3.2: the fallen barrow)
    mouths: [{ opening: 'Z04 entrance (rubble gap, east)', style: 'portal', seed: 400, lean: 0.06, kerb: 2 }],
    spaces: [
      { id: 'z04-stair', kind: 'stair', x0: 243.5, x1: 245.0, y0: 93.8, y1: 96.2, floor: stair('x', 245.0, 243.5, 34.0, 32.9, 3), h: 2.8, axisYaw: YAW.west, tags: ['corridor', 'mouth'] },
      { id: 'z04-corridor', kind: 'corridor', x0: 237.5, x1: 243.5, y0: 93.8, y1: 96.2, floor: 32.9, h: 2.8, axisYaw: YAW.west, tags: ['corridor'] },
      { id: 'z04-chamber', kind: 'chamber', x0: 232.5, x1: 237.5, y0: 92.5, y1: 97.5, floor: 32.9, h: 2.8, tags: ['smallChamber', 'chamber'] },
    ],
    props: [
      // the rubble gap: two rubble heaps narrow the 2.4 m mouth to 1.6 m (TERV 3.2)
      { kind: 'rubble', at: [244.2, 94.1], r: 0.55, hgt: 0.9, n: 7, seed: 41, floorAt: 'local', mat: MAT.SARSEN },
      { kind: 'rubble', at: [244.3, 95.95], r: 0.5, hgt: 0.85, n: 6, seed: 42, floorAt: 'local', mat: MAT.SARSEN },
      // the collapsed roof: a heap of earth and stones on the floor under the hole (the sun shaft lands beside it)
      { kind: 'rubble', at: [234.4, 96.6], r: 0.9, hgt: 0.45, n: 9, seed: 43 },
      // the stone shelf (the rusty barrow dagger, W-20c) and the bier (the rusty ancient sword)
      { kind: 'shelf', at: [235, 92.5], len: 1.6, depth: 0.42, hgt: 1.05, wall: 'south' },
      { kind: 'bier', at: [233.6, 95], len: 1.9, wid: 0.8, hgt: 0.55, axis: 'y' },
      // bones where E-02 lies (TERV 3.5)
      { kind: 'bones', at: [236.4, 93.6], r: 0.7, n: 14, seed: 44 },
    ],
    shafts: [{ id: 'z04-sun', hole: { c: [235, 95.5], half: [1, 1.5] }, floor: 32.9, ceiling: 35.7 }],
  },
  {
    id: 'z07',
    name: 'Z07 small barrow',
    ground: 38,
    floor: 36.0,
    openings: [
      { id: 'Z07 entrance (south facade)', mouth: [270, 178], dir: 90, width: 2.5, height: 2.8, floor: 36.0, depth: 15.5 },
      { id: 'Z07 RV-3 crawl exit', mouth: [270, 225], dir: 270, width: 1.2, height: 1.6, floor: 38.0, depth: 8, lip: 0 },
    ],
    // W-16e: the facade portal (sarsen jambs + lintel behind the four facade stones); the RV-3 exit a low crawl hole
    // under a turf brow with a rough lintel slab (found from inside first, half hidden from outside)
    mouths: [
      { opening: 'Z07 entrance (south facade)', style: 'portal', seed: 700, kerb: 0 },
      { opening: 'Z07 RV-3 crawl exit', style: 'crude', seed: 710, faceMat: MAT.EARTH },
    ],
    spaces: [
      { id: 'z07-stair', kind: 'stair', x0: 268.8, x1: 271.2, y0: 178, y1: 181.5, floor: stair('y', 178, 181.5, 38.0, 36.0, 6), h: 2.8, axisYaw: YAW.north, tags: ['corridor', 'mouth'] },
      { id: 'z07-corridor', kind: 'corridor', x0: 268.8, x1: 271.2, y0: 181.5, y1: 193.5, floor: 36.0, h: 2.8, axisYaw: YAW.north, tags: ['corridor'] },
      { id: 'z07-side-e', kind: 'chamber', x0: 271.2, x1: 274.7, y0: 183.75, y1: 187.25, floor: 36.0, h: 2.8, tags: ['smallChamber', 'chamber'] },
      { id: 'z07-side-w', kind: 'chamber', x0: 265.3, x1: 268.8, y0: 187.75, y1: 191.25, floor: 36.0, h: 2.8, tags: ['smallChamber', 'chamber'] },
      { id: 'z07-end', kind: 'chamber', x0: 267.5, x1: 272.5, y0: 193.5, y1: 197.5, floor: 36.0, h: 3.0, tags: ['smallChamber', 'chamber'] },
      // RV-3: the crawl behind the wedge stone, rising to the exit on the saucer hill's south foot (TERV 3.2: (270, 224))
      { id: 'z07-rv3', kind: 'crawl', x0: 269.4, x1: 270.6, y0: 197.5, y1: 225, floor: slope('y', 197.5, 225, 36.0, 38.0), h: 1.6, axisYaw: YAW.north, tags: ['tunnel', 'crawl'] },
    ],
    props: [
      { kind: 'bier', at: [270, 196.4], len: 2.0, wid: 0.85, hgt: 0.6, axis: 'x' },
      { kind: 'bones', at: [273.6, 186.4], r: 0.6, n: 10, seed: 71 },
      { kind: 'rubble', at: [266.2, 190.6], r: 0.5, hgt: 0.35, n: 5, seed: 72 },
    ],
    doors: [
      // RV-3: the wedge stone in the end chamber's north wall, kicked out from inside (TERV 3.2). Open (W-16c): it
      // falls flat into the crawl, half sunk in the earthen floor (top ≤ 0.19 m — a step), so the crouched hero
      // passes over it (it used to lie tipped at 1.28 m and closed the crawl)
      { id: 'rv3-wedge', box: [269.42, 270.58, 197.5, 198.1], floor: 36.0, h: 1.58, mat: 3, open: { move: [0, -0.9, -0.75], tilt: -1.5708 } },
    ],
  },
  {
    id: 'z10',
    name: 'Z10 middle barrow',
    ground: 36,
    floor: 35.1,
    openings: [{ id: 'Z10 entrance (west)', mouth: [439, 215], dir: 0, width: 2.5, height: 2.8, floor: 35.1, depth: 10, lip: 0 }],
    mouths: [{ opening: 'Z10 entrance (west)', style: 'portal', seed: 1000, kerb: 2 }],
    spaces: [
      { id: 'z10-stair', kind: 'stair', x0: 439.0, x1: 440.5, y0: 213.8, y1: 216.2, floor: stair('x', 439.0, 440.5, 36.0, 35.1, 3), h: 2.8, axisYaw: YAW.east, tags: ['corridor', 'mouth'] },
      { id: 'z10-corridor', kind: 'corridor', x0: 440.5, x1: 449, y0: 213.8, y1: 216.2, floor: 35.1, h: 2.8, axisYaw: YAW.east, tags: ['corridor'] },
      { id: 'z10-cross', kind: 'chamber', x0: 449, x1: 453, y0: 213, y1: 217, floor: 35.1, h: 3.0, tags: ['smallChamber', 'chamber'] },
      { id: 'z10-side-n', kind: 'chamber', x0: 449.25, x1: 452.75, y0: 217, y1: 220.5, floor: 35.1, h: 2.8, tags: ['smallChamber', 'chamber'] },
      { id: 'z10-side-s', kind: 'chamber', x0: 449.25, x1: 452.75, y0: 209.5, y1: 213, floor: 35.1, h: 2.8, tags: ['smallChamber', 'chamber'] },
      { id: 'z10-corridor2', kind: 'corridor', x0: 453, x1: 457, y0: 213.8, y1: 216.2, floor: 35.1, h: 2.8, axisYaw: YAW.east, tags: ['corridor'] },
      { id: 'z10-end', kind: 'chamber', x0: 457, x1: 463, y0: 212.5, y1: 217.5, floor: 35.1, h: 3.2, tags: ['smallChamber', 'chamber'] },
      // T-1: the niche behind the protruding slab of the end chamber's east wall (TERV 3.2)
      { id: 'z10-t1-niche', kind: 'niche', x0: 463, x1: 463.8, y0: 214.4, y1: 215.6, floor: 35.7, h: 1.0, tags: ['niche'], zone: false },
    ],
    props: [
      { kind: 'bier', at: [460, 216.8], len: 2.0, wid: 0.8, hgt: 0.55, axis: 'x' },
      { kind: 'bones', at: [451, 219.4], r: 0.6, n: 10, seed: 101 },
      { kind: 'bones', at: [461.8, 213.3], r: 0.5, n: 8, seed: 102 },
      { kind: 'rubble', at: [452.2, 210.3], r: 0.45, hgt: 0.3, n: 5, seed: 103 },
    ],
    doors: [
      { id: 't1-slab', box: [462.86, 463.0, 214.25, 215.75], floor: 35.6, h: 1.25, mat: 3, open: { move: [0.05, -0.6, 0.0], tilt: -1.2 } },
    ],
  },
  {
    id: 'z11t3',
    name: 'Z11 T-3 buried crawl',
    ground: 30.4,
    floor: 30.3,
    openings: [{ id: 'Z11 T-3 buried crawl (west wall)', mouth: [166, 380], dir: 180, width: 1, height: 0.9, floor: 30.4, depth: 4, lip: 0 }],
    // W-16e: a secret — a turf brow sags over the low hole, grass hangs from it, a few stones and roots in front
    // (faceMat: the notch walls in the open cell and the face above the crawl are bare earth, not dry stone)
    mouths: [{ opening: 'Z11 T-3 buried crawl (west wall)', style: 'hidden', seed: 1160, faceMat: MAT.EARTH, faceDepth: 1.3, topMat: MAT.TURF }],
    spaces: [
      { id: 't3-crawl', kind: 'crawl', x0: 162, x1: 166, y0: 379.5, y1: 380.5, floor: 30.4, h: 0.9, axisYaw: YAW.west, tags: ['tunnel', 'crawl', 'mouth'] },
      { id: 't3-chamber', kind: 'chamber', x0: 159, x1: 162, y0: 378.5, y1: 381.5, floor: 30.3, h: 1.9, tags: ['smallChamber', 'chamber'] },
    ],
    props: [
      { kind: 'rubble', at: [159.7, 381.0], r: 0.4, hgt: 0.3, n: 4, seed: 111 },
      // W-16d: two low rubble heaps flank the mouth in the cut face (the secret is half hidden)
      { kind: 'rubble', at: [166.45, 378.95], r: 0.35, hgt: 0.32, n: 4, seed: 112, mat: MAT.SARSEN },
      { kind: 'rubble', at: [166.5, 381.05], r: 0.4, hgt: 0.38, n: 5, seed: 113, mat: MAT.SARSEN },
      { kind: 'shelf', at: [160.5, 378.5], len: 1.2, depth: 0.35, hgt: 0.8, wall: 'south' },
    ],
  },
  {
    // W-20b (TERV 3.2 Z15, 3.6 T-2): the small closed barrow at the great stone circle's north-east edge (10 m Ø,
    // 1.8 m): a low crawl from the west under a sealing slab (door 't2-slab', sunk into the trench floor once the
    // treasure of the great barrow is scattered) into a small chamber with a bier — the second Westernesse dagger
    // lies there (a placed item of the area, not part of the kit). The floor is sunk 1.4 m below the ground: the
    // 1.8 m mound keeps ≥ 0.7 m of earth over the chamber.
    id: 'z15t2',
    name: 'Z15 T-2 small closed barrow',
    ground: 52,
    floor: 50.6,
    openings: [{ id: 'Z15 small barrow (T-2, from the west)', mouth: [429, 470], dir: 0, width: 1.2, height: 1.6, floor: 51.6, depth: 3.6, lip: 0 }],
    mouths: [{ opening: 'Z15 small barrow (T-2, from the west)', style: 'crude', seed: 1510, faceMat: MAT.EARTH }],
    spaces: [
      { id: 't2-crawl', kind: 'crawl', x0: 429, x1: 433.5, y0: 469.4, y1: 470.6, floor: slope('x', 429, 433.5, 51.6, 50.6), h: 1.6, axisYaw: YAW.east, tags: ['tunnel', 'crawl', 'mouth'] },
      { id: 't2-chamber', kind: 'chamber', x0: 433.5, x1: 436.5, y0: 468.8, y1: 471.2, floor: 50.6, h: 1.7, tags: ['smallChamber', 'chamber'] },
    ],
    props: [
      { kind: 'bier', at: [435.4, 470], len: 1.7, wid: 0.7, hgt: 0.5, axis: 'y' },
      { kind: 'bones', at: [434.1, 470.7], r: 0.4, n: 7, seed: 151 },
      { kind: 'rubble', at: [436.1, 469.1], r: 0.3, hgt: 0.25, n: 4, seed: 152 },
    ],
    doors: [
      // the sealing slab across the crawl mouth; open: it sinks into the trench floor (top flush with the floor)
      { id: 't2-slab', box: [429.05, 429.35, 469.42, 470.58], floor: 51.6, h: 1.56, mat: 3, open: { move: [0, -1.56, 0], tilt: 0 } },
    ],
  },
  {
    id: 'z13',
    name: 'Z13 great barrow',
    ground: 56,
    floor: 56,
    openings: [
      { id: 'Z13 entrance (west facade)', mouth: [264, 432], dir: 0, width: 2.5, height: 2.8, floor: 56, depth: 22 },
      { id: 'Z13 RV-4 east end wall', mouth: [346.5, 432], dir: 180, width: 2.5, height: 2.8, floor: 56, depth: 37 },
    ],
    mouths: [
      // (inset 1: the jambs stand clear of the passage line — the 8 m corridor behind keeps its daylight, W-16b actor light)
      { opening: 'Z13 entrance (west facade)', style: 'portal', seed: 1300, kerb: 0, big: true, inset: 1.05, lintelBack: true },
      // RV-4 stays shut until the banishing: no portal on the chalk cliff (it would give the way out away), the solid
      // tops of its hole cells chalk-pale like the cliff around them
      { opening: 'Z13 RV-4 east end wall', style: 'none', capMat: MAT.STONE },
    ],
    spaces: [
      { id: 'z13-corridor', kind: 'corridor', x0: 264, x1: 285.5, y0: 430.8, y1: 433.2, floor: 56, h: 2.8, axisYaw: YAW.east, tags: ['corridor', 'mouth'] },
      { id: 'z13-side-a', kind: 'chamber', x0: 270.25, x1: 273.75, y0: 433.2, y1: 436.7, floor: 56, h: 2.8, tags: ['smallChamber', 'chamber'] },
      { id: 'z13-side-b', kind: 'chamber', x0: 277.25, x1: 280.75, y0: 427.3, y1: 430.8, floor: 56, h: 2.8, tags: ['smallChamber', 'chamber'] },
      // RV-2: the slab door between the corridor and the antechamber (1.6 m), rolled aside from the antechamber
      { id: 'z13-rv2', kind: 'door', x0: 285.5, x1: 286, y0: 431.2, y1: 432.8, floor: 56, h: 2.4, axisYaw: YAW.east, tags: ['corridor'] },
      { id: 'z13-ante', kind: 'chamber', x0: 286, x1: 291, y0: 429.5, y1: 434.5, floor: 56, h: 3.2, tags: ['smallChamber', 'chamber', 'antechamber'] },
      { id: 'z13-passage', kind: 'corridor', x0: 287.3, x1: 289.7, y0: 434.5, y1: 442.5, floor: 56, h: 2.8, axisYaw: YAW.north, tags: ['corridor'] },
      // the small grave chamber: 6 × 5 m, a false vault 2.2 m at the walls, 2.8 m in the middle (TERV 3.4)
      { id: 'z13-small', kind: 'chamber', x0: 285.5, x1: 291.5, y0: 442.5, y1: 447.5, floor: 56, h: 2.2, vault: { step: 0.2, inset: 0.6, apex: 2.8 }, tags: ['smallChamber', 'chamber', 'graveChamber'] },
      // its three corner openings (0.6 m) for the crawling hands (NW, NE, SE)
      { id: 'z13-hole-nw', kind: 'niche', x0: 284.75, x1: 285.5, y0: 446.6, y1: 447.2, floor: 56, h: 0.6, zone: false },
      { id: 'z13-hole-ne', kind: 'niche', x0: 291.5, x1: 292.25, y0: 446.6, y1: 447.2, floor: 56, h: 0.6, zone: false },
      { id: 'z13-hole-se', kind: 'niche', x0: 291.5, x1: 292.25, y0: 442.8, y1: 443.4, floor: 56, h: 0.6, zone: false },
      // the fog wall gap (2.4 m) from the antechamber into the great chamber
      { id: 'z13-fog', kind: 'corridor', x0: 291, x1: 292.6, y0: 430.8, y1: 433.2, floor: 56, h: 2.8, axisYaw: YAW.east, tags: ['corridor', 'fogwall'] },
      // the great chamber: an oval 18 × 16 m, a corbelled cone vault 7.5 m (custom mesh, see HALL)
      { id: 'z13-hall', kind: 'hall', hall: { c: [301, 432], a: 9, b: 8, wall: 3.0, apex: 7.5, course: 0.3 }, x0: 292, x1: 310, y0: 424, y1: 440, floor: 56, h: 7.5, tags: ['bigChamber', 'chamber'] },
      // RV-4: behind the east end wall's middle crack point, out to the hill's east side (opened after the banishing)
      // (the crack point itself is 1.6 × 2.0 m; behind it the tunnel is a 2.4 × 2.8 corridor module out to the cliff)
      { id: 'z13-rv4-gap', kind: 'door', x0: 309.5, x1: 311, y0: 431.2, y1: 432.8, floor: 56, h: 2.0, axisYaw: YAW.east, tags: ['corridor', 'rv4'] },
      { id: 'z13-rv4', kind: 'corridor', x0: 311, x1: 346.5, y0: 430.8, y1: 433.2, floor: 56, h: 2.8, axisYaw: YAW.east, tags: ['corridor', 'rv4'] },
    ],
    pillars: [
      // TERV 3.4: two pillars Ø 1.4 m, 4 m from the centre line (NW and SE), cameraTransparent
      { id: 'z13-pillar-nw', at: [297, 436], r: 0.7 },
      { id: 'z13-pillar-se', at: [305, 428], r: 0.7 },
    ],
    cracks: [
      // the three crack points of the east end wall (1.6 × 2.0 m, 4 m apart); the middle one is RV-4's door
      { y: 428, half: 0.8, h: 2.0 },
      { y: 432, half: 0.8, h: 2.0, door: 'rv4-crack' },
      { y: 436, half: 0.8, h: 2.0 },
    ],
    props: [
      { kind: 'standing', id: 'z13-standing-stone', at: [288.5, 432], r: 0.42, hgt: 1.6, seed: 131 },
      // the small grave chamber (TERV 3.4, SB-10): two victims in white grave-cloths, gold circlets, a naked sword
      // laid across their necks, the treasure, the hero's gear in the SW corner (4.5 m away) and the brittle sword
      { kind: 'shroud', at: [288.9, 444.3], len: 1.65, axis: 'x', head: 'west', seed: 132 },
      { kind: 'shroud', at: [288.9, 445.7], len: 1.6, axis: 'x', head: 'west', seed: 133 },
      { kind: 'circlet', at: [288.08, 444.3], floorOff: 0.2 },
      { kind: 'circlet', at: [288.1, 445.7], floorOff: 0.2 },
      { kind: 'sword', at: [288.35, 445.0], len: 2.0, axis: 'y', floorOff: 0.26 },
      { kind: 'treasure', at: [290.6, 446.6], r: 0.55, n: 26, seed: 134 },
      { kind: 'treasure', at: [290.8, 443.3], r: 0.45, n: 18, seed: 135 },
      { kind: 'treasure', at: [286.4, 446.7], r: 0.4, n: 14, seed: 136 },
      { kind: 'gear', at: [286.2, 443.2], seed: 137 },
      { kind: 'sword', at: [287.2, 443.6], len: 0.95, axis: 'x', floorOff: 0.03, brittle: true },
      { kind: 'bones', at: [272, 435.6], r: 0.6, n: 10, seed: 138 },
      { kind: 'rubble', at: [279.8, 428.0], r: 0.45, hgt: 0.3, n: 5, seed: 139 },
      { kind: 'rubble', at: [309.0, 438.0], r: 0.6, hgt: 0.4, n: 6, seed: 140 },
    ],
    doors: [
      { id: 'rv2-slab', box: [285.58, 285.9, 431.15, 432.85], floor: 56, h: 2.38, mat: 3, open: { move: [0, 0, -1.68], tilt: 0 } },
      { id: 'rv4-crack', kind: 'crackPanel', box: [309.82, 310.2, 431.2, 432.8], floor: 56, h: 2.0, mat: 8, open: { hide: true } },
      { id: 'rv4-plug', box: [345.6, 346.5, 430.75, 433.25], floor: 56, h: 2.85, mat: 3, open: { hide: true } },
    ],
    lights: [
      // "A hideg fény": the cold greenish glow of the small grave chamber (TERV 3.4 / 3.8 #6fcf9a), and a faint one
      // under the great chamber's vault
      { id: 'z13-cold', at: [288.5, 445], hgt: 1.1, color: 0x6fcf9a, intensity: 1.1, radius: 7, glow: 0.2 },
      { id: 'z13-hall-glow', at: [301, 432], hgt: 3.5, color: 0x6fcf9a, intensity: 0.35, radius: 13, glow: 0.1 },
    ],
    glow: [
      // baked cold-glow mask (vertex A channel): centre, radius, strength
      { c: [288.5, 445], hgt: 0.2, r: 4.2, k: 1.0 },
      { c: [301, 432], hgt: 0.5, r: 9.5, k: 0.35 },
    ],
  },
];

export const barrowById = (id) => BARROWS.find((b) => b.id === id);

// ------------------------------------------------------------------------------------------------ space functions

function along(f, x, y) {
  const c = f.axis === 'x' ? x : y;
  return (c - f.from) / (f.to - f.from);
}

/** Floor height of a space at a map point, and a key that changes on every stair tread. */
export function floorAt(s, x, y) {
  const f = s.floor;
  if (typeof f === 'number') return f;
  const t = Math.min(1, Math.max(0, along(f, x, y)));
  if (f.linear) return f.f0 + (f.f1 - f.f0) * t;
  const k = Math.min(f.steps - 1, Math.floor(t * f.steps));
  return f.f0 + ((f.f1 - f.f0) * (k + 1)) / (f.steps + 1);
}
export function floorKey(s, x, y) {
  const f = s.floor;
  if (typeof f === 'number' || f.linear) return 0;
  const t = Math.min(1, Math.max(0, along(f, x, y)));
  return Math.min(f.steps - 1, Math.floor(t * f.steps));
}

/** Course index of a false vault (0 at the walls). */
function vaultCourse(s, x, y) {
  const v = s.vault;
  const d = Math.min(x - s.x0, s.x1 - x, y - s.y0, s.y1 - y);
  const n = Math.round((v.apex - s.h) / v.step);
  return Math.min(n, Math.max(0, Math.floor(d / v.inset)));
}

/** Ceiling height (absolute) of a space at a map point; stairs: each tread keeps the full headroom. */
export function ceilAt(s, x, y) {
  if (s.vault) return floorAt(s, x, y) + s.h + vaultCourse(s, x, y) * s.vault.step;
  return floorAt(s, x, y) + s.h;
}
export function ceilKey(s, x, y) {
  if (s.vault) return vaultCourse(s, x, y);
  return floorKey(s, x, y);
}

/** The lowest ceiling of a space (zone data: the camera's ceiling limit). */
export function spaceCeilingMin(s) {
  if (s.kind === 'hall') return s.floor + s.hall.wall;
  const f = s.floor;
  if (typeof f === 'number') return f + s.h;
  return Math.min(f.f0, f.f1) + s.h;
}

function inHall(s, x, y) {
  const H = s.hall;
  const u = (x - H.c[0]) / H.a;
  const v = (y - H.c[1]) / H.b;
  return u * u + v * v <= 1;
}

// ------------------------------------------------------------------------------------------------ geometry buffer

class Geo {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.mat = [];
    this.idx = [];
  }

  get vcount() {
    return this.pos.length / 3;
  }

  /** Adds a vertex given in MAP coordinates (x, y, h) with a map normal; returns its index. */
  v(x, y, h, nx, ny, nh, m) {
    this.pos.push(x, h, -y);
    this.nrm.push(nx, nh, -ny);
    this.mat.push(m);
    return this.vcount - 1;
  }

  /** A triangle, wound so its face normal agrees with the vertices' normal. */
  tri(a, b, c) {
    const P = this.pos;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const N = this.nrm;
    const d = fx * (N[a * 3] + N[b * 3] + N[c * 3]) + fy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + fz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (fx * fx + fy * fy + fz * fz < 1e-14) return;
    if (d >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  /** A grid surface: point(u, v) → [x, y, h] (map) for u in us, v in vs; one normal per vertex from fn or constant. */
  grid(us, vs, point, normal, m) {
    const base = this.vcount;
    const nu = us.length;
    for (let j = 0; j < vs.length; j++) {
      for (let i = 0; i < nu; i++) {
        const p = point(us[i], vs[j]);
        const n = typeof normal === 'function' ? normal(us[i], vs[j], p) : normal;
        this.v(p[0], p[1], p[2], n[0], n[1], n[2], m);
      }
    }
    for (let j = 0; j + 1 < vs.length; j++) {
      for (let i = 0; i + 1 < nu; i++) {
        const a = base + j * nu + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = a + nu;
        this.tri(a, b, c);
        this.tri(a, c, d);
      }
    }
  }

  append(g) {
    const base = this.vcount;
    for (let i = 0; i < g.pos.length; i++) this.pos.push(g.pos[i]);
    for (let i = 0; i < g.nrm.length; i++) this.nrm.push(g.nrm[i]);
    for (let i = 0; i < g.mat.length; i++) this.mat.push(g.mat[i]);
    for (let i = 0; i < g.idx.length; i++) this.idx.push(g.idx[i] + base);
  }

  /** World-space triangles (Float32Array, 9 floats per triangle). */
  tris() {
    const out = new Float32Array(this.idx.length * 3);
    for (let k = 0; k < this.idx.length; k++) {
      const v = this.idx[k];
      out[k * 3] = this.pos[v * 3];
      out[k * 3 + 1] = this.pos[v * 3 + 1];
      out[k * 3 + 2] = this.pos[v * 3 + 2];
    }
    return out;
  }

  pack() {
    return {
      pos: new Float32Array(this.pos),
      nrm: new Float32Array(this.nrm),
      mat: new Uint8Array(this.mat),
      index: new Uint32Array(this.idx),
    };
  }
}

/** Cut points of [a, b] at every multiple of `step`, plus a and b. */
function cuts(a, b, step = TESS) {
  const out = [a];
  for (let c = Math.floor(a / step + 1e-9) * step + step; c < b - 1e-6; c += step) if (c > a + 1e-6) out.push(+c.toFixed(6));
  out.push(b);
  return out;
}

// ------------------------------------------------------------------------------------------------ the plan raster

/**
 * Builds one barrow. env: { terrainAt(x, y) (map metres, holes ignored), isHole(cx, cy) (terrain hole cell) }.
 */
export function buildBarrow(def, env) {
  const R = RES;
  const spaces = def.spaces;
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (const s of spaces) {
    bx0 = Math.min(bx0, s.x0); bx1 = Math.max(bx1, s.x1);
    by0 = Math.min(by0, s.y0); by1 = Math.max(by1, s.y1);
  }
  bx0 = Math.floor(bx0) - 3; bx1 = Math.ceil(bx1) + 3; by0 = Math.floor(by0) - 3; by1 = Math.ceil(by1) + 3;
  const nx = Math.round((bx1 - bx0) / R);
  const ny = Math.round((by1 - by0) / R);
  const cell = new Int16Array(nx * ny).fill(-1); // space index, -1 solid
  const custom = spaces.map((s) => s.kind === 'hall');
  // plain spaces first (later ones override: doors and stairs over corridors), the custom hall last (it wins)
  const order = spaces.map((s, i) => i).sort((a, b) => (custom[a] ? 1 : 0) - (custom[b] ? 1 : 0));
  for (const si of order) {
    const s = spaces[si];
    const i0 = Math.max(0, Math.round((s.x0 - bx0) / R));
    const i1 = Math.min(nx, Math.round((s.x1 - bx0) / R));
    const j0 = Math.max(0, Math.round((s.y0 - by0) / R));
    const j1 = Math.min(ny, Math.round((s.y1 - by0) / R));
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const x = bx0 + (i + 0.5) * R;
        const y = by0 + (j + 0.5) * R;
        if (custom[si] && !inHall(s, x, y)) continue;
        cell[j * nx + i] = si;
      }
    }
  }
  const cx = (i) => bx0 + (i + 0.5) * R;
  const cy = (j) => by0 + (j + 0.5) * R;
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? -1 : cell[j * nx + i]);
  const holeAt = (x, y) => env.isHole(Math.floor(x), Math.floor(y));
  const T = (x, y) => env.terrainAt(x, y);
  // W-16e: the mouth frames (portal plane, passage) and the faces that are bare earth instead of dry stone
  const frames = (def.mouths || []).map((m) => ({ m, ...mouthFrame(def, m, env) }));
  const mouthMatAt = (key, dflt) => (x, y) => {
    for (const f of frames) {
      if (f.m[key] === undefined) continue;
      const dx = x - f.o.mouth[0], dy = y - f.o.mouth[1];
      const a = dx * f.ux + dy * f.uy, l = dx * f.vx + dy * f.vy;
      if (a >= -0.6 && a <= f.a1 + (key === 'faceMat' ? f.m.faceDepth ?? 0.6 : 0.6) && Math.abs(l) <= 3) return f.m[key];
    }
    return dflt;
  };
  const faceMatAt = mouthMatAt('faceMat', MAT.WALL);
  // the face above the passage at the portal plane: T-3's is grown over (turf), RV-3's bare earth
  const topMatAt = (x, y) => mouthMatAt('topMat', faceMatAt(x, y))(x, y);
  const capMatAt = mouthMatAt('capMat', def.capMat ?? MAT.CAP);

  const geo = new Geo();
  const issues = [];

  // --- horizontal surfaces: greedy rectangles of equal key, split at the 0.5 m grid (and so at the 1 m hole cells)
  function greedy(keyOf, emit) {
    const used = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (used[j * nx + i]) continue;
        const k = keyOf(i, j);
        if (k === null) continue;
        let w = 1;
        while (i + w < nx && !used[j * nx + i + w] && keyOf(i + w, j) === k) w++;
        let h = 1;
        outer: while (j + h < ny) {
          for (let q = 0; q < w; q++) if (used[(j + h) * nx + i + q] || keyOf(i + q, j + h) !== k) break outer;
          h++;
        }
        for (let b = 0; b < h; b++) for (let q = 0; q < w; q++) used[(j + b) * nx + i + q] = 1;
        emit(bx0 + i * R, bx0 + (i + w) * R, by0 + j * R, by0 + (j + h) * R, k);
      }
    }
  }
  const halfCell = (x) => Math.floor(x / TESS); // 0.5 m tessellation cell (keeps every rectangle inside one hole cell)

  // floors
  greedy((i, j) => {
    const si = at(i, j);
    if (si < 0 || custom[si]) return null;
    const s = spaces[si];
    return `${si}:${floorKey(s, cx(i), cy(j))}:${halfCell(cx(i))}:${halfCell(cy(j))}`;
  }, (x0, x1, y0, y1, k) => {
    const s = spaces[+k.split(':')[0]];
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    const key = floorKey(s, xm, ym);
    // stairs: a tread is flat (evaluate the tread's height, not the edge's)
    const fh = (x, y) => (key === floorKey(s, x, y) ? floorAt(s, x, y) : floorAt(s, xm, ym));
    geo.grid([x0, x1], [y0, y1], (x, y) => [x, y, fh(x, y)], [0, 0, 1], MAT.FLOOR);
  });
  // ceilings (only under covered terrain cells)
  greedy((i, j) => {
    const si = at(i, j);
    if (si < 0 || custom[si]) return null;
    const x = cx(i), y = cy(j);
    if (holeAt(x, y)) return null;
    const s = spaces[si];
    return `${si}:${ceilKey(s, x, y)}:${halfCell(x)}:${halfCell(y)}`;
  }, (x0, x1, y0, y1, k) => {
    const s = spaces[+k.split(':')[0]];
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    const key = ceilKey(s, xm, ym);
    const ch = (x, y) => (key === ceilKey(s, x, y) ? ceilAt(s, x, y) : ceilAt(s, xm, ym));
    geo.grid([x0, x1], [y0, y1], (x, y) => [x, y, ch(x, y)], [0, 0, -1], MAT.CEIL);
    // check: the terrain must stay above the ceiling (it is not a hole here)
    for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [xm, ym]]) {
      const t = T(px, py);
      const c = ch(px, py);
      if (t < c + 0.05) issues.push({ what: 'ceiling above the terrain (not a hole cell)', space: s.id, at: [+px.toFixed(2), +py.toFixed(2)], ceiling: +c.toFixed(2), terrain: +t.toFixed(2) });
    }
  });
  // caps: the solid part of hole cells (the tops of the trench walls), flush with the terrain surface
  greedy((i, j) => {
    if (at(i, j) >= 0) return null;
    const x = cx(i), y = cy(j);
    if (!holeAt(x, y)) return null;
    return `${halfCell(x)}:${halfCell(y)}`;
  }, (x0, x1, y0, y1) => {
    // W-16e: the terrain's own normal (the CAP shader picks turf or bare earth by it)
    geo.grid([x0, x1], [y0, y1], (x, y) => [x, y, T(x, y)], (x, y) => {
      const e = 0.1;
      const gx = (T(x + e, y) - T(x - e, y)) / (2 * e), gy = (T(x, y + e) - T(x, y - e)) / (2 * e);
      const L = Math.hypot(gx, gy, 1);
      return [-gx / L, -gy / L, 1 / L];
    }, capMatAt((x0 + x1) / 2, (y0 + y1) / 2));
  });

  // --- vertical faces from the raster edges
  // An edge unit: between cell A (void side, or the side the face looks into) and its neighbour B. Faces:
  //   wall    A void, B solid: from A's floor to (A's terrain cell open ? terrain : A's ceiling)
  //   riser   A, B void: floors differ → from the lower to the higher, facing the lower side
  //   lintel  A, B void: tops differ (top = open ? terrain : ceiling) → from the lower top to the higher, facing the higher
  const units = [];
  const EPS = R * 0.25;
  function sideTop(si, x, y) {
    return holeAt(x, y) ? T(x, y) : ceilAt(spaces[si], x, y);
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = at(i, j);
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const b = at(i + di, j + dj);
        if (a < 0 && b < 0) continue;
        if ((a >= 0 && custom[a]) || (b >= 0 && custom[b])) continue; // the hall mesh owns its own boundary
        const line = di ? 'x' : 'y';
        const c = di ? bx0 + (i + 1) * R : by0 + (j + 1) * R;
        const t0 = di ? by0 + j * R : bx0 + i * R;
        // sample points just inside each side
        const pa = di ? [c - EPS, t0 + R / 2] : [t0 + R / 2, c - EPS];
        const pb = di ? [c + EPS, t0 + R / 2] : [t0 + R / 2, c + EPS];
        const ha = holeAt(pa[0], pa[1]) ? 1 : 0;
        const hb = holeAt(pb[0], pb[1]) ? 1 : 0;
        if (a === b && ha === hb && !(spaces[a].floor?.axis && !spaces[a].floor.linear) && !spaces[a].vault) continue;
        if (a >= 0 && b < 0) units.push({ type: 'wall', line, c, t0, face: -1, sa: a, sb: -1, ha, hb, k: `${floorKey(spaces[a], ...pa)}:${ceilKey(spaces[a], ...pa)}` });
        else if (b >= 0 && a < 0) units.push({ type: 'wall', line, c, t0, face: 1, sa: b, sb: -1, ha: hb, hb: ha, k: `${floorKey(spaces[b], ...pb)}:${ceilKey(spaces[b], ...pb)}` });
        else {
          const fa = floorAt(spaces[a], ...pa), fb = floorAt(spaces[b], ...pb);
          if (Math.abs(fa - fb) > 1e-3) units.push({ type: 'riser', line, c, t0, face: fa < fb ? -1 : 1, sa: a, sb: b, ha, hb, k: `${floorKey(spaces[a], ...pa)}:${floorKey(spaces[b], ...pb)}` });
          const ta = sideTop(a, ...pa), tb = sideTop(b, ...pb);
          // W-16d: no face between two open (hole) cells — the sky is above both; on a stair under a steep terrain
          // face these steps of the terrain line hung at head height in the mouth notch
          if (Math.abs(ta - tb) > 1e-3 && !(ha && hb)) units.push({ type: 'top', line, c, t0, face: ta > tb ? -1 : 1, sa: a, sb: b, ha, hb, k: `${ceilKey(spaces[a], ...pa)}:${ceilKey(spaces[b], ...pb)}` });
        }
      }
    }
  }
  // merge contiguous units with the same key into runs
  units.sort((p, q) => (p.type < q.type ? -1 : p.type > q.type ? 1 : 0) || (p.line < q.line ? -1 : p.line > q.line ? 1 : 0) || p.c - q.c || p.face - q.face || p.sa - q.sa || p.sb - q.sb || p.ha - q.ha || p.hb - q.hb || (p.k < q.k ? -1 : p.k > q.k ? 1 : 0) || p.t0 - q.t0);
  const runs = [];
  for (const u of units) {
    const r = runs[runs.length - 1];
    if (r && r.type === u.type && r.line === u.line && Math.abs(r.c - u.c) < 1e-6 && r.face === u.face && r.sa === u.sa && r.sb === u.sb && r.ha === u.ha && r.hb === u.hb && r.k === u.k && Math.abs(r.t1 - u.t0) < 1e-6) r.t1 = u.t0 + R;
    else runs.push({ ...u, t1: u.t0 + R });
  }
  for (const r of runs) emitRun(r);

  function emitRun(r) {
    // the face looks towards -line axis when face = -1 (into side a, which lies at smaller coordinates)
    const n = r.line === 'x' ? [r.face, 0, 0] : [0, r.face, 0];
    // point on the line at parameter t, and sample points on the two sides
    const P = (t) => (r.line === 'x' ? [r.c, t] : [t, r.c]);
    const side = (t, s) => (r.line === 'x' ? [r.c + s * EPS, t] : [t, r.c + s * EPS]);
    // the face looks into side a (s = -1) for walls of a (face -1) etc.; "into" = the side the normal points to
    const into = r.face; // +1: the face looks to the larger coordinate side
    const sIn = into; // sample offset sign of the side the face looks into
    const sOut = -into;
    let bottom, top, m;
    if (r.type === 'wall') {
      // r.sa is the void space the wall faces
      const s = spaces[r.sa];
      bottom = (t) => floorAt(s, ...side(t, sIn));
      top = (t) => {
        const q = side(t, sIn);
        return holeAt(q[0], q[1]) ? T(...P(t)) : ceilAt(s, q[0], q[1]);
      };
      m = faceMatAt(...P((r.t0 + r.t1) / 2));
    } else if (r.type === 'riser') {
      const si = spaces[into === 1 ? r.sb : r.sa]; // the face looks into the lower side
      const so = spaces[into === 1 ? r.sa : r.sb];
      bottom = (t) => floorAt(si, ...side(t, sIn));
      top = (t) => floorAt(so, ...side(t, sOut));
      m = MAT.WALL;
    } else {
      const si = into === 1 ? r.sb : r.sa; // looks into the higher-top side
      const so = into === 1 ? r.sa : r.sb;
      bottom = (t) => sideTop(so, ...side(t, sOut));
      top = (t) => sideTop(si, ...side(t, sIn));
      m = r.ha || r.hb ? topMatAt(...P((r.t0 + r.t1) / 2)) : MAT.WALL;
    }
    const ts = cuts(r.t0, r.t1);
    // rows: enough to keep ~TESS between rows over the tallest column
    let hmax = 0;
    for (const t of ts) hmax = Math.max(hmax, top(t) - bottom(t));
    if (hmax < 1e-3) return;
    const nr = Math.max(1, Math.ceil(hmax / TESS));
    const vs = [];
    for (let k = 0; k <= nr; k++) vs.push(k / nr);
    geo.grid(ts, vs, (t, v) => {
      const p = P(t);
      const b = bottom(t);
      const h = b + (top(t) - b) * v;
      return [p[0], p[1], h];
    }, n, m);
  }

  // --- the hall (custom): an oval wall, a corbelled cone, a floor disc; door gaps where the plain spaces meet it
  const pillarsOut = [];
  for (let si = 0; si < spaces.length; si++) {
    if (!custom[si]) continue;
    buildHall(geo, def, spaces[si], spaces, si);
  }
  for (const p of def.pillars || []) {
    const pg = new Geo();
    const hall = spaces.find((s) => s.kind === 'hall');
    const topH = hallCeilingAt(hall, p.at[0], p.at[1]) + 0.25;
    cylinder(pg, p.at[0], p.at[1], hall.floor - 0.05, topH, p.r, 20, MAT.STONE, p.seed || 7);
    pillarsOut.push({ id: p.id, render: pg.pack(), tris: pg.tris(), at: p.at, r: p.r, y0: hall.floor, y1: topH });
  }

  // --- props
  const propGeo = new Geo(); // collidable props (rubble, biers, shelves, the standing stone, the shrouded bodies)
  const propVis = new Geo(); // visual only (bones, treasure, circlets, swords, gear)
  const floorHere = (x, y) => {
    const i = Math.floor((x - bx0) / R), j = Math.floor((y - by0) / R);
    const si = at(i, j);
    return si >= 0 ? (custom[si] ? spaces[si].floor : floorAt(spaces[si], x, y)) : def.floor;
  };
  for (const p of def.props || []) {
    const f = floorHere(p.at[0], p.at[1]) + (p.floorOff || 0);
    if (p.kind === 'standing') {
      // the antechamber's standing stone stands in the middle of a 5 × 5 m room: cameraTransparent like the pillars
      // (TERV 4.8 / JK-14 — the camera does not collide with it, it dithers to 30 % when it hides the hero)
      const sg = new Geo();
      buildProp(sg, p, f, floorHere);
      pillarsOut.push({ id: p.id || `${def.id}-standing`, render: sg.pack(), tris: sg.tris(), at: p.at, r: p.r, y0: f, y1: f + p.hgt });
      continue;
    }
    buildProp(VISUAL_PROPS.has(p.kind) ? propVis : propGeo, p, f, floorHere);
  }
  // W-16e: the mouth dressing — jambs, lintels, kerb stones, turf brows (collidable), grass tufts, roots, pebbles (visual)
  for (const f of frames) buildMouth(propGeo, propVis, def, f, { T, holeAt, spaces });
  geo.append(propGeo);
  // W-16d: an invisible apron collider on the ground in front of a covered mouth (`lip: 0`). A camera cast that starts
  // under the earth cover ignores the terrain ("inside a mound"), so without it the camera could leave the portal
  // downwards into the ground outside; the apron lies on the terrain surface, flush with it.
  const apron = new Geo();
  for (const o of def.openings) {
    if (!o.mouth || o.lip !== 0) continue;
    const ux = Math.round(Math.cos(o.dir * DEG)), uy = Math.round(Math.sin(o.dir * DEG));
    const hw = o.width / 2 + 0.6;
    const [mx, my] = o.mouth;
    // from the mouth plane 2 m outwards (against the inward direction), hw to each side
    const xa = ux ? Math.min(mx, mx - ux * 2) : mx - hw, xb = ux ? Math.max(mx, mx - ux * 2) : mx + hw;
    const ya = uy ? Math.min(my, my - uy * 2) : my - hw, yb = uy ? Math.max(my, my - uy * 2) : my + hw;
    const steps = (a, b) => Array.from({ length: Math.round((b - a) / 0.25) + 1 }, (_, k) => a + ((b - a) * k) / Math.round((b - a) / 0.25));
    apron.grid(steps(xa, xb), steps(ya, yb), (x, y) => [x, y, T(x, y)], [0, 0, 1], MAT.CAP);
  }
  const structure = geo.tris();
  const apronTris = apron.tris();
  const solid = new Float32Array(structure.length + apronTris.length);
  solid.set(structure);
  solid.set(apronTris, structure.length);
  geo.append(propVis);

  // --- doors (dynamic colliders)
  const doorsOut = [];
  for (const d of def.doors || []) {
    const dg = new Geo();
    const [x0, x1, y0, y1] = d.box;
    if (d.kind === 'crackPanel') box(dg, x0, x1, y0, y1, d.floor, d.floor + d.h, MAT.CRACK, { skip: ['bottom'] });
    else roughBlock(dg, x0, x1, y0, y1, d.floor, d.floor + d.h, d.mat ?? MAT.STONE, d.id);
    doorsOut.push({ id: d.id, render: dg.pack(), tris: dg.tris(), open: d.open, centre: [(x0 + x1) / 2, (y0 + y1) / 2, d.floor + d.h / 2] });
  }

  return { id: def.id, render: geo.pack(), solid, pillars: pillarsOut, doors: doorsOut, issues, bbox: [bx0, bx1, by0, by1], raster: { nx, ny, R, at, bx0, by0 } };
}

// ------------------------------------------------------------------------------------------------ the oval hall

/** Height of the hall's vault (absolute) above a map point (the corbelled cone: wall, then courses inwards). */
export function hallCeilingAt(s, x, y) {
  const H = s.hall;
  const u = (x - H.c[0]) / H.a;
  const v = (y - H.c[1]) / H.b;
  const r = Math.sqrt(u * u + v * v); // 0 centre … 1 wall
  const k = hallProfile(H);
  // the inner radius fraction at height h falls linearly from 1 (at the wall top) to `top` at the apex
  if (r >= 1) return s.floor + H.wall;
  const h = H.wall + ((1 - r) / (1 - k.top)) * (H.apex - H.wall);
  return s.floor + Math.min(H.apex, h);
}

function hallProfile(H) {
  return { top: 0.12 };
}

function buildHall(geo, def, s, spaces, si) {
  const H = s.hall;
  const [hx, hy] = H.c;
  const f = s.floor;
  const prof = hallProfile(H);
  // door gaps: plain spaces whose rectangle crosses the ellipse (y ranges on the west / east ends)
  const gaps = [];
  for (const o of spaces) {
    if (o === s || o.kind === 'hall') continue;
    if (o.x1 < s.x0 - 0.01 || o.x0 > s.x1 + 0.01 || o.y1 < s.y0 || o.y0 > s.y1) continue;
    const top = typeof o.floor === 'number' ? o.floor + o.h : spaceCeilingMin(o);
    gaps.push({ y0: o.y0, y1: o.y1, side: o.x0 < hx ? -1 : 1, h: top - f });
  }
  for (const c of def.cracks || []) if (c.door) gaps.push({ y0: c.y - c.half, y1: c.y + c.half, side: 1, h: c.h, crack: true });
  // angles: a uniform set plus the exact door edges
  const th = [];
  const N = 112;
  for (let i = 0; i < N; i++) th.push((i / N) * Math.PI * 2);
  const angOf = (y, side) => {
    const sn = Math.max(-1, Math.min(1, (y - hy) / H.b));
    return side > 0 ? (Math.asin(sn) + Math.PI * 2) % (Math.PI * 2) : Math.PI - Math.asin(sn);
  };
  for (const g of gaps) th.push(angOf(g.y0, g.side), angOf(g.y1, g.side));
  for (const c of def.cracks || []) th.push(angOf(c.y - c.half, 1), angOf(c.y + c.half, 1));
  th.sort((a, b) => a - b);
  const ang = th.filter((a, i) => i === 0 || a - th[i - 1] > 1e-5);
  ang.push(ang[0] + Math.PI * 2);
  const P = (a, scale = 1) => [hx + Math.cos(a) * H.a * scale, hy + Math.sin(a) * H.b * scale];
  // wall rows: the door heights must be row boundaries
  const rowsSet = new Set([0, 0.5, 1.0, 1.5, 2.0, 2.4, 2.8, H.wall]);
  for (const g of gaps) rowsSet.add(+g.h.toFixed(3));
  const rows = [...rowsSet].filter((h) => h <= H.wall + 1e-6).sort((a, b) => a - b);
  const gapAt = (a, z0, z1) => {
    const p = P(a);
    for (const g of gaps) {
      const side = p[0] < hx ? -1 : 1;
      if (side !== g.side) continue;
      if (p[1] > g.y0 + 1e-4 && p[1] < g.y1 - 1e-4 && z1 <= g.h + 1e-4) return g;
    }
    return null;
  };
  const crackAt = (a, z1) => {
    const p = P(a);
    if (p[0] < hx) return false;
    for (const c of def.cracks || []) if (!c.door && p[1] > c.y - c.half && p[1] < c.y + c.half && z1 <= c.h + 1e-4) return true;
    return false;
  };
  // the vertical wall
  for (let i = 0; i + 1 < ang.length; i++) {
    const a0 = ang[i], a1 = ang[i + 1];
    const am = (a0 + a1) / 2;
    for (let r = 0; r + 1 < rows.length; r++) {
      const z0 = rows[r], z1 = rows[r + 1];
      if (gapAt(am, z0, z1)) continue;
      const m = crackAt(am, z1) ? MAT.CRACK : MAT.WALL;
      const pts = [a0, a1];
      geo.grid(pts, [z0, z1], (a, z) => {
        const p = P(a);
        return [p[0], p[1], f + z];
      }, (a) => {
        const nx = -Math.cos(a) / H.a, ny = -Math.sin(a) / H.b;
        const l = Math.hypot(nx, ny);
        return [nx / l, ny / l, 0];
      }, m);
    }
  }
  // the corbelled cone: courses of `course` m, each course a short vertical face + an overhang ledge
  const nC = Math.ceil((H.apex - H.wall) / H.course);
  const scaleAt = (z) => 1 - ((z - H.wall) / (H.apex - H.wall)) * (1 - prof.top);
  for (let k = 0; k < nC; k++) {
    const z0 = H.wall + k * H.course;
    const z1 = Math.min(H.apex, z0 + H.course);
    const sIn = scaleAt(z0); // this course's face
    for (let i = 0; i + 1 < ang.length; i++) {
      const a0 = ang[i], a1 = ang[i + 1];
      // the overhang (ledge underside) from the previous course's scale inwards — faces down
      if (k > 0) {
        const sp = scaleAt(H.wall + (k - 1) * H.course);
        geo.grid([a0, a1], [sp, sIn], (a, sc) => {
          const p = P(a, sc);
          return [p[0], p[1], f + z0];
        }, [0, 0, -1], MAT.CEIL);
      }
      // the course face (leans inwards a little: from sIn at z0 to sIn at z1 — stepped look)
      geo.grid([a0, a1], [0, 1], (a, v) => {
        const p = P(a, sIn);
        return [p[0], p[1], f + z0 + (z1 - z0) * v];
      }, (a) => {
        const nx = -Math.cos(a) / H.a, ny = -Math.sin(a) / H.b;
        const l = Math.hypot(nx, ny);
        return [nx / l, ny / l, 0];
      }, MAT.WALL);
    }
  }
  // the capstone over the top opening
  {
    const sTop = scaleAt(H.wall + (nC - 1) * H.course);
    for (let i = 0; i + 1 < ang.length; i++) {
      const a0 = ang[i], a1 = ang[i + 1];
      geo.grid([a0, a1], [0, sTop], (a, sc) => {
        const p = P(a, sc);
        return [p[0], p[1], f + H.apex];
      }, [0, 0, -1], MAT.CEIL);
    }
  }
  // the floor disc (rings for vertex AO)
  const rings = [0, 0.15, 0.3, 0.45, 0.6, 0.72, 0.84, 0.93, 1];
  for (let i = 0; i + 1 < ang.length; i++) {
    const a0 = ang[i], a1 = ang[i + 1];
    geo.grid([a0, a1], rings, (a, sc) => {
      const p = P(a, sc);
      return [p[0], p[1], f];
    }, [0, 0, 1], MAT.FLOOR);
  }
  void si;
}

// ------------------------------------------------------------------------------------------------ props

/** Small deterministic random generator (mulberry32). */
export function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 3D value noise for the stone shapes. */
function hash3(x, y, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    r += hash3(ix + dx, iy + dy, iz + dz, s) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  }
  return r;
}

/**
 * A rounded, noisy stone: a subdivided cube pushed onto a super-ellipsoid of half sizes (rx, ry, rh) plus noise, in
 * map coordinates around (x, y, h). Normals from the surface (finite differences of the mapped cube).
 */
function stone(g, x, y, h, rx, ry, rh, seed, m = MAT.STONE, { n = 5, rough = 0.12, yaw = 0, flatBottom = true } = {}) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const map = (fx, fy, fz) => {
    // cube point → sphere-ish (super-ellipsoid exponent ~2.6 for flat-ish faces)
    const l = Math.max(Math.abs(fx), Math.abs(fy), Math.abs(fz));
    const ux = fx / l, uy = fy / l, uz = fz / l;
    const p = 2.6;
    const d = Math.pow(Math.pow(Math.abs(ux), p) + Math.pow(Math.abs(uy), p) + Math.pow(Math.abs(uz), p), 1 / p);
    let sx = ux / d, sy = uy / d, sz = uz / d;
    const nn = noise3(sx * 2.1 + seed, sy * 2.1, sz * 2.1, seed) * 0.7 + noise3(sx * 5 + seed, sy * 5, sz * 5, seed + 1) * 0.3;
    const k = 1 + (nn - 0.5) * 2 * rough;
    sx *= k; sy *= k; sz *= k;
    let lz = sz * rh;
    if (flatBottom && lz < -rh * 0.75) lz = -rh * 0.75 + (lz + rh * 0.75) * 0.15;
    const lx = sx * rx, ly = sy * ry;
    return [x + lx * cs - ly * sn, y + lx * sn + ly * cs, h + lz];
  };
  // six cube faces: (axis, sign)
  const F = [
    (u, v) => [1, u, v], (u, v) => [-1, -u, v],
    (u, v) => [-u, 1, v], (u, v) => [u, -1, v],
    (u, v) => [u, v, 1], (u, v) => [u, -v, -1],
  ];
  const us = [];
  for (let i = 0; i <= n; i++) us.push(-1 + (2 * i) / n);
  for (const fn of F) {
    g.grid(us, us, (u, v) => map(...fn(u, v)), (u, v) => {
      const e = 0.02;
      const p0 = map(...fn(u, v));
      const pu = map(...fn(u + e, v));
      const pv = map(...fn(u, v + e));
      const ax = pu[0] - p0[0], ay = pu[1] - p0[1], az = pu[2] - p0[2];
      const bx = pv[0] - p0[0], by = pv[1] - p0[1], bz = pv[2] - p0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      // outwards: away from the centre
      const ox = p0[0] - x, oy = p0[1] - y, oz = p0[2] - h;
      if (nx * ox + ny * oy + nz * oz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    }, m);
  }
}

/** An axis-aligned box (outward normals). skip: faces to leave out ('bottom', 'top', …). */
function box(g, x0, x1, y0, y1, h0, h1, m, { skip = [] } = {}) {
  const xs = cuts(x0, x1), ys = cuts(y0, y1), hs = cuts(h0, h1);
  if (!skip.includes('top')) g.grid(xs, ys, (x, y) => [x, y, h1], [0, 0, 1], m);
  if (!skip.includes('bottom')) g.grid(xs, ys, (x, y) => [x, y, h0], [0, 0, -1], m);
  g.grid(xs, hs, (x, h) => [x, y0, h], [0, -1, 0], m);
  g.grid(xs, hs, (x, h) => [x, y1, h], [0, 1, 0], m);
  g.grid(ys, hs, (y, h) => [x0, y, h], [-1, 0, 0], m);
  g.grid(ys, hs, (y, h) => [x1, y, h], [1, 0, 0], m);
}

/** A slab-like block with slightly irregular faces (doors, the wedge stone). */
function roughBlock(g, x0, x1, y0, y1, h0, h1, m, id) {
  box(g, x0, x1, y0, y1, h0, h1, m);
  void id;
}

/** A vertical cylinder (pillar) of dry stone courses. */
function cylinder(g, x, y, h0, h1, r, n, m, seed) {
  const as = [];
  for (let i = 0; i <= n; i++) as.push((i / n) * Math.PI * 2);
  const hs = cuts(h0, h1);
  const rr = (a, h) => r * (1 + (noise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, h * 1.5, seed) - 0.5) * 0.06);
  g.grid(as, hs, (a, h) => [x + Math.cos(a) * rr(a, h), y + Math.sin(a) * rr(a, h), h], (a) => [Math.cos(a), Math.sin(a), 0], m);
}

/** A thin rod between two map points (bones, sword). */
function rod(g, a, b, r, m, sides = 5) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz);
  const ux = dx / L, uy = dy / L, uz = dz / L;
  // a perpendicular basis
  let px = -uy, py = ux, pz = 0;
  if (Math.hypot(px, py) < 1e-3) { px = 1; py = 0; pz = 0; }
  const pl = Math.hypot(px, py, pz);
  px /= pl; py /= pl; pz /= pl;
  const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
  const as = [];
  for (let i = 0; i <= sides; i++) as.push((i / sides) * Math.PI * 2);
  g.grid(as, [0, 1], (t, s) => {
    const c = Math.cos(t), sn = Math.sin(t);
    return [a[0] + dx * s + (px * c + qx * sn) * r, a[1] + dy * s + (py * c + qy * sn) * r, a[2] + dz * s + (pz * c + qz * sn) * r];
  }, (t) => {
    const c = Math.cos(t), sn = Math.sin(t);
    return [px * c + qx * sn, py * c + qy * sn, pz * c + qz * sn];
  }, m);
}

/** Props without a collider (small things on the floor; the capsule would stumble over them). */
const VISUAL_PROPS = new Set(['bones', 'treasure', 'circlet', 'sword', 'gear']);

function buildProp(g, p, f, floorHere) {
  const [x, y] = p.at;
  const rnd = rand(p.seed || 1);
  switch (p.kind) {
    case 'rubble': {
      for (let i = 0; i < p.n; i++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd()) * p.r;
        const s = 0.14 + rnd() * 0.22 * (1 - d / p.r * 0.5);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        const base = p.floorAt === 'local' ? floorHere(px, py) : f;
        const lift = (1 - d / p.r) * (p.hgt - s);
        stone(g, px, py, base + s * 0.55 + Math.max(0, lift), s * (0.9 + rnd() * 0.5), s * (0.8 + rnd() * 0.5), s * (0.6 + rnd() * 0.3), (p.seed || 1) * 31 + i, p.mat ?? MAT.STONE, { n: 3, rough: 0.18, yaw: rnd() * 6 });
      }
      break;
    }
    case 'standing':
      stone(g, x, y, f + p.hgt / 2 - 0.05, p.r * 1.1, p.r * 0.75, p.hgt / 2 + 0.05, p.seed, MAT.STONE, { n: 6, rough: 0.08, yaw: 0.3 });
      break;
    case 'shelf': {
      // a flat slab bedded in the wall (only the protruding part is modelled)
      const L = p.len / 2;
      if (p.wall === 'south') box(g, x - L, x + L, y - 0.05, y + p.depth, f + p.hgt - 0.09, f + p.hgt, MAT.STONE);
      else box(g, x - L, x + L, y - p.depth, y + 0.05, f + p.hgt - 0.09, f + p.hgt, MAT.STONE);
      break;
    }
    case 'bier': {
      const lx = p.axis === 'x' ? p.len / 2 : p.wid / 2;
      const ly = p.axis === 'x' ? p.wid / 2 : p.len / 2;
      // two supporting stones and a capstone slab
      const sx = p.axis === 'x' ? lx * 0.6 : 0, sy = p.axis === 'x' ? 0 : ly * 0.6;
      stone(g, x - sx, y - sy, f + (p.hgt - 0.12) / 2, Math.min(lx, ly) * 0.75, Math.min(lx, ly) * 0.75, (p.hgt - 0.12) / 2 + 0.02, (p.seed || 5) + 1, MAT.STONE, { n: 3, rough: 0.1 });
      stone(g, x + sx, y + sy, f + (p.hgt - 0.12) / 2, Math.min(lx, ly) * 0.75, Math.min(lx, ly) * 0.75, (p.hgt - 0.12) / 2 + 0.02, (p.seed || 5) + 2, MAT.STONE, { n: 3, rough: 0.1 });
      box(g, x - lx, x + lx, y - ly, y + ly, f + p.hgt - 0.13, f + p.hgt, MAT.STONE);
      break;
    }
    case 'bones': {
      for (let i = 0; i < p.n; i++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd()) * p.r;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        const L = 0.18 + rnd() * 0.3;
        const b = rnd() * Math.PI * 2;
        const z = f + 0.025 + rnd() * 0.03;
        rod(g, [px - Math.cos(b) * L / 2, py - Math.sin(b) * L / 2, z], [px + Math.cos(b) * L / 2, py + Math.sin(b) * L / 2, z + (rnd() - 0.5) * 0.04], 0.018 + rnd() * 0.01, MAT.BONE, 4);
      }
      // a skull
      stone(g, x + 0.1, y - 0.05, f + 0.09, 0.1, 0.12, 0.09, (p.seed || 3) + 9, MAT.BONE, { n: 3, rough: 0.05 });
      break;
    }
    case 'shroud': {
      // a body in a white grave-cloth lying on its back: a long, low, softly lumpy form (no face, no detail)
      const L = p.len;
      const dir = p.head === 'west' ? -1 : 1;
      const parts = [
        { t: 0.42, r: 0.13, w: 0.15, hgt: 0.15 }, // head
        { t: 0.27, r: 0.2, w: 0.24, hgt: 0.17 }, // chest
        { t: 0.05, r: 0.24, w: 0.22, hgt: 0.15 }, // hips
        { t: -0.2, r: 0.22, w: 0.16, hgt: 0.12 }, // legs
        { t: -0.42, r: 0.11, w: 0.14, hgt: 0.12 }, // feet
      ];
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        const ax = p.axis === 'x' ? x + dir * q.t * L : x;
        const ay = p.axis === 'x' ? y : y + dir * q.t * L;
        const rx = p.axis === 'x' ? q.r : q.w;
        const ry = p.axis === 'x' ? q.w : q.r;
        stone(g, ax, ay, f + q.hgt * 0.75, rx * 1.15, ry * 1.1, q.hgt, (p.seed || 1) * 7 + i, MAT.CLOTH, { n: 4, rough: 0.06, flatBottom: true });
      }
      break;
    }
    case 'circlet': {
      // a thin gold ring on the brow
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        rod(g, [x + Math.cos(a0) * 0.1, y + Math.sin(a0) * 0.1, f + 0.02], [x + Math.cos(a1) * 0.1, y + Math.sin(a1) * 0.1, f + 0.02], 0.012, MAT.GOLD, 4);
      }
      break;
    }
    case 'sword': {
      const L = p.len;
      const ax = p.axis === 'x' ? [x - L / 2, y] : [x, y - L / 2];
      const bx = p.axis === 'x' ? [x + L / 2, y] : [x, y + L / 2];
      // blade (flat), cross-guard, grip
      const blade = 0.72;
      const ex = [ax[0] + (bx[0] - ax[0]) * blade, ax[1] + (bx[1] - ax[1]) * blade];
      const bw = p.brittle ? 0.024 : 0.03;
      const along = p.axis === 'x' ? [1, 0] : [0, 1];
      const side = [-along[1], along[0]];
      // the blade as a thin box along the axis
      const z = f + 0.012;
      g.grid([0, 1], [-1, 1], (t, s) => [ax[0] + (ex[0] - ax[0]) * t + side[0] * s * bw * (1 - 0.6 * (1 - t) * (1 - t) * 0 ) * (t < 0.05 ? t / 0.05 : 1), ax[1] + (ex[1] - ax[1]) * t + side[1] * s * bw * (t < 0.05 ? t / 0.05 : 1), z], [0, 0, 1], MAT.METAL);
      rod(g, [ex[0] + side[0] * 0.11, ex[1] + side[1] * 0.11, z + 0.01], [ex[0] - side[0] * 0.11, ex[1] - side[1] * 0.11, z + 0.01], 0.012, MAT.METAL, 4);
      rod(g, [ex[0], ex[1], z + 0.012], [bx[0], bx[1], z + 0.012], 0.016, p.brittle ? MAT.METAL : MAT.WOOD, 5);
      break;
    }
    case 'treasure': {
      for (let i = 0; i < p.n; i++) {
        const a = rnd() * Math.PI * 2;
        const d = Math.sqrt(rnd()) * p.r;
        const s = 0.03 + rnd() * 0.05;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        const lift = (1 - d / p.r) * 0.14;
        if (rnd() < 0.75) stone(g, px, py, f + s * 0.4 + lift, s * 1.1, s * 1.1, s * 0.35, (p.seed || 2) * 13 + i, MAT.GOLD, { n: 2, rough: 0.05, yaw: rnd() * 6 });
        else stone(g, px, py, f + s * 0.8 + lift, s * 1.4, s * 1.0, s * 0.9, (p.seed || 2) * 13 + i, MAT.METAL, { n: 2, rough: 0.1, yaw: rnd() * 6 });
      }
      break;
    }
    case 'gear': {
      // the hero's gear in a heap: a pack, a rolled cloak, a belt (dull cloth and leather tones: WOOD / CLOTH)
      stone(g, x, y, f + 0.18, 0.28, 0.22, 0.2, (p.seed || 4) + 1, MAT.WOOD, { n: 3, rough: 0.1 });
      stone(g, x + 0.35, y + 0.25, f + 0.1, 0.38, 0.12, 0.1, (p.seed || 4) + 2, MAT.WOOD, { n: 3, rough: 0.08, yaw: 0.6 });
      rod(g, [x - 0.3, y + 0.3, f + 0.02], [x + 0.2, y + 0.45, f + 0.02], 0.02, MAT.WOOD, 4);
      break;
    }
    default:
      throw new Error(`barrowkit: unknown prop kind ${p.kind}`);
  }
}

// ------------------------------------------------------------------------------------------------ the mouths (W-16e)

/**
 * The frame of a dressed mouth: the opening, the inward axis u and the lateral axis v (map, axis-aligned), the map
 * point P(a, l) at `a` metres inwards from the mouth and `l` metres to the left, and a1 — the portal plane, where the
 * earth cover starts (the first point on the axis that is not a terrain hole cell).
 */
function mouthFrame(def, m, env) {
  const o = def.openings.find((q) => q.id === m.opening);
  if (!o || !o.mouth) throw new Error(`barrowkit: ${def.id} mouth dressing for an unknown opening ${m.opening}`);
  const ux = Math.round(Math.cos(o.dir * DEG)), uy = Math.round(Math.sin(o.dir * DEG));
  const vx = -uy, vy = ux;
  const [mx, my] = o.mouth;
  const P = (a, l) => [mx + ux * a + vx * l, my + uy * a + vy * l];
  let a1 = 0;
  while (a1 < o.depth) {
    const q = P(a1 + 0.01, 0);
    if (!env.isHole(Math.floor(q[0]), Math.floor(q[1]))) break;
    a1 += 0.05;
  }
  a1 = Math.round(a1 * 20) / 20;
  return { o, ux, uy, vx, vy, P, a1, yaw: Math.atan2(uy, ux) };
}

/** The plain space (not the hall) under a map point, or null. */
function spaceAtPoint(spaces, x, y) {
  let hit = null;
  for (const s of spaces) if (s.kind !== 'hall' && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) hit = s;
  return hit;
}

/**
 * A grass tuft: `n` thin blades from a small base disc, leaning outwards (or hanging over an edge: hang = true). The
 * normals lean up (the blades light like the ground they grow from); each blade is emitted twice so it shows from
 * both sides.
 */
function tuft(g, x, y, z, size, rnd, { hang = false, out = [0, 0], n = 6 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = rnd() * 0.05;
    const bx = x + Math.cos(a) * r0, by = y + Math.sin(a) * r0;
    const lean = hang ? 0.35 + rnd() * 0.4 : 0.15 + rnd() * 0.45;
    const da = hang ? Math.atan2(out[1], out[0]) + (rnd() - 0.5) * 1.6 : a + (rnd() - 0.5) * 0.8;
    const L = size * (0.6 + rnd() * 0.5);
    const tx = bx + Math.cos(da) * L * lean, ty = by + Math.sin(da) * L * lean;
    const tz = hang ? z - L * (0.55 + rnd() * 0.3) : z + L * Math.sqrt(1 - lean * lean);
    const px = -Math.sin(da) * 0.014, py = Math.cos(da) * 0.014;
    // the face normal of the blade plane (perpendicular to the base edge and the blade direction)
    const e1 = [px * 2, py * 2, 0];
    const e2 = [tx - bx, ty - by, tz - z];
    let fx = e1[1] * e2[2] - e1[2] * e2[1], fy = e1[2] * e2[0] - e1[0] * e2[2], fz = e1[0] * e2[1] - e1[1] * e2[0];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    for (const sg of [1, -1]) {
      const nx = fx * sg * 0.45, ny = fy * sg * 0.45, nz = fz * sg * 0.45 + 1;
      const nl = Math.hypot(nx, ny, nz);
      const k0 = g.v(bx - px, by - py, z - 0.02, nx / nl, ny / nl, nz / nl, MAT.TURF);
      const k1 = g.v(bx + px, by + py, z - 0.02, nx / nl, ny / nl, nz / nl, MAT.TURF);
      const k2 = g.v(tx, ty, tz, nx / nl, ny / nl, nz / nl, MAT.TURF);
      // wind by the side, not by the leaned-up normal (tri() would pick the same winding for both)
      if (sg > 0) g.idx.push(k0, k1, k2);
      else g.idx.push(k0, k2, k1);
    }
  }
}

/**
 * The dressing of one mouth (W-16e):
 *   portal — two sarsen jambs standing just inside the open cut, a lintel stone bedded in the face at the portal plane
 *            (its underside flush with the passage ceiling), optional kerb stones at the foot of the cut face and a
 *            few grass tufts at the stones' feet (TERV 3.2 / 3.4: old barrow entrances of dry stone and sarsen);
 *   crude  — the RV-3 exit: two low stones and a rough lintel slab under a turf brow;
 *   hidden — T-3: no stones in the face; a turf brow sags over the low hole (top turf, underside and skirts bare earth)
 *            with grass hanging from its edge, roots, a few pebbles and tufts in front: a dark gap in the grass at the
 *            foot of the slope, seen when close or when looked for.
 * solidG: collidable (the jambs, lintels, kerb stones, the brow); visG: visual only (tufts, roots, pebbles).
 */
function buildMouth(solidG, visG, def, f, { T, holeAt, spaces }) {
  const { m, o, P, a1, yaw } = f;
  const rnd = rand(m.seed || 1);
  const inner = P(a1 + 0.1, 0);
  const sIn = spaceAtPoint(spaces, inner[0], inner[1]);
  if (!sIn) throw new Error(`barrowkit: ${def.id} mouth ${o.id}: no space behind the portal plane`);
  const outer = P(Math.max(0.05, a1 - 0.1), 0);
  const sOut = spaceAtPoint(spaces, outer[0], outer[1]) || sIn;
  const w = Math.abs(f.ux) ? (sIn.y1 - sIn.y0) / 2 : (sIn.x1 - sIn.x0) / 2;
  const ceilZ = ceilAt(sIn, inner[0], inner[1]);
  const floorZ = Math.min(floorAt(sIn, inner[0], inner[1]), floorAt(sOut, outer[0], outer[1]));
  const ground = (a, l) => T(...P(a, l));
  const style = m.style;

  // --- stones: jambs and lintel
  let lintelTop = ceilZ;
  if (style === 'portal' || style === 'crude') {
    const big = !!m.big;
    const rl = style === 'crude' ? 0.22 : big ? 0.42 : 0.34; // lateral half size
    const ra = style === 'crude' ? 0.2 : 0.3; // half size along the axis
    // a short open cut (one cell): the cut face is the steep terrain slope across that cell, so the portal stands at
    // its foot, in the mouth plane, free in front of the bank (like the portal stones before a passage mound); in a
    // long open trench (the Z07 stair) at the portal plane between the dry-stone walls
    const ap = style === 'portal' && a1 <= 1.5 ? 0.15 : a1 - 0.18;
    const pf = P(ap, 0);
    const z0 = Math.min(floorZ, floorAt(spaceAtPoint(spaces, pf[0], pf[1]) || sOut, pf[0], pf[1])) - 0.25;
    const z1 = ceilZ + 0.1;
    for (const sd of [-1, 1]) {
      // standing proud of the trench wall (its inner face ~0.15 m inside the passage line), so it frames the opening
      const [x, y] = P(ap, sd * (w + rl * (m.inset ?? 0.55)));
      const rh = (z1 - z0) / 2;
      stone(solidG, x, y, z0 + rh, ra, rl, rh, (m.seed || 1) + (sd > 0 ? 3 : 7), MAT.SARSEN, { n: 5, rough: 0.09, yaw: yaw + sd * (m.lean || 0) });
    }
    const lh = style === 'crude' ? 0.15 : big ? 0.32 : 0.26;
    const span = w + rl * 2 + (style === 'crude' ? 0.1 : 0.2);
    const [lx, ly] = P(ap === a1 - 0.18 || m.lintelBack ? a1 + 0.05 : ap, 0);
    stone(solidG, lx, ly, ceilZ + lh * 0.85, style === 'crude' ? 0.26 : 0.32, span, lh, (m.seed || 1) + 11, MAT.SARSEN, { n: 5, rough: 0.07, yaw });
    lintelTop = ceilZ + lh * 1.75;
    // kerb stones half sunk at the foot of the face, in front of it to both sides
    for (let k = 0; k < (m.kerb || 0); k++) {
      for (const sd of [-1, 1]) {
        const l = sd * (w + 2 * rl + 0.35 + k * 0.85 + rnd() * 0.2);
        const a = -0.35 - k * 0.25 - rnd() * 0.2;
        const s = 0.26 + rnd() * 0.12;
        const [x, y] = P(a, l);
        stone(solidG, x, y, ground(a, l) + s * 0.15, s * 1.0, s * 1.25, s * 0.8, (m.seed || 1) + 20 + k * 2 + (sd > 0 ? 1 : 0), MAT.SARSEN, { n: 4, rough: 0.12, yaw: yaw + (rnd() - 0.5) * 0.5 });
      }
    }
    // tufts at the jambs' feet
    for (let k = 0; k < 8; k++) {
      const sd = k % 2 ? 1 : -1;
      const l = sd * (w + 0.35 + rnd() * (2 * rl + 0.6));
      const a = -0.2 - rnd() * 0.8;
      const [x, y] = P(a, l);
      if (holeAt(x, y)) continue;
      tuft(visG, x, y, ground(a, l), 0.22 + rnd() * 0.12, rnd);
    }
  }

  // --- the turf brow (crude, hidden): the grass mat of the slope lies over the open notch cell, raised just enough
  // over the hole to leave the crawl's height free — the mouth becomes a low dark slit under a sagging brow, flush with
  // the slope around it; grass and roots hang from the brow's edge and veil the hole
  if (style === 'crude' || style === 'hidden') {
    const front = -(m.reach ?? 0.08);
    const back = a1 + 0.5;
    const half = w + (m.side ?? 0.9);
    const thick = 0.09;
    // the underside over the passage: the crawl's ceiling (+ a little), or the rough lintel's top
    const lift = style === 'crude' ? lintelTop + 0.02 : ceilZ + 0.22;
    const us = [];
    for (let i = 0; i <= 10; i++) us.push(front + ((back - front) * i) / 10);
    const vs = [];
    for (let j = 0; j <= 14; j++) vs.push(-half + (2 * half * j) / 14);
    const wl = (l) => {
      const t = Math.min(1, Math.max(0, (Math.abs(l) - (w + 0.05)) / 0.45));
      return 1 - t * t * (3 - 2 * t);
    };
    const top = (a, l) => {
      const g = T(...P(a, l));
      const raise = Math.max(0, lift + thick - g) * wl(l);
      const bump = (noise3(a * 3.1, l * 3.1, 0, m.seed || 1) - 0.5) * 0.05;
      return g + 0.035 + raise + bump * wl(l);
    };
    const nrm = (a, l) => {
      const e = 0.05;
      const dza = (top(a + e, l) - top(a - e, l)) / (2 * e), dzl = (top(a, l + e) - top(a, l - e)) / (2 * e);
      const gx = dza * f.ux + dzl * f.vx, gy = dza * f.uy + dzl * f.vy;
      const L = Math.hypot(gx, gy, 1);
      return [-gx / L, -gy / L, 1 / L];
    };
    solidG.grid(us, vs, (a, l) => [...P(a, l), top(a, l)], (a, l) => nrm(a, l), MAT.TURF);
    solidG.grid(us, vs, (a, l) => [...P(a, l), top(a, l) - thick * wl(l)], [0, 0, -1], MAT.EARTH);
    // the brow's edge over the hole: a ragged strip of earth and roots
    const jag = (l) => (0.02 + noise3(l * 7.3, 0.5, 0.5, (m.seed || 1) + 5) * 0.07) * wl(l);
    solidG.grid(vs, [0, 1], (l, v) => {
      const zt = top(front, l), zb = zt - (thick + jag(l)) * wl(l);
      return [...P(front, l), zt + (zb - zt) * v];
    }, [-f.ux, -f.uy, 0], MAT.EARTH);
    const outDir = [-f.ux, -f.uy];
    // grass hanging from the brow (a veil over the hole), tufts on it
    for (let l = -(w + 0.45); l <= w + 0.45; l += 0.1 + rnd() * 0.05) {
      const over = Math.abs(l) <= w + 0.1;
      const [x, y] = P(front + 0.03, l);
      tuft(visG, x, y, top(front, l) - 0.02, over ? 0.3 + rnd() * 0.18 : 0.2 + rnd() * 0.1, rnd, { hang: over, out: outDir, n: over ? 8 : 5 });
    }
    for (let k = 0; k < 12; k++) {
      const a = front + 0.08 + rnd() * (back - front - 0.1);
      const l = (rnd() * 2 - 1) * (half - 0.15);
      const [x, y] = P(a, l);
      tuft(visG, x, y, top(a, l), 0.18 + rnd() * 0.14, rnd);
    }
    // roots hanging from the underside
    for (let k = 0; k < (style === 'hidden' ? 6 : 3); k++) {
      const l = (rnd() * 2 - 1) * w * 0.9;
      const a = front + 0.03 + rnd() * 0.15;
      const z = top(a, l) - thick - 0.01;
      const L = 0.12 + rnd() * 0.22;
      const [x0, y0] = P(a, l);
      const [x1, y1] = P(a - 0.02 + rnd() * 0.05, l + (rnd() - 0.5) * 0.08);
      const [x2, y2] = P(a - 0.04 + rnd() * 0.08, l + (rnd() - 0.5) * 0.14);
      rod(visG, [x0, y0, z + 0.02], [x1, y1, z - L * 0.5], 0.011 + rnd() * 0.006, MAT.WOOD, 4);
      rod(visG, [x1, y1, z - L * 0.5], [x2, y2, z - L], 0.007 + rnd() * 0.004, MAT.WOOD, 4);
    }
  }

  // --- ground in front: pebbles half sunk in the turf (off the path) and tufts
  const nPeb = style === 'hidden' ? 5 : style === 'crude' ? 3 : 0;
  for (let k = 0; k < nPeb; k++) {
    const sd = k % 2 ? 1 : -1;
    const l = sd * (w + 0.15 + rnd() * 0.8);
    const a = -0.2 - rnd() * 0.9;
    const s = 0.1 + rnd() * 0.12;
    const [x, y] = P(a, l);
    stone(visG, x, y, ground(a, l) + s * 0.25, s * 1.1, s, s * 0.7, (m.seed || 1) + 40 + k, MAT.SARSEN, { n: 3, rough: 0.15, yaw: rnd() * 6 });
  }
  const nTuft = style === 'hidden' ? 18 : style === 'crude' ? 10 : 0;
  for (let k = 0; k < nTuft; k++) {
    const a = -0.15 - rnd() * 2.0;
    let l = (rnd() * 2 - 1) * (w + 1.4);
    if (Math.abs(l) < w * 0.6 && a > -1.0) l += Math.sign(l || 1) * w;
    const [x, y] = P(a, l);
    if (holeAt(x, y)) continue;
    tuft(visG, x, y, ground(a, l), 0.2 + rnd() * 0.16, rnd);
  }
}

// ------------------------------------------------------------------------------------------------ helpers for QA

/** The axis-aligned plan size of a space (m) — QA against TERV 3.2 / 3.4. */
export function spaceSize(s) {
  if (s.kind === 'hall') return { w: s.hall.a * 2, d: s.hall.b * 2, h: s.hall.apex };
  return { w: +(s.x1 - s.x0).toFixed(3), d: +(s.y1 - s.y0).toFixed(3), h: s.vault ? s.vault.apex : s.h };
}

export { DEG };
