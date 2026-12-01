// W-61: the map's pure part (no DOM, no three.js — node QA imports it): which baked map a page shows, the fog of war
// (discovered cells, an additive save field), the image ↔ world transform and the marker list the full map and the
// corner minimap draw. The baked image + its meta (assets/world/<map>/map.webp + map.json) come from tools/mapbake.
//
//   mapIdFor(search, pathname)          → the baked map id of a page ('shire-proto', 'shire-test') or null
//   createFog(meta, state)              → { cols, rows, cell, has(cx, cy), revealAt(X, Z, r) → newly opened cells,
//                                          discoveredAt(X, Z), ratio(), encode(), save() } — reads / writes
//                                          state.map.fog[mapId] (base64 bitset, row-major from the north-west cell)
//   toImage(meta, X, Z) / toWorld(meta, u, v)   world metres (X east, Z south) ↔ image pixels
//   markersOf(meta, state, o)           → { fires, gates, pile, objective, title } for the current save state
//   objectiveMark(meta, obj, fog)       → W-63: the main-quest marker (fog-safe: under the fog only a coarse area)
//   edgeArrow(cx, cy, tx, ty, hw, hh, pad) → W-63: where a view's edge arrow towards an off-view point sits (or null)
//   heroInCombat(hero, fighters, frame) → true while fast travel is refused (W-20d: „harcban tiltva”)
//   nearestFire(fires, u, v, maxPx)     → the discovered fire nearest to an image point (the pad / mouse selection)
//
// SAVE (additive, optional — no version bump): state.map = { v: 1, fog: { [mapId]: { c, cols, rows, d } } }. A record
// without it starts with an empty fog (plus the cells around its lit fires); an unknown / mismatching grid is reset.
import { pageArea } from '../areas/registry.js';
import { LANTERNS } from '../data/camp.js';
import { GATE_BY_ID } from '../data/gates.js';
import { campEffects, lanternHas } from '../progression/camp.js';
import { dangerOf } from '../progression/gates.js';

/** Page area (src/areas/registry.js) → baked map id. The Shire campaign runs on the W-PROTO map until W-40's tiles. */
export const MAP_AREAS = Object.freeze({
  shire: 'shire', // W-40a: the real Shire area (assets/world/shire, tools/mapbake TILE_AREAS.shire)
  'shire-proto': 'shire-proto', // W-40a: the prototype page's own area id
  'rivendell-road': 'shire-proto',
  'shire-test': 'shire-test',
});

/** Tunables: the fog reveal radius around the hero (m), around a lit fire, the travel refusal window (frames). */
export const MAP_TUNING = Object.freeze({ revealR: 22, fireR: 14, combatFrames: 480, combatNear: 14, sightR: 30 });

/** The settings section `map` (settings.define; additive only once the user plays). */
export const MAP_DEFAULTS = Object.freeze({
  minimap: true, // the round corner minimap (the user: „ki/bekapcsolható a beállításokban, alapból be”)
  objective: true, // W-63: the main-quest marker on the map and the minimap (the user: „merre felé visz a fő küldetés”)
});

/**
 * W-63: the main-quest marker under the fog — the objective snapped to the centre of a `fuzz` m block and drawn as a
 * vague circle of `fuzzR` m (the direction and the rough area only: no exact place, no name). `rimInset`: the minimap's
 * rim arrow sits this many px inside the disc's edge (the marker shows on the disc while it is nearer than that).
 */
export const OBJECTIVE_TUNING = Object.freeze({ fuzz: 48, fuzzR: 30, rimInset: 10 });

/** The baked map of a page: `?maparea=<map id | area id>` wins, else the page's area (registry.js pageArea). */
export function mapIdFor(search = globalThis.location?.search ?? '', pathname = globalThis.location?.pathname ?? '') {
  const p = new URLSearchParams(search || '');
  const forced = p.get('maparea');
  if (forced === '0') return null;
  if (forced) return MAP_AREAS[forced] || (Object.values(MAP_AREAS).includes(forced) ? forced : null);
  const a = pageArea(search, pathname);
  return (a && MAP_AREAS[a]) || null;
}

// ------------------------------------------------------------------------------------------------- transforms

export function toImage(meta, X, Z, out = { u: 0, v: 0 }) {
  const w = meta.world;
  out.u = ((X - w.x0) / (w.x1 - w.x0)) * meta.w;
  out.v = ((Z - w.z0) / (w.z1 - w.z0)) * meta.h;
  return out;
}

export function toWorld(meta, u, v, out = { x: 0, z: 0 }) {
  const w = meta.world;
  out.x = w.x0 + (u / meta.w) * (w.x1 - w.x0);
  out.z = w.z0 + (v / meta.h) * (w.z1 - w.z0);
  return out;
}

/** CSS rotation (radians, clockwise) of an up-pointing arrow for an actor yaw (yaw 0 faces +Z = south = map down). */
export const arrowAngle = (yaw) => Math.PI - yaw;

// ------------------------------------------------------------------------------------------------- base64 bitset

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function bytesToB64(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return s;
}
export function b64ToBytes(s, len) {
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < s.length && o < len; i += 4) {
    const c = [0, 1, 2, 3].map((k) => B64.indexOf(s[i + k]));
    if (c[0] < 0 || c[1] < 0) break;
    const n = (c[0] << 18) | (c[1] << 12) | (Math.max(0, c[2]) << 6) | Math.max(0, c[3]);
    out[o++] = (n >> 16) & 255;
    if (c[2] >= 0 && o < len) out[o++] = (n >> 8) & 255;
    if (c[3] >= 0 && o < len) out[o++] = n & 255;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the fog

/** The save block of the map (created when missing; a malformed one is replaced). */
export function mapBlock(state) {
  if (!state.map || typeof state.map !== 'object' || Array.isArray(state.map)) state.map = { v: 1, fog: {} };
  if (!state.map.fog || typeof state.map.fog !== 'object') state.map.fog = {};
  if (typeof state.map.v !== 'number') state.map.v = 1;
  return state.map;
}

export function createFog(meta, state = null) {
  const cell = meta.fog.cell;
  const cols = meta.fog.cols;
  const rows = meta.fog.rows;
  const n = cols * rows;
  const bits = new Uint8Array(Math.ceil(n / 8));
  let count = 0;
  let version = 0;
  const w = meta.world;
  if (state) {
    const rec = mapBlock(state).fog[meta.id];
    if (rec && rec.c === cell && rec.cols === cols && rec.rows === rows && typeof rec.d === 'string') bits.set(b64ToBytes(rec.d, bits.length));
  }
  for (let i = 0; i < n; i++) if (bits[i >> 3] & (1 << (i & 7))) count++;
  const fog = {
    id: meta.id,
    cell,
    cols,
    rows,
    bits,
    get count() {
      return count;
    },
    /** Bumped on every change (the views redraw their fog layer when it moves). */
    get version() {
      return version;
    },
    has(cx, cy) {
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
      const i = cy * cols + cx;
      return !!(bits[i >> 3] & (1 << (i & 7)));
    },
    cellOf(X, Z, out = { cx: 0, cy: 0 }) {
      out.cx = Math.floor((X - w.x0) / cell);
      out.cy = Math.floor((Z - w.z0) / cell);
      return out;
    },
    discoveredAt(X, Z) {
      return fog.has(Math.floor((X - w.x0) / cell), Math.floor((Z - w.z0) / cell));
    },
    /** Opens every cell whose centre lies within r of (X, Z); returns how many were new. */
    revealAt(X, Z, r = MAP_TUNING.revealR) {
      const c0x = Math.max(0, Math.floor((X - r - w.x0) / cell));
      const c1x = Math.min(cols - 1, Math.floor((X + r - w.x0) / cell));
      const c0y = Math.max(0, Math.floor((Z - r - w.z0) / cell));
      const c1y = Math.min(rows - 1, Math.floor((Z + r - w.z0) / cell));
      let added = 0;
      const r2 = r * r;
      for (let cy = c0y; cy <= c1y; cy++) {
        const dz = w.z0 + (cy + 0.5) * cell - Z;
        for (let cx = c0x; cx <= c1x; cx++) {
          const dx = w.x0 + (cx + 0.5) * cell - X;
          if (dx * dx + dz * dz > r2) continue;
          const i = cy * cols + cx;
          const m = 1 << (i & 7);
          if (bits[i >> 3] & m) continue;
          bits[i >> 3] |= m;
          added++;
        }
      }
      if (added) {
        count += added;
        version++;
      }
      return added;
    },
    ratio: () => count / n,
    encode: () => bytesToB64(bits),
    /** Writes the fog into state.map (the game's own save then stores it). */
    save(s = state) {
      if (!s) return false;
      mapBlock(s).fog[meta.id] = { c: cell, cols, rows, d: fog.encode() };
      return true;
    },
  };
  return fog;
}

// ------------------------------------------------------------------------------------------------- markers

const isShire = (s) => s && s.campaign === 'shire' && s.roguelite && typeof s.roguelite === 'object';

/**
 * What the views draw, from the save state (a rare call: map open, a save change; never per frame):
 *   fires   [{ id, hu, x, z, hero, lit }]        the baked fires; `lit` = discovered (world.litFires) → fast travel
 *   gates   [{ id, code, x, z, target, color, danger, crossed, known, waymark }]   known: its cell discovered, or the
 *           L-3 waymark of a lit lantern points to it (the target level then shows even under the fog)
 *   pile    { x, z, exact, r } | null            the faint pile: exact with T-8 (Kupac-jelző), else a 12 m circle
 */
export function markersOf(meta, state, { fog = null, level = null, objective = null } = {}) {
  const lit = new Set(state?.world?.litFires || []);
  const fires = (meta.fires || []).map((f) => ({ ...f, hu: LANTERNS[f.id]?.hu || f.hu, lit: lit.has(f.id) }));
  const shire = isShire(state);
  const lv = level ?? state?.level ?? 1;
  const rlb = shire ? state.roguelite : null;
  const waymark = shire && fires.some((f) => f.lit && lanternHas(state, f.id, 'l3'));
  const gates = (meta.gates || []).map((g) => {
    const row = GATE_BY_ID[g.id];
    const d = dangerOf(g.id, lv);
    const known = !fog || fog.discoveredAt(g.x, g.z);
    const isWay = !!(waymark && rlb && rlb.gate === g.id);
    return {
      id: g.id,
      code: row?.code || g.id.toUpperCase(),
      hu: row?.hu || '',
      x: g.x,
      z: g.z,
      target: row ? row.target.slice() : null,
      color: d.color,
      danger: d.hu,
      crossed: !!rlb?.gates?.[g.id]?.crossed,
      known: known || isWay,
      waymark: isWay,
    };
  });
  let pile = null;
  const d = state?.world?.drop;
  if (d && (!meta.saveArea || d.area === meta.saveArea) && Number.isFinite(d.x) && Number.isFinite(d.y)) {
    const exact = shire ? campEffects(state).pileMarker : true; // (the Barrow-downs slice: the W-19 pile is exact)
    pile = { x: d.x, z: -d.y, exact, r: exact ? 0 : 12, xp: d.xp || 0 };
  }
  return { fires, gates, pile, objective: objectiveMark(meta, objective, fog), title: meta.hu || '' };
}

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * W-63: the main-quest marker of an objective { id, x, z, label? } (world metres; an area's ctx.mainObjective()), or
 * null. Kept inside the map's bounds (`clamped`: the real target lies beyond the map's edge). FOG-SAFE: when the
 * target's cell is undiscovered, the marker is the centre of its OBJECTIVE_TUNING.fuzz m block with a vague radius,
 * and carries no label — the map never shows a hidden place or name.
 *   → { id, x, z, exact, r, label, clamped }
 */
export function objectiveMark(meta, obj, fog = null) {
  if (!meta || !obj || !Number.isFinite(obj.x) || !Number.isFinite(obj.z)) return null;
  const w = meta.world;
  const x = clampN(obj.x, w.x0, w.x1);
  const z = clampN(obj.z, w.z0, w.z1);
  const clamped = x !== obj.x || z !== obj.z;
  const id = String(obj.id || 'main');
  if (!fog || (!clamped && fog.discoveredAt(x, z))) return { id, x, z, exact: true, r: 0, label: String(obj.label || ''), clamped };
  const F = OBJECTIVE_TUNING.fuzz;
  const fx = clampN(w.x0 + (Math.floor((x - w.x0) / F) + 0.5) * F, w.x0, w.x1);
  const fz = clampN(w.z0 + (Math.floor((z - w.z0) / F) + 0.5) * F, w.z0, w.z1);
  return { id, x: fx, z: fz, exact: false, r: OBJECTIVE_TUNING.fuzzR, label: '', clamped };
}

/**
 * W-63: the edge arrow of a view towards a point. (cx, cy) the view centre, (tx, ty) the point, hw / hh the view's half
 * size, pad the inset of the arrow from the edge (all in the same screen units). Null when the point is inside the
 * inset rectangle (the marker itself is visible); else { x, y, ang } — the arrow's place on the inset rectangle along
 * the ray from the centre, its angle (radians, clockwise from up: a CSS / canvas rotation of an up-pointing arrow).
 */
export function edgeArrow(cx, cy, tx, ty, hw, hh, pad = 0) {
  const dx = tx - cx;
  const dy = ty - cy;
  const ax = Math.max(1, hw - pad);
  const ay = Math.max(1, hh - pad);
  if (Math.abs(dx) <= ax && Math.abs(dy) <= ay) return null;
  const k = Math.min(dx ? ax / Math.abs(dx) : Infinity, dy ? ay / Math.abs(dy) : Infinity);
  return { x: cx + dx * k, y: cy + dy * k, ang: Math.atan2(dx, -dy) };
}

/**
 * W-20d: no fast travel in a fight — the hero fought within the last 8 s (focus.lastCombat), or a living enemy sees
 * the hero within 30 m / stands within 14 m with the hero as its target.
 */
export function heroInCombat(hero, fighters, frame) {
  if (!hero) return false;
  const last = hero.focus?.lastCombat;
  // (R1: lastCombat === focus.born is the enabling frame (the boot), not a fight — fast travel was refused for 8 s after a load)
  if (Number.isFinite(last) && last !== hero.focus.born && frame - last < MAP_TUNING.combatFrames) return true;
  const hx = hero.actor?.x ?? 0;
  const hz = hero.actor?.z ?? 0;
  const near2 = MAP_TUNING.combatNear * MAP_TUNING.combatNear;
  for (const f of fighters || []) {
    if (!f || f === hero || !f.alive || f.team === hero.team) continue;
    const dx = (f.actor?.x ?? 1e9) - hx;
    const dz = (f.actor?.z ?? 1e9) - hz;
    const d2 = dx * dx + dz * dz;
    // (aiSeesHero can stay set after the enemy lost the hero: only an enemy within the sight range counts)
    if (f.aiSeesHero === hero && d2 < MAP_TUNING.sightR * MAP_TUNING.sightR) return true;
    if (d2 < near2 && (f.target === hero || f.aggro)) return true;
  }
  return false;
}

/** The lit fire nearest to an image point within maxPx (null: none). */
export function nearestFire(meta, fires, u, v, maxPx = Infinity) {
  let best = null;
  let bd = maxPx * maxPx;
  const p = { u: 0, v: 0 };
  for (const f of fires) {
    if (!f.lit) continue;
    toImage(meta, f.x, f.z, p);
    const d = (p.u - u) ** 2 + (p.v - v) ** 2;
    if (d <= bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}

/**
 * The stlTrack marks (W-34h „kém a térképen a nyomolvasásnál”): while the hero's tracking runs, every living enemy
 * within its radius (the Rider within the III radius) — { x, z, yaw, spy, rider }. `spy`: an enemy marked as a spy
 * (def.spy, the „déli kém” of K3 once it exists). Fills `out` (reused) and returns its length.
 */
export function trackMarks(hero, fighters, frame, out) {
  out.length = 0;
  if (!hero || !(hero.trackUntil > frame)) return 0;
  const hx = hero.actor?.x ?? 0;
  const hz = hero.actor?.z ?? 0;
  const r = hero.trackR || 25;
  const rr = hero.trackRiderR || 0;
  for (const f of fighters || []) {
    if (!f || f === hero || !f.alive || f.team === hero.team || !f.actor) continue;
    const rider = f.def?.id === 'rider' || f.def?.rider === true;
    const lim = rider && rr > r ? rr : r;
    const dx = f.actor.x - hx;
    const dz = f.actor.z - hz;
    if (dx * dx + dz * dz > lim * lim) continue;
    out.push({ x: f.actor.x, z: f.actor.z, yaw: f.actor.yaw || 0, spy: !!(f.def?.spy || /spy/.test(f.def?.id || '')), rider, id: f.id });
  }
  return out.length;
}
