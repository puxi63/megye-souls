// The southern spy's AI (W-41d; TERV-2b 4.3 Ú-9 "déli kém"). Data: src/data/enemies/spy.js. Built like the drovers:
// it IS the brigand family's AI (src/actors/ai/brigand.js createAI — the reactions, the crit clips, the kit, the bow's
// arrows, the archer's keep-distance fight, the band and its token group) with the spy's own MODE MACHINE on top:
//   watch    unaware (brain idle / patrol / lured / returning): the ambush works on it. The brain's own detection does
//            NOT alarm it at once — it only makes it stop and stare; it KNOWS the hero after `notice.frames` of unbroken
//            sight within `notice.range` m / ±halfDeg (TERV: 14 m, 2 s; KO-05 sightMul, a crouched hero's crouchSightMul;
//            a hero hidden in cover is not seen at all — brain.js). A hit, or an alarm of others (a hound's bark, a
//            band's shout: env.alertAround → brain.alert(·, true)) → it knows at once.
//   flee     it raises its own band (the escort hounds of P-H6), then RUNS (6.5 m/s) for the nearest other drover band
//            within `flee.bandR` m (else straight away from the hero); the hero far enough (`minDist`) after `minRun`
//            frames, or the band reached → it stops and signals. Cornered (the hero within the dagger's reach) it stabs.
//   signal   the lantern: a reach-0 action of S + A + R frames (the arm lifted high — the placeholder swing); through the
//            startup a dim "arming" glow (the telegraph); a FLINCH (any hit that staggers it — the thrown knife) before S →
//            NO signal: the lantern is out, `relight` frames before it may try again. At S the FLARE
//            (src/actors/spy/beacon.js, seen from 60 m in fog) burns `lit` frames over its hand, and:
//              - the nearest other band within `summonR` m comes running to the signal (every unaware member goes to
//                "investigate" the spot, at a run; it arrives inside `come` frames);
//              - the Black Rider (an enemy `rider` of the scene, walking his beat) draws `riderPull` m nearer: his beat's
//                points move towards the signal (inside his allowed ground) and he sniffs.
//            Then it runs on to its band and fights there.
//   fight    the brigand archer's fight (keep 8–14 m, the short bow, the dagger when cornered); its home is moved to
//            where it fights (no leash back across the zone).
//   confused the decoy stone of level ≥ III landing within its noise radius (TERV-2b 3.4): 2 s it stands and looks round
//            (a signal in its startup is lost too).
//   pinned   'combat:pin' { target, frames } (artPinShot III, W-17e — not in the game yet: the hook only): held in place.
//   lost     `lose` frames without seeing the hero in the flight → it goes home and forgets him.
// The cloak: the figure is the brigand archer's; its mantle's paint is recoloured DARK GREEN at spawn on this spy's own
// copy of the geometry (`_sty` + `color`; the shared GLB stays as it is) — no new figure (the coordinator, W-41d).
// Events: 'spy:mode' { id, mode, frame, why }, 'spy:signal' { id, phase: 'arm' | 'lit' | 'interrupted', frame, x, y, z,
// why }, 'spy:summon' { id, band, n, frame }, 'spy:rider' { id, rider, pull, frame }.
// QA / debug: brain.spy (the state, the stats), brain.spyForce(mode), + brigand.js's (brain.br, brain.band, …).
import { isFree, startAttack, yawOf } from '../../combat/actions.js';
import { artLevelOf } from '../../combat/focus.js';
import { bandsOf } from '../brigand/band.js';
import { getBeacons } from '../spy/beacon.js';
import { clipsOf as brigandClipsOf, createAI as createBandAI, FAMILY as BRIGAND } from './brigand.js';

const D2R = Math.PI / 180;

/** The clips it loads: the archer's (the bow, the guard / carry overlays) + the knife man's jab (the dagger row). */
export function clipsOf(def) {
  return [...brigandClipsOf({ id: 'brigand-archer' }), 'br_knife_jab'];
}
/** The brigand clips aliased onto the spy's rows (`<twin row>` → `spy.<row>`). */
const ALIAS = Object.freeze({ 'brigand-archer.quick': 'shoot', 'brigand-knife.jab': 'bash' });
export const FAMILY = Object.freeze({ clipsOf, sound: BRIGAND.sound, held: Object.freeze({}), sfx: null, row: null });

/** AI-only numbers (frames at 60 Hz, metres). */
export const SPY_AI = Object.freeze({
  decay: 2, //          the notice meter's fall per frame unseen
  handUp: 0.35, //      the flare above the hand socket (m)
  cornered: 0.4, //     the dagger: within its reach + this
  stabGap: 90, //       frames between two stabs in the flight
  confusedLook: 0.9, // rad: the look-round's half swing
  pullEvery: 0, //      (the Rider is pulled once per signal)
});

/** Adds the brigand twins' clips under the spy's row keys (no new files; once per library). */
function aliasClips(lib) {
  if (!lib?.json) return 0;
  let n = 0;
  for (const [name, j] of [...lib.json]) {
    const to = j.row && ALIAS[j.row];
    if (!to) continue;
    const alias = `${name}@spy`;
    if (lib.has(alias)) continue;
    lib.add({ ...j, name: alias, row: `spy.${to}`, mirror: undefined });
    n++;
  }
  return n;
}

/**
 * The dark-green mantle: this spy's own copy of each LOD geometry, the vertices painted like the mantle (sRGB within
 * `tol` of `from`, above `minY` m in bind space) scaled channel-wise to `to` (the paint's own light / dark kept).
 */
export function recolourCloak(root, C) {
  let n = 0;
  if (!root) return 0;
  const kS = [0, 1, 2].map((i) => C.to[i] / C.from[i]);
  const kL = kS.map((k) => Math.pow(k, 2.2));
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.userData.spyCloak) return;
    const sty = o.geometry.getAttribute('_sty');
    const pos = o.geometry.getAttribute('position');
    if (!sty || !pos) return;
    const g = o.geometry.clone();
    const S = g.getAttribute('_sty');
    const col = g.getAttribute('color');
    const sa = S.array;
    const scaleS = S.normalized ? 255 : 1;
    const colMax = col && col.normalized ? (col.array.BYTES_PER_ELEMENT === 2 ? 65535 : 255) : 1;
    for (let v = 0; v < S.count; v++) {
      if (pos.getY(v) < C.minY) continue;
      const r = (sa[v * 4] / scaleS) * 255;
      const gg = (sa[v * 4 + 1] / scaleS) * 255;
      const b = (sa[v * 4 + 2] / scaleS) * 255;
      if (Math.abs(r - C.from[0]) > C.tol || Math.abs(gg - C.from[1]) > C.tol || Math.abs(b - C.from[2]) > C.tol) continue;
      for (let c = 0; c < 3; c++) {
        sa[v * 4 + c] = Math.min(scaleS, Math.round(sa[v * 4 + c] * kS[c]));
        if (col) {
          const i = v * col.itemSize + c;
          const x = col.array[i] * kL[c];
          col.array[i] = col.normalized ? Math.min(colMax, Math.round(x)) : Math.min(1, x);
        }
      }
      n++;
    }
    S.needsUpdate = true;
    if (col) col.needsUpdate = true;
    o.geometry = g;
    o.userData.spyCloak = true;
  });
  return n;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const SP = def.spy;
  const f = enemy.fighter;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const lib = enemy.anim?.lib || null;
  const brain = createBandAI(enemy, env, FAMILY);
  const band = brain.band;
  const beacons = ctx.scene ? getBeacons(ctx) : null;

  const S = {
    mode: 'watch',
    seen: 0, //          the notice meter (frames of unbroken sight)
    stare: -1, //        frames left of the "what was that" stare (the brain's own detection)
    why: null,
    runFrom: -1,
    lastSeenRun: -1,
    dest: null, //       { band, x, z } or null
    signalled: false,
    relightAt: -1,
    confusedUntil: -1,
    confusedYaw: 0,
    pinnedUntil: -1,
    stabAt: -1e9,
    act: null, //        the signal action's start frame while it runs
    lantern: null, //    the beacon handle
    hitFlag: false,
    aliases: 0,
    cloakVerts: 0,
    // stats (QA)
    notices: 0,
    signals: 0,
    interrupted: 0,
    arms: 0,
    summons: 0,
    summoned: 0,
    riderPulls: 0,
    stabs: 0,
    confusions: 0,
    pins: 0,
    lost: 0,
    fights: 0,
  };
  brain.spy = S;

  // the clips (the archer's + the jab) and their aliases onto the spy's rows
  if (lib?.load) {
    lib.load(clipsOf(def)).then(() => {
      S.aliases = aliasClips(lib);
    }).catch((err) => console.warn('spy: clips not loaded', err));
  }
  // the dark-green mantle
  try {
    S.cloakVerts = recolourCloak(enemy.character?.root || enemy.root || null, SP.cloak);
  } catch (err) {
    console.warn('spy: the cloak recolour failed', err);
  }

  // the signal: a reach-0 action row (the placeholder swing lifts the arm: arc 'vertical')
  const SIGNAL = Object.freeze({
    S: SP.signal.S, A: SP.signal.A, R: SP.signal.R, dmg: 0, poise: 0, staminaDmg: 0, reach: 0, blade: 0, track: 0, parry: false,
    noHit: true, cls: 'fast', tele: 'average', type: 'blunt', step: 0, weight: 0, arc: Object.freeze({ kind: 'vertical' }), signalRow: true,
  });

  const emit = (t, e) => bus?.emit(t, e);
  function setMode(mode, frame, why = null) {
    if (S.mode === mode) return;
    S.mode = mode;
    emit('spy:mode', { id: enemy.id, mode, frame, why });
  }

  // ---------------------------------------------------------------------------------------------- the alarm hooks
  const onHit0 = brain.onHit;
  brain.onHit = (e) => {
    S.hitFlag = true;
    try {
      onHit0(e);
    } finally {
      S.hitFlag = false;
    }
    if (e.victim === f && f.alive && S.mode === 'watch') becomeAware(env.frame ?? 0, 'hit');
  };
  // (replaces the brigand wrapper: the spy does not shout on its own notice — it stares, then runs)
  brain.alert = (frame, fromGroup = false) => {
    if (!f.alive || S.mode !== 'watch') return;
    if (S.hitFlag) return; // (onHit above makes it aware)
    if (fromGroup) becomeAware(frame, 'alarm');
    else S.stare = 90;
  };
  function becomeAware(frame, why) {
    S.notices++;
    S.why = why;
    f.unaware = false;
    brain.lure = null;
    brain.state = 'spy';
    brain.passive = true;
    S.runFrom = frame;
    S.lastSeenRun = frame;
    // its own band (the escort hounds) is raised — without a shout of its own
    band.raise(enemy, frame);
    if (S.signalled) startFight(frame);
    else {
      S.dest = pickBand();
      setMode('flee', frame, why);
    }
  }
  brain.spyForce = (mode, why = 'qa') => {
    const frame = env.frame ?? 0;
    if (mode === 'aware') becomeAware(frame, why);
    else if (mode === 'signal') startSignal(frame);
    else if (mode === 'confused') confuse(frame);
    else setMode(mode, frame, why);
  };

  // ---------------------------------------------------------------------------------------------- the bands
  /** The nearest other drover band (live, awake members) within flee.bandR: { band, x, z } (its members' centroid). */
  function pickBand() {
    let best = null;
    let bd = Infinity;
    for (const b of bandsOf(ctx).values()) {
      if (b === band) continue;
      let n = 0;
      let x = 0;
      let z = 0;
      for (const m of b.members) {
        if (m.removed || !m.fighter.alive || m.def?.spy) continue;
        x += m.actor.x;
        z += m.actor.z;
        n++;
      }
      if (!n) continue;
      x /= n;
      z /= n;
      const d = Math.hypot(x - f.actor.x, z - f.actor.z);
      if (d <= SP.flee.bandR && d < bd) {
        bd = d;
        best = { band: b, x, z };
      }
    }
    return best;
  }

  /** The nearest other band within summonR comes running to (x, z): its unaware members "investigate" the spot. */
  function summon(x, z, frame) {
    let best = null;
    let bd = Infinity;
    for (const b of bandsOf(ctx).values()) {
      if (b === band) continue;
      for (const m of b.members) {
        if (m.removed || !m.fighter.alive || m.def?.spy) continue;
        const d = Math.hypot(m.actor.x - x, m.actor.z - z);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
    }
    if (!best || bd > SP.signal.summonR) return 0;
    let n = 0;
    for (const m of best.members) {
      const B = m.brain;
      if (m.removed || !m.fighter.alive || !B || m.def?.spy) continue;
      if (B.sleep && B.sleep.state !== 'awake') continue; // (asleep by the fire: the flare does not wake them)
      if (!(B.state === 'idle' || B.state === 'investigate' || B.state === 'return')) continue;
      B.state = 'investigate';
      B.lure = { x, z, from: frame, until: frame + SP.signal.come + 360, arrived: -1, yaw: null, item: 'spySignal' };
      B.regenFrom = -1;
      hurry(m);
      n++;
    }
    // the band's hounds (their own pack, the same band id) come too
    for (const e of env.enemies()) {
      if (e.def?.id !== 'hound' || e.opts?.band !== best.id || !e.fighter.alive || !e.brain) continue;
      const B = e.brain;
      if (!(B.state === 'idle' || B.state === 'investigate' || B.state === 'return')) continue;
      B.state = 'investigate';
      B.lure = { x, z, from: frame, until: frame + SP.signal.come + 360, arrived: -1, yaw: null, item: 'spySignal' };
      hurry(e);
      n++;
    }
    S.summons++;
    S.summoned += n;
    emit('spy:summon', { id: enemy.id, band: best.id, n, frame });
    return n;
  }
  /** A summoned member runs to the signal (its walk wish raised to a run while it goes there; once per member). */
  function hurry(m) {
    if (m.spyHurry) return;
    m.spyHurry = true;
    const step0 = m.brain.step;
    m.brain.step = (frame) => {
      step0(frame);
      const B = m.brain;
      if (B.state !== 'investigate' || !B.lure || B.lure.item !== 'spySignal' || B.lure.arrived >= 0) return;
      const w = m.want;
      const v = Math.hypot(w.vx, w.vz);
      const run = Math.max(3.6, (m.def.move?.charge ?? 4) * 0.85);
      if (v > 1e-3 && v < run) {
        w.vx *= run / v;
        w.vz *= run / v;
      }
    };
  }

  /** The Rider (if he walks this zone) draws `riderPull` m nearer: his beat moves towards the signal; he sniffs. */
  function pullRider(x, z, frame) {
    let n = 0;
    for (const e of env.enemies()) {
      if (!(e.def?.id === 'rider' || e.def?.rider === true) || !e.fighter.alive || !e.brain?.world) continue;
      const W = e.brain.world;
      if (!Array.isArray(W.route) || !W.route.length) continue;
      const route = W.route.map((p) => {
        const dx = x - p[0];
        const dz = z - p[1];
        const d = Math.hypot(dx, dz);
        if (d < 1e-3) return p;
        const k = Math.min(SP.signal.riderPull, Math.max(0, d - 2)) / d;
        const q = [p[0] + dx * k, p[1] + dz * k];
        return !W.allowed || W.allowed(q[0], q[1]) ? q : p;
      });
      W.route = route;
      if (e.brain.rd?.mode === 'patrol') e.brain.sniffNow?.(frame);
      S.riderPulls++;
      n++;
      emit('spy:rider', { id: enemy.id, rider: e.id, pull: SP.signal.riderPull, frame });
    }
    return n;
  }

  // ---------------------------------------------------------------------------------------------- the signal
  const P = { x: 0, y: 0, z: 0 };
  /** The lantern held high in the right hand (the arm raised by the signal's swing): from the actor, not the bones —
   * the same in a stepped QA run as on screen. */
  function handPoint() {
    const yaw = f.actor.yaw;
    P.x = f.actor.x + Math.sin(yaw) * 0.2 - Math.cos(yaw) * 0.25;
    P.y = f.actor.y + (def.height ?? 1.76) + SPY_AI.handUp;
    P.z = f.actor.z + Math.cos(yaw) * 0.2 + Math.sin(yaw) * 0.25;
    return P;
  }
  function startSignal(frame) {
    if (!isFree(f) || frame < S.relightAt || S.signalled) return false;
    const h = brain.target || env.heroes()[0] || null;
    f.aiTarget = h;
    enemy.anim?.playUpper(null, { fade: 3 });
    startAttack(f, SIGNAL, { name: 'signal', frame, target: h });
    brain.attacking = false;
    S.act = f.act.start ?? frame;
    S.arms++;
    if (beacons) S.lantern = beacons.show(enemy.id, { arm: true });
    const p = handPoint();
    emit('spy:signal', { id: enemy.id, phase: 'arm', frame, x: p.x, y: p.y, z: p.z });
    setMode('signal', frame);
    return true;
  }
  function stepSignal(frame) {
    const a = f.act;
    const mine = a.kind === 'attack' && a.row === SIGNAL;
    if (!mine) {
      // the action ended before S (a flinch, a stagger, a critical, death): no signal
      if (S.act !== null) interrupt(frame, a.kind);
      return;
    }
    const p = handPoint();
    S.lantern?.set(p.x, p.y, p.z, frame);
    if (a.t < a.S) {
      if (frame < S.confusedUntil) interrupt(frame, 'stone');
      return;
    }
    if (!S.signalled) fire(frame, p);
  }
  function interrupt(frame, why) {
    S.act = null;
    S.interrupted++;
    S.relightAt = frame + SP.signal.relight;
    S.lantern?.hide();
    S.lantern = null;
    emit('spy:signal', { id: enemy.id, phase: 'interrupted', frame, x: f.actor.x, y: f.actor.y, z: f.actor.z, why });
    if (f.alive && S.mode === 'signal') setMode(frame < S.confusedUntil ? 'confused' : 'flee', frame, why);
  }
  function fire(frame, p) {
    S.signalled = true;
    S.signals++;
    S.act = null;
    if (beacons) {
      S.lantern?.hide();
      S.lantern = beacons.show(enemy.id, { frames: SP.signal.lit });
      S.lantern.set(p.x, p.y, p.z, frame);
    }
    S.litUntil = frame + SP.signal.lit;
    emit('spy:signal', { id: enemy.id, phase: 'lit', frame, x: p.x, y: p.y, z: p.z });
    summon(f.actor.x, f.actor.z, frame);
    pullRider(f.actor.x, f.actor.z, frame);
  }

  function startFight(frame) {
    S.fights++;
    enemy.spawn = { x: f.actor.x, z: f.actor.z, yaw: f.actor.yaw };
    brain.passive = false;
    brain.state = 'combat';
    brain.lastSeen = frame;
    setMode('fight', frame);
  }
  function confuse(frame) {
    S.confusions++;
    S.confusedUntil = frame + SP.stone.frames;
    S.confusedYaw = f.actor.yaw;
    if (S.mode === 'flee' || S.mode === 'watch') setMode('confused', frame, 'stone');
  }

  // ---------------------------------------------------------------------------------------------- outside events
  if (bus) {
    // the decoy stone III: confused for 2 s (TERV-2b 3.4)
    bus.on('combat:noise', (e) => {
      if (enemy.removed || !f.alive || S.mode === 'watch' || S.mode === 'fight') return;
      if (Math.hypot(e.x - f.actor.x, e.z - f.actor.z) > (e.r ?? 0)) return;
      const h = env.heroes().find((x) => x.id === e.by) || null;
      if (!h) return;
      const lv = Math.max(artLevelOf(h, 'thrStone'), h.throwLevels?.thrStone ?? 1);
      if (lv >= SP.stone.level) confuse(e.frame ?? env.frame ?? 0);
    });
    // artPinShot III (W-17e): the anchor shot pins the fleeing spy (the hook — nothing emits it yet)
    bus.on('combat:pin', (e) => {
      if (enemy.removed || !f.alive || e.target !== f) return;
      S.pins++;
      S.pinnedUntil = (e.frame ?? env.frame ?? 0) + (e.frames ?? SP.pin.frames);
    });
  }

  // ---------------------------------------------------------------------------------------------- the step
  const step0 = brain.step;
  brain.step = (frame) => {
    beacons?.step(frame);
    // the lit lantern goes where the spy goes (its flare burns `lit` frames)
    if (S.lantern && S.mode !== 'signal' && f.alive && S.lantern.on) {
      const p = handPoint();
      S.lantern.set(p.x, p.y, p.z, frame);
    }
    if (!f.alive) {
      if (S.lantern) S.lantern.hide(); // (it drops the lantern: out)
      S.lantern = null;
      step0(frame);
      return;
    }
    // the fight (and the way home after it): the brigand archer's own
    if (S.mode === 'fight') {
      step0(frame);
      if (brain.state === 'idle') {
        // home again, the hero out of mind: watching again (the signal is spent — once per life)
        brain.passive = false;
        S.seen = 0;
        setMode('watch', frame, 'home');
      }
      return;
    }
    if (S.mode === 'watch') {
      step0(frame);
      watch(frame);
      return;
    }
    // the aware modes: the brain only senses (a state of its own: no approach, no tokens), the spy moves itself
    brain.state = 'spy';
    brain.passive = true;
    step0(frame);
    const h = brain.target;
    f.aiIdle = false;
    f.aiSeesHero = brain.seen ? h : null;
    if (brain.seen) S.lastSeenRun = frame;
    const w = enemy.want;
    w.vx = 0;
    w.vz = 0;
    if (frame < S.pinnedUntil) {
      if (h) brain.face(h);
      return;
    }
    if (S.mode === 'signal') return stepSignal(frame);
    if (S.mode === 'confused') {
      if (frame >= S.confusedUntil) {
        setMode('flee', frame, 'clear');
        return;
      }
      w.yaw = S.confusedYaw + Math.sin((frame - S.confusedUntil) / 22) * SPY_AI.confusedLook;
      w.turn = true;
      return;
    }
    if (S.mode === 'flee') return flee(frame, h);
  };

  /** Unaware: the brain's detection only stares; the notice meter fills with unbroken sight. */
  function watch(frame) {
    const h = brain.target;
    if (!h || brain.state === 'spy') {
      brain.state = 'idle';
      return;
    }
    const Mo = h.mods;
    const R = SP.notice.range * (Mo ? Mo.sightMul * (h.crouching ? Mo.crouchSightMul : 1) : 1);
    // (an idle brain looks every 4th step: "seen" = its last look, ≤ 4 steps old, saw him)
    const sees = frame - brain.lastSeen <= 4 && brain.dist <= R && Math.abs(brain.angle) <= SP.notice.halfDeg * D2R;
    S.seen = sees ? S.seen + 1 : Math.max(0, S.seen - SPY_AI.decay);
    S.sees = sees;
    if (S.stare > 0) S.stare--;
    if (sees || S.stare > 0) {
      // it stops and stares (no walking on, no lure) — the hero's moment to break the line of sight
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      brain.face(h);
    }
    if (S.seen >= SP.notice.frames) becomeAware(frame, 'sight');
  }

  /** The flight: to the nearest band (or away from the hero); far enough → the signal; cornered → the dagger. */
  function flee(frame, h) {
    if (!h || !h.alive) return startFight(frame);
    if (frame - S.lastSeenRun > SP.lose) {
      // lost him: home, forgetting
      S.lost++;
      brain.passive = false;
      brain.state = 'return';
      S.seen = 0;
      setMode('watch', frame, 'lost');
      return;
    }
    const d = brain.dist;
    // cornered: the dagger
    if (isFree(f) && d <= def.attacks.bash.reach + (h.radius ?? 0.35) + SPY_AI.cornered && frame - S.stabAt >= SPY_AI.stabGap && Math.abs(brain.angle) <= 60 * D2R) {
      S.stabAt = frame;
      S.stabs++;
      brain.passive = false;
      brain.attack('bash', frame);
      brain.passive = true;
      return;
    }
    if (!isFree(f)) return;
    const dest = S.dest && S.dest.band.members.some((m) => m.fighter.alive) ? S.dest : null;
    const atBand = dest && Math.hypot(dest.x - f.actor.x, dest.z - f.actor.z) <= SP.flee.arrive;
    if (S.signalled) {
      if (!dest || atBand) return startFight(frame);
    } else if (frame >= S.relightAt && (atBand || (frame - S.runFrom >= SP.flee.minRun && d >= SP.flee.minDist))) {
      startSignal(frame);
      return;
    }
    // the run: towards the band, bent away from the hero when he stands in the way
    let tx;
    let tz;
    const ax = f.actor.x - h.actor.x;
    const az = f.actor.z - h.actor.z;
    const al = Math.hypot(ax, az) || 1;
    if (dest && !atBand) {
      tx = dest.x - f.actor.x;
      tz = dest.z - f.actor.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      if (tx * -ax / al + tz * -az / al > 0.5 && d < 6) {
        tx += (ax / al) * 1.2;
        tz += (az / al) * 1.2;
      }
    } else {
      tx = ax / al;
      tz = az / al;
    }
    const l = Math.hypot(tx, tz) || 1;
    const w = enemy.want;
    w.vx = (tx / l) * SP.flee.speed;
    w.vz = (tz / l) * SP.flee.speed;
    w.yaw = yawOf(tx, tz);
    w.turn = true;
  }

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    S.lantern?.hide();
    dispose0();
  };
  return brain;
}
