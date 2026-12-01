// The rest menu at a fire (TERV 3.6, 5.5, 5.6; W-19): Szintlépés · Fegyverfejlesztés · Felszerelés · Varázslatok ·
// Várakozás · Utazás · Felállás. Functional and plain — W-21 gives it the final look; the page models here are the
// small API it builds on: menu.open({ fire, page }), close(), nav(±1), adjust(±1), ok(), back(), page, rows, cursor.
//
// Input: the W-02 intent of player 0 (stick / W S up-down, A D or stick left-right to adjust, E / Y or A to choose,
// Space / B or Esc to go back, Tab closes the equipment page) plus the arrow keys, Enter and Backspace from the DOM,
// and the mouse (hover + click). While the menu is open the hero is held (fighter.controlLock: combat/controller.js)
// and the pointer lock is released (no pause: focus.js releaseLock). DOM only: opening it compiles no shader program.
// W-34b: a Shire save shows "Fohászok" (src/ui/rest-invocations.js — the ranger's invocations) instead of the staff
// spells' "Varázslatok"; a row with `inv` gets its icon and the invocation's detail panel.
// W-34e: a Shire save gets "Tehetségek" (src/ui/rest-talents.js — the "Hét csillag" tree): its page carries a full-screen
// `view`; while it is on top the menu hides under it and hands every input (nav / adjust / ok / back / step) over.
// W-58: a Shire save gets "Kósza-napló" (src/ui/journal.js — the oaths, the badges, the bestiary): a view page too.
// W-62: a Shire save gets "Tanulságok" (src/ui/rest-lessons.js — the hints seen so far); a row's `descHtml` (the hint
// with the device's glyphs) is drawn as it is in the description line.
import { ARMOUR } from '../data/armour.js';
import { RINGS } from '../data/rings.js';
import { EQUIP_TEXT as ET } from '../data/strings.hu.js';
import { setOfPiece, setsOf } from '../progression/equipment.js';
import { LANTERNS } from '../data/camp.js';
import { ITEMS } from '../data/items.js';
import { ATTRS, FIRES, levelCost, spellSlotsAt } from '../data/progression.js';
import { DETAIL_TEXT, ITEM_TEXT, RARITY_TEXT, SKILL_TEXT, SMITH_TEXT, SPELL_TEXT } from '../data/strings.hu.js';
import { CLASSES, shield as SHIELD_ROWS } from '../data/frames.js';
import { SPELL_IDS, SPELLS } from '../data/spells.js';
import { UPGRADE_STEP, WEAPONS } from '../data/weapons.js';
import { scalingOf, spellDamage } from '../combat/damage.js';
import { derive, levelUpCost } from '../progression/state.js';
import { equipmentPage, equipInfo, gearFxText } from './inventory-ui.js';
import { menuHintHtml } from './screens.js';
import { campRows } from './rest-camp.js'; // W-34c
import { invDetailHtml, invIconHtml, invocationRow } from './rest-invocations.js'; // W-34b
import { INVOCATIONS } from '../data/invocations.js'; // W-34b
import { talentRow } from './rest-talents.js'; // W-34e
import { journalRow } from './journal.js'; // W-58
import { lessonsRow } from './rest-lessons.js'; // W-62
import { artLevelRow } from './rest-arts.js'; // W-34g
import { artItemRows } from './rest-art-items.js'; // W-21d
import { bowArtRows } from './rest-bow-art.js'; // W-74
import { cookingRows } from './rest-cooking.js'; // W-34h
import { smithRows } from './rest-smith.js'; // W-59
import { armourLevel } from '../progression/armour-upgrade.js'; // W-59
import { infusionOf, matHave } from '../progression/smith.js'; // W-59
import { INFUSIONS } from '../data/infusions.js'; // W-59
import { iconHtml, iconKeyFor, ICONS48, itemIcon, SKILL_ICON } from './icons.js';
import { installTheme } from './theme.js';

// W-21: the item description under the list (the selected row's item, found by its Hungarian name) — presentation only
// W-21b: the same lookup gives the row's item id → its icon in the list and the detail panel beside the menu
const ID_BY_NAME = new Map();
for (const src of [ITEMS, WEAPONS, ARMOUR, RINGS]) for (const [id, d] of Object.entries(src)) if (d?.hu && !ID_BY_NAME.has(d.hu)) ID_BY_NAME.set(d.hu, id);
const cleanName = (t) => String(t ?? '').replace(/ \(még nem használható\)$/, '').replace(/ \+\d+$/, '').replace(/ \(öv\)$/, '').replace(/ ●$/, '').replace(/ \(\d+\)$/, '').trim();
/** The item a row stands for: { id, where: 'label' | 'value' } or null. */
const itemOf = (row) => {
  if (!row) return null;
  if (row.ring && RINGS[row.ring]) return { id: row.ring, where: 'label' }; // (W-55: the ring picker's rows)
  for (const where of ['value', 'label']) {
    const id = ID_BY_NAME.get(cleanName(row[where]));
    if (id) return { id, where };
  }
  return null;
};
const descOf = (row) => {
  if (row && row.desc) return row.desc; // (W-34g: the art-level rows' II / III lines)
  const it = itemOf(row);
  return it ? ITEM_TEXT[it.id] || '' : '';
};
const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
/** W-21c (K-40): the skill of a weapon class in the detail panel (the shield: the settings' parry / bash). */
const CLASS_SKILL = Object.freeze({ sword: 'stance', dagger: 'sideStep', mace: 'shieldBreaker', greatsword: 'kneeStrike', torch: 'flameSweep', staff: 'spells' });
function skillOfWeapon(w, mode = 'parry') {
  if (w.class === 'shield') {
    const key = mode === 'bash' ? 'bash' : 'parry';
    return { key, stam: key === 'bash' ? SHIELD_ROWS.bash?.stam : SHIELD_ROWS[w.size || 'small']?.parry?.stam };
  }
  const key = CLASS_SKILL[w.class];
  if (!key) return null;
  const row = key === 'spells' ? null : CLASSES[w.class]?.[key];
  return { key, stam: row?.stam ?? 0 };
}
/** W-21c (K-40): the attack rating with the hero's attributes now (AP × upgrade × the scaling; two-handed only: × 1.5 Erő). */
function ratingOf(w, state) {
  const up = state?.upgrades?.[w.id] ?? 0;
  const attrs = state?.attrs || { str: 10, dex: 10, wis: 10 };
  return w.ap * (1 + UPGRADE_STEP * up) * scalingOf(w, attrs, w.hands === '2h');
}
/** The detail panel's lines of an item: [kind, [[label, value] …]]. */
function detailOf(id, state) {
  const T = DETAIL_TEXT;
  const w = WEAPONS[id];
  if (w) {
    const kind = w.class === 'shield' ? T.shield : w.class === 'torch' ? T.torch : T.weapon;
    const up = state?.upgrades?.[id] ? ` +${state.upgrades[id]}` : '';
    const wis = w.scaling.wis ? ` · ${T.wis} ${w.scaling.wis}` : '';
    const rows = [[T.attack, `${w.ap}${up}`], [T.damage, String(Math.round(ratingOf(w, state)))], [T.scaling, `${T.str} ${w.scaling.str} · ${T.dex} ${w.scaling.dex}${wis}`], [T.req, `${T.str} ${w.req.str} · ${T.dex} ${w.req.dex}${w.req.wis ? ` · ${T.wis} ${w.req.wis}` : ''}`], [T.weight, `${fmt(w.weight)} kg`]];
    if (w.spell) rows.splice(2, 0, [T.spellPower, String(w.spell)]);
    if (w.stability) rows.splice(1, 0, [T.stability, String(w.stability)]);
    if (w.hands === '2h') rows.push([T.grip, T.twoHand]);
    if (w.breaksAfter) rows.push([T.wear, `${w.breaksAfter} ${T.blows}`]);
    // W-59: the infusion branch
    const inf = state ? infusionOf(state, id) : null;
    if (inf) rows.push([SMITH_TEXT.title, INFUSIONS[inf].hu]);
    // W-21c (K-40): the weapon skill (name · stamina)
    const sk = skillOfWeapon(w, state?.skillMode);
    if (sk) rows.push([T.skill, `${SKILL_TEXT.names[sk.key]}${sk.stam ? ` · ${sk.stam}` : ''}`]);
    return [kind, rows];
  }
  const a = ARMOUR[id];
  if (a) {
    const alv = state ? armourLevel(state, id) : 0; // W-59: the armour upgrade (+1 %-point per level)
    const rows = [[T.absorb, `${Math.round(a.absorb * 100) + alv} %${alv ? ` (+${alv})` : ''}`], [T.res, `${a.res.cold} / ${a.res.sleep} / ${a.res.fear}`], [T.weight, `${fmt(a.weight)} kg`]];
    // W-55: the piece's special effect, its set (worn / of) and the set's tiers
    if (a.fx) rows.push([ET.special, gearFxText(a.fx)]);
    const set = setOfPiece(id);
    if (set) {
      const st = state ? setsOf(state).find((x) => x.id === set.id) : null;
      rows.push([ET.set, `${set.hu} ${st ? st.worn.length : 0}/${set.pieces.length}`]);
      for (const t of Object.keys(set.bonus)) rows.push([ET.setTier(t), `${st && st.worn.length >= +t ? '✓ ' : ''}${gearFxText(set.bonus[t])}`]);
    }
    return [T.armour, rows];
  }
  // W-55: a ring — its effect
  const rg = RINGS[id];
  if (rg) return [ET.ringKind, [[ET.effect, gearFxText(rg.fx) || ET.noEffect]]];
  const it = ITEMS[id];
  if (it) {
    const rows = [];
    if (it.value) rows.push([T.value, String(it.value)]);
    return [T.kinds[it.kind] || T.item, rows];
  }
  return [T.item, []];
}

const CSS = `
#restmenu ul.grid { display: grid; grid-template-columns: repeat(4, 92px); gap: 8px; margin: 4px 0 6px; }
#restmenu ul.grid li { position: relative; display: block; width: 92px; height: 104px; box-sizing: border-box; padding: 6px 4px 0; text-align: center; border: 1px solid rgba(154, 132, 86, .45); border-left-width: 1px;
  background: radial-gradient(ellipse at 50% 34%, rgba(52, 46, 36, .7), rgba(9, 9, 11, .7) 70%); }
#restmenu ul.grid li .gi { display: block; width: 56px; height: 56px; margin: 0 auto 4px; color: var(--spc, #dccca0); }
#restmenu ul.grid li .gi .ic48 { width: 56px; height: 56px; filter: drop-shadow(0 0 4px color-mix(in srgb, var(--spc, #fff) 45%, transparent)); }
#restmenu ul.grid li .gn { display: block; font-size: 12px; line-height: 1.15; color: #d8cdb0; height: 28px; overflow: hidden; }
#restmenu ul.grid li.sel { border-color: #f0d48a; box-shadow: 0 0 10px rgba(240, 212, 138, .55); background: radial-gradient(ellipse at 50% 34%, rgba(90, 78, 52, .8), rgba(12, 12, 14, .8) 70%); }
#restmenu ul.grid li.off { opacity: .45; }
#restmenu ul.grid li .gk { position: absolute; left: 4px; top: 3px; font-size: 11px; color: #a89f88; }
#restmenu li .ui-ico.sp { color: var(--spc, #dccca0); }
#restdetail .ef { font-size: 13px; line-height: 1.35; color: #e0cf98; margin: 0 0 8px; }
#restmenu { position: fixed; left: 6vw; top: 15vh; z-index: 20; width: min(560px, 88vw); max-height: 78vh; overflow-y: auto; box-sizing: border-box; padding: 16px 20px 14px;
  background: #0b0c10e8; border: 1px solid #c9b88a66; color: #e6dcc4; font: 15px/1.4 Georgia, serif; }
#restmenu[hidden] { display: none; }
#restmenu h2 { margin: 0 0 2px; font-weight: normal; font-size: 21px; letter-spacing: .03em; color: #f0e2b8; }
#restmenu .sub { color: #b9ad8e; font-size: 13px; margin-bottom: 8px; }
#restmenu .info { color: #cfc6ad; font-size: 13px; margin: 6px 0 8px; white-space: pre-line; }
#restmenu ul { list-style: none; margin: 0; padding: 0; }
#restmenu li { display: flex; justify-content: space-between; gap: 14px; padding: 4px 8px; cursor: pointer; border-left: 2px solid transparent; }
#restmenu li .v { color: #b9ad8e; text-align: right; }
#restmenu li.sel { background: #c9b88a22; border-left-color: #e8d49a; color: #fff6dc; }
#restmenu li.off { color: #7d7666; cursor: default; }
#restmenu .hint { margin-top: 10px; color: #9c937c; font-size: 12px; }
#restmenu .msg { margin-top: 6px; min-height: 1.2em; color: #e8c27a; font-size: 13px; }
#restmenu.tt-under, #restdetail.tt-under { visibility: hidden; }
`;

const REASON_HU = {
  xp: 'Nincs elég tapasztalat.',
  max: 'Elérte a legmagasabb szintet.',
  material: 'Nincs elég anyag.',
  smithy: 'Ehhez kovácsműhely kell.',
  noWhetstone: 'Köszörűkő nélkül nem élezhető.',
  noUpgrade: 'Nem fejleszthető.',
  unknown: 'Ismeretlen fegyver.',
  none: 'Nincs kiválasztott pont.',
};

export function createRestMenu({ doc = document, prog, ctx }) {
  installTheme(doc); // W-21: the final look (src/ui/theme.js restyles #restmenu)
  if (!doc.getElementById('restmenu-css')) {
    const st = doc.createElement('style');
    st.id = 'restmenu-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.id = 'restmenu';
  root.hidden = true;
  doc.body.appendChild(root);
  // W-21b: the selected item's detail panel (icon, name, kind, numbers, description) beside the menu
  const detail = doc.createElement('div');
  detail.id = 'restdetail';
  detail.className = 'ui-detail';
  detail.hidden = true;
  doc.body.appendChild(detail);
  let detailId = null;

  const stack = []; // the page stack
  let cursor = 0;
  let fire = null;
  let openedAt = -1;
  let frameNow = 0;
  let msg = '';
  const raise = { vig: 0, end: 0, str: 0, dex: 0, wis: 0 };
  const rep = { dir: 0, held: 0 };
  const stats = { renders: 0, opens: 0 };
  const s = () => prog.state;
  const talentHolder = { tree: null, fire: null }; // W-34e: the tree view (built on its first open)
  const journalHolder = { view: null, fire: null }; // W-58: the journal view (built on its first open)
  const viewOf = () => stack[stack.length - 1]?.view || null;

  const go = (page) => {
    viewOf()?.hide(); // W-34e: leaving the tree page (or covering it) hides its view
    if (page === null) {
      stack.pop();
      if (!stack.length) return api.close();
    } else stack.push(page);
    cursor = 0;
    msg = '';
    draw();
  };
  const say = (t) => {
    msg = t || '';
  };

  // ------------------------------------------------------------------------------------------- pages
  function mainPage() {
    return {
      id: 'main',
      title: fire ? FIRES[fire]?.hu ?? LANTERNS[fire]?.hu ?? fire : 'Felszerelés', // (W-34c: a Shire lantern too)
      // W-21e (K-45): the "Jelenlegi cél" line under the numbers (the area's guidance, when there is one)
      info: () => [`Szint ${s().level} · Tapasztalat ${s().xp} · Kincs ${s().treasure}`, ...(ctx.guidance?.objectiveLine ? [ctx.guidance.objectiveLine()] : [])],
      rows: () => [
        { label: 'Szintlépés', value: `következő: ${levelCost(s().level)}`, ok: () => go(levelPage()) },
        { label: 'Fegyverfejlesztés', value: s().equip.belt.includes('whetstone') ? 'köszörűkő' : '', ok: () => go(upgradePage()) },
        { label: 'Felszerelés', value: '', ok: () => go(equipmentPage(prog, go)) },
        // W-34b: a Shire save has the ranger's invocations ("Fohászok") instead of the staff spells
        invocationRow({ prog, go, say }) || { label: 'Varázslatok', value: `${spellSlotsAt(s().attrs.wis)} hely`, ok: () => go(spellPage()) },
        // W-34e: the "Hét csillag" talent tree (Shire saves only)
        ...[talentRow({ prog, go, fire, doc, ctx, holder: talentHolder })].filter(Boolean),
        // W-58: the Wanderer's Journal — the oaths, the badges, the bestiary (Shire saves only)
        ...[journalRow({ prog, go, fire, doc, ctx, holder: journalHolder })].filter(Boolean),
        // W-62: the handbook — every hint that has come up, to read again (Shire saves only)
        ...[lessonsRow({ prog, go, ctx })].filter(Boolean),
        // W-34g: the weapon arts' levels I → III with tanulság (Shire saves only)
        ...[artLevelRow({ prog, go, say })].filter(Boolean),
        // W-21d: the art items — put on a weapon, raised +0 → +3 (Shire saves only)
        ...artItemRows({ prog, go, say, fire }),
        // W-74: the bow art RT starts while aiming — the pin shot or the double shot (once the elf master taught it)
        ...bowArtRows({ prog, go, say, ctx }),
        // W-34h: the campfire cooking and the stealth slot (Shire saves only)
        ...cookingRows({ prog, go, say }),
        // W-59: the smith — infusions, armour upgrades, the leather sleeves (Shire saves only)
        ...smithRows({ prog, go, say, fire }),
        { label: 'Várakozás', value: '', disabled: !prog.waitInfo(fire).ok, hint: prog.waitInfo(fire).reason, ok: () => go(waitPage()) },
        { label: 'Utazás', value: '', disabled: travelTargets().length === 0, hint: 'Nincs másik meggyújtott tűz.', ok: () => go(travelPage()) },
        ...campRows({ prog, go, say, fire }), // W-34c: Tábor + the lantern's upgrades (Shire saves only)
        { label: 'Felállás', value: '', ok: () => api.close() },
      ],
    };
  }

  function levelPage() {
    for (const k of Object.keys(raise)) raise[k] = 0;
    return {
      id: 'level',
      title: 'Szintlépés',
      info() {
        const st = s();
        const c = levelUpCost(st, raise);
        const now = derive(st);
        const after = derive({ ...st, attrs: plus(st.attrs, raise) });
        return [
          `Szint ${c.from} → ${c.to} · költség ${c.cost} / ${st.xp} tapasztalat`,
          `HP ${now.hpMax} → ${after.hpMax} · Stamina ${now.staminaMax} → ${after.staminaMax} · Teher ${now.capacity} → ${after.capacity}`,
        ];
      },
      rows() {
        const st = s();
        const rows = ATTRS.map((a) => ({
          label: a.hu,
          value: `${st.attrs[a.id]}${raise[a.id] ? ` → ${st.attrs[a.id] + raise[a.id]}` : ''}   ◂ ▸`,
          adjust: (d) => {
            const next = raise[a.id] + d;
            if (next < 0) return;
            if (d > 0 && levelUpCost(st, { ...raise, [a.id]: next }).cost > st.xp) return say(REASON_HU.xp);
            raise[a.id] = next;
            say('');
          },
          ok: () => {
            const next = raise[a.id] + 1;
            if (levelUpCost(st, { ...raise, [a.id]: next }).cost > st.xp) return say(REASON_HU.xp);
            raise[a.id] = next;
            say('');
          },
        }));
        const c = levelUpCost(st, raise);
        rows.push({
          label: 'Megerősítés',
          value: c.levels ? `${c.cost} tapasztalat` : '',
          disabled: !c.levels,
          ok: () => {
            const r = prog.levelUp({ ...raise });
            if (!r.ok) return say(REASON_HU[r.reason] || r.reason);
            for (const k of Object.keys(raise)) raise[k] = 0;
            say(`Szintet léptél: ${s().level}. szint.`);
          },
        });
        return rows;
      },
    };
  }

  function upgradePage() {
    return {
      id: 'upgrade',
      title: 'Fegyverfejlesztés',
      info: () => [`Kovácsvas ${s().items.smithIron ?? 0} · ősi kovácsmunka ${s().items.ancientWork ?? 0} · nyugathoni acélszilánk ${s().items.westernShard ?? 0}${s().campaign === 'shire' ? ` · ork-vas ${matHave(s(), 'orcIron')}` : ''}`, 'Köszörűkővel bármely tűznél +4-ig; tovább csak kovácsműhelyben.'],
      rows() {
        const rows = [];
        for (const id of s().owned) {
          const w = WEAPONS[id];
          if (!w || w.class === 'torch') continue;
          const u = prog.upgradeInfo(id);
          const cost = u.next ? `+${u.level} → +${u.next} · ${u.n} ${ITEMS[u.item]?.hu || u.item} (van: ${u.have})` : `+${u.level} (legfelső)`;
          rows.push({
            label: w.hu,
            value: cost,
            disabled: !u.ok,
            hint: u.ok ? '' : REASON_HU[u.reason],
            ok: () => {
              const r = prog.upgrade(id);
              say(r.ok ? `${w.hu}: +${r.level}` : REASON_HU[r.reason]);
            },
          });
        }
        return rows;
      },
    };
  }

  function spellPage() {
    return {
      id: 'spells',
      title: 'Varázslatok',
      info: () => [s().spellsKnown.length ? 'Válassz éneket a helyekre.' : 'Még nem tanultál varázslatot.'],
      rows() {
        const n = spellSlotsAt(s().attrs.wis);
        const rows = [];
        for (let i = 0; i < n; i++) {
          rows.push({
            label: `${i + 1}. hely`,
            value: spellName(s().equip.spells[i]) || '—', // (W-17d: the spell's name)
            spell: s().equip.spells[i] || null, // (W-21c: its icon and the detail panel)
            disabled: !s().spellsKnown.length,
            ok: () => go(spellPick(i)),
          });
        }
        return rows;
      },
    };
  }
  function spellPick(i) {
    return {
      id: `spell-${i}`,
      title: `${i + 1}. hely`,
      info: () => [],
      // (W-17d: the name, its Wisdom requirement and the song's "once per rest"; W-21c: an icon grid in the K-33 order,
      // the selected spell in the detail panel)
      grid: true,
      rows: () => [{ label: '(üres)', value: '', ok: () => (prog.equipSpell(i, null), go(null)) }, ...SPELL_IDS.filter((id) => s().spellsKnown.includes(id)).map((id) => ({ label: spellName(id), value: spellNote(id), spell: id, disabled: (s().attrs.wis ?? 10) < (SPELLS[id].wis ?? 0), ok: () => (prog.equipSpell(i, id), go(null)) }))],
    };
  }
  /** W-17d: a spell's Hungarian name (data/strings.hu.js SPELL_TEXT) and its row note. */
  function spellName(id) {
    return id ? SPELL_TEXT.names[id] || id : null;
  }
  function spellNote(id) {
    const r = SPELLS[id];
    if (!r) return '';
    const parts = [];
    if (r.wis) parts.push(`${SPELL_TEXT.menu.needWis} ${r.wis}`);
    if (r.uses != null) parts.push(SPELL_TEXT.menu.perRest);
    return parts.join(' · ');
  }

  function waitPage() {
    return {
      id: 'wait',
      title: 'Várakozás',
      info: () => [],
      rows: () => {
        const w = prog.waitInfo(fire);
        // W-42: an area may offer its own rows (the Shire's free cycle: "Várakozás reggelig" / "Várakozás estig")
        const opts = prog.waitOptions?.(fire);
        if (opts) return opts.map((x) => ({ label: x.label, value: '', disabled: !w.ok, hint: w.reason, ok: () => say(prog.wait(fire, x.id).ok ? x.done : w.reason) }));
        return [{ label: 'Várakozás hajnalig', value: '', disabled: !w.ok, hint: w.reason, ok: () => say(prog.wait(fire).ok ? 'Pirkad.' : w.reason) }];
      },
    };
  }

  const travelTargets = () => s().world.litFires.filter((id) => id !== fire && prog.entities.fires.has(id));
  function travelPage() {
    return {
      id: 'travel',
      title: 'Utazás',
      info: () => ['A meggyújtott tüzek között.'],
      rows: () => travelTargets().map((id) => ({ label: (FIRES[id] || LANTERNS[id])?.hu ?? id, value: '', ok: () => prog.travel(id) })), // (W-40b: the Shire's lanterns too)
    };
  }

  // ------------------------------------------------------------------------------------------- drawing
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let rowsNow = [];
  function draw() {
    const page = stack[stack.length - 1];
    if (!page) return;
    // W-34e: a page with a view (the talent tree) covers the menu
    root.classList.toggle('tt-under', !!page.view);
    detail.classList.toggle('tt-under', !!page.view);
    if (page.view) {
      if (!page.view.isOpen) page.view.show();
      rowsNow = [];
      return;
    }
    rowsNow = page.rows();
    if (cursor >= rowsNow.length) cursor = Math.max(0, rowsNow.length - 1);
    const info = page.info();
    const sel = rowsNow[cursor];
    const hint = sel?.disabled && sel.hint ? sel.hint : '';
    const cell = (r, where) => {
      // W-21c: a spell row's icon in its colour (the value cell of the slot list)
      if (r.spell && where === 'value') return `<span class="ui-ico sp" style="--spc:${SPELLS[r.spell]?.color || '#dccca0'}">${ICONS48[SPELLS[r.spell]?.icon] || ''}</span>${esc(r[where])}`;
      // W-34b: an invocation row's icon in its colour (the slot list: the value cell; the learning list: the label)
      if (r.inv && where === (r.invIn || 'value')) return `${invIconHtml(r.inv)}${esc(r[where])}`;
      // W-34g: an art-level row's icon (the label cell)
      if (r.skillIcon && where === 'label') return `<span class="ui-ico">${iconHtml(SKILL_ICON[r.skillIcon] || 'empty')}</span>${esc(r[where])}`;
      const it = itemOf(r);
      return it && it.where === where ? `<span class="ui-ico">${itemIcon(it.id)}</span>${esc(r[where])}` : esc(r[where]);
    };
    // W-21c (K-30): the spell pick page is an icon grid (the same rows, the same cursor)
    // (W-34b: an invocation tile — its icon key and colour from src/data/invocations.js)
    const tileColor = (r) => (r.spell ? SPELLS[r.spell]?.color || '#dccca0' : r.inv ? INVOCATIONS[r.inv]?.color || '#dccca0' : '#7d7666');
    const tileIcon = (r) => (r.spell ? ICONS48[SPELLS[r.spell]?.icon] || '' : r.inv ? invIconHtml(r.inv).replace(/^<span[^>]*>|<\/span>$/g, '') : ICONS48.empty);
    const tile = (r, i) => `<li data-i="${i}" class="${i === cursor ? 'sel' : ''}${r.disabled ? ' off' : ''}" style="--spc:${tileColor(r)}"><span class="gi">${tileIcon(r)}</span><span class="gn">${esc(r.label)}</span></li>`;
    const list = page.grid ? `<ul class="grid">${rowsNow.map(tile).join('')}</ul>` : `<ul>${rowsNow.map((r, i) => `<li data-i="${i}" class="${i === cursor ? 'sel' : ''}${r.disabled ? ' off' : ''}"><span>${cell(r, 'label')}</span><span class="v">${cell(r, 'value')}</span></li>`).join('')}</ul>`;
    root.innerHTML = `<h2>${esc(page.title)}</h2>${page.id === 'main' && fire ? '<div class="sub">Pihenés</div>' : ''}`
      + `<div class="info">${info.map(esc).join('\n')}</div>${list}`
      + `<div class="ui-desc">${sel?.descHtml ? sel.descHtml : esc(sel?.spell || sel?.inv ? '' : descOf(sel))}</div>` // (W-62: a hint's glyphs)
      + `<div class="msg">${esc(msg || hint)}</div><div class="hint">${menuHintHtml(ctx.input?.intent?.(0)?.family || 'kbm', rowsNow.some((r) => r.adjust) ? 'adjust' : 'list')}</div>`;
    if (sel?.spell) drawSpellDetail(sel.spell);
    else if (sel?.inv) drawInvDetail(sel.inv);
    else drawDetail(itemOf(sel)?.id || null);
    stats.renders++;
    // a long page (the equipment) scrolls: keep the chosen row in view
    root.querySelector('li.sel')?.scrollIntoView?.({ block: 'nearest' });
  }

  /** W-21c (K-30): a spell in the detail panel — the big icon in its colour, its kind, cost, Wisdom, damage, effect. */
  function drawSpellDetail(id) {
    const r = SPELLS[id];
    root.classList.toggle('has-detail', !!r);
    detail.hidden = !r;
    const key = `spell:${id}`;
    if (!r || key === detailId) return;
    detailId = key;
    const T = SPELL_TEXT.detail;
    const st = s();
    const staff = WEAPONS['wanderer-staff'];
    const dmg = r.MV > 0 ? spellDamage({ catalyst: staff, row: r, attrs: st.attrs, upgrade: st.upgrades?.['wanderer-staff'] ?? 0 }) : 0;
    const rows = [[T.cost, String(r.stam)], [T.wis, String(r.wis || '—')]];
    if (dmg > 0) rows.push([T.damage, String(Math.round(dmg))]);
    rows.push([T.rarity, RARITY_TEXT[r.rarity] || RARITY_TEXT.common]);
    detail.innerHTML = `<div class="art" style="color:${r.color || '#dccb9c'}">${ICONS48[r.icon] || ''}</div><div class="nm">${esc(spellName(id))}</div><div class="kd">${esc(SPELL_TEXT.roles[r.role] || '')}</div>`
      + `<div class="st">${rows.map(([l, v]) => `<span>${esc(l)}</span><b>${esc(v)}</b>`).join('')}</div><div class="ef">${esc(SPELL_TEXT.effects[id] || '')}</div><div class="ds">${esc(SPELL_TEXT.descriptions[id] || '')}</div>`;
  }

  /** W-34b: an invocation in the detail panel (its level, charges, stamina, Wisdom, effect; redrawn on every draw). */
  function drawInvDetail(id) {
    root.classList.add('has-detail');
    detail.hidden = false;
    detailId = `inv:${id}`;
    detail.innerHTML = invDetailHtml(id, s(), esc);
  }

  function drawDetail(id) {
    root.classList.toggle('has-detail', !!id);
    detail.hidden = !id;
    // (W-55: an armour piece's set line follows the worn pieces: redrawn when the worn set changes)
    const key = ARMOUR[id] ? `${id}|${s().equip.body}|${s().equip.head}|${s().equip.cloak}` : id;
    if (!id || key === detailId) return;
    detailId = key;
    const [kind, rows] = detailOf(id, s());
    const name = WEAPONS[id]?.hu || ARMOUR[id]?.hu || ITEMS[id]?.hu || RINGS[id]?.hu || id;
    detail.innerHTML = `<div class="art">${itemIcon(null, iconKeyFor(id))}</div><div class="nm">${esc(name)}</div><div class="kd">${esc(kind)}</div>`
      + `<div class="st">${rows.map(([l, v]) => `<span>${esc(l)}</span><b>${esc(v)}</b>`).join('')}</div><div class="ds">${esc(ITEM_TEXT[id] || '')}</div>`;
  }

  root.addEventListener('mousemove', (e) => {
    const li = e.target.closest?.('li');
    if (li && +li.dataset.i !== cursor) {
      cursor = +li.dataset.i;
      draw();
    }
  });
  root.addEventListener('click', (e) => {
    const li = e.target.closest?.('li');
    if (!li) return;
    cursor = +li.dataset.i;
    api.ok();
  });
  const onKey = (e) => {
    if (root.hidden || viewOf()) return; // (W-34e: the tree has its own keys)
    const k = e.code;
    if (k === 'ArrowUp') api.nav(-1);
    else if (k === 'ArrowDown') api.nav(1);
    else if (k === 'ArrowLeft') api.adjust(-1);
    else if (k === 'ArrowRight') api.adjust(1);
    else if (k === 'Enter' || k === 'NumpadEnter') api.ok();
    else if (k === 'Backspace') api.back();
    else return;
    e.preventDefault();
  };
  doc.defaultView?.addEventListener('keydown', onKey);

  const plus = (a, r) => {
    const o = { ...a };
    for (const k of Object.keys(r)) o[k] += r[k];
    return o;
  };

  const api = {
    root,
    stats,
    get isOpen() {
      return !root.hidden;
    },
    get page() {
      return stack[stack.length - 1]?.id ?? null;
    },
    get rows() {
      return rowsNow;
    },
    get cursor() {
      return cursor;
    },
    get message() {
      return msg;
    },
    get fire() {
      return fire;
    },
    /** W-34e: the talent tree view (null until its page was opened once). */
    get talentTree() {
      return talentHolder.tree;
    },
    /** W-58: the journal view (null until its page was opened once). */
    get journal() {
      return journalHolder.view;
    },
    /** Opens at a fire (`fire` id) or the equipment page alone (`fire` null, page 'equip'). */
    open({ fire: id = null, page = null } = {}) {
      fire = id;
      stack.length = 0;
      stack.push(mainPage());
      if (page === 'equip' || !id) stack.push(equipmentPage(prog, go));
      if (!id) stack.shift(); // alone: closing the equipment page closes the menu
      cursor = 0;
      msg = '';
      openedAt = frameNow;
      root.hidden = false;
      const f = ctx.actors?.hero?.fighter;
      if (f) f.controlLock = true;
      ctx.input?.releasePointerLock?.();
      stats.opens++;
      draw();
      ctx.bus.emit('restmenu:open', { fire: id });
    },
    close() {
      if (root.hidden) return;
      viewOf()?.hide(); // W-34e
      root.classList.remove('tt-under');
      detail.classList.remove('tt-under');
      root.hidden = true;
      detail.hidden = true;
      detailId = null;
      stack.length = 0;
      const f = ctx.actors?.hero?.fighter;
      if (f) f.controlLock = false;
      ctx.bus.emit('restmenu:close', { fire });
    },
    nav(d) {
      if (viewOf()) return viewOf().nav(d); // W-34e
      if (!rowsNow.length) return;
      cursor = (cursor + d + rowsNow.length) % rowsNow.length;
      draw();
    },
    adjust(d) {
      if (viewOf()) return viewOf().adjust(d); // W-34e
      const r = rowsNow[cursor];
      if (r?.adjust && !r.disabled) {
        r.adjust(d);
        draw();
      }
    },
    ok() {
      if (viewOf()) return viewOf().ok(); // W-34e
      const r = rowsNow[cursor];
      if (!r) return;
      if (r.disabled) {
        say(r.hint || '');
        draw();
        return;
      }
      r.ok?.();
      if (!root.hidden) draw();
    },
    back() {
      if (viewOf()) return void viewOf().back(); // W-34e: the view closes its dialog / zoom, else pops its page
      go(null);
    },
    /** The menu's frame step: the intent of player 0 (from progression.step). */
    step(it, frame) {
      frameNow = frame;
      if (!it || frame <= openedAt) return;
      if (viewOf()) return void viewOf().step(it, frame); // W-34e
      // W-55 (the user, 2026-11-23: everything fully playable with an Xbox controller): the pad's d-pad moves the
      // cursor too (up / down: the row, left / right: adjust — e.g. the ring swap), like the stick; its logical buttons
      // are the in-game ones (up = throwStone, down = itemNext, left / right = weaponLeft / weaponRight)
      const B = it.device === 'pad' ? it.btn || null : null;
      const dpY = B ? (B.throwStone?.down ? 1 : B.itemNext?.down || B.stealthArtHold?.down ? -1 : 0) : 0;
      const dpX = B ? (B.weaponRight?.down ? 1 : B.weaponLeft?.down ? -1 : 0) : 0;
      const y = Math.abs(it.move.y) > 0.6 ? it.move.y : dpY;
      const x = Math.abs(it.move.x) > 0.6 ? it.move.x : dpX;
      const dir = y > 0.6 ? -1 : y < -0.6 ? 1 : 0;
      const adj = x > 0.6 ? 1 : x < -0.6 ? -1 : 0;
      const key = dir * 10 + adj;
      if (key !== rep.dir) {
        rep.dir = key;
        rep.held = 0;
        if (dir) api.nav(dir);
        else if (adj) api.adjust(adj);
      } else if (key) {
        rep.held++;
        if (rep.held > 18 && rep.held % 6 === 0) {
          if (dir) api.nav(dir);
          else if (adj) api.adjust(adj);
        }
      }
      if (it.cmd.interact || it.cmd.jump) api.ok();
      else if (it.cmd.roll || it.cmd.pause) api.back();
      else if (it.cmd.equipment && api.page === 'equip' && !fire) api.close();
    },
    dispose() {
      talentHolder.tree?.dispose(); // W-34e
      journalHolder.view?.dispose(); // W-58
      doc.defaultView?.removeEventListener('keydown', onKey);
      root.remove();
      detail.remove();
    },
    equipInfo: () => equipInfo(prog),
  };
  return api;
}
