// W-34a: the thrown knives in the scene — the view of combat/throw.js's pool (no three import: a prop template is
// cloned; the geometry and the material are shared, so no new shader program — the hero's own prop material).
//
//   const view = createThrowView({ scene, throws: combat.throws, knife, stone })   // templates: Object3D (hidden)
//   view.render(alpha)                     per render frame: every live / landed projectile placed, spinning in flight
// The knife's blade lies along the template's −z (the prop GLB convention): the flight turns −z along the velocity,
// spinning end over end about the cross axis; a landed one lies still where it struck (3 s).
export function createThrowView({ scene, throws, knife, stone = null }) {
  const pool = throws.pool;
  const meshes = pool.map((p, i) => {
    const pair = {};
    for (const [k, t] of [['thrKnife', knife], ['thrStone', stone || knife]]) {
      if (!t) continue;
      const m = t.clone(true);
      m.name = `w34a-throw-${k}-${i}`;
      m.visible = false;
      m.matrixAutoUpdate = true;
      if (k === 'thrStone' && !stone) m.scale.setScalar(0.45); // (the stone's own model: W-34h)
      scene.add(m);
      pair[k] = m;
    }
    return pair;
  });
  const stats = { shown: 0 };
  return {
    meshes,
    stats,
    render(alpha) {
      let n = 0;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const pair = meshes[i];
        for (const k in pair) pair[k].visible = false;
        if (!p.live && !p.landed) continue;
        const m = pair[p.item] || pair.thrKnife;
        if (!m) continue;
        m.visible = true;
        n++;
        let x;
        let y;
        let z;
        if (p.live) {
          x = p.px + (p.x - p.px) * alpha;
          y = p.py + (p.y - p.py) * alpha;
          z = p.pz + (p.z - p.pz) * alpha;
        } else {
          x = p.lx;
          y = p.ly;
          z = p.lz;
        }
        m.position.set(x, y, z);
        // yaw along the flight (−z forward), the spin end over end about the local x axis
        const yaw = Math.atan2(-p.vx, -p.vz);
        const spin = p.live ? p.spin * Math.PI * 2 : 0.4;
        m.rotation.set(spin, yaw, 0, 'YXZ');
      }
      stats.shown = n;
    },
    dispose() {
      for (const pair of meshes) for (const k in pair) pair[k].removeFromParent();
    },
  };
}
