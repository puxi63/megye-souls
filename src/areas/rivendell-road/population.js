// W-52a: the population director of the road (TERV-2 7.7 — data.js GROUPS): spawns the groups of the built zones
// within ACT.spawnR of the hero by the time of day ('day' | 'night' | 'any'), parks nothing itself (the area parks the
// enemies of unloaded tiles), despawns a group out of reach and not fighting; the dead stay dead until the next rest /
// faint (a new cycle); a `once` group (VE-14 the tower's troll, Ú-22) never comes back after its death (saved in
// world.rivendellRoad). The trolls get their arena (spawn option `arena`: the ridge's trees and old fire; the tower's
// cellar with its pillars, its shade and its sun shaft — NOTES-W51a); the wargs read ctx.wargArena (the V06 edges).
//
// W-52b (the W-51c / W-51d placements, TERV-2b 4.5): member-level options — `arena` (a member's own arena id: the
// chained hill troll's 'camp'), `birds` (a crebain flock's size), `passive` (the chief's sleepers: the horn wakes them),
// `mini: 'chief'` (Ú-18, once: world.rivendellRoad.chief; its arena from o.chiefArena(rec) — the camp fire and the
// sleepers; the reward is the campaign's kill handler with KILL_MINIS, never a bindMini reward too). reinforce(x, y):
// the orc horn's answer (ctx.orcHorn) — the nearest orc band of a built zone that is not up yet comes.
//
//   createRoadPopulation(ctx, { actors, hero, road (the save block), toWorld, yawOfHeading, isNight(), arenas, save,
//                               onOnce(group, enemy), chiefArena(rec) }) → { onKill, onReset, settle, step(frame), live, dead, stats, … }
import { ACT, GROUP_BY_ID, GROUPS, ZONES, zoneBuilt } from './data.js';

export function createRoadPopulation(ctx, o) {
  const { actors, hero, road, toWorld, yawOfHeading } = o;
  const Q = ctx.params;
  const off = Q?.get?.('pop') === '0';
  const live = new Map(); // group id → { group, ents: Map(member id → enemy) }
  const dead = new Set();
  const queue = [];
  let busy = false;
  const stats = { spawned: 0, despawned: 0, groupsUp: 0, groupsDown: 0, kills: 0, ticks: 0, maxLive: 0, cycle: 0 };
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distMap = (p) => {
    const [x, y] = heroMap();
    return Math.hypot(p[0] - x, p[1] - y);
  };
  const timeNow = () => (o.isNight() ? 'night' : 'day');
  const timeOk = (g) => g.time === 'any' || g.time === timeNow();
  // (VE-13 "újraéled: igen, amíg kővé nem vált" — once the dawn has turned it to stone it never walks again)
  const onceDone = (g) => (g.once === 'tower' ? !!road.tower?.slain : g.once === 'grey' ? !!road.grey : g.id === 'VE-13' ? !!road.ve13Stone : false);

  async function spawnGroup(g) {
    if (live.has(g.id)) return;
    const rec = { group: g, ents: new Map() };
    live.set(g.id, rec);
    const n = g.members.length;
    for (let i = 0; i < n; i++) {
      const m = g.members[i];
      if (dead.has(m.id)) continue;
      if (m.mini === 'chief' && road.chief) continue; // W-52b: Ú-18 once
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      const at = m.at || [g.at[0] + Math.sin(a) * (n <= 1 ? 0 : 2.2), g.at[1] + Math.cos(a) * (n <= 1 ? 0 : 2.2)];
      const w = toWorld(at[0], at[1]);
      const opts = { x: w.X, z: w.Z, yaw: yawOfHeading(m.heading ?? g.heading ?? 0), band: `road-${g.id}`, pack: `road-${g.id}`, wind: ctx.wind ? ctx.wind() : { x: 1, z: 0 } };
      if (g.mode === 'patrol' && g.patrol) {
        opts.patrol = g.patrol.map(([px, py]) => {
          const pw = toWorld(px - i * 0.9, py - i * 0.6);
          return [pw.X, pw.Z];
        });
      }
      if (g.arena && o.arenas?.[g.arena]) opts.arena = o.arenas[g.arena];
      // W-52b: a member's own arena / flock size / the chief's camp
      if (m.arena && o.arenas?.[m.arena]) opts.arena = o.arenas[m.arena];
      if (m.birds) opts.birds = m.birds;
      if (m.mini === 'chief' && o.chiefArena) opts.arena = o.chiefArena(rec);
      try {
        const e = await actors.spawnEnemy(m.type, opts);
        if (m.passive && e.brain) e.brain.passive = true;
        e.roadId = m.id;
        e.roadGroup = g.id;
        e.shireGate = ZONES[g.zone]?.gate || 'k8'; // (the campaign's gate of the kill: src/areas/shire/campaign.js gateOf)
        if (g.weak && e.fighter) {
          // TERV-2 7.7 VE-01…04 "nappal … (gyengítve)" [értelmezés: −20 % HP]
          e.fighter.hpMax = Math.round(e.fighter.hpMax * g.weak);
          e.fighter.hp = Math.min(e.fighter.hp, e.fighter.hpMax);
        }
        rec.ents.set(m.id, e);
        stats.spawned++;
      } catch (err) {
        console.warn(`road pop: ${g.id} ${m.id} (${m.type}) was not spawned`, err);
      }
      if (!live.has(g.id)) return;
    }
    stats.groupsUp++;
  }
  function despawnGroup(id) {
    const rec = live.get(id);
    if (!rec) return;
    for (const e of rec.ents.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    live.delete(id);
    stats.despawned += rec.ents.size;
    stats.groupsDown++;
  }
  const engaged = (rec) => [...rec.ents.values()].some((e) => e.fighter?.alive && !e.fighter?.petrified && e.brain && e.brain.state && e.brain.state !== 'idle' && e.brain.state !== 'patrol');
  /** A troll the dawn caught in the open (running, panicking, turned to stone): it stays — the statue too, while in reach. */
  const caught = (rec) => [...rec.ents.values()].some((e) => (e.fighter?.alive && (e.brain?.troll?.dawn || (/^troll/.test(e.def?.id || '') && !o.isNight()))) || e.petrified);
  const nearest = (rec) => {
    let d = Infinity;
    for (const e of rec.ents.values()) if (e.fighter?.alive) d = Math.min(d, Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z));
    return d;
  };
  /** The groups that should be up now (built zones, the time, not done, within reach — or all of them: `all`). */
  function wanted(all = false) {
    const out = [];
    if (off) return out;
    for (const g of GROUPS) {
      if (!zoneBuilt(g.zone) || !timeOk(g) || onceDone(g)) continue;
      if (g.members.every((m) => dead.has(m.id))) continue;
      // (the day / night pair of one VE: not while the other half is still up — a troll the daybreak caught outside)
      if ([...live.values()].some((r) => r.group.id !== g.id && r.group.ve === g.ve && [...r.ents.values()].some((e) => e.fighter?.alive && actors.enemies.includes(e)))) continue;
      if (all || distMap(g.at) <= ACT.spawnR) out.push(g);
    }
    return out;
  }
  async function pump() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) await spawnGroup(queue.shift());
    } finally {
      busy = false;
    }
  }
  function tick() {
    stats.ticks++;
    const want = wanted();
    const ids = new Set(want.map((g) => g.id));
    for (const [id, rec] of live) {
      if (ids.has(id)) continue;
      const g = rec.group;
      const gone = distMap(g.at) > ACT.despawnR || !timeOk(g) || onceDone(g) || off;
      if (!gone) continue;
      // (a petrified troll is a statue: it stays while the hero is near — the area's scenery)
      // (the statue of a petrified troll stays while the hero is in reach — the area's scenery)
      if (caught(rec) && distMap(g.at) <= ACT.despawnR) continue;
      if (engaged(rec) || nearest(rec) < ACT.notNearR + 10) continue;
      despawnGroup(id);
    }
    for (const g of want) {
      if (live.has(g.id) || queue.includes(g)) continue;
      if (distMap(g.at) < ACT.notNearR) continue;
      queue.push(g);
    }
    if (queue.length) pump();
    stats.maxLive = Math.max(stats.maxLive, [...live.values()].reduce((a, r) => a + r.ents.size, 0));
  }

  /** campaign.onKill → the area → here. Returns true for the director's own enemies. */
  function onKill(e) {
    if (!e) return false;
    let mine = null;
    for (const rec of live.values()) {
      for (const [mid, x] of rec.ents) {
        if (x === e) {
          dead.add(mid);
          mine = rec.group;
        }
      }
    }
    if (!mine) return false;
    stats.kills++;
    if (mine.once) o.onOnce?.(mine, e);
    // W-52b: the orc chief (Ú-18) once
    const mem = mine.members.find((m) => m.id === e.roadId);
    if (mem?.mini === 'chief') {
      road.chief = true;
      o.onOnce?.({ ...mine, once: 'chief' }, e);
    }
    if (mine.id === 'VE-13' && (e.petrified || e.fighter?.petrified)) road.ve13Stone = true;
    o.save?.();
    return true;
  }
  async function onReset() {
    stats.cycle++;
    dead.clear();
    for (const id of [...live.keys()]) despawnGroup(id);
    queue.length = 0;
    for (const g of wanted()) await spawnGroup(g);
  }
  async function settle() {
    for (const [id, rec] of live) if (!timeOk(rec.group) || distMap(rec.group.at) > ACT.despawnR || onceDone(rec.group)) despawnGroup(id);
    for (const g of wanted()) if (!live.has(g.id) && distMap(g.at) >= ACT.notNearR * 0.5) await spawnGroup(g);
  }

  /** W-52b: the orc horn's answer — the nearest orc band (a built zone, its time, not up) within 140 m of map (x, y). */
  function reinforce(x, y) {
    let best = null;
    let bd = 140;
    for (const g of GROUPS) {
      if (live.has(g.id) || !zoneBuilt(g.zone) || !timeOk(g) || onceDone(g)) continue;
      if (!g.members.some((m) => /^orc/.test(m.type) && !dead.has(m.id))) continue;
      const d = Math.hypot(g.at[0] - x, g.at[1] - y);
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (!best) return null;
    queue.push(best);
    pump();
    return { id: best.id };
  }

  return {
    stats,
    live,
    dead,
    wanted,
    reinforce,
    onKill,
    onReset,
    settle,
    spawnGroup,
    despawnGroup,
    groupOf: (e) => (e?.roadGroup ? GROUP_BY_ID[e.roadGroup] : null),
    /** QA: the members alive now by zone. */
    liveCount() {
      const z = {};
      for (const rec of live.values()) for (const e of rec.ents.values()) if (e.fighter?.alive && actors.enemies.includes(e)) z[rec.group.zone] = (z[rec.group.zone] || 0) + 1;
      return z;
    },
    step(frame) {
      if (frame % ACT.tick === 0) tick();
    },
    debug: () => ({ live: [...live.keys()], dead: [...dead], time: timeNow(), cycle: stats.cycle, spawned: stats.spawned }),
    dispose() {
      for (const id of [...live.keys()]) despawnGroup(id);
    },
  };
}
