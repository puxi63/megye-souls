// The drovers' AI (W-41b; TERV-2 5.2 Ú-2, TERV-2b 4.3 Ú-6 / Ú-7, the W-13d brigand family's outfit variants). Data:
// src/data/enemies/drover-*.js. Built like the orcs (W-13e): it IS the brigand family's AI (src/actors/ai/brigand.js
// createAI with the drovers' FAMILY) — the band (alarm shout, ring, archer behind the melee, per-band tokens), the
// rows, chains, combos, delayed blows, the shield, the arrows, the dodge. What the drovers add:
//   variants   the five outfit variants (drover-knife … drover-archer) play the brigands' authored clips: the br_* files
//              of their twin (def.drover.of) are loaded and ALIASED onto this id's row keys in the clip library (the
//              actor picks an attack clip by `<def.id>.<row>`); W-41d: their drops are their own (src/data/drops.js
//              drover-* tables, copies of the twin's purse) — the enemy.progType alias to the twin is gone.
//   specials   the rows without a blade (`noHit`: the fork's belt lantern, the torch man's ignite and embers, the lasso)
//              start as frozen copies with reach 0 (the combat sweeps no blade for them) and act at their S:
//                lantern / embers   a thrown fire (src/actors/drover/fire.js: the direct hit through the combat chain,
//                                   a burning pool); the lantern only at night and once per life
//                ignite             an area's flammable spot within `ignite.within` m catches fire (12 s, smoke)
//                lasso              the noose (src/actors/drover/lasso.js: caught → dragged, no control, mash free)
//              They need the band's RANGED token (1 per band, tokens.js) and run on the AI's own think beat.
//   torch      the torch man's torch: a src/fx/fire.js 'torch' fire on its left hand; in water (ctx.waterAt) it goes out
//              for `torch.out` frames (only the axe then); the torch swing sets the hero burning (`row.burn`).
//   sleep      a spawn with `sleep` (true or { camp }) lies asleep by a camp fire — src/actors/drover/camp.js (wake
//              meter, alarm, the stomp kill of a sleeper).
// Cues: 'drover:cue' { id, cue: 'whirl' | 'throw' | 'ignite' | 'torchOut' | 'torchLit', frame, x, y, z }.
// QA / debug: as brigand.js (brain.br, brain.band, brain.force, brain.passive …) + brain.drover (the drovers' own
// state), brain.special(name) (start a special now), brain.night(v | null), brain.sleep (camp.js).
import { isFree, startAttack } from '../../combat/actions.js';
import { attachSleep } from '../drover/camp.js';
import { getDroverFire } from '../drover/fire.js';
import { getLasso } from '../drover/lasso.js';
import { clipsOf as brigandClipsOf, createAI as createBandAI, FAMILY as BRIGAND } from './brigand.js';

/** The clips every drover may need beyond its family's: the sleeper's pose and the rise. */
const COMMON = ['dr_sleep', 'getup', 'hit_knockdown'];
const COMMON_BR = ['bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'br_shout', 'skill-ambushed-hedge', 'fin-kneel-victim', 'fin-throw-victim'];
const OWN = Object.freeze({
  'drover-fork': ['dr_fork_thrust', 'dr_fork_twin_1', 'dr_fork_twin_2', 'dr_fork_sweep', 'dr_fork_skewer', 'dr_fork_lantern', 'dr_fork_guard', 'dr_fork_carry'],
  'drover-torch': ['dr_torch_chop', 'dr_torch_swing', 'dr_torch_ignite', 'dr_torch_embers', 'br_club_guard'],
  'drover-lasso': ['dr_lasso_club', 'dr_lasso_throw', 'br_club_guard'],
});
/** The clips a drover type loads. */
export function clipsOf(def) {
  const of = def.drover?.of;
  if (of) return [...brigandClipsOf({ id: of }), ...COMMON];
  return [...COMMON_BR, ...(OWN[def.id] || []), ...COMMON];
}
/** The held (delayed) rows' clips (brigand.js reads the peak hold's `holdEnd` mark from them). */
const HELD = Object.freeze({ 'drover-fork.skewer': 'dr_fork_skewer', 'drover-club.overhead': 'br_club_overhead' });
export const FAMILY = Object.freeze({ clipsOf, sound: BRIGAND.sound, held: HELD, sfx: null, row: null });

/** AI-only numbers (frames at 60 Hz, metres). */
export const DR_AI = Object.freeze({
  think: 20, //            the specials' beat
  lanternP: 0.35,
  embersP: 0.4,
  embersGap: 300, //       5 s between two ember throws
  lassoP: 0.5,
  handY: 1.4, //           the throw's release height (× height / 1.8)
  lead: 0.5, //            × the hero's velocity × the flight time
  whirlFrom: 4,
});
const NIGHT = new Set(['night', 'dusk', 'evening', 'midnight']);

/** Adds the brigand twin's attack clips under this drover's row keys (no new files; once per library and type). */
function aliasClips(lib, def) {
  const of = def.drover?.of;
  if (!of || !lib?.json) return 0;
  let n = 0;
  for (const [name, j] of [...lib.json]) {
    if (!j.row || !j.row.startsWith(`${of}.`)) continue;
    const alias = `${name}@${def.id}`;
    if (lib.has(alias)) continue;
    lib.add({ ...j, name: alias, row: `${def.id}.${j.row.slice(of.length + 1)}`, mirror: undefined });
    n++;
  }
  return n;
}

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const ctx = enemy.ctx || {};
  const bus = ctx.bus || null;
  const lib = enemy.anim?.lib || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const brain = createBandAI(enemy, env, FAMILY);
  const fire = getDroverFire(ctx);
  const lasso = atk.lasso ? getLasso(ctx) : null;
  const D = { specials: 0, lanterns: 0, embers: 0, ignites: 0, lassos: 0, lanternUsed: false, embersAt: -1e9, nextThink: 0, torchOutUntil: -1, torchOuts: 0, ranged: false, special: null, acted: -1, aliases: 0, night: null, burnsSet: 0, torchLaid: false };
  brain.drover = D;
  // the variants' clips: aliased once their twin's files are in
  if (def.drover?.of && lib?.load) {
    lib.load(clipsOf(def)).then(() => {
      D.aliases = aliasClips(lib, def);
    }).catch((err) => console.warn('drover: clips not loaded', err));
  }

  // ---- the rows without a blade: started as reach-0 copies
  const SPECIAL = {};
  for (const [k, r] of Object.entries(atk)) if (r.noHit) SPECIAL[k] = Object.freeze({ ...r, reach: 0, blade: 0, dmg: 0, poise: 0, base: r });

  const cueOut = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0 };
  function cue(name, frame, sfxId = null, db = 0) {
    cueOut.cue = name;
    cueOut.frame = frame;
    cueOut.x = f.actor.x;
    cueOut.y = f.actor.y + 1.3;
    cueOut.z = f.actor.z;
    bus?.emit('drover:cue', cueOut);
    if (sfxId && ctx.sfx?.play) {
      try {
        ctx.sfx.play(sfxId, cueOut.x, cueOut.y, cueOut.z, db);
      } catch {
        // the bank may not be decoded yet
      }
    }
  }

  const night = () => {
    if (D.night !== null) return D.night;
    const st = ctx.atmos?.time?.state;
    return !!st && NIGHT.has(st);
  };
  brain.night = (v) => {
    D.night = v;
  };

  /** Starts a special row now (the fighter must be free). */
  function special(name, frame) {
    const row = SPECIAL[name];
    const h = brain.target || env.heroes()[0] || null;
    if (!row || !isFree(f) || !h) return false;
    f.aiTarget = h;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: h });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    D.special = name;
    D.acted = -1;
    D.specials++;
    if (name === 'lantern') {
      D.lanternUsed = true;
      D.lanterns++;
    } else if (name === 'embers') {
      D.embersAt = frame;
      D.embers++;
    } else if (name === 'lasso') {
      D.lassos++;
      if (brain.band) brain.band.lassoReadyAt = frame + (atk.lasso.catch.cooldown ?? 600);
    } else if (name === 'ignite') D.ignites++;
    return true;
  }
  brain.special = (name) => special(name, env.frame ?? 0);

  /** The specials' choice on the think beat (a fighting, free drover that sees the hero, without a melee token). */
  function think(frame) {
    if (frame < D.nextThink) return;
    D.nextThink = frame + DR_AI.think;
    if (brain.passive || brain.state !== 'combat' || !isFree(f) || !brain.target) return;
    const h = brain.target;
    const d = brain.dist;
    let want = null;
    if (atk.ignite && !torchOut(frame)) {
      const ig = fire.nearestIgnitable(f.actor.x, f.actor.z, atk.ignite.ignite.within);
      if (ig) want = 'ignite';
    }
    if (!want && atk.lantern && !D.lanternUsed && night() && brain.seen && d >= atk.lantern.range[0] && d <= atk.lantern.range[1] && rng().next() < DR_AI.lanternP) want = 'lantern';
    if (!want && atk.embers && !torchOut(frame) && brain.seen && frame - D.embersAt >= DR_AI.embersGap && d >= atk.embers.range[0] && d <= atk.embers.range[1] && rng().next() < DR_AI.embersP) want = 'embers';
    if (!want && lasso && brain.seen && d >= atk.lasso.range[0] && d <= atk.lasso.range[1] && !lasso.caught(h) && frame >= (brain.band?.lassoReadyAt ?? 0) && rng().next() < DR_AI.lassoP) want = 'lasso';
    if (!want) return;
    // a melee token held for the approach is given back first (the special needs the band's ranged one)
    if (brain.token) {
      env.tokens.drop(enemy);
      brain.token = false;
    }
    if (!env.tokens.request(enemy, h, 'ranged', frame)) return;
    D.ranged = true;
    if (want === 'ignite') {
      const ig = fire.nearestIgnitable(f.actor.x, f.actor.z, atk.ignite.ignite.within);
      D.igniteTarget = ig;
      f.actor.yaw = Math.atan2(ig.x - f.actor.x, ig.z - f.actor.z);
    }
    if (!special(want, frame)) {
      env.tokens.release(enemy, frame);
      D.ranged = false;
    }
  }

  /** The special's effect at its S (and the lasso's whirl during the startup). */
  function tickSpecial(frame) {
    const a = f.act;
    if (a.kind !== 'attack' || !SPECIAL[a.name] || a.row !== SPECIAL[a.name]) {
      if (D.special) {
        if (lasso && D.special === 'lasso') lasso.hideLoop(enemy);
        D.special = null;
        if (D.ranged) {
          env.tokens.release(enemy, frame);
          D.ranged = false;
        }
      }
      return;
    }
    const row = a.row.base;
    if (a.name === 'lasso' && a.t < a.S) {
      if (a.t >= DR_AI.whirlFrom) lasso.spin(enemy, a.t - DR_AI.whirlFrom, a.S - DR_AI.whirlFrom);
      if (a.t === Math.max(DR_AI.whirlFrom, a.S - 30) && D.acted !== -2) {
        D.acted = -2;
        cue('whirl', frame); // W-44b: the lasso whirl comes from the Shire bank (src/audio/director.js SHIRE_CUES)
      }
    }
    if (a.t < a.S || D.acted === a.start) return;
    D.acted = a.start;
    const h = brain.target || env.heroes()[0];
    if (a.name === 'lasso') {
      lasso.hideLoop(enemy);
      lasso.cast(enemy, row, frame);
      cue('throw', frame, 'swoosh_dagger');
      return;
    }
    if (a.name === 'ignite') {
      const ig = D.igniteTarget || fire.nearestIgnitable(f.actor.x, f.actor.z, row.ignite.within);
      if (ig) fire.ignite(ig, f, row, frame);
      D.igniteTarget = null;
      cue('ignite', frame);
      return;
    }
    if ((a.name === 'lantern' || a.name === 'embers') && h) {
      const k = (def.height ?? 1.8) / 1.8;
      const yaw = f.actor.yaw;
      const x0 = f.actor.x + Math.sin(yaw) * 0.45;
      const z0 = f.actor.z + Math.cos(yaw) * 0.45;
      const y0 = f.actor.y + DR_AI.handY * k;
      const d = Math.hypot(h.actor.x - x0, h.actor.z - z0);
      const T = d / row.projectile.speed;
      const vx = h.move ? h.move.x * 60 : 0;
      const vz = h.move ? h.move.z * 60 : 0;
      fire.throwAt(f, row, x0, y0, z0, h.actor.x + vx * T * DR_AI.lead, h.actor.z + vz * T * DR_AI.lead, frame);
      cue('throw', frame, 'swoosh_dagger');
    }
  }

  // ---- the torch man's torch: its fire on the left hand, out in water
  function torchOut(frame) {
    return !!def.weapons?.torch && frame < D.torchOutUntil;
  }
  let torchFire = null;
  if (def.weapons?.torch && enemy.kit?.ready) {
    enemy.kit.ready.then((kit) => {
      if (enemy.removed || !kit.off || !ctx.atmos?.fires) return;
      const fp = kit.meta?.off?.flame || [0, 0, -0.53];
      torchFire = ctx.atmos.fires.add({ kind: 'torch', attach: kit.off, offset: fp });
      enemy.droverTorch = torchFire; // (camp.js puts it out while he sleeps)
      if (brain.sleep?.lying) torchFire?.setLit?.(false);
    }).catch(() => {});
  }
  function stepTorch(frame) {
    if (!def.weapons?.torch) return;
    if (!f.alive) {
      if (torchFire) {
        torchFire.setLit?.(false);
      }
      return;
    }
    // asleep: the torch is laid aside and out (camp.js hides the props); it burns again when he is up
    const lying = !!brain.sleep?.lying;
    if (lying !== D.torchLaid) {
      D.torchLaid = lying;
      torchFire?.setLit?.(!lying && !torchOut(frame));
    }
    if (lying) return;
    const wet = typeof ctx.waterAt === 'function' && ctx.waterAt(f.actor.x, f.actor.z);
    if (wet && !torchOut(frame)) {
      D.torchOutUntil = frame + (def.torch?.out ?? 90);
      D.torchOuts++;
      torchFire?.setLit?.(false);
      cue('torchOut', frame);
    } else if (wet) D.torchOutUntil = frame + (def.torch?.out ?? 90);
    else if (D.torchOutUntil > 0 && frame >= D.torchOutUntil) {
      D.torchOutUntil = -1;
      torchFire?.setLit?.(true);
      cue('torchLit', frame);
    }
  }
  // the torch out: only the axe (the brigand AI's weighted pick, re-picked)
  if (def.weapons?.torch) {
    const pick0 = brain.pickAttack;
    brain.pickAttack = (b = brain) => {
      const k = pick0(b);
      return k === 'torch' && torchOut(env.frame ?? 0) ? (b.dist <= atk.chop.reach + 0.6 ? 'chop' : null) : k;
    };
  }
  // the torch swing's burning (a landed, unguarded fire blow on the hero)
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed || e.attacker !== f || !e.victim || e.victim.team === f.team || e.guard) return;
      const row = e.row?.base || e.row;
      if (row && row.burn && !e.lethal) {
        fire.burn(e.victim, row, f, e.frame ?? env.frame ?? 0);
        D.burnsSet++;
      }
    });
  }

  // ---- the step
  const step0 = brain.step;
  brain.step = (frame) => {
    fire.step(frame);
    lasso?.step(frame);
    if (f.alive && (!brain.sleep || brain.sleep.state === 'awake')) think(frame);
    step0(frame);
    if (f.alive) tickSpecial(frame);
    stepTorch(frame);
  };
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    torchFire?.remove?.();
    torchFire = null;
    if (lasso) lasso.hideLoop(enemy);
    dispose0();
  };

  // ---- the night camp
  if (enemy.opts?.sleep) attachSleep(enemy, brain, env, enemy.opts.sleep === true ? {} : enemy.opts.sleep);
  return brain;
}
