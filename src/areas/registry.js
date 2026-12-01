// The campaign frame (W-37, TERV-2 14.1): the areas of the game, their look defaults, the chapters of the chapter
// select and the area switch behind the loading screen. Data + small helpers, no three.js (node QA imports it).
//
// An AREA is one playable page: the page it runs on (an area switch is a page load — every system, program and
// buffer of the old area goes with the page, the new one warms up behind the loading screen), its default look
// (camera view + style: the new campaign is the high 3/4 camera and the stylized look — since W-46 the Barrow-downs
// slice too; the developer pages keep the shoulder camera and the current look) and its tile grid for the streaming (src/world/tiles.js
// createTileStreamer). A CHAPTER is a start point of the chapter select (title menu „Fejezetek”, the debug key F7 in
// the pause menu, `?chapter=<id>` on the title page): an area + an optional hero preset.
//
//   pageArea(location.search)          the area id of this page (?area=, else the legacy rules below) or null
//   areaLook(areaId)                   { cam: '34' | 'shoulder', style: 'stylized' | 'current' } — the defaults
//   chapterUrl(chapterId, o)           the page URL that starts a chapter (o.base: the game folder's URL prefix)
//   switchArea(url, { doc, areaId })   the loading screen up at once, the switch time noted (sessionStorage), the
//                                      page replaced — the next page's loading.js reports the switch time
//
// W-40a: the Shire runs on the GAME page as a real area (`index.html?area=shire` → src/areas/shire/area.js, the
// streamed 21 × 14 tile grid; its save is the campaign's own SAVE_NS.shire). The W-PROTO page (proto/shire/) stays
// as the page area `shire-proto` (pageArea; not an AREAS entry — its Hobbiton corner, its own save, the campaign
// look by the page rules; its map: src/ui/map-core.js MAP_AREAS) and still hosts the „Völgyzugoly felé” STUB (its area
// is W-50's) with the level-15 ranger of TERV-2b 1.x (CHAPTER_PRESETS.rivendell).

/** The look of the new campaign (the user, 2026-11-20: stylized + the high 3/4 camera). */
export const CAMPAIGN_LOOK = Object.freeze({ cam: '34', style: 'stylized' });
/** The look of the developer pages (sandbox, bench, qa/*.html): unchanged since W-28 (the old slice had it until W-46). */
export const LEGACY_LOOK = Object.freeze({ cam: 'shoulder', style: 'current' });

/** The world tile grid of the campaign (TERV-2 4.1: 21 × 14 tiles of 64 m — the Shire tx 0–13, the road tx 14–20). */
export const CAMPAIGN_GRID = Object.freeze({ cols: 21, rows: 14, tile: 64 });

export const AREAS = Object.freeze({
  shire: Object.freeze({
    // (`extra`: the area module until the conductor regenerates src/registry.gen.js — harmless afterwards)
    id: 'shire', hu: 'A Megye', sub: 'Zsákos-végtől a Bakvári kompig', page: 'index.html', query: 'area=shire&extra=areas/shire/area.js', look: CAMPAIGN_LOOK,
    campaign: 'shire', grid: CAMPAIGN_GRID, stub: false,
  }),
  'rivendell-road': Object.freeze({
    // (the area itself is W-46…W-53: until then the Shire map hosts the chapter's hero)
    id: 'rivendell-road', hu: 'Völgyzugoly felé', sub: 'az Utolsó Hídtól a Gázlóig', page: 'proto/shire/index.html', look: CAMPAIGN_LOOK,
    campaign: 'shire', grid: CAMPAIGN_GRID, stub: 'shire',
  }),
  'barrow-downs': Object.freeze({
    // W-46 (TERV-2 2.3): the slice on the new game's look — the 3/4 camera with the barrows' cut-away and the stylized
    // look; `legacy` stays: its own save slots and the title's slot flow (?slot=)
    id: 'barrow-downs', hu: 'A Sírbuckák', sub: 'Köd a Sírbuckákon', page: 'index.html', look: CAMPAIGN_LOOK, campaign: 'downs', legacy: true,
  }),
});
export const AREA_IDS = Object.freeze(Object.keys(AREAS));

/**
 * The chapter presets. `rivendell`: TERV-2b 1.x / 6.2 W-37 — a level-15 ranger, 18 talent points (17 from the levels
 * + 1 award), 14 tanulság, the sword +3, at the first gate of the road (K7, target 15–16), the Shire gates crossed.
 */
export const CHAPTER_PRESETS = Object.freeze({
  rivendell: Object.freeze({
    level: 15,
    // the 14 attribute points over the start (a ranger's spread): Életerő, Kitartás, Erő, Ügyesség, Bölcsesség
    attrs: Object.freeze({ vig: 4, end: 3, str: 2, dex: 4, wis: 1 }),
    talentPoints: 18,
    lore: 14,
    weapon: Object.freeze({ id: 'ranger-sword', plus: 3 }),
    gate: 'k7',
    crossed: Object.freeze(['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6']),
  }),
});

export const CHAPTERS = Object.freeze([
  Object.freeze({ id: 'megye', area: 'shire', hu: 'Megye', desc: 'Az új kampány eleje: a fiatal kósza Zsákos-végen — a prológus, Hobbitfalva és a malom.', preset: null }),
  Object.freeze({ id: 'sirbuckak', area: 'barrow-downs', hu: 'Sírbuckák-szelet', desc: 'Szeptember 26.: Bombadil házából a dombokra. Magas, rögzített kamera, stilizált látvány, a saját mentéshelyek.', preset: null, legacy: true }),
  Object.freeze({ id: 'volgyzugoly-fele', area: 'rivendell-road', hu: 'Völgyzugoly felé', desc: '15. szintű kósza, 18 tehetség-pont, 14 tanulság, +3-as kard. A terület még vázlat: a Megye térképén indul.', preset: 'rivendell' }),
]);
export const CHAPTER_BY_ID = Object.freeze(Object.fromEntries(CHAPTERS.map((c) => [c.id, c])));

/** Save namespaces of the chapters on the Shire page (the Megye chapter keeps the prototype's own one). */
export const CHAPTER_SAVENS = Object.freeze({ megye: 'wproto', 'volgyzugoly-fele': 'wproto-rv' });

const qs = (search) => new URLSearchParams(search || '');

/**
 * The area of a page: `?area=<id>`; else the legacy rules — the game page with a save slot (`?slot=`) is the
 * Barrow-downs slice, the Shire page (proto/shire/) is the Shire; the developer pages (`?sandbox=1`, `?bench=`) and
 * the title page have none (null).
 */
export function pageArea(search = globalThis.location?.search ?? '', pathname = globalThis.location?.pathname ?? '') {
  const p = qs(search);
  const a = p.get('area');
  if (a && AREAS[a]) return a;
  if (/\/proto\/shire\//.test(pathname)) return p.get('chapter') === 'volgyzugoly-fele' ? 'rivendell-road' : 'shire-proto';
  if (p.has('slot')) return 'barrow-downs';
  return null;
}

/**
 * The default look of an area. A page without an area: the developer pages (sandbox, bench, qa/*.html) keep the legacy look —
 * their QA judges the shared core on the old slice, and every W-29…W-36 test of the new look passes its flags — while
 * the title page (and every later area page) gets the campaign look.
 */
export function areaLook(areaId, search = globalThis.location?.search ?? '', pathname = globalThis.location?.pathname ?? '') {
  const p = qs(search);
  // W-46: the slice's bench / sandbox pages (they set ?slot= themselves) keep measuring the shared core on the legacy
  // look, as before — the new look there is `&cam=34&style=stylized`
  if (areaId && AREAS[areaId]?.legacy && (p.has('bench') || p.get('sandbox') === '1')) return LEGACY_LOOK;
  if (areaId && AREAS[areaId]) return AREAS[areaId].look;
  // (the QA pages under qa/ — contact sheets, stands — are developer pages too)
  if (p.has('bench') || p.get('sandbox') === '1' || /\/qa\//.test(pathname)) return LEGACY_LOOK;
  return CAMPAIGN_LOOK;
}

/**
 * The URL (relative to the game folder) that starts a chapter. o: { fresh (a new run of the chapter: true), slot,
 * difficulty, kit, extra (more query) }. The Barrow-downs chapter needs a slot (the title's slot flow gives it).
 */
export function chapterUrl(chapterId, o = {}) {
  const ch = CHAPTER_BY_ID[chapterId];
  if (!ch) throw new Error(`chapter: unknown ${chapterId}`);
  const area = AREAS[ch.area];
  const q = new URLSearchParams();
  if (area.legacy) {
    q.set('slot', String(o.slot ?? 1));
    if (o.fresh) q.set('fresh', '1');
    if (o.fresh && o.kit) q.set('kit', o.kit);
    if (o.difficulty === 'story') q.set('diff', 'story');
  } else {
    for (const [k, v] of new URLSearchParams(area.query || '')) q.set(k, v);
    q.set('chapter', ch.id);
    if (!area.query) q.set('savens', CHAPTER_SAVENS[ch.id] || 'wproto');
    // (W-40a: the real campaign's chapter CONTINUES its save — SAVE_NS.shire, the user's run — unless a fresh start is
    // asked for explicitly; the proto pages keep their throw-away fresh runs)
    if (area.query ? o.fresh === true : o.fresh !== false) q.set('fresh', '1');
  }
  if (o.extra) for (const [k, v] of new URLSearchParams(o.extra)) q.set(k, v);
  return `${area.page}?${q.toString()}`;
}

/** The sessionStorage key of a pending switch: { t (epoch ms), from, to }. */
export const SWITCH_KEY = 'kozepfold-souls-area-switch';
/** The switch budget (TERV-2 14.1 W-37: area switch ≤ 4 s). */
export const SWITCH_BUDGET_MS = 4000;

/**
 * Starts an area switch: notes the start (the next page's loading screen measures the switch against it), shows the
 * loading screen with the area's title at once and replaces the page. o: { doc, areaId, from, navigate (QA: false
 * only notes and shows) }. Returns the noted record.
 */
export function switchArea(url, o = {}) {
  const doc = o.doc || globalThis.document;
  const rec = { t: Date.now(), from: o.from ?? pageArea(), to: o.areaId || null, url };
  try {
    globalThis.sessionStorage?.setItem(SWITCH_KEY, JSON.stringify(rec));
  } catch {
    /* no session storage: the switch is just not measured */
  }
  o.onBefore?.(rec);
  if (o.navigate !== false && doc?.defaultView) doc.defaultView.location.href = url;
  return rec;
}

/**
 * The arrival of a switch on the new page (loading.js calls it when the screen goes): { ms, from, to } once, or null
 * when the page was not reached through switchArea (a reload, a typed address). Older than 60 s: not a switch.
 */
export function takeSwitch(now = Date.now()) {
  try {
    const raw = globalThis.sessionStorage?.getItem(SWITCH_KEY);
    if (!raw) return null;
    globalThis.sessionStorage.removeItem(SWITCH_KEY);
    const rec = JSON.parse(raw);
    const ms = now - rec.t;
    if (!(ms >= 0 && ms < 60000)) return null;
    return { ms, from: rec.from, to: rec.to, withinBudget: ms <= SWITCH_BUDGET_MS };
  } catch {
    return null;
  }
}
