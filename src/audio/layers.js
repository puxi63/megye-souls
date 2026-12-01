// W-10c (K-42): the impact-sound LAYERS of a blow as data — one table per weapon class × material — so that W-23
// (the audio overhaul with recorded CC0 samples) can swap the sounds without touching the hit code.
//
// A blow is up to four layers (KUTATAS-harc-elvezet.md 1.4, TERV 4.9):
//   1 whoosh  the swing (src/combat/hit.js plays it at the 'swish' phase, S − 2)
//   2 hit     the impact of the weapon's material on the victim's surface (the contact step)
//   3 low     the low layer under it (sub / thud) by the blow's weight and situation
//   4 vocal   the victim's voice (src/combat/hit.js SURFACE.vocal — per surface, not per weapon)
// Every layer entry is { id, db?, rate? }: `id` = a sound id of a bank (src/audio/sfx.js; the bank's json), `db` an
// extra gain, `rate` a playback-rate factor. The random variance per play (± pitch, ± dB, never the same variant
// twice) is the sfx player's: VARIATION, and per id the SFX mix table (src/audio/sfx.js) — so a new sample only needs
// its id here, its level in SFX, and ≥ 3 variants in the bank.
//
// Lookups (all pure, node-testable): whooshOf(weaponClass, heavy) · impactOf(weaponClass, damageType, surface) ·
// lowOf(key). The hit code never names a sound id itself any more.

/** Damage type → striker material (the hit layer's first key when a weapon class has no own entry). */
export const strikerOf = (type) => (type === 'fire' ? 'fire' : type === 'blunt' ? 'blunt' : 'blade');

/** Layer 2 by striker material × victim surface (the W-10 pairs; surfaces = src/combat/hit.js SURFACE keys). */
export const HIT_BY_STRIKER = Object.freeze({
  blade: Object.freeze({ undead: 'hit_blade_undead', straw: 'hit_blade_straw', flesh: 'hit_blade_flesh', metal: 'hit_blade_metal', shield: 'hit_shield', stone: 'hit_blade_stone' }),
  blunt: Object.freeze({ undead: 'hit_blunt_undead', straw: 'hit_blade_straw', flesh: 'hit_blunt_flesh', metal: 'hit_blade_metal', shield: 'hit_shield', stone: 'hit_blade_stone' }),
  fire: Object.freeze({ undead: 'hit_fire', straw: 'hit_fire', flesh: 'hit_fire', metal: 'hit_blade_metal', shield: 'hit_shield', stone: 'hit_blade_stone' }),
});

/**
 * Per weapon class: the whoosh of a light / heavy swing (layer 1) and optional own impacts per surface (layer 2;
 * a missing surface falls back to HIT_BY_STRIKER of the row's damage type). `enemy` = every enemy weapon swing.
 * W-23: e.g. `mace: { …, hit: { undead: 'mace_bone_crunch' } }` gives the mace its own bone crunch.
 */
export const WEAPON_SOUND = Object.freeze({
  sword: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_light', heavy: 'swoosh_heavy' }), hit: Object.freeze({}) }),
  dagger: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_dagger', heavy: 'swoosh_light' }), hit: Object.freeze({}) }),
  mace: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_heavy', heavy: 'swoosh_big' }), hit: Object.freeze({}) }),
  greatsword: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_big', heavy: 'swoosh_big' }), hit: Object.freeze({}) }),
  torch: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_torch', heavy: 'swoosh_torch' }), hit: Object.freeze({}) }),
  enemy: Object.freeze({ whoosh: Object.freeze({ light: 'swoosh_heavy', heavy: 'swoosh_big' }), hit: Object.freeze({}) }),
});

/**
 * Layer 3 by situation (src/combat/hit.js picks the key): the dealt blow's feel class (light gets the W-10c soft
 * thud), `blunt` under every light blunt blow, `kill` the kill-confirm, `stanceBreak` (also an enemy shield broken /
 * the hero's guard broken), the blows the hero takes. `null` = no low layer.
 */
export const LOW_LAYER = Object.freeze({
  light: Object.freeze({ id: 'sub_heavy', db: -11, rate: 1.22 }),
  heavy: Object.freeze({ id: 'sub_heavy' }),
  charged: Object.freeze({ id: 'sub_charged' }),
  critical: Object.freeze({ id: 'sub_charged' }),
  blunt: Object.freeze({ id: 'sub_heavy', db: -4 }),
  kill: Object.freeze({ id: 'sub_kill' }),
  stanceBreak: Object.freeze({ id: 'stance_break' }),
  takenLight: Object.freeze({ id: 'sub_heavy', db: -11, rate: 1.22 }),
  takenHeavy: Object.freeze({ id: 'sub_heavy' }),
  guard: null,
});

/** Layer 1: the whoosh id of a swing. */
export function whooshOf(weaponClass, heavy) {
  const w = (WEAPON_SOUND[weaponClass] || WEAPON_SOUND.sword).whoosh;
  return heavy ? w.heavy : w.light;
}

/** Layer 2: the impact id of a blow (the weapon class's own entry, else its damage type's striker material). */
export function impactOf(weaponClass, damageType, surface) {
  const own = WEAPON_SOUND[weaponClass]?.hit?.[surface];
  if (own) return own;
  return (HIT_BY_STRIKER[strikerOf(damageType)] || HIT_BY_STRIKER.blade)[surface] || HIT_BY_STRIKER.blade.undead;
}

/** Layer 3: the low layer of a situation key ({ id, db?, rate? } or null). */
export const lowOf = (key) => LOW_LAYER[key] ?? null;

/** Every sound id the tables name (QA: each must exist in a bank). */
export function layerIds() {
  const ids = new Set();
  for (const k in HIT_BY_STRIKER) for (const s in HIT_BY_STRIKER[k]) ids.add(HIT_BY_STRIKER[k][s]);
  for (const k in WEAPON_SOUND) {
    const w = WEAPON_SOUND[k];
    ids.add(w.whoosh.light);
    ids.add(w.whoosh.heavy);
    for (const s in w.hit) ids.add(w.hit[s]);
  }
  for (const k in LOW_LAYER) if (LOW_LAYER[k]) ids.add(LOW_LAYER[k].id);
  return [...ids];
}
