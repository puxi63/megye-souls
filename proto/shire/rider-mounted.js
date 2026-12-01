// W-41c: the mounted Black Rider (TERV-2 5.3 Ú-3) in the proto Shire — a sandbox for the real placements (ME-R2 in
// M07: W-40c; ME-R4 on the M12 causeway: W-40f). No src/areas/shire here.
//   &rider=patrol       ME-R2: he rides the lane up and down at a walk (the mill corner → the rest lantern → the bridge →
//                       the meadow), sniffs now and then; the hedges, the tall grass and the hedge feet hide a crouched hero
//   &rider=embankment   ME-R4: a stand-in causeway along the south meadow (z 54, x −70 … 70, a ditch on its near side
//                       at z 57.5): 3 gallops end to end, one every 40 s, then he rides off. Crouch in the ditch.
//   (both: the foot Rider of the dusk finale is left out; `&rider=0` as before: no Rider at all; `&rider=1` as before:
//   the foot Rider of the dusk finale — W.play.rider)
//   window.__wp.w41c = { rider(), mounted(), road, mode, ditch(x, z) }
// The entry is a ROSTER entry of scene.js (kind 'w41c', spec.opts → spawnEnemy): the proto's rest / faint reset brings him
// back, the roguelite counts the kill.
import { BOUNDS, coverAt } from './world.js';

export const W41C = Object.freeze({
  patrol: Object.freeze({
    // (from the mill's corner: the lane's west end runs into the drovers' yard)
    road: Object.freeze([[-31, -9.4], [-18, -13], [-6, -17], [5, -22], [9, -14], [13, -6], [15, -4.2], [15, 16.2], [17, 18]]),
    start: 0,
    yaw: Math.PI / 2,
  }),
  embankment: Object.freeze({ road: Object.freeze([[-70, 54], [70, 54]]), start: 0, yaw: Math.PI / 2, ditchZ: 57.5, ditchHalf: 1.2, width: 4 }),
  wind: Object.freeze({ x: 1, z: 0 }), // (the proto's wind: from the west, as W-41d's)
});

/** The mode of the address (`&rider=`), or null. */
export function mountedMode(P) {
  const v = P.get('rider');
  if (v === 'patrol' || v === 'mounted') return 'patrol'; // (`&rider=1` stays the foot Rider of the dusk finale)
  if (v === 'embankment' || v === 'pass') return 'embankment';
  return null;
}

const inDitch = (x, z) => {
  const E = W41C.embankment;
  return Math.abs(z - E.ditchZ) <= E.ditchHalf && x >= E.road[0][0] && x <= E.road[1][0];
};

/** The roster entry (before the scene spawns its roster). */
export function w41cRoster(ctx, P) {
  const mode = mountedMode(P);
  if (!mode) return [];
  const R = W41C[mode];
  const p0 = R.road[0];
  return [
    {
      kind: 'w41c',
      spec: {
        type: 'rider',
        x: p0[0],
        z: p0[1],
        yaw: R.yaw,
        opts: {
          mounted: { road: R.road, beat: mode === 'embankment' ? 'pass' : 'patrol', start: R.start },
          wind: () => ({ x: W41C.wind.x, z: W41C.wind.z, k: 1 }),
          night: () => !!ctx.wproto?.dusk,
          fog: () => P.get('fog') === '1',
          ditch: (x, z) => inDitch(x, z) || !!coverAt(x, z),
          allowed: (x, z) => x > BOUNDS.x0 + 2 && x < BOUNDS.x1 - 2 && z > BOUNDS.z0 + 2 && z < BOUNDS.z1 - 2,
          keep: true,
        },
      },
      e: null,
    },
  ];
}

/** The proto look on his horse too (the actor's root is dressed by the scene). */
export function dress(e, styleCharacter) {
  e.brain?.mounted?.rigReady?.then((r) => r && styleCharacter(r.root)).catch(() => {});
}

/** The stand-in causeway: a packed-earth strip and the ditch beside it (two ground-following ribbons, one draw each). */
export async function createW41c(ctx, { scene, world, P }) {
  const mode = mountedMode(P);
  if (mode !== 'embankment') return { mode };
  const THREE = await import('three');
  const E = W41C.embankment;
  const ribbon = (z0, z1, color, lift) => {
    const xs = [];
    for (let x = E.road[0][0] - 2; x <= E.road[1][0] + 2; x += 2) xs.push(x);
    const pos = [];
    const idx = [];
    xs.forEach((x, i) => {
      for (const z of [z0, z1]) pos.push(x, world.groundY(x, z) + lift, z);
      if (i) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.95, metalness: 0, name: 'w41c-causeway' }));
    m.receiveShadow = true;
    m.name = 'w41c-causeway';
    scene.add(m);
    return m;
  };
  const strip = ribbon(E.road[0][1] - E.width / 2, E.road[0][1] + E.width / 2, '#8d7352', 0.04);
  const ditch = ribbon(E.ditchZ - E.ditchHalf, E.ditchZ + E.ditchHalf, '#3e4a30', 0.03);
  return { mode, strip, ditch };
}

/** The QA / debug handle (window.__wp.w41c). */
export function w41cApi(ctx, roster, P) {
  const mode = mountedMode(P);
  const rider = () => roster.find((r) => r.kind === 'w41c' && r.e)?.e || null;
  return {
    mode,
    road: mode ? W41C[mode].road : null,
    rider,
    mounted: () => rider()?.brain?.mounted || null,
    ditch: inDitch,
    W41C,
  };
}
