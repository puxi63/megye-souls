// On-screen text lines (W-08a minimal version, finished by W-21; W-20c writes the tutorial lines with it): short
// messages in the DOM — a hint at the top centre, a toast at the bottom centre, a help panel and a subtitle line.
// DOM writes only when a message is shown or hidden (never per frame); timed messages hide themselves on the
// simulation's own clock via tick(frame), so a paused game keeps its text.
//
//   const text = createText({ doc });  text.attach(ctx);   // attach: button glyphs of the current device
//   text.show('hint', 'Kattints a képre …', { frames: 600 });   // slots: 'hint' (top), 'toast' (bottom), 'help' (panel),
//                                                              //        'sub' (subtitles; only with settings ui.subtitles)
//   text.hide('hint');  text.tick(frame);
//   text.story(title, body, { frames })   // W-21e (K-46): the story card — centre-bottom, large, on a band,
//                                       // a "{interact} bezárás" line; sized by settings ui.textSize
// W-21e (K-46): the toast, the subtitle and the story card follow the text size setting (ui.textSize: 1 / 1.2 / 1.4,
// the CSS variable --tx on #gametext) and wrap instead of running off a narrow screen.
// Button hints: a line that starts with the plain keyboard / pad pair of a command ("E / Y: Újra") is drawn with the
// glyph of the player's CURRENT device instead (input/glyphs.js), and redrawn when the device changes; `slots[x].text`
// keeps the original string (QA reads it). A template "{interact} Felvenni" works the same way for any command.
// The user-facing strings are Hungarian (src/data/strings.hu.js holds the shared ones).
import { STORY_TEXT } from '../data/strings.hu.js';
import { installTheme } from './theme.js';

const STORY_CLOSE = STORY_TEXT.close;

const CSS = `
#gametext .hint { position: fixed; left: 50%; top: 70px; transform: translateX(-50%) scale(var(--ui-scale, 1)); transform-origin: 50% 0; z-index: 13; padding: 7px 22px;
  background: linear-gradient(90deg, transparent, rgba(8, 9, 12, 0.82) 18%, rgba(8, 9, 12, 0.82) 82%, transparent); color: #ece2c8; font: 16px/1.4 var(--ui-serif, Georgia, serif);
  pointer-events: none; text-align: center; text-shadow: 0 1px 3px #000; white-space: nowrap; }
#gametext .toast { position: fixed; left: 50%; bottom: 150px; transform: translateX(-50%) scale(var(--ui-scale, 1)); transform-origin: 50% 100%; z-index: 13; padding: 9px 48px;
  background: linear-gradient(90deg, transparent, rgba(8, 9, 12, 0.85) 16%, rgba(8, 9, 12, 0.85) 84%, transparent); color: #f0e6c8; font: italic calc(20px * var(--tx, 1))/1.38 var(--ui-serif, Georgia, serif);
  pointer-events: none; text-shadow: 0 1px 3px #000; white-space: nowrap; }
#gametext .toast.long { white-space: normal; width: min(860px, 82vw); box-sizing: border-box; text-align: center; }
#gametext .toast::before, #gametext .toast::after, #gametext .hint::after { content: ''; position: absolute; left: 12%; right: 12%; height: 1px; background: linear-gradient(90deg, transparent, rgba(201, 184, 138, 0.6), transparent); }
#gametext .toast::before { top: 0; } #gametext .toast::after, #gametext .hint::after { bottom: 0; }
#gametext .sub { position: fixed; left: 50%; bottom: 112px; transform: translateX(-50%); z-index: 13; max-width: min(900px, 72vw); color: #f4ecd6; font: calc(21px * var(--tx, 1))/1.4 var(--ui-serif, Georgia, serif);
  text-align: center; text-shadow: 0 1px 3px #000, 0 0 8px #000, 0 0 18px rgba(0, 0, 0, 0.8); pointer-events: none; }
#gametext .story { position: fixed; left: 0; right: 0; bottom: 9vh; z-index: 14; display: flex; justify-content: center; pointer-events: none; animation: storyIn .45s ease-out; }
#gametext .story .card { position: relative; box-sizing: border-box; width: min(calc(820px * var(--tx, 1)), 88vw); padding: 20px 64px 16px; text-align: center; color: #f2e9d0;
  background: linear-gradient(90deg, transparent, rgba(8, 9, 12, 0.9) 12%, rgba(8, 9, 12, 0.9) 88%, transparent); text-shadow: 0 1px 3px #000; transform: scale(var(--ui-scale, 1)); transform-origin: 50% 100%; }
#gametext .story .card::before, #gametext .story .card::after { content: ''; position: absolute; left: 10%; right: 10%; height: 1px; background: linear-gradient(90deg, transparent, rgba(201, 184, 138, 0.75), transparent); }
#gametext .story .card::before { top: 0; } #gametext .story .card::after { bottom: 0; }
#gametext .story h3 { margin: 0 0 8px; font: 500 calc(25px * var(--tx, 1))/1.2 var(--ui-serif, Georgia, serif); letter-spacing: .12em; font-variant: small-caps; color: #efdcaa; }
#gametext .story h3::after { content: ''; display: block; width: 7px; height: 7px; margin: 8px auto 0; transform: rotate(45deg); box-shadow: 0 0 0 1px rgba(201, 184, 138, 0.7); }
#gametext .story .body { margin: 0 auto; max-width: 62ch; font: calc(21px * var(--tx, 1))/1.55 var(--ui-serif, Georgia, serif); }
#gametext .story .close { margin-top: 12px; font: calc(14px * var(--tx, 1))/1.2 var(--ui-serif, Georgia, serif); color: #a99c7e; letter-spacing: .06em; }
#gametext .story .close .g { margin-right: 4px; }
@keyframes storyIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
#gametext .help { position: fixed; right: 18px; bottom: 34px; z-index: 13; padding: 12px 16px; max-width: 450px;
  background: linear-gradient(180deg, rgba(14, 15, 19, 0.92), rgba(8, 9, 12, 0.92)); box-shadow: 0 0 0 1px rgba(125, 106, 69, 0.4); color: #d8d2c4; font: 13px/1.45 var(--ui-serif, Georgia, serif); pointer-events: none; }
#gametext .help h3 { margin: 0 0 6px; font-weight: normal; font-size: 15px; color: #efe2bd; letter-spacing: .1em; font-variant: small-caps; }
#gametext .help table { border-collapse: collapse; }
#gametext .help td { padding: 1px 8px 1px 0; vertical-align: top; }
#gametext .help td:first-child { color: #c9b88a; white-space: nowrap; }
#gametext .g { display: inline-flex; align-items: center; margin-right: 6px; vertical-align: middle; }
#gametext [hidden] { display: none; }
`;

/** Plain "keyboard / pad" pairs that stand for a command in the older hint strings (W-19, W-19b). */
const PAIRS = Object.freeze([
  ['E / Y', 'interact'],
  ['R / X', 'useItem'],
  ['Tab / View', 'equipment'],
]);
const TEMPLATE = /\{([a-zA-Z]+)\}/g;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createText({ doc = document } = {}) {
  installTheme(doc);
  if (!doc.getElementById('gametext-css')) {
    const st = doc.createElement('style');
    st.id = 'gametext-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.id = 'gametext';
  doc.body.appendChild(root);
  const slots = {};
  for (const name of ['hint', 'toast', 'help', 'sub', 'story']) {
    const el = doc.createElement('div');
    el.className = name;
    el.hidden = true;
    root.appendChild(el);
    slots[name] = { el, until: -1, text: '', html: false };
  }
  let now = 0;
  let glyph = null; // (command) → html of the current device's glyph
  let subtitlesOn = () => true;
  const offs = [];

  /** The markup of a plain line: a leading "E / Y:" pair or {command} templates become glyphs. */
  function render(text) {
    if (!glyph) return null;
    const t = String(text);
    let hit = false;
    let body = esc(t);
    for (const [pair, cmd] of PAIRS) {
      const at = `${esc(pair)}: `;
      if (!body.includes(at)) continue;
      const g = glyph(cmd);
      if (!g) continue;
      body = body.split(at).join(`<span class="g">${g}</span>`);
      hit = true;
    }
    if (body.includes('{')) {
      body = body.replace(TEMPLATE, (m, cmd) => {
        const g = glyph(cmd);
        if (!g) return m;
        hit = true;
        return `<span class="g">${g}</span>`;
      });
    }
    return hit ? body : null;
  }
  function paint(s) {
    const html = s.html ? s.text : render(s.text);
    if (html !== null) s.el.innerHTML = html;
    else s.el.textContent = s.text;
  }

  const api = {
    root,
    slots,
    /** Shows a message in a slot. o.frames: hide after this many simulation steps (0: stays); o.html: trusted markup. */
    show(slot, text, { frames = 0, html = false } = {}) {
      const s = slots[slot];
      if (!s) return;
      if (slot === 'sub' && !subtitlesOn()) return;
      if (s.text !== text || s.html !== html) {
        s.text = text;
        s.html = html;
        paint(s);
        // W-21e (K-46): a long narration toast wraps on a wide band instead of one line off the screen
        if (slot === 'toast') s.el.classList.toggle('long', String(text).length > 70);
      }
      s.el.hidden = false;
      s.until = frames > 0 ? now + frames : -1;
    },
    hide(slot) {
      const s = slots[slot];
      if (!s || s.el.hidden) return;
      s.el.hidden = true;
      s.until = -1;
    },
    toggle(slot) {
      const s = slots[slot];
      if (!s) return false;
      if (s.el.hidden) {
        s.el.hidden = false;
        s.until = -1;
      } else s.el.hidden = true;
      return !s.el.hidden;
    },
    visible: (slot) => !!slots[slot] && !slots[slot].el.hidden,
    /**
     * W-21e (K-46): the story card (text cards, the hearth tale, lore marks): title + body centre-bottom, large, with
     * the close hint. frames 0: the reading time from the length (≥ 14 s, ≤ 45 s); it closes earlier on the caller's
     * hide('story') (interact again, walking away). Plain text in, escaped here.
     */
    story(title, body, { frames = 0, close = STORY_CLOSE } = {}) {
      const words = String(body ?? '').split(/\s+/).length;
      const f = frames > 0 ? frames : Math.round(60 * Math.max(14, Math.min(45, 5 + words * 0.42)));
      const closeHtml = render(close) ?? esc(close.replace(TEMPLATE, ''));
      const html = `<div class="card">${title ? `<h3>${esc(title)}</h3>` : ''}<p class="body">${esc(body)}</p><div class="close">${closeHtml}</div></div>`;
      api.show('story', html, { frames: f, html: true });
      slots.story.title = title;
      slots.story.body = body;
      return f;
    },
    /** The simulation clock: timed messages expire here. */
    tick(frame) {
      now = frame;
      for (const k in slots) {
        const s = slots[k];
        if (s.until >= 0 && frame >= s.until) api.hide(k);
      }
    },
    /** Button glyphs of the current device (ctx.input) and the subtitle setting; redraws on a device change. */
    attach(ctx) {
      if (!ctx) return api;
      glyph = (cmd) => (ctx.input ? ctx.input.glyph(cmd, 0) : '');
      subtitlesOn = () => ctx.settings?.get?.('ui')?.subtitles !== false;
      // W-21e (K-46): the text size of the story card / narration lines
      const size = () => root.style.setProperty('--tx', String(ctx.settings?.get?.('ui')?.textSize || 1));
      size();
      if (ctx.settings?.onChange) offs.push(ctx.settings.onChange((section, key) => section === 'ui' && key === 'textSize' && size()));
      if (ctx.bus) offs.push(ctx.bus.on('input:device', () => api.refresh()));
      if (ctx.settings?.onChange) offs.push(ctx.settings.onChange((section) => section === 'input' && api.refresh()));
      api.refresh();
      return api;
    },
    /** Redraws the visible plain lines (glyphs of a new device or binding). */
    refresh() {
      for (const k in slots) {
        const s = slots[k];
        if (s.text && !s.html) paint(s);
      }
    },
    dispose() {
      for (const off of offs) off();
      root.remove();
    },
  };
  return api;
}
