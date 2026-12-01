// Weapon-class rules of the combat (TERV 4.4, 4.6, 5.1; W-17a). Pure: no DOM, no three.
//
//   two-handed only  a weapon with `hands: '2h'` (the greatsword) is always held in both hands: no off hand (torch,
//                    shield — TERV 5.1 "nincs bal kéz"), strength × 1.5 for its scaling and its requirement (TERV 5.1:
//                    "kétkezesen Erő ×1,5"). Its frames table already holds its two-handed stance values, so the
//                    +30 % / +10 % stance bonus of the two-handed GRIP of a one-handed weapon (TERV 4.6) does not
//                    apply to it (the grip itself — 12 f, T / Y held — is W-17b).
//   dust ring        a row with `ring` (the mace's charged smash, TERV 4.4 "porgyűrű 1,0 m"): on the first active frame
//                    every enemy on the ground within `ring` m of the head's impact point takes the blow too
//                    (resolve.js areaHit — once per swing, not through walls).

//   W-17b            the guard (block / parry) of the equipment, the two-handed grip (TERV 4.4 / 5.1), the blow
//                    classes of the block stagger, the block's stamina cost, the front arc, the torch's place (K-23).
//   W-17c            what the LEFT HAND does (offHandKind: torch / shield / dual dagger — the one switch the controller
//                    reads for LB and LT; W-17d adds 'staff', K-22), the weapon ability of LT (abilityOf: flame sweep,
//                    side-step thrust, ranger stance, shield breaker, knee strike), the torch's light (lit / out /
//                    raised; the fuel) and the brittle sword's wear.
//   W-17d            the staff (K-22): offHandKind 'staff' (in the left hand, or two-handed in the right) and the
//                    catalyst the spells use (catalystOf) — the spells themselves: src/combat/spells.js.
import { abilities as ABIL, CLASSES, shield as SH, torch as TORCH_ROWS } from '../data/frames.js';
import { artFit } from '../data/skills/arts.js';

/** Is the weapon two-handed only? */
export const twoHandOnly = (w) => !!w && w.hands === '2h';

/** W-17b: may the weapon be taken in both hands (TERV 5.1: any one-handed weapon that has a two-handed use)? */
export const gripAllowed = (w) => !!w && w.hands === '1h2h';

/** W-17b: is the weapon a shield? */
export const isShield = (w) => !!w && w.class === 'shield';

// one frozen guard per weapon (no allocation when the equipment changes)
const GUARDS = new Map();

/**
 * W-17b: the guard a fighter blocks with — a shield in the left hand (its own damping / stability, the size's parry and
 * stagger, TERV 4.4 / 5.1), else a two-handed weapon (the grip or a two-handed-only weapon: 50 % damping, stability 20,
 * no parry), else null (the torch hand cannot block). { kind 'shield' | 'twoHand', weapon, damping, fireDamping,
 * stability, blockstun { light, heavy, boss }, parry (row or null) }.
 */
export function guardOf(f) {
  const off = f.off;
  if (isShield(off) && !f.twoHand) return guardFor(off, 'shield');
  if (f.twoHand && f.main) return guardFor(f.main, 'twoHand');
  return null;
}
function guardFor(w, kind) {
  const key = `${kind}:${w.id}`;
  let g = GUARDS.get(key);
  if (g) return g;
  if (kind === 'shield') {
    const t = SH[w.size] || SH.small;
    g = Object.freeze({ kind, weapon: w, size: w.size || 'small', damping: w.damping ?? t.damping, fireDamping: w.fireDamping ?? 0, stability: w.stability ?? t.stability, blockstun: t.blockstun, parry: t.parry });
  } else {
    // [értelmezés] the two-handed block's fire damping: half of the physical one
    g = Object.freeze({ kind, weapon: w, size: 'twoHand', damping: SH.twoHand.damping, fireDamping: SH.twoHand.damping / 2, stability: SH.twoHand.stability, blockstun: SH.twoHand.blockstun, parry: null });
  }
  GUARDS.set(key, g);
  return g;
}

/** JK-07 / TERV 6 intro: the stamina damage of an enemy blow on a block (0.8 × poise rounded to 5, or the row's own). */
export const staminaDamageOfRow = (row) => (typeof row.staminaDmg === 'number' ? row.staminaDmg : Math.round((0.8 * (row.poise ?? 0)) / 5) * 5);

/** W-17b (TERV 4.4): the stamina a blocked blow costs: its stamina damage × (1 − stability / 100). */
// (W-34d: `add` — the talents' stability (PJ-01 +5, PE-11 −30), clamped to 0–100; 0 keeps the old formula exactly)
export const blockCost = (row, guard, add = 0) => staminaDamageOfRow(row) * (1 - (add ? Math.max(0, Math.min(100, guard.stability + add)) : guard.stability) / 100);

/** W-17b: the class of an enemy blow for the block stagger and the slide: boss / heavy (poise ≥ 50 or heavy) / light. */
export const blowClass = (attacker, row) => (attacker.boss ? 'boss' : row.heavy || (row.poise ?? 0) >= 50 ? 'heavy' : 'light');

const D2R = Math.PI / 180;
const FRONT_COS = Math.cos(SH.halfDeg * D2R);
/** W-17b: is (x, z) within the guard's front arc of fighter `v` (±SH.halfDeg of its facing)? */
export function inFront(v, x, z) {
  const dx = x - v.actor.x;
  const dz = z - v.actor.z;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return true;
  return (dx * Math.sin(v.actor.yaw) + dz * Math.cos(v.actor.yaw)) / l >= FRONT_COS;
}

/**
 * K-23: the torch's place — 'hand' while it is the active left weapon and the grip is one-handed; 'belt' while the
 * hero owns one but it is not in the hand (a greatsword, the two-handed grip, a shield, a staff): it burns on with
 * about half the light, cannot be swung, does not drive the shade away nor lower the resolve, and its fuel drains;
 * 'none' without a torch. Ownership: src/progression's `torchState` (from the save), else the hero sheet's off hand.
 */
export function torchPlace(f) {
  if (f.off && f.off.class === 'torch' && !f.twoHand) return 'hand';
  const owns = f.torchState ? f.torchState !== 'none' : f.def?.offHand === 'torch' || f.offStowed?.class === 'torch';
  return owns ? 'belt' : 'none';
}

/**
 * K-23 / W-17c: is the torch alight? Fuel left (null fuel = endless — the sandbox without the progression) and not put
 * out (`torchOutUntil`: the barrow-wight's #8 snuffs every torch for 300 f — W-22 calls snuffTorch; the relight or the
 * time brings it back).
 */
export const torchLit = (f) => (f.torchFuel == null || f.torchFuel > 0) && !(f.torchOutUntil > (f.world?.frame ?? 0));

/** W-17c (TERV 6.5 #8): puts the fighter's torch out for `frames` (the relight lights it again before that). */
export function snuffTorch(f, frames) {
  f.torchOutUntil = (f.world?.frame ?? 0) + frames;
  f.world?.emit('combat:torchOut', { frame: f.world.frame, id: f.id, player: f.player, reason: 'snuffed', until: f.torchOutUntil });
}

/** W-17c: is the torch held up (the raise, TERV 4.4 "Fáklya felemelése")? */
export const torchRaised = (f) => f.act.kind === 'raise' && f.act.lowerAt < 0 && f.act.t >= TORCH_ROWS.raise.up;

/**
 * W-17c (TERV 4.4, 6.5 #4): does a raised, lit torch in a hand stand within `r` m (default the raise's 4 m) of (x, z)?
 * W-22's barrow-wight asks it to break its song.
 */
export function torchRaisedNear(f, x, z, r = TORCH_ROWS.raise.songBreak) {
  return torchRaised(f) && torchLit(f) && Math.hypot(f.actor.x - x, f.actor.z - z) <= r;
}

/**
 * W-17c: what the left hand is for LB / LT — 'torch' (in the hand: LB swing / hold = raise / dark = relight, LT flame
 * sweep), 'shield' (LB block, LT parry / bash), 'dual' (two westernesse daggers: LB the left dagger's parry, LT the
 * dagger's ability), null (empty, stowed in the two-handed grip). K-22 (W-17d): a staff in the left hand returns
 * 'staff' here and the controller's LB case for it casts the selected spell — the only place to extend.
 */
export function offHandKind(f) {
  // W-17d (K-22): the staff — in the left hand (the torch's place) or two-handed in the right — makes LB the cast
  if (f.main && f.main.class === 'staff') return 'staff';
  const off = f.off;
  if (!off || f.twoHand) return null;
  if (off.class === 'staff') return 'staff';
  if (off.class === 'torch') return 'torch';
  if (off.class === 'shield') return 'shield';
  if (off.class === 'bow') return 'bow'; // W-17e: LT aims, RB / RT shoot, LB the arrow kind (src/combat/bow.js)
  if (off.class === 'dagger' && off.dual && f.main?.dual) return 'dual';
  return null;
}

/**
 * W-17d (TERV 5.6, K-22): the catalyst the fighter casts with — the staff in the right hand (two-handed) or in the left
 * hand (not while a two-handed grip of the right weapon stows it), else null. The spell's power is the same either way.
 */
export function catalystOf(f) {
  if (f.main && f.main.class === 'staff') return f.main;
  if (f.off && f.off.class === 'staff' && !f.twoHand) return f.off;
  return null;
}

/** W-17c: the dual daggers (TERV 5.1 "Két nyugathoni tőr együtt: kettős tőr")? */
export const isDual = (f) => offHandKind(f) === 'dual';

/**
 * W-17c (TERV 4.2, 4.4): the ability LT starts — { key, row (frames.js), cls (the class table), hand, weapon } or null.
 * The torch in the hand: the flame sweep. The two-handed grip (or a two-handed-only weapon): the main weapon's —
 * sword "kósza-állás", mace "pajzstörő csapás", greatsword "térdre csapás". A dagger (never two-handed): the side-step
 * thrust while the left hand does not own LT (empty, or the dual daggers' second one). A shield: null (its parry /
 * bash is the shield's own LT, controller.js).
 */
export function abilityOf(f) {
  const kind = offHandKind(f);
  if (kind === 'torch') return { key: 'flameSweep', row: TORCH_ROWS.flameSweep, cls: TORCH_ROWS, hand: 'off', weapon: f.off };
  if (kind === 'shield') return null;
  const w = f.main;
  if (!w) return null;
  const cls = CLASSES[w.class];
  if (!cls) return null;
  // W-34a (TERV-2b 3.2): an alternative art chosen for the class (W-21d "tárgyként cserélhető": f.arts { class: id },
  // from the save / the sandbox `&art=`) replaces the class's base art when its grip fits
  // (W-21d: an art item may fit a class that is not its home — artFit; its row, empowered row and clip stay the home
  // class's, so `cls` is the home table: for a home-class art it is this class's table, as before)
  const alt = f.arts ? f.arts[w.class] : null;
  const fit = alt ? artFit(alt, w.class) : null;
  const altCls = fit ? CLASSES[fit.home] : null;
  const altRow = altCls ? altCls[alt] || null : null;
  if (f.twoHand) {
    if (altRow && fit.grip === 'two') return { key: alt, row: altRow, cls: altCls, hand: 'main', weapon: w };
    if (w.class === 'sword') return { key: 'stance', row: cls.stance, cls, hand: 'main', weapon: w };
    if (w.class === 'mace') return { key: 'shieldBreaker', row: cls.shieldBreaker, cls, hand: 'main', weapon: w };
    if (w.class === 'greatsword') return { key: 'kneeStrike', row: cls.kneeStrike, cls, hand: 'main', weapon: w };
    // W-34a: the staff's base art "botsöprés" (the staff is two-handed in the right hand)
    if (w.class === 'staff') return { key: 'artStaffSweep', row: cls.artStaffSweep, cls, hand: 'main', weapon: w };
    return null;
  }
  // (W-17d: a staff in the left hand owns LB only — the dagger keeps its LT ability beside it)
  if (w.class === 'dagger' && (kind === null || kind === 'dual' || kind === 'staff')) {
    if (altRow && fit.grip === 'one') return { key: alt, row: altRow, cls: altCls, hand: 'main', weapon: w };
    return { key: 'sideStep', row: cls.sideStep, cls, hand: 'main', weapon: w };
  }
  // W-34a (TERV-2 1.4 / TERV-2b 3.2 #1): the one-handed sword's "kósza-döfés" while the left hand does not own LT
  if (w.class === 'sword' && (kind === null || kind === 'staff')) return { key: 'artRangerThrust', row: cls.artRangerThrust, cls, hand: 'main', weapon: w };
  return null;
}

/** W-17c: the ability's cooldown in frames (the row's own or the common 6 s). */
export const abilityCooldown = (row) => row?.cooldown ?? ABIL.cooldown;

/** W-17c: frames until the fighter's ability `key` is ready again (0 = ready). The HUD may read it (W-21). */
export const abilityWait = (f, key, frame) => Math.max(0, (f.abilityReadyAt?.[key] ?? -1) - frame);

/**
 * W-17c (TERV 5.1): the wear of a weapon with `breaksAfter` (the brittle sword): one landed blow more. Returns
 * 'crack' on the `crackAt`-th, 'break' on the `breaksAfter`-th, else null (a weapon without wear: always null).
 */
export function wearHit(f, w) {
  if (!w || !w.breaksAfter) return null;
  const n = (f.wear[w.id] = (f.wear[w.id] ?? 0) + 1);
  if (n === w.breaksAfter) return 'break';
  if (n === w.crackAt) return 'crack';
  return null;
}

/** Does the two-handed stance bonus of TERV 4.6 apply (the two-handed grip of a weapon that has a one-handed one)? */
export const twoHandStanceBonus = (w, twoHand) => !!twoHand && !twoHandOnly(w);

/**
 * The equipment rule (actions.js equip): a two-handed-only main weapon empties the off hand and sets the two-handed
 * state. Returns the off-hand id to keep (null when the main weapon needs both hands).
 */
export function offHandFor(main, offId) {
  return twoHandOnly(main) ? null : offId;
}

/** Ground height band the dust ring reaches (m above the impact point's ground). */
export const RING_HEIGHT = 0.6;

/**
 * The victims of a dust ring: fighters of the other team within `r` m (horizontal, their capsule edge) of (x, z),
 * standing on the ground near y. Writes them into `out` (cleared) and returns it.
 */
export function ringVictims(fighters, attacker, x, y, z, r, out) {
  out.length = 0;
  for (let i = 0; i < fighters.length; i++) {
    const v = fighters[i];
    if (v === attacker || !v.alive || v.team === attacker.team) continue;
    const a = v.actor;
    const d = Math.hypot(a.x - x, a.z - z) - (v.radius ?? 0.35);
    if (d > r || Math.abs(a.y - y) > RING_HEIGHT + 0.6) continue;
    out.push(v);
  }
  return out;
}
