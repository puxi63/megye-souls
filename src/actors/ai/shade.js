// The shade's AI (TERV 6.6; W-15): the barrow-wight's false memory, summoned by the wight (#7, W-22) and the boss (A5,
// W-24) — never placed by itself. Data: src/data/enemies/shade.js. On the barrow-dead skeleton (assets/characters/
// shade.glb), on the shared brain (brain.js: alert, tokens, approach, circling, the corridor queue), plus:
//   look       a translucent, bluish-grey, fresnel-rimmed silhouette (alpha 0.35 on average: 0.27 face-on, ~0.8 at the
//              rim) — its own skinned ShaderMaterial (unlit, no shadow, front faces, depth-tested), a dissolve
//              threshold and the hit flash as uniforms; the spear / sword are runtime meshes on the same material.
//   drift      2.4 m/s, its feet off the ground (`hover`), the hanging-legs drift clip instead of a walk cycle.
//   life       it forms over 30 f (a cold whisper); after 600 f it dissolves; in torchlight (ctx.torchlight.at(x, y,
//              z) ≥ 0.5 within 3 m — the sandbox: &torch=1, the hero's torch) it dissolves within 60 f. Every blow
//              (HP 60) dissolves it; no corpse.
//   moves      spear thrust (30/6/30) or sword cut (30/6/24) by its kind (spawn mode 'spear' | 'sword', else every
//              third one a sword); the DOUBLE CHARGE (40/6/30): when a second shade is free near it and the hero is
//              3–5.6 m away, both start it on the same step — the 40 f signal (both raise their weapons and strike
//              them together: a clash cue on f12, a cold flare), then a drifting rush and a thrust from two directions.
// Cues: 'shade:cue' { id, cue, frame, x, y, z } + the sound bank (assets/audio/sfx/crawlhand/shade.json).
// QA / debug: brain.sh (the state), brain.force(move), brain.passive, brain.chargeAlways.
import { isFree, startDeath, yawOf } from '../../combat/actions.js';
import { createBrain } from './brain.js';
import { torchLit, torchPlace } from '../../combat/weapons.js';

/** The clips (assets/anims/humanoid27): the attack clips name their row (shade.<row>). */
export const SHADE_CLIPS = Object.freeze(['shade_thrust', 'shade_cut', 'shade_charge', 'shade_float', 'shade_float_sword']);

export const SHADE_AI = Object.freeze({
  torchOn: 0.5,
  torchPoll: 4,
  chargeFaceDeg: 50,
  clashAt: 12, //  the clash of the double charge's signal (the clip's sfx event)
});

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vN = normalize(transformedNormal);
  vV = normalize(-mvPosition.xyz);
  vP = transformed;
}`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uRim;
uniform float uRimPow;
uniform float uFade;
uniform float uFlash;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
float shHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  float c = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  float fr = pow(1.0 - c, uRimPow);
  // the dissolve: a blocky noise in bind space, rising from the feet
  float n = shHash(floor(vP * 18.0)) * 0.7 + clamp(vP.y / 1.9, 0.0, 1.0) * 0.3;
  if (n < uFade) discard;
  float edge = smoothstep(uFade, uFade + 0.08, n);
  float a = uAlpha * (0.85 + 1.3 * fr * uRim);
  vec3 col = uColor * (0.5 + 1.0 * fr * uRim) + vec3(0.6, 0.75, 1.0) * (1.0 - edge) * step(0.001, uFade) * 2.0 + vec3(uFlash);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.95));
}`;

/** The shade material (one per shade: its fade / flash uniforms). */
function ghostMaterial(T, look) {
  const m = new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(look.color) },
      uAlpha: { value: look.alpha },
      uRim: { value: look.rim },
      uRimPow: { value: look.rimPower },
      uFade: { value: 1 },
      uFlash: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: true,
    side: T.FrontSide,
    fog: false,
  });
  m.name = 'shade-ghost';
  return m;
}

/**
 * W-27a (K-27: "the shade's translucency shows its insides"): the look on a prepared character — the ghost material
 * on every LOD plus a DEPTH PRE-PASS: a child of each LOD mesh (same geometry, skeleton and bind) draws only depth
 * with the same shaders (the dissolve's discard included), in the opaque list after every opaque object
 * (renderOrder), so the translucent pass (depth-tested LessEqual against it) shows only the outermost surface: no
 * arm behind the chest, no far shoulder through the near one. Cost: one depth-only skinned draw per visible shade.
 * o: { prepass (default true) }. Returns the ghost material (its uniforms are shared with the pre-pass).
 */
export function applyShadeLook(T, character, look, o = {}) {
  const mat = ghostMaterial(T, look);
  const pre = o.prepass === false ? null : new T.ShaderMaterial({ uniforms: mat.uniforms, vertexShader: VERT, fragmentShader: FRAG, colorWrite: false, depthWrite: true, transparent: false, side: T.FrontSide, fog: false });
  if (pre) pre.name = 'shade-ghost-depth';
  for (const m of character.lods) {
    m.material = mat;
    m.castShadow = false;
    if (!pre || !m.isSkinnedMesh) continue;
    const d = new T.SkinnedMesh(m.geometry, pre);
    d.name = `${m.name}_depth`;
    d.bind(m.skeleton, m.bindMatrix);
    d.boundingSphere = m.boundingSphere ? m.boundingSphere.clone() : null;
    d.castShadow = false;
    d.receiveShadow = false;
    d.renderOrder = 1e6;
    m.add(d);
  }
  mat.userData.depthPrepass = pre;
  return mat;
}

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const anim = enemy.anim || null;
  const lib = anim?.lib || null;
  const atk = def.attacks;
  const mode = enemy.opts?.mode;
  const kind = mode === 'sword' || mode === 'spear' ? mode : def.kinds[(enemy.index | 0) % def.kinds.length];
  const rnd = () => {
    const r = enemy.rng || env.rng;
    return r ? r.next() : 0.5;
  };
  const S = {
    kind,
    born: env.frame ?? 0,
    age: 0,
    fade: 1, //       1 = invisible (forming / dissolved)
    forming: def.form,
    dissolveAt: -1,
    cause: null, //   'hit' | 'expired' | 'torch'
    torch: 0,
    torchOverride: null,
    chargeReadyAt: 0,
    charges: 0,
    clashes: 0,
    partner: null,
    cueCount: 0,
    lastCue: null,
    forced: null,
  };
  // `&hold=1` (bench / stills): it never dies and never fades (the HP is topped up by the combat)
  const hold = ctx?.params?.get('hold') === '1';
  if (hold) f.infiniteHp = true;
  if (lib && lib.load) lib.load(SHADE_CLIPS).catch((err) => console.warn('shade: clips not loaded', err));
  installTorch(ctx);
  const sound = createSound(ctx, def);
  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0 };
  function cue(name, frame, y = 1.4) {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + y;
    CUE.z = f.actor.z;
    S.cueCount++;
    S.lastCue = name;
    if (bus) bus.emit('shade:cue', CUE);
    sound.play(name, CUE.x, CUE.y, CUE.z);
  }

  // ------------------------------------------------------------------ the look
  const T = ctx?.THREE;
  let mat = null;
  const weapon = { root: null, tip: 0 };
  if (T && enemy.character) {
    mat = applyShadeLook(T, enemy.character, def.look);
    // the weapon on the weapon_r socket (−z = the blade / the spear's head)
    const sock = enemy.character.sockets.get('weapon_r');
    const g = new T.Group();
    g.name = `shade-${kind}`;
    const meta = enemy.character.meta || {};
    if (kind === 'spear') {
      const sp = meta.spear || { tip: 1.55, butt: -0.62 };
      const len = sp.tip - 0.22 - sp.butt;
      const shaft = new T.Mesh(new T.CylinderGeometry(0.017, 0.019, len, 7, 1, true), mat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -(sp.butt + len / 2);
      const head = new T.Mesh(new T.ConeGeometry(0.035, 0.3, 6), mat);
      head.rotation.x = -Math.PI / 2;
      head.position.z = -(sp.tip - 0.15);
      g.add(shaft, head);
      weapon.tip = sp.tip;
    } else {
      const sw = meta.sword || { base: 0.12, tip: 0.95 };
      const blade = new T.Mesh(new T.BoxGeometry(0.05, 0.012, sw.tip - sw.base), mat);
      blade.position.z = -(sw.base + sw.tip) / 2;
      const guard = new T.Mesh(new T.BoxGeometry(0.17, 0.025, 0.03), mat);
      guard.position.z = -sw.base + 0.02;
      g.add(blade, guard);
      weapon.tip = sw.tip;
    }
    for (const c of g.children) c.castShadow = false;
    sock?.add(g);
    weapon.root = g;
  }

  // ------------------------------------------------------------------ the brain
  const brain = createBrain(enemy, env, { pickAttack });
  brain.sh = S;
  brain.passive = false;
  brain.chargeAlways = false;
  brain.force = (name) => {
    S.forced = name;
  };
  /** Torch light at its spot (QA): a level 0…1, or null for the world's. */
  brain.torch = (v) => {
    S.torchOverride = v;
  };
  enemy.brain = brain;

  function rowFor(name) {
    const r = atk[name];
    return r && (r.kind === 'any' || r.kind === kind) ? r : null;
  }
  /** The other shades that could join a double charge. */
  function partnerOf(frame, any = false) {
    const t = brain.target;
    if (!t) return null;
    const C = def.charge;
    for (const e of env.enemies()) {
      if (e === enemy || e.def.id !== def.id || !e.fighter.alive || !e.brain || !isFree(e.fighter) || (e.brain.passive && !any)) continue;
      const sh = e.brain.sh;
      if (!sh || sh.fade > 0.01 || frame < sh.chargeReadyAt || sh.dissolveAt >= 0) continue;
      if (Math.hypot(e.actor.x - f.actor.x, e.actor.z - f.actor.z) > C.partnerRange) continue;
      const d = Math.hypot(e.actor.x - t.actor.x, e.actor.z - t.actor.z);
      if (d < atk.charge.minRange || d > C.maxRange) continue;
      return e;
    }
    return null;
  }
  function pickAttack(b) {
    const frame = env.frame ?? 0;
    const t = b.target;
    if (!t) return null;
    const d = b.dist;
    const C = def.charge;
    // the double charge: both free, the hero 3–5.6 m away from each
    if (frame >= S.chargeReadyAt && d >= atk.charge.minRange && d <= C.maxRange && (brain.chargeAlways || rnd() < 0.5)) {
      const p = partnerOf(frame);
      if (p && (p.brain.token || p.brain.request(frame))) {
        S.partner = p;
        return 'charge';
      }
    }
    const name = kind === 'spear' ? 'thrust' : 'cut';
    const r = atk[name];
    if (d <= (r.reach ?? 2) + 0.2 + (t.radius ?? 0.35)) return name;
    return null;
  }

  // ------------------------------------------------------------------ actions
  const onAction0 = f.onAction;
  f.onAction = (fi, act) => {
    switch (act.kind) {
      case 'attack': {
        onAction0(fi, act); // the row's clip (attackClipOf: the clip that names shade.<row>)
        enemy.base = 'attack';
        if (act.name === 'charge') {
          S.charges++;
          S.chargeReadyAt = (env.frame ?? 0) + def.charge.cooldown;
          S.clashAt = (env.frame ?? 0) + SHADE_AI.clashAt;
        } else cue('thrust', env.frame ?? 0);
        return;
      }
      case 'dead':
        onAction0(fi, act);
        startDissolve(env.frame ?? 0, S.cause || 'hit');
        return;
      default:
        break;
    }
    onAction0(fi, act);
  };

  function startDissolve(frame, cause) {
    if (S.dissolveAt >= 0) return;
    S.dissolveAt = frame;
    S.cause = cause;
    cue('fade', frame);
    const fe = ctx?.feel;
    if (fe && fe.particles) fe.particles.burst('coldDust', f.actor.x, f.actor.y + 1.0, f.actor.z, 0, 1, 0, 0.5);
  }
  /** Ends its life without a blow (its 600 f, the torch): a death without a body. */
  function expire(frame, cause) {
    if (!f.alive) return;
    S.cause = cause;
    startDeath(f, frame);
  }

  // the decision: forced moves (QA), the charge partner, else the brain
  const stepAI0 = enemy.stepAI;
  enemy.stepAI = (frame) => {
    S.age = frame - S.born;
    if (f.alive) {
      // forming
      if (S.forming > 0) {
        if (S.forming === def.form) cue('form', frame);
        S.forming--;
        S.fade = S.forming / def.form;
      }
      // the end of its life, the torch
      if (S.age >= def.lifetime && !hold) expire(frame, 'expired');
      if (f.alive && frame % SHADE_AI.torchPoll === 0) {
        const lit = S.torchOverride !== null ? S.torchOverride : ctx?.torchlight ? ctx.torchlight.at(f.actor.x, f.actor.y + 1, f.actor.z, def.torch.radius) : 0;
        if (lit >= SHADE_AI.torchOn) S.torch += SHADE_AI.torchPoll;
        else S.torch = Math.max(0, S.torch - SHADE_AI.torchPoll);
        if (S.torch >= def.torch.frames) expire(frame, 'torch');
      }
    }
    if (f.alive && S.forced && isFree(f) && brain.target) {
      const name = S.forced;
      S.forced = null;
      f.actor.yaw = yawOf(brain.target.actor.x - f.actor.x, brain.target.actor.z - f.actor.z);
      if (name === 'charge') {
        const p = partnerOf(frame, true);
        if (p) {
          S.partner = p;
        }
      }
      brain.attack(name, frame);
      if (name === 'charge' && S.partner) startPartner(frame);
      enemy.want.vx = 0;
      enemy.want.vz = 0;
    } else if (f.alive && brain.passive) {
      // held still (QA / a scripted pause): its token goes back once its action is over
      if (brain.token && isFree(f)) {
        env.tokens.drop(enemy);
        brain.token = false;
        brain.attacking = false;
      }
      enemy.want.vx = 0;
      enemy.want.vz = 0;
      if (brain.target && !brain.stand) brain.face(brain.target);
    } else {
      stepAI0(frame);
      if (f.act.kind === 'attack' && f.act.name === 'charge' && f.act.t === 0 && S.partner) startPartner(frame);
    }
    // the clash of the charge's signal
    if (S.clashAt >= 0 && frame === S.clashAt && f.alive && f.act.kind === 'attack' && f.act.name === 'charge') {
      S.clashes++;
      cue('clash', frame, 1.9);
      const fe = ctx?.feel;
      if (fe && fe.particles) fe.particles.flare(f.actor.x, f.actor.y + 2.0, f.actor.z, 0.35, 0.6, 0.75, 1.0, 8, 1.4);
    }
    // the dissolve: no corpse
    if (S.dissolveAt >= 0) {
      S.fade = Math.min(1, (frame - S.dissolveAt) / def.dissolve);
      if (frame - S.dissolveAt >= def.dissolve) env.despawn?.(enemy);
    }
  };
  /** The partner starts the same charge on the same step (a second direction). */
  function startPartner(frame) {
    const p = S.partner;
    S.partner = null;
    if (!p || !p.fighter.alive || !isFree(p.fighter) || !p.brain.target) return;
    p.actor.yaw = yawOf(p.brain.target.actor.x - p.actor.x, p.brain.target.actor.z - p.actor.z);
    p.brain.token = true;
    p.brain.attack('charge', frame);
  }

  // the drift: the hanging-legs clip instead of the walk; the body hovers
  enemy.stepAnim = (frame) => {
    const act = f.act;
    if (!f.alive || !anim) return;
    if (act.kind !== 'idle') return;
    const clip = kind === 'sword' ? def.clips.floatSword : def.clips.float;
    if (enemy.base !== clip && lib && lib.has(clip)) {
      anim.playUpper(null, { fade: 6 });
      anim.play(clip, { blend: 8 });
      enemy.base = clip;
    }
    void frame;
  };
  const render0 = enemy.render;
  enemy.render = (alpha, camPos) => {
    render0(alpha, camPos);
    if (enemy.root) enemy.root.position.y += def.hover;
    if (mat) {
      mat.uniforms.uFade.value = S.fade;
      mat.uniforms.uFlash.value = (enemy.flash || 0) * 0.6;
    }
    if (weapon.root) weapon.root.visible = S.fade < 0.999;
  };
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    dispose0();
    if (weapon.root) {
      weapon.root.removeFromParent();
      weapon.root.traverse((o) => o.geometry?.dispose());
    }
    mat?.userData.depthPrepass?.dispose();
    mat?.dispose();
  };
  if (bus) {
    bus.on('combat:hit', (e) => {
      if (enemy.removed || e.attacker !== f) return;
      // the phantom's blow: a cold glint where it lands
      const fe = ctx?.feel;
      if (fe && fe.particles && e.x !== undefined) fe.particles.flare(e.x, e.y, e.z, 0.2, 0.6, 0.75, 1.0, 5, 1.0);
    });
  }
  // a summoned shade knows where the hero is at once
  if (brain.state === 'idle') brain.state = 'combat';
  f.unaware = false;
  return brain;
}

/** `&torch=1` (sandbox): the hero's torch IN THE HAND counts as lit (K-23) — ctx.torchlight.at(x, y, z, r) = 1 within r of the hero. */
function installTorch(ctx) {
  if (!ctx || ctx.torchlight || ctx.params?.get('torch') !== '1') return;
  ctx.torchlight = {
    at(x, y, z, r = 3) {
      const h = ctx.actors?.hero;
      if (!h) return 0;
      // K-23 (W-17b): only the torch in the hand drives the shade away — not the belt torch, not an unlit one
      if (h.fighter && (torchPlace(h.fighter) !== 'hand' || !torchLit(h.fighter))) return 0;
      const a = h.actor;
      return Math.hypot(a.x - x, a.y + 1.2 - y, a.z - z) <= r ? 1 : 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------- sound
const CUE_SOUND = Object.freeze({ form: 'sh_form', clash: 'sh_clash', thrust: 'sh_thrust', fade: 'sh_fade' });
const CUE_GAIN = Object.freeze({ form: -8, clash: -4, thrust: -9, fade: -7 });
const BANKS = new Map();
function createSound(ctx, def) {
  if (!ctx || !ctx.bus || typeof window === 'undefined' || ctx.params?.get('fx') === '0' || !def.sounds?.bank) return { play() {} };
  let b = BANKS.get(def.sounds.bank);
  if (!b || b.ctx !== ctx) {
    b = { ctx, sfx: null };
    BANKS.set(def.sounds.bank, b);
    import('../../audio/sfx.js').then((m) => {
      b.sfx = m.createSfx(ctx, { url: def.sounds.bank, seed: 0x5ade0a11 });
      ctx.shadeSfx = b.sfx;
    }).catch((err) => console.warn('shade: sound bank not loaded', err));
  }
  return {
    play(name, x, y, z) {
      const id = CUE_SOUND[name];
      if (!id || !b.sfx) return;
      b.sfx.play(id, x, y, z, CUE_GAIN[name] || 0);
    },
  };
}
