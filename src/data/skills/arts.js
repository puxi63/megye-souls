// W-34a: the new weapon arts of TERV-2b 3.2 (`art*`; LT / L2; their numbers are the I. level of TERV-2 1.4 — the
// powered (focus) variants and the II / III levels are W-34f). Frame rows in the src/data/frames.js format: frames.js
// merges every row into its weapon-class table (`sword.artRangerThrust`, …) so it stays the ONE authority for combat
// timings — the clips name those keys (assets/anims/humanoid27/skill-*.json), qa/combat/data-lint.mjs checks them.
//
// Deviations from TERV-2 1.4 (documented in NOTES-W34a):
//   HS     the TERV-2 1.4 table's HS column does not follow the TERV 4.9 formula (2 + 0.4 × stance) for the new rows
//          (2 / 6 / 7 / 5); every player row in the game does, so the formula wins: 4 / 8 / 10 / 7.
//   RC     TERV-2 1.4 gives none; [értelmezés] chosen inside the lint rules (RC ≤ R, A + RC − 4 ≤ 30, RC − 4 ≥ HS).
//   class  the axe and the spear (the 2nd wave) do not exist yet: the pack sweep is the greatsword's alternative art and
//          the keep-away thrust the staff's (the pitchfork / spear rows can point at the same objects later).
//
// Extra row fields (read by src/combat/resolve.js / controller.js / throw.js):
//   reach      the art's own reach (m) instead of the weapon's
//   blade      the striking length (m) instead of the weapon's (the staff arts strike with the whole shaft)
//   pivotY     the hitbox pivot height (m above the feet) instead of the weapon's (the staff sweep goes at the legs)
//   armor      hyper armour { from, to, poise } (as the greatsword heavy)
//   stanceVs   stance multiplier by enemy sheet id (the pack sweep on wolves / small orcs ×1.2)
//   poiseHit   poise damage instead of 4 × stance (the staff sweep: 100 = "felborít")
//   topple     a broken poise throws a non-boss target down (the W-10b knockdown, without the 20 % stance rule)
//   shove      a push of the target { dist m, frames } on every landed hit (the keep-away thrust 1.5 m)
//   throw      the row releases projectiles at S instead of sweeping a blade { item (src/data/skills/thrown.js id),
//              n (knives), fanDeg (the fan's total angle) } — combat/throw.js
//   cooldown   frames (TERV-2 1.4 "cd")
//   art        the art id (TERV-2b 3.2) — the HUD / the save / the cooldown key
// (frames.js imports this file: the TERV 4.9 hitstop formula is repeated here to avoid an import cycle — data-lint
// checks every row against frames.js hitstopOf)
const hitstopOf = (stance) => Math.max(2, Math.min(12, Math.round(2 + 0.4 * stance)));

const THRUST_LONG = Object.freeze({ kind: 'thrust', len: 0.9, pitch: -6 });
const THRUST_SPEAR = Object.freeze({ kind: 'thrust', len: 1.1, pitch: -4 });
const THROW_ARC = Object.freeze({ kind: 'thrust', len: 0.2, pitch: 0 });

/** 1 — Kósza-döfés: the one-handed sword's base art (the left hand empty / a staff). */
export const artRangerThrust = Object.freeze({
  S: 18, A: 5, R: 30, RC: 20, stam: 22, stance: 16, MV: 1.55, HS: hitstopOf(16), step: 3.2, arc: THRUST_LONG, type: 'pierce',
  feel: 'heavy', knock: 'thrust', heavy: true, track: 8, cooldown: 360, art: 'artRangerThrust', ability: 'artRangerThrust',
});

/** 4 — Késlegyező: the dagger's alternative art — 2 knives in a 15° fan (they come out of the knife stock). */
export const artKnifeFan = Object.freeze({
  S: 12, A: 2, R: 24, RC: 16, stam: 14, stance: 4, MV: 1.0, HS: hitstopOf(4), step: 0, arc: THROW_ARC, type: 'pierce',
  feel: 'light', knock: 'light', track: 8, cooldown: 240, art: 'artKnifeFan', ability: 'artKnifeFan',
  throw: Object.freeze({ item: 'thrKnife', n: 2, fanDeg: 15 }),
});

/** 7 — Falka-söprés: a 300° spin at 2.4 m under hyper armour f8–40 (+40); wolves, wargs, small orcs: stance ×1.2. */
export const artPackSweep = Object.freeze({
  S: 26, A: 14, R: 34, RC: 20, stam: 30, stance: 14, MV: 1.2, HS: hitstopOf(14), step: 0.3,
  arc: Object.freeze({ kind: 'horizontal', deg: 300, plane: 0, from: 'right' }), reach: 2.4, type: 'slash', feel: 'heavy', knock: 'heavy',
  heavy: true, track: 10, armor: Object.freeze({ from: 8, to: 40, poise: 40 }), cooldown: 480,
  stanceVs: Object.freeze({ wolf: 1.2, 'wolf-leader': 1.2, warg: 1.2, 'orc-small': 1.2 }), art: 'artPackSweep', ability: 'artPackSweep',
});

/** 8 — Távoltartó szúrás: a 3.0 m thrust that shoves the target 1.5 m back. */
export const artKeepAway = Object.freeze({
  S: 20, A: 6, R: 28, RC: 18, stam: 18, stance: 20, MV: 1.35, HS: hitstopOf(20), step: 0.4, arc: THRUST_SPEAR, reach: 3.0, blade: 1.6,
  type: 'pierce', feel: 'heavy', knock: 'thrust', heavy: true, track: 8, cooldown: 300,
  shove: Object.freeze({ dist: 1.5, frames: 14 }), art: 'artKeepAway', ability: 'artKeepAway',
});

/** 9 — Botsöprés: the staff's base art — a low 2.2 m sweep at the legs that topples (poise 100). */
export const artStaffSweep = Object.freeze({
  S: 22, A: 8, R: 30, RC: 18, stam: 18, stance: 12, MV: 1.1, HS: hitstopOf(12), step: 0.3,
  arc: Object.freeze({ kind: 'horizontal', deg: 150, plane: 0, from: 'right' }), reach: 2.2, blade: 1.5, pivotY: 0.62, type: 'blunt', feel: 'heavy',
  knock: 'heavy', heavy: true, track: 8, cooldown: 360, poiseHit: 100, topple: true, art: 'artStaffSweep', ability: 'artStaffSweep',
});

/** The weapon class each art belongs to (the frames.js table it is merged into) and how it is chosen. */
export const ART_CLASS = Object.freeze({
  artRangerThrust: Object.freeze({ cls: 'sword', base: true, grip: 'one' }), //    the sword's base art in one hand
  artKnifeFan: Object.freeze({ cls: 'dagger', base: false, grip: 'one' }), //      the dagger's alternative (W-21d item)
  // (W-21d: `also` { class: grip } — another class the art item fits on; the row and its clip stay the home class's)
  artPackSweep: Object.freeze({ cls: 'greatsword', base: false, grip: 'two', also: Object.freeze({ sword: 'two' }) }), // the axe's (2nd wave) — the greatsword now
  artKeepAway: Object.freeze({ cls: 'staff', base: false, grip: 'two', also: Object.freeze({ sword: 'two' }) }), //      the spear's (2nd wave) — the staff now
  artStaffSweep: Object.freeze({ cls: 'staff', base: true, grip: 'two' }),
});

/**
 * W-21d: does art `id` fit a weapon of class `cls`? { grip: 'one' | 'two', home (the class table holding its row) } or
 * null. The home class always fits; `also` adds the borrowing classes (the sword in two hands: the pack sweep and the
 * keep-away thrust replace the ranger's stance — the one-handed ranger thrust stays).
 */
export function artFit(id, cls) {
  const a = ART_CLASS[id];
  if (!a || !cls) return null;
  if (a.cls === cls) return { grip: a.grip, home: a.cls };
  const g = a.also ? a.also[cls] : null;
  return g ? { grip: g, home: a.cls } : null;
}

export const ARTS = Object.freeze({ artRangerThrust, artKnifeFan, artPackSweep, artKeepAway, artStaffSweep });
