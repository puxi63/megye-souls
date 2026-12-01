// The spells (TERV 5.6, K-18, K-22, K-29; W-17d): the ranger's wizard branch — the staff as catalyst, the spells of
// src/data/spells.js (the frame data and effects), Bölcsesség (Wisdom) in the damage formula (damage.js spellDamage).
// Pure: no DOM, no three — the FX and sound listen to the bus (src/fx/spells.js).
//
//   const sp = createSpells(world)      combat.js makes one: world.spells
//   sp.cast(f, frame, stick)            LB with a staff (controller.js): the selected spell starts (startCast) or is
//                                       refused ('combat:spellRefused' { reason: 'empty' | 'wisdom' | 'uses' })
//   sp.next(f, frame, dir)              d-pad up / the wheel (controller.js): the next filled spell slot
//   sp.grabBreak(f, frame)              LB while the barrow-wight holds the hero: a spell with `breaksGrab` (Elbereth,
//                                       the song) takes effect at once — the wight falters, its grasp lets go;
//                                       sp.afterGrab(f, frame) then plays the call's recovery when the hold has ended
//   sp.step(frame)                      the hit step (resolve.js, STEP_ORDER.hit): the live releases (castLive) reach
//                                       their area of this frame; every target once per cast
//   selectedSpell(f) / spellReady(f)    what the HUD shows
//
// The fighter's spell state (src/progression binds it from the save; the sandbox from the URL — actors/player.js):
//   f.spellSlots  [id | null] (the 2–3 slots set at a fire) · f.spellIdx  the selected slot
//   f.spellUses   { id: left } for spells with `uses` (the song: 1 per rest; null map = unlimited — the sandbox)
//   f.staffGlowUntil  the staff light's last frame (the light spell) · f.spellImmune  { id: frame } on a target
// Events: 'combat:spell' { phase: 'cast' | 'release' | 'grabBreak' | 'glow', id, frame, x, y, z, yaw },
//   'combat:spellSwitch' { id, idx }, 'combat:spellRefused' { id, reason }, 'combat:spellHit' (the per-target record)
//   and 'combat:hit' for every target (the hit feel, the damage numbers, the hit life, the enemy brains).
// W-21c (K-33): the bolts — a spell row with `projectile` launches one at its release (Tűzcsapás: a fireball with a blast,
//   Villám a botból: a fast bolt); `sp.bolts` is the fixed pool (8), stepped here in the hit step (homing towards the
//   lock-on target, a slight drop, walls / the ground / a target end it, the range fizzles it) — no allocation, no rng:
//   the replay stays deterministic. 'combat:spellBolt' { phase: 'launch' | 'impact' | 'fizzle', spell, pid, x, y, z,
//   victim, fid }. The close variant (CLOSE_ROWS: a foe within `close.trigger` ahead at the cast → the flame cone).
//   The light shield: a row with `ward` sets `fighter.ward` { from, until, taken, grabProof, spell } at its release
//   (and at a grasp break); resolve.js scales the damage taken and keeps the grasp off (wardOf); 'combat:ward'
//   { on: true | false, until }.
//
// W-34b (TERV-2 1.5, TERV-2b 3.5): the INVOCATIONS ("fohászok") of the Shire campaign — no catalyst, charges instead of
// free casting, Bölcsesség scaling, levels I–III (src/data/invocations.js; the save block: src/progression/
// invocations.js binds `fighter.inv` { slots[4], idx, level, charges, store }). The same cast timeline (startCast; the
// cast row's id is the spell clip it borrows — `castAs` — and its `inv` field the invocation id):
//   sp.press(f, frame)              the invocation button (the prototype: B — the binding comes with the W-34g/h input
//                                   pass); a 12 f memory, started in the hit step when the hero is free (idle, a raised
//                                   block, or an action whose roll-cancel window is open)
//   sp.invoke(f, frame, stick)      starts the selected invocation now (or refuses: 'combat:spellRefused' { reason:
//                                   'empty' | 'charges' | 'torch' | 'stamina', inv: true }); a charge is spent at the start
//   sp.nextInvocation(f, frame, d)  the next filled slot ('combat:spellSwitch' { spell, inv: true })
//   selectedInvocation(f) / invocationBlock(f, row) / invocationReady(f)   the HUD / the menu
//   Elbereth   the ring (r0 → r1 over A): the dread kinds (Rider, nazgûl, undead) falter `dread.frames` (90) and are
//              thrown back 2 m, the beasts within `beast.reach` (2.5 m) falter 40 f, men nothing; the hero's fear → 0,
//              the light shield (ward); III: fighter.fireBoost (the next 2 fire hits × 1.5)
//   torch fire the flame cone (90 fire × wisScale, stance, a burn over 4 s; the wolves flee by their own fire rule);
//              the torch's fuel −20 s; III: a burning patch on the ground for 3 s
//   athelas    the heal over time (fighter.invHeal), fear / cold / sleep 0, the black breath / morgul wound flags off
//              ('combat:cleanse', 'combat:heal')
//   elven light  fighter.invAura { until, r }: the hero's fear does not grow, the dread kinds are pushed out of the
//              circle, a barrow-wight inside burns
// Events: 'combat:spell' { phase, id: the invocation id, inv: true, fx, level } (the FX key: fx), 'combat:spellHit' and
// 'combat:hit' (row: the invocation row — type 'fire' for the flame: the wolves and the Rider read it),
// 'combat:invocationHit' { id, victim, kind: 'dread' | 'beast', resolve } (the Ford's resolve mode, W-52b),
// 'combat:invocation' { phase: 'charges' | 'groundFire' | 'groundFireEnd', id, left } (the HUD, the FX),
// 'combat:aura' { on }, 'combat:heal'.
// W-34d (TERV-2b 2.4): the talents reach the invocations through ONE read — selectedInvocation(f) returns the row with
// `fighter.mods` applied (src/progression/modifiers.js invRowMod: the ring, the stamina, the startup, the damage, the
// heal, the ward, the aura; cached per row, no allocation per cast); TU-12's fear decay under the ward, H-4's full
// stamina after athelas (row.staminaFull), GY-15's athelas ring (an `area` + `dread` on the athelas row).
// W-34g (TERV-2b 3.5 #26-29): the invocations II on the same timeline -
//   Elendil's cry   the ring takes poise / stance off men and orcs (`cry`; III the pack falters), the hero's buff
//                   fighter.cryBuff { until, poise, regenPct, hyperUntil, focusMul, focusUntil } (resolve.js: the
//                   poise, combat.js: the regeneration, focus.js: the gain); NY-14 +10 focus at the release
//   Gilthoniel      a CHANNEL (`channel`): the song circle fighter.song { live, singing, x, z, r, until } follows the
//                   hero while A runs; the stamina drains, the stick (fighter.stickMag, controller.js) or an empty
//                   stamina ends it early (A shrinks: the recovery plays at once; 'combat:song' { phase: 'end', why });
//                   inside: HP + focus for the heroes, the shades / wights pushed out; empowered: the circle lingers
//   the blade ward  fighter.bladeWard { until, mul, firstLeft, firstMul, fearCut, fearR } (resolve.js bites with it)
//   the watch fire  a pool of 2 camps (sp.camps): wolves / wargs / hounds pushed out, the heroes' fear falls, the
//                   undead burn; 'combat:watchFire' { phase: 'lit' | 'out', idx, x, y, z, r, until } (the FX lights a
//                   real campfire there - the wolves' own campfire rule and warmAt read it in the game)
//   NY-15           fighter.freeElbereth: the next Elbereth costs no charge; fighter.defiance: the fire x 1.2
import { poiseOf } from '../data/frames.js';
import { cryKindOf, fireShyOf, invCastRow, invKindOf, songShyOf, wisScale } from '../data/invocations.js';
import { invRowMod } from '../progression/modifiers.js';
import { CLOSE_ROWS, SPELL_HIT_HS, SPELLS } from '../data/spells.js';
import { castLive, isInvulnerable, MAPS, startCast, startDeath, startEnemyReaction, startKnockback, yawOf } from './actions.js';
import { spellDamage, typeMultiplier } from './damage.js';
import { canFlinch, damagePoise, damageStance } from './poise.js';
import { catalystOf, offHandKind, torchLit } from './weapons.js';

const D2R = Math.PI / 180;
/** Height of the staff head above the feet while casting (the sphere's centre, the cone's origin) [értelmezés]. */
export const STAFF_HEAD_Y = 1.75;
/** The cone starts this far in front of the caster's chest. */
const CONE_FORWARD = 0.35;
/** Vertical band (m) of the ring / cone around the caster's feet / the staff head (targets on other floors: no). */
const BAND = 2.4;
/** The holder's stagger when the grasp is broken and it cannot be feared (a boss, or immune now) [értelmezés]. */
const GRAB_BREAK_BOSS = 24;

/** W-21c: the bolt pool size (a cast every ~40 f, a bolt lives ≤ 100 f: 8 is plenty). */
export const BOLT_POOL = 8;
/** W-21c: the bolt leaves the staff head this far in front of the caster's chest (m) and this high (feet + m). */
export const BOLT_FORWARD = 0.55;
export const BOLT_Y = STAFF_HEAD_Y - 0.1;
/** W-21c: the close variant looks for a foe within ± this angle of the facing (no lock-on). */
const CLOSE_HALF = 40 * D2R;
/** W-21c: without a lock-on a bolt takes the nearest foe within ± this angle ahead as its target [értelmezés: ER's soft aim]. */
const AIM_HALF = 25 * D2R;
/** W-21c: with no foe ahead the bolt aims at this height (m above the feet) this far ahead (the raised staff's bolt descends). */
const AIM_FREE = Object.freeze({ y: 1.2, dist: 12 });

/** W-21c: the blast rows of the bolts with a splash (the fireball): MV × splashMV, half the stance, a light knock. */
const SPLASH_ROWS = Object.freeze(Object.fromEntries(Object.values(SPELLS).filter((r) => r.projectile && r.projectile.splash > 0).map((r) => [r.id, Object.freeze({ ...r, MV: r.MV * r.projectile.splashMV, stance: Math.round((r.stance || 0) / 2), knock: 'light', variant: 'splash' })])));

/** W-21c: the hero's light shield now (null: none) — resolve.js scales the damage taken by `taken` and keeps the grasp off. */
export function wardOf(f, frame) {
  const w = f && f.ward;
  return w && frame < w.until ? w : null;
}

/** Is an enemy fighter undead (TERV 6: the barrow-dead, the crawling hand, the shade, the barrow-wight)? */
export function isUndead(v) {
  const d = v && v.def;
  if (!d) return false;
  return d.surface === 'undead' || d.undead === true || /wight/.test(d.id || '');
}

/** The selected spell row of a fighter (or null). */
export function selectedSpell(f) {
  const slots = f.spellSlots;
  if (!slots || !slots.length) return null;
  const id = slots[f.spellIdx ?? 0];
  return (id && SPELLS[id]) || null;
}

/** W-17d: the uses left of a spell with `uses` (null map: unlimited — the sandbox without the progression). */
export function usesLeft(f, row) {
  if (row.uses == null || !f.spellUses) return Infinity;
  return f.spellUses[row.id] ?? 0;
}

/** Why the fighter cannot cast `row` now (null: it can): 'staff' | 'empty' | 'wisdom' | 'uses' | 'stamina'. */
export function castBlock(f, row) {
  if (!catalystOf(f)) return 'staff';
  if (!row) return 'empty';
  if ((f.attrs?.wis ?? 10) < (row.wis ?? 0)) return 'wisdom';
  if (usesLeft(f, row) <= 0) return 'uses';
  if (f.stamina && !f.stamina.canStart()) return 'stamina';
  return null;
}

/** The HUD's "ready" (the LB glyph shows): a staff in hand, the selected spell castable. */
export const spellReady = (f) => castBlock(f, selectedSpell(f)) === null && f.alive;

// ------------------------------------------------------------------------------------------------- W-34b: invocations

/** W-34b: the press memory of the invocation button (frames), as the throw's (TERV 4.1/3). */
export const INV_MEMORY = 12;
/** W-34b: the knock-back tables of the calls (startKnockback's `table`; rewritten per use — no allocation). */
const INV_KNOCK = { dread: { dist: 2.0, frames: 16 }, aura: { dist: 0.5, frames: 10 } };
/** W-34b: the elven light pushes a dread foe out every this many frames (when it stands inside the circle). */
const AURA_PUSH_EVERY = 8;
/** W-34g: the watch fire's pool (the camps lit at once, every hero together; III: 2 of one hero). */
const CAMP_POOL = 2;

/** W-34b: the selected invocation's CAST row (id = the clip alias, inv = the invocation id, at its level) or null. */
export function selectedInvocation(f) {
  const I = f && f.inv;
  if (!I) return null;
  const id = I.slots[I.idx ?? 0];
  if (!id) return null;
  const row = invCastRow(id, I.level[id] ?? 1);
  return f.mods ? invRowMod(row, f.mods) : row; // (W-34d: the talents)
}

/** W-34b: the charges left of an invocation (the fighter's). */
export const invChargesOf = (f, id) => (f && f.inv ? f.inv.charges[id] ?? 0 : 0);

/** W-34g (NY-15): the next Elbereth is free (the "dac"). */
const freeCall = (f, row) => row.inv === 'invElbereth' && !!f.freeElbereth;

/**
 * W-34b: why the fighter cannot invoke `row` now (null: it can): 'empty' | 'charges' | 'torch' | 'stamina' | 'dead';
 * W-34g: 'tinder' (the tinderbox is empty) | 'tow' (no tow left) for the watch fire.
 */
export function invocationBlock(f, row) {
  if (!row) return 'empty';
  if (!f.alive) return 'dead';
  if (invChargesOf(f, row.inv) <= 0 && !freeCall(f, row)) return 'charges';
  if (row.needs === 'torch' && !(offHandKind(f) === 'torch' && torchLit(f))) return 'torch';
  if (row.needs === 'tinder') {
    if (typeof f.tinder === 'number' && f.tinder <= 0) return 'tinder';
    if (typeof f.itemCount === 'function' && f.itemCount('tow') <= 0) return 'tow';
  }
  if (f.stamina && !f.stamina.canStart()) return 'stamina';
  return null;
}

/** W-34b: the HUD's "ready": the selected invocation can start now. */
export const invocationReady = (f) => !!f && invocationBlock(f, selectedInvocation(f)) === null;

/** W-34b: is the hero free to start an invocation (idle, a raised block, or an open roll-cancel window)? */
function invocationAllowed(f) {
  const a = f.act;
  if (!f.alive || f.controlLock) return false;
  if (a.kind === 'idle' || a.kind === 'block') return true;
  return (a.kind === 'attack' || a.kind === 'cast') && !!a.rcOpen;
}

export function createSpells(world) {
  const EYE = { x: 0, y: 0, z: 0 };
  const AIM = { x: 0, y: 0, z: 0 };
  const grabList = [];
  const stats = { casts: 0, releases: 0, hits: 0, refused: 0, grabBreaks: 0, switches: 0, bolts: 0, impacts: 0, fizzles: 0, wards: 0, close: 0 };

  const emit = (type, e) => world.emit(type, e);

  /** Line of sight from the caster's chest to the target's chest (no spell through a wall, as a blow — 4.1/13). */
  function canSee(f, v) {
    const phys = world.getPhys();
    if (!phys || !phys.lineOfSight) return true;
    EYE.x = f.actor.x;
    EYE.y = f.actor.y + 0.6 * f.height;
    EYE.z = f.actor.z;
    AIM.x = v.actor.x;
    AIM.y = v.actor.y + Math.min(0.6 * v.height, v.height * 0.5 + 0.2);
    AIM.z = v.actor.z;
    return phys.lineOfSight(EYE, AIM);
  }

  /** Does the area of `row` at the release fraction `frac` (0 … 1) reach `v`? */
  function inArea(f, row, v, frac) {
    const ar = row.area;
    const dx = v.actor.x - f.actor.x;
    const dz = v.actor.z - f.actor.z;
    const rad = v.radius ?? 0.35;
    if (ar.shape === 'cone') {
      const y = f.actor.yaw;
      const fx = Math.sin(y);
      const fz = Math.cos(y);
      const ox = dx - fx * CONE_FORWARD;
      const oz = dz - fz * CONE_FORWARD;
      const along = ox * fx + oz * fz;
      const reach = ar.reach0 + (ar.reach1 - ar.reach0) * frac;
      if (along < -rad || along > reach + rad) return false;
      const across = Math.abs(ox * fz - oz * fx);
      if (across > Math.tan(ar.halfDeg * D2R) * Math.max(0, along) + rad + 0.25) return false;
      return Math.abs(v.actor.y - f.actor.y) <= BAND;
    }
    const r = ar.r0 + (ar.r1 - ar.r0) * frac;
    if (ar.shape === 'sphere') {
      const cy = f.actor.y + STAFF_HEAD_Y;
      const vy = v.actor.y + v.height * 0.5;
      return Math.hypot(dx, dz, Math.max(0, Math.abs(vy - cy) - v.height * 0.5)) - rad <= r;
    }
    return Math.hypot(dx, dz) - rad <= r && Math.abs(v.actor.y - f.actor.y) <= BAND;
  }

  /** The catalyst's upgrade (the staff in the left hand: its own; two-handed: the main weapon's). */
  const upgradeOf = (f, cat) => (cat && cat === f.off ? f.offUpgrade ?? 0 : f.upgrade ?? 0);

  /**
   * One target reached by a release: damage (spellDamage), stance / poise, the stagger of the undead (fear / blind:
   * a named enemy flinch, never inside its active frames, never a boss, not again within `immune`), the stance break of
   * the song, the knock-back, the victim's short hitstop, 'combat:hit' + 'combat:spellHit'.
   */
  function spellHit(f, row, cat, v, frame, sx = f.actor.x, sz = f.actor.z) {
    const res = v.res;
    let dmg = spellDamage({ catalyst: cat, row, attrs: f.attrs, upgrade: upgradeOf(f, cat), res, difficulty: f.difficulty?.dealt ?? 1 });
    // the staff light dissolves what the torchlight dissolves (the shade, W-15: its sheet's `torch` rule) at once
    if (row.dispels && v.def && v.def.torch) dmg = Math.max(dmg, v.hp);
    let stanceD = (row.stance || 0) * Math.min(1.2, Math.max(0.8, typeMultiplier(res, row.type || 'holy')));
    if (row.undeadStance && isUndead(v)) stanceD *= row.undeadStance; // W-21c: the lightning shakes the bones
    // (a fear / blind spell's stagger IS its reaction: no poise damage — else a feared-immune target would be
    // poise-flinched by every call anyway)
    const poiseD = row.fear || row.blind ? 0 : poiseOf(row.stance || 0);
    v.hp -= dmg;
    let lethal = false;
    if (v.hp <= 0) {
      if (v.infiniteHp) v.hp = v.hpMax;
      else lethal = true;
    }
    let stanceBreak = false;
    let flinch = false;
    let reaction = null;
    if (row.breakStance && v.stanceMax > 0) {
      if (v.boss) stanceD = row.bossStance ?? 0;
      else {
        stanceD = v.stance;
        stanceBreak = v.act.kind !== 'broken';
      }
    }
    if (!stanceBreak) stanceBreak = damageStance(v, stanceD, frame);
    else v.lastStanceHit = frame;
    const poiseBroken = damagePoise(v, poiseD, frame);
    const opened = v.act.kind === 'parried';
    if (lethal) startDeath(v, frame);
    else if (stanceBreak) {
      v.stance = 0;
      v.poise = v.poiseMax;
      startEnemyReaction(v, 'broken', frame);
      reaction = 'broken';
    } else {
      const stag = row.fear || row.blind || 0;
      const immune = v.spellImmune && v.spellImmune[row.id] > frame;
      if (stag && !v.boss && !opened && !immune && canFlinch(v)) {
        v.poise = v.poiseMax;
        reaction = row.fear ? 'fear' : 'blind';
        startEnemyReaction(v, 'flinch', frame, stag, reaction);
        startKnockback(v, row.knock || 'light', sx, sz);
        (v.spellImmune ||= {})[row.id] = frame + (row.immune ?? 0);
        flinch = true;
      } else if (poiseBroken && !opened && canFlinch(v)) {
        v.poise = v.poiseMax;
        startEnemyReaction(v, 'flinch', frame);
        startKnockback(v, row.knock || 'light', sx, sz);
        flinch = true;
      }
    }
    const hs = SPELL_HIT_HS;
    v.clock.freeze(hs);
    const dx = v.actor.x - sx;
    const dz = v.actor.z - sz;
    const dl = Math.hypot(dx, dz) || 1;
    const shakeCm = 1 + (row.stance || 0) / 10;
    if (v.onHitstop) v.onHitstop(v, hs, shakeCm, dx / dl, dz / dl);
    stats.hits++;
    const y = v.actor.y + v.height * 0.6;
    emit('combat:spellHit', { frame, id: f.id, victim: v.id, spell: row.id, variant: row.variant || null, damage: dmg, stance: stanceD, reaction, stanceBreak, lethal, undead: isUndead(v) });
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: row.id, damage: dmg, stance: stanceD, poise: poiseD, hs: 0, victimHs: hs, lethal, crit: null,
      part: 'torso', x: v.actor.x - (dx / dl) * (v.radius ?? 0.35), y, z: v.actor.z - (dz / dl) * (v.radius ?? 0.35), dirX: dx / dl, dirZ: dz / dl, shakeCm,
      poiseBroken, flinch, stanceBreak, reaction, guard: null, spell: row.id,
    });
  }

  /** The targets of `row`'s area at `frac` that were not hit yet (`hit`: the fighters already reached). */
  function reach(f, row, cat, frac, frame, hit) {
    const F = world.fighters;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      if (hit.indexOf(v) >= 0) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      if (row.undead && !isUndead(v)) continue;
      if (!inArea(f, row, v, frac) || !canSee(f, v)) continue;
      hit.push(v);
      spellHit(f, row, cat, v, frame);
    }
  }

  /** W-21c: the light shield (a row with `ward`) on the caster from this frame. */
  function raiseWard(f, row, frame) {
    const w = row.ward;
    if (!w) return;
    const o = f.ward || (f.ward = { from: 0, until: 0, taken: 1, grabProof: false, spell: null });
    o.from = frame;
    o.until = frame + w.frames;
    o.taken = w.taken;
    o.grabProof = !!w.grabProof;
    o.fearDecay = w.fearDecay || 0; // W-34d (TU-12): the fear falls 10 / s under the shield
    o.spell = row.id;
    stats.wards++;
    emit('combat:ward', { frame, id: f.id, player: f.player, on: true, until: o.until, spell: row.id });
  }

  // ------------------------------------------------------------------------------------- W-21c: the bolts
  const bolts = [];
  for (let i = 0; i < BOLT_POOL; i++) {
    bolts.push({ live: false, pid: 0, row: null, owner: null, cat: null, target: null, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, dist: 0, born: 0, victim: null });
  }
  let boltSeq = 0;
  const P0 = { x: 0, y: 0, z: 0 };
  const P1 = { x: 0, y: 0, z: 0 };
  const PM = { x: 0, y: 0, z: 0 };

  /** The chest of a fighter (the bolt's aim). */
  const chestY = (v) => v.actor.y + Math.min(0.62 * v.height, v.height * 0.5 + 0.25);

  function endBolt(b, phase, frame, victim) {
    b.live = false;
    if (phase === 'impact') stats.impacts++;
    else stats.fizzles++;
    emit('combat:spellBolt', { phase, frame, spell: b.row.id, pid: b.pid, fid: b.owner.id, player: b.owner.player, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, victim: victim ? victim.id : null });
  }

  /** A bolt from the staff head along the facing, or at the lock-on target's chest. */
  function launch(f, row, cat, frame) {
    let b = null;
    for (let i = 0; i < bolts.length; i++) {
      if (!bolts[i].live) {
        b = bolts[i];
        break;
      }
    }
    if (!b) {
      // the oldest one fizzles (never happens in play: 8 bolts in flight)
      b = bolts[0];
      for (let i = 1; i < bolts.length; i++) if (bolts[i].born < b.born) b = bolts[i];
      endBolt(b, 'fizzle', frame, null);
    }
    const pr = row.projectile;
    const yaw = f.actor.yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    b.live = true;
    b.pid = ++boltSeq;
    b.row = row;
    b.owner = f;
    b.cat = cat;
    b.victim = null;
    const fw = pr.from ? pr.from[0] : BOLT_FORWARD; // (the lightning leaves the raised staff head, high above)
    b.x = f.actor.x + fx * fw;
    b.y = f.actor.y + (pr.from ? pr.from[1] : BOLT_Y);
    b.z = f.actor.z + fz * fw;
    b.px = b.x;
    b.py = b.y;
    b.pz = b.z;
    b.dist = 0;
    b.born = frame;
    const t = f.act && f.act.target && f.act.target.alive ? f.act.target : null;
    b.target = t && t.actor ? t : softTarget(f, pr.range);
    let dx = fx;
    let dy = 0;
    let dz = fz;
    if (!b.target) {
      dx = fx * AIM_FREE.dist;
      dy = f.actor.y + AIM_FREE.y - b.y;
      dz = fz * AIM_FREE.dist;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
    } else {
      dx = b.target.actor.x - b.x;
      dy = chestY(b.target) - b.y;
      dz = b.target.actor.z - b.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
    }
    b.vx = dx * pr.speed;
    b.vy = dy * pr.speed;
    b.vz = dz * pr.speed;
    stats.bolts++;
    emit('combat:spellBolt', { phase: 'launch', frame, spell: row.id, pid: b.pid, fid: f.id, player: f.player, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, victim: null });
  }

  /** Without a lock-on: the nearest living foe within ± AIM_HALF of the facing and `range` m, in sight (null: none). */
  function softTarget(f, range) {
    const F = world.fighters;
    const fa = f.actor;
    const fx = Math.sin(fa.yaw);
    const fz = Math.cos(fa.yaw);
    let best = null;
    let bd = range;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      const dx = v.actor.x - fa.x;
      const dz = v.actor.z - fa.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-4 || d >= bd) continue;
      if (Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > AIM_HALF) continue;
      if (Math.abs(v.actor.y - fa.y) > 4) continue;
      if (!canSee(f, v)) continue;
      best = v;
      bd = d;
    }
    return best;
  }

  /** The blast of a bolt with a splash at its position: every other foe within `splash` m in sight. */
  function blast(b, frame, direct) {
    const row = b.row;
    const sr = SPLASH_ROWS[row.id];
    if (!sr) return;
    const R = row.projectile.splash;
    const f = b.owner;
    const F = world.fighters;
    const phys = world.getPhys();
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === direct || v === f || !v.alive || v.team === f.team) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      const d = Math.hypot(v.actor.x - b.x, v.actor.z - b.z) - (v.radius ?? 0.35);
      if (d > R || Math.abs(chestY(v) - b.y) > R + v.height * 0.5) continue;
      if (phys && phys.lineOfSight) {
        PM.x = v.actor.x;
        PM.y = chestY(v);
        PM.z = v.actor.z;
        P0.x = b.x;
        P0.y = b.y + 0.1;
        P0.z = b.z;
        if (!phys.lineOfSight(P0, PM)) continue;
      }
      spellHit(f, sr, b.cat, v, frame, b.x, b.z);
    }
  }

  /** The first foe the bolt's step (p → x) passes within reach of (null: none); the bolt stops at the body. */
  function boltVictim(b) {
    const f = b.owner;
    const F = world.fighters;
    const r0 = b.row.projectile.radius;
    let best = null;
    let bestU = 2;
    const sx = b.x - b.px;
    const sy = b.y - b.py;
    const sz = b.z - b.pz;
    const ll = sx * sx + sz * sz;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      const ox = v.actor.x - b.px;
      const oz = v.actor.z - b.pz;
      let u = ll > 1e-9 ? (ox * sx + oz * sz) / ll : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const cx = b.px + sx * u - v.actor.x;
      const cz = b.pz + sz * u - v.actor.z;
      const reachR = r0 + (v.radius ?? 0.35);
      if (cx * cx + cz * cz > reachR * reachR) continue;
      const y = b.py + sy * u;
      if (y < v.actor.y - r0 || y > v.actor.y + v.height + r0) continue;
      if (u < bestU) {
        bestU = u;
        best = v;
      }
    }
    if (best) {
      b.x = b.px + sx * bestU;
      b.y = b.py + sy * bestU;
      b.z = b.pz + sz * bestU;
    }
    return best;
  }

  /** Walls and the ground on the bolt's step: true when it struck (the position moved to the contact). */
  function boltWall(b) {
    const phys = world.getPhys();
    if (!phys) return false;
    if (phys.groundHeight) {
      const g = phys.groundHeight(b.x, b.y + 0.4, b.z, 0.5);
      if (Number.isFinite(g) && b.y <= g + 0.04) {
        b.y = g + 0.05;
        return true;
      }
    }
    if (!phys.lineOfSight) return false;
    P0.x = b.px;
    P0.y = b.py;
    P0.z = b.pz;
    P1.x = b.x;
    P1.y = b.y;
    P1.z = b.z;
    if (phys.lineOfSight(P0, P1)) return false;
    // bisect the contact (4 halvings: within 1/16 of a step's travel)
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
    b.x = P0.x + (P1.x - P0.x) * lo;
    b.y = P0.y + (P1.y - P0.y) * lo;
    b.z = P0.z + (P1.z - P0.z) * lo;
    return true;
  }

  /** One step of every live bolt: homing, drop, the move, a body, a wall / the ground, the range. */
  function stepBolts(frame) {
    const dt = 1 / 60;
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      if (!b.live) continue;
      const pr = b.row.projectile;
      // homing: the velocity turns towards the locked target's chest by at most homing × dt (only while it is ahead)
      const t = b.target;
      if (t && t.alive && pr.homing > 0) {
        const sp = Math.hypot(b.vx, b.vy, b.vz) || 1;
        let tx = t.actor.x - b.x;
        let ty = chestY(t) - b.y;
        let tz = t.actor.z - b.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const ux = b.vx / sp;
        const uy = b.vy / sp;
        const uz = b.vz / sp;
        const dot = Math.max(-1, Math.min(1, ux * tx + uy * ty + uz * tz));
        const ang = Math.acos(dot);
        if (ang > 1e-5 && dot > 0) {
          const k = Math.min(1, (pr.homing * dt) / ang);
          let nx = ux + (tx - ux) * k;
          let ny = uy + (ty - uy) * k;
          let nz = uz + (tz - uz) * k;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl;
          ny /= nl;
          nz /= nl;
          b.vx = nx * sp;
          b.vy = ny * sp;
          b.vz = nz * sp;
        }
      }
      if (pr.drop) b.vy -= pr.drop * dt;
      b.px = b.x;
      b.py = b.y;
      b.pz = b.z;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.dist += Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz);
      const v = boltVictim(b);
      if (v) {
        b.victim = v;
        spellHit(b.owner, b.row, b.cat, v, frame, b.px, b.pz);
        blast(b, frame, v);
        endBolt(b, 'impact', frame, v);
        continue;
      }
      if (boltWall(b)) {
        blast(b, frame, null);
        endBolt(b, 'impact', frame, null);
        continue;
      }
      if (b.dist >= pr.range) {
        // the fireball bursts at the end of its flight; the lightning fades
        if (pr.splash > 0) blast(b, frame, null);
        endBolt(b, pr.splash > 0 ? 'impact' : 'fizzle', frame, null);
      }
    }
  }

  /** W-21c: the close variant — the lock-on target or the nearest foe ahead within `close.trigger` m. */
  function closeFoe(f, row, tgt) {
    const c = row.close;
    if (!c) return false;
    const fa = f.actor;
    if (tgt) {
      const ta = tgt.actor || tgt;
      return Math.hypot(ta.x - fa.x, ta.z - fa.z) - (tgt.radius ?? 0.35) <= c.trigger;
    }
    const F = world.fighters;
    const fx = Math.sin(fa.yaw);
    const fz = Math.cos(fa.yaw);
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      const dx = v.actor.x - fa.x;
      const dz = v.actor.z - fa.z;
      const d = Math.hypot(dx, dz);
      if (d - (v.radius ?? 0.35) > c.trigger || d < 1e-4) continue;
      if (Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) <= CLOSE_HALF) return true;
    }
    return false;
  }

  /** The release frame's own work (once, at S): the staff light, the event the FX / sound start on. */
  function release(f, row, frame) {
    stats.releases++;
    if (row.ward) raiseWard(f, row, frame);
    if (row.projectile) launch(f, row, f.act.weapon, frame);
    if (row.glow) {
      f.staffGlowUntil = frame + row.glow.frames;
      emit('combat:spell', { phase: 'glow', id: row.id, frame, player: f.player, fid: f.id, until: f.staffGlowUntil, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw });
    }
    emit('combat:spell', { phase: 'release', id: row.id, variant: row.variant || null, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw });
  }

  // ------------------------------------------------------------------------------------- W-34b: the invocations
  const istats = { casts: 0, releases: 0, refused: 0, hits: 0, dread: 0, beast: 0, healed: 0, auras: 0, auraPushes: 0, burnTicks: 0, groundTicks: 0, switches: 0, cry: 0, pack: 0, songs: 0, songPushes: 0, camps: 0, campPushes: 0, campBurn: 0, free: 0 };
  /** The ground fires (the torch fire III): a fixed pool of 2. */
  const grounds = [];
  for (let i = 0; i < 2; i++) grounds.push({ live: false, x: 0, z: 0, y: 0, r: 0, until: 0, next: 0, every: 0, owner: null, row: null });
  /** The burning foes (the flame's damage over time: the foe's own `invBurn` { perFrame, until, owner }). */
  const burning = [];
  /** The ground fire's tick rows (a small flame: type fire — the wolves flee from it too), one per source row. */
  const GROUND_ROWS = new Map();
  function groundRowOf(row) {
    let r = GROUND_ROWS.get(row);
    if (!r) {
      r = Object.freeze({ ...row, dmg: row.groundFire.dmg, stance: 0, burn: null, groundFire: null, variant: 'ground' });
      GROUND_ROWS.set(row, r);
    }
    return r;
  }

  /** The flame's damage on `v` (dmg × Wisdom × type × difficulty; × the Elbereth III boost while it lasts). */
  function flameDamage(f, row, v) {
    let d = row.dmg * wisScale(f.attrs?.wis) * typeMultiplier(v.res, row.type || 'fire') * (f.difficulty?.dealt ?? 1);
    if (f.defiance && world.frame < f.defiance.until) d *= f.defiance.fireMul; // W-34g (NY-15)
    const fb = f.fireBoost;
    if (fb && fb.left > 0) {
      d *= fb.mul;
      fb.left--;
      if (fb.left <= 0) f.fireBoost = null;
    }
    return d;
  }

  /**
   * One target of an invocation: the call's stagger (`kind` 'dread' | 'beast') or the flame (damage, stance, poise,
   * the burn); the victim's short hitstop; 'combat:spellHit' + 'combat:hit' (+ 'combat:invocationHit' for the call).
   */
  function invHit(f, row, v, frame, kind, sx = f.actor.x, sz = f.actor.z) {
    let dmg = 0;
    let stanceD = 0;
    let poiseD = 0;
    let reaction = null;
    let flinch = false;
    let stanceBreak = false;
    let lethal = false;
    let poiseCut = 0;
    if (row.cry) {
      // W-34g Elendil's cry: men and orcs lose poise and stance (a flinch / a break may follow); III: a pack member
      // falters `pack.frames`; never a boss's stagger (the numbers still bite), never twice within `immune`
      const immune = v.spellImmune && v.spellImmune[row.inv] > frame;
      if (!immune) {
        (v.spellImmune ||= {})[row.inv] = frame + (row.immune ?? 120);
        if (kind === 'pack') {
          if (row.pack && !v.boss && canFlinch(v)) {
            v.poise = v.poiseMax;
            reaction = 'fear';
            startEnemyReaction(v, 'flinch', frame, row.pack.frames, 'fear');
            flinch = true;
            istats.pack++;
          }
        } else {
          stanceD = row.cry.stance;
          poiseD = row.cry.poise;
          poiseCut = poiseD;
          stanceBreak = damageStance(v, stanceD, frame);
          const poiseBroken = damagePoise(v, poiseD, frame);
          if (stanceBreak && !v.boss) {
            v.stance = 0;
            v.poise = v.poiseMax;
            startEnemyReaction(v, 'broken', frame);
            reaction = 'broken';
          } else if (poiseBroken && !v.boss && v.act.kind !== 'parried' && canFlinch(v)) {
            v.poise = v.poiseMax;
            startEnemyReaction(v, 'flinch', frame);
            startKnockback(v, 'light', sx, sz);
            flinch = true;
          }
          istats.cry++;
        }
      }
      emit('combat:invocationHit', { frame, id: row.inv, fid: f.id, victim: v.id, kind, stagger: flinch ? (kind === 'pack' ? row.pack.frames : 1) : 0, poise: poiseCut, stance: stanceD, resolve: 0 });
    } else if (row.dmg > 0) {
      dmg = flameDamage(f, row, v);
      stanceD = (row.stance || 0) * Math.min(1.2, Math.max(0.8, typeMultiplier(v.res, row.type || 'fire')));
      poiseD = poiseOf(row.stance || 0);
      v.hp -= dmg;
      if (v.hp <= 0) {
        if (v.infiniteHp) v.hp = v.hpMax;
        else lethal = true;
      }
      stanceBreak = damageStance(v, stanceD, frame);
      const poiseBroken = damagePoise(v, poiseD, frame);
      const opened = v.act.kind === 'parried';
      if (lethal) startDeath(v, frame);
      else if (stanceBreak) {
        v.stance = 0;
        v.poise = v.poiseMax;
        startEnemyReaction(v, 'broken', frame);
        reaction = 'broken';
      } else if (poiseBroken && !opened && canFlinch(v)) {
        v.poise = v.poiseMax;
        startEnemyReaction(v, 'flinch', frame);
        startKnockback(v, row.knock || 'light', sx, sz);
        flinch = true;
      }
      if (row.burn && !v.infiniteHp && !lethal && v.alive) {
        const b = v.invBurn || (v.invBurn = { perFrame: 0, until: 0, owner: null });
        b.perFrame = (row.burn.total * wisScale(f.attrs?.wis)) / row.burn.frames;
        b.until = frame + row.burn.frames;
        b.owner = f;
        if (burning.indexOf(v) < 0) burning.push(v);
      }
    } else {
      // the call: the dread kinds falter and are thrown back, the beasts close by falter; never a boss, not again
      // within `immune`; a dread foe is interrupted even in its attack (the turning point of the Rider fight)
      const immune = v.spellImmune && v.spellImmune[row.inv] > frame;
      const st = kind === 'dread' ? row.dread : row.beast;
      const ok = !!st && !v.boss && !immune && (kind === 'dread' || canFlinch(v));
      if (ok) {
        v.poise = v.poiseMax;
        reaction = 'fear';
        startEnemyReaction(v, 'flinch', frame, st.frames, 'fear');
        if (kind === 'dread') {
          INV_KNOCK.dread.dist = st.knock;
          startKnockback(v, 'dread', sx, sz, INV_KNOCK);
          istats.dread++;
        } else istats.beast++;
        (v.spellImmune ||= {})[row.inv] = frame + (row.immune ?? 0);
        flinch = true;
      }
      emit('combat:invocationHit', { frame, id: row.inv, fid: f.id, victim: v.id, kind, stagger: ok ? st.frames : 0, resolve: kind === 'dread' ? row.resolveCut || 0 : 0 });
    }
    const hs = SPELL_HIT_HS;
    v.clock.freeze(hs);
    const dx = v.actor.x - sx;
    const dz = v.actor.z - sz;
    const dl = Math.hypot(dx, dz) || 1;
    const shakeCm = 1 + (row.stance || 0) / 10;
    if (v.onHitstop) v.onHitstop(v, hs, shakeCm, dx / dl, dz / dl);
    istats.hits++;
    const y = v.actor.y + v.height * 0.6;
    emit('combat:spellHit', { frame, id: f.id, victim: v.id, spell: row.inv, inv: true, variant: row.variant || null, damage: dmg, stance: stanceD, reaction, stanceBreak, lethal, undead: isUndead(v) });
    world.emitHit({
      frame, attacker: f, victim: v, row, rowName: row.inv, damage: dmg, stance: stanceD, poise: poiseD, hs: 0, victimHs: hs, lethal, crit: null,
      part: 'torso', x: v.actor.x - (dx / dl) * (v.radius ?? 0.35), y, z: v.actor.z - (dz / dl) * (v.radius ?? 0.35), dirX: dx / dl, dirZ: dz / dl, shakeCm,
      poiseBroken: false, flinch, stanceBreak, reaction, guard: null, spell: row.inv,
    });
  }

  /** The targets of an invocation's area at `frac` not hit yet (the call skips men, the beasts only within reach). */
  function invReach(f, row, frac, frame, hit) {
    const F = world.fighters;
    for (let i = 0; i < F.length; i++) {
      const v = F[i];
      if (v === f || !v.alive || v.team === f.team) continue;
      if (hit.indexOf(v) >= 0) continue;
      if (isInvulnerable(v) || v.act.kind === 'critted') continue;
      let kind = null;
      if (row.cry) {
        // W-34g: Elendil's cry - men and orcs; the pack only at III; never the dread kinds
        kind = cryKindOf(v.def);
        if (kind === 'dread' || (kind === 'pack' && !row.pack)) continue;
      } else if (!(row.dmg > 0)) {
        kind = invKindOf(v.def);
        if (kind === 'man') continue;
        if (kind === 'beast' && Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z) - (v.radius ?? 0.35) > row.beast.reach) continue;
      }
      if (!inArea(f, row, v, frac) || !canSee(f, v)) continue;
      hit.push(v);
      invHit(f, row, v, frame, kind);
    }
  }

  /** The release (once, at S): the ward, the heal, the aura, the torch's fuel, the ground fire; the release event. */
  function invRelease(f, row, frame) {
    istats.releases++;
    const ws = wisScale(f.attrs?.wis);
    if (row.ward) raiseWard(f, { ward: row.ward, id: row.inv }, frame);
    if (row.clearsFear && typeof f.fear === 'number' && !(f.dread > 0)) f.fear = 0;
    if (row.fireBoost) f.fireBoost = { left: row.fireBoost.hits, mul: row.fireBoost.mul };
    // W-34f "királyok keze": the empowered athelas heals 25 % at once, then the heal over time
    if (row.healNow) {
      const now = row.healNow * f.hpMax * ws;
      f.hp = Math.min(f.hpMax, f.hp + now);
      emit('combat:heal', { frame, id: f.id, player: f.player, item: row.inv, amount: now, now: true });
    }
    if (row.heal) {
      const total = row.heal.frac * f.hpMax * ws;
      const h = f.invHeal || (f.invHeal = { perFrame: 0, until: 0, total: 0 });
      h.perFrame = total / row.heal.frames;
      h.until = frame + row.heal.frames;
      h.total = total;
      istats.healed++;
      if (row.cleanse) {
        for (const k of ['cold', 'sleep', 'fear']) if (typeof f[k] === 'number') f[k] = 0;
        f.blackBreath = false;
        f.morgulWound = false;
        emit('combat:cleanse', { frame, id: f.id, player: f.player, item: row.inv });
      }
      emit('combat:heal', { frame, id: f.id, player: f.player, item: row.inv, amount: total, over: row.heal.frames });
    }
    if (row.aura) {
      const au = f.invAura || (f.invAura = { from: 0, until: 0, r: 0, fear0: 0, row: null });
      au.from = frame;
      au.until = frame + row.aura.frames;
      au.r = row.aura.r;
      au.fear0 = typeof f.fear === 'number' ? f.fear : 0;
      au.row = row;
      istats.auras++;
      emit('combat:aura', { frame, id: f.id, player: f.player, on: true, until: au.until, r: au.r, inv: row.inv });
    }
    if (row.fuel && f.torchFuel != null) f.torchFuel = Math.max(0, f.torchFuel - row.fuel);
    // W-34g: the invocations II
    if (row.heroBuff) raiseCry(f, row, frame);
    if (row.blade) raiseBladeWard(f, row, frame);
    if (row.camp) placeCamp(f, row, frame);
    if (row.channel) startSong(f, row, frame);
    if (row.staminaFull && f.stamina) f.stamina.value = f.stamina.max; // W-34d (H-4)
    if (row.groundFire) {
      const g = grounds[0].live ? grounds[1] : grounds[0];
      const yaw = f.actor.yaw;
      g.live = true;
      g.x = f.actor.x + Math.sin(yaw) * row.groundFire.at;
      g.z = f.actor.z + Math.cos(yaw) * row.groundFire.at;
      g.y = f.actor.y;
      g.r = row.groundFire.r;
      g.until = frame + row.groundFire.frames;
      g.every = row.groundFire.every;
      g.next = frame + g.every;
      g.owner = f;
      g.row = row;
      emit('combat:invocation', { phase: 'groundFire', frame, id: row.inv, fid: f.id, x: g.x, y: g.y, z: g.z, r: g.r, until: g.until });
    }
    emit('combat:spell', { phase: 'release', id: row.inv, inv: true, fx: row.fx, level: row.level, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw });
  }

  // ------------------------------------------------------------------------------------- W-34g: invocations II
  /** Elendil's cry: the hero's buff (+ the empowered hyper armour and focus gain), NY-14's focus. */
  function raiseCry(f, row, frame) {
    const hb = row.heroBuff;
    const b = f.cryBuff || (f.cryBuff = { from: 0, until: 0, poise: 0, regenPct: 0, hyperUntil: -1, focusMul: 1, focusUntil: -1 });
    b.from = frame;
    b.until = frame + hb.frames;
    b.poise = hb.poise;
    b.regenPct = hb.regenPct;
    b.hyperUntil = hb.hyper ? frame + hb.hyper : -1;
    b.focusMul = hb.focusMul || 1;
    b.focusUntil = hb.focusMul ? frame + (hb.hyper || hb.frames) : -1;
    emit('combat:cryBuff', { frame, id: f.id, player: f.player, on: true, until: b.until, hyperUntil: b.hyperUntil });
    if (f.mods && f.mods.elendilFocus > 0 && world.focus && f.focus) world.focus.gain(f, 'elendil', frame, { n: f.mods.elendilFocus });
  }
  /** The blade ward on the hero's weapon (resolve.js reads it on every hero blow). */
  function raiseBladeWard(f, row, frame) {
    const bl = row.blade;
    const w = f.bladeWard || (f.bladeWard = { from: 0, until: 0, mul: 1, firstLeft: 0, firstMul: 1, fearCut: 0, fearR: 0, hits: 0 });
    w.from = frame;
    w.until = frame + bl.frames;
    w.mul = bl.mul;
    w.firstMul = bl.firstStance || 1;
    w.firstLeft = w.firstMul > 1 ? 1 : 0;
    w.fearCut = bl.fearCut || 0;
    w.fearR = bl.fearR || 0;
    w.hits = 0;
    emit('combat:bladeWard', { frame, id: f.id, player: f.player, on: true, until: w.until, emp: !!row.focusEmp });
  }
  /** The camps of the watch fire (a fixed pool; `max` per owner: the oldest goes out). */
  const camps = [];
  for (let i = 0; i < CAMP_POOL; i++) camps.push({ idx: i, live: false, x: 0, y: 0, z: 0, r: 0, from: 0, until: 0, owner: null, row: null, fearDps: 0, undeadDps: 0, fireArrows: false });
  function campOut(c, frame) {
    c.live = false;
    emit('combat:watchFire', { phase: 'out', frame, idx: c.idx, fid: c.owner ? c.owner.id : null, x: c.x, y: c.y, z: c.z });
  }
  function placeCamp(f, row, frame) {
    const cp = row.camp;
    let mine = 0;
    let oldest = null;
    let free = null;
    for (const c of camps) {
      if (c.live && c.owner === f) {
        mine++;
        if (!oldest || c.from < oldest.from) oldest = c;
      } else if (!c.live && !free) free = c;
    }
    let c = free;
    if (mine >= cp.max || !c) {
      c = oldest || camps[0];
      if (c.live) campOut(c, frame);
    }
    const yaw = f.actor.yaw;
    c.live = true;
    c.x = f.actor.x + Math.sin(yaw) * cp.at;
    c.z = f.actor.z + Math.cos(yaw) * cp.at;
    c.y = f.actor.y;
    c.r = cp.r;
    c.from = frame;
    c.until = frame + cp.frames;
    c.owner = f;
    c.row = row;
    c.fearDps = cp.fearDps;
    c.undeadDps = cp.undeadDps;
    c.fireArrows = !!cp.fireArrows;
    istats.camps++;
    emit('combat:watchFire', { phase: 'lit', frame, idx: c.idx, fid: f.id, x: c.x, y: c.y, z: c.z, r: c.r, until: c.until, emp: !!row.focusEmp });
  }
  /** Gilthoniel: the circle starts with the song (it follows the singer while the channel runs). */
  function startSong(f, row, frame) {
    const sg = f.song || (f.song = { live: false, singing: false, x: 0, z: 0, y: 0, r: 0, from: 0, until: 0, row: null, focusAt: 0 });
    sg.live = true;
    sg.singing = true;
    sg.x = f.actor.x;
    sg.z = f.actor.z;
    sg.y = f.actor.y;
    sg.r = row.channel.r;
    sg.from = frame;
    sg.until = Infinity;
    sg.row = row;
    sg.focusAt = frame;
    istats.songs++;
    emit('combat:song', { phase: 'start', frame, id: f.id, player: f.player, r: sg.r, emp: !!row.focusEmp });
  }
  /** One frame of the song's channel (the hit step, castLive): the drain, the stick, the end. */
  function songChannel(f, a, row, tau, frame) {
    const ch = row.channel;
    let why = null;
    if (f.stamina) {
      f.stamina.value -= ch.drain / 60;
      if (f.stamina.value <= 0) {
        f.stamina.value = 0;
        why = 'stamina';
      }
    }
    if (!why && !(ch.walk > 0) && (f.stickMag || 0) > ch.moveStop && tau > 0) why = 'move';
    if (!why && tau >= a.A - 1) why = 'full';
    if (!why) return;
    if (why !== 'full') {
      // the recovery at once: A ends on this frame (actions.js reads activeEnd / endT)
      a.A = tau + 1;
      a.activeEnd = a.S + a.A;
      a.endT = a.activeEnd + a.R;
    }
    a.chEnd = frame;
    endSong(f, frame, why);
  }
  function endSong(f, frame, why) {
    const sg = f.song;
    if (!sg || !sg.singing) return;
    sg.singing = false;
    const linger = sg.row && sg.row.channel.linger;
    if (linger > 0 && why !== 'hit') sg.until = frame + linger;
    else sg.live = false;
    emit('combat:song', { phase: 'end', frame, id: f.id, player: f.player, why, linger: sg.live ? sg.until - frame : 0 });
  }
  /** Pushes `v` out of a circle (x, z, r) (the aura's rule: a short knock to the edge). */
  function pushOut(v, x, z, r, d) {
    if (v.act.kind === 'critted' || (v.knock && v.knock.f < v.knock.frames)) return false;
    INV_KNOCK.aura.dist = Math.max(0.3, r - d + (v.radius ?? 0.35) + 0.4);
    startKnockback(v, 'aura', x, z, INV_KNOCK);
    return true;
  }
  /** Every step: the song circles, the cry's buff end, the ward's end, the camps. */
  function invStepII(frame) {
    const P = world.players;
    const F = world.fighters;
    for (let i = 0; i < P.length; i++) {
      const f = P[i];
      const cb = f.cryBuff;
      if (cb && cb.until > 0 && frame >= cb.until) {
        cb.until = 0;
        emit('combat:cryBuff', { frame, id: f.id, player: f.player, on: false });
      }
      const bw = f.bladeWard;
      if (bw && bw.until > 0 && (frame >= bw.until || !f.alive)) {
        bw.until = 0;
        emit('combat:bladeWard', { frame, id: f.id, player: f.player, on: false });
      }
      const sg = f.song;
      if (!sg || !sg.live) continue;
      if (sg.singing) {
        // the singer was interrupted (a hit, a roll, the death): the song ends with its action
        const a = f.act;
        if (!f.alive || a.kind !== 'cast' || !a.row || !a.row.channel) endSong(f, frame, 'hit');
        else {
          sg.x = f.actor.x;
          sg.z = f.actor.z;
          sg.y = f.actor.y;
        }
      } else if (frame >= sg.until) {
        sg.live = false;
        emit('combat:song', { phase: 'gone', frame, id: f.id, player: f.player });
      }
      if (!sg.live) continue;
      const ch = sg.row.channel;
      const ws = wisScale(f.attrs?.wis);
      const tick = frame - sg.focusAt >= Math.round(60 / Math.max(1, ch.focusPerSec));
      if (tick) sg.focusAt = frame;
      for (let k = 0; k < P.length; k++) {
        const p = P[k];
        if (!p.alive || Math.hypot(p.actor.x - sg.x, p.actor.z - sg.z) > sg.r || Math.abs(p.actor.y - sg.y) > BAND) continue;
        p.hp = Math.min(p.hpMax, p.hp + ((ch.hpPct / 100) * p.hpMax * ws) / 60);
        if (tick && world.focus && p.focus) world.focus.gain(p, 'song', frame, { n: 1 });
      }
      if ((frame - sg.from) % AURA_PUSH_EVERY === 0) {
        for (let k = 0; k < F.length; k++) {
          const v = F[k];
          if (v === f || !v.alive || v.team === f.team || !songShyOf(v.def)) continue;
          const d = Math.hypot(v.actor.x - sg.x, v.actor.z - sg.z);
          if (d - (v.radius ?? 0.35) >= sg.r || Math.abs(v.actor.y - sg.y) > BAND) continue;
          if (pushOut(v, sg.x, sg.z, sg.r, d)) istats.songPushes++;
        }
      }
    }
    // the watch fires
    for (let i = 0; i < camps.length; i++) {
      const c = camps[i];
      if (!c.live) continue;
      if (frame >= c.until) {
        campOut(c, frame);
        continue;
      }
      for (let k = 0; k < P.length; k++) {
        const p = P[k];
        if (!p.alive || typeof p.fear !== 'number' || p.dread > 0) continue;
        if (Math.hypot(p.actor.x - c.x, p.actor.z - c.z) <= c.r && Math.abs(p.actor.y - c.y) <= BAND) p.fear = Math.max(0, p.fear - c.fearDps / 60);
      }
      const push = (frame - c.from) % AURA_PUSH_EVERY === 0;
      for (let k = 0; k < F.length; k++) {
        const v = F[k];
        if (!v.alive || v.team === c.owner.team) continue;
        const d = Math.hypot(v.actor.x - c.x, v.actor.z - c.z);
        if (d - (v.radius ?? 0.35) >= c.r || Math.abs(v.actor.y - c.y) > BAND) continue;
        if (fireShyOf(v.def)) {
          if (push && pushOut(v, c.x, c.z, c.r, d)) istats.campPushes++;
        } else if (c.undeadDps > 0 && isUndead(v) && !v.infiniteHp && !v.boss) {
          v.hp = Math.max(1, v.hp - c.undeadDps / 60);
          istats.campBurn++;
        }
      }
    }
  }

  /** W-34g: the flame sweep III's strip row (a small flame — the ground fire's tick row reads `groundFire`). */
  const STRIP_ROWS = new WeakMap();
  function stripRowOf(row) {
    let r = STRIP_ROWS.get(row);
    if (!r) {
      r = Object.freeze({ id: 'flameSweepStrip', inv: 'flameSweep', type: 'fire', dmg: 0, stance: 0, knock: 'light', feel: 'light', groundFire: row.groundStrip, variant: 'ground' });
      STRIP_ROWS.set(row, r);
    }
    return r;
  }
  /** A ground fire ahead of `f` (the torch fire III's pool of 2). */
  function groundAt(f, row, frame) {
    const gf = row.groundFire;
    const g = grounds[0].live ? grounds[1] : grounds[0];
    const yaw = f.actor.yaw;
    g.live = true;
    g.x = f.actor.x + Math.sin(yaw) * gf.at;
    g.z = f.actor.z + Math.cos(yaw) * gf.at;
    g.y = f.actor.y;
    g.r = gf.r;
    g.until = frame + gf.frames;
    g.every = gf.every;
    g.next = frame + g.every;
    g.owner = f;
    g.row = row;
    emit('combat:invocation', { phase: 'groundFire', frame, id: row.inv, fid: f.id, x: g.x, y: g.y, z: g.z, r: g.r, until: g.until });
  }

  /** Every step: the heal over time, the aura, the burns, the ground fires. */
  function invStepLasting(frame) {
    invStepII(frame);
    const P = world.players;
    for (let i = 0; i < P.length; i++) {
      const f = P[i];
      const h = f.invHeal;
      if (h && frame < h.until) {
        if (!f.alive) h.until = 0;
        else f.hp = Math.min(f.hpMax, f.hp + h.perFrame);
      }
      const au = f.invAura;
      if (!au || au.until <= 0) continue;
      if (frame >= au.until || !f.alive) {
        au.until = 0;
        emit('combat:aura', { frame, id: f.id, player: f.player, on: false, inv: au.row ? au.row.inv : null });
        continue;
      }
      // no fear builds up inside the light (it may still fall)
      if (typeof f.fear === 'number') {
        if (f.fear > au.fear0) f.fear = au.fear0;
        else au.fear0 = f.fear;
      }
      const F = world.fighters;
      const ar = au.row.aura;
      const push = (frame - au.from) % AURA_PUSH_EVERY === 0;
      for (let k = 0; k < F.length; k++) {
        const v = F[k];
        if (v === f || !v.alive || v.team === f.team) continue;
        if (invKindOf(v.def) !== 'dread') continue;
        const d = Math.hypot(v.actor.x - f.actor.x, v.actor.z - f.actor.z);
        if (d - (v.radius ?? 0.35) >= au.r || Math.abs(v.actor.y - f.actor.y) > BAND) continue;
        // a barrow-wight burns inside (15 / s)
        if (ar.wightDps > 0 && /wight/.test(v.def?.id || '') && !v.infiniteHp) v.hp = Math.max(1, v.hp - ar.wightDps / 60);
        // the dread kinds do not step in: pushed out to the edge (not held in a critical)
        if (push && v.act.kind !== 'critted' && !(v.knock && v.knock.f < v.knock.frames)) {
          INV_KNOCK.aura.dist = Math.max(0.3, au.r - d + (v.radius ?? 0.35) + 0.4);
          startKnockback(v, 'aura', f.actor.x, f.actor.z, INV_KNOCK);
          istats.auraPushes++;
        }
      }
    }
    // the burns (the flame's damage over time)
    for (let i = burning.length - 1; i >= 0; i--) {
      const v = burning[i];
      const b = v.invBurn;
      if (!b || frame >= b.until || !v.alive) {
        burning.splice(i, 1);
        continue;
      }
      v.hp -= b.perFrame;
      if (frame % 30 === 0) istats.burnTicks++;
      if (v.hp <= 0) {
        v.hp = 0;
        burning.splice(i, 1);
        startDeath(v, frame);
        emit('combat:spellHit', { frame, id: b.owner ? b.owner.id : null, victim: v.id, spell: 'invTorchFire', inv: true, variant: 'burn', damage: b.perFrame, lethal: true });
      }
    }
    // the ground fires
    for (let i = 0; i < grounds.length; i++) {
      const g = grounds[i];
      if (!g.live) continue;
      if (frame >= g.until) {
        g.live = false;
        emit('combat:invocation', { phase: 'groundFireEnd', frame, id: g.row.inv, fid: g.owner.id });
        continue;
      }
      if (frame < g.next) continue;
      g.next = frame + g.every;
      const F = world.fighters;
      const gr = groundRowOf(g.row);
      for (let k = 0; k < F.length; k++) {
        const v = F[k];
        if (v === g.owner || !v.alive || v.team === g.owner.team) continue;
        if (isInvulnerable(v) || v.act.kind === 'critted') continue;
        if (Math.hypot(v.actor.x - g.x, v.actor.z - g.z) - (v.radius ?? 0.35) > g.r || Math.abs(v.actor.y - g.y) > BAND) continue;
        istats.groundTicks++;
        invHit(g.owner, gr, v, frame, null, g.x, g.z);
      }
    }
  }

  const sp = {
    stats,
    istats,
    grounds,
    camps, // W-34g: the watch fires (FX / QA)

    /** LB with a staff (controller.js; the stamina > 0 check is the controller's, as for every action). */
    cast(f, frame, s = null) {
      const cat = catalystOf(f);
      const row = selectedSpell(f);
      const why = castBlock(f, row);
      if (why) {
        stats.refused++;
        emit('combat:spellRefused', { frame, id: f.id, player: f.player, spell: row ? row.id : null, reason: why });
        return null;
      }
      if (f.crouch && f.crouch.on && !f.crouch.tryStand('heavy', frame)) return null; // stands up first, or no room
      const tgt = world.lockTargetOf(f);
      let turnYaw = null;
      if (tgt) {
        const ta = tgt.actor || tgt;
        const dx = ta.x - f.actor.x;
        const dz = ta.z - f.actor.z;
        if (dx * dx + dz * dz > 1e-8) turnYaw = yawOf(dx, dz);
      } else if (s && s.mag > 0.5) turnYaw = s.yaw;
      f.chain.index = 0;
      f.speed = 0;
      f.sprintFrames = 0;
      f.spellHit ||= [];
      f.spellHit.length = 0;
      // W-21c: a foe close ahead → the close variant (the fire's flame cone instead of the fireball)
      let use = row;
      if (row.close && closeFoe(f, row, tgt)) {
        use = CLOSE_ROWS[row.id];
        stats.close++;
      }
      const a = startCast(f, use, { frame, catalyst: cat, hand: cat === f.main ? 'main' : 'off', turnYaw, target: tgt, map: MAPS.MAP_PLAIN });
      if (row.uses != null && f.spellUses) f.spellUses[row.id] = Math.max(0, (f.spellUses[row.id] ?? 0) - 1);
      stats.casts++;
      emit('combat:spell', { phase: 'cast', id: row.id, variant: use.variant || null, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, stamina: f.stamina ? f.stamina.value : 0 });
      return a;
    },

    /** The next (dir 1) / previous filled spell slot; returns the selected id. */
    next(f, frame, dir = 1) {
      const slots = f.spellSlots;
      if (!slots || !slots.length) return null;
      const n = slots.length;
      let i = f.spellIdx ?? 0;
      for (let k = 0; k < n; k++) {
        i = (i + dir + n) % n;
        if (slots[i]) break;
      }
      if (!slots[i]) return null;
      if (i !== f.spellIdx) {
        f.spellIdx = i;
        stats.switches++;
        emit('combat:spellSwitch', { frame, id: f.id, player: f.player, spell: slots[i], idx: i });
      }
      return slots[i];
    },

    /**
     * LB while the barrow-wight holds the hero (the hero 'critted', TERV 6.5 #1): a selected spell with `breaksGrab` and
     * the stamina for it → its area at once (the call needs no wind-up): the wight falters and lets go (its AI ends
     * the hold when its own action is interrupted). Returns true when it broke out.
     */
    grabBreak(f, frame) {
      const row = selectedSpell(f);
      if (!row || !row.breaksGrab) return false;
      const why = castBlock(f, row);
      if (why) {
        stats.refused++;
        emit('combat:spellRefused', { frame, id: f.id, player: f.player, spell: row.id, reason: why });
        return false;
      }
      const cat = catalystOf(f);
      if (f.stamina) {
        f.stamina.spend(row.stam || 0, row.id, frame);
        f.stamina.release(); // D-47: the 18 f delay starts now (the recovery that follows blocks it again)
      }
      if (row.uses != null && f.spellUses) f.spellUses[row.id] = Math.max(0, (f.spellUses[row.id] ?? 0) - 1);
      grabList.length = 0;
      const holder = f.act.target;
      reach(f, row, cat, 1, frame, grabList);
      // the holder itself is always reached (it is face to face with the hero) — undead or not, the call startles it
      if (holder && holder.alive && grabList.indexOf(holder) < 0 && holder.team !== f.team) {
        grabList.push(holder);
        spellHit(f, row, cat, holder, frame);
      }
      // the grasp breaks even when the holder is immune to the stagger now (or a boss: a short one) — its hold ends
      // when its own action is interrupted
      if (holder && holder.alive && holder.act.kind === 'attack') {
        startEnemyReaction(holder, 'flinch', frame, holder.boss ? GRAB_BREAK_BOSS : row.fear || GRAB_BREAK_BOSS, 'fear');
        startKnockback(holder, 'light', f.actor.x, f.actor.z);
      }
      stats.casts++;
      stats.grabBreaks++;
      // when the hold lets go (the wight's AI, later in this step) the call's recovery plays (the controller: afterGrab)
      f.spellAfter = { id: row.id, until: frame + 6 };
      if (row.ward) raiseWard(f, row, frame); // W-21c: the call out of the grasp raises the shield as well
      emit('combat:spell', { phase: 'grabBreak', id: row.id, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, holder: holder ? holder.id : null });
      return true;
    },

    /**
     * The hero is free again after a grasp-breaking call (within a few frames): the call's recovery — the timeline and
     * the clip from the end of its release (no second effect, no cost; the stamina waits for its end, D-47).
     */
    afterGrab(f, frame) {
      const p = f.spellAfter;
      f.spellAfter = null;
      if (!p || frame > p.until) return null;
      const row = SPELLS[p.id];
      const cat = catalystOf(f);
      if (!row || !cat) return null;
      return startCast(f, row, { frame, catalyst: cat, hand: cat === f.main ? 'main' : 'off', noCost: true, t0: row.S + row.A, map: MAPS.MAP_PLAIN });
    },

    /** W-21c: the bolt pool (FX / QA read it: live, pid, row, x / y / z, px / py / pz, vx / vy / vz). */
    bolts,

    /** W-34b: the invocation button was pressed (a 12 f memory; started in the hit step when the hero is free). */
    press(f, frame) {
      if (!f.inv) return false;
      f.invPress = frame;
      return true;
    },

    /** W-34b: starts the selected invocation now (null: refused — 'combat:spellRefused' { inv: true, reason }). */
    invoke(f, frame, s = null) {
      const row = selectedInvocation(f);
      const why = invocationBlock(f, row);
      if (why) {
        istats.refused++;
        emit('combat:spellRefused', { frame, id: f.id, player: f.player, spell: row ? row.inv : null, inv: true, reason: why });
        return null;
      }
      if (f.crouch && f.crouch.on && !f.crouch.tryStand('heavy', frame)) return null; // stands up first, or no room
      const tgt = world.lockTargetOf(f);
      let turnYaw = null;
      if (tgt) {
        const ta = tgt.actor || tgt;
        const dx = ta.x - f.actor.x;
        const dz = ta.z - f.actor.z;
        if (dx * dx + dz * dz > 1e-8) turnYaw = yawOf(dx, dz);
      } else if (s && s.mag > 0.5) turnYaw = s.yaw;
      f.chain.index = 0;
      f.speed = 0;
      f.sprintFrames = 0;
      f.spellHit ||= [];
      f.spellHit.length = 0;
      const a = startCast(f, row, { frame, catalyst: null, hand: 'off', turnYaw, target: tgt, map: MAPS.MAP_PLAIN });
      // W-34g (NY-15): the "dac" makes the next Elbereth free
      const free = freeCall(f, row);
      if (free) {
        f.freeElbereth = false;
        istats.free++;
        emit('combat:talent', { frame, id: f.id, player: f.player, talent: 'NY-15', what: 'freeElbereth' });
      }
      const left = free ? f.inv.charges[row.inv] ?? 0 : Math.max(0, (f.inv.charges[row.inv] ?? 0) - 1);
      f.inv.charges[row.inv] = left;
      if (f.inv.store && f.inv.store.charges) f.inv.store.charges[row.inv] = left; // (the save block: kept between sessions)
      // W-34g: the watch fire spends a tinderbox charge and 1 tow (when the hero keeps count of them)
      if (row.needs === 'tinder') {
        if (typeof f.tinder === 'number') f.tinder = Math.max(0, f.tinder - 1);
        if (typeof f.spendItem === 'function') f.spendItem('tow', 1);
      }
      istats.casts++;
      emit('combat:spell', { phase: 'cast', id: row.inv, inv: true, fx: row.fx, level: row.level, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, stamina: f.stamina ? f.stamina.value : 0 });
      emit('combat:invocation', { phase: 'charges', frame, id: row.inv, fid: f.id, player: f.player, left });
      return a;
    },

    /** W-34b: the next (dir 1) / previous filled invocation slot; returns the selected id. */
    nextInvocation(f, frame, dir = 1) {
      const I = f.inv;
      if (!I) return null;
      const n = I.slots.length;
      let i = I.idx ?? 0;
      for (let k = 0; k < n; k++) {
        i = (i + dir + n) % n;
        if (I.slots[i]) break;
      }
      if (!I.slots[i]) return null;
      if (i !== I.idx) {
        I.idx = i;
        if (I.store) I.store.sel = i;
        istats.switches++;
        emit('combat:spellSwitch', { frame, id: f.id, player: f.player, spell: I.slots[i], idx: i, inv: true });
      }
      return I.slots[i];
    },

    /** The hit step: every live release reaches the targets of its area at this frame; the bolts fly. */
    step(frame) {
      const P = world.players;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        // the light shield ran out
        if (f.ward && f.ward.until === frame) emit('combat:ward', { frame, id: f.id, player: f.player, on: false, until: f.ward.until, spell: f.ward.spell });
        // W-34d (TU-12): under the light shield the fear meter falls
        if (f.ward && f.ward.fearDecay > 0 && frame < f.ward.until && typeof f.fear === 'number' && !(f.dread > 0)) f.fear = Math.max(0, f.fear - f.ward.fearDecay / 60);
        // W-34b: the invocation press (its memory) starts it once the hero is free
        if (f.invPress >= 0 && f.inv) {
          if (frame - f.invPress > INV_MEMORY) f.invPress = -1;
          else if (invocationAllowed(f)) {
            f.invPress = -1;
            sp.invoke(f, frame);
          }
        }
        // W-34g (flameSweep III): the swing leaves a burning strip ahead once its blow is over
        const fa = f.act;
        if (fa.kind === 'attack' && fa.row && fa.row.groundStrip && fa.t === fa.activeEnd && fa.stripAt !== fa.start) {
          fa.stripAt = fa.start;
          groundAt(f, stripRowOf(fa.row), frame);
        }
        if (!castLive(f)) continue;
        const a = f.act;
        const row = a.row;
        const tau = a.t - a.S;
        if (row.inv) {
          // W-34b: an invocation — its release, then its area (the call's ring / the flame's cone) over A
          if (tau === 0) invRelease(f, row, frame);
          if (row.channel) songChannel(f, a, row, tau, frame); // (W-34g: Gilthoniel's song)
          if (row.area) {
            f.spellHit ||= [];
            // W-34f "tűzvihar": the empowered flame in waves — the hit list renewed per wave, each wave the plain A
            const W = row.waves;
            if (W) {
              const k = tau % W.every;
              if (k === 0 && tau > 0) {
                f.spellHit.length = 0;
                emit('combat:spell', { phase: 'release', id: row.inv, inv: true, fx: row.fx, level: row.level, frame, player: f.player, fid: f.id, x: f.actor.x, y: f.actor.y, z: f.actor.z, yaw: f.actor.yaw, wave: tau / W.every });
              }
              if (k < W.A0) invReach(f, row, (k + 1) / W.A0, frame, f.spellHit);
            } else invReach(f, row, (tau + 1) / a.A, frame, f.spellHit);
          }
          continue;
        }
        if (tau === 0) release(f, row, frame);
        if (row.projectile) continue; // (a bolt has no area: it flies on its own)
        f.spellHit ||= [];
        reach(f, row, a.weapon, (tau + 1) / a.A, frame, f.spellHit);
      }
      stepBolts(frame);
      invStepLasting(frame);
    },
  };
  return sp;
}
