// The orc raiders' AI (W-13e; K-48 ork-portyázók: "kis ork, nagy ork, íjász; éjjel / ködben, a napfény elől
// visszahúzódnak; csoport-MI"). Data: src/data/enemies/orc-{small,big,archer}.js. Built exactly like the brigand band
// (NOTES-W13d): it IS the brigand family's AI (src/actors/ai/brigand.js createAI with the orcs' FAMILY: their clips,
// their sound bank, their held row) — the band (alarm shout, the ring, the archer behind the melee, the per-group attack
// tokens of tokens.js), the rows, chains, combos, delayed blows, the shield, the arrows. What the orcs add on top:
//   skitter    the small orc's hit-and-run: when one of its own blows ends (not inside a chain) and the hero is within
//              `skitter.within` m, with `skitter.chance` it hops back (the dodge row, i-frames) — then comes again.
//   double     the archer's double shot: `ranged.double` of its aimed shots become `double1` → `double2` (an arrow, and at
//              once a second snapped one for the hero who rolled the first).
//   sun        `sun: 'flee'` (the big orc): in daylight (the area's time of day is dawn / morning / noon, or the QA's
//              brain.sunlight(1)) it breaks off any fight (its token dropped), snarls ('flee' cue) and runs to its home —
//              the band's lair (population.js moves `enemy.spawn` to the band's camp) or, without a population, a point
//              36 m away from the hero; it does not turn on the hero again while lit. `sun: 'endure'` (the small orcs and
//              the archers, the user 2026-11-19): they fight by day as by night.
//   by day     `sun: 'endure'` + `sunWeak` (the user, 2026-11-19): the small orcs and the archers fight by day but WEAKER —
//              their rows' damage × dmg, poise damage × poiseDmg, recovery × recovery (longer: more punishable), their own
//              poise × poise, their movement × move ('sunWeak' / 'sunStrong' cues when it changes).
//   hurt       a hurt snarl on a hit (poise / stance break always, a plain hit 35 %, ≥ 0.6 s apart; never the killing
//              blow — the death cue has its own) from the orcs' own bank.
// Sounds: the orcs' own recorded bank (assets/audio/rec/orc.json; createSfx maps the synthesized url), loaded once per
// scene (ctx.orcSfx); the bow's draw / release and the guard break stay the common bank's ids.
//
// QA / debug: as brigand.js (brain.br, brain.band, brain.force, brain.passive …) + brain.orc (the orcs' own state),
// brain.sunlight(level | null), brain.skitterAlways (true / false / null), brain.doubleAlways.
import { isFree } from '../../combat/actions.js';
import { aliasSourcesOf, attachOrcTactics } from '../orc/tactics.js';
import { createAI as createBandAI } from './brigand.js';

/** The clips of every orc (the shared barrow-dead reactions + the orcs' roar). */
const COMMON = ['bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'or_shout', 'or_hop_b', 'fin-kneel-victim', 'fin-throw-victim']; // (W-34f: the finishers' victims)
const OWN = Object.freeze({
  'orc-small': ['or_small_hack', 'or_small_frenzy_1', 'or_small_frenzy_2', 'or_small_frenzy_3', 'or_small_leap', 'or_small_guard', 'or_small_carry'],
  'orc-big': ['or_big_hack', 'or_big_chop', 'or_big_bash', 'or_big_rush', 'or_big_guard', 'or_big_carry', 'bd_shield_stance', 'bd_shield_block', 'bd_shield_guardbreak'],
  'orc-archer': ['or_bow_shoot', 'or_bow_double_1', 'or_bow_double_2', 'or_bow_quick', 'or_bow_bash', 'or_bow_guard', 'or_bow_carry'],
});
/** The clips an orc type loads. */
export function clipsOf(def) {
  // (W-51c: a sheet with `clipAlias` / `clipSet` also loads its alias sources — src/actors/orc/tactics.js)
  return [...COMMON, ...(OWN[def.id] || []), ...(def.clipAlias || def.clipSet ? aliasSourcesOf(def) : [])];
}

/** The orcs' sound bank (the synthesized url createSfx maps to assets/audio/rec/orc.json — src/audio/sfx.js REC). */
export const ORC_BANK = 'assets/audio/sfx/orc/orc.json';
// [id, dB, own bank?]
const SOUND = { draw: ['br_bow_draw', -1], release: ['br_bow_release', 0], guardBreak: ['stance_break', -4], shout: ['orc_shout', 0, 1], death: ['orc_death', 0, 1], flee: ['orc_snarl', -2, 1], signal: ['orc_snarl', 0, 1] };

function orcSfx(ctx, s) {
  if (!s || !s[2] || !ctx) return null;
  if (!ctx.orcSfx && !ctx.orcSfxLoading) {
    ctx.orcSfxLoading = true;
    import('../../audio/sfx.js')
      .then((m) => {
        ctx.orcSfx = m.createSfx(ctx, { url: ORC_BANK, seed: 0x0c5a1d3e });
      })
      .catch(() => {});
  }
  return ctx.orcSfx || null;
}

export const FAMILY = Object.freeze({ clipsOf, sound: SOUND, held: Object.freeze({ 'orc-big.chop': 'or_big_chop' }), sfx: orcSfx });

/** AI-only numbers (frames at 60 Hz, metres). */
export const ORC_AI = Object.freeze({
  fleeDist: 36, //    without a population: the retreat point this far from the hero
  fleeSpeed: 0.9, //  × the charge speed
  hurtP: 0.35,
  hurtGapMs: 600,
});
const DAYLIGHT = new Set(['dawn', 'morning', 'noon']);

export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  // W-13e (the user, 2026-11-19): the small orcs and the archers are WEAKER BY DAY (`def.sunWeak`): the rows they
  // start in daylight are frozen copies (damage, poise damage, recovery) — cached per row; their own poise and their
  // movement are scaled in the step below
  const SW = def.sun === 'endure' ? def.sunWeak || null : null;
  const dayRows = new Map();
  function dayRow(row) {
    let r = dayRows.get(row);
    if (!r) {
      r = Object.freeze({ ...row, base: row, dmg: Math.round(row.dmg * SW.dmg), poise: Math.round(row.poise * SW.poiseDmg), R: Math.round(row.R * SW.recovery), daylight: true });
      dayRows.set(row, r);
    }
    return r;
  }
  const fam = SW ? { ...FAMILY, row: (name, row) => (O.weak && row.dmg > 0 ? dayRow(row) : row) } : FAMILY;
  const brain = createBandAI(enemy, env, fam);
  const S = brain.br;
  const O = { skitters: 0, doubles: 0, flees: 0, fleeing: false, sun: null, lit: false, weak: false, hurts: 0, home: { x: 0, z: 0 } };
  brain.orc = O;
  brain.skitterAlways = null;
  brain.doubleAlways = null;
  const rng = () => enemy.rng || env.rng;
  const RG = def.ranged || null;

  const pick0 = brain.pickAttack;
  if (RG && def.attacks.double1) {
    brain.pickAttack = (b = brain) => {
      const k = pick0(b);
      if (k !== 'shoot' || b.dist > def.attacks.double1.range) return k;
      const p = brain.doubleAlways === true ? 1 : brain.doubleAlways === false ? 0 : RG.double ?? 0;
      if (rng().next() < p) {
        O.doubles++;
        return 'double1';
      }
      return k;
    };
  }

  /** The light level: the QA's override, else the area's time of day (the open downs: no shade for orcs). */
  brain.sunlight = (v) => {
    O.sun = v;
  };
  function lit() {
    if (O.sun !== null) return O.sun > 0.5;
    const st = ctx?.atmos?.time?.state;
    return !!st && DAYLIGHT.has(st);
  }

  // the hurt snarl (from the orcs' own bank)
  let hurtAt = -1e9;
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed || e.victim !== f || e.lethal || e.guard || !(e.damage > 0)) return;
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const brk = e.poiseBroken || e.stanceBreak || e.flinch;
      if (now - hurtAt < ORC_AI.hurtGapMs) return;
      if (!brk && !(rng().next() < ORC_AI.hurtP)) return;
      hurtAt = now;
      O.hurts++;
      const sfx = orcSfx(ctx, ['orc_hurt', 0, 1]);
      try {
        sfx?.play?.('orc_hurt', f.actor.x, f.actor.y + (def.height ?? 1.6) * 0.88, f.actor.z, 0, 1, 0.03);
      } catch {
        // the bank may not be decoded yet
      }
    });
  }

  function startFlee(frame) {
    O.fleeing = true;
    O.flees++;
    env.tokens.drop(enemy);
    brain.token = false;
    brain.attacking = false;
    S.next = null;
    S.forced = null;
    const h = env.heroes()[0];
    // a home of our own only without a population (population.js marks its enemies with progType and moves
    // enemy.spawn to the band's lair itself)
    if (h && !enemy.progType) {
      const dx = f.actor.x - h.actor.x;
      const dz = f.actor.z - h.actor.z;
      const l = Math.hypot(dx, dz) || 1;
      enemy.spawn.x = h.actor.x + (dx / l) * ORC_AI.fleeDist;
      enemy.spawn.z = h.actor.z + (dz / l) * ORC_AI.fleeDist;
    }
    if (bus) bus.emit('brigand:cue', { id: enemy.id, cue: 'flee', frame, x: f.actor.x, y: f.actor.y + 1.2, z: f.actor.z, value: 0 });
    const s = SOUND.flee;
    try {
      orcSfx(ctx, s)?.play?.(s[0], f.actor.x, f.actor.y + 1.3, f.actor.z, s[1]);
    } catch {
      // silent
    }
  }

  const step0 = brain.step;
  const scaled = { on: false, vx: 0, vz: 0, ox: 0, oz: 0 };
  let prevAtk = null; // the own blow running at the previous AI step (the combat step ends it before ours)
  brain.step = (frame) => {
    const ended = prevAtk && f.act.kind !== 'attack' && !S.next && !S.forced ? prevAtk : null;
    // (the walk wish persists between thinks: undo last step's daylight scaling unless the brain wrote a new one)
    if (scaled.on && enemy.want.vx === scaled.vx && enemy.want.vz === scaled.vz) {
      enemy.want.vx = scaled.ox;
      enemy.want.vz = scaled.oz;
    }
    scaled.on = false;
    step0(frame);
    prevAtk = f.act.kind === 'attack' && f.act.row && f.act.row.move !== 'dodge' ? f.act.name : null;
    if (!f.alive) return;
    // --- the sun
    O.lit = def.sun === 'flee' && lit();
    if (O.lit) {
      if (!O.fleeing) startFlee(frame);
      if (isFree(f)) {
        brain.state = 'return';
        brain.target = null;
        const dx = enemy.spawn.x - f.actor.x;
        const dz = enemy.spawn.z - f.actor.z;
        const l = Math.hypot(dx, dz);
        if (l > 1.2) {
          const v = def.move.charge * ORC_AI.fleeSpeed;
          enemy.want.vx = (dx / l) * v;
          enemy.want.vz = (dz / l) * v;
          enemy.want.yaw = Math.atan2(dx, dz);
          enemy.want.turn = true;
        } else {
          enemy.want.vx = 0;
          enemy.want.vz = 0;
        }
      }
      return;
    }
    if (O.fleeing) O.fleeing = false;
    // --- weaker by day (sunWeak): its own poise and its movement
    if (SW) {
      const weak = lit();
      if (weak !== O.weak) {
        O.weak = weak;
        f.poiseMax = weak ? Math.max(1, Math.round(def.poise * SW.poise)) : def.poise;
        if (f.poise > f.poiseMax) f.poise = f.poiseMax;
        if (bus) bus.emit('brigand:cue', { id: enemy.id, cue: weak ? 'sunWeak' : 'sunStrong', frame, x: f.actor.x, y: f.actor.y + 1.2, z: f.actor.z, value: 0 });
      }
      if (weak) {
        scaled.ox = enemy.want.vx;
        scaled.oz = enemy.want.vz;
        enemy.want.vx *= SW.move;
        enemy.want.vz *= SW.move;
        scaled.vx = enemy.want.vx;
        scaled.vz = enemy.want.vz;
        scaled.on = true;
      }
    }
    // --- the skitter: one of its own blows just ended (the fighter is free again, no chain queued)
    const SK = def.skitter;
    if (SK && ended && f.act.kind !== 'attack' && !S.next && brain.state === 'combat' && brain.target && (!brain.passive || brain.skitterAlways === true)) {
      const nextOfIt = def.attacks[ended]?.next;
      const p = brain.skitterAlways === true ? 1 : brain.skitterAlways === false ? 0 : SK.chance;
      if (!nextOfIt && brain.dist <= SK.within && rng().next() < p) {
        O.skitters++;
        S.forced = { name: 'dodge', o: { dir: 'b' } };
      }
    }
  };
  // W-51c: the scout's horn, the shield wall, the torch, the retimed clip aliases (src/actors/orc/tactics.js) — only for
  // the sheets that ask for them (the W-13e orcs have neither `clipAlias` nor `orcKit`)
  if (def.clipAlias || def.orcKit) {
    const T = attachOrcTactics(enemy, env, brain);
    const step1 = brain.step;
    brain.step = (frame) => {
      step1(frame);
      T.step(frame);
    };
  }
  return brain;
}
