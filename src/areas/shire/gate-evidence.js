// W-73: the Shire's gate crossings K3 … BOSS (and the optional K2+ / K4+) from the save's own evidence. W-60 (Rivendell)
// found that only K1 (prologue.js) and K2 (bywater.js) called crossGate in the Shire: the crossing xp of K3–K6
// (150 + 175 + 200 + 225) and the TERV-2b 5.5 ancient smith-work of K6 / BOSS were never granted.
//
// Every gate is crossed at its real trigger — the record its own module writes at that moment (the campaign looks every
// 30 frames, so the banner follows within half a second) — and an old save already past a gate gets it once on its
// next load. Idempotent: progression/gates.js crossGate grants once per save (roguelite.gates[id].crossed).
//
//   K2+   the drover boss defeated for good                   (roguelite.minis['drover-boss'].defeated)
//   K3    M07: the road Rider passed the hidden hero, or he was driven off / defeated there, or Woody End reached
//         (greenhill.hid / greenhill.rider / woodyend.reached)
//   K4    M08: the Rider turned back by the elves' song, the elves met (woodyend.scene 'met' | 'words', flags.gildorMet)
//   K4+   the white pack leader defeated for good             (roguelite.minis['wolf-white-leader'].defeated)
//   K5    M09: the toll bridge passed — the toll paid or the tollman defeated (stock.toll 'paid' | 'done', the mini)
//   K6    M11–M12: the causeway Rider's passes over (causeway.rider4), or the ferry's yard reached (ferry.intro), or
//         the ferry fight decided
//   BOSS  the ferry's Rider withdrawn or defeated (ferry.fate, crossing.freed), or — the Rider fell earlier, in M07 /
//         on the causeway — the hero on the causeway (causeway.reached) / at the river
//
// A later main gate's evidence implies the earlier main ones of K3 … BOSS (the hero is past them: an old save, a way
// round); the optional gates only by their own evidence. K1 / K2 keep their own triggers. Pure (node QA).
import { GATE_BY_ID } from '../../data/gates.js';
import { advanceGate, crossGate } from '../../progression/gates.js';

const obj = (o) => (o && typeof o === 'object' ? o : {});
const miniDown = (s, id) => !!s?.roguelite?.minis?.[id]?.defeated;

/** The main gates wired here, in route order. */
export const SHIRE_MAIN = Object.freeze(['k3', 'k4', 'k5', 'k6', 'boss']);

/** gate id → (state, world.shire) → the gate's own evidence. */
export const SHIRE_GATE_EVIDENCE = Object.freeze({
  k2p: (s) => miniDown(s, 'drover-boss'),
  k3: (s, W) => {
    const G = obj(W.greenhill);
    return !!G.hid || G.rider === 'driven' || G.rider === 'defeated' || !!obj(W.woodyend).reached;
  },
  k4: (s, W) => {
    const G = obj(W.woodyend);
    return G.scene === 'met' || G.scene === 'words' || !!s?.world?.flags?.gildorMet;
  },
  k4p: (s) => miniDown(s, 'wolf-white-leader'),
  k5: (s, W) => {
    const t = obj(W.stock).toll;
    return t === 'paid' || t === 'done' || miniDown(s, 'tollman');
  },
  k6: (s, W) => obj(W.causeway).rider4 != null || !!obj(W.ferry).intro || !!obj(W.ferry).fate || !!obj(W.crossing).freed,
  boss: (s, W) => {
    const F = obj(W.ferry);
    const C = obj(W.crossing);
    if (F.fate === 'retreated' || F.fate === 'defeated' || C.freed) return true;
    return !!s?.world?.shireRiderDefeated && (!!obj(W.causeway).reached || !!F.intro || !!C.tm5 || (C.crossings | 0) > 0);
  },
});

/** The Shire gates whose crossing is due by the save's evidence (crossed or not). */
export function shireGatesDue(s) {
  const W = obj(s?.world?.shire);
  const due = new Set();
  for (const [id, f] of Object.entries(SHIRE_GATE_EVIDENCE)) if (f(s, W)) due.add(id);
  // a later main gate passed → the earlier main ones are behind the hero too
  let last = -1;
  SHIRE_MAIN.forEach((id, i) => {
    if (due.has(id)) last = i;
  });
  for (let i = 0; i < last; i++) due.add(SHIRE_MAIN[i]);
  return [...Object.keys(SHIRE_GATE_EVIDENCE)].filter((id) => due.has(id)); // (the route order)
}

/**
 * Crosses every due, not yet crossed Shire gate (crossGate: the xp and the smith-work once) and moves the current gate
 * on past the crossed ones. Returns [{ id, code, xp, smith }] of the gates crossed NOW (empty: nothing new).
 */
export function catchUpShireGates(s) {
  if (!s || !s.roguelite) return [];
  const out = [];
  for (const id of shireGatesDue(s)) {
    if (s.roguelite.gates?.[id]?.crossed) continue;
    const c = crossGate(s, id);
    if (c.first) out.push({ id, code: GATE_BY_ID[id].code, xp: c.xp, smith: c.smith });
  }
  if (out.length) advanceGate(s);
  return out;
}

/** The gate banner of one or more crossings: "Kapu K3 átlépve · +150 tapasztalat" (no "+0 tapasztalat"). */
export function crossBanner(list) {
  if (!list?.length) return '';
  const xp = list.reduce((a, c) => a + (c.xp | 0), 0);
  const smith = list.reduce((a, c) => a + (c.smith | 0), 0);
  const head = list.length === 1 ? `Kapu ${list[0].code} átlépve` : `Kapuk átlépve: ${list.map((c) => c.code).join(', ')}`;
  return `${head}${xp ? ` · +${xp} tapasztalat` : ''}${smith ? ` · +${smith} ősi kovácsmunka` : ''}`;
}
