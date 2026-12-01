// W-40e: the Shire's fifth part, M10 — the Marish (Mocsárvidék [ellenőrizendő]): the dykes and the wet ditches (the
// terrain: tools/shire/gen-stock.mjs), the wet ground's slow (TERV-2 3.3 M10 "lassít 40 %" — the hero in a ditch's or
// the brook's water walks × 0.6; the TU-7 talent `noWaterSlow` cancels it: W-34h's pending modifier, live now), RM-5
// the sluice footway over the brook (its gate opens only from the farm's side: Stock ↔ the farm), MT-6 the sunk punt
// (2 lamp oil, the amber silver ring), the stuck cart's lines (its band is the director's: population.js M10-d1 / n3).
// The reed beds hide (kit-shire `cover: 'reeds'`, W-34a). TERV-2 3.3 M10, 3.4 RM-5, 3.7 MT-6, 3.8, 4.2 the M10 row.
// SAVE (additive, no version bump): state.world.shire.marish = newMarish(); the ring through state.js giveLoot.
import * as S from '../../progression/state.js';
import { CART, ditchAt, LINES5, MT6, newMarish, polyline, PROMPTS5, RM5, TOLL, WET, BROOK, ZONE_RECTS, inRect } from './stock-data.js';
import { boxCollider, boxesMesh, createInteractions, frameOf, pieceMesh, pushBox } from './marish-lib.js';

export async function createMarish(ctx, o) {
  const { scene, kit, hero, campaign, text, groundY, mapGround, toWorld, yawOfHeading, phys } = o;
  const state = campaign.state;
  const W = state.world.shire;
  const G = W.marish && typeof W.marish === 'object' ? W.marish : (W.marish = newMarish());
  for (const [k, v] of Object.entries(newMarish())) if (!(k in G)) G[k] = v;
  const hf = hero.fighter;
  const save = () => campaign.prog.save();
  const toast = (m, frames = 260) => text.show('toast', m, { frames });
  const heroMap = () => [hero.actor.x, -hero.actor.z];
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const brookPl = polyline(BROOK.points);
  const R = { wet: false, wetFrames: 0, wetSaid: false, slowed: 0 };
  const stats = { used: 0, slowedFrames: 0, opened: 0 };

  // --- RM-5: the sluice footway (deck + its gate at the farm end) ----------------------------------------------------
  const [tx, ty] = [(RM5.east[0] - RM5.west[0]) / RM5.length, (RM5.east[1] - RM5.west[1]) / RM5.length];
  const u = [tx, ty]; //                       across: Stock → farm
  const v = [-ty, tx]; //                      along the brook (det(u, v) = 1)
  const deckY = Math.max(mapGround(...RM5.west), mapGround(...RM5.east)) + 0.12;
  const F = frameOf([RM5.c[0], RM5.c[1], deckY], u, v);
  const L2 = RM5.length / 2 + 0.6;
  const W2 = RM5.width / 2;
  const boxes = { pos: [], col: [] };
  pushBox(F, boxes, [0, -0.12, 0], [L2, 0.12, W2], '#6e5a42');
  for (let i = 0; i < 7; i++) pushBox(F, boxes, [-L2 + 0.7 + i * 1.6, 0.005, 0], [0.05, 0.02, W2 - 0.05], '#5a4a38');
  for (const b of [-W2, W2]) {
    pushBox(F, boxes, [0, 0.82, b], [L2 - 0.2, 0.04, 0.05], '#5e4a34');
    for (const a of [-L2 + 0.3, 0, L2 - 0.3]) pushBox(F, boxes, [a, 0.42, b], [0.06, 0.42, 0.06], '#4a3828');
  }
  const deckMesh = boxesMesh(kit, scene, boxes, 'shire-rm5-walk');
  const colliders = [
    boxCollider(phys, F, [0, -0.12, 0], [L2, 0.12, W2], 'shire-rm5-walk'),
    boxCollider(phys, F, [0, 0.45, -W2], [L2, 0.45, 0.06], 'shire-rm5-rail'),
    boxCollider(phys, F, [0, 0.45, W2], [L2, 0.45, 0.06], 'shire-rm5-rail'),
  ];
  // the gate: kit-shire's farm gate across the walk near the farm end, hinged on its north post
  const gateA = RM5.length / 2 - 0.9;
  const gate = pieceMesh(kit, scene, 'farm_gate', 'shire-rm5-gate', { shadow: true });
  const gateYawShut = Math.atan2(u[0], u[1]); // (the piece's front faces along u: its x runs across the walk)
  function placeGate(open) {
    if (!gate) return;
    const [X, Y, Z] = F.world(gateA, 0, 0);
    gate.position.set(X, Y, Z);
    const yaw = yawOfHeading((gateYawShut * 180) / Math.PI) + (open ? Math.PI * 0.48 : 0);
    gate.rotation.set(0, yaw, 0);
    gate.updateMatrixWorld();
  }
  let gateCol = null;
  function setGate(open) {
    placeGate(open);
    if (gateCol) phys.statics.remove(gateCol);
    gateCol = open ? null : boxCollider(phys, F, [gateA, 0.75, 0], [0.12, 0.75, W2], 'shire-rm5-gate');
  }
  setGate(!!G.sluice);
  const farmSide = () => {
    const [x, y] = heroMap();
    return brookPl.nearest(x, y).side < 0;
  };

  // --- the interactions -------------------------------------------------------------------------------------------------
  const gateAt = (() => {
    const [X, , Z] = F.world(gateA + 1.0, 0, 0);
    return [X, -Z];
  })();
  const gateAtFar = (() => {
    const [X, , Z] = F.world(-(RM5.length / 2 - 0.6), 0, 0); // (the Stock end of the walk: the bolted gate seen across it)
    return [X, -Z];
  })();
  const inter = createInteractions({
    text, hero, groundY, distTo,
    list: [
      { id: 'rm5', at: gateAt, r: RM5.useR, prompt: PROMPTS5.sluiceOpen, when: () => !G.sluice && hf.alive && farmSide(), use() {
        G.sluice = true;
        stats.opened++;
        setGate(true);
        toast(LINES5.sluiceOpened, 300);
        ctx.bus.emit('shire:shortcut', { id: 'RM-5' });
        save();
      } },
      { id: 'rm5Shut', at: gateAtFar, r: 3.5, prompt: PROMPTS5.sluiceShut, when: () => !G.sluice && !farmSide() },
      { id: 'mt6', at: MT6.at, r: 3.0, prompt: PROMPTS5.punt, when: () => !G.mt6 && hf.alive, use() {
        G.mt6 = true;
        state.items.lampOil = (state.items.lampOil ?? 0) + MT6.oil;
        S.giveLoot(state, { id: MT6.ring, n: 1 });
        campaign.applyHero?.(false);
        toast(LINES5.punt, 340);
        save();
      } },
    ],
  });

  /** In the wet: a ditch's water or the brook's (below its banks: not on a deck / a footway). */
  function wetAt(x, y) {
    const g = mapGround(x, y);
    if (hero.actor.y > g + 0.9) return false;
    if (ditchAt(x, y)) return true;
    return brookPl.nearest(x, y).d <= BROOK.waterWidth / 2 + 0.3 && x > 1050;
  }
  const stockOf = () => o.getStock?.() || null;

  return {
    G,
    R,
    stats,
    inter,
    gate,
    deckMesh,
    deckY,
    wetAt,
    debug: () => ({ reached: G.reached, sluice: G.sluice, mt6: G.mt6, cart: G.cart, wet: R.wet, slowed: R.slowed, prompt: inter.shown?.id || null, stats: { ...stats } }),
    onKill: () => false,
    async onReset() {},
    step(frame, intent, consumed) {
      const [x, y] = heroMap();
      const done = W.stage === 'done';
      if (done && !G.reached && inRect(ZONE_RECTS.M10, x, y)) {
        G.reached = true;
        toast(LINES5.marish, 300);
        save();
      }
      if (done && !G.cart && distTo(CART.at) < 26) {
        G.cart = true;
        toast(LINES5.cart, 220);
        save();
      }
      // the wet ground's slow (after the controller wrote the walk; the tollman's own brook rule near his bridge)
      const wet = hf.alive && wetAt(x, y);
      R.wet = wet;
      R.slowed = 0;
      if (wet) {
        R.wetFrames++;
        const st = stockOf();
        const tollHere = st?.tollman?.fighter?.alive && distTo(TOLL.c) < 22;
        const free = !!hf.mods?.noWaterSlow;
        if (!free && !tollHere && hf.body && (hf.act.kind === 'idle' || hf.act.kind === 'move')) {
          hf.body.moveX *= WET.slow;
          hf.body.moveZ *= WET.slow;
          R.slowed = WET.slow;
          stats.slowedFrames++;
        }
        if (!R.wetSaid && R.wetFrames > 20) {
          R.wetSaid = true;
          toast(LINES5.wet, 180);
        }
      } else R.wetFrames = 0;
      if (consumed) {
        inter.hide();
        return false;
      }
      const used = inter.step(intent, false);
      if (used) {
        stats.used++;
        save();
      }
      return used;
    },
    dispose() {
      for (const c of colliders) phys.statics.remove(c);
      if (gateCol) phys.statics.remove(gateCol);
      deckMesh?.removeFromParent();
      gate?.removeFromParent();
    },
  };
}
