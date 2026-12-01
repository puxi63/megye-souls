// The hero: an actor (actor.js) with the W-03 ranger model, the player fighter of W-06 (its controller reads the W-02
// intent), the W-07 camera rig following it and the W-04 clips mapped onto its actions.
//
//   const hero = await createPlayer(ctx, env, { x, z, yaw });
//   hero.fighter (team 'player', player 0) · hero.subject (what the camera rig follows) · hero.stepAnim(frame)
//   hero.respawn(at?)  back to the spawn point (or `at` = { x, z, yaw }: W-19's last fire) with full HP / stamina /
//                      flasks (`hero.flaskMax`, W-19; else the ranger's 4). The sandbox does it 3 s after a death unless
//                      `hero.autoRespawn` is false (W-19: the progression offers "Újra" instead).
//   hero.setGarb(kind)                     W-27a: the white burial garb over the body (`shroud`) or null
//   await hero.setWeapons(mainId, offId)   W-19: the props in the hands and the carry pose follow an equipment change
//                      (the fighter's own equipment is set by src/progression — combat/actions.js equip)
//
// Animation (W-04 clips; the attack clips come with W-08b): free movement → the locomotion blendspace (walk / jog /
// sprint by speed; lock-on: the strafe set), roll → roll_f, backstep → backstep, jump → jump_start / jump_air / land,
// reactions: short = additive hit_front, medium = hit_front, long = hit_head, knockdown / launch = hit_knockdown →
// getup, death → death. Attacks: actor.js attackClipOf() — the W-08b clips (HERO_ATTACK_CLIPS, each names its
// frames.js row) play on the base layer; a row without a clip falls back to the placeholder upper-body swing. While a
// heavy is held at its charge gate the clip is held (frozen, the weapon hand trembling). Weapons (W-08b): the prop
// GLBs of assets/props/weapons in the W-03 sockets — the main weapon (`&weapon=dagger | mace | greatsword` in the
// sandbox: the hunting knife / bronze mace / greatsword instead of the sword) in weapon_r, the torch in weapon_l (not
// with the two-handed greatsword) — on the hero's own character material (hit flash, camera dither) and on its LOD;
// `hero.weapons` holds them (the placeholder meshes stay as the fallback). W-17a: the carry pose follows the weapon
// (HERO_HOLDS: the mace hanging, the greatsword shouldered with the left arm free).
// W-17c: the special weapons (`&weapon=western | brittle`, `&dual=1` the second westernesse dagger in the left hand),
// the ability clips (ability_*: the attacks on the base layer by their row; the stance on the base layer; the torch
// raise / relight on the upper body), the dual daggers' carry / parry, the items (drink_flask / use_athelas on the
// upper body, the left hand — the torch hangs on the belt meanwhile; with a shield or the second dagger the right
// hand, the main weapon put away for the drink; drink_empty when the flask is empty) with their props (the herb flask,
// the athelas sprig) shown between the clip's propOn / propOff; the raised torch's light 8 → 11 m; the brittle sword
// vanishes when it breaks (the shards are hit.js'); `&fuel=` / `&tinder=` start the torch fuel / the tinderbox.
// W-17d (TERV 5.6, K-18 / K-22, K-29): the staff — `&staff=l` in the left hand (the torch's place: the torch on the belt,
// K-23; the right hand keeps its weapon), `&weapon=staff` two-handed in the right hand; its carry (staff_hold_carry_l /
// twohand_hold_staff), its melee clips (staff_*), the spell clips (spell_*: the upper body, the staff in the LEFT hand —
// a two-handed staff moves to the left hand for the cast), the staff's faint glow at its head (and the strong one after
// the light spell), the spell FX and sound (src/fx/spells.js), the HUD's spell slot (`hero.spellView`). The sandbox's
// spells: `&spells=elbereth,light,fire,song` (default with a staff: the three of the staff), `&wis=N` (Bölcsesség),
// `&songs=N` (the song's uses; default 1, back on respawn), `&botspell=N` (QA / bench: the next spell every N frames).
// Crouch (W-16c, K-19; src/actors/crouch.js): `hero.crouch` — C / L3 toggles, auto-crouch under a low ceiling; the
// capsule 1.85 → 0.85 m, the camera pivot 1.45 → 0.55 m, the hurtbox and the animation (the crouch set of
// animator.js: crouch_idle / crouch_walk, the overlay under an attack clip) follow its 10-frame transition.
import * as THREE from 'three';
import { getAnimWorld } from '../anim/anim.js';
import { getCameraRig } from '../camera/camera.js';
import { getCombatWorld } from '../combat/combat.js';
import { classTable, endAction, phaseOf } from '../combat/actions.js';
import { catalystOf, offHandKind, torchLit, torchPlace, torchRaised } from '../combat/weapons.js';
import { selectedSpell, spellReady } from '../combat/spells.js';
import { items as ITEM_ROWS, reactions as REACTIONS } from '../data/frames.js';
import { SPELLS, STAFF_SPELLS } from '../data/spells.js';
import { SPELL_TEXT } from '../data/strings.hu.js';
import { createSpellFx } from '../fx/spells.js';
import { createStealthFx } from '../fx/stealth.js';
import { thrStone as THROWN_STONE } from '../data/skills/thrown.js';
import { RANGER } from '../data/player.js';
import { WEAPONS } from '../data/weapons.js';
import { createCustomHurtbox } from '../phys/hurtbox.js';
import { attackClipOf, createActor } from './actor.js';
import { ART_LEVELS } from '../data/skills/focus.js';
import { attachCrouch, CROUCH_HURTBOX } from './crouch.js';
import { SHOULDER_BLEND, shoulderBlendIn, shoulderCarry } from './hero-carry.js';
import { createBodyLife } from '../anim/hitlife.js';
import { arcProgress } from '../combat/hitbox.js';
import { ensureThrowState } from '../combat/throw.js';
import { createThrowView } from '../combat/throw-view.js';
import { createHeroBow } from './hero-bow.js'; // W-17e
import { STEALTH } from '../data/skills/stealth.js';
import { createXray } from '../fx/xray.js';

const R2D = 180 / Math.PI;
const easeInOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const weaponClass = (id) => WEAPONS[id]?.class || 'sword';

/** Sandbox respawn delay after the hero's death (frames). */
export const RESPAWN_FRAMES = 180;

/** W-22: the frozen hero's tremble direction (sideways; the animator's hitstop shake). */
const FROZEN_SHAKE = [1, 0];

/** The stagger reaction → clip and layer. */
const REACTION_CLIPS = Object.freeze({
  short: { name: 'hit_front', additive: true },
  medium: { name: 'hit_front' },
  long: { name: 'hit_head' },
  knockdown: { name: 'hit_knockdown', then: 'getup', thenAt: 60 },
  launch: { name: 'hit_knockdown', then: 'getup', thenAt: 60 },
  // W-22 (TERV 4.7): asleep by the wight's chant — it sinks down and lies (the getup at frames.js reactions.asleep.getupAt);
  // frozen by the cold — the body stiffens in its pose and trembles (an animation freeze, no clip)
  asleep: { name: 'hit_knockdown', then: 'getup', thenAt: REACTIONS.asleep.getupAt },
  frozen: { freeze: REACTIONS.frozen.total, shakeCm: 0.35 },
});

/** The hero's attack clips (W-08b, assets/anims/humanoid27; their `row` field maps them to the frames.js rows). */
export const HERO_ATTACK_CLIPS = Object.freeze([
  'sword_light_1', 'sword_light_2', 'sword_light_3', 'sword_heavy', 'sword_charged', 'sword_running', 'sword_jump_light',
  'sword_jump_heavy', 'sword_roll_attack', 'sword_guard_counter',
  'dagger_light_1', 'dagger_light_2', 'dagger_light_3', 'dagger_light_4', 'dagger_heavy', 'dagger_charged', 'dagger_running',
  'dagger_jump_light', 'dagger_jump_heavy', 'dagger_roll_attack', 'dagger_guard_counter',
  'torch_swing_1', 'torch_swing_2',
  'crit_sword_riposte', 'crit_sword_backstab', 'crit_dagger_riposte', 'crit_dagger_backstab',
  'crit_sword_stomp', 'crit_dagger_stomp', // W-15: the critical stomp on the crawling hand
  // W-17a: the mace and the greatsword (tools/animedit/gen/hero-attack-specs-w17a.mjs)
  'mace_light_1', 'mace_light_2', 'mace_light_3', 'mace_heavy', 'mace_charged', 'mace_running', 'mace_jump_light',
  'mace_jump_heavy', 'mace_roll_attack', 'mace_guard_counter',
  'gs_light_1', 'gs_light_2', 'gs_heavy', 'gs_charged', 'gs_running', 'gs_jump_light', 'gs_jump_heavy', 'gs_roll_attack',
  'gs_guard_counter',
  // W-17c: the abilities (tools/animedit/gen/hero-attack-specs-w17c.mjs) — by their frames.js row
  'ability_sidestep_thrust', 'ability_stance_counter', 'ability_shieldbreaker', 'ability_knee_strike', 'ability_flame_sweep',
  // W-17d: the staff's two-handed melee (tools/animedit/gen/hero-attack-specs-w17d.mjs)
  'staff_light_1', 'staff_light_2', 'staff_heavy', 'staff_charged', 'staff_running', 'staff_jump_light', 'staff_jump_heavy',
  'staff_roll_attack', 'staff_guard_counter',
]);

/**
 * W-34a: the skill clips (tools/animedit/gen/hero-attack-specs-w34a.mjs): the arts and the throws by their frames.js
 * row (attackClipOf), the ambush variants chosen here by the cover kind (AMBUSH_CLIPS) — the victim's hedge reaction
 * (skill-ambushed-hedge) belongs to the enemies' clip set.
 */
export const HERO_SKILL_CLIPS = Object.freeze([
  'skill-ranger-thrust', 'skill-throw-knife', 'skill-throw-stone', 'skill-knife-fan', 'skill-pack-sweep', 'skill-keep-away',
  'skill-staff-sweep', 'skill-ambush-sword', 'skill-ambush-dagger', 'skill-ambush-hedge-sword', 'skill-ambush-hedge-dagger',
]);
/**
 * W-34f (tools/animedit/gen/hero-attack-specs-w34f.mjs): the 4th light of the talent (sword / mace), the EMPOWERED arts
 * and the FINISHERS — every one by its frames.js row (attackClipOf). An empowered art turns into its row on the 10th
 * frame (src/combat/focus.js): its clip then plays from that frame (`act.t`), so the two clips share their first poses.
 */
export const HERO_FOCUS_CLIPS = Object.freeze([
  'sword_light_talent', 'mace_talent_light',
  'skill-emp-ranger-thrust', 'skill-emp-shadow-step', 'skill-emp-knife-fan', 'skill-emp-quake', 'skill-emp-mountain-cleave',
  'skill-emp-mountain-cleave-2', 'skill-emp-whirlwind', 'skill-emp-spear-wall', 'skill-emp-staff-sweep', 'skill-emp-flame-ring',
  'fin-ranger-riposte-sword', 'fin-ranger-riposte-dagger', 'fin-kneel-sword', 'fin-kneel-dagger', 'fin-throw',
]);
/** W-34a: the ambush clip by its variant (data: src/data/skills/stealth.js COVER[kind].clip) and the weapon. */
export const AMBUSH_CLIPS = Object.freeze({
  rise: Object.freeze({ sword: 'skill-ambush-sword', dagger: 'skill-ambush-dagger' }),
  hedge: Object.freeze({ sword: 'skill-ambush-hedge-sword', dagger: 'skill-ambush-hedge-dagger' }),
});
/** W-34a: the hedge ambush's camera push-in on the burst (a small kick, not a cutscene: degrees, frames in / out). */
const AMBUSH_PUSH = Object.freeze({ hedge: Object.freeze([-1.6, 0, 0, 8, 26]), rise: Object.freeze([-0.8, 0, 0, 6, 18]) });

/** `&weapon=` of the sandbox → the main weapon (W-08b dagger; W-17a mace, greatsword; W-17c western, brittle). */
export const WEAPON_PARAM = Object.freeze({ sword: 'ranger-sword', dagger: 'hunting-knife', mace: 'bronze-mace', greatsword: 'ancient-greatsword', western: 'westernesse-dagger', brittle: 'brittle-ancient-sword', staff: 'wanderer-staff' });

/**
 * W-17a: a row without its own clip borrows the sword's when the frames are the same (the mace's riposte / backstab are
 * the sword's 84 / 72 f, the stomp is one row for all) — until W-17b brings crit_mace_* / crit_gs_*; otherwise the
 * placeholder swing.
 */
const CLIP_BORROW = Object.freeze({ mace: 'sword', greatsword: 'sword', staff: 'greatsword' }); // (W-17d: the staff's crits = the greatsword's two-handed ones)

/** The crouch clips (W-16c, tools/animedit/gen/hero-crouch.mjs). */
export const HERO_CROUCH_CLIPS = Object.freeze(['crouch_idle', 'crouch_walk']);
/** W-08d (K-21): the carry pose of the locomotion hold layer (tools/animedit/gen/hero-holds.mjs). */
export const HERO_HOLD_CLIP = 'hold_carry';
/**
 * W-17a: the carry pose by the main weapon's class (sword / dagger: HERO_HOLD_CLIP). The greatsword is shouldered:
 * the right arm held firmer (the blade must not wag on the shoulder), the left arm free — it swings with the gait.
 */
// W-17b: the sword has its own carry (the blade lower: in the jog hold_carry's blade rose to the horizontal) and holds
// the weapon arm a little firmer; the shouldered greatsword is held at full weight (the jog's arm swing tipped it to
// the vertical in front of the face).
const HOLD_L = Object.freeze([0.6, 0.85, 0.9, 0.92]); // = animator HOLD_WEIGHTS.l (the torch arm)
export const HERO_HOLDS = Object.freeze({
  sword: Object.freeze({ clip: 'sword_hold_carry', weights: Object.freeze({ r: Object.freeze([0.5, 0.72, 0.85, 0.95]), l: HOLD_L }) }),
  dagger: Object.freeze({ clip: HERO_HOLD_CLIP }),
  mace: Object.freeze({ clip: 'mace_hold_carry' }),
  greatsword: Object.freeze({ clip: 'gs_hold_carry', sides: Object.freeze({ l: false, r: true }), weights: Object.freeze({ r: Object.freeze([1, 1, 1, 1]), l: Object.freeze([0, 0, 0, 0]) }) }),
  // W-17d: the staff in the right hand is always two-handed (TWOHAND_HOLDS below); this is its fallback carry
  staff: Object.freeze({ clip: 'twohand_hold_staff' }),
});
/**
 * W-17b: the carry of the two-handed grip (both hands on the grip; W-10d: the sword / mace on the right shoulder, the
 * staff across the body) by the main class, the left arm's
 * own carry clip by the off-hand class (`anim.hold.clipL`: the shield on the hanging arm), and the guard poses of the
 * block (upper-body loops: the shield across the chest / the weapon across the body in both hands).
 */
// (W-10d: the sword / mace carry is twohand_shoulder_*; the W-17b twohand_hold_sword / _mace clips stay on disk — the
// brigand maul's guard is copied from twohand_hold_mace)
export const TWOHAND_HOLDS = Object.freeze({ sword: 'twohand_shoulder_sword', mace: 'twohand_shoulder_mace', staff: 'twohand_hold_staff' });
const TWOHAND_WEIGHTS = Object.freeze({ r: Object.freeze([0.85, 0.95, 1, 1]), l: Object.freeze([0.85, 0.95, 1, 1]) });
/**
 * W-10d: the sword and the mace rest on the right shoulder in the two-handed grip — held at full weight on both arms
 * (as the shouldered greatsword): the gait's arm swing must not lift the blade off the shoulder into the head / hood.
 * The staff keeps its W-17d weights.
 */
const TWOHAND_SHOULDER_WEIGHTS = Object.freeze({ r: Object.freeze([1, 1, 1, 1]), l: Object.freeze([1, 1, 1, 1]) });
export const TWOHAND_WEIGHTS_BY_CLASS = Object.freeze({ sword: TWOHAND_SHOULDER_WEIGHTS, mace: TWOHAND_SHOULDER_WEIGHTS, staff: TWOHAND_WEIGHTS });
export const OFF_HOLDS = Object.freeze({ shield: 'shield_hold_carry', dagger: 'dualdagger_hold_carry', staff: 'staff_hold_carry_l', bow: 'br_bow_carry' }); // (W-17e: the archer's carry, the shared rig)
export const BLOCK_CLIPS = Object.freeze({ shield: 'shield_block', sword: 'twohand_block_sword', mace: 'twohand_block_mace', greatsword: 'gs_block' });
/** W-17b: the shield / grip / reaction clips (tools/animedit/gen/hero-shield.mjs, hero-attack-specs-w17b.mjs). */
export const HERO_GUARD_CLIPS = Object.freeze([
  'shield_hold_carry', 'shield_block', 'shield_block_hit', 'shield_parry', 'shield_parry_m', 'shield_bash', 'shield_guard_break',
  'hero_countered', 'twohand_block_sword', 'twohand_block_mace', 'gs_block',
  'sword_hold_carry', 'crit_mace_riposte', 'crit_mace_backstab', 'crit_gs_riposte', 'crit_gs_backstab',
  // W-17c (tools/animedit/gen/hero-abilities.mjs, hero-attack-specs-w17c.mjs)
  'ability_stance', 'ability_torch_raise', 'ability_torch_relight', 'dualdagger_hold_carry', 'dualdagger_parry',
  'drink_flask', 'drink_flask_r', 'drink_empty', 'use_athelas', 'use_athelas_r',
  // W-17d (tools/animedit/gen/hero-spells.mjs, hero-attack-specs-w17d.mjs): the staff's carries, the spells
  'staff_hold_carry_l', 'twohand_hold_staff', 'spell_elbereth', 'spell_light', 'spell_fire', 'spell_song',
  // W-10d: the shouldered two-handed carry of the sword and the mace
  'twohand_shoulder_sword', 'twohand_shoulder_mace',
]);
/** W-17d: the spell clips by spell id (upper body, the staff in the left hand). */
export const SPELL_CLIPS = Object.freeze({ 'elbereth-call': 'spell_elbereth', 'staff-light': 'spell_light', 'staff-fire': 'spell_fire', 'bombadil-song': 'spell_song', 'staff-lightning': 'spell_light' }); // (W-21c: the lightning shares the light's clip)
/**
 * W-34g: the invocations' OWN clips by invocation id (tools/animedit/gen/hero-invocations.mjs; the W-34b rows borrowed
 * the staff spells' clips — SPELL_CLIPS stays the fallback). INV_FULL: the kneels own the whole body (the base layer).
 */
export const INV_CLIPS = Object.freeze({
  invElbereth: 'inv_elbereth', invAthelas: 'inv_athelas', invTorchFire: 'inv_torchfire', invElvenLight: 'inv_elvenlight',
  invElendilCry: 'inv_elendil', invGilthoniel: 'inv_gilthoniel', invBladeWard: 'inv_bladeward', invWatchFire: 'inv_watchfire',
});
export const INV_FULL = Object.freeze(['inv_athelas', 'inv_watchfire']);
/** W-17d: `&spells=` aliases of the sandbox. */
const SPELL_PARAM = Object.freeze({ elbereth: 'elbereth-call', light: 'staff-light', fire: 'staff-fire', song: 'bombadil-song', lightning: 'staff-lightning' }); // (W-21c: + lightning)
/** W-17d (K-22): the staff glow — the faint one while held, the strong one after the light spell (src/data/spells.js glow). */
export const STAFF_GLOW = Object.freeze({ fade: 30 });
/** W-17c: the item clips by item and hand (the right hand when the left arm carries a shield or the second dagger). */
const ITEM_CLIPS = Object.freeze({ flask: { l: 'drink_flask', r: 'drink_flask_r' }, athelas: { l: 'use_athelas', r: 'use_athelas_r' }, empty: { l: 'drink_empty', r: 'drink_empty' } });
/** W-17c: when the item prop is in the hand (= the clips' propOn / propOff events) and the main weapon put away (right-hand use). */
const ITEM_PROP_FRAMES = Object.freeze({ flask: [6, 36], athelas: [8, 50], empty: [4, 27] });
const ITEM_STOW_FRAMES = Object.freeze({ flask: [4, 38], athelas: [6, 54], empty: [3, 28] });
/** W-17c: the item props (tools/figbake/designs/weapons/{herb-flask,athelas-sprig}.mjs). */
const ITEM_PROPS = Object.freeze({ flask: 'assets/props/weapons/herb-flask.glb', athelas: 'assets/props/weapons/athelas-sprig.glb' });
/** W-17c (TERV 4.4): the raised torch's light reach 11 m (the hand's 8 m) and a brighter flame. */
export const RAISED_TORCH = Object.freeze({ radius: 11 / 8, light: 1.25, flame: 1.2 });
/** W-17b: reactions played on the upper body over a standing locomotion (the legs stay planted). */
const UPPER_REACTIONS = Object.freeze({ countered: 'hero_countered', guardBreak: 'shield_guard_break' });

/** Base-layer clips that play as they are while crouched (no crouch overlay: the roll is low already). */
const CROUCH_SKIP = new Set(['roll_f', 'jump_start', 'jump_air', 'fall', 'land', 'hit_knockdown', 'getup', 'death']);

/** Weapon prop GLBs (W-08b, tools/figbake/designs/weapons): weapon id → file. */
const WEAPON_PROPS = Object.freeze({
  'ranger-sword': 'assets/props/weapons/ranger-sword.glb',
  'hunting-knife': 'assets/props/weapons/hunting-knife.glb',
  'bronze-mace': 'assets/props/weapons/bronze-mace.glb', //            W-17a
  'ancient-greatsword': 'assets/props/weapons/ancient-greatsword.glb', // W-17a
  torch: 'assets/props/weapons/torch.glb',
  'round-shield': 'assets/props/weapons/round-shield.glb', //       W-17b
  'cardolan-shield': 'assets/props/weapons/cardolan-shield.glb', // W-17b
  'westernesse-dagger': 'assets/props/weapons/western-dagger.glb', //   W-17c
  'westernesse-dagger-2': 'assets/props/weapons/western-dagger.glb', // W-17c (the same blade in the left hand)
  'brittle-ancient-sword': 'assets/props/weapons/brittle-sword.glb', // W-17c
  'wanderer-staff': 'assets/props/weapons/staff.glb', //                W-17d
  cudgel: 'assets/props/weapons/brigand-club.glb', //                   W-40b (the Green Dragon's cudgel)
  'smith-hammer': 'assets/props/weapons/bronze-mace.glb', //            W-40b (the merchant's hammer)
  'old-elven-dagger': 'assets/props/weapons/hunting-knife.glb', //       W-59 (a stand-in prop until its own bake)
  'troll-hoard-blade': 'assets/props/weapons/ranger-sword.glb', //       W-59 (a stand-in prop until its own bake)
  'hunting-bow': 'assets/props/weapons/brigand-bow.glb', //             W-17e (the archer's short bow: a stand-in prop)
  'elven-short-bow': 'assets/props/weapons/brigand-bow.glb', //         W-73 (Glorfindel's bow: the same stand-in prop until its own bake)
});

/** `&shield=` of the sandbox → the off hand (W-17b). */
export const SHIELD_PARAM = Object.freeze({ round: 'round-shield', cardolan: 'cardolan-shield' });

/**
 * W-17b / K-23: where a put-away prop hangs, in the space of its holder bone (the rig's bind = character space: x the
 * hero's left, y up, z forward): the torch on the RIGHT hip (the scabbard is on the left, the shield arm too), its head
 * up and back so the flame burns behind the hip; the shield on the back (its face backwards, the boss between the
 * shoulder blades). `at` = where the prop's origin (the grip) goes, `head` = where its −z points, `up` = its +y.
 */
export const STOW = Object.freeze({
  belt: Object.freeze({ socket: 'sheath_hip', at: [-0.21, 0.02, -0.03], head: [-0.16, 0.84, -0.52], up: [0, 0.52, 0.85] }),
  back: Object.freeze({ socket: 'sheath_back', at: [0.0, -0.2, -0.2], head: [1, 0, 0], up: [0, 1, 0] }),
});

/**
 * A holder group under a socket that puts a prop's frame at `spec` (in the socket's parent-bone space): its −z along
 * `head`, its +y along `up` (orthogonalised), its origin at `at`. Static: computed once from the socket's local TRS.
 */
function stowHolder(character, spec) {
  const socket = character.sockets.get(spec.socket);
  if (!socket) return null;
  const z = new THREE.Vector3(...spec.head).normalize().negate();
  const y = new THREE.Vector3(...spec.up);
  y.addScaledVector(z, -y.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  const want = new THREE.Matrix4().makeBasis(x, y, z).setPosition(...spec.at);
  const local = new THREE.Matrix4().compose(socket.position, socket.quaternion, socket.scale).invert().multiply(want);
  const g = new THREE.Group();
  g.name = `stow-${spec.socket}`;
  local.decompose(g.position, g.quaternion, g.scale);
  socket.add(g);
  return g;
}
/** K-23 (TERV items TORCH.beltLight): the belt torch's light and flame against the hand's. */
export const BELT_TORCH = Object.freeze({ light: 0.5, radius: 0.5, flame: 0.7 });

/**
 * The weapon props in the sockets (W-08b): a clone of each prop GLB on the hero's character material (so the hit
 * flash and the camera dither cover the weapons too), no shadow casting (see the placeholder note below). Returns
 * { main, sword (= main, the old name), torch, flame, lods: [[LOD0, LOD1, LOD2] per prop], mainId }.
 */
async function weaponProps(ctx, character, material, mainId, withTorch = true, offId = null) {
  const load = async (id) => {
    const gltf = await ctx.assets.glb(WEAPON_PROPS[id]);
    const root = gltf.scene.clone(true);
    const lods = [];
    let meta = null;
    root.traverse((o) => {
      if (o.userData?.figbake) meta = o.userData.figbake;
      const m = /_LOD(\d)$/.exec(o.name);
      if (o.isMesh && m) {
        const g = o.geometry;
        if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
          g.setAttribute('aPbr', g.getAttribute('_pbr'));
          g.deleteAttribute('_pbr');
        }
        o.material = material;
        o.castShadow = false;
        o.receiveShadow = true;
        lods[+m[1]] = o;
      }
    });
    lods.forEach((m, i) => {
      m.visible = i === 0;
    });
    root.name = `weapon-${id}`;
    return { root, lods, meta };
  };
  // (W-17a: a two-handed weapon leaves the left hand empty. W-17b / K-23: the torch is loaded whenever the hero owns
  // one — in the hand or on the belt (placeProps); a shield goes to the left hand or, in the two-handed grip, the back)
  const shieldId = offId && WEAPONS[offId]?.class === 'shield' && WEAPON_PROPS[offId] ? offId : null;
  // W-17c: the second westernesse dagger in the left hand (the dual daggers)
  const daggerId = offId && WEAPONS[offId]?.class === 'dagger' && WEAPON_PROPS[offId] ? offId : null;
  // W-17d: the staff in the left hand (K-22)
  const staffId = offId && WEAPONS[offId]?.class === 'staff' && WEAPON_PROPS[offId] ? offId : null;
  // W-17e: the short bow in the left hand (its figbake `nocks`: the string's ends — src/actors/hero-bow.js)
  const bowId = offId && WEAPONS[offId]?.class === 'bow' && WEAPON_PROPS[offId] ? offId : null;
  const [main, torch, shield, dagger, staff, bowP] = await Promise.all([load(mainId), withTorch ? load('torch') : null, shieldId ? load(shieldId) : null, daggerId ? load(daggerId) : null, staffId ? load(staffId) : null, bowId ? load(bowId) : null]);
  character.sockets.get('weapon_r')?.add(main.root);
  if (bowP) character.sockets.get('weapon_l')?.add(bowP.root);
  if (dagger) character.sockets.get('weapon_l')?.add(dagger.root);
  if (staff) character.sockets.get('weapon_l')?.add(staff.root);
  const lods = [main.lods];
  if (shield) lods.push(shield.lods);
  if (dagger) lods.push(dagger.lods);
  if (staff) lods.push(staff.lods);
  if (bowP) lods.push(bowP.lods);
  const bowOut = { bow: bowP?.root ?? null, bowMeta: bowP?.meta ?? null }; // (W-17e)
  // W-17d: the staff (left or two-handed right) and where its glow sits (meta.tip, socket space)
  const st = staff || (WEAPONS[mainId]?.class === 'staff' ? main : null);
  const staffOut = { staff: st?.root ?? null, staffTip: st?.meta?.tip || [0, 0, -0.82] };
  if (!torch) return { main: main.root, sword: main.root, torch: null, flame: null, shield: shield?.root ?? null, dagger: dagger?.root ?? null, ...staffOut, ...bowOut, lods, mainId, offId };
  // the flame: a glowing stand-in at the head of the torch until the fire effect exists (W-12 / W-17c)
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(5) }));
  flame.name = 'torch-flame';
  flame.scale.set(1, 1, 1.7);
  const fp = torch.meta?.flame || [0, 0, -0.53];
  flame.position.set(fp[0], fp[1], fp[2]);
  torch.root.add(flame);
  lods.push(torch.lods);
  return { main: main.root, sword: main.root, torch: torch.root, flame, shield: shield?.root ?? null, dagger: dagger?.root ?? null, ...staffOut, ...bowOut, lods, mainId, offId };
}

/** W-17c: an item prop (the herb flask, the athelas sprig) on the hero's material, its LOD0 only, hidden. */
async function itemProp(ctx, file, material) {
  const gltf = await ctx.assets.glb(file);
  const root = gltf.scene.clone(true);
  root.traverse((o) => {
    const m = /_LOD(\d)$/.exec(o.name);
    if (o.isMesh && m) {
      const g = o.geometry;
      if (g.getAttribute('_pbr') && !g.getAttribute('aPbr')) {
        g.setAttribute('aPbr', g.getAttribute('_pbr'));
        g.deleteAttribute('_pbr');
      }
      o.material = material;
      o.castShadow = false;
      o.receiveShadow = true;
      o.visible = m[1] === '0';
    }
  });
  root.visible = false;
  return root;
}

/**
 * W-17b / K-23: hangs the off-hand props where the fighter's state says — the shield in the left hand or (the two-handed
 * grip) on the back; the torch in the left hand, on the belt (`torchPlace`: a greatsword, the grip, a shield) or away.
 * Returns the torch's place. Cheap: reparents only on a change.
 */
function placeProps(character, w, fighter, holders, beltTorch = false) {
  // (W-17c: `beltTorch` — the left hand drinks: the torch hangs on the belt for the item's frames)
  const place = beltTorch && torchPlace(fighter) === 'hand' ? 'belt' : torchPlace(fighter);
  const hand = character.sockets.get('weapon_l');
  if (w.shield) {
    const to = fighter.off === null && fighter.offStowed?.class === 'shield' ? holders.back : hand;
    if (to && w.shield.parent !== to) to.add(w.shield);
  }
  if (w.torch) {
    const to = place === 'hand' ? hand : place === 'belt' ? holders.belt : null;
    if (to && w.torch.parent !== to) to.add(w.torch);
    else if (!to && w.torch.parent) w.torch.parent.remove(w.torch);
    if (w.flame) w.flame.scale.setScalar(place === 'belt' ? BELT_TORCH.flame : 1).multiply(FLAME_STRETCH);
  }
  return place;
}
const FLAME_STRETCH = new THREE.Vector3(1, 1, 1.7);

/**
 * W-17b: the hold layer's state for a fighter — the two-handed grip's carry (both arms), else the main class's carry
 * with the left arm's own clip for a shield (`hold.clipL`), the left arm free when the left hand is empty.
 */
export function holdOf(f) {
  const cls = f.main?.class || 'sword';
  if (f.twoHand && TWOHAND_HOLDS[cls]) return { clip: TWOHAND_HOLDS[cls], clipL: null, sides: { l: true, r: true }, weights: TWOHAND_WEIGHTS_BY_CLASS[cls] || TWOHAND_WEIGHTS };
  const h = HERO_HOLDS[cls] || HERO_HOLDS.sword;
  const sides = { l: true, r: true, ...(h.sides || {}) };
  const off = f.off?.class || null;
  const clipL = off && OFF_HOLDS[off] ? OFF_HOLDS[off] : null;
  if (!off) sides.l = false; // an empty left hand swings free (the torch on the belt, no shield)
  return { clip: h.clip, clipL, sides, weights: h.weights || null };
}

/** Placeholder weapon meshes (the fallback when the W-08b props cannot load): a sword blade and a torch. */
function placeholderWeapons(character) {
  const out = {};
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.85, roughness: 0.35 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 });
  const sword = new THREE.Group();
  sword.name = 'placeholder-sword';
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.008, 0.82), steel);
  blade.position.z = -0.53; // −z = the blade direction of the weapon_r socket (W-03)
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.025), steel);
  guard.position.z = -0.11;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 8), leather);
  grip.rotation.x = Math.PI / 2;
  // (no shadow casting: thin pieces, and a non-skinned caster between skinned ones makes three switch the shared shadow
  // depth material's program variant on every draw — a per-frame allocation the alloc QA sees)
  sword.add(blade, guard, grip);
  character.sockets.get('weapon_r')?.add(sword);
  out.sword = sword;

  const torch = new THREE.Group();
  torch.name = 'placeholder-torch';
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95 }));
  stick.rotation.x = Math.PI / 2;
  stick.position.z = -0.15;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(5) }));
  flame.name = 'torch-flame';
  flame.scale.set(1, 1.6, 1);
  flame.position.z = -0.45;
  torch.add(stick, flame);
  character.sockets.get('weapon_l')?.add(torch);
  out.torch = torch;
  out.flame = flame;
  return out;
}

export async function createPlayer(ctx, env, { x = 0, z = 0, yaw = 0 } = {}) {
  const a = await createActor(ctx, { id: 'hero', model: 'assets/characters/hero-ranger.glb', x, z, yaw, kind: 'player', height: RANGER.height, radius: RANGER.radius, lockable: false });
  const combat = getCombatWorld(ctx);
  // the main weapon: the sword; `&weapon=dagger | mace | greatsword` (sandbox) puts that one in the hand instead (a
  // two-handed weapon leaves the off hand empty: combat/weapons.js)
  const mainId = WEAPON_PARAM[ctx.params?.get('weapon')] || RANGER.mainHand;
  // W-17b: `&shield=round | cardolan` puts a shield in the left hand (the torch on the belt), `&grip=2` starts in the
  // two-handed grip, `&shieldskill=bash` makes LT the shield bash instead of the parry (TERV 4.4 option)
  // W-17c: `&dual=1` — the second westernesse dagger in the left hand (with `&weapon=western`); `&fuel=S` the torch's
  // fuel in seconds (default: endless), `&tinder=N` the tinderbox charges (default: endless)
  // W-17d: `&staff=l` — the staff in the left hand (K-22; with a two-handed main weapon it has no place)
  const staffP = ctx.params?.get('staff') === 'l' && WEAPONS[mainId]?.hands !== '2h' ? 'wanderer-staff' : null;
  const offId = SHIELD_PARAM[ctx.params?.get('shield')] || staffP || (ctx.params?.get('dual') === '1' && WEAPONS[mainId]?.dual ? 'westernesse-dagger-2' : null);
  const fuelP = ctx.params?.get('fuel');
  const tinderP = ctx.params?.get('tinder');
  const fighter = combat.addFighter({
    team: 'player', player: 0, id: 'hero', actor: a.actor, body: a.body, main: mainId,
    ...(offId ? { off: offId } : {}),
    ...(fuelP != null && fuelP !== '' ? { torchFuel: Math.max(0, +fuelP) } : {}),
    ...(tinderP != null && tinderP !== '' ? { tinder: Math.max(0, +tinderP | 0) } : {}),
    ...(ctx.params?.get('grip') === '2' ? { gripTwo: true } : {}),
    ...(ctx.params?.get('shieldskill') === 'bash' ? { skillMode: 'bash' } : {}),
  });
  a.fighter = fighter;
  // W-17d: the sandbox's spells (src/progression replaces them from the save): the staff's three, `&spells=` a list
  // (elbereth, light, fire, song), `&wis=` the Wisdom, `&songs=` the song's uses (default 1, back on respawn)
  const spellsP = ctx.params?.get('spells');
  const wisP = ctx.params?.get('wis');
  if (wisP != null && wisP !== '') fighter.attrs = { ...fighter.attrs, wis: Math.max(1, +wisP | 0) };
  // (no staff and no list: no spells — the HUD's slot stays empty as before)
  fighter.spellSlots = spellsP ? spellsP.split(',').map((k) => SPELL_PARAM[k] || (SPELLS[k] ? k : null)).filter(Boolean) : catalystOf(fighter) ? STAFF_SPELLS.slice() : [];
  fighter.spellIdx = 0;
  const songsP = ctx.params?.get('songs');
  const songUses = songsP != null && songsP !== '' ? Math.max(0, +songsP | 0) : 1;
  fighter.spellUses = { 'bombadil-song': songUses };
  // `&botspell=N` (QA / bench, W-17d): every N frames, when free, the next spell slot is cast with full stamina (the
  // perf check "60 fps casting each spell"); off by default — no input, no rng (the replay stays as it was)
  const botSpell = Math.max(0, +(ctx.params?.get('botspell') || 0) | 0);
  const lib = getAnimWorld(ctx).lib;
  const anim = a.anim;
  const bodyLife = createBodyLife(anim); // W-10b: the swing momentum layer (src/anim/hitlife.js)
  const actor = a.actor;
  // the W-08b attack clips and weapon props (a missing file leaves the placeholders in place)
  await lib.load(HERO_ATTACK_CLIPS).catch((err) => console.warn('player: attack clips not loaded', err));
  await lib.load(HERO_CROUCH_CLIPS).catch((err) => console.warn('player: crouch clips not loaded', err));
  await lib.load(HERO_GUARD_CLIPS).catch((err) => console.warn('player: guard clips not loaded', err));
  await lib.load(HERO_SKILL_CLIPS).catch((err) => console.warn('player: skill clips not loaded', err)); // (W-34a)
  await lib.load(HERO_FOCUS_CLIPS).catch((err) => console.warn('player: focus clips not loaded', err)); // (W-34f)
  await lib.load(Object.values(INV_CLIPS)).catch((err) => console.warn('player: invocation clips not loaded', err)); // (W-34g)
  // W-34a: the alternative arts (`&art=artKnifeFan,artPackSweep,artKeepAway` in the sandbox / proto; the save's
  // combat.arts through src/progression later) and the throw slot (`&knives=N`)
  const artP = ctx.params?.get('art');
  if (artP) {
    fighter.arts = {};
    for (const id of artP.split(',')) {
      const cls = { artKnifeFan: 'dagger', artPackSweep: 'greatsword', artKeepAway: 'staff' }[id];
      if (cls) fighter.arts[cls] = id;
    }
  }
  // W-34f: the arts' levels (TERV-2b 3.2 II / III: `&artlvl=2|3` every art; the save's combat.artLevels through
  // src/progression later) — combat/focus.js artLevelOf reads fighter.artLevels
  const lvlP = +(ctx.params?.get('artlvl') || 0);
  if (lvlP >= 2) {
    fighter.artLevels = {};
    for (const k of Object.keys(ART_LEVELS)) fighter.artLevels[k] = Math.min(3, lvlP);
  }
  ensureThrowState(fighter);
  const knivesP = ctx.params?.get('knives');
  if (knivesP != null && knivesP !== '') fighter.throwStock.thrKnife = Math.max(0, +knivesP | 0);
  ctx.bus.on('progression:rest', () => combat.throws?.refill(fighter)); // (TERV-2b 3.4: the knives back at a fire)
  // W-08d (K-21): the weapon hand and the raised torch over the locomotion, and the locomotion dynamics (lean on
  // acceleration and braking, the stop dip, the turn bank and lead)
  // (W-17a: the carry pose of the weapon in the hand — HERO_HOLDS; W-17b: the grip, the shield arm — holdOf)
  let holdKey = '';
  const applyHoldOf = () => {
    const h = holdOf(fighter);
    const key = `${h.clip}|${h.clipL}|${h.sides.l}`;
    if (key === holdKey || !lib.has(h.clip)) return;
    holdKey = key;
    anim.hold.clip = h.clip;
    anim.hold.clipL = h.clipL && lib.has(h.clipL) ? h.clipL : null;
    anim.hold.on = true;
    anim.hold.w = 1;
    Object.assign(anim.hold.sides, h.sides);
    anim.hold.weights = h.weights;
  };
  await lib.load([(HERO_HOLDS[fighter.main?.class] || HERO_HOLDS.sword).clip, HERO_HOLD_CLIP]).catch((err) => console.warn('player: hold clip not loaded', err));
  applyHoldOf();
  anim.dyn.on = true;
  let prevYaw = null;
  // the crouch (W-16c): the controller steps it; the AI reads fighter.crouching (hearing × 0.3)
  anim.crouch.skip = CROUCH_SKIP;
  const crouch = attachCrouch(fighter, {
    getPhys: () => ctx.phys || null,
    emit: (type, e) => ctx.bus?.emit(type, e),
    hurtbox: createCustomHurtbox(CROUCH_HURTBOX),
  });
  const weapons = await weaponProps(ctx, a.character, a.material, mainId, torchPlace(fighter) !== 'none', fighter.off?.id ?? fighter.offStowed?.id ?? null).catch((err) => {
    console.warn('player: weapon props not loaded', err);
    return placeholderWeapons(a.character);
  });
  // W-17b / K-23: where the put-away props hang (the torch on the belt, the shield on the back), and the torch's fire
  // (W-12 fx/fire.js + the local light: only where the area has an atmosphere — ctx.atmos; the hand torch 1.0 / 8 m,
  // the belt torch half of it; out of fuel: dark)
  const holders = { belt: stowHolder(a.character, STOW.belt), back: stowHolder(a.character, STOW.back) };
  // W-17c: the item props (in the hand only while used) and the item in use: { item, hand, at } or null
  const items = { flask: null, athelas: null };
  await Promise.all(Object.entries(ITEM_PROPS).map(async ([k, file]) => {
    items[k] = await itemProp(ctx, file, a.material).catch((err) => {
      console.warn('player: item prop not loaded', err);
      return null;
    });
  }));
  const using = { item: null, hand: 'l', at: 0 };
  /** The hand an item is used with: the left one, unless it carries a shield or the second dagger. */
  const itemHand = () => (offHandKind(fighter) === 'shield' || offHandKind(fighter) === 'dual' ? 'r' : 'l');
  const startUse = (item, frame) => {
    using.item = item;
    using.hand = itemHand();
    using.at = frame;
    const clip = ITEM_CLIPS[item]?.[using.hand];
    if (clip && lib.has(clip)) anim.playUpper(clip, { fade: 3 });
  };
  /** Per render: the item prop between propOn / propOff, the weapon put away for a right-hand use, the clip's end. */
  const syncUse = () => {
    const u = using.item;
    const t = hero.frame - using.at;
    const propKey = u === 'empty' ? 'flask' : u;
    for (const [k, p] of Object.entries(items)) {
      if (!p) continue;
      const on = !!u && k === propKey && t >= ITEM_PROP_FRAMES[u][0] && t < ITEM_PROP_FRAMES[u][1];
      if (on) {
        const sock = a.character.sockets.get(using.hand === 'r' ? 'weapon_r' : 'weapon_l');
        if (sock && p.parent !== sock) sock.add(p);
      }
      p.visible = on;
    }
    const w = hero.weapons;
    const stow = !!u && using.hand === 'r' && t >= ITEM_STOW_FRAMES[u][0] && t < ITEM_STOW_FRAMES[u][1];
    if (w?.main) w.main.visible = !stow && !hero.mainBroken;
    if (u && t >= (u === 'empty' ? 30 : ITEM_ROWS[u]?.total ?? 60)) using.item = null;
  };
  ctx.bus.on('combat:itemEmpty', (e) => {
    if (e.id === fighter.id && fighter.act.kind === 'idle' && e.item === 'flask') startUse('empty', hero.frame);
  });
  // W-17c: the brittle sword broke — its prop is gone (the shards: hit.js); a new weapon (src/progression) brings its own
  ctx.bus.on('combat:weaponBreak', (e) => {
    if (e.id !== fighter.id) return;
    hero.mainBroken = true;
    if (hero.weapons?.main) hero.weapons.main.visible = false;
  });
  const torchFire = { fire: null, base: 1, radius: 8, size: 0.32 };
  const syncTorchFire = (w) => {
    const fires = ctx.atmos?.fires;
    if (!fires) return;
    if (torchFire.fire && torchFire.fire.attach !== w?.flame) {
      torchFire.fire.remove();
      torchFire.fire = null;
    }
    if (!torchFire.fire && w?.flame) {
      torchFire.fire = fires.add({ kind: 'torch', attach: w.flame, offset: [0, 0, 0] });
      torchFire.base = torchFire.fire.light.intensity;
      torchFire.radius = torchFire.fire.light.radius;
      torchFire.size = torchFire.fire.size;
      w.flame.visible = false; // the fire's own flame replaces the stand-in
    }
  };
  syncTorchFire(weapons);
  // W-17d (K-22): the staff's glow at its head — a local light (atmosphere lights: a uniform, no program): faint while
  // held, strong for the light spell's 10 s (src/data/spells.js glow); the spell FX / sound (src/fx/spells.js)
  const staffGlow = { light: null, k: 0, strong: 0 };
  const GLOW_P = new THREE.Vector3();
  const syncStaffGlow = (w) => {
    const L = ctx.atmos?.lights;
    if (!L) return;
    if (!staffGlow.light && w?.staff) {
      const g = WEAPONS['wanderer-staff'].glow;
      staffGlow.light = L.add({ position: [0, -100, 0], color: g.color, intensity: 0, radius: g.radius, flicker: 0.04, glow: 0.5, kind: 'staff' });
    }
  };
  syncStaffGlow(weapons);
  const spellFx = createSpellFx(ctx, { hero: a, fighter, staffTip: () => staffTipWorld() });
  // W-34h: the stealth arts' / the smoke's / the lure's look (src/fx/stealth.js: the hit particles' program, an xray copy)
  const stealthFx = ctx.scene ? createStealthFx(ctx, { hero: a, fighter }) : null;
  // W-34a: the thrown knives (combat/throw-view.js: the hunting knife's prop on the hero's material — no new program)
  let throwView = null;
  const knifeTpl = await itemProp(ctx, WEAPON_PROPS['hunting-knife'], a.material).catch(() => null);
  if (knifeTpl && combat.throws && ctx.scene) {
    knifeTpl.visible = true;
    throwView = createThrowView({ scene: ctx.scene, throws: combat.throws, knife: knifeTpl });
  }
  // W-17e (K-32): the bow — the aim's pose, the string, the arrows; the bow on the save (src/actors/hero-bow.js)
  let heroBow = null;
  // W-34a (TERV-2 1.2 rule 4): the HIDDEN hero's darkened silhouette — a second src/fx/xray.js instance in a deep slate
  // (data: STEALTH.silhouette): his body shows dark through the tall grass / the hedge in front of him while hidden.
  // The same program as W-29's see-through outline (one cache key, the colour is a uniform); every copy is drawn on the
  // first frames so it is compiled in the warm-up, then follows fighter.hidden.
  const shade = ctx.scene ? createXray(THREE, { colour: STEALTH.silhouette.colour, opacity: STEALTH.silhouette.opacity }) : null;
  let shadeHandle = null;
  let shadeWarm = 3;
  if (shade) {
    shade.group.name = 'w34a-hidden-silhouette';
    ctx.scene.add(shade.group);
    shadeHandle = shade.attach(a.root);
  }
  /** The staff head in world space (the glow, the spells' origin) — into GLOW_P; null without a staff. */
  function staffTipWorld() {
    const w = hero.weapons;
    if (!w || !w.staff) return null;
    const tp = w.staffTip;
    GLOW_P.set(tp[0], tp[1], tp[2]);
    w.staff.updateWorldMatrix(true, false);
    return GLOW_P.applyMatrix4(w.staff.matrixWorld);
  }
  // the weapons follow the body's LOD (W-19: `hero.weapons` may be replaced by setWeapons → lodShown = -1 re-applies it)
  const render0 = a.render;
  a.render = (alpha, camPos) => {
    render0(alpha, camPos);
    const w = hero.weapons;
    const l = a.character.lod;
    if (w && w.lods && l !== hero.lodShown) {
      hero.lodShown = l;
      for (const lods of w.lods) {
        lods.forEach((m, i) => {
          m.visible = i === Math.min(l, lods.length - 1);
        });
      }
    }
    syncUse();
    // W-34a: the pack sweep's 300° spin (the clip cannot turn the root): the model turns with the hitbox's angle — wound
    // up to the start of the arc in the startup, round through the active frames, back to the facing in the recovery
    {
      const act = fighter.act;
      const arc = act.kind === 'attack' && act.row && act.row.arc;
      if (arc && arc.kind === 'horizontal' && arc.deg >= 270) {
        const half = (arc.deg * Math.PI) / 360;
        const side = arc.from === 'left' ? -1 : 1;
        const t = act.t + (fighter.dt ? alpha : 0);
        // (W-34f: the empowered 360° / 660° sweeps wind up at most 150°, end the shortest way back to the facing)
        const wind = Math.min(half, (150 * Math.PI) / 180);
        let endA = 2 * half - wind;
        endA = Math.atan2(Math.sin(endA), Math.cos(endA));
        let phi;
        if (t < act.S) phi = -wind * side * easeInOut(t / act.S);
        else if (t < act.activeEnd) phi = side * (-wind + 2 * half * arcProgress(t - act.S, act.A));
        else phi = endA * side * (1 - easeInOut(Math.min(1, (t - act.activeEnd) / Math.max(1, act.R * 0.6))));
        a.root.rotation.y += phi;
      }
    }
    throwView?.render(alpha);
    heroBow?.render(alpha); // W-17e
    if (shade && shadeHandle) {
      if (shadeWarm > 0) {
        shadeWarm--;
        shade.showAll(true);
      } else {
        shadeHandle.set(!!fighter.hidden && fighter.alive !== false);
        if (hero.frame % 60 === 0) shadeHandle = shade.refresh(a.root) || shadeHandle;
        shade.update();
      }
    }
    // W-17d: the two-handed staff goes to the LEFT hand for a cast (the spell clips hold it there); the glow at its head
    if (w && w.staff) {
      const two = fighter.main && fighter.main.class === 'staff';
      const casting = fighter.act.kind === 'cast';
      const to = a.character.sockets.get(two && !casting ? 'weapon_r' : 'weapon_l');
      if (to && w.staff.parent !== to) to.add(w.staff);
      const gl = staffGlow.light;
      if (gl) {
        const g = WEAPONS['wanderer-staff'].glow;
        const now = hero.frame;
        const strong = fighter.staffGlowUntil > now ? Math.min(1, (fighter.staffGlowUntil - now) / STAFF_GLOW.fade) : 0;
        const row = SPELLS['staff-light'].glow;
        const p = staffTipWorld();
        const held = !!catalystOf(fighter) && fighter.alive !== false;
        gl.enabled = held && !!p;
        if (p) gl.setPosition(p.x, p.y, p.z);
        gl.intensity = held ? g.intensity + (row.intensity - g.intensity) * strong : 0;
        gl.radius = g.radius + (row.radius - g.radius) * strong;
        staffGlow.strong = strong;
      }
    }
    spellFx.render(alpha);
    stealthFx?.render(alpha);
    // W-17b / K-23: the off-hand props where the state says, the torch's light by its place (W-17c: raised 11 m; the
    // left hand drinking — the torch on the belt meanwhile)
    if (w && (w.torch || w.shield || w.dagger)) {
      const beltTorch = !!using.item && using.hand === 'l' && hero.frame - using.at < (using.item === 'empty' ? 30 : ITEM_ROWS[using.item]?.total ?? 60);
      const place = placeProps(a.character, w, fighter, holders, beltTorch);
      hero.torchPlace = place;
      if (w.dagger) w.dagger.visible = !(using.item && using.hand === 'r');
      const tf = torchFire.fire;
      if (tf) {
        const lit = place !== 'none' && torchLit(fighter) && fighter.alive !== false;
        if (tf.lit !== lit) tf.setLit(lit);
        const belt = place === 'belt';
        const up = !belt && torchRaised(fighter);
        // W-22: the wight's #8 makes the lights flare up 3× before they go out (fighter.torchFlare 0..1)
        const flare = 1 + (fighter.torchFlare || 0) * 1.6;
        // W-34f (TU-09 "Csillagfény", the W-35 fire.setLightScale rule: intensity × k, radius × √k): the hero's torch
        const lk = 1 + (fighter.mods ? fighter.mods.heroLightPct : 0) / 100;
        tf.light.intensity = torchFire.base * (belt ? BELT_TORCH.light : up ? RAISED_TORCH.light : 1) * flare * lk;
        tf.light.radius = torchFire.radius * (belt ? BELT_TORCH.radius : up ? RAISED_TORCH.radius : 1) * (lk === 1 ? 1 : Math.sqrt(lk));
        tf.size = torchFire.size * (belt ? BELT_TORCH.flame : up ? RAISED_TORCH.flame : 1) * (1 + (fighter.torchFlare || 0) * 0.9);
      }
      if (w.flame && !tf) w.flame.visible = place !== 'none' && torchLit(fighter);
    }
  };

  // What the W-07 rig follows: the camera yaw convention is 0 = −z (actor.yaw + π); positions are the actor's (the
  // physics result, synced by resolve.js at 700 before the camera step at 950). Getters: nothing to copy each step.
  const subject = {
    get x() {
      return actor.x;
    },
    get y() {
      return actor.y;
    },
    get z() {
      return actor.z;
    },
    get yaw() {
      return actor.yaw + Math.PI;
    },
    get pivotHeight() {
      return crouch.pivotHeight(1.45);
    },
    get attacking() {
      return phaseOf(fighter) !== 'idle';
    },
    camFade: 1,
  };

  const SPELL_VIEW = { hu: '', icon: 'spell', ready: false, id: null };
  const spellViewOut = (row, ready) => {
    SPELL_VIEW.id = row.id;
    SPELL_VIEW.hu = SPELL_TEXT.names[row.id] || row.id;
    SPELL_VIEW.icon = row.icon || 'spell';
    SPELL_VIEW.ready = ready;
    return SPELL_VIEW;
  };
  const hero = Object.assign(a, {
    kind: 'player',
    weapons,
    subject,
    crouch,
    spawn: { x, z, yaw },
    autoRespawn: true, // W-19: false → no respawn after RESPAWN_FRAMES (the progression's "Újra")
    flaskMax: null, //    W-19: the flask charges a respawn refills (null: the ranger's 4)
    lodShown: 0,
    weaponIds: { main: mainId, off: fighter.off?.id ?? null },
    mainBroken: false, // W-17c: the brittle sword broke (its prop hidden until a new main weapon)
    using, //            W-17c: the item in use { item, hand, at } (QA)
    spellFx, //          W-17d: the spell FX (QA)
    staffGlow, //        W-17d: the staff's glow light (QA)
    /**
     * W-17d: the HUD's spell slot ({ hu, icon, ready } — src/ui/hud.js): the selected spell; null without a staff and
     * without spells. One reused object (the HUD compares its fields).
     */
    spellView() {
      const row = selectedSpell(fighter);
      if (!row || !catalystOf(fighter)) return row ? spellViewOut(row, false) : null;
      return spellViewOut(row, spellReady(fighter));
    },
    base: null, //       our base-layer state: 'loco' | clip name
    baseAt: 0, //        the frame it started
    then: null, //       a follow-up clip (knockdown → getup)
    thenAt: 0,
    deadAt: -1,
    attackClip: null, // the authored attack clip on the base layer (W-08b), or null
    shakeDir: [0, 0],
    frame: 0,
    play(name, opts, frame) {
      anim.play(name, opts);
      hero.base = name;
      hero.baseAt = frame ?? hero.frame;
    },
    /** STEP_ORDER.ai (after the combat step): locomotion and the clip follow-ups. */
    stepAnim(frame) {
      hero.frame = frame;
      spellFx.step(frame); // W-17d: the spell emitters (the motes, the fire jet, the song)
      stealthFx?.step(frame); // W-34h: the smoke, the track, the meld, the silent step
      heroBow?.step(frame); // W-17e: the save's bow, the hand switch, the aim's pose
      if (botSpell && fighter.alive && frame % botSpell === 0 && fighter.act.kind === 'idle' && fighter.spellSlots.length && combat.spells) {
        fighter.spellIdx = (fighter.spellIdx + 1) % fighter.spellSlots.length;
        fighter.stamina.value = fighter.stamina.max;
        if (fighter.spellUses) fighter.spellUses['bombadil-song'] = 1;
        combat.spells.cast(fighter, frame);
      }
      // the body's turn this step (the W-08d turn bank; the controller turned the actor earlier in this step)
      let yawRate = prevYaw === null ? 0 : actor.yaw - prevYaw;
      yawRate = Math.atan2(Math.sin(yawRate), Math.cos(yawRate));
      prevYaw = actor.yaw;
      const act = fighter.act;
      // W-10b (K-26): the momentum of the swing on top of the attack clip (anticipation crouch and coil by weight, the
      // unwinding, the held follow-through) — a pure function of the action frame
      if (act.kind === 'attack' && act.row && fighter.alive) {
        const row = act.row;
        const cls = row.air ? 'jump' : act.charging || row.feel === 'charged' ? 'charged' : row.feel === 'heavy' || row.heavy ? 'heavy' : 'light';
        const arc = row.arc || {};
        const t = act.charging ? Math.max(0, act.S - 3) : act.t;
        bodyLife.swingSet(t, act.S, act.A, act.R, cls, arc.from === 'left' ? 1 : -1, arc.kind === 'vertical' || arc.kind === 'thrust', row.gate != null && !act.charging);
      } else bodyLife.swingOff();
      // the crouch weight of the locomotion and of the overlay under an attack clip (W-16c)
      anim.crouch.w = lib.has('crouch_walk') ? crouch.k : 0;
      if (!fighter.alive) {
        if (hero.autoRespawn && hero.deadAt >= 0 && frame - hero.deadAt >= RESPAWN_FRAMES) hero.respawn();
        return;
      }
      if (hero.then && frame >= hero.thenAt) {
        hero.play(hero.then, { blend: 6 }, frame);
        hero.then = null;
      }
      if (act.kind === 'jump') {
        if (act.airborne && hero.base === 'jump_start' && frame - hero.baseAt >= 20) hero.play('jump_air', { blend: 6 }, frame);
        return;
      }
      // W-17b: the grip changed → the carry follows (the grip switches at its frame 6)
      applyHoldOf();
      // (W-17b: behind the guard, its stagger, the parry, the grip change and the upper-body reactions the legs stand /
      // walk on the locomotion too)
      // (W-17d: a spell is cast with the upper body, the legs stand)
      const guardKind = act.kind === 'block' || act.kind === 'blockstun' || act.kind === 'parry' || act.kind === 'grip' || act.kind === 'raise' || act.kind === 'relight' || act.kind === 'cast' || (act.kind === 'stagger' && UPPER_REACTIONS[act.reaction]);
      if (act.kind !== 'idle' && act.kind !== 'attack' && act.kind !== 'item' && !guardKind) return;
      // an authored attack clip owns the whole body (W-08b): hold it while a heavy is charged at its gate (the
      // frozen pose trembles: anim.freeze alternating 1 / 2 keeps the tremble's sign flipping), else let it play
      if (act.kind === 'attack' && hero.attackClip && hero.base === hero.attackClip) {
        if (act.charging) anim.freeze(frame % 2 ? 1 : 2);
        return;
      }
      // W-34g: a kneeling invocation owns the whole body too
      if (act.kind === 'cast' && hero.attackClip && hero.base === hero.attackClip) return;
      // W-34g: Gilthoniel's song ended early (moved / out of stamina) — its clip jumps to the recovery once
      if (act.kind === 'cast' && act.chEnd >= 0 && act.chEnd !== hero.chEndShown && hero.castClip && lib.has(hero.castClip)) {
        hero.chEndShown = act.chEnd;
        anim.playUpper(hero.castClip, { fade: 4, t: (act.row.S + act.row.A) / 60 });
      }
      // free (or attacking / drinking with the upper body): the legs walk
      if (hero.base === 'land' && frame - hero.baseAt < 14 && fighter.speed < 0.5) return;
      if (hero.base !== 'loco') {
        anim.toLocomotion(act.kind === 'idle' ? (shoulderCarry(fighter) ? SHOULDER_BLEND.out : 6) : 4); // (W-10d: back onto the shoulder)
        hero.base = 'loco';
        hero.baseAt = frame;
      }
      const tgt = combat.lockTargetOf(fighter);
      const sprinting = fighter.sprintFrames > 0;
      let dir = 0;
      if (fighter.speed > 0.05) {
        dir = (fighter.moveYaw - actor.yaw) * R2D;
        dir = ((((dir + 180) % 360) + 360) % 360) - 180;
      }
      // (W-17e: aiming / shooting the bow strafes too — the body to the aim)
      anim.locomotion(fighter.speed, dir, (!!tgt || !!heroBow?.active()) && !sprinting && (act.kind === 'idle' || act.kind === 'block' || (act.kind === 'attack' && !!act.row?.bow)), yawRate);
    },
    respawn(at = null) {
      const p = at || hero.spawn;
      hero.teleport(p.x, p.z, p.yaw ?? hero.spawn.yaw);
      crouch.reset();
      anim.crouch.w = 0;
      fighter.alive = true;
      fighter.hp = fighter.hpMax;
      fighter.flask = hero.flaskMax ?? RANGER.flask.charges;
      fighter.stamina.value = fighter.stamina.max;
      fighter.poise = fighter.poiseMax;
      if (fighter.spellUses && !fighter.progBound) fighter.spellUses['bombadil-song'] = songUses; // (W-17d: the sandbox)
      fighter.staffGlowUntil = -1;
      endAction(fighter, hero.frame);
      hero.deadAt = -1;
      anim.playUpper(null, { fade: 1 });
      anim.toLocomotion(1);
      hero.base = 'loco';
      getCameraRig(ctx).snap?.();
      ctx.bus.emit('sandbox:respawn', { id: 'hero', frame: hero.frame });
    },
    /**
     * W-27a: the garb drawn over the body — 'shroud' = the white burial garb of the barrow (boss phase 0, the
     * 'white-shroud' of src/data/armour.js), null = the baked clothes. A shader switch on the skinned body only (the
     * props on the same material keep their look); nothing is saved.
     */
    setGarb(kind) {
      hero.garb = kind || null;
      a.material.userData.character?.setGarb?.(hero.garb);
    },
    /**
     * W-19: puts the props of an equipment change in the hands (main → weapon_r, a torch → weapon_l; a staff / shield
     * has no prop yet: W-17b/d) and switches the carry pose. The prop GLBs come from the asset cache and use the hero's
     * own material: no new shader program.
     */
    async setWeapons(newMain, newOff) {
      if (hero.weaponIds.main === newMain && hero.weaponIds.off === newOff) return;
      hero.weaponIds = { main: newMain, off: newOff };
      const old = hero.weapons;
      // (W-17b / K-23: the torch is loaded whenever the hero owns one — on the belt when not in the hand)
      const torch = newOff === 'torch' || torchPlace(fighter) !== 'none';
      let next = null;
      if (newMain && WEAPON_PROPS[newMain]) {
        next = await weaponProps(ctx, a.character, a.material, newMain, torch, newOff).catch((err) => {
          console.warn('player: weapon props not loaded', err);
          return null;
        });
      }
      for (const r of [old?.main, old?.torch, old?.shield, old?.dagger, old?.staff, old?.bow]) r?.parent?.remove(r);
      hero.weapons = next || { main: null, sword: null, torch: null, flame: null, shield: null, dagger: null, staff: null, lods: [], mainId: newMain };
      syncStaffGlow(hero.weapons); // (W-17d)
      hero.mainBroken = false;
      hero.lodShown = -1;
      if (next) placeProps(a.character, next, fighter, holders);
      syncTorchFire(next);
      await lib.load([(HERO_HOLDS[weaponClass(newMain)] || HERO_HOLDS.sword).clip]).catch((err) => console.warn('player: hold clip not loaded', err));
      holdKey = '';
      applyHoldOf();
    },
  });

  fighter.spellView = hero.spellView; // W-17d: the HUD reads the spell slot from the fighter (src/ui/hud.js)
  heroBow = createHeroBow(ctx, { hero, fighter, anim, lib, THREE });
  hero.bow = heroBow; // (QA)
  fighter.onHitstop = (f, frames, shakeCm, dx, dz) => {
    hero.shakeDir[0] = dx;
    hero.shakeDir[1] = dz;
    anim.freeze(frames, { shakeCm, shakeDir: hero.shakeDir });
  };
  fighter.onAction = (f, act) => {
    const frame = hero.frame;
    if (act.kind !== 'item' && act.kind !== 'idle') using.item = null; // (W-17c: an item interrupted: the prop away)
    switch (act.kind) {
      // W-17b: the guard (upper-body poses over the legs' locomotion)
      case 'block': {
        if (act.lowerAt >= 0) {
          anim.playUpper(null, { fade: 4 }); // TERV 4.3: lowered in 4 f
          break;
        }
        const cls = fighter.blockGuard?.kind === 'shield' ? 'shield' : fighter.main?.class;
        const clip = BLOCK_CLIPS[cls] || BLOCK_CLIPS.sword;
        if (lib.has(clip)) anim.playUpper(clip, { fade: act.raised ? 2 : 3 }); // raised in 3 f
        hero.attackClip = null;
        break;
      }
      case 'blockstun': {
        if (fighter.blockGuard?.kind === 'shield' && lib.has('shield_block_hit')) anim.playUpper('shield_block_hit', { fade: 1, rate: 14 / Math.max(6, act.endT) });
        else anim.playAdditive('hit_front', { fade: 2, weight: 0.35 });
        break;
      }
      // W-17c: the torch raised (up 6 f / down 6 f on the upper body), the relight, the sword's stance (base layer)
      case 'raise': {
        if (act.lowerAt >= 0) anim.playUpper(null, { fade: 6 });
        else if (lib.has('ability_torch_raise')) anim.playUpper('ability_torch_raise', { fade: 6 });
        hero.attackClip = null;
        break;
      }
      case 'relight': {
        if (lib.has('ability_torch_relight')) anim.playUpper('ability_torch_relight', { fade: 3 });
        hero.attackClip = null;
        break;
      }
      case 'stance': {
        if (lib.has('ability_stance')) {
          anim.playUpper(null, { fade: 3 });
          hero.play('ability_stance', { blend: 3 }, frame);
          hero.attackClip = 'ability_stance';
        }
        break;
      }
      case 'cast': {
        // W-17d: the spell clip on the upper body (the staff in the left hand; the legs stand on the locomotion)
        // W-34g: an invocation plays its own clip (the kneels on the whole body), the borrowed spell clip as fallback
        const own = act.row && act.row.inv ? INV_CLIPS[act.row.inv] : null;
        const clip = own && lib.has(own) ? own : SPELL_CLIPS[act.name];
        hero.attackClip = null;
        hero.castClip = clip || null;
        if (clip && INV_FULL.includes(clip) && lib.has(clip)) {
          anim.playUpper(null, { fade: 3 });
          hero.play(clip, { blend: 5 }, frame);
          hero.attackClip = clip;
        } else if (clip && lib.has(clip)) anim.playUpper(clip, { fade: 3, t: act.t / 60 });
        break;
      }
      case 'item': {
        // (W-34h: the poultice and the scent salve are herbs in the hand, the other dishes eaten / drunk like the flask)
        startUse(act.name === 'athelas' || act.name === 'poultice' || act.name === 'maskSalve' ? 'athelas' : 'flask', frame);
        hero.attackClip = null;
        break;
      }
      case 'parry': {
        const clip = offHandKind(fighter) === 'dual' ? 'dualdagger_parry' : fighter.blockGuard?.size === 'medium' ? 'shield_parry_m' : 'shield_parry';
        if (lib.has(clip)) anim.playUpper(clip, { fade: 2 });
        hero.attackClip = null;
        break;
      }
      case 'grip': {
        // the 12 f grip change: the target carry fades in over the upper body; the hold layer switches at frame 6
        const target = fighter.gripTwo ? (HERO_HOLDS[fighter.main?.class] || HERO_HOLDS.sword).clip : TWOHAND_HOLDS[fighter.main?.class];
        if (target && lib.has(target)) anim.playUpper(target, { fade: 10 });
        hero.attackClip = null;
        break;
      }
      case 'attack':
      case 'crit': {
        // W-17e: a bow shot — the upper body is the bow's (src/actors/hero-bow.js scrubs the archer's clip), the legs walk
        if (act.kind === 'attack' && act.row && act.row.bow) {
          hero.attackClip = null;
          break;
        }
        if ((act.name === 'bash' || act.name === 'bashEmp') && lib.has('shield_bash')) {
          // W-17b: the shield bash (TERV 4.4 option) — the shield arm on the upper body, the legs stand
          hero.attackClip = null;
          // (W-34f "roham": the bash pose held through the charge — the clip slowed to the empowered row)
          anim.playUpper('shield_bash', { fade: 2, rate: act.name === 'bashEmp' ? 38 / (act.S + act.A + act.R) : 1 });
          break;
        }
        // W-34a: the ambush from cover — its own clip by the variant (rise / hedge) and the weapon; the camera's small push-in
        if (act.kind === 'crit' && act.ambush) {
          const amb = AMBUSH_CLIPS[act.ambush]?.[act.weapon?.class === 'dagger' ? 'dagger' : 'sword'];
          const push = AMBUSH_PUSH[act.ambush];
          if (push) getCameraRig(ctx).kick?.(...push);
          if (amb && lib.has(amb) && (act.weapon?.class === 'dagger' || act.weapon?.class === 'sword')) {
            anim.playUpper(null, { fade: 3 });
            hero.play(amb, { blend: 4 }, frame);
            hero.attackClip = amb;
            break;
          }
        }
        // W-34h: the smoking tow — the stone's lob clip at the smoke row's pace (16 / 2 / 20 vs. 10 / 2 / 14)
        if (act.kind === 'attack' && act.name === 'thrSmoke' && lib.has('skill-throw-stone')) {
          const st = THROWN_STONE;
          anim.playUpper(null, { fade: 3 });
          hero.play('skill-throw-stone', { blend: 3, rate: st ? (st.S + st.A + st.R) / (act.S + act.A + act.R) : 1 }, frame);
          hero.attackClip = 'skill-throw-stone';
          break;
        }
        // W-34f: the thrown finisher's own pose clip (no row: its strike frame is the release f10, not the critical's S)
        if (act.kind === 'crit' && act.name === 'finThrowFinish' && lib.has('fin-throw')) {
          anim.playUpper(null, { fade: 3 });
          hero.play('fin-throw', { blend: 3 }, frame);
          hero.attackClip = 'fin-throw';
          break;
        }
        let c = attackClipOf(lib, act, 'hero');
        // W-34f: a finisher without its own clip (the greatsword / staff ones) plays the class's riposte clip, stretched
        let rate = 1;
        if (c.upper && act.row && act.row.fin && act.name !== 'finThrowFinish') {
          const rip = attackClipOf(lib, { ...act, name: 'riposte' }, 'hero');
          const rr = classTable(act.weapon?.class)?.riposte;
          if (!rip.upper && rr) {
            c = rip;
            rate = (rr.S + rr.A + rr.R) / (act.row.S + act.row.A + act.row.R);
          }
        }
        // W-34f: an action turned empowered mid-way (or a throw skipped ahead, H-7): the clip from the same frame
        const from = act.t > 0 ? act.t / 60 : 0;
        // W-17a: borrow the sword's clip of a row with the same frames (mace crits, the stomp) until W-17b
        const borrow = act.weapon && CLIP_BORROW[act.weapon.class];
        if (c.upper && borrow) {
          const alt = classTable(borrow)?.[act.name];
          if (alt && act.row && alt.S === act.row.S && alt.A === act.row.A && alt.R === act.row.R) {
            const b = attackClipOf(lib, { ...act, weapon: { class: borrow } }, 'hero');
            if (!b.upper) c = b;
          }
        }
        if (c.upper) {
          hero.attackClip = null;
          anim.playUpper(c.name, { fade: 3, t: from, rate });
        } else {
          anim.playUpper(null, { fade: 3 });
          // W-10d: from the shouldered carry the clip blends in longer (lands on its wind-up; display only)
          const fromShoulder = hero.base === 'loco' && shoulderCarry(fighter) && from === 0;
          const o = fromShoulder ? { blend: shoulderBlendIn(act.row?.S) } : from > 0 ? { blend: 3, t: from } : {};
          if (rate !== 1) o.rate = rate;
          hero.play(c.name, o, frame - act.t);
          hero.attackClip = c.name;
        }
        break;
      }
      case 'roll':
        anim.playUpper(null, { fade: 2 });
        hero.play('roll_f', { blend: 2 }, frame);
        break;
      case 'backstep':
        anim.playUpper(null, { fade: 2 });
        hero.play('backstep', { blend: 2 }, frame);
        break;
      case 'jump':
        anim.playUpper(null, { fade: 3 });
        hero.play('jump_start', { blend: 3 }, frame);
        break;
      case 'stagger': {
        // W-17b: countered (TERV 6.3 #11) and the guard break play their own clips on the upper body (the legs stand)
        const up = UPPER_REACTIONS[act.reaction];
        if (up && lib.has(up)) {
          anim.playUpper(up, { fade: 2 });
          hero.attackClip = null;
          hero.then = null;
          if (hero.base !== 'loco') {
            anim.toLocomotion(3);
            hero.base = 'loco';
            hero.baseAt = frame;
          }
          break;
        }
        anim.playUpper(null, { fade: 2 });
        const r = REACTION_CLIPS[act.reaction] || REACTION_CLIPS.medium;
        if (r.freeze) {
          anim.playAdditive(null);
          anim.freeze(r.freeze, { shakeCm: r.shakeCm, shakeDir: FROZEN_SHAKE });
        } else if (r.additive) anim.playAdditive(r.name, { fade: 2 });
        else hero.play(r.name, { blend: 2 }, frame);
        if (r.then) {
          hero.then = r.then;
          hero.thenAt = frame + r.thenAt;
        }
        break;
      }
      case 'dead':
        anim.playUpper(null, { fade: 3 });
        hero.then = null;
        hero.play('death', { blend: 4 }, frame);
        hero.deadAt = frame;
        ctx.bus.emit('sandbox:heroDied', { frame });
        break;
      case 'idle': {
        anim.playUpper(null, { fade: 6 });
        hero.then = null;
        const prev = hero.base;
        if (prev === 'jump_start' || prev === 'jump_air') hero.play('land', { blend: 2 }, frame);
        break;
      }
      default:
        break;
    }
  };

  const rig = getCameraRig(ctx);
  rig.follow(subject);
  rig.snap?.();
  return hero;
}
