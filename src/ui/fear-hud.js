// W-25: the fear meter's chip in the HUD's status row (`#hud .status`, next to the W-22 cold / sleep meters of
// src/fx/status-hud.js, the same look): an engraved hooded-figure icon and a thin meter under it; full → „Rettegés”
// (the chip glows, the caption shows). Hidden while the meter is 0. The meter itself: src/actors/rider/fear.js.
// Follows the HUD's rules (TERV 7.2): DOM writes at most every 6th call and only on a visible change, a
// `transform: scaleX()` fill, a fixed-size `contain: strict` box.
//   attachFearHud(ctx, fear) → { el, update(), dispose(), shown, stats } or null (no document / no HUD yet: retried)

import { ICONS48 } from './icons.js';

/** The words (Hungarian UI; TERV 4.7 „Félelem”, the full state „rettegés”). */
export const FEAR_TEXT = Object.freeze({ fear: 'Félelem', dread: 'Rettegés' });

/** A hooded head with an empty face (W-21i: the icon set's `stFear` — the painted cell, the engraved SVG inside). */
const ICON = ICONS48.stFear;

const CSS = `
#hud .status .wmeter.fear .wbox { color: #b8a8d8; }
#hud .status .wmeter.fear i { background: linear-gradient(90deg, #4a3a66, #b8a0e8); }
#hud .status .wmeter.fear .void { fill: #020203; fill-opacity: 1; stroke: none; }
#hud .status .wmeter.fear.lock .wbox { box-shadow: 0 0 9px 2px rgba(150, 110, 220, .85); border-color: #d8c8ff; animation: fearPulse .6s ease-in-out infinite alternate; }
#hud .status .wmeter.fear.lock b { color: #e4dcff; }
@keyframes fearPulse { 0% { box-shadow: 0 0 3px 0 rgba(150, 110, 220, .6); } 100% { box-shadow: 0 0 11px 3px rgba(170, 120, 240, .95); } }
`;

export function attachFearHud(ctx, fear) {
  if (typeof document === 'undefined') return null;
  const doc = document;
  let el = null;
  let fill = null;
  let label = null;
  let n = 0;
  const shown = { v: -1, lock: null };
  const stats = { writes: 0, updates: 0, mounts: 0 };

  function mount() {
    const row = doc.querySelector('#hud .status');
    if (!row) return false;
    if (!doc.getElementById('fear-hud-css')) {
      const st = doc.createElement('style');
      st.id = 'fear-hud-css';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    // the box classes of the W-22 meters (their CSS comes with src/fx/status-hud.js; the same row)
    el = doc.createElement('div');
    el.className = 'wmeter fear';
    el.hidden = true;
    el.title = FEAR_TEXT.fear;
    el.innerHTML = `<span><i></i></span><div class="wbox">${ICON}</div><b>${FEAR_TEXT.fear}</b>`;
    row.appendChild(el);
    fill = el.querySelector('i');
    label = el.querySelector('b');
    stats.mounts++;
    return true;
  }

  const api = {
    get el() {
      return el;
    },
    shown,
    stats,
    update() {
      if (!el) {
        if (n++ % 30 !== 0 || !mount()) return;
      }
      if (n++ % 6 !== 0) return;
      const f = ctx.combat?.players?.[0];
      if (!f) return;
      stats.updates++;
      const v = Math.round(f.fear || 0);
      const lock = f.dread > 0 ? 'dread' : null;
      if (v === shown.v && lock === shown.lock) return;
      const vis = v > 0 || !!lock;
      if (el.hidden === vis) el.hidden = !vis;
      if (v !== shown.v) fill.style.transform = `scaleX(${(Math.min(100, v) / 100).toFixed(3)})`;
      if (lock !== shown.lock) {
        el.classList.toggle('lock', !!lock);
        label.textContent = lock ? FEAR_TEXT.dread : FEAR_TEXT.fear;
        el.title = label.textContent;
      }
      shown.v = v;
      shown.lock = lock;
      stats.writes++;
    },
    dispose() {
      el?.remove();
      el = null;
    },
  };
  void fear;
  ctx.fearHud = api;
  return api;
}
