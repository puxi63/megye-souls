// W-40g: the Shire's two small enterable interiors — the Golden Perch's taproom (Stock, M09) and Farmer Maggot's kitchen
// (M11). The data, the placement and the "buried interior" rule: inns-data.js. This module owns what both share:
//   - the dark plinth round the buried plans (one draw on the kit-static material, shown only inside: no new program);
//   - the figures inside (the landlord behind his bar, Mrs Maggot at her range — kit-shire npc pieces, static like the
//     W-40e figures), shown only inside;
//   - where the hero is: `inside()` → 'perch' | 'kitchen' | null (by the plan's map box AND the buried floor's height);
//   - the doors: enter(key) / leave(key) — a short fade (area.js moveHero) that puts the hero at the inner / outer
//     stand; entering is refused while an enemy hunts him nearby (no fights carried into a room).
// The interactions themselves (the doors, the hearths, the landlord, the shop, the supper) stay in their area modules
// (stock.js, farm.js): they own the records. Everything is created before the warm-up.
import { FADE_MS, FLOOR_Y, ENTER_SAFE_R, innAt, innBox, INNS, KITCHEN_IN, LINES6, PERCH_IN, PLINTH } from './inns-data.js';
import { boxesMesh, frameOf, pieceMesh, pushBox } from './marish-lib.js';

/** Brain states that mean "hunting the hero" (src/actors/ai/brain.js). */
const HUNTING = new Set(['alert', 'combat']);

export function createInns(ctx, o) {
  const { scene, kit, hero, actors, text, toWorld, yawOfHeading } = o;
  const hf = hero.fighter;
  const R = { inside: null, moving: false, frame: 0 };
  const stats = { enters: 0, leaves: 0, refused: 0 };
  const toast = (m, frames = 220) => text.show('toast', m, { frames });

  // --- the plinth: a dark floor under each plan, a little below its floor ------------------------------------------
  const plinth = { pos: [], col: [] };
  for (const inn of Object.values(INNS)) {
    const b = innBox(inn, PLINTH.margin);
    const F = frameOf([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, FLOOR_Y], [1, 0], [0, 1]);
    pushBox(F, plinth, [0, -0.08, 0], [(b[2] - b[0]) / 2, 0.05, (b[3] - b[1]) / 2], PLINTH.color);
  }
  const plinthMesh = boxesMesh(kit, scene, plinth, 'shire-inns-plinth', { shadow: false });
  plinthMesh.visible = false;

  // --- the figures inside ----------------------------------------------------------------------------------------------
  const place = (m, p) => {
    if (!m) return;
    const w = toWorld(p[0], p[1]);
    m.position.set(w.X, FLOOR_Y, w.Z);
    m.rotation.set(0, yawOfHeading(p[2] ?? 0), 0);
    m.updateMatrixWorld();
    m.visible = false;
  };
  const landlord = pieceMesh(kit, scene, 'npc_innkeeper', 'shire-perch-landlord-in', { shadow: false });
  place(landlord, PERCH_IN.landlord);
  const wife = pieceMesh(kit, scene, 'npc_hobbit_b', 'shire-maggot-wife-in', { shadow: false });
  place(wife, KITCHEN_IN.wife);
  const figures = { perch: [landlord], kitchen: [wife] };

  /** Which buried plan the hero stands in (null: outside). */
  function inside() {
    const a = hero.actor;
    if (a.y > FLOOR_Y + 6) return null;
    const inn = innAt(a.x, -a.z, 1.0);
    if (!inn) return null;
    return inn === INNS.perch ? 'perch' : 'kitchen';
  }
  /** An enemy hunting the hero within ENTER_SAFE_R (m)? */
  function hunted() {
    for (const e of actors.enemies) {
      if (!e.fighter?.alive || !HUNTING.has(e.brain?.state)) continue;
      if (Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) <= ENTER_SAFE_R) return true;
    }
    return false;
  }
  async function go(stand) {
    if (R.moving) return false;
    R.moving = true;
    const w = toWorld(stand.at[0], stand.at[1]);
    try {
      return await o.moveHero(w.X, w.Z, yawOfHeading(stand.yaw), ctx.qa ? 40 : FADE_MS);
    } finally {
      R.moving = false;
    }
  }

  const api = {
    R,
    stats,
    plinthMesh,
    landlord,
    wife,
    inside,
    hunted,
    get moving() {
      return R.moving;
    },
    /** Through the door into `key` ('perch' | 'kitchen'); `extraHunted`: the caller's own reason to refuse (the dogs). */
    async enter(key, extraHunted = false) {
      if (R.moving || !hf.alive) return false;
      if (extraHunted || hunted()) {
        stats.refused++;
        toast(LINES6.hunted, 200);
        return false;
      }
      const ok = await go(INNS[key].standIn);
      if (ok) {
        stats.enters++;
        toast(key === 'perch' ? LINES6.perchIn : LINES6.kitchenIn, 260);
        ctx.bus?.emit?.('shire:inn', { id: key, phase: 'enter' });
      }
      return ok;
    },
    /** Out through the door of `key`. */
    async leave(key) {
      if (R.moving) return false;
      const ok = await go(INNS[key].standOut);
      if (ok) {
        stats.leaves++;
        ctx.bus?.emit?.('shire:inn', { id: key, phase: 'leave' });
      }
      return ok;
    },
    /** Every step: the plinth and the figures follow the hero's room. */
    step(frame) {
      R.frame = frame;
      const k = inside();
      if (k === R.inside) return;
      R.inside = k;
      plinthMesh.visible = !!k;
      for (const [id, list] of Object.entries(figures)) for (const m of list) if (m) m.visible = id === k;
    },
    debug: () => ({ inside: R.inside, moving: R.moving, plinth: plinthMesh.visible, figures: { landlord: !!landlord?.visible, wife: !!wife?.visible }, stats: { ...stats } }),
    dispose() {
      plinthMesh.geometry.dispose();
      plinthMesh.removeFromParent();
      landlord?.removeFromParent();
      wife?.removeFromParent();
    },
  };
  return api;
}
