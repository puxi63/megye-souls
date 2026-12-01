// Controller rumble (TERV 4.9 "Rezgés"): `vibrationActuator.playEffect('dual-rumble')`, ONLY on a pad that supports
// it, only for a player whose current device is a pad, and only while the setting `core.rumble` is on (D-39).
//
//   rumble.play(player, 'hitLight')            // one of RUMBLE below
//   rumble.play(player, 'damageTaken', 0.5)    // 'damageTaken' scales its length 150…250 ms with amount 0…1
//   rumble.play(player, { ms: 90, weak: 0.6, strong: 0.2 })
// The bus event `rumble` ({ player, kind, amount }) does the same (W-10 emits it on the hit frame).

/** The table of TERV 4.9: duration (ms), weak (high-frequency) and strong (low-frequency) motor magnitudes. */
export const RUMBLE = Object.freeze({
  hitLight: Object.freeze({ ms: 70, weak: 0.35, strong: 0.1 }),
  hitHeavy: Object.freeze({ ms: 110, weak: 0.5, strong: 0.35 }),
  hitCharged: Object.freeze({ ms: 160, weak: 0.6, strong: 0.6 }), // charged / jumping heavy
  critical: Object.freeze({ ms: 260, weak: 0.4, strong: 0.9 }),
  block: Object.freeze({ ms: 90, weak: 0.6, strong: 0.2 }),
  parry: Object.freeze({ ms: 120, weak: 1.0, strong: 0.3 }),
  damageTaken: Object.freeze({ ms: 150, msMax: 250, weak: 0.5, strong: 0.8 }),
  guardBreak: Object.freeze({ ms: 300, weak: 0.7, strong: 1.0 }),
  wightGrab: Object.freeze({ ms: 200, weak: 0.2, strong: 0 }),
});

/** True if the pad can play a dual-rumble effect (Chrome / Edge: `vibrationActuator.effects` or `.type`). */
export function supportsRumble(pad) {
  const a = pad && pad.vibrationActuator;
  if (!a || typeof a.playEffect !== 'function') return false;
  if (Array.isArray(a.effects)) return a.effects.includes('dual-rumble');
  if (typeof a.canPlayEffectType === 'function') return !!a.canPlayEffectType('dual-rumble');
  return a.type === undefined || a.type === 'dual-rumble';
}

/**
 * @param {object} o
 * @param {(player: number) => Gamepad|null} o.padOf    the pad of the player when its current device is a pad
 * @param {() => boolean} o.enabled                     the rumble setting
 * @param {() => number} [o.strength]                  0…1, scales both motors (W-21 settings ui.rumbleStrength)
 */
export function createRumble({ padOf, enabled = () => true, strength = () => 1 }) {
  const params = { startDelay: 0, duration: 0, weakMagnitude: 0, strongMagnitude: 0 };
  const swallow = () => {};
  return {
    /** Plays an effect; returns true if it was sent to a pad. */
    play(player, kind, amount = 1) {
      if (!enabled()) return false;
      const e = typeof kind === 'string' ? RUMBLE[kind] : kind;
      if (!e) return false;
      const pad = padOf(player);
      if (!supportsRumble(pad)) return false;
      const a = Math.max(0, Math.min(1, amount));
      params.duration = e.msMax ? Math.round(e.ms + (e.msMax - e.ms) * a) : e.ms;
      // W-21: the strength slider (settings ui.rumbleStrength, HÉ 9.1), 1 = the table's values
      const k = Math.max(0, Math.min(1, strength() ?? 1));
      params.weakMagnitude = e.weak * k;
      params.strongMagnitude = e.strong * k;
      try {
        const p = pad.vibrationActuator.playEffect('dual-rumble', params);
        if (p && typeof p.catch === 'function') p.catch(swallow);
        return true;
      } catch {
        return false;
      }
    },
    /** Stops the rumble of one pad (tab hidden, pause). */
    stopPad(pad) {
      const a = pad && pad.vibrationActuator;
      if (a && typeof a.reset === 'function') {
        try {
          const p = a.reset();
          if (p && typeof p.catch === 'function') p.catch(swallow);
        } catch {
          /* ignore */
        }
      }
    },
  };
}
