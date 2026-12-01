// W-52b: the set-piece "Az ár" on the upper shoal (TERV-2 10.1–10.4, 7.4 V08; FR I/12 — the hero's part [értelmezés]).
// Owns, while the record has not done it (world.rivendellRoad.flood.done):
//   start     the hero steps onto the shoal (data.js onShoal): the intro line (the Nine at the Ford, a white horse on the
//             far bank — told, not shown), TV-3 lit as the restart point, the two Riders come up the bank path from the
//             south (their horses stay on it), the 120 s timer, the boss bar of their resolve (the sum of both)
//   Riders    'rider' (W-25) on foot in RESOLVE mode (src/actors/ai/rider.js opts.resolveMode): 600 each, the cuts of
//             data.js FLOOD.cut (torch −60, other fire −80, Westernesse −40 + 50 %, Elbereth −100, else 10 %); at 0 one is
//             BROKEN: he backs away to the water's edge (FLOOD riderBand) and waits. They keep the cloak's scent: never
//             lost on the shoal; their ground is the shoal + the trail's first 6 m. The cry in turn (≥ 10 s, 10.2 #3);
//             the pincer (10.2 #4): both within 6 m → a 40 f signal (the two blades glint), then one cuts (#1) and the
//             other 20 f later downstrokes (#2) — the parry + roll rhythm; never more than 47 % of a full bar together
//   flood     at 120 s (or 6 s after both are broken [értelmezés]): the rumble 4 s ahead (sound, camera, pad) with the
//             white stones of the flood line glowing; then 20 s of the flood: the white horses (kit foam_horse_a / _b /
//             foam_crest, 6 meshes, 8 m/s) down the river, the surge over the shoal's eastern 14 m band — DEADLY below its
//             crest (the hero dies there; the safe ground: west of the white stones, the 4 big stones' side, the
//             trail's first 6 m); a Rider in the band is swept at once, the rest at the 20th s (the wave reaches in);
//             Glorfindel's light at the Ford (a white glow at the picture's edge, 120 m)
//   win       (a) "A vízbe!": both Riders broken when the water takes them → 1200 xp, 2 ancient work, Glorfindel's bow at
//             the porch (W-53: road.flood.bow); (b) "Túlélés": alive at the flood's end → 700 xp, 1 ancient work. Both:
//             gate SET crossed, TV-4 lightable, the V07 bar and the bank path open (ford.js), the silence, a far horn
//   fall      the hero's death → the area's restAndReset → onReset(): the Riders gone, the timer back; a new try when he
//             steps onto the shoal again from TV-3 (the white stone at the trail's foot)
// SAVE (additive, optional — data.js newRoadWorld): world.rivendellRoad.flood = { done, branch, tries, reward } (+ bow).
//
//   const flood = await createFlood(ctx, { scene, kit, atmos, actors, hero, campaign, road, text, hud, features, ford,
//                                          mapGround, groundY, toWorld, yawOfHeading, save });
//   flood.step(frame) · flood.render() · flood.onReset(reason) · flood.state() · flood.skipTo(s) (QA) · flood.dispose()
import * as THREE from 'three';
import { startDeath } from '../../combat/actions.js';
import { getLockOn } from '../../camera/lockon.js';
import * as PS from '../../progression/state.js';
import { BRUINEN, bruinenX, FLOOD, floodCut, FORD_P, inFloodBand, LINES_FORD, onShoal, SHOAL, TRAIL } from './data.js';

export { floodCut };

const F60 = 60;
/** The surge's crest over the gravel (m): the band is deadly below SHOAL.h + this. */
export const SURGE = Object.freeze({ crest: 2.6, rise: 50, fall: 120, pulse: 0.35 });


export async function createFlood(ctx, o) {
  const { scene, kit, atmos, actors, hero, campaign, road, text, hud, features, ford, mapGround, toWorld, yawOfHeading } = o;
  const Q = ctx.params;
  const state = campaign.state;
  const hf = hero.fighter;
  const save = () => o.save?.();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const FL = road.flood;
  const stats = { starts: 0, floods: 0, swept: 0, broken: 0, cries: 0, pincers: 0, drowned: 0, wins: 0, cuts: 0 };
  const R = {
    mode: FL.done ? 'done' : 'idle', // idle | fight | warn | flood | done | lost (the hero fell: until the reset)
    t0: -1, //          the fight's first frame
    floodAt: -1, //     the frame the flood reaches the shoal
    warnAt: -1, //      the rumble's first frame (floodAt − warnS)
    riders: [],
    horses: [],
    broken: new Set(),
    swept: new Set(),
    nextCry: 0,
    cryTurn: 0,
    pincer: null,
    nextPincer: 0,
    surge: 0, //        0 … 1 the surge's height
    branch: null,
    killedBy: null,
    warnSeen: -1, //    QA: the frame the rumble began
    lastRumble: -1,
    frame: 0,
    bar: false,
    log: [],
  };
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const W = (x, y) => toWorld(x, y);

  // --- the pieces: the white horses, the surge, the flood line's glow, Glorfindel's light -----------------------------
  const mat = kit.materials.static;
  const group = new THREE.Group();
  group.name = 'flood';
  scene.add(group);
  function pieceGeo(id) {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(id);
      if (!p) continue;
      const L = p.lods[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(L.col, 3));
      // the foam a little brighter than the kit's day light (the cool glow channel: < 0.5)
      const glow = new Float32Array(L.pos.length / 3).fill(0.2);
      g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
      g.computeVertexNormals();
      return g;
    }
    return null;
  }
  const foamIds = ['foam_horse_a', 'foam_horse_b', 'foam_crest', 'foam_horse_b', 'foam_horse_a', 'foam_crest'];
  const foam = [];
  for (let i = 0; i < FLOOD.foam.n; i++) {
    const g = pieceGeo(foamIds[i % foamIds.length]);
    if (!g) continue;
    const m = new THREE.Mesh(g, mat);
    m.name = `flood-foam-${i}`;
    m.visible = false;
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
    // lanes across the river, staggered starts (the herd comes down in two ranks)
    foam.push({ m, lane: ((i % 3) - 1) * FLOOD.foam.lane * 1.6, delay: (i % 3) * 0.55 + Math.floor(i / 3) * 1.4, scale: 1.1 + (i % 2) * 0.25 });
  }
  // the surge: a jagged white crest of foam over the band (merged boxes, the kit material: 0 new programs)
  const surge = (() => {
    const pos = [];
    const col = [];
    const glow = [];
    const x0 = SHOAL.floodLine + 0.6;
    const x1 = SHOAL.waterX + 5;
    const y0 = SHOAL.y0 - 6;
    const y1 = SHOAL.y1 + 0.6;
    let k = 0;
    const c = new THREE.Color();
    for (let y = y0; y < y1; y += 2.2) {
      for (let x = x0; x < x1; x += 2.0) {
        const r = Math.sin(k * 12.9898 + x * 0.7) * 43758.5453;
        const fr = r - Math.floor(r);
        k++;
        // taller towards the river; a ragged top
        const near = (x - x0) / (x1 - x0);
        const hTop = 0.9 + near * 1.6 + fr * 0.9;
        const b = [x, y, -1.5, x + 2.3 + fr * 0.6, y + 2.6, hTop];
        const t = [];
        // (map box → world: X = x, Z = −y, Y = h relative; the mesh is lifted to the gravel)
        const [bx0, by0, bh0, bx1, by1, bh1] = b;
        const v = [[bx0, bh0, -by1], [bx1, bh0, -by1], [bx1, bh1, -by1], [bx0, bh1, -by1], [bx0, bh0, -by0], [bx1, bh0, -by0], [bx1, bh1, -by0], [bx0, bh1, -by0]];
        for (const [a, bb, cc, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]]) t.push(v[a], v[bb], v[cc], v[a], v[cc], v[d]);
        c.set(fr > 0.6 ? '#f4f8f8' : fr > 0.3 ? '#dfe9ec' : '#c8dadf').convertSRGBToLinear();
        for (const p of t) {
          pos.push(p[0], p[1], p[2]);
          col.push(c.r, c.g, c.b);
          glow.push(0.24);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = 'flood-surge';
    m.visible = false;
    m.castShadow = false;
    group.add(m);
    return m;
  })();
  // the flood line's marks: a small cap of white chips on each white stone (their cool glow during the rumble)
  const marks = (() => {
    const pos = [];
    const col = [];
    for (const y of SHOAL.lineStones) {
      const x = SHOAL.floodLine;
      const h = SHOAL.h + 0.62;
      const v = [[x - 0.18, h, -(y + 0.14)], [x + 0.18, h, -(y + 0.14)], [x + 0.18, h + 0.12, -(y + 0.14)], [x - 0.18, h + 0.12, -(y + 0.14)], [x - 0.18, h, -(y - 0.14)], [x + 0.18, h, -(y - 0.14)], [x + 0.18, h + 0.12, -(y - 0.14)], [x - 0.18, h + 0.12, -(y - 0.14)]];
      for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]]) for (const p of [v[a], v[b], v[c], v[a], v[c], v[d]]) {
        pos.push(...p);
        col.push(0.92, 0.95, 0.97);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = 'flood-line-marks';
    group.add(m);
    return m;
  })();
  const setMarkGlow = (v) => {
    const a = marks.geometry.getAttribute('aGlow');
    if (a.array[0] === v) return;
    a.array.fill(v);
    a.needsUpdate = true;
  };
  // Glorfindel at the Ford: a tall faint glow (the kit material's cool glow) + one lantern light while the flood runs
  const glorfindel = (() => {
    const [x, y, hh] = FORD_P.light;
    const g = mapGround(x, y);
    const pos = [];
    const v = [[x - 0.4, g, -(y + 0.4)], [x + 0.4, g, -(y + 0.4)], [x + 0.25, g + hh, -(y + 0.25)], [x - 0.25, g + hh, -(y + 0.25)], [x - 0.4, g, -(y - 0.4)], [x + 0.4, g, -(y - 0.4)], [x + 0.25, g + hh, -(y - 0.25)], [x - 0.25, g + hh, -(y - 0.25)]];
    for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]]) for (const p of [v[a], v[b], v[c], v[a], v[c], v[d]]) pos.push(...p);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(0.49), 1));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.name = 'flood-glorfindel';
    m.visible = false;
    group.add(m);
    const light = atmos?.fires?.add?.({ kind: 'lantern', position: [x, g + hh * 0.7, -y], lit: false }) || null;
    return { m, light };
  })();

  // --- the sound and the feel (the common bank's low layers; silent when the bank is not decoded) ---------------------
  let sfx = null;
  if (typeof window !== 'undefined' && Q?.get?.('fx') !== '0') {
    import('../../audio/sfx.js')
      .then((m) => {
        sfx = m.getSfx(ctx);
      })
      .catch(() => {});
  }
  const play = (id, x, y, db = 0) => {
    try {
      const w = W(x, y);
      sfx?.play(id, w.X, mapGround(x, y) + 1, w.Z, db);
    } catch {
      // (not decoded yet: silent)
    }
  };
  const rumble = (k) => {
    ctx.bus.emit('camera:trauma', { amount: 0.18 * k, player: 0 });
    ctx.bus.emit('rumble', { player: 0, kind: { ms: 260, weak: 0.15 * k, strong: 0.7 * k } });
  };

  // --- the HUD: the timer and the boss bar of the resolve ----------------------------------------------------------
  const timerEl = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (timerEl) {
    timerEl.id = 'flood-timer';
    timerEl.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:21;font:600 20px/1.2 Georgia,serif;color:#e9eef2;text-shadow:0 1px 3px #000,0 0 8px #000;letter-spacing:.04em;pointer-events:none;display:none';
    document.body.appendChild(timerEl);
  }
  const barFighter = { id: 'flood-riders', hp: FLOOD.resolve * 2, hpMax: FLOOD.resolve * 2, alive: true, stance: 0, stanceMax: 1 };
  const showBar = (on) => {
    if (on && !R.bar) {
      R.bar = true;
      ctx.bus.emit('boss:bar', { op: 'show', id: 'flood', name: LINES_FORD.riders, fighter: barFighter, phase: 1 });
    } else if (!on && R.bar) {
      R.bar = false;
      ctx.bus.emit('boss:bar', { op: 'hide', id: 'flood' });
    }
  };

  // --- the Riders ---------------------------------------------------------------------------------------------------
  const G = FLOOD.ground;
  const allowedMap = (x, y) => x >= G.x0 && x <= G.x1 && y >= G.y0 && y <= G.y1 && (x >= SHOAL.x0 - 0.5 || (y >= TRAIL.safe6.y0 && y <= TRAIL.safe6.y1));
  const allowed = (X, Z) => allowedMap(X, -Z);
  const backTo = (e) => {
    const y = Math.max(SHOAL.y0 + 2, Math.min(SHOAL.y1 - 2, -e.actor.z));
    const w = W(SHOAL.riderBand + 2.6, y);
    return { x: w.X, z: w.Z };
  };
  const route = [W(884, 420), W(886, 440), W(880, 432)].map((w) => [w.X, w.Z]);
  async function spawnRiders(frame) {
    R.riders = [];
    for (let i = 0; i < 2; i++) {
      const [x, y] = FLOOD.entry[i];
      const w = W(x, y);
      const e = await actors.spawnEnemy('rider', {
        x: w.X, z: w.Z, yaw: yawOfHeading(i ? 340 : 10),
        route, allowed, night: () => false, wind: () => ({ x: 0, z: 1, k: 1 }), ownHorse: false, keep: true, band: 'flood-riders',
        resolveMode: {
          max: FLOOD.resolve,
          cut: (ev, base) => {
            stats.cuts++;
            return floodCut(ev, base);
          },
          onBroken: (f) => onBroken(e, f),
          backTo,
          speed: 1.4,
        },
      });
      e.floodRider = i;
      R.riders.push(e);
      // they have the scent of the cloak: straight to the hunt
      hunt(e, frame);
    }
    // their horses on the bank path (FR I/12: they came down from the Ford) — static, gone with the flood
    if (Q?.get?.('horses') !== '0') {
      try {
        const { createHorse } = await import('../../actors/rider/horse.js');
        for (const [x, y, hd] of FLOOD.horses) {
          const w = W(x, y);
          const h = await createHorse(ctx, { x: w.X, z: w.Z, yaw: yawOfHeading(hd), id: `flood-horse-${R.horses.length}` });
          R.horses.push(h);
        }
      } catch (err) {
        console.warn('flood: the horses were not placed', err);
      }
    }
  }
  /** Keeps a Rider on the hero's trail (the cloak's scent: TERV-2 7.1 #3) — never lost on the shoal. */
  function hunt(e, frame) {
    const S = e.brain?.rd;
    if (!S || S.broken || !hf.alive) return;
    S.lastSeen = frame;
    S.lastX = hero.actor.x;
    S.lastZ = hero.actor.z;
    if (S.mode !== 'hunt' && S.mode !== 'broken') {
      S.mode = 'hunt';
      S.modeAt = frame;
      e.brain.state = 'alert';
      e.brain.alertUntil = frame + 12;
      e.fighter.unaware = false;
    }
  }
  function onBroken(e, frame) {
    R.broken.add(e);
    stats.broken++;
    R.log.push({ f: frame, ev: 'broken', rider: e.floodRider });
    toast(R.broken.size >= 2 ? LINES_FORD.bothBroken : LINES_FORD.broken, 240);
    ctx.bus.emit('flood:cue', { cue: 'broken', rider: e.floodRider, frame });
    if (R.broken.size >= 2 && R.mode === 'fight') {
      // both at the water's edge: the flood comes soon [értelmezés] (still ≥ the rumble's 4 s)
      const at = frame + FLOOD.earlyS * F60;
      if (at < R.floodAt) {
        R.floodAt = at;
        R.warnAt = at - FLOOD.warnS * F60;
      }
    }
  }
  /** Elbereth's invocation hit on a Rider (TERV-2 10.1: −100; the spell's own falter stays). */
  const offInv = ctx.bus.on('combat:invocationHit', (e) => {
    if (!/elbereth/i.test(e.id || '')) return;
    for (const r of R.riders) if (r.fighter.id === e.victim && r.brain?.resolveCut) r.brain.resolveCut(FLOOD.cut.elbereth, 'elbereth', e.frame);
  });
  function despawnRiders() {
    for (const e of R.riders) if (actors.enemies.includes(e)) actors.despawn(e);
    R.riders = [];
    R.broken.clear();
    R.swept.clear();
    for (const h of R.horses) h.dispose?.();
    R.horses = [];
  }
  /** The water takes a Rider: he slides towards the river and fades (FR I/12: "swept away"). */
  function sweep(e, frame) {
    if (R.swept.has(e)) return;
    R.swept.add(e);
    stats.swept++;
    if (e.brain) e.brain.passive = true;
    e.floodSweep = { at: frame, x: e.actor.x, z: e.actor.z, wasBroken: R.broken.has(e) };
    getLockOn(ctx).removeTarget?.(e.fighter.actor);
    R.log.push({ f: frame, ev: 'swept', rider: e.floodRider, broken: R.broken.has(e) });
    ctx.bus.emit('flood:cue', { cue: 'swept', rider: e.floodRider, frame });
  }
  function stepSwept(frame) {
    for (const e of R.riders) {
      const s = e.floodSweep;
      if (!s || e.removed) continue;
      const k = Math.min(1, (frame - s.at) / 70);
      const tx = W(SHOAL.waterX + 6, 0).X;
      e.dither = k;
      e.teleport(s.x + (tx - s.x) * k, s.z - 6 * k, e.actor.yaw, mapGround(s.x, -s.z) - 1.2 * k);
      if (k >= 1 && actors.enemies.includes(e)) actors.despawn(e);
    }
  }

  // --- the flow ----------------------------------------------------------------------------------------------------
  async function start(frame) {
    R.mode = 'fight';
    R.t0 = frame;
    R.floodAt = frame + FLOOD.timerS * F60;
    R.warnAt = R.floodAt - FLOOD.warnS * F60;
    R.nextCry = frame + 150;
    R.cryTurn = 0;
    R.nextPincer = frame + 360;
    R.surge = 0;
    R.branch = null;
    R.killedBy = null;
    R.warnSeen = -1;
    stats.starts++;
    FL.tries = (FL.tries | 0) + 1;
    // TV-3: the restart stone (lit on the first arrival; the faint returns here)
    if (!state.world.litFires.includes('TV-3')) state.world.litFires.push('TV-3');
    state.world.lastFire = 'TV-3';
    save();
    ford?.setTrailShut(true);
    hud?.banner?.(LINES_FORD.title, true, 'big');
    if (FL.tries === 1) text.story(LINES_FORD.arrive, LINES_FORD.intro, { frames: 480 });
    R.log.push({ f: frame, ev: 'start', tries: FL.tries });
    ctx.bus.emit('flood:cue', { cue: 'start', frame, tries: FL.tries });
    await spawnRiders(frame);
    showBar(true);
  }
  function warn(frame) {
    if (R.warnSeen < 0) {
      R.warnSeen = frame;
      R.log.push({ f: frame, ev: 'warn' });
      ctx.bus.emit('flood:cue', { cue: 'warn', frame, floodAt: R.floodAt });
      toast(LINES_FORD.rumble, FLOOD.warnS * F60 + 30);
    }
    setMarkGlow(0.45 + 0.04 * Math.sin(frame * 0.3));
    if (frame - R.lastRumble >= 30) {
      R.lastRumble = frame;
      const k = 0.4 + 0.6 * (1 - (R.floodAt - frame) / (FLOOD.warnS * F60));
      rumble(k);
      play('sub_heavy', SHOAL.waterX + 8, SHOAL.c[1] + 30, -4 + 6 * k);
    }
  }
  function beginFlood(frame) {
    R.mode = 'flood';
    stats.floods++;
    R.log.push({ f: frame, ev: 'flood' });
    ctx.bus.emit('flood:cue', { cue: 'flood', frame });
    toast(LINES_FORD.flood, 300);
    hud?.banner?.(`${LINES_FORD.title}!`, true);
    glorfindel.m.visible = true;
    glorfindel.light?.setLit?.(true);
    for (const h of R.horses) h.dispose?.();
    R.horses = [];
    for (const f of foam) f.m.visible = true;
    surge.visible = true;
  }
  function stepFlood(frame) {
    const t = (frame - R.floodAt) / F60;
    // the surge rises over SURGE.rise f, holds, falls after surgeS
    const up = Math.min(1, (frame - R.floodAt) / SURGE.rise);
    const end = FLOOD.surgeS * F60;
    const down = frame - R.floodAt > end ? Math.max(0, 1 - (frame - R.floodAt - end) / SURGE.fall) : 1;
    R.surge = up * down;
    surge.position.set(0, SHOAL.h - 1.2 + (SURGE.crest + 1.2) * R.surge + SURGE.pulse * Math.sin(frame * 0.18) * R.surge, 0);
    // the white horses down the river (N → S, 8 m/s), each its lane
    for (const fm of foam) {
      const tt = t - fm.delay;
      const y = FLOOD.foam.from - (tt + 4) * FLOOD.foam.speed;
      const vis = tt > -4 && y > FLOOD.foam.to;
      fm.m.visible = vis && R.surge > 0.02;
      if (!fm.m.visible) continue;
      const x = bruinenX(y) + fm.lane;
      fm.m.position.set(x, BRUINEN.level + 0.1 * Math.sin(frame * 0.2 + fm.delay * 5), -y);
      // (yaw 0 faces +Z: downstream, south)
      fm.m.rotation.set(0, 0, Math.sin(frame * 0.15 + fm.delay) * 0.06);
      fm.m.scale.setScalar(fm.scale);
      if (frame % 40 === Math.round(fm.delay * 10) % 40) play('swoosh_big', x, y, -6);
    }
    // the band: deadly below the crest while the surge stands
    if (R.surge > 0.6 && hf.alive) {
      const [x, y] = heroMap();
      if (inFloodBand(x, y) && hero.actor.y < SHOAL.h + SURGE.crest) drown(frame);
    }
    for (const e of R.riders) {
      if (R.swept.has(e) || e.removed) continue;
      if (R.surge > 0.6 && inFloodBand(e.actor.x, -e.actor.z)) sweep(e, frame);
    }
    // the 20th second: the wave reaches in and takes the Riders wherever they stand (TERV-2 10.1)
    if (frame - R.floodAt >= end) for (const e of R.riders) if (!R.swept.has(e)) sweep(e, frame);
    if (frame - R.floodAt >= end + SURGE.fall && R.riders.every((e) => R.swept.has(e))) finish(frame);
  }
  function drown(frame) {
    stats.drowned++;
    R.killedBy = 'flood';
    R.log.push({ f: frame, ev: 'drowned', warnSeen: R.warnSeen, floodAt: R.floodAt });
    toast(LINES_FORD.drowned, 200);
    hf.hp = 0;
    startDeath(hf, frame);
  }
  function finish(frame) {
    const water = R.riders.length === 2 && R.riders.every((e) => e.floodSweep?.wasBroken);
    R.branch = water ? 'water' : 'survive';
    R.mode = 'done';
    stats.wins++;
    R.log.push({ f: frame, ev: 'win', branch: R.branch });
    FL.done = true;
    FL.branch = R.branch;
    if (water) FL.bow = true; // Glorfindel's elven bow at the porch (W-53 hands it over)
    if (!FL.reward) {
      FL.reward = true;
      const rw = FLOOD.rewards[R.branch];
      state.xp += rw.xp;
      if (state.stats) state.stats.xpGained = (state.stats.xpGained || 0) + rw.xp;
      PS.giveLoot(state, { id: 'ancientWork', n: rw.ancientWork });
      ctx.bus.emit('progression:xp', { xp: rw.xp, total: state.xp, type: `flood-${R.branch}`, id: 'flood' });
      setTimeout(() => toast(water ? LINES_FORD.rewardWater(rw.xp) : LINES_FORD.rewardSurvive(rw.xp), 360), ctx.qa ? 0 : 1800);
    }
    features?.advance?.('set');
    showBar(false);
    ford?.setTrailShut(false);
    ford?.sync();
    hud?.banner?.(water ? LINES_FORD.winWater : LINES_FORD.winSurvive, true, 'big');
    setTimeout(() => toast(LINES_FORD.silence, 320), ctx.qa ? 0 : 4200);
    surge.visible = false;
    for (const f of foam) f.m.visible = false;
    glorfindel.m.visible = false;
    glorfindel.light?.setLit?.(false);
    setMarkGlow(0);
    if (timerEl) timerEl.style.display = 'none';
    ctx.bus.emit('flood:cue', { cue: 'win', branch: R.branch, frame });
    save();
  }

  // --- the fight's beats: the cries in turn, the pincer ---------------------------------------------------------------
  function stepFight(frame) {
    const live = R.riders.filter((e) => !e.removed && !R.broken.has(e) && !R.swept.has(e));
    if (frame % 30 === 0) for (const e of live) hunt(e, frame);
    // 10.2 #3: the two cry in turn, at most once per 10 s, when the hero is 3.5–15 m away
    if (frame >= R.nextCry && live.length) {
      const e = live[R.cryTurn % live.length];
      const d = Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z);
      if (d >= 3.5 && d <= 15 && e.brain?.force && e.fighter.act?.kind !== 'attack') {
        e.brain.force('shriek');
        R.cryTurn++;
        stats.cries++;
        R.nextCry = frame + FLOOD.cryEveryF;
      } else R.nextCry = frame + 60;
    }
    // 10.2 #4: the pincer — both within 6 m: the 40 f signal, then #1 and 20 f later #2
    const P = FLOOD.pincer;
    if (!R.pincer && live.length === 2 && frame >= R.nextPincer && hf.alive) {
      const near = live.every((e) => Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) <= P.within);
      const free = live.every((e) => e.fighter.act?.kind !== 'attack');
      if (near && free) {
        R.pincer = { at: frame, a: live[0], b: live[1], phase: 'signal' };
        stats.pincers++;
        R.log.push({ f: frame, ev: 'pincer' });
        ctx.bus.emit('flood:cue', { cue: 'pincer', frame });
        for (const e of live) {
          const p = ctx.feel?.particles;
          if (p) {
            p.now = frame + 1;
            p.burst('spark', e.actor.x, e.actor.y + 2.0, e.actor.z, 0, 0.5, 0, 0);
          }
        }
        play('cue_swish', (hero.actor.x), -hero.actor.z, -2);
      }
    }
    const pc = R.pincer;
    if (pc) {
      const t = frame - pc.at;
      if (pc.phase === 'signal' && t >= P.signalF) {
        pc.a.brain?.force?.('slash');
        pc.phase = 'a';
      } else if (pc.phase === 'a' && t >= P.signalF + P.delayF) {
        pc.b.brain?.force?.('smash');
        pc.phase = 'done';
        R.pincer = null;
        R.nextPincer = frame + P.everyF;
      }
    }
    // the bar: both resolves together
    let sum = 0;
    for (const e of R.riders) sum += R.broken.has(e) || R.swept.has(e) ? 0 : Math.max(0, e.brain?.rd?.resolve ?? 0);
    barFighter.hp = sum;
  }

  // --- the HUD timer ---------------------------------------------------------------------------------------------------
  let lastShown = -1;
  function stepTimer(frame) {
    if (!timerEl) return;
    const on = R.mode === 'fight' || R.mode === 'warn';
    if (!on) {
      if (timerEl.style.display !== 'none') timerEl.style.display = 'none';
      return;
    }
    const s = Math.max(0, Math.ceil((R.floodAt - frame) / F60));
    if (s !== lastShown) {
      lastShown = s;
      timerEl.textContent = LINES_FORD.timer(s);
      timerEl.style.color = s <= FLOOD.warnS ? '#ffd9a0' : '#e9eef2';
    }
    if (timerEl.style.display === 'none' && Q?.get?.('hud') !== '0') timerEl.style.display = 'block';
  }

  // --- the step ------------------------------------------------------------------------------------------------------
  let starting = false;
  function step(frame) {
    R.frame = frame;
    if (R.mode === 'done') {
      stepSwept(frame);
      return;
    }
    if (R.mode === 'idle') {
      if (!hf.alive || starting) return;
      const [x, y] = heroMap();
      if (onShoal(x, y)) {
        starting = true;
        start(frame).finally(() => {
          starting = false;
        });
      }
      return;
    }
    for (const h of R.horses) h.step?.(frame);
    // the hero fell during the try: it is lost — nothing more happens until the area's reset (onReset)
    if (!hf.alive && R.mode !== 'lost') {
      R.mode = 'lost';
      R.log.push({ f: frame, ev: 'lost' });
      showBar(false);
    }
    if (R.mode === 'lost') {
      stepSwept(frame);
      return;
    }
    if (R.mode === 'fight' || R.mode === 'warn') {
      stepFight(frame);
      if (R.mode === 'fight' && frame >= R.warnAt) R.mode = 'warn';
    }
    if (R.mode === 'warn') {
      warn(frame);
      if (frame >= R.floodAt) beginFlood(frame);
    }
    if (R.mode === 'flood') stepFlood(frame);
    stepSwept(frame);
    stepTimer(frame);
  }
  function render() {
    if (!R.horses.length) return;
    const cam = ctx.camera?.position;
    for (const h of R.horses) h.render?.(cam);
  }
  /** The hero fell (or rested): the try is over — the Riders gone, the timer back; a new try from the shoal's edge. */
  function onReset() {
    if (R.mode === 'done') return;
    despawnRiders();
    R.mode = 'idle';
    R.pincer = null;
    R.surge = 0;
    surge.visible = false;
    for (const f of foam) f.m.visible = false;
    glorfindel.m.visible = false;
    glorfindel.light?.setLit?.(false);
    setMarkGlow(0);
    showBar(false);
    ford?.setTrailShut(false);
    if (timerEl) timerEl.style.display = 'none';
  }

  return {
    R,
    stats,
    foam,
    surge,
    marks,
    step,
    render,
    onReset,
    get riders() {
      return R.riders;
    },
    /** QA: jump the clock — `s` seconds since the fight's start (the flood at FLOOD.timerS). */
    skipTo(s, frame) {
      if (R.mode !== 'fight' && R.mode !== 'warn') return false;
      const now = frame ?? R.frame ?? 0;
      const shift = Math.round(R.t0 + s * F60 - now);
      R.t0 -= shift;
      R.floodAt -= shift;
      R.warnAt -= shift;
      return true;
    },
    state: () => ({
      mode: R.mode,
      t: R.t0 >= 0 ? +(((R.frame ?? 0) - R.t0) / F60).toFixed(2) : null,
      floodAt: R.floodAt,
      warnAt: R.warnAt,
      warnSeen: R.warnSeen,
      surge: +R.surge.toFixed(2),
      branch: R.branch,
      done: !!FL.done,
      tries: FL.tries,
      riders: R.riders.map((e) => ({ id: e.fighter.id, resolve: Math.round(e.brain?.rd?.resolve ?? -1), mode: e.brain?.rd?.mode, broken: R.broken.has(e), swept: R.swept.has(e), x: +e.actor.x.toFixed(1), y: +(-e.actor.z).toFixed(1) })),
      log: R.log.slice(-24),
      stats: { ...stats },
    }),
    dispose() {
      offInv();
      despawnRiders();
      showBar(false);
      timerEl?.remove();
      scene.remove(group);
      for (const f of foam) f.m.geometry.dispose();
      surge.geometry.dispose();
      marks.geometry.dispose();
      glorfindel.m.geometry.dispose();
    },
  };
}

