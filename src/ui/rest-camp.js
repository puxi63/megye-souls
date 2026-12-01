// W-34c (TERV-2b 1.5): the roguelite pages of the rest menu — Tábor (the global camp upgrades T-1…T-8, the
// perseverance switch, the currencies) and the lantern's own upgrades (L-1…L-4). Kept apart from rest-menu.js so the
// menu itself only gets one hook (W-34b changes its spell part meanwhile). A Barrow-downs save never shows them.
//
//   campRows({ prog, go, say, fire }) → the rows the main page adds (empty for a non-Shire save)
//
// prog (the progression API, or the prototype's adapter): state, save(), and optionally buyCamp(id, fire),
// buyLantern(fire, up), setPerseverance(on) — when missing, the pure functions run here and prog.save() writes.
import { CAMP, CAMP_IDS, HERB_IDS, LANTERN_UP_IDS, LANTERNS } from '../data/camp.js';
import { GATE_BY_ID } from '../data/gates.js';
import { ROGUELITE_TEXT as RT } from '../data/strings.hu.js';
import { buyCamp, buyLantern, campInfo, lanternHas, lanternInfo } from '../progression/camp.js';
import { dangerOf, nextGate, perseveranceOf } from '../progression/gates.js';
import { rl, wallet } from '../progression/roguelite.js';

const extraText = (e) => (e ? ` + ${e.n} ${RT.herbs[e.herb] || e.herb}` : '');

export function campRows({ prog, go, say, fire }) {
  const s = () => prog.state;
  if (s()?.campaign !== 'shire') return [];
  const lantern = LANTERNS[fire] || null;
  const doBuyCamp = (id) => (prog.buyCamp ? prog.buyCamp(id, fire) : (() => {
    const r = buyCamp(s(), id, fire);
    if (r.ok) prog.save?.();
    return r;
  })());
  const doBuyLantern = (up) => (prog.buyLantern ? prog.buyLantern(fire, up) : (() => {
    const r = buyLantern(s(), fire, up);
    if (r.ok) prog.save?.();
    return r;
  })());

  function campPage() {
    return {
      id: 'camp',
      title: RT.camp,
      info() {
        const st = s();
        const lines = [`${RT.campInfo} · Kincs ${st.treasure}`];
        const g = rl(st).gate;
        if (g && GATE_BY_ID[g]) {
          const p = Math.round(perseveranceOf(st, g) * 100);
          lines.push(`${RT.gateLine(GATE_BY_ID[g].code, GATE_BY_ID[g].target.join('–'), st.level)}${p ? ` · ${RT.perseverance(p)}` : ''}`);
        }
        return lines;
      },
      rows() {
        const st = s();
        const rows = CAMP_IDS.map((id) => {
          const i = campInfo(st, id, fire);
          const d = CAMP[id];
          const value = i.reason === 'max' ? `${i.now} (${RT.bought})` : `${i.now} → ${i.after} · ${i.price} kincs${extraText(i.extra)}`;
          return {
            label: `${d.code} ${d.hu}`,
            value,
            camp: id,
            disabled: !i.ok,
            hint: RT.reasons[i.reason] || '',
            ok: () => {
              const r = doBuyCamp(id);
              say(r.ok ? `${d.hu}: ${CAMP[id].show[r.level]}` : RT.reasons[r.reason] || '');
            },
          };
        });
        rows.push({
          label: RT.perseveranceRow,
          value: rl(st).perseverance ? RT.on : RT.off,
          ok: () => {
            const on = !rl(st).perseverance;
            if (prog.setPerseverance) prog.setPerseverance(on);
            else {
              rl(st).perseverance = on;
              prog.save?.();
            }
          },
          adjust: () => {
            rl(st).perseverance = !rl(st).perseverance;
            prog.setPerseverance ? prog.setPerseverance(rl(st).perseverance) : prog.save?.();
          },
        });
        rows.push({ label: RT.wallet, value: '', ok: () => go(walletPage()) });
        return rows;
      },
    };
  }

  function lanternPage() {
    return {
      id: 'lantern',
      title: `${RT.lantern}${lantern ? ` — ${lantern.hu}` : ''}`,
      info() {
        const st = s();
        const lines = [`${RT.lanternInfo} · Kincs ${st.treasure}`];
        // L-3 waymark: the next gate's target level
        if (lantern && lanternHas(st, fire, 'l3') && lantern.gate) {
          const g = GATE_BY_ID[lantern.gate] || nextGate(lantern.gate);
          if (g) lines.push(`${RT.gateLine(g.code, g.target.join('–'), st.level)} (${RT.danger[dangerOf(g.id, st.level).key]})`);
        }
        return lines;
      },
      rows: () => LANTERN_UP_IDS.map((up) => {
        const i = lanternInfo(s(), fire, up);
        return {
          label: `${i.code} ${i.hu}`,
          value: i.bought ? RT.bought : `${i.price} kincs`,
          disabled: !i.ok,
          hint: i.bought ? i.info : RT.reasons[i.reason] || '',
          ok: () => {
            const r = doBuyLantern(up);
            say(r.ok ? `${i.hu}: ${i.info}` : RT.reasons[r.reason] || '');
          },
        };
      }),
    };
  }

  function walletPage() {
    return {
      id: 'wallet',
      title: RT.wallet,
      info: () => [],
      rows() {
        const w = wallet(s());
        const C = RT.currencies;
        const rows = [
          { label: C.xp, value: String(w.xp), ok: () => {} },
          { label: C.treasure, value: String(w.treasure), ok: () => {} },
          { label: C.lore, value: String(w.lore), ok: () => {} },
        ];
        for (const [id, n] of Object.entries(w.materials)) rows.push({ label: RT.materials[id] || id, value: String(n), ok: () => {} });
        for (const id of HERB_IDS) rows.push({ label: RT.herbs[id] || id, value: String(w.herbs[id]), ok: () => {} });
        return rows;
      },
    };
  }

  const rows = [];
  if (lantern?.camp) rows.push({ label: RT.camp, value: `kincs ${s().treasure}`, ok: () => go(campPage()) });
  else rows.push({ label: RT.camp, value: '', ok: () => go(campPage()) });
  if (lantern) rows.push({ label: RT.lantern, value: '', ok: () => go(lanternPage()) });
  return rows;
}
