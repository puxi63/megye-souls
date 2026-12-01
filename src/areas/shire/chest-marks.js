// W-64: the openable containers of the Shire get an in-world mark — a slow golden glint (a four-armed flare) and a
// few motes rising over the chest / cache, from CHEST_MARK.near m, by day and by night (additive HDR gold: it blooms in
// the dark and still reads on the sunlit grass), gone for good once the container is opened / looted. Decorative
// chests and crates (the kit's dressing, the interiors' furniture) stay unmarked: only the rows of CHESTS are marked,
// and each row is an interaction of its module (the `inter` id — qa/areas/w64.mjs checks the list against them).
//
// Cost: ONE particle pool (the W-21f guidance pool: the shared fx particle program — 0 new programs), made before
// the warm-up; one draw while a mark is in range, none otherwise; nothing allocated per frame.
//
//   const m = createChestMarks(ctx, { scene, hero, state, groundY, toWorld, built });
//   m.step(frame) · m.render() · m.list() (QA) · m.stats · m.dispose()
//
// The pure part (CHESTS, chestOpen, openChests) needs no three: the node QA imports it.
import { INTERIORS, P as PL, P2, STAGES } from './data.js';
import { MO6_LOOT, MT3 } from './greenhill-data.js';
import { MT6, MT7, PERCH } from './stock-data.js';
import { MT4 } from './woodyend-data.js';
import { MO5_CACHE } from './causeway-data.js';
import { HOUSE } from './ferry-data.js';
import { CACHE_CHEST_ROWS } from './caches.js'; // W-59

/** The look and the reach (frames at 60 Hz, metres, linear HDR colour). */
export const CHEST_MARK = Object.freeze({
  near: 26, //          m: marks within this distance of the hero (the 3/4 camera sees ~20 m around him)
  dy: 6, //             m: and within this height (Bag End's chests do not shine up through the Hill)
  flareEvery: 40, //    f: one glint per container
  flareLife: 44,
  flareSize: 0.42,
  flare: Object.freeze([4.0, 3.0, 1.25]),
  moteEvery: 13, //     f: a rising mote
  moteLife: 84,
  moteSize: 0.08,
  mote: Object.freeze([2.6, 1.9, 0.75]),
});

const W_OF = (s) => (s?.world?.shire && typeof s.world.shire === 'object' ? s.world.shire : {});
const stageIdx = (s) => STAGES.indexOf(s);
const R = (id, zone, inter, at, lift, opened, o = {}) => Object.freeze({ id, zone, inter, at: Object.freeze(at.slice(0, 2)), lift, opened, floor: o.floor ?? null, can: o.can || null, by: o.by || 'prologue', hu: o.hu || '' });

/**
 * Every openable container of the Shire: { id, zone, inter (the interaction id in module `by`), at (map m), lift (m
 * over the floor), opened(W) → looted / used up, floor (an interior's floor h for the ground probe), can(W) → openable
 * in this phase (else no mark yet) }.
 */
export const CHESTS = Object.freeze([
  R('pack', 'M01', 'pack', PL.pack, 0.85, (W) => !!W.got?.pack, { floor: INTERIORS.bagEnd.floor, hu: 'a kósza holmija (láda az ágy mellett)' }),
  R('pantry', 'M01', 'pantry', PL.pantry, 1.15, (W) => !!W.got?.pantry, { floor: INTERIORS.bagEnd.floor, hu: 'a kamra polca' }),
  R('study', 'M01', 'study', PL.study, 0.8, (W) => !!W.got?.cloak || stageIdx(W.stage) > stageIdx('house'), { floor: INTERIORS.bagEnd.floor, can: (W) => !!W.got?.pack, hu: 'Bilbó csomagja' }),
  R('mt1', 'M03', 'mt1', PL.mt1, 0.35, (W) => !!W.got?.mt1, { hu: 'MT-1, az Ünnepfa gyökerei' }),
  R('mt2', 'MO2', 'mt2', PL.mt2, 0.7, (W) => !!W.got?.mt2, { floor: INTERIORS.mill.floor, hu: 'MT-2, Lotho pénzesládája' }),
  R('barn', 'M06', 'barn', P2.barnLoft, 1.0, (W) => !!W.bywater?.barn, { by: 'bywater', hu: 'a csűr' }),
  R('cart', 'MO6', 'cart', MO6_LOOT.cart, 1.3, (W) => !!W.greenhill?.cart, { by: 'greenhill', hu: 'a hajcsárok szekere' }),
  R('mt3', 'M07', 'mt3', MT3.at, 0.45, (W) => !!W.greenhill?.mt3, { by: 'greenhill', hu: 'MT-3, a gyökér-üreg' }),
  R('mt4', 'M08', 'mt4', MT4.at, 0.35, (W) => !!W.woodyend?.mt4, { by: 'woodyend', hu: 'MT-4, a rókalyuk' }),
  R('cellar', 'M09', 'cellar', PERCH.cellar, 0.45, (W) => !!W.stock?.cellar, { by: 'stock', hu: 'az Arany Sügér pincéje (a kis láda)' }),
  R('mt6', 'M10', 'mt6', MT6.at, 0.45, (W) => !!W.marish?.mt6, { by: 'marish', hu: 'MT-6, az elsüllyedt csónak' }),
  R('mt7', 'M11', 'mt7', MT7.at, 1.2, (W) => !!W.farm?.mt7, { by: 'farm', hu: 'MT-7, a gomba-pajta' }),
  // W-40f: the ferry house's oil jars (W-43a's interaction) and MO5's boat in the reeds
  R('ferryOil', 'M13', 'oil', [HOUSE.c[0] + 0.4, HOUSE.c[1] - HOUSE.half[1] + 0.6], 0.9, (W) => !!W.ferry?.oil, { by: 'boss-ferry', hu: 'a kompház lámpaolaj-korsói' }),
  R('mo5', 'MO5', 'mo5', MO5_CACHE.at, 0.6, (W) => !!W.causeway?.cache, { by: 'causeway', hu: 'a nádasba húzott csónak ládája' }),
]);

/** Is this container still to be opened (and openable now)? — its mark is on. */
export function chestOpen(row, state) {
  const W = W_OF(state);
  if (row.opened(W, state)) return false; // (W-59: the caches read world.caches)
  return row.can ? row.can(W) : true;
}
/** The ids of the containers marked now (QA). */
export const openChests = (state) => CHESTS.filter((r) => chestOpen(r, state)).map((r) => r.id);
/** W-59: every marked container of the Shire — the W-64 list + the loot II caches (src/areas/shire/caches.js). */
export const ALL_SHIRE_CHESTS = Object.freeze([...CHESTS, ...CACHE_CHEST_ROWS]);

export function createChestMarks(ctx, o) {
  return import('three').then(async (THREE) => {
    const { createGuideParticles } = await import('../barrow-downs/guidance-fx.js');
    const { SHAPE } = await import('../../fx/particles.js');
    return build(THREE, createGuideParticles, SHAPE, ctx, o);
  });
}

function build(THREE, createGuideParticles, SHAPE, ctx, o) {
  const { scene, hero, state, groundY, toWorld } = o;
  const P = createGuideParticles(THREE, { capacity: 160, seed: 0x64c4e5 });
  P.mesh.name = 'w64-chest-marks';
  scene.add(P.mesh);
  const stats = { marked: 0, near: 0, flares: 0, motes: 0 };
  // W-59: the rows of a page — the Shire: CHESTS + the 11 new caches; the Rivendell road passes its own (o.rows)
  const rows = o.rows || ALL_SHIRE_CHESTS;
  const marks = rows.map((r, i) => {
    const w = toWorld(r.at[0], r.at[1]);
    return { row: r, x: w.X, z: w.Z, y: null, phase: (i * 17) % CHEST_MARK.flareEvery, on: false, near: false };
  });
  let s = 0x64;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const yOf = (m) => {
    // resolved the first time the hero is near (the tiles / the props are streamed in by then); an interior's floor
    // is probed from its own height
    if (m.y == null) {
      const g = groundY(m.x, m.z, m.row.floor);
      if (Number.isFinite(g)) m.y = g + m.row.lift;
    }
    return m.y;
  };
  let frameNow = 0;
  const api = {
    stats,
    mesh: P.mesh,
    pool: P,
    /** QA: every container with its state and world point. */
    list: () => marks.map((m) => ({ id: m.row.id, zone: m.row.zone, on: chestOpen(m.row, state), near: m.near, x: +m.x.toFixed(2), y: m.y == null ? null : +m.y.toFixed(2), z: +m.z.toFixed(2) })),
    step(frame) {
      frameNow = frame;
      P.now = frame + 1;
      if (frame % 15 === 0) {
        let n = 0;
        for (const m of marks) {
          m.on = (!o.built || o.built(m.row.zone)) && chestOpen(m.row, state);
          if (m.on) n++;
        }
        stats.marked = n;
      }
      const a = hero.actor;
      let near = 0;
      for (const m of marks) {
        m.near = false;
        if (!m.on) continue;
        const d = Math.hypot(m.x - a.x, m.z - a.z);
        if (d > CHEST_MARK.near) continue;
        const y = yOf(m);
        if (y == null || Math.abs(y - a.y) > CHEST_MARK.dy) continue;
        m.near = true;
        near++;
        const k = frame + m.phase;
        if (k % CHEST_MARK.flareEvery === 0) {
          P.spawn(SHAPE.flare, m.x + (rnd() - 0.5) * 0.12, y + (rnd() - 0.5) * 0.1, m.z + (rnd() - 0.5) * 0.12, 0, 0, 0, CHEST_MARK.flareLife, CHEST_MARK.flareSize, 1.15, CHEST_MARK.flare[0], CHEST_MARK.flare[1], CHEST_MARK.flare[2], 0, 0, 0, 0, 1);
          stats.flares++;
        }
        if (k % CHEST_MARK.moteEvery === 0) {
          P.spawn(SHAPE.puff, m.x + (rnd() - 0.5) * 0.4, y - 0.15, m.z + (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.06, 0.22 + rnd() * 0.12, (rnd() - 0.5) * 0.06, CHEST_MARK.moteLife, CHEST_MARK.moteSize, 0.6, CHEST_MARK.mote[0], CHEST_MARK.mote[1], CHEST_MARK.mote[2], 0, 0.4, -0.05, 0, 0.9);
          stats.motes++;
        }
      }
      stats.near = near;
    },
    render() {
      P.update(frameNow + 1);
    },
    dispose() {
      P.dispose();
    },
  };
  return api;
}
