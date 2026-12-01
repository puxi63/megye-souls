// W-25 (TERV 6.7, K-14, E-50, 3.2 Z17, 3.5): the Black Rider on the East Road of the Barrow-downs slice. Owns the
// Rider's presence in the area (the population of W-20c does not: he roams 350 m of road, not a spawn point):
//   beat       by day (morning, noon, dawn) the road (map y ≈ 500, x 230–576); in the mist and at night the north ridge
//              inside the dike (y ≈ 456–467, along the great barrow's edge, never on a mound) — TERV 3.2 Z17.
//   ground     he never steps into a barrow, onto a mound, or west towards Bombadil's land: `allowed(x, z)` = the Z17
//              band x 228–578, y 446–516, minus the barrow sites (+2 m) and every barrow floor.
//   horse      stands at the road's verge by day (322, 507.5), at the ridge's west end at night (240, 464) [értelmezés:
//              where he left it] — src/actors/rider/horse.js; static + idle; it moves only while nobody sees it.
//   wind       the field's wind (W-20h `field.stats.wind`, from the north-west — TERV 3.8) drives his scent cone.
//   ditch      the dike's inner ditch (map y 474 ± 2, the gate and the Z15 gaps excluded) and the Z16 hill-fort's outer
//              ditch: crouched in one, the hero hides (src/actors/ai/rider.js).
//   streaming  he is spawned at the load (the warm-up), and afterwards only while the hero is within 110 m of his beat;
//              while away a virtual walker keeps his place on the beat (he is not where you left him).
//   driven     at 0 resolve he rides off ('rider:driven'): gone for that day — W.flags.riderDriven (additive save field,
//              optional) until the next dawn / morning.
//   fear       src/actors/rider/fear.js is stepped here every frame (the meter decays even with no Rider near).
//   retreat    W-25c: once at 30 % life he withdraws (rides off); W.flags.riderLife / riderRetreated (additive) bring
//              him back the next day with that life; riderDriven keeps him away until then.
//   defeated   W-25b: at 0 life his shape dissolves; the empty cloak stays where he fell (laid here, and again in every
//              later load) and he never comes again in the slice — W.flags.riderDefeated, W.flags.riderCloak [x, y, yaw]
//              (additive, optional save fields; no version bump). His horse runs off and is not placed again.
//
//   const rider = await createRiderRoad(ctx, { area, prog, actors, hero, atmos, field, groundY, barrowFloorAt });
//   rider.step(frame) (after the population) · rider.render() (in the scene's render) · rider.stats · rider.dispose()
import { getFear } from '../../actors/rider/fear.js';
import { createCloak } from '../../actors/rider/cloak.js';
import { createHorse } from '../../actors/rider/horse.js';

/** Map metres (x east, y north); world X = x, Z = −y. */
export const RIDER_ROAD = Object.freeze({
  day: Object.freeze([[240, 501], [300, 501], [360, 500.5], [420, 500], [480, 500], [530, 500.5], [570, 500]]),
  night: Object.freeze([[246, 466], [290, 467], [330, 466.5], [380, 463], [425, 457], [470, 457], [520, 459], [560, 462]]),
  horse: Object.freeze({ day: Object.freeze({ at: [322, 507.5], heading: 90 }), night: Object.freeze({ at: [240, 464], heading: 90 }) }),
  band: Object.freeze({ x: [228, 578], y: [446, 516] }),
  siteMargin: 2,
  ditches: Object.freeze([
    Object.freeze({ kind: 'line', y: 474, half: 2.0, x: [-64, 640], gaps: Object.freeze([[380, 3.2], [435, 3.0]]) }),
    Object.freeze({ kind: 'ring', c: [500, 360], R: 47.5, half: 2.6 }),
  ]),
  spawnWithin: 110, //   the hero within this of his beat: he is in the world
  leaveBeyond: 140, //   … beyond this (and calm, unseen): taken away
  minSpawnDist: 26, //   a spawn never closer to the hero than this (pushed along the beat)
  walk: 1.25, //         the virtual walker's pace (m/s; the sheet's walk)
});
const NIGHT = (t) => t === 'mist' || t === 'night';

/** The distance from a map point to a polyline. */
function distToPath(path, x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}
/** A point at arc length s along a ping-pong path (map), and the path's length. */
function pathAt(path, s) {
  const seg = [];
  let total = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const l = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    seg.push(l);
    total += l;
  }
  let u = ((s % (2 * total)) + 2 * total) % (2 * total);
  if (u > total) u = 2 * total - u;
  for (let i = 0; i < seg.length; i++) {
    if (u <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, u / seg[i]) : 0;
      return { x: path[i][0] + (path[i + 1][0] - path[i][0]) * t, y: path[i][1] + (path[i + 1][1] - path[i][1]) * t, i, total };
    }
    u -= seg[i];
  }
  return { x: path[0][0], y: path[0][1], i: 0, total };
}

export async function createRiderRoad(ctx, o) {
  const { area, prog, actors, hero, atmos, field, barrowFloorAt } = o;
  const R = RIDER_ROAD;
  const W = prog.state.world;
  const sites = (area.barrowSites || []).map((b) => ({ x: b.at[0], y: b.at[1], r: b.r + R.siteMargin }));
  const fear = getFear(ctx);
  const stats = { spawned: 0, despawned: 0, driven: 0, horseMoves: 0, live: false, beat: null, virtualS: 0 };
  let enemy = null;
  let spawning = false;
  let horse = null;
  let horseBeat = null;
  let virtualS = 0;
  let lastFrame = 0;
  let disposed = false;

  const beatOf = () => (NIGHT(atmos.time.state) ? 'night' : 'day');
  const routeMap = () => R[beatOf()];
  const routeWorld = (beat) => R[beat].map(([x, y]) => [x, -y]);

  /** His ground (world x / z). */
  function allowed(X, Z) {
    const x = X;
    const y = -Z;
    if (x < R.band.x[0] || x > R.band.x[1] || y < R.band.y[0] || y > R.band.y[1]) return false;
    for (const s of sites) if (Math.hypot(x - s.x, y - s.y) < s.r) return false;
    return !barrowFloorAt || barrowFloorAt(x, y) === null;
  }
  /** Is a world point in a ditch? */
  function ditch(X, Z) {
    const x = X;
    const y = -Z;
    for (const d of R.ditches) {
      if (d.kind === 'line') {
        if (Math.abs(y - d.y) > d.half || x < d.x[0] || x > d.x[1]) continue;
        if (d.gaps.some(([gx, gh]) => Math.abs(x - gx) < gh)) continue;
        return true;
      }
      if (Math.abs(Math.hypot(x - d.c[0], y - d.c[1]) - d.R) <= d.half) return true;
    }
    return false;
  }
  const wind = () => ({ x: Math.SQRT1_2, z: Math.SQRT1_2, k: field?.stats?.wind ?? 1 });
  const night = () => NIGHT(atmos.time.state);

  // --- the horse ---------------------------------------------------------------------------------------------------
  async function placeHorse(beat) {
    const spot = R.horse[beat];
    if (horse) horse.dispose();
    horse = null;
    horseBeat = beat;
    const h = await createHorse(ctx, { x: spot.at[0], z: -spot.at[1], yaw: (spot.heading * Math.PI) / 180, id: 'E-50', y: o.groundY ? o.groundY(spot.at[0], -spot.at[1]) : undefined, seed: 0x4e50 });
    if (disposed) return h.dispose();
    horse = h;
    stats.horseMoves++;
    if (enemy) enemy.brain.world.horse = horse;
    return h;
  }

  // --- the Rider -----------------------------------------------------------------------------------------------------
  const driven = () => !!W.flags.riderDriven || !!W.flags.riderDefeated;
  let cloak = null;
  let cloakPending = null;
  function layCloak() {
    const c = W.flags.riderCloak;
    if (!c || cloak || cloakPending) return cloakPending;
    cloakPending = createCloak(ctx, { x: c[0], z: -c[1], yaw: c[2] ?? 0, y: o.groundY ? o.groundY(c[0], -c[1]) : undefined }).then((k) => {
      cloak = k;
      if (disposed) k.dispose();
      return k;
    });
    return cloakPending;
  }
  async function spawn(frame) {
    spawning = true;
    const beat = beatOf();
    const path = routeMap();
    // where the virtual walker is; never on top of the hero
    let p = pathAt(path, virtualS);
    const hm = { x: hero.actor.x, y: -hero.actor.z };
    for (let k = 0; k < 12 && Math.hypot(p.x - hm.x, p.y - hm.y) < R.minSpawnDist; k++) {
      virtualS += 30;
      p = pathAt(path, virtualS);
    }
    const nxt = path[Math.min(path.length - 1, p.i + 1)];
    const yaw = Math.atan2(nxt[0] - p.x, -(nxt[1] - p.y));
    if (horseBeat !== beat) await placeHorse(beat);
    const life = Number.isFinite(W.flags.riderLife) && W.flags.riderLife > 0 ? W.flags.riderLife : undefined;
    const e = await actors.spawnEnemy('rider', { x: p.x, z: -p.y, yaw, id: 'E-50', route: routeWorld(beat), allowed, wind, night, ditch, horse, ownHorse: false, ownCloak: false, life, retreated: !!W.flags.riderRetreated });
    spawning = false;
    if (disposed) return;
    e.brain.rd.pi = Math.min(path.length - 1, p.i + 1);
    enemy = e;
    stats.spawned++;
    stats.beat = beat;
    void frame;
  }
  function despawn() {
    if (!enemy) return;
    if (actors.enemies.includes(enemy)) actors.despawn(enemy);
    enemy = null;
    stats.despawned++;
  }

  const offDriven = ctx.bus.on('rider:driven', (e) => {
    if (!enemy || e.id !== enemy.id) return;
    W.flags.riderDriven = true;
    // W-25c: the withdrawal — he comes back the next day with the life he left with (additive, optional save fields)
    if (Number.isFinite(e.life) && e.life > 0) W.flags.riderLife = Math.round(e.life);
    W.flags.riderRetreated = true;
    stats.driven++;
    prog.save?.(false);
  });
  // W-25b: defeated — the flag, the cloak's place (the save), the cloak laid once his shape has thinned
  const offDefeated = ctx.bus.on('rider:defeated', (e) => {
    if (!enemy || e.id !== enemy.id) return;
    W.flags.riderDefeated = true;
    W.flags.riderCloak = [+e.x.toFixed(2), +(-e.z).toFixed(2), +e.yaw.toFixed(3)];
    stats.defeated = (stats.defeated || 0) + 1;
    prog.save?.(false);
  });
  // a new day brings him back (the dawn after the night, or the morning)
  const offTime = atmos.time.onChange(({ from, to }) => {
    if ((to === 'dawn' || to === 'morning') && from !== to && W.flags.riderDriven) {
      W.flags.riderDriven = false;
      prog.save?.(false);
    }
  });
  // the hero fell: he gathers his resolve again
  const offRespawn = ctx.bus.on('progression:respawn', () => {
    if (!enemy) return;
    const S = enemy.brain.rd;
    if (S.mode === 'flee' || S.mode === 'gone' || S.mode === 'defeated') return;
    // (W-25c: after a withdrawal his life tops up only to what he came back with)
    S.resolve = Number.isFinite(W.flags.riderLife) && W.flags.riderLife > 0 ? W.flags.riderLife : enemy.def.resolve.max;
    enemy.fighter.hp = S.resolve;
  });

  if (W.flags.riderDefeated) await layCloak();
  else if (!driven()) await spawn(0);
  else await placeHorse(beatOf());

  const camP = { x: 0, y: 0, z: 0 };
  return {
    RIDER_ROAD: R,
    stats,
    allowed,
    ditch,
    get enemy() {
      return enemy;
    },
    get horse() {
      return horse;
    },
    get cloak() {
      return cloak;
    },
    step(frame) {
      lastFrame = frame;
      fear.step(frame);
      if (enemy && !actors.enemies.includes(enemy)) enemy = null; // ridden off (the AI took itself away)
      const beat = beatOf();
      const path = R[beat];
      const hm = { x: hero.actor.x, y: -hero.actor.z };
      const dBeat = distToPath(path, hm.x, hm.y);
      if (enemy) {
        const S = enemy.brain.rd;
        const calm = S.mode === 'patrol' || S.mode === 'sniff';
        const dHero = Math.hypot(enemy.actor.x - hero.actor.x, enemy.actor.z - hero.actor.z);
        // out of his time (the beat changed) or far away: taken away while calm and unseen
        if (calm && ((beat !== stats.beat && dHero > 40) || (dBeat > R.leaveBeyond && dHero > R.leaveBeyond))) {
          despawn();
        }
      } else if (!spawning && !driven() && dBeat < R.spawnWithin) {
        spawn(frame);
      } else if (!spawning) {
        virtualS += R.walk / 60;
      }
      // the horse: to the beat's spot when nobody sees it (no Rider in the world, the hero far)
      if (!spawning && !enemy && !W.flags.riderDefeated && horseBeat !== beat && dBeat > 60) placeHorse(beat);
      if (horse && (!enemy || enemy.brain.world.horse !== horse)) {
        const near = Math.hypot(horse.x - hero.actor.x, horse.z - hero.actor.z);
        horse.step(frame, { near });
      } else if (horse && enemy) {
        const near = Math.hypot(horse.x - hero.actor.x, horse.z - hero.actor.z);
        horse.step(frame, { near, uneasy: enemy.brain.rd.mode === 'hunt' });
      }
      if (horse && horse.state === 'gone' && !driven()) placeHorse(beat);
      // the cloak once his shape has thinned (the AI's own cloak is off here: `ownCloak: false`)
      if (W.flags.riderDefeated && !cloak && (!enemy || frame - enemy.brain.rd.defeatedAt >= enemy.def.defeat.cloakAt)) layCloak();
      stats.live = !!enemy;
      stats.virtualS = +virtualS.toFixed(1);
    },
    render() {
      if (!horse) return;
      const c = ctx.camera;
      camP.x = c.position.x;
      camP.y = c.position.y;
      camP.z = c.position.z;
      horse.render(camP);
    },
    dispose() {
      disposed = true;
      offDriven();
      offDefeated();
      cloak?.dispose();
      offTime?.();
      offRespawn();
      despawn();
      horse?.dispose();
      horse = null;
      void lastFrame;
    },
  };
}
