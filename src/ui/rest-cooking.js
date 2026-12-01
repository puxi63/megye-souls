// W-34h (TERV-2b 3.6, 3.7, 5.4): two rest-menu pages of a Shire save, kept apart from rest-menu.js like the camp and
// the arts — "Tűz-főzés" (the campfire cooking: the known recipes with their ingredients, the cooks left at this rest,
// the herb recipes' levels I–III with tanulság) and "Lopakodás" (the stealth slot: which art sits in it, the arts'
// levels I–III). The menu asks for the rows only.
//
//   cookingRows({ prog, go, say }) → [the cooking row, the stealth row] (empty for a non-Shire save)
//
// prog: state, save(), and optionally cook(id), raiseRecipe(id), slotStealth(id), learnStealth(id), mods() (the
// prototype's / the game's adapter: it rebinds the hero); without them the pure functions run here and prog.save()
// writes, prog.afterCooking?.() rebinds.
import { RECIPE_IDS, RECIPES } from '../data/recipes.js';
import { STEALTH_ART_IDS } from '../data/skills/stealth.js';
import { COOKING_TEXT as C, STEALTH_TEXT as T } from '../data/strings.hu.js';
import { cook, cookInfo, cookingOf, cookLeft, cookSlots, raiseRecipe, recipeInfo, stockOf } from '../progression/cooking.js';
import { learnStealth, slotStealth, stealthInfo } from '../progression/stealth.js';

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const needsText = (r) => Object.entries(r.needs).map(([k, n]) => `${n} ${C.herbs[k] || k}`).join(' + ');

export function cookingRows({ prog, go, say }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !s().roguelite) return [];
  const Mo = () => (prog.mods ? prog.mods() : null);
  const after = (r) => {
    if (r.ok) {
      prog.save?.();
      prog.afterCooking?.();
    }
    return r;
  };
  const doCook = (id) => (prog.cook ? prog.cook(id) : after(cook(s(), id, Mo())));
  const doRaise = (id) => (prog.raiseRecipe ? prog.raiseRecipe(id) : after(raiseRecipe(s(), id)));
  const doSlot = (id) => (prog.slotStealth ? prog.slotStealth(id) : after(slotStealth(s(), id)));
  const doLearn = (id) => (prog.learnStealth ? prog.learnStealth(id) : after(learnStealth(s(), id)));

  function herbsLine() {
    const keys = ['athelas', 'thyme', 'bitterHerb', 'mushroom', 'tow', 'pipeWeed'];
    return C.herbsLine(keys.map((k) => `${C.herbs[k]} ${stockOf(s(), k)}`).join(' · '));
  }

  function cookPage() {
    return {
      id: 'cooking',
      title: C.title,
      info: () => [C.info(cookLeft(s(), Mo()), cookSlots(s(), Mo())), herbsLine()],
      rows() {
        const known = cookingOf(s()).known;
        const rows = RECIPE_IDS.filter((id) => known.includes(id)).map((id) => {
          const r = RECIPES[id];
          const i = cookInfo(s(), id, Mo());
          const have = r.makes.item === 'flaskBonus' ? '' : ` (${s().items?.[r.makes.item] ?? 0})`;
          return {
            label: `${r.hu}${have}`,
            value: `${needsText(r)} ${C.makes(r.makes.n, C.items[r.makes.item] || r.makes.item)}`,
            recipe: id,
            disabled: !i.ok,
            hint: C.reasons[i.reason] || '',
            desc: C.kinds[r.kind],
            ok: () => {
              const res = doCook(id);
              say(res.ok ? C.cooked(r.hu, res.n) : C.reasons[res.reason] || '');
            },
          };
        });
        rows.push({ label: C.levelPage, value: '', ok: () => go(levelPage()) });
        return rows;
      },
    };
  }

  function levelPage() {
    return {
      id: 'recipe-levels',
      title: C.levelPage,
      info: () => [`Tanulság: ${s().roguelite?.lore ?? 0}`],
      rows: () => RECIPE_IDS.filter((id) => RECIPES[id].kind === 'herb').map((id) => {
        const i = recipeInfo(s(), id);
        const lv = C.levels[i.level];
        const steps = C.steps[id] || [];
        return {
          label: RECIPES[id].hu,
          value: i.reason === 'max' ? `${lv}` : i.next ? `${lv} ${C.learn(C.levels[i.next], i.cost)}` : lv,
          recipe: id,
          disabled: !i.ok,
          hint: i.reason === 'master' ? C.master : i.reason === 'unknown' ? C.reasons.unknown : i.reason === 'lore' ? 'Nincs elég tanulság.' : '',
          desc: `II: ${steps[0] || '—'} · III: ${steps[1] || '—'}`,
          ok: () => {
            const res = doRaise(id);
            say(res.ok ? `${RECIPES[id].hu}: ${C.levels[res.level]}. szint.` : '');
          },
        };
      }),
    };
  }

  function stealthPage() {
    return {
      id: 'stealth',
      title: T.page,
      info: () => [T.pageInfo(s().roguelite?.lore ?? 0)],
      rows: () => {
        const c = s().combat;
        const rows = [];
        for (const id of STEALTH_ART_IDS) {
          const i = stealthInfo(s(), id);
          const name = cap(T.names[id]);
          const inSlot = c?.stealthSlot === id;
          rows.push({
            label: `${name}${inSlot ? ` · ${T.inSlot}` : ''}`,
            value: i.known ? (inSlot ? '●' : T.toSlot) : T.unknown,
            skillIcon: id,
            disabled: !i.known || inSlot,
            desc: T.desc[id],
            ok: () => {
              const r = doSlot(id);
              if (r.ok) say(`${name} ${T.inSlot}`);
            },
          });
        }
        for (const id of STEALTH_ART_IDS) {
          const i = stealthInfo(s(), id);
          if (!i.known) continue;
          const name = cap(T.names[id]);
          const steps = T.steps[id] || [];
          rows.push({
            label: `${name} — szint`,
            value: i.reason === 'max' ? C.levels[i.level] : `${C.levels[i.level]} ${C.learn(C.levels[i.next], i.cost)}`,
            skillIcon: id,
            disabled: !i.ok,
            hint: i.reason === 'master' ? T.master : i.reason === 'lore' ? 'Nincs elég tanulság.' : '',
            desc: `II: ${steps[0] || '—'} · III: ${steps[1] || '—'}`,
            ok: () => {
              const r = doLearn(id);
              say(r.ok ? T.learnt(name, C.levels[r.level]) : '');
            },
          });
        }
        return rows;
      },
    };
  }

  return [
    { label: C.title, value: C.rowValue(cookLeft(s(), Mo()), cookSlots(s(), Mo())), ok: () => go(cookPage()) },
    { label: T.page, value: cap(T.names[s().combat?.stealthSlot] || '—'), ok: () => go(stealthPage()) },
  ];
}
