// The boss's AI (TERV 6.8; data: src/data/enemies/boss.js) — the barrow-wight of the great barrow.
//
// W-24a: the INTRO puppet. The boss does not fight in the intro and is absent in phase 0 (only its voice and its
// crawling hands, driven by src/areas/barrow-downs/boss.js). Spawned with the mode 'intro' it is a scripted figure:
//   brain.pose(clip, blend)        plays one of its clips (BOSS_CLIPS) on the whole body and holds it
//   brain.place(x, y, z, yaw)      puts the figure there (world metres; y = its feet — it glides, no ground probe)
//   brain.eyes(level)              the cold eye lights: 0 = base (#e6f3ff × 2.5), 1 = the full glow of a telegraph
//   brain.vapour(on)               dark vapour round the grasping left hand
//   brain.cue(name, frame, value)  'boss:cue' { id, cue, frame, x, y, z, value } on the bus (the area plays the sound)
// The figure never attacks, never takes damage (infinite HP) and does not decide anything while scripted; its own
// stepAnim is suspended so the scripted clip is not replaced by the locomotion / rest pose.
// W-24b brings the fight (phases 1–2): the rows of the data's `attacks`, the decision, the hyper armour, the HP gates.
//
// QA / debug: brain.boss (the state), BOSS_CLIPS.
import { createBrain } from './brain.js';

/** The boss's own clips (assets/anims/humanoid27; tools/animedit/gen/boss-clips.mjs). */
export const BOSS_CLIPS = Object.freeze(['boss_intro_stand', 'boss_intro_descend', 'boss_intro_grasp']);
/** The hero's phase-0 clips (played on the hero by the area's boss.js; generated with the boss's). */
export const BOSS_HERO_CLIPS = Object.freeze(['boss_p0_gather', 'boss_p0_take']);

/** AI module contract (src/actors/spawn.js): createAI(enemy, env) → brain (brain.js). */
export function createAI(enemy, env) {
  const def = enemy.def;
  const f = enemy.fighter;
  const ctx = enemy.ctx || null;
  const bus = ctx?.bus || f.world?.bus || null;
  const lib = enemy.anim?.lib || null;
  if (lib && lib.load) lib.load(BOSS_CLIPS).catch((err) => console.warn('bosswight: clips not loaded', err));
  const S = {
    mode: enemy.opts?.mode || 'intro',
    scripted: true,
    clip: null,
    eye: 0, //       0 … 1: the telegraph glow of the eyes
    vapour: 0,
    cues: 0,
    lastCue: null,
  };
  // the intro puppet: never hurt, never pushed by the combat
  if (S.mode === 'intro') f.infiniteHp = true;

  const brain = createBrain(enemy, env, {
    kind: 'melee',
    decide() {
      // W-24a: scripted only (the intro); W-24b decides here
    },
  });
  brain.boss = S;
  brain.passive = true;
  brain.stand = true;

  // the scripted clip owns the body: the enemy's own locomotion / rest choice is suspended meanwhile
  const stepAnim0 = enemy.stepAnim;
  enemy.stepAnim = (frame) => {
    if (S.scripted && f.alive) return;
    stepAnim0(frame);
  };

  const CUE = { id: enemy.id, cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  brain.cue = (name, frame, value = 0) => {
    CUE.cue = name;
    CUE.frame = frame;
    CUE.x = f.actor.x;
    CUE.y = f.actor.y + 1.8;
    CUE.z = f.actor.z;
    CUE.value = value;
    S.cues++;
    S.lastCue = name;
    bus?.emit('boss:cue', CUE);
  };
  brain.pose = (name, blend = 8) => {
    if (S.clip === name) return;
    S.clip = name;
    if (enemy.anim && (!lib || lib.has(name))) {
      enemy.anim.playUpper?.(null, { fade: 2 });
      enemy.anim.play(name, { blend });
    }
    enemy.base = name;
  };
  brain.place = (x, y, z, yaw) => {
    enemy.teleport(x, z, yaw, y);
    if (enemy.body) enemy.body.setMove?.(0, 0);
  };
  brain.eyes = (level) => {
    S.eye = Math.max(0, Math.min(1, level));
  };
  brain.vapour = (on) => {
    S.vapour = on ? 1 : 0;
  };

  const fx = createFx(enemy, def);
  brain.fx = fx;
  const step0 = brain.step;
  brain.step = (frame) => {
    step0(frame);
    fx.update(S, frame);
  };
  const dispose0 = enemy.dispose;
  enemy.dispose = () => {
    fx.dispose();
    dispose0?.call(enemy);
  };
  return brain;
}

/**
 * The boss's eye lights in the hood (head bone) and the dark vapour on its grasping hand — plain meshes of this module
 * (the character material has no emissive channel). three.js is loaded on demand: the module also runs in node tests.
 */
function createFx(enemy, def) {
  const st = { ready: false, eyes: [], eyeMat: null, eyeColor: null, vap: null, vapMat: null, shown: { eye: -1, vap: -1 } };
  const api = {
    state: st,
    update(S, frame) {
      if (!st.ready) return;
      const E = def.eyes;
      const k = E.base + (E.glow - E.base) * S.eye;
      if (Math.abs(k - st.shown.eye) > 0.01) {
        st.shown.eye = k;
        st.eyeMat.color.copy(st.eyeColor).multiplyScalar(k);
        for (const m of st.eyes) m.scale.setScalar(1 + 0.7 * S.eye);
      }
      if (S.vapour !== st.shown.vap) {
        st.shown.vap = S.vapour;
        st.vap.visible = S.vapour > 0.02;
      }
      if (st.vap.visible) {
        st.vap.rotation.y = frame * 0.12;
        st.vapMat.opacity = 0.7 + 0.1 * Math.sin(frame * 0.3);
      }
    },
    dispose() {
      st.eyeMat?.dispose();
      st.vapMat?.dispose();
    },
  };
  if (!enemy.root || !enemy.character) return api;
  import('three').then((THREE) => {
    if (enemy.removed) return;
    const E = def.eyes;
    const bones = enemy.character.bones;
    const head = bones.get('head');
    st.eyeColor = new THREE.Color(E.color);
    st.eyeMat = new THREE.MeshBasicMaterial({ color: st.eyeColor.clone().multiplyScalar(E.base), fog: false });
    const eg = new THREE.SphereGeometry(E.radius, 10, 8);
    for (const p of [E.l, E.r]) {
      const m = new THREE.Mesh(eg, st.eyeMat);
      m.name = 'boss-eye';
      m.position.set(p[0], p[1], p[2]);
      head?.add(m);
      st.eyes.push(m);
    }
    st.vapMat = new THREE.MeshBasicMaterial({ color: 0x040507, transparent: true, opacity: 0.75, depthWrite: false });
    st.vap = new THREE.Group();
    st.vap.name = 'boss-vapour';
    const vg = new THREE.SphereGeometry(0.13, 10, 8);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(vg, st.vapMat);
      const a = (i / 3) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.08, (i - 1) * 0.06, Math.sin(a) * 0.08);
      st.vap.add(m);
    }
    st.vap.visible = false;
    (bones.get('fist_l') || bones.get('hand_l'))?.add(st.vap);
    st.ready = true;
  }).catch((err) => console.warn('bosswight: fx not created', err));
  return api;
}
