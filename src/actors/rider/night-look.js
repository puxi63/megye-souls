// The Black Rider's night look (W-68; the user: "a ködös éj nagyon sötét, és a fekete Lovas nehezen látszik"). A black
// figure in a dark misty night vanished into the ground and the fog. Two cheap, uniform-only reads keep him a menacing
// silhouette instead of a lit figure [értelmezés: no eyes are shown — the hood stays a void]:
//   - a COLD RIM on his cloak's edges (the character material's emissive rim channel — the hit-flash term of
//     character.glsl.js, strongest at the silhouette; actor.js `nightRim` drives it while no hit flash runs), like the
//     moon catching the cloth;
//   - a faint cold HALO on the ground round his feet (one local light of src/render/locallights.js, no glow in the fog,
//     no flicker): the dark shape stands on a pale patch, so he reads against the grass and the gravel.
// Both scale with the atmosphere's night weight (0 by day and indoors), so the dusk / day look is untouched; both fade
// with his dither (the defeat's fade). No new program, no new draw.
//
//   const nl = createRiderNightLook(ctx, enemy);   // rider.js createAI (the foot, the mounted and the boss Rider)
//   nl.update()                                    // every render (enemy.render)
//   nl.dispose()                                   // with the Rider

/** The numbers (sRGB hex colours; rim = the emissive rim level at full night). */
export const RIDER_NIGHT = Object.freeze({
  rim: 0.16,
  rimColor: 0x7f9cff,
  halo: Object.freeze({ color: 0x9db2e8, intensity: 0.42, radius: 4.2, y: 0.5 }),
});

/** The night weight of the moment (0…1): the atmosphere's night slot, 0 indoors. */
export function nightWeightOf(ctx) {
  const w = ctx?.atmos?.time?.weights;
  const n = w ? Math.min(1, Math.max(0, w.night || 0)) : 0;
  const inside = Math.min(1, Math.max(0, ctx?.atmos?.stats?.interior || 0));
  return n * (1 - inside);
}

export function createRiderNightLook(ctx, enemy) {
  if (!ctx || !enemy) return null;
  const rim = { k: 0, color: RIDER_NIGHT.rimColor };
  enemy.nightRim = rim;
  const H = RIDER_NIGHT.halo;
  let halo = null;
  try {
    halo = ctx.atmos?.lights?.add?.({ position: [enemy.actor.x, enemy.actor.y + H.y, enemy.actor.z], color: H.color, intensity: 0, radius: H.radius, flicker: 0, glow: 0, kind: 'rider' }) || null;
    if (halo) halo.enabled = false;
  } catch {
    halo = null;
  }
  return {
    rim,
    get halo() {
      return halo;
    },
    update() {
      const shown = !enemy.removed && enemy.root?.visible !== false;
      const k = shown ? nightWeightOf(ctx) * (1 - Math.min(1, Math.max(0, enemy.dither || 0))) : 0;
      rim.k = RIDER_NIGHT.rim * k;
      if (halo) {
        halo.enabled = k > 0.02;
        halo.intensity = H.intensity * k;
        const p = enemy.root?.position;
        if (p) halo.setPosition(p.x, p.y + H.y, p.z);
      }
    },
    dispose() {
      halo?.remove();
      halo = null;
      rim.k = 0;
      if (enemy.nightRim === rim) enemy.nightRim = null;
    },
  };
}
