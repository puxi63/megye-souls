// The brigand family's AI (W-13d; K-48 útonállók, K-52 "nappal is több ellenség: pajzs nélküli, könnyebb, nehezebb").
// Data: src/data/enemies/brigand-{knife,club,spear,maul,archer}.js. It stands on the shared brain (brain.js):
// perception, alert, the attack tokens (2 melee + 1 ranged per hero), the token holder's approach are the brain's;
// this module adds what is the brigands' own:
//   band       src/actors/brigand/band.js — the ALARM (the first to notice shouts: a 60 f upper-body shout, the whole
//              band alerted at once), the ENCIRCLING ring of the token-less melee (flankers behind the hero), the
//              archers behind the melee. Replaces the brain's camera-view circling for brigands [értelmezés: a band
//              that surrounds you is the point; the tokens still let only two strike at once].
//   moves      the rows of the sheet (weighted among the rows that reach; `range` / `minRange` for the lunges and the
//              shots), `next` chains (the knife's flurry, the spear's twin thrust) on the very step the first ends,
//              `delay` rows held at their clip's peak (the cudgel's overhead), combo lists (the cudgel's swing →
//              backhand, the maul's sweep → return sweep), `close` rows by their own condition (the cudgel's shove),
//              the maul's grab signal (D-20: a roar cue + a spark on the hand) and its hyper armour (the combat's).
//   light      the DODGE: when the hero's blow is in its startup within `dodge.within` m, with `dodge.chance` a side
//              hop (or a back step) — an action without a hitbox: the combat's side step (row.side) with i-frames.
//   shield     the spear man's front block (resolve.js guard hook, as the shield barrow-dead's): light blows → 0 damage,
//              heavy / charged blows eat the shield's stance → the guard break (60 f open); the braced stance (#8)
//              against a charging hero.
//   archer     keeps `ranged.keep` m (backs off inside `flee`, closes in beyond), stands behind the melee; the shot
//              rows release an arrow at S (src/actors/brigand/arrows.js) aimed at the hero's chest with a share of
//              his velocity as lead; the string drawn, the nocked arrow, a glint on the head at the signal frame;
//              cornered (≤ bashWithin) a bow bash.
// Every cue goes out on the bus as 'brigand:cue' { id, cue, frame, x, y, z, value } (QA, the later sound work: the
// shout, the bow's creak and release need their own sounds — NOTES-W13d).
//
// W-13e: the orc raiders (src/actors/ai/orc.js) are built on this same AI — createAI(enemy, env, family) takes the
// family's clip lists, sound table and held-row clips (FAMILY below is the brigands'); the cue event stays
// 'brigand:cue' for both families (the payload's id tells them apart).
//
// QA / debug: brain.br (the state), brain.band, brain.force(move), brain.passive = true (only forced moves),
// brain.dodgeAlways (true / false / null), brain.comboAlways, brain.counterless.
import { isFree, startAttack } from '../../combat/actions.js';
import { poiseOf } from '../../data/frames.js';
import { createHold } from '../grip.js';
import { getArrows } from '../brigand/arrows.js';
import { joinBand, leaveBand } from '../brigand/band.js';
import { createKit } from '../brigand/kit.js';
import { applyLodTier } from './barrowdead.js';
import { createBrain } from './brain.js';

const D2R = Math.PI / 180;

/** The clips of every brigand (the attack clips name their row; the rest are played here). */
// (W-34a: + skill-ambushed-hedge — grabbed from behind through the hedge gap, stabbed, sagging)
const COMMON = ['bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'br_shout', 'skill-ambushed-hedge', 'fin-kneel-victim', 'fin-throw-victim']; // (W-34f: the finishers' victims)
const OWN = Object.freeze({
  'brigand-knife': ['br_knife_jab', 'br_knife_slash', 'br_knife_flurry_1', 'br_knife_flurry_2', 'br_knife_lunge', 'br_knife_guard', 'br_dodge_l', 'br_dodge_r', 'br_dodge_b'],
  'brigand-club': ['br_club_swing', 'br_club_backhand', 'br_club_overhead', 'br_club_shove', 'br_club_guard'],
  'brigand-spear': ['br_spear_thrust', 'br_spear_twin_1', 'br_spear_twin_2', 'br_spear_high', 'br_spear_bash', 'bd_shield_guard', 'bd_shield_carry', 'bd_shield_stance', 'bd_shield_block', 'bd_shield_guardbreak'],
  'brigand-maul': ['br_maul_sweep', 'br_maul_sweep_2', 'br_maul_slam', 'br_maul_shove', 'br_maul_grab', 'br_maul_guard', 'br_maul_carry'],
  'brigand-archer': ['br_bow_shoot', 'br_bow_quick', 'br_bow_bash', 'br_bow_guard', 'br_bow_carry', 'br_dodge_b'],
});
/** The clips a brigand type loads. */
export function clipsOf(def) {
  return [...COMMON, ...(OWN[def.id] || [])];
}
// sounds (W-23b: the brigands' own ids in the common bank; levels in src/audio/sfx.js SFX_REC; hurt grunts and the
// arrow's flight / impact are played by src/audio/director.js from 'combat:hit' / 'brigand:arrow')
const SOUND = { draw: ['br_bow_draw', 0], release: ['br_bow_release', 0], guardBreak: ['stance_break', -4], signal: ['br_roar', 0], shout: ['br_shout', 0], death: ['br_death', 0] };
/** W-13e: what differs between the families built on this AI (the brigands' own; orc.js passes the orcs': + `row`,
 * the row actually started — its daylight variant). */
export const FAMILY = Object.freeze({ clipsOf, sound: SOUND, held: Object.freeze({ 'brigand-club.overhead': 'br_club_overhead' }), sfx: null, row: null });

/**
 * The clip files of a type. (W-25: the clip library's own load() now skips loaded names and shares the in-flight
 * fetches — src/anim/clip.js — so a band spawning at once no longer asks the same files again; the W-13d per-library
 * de-duplication that stood here is gone.)
 */
function loadClips(lib, names) {
  lib.load(names).catch((err) => console.warn('brigand: clips not loaded', err));
}

/** AI-only numbers (frames at 60 Hz, metres). */
export const BR_AI = Object.freeze({
  shoutFrames: 60,
  slotSlack: 0.5, //       within this of its ring slot a member stands (faces the hero, sidesteps a little)
  slotSpeed: 1.0, //       × the combat speed on the ring
  stanceRange: 6,
  stanceFaceDeg: 70,
  closeSlack: 0.2,
  creakFrom: 8,
  drawFrom: 0.38, //       the share of the shot's startup at which the arrow is nocked (the string starts to come back)
  aimHeight: 0.62, //      the share of the hero's height the arrow is aimed at
  bowHeight: 1.42, //      the release point above the archer's feet (× height / 1.76)
  bowFwd: 0.55,
  archerSlack: 1.2,
  dodgeFaceDeg: 75, //      the hero's blow must come from within this of the brigand's front (it sees it)
});

export function createAI(enemy, env, fam = FAMILY) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const SH = def.shield || null;
  const RG = def.ranged || null;
  const DG = def.dodge || null;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const lib = enemy.anim?.lib || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const has = (name) => !!(lib && lib.has(name));

  // delayed variants (the cudgel's overhead): S + d, the armour window moves with it
  const delayed = {};
  for (const k in atk) {
    const row = atk[k];
    if (!row.delay) continue;
    const list = [];
    for (let d = 0; d <= row.delay[1]; d++) list.push(d === 0 ? row : Object.freeze({ ...row, S: row.S + d, delayed: d, ...(row.armor ? { armor: Object.freeze({ ...row.armor, to: row.armor.to + d }) } : {}) }));
    delayed[k] = list;
  }
  // the dodge as an action row: no hitbox, the combat's side step with i-frames
  const dodgeRow = DG ? Object.freeze({ S: DG.frames - 4, A: 0, R: 4, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'dodge', iframes: DG.iframes, side: Object.freeze({ dist: DG.dist, to: Math.round(DG.frames * 0.6) }) }) : null;
  const combos = Array.isArray(def.combos) ? def.combos : null;

  const S = {
    move: null,
    lastT: -1,
    next: null,
    forced: null,
    delay: 0,
    froze: false,
    // band
    shoutUntil: -1,
    shouts: 0,
    slot: { x: 0, z: 0, r: 0, angle: 0 },
    onSlot: false,
    // shield
    guardUp: false,
    shieldStance: SH ? SH.stance : 0,
    shieldHitAt: -1e9,
    blocks: 0,
    breaks: 0,
    stance: 0,
    stanceReadyAt: 0,
    stances: 0,
    sideDir: 1,
    // dodge
    dodges: 0,
    dodgeReady: 0,
    dodgeRolled: -1,
    dodgeDir: null,
    // close / grab
    close: 0,
    signals: 0,
    // archer
    shots: 0,
    arrows: 0,
    retreats: 0,
    spot: { x: 0, z: 0 },
    bowDraw: 0,
    nocked: false,
    hvx: 0, //            the hero's ground velocity (m/s), smoothed — the arrow's lead
    hvz: 0,
    hpx: null,
    hpz: 0,
    // misc
    hits: 0,
    armorHits: 0,
    cueCount: 0,
    lastCue: null,
    overlay: null,
    wasFree: false,
    flinchDir: null,
  };

  const brain = createBrain(enemy, env, { pickAttack, kind: def.tokenKind || 'melee' });
  brain.br = S;
  brain.passive = false;
  brain.comboAlways = false;
  brain.dodgeAlways = null;
  const band = joinBand(enemy, enemy.opts?.band || null);
  brain.band = band;
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0, x = f.actor.x, y = f.actor.y + 1.2, z = f.actor.z) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = y;
    CUE.z = z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('brigand:cue', CUE);
    sound(name, x, y, z);
  }
  function sound(name, x, y, z) {
    const s = fam.sound[name];
    // (W-13e: a family's own bank — the orcs' — else the common bank)
    const sfx = (fam.sfx && fam.sfx(ctx, s)) || ctx?.sfx;
    if (!s || !sfx || !sfx.play) return;
    try {
      sfx.play(s[0], x, y, z, s[1]);
    } catch {
      // the bank may not be decoded yet: silent
    }
  }

  if (lib && lib.load) loadClips(lib, fam.clipsOf(def));
  const kit = createKit(enemy);
  enemy.kit = kit;
  // the weapon hold (src/actors/grip.js): the overlay bridge for all, the maul's left fist on its haft
  const hold = anim && Array.isArray(anim.layers) && anim.rig ? createHold(anim, { grip2: def.weapons?.twoHand ? -0.45 : 0 }) : null;
  brain.hold = hold;
  applyLodTier(enemy, ctx);
  const arrows = RG && ctx ? getArrows(ctx) : null;
  if (arrows) arrows.ensureMeshes();

  // ---------------------------------------------------------------------------------------------- the shield
  const SHIELD_COS = SH ? Math.cos(SH.halfDeg * D2R) : 1;
  const GUARD_RES = { kind: 'block', dmg: 0, stance: 0.5, poise: 0, frames: 0 };
  if (SH) {
    f.guard = (attacker, act, row, frame) => {
      if (!f.alive || !S.guardUp || f.act.kind !== 'idle') return null;
      const dx = attacker.actor.x - f.actor.x;
      const dz = attacker.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      if ((dx * Math.sin(f.actor.yaw) + dz * Math.cos(f.actor.yaw)) / d < SHIELD_COS) return null;
      GUARD_RES.dmg = SH.damage;
      GUARD_RES.stance = SH.stanceMult;
      GUARD_RES.poise = 0;
      GUARD_RES.frames = SH.breakFrames;
      GUARD_RES.kind = 'block';
      const breaker = row.breaksGuard || (row.feel && SH.breakFeel.includes(row.feel));
      if (breaker) {
        S.shieldStance -= poiseOf(row.stance || 0);
        S.shieldHitAt = frame;
        if (S.shieldStance <= 0) {
          S.shieldStance = SH.stance;
          GUARD_RES.kind = 'break';
          S.breaks++;
          return GUARD_RES;
        }
      }
      S.blocks++;
      return GUARD_RES;
    };
  }

  // ---------------------------------------------------------------------------------------------- reactions
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    switch (act.kind) {
      case 'attack':
        if (act.row && act.row.move === 'dodge') {
          const c = S.dodgeDir === 'l' ? def.clips.dodgeL : S.dodgeDir === 'r' ? def.clips.dodgeR : def.clips.dodgeB;
          if (c && has(c)) {
            anim.playUpper(null, { fade: 2 });
            anim.play(c, { blend: 2 });
            enemy.base = c;
          }
          return;
        }
        break;
      case 'flinch': {
        const h = brain.target;
        let dir = 'f';
        if (h) {
          const hx = h.actor.x - f.actor.x;
          const hz = h.actor.z - f.actor.z;
          const fwd = hx * Math.sin(f.actor.yaw) + hz * Math.cos(f.actor.yaw);
          const left = hx * Math.cos(f.actor.yaw) - hz * Math.sin(f.actor.yaw);
          if (Math.abs(left) > Math.abs(fwd) * 1.2) dir = left > 0 ? 'l' : 'r';
          else dir = fwd < 0 ? 'b' : 'f';
        }
        const c = def.clips;
        const clip = dir === 'l' ? c.flinchLeft : dir === 'r' ? c.flinchRight : dir === 'b' ? c.flinchBack : c.flinch;
        anim?.playUpper(null, { fade: 3 });
        anim?.playAdditive(clip && has(clip) ? clip : c.flinch, { fade: 2 });
        S.flinchDir = dir;
        return;
      }
      case 'parried':
        anim?.playUpper(null, { fade: 2 });
        if (act.name === 'guardBreak') {
          cue('guardBreak', env.frame ?? 0);
          if (has('bd_shield_guardbreak')) {
            anim.play('bd_shield_guardbreak', { blend: 2 });
            enemy.base = 'bd_shield_guardbreak';
            return;
          }
        }
        break;
      case 'critted': {
        let name = null;
        let ambush = null;
        for (const h of env.heroes()) {
          if (h.act.kind === 'crit' && h.act.target === f) {
            name = h.act.name;
            ambush = h.act.ambush;
          }
        }
        // W-34a: the hedge ambush has its own reaction (the grab, the stab, the collapse)
        // W-34f: the finishers — forced to the knees (finKneel), the knife in the gap (finThrowFinish); the ranger's
        // riposte is a riposte for the victim
        const fin = name === 'finKneel' ? 'fin-kneel-victim' : name === 'finThrowFinish' ? 'fin-throw-victim' : null;
        const clip = ambush === 'hedge' && has('skill-ambushed-hedge') ? 'skill-ambushed-hedge'
          : fin && has(fin) ? fin
            : name === 'riposte' || name === 'finRangerRiposte' || name === 'finKneel' ? def.clips.riposted
              : name === 'backstab' || name === 'finThrowFinish' ? def.clips.backstabbed : null;
        if (clip && has(clip)) {
          anim.playUpper(null, { fade: 3 });
          anim.play(clip, { blend: 4 });
          enemy.base = clip;
          return;
        }
        break;
      }
      case 'dead':
        onAction0(fi, act);
        S.next = null;
        S.move = null;
        S.stance = 0;
        S.nocked = false;
        S.bowDraw = 0;
        if (arrows) arrows.bow(enemy, 0, false);
        cue('death', env.frame ?? 0);
        return;
      default:
        break;
    }
    onAction0(fi, act);
  };

  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed) return;
      if (e.victim === f) {
        S.hits++;
        const a = f.act;
        if (a.kind === 'attack' && a.row && a.row.armor && !e.flinch && !e.guard && a.t <= a.armorTo) {
          S.armorHits++;
          cue('armor', e.frame);
        }
        if (e.guard === 'block' && has('bd_shield_block')) anim.playAdditive('bd_shield_block', { fade: 1 });
      }
    });
  }

  // ---------------------------------------------------------------------------------------------- moves
  function begin(name, row, frame) {
    if (!isFree(f) || !brain.target) return false;
    if (fam.row) row = fam.row(name, row); // (W-13e: the orcs' daylight rows — weaker, slower to recover)
    f.aiTarget = brain.target;
    anim?.playUpper(null, { fade: 3 });
    startAttack(f, row, { name, frame, target: brain.target });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = row.move || name;
    S.lastT = -1;
    S.froze = false;
    S.stance = 0;
    S.shoutUntil = -1;
    return true;
  }
  function startMove(name, frame, o = {}) {
    if (name === 'dodge') return startDodge(frame, o.dir || null);
    if (!atk[name]) return false;
    let row = atk[name];
    let d = 0;
    const dl = delayed[name];
    if (dl) {
      const max = dl.length - 1;
      d = Math.max(0, Math.min(max, o.delay ?? Math.floor(rng().next() * (max + 1)))) | 0;
      row = dl[d];
    }
    if (!begin(name, row, frame)) return false;
    S.delay = d;
    if (atk[name].next) S.next = { name: atk[name].next };
    if (row.arrow) S.shots++;
    return true;
  }
  brain.attack = (name, frame) => startMove(name, frame);
  brain.force = (name, o = {}) => {
    if (brain.state !== 'combat') brain.state = 'combat';
    S.next = null;
    S.forced = { name, o };
    return true;
  };

  /** The weighted pick among the rows that reach; the archer's own choice; the shove by its own condition. */
  function pickAttack(b) {
    if (b.passive || S.stance > 0) return null;
    const r = (b.target?.radius ?? 0.35) + 0.2;
    if (RG) return pickShot(b, r);
    for (const k in atk) {
      const c = atk[k].close;
      if (c && S.close > c.frames && b.dist <= atk[k].reach + r) return k;
    }
    let total = 0;
    for (const k in atk) if (usable(atk[k], b, r)) total += atk[k].weight;
    if (total <= 0) return null;
    let x = rng().next() * total;
    for (const k in atk) {
      const row = atk[k];
      if (!usable(row, b, r)) continue;
      x -= row.weight;
      if (x <= 0) return k;
    }
    return null;
  }
  function usable(row, b, r) {
    if (!(row.weight > 0)) return false;
    if (b.dist > (row.range ?? row.reach) + r) return false;
    if (row.minRange && b.dist < row.minRange) return false;
    return !b.wideBlocked(row);
  }
  /** The archer: the bow bash when cornered, the snap shot when the hero closes in, the aimed shot in its band. */
  function pickShot(b, r) {
    const d = b.dist;
    if (atk.bash && d <= Math.max(RG.bashWithin, atk.bash.reach + r)) return 'bash';
    if (!b.seen) return null;
    if (atk.quick && d >= atk.quick.minRange && d <= atk.quick.range && d < RG.keep[0]) return 'quick';
    if (atk.shoot && d >= atk.shoot.minRange && d <= atk.shoot.range) return 'shoot';
    return null;
  }

  // ---------------------------------------------------------------------------------------------- the dodge
  function startDodge(frame, dir) {
    if (!dodgeRow || !isFree(f)) return false;
    const h = brain.target;
    let sx = 0;
    let sz = 0;
    if (h) {
      const dx = f.actor.x - h.actor.x;
      const dz = f.actor.z - h.actor.z;
      const l = Math.hypot(dx, dz) || 1;
      const ux = dx / l;
      const uz = dz / l;
      const back = def.role === 'archer' || !!DG?.back; // (W-13e: the orcs only hop back)
      const pick = dir || (back ? 'b' : rng().next() < 0.75 ? (rng().next() < 0.5 ? 'l' : 'r') : 'b');
      S.dodgeDir = pick;
      if (pick === 'b') {
        sx = ux;
        sz = uz;
      } else {
        // the character's left in world space is (cos yaw, −sin yaw); face the hero first
        f.actor.yaw = Math.atan2(-ux, -uz);
        const lx = Math.cos(f.actor.yaw);
        const lz = -Math.sin(f.actor.yaw);
        const s = pick === 'l' ? 1 : -1;
        sx = lx * s;
        sz = lz * s;
      }
    } else S.dodgeDir = 'b';
    f.aiTarget = h || null;
    anim?.playUpper(null, { fade: 2 });
    startAttack(f, dodgeRow, { name: 'dodge', frame, target: h || null, sideX: sx, sideZ: sz });
    brain.attacking = false;
    S.move = 'dodge';
    S.lastT = -1;
    S.dodges++;
    S.dodgeReady = frame + DG.frames + DG.cooldown;
    cue('dodge', frame, S.dodgeDir === 'l' ? 1 : S.dodgeDir === 'r' ? -1 : 0);
    return true;
  }
  /** A hero's blow in its startup, in front of this one and within reach: one roll per blow. */
  function stepDodge(frame) {
    if (!DG || (brain.passive && brain.dodgeAlways !== true) || !isFree(f) || frame < S.dodgeReady || brain.state !== 'combat') return;
    const h = brain.target;
    const a = h && h.act;
    if (!a || a.kind !== 'attack' || a.t >= a.S || S.dodgeRolled === a.start) return;
    if (brain.dist > DG.within) return;
    // it sees the blow coming (it faces the hero)
    if (Math.abs(brain.angle) > BR_AI.dodgeFaceDeg * D2R) return;
    S.dodgeRolled = a.start;
    const p = brain.dodgeAlways === true ? 1 : brain.dodgeAlways === false ? 0 : DG.chance;
    if (!(rng().next() < p)) return;
    startDodge(frame, null);
  }

  // ---------------------------------------------------------------------------------------------- per-move ticks
  function clipMark(name, mark, fallback) {
    const j = lib && lib.json ? lib.json.get(name) : null;
    const v = j && j.marks ? j.marks[mark] : undefined;
    return typeof v === 'number' ? v : fallback;
  }
  const CLIP_OF = fam.held;
  const AIM = { x: 0, y: 0, z: 0 };
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      if (S.move) {
        if (f.act.kind !== 'idle') S.next = null;
        S.move = null;
      }
      S.nocked = false;
      S.bowDraw = Math.max(0, S.bowDraw - 0.15);
      return;
    }
    const t = a.t;
    const first = t !== S.lastT;
    const at = (k) => first && t === k;
    S.lastT = t;
    const row = a.row;
    if (S.delay > 0 && atk[S.move] && atk[S.move].delay) {
      const base = atk[S.move];
      const hold0 = clipMark(CLIP_OF[`${def.id}.${S.move}`], 'holdEnd', base.S - 8) - 1;
      if (!S.froze && t >= hold0) {
        S.froze = true;
        anim?.freeze(S.delay);
        if (S.delay >= BR_AI.creakFrom) cue('hold', frame, S.delay);
      }
    }
    if (typeof row.signal === 'number' && row.parry === false && at(row.signal)) {
      S.signals++;
      cue('signal', frame);
      const p = ctx?.feel?.particles;
      if (p) {
        p.now = frame + 1;
        const st = arrows ? arrows.bows.get(enemy) : null;
        if (row.arrow && st && st.headY) p.burst('spark', st.headX, st.headY, st.headZ, 0, 0.4, 0, 0);
        else p.burst('spark', f.actor.x + Math.sin(f.actor.yaw) * 0.5, f.actor.y + 1.3, f.actor.z + Math.cos(f.actor.yaw) * 0.5, 0, 0.5, 0, 0);
      }
    }
    if (row.arrow) {
      const nockAt = Math.round(a.S * BR_AI.drawFrom);
      S.nocked = t >= Math.round(a.S * 0.25) && t < a.S;
      S.bowDraw = t < nockAt ? 0 : t < a.S ? Math.min(1, (t - nockAt) / Math.max(1, a.S - 6 - nockAt)) : Math.max(0, 1 - (t - a.S) / 4);
      if (at(nockAt)) cue('draw', frame);
      if (at(a.S)) release(row, frame);
    }
  }
  /** The arrow leaves the bow: aimed at the hero's chest, `lead` × his velocity × the flight time ahead. */
  function release(row, frame) {
    const h = brain.target || env.heroes()[0];
    if (!h || !arrows) return;
    const k = (def.height ?? 1.76) / 1.76;
    const yaw = f.actor.yaw;
    const x0 = f.actor.x + Math.sin(yaw) * BR_AI.bowFwd;
    const y0 = f.actor.y + BR_AI.bowHeight * k;
    const z0 = f.actor.z + Math.cos(yaw) * BR_AI.bowFwd;
    AIM.x = h.actor.x;
    AIM.y = h.actor.y + (h.height ?? 1.85) * BR_AI.aimHeight;
    AIM.z = h.actor.z;
    const dist = Math.hypot(AIM.x - x0, AIM.z - z0);
    const tf = dist / RG.speed;
    const lead = (row.base || row) === atk.quick ? RG.lead * 0.5 : RG.lead;
    AIM.x += S.hvx * tf * lead;
    AIM.z += S.hvz * tf * lead;
    const dx = AIM.x - x0;
    const dz = AIM.z - z0;
    const dh = Math.hypot(dx, dz) || 1;
    // the vertical speed that meets the aim height under gravity at time tf
    const vy = (AIM.y - y0) / tf + 0.5 * RG.gravity * tf;
    arrows.fire({ owner: f, row, x: x0, y: y0, z: z0, vx: (dx / dh) * RG.speed, vy, vz: (dz / dh) * RG.speed, gravity: RG.gravity, radius: RG.radius, maxFlight: RG.maxFlight, frame });
    S.arrows++;
    cue('release', frame);
  }

  // ---------------------------------------------------------------------------------------------- band, stance, close
  // the alarm: the first notice of this member raises the band (the brain's own detection calls brain.alert)
  const alert0 = brain.alert;
  brain.alert = (frame, fromGroup = false) => {
    const was = brain.state;
    alert0(frame, fromGroup);
    if (was !== 'idle' || brain.state !== 'alert') return;
    if (band.raise(enemy, frame)) shout(frame);
  };
  function shout(frame) {
    S.shoutUntil = frame + BR_AI.shoutFrames;
    S.shouts++;
    cue('shout', frame);
  }

  function stepStance(frame) {
    const SG = def.stanceGuard;
    if (!SG) return;
    const t = brain.target;
    if (S.stance > 0) {
      S.stance--;
      if (!t || !isFree(f)) {
        S.stance = 0;
        return;
      }
      const dx = f.actor.x - t.actor.x;
      const dz = f.actor.z - t.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      enemy.want.vx = (dz / d) * S.sideDir * SG.sidestep;
      enemy.want.vz = (-dx / d) * S.sideDir * SG.sidestep;
      brain.face(t);
      return;
    }
    if (!t || !isFree(f) || frame < S.stanceReadyAt || brain.state !== 'combat' || brain.passive) return;
    const charging = t.act && t.act.kind === 'attack' && t.act.charging;
    if (!charging) return;
    if (brain.dist > BR_AI.stanceRange || Math.abs(brain.angle) > BR_AI.stanceFaceDeg * D2R) return;
    S.stance = Math.round(SG.frames[0] + rng().next() * (SG.frames[1] - SG.frames[0]));
    S.stanceReadyAt = frame + S.stance + SG.cooldown;
    S.sideDir = rng().next() < 0.5 ? -1 : 1;
    S.stances++;
    cue('stance', frame);
  }

  function stepClose() {
    let c = null;
    for (const k in atk) if (atk[k].close) c = atk[k].close;
    if (!c) return;
    const t = brain.target;
    if (!t || !t.alive || brain.state !== 'combat') {
      S.close = 0;
      return;
    }
    const d = Math.hypot(t.actor.x - f.actor.x, t.actor.z - f.actor.z);
    S.close = d <= c.within + (t.radius ?? 0.35) + BR_AI.closeSlack ? S.close + 1 : 0;
  }

  function queueCombo() {
    if (!combos || !brain.target) return;
    const d = Math.hypot(brain.target.actor.x - f.actor.x, brain.target.actor.z - f.actor.z);
    for (const c of combos) {
      if (c.from !== S.move || d > c.within || !atk[c.to] || brain.wideBlocked(atk[c.to])) continue;
      if (brain.comboAlways || rng().next() < c.p) S.next = { name: c.to };
      return;
    }
  }

  /** Where the token-less member goes: the band's ring slot (melee) or the archer's spot; facing the hero. */
  function stepPlace() {
    const h = brain.target;
    if (!h || brain.state !== 'combat' || !isFree(f) || brain.passive || S.stance > 0 || brain.queued) return;
    const move = def.move;
    if (RG) {
      // the archer: its band spot at the keep distance; inside `flee` it backs away from the hero first
      const keep = Math.max(RG.keep[0], Math.min(RG.keep[1], brain.dist));
      const want = brain.dist < RG.flee ? RG.keep[0] : keep < RG.keep[0] + 1 ? RG.keep[0] + 1 : keep;
      band.archerSpot(enemy, h, want, S.spot);
      let dx = S.spot.x - f.actor.x;
      let dz = S.spot.z - f.actor.z;
      if (brain.dist < RG.flee) {
        // straight away from the hero, a little to the side of the spot
        const ax = f.actor.x - h.actor.x;
        const az = f.actor.z - h.actor.z;
        const al = Math.hypot(ax, az) || 1;
        dx = (ax / al) * 2 + dx * 0.3;
        dz = (az / al) * 2 + dz * 0.3;
        S.retreats++;
      }
      const l = Math.hypot(dx, dz);
      if (brain.attacking) return;
      if (l > BR_AI.archerSlack || brain.dist < RG.flee) {
        const v = brain.dist < RG.flee ? move.combat * 1.15 : l > 6 ? move.charge * 0.8 : move.combat;
        enemy.want.vx = (dx / (l || 1)) * v;
        enemy.want.vz = (dz / (l || 1)) * v;
      } else {
        enemy.want.vx = 0;
        enemy.want.vz = 0;
      }
      brain.face(h);
      return;
    }
    if (brain.token) return; // the token holder: the brain's approach
    band.slot(enemy, h, env.frame ?? 0, S.slot);
    const dx = S.slot.x - f.actor.x;
    const dz = S.slot.z - f.actor.z;
    const l = Math.hypot(dx, dz);
    S.onSlot = l <= BR_AI.slotSlack;
    if (!S.onSlot) {
      // round the hero rather than through him: the tangential part first when the slot is on his far side
      let mx = dx / l;
      let mz = dz / l;
      const rx = f.actor.x - h.actor.x;
      const rz = f.actor.z - h.actor.z;
      const rl = Math.hypot(rx, rz) || 1;
      const inward = -(mx * rx + mz * rz) / rl;
      if (inward > 0.3 && rl < S.slot.r + 1.5) {
        const tx = -rz / rl;
        const tz = rx / rl;
        const s = tx * dx + tz * dz >= 0 ? 1 : -1;
        mx = tx * s * 0.9 + (rx / rl) * 0.3;
        mz = tz * s * 0.9 + (rz / rl) * 0.3;
      }
      const v = l > 6 ? move.charge * 0.75 : move.combat * BR_AI.slotSpeed * Math.min(1, l);
      enemy.want.vx = mx * v;
      enemy.want.vz = mz * v;
    } else {
      enemy.want.vx = 0;
      enemy.want.vz = 0;
    }
    brain.face(h);
  }

  // ---------------------------------------------------------------------------------------------- the step
  function trackHero() {
    const h = brain.target;
    if (!RG || !h) return;
    if (S.hpx !== null) {
      const vx = Math.max(-8, Math.min(8, (h.actor.x - S.hpx) * 60));
      const vz = Math.max(-8, Math.min(8, (h.actor.z - S.hpz) * 60));
      S.hvx += (vx - S.hvx) * 0.25;
      S.hvz += (vz - S.hvz) * 0.25;
    }
    S.hpx = h.actor.x;
    S.hpz = h.actor.z;
  }

  const step0 = brain.step;
  brain.step = (frame) => {
    if (arrows) arrows.step(frame, env.heroes(), f.world?.resolver || null, env.phys);
    trackHero();
    if (!f.alive) {
      step0(frame);
      S.guardUp = false;
      return;
    }
    if (isFree(f) && (S.forced || S.next)) {
      brain.target = brain.target || env.heroes()[0] || null;
      if (S.forced) {
        const q = S.forced;
        S.forced = null;
        startMove(q.name, frame, q.o);
      } else {
        const n = S.next;
        S.next = null;
        startMove(n.name, frame, n);
      }
    }
    stepDodge(frame);
    step0(frame);
    if (!isFree(f) && f.act.kind === 'attack') {
      const a = f.act;
      if (a.t === a.endT - 1 && !S.next && brain.target) queueCombo();
    }
    if (brain.passive) {
      enemy.want.vx = enemy.want.vz = 0;
      enemy.want.turn = false;
      if (brain.target && isFree(f) && !brain.stand) brain.face(brain.target);
    } else stepPlace();
    stepClose();
    stepStance(frame);
    tickMove(frame);
    if (arrows) arrows.bow(enemy, S.bowDraw, S.nocked);
    S.guardUp = !!SH && f.act.kind === 'idle' && (brain.state === 'combat' || brain.state === 'alert' || brain.state === 'return');
    if (SH && S.shieldStance < SH.stance && frame - S.shieldHitAt >= SH.regenAfter) S.shieldStance = SH.stance;
    // the free overlay: the shout, the braced stance, the guard in a fight, the carry out of it
    const fight = brain.state === 'combat' || brain.state === 'alert';
    const free = f.act.kind === 'idle';
    if (anim && free) {
      const C = def.clips;
      const shouting = frame < S.shoutUntil && C.shout;
      const want = shouting ? C.shout : S.stance > 0 && C.stance ? C.stance : fight ? C.guard || null : C.carry || (SH ? 'bd_shield_carry' : null);
      const up = anim.upper;
      const cur = up && up.clip && up.target !== 0 ? up.clip.name : null;
      if (want !== cur && (want === null || has(want))) {
        const bridge = want !== null && hold && (!S.wasFree || cur !== null);
        if (bridge) hold.bridge(want === C.shout ? 6 : 10);
        anim.playUpper(want, { fade: bridge ? 1 : 8 });
      }
      S.overlay = want;
    }
    S.wasFree = free;
  };

  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (hold) {
      hold.keepLast();
      // the maul's left fist on the haft whenever it holds the maul in both hands (not in the grab: the left hand lunges)
      hold.grip.on = !!def.weapons?.twoHand && f.alive && !['dead', 'critted', 'knockdown'].includes(f.act.kind) && !(f.act.kind === 'attack' && f.act.name === 'grab') && (brain.state === 'combat' || brain.state === 'alert' || f.act.kind === 'attack');
    }
    stepAnim0(frame);
  };

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    kit.dispose?.();
    if (hold) hold.dispose();
    if (arrows) arrows.forget(enemy);
    leaveBand(enemy, band);
    dispose0();
  };
  return brain;
}
