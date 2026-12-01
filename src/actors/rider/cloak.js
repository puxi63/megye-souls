// W-25b: the empty cloak of a defeated Black Rider (assets/characters/rider-cloak.glb, tools/figbake/designs/horse/
// cloak.mjs): a static prop on the character material, laid on the ground where his shape dissolved. The sandbox's
// Rider lays his own (src/actors/ai/rider.js); in the area src/areas/barrow-downs/rider.js lays it and keeps it there
// in every later load (`flags.riderCloak`).
//   const cloak = await createCloak(ctx, { x, y?, z, yaw });   cloak.root · cloak.dispose()
import { getPhysWorld } from '../../phys/phys.js';

export const CLOAK_URL = 'assets/characters/rider-cloak.glb';

export async function createCloak(ctx, o) {
  const { createCharacterMaterial } = await import('../../render/shaders/character.glsl.js');
  const gltf = await ctx.assets.glb(CLOAK_URL);
  const root = gltf.scene.clone(true);
  const material = createCharacterMaterial();
  root.traverse((n) => {
    const m = /_LOD(\d)$/.exec(n.name);
    if (n.isMesh && m) {
      const g = n.geometry;
      if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
        g.setAttribute('aPbr', g.getAttribute('_pbr'));
        g.deleteAttribute('_pbr');
      }
      n.material = material;
      n.castShadow = false;
      n.receiveShadow = true;
      n.visible = m[1] === '0';
    }
  });
  let y = o.y;
  const g = getPhysWorld(ctx).groundHeight(o.x, (Number.isFinite(y) ? y : 0) + 2, o.z);
  if (Number.isFinite(g)) y = g;
  root.position.set(o.x, (y || 0) + 0.01, o.z);
  root.rotation.y = o.yaw ?? 0;
  root.name = 'rider-cloak';
  ctx.scene.add(root);
  return {
    root,
    dispose() {
      ctx.scene.remove(root);
      material.dispose?.();
    },
  };
}
