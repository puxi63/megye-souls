// Barrow zones (W-16, TERV 4.8 / JK-14 tunnel camera, W-08a corridor queueing, TERV 3.8 "Halomban" atmosphere):
// the zone records of every interior space of src/world/barrowkit.js in WORLD coordinates, in the exact shape of the
// W-07 camera zones (src/camera/zones.js add(): cx, cz, hx, hz, yaw, y0, y1, tags, ceiling, axisYaw), so they can be
// added to the rig as they are (the AI's corridor lookup reads the same records: brain.js corridorAt / inLine).
// No three.js: node QA uses it too.
//
//   import { barrowZones, createBarrowZones } from './zones.js';
//   const zones = createBarrowZones({ only: ['z04', 'z13'] });     // default: every barrow
//   for (const z of zones.list) rig.zones.add(z);                  // W-07 (the smallest zone wins where they overlap)
//   zones.query(X, Y, Z)        → the zone record or null (the smallest containing one, as W-07)
//   zones.interiorAt(X, Y, Z)   → 0 outside … 1 deep inside (ramps up over the first metres from a mouth): the input
//                                 of atmos.setInterior(w) (W-12, which eases it over 2 s)
//   zones.barrowAt(X, Y, Z)     → barrow id or null
//
// Tags: 'corridor' (W-07 tunnel mode + W-08a queueing; axisYaw = the corridor direction, camera-yaw convention),
// 'tunnel' (crawls, RV-4: tunnel mode, no queueing), 'smallChamber' (tunnel mode; every chamber up to 6 × 5 m),
// 'bigChamber' (the great oval chamber: W-07 big-chamber rules), plus 'chamber', 'interior', 'barrow:<id>' and the
// space's own tags (mouth, fogwall, graveChamber, antechamber, rv4, crawl). `ceiling` = the absolute world y of the
// space's lowest ceiling (the tunnel camera's ceiling limit comes from here, never from a raycast — TERV 4.8); sloped
// and stepped spaces are cut into pieces of at most 2 m so the limit follows the ceiling. The great chamber has no
// ceiling limit (its cone vault rises from 3.0 to 7.5 m; the camera collides with it).
import { BARROWS, spaceCeilingMin, floorAt, ceilAt } from './barrowkit.js';

const PIECE = 2;
/** Interior weight ramp from a mouth (m along the opening's direction): 0 at RAMP0, 1 at RAMP1. */
const RAMP0 = 1.0;
const RAMP1 = 7.0;

function zoneRecord(def, s, x0, x1, y0, y1, extra = {}) {
  const tags = [...(s.tags || []), 'interior', `barrow:${def.id}`];
  // the floor / ceiling range of this piece
  let fMin = Infinity, fMax = -Infinity, cMin = Infinity;
  if (s.kind === 'hall') {
    fMin = fMax = s.floor;
    cMin = s.floor + s.hall.apex;
  } else {
    for (const px of [x0, (x0 + x1) / 2, x1 - 1e-6]) {
      for (const py of [y0, (y0 + y1) / 2, y1 - 1e-6]) {
        const f = floorAt(s, px, py);
        fMin = Math.min(fMin, f);
        fMax = Math.max(fMax, f);
        cMin = Math.min(cMin, s.vault ? floorAt(s, px, py) + s.h + s.vault.step * 2 : ceilAt(s, px, py));
      }
    }
  }
  const isCorr = tags.includes('corridor') || tags.includes('tunnel');
  const alongX = isCorr && Number.isFinite(s.axisYaw) && Math.abs(Math.sin(s.axisYaw)) > 0.5;
  // world: X = x, Z = -y; for corridors along X the zone is rotated by 90 deg so hz runs along the axis (brain.js)
  const cx = (x0 + x1) / 2;
  const cz = -(y0 + y1) / 2;
  const w = (x1 - x0) / 2;
  const d = (y1 - y0) / 2;
  return {
    id: extra.id || s.id,
    space: s.id,
    barrow: def.id,
    cx,
    cz,
    hx: alongX ? d : w,
    hz: alongX ? w : d,
    yaw: alongX ? Math.PI / 2 : 0,
    y0: fMin - 0.6,
    y1: (s.kind === 'hall' ? s.floor + s.hall.apex : Math.max(cMin, fMax + 1)) + 0.6,
    tags,
    ceiling: s.kind === 'hall' ? NaN : cMin,
    axisYaw: isCorr && Number.isFinite(s.axisYaw) ? s.axisYaw : NaN,
  };
}

/** The zone records of the barrows (WORLD coordinates). */
export function barrowZones(only = null) {
  const out = [];
  for (const def of BARROWS) {
    if (only && !only.includes(def.id)) continue;
    for (const s of def.spaces) {
      if (s.zone === false) continue;
      const f = s.floor;
      if (typeof f === 'number' && !s.vault) {
        out.push(zoneRecord(def, s, s.x0, s.x1, s.y0, s.y1));
        continue;
      }
      if (s.vault) {
        out.push(zoneRecord(def, s, s.x0, s.x1, s.y0, s.y1));
        continue;
      }
      // sloped / stepped: pieces along the axis
      const lo = f.axis === 'x' ? s.x0 : s.y0;
      const hi = f.axis === 'x' ? s.x1 : s.y1;
      const n = Math.max(1, Math.ceil((hi - lo) / PIECE));
      for (let k = 0; k < n; k++) {
        const a = lo + ((hi - lo) * k) / n;
        const b = lo + ((hi - lo) * (k + 1)) / n;
        out.push(f.axis === 'x' ? zoneRecord(def, s, a, b, s.y0, s.y1, { id: `${s.id}#${k}` }) : zoneRecord(def, s, s.x0, s.x1, a, b, { id: `${s.id}#${k}` }));
      }
    }
  }
  return out;
}

/** Mouths of the barrows (openings with a direction, world): the interior weight ramps up from them. */
export function barrowMouths(only = null) {
  const out = [];
  for (const def of BARROWS) {
    if (only && !only.includes(def.id)) continue;
    for (const o of def.openings) {
      if (!o.mouth) continue;
      const a = (o.dir * Math.PI) / 180;
      // map direction (cos, sin) → world (X, Z = -y)
      out.push({ barrow: def.id, id: o.id, X: o.mouth[0], Z: -o.mouth[1], dx: Math.cos(a), dz: -Math.sin(a), half: o.width / 2 + 1, sealed: /RV-4/.test(o.id) });
    }
  }
  return out;
}

function contains(z, X, Y, Z) {
  if (Y < z.y0 || Y > z.y1) return false;
  const dx = X - z.cx;
  const dz = Z - z.cz;
  const c = Math.cos(z.yaw);
  const s = Math.sin(z.yaw);
  return Math.abs(dx * c - dz * s) <= z.hx && Math.abs(dx * s + dz * c) <= z.hz;
}

export function createBarrowZones({ only = null } = {}) {
  const list = barrowZones(only).sort((a, b) => a.hx * a.hz - b.hx * b.hz);
  const mouths = barrowMouths(only);
  let rv4Open = false;
  const api = {
    list,
    mouths,
    query(X, Y, Z) {
      for (let i = 0; i < list.length; i++) if (contains(list[i], X, Y, Z)) return list[i];
      return null;
    },
    barrowAt(X, Y, Z) {
      const z = api.query(X, Y, Z);
      return z ? z.barrow : null;
    },
    /** RV-4 open: its mouth then lets the outside in like the others. */
    setRv4Open(on) {
      rv4Open = !!on;
    },
    interiorAt(X, Y, Z) {
      const z = api.query(X, Y, Z);
      if (!z) return 0;
      let w = 1;
      for (const m of mouths) {
        if (m.barrow !== z.barrow || (m.sealed && !rv4Open)) continue;
        const ax = X - m.X, az = Z - m.Z;
        const along = ax * m.dx + az * m.dz;
        const lat = Math.abs(-ax * m.dz + az * m.dx);
        if (lat > m.half + 2 || along > RAMP1 + 1) continue;
        const t = Math.min(1, Math.max(0, (along - RAMP0) / (RAMP1 - RAMP0)));
        w = Math.min(w, t * t * (3 - 2 * t));
      }
      return w;
    },
  };
  return api;
}

export { spaceCeilingMin };
