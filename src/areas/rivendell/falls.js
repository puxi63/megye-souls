// W-53 (W-50b open item; TERV-2 12.2 "vízesés = görgetett UV lap"): the three falls' moving water — one thin sheet in
// front of each kit waterfall (the kit piece stays the static rock + foam), all three merged into ONE mesh: one draw,
// one MeshBasicMaterial program (a small procedural streak texture, its offset scrolled per frame — no recompile).
// The sheet follows the kit fall's own outward curve (z 0.6 → 1.7 m, the width × 1.45 at the foot), just in front of it.
//
//   createFallSheets(ctx, { scene, falls, toWorld, yawOfHeading }) → { mesh, update(dt), dispose() }
import * as THREE from 'three';

const SEG = 10; //      rows of a sheet
const SPEED = 0.55; //  texture repeats per second (the water's fall)

function streakTexture() {
  const W = 32;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  let s = 53;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const w = 0.8 + rnd() * 2.2;
    const y0 = rnd() * H;
    const len = 20 + rnd() * 70;
    const a = 0.25 + rnd() * 0.6;
    const grd = g.createLinearGradient(0, y0, 0, y0 + len);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, `rgba(255,255,255,${a.toFixed(2)})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(x, y0, w, len);
    if (y0 + len > H) g.fillRect(x, y0 - H, w, len); // (wrap: the texture repeats vertically)
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  return t;
}

export function createFallSheets(ctx, { scene, falls, toWorld, yawOfHeading }) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (const f of falls) {
    const { w } = f.sheet;
    const a = yawOfHeading(f.yaw + 180); // the fall's front (yaw 0 faces south — the camera)
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const sx = fz; // across the sheet
    const sz = -fx;
    const base = toWorld(f.at[0], f.at[1]);
    const v0 = pos.length / 3;
    for (let r = 0; r <= SEG; r++) {
      const t = r / SEG;
      const y = f.base + f.h * (1 - t) - 0.2;
      const fwd = 0.75 + 1.1 * Math.pow(t, 0.6) // (the kit sheet's own curve, 0.15 m in front of it — elven-land.mjs)
      for (const side of [-1, 1]) {
        const half = (w / 2) * (1 + 0.45 * t);
        pos.push(base.X + fx * fwd + sx * side * half, y, base.Z + fz * fwd + sz * side * half);
        uv.push(side < 0 ? 0 : w / 3, (t * f.h) / 6);
      }
    }
    for (let r = 0; r < SEG; r++) {
      const i = v0 + r * 2;
      idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const tex = streakTexture();
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xe6f0f2, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'rv-fall-sheets';
  mesh.renderOrder = 2;
  mesh.frustumCulled = true;
  scene.add(mesh);
  let off = 0;
  return {
    mesh,
    update(dt) {
      off = (off + SPEED * Math.min(dt, 0.1)) % 1;
      tex.offset.y = -off; // (v grows down the sheet: a falling offset moves the streaks down)
    },
    dispose() {
      scene.remove(mesh);
      g.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
