// W-40b: the Shire's second part — M05 Bywater with the Green Dragon hub (TM-2) and M06 the East Road and the fields
// (TERV-2 2.2 row 4, 3.3 M05–M06, 3.5 "Hajnal → Reggel / Dél" at Bywater, 3.6 ME-03 / ME-04, 3.7 TM-2, 3.8 the loot,
// 8.6 the merchant's stock; TERV-2b 4.5 P-H2 / P-H7 / P-W1, 4.7 the density). It runs after the prologue (prologue.js)
// on the same area page and owns:
//   - the hub: the taproom hearth TM-2 (light → rest / level up / whetstone / travel between the lit fires: the rest
//     menu and the W-61 map), the wandering dwarf's stall (merchant.js), the landlord and the hobbits' gossip (the
//     story card), the cudgel task (the mill's money chest MT-2 → the landlord → the cudgel off the taproom wall);
//   - M06: the overturned-cart trap (ME-03 knife, ME-04 club, ME-04b the lasso man — passive and calling for help until
//     the hero comes within 4 m or strikes; K2 crossed when the three lie dead), the road patrol (P-H7: club + archer on
//     a beat), the barn's loot; at NIGHT the crew sleeps at their fire south of the cart (the W-41b camp: defineCamp +
//     the `sleep: { camp }` spawn option; the coup-de-grâce hint) and a wolf pack (P-W1) roams the southern fields;
//     the torch drovers' flammables (the haystacks, the pool's reeds: fire.addIgnitable) and `ctx.waterAt` (the Water,
//     the mill race, the pool);
//   - the objective line after the prologue (prologue.js asks `objective()`), the morning at Bywater.
// SAVE (additive, no version bump): state.world.shire.bywater = { v, reached, cudgel: null | 'asked' | 'yours' |
// 'done', shop { id: bought }, barn, talked { id: n } } (data.js newBywater); TM-2 in world.litFires; items as ever.
// The enemies come back at every rest / faint (TERV-2 3.6 "újraéled: igen"); K2 is crossed once (gates.js).
import * as THREE from 'three';
import { defineCamp } from '../../actors/drover/camp.js';
import { getDroverFire } from '../../actors/drover/fire.js';
import { WEAPONS } from '../../data/weapons.js';
import { addHerb, rl } from '../../progression/roguelite.js';
import * as S from '../../progression/state.js';
import { WIND, CUDGEL, IGNITABLES, LINES2, M06_BANDS, M06_NIGHT, makeWaterAt, newBywater, OBJECTIVES2, P2, PROMPTS2, SHOP, TRAP } from './data.js';

export { makeWaterAt };
import { createShop } from './merchant.js';

const D2R = Math.PI / 180;
const NIGHT_W = 0.5; // the night config when the night weight is at least this

export async function createBywater(ctx, o) {
  const { scene, kit, actors, hero, campaign, text, hud, atmos, groundY, toWorld, yawOfHeading, prologue } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const W = state.world.shire;
  const B = W.bywater && typeof W.bywater === 'object' ? W.bywater : (W.bywater = newBywater());
  for (const [k, v] of Object.entries(newBywater())) if (!(k in B)) B[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 220) => text.show('toast', m, { frames });
  const posW = (p) => toWorld(p[0], p[1]);
  const distTo = (p) => {
    const w = posW(p);
    return Math.hypot(hero.actor.x - w.X, hero.actor.z - w.Z);
  };
  const R = { frame: 0, prompt: null, busy: false, mode: null, trapCalled: false, trapSprung: false, dead: new Set(), lastMode: 0, storyFrom: null };
  const stats = { used: 0, rests: 0, talks: 0, trapCalls: 0, trapSprung: 0, spawned: 0, respawns: 0, k2: 0, hints: 0 };
  const lit = () => state.world.litFires.includes('TM-2');
  ctx.waterAt = makeWaterAt(); // (W-41b torches go out in it; W-41d hound trails break at it)
  ctx.wind = () => WIND; //         (W-41d: the hounds' scent cone; TERV-2 3.5 the wind from the west)
  ctx.shireHero = hero;

  // --- a kit piece as its own mesh (the kit-static program: no new shader) -------------------------------------------
  function pieceMesh(id, name) {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(id);
      if (!p) continue;
      const L = p.lods[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
      g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, kit.materials.static);
      m.name = name;
      m.castShadow = false;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    return null;
  }
  // the cudgel on the taproom's north wall (it goes when it is taken)
  const cudW = posW(P2.cudgel);
  const cudgelMesh = pieceMesh('cudgel_wall', 'shire-cudgel');
  if (cudgelMesh) {
    cudgelMesh.position.set(cudW.X, (o.dragonFloor ?? 9.0) + 1.7, cudW.Z + 0.02);
    cudgelMesh.visible = B.cudgel !== 'done';
  }

  // --- the cudgel: the weapon data may not exist yet (src/data is another work item's) — owed until it does -----------
  function grantCudgel() {
    B.cudgel = 'done';
    if (cudgelMesh) cudgelMesh.visible = false;
    if (WEAPONS[CUDGEL.weapon]) {
      S.giveLoot(state, { id: CUDGEL.weapon, n: 1 });
      B.cudgelOwed = false;
      toast(LINES2.cudgelTook);
    } else {
      B.cudgelOwed = true;
      toast(`${LINES2.cudgelTook}\n${LINES2.cudgelPending}`, 320);
    }
    campaign.applyHero(false);
  }
  if (B.cudgelOwed && WEAPONS[CUDGEL.weapon] && !state.owned.includes(CUDGEL.weapon)) {
    S.giveLoot(state, { id: CUDGEL.weapon, n: 1 });
    B.cudgelOwed = false;
  }

  // --- the merchant ------------------------------------------------------------------------------------------------------
  const shop = createShop(ctx, {
    doc: document,
    state,
    stock: SHOP,
    bought: B.shop,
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
      if (row.n != null) B.shop[row.id] = (B.shop[row.id] ?? 0) + 1;
      campaign.applyHero(false);
      save();
      ctx.bus.emit('shop:buy', { id: row.id, price: row.price });
      return { ok: true };
    },
  });

  // --- the M06 enemies ---------------------------------------------------------------------------------------------------
  const camp = defineCamp(ctx, { id: 'm06-camp', ...(() => {
    const w = posW(P2.camp);
    return { x: w.X, z: w.Z };
  })(), fireR: 6 });
  const campW = posW(P2.camp);
  const campFire = atmos.fires?.add?.({ position: [campW.X, groundY(campW.X, campW.Z) + 0.15, campW.Z], kind: 'campfire' }) || null;
  const dfire = getDroverFire(ctx);
  const ignitables = IGNITABLES.map((g) => {
    const w = posW([g.x, g.y]);
    return dfire.addIgnitable({ x: w.X, z: w.Z, r: g.r, kind: g.kind });
  });
  const live = new Map(); // id → enemy
  const nightNow = () => (o.timeStory ? o.timeStory.isNight() : (atmos.time.weights?.night ?? 0) >= NIGHT_W); // (W-42: the story's look)
  async function despawnAll() {
    for (const e of live.values()) if (actors.enemies.includes(e)) actors.despawn(e);
    live.clear();
  }
  async function spawnM06() {
    await despawnAll();
    R.dead.clear();
    R.trapCalled = false;
    R.trapSprung = false;
    const night = nightNow();
    R.mode = night ? 'night' : 'day';
    campFire?.setLit?.(night);
    for (const m of M06_BANDS) {
      if (night && (m.band === 'patrol' || m.band === 'spy')) continue;
      let at = m.at;
      let yaw = m.yaw;
      const opts = { band: `m06-${m.band}`, wind: WIND };
      if (night) {
        const s = M06_NIGHT.sleepers.find((x) => x[0] === m.id);
        if (!s) continue;
        at = [P2.camp[0] + Math.sin(s[1] * D2R) * s[2], P2.camp[1] + Math.cos(s[1] * D2R) * s[2]];
        yaw = s[1] + 180; // the feet towards the fire
        opts.sleep = { camp: camp.id };
        opts.band = 'm06-camp';
      } else if (m.patrol) opts.patrol = m.patrol.map((p) => {
        const w = posW(p);
        return [w.X, w.Z];
      });
      const w = posW(at);
      try {
        const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(yaw), ...opts });
        e.shireId = m.id;
        e.shireGate = 'k2';
        if (!night && m.trap && e.brain) e.brain.passive = true;
        live.set(m.id, e);
        stats.spawned++;
      } catch (err) {
        console.warn(`shire: ${m.id} (${m.type}) was not spawned`, err);
      }
    }
    if (night) {
      for (const m of M06_NIGHT.guards) {
        const w = posW(m.at);
        try {
          const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(m.yaw), band: 'm06-camp', wind: WIND });
          e.shireId = m.id;
          e.shireGate = 'k2';
          live.set(m.id, e);
          stats.spawned++;
        } catch (err) {
          console.warn(`shire: ${m.id} was not spawned`, err);
        }
      }
      for (const m of M06_NIGHT.wolves) {
        const w = posW(m.at);
        try {
          const e = await actors.spawnEnemy(m.type, { x: w.X, z: w.Z, yaw: yawOfHeading(m.yaw), band: 'm06-wolves' });
          e.shireId = m.id;
          e.shireGate = 'k2';
          live.set(m.id, e);
          stats.spawned++;
        } catch (err) {
          console.warn(`shire: ${m.id} was not spawned`, err);
        }
      }
    }
  }
  // the morning at Bywater (TERV-2 3.5: the dawn → morning / noon at Bywater); a reload after the prologue starts in the day
  const timeFixed = ['night', 'dawn', 'morning'].includes(Q.get('time'));
  function toMorning(seconds) {
    // W-42: the story's time owns the day (time-story.js: Hajnal → Reggel at Bywater)
    if (o.timeStory) {
      o.timeStory.event('bywater', seconds);
      return;
    }
    if (timeFixed || atmos.time.state === 'morning') return;
    atmos.time.set('morning', seconds, 'shire-bywater');
    o.interiors?.setMoon?.(0);
  }
  if (W.stage === 'done' && !timeFixed) toMorning(0);
  if (Q.get('m06') !== '0') await spawnM06();

  function springTrap(why) {
    if (R.trapSprung) return;
    R.trapSprung = true;
    stats.trapSprung++;
    for (const m of M06_BANDS) {
      const e = live.get(m.id);
      if (!m.trap || !e?.brain) continue;
      e.brain.passive = false;
      e.brain.target = hf;
    }
    toast(LINES2.trapStrike, 200);
    ctx.bus.emit('shire:trap', { why, frame: R.frame });
  }
  function stepTrap() {
    if (R.mode !== 'day' || R.trapSprung) return;
    const cart = posW(P2.cart);
    const d = Math.hypot(hero.actor.x - cart.X, hero.actor.z - cart.Z);
    if (!R.trapCalled && d < TRAP.call && hf.alive) {
      R.trapCalled = true;
      stats.trapCalls++;
      toast(LINES2.trapCall, 240);
      ctx.bus.emit('shire:trap', { why: 'call', frame: R.frame });
    }
    for (const m of M06_BANDS) {
      const e = live.get(m.id);
      if (!m.trap || !e) continue;
      const near = Math.hypot(hero.actor.x - e.actor.x, hero.actor.z - e.actor.z) < TRAP.strike;
      if (near || !e.fighter.alive || e.fighter.hp < e.fighter.hpMax) {
        springTrap(near ? 'near' : 'hit');
        return;
      }
    }
  }

  // --- the interactions ---------------------------------------------------------------------------------------------------
  function story(title, lines, key) {
    const n = B.talked[key] ?? 0;
    B.talked[key] = n + 1;
    stats.talks++;
    text.story(title, Array.isArray(lines) ? lines[n % lines.length] : lines);
  }
  const inters = [
    { id: 'hearth2', at: P2.hearthStand.at, r: 1.8, prompt: PROMPTS2.hearth, when: () => !lit(), use() {
      state.world.litFires.push('TM-2');
      state.world.lastFire = 'TM-2';
      hud.banner?.('A Zöld Sárkány kandallója', true, 'big');
      toast(LINES2.hearthLit, 360);
      ctx.bus.emit('progression:lantern', { fire: 'TM-2', lit: true });
    } },
    { id: 'rest2', at: P2.hearthStand.at, r: 1.8, prompt: PROMPTS2.rest, when: () => lit() && hf.alive, use() {
      state.world.lastFire = 'TM-2';
      stats.rests++;
      o.restAndReset('rest');
    } },
    { id: 'landlord', at: P2.landlord, r: 1.8, prompt: PROMPTS2.landlord, when: () => true, use() {
      if (B.cudgel === 'done' || B.cudgel === 'yours') return story(LINES2.landlordTitle, LINES2.landlordAfter, 'landlord');
      if (W.got.mt2) {
        B.cudgel = 'yours';
        return story(LINES2.landlordTitle, LINES2.landlordDone, 'landlord');
      }
      if (B.cudgel === 'asked') return story(LINES2.landlordTitle, LINES2.landlordWait, 'landlord');
      B.cudgel = 'asked';
      story(LINES2.landlordTitle, LINES2.landlordAsk, 'landlord');
    } },
    { id: 'cudgel', at: [P2.cudgel[0], P2.cudgel[1] - 1.1], r: 1.6, prompt: PROMPTS2.cudgel, when: () => B.cudgel !== 'done' && B.cudgel !== 'yours', use() {
      toast(LINES2.cudgelLook, 240);
      if (!B.cudgel) B.cudgel = 'seen';
    } },
    { id: 'cudgelTake', at: [P2.cudgel[0], P2.cudgel[1] - 1.1], r: 1.6, prompt: PROMPTS2.cudgelTake, when: () => B.cudgel === 'yours', use: () => grantCudgel() },
    { id: 'dwarf', at: P2.dwarf, r: 2.0, prompt: PROMPTS2.dwarf, when: () => hf.alive, use() {
      text.hide('story');
      shop.open();
    } },
    { id: 'hobbitsYard', at: P2.hobbitsYard, r: 2.0, prompt: PROMPTS2.hobbits, when: () => true, use: () => story(LINES2.hobbitsTitle, LINES2.hobbitsYard, 'yard') },
    { id: 'hobbitsIn', at: P2.hobbitsIn, r: 1.8, prompt: PROMPTS2.hobbits, when: () => true, use: () => story(LINES2.hobbitsTitle, LINES2.hobbitsIn, 'in') },
    { id: 'barn', at: P2.barnLoft, r: 2.2, prompt: PROMPTS2.barn, when: () => !B.barn, use() {
      B.barn = true;
      S.giveLoot(state, { id: 'tow', n: 2 });
      state.items.mushroomBasket = (state.items.mushroomBasket ?? 0) + 1;
      toast(LINES2.barn);
    } },
  ];
  /** The nearest usable interaction within its reach (null). */
  function nearest() {
    let best = null;
    let bd = Infinity;
    for (const it of inters) {
      if (!it.when()) continue;
      const d = distTo(it.at);
      if (d > it.r || d >= bd) continue;
      const w = posW(it.at);
      if (Math.abs(groundY(w.X, w.Z, hero.actor.y) - hero.actor.y) > 1.6) continue;
      bd = d;
      best = it;
    }
    return best;
  }
  function showPrompt(it) {
    if (it === R.prompt) return;
    if (it) text.show('hint', it.prompt);
    else if (R.prompt && text.slots?.hint?.text === R.prompt.prompt) text.hide('hint');
    R.prompt = it;
  }

  // --- the sleeper's coup de grâce hint (W-41b: "{light} Kegyelemdöfés (alszik)") ----------------------------------------
  let sleepHint = false;
  function sleeperInReach() {
    const fx = Math.sin(hf.actor.yaw);
    const fz = Math.cos(hf.actor.yaw);
    for (const e of live.values()) {
      const Z = e.brain?.sleep;
      if (!Z || Z.state !== 'asleep' || !e.fighter.alive || !e.fighter.flipped) continue;
      const dx = e.fighter.actor.x - hf.actor.x;
      const dz = e.fighter.actor.z - hf.actor.z;
      const d = Math.hypot(dx, dz);
      if (d <= 1.2 && d > 1e-6 && (dx * fx + dz * fz) / d >= 0.5) return e;
    }
    return null;
  }

  // --- kills (campaign.onKill → area → here) -------------------------------------------------------------------------------
  function onKill(e) {
    if (!e?.shireId || ![...live.values()].includes(e)) return false;
    R.dead.add(e.shireId);
    const trap = M06_BANDS.filter((m) => m.trap).map((m) => m.id);
    if (trap.every((id) => R.dead.has(id))) {
      const c = campaign.crossGate('k2');
      if (c.first) {
        stats.k2++;
        setTimeout(() => toast(LINES2.k2Done, 260), ctx.qa ? 20 : 2600);
      }
    }
    save();
    return true;
  }

  // --- the objective after the prologue ------------------------------------------------------------------------------------
  function objective() {
    if (W.stage !== 'done') return null;
    if (!lit()) return B.reached ? OBJECTIVES2.hearth : OBJECTIVES2.bywater;
    if (!rl(state).gates?.k2?.crossed) return OBJECTIVES2.road;
    return OBJECTIVES2.beyond;
  }
  if (prologue) prologue.objectiveHook = objective;


  const api = {
    B,
    R,
    stats,
    inters,
    shop,
    live,
    camp,
    campFire,
    ignitables,
    cudgelMesh,
    objective,
    onKill,
    nearest,
    springTrap,
    spawnM06,
    sleeperInReach,
    get modal() {
      return shop.isOpen;
    },
    get mode() {
      return R.mode;
    },
    /** QA only (`?qa=1`): the M06 enemies of a band die where they stand. */
    qaKill(band = 'cart') {
      if (!ctx.qa) return 0;
      let n = 0;
      for (const m of M06_BANDS) {
        const e = live.get(m.id);
        if (m.band !== band || !e?.fighter.alive) continue;
        e.fighter.hp = 0;
        ctx.bus.emit('shire:qaKill', { id: m.id });
        import('../../combat/actions.js').then((A) => A.startDeath(e.fighter, R.frame));
        n++;
      }
      return n;
    },
    debug: () => ({ cudgel: B.cudgel, reached: B.reached, lit: lit(), shop: { ...B.shop }, barn: B.barn, mode: R.mode, trap: { called: R.trapCalled, sprung: R.trapSprung }, dead: [...R.dead], live: [...live.entries()].map(([id, e]) => ({ id, alive: e.fighter.alive, passive: !!e.brain?.passive, sleep: e.brain?.sleep?.state || null })), prompt: R.prompt?.id || null, shopOpen: shop.isOpen, objective: objective(), stats: { ...stats } }),
    /** After a respawn (rest / faint): the M06 bands back (by the time of day). */
    async onReset(reason) {
      if (reason === 'caught') return;
      if (Q.get('m06') === '0') return;
      stats.respawns++;
      await spawnM06();
    },
    /** The step (after the campaign and the prologue). `consumed`: the interact was used already. */
    step(frame, intent, consumed) {
      R.frame = frame;
      if (shop.isOpen) {
        shop.step(intent, frame);
        showPrompt(null);
        return true;
      }
      if (!B.reached && W.stage === 'done' && distTo(P2.arrive) < 40) {
        B.reached = true;
        toast(LINES2.arrive, 260);
        toMorning(20);
        save();
      }
      if (!R.busy && hf.alive) stepTrap();
      // the day / night config of M06 follows the time when the hero is far from it
      if (frame - R.lastMode > 90) {
        R.lastMode = frame;
        const want = nightNow() ? 'night' : 'day';
        if (want !== R.mode && distTo(P2.cart) > 90 && Q.get('m06') !== '0') spawnM06();
      }
      const it = consumed || R.busy || !hf.alive ? null : nearest();
      showPrompt(it);
      if (it && intent?.cmd.interact) {
        stats.used++;
        it.use();
        save();
        showPrompt(null);
        return true;
      }
      const sl = hf.alive && hf.act.kind !== 'crit' && !it && sleeperInReach();
      if (!!sl !== sleepHint) {
        if (sl) {
          text.show('hint', '{light} Kegyelemdöfés (alszik)');
          stats.hints++;
        } else if (text.slots?.hint?.text === '{light} Kegyelemdöfés (alszik)') text.hide('hint');
        sleepHint = !!sl;
      }
      return false;
    },
    dispose() {
      shop.dispose();
      campFire?.remove?.();
      cudgelMesh?.removeFromParent();
    },
  };
  return api;
}
