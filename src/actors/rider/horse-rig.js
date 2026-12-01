// W-41c (TERV-2 5.3 Ú-3; the W-25 open "rig R12"): the mounted Rider's horse as ONE skinned mesh per LOD, made at
// runtime from the three rigid props of the slice (assets/characters/horse-{body,neck,tail}.glb — the W-25 bake is
// not touched). The neck and the tail keep their rigid pieces (one bone each, at the bake's pivots); the body's legs
// are cut out of the body by their position and weighted SMOOTHLY onto an upper and a lower bone each (scapula /
// hip → carpus / hock → hoof), so the barrel bends into the legs without a seam. The bones are driven by the pure gait
// module (src/actors/rider/horse-gait.js: the plants, the IK, the clips). One draw per LOD instead of the static
// horse's three; the character material's skinning variant (the same program the actors use).
//
//   const rig = await createHorseRig(ctx, { id, gaits })   // gaits: assets/anims/horse/gaits.json
//   rig.root (Group, add / place it yourself) · rig.gait (horse-gait.js) · rig.step(st) (60 Hz: the gait)
//   rig.render(x, y, z, yaw, camPos) · rig.setFade(k) · rig.lod · rig.stats · rig.dispose()
import { HORSE_BODY, HORSE_LEGS, createGait } from './horse-gait.js';

export const HORSE_RIG = Object.freeze({
  parts: Object.freeze(['assets/characters/horse-body.glb', 'assets/characters/horse-neck.glb', 'assets/characters/horse-tail.glb']),
  lod: Object.freeze([16, 45]), // LOD1 beyond 16 m, LOD2 beyond 45 m (the camera's distance), as the standing horse
  bones: Object.freeze(['root', 'body', 'neck', 'tail', 'FL_u', 'FL_l', 'FR_u', 'FR_l', 'HL_u', 'HL_l', 'HR_u', 'HR_l']),
});

const ss = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The leg axis z at height y (the rest polyline pivot → knee → hoof). */
function axisZ(L, y) {
  const [py, pz] = L.pivot;
  const [ky, kz] = L.knee;
  const [hy, hz] = L.hoof;
  if (y >= ky) return kz + (pz - kz) * Math.min(1, (y - ky) / (py - ky));
  return hz + (kz - hz) * Math.max(0, (y - hy) / (ky - hy));
}

/**
 * The skin weights of a body vertex (horse space): the body bone, or a leg's upper / lower bone, blended. Returns up to
 * three [bone, weight] pairs (the rest of the four slots 0).
 */
export function legWeights(x, y, z, out) {
  out.length = 0;
  if (Math.abs(x) > 0.29 || y > 1.2) {
    out.push([1, 1]);
    return out;
  }
  const front = z > 0.25;
  const hind = z < -0.3;
  if (!front && !hind) {
    out.push([1, 1]);
    return out;
  }
  const li = (front ? 0 : 2) + (x >= 0 ? 0 : 1);
  const L = HORSE_LEGS[li];
  const d = Math.hypot(x - L.x, z - axisZ(L, y));
  // the leg's radius: the forearm / gaskin at the top, the cannon below the knee
  const r = front ? (y > 0.62 ? 0.115 : 0.075) : y > 0.66 ? (y > 0.95 ? 0.19 : 0.12) : 0.075;
  const wAxis = ss(r + 0.05, r - 0.01, d);
  const wTop = front ? ss(1.08, 0.9, y) : ss(1.14, 0.92, y);
  const wLeg = wAxis * wTop;
  const wLow = ss(L.knee[0] + 0.07, L.knee[0] - 0.05, y);
  const ub = 4 + li * 2;
  if (1 - wLeg > 1e-3) out.push([1, 1 - wLeg]);
  if (wLeg * (1 - wLow) > 1e-3) out.push([ub, wLeg * (1 - wLow)]);
  if (wLeg * wLow > 1e-3) out.push([ub + 1, wLeg * wLow]);
  return out;
}

export async function createHorseRig(ctx, o = {}) {
  const THREE = ctx.THREE || (await import('three'));
  const { createCharacterMaterial } = await import('../../render/shaders/character.glsl.js');
  const gaits = o.gaits || (await ctx.assets.json('assets/anims/horse/gaits.json'));
  const gltfs = await Promise.all(HORSE_RIG.parts.map((u) => ctx.assets.glb(u)));
  const material = createCharacterMaterial();

  // ---------------------------------------------------------------------------------------------- the bones
  const bones = HORSE_RIG.bones.map((n) => {
    const b = new THREE.Bone();
    b.name = `horse_${n}`;
    return b;
  });
  const [bRoot, bBody, bNeck, bTail] = bones;
  const P = HORSE_BODY.pivot;
  bRoot.add(bBody);
  bBody.position.set(0, P[0], P[1]);
  bBody.add(bNeck, bTail);
  bNeck.position.set(0, HORSE_BODY.neck[0] - P[0], HORSE_BODY.neck[1] - P[1]);
  bTail.position.set(0, HORSE_BODY.tail[0] - P[0], HORSE_BODY.tail[1] - P[1]);
  HORSE_LEGS.forEach((L, i) => {
    const u = bones[4 + i * 2];
    const l = bones[5 + i * 2];
    bBody.add(u);
    u.position.set(L.x, L.pivot[0] - P[0], L.pivot[1] - P[1]);
    u.add(l);
    l.position.set(0, L.knee[0] - L.pivot[0], L.knee[1] - L.pivot[1]);
  });

  // ---------------------------------------------------------------------------------------------- the meshes
  const root = new THREE.Group();
  root.name = `horse-rig-${o.id || 'rider'}`;
  root.add(bRoot);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const pivots = [[0, 0, 0], [0, HORSE_BODY.neck[0], HORSE_BODY.neck[1]], [0, HORSE_BODY.tail[0], HORSE_BODY.tail[1]]];
  const partBone = [-1, 2, 3];
  const meshOf = (scene, lod) => {
    let m = null;
    scene.traverse((n) => {
      if (n.isMesh && new RegExp(`_LOD${lod}$`).test(n.name)) m = n;
    });
    return m;
  };
  const W = [];
  const lods = [];
  const tris = [];
  for (let lod = 0; lod < 3; lod++) {
    const geos = gltfs.map((g) => meshOf(g.scene, lod)?.geometry).filter(Boolean);
    if (geos.length !== 3) break;
    const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]));
    let nv = 0;
    let ni = 0;
    for (const g of geos) {
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const geo = new THREE.BufferGeometry();
    const arrays = {};
    for (const n of names) {
      const a = geos[0].attributes[n];
      arrays[n] = { arr: new a.array.constructor(nv * a.itemSize), size: a.itemSize, norm: a.normalized };
    }
    const idx = new Uint32Array(ni);
    const sIdx = new Uint16Array(nv * 4);
    const sW = new Float32Array(nv * 4);
    let vo = 0;
    let io = 0;
    geos.forEach((g, pi) => {
      const n = g.attributes.position.count;
      for (const name of names) {
        const src = g.attributes[name];
        const dst = arrays[name];
        for (let i = 0; i < n; i++) for (let c = 0; c < dst.size; c++) dst.arr[(vo + i) * dst.size + c] = src.getComponent(i, c);
      }
      // (the neck and the tail are modelled round their pivots: back into horse space)
      const pos = arrays.position.arr;
      for (let i = 0; i < n; i++) {
        pos[(vo + i) * 3] += pivots[pi][0];
        pos[(vo + i) * 3 + 1] += pivots[pi][1];
        pos[(vo + i) * 3 + 2] += pivots[pi][2];
        const k = (vo + i) * 4;
        if (partBone[pi] >= 0) {
          sIdx[k] = partBone[pi];
          sW[k] = 1;
        } else {
          legWeights(pos[(vo + i) * 3], pos[(vo + i) * 3 + 1], pos[(vo + i) * 3 + 2], W);
          for (let j = 0; j < W.length; j++) {
            sIdx[k + j] = W[j][0];
            sW[k + j] = W[j][1];
          }
        }
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
      else for (let i = 0; i < n; i++) idx[io++] = vo + i;
      vo += n;
    });
    for (const n of names) {
      const a = arrays[n];
      const nm = n === '_pbr' ? 'aPbr' : n;
      geo.setAttribute(nm, new THREE.BufferAttribute(a.arr, a.size, a.norm));
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.4);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.2, -1.8), new THREE.Vector3(1, 2.8, 2.2));
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = `horse_LOD${lod}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.boundingSphere = geo.boundingSphere.clone();
    root.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.visible = lod === 0;
    lods.push(mesh);
    tris.push(ni / 3);
  }

  const gait = createGait(gaits, { seed: o.seed });
  const st = { lod: 0, fade: 0, fadeShown: -1, renders: 0 };
  const D2R = Math.PI / 180;
  const BP = [0, 0];

  return {
    root,
    gait,
    material,
    skeleton,
    meshes: lods,
    stats: { tris, bones: bones.length },
    get lod() {
      return st.lod;
    },
    /** One 60 Hz step of the gait (st = { x, y, z, yaw, v, ground, idle }). */
    step(s) {
      gait.step(s);
    },
    setFade(k) {
      st.fade = Math.max(0, Math.min(1, k));
    },
    get fade() {
      return st.fade;
    },
    /** Render time: the root at the actor (feet, yaw), the bones from the gait's pose, the LOD, the fade. */
    render(x, y, z, yaw, camPos) {
      root.position.set(x, y, z);
      root.rotation.set(0, yaw, 0);
      const p = gait.pose;
      gait.bodyToRoot(P[0], P[1], BP);
      bBody.position.set(0, BP[0], BP[1]);
      bBody.rotation.set(-p.pitch, 0, 0);
      for (let i = 0; i < 4; i++) {
        bones[4 + i * 2].rotation.x = p.legs[i].u;
        bones[5 + i * 2].rotation.x = p.legs[i].l;
      }
      bNeck.rotation.set(p.neck.pitch, p.neck.yaw, 0, 'YXZ');
      bTail.rotation.set(p.tail.pitch, p.tail.yaw, 0, 'YXZ');
      st.renders++;
      const cu = material.userData.character;
      if (cu && st.fade !== st.fadeShown) {
        cu.setDither(st.fade);
        st.fadeShown = st.fade;
      }
      root.visible = st.fade < 1;
      if (camPos && lods.length) {
        const d = Math.hypot(x - camPos.x, y + 1 - camPos.y, z - camPos.z);
        const L = Math.min(lods.length - 1, d > HORSE_RIG.lod[1] ? 2 : d > HORSE_RIG.lod[0] ? 1 : 0);
        if (L !== st.lod) {
          st.lod = L;
          lods.forEach((m, i) => {
            m.visible = i === L;
          });
        }
      }
      void D2R;
    },
    dispose() {
      root.parent?.remove(root);
      for (const m of lods) m.geometry.dispose();
      skeleton.dispose?.();
      material.dispose?.();
    },
  };
}
