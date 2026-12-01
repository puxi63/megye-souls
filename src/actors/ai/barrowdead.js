// The barrow-dead family's AI (TERV 6.1–6.3; W-13a builds it with the shield barrow-dead, W-13b adds the two-handed one
// and the barrow guard). Data: src/data/enemies/barrowdead-*.js. It stands on the shared brain (brain.js): perception,
// alert, attack tokens, approach, circling in the open and LINING UP in a `corridor` zone (3 m gaps, no overtaking) are
// the brain's; this module adds what is the barrow-dead's own:
//   moves      the rows of the sheet (weighted by `weight` among the rows that reach), with their extras:
//              #2 chain1 → chain2 on the very step the first cut ends; #3 overhead held 0–24 f at its peak (the clip
//              freezes, a bone creak); #5 the blade scrapes the floor (sound + sparks from the tip); #6 the grab's
//              light signal from f18 (the eye sockets flare, a cold light on the left hand) and the cold on a hit
//              ('combat:status'); combos 2 → 4 (the hero blocked the chain) and 5 → 4 (the hero still close).
//   shield     fighter.guard (src/combat/resolve.js hook): from the front (±60°) while not attacking it blocks the
//              hero's light blows (damage 0, stance × 0.5, no flinch); heavy / charged / guard-counter /
//              shield-breaker blows eat the shield's own stance (30) — at 0 the guard BREAKS: 60 f open, riposte-able
//              (a 'parried' reaction named 'guardBreak'). The block recoil and the guard break have their own clips.
//   #8 stance  while the hero charges a blow in front of it: 60–120 f braced behind the raised shield, sidestepping.
//   #7 ambush  spawned with mode 'ambush' (sandbox: `&dummy=ambush`) it sits slumped among the dead; the skull turns
//              to the hero 2 s before it rises (24 f), then #1.
//   sunlight   ctx.sunlight = { at(x, y, z) → 0…1 } (the light shafts of W-16 / the day of W-12 provide it; `&sunband=`
//              puts a test band into the sandbox): in the light it trembles and sheds cold dust; 240 f of light and it
//              falls apart (the exposure fades again out of the light).
//   feel       reactions: a 2-direction flinch (front / back), the stance break on one knee, the riposte / backstab
//              victims, the death (the bones fold into the shroud, the gold circlet rolls away for 1.2 s, a dust ring,
//              the shroud stays on the ground). Sounds from the family's bank (assets/audio/sfx/barrowdead): bone rattle
//              on every step, a ring chime on every 4th, the scrape, the creak, the guard break, the collapse.
// Every cue also goes out on the bus as 'barrowdead:cue' { id, cue, frame, x, y, z, value } (QA, later sound work).
//
// W-13b — the two-handed barrow-dead (TERV 6.2) and the barrow guard (6.3) on the same module; what the data asks for:
//   generic    any row with `delay` is held at its clip's peak (bone creak, whoosh 6 f before the release); `next`
//              chains a row into the following one on the very step it ends (#9 the guard's three cuts); `clip`
//              plays another type's clip (the guard's 6.1 rows); `range` / `minRange` set the AI's distance for a
//              row (the 4 m rushes); `armor` is the combat's hyper armour (src/combat/poise.js); `signal` lights the
//              eyes and the weapon / shield hand from that frame (unparryable moves, D-20); `combos` as a list
//              { from, to, within, p } (the 2h: 1 → 3, 4 → 2, 6 → 1 — the wide spin only where the wall filter allows).
//   #2 slam    the blade's hit within `near.dist` of the impact point knocks down; one frame after the active phase
//              the shockwave (`shockwave`): resolver.areaHit on every hero on the ground within 1.5 m of the impact
//              (not the one the blade hit), knocked down within 1 m; camera trauma 0.6 within 4 m, a dust ring.
//   #6 kick    started by its own condition: the hero within `close.within` m for longer than `close.frames`.
//   furrow     a furrow mark is left on the floor every `furrow.every` m while the 2h's sword point touches it (own
//              instanced pool, one draw call) — W-13c: the #4 upswing's scraping wind-up, the #2 slam's gash.
//
// W-13c — the weapon hold: the free upper-body overlay is the GUARD in a fight (combat / alert / return: the shield
// up and the sword low; the 2h's two-handed guard, point forward-down) and the CARRY out of it (`clips.carry`: the
// sword low at the side, the shield at the side; the 2h's blade on the shoulder, or at walk pace dragged one-handed, `clips.drag`). Every move starts and ends in the
// guard. src/actors/grip.js (the last animator layer): the 2h's left fist is solved onto the long grip on every frame
// but dead / critted / knocked down / dragging, and the upper body bridges over overlay switches and back from an action.
//   #11        the guard braced in its shield stance (#8 — the guard also braces now and then while it waits without
//   counter    a token, `stanceGuard.idle`): when the hero's HEAVY blow from the front is 8 f from its contact, with
//              25 % the shield tips forward (the 8 f counter action) — the blow is turned aside (resolve.js guard
//              kind 'counter': the hero is open for 60 f, reaction 'countered') and #1 follows at once.
//
// QA / debug: brain.bd (the state), brain.force(move, { delay }) starts a move in its next free step,
// brain.passive = true (only forced moves; brain.stand = true: it does not even turn), brain.sunlight(level | null)
// overrides the light at its spot; brain.comboAlways = true (every combo's chance is 1), brain.counterAlways = true
// (the counter's chance is 1; false: never), brain.idleStance = false (the guard braces only when the hero charges).
import { attackClipOf } from '../actor.js';
import { isFree, startAttack, startDeath } from '../../combat/actions.js';
import { poiseOf } from '../../data/frames.js';
import { charLodTier } from '../../data/quality/charlod.js';
import { createHold } from '../grip.js';
import { createBrain } from './brain.js';

const D2R = Math.PI / 180;
/** W-13c: the actions in which the 2h lets go with its left hand (the body goes limp / is thrown). */
const GRIP_OFF = new Set(['dead', 'critted', 'knockdown']);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The family's clips (assets/anims/humanoid27): the attack clips name their row, the rest are played here. */
export const BD_CLIPS = Object.freeze([
  'bd_shield_slash', 'bd_shield_chain_1', 'bd_shield_chain_2', 'bd_shield_overhead', 'bd_shield_bash', 'bd_shield_drag', 'bd_shield_grab',
  'bd_shield_guard', 'bd_shield_carry', 'bd_shield_stance', 'bd_shield_block', 'bd_shield_guardbreak', 'bd_shield_dormant', 'bd_shield_rise',
  'bd_common_flinch_f', 'bd_common_flinch_b', 'bd_common_flinch_l', 'bd_common_flinch_r', 'bd_common_broken', 'bd_common_riposted', 'bd_common_backstabbed', 'bd_common_death', 'bd_common_crumble',
]);
/** W-13b: the two-handed barrow-dead's own clips (+ the bd_common_* of BD_CLIPS). */
export const BD_2H_CLIPS = Object.freeze(['bd_2h_diagonal', 'bd_2h_slam', 'bd_2h_spin', 'bd_2h_upswing', 'bd_2h_thrust', 'bd_2h_kick', 'bd_2h_guard', 'bd_2h_carry', 'bd_2h_drag']);
/** W-13b: the barrow guard's own clips (+ every BD_CLIPS clip: it plays the shield type's moves and guard poses). */
export const BD_GUARD_CLIPS = Object.freeze(['bd_guard_trio_1', 'bd_guard_trio_2', 'bd_guard_trio_3', 'bd_guard_rush', 'bd_guard_counter']);
const BD_COMMON = BD_CLIPS.filter((n) => n.startsWith('bd_common_'));
/** The clips a barrow-dead type loads. */
export function clipsOf(def) {
  if (def.id === 'barrowdead-2h') return [...BD_COMMON, ...BD_2H_CLIPS];
  if (def.id === 'barrowdead-guard') return [...BD_CLIPS, ...BD_GUARD_CLIPS];
  return BD_CLIPS;
}

/** AI-only numbers (frames at 60 Hz, metres). */
export const BD_AI = Object.freeze({
  creakFrom: 8, //      a delay of at least this many frames gets the bone-creak cue
  sparkEvery: 3, //     sparks from the dragged blade every n frames
  dragPace: 1.25, //    W-13c: the 2h drags its sword out of a fight up to this × its walk speed (faster: shouldered)
  sunPoll: 4, //        the light is sampled every n steps
  sunOn: 0.5, //        light level that counts as "in the shaft"
  sunDecay: 0.5, //     exposure frames lost per frame out of the light
  sunDustEvery: 15, //  a puff of cold dust while it burns
  stanceRange: 6, //    #8 answers a charge within this distance, in front (±70°)
  stanceFaceDeg: 70,
  wakeHear: 2.5, //     a dormant one also wakes when the hero comes this close (any direction)
  eyeRise: 5,
  eyeFall: 12,
  shroudKeep: 8, //     shrouds left on the ground at most (the oldest goes)
  // W-13b
  glowRise: 0.2, //     the weapon / hand glow of a signal: per frame up, down
  glowFall: 0.1,
  closeSlack: 0.2, //   #6: "within 1.2 m" = centre distance ≤ within + the hero's radius + this (the attack rule)
  counterFace: 0.5, //  #11: cos of the front cone (±60°) the heavy blow must come from
});

/** Shrouds left behind by the dead (module-wide: they outlive their actor). */
const SHROUDS = [];

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const atk = def.attacks;
  const SH = def.shield || null;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const lib = enemy.anim?.lib || null;
  const anim = enemy.anim || null;
  const rng = () => enemy.rng || env.rng;
  const has = (name) => !!(lib && lib.has(name));

  // the delayed variants of every row with `delay` (the shield type's #3, the 2h's #4; same name → same clip; made
  // once, the step allocates nothing). A hyper armour window stays on the wind-up (it moves with the delay).
  const delayed = {};
  for (const k in atk) {
    const row = atk[k];
    if (!row.delay) continue;
    const list = [];
    for (let d = 0; d <= row.delay[1]; d++) list.push(d === 0 ? row : Object.freeze({ ...row, S: row.S + d, delayed: d, ...(row.armor ? { armor: Object.freeze({ ...row.armor, to: row.armor.to + d }) } : {}) }));
    delayed[k] = list;
  }
  // #2's knock-down variant of a row with `near` (swapped in while the target stands close to the impact point)
  const nearRows = {};
  for (const k in atk) if (atk[k].near) nearRows[k] = Object.freeze({ ...atk[k], react: atk[k].near.react });
  // #2's shockwave as a row (resolver.areaHit), its knock-down variant within `knockdown` m
  const SW = def.shockwave || null;
  const shockRow = SW ? Object.freeze({ dmg: SW.dmg, poise: SW.poise, staminaDmg: SW.staminaDmg, type: SW.type, knock: 'heavy', unblockable: true, shock: true }) : null;
  const shockNear = SW ? Object.freeze({ ...shockRow, poise: 100, react: 'knockdown' }) : null; // the slam's own poise within 1 m
  // #7 rising as an action without a hitbox (A = 0)
  const riseRow = def.rise ? Object.freeze({ S: def.rise.frames, A: 0, R: 0, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'rise' }) : null;
  // #11 the counter as an action without a hitbox: `frames` of tipping the shield + 4 f held (the blow's contact
  // lands while it runs)
  const CT = def.counter || null;
  const counterRow = CT ? Object.freeze({ S: CT.frames, A: 0, R: 4, dmg: 0, poise: 0, reach: 0, track: 8, parry: false, noHit: true, move: 'counter' }) : null;
  const combos = Array.isArray(def.combos) ? def.combos : null;

  const S = {
    move: null, //        the running move's name
    lastT: -1,
    next: null, //        a queued follow-up { name, delay }
    forced: null,
    delay: 0,
    froze: false,
    // shield
    guardUp: false,
    shieldStance: SH ? SH.stance : 0,
    shieldHitAt: -1e9,
    blocks: 0,
    breaks: 0,
    // #8
    stance: 0, //         frames left of the braced shield stance
    stanceReadyAt: 0,
    stances: 0,
    sideDir: 1,
    // #7
    dormant: enemy.opts?.mode === 'ambush' && !!def.rise,
    waking: -1, //        frames left of the skull's turn before it rises
    rises: 0,
    // sunlight
    sunLevel: 0,
    sunOverride: null,
    sun: 0, //            exposure frames
    sunDeath: false,
    // fx levels
    eye: 0,
    eyeTarget: 0,
    handGlow: 0,
    deadAt: -1,
    crit: null, //        'riposte' | 'backstab' while held by a critical
    steps: 0,
    cueCount: 0,
    lastCue: null,
    lastBlockFrame: -1,
    hits: 0,
    // W-13b
    bladeGlow: 0, //      the weapon's glow of an unparryable blow's signal (#2)
    glow: 0, //           which glow the running move's signal lights: 1 hand / shield, 2 blade
    close: 0, //          #6: frames the hero has stayed close
    nearSwap: false, //   #2: the knock-down row is in
    shocks: 0,
    shockHits: 0,
    lastImpact: null, //  #2: { x, y, z, frame }
    counterTarget: null, // #11: the hero whose heavy blow it tips the shield into
    counterRolled: -1, // #11: the hero action start it already rolled for
    counters: 0,
    countered: 0,
    armorHits: 0, //      hits absorbed by hyper armour (no flinch)
    furrows: 0,
    carry: false, //      W-13c: the free overlay is the out-of-fight carry (not the guard)
    overlay: null, //     W-13c: the free overlay clip wanted last step
    wasFree: false, //    W-13c: free (idle action) last step
    drag: false, //       W-13c: the 2h's slow-patrol drag overlay is on (one hand, the point on the floor)
    sparks: 0, //         W-13c: spark bursts of the dragged point
  };

  const brain = createBrain(enemy, env, { pickAttack });
  brain.bd = S;
  brain.passive = false;
  brain.comboAlways = false;
  brain.counterAlways = null;
  brain.idleStance = true;
  brain.elite = def.elite || null;
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, frame, value = 0, x = f.actor.x, y = f.actor.y + 1.0, z = f.actor.z) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = x;
    CUE.y = y;
    CUE.z = z;
    CUE.value = value;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('barrowdead:cue', CUE);
    sound.play(name, x, y, z, value);
  }

  if (lib && lib.load) lib.load(clipsOf(def)).catch((err) => console.warn('barrowdead: clips not loaded', err));
  // W-13c: the weapon hold (src/actors/grip.js): the overlay bridge for every type, the two-hand grip for the 2h
  const hold = anim && Array.isArray(anim.layers) && anim.rig ? createHold(anim, { grip2: enemy.character?.meta?.grip2 || 0 }) : null;
  brain.hold = hold;
  installSunband(ctx);
  const fx = createFx(enemy, def);
  const sound = createSound(ctx, def);
  applyLodTier(enemy, ctx);
  applyMaterialTier(enemy, ctx);

  // ---------------------------------------------------------------------------------------------- the shield
  const SHIELD_COS = SH ? Math.cos(SH.halfDeg * D2R) : 1;
  const GUARD_RES = { kind: 'block', dmg: 0, stance: 0.5, poise: 0, frames: 0 };
  const COUNTER_RES = { kind: 'counter', dmg: 0, stance: 0, poise: 0, frames: CT ? CT.open : 0, react: CT ? CT.react : null };
  if (SH) {
    /** resolve.js hook: the hero's blow against the raised shield (null: it lands). */
    f.guard = (attacker, act, row, frame) => {
      if (!f.alive) return null;
      // #11: the shield tipped forward into the heavy blow it was waiting for
      if (CT && f.act.kind === 'attack' && f.act.name === 'counter' && attacker === S.counterTarget && row.feel === 'heavy') {
        const cx = attacker.actor.x - f.actor.x;
        const cz = attacker.actor.z - f.actor.z;
        const cd = Math.hypot(cx, cz) || 1;
        if ((cx * Math.sin(f.actor.yaw) + cz * Math.cos(f.actor.yaw)) / cd >= BD_AI.counterFace) {
          S.countered++;
          S.counterTarget = null;
          S.next = { name: CT.then };
          cue('countered', frame);
          return COUNTER_RES;
        }
      }
      if (!S.guardUp || f.act.kind !== 'idle') return null;
      const dx = attacker.actor.x - f.actor.x;
      const dz = attacker.actor.z - f.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      if ((dx * Math.sin(f.actor.yaw) + dz * Math.cos(f.actor.yaw)) / d < SHIELD_COS) return null; // not from the front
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
      case 'attack': {
        // a row that plays another type's clip (the guard's 6.1 moves) or the counter: the clip by name
        const clip = act.row && act.row.move === 'counter' ? 'bd_guard_counter' : act.row && act.row.clip;
        if (clip && has(clip)) {
          anim.playUpper(null, { fade: 3 });
          anim.play(clip, { blend: act.row.move === 'counter' ? 2 : 3 });
          enemy.base = clip;
          return;
        }
        break;
      }
      case 'flinch': {
        // W-10b: 4 directions (K-29; TERV 4.6 asked for front / back at least): where the nearest hero stands
        const h = nearestHero();
        let back = false;
        let dir = 'f';
        if (h) {
          const hx = h.actor.x - f.actor.x;
          const hz = h.actor.z - f.actor.z;
          const fwd = hx * Math.sin(f.actor.yaw) + hz * Math.cos(f.actor.yaw);
          const left = hx * Math.cos(f.actor.yaw) - hz * Math.sin(f.actor.yaw); // character +x = its left
          back = fwd < 0;
          if (Math.abs(left) > Math.abs(fwd) * 1.2) dir = left > 0 ? 'l' : 'r';
          else dir = back ? 'b' : 'f';
        }
        const clip = dir === 'l' ? def.clips.flinchLeft : dir === 'r' ? def.clips.flinchRight : back ? def.clips.flinchBack : def.clips.flinch;
        anim?.playUpper(null, { fade: 3 });
        anim?.playAdditive(clip && has(clip) ? clip : back ? def.clips.flinchBack : def.clips.flinch, { fade: 2 });
        S.flinchBack = back;
        S.flinchDir = dir;
        return;
      }
      case 'parried':
        anim?.playUpper(null, { fade: 2 });
        if (act.name === 'guardBreak' && has('bd_shield_guardbreak')) {
          anim.play('bd_shield_guardbreak', { blend: 2 });
          enemy.base = 'bd_shield_guardbreak';
          cue('guardBreak', env.frame ?? 0);
        }
        return;
      case 'critted': {
        // the victim's clip by the hero's critical (startCrit sets the attacker's action first)
        let name = null;
        for (const h of env.heroes()) if (h.act.kind === 'crit' && h.act.target === f) name = h.act.name;
        S.crit = name;
        const clip = name === 'riposte' ? 'bd_common_riposted' : name === 'backstab' ? 'bd_common_backstabbed' : null;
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
        if (S.sunDeath && has('bd_common_crumble')) {
          // the sunlight's own crumble (no blow: no physical fall)
          enemy.fallPending = false;
          if (anim) anim.footIKOff = false;
          anim.play('bd_common_crumble', { blend: 4 });
          enemy.base = 'bd_common_crumble';
        }
        S.deadAt = env.frame ?? 0;
        S.next = null;
        S.move = null;
        S.stance = 0;
        fx.die(S.deadAt);
        cue(S.sunDeath ? 'crumble' : 'collapse', S.deadAt);
        return;
      default:
        break;
    }
    onAction0(fi, act);
  };

  // hits on this one: the block recoil; its own hits: the cold of the grab
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed) return;
      if (e.victim === f) {
        S.hits++;
        // hyper armour took the blow (the startup goes on): a dull bone knock
        const a = f.act;
        if (a.kind === 'attack' && a.row && a.row.armor && !e.flinch && !e.guard && a.t <= a.armorTo && a.armorPool < a.row.armor.poise) {
          S.armorHits++;
          cue('armor', e.frame);
        }
        if (e.guard === 'block' && has('bd_shield_block')) {
          anim.playAdditive('bd_shield_block', { fade: 1 });
          S.lastBlockFrame = e.frame;
        }
        // a dormant one wakes at once when struck
        if (S.dormant) wake(e.frame, true);
        return;
      }
      if (e.attacker === f && e.row && e.row.cold && e.victim.team === 'player') {
        bus.emit('combat:status', { frame: e.frame, id: e.victim.id, player: e.victim.player, kind: 'cold', amount: e.row.cold, source: enemy.id });
      }
    });
  }

  function nearestHero() {
    let best = null;
    let bd = Infinity;
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------- moves
  function begin(name, row, frame) {
    if (!isFree(f) || !brain.target) return false;
    f.aiTarget = brain.target;
    anim?.playUpper(null, { fade: 3 }); // the guard overlay off: the move's clip owns the body
    startAttack(f, row, { name, frame, target: brain.target });
    brain.attacking = true;
    brain.attackName = name;
    brain.stats.attacks++;
    S.move = row.move || name;
    S.lastT = -1;
    S.froze = false;
    S.stance = 0;
    return true;
  }

  function startMove(name, frame, o = {}) {
    if (!atk[name] && name !== 'rise' && name !== 'counter') return false;
    switch (name) {
      case 'counter': {
        if (!counterRow || !isFree(f)) return false;
        f.aiTarget = brain.target;
        startAttack(f, counterRow, { name: 'counter', frame, target: brain.target });
        brain.attacking = true;
        brain.attackName = 'counter';
        S.move = 'counter';
        S.lastT = -1;
        S.stance = 0;
        S.counters++;
        cue('counter', frame);
        return true;
      }
      case 'rise': {
        if (!riseRow || !isFree(f)) return false;
        f.aiTarget = brain.target;
        startAttack(f, riseRow, { name: 'rise', frame, target: brain.target });
        S.move = 'rise';
        S.lastT = -1;
        S.dormant = false;
        S.rises++;
        anim?.playUpper(null, { fade: 1 });
        anim?.lookAt(null);
        if (has('bd_shield_rise')) {
          anim.play('bd_shield_rise', { blend: 1 });
          enemy.base = 'bd_shield_rise';
        }
        S.next = { name: def.rise.then };
        cue('rise', frame);
        return true;
      }
      default: {
        // a delayed row: one of its variants (o.delay or random); a chain: its follow-up starts on the very step
        // this one ends (`next`; the shield type's #2 chain1 → chain2)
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
        S.nearSwap = false;
        const nx = atk[name].next || (name === 'chain1' && atk.chain2 ? 'chain2' : null);
        if (nx) S.next = { name: nx };
        return true;
      }
    }
  }
  /** The brain's attack call (it holds a token and picked a row): through the move starter (variants, follow-ups). */
  brain.attack = (name, frame) => startMove(name, frame);
  /** QA / debug: the move starts in the next step in which it is free (inside the AI step, like its own picks). */
  brain.force = (name, o = {}) => {
    if (brain.state !== 'combat' && name !== 'rise') brain.state = 'combat';
    S.next = null;
    S.forced = { name, o };
    return true;
  };
  /** QA: the light level at its spot (0…1), or null for the world's own (ctx.sunlight). */
  brain.sunlight = (v) => {
    S.sunOverride = v;
  };

  /** The weighted pick among the rows that reach the target (the brain asks only while it holds a token). */
  function pickAttack(b) {
    if (b.passive || S.stance > 0 || S.dormant || S.sunDeath) return null;
    const r = (b.target?.radius ?? 0.35) + 0.2;
    // #6 the kick: by its own condition (the hero has stayed close too long)
    if (atk.kick && atk.kick.close && S.close > atk.kick.close.frames && b.dist <= atk.kick.reach + r) return 'kick';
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
  /** A row the AI may pick now: weighted, the target within its range (from `minRange`), the wall filter passes. */
  function usable(row, b, r) {
    if (!(row.weight > 0)) return false;
    if (b.dist > (row.range ?? row.reach) + r) return false;
    if (row.minRange && b.dist < row.minRange) return false;
    return !b.wideBlocked(row);
  }

  // ---------------------------------------------------------------------------------------------- telegraphs
  const TIP = { x: 0, y: 0, z: 0 };
  const ACT_TMP = { name: null, row: null, hand: 'main', weapon: null };
  /** The clip a move of this type plays (an authored clip by its `row` key, or the row's `clip`). */
  function clipOfMove(name, row) {
    if (row.clip) return row.clip;
    if (!lib || !lib.json) return null;
    ACT_TMP.name = name;
    ACT_TMP.row = row;
    return attackClipOf(lib, ACT_TMP, def.id).name;
  }
  function tickMove(frame) {
    const a = f.act;
    if (a.kind !== 'attack') {
      if (S.move) {
        if (f.act.kind !== 'idle') S.next = null; // an interrupted chain does not go on
        S.move = null;
      }
      S.eyeTarget = 0;
      S.handGlow = Math.max(0, S.handGlow - BD_AI.glowFall);
      S.bladeGlow = Math.max(0, S.bladeGlow - BD_AI.glowFall);
      return;
    }
    const t = a.t;
    const first = t !== S.lastT;
    const at = (k) => first && t === k;
    S.lastT = t;
    const row = a.row;
    // a delayed blow (the shield type's #3, the 2h's #4): held at its clip's peak for the delay, a bone creak; the
    // whoosh 6 f before it is let go (TERV 6 intro)
    if (S.delay > 0 && atk[S.move] && atk[S.move].delay) {
      const base = atk[S.move];
      const hold = clipMark(clipOfMove(S.move, base), 'peak', base.S - 8) + 1;
      if (!S.froze && t >= hold) {
        S.froze = true;
        anim?.freeze(S.delay); // the raised sword stays up for the delay (the weapon hand trembles)
        if (S.delay >= BD_AI.creakFrom) cue('creak', frame, S.delay);
      }
      if (at(a.S - 6)) cue('swish', frame);
    }
    // the light signal of an unparryable move (D-20: 20 f before the active): the eye sockets flare, a cold light on
    // the hand (#6 grab), on the shield hand (#10 rush) or along the blade (#2 slam)
    if (typeof row.signal === 'number' && row.parry === false) {
      if (at(row.signal)) cue('signal', frame);
      const live = t >= row.signal && t < a.activeEnd;
      S.eyeTarget = live ? 1 : 0;
      const blade = S.move === 'slam';
      S.handGlow = !blade && live ? Math.min(1, S.handGlow + BD_AI.glowRise) : Math.max(0, S.handGlow - BD_AI.glowFall);
      S.bladeGlow = blade && live ? Math.min(1, S.bladeGlow + BD_AI.glowRise) : Math.max(0, S.bladeGlow - BD_AI.glowFall);
    }
    switch (S.move) {
      case 'drag': {
        const sc = row.scrape;
        if (sc && at(sc[0])) cue('scrape', frame, sc[1] - sc[0]);
        if (sc && first && t >= sc[0] && t < sc[1] && (t - sc[0]) % BD_AI.sparkEvery === 0 && fx.tip(TIP)) {
          const p = ctx?.feel?.particles;
          if (p) {
            p.now = frame + 1;
            p.burst('spark', TIP.x, Math.max(f.actor.y + 0.03, TIP.y), TIP.z, Math.sin(f.actor.yaw) * 0.4, 0.8, Math.cos(f.actor.yaw) * 0.4, 0);
          }
        }
        break;
      }
      case 'slam': {
        // the blade's own hit knocks down within `near.dist` of the impact point; one frame after the active phase the
        // shockwave goes out from there
        impactPoint(row, IMPACT);
        if (t >= a.S && t < a.activeEnd && nearRows.slam) {
          const h = brain.target;
          const near = h && Math.hypot(h.actor.x - IMPACT.x, h.actor.z - IMPACT.z) <= row.near.dist;
          if (near !== S.nearSwap) {
            S.nearSwap = near;
            a.row = near ? nearRows.slam : atk.slam;
          }
        }
        if (at(a.activeEnd)) shockwave(frame);
        break;
      }
      case 'spin':
        if (at(a.S - 3)) cue('spin', frame);
        break;
      case 'kick':
        if (at(a.S)) cue('kick', frame);
        S.close = 0;
        break;
      case 'rush':
        if (at(Math.round(a.S * 0.38))) cue('rush', frame);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------------------------- #2 the shockwave
  const IMPACT = { x: 0, y: 0, z: 0 };
  /** The impact point of a vertical blow: where the arc's end meets the floor (the row's pivot, reach, `to`). */
  function impactPoint(row, out) {
    const e = ((row.arc?.to ?? -30) * Math.PI) / 180;
    const d = Math.max(0.5, (row.reach ?? 2) * Math.cos(e));
    out.x = f.actor.x + Math.sin(f.actor.yaw) * d;
    out.y = f.actor.y;
    out.z = f.actor.z + Math.cos(f.actor.yaw) * d;
    return out;
  }
  function shockwave(frame) {
    if (!SW) return;
    S.shocks++;
    S.lastImpact = { x: IMPACT.x, y: IMPACT.y, z: IMPACT.z, frame };
    cue('slam', frame, 0, IMPACT.x, IMPACT.y + 0.2, IMPACT.z);
    const res = f.world?.resolver;
    for (const h of env.heroes()) {
      if (!h.alive) continue;
      const d = Math.hypot(h.actor.x - IMPACT.x, h.actor.z - IMPACT.z);
      if (d <= SW.traumaRange && bus) bus.emit('camera:trauma', { amount: SW.trauma, player: h.player });
      if (d > SW.radius) continue;
      // in the air (a jump) the wave passes under the hero
      if (h.body ? !h.body.grounded && h.actor.y - IMPACT.y > SW.airborne : h.actor.y - IMPACT.y > SW.airborne) continue;
      if (res && res.areaHit && res.areaHit(f, h, d <= SW.knockdown ? shockNear : shockRow, h.actor.x, h.actor.y + 0.3, h.actor.z, frame)) S.shockHits++;
    }
    const fe = ctx?.feel;
    if (fe) {
      fe.particles.now = fe.decals.now = frame + 1;
      fe.particles.ring(IMPACT.x, IMPACT.y + 0.02, IMPACT.z, 1);
      fe.particles.burst('coldDust', IMPACT.x, IMPACT.y + 0.1, IMPACT.z, 0, 1, 0, 0.8);
      fe.decals.add(2, IMPACT.x, IMPACT.y + 0.005, IMPACT.z, 0, 1, 0, 1.1); // DECAL.dust: the struck floor
    }
    fx.furrowAt(IMPACT.x, IMPACT.z, f.actor.yaw, 0.9, frame); // the blade's gash in the floor
  }

  function clipMark(name, mark, fallback) {
    const j = lib && lib.json ? lib.json.get(name) : null;
    const v = j && j.marks ? j.marks[mark] : undefined;
    return typeof v === 'number' ? v : fallback;
  }

  // ---------------------------------------------------------------------------------------------- #7, #8, sunlight
  function wake(frame, now = false) {
    if (!S.dormant) return;
    if (now) {
      S.waking = -1;
      brain.state = 'combat';
      if (brain.target || nearestHero()) {
        brain.target = brain.target || nearestHero();
        S.forced = { name: 'rise', o: {} };
      }
      return;
    }
    if (S.waking < 0) {
      S.waking = def.rise.turnLead;
      S.wakeAt = frame;
      cue('wake', frame);
    }
  }

  function stepDormant(frame) {
    const h = nearestHero();
    enemy.want.vx = enemy.want.vz = 0;
    enemy.want.turn = false;
    if (has('bd_shield_dormant') && enemy.base !== 'bd_shield_dormant' && f.act.kind === 'idle') {
      anim.play('bd_shield_dormant', { blend: 1 });
      enemy.base = 'bd_shield_dormant';
    }
    if (!h) return;
    const d = Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z);
    if (S.waking < 0 && (d <= def.rise.wake || d <= BD_AI.wakeHear)) wake(frame);
    if (S.waking >= 0) {
      // the skull turns towards the hero for 2 s, then it rises
      const dx = h.actor.x - f.actor.x;
      const dz = h.actor.z - f.actor.z;
      const c = Math.cos(f.actor.yaw);
      const sn = Math.sin(f.actor.yaw);
      anim?.lookAt([dx * c - dz * sn, h.actor.y - f.actor.y + 1.5, dx * sn + dz * c]); // character space
      S.waking = def.rise.turnLead - (frame - S.wakeAt);
      if (S.waking <= 0) {
        S.waking = -1;
        brain.target = h;
        brain.state = 'combat';
        startMove('rise', frame);
      }
    }
  }

  function stepStance(frame) {
    const t = brain.target;
    if (S.stance > 0) {
      S.stance--;
      if (!t || !isFree(f)) {
        S.stance = 0;
        return;
      }
      // braced sidestep, facing the hero (the brain's walk wish is replaced)
      const dx = f.actor.x - t.actor.x;
      const dz = f.actor.z - t.actor.z;
      const d = Math.hypot(dx, dz) || 1;
      const v = def.stanceGuard.sidestep;
      enemy.want.vx = (dz / d) * S.sideDir * v;
      enemy.want.vz = (-dx / d) * S.sideDir * v;
      brain.face(t);
      return;
    }
    // #8 answers a charging hero in front of it
    if (!t || !isFree(f) || frame < S.stanceReadyAt || brain.state !== 'combat' || !def.stanceGuard) return;
    const charging = t.act && t.act.kind === 'attack' && t.act.charging;
    // the guard also braces now and then while it waits without a token, the hero close (so that #11 can happen)
    const idle = def.stanceGuard.idle;
    const waiting = !charging && idle && brain.idleStance && !brain.token && !brain.passive && brain.dist >= idle.within[0] && brain.dist <= idle.within[1] && rng().next() < idle.chance / 60;
    if (!charging && !waiting) return;
    if (brain.dist > BD_AI.stanceRange || Math.abs(brain.angle) > BD_AI.stanceFaceDeg * D2R) return;
    const fr = def.stanceGuard.frames;
    S.stance = Math.round(fr[0] + rng().next() * (fr[1] - fr[0]));
    S.stanceReadyAt = frame + S.stance + def.stanceGuard.cooldown;
    S.sideDir = rng().next() < 0.5 ? -1 : 1;
    S.stances++;
    cue('stance', frame);
  }

  /**
   * #11 the counter (TERV 6.3): braced in #8, the hero's HEAVY blow from the front is `counter.frames` f from its
   * contact (its startup, in animation time) → with `counter.chance` the counter starts now: the shield tips forward
   * and the blow lands on it (the guard hook answers 'counter'). One roll per blow.
   */
  function stepCounter(frame) {
    if (!CT || S.stance <= 0 || !isFree(f)) return;
    const h = brain.target;
    const a = h && h.act;
    if (!a || a.kind !== 'attack' || a.charging || !a.row || a.row.feel !== 'heavy') return;
    if (a.t !== a.S - CT.frames || S.counterRolled === a.start) return;
    S.counterRolled = a.start;
    const dx = h.actor.x - f.actor.x;
    const dz = h.actor.z - f.actor.z;
    const d = Math.hypot(dx, dz) || 1;
    if ((dx * Math.sin(f.actor.yaw) + dz * Math.cos(f.actor.yaw)) / d < BD_AI.counterFace) return;
    const p = brain.counterAlways === true ? 1 : brain.counterAlways === false ? 0 : CT.chance;
    if (!(rng().next() < p)) return;
    S.counterTarget = h;
    startMove('counter', frame);
  }

  /** TERV 6.2 combos as a list ({ from, to, within, p }): queued on the last frame of `from` (the wide spin only where
   *  the wall filter lets it). */
  function queueCombo(a) {
    if (!combos || !brain.target) return;
    const d = Math.hypot(brain.target.actor.x - f.actor.x, brain.target.actor.z - f.actor.z);
    for (const c of combos) {
      if (c.from !== S.move || d > c.within || !atk[c.to] || brain.wideBlocked(atk[c.to])) continue;
      if (brain.comboAlways || rng().next() < c.p) S.next = { name: c.to };
      return;
    }
    void a;
  }

  /** #6: the frames the hero has stayed within the kick's `close.within` m (+ radius + slack). */
  function stepClose() {
    const k = atk.kick && atk.kick.close;
    if (!k) return;
    const t = brain.target;
    if (!t || !t.alive || brain.state !== 'combat') {
      S.close = 0;
      return;
    }
    const d = Math.hypot(t.actor.x - f.actor.x, t.actor.z - f.actor.z);
    S.close = d <= k.within + (t.radius ?? 0.35) + BD_AI.closeSlack ? S.close + 1 : 0;
  }

  const P0 = { x: 0, y: 0, z: 0 };
  function stepSun(frame) {
    if (!def.sunlight || !f.alive) return;
    if (S.sunOverride !== null) S.sunLevel = S.sunOverride;
    else if ((frame + (enemy.index | 0)) % BD_AI.sunPoll === 0) {
      if (ctx && ctx.sunlight && ctx.sunlight.at) {
        P0.x = f.actor.x;
        P0.y = f.actor.y + 1.2;
        P0.z = f.actor.z;
        S.sunLevel = ctx.sunlight.at(P0.x, P0.y, P0.z) || 0;
      } else S.sunLevel = 0;
    }
    const lit = S.sunLevel >= BD_AI.sunOn;
    if (lit) {
      if (S.sun === 0) cue('burn', frame);
      S.sun++;
      if (S.sun % BD_AI.sunDustEvery === 0) {
        const p = ctx?.feel?.particles;
        if (p) {
          p.now = frame + 1;
          p.burst('coldDust', f.actor.x, f.actor.y + 1.0 + 0.4 * Math.sin(S.sun), f.actor.z, 0, 0.6, 0, 0.2);
        }
      }
      if (S.sun >= def.sunlight.frames) {
        // TERV 4.7 / 6.1: it falls apart
        S.sunDeath = true;
        f.hp = 0;
        startDeath(f, frame);
      }
    } else if (S.sun > 0) S.sun = Math.max(0, S.sun - BD_AI.sunDecay);
  }

  // ---------------------------------------------------------------------------------------------- the step
  const step0 = brain.step;
  brain.step = (frame) => {
    if (!f.alive) {
      step0(frame);
      S.eyeTarget = -1;
      S.guardUp = false;
      fx.update(S, frame);
      return;
    }
    stepSun(frame);
    if (!f.alive) {
      step0(frame);
      fx.update(S, frame);
      return;
    }
    if (S.dormant && !S.forced) {
      step0(frame); // perception only (the brain stays idle: no detection decides for it)
      brain.state = 'idle';
      stepDormant(frame);
      S.guardUp = false;
      fx.update(S, frame);
      return;
    }
    // a forced move or a follow-up starts in the very step the previous action ended (no idle frame between; the
    // token stays with it)
    if (isFree(f) && (S.forced || S.next)) {
      brain.target = brain.target || nearestHero();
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
    step0(frame);
    if (!isFree(f) && f.act.kind === 'attack') {
      // combos queued at the end of a move: 5 → 4 (still close), 2 → 4 (the hero blocked the chain — W-17b)
      const a = f.act;
      if (a.t === a.endT - 1 && !S.next && brain.target) {
        const d = Math.hypot(brain.target.actor.x - f.actor.x, brain.target.actor.z - f.actor.z);
        if (!combos) {
          if (S.move === 'drag' && def.combos?.bashAfterDragWithin && d <= def.combos.bashAfterDragWithin) S.next = { name: 'bash' };
          if (S.move === 'chain2' && def.combos?.bashAfterBlockedChain && brain.target.blockedFrame >= a.start) S.next = { name: 'bash' };
        } else queueCombo(a);
      }
    }
    if (brain.passive) {
      enemy.want.vx = enemy.want.vz = 0;
      enemy.want.turn = false;
      if (brain.target && isFree(f) && !brain.stand) brain.face(brain.target);
    }
    stepClose();
    stepCounter(frame);
    stepStance(frame);
    tickMove(frame);
    // the shield: up whenever it is free and fighting (or braced); its own stance comes back after a while
    S.guardUp = !!SH && f.act.kind === 'idle' && (brain.state === 'combat' || brain.state === 'alert' || brain.state === 'return');
    if (SH && S.shieldStance < SH.stance && frame - S.shieldHitAt >= SH.regenAfter) S.shieldStance = SH.stance;
    // the free overlay (W-13c): braced in #8; the guard in a fight; the carry out of it
    // (the 2h out of a fight: at walk pace or standing it DRAGS the sword one-handed, the point on the floor — the
    // user's decision 2026-11-16, TERV 6.2 furrow; faster it shoulders it; the shield types keep the guard on return)
    const fight = brain.state === 'combat' || brain.state === 'alert' || (brain.state === 'return' && !!SH);
    const free = f.act.kind === 'idle';
    const slow = (enemy.want.speed || 0) <= (def.move?.walk ?? 1) * BD_AI.dragPace;
    S.drag = free && !fight && slow && !!def.clips.drag;
    S.carry = free && !fight && !S.drag && !!def.clips.carry;
    if (anim && free) {
      const want = S.stance > 0 ? 'bd_shield_stance' : S.guardUp || (fight && def.clips.guard) ? def.clips.guard || 'bd_shield_guard' : S.drag ? def.clips.drag : S.carry ? def.clips.carry : null;
      const up = anim.upper;
      const cur = up && up.clip && up.target !== 0 ? up.clip.name : null;
      if (want !== cur && (want === null || has(want))) {
        // back from an action (whose clip ends in the guard) or one overlay to another: the upper body bridges from
        // the last drawn pose and the overlay is in at once — no dip into the walk's swinging arms
        const bridge = want !== null && hold && (!S.wasFree || cur !== null);
        if (bridge) hold.bridge(want === 'bd_shield_stance' ? 6 : 10);
        anim.playUpper(want, { fade: bridge ? 1 : want === 'bd_shield_stance' ? 6 : 10 });
      }
      S.overlay = want;
    }
    S.wasFree = free;
    const e = S.eyeTarget;
    S.eye += e > S.eye ? Math.min(e - S.eye, 1 / BD_AI.eyeRise) : Math.max(e - S.eye, -1 / BD_AI.eyeFall);
    fx.update(S, frame);
    if (fx.state.furrowNew) {
      S.furrows++;
      if (S.furrows % 3 === 1) {
        cue('furrow', frame, 0, f.actor.x, f.actor.y + 0.05, f.actor.z);
        // the dragged point strikes sparks off the stones (TERV 6.2) — every third mark
        const p = S.drag && ctx?.feel?.particles;
        if (p && fx.tip(TIP)) {
          p.now = frame + 1;
          p.burst('spark', TIP.x, Math.max(f.actor.y + 0.03, TIP.y), TIP.z, -Math.sin(f.actor.yaw) * 0.3, 0.6, -Math.cos(f.actor.yaw) * 0.3, 0);
          S.sparks++;
        }
      }
    }
  };

  // footsteps: bone rattle on every step, a ring chime on every 4th (TERV 6.1 "Hang")
  if (anim && anim.on) {
    anim.on((e) => {
      if (e.type !== 'foot' || !f.alive || S.dormant) return;
      S.steps++;
      const every = def.sounds?.ringEvery || 4;
      cue(S.steps % every === 0 ? 'ring' : 'step', env.frame ?? 0, S.steps, f.actor.x, f.actor.y + 0.1, f.actor.z);
    });
  }

  // dormant (#7): the sitting pose stays — the actor's own idle choice (locomotion) is skipped meanwhile
  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (hold) {
      // W-13c: the weapon-hold layer stays the animator's last (after the hit-life layers made on the first hit)
      hold.keepLast();
      hold.grip.on = f.alive && !S.dormant && !GRIP_OFF.has(f.act.kind) && !(S.drag && f.act.kind === 'idle');
    }
    if (S.dormant && f.alive && f.act.kind === 'idle') return;
    stepAnim0(frame);
  };

  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    fx.dispose();
    if (hold) hold.dispose();
    dispose0();
  };
  return brain;
}

// ---------------------------------------------------------------------------------------------------- sunlight band

/**
 * `&sunband=x,z,w,l` (sandbox testing until W-16 brings the real light shafts): a band of sunlight w × l metres around
 * (x, z) — ctx.sunlight answers 1 inside it — drawn as a faint warm shaft. Only when no other provider exists.
 */
function installSunband(ctx) {
  const q = ctx?.params?.get?.('sunband');
  if (!q || ctx.sunlight) return;
  const [x, z, w, l] = q.split(',').map(Number).concat([NaN, NaN, NaN, NaN]).slice(0, 4).map((v, i) => (Number.isFinite(v) ? v : [0, -4, 2, 6][i]));
  ctx.sunlight = { at: (px, py, pz) => (Math.abs(px - x) <= w / 2 && Math.abs(pz - z) <= l / 2 ? 1 : 0), band: { x, z, w, l } };
  if (!ctx.scene) return;
  import('three').then((THREE) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 9, l), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c8).multiplyScalar(0.22), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.name = 'barrowdead-sunband';
    m.position.set(x, 4.5, z);
    m.castShadow = false;
    ctx.scene.add(m);
  }).catch(() => {});
}

// ---------------------------------------------------------------------------------------------------- the furrow

/**
 * The furrow marks of the 2h's dragged point (TERV 6.2 "a kard hegye barázdát húz (decal)"): ONE instanced mesh per
 * scene (dark, flat, slightly sunk-looking strips on the floor), a ring of `keep` marks; a mark fades out over the last
 * fifth of its `life` (hidden by scaling it to 0 when it is over). Not the W-10 decal pool (24 marks for the hits).
 */
let FURROW = null;
const FURROW_M = { m: null, p: null, q: null, s: null, e: null };
function furrowAdd(ctx, F, x, y, z, yaw, len, width, frame) {
  if (!ctx?.scene || !ctx.THREE) return;
  const T = ctx.THREE;
  if (!FURROW || FURROW.scene !== ctx.scene) {
    const g = new T.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const mat = new T.MeshBasicMaterial({ color: 0x15120e, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new T.InstancedMesh(g, mat, F.keep);
    mesh.name = 'barrowdead-furrow';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 4;
    mesh.count = 0;
    ctx.scene.add(mesh);
    FURROW = { scene: ctx.scene, mesh, head: 0, born: new Float64Array(F.keep).fill(-1e9), life: F.life };
    FURROW_M.m = new T.Matrix4();
    FURROW_M.p = new T.Vector3();
    FURROW_M.q = new T.Quaternion();
    FURROW_M.s = new T.Vector3();
    FURROW_M.e = new T.Euler();
  }
  const R = FURROW;
  const i = R.head;
  R.head = (R.head + 1) % R.born.length;
  R.born[i] = frame;
  FURROW_M.p.set(x, y, z);
  FURROW_M.e.set(0, yaw + Math.PI / 2, 0);
  FURROW_M.q.setFromEuler(FURROW_M.e);
  FURROW_M.s.set(len + width, 1, width);
  FURROW_M.m.compose(FURROW_M.p, FURROW_M.q, FURROW_M.s);
  R.mesh.setMatrixAt(i, FURROW_M.m);
  R.mesh.count = Math.max(R.mesh.count, i + 1);
  R.mesh.instanceMatrix.needsUpdate = true;
  // the oldest ones past their life: hidden
  for (let k = 0; k < R.born.length; k++) {
    if (R.born[k] > -1e8 && frame - R.born[k] > R.life) {
      R.born[k] = -1e9;
      FURROW_M.s.set(0, 0, 0);
      FURROW_M.m.compose(FURROW_M.p, FURROW_M.q, FURROW_M.s);
      R.mesh.setMatrixAt(k, FURROW_M.m);
    }
  }
}
/** QA: the furrow pool's state (count of live marks). */
export function furrowStats() {
  if (!FURROW) return { marks: 0 };
  let n = 0;
  for (const b of FURROW.born) if (b > -1e8) n++;
  return { marks: n, capacity: FURROW.born.length };
}

// ---------------------------------------------------------------------------------------------------- LOD

/**
 * The quality tier's LOD distances (src/data/quality/charlod.js) on a character (exported: the fight4 bench applies
 * it to the hero too for the G5 A/B). tier.shadow = 1: while LOD0 is shown, LOD1 casts the shadow instead (G5
 * reserve): LOD0 does not cast, LOD1 stays visible with a material that writes nothing (its shadow-depth pass is
 * three's own skinned depth material).
 */
export function applyLodTier(actor, ctx) {
  const ch = actor.character;
  if (!ch || !ch.lods) return;
  const tier = charLodTier(ctx);
  const dist = tier.lod;
  if (tier.shadow === 1 && ch.lods.length > 1 && ctx?.THREE) {
    const T = ctx.THREE;
    const proxyMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const L0 = ch.lods[0];
    const L1 = ch.lods[1];
    const realMat = L1.material;
    const setLod0 = ch.setLod;
    ch.setLod = (i) => {
      setLod0(i);
      const proxy = ch.lod === 0;
      L0.castShadow = !proxy;
      L1.visible = proxy || ch.lod === 1;
      L1.material = proxy ? proxyMat : realMat;
    };
    ch.setLod(ch.lod);
  }
  ch.updateLod = (d) => {
    const h = 0.5;
    const cur = ch.lod;
    let i = d < dist[0] ? 0 : d < dist[1] ? 1 : 2;
    if (i > cur && d < (cur === 0 ? dist[0] : dist[1]) + h) i = cur;
    else if (i < cur && d > (i === 0 ? dist[0] : dist[1]) - h) i = cur;
    ch.setLod(Math.min(i, ch.lods.length - 1));
  };
}

/**
 * Per-pixel cost of the shared character material on this family (G5, measured in W-13a): every barrow-dead part is a
 * CLOSED SDF solid, so the material draws front faces only (`def.material.side: 'front'`) — the double-sided default
 * of the character material (the hero's open cloak sheets need it) shaded the hidden back faces too: −1.1 ms for the
 * four of `fight4`. It is one more program variant of three (compiled when the first barrow-dead appears, at load).
 * Measuring switches: `&bdside=double` (the old way), `&bddetail=0` (the detail array off — measured: no gain).
 */
function applyMaterialTier(enemy, ctx) {
  const m = enemy.material;
  if (!m || !ctx?.THREE) return;
  const P = ctx.params;
  const side = P?.get('bdside') || enemy.def.material?.side || 'double';
  if (side === 'front') {
    m.side = ctx.THREE.FrontSide;
    m.needsUpdate = true;
  }
  if (P?.get('bddetail') === '0' && m.userData.character) m.userData.character.uniforms.uChDetailOn.value = 0;
}

// ---------------------------------------------------------------------------------------------------- fx meshes

/**
 * The barrow-dead's own meshes: the faint cold glow in the eye sockets (it flares at the grab's signal), a cold light
 * on the left hand (the grab), the gold circlet on the skull (it rolls away at death), the shroud left on the ground.
 * three.js is loaded on demand (node tests run without it).
 */
function createFx(enemy, def) {
  const st = { ready: false, eyes: [], shown: {}, circlet: null, roll: null, hand: null, deadAt: -1, frame: 0, tipSocket: null };
  const meta = enemy.character?.meta || {};
  const api = {
    state: st,
    /** The world position of the sword's tip (the weapon_r socket's −z × the visible tip); false without a model. */
    tip(out) {
      const s = st.tipSocket;
      if (!s || !st.v) return false;
      // the pose of the last animation step on the actor's simulated transform (the root's own is set at render time,
      // interpolated — stepped QA renders nothing)
      const root = enemy.root;
      if (root) {
        root.position.set(enemy.actor.x, enemy.actor.y, enemy.actor.z);
        root.rotation.y = enemy.actor.yaw;
      }
      s.updateWorldMatrix(true, false);
      st.v.set(0, 0, -(meta.sword?.tip ?? 1.09)).applyMatrix4(s.matrixWorld);
      out.x = st.v.x;
      out.y = st.v.y;
      out.z = st.v.z;
      return true;
    },
    die(frame) {
      st.deadAt = frame;
    },
    /** A furrow mark on the floor (centre x, z; along yaw; len m) — the 2h's dragged point, the slam's gash. */
    furrowAt(x, z, yaw, len, frame) {
      if (!def.furrow || !st.ready) return;
      furrowAdd(enemy.ctx, def.furrow, x, enemy.actor.y + 0.004, z, yaw, len, def.furrow.width * (len > 0.5 ? 2.5 : 1), frame);
      st.furrows = (st.furrows || 0) + 1;
    },
    update(S, frame) {
      st.frame = frame;
      if (!st.ready) return;
      // the 2h: while the sword point scrapes the floor (the #4 wind-up) — a furrow mark every `every` m
      st.furrowNew = false;
      if (def.furrow && enemy.fighter.alive && api.tip(TIPW)) {
        const F = def.furrow;
        if (TIPW.y - enemy.actor.y <= F.tipBelow) {
          if (st.fLast) {
            const dx = TIPW.x - st.fLast.x;
            const dz = TIPW.z - st.fLast.z;
            const l = Math.hypot(dx, dz);
            if (l >= F.every) {
              if (l < F.every * 4) {
                furrowAdd(enemy.ctx, F, (TIPW.x + st.fLast.x) / 2, enemy.actor.y + 0.004, (TIPW.z + st.fLast.z) / 2, Math.atan2(dx, dz), l, F.width, frame);
                st.furrows = (st.furrows || 0) + 1;
                st.furrowNew = true;
              }
              st.fLast.x = TIPW.x;
              st.fLast.z = TIPW.z;
            }
          } else st.fLast = { x: TIPW.x, z: TIPW.z };
        } else st.fLast = null;
      } else st.fLast = null;
      if (st.blade && S.bladeGlow !== st.shown.blade) {
        st.shown.blade = S.bladeGlow;
        st.blade.visible = S.bladeGlow > 0.02;
        st.bladeMat.opacity = 0.6 * S.bladeGlow;
      }
      const E = def.eyes;
      const lvl = S.eye >= 0 ? E.base + (E.glow - E.base) * S.eye : E.base * (1 + S.eye);
      if (lvl !== st.shown.eye) {
        st.shown.eye = lvl;
        st.eyeMat.color.copy(st.eyeColor).multiplyScalar(Math.max(0, lvl));
        const s = 1 + 0.6 * Math.max(0, S.eye);
        for (const m of st.eyes) {
          m.scale.setScalar(s);
          m.visible = lvl > 0.02;
        }
      }
      if (S.handGlow !== st.shown.hand) {
        st.shown.hand = S.handGlow;
        st.hand.visible = S.handGlow > 0.02;
        st.handMat.opacity = 0.55 * S.handGlow;
        st.hand.scale.setScalar(0.6 + 0.6 * S.handGlow);
      }
      // the circlet: on the skull until death, then it rolls away for 1.2 s and topples
      if (st.deadAt >= 0 && !st.roll) startRoll();
      if (st.roll) stepRoll(frame);
      // the shroud stays on the ground when the body is gone
      if (st.deadAt >= 0 && !st.shroudLeft && frame - st.deadAt >= (def.death?.collapse ?? 72)) leaveShroud();
    },
    dispose() {
      if (st.roll && st.circlet) st.circlet.removeFromParent();
      for (const m of [st.eyeMat, st.handMat, st.bladeMat]) m?.dispose?.();
    },
  };
  const TIPW = { x: 0, y: 0, z: 0 };
  if (!enemy.root || !enemy.character) return api;
  let THREE = null;
  function startRoll() {
    const c = st.circlet;
    const scene = enemy.ctx?.scene;
    if (!c || !scene) {
      st.roll = { done: true };
      return;
    }
    c.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    c.matrixWorld.decompose(p, q, sc);
    scene.attach(c);
    c.position.copy(p);
    // away from the body, a little to its side
    const yaw = enemy.actor.yaw + 0.9 + 0.6 * Math.sin(enemy.index * 7.1);
    st.roll = { t: 0, x: p.x, y: p.y, z: p.z, dx: Math.sin(yaw), dz: Math.cos(yaw), vy: 0.0, ground: enemy.actor.y, done: false, spin: 0, landed: -1 };
    c.rotation.set(0, yaw, 0);
  }
  function stepRoll(frame) {
    const r = st.roll;
    const c = st.circlet;
    if (r.done || !c) return;
    if (r.last === frame) return;
    r.last = frame;
    r.t++;
    const T = def.circlet?.roll ?? 72;
    const R = 0.09;
    let k = 0;
    if (r.landed < 0) {
      // knocked off the skull: it falls, thrown a little to the side
      r.vy -= 9.81 / 3600;
      r.y = Math.max(r.ground + R, r.y + r.vy);
      r.x += r.dx * 0.012;
      r.z += r.dz * 0.012;
      if (r.y <= r.ground + R) r.landed = r.t;
    } else {
      // rolling on its edge for 1.2 s, slowing down, then toppling flat
      k = Math.min(1, (r.t - r.landed) / T);
      const v = 0.03 * (1 - k);
      r.x += r.dx * v;
      r.z += r.dz * v;
      r.spin += v / R;
      r.y = r.ground + R * (k < 0.85 ? 1 : 1 - ((k - 0.85) / 0.15) * 0.92);
    }
    c.position.set(r.x, r.y, r.z);
    const tilt = k < 0.85 ? 0.12 * Math.sin(r.t * 0.3) : ((k - 0.85) / 0.15) * (Math.PI / 2);
    c.rotation.set(Math.PI / 2 - tilt, Math.atan2(r.dx, r.dz) + Math.PI / 2, r.spin, 'YXZ');
    if (r.landed >= 0 && r.t - r.landed >= T + 4) r.done = true;
  }
  function leaveShroud() {
    st.shroudLeft = true;
    const scene = enemy.ctx?.scene;
    if (!scene || !THREE) return;
    // a crumpled linen heap: a flattened, lumpy disc in the shroud's colour (no shadow, one draw)
    const g = new THREE.CircleGeometry(0.55, 14, 0, Math.PI * 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      const k = 1 + 0.22 * Math.sin(a * 5 + enemy.index) + 0.12 * Math.sin(a * 11);
      pos.setXYZ(i, x * k * (1 + 0.4 * Math.abs(Math.cos(a))), y * k, 0.05 * (1 - r / 0.6) * (1 + Math.sin(a * 3)));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xa79f8a, roughness: 0.95 }));
    m.name = 'barrowdead-shroud';
    m.rotation.set(-Math.PI / 2, 0, enemy.actor.yaw);
    m.position.set(enemy.actor.x + Math.sin(enemy.actor.yaw) * 0.35, enemy.actor.y + 0.01, enemy.actor.z + Math.cos(enemy.actor.yaw) * 0.35);
    // W-10b: a body that fell physically leaves the shroud where it lies (its middle, along the fall)
    const life = enemy.anim && enemy.anim.life;
    if (life && life.fall.mode === 'death' && life.fall.t > 0) {
      const o = life.restingOffset({ x: 0, z: 0 });
      const c = Math.cos(enemy.actor.yaw);
      const sn = Math.sin(enemy.actor.yaw);
      m.position.x = enemy.actor.x + o.x * c + o.z * sn;
      m.position.z = enemy.actor.z - o.x * sn + o.z * c;
      if (enemy.fallDir) m.rotation.z = Math.atan2(enemy.fallDir.x, enemy.fallDir.z);
    }
    m.receiveShadow = true;
    scene.add(m);
    SHROUDS.push(m);
    while (SHROUDS.length > BD_AI.shroudKeep) {
      const o = SHROUDS.shift();
      o.removeFromParent();
      o.geometry.dispose();
      o.material.dispose();
    }
  }
  import('three').then((T) => {
    THREE = T;
    if (enemy.removed) return;
    st.v = new THREE.Vector3();
    const E = def.eyes;
    const bones = enemy.character.bones;
    const head = bones.get('head');
    const em = meta.eyes || { l: [0.031, 0.135, 0.095], r: [-0.031, 0.135, 0.095], radius: 0.012 };
    st.eyeColor = new THREE.Color(E.color);
    st.eyeMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone().multiplyScalar(E.base), fog: false });
    const eg = new THREE.SphereGeometry(em.radius || 0.012, 8, 6);
    for (const p of [em.l, em.r]) {
      const m = new THREE.Mesh(eg, st.eyeMat);
      m.name = 'barrowdead-eye';
      m.position.set(p[0], p[1], p[2]);
      head?.add(m);
      st.eyes.push(m);
    }
    // the cold light on the left hand (the grab's signal)
    st.handMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone().multiplyScalar(2.2), transparent: true, opacity: 0, depthWrite: false, fog: false });
    st.hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), st.handMat);
    st.hand.name = 'barrowdead-handglow';
    st.hand.visible = false;
    (bones.get('fist_l') || bones.get('hand_l'))?.add(st.hand);
    // the gold circlet on the skull (TERV 6.1 #d4af37): a thin band, slightly oval, tilted down at the front
    // W-13b: the 2h's broken bronze helmet ring (an open arc), the guard's broad gilded helmet circlet (`tall`)
    const cm = meta.circlet || { at: [0, 0.205, 0.0], tilt: -12, R: 0.088, r: 0.007 };
    const cd = def.circlet || {};
    const arc = cd.arcDeg ? (cd.arcDeg * Math.PI) / 180 : Math.PI * 2;
    const ring = new THREE.TorusGeometry(cm.R * (cd.R ?? 1), cm.r * (cd.r ?? 1), 6, Math.max(12, Math.round((28 * arc) / (Math.PI * 2))), arc);
    if (cd.arcDeg) ring.rotateZ(Math.PI * 0.5 - arc / 2 + Math.PI); // the gap at the back of the skull
    ring.rotateX(Math.PI / 2);
    ring.scale(0.94, cd.tall ?? 1, 1.12);
    st.circlet = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ color: cd.color ?? 0xd4af37, metalness: cd.metal ?? 1, roughness: cd.rough ?? 0.35 }));
    st.circlet.name = 'barrowdead-circlet';
    st.circlet.position.set(cm.at[0], cm.at[1], cm.at[2]);
    st.circlet.rotation.x = (cm.tilt * Math.PI) / 180;
    head?.add(st.circlet);
    st.tipSocket = enemy.character.sockets.get('weapon_r') || null;
    // the bluish-white glow along the blade (the unparryable slam's signal, D-20): a thin additive slab on the socket
    if (def.attacks.slam && st.tipSocket) {
      const vis = meta.sword || { base: 0.13, tip: 1.09 };
      const len = vis.tip - vis.base;
      st.bladeMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone().multiplyScalar(1.8), transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      st.blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, len), st.bladeMat);
      st.blade.position.set(0, 0, -(vis.base + len / 2));
      st.blade.name = 'barrowdead-bladeglow';
      st.blade.visible = false;
      st.blade.castShadow = false;
      st.tipSocket.add(st.blade);
    }
    st.ready = true;
  }).catch((err) => console.warn('barrowdead: fx not created', err));
  return api;
}

// ---------------------------------------------------------------------------------------------------- sound

/**
 * The family's sound bank (assets/audio/sfx/barrowdead/barrowdead.json, synthesized by
 * tools/animedit/gen/barrowdead-sfx.mjs): a second instance of the common sfx player (src/audio/sfx.js) on the same
 * audio engine — variants never repeat, ±6 % pitch, ±2 dB, distance and pan. Silent where the hit-feel is off
 * (`&fx=0`, node).
 */
const CUE_SOUND = Object.freeze({ step: 'bd_step', ring: 'bd_ring', scrape: 'bd_scrape', creak: 'bd_creak', guardBreak: 'bd_guardbreak', collapse: 'bd_collapse', crumble: 'bd_crumble', rise: 'bd_rise', wake: 'bd_creak', signal: 'bd_cold', burn: 'bd_burn', stance: 'bd_shield', swish: null,
  // W-13b (the extra bank: tools/animedit/gen/barrowdead-2h-sfx.mjs)
  slam: 'bd_slam', spin: 'bd_spin', kick: 'bd_kick', furrow: 'bd_furrow', counter: 'bd_counter', countered: null, rush: 'bd_rush', armor: null });
const CUE_GAIN = Object.freeze({ step: -16, ring: -13, scrape: -9, creak: -8, guardBreak: -3, collapse: -5, crumble: -6, rise: -8, wake: -12, signal: -8, burn: -9, stance: -12, slam: -2, spin: -7, kick: -8, furrow: -18, counter: -4, rush: -8 });
/** The sounds of the extra bank (W-13b) — the rest are the family bank's. */
const EXTRA_IDS = new Set(['bd_slam', 'bd_spin', 'bd_kick', 'bd_furrow', 'bd_counter', 'bd_rush']);
const BANKS = new Map(); // url → { ctx, sfx }
function bankOf(ctx, url, seed) {
  let b = BANKS.get(url);
  if (b && b.ctx === ctx) return b;
  b = { ctx, sfx: null };
  BANKS.set(url, b);
  import('../../audio/sfx.js').then((m) => {
    b.sfx = m.createSfx(ctx, { url, seed });
    if (seed === 0x2b9a7c31) ctx.bdSfx = b.sfx;
    else ctx.bdSfx2 = b.sfx;
  }).catch((err) => console.warn('barrowdead: sound bank not loaded', err));
  return b;
}
function createSound(ctx, def) {
  if (!ctx || !ctx.bus || typeof window === 'undefined' || ctx.params?.get('fx') === '0' || !def.sounds?.bank) return { play() {} };
  const bank = bankOf(ctx, def.sounds.bank, 0x2b9a7c31);
  const extra = def.sounds.extra ? bankOf(ctx, def.sounds.extra, 0x51c0de47) : null;
  return {
    play(name, x, y, z, value) {
      const id = CUE_SOUND[name];
      if (!id) return;
      const b = EXTRA_IDS.has(id) ? extra : bank;
      if (!b || !b.sfx) return;
      const dur = name === 'scrape' ? value / 60 : 0;
      b.sfx.play(id, x, y, z, CUE_GAIN[name] || 0, 1, 0, dur);
    },
  };
}