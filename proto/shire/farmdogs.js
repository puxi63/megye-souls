// W-41a: Farmer Maggot's dogs on a STAND-IN farm in the proto Shire (`&dogs=1`; `&dogs=hostile` — simply being inside
// the farm provokes them, the quick test). The real farm (M11, its house, barn, mushroom field and gate) is W-40e; here
// the south meadow between the hedges is the yard: the gap in the east hedge (x 48) is the gate, the mushroom gathering
// point wp-h8 is the "mushroom field" (picking it is theft), the tall-grass patch 'rét' is the cover, a corner by the
// west is the "barn" (no building — at dusk / night stepping in there provokes them). The wind blows from the west
// (towards +x): from the gate side (downwind) they smell you at 6 m, from the west (upwind) at 18 m.
//   window.__wp.farmdogs = { farm, dogs, cfg }
import { defineFarm } from '../../src/actors/farmdog/farm.js';

/** The stand-in farm (proto world coordinates: x east, z south; yaw 0 faces +z). */
export const PROTO_FARM = Object.freeze({
  id: 'proto-farm',
  bounds: Object.freeze({ cx: 35, cz: 37, hx: 12.5, hz: 12, yaw: 0 }),
  gate: Object.freeze({ x: 51, z: 35.75, yaw: Math.PI / 2 }), //  outside the east hedge's gap, facing out (east)
  gateIn: Object.freeze({ x: 45.6, z: 35.75 }),
  farmer: Object.freeze({ x: 25.5, z: 47 }),
  field: Object.freeze({ cx: 34.5, cz: 28.5, hx: 4, hz: 3 }), //  round the mushroom point wp-h8 (34.5, 27.5)
  barn: Object.freeze({ cx: 26.5, cz: 43.5, hx: 3, hz: 3 }),
  wind: Object.freeze({ x: 1, z: 0 }),
  posts: Object.freeze([
    Object.freeze({ day: [31, 33, 0.6], night: [27.5, 40.5, 0] }),
    Object.freeze({ day: [39, 41, -2.4], night: [29.5, 41, 0.4] }),
    Object.freeze({ day: [42, 31, -1.6], night: [25.5, 40.5, -0.4] }),
  ]),
});

export async function createFarmDogs(ctx, { actors, text, getRogue, styleCharacter, hostile = false }) {
  const C = PROTO_FARM;
  const cfg = {
    ...C,
    rule: hostile ? 'trespass' : 'guard',
    onEscort: ({ lost }) => {
      // the mushrooms picked on this visit are lost (the save's herb store: roguelite.herbs.mushroom)
      const st = getRogue?.()?.state;
      const herbs = st?.roguelite?.herbs;
      if (herbs && lost.mushroom > 0) herbs.mushroom = Math.max(0, (herbs.mushroom || 0) - lost.mushroom);
      text?.show('toast', lost.mushroom > 0 ? 'A kutyák kikísértek a kapun — a gombák odavesztek.' : 'A kutyák kikísértek a kapun.', { frames: 220 });
    },
    onAngry: () => text?.show('toast', 'A gazda megharagudott: megverted az egyik kutyáját.', { frames: 220 }),
  };
  const farm = defineFarm(ctx, cfg);
  const dogs = [];
  for (const p of C.posts) {
    const [x, z, yaw] = p.day;
    const e = await actors.spawnEnemy('farmdog', { x, z, yaw, farm: C.id, night: { x: p.night[0], z: p.night[1], yaw: p.night[2] } });
    styleCharacter?.(e.root);
    dogs.push(e);
  }
  return { farm, dogs, cfg };
}
