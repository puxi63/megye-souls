// Ú-12 the white wolf and Ú-12b the white pack leader (W-41e; TERV-2b 4.3) — on the W-13f wolf AI
// (src/actors/ai/wolf.js: the senses, the ring, the tokens, the lunge, the hit-and-run, the fire; its animator). Data:
// src/data/enemies/wolf-white.js, wolf-white-leader.js. What the white wolves add:
//   both       the icy blue eyeshine (the character material's eye colour: a uniform, no new program); the COLD BITE
//              in place of a plain bite (`p`), a landed one puts cold on the hero ('combat:status' cold, as the
//              barrow-dead's grab)
//   the leader #6 the WINTER HOWL (cd 25 s, with a pack): the pack within 30 m +20 % speed for 10 s, the hero cold +30;
//              #7 the ENCIRCLING RUSH (cd 18 s, with ≥ 2 of its pack): its call (40 f) lays a WARNING CIRCLE of cold
//              dust on the ground round the hero; meanwhile 3 wolves run to spots 120° apart round him, and when the
//              call ends they all lunge at once (each its own 30 f crouch: the second telegraph; a roll out of the
//              circle, a torch, a shield answer it); below 50 % HP the FOG VEIL — an 8 m cloud that follows it (the
//              W-34h smoke: the sight lines through it are cut, its look the smoke's)
// Nothing on a hero lying on the ground or inside a lit campfire's ring (the wolves' own fairness rules hold).
// Cues: 'mini:cue' { mini, cue: 'coldBite' | 'howl' | 'buff' | 'call' | 'rush' | 'fog', … } (+ the wolves' 'wolf:cue').
// QA / debug: brain.white (the state), brain.special('howl' | 'rush'), brain.white.cast(name).
import { isFree, startAttack } from '../../combat/actions.js';
import { torchLit, torchPlace } from '../../combat/weapons.js';
import { createAI as createWolfAI, createAnimator as createWolfAnimator, WOLF_EYESHINE } from './wolf.js';

const D2R = Math.PI / 180;
/** The wolf rig's own animator (enemy.js: an AI module with createAnimator). */
export const createAnimator = createWolfAnimator;

/** AI-only numbers (frames at 60 Hz, metres). */
export const WW_AI = Object.freeze({
  think: 20,
  packR: 30, //            the howl's reach over its pack
  coldR: 20, //            … and over the hero
  ringEvery: 6, //         the warning circle's dust: a ring of puffs every 6 f
  ringPuffs: 14,
  slotSpeed: 7.0, //       the rush wolves run to their spots (m/s) …
  roundR: 3.2, //          … round the hero, never through him
  rushMin: 2, //           the rush needs this many of its pack besides itself
  firstCall: 300, //       no call in the first 5 s of a fight
  eyeShine: 0.5, //        × the grey wolf's eyeshine (TERV-2b "emissive 0,5")
});

/** The pack members' hooks (one per wolf; the howl's speed, the rush's run to its spot): wraps brain.step once. */
function hookMember(e, brain = e.brain) {
  if (e._w41e) return e._w41e;
  const H = { buffUntil: -1, buffK: 1, spot: null, spotUntil: -1 };
  e._w41e = H;
  const s0 = brain.step;
  brain.step = (frame) => {
    s0(frame);
    if (!e.fighter.alive) return;
    if (H.spot && frame < H.spotUntil && isFree(e.fighter)) {
      const dx = H.spot.x - e.actor.x;
      const dz = H.spot.z - e.actor.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4) {
        let mx = dx / d;
        let mz = dz / d;
        // round the hero, not through him: the straight way passing within `roundR` of him → along the circle
        const c = H.spot.face;
        if (c) {
          const ox = e.actor.x - c.x;
          const oz = e.actor.z - c.z;
          const u = Math.max(0, Math.min(1, -(ox * dx + oz * dz) / (d * d)));
          if (Math.hypot(ox + dx * u, oz + dz * u) < WW_AI.roundR) {
            const ol = Math.hypot(ox, oz) || 1;
            let tx = -oz / ol;
            let tz = ox / ol;
            if (tx * dx + tz * dz < 0) {
              tx = -tx;
              tz = -tz;
            }
            const out = Math.max(0, (WW_AI.roundR + 0.5 - ol) * 0.6);
            mx = tx + (ox / ol) * out;
            mz = tz + (oz / ol) * out;
            const ml = Math.hypot(mx, mz) || 1;
            mx /= ml;
            mz /= ml;
          }
        }
        e.want.vx = mx * WW_AI.slotSpeed;
        e.want.vz = mz * WW_AI.slotSpeed;
        e.want.yaw = Math.atan2(mx, mz);
        e.want.turn = true;
      } else if (H.spot.face) {
        e.want.vx = 0;
        e.want.vz = 0;
        e.want.yaw = Math.atan2(H.spot.face.x - e.actor.x, H.spot.face.z - e.actor.z);
        e.want.turn = true;
      }
    }
    if (frame < H.buffUntil) {
      e.want.vx *= H.buffK;
      e.want.vz *= H.buffK;
    }
  };
  return H;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const rng = () => enemy.rng || env.rng;
  const brain = createWolfAI(enemy, env);
  if (def.tierLock) enemy.tierLock = true; // (W-57: a mini-boss stays tier A — the scheduler reads enemy.tierLock)
  const W = { coldBites: 0, colds: 0, howls: 0, buffed: 0, calls: 0, rushes: 0, rushWolves: 0, fog: null, fogOn: false, special: null, acted: -1, nextThink: 0, howlAt: -1e9, callAt: -1e9, fightFrom: -1, ring: null };
  brain.white = W;
  const leader = !!atk.howl;

  // the icy eyes (a uniform of this actor's own character material)
  const ch = enemy.material?.userData?.character;
  if (ch?.uniforms?.uChEyeCol && def.look?.eye) {
    ch.uniforms.uChEyeCol.value.set(def.look.eye);
    if (enemy.character?.meta?.eyes) ch.setEyeShine(WOLF_EYESHINE * WW_AI.eyeShine, enemy.character.meta.eyes[0]);
  }

  const CUE = { id: enemy.id, mini: def.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 0.8;
    CUE.z = f.actor.z;
    CUE.value = value;
    bus?.emit('mini:cue', CUE);
  }
  const puff = (x, y, z, k = 0) => {
    const p = ctx.feel?.particles;
    if (!p) return;
    p.now = (env.frame ?? 0) + 1;
    p.burst('coldDust', x, y, z, 0, 0.3, 0, k);
  };

  // ---- the cold bite in place of a plain bite
  brain.remap = (name) => {
    if (name !== 'bite' || !atk.coldBite) return name;
    if (rng().next() < (atk.coldBite.p ?? 0.4)) {
      W.coldBites++;
      cue('coldBite', env.frame ?? 0);
      return 'coldBite';
    }
    return name;
  };
  bus?.on('combat:hit', (e) => {
    if (enemy.removed || e.attacker !== f || !e.victim || e.victim.team !== 'player' || e.guard) return;
    const row = e.row?.base || e.row || atk[e.rowName];
    if (!row?.cold) return;
    W.colds++;
    bus.emit('combat:status', { frame: e.frame, id: e.victim.id, player: e.victim.player, kind: 'cold', amount: row.cold, source: enemy.id });
  });

  if (!leader) return brain;

  // ---------------------------------------------------------------------------------------------- the leader
  const SPECIAL = {};
  for (const k of ['howl', 'rush']) SPECIAL[k] = Object.freeze({ ...atk[k], reach: 0, blade: 0, dmg: 0, poise: 0, base: atk[k] });
  const mates = () => (enemy.ctx?.actors?.enemies || env.enemies?.() || []).filter((e) => e !== enemy && e.fighter.alive && e.brain?.pack && e.brain.pack === brain.pack);

  function special(name, frame) {
    const row = SPECIAL[name];
    const h = brain.target || env.heroes()[0] || null;
    if (!row || !isFree(f) || !h) return false;
    f.aiTarget = h;
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    W.special = name;
    W.acted = -1;
    if (name === 'howl') {
      W.howlAt = frame;
      W.howls++;
      cue('howl', frame);
    } else {
      W.callAt = frame;
      W.calls++;
      startCall(frame, h);
    }
    return true;
  }
  brain.special = (name) => special(name, env.frame ?? 0);
  W.cast = brain.special;

  /** The call: the warning circle round the hero and the three wolves' spots 120° apart. */
  function startCall(frame, h) {
    const R = atk.rush;
    const cx = h.actor.x;
    const cz = h.actor.z;
    // (the free ones: a wolf in the middle of its own move is left out)
    const list = mates().filter((e) => e.def.attacks?.lunge && isFree(e.fighter));
    // the nearest first; the leader itself makes the third when its pack is short
    list.sort((a, b) => Math.hypot(a.actor.x - cx, a.actor.z - cz) - Math.hypot(b.actor.x - cx, b.actor.z - cz));
    // (the leader calls; it does not run itself — its call lasts past the rush)
    const pick = list.slice(0, R.wolves);
    // the spots: 120° apart, handed out in the order the wolves already stand round him (nobody crosses)
    const ang = (e) => Math.atan2(e.actor.x - cx, e.actor.z - cz);
    pick.sort((a, b) => ang(a) - ang(b));
    // (the set of spots turned to where they stand: the circular mean of angle_i − i·step — the least running)
    const stepA = pick.length ? (Math.PI * 2) / pick.length : 0;
    let sx = 0;
    let sz = 0;
    pick.forEach((e, i) => {
      sx += Math.sin(ang(e) - i * stepA);
      sz += Math.cos(ang(e) - i * stepA);
    });
    const a0 = pick.length ? Math.atan2(sx, sz) : 0;
    W.ring = { x: cx, z: cz, y: h.actor.y, until: frame + R.S, wolves: pick, next: frame };
    pick.forEach((e, i) => {
      const a = a0 + (i * Math.PI * 2) / pick.length;
      const H = hookMember(e);
      H.spot = { x: cx + Math.sin(a) * R.spread, z: cz + Math.cos(a) * R.spread, face: { x: cx, z: cz } };
      H.spotUntil = frame + R.S;
      // (held for the call: no move of its own, it runs to its spot — the hook — and waits for the rush)
      H.held = !e.brain.passive;
      e.brain.passive = true;
      e.brain.state = 'combat';
      e.brain.target = h;
      if (e.brain.wolf) {
        e.brain.wolf.retreat = null;
        e.brain.wolf.flee = null;
      }
    });
    cue('call', frame, pick.length);
  }

  function think(frame) {
    if (frame < W.nextThink) return;
    W.nextThink = frame + WW_AI.think;
    const h = brain.target;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !h || !h.alive) return;
    if (W.fightFrom < 0) W.fightFrom = frame;
    if (frame - W.fightFrom < WW_AI.firstCall) return;
    const S = brain.wolf;
    if (S?.flee || S?.retreat) return;
    // (the wolves' fairness: nothing on a hero lying down or inside a campfire's ring)
    const down = h.act.kind === 'stagger' && (h.act.reaction === 'knockdown' || h.act.reaction === 'launch');
    if (down || S?.campfireHolds > (W.lastHolds ?? 0)) {
      W.lastHolds = S?.campfireHolds ?? 0;
      return;
    }
    W.lastHolds = S?.campfireHolds ?? 0;
    const m = mates();
    if (m.length >= 1 && frame - W.howlAt >= atk.howl.cooldown) {
      special('howl', frame);
      return;
    }
    const torchFront = torchPlace(h) === 'hand' && torchLit(h);
    if (m.length >= WW_AI.rushMin && frame - W.callAt >= atk.rush.cooldown && brain.dist <= 12 && !torchFront) special('rush', frame);
  }

  function tick(frame) {
    // the warning circle: cold dust on the ground round the hero's spot while the call lasts
    const RG = W.ring;
    if (RG) {
      if (frame >= RG.next && frame < RG.until) {
        RG.next = frame + WW_AI.ringEvery;
        for (let i = 0; i < WW_AI.ringPuffs; i++) {
          const a = (i / WW_AI.ringPuffs) * Math.PI * 2 + frame * 0.01;
          puff(RG.x + Math.sin(a) * atk.rush.ringR, RG.y + 0.05, RG.z + Math.cos(a) * atk.rush.ringR, 0);
        }
      }
      if (frame >= RG.until) {
        // the rush: every called wolf lunges at once (its own crouch first)
        let n = 0;
        for (const e of RG.wolves) {
          if (!e.fighter.alive) continue;
          const H = e._w41e;
          if (H) {
            H.spotUntil = -1;
            if (H.held) e.brain.passive = false;
            H.held = false;
          }
          if (e.brain.wolf) {
            e.brain.wolf.retreat = null;
            e.brain.wolf.flee = null;
          }
          e.brain.force('lunge');
          n++;
        }
        W.rushes++;
        W.rushWolves = n;
        cue('rush', frame, W.rushWolves);
        W.ring = null;
      }
    }
    const a = f.act;
    if (a.kind !== 'attack' || !SPECIAL[a.name] || a.row !== SPECIAL[a.name] || a.t < a.S || W.acted === a.start) return;
    W.acted = a.start;
    if (a.name === 'howl') {
      const B = atk.howl.buff;
      let n = 0;
      for (const e of [enemy, ...mates()]) {
        if (Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) > WW_AI.packR) continue;
        const H = hookMember(e);
        H.buffUntil = frame + B.frames;
        H.buffK = B.speed;
        n++;
      }
      W.buffed = n;
      cue('buff', frame, n);
      for (const h of env.heroes()) {
        if (!h.alive || Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) > WW_AI.coldR) continue;
        W.colds++;
        bus?.emit('combat:status', { frame, id: h.id, player: h.player, kind: 'cold', amount: B.cold, source: enemy.id });
      }
      puff(f.actor.x + Math.sin(f.actor.yaw) * 0.9, f.actor.y + 1.1, f.actor.z + Math.cos(f.actor.yaw) * 0.9, 1);
    }
  }

  /** Below 50 %: the fog veil round it (the W-34h smoke cloud, kept alive and moved with it). */
  function stepFog(frame) {
    const F = def.fog;
    const st = ctx.combat?.stealth;
    if (!F || !st?.smokeAt) return;
    if (!W.fogOn && f.alive && f.hp <= f.hpMax * F.below && brain.state === 'combat') {
      W.fogOn = true;
      W.fog = st.smokeAt(f.actor.x, f.actor.y, f.actor.z, f, frame);
      cue('fog', frame);
    }
    const c = W.fog;
    if (!c) return;
    if (!f.alive || brain.state === 'idle' || brain.state === 'return') {
      c.until = Math.min(c.until, frame + 60);
      W.fog = null;
      return;
    }
    c.live = true;
    c.r = F.r;
    c.x = f.actor.x;
    c.y = f.actor.y;
    c.z = f.actor.z;
    c.until = frame + 120;
    c.owner = f;
  }

  hookMember(enemy, brain);
  const step0 = brain.step;
  brain.step = (frame) => {
    if (f.alive) think(frame);
    step0(frame);
    if (f.alive) tick(frame);
    stepFog(frame);
  };
  return brain;
}
