// W-40f: the Shire's last part, M12 + MO5 — the causeway (a töltés) along the river from the farm track to the ferry,
// the milestone (W-43a's restart point), the mounted Rider's passes on the causeway in the misty dusk (ME-R4, W-41c
// `beat: 'pass'`: 3 passes 40 s apart — hide in the reed ditch at the causeway's east foot or in MO5's reeds; FR I/4–5
// the hoofs on the causeway), MO5 the reedy bank (its night wolves are the director's: population.js), the boat drawn
// into the reeds (MO5's cache, W-64 glint), the zone captions and the area's objective line from TM-4 to the end.
// The terrain, the willows and the reeds: tools/shire/gen-causeway.mjs. TERV-2 2.2 row 9, 3.3 M12 / MO5, 3.6 ME-R4,
// 3.7 the milestone.
// SAVE (additive, no version bump): state.world.shire.causeway = newCauseway() ({ v, reached, mo5, rider4, cache }).
import { inRect as inR } from './stock-data.js';
import { createInteractions } from './marish-lib.js';
import {
  CROSS, inDitch, inMo5Reeds, LINES7, MILESTONE, MO5_CACHE, newCauseway, OBJECTIVES7, PASS, PROMPTS7, ZONE_RECTS,
} from './causeway-data.js';
import { inReeds as inArenaReeds } from './ferry-data.js';

export async function createCauseway(ctx, o) {
  const { actors, hero, campaign, text, groundY, yawOfHeading, prologue } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.causeway && typeof W.causeway === 'object' ? W.causeway : (W.causeway = newCauseway());
  for (const [k, v] of Object.entries(newCauseway())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const story = () => o.timeStory?.story || 'day';
  const R = { frame: 0, firstFrame: -1, rider: null, spawning: false, passes: 0, milestoneSaid: false };
  const stats = { riderSpawns: 0, passes: 0, hidden: 0, cache: 0 };

  // --- ME-R4: the mounted Rider's passes (misty dusk, the hero on the track / the causeway) ---------------------------
  const riderWanted = () => G.rider4 == null && W.stage === 'done' && story() === 'mistyDusk' && Q.get('rider') !== '0' && !state.world.shireRiderDefeated && hf.alive;
  async function spawnRider() {
    if (R.rider || R.spawning) return R.rider;
    R.spawning = true;
    const road = PASS.road.map(([x, y]) => [x, -y]);
    try {
      const e = await actors.spawnEnemy('rider', {
        x: road[0][0], z: road[0][1], yaw: yawOfHeading(180),
        mounted: { road, beat: 'pass', passes: PASS.passes, every: PASS.every, start: 0 },
        wind: () => ({ x: 1, z: 0, k: 0.8 }),
        night: () => false,
        fog: () => true,
        // (crouched in the reed ditch, MO5's reeds or the arena's beds he rides past)
        ditch: (X, Z) => inDitch(X, -Z) || inMo5Reeds(X, -Z) || inArenaReeds(X, -Z),
        // on foot (after a dismount): the causeway and its ditch only — never the arena's yard (the boss's)
        allowed: (X, Z) => Math.abs(X - 1180) < 7 && -Z > 432 && -Z < 630,
        life: Number.isFinite(state.world.shireRiderLife) ? state.world.shireRiderLife : undefined,
        retreated: !!state.world.shireRiderRetreated,
      });
      e.shireId = 'ME-R4';
      e.shireGate = 'k6';
      R.rider = e;
      stats.riderSpawns++;
      toast(LINES7.hoofs, 240);
    } catch (err) {
      console.warn('shire: the causeway Rider (ME-R4) was not spawned', err);
      R.rider = null;
    }
    R.spawning = false;
    return R.rider;
  }
  function despawnRider() {
    if (R.rider && actors.enemies.includes(R.rider)) actors.despawn(R.rider);
    R.rider = null;
  }
  function riderDone(why) {
    if (G.rider4) return;
    G.rider4 = why;
    save();
  }
  const offs = [
    ctx.bus.on('rider:cue', (e) => {
      if (!R.rider || e.id !== R.rider.id) return;
      if (e.cue === 'passDone') {
        R.passes = Math.max(R.passes, e.value | 0);
        stats.passes++;
      }
      if (e.cue === 'gone' || (e.cue === 'flee' && R.passes >= PASS.passes)) {
        riderDone('passed');
        toast(LINES7.passGone, 220);
      }
    }),
    ctx.bus.on('rider:defeated', (e) => {
      if (R.rider && e.id === R.rider.id) riderDone('defeated');
    }),
  ];

  // --- MO5's cache (W-64 glint: chest-marks.js row 'mo5') -----------------------------------------------------------
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      { id: 'mo5', at: MO5_CACHE.at, r: 2.6, prompt: PROMPTS7.cache, when: () => !G.cache && hf.alive, use() {
        G.cache = true;
        state.items.lampOil = (state.items.lampOil ?? 0) + MO5_CACHE.oil;
        state.treasure = (state.treasure ?? 0) + MO5_CACHE.treasure;
        campaign.applyHero?.(false);
        stats.cache++;
        toast(LINES7.cache, 300);
        save();
      } },
    ],
  });

  // --- the objective line (TM-4 → the causeway → the ferry → the crossing → TM-5) ------------------------------------
  function objective() {
    if (W.stage !== 'done' || !W.farm?.met) return null;
    const C = W.crossing || {};
    if (C.tm5) return OBJECTIVES7.done;
    if (C.raft === 'east' || (C.crossings | 0) > 0) return OBJECTIVES7.tm5;
    if (o.crossOpen?.()) return OBJECTIVES7.cross;
    const [x, y] = heroMap();
    if (inR(ZONE_RECTS.M13, x, y, 4) || distTo(MILESTONE.stand) < 20) return OBJECTIVES7.ferry;
    if (G.reached || inR(ZONE_RECTS.M12, x, y) || inR(ZONE_RECTS.MO5, x, y)) return OBJECTIVES7.causeway;
    return null;
  }
  if (prologue) {
    const prev = prologue.objectiveHook;
    prologue.objectiveHook = () => objective() || (prev ? prev() : null);
  }

  const api = {
    G,
    R,
    stats,
    objective,
    get rider() {
      return R.rider;
    },
    /** QA: the hero hidden from ME-R4 here? (the Rider's ditch hook) */
    hidingAt: (x, y) => inDitch(x, y) || inMo5Reeds(x, y),
    /** QA: start the passes now (misty dusk is not required). */
    async qaRider() {
      G.rider4 = null;
      return spawnRider();
    },
    async onReset(reason) {
      // (a rest / a faint / a wait: the passes start over the next misty dusk unless they were done)
      despawnRider();
      void reason;
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      if (R.firstFrame < 0) R.firstFrame = frame;
      const [x, y] = heroMap();
      const late = frame - R.firstFrame >= 180; // (the load caption first: W-65 TOAST_HOLD)
      if (W.stage === 'done' && late) {
        if (!G.reached && (inR(ZONE_RECTS.M12, x, y) && x > 1104)) {
          G.reached = true;
          toast(LINES7.causeway, 300);
          save();
        }
        if (!G.mo5 && inR(ZONE_RECTS.MO5, x, y) && y > 386) {
          G.mo5 = true;
          toast(LINES7.mo5, 280);
          save();
        }
        if (!R.milestoneSaid && distTo(MILESTONE.stand) < 4) {
          R.milestoneSaid = true;
          if (!W.ferry?.intro) toast(PROMPTS7.milestone, 240);
        }
      }
      if (frame % 20 === 0) {
        if (!R.rider && riderWanted() && inR(PASS.trigger, x, y)) spawnRider();
        if (R.rider && !R.rider.fighter?.alive && G.rider4 == null) riderDone('defeated');
        if (R.rider && G.rider4 && (R.rider.dither ?? 0) >= 1) despawnRider();
      }
      if (R.rider && hf.crouching && (inDitch(x, y) || inMo5Reeds(x, y))) stats.hidden++;
      if (consumed) {
        inter.hide();
        return false;
      }
      return inter.step(intent, false);
    },
    debug: () => ({ G: { ...G }, rider: R.rider ? { id: R.rider.id, alive: !!R.rider.fighter?.alive, mode: R.rider.brain?.rd?.mode || null } : null, passes: R.passes, objective: objective(), stats: { ...stats }, cross: CROSS.maxSeconds }),
    dispose() {
      for (const off of offs) off?.();
      despawnRider();
      inter.hide();
    },
  };
  return api;
}
