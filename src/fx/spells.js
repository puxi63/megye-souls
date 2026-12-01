// The spells' FX and sound (W-17d; W-21c: K-30 visible casting, K-31 the experience, K-40 the weapons) on the W-10
// pipeline: the particle program of the hit feel (src/fx/particles.js — a pool of its own, the SAME shader: no new
// program), the area's local lights (src/render/locallights.js: uniforms only), the spells' own sound bank
// (assets/audio/sfx/spells) through src/audio/sfx.js. The impacts themselves are 'combat:hit' events
// (src/combat/spells.js): the flare, the surface's particles, the sound, the flash and the hit life of every target come
// from hit.js / hitlife.js as for a blow.
//
//   const fx = createSpellFx(ctx, { hero, fighter, staffTip: () => Vector3 | null });   (src/actors/player.js)
//   fx.step(frame)     every simulation step (the hero's stepAnim): the emitters
//   fx.render(alpha)   every render frame (the particle clock, the lights, the fog)
//
//   wind-up   the gather sound; the CHARGE: motes in the spell's colour drawn in to the staff head, a growing glow there
//             and a light in the spell's colour (K-30)
//   release   a RUNE flash: a ring of light with Elbereth's seven-pointed star across the staff head, facing forward
//   fire      a FIREBALL: a hot core, flame puffs and SMOKE trailing behind, embers, its own light that lights the
//             ground on its way; the impact: a big flare, a fire burst, a smoke cloud, embers, a dust ring, a flash of
//             light (the close variant: the old flame jet with its moving light)
//   lightning a bright bolt: a jagged line of light from where it was to where it is, sparks, a cold-white light; the
//             impact: a flash, sparks, short forks
//   light     a white burst at the staff head (a big flare, rays), the strong staff light (player.js) and the fog
//             thinned for its 10 s; the undead it reaches BURN: white embers rise from them for a while
//   Elbereth  the call: the star-silver ring rolling out over the ground; the LIGHT SHIELD: a shell of slow star motes
//             round the hero for its 6 s, a pale light on him; a repelled grasp flashes
//   song      golden-green motes rising round the hero while he sings, a slow golden ring to 12 m at the release
//   weapons   the blade glows in the spell's colour while a lasting effect holds (the shield), golden while a heavy
//             attack is charged; a white-gold glint at the shield (or the parrying dagger) when a parry's window opens
//   wisps     src/fx/wisps.js on this pool (the kill motes, the recovered pile, the rest beam)
// Nothing allocates per frame; the random numbers come from a private generator (never the gameplay rng).
//
// W-34b: the INVOCATIONS (src/combat/spells.js, `inv: true` events — no staff: the effects leave the LEFT HAND, the
// torch's flame for the torch fire) on the same pool and lights (INV_FX):
//   Elbereth   the call's star-silver ring to its level's radius, the rune flash at the hand, the light shield (ward)
//   torch fire the flame jet from the torch (its light), III: the burning patch on the ground for 3 s
//   athelas    green-white motes rising round the hero through the channel, a soft green flash at the hands, a
//              healing shimmer while the heal runs
//   elven light the white burst at the hand, then the lasting aura: a slow ring of white motes at its radius, a pale
//              light on the hero (lights.aura) and the fog thinned as by the staff light
// W-34g: the invocations II on the same pool (the W-35 flat steps come with its program — nothing new to compile):
//   Elendil    a gold shock ring to the cry's radius, sparks from the raised blade; gold motes on the hero while the
//              buff holds (brighter under the empowered hyper armour)
//   Gilthoniel a silver ring at the song's start, motes turning on the circle's edge and stars rising inside
//   blade ward a blue flash along the blade, then the thin blue rune light on it while the ward holds
//   watch fire sparks at the spot; a real campfire of the area's fire set (ctx.atmos.fires, 2 kept unlit until used:
//              the flat flames, its light, the wolves' campfire rule) + embers and a faint spark ring on the circle
import * as THREE from 'three';
import { createSfx } from '../audio/sfx.js';
import { invRow } from '../data/invocations.js';
import { SPELLS } from '../data/spells.js';
import { STAFF_HEAD_Y } from '../combat/spells.js';
import { isParrying } from '../combat/actions.js';
import { createParticles, SHAPE } from './particles.js';
import { createWisps } from './wisps.js';

/** The look of each spell (linear HDR colours: > 1 blooms). */
export const SPELL_FX = Object.freeze({
  'elbereth-call': Object.freeze({ color: [1.0, 1.25, 1.8], haze: [0.3, 0.36, 0.5], ring: 56, ringSize: 0.26, spark: [2.0, 2.4, 3.2], sound: 's_call', light: 0xb8d0ff }),
  'staff-light': Object.freeze({ color: [2.6, 2.6, 2.9], burst: 2.4, rays: 26, sound: 's_light', glowSound: 's_glow', light: Object.freeze({ color: 0xe8f0ff, intensity: 3.2, radius: 14, frames: 24 }), ember: [3.2, 3.0, 2.4] }),
  'staff-fire': Object.freeze({ color: [4.2, 1.7, 0.45], perFrame: 6, speed: [8, 11], spread: 9, sound: 's_fire', light: Object.freeze({ color: 0xff8a3a, intensity: 2.0, radius: 7 }), boltLight: 0xff7a2a }),
  // W-23: the lightning's own recorded crackle (a synthesized bank falls back to s_light at 1.7×, src/audio/sfx.js FALLBACK)
  'staff-lightning': Object.freeze({ color: [3.0, 4.2, 6.2], sound: 's_bolt', rate: 1, boltLight: 0xa8d8ff }),
  'bombadil-song': Object.freeze({ color: [1.4, 1.15, 0.45], haze: [0.42, 0.36, 0.14], ring: 72, ringSize: 0.3, motes: [1.1, 1.5, 0.55], sound: 's_song' }),
});
/** W-34b: the invocations' own looks (HDR); the shared parts come from SPELL_FX[row.fx]. */
export const INV_FX = Object.freeze({
  invElbereth: Object.freeze({ color: [1.0, 1.25, 1.8], hex: 0xb8d0ff }),
  invTorchFire: Object.freeze({ color: [4.2, 1.7, 0.45], hex: 0xff8a3a }),
  invAthelas: Object.freeze({ color: [0.95, 1.7, 0.85], motes: [0.6, 1.3, 0.5], haze: [0.18, 0.3, 0.14], hex: 0x9ad88a, sound: 's_glow' }),
  invElvenLight: Object.freeze({ color: [2.6, 2.6, 2.9], motes: [1.6, 1.7, 2.1], hex: 0xe8f0ff, light: Object.freeze({ intensity: 1.7, radiusK: 1.9 }), fog: 0.5 }),
  // W-34g: the invocations II (the W-35 flat look comes from the shared pool's program)
  invElendilCry: Object.freeze({ color: [3.0, 2.2, 0.9], motes: [2.2, 1.6, 0.6], haze: [0.4, 0.3, 0.12], hex: 0xffd27a }),
  invGilthoniel: Object.freeze({ color: [1.5, 1.8, 2.8], motes: [1.3, 1.6, 2.6], haze: [0.2, 0.24, 0.4], hex: 0xc8d8ff }),
  invBladeWard: Object.freeze({ color: [0.9, 1.7, 3.4], motes: [0.8, 1.5, 3.0], hex: 0x8fc4ff }),
  invWatchFire: Object.freeze({ color: [3.6, 1.8, 0.5], motes: [3.2, 1.4, 0.35], hex: 0xffb05c }),
});
/** W-21c: the bolt and impact looks (sizes m, lives f). */
export const BOLT_FX = Object.freeze({
  fire: Object.freeze({ core: 0.5, inner: 0.22, puffs: 4, smoke: 1, light: 2.6, lightR: 9, impact: Object.freeze({ flare: 3.0, puffs: 44, smoke: 18, embers: 26, light: 7, lightR: 12, frames: 30 }) }),
  bolt: Object.freeze({ core: 0.42, width: 0.07, sparks: 2, light: 3.0, lightR: 10, impact: Object.freeze({ flare: 1.9, sparks: 30, forks: 7, light: 6, lightR: 11, frames: 16 }) }),
});
/** Pool capacity: the song's rings, the jet, two bolts with their trails, a fireball's blast, the wisps, the ward. */
const CAPACITY = 1280;
const FOG_EASE = 0.06; // per frame towards the target fog factor
/** The burning undead (the light's embers): slots and frames. */
const BURN = Object.freeze({ slots: 6, frames: 70 });
/** The weapon glow colours (HDR): the shield's star-light, a charged heavy's gold. */
const GLOW = Object.freeze({ ward: [1.3, 1.65, 2.6], charge: [3.2, 2.2, 0.8], wardHex: 0xb8d0ff, chargeHex: 0xffc070 });

export function createSpellFx(ctx, { hero, fighter, staffTip }) {
  const bus = ctx.bus;
  const sfx = createSfx(ctx, { url: 'assets/audio/sfx/spells/spells.json', seed: 0x6a09e667 });
  const P = createParticles(THREE, { capacity: CAPACITY, seed: 0x3c6ef372 });
  P.mesh.name = 'fx-spells';
  ctx.scene?.add(P.mesh);
  // the warm-up must see the pool's draw (the same program as the hit particles: compiled once either way)
  P.mesh.visible = true;
  let s = 0x510e527f;
  const rnd = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const stats = { casts: 0, releases: 0, spawned: 0, grabBreaks: 0, sounds: 0, fog: 1, runes: 0, bolts: 0, impacts: 0, burns: 0, wardFrames: 0, glowFrames: 0, parryFlashes: 0, chargeFrames: 0 };
  /** Live effects: the fire jet (until), the song (from / until), the light's flash light (until), the cast. */
  const live = { fireUntil: -1, songFrom: -1, songUntil: -1, flashUntil: -1, flashFrom: -1, castAt: -1, castId: null, impactFrom: -1, impactUntil: -1, impactKind: null, impactI: 0, impactR: 0, wardEndAt: -1,
    // W-34b: the invocations — the jet from the hand, the athelas channel, the aura, the ground fire, the cast colour
    jetHand: false, athelasFrom: -1, athelasUntil: -1, castColor: null, ground: [{ x: 0, y: 0, z: 0, r: 0, until: -1 }, { x: 0, y: 0, z: 0, r: 0, until: -1 }] };
  const invStats = { casts: 0, releases: 0, auraFrames: 0, healFrames: 0, groundFrames: 0, cryFrames: 0, songFrames: 0, campFrames: 0 };
  const frameNow = () => (ctx.clock ? ctx.clock.frame : hero.frame || 0);
  const TIP = new THREE.Vector3();
  const V = new THREE.Vector3();
  const V2 = new THREE.Vector3();
  const wisps = createWisps(ctx, { fighter, particles: P });

  // --- the lights (only where the area has an atmosphere: ctx.atmos)
  const lights = { fire: null, flash: null, bolt: [null, null], impact: null, ward: null, charge: null, blade: null, aura: null };
  let bladeHex = 0;
  let chargeHex = 0;
  let impactHex = 0;
  function ensureLights() {
    const L = ctx.atmos?.lights;
    if (!L || lights.fire) return;
    const f = SPELL_FX['staff-fire'].light;
    const b = SPELL_FX['staff-light'].light;
    const mk = (color, radius, flicker, glow) => {
      const h = L.add({ position: [0, -100, 0], color, intensity: 0, radius, flicker, glow, kind: 'spell' });
      h.enabled = false;
      return h;
    };
    lights.fire = mk(f.color, f.radius, 0.2, 1);
    lights.fire.kind = 'fire';
    lights.flash = mk(b.color, b.radius, 0.02, 1);
    lights.bolt[0] = mk(0xff7a2a, BOLT_FX.fire.lightR, 0.12, 1);
    lights.bolt[1] = mk(0xa8d8ff, BOLT_FX.bolt.lightR, 0.05, 1);
    lights.impact = mk(0xff7a2a, 12, 0.1, 1);
    lights.ward = mk(GLOW.wardHex, 5, 0.04, 0.7);
    lights.charge = mk(0xffffff, 3.5, 0.05, 0.8);
    lights.blade = mk(GLOW.wardHex, 3, 0.04, 0.6);
    lights.aura = mk(INV_FX.invElvenLight.hex, 8, 0.03, 0.8); // W-34b: the elven light's aura on the hero
  }
  const setHex = (h, hex, cur) => {
    if (h && hex !== cur) h.setColor(hex);
    return hex;
  };

  // --- the fog thinned while the staff light shines (the atmosphere's fog density uniform after its own update)
  const fog = { k: 1, patched: false };
  function patchFog() {
    const at = ctx.atmos;
    if (!at || fog.patched || !at.uniforms?.uSoulsFog) return;
    fog.patched = true;
    const upd = at.update.bind(at);
    at.update = (camera, dtS) => {
      upd(camera, dtS);
      if (fog.k < 0.999) at.uniforms.uSoulsFog.value[3] *= fog.k; // d0: the density at the floor
    };
  }

  const play = (id, x, y, z, db = 0, rate = 1) => {
    sfx.play(id, x, y, z, db, rate);
    stats.sounds++;
  };
  const tipOr = (out) => {
    const p = staffTip ? staffTip() : null;
    if (p) return out.copy(p);
    const a = fighter.actor;
    return out.set(a.x + Math.sin(a.yaw) * 0.45, a.y + STAFF_HEAD_Y, a.z + Math.cos(a.yaw) * 0.45);
  };
  /** W-34b: the left hand (the invocations' origin) — the torch's flame when it burns there, else the hand socket. */
  const handOr = (out) => {
    const w = hero.weapons;
    const fl = w && w.flame;
    if (fl && fl.visible && fighter.off && fighter.off.class === 'torch') {
      fl.updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(fl.matrixWorld);
    }
    const s = hero.character?.sockets?.get?.('weapon_l');
    if (s) {
      s.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(s.matrixWorld);
      if (out.y > fighter.actor.y + 0.3) return out;
    }
    return tipOr(out);
  };
  /** The origin of a cast's motes / the jet: the hand for an invocation, the staff head for a spell. */
  const originOr = (out) => (fighter.act.kind === 'cast' && fighter.act.row?.inv ? handOr(out) : live.jetHand ? handOr(out) : tipOr(out));
  const spawn = (shape, x, y, z, vx, vy, vz, life, size, grow, r, g, b, op, drag, grav, stretch, w) => {
    P.spawn(shape, x, y, z, vx, vy, vz, life, size, grow, r, g, b, op, drag, grav, stretch, w);
    stats.spawned++;
  };

  /**
   * A ring of light rolling out over the ground from (x, z) to r1 over `frames`: soft flares on the wave front and a
   * faint haze of additive puffs behind it.
   */
  function ring(x, y, z, r0, r1, frames, n, size, c, haze, life) {
    const sp = ((r1 - r0) / frames) * 60;
    const a0 = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.3 * rnd()) / n) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      spawn(SHAPE.flare, x + cx * r0, y + 0.1 + 0.15 * rnd(), z + cz * r0, cx * sp, 0.2, cz * sp, life, size * (0.8 + 0.4 * rnd()), 0.6, c[0], c[1], c[2], 0, 0.1, 0, 0, 0.9);
      if (i % 2 === 0) spawn(SHAPE.puff, x + cx * r0, y + 0.18, z + cz * r0, cx * sp * 0.92, 0.25, cz * sp * 0.92, life + 6, size * 1.8, 1.8, haze[0], haze[1], haze[2], 0, 0.25, -0.2, 0, 0.35);
    }
  }

  /** Sparks / rays from a point, along random directions (up-biased). */
  function rays(x, y, z, n, speed, life, size, c, up = 0.3) {
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(1 - 2 * rnd());
      const dx = Math.sin(ph) * Math.cos(th);
      const dy = Math.cos(ph) * 0.7 + up;
      const dz = Math.sin(ph) * Math.sin(th);
      const v = speed * (0.6 + 0.4 * rnd());
      spawn(SHAPE.streak, x, y, z, dx * v, dy * v, dz * v, life, size, 0.5, c[0], c[1], c[2], 0, 2.5, 1.5, 0.03, 0.5);
    }
  }

  /**
   * W-21c (K-30): the rune flash at the release — a ring of flares (radius 0.55 m) standing across the staff head,
   * facing the cast's direction, with the seven points of Elbereth's star inside and a hot centre; it swells and fades.
   */
  function rune(x, y, z, yaw, c) {
    const rx = Math.cos(yaw); // the ring's plane: the right vector and up
    const rz = -Math.sin(yaw);
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const u = Math.cos(a);
      const v = Math.sin(a);
      const R = 0.55;
      spawn(SHAPE.flare, x + rx * u * R, y + v * R, z + rz * u * R, rx * u * 0.9, v * 0.9, rz * u * 0.9, 16, 0.1, 0.4, c[0], c[1], c[2], 0, 2, 0, 0, 1);
    }
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
      const u = Math.cos(a);
      const v = -Math.sin(a);
      for (let k = 1; k <= 2; k++) {
        const R = 0.17 * k;
        spawn(SHAPE.flare, x + rx * u * R, y + v * R, z + rz * u * R, rx * u * 0.5, v * 0.5, rz * u * 0.5, 14, 0.07, 0.4, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0, 2, 0, 0, 1);
      }
    }
    P.flare(x, y, z, 0.9, c[0] * 1.4, c[1] * 1.4, c[2] * 1.4, 10, 1.3);
    stats.runes++;
  }

  // --- the burning undead (the light's embers): fixed slots
  const burns = [];
  for (let i = 0; i < BURN.slots; i++) burns.push({ v: null, until: -1 });
  function fighterById(id) {
    const F = ctx.combat?.fighters;
    if (!F) return null;
    for (let i = 0; i < F.length; i++) if (F[i].id === id) return F[i];
    return null;
  }

  // --- the bolts' launch points (by pool slot) — the lightning's whole path is drawn at its impact
  const boltFrom = [];
  for (let i = 0; i < 8; i++) boltFrom.push({ pid: -1, x: 0, y: 0, z: 0 });
  const slotOf = (pid) => {
    const B = ctx.combat?.spells?.bolts;
    if (!B) return -1;
    for (let i = 0; i < B.length; i++) if (B[i].pid === pid) return i;
    return -1;
  };
  /** A jagged line of light from (x0, y0, z0) to (x1, y1, z1): segments ~0.7 m, offset across, a few short forks. */
  function jagged(x0, y0, z0, x1, y1, z1, c) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const L = Math.hypot(dx, dy, dz) || 1e-3;
    const n = Math.max(3, Math.min(28, Math.round(L / 0.7)));
    const sx = -dz / L; // across (horizontal)
    const sz = dx / L;
    let px = x0;
    let py = y0;
    let pz = z0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const j = i === n ? 0 : (rnd() - 0.5) * 0.45;
      const k = i === n ? 0 : (rnd() - 0.5) * 0.35;
      const qx = x0 + dx * t + sx * j;
      const qy = y0 + dy * t + k;
      const qz = z0 + dz * t + sz * j;
      const ex = qx - px;
      const ey = qy - py;
      const ez = qz - pz;
      const el = Math.hypot(ex, ey, ez) || 1e-3;
      P.slash((px + qx) / 2, (py + qy) / 2, (pz + qz) / 2, ex / el, ey / el, ez / el, el * 1.04, 0.075, c[0], c[1], c[2], 9, 1.3);
      if (i % 4 === 2) P.slash(qx + sx * 0.25, qy - 0.15, qz + sz * 0.25, sx + (rnd() - 0.5), -0.4, sz + (rnd() - 0.5), 0.5, 0.035, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 6, 1);
      px = qx;
      py = qy;
      pz = qz;
    }
    stats.spawned += n + (n >> 2);
  }

  // --- the bolts' impact
  function impact(e) {
    ensureLights();
    const f = frameNow();
    P.now = f + 1;
    const fire = e.spell === 'staff-fire';
    const look = SPELL_FX[e.spell];
    const c = look.color;
    const x = e.x;
    const y = e.y;
    const z = e.z;
    stats.impacts++;
    if (fire) {
      const I = BOLT_FX.fire.impact;
      P.flare(x, y, z, I.flare, 2.8, 0.95, 0.2, 16, 1);
      P.flare(x, y, z, I.flare * 0.35, 3.6, 2.2, 0.8, 8, 1);
      for (let i = 0; i < I.puffs; i++) {
        const th = rnd() * Math.PI * 2;
        const ph = Math.acos(1 - 2 * rnd());
        const sp = 2.5 + 5 * rnd();
        const dx = Math.sin(ph) * Math.cos(th);
        const dy = Math.abs(Math.cos(ph)) * 0.8 + 0.2;
        const dz = Math.sin(ph) * Math.sin(th);
        const hot = 0.35 + 0.35 * rnd();
        spawn(SHAPE.puff, x, y, z, dx * sp, dy * sp, dz * sp, 18 + ((rnd() * 16) | 0), 0.22 + 0.2 * rnd(), 3.2, c[0] * hot, c[1] * hot * 0.8, c[2] * hot * 0.6, 0, 4, -1.5, 0, 0.8);
      }
      for (let i = 0; i < I.smoke; i++) {
        const th = rnd() * Math.PI * 2;
        const sp = 0.6 + 1.6 * rnd();
        spawn(SHAPE.puff, x + Math.cos(th) * 0.3, y + 0.2, z + Math.sin(th) * 0.3, Math.cos(th) * sp, 0.8 + 1.2 * rnd(), Math.sin(th) * sp, 60 + ((rnd() * 40) | 0), 0.35 + 0.3 * rnd(), 3.8, 0.09, 0.08, 0.075, 1, 1.6, -0.6, 0, 0.55);
      }
      rays(x, y, z, I.embers, 7, 30, 0.018, [4.6, 1.6, 0.3], 0.5);
      P.ring(x, y - 0.2, z, 0.8);
      play('s_fire', x, y, z, 2, 0.72);
      impactHex = setHex(lights.impact, 0xff7a2a, impactHex);
      live.impactI = I.light;
      live.impactR = I.lightR;
      live.impactUntil = f + I.frames;
    } else {
      const I = BOLT_FX.bolt.impact;
      // the whole jagged bolt from where it left the staff to the impact, for a few frames (the iconic lightning look)
      const o = e.pidSlot >= 0 ? boltFrom[e.pidSlot] : null;
      if (o && o.pid === e.pid) jagged(o.x, o.y, o.z, x, y, z, c);
      P.flare(x, y, z, I.flare, c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, 10, 1.2);
      P.flare(x, y, z, I.flare * 0.35, 7, 7, 7, 6, 1);
      rays(x, y, z, I.sparks, 10, 14, 0.016, c, 0.2);
      for (let i = 0; i < I.forks; i++) {
        const th = rnd() * Math.PI * 2;
        const dy = (rnd() - 0.4) * 0.8;
        const L = 0.5 + 0.8 * rnd();
        P.slash(x + Math.cos(th) * L * 0.5, y + dy * L * 0.5, z + Math.sin(th) * L * 0.5, Math.cos(th), dy, Math.sin(th), L, 0.035, c[0], c[1], c[2], 7, 1);
        stats.spawned++;
      }
      play('s_bolt_hit', x, y, z, -2, 1); // W-23 (was s_light at 2.1×; the fallback still is)
      impactHex = setHex(lights.impact, 0xa8d8ff, impactHex);
      live.impactI = I.light;
      live.impactR = I.lightR;
      live.impactUntil = f + I.frames;
    }
    live.impactFrom = f;
    if (lights.impact) lights.impact.setPosition(x, y + 0.3, z);
  }

  // --- the events
  const offs = [];
  /** W-34b: an invocation's cast / release (the hand as the origin; the shared looks by row.fx). */
  function invEvent(e) {
    const f = frameNow();
    P.now = f + 1;
    ensureLights();
    handOr(TIP);
    const own = INV_FX[e.id];
    // (W-34f: an empowered invocation — the running cast's own row: the 10 m ring, the 6 m flame, the 8 m light)
    const cur = fighter.act && fighter.act.row;
    const row = cur && cur.inv === e.id && cur.focusEmp ? cur : invRow(e.id, e.level || 1);
    const look = SPELL_FX[row.fx] || null;
    if (e.phase === 'cast') {
      stats.casts++;
      invStats.casts++;
      live.castAt = f;
      live.castId = e.id;
      live.castColor = own.color;
      chargeHex = setHex(lights.charge, own.hex, chargeHex);
      play('s_gather', e.x, e.y + 1.4, e.z, -4);
      if (e.id === 'invAthelas') {
        live.athelasFrom = f;
        live.athelasUntil = f + row.S + row.A + row.R;
        play(own.sound, e.x, e.y + 1.2, e.z, -6, 0.8);
      }
      return;
    }
    if (e.phase !== 'release') return;
    stats.releases++;
    invStats.releases++;
    live.castAt = -1;
    const c = own.color;
    if (e.id === 'invElbereth') {
      rune(TIP.x, TIP.y, TIP.z, fighter.actor.yaw, c);
      play(look.sound, TIP.x, TIP.y, TIP.z, 0, 1);
      const ar = row.area;
      ring(e.x, e.y, e.z, ar.r0, ar.r1, row.A, Math.round(look.ring * (ar.r1 / 5.5)), look.ringSize, c, look.haze, row.A + 14);
      rays(TIP.x, TIP.y, TIP.z, 18, 4, 20, 0.02, look.spark, 0.6);
      P.flare(TIP.x, TIP.y, TIP.z, 0.5, c[0], c[1], c[2], 10, 1);
    } else if (e.id === 'invTorchFire') {
      live.jetHand = true;
      live.fireUntil = f + row.A;
      P.flare(TIP.x, TIP.y, TIP.z, 0.8, 3.4, 1.4, 0.4, 10, 1.1);
      play(look.sound, TIP.x, TIP.y, TIP.z, 0, 1);
    } else if (e.id === 'invAthelas') {
      P.flare(TIP.x, TIP.y, TIP.z, 0.7, c[0], c[1], c[2], 16, 1);
      rays(TIP.x, TIP.y, TIP.z, 14, 2.2, 22, 0.018, own.motes, 0.6);
      ring(e.x, e.y, e.z, 0.4, 2.2, 24, 28, 0.18, own.motes, own.haze, 40);
      play('s_glow', TIP.x, TIP.y, TIP.z, -2, 1.1);
    } else if (e.id === 'invElvenLight') {
      P.flare(TIP.x, TIP.y, TIP.z, look.burst, c[0], c[1], c[2], 18, 1.2);
      P.flare(TIP.x, TIP.y, TIP.z, look.burst * 0.45, 4, 4, 4.4, 8, 1);
      rays(TIP.x, TIP.y, TIP.z, look.rays, 9, 14, 0.025, c, 0);
      ring(e.x, e.y, e.z, 0.6, row.aura.r, 30, 48, 0.22, own.motes, [0.3, 0.32, 0.4], 44);
      live.flashFrom = f;
      live.flashUntil = f + look.light.frames;
      play(look.sound, TIP.x, TIP.y, TIP.z, 0, 1);
      play(look.glowSound, TIP.x, TIP.y, TIP.z, -8);
      patchFog();
    } else if (e.id === 'invElendilCry') {
      // W-34g: the war-cry - a gold shock ring rolling to its radius, sparks from the raised blade, a flash
      bladeGlow(c, 0.16, 6, 1.4);
      const ar = row.area;
      ring(e.x, e.y, e.z, ar.r0, ar.r1, Math.max(8, row.A), Math.round(40 * (ar.r1 / 5)), 0.24, c, own.haze, row.A + 16);
      rays(e.x, e.y + 1.9, e.z, 22, 5, 18, 0.022, own.motes, 0.9);
      P.flare(e.x, e.y + 1.9, e.z, 1.0, c[0], c[1], c[2], 12, 1.1);
      play('s_call', e.x, e.y + 1.6, e.z, 0, 0.82);
    } else if (e.id === 'invBladeWard') {
      // W-34g: the rune wakes on the blade - a blue flash along the edge and a shower of motes
      if (bladeGlow(c, 0.18, 8, 1.6)) {
        rays(V2.x, V2.y, V2.z, 16, 2.5, 22, 0.016, own.motes, 0.3);
        P.flare(V2.x, V2.y, V2.z, 0.6, c[0], c[1], c[2], 12, 1);
      }
      play('s_glow', e.x, e.y + 1.3, e.z, -2, 1.3);
    } else if (e.id === 'invWatchFire') {
      // W-34g: the fire caught - a burst of sparks at the spot (the campfire itself: combat:watchFire)
      rays(e.x + Math.sin(e.yaw) * 1.2, e.y + 0.3, e.z + Math.cos(e.yaw) * 1.2, 20, 3, 22, 0.016, own.motes, 0.6);
      play('s_fire', e.x, e.y + 0.4, e.z, -4, 0.9);
    } else if (e.id === 'invGilthoniel') {
      // W-34g: the song begins - a soft silver ring to the circle's radius (the circle itself: tick)
      ring(e.x, e.y, e.z, 0.4, row.channel.r, 24, 36, 0.18, own.motes, own.haze, 40);
      play('s_song', e.x, e.y + 1.5, e.z, -6, 1.15);
    }
  }
  // W-34g: the watch fire's campfires - real fires of the area's fire set (ctx.atmos.fires: the flat flames, the light,
  // the wolves' own campfire rule, warmAt), two kept unlit until used; else the particle flames only
  const camp = { fires: [null, null], live: [false, false], x: [0, 0], y: [0, 0], z: [0, 0], r: [0, 0], tried: false };
  function ensureCampFires() {
    const F = ctx.atmos?.fires;
    if (!F || camp.tried) return;
    camp.tried = true;
    for (let i = 0; i < 2; i++) {
      try {
        camp.fires[i] = F.add({ position: [0, -100, 0], kind: 'campfire', lit: false, size: 0.7 });
      } catch (err) {
        console.warn('spells fx: no campfire slot', err);
      }
    }
  }
  offs.push(bus.on('combat:watchFire', (e) => {
    const i = e.idx | 0;
    if (i < 0 || i > 1) return;
    ensureCampFires();
    const fi = camp.fires[i];
    if (e.phase === 'lit') {
      camp.live[i] = true;
      camp.x[i] = e.x;
      camp.y[i] = e.y;
      camp.z[i] = e.z;
      camp.r[i] = e.r;
      if (fi) {
        fi.setPosition(e.x, e.y, e.z);
        fi.light.setPosition?.(e.x, e.y + (fi.lightY ?? 0.6), e.z);
        fi.setLit(true);
      }
      P.now = frameNow() + 1;
      ring(e.x, e.y, e.z, 0.3, e.r, 26, 32, 0.16, INV_FX.invWatchFire.motes, [0.3, 0.16, 0.05], 36);
    } else if (e.phase === 'out') {
      camp.live[i] = false;
      if (fi) fi.setLit(false);
      P.now = frameNow() + 1;
      spawn(SHAPE.puff, e.x, e.y + 0.3, e.z, 0, 0.8, 0, 50, 0.4, 2.2, 0.12, 0.11, 0.1, 0, 0.6, -0.3, 0, 0.5);
    }
  }));
  offs.push(bus.on('combat:invocation', (e) => {
    if (e.fid !== fighter.id || e.phase !== 'groundFire') return;
    const g = live.ground[0].until < frameNow() ? live.ground[0] : live.ground[1];
    g.x = e.x;
    g.y = e.y;
    g.z = e.z;
    g.r = e.r;
    g.until = e.until;
  }));
  offs.push(bus.on('combat:spell', (e) => {
    if (e.fid !== fighter.id) return;
    if (e.inv) {
      invEvent(e);
      return;
    }
    live.castColor = null;
    live.jetHand = false;
    const f = frameNow();
    P.now = f + 1;
    ensureLights();
    tipOr(TIP);
    const look = SPELL_FX[e.id];
    if (e.phase === 'cast') {
      stats.casts++;
      live.castAt = f;
      live.castId = e.id;
      chargeHex = setHex(lights.charge, SPELL_FX[e.id]?.boltLight || (e.id === 'elbereth-call' ? 0xb8d0ff : e.id === 'bombadil-song' ? 0xe2c96a : 0xe8f0ff), chargeHex);
      play('s_gather', e.x, e.y + 1.4, e.z, -4);
      if (e.id === 'bombadil-song') {
        // the song starts with the wind-up (the hero sings through S)
        play(look.sound, e.x, e.y + 1.6, e.z, 0);
        live.songFrom = f;
        live.songUntil = f + SPELLS[e.id].S + SPELLS[e.id].A;
      }
      return;
    }
    if (e.phase === 'glow') {
      play(look.glowSound, TIP.x, TIP.y, TIP.z, -8);
      patchFog();
      return;
    }
    if (e.phase === 'release' || e.phase === 'grabBreak') {
      stats.releases++;
      if (e.phase === 'grabBreak') stats.grabBreaks++;
      const row = SPELLS[e.id];
      const A = e.phase === 'grabBreak' ? 6 : row.A;
      live.castAt = -1;
      rune(TIP.x, TIP.y, TIP.z, fighter.actor.yaw, look.color);
      if (e.id !== 'bombadil-song' || e.phase === 'grabBreak') play(look.sound, TIP.x, TIP.y, TIP.z, 0, look.rate || 1);
      if (e.id === 'elbereth-call' || e.id === 'bombadil-song') {
        const ar = row.area;
        const n = look.ring;
        ring(e.x, e.y, e.z, ar.r0, ar.r1, A, n, look.ringSize, look.color, look.haze, A + 14);
        if (e.id === 'elbereth-call') rays(TIP.x, TIP.y, TIP.z, 18, 4, 20, 0.02, look.spark, 0.6);
        else ring(e.x, e.y, e.z, ar.r0, ar.r1 * 0.6, A, Math.round(n / 2), look.ringSize * 0.8, look.motes, look.haze, A + 20);
        P.flare(TIP.x, TIP.y, TIP.z, 0.5, look.color[0], look.color[1], look.color[2], 10, 1);
      } else if (e.id === 'staff-light') {
        P.flare(TIP.x, TIP.y, TIP.z, look.burst, look.color[0], look.color[1], look.color[2], 18, 1.2);
        P.flare(TIP.x, TIP.y, TIP.z, look.burst * 0.45, 4, 4, 4.4, 8, 1);
        rays(TIP.x, TIP.y, TIP.z, look.rays, 9, 14, 0.025, look.color, 0);
        live.flashFrom = f;
        live.flashUntil = f + look.light.frames;
      } else if (e.id === 'staff-fire' && e.variant === 'close') {
        live.fireUntil = f + A;
      }
    }
  }));
  offs.push(bus.on('combat:spellBolt', (e) => {
    if (e.fid !== fighter.id) return;
    if (e.phase === 'launch') {
      stats.bolts++;
      // remember where it left (the lightning's whole path is drawn at its impact)
      const slot = slotOf(e.pid);
      if (slot >= 0) {
        const o = boltFrom[slot];
        o.pid = e.pid;
        o.x = e.x;
        o.y = e.y;
        o.z = e.z;
      }
      return;
    }
    if (e.phase === 'impact') {
      e.pidSlot = slotOf(e.pid);
      impact(e);
    }
    else {
      P.now = frameNow() + 1;
      const c = SPELL_FX[e.spell].color;
      P.flare(e.x, e.y, e.z, 0.5, c[0], c[1], c[2], 8, 0.8);
    }
  }));
  offs.push(bus.on('combat:spellHit', (e) => {
    if (e.id !== fighter.id || e.spell !== 'staff-light' || !e.undead) return;
    // the light burns the undead: white embers rise from them for a while
    let slot = burns[0];
    for (let i = 0; i < burns.length; i++) {
      if (burns[i].until < frameNow()) {
        slot = burns[i];
        break;
      }
    }
    slot.v = fighterById(e.victim);
    slot.until = frameNow() + BURN.frames;
    stats.burns++;
  }));
  offs.push(bus.on('combat:wardRepel', (e) => {
    if (e.id !== fighter.id) return;
    P.now = frameNow() + 1;
    const c = GLOW.ward;
    P.flare(e.x, e.y, e.z, 1.2, c[0] * 1.5, c[1] * 1.5, c[2] * 1.5, 12, 1.3);
    rays(e.x, e.y, e.z, 16, 5, 16, 0.018, c, 0.2);
    play('s_call', e.x, e.y, e.z, -6, 1.4);
  }));
  offs.push(bus.on('combat:spellSwitch', (e) => {
    if (e.id !== fighter.id) return;
    play('s_switch', fighter.actor.x, fighter.actor.y + 1.2, fighter.actor.z, -10);
  }));
  offs.push(bus.on('combat:spellRefused', (e) => {
    if (e.id !== fighter.id || e.reason === 'staff') return;
    play('s_refuse', fighter.actor.x, fighter.actor.y + 1.2, fighter.actor.z, -6);
  }));

  // --- the weapon: the main blade's segment (the prop's figbake meta: blade base / tip along −Z of the socket)
  const blade = { root: null, base: 0.1, tip: 0.9 };
  function bladeOf() {
    const w = hero.weapons;
    const root = w && w.main;
    if (!root) return null;
    if (root !== blade.root) {
      blade.root = root;
      let meta = null;
      root.traverse((o) => {
        if (!meta && o.userData?.figbake) meta = o.userData.figbake;
      });
      blade.base = meta?.blade?.base ?? 0.1;
      blade.tip = meta?.blade?.tip ?? 0.9;
    }
    return root.visible === false ? null : blade;
  }
  /** Flares along the blade (n points), `c` HDR, `size`; returns the tip in V2 (for the light). */
  function bladeGlow(c, size, n, k) {
    const b = bladeOf();
    if (!b) return false;
    b.root.updateWorldMatrix(true, false);
    for (let i = 0; i < n; i++) {
      const d = b.base + ((b.tip - b.base) * (i + 0.5 * rnd())) / Math.max(1, n - 1);
      V.set(0, 0, -d).applyMatrix4(b.root.matrixWorld);
      spawn(SHAPE.flare, V.x, V.y, V.z, 0, 0.15, 0, 4, size * (0.8 + 0.4 * rnd()), 0.5, c[0] * k, c[1] * k, c[2] * k, 0, 1, 0, 0, 1);
    }
    V2.set(0, 0, -(b.base + b.tip) * 0.5).applyMatrix4(b.root.matrixWorld);
    return true;
  }
  /** The parry glint: at the shield's disc (or the left dagger / the left hand). */
  function parryAt(out) {
    const w = hero.weapons;
    const o = (w && (w.shield || w.dagger)) || hero.character?.sockets?.get?.('weapon_l');
    if (!o) return null;
    o.updateWorldMatrix(true, false);
    return out.set(0, 0, w && w.dagger && !w.shield ? -0.25 : 0).applyMatrix4(o.matrixWorld);
  }

  /** A bolt's light at its position interpolated within the step (off without a bolt). */
  function boltLight(h, b, L, al) {
    if (!h) return;
    h.enabled = !!b;
    if (!b) return;
    h.setPosition(b.px + (b.x - b.px) * al, b.py + (b.y - b.py) * al, b.pz + (b.z - b.pz) * al);
    h.intensity = L.light;
  }

  // the cone axis (world) for the jet
  const FWD = new THREE.Vector3();
  const glowState = { blade: false, charge: 0, chargeFrom: -1, parryWas: false, bladeLit: false };
  /** One simulation frame of the emitters. */
  function tick(fr) {
    P.now = fr + 1;
    const a = fighter.act;
    // the wind-up (K-30): motes drawn in to the staff head, a growing glow at the head
    if (a.kind === 'cast' && live.castAt >= 0 && fr >= live.castAt && fr - live.castAt < a.S) {
      originOr(TIP);
      const look = SPELL_FX[a.name];
      const c = a.row?.inv && live.castColor ? live.castColor : look ? look.color : [1.5, 1.5, 1.5];
      const k = (fr - live.castAt + 1) / a.S;
      for (let i = 0; i < 2; i++) {
        const r = 0.6 + 0.5 * rnd();
        const th = rnd() * Math.PI * 2;
        const ox = Math.cos(th) * r;
        const oz = Math.sin(th) * r;
        const oy = (rnd() - 0.3) * 0.7;
        spawn(SHAPE.puff, TIP.x + ox, TIP.y + oy, TIP.z + oz, -ox * 3.4, -oy * 3.4, -oz * 3.4, 16, 0.05, 0.6, c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, 0, 0.5, 0, 0, 0.8);
      }
      const ck = 0.18 + 0.32 * k;
      spawn(SHAPE.flare, TIP.x, TIP.y, TIP.z, 0, 0, 0, 3, 0.1 + 0.3 * k, 0.4, c[0] * ck, c[1] * ck, c[2] * ck, 0, 1, 0, 0, 1);
      if ((fr & 3) === 0) rays(TIP.x, TIP.y, TIP.z, 1, 1.6, 10, 0.012, c, 0.4);
    }
    // the fire jet (the close variant): puffs and embers from the staff head along the facing through A
    if (fr < live.fireUntil && fr >= live.fireUntil - SPELLS['staff-fire'].A) {
      originOr(TIP);
      const look = SPELL_FX['staff-fire'];
      const y = fighter.actor.yaw;
      FWD.set(Math.sin(y), -0.04, Math.cos(y));
      for (let i = 0; i < look.perFrame; i++) {
        const sp = (look.speed[0] + (look.speed[1] - look.speed[0]) * rnd()) * (live.jetHand ? 1.05 : 0.65); // (W-34b: the torch fire reaches 4–5 m)
        const sx = (rnd() - 0.5) * 2 * Math.tan((look.spread * 1.4 * Math.PI) / 180);
        const sy = (rnd() - 0.5) * 0.25;
        const vx = (FWD.x + Math.cos(y) * sx) * sp;
        const vz = (FWD.z - Math.sin(y) * sx) * sp;
        spawn(SHAPE.puff, TIP.x, TIP.y, TIP.z, vx, (FWD.y + sy) * sp + 0.6, vz, 20 + ((rnd() * 8) | 0), 0.18 + 0.1 * rnd(), 3.4, look.color[0], look.color[1], look.color[2], 0, 2.6, -1.2, 0, 0.75);
      }
      spawn(SHAPE.streak, TIP.x, TIP.y, TIP.z, FWD.x * 7, 1, FWD.z * 7, 24, 0.016, 0.5, 4.6, 1.6, 0.3, 0, 2.6, -1.6, 0.012, 0.8);
      if ((fr & 1) === 0) spawn(SHAPE.puff, TIP.x + FWD.x * 1.2, TIP.y + 0.3, TIP.z + FWD.z * 1.2, FWD.x, 1.2, FWD.z, 50, 0.3, 3.2, 0.06, 0.055, 0.05, 1, 1.4, -0.5, 0, 0.35);
    }
    // the bolts (W-21c): core, trail, smoke / sparks at the combat's own positions
    const B = ctx.combat?.spells?.bolts;
    if (B) {
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (!b.live || b.owner !== fighter) continue;
        const look = SPELL_FX[b.row.id];
        const c = look.color;
        if (b.row.id === 'staff-fire') {
          const L = BOLT_FX.fire;
          spawn(SHAPE.flare, b.x, b.y, b.z, 0, 0, 0, 3, L.core * (0.9 + 0.2 * rnd()), 0.4, 2.6, 0.85, 0.16, 0, 1, 0, 0, 1);
          spawn(SHAPE.flare, b.x, b.y, b.z, 0, 0, 0, 2, L.inner, 0.4, 3.4, 2.0, 0.7, 0, 1, 0, 0, 1);
          for (let k = 0; k < L.puffs; k++) {
            const u = rnd();
            spawn(SHAPE.puff, b.px + (b.x - b.px) * u + (rnd() - 0.5) * 0.18, b.py + (b.y - b.py) * u + (rnd() - 0.5) * 0.18, b.pz + (b.z - b.pz) * u + (rnd() - 0.5) * 0.18,
              -b.vx * 0.05 + (rnd() - 0.5), 0.6 + 0.5 * rnd(), -b.vz * 0.05 + (rnd() - 0.5), 14 + ((rnd() * 8) | 0), 0.2 + 0.12 * rnd(), 2.6, c[0] * 0.55, c[1] * 0.45, c[2] * 0.35, 0, 3, -1.4, 0, 0.8);
          }
          spawn(SHAPE.puff, b.px, b.py + 0.05, b.pz, (rnd() - 0.5) * 0.4, 0.7, (rnd() - 0.5) * 0.4, 46 + ((rnd() * 24) | 0), 0.2 + 0.1 * rnd(), 3.6, 0.07, 0.065, 0.06, 1, 1.2, -0.4, 0, 0.4);
          if ((fr & 1) === 0) spawn(SHAPE.streak, b.x, b.y, b.z, (rnd() - 0.5) * 3, 1.5 * rnd(), (rnd() - 0.5) * 3, 20, 0.014, 0.5, 4.6, 1.6, 0.3, 0, 2.2, 3, 0.012, 0.7);
        } else {
          const L = BOLT_FX.bolt;
          const dx = b.x - b.px;
          const dy = b.y - b.py;
          const dz = b.z - b.pz;
          const len = Math.hypot(dx, dy, dz) || 1e-3;
          const mx = (b.x + b.px) / 2;
          const my = (b.y + b.py) / 2;
          const mz = (b.z + b.pz) / 2;
          // two jagged strokes over this step's travel (the main line and a fork jittered off it), plus the core
          P.slash(mx, my, mz, dx / len, dy / len, dz / len, len * 1.05, L.width, c[0], c[1], c[2], 8, 1.2);
          P.slash(mx + (rnd() - 0.5) * 0.25, my + (rnd() - 0.5) * 0.25, mz + (rnd() - 0.5) * 0.25, dx / len + (rnd() - 0.5) * 0.6, dy / len + (rnd() - 0.5) * 0.6, dz / len, len * 0.6, L.width * 0.6, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 6, 1);
          spawn(SHAPE.flare, b.x, b.y, b.z, 0, 0, 0, 2, L.core, 0.4, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0, 1, 0, 0, 1.2);
          for (let k = 0; k < L.sparks; k++) spawn(SHAPE.streak, mx, my, mz, (rnd() - 0.5) * 6, (rnd() - 0.3) * 4, (rnd() - 0.5) * 6, 8, 0.012, 0.5, c[0], c[1], c[2], 0, 2.5, 4, 0.02, 0.5);
          stats.spawned += 2;
        }
      }
    }
    // the song: golden motes rising round the hero while he sings
    if (fr >= live.songFrom && fr < live.songUntil && fr % 3 === 0) {
      const look = SPELL_FX['bombadil-song'];
      const r = 0.6 + 1.6 * rnd();
      const th = rnd() * Math.PI * 2;
      const ax = fighter.actor;
      spawn(SHAPE.puff, ax.x + Math.cos(th) * r, ax.y + 0.2 + rnd() * 0.6, ax.z + Math.sin(th) * r, 0, 0.9 + 0.5 * rnd(), 0, 50, 0.05, 1.2, look.motes[0], look.motes[1], look.motes[2], 0, 0.6, -0.4, 0, 0.7);
    }
    // W-34b: the athelas channel — green-white motes rising round the hero; the heal's shimmer while it runs
    const ax0 = fighter.actor;
    if (fr >= live.athelasFrom && fr < live.athelasUntil && fr % 2 === 0) {
      const o = INV_FX.invAthelas;
      const r = 0.3 + 0.9 * rnd();
      const th = rnd() * Math.PI * 2;
      spawn(SHAPE.puff, ax0.x + Math.cos(th) * r, ax0.y + 0.3 + rnd() * 0.8, ax0.z + Math.sin(th) * r, 0, 0.7 + 0.4 * rnd(), 0, 46, 0.045, 1.2, o.motes[0], o.motes[1], o.motes[2], 0, 0.6, -0.3, 0, 0.7);
      invStats.healFrames++;
    }
    const heal = fighter.invHeal;
    if (heal && fr < heal.until && fr % 6 === 0 && fighter.alive) {
      const o = INV_FX.invAthelas;
      const th = rnd() * Math.PI * 2;
      spawn(SHAPE.flare, ax0.x + Math.cos(th) * 0.45, ax0.y + 0.2 + rnd() * 1.4, ax0.z + Math.sin(th) * 0.45, 0, 0.5, 0, 30, 0.05, 0.6, o.motes[0] * 0.8, o.motes[1] * 0.8, o.motes[2] * 0.8, 0, 1, 0, 0, 0.8);
    }
    // W-34b: the elven light's aura — a slow ring of white motes at its radius, a few rising inside
    const aura = fighter.invAura;
    if (aura && fr < aura.until && fighter.alive) {
      invStats.auraFrames++;
      const o = INV_FX.invElvenLight;
      const k = Math.min(1, (aura.until - fr) / 60);
      for (let i = 0; i < 2; i++) {
        const th = fr * 0.02 + i * Math.PI + rnd() * 0.6;
        spawn(SHAPE.flare, ax0.x + Math.cos(th) * aura.r, ax0.y + 0.08, ax0.z + Math.sin(th) * aura.r, 0, 0.1, 0, 40, 0.09, 0.5, o.motes[0] * k, o.motes[1] * k, o.motes[2] * k, 0, 1, 0, 0, 1);
      }
      if (fr % 3 === 0) {
        const th = rnd() * Math.PI * 2;
        const r = aura.r * Math.sqrt(rnd());
        spawn(SHAPE.puff, ax0.x + Math.cos(th) * r, ax0.y + 0.1, ax0.z + Math.sin(th) * r, 0, 0.5 + 0.3 * rnd(), 0, 60, 0.04, 1.1, o.motes[0] * 0.5 * k, o.motes[1] * 0.5 * k, o.motes[2] * 0.5 * k, 0, 0.5, -0.2, 0, 0.6);
      }
    }
    // W-34g: Elendil's cry on the hero - gold motes rising round him while it holds (brighter under the hyper armour)
    const cb = fighter.cryBuff;
    if (cb && fr < cb.until && fighter.alive && fr % 4 === 0) {
      const o = INV_FX.invElendilCry;
      const k = fr < cb.hyperUntil ? 1.6 : 0.8;
      const th = rnd() * Math.PI * 2;
      spawn(SHAPE.flare, ax0.x + Math.cos(th) * 0.55, ax0.y + 0.2 + rnd() * 1.2, ax0.z + Math.sin(th) * 0.55, 0, 0.7, 0, 26, 0.05, 0.6, o.motes[0] * k, o.motes[1] * k, o.motes[2] * k, 0, 1, 0, 0, 0.9);
      invStats.cryFrames++;
    }
    // W-34g: Gilthoniel's circle - silver motes on its edge (turning slowly), stars rising inside while it lasts
    const sg = fighter.song;
    if (sg && sg.live) {
      invStats.songFrames++;
      const o = INV_FX.invGilthoniel;
      const k = sg.singing ? 1 : Math.max(0, Math.min(1, (sg.until - fr) / 60));
      for (let i = 0; i < 2; i++) {
        const th = fr * 0.015 + i * Math.PI + rnd() * 0.5;
        spawn(SHAPE.flare, sg.x + Math.cos(th) * sg.r, sg.y + 0.08, sg.z + Math.sin(th) * sg.r, 0, 0.08, 0, 44, 0.08, 0.5, o.motes[0] * k, o.motes[1] * k, o.motes[2] * k, 0, 1, 0, 0, 1);
      }
      if (fr % 3 === 0) {
        const th = rnd() * Math.PI * 2;
        const r = sg.r * Math.sqrt(rnd());
        spawn(SHAPE.flare, sg.x + Math.cos(th) * r, sg.y + 0.2, sg.z + Math.sin(th) * r, 0, 0.6 + 0.3 * rnd(), 0, 70, 0.04, 0.8, o.motes[0] * 0.7 * k, o.motes[1] * 0.7 * k, o.motes[2] * 0.7 * k, 0, 0.4, -0.1, 0, 0.8);
      }
    }
    // W-34g: the watch fires - embers rising, a faint ring of sparks marking the safe circle
    for (let i = 0; i < 2; i++) {
      if (!camp.live[i]) continue;
      invStats.campFrames++;
      const o = INV_FX.invWatchFire;
      if (!camp.fires[i] && fr % 2 === 0) spawn(SHAPE.puff, camp.x[i] + (rnd() - 0.5) * 0.3, camp.y[i] + 0.15, camp.z[i] + (rnd() - 0.5) * 0.3, 0, 1.2 + rnd(), 0, 22, 0.16, 2.4, o.color[0] * 0.7, o.color[1] * 0.6, o.color[2] * 0.5, 0, 2, -1.4, 0, 0.75);
      if (fr % 5 === 0) spawn(SHAPE.streak, camp.x[i], camp.y[i] + 0.4, camp.z[i], (rnd() - 0.5) * 0.6, 1.6 + rnd(), (rnd() - 0.5) * 0.6, 40, 0.014, 0.5, o.motes[0], o.motes[1], o.motes[2], 0, 1.6, -0.8, 0.012, 0.7);
      if (fr % 6 === 0) {
        const th = rnd() * Math.PI * 2;
        spawn(SHAPE.flare, camp.x[i] + Math.cos(th) * camp.r[i], camp.y[i] + 0.06, camp.z[i] + Math.sin(th) * camp.r[i], 0, 0.06, 0, 40, 0.06, 0.5, o.motes[0] * 0.5, o.motes[1] * 0.5, o.motes[2] * 0.5, 0, 1, 0, 0, 1);
      }
    }
    // W-34b: the ground fire (the torch fire III): flame puffs and embers on the patch
    for (let i = 0; i < live.ground.length; i++) {
      const g = live.ground[i];
      if (fr >= g.until) continue;
      invStats.groundFrames++;
      const c = INV_FX.invTorchFire.color;
      const th = rnd() * Math.PI * 2;
      const r = g.r * Math.sqrt(rnd());
      spawn(SHAPE.puff, g.x + Math.cos(th) * r, g.y + 0.1, g.z + Math.sin(th) * r, 0, 1.2 + rnd(), 0, 22 + ((rnd() * 10) | 0), 0.16 + 0.1 * rnd(), 2.6, c[0] * 0.7, c[1] * 0.6, c[2] * 0.5, 0, 2, -1.4, 0, 0.75);
      if ((fr & 3) === 0) spawn(SHAPE.streak, g.x + Math.cos(th) * r, g.y + 0.2, g.z + Math.sin(th) * r, (rnd() - 0.5), 2 + rnd(), (rnd() - 0.5), 24, 0.014, 0.5, 4.6, 1.6, 0.3, 0, 2.2, -1.6, 0.012, 0.7);
    }
    // the light's burning undead: white embers rising from them
    for (let i = 0; i < burns.length; i++) {
      const bn = burns[i];
      if (bn.until <= fr || !bn.v) continue;
      const v = bn.v;
      const c = SPELL_FX['staff-light'].ember;
      const k = (bn.until - fr) / BURN.frames;
      const th = rnd() * Math.PI * 2;
      const r = (v.radius ?? 0.35) * 0.8;
      spawn(SHAPE.streak, v.actor.x + Math.cos(th) * r, v.actor.y + 0.4 + rnd() * v.height * 0.6, v.actor.z + Math.sin(th) * r, (rnd() - 0.5) * 0.6, 1.2 + rnd(), (rnd() - 0.5) * 0.6, 26, 0.016, 0.5, c[0] * k, c[1] * k, c[2] * k, 0, 1.4, -1.2, 0.02, 0.6);
      if ((fr & 1) === 0) spawn(SHAPE.puff, v.actor.x, v.actor.y + v.height * (0.3 + 0.5 * rnd()), v.actor.z, 0, 0.6, 0, 22, 0.1, 2, c[0] * 0.25 * k, c[1] * 0.25 * k, c[2] * 0.25 * k, 0, 1, -0.3, 0, 0.6);
    }
    // the light shield: slow star motes on a shell round the hero; the blade glows in its colour (K-30 / K-40)
    const ward = fighter.ward && fr < fighter.ward.until ? fighter.ward : null;
    if (ward) {
      stats.wardFrames++;
      const ax = fighter.actor;
      const c = GLOW.ward;
      const cy = ax.y + 1.0;
      for (let i = 0; i < 2; i++) {
        const th = rnd() * Math.PI * 2;
        const ph = Math.acos(1 - 2 * rnd() * 0.8);
        const R = 1.05;
        const px = Math.sin(ph) * Math.cos(th);
        const py = Math.cos(ph);
        const pz = Math.sin(ph) * Math.sin(th);
        spawn(SHAPE.flare, ax.x + px * R, cy + py * R * 0.95, ax.z + pz * R, -pz * 0.6, 0.1, px * 0.6, 22, 0.07 + 0.05 * rnd(), 0.6, c[0], c[1], c[2], 0, 0.5, 0, 0, 0.9);
      }
      if (fr % 5 === 0) spawn(SHAPE.puff, ax.x, cy, ax.z, 0, 0.05, 0, 20, 0.9, 1.15, c[0] * 0.05, c[1] * 0.05, c[2] * 0.07, 0, 1, 0, 0, 0.2);
      // the ring of star-light on the ground round the feet (it turns slowly)
      for (let i = 0; i < 2; i++) {
        const th = fr * 0.05 + i * Math.PI + rnd() * 0.4;
        spawn(SHAPE.flare, ax.x + Math.cos(th) * 1.1, ax.y + 0.06, ax.z + Math.sin(th) * 1.1, 0, 0.05, 0, 30, 0.08, 0.5, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 0, 1, 0, 0, 1);
      }
      live.wardEndAt = ward.until;
    } else if (live.wardEndAt >= 0 && fr >= live.wardEndAt) {
      // the shield fades: a last shower of star motes
      live.wardEndAt = -1;
      const ax = fighter.actor;
      rays(ax.x, ax.y + 1.0, ax.z, 18, 2.2, 26, 0.016, GLOW.ward, 0.2);
    }
    // the weapon glow: the shield's colour while it holds; gold while a heavy attack is charged (K-40)
    const charging = a.kind === 'attack' && a.charging;
    if (charging) {
      if (glowState.chargeFrom < 0) glowState.chargeFrom = fr;
      stats.chargeFrames++;
    } else glowState.chargeFrom = -1;
    const ck = charging ? Math.min(1, (fr - glowState.chargeFrom) / 40) : 0;
    let lit = false;
    if (charging) lit = bladeGlow(GLOW.charge, 0.09 + 0.1 * ck, 5, 0.5 + 1.1 * ck);
    else if (ward) lit = bladeGlow(GLOW.ward, 0.07, 3, 0.8);
    else if (fighter.bladeWard && fr < fighter.bladeWard.until && fighter.alive) lit = bladeGlow(INV_FX.invBladeWard.color, 0.05, 2 + (fr & 1), 0.6); // (W-34g: the blue rune light)
    if (lit) stats.glowFrames++;
    glowState.bladeLit = lit;
    glowState.charge = ck;
    // the staff head's motes while the staff light shines (the light itself: player.js)
    if (fighter.staffGlowUntil > fr && (fr & 3) === 0 && staffTip && staffTip()) {
      tipOr(TIP);
      const c = SPELL_FX['staff-light'].color;
      spawn(SHAPE.flare, TIP.x + (rnd() - 0.5) * 0.2, TIP.y + (rnd() - 0.5) * 0.2, TIP.z + (rnd() - 0.5) * 0.2, 0, 0.4, 0, 18, 0.05, 0.6, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 0, 1, 0, 0, 1);
    }
    // the parry window opens: a white-gold glint at the shield (K-40)
    const parrying = isParrying(fighter);
    if (parrying && !glowState.parryWas) {
      const p = parryAt(V);
      if (p) {
        P.flare(p.x, p.y, p.z, 0.75, 3.4, 3.0, 2.2, 10, 1.2);
        rays(p.x, p.y, p.z, 10, 3.5, 10, 0.014, [4, 3.4, 2], 0.2);
        stats.parryFlashes++;
      }
    }
    glowState.parryWas = parrying;
    wisps.step(fr);
  }
  const api = {
    stats,
    invStats, // W-34b
    particles: P,
    sfx,
    live,
    wisps,
    glow: glowState,
    get fogFactor() {
      return fog.k;
    },
    /** Every simulation step (the hero's stepAnim): the per-frame emitters. */
    step(frame) {
      tick(frame);
    },
    render(alpha) {
      const f = frameNow();
      const al = alpha > 1 ? 1 : alpha < 0 ? 0 : alpha;
      const t = f + al;
      P.now = f + 1;
      ensureLights();
      // the jet's fire light rides the middle of the flame; the light spell's flash
      const fireOn = f < live.fireUntil;
      if (lights.fire) {
        lights.fire.enabled = fireOn;
        if (fireOn) {
          const y = fighter.actor.yaw;
          originOr(TIP);
          lights.fire.setPosition(TIP.x + Math.sin(y) * 1.6, TIP.y - 0.3, TIP.z + Math.cos(y) * 1.6);
          lights.fire.intensity = SPELL_FX['staff-fire'].light.intensity;
        }
      }
      if (lights.flash) {
        const on = f < live.flashUntil;
        lights.flash.enabled = on;
        if (on) {
          if (INV_FX[live.castId]) handOr(TIP);
          else tipOr(TIP);
          lights.flash.setPosition(TIP.x, TIP.y, TIP.z);
          const L = SPELL_FX['staff-light'].light;
          lights.flash.intensity = L.intensity * (1 - (f - live.flashFrom) / L.frames);
        }
      }
      // the bolts' lights (the first live fireball / bolt of each kind) — interpolated within the step
      const B = ctx.combat?.spells?.bolts;
      let fb = null;
      let lb = null;
      if (B) {
        for (let i = 0; i < B.length; i++) {
          const b = B[i];
          if (!b.live || b.owner !== fighter) continue;
          if (b.row.id === 'staff-fire') fb = fb || b;
          else lb = lb || b;
        }
      }
      boltLight(lights.bolt[0], fb, BOLT_FX.fire, al);
      boltLight(lights.bolt[1], lb, BOLT_FX.bolt, al);
      if (lights.impact) {
        const on = f < live.impactUntil;
        lights.impact.enabled = on;
        if (on) {
          const k = 1 - (f - live.impactFrom) / Math.max(1, live.impactUntil - live.impactFrom);
          lights.impact.intensity = live.impactI * k * k;
          lights.impact.radius = live.impactR;
        }
      }
      // the charge light at the staff head through the wind-up
      if (lights.charge) {
        const a = fighter.act;
        const on = a.kind === 'cast' && live.castAt >= 0 && f - live.castAt < a.S;
        lights.charge.enabled = on;
        if (on) {
          originOr(TIP);
          lights.charge.setPosition(TIP.x, TIP.y, TIP.z);
          lights.charge.intensity = 0.4 + 1.6 * Math.min(1, (f - live.castAt) / a.S);
        }
      }
      // the light shield's pale light on the hero
      if (lights.ward) {
        const w = fighter.ward;
        const on = !!w && f < w.until;
        lights.ward.enabled = on;
        if (on) {
          const ax = fighter.actor;
          lights.ward.setPosition(ax.x, ax.y + 1.3, ax.z);
          const left = (w.until - f) / 60;
          lights.ward.intensity = 1.0 * Math.min(1, left) * (0.9 + 0.1 * Math.sin(t * 0.2));
        }
      }
      // the glowing blade's light (charged gold / the shield's colour)
      if (lights.blade) {
        lights.blade.enabled = glowState.bladeLit;
        if (glowState.bladeLit) {
          bladeHex = setHex(lights.blade, glowState.charge > 0 ? GLOW.chargeHex : GLOW.wardHex, bladeHex);
          lights.blade.setPosition(V2.x, V2.y, V2.z);
          lights.blade.intensity = glowState.charge > 0 ? 0.3 + 1.1 * glowState.charge : 0.7;
        }
      }
      // W-34b: the elven light's aura: a pale light on the hero, its reach the aura's (fades over the last second)
      const aura = fighter.invAura;
      const auraOn = !!aura && f < aura.until && fighter.alive !== false;
      if (lights.aura) {
        lights.aura.enabled = auraOn;
        if (auraOn) {
          const ax = fighter.actor;
          const L = INV_FX.invElvenLight.light;
          lights.aura.setPosition(ax.x, ax.y + 1.6, ax.z);
          lights.aura.radius = aura.r * L.radiusK;
          lights.aura.intensity = L.intensity * Math.min(1, (aura.until - f) / 60, (f - aura.from + 1) / 12) * (0.95 + 0.05 * Math.sin(t * 0.12));
        }
      }
      wisps.render();
      // the fog thinned while the staff light shines (eased in and out) — W-34b: and while the elven light's aura holds
      const glowRow = SPELLS['staff-light'].glow;
      const want = fighter.staffGlowUntil > f ? glowRow.fog : auraOn ? INV_FX.invElvenLight.fog : 1;
      fog.k += (want - fog.k) * FOG_EASE;
      if (Math.abs(fog.k - want) < 0.002) fog.k = want;
      stats.fog = fog.k;
      P.update(t);
    },
    dispose() {
      for (const off of offs) off();
      wisps.dispose();
      P.dispose();
      lights.fire?.remove?.();
      lights.flash?.remove?.();
      lights.bolt[0]?.remove?.();
      lights.bolt[1]?.remove?.();
      lights.impact?.remove?.();
      lights.ward?.remove?.();
      lights.charge?.remove?.();
      lights.blade?.remove?.();
      lights.aura?.remove?.();
    },
  };
  return api;
}
