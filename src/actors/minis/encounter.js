// W-41e: a Shire mini-boss fight (TERV-2b 1.2 "Mini-főellenség sérülése … 50 %-a megmarad", 4.3 Ú-10 / Ú-11 / Ú-12b)
// — the glue between a spawned mini-boss (data `mini`: { id, gate, phase2, reward }) and the campaign record. The
// rules are W-34c's (src/progression/death.js miniStart / miniRemember / miniDefeated, the save's roguelite.minis — no
// new save field); this module only applies them to an enemy and shows the fight:
//   start      the enemy's HP = miniStart × max (a fight lost or left earlier: 50 % of what it lost then stays lost);
//              a defeated one is not to be spawned at all (`miniGone(state, def)`)
//   remember   the hero fainted / rested while it lived: miniRemember(start, now) → the next fight's start
//   defeat     for good: miniDefeated (world.deadForever), the reward (TERV-2b 4.3 "Jutalom": treasure, smith's iron,
//              tanulság, the gear into `owned`, +1 talent point 'mini:<id>'), the gold banner
//   the bar    the boss bar (W-21 HUD 'boss:bar': the name, the HP, the phase) while it fights the hero within 30 m;
//              the phase-2 mark below `mini.phase2`
// The XP of the kill stays the host's (the campaign's / the proto roguelite's kill handler: gainXpRL — the first defeat
// of the type is the ellenfél-ismeret there). Works without a save record (state null: no memory, no reward).
//
//   const E = bindMini(ctx, enemy, { state, name, getHero, banner });   (banner: the HUD's hud.banner(text, gold, size))
//   E.step(frame) · E.remember() · E.dispose() · E.info() → { id, start, hp, phase, bar, defeated }
// Events: 'mini:fight' { id, phase: 'start' | 'phase2' | 'remember' | 'defeated' | 'leave', frame, start, hp }.
import { miniDefeated, miniRemember, miniStart } from '../../progression/death.js';
import { addLore, rl } from '../../progression/roguelite.js';
import { awardTalent } from '../../progression/talents.js';

/** Bar distance (m) and the hide delay after the fight is left (frames). */
export const MINI_BAR = Object.freeze({ within: 30, hideAfter: 90 });

/** True when this mini-boss of the def was defeated on the record (it never comes back). */
export function miniGone(state, def) {
  return !!(state && def?.mini && rl(state).minis[def.mini.id]?.defeated);
}

export function bindMini(ctx, enemy, { state = null, name = null, getHero = null, banner = null } = {}) {
  const def = enemy.def;
  const M = def.mini;
  const f = enemy.fighter;
  const bus = ctx.bus || null;
  const hero = () => (getHero ? getHero() : ctx.combat?.players?.[0] || null);
  const E = { id: M.id, start: 1, phase: 1, bar: false, defeated: false, lastFight: -1e9, remembered: 0 };
  E.start = state ? miniStart(state, M.id) : 1;
  if (E.start > 0 && E.start < 1) f.hp = Math.max(1, Math.round(f.hpMax * E.start));
  enemy.mini = E;
  const label = name || def.hu;
  const emit = (phase, frame) => bus?.emit('mini:fight', { id: M.id, phase, frame, start: E.start, hp: f.hp / f.hpMax });
  emit('start', ctx.combat?.frame ?? 0);

  function showBar() {
    if (E.bar) return;
    E.bar = true;
    bus?.emit('boss:bar', { op: 'show', id: `mini:${M.id}`, name: label, fighter: f, phase: E.phase });
  }
  function hideBar() {
    if (!E.bar) return;
    E.bar = false;
    bus?.emit('boss:bar', { op: 'hide', id: `mini:${M.id}` });
  }

  const offPhase = bus?.on('combat:phase', (e) => {
    if (e.phase !== 'death' || e.id !== f.id || E.defeated) return;
    E.defeated = true;
    hideBar();
    if (state) {
      miniDefeated(state, M.id, enemy.id);
      const R = M.reward || {};
      if (R.treasure) state.treasure = (state.treasure | 0) + R.treasure;
      if (R.smithIron) state.items.smithIron = (state.items.smithIron | 0) + R.smithIron;
      if (R.lore) addLore(state, R.lore);
      if (R.gear?.length) {
        if (!Array.isArray(state.owned)) state.owned = [];
        for (const id of R.gear) if (!state.owned.includes(id)) state.owned.push(id);
      }
      E.talent = awardTalent(state, `mini:${M.id}`);
    }
    banner?.(`${label[0].toUpperCase()}${label.slice(1)} legyőzve`, true, 'big');
    emit('defeated', e.frame);
  });

  E.step = (frame) => {
    if (E.defeated || !f.alive) return;
    const h = hero();
    const st = enemy.brain?.state;
    const near = h && Math.hypot(h.actor.x - f.actor.x, h.actor.z - f.actor.z) <= MINI_BAR.within;
    if (near && h.alive && (st === 'combat' || st === 'alert')) {
      E.lastFight = frame;
      showBar();
    } else if (E.bar && frame - E.lastFight > MINI_BAR.hideAfter) {
      hideBar();
      emit('leave', frame);
    }
    if (E.phase === 1 && f.hp <= f.hpMax * (M.phase2 ?? 0.5)) {
      E.phase = 2;
      if (E.bar) bus?.emit('boss:bar', { op: 'phase', id: `mini:${M.id}`, phase: 2 });
      emit('phase2', frame);
    }
  };
  /** The hero fainted or rested while it lived: 50 % of this fight's loss stays (W-34c). Returns the next start. */
  E.remember = () => {
    hideBar();
    if (E.defeated || !f.alive) return E.start;
    const now = f.hp / f.hpMax;
    if (state && now < E.start - 1e-4) E.start = miniRemember(state, M.id, E.start, now);
    E.remembered++;
    emit('remember', ctx.combat?.frame ?? 0);
    return E.start;
  };
  E.info = () => ({ id: M.id, start: E.start, hp: f.hp / f.hpMax, phase: E.phase, bar: E.bar, defeated: E.defeated });
  E.dispose = () => {
    hideBar();
    offPhase?.();
  };
  return E;
}
