// W-41d: the hounds and the southern spy in the proto Shire (the real placement is W-40b's — no src/areas/shire here).
//   &hounds=1      two hounds (Ú-8) with the yard's drover band ('lotho' — P-H1 "malom-rakodók … kopó"): they smell the
//                  hero from far upwind (the proto's wind blows from the west, towards +x: a hero WEST of them is
//                  upwind, 22 m; east of them 7 m), bay, and the yard band comes
//   &spy=1         the southern spy (Ú-9) on the lane west of the rest lantern, watching the road; seen for 2 s it
//                  runs for the yard band and signals with its lantern (the flare); the yard band comes to the signal,
//                  the Rider (at dusk on the bridge) draws 20 m nearer
//   &spy=escort    + its two escort hounds (P-H6 "déli kém + kopó ×2")
//   window.__wp.w41d = { spy(), hounds(), beacons() }
// The entries are ROSTER entries of scene.js (kind 'w41d', spec.opts → spawnEnemy): the proto's rest / faint reset
// brings them back, the roguelite counts their kills.

/** The proto placements (x east, z south; yaw 0 faces +z). */
export const W41D = Object.freeze({
  yardHounds: Object.freeze([
    Object.freeze({ type: 'hound', x: -46.5, z: -6.5, yaw: Math.PI * 0.4 }),
    Object.freeze({ type: 'hound', x: -40.5, z: -13.0, yaw: Math.PI * 0.6 }),
  ]),
  spy: Object.freeze({ type: 'spy', x: -14.5, z: -22.5, yaw: Math.PI * 0.5 }),
  escort: Object.freeze([
    Object.freeze({ type: 'hound', x: -17.0, z: -20.0, yaw: Math.PI * 0.5 }),
    Object.freeze({ type: 'hound', x: -16.5, z: -25.5, yaw: Math.PI * 0.5 }),
  ]),
  wind: Object.freeze({ x: 1, z: 0 }),
});

export const houndsOn = (P) => !!P.get('hounds') && P.get('hounds') !== '0';
export const spyOn = (P) => !!P.get('spy') && P.get('spy') !== '0';

/** The roster entries this module adds (before the scene spawns its roster). */
export function w41dRoster(ctx, P) {
  const out = [];
  if (houndsOn(P)) for (const s of W41D.yardHounds) out.push({ kind: 'w41d', spec: { ...s, opts: { band: 'lotho', wind: W41D.wind } }, e: null });
  if (spyOn(P)) {
    out.push({ kind: 'w41d', spec: { ...W41D.spy, opts: { band: 'spy-escort' } }, e: null });
    if (P.get('spy') === 'escort') for (const s of W41D.escort) out.push({ kind: 'w41d', spec: { ...s, opts: { band: 'spy-escort', wind: W41D.wind } }, e: null });
  }
  return out;
}

/** The QA / debug handle (window.__wp.w41d). */
export function w41dApi(ctx, roster) {
  const of = (type) => roster.filter((r) => r.kind === 'w41d' && r.spec.type === type && r.e).map((r) => r.e);
  return {
    spy: () => of('spy')[0] || null,
    hounds: () => of('hound'),
    beacons: () => ctx.spyBeacons?.active() || [],
  };
}
