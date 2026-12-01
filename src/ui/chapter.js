// W-37: the chapter select (TERV-2 14.1: „Megye”, „Sírbuckák-szelet”, „Völgyzugoly felé”) — one page of the shared
// menu (screens.js createMenu: pad D-pad / stick + A / B, keyboard, mouse), used by the title („Fejezetek”) and by the
// pause menu (debug key F7 on a debug page). A chapter is an area + an optional preset (src/areas/registry.js); the
// start is an area switch: the loading screen at once, then the area's page.
//
//   menu.push(chapterPage(ctx, menu, { onLegacy }))    onLegacy(): the title's own slot flow for the old slice
import { AREAS, CHAPTERS, CHAPTER_SAVENS, chapterUrl, switchArea } from '../areas/registry.js';
import { createSaveStore, SAVE_NS } from '../core/save.js';
import { CHAPTER_TEXT as T, MENU_TEXT } from '../data/strings.hu.js';
import { showLoading } from './loading.js';

/** True when the chapter's save slot on the Shire page holds a record (a start overwrites it). */
export function chapterHasSave(chapterId, storage = globalThis.localStorage) {
  const ns = CHAPTER_SAVENS[chapterId];
  if (!ns || !storage) return false;
  try {
    const store = createSaveStore({ ns: SAVE_NS.qa(ns), storage, persist: false, qa: true });
    return storage.getItem(store.key(1)) !== null;
  } catch {
    return false;
  }
}

/** Starts a chapter (an area switch). o: { doc, navigate (QA: false), slot, fresh, kit, difficulty, extra }. */
export function startChapter(chapterId, o = {}) {
  const ch = CHAPTERS.find((c) => c.id === chapterId);
  const area = AREAS[ch.area];
  const url = chapterUrl(chapterId, o);
  showLoading(T.switching(area.hu), o.doc, ch.area);
  return switchArea(url, { doc: o.doc, areaId: ch.area, navigate: o.navigate });
}

/**
 * The chapter page. o.onLegacy(): the old slice's start (the title pushes its slot page); without it the title page
 * opens with its slot page (`index.html?chapter=sirbuckak`). o.navigate false: QA (no page change).
 */
export function chapterPage(ctx, menu, o = {}) {
  const stats = (ctx.chapterStats = ctx.chapterStats || { starts: [] });
  const go = (id) => {
    stats.starts.push(id);
    const rec = startChapter(id, { doc: globalThis.document, navigate: o.navigate ?? !ctx.qa });
    stats.last = rec;
  };
  function confirmPage(id) {
    return {
      id: 'chapter-confirm',
      title: MENU_TEXT.confirm,
      info: () => [T.restart],
      rows: () => [{ label: MENU_TEXT.no, ok: () => menu.pop() }, { label: MENU_TEXT.yes, ok: () => go(id) }],
    };
  }
  return {
    id: 'chapters',
    title: T.title,
    sub: T.sub,
    info: () => [],
    rows: () => CHAPTERS.map((ch) => {
      const area = AREAS[ch.area];
      const tag = ch.preset ? T.preset : area.stub ? T.stub : area.sub;
      return {
        chapter: ch.id,
        label: ch.hu,
        value: tag,
        desc: ch.legacy ? `${ch.desc} ${T.legacyHint}` : ch.desc,
        ok: () => {
          if (ch.legacy) {
            stats.starts.push(ch.id);
            if (o.onLegacy) o.onLegacy();
            else {
              const url = 'index.html?chapter=sirbuckak';
              showLoading(T.switching(area.hu), globalThis.document, ch.area);
              stats.last = switchArea(url, { areaId: null, navigate: o.navigate ?? !ctx.qa });
            }
            return;
          }
          if (chapterHasSave(ch.id)) menu.push(confirmPage(ch.id));
          else go(ch.id);
        },
      };
    }),
  };
}
