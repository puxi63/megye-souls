// W-34b (TERV-2 1.5, TERV-2b 3.1 / 3.5): the rest menu's "Fohászok" page of a Shire save — replaces the staff spells'
// "Varázslatok" page there (a Barrow-downs save keeps its spell page unchanged). Kept apart from rest-menu.js like the
// camp pages (src/ui/rest-camp.js): the menu only asks for the main row and draws the rows' icons / the detail.
//
//   invocationRow({ prog, go, say }) → the main page's row (null for a non-Shire save)
//   invDetailHtml(id, state, esc)    → the detail panel's inner HTML of an invocation (icon, name, level, numbers, text)
//   invIconHtml(id)                  → the small icon of a list row / a grid tile
//
// Pages: Fohászok — the four slots (name, level, charges) + "Tanulás és fejlesztés"; a slot → the pick grid of the
// opened invocations; the learning page — every invocation with its level and the price of the next step (1 / 2 / 4
// tanulság; III needs the master) or why it cannot be bought.
//
// prog (the progression API, or the prototype's adapter): state, save(), and optionally equipInvocation(i, id),
// learnInvocation(id) — when missing, the pure functions run here, prog.save() writes and prog.afterInvocations?.()
// lets the owner rebind the hero's fighter.
import { INV_ALL, INV_ICON, INV_SLOTS, INV_SOURCES, INVOCATIONS, invRow, wisScale } from '../data/invocations.js';
import { INV_TEXT as T } from '../data/strings.hu.js';
import { equipInvocation, invInfo, invOf, learnInvocation } from '../progression/invocations.js';
import { iconHtml, invIconKey } from './icons.js';

const nameOf = (id) => (id ? T.names[id] || id : '—');

/** The small icon of an invocation in its colour. */
export function invIconHtml(id) {
  const c = INVOCATIONS[id]?.color || '#dccca0';
  return `<span class="ui-ico sp" style="--spc:${c}">${iconHtml(invIconKey(id, INV_ICON))}</span>`; // (W-34e: its own icon)
}

/** The detail panel of an invocation (its level now, or level I when not opened). */
export function invDetailHtml(id, state, esc) {
  const b = invOf(state);
  const lv = Math.max(1, b?.known?.[id] | 0);
  const opened = (b?.known?.[id] | 0) >= 1;
  const r = invRow(id, lv);
  const rows = [
    [T.level, opened ? T.levels[lv] : T.levels[0]],
    [T.chargesLabel, opened ? `${b.charges[id] ?? r.charges} / ${r.charges}` : String(r.charges)],
    [T.stamina, String(r.stam)],
    [T.wis, `×${String(Math.round(wisScale(state?.attrs?.wis) * 100) / 100).replace('.', ',')}`],
  ];
  const eff = T.effects[id] ? T.effects[id](r) : '';
  return `<div class="art" style="color:${r.color}">${iconHtml(invIconKey(id, INV_ICON))}</div><div class="nm">${esc(nameOf(id))}</div><div class="kd">${esc(T.kind)}</div>`
    + `<div class="st">${rows.map(([l, v]) => `<span>${esc(l)}</span><b>${esc(v)}</b>`).join('')}</div><div class="ef">${esc(eff)}</div><div class="ds">${esc(T.descriptions[id] || '')}</div>`;
}

export function invocationRow({ prog, go, say }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !invOf(s())) return null;
  const b = () => invOf(s());
  const after = () => {
    prog.save?.();
    prog.afterInvocations?.();
  };
  const doEquip = (i, id) => {
    const r = prog.equipInvocation ? prog.equipInvocation(i, id) : equipInvocation(s(), i, id);
    if (r.ok && !prog.equipInvocation) after();
    return r;
  };
  const doLearn = (id) => {
    const r = prog.learnInvocation ? prog.learnInvocation(id) : learnInvocation(s(), id);
    if (r.ok && !prog.learnInvocation) after();
    return r;
  };
  const levelText = (id) => T.levels[b().known[id] | 0] || '';
  const chargeText = (id) => {
    const lv = b().known[id] | 0;
    return lv >= 1 ? T.charges(b().charges[id] ?? 0, invRow(id, lv).charges) : '';
  };

  function slotsPage() {
    return {
      id: 'invocations',
      title: T.title,
      info: () => [T.slotsInfo],
      rows() {
        const rows = [];
        for (let i = 0; i < INV_SLOTS; i++) {
          const id = b().slots[i] || null;
          rows.push({
            label: T.slot(i),
            value: id ? `${nameOf(id)} ${levelText(id)} · ${chargeText(id)}` : '—',
            inv: id,
            invIn: 'value',
            ok: () => go(pickPage(i)),
          });
        }
        rows.push({ label: T.learnRow, value: `${s().roguelite?.lore ?? 0} tanulság`, ok: () => go(learnPage()) });
        return rows;
      },
    };
  }
  function pickPage(i) {
    return {
      id: `inv-${i}`,
      title: T.slot(i),
      info: () => [T.pickInfo],
      grid: true,
      rows: () => [
        { label: '(üres)', value: '', ok: () => (doEquip(i, null), go(null)) },
        ...INV_ALL.filter((id) => (b().known[id] | 0) >= 1).map((id) => ({ label: `${nameOf(id)} ${levelText(id)}`, value: chargeText(id), inv: id, ok: () => (doEquip(i, id), go(null)) })),
      ],
    };
  }
  function learnPage() {
    return {
      id: 'inv-learn',
      title: T.learnRow,
      info: () => [T.learnInfo(s().roguelite?.lore ?? 0)],
      rows: () => INV_ALL.map((id) => {
        const i = invInfo(s(), id);
        let value;
        if (!i.known) value = T.sources[INV_SOURCES[id]?.npc] || T.reasons.unknown;
        else if (i.reason === 'max') value = `${T.levels[i.level]} · ${T.bought}`;
        else if (i.level === 0) value = T.open(i.cost);
        else value = `${T.levels[i.level]} ${T.raise(T.levels[i.next], i.cost)}`;
        return {
          label: nameOf(id),
          value,
          inv: id,
          invIn: 'label',
          disabled: !i.ok,
          hint: T.reasons[i.reason] || '',
          ok: () => {
            const r = doLearn(id);
            say(r.ok ? T.learnt(nameOf(id), T.levels[r.level]) : T.reasons[r.reason] || '');
          },
        };
      }),
    };
  }
  return { label: T.title, value: `${b().slots.filter(Boolean).length}/${INV_SLOTS} hely`, ok: () => go(slotsPage()) };
}
