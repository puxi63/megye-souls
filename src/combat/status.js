// The hero's status meters (TERV 4.7 "Állapotmérők a játékoson"; W-22): COLD and SLEEP, 0–100, build-up × (1 − the
// clothing's resistance / 100). The fear meter belongs to the Black Rider (Szelet+, W-24) — not here.
//
//   cold   sources: the barrow-wight's touch (its grasp +60, its sweep +25 — 'combat:status' { kind: 'cold', amount }),
//          the crawling hand (+15, its latch), the fog (+1 / s: the misty states), an ancient stone within 6 m (+1.5 / s:
//          the area's 'area:cold' { on, rate } event, W-20a). Full → FROZEN 120 f: no movement, no roll, +20 % damage
//          taken; afterwards the meter stands at 40. Decay −5 / s; −15 / s within 4 m of a fire; 0 in the fog and by a
//          stone (while a source works there is no decay). Remedy: fire, sunlight, athelas ('combat:cleanse').
//   sleep  sources: the wight's chant (#4: +0.8 / f inside its 12 m circle — addSleep), the saucer's stone (W-20a's trap
//          — 'combat:status' { kind: 'sleep', amount }). Full → ASLEEP 120 f (the crawling hand leaps at the throat,
//          W-15: fighter.asleep); afterwards 0. Decay −20 / s when no source works. Remedy: breaking the source, athelas.
//
// The reactions are the player's staggers 'frozen' / 'asleep' (src/data/frames.js reactions; the clips: player.js);
// while they last `fighter.frozen` / `fighter.asleep` are true (the crawling hand's #4 reads them) and a frozen hero
// takes × `fighter.takenMul` (resolve.js). Out: 'combat:statusChange' { id, player, kind, state: 'frozen' | 'asleep' |
// 'end' } and the meters on `fighter.status` { cold, sleep } (the HUD's status row reads them, src/fx/status-hud.js).
//
//   const st = createStatus(world, { getFog: () => 0..1, getWarmth: (f) => bool });   // combat.js makes it
//   st.step(frame)  (in the combat step, after the controllers) · st.addSleep(f, amount) · st.addCold(f, amount)
import { reactions } from '../data/frames.js';
import { startStagger } from './actions.js';

/** TERV 4.7 numbers (per second → per frame at 60 Hz). */
export const STATUS = Object.freeze({
  max: 100,
  cold: Object.freeze({ decay: 5 / 60, warmDecay: 15 / 60, warmRadius: 4, fog: 1 / 60, fogOn: 0.5, frozen: 120, after: 40, takenMul: 1.2 }),
  sleep: Object.freeze({ decay: 20 / 60, asleep: 120, after: 0 }),
});

/** Is the fighter's current reaction a status lock (frozen / asleep)? */
const lockOf = (f) => (f.act.kind === 'stagger' && (f.act.reaction === 'frozen' || f.act.reaction === 'asleep') ? f.act.reaction : null);

export function createStatus(world, { getFog = () => 0, getWarmth = () => false } = {}) {
  const bus = world.bus;
  const areaCold = { on: false, rate: 0 };
  const sleepIn = new Map(); // fighter → sleep added this step (a source works: no decay)
  const stats = { frozen: 0, asleep: 0, cleansed: 0 };

  const meters = (f) => f.status || (f.status = { cold: 0, sleep: 0, lock: null, lockT: 0, inFog: false, warm: false });
  const resOf = (f, kind) => Math.max(0, Math.min(100, f.statusRes?.[kind] ?? 0)) / 100;

  function addCold(f, amount) {
    if (!f || !f.alive || !(amount > 0)) return;
    const m = meters(f);
    if (m.lock === 'frozen') return; // the frozen spell runs: nothing more builds up
    if (f.coldBlockUntil > (world.frame ?? 0)) return; // (W-34h: the athelas poultice — the cold does not build)
    m.cold = Math.min(STATUS.max, m.cold + amount * (1 - resOf(f, 'cold')));
  }
  function addSleep(f, amount) {
    if (!f || !f.alive || !(amount > 0)) return;
    const m = meters(f);
    sleepIn.set(f, (sleepIn.get(f) || 0) + amount);
    if (m.lock === 'asleep') return;
    m.sleep = Math.min(STATUS.max, m.sleep + amount * (1 - resOf(f, 'sleep')));
  }

  const byId = (id, player) => world.players.find((p) => p.id === id || (player != null && p.player === player)) || null;
  const offs = bus ? [
    bus.on('combat:status', (e) => {
      const f = byId(e.id, e.player);
      if (!f) return;
      if (e.kind === 'cold') addCold(f, e.amount);
      else if (e.kind === 'sleep') addSleep(f, e.amount);
    }),
    bus.on('area:cold', (e) => {
      areaCold.on = !!e.on;
      areaCold.rate = e.rate ?? 1.5;
    }),
    bus.on('combat:cleanse', (e) => {
      const f = byId(e.id, e.player);
      if (!f) return;
      const m = meters(f);
      m.cold = 0;
      m.sleep = 0;
      stats.cleansed++;
    }),
  ] : [];

  function lock(f, kind, frame) {
    const m = meters(f);
    startStagger(f, kind, frame);
    m.lock = kind;
    m.lockT = 0;
    if (kind === 'frozen') {
      f.frozen = true;
      f.takenMul = STATUS.cold.takenMul;
      stats.frozen++;
    } else {
      f.asleep = true;
      stats.asleep++;
    }
    bus?.emit('combat:statusChange', { frame, id: f.id, player: f.player, kind: kind === 'frozen' ? 'cold' : 'sleep', state: kind });
  }
  function unlock(f, frame) {
    const m = meters(f);
    const kind = m.lock;
    m.lock = null;
    f.frozen = false;
    f.asleep = false;
    f.takenMul = 1;
    if (kind === 'frozen') m.cold = Math.min(m.cold, STATUS.cold.after);
    else if (kind === 'asleep') m.sleep = STATUS.sleep.after;
    bus?.emit('combat:statusChange', { frame, id: f.id, player: f.player, kind: kind === 'frozen' ? 'cold' : 'sleep', state: 'end' });
  }

  const api = {
    stats,
    meters,
    addCold,
    addSleep,
    /** In the combat step (after the controllers): sources, decay, the locks. */
    step(frame) {
      const P = world.players;
      const fog = getFog() >= STATUS.cold.fogOn;
      for (let i = 0; i < P.length; i++) {
        const f = P[i];
        const m = meters(f);
        // the lock of a frozen / asleep spell: ends with its stagger (or with death / another reaction)
        if (m.lock) {
          if (lockOf(f) !== m.lock || !f.alive) unlock(f, frame);
          else {
            m.lockT++;
            // the asleep stagger lasts longer than the sleep (the getup clip): awake from 120 f on
            if (m.lock === 'asleep' && m.lockT >= STATUS.sleep.asleep) f.asleep = false;
          }
        }
        if (!f.alive) {
          m.cold = 0;
          m.sleep = 0;
          continue;
        }
        // full → the lock (only from a state the hero can be locked in: not dead, not already locked / held); checked
        // before this step's decay, so a meter filled in the last step locks
        if (!m.lock && f.act.kind !== 'critted' && f.act.kind !== 'dead') {
          if (m.cold >= STATUS.max - 1e-6) lock(f, 'frozen', frame);
          else if (m.sleep >= STATUS.max - 1e-6) lock(f, 'asleep', frame);
        }
        // cold: the sources first (no decay while one works), else the decay (faster by a fire)
        m.inFog = fog;
        const src = (areaCold.on && f.player === 0 ? areaCold.rate / 60 : 0) + (fog ? STATUS.cold.fog : 0);
        if (src > 0) addCold(f, src);
        else if (m.cold > 0) {
          m.warm = getWarmth(f);
          // (W-34d GY-06: the cold falls 5 → 8 / s — `fighter.mods.coldDecay` per second)
          m.cold = Math.max(0, m.cold - (m.warm ? STATUS.cold.warmDecay : STATUS.cold.decay) - (f.mods ? f.mods.coldDecay / 60 : 0));
        }
        // sleep: decays only when no source worked this step
        if (!sleepIn.get(f) && m.sleep > 0 && m.lock !== 'asleep') m.sleep = Math.max(0, m.sleep - STATUS.sleep.decay);
      }
      sleepIn.clear();
    },
    dispose() {
      for (const off of offs) off?.();
    },
  };
  return api;
}

/** The reaction lengths (src/data/frames.js) — QA / HUD read them through here. */
export const STATUS_REACTIONS = Object.freeze({ frozen: reactions.frozen, asleep: reactions.asleep });
