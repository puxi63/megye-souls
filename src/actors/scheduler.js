// W-57 (TERV-2b 4.8): the active-tier scheduler. Every enemy of the actor world (src/actors/spawn.js) gets a tier
// once per simulation step, from its distance to the hero and whether it is engaged:
//
//   A — active   ≤ 30 m from the hero, or engaged (any brain state but 'idle'): full AI and animation, the camera-
//                distance LOD, the stylized outline. At most 12: the farthest of more becomes B.
//   B — awake    30–55 m (max 16, the farthest of more becomes C): an unaware brain thinks at 15 Hz (every 4th step,
//                phase-shifted by its index), no foot IK, the skeleton (bone matrices + bone texture) at half rate
//                (every other render frame, phase-shifted: TERV "közös csontváz-frissítés, kockánként a fele"), at
//                least LOD1, no outline.
//   C — asleep   > 55 m: an unaware brain thinks at 2 Hz (every 30th step), no foot IK; on screen LOD2 with the
//                skeleton every 4th frame, off screen no skeleton update at all; no outline.
//
// Engaged brains (alert / combat / return / investigate / the spy's own states …) always think every step, whatever
// their tier — the tiers never change a fight (the replay of an engaged A-tier actor is bit-identical). The animation
// itself (clip time, root motion, events) always steps at 60 Hz; the B/C savings are the foot IK, the skeleton upload
// and the draws. Exempt (always A): bosses, static types (the dummy), `enemy.tierLock`, the Black Rider, and every enemy while the
// page says `?tiers=0` (the A/B measuring switch; the QA's old behaviour).
//
//   const S = createScheduler(ctx, world);   S.classify(frame) (spawn.js step, before the AI)
//   S.aiDue(enemy, frame) → bool             S.render(camera) (spawn.js render, before the actors' render)
//   S.stats() → { A, B, C, aiSkipped, skelSkipped, on }   enemy.tier ('A' | 'B' | 'C')
// (three.js and the style module are imported lazily: the node QA builds the actor world without them)

/** The TERV-2b 4.8 numbers (distances m from the hero, rates in 60 Hz steps / render frames). */
export const TIERS = Object.freeze({
  aMax: 30,
  bMax: 55,
  hysteresis: 2,
  capA: 12,
  capB: 16,
  aiEveryB: 4, // 15 Hz
  aiEveryC: 30, // 2 Hz
  skelEveryB: 2, // half rate
  skelEveryC: 4, // on screen only
  lodFloor: Object.freeze({ A: 0, B: 1, C: 2 }),
});

/** True when the enemy's brain is unaware (the only state whose thinking may be thinned out). */
export function isUnaware(e) {
  const b = e.brain;
  return !!b && b.state === 'idle' && !e.fallPending;
}

/** True when the enemy never leaves tier A. */
function exempt(e) {
  // (the Black Rider is a set piece on a scripted route: always A)
  return !!(e.tierLock || e.def?.boss || e.def?.static || !e.brain || e.def?.id === 'rider');
}

export function createScheduler(ctx, world) {
  const on = ctx.params?.get?.('tiers') !== '0';
  const st = { A: 0, B: 0, C: 0, aiSkipped: 0, skelSkipped: 0, frames: 0 };
  const cand = [];
  let renderFrame = 0;
  const sphere = { x: 0, y: 0, z: 0 };
  let frustum = null;
  let T = null;
  let setOutline = null;
  if (typeof window !== 'undefined') {
    import('three').then((m) => (T = m)).catch(() => {});
    import('../render/style.js').then((m) => (setOutline = m.setCharacterOutline)).catch(() => {});
  }

  /** Hooks one enemy once: its skeletons' update() gated by `enemy._skelSkip` (the LOD meshes and their outline shells). */
  function hook(e) {
    if (e._w57) return;
    e._w57 = { footIK: null, outline: true };
    const seen = new Set();
    e.root.traverse((o) => {
      const sk = o.isSkinnedMesh ? o.skeleton : null;
      if (!sk || seen.has(sk)) return;
      seen.add(sk);
      const upd = sk.update;
      // (a skeleton that missed more than its tier's period — a LOD that just became visible — always updates)
      sk.update = function update() {
        if (e._skelSkip && this._w57at !== undefined && renderFrame - this._w57at < (e._skelEvery || 1)) {
          st.skelSkipped++;
          return;
        }
        this._w57at = renderFrame;
        upd.call(this);
      };
    });
  }

  /** The side effects of a tier change: foot IK, outline (the LOD floor and the skeleton gate are read every frame). */
  function enter(e, tier) {
    hook(e);
    const W = e._w57;
    const anim = e.anim;
    if (tier === 'A') {
      if (W.footIK && anim && !anim.footIK) anim.footIK = W.footIK;
      W.footIK = null;
      if (!W.outline && setOutline) {
        setOutline(e.root, true);
        W.outline = true;
      }
    } else {
      if (anim && anim.footIK) {
        W.footIK = anim.footIK;
        anim.footIK = null;
      }
      if (W.outline && setOutline) {
        setOutline(e.root, false);
        W.outline = false;
      }
    }
    e.tier = tier;
    e.lodFloor = TIERS.lodFloor[tier];
  }

  const S = {
    on,
    TIERS,
    /** STEP_ORDER.ai, before the brains: the tier of every enemy. */
    classify() {
      const hero = world.hero;
      const list = world.enemies;
      st.A = 0;
      st.B = 0;
      st.C = 0;
      if (!on || !hero) {
        for (let i = 0; i < list.length; i++) if (list[i].tier !== 'A' || (setOutline && list[i]._w57 && !list[i]._w57.outline)) enter(list[i], 'A');
        st.A = list.length;
        return;
      }
      const hx = hero.actor.x;
      const hz = hero.actor.z;
      cand.length = 0;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const d = Math.hypot(e.actor.x - hx, e.actor.z - hz);
        e.tierDist = d;
        const prev = e.tier || 'A';
        const h = TIERS.hysteresis;
        let t;
        if (exempt(e) || !isUnaware(e)) t = 'A';
        else if (d <= TIERS.aMax + (prev === 'A' ? h : 0)) t = 'A';
        else if (d <= TIERS.bMax + (prev !== 'C' ? h : 0)) t = 'B';
        else t = 'C';
        e._tierWant = t;
        cand.push(e);
      }
      // the caps: the farthest of the A wishes step down to B, the farthest B to C (exempt ones never)
      cand.sort((a, b) => a.tierDist - b.tierDist);
      let nA = 0;
      let nB = 0;
      for (let i = 0; i < cand.length; i++) {
        const e = cand[i];
        let t = e._tierWant;
        if (t === 'A' && !exempt(e)) {
          if (nA >= TIERS.capA) t = 'B';
          else nA++;
        }
        if (t === 'B') {
          if (nB >= TIERS.capB) t = 'C';
          else nB++;
        }
        if (t !== e.tier || (setOutline && e._w57 && e._w57.outline !== (t === 'A'))) enter(e, t);
        st[t]++;
      }
    },
    /** Does this enemy's brain think this step? (an engaged or exempt one always) */
    aiDue(e, frame) {
      if (!on || e.tier === 'A' || e.tier === undefined || exempt(e) || !isUnaware(e)) return true;
      const every = e.tier === 'B' ? TIERS.aiEveryB : TIERS.aiEveryC;
      if ((frame + (e.index || 0) * 7) % every === 0) return true;
      st.aiSkipped++;
      return false;
    },
    /** Render frame (before the actors' render): the skeleton gates of the B / C tiers. */
    render(camera) {
      renderFrame++;
      st.frames++;
      const list = world.enemies;
      if (!on) return;
      if (T && camera) {
        if (!frustum) {
          frustum = new T.Frustum();
          frustum.m = new T.Matrix4();
          frustum.s = new T.Sphere();
        }
        frustum.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(frustum.m);
      }
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const t = e.tier;
        e._skelEvery = t === 'B' ? TIERS.skelEveryB : TIERS.skelEveryC;
        if (t === 'B') e._skelSkip = (renderFrame + (e.index || 0)) % TIERS.skelEveryB !== 0;
        else if (t === 'C') {
          let seen = true;
          if (frustum) {
            sphere.x = e.actor.x;
            sphere.y = e.actor.y + 0.95;
            sphere.z = e.actor.z;
            frustum.s.center.set(sphere.x, sphere.y, sphere.z);
            frustum.s.radius = 1.6;
            seen = frustum.intersectsSphere(frustum.s);
          }
          e._skelSkip = !seen || (renderFrame + (e.index || 0)) % TIERS.skelEveryC !== 0;
        } else e._skelSkip = false;
      }
    },
    stats() {
      return { on, A: st.A, B: st.B, C: st.C, aiSkipped: st.aiSkipped, skelSkipped: st.skelSkipped, frames: st.frames };
    },
  };
  return S;
}
