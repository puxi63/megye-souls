// W-25: the hero's FEAR meter (TERV 4.7 "Félelem", 6.7) — the dread the Black Rider spreads. status.js keeps cold and
// sleep; this one belongs to the Rider (status.js says so) and runs only where a Rider is.
//
//   sources   every Rider registers itself (add / remove): within `near` m +nearRate / s, within `far` m +farRate / s
//             (the stronger one counts, not the sum); the cry adds a burst (+40 within 15 m: burst()). Build-up ×
//             (1 − the clothing's fear resistance / 100) — the hero's `statusRes.fear` (W-21 armour).
//   decay     −decay / s when no source works, −fireDecay / s within 4 m of a lit fire (combat.js warmAt); the athelas
//             zeroes it (progression.js sets fighter.fear = 0 and emits 'combat:cleanse').
//   dread     full (100) → "rettegés" for `dread` frames: the roll × rollMul, the sprint at most sprintMax m/s
//             (W-25b, the user: "rettegés alatt is lehessen ütni" — the attack ban is gone) (fighter.dread / rollMul / sprintCap —
//             src/combat/controller.js and actions.js read them); afterwards the meter stands at `after`.
//   talents   W-34g: NY-12 the dread 120 → 80 f (mods.dreadFrames); NY-15 (mods.defiance) once per rest (fighter.
//             defianceUsed, cleared by a rest: src/progression/invocations.js) the full meter gives 6 s of "dac"
//             (fighter.defiance { until, fireMul }, fighter.freeElbereth) instead of the dread
//   out       fighter.fear (0–100), fighter.dread (frames left), 'rider:fear' { id, player, state: 'dread' | 'end' |
//             'defiance', frame }
//             on the bus; the HUD chip src/ui/fear-hud.js (browser only, mounted on the first build-up).
//
//   wards     W-43a (TERV-2 6.2): a lit lantern post's circle — inside one nothing builds up and the meter falls at the
//             ward's `decay` / s (−20) even beside a Rider: fear.addWard({ x, z, r, on, decay }) · fear.removeWard(w)
//   const fear = getFear(ctx, def.fear);   fear.add(src) · fear.remove(src) · fear.burst(x, z, amount, radius, frame)
//   fear.step(frame)   (idempotent per frame: the Rider's AI and the area's Rider module both call it)
import { warmAt } from '../../combat/combat.js';

/** TERV 4.7 / 6.7 (the Rider's sheet carries the same numbers: src/data/enemies/rider.js `fear`). */
export const FEAR = Object.freeze({ max: 100, far: 15, farRate: 4, near: 6, nearRate: 10, decay: 8, fireDecay: 20, dread: 120, after: 60, rollMul: 0.8, sprintMax: 4 });
/** W-34g (TERV-2b 2.4 NY-15): the "dac" instead of the dread — 6 s, the hero's fire ×1.2 (once per rest). */
export const DEFIANCE = Object.freeze({ frames: 360, fireMul: 1.2 });

/** The fear of this page (ctx.riderFear), created on first use. */
export function getFear(ctx, cfg = null) {
  if (!ctx.riderFear) ctx.riderFear = createFear(ctx, cfg || FEAR);
  return ctx.riderFear;
}

export function createFear(ctx, cfg = FEAR) {
  const C = { ...FEAR, ...cfg };
  const bus = ctx.bus || null;
  const sources = []; // { x, z, on } — a Rider's live position (its actor) and whether it frightens now
  const wards = []; // W-43a: { x, z, r, on, decay } — the lantern circles
  const stats = { dreads: 0, bursts: 0, cleansed: 0, maxFear: 0, steps: 0, defiances: 0 };
  let lastFrame = -1;
  let hud = null;
  let hudTried = false;

  const playersOf = () => ctx.combat?.players || [];
  const resOf = (f) => Math.max(0, Math.min(100, f.statusRes?.fear ?? 0)) / 100;
  const ensure = (f) => {
    if (typeof f.fear !== 'number') f.fear = 0;
    if (typeof f.dread !== 'number') f.dread = 0;
  };

  function add(f, amount) {
    if (!f || !f.alive || !(amount > 0)) return;
    ensure(f);
    if (f.dread > 0) return; // the dread runs: nothing more builds up
    if (f.fearBlockUntil > (f.world?.frame ?? 0)) return; // (W-34h: the poultice III — the fear does not build)
    f.fear = Math.min(C.max, f.fear + amount * (1 - resOf(f)));
    if (f.fear > stats.maxFear) stats.maxFear = f.fear;
  }

  function startDread(f, frame) {
    // W-34g (TERV-2b 2.4 NY-15 "Nyugathon vére"): once per rest the full meter turns into 6 s of DEFIANCE instead of the
    // dread — the hero's fire +20 %, the next Elbereth call free (fighter.defiance / freeElbereth: src/combat/spells.js,
    // resolve.js); the meter falls back to `after` as at the dread's end
    if (f.mods && f.mods.defiance && !f.defianceUsed) {
      f.defianceUsed = true;
      f.defiance = { from: frame, until: frame + DEFIANCE.frames, fireMul: DEFIANCE.fireMul };
      f.freeElbereth = true;
      f.fear = Math.min(f.fear, C.after);
      stats.defiances++;
      bus?.emit('rider:fear', { id: f.id, player: f.player, state: 'defiance', frame, until: f.defiance.until });
      return;
    }
    // W-34g (NY-12 "Dac a sötétség ellen"): the dread 120 → 80 f (mods.dreadFrames −40)
    f.dread = Math.max(1, C.dread + (f.mods ? f.mods.dreadFrames || 0 : 0));
    f.rollMul = C.rollMul;
    f.sprintCap = C.sprintMax;
    stats.dreads++;
    bus?.emit('rider:fear', { id: f.id, player: f.player, state: 'dread', frame });
  }
  function endDread(f, frame) {
    f.dread = 0;
    f.rollMul = 1;
    f.sprintCap = null;
    f.fear = Math.min(f.fear, C.after);
    bus?.emit('rider:fear', { id: f.id, player: f.player, state: 'end', frame });
  }

  const offs = bus
    ? [
        bus.on('combat:cleanse', (e) => {
          for (const f of playersOf()) {
            if (f.id !== e.id && f.player !== e.player) continue;
            ensure(f);
            f.fear = 0;
            stats.cleansed++;
          }
        }),
      ]
    : [];

  const api = {
    cfg: C,
    stats,
    sources,
    add(src) {
      if (!sources.includes(src)) sources.push(src);
      return src;
    },
    remove(src) {
      const i = sources.indexOf(src);
      if (i >= 0) sources.splice(i, 1);
    },
    wards,
    /** W-43a: a ward circle (a lit lantern post): { x, z, r, on, decay? }. */
    addWard(w) {
      if (!wards.includes(w)) wards.push(w);
      return w;
    },
    removeWard(w) {
      const i = wards.indexOf(w);
      if (i >= 0) wards.splice(i, 1);
    },
    /** W-43a: the lit ward circle a point is in (null: none). */
    wardAt(x, z) {
      for (let i = 0; i < wards.length; i++) {
        const w = wards[i];
        if (w.on && Math.hypot(w.x - x, w.z - z) <= w.r) return w;
      }
      return null;
    },
    /** The cry: +amount to every hero within radius m of (x, z). */
    burst(x, z, amount, radius, frame) {
      stats.bursts++;
      for (const f of playersOf()) if (Math.hypot(f.actor.x - x, f.actor.z - z) <= radius) add(f, amount);
      void frame;
    },
    /** The rate (per second) a hero takes from the sources now. */
    rateAt(x, z) {
      let r = 0;
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s.on) continue;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d <= C.near) r = Math.max(r, C.nearRate);
        else if (d <= C.far) r = Math.max(r, C.farRate);
      }
      return r;
    },
    step(frame) {
      if (frame === lastFrame) return;
      lastFrame = frame;
      stats.steps++;
      const P = playersOf();
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        ensure(f);
        if (!f.alive) {
          if (f.dread > 0) endDread(f, frame);
          f.fear = 0;
          continue;
        }
        if (f.dread > 0) {
          f.dread--;
          if (f.dread <= 0) endDread(f, frame);
          continue;
        }
        const ward = api.wardAt(f.actor.x, f.actor.z);
        if (ward) {
          // W-43a: in a lit lantern circle the fear falls, whatever is near
          f.fear = Math.max(0, f.fear - (ward.decay ?? C.fireDecay) / 60);
          stats.warded = (stats.warded || 0) + 1;
          continue;
        }
        const rate = api.rateAt(f.actor.x, f.actor.z);
        if (rate > 0) add(f, rate / 60);
        else if (f.fear > 0) {
          const warm = warmAt(ctx, f.actor.x, f.actor.y, f.actor.z);
          f.fear = Math.max(0, f.fear - (warm ? C.fireDecay : C.decay) / 60);
        }
        if (f.fear >= C.max - 1e-6) startDread(f, frame);
      }
      // the HUD chip (browser only): mounted on the first fear, updated by itself
      if (!hudTried && typeof document !== 'undefined' && ctx.params?.get?.('hud') !== '0' && P.some((f) => f.fear > 0)) {
        hudTried = true;
        import('../../ui/fear-hud.js').then((m) => (hud = m.attachFearHud(ctx, api))).catch((err) => console.warn('fear hud', err));
      }
      hud?.update?.();
    },
    get hud() {
      return hud;
    },
    dispose() {
      for (const off of offs) off?.();
      hud?.dispose?.();
      for (const f of playersOf()) if (f.dread > 0) endDread(f, lastFrame);
      if (ctx.riderFear === api) ctx.riderFear = null;
    },
  };
  return api;
}
