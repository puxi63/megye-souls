// The spells of the ranger's wizard branch (TERV 5.6, K-18, K-22; W-17d): canon motifs, our own numbers. This file is
// the AUTHORITY for every spell timing, as frames.js is for the attacks: src/combat/spells.js reads it, the spell clips'
// events must equal it (qa/anim/events.mjs: the clip's `spell` field), qa/combat/data-lint.mjs checks it.
//
// A spell row (kind 'spell'), frames at 60 Hz, in the shape of an Elden Ring incantation (K-29: mechanics only —
// wind-up, release, recovery):
//   S      the wind-up (the staff drawn / raised); the cost is paid at the start (D-47: no regeneration until the end
//          or the cancel frame; at 0 stamina it does not start — the bar flashes as for a weapon)
//   A      the release: the effect spreads over these frames (a wave / a burst / a jet / the song); each target once
//   R      the recovery · RC  the roll-cancel after the end of A (real frames from the press, as an attack's RC)
//   stam   the stamina cost (no mana bar, K-18) · wis  the Wisdom requirement (below it the spell does not start)
//   track  the lock-on tracking stops this many frames before the release (as an attack's, JK-17)
//   area   { shape: 'ring' (r0 → r1 over A, around the caster's feet), 'sphere' (the same, around the staff head), 'cone'
//          (reach0 → reach1 over A, ± halfDeg of the facing, from the staff head) } — line of sight from the caster's chest
//   undead true: only the undead take it (enemy sheet `surface: 'undead'`, the barrow-wight)
//   MV / type  the damage on the catalyst's `spell` power (0 = none); stance  the stance damage (× the 0.8–1.2 type
//          clamp, as a blow's); feel / knock  the hit-feel and knock-back classes of src/combat/hit.js / frames.js
//   fear / blind  frames of the undead's stagger ("megtorpanás" / "vakulás" — an enemy 'flinch' named 'fear' / 'blind';
//          never inside an enemy's active frames, never a boss); immune  frames before it can be staggered by it again
//   breaksGrab  breaks the barrow-wight's cold grasp; cast while held, the effect comes at once (no wind-up: the call)
//   breakStance the undead's stance breaks at once (a boss takes `bossStance` instead)
//   dispels  what the torchlight dissolves (an enemy sheet with a `torch` rule: the shade, W-15) dissolves at once
//   glow   the staff light that stays after the release { frames, radius, intensity, fog (the fog density × while it
//          shines: "a ködben is lát") }
//   uses   per rest (null = unlimited) · granted  learnt only from an item or an event, never freely (TERV 5.6)
//   armor  the caster's hyper armour { from, to, poise } (as an attack row's)
// Damage: spell = staff.spell × (1 + 0.08 × upgrade) × MV × (1 + wis letter × (Bölcsesség − 10) / 40) × the target's
// type multiplier × difficulty (src/combat/damage.js spellDamage); the same in one or two hands (K-22).
//
// W-21c (K-33: three damage spells + one shield; K-30 / K-40 readability) adds:
//   role   'damage' | 'shield' | 'special' (the HUD / menu grouping; the song is a special, not one of the four)
//   color  the spell's colour (the HUD icon, the cast glow, the rune flash, the projectile; CSS hex) · rarity  K-37's
//          'common' | 'rare' | 'legendary' (the base set is common; the stronger kinds come with W-21d)
//   clip   the upper-body clip (spells sharing one have the same S / A / R — the clip's events are that row's)
//   projectile  a bolt launched at the release from the staff head { speed m/s, range m, radius m (the contact sphere),
//          splash m (the blast radius on impact, 0: none), splashMV (the blast's share of MV), homing rad/s (towards the
//          lock-on target only), drop m/s² (a slight arc), smoke (fx), from [forward, up] m (the staff head at the
//          release in the row's clip; default BOLT_FORWARD / BOLT_Y) } — stepped frame by frame in the hit step
//          (src/combat/spells.js: deterministic, pooled, no allocation)
//   close  the close variant (Tűzcsapás): the lock-on target (or the nearest enemy ahead) within `trigger` m at the cast
//          → no bolt, the short flame cone of `area` with `MV` instead [értelmezés]
//   undeadStance  × the stance damage on an undead (Villám a botból: it shakes the bones) [értelmezés]
//   ward   the light shield (Elbereth-hívás) { frames, taken (× the damage the hero takes), grabProof (the barrow-wight's
//          cold grasp cannot take hold) } — `fighter.ward`, read by resolve.js
//   blast  the light's burst "burns" the undead { embers } (FX only — the damage is MV)

/** Every spell id, in the order of the rest menu and the HUD (K-33: the three damage spells, the shield, the song). */
export const SPELL_IDS = Object.freeze(['staff-fire', 'staff-lightning', 'staff-light', 'elbereth-call', 'bombadil-song']);

export const SPELLS = Object.freeze({
  // FR II/3–4 (Gandalf lights the fir-wood against the wolves; the flame from the staff, "Naur an edraith ammen"
  // [ellenőrizendő] — the words are not used in the UI): K-33 — a fireball thrown from the staff head (a blast on
  // impact); with a foe within 3.4 m ahead the short flame cone instead (the close variant)
  'staff-fire': Object.freeze({
    kind: 'spell', id: 'staff-fire', icon: 'spellFire', role: 'damage', color: '#ff8a3a', rarity: 'common', clip: 'spell_fire',
    S: 20, A: 10, R: 28, RC: 18, stam: 28, wis: 12, track: 8,
    area: Object.freeze({ shape: 'cone', reach0: 0.8, reach1: 3.4, halfDeg: 30 }),
    projectile: Object.freeze({ speed: 17, range: 28, radius: 0.32, splash: 2.0, splashMV: 0.55, homing: 1.1, drop: 0.6, smoke: true }),
    close: Object.freeze({ trigger: 3.4, MV: 1.3 }),
    undead: false, MV: 1.5, type: 'fire', stance: 12, feel: 'heavy', knock: 'heavy', burn: 25,
    uses: null, granted: false,
  }),
  // K-33 (new): the lightning from the staff — the motif of the flashes seen over Weathertop (FR I/11) [értelmezés]: a
  // fast, nearly straight bolt that seeks the locked target; on the undead it shakes the bones (× 2 stance damage).
  // It shares the light's clip (the same S / A / R).
  'staff-lightning': Object.freeze({
    kind: 'spell', id: 'staff-lightning', icon: 'spellLightning', role: 'damage', color: '#9fd4ff', rarity: 'common', clip: 'spell_light',
    S: 18, A: 4, R: 26, RC: 18, stam: 22, wis: 11, track: 8,
    area: Object.freeze({ shape: 'bolt' }),
    projectile: Object.freeze({ speed: 55, range: 30, radius: 0.28, splash: 0, splashMV: 0, homing: 3.0, drop: 0, smoke: false, from: Object.freeze([0.3, 2.45]) }),
    undead: false, MV: 1.1, type: 'lightning', stance: 14, undeadStance: 2.0, feel: 'heavy', knock: 'light',
    uses: null, granted: false,
  }),
  // FR II/4 (Moria: Gandalf's staff lit with a blinding white light): K-33 — a blinding burst from the staff head that
  // BURNS the undead (holy damage, stance) and blinds them; the light stays on the staff for 10 s ("a ködben is lát")
  'staff-light': Object.freeze({
    kind: 'spell', id: 'staff-light', icon: 'spellLight', role: 'damage', color: '#f4f6ff', rarity: 'common', clip: 'spell_light',
    S: 18, A: 4, R: 26, RC: 18, stam: 26, wis: 10, track: 8,
    area: Object.freeze({ shape: 'sphere', r0: 1.0, r1: 7.0 }),
    undead: true, MV: 1.2, type: 'holy', stance: 22, feel: 'heavy', knock: 'light',
    blind: 90, immune: 360, dispels: true,
    blast: Object.freeze({ embers: true }),
    glow: Object.freeze({ frames: 600, radius: 12, intensity: 2.2, fog: 0.45 }),
    uses: null, granted: false,
  }),
  // FR I/12 (Weathertop: Frodo cries "O Elbereth! Gilthoniel!" and strikes at the Rider): K-33 — the name of the
  // Star-kindler called aloud as a ward: a shield of star-light round the hero for 6 s (−40 % damage taken, the cold
  // grasp cannot take hold); the undead near falter at the call; a held hero is let go at once
  'elbereth-call': Object.freeze({
    kind: 'spell', id: 'elbereth-call', icon: 'spellElbereth', role: 'shield', color: '#b8d0ff', rarity: 'common', clip: 'spell_elbereth',
    S: 24, A: 8, R: 30, RC: 20, stam: 30, wis: 9, track: 8,
    area: Object.freeze({ shape: 'ring', r0: 0.8, r1: 5.5 }),
    undead: true, MV: 0, type: 'holy', stance: 12, feel: 'heavy', knock: 'heavy',
    fear: 72, immune: 360, breaksGrab: true,
    ward: Object.freeze({ frames: 360, taken: 0.6, grabProof: true }),
    uses: null, granted: false,
  }),
  // FR I/8 (Fog on the Barrow-downs: Frodo sings Tom's summoning song; Tom's own song breaks the wight's spell): a rare,
  // strong song of deliverance — every undead in reach is broken (stance), the grasp is broken; once per rest, from an
  // item or an event only (K-33: a special, not one of the four)
  'bombadil-song': Object.freeze({
    kind: 'spell', id: 'bombadil-song', icon: 'spellSong', role: 'special', color: '#e2c96a', rarity: 'rare', clip: 'spell_song',
    S: 50, A: 30, R: 36, RC: 24, stam: 40, wis: 0, track: 8,
    area: Object.freeze({ shape: 'ring', r0: 1.0, r1: 12.0 }),
    undead: true, MV: 0, type: 'holy', stance: 0, feel: 'charged', knock: 'heavy',
    breakStance: true, bossStance: 60, breaksGrab: true,
    armor: Object.freeze({ from: 0, to: 50, poise: 80 }),
    uses: 1, granted: true,
  }),
});

/** The spell row of an id (throws on an unknown id). */
export function spell(id) {
  const s = SPELLS[id];
  if (!s) throw new Error(`spells: unknown spell ${id}`);
  return s;
}

/**
 * The spells a staff teaches when it is first owned (TERV 5.6 leaves it open [értelmezés]); the song is granted. W-21c:
 * the lightning joins (an older save learns it on its next load — additive); the call stays first (castable at Wisdom 9).
 */
export const STAFF_SPELLS = Object.freeze(['elbereth-call', 'staff-light', 'staff-fire', 'staff-lightning']);

/** The victim's hitstop of a spell hit (the caster takes none: no blade met anything). */
export const SPELL_HIT_HS = 4;

/** W-21c: the close variant row of a spell with `close` (the fire's flame cone) — built once. */
export const CLOSE_ROWS = Object.freeze(Object.fromEntries(Object.values(SPELLS).filter((r) => r.close).map((r) => [r.id, Object.freeze({ ...r, MV: r.close.MV, projectile: null, variant: 'close' })])));

/** W-21c: the spell's colour as 0…1 RGB (the FX tint; parsed once per call — call it at set-up, not per frame). */
export function spellRgb(id) {
  const c = SPELLS[id]?.color || '#ffffff';
  return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
}
