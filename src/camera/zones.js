// Camera zones (TERV 4.8 tunnel mode, JK-14): where the camera switches to tunnel mode, the ceiling height of that
// space (the ceiling limit comes from zone data, never from a raycast) and the corridor axis for the soft yaw alignment.
//
// Until W-16 brings src/world/zones.js, zones are oriented boxes registered here. W-16 can either add its zones to
// this list or plug its own lookup in with setProvider(fn):
//
//   const zones = getCameraRig(ctx).zones;
//   zones.add({ cx, cz, hx, hz, yaw, y0, y1, tags: ['corridor'], ceiling: 2.8, axisYaw: 0 });
//   zones.setProvider((x, y, z, out) => { …fill out (same fields)…; return true; });   // true = inside a zone
//
// A zone: centre (cx, cz), half extents (hx along the zone's local x, hz along its local z), rotation `yaw` about +Y
// (the zone's local −Z = yaw direction, like a camera), vertical range [y0, y1]; tags (TUNNEL_TAGS → tunnel mode,
// BIG_CHAMBER_TAG → boss chamber rules), `ceiling` = absolute world y of the ceiling (NaN: no ceiling limit), and
// `axisYaw` = the corridor direction (NaN: no axis alignment; default = the zone's yaw for 'corridor' zones).
// When several zones contain the point, the smallest (by floor area) wins — a corridor inside a big chamber box.
import { BIG_CHAMBER_TAG, TUNNEL_TAGS } from './config.js';

export function createCameraZones() {
  const list = [];
  let provider = null;
  const tmp = { tags: null, ceiling: NaN, axisYaw: NaN, zone: null };

  /** Result of query(): plain fields, reused. */
  const res = { inside: false, tunnel: false, bigChamber: false, ceiling: NaN, axisYaw: NaN, tags: null, zone: null };

  function contains(z, x, y, zz) {
    if (y < z.y0 || y > z.y1) return false;
    const dx = x - z.cx;
    const dz = zz - z.cz;
    // into zone-local coordinates (rotate by −yaw)
    const c = Math.cos(z.yaw);
    const s = Math.sin(z.yaw);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return Math.abs(lx) <= z.hx && Math.abs(lz) <= z.hz;
  }

  const api = {
    list,
    add(z) {
      const zone = {
        cx: 0, cz: 0, hx: 1, hz: 1, yaw: 0, y0: -Infinity, y1: Infinity, tags: [], ceiling: NaN, ...z,
      };
      if (zone.axisYaw === undefined) zone.axisYaw = zone.tags.includes('corridor') ? zone.yaw : NaN;
      zone.area = zone.hx * zone.hz;
      list.push(zone);
      list.sort((a, b) => a.area - b.area);
      return zone;
    },
    /** Axis-aligned helper: box from (x0, y0, z0) to (x1, y1, z1). */
    addBox(x0, y0, z0, x1, y1, z1, opts = {}) {
      return api.add({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, yaw: 0, y0, y1, ...opts });
    },
    remove(zone) {
      const i = list.indexOf(zone);
      if (i >= 0) list.splice(i, 1);
    },
    clear() {
      list.length = 0;
    },
    /** fn(x, y, z, out) → true when inside a zone; fills out.tags, out.ceiling, out.axisYaw (W-16). null = the list. */
    setProvider(fn) {
      provider = fn;
    },
    /** The zone at a point (the subject's feet + 0.1 m). Returns the shared result object. */
    query(x, y, z) {
      res.inside = false;
      res.tags = null;
      res.ceiling = NaN;
      res.axisYaw = NaN;
      res.zone = null;
      if (provider) {
        tmp.tags = null;
        tmp.ceiling = NaN;
        tmp.axisYaw = NaN;
        tmp.zone = null;
        if (provider(x, y, z, tmp)) {
          res.inside = true;
          res.tags = tmp.tags;
          res.ceiling = tmp.ceiling;
          res.axisYaw = tmp.axisYaw;
          res.zone = tmp.zone;
        }
      } else {
        for (let i = 0; i < list.length; i++) {
          const zn = list[i];
          if (contains(zn, x, y, z)) {
            res.inside = true;
            res.tags = zn.tags;
            res.ceiling = zn.ceiling;
            res.axisYaw = zn.axisYaw;
            res.zone = zn;
            break;
          }
        }
      }
      res.tunnel = false;
      res.bigChamber = false;
      if (res.tags) {
        for (let i = 0; i < res.tags.length; i++) {
          const t = res.tags[i];
          if (TUNNEL_TAGS.includes(t)) res.tunnel = true;
          if (t === BIG_CHAMBER_TAG) res.bigChamber = true;
        }
      }
      return res;
    },
  };
  return api;
}
