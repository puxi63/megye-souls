// W-34b (TERV-2 1.5, TERV-2b 3.1 / 3.5 / 3.9): the ranger's INVOCATIONS ("fohászok") — the Shire campaign's
// replacement for the staff spells. The ranger is no wizard: no catalyst, no free casting; a few canon-based calls and
// lore, each with CHARGES (refilled at a fire / lantern), four slots, Bölcsesség (Wisdom) scaling and the I–III levels
// bought with tanulság (lore). This file is the AUTHORITY for every invocation number (frames at 60 Hz, metres);
// src/combat/spells.js runs them (the same cast timeline as a spell: startCast → release at S → the area over A → R),
// src/progression/invocations.js keeps the save block, src/ui/rest-invocations.js the rest-menu page.
//
// A row (kind 'invocation'), the level I values; `levels[1]` / `levels[2]` are what II / III ADD (cumulative: III has
// II's changes too — invRow() merges them, one frozen row per level, built once):
//   charges  per rest (TERV-2 1.5) · stam  the stamina paid at the start (D-47) · S / A / R / RC / track  as a spell row
//   castAs   the existing spell clip the hero plays (src/actors/player.js SPELL_CLIPS by the action name) — the
//            invocations have no clips of their own yet (W-34e / W-33 clip pass); the cast row's id is this alias,
//            its `inv` field the invocation id (the events carry the invocation id)
//   fx       the look of src/fx/spells.js it shares (SPELL_FX key) — plus its own bits there by invocation id
//   needs    'torch': a lit torch in the LEFT hand (not on the belt) — TERV-2 1.5 "fáklya kell a bal kézben"
//   area     { shape 'ring' r0 → r1 over A round the feet | 'cone' reach0 → reach1, ± halfDeg, from the chest }
//   dread    the dread kinds (Rider, nazgûl, the undead) in the ring: { frames (the stagger "megtorpanás"), knock (m) }
//   beast    the beasts and orcs (wolf, warg, orc): { frames, reach (m: only this close) } — men: nothing
//   resolveCut  what the call takes off a Rider's RESOLVE in the Ford's resolve mode (TERV-2 10.: W-52b) — an event
//            field only (combat:invocationHit.resolve); the W-25b Rider of the Shire has a life with its own table
//   ward     the hero's light shield { frames, taken, grabProof } (resolve.js wardOf) · clearsFear  the hero's fear → 0
//   fireBoost (III) the next `hits` fire hits of the hero × mul (the invocation's own fire; W-34f's focus pass may read
//            fighter.fireBoost for the torch blows too)
//   dmg / type / stance / burn  the flame: base damage × wisScale × the target's type multiplier × difficulty; the
//            burn { total, frames } a damage over time on the target (not on an infiniteHp foe: the Rider counts hits)
//   fuel     the torch's burn time it costs (s) · groundFire (III) { r, at (m ahead), frames, every, dmg }
//   heal     { frac (of max HP), frames } over time from the release · cleanse  fear, cold, sleep 0; the black
//            breath and the morgul wound end (fighter flags) — 'combat:cleanse'
//   aura     { frames, r, keepOut: the kinds that do not step in, wightDps, outline, allyFire (III) }
//   source   where it opens (TERV-2b 3.5 "Forrás / nyitás"): 'start' (known at I from a new campaign) or an NPC / place
//            (the area grants it: grantSource(state, id) → level 0 "learnable"; 1 tanulság then opens level I)
//   clip     W-34g: the invocation's OWN clip (tools/animedit/gen/hero-invocations.mjs; src/actors/player.js INV_CLIPS)
//   cry      W-34g Elendil: { poise, stance } off men and orcs in the ring · heroBuff { frames, poise, regenPct }
//            · pack (III) { frames } the pack members falter
//   channel  W-34g Gilthoniel: { drain (stamina / s), r, hpPct (/ s), focusPerSec, walk (III: the speed factor while
//            singing; 0 = moving ends it), moveStop (the stick magnitude that ends it) } — A is the longest song
//   blade    W-34g the blade ward: { frames, mul (the bite on the Riders / undead / orcs), firstStance (III: the first
//            warded hit's stance ×) }
//   camp     W-34g the watch fire: { r, frames, at (m ahead), fearDps, undeadDps, max (fires at once), fireArrows }
//   needs    'tinder' (W-34g): the tinderbox charge and 1 tow are spent at the start
//   focus    W-34f's "erősített" variant (fókusz 60; TERV-2b 3.5): invEmpRow() makes its cast row — the button held on
//            the cast's 10th frame turns the running cast into it (src/combat/focus.js; startup +6 f)

/** The four slots (TERV-2 1.5). */
export const INV_SLOTS = 4;

/** The W-34b invocations (TERV-2b 3.5 #22–25) — kept as they were (the W-34b QA walks exactly these four). */
export const INV_IDS = Object.freeze(['invElbereth', 'invAthelas', 'invTorchFire', 'invElvenLight']);
/** W-34g: the invocations II (TERV-2b 3.5 #26–29): Elendil's cry, Gilthoniel's song, the blade ward, the watch fire. */
export const INV_IDS_II = Object.freeze(['invElendilCry', 'invGilthoniel', 'invBladeWard', 'invWatchFire']);
/** W-34g: every invocation, in the order of the rest menu and the HUD. */
export const INV_ALL = Object.freeze([...INV_IDS, ...INV_IDS_II]);

/** The tanulság of each step (TERV-2b 3.1): open (→ I) 1, I → II 2, II → III 4 (+ the master). */
export const LORE_COST = Object.freeze([1, 2, 4]);
/** III needs a master (TERV-2b 3.1: "Elrond a fohászokhoz"); the save's invocations.masters[id]. */
export const INV_MASTER = 'elrond';

/** TERV-2 1.5: effect × (1 + 0.02 × (Bölcsesség − 10)); never below half [B]. */
export const WIS_STEP = 0.02;
export const wisScale = (wis) => Math.max(0.5, 1 + WIS_STEP * ((Number.isFinite(wis) ? wis : 10) - 10));

/** TERV-2b 3.9: the old spell ids (code ids of src/data/spells.js) → the invocation ids. null: deleted. */
export const SPELL_TO_INV = Object.freeze({
  'elbereth-call': 'invElbereth',
  'staff-fire': 'invTorchFire',
  'staff-light': 'invElvenLight',
  'bombadil-song': 'evBombadilSong',
  'staff-lightning': null,
});
/** TERV-2b 3.9: the same by the icon keys the TERV names (`spellElbereth` …) — the alias table of the icons. */
export const ICON_TO_INV = Object.freeze({ spellElbereth: 'invElbereth', spellFire: 'invTorchFire', spellLight: 'invElvenLight', spellSong: 'evBombadilSong', spellLightning: null, skSpells: 'skInvocations' });
/** The icon each invocation shows (src/ui/icons.js keys; W-34e painted their own — the alias table maps them). */
export const INV_ICON = Object.freeze({ invElbereth: 'spellElbereth', invAthelas: 'athelas', invTorchFire: 'spellFire', invElvenLight: 'spellLight', evBombadilSong: 'spellSong', skInvocations: 'skSpells', invElendilCry: 'spellElbereth', invGilthoniel: 'spellSong', invBladeWard: 'skStance', invWatchFire: 'fire' }); // (W-34g: page 2 has their own; these are the fallbacks)
/** The icons still borrowed from the nearest existing one (the W-34e painted-icon batch). */
export const MISSING_ICONS = Object.freeze([]); // (W-34e baked every invocation icon — 2026-11-23)

/** TERV-2 1.5: the deleted lightning — a save that had it EQUIPPED gets this instead. */
export const LIGHTNING_COMPENSATION = Object.freeze({ item: 'ancientWork', n: 1 });

/** The event items (not equippable; TERV-2b 3.5 #30): Bombadil's song stays the Barrow-downs slice's one-off. */
export const EVENT_ITEMS = Object.freeze({
  evBombadilSong: Object.freeze({ id: 'evBombadilSong', spell: 'bombadil-song', area: 'barrow-downs', uses: 1 }),
});

/** The sources (TERV-2 3.3 / 8.1; TERV-2b 3.5): who / where opens them. */
export const INV_SOURCES = Object.freeze({
  invElbereth: Object.freeze({ kind: 'npc', npc: 'gildor', where: 'M08 Gildor-domb (TM-3)' }),
  invAthelas: Object.freeze({ kind: 'start' }),
  invTorchFire: Object.freeze({ kind: 'start' }),
  invElvenLight: Object.freeze({ kind: 'npc', npc: 'elrond', where: 'V12 Völgyzugoly (Elrond)' }),
  // W-34g (TERV-2b 3.5 #26–29)
  invElendilCry: Object.freeze({ kind: 'npc', npc: 'lastBridge', where: 'TV-1 Utolsó Híd (kósza-rovás TAN-13) vagy a Megye Lovasa legyőzve', alt: 'shireRider' }),
  invGilthoniel: Object.freeze({ kind: 'npc', npc: 'gildor', where: 'TM-3 Gildor (alap) / V12 Tűzcsarnok (III)' }),
  invBladeWard: Object.freeze({ kind: 'npc', npc: 'smith', where: 'a Sírbuckák nyugathoni tőre, vagy a Lovas törött kardmarkolata a völgyzugolyi kovácsnál' }),
  invWatchFire: Object.freeze({ kind: 'start' }),
});
/** W-34g: the invocations Gildor teaches at his fire (TM-3): Elbereth (W-34b) and Gilthoniel's song. */
export const GILDOR_INVOCATIONS = Object.freeze(['invElbereth', 'invGilthoniel']);

/** The dread kinds / the beasts of the calls (by the enemy sheet's family / id; the undead by their surface). */
export const DREAD_FAMILIES = Object.freeze(['rider', 'nazgul', 'barrowdead', 'wight', 'shade', 'crawlhand']);
export const BEAST_FAMILIES = Object.freeze(['wolf', 'warg', 'orc', 'goblin']);

export const INVOCATIONS = Object.freeze({
  // FR I/3 (the elves' song drives the Rider off), FR I/12 (Frodo's cry on Weathertop): the name of the Star-kindler
  // called aloud — the Rider and the undead falter and are thrown back, beasts close by flinch, men do not care; the
  // hero's fear is gone and a light shield holds for 6 s. Opens at Gildor's fire (M08, TM-3).
  invElbereth: Object.freeze({
    kind: 'invocation', id: 'invElbereth', clip: 'inv_elbereth', castAs: 'elbereth-call', fx: 'elbereth-call', color: '#b8d0ff',
    charges: 2, stam: 20, S: 20, A: 30, R: 24, RC: 16, track: 8,
    area: Object.freeze({ shape: 'ring', r0: 0.8, r1: 6.0 }),
    dread: Object.freeze({ frames: 90, knock: 2.0 }),
    beast: Object.freeze({ frames: 40, reach: 2.5 }),
    immune: 360, resolveCut: 100,
    ward: Object.freeze({ frames: 360, taken: 0.6, grabProof: true }),
    clearsFear: true, feel: 'heavy', knock: 'heavy', type: 'holy',
    focus: Object.freeze({ cost: 60, name: 'csillag-kiáltás', r: 10, knock: 3, noAttack: 150 }),
    levels: Object.freeze([
      null,
      Object.freeze({ area: Object.freeze({ r1: 8.0 }), ward: Object.freeze({ frames: 480 }) }),
      Object.freeze({ fireBoost: Object.freeze({ hits: 2, mul: 1.5 }) }),
    ]),
  }),
  // Aragorn heals with athelas (FR I/12; RotK V/8): a channel — 20 f to crush the leaves, 70 f held (a roll ends it
  // from f40); 40 % HP over 8 s from the release, fear / cold / sleep 0, the black breath and the morgul wound end.
  // The athelas LEAF (an item) stays a separate consumable. Known from the start (the ranger's lore).
  invAthelas: Object.freeze({
    kind: 'invocation', id: 'invAthelas', clip: 'inv_athelas', castAs: 'bombadil-song', fx: 'athelas', color: '#9ad88a',
    charges: 1, stam: 30, S: 20, A: 1, R: 70, RC: 19, track: 0,
    heal: Object.freeze({ frac: 0.40, frames: 480 }),
    cleanse: true, feel: 'light', knock: 'light', type: 'holy',
    focus: Object.freeze({ cost: 60, name: 'királyok keze', now: 0.25 }),
    levels: Object.freeze([
      null,
      Object.freeze({ heal: Object.freeze({ frac: 0.48 }) }),
      Object.freeze({ charges: 2 }),
    ]),
  }),
  // Aragorn's burning brands on Weathertop and at the Ford (FR I/11–12): a cone of flame from the torch in the left
  // hand — 4 m, 60°: 90 fire + a 40 burn; wolves and wargs flee (their own fire rule: src/actors/ai/wolf.js); the
  // torch burns 20 s shorter. Known from the start.
  invTorchFire: Object.freeze({
    kind: 'invocation', id: 'invTorchFire', clip: 'inv_torchfire', castAs: 'staff-fire', fx: 'staff-fire', color: '#ff8a3a',
    charges: 3, stam: 15, S: 18, A: 10, R: 26, RC: 18, track: 8,
    needs: 'torch',
    area: Object.freeze({ shape: 'cone', reach0: 0.8, reach1: 4.0, halfDeg: 30 }),
    dmg: 90, type: 'fire', stance: 12, feel: 'heavy', knock: 'light',
    burn: Object.freeze({ total: 40, frames: 240 }),
    fuel: 20,
    focus: Object.freeze({ cost: 60, name: 'tűzvihar', reach: 6, halfDeg: 45, waves: 3, every: 20 }),
    levels: Object.freeze([
      null,
      Object.freeze({ area: Object.freeze({ reach1: 5.0, halfDeg: 37.5 }) }),
      Object.freeze({ groundFire: Object.freeze({ r: 1.6, at: 2.6, frames: 180, every: 20, dmg: 10 }) }),
    ]),
  }),
  // Glorfindel's radiance at the Ford (FR I/12), Elrond's blessing [értelmezés]: a 5 m aura round the hero for 20 s —
  // no fear builds up, the Rider and the undead do not step in, a barrow-wight inside burns 15 / s. Opens in Rivendell
  // (V12, Elrond); the prototype grants it with `&inv=all`.
  invElvenLight: Object.freeze({
    kind: 'invocation', id: 'invElvenLight', clip: 'inv_elvenlight', castAs: 'staff-light', fx: 'staff-light', color: '#f4f6ff',
    charges: 1, stam: 25, S: 24, A: 1, R: 20, RC: 14, track: 0,
    aura: Object.freeze({ frames: 1200, r: 5.0, keepOut: Object.freeze(['dread']), wightDps: 15, outline: true, allyFire: 1 }),
    feel: 'light', knock: 'light', type: 'holy',
    focus: Object.freeze({ cost: 60, name: 'hajnal-fény', r: 8, frames: 1800, trollStance: 20 }),
    levels: Object.freeze([
      null,
      Object.freeze({ aura: Object.freeze({ frames: 1500, r: 6.0 }) }),
      Object.freeze({ aura: Object.freeze({ allyFire: 1.2 }) }),
    ]),
  }),
  // ---------------------------------------------------------------------------------------- W-34g: invocations II
  // FR II/10 (Aragorn's war-cry, "Elendil!" [ellenőrizendő a hely]): the cry of the Dúnedain — men and orcs within 5 m
  // lose 40 poise and 20 stance (the poise loss can make them flinch, the stance can break), the hero stands firmer
  // (+30 poise) and catches his breath faster (+30 % stamina regeneration) for 8 s. The Rider and the undead ignore
  // it (a dread kind: Elbereth's work). Opens at the Last Bridge (TAN-13) or by defeating the Shire's Rider.
  invElendilCry: Object.freeze({
    kind: 'invocation', id: 'invElendilCry', clip: 'inv_elendil', castAs: 'elbereth-call', fx: 'elendil', color: '#ffd27a',
    charges: 2, stam: 18, S: 16, A: 12, R: 22, RC: 14, track: 8,
    area: Object.freeze({ shape: 'ring', r0: 0.8, r1: 5.0 }),
    cry: Object.freeze({ poise: 40, stance: 20 }),
    heroBuff: Object.freeze({ frames: 480, poise: 30, regenPct: 30 }),
    feel: 'heavy', knock: 'light', type: 'holy',
    focus: Object.freeze({ cost: 60, name: '„Elendil!”', hyper: 360, focusMul: 1.5 }),
    levels: Object.freeze([
      null,
      Object.freeze({ area: Object.freeze({ r1: 6.0 }), heroBuff: Object.freeze({ frames: 600 }) }),
      Object.freeze({ pack: Object.freeze({ frames: 120 }) }),
    ]),
  }),
  // FR II/1 (the hymn to Elbereth Gilthoniel in Rivendell — the text is NOT quoted): sung where the hero stands — 18 f
  // to begin, then up to 6 s of song (+6 stamina / s): a 4 m circle round him, HP +1.5 % / s and focus +5 / s, the
  // shades and the barrow-wights do not step in. Moving ends it (III: a slow walk at half speed is allowed). Gildor
  // teaches it at his fire (TM-3); III from the Hall of Fire (V12).
  invGilthoniel: Object.freeze({
    kind: 'invocation', id: 'invGilthoniel', clip: 'inv_gilthoniel', castAs: 'bombadil-song', fx: 'gilthoniel', color: '#c8d8ff',
    charges: 1, stam: 10, S: 18, A: 360, R: 16, RC: 10, track: 0,
    channel: Object.freeze({ drain: 6, r: 4.0, hpPct: 1.5, focusPerSec: 5, walk: 0, moveStop: 0.3 }),
    feel: 'light', knock: 'light', type: 'holy',
    focus: Object.freeze({ cost: 60, name: 'csillagkör', linger: 360 }),
    levels: Object.freeze([
      null,
      Object.freeze({ channel: Object.freeze({ r: 5.0 }) }),
      Object.freeze({ channel: Object.freeze({ walk: 0.5 }) }),
    ]),
  }),
  // FR I/8, RotK V/6 (the blades of Westernesse were wound with spells for the bane of Mordor [értelmezés]): the hero
  // draws his hand along the blade (20 f) — for 30 s his weapon bites ×1.3 on the Riders, the undead and the orcs, a
  // thin blue rune light along the edge. Opens with the westernesse dagger of the barrow or the Rider's broken hilt at
  // the smith of Rivendell.
  invBladeWard: Object.freeze({
    kind: 'invocation', id: 'invBladeWard', clip: 'inv_bladeward', castAs: 'staff-light', fx: 'bladeWard', color: '#8fc4ff',
    charges: 1, stam: 20, S: 20, A: 1, R: 18, RC: 12, track: 0,
    blade: Object.freeze({ frames: 1800, mul: 1.3, firstStance: 1 }),
    feel: 'light', knock: 'light', type: 'holy',
    focus: Object.freeze({ cost: 60, name: 'ébredő rovás', frames: 2700, fearCut: 5, fearR: 6 }),
    levels: Object.freeze([
      null,
      Object.freeze({ blade: Object.freeze({ frames: 2400 }) }),
      Object.freeze({ blade: Object.freeze({ firstStance: 2 }) }),
    ]),
  }),
  // FR I/11 (the fire in the dell under Weathertop): the hero kneels and strikes a small campfire before him (40 f;
  // the tinderbox and 1 tow are spent) — a 4 m safe circle for 20 s: wolves, wargs and hounds do not step in, the
  // Rider's fear falls 20 / s inside, an undead inside burns 10 / s. Known from the start (the ranger's craft).
  invWatchFire: Object.freeze({
    kind: 'invocation', id: 'invWatchFire', clip: 'inv_watchfire', castAs: 'bombadil-song', fx: 'watchFire', color: '#ffb05c',
    charges: 2, stam: 20, S: 40, A: 1, R: 24, RC: 16, track: 0,
    needs: 'tinder',
    camp: Object.freeze({ r: 4.0, frames: 1200, at: 1.2, fearDps: 20, undeadDps: 10, max: 1, fireArrows: false }),
    feel: 'light', knock: 'light', type: 'fire',
    focus: Object.freeze({ cost: 60, name: 'jelzőtűz', r: 6, frames: 2400 }),
    levels: Object.freeze([
      null,
      Object.freeze({ camp: Object.freeze({ frames: 1800 }) }),
      Object.freeze({ camp: Object.freeze({ max: 2 }) }),
    ]),
  }),
});

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
function merge(base, add) {
  if (!add) return base;
  const o = { ...base };
  for (const k of Object.keys(add)) o[k] = isObj(add[k]) && isObj(base[k]) ? Object.freeze({ ...base[k], ...add[k] }) : add[k];
  return o;
}

/** The rows by level (1–3), built once: { id: [rowI, rowII, rowIII] }. A row's `level` and `inv` are set. */
const ROWS = Object.freeze(Object.fromEntries(INV_ALL.map((id) => {
  const b = INVOCATIONS[id];
  const out = [];
  let cur = { ...b };
  for (let l = 0; l < 3; l++) {
    cur = merge(cur, b.levels[l]);
    out.push(Object.freeze({ ...cur, inv: id, level: l + 1 }));
  }
  return [id, Object.freeze(out)];
})));

/** The cast rows (what startCast gets: the clip alias as the id — the hero's clip by the action name), built once. */
const CAST_ROWS = Object.freeze(Object.fromEntries(INV_ALL.map((id) => [id, Object.freeze(ROWS[id].map((r) => Object.freeze({ ...r, id: r.castAs })))])));

/** The row of an invocation at a level (1–3; clamped). Throws on an unknown id. */
export function invRow(id, level = 1) {
  const r = ROWS[id];
  if (!r) throw new Error(`invocations: unknown invocation ${id}`);
  return r[Math.max(1, Math.min(3, level | 0 || 1)) - 1];
}
/** The cast row (id = the clip alias, inv = the invocation id). */
export function invCastRow(id, level = 1) {
  const r = CAST_ROWS[id];
  if (!r) throw new Error(`invocations: unknown invocation ${id}`);
  return r[Math.max(1, Math.min(3, level | 0 || 1)) - 1];
}
/** The charges of an invocation at a level. */
export const chargesOf = (id, level = 1) => invRow(id, level).charges;

/** The kind of an enemy for the calls: 'dread' | 'beast' | 'man' (by its sheet). */
export function invKindOf(def) {
  if (!def) return 'man';
  const fam = def.family || '';
  const id = def.id || '';
  if (DREAD_FAMILIES.includes(fam) || def.surface === 'undead' || def.undead === true || /rider|nazgul|wight/.test(id)) return 'dread';
  if (BEAST_FAMILIES.includes(fam) || /wolf|warg|orc|goblin/.test(id)) return 'beast';
  return 'man';
}

/**
 * W-34g: the kind of an enemy for Elendil's cry (TERV-2b 3.5 #26: men and orcs; III: the pack members falter):
 * 'dread' (never touched) | 'orc' | 'pack' (wolf, warg, hound) | 'man'.
 */
export function cryKindOf(def) {
  const k = invKindOf(def);
  if (k === 'dread') return 'dread';
  const fam = def?.family || '';
  const id = def?.id || '';
  if (fam === 'orc' || fam === 'goblin' || /orc|goblin/.test(id)) return 'orc';
  if (k === 'beast' || fam === 'hound' || /hound|dog/.test(id)) return 'pack';
  return 'man';
}
/** W-34g: the foes the blade ward bites (TERV-2b 3.5 #28: the Riders, the undead, the orcs). */
export function bladeWardBites(def) {
  const k = cryKindOf(def);
  return k === 'dread' || k === 'orc';
}
/** W-34g: the beasts the watch fire keeps out (TERV-2b 3.5 #29: wolf, warg, hound). */
export function fireShyOf(def) {
  return cryKindOf(def) === 'pack';
}
/** W-34g: the foes Gilthoniel's circle keeps out (TERV-2b 3.5 #27: the shade, the barrow-wight). */
export function songShyOf(def) {
  const id = def?.id || '';
  const fam = def?.family || '';
  return /shade|wight/.test(id) || fam === 'shade' || fam === 'wight';
}

/** The colour of an invocation as 0…1 RGB (set-up only). */
export function invRgb(id) {
  const c = INVOCATIONS[id]?.color || '#ffffff';
  return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
}

// ------------------------------------------------------------------------------------------------- W-34f: empowered
const EMP_ROWS = new WeakMap();
/**
 * W-34f (TERV-2b 3.5 "Erősített (fókusz 60)"): the empowered cast row of an invocation cast row (frozen, cached per
 * row — the talent-modified rows too): startup +6 f, and
 *   invElbereth   csillag-kiáltás — the ring 10 m, the dread kinds thrown 3 m and held 150 f ("nem támad")
 *   invAthelas    királyok keze — 25 % HP at once (`healNow`) + the heal over 8 s
 *   invTorchFire  tűzvihar — 6 m, ±45°, 3 waves 20 f apart (`waves`: the hit list renewed per wave)
 *   invElvenLight hajnal-fény — 8 m, 30 s; `trollStance` (the stone troll in the circle, −20 stance / 2 s: no troll yet)
 *   W-34g: invElendilCry „Elendil!” — the hero 6 s hyper armour and focus gain ×1.5 · invGilthoniel csillagkör — the
 *   circle stays 6 s after the song (`channel.linger`) · invBladeWard ébredő rovás — 45 s, every warded hit within 6 m
 *   takes 5 off the hero's fear · invWatchFire jelzőtűz — 6 m, 40 s, the arrows shot from the circle burn (a flag)
 * null for a row without a `focus` spec.
 */
export function invEmpRow(row) {
  if (!row || !row.inv || !row.focus || row.focusEmp) return null;
  let r = EMP_ROWS.get(row);
  if (r) return r;
  const F = row.focus;
  const o = { ...row, S: row.S + 6, focusEmp: true, empHu: F.name };
  if (row.inv === 'invElbereth') {
    o.area = Object.freeze({ ...row.area, r1: F.r });
    o.dread = Object.freeze({ ...row.dread, frames: Math.max(row.dread.frames, F.noAttack), knock: F.knock });
  } else if (row.inv === 'invAthelas') o.healNow = F.now;
  else if (row.inv === 'invTorchFire') {
    o.area = Object.freeze({ ...row.area, reach1: F.reach, halfDeg: F.halfDeg });
    o.waves = Object.freeze({ n: F.waves, every: F.every, A0: row.A });
    o.A = row.A + (F.waves - 1) * F.every;
  } else if (row.inv === 'invElvenLight' && row.aura) o.aura = Object.freeze({ ...row.aura, r: F.r, frames: Math.max(row.aura.frames, F.frames), trollStance: F.trollStance });
  // W-34g: the empowered invocations II
  else if (row.inv === 'invElendilCry' && row.heroBuff) o.heroBuff = Object.freeze({ ...row.heroBuff, hyper: F.hyper, focusMul: F.focusMul });
  else if (row.inv === 'invGilthoniel' && row.channel) o.channel = Object.freeze({ ...row.channel, linger: F.linger });
  else if (row.inv === 'invBladeWard' && row.blade) o.blade = Object.freeze({ ...row.blade, frames: Math.max(row.blade.frames, F.frames), fearCut: F.fearCut, fearR: F.fearR });
  else if (row.inv === 'invWatchFire' && row.camp) o.camp = Object.freeze({ ...row.camp, r: F.r, frames: Math.max(row.camp.frames, F.frames), fireArrows: true });
  r = Object.freeze(o);
  EMP_ROWS.set(row, r);
  return r;
}
