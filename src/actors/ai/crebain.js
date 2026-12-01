// Ú-20, the crebain flock (W-51d; TERV-2b the Ú-20 sheet, 4.8; data src/data/enemies/crebain.js). It does not fight:
//   beat      the flock drifts round its home on a `wander` m circle, `height` m up; the birds orbit its centre with a
//             light separation (a cheap boid: ≤ 30 birds, O(n²) — far under the 0.1 ms budget)
//   sky eye   a `sight` m circle on the ground under the flock (a faint dark patch, its rim darker; it reddens with
//             the notice meter). The hero inside it and NOT hidden fills the meter one per frame; out of it (or hidden)
//             it falls by `decay` per frame — `see` (120 f = 2 s) of CONTINUOUS sight raises the ALARM. Hidden: the
//             area's shelter (`ctx.crebainArena.shelter(x, z)`: a tree's crown, a cliff's foot), the smoke (the
//             smoking tow — env.smokeBlocks between the flock and him), crouched in cover (the cover system's
//             `fighter.hidden`: the tall fern)
//   alarm     'crebain:alarm' { id, x, z, frame, by } + the cawing; THE CALL: the area's `ctx.crebainArena.onAlarm(info)`
//             (true: the area brought its own +1 group), else the nearest UNAWARE group (a pack — the wolves, the
//             wargs, the wolf-riders — within summonR.beasts, a band — the orcs, anyone else — within summonR.others):
//             its home moves to the hero's spot and it comes (the beasts hunting at once, a band at a run to look);
//             'crebain:summon' { id, n, group, frame }. Then the flock circles over the hero for `follow` f, cawing,
//             and back to its beat; another alarm only after `rearm` f
//   shot      a projectile of the hero's (the throw pool — a knife, a stone; later the arrows) through a bird: the bird
//             falls ('crebain:bird' { xp }), and the alarm comes `scatter.window` f later — unless `scatter.hits`
//             birds were hit within that window: the flock SCATTERS without a cry (the fighter's death: the kill
//             credit, `xp` 40). The bow (W-17e) may call brain.crebain.hitBird(frame) itself
//   arrows    W-75: the flock is a SKY TARGET of the bow (world.skyTargets: { birds, targetable(), predict() } — the
//             bow's flying-target assist lobs the arrows at a bird, src/combat/bow.js); the bow's arrows are tested here
//             like the throws (bow.birdHit spends the arrow). A volley's / an IJ-15 fan's hits carry their `burst` id:
//             one volley counts as the same 0.5 s (createFlockCore; data `scatter.burstHold`). Every bird shot pays its
//             `birdXp` (5) through the area's `ctx.crebainArena.onBird(info)` (the save's xp); the view marks the bird
//             the hero's aim is on (a thin pale ring, the birds' own program)
// The view: ONE instanced mesh for the birds (the flap is the instance's vertical scale: the wings are the only
// height in the bird) + the ground patch (a radial grid laid on the ground). Both made once, warmed with the scene.
// The flock's fighter is out of reach: no physics body, 40 m up, invulnerable, no lock-on, the figure hidden.
// QA / debug: brain.crebain (state, stats, `see(frames)`, `hitBird(frame)`, `summonNow(frame)`, birds[]).
import { startDeath } from '../../combat/actions.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createBrain } from './brain.js';

const UNAWARE = new Set(['idle', 'return', 'investigate']);

/**
 * The flock's notice / alarm / scatter rules (pure; the AI feeds it every step). cfg = def.flock.
 *   step(frame, sees) → null | 'alarm'          sees: the hero inside the eye and not hidden this frame
 *   hit(frame, burst) → null | 'scatter'        a bird struck; W-75 `burst`: the volley's id (0: a single shot) — the
 *                                               hits of ONE volley add up as if in the same 0.5 s [értelmezés]
 *   due(frame, pending) → null | 'alarm'        the held alarm of a single shot, when its window has passed; W-75:
 *                                               `pending(burst)` true → it waits for the volley's arrows still to
 *                                               come (≤ scatter.burstHold f more)
 */
export function createFlockCore(cfg) {
  const C = {
    meter: 0, seenFrom: -1, mode: 'watch', alarmAt: -1, alarms: 0, rearmAt: 0, hits: [], heldAlarm: -1, scattered: false, shotBirds: 0, burst: 0, burstHits: 0,
    step(frame, sees) {
      if (C.scattered) return null;
      if (sees) {
        if (C.meter === 0) C.seenFrom = frame;
        C.meter++;
      } else {
        C.meter = Math.max(0, C.meter - cfg.decay);
        if (C.meter === 0) C.seenFrom = -1;
      }
      if (C.mode === 'follow' && frame - C.alarmAt >= cfg.follow) C.mode = 'watch';
      if (C.meter >= cfg.see && frame >= C.rearmAt) return C.alarm(frame);
      return null;
    },
    alarm(frame) {
      C.mode = 'follow';
      C.alarmAt = frame;
      C.alarms++;
      C.rearmAt = frame + cfg.rearm;
      C.meter = 0;
      C.heldAlarm = -1;
      C.burst = 0;
      C.burstHits = 0;
      return 'alarm';
    },
    hit(frame, burst = 0) {
      if (C.scattered) return null;
      C.shotBirds++;
      C.hits.push(frame);
      while (C.hits.length && frame - C.hits[0] >= cfg.scatter.window) C.hits.shift();
      let n = C.hits.length;
      if (burst) {
        if (burst !== C.burst) {
          C.burst = burst;
          C.burstHits = 0;
        }
        C.burstHits++;
        if (C.burstHits > n) n = C.burstHits;
      }
      if (n >= cfg.scatter.hits) {
        C.scattered = true;
        C.mode = 'scatter';
        C.heldAlarm = -1;
        return 'scatter';
      }
      if (C.heldAlarm < 0) C.heldAlarm = frame + cfg.scatter.window;
      return null;
    },
    due(frame, pending = null) {
      if (C.scattered || C.heldAlarm < 0 || frame < C.heldAlarm) return null;
      if (C.burst && pending && pending(C.burst) && frame < C.heldAlarm + (cfg.scatter.burstHold || 0)) return null;
      return C.alarm(frame);
    },
  };
  return C;
}

/** The nearest unaware group (a pack or a band) to (x, z): { key, members, d } | null. */
export function nearestGroup(enemies, x, z, R, self = null) {
  const groups = new Map();
  for (const e of enemies) {
    if (e === self || e.removed || !e.fighter?.alive || !e.brain || e.def?.family === 'bird') continue;
    if (e.brain.rider?.mounted) continue; // (a mounted rider follows its warg)
    const key = e.brain.pack || e.opts?.band || null;
    if (!key) continue;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, members: [], d: Infinity, aware: false, beasts: false }));
    g.members.push(e);
    if (!UNAWARE.has(e.brain.state)) g.aware = true;
    if (e.brain.wolf) g.beasts = true;
    g.d = Math.min(g.d, Math.hypot(e.actor.x - x, e.actor.z - z));
  }
  let best = null;
  for (const g of groups.values()) {
    if (g.aware || g.d > (g.beasts ? R.beasts : R.others)) continue;
    if (!best || g.d < best.d) best = g;
  }
  return best;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const FL = def.flock;
  const f = enemy.fighter;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || f.world?.bus || null;
  const rng = enemy.rng || env.rng || null;
  const rnd = () => (rng ? rng.next() : 0.5);
  const N = Math.max(FL.min, Math.min(FL.max, enemy.opts?.birds ?? FL.birds));
  const home = { x: enemy.opts?.x ?? f.actor.x, z: enemy.opts?.z ?? f.actor.z };
  const brain = createBrain(enemy, env, { static: true, decide: (b, frame) => think(frame) });
  enemy.tierLock = true; // (W-57: the 2 s meter needs every step)
  enemy.lockable = false;
  // out of reach: no body, 40 m up, invulnerable, a hurtbox under the world, hidden
  if (env.phys && enemy.body) env.phys.removeBody(enemy.body);
  f.infiniteHp = true;
  f.act.invulnerable = true;
  f.hurtbox = createCustomHurtbox([{ part: 'torso', a: [0, -60, 0], b: [0, -60, 0], r: 0.01 }]);
  const y40 = (f.actor.y || 0) + 40;
  enemy.body?.teleport?.(home.x, y40, home.z);
  f.actor.y = y40;
  if (enemy.root) enemy.root.visible = false;
  // (the death clip of the hidden figure: the bind pose — enemy.js restClip's)
  const lib = enemy.anim?.lib;
  if (lib && lib.has && !lib.has('rest_bind')) lib.add({ name: 'rest_bind', rig: 'humanoid27', fps: 60, frames: 2, loop: true, keys: {}, events: [] });
  brain.alert = () => {}; // (an alarm round it does not make a fighter of it)
  brain.onNoise = () => false;

  const groundAt = (x, z) => {
    const g = ctx.crebainArena?.groundY ? ctx.crebainArena.groundY(x, z) : env.phys?.groundHeight?.(x, 60, z);
    return Number.isFinite(g) ? g : 0;
  };
  const core = createFlockCore(FL);
  const C = {
    core, n: N, alive: N, cx: home.x, cz: home.z, cy: groundAt(home.x, home.z) + FL.height, gy: groundAt(home.x, home.z), beat: rnd() * Math.PI * 2,
    sees: false, hidden: null, summons: 0, summoned: 0, scatters: 0, birdsShot: 0, lastAlarm: null, birds: [], scatterAt: -1, gone: false,
    pcx: home.x, pcz: home.z, frame: 0, birdXp: 0, arrowHits: 0,
  };
  brain.crebain = C;
  for (let i = 0; i < N; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = FL.spread * (0.4 + 0.6 * rnd());
    const b = { a, rr, w: (0.012 + 0.01 * rnd()) * (rnd() < 0.5 ? -1 : 1), h: (rnd() - 0.5) * 2.2, ph: rnd() * Math.PI * 2, fr: 0.16 + 0.05 * rnd(), x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, down: -1, live: true };
    b.x = b.px = C.cx + Math.cos(a) * rr;
    b.y = b.py = C.cy + b.h;
    b.z = b.pz = C.cz + Math.sin(a) * rr;
    C.birds.push(b);
  }
  const emit = (t, p) => bus?.emit(t, p);
  const cue = (name, frame, value = 0) => emit('crebain:cue', { id: enemy.id, cue: name, frame, value, x: C.cx, z: C.cz });

  // ---------------------------------------------------------------------------------------------- the senses
  function hiddenFrom(h) {
    if (h.hidden) return 'cover';
    const A = ctx.crebainArena;
    if (A?.shelter && A.shelter(h.actor.x, h.actor.z)) return 'shelter';
    if (env.smokeBlocks && env.smokeBlocks(C.cx, C.cy, C.cz, h.actor.x, h.actor.y + 1, h.actor.z)) return 'smoke';
    return null;
  }
  function sees() {
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      if (Math.hypot(h.actor.x - C.cx, h.actor.z - C.cz) > FL.sight) continue;
      const hid = hiddenFrom(h);
      C.hidden = hid;
      if (!hid) return h;
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------- the call
  /** The alarm: the area's own group, or the nearest unaware one comes to the hero's spot. */
  function summon(frame, h) {
    const x = h ? h.actor.x : C.cx;
    const z = h ? h.actor.z : C.cz;
    const info = { flock: enemy, id: enemy.id, x, z, frame, within: FL.call };
    if (ctx.crebainArena?.onAlarm && ctx.crebainArena.onAlarm(info) === true) {
      C.summons++;
      emit('crebain:summon', { id: enemy.id, n: -1, group: 'area', frame });
      return -1;
    }
    const list = ctx.actors?.enemies || env.enemies?.() || [];
    const g = nearestGroup(list, x, z, FL.summonR, enemy);
    if (!g) return 0;
    let n = 0;
    for (const m of g.members) {
      const B = m.brain;
      m.spawn = { x, z, yaw: m.spawn?.yaw ?? 0 };
      if (B.wolf) {
        rushIn(m, x, z, frame);
      } else {
        B.state = 'investigate';
        B.lure = { x, z, from: frame, until: frame + FL.call + 360, arrived: -1, yaw: null, item: 'crebain' };
        B.regenFrom = -1;
        hurry(m);
      }
      n++;
    }
    C.summons++;
    C.summoned += n;
    emit('crebain:summon', { id: enemy.id, n, group: typeof g.key === 'string' ? g.key : g.key?.id ?? 'pack', frame });
    return n;
  }
  /**
   * A summoned beast (a wolf, a warg, a wolf-rider) gallops to the spot (its own leash would turn it home from that far:
   * the run-in steers it until it is within `near` m), then it hunts from there (combat, the hero just seen).
   */
  function rushIn(m, x, z, frame) {
    // (W-57: an unaware enemy far off thinks at 2 Hz — the run-in needs every step: tier A while it runs)
    m.crebainRush = { x, z, until: frame + FL.call, near: 12, lock: m.tierLock };
    m.tierLock = true;
    m.brain.state = 'return';
    if (m.crebainRushHooked) return;
    m.crebainRushHooked = true;
    const step0 = m.brain.step;
    m.brain.step = (fr) => {
      step0(fr);
      const R = m.crebainRush;
      if (!R || !m.fighter.alive) return;
      const dx = R.x - m.actor.x;
      const dz = R.z - m.actor.z;
      const d = Math.hypot(dx, dz);
      if (fr >= R.until || d <= R.near || m.brain.state === 'combat' || m.brain.state === 'alert') {
        m.crebainRush = null;
        m.tierLock = R.lock;
        if (m.brain.state !== 'combat') {
          m.brain.state = 'combat';
          m.brain.target = env.heroes()[0] || m.brain.target;
          m.brain.lastSeen = fr;
        }
        return;
      }
      if (m.fighter.act.kind !== 'idle') return;
      m.brain.state = 'return';
      const v = (m.def.move?.charge ?? 7) * 0.9;
      const w = m.want;
      w.vx = (dx / d) * v;
      w.vz = (dz / d) * v;
      w.yaw = Math.atan2(dx, dz);
      w.turn = true;
    };
  }
  /** A summoned band member runs to the spot (its walk raised to a run while it goes there). */
  function hurry(m) {
    if (m.crebainHurry) return;
    m.crebainHurry = true;
    const step0 = m.brain.step;
    m.brain.step = (frame) => {
      step0(frame);
      const B = m.brain;
      if (B.state !== 'investigate' || !B.lure || B.lure.item !== 'crebain' || B.lure.arrived >= 0) return;
      const w = m.want;
      const v = Math.hypot(w.vx, w.vz);
      const run = Math.max(3.6, (m.def.move?.charge ?? 4) * 0.85);
      if (v > 1e-3 && v < run) {
        w.vx *= run / v;
        w.vz *= run / v;
      }
    };
  }
  function raise(frame, by, h) {
    const x = h ? h.actor.x : C.cx;
    const z = h ? h.actor.z : C.cz;
    C.lastAlarm = { frame, by, x, z };
    emit('crebain:alarm', { id: enemy.id, x, z, frame, by, from: core.seenFrom });
    cue('caw', frame, 2);
    summon(frame, h);
  }

  // ---------------------------------------------------------------------------------------------- the shots
  /** A bird struck (a projectile, or the bow's own call): it falls; the rules decide the alarm / the scatter. */
  C.hitBird = (frame, b = null, burst = 0) => {
    if (core.scattered) return null;
    const bird = b || C.birds.find((x) => x.live);
    if (!bird) return null;
    bird.live = false;
    bird.down = frame;
    bird.vx = 0;
    bird.vy = 0;
    bird.vz = 0;
    C.alive--;
    C.birdsShot++;
    C.birdXp += FL.birdXp;
    const info = { id: enemy.id, frame, xp: FL.birdXp, left: C.alive, x: bird.x, y: bird.y, z: bird.z, burst };
    emit('crebain:bird', info);
    ctx.crebainArena?.onBird?.(info); // (W-75: the area pays the bird's xp into the save)
    const r = core.hit(frame, burst);
    if (r === 'scatter') scatter(frame);
    return r;
  };
  function scatter(frame) {
    C.scatters++;
    C.scatterAt = frame;
    cue('scatter', frame);
    emit('crebain:scatter', { id: enemy.id, frame, xp: def.xp });
    for (const b of C.birds) {
      if (!b.live) continue;
      const a = Math.atan2(b.z - C.cz, b.x - C.cx);
      b.vx = Math.cos(a) * 9;
      b.vz = Math.sin(a) * 9;
      b.vy = 4 + rnd() * 2;
    }
    // the kill credit (progression: 'combat:phase' death → xp 40, the bestiary)
    f.infiniteHp = false;
    f.act.invulnerable = false;
    f.hp = 0;
    startDeath(f, frame);
  }
  const SEG = { x: 0, y: 0, z: 0 };
  /** The first live bird the projectile's last step (p.px … p.x) passed within birdR of, or null. */
  function birdOn(p) {
    const r2 = FL.birdR * FL.birdR;
    const sx = p.x - p.px;
    const sy = p.y - p.py;
    const sz = p.z - p.pz;
    const ll = sx * sx + sy * sy + sz * sz;
    for (const b of C.birds) {
      if (!b.live) continue;
      let u = ll > 1e-9 ? ((b.x - p.px) * sx + (b.y - p.py) * sy + (b.z - p.pz) * sz) / ll : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      SEG.x = p.px + sx * u - b.x;
      SEG.y = p.py + sy * u - b.y;
      SEG.z = p.pz + sz * u - b.z;
      if (SEG.x * SEG.x + SEG.y * SEG.y + SEG.z * SEG.z <= r2) return b;
    }
    return null;
  }
  function projectiles(frame) {
    const pool = f.world?.throws?.pool;
    if (pool) {
      for (const p of pool) {
        if (!p.live || p.visual || !p.owner || p.owner.team === 'enemy') continue;
        const b = birdOn(p);
        if (!b) continue;
        p.live = false;
        p.landed = false;
        emit('combat:throw', { phase: 'impact', frame, item: p.item, pid: p.pid, fid: p.owner.id, player: p.owner.player, x: b.x, y: b.y, z: b.z, vx: p.vx, vy: p.vy, vz: p.vz, victim: enemy.id, guard: null, bird: true });
        C.hitBird(frame, b);
        if (core.scattered) return;
      }
    }
    // W-75: the bow's arrows (the flying-target assist aims them; any bird an arrow passes through falls)
    const bow = f.world?.bow;
    if (!bow) return;
    for (const p of bow.pool) {
      if (!p.live || !p.owner || p.owner.team === 'enemy') continue;
      const b = birdOn(p);
      if (!b) continue;
      bow.birdHit(p, frame, enemy.id, b);
      C.arrowHits++;
      C.hitBird(frame, b, p.burst || 0);
      if (core.scattered) return;
    }
  }
  /** W-75: is a volley (burst) of the bow still to come? (the held alarm waits for it) */
  const pending = (burst) => !!f.world?.bow?.burstPending?.(burst);

  // ---------------------------------------------------------------------------------------------- W-75: the sky target
  const W = f.world || null;
  C.targetable = () => !core.scattered && !C.gone && C.alive > 0 && f.alive;
  /**
   * The bird's spot `n` frames on (into out {x, y, z}): its own orbit stepped forward (the flock's centre at its
   * present drift, the separation left out) — what stepBirds would do.
   */
  C.predict = (b, n, out) => {
    let x = b.x;
    let y = b.y;
    let z = b.z;
    let vx = b.vx;
    let vy = b.vy;
    let vz = b.vz;
    let a = b.a;
    let cx = C.cx;
    let cz = C.cz;
    const dcx = C.cx - C.pcx;
    const dcz = C.cz - C.pcz;
    for (let k = 1; k <= n; k++) {
      a += b.w;
      cx += dcx;
      cz += dcz;
      const tx = cx + Math.cos(a) * b.rr;
      const ty = C.cy + b.h + Math.sin((C.frame + k) * 0.02 + b.ph) * 0.4;
      const tz = cz + Math.sin(a) * b.rr;
      vx += (tx - x) * 0.06 - vx * 0.08;
      vy += (ty - y) * 0.06 - vy * 0.08;
      vz += (tz - z) * 0.06 - vz * 0.08;
      x += vx * 0.25;
      y += vy * 0.25;
      z += vz * 0.25;
    }
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  };
  if (W) {
    if (!W.skyTargets) W.skyTargets = [];
    W.skyTargets.push(C);
  }
  const unregister = () => {
    const L = W?.skyTargets;
    const i = L ? L.indexOf(C) : -1;
    if (i >= 0) L.splice(i, 1);
  };
  /** The bird the hero's aim is on now (the view's marker) — the bow's choice, when it is one of ours. */
  C.marked = () => {
    const P = W?.players;
    if (!P || !W.bow) return null;
    for (let i = 0; i < P.length; i++) {
      const sk = W.bow.skyOf(P[i]);
      if (sk && sk.prov === C && sk.bird.live) return sk.bird;
    }
    return null;
  };

  // ---------------------------------------------------------------------------------------------- the step
  let lastGround = -1e9;
  function think(frame) {
    if (C.gone) return;
    C.frame = frame;
    C.pcx = C.cx;
    C.pcz = C.cz;
    // the flock's centre: its beat, or over the hero after an alarm
    const h0 = env.heroes()[0] || null;
    let tx;
    let tz;
    let sp = FL.speed;
    if (core.mode === 'follow' && h0) {
      tx = h0.actor.x;
      tz = h0.actor.z;
      sp = FL.followSpeed;
    } else {
      C.beat += (FL.speed / Math.max(4, FL.wander)) / 60;
      tx = home.x + Math.cos(C.beat) * FL.wander;
      tz = home.z + Math.sin(C.beat) * FL.wander;
    }
    if (!core.scattered) {
      const dx = tx - C.cx;
      const dz = tz - C.cz;
      const d = Math.hypot(dx, dz);
      const st = Math.min(d, sp / 60);
      if (d > 1e-4) {
        C.cx += (dx / d) * st;
        C.cz += (dz / d) * st;
      }
      if (frame - lastGround >= 10) {
        lastGround = frame;
        C.gy = groundAt(C.cx, C.cz);
      }
      C.cy += (C.gy + FL.height - C.cy) * 0.05;
    }
    stepBirds(frame);
    if (core.scattered) {
      if (frame - C.scatterAt > 240) C.gone = true;
      return;
    }
    projectiles(frame);
    if (core.scattered) return;
    const h = sees();
    C.sees = !!h;
    if (core.step(frame, !!h) === 'alarm') raise(frame, 'sight', h);
    if (core.due(frame, pending) === 'alarm') raise(frame, 'shot', h0);
    // the cawing now and then (more while it watches him / follows)
    if (frame % (core.meter > 0 || core.mode === 'follow' ? 90 : 300) === 0) cue('caw', frame, core.meter > 0 ? 1 : 0);
  }
  function stepBirds(frame) {
    const n = C.birds.length;
    for (let i = 0; i < n; i++) {
      const b = C.birds[i];
      b.px = b.x;
      b.py = b.y;
      b.pz = b.z;
      if (!b.live) {
        // the shot bird falls
        if (b.down >= 0) {
          b.vy -= 9.8 / 60;
          b.y += b.vy / 60;
          if (b.y < C.gy - 0.5) b.down = -1;
        }
        continue;
      }
      if (core.scattered) {
        b.x += b.vx / 60;
        b.y += b.vy / 60;
        b.z += b.vz / 60;
        continue;
      }
      b.a += b.w;
      let tx = C.cx + Math.cos(b.a) * b.rr;
      const ty = C.cy + b.h + Math.sin(frame * 0.02 + b.ph) * 0.4;
      let tz = C.cz + Math.sin(b.a) * b.rr;
      // a light separation from the next two birds
      for (let k = 1; k <= 2; k++) {
        const o = C.birds[(i + k) % n];
        const dx = b.x - o.x;
        const dz = b.z - o.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.8 && d2 > 1e-6) {
          tx += dx * 0.6;
          tz += dz * 0.6;
        }
      }
      b.vx += (tx - b.x) * 0.06 - b.vx * 0.08;
      b.vy += (ty - b.y) * 0.06 - b.vy * 0.08;
      b.vz += (tz - b.z) * 0.06 - b.vz * 0.08;
      b.x += b.vx * 0.25;
      b.y += b.vy * 0.25;
      b.z += b.vz * 0.25;
    }
  }
  // after the scatter (the fighter dead: the brain no longer decides) the birds fly on until they are gone
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    stepAI0(frame);
    if (!f.alive && core.scattered && !C.gone) {
      stepBirds(frame);
      if (frame - C.scatterAt > 240) C.gone = true;
    }
  };
  C.see = (frames) => {
    const h = env.heroes()[0];
    if (!h) return;
    C.cx = h.actor.x;
    C.cz = h.actor.z;
    void frames;
  };
  C.summonNow = (frame) => summon(frame, env.heroes()[0] || null);

  // ---------------------------------------------------------------------------------------------- the view
  const view = ctx.THREE && ctx.scene ? createFlockView(ctx, C, FL) : null;
  C.view = view;
  const render0 = enemy.render;
  if (typeof render0 === 'function') {
    enemy.render = (alpha, cam) => {
      render0(alpha, cam);
      if (enemy.root) enemy.root.visible = false;
      view?.render(alpha, core, cam);
    };
  }
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    unregister();
    view?.dispose();
    dispose0?.();
  };
  return brain;
}

/** The flock's view: the birds (one InstancedMesh) and the ground patch of its eye. */
function createFlockView(ctx, C, FL) {
  const THREE = ctx.THREE;
  const N = C.birds.length;
  // a bird: a flat body diamond (y = 0) and two wings whose tips are the only height — the flap is the instance's
  // vertical scale (−1 … 1). Wingspan 1.1 m × the instance scale 0.8.
  const v = [
    0, 0, 0.32, 0.07, 0, 0, 0, 0, -0.3, // the body (right half)
    0, 0, 0.32, 0, 0, -0.3, -0.07, 0, 0, // the body (left half)
    0.05, 0, 0.1, 0.55, 0.22, -0.05, 0.05, 0, -0.12, // the right wing
    -0.05, 0, 0.1, -0.05, 0, -0.12, -0.55, 0.22, -0.05, // the left wing
    0, 0, -0.22, 0.12, 0, -0.42, -0.12, 0, -0.42, // the tail
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ color: 0x15161b, side: THREE.DoubleSide, name: 'w51d-crebain' });
  const mesh = new THREE.InstancedMesh(g, mat, N);
  mesh.name = 'w51d-crebain-birds';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // the eye's patch: a radial grid (rings × segments), RGBA vertex colours (the rim darker), laid on the ground
  const RINGS = [0, 0.45, 0.8, 0.93, 0.975, 1.0];
  const ALPHA = [0.16, 0.16, 0.18, 0.28, 0.4, 0];
  const SEGS = 36;
  const pos = new Float32Array(RINGS.length * SEGS * 3);
  const col = new Float32Array(RINGS.length * SEGS * 4);
  const idx = [];
  for (let r = 0; r < RINGS.length; r++) for (let s = 0; s < SEGS; s++) {
    const i = r * SEGS + s;
    col.set([1, 1, 1, ALPHA[r]], i * 4);
    if (r > 0) {
      const a = (r - 1) * SEGS + s;
      const b = (r - 1) * SEGS + ((s + 1) % SEGS);
      const c = r * SEGS + s;
      const d = r * SEGS + ((s + 1) % SEGS);
      idx.push(a, c, b, b, c, d);
    }
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(col, 4));
  pg.setIndex(idx);
  const pmat = new THREE.MeshBasicMaterial({ color: 0x08090d, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, name: 'w51d-crebain-eye' });
  const patch = new THREE.Mesh(pg, pmat);
  patch.name = 'w51d-crebain-eye';
  patch.frustumCulled = false;
  patch.renderOrder = 2;
  // W-75: the aim's marker — a thin pale ring round the bird the hero's arrow would go at, facing the camera, and its
  // twin lying on the ground under the bird (the 3/4 camera often has the bird itself off the top / bottom of the
  // picture; the flock is read on the ground anyway — its eye). The birds' own material kind (an instanced MeshBasic,
  // double-sided: the same program — nothing new to compile), drawn on top.
  const rg = new THREE.RingGeometry(0.62, 0.74, 20);
  const rmat = new THREE.MeshBasicMaterial({ color: 0xf0e4bc, side: THREE.DoubleSide, depthTest: false, depthWrite: false, name: 'w75-flock-aim-mark' });
  const mark = new THREE.InstancedMesh(rg, rmat, 2);
  mark.name = 'w75-flock-aim-mark';
  mark.frustumCulled = false;
  mark.renderOrder = 6;
  mark.count = 0;
  ctx.scene.add(mesh);
  ctx.scene.add(patch);
  ctx.scene.add(mark);
  const M4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();
  const COL = new THREE.Color();
  const BASE = new THREE.Color(0x08090d);
  const RED = new THREE.Color(0x7a1a10);
  let laidAt = { x: 1e9, z: 1e9 };
  let frame = 0;
  const ground = (x, z) => {
    const A = ctx.crebainArena;
    const gy = A?.groundY ? A.groundY(x, z) : ctx.phys?.groundHeight?.(x, 60, z);
    return Number.isFinite(gy) ? gy : C.gy;
  };
  function lay() {
    for (let r = 0; r < RINGS.length; r++) for (let s = 0; s < SEGS; s++) {
      const a = (s / SEGS) * Math.PI * 2;
      const x = C.cx + Math.cos(a) * RINGS[r] * FL.sight;
      const z = C.cz + Math.sin(a) * RINGS[r] * FL.sight;
      pos.set([x, ground(x, z) + 0.12, z], (r * SEGS + s) * 3);
    }
    pg.attributes.position.needsUpdate = true;
    laidAt = { x: C.cx, z: C.cz };
  }
  const MS = new THREE.Vector3();
  return {
    mesh,
    patch,
    mark,
    render(alpha, core, cam) {
      frame++;
      let n = 0;
      for (const b of C.birds) {
        if (!b.live && b.down < 0) continue;
        const x = b.px + (b.x - b.px) * alpha;
        const y = b.py + (b.y - b.py) * alpha;
        const z = b.pz + (b.z - b.pz) * alpha;
        const vx = b.x - b.px;
        const vz = b.z - b.pz;
        E.set(b.live ? 0 : 1.2, Math.atan2(vx, vz), b.live ? -vx * 0.5 : 0.6);
        Q.setFromEuler(E);
        const flap = b.live ? Math.sin(frame * b.fr + b.ph) : 0.2;
        P.set(x, y, z);
        S.set(0.8, flap * 0.8, 0.8);
        M4.compose(P, Q, S);
        mesh.setMatrixAt(n++, M4);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      const on = !C.gone && !core.scattered;
      patch.visible = on;
      if (on) {
        if (Math.hypot(C.cx - laidAt.x, C.cz - laidAt.z) > 1.5) lay();
        const k = Math.min(1, core.meter / FL.see);
        COL.copy(BASE).lerp(RED, core.mode === 'follow' ? 1 : k);
        pmat.color.copy(COL);
        pmat.opacity = 1 + k * 0.8;
      }
      if (C.gone) mesh.visible = false;
      // W-75: the marker on the aimed bird (a slow pulse; flat to the camera, else lying flat)
      const mb = C.marked ? C.marked() : null;
      if (mb) {
        P.set(mb.px + (mb.x - mb.px) * alpha, mb.py + (mb.y - mb.py) * alpha, mb.pz + (mb.z - mb.pz) * alpha);
        if (cam && cam.quaternion) Q.copy(cam.quaternion);
        else Q.setFromEuler(E.set(-Math.PI / 2, 0, 0));
        const k = 1 + 0.08 * Math.sin(frame * 0.15);
        MS.set(k, k, k);
        M4.compose(P, Q, MS);
        mark.setMatrixAt(0, M4);
        P.y = ground(P.x, P.z) + 0.15;
        Q.setFromEuler(E.set(-Math.PI / 2, 0, 0));
        MS.set(k * 0.8, k * 0.8, k * 0.8);
        M4.compose(P, Q, MS);
        mark.setMatrixAt(1, M4);
        mark.instanceMatrix.needsUpdate = true;
        mark.count = 2;
      } else mark.count = 0;
    },
    dispose() {
      mesh.removeFromParent();
      patch.removeFromParent();
      mark.removeFromParent();
      g.dispose();
      pg.dispose();
      rg.dispose();
      mat.dispose();
      pmat.dispose();
      rmat.dispose();
    },
  };
}
