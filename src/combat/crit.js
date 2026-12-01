// Criticals (TERV 4.6): a light attack becomes a critical when one is possible —
//   stomp     a stompable target flipped on its back (the crawling hand, W-15) within 1.2 m in front: instant kill;
//   riposte   a stance-broken (or parried, W-17b: act.kind 'parried') target, the player in front of it (≤ 1.6 m,
//             within ±60° of its facing);
//   backstab  from behind (≤ 1.3 m, within ±45° of its back), if the target is not attacking and not a boss.
// Damage = AP × multiplier × crit / 100 (damage.js, `crit: true`); the player is invulnerable during the animation;
// the target is held ('critted') until it ends.
import { CLASSES, criticals } from '../data/frames.js';
import { isStompable } from './traits.js';

const D2R = Math.PI / 180;
const RIPOSTE_COS = Math.cos(criticals.riposteDeg * D2R);
const BACKSTAB_COS = Math.cos(criticals.backstabDeg * D2R);
const FRONT_COS = Math.cos(60 * D2R);
const OUT = { target: null, row: null, name: null };

/**
 * The best critical for fighter `f` now, or null. Returns a shared object { target, row, name } (copy what you keep).
 */
export function findCrit(f, fighters) {
  const tbl = f.main ? CLASSES[f.main.class] : null;
  if (!tbl) return null;
  let best = null;
  let bestD = Infinity;
  let bestRow = null;
  let bestName = null;
  const fx = Math.sin(f.actor.yaw);
  const fz = Math.cos(f.actor.yaw);
  for (let i = 0; i < fighters.length; i++) {
    const e = fighters[i];
    if (e === f || e.team === f.team || !e.alive) continue;
    const dx = f.actor.x - e.actor.x;
    const dz = f.actor.z - e.actor.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6 || d >= bestD) continue;
    const ux = dx / d;
    const uz = dz / d;
    // the target's facing
    const ex = Math.sin(e.actor.yaw);
    const ez = Math.cos(e.actor.yaw);
    const cosFront = ux * ex + uz * ez; // 1: the player straight in front of the target
    if (isStompable(e) && d <= criticals.stomp.dist && -(ux * fx + uz * fz) >= FRONT_COS) {
      best = e;
      bestD = d;
      bestRow = criticals.stomp;
      bestName = 'stomp';
      continue;
    }
    const k = e.act.kind;
    if ((k === 'broken' || k === 'parried') && d <= criticals.riposteDist && cosFront >= RIPOSTE_COS && tbl.riposte) {
      best = e;
      bestD = d;
      bestRow = tbl.riposte;
      bestName = 'riposte';
      continue;
    }
    if (!e.boss && k !== 'attack' && k !== 'broken' && k !== 'critted' && d <= criticals.backstabDist && -cosFront >= BACKSTAB_COS && tbl.backstab) {
      best = e;
      bestD = d;
      bestRow = tbl.backstab;
      bestName = 'backstab';
    }
  }
  if (!best) return null;
  OUT.target = best;
  OUT.row = bestRow;
  OUT.name = bestName;
  return OUT;
}
