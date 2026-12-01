// W-59 (TERV-2b 5.5 "Ládák, titkok: … + 18 új láda (anyag és kincs, zónánként 1–2)"): the 18 new containers of the
// Shire (11, a kit crate each) and of the Rivendell road (7, a ranger's cache / a traveller's pack — no prop: the
// W-64 glint marks the spot), and the loot II pieces owed by an OLD container (TERV-2b 5.2: the ranger's hood in
// MT-3, the tarred cloak on the drovers' cart, the straw hat in the barn).
//
//   SHIRE_CACHES / ROAD_CACHES   { id, zone, at [x, y] map m, hu, items [[id, n]], treasure }
//   CACHE_CHEST_ROWS             the Shire rows in the chest-marks.js row shape (the glint follows the opened flag)
//   ROAD_CHEST_ROWS              the road rows (its own marks: src/areas/rivendell-road/area.js)
//   CRATE_PLACEMENTS             the kit 'crate' pieces of the Shire caches (src/world/props.js createKitDressing extra)
//   cachesOf(s) · cacheOpen(s, id) · openCache(s, row) → { lines }   the save: world.caches { [id]: true } (additive)
//   LATE_LOOT · grantLate(s) → [{ id, hu }]   a piece owed by an opened old container, given once (world.smith.late)
//   createCaches(ctx, o) → { step(frame, intent, consumed) → used, rows, stats, debug() }   the interactions
//
// Pure part: no three (the node QA imports it). Save compat: an older record has no `world.caches` — every new
// container is closed; nothing of the old containers changes (their own flags), the owed pieces come once.
import { matAdd, smithOf } from '../../progression/smith.js';
import { giveLoot } from '../../progression/state.js';
import { ITEMS } from '../../data/items.js';

const C = (id, zone, at, hu, items, treasure = 0) => Object.freeze({ id, zone, at: Object.freeze(at), hu, items: Object.freeze(items.map((x) => Object.freeze(x))), treasure });

/** The Shire's 11 (beside the critical path, 3–8 m off it — qa/progression/w59.mjs checks the props and the water). */
export const SHIRE_CACHES = Object.freeze([
  C('w59-m02', 'M02', [170.3, 645.7], 'egy láda a Domb hátán', [['honeyBread', 1]], 30),
  C('w59-m03', 'M03', [197.5, 598.5], 'egy láda a lyuk-sor végén', [['tow', 2]], 40),
  C('w59-m04', 'M04', [211.0, 493.1], 'egy láda a dűlőút mellett', [['leather', 1]], 30),
  C('w59-m05', 'M05', [424.0, 433.1], 'egy láda a fogadó udvara mögött', [['lampOil', 1]], 50),
  C('w59-m06', 'M06', [587.6, 369.7], 'egy láda a zöld dűlő torkában', [['smithIron', 1]], 30),
  C('w59-m07', 'M07', [762.1, 232.3], 'egy láda a mélyút partján', [['leather', 2]], 40),
  C('w59-m08', 'M08', [844.9, 339.0], 'egy láda Erdőlak mellett', [['athelas', 1], ['tow', 1]], 40),
  C('w59-m09', 'M09', [974.2, 471.6], 'egy láda a Tuskó-út mentén', [['leather', 1]], 60),
  C('w59-m10', 'M10', [1096.0, 490.0], 'egy láda a gátak között', [['smithIron', 1], ['lampOil', 1]], 0),
  C('w59-m12', 'M12', [1183.8, 413.5], 'egy láda a mérföldkő mögött', [['leather', 2]], 50),
  C('w59-m14', 'M14', [1300.2, 362.8], 'egy láda a keleti stégnél', [['honeyBread', 1]], 60),
]);
/** The road's 7 [értelmezés: the rangers' caches — the Dúnedain watch the Road; the dead travellers' packs; the orcs' plunder]. */
export const ROAD_CACHES = Object.freeze([
  C('w59-v01', 'V01', [52.0, 333.0], 'kósza-rejtek a kőkörben', [['orcIron', 2]], 40),
  C('w59-v02a', 'V02', [240.5, 329.5], 'a halott utazó batyuja', [['athelas', 1], ['leather', 1]], 50),
  C('w59-v02b', 'V02', [518.5, 327.0], 'a másik utazó batyuja', [['smithIron', 1]], 40),
  C('w59-v03', 'V03', [310.0, 640.0], 'kósza-rejtek a toronyrom falánál', [['ancientWork', 1]], 60),
  C('w59-v04', 'V04', [441.0, 516.0], 'kósza-rejtek a tisztás szélén', [['leather', 2]], 50),
  C('w59-v05', 'V05', [491.0, 573.0], 'az orkok zsákmány-batyuja', [['orcIron', 3], ['lampOil', 1]], 0),
  C('w59-v06', 'V06', [754.0, 479.0], 'kósza-rejtek a kilátónál', [['leather', 2]], 80),
]);
export const ALL_CACHES = Object.freeze([...SHIRE_CACHES, ...ROAD_CACHES]);

/** The save block (made on first use). */
export function cachesOf(s) {
  const w = s.world || (s.world = {});
  return w.caches && typeof w.caches === 'object' ? w.caches : (w.caches = {});
}
export const cacheOpen = (s, id) => !!s?.world?.caches?.[id];

const MAT_HU = Object.freeze({ leather: 'bőr és ín', orcIron: 'ork-vas' });
/** Opens a cache: its contents into the pack (the new materials into the roguelite store). Returns { lines }. */
export function openCache(s, row) {
  const lines = [];
  if (cacheOpen(s, row.id)) return { lines, already: true };
  for (const [id, n] of row.items) {
    if (MAT_HU[id]) {
      matAdd(s, id, n);
      lines.push(`${MAT_HU[id]} ×${n}`);
    } else {
      const r = giveLoot(s, { id, n });
      if (r.ok) lines.push(n > 1 ? `${ITEMS[id]?.hu || id} ×${n}` : ITEMS[id]?.hu || r.hu);
    }
  }
  if (row.treasure) {
    s.treasure += row.treasure;
    lines.push(`${row.treasure} kincs`);
  }
  cachesOf(s)[row.id] = true;
  return { lines };
}

// ------------------------------------------------------------------------------------------- the owed pieces (5.2)
const W_OF = (s) => (s?.world?.shire && typeof s.world.shire === 'object' ? s.world.shire : {});
/** TERV-2b 5.2's new pieces in the Shire's old containers: given when the container is (or was already) opened. */
export const LATE_LOOT = Object.freeze([
  Object.freeze({ key: 'mt3-hood', id: 'ranger-hood', chest: 'mt3', opened: (W) => !!W.greenhill?.mt3 }), //  M07 MT-3
  Object.freeze({ key: 'cart-cloak', id: 'tarred-cloak', chest: 'cart', opened: (W) => !!W.greenhill?.cart }), // MO6 the cart
  Object.freeze({ key: 'barn-hat', id: 'straw-hat', chest: 'barn', opened: (W) => !!W.bywater?.barn }), //   M06 the barn
]);
/** Gives every owed piece whose container is open now (once; a piece owned already only sets the flag). */
export function grantLate(s) {
  if (!s || s.campaign !== 'shire') return [];
  const W = W_OF(s);
  const out = [];
  for (const L of LATE_LOOT) {
    if (!L.opened(W)) continue;
    const late = smithOf(s).late;
    if (late[L.key]) continue;
    late[L.key] = true;
    if (s.owned.includes(L.id)) continue;
    const r = giveLoot(s, { id: L.id, n: 1 });
    if (r.ok) out.push({ id: L.id, hu: r.hu });
  }
  return out;
}

// ------------------------------------------------------------------------------------------- marks, crates
/** The Shire caches in the chest-marks.js row shape (opened(W, state) reads world.caches). */
const markRow = (r, by) => Object.freeze({ id: r.id, zone: r.zone, inter: r.id, at: r.at, lift: 0.95, opened: (W, s) => cacheOpen(s, r.id), floor: null, can: null, by, hu: r.hu });
export const CACHE_CHEST_ROWS = Object.freeze(SHIRE_CACHES.map((r) => markRow(r, 'caches')));
export const ROAD_CHEST_ROWS = Object.freeze(ROAD_CACHES.map((r) => Object.freeze({ ...markRow(r, 'caches'), lift: 0.35 })));
/** The kit crates of the Shire caches (the 'common' kit is loaded on the Shire; yaw from the id — deterministic). */
export const CRATE_PLACEMENTS = Object.freeze(SHIRE_CACHES.map((r, i) => Object.freeze({ kit: 'crate', at: r.at, yaw: (i * 37) % 90 - 45, id: `w59-crate-${r.zone}` })));

export const CACHE_PROMPT = '{interact} Kinyitod';

/**
 * The interactions of the caches of one area. o = { rows (SHIRE_CACHES | ROAD_CACHES), state, hero, text, groundY(X, Z,
 * nearY), save(), applyHero?(), late (true on the Shire: the owed pieces) }.
 */
export function createCaches(ctx, o) {
  const { rows, state, hero, text } = o;
  const stats = { opened: 0, late: 0 };
  const R = { prompt: null };
  const toast = (m, frames = 300) => text?.show?.('toast', m, { frames });
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  function nearest() {
    let best = null;
    let bd = 1.7;
    for (const r of rows) {
      if (cacheOpen(state, r.id)) continue;
      const d = distTo(r.at);
      if (d > bd) continue;
      const g = o.groundY ? o.groundY(r.at[0], -r.at[1], hero.actor.y) : hero.actor.y;
      if (Number.isFinite(g) && Math.abs(g - hero.actor.y) > 1.6) continue;
      bd = d;
      best = r;
    }
    return best;
  }
  function showPrompt(r) {
    if (r === R.prompt) return;
    const t = r ? `${CACHE_PROMPT}: ${r.hu}` : null;
    if (t) text?.show?.('hint', t);
    else if (R.prompt && text?.slots?.hint?.text === `${CACHE_PROMPT}: ${R.prompt.hu}`) text.hide('hint');
    R.prompt = r;
  }
  function checkLate() {
    if (!o.late) return;
    const got = grantLate(state);
    if (!got.length) return;
    stats.late += got.length;
    o.applyHero?.();
    o.save?.();
    toast(got.map((g) => `${g.hu} — a holmid közé került.`).join('\n'), 320);
  }
  checkLate();
  return {
    rows,
    stats,
    R,
    open(r) {
      const res = openCache(state, r);
      if (res.already) return res;
      stats.opened++;
      o.applyHero?.();
      o.save?.();
      toast(`${r.hu}: ${res.lines.join(', ')}`, 320);
      ctx.bus?.emit?.('loot:cache', { id: r.id, zone: r.zone });
      return res;
    },
    step(frame, intent, consumed) {
      if (frame % 30 === 0) checkLate();
      const r = consumed || !hero.fighter?.alive ? null : nearest();
      showPrompt(r);
      if (r && intent?.cmd?.interact) {
        this.open(r);
        showPrompt(null);
        return true;
      }
      return false;
    },
    debug: () => ({ open: rows.filter((r) => !cacheOpen(state, r.id)).map((r) => r.id), stats: { ...stats } }),
  };
}
