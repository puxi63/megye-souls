// Power gates at play (TERV-2b 1.4, 1.7/3; W-34c): the danger colour of a name bar, the perseverance bonus of a gate,
// crossing a gate. Pure functions over the save state (src/progression/roguelite.js block); no DOM, no three.
//
//   targetOf(gateId)            → the gate's target level (the lower bound) or null
//   dangerOf(gateId, level)     → { key, color, hu, diff, target } — white ≤ 0, yellow +1…+3, orange +4…+6, red ≥ +7
//   dangerByDiff(diff)          → the band of a difference
//   setGate(s, gateId)          the gate the hero is working on (a zone entered)
//   perseveranceOf(s, gateId)   → 0 … 0.25 (0 when switched off)
//   faintAt(s, gateId)          counts a faint at a gate (death.js calls it)
//   crossGate(s, gateId)        → { first, xp, smith } — the crossing xp (+ ancient work) once, the faints reset
//   nextGate(gateId)            → the next non-optional gate of the same campaign (the waymark L-3)
//   advanceGate(s)              W-73: the current gate moved past the crossed ones (the next main gate of its campaign)
import { DANGER, GATE_BY_ID, GATES, ROGUELITE } from '../data/gates.js';
import { rl } from './roguelite.js';

export function targetOf(gateId) {
  const g = GATE_BY_ID[gateId];
  return g ? g.target[0] : null;
}

export function dangerByDiff(diff) {
  for (const d of DANGER) if (diff <= d.max) return d;
  return DANGER[DANGER.length - 1];
}

/** The name-bar band of an enemy of `gateId` for a hero of `level`. Unknown gate → white (no information). */
export function dangerOf(gateId, level) {
  const t = targetOf(gateId);
  if (t == null) return { ...DANGER[0], diff: 0, target: null };
  const diff = t - level;
  return { ...dangerByDiff(diff), diff, target: t };
}

const gateRec = (s, id) => {
  const r = rl(s);
  if (!r.gates[id]) r.gates[id] = { faints: 0, crossed: false };
  return r.gates[id];
};

export function setGate(s, gateId) {
  if (!GATE_BY_ID[gateId]) return false;
  rl(s).gate = gateId;
  gateRec(s, gateId);
  return true;
}

/** Kitartás-jutalom: +5 % per faint at this gate, at most +25 %; 0 once crossed or when switched off. */
export function perseveranceOf(s, gateId = rl(s).gate) {
  const r = rl(s);
  if (!r.perseverance || !gateId) return 0;
  const g = r.gates[gateId];
  if (!g || g.crossed) return 0;
  const P = ROGUELITE.perseverance;
  return Math.min(P.max, P.perFaint * g.faints);
}

export function faintAt(s, gateId) {
  if (!gateId || !GATE_BY_ID[gateId]) return 0;
  const g = gateRec(s, gateId);
  if (g.crossed) return g.faints;
  g.faints++;
  return g.faints;
}

/**
 * Crossing a gate: the crossing xp and the gate's ancient smith-work once (TERV-2b 5.5 "+100 … +300 tap., 1 ősi
 * kovácsmunka a K6-tól"; W-60 data/gates.js crossSmith), the perseverance reset.
 */
export function crossGate(s, gateId) {
  const def = GATE_BY_ID[gateId];
  if (!def) return { first: false, xp: 0, smith: 0 };
  const g = gateRec(s, gateId);
  if (g.crossed) return { first: false, xp: 0, smith: 0 };
  g.crossed = true;
  g.faints = 0;
  const xp = def.crossXp || 0;
  s.xp += xp;
  s.stats.xpGained += xp;
  const smith = def.crossSmith || 0;
  if (smith > 0 && s.items) s.items.ancientWork = (s.items.ancientWork | 0) + smith; // (the items counter, as the set-piece's reward)
  return { first: true, xp, smith };
}

export function nextGate(gateId) {
  const i = GATES.findIndex((g) => g.id === gateId);
  if (i < 0) return null;
  const c = GATES[i].campaign;
  for (let k = i + 1; k < GATES.length; k++) if (!GATES[k].optional && GATES[k].campaign === c) return GATES[k];
  return null;
}

/**
 * W-73: the current gate (the faints, the perseverance, the L-3 waymark) moved on while it is crossed — to the next
 * main gate of its campaign (the road did this in its own `advance`; the Shire stayed on K1). Returns the gate id.
 */
export function advanceGate(s) {
  const r = rl(s);
  let id = r.gate;
  for (let n = 0; id && r.gates[id]?.crossed && n < GATES.length; n++) {
    const g = nextGate(id);
    if (!g) break;
    id = g.id;
  }
  if (id && id !== r.gate) setGate(s, id);
  return r.gate;
}
