// W-62 ("Beépített tanítás", TODO-QUEUE 2026-11-23): the triggers of the Shire's one-time contextual hints — woven
// into the flow, not a level of its own. The hint API, the catalogue and the save are tutorial.js's (W-40a); this
// module only watches the game and calls tut.offer(id) at the FIRST FITTING SITUATION and tut.complete(id) once the
// player did the thing (a hint whose thing was already done is never shown).
//
//   const teach = createTeach(ctx, { tut, hero, actors, campaign, prologue, chestMarks });
//   teach.step(frame)       every simulation step (polls every POLL frames; nothing allocated)
//   teach.flags / teach.stats / teach.dispose()
//
// The situations (TEACH_SPOTS: the W-42 / W-65 groups that teach; no new group — the detectors are generic, so the
// same lesson also comes at any later fitting place):
//   decoy       an unaware PATROL within 24 m (the first: M03-p2, the lantern patrol round the Party Tree after the
//               pack; by day M03-d4 / M04-d2) — the stone thrown behind it
//   backstab    an ASLEEP drover within 14 m (the night camps: M04-n3 by the mill, M06-camp, MO6-n, M10-n3) — or the
//               hero crouched behind an unaware enemy within 8 m
//   faint       the first faint → the pile's line (the map marks the pile: src/ui/map.js `markers.pile`)
//   + the fight: lock-on (if the mill fight was skipped), focus ≥ 40 (the empowered art), a charged invocation, a
//   knife at 6–18 m, a shield parry; the stealth slot near an unaware foe; a smoke tow in the throw slot
//   + the rest: the camp (after the first rest), talent points, herbs (cooking), a ring, smith materials, the
//   handbook itself; the map (after the mill); a glinting chest (W-64) within the glint's reach.
// W-64's empty start: no gear hint before the pack is taken (prologue.kitWaiting) — the hero has none of it yet.
// The line hides under the rest menu and the map (tut.hold) and its time waits there.
import { matHave } from '../../progression/smith.js';
import { pointsOf } from '../../progression/talents.js';
import { RINGS } from '../../data/rings.js';
import { ownedArtItems } from '../../progression/art-items.js'; // W-73
import { ownsBow } from '../../progression/bow.js'; // W-73
import { GROUP_BY_ID } from './population.js';
import { openChests } from './chest-marks.js';
import { STAGES } from './data.js';

export const POLL = 12; // frames between two looks at the world

/** The teaching situations of the Shire: the existing groups that carry a lesson (QA checks them against GROUPS). */
export const TEACH_SPOTS = Object.freeze([
  Object.freeze({ hint: 'decoy', group: 'M03-p2', mode: 'patrol', note: 'az első járőr a csomag után: lámpás járőr az Ünnepfa körül (éjjel, prológus)' }),
  Object.freeze({ hint: 'decoy', group: 'M03-d4', mode: 'patrol', note: 'nappal a C-sor udvarán' }),
  Object.freeze({ hint: 'decoy', group: 'M04-d2', mode: 'patrol', note: 'nappal a malom felé vezető úton' }),
  Object.freeze({ hint: 'backstab', group: 'M04-n3', mode: 'sleep', note: 'alvó hajcsár-tábor a malom mellett (éjjel)' }),
  Object.freeze({ hint: 'backstab', group: 'M06-camp', mode: 'sleep', note: 'a felborult szekér bandájának éjjeli tábora' }),
  Object.freeze({ hint: 'backstab', group: 'MO6-n', mode: 'sleep', note: 'a Zöld-dombvidék hajcsár-tábora (éjjel)' }),
]);

/** The ranges (m). */
export const TEACH_RANGE = Object.freeze({ patrol: 24, sleeper: 14, behind: 8, fight: 12, knifeMin: 6, knifeMax: 18, parry: 6, stealth: 20 });

const SMITH_MATS = Object.freeze(['smithIron', 'orcIron', 'leather', 'ancientWork', 'westernShard']);

export function createTeach(ctx, { tut, hero, actors, campaign, prologue, chestMarks = null }) {
  const hf = hero.fighter;
  const state = campaign.state;
  const flags = {};
  const stats = { offers: 0, did: 0, polls: 0 };
  if (prologue?.env) prologue.env.w62 = flags; // the done-tests read env.w62 (tutorial.js W62)
  let menuOpen = false;
  let rests = 0;
  let chestsOpen = openChests(state).length;

  const offer = (id) => {
    if (tut.seen(id) || flags[id]) return false;
    const ok = tut.offer(id);
    if (ok) stats.offers++;
    return ok;
  };
  const did = (id) => {
    if (flags[id]) return;
    flags[id] = true;
    stats.did++;
    tut.complete(id);
  };
  const mine = (e) => e && (e.fid === hf.id || e.id === hf.id);

  const offs = [];
  const on = (name, fn) => offs.push(ctx.bus.on(name, fn));
  on('combat:focus', (e) => mine(e) && e.phase === 'empower' && did('focus'));
  on('combat:invocation', (e) => e.fid === hf.id && e.phase === 'charges' && did('invoke'));
  on('combat:throw', (e) => {
    if (e.fid !== hf.id || e.phase !== 'launch') return;
    if (e.item === 'thrKnife') did('knife');
    else if (e.item === 'thrStone') did('decoy');
    else if (e.item === 'thrSmoke') did('smoke');
  });
  on('combat:stealth', (e) => e.id === hf.id && e.phase === 'start' && did('stealthArt'));
  on('combat:hit', (e) => {
    if (e.attacker !== hf) return;
    if (e.crit === 'backstab' || e.crit === 'stomp') did('backstab');
  });
  on('combat:parry', (e) => e.id === hf.id && did('parry'));
  // W-73: the bow's first arrow loosed; the combat arts' row seen at a fire (the rest menu below)
  on('combat:bowShot', (e) => e.id === hf.id && e.phase === 'launch' && did('bow'));
  on('progression:death', () => offer('faint'));
  on('progression:recover', () => did('faint'));
  on('herb:gather', () => offer('cooking'));
  let atFire = false;
  on('restmenu:open', (e) => {
    menuOpen = true;
    atFire = !!e?.fire; // (the equipment page alone — Tab / View held — is no rest)
    tut.hold('menu', true);
    // what the rest menu's own rows show was seen there
    for (const id of ['camp', 'talents', 'cooking', 'rings', 'smith', 'lessons', 'arts']) if (tut.active === id || tut.queue.includes(id)) did(id);
  });
  on('restmenu:close', () => {
    menuOpen = false;
    tut.hold('menu', false);
    if (!atFire) return;
    rests++;
    if (packed()) offer('camp'); // the first time up from the fire: the camp upgrades wait there next time
    if (rests >= 2 || tut.seenList().length >= 8) offer('lessons');
  });
  on('map:open', () => {
    tut.hold('map', true);
    did('map');
  });
  on('map:close', () => tut.hold('map', false));

  const stageIdx = () => STAGES.indexOf(state.world?.shire?.stage || 'intro');
  const packed = () => !prologue || !prologue.kitWaiting;
  /** Behind the enemy: the hero within ±~70° of its back. */
  function behind(e) {
    const a = e.actor;
    const dx = hero.actor.x - a.x;
    const dz = hero.actor.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    return (Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz) / d < -0.35;
  }

  function poll() {
    stats.polls++;
    if (!hf.alive || menuOpen) return;
    const stage = stageIdx();
    // ---- the world around the hero: the nearest of each kind
    let fight = Infinity;
    let fightAtk = false;
    let patrol = Infinity;
    let sleeper = Infinity;
    let back = Infinity;
    let unaware = Infinity;
    const list = actors.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.fighter?.alive || !e.brain) continue;
      const d = Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z);
      if (d > TEACH_RANGE.patrol) continue;
      const st = e.brain.state;
      if (e.brain.sleep?.state === 'asleep') {
        sleeper = Math.min(sleeper, d);
        continue;
      }
      if (st === 'combat' || st === 'alert') {
        if (d < fight) {
          fight = d;
          fightAtk = !!e.brain.attacking;
        }
        continue;
      }
      if (st !== 'idle') continue;
      unaware = Math.min(unaware, d);
      const g = e.popGroup ? GROUP_BY_ID[e.popGroup] : null;
      if ((g && g.mode === 'patrol') || e.brain.mode === 'patrol') patrol = Math.min(patrol, d);
      if (d <= TEACH_RANGE.behind && behind(e)) back = Math.min(back, d);
    }
    const crouched = !!hero.crouch?.on;
    if (fight <= TEACH_RANGE.fight) {
      if (stage >= STAGES.indexOf('mill')) offer('lockOn');
      if (packed()) {
        const inv = hf.inv;
        if (inv?.slots?.some((id) => id && (inv.charges?.[id] ?? 0) > 0)) offer('invoke');
        if ((hf.throwStock?.thrKnife ?? 0) > 0 && fight >= TEACH_RANGE.knifeMin && fight <= TEACH_RANGE.knifeMax) offer('knife');
        if (hf.blockGuard?.kind === 'shield' && hf.skillMode !== 'bash' && fight <= TEACH_RANGE.parry && fightAtk) offer('parry');
      }
    }
    if (packed()) {
      if (sleeper <= TEACH_RANGE.sleeper || (crouched && back <= TEACH_RANGE.behind)) offer('backstab');
      if (patrol <= TEACH_RANGE.patrol) offer('decoy');
      if (hf.stealthSlot && crouched && unaware <= TEACH_RANGE.stealth) offer('stealthArt');
      if ((hf.focus?.value ?? 0) >= 40) offer('focus');
      if ((hf.throwStock?.thrSmoke ?? 0) > 0) offer('smoke');
    }
    // ---- the rest's systems (an offer waits for the line; the rest menu completes them)
    if (packed() && state.roguelite) {
      if (pointsOf(state).free > 0) offer('talents');
      if ((state.owned || []).some((id) => RINGS[id])) offer('rings');
      if (SMITH_MATS.some((id) => matHave(state, id) > 0)) offer('smith');
      if (Object.values(state.roguelite?.herbs || {}).some((n) => n > 0)) offer('cooking');
      if (ownedArtItems(state).length) offer('arts'); // (W-73)
    }
    if (packed() && ownsBow(state)) offer('bow'); // (W-73: the hunting bow is in the pack)
    if (stage >= STAGES.indexOf('mill')) offer('map');
    // ---- W-64: a glinting chest within the glint's reach; opening one is the lesson done
    // (R1: never over the story's own in-flow hints — its prio 2 took the line from the first 'move' hint in Bag End's
    // guest room and from the 'hide' hint at the Rider's door. So not in the prologue's scripted night up to the mill
    // (Bag End's pack chest is taught by the story's own 'interact' prompt), and not while a story hint is up or queued)
    const storyHint = (id) => !!id && !tut.table?.[id]?.w62;
    const scripted = stage < STAGES.indexOf('mill');
    if (chestMarks?.stats?.near > 0 && !scripted && !storyHint(tut.active) && !tut.queue.some(storyHint)) offer('chest');
    const open = openChests(state).length;
    if (open > chestsOpen) did('chest');
    chestsOpen = open;
  }

  return {
    flags,
    stats,
    step(frame) {
      if (frame % POLL === 0) poll();
    },
    /** QA: one look now. */
    poll,
    dispose() {
      for (const f of offs) f?.();
    },
  };
}
