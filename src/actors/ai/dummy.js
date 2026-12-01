// The training dummy's AI (TERV 4.10; data: src/data/enemies/dummy.js). A swivelling post — it never walks — with
// three modes the sandbox cycles with F4 (src/ui/debug-hud.js) or `&dummy=<mode>` in the URL:
//   counter  (default) after being hit it strikes back with the marked 30-frame blow, if the hero is still in reach
//            within 2 s and an attack token is free (TERV 6 intro: tokens apply to the dummy too)
//   attack   it attacks on its own whenever the hero is in reach and it gets a token (the counter blow, sometimes the
//            slow overhead) — with several dummies (&enemy=dummy&n=3) the 2-melee-token rule is visible
//   passive  a punching bag: no attack, no turning (backstab practice)
// Everything else (tokens, facing, attack start, token release) is the shared skeleton of brain.js.
import { isFree } from '../../combat/actions.js';
import { AI, createBrain } from './brain.js';

const D2R = Math.PI / 180;

/** Dummy-specific numbers (frames at 60 Hz, metres). */
export const DUMMY_AI = Object.freeze({
  faceRange: 8, //       turns towards a hero within this distance (not in passive mode)
  counterDelay: 1, //    frames after the hit before the counter may start (it also waits until the flinch is over)
  counterWindow: 120, // the counter is dropped if it could not start within 2 s
  faceDeg: 45, //        the counter starts only roughly facing the hero (the startup tracking does the rest)
});

export const MODES = Object.freeze(['counter', 'attack', 'passive']);

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const mode = MODES.includes(enemy.opts?.mode) ? enemy.opts.mode : def.mode || 'counter';
  const brain = createBrain(enemy, env, {
    static: true,
    mode,
    decide,
    onHit(b, e) {
      if (b.mode !== 'counter' || !e.attacker || e.attacker.team !== 'player') return;
      b.counterAt = e.frame + DUMMY_AI.counterDelay;
      b.counterUntil = e.frame + DUMMY_AI.counterWindow;
    },
  });
  brain.counterAt = -1;
  brain.counterUntil = -1;
  /** Next mode in the cycle (F4); returns the new mode. */
  brain.cycleMode = () => {
    brain.mode = MODES[(MODES.indexOf(brain.mode) + 1) % MODES.length];
    brain.counterAt = -1;
    return brain.mode;
  };
  return brain;
}

function inReach(b, row, slack) {
  return b.dist <= (row.reach ?? 2) + (b.target.radius ?? 0.35) + slack;
}

function decide(b, frame) {
  const f = b.enemy.fighter;
  const t = b.target;
  if (!t) {
    b.state = 'idle';
    return;
  }
  b.state = b.dist <= AI.sightRange ? 'combat' : 'idle';
  if (b.mode !== 'passive' && b.dist <= DUMMY_AI.faceRange) b.face(t);
  if (!isFree(f)) return;
  const atk = b.enemy.def.attacks;
  if (b.mode === 'counter') {
    if (b.counterAt < 0 || frame < b.counterAt) return;
    if (frame > b.counterUntil) {
      b.counterAt = -1;
      return;
    }
    if (inReach(b, atk.counter, 0.3) && Math.abs(b.angle) <= DUMMY_AI.faceDeg * D2R && b.request(frame)) {
      b.attack('counter', frame);
      b.counterAt = -1;
    }
  } else if (b.mode === 'attack') {
    if (!inReach(b, atk.counter, AI.attackSlack) || Math.abs(b.angle) > AI.attackFaceDeg * D2R) return;
    if (!b.request(frame)) return;
    const name = b.pickAttack() || 'counter';
    b.attack(name, frame);
  }
}
