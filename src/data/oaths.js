// W-58 (TERV-2b 1.8): the oaths (Esküvések) — optional run modifiers sworn at a fire, and their rules. Pure data; the
// logic is src/progression/oaths.js, the screen src/ui/journal.js ("Kósza-napló"), the texts strings.hu.js OATH_TEXT.
//
// An oath lasts from the fire it was sworn at to the next rest (completed: an ornate badge) or the next faint (broken).
// At most two at a time; the oaths open once the hero has reached the Green Dragon (the TM-2 lantern, or a prototype
// lantern that stands for it). 6 / 6 completed → the Dúnedain steel ring (TERV-2b 5.3, data/rings.js).
//
// Per oath:
//   xp       the kill xp bonus while it is active (two oaths: the bonuses ADD — 1 + 0.25 + 0.5, [értelmezés], like the
//            talents' percentages of a kind)
//   fx       modifier pairs folded into the hero's registry (src/progression/modifiers.js: talentMods → `oath:<id>`)
//   flags    what the other systems read through oathEffects(s) (src/progression/oaths.js)
//   lore     tanulság at the completion (E-2: "kör végén +1 tanulság, ha élve érsz tűzhöz")
//   live     per part: null = applied now; else the work item / file whose system reads it later (the journal shows
//            those parts as "hamarosan" — the hand-off list in NOTES-W58-eskuvesek-naplo.md)
// The numbers are TERV-2b 1.8 [B]; the badge symbols and the run rule are [értelmezés].

/** The rules of the oaths. */
export const OATH_RULES = Object.freeze({
  maxActive: 2, //            at most two oaths at a time (TERV-2b 1.8)
  minKills: 1, //             [B] a rest counts as the run's end only after at least one kill since the swear (a rest
  //                          with no kill keeps the oath: the hero has not left the fire yet) [értelmezés]
  unlockAt: 'TM-2', //        the Green Dragon's hearth (TERV-2b 1.8 "Csak a Zöld Sárkány elérése után nyílik")
  ring: 'dunadan-steel-ring', // 6 / 6 completed (TERV-2b 5.3)
});

const O = (o) => Object.freeze({ ...o, fx: Object.freeze((o.fx || []).map((p) => Object.freeze(p))), flags: Object.freeze(o.flags || {}), live: Object.freeze(o.live || {}) });

export const OATHS = Object.freeze({
  E1: O({ id: 'E1', code: 'E-1', xp: 0.25, flags: { noTorch: 1 }, symbol: 'torch' }),
  E2: O({ id: 'E2', code: 'E-2', xp: 0.25, fx: [['flaskCharges', -2]], lore: 1, symbol: 'flask' }),
  E3: O({
    id: 'E3', code: 'E-3', xp: 0.4, symbol: 'moon',
    flags: { night: 1, density: 0.4, nightLootTier: 1 },
    // the Shire's area is night all the time for now (the prologue); a day cycle (W-40…) must keep the run at night
    // W-44b: the night and the density are live in the Shire since W-42 (population.js / time-story.js)
    live: { nightLootTier: 'W-59 (zsákmány II)' },
  }),
  E4: O({
    id: 'E4', code: 'E-4', xp: 0.5, symbol: 'hoof',
    fx: [['riderPct', 20]],
    flags: { riderHunt: 1 },
    live: { riderHunt: 'W-41c (a Lovas MI)', riderPct: 'resolve.js (a Lovas-sebzés)' },
  }),
  E5: O({ id: 'E5', code: 'E-5', xp: 0.75, flags: { pileAll: 1 }, symbol: 'heart' }),
  E6: O({
    id: 'E6', code: 'E-6', xp: 0.5, symbol: 'trees',
    flags: { groupPlus: 1, eliteMul: 2, materialMul: 1.5 },
    // W-44b: the group size and the elite chance are live in the Shire since W-42 (population.js)
    live: { materialMul: 'W-59 (zsákmány II)' },
  }),
});
export const OATH_IDS = Object.freeze(Object.keys(OATHS));
