// W-41b: the drovers in the proto Shire (the real placement is W-40b's — no src/areas/shire here).
//   &drovers=1     the three yard ruffians are drovers: the pitchfork man (Ú-2, the real figure and fork, not the
//                  W-PROTO stand-in), the cudgel and the knife drover (outfit variants of the W-13d brigands)
//   &drovers=all   + the lasso man (Ú-7) and the torch man (Ú-6) in the yard band; a haystack by the yard (the torch
//                  man lights it before he fights)
//   &camp=1        the NIGHT CAMP (implies dusk unless &time= says otherwise): four drovers asleep round a fire in the
//                  west meadow south of the Water (TERV-2 3.6 ME-05…08: spear, heavy, archer, pitchfork) — the stealth
//                  kill of a sleeper (src/actors/drover/camp.js). Camp props are PLACEHOLDERS (W-38 / W-40b provide the
//                  real ones): bedrolls, a tent, a fire ring of kit-common stones, kit-common crates / barrel / cart,
//                  the kit-shire haystack when its GLB loads.
//   window.__wp.drovers = { camp, ignitables, waterAt, hint, step(frame) … }
// The sleepers and the extra yard drovers are ROSTER entries of scene.js (kind 'drover', spec.opts → spawnEnemy),
// so the proto's rest / faint reset brings them back asleep, and the roguelite counts their kills.
import * as THREE from 'three';
import { defineCamp } from '../../src/actors/drover/camp.js';
import { getDroverFire } from '../../src/actors/drover/fire.js';
import { worldMaterial } from './look.js';
import { BRIDGE, riverZ } from './world.js';

/** The camp (proto world coordinates: x east, z south; yaw 0 faces +z). */
export const PROTO_CAMP = Object.freeze({
  id: 'proto-camp',
  x: -20,
  z: 33,
  // the sleepers round the fire: [type, angle round the fire (rad, 0 = +z), distance]
  sleepers: Object.freeze([['drover-spear', 0.35, 2.7], ['drover-maul', 1.95, 2.9], ['drover-archer', 3.5, 2.7], ['drover-fork', 4.95, 2.8]]),
  tent: Object.freeze({ x: -24.5, z: 28.8, yaw: 0.5 }),
  cart: Object.freeze({ x: -14.2, z: 29.2, yaw: -1.2 }),
  haystack: Object.freeze({ x: -15.6, z: 36.4 }),
});
/** The yard extras of `&drovers=all` and their haystack. */
export const YARD_EXTRA = Object.freeze({
  lasso: Object.freeze({ type: 'drover-lasso', x: -46.5, z: -12.8, yaw: -Math.PI * 0.3 }),
  torch: Object.freeze({ type: 'drover-torch', x: -52.5, z: -5.5, yaw: Math.PI * 0.6 }),
  haystack: Object.freeze({ x: -44, z: -16.5 }),
});
/** The proto ruffian types → their drover (`&drovers=1`). */
const AS_DROVER = Object.freeze({ fork: 'drover-fork', 'brigand-club': 'drover-club', 'brigand-knife': 'drover-knife', 'brigand-spear': 'drover-spear', 'brigand-maul': 'drover-maul', 'brigand-archer': 'drover-archer' });
export const droverTypeOf = (t) => AS_DROVER[t] || null;

/** The roster entries this module adds (before the scene spawns its roster). Defines the camp record first. */
export function droverRoster(ctx, P) {
  const out = [];
  const q = P.get('drovers');
  if (q === 'all') for (const s of [YARD_EXTRA.lasso, YARD_EXTRA.torch]) out.push({ kind: 'drover', spec: { ...s, opts: { band: 'lotho' } }, e: null });
  if (P.get('camp') === '1') {
    const C = PROTO_CAMP;
    defineCamp(ctx, { id: C.id, x: C.x, z: C.z, fireR: 6 });
    for (const [type, a, d] of C.sleepers) {
      const x = C.x + Math.sin(a) * d;
      const z = C.z + Math.cos(a) * d;
      // lying on the back, the feet towards the fire (the clip's body runs from the hips back to the head)
      const yaw = Math.atan2(C.x - x, C.z - z);
      out.push({ kind: 'drover', spec: { type, x, z, yaw, opts: { band: 'camp', sleep: { camp: C.id } } }, e: null });
    }
  }
  return out;
}

/** The look and the hooks: the camp's fire and placeholders, the haystacks, the water, the glyph hints. */
export async function createDroverScene(ctx, { scene, world, text, hero }) {
  const P = new URLSearchParams(location.search);
  const fire = getDroverFire(ctx);
  const mat = worldMaterial({ name: 'wp-drover-camp' });
  const group = new THREE.Group();
  group.name = 'wp-drover-camp';
  scene.add(group);
  const gy = (x, z) => world.groundY(x, z);
  // the Water (the torch goes out in it): the river band, not the bridge deck
  ctx.waterAt = (x, z) => Math.abs(z - riverZ(x)) < 4.2 && !(Math.abs(x - BRIDGE.x) < BRIDGE.half + 0.3);

  const tint = (g, c) => {
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    const cc = new THREE.Color(c);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.computeVertexNormals();
    return g;
  };
  const place = (g, x, z, yaw = 0, lift = 0) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, gy(x, z) + lift, z);
    m.rotation.y = yaw;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // kit pieces (kit-common is W-32's, stable; kit-shire's haystack is W-38's — optional, a placeholder cone without it)
  const kitNode = async (kit, piece) => {
    try {
      const gltf = await ctx.assets.glb(`assets/props/${kit}/${kit}.glb`);
      let src = null;
      gltf.scene.traverse((o) => {
        if (!src && o.isMesh && o.name === `${piece}.lod0`) src = o;
      });
      if (!src) return null;
      const g = src.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'color') g.deleteAttribute(k);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      return g;
    } catch {
      return null;
    }
  };
  const haystackGeo = async () => (await kitNode('kit-shire', 'haystack')) || tint(new THREE.ConeGeometry(1.4, 2.0, 9).toNonIndexed().translate(0, 1.0, 0), '#b59a56');

  const out = { camp: null, ignitables: [], waterAt: ctx.waterAt, hints: 0, stomps: 0, group, fireHandle: null };
  // --- the yard's haystack (the torch man's target)
  if (P.get('drovers') === 'all') {
    const H = YARD_EXTRA.haystack;
    place(await haystackGeo(), H.x, H.z, 0.4);
    out.ignitables.push(fire.addIgnitable({ x: H.x, z: H.z, r: 1.5, kind: 'haystack' }));
  }
  // --- the night camp
  if (P.get('camp') === '1') {
    const C = PROTO_CAMP;
    out.camp = ctx.droverCamps?.get(C.id) || null;
    const y0 = gy(C.x, C.z);
    out.fireHandle = ctx.atmos?.fires?.add({ position: [C.x, y0 + 0.15, C.z], kind: 'campfire' }) || null;
    const stone = await kitNode('kit-common', 'stone_s');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const m = place(stone ? stone.clone() : tint(new THREE.DodecahedronGeometry(0.22, 0).toNonIndexed(), '#8a867c'), C.x + Math.sin(a) * 0.75, C.z + Math.cos(a) * 0.75, a);
      m.scale.setScalar(stone ? 0.55 : 1);
    }
    place(tint(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5).toNonIndexed().rotateZ(Math.PI / 2).rotateY(0.6), '#4a3624'), C.x, C.z, 0, 0.08);
    // bedrolls under the sleepers (placeholders: rolled blankets)
    for (const [, a, d] of C.sleepers) {
      const x = C.x + Math.sin(a) * d;
      const z = C.z + Math.cos(a) * d;
      const yaw = Math.atan2(C.x - x, C.z - z);
      const g = tint(new THREE.BoxGeometry(0.85, 0.08, 2.0).toNonIndexed().translate(0, 0.04, -0.35), '#6f5c45');
      place(g, x, z, yaw, 0.01);
    }
    // a ridge tent (placeholder: a prism of canvas)
    const T = C.tent;
    const tent = new THREE.CylinderGeometry(1.25, 1.25, 2.6, 3, 1, false).toNonIndexed().rotateZ(Math.PI / 2).rotateX(Math.PI / 6).translate(0, 0.62, 0);
    place(tint(tent, '#9a8a6a'), T.x, T.z, T.yaw);
    const cart = await kitNode('kit-common', 'cart');
    if (cart) place(cart, C.cart.x, C.cart.z, C.cart.yaw);
    const crate = await kitNode('kit-common', 'crate');
    const barrel = await kitNode('kit-common', 'barrel');
    if (crate) {
      place(crate, C.cart.x + 1.6, C.cart.z - 1.4, 0.3);
      place(crate.clone(), C.cart.x + 2.4, C.cart.z - 0.6, -0.2);
    }
    if (barrel) place(barrel, C.cart.x - 1.4, C.cart.z + 1.6, 0);
    const H = C.haystack;
    place(await haystackGeo(), H.x, H.z, 1.1);
    out.ignitables.push(fire.addIgnitable({ x: H.x, z: H.z, r: 1.5, kind: 'haystack' }));
  }

  // --- the glyph hints: the noose ("{light} / {roll}: shake it off") and the sleeper's kill ("{light} Kegyelemdöfés")
  let lassoUntil = -1;
  let hintOn = null;
  const offLasso = ctx.bus.on('drover:lasso', (e) => {
    if (e.phase === 'caught') lassoUntil = e.until;
    if (e.phase === 'free') lassoUntil = -1;
  });
  const offSleep = ctx.bus.on('camp:sleep', (e) => {
    if (e.phase === 'critted') out.stomps++;
    if (e.phase === 'wake' && e.cause === 'alarm') text?.show('toast', 'A tábor felriadt!', { frames: 160 });
  });
  const hf = hero.fighter;
  /** The sleeper the light press would kill now (the stomp's rule: ≤ 1.2 m, in front within 60°). */
  function sleeperInReach() {
    const fx = Math.sin(hf.actor.yaw);
    const fz = Math.cos(hf.actor.yaw);
    for (const e of ctx.actors?.enemies || []) {
      const Z = e.brain?.sleep;
      if (!Z || Z.state !== 'asleep' || !e.fighter.alive || !e.fighter.flipped) continue;
      const dx = e.fighter.actor.x - hf.actor.x;
      const dz = e.fighter.actor.z - hf.actor.z;
      const d = Math.hypot(dx, dz);
      if (d <= 1.2 && d > 1e-6 && (dx * fx + dz * fz) / d >= 0.5) return e;
    }
    return null;
  }
  out.sleeperInReach = sleeperInReach;
  out.step = (frame) => {
    let want = null;
    if (lassoUntil > frame && hf.alive) want = 'lasso';
    else if (hf.alive && hf.act.kind !== 'crit' && sleeperInReach()) want = 'stomp';
    if (want !== hintOn) {
      if (want === 'lasso') text?.show('hint', '{light} / {roll}: rázd le a hurkot!');
      else if (want === 'stomp') text?.show('hint', '{light} Kegyelemdöfés (alszik)');
      else text?.hide('hint');
      if (want) out.hints++;
      hintOn = want;
    }
  };
  out.dispose = () => {
    offLasso?.();
    offSleep?.();
    out.fireHandle?.remove?.();
    group.removeFromParent();
  };
  return out;
}
