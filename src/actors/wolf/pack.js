// W-13f: a wolf pack's group behaviour (K-48 farkasok: "éjjel, bekerítés, oldalról harapás"; the user, 2026-11-19:
// any number of groups can be pulled into a fight, per group only a few strike at once, the rest circle).
//   alarm      the first wolf that notices the hero howls (far) or snarls (near): every live member within
//              PACK.alarmR is alerted at once (raise).
//   tokens     a named pack is one token GROUP of the shared attack tokens (src/actors/ai/tokens.js `tokenGroup`): at
//              most 2 of a pack bite at once; there is no cap over the packs.
//   ring       the members without a token stand on a ring round the hero, re-dealt every PACK.redeal frames: the
//              slots are spread over the hero's flanks and back first (a wolf pack works round its prey); with a lit
//              torch in the hero's hand the front sector (±PACK.torchFrontDeg) is left empty and the ring widens.
//   fire       the pack's shared fear: a member that meets fire (a torch blow, the flame sweep, a raised torch) makes
//              the others near it shy too (scare) — the pack falls back as one for a moment.
//
//   const pack = joinPack(enemy, id)   pack.raise(enemy, frame) → true for the one that gives tongue
//   pack.slot(enemy, hero, frame, o, out) → out { x, z, angle, r } · pack.scare(src, x, z, frame, frames)
//   pack.members · pack.stats · leavePack(enemy)
//   W-51b PIN  the wargs' pinning at a ledge (TERV-2 11.2 Ú-5 "szorítás", the V06 cliff path): while `pack.pin` is
//              fresh (set every step by src/actors/ai/warg.js: { frame, nx, nz, r } — the outward normal of the edge
//              nearest the hero, towards the drop) the ring is dealt on the LANDWARD side instead of round his back:
//              2 at the land ± LEDGE.pinDeg[0], the 3rd on a flank along the edge (± pinDeg[1]), more spread up to
//              ± pinDeg[2]; with a torch only the flanks. The wolves and the hounds never set it: their ring is the
//              same as before. The ledge geometry (edgeNear) and the fall-warning watch (createLedgeWatch) are below.
// Pure (no three); one Map per scene (ctx.wolfPacks).

export const PACK = Object.freeze({
  alarmR: 45, //        the howl carries this far (m)
  redeal: 24, //        frames between ring deals
  minGapDeg: 40,
  torchFrontDeg: 70, // with a torch in the hand the front ± this stays empty
  scareR: 9, //         a scared member makes the others within this shy too
});
const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const wrap = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

export function packsOf(ctx) {
  return ctx.wolfPacks || (ctx.wolfPacks = new Map());
}

function createPack(id) {
  const members = [];
  const slots = new Map(); // enemy → polar angle round the hero (yaw convention atan2(dx, dz))
  const stats = { alarms: 0, alarmAt: -1, howler: null, redeals: 0, maxEngaged: 0, scares: 0 };
  let dealtAt = -1e9;
  let dealtN = -1;
  let dealtTorch = false;
  let dealtPin = false;
  const ENG = [];
  const CUR = [];
  const FREE = [];

  const engaged = (hero) => {
    ENG.length = 0;
    for (const m of members) if (!m.removed && m.fighter.alive && m.brain && (m.brain.state === 'combat' || m.brain.state === 'alert') && m.brain.target === hero) ENG.push(m);
    return ENG;
  };

  /** Spreads the engaged members over the hero's back and flanks (the front last; never the front with a torch). */
  function deal(hero, frame, torch, pin = null) {
    const list = engaged(hero);
    dealtAt = frame;
    dealtN = list.length;
    dealtTorch = torch;
    dealtPin = !!pin;
    slots.clear();
    stats.redeals++;
    stats.maxEngaged = Math.max(stats.maxEngaged, list.length);
    const n = list.length;
    if (!n) return;
    const hx = hero.actor.x;
    const hz = hero.actor.z;
    const back = wrap(hero.actor.yaw + Math.PI);
    // the arc the slots spread over: centred on the hero's back; 300° wide (360° minus the front gap) or, with the
    // torch, the back 360 − 2 × torchFrontDeg
    const width = torch ? TAU - 2 * PACK.torchFrontDeg * D2R : (300 * Math.PI) / 180;
    const step = n === 1 ? 0 : Math.max((PACK.minGapDeg * D2R), Math.min(width / (n - 1), TAU / n));
    CUR.length = 0;
    for (const m of list) CUR.push(Math.atan2(m.actor.x - hx, m.actor.z - hz));
    FREE.length = 0;
    if (pin) pinAngles(FREE, n, Math.atan2(-pin.nx, -pin.nz), torch, CUR);
    else for (let k = 0; k < n; k++) FREE.push(wrap(back + (k - (n - 1) / 2) * step));
    // each member takes the free slot nearest to where it already stands (in list order: stable)
    for (let i = 0; i < n; i++) {
      let bi = 0;
      let bd = Infinity;
      for (let k = 0; k < FREE.length; k++) {
        const d = Math.abs(wrap(FREE[k] - CUR[i]));
        if (d < bd) {
          bd = d;
          bi = k;
        }
      }
      slots.set(list[i], FREE[bi]);
      FREE.splice(bi, 1);
    }
  }

  const pack = {
    id,
    members,
    stats,
    alarmed: false,
    fear: 0, // the last frame of the pack's shared shying
    /** The first notice: alerts the pack; true when `enemy` is the one that gives tongue. */
    raise(enemy, frame) {
      // W-13g: every notice alerts the idle members (a pack that went back to rest after a chase is roused again as a
      // whole); only the howl itself is held back for 10 s after the last one
      for (const m of members) {
        if (m === enemy || m.removed || !m.fighter.alive || !m.brain) continue;
        if (Math.hypot(m.actor.x - enemy.actor.x, m.actor.z - enemy.actor.z) > PACK.alarmR) continue;
        if (m.brain.state === 'idle') m.brain.alert(frame, true);
      }
      if (pack.alarmed && frame - stats.alarmAt < 600) return false;
      pack.alarmed = true;
      stats.alarms++;
      stats.alarmAt = frame;
      stats.howler = enemy.id;
      return true;
    },
    /** The ring slot of a member (o: { r (m), torch (bool) }). */
    slot(enemy, hero, frame, o, out) {
      const n = engaged(hero).length;
      // (W-51b: a fresh pin — set this step or the last by a warg — deals the landward ring; none: as before)
      const pin = pack.pin && frame - pack.pin.frame <= 1 ? pack.pin : null;
      if (frame - dealtAt >= PACK.redeal || n !== dealtN || o.torch !== dealtTorch || !!pin !== dealtPin || !slots.has(enemy)) deal(hero, frame, !!o.torch, pin);
      const a = slots.has(enemy) ? slots.get(enemy) : Math.atan2(enemy.actor.x - hero.actor.x, enemy.actor.z - hero.actor.z);
      out.angle = a;
      out.r = pin && pin.r ? pin.r : o.r;
      out.x = hero.actor.x + Math.sin(a) * out.r;
      out.z = hero.actor.z + Math.cos(a) * out.r;
      return out;
    },
    /** A member met fire at (x, z): the members within PACK.scareR shy too (their AI reads pack.scareAt / scareX / Z). */
    scare(src, x, z, frame, frames) {
      stats.scares++;
      for (const m of members) {
        if (m === src || m.removed || !m.fighter.alive || !m.brain || !m.brain.wolf) continue;
        if (Math.hypot(m.actor.x - src.actor.x, m.actor.z - src.actor.z) > PACK.scareR) continue;
        m.brain.wolf.shy(x, z, frame, Math.round(frames * 0.6), 'pack');
      }
    },
    calm() {
      pack.alarmed = false;
    },
    /** W-51b: the pinning (null, or { frame, nx, nz, r } — refreshed every step by a warg; stale after 1 frame). */
    pin: null,
  };
  return pack;
}

export function joinPack(enemy, id) {
  const packs = packsOf(enemy.ctx || {});
  const key = id || `solo-${enemy.id}`;
  let p = packs.get(key);
  if (!p) {
    p = createPack(key);
    packs.set(key, p);
  }
  if (!p.members.includes(enemy)) p.members.push(enemy);
  // a named pack is one token group (src/actors/ai/tokens.js): 2 biting at once per pack, no cap over the packs
  enemy.tokenGroup = `wolf:${key}`;
  return p;
}

export function leavePack(enemy, pack) {
  if (!pack) return;
  const i = pack.members.indexOf(enemy);
  if (i >= 0) pack.members.splice(i, 1);
  if (!pack.members.length) packsOf(enemy.ctx || {}).delete(pack.id);
}

// ================================================================================================================
// W-51b: the ledge — the wargs' pinning, the fall warning (TERV-2 11.2 Ú-5, 14.1 W-51b "perem-leesés mindig jelzett")
//
// The area hands its drops over as `ctx.wargArena.ledges` (W-52a for V06; proto/wargs/arena.js for the proto):
//   [{ ax, az, bx, bz, side, drop }]  a straight EDGE from a to b; `side` +1 / −1: the drop lies to the left / right
//   of a → b (left = the normal (−dz, dx) in x / z); `drop` the height of the fall (m; TERV 4.3: > 10 m is lethal).
// edgeNear(ledges, x, z, out) → out { d (signed: > 0 the safe side), px, pz (the foot point), nx, nz (towards the
// drop), ledge } or null. The warning watch (one per scene: ledgeWatchOf(ctx)) keeps, per hero:
//   phase   'none' → 'warn' (the hero within LEDGE.warnR of an edge with wargs on him) → 'danger' (within dangerR)
//   from    the frame the warning came on (it stays on while he is within warnR + 0.5)
//   rail    until the warning has shown for LEDGE.lead frames, a step that would take the hero closer than LEDGE.rail
//           to the edge is cut (clamp): NOTHING throws him off unwarned — not a drag, a knockback or his own roll
// Pure: the bus events, the FX and the rumble are the warg AI's (src/actors/ai/warg.js).
export const LEDGE = Object.freeze({
  pinR: 10, //          the hero within this of an edge → the pack pins (the landward ring)
  warnR: 3.5, //        the warning: the edge crumbles, its strip lights (amber)
  dangerR: 1.4, //      the second stage (red, faster, a rumble)
  lead: 60, //          a fall only after the warning has shown this long (frames)
  rail: 0.35, //        until then the hero is held this far inside the edge
  keep: 0.8, //         a warg's own steps never take it closer than this (only a blow of the hero's pushes it over)
  ringR: Object.freeze([5.5, 3.6]), // the pinning ring tightens from / to (m) …
  tighten: 360, //      … over this many frames
  pinDeg: Object.freeze([28, 76, 86]), // the slots round the land direction (degrees)
  torchDeg: Object.freeze([72, 86]), //   with a torch in his hand: only the flanks
  fxEvery: Object.freeze([12, 6]), //     the crumbling edge's dust (frames: warn, danger)
});

/** The pinning slot angles round `land` (the direction from the hero away from the drop), pushed into out. */
export function pinAngles(out, n, land, torch, cur = []) {
  const [a0, a1, a2] = LEDGE.pinDeg.map((d) => d * D2R);
  if (torch) {
    const t0 = LEDGE.torchDeg[0] * D2R;
    const t1 = LEDGE.torchDeg[1] * D2R;
    const half = Math.max(1, Math.ceil(n / 2) - 1);
    for (let k = 0; k < n; k++) out.push(wrap(land + (k % 2 ? 1 : -1) * (t0 + ((t1 - t0) * Math.floor(k / 2)) / half)));
    return out;
  }
  if (n === 1) {
    out.push(land);
    return out;
  }
  out.push(wrap(land - a0), wrap(land + a0));
  if (n === 2) return out;
  // the 3rd on the flank the members already lean to (the one farthest round from the land picks the side)
  let side = 1;
  let far = -1;
  for (const c of cur) {
    const r = wrap(c - land);
    if (Math.abs(r) > far) {
      far = Math.abs(r);
      side = r >= 0 ? 1 : -1;
    }
  }
  out.push(wrap(land + side * a1));
  for (let k = 3; k < n; k++) {
    // the rest: the other flank first, then spread between a0 and a2
    const s = k % 2 ? -side : side;
    const t = Math.min(1, (k - 3) / Math.max(1, n - 4));
    out.push(wrap(land + s * (k === 3 ? a1 : a0 + (a2 - a0) * t)));
  }
  return out;
}

/** The ledges of a scene (the area's `ctx.wargArena.ledges`), or null. */
export function ledgesOf(ctx) {
  const L = ctx && ctx.wargArena && ctx.wargArena.ledges;
  return L && L.length ? L : null;
}

/** The nearest edge to (x, z): out { d, px, pz, nx, nz, ledge } (d > 0 on the safe side), or null without ledges. */
export function edgeNear(ledges, x, z, out = {}) {
  if (!ledges || !ledges.length) return null;
  let best = Infinity;
  for (const L of ledges) {
    const dx = L.bx - L.ax;
    const dz = L.bz - L.az;
    const l2 = dx * dx + dz * dz || 1e-9;
    const along = (x - L.ax) * dx + (z - L.az) * dz;
    const u = Math.max(0, Math.min(1, along / l2));
    const px = L.ax + dx * u;
    const pz = L.az + dz * u;
    const l = Math.sqrt(l2);
    // the normal towards the drop: left of a → b is (−dz, dx)
    const s = L.side >= 0 ? 1 : -1;
    const nx = (-dz / l) * s;
    const nz = (dx / l) * s;
    // signed within the segment's span; beyond its ends the distance to the end point, positive (no drop there)
    const d = along >= 0 && along <= l2 ? -((x - L.ax) * nx + (z - L.az) * nz) : Math.hypot(x - px, z - pz);
    if (Math.abs(d) < Math.abs(best)) {
      best = d;
      out.d = d;
      out.px = px;
      out.pz = pz;
      out.nx = nx;
      out.nz = nz;
      out.ledge = L;
    }
  }
  return out;
}

/** The fall-warning watch of a scene (one per ctx: ledgeWatchOf). */
export function createLedgeWatch() {
  const heroes = new Map();
  const stats = { warns: 0, dangers: 0, falls: 0, unwarned: 0, clamps: 0 };
  const E = {};
  const watch = {
    stats,
    stateOf(h) {
      let s = heroes.get(h);
      if (!s) heroes.set(h, (s = { phase: 'none', from: -1, frame: -1, d: Infinity, fallen: false, falls: 0, fellWarned: -1, edge: null, changed: null, fell: false, lastFx: -1e9 }));
      return s;
    },
    /**
     * Once per hero per frame (a second call in the same frame returns the state unchanged): the phase from his
     * distance to the nearest edge while `engaged` (wargs on him). s.changed = the new phase on a change, s.fell = true on
     * the frame he went over (s.fellWarned: how long the warning had shown).
     */
    step(h, frame, ledges, engaged) {
      const s = watch.stateOf(h);
      if (s.frame === frame) return s;
      s.frame = frame;
      s.changed = null;
      s.fell = false;
      const e = edgeNear(ledges, h.actor.x, h.actor.z, E);
      s.d = e ? e.d : Infinity;
      if (e) s.edge = { px: e.px, pz: e.pz, nx: e.nx, nz: e.nz, ledge: e.ledge };
      else s.edge = null;
      if (e && e.d < 0 && !s.fallen) {
        s.fallen = true;
        s.fell = true;
        s.falls++;
        stats.falls++;
        s.fellWarned = s.from >= 0 ? frame - s.from : -1;
        if (engaged && !(s.fellWarned >= LEDGE.lead)) stats.unwarned++; // (a fall with no warg on him is the area's own)
      } else if (!e || e.d > 0.3) s.fallen = false;
      let ph = 'none';
      if (engaged && e && e.d >= 0) {
        if (e.d <= LEDGE.dangerR) ph = 'danger';
        else if (e.d <= LEDGE.warnR + (s.phase !== 'none' ? 0.5 : 0)) ph = 'warn';
      }
      if (s.fallen) ph = s.phase;
      if (ph !== s.phase) {
        if (s.phase === 'none') {
          s.from = frame;
          stats.warns++;
        }
        if (ph === 'danger') stats.dangers++;
        if (ph === 'none') s.from = -1;
        s.phase = ph;
        s.changed = ph;
      }
      return s;
    },
    /** Frames the warning has shown for this hero (0 when off). */
    warned(h, frame) {
      const s = heroes.get(h);
      return s && s.from >= 0 ? frame - s.from : 0;
    },
    /**
     * The rail: the hero's step this frame (move = [mx, mz], changed in place) cut so that he stays LEDGE.rail inside
     * the edge while the warning has not shown for LEDGE.lead frames. Returns true when it cut.
     */
    clamp(h, frame, ledges, move) {
      if (watch.warned(h, frame) >= LEDGE.lead) return false;
      const e = edgeNear(ledges, h.actor.x + move[0], h.actor.z + move[1], E);
      if (!e || e.d >= LEDGE.rail) return false;
      const L = e.ledge;
      const dx = L.bx - L.ax;
      const dz = L.bz - L.az;
      const along = (h.actor.x + move[0] - L.ax) * dx + (h.actor.z + move[1] - L.az) * dz;
      if (along < 0 || along > dx * dx + dz * dz) return false;
      if (move[0] * e.nx + move[1] * e.nz <= 0 && e.d >= 0) return false; // moving inwards already
      const push = LEDGE.rail - e.d;
      move[0] -= e.nx * push;
      move[1] -= e.nz * push;
      stats.clamps++;
      return true;
    },
  };
  return watch;
}

export function ledgeWatchOf(ctx) {
  return ctx.wargLedgeWatch || (ctx.wargLedgeWatch = createLedgeWatch());
}
