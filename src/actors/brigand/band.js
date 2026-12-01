// W-13d: a brigand band's group behaviour (K-48: "csapatban, kiabálnak"; the user, 2026-11-18: encircle, only 1–2
// attack at once, the archer behind the melee). The attack tokens themselves are the shared ones (src/actors/ai/
// tokens.js: 2 melee + 1 ranged per hero) — the band only decides WHERE the token-less members stand:
//   alarm      the first member that notices the hero shouts (brain.alert → band.raise): every live member of the band
//              is alerted at once wherever it stands (no line of sight needed) — the shout carries `ALARM_R` m.
//   encircle   the melee members without a token stand on a ring round the hero (their sheet's `bands.circle` m):
//              evenly spread angles from the hero, re-dealt every `REDEAL` frames; the light (`flank`) members take
//              the slots nearest the hero's back, the others keep the angle closest to where they already stand.
//   archer     the archers stand behind the melee, seen from the hero: on the far side of the melee's centroid, at
//              their keep distance, a few metres apart from each other sideways.
//
//   const band = joinBand(enemy, id)     (a member without a band id gets a band of its own)
//   band.raise(enemy, frame) → true for the shouter · band.slot(enemy, hero, frame, out) → out { x, z, r, angle }
//   band.archerSpot(enemy, hero, keepDist, behind, out) · band.members · band.stats · leaveBand(enemy)
// Pure (no three); one Map per scene (ctx.brigandBands).

export const BAND = Object.freeze({ alarmR: 40, redeal: 20, minGapDeg: 50 });
const TAU = Math.PI * 2;
const wrap = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

export function bandsOf(ctx) {
  return ctx.brigandBands || (ctx.brigandBands = new Map());
}

function createBand(id) {
  const members = [];
  const slots = new Map(); // enemy → angle (rad, polar round the hero, yaw convention atan2(dx, dz))
  const stats = { alarms: 0, alarmAt: -1, shouter: null, redeals: 0, maxEngaged: 0 };
  let dealtAt = -1e9;
  let dealtN = -1;

  // (reused arrays: the slot query runs per member per step — no allocation on the hot path)
  const ENG = [];
  const MEL = [];
  const ARC = [];
  const engagedMelee = (hero) => {
    ENG.length = 0;
    for (const m of members) if (!m.removed && m.fighter.alive && m.def.role !== 'archer' && m.brain && (m.brain.state === 'combat' || m.brain.state === 'alert') && m.brain.target === hero) ENG.push(m);
    return ENG;
  };

  function deal(hero, frame) {
    const list = engagedMelee(hero).slice();
    dealtAt = frame;
    dealtN = list.length;
    slots.clear();
    stats.redeals++;
    stats.maxEngaged = Math.max(stats.maxEngaged, list.length);
    if (!list.length) return;
    const hx = hero.actor.x;
    const hz = hero.actor.z;
    const cur = list.map((m) => Math.atan2(m.actor.x - hx, m.actor.z - hz));
    // the base angle: the mean direction of the members (the ring turns as little as possible)
    let sx = 0;
    let sz = 0;
    for (const a of cur) {
      sx += Math.sin(a);
      sz += Math.cos(a);
    }
    const base = Math.atan2(sx, sz);
    const n = list.length;
    const step = n === 1 ? 0 : Math.max((BAND.minGapDeg * Math.PI) / 180, TAU / n);
    const free = [];
    for (let k = 0; k < n; k++) free.push(wrap(base + (k - (n - 1) / 2) * step));
    const back = hero.actor.yaw + Math.PI;
    // flankers first: the slots nearest the hero's back
    const order = list.map((m, i) => i).sort((i, j) => (list[j].def.flank ? 1 : 0) - (list[i].def.flank ? 1 : 0));
    for (const i of order) {
      const m = list[i];
      let bi = 0;
      let bd = Infinity;
      for (let k = 0; k < free.length; k++) {
        const d = m.def.flank ? Math.abs(wrap(free[k] - back)) : Math.abs(wrap(free[k] - cur[i]));
        if (d < bd) {
          bd = d;
          bi = k;
        }
      }
      slots.set(m, free[bi]);
      free.splice(bi, 1);
    }
  }

  const band = {
    id: null,
    members,
    stats,
    alarmed: false,
    /** The first notice: alerts the whole band; true when `enemy` is the one who shouts. */
    raise(enemy, frame) {
      if (band.alarmed && frame - stats.alarmAt < 600) return false;
      band.alarmed = true;
      stats.alarms++;
      stats.alarmAt = frame;
      stats.shouter = enemy.id;
      for (const m of members) {
        if (m === enemy || m.removed || !m.fighter.alive || !m.brain) continue;
        if (Math.hypot(m.actor.x - enemy.actor.x, m.actor.z - enemy.actor.z) > BAND.alarmR) continue;
        if (m.brain.state === 'idle') m.brain.alert(frame, true);
      }
      enemy.ctx?.bus?.emit('brigand:alarm', { band: band.id, id: enemy.id, frame, x: enemy.actor.x, z: enemy.actor.z });
      return true;
    },
    /** The ring slot of a token-less melee member (world x / z). */
    slot(enemy, hero, frame, out) {
      const n = engagedMelee(hero).length;
      if (frame - dealtAt >= BAND.redeal || n !== dealtN || !slots.has(enemy)) deal(hero, frame);
      const a = slots.has(enemy) ? slots.get(enemy) : Math.atan2(enemy.actor.x - hero.actor.x, enemy.actor.z - hero.actor.z);
      const r = enemy.def.bands?.circle ?? 3.5;
      out.angle = a;
      out.r = r;
      out.x = hero.actor.x + Math.sin(a) * r;
      out.z = hero.actor.z + Math.cos(a) * r;
      return out;
    },
    /** The archer's spot behind the melee (seen from the hero), at `keep` m from the hero. */
    archerSpot(enemy, hero, keep, out) {
      MEL.length = 0;
      for (const m of members) if (!m.removed && m.fighter.alive && m.def.role !== 'archer') MEL.push(m);
      const mel = MEL;
      let cx = 0;
      let cz = 0;
      for (const m of mel) {
        cx += m.actor.x;
        cz += m.actor.z;
      }
      let dx;
      let dz;
      if (mel.length) {
        dx = cx / mel.length - hero.actor.x;
        dz = cz / mel.length - hero.actor.z;
      } else {
        dx = enemy.actor.x - hero.actor.x;
        dz = enemy.actor.z - hero.actor.z;
      }
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      ARC.length = 0;
      for (const m of members) if (!m.removed && m.fighter.alive && m.def.role === 'archer') ARC.push(m);
      const archers = ARC;
      const k = archers.indexOf(enemy);
      const side = archers.length > 1 ? (k - (archers.length - 1) / 2) * 3.5 : 0;
      out.x = hero.actor.x + dx * keep + dz * side;
      out.z = hero.actor.z + dz * keep - dx * side;
      return out;
    },
    /** Every member back to calm (the band went home / the hero is gone): a new alarm can be raised. */
    calm() {
      band.alarmed = false;
    },
  };
  band.id = id;
  return band;
}

export function joinBand(enemy, id) {
  const bands = bandsOf(enemy.ctx || {});
  const key = id || `solo-${enemy.id}`;
  let b = bands.get(key);
  if (!b) {
    b = createBand(key);
    bands.set(key, b);
  }
  if (!b.members.includes(enemy)) b.members.push(enemy);
  // W-13e: a named band is one token group (src/actors/ai/tokens.js: 2 melee + 1 ranged per group, 3 + 2 overall
  // with two groups on the hero); a member without a band id stays group-less (the old per-hero limits)
  if (id) enemy.tokenGroup = key;
  return b;
}

export function leaveBand(enemy, band) {
  if (!band) return;
  const i = band.members.indexOf(enemy);
  if (i >= 0) band.members.splice(i, 1);
  if (!band.members.length) bandsOf(enemy.ctx || {}).delete(band.id);
}
