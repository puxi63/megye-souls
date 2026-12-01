// W-42: the Shire's loot (TERV-2 3.8 "Zsákmány-elhelyezés (a Megye, teljes lista)", the common drop table "Gyakori
// zsákmány: hajcsár 20 % kincs 10–30, 10 % lámpaolaj, 5 % kovácsvas; farkas 10 % kóc" — the W-19b table; TERV-2b 4.4
// the elites' guaranteed loot). Plain JS (no three): the node QA imports it.
//
//   PLACED       every row of 3.8 with the module that gives it (`by`) and whether it is in the game now (`live`) —
//                the later areas (W-40d…f, W-43) own theirs; the QA checks the list is complete and the live rows exist
//   COMMON       the common drop table by enemy family; rollDrops(type, rnd) → [{ id, n } | { treasure }]
//   ELITE_LOOT   EM-1 a guaranteed material, EM-2 treasure, EM-3 a lore fragment (W-59 turns them into tanulság —
//                counted in world.shire.pop.fragments), EM-5 tow, EM-6 10 % ancient smithing work
//   createLoot(ctx, { state, text, rnd, giveLoot, addMaterial }) → { onKill(e), eliteLoot(e, d), stats }
//
// The fixed per-kill treasure of the campaign (campaign.js TREASURE, the proto's interim kill treasure) stays until
// W-59 (the coordinator's decision, 2026-11-20); these drops come on top of it.

/** TERV-2 3.8, row by row: where, what, which module gives it, live now. */
const L = (where, what, by, live, note = '') => Object.freeze({ where, what, by, live, note });
export const PLACED = Object.freeze([
  L('Kezdés', 'kezdő-lap + kulacs 4, 1 athelas, 6 dobókés', 'campaign / prologue', true),
  L('M01', 'Bilbó vándorköpenye, Gandalf-tűzijáték ×1, öreg vándorbot, 2 mézes kenyér, köménymagos kalács, a kósza felszerelése', 'prologue', true),
  L('M03 MT-1', 'Gandalf-tűzijáték ×1, rézgyűrű tölgylevéllel', 'prologue', true),
  L('M04', 'lámpaolaj-korsó ×1 (ME-01), malom-kulcs (ME-02), kincs', 'prologue', true),
  L('MO2 MT-2', 'kincs 80, kovácsvas', 'prologue', true),
  L('M05', 'fabunkó (feladat), kereskedő-készlet', 'bywater', true),
  L('M06', '2 kóc, gomba-kosár (csűr)', 'bywater', true),
  L('MO6', 'vasvilla (ME-08 garantált), favágó fejsze (szekér), 3 pipafű, kovácsvas ×2', 'greenhill', true, 'a vasvilla / fejsze fegyver-adata a W-59-é (owed)'),
  L('M07 MT-3', 'kovácsvas, mézes kenyér', 'greenhill', true),
  L('M08', 'Elbereth-kiáltás fohász, tünde-ital ×1', 'woodyend', true, 'a tünde-ital tárgy-hatása a W-59-é (items.elvenDrink számláló)'),
  L('MO3 MT-4', 'bakföldi gyapjúköpeny, 2 kóc', 'woodyend', true),
  L('M09 / MO4', 'ezüst pecsétgyűrű, „a legjobb sör” ×3, rövid vadászíj + 12 nyíl (a patak-híd íjászától)', 'stock', true, 'a sör hatása és az íj a W-59 / W-17e-é (items.bestBeer számláló; a 12 nyíl megvan)'),
  L('M10 MT-6', '2 lámpaolaj, borostyánköves ezüstgyűrű', 'marish', true),
  L('M11', 'gomba-tál (3 gomba), 4 gomba-kosár (MT-7), Zsizsik gazda viharkabátja', 'farm', true),
  L('M12 / M13', 'a kompház: 3 lámpaolaj-korsó, a komp-rúd', 'boss-ferry / ferry', true, 'W-40f: a korsók a W-43a kompháza; a komp-rúd nem tárgy — a kompon van, csak az átkeléshez [értelmezés]'),
  L('MO5', 'a nádasba húzott csónak ládája: 2 lámpaolaj, kincs 60', 'causeway', true, 'W-40f: nem a TERV-2 3.8 sora — az opcionális zóna jutalma [értelmezés]'),
  L('Főellenség (elvonulás)', '600 tapasztalat, a komp lámpása, 2 kovácsvas, kincs 120', 'W-43', false),
  L('Főellenség (teljes legyőzés)', '+900 tapasztalat, a Lovas törött kardmarkolata, kincs 200', 'W-43', false),
  L('Gyakori zsákmány', 'hajcsár: 20 % kincs 10–30, 10 % lámpaolaj, 5 % kovácsvas; farkas: 10 % kóc', 'loot.js (W-42)', true),
]);

/** The common drops (TERV-2 3.8 / W-19b): the chance, the item (or treasure [lo, hi]). */
export const COMMON = Object.freeze({
  drover: Object.freeze([
    Object.freeze({ p: 0.2, treasure: Object.freeze([10, 30]) }),
    Object.freeze({ p: 0.1, id: 'lampOil', n: 1 }),
    Object.freeze({ p: 0.05, id: 'smithIron', n: 1 }),
  ]),
  wolf: Object.freeze([Object.freeze({ p: 0.1, id: 'tow', n: 1 })]),
});
/** The table of a type: the drovers (and the spy, Lotho's man too [értelmezés]) — the wolves; others none. */
export function tableOf(type) {
  if ((/^drover-/.test(type) && type !== 'drover-boss') || type === 'spy') return COMMON.drover;
  if (type === 'wolf' || type === 'wolf-leader' || type === 'wolf-white') return COMMON.wolf;
  return null;
}
/** The drops of one kill: each row rolled on its own. rnd() → [0, 1). */
export function rollDrops(type, rnd) {
  const t = tableOf(type);
  if (!t) return [];
  const out = [];
  for (const row of t) {
    if (rnd() >= row.p) continue;
    if (row.treasure) out.push({ treasure: row.treasure[0] + Math.floor(rnd() * (row.treasure[1] - row.treasure[0] + 1)) });
    else out.push({ id: row.id, n: row.n });
  }
  return out;
}

/** TERV-2b 4.4 the elites' loot ("garantált anyag / kincs / tanulság-töredék / kóc / ősi kovácsmunka 10 %"). */
export const ELITE_LOOT = Object.freeze({
  material: Object.freeze({ material: 'leather', n: 1 }), // [értelmezés: the Shire's material is bőr és ín]
  treasure: Object.freeze({ treasure: Object.freeze([30, 60]) }),
  fragment: Object.freeze({ fragment: 1 }), //               W-59: 3 fragments = 1 tanulság (the journal)
  tow: Object.freeze({ id: 'tow', n: 1 }),
  ancient: Object.freeze({ p: 0.1, id: 'ancientWork', n: 1 }),
});

/**
 * The kill-time loot of the Shire. o: { state, text?, rnd (() → [0, 1)), giveLoot(state, { id, n }), addMaterial?(id, n),
 * toastMs? }. Drops go straight into the pack (the campaign has no ground loot) with a toast line.
 */
export function createLoot(ctx, o) {
  const { state, rnd } = o;
  const stats = { kills: 0, rolls: 0, treasure: 0, items: {}, elite: 0 };
  const say = (m) => o.text?.show?.('toast', m, { frames: 150 });
  const label = { lampOil: 'lámpaolaj', smithIron: 'kovácsvas', tow: 'kóc', ancientWork: 'ősi kovácsmunka', leather: 'bőr és ín' };
  function give(d) {
    if (d.treasure) {
      state.treasure += d.treasure;
      stats.treasure += d.treasure;
      return `${d.treasure} kincs`;
    }
    if (d.material) {
      o.addMaterial?.(d.material, d.n);
      stats.items[d.material] = (stats.items[d.material] || 0) + d.n;
      return `${label[d.material] || d.material} ×${d.n}`;
    }
    const r = o.giveLoot(state, { id: d.id, n: d.n });
    if (r && r.ok === false) {
      state.items[d.id] = (state.items[d.id] ?? 0) + d.n;
    }
    stats.items[d.id] = (stats.items[d.id] || 0) + d.n;
    return `${label[d.id] || d.id} ×${d.n}`;
  }
  return {
    stats,
    /** A Shire enemy died: its common drops. True when something dropped. */
    onKill(e) {
      const type = e?.def?.id;
      if (!type || e.lootDone) return false;
      e.lootDone = true;
      stats.kills++;
      const drops = rollDrops(type, rnd);
      stats.rolls++;
      if (!drops.length) return false;
      const got = drops.map(give);
      say(`Zsákmány: ${got.join(', ')}`);
      ctx.bus?.emit?.('shire:drop', { id: e.id, type, drops });
      return true;
    },
    /** The elite's guaranteed part (4.4). */
    eliteLoot(e, d) {
      const row = ELITE_LOOT[d.loot];
      if (!row) return null;
      stats.elite++;
      if (row.fragment) {
        say('Egy tanulság-töredék — a Kósza-naplóba (hamarosan).');
        return 'fragment';
      }
      if (row.p != null && rnd() >= row.p) return null;
      const r = row.treasure ? { treasure: row.treasure[0] + Math.floor(rnd() * (row.treasure[1] - row.treasure[0] + 1)) } : row;
      const t = give(r);
      say(`${e.eliteName || 'Elit'}: ${t}`);
      return t;
    },
  };
}
