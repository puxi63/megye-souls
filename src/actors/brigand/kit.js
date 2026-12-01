// W-13d: the brigand's runtime gear — the weapon props of its sheet (`def.weapons`: GLBs of assets/props/weapons in the
// W-03 sockets, on the figure's own character material so the hit flash covers them; their LOD follows the figure's)
// and, for the archer, the bow's STRING and the nocked arrow (src/actors/brigand/arrows.js draws them — one shared
// instanced draw for every archer).
//
//   const kit = createKit(enemy);   await kit.ready;   kit.lods · kit.meta.main / off (the GLB's figbake meta)
//   kit.dispose()
// three.js is imported on demand (the node QA runs the AI without a renderer).

const CACHE = new Map(); // url → Promise<gltf>

/** A clone of a weapon prop GLB on `material`: { root, lods: [LOD0, LOD1, LOD2], meta }. */
async function prop(ctx, url, material) {
  if (!CACHE.has(url)) CACHE.set(url, ctx.assets.glb(url));
  const gltf = await CACHE.get(url);
  const root = gltf.scene.clone(true);
  const lods = [];
  let meta = null;
  root.traverse((o) => {
    if (o.userData?.figbake) meta = o.userData.figbake;
    const m = /_LOD(\d)$/.exec(o.name);
    if (o.isMesh && m) {
      const g = o.geometry;
      if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
        g.setAttribute('aPbr', g.getAttribute('_pbr'));
        g.deleteAttribute('_pbr');
      }
      o.material = material;
      o.castShadow = false;
      o.receiveShadow = true;
      lods[+m[1]] = o;
    }
  });
  lods.forEach((m, i) => {
    m.visible = i === 0;
  });
  root.name = `brigand-prop-${url.slice(url.lastIndexOf('/') + 1, -4)}`;
  return { root, lods, meta };
}

export function createKit(enemy) {
  const def = enemy.def;
  const ctx = enemy.ctx;
  const W = def.weapons || {};
  const kit = { ready: null, main: null, off: null, meta: { main: null, off: null }, lods: [], disposed: false };
  const ch = enemy.character;
  if (!ctx?.assets || !ch?.sockets) {
    kit.ready = Promise.resolve(kit);
    return kit;
  }
  kit.ready = (async () => {
    const [main, off] = await Promise.all([W.main ? prop(ctx, W.main, enemy.material) : null, W.off ? prop(ctx, W.off, enemy.material) : null]);
    if (kit.disposed || enemy.removed) return kit;
    if (main) {
      ch.sockets.get('weapon_r')?.add(main.root);
      kit.main = main.root;
      kit.meta.main = main.meta;
      kit.lods.push(main.lods);
    }
    if (off) {
      ch.sockets.get('weapon_l')?.add(off.root);
      kit.off = off.root;
      kit.meta.off = off.meta;
      kit.lods.push(off.lods);
    }
    // the props' LOD follows the figure's (the figure's own setLod is wrapped once)
    const setLod0 = ch.setLod;
    ch.setLod = (i) => {
      setLod0(i);
      const k = Math.min(2, ch.lod ?? i);
      for (const set of kit.lods) for (let j = 0; j < set.length; j++) if (set[j]) set[j].visible = j === Math.min(k, set.length - 1);
    };
    ch.setLod(ch.lod ?? 0);
    return kit;
  })().catch((err) => {
    console.warn('brigand: weapon props not loaded', err);
    return kit;
  });
  kit.dispose = () => {
    kit.disposed = true;
  };
  return kit;
}
