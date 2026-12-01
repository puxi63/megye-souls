// World-space UI (TERV 4.6, 4.8 "célzó-jel, ellenség-HP, sebzésszám, kritikus-jel … világ-térbeli UI WebGL-ben,
// kockánként a cél képernyő-pozíciójához igazítva", JK-15): an instanced sprite pool, ONE draw call, drawn into the HDR
// target after the scene and before the composite (W-09 pipeline.addOverlay). W-08a made the pool and the lock-on
// reticle; W-21 adds the enemy HP bar, the damage numbers (an SDF digit atlas built once on a canvas — no asset, no
// request), the critical mark (a diamond with the light-attack glyph of the current device, 6 f after a stance break /
// parry, TERV 4.6 JK-19b — the stance itself has NO bar outside the debug view) and the "nem hárítható" warning flash
// (HÉ 9.1 option) — all on the same pool and program.
//
//   const ui = createWorldUI({ capacity: 160 });
//   ui.install(ctx)                 // once the pipeline exists: moves the pool into its overlay (else stays in the scene)
//   each render frame:  ui.begin(aspect); ui.reticle(x, y, z, t); … ui.end();
//   const marks = createWorldMarkers({ ctx, ui, actors });   // damage numbers etc. from the bus; marks.draw() per frame
// Nothing allocates per frame (fixed attribute arrays, a fixed pool of number entries).
import * as THREE from 'three';
import { keyLabel, padLabel } from '../input/glyphs.js';
import { WORLDUI_FRAG, WORLDUI_VERT } from './shaders/worldui.glsl.js';

/** Look of the markers: sizes as fractions of the screen height, colours linear (HDR). */
export const WORLDUI = Object.freeze({
  reticleSize: 0.028,
  reticleColor: Object.freeze([1.6, 1.45, 1.1]),
  barSize: Object.freeze([0.07, 0.008]),
  diamondSize: 0.022,
  hpBarSize: Object.freeze([0.104, 0.017]), // W-21b: the quad holds the frame and the end caps (bar ≈ 0.09 × 0.0072)
  hpBarColor: Object.freeze([0.95, 0.2, 0.13]),
  digitSize: 0.034, //            the height of a damage number's glyph
  digitAdvance: 0.5, //         glyph advance in quad widths
  numberColor: Object.freeze([2.6, 2.35, 1.9]),
  critNumberColor: Object.freeze([3.4, 2.1, 0.6]),
  critNumberScale: 1.45, //    a critical number is bigger and warmer
  pop: 0.28, //                a growing number swells by this much for a few frames on every new hit
  fadeNear: 14, //             metres: damage numbers / HP bars fade out from here …
  fadeFar: 30, //              … to here (and shrink a little)
  critSize: 0.05, //            the critical diamond
  critColor: Object.freeze([2.4, 2.05, 1.25]),
  warnSize: 0.02,
  warnColor: Object.freeze([2.2, 2.6, 3.4]),
});

export const KIND = Object.freeze({ reticle: 0, bar: 1, diamond: 2, hpbar: 3, glyph: 4, warn: 5 });

/** The SDF atlas: 16 square cells in one row — 0…9, '+', the critical label (rebuilt on a device change). */
export const ATLAS = Object.freeze({ cell: 64, cells: 16, spread: 8, plus: 10, crit: 11 });

// ---------------------------------------------------------------------------------------------- SDF atlas
const INF = 1e20;
/** Felzenszwalb–Huttenlocher 1D squared distance transform of f (length n) into d (scratch v, z). */
function edt1(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}
/** 2D squared distance to the nearest `true` pixel of mask (w × h). */
function edt2(mask, w, h) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = mask[i] ? 0 : INF;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}

/** Draws the labels on a canvas and returns the SDF bytes (row 0 = the bottom, v up). null without a DOM canvas. */
export function buildAtlasBytes(labels, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  const C = ATLAS.cell;
  const W = C * ATLAS.cells;
  const cv = doc.createElement('canvas');
  cv.width = W;
  cv.height = C;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, C);
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < labels.length && i < ATLAS.cells; i++) {
    const l = labels[i];
    const cx = i * C + C / 2;
    if (!l) continue;
    if (l === '@mouse') {
      // the left mouse button: a rounded body, the left half filled
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect?.(cx - 13, 10, 26, 44, 13);
      g.stroke();
      g.beginPath();
      g.moveTo(cx, 10);
      g.lineTo(cx, 30);
      g.moveTo(cx - 13, 30);
      g.lineTo(cx + 13, 30);
      g.stroke();
      g.beginPath();
      g.moveTo(cx - 1, 12);
      g.lineTo(cx - 1, 29);
      g.lineTo(cx - 12, 29);
      g.quadraticCurveTo(cx - 12, 12, cx - 1, 12);
      g.fill();
      continue;
    }
    const size = l.length >= 3 ? 0.36 : l.length === 2 ? 0.46 : 0.7;
    // lining figures (EB Garamond's default digits are old-style): Palatino / Book Antiqua first, Georgia as the fallback
    g.font = `600 ${Math.round(C * size)}px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif`;
    g.fillText(l, cx, C * 0.54);
  }
  const px = g.getImageData(0, 0, W, C).data;
  const inside = new Uint8Array(W * C);
  const outside = new Uint8Array(W * C);
  for (let i = 0; i < W * C; i++) {
    const on = px[i * 4] > 127;
    inside[i] = on ? 1 : 0;
    outside[i] = on ? 0 : 1;
  }
  const dOut = edt2(inside, W, C); // distance of an outside pixel to the glyph
  const dIn = edt2(outside, W, C); // distance of an inside pixel to the background
  const out = new Uint8Array(W * C);
  const S = ATLAS.spread;
  for (let y = 0; y < C; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const sd = Math.sqrt(dIn[i]) - Math.sqrt(dOut[i]); // > 0 inside
      const v = Math.max(0, Math.min(1, 0.5 + sd / (2 * S)));
      out[(C - 1 - y) * W + x] = Math.round(v * 255);
    }
  }
  return out;
}

/** The labels of the atlas: digits, '+', and the critical label of a device ('@mouse' or a short text). */
export function atlasLabels(critLabel = '@mouse') {
  const l = new Array(ATLAS.cells).fill('');
  for (let i = 0; i < 10; i++) l[i] = String(i);
  l[ATLAS.plus] = '+';
  l[ATLAS.crit] = critLabel;
  return l;
}

/** The critical mark's label for an input family: the light attack's first binding (TERV 4.6 "kritikus-gombjel"). */
export function critLabelOf(input, family = 'kbm') {
  const t = input?.tables;
  if (family === 'xbox' || family === 'ps') {
    const c = t?.pad?.light?.[0];
    return Number.isInteger(c) ? padLabel(c, family) : family === 'ps' ? 'R1' : 'RB';
  }
  const c = t?.kbm?.light?.[0] ?? 'Mouse0';
  if (c === 'Mouse0') return '@mouse';
  const l = keyLabel(c);
  return l.length <= 3 ? l : l.slice(0, 3);
}

// ---------------------------------------------------------------------------------------------- the pool
export function createWorldUI({ capacity = 160, doc = globalThis.document } = {}) {
  capacity = Math.max(capacity, 160);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const size = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  const color = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const ATTRS = [pos, size, color, params];
  for (const a of ATTRS) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iSize', size);
  geo.setAttribute('iColor', color);
  geo.setAttribute('iParams', params);
  geo.instanceCount = 0;

  // the SDF atlas (a 1 × 1 stand-in without a canvas: node tests)
  let critLabel = '@mouse';
  const bytes = buildAtlasBytes(atlasLabels(critLabel), doc);
  const atlas = bytes
    ? new THREE.DataTexture(bytes, ATLAS.cell * ATLAS.cells, ATLAS.cell, THREE.RedFormat, THREE.UnsignedByteType)
    : new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  atlas.minFilter = THREE.LinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = false;
  atlas.unpackAlignment = 1;
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.needsUpdate = true;

  const material = new THREE.ShaderMaterial({
    name: 'worldui',
    uniforms: { uAspect: { value: 16 / 9 }, uAtlas: { value: atlas }, uCells: { value: ATLAS.cells } },
    vertexShader: WORLDUI_VERT,
    fragmentShader: WORLDUI_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  // OES_standard_derivatives is core in WebGL2 (fwidth)
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'worldui';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10000;
  const scene = new THREE.Scene();
  scene.name = 'worldui-overlay';
  let n = 0;
  let installed = false;
  const stats = { count: 0, frames: 0, atlasBuilds: bytes ? 1 : 0, dropped: 0 };

  function put(kind, x, y, z, w, h, r, g, b, value, alpha, phase) {
    if (n >= capacity) {
      stats.dropped++;
      return -1;
    }
    const i = n++;
    pos.array[i * 3] = x;
    pos.array[i * 3 + 1] = y;
    pos.array[i * 3 + 2] = z;
    size.array[i * 2] = w;
    size.array[i * 2 + 1] = h;
    color.array[i * 3] = r;
    color.array[i * 3 + 1] = g;
    color.array[i * 3 + 2] = b;
    params.array[i * 4] = kind;
    params.array[i * 4 + 1] = value;
    params.array[i * 4 + 2] = alpha;
    params.array[i * 4 + 3] = phase;
    return i;
  }

  const ui = {
    mesh,
    scene,
    material,
    atlas,
    capacity,
    stats,
    get count() {
      return n;
    },
    get installed() {
      return installed;
    },
    get critLabel() {
      return critLabel;
    },
    /**
     * Into the pipeline's overlay (drawn after the scene, before the composite). Without a pipeline overlay (W-01's
     * BasicPipeline) the mesh stays in the main scene — it still draws last (renderOrder) with no depth test.
     */
    install(ctx) {
      const p = ctx.core?.pipeline;
      if (installed) return true;
      if (p && typeof p.addOverlay === 'function') {
        mesh.removeFromParent();
        scene.add(mesh);
        p.addOverlay(scene, null);
        installed = true;
        return true;
      }
      if (!mesh.parent && ctx.scene) ctx.scene.add(mesh);
      return false;
    },
    /** Rebuilds the atlas with another critical label (a device change): a texture upload, no new program. */
    setCritLabel(label) {
      if (!label || label === critLabel || !bytes) return false;
      const b = buildAtlasBytes(atlasLabels(label), doc);
      if (!b) return false;
      critLabel = label;
      atlas.image.data.set(b);
      atlas.needsUpdate = true;
      stats.atlasBuilds++;
      return true;
    },
    begin(aspect) {
      n = 0;
      material.uniforms.uAspect.value = aspect;
    },
    /** The lock-on reticle at a world point (t: seconds, the ring breathes). */
    reticle(x, y, z, t = 0, alpha = 1) {
      const s = WORLDUI.reticleSize;
      const c = WORLDUI.reticleColor;
      return put(KIND.reticle, x, y, z, s, s, c[0], c[1], c[2], 0, alpha, t % 1);
    },
    /** A bar (value 0..1) centred at a world point. */
    bar(x, y, z, value, r = 0.9, g = 0.75, b = 0.3, alpha = 1, w = WORLDUI.barSize[0], h = WORLDUI.barSize[1]) {
      return put(KIND.bar, x, y, z, w, h, r, g, b, Math.max(0, Math.min(1, value)), alpha, 0);
    },
    diamond(x, y, z, r = 1.8, g = 1.6, b = 1.2, alpha = 1, s = WORLDUI.diamondSize) {
      return put(KIND.diamond, x, y, z, s, s, r, g, b, 0, alpha, 0);
    },
    /** The enemy HP bar: value and the lagging "lost" part (ghost ≥ value), 0..1. */
    hpbar(x, y, z, value, ghost = value, alpha = 1) {
      const c = WORLDUI.hpBarColor;
      const S = WORLDUI.hpBarSize;
      return put(KIND.hpbar, x, y, z, S[0], S[1], c[0], c[1], c[2], Math.max(0, Math.min(1, value)), alpha, Math.max(0, Math.min(1, Math.max(ghost, value))));
    },
    /** One atlas glyph (cell) at a world point, shifted `dx` quad widths sideways. */
    glyph(x, y, z, cell, s = WORLDUI.digitSize, r = 2, g = 2, b = 2, alpha = 1, dx = 0) {
      return put(KIND.glyph, x, y, z, s, s, r, g, b, cell, alpha, dx);
    },
    /** A whole number, centred on the world point; `plus` puts a '+' before it. Returns the glyph count. */
    number(x, y, z, value, s = WORLDUI.digitSize, c = WORLDUI.numberColor, alpha = 1, plusSign = false) {
      let v = Math.max(0, Math.round(value));
      let digits = 1;
      for (let t = v; t >= 10; t = Math.floor(t / 10)) digits++;
      const total = digits + (plusSign ? 1 : 0);
      const adv = WORLDUI.digitAdvance;
      let dx = ((total - 1) * adv) / 2;
      // right to left: the last digit first
      for (let i = 0; i < digits; i++) {
        ui.glyph(x, y, z, v % 10, s, c[0], c[1], c[2], alpha, dx);
        v = Math.floor(v / 10);
        dx -= adv;
      }
      if (plusSign) ui.glyph(x, y, z, ATLAS.plus, s, c[0], c[1], c[2], alpha, dx);
      return total;
    },
    /** The critical mark: the diamond frame with the light-attack glyph inside. */
    crit(x, y, z, alpha = 1) {
      const c = WORLDUI.critColor;
      const s = WORLDUI.critSize;
      ui.diamond(x, y, z, c[0], c[1], c[2], alpha, s);
      return ui.glyph(x, y, z, ATLAS.crit, s * 0.72, c[0], c[1], c[2], alpha, 0);
    },
    /** The "nem hárítható" warning chevron. */
    warn(x, y, z, alpha = 1) {
      const c = WORLDUI.warnColor;
      const s = WORLDUI.warnSize;
      return put(KIND.warn, x, y, z, s, s, c[0], c[1], c[2], 0, alpha, 0);
    },
    /** The world point of instance i (QA: the reticle follows the target every frame). */
    pointOf(i, out) {
      out.x = pos.array[i * 3];
      out.y = pos.array[i * 3 + 1];
      out.z = pos.array[i * 3 + 2];
      return out;
    },
    kindOf(i) {
      return params.array[i * 4];
    },
    valueOf(i) {
      return params.array[i * 4 + 1];
    },
    end() {
      geo.instanceCount = n;
      if (n > 0) {
        for (let k = 0; k < ATTRS.length; k++) {
          // the whole (small) arrays: an update range would allocate its range object every frame
          ATTRS[k].needsUpdate = true;
        }
      }
      stats.count = n;
      stats.frames++;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      quad.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
  return ui;
}

// ---------------------------------------------------------------------------------------------- the markers
/** Timing of the markers (simulation frames; TERV 4.6: the critical mark 6 f after the break). */
export const MARKS = Object.freeze({
  critDelay: 6,
  numberLife: 84, //       frames a number stays after its last hit (the last `numberFade` of them it floats up, fading)
  numberMerge: 60, //      hits on the same target within this many frames (~1 s) add up (one growing number, ER)
  numberFade: 26, //
  numberRise: 0.34, //     metres it floats up while fading
  popFrames: 8, //         the swell of a growing number
  barShow: 300, //         frames an enemy's HP bar stays after it was hit (5 s); always while locked on
  ghostHold: 36, //        frames the "lost" part waits before it drains (0.6 s, like the HUD's bars)
  ghostDrain: 0.022, //    per frame
  numbers: 12, //          pool size
});

/**
 * The target-bound markers (TERV 4.6, 4.8): the enemy HP bar (locked target, or 5 s after a hit; not on a boss — the
 * boss bar is the HUD's), damage numbers (bus `combat:hit` from a player on an enemy; setting core.damageNumbers, D-39),
 * the critical mark over a stance-broken / parried enemy (6 f delay) and the optional "nem hárítható" chevron (setting
 * ui.unparryFlash). All drawn into `ui` after the reticle; call draw() between ui.begin() and ui.end().
 */
export function createWorldMarkers({ ctx, ui, actors }) {
  const nums = [];
  for (let i = 0; i < MARKS.numbers; i++) nums.push({ on: false, victim: null, value: 0, crit: false, born: 0, last: 0, hits: 0 });
  const bars = new Map(); // fighter → { until, ghost, lastHit }
  const stats = { hits: 0, numbers: 0, crits: 0, warns: 0, bars: 0 };
  const frameNow = () => ctx.loop?.frame ?? 0;
  const numbersOn = () => ctx.settings?.core?.damageNumbers !== false;
  const warnOn = () => ctx.settings?.get?.('ui')?.unparryFlash === true;

  /** The band's value at frame f (sim frames: holds `ghostHold`, then drains; never below hp). */
  const ghostAt = (b, f, hp) => Math.max(hp, b.ghost - MARKS.ghostDrain * Math.max(0, f - b.lastHit - MARKS.ghostHold));
  const onHit = (e) => {
    const v = e.victim;
    const a = e.attacker;
    if (!v || !a || v.team === 'player' || a.team !== 'player') return;
    const f = frameNow();
    stats.hits++;
    let b = bars.get(v);
    if (!b) bars.set(v, (b = { until: 0, ghost: 1, lastHit: 0 }));
    // the band starts from what was shown before this hit: the HP before it, or the still-draining band
    const before = v.hpMax > 0 ? (v.hp + (e.damage || 0)) / v.hpMax : 1;
    b.ghost = b.until < f ? before : Math.max(before, ghostAt(b, f, before));
    b.until = f + MARKS.barShow;
    b.lastHit = f;
    if (!(e.damage > 0) || !numbersOn()) return;
    const crit = !!e.crit;
    let slot = null;
    if (!crit) for (const s of nums) if (s.on && s.victim === v && !s.crit && f - s.last <= MARKS.numberMerge) slot = s;
    if (slot) {
      slot.value += e.damage;
      slot.last = f;
      slot.hits++;
      return;
    }
    // a free slot, else the oldest
    let oldest = nums[0];
    for (const s of nums) {
      if (!s.on) {
        slot = s;
        break;
      }
      if (s.last < oldest.last) oldest = s;
    }
    slot ||= oldest;
    slot.on = true;
    slot.victim = v;
    slot.value = e.damage;
    slot.crit = crit;
    slot.born = f;
    slot.last = f;
    slot.hits = 1;
    stats.numbers++;
  };
  const off = ctx.bus.on('combat:hit', onHit);
  // the critical label follows the device of player 0
  const syncLabel = () => ui.setCritLabel(critLabelOf(ctx.input, ctx.input?.intent?.(0)?.family || 'kbm'));
  const offDev = ctx.bus.on('input:device', syncLabel);
  const offSet = ctx.settings?.onChange ? ctx.settings.onChange((s) => s === 'input' && syncLabel()) : () => {};
  let synced = false;

  const cam = () => ctx.camera?.position || null;
  /** Distance fade (W-21b): 1 near, 0 beyond fadeFar. */
  function farFade(x, y, z) {
    const c = cam();
    if (!c) return 1;
    const d = Math.hypot(x - c.x, y - c.y, z - c.z);
    return Math.max(0, Math.min(1, (WORLDUI.fadeFar - d) / (WORLDUI.fadeFar - WORLDUI.fadeNear)));
  }

  /** The rendered handle of a fighter (interpolated root) — the enemies list is small. */
  function handleOf(f) {
    const list = actors?.enemies || [];
    for (let i = 0; i < list.length; i++) if (list[i].fighter === f) return list[i];
    return null;
  }

  return {
    stats,
    numbers: nums,
    bars,
    /** The band of a fighter's bar now (QA). */
    ghostOf(fi) {
      const b = bars.get(fi);
      return b && fi.hpMax > 0 ? ghostAt(b, frameNow(), Math.max(0, fi.hp / fi.hpMax)) : null;
    },
    /** Draws every marker of this frame (after the reticle). lockTarget: the locked fighter (or null). */
    draw(lockTarget = null) {
      if (!synced && ctx.input) {
        synced = true;
        syncLabel();
      }
      const f = frameNow();
      const list = actors?.enemies || [];
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const fi = e.fighter;
        if (!fi) continue;
        const r = e.root.position;
        const top = r.y + (e.actor?.height ?? 1.8);
        const b = bars.get(fi);
        if (!fi.alive) {
          if (b) bars.delete(fi);
          continue;
        }
        const isBoss = !!e.def?.boss;
        // the HP bar: the locked target, or a recently hit enemy (not the boss: its bar is the HUD's)
        if (!isBoss && fi.hpMax > 0 && (fi === lockTarget || (b && b.until >= f))) {
          const hp = Math.max(0, fi.hp / fi.hpMax);
          const ghost = b ? ghostAt(b, f, hp) : hp;
          const fade = farFade(r.x, top, r.z);
          if (fade > 0.02) {
            ui.hpbar(r.x, top + 0.24, r.z, hp, ghost, fade);
            stats.bars++;
          }
        }
        // the critical mark (6 f after a stance break / a parry)
        const k = fi.act?.kind;
        if ((k === 'broken' || k === 'parried') && fi.act.t >= MARKS.critDelay) {
          ui.crit(r.x, top + 0.5, r.z);
          stats.crits++;
        }
        // "nem hárítható" (HÉ 9.1 option): from the move's glow signal to the end of its active frames, flashing
        if (k === 'attack' && warnOn()) {
          const row = fi.act.row;
          if (row && row.parry === false && typeof row.signal === 'number' && fi.act.t >= row.signal && fi.act.t < fi.act.activeEnd) {
            ui.warn(r.x, top + 0.42, r.z, ((f >> 2) & 1) ? 1 : 0.25);
            stats.warns++;
          }
        }
      }
      // damage numbers: over the victim, rising, fading at the end
      for (let i = 0; i < nums.length; i++) {
        const s = nums[i];
        if (!s.on) continue;
        const age = f - s.born;
        const left = MARKS.numberLife - (f - s.last);
        if (left <= 0 || !numbersOn()) {
          s.on = false;
          s.victim = null;
          continue;
        }
        const h = handleOf(s.victim);
        if (!h) {
          s.on = false;
          s.victim = null;
          continue;
        }
        const r = h.root.position;
        const top = r.y + (h.actor?.height ?? 1.8);
        // ER: the number holds still while hits keep landing (swelling on each), then floats up and fades
        const fadeT = Math.max(0, 1 - left / MARKS.numberFade); // 0 … 1 over the last numberFade frames
        const rise = MARKS.numberRise * fadeT * fadeT + 0.06 * Math.min(1, age / 6);
        const since = f - s.last;
        const pop = since < MARKS.popFrames ? 1 + WORLDUI.pop * (1 - since / MARKS.popFrames) : 1;
        const fade = farFade(r.x, top, r.z);
        const alpha = Math.min(1, left / MARKS.numberFade) * fade;
        if (alpha <= 0.02) continue;
        const sz = (s.crit ? WORLDUI.digitSize * WORLDUI.critNumberScale : WORLDUI.digitSize) * pop * (0.8 + 0.2 * fade);
        ui.number(r.x, top + 0.62 + rise, r.z, s.value, sz, s.crit ? WORLDUI.critNumberColor : WORLDUI.numberColor, alpha);
      }
    },
    dispose() {
      off();
      offDev();
      offSet();
    },
  };
}
