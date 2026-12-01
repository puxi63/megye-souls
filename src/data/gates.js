// Power gates (TERV-2b 1.4, 1.7/3; W-34c): the zone sections of the campaigns, each closed by a defining enemy or
// group (the "kapuőr"), with its TARGET LEVEL — at that level the average player gets through in 1–2 tries. A gate
// never forbids (no invisible wall); it only tells how strong the hero should be. Pure data: no DOM, no three.
//
//   GATES            every gate in route order (the Shire first, then the road to Rivendell)
//   GATE_BY_ID       id → gate
//   SHIRE_GATES      the Shire campaign's gates (K0 … BOSS)
//   DANGER           the name-bar colour by (target level − hero level): white ≤ 0, yellow +1…+3, orange +4…+6,
//                    red ≥ +7 („korai — túl erős”, K-36)
//   ROGUELITE        the death / perseverance / mini-boss numbers of TERV-2b 1.2
//
// Gate fields: id (save key), code (the TERV label), campaign, zones, hu (the guard / what is learnt), target [lo, hi]
// (the lower bound is the one compared: a hero AT the lower bound sees white), hp [lo, hi] (the HP band of a hero at
// the target, [B]), opens (what follows), optional (side gates, K2+ / K4+ / K8+ / K10), mini (the mini-boss enemy id of
// TERV-2b 4.3, when the gate has one), crossXp (the xp for crossing it, TERV-2b 5.5: +100 at K1 … +300 at K9; [B]
// in between, linear), crossSmith (W-60: the ancient smith-work for crossing it, TERV-2b 5.5 "1 ősi kovácsmunka a
// K6-tól" — the Shire's K6 / BOSS (W-73: crossed in the game by src/areas/shire/gate-evidence.js) and the road's
// K7 / K8 / K9).

const G = (o) => Object.freeze({ optional: false, mini: null, crossXp: 0, crossSmith: 0, ...o, target: Object.freeze(o.target), hp: Object.freeze(o.hp), zones: Object.freeze(o.zones) });

export const GATES = Object.freeze([
  // --- the Shire (TERV-2b 1.4; the boss TERV-2 6.)
  G({ id: 'k0', code: 'K0', campaign: 'shire', zones: ['M01', 'M02'], hu: 'a Lovas (szkript, nem harcolható) — rejtőzés', target: [1, 1], hp: [400, 400], opens: 'RM-1 kiskapu' }),
  G({ id: 'k1', code: 'K1', campaign: 'shire', zones: ['M03', 'M04'], hu: 'malom-rakodók + kopó — célrögzítés, gurulás, hárítás', target: [2, 3], hp: [420, 420], opens: 'TM-2 felé az út, RM-2 zsilip-palló', crossXp: 100 }),
  G({ id: 'k2', code: 'K2', campaign: 'shire', zones: ['M05', 'M06'], hu: 'szekér-csapda, pányvás — csapat-harc', target: [4, 5], hp: [450, 450], opens: 'M07', crossXp: 125 }),
  G({ id: 'k2p', code: 'K2+', campaign: 'shire', zones: ['MO6'], hu: 'mini-főellenség: a hajcsár-gazda', target: [7, 7], hp: [480, 480], opens: 'vasvilla, fejsze, kincs', optional: true, mini: 'drover-boss' }),
  G({ id: 'k3', code: 'K3', campaign: 'shire', zones: ['M07'], hu: 'úti Lovas (lopakodás) + 2 járőr + déli kém', target: [6, 8], hp: [470, 490], opens: 'RM-3, M08', crossXp: 150 }),
  G({ id: 'k4', code: 'K4', campaign: 'shire', zones: ['M08'], hu: 'erdőszéli falka + Lovas-jelenet → TM-3, Elbereth', target: [8, 9], hp: [495, 495], opens: 'RM-4', crossXp: 175 }),
  G({ id: 'k4p', code: 'K4+', campaign: 'shire', zones: ['MO3'], hu: 'mini-főellenség: a fehér falkavezér', target: [10, 10], hp: [505, 505], opens: 'fehér farkasbunda', optional: true, mini: 'wolf-white-leader' }),
  G({ id: 'k5', code: 'K5', campaign: 'shire', zones: ['M09', 'M10'], hu: 'mini-főellenség: a hídvámos + mocsári falka', target: [9, 11], hp: [505, 515], opens: 'TM-2b, RM-5', mini: 'tollman', crossXp: 200 }),
  G({ id: 'k6', code: 'K6', campaign: 'shire', zones: ['M11', 'M12'], hu: 'kutyák (nem halálos), lovas Lovas a töltésen, éjjeli kopók', target: [11, 12], hp: [520, 520], opens: 'mérföldkő', crossXp: 225, crossSmith: 1 }),
  G({ id: 'boss', code: 'BOSS', campaign: 'shire', zones: ['M13'], hu: 'a komp Lovasa', target: [12, 14], hp: [520, 545], opens: 'átkelés, M14', crossSmith: 1 }),
  // --- the road to Rivendell (TERV-2b 1.4; listed for completeness — W-50…W-53 place them)
  G({ id: 'k7', code: 'K7', campaign: 'rivendell', zones: ['V01'], hu: 'ork-hídfő + felderítők kürttel', target: [15, 16], hp: [560, 560], opens: 'TV-1', crossXp: 250, crossSmith: 1 }),
  G({ id: 'k8', code: 'K8', campaign: 'rivendell', zones: ['V02'], hu: 'farkas- és varg-falkák, crebain, vándor kőtroll', target: [16, 18], hp: [570, 590], opens: 'TV-2, RZ-3', crossXp: 275, crossSmith: 1 }),
  G({ id: 'k8p', code: 'K8+', campaign: 'rivendell', zones: ['V05'], hu: 'mini-főellenség: az ork-főnök', target: [19, 19], hp: [595, 595], opens: 'régi tünde tőr', optional: true, mini: 'orc-chief' }),
  G({ id: 'k9', code: 'K9', campaign: 'rivendell', zones: ['V06'], hu: 'varg-lovasok + mini-főellenség: a nagy szürke varg-vezér', target: [19, 21], hp: [600, 615], opens: 'RZ-2', mini: 'warg-grey-leader', crossXp: 300, crossSmith: 1 }),
  G({ id: 'set', code: 'SET', campaign: 'rivendell', zones: ['V08'], hu: 'Az ár', target: [20, 22], hp: [610, 630], opens: 'TV-4, Völgyzugoly' }),
  G({ id: 'k10', code: 'K10', campaign: 'rivendell', zones: ['V03'], hu: 'a toronyrom kőtrollja (elit)', target: [22, 24], hp: [630, 650], opens: 'troll-kincs pengéje', optional: true }),
]);

export const GATE_BY_ID = Object.freeze(Object.fromEntries(GATES.map((g) => [g.id, g])));
export const SHIRE_GATES = Object.freeze(GATES.filter((g) => g.campaign === 'shire'));

/** The name-bar danger bands (TERV-2b 1.7/3): `max` = the largest (target − hero level) of the band. */
export const DANGER = Object.freeze([
  Object.freeze({ key: 'white', max: 0, color: '#f1ece0', hu: 'megfelelő' }),
  Object.freeze({ key: 'yellow', max: 3, color: '#f2d35a', hu: 'erős' }),
  Object.freeze({ key: 'orange', max: 6, color: '#f08a3a', hu: 'nagyon erős' }),
  Object.freeze({ key: 'red', max: Infinity, color: '#e2412f', hu: 'korai — túl erős' }),
]);

/**
 * TERV-2b 1.2 numbers. bank / pile: the unspent xp at a faint (75 % stays at once, 25 % lies in the pile);
 * perseverance (Kitartás-jutalom, [B]): +5 % xp from the gate's enemies per faint at the same gate, at most +25 %
 * (5 faints), reset when the gate is crossed; miniMemory: the part of a mini-boss's lost HP (measured from the HP it
 * started the fight with) that stays when the hero faints or rests before defeating it.
 */
export const ROGUELITE = Object.freeze({
  bank: 0.75,
  pile: 0.25,
  perseverance: Object.freeze({ perFaint: 0.05, max: 0.25 }),
  miniMemory: 0.5,
});

/**
 * W-60 (qa/balance/gates.mjs, NOTES-W60-kapuk-megye.md): the kill xp of a campaign's ordinary enemies (not the
 * mini-bosses, not the Rider / the bosses) is multiplied by this. W-65 raised the Shire's density ×2–3 with the same
 * per-kill xp, so one full clear gave ~12 400 xp (level 21) against the TERV-2b 1.6 budget of ~3 700 (level 12 after
 * ~1.5 clears): the hero walked into every gate 4–9 levels over its target. 0.5 brings a clear back to ~6 300 xp and
 * the gate arrivals of the bot campaign back to the target band. The enemy sheets keep their xp (the Barrow-downs and
 * the journal read them); only the Shire campaign's kill handler applies the factor.
 */
export const KILL_XP = Object.freeze({ shire: 0.5, rivendell: 1 });
