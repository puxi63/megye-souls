// The title screen (TERV 7.3, 8.6, K-03; W-21): the game's title (K-03, our own) and the chapter title (FR I/8) over a
// slow drifting mist, "Nyomj meg egy gombot", then the menu — Folytatás (the most recent save) · Új játék (slot 1–3,
// difficulty, W-21e: the starting kit, K-49) · Beállítások · Irányítás · Stáblista (the CC0 sources and the Tolkien note, TERV 8.6) · W-71: Mentések
// (src/ui/save-page.js: export / import / restore — the only page here that writes the saves). The version
// stands in the corner; the debug line (core/debug.js, forced on by main.js here) shows the WebGL renderer (TERV 7.3,
// question #6). Saves are only READ here (core/save.js peek / decode); nothing is written (except by the W-71 Mentések page).
//
// W-67 (the user, 2026-11-26): Új játék starts the SHIRE CAMPAIGN at Bag End (the `?area=shire` page, a fresh run; no kit
// choice — the prologue gives the gear); Folytatás continues the most recent save in ITS area (a Barrow-downs slot →
// `?slot=N`, the Shire campaign → `?area=shire`). The old slot → difficulty → kit flow stays behind Fejezetek →
// Sírbuckák-szelet, and is the Új játék flow of the QA pages (`?qa=1`) unless `&title=shire` (newGameFlow).
//
// Starting: bus 'title:start' { slot, fresh, difficulty, kit, area, url } (the area reads `&kit=`). Until the area exists (W-20 / W-27 wire the game mode), the
// start offers the sandbox with the resting places instead (its own save namespace, never the game's).
// A system for the game mode (registry: `ui/title`; before the regeneration `?extra=ui/title.js`).
import { STEP_ORDER } from '../core/loop.js';
import { createSaveStore, decode, SAVE_NS, saveOptionsFor, SLOTS } from '../core/save.js';
import { CHAPTER_TITLE, GAME_TITLE } from '../data/names.js';
import { KIT_IDS, KITS } from '../data/kits.js';
import { ATTRS, DIFFICULTIES } from '../data/progression.js';
import { ARMOUR } from '../data/armour.js';
import { CHAPTER_TEXT, KIT_TEXT, MENU_TEXT, SAVE_IO_TEXT, SETTINGS_TEXT, SPELL_TEXT, TITLE_CAMPAIGN_TEXT, TITLE_TEXT } from '../data/strings.hu.js';
import { WEAPONS } from '../data/weapons.js';
import { controlsPage, createMenu, UI_DEFAULTS } from './screens.js';
import { attachDowns } from './art.js';
import { chapterPage, startChapter } from './chapter.js'; // W-37
import { AREAS, CHAPTER_BY_ID, chapterUrl, switchArea } from '../areas/registry.js'; // W-37
import { showLoading } from './loading.js'; // W-37
import { itemIcon } from './icons.js';
import { installTheme, setUiScale } from './theme.js';

const CSS = `
#titlescreen { position: fixed; inset: 0; z-index: 11; overflow: hidden; color: var(--ui-text); font-family: var(--ui-serif);
  background: radial-gradient(ellipse 80% 70% at 50% 38%, #1a1f2a 0%, #0f1218 45%, #08090c 100%); }
#titlescreen canvas.ui-downs { opacity: .9; }
#titlescreen::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgba(5, 6, 9, 0.35), transparent 30%, transparent 55%, rgba(5, 6, 9, 0.55)); }
#titlescreen .mist { position: absolute; left: -25%; top: 30%; width: 150%; height: 70%; opacity: .55; pointer-events: none;
  background: radial-gradient(ellipse 30% 22% at 30% 50%, rgba(150, 160, 175, 0.16), transparent 70%), radial-gradient(ellipse 26% 18% at 70% 60%, rgba(150, 160, 175, 0.13), transparent 70%),
  radial-gradient(ellipse 40% 25% at 50% 80%, rgba(120, 130, 145, 0.14), transparent 70%); animation: titleMist 38s ease-in-out infinite alternate; will-change: transform; }
#titlescreen .mist.b { top: 45%; opacity: .4; animation-duration: 53s; animation-direction: alternate-reverse; }
@keyframes titleMist { from { transform: translateX(-6%); } to { transform: translateX(6%); } }
#titlescreen .head { z-index: 1; position: absolute; left: 0; right: 0; top: 19vh; text-align: center; transform: scale(var(--ui-scale, 1)); }
#titlescreen h1 { margin: 18px 0 10px; font-weight: normal; font-size: clamp(2.6rem, 5.6vw, 5.4rem); letter-spacing: .12em; color: #ece0bf; font-weight: 500; font-variant: small-caps; text-shadow: 0 2px 2px rgba(0, 0, 0, 0.8), 0 0 30px rgba(0, 0, 0, 0.9), 0 0 60px rgba(226, 194, 122, 0.12); }
#titlescreen .chapter { margin: 0 0 18px; font-style: italic; font-size: clamp(1.1rem, 1.7vw, 1.6rem); color: #b9ae92; letter-spacing: .08em; }
#titlescreen .rule { width: min(520px, 60vw); height: 1px; margin: 0 auto; background: var(--ui-rule); position: relative; }
#titlescreen .rule::after { content: ''; position: absolute; left: 50%; top: -3px; width: 7px; height: 7px; margin-left: -3.5px; transform: rotate(45deg); background: #08090c; box-shadow: 0 0 0 1px var(--ui-line-light); }
#titlescreen .press { z-index: 1; position: absolute; left: 0; right: 0; top: 66vh; text-align: center; font-size: 18px; letter-spacing: .2em; color: #cbbf9f; animation: titlePress 2.4s ease-in-out infinite; }
#titlescreen .press[hidden] { display: none; }
@keyframes titlePress { 0%, 100% { opacity: .35; } 50% { opacity: .95; } }
#titlescreen .ver { position: absolute; right: 16px; top: 12px; font-size: 12px; color: #6f6858; letter-spacing: .05em; }
#titlemenu { top: auto; bottom: 9vh; transform: translateX(-50%) scale(var(--ui-scale, 1)); transform-origin: 50% 100%; width: min(460px, 90vw); text-align: left; z-index: 27; }
#titlemenu.wide { width: min(640px, 92vw); }
#title { display: none !important; }
#titlemenu.xwide { width: min(900px, 94vw); display: grid; grid-template-columns: minmax(230px, 290px) 1fr; column-gap: 26px; align-items: start; }
#titlemenu.xwide > * { grid-column: 1 / -1; }
#titlemenu.xwide > .ui-list { grid-column: 1; }
#titlemenu.xwide > .kitcard { grid-column: 2; }
/* the kit page is tall enough to reach the title: the title fades out instead of showing through the panel */
#titlescreen .head { transition: opacity .2s ease; }
body:has(#titlemenu.xwide) #titlescreen .head { opacity: 0; }
#titlemenu .ui-list li .v.kitrole { font-size: 13px; color: #a89c80; font-style: italic; }
.kitcard { position: relative; padding: 14px 18px 12px; min-height: 250px; box-shadow: inset 0 0 0 1px rgba(125, 106, 69, 0.45); background: linear-gradient(180deg, rgba(26, 24, 20, 0.72), rgba(10, 10, 12, 0.72)); }
.kitcard::before { content: ''; position: absolute; left: 10px; right: 10px; top: 4px; height: 1px; background: linear-gradient(90deg, transparent, rgba(201, 184, 138, 0.55), transparent); }
.kitcard h3 { margin: 0 0 2px; font-weight: 500; font-size: 22px; letter-spacing: .12em; font-variant: small-caps; color: #efe2bd; }
.kitcard .role { margin: 0 0 10px; font-style: italic; color: #b9ae92; font-size: 14px; }
.kitcard .items { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
.kitcard .it { width: 84px; text-align: center; font-size: 11.5px; line-height: 1.2; color: #cfc4a8; }
.kitcard .it .ic { display: block; width: 52px; height: 52px; margin: 0 auto 4px; padding: 6px; box-sizing: border-box; color: #d9c48e; box-shadow: inset 0 0 0 1px rgba(201, 184, 138, 0.5), 0 0 10px rgba(0, 0, 0, 0.6); background: radial-gradient(circle at 50% 40%, rgba(60, 52, 38, 0.6), rgba(10, 10, 12, 0.85)); transform: rotate(0deg); }
.kitcard .it.sp .ic { color: #dfe8ff; box-shadow: inset 0 0 0 1px rgba(170, 196, 255, 0.55), 0 0 12px rgba(150, 180, 255, 0.25); }
.kitcard .it .ic svg { width: 100%; height: 100%; }
.kitcard .at { display: grid; grid-template-columns: 96px 1fr 26px; gap: 3px 8px; align-items: center; font-size: 13px; margin: 0 0 10px; }
.kitcard .at .bar { height: 5px; background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1px rgba(125, 106, 69, 0.35); }
.kitcard .at .bar i { display: block; height: 100%; background: linear-gradient(90deg, #7d6a45, #d9c48e); }
.kitcard .at .bar i.up { background: linear-gradient(90deg, #8a7a48, #f0dc9a); box-shadow: 0 0 6px rgba(240, 220, 154, 0.5); }
.kitcard .at b { font-weight: normal; text-align: right; color: #efe2bd; }
.kitcard .at b.up { color: #f6e2a0; } .kitcard .at b.dn { color: #a0948a; }
.kitcard .desc { margin: 0; font-size: 14.5px; line-height: 1.45; color: #ddd3bb; }
`;

/** W-67: the area a save record belongs to — the Shire campaign or (every older record) the Barrow-downs slice. */
export const areaOfSave = (state) => (state?.campaign === 'shire' || state?.world?.area === 'shire' ? 'shire' : 'barrow-downs');

/**
 * W-73 (W-53 open item 4): where in the campaign a Shire-campaign record is — 'shire', 'rivendell-road' (the road's
 * page wrote `world.area`) or 'rivendell' (the hub). Folytatás continues THERE (the Shire → road exit switch itself
 * stays off: causeway-data.js EXIT.live).
 */
export const campaignAreaOf = (state) => {
  const a = state?.world?.area;
  return a === 'rivendell-road' || a === 'rivendell' ? a : 'shire';
};

/** W-73: the road's and the hub's campaign hooks (the record continues: rivendell-road/area.js, rivendell/area.js). */
export const ROAD_CONTINUE_URL = 'index.html?area=rivendell-road&extra=areas/rivendell-road/area.js&from=shire';
export const HUB_CONTINUE_URL = 'index.html?area=rivendell&extra=areas/rivendell/area.js&from=road';

/**
 * W-73: the page URL Folytatás opens for a Shire-campaign save summary ({ at, fire }): the Shire chapter, the road at its
 * last lit fire (the road's own load rule), or the hub (at TV-5 when the record rested there last).
 */
export function campaignContinueUrl(s) {
  if (s?.at === 'rivendell-road') return ROAD_CONTINUE_URL;
  if (s?.at === 'rivendell') return `${HUB_CONTINUE_URL}${s.fire === 'TV-5' ? '&fire=TV-5' : ''}`;
  return shireStartUrl(false);
}

/** W-73: the place name of a campaign save on the Folytatás row (the hub has no AREAS row of its own). */
export const campaignPlace = (at) => (at === 'rivendell' ? TITLE_CAMPAIGN_TEXT.hub : AREAS[at]?.hu || AREAS.shire.hu);

/** W-73: the record's last fire when it is lit (the hub's TV-5 load), else null. */
const lastLitFire = (state) => {
  const f = state?.world?.lastFire;
  return f && (state.world.litFires || []).includes(f) ? f : null;
};

/**
 * Slot summaries (read only): [{ slot, empty, level, seconds, t, difficulty, readOnly, error, area }]. `storage`: the
 * node QA's memory storage (else the page's own, saveOptionsFor).
 */
export function readSlots(ctx, storage = null) {
  const opts = saveOptionsFor(ctx);
  const store = createSaveStore(storage ? { ...opts, storage } : opts);
  return SLOTS.map((slot) => {
    const out = { slot, empty: true, level: 0, seconds: 0, t: 0, difficulty: 'normal', error: false, area: 'barrow-downs' };
    try {
      const raw = store.storage.getItem(store.key(slot)) ?? store.storage.getItem(store.bakKey(slot));
      if (raw === null) return out;
      const { state } = decode(raw);
      Object.assign(out, { empty: false, level: state.level, seconds: state.stats?.playSeconds ?? 0, t: state.t ?? 0, difficulty: state.difficulty, area: areaOfSave(state) });
      if (out.area === 'shire') Object.assign(out, { at: campaignAreaOf(state), fire: lastLitFire(state) }); // (W-73)
    } catch {
      out.empty = false;
      out.error = true;
    }
    return out;
  });
}

/**
 * W-67: the Shire campaign's save (read only): { area: 'shire', slot: 1, empty, level, seconds, t, error, proto }. The real
 * page: SAVE_NS.shire slot 1, else the prototype's record that the Shire page carries over once (SAVE_NS.shireProto,
 * `proto: true`). A QA page: the Shire uses the page's own namespace (src/areas/shire/campaign.js storeOf) — its slot 1
 * when that holds a Shire record.
 */
export function readShireSave(ctx, storage = null) {
  const out = { area: 'shire', slot: 1, empty: true, level: 0, seconds: 0, t: 0, error: false, proto: false, at: 'shire', fire: null };
  const opts = saveOptionsFor(ctx);
  const st = storage || opts.storage;
  const keys = ctx.qa || ctx.mode === 'bench' ? [`${opts.ns}-1`, `${opts.ns}-1-bak`] : [`${SAVE_NS.shire}-1`, `${SAVE_NS.shire}-1-bak`, `${SAVE_NS.shireProto}-1`];
  for (const k of keys) {
    let raw = null;
    try {
      raw = st.getItem(k);
    } catch {
      raw = null;
    }
    if (raw === null) continue;
    try {
      const { state } = decode(raw);
      if (areaOfSave(state) !== 'shire') return out; // (a QA slot 1 holding a Barrow-downs record: not the Shire's)
      return Object.assign(out, { empty: false, level: state.level, seconds: state.stats?.playSeconds ?? 0, t: state.t ?? 0, proto: k.startsWith(SAVE_NS.shireProto), at: campaignAreaOf(state), fire: lastLitFire(state) });
    } catch {
      if (k.startsWith(SAVE_NS.shireProto)) continue; // (an unreadable prototype record is never carried over)
      return Object.assign(out, { empty: false, error: true });
    }
  }
  return out;
}

/**
 * W-67: the save Folytatás continues — the most recent readable one of the Barrow-downs slots and the Shire campaign
 * (each routed by its own `area`), or null. `shire` may be null (a QA page: its Shire save is one of the slots).
 */
export function latestSave(slots, shire = null) {
  const all = [...slots, ...(shire ? [shire] : [])].filter((s) => s && !s.empty && !s.error);
  return all.sort((a, b) => b.t - a.t)[0] || null;
}

/**
 * W-67: which flow Új játék opens — 'shire' (the campaign at Bag End: the real game) or 'legacy' (the Barrow-downs
 * slot → difficulty → kit flow). `&title=shire|legacy` decides; else the QA pages keep the legacy flow their tests
 * drive (qa/ui/ui.mjs, w21e.mjs, qa/area/area3.mjs, qa/ui/icons.mjs) and the real page starts the Shire.
 */
export function newGameFlow(params, qa = false) {
  const t = params?.get?.('title');
  if (t === 'shire' || t === 'legacy') return t;
  return qa ? 'legacy' : 'shire';
}

/** W-67: the page URL of the Shire campaign: a fresh run (Új játék) or its save continued (Folytatás). */
export const shireStartUrl = (fresh) => chapterUrl('megye', fresh ? { fresh: true } : {});

/** W-21e (K-49): the detail card of a starting kit (items with their icons, the attributes, the text). */
export function kitCardHtml(id) {
  const k = KITS[id] || KITS[KIT_IDS[0]];
  const base = KITS.kosza.attrs;
  const nameOf = (x) => WEAPONS[x]?.hu || ARMOUR[x]?.hu || x;
  const items = [...k.right, ...k.left, k.body].filter(Boolean)
    .map((x) => `<div class="it"><span class="ic">${itemIcon(x)}</span>${nameOf(x)}</div>`).join('')
    + k.spells.map((x) => `<div class="it sp"><span class="ic">${itemIcon(null, x === 'staff-light' ? 'spellLight' : 'spell')}</span>${SPELL_TEXT.names[x] || x}</div>`).join('');
  const at = ATTRS.map((a) => {
    const v = k.attrs[a.id];
    const d = v - base[a.id];
    const cls = d > 0 ? 'up' : d < 0 ? 'dn' : '';
    return `<span>${a.hu}</span><span class="bar"><i class="${d > 0 ? 'up' : ''}" style="width:${Math.round((v / 16) * 100)}%"></i></span><b class="${cls}">${v}</b>`;
  }).join('');
  return `<div class="kitcard" data-kit="${k.id}"><h3>${KIT_TEXT.names[k.id]}</h3><p class="role">${KIT_TEXT.roles[k.id]}</p>`
    + `<div class="items">${items}</div><div class="at">${at}</div><p class="desc">${KIT_TEXT.desc[k.id]}</p></div>`;
}

const fmtTime = (s) => {
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} óra ${m % 60} perc` : `${m} perc`;
};

export function createTitle(ctx, { doc = document } = {}) {
  installTheme(doc);
  if (!doc.getElementById('titlescreen-css')) {
    const st = doc.createElement('style');
    st.id = 'titlescreen-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  // index.html's placeholder #title stays in the DOM (W-01's smoke reads it); the stylesheet above hides it
  const root = doc.createElement('div');
  root.id = 'titlescreen';
  root.innerHTML = `<div class="mist"></div><div class="mist b"></div><div class="head"><div class="rule"></div><h1></h1><p class="chapter"></p><div class="rule"></div></div>`
    + `<div class="press"></div><div class="ver"></div>`;
  root.querySelector('h1').textContent = GAME_TITLE.hu;
  root.querySelector('.chapter').textContent = CHAPTER_TITLE.hu;
  root.querySelector('.press').textContent = TITLE_TEXT.pressAny;
  root.querySelector('.ver').textContent = `${TITLE_TEXT.version} ${ctx.VERSION || ''}`;
  doc.body.appendChild(root);
  attachDowns(root, doc); // W-21b: the painted misty Barrow-downs at dusk behind the title (painted once)
  const press = root.querySelector('.press');
  const stats = { starts: [] };
  let pressed = false;
  let newDifficulty = ctx.settings?.get('ui')?.difficulty || 'normal';

  const menu = createMenu({ doc, id: 'titlemenu', onClose: () => menu.open(mainPage()) });

  const flow = newGameFlow(ctx.params, !!ctx.qa);
  /** W-67: the Shire save of this page (the real page reads the campaign's own namespace; a QA page: its slot 1). */
  const shireSave = () => (ctx.qa ? readSlots(ctx).find((s) => s.slot === 1 && s.area === 'shire') || { empty: true } : readShireSave(ctx));
  const continueLabel = (s) => (s.area === 'shire' ? `${campaignPlace(s.at)}${s.proto ? ` · ${TITLE_CAMPAIGN_TEXT.protoSave}` : ''}` : `${TITLE_TEXT.slot} ${s.slot} · ${AREAS['barrow-downs'].hu}`);

  function mainPage() {
    const slots = readSlots(ctx);
    // W-67: every save routes by its area (a QA page's Shire save is one of its slots; the real page reads it apart)
    const latest = latestSave(slots, ctx.qa ? null : readShireSave(ctx));
    return {
      id: 'title-main',
      title: '',
      info: () => [],
      rows: () => [
        { label: TITLE_TEXT.continue, value: latest ? continueLabel(latest) : '', disabled: !latest, ok: () => (latest.area !== 'shire' ? start(latest.slot, false) : latest.at && latest.at !== 'shire' ? startCampaignAt(latest) : startShire(false)) },
        { label: TITLE_TEXT.newGame, ok: () => (flow === 'shire' ? newShire() : menu.push(slotPage())) },
        // W-37: the chapter select (Megye · Sírbuckák-szelet · Völgyzugoly felé); the old slice → the slot flow
        { label: CHAPTER_TEXT.menu, ok: () => menu.push(chapterPage(ctx, menu, { onLegacy: () => menu.push(slotPage()) })) },
        { label: TITLE_TEXT.settings, ok: async () => menu.push((await import('./settings.js')).settingsPage(ctx, menu)) },
        { label: TITLE_TEXT.controls, ok: () => menu.push(controlsPage(ctx, menu)) },
        { label: TITLE_TEXT.credits, ok: () => menu.push(creditsPage()) },
        // W-71: the save export / import / restore (last row: the older rows keep their places)
        { label: SAVE_IO_TEXT.titleRow, ok: async () => menu.push((await import('./save-page.js')).savePage(ctx, menu)) },
      ],
    };
  }
  function slotPage() {
    const slots = readSlots(ctx);
    return {
      id: 'title-slots',
      title: TITLE_TEXT.newGame,
      info: () => [],
      rows: () => slots.map((s) => ({
        label: `${TITLE_TEXT.slot} ${s.slot}`,
        value: s.empty ? TITLE_TEXT.slotEmpty : s.error ? TITLE_TEXT.slotReadOnly : `${s.level}. ${TITLE_TEXT.slotLevel} · ${fmtTime(s.seconds)}${s.difficulty === 'story' ? ` · ${DIFFICULTIES.story.hu}` : ''}`,
        disabled: s.error,
        ok: () => menu.push(s.empty ? difficultyPage(s.slot) : overwritePage(s.slot)),
      })),
    };
  }
  function overwritePage(slot) {
    return {
      id: 'title-overwrite',
      title: MENU_TEXT.confirm,
      info: () => [TITLE_TEXT.overwrite],
      rows: () => [{ label: MENU_TEXT.no, ok: () => menu.pop() }, { label: MENU_TEXT.yes, ok: () => menu.replace(difficultyPage(slot)) }],
    };
  }
  function difficultyPage(slot) {
    return {
      id: 'title-difficulty',
      title: SETTINGS_TEXT.difficulty,
      info: () => [],
      rows: () => ['normal', 'story'].map((id) => ({
        label: DIFFICULTIES[id].hu,
        value: id === newDifficulty ? '◆' : '',
        desc: id === 'story' ? SETTINGS_TEXT.difficultyHint : '',
        ok: () => {
          newDifficulty = id;
          ctx.settings?.set('ui', 'difficulty', id);
          menu.push(kitPage(slot));
        },
      })),
    };
  }
  /** W-21e (K-49): the starting-kit page — four kits, the selected one's items, attributes and a short text. */
  function kitPage(slot) {
    return {
      id: 'title-kit',
      title: KIT_TEXT.title,
      sub: KIT_TEXT.sub,
      wide: true,
      info: () => [],
      rows: () => KIT_IDS.map((id) => ({
        kit: id,
        label: KIT_TEXT.names[id],
        valueHtml: `<span class="kitrole">${KIT_TEXT.roles[id]}</span>`,
        ok: () => start(slot, true, id),
      })),
      extra: (sel) => kitCardHtml(sel?.kit || KIT_IDS[0]),
    };
  }
  /** W-67: Új játék on the real page — the Shire campaign at Bag End (an existing Shire save: confirm first). */
  function newShire() {
    if (shireSave().empty) startShire(true);
    else menu.push(shireOverwritePage());
  }
  function shireOverwritePage() {
    return {
      id: 'title-overwrite-shire',
      title: MENU_TEXT.confirm,
      info: () => [TITLE_CAMPAIGN_TEXT.overwrite],
      rows: () => [{ label: MENU_TEXT.no, ok: () => menu.pop() }, { label: MENU_TEXT.yes, ok: () => startShire(true) }],
    };
  }
  /** W-67: the Shire campaign's page (`?area=shire`, the chapter „Megye”): fresh = a new campaign, else its save. */
  function startShire(fresh) {
    const url = shireStartUrl(fresh);
    const e = { slot: 1, fresh, difficulty: newDifficulty, kit: null, area: 'shire', url };
    stats.starts.push(e);
    ctx.bus.emit('title:start', e);
    if (!ctx.qa) {
      showLoading(CHAPTER_TEXT.switching(AREAS.shire.hu), doc, 'shire');
      switchArea(url, { doc, areaId: 'shire' });
    }
  }
  /** W-73: Folytatás of a campaign record on the road / in the hub — its own page with the campaign's record. */
  function startCampaignAt(s) {
    const url = campaignContinueUrl(s);
    const e = { slot: 1, fresh: false, difficulty: newDifficulty, kit: null, area: s.at, url };
    stats.starts.push(e);
    ctx.bus.emit('title:start', e);
    if (!ctx.qa) {
      showLoading(CHAPTER_TEXT.switching(campaignPlace(s.at)), doc, 'rivendell-road'); // (the chapter line: „Völgyzugoly felé”)
      switchArea(url, { doc, areaId: s.at });
    }
  }
  function start(slot, fresh, kit = null) {
    // W-20a: the Barrow-downs scene; W-37: as an area switch (the loading screen at once, the switch time measured)
    const url = `${location.pathname}?slot=${slot}${fresh ? '&fresh=1' : ''}${fresh && kit ? `&kit=${kit}` : ''}${newDifficulty === 'story' ? '&diff=story' : ''}${ctx.params?.get('extra') ? `&extra=${ctx.params.get('extra')}` : ''}`;
    const e = { slot, fresh, difficulty: newDifficulty, kit, area: 'barrow-downs', url };
    stats.starts.push(e);
    ctx.bus.emit('title:start', e);
    // the area scene is W-20 / W-27's (main.js game mode); until it exists: the sandbox
    if (!ctx.registry?.scenes?.['barrow-downs']) menu.push(missingPage(slot, fresh));
    else if (!ctx.qa) {
      showLoading(CHAPTER_TEXT.switching(AREAS['barrow-downs'].hu), doc, 'barrow-downs');
      switchArea(url, { doc, areaId: 'barrow-downs' });
    }
  }
  function creditsPage() {
    return { id: 'title-credits', title: TITLE_TEXT.credits, info: () => TITLE_TEXT.credit, rows: () => [{ label: MENU_TEXT.back, ok: () => menu.pop() }] };
  }
  function missingPage(slot, fresh) {
    return {
      id: 'title-missing',
      title: TITLE_TEXT.newGame,
      info: () => [TITLE_TEXT.areaMissing],
      rows: () => [
        {
          label: TITLE_TEXT.sandbox,
          ok: () => {
            const q = `?sandbox=1&fire=2&enemy=barrowdead-shield&n=2${fresh ? '&newgame=1' : ''}${newDifficulty === 'story' ? '&diff=story' : ''}`;
            stats.starts.push({ slot, fresh, sandbox: true });
            if (!ctx.qa) location.href = location.pathname + q;
          },
        },
        { label: MENU_TEXT.back, ok: () => menu.pop() },
      ],
    };
  }

  function showMenu() {
    if (pressed) return;
    pressed = true;
    press.hidden = true;
    menu.open(mainPage());
    // W-37: `?chapter=<id>` (the debug start, the in-game chapter page's old-slice hand-off): the chapter at once
    const chId = ctx.params?.get?.('chapter');
    const ch = chId ? CHAPTER_BY_ID[chId] : null;
    if (ch?.legacy) menu.push(slotPage());
    else if (ch) startChapter(ch.id, { navigate: !ctx.qa });
  }
  const onAny = (e) => {
    if (pressed) return;
    if (e.type === 'keydown' && (e.repeat || /^F\d+$/.test(e.code))) return;
    showMenu();
  };
  doc.defaultView.addEventListener('keydown', onAny);
  doc.defaultView.addEventListener('pointerdown', onAny);
  const padPrev = new Map();
  if (ctx.params?.get?.('chapter')) showMenu(); // W-37: a chapter start skips "press any button"

  return {
    root,
    menu,
    stats,
    flow,
    showMenu,
    get pressed() {
      return pressed;
    },
    render() {
      if (!pressed) {
        // any pad button opens the menu. A pad seen for the first time with a button already down counts as a
        // press too (R2): a browser exposes a pad only after its first button press, and a slow first frame can miss
        // the release — the old `=== false` swallowed that first press (the user had to press twice). The menu
        // itself ignores whatever is held when it opens (screens.js poll: `fresh`).
        const list = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const pad of list) {
          if (!pad || !pad.connected) continue;
          const any = pad.buttons.some((b) => b && (b.pressed || b.value > 0.5));
          if (any && padPrev.get(pad.index) !== true) {
            menu.family = pad.id && /054c|dualsense|dualshock|playstation|wireless controller/i.test(pad.id) ? 'ps' : 'xbox';
            showMenu();
          }
          padPrev.set(pad.index, any);
        }
        return;
      }
      menu.poll();
    },
    dispose() {
      doc.defaultView.removeEventListener('keydown', onAny);
      doc.defaultView.removeEventListener('pointerdown', onAny);
      menu.dispose();
      root.remove();
    },
  };
}

export const SYSTEM = {
  id: 'ui/title',
  order: STEP_ORDER.world,
  modes: ['game'],
  create(ctx) {
    const ui = ctx.settings.define('ui', UI_DEFAULTS);
    setUiScale(document, ui.scale);
    // the game mode has no area yet: the title is the whole page (W-27 replaces this with the area start)
    if (ctx.registry?.scenes?.['barrow-downs'] && ctx.params?.has('slot')) return {};
    // W-40a: an area page (?area=shire): the area owns the page, no title
    const areaId = ctx.params?.get?.('area');
    if (areaId && ctx.registry?.scenes?.[areaId]) return {};
    const t = createTitle(ctx);
    ctx.title = t;
    return { render: () => t.render(), dispose: () => t.dispose() };
  },
};
