// W-40e: small helpers the M09–M11 modules share (stock.js, marish.js, farm.js) — a kit piece as its own mesh, simple
// vertex-coloured box meshes on the kit's static material (no new shader program), oriented box colliders, the
// interaction list with its prompt (the W-40d pattern), the hero's position in map metres.
import * as THREE from 'three';
import { CAT } from '../../phys/math.js';
import { boxTris } from '../../phys/soup.js';

/** A kit piece's LOD0 as one mesh on the kit-static material (no new program). */
export function pieceMesh(kit, scene, id, name, { shadow = false } = {}) {
  if (!kit) return null;
  for (const k of kit.kits.values()) {
    const p = k.pieces.get(id);
    if (!p) continue;
    const L = p.lods[0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, kit.materials.static);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  return null;
}

/**
 * A frame on the map: origin (map x, y, world height y), the local axes u (across, map unit vector) and v (along, map
 * unit vector). local (a, h, b) → world { X, Y, Z } (a along u, b along v, h up).
 */
export function frameOf(o, u, v) {
  // (map → world flips Z: the (a, h, b) → (X, Y, Z) map keeps the winding only when det(u, v) < 0 — else every
  // triangle is written in the reverse order, so the faces stay outward)
  const flip = u[0] * v[1] - u[1] * v[0] > 0;
  return {
    o, u, v, flip,
    world(a, h, b) {
      const x = o[0] + u[0] * a + v[0] * b;
      const y = o[1] + u[1] * a + v[1] * b;
      return [x, o[2] + h, -y];
    },
    /** map point → local (a, b). */
    local(x, y) {
      const dx = x - o[0];
      const dy = y - o[1];
      return [dx * u[0] + dy * u[1], dx * v[0] + dy * v[1]];
    },
  };
}

/** Appends an oriented box (local centre (a, h, b), half sizes (ha, hh, hb)) of one colour to arrays, world space. */
export function pushBox(F, out, [a, h, b], [ha, hh, hb], color, { tilt = 0 } = {}) {
  const g = new THREE.BoxGeometry(ha * 2, hh * 2, hb * 2).toNonIndexed();
  const p = g.attributes.position;
  const c = new THREE.Color(color).convertSRGBToLinear();
  for (let j = 0; j < p.count; j++) {
    const i = F.flip ? j - (j % 3) + [0, 2, 1][j % 3] : j;
    const la = p.getX(i);
    let lh = p.getY(i);
    const lb = p.getZ(i);
    lh += tilt * lb; // (a ramp: the box sheared up along b)
    const [X, Y, Z] = F.world(a + la, h + lh, b + lb);
    out.pos.push(X, Y, Z);
    out.col.push(c.r, c.g, c.b);
  }
  g.dispose();
}
/** The accumulated boxes as one mesh on the kit-static material. */
export function boxesMesh(kit, scene, out, name, { shadow = true } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(out.pos.length / 3), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, kit.materials.static);
  m.name = name;
  m.castShadow = shadow;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}
/** A collider box in the frame (local centre, half sizes; `tilt`: the top sheared along b). */
export function boxCollider(phys, F, [a, h, b], [ha, hh, hb], name, { tilt = 0 } = {}) {
  const tr = boxTris(-ha, -hh, -hb, ha, hh, hb);
  const tris = [];
  for (let j = 0; j < tr.length; j += 3) {
    const v = j / 3;
    const i = (F.flip ? v - (v % 3) + [0, 2, 1][v % 3] : v) * 3;
    const lb = tr[i + 2];
    const [X, Y, Z] = F.world(a + tr[i], h + tr[i + 1] + tilt * lb, b + lb);
    tris.push(X, Y, Z);
  }
  return phys.statics.addTriangles(tris, { cat: CAT.SOLID, name });
}

/**
 * The interaction list of a module: [{ id, at: [x, y] | () => [x, y], r, prompt: string | () => string, when(), use() }].
 * step(intent, consumed) → true when one was used (the prompt is the W-21 hint slot, glyph-aware).
 */
export function createInteractions({ text, hero, groundY, distTo, list }) {
  let shown = null;
  let shownText = null;
  const atOf = (it) => (typeof it.at === 'function' ? it.at() : it.at);
  const promptOf = (it) => (typeof it.prompt === 'function' ? it.prompt() : it.prompt);
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of list) {
      if (!it.when()) continue;
      const p = atOf(it);
      const d = distTo(p);
      if (d > it.r || d >= bd) continue;
      if (Math.abs(groundY(p[0], -p[1], hero.actor.y) - hero.actor.y) > 1.8) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  function show(it) {
    const t = it ? promptOf(it) : null;
    if (it === shown && t === shownText) return;
    if (t) text.show('hint', t);
    else if (shownText && text.slots?.hint?.text === shownText) text.hide('hint');
    shown = it;
    shownText = t;
  }
  return {
    list,
    nearest,
    get shown() {
      return shown;
    },
    hide: () => show(null),
    step(intent, consumed) {
      const it = consumed || !hero.fighter.alive ? null : nearest();
      show(it);
      if (it && it.use && intent?.cmd.interact) {
        it.use();
        show(null);
        return true;
      }
      return false;
    },
  };
}
