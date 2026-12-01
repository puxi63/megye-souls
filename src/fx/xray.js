// W-29: the see-through silhouette of the 3/4 camera (TERV-2 1.2 "átlátszó körvonal"): a cold blue (#7fa6d9, 60 %)
// second draw of a character with depthFunc GREATER — it shows only where something stands between the camera and
// the body. Drawn for the hero, the lock-on target and the enemies within 6 m, and ONLY while one of them is really
// occluded (occlusion.js decides it with rays); otherwise the extra meshes stay hidden (no draw).
//
// Own material, own meshes in one scene group (not under the character roots, so nothing that walks a character —
// the hit flash, the dither, the stylized outline of W-30 — sees them): a skinned copy shares the source's geometry and
// skeleton (attached bind mode: its own transform cancels out); a rigid part copies the source's world matrix in
// onBeforeRender. The vertex is pulled 0.35 m towards the camera so the body's own parts never fail the GREATER test
// against each other (an arm behind the torso). Two programs (skinned, rigid), compiled at the warm-up: attach()
// is called before core.warm for every actor that exists then; later actors reuse the same two programs.
//
//   const xr = createXray(THREE, { colour, opacity, push });
//   scene.add(xr.group);
//   const h = xr.attach(actorRoot);      // idempotent per root
//   h.set(true);                          // shown (each copy follows its source's visibility)
//   xr.update();                          // per render frame: visibility of the copies; xr.stats
//   xr.detach(actorRoot)
import { OCCLUSION } from '../camera/config.js';

export function createXray(THREE, { colour = OCCLUSION.xrayColour, opacity = OCCLUSION.xrayOpacity, push = OCCLUSION.xrayPush } = {}) {
  const uPush = { value: push };
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colour),
    transparent: true,
    opacity,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
    fog: false,
    toneMapped: false,
  });
  material.name = 'w29-xray';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uXrayPush = uPush;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uXrayPush;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
  mvPosition.xyz += normalize( -mvPosition.xyz ) * uXrayPush;
  gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => 'w29-xray';

  const group = new THREE.Group();
  group.name = 'w29-xray';
  group.userData.noStyle = true; // W-30: not a character, do not dress
  const handles = new Map(); // root → handle
  const stats = { roots: 0, copies: 0, shown: 0 };

  /** Is an object and every ancestor visible, up to a scene (a removed weapon is not)? */
  function shownChain(o) {
    let p = o;
    for (; p; p = p.parent) {
      if (!p.visible) return false;
      if (p.isScene) return true;
    }
    return false;
  }
  /** How many meshes hang under a root (a weapon swap changes it). */
  function meshCount(root) {
    let n = 0;
    root.traverse((o) => {
      if (o.isMesh) n++;
    });
    return n;
  }

  function copyOf(src) {
    let c;
    if (src.isSkinnedMesh) {
      c = new THREE.SkinnedMesh(src.geometry, material);
      c.bindMode = src.bindMode;
      c.bind(src.skeleton, src.bindMatrix);
    } else {
      c = new THREE.Mesh(src.geometry, material);
    }
    // the source's world matrix (and bind inverse) at draw time: the copy lands exactly on it in either bind mode
    c.matrixAutoUpdate = false;
    c.matrixWorldAutoUpdate = false;
    c.onBeforeRender = () => {
      c.matrixWorld.copy(src.matrixWorld);
      if (c.isSkinnedMesh) c.bindMatrixInverse.copy(src.bindMatrixInverse);
    };
    c.name = 'w29-xray';
    c.frustumCulled = false;
    c.castShadow = false;
    c.receiveShadow = false;
    c.renderOrder = 60;
    c.visible = false;
    c.userData.noStyle = true;
    return c;
  }

  const api = {
    group,
    material,
    stats,
    handles,
    /** Copies every mesh under root (not the instanced ones, not other helpers). Returns { set(on), on, root }. */
    attach(root) {
      if (!root) return null;
      const had = handles.get(root);
      if (had) return had;
      const pairs = [];
      root.traverse((o) => {
        if (!(o.isMesh || o.isSkinnedMesh) || o.isInstancedMesh || o.userData.noStyle || o.userData.noXray) return;
        if (!o.geometry || !o.geometry.attributes.position) return;
        const mats = [].concat(o.material);
        // helper shells (outline hulls, the prototype's own silhouette) have no business being copied
        if (mats.some((m) => m && (m.side === THREE.BackSide || m.depthFunc === THREE.GreaterDepth))) return;
        if (mats.every((m) => m && m.visible === false)) return;
        const c = copyOf(o);
        group.add(c);
        pairs.push(o, c);
      });
      const h = {
        root,
        on: false,
        pairs,
        meshes: meshCount(root),
        set(on) {
          h.on = !!on;
        },
      };
      handles.set(root, h);
      stats.roots = handles.size;
      stats.copies += pairs.length / 2;
      return h;
    },
    /** Re-copies a root when its meshes changed (weapon swap); cheap enough every second or so. */
    refresh(root) {
      const h = handles.get(root);
      if (!h || meshCount(root) === h.meshes) return h || null;
      const on = h.on;
      api.detach(root);
      const n = api.attach(root);
      n.on = on;
      return n;
    },
    detach(root) {
      const h = handles.get(root);
      if (!h) return;
      for (let i = 1; i < h.pairs.length; i += 2) group.remove(h.pairs[i]);
      stats.copies -= h.pairs.length / 2;
      handles.delete(root);
      stats.roots = handles.size;
    },
    /** Every copy visible (the warm-up compiles both programs) or back to the handles' state. */
    showAll(on) {
      for (const h of handles.values()) for (let i = 1; i < h.pairs.length; i += 2) h.pairs[i].visible = on;
    },
    /** Per render frame: each copy shown when its handle is on and its source is shown. */
    update() {
      let shown = 0;
      for (const h of handles.values()) {
        const live = h.on && h.root.parent && shownChain(h.root);
        for (let i = 0; i < h.pairs.length; i += 2) {
          const vis = live && shownChain(h.pairs[i]);
          h.pairs[i + 1].visible = vis;
          if (vis) shown++;
        }
      }
      stats.shown = shown;
    },
    dispose() {
      group.removeFromParent();
      handles.clear();
      material.dispose();
    },
  };
  return api;
}
