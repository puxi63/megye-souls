// The equipment and inventory pages (TERV 5.3, 5.4, 5.6 K-22, 8.5; K-23) of the rest menu (src/ui/rest-menu.js) —
// also opened alone with the equipment button (Tab / View: K-22 "tűznél és menüből cserélhető"). Page models only:
// rest-menu.js draws them. Strings are Hungarian (W-21 moves them into strings.hu.js).
//
// A page: { id, title, info() → [lines], rows() → [{ label, value, disabled, hint, ok(), adjust(d) }] }.
//
// W-55: the two ring slots ("Gyűrű 1 / 2": a locked slot shows how it opens; left / right on a ring row swaps the two
// rings — the gamepad's d-pad / stick, the keyboard's arrows), the ring picker (each ring's effect, the info line
// compares with the ring in the slot now), the armour sets' lines under the load (worn / of, the active bonus) and the
// gear's effect text (gearFxText — the talents' labels, TALENT_UI_TEXT.mods). Every step works with the pad: up / down
// moves, A picks, B goes back (src/ui/rest-menu.js step), the hint row shows the active device's glyphs.
import { ARMOUR, ARMOUR_SLOTS } from '../data/armour.js';
import { ITEMS } from '../data/items.js';
import { HANDS } from '../data/progression.js';
import { ARMOUR_SETS, RING_SLOTS, RINGS } from '../data/rings.js';
import { EQUIP_TEXT as ET, TALENT_UI_TEXT as UT } from '../data/strings.hu.js';
import { WEAPONS } from '../data/weapons.js';
import { hasRings, setOfPiece, setsOf } from '../progression/equipment.js';
import { MOD_DEFS } from '../progression/modifiers.js';

const nameOf = (id) => (id ? WEAPONS[id]?.hu || ARMOUR[id]?.hu || ITEMS[id]?.hu || RINGS[id]?.hu || id : '—');
const num = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/** W-55: one effect pair as text ("stamina-töltődés +6 %", "guggolva látnak ×0,9"); pending keys tagged. */
export function fxPairText([k, v]) {
  const [label, unit = '', factor = 1] = ET.labels[k] || UT.mods[k] || [k, ''];
  const d = MOD_DEFS[k];
  const tag = d?.pending ? ` ${ET.pendingTag}` : '';
  if (unit === 'flag') return `${label}${tag}`;
  if (d?.mode === 'mul' || unit === '×') return `${label} ×${num(v)}${tag}`;
  return `${label} ${v > 0 ? '+' : ''}${num(v * factor)}${unit}${tag}`;
}
/** W-55: an effect list as one line. */
export const gearFxText = (fx) => (fx && fx.length ? fx.map(fxPairText).join(', ') : '');

/** W-55: the set lines of the worn armour ("Készlet: Kósza 2/3 — guggolva látnak ×0,9"). */
export function setLines(s) {
  return setsOf(s).map((st) => {
    const set = ARMOUR_SETS[st.id];
    const fx = st.tiers.filter((t) => st.worn.length >= t).flatMap((t) => set.bonus[t]);
    const next = st.next ? ` · ${ET.setNext(st.next)} ${gearFxText(set.bonus[st.next])}` : '';
    return `${ET.setLine(st.hu, st.worn.length, st.of, gearFxText(fx))}${next}`;
  });
}
const pct = (x) => `${Math.round(x * 100)} %`;
const ROLL_HU = { light: 'könnyű', medium: 'közepes', heavy: 'nehéz', overloaded: 'túlterhelt' };
const TORCH_HU = { hand: 'kézben', belt: 'az övön (fél fény)', none: 'nincs' };

/** The summary lines of the hero's load and hands. */
export function equipInfo(prog) {
  const d = prog.derive();
  return [
    `Teher: ${d.load} / ${d.capacity} (${pct(d.loadRatio)}) — ${ROLL_HU[d.loadClass.roll] || d.loadClass.roll} gurulás`,
    `Jobb kéz: ${nameOf(d.right)}${d.upgrade ? ` +${d.upgrade}` : ''} · Bal kéz: ${nameOf(d.left)} · Fáklya: ${TORCH_HU[d.torch]}`,
    ...setLines(prog.state), // W-55
  ];
}

/** W-55: the ring rows of the equipment page (a Shire record): the open slots pick, a locked one tells how it opens. */
function ringRows(prog, go) {
  const s = prog.state;
  if (!hasRings(s) || !Array.isArray(s.equip.rings)) return [];
  const open = s.equip.ringSlots | 0;
  const rows = [];
  for (let i = 0; i < RING_SLOTS; i++) {
    if (i >= open) {
      rows.push({ label: ET.ring(i + 1), value: i ? ET.locked2 : ET.locked1, disabled: true, hint: i ? ET.lockedHint2 : ET.lockedHint1, ringSlot: i });
      continue;
    }
    const id = s.equip.rings[i];
    rows.push({
      label: ET.ring(i + 1),
      value: nameOf(id),
      ringSlot: i,
      ok: () => go(pickRingPage(prog, go, i)),
      // (both open: left / right swaps the two rings — the pad's d-pad / stick)
      adjust: open >= 2 && prog.swapRings ? () => prog.swapRings() : undefined,
    });
  }
  return rows;
}

/** W-55: the candidates of a ring slot: empty it, or an owned ring (its effect; the info line: the ring there now). */
export function pickRingPage(prog, go, i) {
  const s = prog.state;
  return {
    id: `pick-ring-${i}`,
    title: ET.ring(i + 1),
    info: () => {
      const cur = s.equip.rings[i];
      return [ET.now(cur ? nameOf(cur) : ET.empty, cur ? gearFxText(RINGS[cur].fx) : ''), ET.swapHint];
    },
    rows() {
      const rows = [{ label: ET.empty, value: '', ok: () => (prog.equipRing(i, null), go(null)) }];
      for (const id of s.owned) {
        const r = RINGS[id];
        if (!r) continue;
        const k = s.equip.rings.indexOf(id);
        const where = k >= 0 && k !== i ? ` (${ET.ring(k + 1)})` : k === i ? ' ●' : '';
        rows.push({ label: `${r.hu}${where}`, value: gearFxText(r.fx), ring: id, ok: () => (prog.equipRing(i, id), go(null)) });
      }
      return rows;
    },
  };
}

/** The equipment page: hand slots (the active one marked), armour, quick items. `go(page)` opens a sub-page. */
export function equipmentPage(prog, go) {
  const s = prog.state;
  return {
    id: 'equip',
    title: 'Felszerelés',
    info: () => equipInfo(prog),
    rows() {
      const rows = [];
      for (const hand of ['right', 'left']) {
        for (let i = 0; i < HANDS.slots; i++) {
          const id = s.equip[hand][i];
          const active = s.equip[`${hand}Idx`] === i;
          const up = id && s.upgrades[id] ? ` +${s.upgrades[id]}` : '';
          rows.push({
            label: `${hand === 'right' ? 'Jobb kéz' : 'Bal kéz'} ${i + 1}${active ? ' ●' : ''}`,
            value: `${nameOf(id)}${up}${id && !WEAPONS[id] ? ' (még nem használható)' : ''}`,
            ok: () => go(pickWeaponPage(prog, go, hand, i)),
            adjust: () => prog.selectHand(hand, i),
          });
        }
      }
      for (const sl of ARMOUR_SLOTS) {
        rows.push({ label: sl.hu, value: nameOf(s.equip[sl.id]), ok: () => go(pickArmourPage(prog, go, sl)) });
      }
      rows.push(...ringRows(prog, go)); // W-55
      for (let i = 0; i < s.equip.quick.length; i++) {
        const id = s.equip.quick[i];
        const active = s.equip.quickIdx === i;
        rows.push({ label: `Gyorstárgy ${i + 1}${active ? ' ●' : ''}`, value: id ? `${nameOf(id)} (${prog.state.items[id] ?? (id === 'flask' ? prog.derive().flask.charges : 0)})` : '—', ok: () => go(pickQuickPage(prog, go, i)) });
      }
      rows.push({ label: 'Tárgyak', value: '', ok: () => go(itemsPage(prog)) });
      return rows;
    },
  };
}

/** Candidates of a hand slot: make it the active one, empty it, or put an owned weapon of a fitting class in. */
export function pickWeaponPage(prog, go, hand, i) {
  const s = prog.state;
  return {
    id: `pick-${hand}-${i}`,
    title: `${hand === 'right' ? 'Jobb kéz' : 'Bal kéz'} ${i + 1}`,
    info: () => equipInfo(prog),
    rows() {
      const rows = [];
      const cur = s.equip[hand][i];
      if (cur && s.equip[`${hand}Idx`] !== i) rows.push({ label: 'Legyen ez az aktív', value: nameOf(cur), ok: () => (prog.selectHand(hand, i), go(null)) });
      rows.push({ label: '(üres)', value: '', ok: () => (prog.equipSlot(hand, i, null), go(null)) });
      for (const id of s.owned) {
        const w = WEAPONS[id];
        if (!w || !HANDS[hand].includes(w.class)) continue;
        const up = s.upgrades[id] ? ` +${s.upgrades[id]}` : '';
        const req = `Erő ${w.req.str} / Ügy. ${w.req.dex}${w.hands === '2h' ? ' · csak két kézzel' : ''} · ${w.weight} kg`;
        rows.push({ label: `${w.hu}${up}`, value: req, ok: () => (prog.equipSlot(hand, i, id), go(null)) });
      }
      return rows;
    },
  };
}

export function pickArmourPage(prog, go, sl) {
  const s = prog.state;
  return {
    id: `pick-${sl.id}`,
    title: sl.hu,
    info: () => equipInfo(prog),
    rows() {
      const rows = [{ label: '(üres)', value: '', ok: () => (prog.equipArmour(sl.id, null), go(null)) }];
      for (const id of s.owned) {
        const a = ARMOUR[id];
        if (!a || a.slot !== sl.id) continue;
        // (W-55: its set and its special effect)
        const set = setOfPiece(id);
        const extra = `${set ? ` · ${ET.set}: ${set.hu}` : ''}${a.fx ? ` · ${gearFxText(a.fx)}` : ''}`;
        rows.push({ label: a.hu, value: `${a.weight} kg · elnyelés ${pct(a.absorb)} · hideg ${a.res.cold} / álom ${a.res.sleep} / félelem ${a.res.fear}${extra}`, ok: () => (prog.equipArmour(sl.id, id), go(null)) });
      }
      return rows;
    },
  };
}

export function pickQuickPage(prog, go, i) {
  return {
    id: `pick-quick-${i}`,
    title: `Gyorstárgy ${i + 1}`,
    info: () => [],
    rows() {
      const rows = [{ label: '(üres)', value: '', ok: () => (prog.equipQuick(i, null), go(null)) }];
      for (const id of prog.quickItems) rows.push({ label: ITEMS[id].hu, value: `${id === 'flask' ? prog.derive().flask.charges : prog.state.items[id] ?? 0} db`, ok: () => (prog.equipQuick(i, id), go(null)) });
      return rows;
    },
  };
}

/** The item list (counts, belt tools, materials; treasure is the kincs counter). */
export function itemsPage(prog) {
  const s = prog.state;
  return {
    id: 'items',
    title: 'Tárgyak',
    info: () => [`Kincs: ${s.treasure} · Tapasztalat: ${s.xp}`],
    rows() {
      const d = prog.derive();
      const rows = [{ label: ITEMS.flask.hu, value: `${d.flask.charges} töltet · ${pct(d.flask.heal)}`, disabled: true }];
      for (const it of Object.values(ITEMS)) {
        if (it.key && (s.items[it.key] ?? 0) > 0) rows.push({ label: it.hu, value: `${s.items[it.key]}`, disabled: true });
      }
      // owned gear not in a slot (W-19b: a dropped shield / sword shows up here and in the hand-slot pickers)
      const worn = new Set([...s.equip.right, ...s.equip.left, s.equip.body, s.equip.head, s.equip.cloak, ...(s.equip.rings || []).slice(0, s.equip.ringSlots | 0)]);
      for (const id of s.owned) {
        if (worn.has(id) || !(WEAPONS[id] || ARMOUR[id] || RINGS[id])) continue;
        rows.push({ label: nameOf(id), value: 'nincs felszerelve', disabled: true });
      }
      for (const b of s.equip.belt) rows.push({ label: `${ITEMS[b]?.hu || b} (öv)`, value: b === 'tinderbox' ? `${s.items.tinder} töltet` : '', disabled: true });
      return rows;
    },
  };
}
