// The interactive features of Z01-Z09 (W-20a; TERV 3.2, 3.6, E-15, D-37): the text cards of Bombadil's house (no NPC
// models — the table, the hearth tale, the window), the saucer's lone stone and its trap ("Hamis tűz": NOT a fire —
// the gold ring at its foot, or a rest within 3 m, puts the hero to sleep; 180 f of black; he wakes in the misty
// afternoon), and RV-3 (the wedge stone of the small barrow's end chamber, kicked out from inside).
//
//   const feats = createFeatures(ctx, { area, prog, hero, text, atmos, barrows, glints, groundY, triggers });
//   (triggers: the W-20b module of Z10-Z17 — its nearby() / use() share this module's prompt line)
//   feats.step(frame)       in the scene step, AFTER prog.step (it only prompts when the progression has nothing)
//   feats.render()          the fade layer is DOM; nothing per frame here
//   feats.state             { prompt, card, trap: { phase, … }, rv3: { t, open } } (QA)
//
// Prompts share the progression's 'hint' line: a feature prompt is shown only while progression.nearby() is empty,
// and only this module hides what it showed. Every effect is saved through the progression (state.world.flags:
// trapDone, rv3Open — additive fields, TERV 8.5) and the time of day (state.world.time) follows atmos.time.
import { giveLoot } from '../../progression/state.js';

const toMap = (a) => ({ x: a.x, y: -a.z, h: a.y });

export function createFeatures(ctx, o) {
  const { area, prog, hero, text, atmos, barrows } = o;
  const doc = o.doc || document;
  const f = hero.fighter;
  const state = prog.state;
  const flags = state.world.flags;
  const L = area.lines;
  const T = area.trap;
  const R = area.rv3;
  const st = {
    prompt: '',
    card: null,
    cardsShown: 0,
    trap: { phase: flags.trapDone ? 'done' : 'armed', at: -1, cause: null, ringGlint: -1, sleeps: 0 },
    rv3: { t: flags.rv3Open ? 1 : 0, open: !!flags.rv3Open, kicking: false, at: -1 },
    cold: false,
  };
  let frameNow = 0;

  // the black of the sleep: a DOM layer of its own (no shader)
  const fade = doc.createElement('div');
  fade.id = 'area-fade';
  fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:29;transition:opacity 1s linear';
  doc.body.appendChild(fade);
  const setFade = (v, s) => {
    fade.style.transitionDuration = `${s}s`;
    fade.style.opacity = String(v);
  };

  // --- the ring at the stone's foot (glint from the progression's set: its program is compiled with the scene)
  const ringAt = { x: T.ring[0], y: T.ring[1], h: o.groundY(T.ring[0], -T.ring[1]) };
  if (st.trap.phase === 'armed' && o.glints) st.trap.ringGlint = o.glints.add(ringAt.x, ringAt.h + 0.03, -ringAt.y, { phase: 0.3 });

  // --- RV-3: the wedge stone (W-16 door) — open at once when the save says so
  const wedge = barrows?.doors?.get(R.door) || null;
  if (wedge && st.rv3.open) wedge.set(1);

  // W-20h: the text cards of the open field (area.json fieldCards; K-39 #4 / W-20g extends the list) — measured from
  // the ground under the card, not from the house floor
  const fieldCards = (area.fieldCards?.list || []).map((c) => ({ ...c, hAt: o.groundY(c.at[0], -c.at[1]) }));
  // W-21e (K-47): the ranger marks near the secrets (guidance.js HINT_MARKS, passed as o.hintMarks) are read like the
  // field cards; a mark inside a barrow gives its floor height `h` (else the ground)
  for (const c of o.hintMarks || []) fieldCards.push({ ...c, hAt: c.h ?? o.groundY(c.at[0], -c.at[1]) });

  const inRect = (p, r) => p.x >= r.x[0] && p.x <= r.x[1] && p.y >= r.y[0] && p.y <= r.y[1];

  /** The feature the hero could use now: { kind, id, label, disabled? } or null. */
  function nearby() {
    if (!f.alive || st.trap.phase === 'sit' || st.trap.phase === 'black' || st.trap.phase === 'wake') return null;
    const p = toMap(hero.actor);
    // W-20c: RV-3's kick before the placed loot (the Z07 bier's mace lies within reach of the wedge stone)
    if (wedge && !st.rv3.open && !st.rv3.kicking && inRect(p, R.inside) && Math.abs(p.h - 36) < 1.5) return { kind: 'rv3', id: 'rv3', label: L.rv3Kick };
    // W-20b: the shortcuts, secrets and placed loot of Z10-Z17 (triggers.js) share this prompt line
    const tn = o.triggers?.nearby?.() || null;
    if (tn) return tn;
    // the trap: the ring first, then the false rest at the stone
    if (st.trap.phase === 'armed') {
      if (Math.hypot(p.x - ringAt.x, p.y - ringAt.y) <= 1.6 && Math.abs(p.h - ringAt.h) < 1.5) return { kind: 'ring', id: 'ring', label: L.trapRing };
      if (Math.hypot(p.x - T.at[0], p.y - T.at[1]) <= T.radius) return { kind: 'sit', id: 'sit', label: L.trapSit };
    }
    // RV-3
    if (wedge && !st.rv3.open && !st.rv3.kicking) {
      if (inRect(p, R.inside) && Math.abs(p.h - 36) < 1.5) return { kind: 'rv3', id: 'rv3', label: L.rv3Kick };
      if (inRect(p, R.outside) && p.h < 38.5) return { kind: 'rv3', id: 'rv3-closed', label: L.rv3Closed, disabled: true };
    }
    // the text cards of the house
    for (const c of area.cards) {
      if (c.requires && !flags[c.requires]) continue; // W-20c: the song card only after the banishing
      if (Math.hypot(p.x - c.at[0], p.y - c.at[1]) <= c.radius && Math.abs(p.h - o.floorY) < 1.2) return { kind: 'card', id: c.id, label: c.prompt, card: c };
    }
    for (const c of fieldCards) {
      if (Math.hypot(p.x - c.at[0], p.y - c.at[1]) <= c.radius && Math.abs(p.h - c.hAt) < 1.4) return { kind: 'card', id: c.id, label: c.prompt, card: c };
    }
    return null;
  }

  function showCard(c) {
    st.card = c.id;
    st.cardsShown++;
    // W-21e (K-46): the story card — centre-bottom, large, skippable (interact again or walk away), timed by its length
    if (text?.story) text.story(c.title, c.text);
    else text?.show('help', `${c.title}: ${c.text}`, { frames: 60 * 25 });
    ctx.bus.emit('area:card', { id: c.id, frame: frameNow });
    // W-20c [értelmezés]: Bombadil's song (TERV 5.6: an event gives it) — learnt once from the card after the banishing
    if (c.learn && prog.learnSpell?.(c.learn)) text?.show('toast', `Megtanultad: ${c.title}`, { frames: 240 });
  }
  function hideCard() {
    if (!st.card) return;
    st.card = null;
    text?.hide(text?.story ? 'story' : 'help');
  }

  // ------------------------------------------------------------------------------------------- the trap
  function startTrap(cause) {
    const tr = st.trap;
    tr.phase = 'sit';
    tr.cause = cause;
    tr.at = frameNow;
    f.controlLock = true;
    if (cause === 'ring') {
      const r = giveLoot(state, { id: 'goldRing', n: 1 });
      if (tr.ringGlint >= 0) o.glints.remove(tr.ringGlint);
      tr.ringGlint = -1;
      text?.show('toast', `Felvetted: ${r.hu}`, { frames: 150 });
      ctx.bus.emit('progression:loot', { id: 'goldRing', n: 1, ok: r.ok, kind: r.kind, frame: frameNow, trap: true });
    }
    // the sit: the hero kneels / rests (the crouch pose) while the eyes grow heavy
    setFade(0.55, cause === 'ring' ? 1.0 : T.sitS);
    text?.show('sub', L.trapSleep, { frames: 150 });
    ctx.bus.emit('area:trap', { phase: 'sit', cause, frame: frameNow });
  }
  function stepTrap() {
    const tr = st.trap;
    const sitF = tr.cause === 'ring' ? 60 : Math.round(T.sitS * 60);
    if (tr.phase === 'sit' && frameNow - tr.at >= sitF) {
      tr.phase = 'black';
      tr.at = frameNow;
      tr.sleeps++;
      setFade(1, 0.5);
      ctx.bus.emit('area:trap', { phase: 'black', cause: tr.cause, frame: frameNow });
    } else if (tr.phase === 'black' && frameNow - tr.at >= T.blackFrames) {
      // asleep: the misty afternoon falls (TERV 3.8: the trap → "Ködös délután"), at once behind the black
      atmos.time.trap();
      atmos.setState('mist', 0);
      flags.trapDone = true;
      state.world.time = 'mist';
      flags.mistDone = true;
      tr.phase = 'wake';
      tr.at = frameNow;
      setFade(0, 2.0);
      prog.save();
      ctx.bus.emit('area:trap', { phase: 'wake', cause: tr.cause, frame: frameNow });
    } else if (tr.phase === 'wake' && frameNow - tr.at >= 90) {
      tr.phase = 'done';
      f.controlLock = false;
      text?.show('toast', L.trapWake, { frames: 240 });
      ctx.bus.emit('area:trap', { phase: 'done', cause: tr.cause, frame: frameNow });
    }
  }

  // ------------------------------------------------------------------------------------------- RV-3
  function kick() {
    st.rv3.kicking = true;
    st.rv3.at = frameNow;
    ctx.bus.emit('area:rv3', { phase: 'kick', frame: frameNow });
  }
  function stepRv3() {
    const r = st.rv3;
    if (!r.kicking) return;
    const k = Math.min(1, (frameNow - r.at) / R.frames);
    r.t = k * k * (3 - 2 * k);
    wedge.set(r.t);
    if (k >= 1) {
      r.kicking = false;
      r.open = true;
      flags.rv3Open = true;
      // W-20b: also the TERV 8.5 shortcut field (additive)
      if (state.world.shortcuts) state.world.shortcuts.rv3 = true;
      prog.save(false);
      text?.show('toast', L.rv3Open, { frames: 200 });
      ctx.bus.emit('area:rv3', { phase: 'open', frame: frameNow });
    }
  }

  // ------------------------------------------------------------------------------------------- the step
  function setPrompt(label) {
    if (label === st.prompt) return;
    // never hide a line the progression put up (its own prompts win)
    if (!label && st.prompt) text?.hide('hint');
    st.prompt = label;
    if (label) text?.show('hint', label, { frames: 0 });
  }

  function use(n) {
    if (!n || n.disabled) return false;
    if (n.kind === 'tr') return o.triggers.use(n);
    if (n.kind === 'card') {
      // (a card whose reading time ran out reads again on the next press — W-21e)
      if (st.card === n.id && (!text?.visible || text.visible(text.story ? 'story' : 'help'))) hideCard();
      else showCard(n.card);
      return true;
    }
    if (n.kind === 'ring') {
      startTrap('ring');
      return true;
    }
    if (n.kind === 'sit') {
      startTrap('sit');
      return true;
    }
    if (n.kind === 'rv3') {
      kick();
      return true;
    }
    return false;
  }

  const api = {
    state: st,
    fade,
    ring: ringAt,
    nearby,
    use,
    step(frame) {
      frameNow = frame;
      stepTrap();
      stepRv3();
      // the cold of the stone (TERV 3.2: +1.5/s within 6 m; the cold meter itself is W-22 / W-24's): a flag + event
      const p = toMap(hero.actor);
      const cold = f.alive && Math.hypot(p.x - T.at[0], p.y - T.at[1]) <= T.coldRadius;
      if (cold !== st.cold) {
        st.cold = cold;
        ctx.bus.emit('area:cold', { on: cold, rate: 1.5, source: 'z08-stone', frame });
      }
      if (st.trap.phase === 'sit' || st.trap.phase === 'black' || st.trap.phase === 'wake') {
        setPrompt('');
        return;
      }
      // a card closes when the hero walks away from it
      if (st.card) {
        const c = area.cards.find((x) => x.id === st.card) || fieldCards.find((x) => x.id === st.card);
        if (!c || Math.hypot(p.x - c.at[0], p.y - c.at[1]) > c.radius + 1.0) hideCard();
      }
      if (frame % 6 !== 0 && !ctx.input?.intent?.(0)?.cmd?.interact) return;
      const busy = !!prog.menu?.isOpen || prog.deathAt >= 0 || !!prog.nearby();
      if (busy) {
        // the progression owns the line now (it overwrote ours or will hide its own): forget ours without hiding
        st.prompt = '';
        return;
      }
      const n = nearby();
      setPrompt(n ? `E / Y: ${n.label}` : '');
      const it = ctx.input?.intent ? ctx.input.intent(0) : null;
      if (n && it?.cmd.interact && f.act.kind === 'idle' && !f.controlLock) use(n);
    },
    dispose() {
      fade.remove();
    },
  };
  return api;
}
