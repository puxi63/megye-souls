// W-21c (K-31): the experience made visible — on a kill glowing motes rise from the remains and stream into the hero
// (the HUD counter ticks up meanwhile, src/ui/hud.js); the same when the hero takes back the pile of a death; a column
// of light over the fire when the hero rests. ER-like mechanics only (the motes, the stream, the beam): our own look.
//
//   const W = createWisps(ctx, { fighter, particles });   (src/fx/spells.js makes it: one particle pool, one draw)
//   W.step(frame)     every simulation step: the motes fly (rise → home), each draws a short-lived flare + trail
//   W.render()        every render frame: the light of the beam / the absorption glow
//   W.burst(x, y, z, n, kind)   QA / other callers: n motes from a point ('kill' | 'recover')
// Events: 'progression:xp' { xp, id } (the remains: the fighter `id`), 'progression:recover' { xp }, 'progression:rest'
// { fire } (the fire's entity: ctx.progression.entities.fires). Out: 'fx:wispAbsorb' { n } when a mote reaches the hero.
// Pooled: WISP_POOL motes, fixed slots; no allocation per frame; the random numbers from a private generator.
import { SHAPE } from './particles.js';

export const WISP = Object.freeze({
  pool: 64,
  /** Motes per kill: xp / perXp, clamped. */
  perXp: 12, min: 8, max: 26,
  recover: 30,
  /** Rise frames (min, spread), the homing acceleration (m/s²), the top speed (m/s), the arrival radius (m). */
  rise: Object.freeze([18, 22]), accel: 26, top: 13, arrive: 0.35,
  color: Object.freeze([2.1, 1.55, 0.6]), recoverColor: Object.freeze([1.0, 1.6, 2.4]),
  beam: Object.freeze({ frames: 110, color: Object.freeze([3.2, 2.4, 1.2]), height: 9, light: 0xffd89a }),
});

export function createWisps(ctx, { fighter, particles: P }) {
  const bus = ctx.bus;
  const motes = [];
  for (let i = 0; i < WISP.pool; i++) motes.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, rise: 0, r: 0, g: 0, b: 0 });
  const beam = { until: -1, from: -1, x: 0, y: 0, z: 0 };
  const glow = { until: -1, k: 0 };
  const stats = { spawned: 0, absorbed: 0, kills: 0, recovers: 0, beams: 0, live: 0 };
  let s = 0x9b05688c;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const frameNow = () => (ctx.clock ? ctx.clock.frame : 0);
  const lights = { beam: null, absorb: null };
  function ensureLights() {
    const L = ctx.atmos?.lights;
    if (!L || lights.beam) return;
    lights.beam = L.add({ position: [0, -100, 0], color: WISP.beam.light, intensity: 0, radius: 9, flicker: 0.05, glow: 1, kind: 'spell' });
    lights.absorb = L.add({ position: [0, -100, 0], color: 0xffe0a0, intensity: 0, radius: 4, flicker: 0, glow: 0.6, kind: 'spell' });
    lights.beam.enabled = false;
    lights.absorb.enabled = false;
  }

  /** n motes from (x, y, z): an outward / upward burst that rises, slows, then homes in on the hero. */
  function burst(x, y, z, n, kind = 'kill') {
    ensureLights();
    const c = kind === 'recover' ? WISP.recoverColor : WISP.color;
    let made = 0;
    for (let i = 0; i < motes.length && made < n; i++) {
      const m = motes[i];
      if (m.live) continue;
      const th = rnd() * Math.PI * 2;
      const out = kind === 'recover' ? 0.4 + 0.6 * rnd() : 0.6 + 1.4 * rnd();
      m.live = true;
      m.x = x + Math.cos(th) * (kind === 'recover' ? 1.1 : 0.2);
      m.y = y + (rnd() - 0.5) * 0.4;
      m.z = z + Math.sin(th) * (kind === 'recover' ? 1.1 : 0.2);
      m.vx = Math.cos(th) * out;
      m.vy = 1.6 + 1.8 * rnd();
      m.vz = Math.sin(th) * out;
      m.t = 0;
      m.rise = WISP.rise[0] + ((rnd() * WISP.rise[1]) | 0) + (made >> 1);
      const tint = 0.85 + 0.3 * rnd();
      m.r = c[0] * tint;
      m.g = c[1] * tint;
      m.b = c[2] * tint;
      made++;
    }
    stats.spawned += made;
    return made;
  }

  function fighterById(id) {
    const F = ctx.combat?.fighters;
    if (!F) return null;
    for (let i = 0; i < F.length; i++) if (F[i].id === id) return F[i];
    return null;
  }

  const offs = [
    bus.on('progression:xp', (e) => {
      const v = e && fighterById(e.id);
      if (!v || !(e.xp > 0)) return;
      stats.kills++;
      const n = Math.max(WISP.min, Math.min(WISP.max, Math.round(e.xp / WISP.perXp)));
      burst(v.actor.x, v.actor.y + Math.min(1.1, v.height * 0.45), v.actor.z, n, 'kill');
    }),
    bus.on('progression:recover', (e) => {
      if (!(e?.xp > 0)) return;
      stats.recovers++;
      const a = fighter.actor;
      burst(a.x, a.y + 0.15, a.z, WISP.recover, 'recover');
    }),
    bus.on('progression:rest', (e) => {
      ensureLights();
      const fe = ctx.progression?.entities?.fires?.get?.(e.fire);
      const a = fighter.actor;
      beam.x = fe ? fe.x : a.x + Math.sin(a.yaw) * 1.4;
      beam.z = fe ? fe.z : a.z + Math.cos(a.yaw) * 1.4;
      beam.y = a.y;
      beam.from = frameNow();
      beam.until = beam.from + WISP.beam.frames;
      stats.beams++;
    }),
  ];

  const api = {
    stats,
    motes,
    beam,
    burst,
    /** One simulation step: the motes fly and draw; the beam's rising sparks. */
    step(frame) {
      const dt = 1 / 60;
      const a = fighter.actor;
      const hx = a.x;
      const hy = a.y + (fighter.height || 1.8) * 0.58;
      const hz = a.z;
      let live = 0;
      let absorbed = 0;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (!m.live) continue;
        live++;
        m.t++;
        if (m.t < m.rise) {
          // rising and slowing (drag), a little sway
          m.vx *= 0.93;
          m.vz *= 0.93;
          m.vy *= 0.95;
        } else {
          // homing: steer the velocity towards the hero's chest, faster and faster
          const dx = hx - m.x;
          const dy = hy - m.y;
          const dz = hz - m.z;
          const d = Math.hypot(dx, dy, dz) || 1e-3;
          if (d < WISP.arrive) {
            m.live = false;
            absorbed++;
            P.flare(hx, hy, hz, 0.22, m.r, m.g, m.b, 6, 1);
            continue;
          }
          const k = Math.min(1, (m.t - m.rise) / 30);
          const top = WISP.top * (0.35 + 0.65 * k);
          const tvx = (dx / d) * top;
          const tvy = (dy / d) * top;
          const tvz = (dz / d) * top;
          const acc = WISP.accel * dt * (0.5 + k);
          m.vx += Math.max(-acc, Math.min(acc, tvx - m.vx));
          m.vy += Math.max(-acc, Math.min(acc, tvy - m.vy));
          m.vz += Math.max(-acc, Math.min(acc, tvz - m.vz));
          // never overshoot: the last step lands on the chest
          if (Math.hypot(m.vx, m.vy, m.vz) * dt > d) {
            m.x = hx;
            m.y = hy;
            m.z = hz;
            continue;
          }
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        P.spawn(SHAPE.flare, m.x, m.y, m.z, 0, 0, 0, 3, 0.085, 0.6, m.r, m.g, m.b, 0, 1, 0, 0, 1);
        if ((m.t & 1) === 0) P.spawn(SHAPE.puff, m.x, m.y, m.z, 0, 0.1, 0, 14, 0.05, 1.2, m.r * 0.35, m.g * 0.35, m.b * 0.35, 0, 1.5, 0, 0, 0.7);
      }
      stats.live = live;
      if (absorbed) {
        stats.absorbed += absorbed;
        glow.until = frame + 12;
        bus.emit('fx:wispAbsorb', { frame, n: absorbed });
      }
      // the beam over the fire: sparks rising through a tall column
      if (frame < beam.until && frame >= beam.from) {
        const B = WISP.beam;
        const c = B.color;
        for (let k = 0; k < 3; k++) {
          const th = rnd() * Math.PI * 2;
          const r = 0.15 + 0.35 * rnd();
          P.spawn(SHAPE.flare, beam.x + Math.cos(th) * r, beam.y + 0.4 + rnd() * 0.6, beam.z + Math.sin(th) * r, 0, 5 + 4 * rnd(), 0, 40 + ((rnd() * 20) | 0), 0.08 + 0.06 * rnd(), 0.8, c[0], c[1], c[2], 0, 0.4, 0, 0, 1);
        }
        if (frame % 3 === 0) P.spawn(SHAPE.streak, beam.x, beam.y + 0.5, beam.z, 0, 9, 0, 30, 0.05, 1, c[0], c[1], c[2], 0, 0.2, 0, 0.12, 0.6);
        // the soft column itself: wide additive puffs rising through it, swelling and fading with the beam
        const k = Math.sin(Math.PI * Math.min(1, (frame - beam.from) / B.frames));
        P.spawn(SHAPE.puff, beam.x + (rnd() - 0.5) * 0.3, beam.y + 0.3, beam.z + (rnd() - 0.5) * 0.3, 0, 4.5 + rnd(), 0, 70, 0.6, 1.5, c[0] * 0.22 * k, c[1] * 0.19 * k, c[2] * 0.14 * k, 0, 0.1, 0, 0, 0.5);
      }
    },
    render() {
      const f = frameNow();
      if (lights.beam) {
        const on = f < beam.until && f >= beam.from;
        lights.beam.enabled = on;
        if (on) {
          const t = (f - beam.from) / WISP.beam.frames;
          lights.beam.setPosition(beam.x, beam.y + 2.5, beam.z);
          lights.beam.intensity = 3.2 * Math.sin(Math.PI * Math.min(1, t * 1.4)) + 0.2;
        }
      }
      if (lights.absorb) {
        const on = f < glow.until;
        lights.absorb.enabled = on;
        if (on) {
          const a = fighter.actor;
          lights.absorb.setPosition(a.x, a.y + 1.2, a.z);
          lights.absorb.intensity = 1.4 * ((glow.until - f) / 12);
        }
      }
    },
    dispose() {
      for (const off of offs) off();
      lights.beam?.remove?.();
      lights.absorb?.remove?.();
    },
  };
  return api;
}
