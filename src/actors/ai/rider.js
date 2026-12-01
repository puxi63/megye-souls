// The Black Rider's AI (W-25; TERV 6.7, K-14, E-50; D-11). Data: src/data/enemies/rider.js. A HIDING, WANDERING threat
// on the East Road: he walks his beat on foot (his horse stands at the roadside: src/actors/rider/horse.js), stops now
// and then to sniff the wind, and hunts the hero down once he finds him. W-25b (the user, 2026-11-19: "le lehessen
// győzni, csak nagyon nehéz"): he CAN be defeated — a long life that only fire and the blades of Westernesse really
// wear down (any other blow 12 %), heavy blows of his own; at 0 his shape dissolves, an empty cloak stays (as at the
// Ford: "back to Mordor"), and he does not come again in the slice (the area's `riderDefeated`). It stands on the shared brain (perception's line of sight, the tokens, the face / attack
// helpers) with its own decision (cfg.decide):
//   patrol   the beat of `brain.world.route` (world [x, z] points, ping-pong) at walking pace, the sword low (carry
//            overlay); every `sniff.every` frames — or at once when the hero comes within `senses.sense` m — a SNIFF.
//   sniff    60 f standing, the head lifted into the wind (rider_sniff overlay, the sniffing sound): the HIDING WINDOW.
//            At its end the SCENT CONE decides: the hero within `scent` m × the wind strength (clamped) of the
//            direction the wind comes FROM, ±scentHalfDeg — crouched in the ditch only × scentDitch of that — or within
//            `scentNear` m in any direction → found.
//   sight    any time: within sightDay (8 m) / sightNight (16 m) in a 110° cone with a line of sight (crouched × 0.6);
//            crouched in the ditch the hero is not seen beyond `ditchSight` m. A sprint within 8 m / a blow within 10 m
//            is heard (not in the ditch).
//   found    the cry first (#3 shriek, if the hero is 3.5–15 m away: +40 fear within 15 m), then the hunt.
//   hunt     the brain's token, approach (charging from afar), #1 the cut / #2 the two-handed downstroke (unparryable,
//            the glow at S − 20) / #3 the cry again (≥ 9 s apart). He never steps out of `brain.world.allowed` (no
//            barrow, not Bombadil's land, not off his beat): he waits at its edge. Unseen and unsmelt for `lostFrames`
//            → search.
//   search   to where he lost the hero (inside his ground), a sniff there; then back to the beat.
//   retreat  W-25c: once, at 30 % of his life — the cry, then to his horse, they ride away ('rider:retreat', then
//            'rider:driven' { life }); the area brings him back the next day with that life. Killed before he is in
//            the saddle: the normal defeat.
//   defeat   life 0: the combat's death (xp, drops), the cry, the shape fades over `defeat.fade` f, the cloak at
//            `defeat.cloakAt` (src/actors/rider/cloak.js; the area lays its own), the horse runs off ('rider:defeated').
// The fear (src/actors/rider/fear.js): he is a source while he walks the world (15 m +4 / s, 6 m +10 / s).
// Life (W-25b; the W-25 resolve): see cutOf() — the fighter is `infiniteHp` until the killing cut (resolve.js never
// kills it on its own), its hp shows the life.
//
// brain.world (the area's hooks; the sandbox runs with the defaults): { route, allowed(x, z), wind() → { x, z, k }
// (the direction the wind blows TO, unit, and its strength ~1), night() → bool, fog() → bool (W-41c: sight 10 m),
// ditch(x, z, y) → bool, horse, coverHides (W-41c: crouched in the hero's cover counts as the ditch) }.
// W-41c (TERV-2 5.3 Ú-3): `opts.mounted` { road, beat, … } — the same Rider ON HORSEBACK, road-bound, with the charge,
// the passing cut, the rearing stomp and the dismount (src/actors/ai/rider-mounted.js); the decision, the body and the
// render are the mounted mode's while he is in the saddle, the foot AI below takes over after a dismount. brain.mounted.
// W-52b (TERV-2 10.1, the set-piece "Az ár"): `opts.resolveMode` { max, cut(e, cutOf) → { kind, cut } | null,
//   onBroken(frame), backTo(enemy) → { x, z } | null, speed } — the RESOLVE of the old TERV 6.7 instead of the W-25b life:
//   the area's own cut table, and at 0 he is BROKEN (no death, no withdrawal): he backs away to `backTo` and waits there
//   (mode 'broken', no attacks) — the area's flood takes him. brain.resolveCut(cut, kind, frame) applies a cut from
//   outside the blade (Elbereth's invocation hit). Without the option nothing changes.
// Out: 'rider:cue' { id, cue, frame, x, y, z, value } (sniff, found, shriek, signal, lost, search, flee, driven, gone),
// 'rider:driven' { id, frame } once; QA / debug: brain.rd (the state), brain.force(move), brain.passive, brain.world.
import { isFree, startAttack, startDeath, wrapAngle, yawOf } from '../../combat/actions.js';
import { oathEffects } from '../../progression/oaths.js';
import { getFear } from '../rider/fear.js';
import { createRiderNightLook } from '../rider/night-look.js';
import { applyLodTier } from './barrowdead.js';
import { createBrain } from './brain.js';
import { createMounted } from './rider-mounted.js';

const D2R = Math.PI / 180;

/** The clips the Rider loads. */
export const RIDER_CLIPS = ['bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'rider_slash', 'rider_smash', 'rider_shriek', 'rider_sniff', 'rider_carry', 'rider_guard'];
/** W-41c: the mounted mode's clips (the seated base, the passing cut). */
export const RIDER_MOUNTED_CLIPS = ['rider_mounted', 'rider_pass'];

/** AI-only numbers (frames at 60 Hz, metres). */
export const RD_AI = Object.freeze({
  routeSlack: 1.0, //       a beat point counts as reached within this
  senseCooldown: 600, //    the unease sniff (hero within `sense` m) at most this often
  alertFrames: 24,
  attackFaceDeg: 30,
  attackSlack: 0.25,
  chargeFrom: 7,
  hearSprint: 8,
  hearCombat: 10,
  edgeLook: 0.6, //         s ahead: a wish that would leave his ground is stopped
  mountWithin: 1.3,
  mountBody: 1.9, //       … or within this of the horse's centre (he reached it from the off side)
  huntSight: 16, //         in the hunt he sees as far as at night (the quarry is known)
  windDefault: Object.freeze({ x: Math.SQRT1_2, z: Math.SQRT1_2, k: 1 }), // TERV 3.8: from the north-west (src/world/grass.js)
});

/** The direction the wind blows towards and its strength (the area's hook, else the slice's north-west wind). */
function windOf(world) {
  const w = world.wind ? world.wind() : null;
  return w && Number.isFinite(w.x) ? w : RD_AI.windDefault;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const lib = anim?.lib || null;
  const rng = () => enemy.rng || env.rng;
  const has = (n) => !!(lib && lib.has(n));
  const SN = def.senses;
  const SNIFF = def.sniff;
  const SH = def.shriek;
  const RS = def.resolve;
  const RM = enemy.opts?.resolveMode || null; // W-52b
  const shriekRow = Object.freeze({ S: SH.S, A: 0, R: SH.R, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'shriek', trail: false });

  // the world hooks: the sandbox's defaults (a short beat round the spawn point)
  const sp = { x: enemy.spawn.x, z: enemy.spawn.z };
  const world = {
    route: enemy.opts?.route || [[sp.x, sp.z], [sp.x + 14, sp.z], [sp.x + 14, sp.z - 10], [sp.x, sp.z - 10]],
    allowed: enemy.opts?.allowed || (() => true),
    wind: enemy.opts?.wind || null,
    night: enemy.opts?.night || (() => false),
    ditch: enemy.opts?.ditch || (() => false),
    fog: enemy.opts?.fog || (() => false),
    horse: enemy.opts?.horse || null,
    coverHides: !!enemy.opts?.mounted,
  };

  const S = {
    mode: 'patrol',
    modeAt: 0,
    pi: 0,
    dir: 1,
    sniffAt: 0,
    sniffEnd: -1,
    sniffs: 0,
    senseReady: 0,
    found: 0,
    foundBy: null,
    lastSeen: -1e9,
    lastX: 0,
    lastZ: 0,
    searchUntil: -1,
    shriekReady: 0,
    shrieks: 0,
    shriekQueued: false,
    resolve: RM ? RM.max : Number.isFinite(enemy.opts?.life) && enemy.opts.life > 0 ? Math.min(RS.max, enemy.opts.life) : RS.max,
    broken: false, // W-52b
    retreated: !!enemy.opts?.retreated, // W-25c: he has withdrawn once already (the area's `riderRetreated`)
    cuts: [],
    fleeAt: -1,
    mountAt: -1,
    driven: false,
    fade: 0,
    edgeStops: 0,
    forced: null,
    lastT: -1,
    move: null,
    signals: 0,
    overlay: null,
    hidden: false, //       the hero crouched in the ditch (the last check)
    smelt: false,
    seenNow: false,
    cueCount: 0,
    lastCue: null,
    despawnPending: false,
    defeatedAt: -1,
    retreats: 0,
    cloak: false,
  };
  S.sniffAt = Math.round(SNIFF.every[0] + (rng()?.next?.() ?? 0.5) * (SNIFF.every[1] - SNIFF.every[0]));

  const brain = createBrain(enemy, env, { decide, kind: 'melee' });
  brain.rd = S;
  brain.world = world;
  brain.passive = false;
  f.infiniteHp = true; // D-11: resolve.js never kills him — the resolve below decides
  f.hp = f.hpMax = RM ? RM.max : RS.max;
  // W-25c: a returning Rider comes back with the life he withdrew with (the area's `riderLife`), and withdraws only once
  if (Number.isFinite(enemy.opts?.life) && enemy.opts.life > 0) f.hp = Math.min(RS.max, enemy.opts.life);
  enemy.lockable = true;

  // ---------------------------------------------------------------------------------------------------- cues, sound
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  const SOUND = { sniff: ['rider_sniff', 0], shriek: ['rider_shriek', 0], defeated: ['rider_shriek', 2], found: ['rider_hiss', 0], snort: ['horse_snort', 0], gallop: ['horse_gallop', 0], signal: ['rider_hiss', -6] };
  let snd = null;
  if (ctx && ctx.bus && typeof window !== 'undefined' && ctx.params?.get?.('fx') !== '0' && def.sounds?.bank) {
    if (ctx.riderSfx) snd = ctx.riderSfx;
    else {
      import('../../audio/sfx.js')
        .then((m) => {
          if (!ctx.riderSfx) ctx.riderSfx = m.createSfx(ctx, { url: def.sounds.bank, seed: 0x52d1e425 });
          snd = ctx.riderSfx;
        })
        .catch((err) => console.warn('rider: sound bank not loaded', err));
    }
  }
  function sound(name, x, y, z) {
    const s = SOUND[name];
    if (!s || !snd) return;
    try {
      snd.play(s[0], x, y, z, s[1]);
    } catch {
      // the bank may not be decoded yet: silent
    }
  }
  function cue(name, frame, value = 0, x = f.actor.x, y = f.actor.y + 1.8, z = f.actor.z) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = y;
    CUE.z = z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    bus?.emit('rider:cue', CUE);
    sound(name, x, y, z);
  }

  // ---------------------------------------------------------------------------------------------------- the horse
  let ownHorse = null;
  const hookHorse = (h) => h.on((e) => cue(e.kind, e.frame, 0, e.x, e.y, e.z));
  if (world.horse) hookHorse(world.horse);
  else if (enemy.opts?.ownHorse !== false && !enemy.opts?.mounted && ctx?.scene && ctx.assets) {
    // the sandbox: his horse a few metres to his right, facing his way
    const yaw0 = enemy.spawn.yaw ?? 0;
    import('../rider/horse.js')
      .then((m) => m.createHorse(ctx, { x: sp.x - Math.cos(yaw0) * 4.5, z: sp.z + Math.sin(yaw0) * 4.5, yaw: yaw0 + Math.PI / 2, id: enemy.id }))
      .then((h) => {
        if (enemy.removed) return h.dispose();
        ownHorse = world.horse = h;
        hookHorse(h);
      })
      .catch((err) => console.warn('rider: horse not loaded', err));
  }

  // ---------------------------------------------------------------------------------------------------- the fear source
  const fear = ctx ? getFear(ctx, def.fear) : null;
  const src = { x: f.actor.x, z: f.actor.z, on: true, id: enemy.id };
  fear?.add(src);
  // W-68: his night look (a cold rim, a faint ground halo — src/actors/rider/night-look.js)
  const nightLook = ctx ? createRiderNightLook(ctx, enemy) : null;

  if (lib && lib.load) lib.load(enemy.opts?.mounted ? [...RIDER_CLIPS, ...RIDER_MOUNTED_CLIPS] : RIDER_CLIPS).catch((err) => console.warn('rider: clips not loaded', err));
  applyLodTier(enemy, ctx);

  // ---------------------------------------------------------------------------------------------------- his life
  /**
   * What a hit takes off his life (W-25b; the W-25 resolve's table, made a real life): a torch hit 60 + its damage,
   * the flame sweep 90 + its damage, any other fire 30 + its damage, a Westernesse blade 40 + its damage, any other
   * blow only 12 % of its damage (the sheet's res stays 1.0: this table is the resistance).
   */
  function cutOf(e) {
    const a = e.attacker;
    const row = e.row || {};
    const w = (a && a.act && a.act.weapon) || (a && a.main) || null;
    const dmg = Math.max(0, e.damage || 0);
    if (e.rowName === 'flameSweep') return { kind: 'flameSweep', cut: RS.flameSweep + RS.fireShare * dmg };
    if (w && w.class === 'torch') return { kind: 'torch', cut: RS.torch + RS.fireShare * dmg };
    // (W-17e: the tow arrow — TERV-2b #33 "Lovason a tűz × 3": the row's riderFireMul)
    if (row.type === 'fire') return { kind: 'fire', cut: (RS.fire + RS.fireShare * dmg) * (row.riderFireMul > 0 ? row.riderFireMul : 1) };
    if (w && w.westernesse) return { kind: 'westernesse', cut: RS.westernesse + RS.westernesseShare * dmg };
    return { kind: 'other', cut: RS.otherShare * dmg };
  }
  /** A hit on him (bus 'combat:hit'; QA calls it with a made-up event too): his life's cut; at 0 he is defeated. */
  function onResolveHit(e) {
    if (enemy.removed || e.victim !== f || S.driven || S.defeatedAt >= 0 || S.broken) return;
    // W-41c: on horseback a blow that does not reach him (not a jump / charged blow, a throw, fire) hits the horse
    if (mounted && mounted.active && mounted.onHit(e, e.frame ?? env.frame ?? 0) === 'horse') {
      f.hp = Math.max(1, S.resolve);
      return;
    }
    const c = (RM?.cut && RM.cut(e, cutOf)) || cutOf(e);
    S.resolve = Math.max(0, S.resolve - c.cut);
    S.cuts.push({ f: e.frame, kind: c.kind, cut: +c.cut.toFixed(1), dmg: +(e.damage || 0).toFixed(1) });
    if (S.cuts.length > 40) S.cuts.shift();
    f.hp = Math.max(1, S.resolve);
    const frame = e.frame ?? env.frame ?? 0;
    if (S.resolve <= 0) {
      if (RM) broken(frame);
      else defeat(frame);
      return;
    }
    if (RM) {
      if (S.mode !== 'hunt') found(frame, 'struck');
      return;
    }
    // W-25c: at 30 % of his life, once, he withdraws (the cry, then to his horse and away; back the next day with what
    // is left of his life). A blow that kills him before he is in the saddle still defeats him.
    if (!S.retreated && S.resolve <= RS.max * def.retreat.at && S.mode !== 'flee') {
      S.retreated = true;
      retreat(frame);
      return;
    }
    if (S.mode !== 'hunt' && S.mode !== 'flee') found(frame, 'struck');
  }
  /**
   * W-25b: defeated (D-11's exception, the user's 2026-11-19 decision): a real death — the combat's death (the
   * progression credits the xp and rolls the drops), the cry, the shape thins and fades, an empty cloak and the sword
   * stay on the ground; the horse runs off riderless. 'rider:defeated' { id, frame, x, y, z, yaw }.
   */
  function defeat(frame) {
    S.defeatedAt = frame;
    setMode('defeated', frame);
    env.tokens.drop(enemy);
    brain.token = false;
    f.infiniteHp = false;
    f.hp = 0;
    startDeath(f, frame);
    cue('defeated', frame);
    if (mounted && mounted.active) mounted.onDefeat(frame);
    else world.horse?.leave?.(frame);
    bus?.emit('rider:defeated', { id: enemy.id, frame, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw });
  }
  brain.defeat = (frame = env.frame ?? 0) => defeat(frame);
  /** W-52b: his resolve broken (the set-piece's mode): no death — he backs away (stepBroken) and waits for the water. */
  function broken(frame) {
    if (S.broken) return;
    S.broken = true;
    S.resolve = 0;
    f.hp = 1;
    setMode('broken', frame);
    env.tokens.drop(enemy);
    brain.token = false;
    brain.state = 'return';
    cue('broken', frame);
    RM?.onBroken?.(frame);
  }
  /** W-52b: a resolve cut from outside the blade (Elbereth's invocation hit) — the same rules as a hit. */
  brain.resolveCut = (cut, kind = 'other', frame = env.frame ?? 0) => {
    if (enemy.removed || S.broken || S.driven || S.defeatedAt >= 0 || !(cut > 0)) return false;
    S.resolve = Math.max(0, S.resolve - cut);
    S.cuts.push({ f: frame, kind, cut: +cut.toFixed(1), dmg: 0 });
    if (S.cuts.length > 40) S.cuts.shift();
    f.hp = Math.max(1, S.resolve);
    if (S.resolve <= 0) {
      if (RM) broken(frame);
      else defeat(frame);
    } else if (S.mode !== 'hunt' && S.mode !== 'flee') found(frame, 'struck');
    return true;
  };
  brain.resolveHit = onResolveHit;
  const offHit = bus ? bus.on('combat:hit', onResolveHit) : null;

  // ---------------------------------------------------------------------------------------------------- perception
  const heroCrouched = (h) => !!(h.crouching || (h.crouch && h.crouch.on));
  const inDitch = (h) => !!world.ditch(h.actor.x, h.actor.z, h.actor.y) || (world.coverHides && !!(h.hidden || h.cover));
  /** Sight: the cone, the range by the time of day (the hunt: farther), the ditch. */
  function sees(h, hunting) {
    if (!brain.seen) return false;
    const d = brain.dist;
    const crouch = heroCrouched(h);
    S.hidden = crouch && inDitch(h);
    if (S.hidden && d > SN.ditchSight) return false;
    const range = (hunting ? RD_AI.huntSight : world.night() ? SN.sightNight : world.fog() ? SN.sightFog : SN.sightDay) * (crouch ? SN.sightCrouch : 1);
    if (d > range) return false;
    return hunting || Math.abs(brain.angle) <= SN.sightHalfDeg * D2R;
  }
  function hears(h) {
    if (inDitch(h) && heroCrouched(h)) return false;
    const d = brain.dist;
    const nk = h.noiseMul ?? 1; // (W-42: the Shire's rain mutes the steps × 0.8)
    if (h.act.kind === 'attack' && d <= RD_AI.hearCombat * nk) return true;
    return h.sprintFrames > 0 && d <= RD_AI.hearSprint * nk;
  }
  /** The scent cone: upwind, its reach by the wind; crouched in the ditch only a share of it. */
  function smells(h) {
    const w = windOf(world);
    const dx = h.actor.x - f.actor.x;
    const dz = h.actor.z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d <= SN.scentNear) return true;
    const k = Math.max(SN.scentWind[0], Math.min(SN.scentWind[1], w.k ?? 1));
    let reach = SN.scent * k;
    if (heroCrouched(h) && inDitch(h)) reach *= SN.scentDitch;
    // W-34h: the scent-masking salve (herbMaskSalve, src/combat/dishes.js): the cone × 0.6 while it lasts
    const sc = h.scent;
    if (sc && sc.until > (h.world?.frame ?? 0)) reach *= sc.rider;
    // W-55: Bilbo's travelling cloak smells of Baggins (× 1.5 — TERV-2 8.3 [értelmezés])
    if (h.mods) reach *= h.mods.riderScentMul;
    if (d > reach) return false;
    const wl = Math.hypot(w.x, w.z) || 1;
    // upwind = where the wind comes FROM = −(the wind's direction)
    const cos = (-(dx * w.x) - dz * w.z) / (d * wl);
    return cos >= Math.cos(SN.scentHalfDeg * D2R);
  }
  brain.smells = smells;

  // ---------------------------------------------------------------------------------------------------- modes
  function setMode(m, frame) {
    S.mode = m;
    S.modeAt = frame;
  }
  function found(frame, by) {
    if (S.mode === 'flee' || S.mode === 'gone') return;
    S.found++;
    S.foundBy = by;
    setMode('hunt', frame);
    brain.state = 'alert';
    brain.alertUntil = frame + RD_AI.alertFrames;
    f.unaware = false;
    const h = brain.target;
    if (h) {
      S.lastSeen = frame;
      S.lastX = h.actor.x;
      S.lastZ = h.actor.z;
    }
    S.shriekQueued = !!h && brain.dist >= SH.min && brain.dist <= SH.radius && frame >= S.shriekReady;
    cue('found', frame, by === 'scent' ? 1 : by === 'sight' ? 2 : 0);
  }
  function startSniff(frame) {
    setMode('sniff', frame);
    S.sniffEnd = frame + SNIFF.frames;
    S.sniffs++;
    cue('sniff', frame);
  }
  /** W-25c: the withdrawal — the cry (+ its fear burst), then the flight to the horse ('rider:retreat'). */
  function retreat(frame) {
    S.retreats++;
    bus?.emit('rider:retreat', { id: enemy.id, frame, life: S.resolve });
    if (isFree(f) && brain.target) startMove('shriek', frame);
    mounted?.retreat(frame); // (W-41c: on horseback he simply gallops off down the road)
    flee(frame);
  }
  brain.retreat = (frame = env.frame ?? 0) => retreat(frame);
  function flee(frame) {
    if (S.mode === 'flee' || S.mode === 'gone') return;
    setMode('flee', frame);
    S.fleeAt = frame;
    env.tokens.drop(enemy);
    brain.token = false;
    brain.state = 'return';
    cue('flee', frame);
  }

  // ---------------------------------------------------------------------------------------------------- the E-4 oath
  // W-58 / W-41c (TERV-2b 1.8 E-4 "Lovas nyomában"): while the hero is under the Rider-hunt oath (the Shire save's
  // active oaths: oathEffects(state).riderHunt) the Rider follows the scent of the cloak CONTINUOUSLY: he is always on
  // the hunt and never loses the hero (hiding does not shake him off) — on foot within his ground, mounted on his road.
  // Read at the start, on 'progression:oath' (swear / release) and every 2 s (a loaded save, a faint breaking it).
  let oathHunt = false;
  const readOath = () => {
    try {
      oathHunt = !!oathEffects(ctx?.progression?.state).riderHunt;
    } catch {
      oathHunt = false;
    }
    S.oathHunt = oathHunt;
    return oathHunt;
  };
  readOath();
  const offOath = bus ? bus.on('progression:oath', () => readOath()) : null;
  brain.readOath = readOath;
  /** The oath's pull, each step: the hunt kept up (the found cue once), the quarry's place known. */
  function oathTrack(frame) {
    const h = brain.target;
    if (!oathHunt || !h || !h.alive || S.defeatedAt >= 0) return false;
    if (S.mode === 'flee' || S.mode === 'gone') return false;
    if (S.mode !== 'hunt') found(frame, 'oath');
    S.lastSeen = frame;
    S.lastX = h.actor.x;
    S.lastZ = h.actor.z;
    return true;
  }

  // ---------------------------------------------------------------------------------------------------- W-41c mounted
  const mounted = enemy.opts?.mounted
    ? createMounted({ enemy, env, ctx, bus, def, f, S, brain, world, anim, has, rng, cue, found, startSniff, smells, sees, hears, setMode, startMove, src, oathHunt: () => oathHunt })
    : null;
  brain.mounted = mounted;

  // the cry is an action without a row of the sheet: its clip is played here (W-25b: the clip names no row)
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    // W-41c: in the saddle every move is an upper-body clip over the seated base (the legs stay on the horse)
    if (mounted && mounted.visual && anim) {
      if (act.kind === 'attack') {
        const C = def.clips;
        const n = act.name === 'pass' ? 'rider_pass' : act.name === 'charge' ? C.guard : act.name === 'shriek' ? C.shriek : C.carry;
        anim.playUpper(has(n) ? n : null, { fade: 3 });
        return;
      }
      if (act.kind === 'dead') {
        const play0 = anim.play;
        anim.play = () => null; // (enemy.js would stand him up with the full-body cry)
        try {
          onAction0(fi, act);
        } finally {
          anim.play = play0;
        }
        if (has(def.clips.shriek)) anim.playUpper(def.clips.shriek, { fade: 4 });
        return;
      }
    }
    if (act.kind === 'attack' && act.name === 'shriek' && has(def.clips.shriek)) {
      anim.playUpper(null, { fade: 3 });
      anim.play(def.clips.shriek, { blend: 4 });
      enemy.base = def.clips.shriek;
      return;
    }
    // defeated before his clips arrived (right after a spawn): the death without its clip (no throw in the animator)
    if (act.kind === 'dead' && anim && !has(def.clips.death)) {
      const play0 = anim.play;
      anim.play = (n, o) => (has(n) ? play0.call(anim, n, o) : null);
      try {
        onAction0(fi, act);
      } finally {
        anim.play = play0;
      }
      return;
    }
    onAction0(fi, act);
  };

  // ---------------------------------------------------------------------------------------------------- moves
  function begin(name, row, frame) {
    if (!isFree(f) || !brain.target) return false;
    f.aiTarget = brain.target;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: brain.target });
    brain.attacking = row !== shriekRow;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = name;
    S.lastT = -1;
    return true;
  }
  function startMove(name, frame) {
    if (name === 'shriek') {
      if (!begin('shriek', shriekRow, frame)) return false;
      S.shrieks++;
      S.shriekReady = frame + SH.cooldown;
      cue('shriek', frame);
      return true;
    }
    const row = def.attacks[name];
    return !!row && begin(name, row, frame);
  }
  /** QA: a sniff now (the hiding window starts). */
  brain.sniffNow = (frame = env.frame ?? 0) => startSniff(frame);
  brain.force = (name) => {
    S.forced = name;
    if (S.mode !== 'hunt') setMode('hunt', env.frame ?? 0);
    brain.state = 'combat';
    return true;
  };

  function pickAttack() {
    const h = brain.target;
    if (!h) return null;
    const d = brain.dist;
    const r = (h.radius ?? 0.35) + RD_AI.attackSlack;
    const atk = def.attacks;
    let total = 0;
    const can = [];
    for (const k in atk) {
      if (d <= atk[k].reach + r && !brain.wideBlocked(atk[k])) {
        can.push(k);
        total += atk[k].weight;
      }
    }
    const shriekOk = d >= SH.min && d <= SH.radius && (env.frame ?? 0) >= S.shriekReady;
    if (shriekOk) total += SH.weight;
    if (total <= 0) return null;
    let x = rng().next() * total;
    for (const k of can) {
      x -= atk[k].weight;
      if (x <= 0) return k;
    }
    return shriekOk ? 'shriek' : null;
  }

  /** The wish towards a point at a speed, stopped at the edge of his ground (the barrows, Bombadil's land). */
  function go(x, z, v) {
    const dx = x - f.actor.x;
    const dz = z - f.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return 0;
    const k = Math.min(1, d / 0.6);
    const vx = (dx / d) * v * k;
    const vz = (dz / d) * v * k;
    const ax = f.actor.x + vx * RD_AI.edgeLook;
    const az = f.actor.z + vz * RD_AI.edgeLook;
    if (S.mode !== 'flee' && !world.allowed(ax, az) && world.allowed(f.actor.x, f.actor.z)) {
      S.edgeStops++;
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      return d;
    }
    enemy.want.vx = vx;
    enemy.want.vz = vz;
    enemy.want.yaw = yawOf(dx, dz);
    enemy.want.turn = true;
    return d;
  }

  function stepPatrol(frame, h) {
    const R = world.route;
    if (!R || !R.length) return;
    if (S.pi >= R.length || S.pi < 0) S.pi = Math.max(0, Math.min(R.length - 1, S.pi)); // the beat was changed
    const p = R[S.pi];
    const d = go(p[0], p[1], def.move.walk);
    if (d <= RD_AI.routeSlack) {
      if (R.length > 1) {
        if (S.pi + S.dir < 0 || S.pi + S.dir >= R.length) S.dir = -S.dir;
        S.pi += S.dir;
      }
    }
    if (h && brain.dist <= SN.sense && frame >= S.senseReady) {
      S.senseReady = frame + RD_AI.senseCooldown;
      startSniff(frame);
      return;
    }
    if (frame >= S.sniffAt) startSniff(frame);
  }
  function stepSniff(frame, h) {
    // stand, the face into the wind
    const w = windOf(world);
    enemy.want.yaw = Math.atan2(-w.x, -w.z);
    enemy.want.turn = true;
    if (frame < S.sniffEnd) return;
    S.sniffAt = frame + Math.round(SNIFF.every[0] + rng().next() * (SNIFF.every[1] - SNIFF.every[0]));
    S.smelt = !!h && h.alive && smells(h);
    if (S.smelt) found(frame, 'scent');
    else setMode(S.searchUntil > frame ? 'search' : 'patrol', frame);
  }
  /** W-52b: broken — back away to the area's point (the water's edge), then stand facing the hero. */
  function stepBroken(h) {
    brain.state = 'return';
    const p = RM?.backTo ? RM.backTo(enemy) : null;
    const d = p ? go(p.x, p.z, RM.speed ?? def.move.combat) : 0;
    if (!p || d < 0.5) {
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      if (h) {
        enemy.want.yaw = yawOf(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
        enemy.want.turn = true;
      }
    }
  }

  function stepSearch(frame, h) {
    const d = go(S.lastX, S.lastZ, def.move.walk * 1.2);
    if (d <= 1.5 || frame >= S.searchUntil) {
      if (frame >= S.searchUntil) {
        S.searchUntil = -1;
        // back to the nearest point of his beat
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < world.route.length; i++) {
          const q = world.route[i];
          const dd = Math.hypot(q[0] - f.actor.x, q[1] - f.actor.z);
          if (dd < bd) {
            bd = dd;
            best = i;
          }
        }
        S.pi = best;
        setMode('patrol', frame);
      } else startSniff(frame);
    }
    void h;
  }
  function stepHunt(frame, h) {
    if (!h || !h.alive) {
      setMode('patrol', frame);
      brain.state = 'idle';
      env.tokens.drop(enemy);
      brain.token = false;
      return;
    }
    const seen = sees(h, true) || smells(h) || oathHunt;
    S.seenNow = seen;
    if (seen) {
      S.lastSeen = frame;
      S.lastX = h.actor.x;
      S.lastZ = h.actor.z;
    } else if (frame - S.lastSeen > def.patrol.lostFrames) {
      // lost: search where he was last (inside his own ground)
      env.tokens.drop(enemy);
      brain.token = false;
      brain.state = 'idle';
      S.searchUntil = frame + def.patrol.searchFrames;
      if (!world.allowed(S.lastX, S.lastZ)) {
        S.lastX = f.actor.x;
        S.lastZ = f.actor.z;
      }
      setMode('search', frame);
      cue('lost', frame);
      return;
    }
    if (brain.state === 'alert') {
      brain.face(h);
      if (frame < brain.alertUntil) return;
      brain.state = 'combat';
    }
    if (!isFree(f)) return;
    if (S.shriekQueued) {
      S.shriekQueued = false;
      brain.face(h);
      if (startMove('shriek', frame)) return;
    }
    const hasToken = brain.token || brain.request(frame);
    if (!seen) {
      // he waits where he lost sight (unless the scent leads on): towards the last place, slowly
      go(S.lastX, S.lastZ, def.move.walk);
      return;
    }
    if (hasToken) {
      const name = pickAttack();
      if (name && Math.abs(brain.angle) <= RD_AI.attackFaceDeg * D2R) {
        startMove(name, frame);
        return;
      }
      const stop = 1.6 + (h.radius ?? 0.35) * 0.5;
      brain.face(h);
      if (brain.dist > stop) {
        const v = brain.dist > RD_AI.chargeFrom ? def.move.charge : def.move.combat;
        go(h.actor.x, h.actor.z, v);
        brain.face(h);
      }
      return;
    }
    brain.face(h);
  }
  function stepFlee(frame) {
    const hz = world.horse;
    if (S.mountAt < 0) {
      if (hz && hz.state !== 'gone' && hz.state !== 'leave') {
        const m = hz.mountPoint();
        const d = go(m.x, m.z, def.flee.speed);
        // at the saddle — or pressed against the horse from its far side (its body between: W-25c, the road side)
        const dc = Math.hypot(hz.x - f.actor.x, hz.z - f.actor.z);
        if (d > RD_AI.mountWithin && dc > RD_AI.mountBody && frame - S.fleeAt < 60 * 40) return;
        hz.leave(frame);
      }
      S.mountAt = frame;
      if (!S.driven) {
        S.driven = true;
        cue('driven', frame);
        bus?.emit('rider:driven', { id: enemy.id, frame, x: f.actor.x, z: f.actor.z, life: S.resolve });
      }
    }
    // mounted (in the slice: he fades as the horse rides off — no rider-on-horse rig yet, R12)
    S.fade = Math.min(1, (frame - S.mountAt) / def.flee.fade);
    enemy.dither = S.fade;
    if (hz && hz.state === 'leave') {
      // he goes with the horse
      const m = hz.mountPoint();
      enemy.want.vx = (m.x - f.actor.x) * 4;
      enemy.want.vz = (m.z - f.actor.z) * 4;
    }
    if (S.fade >= 1 && S.mode !== 'gone') {
      setMode('gone', frame);
      src.on = false;
      cue('gone', frame);
      if (enemy.lockable !== false && ctx) import('../../camera/lockon.js').then((m) => m.getLockOn(ctx).removeTarget(f.actor)).catch(() => {});
      if (!enemy.opts?.keep) S.despawnPending = true; // (taken away in the animation pass: the actor world's safe point)
    }
  }

  /** The decision (cfg.decide of the brain: after its target / sight update). */
  function decide(b, frame) {
    const h = b.target;
    if (S.forced && isFree(f) && h) {
      const n = S.forced;
      S.forced = null;
      b.state = 'combat';
      startMove(n, frame);
    }
    if (b.passive) return;
    if (frame % 120 === 0) readOath();
    oathTrack(frame);
    if (mounted && (mounted.active || mounted.m.mountT >= 0)) {
      mounted.decide(b, frame);
      return;
    }
    if (S.mode === 'broken') {
      stepBroken(h);
      return;
    }
    if (S.mode === 'flee' || S.mode === 'gone') {
      stepFlee(frame);
      return;
    }
    // perception outside the hunt: sight / hearing find him at once
    if (S.mode !== 'hunt' && h && h.alive) {
      if (sees(h, false)) found(frame, 'sight');
      else if (hears(h)) found(frame, 'hearing');
    }
    switch (S.mode) {
      case 'patrol':
        b.state = 'idle';
        stepPatrol(frame, h);
        break;
      case 'sniff':
        b.state = 'idle';
        stepSniff(frame, h);
        break;
      case 'search':
        b.state = 'idle';
        stepSearch(frame, h);
        break;
      case 'hunt':
        stepHunt(frame, h);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------------------------------- per-move ticks
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      S.move = null;
      return;
    }
    const t = a.t;
    const first = t !== S.lastT;
    S.lastT = t;
    if (!first) return;
    const row = a.row;
    if (a.name === 'shriek' && t === SH.S) {
      fear?.burst(f.actor.x, f.actor.z, SH.fear, SH.radius, frame);
      cue('shriekPeak', frame, SH.fear);
    }
    if (typeof row.signal === 'number' && row.parry === false && t === row.signal) {
      S.signals++;
      cue('signal', frame);
      const p = ctx?.feel?.particles;
      if (p) {
        p.now = frame + 1;
        p.burst('spark', f.actor.x + Math.sin(f.actor.yaw) * 0.4, f.actor.y + 2.3, f.actor.z + Math.cos(f.actor.yaw) * 0.4, 0, 0.5, 0, 0);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------------- the step
  const step0 = brain.step;
  brain.step = (frame) => {
    step0(frame);
    if (S.defeatedAt >= 0) {
      mounted?.stepDefeated(frame);
      // the shape thins and fades over `defeat.fade` frames; the empty cloak is laid down at `defeat.cloakAt`
      const k = (frame - S.defeatedAt) / def.defeat.fade;
      S.fade = Math.min(1, Math.max(0, k));
      enemy.dither = S.fade;
      src.on = false;
      if (!S.cloak && frame - S.defeatedAt >= def.defeat.cloakAt) {
        S.cloak = true;
        if (enemy.opts?.ownCloak !== false && ctx?.scene && ctx.assets) {
          import('../rider/cloak.js').then((m) => m.createCloak(ctx, { x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw })).catch((err) => console.warn('rider: cloak not loaded', err));
        }
        cue('cloak', frame);
      }
      if (ownHorse && ownHorse.state !== 'gone') ownHorse.step(frame, {});
      fear?.step(frame);
      return;
    }
    src.x = f.actor.x;
    src.z = f.actor.z;
    src.on = S.mode !== 'gone' && !enemy.removed;
    fear?.step(frame);
    tickMove(frame);
    mounted?.stepHorse(frame);
    const hz = world.horse;
    if (hz === ownHorse && hz) {
      const h = brain.target;
      hz.step(frame, { near: h ? Math.hypot(h.actor.x - hz.x, h.actor.z - hz.z) : Infinity, uneasy: S.mode === 'hunt' });
    }
    // the overlays when free: the sniff, the guard in the hunt, the sword low on the beat
    if (anim && f.act.kind === 'idle' && f.alive) {
      const C = def.clips;
      const want = S.mode === 'sniff' ? C.sniff : S.mode === 'hunt' ? C.guard : C.carry;
      const up = anim.upper;
      const cur = up && up.clip && up.target !== 0 ? up.clip.name : null;
      if (want !== cur && has(want)) anim.playUpper(want, { fade: want === C.sniff ? 6 : 10 });
      S.overlay = want;
    }
  };

  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (S.despawnPending) {
      S.despawnPending = false;
      env.despawn?.(enemy);
      return;
    }
    if (mounted && mounted.stepAnim(frame)) return;
    stepAnim0(frame);
  };

  // the sandbox's own horse is drawn with him
  const render0 = enemy.render;
  enemy.render = (alpha, camPos) => {
    nightLook?.update();
    render0(alpha, camPos);
    if (ownHorse) ownHorse.render(camPos);
    if (mounted) mounted.render(alpha, camPos);
  };

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    offHit?.();
    offOath?.();
    fear?.remove(src);
    nightLook?.dispose();
    if (ownHorse) ownHorse.dispose();
    ownHorse = null;
    mounted?.dispose();
    dispose0();
  };
  void wrapAngle;
  return brain;
}
