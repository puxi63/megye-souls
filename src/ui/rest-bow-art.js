// W-74: the rest menu's "Íj-képesség" row of a Shire save — the bow art RT starts while aiming: the pin shot (W-17e)
// or the double shot (the elf master's lesson, src/progression/bow-arts.js), for either bow. Shown only once the
// double shot is learnt (before that there is nothing to choose). A plain row list: the pad works as on every page
// (up / down, A / Y choose, B back — src/ui/rest-menu.js input).
//
//   bowArtRows({ prog, go, say, ctx }) → [the row] (empty for a non-Shire save or an unlearnt double shot)
//
// prog: state, save(), afterArts?() (an adapter that re-binds the hero); without it the players' fighters of the
// combat world (ctx.combat.players) get bindBowArts here — the choice works at once, not only after the next rest.
import { BOW_ARTS } from '../data/skills/bow.js';
import { DOUBLE_SHOT_TEXT as T, SKILL_TEXT } from '../data/strings.hu.js';
import { bindBowArts, bowArtIn, doubleShotLevel, setBowArt } from '../progression/bow-arts.js';

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const nameOf = (key) => cap(SKILL_TEXT.names[key] || key);

export function bowArtRows({ prog, go, say, ctx = null }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !s().combat || doubleShotLevel(s()) === 0) return [];
  function page() {
    return {
      id: 'bow-art',
      title: T.artTitle,
      info: () => [T.artSub, T.artInfo],
      rows: () => BOW_ARTS.map((key) => ({
        label: nameOf(key) + (key === 'artDoubleShot' ? ` ${T.levels[doubleShotLevel(s())]}` : ''),
        value: bowArtIn(s()) === key ? T.on : '',
        skillIcon: key,
        desc: T.desc[key],
        ok: () => {
          const r = setBowArt(s(), key);
          if (r.ok) {
            prog.save?.();
            if (prog.afterArts) prog.afterArts();
            else for (const f of ctx?.combat?.players || []) bindBowArts(f, s());
          }
          say(r.ok ? T.chosen(nameOf(key)) : T.reasons[r.reason] || '');
        },
      })),
    };
  }
  return [{ label: T.artRow, value: nameOf(bowArtIn(s())), ok: () => go(page()) }];
}
