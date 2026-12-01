// W-40e: the Shire's fifth part, M09 — the Stock road and Stock (Tuskó [ellenőrizendő]), the Golden Perch (Arany
// Sügér: TM-2b at its hearth, the landlord's errand, MO4 the cellar with MT-5), the toll bridge over the Stock-brook
// with the tollman Ú-11 (W-41e: bindMini / miniGone / payToll), his two cudgel men and three archers on the far bank
// (3.6 ME-09…ME-11). TERV-2 2.2 row 7, 3.3 M09, 3.6, 3.7 TM-2b / MT-5, 3.8 the M09 / MO4 loot, 4.2 the M09 row. The data:
// stock-data.js (the generator tools/shire/gen-stock.mjs reads the same). It owns:
//   - the brook below W-40d's gully and the Marish ditches as W-35 water (stock-water.json); ctx.waterAt extended;
//   - the toll bridge: a plank deck across the brook (ramps, colliders), its parapets as 14 breakable segments (one
//     merged mesh rebuilt on a break — the kit-static material, no new program), the W-41e arena (rails, breakRail,
//     fallPoint, waterAt, passed, archers, guards); the band by day (the tollman, 2 cudgels, 3 archers) / by night (the
//     tollman, 1 cudgel) round the bridge; the toll prompt ({interact}: 30 treasure → world.flags.tollPaid); his defeat
//     saved at once (the 'mini:fight' defeated event); the guaranteed archer's arrows (ME-11; the bow is W-17e's);
//   - the Golden Perch: W-40g — its door leads (a short fade, inns.js) into the buried taproom (inns-data.js): TM-2b at
//     the hearth inside (the first {interact} lights it; then rest / travel), the landlord behind his bar (wants 3 lamp
//     oil back → the cellar key; otherwise his SHOP [értelmezés]: merchant.js with inns-data.js PERCH_SHOP), the door
//     back out; MO4's hatch outside → MT-5 ("a legjobb sör" ×3 — items.bestBeer, a counter until W-59 — and the Took
//     signet ring);
//   - the area's objective line for M09–M11 (reads the Marish's and the farm's records).
// SAVE (additive, no version bump): state.world.shire.stock = newStock(); TM-2b in world.litFires; world.flags.tollPaid
// (W-41e's); items.bestBeer, items.arrows; the ring through state.js giveLoot; W-40g: stock.shop { id: bought }.
import { bindMini, miniGone } from '../../actors/minis/encounter.js';
import { loadEnemyType } from '../../actors/spawn.js';
import { payToll, tollOpen } from '../../actors/ai/tollman.js';
import { addHerb } from '../../progression/roguelite.js';
import * as S from '../../progression/state.js';
import { INNS, LINES6, PERCH_IN, PERCH_SHOP, PROMPTS6 } from './inns-data.js';
import { createShop } from './merchant.js';
import { storyIdx } from './time-story.js';
import {
  BROOK, ditchAt, inFarm, LINES5, MO4, newStock, OBJECTIVES5, PERCH, polyline, PROMPTS5, ROAD, TM2B, TOLL, VILLAGE, ZONE_RECTS,
} from './stock-data.js';
import { boxCollider, boxesMesh, createInteractions, frameOf, pushBox } from './marish-lib.js';

const WATER_URL = 'assets/world/shire/stock-water.json';
const COL = Object.freeze({ plank: '#7a6448', plankDark: '#66523a', rail: '#5e4a34', post: '#4a3828', hatch: '#4e3c2a', iron: '#3a3632' });

export async function createStock(ctx, o) {
  const { scene, kit, actors, hero, campaign, text, hud, atmos, groundY, mapGround, toWorld, yawOfHeading, prologue, phys } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.stock && typeof W.stock === 'object' ? W.stock : (W.stock = newStock());
  for (const [k, v] of Object.entries(newStock())) if (!(k in G)) G[k] = v;
  if (!Array.isArray(G.dead)) G.dead = [];
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const posW = (p) => toWorld(p[0], p[1]);
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const ts = o.timeStory || null;
  const story = () => ts?.story || 'day';
  const nightNow = () => (ts ? ts.isNight() : (atmos.time.weights?.night ?? 0) >= 0.5);
  const lit = (id) => state.world.litFires.includes(id);
  const R = { frame: 0, bandMode: null, lastBand: 0, dead: new Set(G.dead), rebuilt: 0, firstFrame: -1 };
  // W-65 (the W-63 leftover): the zone-entry toasts wait a little after the load — the load caption ("Újra az Arany
  // Sügérben.", 160 f) is shown in the first frame and must not be overwritten at once
  const TOAST_HOLD = 180;
  const stats = { used: 0, bandSpawns: 0, breaks: 0, falls: 0, tolls: 0, rests: 0, oil: 0 };

  // --- the waters: the brook below the gully and the Marish ditches; ctx.waterAt (torches, hound trails) -----------
  const brookPl = polyline(BROOK.points);
  const waterBodies = [];
  try {
    const wj = await ctx.assets.json(WATER_URL);
    for (const b of wj.bodies || []) waterBodies.push(atmos.water.add({ name: b.name, path: b.path.map(([x, y]) => [x, -y]), width: b.width, level: b.level, flow: b.flow, palette: 'shire' }));
  } catch (err) {
    console.warn('shire: the Stock-brook / Marish water was not loaded', err);
  }
  /** On the toll deck (map point; the deck's footprint). */
  const onDeck = (x, y) => {
    const [a, b] = deckF.local(x, y);
    return Math.abs(a) <= TOLL.length / 2 + 0.2 && Math.abs(b) <= TOLL.width / 2 + 0.2;
  };
  /** In the brook's water (map point; not under / on the deck — the arena's rule). */
  const brookWet = (x, y) => brookPl.nearest(x, y).d <= BROOK.waterWidth / 2 + 0.3 && !onDeck(x, y);
  const prevWaterAt = ctx.waterAt;
  ctx.waterAt = (X, Z) => {
    const x = X;
    const y = -Z;
    if (brookWet(x, y) || ditchAt(x, y)) return true;
    return prevWaterAt ? prevWaterAt(X, Z) : false;
  };

  // --- the toll bridge -------------------------------------------------------------------------------------------------
  // the deck's height: the highest ground under its footprint + the lift (W-41e proto: 0.75 m)
  let top = -Infinity;
  for (let a = -TOLL.length / 2; a <= TOLL.length / 2 + 1e-6; a += 1) {
    for (let b = -TOLL.width / 2; b <= TOLL.width / 2 + 1e-6; b += 1) {
      const x = TOLL.c[0] + TOLL.axis[0] * a + TOLL.along[0] * b;
      const y = TOLL.c[1] + TOLL.axis[1] * a + TOLL.along[1] * b;
      top = Math.max(top, mapGround(x, y));
    }
  }
  const deckY = top + TOLL.lift;
  const deckF = frameOf([TOLL.c[0], TOLL.c[1], deckY], TOLL.axis, TOLL.along);
  const L2 = TOLL.length / 2;
  const W2 = TOLL.width / 2;
  const deckBoxes = { pos: [], col: [] };
  pushBox(deckF, deckBoxes, [0, -0.15, 0], [L2, 0.15, W2], COL.plank);
  for (let i = 0; i < 9; i++) pushBox(deckF, deckBoxes, [-L2 + 0.8 + i * 1.55, -0.02, 0], [0.06, 0.03, W2 - 0.05], COL.plankDark);
  // the piers in the brook (two trestles)
  for (const a of [-L2 * 0.45, L2 * 0.45]) for (const b of [-W2 + 0.4, W2 - 0.4]) pushBox(deckF, deckBoxes, [a, -2.4, b], [0.16, 2.3, 0.16], COL.post);
  const colliders = [boxCollider(phys, deckF, [0, -0.15, 0], [L2, 0.15, W2], 'shire-toll-deck')];
  // the ramps (each end: the deck down to the ground 2.6 m beyond)
  for (const sgn of [-1, 1]) {
    const ea = sgn * (L2 + TOLL.ramp);
    const ex = TOLL.c[0] + TOLL.axis[0] * ea;
    const ey = TOLL.c[1] + TOLL.axis[1] * ea;
    const drop = deckY - (mapGround(ex, ey) - 0.05);
    const tilt = -drop / TOLL.ramp; // (sheared along a, written as local b of a frame turned 90°)
    const rF = frameOf([TOLL.c[0] + TOLL.axis[0] * sgn * L2, TOLL.c[1] + TOLL.axis[1] * sgn * L2, deckY], TOLL.along.map((v) => -v * sgn), TOLL.axis.map((v) => v * sgn));
    pushBox(rF, deckBoxes, [0, -0.15 - drop / 2, TOLL.ramp / 2], [W2, 0.15, TOLL.ramp / 2], COL.plankDark, { tilt });
    colliders.push(boxCollider(phys, rF, [0, -0.15 - drop / 2, TOLL.ramp / 2], [W2, 0.15, TOLL.ramp / 2], 'shire-toll-ramp', { tilt }));
  }
  const deckMesh = boxesMesh(kit, scene, deckBoxes, 'shire-toll-deck');
  // the parapets: 7 segments a side (each its own collider), drawn as one merged mesh rebuilt on a break
  const SEG = TOLL.length / TOLL.segs;
  const segs = [];
  for (const side of [-1, 1]) {
    const b = side * (W2 - 0.11);
    for (let i = 0; i < TOLL.segs; i++) {
      const a = -L2 + SEG * (i + 0.5);
      segs.push({ side, i, a, b, broken: false, col: boxCollider(phys, deckF, [a, 0.45, b], [SEG / 2, 0.45, 0.11], 'shire-toll-rail') });
    }
  }
  let railMesh = null;
  function buildRails() {
    const out = { pos: [], col: [] };
    for (const s of segs) {
      if (s.broken) continue;
      pushBox(deckF, out, [s.a, 0.86, s.b], [SEG / 2 - 0.02, 0.05, 0.09], COL.rail);
      pushBox(deckF, out, [s.a, 0.46, s.b], [SEG / 2 - 0.02, 0.04, 0.06], COL.rail);
      pushBox(deckF, out, [s.a - SEG / 2 + 0.1, 0.45, s.b], [0.08, 0.45, 0.08], COL.post);
    }
    if (railMesh) {
      railMesh.geometry.dispose();
      railMesh.removeFromParent();
    }
    railMesh = out.pos.length ? boxesMesh(kit, scene, out, 'shire-toll-rails') : null;
    R.rebuilt++;
  }
  buildRails();
  const toW = (a, b) => {
    const [X, , Z] = deckF.world(a, 0, b);
    return { x: X, z: Z };
  };
  const breaks = [];
  const arena = {
    deckY,
    rails: [-1, 1].map((side) => ({ side, a: toW(-L2, side * (W2 - 0.11)), b: toW(L2, side * (W2 - 0.11)) })),
    segs,
    breaks,
    archers: [],
    guards: [],
    /** The tollman's blow on the parapet at t along it: that segment (or the nearest whole one) breaks. */
    breakRail(rail, t) {
      const i0 = Math.max(0, Math.min(TOLL.segs - 1, Math.floor(Math.max(0, Math.min(0.999, t)) * TOLL.segs)));
      const list = segs.filter((s) => s.side === rail.side && !s.broken).sort((a, b) => Math.abs(a.i - i0) - Math.abs(b.i - i0));
      const s = list[0];
      if (!s) return null;
      s.broken = true;
      phys.statics.remove(s.col);
      s.col = null;
      buildRails();
      const p = ctx.feel?.particles;
      const w = toW(s.a, s.b);
      if (p) {
        p.now = (ctx.combat?.frame ?? 0) + 1;
        for (let j = 0; j < 4; j++) p.burst('crumble', w.x, deckY + 0.5, w.z, 0, 0.4, 0, 1);
      }
      stats.breaks++;
      const br = { x: w.x, z: w.z, side: s.side, seg: s.i };
      breaks.push(br);
      return br;
    },
    /** Through the breach into the brook beside the bridge (out over the water along the brook). */
    fallPoint(br) {
      stats.falls++;
      const s = segs.find((q) => q.side === br.side && q.i === br.seg);
      const w = toW(Math.max(-1.0, Math.min(1.0, s ? s.a : 0)), br.side * (W2 + 1.6));
      return { x: w.x, z: w.z, yaw: hero.actor.yaw };
    },
    waterAt: (x, z) => brookWet(x, -z),
    /** The hero got past him towards the far (Marish) bank without paying — on the deck or wading by it. */
    passed(h, e) {
      const [ah, bh] = deckF.local(h.actor.x, -h.actor.z);
      const [ae] = deckF.local(e.fighter.actor.x, -e.fighter.actor.z);
      return ah > ae + 0.8 && Math.abs(bh) < TOLL.passR;
    },
  };
  ctx.miniArenas = { ...(ctx.miniArenas || {}), tollman: arena };
  function mendRails() {
    for (const s of segs) {
      if (!s.broken) continue;
      s.broken = false;
      s.col = boxCollider(phys, deckF, [s.a, 0.45, s.b], [SEG / 2, 0.45, 0.11], 'shire-toll-rail');
    }
    breaks.length = 0;
    buildRails();
  }

  // --- the band ---------------------------------------------------------------------------------------------------
  let tollDef = null;
  try {
    tollDef = (await loadEnemyType(ctx, 'tollman')).def;
  } catch (err) {
    console.warn('shire: the tollman type was not loaded', err);
  }
  const tollGone = () => G.toll === 'done' || (tollDef ? miniGone(state, tollDef) : false);
  const band = new Map();
  let enc = null;
  const BAND = (night) => [
    ['U-11', 'tollman', TOLL.tollman, TOLL.heading + 180, 'p-h4'],
    ['ME-09', 'drover-club', TOLL.guards[0], TOLL.heading + 150, 'p-h4'],
    ...(night ? [] : [
      ['ME-10', 'drover-club', TOLL.guards[1], TOLL.heading + 210, 'p-h4'],
      ['ME-11', 'drover-archer', TOLL.archers[0], TOLL.heading + 180, 'p-h4-far'],
      ['ME-11b', 'drover-archer', TOLL.archers[1], TOLL.heading + 180, 'p-h4-far'],
      ['ME-11c', 'drover-archer', TOLL.archers[2], TOLL.heading + 180, 'p-h4-far'],
    ]),
  ];
  function despawnBand() {
    enc?.dispose?.();
    enc = null;
    for (const e of band.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    band.clear();
    arena.archers = [];
    arena.guards = [];
  }
  async function spawnBand() {
    despawnBand();
    if (Q.get('toll') === '0') return;
    const night = nightNow();
    stats.bandSpawns++;
    const gone = tollGone();
    for (const [id, type, at, hd, bandId] of BAND(night)) {
      if (R.dead.has(id)) continue;
      if (gone && id === 'U-11') continue;
      const w = posW(at);
      try {
        const opts = { x: w.X, z: w.Z, yaw: yawOfHeading(hd), band: bandId, pack: bandId };
        if (type === 'tollman') Object.assign(opts, { arena, paid: !!state.world.flags?.tollPaid });
        const e = await actors.spawnEnemy(type, opts);
        e.shireId = id;
        e.popGroup = night ? 'M09-n2' : 'M09-d1';
        e.shireGate = 'k5';
        band.set(id, e);
        if (type === 'tollman') {
          if (e.brain?.mini?.paid) e.brain.pay?.(R.frame);
          enc = bindMini(ctx, e, { state, name: 'a hídvámos', getHero: () => hf, banner: (t, g, k) => hud?.banner?.(t, g, k) });
        } else if (bandId === 'p-h4-far') {
          if (e.brain && !gone) e.brain.passive = true; // (held until his toll cry; with him gone they fight as a band)
          arena.archers.push(e);
        } else arena.guards.push(e);
      } catch (err) {
        console.warn(`shire: ${id} (${type}) was not spawned`, err);
      }
    }
  }
  const offMini = ctx.bus.on('mini:fight', (e) => {
    if (e.phase !== 'defeated' || !tollDef?.mini || e.id !== tollDef.mini.id) return;
    G.toll = 'done';
    setTimeout(() => toast(LINES5.tollDone, 260), ctx.qa ? 20 : 2400);
    save();
  });
  const offCue = ctx.bus.on('mini:cue', (c) => {
    if (c.mini === 'tollman' && c.cue === 'provoked' && G.toll !== 'done') G.toll = 'fought';
  });
  const bandAlive = () => [...band.values()].some((e) => e.fighter?.alive);
  function stepBand(frame) {
    if (frame - R.lastBand < 30) return;
    R.lastBand = frame;
    const d = distTo(TOLL.c);
    const allDead = BAND(nightNow()).every(([id]) => R.dead.has(id) || (id === 'U-11' && tollGone()));
    const want = W.stage === 'done' && d < 110 && !allDead && Q.get('toll') !== '0';
    const engaged = [...band.values()].some((e) => e.fighter?.alive && e.brain?.state && e.brain.state !== 'idle');
    if (want && !band.size && R.bandMode !== 'busy') {
      R.bandMode = 'busy';
      spawnBand().finally(() => (R.bandMode = 'up'));
    } else if (band.size && !engaged && (d > 160 || !want)) {
      despawnBand();
      R.bandMode = null;
    }
  }

  // --- the Golden Perch: the landlord (W-40g: inside, behind his bar — inns.js), his shop, the cellar hatch -------------
  const inns = o.inns || null;
  const inPerch = () => inns?.inside() === 'perch';
  const keeper = inns?.landlord || null;
  // the landlord's line rotates with each visit to his counter: the shop's subtitle shows it
  let landlordLine = '';
  const shop = createShop(ctx, {
    doc: document,
    state,
    stock: PERCH_SHOP,
    bought: G.shop,
    id: 'shire-shop-perch',
    title: LINES6.shopTitle,
    sub: () => landlordLine || LINES6.shopSub,
    buy(row) {
      state.treasure -= row.price;
      if (row.kind === 'herb') addHerb(state, row.id, 1);
      else {
        const r = S.giveLoot(state, { id: row.id, n: row.pack || 1 });
        if (!r.ok) {
          state.treasure += row.price;
          return { ok: false, msg: r.reason === 'owned' ? 'Már megvan.' : '' };
        }
      }
      if (row.n != null) G.shop[row.id] = (G.shop[row.id] ?? 0) + 1;
      campaign.applyHero?.(false);
      save();
      ctx.bus.emit('shop:buy', { id: row.id, price: row.price, shop: 'perch' });
      return { ok: true };
    },
  });
  const hatchY = mapGround(PERCH.cellar[0], PERCH.cellar[1]);
  const hatchF = frameOf([PERCH.cellar[0], PERCH.cellar[1], hatchY], [0, 1], [-1, 0]); // (b: towards the inn's east wall)
  const hatchBoxes = { pos: [], col: [] };
  pushBox(hatchF, hatchBoxes, [0, 0.32, 0.2], [0.75, 0.05, 0.62], COL.hatch, { tilt: 0.45 });
  pushBox(hatchF, hatchBoxes, [0, 0.36, 0.2], [0.04, 0.06, 0.6], COL.iron, { tilt: 0.45 });
  pushBox(hatchF, hatchBoxes, [0, 0.1, -0.5], [0.85, 0.1, 0.12], '#7a7468');
  const hatchMesh = boxesMesh(kit, scene, hatchBoxes, 'shire-perch-cellar-hatch');

  // --- the interactions --------------------------------------------------------------------------------------------------
  const oilHave = () => state.items.lampOil ?? 0;
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      // W-40g: the door → the taproom (a short fade); inside: the hearth (TM-2b), the landlord / shop, the door out
      { id: 'perchDoor', at: TM2B.door, r: 3.0, prompt: PROMPTS6.perchEnter, when: () => hf.alive && W.stage === 'done' && !!inns && !inPerch() && !inns.moving, use() {
        inns.enter('perch');
      } },
      { id: 'perchExit', at: INNS.perch.doorIn, r: 1.6, prompt: PROMPTS6.perchLeave, when: () => hf.alive && inPerch() && !inns.moving, use() {
        inns.leave('perch');
      } },
      { id: 'perch', at: PERCH_IN.hearth, r: 2.4, prompt: () => (lit(TM2B.id) ? PROMPTS5.perch : PROMPTS6.perchHearthFirst), when: () => hf.alive && W.stage === 'done' && inPerch(), use() {
        if (!lit(TM2B.id)) {
          state.world.litFires.push(TM2B.id);
          G.perch = true;
          state.world.lastFire = TM2B.id;
          ctx.bus.emit('progression:lantern', { fire: TM2B.id, lit: true });
          text.story(LINES5.perchTitle, LINES5.perch, { frames: 420 });
          hud?.banner?.(LINES5.perchTitle, true, 'big');
          save();
          return;
        }
        state.world.lastFire = TM2B.id;
        stats.rests++;
        o.restAndReset('rest');
      } },
      { id: 'landlord', at: PERCH_IN.bar, r: 1.9, prompt: () => (!G.key && oilHave() > 0 ? PROMPTS6.oil : PROMPTS6.landlord), when: () => hf.alive && inPerch(), use() {
        if (!G.key && oilHave() > 0) {
          const give = Math.min(oilHave(), MO4.oilWanted - G.oilGiven);
          state.items.lampOil -= give;
          G.oilGiven += give;
          stats.oil += give;
          if (G.oilGiven >= MO4.oilWanted) {
            G.key = true;
            text.story(PERCH_TITLE, LINES5.oilDone, { frames: 420 });
          } else toast(LINES5.oilNeed(G.oilGiven, MO4.oilWanted), 300);
          save();
          return;
        }
        // (W-40g: his line in the shop's subtitle, then his wares)
        const n = G.talked | 0;
        G.talked = n + 1;
        landlordLine = LINES5.innkeeper[n % LINES5.innkeeper.length];
        shop.open();
        save();
      } },
      { id: 'cellarLocked', at: PERCH.cellar, r: 1.8, prompt: PROMPTS5.cellarLocked, when: () => !G.key && !G.cellar && !inPerch() },
      { id: 'cellar', at: PERCH.cellar, r: 1.8, prompt: PROMPTS5.cellar, when: () => G.key && !G.cellar && !inPerch(), use() {
        G.cellar = true;
        state.items.bestBeer = (state.items.bestBeer ?? 0) + MO4.beer; // (the item's effect is W-59's — a counter until then)
        S.giveLoot(state, { id: MO4.ring, n: 1 });
        campaign.applyHero?.(false);
        text.story(PERCH_TITLE, LINES5.cellar, { frames: 420 });
        save();
      } },
      { id: 'toll', at: () => (band.get('U-11') ? [band.get('U-11').actor.x, -band.get('U-11').actor.z] : TOLL.tollman), r: 6,
        prompt: () => PROMPTS5.toll.replace('{price}', String(tollDef?.toll?.price ?? 30)),
        when: () => !!band.get('U-11') && tollOpen(band.get('U-11'), hf),
        use() {
          const e = band.get('U-11');
          if (e && payToll(state, e, R.frame)) {
            G.toll = 'paid';
            stats.tolls++;
            toast(LINES5.tollPaid, 220);
            save();
          } else toast(LINES5.tollPoor, 180);
        } },
    ],
  });
  const PERCH_TITLE = LINES5.perchTitle;

  // --- the objective (M09–M11; the Marish's and the farm's records read here) -------------------------------------------
  const pastBrook = () => {
    const [x, y] = heroMap();
    return brookPl.nearest(x, y).side < 0 && x > 1060;
  };
  function objective() {
    if (W.stage !== 'done') return null;
    const we = W.woodyend || {};
    const F = W.farm || {};
    if (we.scene !== 'words' && !G.road) return null;
    if (we.scene === 'words' && story() === 'night2') return null; // (W-40d: rest at TM-3 first)
    if (!G.road && storyIdx(story()) < storyIdx('day2')) return null;
    if (F.met) return OBJECTIVES5.next;
    if (F.reached || inFarm(...heroMap(), 12)) return OBJECTIVES5.farm;
    if (W.marish?.reached || pastBrook()) return OBJECTIVES5.marish;
    if (G.stock || distTo(TOLL.c) < 60) return G.toll === 'paid' || G.toll === 'done' ? OBJECTIVES5.marish : OBJECTIVES5.toll;
    return OBJECTIVES5.road;
  }
  if (prologue) {
    const prev = prologue.objectiveHook;
    prologue.objectiveHook = () => objective() || (prev ? prev() : null);
  }

  // --- the start -------------------------------------------------------------------------------------------------------
  if (W.stage === 'done' && distTo(TOLL.c) < 110) await spawnBand();
  const roadPl = polyline(ROAD);

  const api = {
    G,
    R,
    stats,
    arena,
    band,
    get tollman() {
      return band.get('U-11') || null;
    },
    get enc() {
      return enc;
    },
    deckY,
    deckMesh,
    get railMesh() {
      return railMesh;
    },
    keeper,
    shop,
    get modal() {
      return shop.isOpen;
    },
    hatchMesh,
    waterBodies,
    inter,
    objective,
    spawnBand,
    brookWet,
    onDeck,
    debug: () => ({
      road: G.road, stock: G.stock, perch: G.perch, lit: lit(TM2B.id), oilGiven: G.oilGiven, key: G.key, cellar: G.cellar, toll: G.toll, bow: G.bow,
      inPerch: inPerch(), shopOpen: shop.isOpen, shop: { ...G.shop }, tollGone: tollGone(), band: [...band.entries()].map(([id, e]) => ({ id, alive: e.fighter.alive, passive: !!e.brain?.passive, demand: !!e.brain?.mini?.demand, paid: !!e.brain?.mini?.paid })),
      dead: [...R.dead], rails: segs.filter((s) => !s.broken).length, deckY: +deckY.toFixed(2), objective: objective(), prompt: inter.shown?.id || null, stats: { ...stats },
    }),
    /** The kill chain: the bridge band stays dead until the next rest / faint; ME-11 carries the guaranteed arrows. */
    onKill(e) {
      if (!e?.shireId || ![...band.values()].includes(e)) return false;
      R.dead.add(e.shireId);
      G.dead = [...R.dead];
      if (e.shireId === 'ME-11' && !G.bow) {
        G.bow = true;
        state.items.arrows = (state.items.arrows ?? 0) + 12;
        setTimeout(() => toast(LINES5.bow, 320), ctx.qa ? 10 : 1200);
      }
      save();
      return true;
    },
    async onReset(reason) {
      if (reason === 'caught') return;
      if (reason !== 'wait') enc?.remember?.(); // (W-41e: the 50 % memory of a fight left by a rest / a faint)
      R.dead.clear();
      G.dead = [];
      despawnBand();
      R.bandMode = null;
      mendRails();
      if (W.stage === 'done' && distTo(TOLL.c) < 110) await spawnBand();
    },
    step(frame, intent, consumed) {
      R.frame = frame;
      if (shop.isOpen) {
        shop.step(intent, frame);
        inter.hide();
        return true;
      }
      const [x, y] = heroMap();
      if (R.firstFrame < 0) R.firstFrame = frame;
      const done = W.stage === 'done' && frame - R.firstFrame >= TOAST_HOLD;
      if (done && !G.road && roadPl.nearest(x, y).d < 8 && x > 910) {
        G.road = true;
        toast(LINES5.road, 260);
        save();
      }
      if (done && !G.stock && Math.hypot(x - VILLAGE.c[0], y - VILLAGE.c[1]) < VILLAGE.r) {
        G.stock = true;
        toast(LINES5.stock, 280);
        save();
      }
      stepBand(frame);
      enc?.step?.(frame);
      if (consumed) {
        inter.hide();
        return false;
      }
      const used = inter.step(intent, false);
      if (used) {
        stats.used++;
        save();
      }
      return used;
    },
    dispose() {
      offMini();
      offCue();
      despawnBand();
      for (const c of colliders) phys.statics.remove(c);
      for (const s of segs) if (s.col) phys.statics.remove(s.col);
      deckMesh?.removeFromParent();
      railMesh?.removeFromParent();
      shop.dispose();
      hatchMesh?.removeFromParent();
      for (const b of waterBodies) b?.remove?.();
      ctx.waterAt = prevWaterAt;
      if (ctx.miniArenas?.tollman === arena) delete ctx.miniArenas.tollman;
    },
  };
  void ZONE_RECTS;
  return api;
}
