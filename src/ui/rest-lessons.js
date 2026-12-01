// W-62 ("Beépített tanítás"): the rest menu's "Tanulságok" page of a Shire save — every hint that has come up (the
// save's `tutorial.seen`, in the catalogue's order: src/areas/shire/tutorial.js) can be read again; the chosen row's
// line is drawn under the list with the glyphs of the device in use (src/ui/rest-menu.js `descHtml`). The first row
// is the hints' switch (the same `ui.tutorial` as the settings' Játék tab): A / E / ← → toggles it.
//
//   lessonsRow({ prog, go, ctx }) → the main page's row (null: not a Shire save)
//
// A plain list page of the rest menu (its d-pad / stick / keys / mouse rules): no view, no DOM of its own, no shader.
import { MENU_TEXT, TEACH_TEXT as TT } from '../data/strings.hu.js';
import { HINT_IDS, hintHtml, hintsEnabled } from '../areas/shire/tutorial.js';

/** The seen hint ids of a record, in the catalogue's order (never writes the record). */
export const seenHints = (state) => {
  const seen = Array.isArray(state?.tutorial?.seen) ? state.tutorial.seen : [];
  return HINT_IDS.filter((id) => seen.includes(id));
};

export function lessonsRow({ prog, go, ctx = {} }) {
  const st = prog.state;
  if (st?.campaign !== 'shire') return null;
  const toggle = () => {
    if (!ctx.settings?.set) return;
    const on = hintsEnabled(ctx);
    ctx.settings.set('ui', 'tutorial', !on);
  };
  const page = () => ({
    id: 'lessons',
    title: TT.title,
    info: () => [TT.info(seenHints(prog.state).length, HINT_IDS.length)],
    rows: () => {
      const rows = [{ label: TT.toggle, value: hintsEnabled(ctx) ? MENU_TEXT.on : MENU_TEXT.off, desc: TT.toggleHint, adjust: toggle, ok: toggle }];
      const ids = seenHints(prog.state);
      if (!ids.length) rows.push({ label: TT.empty, value: '', disabled: true });
      for (const id of ids) rows.push({ label: TT.titles[id] || id, value: '', hintId: id, descHtml: hintHtml(ctx, id), ok: () => {} });
      return rows;
    },
  });
  return { label: TT.row, value: TT.rowValue(seenHints(st).length), ok: () => go(page()) };
}
