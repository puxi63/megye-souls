// W-34h: the look of the stealth arts, the lure and the smoke — on a particle pool of its own with the hit feel's
// program (src/fx/particles.js: the SAME shader and the W-35 flat stylized steps — nothing new to compile) and one more
// src/fx/xray.js instance (the W-29 see-through program, its colour a uniform) for the enemies' outlines. Made by the
// hero (src/actors/player.js) like the spells' FX; nothing allocates per frame.
//
//   const fx = createStealthFx(ctx, { hero: actor, fighter })
//   fx.step(frame)      every simulation step: the emitters, the footprint samples
//   fx.render(alpha)    every render frame: the particle clock, the outlines
//
//   smoke        a grey-brown cloud of slow, growing puffs filling the cloud's disc (world.stealth.smokes) while it lives
//   meld         dark slate wisps round the hero when the shadow meld starts, a few while it holds
//   silent step  pale motes at the feet while it holds
//   track        (stlTrack, and KO-15 within 15 m always for the outline) every enemy within the radius: its OUTLINE
//                through grass, hedges and fog (xray, a pale tracker's green), a faint vision cone on the ground (two
//                edge lines + an arc of marks along its facing) and its fresh FOOTPRINTS (the last 8 s, sampled every
//                0.5 s); the Rider from 60 m at III
//   lure         the stone's landing: a dust ring; a lured enemy: a small yellow flare over its head ("?")
import * as THREE from 'three';
import { createParticles, SHAPE } from './particles.js';
import { createXray } from './xray.js';
import { AI } from '../actors/ai/brain.js';
import { SMOKE } from '../data/skills/stealth.js';

const CAPACITY = 640;
const D2R = Math.PI / 180;
/** The look (linear HDR colours). */
export const STEALTH_FX = Object.freeze({
  smoke: Object.freeze({ every: 3, n: 4, colour: [0.46, 0.44, 0.4], life: [80, 120], size: [1.3, 2.3], grow: 1.6, rise: 0.22 }),
  meld: Object.freeze({ colour: [0.015, 0.02, 0.03], n: 14 }),
  silent: Object.freeze({ colour: [0.75, 0.8, 0.9], every: 12 }),
  track: Object.freeze({ every: 20, outline: 0x9fc890, outlineOpacity: 0.7, cone: [1.6, 1.7, 0.9], cone2: [1.1, 1.2, 0.7], coneLen: 4.5, coneW: 0.1, print: [1.0, 0.9, 0.6], printEvery: 30, printKeep: 16 }),
  lure: Object.freeze({ colour: [2.2, 1.8, 0.6] }),
});

export function createStealthFx(ctx, { hero, fighter }) {
  const bus = ctx.bus;
  const P = createParticles(THREE, { capacity: CAPACITY, seed: 0x9b05688c });
  P.mesh.name = 'fx-stealth';
  ctx.scene?.add(P.mesh);
  P.mesh.visible = true; // (the warm-up sees the pool's draw — the hit particles' program, compiled once either way)
  let s = 0x1f83d9ab;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const stats = { puffs: 0, outlines: 0, cones: 0, prints: 0, lures: 0, melds: 0 };
  const L = STEALTH_FX;
  let lastSpawn = -1e9;
  const now = () => (ctx.clock ? ctx.clock.frame : 0);
  const combat = () => ctx.combat;

  // the outlines: a pale green xray copy of the enemies (shown only where something stands in front of them)
  const xr = ctx.scene ? createXray(THREE, { colour: L.track.outline, opacity: L.track.outlineOpacity }) : null;
  if (xr) {
    xr.group.name = 'w34h-track-outline';
    ctx.scene.add(xr.group);
  }
  const handles = new Map(); // enemy root → handle
  // the footprints: per enemy, a ring of the last positions (sampled every printEvery frames)
  const prints = new Map(); // enemy → { xs, zs, i, n }

  function puff(x, y, z, vx, vy, vz, life, size, grow, c, op = 1, drag = 1.5, grav = 0) {
    P.spawn(SHAPE.puff, x, y, z, vx, vy, vz, life, size, grow, c[0], c[1], c[2], op, drag, grav, 0, 0.6);
    stats.puffs++;
    lastSpawn = now();
  }

  bus.on('combat:stealth', (e) => {
    if (e.id !== fighter.id || e.phase !== 'on') return;
    P.now = now() + 1;
    if (e.art === 'stlShadowMeld') {
      stats.melds++;
      const a = fighter.actor;
      for (let i = 0; i < L.meld.n; i++) {
        const th = rnd() * Math.PI * 2;
        const r = 0.3 + rnd() * 0.6;
        puff(a.x + Math.cos(th) * r, a.y + 0.15 + rnd() * 0.6, a.z + Math.sin(th) * r, Math.cos(th) * 0.5, 0.2 + rnd() * 0.3, Math.sin(th) * 0.5, 30 + rnd() * 20, 0.16 + rnd() * 0.14, 1.6, L.meld.colour, 1, 2.5);
      }
    }
    if (e.art === 'stlTrack') P.ring(fighter.actor.x, fighter.actor.y + 0.05, fighter.actor.z, 0.3);
  });
  bus.on('combat:noise', (e) => {
    P.now = now() + 1;
    P.ring(e.x, e.y + 0.05, e.z, 0.4);
    lastSpawn = now();
  });
  bus.on('ai:lure', (e) => {
    const en = ctx.actors?.enemies?.find((x) => x.id === e.id);
    if (!en) return;
    stats.lures++;
    P.now = now() + 1;
    P.flare(en.actor.x, en.actor.y + 2.15, en.actor.z, 0.35, L.lure.colour[0], L.lure.colour[1], L.lure.colour[2], 40, 1);
    lastSpawn = now();
  });

  function smokeStep(frame) {
    const st = combat()?.stealth;
    if (!st) return;
    const S = L.smoke;
    if (frame % S.every) return;
    for (const c of st.smokes) {
      if (!c.live) continue;
      const fade = Math.min(1, (c.until - frame) / 60);
      const n = Math.max(1, Math.round(S.n * fade));
      for (let i = 0; i < n; i++) {
        const th = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * c.r * 0.85;
        const life = S.life[0] + rnd() * (S.life[1] - S.life[0]);
        puff(c.x + Math.cos(th) * r, c.y + 0.3 + rnd() * 1.6, c.z + Math.sin(th) * r, (rnd() - 0.5) * 0.3, S.rise * (0.5 + rnd()), (rnd() - 0.5) * 0.3, life, S.size[0] + rnd() * (S.size[1] - S.size[0]), S.grow, S.colour, 1, 0.8, -0.05);
      }
    }
  }

  function trackStep(frame) {
    const F = fighter;
    const trackOn = F.trackUntil > frame;
    const R = Math.max(trackOn ? F.trackR || 0 : 0, F.outlineR || 0);
    const enemies = ctx.actors?.enemies || [];
    const T = L.track;
    // the footprint samples (every enemy within 40 m, always — cheap: 2 numbers per sample)
    if (frame % T.printEvery === 0) {
      for (const e of enemies) {
        if (!e.fighter?.alive) continue;
        if (Math.hypot(e.actor.x - F.actor.x, e.actor.z - F.actor.z) > 40) continue;
        let p = prints.get(e);
        if (!p) prints.set(e, (p = { xs: new Float32Array(T.printKeep), zs: new Float32Array(T.printKeep), i: 0, n: 0, lx: 1e9, lz: 1e9 }));
        if (Math.hypot(e.actor.x - p.lx, e.actor.z - p.lz) < 0.4) continue; // (standing: no new print)
        p.xs[p.i] = p.lx = e.actor.x;
        p.zs[p.i] = p.lz = e.actor.z;
        p.i = (p.i + 1) % T.printKeep;
        p.n = Math.min(T.printKeep, p.n + 1);
      }
    }
    for (const e of enemies) {
      const root = e.root;
      if (!root || !xr) continue;
      const d = Math.hypot(e.actor.x - F.actor.x, e.actor.z - F.actor.z);
      const rider = /rider/.test(e.def?.id || '');
      const within = e.fighter?.alive && (d <= R || (trackOn && rider && d <= (F.trackRiderR || 0)));
      let h = handles.get(root);
      if (within && !h) {
        h = xr.attach(root);
        handles.set(root, h);
      }
      if (h) h.set(!!within);
      if (!within || !trackOn || frame % T.every !== 0) continue;
      // the vision cone on the ground (sight half-angle) + the arc
      stats.cones++;
      const y = e.actor.y + 0.06;
      const yaw = e.actor.yaw;
      const half = AI.sightHalfDeg * D2R * 0.55;
      for (const sgn of [-1, 1]) {
        const a = yaw + sgn * half;
        const dx = Math.sin(a);
        const dz = Math.cos(a);
        P.slash(e.actor.x + dx * T.coneLen * 0.5, y, e.actor.z + dz * T.coneLen * 0.5, dx, 0, dz, T.coneLen, T.coneW, T.cone[0], T.cone[1], T.cone[2], T.every + 6, 1);
      }
      for (let k = -3; k <= 3; k++) {
        const a = yaw + (k / 3) * half;
        P.flare(e.actor.x + Math.sin(a) * T.coneLen, y, e.actor.z + Math.cos(a) * T.coneLen, 0.26, T.cone2[0], T.cone2[1], T.cone2[2], T.every + 6, 1);
      }
      // the footprints (the last samples, the oldest faintest)
      const p = prints.get(e);
      if (p) {
        for (let k = 0; k < p.n; k++) {
          const j = (p.i - 1 - k + T.printKeep * 2) % T.printKeep;
          const fade = 1 - k / p.n;
          P.flare(p.xs[j], e.actor.y + 0.04, p.zs[j], 0.2, T.print[0] * fade, T.print[1] * fade, T.print[2] * fade, T.every + 6, 0.9);
          stats.prints++;
        }
      }
      // a mark over the head (seen also where nothing hides it)
      P.flare(e.actor.x, e.actor.y + 2.1, e.actor.z, 0.22, T.cone[0], T.cone[1], T.cone[2], T.every + 6, 0.8);
      lastSpawn = frame;
    }
    stats.outlines = 0;
    for (const h of handles.values()) if (h.on) stats.outlines++;
  }

  function silentStep(frame) {
    if (!(fighter.silentUntil > frame) || frame % L.silent.every) return;
    const a = fighter.actor;
    puff(a.x + (rnd() - 0.5) * 0.5, a.y + 0.05, a.z + (rnd() - 0.5) * 0.5, 0, 0.25, 0, 30, 0.12, 1.5, L.silent.colour, 0, 2);
  }

  function meldStep(frame) {
    if (!(fighter.meldUntil > frame) || frame % 8) return;
    const a = fighter.actor;
    puff(a.x + (rnd() - 0.5) * 0.8, a.y + 0.2 + rnd() * 0.5, a.z + (rnd() - 0.5) * 0.8, 0, 0.2, 0, 26, 0.14, 1.5, L.meld.colour, 1, 2);
  }

  return {
    stats,
    particles: P,
    step(frame) {
      P.now = frame + 1;
      smokeStep(frame);
      trackStep(frame);
      silentStep(frame);
      meldStep(frame);
    },
    render() {
      const t = now();
      // the pool's draw only while something lives (the longest life ~110 f)
      P.mesh.visible = t - lastSpawn < 130 || t < 4;
      P.update(t);
      if (xr) xr.update();
    },
    dispose() {
      P.dispose();
      if (xr) xr.group.removeFromParent();
    },
  };
}

export { SMOKE };
