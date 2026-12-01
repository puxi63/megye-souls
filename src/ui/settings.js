// The settings pages (TERV 4.2, 4.9, 7.3; HÉ 9.1; D-39, D-40; W-21) for the shared menu (screens.js): one page with
// tabs — Játék (difficulty, Mesélő game speed, damage numbers, the "nem hárítható" flash, subtitles, W-21e: the hit slow
// motion) · Irányítás (layout, mouse / pad camera, invert, the controls overview) · Gombkiosztás (rebinding keyboard +
// mouse and pad, the displaced buttons are reported, reset) · Kamera és rezgés (lock-on hold / toggle, auto switch, shake + FOV punch
// slider, rumble on / off and strength) · Kijelző (UI scale, W-21e: story text size) · Grafika (quality tier; W-28: texture tier + GPU recommendation) · Hang (master, sfx, music; W-44b: ambience)
// · Mentés (W-71: the save export / import / restore, src/ui/save-page.js).
// Every value is written with ctx.settings.set (persisted on normal pages only, never on QA / bench pages, R9); the
// systems follow their own sections live (render/quality.js core.quality, camera/rig.js core.shake, input.js input.*,
// camera/lockon.js camera.*, audio.js audio.*, input/rumble.js core.rumble + ui.rumbleStrength).
//
//   menu.push(settingsPage(ctx, menu))
import { DIFFICULTIES } from '../data/progression.js';
import { BUTTON_TEXT, MENU_TEXT, SAVE_IO_TEXT, SETTINGS_TEXT as T, TEACH_TEXT } from '../data/strings.hu.js';
import { BUTTONS, chordParts, padChord } from '../input/bindings.js';
import { codeGlyph } from '../input/glyphs.js';
import { recommendTiers, TEXTURE_SETTINGS } from '../render/texpack.js';
import { CAMERA_SETTINGS } from '../camera/lockon.js';
import { currentStyle, DEFAULT_STYLE, STYLE_IDS, STYLE_SETTINGS } from '../render/style.js';
import { controlsPage } from './screens.js';
import { saveRows } from './save-page.js'; // W-71

const TABS = ['game', 'controls', 'binds', 'camera', 'display', 'graphics', 'audio', 'save']; // (W-71: + the save tab, last)
const pct = (v) => `${Math.round(v * 100)} %`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cycle = (list, cur, d) => list[(list.indexOf(cur) + d + list.length * 4) % list.length] ?? list[0];

/** The settings page (tab `tab`). */
export function settingsPage(ctx, menu, tab = 0) {
  const S = ctx.settings;
  const core = S.core || S.get('core');
  const ui = S.define('ui', { tutorial: true }); // (W-62: the hints' switch defined, so a stored OFF is read back)
  const cam = S.get('camera') || S.define('camera', CAMERA_SETTINGS);
  const mapCfg = S.define('map', { minimap: true, objective: true }); // W-61 / W-63 (src/ui/map-core.js MAP_DEFAULTS)
  const viewNow = () => (cam.viewChosen && (cam.view === '34' || cam.view === 'shoulder') ? cam.view : 'auto');
  // W-37: the look ('auto' = the area's default; applies at the next load: style.js reads it before the boot)
  const sty = S.get(STYLE_SETTINGS.section) || S.define(STYLE_SETTINGS.section, { [STYLE_SETTINGS.key]: DEFAULT_STYLE, chosen: false });
  const lookNow = () => (sty.chosen && STYLE_IDS.includes(sty[STYLE_SETTINGS.key]) ? sty[STYLE_SETTINGS.key] : 'auto');
  /**
   * W-37 (W-34c decision): the Kitartás-jutalom switch. With a Shire save loaded it is the save's own switch (the
   * camp page's row writes the same field); the setting `ui.perseverance` is the default of new Shire games.
   */
  function perseveranceRow() {
    const prog = ctx.progression || ctx.roguelite?.prog || null;
    const rl = prog?.state?.roguelite || null;
    const cur = rl ? rl.perseverance !== false : ui.perseverance !== false;
    return {
      label: T.perseverance,
      value: onOff(cur),
      desc: T.perseveranceHint,
      adjust: () => {
        if (rl) {
          rl.perseverance = !cur;
          if (prog.setPerseverance) prog.setPerseverance(rl.perseverance);
          else prog.save?.();
        }
        set('ui', 'perseverance', !cur);
      },
    };
  }
  const inp = S.get('input');
  const audio = S.get('audio');
  const set = (sec, k, v) => S.set(sec, k, v);
  const onOff = (v) => (v ? MENU_TEXT.on : MENU_TEXT.off);
  const toggle = (sec, k) => ({ adjust: () => set(sec, k, !S.get(sec)[k]) });
  const slider = (sec, k, min, max, step, fmt = pct) => {
    const v = S.get(sec)?.[k] ?? min;
    return { value: fmt(v), slider: (v - min) / (max - min), adjust: (d) => set(sec, k, +clamp(Math.round((v + d * step) / step) * step, min, max).toFixed(4)) };
  };

  function difficultyRow() {
    const prog = ctx.progression;
    const cur = prog?.state?.difficulty || ui.difficulty || 'normal';
    return {
      label: T.difficulty,
      value: DIFFICULTIES[cur]?.hu || cur,
      desc: `${T.difficultyHint}${prog ? '' : ` ${T.difficultyNoSave}`}`,
      adjust: () => {
        const next = cur === 'story' ? 'normal' : 'story';
        if (prog) {
          // D-40: changeable during play; the save marks it (the HUD shows a small icon), no penalty
          prog.state.difficulty = next;
          prog.applyToHero?.();
          prog.save?.();
        }
        set('ui', 'difficulty', next);
      },
    };
  }

  const rowsOf = {
    game: () => {
      const story = (ctx.progression?.state?.difficulty || ui.difficulty) === 'story';
      return [
        difficultyRow(),
        { label: T.gameSpeed, value: pct(story ? ui.gameSpeed ?? 1 : 1), disabled: !story, hint: T.gameSpeedHint, adjust: (d) => set('ui', 'gameSpeed', cycle([1, 0.9, 0.8], ui.gameSpeed ?? 1, d)) },
        { label: T.damageNumbers, value: onOff(core.damageNumbers), ...toggle('core', 'damageNumbers') },
        { label: T.unparryFlash, value: onOff(ui.unparryFlash), ...toggle('ui', 'unparryFlash') },
        { label: T.subtitles, value: onOff(ui.subtitles !== false), ...toggle('ui', 'subtitles') },
        // W-21e: W-10c's slow motion on the deciding kill (core.slowmo, default on)
        { label: T.slowmo, value: onOff(core.slowmo !== false), desc: T.slowmoHint, adjust: () => set('core', 'slowmo', core.slowmo === false) },
        { label: T.shieldSkill, value: T.shieldSkills[ui.shieldSkill === 'bash' ? 'bash' : 'parry'], desc: T.shieldSkillHint, adjust: () => set('ui', 'shieldSkill', ui.shieldSkill === 'bash' ? 'parry' : 'bash') },
        perseveranceRow(), // W-37 (last row: the older rows keep their places)
        // W-61: the corner minimap (src/ui/minimap.js follows map.minimap through settings.onChange)
        { label: T.minimap, value: onOff(mapCfg.minimap !== false), desc: T.minimapHint, ...toggle('map', 'minimap') },
        // W-63: the main-quest marker on the map and the minimap (map.js follows map.objective through settings.onChange)
        { label: T.mapObjective, value: onOff(mapCfg.objective !== false), desc: T.mapObjectiveHint, ...toggle('map', 'objective') },
        // W-62: the one-time contextual hints (src/areas/shire/tutorial.js reads ui.tutorial; the rest menu's "Tanulságok" too)
        { label: TEACH_TEXT.settingsRow, value: onOff(ui.tutorial !== false), desc: TEACH_TEXT.settingsHint, adjust: () => set('ui', 'tutorial', ui.tutorial === false) },
      ];
    },
    controls: () => {
      const rows = [];
      if (ctx.input && inp) {
        const layout = inp.layout === 'er' ? 'er' : 'standard';
        rows.push({ label: T.layout, value: T.layouts[layout], adjust: () => ctx.input.setLayout(layout === 'er' ? 'standard' : 'er') });
        rows.push({ label: T.mouseSens, ...slider('input', 'mouseSens', 0.0008, 0.005, 0.0002, (v) => `${Math.round((v / 0.0022) * 100)} %`) });
        rows.push({ label: T.padLook, ...slider('input', 'padLookDeg', 120, 360, 20, (v) => `${Math.round(v)}°/s`) });
        rows.push({ label: T.invertY, value: onOff(inp.invertY), ...toggle('input', 'invertY') });
      }
      rows.push({ label: T.controlsOverview, value: '', ok: () => menu.push(controlsPage(ctx, menu)) });
      return rows;
    },
    binds: () => {
      if (!ctx.input) return [];
      return [
        { label: T.bindsKbm, value: '', ok: () => menu.push(bindPage(ctx, menu, 'kbm')) },
        { label: T.bindsPad, value: '', ok: () => menu.push(bindPage(ctx, menu, 'pad')) },
        {
          label: MENU_TEXT.reset,
          value: '',
          ok: () => {
            ctx.input.resetBindings();
            menu.say(MENU_TEXT.resetDone);
          },
        },
      ];
    },
    camera: () => [
      { label: T.lockHold, value: T.lockHolds[cam.lockHold ? 'hold' : 'toggle'], ...toggle('camera', 'lockHold') },
      { label: T.autoSwitch, value: onOff(cam.autoSwitch !== false), ...toggle('camera', 'autoSwitch') },
      { label: T.shake, ...slider('core', 'shake', 0, 1, 0.1) },
      { label: T.rumble, value: onOff(core.rumble), ...toggle('core', 'rumble') },
      { label: T.rumbleStrength, disabled: !core.rumble, ...slider('ui', 'rumbleStrength', 0, 1, 0.1) },
      // W-29: the camera view (shoulder / the high 3/4 trial camera of TERV-2), takes effect at once (last row: the older rows keep their places)
      // W-37: auto (the area's default) / 34 / shoulder; a value the player never picked shows as auto (camera.js)
      // R2: a page whose scene fixed the mode (the campaign areas: the high 3/4 camera) — the row shows it, disabled
      // (before: it cycled a setting that changed nothing there)
      ctx.cameraRig?.forcedMode
        ? { label: T.camView, value: T.camViews[ctx.cameraRig.forcedMode], disabled: true, hint: T.camViewFixed }
        : { label: T.camView, value: T.camViews[viewNow()], desc: T.camViewHint, adjust: (d) => { set('camera', 'view', cycle(['auto', '34', 'shoulder'], viewNow(), d || 1)); set('camera', 'viewChosen', true); } },
    ],
    display: () => [
      { label: T.uiScale, value: pct(ui.scale || 1), adjust: (d) => set('ui', 'scale', cycle([1, 1.15, 1.3], ui.scale || 1, d)) },
      // W-21e (K-46): the story cards and the narration lines (text.js)
      { label: T.textSize, value: T.textSizes[ui.textSize || 1] || pct(ui.textSize || 1), adjust: (d) => set('ui', 'textSize', cycle([1, 1.2, 1.4], ui.textSize || 1, d)) },
    ],
    graphics: () => {
      // W-28: the texture tier row and the GPU-based recommendation (shown, not applied)
      const tex = S.get('textures') || S.define('textures', { ...TEXTURE_SETTINGS });
      const rec = recommendTiers(ctx.core?.rendererString || '');
      const mark = (v, r) => (v === r ? ` (${T.recommended})` : '');
      // W-21h: only the GPU class, never the raw renderer string (driver names are not game text; the lore check)
      const gpu = rec.gpu ? ` ${T.gpu}: ${rec.discrete ? T.gpuDiscrete : T.gpuIntegrated}.` : '';
      return [
        { label: T.quality, value: `${T.qualities[core.quality] || core.quality}${mark(core.quality, rec.render)}`, desc: `${T.qualityHint}${gpu}`, adjust: (d) => set('core', 'quality', cycle(['low', 'medium', 'high'], core.quality, d)) },
        { label: T.textures, value: `${T.textureTiers[tex.tier] || tex.tier}${mark(tex.tier, rec.textures)}`, desc: `${T.texturesHint}${gpu}`, adjust: (d) => set('textures', 'tier', cycle(['medium', 'high'], tex.tier, d)) },
        // W-37: the look row (last: the older rows keep their places); the page's own look in brackets until a reload
        {
          label: T.look,
          value: `${T.looks[lookNow()]}${lookNow() === 'auto' ? ` (${T.looks[currentStyle()]})` : ''}`,
          desc: T.lookHint,
          adjust: (d) => {
            const next = cycle(['auto', 'stylized', 'current'], lookNow(), d || 1);
            if (next === 'auto') set(STYLE_SETTINGS.section, 'chosen', false);
            else {
              set(STYLE_SETTINGS.section, STYLE_SETTINGS.key, next);
              set(STYLE_SETTINGS.section, 'chosen', true);
            }
          },
        },
      ];
    },
    audio: () => (audio ? [
      { label: T.master, ...slider('audio', 'master', 0, 1, 0.05) },
      { label: T.sfx, ...slider('audio', 'sfx', 0, 1, 0.05) },
      { label: T.music, ...slider('audio', 'music', 0, 1, 0.05) },
      // W-44b: the ambience (wind, water, crickets, the inn's murmur…) on its own (×1 = the level before the slider)
      { label: T.ambience || 'Környezet', ...slider('audio', 'ambience', 0, 1, 0.05) },
    ] : []),
    // W-71: the save export / import / restore (src/ui/save-page.js)
    save: () => saveRows(ctx, menu),
  };

  const id = TABS[(tab + TABS.length) % TABS.length];
  return {
    id: `settings-${id}`,
    title: T.title,
    tabs: TABS.map((t) => (t === 'save' ? SAVE_IO_TEXT.tab : T.sections[t])),
    tab: TABS.indexOf(id),
    info: () => [],
    rows: () => rowsOf[id](),
    onTab: (d) => menu.replace(settingsPage(ctx, menu, TABS.indexOf(id) + d)),
  };
}

/** The rebinding page of a device: every logical button of the current layout's table with its glyphs. */
export function bindPage(ctx, menu, device) {
  const order = Object.keys(BUTTON_TEXT);
  const fam = () => (device === 'pad' ? (menu.family === 'ps' ? 'ps' : 'xbox') : 'kbm');
  return {
    id: `binds-${device}`,
    title: device === 'pad' ? T.bindsPad : T.bindsKbm,
    hints: 'list',
    info: () => [],
    rows() {
      const table = ctx.input.tables[device];
      const names = order.filter((b) => b in table && BUTTONS[b] && !(device === 'pad' && BUTTONS[b].kind === 'axis'));
      return names.map((b) => {
        const codes = table[b] || [];
        return {
          label: BUTTON_TEXT[b] || b,
          valueHtml: codes.length ? codes.map((c) => codeGlyph(c, device, fam())).join('<span class="or">/</span>') : T.unbound,
          ok: () => menu.capture(device, device === 'pad' ? MENU_TEXT.pressPad : MENU_TEXT.pressKey, (code) => {
            if (code === null || code === undefined) return;
            // W-34g: a chord button (the pad's invocation pair, Y + …) keeps its modifier: the pressed button is the
            // new main button (pressing the modifier itself keeps the old binding)
            const ch = device === 'pad' ? chordParts(codes[0]) : null;
            if (ch && code === ch[0]) return;
            const displaced = ctx.input.rebind(device, b, [ch ? padChord(ch[0], code) : code]);
            menu.say(displaced.length ? `${MENU_TEXT.displaced}${displaced.map((x) => BUTTON_TEXT[x] || x).join(', ')}` : MENU_TEXT.saved);
          }),
        };
      });
    },
  };
}
