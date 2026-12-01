// W-46: the 3/4 camera inside the barrows of the slice (TERV-2 1.2 "Takarás-kezelés", 2.3 "a halmok belsejében
// tető-kivágás, falcsonk, a TERV 4.8 alagút-módja megszűnik").
//
// Every barrow space is an interior camera volume (src/data/camera-volumes.js barrowInteriorVolumes: 11 m, −58°, the
// barrow's yaw). While the 3/4 camera drives and the hero stands in one of them, this module:
//   - cuts the barrow kit (chamber.js setCut — uniforms of the one barrow program): everything above the room height
//     (the ceilings, the great chamber's vault) goes, and on the camera's side of the hero every wall above the 1.2 m
//     stub; the stub and the ceiling cut follow the floor under the hero (stairs, the rising RV-3 crawl), eased;
//   - hides the world above the barrow (the terrain, the grass, the stones, the field dressing, the house, the outdoor
//     characters standing on the mound) and shows the barrow's EARTH CAP instead: a dark plane at the stub height with
//     the rooms cut out of it (the section through the mound), 20 m around the plan — the rooms read as dug into dark
//     earth, the 3/4 view (≈ 11 × 9 m of floor) never reaches its edge;
//   - fades the picture through black (0.12 s out, 0.22 s in) when the world switches at a mouth, so the swap of the
//     downs for the earth cap is never seen.
// No new program at run time: the caps (MeshBasicMaterial, one program) are in the scene before the warm-up (it draws
// every object), the barrow program only got uniforms. (three.js comes from ctx: capQuads runs in the node QA.) The shoulder camera (`?cam=shoulder`) and the outside: nothing.
//
//   const cut = createCutaway(ctx, { scene, rig, barrows, terrain, dressing, field, actors, hero, barrowFloorAt, hide });
//   cut.update(dtS)        render frame, after barrows.update (area.js onBeforeRender)
//   cut.state              { barrow, volume, fade, hidden, actorsHidden, stubY, ceilY } (QA)
//   cut.caps               Map(barrow id → the cap mesh) · cut.stats { switches, capTris }
//   cut.setFade(on)        the black fade at the switch (QA: off for exact frames)
//   cut.setEnabled(on)     QA / A-B: off = the barrows as before W-46 (the full kit, the downs above it)
//   cut.dispose()
import { BARROWS } from '../../world/barrowkit.js';
import { TOPDOWN } from '../../camera/config.js';

/** The earth cap: how far around the barrow plan it reaches (m), its colour (the cut earth, sRGB). */
export const CAP_MARGIN = 20;
export const CAP_COLOR = 0x241d16;
/** The hall's ellipse is cut out of the cap in strips of this height (m). */
const HALL_STRIP = 0.2;
/** The black fade at the switch: out, in (s). */
export const FADE_OUT_S = 0.12;
export const FADE_IN_S = 0.22;
/** Easing of the stub / ceiling cut heights after the floor under the hero (s). */
const EASE_S = 0.15;

/**
 * The cap of one barrow as quads in MAP metres: the region (plan ± margin) minus the spaces (rectangles; the oval hall in
 * horizontal strips). Pure (node QA): returns [[x0, y0, x1, y1], …].
 */
export function capQuads(b, margin = CAP_MARGIN) {
  const rects = [];
  let hall = null;
  let rx0 = Infinity, ry0 = Infinity, rx1 = -Infinity, ry1 = -Infinity;
  for (const s of b.spaces) {
    if (s.kind === 'hall') {
      hall = s.hall;
      rx0 = Math.min(rx0, hall.c[0] - hall.a); rx1 = Math.max(rx1, hall.c[0] + hall.a);
      ry0 = Math.min(ry0, hall.c[1] - hall.b); ry1 = Math.max(ry1, hall.c[1] + hall.b);
      continue;
    }
    rects.push(s);
    rx0 = Math.min(rx0, s.x0); rx1 = Math.max(rx1, s.x1);
    ry0 = Math.min(ry0, s.y0); ry1 = Math.max(ry1, s.y1);
  }
  rx0 -= margin; ry0 -= margin; rx1 += margin; ry1 += margin;
  const ys = new Set([ry0, ry1]);
  for (const s of rects) {
    ys.add(s.y0);
    ys.add(s.y1);
  }
  if (hall) for (let y = hall.c[1] - hall.b; y < hall.c[1] + hall.b; y += HALL_STRIP) ys.add(+y.toFixed(4));
  if (hall) ys.add(hall.c[1] + hall.b);
  const Y = [...ys].filter((y) => y >= ry0 && y <= ry1).sort((a, c) => a - c);
  const out = [];
  for (let j = 0; j + 1 < Y.length; j++) {
    const y0 = Y[j], y1 = Y[j + 1];
    if (y1 - y0 < 1e-6) continue;
    const ym = (y0 + y1) / 2;
    const holes = [];
    for (const s of rects) if (ym > s.y0 && ym < s.y1) holes.push([s.x0, s.x1]);
    if (hall) {
      const v = (ym - hall.c[1]) / hall.b;
      if (Math.abs(v) < 1) {
        const h = hall.a * Math.sqrt(1 - v * v);
        holes.push([hall.c[0] - h, hall.c[0] + h]);
      }
    }
    holes.sort((a, c) => a[0] - c[0]);
    let x = rx0;
    for (const [a, c] of holes) {
      if (a > x) out.push([x, y0, a, y1]);
      x = Math.max(x, c);
    }
    if (x < rx1) out.push([x, y0, rx1, y1]);
  }
  return out;
}

/** The plan box of a barrow (map), the cap region and the cut box. */
function planBox(b) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of b.spaces) {
    const q = s.kind === 'hall' ? [s.hall.c[0] - s.hall.a, s.hall.c[1] - s.hall.b, s.hall.c[0] + s.hall.a, s.hall.c[1] + s.hall.b] : [s.x0, s.y0, s.x1, s.y1];
    x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[2]); y1 = Math.max(y1, q[3]);
  }
  return [x0, y0, x1, y1];
}

export function createCutaway(ctx, o) {
  const { scene, rig, barrows, actors = null, hero = null, barrowFloorAt = () => null } = o;
  const THREE = ctx.THREE;
  const stub = TOPDOWN.wallcapHeight;
  // --- the caps (one mesh per barrow, hidden until its barrow is entered)
  const mat = new THREE.MeshBasicMaterial({ color: CAP_COLOR, fog: false });
  mat.name = 'w46-earth-cap';
  const group = new THREE.Group();
  group.name = 'w46-cutaway';
  const caps = new Map();
  const info = new Map(); // id → { cap, y, region [map], box [world x0, z0, x1, z1] }
  let capTris = 0;
  for (const b of BARROWS) {
    const quads = capQuads(b);
    const y = b.floor + stub;
    const pos = new Float32Array(quads.length * 18);
    let k = 0;
    for (const [x0, y0, x1, y1] of quads) {
      // world: X = x, Z = −y; counter-clockwise from above (normal +Y)
      const a = [x0, y, -y0], c = [x1, y, -y0], d = [x1, y, -y1], e = [x0, y, -y1];
      for (const p of [a, c, d, a, d, e]) {
        pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = `w46-cap-${b.id}`;
    m.visible = false;
    m.frustumCulled = true;
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.noStyle = true;
    group.add(m);
    caps.set(b.id, m);
    capTris += quads.length * 2;
    const pb = planBox(b);
    const region = [pb[0] - CAP_MARGIN, pb[1] - CAP_MARGIN, pb[2] + CAP_MARGIN, pb[3] + CAP_MARGIN];
    info.set(b.id, { cap: m, y, floor: b.floor, region, box: [pb[0] - 1, -(pb[3] + 1), pb[2] + 1, -(pb[1] - 1)] });
  }
  scene.add(group);

  // --- what goes while inside: the world above the barrows (the area passes its roots; named top-level objects too)
  // (the sky too: the void around the earth cap is the clear colour, never a sky band; never a light — the
  // hemisphere light 'sky-ground' stays: a light less is another program for every lit material)
  const OUTDOOR_NAMES = new Set(['terrain', 'grass', 'props-stones', 'w20h-field', 'bombadil-house', 'set-pieces', 'sky', 'mist-sheets', 'water', 'rain', 'w21e-waymarks', 'w21e-crows', 'w21e-particles']);
  const outdoor = new Set((o.hide || []).filter(Boolean));
  const scanOutdoor = () => {
    for (const ch of scene.children) if (OUTDOOR_NAMES.has(ch.name)) outdoor.add(ch);
  };
  scanOutdoor();
  /** Top-level things placed ON the downs above the barrow (a fire on the mound's top: `fire-fire-3`). */
  const hasLight = (o) => {
    let n = false;
    o.traverse((x) => {
      if (x.isLight) n = true;
    });
    return n;
  };
  const KEEP = new Set(['barrows', 'w46-cutaway', 'boss-encounter', 'w29-xray', 'w29-edge-arrows']);
  let hiddenNow = []; //  [object, its visible before]
  const hiddenActors = new Map(); // root → true

  // --- the black fade at a switch
  let fadeOn = o.fade !== false;
  let enabled = true;
  let fadeEl = null;
  const doc = globalThis.document;
  if (doc?.body) {
    fadeEl = doc.createElement('div');
    fadeEl.id = 'w46-cut-fade';
    fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:29;';
    doc.body.appendChild(fadeEl);
  }

  const state = { barrow: null, volume: null, fade: 0, phase: 'idle', hidden: 0, actorsHidden: 0, stubY: 0, ceilY: 0, want: null };
  const stats = { switches: 0, capTris, caps: caps.size, outdoor: outdoor.size, ms: 0 };
  let cur = null; //   the applied barrow id
  let want = null;
  let phaseT = 0;
  let stubY = 0, ceilY = 0, eased = false;

  function apply(id) {
    if (cur === id) return;
    if (cur) info.get(cur).cap.visible = false;
    for (const [obj, vis] of hiddenNow) obj.visible = vis;
    hiddenNow = [];
    for (const r of hiddenActors.keys()) r.visible = true;
    hiddenActors.clear();
    cur = id;
    eased = false;
    if (id) {
      const I = info.get(id);
      I.cap.visible = true;
      scanOutdoor();
      for (const obj of outdoor) {
        hiddenNow.push([obj, obj.visible]);
        obj.visible = false;
      }
      const [rx0, ry0, rx1, ry1] = I.region;
      for (const ch of scene.children) {
        if (outdoor.has(ch) || KEEP.has(ch.name) || ch.isLight || hasLight(ch) || !ch.visible || ch.name.startsWith('actor')) continue; // (characters: below)
        const p = ch.position;
        if (p.x > rx0 && p.x < rx1 && -p.z > ry0 && -p.z < ry1 && p.y > I.y + 2.5) {
          hiddenNow.push([ch, true]);
          ch.visible = false;
        }
      }
    } else barrows.setCut(null);
    state.barrow = id;
    state.hidden = hiddenNow.length;
    stats.switches++;
  }

  function setFadeOpacity(v) {
    state.fade = v;
    if (fadeEl) fadeEl.style.opacity = v > 0.001 ? v.toFixed(3) : '0';
  }

  const api = {
    group,
    caps,
    state,
    stats,
    outdoor,
    setFade(on) {
      fadeOn = !!on;
    },
    setEnabled(on) {
      enabled = !!on;
      if (!enabled) {
        apply(null);
        state.phase = 'idle';
        setFadeOpacity(0);
      }
    },
    get enabled() {
      return enabled;
    },
    /** Render frame, after the camera moved and barrows.update ran. */
    update(dtS = 1 / 60) {
      const t0 = performance.now();
      if (!enabled) return;
      const vol = rig && rig.driver === '34' ? rig.topdown?.volume : null;
      want = vol && vol.kind === 'interior' && vol.barrow && info.has(vol.barrow) ? vol.barrow : null;
      state.want = want;
      state.volume = vol ? vol.id : null;
      // the switch, through black
      if (want !== cur) {
        if (!fadeOn) {
          apply(want);
          state.phase = 'idle';
          setFadeOpacity(0);
        } else if (state.phase !== 'out') {
          state.phase = 'out';
          phaseT = state.fade * FADE_OUT_S; // (a switch back during the fade-in starts from where the black is)
        }
      }
      if (state.phase === 'out') {
        phaseT += dtS;
        setFadeOpacity(Math.min(1, phaseT / FADE_OUT_S));
        if (phaseT >= FADE_OUT_S) {
          apply(want);
          state.phase = 'in';
          phaseT = 0;
        }
      } else if (state.phase === 'in') {
        phaseT += dtS;
        setFadeOpacity(Math.max(0, 1 - phaseT / FADE_IN_S));
        if (phaseT >= FADE_IN_S) {
          state.phase = 'idle';
          setFadeOpacity(0);
        }
      }
      // inside: the cut follows the floor under the hero
      if (cur) {
        const I = info.get(cur);
        const s = rig.subject;
        const hx = s ? s.x : 0, hz = s ? s.z : 0;
        const fl = barrowFloorAt(hx, -hz);
        const floor = Number.isFinite(fl) ? fl : vol && Number.isFinite(vol.floor) ? vol.floor : I.floor;
        const room = vol && vol.barrow === cur && Number.isFinite(vol.ceiling) ? vol.ceiling : 2.8;
        const ts = floor + stub;
        const tc = floor + room - 0.15;
        if (!eased) {
          stubY = ts;
          ceilY = tc;
          eased = true;
        } else {
          const k = 1 - Math.exp(-dtS / EASE_S);
          stubY += (ts - stubY) * k;
          ceilY += (tc - ceilY) * k;
        }
        barrows.setCut({ box: I.box, stubY, ceilY: Math.max(ceilY, stubY - 0.45), hx, hz });
        state.stubY = stubY;
        state.ceilY = ceilY;
        // the characters on the mound above (the earth cap stands for the mound): hidden while inside
        if (actors?.all) {
          const [rx0, ry0, rx1, ry1] = I.region;
          for (const a of actors.all) {
            const r = a.root;
            if (!r || a === hero) continue;
            const x = r.position.x, y = -r.position.z;
            let above = false;
            if (x > rx0 && x < rx1 && y > ry0 && y < ry1 && r.position.y > I.y + 0.4) {
              const bf = barrowFloorAt(x, y);
              above = !Number.isFinite(bf) || r.position.y > bf + 2.6;
            }
            if (above && !hiddenActors.has(r)) {
              if (r.visible) {
                hiddenActors.set(r, true);
                r.visible = false;
              }
            } else if (!above && hiddenActors.has(r)) {
              hiddenActors.delete(r);
              r.visible = true;
            }
          }
          for (const r of [...hiddenActors.keys()]) if (!r.parent) hiddenActors.delete(r);
        }
        state.actorsHidden = hiddenActors.size;
      }
      stats.ms = performance.now() - t0;
    },
    dispose() {
      apply(null);
      setFadeOpacity(0);
      fadeEl?.remove();
      group.removeFromParent();
      for (const m of caps.values()) m.geometry.dispose();
      mat.dispose();
    },
  };
  return api;
}
