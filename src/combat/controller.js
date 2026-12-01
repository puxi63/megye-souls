// The player controller (TERV 4.1, 4.2, 4.3; JK-02/03/08/16/17): turns the intent of a player (W-02) into actions of
// the fighter's state machine (actions.js) and moves the hero when no action runs (locomotion). Reads the input
// buffer (one stored action, priority roll > parry / block > attack > item), the lock-on target (W-07 getTarget) and
// the camera yaw (camera-relative stick). Runs inside the combat step (STEP_ORDER.actions), after stepFighter.
//
// Starting rules (the 4.1 transition table; the buffer windows are opened by actions.js):
//   roll         camera-relative stick at the PRESS (TERV 4.1/7); a neutral stick → backstep; > 100 % load → stumble
//   light        a critical if one is possible (riposte / backstab / stomp, crit.js) · in a roll / backstep window →
//                roll attack · after ≥ 12 f of sprint → running attack · in the air → jump light · else the light
//                chain (continues on CH or until free + 12 f; resets otherwise; L → H resets it)
//   heavy        in the air → jump heavy · else heavy; held at the gate frame → charge (≤ +30 f, release or roll out),
//                the charged attack's S counts from the release
//   offhand      torch in the hand: the swing chain (LB tap); W-17c: LB held ≥ 12 f raises it (a swing still in its
//                startup turns into the raise, its stamina back), a dark torch is relit (the tinderbox, 60 f); the
//                dual daggers: the left dagger's parry. W-17b: a shield or a two-handed weapon — the block while
//                LB is held (raised in 3 f; released → down in 4 f; walking 1.8 m/s, regen × 0.35; back up at once
//                after the block stagger if still held); else 'combat:offhand' event only. (What the left hand is:
//                weapons.js offHandKind — W-17d's staff extends it there.) W-17d (K-22): a staff in the left hand or
//                two-handed in the right — LB casts the selected spell (spells.js cast; stamina > 0 as for a blow);
//                held by the barrow-wight, LB with a grasp-breaking spell (Elbereth, the song) breaks out at once
//   spell switch W-17d: d-pad up / the mouse wheel up (the `throwStone` / `itemPrev` commands — no own binding yet)
//                with a staff: the next filled spell slot
//   skill        W-17b: a shield — the parry (or the shield bash when f.skillMode is 'bash', TERV 4.4 option). W-17c:
//                the ability (weapons.js abilityOf, cd 6 s each, 'combat:ability'): the torch's flame sweep, the
//                dagger's side-step thrust, the two-handed sword's stance, mace's shield breaker, greatsword's knee
//                strike; none → 'combat:skill'; on cooldown → 'combat:abilityCooldown'
//   twoHand      W-17b (not buffered): T / Y held — the 12 f grip change of a one-and-two-handed main weapon, from free
//                movement or a block
//   guard counter  W-17b: light or heavy within the window after a blocked blow (f.gcUntil, TERV 4.4) → the class's
//                guardCounter row (after a critical, which wins)
//   throw        W-34a (TERV-2 1.3, TERV-2b 3.4): V / d-pad up (the `throwStone` command; with a staff it stays the
//                spell switch until W-34b) — the selected throwable (combat/throw.js: an attack row, S 14 release);
//                its own 12 f press memory: it starts from free movement / a block / the raise, or once the current
//                attack's RC / a roll's attack frame is open
//   ambush       W-34a: a light press within 30 f of being hidden, an unaware foe's back within reach → the ambush
//                critical (combat/ambush.js; before the other criticals)
//   item         the flask (4 charges) — heals on f20
//   jump         (not buffered) from free movement only
//   talents      W-34d (`fighter.mods`, src/progression/modifiers.js; null = none): PE-03 the chain's stamina, PJ-08
//                the bash's, PJ-15 the free blow after a perfect parry (+ hyper armour), PE-04 a 4th light when the
//                class has the row, PE-05 / IJ-04 the art cooldowns, PJ-11 no sprint, KO-02 the sprint drain, KO-01 /
//                KO-11 the crouch walk / the speed, PJ-05 the block's regeneration
//   focus        W-34f (src/combat/focus.js, TERV-2b 3.1 / 3.2 / 3.8; only a hero with `f.focus`): every step
//                focus.stepPlayer (the art button still held on the 10th frame → the EMPOWERED row in place; its moving
//                extras); a light press on a riposte → a FINISHER (finKneel / finRangerRiposte) when the focus covers it;
//                the throw press → finThrowFinish (a broken target within 8 m); the arts at their level I–III (artRowOf:
//                the save's combat.artLevels + PE-12). Talents: PE-04 the 4th light (`lightTalent`), PE-15 the
//                continuation (LT within 20 f of the chain's last blow: no stamina, cd 8 s), H-1 the thrust from behind
//                the raised shield (shield.thrust, the guard stays), H-7 the throw in the light chain's CH window (its
//                startup 14 → 6 f)
//   crouch       (W-16c, src/actors/crouch.js) the fighter's `crouch` steps here before the buffered starts; while
//                crouched: walk ≤ 1.2 m/s, no sprint; heavy / jump / sprint stand up first (if there is room, else the
//                heavy and the jump are refused, the sprint is a crouch walk); roll and light stay crouched
import { dagger as DAGGER, defense, shield as SH, torch as TORCH_ROWS, turning } from '../data/frames.js';
import { MOVE } from '../data/player.js';
import { createIntent, moveToWorld } from '../input/intent.js';
import { endAction, lowerBlock, lowerRaise, MAPS, startAttack, startBlock, startCrit, startGrip, startItem, startJump, startParry, startRaise, startRelight, startRoll, startStance, turnToward, yawOf } from './actions.js';
import { abilityCooldown, abilityOf, gripAllowed, offHandKind, torchLit } from './weapons.js';
import { artRowOf } from './focus.js';
import { artPlusCd, artPlusRow } from '../data/art-items.js'; // (W-21d: the art item's +N)

const D2R = Math.PI / 180;
const STAMINA_KINDS = Object.freeze({ roll: true, light: true, heavy: true, skill: true, offhand: false, item: false });
const NOT_YET = -1;
/** W-34a: a throw press waits this many frames for its window (the input buffer's grace, TERV 4.1/3). */
const THROW_MEMORY = 12;
/** W-34f (PE-15): the continuation window after the chain's last blow (from its active end) and its cooldown. */
const CONTINUATION = Object.freeze({ within: 20, cooldown: 480 });
/** W-34g: the 2nd thrust's row of a level-III thrust row (frozen, cached). */
const SECOND_ROWS = new WeakMap();
function secondRowOf(row) {
  let r = SECOND_ROWS.get(row);
  if (!r) {
    const S2 = row.second;
    r = Object.freeze({ ...row, S: S2.S, A: S2.A, R: S2.R, MV: S2.MV, step: Math.min(row.step ?? 0, 1.2), second: null, isSecond: true });
    SECOND_ROWS.set(row, r);
  }
  return r;
}
/** W-19: the intent of a held hero (f.controlLock): no stick, no command. */
const NEUTRAL = createIntent(0);

export function createPlayerController(world) {
  const W = { x: 0, z: 0 };
  // per player: the stick of this step in world space
  const stick = [
    { x: 0, z: 0, mag: 0, yaw: 0 },
    { x: 0, z: 0, mag: 0, yaw: 0 },
  ];

  const ctl = {
    /** Before stepFighter: the camera-relative stick of this step and the roll direction at the press. */
    pre(f, frame) {
      const it = f.controlLock ? NEUTRAL : world.getIntent(f.player);
      const s = stick[f.player];
      if (!it) {
        s.mag = 0;
        return;
      }
      moveToWorld(it.move, world.getCameraYaw(f.player), W);
      s.x = W.x;
      s.z = W.z;
      s.mag = it.move.mag;
      if (s.mag > 1e-6) s.yaw = yawOf(W.x, W.z);
      if (it.cmd.roll) {
        const r = f.rollDir;
        r.frame = frame;
        r.neutral = s.mag <= 1e-6;
        if (!r.neutral) {
          r.x = W.x / s.mag;
          r.z = W.z / s.mag;
        }
      }
    },

    heavyHeld(f) {
      const it = world.getIntent(f.player);
      return !!(it && it.btn.heavy && it.btn.heavy.down);
    },

    /** The heavy reached its gate with the button held: the charge (roll may cancel it). */
    beginCharge(f, frame) {
      const a = f.act;
      a.charging = true;
      a.chargeFrames = 0;
      const buf = world.bufferOf(f);
      if (buf) {
        buf.beginAction(MAPS.MAP_CHARGE);
        buf.windowOpen('rc');
      }
      world.emitPhase(f, 'chargeStart');
    },

    /** Release (or the maximum): the charged attack starts now; its S counts from here. */
    releaseCharge(f, frame) {
      const a = f.act;
      const row = a.chargedRow;
      const heavyStam = a.row.stam || 0;
      const charge = a.chargeFrames;
      const extra = (row.stam || 0) - heavyStam;
      if (f.stamina) f.stamina.value = Math.max(0, f.stamina.value - extra);
      startAttack(f, row, {
        name: 'charged',
        cls: a.cls,
        weapon: a.weapon,
        hand: 'main',
        frame,
        target: world.lockTargetOf(f),
        lowExt: world.lowExtFor(f),
        map: torchOff(f) ? MAPS.MAP_PLAIN_TORCH : MAPS.MAP_PLAIN,
        noCost: true,
      });
      f.act.chargeFrames = charge;
      world.emitPhase(f, 'chargeRelease', charge);
    },

    /** JK-17 turning during an attack's startup (called by actions.js with the animation clock). */
    turnDuringAttack(f, a) {
      const t = a.t;
      const tgt = world.lockTargetOf(f);
      if (tgt) {
        if (t <= a.S - a.track) {
          const ta = tgt.actor || tgt;
          f.actor.yaw = turnToward(f.actor.yaw, yawOf(ta.x - f.actor.x, ta.z - f.actor.z), turning.lockDegPerFrame * D2R);
        }
        return;
      }
      const s = stick[f.player];
      if (t >= 1 && t <= turning.refineFrames && s.mag > turning.snapStick) {
        f.actor.yaw = turnToward(f.actor.yaw, s.yaw, turning.refineDegPerFrame * D2R);
      }
    },

    /** After stepFighter: buffered starts, jump, locomotion. */
    step(f, frame) {
      if (!f.alive) return;
      // W-19: a menu (rest menu, equipment) holds the hero: no commands, the stick is neutral, the buffer is dropped
      const it = f.controlLock ? NEUTRAL : world.getIntent(f.player);
      if (!it) return;
      if (f.controlLock) world.bufferOf(f)?.clear();
      const buf = world.bufferOf(f);
      const s = stick[f.player];
      // W-34g: the invocation button (bindings.js `invoke` / `invokeNext`: B / N, the pad Y + RB / Y + LB) — its hold
      // for the empowering (focus.js) and TU-04, the press (spells.js: a 12 f memory), the slot switch; the stick
      // magnitude the song's channel reads (moving ends it)
      f.stickMag = s ? s.mag : 0;
      if (f.inv && world.spells) {
        f.invKeyHeld = !f.controlLock && !!(it.btn.invoke && it.btn.invoke.down);
        if (!f.controlLock) {
          if (it.cmd.invokeNext) world.spells.nextInvocation(f, frame, 1);
          if (it.cmd.invoke) world.spells.press(f, frame);
        }
      }
      // W-34h: the stealth slot's art (H / d-pad down held) and the next throwable of the slot (Y / Y + d-pad up)
      if (!f.controlLock) {
        if (it.cmd.stealthArt && world.stealth) world.stealth.press(f, frame);
        if (it.cmd.throwNext && world.throws) world.throws.cycle(f);
      }
      // W-34h: the track's kneel holds the hero (30 f: no command, no step)
      if (f.kneelUntil > frame) {
        f.speed = 0;
        f.sprintFrames = 0;
        buf?.clear();
        return;
      }
      // W-34f: the empowering (the held art button), the empowered extras, TU-04 — before the commands of this step
      if (world.focus) world.focus.stepPlayer(f, it, frame);
      const a = f.act;
      const cr = f.crouch || null;
      if (cr) cr.step(f, it, s, frame);
      // W-17c: how long LB has been held (the torch raise)
      const offDown = !!(it.btn.offhand && it.btn.offhand.down);
      f.offHeld = offDown ? f.offHeld + 1 : 0;
      // W-17d: with a staff the spell slots switch (d-pad up / wheel up); held by the barrow-wight, LB with a
      // grasp-breaking spell breaks out at once (the buffered press is dropped: no second cast after the release)
      const staff = offHandKind(f) === 'staff';
      if (f.spellAfter && a.kind === 'idle' && world.spells) world.spells.afterGrab(f, frame);
      if (staff && world.spells) {
        if (it.cmd.throwStone || it.cmd.itemPrev) world.spells.next(f, frame, 1);
        if (a.kind === 'critted' && it.cmd.offhand && world.spells.grabBreak(f, frame)) buf?.clear();
      }
      // W-34a: the throw press (not buffered by the input buffer: its own short memory)
      if (it.cmd.throwStone && !staff) f.throwPress = frame;
      if (f.throwPress >= 0 && world.throws) {
        if (frame - f.throwPress > THROW_MEMORY) f.throwPress = -1;
        else if (throwAllowed(f) || chThrowOk(f)) {
          const quick = !throwAllowed(f); // (W-34f H-7: out of the light chain's CH window)
          f.throwPress = -1;
          // W-34f: "kés a résbe" — a broken target within 8 m and the focus: the thrown finisher instead
          if (world.focus && world.focus.throwFinisher(f, frame)) {
            buf?.clear();
            return locomotion(f, it, s, frame);
          }
          if (world.throws.start(f, frame, s)) {
            buf?.clear();
            if (quick) {
              // H-7 "Kés a kardhoz": the startup 14 → 6 f — the timeline (and the clip) skip ahead
              const na = f.act;
              const skip = na.S - f.mods.chThrow;
              if (skip > 0) {
                na.t = skip;
                if (f.onAction) f.onAction(f, na);
              }
              world.emit('combat:talent', { frame, id: f.id, player: f.player, talent: 'H-7', what: 'chThrow' });
            }
          }
          return locomotion(f, it, s, frame);
        }
      }
      // W-17e (K-32): the bow in the left hand — LT held aims, RB / RT shoot, LB the arrow kind (src/combat/bow.js; it
      // consumes its own buffered presses, a roll / an item still go through the buffer below)
      if (world.bow) world.bow.control(f, it, s, frame);
      const k = buf ? buf.peek() : null;
      if (k && allowed(f, buf, k)) {
        if (STAMINA_KINDS[k] || (k === 'offhand' && (torchOff(f) || offHandKind(f) === 'dual' || staff))) {
          if (!f.stamina.canStart()) {
            buf.consume();
            world.emit('combat:noStamina', { player: f.player, id: f.id, kind: k, frame });
            return locomotion(f, it, s, frame);
          }
        }
        buf.consume();
        startKind(f, k, frame, it, s);
      } else if (raiseStep(f, frame, offDown)) {
        // W-17c: the torch went up (LB held ≥ 12 f) / down (released)
      } else if ((f.blockGuard || it.cmd.twoHand) && guardStep(f, it, frame)) {
        // W-17b: the held block went up / down, or the grip change started
      } else if ((a.kind === 'roll' || a.kind === 'backstep') && a.r >= a.def.toItem && it.sprint && s.mag > 0) {
        // 4.1 table: roll → sprint at f36 (the item / sprint frame) — the rest of the roll is cancelled
        endAction(f, frame);
      } else if (it.cmd.jump && a.kind === 'idle' && cr && cr.on) {
        cr.tryStand('jump', frame); // crouched: the jump button stands up (no jump this step)
      } else if (it.cmd.jump && a.kind === 'idle') {
        if (f.stamina.canStart()) {
          const sprinting = f.sprintFrames > 0;
          let cx = Math.sin(f.moveYaw) * (f.speed / 60);
          let cz = Math.cos(f.moveYaw) * (f.speed / 60);
          if (sprinting) {
            const bonus = defense.jump.sprintBonus / defense.jump.air;
            cx += Math.sin(f.moveYaw) * bonus;
            cz += Math.cos(f.moveYaw) * bonus;
          }
          startJump(f, frame, cx, cz);
        } else world.emit('combat:noStamina', { player: f.player, id: f.id, kind: 'jump', frame });
      }
      locomotion(f, it, s, frame);
    },
  };

  /** May the stored kind start now? (idle: always; otherwise its window of the current action is open) */
  function allowed(f, buf, k) {
    const a = f.act;
    if (a.kind === 'idle' || a.kind === 'block' || a.kind === 'raise') return true; // W-17b / c: everything may start from a block / the raise
    if (a.kind === 'dead') return false;
    const w = buf.windows[buf.map[k]];
    return w !== undefined && w !== NOT_YET && w <= buf.frame;
  }

  /** W-34f (H-7): a throw from the light chain's open CH window (the talent `chThrow`). */
  function chThrowOk(f) {
    const a = f.act;
    return !!(f.mods && f.mods.chThrow && f.alive && a.kind === 'attack' && a.chOpen && !a.charging && a.name && a.name.startsWith('light') && a.hand === 'main');
  }

  /** W-34a: may a throw start now (free, a block, the raise; an attack past its RC; a roll at its attack frame)? */
  function throwAllowed(f) {
    const a = f.act;
    if (!f.alive) return false;
    if (a.kind === 'idle' || a.kind === 'block' || a.kind === 'raise') return true;
    if (a.kind === 'attack') return a.rcOpen && !a.charging;
    if (a.kind === 'roll' || a.kind === 'backstep') return a.r >= a.def.toAttack;
    return false;
  }

  function torchOff(f) {
    return f.off?.class === 'torch';
  }

  /** W-17b (TERV 4.4): a light / heavy within the guard counter window → the class's guard counter. */
  function guardCounter(f, tbl, frame, s) {
    if (!f.blockGuard || frame > f.gcUntil || !tbl.guardCounter) return false;
    f.gcUntil = -1;
    f.chain.index = 0;
    attack(f, tbl.guardCounter, 'guardCounter', tbl, f.main, 'main', 0, frame, s);
    world.emit('combat:guardCounter', { frame, id: f.id, player: f.player, blocked: f.blockedFrame });
    return true;
  }

  /**
   * W-17c (TERV 4.2 "tartva (≥ 12 f) = felemelés"): the torch in the hand, LB held `raise.after` f → the raise (from
   * free movement, or out of the swing this press started while it is still in its startup: its stamina back);
   * released → down. Returns true when it acted.
   */
  function raiseStep(f, frame, held) {
    const a = f.act;
    if (a.kind === 'raise') {
      if (!held && a.lowerAt < 0) {
        lowerRaise(f);
        return true;
      }
      return false;
    }
    if (!held || f.offHeld < TORCH_ROWS.raise.after || offHandKind(f) !== 'torch') return false;
    if (a.kind === 'idle') {
      startRaise(f, frame);
      return true;
    }
    if (a.kind === 'attack' && a.hand === 'off' && a.cls === TORCH_ROWS && a.name !== 'flameSweep' && a.t < a.S && a.r < f.offHeld) {
      if (f.stamina) f.stamina.value = Math.min(f.stamina.max, f.stamina.value + (a.row.stam || 0));
      f.chain.index = 0;
      startRaise(f, frame);
      return true;
    }
    return false;
  }

  /** W-17b: the held block — raise it from free movement while LB is held, lower it on the release; the grip toggle. */
  function guardStep(f, it, frame) {
    const a = f.act;
    if (it.cmd.twoHand && (a.kind === 'idle' || a.kind === 'block') && gripAllowed(f.main)) {
      startGrip(f, frame);
      f.resumeBlock = false;
      return true;
    }
    const held = !!(it.btn.offhand && it.btn.offhand.down);
    let acted = false;
    if (a.kind === 'block') {
      if (!held && a.lowerAt < 0) {
        lowerBlock(f);
        acted = true;
      } else if (held && a.lowerAt >= 0) {
        startBlock(f, frame, false); // pressed again while going down
        acted = true;
      }
    } else if (a.kind === 'idle' && held && f.blockGuard && !torchOff(f) && offHandKind(f) !== 'staff') {
      // (W-17d: with the two-handed staff LB casts — no block)
      startBlock(f, frame, f.resumeBlock);
      acted = true;
    }
    if (a.kind !== 'blockstun') f.resumeBlock = false;
    return acted;
  }

  function startKind(f, k, frame, it, s) {
    const a = f.act;
    const prevKind = a.kind;
    switch (k) {
      case 'roll': {
        const r = f.rollDir;
        if (r.neutral) startRoll(f, 'backstep', 0, 0, frame);
        else startRoll(f, 'roll', r.x, r.z, frame);
        f.chain.index = 0;
        return;
      }
      case 'light': {
        // W-34a: the ambush from cover (TERV-2 1.3) outranks the plain criticals
        const amb = world.ambush ? world.ambush.find(f, frame) : null;
        if (amb) {
          const target = amb.target;
          if (f.crouch && f.crouch.on) f.crouch.set(false, frame, 'ambush');
          startCrit(f, amb.row, 'backstab', target, f.main, frame);
          world.ambush.began(f, target, frame);
          f.chain.index = 0;
          return;
        }
        const crit = world.findCrit(f);
        // W-34f (TERV-2b 3.8): a riposte with the focus for it becomes a finisher (finKneel / finRangerRiposte)
        const fin = crit && world.focus ? world.focus.finisherFor(f, crit) : null;
        if (fin) {
          world.focus.startFinisher(f, fin, crit.target, f.main, frame);
          f.chain.index = 0;
          return;
        }
        if (crit) {
          startCrit(f, crit.row, crit.name, crit.target, f.main, frame);
          f.chain.index = 0;
          return;
        }
        const tbl = world.classOf(f.main);
        if (!tbl) return;
        if (guardCounter(f, tbl, frame, s)) return;
        // W-34f (H-1 "Pajzs mögüli döfés"): from the raised shield the light is a thrust behind it — the guard stays up
        if (prevKind === 'block' && f.mods && f.mods.shieldThrust && f.blockGuard && f.blockGuard.kind === 'shield' && SH.thrust) {
          f.chain.index = 0;
          return attack(f, SH.thrust, 'shieldThrust', tbl, f.main, 'main', 0, frame, s);
        }
        if (prevKind === 'roll' || prevKind === 'backstep') return attack(f, tbl.rollAttack, 'rollAttack', tbl, f.main, 'main', 0, frame, s);
        if (prevKind === 'jump' && a.airborne) return airAttack(f, tbl.jumpLight, 'jumpLight', tbl, frame, s);
        if (prevKind === 'idle' && f.sprintFrames >= defense.sprint.runAttackAfter) return attack(f, tbl.running, 'running', tbl, f.main, 'main', 0, frame, s);
        // (W-34d / W-34f PE-04: the sword's / mace's chain +1 — the talent's own row `lightTalent`, its clip)
        const n = f.mods && f.mods.fourthLight && (f.main.class === 'sword' || f.main.class === 'mace') && tbl.lightTalent ? tbl.chain + 1 : tbl.chain;
        const c = f.chain;
        const cont = c.index > 0 && c.hand === 'main' && c.cls === f.main.class && ((prevKind === 'attack' && a.chainable && a.hand === 'main') || frame <= c.until);
        const idx = cont ? (c.index % n) + 1 : 1;
        c.cls = f.main.class;
        c.hand = 'main';
        c.index = idx;
        c.len = n;
        if (idx > tbl.chain) return attack(f, tbl.lightTalent, 'lightTalent', tbl, f.main, 'main', idx, frame, s);
        return attack(f, tbl[`light${idx}`], `light${idx}`, tbl, f.main, 'main', idx, frame, s);
      }
      case 'heavy': {
        const tbl = world.classOf(f.main);
        if (!tbl) return;
        if (f.crouch && f.crouch.on && !f.crouch.tryStand('heavy', frame)) return; // stands up first, or no room
        f.chain.index = 0;
        if (guardCounter(f, tbl, frame, s)) return;
        if (prevKind === 'jump' && a.airborne) return airAttack(f, tbl.jumpHeavy, 'jumpHeavy', tbl, frame, s);
        attack(f, tbl.heavy, 'heavy', tbl, f.main, 'main', 0, frame, s);
        if (tbl.charged && it.btn.heavy) {
          f.act.gate = tbl.charged.gate;
          f.act.chargedRow = tbl.charged;
        }
        return;
      }
      case 'offhand': {
        // W-17d (K-22): the staff — the selected spell (the right hand keeps its weapon)
        if (offHandKind(f) === 'staff') {
          if (world.spells) world.spells.cast(f, frame, s);
          return;
        }
        // W-17c: the dual daggers — the left dagger parries (TERV 5.1: 6 / 10 / 26, stamina 10)
        if (offHandKind(f) === 'dual') {
          f.chain.index = 0;
          return startParry(f, DAGGER.dualParry, frame);
        }
        // W-17c: a dark torch in the hand — the tinderbox relights it (60 f), if a charge is left
        if (torchOff(f) && !torchLit(f)) {
          if (f.tinder == null || f.tinder > 0) {
            f.chain.index = 0;
            return startRelight(f, frame);
          }
          world.emit('combat:noTinder', { player: f.player, id: f.id, frame });
          return;
        }
        if (!torchOff(f)) {
          // W-17b: a shield / a two-handed weapon blocks (it stays up while the button is held: step() lowers it)
          if (f.blockGuard) {
            if (a.kind !== 'block') startBlock(f, frame, false);
            return;
          }
          world.emit('combat:offhand', { player: f.player, id: f.id, frame });
          return;
        }
        const tbl = world.classOf(f.off);
        const c = f.chain;
        const cont = c.index > 0 && c.hand === 'off' && ((prevKind === 'attack' && a.chainable && a.hand === 'off') || frame <= c.until);
        const idx = cont ? (c.index % tbl.chain) + 1 : 1;
        c.cls = 'torch';
        c.hand = 'off';
        c.index = idx;
        return attack(f, tbl[`swing${idx}`], `swing${idx}`, tbl, f.off, 'off', idx, frame, s);
      }
      case 'skill': {
        // W-17b: a shield parries (or bashes — the TERV 4.4 option); the two-handed grip and the torch: W-17c
        const g = f.blockGuard;
        if (g && g.kind === 'shield') {
          f.chain.index = 0;
          if (f.skillMode === 'bash') {
            const ba = attack(f, artRowOf(f, 'artShieldBash', SH.bash), 'bash', null, f.off, 'off', 0, frame, s); // (W-34h: II / III)
            if (world.focus) world.focus.armAction(f, ba, SH.bashEmp); // (W-34f "roham")
            return ba;
          }
          return startParry(f, artRowOf(f, 'artParry', g.parry), frame); // (W-34h: the parry's II / III)
        }
        // W-17c: the ability of the hands (weapons.js abilityOf), 6 s cooldown each
        const ab = abilityOf(f);
        if (!ab) {
          world.emit('combat:skill', { player: f.player, id: f.id, frame });
          return;
        }
        // W-34g (artRangerThrust III, TERV-2b 3.2): the art again in the thrust's recovery or within `second.within` f
        // after it → the 2nd thrust (16 / 4 / 28, MV 1.2; no cooldown, its own stamina; once per first thrust)
        const ts = f.thrustSecond;
        if (ab.key === 'artRangerThrust' && ts && frame <= ts.until && (prevKind === 'idle' || (prevKind === 'attack' && a.name === 'artRangerThrust' && a.t >= a.activeEnd))) {
          f.thrustSecond = null;
          const n = attack(f, secondRowOf(ts.row), 'artRangerThrust', ab.cls, ab.weapon, ab.hand, 0, frame, s);
          n.secondDone = true;
          world.emit('combat:artLevel', { frame, id: f.id, player: f.player, key: 'artRangerThrust', what: 'second' });
          return n;
        }
        const ready = f.abilityReadyAt[ab.key] ?? -1;
        if (frame < ready) {
          world.emit('combat:abilityCooldown', { player: f.player, id: f.id, frame, key: ab.key, readyAt: ready });
          return;
        }
        // W-34a: the knife fan needs knives (it throws what is left, at least one)
        if (ab.row.throw && world.throws && !(world.throws.count(f, ab.row.throw.item) === null || world.throws.count(f, ab.row.throw.item) > 0)) {
          world.emit('combat:abilityRefused', { player: f.player, id: f.id, frame, key: ab.key, reason: 'noKnives' });
          return;
        }
        if (ab.key === 'flameSweep' && !torchLit(f)) {
          world.emit('combat:abilityRefused', { player: f.player, id: f.id, frame, key: ab.key, reason: 'torchOut' });
          return;
        }
        if (f.crouch && f.crouch.on && !f.crouch.tryStand('heavy', frame)) return; // stands up first, or no room
        // W-34f (PE-15 "folytatás"): LT within 20 f of the chain's last blow — the art without stamina (cd 8 s)
        const cont = !!(f.mods && f.mods.continuation && prevKind === 'attack' && a.name && a.name.startsWith('light') && a.chainIndex > 0
          && a.chainIndex === (f.chain.len || 0) && a.t >= a.activeEnd && a.t - a.activeEnd <= CONTINUATION.within && frame >= (f.contReadyAt ?? -1));
        if (cont) {
          f.contReadyAt = frame + CONTINUATION.cooldown;
          world.emit('combat:talent', { frame, id: f.id, player: f.player, talent: 'PE-15', what: 'continuation' });
        }
        f.chain.index = 0;
        // (W-34d: PE-05 −0.5 s every art, IJ-04 the knife fan 4 → 3 s; never under 0.5 s)
        // (W-21d: the art item's +N / rarity cuts its cooldown — f.artPlus; 0 without an item)
        const cdAdd = (f.mods ? f.mods.artCd + (ab.key === 'artKnifeFan' ? f.mods.fanCd : 0) : 0) + artPlusCd(f, ab.key);
        f.abilityReadyAt[ab.key] = frame + Math.max(30, abilityCooldown(ab.row) + cdAdd);
        world.emit('combat:ability', { player: f.player, id: f.id, frame, key: ab.key, readyAt: f.abilityReadyAt[ab.key] });
        // W-34f: the art at its level (I–III); the empowered row armed for the hold check (focus.js)
        const lrow = artPlusRow(f, ab.key, artRowOf(f, ab.key, ab.row)); // (W-21d: × the item's damage factor)
        const emp = ab.cls ? ab.cls[`${ab.key}Emp`] : null;
        if (ab.key === 'stance') {
          const st = startStance(f, lrow, frame);
          if (world.focus) world.focus.armAction(f, st, emp);
          return st;
        }
        const act = attack(f, lrow, ab.key, ab.cls, ab.weapon, ab.hand, 0, frame, s, cont);
        // (W-34g: a level-III ranger thrust arms its second thrust until `within` f after its end)
        f.thrustSecond = lrow.second ? { row: lrow, until: frame + lrow.S + lrow.A + lrow.R + lrow.second.within } : null;
        if (ab.row.side) sideOf(f, s, act);
        if (world.focus) world.focus.armAction(f, act, emp);
        return;
      }
      case 'item': {
        // W-19: the selected quick item (src/progression: flask / athelas); without a chooser the flask
        const item = f.itemChoice ? f.itemChoice() : 'flask';
        const have = item === 'flask' ? f.flask > 0 : !!f.itemCount && f.itemCount(item) > 0;
        // (W-34h: the mushroom stew and the scent salve only out of combat — combat/dishes.js usable)
        if (have && world.dishes && !world.dishes.usable(f, item, frame) && item !== 'flask' && item !== 'athelas') {
          world.emit('combat:itemRefused', { player: f.player, id: f.id, frame, item, reason: world.dishes.refusal?.(f, item, frame) || 'combat' }); // (W-58: 'oath')
          return;
        }
        if (have) startItem(f, item, frame);
        else world.emit('combat:itemEmpty', { player: f.player, id: f.id, frame, item });
        return;
      }
      default:
    }
  }

  function attack(f, row, name, tbl, weapon, hand, chainIndex, frame, s, free = false) {
    const tgt = world.lockTargetOf(f);
    let turnYaw = null;
    if (tgt) {
      const ta = tgt.actor || tgt;
      const dx = ta.x - f.actor.x;
      const dz = ta.z - f.actor.z;
      if (dx * dx + dz * dz > 1e-8) turnYaw = yawOf(dx, dz);
    } else if (s.mag > turning.snapStick) turnYaw = s.yaw; // f0: instant, max 180° (any yaw is within 180°)
    const torch = torchOff(f);
    const map = row.chainable ? (torch ? MAPS.MAP_CHAINABLE_TORCH : MAPS.MAP_CHAINABLE) : torch ? MAPS.MAP_PLAIN_TORCH : MAPS.MAP_PLAIN;
    if (!row.chainable && hand === 'main') f.chain.index = 0;
    f.speed = 0;
    f.sprintFrames = 0;
    // W-34d: the talents' stamina (PE-03 the chain's 2nd+ blow, PJ-08 the bash) and PJ-15's free blow after a parry
    const Mo = f.mods;
    let stamAdd = 0;
    let noCost = !!free; // (W-34f PE-15: the continuation's art)
    let armorAdd = 0;
    if (Mo) {
      if (chainIndex >= 2 && name.startsWith('light')) stamAdd += Mo.chainStam;
      if (name === 'bash') stamAdd += Mo.bashStam;
      if (Mo.parryFree && frame <= (f.parryFreeUntil ?? -1)) {
        f.parryFreeUntil = -1;
        noCost = true;
        armorAdd = 60;
        world.emit('combat:talent', { frame, id: f.id, player: f.player, talent: 'PJ-15', what: 'freeBlow' });
      }
    }
    return startAttack(f, row, { name, cls: tbl, weapon, hand, chainIndex, frame, turnYaw, target: tgt, lowExt: world.lowExtFor(f), map, stamAdd, noCost, armorAdd });
  }

  /**
   * W-17c: the side step's world direction (the dagger's ability): to the side of the facing the stick leans to;
   * a neutral stick or one mostly forward / back → to the left [értelmezés].
   */
  function sideOf(f, s, a) {
    const y = f.actor.yaw;
    const lx = Math.cos(y); // the facing's left (yaw + 90°)
    const lz = -Math.sin(y);
    let sign = 1;
    if (s.mag > 0.3) {
      const d = (s.x * lx + s.z * lz) / s.mag;
      if (d < -0.3) sign = -1;
    }
    a.sideX = lx * sign;
    a.sideZ = lz * sign;
  }

  function airAttack(f, row, name, tbl, frame, s) {
    const prev = f.act;
    const cx = prev.carryX;
    const cz = prev.carryZ;
    const a = attack(f, row, name, tbl, f.main, 'main', 0, frame, s);
    a.airborne = true;
    a.carryX = cx;
    a.carryZ = cz;
    return a;
  }

  /**
   * W-17b (TERV 4.3): walking behind the guard — 1.8 m/s (no sprint), the body faces the lock-on target or turns
   * towards the stick at the free turn rate; the stamina regenerates × 0.35.
   */
  function blockWalk(f, s, regen = true) {
    f.sprintFrames = 0;
    if (f.stamina && regen) f.stamina.factor = f.stamina.base * (SH.regen + (f.mods ? f.mods.blockRegen : 0)); // (W-34d PJ-05)
    const vmax = s.mag > 0 ? Math.min(MOVE.blockWalk, MOVE.blockWalk * Math.min(1, s.mag / MOVE.walkStick)) : 0;
    if (vmax > f.speed) f.speed = Math.min(vmax, f.speed + MOVE.jog / MOVE.accelJog);
    else f.speed = Math.max(vmax, f.speed - MOVE.jog / MOVE.decelJog);
    if (s.mag > 0) f.moveYaw = s.yaw;
    const v = f.speed / 60;
    f.move.x += Math.sin(f.moveYaw) * v;
    f.move.z += Math.cos(f.moveYaw) * v;
    const tgt = world.lockTargetOf(f);
    if (tgt) {
      const ta = tgt.actor || tgt;
      f.actor.yaw = turnToward(f.actor.yaw, yawOf(ta.x - f.actor.x, ta.z - f.actor.z), (MOVE.turnFree / 60) * D2R);
    } else if (s.mag > 0) f.actor.yaw = turnToward(f.actor.yaw, f.moveYaw, (MOVE.turnFree / 60) * D2R);
  }

  /** Free movement (TERV 4.3): walk / jog / sprint, lock-on strafe, acceleration, turning, sprint stamina. */
  function locomotion(f, it, s, frame) {
    const a = f.act;
    if (a.kind === 'item') {
      // drinking: walk 1.2 m/s along the stick, no turning
      const v = s.mag > 0 ? MOVE.itemWalk / 60 : 0;
      f.move.x += (s.mag > 0 ? s.x / s.mag : 0) * v;
      f.move.z += (s.mag > 0 ? s.z / s.mag : 0) * v;
      f.speed = 0;
      f.sprintFrames = 0;
      return;
    }
    if (a.kind === 'block') return blockWalk(f, s);
    // W-17e: aiming / shooting the short bow — a slow walk along the stick, the body to the aim
    if (world.bow && world.bow.walk(f, s, frame)) return;
    // W-34g (Gilthoniel III): a slow walk while singing (half the walk speed, along the stick; the legs walk)
    const ch = a.kind === 'cast' && a.row && a.row.channel;
    if (ch && ch.walk > 0 && a.t >= a.S && a.t < a.activeEnd) {
      const v = s.mag > 0.2 ? (MOVE.walk * ch.walk) / 60 : 0;
      f.move.x += (s.mag > 0 ? s.x / s.mag : 0) * v;
      f.move.z += (s.mag > 0 ? s.z / s.mag : 0) * v;
      f.speed = v * 60;
      if (v > 0) f.moveYaw = Math.atan2(s.x, s.z);
      f.sprintFrames = 0;
      return;
    }
    // W-17c (TERV 4.4): the raised torch walks at 1.8 m/s as the block does (the stamina regenerates as usual)
    if (a.kind === 'raise') return blockWalk(f, s, false);
    if (a.kind !== 'idle') {
      if (a.kind !== 'jump') f.speed = 0;
      f.sprintFrames = 0;
      return;
    }
    const tgt = world.lockTargetOf(f);
    const heavyLoad = f.loadClass?.id === 'heavy';
    const cr = f.crouch;
    // crouched: the sprint button stands up when there is room (else it is a crouch walk)
    if (cr && cr.on && it.sprint && s.mag > 0 && cr.standFits()) cr.set(false, frame, 'sprint');
    const crouched = !!(cr && cr.on);
    const Mo = f.mods; // W-34d: PJ-11 no sprint, KO-01 crouch +10 %, KO-11 move +6 %, KO-02 the sprint drain
    const wantSprint = !crouched && !!it.sprint && s.mag > 0 && f.stamina.value > 0 && !(Mo && Mo.noSprint);
    // W-25: the Rider's dread caps the sprint (fighter.sprintCap, src/actors/rider/fear.js)
    const sprintV = Math.min(heavyLoad ? f.loadClass.sprint : MOVE.sprint, f.sprintCap ?? Infinity);
    let vmax = 0;
    if (s.mag > 0) {
      if (wantSprint) vmax = sprintV;
      else if (s.mag < MOVE.walkStick) vmax = MOVE.walk;
      else vmax = tgt ? MOVE.lockStrafe : MOVE.jog;
      // (W-34h stlSilentStep: the crouch walk as fast as the walk)
      const cw = f.silentUntil > frame ? Math.max(MOVE.crouchWalk, MOVE.walk) : MOVE.crouchWalk;
      if (crouched) vmax = Math.min(vmax, cw * Math.min(1, s.mag / MOVE.walkStick) * (Mo ? 1 + Mo.crouchPct / 100 : 1));
      if (Mo && Mo.movePct) vmax *= 1 + Mo.movePct / 100;
    }
    const accel = heavyLoad ? f.loadClass.accelFactor : 1;
    if (vmax > f.speed) {
      const rate = (f.speed >= MOVE.jog ? (MOVE.sprint - MOVE.jog) / (MOVE.accelSprint - MOVE.accelJog) : MOVE.jog / MOVE.accelJog) * accel;
      f.speed = Math.min(vmax, f.speed + rate);
    } else if (vmax < f.speed) {
      const rate = f.speed > MOVE.jog ? MOVE.sprint / MOVE.decelSprint : MOVE.jog / MOVE.decelJog;
      f.speed = Math.max(vmax, f.speed - rate);
    }
    if (s.mag > 0) f.moveYaw = s.yaw;
    const v = f.speed / 60;
    f.move.x += Math.sin(f.moveYaw) * v;
    f.move.z += Math.cos(f.moveYaw) * v;
    const sprinting = wantSprint && f.speed > MOVE.jog;
    // (crouched and moving: no strafe set — the crouch walk faces where it goes; standing still it faces the target)
    if (tgt && !sprinting && !(crouched && s.mag > 0)) {
      const ta = tgt.actor || tgt;
      f.actor.yaw = turnToward(f.actor.yaw, yawOf(ta.x - f.actor.x, ta.z - f.actor.z), (MOVE.turnFree / 60) * D2R);
    } else if (s.mag > 0) {
      f.actor.yaw = turnToward(f.actor.yaw, f.moveYaw, ((sprinting ? MOVE.turnSprint : MOVE.turnFree) / 60) * D2R);
    }
    if (wantSprint) {
      f.stamina.drain(Math.max(0, defense.sprint.stamPerFrame + (Mo ? Mo.sprintStam / 60 : 0)));
      f.sprintFrames++;
    } else f.sprintFrames = 0;
  }

  ctl.stick = stick;
  return ctl;
}
