// W-59 (TERV-2b 5.1 / 5.2): the smith's rest-menu pages of a Shire save — "Kovács": the weapon infusions (from +3,
// one per weapon), the armour upgrade +0 → +3 (bőr és ín) and the leather sleeves. Kept apart from rest-menu.js like
// the cooking and the camp pages: the menu asks for the row only; every page is a plain row list, so the pad works as
// on every page (up / down, A / Y choose, B back — src/ui/rest-menu.js input).
//
//   smithRows({ prog, go, say, fire }) → [the smith row] (empty for a non-Shire save or an adapter without prog.smith)
import { ARMOUR } from '../data/armour.js';
import { CRAFTS, INFUSION_IDS, INFUSIONS } from '../data/infusions.js';
import { WEAPONS } from '../data/weapons.js';
import { SMITH_TEXT as T } from '../data/strings.hu.js';
import { armourLevel } from '../progression/armour-upgrade.js';
import { infusionOf, matHave } from '../progression/smith.js';

const costText = (cost) => cost.map(([id, n]) => `${n} ${T.mats[id] || id}`).join(' + ');
const MATS = ['smithIron', 'orcIron', 'leather', 'ancientWork', 'westernShard', 'tow', 'lampOil'];

export function smithRows({ prog, go, say, fire }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire' || !prog.smith) return [];
  const P = prog.smith;
  const matsLine = () => T.matsLine(MATS.map((id) => `${T.mats[id]} ${matHave(s(), id)}`).join(' · '));

  function weaponsPage() {
    return {
      id: 'smith-infuse',
      title: T.infuseRow,
      info: () => [T.info, matsLine()],
      rows: () => s().owned.filter((id) => WEAPONS[id] && !['torch', 'shield', 'staff'].includes(WEAPONS[id].class)).map((id) => {
        const b = infusionOf(s(), id);
        return { label: WEAPONS[id].hu, value: `+${s().upgrades?.[id] ?? 0} · ${b ? INFUSIONS[b].hu : T.none}`, ok: () => go(branchPage(id)) };
      }),
    };
  }
  function branchPage(id) {
    return {
      id: `smith-infuse-${id}`,
      title: T.infuseTitle(WEAPONS[id].hu),
      info: () => {
        const b = infusionOf(s(), id);
        return [b ? T.current(INFUSIONS[b].hu) : T.current(T.none), matsLine()];
      },
      rows: () => INFUSION_IDS.map((b) => {
        const I = INFUSIONS[b];
        const u = P.infuseInfo(id, b, fire);
        return {
          label: I.hu,
          value: `${costText(I.cost)} · ${T.places[I.where]}`,
          desc: T.fx[b],
          disabled: !u.ok,
          hint: T.reasons[u.reason] || '',
          ok: () => {
            const r = P.infuse(id, b, fire);
            say(r.ok ? T.done(WEAPONS[id].hu, I.hu) : T.reasons[r.reason] || '');
          },
        };
      }),
    };
  }
  function armourPage() {
    return {
      id: 'smith-armour',
      title: T.armourRow,
      info: () => [matsLine()],
      rows: () => s().owned.filter((id) => ARMOUR[id]).map((id) => {
        const u = P.armourInfo(id, fire);
        const lv = armourLevel(s(), id);
        return {
          label: ARMOUR[id].hu,
          value: u.next ? `+${lv} → +${u.next} · ${costText(u.cost)}` : `+${lv}`,
          disabled: !u.ok,
          hint: T.reasons[u.reason] || '',
          ok: () => {
            const r = P.upgradeArmour(id, fire);
            say(r.ok ? T.armourDone(ARMOUR[id].hu, r.level) : T.reasons[r.reason] || '');
          },
        };
      }),
    };
  }
  function smithPage() {
    return {
      id: 'smith',
      title: T.title,
      info: () => [T.info, matsLine()],
      rows() {
        const rows = [
          { label: T.infuseRow, value: '', ok: () => go(weaponsPage()) },
          { label: T.armourRow, value: '', ok: () => go(armourPage()) },
        ];
        for (const id of Object.keys(CRAFTS)) {
          if (s().owned.includes(id)) continue;
          const C = CRAFTS[id];
          const u = P.craftInfo(id, fire);
          rows.push({
            label: T.craftRow(ARMOUR[id]?.hu || id),
            value: `${costText(C.cost)} · ${T.places[C.where]}`,
            disabled: !u.ok,
            hint: T.reasons[u.reason] || '',
            ok: () => {
              const r = P.craft(id, fire);
              say(r.ok ? T.crafted(ARMOUR[id]?.hu || id) : T.reasons[r.reason] || '');
            },
          });
        }
        return rows;
      },
    };
  }
  return [{ label: T.row, value: T.rowValue, ok: () => go(smithPage()) }];
}
