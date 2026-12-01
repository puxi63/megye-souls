// Attack tokens (TERV 6 intro): at most 2 melee and 1 ranged attacker per target at a time (the crawling hand takes
// from the melee pool too); after an attack the token goes back and the enemy waits 1.0–2.0 s before it may ask again.
// An enemy without a token circles at 3.5–5 m in the camera's view, or queues in a corridor (brain.js).
//
//   const tokens = createTokens({ rng });
//   tokens.request(enemy, hero, 'melee', frame)   → true while it holds one (granted now or earlier)
//   tokens.release(enemy, frame)                   → the wait starts (60–120 f, seeded)
//   tokens.drop(enemy)                             → released without a wait (death, leash, despawn)
//   tokens.holderOf / count / holders(target, kind)
//
// W-13e (the user, 2026-11-19): GROUPS. A holder with a `tokenGroup` (a brigand / orc band: src/actors/brigand/band.js
// sets it from the band id) is limited PER GROUP — at most `melee` / `ranged` of its own group at once; there is no
// cap over the groups (the user: a careless hero who pulls three bands faces up to 6 melee + 3 archers; the rest of
// each band circles and waits its turn). Holders without a group (the barrow-dead, the hands, …) count as one group
// of their own, so they keep the old 2 + 1 per target.
//
// Pure: no three, no DOM, no allocation per step (the per-target slot arrays are made once per target).

/** TERV 6 intro: the slots per target (W-13e: per token group), and the wait after an attack in frames (1.0–2.0 s). */
export const TOKENS = Object.freeze({ melee: 2, ranged: 1, waitMin: 60, waitMax: 120 });

/**
 * @param {object} [o]
 * @param {{ range(lo, hi): number }} [o.rng]   seeded generator (core/rng.js) for the waits; none → the middle (90 f)
 * @param {object} [o.limits]                 slot counts and waits (TOKENS)
 */
export function createTokens({ rng = null, limits = TOKENS } = {}) {
  const pools = new Map(); // target → { melee: [], ranged: [] }
  const held = new Map(); //  holder → { target, kind }
  const until = new Map(); // holder → the first frame it may request again
  const stats = { granted: 0, refused: 0, maxMelee: 0, maxRanged: 0, multiGrants: 0 };

  function poolOf(target) {
    let p = pools.get(target);
    if (!p) {
      p = { melee: [], ranged: [] };
      pools.set(target, p);
    }
    return p;
  }

  function remove(holder) {
    const h = held.get(holder);
    if (!h) return false;
    const list = poolOf(h.target)[h.kind];
    const i = list.indexOf(holder);
    if (i >= 0) list.splice(i, 1);
    held.delete(holder);
    return true;
  }

  /** W-13e: the group rule — fewer than limits[kind] holders of the holder's own group (no cap over the groups). */
  function allowed(list, holder, kind) {
    const g = holder.tokenGroup ?? null;
    let own = 0;
    for (let i = 0; i < list.length; i++) if ((list[i].tokenGroup ?? null) === g) own++;
    if (own >= limits[kind]) return false;
    if (list.length >= limits[kind]) stats.multiGrants++;
    return true;
  }

  const api = {
    limits,
    stats,
    /** Asks for a token of `kind` against `target`; true while the holder has one. */
    request(holder, target, kind = 'melee', frame = 0) {
      const h = held.get(holder);
      if (h) {
        if (h.target === target && h.kind === kind) return true;
        remove(holder);
      }
      if (frame < (until.get(holder) ?? -Infinity)) return false;
      const list = poolOf(target)[kind];
      if (!list) throw new Error(`tokens: unknown kind ${kind}`);
      if (!allowed(list, holder, kind)) {
        stats.refused++;
        return false;
      }
      list.push(holder);
      held.set(holder, { target, kind });
      stats.granted++;
      if (kind === 'melee') stats.maxMelee = Math.max(stats.maxMelee, list.length);
      else stats.maxRanged = Math.max(stats.maxRanged, list.length);
      return true;
    },
    /** Gives the token back after an attack: the holder waits 1.0–2.0 s before the next request. */
    release(holder, frame = 0) {
      const had = remove(holder);
      const wait = rng ? Math.round(rng.range(limits.waitMin, limits.waitMax)) : (limits.waitMin + limits.waitMax) >> 1;
      until.set(holder, frame + wait);
      return had;
    },
    /** Gives the token back without a wait (death, leash, despawn) and forgets the holder. */
    drop(holder) {
      remove(holder);
      until.delete(holder);
    },
    /** Does the holder have a token now? → its kind or null. */
    holds(holder) {
      const h = held.get(holder);
      return h ? h.kind : null;
    },
    /** The first frame the holder may request again (−Infinity: any time). */
    readyAt(holder) {
      return until.get(holder) ?? -Infinity;
    },
    /** The holders of a target's tokens of a kind (the live array: do not modify). */
    holders(target, kind = 'melee') {
      return poolOf(target)[kind];
    },
    count(target, kind = 'melee') {
      return poolOf(target)[kind].length;
    },
    /** A token holder of the target other than `except` (corridor queueing: whom to line up behind). */
    holderOf(target, kind = 'melee', except = null) {
      const list = poolOf(target)[kind];
      for (let i = 0; i < list.length; i++) if (list[i] !== except) return list[i];
      return null;
    },
    clear() {
      pools.clear();
      held.clear();
      until.clear();
    },
  };
  return api;
}
