// W-53: the Rivendell hub's rules on a save record — pure (no DOM, no three; the node QA runs them). What a talk with
// an NPC gives (once each), the day that passes with a rest at TV-5, the miruvor's doses, the parry practice of VO1,
// Glóin's sale, Gildor's song in the library. The area (area.js / npcs.js) shows the cards and the toasts.
//
// SAVE (additive, optional; no version bump): state.world.rivendell = newHubWorld() (data.js) — reached, day, talked,
// gifts, seen, yard, exchanged; world.flags.rivendellElrond / rivendellGildorSong / rivendellElfMaster (the talent gates
// of src/data/talents.js), world.flags.bilboNotes; items.miruvor; owned / equip as the gifts make them.
import { LATE_DAY, MIRUVOR, NPC_BY_ID, SAVE_KEY, YARD_RULE, GLOIN_SALE, LINES, newHubWorld } from './data.js';
import { openRingSlot } from '../../progression/equipment.js';
import { chargeMax, grantSource, invOf } from '../../progression/invocations.js';
import { giveLoot } from '../../progression/state.js';
import { talentMods } from '../../progression/talents.js';

/** The hub's block of a record (made / filled — additive). */
export function hubOf(s) {
  const w = s.world || (s.world = {});
  const H = w[SAVE_KEY] && typeof w[SAVE_KEY] === 'object' ? w[SAVE_KEY] : (w[SAVE_KEY] = newHubWorld());
  const fresh = newHubWorld();
  for (const [k, v] of Object.entries(fresh)) if (!(k in H) || (typeof v === 'object' && (typeof H[k] !== 'object' || H[k] === null))) H[k] = v;
  if (!Number.isFinite(H.day)) H.day = fresh.day;
  return H;
}
const flagsOf = (s) => s.world.flags || (s.world.flags = {});

/** Is the NPC in the hub now (Gandalf and Glóin from okt. 24.)? */
export const present = (npc, H) => !(npc.day && (H.day | 0) < npc.day);

/** The miruvor's full count (TERV-2 8.5: 3; TU-14 "Bőkezű kulacs" +1 — talents.js `miruvor`). */
export function miruvorMax(s) {
  let extra = 0;
  try {
    extra = talentMods(s)?.miruvor | 0;
  } catch {
    extra = 0;
  }
  return MIRUVOR.doses + extra;
}
/** Fills the miruvor (Rivendell: at TV-5) — only after Elrond gave it. Returns the doses added. */
export function refillMiruvor(s) {
  const H = hubOf(s);
  if (!H.gifts.miruvor) return 0;
  const want = miruvorMax(s);
  const have = Math.max(0, s.items.miruvor ?? 0);
  if (have >= want) return 0;
  s.items.miruvor = want;
  return want - have;
}

/** A rest at TV-5: a night passes [értelmezés]; the miruvor is filled. { day, refill, arrived: [npc ids new today] }. */
export function restDay(s) {
  const H = hubOf(s);
  const before = H.day | 0;
  H.day = before + 1;
  const arrived = Object.values(NPC_BY_ID).filter((n) => n.day && before < n.day && H.day >= n.day).map((n) => n.id);
  return { day: H.day, refill: refillMiruvor(s), arrived };
}

function give(s, id, out, line = null) {
  const r = giveLoot(s, { id, n: 1 });
  if (r.ok) out.push(line || r.hu);
  return r.ok;
}
/** Opens an invocation at level I with its charges and an empty slot (the Woody End way, W-40d) — the master flag too. */
function openInvocation(s, id, master = false) {
  const fresh = grantSource(s, id, { master });
  const b = invOf(s);
  if (!b) return fresh;
  if (!(b.known[id] >= 1)) {
    b.known[id] = 1;
    b.charges[id] = chargeMax(s, id, 1);
    if (!b.slots.includes(id)) {
      const k = b.slots.indexOf(null);
      if (k >= 0) b.slots[k] = id;
    }
    return true;
  }
  return fresh;
}

/**
 * A talk with an NPC: its effects (each gift once). `road` = world.rivendellRoad (the Ford's outcome) or null.
 * Returns { card (the CARDS key), lines (the gifts' toasts), changed (save + re-bind the hero) }.
 */
export function talk(s, id, { road = null } = {}) {
  const H = hubOf(s);
  const npc = NPC_BY_ID[id];
  const out = [];
  if (!npc || !present(npc, H)) return { card: null, lines: out, changed: false };
  H.talked[id] = (H.talked[id] | 0) + 1;
  const G = H.gifts;
  const F = flagsOf(s);
  if (id === 'elrond' && !G.elrond) {
    // TERV-2 8.1 / 8.3 / 8.4 / 8.5, 1.5: the refuge's gifts — the cloak, the miruvor, the 2nd ring slot, the moonstone
    // ring (after the Ford), Völgyzugoly fénye (Elrond is the invocations' III master: TERV-2b 3.1)
    G.elrond = true;
    give(s, 'rivendell-cloak', out, LINES.gotCloak);
    G.miruvor = true;
    s.items.miruvor = Math.max(s.items.miruvor ?? 0, miruvorMax(s));
    out.push(LINES.gotMiruvor(s.items.miruvor));
    if (openRingSlot(s, 2)) out.push(LINES.gotRingSlot);
    give(s, 'moonstone-ring', out, LINES.gotMoonstone);
    if (openInvocation(s, 'invElvenLight', true)) out.push(LINES.gotLight);
    F.rivendellElrond = true;
  } else if (id === 'bilbo' && !G.bilbo) {
    // TERV-2 8.1: the cloak given back → Bilbo's notes (a card, the journal flag) and a little copper ring (W-55 data)
    const k = s.owned.indexOf('bilbo-cloak');
    if (k >= 0) {
      s.owned.splice(k, 1);
      if (s.equip?.cloak === 'bilbo-cloak') s.equip.cloak = s.owned.includes('grey-hooded-cloak') ? 'grey-hooded-cloak' : null;
      G.bilbo = true;
      F.bilboNotes = true;
      give(s, 'bilbo-key-ring', out);
      out.unshift(LINES.bilboTook);
    } else out.push(LINES.bilboNoCloak);
  } else if (id === 'glorfindel' && !G.glorfindel) {
    // TERV-2 8.2 / 10.3: the elven short bow when both Riders were driven into the water (road.flood.bow)
    if (road?.flood?.bow) {
      G.glorfindel = true;
      if (give(s, 'elven-short-bow', out, LINES.gotBow)) out.push(LINES.noBowYet);
    } else if (road?.flood?.done) {
      G.glorfindel = true;
      out.push(LINES.noBow);
    }
  } else if (id === 'gloin' && !G.gloin) {
    G.gloin = true; // TERV-2b 5.2: the dwarf helm (Glóin) — W-59's data, placed here
    give(s, 'dwarf-helm', out, LINES.gotHelm);
  }
  return { card: npc.card, lines: out, changed: true };
}

/** Glóin's dwarf mail (TERV-2 8.3 "vétel"; W-60: for treasure). { ok, reason: 'absent' | 'owned' | 'treasure' }. */
export function gloinSaleInfo(s) {
  const H = hubOf(s);
  if (!present(NPC_BY_ID.gloin, H)) return { ok: false, reason: 'absent', price: GLOIN_SALE.price };
  if (s.owned.includes(GLOIN_SALE.id)) return { ok: false, reason: 'owned', price: GLOIN_SALE.price };
  if ((s.treasure ?? 0) < GLOIN_SALE.price) return { ok: false, reason: 'treasure', price: GLOIN_SALE.price };
  return { ok: true, reason: null, price: GLOIN_SALE.price };
}
export function buyFromGloin(s) {
  const u = gloinSaleInfo(s);
  if (!u.ok) return u;
  const r = giveLoot(s, { id: GLOIN_SALE.id, n: 1 });
  if (!r.ok) return { ...u, ok: false, reason: 'owned' };
  s.treasure -= u.price;
  return u;
}

/** Gildor's song in the library (TERV-2b 2.1 gate gildorSong: TU-15). True if new. */
export function hearGildorSong(s) {
  const F = flagsOf(s);
  if (F.rivendellGildorSong) return false;
  F.rivendellGildorSong = true;
  return true;
}

/**
 * VO1: one good parry in the master's practice. The first YARD_RULE.parries → the elven-woven shirt and the master's
 * flag (TERV-2b 2.1 elfMaster: IJ-15). Returns { n, done, reward: [lines] }.
 */
export function yardParry(s) {
  const H = hubOf(s);
  const Y = H.yard;
  if (Y.done) return { n: Y.parries, done: true, reward: [] };
  Y.parries = (Y.parries | 0) + 1;
  const reward = [];
  if (Y.parries >= YARD_RULE.parries) {
    Y.done = true;
    flagsOf(s).rivendellElfMaster = true;
    give(s, 'elven-shirt', reward, LINES.shirt);
    reward.push(LINES.parryDone);
  }
  return { n: Y.parries, done: Y.done, reward };
}
