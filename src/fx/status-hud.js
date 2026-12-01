// The hero's status row under the bars (W-22 cold / sleep meters; W-21c / K-39: the whole row) in the HUD's
// `#hud .status` (W-21's row, next to the „Mesélő” icon). Small framed chips, each an engraved icon (src/ui/icons.js)
// and either a thin meter (cold, sleep — the W-22 meters, their old class names kept) or a seconds timer:
//   cold      the cold meter (TERV 4.7); full → „Dermedt” (the chip glows, the caption shows)
//   sleep     the sleep meter; full → „Alszik”
//   grabbed   held by the barrow-wight / a barrow-dead's grasp (the hero 'critted'): a pulsing red chip
//   ward      the light shield (Elbereth-hívás, K-33) with its seconds left
//   light     the blinding staff light (bot-fény's 10 s) with its seconds left [értelmezés: the "vakulás" of K-39]
//   torch     the torch raised (W-17c)
// Not a part of src/ui/hud.js: this module adds its chips from outside, once the HUD exists, and follows the HUD's rules
// (TERV 7.2): writes at most every 6th animation frame, only on a visible change, `transform: scaleX()` meters and
// fixed-size `contain: strict` chips (a changed number lays out its own box only). The words: strings.hu.js STATUS_TEXT.
//
//   attachStatusHud(ctx)   (src/combat/combat.js calls it in the browser) → { el, update(), dispose(), shown } or null
import { torchRaised } from '../combat/weapons.js';
import { STATUS_TEXT } from '../data/strings.hu.js';
import { ICONS48 } from '../ui/icons.js';

const CSS = `
#hud .status { height: 40px; gap: 6px; align-items: flex-start; }
#hud .status .story { width: 30px; height: 30px; box-sizing: border-box; padding: 3px; border: 1px solid rgba(154, 132, 86, .55); background: rgba(8, 9, 12, .6); }
#hud .status .story .ic48 { width: 22px; height: 22px; }
#hud .status .wmeter, #hud .status .wchip { position: relative; width: 30px; height: 40px; contain: strict; color: #d8dde2; }
#hud .status .wmeter[hidden], #hud .status .wchip[hidden] { display: none; }
#hud .status .wbox { position: absolute; left: 0; top: 0; width: 30px; height: 30px; box-sizing: border-box; padding: 3px; border: 1px solid rgba(154, 132, 86, .55);
  background: radial-gradient(ellipse at 50% 40%, rgba(40, 38, 34, .85), rgba(8, 9, 12, .85)); }
#hud .status .wbox .ic48 { width: 22px; height: 22px; }
#hud .status .wmeter span { position: absolute; left: 1px; right: 1px; top: 33px; height: 4px; border: 1px solid rgba(214, 196, 150, .45); background: rgba(8, 10, 12, .7); }
#hud .status .wmeter i { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); transition: transform .15s linear; }
#hud .status .wmeter.cold i { background: linear-gradient(90deg, #7fa9c9, #d4ecff); }
#hud .status .wmeter.sleep i { background: linear-gradient(90deg, #6d6a8f, #c7c0ea); }
#hud .status .wmeter.cold .wbox { color: #bfe0ff; }
#hud .status .wmeter.sleep .wbox { color: #c7c0ea; }
#hud .status .wmeter.lock .wbox { box-shadow: 0 0 8px 2px rgba(207, 232, 255, .85); border-color: #eaf6ff; }
#hud .status .wmeter b { position: absolute; left: 34px; top: 7px; width: 70px; height: 16px; font: 600 11px/16px var(--ui-serif, Georgia, serif); color: #eaf6ff; letter-spacing: .04em; text-shadow: 0 1px 2px #000; white-space: nowrap; }
#hud .status .wmeter:not(.lock) b { display: none; }
#hud .status .wmeter.lock { width: 104px; }
#hud .status .wchip u { position: absolute; left: 0; right: 0; top: 30px; height: 10px; text-align: center; text-decoration: none; font: 600 10px/10px var(--ui-serif, Georgia, serif); color: #f0e6c8; text-shadow: 0 1px 2px #000; font-variant-numeric: lining-nums tabular-nums; }
#hud .status .wchip.grab .wbox { color: #ff9a8a; border-color: #d0604a; animation: wsPulse .5s ease-in-out infinite alternate; }
@keyframes wsPulse { 0% { box-shadow: 0 0 2px 0 rgba(220, 80, 60, .6); } 100% { box-shadow: 0 0 10px 2px rgba(240, 90, 60, .9); } }
#hud .status .wchip.ward .wbox { color: #cfe0ff; border-color: #b8d0ff; box-shadow: 0 0 8px 1px rgba(184, 208, 255, .6); }
#hud .status .wchip.light .wbox { color: #ffffff; border-color: #f4f6ff; box-shadow: 0 0 8px 1px rgba(244, 246, 255, .55); }
#hud .status .wchip.torch .wbox { color: #ffc070; border-color: #e8a03a; box-shadow: 0 0 8px 1px rgba(255, 190, 110, .5); }
#hud .status .wchip.low .wbox { animation: wsBlink .4s steps(2, end) infinite; }
@keyframes wsBlink { 0% { opacity: 1; } 100% { opacity: .45; } }
`;

/** The chips in their order (the meters first). */
const CHIPS = Object.freeze(['grab', 'ward', 'light', 'torch']);
const CHIP_ICON = Object.freeze({ grab: 'stGrab', ward: 'stWard', light: 'stLight', torch: 'stTorch' });
const CHIP_TEXT = Object.freeze({ grab: STATUS_TEXT.grabbed, ward: STATUS_TEXT.ward, light: STATUS_TEXT.light, torch: STATUS_TEXT.torch });

export function attachStatusHud(ctx) {
  if (typeof document === 'undefined') return null;
  const doc = document;
  let el = null;
  let tries = 0;
  const parts = {};
  const shown = { cold: -1, sleep: -1, coldLock: null, sleepLock: null, grab: -2, ward: -2, light: -2, torch: -2 };
  const stats = { writes: 0, updates: 0 };
  let stepN = 0;

  function mount() {
    const row = doc.querySelector('#hud .status');
    if (!row) return false;
    if (!doc.getElementById('wight-status-css')) {
      const st = doc.createElement('style');
      st.id = 'wight-status-css';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    el = doc.createElement('div');
    el.className = 'wstatus';
    el.style.display = 'contents';
    const meter = (k, icon) => `<div class="wmeter ${k}" hidden title="${STATUS_TEXT[k]}"><span><i></i></span><div class="wbox">${ICONS48[icon]}</div><b>${STATUS_TEXT[k]}</b></div>`;
    const chip = (k) => `<div class="wchip ${k}" hidden title="${CHIP_TEXT[k]}"><div class="wbox">${ICONS48[CHIP_ICON[k]]}</div><u></u></div>`;
    el.innerHTML = meter('cold', 'stCold') + meter('sleep', 'stSleep') + CHIPS.map(chip).join('');
    row.appendChild(el);
    for (const k of ['cold', 'sleep']) {
      const m = el.querySelector(`.wmeter.${k}`);
      parts[k] = { box: m, label: m.querySelector('b'), fill: m.querySelector('i') };
    }
    for (const k of CHIPS) {
      const m = el.querySelector(`.wchip.${k}`);
      parts[k] = { box: m, timer: m.querySelector('u') };
    }
    const story = row.querySelector('.story');
    if (story) story.title = STATUS_TEXT.story;
    return true;
  }

  function write(kind, value, lock) {
    const p = parts[kind];
    const v = Math.round(value);
    const lk = lock || null;
    if (v === shown[kind] && lk === shown[`${kind}Lock`]) return;
    const vis = v > 0 || !!lk;
    if (p.box.hidden === vis) p.box.hidden = !vis;
    if (v !== shown[kind]) p.fill.style.transform = `scaleX(${(Math.min(100, v) / 100).toFixed(3)})`;
    if (lk !== shown[`${kind}Lock`]) {
      p.box.classList.toggle('lock', !!lk);
      p.label.textContent = lk === 'frozen' ? STATUS_TEXT.frozen : lk === 'asleep' ? STATUS_TEXT.asleep : STATUS_TEXT[kind];
    }
    shown[kind] = v;
    shown[`${kind}Lock`] = lk;
    stats.writes++;
  }
  /** A chip: -1 hidden, 0 shown without a timer, n > 0 shown with n seconds left (the last 2 s blink). */
  function chip(kind, secs) {
    if (secs === shown[kind]) return;
    const p = parts[kind];
    const vis = secs >= 0;
    if (p.box.hidden === vis) p.box.hidden = !vis;
    if (vis) {
      p.timer.textContent = secs > 0 ? String(secs) : '';
      p.box.classList.toggle('low', secs > 0 && secs <= 2);
    }
    shown[kind] = secs;
    stats.writes++;
  }

  const api = {
    get el() {
      return el;
    },
    shown,
    stats,
    /** Every animation frame; the DOM at most every 6th, only on a change. */
    update() {
      if (!el) {
        if (tries++ % 30 !== 0 || !mount()) return;
      }
      if (stepN++ % 6 !== 0) return;
      const f = ctx.combat?.players?.[0];
      if (!f) return;
      stats.updates++;
      const now = f.world?.frame ?? ctx.combat?.frame ?? 0;
      const m = f.status;
      if (m) {
        write('cold', m.cold, m.lock === 'frozen' ? 'frozen' : null);
        write('sleep', m.sleep, m.lock === 'asleep' ? 'asleep' : null);
      }
      chip('grab', f.alive && f.act && f.act.kind === 'critted' ? 0 : -1);
      chip('ward', f.ward && now < f.ward.until ? Math.ceil((f.ward.until - now) / 60) : -1);
      chip('light', f.staffGlowUntil > now ? Math.ceil((f.staffGlowUntil - now) / 60) : -1);
      chip('torch', f.act && f.off?.class === 'torch' && torchRaised(f) ? 0 : -1);
    },
    dispose() {
      el?.remove();
      el = null;
    },
  };
  // the combat's step announces nothing on the bus; a cheap animation-frame loop reads the meters (≤ 10 Hz writes)
  let raf = 0;
  const tick = () => {
    api.update();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  const d0 = api.dispose;
  api.dispose = () => {
    cancelAnimationFrame(raf);
    d0();
  };
  ctx.statusHud = api;
  return api;
}
