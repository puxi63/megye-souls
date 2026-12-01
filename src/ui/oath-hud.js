// W-58 (TERV-2b 1.8): the oath chip in the HUD's status row (`#hud .status`, beside the W-22 / W-25 status chips, the
// same 30 px engraved box): the rayed star brooch of the Wanderer's Journal and the active oaths' numbers under it
// ("1·2"); the full names in its title. Shown only while at least one oath stands (a Shire save). It also says why a
// dish was refused for an oath (E-1: the tarred torch head) on the HUD's notice line.
//
// Cost: no per-frame work at all — it re-reads the save only on the events that can change the oaths (sworn /
// abandoned in the journal, a faint, the rest menu opening / closing — a rest settles them —, a respawn, a travel)
// and writes the DOM only when the active list changed. src/ui/hud.js attaches it (a lazy import, like the map).
//
//   attachOathHud({ doc, bus, ctx, row, notice }) → { el, refresh(), dispose(), stats } or null (no status row)
import { OATHS } from '../data/oaths.js';
import { JOURNAL_TEXT as JT, OATH_TEXT as OT } from '../data/strings.hu.js';
import { badgeSvg } from './journal.js';

const CSS = `
#hud .status .wchip.oath { position: relative; width: 30px; height: 40px; contain: strict; }
#hud .status .wchip.oath[hidden] { display: none; }
#hud .status .wchip.oath .wbox { position: absolute; left: 0; top: 0; width: 30px; height: 30px; box-sizing: border-box; padding: 2px; border: 1px solid rgba(154, 132, 86, .55);
  background: radial-gradient(ellipse at 50% 40%, rgba(40, 38, 34, .85), rgba(8, 9, 12, .85)); }
#hud .status .wchip.oath .bd { width: 24px; height: 24px; display: block; }
#hud .status .wchip.oath .bd .ray { fill: #cfd6e2; } #hud .status .wchip.oath .bd .rim { fill: none; stroke: #f0d48a; stroke-width: 3; }
#hud .status .wchip.oath .bd .in { fill: #1d2a3a; } #hud .status .wchip.oath .bd .sg { fill: #e8eef8; }
#hud .status .wchip.oath u { position: absolute; left: -4px; right: -4px; top: 30px; height: 10px; text-align: center; text-decoration: none;
  font: 600 10px/10px var(--ui-serif, Georgia, serif); color: #f0d48a; text-shadow: 0 1px 2px #000; white-space: nowrap; }
`;

export function attachOathHud({ doc = document, bus, ctx, row, notice = null }) {
  if (!row || !bus) return null;
  if (!doc.getElementById('oath-hud-css')) {
    const st = doc.createElement('style');
    st.id = 'oath-hud-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const el = doc.createElement('div');
  el.className = 'wchip oath';
  el.hidden = true;
  el.innerHTML = `<div class="wbox">${badgeSvg('', true)}</div><u></u>`;
  row.appendChild(el);
  const label = el.querySelector('u');
  const stats = { refreshes: 0, writes: 0, notices: 0 };
  let shown = '';
  let tries = 0;

  function refresh() {
    stats.refreshes++;
    const s = ctx?.progression?.state;
    // (the HUD can come before the campaign's progression: a few retries, 0.5 s apart, until the save is there)
    if (!s && tries++ < 20) setTimeout(refresh, 500);
    const list = s && s.campaign === 'shire' && Array.isArray(s.roguelite?.oaths?.active) ? s.roguelite.oaths.active.filter((id) => OATHS[id]) : [];
    const key = list.join(',');
    if (key === shown) return;
    shown = key;
    stats.writes++;
    el.hidden = !list.length;
    label.textContent = list.map((id) => OATHS[id].code.slice(2)).join('·');
    el.title = list.length ? JT.hudTitle(list.map((id) => OT.names[id]).join(', ')) : '';
    el.setAttribute('aria-label', el.title);
  }
  const offs = [
    'progression:oath', 'progression:death', 'progression:respawn', 'progression:travel', 'restmenu:open', 'restmenu:close',
  ].map((ev) => bus.on(ev, refresh));
  offs.push(bus.on('combat:itemRefused', (e) => {
    if (e.reason !== 'oath' || (e.player ?? 0) !== 0) return;
    stats.notices++;
    notice?.(JT.refused.oath);
  }));
  refresh();
  const api = {
    el,
    stats,
    refresh,
    dispose() {
      for (const off of offs) off();
      el.remove();
    },
  };
  if (ctx) ctx.oathHud = api;
  return api;
}
