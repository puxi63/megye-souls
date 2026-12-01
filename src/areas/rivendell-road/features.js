// W-52a: the road's interactions and rules (TERV-2 7.4–7.5): the fires TV-1 / TV-2 (lit → K7 / K8 crossed, rest,
// travel), the lore cards (the elf-mark on the parapet, the two dead travellers, the three stone trolls), the ropes
// (VT-1 down to the ledge under the Bridge and back up; RZ-1 from the tower's stair down to the shelf above the
// clearing — one-way), RZ-3 (two heavy blows fell the dead tree over the gully), the loot spots (VT-1, VT-2 behind
// the crawl, the troll's hoard in the cellar — once its owner is dead), the Mitheithel's current (a hero in the gorge's
// water is swept to the western bank), the fall damage (TERV 4.3: 4–10 m 0.8 × max HP × (h − 4) / 6, over 10 m
// lethal), the lookout at the cliff path's end (K9), the XP pile of a faint on this map, and the main objective (W-63).
// Every prompt is a `{interact}` template (the current device's glyph — the pad's Y).
import * as S from '../../progression/state.js';
import { recoverPile } from '../../progression/death.js';
import { rl } from '../../progression/roguelite.js';
import { nextGate, setGate } from '../../progression/gates.js';
import { ROGUELITE_TEXT as RT } from '../../data/strings.hu.js';
import { startDeath } from '../../combat/actions.js';
import { AREA_ID, FIRES, GORGE, LINES, LINES_FORD, LOOT, P, PENDING_HU, STEPS, zoneAt } from './data.js';

/** Fall damage (TERV 4.3) of a landing from h metres: 0 below 4 m, lethal above 10 m. */
export function fallDamage(h, hpMax) {
  if (!(h > 4)) return 0;
  if (h > 10) return Infinity;
  return hpMax * 0.8 * ((h - 4) / 6);
}

export function createFeatures(ctx, o) {
  const { hero, campaign, text, hud, road, groundY, mapGround, toWorld, yawOfHeading, structures, restAndReset, moveHero, time } = o;
  const state = campaign.state;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const R = { prompt: null, hint: null, hitKey: null, fall: -1, swept: 0, fallChecked: -1, lookout: false, sweepTo: null };
  const stats = { lit: 0, rests: 0, ropes: 0, rz1: 0, rz3Hits: 0, rz3Light: 0, loot: 0, cards: 0, swept: 0, falls: 0, fallDeaths: 0, piles: 0 };
  const lit = (id) => state.world.litFires.includes(id);
  // W-59: a record that looted VT-2 / the hoard before the blades existed (the W-52a save flags): the weapon now, once
  for (const id of Object.keys(PENDING_HU)) {
    if (road.got[id] && !state.owned.includes(id) && S.giveLoot(state, { id, n: 1 }).ok) setTimeout(() => toast(`${PENDING_HU[id]} — a felszerelésed közé került.`), ctx.qa ? 0 : 2500);
  }
  /** A gate of the road crossed (its banner, xp) and the current gate moved on to the next one of the road (K7 → K8 → K9 → SET). */
  function advance(id) {
    campaign.crossGate(id);
    const n = nextGate(id);
    if (n && rl(state).gate === id) setGate(state, n.id);
  }

  // ------------------------------------------------------------------------------------------ the fires
  const fireFx = {};
  for (const F of Object.values(FIRES)) {
    if (F.stone) continue; // W-52b: TV-3 is a white stone, no fire
    const [x, y] = F.fire;
    fireFx[F.id] = o.atmos.fires?.add({ position: [x, mapGround(x, y) + 0.18, -y], kind: 'campfire', lit: lit(F.id) }) || null;
  }
  function lightFire(id) {
    const F = FIRES[id];
    if (!lit(id)) {
      state.world.litFires.push(id);
      stats.lit++;
      fireFx[id]?.setLit(true);
      ctx.bus.emit('progression:lantern', { fire: id, lit: true });
      if (F.gate) advance(F.gate);
      hud?.banner?.(F.stone ? LINES_FORD.stoneTitle : LINES.litTitle, true, 'big');
      if (!F.stone) toast(id === 'TV-1' ? LINES.lit1 : id === 'TV-4' ? LINES_FORD.tv4Light : LINES.lit2, 300);
    }
    state.world.lastFire = id;
    save();
  }

  // ------------------------------------------------------------------------------------------ loot
  function giveLoot(key) {
    const L = LOOT[key];
    const got = [];
    for (const [id, n] of L.items) {
      const r = S.giveLoot(state, { id, n });
      if (r.ok) got.push(n > 1 ? `${r.hu} ×${n}` : r.hu);
    }
    if (L.treasure) {
      state.treasure += L.treasure;
      got.push(`kincs ${L.treasure}`);
    }
    road.got[key] = true;
    if (L.pending) {
      // W-59: the blade is a real weapon now (the flag stays: it marks the spot as looted)
      road.got[L.pending] = true;
      const r = S.giveLoot(state, { id: L.pending, n: 1 });
      got.push(r.ok ? r.hu : PENDING_HU[L.pending]);
    }
    stats.loot++;
    campaign.applyHero?.(false);
    save();
    toast(got.join(', '), 360);
    ctx.bus.emit('road:loot', { key });
  }
  const card = (key, title, body) => {
    road.seen[key] = true;
    stats.cards++;
    text.story(title, body);
    save();
  };

  // ------------------------------------------------------------------------------------------ the interactions
  const C = P.cave;
  const inters = [
    ...Object.values(FIRES).map((F) => ({
      // W-52b: TV-3 a white stone (a rest point, no fire); TV-4 only after the set-piece (F.after: 'flood')
      id: `fire-${F.id}`, at: F.stand.at, r: 2.6, prompt: () => (F.after && !road.flood?.done ? LINES_FORD.tv4Shut : F.stone ? LINES_FORD.stonePrompt : lit(F.id) ? LINES.rest : LINES.light), when: () => hf.alive,
      use() {
        if (F.after && !road.flood?.done) {
          toast(LINES_FORD.tv4Shut, 200);
          return;
        }
        lightFire(F.id);
        stats.rests++;
        time.onRest();
        restAndReset('rest');
      },
    })),
    { id: 'mark', at: P.mark, r: 1.8, prompt: LINES.markPrompt, when: () => true, use: () => card('mark', LINES.markTitle, LINES.markBody) },
    ...P.dead.map((at, i) => ({ id: `dead${i}`, at, r: 2.0, prompt: LINES.deadPrompt, when: () => true, use: () => card(`dead${i}`, LINES.deadTitle, LINES.deadBody[i]) })),
    { id: 'trolls', at: [P.statues.c[0], P.statues.c[1] - 3.2], r: 2.6, prompt: LINES.trollsPrompt, when: () => true, use: () => card('trolls', LINES.trollsTitle, LINES.trollsBody) },
    // VT-1: the rope from the deck down to the ledge (10 m) and back up
    { id: 'vt1-down', at: P.vt1.top, r: 1.5, prompt: LINES.ropeDown, when: () => hf.alive && hero.actor.y > P.bridge.deck - 1, use() {
      stats.ropes++;
      const w = toWorld(...P.vt1.land);
      moveHero(w.X, w.Z, yawOfHeading(270));
    } },
    { id: 'vt1-up', at: P.vt1.land, r: 1.6, prompt: LINES.ropeUp, when: () => hf.alive && hero.actor.y < P.bridge.deck - 5, use() {
      stats.ropes++;
      const w = toWorld(P.vt1.top[0], P.vt1.top[1] + 0.6);
      moveHero(w.X, w.Z, yawOfHeading(90), 450, P.bridge.deck);
    } },
    { id: 'vt1-loot', at: P.vt1.loot, r: 1.7, prompt: LINES.lootPrompt, when: () => !road.got.vt1, use: () => giveLoot('vt1') },
    // VT-2: the chamber behind the crawl
    { id: 'vt2-loot', at: P.vt2.loot, r: 1.6, prompt: LINES.lootPrompt, when: () => !road.got.vt2, use: () => giveLoot('vt2') },
    // RZ-1: the rope at the tower's stair down to the shelf above the clearing (always from the top)
    { id: 'rz1', at: P.rz1.top, r: 2.2, prompt: LINES.rz1Prompt, when: () => hf.alive && hero.actor.y > P.tower.plateau.h - 1, use() {
      stats.rz1++;
      road.rz1 = true;
      save();
      const w = toWorld(...P.rz1.land);
      moveHero(w.X, w.Z, yawOfHeading(170), 650).then(() => toast(LINES.rz1Done, 300));
      ctx.bus.emit('road:shortcut', { id: 'RZ-1' });
    } },
    // the troll's hoard in the cellar (VE-14's): only once its owner is dead
    { id: 'hoard', at: P.tower.hoard, r: 1.9, prompt: () => (road.tower.slain ? LINES.hoardPrompt : LINES.hoardGuarded), when: () => !road.got.hoard && hero.actor.y < P.tower.cellar.under, use() {
      if (!road.tower.slain) {
        toast(LINES.hoardGuarded, 200);
        return;
      }
      giveLoot('hoard');
    } },
  ];
  const atOf = (it) => (typeof it.at === 'function' ? it.at() : it.at);
  const promptOf = (it) => (typeof it.prompt === 'function' ? it.prompt() : it.prompt);
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const p = atOf(it);
      const d = distTo(p);
      if (d > it.r || d >= bd) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  function showPrompt(it) {
    const want = it ? promptOf(it) : null;
    if (want === R.prompt) return;
    if (want) text.show('hint', want);
    else if (R.prompt && text.slots?.hint?.text === R.prompt) text.hide('hint');
    R.prompt = want;
  }

  // ------------------------------------------------------------------------------------------ RZ-3
  const Z = P.rz3;
  const G0 = P.gully;
  const northOfGully = (x, y) => y > G0.y + 1;
  const rz3Side = () => {
    const [x, y] = heroMap();
    return northOfGully(x, y) && Math.hypot(x - Z.foot[0], y - Z.foot[1]) <= Z.hitR + 0.6;
  };
  const rz3Far = () => {
    const [x, y] = heroMap();
    return !northOfGully(x, y) && Math.hypot(x - Z.far[0], y - Z.far[1]) <= 6;
  };
  function stepRz3(frame) {
    const T = structures.rz3;
    if (R.fall >= 0) {
      const k = Math.min(1, (frame - R.fall) / 100);
      T.placeSnag(0.07 + (T.fallAngle - 0.07) * k * k);
      if (k >= 1) {
        R.fall = -1;
        T.snagCollider(true);
        toast(LINES.rz3Fell, 320);
        ctx.bus.emit('road:shortcut', { id: 'RZ-3' });
      }
      return;
    }
    if (road.rz3.felled) return;
    const a = hf.act;
    const live = !!a && a.kind === 'attack' && !a.charging && a.t >= a.S && a.t < a.activeEnd;
    if (!live) {
      R.hitKey = null;
      return;
    }
    if (R.hitKey || !rz3Side()) return;
    const fx = Math.sin(hero.actor.yaw);
    const fz = Math.cos(hero.actor.yaw);
    const dx = Z.foot[0] - hero.actor.x;
    const dz = -Z.foot[1] - hero.actor.z;
    const d = Math.hypot(dx, dz) || 1;
    if ((dx * fx + dz * fz) / d < 0.35) return;
    R.hitKey = 'blow';
    const heavy = a.name === 'heavy' || a.name === 'charged' || /heavy|charged|jump/.test(a.name || '');
    if (!heavy) {
      stats.rz3Light++;
      toast(LINES.rz3Light, 160);
      return;
    }
    stats.rz3Hits++;
    road.rz3.hits = (road.rz3.hits | 0) + 1;
    ctx.bus.emit('road:rz3Hit', { n: road.rz3.hits, frame });
    if (road.rz3.hits >= Z.hits) {
      road.rz3.felled = true;
      R.fall = frame;
      T.removeCol();
    } else {
      T.placeSnag(0.07);
      toast(LINES.rz3Hit, 200);
    }
    save();
  }
  function rz3Hint() {
    const want = !road.rz3.felled && R.fall < 0 ? (rz3Side() ? LINES.rz3Near : rz3Far() ? LINES.rz3Far : null) : null;
    if (want === R.hint) return;
    if (want && !R.prompt) text.show('hint', want);
    else if (R.hint && text.slots?.hint?.text === R.hint) text.hide('hint');
    R.hint = want;
  }

  // ------------------------------------------------------------------------------------------ the gorge's water, the falls
  const gorgeX = (y) => {
    const pts = GORGE.pts;
    for (let k = 0; k + 1 < pts.length; k++) if (y >= pts[k][1] && y <= pts[k + 1][1]) return pts[k][0] + ((pts[k + 1][0] - pts[k][0]) * (y - pts[k][1])) / (pts[k + 1][1] - pts[k][1]);
    return 100;
  };
  function stepWater(frame) {
    if (!hf.alive || R.swept > frame) return;
    const [x, y] = heroMap();
    if (Math.abs(x - gorgeX(y)) > 20.3 || hero.actor.y > P.bridge.water + 0.4) return;
    // on the VT-1 ledge he is dry
    const V = P.vt1.shelf;
    if (Math.abs(x - V.c[0]) <= V.half[0] + 0.3 && Math.abs(y - V.c[1]) <= V.half[1] + 0.3) return;
    stats.swept++;
    R.swept = frame + 240;
    toast(LINES.swept, 260);
    hf.hp = Math.max(1, hf.hp - hf.hpMax * 0.25);
    // (the western bank is a few tiles away and always streamed in with the gorge: an immediate move, no fade)
    R.sweepTo = { w: toWorld(66, 318), until: frame + 20 };
  }
  /** The sweep's landing on the bank, held for a few frames (a teleport inside the step can be undone by the frame's physics write-back). */
  function stepSweep(frame) {
    const S = R.sweepTo;
    if (!S) return;
    if (frame > S.until) {
      R.sweepTo = null;
      return;
    }
    if (Math.hypot(hero.actor.x - S.w.X, hero.actor.z - S.w.Z) > 1.5) {
      hero.teleport(S.w.X, S.w.Z, yawOfHeading(90));
      o.snap?.();
    }
  }
  function stepFall(frame) {
    const b = hf.body;
    if (!b || !hf.alive || !b.landed || R.fallChecked === frame) return;
    R.fallChecked = frame;
    const h = b.fallHeight || 0;
    if (h <= 4) return;
    stats.falls++;
    const dmg = fallDamage(h, hf.hpMax);
    if (dmg === Infinity || dmg >= hf.hp) {
      stats.fallDeaths++;
      toast(LINES.fallDeath, 200);
      hf.hp = 0;
      startDeath(hf, frame);
    } else hf.hp -= dmg;
    ctx.bus.emit('road:fall', { h: +h.toFixed(2), dmg: dmg === Infinity ? 'lethal' : Math.round(dmg) });
  }

  // ------------------------------------------------------------------------------------------ the pile of a faint here
  const pileWorld = () => {
    const d = state.world.drop;
    return d && d.area === AREA_ID ? { X: d.x, Y: d.h, Z: -d.y } : null;
  };
  const syncPile = () => campaign.entities?.pile?.place(pileWorld());
  /** After the campaign's faint (it books the pile as the Shire's): the pile is this map's. */
  function onFaint(frame) {
    const r = campaign.onFaint(frame);
    const d = state.world.drop;
    if (d && d.area === 'shire') d.area = AREA_ID;
    stats.piles += d ? 1 : 0;
    save();
    syncPile();
    return r;
  }
  function nearPile() {
    const pw = pileWorld();
    if (!pw || !hf.alive) return false;
    return Math.hypot(pw.X - hero.actor.x, pw.Z - hero.actor.z) <= 1.8 && Math.abs(pw.Y - hero.actor.y) < 1.6;
  }

  // ------------------------------------------------------------------------------------------ the objective (W-63)
  const flags = () => ({ lit: state.world.litFires, reached: road.reached, road });
  const stepOf = () => STEPS.find((s) => !s.done(flags())) || STEPS[STEPS.length - 1];
  function objective() {
    const s = stepOf();
    const w = toWorld(...s.target);
    return { id: s.id, step: s.id, x: w.X, z: w.Z, label: s.line };
  }

  // ------------------------------------------------------------------------------------------ zones reached, the lookout
  function stepReach(frame) {
    if (frame % 15) return;
    const [x, y] = heroMap();
    const z = zoneAt(x, y);
    if (z && !road.reached[z]) {
      road.reached[z] = true;
      save();
      ctx.bus.emit('road:zone', { zone: z });
    }
    if (!road.reached.lookout && Math.hypot(x - P.lookout.c[0], y - P.lookout.c[1]) < 10) {
      road.reached.lookout = true;
      advance('k9');
      text.story('A perem vége', LINES.lookout);
      save();
    }
  }

  return {
    stats,
    R,
    inters,
    fireFx,
    lightFire,
    advance,
    giveLoot,
    objective,
    stepOf,
    onFaint,
    syncPile,
    pileWorld,
    /** Every step after the campaign's: the interact (returns true when it consumed it). */
    step(frame, intent, used) {
      stepRz3(frame);
      stepWater(frame);
      stepSweep(frame);
      stepFall(frame);
      stepReach(frame);
      if (used) {
        showPrompt(null);
        return false;
      }
      // the pile of a faint on this map
      if (nearPile()) {
        showPrompt({ prompt: `{interact} ${RT.pilePrompt(state.world.drop.xp)}` });
        if (intent?.cmd.interact) {
          const xp = recoverPile(state);
          if (xp) toast(RT.pileBack(xp));
          syncPile();
          save();
        }
        return true;
      }
      const it = nearest();
      showPrompt(it);
      if (!it) rz3Hint();
      if (it && intent?.cmd.interact) {
        it.use();
        showPrompt(null);
        return true;
      }
      return false;
    },
    debug: () => ({ lit: [...state.world.litFires], got: { ...road.got }, seen: { ...road.seen }, rz1: road.rz1, rz3: { ...road.rz3 }, tower: { ...road.tower }, grey: road.grey, reached: { ...road.reached }, gate: rl(state).gate, step: stepOf().id }),
    dispose() {
      showPrompt(null);
    },
  };
}
