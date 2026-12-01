// W-41c (TERV-2 5.3 Ú-3; ME-R2, ME-R4): the Black Rider ON HORSEBACK — a movement mode of the W-25 Rider
// (src/actors/ai/rider.js: the same sheet, the same life, the same senses and fear), not a new enemy. The Rider rides a
// ROAD (`opts.mounted.road`: world [x, z] points): never farther than `mounted.maxOff` m from its axis, so he never goes
// over a hedge, through water or a ditch; walk 2 / trot 5 / gallop 12 m/s, turning at 90°/s (wide arcs — side-step
// him). His horse: src/actors/rider/horse-rig.js (the three rigid props turned into one skinned horse; the gait with
// planted hooves — no foot sliding — src/actors/rider/horse-gait.js, assets/anims/horse/gaits.json).
//
//   beat     'patrol' (ME-R2: up and down the road at a walk, a sniffing stop now and then — #1 the HIDING WINDOW: the
//            horse blows, the hood bows; the scent cone decides at its end) or 'pass' (ME-R4: `passes` gallops from one
//            end to the other, one every `every` f, then he rides off and is gone).
//   senses   W-25's: the scent cone upwind 20 m, sight 8 m by day / 16 m at night / 10 m in fog (world.fog()); crouched
//            in a ditch or in cover (the hero's `hidden` / `cover`: tall grass, a hedge gap, a root hollow, reeds) he
//            is not seen beyond 2.5 m and the scent reaches 35 %.
//   hunt     road-bound: #2 the CHARGE (15–30 m on a straight run along the road: the horse rears, the hoofbeats come
//            2 s before the contact; the chest hits, 126, not parryable, thrown flat), #3 the PASSING CUT (the hero on
//            his right: the long sword swept back at head height — crouch and it passes over; parryable), #4 the
//            REARING STOMP (close in front: the hooves come down, 110 + the dust ring), #5 the cry, #6 the DISMOUNT (the
//            hero near the road for 10 s where the horse cannot reach — behind a hedge: he goes on on foot, the W-25
//            foot AI; he remounts when he has lost the hero).
//   hits     on horseback his body (2.2–3.2 m) is reached only by a jump attack, a charged blow, a throw or fire; every
//            other blow hits the HORSE (no life lost, the horse flinches) [értelmezés, TERV-2 5.3]. Two fire hits on
//            the horse within 6 s: it rears and BOLTS, he is thrown to his feet (the foot AI), the horse is back after
//            20 s and he remounts once he is out of the fight.
//   spy      W-41d's beacon ('spy:rider' { rider }): he rides to the road point nearest the signal and sniffs there.
//
// Out (bus): 'rider:cue' cues of the mounted mode — neigh, hoofbeats, charge, pass, stomp, dismount, mount, horseHit,
// bolt, horseBack, passDone; 'rider:mounted' { id, on, frame } on every mount / dismount. QA: brain.mounted (this API).
// Placement (an area): actors.spawnEnemy('rider', { x, z, yaw, mounted: { road, beat, passes?, every?, start? },
// wind, night, fog, ditch, allowed (the FOOT ground after a dismount), keep }).
// W-43b (the ferry boss, src/actors/bosses/rider-boss-p2.js), additive options of `mounted`: `unmounted` (he starts on foot,
// no horse in the world — the boss brings it in at his transition), `noSnap` (the start is not drawn onto the road
// axis), `mountOpen` (true: while he gets on, every blow reaches HIM; or a function — the host's open window), `slide` (blocked by
// `allowed`, the horse slides along the edge instead of stopping). The api adds `ride` / `drive` / `sound` for a host that steers him.
import { isFree, startAttack, turnToward, wrapAngle, yawOf } from '../../combat/actions.js';
import { createCustomHurtbox } from '../../phys/hurtbox.js';
import { createAI as createRiderAI } from './rider.js';

const D2R = Math.PI / 180;

/** AI-only numbers of the mounted mode (frames at 60 Hz, metres). */
export const MOUNT_AI = Object.freeze({
  hip: 1.08, //          the rider's hips above his feet point (2.1 m figure): his feet point sits this far under the saddle
  aheadMin: 3.5, //      the road look-ahead of the beat (m; + 0.6 s of the speed)
  endSlack: 1.5, //      a road end counts as reached within this
  passLat: 1.6, //       the passing line: the hero this far on his right
  overshoot: 14, //      m he rides on past the hero before he turns back
  reachRoad: 1.3, //     the hero this far beyond the corridor is still reachable (the horse's chest / the sword)
  stompFace: 35, //      deg: the stomp only at a hero in front
  charge: Object.freeze({ maxV: 12, endBrake: 60 }),
  fireHitKinds: Object.freeze(['fire', 'torch', 'flameSweep']),
  mountFrames: 50,
  remountNear: 1.6,
  horseWait: 7, //       the horse back from a bolt waits this far from its rider (along the road)
  hoofEvery: 1, //       a hoofbeat sound per stride (gait phase wrap) at trot and gallop
  fadeFlee: 150, //      frames of the flight before he fades
});

/** The mounted hurtbox (root space: the feet point, facing −Z): the horse's barrel, neck and head; the rider above. */
export const MOUNTED_HURTBOX = Object.freeze([
  Object.freeze({ part: 'horse', a: [0, 1.25, 0.95], b: [0, 1.25, -0.75], r: 0.42 }),
  Object.freeze({ part: 'horseNeck', a: [0, 1.55, -0.75], b: [0, 1.85, -1.45], r: 0.24 }),
  Object.freeze({ part: 'horseLegs', a: [0, 0.35, 0.8], b: [0, 0.35, -0.8], r: 0.3 }),
  Object.freeze({ part: 'torso', a: [0, 2.3, 0.05], b: [0, 2.85, 0.05], r: 0.3 }),
  Object.freeze({ part: 'head', a: [0, 3.05, 0.02], b: [0, 3.05, 0.02], r: 0.2 }),
]);

// -------------------------------------------------------------------------------------------------------- the road
/** A road polyline (world [x, z] points): its length, a point at an arc length, the nearest point of a world point. */
export function createRoad(points) {
  const P = points.map((p) => [p[0], p[1]]);
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = cum[cum.length - 1];
  return {
    points: P,
    len,
    /** The point at arc length s (clamped), its unit tangent. */
    at(s, out = { x: 0, z: 0, tx: 0, tz: 1, s: 0 }) {
      const t = Math.max(0, Math.min(len, s));
      let i = 1;
      while (i < P.length - 1 && cum[i] < t) i++;
      const a = P[i - 1];
      const b = P[i];
      const l = cum[i] - cum[i - 1] || 1;
      const k = (t - cum[i - 1]) / l;
      out.x = a[0] + (b[0] - a[0]) * k;
      out.z = a[1] + (b[1] - a[1]) * k;
      out.tx = (b[0] - a[0]) / l;
      out.tz = (b[1] - a[1]) / l;
      out.s = t;
      return out;
    },
    /** The nearest axis point of (x, z): { s, x, z, d (the distance), tx, tz }. */
    nearest(x, z, out = { s: 0, x: 0, z: 0, d: 0, tx: 0, tz: 1 }) {
      let best = Infinity;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1];
        const b = P[i];
        const vx = b[0] - a[0];
        const vz = b[1] - a[1];
        const l2 = vx * vx + vz * vz || 1;
        const k = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2));
        const px = a[0] + vx * k;
        const pz = a[1] + vz * k;
        const d = Math.hypot(x - px, z - pz);
        if (d < best) {
          best = d;
          const l = Math.sqrt(l2);
          out.s = cum[i - 1] + k * l;
          out.x = px;
          out.z = pz;
          out.d = d;
          out.tx = vx / l;
          out.tz = vz / l;
        }
      }
      return out;
    },
  };
}

/**
 * The mounted mode of one Rider. core = the W-25 AI's internals (src/actors/ai/rider.js): { enemy, env, ctx, bus, def,
 * f, S, brain, world, anim, has, rng, cue, found, startSniff, smells, sees, hears, setMode, startMove, cutOf }.
 */
export function createMounted(core) {
  const { enemy, env, ctx, bus, def, f, S, brain, world, anim, has, rng, cue } = core;
  const M = def.mounted;
  const MV = M.move;
  const mo = enemy.opts.mounted === true ? {} : enemy.opts.mounted || {};
  const yaw0 = enemy.spawn.yaw ?? 0;
  const sp = enemy.spawn;
  const road = createRoad(mo.road || [[sp.x - Math.sin(yaw0) * 60, sp.z - Math.cos(yaw0) * 60], [sp.x + Math.sin(yaw0) * 60, sp.z + Math.cos(yaw0) * 60]]);
  // (the physics module imports three.js: loaded lazily, so the node QA can build the AI without it)
  let phys = null;
  if (ctx && typeof window !== 'undefined') import('../../phys/phys.js').then((mod) => (phys = mod.getPhysWorld(ctx))).catch(() => {});
  const ground = (x, z) => {
    if (!phys) return 0;
    const g = phys.groundHeight(x, (f.actor.y ?? 0) + 3, z);
    return Number.isFinite(g) ? g : f.actor.y;
  };
  const turnRate = (MV.turnDeg * D2R) / 60;
  const NQ = { s: 0, x: 0, z: 0, d: 0, tx: 0, tz: 1 };
  const NH = { s: 0, x: 0, z: 0, d: 0, tx: 0, tz: 1 };
  const AT = { x: 0, z: 0, tx: 0, tz: 1, s: 0 };

  // the state
  const m = {
    active: !mo.unmounted, // on horseback (the decision and the body are the mounted mode's)
    visual: true, //       the rider drawn on the horse (also while he mounts / dismounts)
    v: 0,
    act: null, //          the hunt's sub-act: 'rear' | 'charge' | 'overshoot' | 'stomp' | 'dismount' | 'mount' | null
    actAt: 0,
    dir: mo.dir ?? 1, //   along the road (the beat)
    beat: mo.beat || 'patrol',
    passes: 0,
    passAt: -1e9,
    passWait: true,
    lockYaw: 0,
    chargeReady: 0,
    charges: 0,
    passCuts: 0,
    stomps: 0,
    unreach: 0,
    dismounts: 0,
    mounts: 0,
    fireHits: [],
    horseHits: 0,
    riderHits: 0,
    bolts: 0,
    horseState: mo.unmounted ? 'gone' : 'ridden', // 'ridden' | 'stand' | 'bolt' | 'away' | 'back' | 'leave' | 'gone' (W-43b: + a host's own)
    horseAt: 0,
    hx: 0, //              the horse's own place when it is not under him (world)
    hz: 0,
    hy: 0,
    hyaw: 0,
    hv: 0,
    beacon: null,
    beacons: 0,
    mountT: -1,
    dismountT: -1,
    lastPhase: 0,
    hoofbeats: 0,
    sniffAt: 0,
    fleeAt: -1,
    passTicks: 0,
    maxV: 0,
    offMax: 0,
    seatFrom: null,
    speedLog: [],
  };
  m.sniffAt = Math.round(M.sniffEvery[0] + (rng()?.next?.() ?? 0.5) * (M.sniffEvery[1] - M.sniffEvery[0]));
  // the start: on the road (the spawn point drawn onto the axis), facing along it (W-43b `noSnap`: where he stands)
  if (!mo.noSnap) {
    const q = road.nearest(sp.x, sp.z, NQ);
    if (mo.start != null) road.at(mo.start, AT);
    else road.at(q.s, AT);
    m.dir = mo.dir ?? 1;
    f.actor.yaw = yawOf(AT.tx * m.dir, AT.tz * m.dir);
    if (enemy.teleport && (Math.hypot(AT.x - sp.x, AT.z - sp.z) > 0.05 || mo.start != null)) enemy.teleport(AT.x, AT.z, f.actor.yaw);
  }

  // ---------------------------------------------------------------------------------------------- the horse
  let rig = null;
  let rigReady = null;
  const foot = { radius: null, mass: null, height: null, hurtbox: f.hurtbox, poise: 0, stance: 0, boss: f.boss, turnRate: f.turnRate, footIK: null, route: null };
  const mHurt = createCustomHurtbox(MOUNTED_HURTBOX);
  const horseBodies = [];
  if (ctx && ctx.scene && ctx.assets && typeof window !== 'undefined') {
    rigReady = import('../rider/horse-rig.js')
      .then((mod) => mod.createHorseRig(ctx, { id: enemy.id, seed: 0x41c0 ^ (enemy.index ?? 0) }))
      .then((r) => {
        if (enemy.removed) {
          r.dispose();
          return null;
        }
        rig = r;
        ctx.scene.add(r.root);
        if (ctx.params?.get?.('style') !== '0') import('../../render/style.js').then((s) => s.setCharacterOutline?.(r.root, true)).catch(() => {});
        return r;
      })
      .catch((err) => console.warn('rider-mounted: horse rig not loaded', err));
  }

  // the horse's own sounds (a synthesized bank: neigh, hoofbeats, the charge — tools/animedit/gen/rider-sfx.mjs)
  let snd = null;
  if (ctx && ctx.bus && typeof window !== 'undefined' && ctx.params?.get?.('fx') !== '0') {
    if (ctx.riderMountSfx) snd = ctx.riderMountSfx;
    else {
      import('../../audio/sfx.js')
        .then((mod) => {
          if (!ctx.riderMountSfx) ctx.riderMountSfx = mod.createSfx(ctx, { url: 'assets/audio/sfx/rider/rider-mount.json', seed: 0x41c3 });
          snd = ctx.riderMountSfx;
        })
        .catch((err) => console.warn('rider-mounted: sound bank not loaded', err));
    }
  }
  const HSND = { neigh: ['horse_neigh', 0], hoofGallop: ['horse_hoof_gallop', -4], hoofTrot: ['horse_hoof_trot', -7], charge: ['horse_charge', 0], snort: ['horse_snort_m', -6] };
  function hsound(name, x = f.actor.x, y = f.actor.y + 1.2, z = f.actor.z, gain = 0) {
    const s = HSND[name];
    if (!s || !snd) return;
    try {
      snd.play(s[0], x, y, z, s[1] + gain);
    } catch {
      // not decoded yet
    }
  }

  // ---------------------------------------------------------------------------------------------- mount / dismount
  /** The fighter becomes the mounted one: the horse's capsule, the big lock-on, no flinch / backstab, the slow turn. */
  function applyMounted(on) {
    const body = enemy.body;
    if (on) {
      if (body) {
        if (foot.radius == null) {
          foot.radius = body.radius;
          foot.mass = body.mass;
        }
        body.radius = M.radius;
        body.mass = (foot.mass || 1) * 8;
      }
      foot.height = foot.height ?? f.actor.height;
      f.actor.height = M.height;
      foot.hurtbox = f.hurtbox === mHurt ? foot.hurtbox : f.hurtbox;
      f.hurtbox = mHurt;
      foot.poise = f.poiseMax;
      foot.stance = f.stanceMax;
      f.poiseMax = f.poise = 1e6;
      f.stanceMax = f.stance = 1e6;
      f.boss = true; // (no backstab, no ambush, several parries to open him: on horseback he is a set piece)
      f.turnRate = turnRate;
      if (anim && anim.footIK) {
        foot.footIK = anim.footIK;
        anim.footIK = null;
      }
      f.bladeSource = bladeSource;
      if (enemy.root) enemy.root.rotation.order = 'YXZ';
    } else {
      if (body && foot.radius != null) {
        body.radius = foot.radius;
        body.mass = foot.mass;
      }
      if (foot.height != null) f.actor.height = foot.height;
      if (f.hurtbox === mHurt) f.hurtbox = foot.hurtbox;
      f.poiseMax = f.poise = foot.poise || def.poise;
      f.stanceMax = foot.stance || def.stance;
      f.stance = f.stanceMax;
      f.boss = foot.boss;
      f.turnRate = foot.turnRate;
      if (anim && !anim.footIK && foot.footIK) anim.footIK = foot.footIK;
      f.bladeSource = null;
      if (enemy.root) enemy.root.rotation.x = 0;
    }
  }
  if (m.active) applyMounted(true);

  /** The horse stands on its own (two immovable capsules, as the W-25 horse): after a dismount, back from a bolt. */
  function horseColliders(on) {
    if (!phys) return;
    for (const b of horseBodies) phys.removeBody(b);
    horseBodies.length = 0;
    if (!on) return;
    const c = Math.cos(m.hyaw);
    const s = Math.sin(m.hyaw);
    for (const [lz, r] of [[0.72, 0.5], [-0.78, 0.5]]) horseBodies.push(phys.addBody({ kind: 'npc', x: m.hx + lz * s, y: m.hy, z: m.hz + lz * c, radius: r, height: 1.6, immovable: true, separation: false, passable: false }));
  }
  /** Where the rider gets on (the horse's left, beside the saddle), world. */
  function mountPoint(out = { x: 0, z: 0 }) {
    out.x = m.hx + Math.cos(m.hyaw) * 1.0;
    out.z = m.hz - Math.sin(m.hyaw) * 1.0;
    return out;
  }
  const MP = { x: 0, z: 0 };

  function dismount(frame, why = 'dismount') {
    if (!m.active) return;
    m.active = false;
    m.dismountT = 0;
    m.act = null;
    m.dismounts++;
    m.hx = f.actor.x;
    m.hz = f.actor.z;
    m.hy = f.actor.y;
    m.hyaw = f.actor.yaw;
    m.v = 0;
    m.horseState = why === 'bolt' ? 'bolt' : 'stand';
    m.horseAt = frame;
    applyMounted(false);
    // his feet point to the horse's left, beside the saddle (the render eases him down over the dismount)
    mountPoint(MP);
    m.seatFrom = { x: f.actor.x, z: f.actor.z };
    if (enemy.teleport) enemy.teleport(MP.x, MP.z, f.actor.yaw);
    if (m.horseState === 'stand') horseColliders(true);
    // the foot beat: up and down the road beside the horse
    foot.route = world.route;
    const q = road.nearest(m.hx, m.hz, NQ);
    const a = road.at(q.s - 8, { x: 0, z: 0 });
    const b = road.at(q.s + 8, { x: 0, z: 0 });
    world.route = [[a.x, a.z], [b.x, b.z]];
    S.pi = 0;
    world.horse = horseAdapter;
    cue(why === 'bolt' ? 'bolt' : 'dismount', frame);
    bus?.emit('rider:mounted', { id: enemy.id, on: false, frame, why });
  }
  function mount(frame) {
    if (m.active) return;
    m.active = true;
    m.mountT = 0;
    m.mounts++;
    m.act = null;
    m.v = 0;
    m.horseState = 'ridden';
    horseColliders(false);
    m.seatFrom = { x: f.actor.x, z: f.actor.z };
    if (enemy.teleport) enemy.teleport(m.hx, m.hz, m.hyaw);
    applyMounted(true);
    world.horse = null;
    if (foot.route) world.route = foot.route;
    const q = road.nearest(m.hx, m.hz, NQ);
    m.dir = Math.sin(m.hyaw) * q.tx + Math.cos(m.hyaw) * q.tz >= 0 ? 1 : -1;
    S.mode = 'patrol';
    brain.state = 'idle';
    cue('mount', frame);
    bus?.emit('rider:mounted', { id: enemy.id, on: true, frame });
  }

  // the W-25 horse interface for the foot AI after a dismount (its retreat runs to it and they ride off)
  const horseAdapter = {
    get state() {
      return m.horseState === 'stand' || m.horseState === 'back' ? 'stand' : m.horseState === 'leave' ? 'leave' : m.horseState === 'gone' ? 'gone' : 'away';
    },
    get x() {
      return m.hx;
    },
    get z() {
      return m.hz;
    },
    mountPoint: (out = { x: 0, z: 0 }) => mountPoint(out),
    leave(frame) {
      if (m.horseState === 'leave' || m.horseState === 'gone') return;
      m.horseState = 'leave';
      m.horseAt = frame;
      horseColliders(false);
      hsound('neigh', m.hx, m.hy + 1.6, m.hz);
    },
    on() {},
    step() {},
  };

  // ---------------------------------------------------------------------------------------------- the hits
  /** Does a hit on the mounted Rider reach HIM (else the horse)? A jump attack, a charged blow, a throw, fire. */
  function reachesRider(e) {
    const row = e.row || {};
    const a = e.attacker;
    const w = (a && a.act && a.act.weapon) || null;
    if (e.projectile || row.air) return true;
    if (typeof mo.mountOpen === 'function' ? mo.mountOpen() : mo.mountOpen && m.mountT >= 0) return true; // (W-43b: the remount's open window)
    if (e.rowName === 'charged' || e.rowName === 'jumpHeavy' || e.rowName === 'flameSweep') return true;
    if (row.type === 'fire' && !(w && w.class === 'torch')) return true; // a fire spell, the flame
    return false;
  }
  const isFire = (e) => {
    const row = e.row || {};
    const a = e.attacker;
    const w = (a && a.act && a.act.weapon) || (a && a.main) || null;
    return e.rowName === 'flameSweep' || row.type === 'fire' || !!(w && w.class === 'torch' && a.act && a.act.kind === 'attack');
  };
  /**
   * A hit while mounted (rider.js onResolveHit asks first): 'rider' → his life takes the W-25b cut; 'horse' → the horse
   * flinches (no life lost). Fire on either frightens the horse: 2 within 6 s → it rears and bolts, he is thrown off.
   */
  function onHit(e, frame) {
    const fire = isFire(e);
    const who = reachesRider(e) ? 'rider' : 'horse';
    if (who === 'rider') m.riderHits++;
    else {
      m.horseHits++;
      if (rig && !rig.gait.clip) rig.gait.play('flinch');
      cue('horseHit', frame, fire ? 1 : 0);
    }
    if (fire) {
      m.fireHits.push(frame);
      while (m.fireHits.length && frame - m.fireHits[0] > M.horse.within) m.fireHits.shift();
      if (m.fireHits.length >= M.horse.fireHits) {
        m.fireHits.length = 0;
        bolt(frame);
      }
    }
    // a blow from him that the hero sees: the hunt (as on foot)
    if (S.mode !== 'hunt' && S.mode !== 'flee' && S.mode !== 'gone') core.found(frame, 'struck');
    return who;
  }
  /** The horse rears and bolts; he is thrown to his feet (the foot AI); the horse comes back after `horse.back` f. */
  function bolt(frame) {
    if (!m.active) return;
    m.bolts++;
    const hYaw = f.actor.yaw;
    dismount(frame, 'bolt');
    m.hyaw = hYaw;
    if (rig) rig.gait.play('bolt');
    hsound('neigh', m.hx, m.hy + 1.8, m.hz, 2);
    // away from the hero along the road
    const h = brain.target;
    const q = road.nearest(m.hx, m.hz, NQ);
    let d = 1;
    if (h) {
      const hq = road.nearest(h.actor.x, h.actor.z, NH);
      d = hq.s > q.s ? -1 : 1;
    }
    m.boltDir = d;
    if (S.mode !== 'hunt') core.found(frame, 'struck');
  }

  // ---------------------------------------------------------------------------------------------- the moves
  function begin(name, row, frame, target) {
    if (!isFree(f)) return false;
    f.aiTarget = brain.target;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: target || null });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = name;
    S.lastT = -1;
    return true;
  }
  /** The blades of the mounted rows (combat/resolve.js bladeSource): world points B (base) and T (tip) at `tau`. */
  function bladeSource(fi, a, tau, outB, outT) {
    const x = fi.actor.x;
    const y = fi.actor.y;
    const z = fi.actor.z;
    const sy = Math.sin(fi.actor.yaw);
    const cy = Math.cos(fi.actor.yaw);
    // forward (sy, cy); left (cy, −sy); right (−cy, sy)
    const k = Math.max(0, Math.min(1, tau / Math.max(1, a.A)));
    if (a.name === 'charge') {
      const R = M.charge;
      const cx = x + sy * R.reach;
      const cz = z + cy * R.reach;
      outB.x = cx + cy * R.width * 0.5;
      outB.y = y + 0.45;
      outB.z = cz - sy * R.width * 0.5;
      outT.x = cx - cy * R.width * 0.5;
      outT.y = y + 1.45;
      outT.z = cz + sy * R.width * 0.5;
      return;
    }
    if (a.name === 'stomp') {
      const R = M.stomp;
      outB.x = x + sy * 0.9 + cy * 0.3;
      outB.y = y + 0.9;
      outB.z = z + cy * 0.9 - sy * 0.3;
      outT.x = x + sy * R.reach - cy * 0.3;
      outT.y = y + 0.1;
      outT.z = z + cy * R.reach + sy * 0.3;
      return;
    }
    if (a.name === 'pass') {
      // swept from ahead (5°) to back-right (150°) along the right side, the blade's tip at `low` m
      const R = M.pass;
      const th = (5 + 145 * k) * D2R;
      const dx = sy * Math.cos(th) - cy * Math.sin(th);
      const dz = cy * Math.cos(th) + sy * Math.sin(th);
      outB.x = x + dx * 0.5;
      outB.y = y + R.low + 0.5;
      outB.z = z + dz * 0.5;
      outT.x = x + dx * R.reach;
      outT.y = y + R.low;
      outT.z = z + dz * R.reach;
      return;
    }
    // (a row without a mounted blade — the cry: far below the world)
    outB.x = outT.x = x;
    outB.z = outT.z = z;
    outB.y = outT.y = y - 50;
  }
  function startMounted(name, frame) {
    const h = brain.target;
    if (name === 'charge') {
      if (!begin('charge', M.charge, frame, h)) return false;
      m.charges++;
      cue('charge', frame);
      return true;
    }
    if (name === 'pass') {
      if (!begin('pass', M.pass, frame, null)) return false;
      m.passCuts++;
      cue('pass', frame);
      return true;
    }
    if (name === 'stomp') {
      if (!begin('stomp', M.stomp, frame, null)) return false;
      m.stomps++;
      if (rig) rig.gait.play('stomp');
      hsound('neigh');
      cue('stomp', frame);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------------------------- the movement
  /** Towards a world point at a speed: the slow turn, the acceleration, the corridor (≤ maxOff from the road). */
  function ride(tx, tz, vt, frame, faceOnly = false, brake = true) {
    const dx = tx - f.actor.x;
    const dz = tz - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.3 && !faceOnly) f.actor.yaw = turnToward(f.actor.yaw, yawOf(dx, dz), turnRate);
    else if (faceOnly && d > 0.05) f.actor.yaw = turnToward(f.actor.yaw, yawOf(dx, dz), turnRate);
    // slow down for a sharp turn still to make (the horse's arc), and to stop at the point
    const off = Math.abs(wrapAngle(yawOf(dx, dz) - f.actor.yaw));
    let want = vt;
    if (off > 0.6) want = Math.min(want, Math.max(MV.walk, MV.trot * (1 - off / Math.PI)));
    if (faceOnly) want = 0;
    if (brake) want = Math.min(want, Math.sqrt(Math.max(0, 2 * MV.brake * Math.max(0, d - 0.4))));
    drive(want, frame);
    return d;
  }
  /** The speed change and the step along the yaw, kept in the corridor. */
  function drive(want, frame) {
    const acc = (want > m.v ? MV.accel : MV.brake) / 60;
    m.v += Math.max(-acc, Math.min(acc, want - m.v));
    if (m.v < 1e-3) m.v = 0;
    step(frame);
  }
  function step() {
    if (m.v <= 0) return;
    const sy = Math.sin(f.actor.yaw);
    const cy = Math.cos(f.actor.yaw);
    let nx = f.actor.x + (sy * m.v) / 60;
    let nz = f.actor.z + (cy * m.v) / 60;
    const q = road.nearest(nx, nz, NQ);
    if (q.d > M.maxOff) {
      const k = M.maxOff / q.d;
      nx = q.x + (nx - q.x) * k;
      nz = q.z + (nz - q.z) * k;
    }
    // the area's own blocks (a hedge, the water's edge) — he stops there (W-43b `slide`: along the edge, as on foot)
    if (mo.allowed && !mo.allowed(nx, nz)) {
      if (mo.slide && mo.allowed(nx, f.actor.z)) nz = f.actor.z;
      else if (mo.slide && mo.allowed(f.actor.x, nz)) nx = f.actor.x;
      else {
        m.v = 0;
        return;
      }
    }
    // a road end: he stops there (the beat turns him)
    const mx = nx - f.actor.x;
    const mz = nz - f.actor.z;
    f.move.x += mx;
    f.move.z += mz;
    if (enemy.body) enemy.body.setMove(f.move.x, f.move.z);
    m.offMax = Math.max(m.offMax, road.nearest(nx, nz, NH).d);
  }

  /** Along the road (not across it) to the axis point at arc length `s`: the bends followed; reined in to stop there. */
  function rideRoadTo(s, vt, frame) {
    const q = road.nearest(f.actor.x, f.actor.z, NQ);
    const left = s - q.s;
    if (Math.abs(left) < 2.5) {
      road.at(s, AT);
      return ride(AT.x, AT.z, Math.min(vt, MV.trot), frame);
    }
    const dir = Math.sign(left);
    road.at(q.s + dir * Math.max(MOUNT_AI.aheadMin, m.v * 0.6), AT);
    ride(AT.x, AT.z, Math.min(vt, Math.sqrt(2 * MV.brake * Math.max(0, Math.abs(left) - 1)) + 0.5), frame, false, false);
    return Math.abs(left);
  }
  /** A point ahead on the road from where he is (the beat): `dir` along it, `ahead` m. */
  function roadAhead(ahead, out = AT) {
    const q = road.nearest(f.actor.x, f.actor.z, NQ);
    return road.at(q.s + m.dir * ahead, out);
  }

  // ---------------------------------------------------------------------------------------------- the beat
  function stepBeat(frame, h) {
    const q = road.nearest(f.actor.x, f.actor.z, NQ);
    if (m.beacon) {
      // W-41d: the spy's signal — to the road point nearest it, at a trot, then a sniff there
      const b = m.beacon;
      const d = rideRoadTo(b.s, MV.trot, frame);
      if (d <= 2.5 || frame - b.at > 60 * 40) {
        m.beacon = null;
        core.startSniff(frame);
      }
      return;
    }
    if (m.beat === 'pass') {
      // ME-R4: one end to the other at a gallop, `passes` times, `every` f apart; then away
      const end = m.dir > 0 ? road.len : 0;
      const atEnd = Math.abs(q.s - end) <= MOUNT_AI.endSlack + m.v * 0.2;
      if (m.passWait) {
        // waiting at an end, turned for the next pass
        ride(road.at(end - m.dir * 6, AT).x, AT.z, 0, frame, true);
        if (frame - m.passAt >= (mo.every ?? M.beat.every) || m.passAt < -1e8) {
          if (m.passes >= (mo.passes ?? M.beat.passes)) {
            if (S.mode !== 'gone') leaveForGood(frame, 'passDone');
            return;
          }
          m.passWait = false;
          m.passAt = frame;
          m.passes++;
          cue('passStart', frame, m.passes);
        }
        return;
      }
      const ahead = roadAhead(Math.max(MOUNT_AI.aheadMin, m.v * 0.6));
      // (the last stretch: he reins in to stop at the end)
      const left = Math.abs(end - q.s);
      ride(ahead.x, ahead.z, Math.min(MV.gallop, Math.sqrt(2 * MV.brake * Math.max(0, left - 0.5)) + 0.5), frame, false, false);
      if (atEnd) {
        m.passWait = true;
        m.dir = -m.dir;
        cue('passDone', frame, m.passes);
      }
      return;
    }
    // ME-R2: up and down the road at a walk; a sniffing stop now and then (or when the hero is near: unease)
    const end = m.dir > 0 ? road.len : 0;
    if (Math.abs(q.s - end) <= MOUNT_AI.endSlack) m.dir = -m.dir;
    const ahead = roadAhead(Math.max(MOUNT_AI.aheadMin, m.v * 0.6));
    ride(ahead.x, ahead.z, mo.speed === 'trot' ? MV.trot : MV.walk, frame, false, false);
    if (h && brain.dist <= def.senses.sense && frame >= S.senseReady) {
      S.senseReady = frame + 600;
      core.startSniff(frame);
      return;
    }
    if (frame >= m.sniffAt) {
      m.sniffAt = frame + Math.round(M.sniffEvery[0] + rng().next() * (M.sniffEvery[1] - M.sniffEvery[0]));
      core.startSniff(frame);
    }
  }
  function stepSniff(frame, h) {
    // the horse stops and blows; the hood bows (the sniff overlay); the HIDING WINDOW
    drive(0, frame);
    if (frame === S.modeAt) {
      hsound('snort');
      if (rig && rig.gait) rig.gait.play('flinch');
    }
    if (frame < S.sniffEnd) return;
    S.smelt = !!h && h.alive && core.smells(h);
    if (S.smelt) core.found(frame, 'scent');
    else core.setMode(S.searchUntil > frame ? 'search' : 'patrol', frame);
  }

  /** He rides off for good (ME-R4 after the passes; the flight): along the road away, fading. */
  function leaveForGood(frame, why) {
    core.setMode('flee', frame);
    m.fleeAt = frame;
    m.fleeWhy = why;
    env.tokens.drop(enemy);
    brain.token = false;
    brain.state = 'return';
    cue(why || 'flee', frame);
  }
  function stepFlee(frame) {
    const h = brain.target;
    if (m.fleeAt < 0) {
      m.fleeAt = frame;
      if (h) {
        const hq = road.nearest(h.actor.x, h.actor.z, NH);
        const q = road.nearest(f.actor.x, f.actor.z, NQ);
        m.dir = hq.s > q.s ? -1 : 1;
      }
    }
    const ahead = roadAhead(Math.max(MOUNT_AI.aheadMin, m.v * 0.6));
    ride(ahead.x, ahead.z, MV.gallop, frame, false, false);
    const k = (frame - m.fleeAt - MOUNT_AI.fadeFlee * 0.4) / (MOUNT_AI.fadeFlee * 0.6);
    S.fade = Math.max(0, Math.min(1, k));
    enemy.dither = S.fade;
    if (S.fade >= 1 && S.mode !== 'gone') {
      core.setMode('gone', frame);
      core.src.on = false;
      if (!S.driven && m.fleeWhy !== 'passDone') {
        S.driven = true;
        cue('driven', frame);
        bus?.emit('rider:driven', { id: enemy.id, frame, x: f.actor.x, z: f.actor.z, life: S.resolve, mounted: true });
      }
      cue('gone', frame);
      if (ctx) import('../../camera/lockon.js').then((mod) => mod.getLockOn(ctx).removeTarget(f.actor)).catch(() => {});
      if (!enemy.opts?.keep) S.despawnPending = true;
    }
  }

  // ---------------------------------------------------------------------------------------------- the hunt
  /** Is the straight run from him to (x, z) inside the corridor (the charge needs a straight stretch of road)? */
  function straightRun(x, z) {
    for (let i = 1; i <= 6; i++) {
      const k = i / 6;
      const px = f.actor.x + (x - f.actor.x) * k;
      const pz = f.actor.z + (z - f.actor.z) * k;
      if (road.nearest(px, pz, NQ).d > M.maxOff + 0.6) return false;
    }
    return true;
  }
  function stepHunt(frame, h) {
    if (!h || !h.alive) {
      m.act = null;
      core.setMode('patrol', frame);
      brain.state = 'idle';
      return;
    }
    const seen = core.sees(h, true) || core.smells(h) || !!core.oathHunt?.();
    S.seenNow = seen;
    if (seen) {
      S.lastSeen = frame;
      S.lastX = h.actor.x;
      S.lastZ = h.actor.z;
    } else if (frame - S.lastSeen > def.patrol.lostFrames && !m.act) {
      brain.state = 'idle';
      S.searchUntil = frame + def.patrol.searchFrames;
      core.setMode('search', frame);
      cue('lost', frame);
      return;
    }
    if (brain.state === 'alert') {
      ride(h.actor.x, h.actor.z, 0, frame, true);
      if (frame < brain.alertUntil) return;
      brain.state = 'combat';
    }
    const hx = h.actor.x;
    const hz = h.actor.z;
    const dx = hx - f.actor.x;
    const dz = hz - f.actor.z;
    const dist = Math.hypot(dx, dz);
    const sy = Math.sin(f.actor.yaw);
    const cy = Math.cos(f.actor.yaw);
    const fwd = dx * sy + dz * cy;
    const right = -dx * cy + dz * sy;
    const hq = road.nearest(hx, hz, NH);
    const reachable = hq.d <= M.maxOff + MOUNT_AI.reachRoad;
    const C = M.charge;

    // an attack running: the horse keeps its run (the charge straight on, the pass along, the stomp stands)
    if (f.act.kind === 'attack') {
      const n = f.act.name;
      if (n === 'charge') drive(f.act.t > f.act.S + f.act.A ? MV.trot : MV.gallop, frame);
      else if (n === 'pass') drive(Math.max(m.v, MV.trot), frame);
      else if (n === 'stomp') drive(0, frame);
      else drive(m.v, frame); // (the cry from the saddle: the horse keeps its run)
      if (n === 'charge' || n === 'pass') m.act = 'overshoot';
      m.actAt = n === 'charge' || n === 'pass' ? frame : m.actAt;
      return;
    }
    if (!isFree(f)) {
      drive(m.v * 0.9, frame);
      return;
    }
    // the cry first (queued by the find)
    if (S.shriekQueued) {
      S.shriekQueued = false;
      if (core.startMove('shriek', frame)) return;
    }
    switch (m.act) {
      case 'rear': {
        // the charge's telegraph: the horse up on its hind legs, the hoofbeats already running; turned to the hero
        drive(0, frame);
        f.actor.yaw = turnToward(f.actor.yaw, yawOf(dx, dz), turnRate);
        if (frame - m.actAt >= C.rear) {
          m.act = 'charge';
          m.actAt = frame;
          m.lockYaw = f.actor.yaw;
        }
        return;
      }
      case 'charge': {
        // the run: towards the hero (the slow turn), at a full gallop; the row starts so its active frames meet him
        f.actor.yaw = turnToward(f.actor.yaw, yawOf(dx, dz), turnRate);
        drive(MV.gallop, frame);
        const lead = C.reach + 0.4 + (Math.max(m.v, 6) * C.S) / 60;
        if (fwd > 0 && dist <= lead) {
          if (startMounted('charge', frame)) return;
        }
        if (fwd < -1 || frame - m.actAt > 60 * 5) {
          m.act = 'overshoot';
          m.actAt = frame;
        }
        return;
      }
      case 'overshoot': {
        // on past the hero along the heading, then the wide turn back
        const ahead = { x: f.actor.x + sy * 6, z: f.actor.z + cy * 6 };
        ride(ahead.x, ahead.z, Math.max(MV.trot, m.v * 0.98), frame, false, false);
        const away = -fwd;
        if (away >= MOUNT_AI.overshoot || frame - m.actAt > 60 * 3 || road.nearest(f.actor.x, f.actor.z, NQ).s <= 0.5 || NQ.s >= road.len - 0.5) {
          m.act = 'turn';
          m.actAt = frame;
        }
        return;
      }
      case 'turn': {
        ride(hx, hz, MV.walk + 1, frame, false, false);
        if (Math.abs(wrapAngle(yawOf(dx, dz) - f.actor.yaw)) < 0.5 || frame - m.actAt > 60 * 4) m.act = null;
        return;
      }
      default:
        break;
    }
    // ----- the choice
    if (!reachable) {
      // the hero off the road (behind a hedge, in a field): to the nearest road point, he waits there and watches;
      // after `dismount.after` f within `near` m: #6 the dismount (the W-25 foot AI)
      const tx = hq.x + (hx - hq.x) * Math.min(1, (M.maxOff - 0.3) / Math.max(hq.d, 1e-3));
      const tz = hq.z + (hz - hq.z) * Math.min(1, (M.maxOff - 0.3) / Math.max(hq.d, 1e-3));
      const d = straightRun(tx, tz) ? ride(tx, tz, dist > 18 ? MV.gallop : MV.trot, frame) : rideRoadTo(hq.s, dist > 18 ? MV.gallop : MV.trot, frame);
      if (d < 1.2) ride(hx, hz, 0, frame, true);
      if (dist <= M.dismount.near) m.unreach++;
      if (m.unreach >= M.dismount.after) {
        m.unreach = 0;
        dismount(frame, 'dismount');
      }
      return;
    }
    m.unreach = Math.max(0, m.unreach - 2);
    // #2 the charge: 15–30 m ahead along a straight run of the road
    const off = Math.abs(wrapAngle(yawOf(dx, dz) - yawOf(hq.tx, hq.tz)));
    const along = Math.min(off, Math.PI - off);
    if (frame >= m.chargeReady && dist >= C.range[0] && dist <= C.range[1] && along <= C.cone * D2R && straightRun(hx, hz)) {
      m.act = 'rear';
      m.actAt = frame;
      m.chargeReady = frame + C.cooldown;
      if (rig) rig.gait.play('rear');
      hsound('neigh', f.actor.x, f.actor.y + 2, f.actor.z, 2);
      hsound('charge');
      cue('hoofbeats', frame);
      cue('neigh', frame);
      return;
    }
    // #4 the stomp: the hero close in front and the horse slow
    if (dist <= M.stomp.within && fwd > 0.3 && Math.abs(wrapAngle(yawOf(dx, dz) - f.actor.yaw)) <= MOUNT_AI.stompFace * D2R && m.v <= 3.5) {
      if (startMounted('stomp', frame)) return;
    }
    // #5 the cry now and then (3.5–15 m)
    if (dist >= def.shriek.min && dist <= def.shriek.radius && frame >= S.shriekReady && rng().next() < 0.004) {
      if (core.startMove('shriek', frame)) return;
    }
    // #3 the pass: the hero ahead on his right, within the sword's reach as the startup runs out
    const lead = (Math.max(m.v, MV.trot) * (M.pass.S + M.pass.A * 0.4)) / 60 + 0.4;
    if (fwd > 0.3 && fwd <= lead && right >= 0.2 && right <= M.pass.reach - 0.2 && m.v >= 2) {
      if (startMounted('pass', frame)) return;
    }
    // too close and not in front: on past and round again
    if (dist < 4 && fwd < 0.5) {
      m.act = 'overshoot';
      m.actAt = frame;
      return;
    }
    // far along a winding road: follow its bends towards him
    if (dist > 8 && !straightRun(hx, hz)) {
      rideRoadTo(hq.s, MV.gallop, frame);
      return;
    }
    // the approach: a line that leaves the hero on his right (the sword side), at a gallop from afar, a trot near
    const ux = dx / Math.max(dist, 1e-3);
    const uz = dz / Math.max(dist, 1e-3);
    let ax = hx + uz * MOUNT_AI.passLat; // left of the line rider → hero
    let az = hz - ux * MOUNT_AI.passLat;
    if (dist < 2.5) {
      ax = hx;
      az = hz;
    }
    const aq = road.nearest(ax, az, NQ);
    if (aq.d > M.maxOff) {
      ax = aq.x + (ax - aq.x) * (M.maxOff / aq.d);
      az = aq.z + (az - aq.z) * (M.maxOff / aq.d);
    }
    // aim through the point (keep the speed: a pass, not a stop)
    const ex = ax + ux * 4;
    const ez = az + uz * 4;
    f.actor.yaw = turnToward(f.actor.yaw, yawOf(ex - f.actor.x, ez - f.actor.z), turnRate);
    drive(dist > 16 ? MV.gallop : MV.trot, frame);
  }
  function stepSearch(frame) {
    const q = road.nearest(S.lastX, S.lastZ, NH);
    const d = rideRoadTo(q.s, MV.trot, frame);
    if (d <= 2 || frame >= S.searchUntil) {
      if (frame >= S.searchUntil) {
        S.searchUntil = -1;
        core.setMode('patrol', frame);
      } else core.startSniff(frame);
    }
  }

  // ---------------------------------------------------------------------------------------------- the decision
  function decide(b, frame) {
    const h = b.target;
    if (m.mountT >= 0) {
      // getting on (the render eases him up): the horse stands
      m.mountT++;
      if (m.mountT >= MOUNT_AI.mountFrames) m.mountT = -1;
      drive(0, frame);
      return;
    }
    if (S.mode === 'flee' || S.mode === 'gone') {
      stepFlee(frame);
      return;
    }
    if (S.mode !== 'hunt' && h && h.alive) {
      if (core.sees(h, false)) core.found(frame, 'sight');
      else if (core.hears(h)) core.found(frame, 'hearing');
    }
    switch (S.mode) {
      case 'patrol':
        b.state = 'idle';
        stepBeat(frame, h);
        break;
      case 'sniff':
        b.state = 'idle';
        stepSniff(frame, h);
        break;
      case 'search':
        b.state = 'idle';
        stepSearch(frame);
        break;
      case 'hunt':
        stepHunt(frame, h);
        break;
      default:
        drive(0, frame);
        break;
    }
  }

  // ---------------------------------------------------------------------------------------------- the per-step part
  const HW = { x: 0, z: 0 };
  /** Every step (rider.js brain.step): the horse's gait, its sounds, the unridden horse (stand / bolt / back). */
  function stepHorse(frame) {
    if (m.active || m.mountT >= 0) {
      m.maxV = Math.max(m.maxV, m.v);
      // blocked (a wall, a cart, the yard fence across the corridor): he stops and turns back along the road
      const moved = Math.hypot(f.actor.x - (m.px ?? f.actor.x), f.actor.z - (m.pz ?? f.actor.z));
      m.px = f.actor.x;
      m.pz = f.actor.z;
      m.stuck = m.v > 1.5 && moved < (m.v / 60) * 0.25 ? (m.stuck || 0) + 1 : 0;
      if (m.stuck > 45) {
        m.stuck = 0;
        m.blocked = (m.blocked || 0) + 1;
        m.v = 0;
        m.dir = -m.dir;
        m.beacon = null;
        if (m.act === 'charge' || m.act === 'overshoot') m.act = 'turn';
        cue('blocked', frame);
      }
      if (rig) {
        rig.step({ x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, v: m.v, ground });
        const ph = rig.gait.phase;
        if (ph < m.lastPhase && m.v > 3) {
          m.hoofbeats++;
          hsound(m.v > 8 ? 'hoofGallop' : 'hoofTrot', f.actor.x, f.actor.y + 0.2, f.actor.z);
        }
        m.lastPhase = ph;
      }
      if (m.dismountT >= 0) m.dismountT = -1;
      return;
    }
    // unridden
    if (m.dismountT >= 0 && ++m.dismountT >= MOUNT_AI.mountFrames) m.dismountT = -1;
    const B = M.horse;
    if (m.horseState === 'bolt' || m.horseState === 'leave') {
      // away along the road at a gallop, fading out (the bolt comes back; the leave does not)
      const t = frame - m.horseAt;
      const k = Math.min(1, t / 50);
      m.hv += (B.boltSpeed * k - m.hv) * 0.08;
      const q = road.nearest(m.hx, m.hz, NQ);
      const dir = m.horseState === 'leave' ? (Math.sin(m.hyaw) * q.tx + Math.cos(m.hyaw) * q.tz >= 0 ? 1 : -1) : m.boltDir || 1;
      road.at(q.s + dir * Math.max(4, m.hv * 0.6), AT);
      if (t > 30) m.hyaw = turnToward(m.hyaw, yawOf(AT.x - m.hx, AT.z - m.hz), turnRate * 1.5);
      m.hx += (Math.sin(m.hyaw) * m.hv) / 60;
      m.hz += (Math.cos(m.hyaw) * m.hv) / 60;
      m.hy = ground(m.hx, m.hz);
      if (rig) rig.setFade(Math.max(0, Math.min(1, (t - (m.horseState === 'leave' ? 40 : B.bolt)) / 60)));
      if (t >= (m.horseState === 'leave' ? 100 : B.bolt + 60)) {
        m.horseState = m.horseState === 'leave' ? 'gone' : 'away';
        m.horseAt = frame;
      }
    } else if (m.horseState === 'away') {
      m.hv = 0;
      if (frame - m.horseAt >= B.back && S.mode !== 'gone' && S.defeatedAt < 0) {
        // back: it comes in along the road from the far end, to `horseWait` m from its rider
        const q = road.nearest(f.actor.x, f.actor.z, NQ);
        const from = road.at(q.s + (m.boltDir || 1) * 30, { x: 0, z: 0, tx: 0, tz: 1, s: 0 });
        m.hx = from.x;
        m.hz = from.z;
        m.hy = ground(m.hx, m.hz);
        m.hyaw = yawOf(-from.tx * (m.boltDir || 1), -from.tz * (m.boltDir || 1));
        m.horseState = 'back';
        m.horseAt = frame;
        cue('horseBack', frame);
        hsound('neigh', m.hx, m.hy + 1.6, m.hz, -4);
      }
    } else if (m.horseState === 'back') {
      // trots back towards its rider along the road, fading in; stands when near
      const t = frame - m.horseAt;
      if (rig) rig.setFade(Math.max(0, 1 - t / 60));
      const q = road.nearest(f.actor.x, f.actor.z, NQ);
      const hq = road.nearest(m.hx, m.hz, NH);
      const goal = road.at(q.s + (hq.s > q.s ? 1 : -1) * MOUNT_AI.horseWait, AT);
      const d = Math.hypot(goal.x - m.hx, goal.z - m.hz);
      const v = d > 1 ? Math.min(MV.trot, d * 1.5) : 0;
      m.hv += (v - m.hv) * 0.1;
      if (d > 0.5) m.hyaw = turnToward(m.hyaw, yawOf(goal.x - m.hx, goal.z - m.hz), turnRate);
      m.hx += (Math.sin(m.hyaw) * m.hv) / 60;
      m.hz += (Math.cos(m.hyaw) * m.hv) / 60;
      m.hy = ground(m.hx, m.hz);
      if (d <= 1 && m.hv < 0.3 && t > 60) {
        m.horseState = 'stand';
        m.hv = 0;
        if (rig) rig.setFade(0);
        horseColliders(true);
      }
    } else if (m.horseState === 'stand') {
      m.hv = 0;
    }
    if (rig && m.horseState !== 'away' && m.horseState !== 'gone') rig.step({ x: m.hx, y: m.hy, z: m.hz, yaw: m.hyaw, v: m.hv, ground, idle: m.horseState === 'stand' });
    // the remount: out of the fight (his beat, the search), the horse standing — he walks to it and gets on
    if (m.horseState === 'stand' && S.defeatedAt < 0 && f.alive && (S.mode === 'patrol' || S.mode === 'search') && !S.driven && m.dismountT < 0) {
      mountPoint(HW);
      world.route = [[HW.x, HW.z]];
      S.pi = 0;
      if (Math.hypot(HW.x - f.actor.x, HW.z - f.actor.z) <= MOUNT_AI.remountNear && isFree(f)) mount(frame);
    }
  }

  // ---------------------------------------------------------------------------------------------- the render
  const SAD = { y: 0, z: 0, pitch: 0 };
  /** After the actor's render (rider.js): the horse under him, his feet point lifted onto the saddle. */
  function render(alpha, camPos) {
    const root = enemy.root;
    if (!root) return;
    const x = root.position.x;
    const y = root.position.y;
    const z = root.position.z;
    const yaw = root.rotation.y;
    const riding = m.active || m.mountT >= 0;
    if (rig) {
      if (riding) rig.render(x, y, z, yaw, camPos);
      else if (m.horseState !== 'away' && m.horseState !== 'gone') rig.render(m.hx, m.hy, m.hz, m.hyaw, camPos);
      else rig.root.visible = false;
      if (riding && S.defeatedAt < 0) rig.setFade(S.fade || 0);
    }
    // the seat: his hips on the saddle (the body's pitch carries him), eased up / down while he mounts / dismounts
    if (m.visualHold && m.holdSeat) {
      // defeated in the saddle: the fading shape stays where the saddle was (the horse has run)
      root.position.set(m.holdSeat.x, m.holdSeat.y, m.holdSeat.z);
      root.rotation.x = 0;
      return;
    }
    let k = riding ? 1 : 0;
    if (m.mountT >= 0) k = Math.min(1, m.mountT / MOUNT_AI.mountFrames);
    if (m.dismountT >= 0) k = 1 - Math.min(1, m.dismountT / MOUNT_AI.mountFrames);
    if (k <= 0) {
      root.rotation.x = 0;
      return;
    }
    const g = rig ? rig.gait.saddle(SAD) : ((SAD.y = HORSE_SADDLE_Y), (SAD.z = 0), (SAD.pitch = 0), SAD);
    const ry = g.y - MOUNT_AI.hip * Math.cos(g.pitch);
    const rz = g.z + MOUNT_AI.hip * Math.sin(g.pitch);
    // riding: the horse is at the actor; getting on / off: the horse stands at (hx, hz), he is beside it
    const bx = riding && m.mountT < 0 ? x : m.hx;
    const bz = riding && m.mountT < 0 ? z : m.hz;
    const by = riding && m.mountT < 0 ? y : m.hy;
    const byaw = riding && m.mountT < 0 ? yaw : m.hyaw;
    const sx = bx + Math.sin(byaw) * rz;
    const sz = bz + Math.cos(byaw) * rz;
    const sY = by + ry;
    // (getting on: from where he stood beside the horse)
    const x0 = m.mountT >= 0 && m.seatFrom ? m.seatFrom.x : x;
    const z0 = m.mountT >= 0 && m.seatFrom ? m.seatFrom.z : z;
    root.position.x = x0 + (sx - x0) * k;
    root.position.y = y + (sY - y) * k;
    root.position.z = z0 + (sz - z0) * k;
    root.rotation.x = -g.pitch * k;
    m.lastSeat = m.lastSeat || { x: 0, y: 0, z: 0 };
    m.lastSeat.x = root.position.x;
    m.lastSeat.y = root.position.y;
    m.lastSeat.z = root.position.z;
  }
  const HORSE_SADDLE_Y = 1.7;

  /** The base pose on horseback (rider.js stepAnim): the seated clip instead of the locomotion. True when handled. */
  function stepAnim() {
    if (!(m.active || m.mountT >= 0 || m.dismountT >= 0) || !f.alive) return false;
    if (f.act.kind === 'idle' && enemy.base !== 'rider_mounted' && has('rider_mounted')) {
      anim.play('rider_mounted', { blend: 8 });
      enemy.base = 'rider_mounted';
    }
    return true;
  }

  // the spy's beacon (W-41d: src/actors/ai/spy.js 'spy:rider' { id: the spy, rider })
  const offSpy = bus
    ? bus.on('spy:rider', (e) => {
        if (!e || e.rider !== enemy.id || !m.active) return;
        const spy = env.enemies?.().find?.((x) => x.id === e.id) || null;
        const x = spy ? spy.actor.x : f.actor.x;
        const z = spy ? spy.actor.z : f.actor.z;
        const q = road.nearest(x, z, { s: 0, x: 0, z: 0, d: 0, tx: 0, tz: 1 });
        m.beacon = { x: q.x, z: q.z, s: q.s, at: e.frame ?? env.frame ?? 0 };
        m.beacons++;
        if (S.mode === 'sniff') core.setMode('patrol', env.frame ?? 0);
      })
    : null;

  /** Defeated on horseback: the shape fades in the saddle, the horse bolts riderless after a moment. */
  function onDefeat(frame) {
    if (!m.active) {
      horseAdapter.leave(frame);
      return;
    }
    m.v = 0;
    m.defeatedAt = frame;
  }
  /** rider.js brain.step while defeated: the horse stands a moment under the fading shape, then runs off. */
  function stepDefeated(frame) {
    if (m.active && m.defeatedAt != null && frame - m.defeatedAt === 60) {
      m.hx = f.actor.x;
      m.hz = f.actor.z;
      m.hy = f.actor.y;
      m.hyaw = f.actor.yaw;
      m.active = false;
      m.visualHold = true;
      m.holdSeat = m.lastSeat ? { ...m.lastSeat } : { x: f.actor.x, y: f.actor.y + 0.6, z: f.actor.z };
      m.horseState = 'leave';
      m.horseAt = frame;
      if (rig) rig.gait.play('rear');
      hsound('neigh', m.hx, m.hy + 1.8, m.hz, 2);
    }
    if (m.active && rig) rig.step({ x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, v: 0, ground });
    else stepHorse(frame);
  }

  const api = {
    m,
    road,
    get active() {
      return m.active;
    },
    get visual() {
      return m.active || m.mountT >= 0 || m.dismountT >= 0 || !!m.visualHold;
    },
    get rig() {
      return rig;
    },
    rigReady,
    decide,
    stepHorse,
    stepDefeated,
    render,
    stepAnim,
    onHit,
    onDefeat,
    reachesRider,
    bladeSource,
    dismount: (frame = env.frame ?? 0) => dismount(frame, 'dismount'),
    bolt: (frame = env.frame ?? 0) => bolt(frame),
    mount: (frame = env.frame ?? 0) => mount(frame),
    retreat(frame) {
      if (!m.active) return false;
      m.fleeAt = -1;
      m.fleeWhy = 'retreat';
      return true;
    },
    /** QA: force a mounted act ('charge' | 'pass' | 'stomp' | 'rear'). */
    force(name, frame = env.frame ?? 0) {
      if (name === 'rear') {
        m.act = 'rear';
        m.actAt = frame;
        if (rig) rig.gait.play('rear');
        hsound('neigh');
        hsound('charge');
        cue('hoofbeats', frame);
        return true;
      }
      return startMounted(name, frame);
    },
    hurtbox: mHurt,
    /** W-43b: a host steering him (the ferry boss): towards a world point at a speed (the slow turn, the corridor). */
    ride: (tx, tz, vt, frame = env.frame ?? 0, faceOnly = false, brake = true) => ride(tx, tz, vt, frame, faceOnly, brake),
    /** W-43b: only the speed change (the heading kept). */
    drive: (want, frame = env.frame ?? 0) => drive(want, frame),
    /** W-43b: a horse sound at a world point ('neigh' | 'hoofGallop' | 'hoofTrot' | 'charge' | 'snort'). */
    sound: (name, x, y, z, gain = 0) => hsound(name, x, y, z, gain),
    dispose() {
      offSpy?.();
      horseColliders(false);
      if (rig) rig.dispose();
      rig = null;
    },
  };
  return api;
}

/** A def / registry entry may point here (ai: 'rider-mounted'): the W-25 Rider, mounted by default. */
export function createAI(enemy, env) {
  if (enemy.opts && !enemy.opts.mounted) enemy.opts.mounted = true;
  return createRiderAI(enemy, env);
}
