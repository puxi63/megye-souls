// The actor: one character in the world — its model (W-03 figbake GLB + the shared character material), physics
// capsule (W-05), animator (W-04), fighter (W-06) and lock-on target (W-07), glued together. src/actors/player.js (the
// hero) and src/actors/enemy.js (every enemy) build on it; src/actors/spawn.js owns the list and the step.
//
// The `actor` object itself is the shared transform every system reads (no copies): { id, x, y, z (feet), yaw (W-04
// convention: 0 faces +z, + turns left), height, radius, alive (getter: the fighter's), lockable, low } — it is the
// combat fighter's `actor` (resolve.js writes x/y/z from the body after the physics) and the lock-on TARGET (W-07).
//
//   const a = await createActor(ctx, { id, model, x, z, yaw, kind: 'player' | 'enemy', height, radius, footIK })
//   a.actor · a.body · a.character (prepareCharacter) · a.root (Object3D) · a.anim · a.fighter (set by player / enemy)
//   a.snapshot()          end of the AI step: yaw history for the render interpolation, the hit flash decay
//   a.render(alpha, cam)  interpolated transform, LOD, hit flash, camera fade
//
// Attack animation hook (W-08b): attackClipOf(lib, act, hand) → the clip of an attack row. A clip whose JSON carries
// `row: "<class>.<row name>"` (e.g. "sword.light1", the W-04 clip format) is found automatically once it is in the
// clip library; until then a procedural placeholder swing (upper body only) is generated from the row's timing and
// arc, so every attack reads as one. The placeholder clips are made once per row (cached in the library).
// (three.js-dependent modules are imported inside createActor, so the clip helpers below also run in node QA)
import { getAnimWorld, mirrorClipJson } from '../anim/anim.js';
import { ART_CLASS } from '../data/skills/arts.js'; // (W-21d: the borrowed arts' clips)

const TAU = Math.PI * 2;

/** Hit flash: the level a hit sets and the frames it fades over (W-10 may retune; TERV 4.9 "6–10 frames"). */
export const FLASH = Object.freeze({ level: 0.9, frames: 8 });

/** Interpolates angles along the short way. */
export function lerpAngle(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return a + d * t;
}

/**
 * Creates an actor (async: the model may still be loading). o = { id, model (GLB url), x, z, yaw, y? (else the ground),
 * yFrom (the ground probe height, 2 m), kind ('player' | 'enemy' | 'boss'), height, radius, footIK (default true), body (extra phys body options),
 * castShadow (default true), quality ('low' | 'medium' | 'high'), animator (W-15: a non-humanoid rig's animator factory,
 * see anim.js add) }.
 */
export async function createActor(ctx, o) {
  const [{ clone: cloneSkinned }, { createCharacterMaterial, prepareCharacter }, { getPhysWorld }] = await Promise.all([
    import('three/addons/utils/SkeletonUtils.js'),
    import('../render/shaders/character.glsl.js'),
    import('../phys/phys.js'),
  ]);
  const phys = getPhysWorld(ctx);
  const aw = getAnimWorld(ctx);
  const [gltf] = await Promise.all([ctx.assets.glb(o.model), aw.ready]);
  const root = cloneSkinned(gltf.scene);
  const quality = o.quality || ctx.params?.get('quality') || 'medium';
  // (W-27a: `&chsplit=0` keeps every triangle two-sided — the G5 A/B of the closed / open split)
  const character = prepareCharacter(root, { material: createCharacterMaterial(), quality, castShadow: o.castShadow ?? true, splitSides: ctx.params?.get('chsplit') !== '0' });
  root.name = `actor-${o.id}`;
  ctx.scene.add(root);

  const height = o.height ?? 1.85;
  const radius = o.radius ?? 0.35;
  let y = o.y;
  if (y === undefined) {
    // probe from 2 m: below a corridor's roof (2.8 m), above a low pillar — pass `y` for anything else
    const g = phys.groundHeight(o.x, o.yFrom ?? 2, o.z);
    y = Number.isFinite(g) ? g : 0;
  }
  const self = { fighter: null };
  const actor = {
    id: o.id,
    x: o.x,
    y,
    z: o.z,
    yaw: o.yaw ?? 0,
    height,
    radius,
    lockable: o.lockable ?? true,
    low: !!o.low,
    get alive() {
      return self.fighter ? self.fighter.alive : true;
    },
  };
  const body = phys.addBody({ kind: o.kind || 'enemy', x: o.x, y, z: o.z, radius, height, ...(o.body || {}) });
  const anim = aw.add(character, { actor, footIK: o.footIK ?? true, animator: o.animator || null });

  const R = { x: 0, y: 0, z: 0 };
  const a = {
    id: o.id,
    ctx,
    actor,
    body,
    root,
    character,
    anim,
    material: character.material,
    yawPrev: actor.yaw,
    yawCur: actor.yaw,
    flash: 0,
    removed: false,
    get fighter() {
      return self.fighter;
    },
    set fighter(f) {
      self.fighter = f;
    },
    /** Called once per step after the AI / anim decisions (STEP_ORDER.ai): yaw history, flash decay. */
    snapshot() {
      a.yawPrev = a.yawCur;
      a.yawCur = actor.yaw;
      if (a.flash > 0) a.flash = Math.max(0, a.flash - FLASH.level / FLASH.frames);
    },
    /** A hit landed on this actor: the hit flash (W-10 owns the full feel; this is the minimal read). */
    hitFlash(level = FLASH.level) {
      a.flash = Math.max(a.flash, level);
    },
    /** Render-time transform (alpha: the loop's interpolation factor), LOD by camera distance, material uniforms. */
    render(alpha, camPos) {
      body.lerp(alpha, R);
      root.position.set(R.x, R.y, R.z);
      root.rotation.y = lerpAngle(a.yawPrev, a.yawCur, alpha);
      const sh = anim.shakeOffset;
      if (sh && (sh[0] || sh[1])) {
        root.position.x += sh[0];
        root.position.z += sh[1];
      }
      // W-10b: a fallen body that has crumbled into the ground is gone (src/anim/hitlife.js)
      const lf = anim.life;
      if (lf && lf.fall.crumble >= 1 && root.visible) root.visible = false;
      if (ctx.softwareRenderer) character.setLod(character.lods.length - 1);
      else if (camPos) {
        character.updateLod(Math.hypot(R.x - camPos.x, R.y + 1 - camPos.y, R.z - camPos.z));
        // W-57: the scheduler's tier floor (B: at least LOD1, C: LOD2 — src/actors/scheduler.js)
        const fl = a.lodFloor | 0;
        if (fl > character.lod) character.setLod(Math.min(fl, character.lods.length - 1));
      }
      const cu = a.material.userData.character;
      if (cu) {
        // W-68: an actor's night rim (`a.nightRim` { k, color }: the Black Rider) rides the hit-flash channel while no
        // hit flash runs; the flash wins while it runs (flash.js sets its own colour), the rim's colour comes back after
        const rim = a.nightRim && a.nightRim.k > 0 ? a.nightRim : null;
        if (a.flash > 0 || !rim) {
          if (a.flash !== a._flashShown) {
            cu.setHitFlash(a.flash);
            a._flashShown = a.flash;
          }
        } else if (a._flashShown !== -rim.k) {
          cu.setHitFlash(rim.k, rim.color);
          a._flashShown = -rim.k; // (negative: the rim is shown — any later flash or 0 differs and is written)
        }
        const d = a.dither ?? 0;
        if (d !== a._ditherShown) {
          cu.setDither(d);
          a._ditherShown = d;
        }
      }
    },
    /** Teleports the actor (spawn, respawn): body, transform and the interpolation history. */
    teleport(x, z, yaw = actor.yaw, yy = null) {
      const g = yy ?? phys.groundHeight(x, 2, z);
      const gy = Number.isFinite(g) ? g : 0;
      body.teleport(x, gy, z);
      actor.x = x;
      actor.y = gy;
      actor.z = z;
      actor.yaw = yaw;
      a.yawPrev = a.yawCur = yaw;
    },
    dispose() {
      if (a.removed) return;
      a.removed = true;
      ctx.scene.remove(root);
      phys.removeBody(body);
      aw.remove(anim);
      a.material.dispose?.();
    },
  };
  return a;
}

// --------------------------------------------------------------------------------------------- attack animation hook

const ROW_CLIPS = new WeakMap(); // clip library → Map(row key → clip name) of the clips that declare a `row`

/** The row key of an action: "<class>.<row name>" (frames.js; e.g. "sword.light1") or "<enemy id>.<attack name>". */
export function rowKeyOf(act, ownerId = null) {
  if (act.weapon && act.weapon.class) return `${act.weapon.class}.${act.name}`;
  return `${ownerId || 'enemy'}.${act.name}`;
}

/**
 * The clip for an attack (W-08b hook): an authored clip whose JSON says `row: "<key>"`, else the procedural
 * placeholder. Returns { name, upper } — upper = true: play it on the upper-body layer (the placeholder); an authored
 * clip plays on the base layer.
 */
/**
 * W-21d: an art carried by a weapon of another class (an art item, src/data/skills/arts.js artFit) plays its home
 * class's authored clip — `<home>.<name>` (the empowered rows `…Emp` / `…Emp2` by their base art). Null otherwise.
 */
function borrowedArtKey(act) {
  const name = act && act.name;
  if (!name || !act.weapon || !act.weapon.class) return null;
  const base = name.replace(/Emp\d?$/, '');
  const a = ART_CLASS[base];
  return a && a.cls !== act.weapon.class ? `${a.cls}.${name}` : null;
}

export function attackClipOf(lib, act, ownerId = null) {
  const key = rowKeyOf(act, ownerId);
  let map = ROW_CLIPS.get(lib);
  if (!map || map.size === 0 || map._n !== lib.json.size) {
    map = new Map();
    for (const [name, j] of lib.json) if (j.row) map.set(j.row, name);
    map._n = lib.json.size;
    ROW_CLIPS.set(lib, map);
  }
  const authored = map.get(key) || map.get(borrowedArtKey(act));
  if (authored) return { name: authored, upper: false };
  return { name: placeholderSwing(lib, key, act.row, act.hand === 'off'), upper: true };
}

/**
 * The placeholder swing of a row (upper body; right hand, mirrored for the off hand): wind-up during the startup with
 * a held peak (JK-18 spirit), the strike through the active frames, the recovery back to rest. Arc kinds: diagonal /
 * horizontal (from right or left), vertical, thrust. Made once per row key and cached in the clip library.
 */
export function placeholderSwing(lib, key, row, offHand = false) {
  const name = `ph_${key.replace(/[^a-z0-9]+/gi, '_')}${offHand ? '_off' : ''}`;
  if (lib.has(name)) return name;
  const S = Math.max(4, row.S | 0);
  const A = Math.max(1, row.A | 0);
  const R = Math.max(4, row.R | 0);
  const end = S + A + R;
  const arc = row.arc || { kind: 'diagonal', from: 'right' };
  // [chest, upperarm_r, lowerarm_r, hand_r] Euler degrees (x bend, y twist, z side raise; the right arm raises with −z;
  // the wrist tips the blade forward at the contact)
  let wind;
  let hit;
  let follow;
  switch (arc.kind) {
    case 'vertical':
      wind = [[-8, 0, 0], [-150, 0, -20], [-75, 0, 0], [-10, 0, 0]];
      hit = [[6, 0, 0], [-95, 0, -5], [-20, 0, 0], [90, 0, 0]];
      follow = [[14, 0, 0], [-45, 0, 5], [-15, 0, 0], [70, 0, 0]];
      break;
    case 'thrust':
      wind = [[0, -22, 0], [25, 0, -25], [-110, 0, 0], [60, 0, 0]];
      hit = [[6, 18, 0], [-80, 0, 0], [-8, 0, 0], [75, 0, 0]];
      follow = [[6, 18, 0], [-82, 0, 0], [-6, 0, 0], [75, 0, 0]];
      break;
    default: {
      const fromLeft = arc.from === 'left';
      if (!fromLeft) {
        wind = [[0, -28, 0], [-105, 0, -55], [-80, 0, 0], [-10, 0, 0]];
        hit = [[4, 0, 0], [-85, 0, -5], [-30, 0, 0], [100, 0, 0]];
        follow = [[8, 30, 0], [-55, 0, 35], [-20, 0, 0], [75, 0, 0]];
      } else {
        wind = [[0, 28, 0], [-100, 0, 30], [-95, 0, 0], [-10, 0, 0]];
        hit = [[4, 0, 0], [-85, 0, -10], [-30, 0, 0], [100, 0, 0]];
        follow = [[8, -30, 0], [-55, 0, -55], [-20, 0, 0], [75, 0, 0]];
      }
    }
  }
  const rest = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const peak = Math.max(1, S - 4);
  const rec = S + A + Math.round(R * 0.55);
  const bones = ['chest', 'upperarm_r', 'lowerarm_r', 'hand_r'];
  const keys = {};
  bones.forEach((b, i) => {
    const list = [
      [0, rest[i], 'easeOut'],
      [peak, wind[i], 'hold'],
      [S - 1, wind[i], 'snap'],
      [S, hit[i], 'easeOut'],
      [S + A, follow[i], 'hold'],
      [S + A + 3, follow[i], 'smooth'],
      [rec, [follow[i][0] * 0.3, follow[i][1] * 0.3, follow[i][2] * 0.3], 'smooth'],
      [end, rest[i]],
    ];
    // strictly ascending frames inside 0..end (short rows merge keys; the rest pose at `end` always stays)
    const out = [];
    for (const k of list) {
      const last = out.length ? out[out.length - 1][0] : -1;
      if (k[0] > last && (k[0] < end || k === list[list.length - 1])) out.push(k);
    }
    keys[b] = out;
  });
  let json = { name, rig: 'humanoid27', fps: 60, frames: end, loop: false, placeholder: true, keys, events: [] };
  if (offHand) json = { ...mirrorClipJson(json, { name, mode: 'full' }), placeholder: true };
  lib.add(json);
  return name;
}
