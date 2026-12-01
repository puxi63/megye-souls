// W-34g (TERV-2b 3.1 / 3.2): the rest menu's "Képesség-szintek" page of a Shire save — the weapon arts raised I → II →
// III with tanulság (II 2, III 4 + the smith as master). Kept apart from rest-menu.js like the invocation page: the menu
// asks for the main row only; the rows carry the art's icon (`skillIcon`) and a description (`desc`).
//
//   artLevelRow({ prog, go, say }) → the main page's row (null for a non-Shire save)
//
// prog: state, save(), and optionally learnArt(key) (the prototype's / the game's adapter: it rebinds the hero's
// fighter.artLevels); without it the pure function runs here, prog.save() writes and prog.afterArts?.() rebinds.
import { ART_TEXT as T, SKILL_TEXT } from '../data/strings.hu.js';
import { ART_KEYS, artInfo, learnArt } from '../progression/arts.js';

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const nameOf = (key) => cap(SKILL_TEXT.names[key] || key);

export function artLevelRow({ prog, go, say }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !s().combat) return null;
  const doLearn = (key) => {
    const r = prog.learnArt ? prog.learnArt(key) : learnArt(s(), key);
    if (r.ok && !prog.learnArt) {
      prog.save?.();
      prog.afterArts?.();
    }
    return r;
  };
  const raised = () => ART_KEYS.filter((k) => artInfo(s(), k).level > 1).length;
  function page() {
    return {
      id: 'art-levels',
      title: T.title,
      info: () => [T.info(s().roguelite?.lore ?? 0)],
      rows: () => ART_KEYS.map((key) => {
        const i = artInfo(s(), key);
        const lv = T.levels[i.level];
        const value = i.reason === 'max' ? `${lv} · ${T.top}` : `${lv} ${T.raise(T.levels[i.next], i.cost)}`;
        const lines = T.steps[key] || [];
        return {
          label: `${nameOf(key)} (${T.weapon[key] || ''})`,
          value,
          skillIcon: key,
          disabled: !i.ok,
          hint: T.reasons[i.reason] || '',
          desc: `${T.stepNames[1]}: ${lines[0] || '—'} · ${T.stepNames[2]}: ${lines[1] || '—'}`,
          ok: () => {
            const r = doLearn(key);
            say(r.ok ? T.learnt(nameOf(key), T.levels[r.level]) : T.reasons[r.reason] || '');
          },
        };
      }),
    };
  }
  return { label: T.title, value: T.rowValue(raised(), ART_KEYS.length), ok: () => go(page()) };
}
