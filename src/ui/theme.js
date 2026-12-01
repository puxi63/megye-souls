// The UI theme (W-21): dark, restrained, souls-like — thin bronze lines, muted parchment text, a serif with Hungarian
// accents (ő, ű). One stylesheet shared by the HUD (hud.js), the text lines (text.js), the menus (screens.js,
// settings.js, title.js), the loading screen (loading.js) and the W-19 rest menu / equipment pages (rest-menu.js,
// restyled here without touching their logic). Installed once per document; nothing here is per frame.
//
//   import { installTheme, setUiScale } from './theme.js';
//   installTheme(document);  setUiScale(document, 1.15);
//
// Font: the stack starts with `Nyugat Serif` = EB Garamond (variable weight, SIL OFL 1.1, assets/ui/fonts/
// OFL-EBGaramond.txt), self-hosted (TERV: no CDN — PWA, offline). Two subsets per style: `latin` (á é í ó ö ú ü) and
// `latin-ext` (ő ű); the browser fetches a subset only when a character in its unicode-range is shown. Georgia /
// Palatino (system fonts with ő, ű) stay as the fallback while the files load.

import { grainUrl, ORNAMENT } from './art.js';
import { ICON_CSS, ICONS48, ICONS_P2, ICONS_P4, preloadIcons } from './icons.js';

// Resolved against this module, so every page (game, sandbox, QA, bench) finds the files.
const FONT_DIR = new URL('../../assets/ui/fonts/', import.meta.url).href;
const RANGE_LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const RANGE_LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

/** The self-hosted font (assets/ui/fonts/, EB Garamond, OFL): one face per style and unicode subset. */
export const FONT = Object.freeze({
  family: 'Nyugat Serif',
  weight: '400 800',
  faces: Object.freeze([
    { style: 'normal', file: `${FONT_DIR}eb-garamond-latin-wght-normal.woff2`, range: RANGE_LATIN },
    { style: 'normal', file: `${FONT_DIR}eb-garamond-latin-ext-wght-normal.woff2`, range: RANGE_LATIN_EXT },
    { style: 'italic', file: `${FONT_DIR}eb-garamond-latin-wght-italic.woff2`, range: RANGE_LATIN },
    { style: 'italic', file: `${FONT_DIR}eb-garamond-latin-ext-wght-italic.woff2`, range: RANGE_LATIN_EXT },
  ]),
});

/** Colours of the theme (also read by the world UI's HDR colours where they match). */
export const PALETTE = Object.freeze({
  ink: '#0b0c0f',
  panel: 'rgba(11, 12, 15, 0.9)',
  line: '#7d6a45',
  lineLight: '#c9b88a',
  text: '#e6dcc4',
  muted: '#a89f88',
  dim: '#6f6858',
  gold: '#e2c27a',
  hp: '#9a2e25',
  hpDark: '#5e1914',
  stamina: '#6c8648',
  staminaDark: '#435a2c',
  cold: '#9cc8ff',
});

const fontFace = () =>
  FONT.faces
    .map(
      (f) =>
        `@font-face { font-family: '${FONT.family}'; src: url('${f.file}') format('woff2'); font-style: ${f.style}; font-weight: ${FONT.weight}; font-display: swap; unicode-range: ${f.range}; }`,
    )
    .join('');

export const THEME_CSS = () => `${fontFace()}${ICON_CSS}
:root {
  --ui-serif: '${FONT.family}', Georgia, 'Palatino Linotype', 'Book Antiqua', Palatino, serif;
  --ui-ink: ${PALETTE.ink}; --ui-panel: ${PALETTE.panel}; --ui-line: ${PALETTE.line}; --ui-line-light: ${PALETTE.lineLight};
  --ui-text: ${PALETTE.text}; --ui-muted: ${PALETTE.muted}; --ui-dim: ${PALETTE.dim}; --ui-gold: ${PALETTE.gold};
  --ui-hp: ${PALETTE.hp}; --ui-hp-dark: ${PALETTE.hpDark}; --ui-st: ${PALETTE.stamina}; --ui-st-dark: ${PALETTE.staminaDark};
  --ui-cold: ${PALETTE.cold};
  --ui-scale: 1;
  --ui-rule: linear-gradient(90deg, transparent, var(--ui-line) 12%, var(--ui-line-light) 50%, var(--ui-line) 88%, transparent);
  --ui-grain: linear-gradient(transparent, transparent); /* replaced by the canvas grain (art.js) at install */
  --ui-corners: ${ORNAMENT.cornerTL}, ${ORNAMENT.cornerTR}, ${ORNAMENT.cornerBL}, ${ORNAMENT.cornerBR};
  --ui-parchment: radial-gradient(ellipse 90% 60% at 50% 0%, rgba(74, 60, 40, 0.32), transparent 70%), linear-gradient(180deg, rgba(20, 18, 16, 0.96), rgba(9, 9, 11, 0.97));
}
body { font-family: var(--ui-serif); }

/* --- a menu panel (pause, settings, title, rest menu): dark parchment with engraved bronze corners (W-21b) --- */
.ui-panel { position: fixed; box-sizing: border-box; color: var(--ui-text); font: 17px/1.45 var(--ui-serif);
  background-image: var(--ui-corners), var(--ui-grain), var(--ui-parchment);
  background-position: 5px 5px, right 5px top 5px, left 5px bottom 5px, right 5px bottom 5px, 0 0, 0 0;
  background-repeat: no-repeat, no-repeat, no-repeat, no-repeat, repeat, no-repeat;
  padding: 24px 32px 18px;
  box-shadow: 0 0 0 1px rgba(125, 106, 69, 0.45), 0 0 0 4px rgba(6, 6, 8, 0.75), 0 0 0 5px rgba(125, 106, 69, 0.22), 0 24px 70px rgba(0, 0, 0, 0.7); }
.ui-panel::before, .ui-panel::after { content: ''; position: absolute; left: 40px; right: 40px; height: 1px; background: var(--ui-rule); }
.ui-panel::before { top: 0; } .ui-panel::after { bottom: 0; }
.ui-panel[hidden] { display: none; }
.ui-panel h2 { margin: 0 0 4px; font-weight: 500; font-size: 24px; letter-spacing: .16em; text-transform: uppercase; color: #efe2bd; font-variant: small-caps; text-shadow: 0 1px 0 #000, 0 0 14px rgba(226, 194, 122, 0.15); }
.ui-panel h2::after { content: ''; display: block; width: 220px; height: 14px; margin: 6px 0 2px -2px; background: ${ORNAMENT.flourish} no-repeat; opacity: .9; }
.ui-panel .ui-sub { color: var(--ui-muted); font-size: 14px; font-style: italic; margin-bottom: 10px; }
.ui-tabs { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 4px 0 12px; padding-bottom: 6px; border-bottom: 1px solid rgba(125, 106, 69, 0.35); font-size: 15px; letter-spacing: .08em; font-variant: small-caps; }
.ui-tabs span { color: var(--ui-dim); cursor: pointer; padding: 2px 0; border-bottom: 1px solid transparent; }
.ui-tabs span.sel { color: var(--ui-gold); border-bottom-color: var(--ui-gold); text-shadow: 0 0 10px rgba(226, 194, 122, 0.35); }
.ui-list { list-style: none; margin: 0; padding: 0; }
.ui-list li { position: relative; display: flex; justify-content: space-between; align-items: baseline; gap: 18px; padding: 5px 10px 5px 24px; cursor: pointer; color: #d9cfb6; }
.ui-list li .v { color: var(--ui-muted); text-align: right; white-space: nowrap; }
.ui-list li.sel { color: #fff3d6; background: linear-gradient(90deg, rgba(201, 184, 138, 0.2), rgba(201, 184, 138, 0.05) 70%, transparent);
  box-shadow: inset 0 1px 0 rgba(201, 184, 138, 0.22), inset 0 -1px 0 rgba(201, 184, 138, 0.12); text-shadow: 0 0 10px rgba(255, 230, 170, 0.25); }
.ui-list li.sel::before { content: ''; position: absolute; left: 8px; top: 50%; width: 6px; height: 6px; margin-top: -3px; transform: rotate(45deg); background: var(--ui-gold); box-shadow: 0 0 7px rgba(226, 194, 122, 0.8); }
.ui-list li.sel .v { color: #e9dcb8; }
.ui-list li.off { color: var(--ui-dim); cursor: default; }
.ui-list li.off .v { color: #5d574a; }
.ui-list li.head { cursor: default; color: var(--ui-line-light); font-size: 13px; letter-spacing: .14em; text-transform: uppercase; padding-top: 12px; }
.ui-slider { display: inline-block; position: relative; width: 120px; height: 3px; margin: 0 10px 3px 0; vertical-align: middle; background: rgba(125, 106, 69, 0.45); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6); }
.ui-slider i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #a48c58, var(--ui-gold)); }
.ui-slider i::after { content: ''; position: absolute; right: -4px; top: -2px; width: 7px; height: 7px; transform: rotate(45deg); background: #f0dca4; box-shadow: 0 0 5px rgba(226, 194, 122, 0.7); }
.ui-info { color: #c9bea2; font-size: 15px; margin: 4px 0 10px; white-space: pre-line; }
.ui-msg { min-height: 1.3em; margin-top: 8px; color: var(--ui-gold); font-size: 15px; font-style: italic; }
.ui-hints { margin-top: 12px; padding-top: 8px; border-top: 1px solid rgba(125, 106, 69, 0.3); color: var(--ui-muted); font-size: 14px; display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: center; }
.ui-hints span.h { display: inline-flex; align-items: center; gap: 5px; }
.ui-desc { margin-top: 10px; padding: 8px 12px; color: #cfc4a8; font-size: 15px; font-style: italic; line-height: 1.45; border-left: 1px solid var(--ui-line); background: rgba(201, 184, 138, 0.05); }
.ui-desc:empty { display: none; }
.ui-veil { position: fixed; inset: 0; overflow: hidden; background: #050608; }
.ui-veil::after { content: ''; position: absolute; inset: 0; background: radial-gradient(ellipse 70% 70% at 50% 48%, rgba(5, 6, 9, 0.28), rgba(3, 4, 6, 0.74)); }
.ui-veil[hidden] { display: none; }
canvas.ui-downs { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }

/* --- an item icon in a list row, and the selected item's detail panel (W-21b) --- */
.ui-ico { display: inline-block; flex: none; width: 26px; height: 26px; margin: -4px 10px -6px 0; vertical-align: middle; color: #cdbb8e; }
.ui-ico .ic48 { width: 26px; height: 26px; }
.ui-detail { position: fixed; z-index: 20; box-sizing: border-box; width: 340px; padding: 22px 24px 20px; color: var(--ui-text); font: 16px/1.45 var(--ui-serif); pointer-events: none;
  background-image: var(--ui-corners), var(--ui-grain), var(--ui-parchment);
  background-position: 5px 5px, right 5px top 5px, left 5px bottom 5px, right 5px bottom 5px, 0 0, 0 0;
  background-repeat: no-repeat, no-repeat, no-repeat, no-repeat, repeat, no-repeat;
  box-shadow: 0 0 0 1px rgba(125, 106, 69, 0.45), 0 0 0 4px rgba(6, 6, 8, 0.75), 0 0 0 5px rgba(125, 106, 69, 0.22), 0 24px 70px rgba(0, 0, 0, 0.7); }
.ui-detail[hidden] { display: none; }
.ui-detail .art { position: relative; width: 112px; height: 112px; margin: 2px auto 12px; color: #dccb9c;
  background: ${ORNAMENT.slot} center / 100% 100% no-repeat, radial-gradient(ellipse at 50% 40%, rgba(60, 52, 40, 0.75), rgba(10, 10, 12, 0.9) 70%); }
.ui-detail .art .ic48 { position: absolute; left: 18px; top: 18px; width: 76px; height: 76px; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.85)); }
.ui-detail .nm { text-align: center; font-size: 21px; color: #f0e2bd; letter-spacing: .04em; font-variant: small-caps; }
.ui-detail .kd { text-align: center; font-size: 13px; color: var(--ui-muted); letter-spacing: .14em; text-transform: uppercase; margin: 2px 0 10px; }
.ui-detail .st { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; font-size: 14px; color: #c9bea2; padding: 8px 0; border-top: 1px solid rgba(125, 106, 69, 0.35); border-bottom: 1px solid rgba(125, 106, 69, 0.35); margin-bottom: 10px; }
.ui-detail .st:empty { display: none; }
.ui-detail .st b { font-weight: normal; color: #efe4c6; text-align: right; font-variant-numeric: lining-nums tabular-nums; }
.ui-detail .ds { font-style: italic; color: #cfc4a8; font-size: 15px; }

/* --- the button glyphs (input/glyphs.js) in the theme's colours --- */
.k { border-color: rgba(201, 184, 138, 0.75) !important; background: rgba(28, 25, 20, 0.9) !important; color: #f0e4c4 !important; font-family: var(--ui-serif) !important; }
.pb.pt, .pb.ps-stick { background: rgba(40, 36, 30, 0.95) !important; }

/* --- the W-19 rest menu and equipment pages: the final look (logic unchanged, rest-menu.js) --- */
#restmenu { left: 6vw !important; top: 12vh !important; width: min(600px, 88vw) !important; max-height: 76vh !important; padding: 24px 32px 18px !important;
  background-image: var(--ui-corners), var(--ui-grain), var(--ui-parchment) !important; border: 0 !important;
  background-position: 5px 5px, right 5px top 5px, left 5px bottom 5px, right 5px bottom 5px, 0 0, 0 0 !important;
  background-repeat: no-repeat, no-repeat, no-repeat, no-repeat, repeat, no-repeat !important;
  box-shadow: 0 0 0 1px rgba(125, 106, 69, 0.45), 0 0 0 4px rgba(6, 6, 8, 0.75), 0 0 0 5px rgba(125, 106, 69, 0.22), 0 24px 70px rgba(0, 0, 0, 0.7) !important;
  font: 17px/1.45 var(--ui-serif) !important; color: var(--ui-text) !important; scrollbar-width: thin; scrollbar-color: #7d6a45 transparent; }
#restmenu h2 { font-size: 24px !important; font-weight: 500 !important; letter-spacing: .16em !important; text-transform: uppercase; font-variant: small-caps; color: #efe2bd !important; text-shadow: 0 1px 0 #000; }
#restmenu h2::after { content: ''; display: block; width: 220px; height: 14px; margin: 6px 0 2px -2px; background: ${ORNAMENT.flourish} no-repeat; opacity: .9; }
#restmenu .sub { font-style: italic; color: var(--ui-muted) !important; }
#restmenu .info { color: #c9bea2 !important; font-size: 15px !important; padding-bottom: 8px; border-bottom: 1px solid rgba(125, 106, 69, 0.3); }
#restmenu li { position: relative; align-items: center; padding: 5px 10px 5px 24px !important; border-left: 0 !important; color: #d9cfb6; }
#restmenu li.sel { background: linear-gradient(90deg, rgba(201, 184, 138, 0.2), rgba(201, 184, 138, 0.05) 70%, transparent) !important; color: #fff3d6 !important;
  box-shadow: inset 0 1px 0 rgba(201, 184, 138, 0.22), inset 0 -1px 0 rgba(201, 184, 138, 0.12); }
#restmenu li.sel::before { content: ''; position: absolute; left: 8px; top: 50%; width: 6px; height: 6px; margin-top: -3px; transform: rotate(45deg); background: var(--ui-gold); box-shadow: 0 0 7px rgba(226, 194, 122, 0.8); }
#restmenu li .v { color: var(--ui-muted) !important; display: inline-flex; align-items: center; justify-content: flex-end; }
#restmenu li.sel .v { color: #e9dcb8 !important; }
#restmenu li.off { color: var(--ui-dim) !important; }
#restmenu li.off .ui-ico { opacity: .55; }
#restmenu .msg { color: var(--ui-gold) !important; font-style: italic; }
#restmenu .hint { color: var(--ui-muted) !important; font-size: 14px !important; padding-top: 8px; border-top: 1px solid rgba(125, 106, 69, 0.3); display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: center; }
#restmenu .hint span.h { display: inline-flex; align-items: center; gap: 5px; }
#restdetail { left: calc(6vw + min(600px, 88vw) + 18px); top: 12vh; }
@media (max-width: 1080px) { #restdetail { display: none; } }
@media (min-width: 1081px) { #restmenu.has-detail .ui-desc { display: none; } }
`;

/** Adds the theme stylesheet once (with the self-hosted font faces). */
export function installTheme(doc = globalThis.document) {
  if (!doc || doc.getElementById('ui-theme-css')) return;
  const st = doc.createElement('style');
  st.id = 'ui-theme-css';
  st.textContent = THEME_CSS();
  // first in <head>: the component sheets (hud.js, text.js …) come later and win on equal specificity
  doc.head.insertBefore(st, doc.head.firstChild);
  // W-21b: the parchment grain (a canvas noise tile, built once per document)
  const grain = grainUrl(doc);
  if (grain) doc.documentElement.style.setProperty('--ui-grain', grain);
  // W-21i: the painted icon atlas, fetched and decoded once; the engraved SVGs show until then
  preloadIcons(doc);
}

/** "Nagyobb UI" (HÉ 9.1): the scale of the HUD and the menus (1, 1.15, 1.3). A CSS variable: no layout per frame. */
export function setUiScale(doc, scale) {
  doc?.documentElement?.style.setProperty('--ui-scale', String(scale || 1));
}

/**
 * The icons (W-21b, W-21i): the icon set of icons.js (painted atlas cells, the engraved SVG as fallback). `ICONS` / `iconOf` keep the W-21 names (weapon classes,
 * items, the HUD marks) so older callers keep working.
 */
export const ICONS = ICONS48;

/** The icon of a weapon class / icon key (fallback: empty). */
export function iconOf(kind) {
  return ICONS48[kind === 'shield' ? 'shieldRound' : kind] || ICONS_P2[kind] || ICONS_P4[kind] || ICONS48.empty; // (W-34e: page 2 too; W-17e: the bow's SVG page 4)
}
