// W-21d (K-37): the rest menu's "Harci fogások" page of a Shire save — the art items: put one on a weapon (or back to
// the weapon's own art), and raise an item +0 → +3 at the fire. Kept apart from rest-menu.js like the smith and the
// art-level pages: every page is a plain row list, so the pad works as on every page (up / down, A / Y choose, B back
// — src/ui/rest-menu.js input).
//
//   artItemRows({ prog, go, say, fire }) → [the row] (empty for a non-Shire save)
//
// prog: state, save(), and optionally prog.artItems { attach(weaponId, itemId | null), upgrade(itemId, fire),
// held() → the held main weapon id } (the game's adapter: it re-binds the hero); without it the pure functions run
// here, prog.save() writes and prog.afterArts?.() re-binds.
import { ART_ITEMS, ART_RARITY_ORDER, artPlusFx } from '../data/art-items.js';
import { WEAPONS } from '../data/weapons.js';
import { ART_ITEM_TEXT as T, SKILL_TEXT, SMITH_TEXT } from '../data/strings.hu.js';
import { artFit } from '../data/skills/arts.js';
import { attachArtItem, attachedTo, artPlusIn, artUpgradeInfo, fitsWeapon, itemWeapon, ownedArtItems, upgradeArtItem } from '../progression/art-items.js';

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const artName = (art) => cap(SKILL_TEXT.names[art] || art);
const costText = (cost) => cost.map(([id, n]) => `${n} ${SMITH_TEXT.mats[id] || id}`).join(' + ');
const fxText = (rarity, plus) => {
  const f = artPlusFx(rarity, plus);
  return T.fx(Math.round((f.mul - 1) * 100), +(f.cd / 60).toFixed(2));
};
/** The classes any item can go on (the weapons the page lists). */
const ITEM_CLASSES = new Set(['sword', 'dagger', 'greatsword', 'staff'].filter((c) => Object.values(ART_ITEMS).some((it) => artFit(it.art, c))));

/** The owned items in a stable order (by art, then rarity). */
function sorted(s) {
  return ownedArtItems(s).sort((a, b) => {
    const A = ART_ITEMS[a];
    const B = ART_ITEMS[b];
    return A.art === B.art ? ART_RARITY_ORDER.indexOf(A.rarity) - ART_RARITY_ORDER.indexOf(B.rarity) : A.art < B.art ? -1 : 1;
  });
}
export const itemLabel = (s, id) => T.name(artName(ART_ITEMS[id].art), ART_ITEMS[id].rarity, artPlusIn(s, id));

export function artItemRows({ prog, go, say, fire }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !s().combat) return [];
  const P = prog.artItems || null;
  const held = () => (P?.held ? P.held() : null);
  const after = (r) => {
    if (r.ok && !P) {
      prog.save?.();
      prog.afterArts?.();
    }
    return r;
  };
  const doAttach = (wid, id) => after(P ? P.attach(wid, id) : attachArtItem(s(), wid, id));
  const doUpgrade = (id) => after(P ? P.upgrade(id, fire) : upgradeArtItem(s(), id, { fire }));

  /** The weapons an item may go on: the held one first, then the owned ones (each once). */
  function weapons() {
    const out = [];
    const h = held();
    for (const id of [h, ...(s().owned || [])]) {
      if (!id || out.includes(id) || !WEAPONS[id] || !ITEM_CLASSES.has(WEAPONS[id].class)) continue;
      out.push(id);
    }
    return out;
  }
  function weaponPage(wid) {
    const W = WEAPONS[wid];
    return {
      id: `art-items-w-${wid}`,
      title: T.weaponTitle(W.hu),
      info: () => [T.own(T.base[W.class] || '—')],
      rows: () => {
        const cur = attachedTo(s(), wid);
        const rows = [{
          label: T.ownRow,
          value: cur ? '' : T.on,
          desc: T.base[W.class] || '',
          ok: () => {
            const r = doAttach(wid, null);
            say(r.ok ? T.detached(W.hu) : T.reasons[r.reason] || '');
          },
        }];
        for (const id of sorted(s())) {
          const fit = fitsWeapon(id, wid);
          if (!fit) continue;
          const it = ART_ITEMS[id];
          const other = itemWeapon(s(), id);
          rows.push({
            label: itemLabel(s(), id),
            value: cur === id ? `${T.on} · ${T.grip[fit.grip]}` : other && other !== wid && WEAPONS[other] ? T.onOther(WEAPONS[other].hu) : T.grip[fit.grip],
            skillIcon: it.art,
            desc: `${fxText(it.rarity, artPlusIn(s(), id))} · ${T.from[id] || ''}`,
            ok: () => {
              const r = doAttach(wid, id);
              say(r.ok ? T.attached(itemLabel(s(), id), W.hu) : T.reasons[r.reason] || '');
            },
          });
        }
        return rows;
      },
    };
  }
  function upgradePage() {
    return {
      id: 'art-items-up',
      title: T.upgradeTitle,
      info: () => [T.info],
      rows: () => sorted(s()).map((id) => {
        const it = ART_ITEMS[id];
        const u = artUpgradeInfo(s(), id, { fire });
        return {
          label: itemLabel(s(), id),
          value: u.next ? `+${u.plus} → +${u.next} · ${costText(u.cost)}` : T.top,
          skillIcon: it.art,
          desc: u.next ? T.next(fxText(it.rarity, u.plus), fxText(it.rarity, u.next)) : fxText(it.rarity, u.plus),
          disabled: !u.ok,
          hint: T.reasons[u.reason] || '',
          ok: () => {
            const r = doUpgrade(id);
            say(r.ok ? T.upgraded(artName(it.art), r.level) : T.reasons[r.reason] || '');
          },
        };
      }),
    };
  }
  function mainPage() {
    return {
      id: 'art-items',
      title: T.title,
      info: () => [ownedArtItems(s()).length ? T.info : T.none],
      rows: () => {
        const h = held();
        const rows = weapons().map((wid) => {
          const cur = attachedTo(s(), wid);
          const W = WEAPONS[wid];
          return {
            label: wid === h ? `${W.hu} (${T.held})` : W.hu,
            value: cur ? itemLabel(s(), cur) : T.own(T.base[W.class] || '—'),
            ...(cur ? { skillIcon: ART_ITEMS[cur].art } : {}),
            ok: () => go(weaponPage(wid)),
          };
        });
        rows.push({ label: T.upgradeRow, value: '', disabled: ownedArtItems(s()).length === 0, hint: T.none, ok: () => go(upgradePage()) });
        return rows;
      },
    };
  }
  return [{ label: T.row, value: T.rowValue(ownedArtItems(s()).length), ok: () => go(mainPage()) }];
}
