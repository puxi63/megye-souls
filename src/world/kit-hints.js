// W-38: the kit's prompts — the crouch-through hint at a hedge gap (TERV-2 3.3 M03 / M07: the 1.0 m gaps are
// crouch-only). Data-driven: every placed piece whose index carries `hint: 'crouch-gap'` (kit-shire's hedge gaps;
// kit-common's hedge_gap has `gap` and counts too) is a spot; when the hero stands within REACH of one and is not
// crouched, the top hint line shows "{crouch} …" — src/ui/text.js turns the {crouch} template into the glyph of the
// player's CURRENT device (Xbox: the left stick click, keyboard: C; rebinding follows), redrawn on a device change.
// It writes only on a change and only clears a line it wrote itself.
//
//   const hints = createKitHints({ kit, text });     // after kit.build()
//   hints.update(heroX, heroZ, crouched);            // every simulation step (world X, Z)
//
// The other index hints (door-closed, gate, shortcut, pick) are data for the areas (W-40a…): they carry their own
// interactions (the `interact` command and its glyph prompt), not this module.

/** Hungarian prompt lines (the game's UI language). */
export const KIT_HINT_TEXT = Object.freeze({
  'crouch-gap': '{crouch} Guggolva átbújhatsz a sövényrésen',
});
/** How near the hero must be to a gap's centre (m) for the prompt. */
export const KIT_HINT_REACH = 2.2;

export function createKitHints({ kit, text, reach = KIT_HINT_REACH } = {}) {
  const gaps = () => kit.hints.filter((h) => h.kind === 'crouch-gap' || (h.gap && h.kind !== 'door-closed'));
  let list = null;
  let shown = null;
  const api = {
    /** The spot the prompt is shown for (null: none). */
    get active() {
      return shown;
    },
    update(X, Z, crouched = false) {
      if (!list) {
        list = gaps();
        // kit-common's hedge_gap (W-32) has a `gap` but no `hint`: take it too
        for (const inst of kit.instances) if (inst.piece.meta.gap && !inst.piece.meta.hint) list.push({ kind: 'crouch-gap', id: inst.id, X: inst.X, Z: inst.Z, rotY: inst.rotY, gap: inst.piece.meta.gap });
      }
      let near = null;
      let bd = reach;
      for (const h of list) {
        const d = Math.hypot(h.X - X, h.Z - Z);
        if (d <= bd) {
          bd = d;
          near = h;
        }
      }
      const want = near && !crouched ? near : null;
      if (want === shown) return shown;
      if (want) text?.show('hint', KIT_HINT_TEXT['crouch-gap']);
      else if (shown && text?.slots?.hint?.text === KIT_HINT_TEXT['crouch-gap']) text.hide('hint');
      shown = want;
      return shown;
    },
    reset() {
      list = null;
    },
  };
  return api;
}
