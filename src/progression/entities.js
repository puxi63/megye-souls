// The world objects of W-19 (three.js): the resting fire (a data-driven entity, TERV 3.6 — W-20a places the real
// ones; the sandbox spawns them with `&fire=N`) and the glowing pile of the death (TERV 5.5, D-14: a low heap of pale
// motes under a 1.2 m column of cold-blue light).
//
// No new shader program mid-play (TERV 8.4 `firstuse`): every object is created when the scene is built, BEFORE the
// warm-up, and only shown / hidden / moved later (core.warm's preupload draws hidden objects too, so their programs are
// compiled behind the loading screen). No three.js light: a fire's light goes through the area's local lights
// (ctx.atmos.fires, W-12) when there is one; in the sandbox the flame is emissive only.
import * as THREE from 'three';
import { DEATH, FIRES } from '../data/progression.js';

const FLAME = new THREE.Color(0xff9a3c).multiplyScalar(4);
const COLD = new THREE.Color(DEATH.columnColor);

/** Shared materials (one program each, compiled in the warm-up). */
function materials() {
  return {
    stone: new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }),
    ash: new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 1 }),
    flame: new THREE.MeshBasicMaterial({ color: FLAME, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
    column: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    mote: new THREE.MeshBasicMaterial({ color: COLD.clone().multiplyScalar(3.0), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
}

/** A fire at (x, z) on ground y: a stone ring, logs, ash and the flame (hidden while unlit). */
export function createFireEntity(ctx, mats, def, { x, y = 0, z }) {
  const g = new THREE.Group();
  g.name = `fire-${def.id}`;
  g.position.set(x, y, z);
  const ringGeo = new THREE.DodecahedronGeometry(0.16, 0);
  const n = def.kind === 'hearth' ? 12 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = new THREE.Mesh(ringGeo, mats.stone);
    s.position.set(Math.cos(a) * 0.62, 0.07, Math.sin(a) * 0.62);
    s.rotation.set(i * 1.3, i * 0.7, 0);
    s.scale.setScalar(0.8 + ((i * 37) % 10) / 25);
    s.receiveShadow = true;
    g.add(s);
  }
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), mats.ash);
  ash.rotation.x = -Math.PI / 2;
  ash.position.y = 0.01;
  g.add(ash);
  const logGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.8, 7);
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(logGeo, mats.wood);
    l.rotation.set(Math.PI / 2 - 0.35, (i / 3) * Math.PI * 2, 0, 'YXZ');
    l.position.y = 0.16;
    g.add(l);
  }
  const flame = new THREE.Group();
  flame.name = 'flame';
  const coneGeo = new THREE.ConeGeometry(0.22, 0.75, 8, 1, true);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(coneGeo, mats.flame);
    c.position.set(Math.cos(i * 2.1) * 0.08, 0.42, Math.sin(i * 2.1) * 0.08);
    c.scale.setScalar(1 - i * 0.2);
    flame.add(c);
  }
  g.add(flame);
  ctx.scene.add(g);
  let light = null;
  const ent = {
    def,
    id: def.id,
    x,
    y,
    z,
    group: g,
    lit: false,
    setLit(on) {
      ent.lit = !!on;
      flame.visible = ent.lit;
      if (light) light.setLit?.(ent.lit);
    },
    /** Every render frame: a cheap flame sway (transform only). */
    render(t) {
      if (!ent.lit) return;
      const k = 1 + Math.sin(t * 7.3 + x) * 0.07 + Math.sin(t * 11.1) * 0.04;
      flame.scale.set(1, k, 1);
      flame.rotation.y = t * 0.6;
    },
  };
  // the area's local lights (W-12) when present: a real fire light; the sandbox has none
  const fires = ctx.atmos?.fires;
  if (fires?.add) {
    try {
      light = fires.add({ position: [x, y, z], kind: def.kind === 'hearth' ? 'hearth' : 'campfire' });
    } catch (e) {
      console.warn('progression: no fire light', e);
    }
  }
  ent.setLit(false);
  return ent;
}

/** The death pile (TERV 5.5): pale motes on the ground under a 1.2 m cold-blue column. Hidden until placed. */
export function createPileEntity(ctx, mats) {
  const g = new THREE.Group();
  g.name = 'death-pile';
  // the column: an open cylinder, bright at the foot, fading to nothing at 1.2 m (vertex colours carry the fade)
  const geo = new THREE.CylinderGeometry(0.1, 0.17, DEATH.column, 16, 6, true); // W-21: wider, brighter (readable in daylight)
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const h = Math.min(1, Math.max(0, pos.getY(i) / DEATH.column + 0.5)); // 0 foot … 1 top (clamped: pow of a negative = NaN)
    const a = 0.85 * Math.pow(1 - h, 1.25);
    col[i * 4] = COLD.r * 3.2;
    col[i * 4 + 1] = COLD.g * 3.2;
    col[i * 4 + 2] = COLD.b * 3.2;
    col[i * 4 + 3] = a;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const column = new THREE.Mesh(geo, mats.column);
  column.position.y = DEATH.column / 2;
  column.name = 'pile-column';
  column.renderOrder = 5;
  g.add(column);
  const moteGeo = new THREE.OctahedronGeometry(0.035, 0);
  const motes = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(moteGeo, mats.mote);
    const a = i * 2.39996;
    const r = 0.05 + 0.2 * Math.sqrt(i / 14);
    m.position.set(Math.cos(a) * r, 0.03 + (i % 3) * 0.02, Math.sin(a) * r);
    m.userData.base = m.position.y;
    motes.push(m);
    g.add(m);
  }
  g.visible = false;
  ctx.scene.add(g);
  const pile = {
    group: g,
    column,
    get visible() {
      return g.visible;
    },
    /** Shows the pile at three.js (X, Y, Z), or hides it (null). */
    place(p) {
      if (!p) {
        g.visible = false;
        return;
      }
      g.position.set(p.X, p.Y, p.Z);
      g.visible = true;
    },
    render(t) {
      if (!g.visible) return;
      mats.column.opacity = 0.85 + 0.15 * Math.sin(t * 2.2);
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.position.y = m.userData.base + 0.04 * (0.5 + 0.5 * Math.sin(t * 1.7 + i));
      }
    },
  };
  return pile;
}

/** The entity set of a page: the shared materials, the fires of `defs`, one pile. */
export function createEntities(ctx, fireSpots) {
  const mats = materials();
  const fires = new Map();
  for (const s of fireSpots) {
    const def = FIRES[s.id];
    if (!def) throw new Error(`progression: unknown fire ${s.id}`);
    fires.set(s.id, createFireEntity(ctx, mats, def, s));
  }
  const pile = createPileEntity(ctx, mats);
  return {
    mats,
    fires,
    pile,
    render(t) {
      for (const f of fires.values()) f.render(t);
      pile.render(t);
    },
  };
}
