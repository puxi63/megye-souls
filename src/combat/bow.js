// W-17e (K-32): the ranger's BOW — the aim, the draw, the shots and every arrow in flight. Pure: no DOM, no three (the
// arrows' meshes: combat/bow-view.js; the hero's look: src/actors/hero-bow.js; the save: src/progression/bow.js).
// Deterministic (no rng, a fixed pool): the replay stays as it was. Data: src/data/skills/bow.js.
//
//   const bow = createBow(world)          combat.js makes one: world.bow
//   bow.control(f, it, s, frame)          the controller (controller.js step), when the bow is in the left hand: LT held
//                                         aims (nock, draw), RB the shot, RT artPinShot, LB the arrow kind. Returns
//                                         true when it owns this step's commands (the buffered light / heavy / skill /
//                                         offhand presses are consumed; a roll / an item still go through the buffer)
//   bow.walk(f, s, frame)                 the controller's locomotion while aiming / shooting: true when it moved him
//   bow.step(frame)                       the hit step (resolve.js, after the throws): the releases (a bow row at its
//                                         S), the flights (a body through the resolve chain — the guard / block, the
//                                         i-frames of a roll, poise / stance, the hitstop, the hit feel), the burns,
//                                         IJ-08's pick-up
//   bow.drawOf(f) → 0…1 · bow.fullFrames(f) · bow.count(f) · bow.toggleFire(f, frame) · bow.ensure(f)
// W-74: RT while aiming starts the fighter's chosen bow art — `f.bowArt` (src/progression/bow-arts.js binds it from the
// save): artPinShot (absent / the default) or artDoubleShot (TERV-2b 3.3 #14: a volley of 2 / 3 quick arrows, III the
// 2nd a tow arrow; RT still held on f10 with 40 focus → "rajzás", 5 arrows over 2 s). A volley's releases are the
// action's `bowVolley` frames (one arrow from the quiver each); shotClock(a) gives the view the current arrow's clock.
//
// The fighter's bow state (src/progression/bow.js binds it from the save; defaults on first use):
//   f.quiver { arrows, fire, fireSel }    the arrows (plain / tow) — the save's items.arrows / items.fireArrows
//   f.bowAim { on, nock, drawn, full, yaw, held, triple, tripleCdUntil, pinCdUntil, press, pressKind, dblCdUntil,
//              heavyHeld (W-74: the frames RT has been held, for the swarm) }
// W-75: the FLYING-TARGET ASSIST — `world.skyTargets` (a crebain flock registers itself: src/actors/ai/crebain.js;
// { birds[], targetable(), predict(bird, frames, out) }). While aiming, the live bird nearest the aim ray within
// BOW.skyRange / skyDeg is the target unless a ground foe is locked on or nearer in angle (f.bowAim.sky, the view's
// marker); the arrow is lobbed at the bird's predicted spot and steered a little in flight (p.sky). A volley's / an
// IJ-15 fan's arrows go at different birds and share a `burst` id (the flock's scatter rule: burstPending). The bird
// itself is struck by the flock's own projectile test (it calls bow.birdHit).
// Events: 'combat:bowAim' { phase 'on' | 'off' } · 'combat:bowShot' { phase 'launch' | 'impact' | 'land', art, fire,
//   draw, n, left, fireLeft, victim, head } · 'combat:bowRefused' { reason 'empty' | 'stamina' | 'cooldown' |
//   'noFire' } · 'combat:bowSelect' { fire } · 'combat:pin' { target, frames } · 'combat:bowRetrieve' { n } ·
//   'combat:bowBurn' { victim, dmg }.
import { artDoubleShot, artPinShot, BOW, BOW_ROWS, bowShot, doubleShotRow, FIRE_ARROW, HEAD_FAMILIES, PIN_FAMILIES, swarmTimes, volleyTimes } from '../data/skills/bow.js';
import { EMPOWER } from '../data/skills/focus.js';
import { WEAPONS } from '../data/weapons.js';
import { isInvulnerable, MAPS, startAttack, startDeath, startEnemyReaction, turnToward, yawOf } from './actions.js';

export const BOW_POOL = 16;
const D2R = Math.PI / 180;
/** A press waits this many frames for the shot's window (as the throw's memory). */
const PRESS_MEMORY = 12;
/** The arrow leaves the bow this far ahead of the chest (m) and this high (× height). */
const BOW_FORWARD = 0.5;
const BOW_HEIGHT = 0.8;

/** Is the bow the fighter's active left weapon (not stowed by the two-handed grip)? */
export const hasBow = (f) => !!f && !!f.off && f.off.class === 'bow' && !f.twoHand;

/** W-74: the bow art RT starts (the fighter's choice; the pin shot by default). */
export const bowArtOf = (f) => (f && f.bowArt === 'artDoubleShot' ? 'artDoubleShot' : 'artPinShot');
/** W-74: the double shot's level (the save's combat.artLevels.artDoubleShot + PE-12, I … III). */
export const doubleLevelOf = (f) => Math.max(1, Math.min(3, ((f && f.artLevels && f.artLevels.artDoubleShot) || 1) + (f && f.mods ? f.mods.artLevel | 0 : 0)));
/** W-74: the arrows of a double shot at the fighter's level. */
export const doubleArrowsOf = (f) => artDoubleShot.arrows[doubleLevelOf(f) - 1];
/** W-74: the frame the chosen art's cooldown ends (the HUD). */
export const bowArtCdUntil = (f) => (f && f.bowAim ? (bowArtOf(f) === 'artDoubleShot' ? f.bowAim.dblCdUntil ?? -1 : f.bowAim.pinCdUntil) : -1);

/**
 * W-74: the clock of the arrow being shot (the view scrubs the shot clip by it): { t, S } of the action's current
 * arrow — the plain shot / the pin shot: the action's own; a volley: from the previous release to the next one.
 */
export function shotClock(a) {
  const V = a.bowVolley;
  if (!V) return { t: a.t, S: a.S };
  const i = a.bowVi | 0;
  if (i >= V.length) return { t: a.t - V[V.length - 1], S: 0 };
  const base = i > 0 ? V[i - 1] + artDoubleShot.A : 0;
  return { t: a.t - base, S: V[i] - base };
}

/** The default quiver / aim state of a fighter (the sandbox, a QA fighter: a full quiver, no tow arrows). */
export function ensureBow(f) {
  if (!f.quiver) f.quiver = { arrows: BOW.max, fire: 0, fireSel: false };
  if (!f.bowAim) f.bowAim = { on: false, nock: 0, drawn: 0, full: 0, yaw: 0, triple: false, tripleCdUntil: -1, pinCdUntil: -1, dblCdUntil: -1, heavyHeld: 0, press: -1, pressKind: null, since: -1 };
  return f;
}

/** The quiver's maximum with the talents (IJ-13 +10). */
export const arrowMaxOf = (f) => BOW.max + (f && f.mods ? f.mods.arrowMax : 0);
/** The full draw in frames with the talents (IJ-03 −2). */
export const fullFramesOf = (f) => Math.max(BOW.minDraw, BOW.draw + (f && f.mods ? f.mods.bowDraw : 0));

export function createBow(world) {
  const pool = [];
  for (let i = 0; i < BOW_POOL; i++) {
    pool.push({
      live: false, pid: 0, owner: null, born: 0, dist: 0, fire: false, art: null, draw: 0, head: false, triple: false,
      through: 1, hitIds: [], retrievable: false, sky: null, burst: 0,
      x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0,
      act: { kind: 'attack', name: null, row: null, weapon: null, hand: 'off', projectile: true, arrow: true, hit: false, opened: true, broken: false, hitstopDone: true, warded: false, t: 0, S: 0, A: 0 },
      landed: false, landedUntil: 0, lx: 0, ly: 0, lz: 0, dx: 0, dy: 0, dz: -1,
    });
  }
  let seq = 0;
  let landN = 0;
  let burstSeq = 0;
  const burns = [];
  const stats = { launched: 0, hits: 0, missed: 0, pinned: 0, heads: 0, burns: 0, retrieved: 0, triples: 0, volleys: 0, volleyArrows: 0, swarms: 0, skyShots: 0, birds: 0 };
  const P0 = { x: 0, y: 0, z: 0 };
  const P1 = { x: 0, y: 0, z: 0 };
  const PM = { x: 0, y: 0, z: 0 };
  const ROWS = new Map(); // the shot rows by draw / fire / head (frozen, cached: a handful)
  const emit = (t, p) => world.emit(t, p);

  /** A shot row's variant: the motion value and stance by the draw (in 10 % steps), the tow arrow's fire, IJ-07's head. */
  function rowFor(base, draw, fire, headMul) {
    const d10 = Math.round(draw * 10);
    const key = `${base.art || 'shot'}|${d10}|${fire ? 1 : 0}|${headMul}`;
    let r = ROWS.get(key);
    if (r) return r;
    const k = d10 / 10;
    // (the arts' arrows — the pin shot, W-74 the double shot's — keep their own MV and stance, not the draw's)
    const own = base !== bowShot;
    const mvDraw = own ? 1 : BOW.mv[0] + (BOW.mv[1] - BOW.mv[0]) * k;
    const stance = own ? base.stance : Math.round(BOW.stance[0] + (BOW.stance[1] - BOW.stance[0]) * k);
    // the tow arrow (TERV-2b #33 "40 szúrás + 30 tűz"): one fire hit [értelmezés] — the motion value × (40 + 30) / 40
    const fireMul = fire ? (40 + FIRE_ARROW.fireAdd) / 40 : 1;
    r = Object.freeze({ ...base, MV: base.MV * mvDraw * fireMul * headMul, stance, type: fire ? 'fire' : base.type, riderFireMul: fire ? BOW.riderFireMul : 0, arrowFire: fire });
    ROWS.set(key, r);
    return r;
  }

  const levelOf = (f) => Math.max(1, Math.min(3, f.artLevels?.artPinShot ?? 1));
  const weaponOf = (f) => (f.off && f.off.class === 'bow' ? f.off : WEAPONS['hunting-bow']);

  function count(f) {
    ensureBow(f);
    return f.quiver.fireSel && f.quiver.fire > 0 ? f.quiver.fire : f.quiver.arrows;
  }

  function drawOf(f) {
    const B = f.bowAim;
    if (!B || !B.on) return 0;
    return Math.min(1, B.drawn / fullFramesOf(f));
  }

  /** The soft aim: the lock-on target, else the nearest foe within ± aimDeg of the aim yaw and the range. */
  function aimTarget(f, yaw) {
    const t = world.lockTargetOf(f);
    if (t && t.actor && t.alive !== false) return t;
    const F = world.fighters;
    const fa = f.actor;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const cosA = Math.cos((BOW.aimDeg + (f.mods ? f.mods.aimDeg : 0)) * D2R); // (IJ-05: 15 → 20°)
    let best = null;
    let bd = BOW.range;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      const dx = v.actor.x - fa.x;
      const dz = v.actor.z - fa.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3 || d >= bd) continue;
      if ((dx * fx + dz * fz) / d < cosA) continue;
      if (Math.abs(v.actor.y - fa.y) > 5) continue;
      best = v;
      bd = d;
    }
    return best;
  }

  /**
   * W-75: the live bird nearest the aim ray (horizontally: its distance beside the ray, the nearer a little better)
   * within the range and the cone — { prov, bird, ang } | null. `skip`: birds already taken (a volley, a fan).
   */
  function skyPick(f, yaw, skip = null) {
    const L = world.skyTargets;
    if (!L || !L.length) return null;
    const fa = f.actor;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const tanA = Math.tan((BOW.skyDeg + (f.mods ? f.mods.aimDeg : 0)) * D2R);
    let best = null;
    let bs = Infinity;
    for (let i = 0; i < L.length; i++) {
      const prov = L[i];
      if (!prov.targetable()) continue;
      const birds = prov.birds;
      for (let k = 0; k < birds.length; k++) {
        const b = birds[k];
        if (!b.live || (skip && skip.includes(b))) continue;
        const dx = b.x - fa.x;
        const dz = b.z - fa.z;
        const d = Math.hypot(dx, dz);
        if (d > BOW.skyRange) continue;
        const fwd = dx * fx + dz * fz;
        if (fwd < -0.5) continue;
        const lat = Math.abs(dx * fz - dz * fx);
        if (lat > Math.max(BOW.skyNear, fwd * tanA)) continue;
        const sc = lat + d * 0.05;
        if (sc < bs) {
          bs = sc;
          best = { prov, bird: b, ang: Math.atan2(lat, Math.max(fwd, 0.5)) };
        }
      }
    }
    return best;
  }

  /** W-75: what the bow aims at — { tgt } a ground foe (the lock-on always), or { sky } a bird, or neither. */
  function chooseAim(f, yaw) {
    const lock = world.lockTargetOf(f);
    if (lock && lock.actor && lock.alive !== false) return { tgt: lock, sky: null };
    const tgt = aimTarget(f, yaw);
    const sky = skyPick(f, yaw);
    if (!sky) return { tgt, sky: null };
    if (tgt) {
      const dx = tgt.actor.x - f.actor.x;
      const dz = tgt.actor.z - f.actor.z;
      const fwd = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const lat = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
      if (Math.atan2(lat, Math.max(fwd, 0.5)) <= sky.ang) return { tgt, sky: null };
    }
    return { tgt: null, sky };
  }

  const SQ = { x: 0, y: 0, z: 0 };
  const SD = { x: 0, y: 0, z: 0 };
  /**
   * W-75: the lob at a bird from (x, y, z) at `speed`: its spot predicted at the arrow's flight time (3 passes), the low
   * ballistic angle under BOW.gravity (the 45° throw when out of reach). The unit direction in SD.
   */
  function skyAim(x, y, z, speed, sky) {
    const g = BOW.gravity;
    const b = sky.bird;
    let t = Math.hypot(b.x - x, b.y - y, b.z - z) / speed;
    for (let pass = 0; pass < 3; pass++) {
      sky.prov.predict(b, Math.max(0, Math.round(t * 60)), SQ);
      const dx = SQ.x - x;
      const dz = SQ.z - z;
      const dy = SQ.y - y;
      const dh = Math.hypot(dx, dz);
      if (dh < 0.3) {
        const l = Math.hypot(dx, dy, dz) || 1;
        SD.x = dx / l;
        SD.y = dy / l;
        SD.z = dz / l;
        t = l / speed;
        continue;
      }
      const s2 = speed * speed;
      const disc = s2 * s2 - g * (g * dh * dh + 2 * dy * s2);
      const th = disc >= 0 ? Math.atan((s2 - Math.sqrt(disc)) / (g * dh)) : Math.PI / 4;
      const c = Math.cos(th);
      SD.x = (dx / dh) * c;
      SD.y = Math.sin(th);
      SD.z = (dz / dh) * c;
      t = dh / (speed * c);
    }
    return SD;
  }

  /** W-75: the birds already taken by the live arrows of a burst (a volley's next arrow goes at another bird). */
  function burstBirds(burst, out) {
    out.length = 0;
    if (!burst) return out;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.live && p.burst === burst && p.sky) out.push(p.sky.bird);
    }
    return out;
  }
  const TAKEN = [];

  function startAim(f, frame) {
    const B = f.bowAim;
    B.on = true;
    B.nock = 0;
    B.drawn = 0;
    B.full = 0;
    B.triple = false;
    B.since = frame;
    const t = world.lockTargetOf(f);
    B.yaw = t && t.actor ? yawOf(t.actor.x - f.actor.x, t.actor.z - f.actor.z) : f.actor.yaw;
    emit('combat:bowAim', { frame, id: f.id, player: f.player, phase: 'on' });
  }
  function endAim(f, frame) {
    const B = f.bowAim;
    if (!B.on) return;
    B.on = false;
    B.nock = 0;
    B.drawn = 0;
    B.full = 0;
    B.triple = false;
    B.press = -1;
    B.sky = null;
    emit('combat:bowAim', { frame, id: f.id, player: f.player, phase: 'off' });
  }

  function refuse(f, frame, reason) {
    emit('combat:bowRefused', { frame, id: f.id, player: f.player, reason });
    return false;
  }

  /** RB / RT while aiming: the shot / the pin shot starts (an attack row). Returns true when it started. */
  function shoot(f, kind, frame) {
    const B = f.bowAim;
    const Q = f.quiver;
    const fire = Q.fireSel && Q.fire > 0;
    if (!fire && Q.arrows <= 0) return refuse(f, frame, 'empty');
    if (f.stamina && !f.stamina.canStart()) return refuse(f, frame, 'stamina');
    if (kind === 'heavy' && bowArtOf(f) === 'artDoubleShot') return shootDouble(f, frame);
    const pin = kind === 'heavy';
    if (pin && frame < B.pinCdUntil) return refuse(f, frame, 'cooldown');
    const draw = drawOf(f);
    const base = pin ? artPinShot : bowShot;
    const { tgt, sky } = chooseAim(f, B.yaw);
    const turnYaw = tgt ? yawOf(tgt.actor.x - f.actor.x, tgt.actor.z - f.actor.z) : sky ? yawOf(sky.bird.x - f.actor.x, sky.bird.z - f.actor.z) : B.yaw;
    f.chain.index = 0;
    f.sprintFrames = 0;
    const a = startAttack(f, base, { name: pin ? 'artPinShot' : 'bowShot', cls: BOW_ROWS, weapon: weaponOf(f), hand: 'off', frame, turnYaw, target: tgt, map: MAPS.MAP_PLAIN });
    if (pin) {
      // "húzás 24 + 6": what is drawn already counts — the release after the rest of the draw + 6
      const rest = Math.max(0, fullFramesOf(f) - B.drawn);
      const S = Math.max(base.release, rest + base.release);
      const d = base.S - S;
      a.S = S;
      a.activeEnd -= d;
      a.endT -= d;
      a.bowDraw = 1;
      B.pinCdUntil = frame + base.cooldown;
    } else a.bowDraw = B.nock >= BOW.nock ? draw : 0;
    a.bowFire = fire;
    a.bowTarget = tgt;
    a.bowSky = sky;
    a.bowYaw = turnYaw;
    a.bowTriple = !pin && B.triple && !!(f.mods && f.mods.tripleShot) && frame >= B.tripleCdUntil;
    if (a.bowTriple) B.tripleCdUntil = frame + BOW.tripleCd;
    a.bowBurst = a.bowTriple ? ++burstSeq : 0; // (W-75: the IJ-15 fan is one burst)
    a.bowLevel = pin ? levelOf(f) : 1;
    B.nock = 0;
    B.drawn = 0;
    B.full = 0;
    B.triple = false;
    if (pin) world.emit('combat:ability', { frame, id: f.id, player: f.player, key: 'artPinShot', hand: 'off' });
    return true;
  }

  /** W-74: RT while aiming with the double shot chosen — the volley starts (its releases: bowVolley). */
  function shootDouble(f, frame) {
    const B = f.bowAim;
    if (frame < (B.dblCdUntil ?? -1)) return refuse(f, frame, 'cooldown');
    const times = volleyTimes(doubleArrowsOf(f));
    const row = doubleShotRow(times);
    const { tgt, sky } = chooseAim(f, B.yaw);
    const turnYaw = tgt ? yawOf(tgt.actor.x - f.actor.x, tgt.actor.z - f.actor.z) : sky ? yawOf(sky.bird.x - f.actor.x, sky.bird.z - f.actor.z) : B.yaw;
    f.chain.index = 0;
    f.sprintFrames = 0;
    const a = startAttack(f, row, { name: 'artDoubleShot', cls: BOW_ROWS, weapon: weaponOf(f), hand: 'off', frame, turnYaw, target: tgt, map: MAPS.MAP_PLAIN });
    a.bowVolley = times;
    a.bowVi = 0;
    a.bowDraw = 0;
    a.bowFire = !!(f.quiver.fireSel && f.quiver.fire > 0);
    a.bowTarget = tgt;
    a.bowSky = sky;
    a.bowBurst = ++burstSeq; // (W-75: a volley is one burst — the crebain's scatter rule)
    a.bowYaw = turnYaw;
    a.bowTriple = false;
    a.bowLevel = doubleLevelOf(f);
    a.bowShot = 0;
    a.empChecked = false;
    B.dblCdUntil = frame + artDoubleShot.cooldown;
    B.nock = 0;
    B.drawn = 0;
    B.full = 0;
    B.triple = false;
    stats.volleys++;
    world.emit('combat:ability', { frame, id: f.id, player: f.player, key: 'artDoubleShot', hand: 'off', n: times.length });
    return true;
  }

  /**
   * W-74: "rajzás" (TERV-2b 3.3 #14 empowered): RT still held on the volley's f10 (EMPOWER.holdFrames) and the focus
   * covers the art (40; PE-12 30) → 5 arrows over 2 s, the first after +6 f. True when it turned into the swarm.
   */
  function trySwarm(f, a, frame) {
    a.empChecked = true;
    const fo = world.focus;
    if (!fo || !f.focus || !f.bowAim || (f.bowAim.heavyHeld | 0) < EMPOWER.holdFrames) return false;
    const cost = fo.artCost(f);
    if (!fo.spend(f, cost, frame, 'empower', 'artDoubleShot')) return false;
    const times = swarmTimes();
    const row = doubleShotRow(times);
    a.row = row;
    a.R = row.R;
    a.endT = a.activeEnd + row.R;
    a.bowVolley = times;
    a.bowVi = 0;
    a.empowered = true;
    a.bowYaw = null; // (the body follows the aim while the swarm walks)
    f.focus.flashUntil = frame + EMPOWER.flashFrames;
    stats.swarms++;
    world.emit('combat:focus', { phase: 'empower', frame, id: f.id, player: f.player, value: f.focus.value, max: f.focus.max, n: cost, why: 'art', key: 'artDoubleShot' });
    return true;
  }

  const api = {
    pool,
    stats,
    count,
    drawOf,
    ensure: ensureBow,
    fullFrames: fullFramesOf,
    arrowMax: arrowMaxOf,
    /** LB while aiming / the HUD: the arrow kind (plain ↔ tow), when there are tow arrows. */
    toggleFire(f, frame) {
      ensureBow(f);
      const Q = f.quiver;
      if (!Q.fireSel && Q.fire <= 0) return refuse(f, frame, 'noFire');
      Q.fireSel = !Q.fireSel;
      emit('combat:bowSelect', { frame, id: f.id, player: f.player, fire: Q.fireSel, left: count(f) });
      return true;
    },
    control(f, it, s, frame) {
      ensureBow(f);
      const B = f.bowAim;
      if (!hasBow(f) || !f.alive || f.controlLock) {
        if (B.on) endAim(f, frame);
        return false;
      }
      const a = f.act;
      const held = !!(it.btn.skill && it.btn.skill.down);
      const free = a.kind === 'idle';
      const bowAct = a.kind === 'attack' && a.row && a.row.bow;
      const buf = world.bufferOf(f);
      if (!held) {
        if (B.on) endAim(f, frame);
        // a stray LT press of the bow hand is not the sword's art
        if (buf && buf.peek() === 'skill') buf.consume();
        return false;
      }
      if (!free && !bowAct) {
        // a roll, a stagger, an item …: the aim waits (it starts again when he is free and LT is still held)
        if (B.on) endAim(f, frame);
        if (buf && buf.peek() === 'skill') buf.consume();
        return false;
      }
      if (!B.on) startAim(f, frame);
      // (W-74: RT's hold — the double shot's swarm reads it on its f10)
      B.heavyHeld = it.btn.heavy && it.btn.heavy.down ? (B.heavyHeld | 0) + 1 : 0;
      // the aim's yaw: the lock-on target, else the right stick / mouse turns it
      const t = world.lockTargetOf(f);
      if (t && t.actor && t.alive !== false) B.yaw = yawOf(t.actor.x - f.actor.x, t.actor.z - f.actor.z);
      else if (it.look && it.look.x) B.yaw -= it.look.x * BOW.lookGain;
      // W-75: the bird the next arrow would go at (the view marks it); only when a flock is about
      B.sky = world.skyTargets && world.skyTargets.length ? chooseAim(f, B.yaw).sky : null;
      // the commands of the aim (the buffer's copies are consumed: they are the bow's, not the sword's)
      if (it.cmd.offhand) api.toggleFire(f, frame);
      if (it.cmd.light) {
        B.press = frame;
        B.pressKind = 'light';
      } else if (it.cmd.heavy) {
        B.press = frame;
        B.pressKind = 'heavy';
      }
      if (buf) {
        const k = buf.peek();
        if (k === 'light' || k === 'heavy' || k === 'skill' || k === 'offhand') buf.consume();
      }
      if (free) {
        if (B.nock < BOW.nock) B.nock++;
        else {
          const full = fullFramesOf(f);
          if (B.drawn < full) B.drawn++;
          else {
            B.full++;
            if (!B.triple && f.mods && f.mods.tripleShot && B.full >= BOW.tripleArm && frame >= B.tripleCdUntil) {
              B.triple = true;
              emit('combat:bowTriple', { frame, id: f.id, player: f.player });
            }
          }
        }
      }
      if (B.press >= 0) {
        if (frame - B.press > PRESS_MEMORY) B.press = -1;
        else if (free && (B.nock >= BOW.nock || B.pressKind === 'heavy')) {
          const kind = B.pressKind;
          B.press = -1;
          shoot(f, kind, frame);
        }
      }
      return true;
    },
    walk(f, s, frame) {
      const B = f.bowAim;
      if (!B || !B.on || !hasBow(f)) return false;
      const a = f.act;
      if (!(a.kind === 'idle' || (a.kind === 'attack' && a.row && a.row.bow))) return false;
      const v = s && s.mag > 0.1 ? (BOW.aimWalk * Math.min(1, s.mag / 0.6)) / 60 : 0;
      if (v > 0) {
        f.move.x += (s.x / s.mag) * v;
        f.move.z += (s.z / s.mag) * v;
        f.moveYaw = s.yaw;
      }
      f.speed = v * 60;
      f.sprintFrames = 0;
      // the body turns to the aim (an attack's own startup turn may already hold it)
      const yaw = a.kind === 'attack' && a.bowYaw != null ? a.bowYaw : B.yaw;
      f.actor.yaw = turnToward(f.actor.yaw, yaw, (BOW.aimTurnDeg / 60) * D2R);
      void frame;
      return true;
    },
    step(frame) {
      const F = world.fighters;
      // 1. the releases: a bow row at its S, on an advancing animation step
      for (let i = 0; i < F.length; i++) {
        const f = F[i];
        const a = f.act;
        if (a.kind !== 'attack' || !a.row || !a.row.bow || f.dt !== 1) continue;
        if (a.bowVolley) {
          volleyStep(f, a, frame);
          continue;
        }
        if (a.t !== a.S || a.thrown) continue;
        release(f, a, frame);
      }
      // 2. the flights
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (p.landed && frame >= p.landedUntil) p.landed = false;
        if (p.live) fly(p, frame);
      }
      // 3. the tow arrows' burns
      for (let i = burns.length - 1; i >= 0; i--) {
        const b = burns[i];
        const v = b.v;
        if (!v.alive || frame >= b.until) {
          burns.splice(i, 1);
          continue;
        }
        if ((frame - b.from) % 30 !== 29) continue;
        const dmg = b.perTick;
        v.hp -= dmg;
        stats.burns++;
        emit('combat:bowBurn', { frame, id: b.owner.id, victim: v.id, dmg });
        if (v.hp <= 0) {
          if (v.infiniteHp) v.hp = v.hpMax;
          else startDeath(v, frame);
        }
      }
      // 4. IJ-08: the hero picks up his arrows (on the ground within 2 m, in a dead body within 2 m)
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        if (!f.alive || !f.mods || !f.mods.retrieve || !f.quiver) continue;
        let got = 0;
        for (let k = 0; k < pool.length; k++) {
          const p = pool[k];
          if (!p.landed || p.owner !== f || !p.retrievable) continue;
          if (Math.hypot(p.lx - f.actor.x, p.lz - f.actor.z) > BOW.retrieveReach) continue;
          p.landed = false;
          p.retrievable = false;
          got++;
        }
        for (let k = 0; k < F.length; k++) {
          const v = F[k];
          if (v.alive || !(v.arrowsIn > 0) || v.arrowsOwner !== f) continue;
          if (Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) > BOW.retrieveReach) continue;
          got += v.arrowsIn;
          v.arrowsIn = 0;
        }
        if (got > 0) {
          const max = arrowMaxOf(f);
          f.quiver.arrows = Math.min(max, f.quiver.arrows + got);
          stats.retrieved += got;
          emit('combat:bowRetrieve', { frame, id: f.id, player: f.player, n: got, left: f.quiver.arrows });
        }
      }
    },
    /** W-75: the bird the fighter's aim is on now ({ prov, bird } | null — the view's marker). */
    skyOf(f) {
      return f && f.bowAim && f.bowAim.on ? f.bowAim.sky || null : null;
    },
    /** W-75: the flock's projectile test struck a bird with arrow `p` (the arrow is spent there). */
    birdHit(p, frame, victim, b) {
      p.live = false;
      p.landed = false;
      stats.birds++;
      stats.hits++;
      emit('combat:bowShot', { phase: 'impact', frame, id: p.owner.id, player: p.owner.player, pid: p.pid, fire: p.fire, art: p.art, victim, bird: true, aimed: !!(p.sky && p.sky.bird === b), burst: p.burst, head: false, x: p.x, y: p.y, z: p.z });
    },
    /** W-75: are arrows of this burst (a volley, an IJ-15 fan) still to come — on the string or in the air? */
    burstPending(burst) {
      if (!burst) return false;
      for (let i = 0; i < pool.length; i++) if (pool[i].live && pool[i].burst === burst) return true;
      const F = world.fighters;
      for (let i = 0; i < F.length; i++) {
        const a = F[i].act;
        if (a.kind === 'attack' && a.bowBurst === burst && a.bowVolley && (a.bowVi | 0) < a.bowVolley.length) return true;
      }
      return false;
    },
    /** The view / QA: every arrow (live or lying). */
    clear() {
      for (const p of pool) {
        p.live = false;
        p.landed = false;
      }
      burns.length = 0;
    },
  };

  function slot() {
    for (let i = 0; i < pool.length; i++) if (!pool[i].live && !pool[i].landed) return pool[i];
    let p = null;
    for (let i = 0; i < pool.length; i++) if (!pool[i].live && (!p || pool[i].landedUntil < p.landedUntil)) p = pool[i];
    if (p) return p;
    p = pool[0];
    for (let i = 1; i < pool.length; i++) if (pool[i].born < p.born) p = pool[i];
    return p;
  }

  /** W-74: a volley's step — the swarm's check on its first release frame, then each arrow at its frame. */
  function volleyStep(f, a, frame) {
    if (!a.empChecked && a.t >= a.bowVolley[0] && trySwarm(f, a, frame)) return;
    const V = a.bowVolley;
    if (a.bowVi >= V.length || a.t !== V[a.bowVi]) return;
    const k = a.bowVi++;
    if (!releaseVolley(f, a, k, frame)) a.bowVi = V.length; // (the quiver ran dry: the rest is not shot)
  }

  /** W-74: one arrow of a volley (the k-th): its own arrow from the quiver, the 2nd a tow arrow at III. */
  function releaseVolley(f, a, k, frame) {
    ensureBow(f);
    const Q = f.quiver;
    const lv = a.bowLevel || 1;
    const fire = Q.fire > 0 && (!!a.bowFire || (k === 1 && artDoubleShot.fireSecond[lv - 1]));
    if (fire) Q.fire--;
    else if (Q.arrows > 0) Q.arrows--;
    else {
      refuse(f, frame, 'empty');
      return false;
    }
    if (fire && Q.fire <= 0) Q.fireSel = false;
    a.thrown = 1;
    a.bowShot = k + 1;
    const fa = f.actor;
    const aimYaw = f.bowAim && f.bowAim.on ? f.bowAim.yaw : fa.yaw;
    let tgt = a.bowTarget && a.bowTarget.alive ? a.bowTarget : null;
    // W-75: a volley at the flock — every arrow at a bird not yet taken by the volley's arrows in the air
    let sky = null;
    if (a.bowSky) {
      const taken = burstBirds(a.bowBurst, TAKEN);
      sky = a.bowSky.bird.live && !taken.includes(a.bowSky.bird) ? a.bowSky : skyPick(f, aimYaw, taken);
      if (sky) a.bowSky = sky;
    }
    if (!tgt && !sky) tgt = aimTarget(f, aimYaw);
    a.bowTarget = tgt;
    const draw = artDoubleShot.speedDraw;
    const top = a.weapon?.arrowSpeed || weaponOf(f).arrowSpeed || BOW.speed[1];
    const speed = (BOW.speed[0] + (BOW.speed[1] - BOW.speed[0]) * draw) * (top / BOW.speed[1]);
    const hy = fa.y + f.height * BOW_HEIGHT * (f.crouching ? 0.6 : 1);
    let cx = Math.sin(fa.yaw);
    let cz = Math.cos(fa.yaw);
    let cy = 0;
    if (sky) {
      const dx = sky.bird.x - fa.x;
      const dz = sky.bird.z - fa.z;
      fa.yaw = yawOf(dx, dz);
      const D = skyAim(fa.x + Math.sin(fa.yaw) * BOW_FORWARD, hy, fa.z + Math.cos(fa.yaw) * BOW_FORWARD, speed, sky);
      cx = D.x;
      cy = D.y;
      cz = D.z;
      stats.skyShots++;
    } else if (tgt) {
      const dx = tgt.actor.x - fa.x;
      const dz = tgt.actor.z - fa.z;
      const dh = Math.hypot(dx, dz) || 1;
      cx = dx / dh;
      cz = dz / dh;
      const tFlight = dh / speed;
      const ty = tgt.actor.y + tgt.height * 0.62 + 0.5 * BOW.gravity * tFlight * tFlight;
      cy = (ty - hy) / dh;
      fa.yaw = yawOf(dx, dz);
    }
    const row = rowFor(artDoubleShot, draw, fire, 1);
    const mark = !!(f.mods && f.mods.tripleShot); // (IJ-15's synergy: the volley's hits mark as the triple's)
    const hl = sky ? Math.hypot(cx, cz) || 1 : 1;
    launch(f, a, row, fa.x + (cx / hl) * BOW_FORWARD, hy, fa.z + (cz / hl) * BOW_FORWARD, cx, cy, cz, speed, frame, { fire, draw, head: false, triple: mark, sky, burst: a.bowBurst || 0 });
    stats.volleyArrows++;
    emit('combat:bowShot', { phase: 'launch', frame, id: f.id, player: f.player, art: 'artDoubleShot', fire, draw, n: 1, k, of: a.bowVolley.length, swarm: !!a.empowered, left: Q.arrows, fireLeft: Q.fire, x: fa.x, y: hy, z: fa.z });
    return true;
  }

  function release(f, a, frame) {
    ensureBow(f);
    const Q = f.quiver;
    const fire = !!a.bowFire && Q.fire > 0;
    if (fire) Q.fire--;
    else if (Q.arrows > 0) Q.arrows--;
    else {
      a.thrown = 1;
      refuse(f, frame, 'empty');
      return;
    }
    if (fire && Q.fire <= 0) Q.fireSel = false;
    a.thrown = 1;
    const fa = f.actor;
    const tgt = a.bowTarget && a.bowTarget.alive ? a.bowTarget : null;
    const draw = a.bowDraw ?? 1;
    // W-73: a bow's own top speed (the elven short bow 50 m/s, TERV-2 8.2) scales the draw's range; else BOW.speed
    const top = a.weapon?.arrowSpeed || weaponOf(f).arrowSpeed || BOW.speed[1];
    const speed = (BOW.speed[0] + (BOW.speed[1] - BOW.speed[0]) * draw) * (top / BOW.speed[1]);
    const hy = fa.y + f.height * BOW_HEIGHT * (f.crouching ? 0.6 : 1);
    // IJ-07: a full-draw shot at a held target goes for the head
    const headMul = f.mods && f.mods.headshot && draw >= BOW.headDraw && tgt ? f.mods.headshot : 1;
    let cx = Math.sin(fa.yaw);
    let cz = Math.cos(fa.yaw);
    let cy = 0;
    if (tgt) {
      const dx = tgt.actor.x - fa.x;
      const dz = tgt.actor.z - fa.z;
      const dh = Math.hypot(dx, dz) || 1;
      cx = dx / dh;
      cz = dz / dh;
      const tFlight = dh / speed;
      const aimH = headMul > 1 ? 0.9 : 0.62;
      const ty = tgt.actor.y + tgt.height * aimH + 0.5 * BOW.gravity * tFlight * tFlight;
      cy = (ty - hy) / dh;
    }
    const base = a.row.art === 'artPinShot' ? artPinShot : bowShot;
    const row = rowFor(base, draw, fire, headMul);
    const n = a.bowTriple ? 3 : 1;
    if (n > 1) stats.triples++;
    // W-75: at the flock — the arrow (the fan: each of the three) lobbed at its own bird
    if (!tgt && a.bowSky) {
      const aimYaw = f.bowAim && f.bowAim.on ? f.bowAim.yaw : fa.yaw;
      const taken = burstBirds(a.bowBurst, TAKEN);
      let sky = a.bowSky.bird.live ? a.bowSky : skyPick(f, aimYaw, taken);
      if (sky) {
        fa.yaw = yawOf(sky.bird.x - fa.x, sky.bird.z - fa.z);
        for (let k = 0; k < n && sky; k++) {
          taken.push(sky.bird);
          const ox = fa.x + Math.sin(fa.yaw) * BOW_FORWARD;
          const oz = fa.z + Math.cos(fa.yaw) * BOW_FORWARD;
          const D = skyAim(ox, hy, oz, speed, sky);
          launch(f, a, row, ox, hy, oz, D.x, D.y, D.z, speed, frame, { fire, draw, head: false, triple: n > 1, sky, burst: a.bowBurst || 0 });
          stats.skyShots++;
          if (k < n - 1) sky = skyPick(f, aimYaw, taken) || sky;
        }
        emit('combat:bowShot', { phase: 'launch', frame, id: f.id, player: f.player, art: base.art || null, fire, draw: +draw.toFixed(2), n, sky: true, left: Q.arrows, fireLeft: Q.fire, x: fa.x, y: hy, z: fa.z });
        return;
      }
    }
    for (let k = 0; k < n; k++) {
      const off = n > 1 ? (k / (n - 1) - 0.5) * 2 * BOW.tripleDeg * D2R : 0;
      const c = Math.cos(off);
      const sn = Math.sin(off);
      const dx = cx * c + cz * sn;
      const dz = -cx * sn + cz * c;
      launch(f, a, row, fa.x + dx * BOW_FORWARD, hy, fa.z + dz * BOW_FORWARD, dx, cy, dz, speed, frame, { fire, draw, head: headMul > 1, triple: n > 1, burst: a.bowBurst || 0 });
    }
    emit('combat:bowShot', { phase: 'launch', frame, id: f.id, player: f.player, art: base.art || null, fire, draw: +draw.toFixed(2), n, left: Q.arrows, fireLeft: Q.fire, x: fa.x, y: hy, z: fa.z });
  }

  function launch(f, a, row, x, y, z, dx, dy, dz, speed, frame, o) {
    const p = slot();
    const l = Math.hypot(dx, dy, dz) || 1;
    p.live = true;
    p.landed = false;
    p.pid = ++seq;
    p.owner = f;
    p.born = frame;
    p.dist = 0;
    p.fire = o.fire;
    p.draw = o.draw;
    p.head = o.head;
    p.triple = o.triple;
    p.art = row.art || null;
    p.through = row.through ? row.through[(a.bowLevel || 1) - 1] : 1;
    p.hitIds.length = 0;
    p.retrievable = false;
    p.sky = o.sky || null;
    p.burst = o.burst || 0;
    p.x = p.px = x;
    p.y = p.py = y;
    p.z = p.pz = z;
    p.vx = (dx / l) * speed;
    p.vy = (dy / l) * speed;
    p.vz = (dz / l) * speed;
    const pa = p.act;
    pa.name = a.name;
    pa.row = row;
    pa.weapon = a.weapon || weaponOf(f);
    pa.hit = false;
    pa.opened = true;
    pa.broken = false;
    pa.warded = false;
    pa.t = pa.S = row.S;
    pa.A = row.A;
    pa.level = a.bowLevel || 1;
    stats.launched++;
  }

  function victimOn(p) {
    const f = p.owner;
    const F = world.fighters;
    const r0 = BOW.radius;
    let best = null;
    let bestU = 2;
    const sx = p.x - p.px;
    const sy = p.y - p.py;
    const sz = p.z - p.pz;
    const ll = sx * sx + sz * sz;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      if (p.hitIds.includes(v.id)) continue;
      const ox = v.actor.x - p.px;
      const oz = v.actor.z - p.pz;
      let u = ll > 1e-9 ? (ox * sx + oz * sz) / ll : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const qx = p.px + sx * u - v.actor.x;
      const qz = p.pz + sz * u - v.actor.z;
      const rr = r0 + (v.radius ?? 0.35);
      if (qx * qx + qz * qz > rr * rr) continue;
      const y = p.py + sy * u;
      if (y < v.actor.y - r0 || y > v.actor.y + v.height + r0) continue;
      if (u < bestU) {
        bestU = u;
        best = v;
      }
    }
    if (best) {
      p.x = p.px + sx * bestU;
      p.y = p.py + sy * bestU;
      p.z = p.pz + sz * bestU;
    }
    return best;
  }

  function struck(p) {
    const phys = world.getPhys();
    if (!phys) return false;
    if (phys.groundHeight) {
      const g = phys.groundHeight(p.x, p.y + 0.4, p.z, 0.5);
      if (Number.isFinite(g) && p.y <= g + 0.03) {
        p.y = g + 0.03;
        return true;
      }
    }
    if (!phys.lineOfSight) return false;
    P0.x = p.px;
    P0.y = p.py;
    P0.z = p.pz;
    P1.x = p.x;
    P1.y = p.y;
    P1.z = p.z;
    if (phys.lineOfSight(P0, P1)) return false;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 4; k++) {
      const m = (lo + hi) / 2;
      PM.x = P0.x + (P1.x - P0.x) * m;
      PM.y = P0.y + (P1.y - P0.y) * m;
      PM.z = P0.z + (P1.z - P0.z) * m;
      if (phys.lineOfSight(P0, PM)) lo = m;
      else hi = m;
    }
    p.x = P0.x + (P1.x - P0.x) * lo;
    p.y = P0.y + (P1.y - P0.y) * lo;
    p.z = P0.z + (P1.z - P0.z) * lo;
    return true;
  }

  /** IJ-08: 3 of every 5 spent plain arrows can be picked up (deterministic, no rng). */
  function retrievableNext(p) {
    if (p.fire || !p.owner.mods || !p.owner.mods.retrieve) return false;
    landN++;
    return (landN * 3) % 5 < 3;
  }

  function land(p, frame, why) {
    p.live = false;
    p.landed = true;
    p.retrievable = retrievableNext(p);
    p.landedUntil = frame + BOW.lies;
    p.lx = p.x;
    p.ly = p.y;
    p.lz = p.z;
    const l = Math.hypot(p.vx, p.vy, p.vz) || 1;
    p.dx = p.vx / l;
    p.dy = p.vy / l;
    p.dz = p.vz / l;
    stats.missed++;
    emit('combat:bowShot', { phase: 'land', frame, id: p.owner.id, player: p.owner.player, pid: p.pid, fire: p.fire, x: p.x, y: p.y, z: p.z, why });
  }

  function onHit(p, v, hs, frame) {
    const f = p.owner;
    const row = p.act.row;
    const landed = hs > 0 || p.act.hit;
    const ok = v.act.kind !== 'parried' && v.act.kind !== 'critted' && v.act.kind !== 'broken' && v.act.kind !== 'dead' && v.alive;
    const fam = v.def?.family || v.def?.id || '';
    const blocked = v.act.kind === 'blockstun' || v.act.kind === 'guardBreak' || v.blockedFrame === frame;
    // IJ-07: the head shot's flinch on a man / an orc (poise-independent)
    if (p.head && landed && ok && !blocked && !v.boss && HEAD_FAMILIES.some((h) => fam.includes(h))) {
      stats.heads++;
      startEnemyReaction(v, 'flinch', frame, BOW.headshotFrames, 'headshot');
    }
    // artPinShot: the target held in place (a man, an orc, a wolf; never a boss, a troll, a Rider)
    if (p.art === 'artPinShot' && landed && v.alive && !blocked && !v.boss && !(v.def && v.def.static) && PIN_FAMILIES.some((h) => fam.includes(h))) {
      const frames = artPinShot.pin[(p.act.level || 1) - 1];
      v.pinnedUntil = Math.max(v.pinnedUntil || 0, frame + frames);
      stats.pinned++;
      emit('combat:pin', { frame, target: v, id: v.id, by: f.id, frames });
    }
    // the tow arrow burns (not the Riders: their fire is the life's cut × 3 — src/actors/ai/rider.js)
    if (p.fire && landed && v.alive && !blocked && fam !== 'rider' && !v.boss) {
      const lv = f.recipeLevels?.herbTowArrow ?? (f.mods && f.mods.towArrow ? f.mods.towArrow : 1);
      const total = lv >= 2 ? FIRE_ARROW.burnII : FIRE_ARROW.burn;
      const ticks = Math.max(1, Math.round(BOW.burnFrames / 30));
      burns.push({ v, owner: f, from: frame, until: frame + BOW.burnFrames + 1, perTick: total / ticks });
    }
    // IJ-15: the triple's hit marks the target (+10 % every hit for 10 s — resolve.js)
    if (p.triple && landed && v.alive) {
      v.markedUntil = frame + BOW.markFrames;
      v.markMul = BOW.markMul;
    }
    // IJ-08: the arrow stays in the body (back from the corpse; 60 %)
    if (!p.fire && landed && retrievableNext(p)) {
      v.arrowsIn = (v.arrowsIn | 0) + 1;
      v.arrowsOwner = f;
    }
    void row;
  }

  /**
   * W-75: an arrow at a bird turns toward the bird's spot at the rest of its flight (predicted; the drop under gravity
   * added), BOW.steerDeg per frame at most (the speed kept).
   */
  function steer(p) {
    const b = p.sky.bird;
    if (!b.live) {
      p.sky = null;
      return;
    }
    const sp = Math.hypot(p.vx, p.vy, p.vz) || 1;
    const tR = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) / sp;
    p.sky.prov.predict(b, Math.round(tR * 60), SQ);
    const wx = SQ.x - p.x;
    const wy = SQ.y + 0.5 * BOW.gravity * tR * tR - p.y;
    const wz = SQ.z - p.z;
    const wl = Math.hypot(wx, wy, wz);
    if (wl < 1e-3) return;
    const ux = p.vx / sp;
    const uy = p.vy / sp;
    const uz = p.vz / sp;
    const dot = (ux * wx + uy * wy + uz * wz) / wl;
    if (dot < 0) return; // (past it: no U-turn)
    const ang = Math.acos(Math.min(1, dot));
    if (ang < 1e-4) return;
    const k = Math.min(1, (BOW.steerDeg * D2R) / ang);
    const nx = ux + (wx / wl - ux) * k;
    const ny = uy + (wy / wl - uy) * k;
    const nz = uz + (wz / wl - uz) * k;
    const nl = Math.hypot(nx, ny, nz) || 1;
    p.vx = (nx / nl) * sp;
    p.vy = (ny / nl) * sp;
    p.vz = (nz / nl) * sp;
  }

  function fly(p, frame) {
    const dt = 1 / 60;
    if (p.sky) steer(p);
    p.vy -= BOW.gravity * dt;
    p.px = p.x;
    p.py = p.y;
    p.pz = p.z;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.dist += Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz);
    const v = victimOn(p);
    if (v) {
      p.act.hit = false;
      const hs = world.resolver.projectileHit(p.owner, p.act, v, p.x, p.y, p.z, frame);
      if (hs > 0 || p.act.hit) stats.hits++;
      p.hitIds.push(v.id);
      onHit(p, v, hs, frame);
      emit('combat:bowShot', { phase: 'impact', frame, id: p.owner.id, player: p.owner.player, pid: p.pid, fire: p.fire, art: p.art, victim: v.id, head: p.head, x: p.x, y: p.y, z: p.z });
      p.through--; // (artPinShot III: on through a second body)
      if (p.through <= 0) {
        p.live = false;
        p.landed = false;
      }
      return;
    }
    if (frame - p.born > BOW.flight * 2 || p.y < -50) return land(p, frame, 'range');
    if (struck(p)) return land(p, frame, 'wall');
  }

  return api;
}
