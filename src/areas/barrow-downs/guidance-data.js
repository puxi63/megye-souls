// W-21e — the pure data and rules of the Barrow-downs guidance (K-45, K-47): the objectives and their order, the
// waymark runs, the ranger marks, the crow spots, and where a fire's rays aim. No three.js, no DOM: node QA
// (qa/ui/w21e.mjs) imports it; guidance.js builds the scene from it.

/** Where a fire's rays aim along a route: this far ahead of the fire (m), if the fire is within pathMax m of it. */
export const GUIDE = Object.freeze({ guideAt: 15, pathMax: 45 });

/**
 * The objectives in story order (TERV 3.3 main route): `target` the map point the fire rays lead to, `path` the
 * area.json route the rays follow (reversed when `back`), null: straight at the target.
 */
export const OBJECTIVES = Object.freeze({
  fire2: Object.freeze({ id: 'fire2', target: Object.freeze([330, 345]), path: 'points', back: false }),
  barrow: Object.freeze({ id: 'barrow', target: Object.freeze([254, 432]), path: 'west', back: false }),
  dawn: Object.freeze({ id: 'dawn', target: Object.freeze([300, 432]), path: null, back: false }),
  gate: Object.freeze({ id: 'gate', target: Object.freeze([380, 477.5]), path: null, back: false }),
  tom: Object.freeze({ id: 'tom', target: Object.freeze([80.3, 45]), path: 'points', back: true }),
  free: Object.freeze({ id: 'free', target: null, path: null, back: false }),
});

/** The current objective of a save state (pure: the progression flags only). */
export function objectiveOf(state) {
  const W = state?.world || {};
  const F = W.flags || {};
  const lit = W.litFires || [];
  const seen = (id) => lit.includes(id) || (W.visitedFires || []).includes(id);
  if (!seen('fire-2')) return OBJECTIVES.fire2;
  if (!F.bossBanished) return OBJECTIVES.barrow;
  if (!lit.includes('fire-3')) return OBJECTIVES.dawn;
  if (!W.shortcuts?.roadGate) return OBJECTIVES.gate;
  if (!(state.spellsKnown || []).includes('bombadil-song')) return OBJECTIVES.tom;
  return OBJECTIVES.free;
}

/**
 * W-63: the main quest's current objective for a map / minimap marker (map x, y; world X = x, Z = -y), or null once
 * the story's route is done (free roaming). The id is the objective's.
 */
export function mainObjectiveOf(state) {
  const o = objectiveOf(state);
  return o.target ? { id: o.id, at: [o.target[0], o.target[1]] } : null;
}

/** Where the waymark cairns stand: along a route every `every` m from `from` to `to` m, `side` m off the track. */
export const WAYMARK_RUNS = Object.freeze([
  Object.freeze({ path: 'points', from: 60, to: 420, every: 46, side: 3.2 }),
  Object.freeze({ path: 'west', from: 40, to: 310, every: 54, side: 3.2 }),
]);
/** Single waymarks (map x, y): the road gate's inner side (TERV 3.2 Z17). */
export const WAYMARK_EXTRA = Object.freeze([Object.freeze([386.5, 471.5])]);

/**
 * K-47: the ranger marks. Read like the field cards (features.js: E / Y within radius, 1.4 m of `h` or the ground).
 * `secret` names the state.world.secrets flag — the mark stays after it (a ranger's note does not vanish).
 * The texts hint, never say the solution [értelmezés].
 */
export const HINT_MARKS = Object.freeze([
  Object.freeze({
    id: 'w21e-mark-t1', secret: 't1', at: Object.freeze([460.9, 214.1]), h: 35.1, radius: 1.5, stone: Object.freeze([460.5, 213.7]),
    prompt: 'Kósza-rovás', title: 'Kósza-rovás',
    text: 'Három rövid bevágás egy kövön, egymás alatt, mintha valaki számolt volna. A kiálló kőlap tövében friss a por, és a fal ott nem olyan hideg, mint másutt.',
  }),
  Object.freeze({
    id: 'w21e-mark-t3', secret: 't3', at: Object.freeze([169.4, 383.2]), radius: 1.7, stone: Object.freeze([169.9, 383.8]),
    prompt: 'Kósza-rovás', title: 'Kósza-rovás',
    text: 'Egy alacsony ív, alatta egy vízszintes vonal — a kószák jele egy régi átjáróra. A völgy fala tövéből hűvös huzat szökik, mintha a domb lélegezne.',
  }),
  Object.freeze({
    id: 'w21e-mark-t2', secret: 't2', at: Object.freeze([425.6, 472.6]), radius: 1.7, stone: Object.freeze([425.2, 473.2]),
    prompt: 'Kósza-rovás', title: 'Kósza-rovás',
    text: 'Egy nagy kör, benne apró pontok, mellette lefelé mutató jel. A kis halom zárókövét semmilyen erő nem mozdítja — talán nem is innen nyílik.',
  }),
]);

/** K-47: the hidden K-20 spots the crows circle over until their loot (placedLoot id) is taken. */
export const CROW_SPOTS = Object.freeze([
  Object.freeze({ loot: 'k20-ledge', at: Object.freeze([312.3, 454.5]), h: 59, n: 3 }),
  Object.freeze({ loot: 'k20-outcrop', at: Object.freeze([500.1, 404.6]), h: 60.4, n: 3 }),
  Object.freeze({ loot: 'k20-stone', at: Object.freeze([395.5, 181.6]), h: null, n: 2 }),
]);

/** The point the rays of a fire at (x, y) aim at: the route `guideAt` m ahead, else the target itself. */
export function guidePoint(obj, x, y, routes) {
  if (!obj?.target) return null;
  let pts = !obj.path ? null : obj.path === 'points' ? routes?.points : routes?.[obj.path]?.points;
  if (pts && obj.back) pts = pts.slice().reverse();
  if (pts && pts.length > 1) {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - x, pts[i][1] - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (bd <= GUIDE.pathMax) {
      for (let j = best; j < pts.length; j++) if (Math.hypot(pts[j][0] - x, pts[j][1] - y) >= GUIDE.guideAt) return [pts[j][0], pts[j][1]];
    }
  }
  return [obj.target[0], obj.target[1]];
}

