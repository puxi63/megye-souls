// The boss encounter of the great barrow (TERV 6.8, 3.4; W-24a): the one-time INTRO and PHASE 0 „Ének". Data:
// src/data/enemies/boss.js (intro, phase0, room). W-24b adds phases 1–2 in the great chamber.
//
//   const boss = createBossEncounter(ctx, { area, prog, hero, actors, atmos, barrows, text, phys, scene, groundY });
//   boss.step(frame) (the scene step, after the triggers) · boss.render(t) · boss.nearby() · boss.state · boss.dispose()
//   URL: `&boss=0` — no intro / capture at the forecourt (A/B; the route QA that walks through the forecourt at night)
//
// The intro (≤ 8 s, skippable with E / Y, jump or roll): at night, the first time the hero steps into the Z13
// forecourt's centre while phase 0 is not done — the boss stands on the barrow's crest against the stars (a scripted
// puppet, src/actors/ai/bosswight.js), the chains jingle, the camera turns to it (lock-on forceLock), it glides down,
// the cold grasp (SB-09), black, the hero wakes lying in the small grave chamber.
// Phase 0 (90 s): the hero in the white grave-cloth, unarmed (the fighter's equipment only — the SAVE is never
// changed: the progression's applyToHero gives the gear back), the brittle sword beside him (20 f), his own gear in the
// SW corner (60 f, vulnerable: a blow interrupts it). The chant from under the ground: sleep +0.3 / f standing,
// +0.15 / f moving (src/combat/status.js addSleep); a sleep lasts 300 f here. Three crawling hands: each is first heard
// in its corner hole (nails scraping, a faint glow — the 8 m crawl at 0.5 m/s starts inside the tunnel), then crawls to
// the hilt of the sword over the victims' necks; at most 2 at once. A hand holding the hilt while the timer is < 30 s
// lifts the sword (45 f: a cold blade rising, a rising whine — the telegraph) and lets it fall: a victim dies. The hero
// close by (2.2 m) or a blow → the hand fights (W-15 AI); far away again → it crawls back to the hilt. Every hand cut
// down: the chant breaks for 6 s, the boss's starting HP −5 % (max. −15 %: flags.bossHpCut, W-24b). The third one →
// the light goes out (60 f dark), the voice calls from the great chamber, the antechamber's standing stone is active,
// the mist over the passage and the fog wall open. The timer runs out → both victims die, the hero sleeps 300 f (the
// hands may hurt him), black, he wakes in the antechamber (his gear back) [értelmezés]. A death in phase 0 → phase 0
// starts again after a 2 s fade (the hero is not killed: the fighter's infiniteHp catches the lethal blow — no xp pile,
// no fire respawn).
// Save (no version bump): TERV 8.5's own flags bossPhase0Done, victimsSaved (0–2) + the additive bossIntroSeen,
// bossPhase0Result ('done' | 'failed'), bossHpCut (0–0.15), bossStone (the standing stone active). Phase 0 itself is never saved half-way: a reload starts it
// over from the forecourt.
// Events: 'boss:cue' { cue, x, y, z, value } (the sounds: assets/audio/sfx/boss), 'boss:phase0' { phase, … },
// 'boss:bar' (the W-21 HUD: the name in phase 0; the music director: the boss track).
import * as THREE from 'three';
import { endAction, equip, isFree, startEnemyReaction, startStagger } from '../../combat/actions.js';
import { applyWant } from '../../actors/ai/brain.js';
import * as BOSS_AI from '../../actors/ai/bosswight.js';
import { BOSS_HERO_CLIPS } from '../../actors/ai/bosswight.js';
import { getAnimWorld } from '../../anim/anim.js';
import { getLockOn } from '../../camera/lockon.js';
import BOSS from '../../data/enemies/boss.js';
import { CAT } from '../../phys/math.js';
import { giveLoot } from '../../progression/state.js';

const I = BOSS.intro;
const P0 = BOSS.phase0;
const AR = P0.arms;
const R = BOSS.room;
const smooth = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);

/** The Hungarian lines of the encounter and the sound of each cue (the data file: node QA reads them there). */
export const BOSS_TEXT = BOSS.text;
export const BOSS_CUES = BOSS.cues;

const HOLE_IDS = ['nw', 'ne', 'se'];
const W = (p) => ({ x: p[0], z: -p[1] }); // map → world (x, z)

export function createBossEncounter(ctx, o) {
  const { area, prog, hero, actors, atmos, barrows, text, phys, scene } = o;
  const groundY = o.groundY || ((x, z) => R.box.floor + 0 * x * z);
  const f = hero.fighter;
  const bus = ctx.bus;
  const Wd = prog.state.world;
  const flags = Wd.flags || (Wd.flags = {});
  const lock = getLockOn(ctx);
  // `&boss=0`: no capture at the forecourt (A/B, the route QA that only walks through)
  const off = ctx.params?.get?.('boss') === '0';
  const lib = getAnimWorld(ctx).lib;
  lib.load?.(['wight_grabbed', 'getup', 'death', 'idle', ...BOSS_HERO_CLIPS])?.catch?.((err) => console.warn('boss: hero clips not loaded', err));
  const floorY = (x, y) => {
    const g = groundY(x, -y);
    return Number.isFinite(g) ? g : R.box.floor;
  };

  const S = {
    phase: flags.bossPhase0Done ? 'done' : 'idle', // idle · intro · p0 · lightout · restart · timeout · done
    at: -1, //          the frame the current phase began
    frame: 0,
    intro: { skipped: false, woke: false, from: null, to: null, yaw: 0 },
    timer: P0.timer,
    cut: 0,
    hpCut: flags.bossHpCut || 0,
    victims: [true, true],
    arms: [],
    chantPauseUntil: -1,
    chantCueAt: -1,
    deep: null, //      the 300 f sleep: { from, end }
    gearTaken: false,
    brittleTaken: false,
    pickup: null, //    { kind: 'gear' | 'brittle', at }
    lastHp: f.hp,
    lastCut: -1,
    sword: { mode: 'rest', at: 0, arm: null, victim: -1 }, // rest · lift · fall · fade
    warned: { hilt: false, below30: false },
    prompt: '',
    restarts: 0,
    stats: { intros: 0, skips: 0, starts: 0, restarts: 0, victimsKilled: 0, armsSpawned: 0, armsCut: 0, sleeps: 0, pickups: 0, interrupts: 0, lightOuts: 0, timeouts: 0 },
    stripped: false,
    saved: null,
  };

  // ------------------------------------------------------------------------------------------- DOM: dark, timer
  const doc = typeof document !== 'undefined' ? document : null;
  const dark = doc ? doc.createElement('div') : null;
  if (dark) {
    dark.id = 'boss-dark';
    dark.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:29;';
    doc.body.appendChild(dark);
  }
  // after the light went out: the chamber stays dim — a screen-space vignette under the HUD (the barrow's own cold
  // light cannot be reached from here yet: chamber.js keeps its light handles — a follow-up, see NOTES-W24a)
  const dim = doc ? doc.createElement('div') : null;
  if (dim) {
    dim.id = 'boss-dim';
    dim.style.cssText = 'position:fixed;inset:0;opacity:0;pointer-events:none;z-index:2;'
      + 'background:radial-gradient(ellipse at 50% 55%, rgba(0,0,0,.45) 25%, rgba(0,0,0,.72) 70%, rgba(0,0,0,.86) 100%);';
    doc.body.appendChild(dim);
  }
  let dimShown = -1;
  let darkShown = -1;
  const setDark = (k) => {
    const v = Math.round(clamp01(k) * 100) / 100;
    if (v === darkShown || !dark) return;
    darkShown = v;
    dark.style.opacity = String(v);
  };
  const tbox = doc ? doc.createElement('div') : null;
  let tbar = null, tpips = null, tlabel = null;
  if (tbox) {
    tbox.id = 'boss-timer';
    // under the HUD's boss name (bottom centre; the hint line is at the top, the sub line above the name)
    tbox.style.cssText = 'position:fixed;left:50%;bottom:44px;width:300px;margin-left:-150px;pointer-events:none;z-index:12;display:none;contain:layout paint;'
      + 'font:600 13px/1.2 "EB Garamond",Georgia,serif;color:#cfe6dc;text-align:center;letter-spacing:.06em;text-shadow:0 1px 2px #000;';
    tbox.innerHTML = '<div class="l" style="display:flex;justify-content:space-between;align-items:center;padding:0 2px 3px"><span class="t"></span><span class="p" style="letter-spacing:.3em"></span></div>'
      + '<div style="height:5px;background:rgba(10,20,16,.65);border:1px solid rgba(160,210,190,.35);overflow:hidden"><div class="b" style="height:100%;background:linear-gradient(90deg,#4f9c7e,#9fe3c4);transform-origin:0 50%;transition:transform .12s linear"></div></div>';
    doc.body.appendChild(tbox);
    tbar = tbox.querySelector('.b');
    tpips = tbox.querySelector('.p');
    tlabel = tbox.querySelector('.t');
    tlabel.textContent = BOSS_TEXT.timer;
  }
  const shownT = { vis: false, k: -1, pips: '', warn: false };
  function drawTimer(force = false) {
    if (!tbox) return;
    const vis = S.phase === 'p0' || S.phase === 'restart';
    if (vis !== shownT.vis) {
      shownT.vis = vis;
      tbox.style.display = vis ? 'block' : 'none';
    }
    if (!vis || (!force && S.frame % 6 !== 0)) return;
    const k = Math.round((S.timer / P0.timer) * 200) / 200;
    if (k !== shownT.k) {
      shownT.k = k;
      tbar.style.transform = `scaleX(${k})`;
    }
    const pips = S.victims.map((a) => (a ? '●' : '○')).join('');
    if (pips !== shownT.pips) {
      shownT.pips = pips;
      tpips.textContent = pips;
    }
    const warn = S.timer < P0.swordBelow;
    if (warn !== shownT.warn) {
      shownT.warn = warn;
      tbar.style.background = warn ? 'linear-gradient(90deg,#9c4f4f,#e3b09f)' : 'linear-gradient(90deg,#4f9c7e,#9fe3c4)';
    }
  }

  // ------------------------------------------------------------------------------------------- sound
  let sfx = null;
  let sfxTried = false;
  const sound = () => {
    if (sfx || sfxTried || typeof window === 'undefined') return sfx;
    sfxTried = true;
    import('../../audio/sfx.js').then((m) => {
      sfx = m.createSfx(ctx, { url: 'assets/audio/sfx/boss/boss.json', seed: 0x5ab055 });
    }).catch((err) => console.warn('boss: sound bank', err));
    return null;
  };
  const CUE = { cue: '', frame: 0, x: 0, y: 0, z: 0, value: 0 };
  function cue(name, x, y, z, value = 0, durS = 0) {
    CUE.cue = name;
    CUE.frame = S.frame;
    CUE.x = x;
    CUE.y = y;
    CUE.z = z;
    CUE.value = value;
    bus.emit('boss:cue', CUE);
    const s = sound();
    const c = BOSS_CUES[name];
    if (s && c && s.has?.(c[0])) s.play(c[0], x, y, z, c[1], 1, 0, durS);
  }
  // the puppet's own cues (chain, grasp) go through the same bank
  const offPuppetCue = bus.on('boss:cue', (e) => {
    if (e === CUE) return;
    const s = sound();
    const c = BOSS_CUES[e.cue];
    if (s && c && s.has?.(c[0])) s.play(c[0], e.x, e.y, e.z, c[1]);
  });
  const roomC = { x: (R.box.x0 + R.box.x1) / 2, y: (R.box.y0 + R.box.y1) / 2 };

  // ------------------------------------------------------------------------------------------- meshes
  const root = new THREE.Group();
  root.name = 'boss-encounter';
  scene.add(root);
  const coldCol = new THREE.Color(0xe6f3ff);
  // the cold blade that rises over the victims (the baked sword stays where it lies; this is its "ghost" in the lift)
  const swordMat = new THREE.MeshBasicMaterial({ color: coldCol.clone().multiplyScalar(1.8), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ghost = new THREE.Group();
  ghost.name = 'boss-ghost-sword';
  {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.014, 1.5), swordMat);
    blade.position.z = -0.85;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.05), swordMat);
    guard.position.z = -0.08;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), swordMat);
    grip.position.z = 0.06;
    ghost.add(blade, guard, grip);
  }
  ghost.visible = false;
  root.add(ghost);
  const bladeFloor = floorY(R.blade.at[0], R.blade.at[1]);
  // the ghost's rest: the grip at the hilt end, the blade along −y map (south) — local −z = the blade
  const ghostRest = { x: R.hilt[0], y: bladeFloor + R.blade.h + 0.03, z: -R.hilt[1] };
  // the hole glows: a pale disc in each corner hole while a hand crawls inside
  const holeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fcf9a).multiplyScalar(1.4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const holeGlow = {};
  for (const id of HOLE_IDS) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.26, 18), holeMat.clone());
    const p = R.holeMouth[id];
    m.position.set(p[0], floorY(p[0], p[1]) + 0.3, -p[1]);
    m.rotation.y = Math.PI / 2; // facing along x (the holes are in the east / west walls)
    m.visible = false;
    m.name = `boss-hole-${id}`;
    root.add(m);
    holeGlow[id] = m;
  }
  // the mist curtains: over the passage into the small chamber (phase 0 keeps the hero in the room) and the fog wall
  // into the great chamber (open after phase 0; its crossing is W-24b's) — a pale scrolling mist, one collider each
  const mistTex = (() => {
    const tw = 64, th = 32;
    const data = new Uint8Array(tw * th * 4);
    for (let j = 0; j < th; j++) {
      const v = j / (th - 1);
      const band = Math.sin(Math.PI * Math.min(1, v * 1.05)) ** 0.7;
      for (let i = 0; i < tw; i++) {
        const n = 0.6 + 0.4 * Math.sin((i / tw) * Math.PI * 4 + Math.sin(i * 1.3 + j * 0.4) * 0.9) * Math.cos(v * 4.1 + i * 0.29);
        const k = (j * tw + i) * 4;
        data[k] = 205;
        data[k + 1] = 222;
        data[k + 2] = 226;
        data[k + 3] = Math.round(255 * clamp01(band * n));
      }
    }
    const t = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  })();
  const curtains = [];
  function makeCurtain(name, x0, z0, x1, z1, y, h) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xbfd2d6, map: mistTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), mat);
    m.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    m.name = name;
    m.renderOrder = 3;
    root.add(m);
    let col = null;
    if (phys?.statics) {
      const geo = new THREE.BoxGeometry(len, h, 0.3).toNonIndexed();
      const M = new THREE.Matrix4().makeRotationY(m.rotation.y).setPosition(m.position.x, m.position.y, m.position.z);
      col = phys.statics.addGeometry(geo, { cat: CAT.SOLID, name, dynamic: true, matrix: M });
    }
    const c = { mesh: m, mat, col, open: false, k: 0 };
    curtains.push(c);
    return c;
  }
  const PS = R.passage;
  const passage = makeCurtain('boss-passage-mist', PS.x0, -PS.y, PS.x1, -PS.y, floorY((PS.x0 + PS.x1) / 2, PS.y + 0.5), 2.8);
  const FW = R.fogWall;
  const fogWall = makeCurtain('boss-fog-wall', FW.x, -FW.y0, FW.x, -FW.y1, floorY(FW.x, (FW.y0 + FW.y1) / 2), 2.8);
  function setCurtain(c, open) {
    c.open = open;
    if (c.col && c.col.enabled !== !open) {
      c.col.enabled = !open;
      phys.statics.touch?.();
    }
  }
  // the passage mist only while phase 0 runs; the fog wall closed until phase 0 is over
  setCurtain(passage, true);
  setCurtain(fogWall, !!flags.bossPhase0Done);
  passage.k = 0;
  fogWall.k = flags.bossPhase0Done ? 0 : 1;

  // the brittle sword beside the waking hero (the weapon prop on the hero's own material: no new program)
  let brittle = null;
  if (ctx.assets?.glb) {
    ctx.assets.glb('assets/props/weapons/brittle-sword.glb').then((g) => {
      const r = g.scene.clone(true);
      r.traverse((m) => {
        const lm = /_LOD(\d)$/.exec(m.name);
        if (m.isMesh) {
          const ge = m.geometry;
          if (ge.getAttribute('_pbr') && !ge.getAttribute('aPbr')) {
            ge.setAttribute('aPbr', ge.getAttribute('_pbr'));
            ge.deleteAttribute('_pbr');
          }
          if (hero.material) m.material = hero.material;
          m.visible = !lm || lm[1] === '0';
          m.castShadow = false;
        }
      });
      const p = R.brittle.at;
      // the prop's blade is along its local −z: laid flat on the floor, the point east-west by the heading
      r.position.set(p[0], floorY(p[0], p[1]) + 0.03, -p[1]);
      r.rotation.set(-Math.PI / 2, 0, 0);
      r.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (R.brittle.heading * Math.PI) / 180);
      r.name = 'boss-brittle-sword';
      r.visible = S.phase === 'p0';
      root.add(r);
      brittle = r;
    }).catch((err) => console.warn('boss: brittle sword prop', err));
  }

  // the cold glow of the barrow dims once the light has gone out (inside Z13 only, until the banishing — W-24b)
  const coldU = barrows?.uniforms?.uBCold || null;
  let coldDim = 1;
  if (barrows && coldU) {
    const update0 = barrows.update;
    barrows.update = (camera, dtS, subject) => {
      update0.call(barrows, camera, dtS, subject);
      if (coldDim < 0.999 && subject && subject.x > 262 && subject.x < 312 && -subject.z > 423 && -subject.z < 449) coldU.value.multiplyScalar(coldDim);
    };
  }
  const coldTarget = () => (S.phase === 'lightout' ? 0.05 : flags.bossPhase0Done && !flags.bossBanished ? 0.35 : 1);

  // ------------------------------------------------------------------------------------------- the intro puppet
  let puppet = null;
  let puppetLoading = null;
  // the barrow's crest: the terrain surface (the mound), not the corridor floor under it
  const crestY = (x, y) => {
    const g = o.mapGround ? o.mapGround(x, y) : NaN;
    return Number.isFinite(g) ? g : floorY(x, y);
  };
  const standAt = () => {
    const p = I.stand.at;
    return { x: p[0], y: crestY(p[0], p[1]) + I.stand.lift, z: -p[1] };
  };
  // the model is fetched with the area (the intro spawns the figure — the fetch is cached by then)
  if (!flags.bossPhase0Done) ctx.assets?.glb?.(BOSS.model)?.catch?.(() => null);
  function loadPuppet() {
    if (puppet || puppetLoading) return puppetLoading;
    const st = standAt();
    puppetLoading = actors.spawnEnemy({ ...BOSS, static: true }, { ai: BOSS_AI, x: st.x, z: st.z, yaw: o.yawOfHeading ? o.yawOfHeading(I.stand.heading) : 0, id: 'boss-intro', mode: 'intro', lockable: false })
      .then((e) => {
        puppet = e;
        puppetLoading = null;
        e.summoned = true;
        e.brain.place(st.x, st.y, st.z, e.actor.yaw);
        if (S.phase !== 'intro' || S.intro.woke) dropPuppet();
        return e;
      })
      .catch((err) => {
        console.warn('boss: intro puppet', err);
        return null;
      });
    return puppetLoading;
  }
  function dropPuppet() {
    if (!puppet) return;
    lock.release?.(0, 'scripted');
    lock.removeTarget?.(puppet.actor);
    actors.despawn(puppet);
    puppet = null;
  }

  // ------------------------------------------------------------------------------------------- the intro camera
  // A scripted view over the game camera: the rig keeps running (lock-on, collisions), and while the intro shows the
  // figure its pose is overridden after the rig applied it (rig.apply wrapped for the intro only, restored at the wake).
  // From low behind the hero's shoulder up to the crest, then along the glide, then from the side for the grasp.
  const camRig = ctx.cameraRig || null;
  const CV = { on: false, apply0: null, from: new THREE.Vector3(), to: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Vector3(), up: new THREE.Vector3(), k: 0 };
  function introView(cam) {
    const p = puppet;
    if (!p || !S.intro.from) return;
    const k = S.frame - S.at;
    const hx = hero.actor.x, hy = hero.actor.y, hz = hero.actor.z;
    const bx = p.actor.x, by = p.actor.y, bz = p.actor.z;
    let dx = bx - hx, dz = bz - hz;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    // the side: to the hero's left of the line (the facade stones on the right)
    const sx = -dz, sz = dx;
    // 1) low behind the shoulder, looking up at the figure on the crest
    const a = { px: hx - dx * 2.6 + sx * 1.5, py: hy + 1.05, pz: hz - dz * 2.6 + sz * 1.5, lx: bx, ly: by + 1.9, lz: bz };
    // 2) the grasp, from the side: both figures in the frame
    const mx = (hx + bx) / 2, mz = (hz + bz) / 2;
    const b = { px: mx + sx * 3.4 - dx * 0.6, py: hy + 1.55, pz: mz + sz * 3.4 - dz * 0.6, lx: mx, ly: hy + 1.45, lz: mz };
    const u = smooth(clamp01((k - (I.grasp[0] - 50)) / 60));
    CV.p.set(a.px + (b.px - a.px) * u, a.py + (b.py - a.py) * u, a.pz + (b.pz - a.pz) * u);
    CV.q.set(a.lx + (b.lx - a.lx) * u, a.ly + (b.ly - a.ly) * u, a.lz + (b.lz - a.lz) * u);
    cam.position.copy(CV.p);
    cam.up.set(0, 1, 0);
    cam.lookAt(CV.q);
    if (cam.fov !== 50) {
      cam.fov = 50;
      cam.updateProjectionMatrix();
    }
  }
  function introCam(on) {
    if (!camRig || on === CV.on) return;
    CV.on = on;
    if (on) {
      CV.apply0 = camRig.apply;
      camRig.apply = (cam, alpha) => {
        const r = CV.apply0.call(camRig, cam, alpha);
        introView(cam);
        return r;
      };
    } else if (CV.apply0) {
      camRig.apply = CV.apply0;
      CV.apply0 = null;
    }
  }

  // ------------------------------------------------------------------------------------------- hero helpers
  const toMap = () => ({ x: hero.actor.x, y: -hero.actor.z, h: hero.actor.y });
  const passiveSet = new Map();
  function hold(frame, frames, name, invulnerable = false) {
    const a = startEnemyReaction(f, 'knockdown', frame, frames, name);
    a.invulnerable = invulnerable;
    return a;
  }
  function strip() {
    if (!S.saved) S.saved = { statusRes: f.statusRes || null };
    equip(f, null, null);
    f.gripTwo = false;
    f.torchState = 'none';
    // the white grave-cloth (src/data/armour.js 'white-shroud'): no absorption
    if (f.def) f.def = Object.freeze({ ...f.def, armourAbsorb: 0 });
    S.stripped = true;
    S.gearTaken = false;
    hero.setGarb?.('shroud'); // W-27a: the white grave-cloth's look
    const p = prog.pending || Promise.resolve();
    p.then(() => hero.setWeapons?.(null, null)).catch((err) => console.warn('boss: strip', err));
  }
  function giveGear() {
    if (!S.stripped) return;
    S.stripped = false;
    S.gearTaken = true;
    hero.setGarb?.(null); // W-27a
    if (S.saved) f.statusRes = S.saved.statusRes;
    S.saved = null;
    prog.applyToHero();
  }
  function takeBrittle() {
    const id = 'brittle-ancient-sword';
    S.brittleTaken = true;
    if (brittle) brittle.visible = false;
    // the hero keeps it (TERV 5.1: the brittle sword of the small grave chamber) — additive: `owned` in the save
    const st = prog.state;
    if (!st.owned.includes(id)) {
      const r = giveLoot(st, { id, n: 1 });
      if (r.ok) prog.save(false);
    }
    equip(f, id, null);
    if (f.wear && f.wear[id] == null) f.wear[id] = 0;
    const p = prog.pending || Promise.resolve();
    p.then(() => hero.setWeapons?.(id, null)).catch((err) => console.warn('boss: brittle', err));
  }
  const offBreak = bus.on('combat:weaponBreak', (e) => {
    // the brittle sword broke before the gear was taken: the progression just put the saved equipment back — strip
    // again (the gear still lies in the corner)
    if (e.id !== f.id || !S.stripped) return;
    if (S.phase !== 'p0' && S.phase !== 'restart') return;
    S.stripped = false;
    strip();
  });

  // the hero's lethal blow in phase 0: the infiniteHp catches it, phase 0 restarts
  const offHit = bus.on('combat:hit', (e) => {
    if (e.victim !== f) return;
    if (S.phase !== 'p0' && S.phase !== 'timeout') return;
    S.lastHp -= e.damage || 0;
    if (S.lastHp <= 0 && S.phase === 'p0') startRestart(e.frame ?? S.frame);
    else if (S.lastHp <= 0) f.hp = 1;
  });

  // ------------------------------------------------------------------------------------------- the intro
  function introDue() {
    if (S.phase !== 'idle' || flags.bossPhase0Done || !f.alive || off) return false;
    if ((atmos?.time?.state || Wd.time) !== 'night') return false;
    if (f.controlLock || prog.menu?.isOpen || prog.deathAt >= 0) return false;
    const p = toMap();
    return Math.hypot(p.x - I.trigger.at[0], p.y - I.trigger.at[1]) <= I.trigger.r && Math.abs(p.h - floorY(I.trigger.at[0], I.trigger.at[1])) < 3;
  }
  function startIntro(frame) {
    S.phase = 'intro';
    S.at = frame + 1; // the intro's f0 is the next step
    S.stats.intros++;
    S.intro = { skipped: false, woke: false, from: standAt(), to: null, yaw: 0, calledAt: frame };
    f.controlLock = true;
    hold(frame, 2000, 'boss-intro', true);
    hero.play?.('idle', { blend: 8 }, frame);
    // the enemies around stand still meanwhile
    for (const e of actors.enemies) {
      if (!e.brain || e === puppet) continue;
      if (Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) > I.passiveRadius) continue;
      passiveSet.set(e, e.brain.passive);
      e.brain.passive = true;
    }
    text?.show('hint', BOSS_TEXT.skip, { frames: 0 });
    S.prompt = BOSS_TEXT.skip;
    loadPuppet();
    bus.emit('boss:intro', { phase: 'start', frame });
  }
  function introStep(frame) {
    const k = frame - S.at;
    const p = puppet;
    const it = ctx.input?.intent ? ctx.input.intent(0) : null;
    if (!S.intro.skipped && !S.intro.woke && k >= I.skipFrom && it && (it.cmd.interact || it.cmd.jump || it.cmd.roll)) {
      S.intro.skipped = true;
      S.intro.skipAt = frame;
      S.stats.skips++;
      bus.emit('boss:intro', { phase: 'skip', frame });
    }
    if (S.intro.skipped && !S.intro.woke) {
      const q = (frame - S.intro.skipAt) / I.skipBlack;
      setDark(q);
      if (q >= 1) wake(frame, false);
      return;
    }
    if (S.intro.woke) {
      // after the wake: the black lifts; control back at the end
      const u0 = S.intro.skipped ? S.intro.wokeAt : S.at + I.unveil[0];
      const u1 = S.intro.skipped ? S.intro.wokeAt + 24 : S.at + I.unveil[1];
      setDark(1 - clamp01((frame - u0) / (u1 - u0)));
      const endAt = S.intro.skipped ? S.intro.wokeAt + 24 : S.at + I.end;
      if (frame >= endAt) startPhase0(frame);
      return;
    }
    if (!p && puppetLoading && frame - S.intro.calledAt < 90) {
      // the figure is still being spawned (its model is cached by now): the timeline waits at its start
      S.at = frame + 1;
      return;
    }
    if (!p) {
      // the puppet is not there (a load failure): straight to the black
      if (k >= I.black[0]) setDark((k - I.black[0]) / (I.black[1] - I.black[0]));
      if (k >= I.wake) wake(frame, true);
      return;
    }
    const st = S.intro.from;
    if (k === 0) {
      p.root.visible = true;
      p.brain.place(st.x, st.y, st.z, Math.atan2(hero.actor.x - st.x, hero.actor.z - st.z));
      p.brain.pose('boss_intro_stand', 1);
      p.brain.eyes(0.25);
      // the camera turns to it: a scripted lock (the lock-on keeps only lockable targets; it goes with the figure)
      p.actor.lockable = true;
      lock.forceLock?.(0, p.actor);
      introCam(true);
    }
    if (k < I.descend[0]) p.brain.place(st.x, st.y, st.z, Math.atan2(hero.actor.x - st.x, hero.actor.z - st.z));
    if (k < I.grasp[0] && k % I.jingleEvery === 0) p.brain.cue('chain', frame, k === 0 ? 0 : 1);
    if (k >= I.descend[0] && k <= I.descend[1]) {
      if (k === I.descend[0]) {
        p.brain.pose('boss_intro_descend', 14);
        const hx = hero.actor.x, hz = hero.actor.z;
        const dx = st.x - hx, dz = st.z - hz;
        const l = Math.hypot(dx, dz) || 1;
        const tx = hx + (dx / l) * I.stopBefore, tz = hz + (dz / l) * I.stopBefore;
        S.intro.to = { x: tx, y: groundY(tx, tz), z: tz };
        S.intro.yaw = Math.atan2(hx - tx, hz - tz);
        // the hero turns to it
        hero.actor.yaw = Math.atan2(st.x - hx, st.z - hz);
      }
      const u = smooth((k - I.descend[0]) / (I.descend[1] - I.descend[0]));
      const to = S.intro.to;
      const x = st.x + (to.x - st.x) * u;
      const z = st.z + (to.z - st.z) * u;
      // it glides down off the crest: an arc that stays above the ground (the slope), landing at the hero's level
      const yLine = st.y + (to.y - st.y) * u;
      const y = Math.max(yLine + Math.sin(Math.PI * u) * 0.8, crestY(x, -z) + 0.05);
      p.brain.place(x, y, z, Math.atan2(hero.actor.x - x, hero.actor.z - z));
      p.brain.eyes(0.25 + 0.75 * u);
    }
    if (k === I.grasp[0]) {
      p.brain.pose('boss_intro_grasp', 4);
      p.brain.vapour(true);
    }
    if (k === I.held) {
      p.brain.cue('grasp', frame);
      hero.actor.yaw = Math.atan2(p.actor.x - hero.actor.x, p.actor.z - hero.actor.z);
      hero.play?.('wight_grabbed', { blend: 4 }, frame);
      ctx.cameraRig?.addTrauma?.(0.35);
      if (ctx.feel?.particles) ctx.feel.particles.burst('coldDust', hero.actor.x, hero.actor.y + 1.5, hero.actor.z, 0, 1, 0, 0.6);
    }
    if (k >= I.black[0]) setDark((k - I.black[0]) / (I.black[1] - I.black[0]));
    if (k >= I.wake) wake(frame, true);
  }
  /** Behind the black: the hero into the chamber, the puppet gone, stripped. lying: the long wake (the getup clip). */
  function wake(frame, lying) {
    S.intro.woke = true;
    S.intro.wokeAt = frame;
    setDark(1);
    introCam(false);
    dropPuppet();
    for (const [e, was] of passiveSet) if (e.brain) e.brain.passive = was;
    passiveSet.clear();
    if (S.prompt === BOSS_TEXT.skip) {
      text?.hide('hint');
      S.prompt = '';
    }
    flags.bossIntroSeen = true;
    putHeroAtWake(frame, lying);
    bus.emit('boss:intro', { phase: 'wake', frame, skipped: S.intro.skipped });
  }
  function putHeroAtWake(frame, lying) {
    const w = R.wake;
    const X = w.at[0], Z = -w.at[1];
    hero.teleport(X, Z, o.yawOfHeading ? o.yawOfHeading(w.heading) : 0);
    ctx.cameraRig?.follow?.(hero.subject);
    ctx.cameraRig?.snap?.();
    f.hp = f.hpMax;
    if (f.stamina) f.stamina.value = f.stamina.max;
    const m = ctx.combat?.status?.meters?.(f);
    if (m) {
      m.sleep = 0;
      m.cold = 0;
    }
    strip();
    if (brittle) brittle.visible = true;
    S.brittleTaken = false;
    if (lying) startStagger(f, 'asleep', frame);
    else endAction(f, frame);
    f.controlLock = true;
  }

  // ------------------------------------------------------------------------------------------- phase 0
  function resetPhase0(frame) {
    for (const a of S.arms) if (a.enemy && !a.enemy.removed && actors.enemies.includes(a.enemy)) actors.despawn(a.enemy);
    S.arms = HOLE_IDS.map(() => null);
    S.arms = AR.order.map((hole, i) => ({ i, hole, state: 'wait', enemy: null, startAt: i < 2 ? frame + AR.tunnelAt[i] : -1, tunnelEnd: -1, far: 0, spawning: false, lastScrape: -1, cutAt: -1 }));
    for (const id of HOLE_IDS) holeGlow[id].visible = false;
    S.timer = P0.timer;
    S.cut = 0;
    S.hpCut = 0;
    S.victims = [true, true];
    S.chantPauseUntil = -1;
    S.chantCueAt = -1;
    S.deep = null;
    S.pickup = null;
    S.lastCut = -1;
    S.sword = { mode: 'rest', at: 0, arm: null, victim: -1 };
    S.warned = { hilt: false, below30: false };
    ghost.visible = false;
    S.lastHp = f.hp;
  }
  function startPhase0(frame) {
    S.phase = 'p0';
    S.at = frame;
    S.stats.starts++;
    resetPhase0(frame);
    f.controlLock = false;
    if (f.act.kind === 'knockdown') endAction(f, frame);
    f.infiniteHp = true;
    S.lastHp = f.hp;
    setDark(0);
    setCurtain(passage, false);
    passage.k = 1;
    lock.release?.(0, 'scripted');
    text?.show('sub', BOSS_TEXT.wake, { frames: 300 });
    bus.emit('boss:bar', { op: 'show', id: 'boss', name: BOSS_TEXT.name, phase: 0 });
    bus.emit('boss:phase0', { phase: 'start', frame });
    drawTimer(true);
  }
  function armPos(a) {
    return a.enemy ? { x: a.enemy.actor.x, z: a.enemy.actor.z } : W(R.holes[a.hole]);
  }
  const hiltW = W(R.hiltApproach);
  function stepArms(frame) {
    const alive = S.arms.filter((a) => a.state === 'tunnel' || a.state === 'crawl' || a.state === 'fight' || a.state === 'hold' || a.state === 'lift').length;
    for (const a of S.arms) {
      if (a.state === 'wait') {
        if (a.i === 2 && a.startAt < 0) {
          // the third: when fewer than 2 hands are out, after the first cut (+2 s) and not before 20 s
          if (alive < AR.maxAlive && S.lastCut >= 0 && frame - S.lastCut >= AR.thirdAfter && frame - S.at >= AR.thirdFrom) a.startAt = frame;
        }
        if (a.startAt >= 0 && frame >= a.startAt && alive < AR.maxAlive + (a.i < 2 ? 1 : 0)) {
          a.state = 'tunnel';
          const h = R.holes[a.hole];
          const floorD = Math.hypot(h[0] - R.hiltApproach[0], h[1] - R.hiltApproach[1]);
          a.tunnelEnd = frame + Math.max(60, Math.round(((AR.path - floorD) / AR.speed) * 60));
          a.tunnelFrom = frame;
          S.stats.armsSpawned++;
          const m = R.holeMouth[a.hole];
          cue('scrape', m[0], floorY(m[0], m[1]) + 0.3, -m[1]);
          if (a.i === 0) text?.show('toast', BOSS_TEXT.armHeard, { frames: 150 });
          bus.emit('boss:phase0', { phase: 'tunnel', arm: a.i, hole: a.hole, frame, until: a.tunnelEnd });
        }
        continue;
      }
      if (a.state === 'tunnel') {
        const m = R.holeMouth[a.hole];
        const g = holeGlow[a.hole];
        g.visible = true;
        const u = clamp01((frame - a.tunnelFrom) / (a.tunnelEnd - a.tunnelFrom));
        g.material.opacity = (0.12 + 0.5 * u) * (0.75 + 0.25 * Math.sin(frame * 0.2));
        if (frame - (a.lastScrape ?? -1) >= 54) {
          a.lastScrape = frame;
          cue('scrape', m[0], floorY(m[0], m[1]) + 0.3, -m[1], u);
        }
        if (frame >= a.tunnelEnd - 2 && !a.spawning) spawnArm(a, frame);
        continue;
      }
      const e = a.enemy;
      if (!e) continue;
      if (a.state === 'dead') continue;
      if (!e.fighter.alive || e.removed) {
        armDied(a, frame);
        continue;
      }
      const hx = hero.actor.x - e.actor.x, hz = hero.actor.z - e.actor.z;
      const dh = Math.hypot(hx, hz);
      const struck = e.fighter.hp < e.fighter.hpMax || (e.brain.ch && e.brain.ch.hits > 0);
      const heroOk = f.alive && S.phase === 'p0';
      if (a.state === 'crawl' || a.state === 'hold') {
        if ((heroOk && dh <= AR.notice) || (struck && !a.struckSeen)) {
          a.struckSeen = struck;
          toFight(a, frame);
          continue;
        }
        if (a.state === 'crawl') {
          const gx = hiltW.x - e.actor.x, gz = hiltW.z - e.actor.z;
          const gd = Math.hypot(gx, gz);
          if (gd <= AR.grip) {
            a.state = 'hold';
            a.holdAt = frame;
            e.anim?.play?.('ch_drag', { blend: 8 });
            cue('hilt', R.hilt[0], bladeFloor + 0.3, -R.hilt[1]);
            if (!S.warned.hilt) {
              S.warned.hilt = true;
              text?.show('sub', BOSS_TEXT.hilt, { frames: 180 });
            }
            bus.emit('boss:phase0', { phase: 'hilt', arm: a.i, frame });
          } else if (isFree(e.fighter)) {
            e.want.vx = (gx / gd) * AR.speed;
            e.want.vz = (gz / gd) * AR.speed;
            e.want.yaw = Math.atan2(gx, gz);
            e.want.turn = true;
            applyWant(e);
          }
        } else if (S.timer < P0.swordBelow && S.victims.some(Boolean) && S.sword.mode === 'rest' && isFree(e.fighter)) {
          // the lift: the telegraph (45 f), then the sword falls
          a.state = 'lift';
          a.liftAt = frame;
          S.sword = { mode: 'lift', at: frame, arm: a, victim: S.victims.findIndex(Boolean) };
          cue('lift', R.hilt[0], bladeFloor + 0.6, -R.hilt[1]);
          bus.emit('boss:phase0', { phase: 'lift', arm: a.i, frame });
        } else if (e.want) {
          e.want.yaw = Math.atan2(hiltW.x - e.actor.x, hiltW.z - e.actor.z);
        }
        continue;
      }
      if (a.state === 'lift') {
        // committed: only a blow (its flinch / death) stops it
        if (!isFree(e.fighter) || e.fighter.hp < (a.hpAtLift ?? (a.hpAtLift = e.fighter.hp))) {
          S.sword.mode = 'drop';
          S.sword.at = frame;
          toFight(a, frame);
          bus.emit('boss:phase0', { phase: 'liftBroken', arm: a.i, frame });
          continue;
        }
        if (frame - a.liftAt >= AR.lift) {
          strike(frame, S.sword.victim);
          toFight(a, frame);
        }
        continue;
      }
      if (a.state === 'fight') {
        // far from the hero for long → back to the hilt
        if (dh > AR.giveUp && isFree(e.fighter) && !(e.brain.ch && e.brain.ch.latch)) a.far++;
        else a.far = 0;
        if (a.far >= AR.giveUpFrames) {
          a.state = 'crawl';
          a.far = 0;
          a.struckSeen = true;
          e.brain.passive = true;
          e.brain.state = 'idle';
          bus.emit('boss:phase0', { phase: 'back', arm: a.i, frame });
        }
      }
    }
    // the hole glow fades once the hand is out
    for (const a of S.arms) {
      if (a.state !== 'tunnel') {
        const g = holeGlow[a.hole];
        if (g.visible) {
          g.material.opacity *= 0.9;
          if (g.material.opacity < 0.02) g.visible = false;
        }
      }
    }
  }
  function toFight(a, frame) {
    a.state = 'fight';
    a.far = 0;
    a.hpAtLift = null;
    const e = a.enemy;
    e.brain.passive = false;
    e.brain.state = 'combat';
    if (e.anim?.S?.clipName === 'ch_drag') e.anim.stop?.(8);
    bus.emit('boss:phase0', { phase: 'fight', arm: a.i, frame });
  }
  function spawnArm(a, frame) {
    a.spawning = true;
    const h = W(R.holes[a.hole]);
    const yaw = Math.atan2(hiltW.x - h.x, hiltW.z - h.z);
    actors.spawnEnemy('crawlhand', { x: h.x, z: h.z, yaw, id: `boss-arm-${a.hole}-${S.stats.armsSpawned}` }).then((e) => {
      if (S.phase !== 'p0' || a.state !== 'tunnel') {
        actors.despawn(e);
        return;
      }
      a.enemy = e;
      e.summoned = true; // no xp, no drops (the progression skips summoned enemies)
      e.brain.passive = true;
      e.brain.stand = false;
      a.state = 'crawl';
      a.struckSeen = false;
      a.emergedAt = S.frame;
      const m = R.holeMouth[a.hole];
      cue('emerge', m[0], floorY(m[0], m[1]) + 0.2, -m[1]);
      bus.emit('boss:phase0', { phase: 'emerge', arm: a.i, hole: a.hole, frame: S.frame });
    }).catch((err) => {
      console.warn('boss: arm', err);
      a.state = 'dead';
    });
  }
  function armDied(a, frame) {
    a.state = 'dead';
    a.cutAt = frame;
    if (S.sword.arm === a && S.sword.mode === 'lift') {
      S.sword.mode = 'drop';
      S.sword.at = frame;
    }
    S.cut++;
    S.stats.armsCut++;
    S.lastCut = frame;
    S.hpCut = Math.min(P0.hpCutMax, S.cut * P0.hpCutPerArm);
    S.chantPauseUntil = frame + P0.chantPause;
    cue('chantBreak', roomC.x, R.box.floor - 1.2, -roomC.y);
    text?.show('toast', BOSS_TEXT.armCut, { frames: 150 });
    bus.emit('boss:phase0', { phase: 'cut', arm: a.i, cut: S.cut, hpCut: S.hpCut, frame });
    if (S.cut >= AR.total) startLightOut(frame);
  }
  function strike(frame, vi) {
    if (vi < 0 || !S.victims[vi]) return;
    S.sword = { mode: 'fall', at: frame, arm: S.sword.arm, victim: vi };
    S.victims[vi] = false;
    S.stats.victimsKilled++;
    const n = R.victims[vi].neck;
    cue('strike', n[0], bladeFloor + 0.4, -n[1]);
    ctx.cameraRig?.addTrauma?.(0.25);
    if (ctx.feel?.particles) {
      ctx.feel.particles.burst('coldDust', n[0], bladeFloor + 0.35, -n[1], 0, 1, 0, 0.8);
      ctx.feel.particles.burst('crumble', n[0], bladeFloor + 0.5, -n[1], 0, 1, 0, 0.6);
    }
    text?.show('sub', BOSS_TEXT.victim, { frames: 220 });
    bus.emit('boss:phase0', { phase: 'victim', victim: vi, frame });
    drawTimer(true);
  }
  function stepSword(frame) {
    const sw = S.sword;
    const holding = S.arms.some((a) => a.state === 'hold');
    const rest = ghostRest;
    if (sw.mode === 'rest') {
      // an arm on the hilt: the blade wakes with a faint cold sheen
      ghost.visible = holding;
      if (holding) {
        swordMat.opacity = 0.12 + 0.08 * Math.sin(frame * 0.15);
        ghost.position.set(rest.x, rest.y, rest.z);
        ghost.rotation.set(0, 0, 0);
      }
      return;
    }
    const n = R.victims[Math.max(0, sw.victim)].neck;
    const top = { x: n[0], y: rest.y + 1.25, z: -n[1] };
    const k = frame - sw.at;
    ghost.visible = true;
    if (sw.mode === 'lift') {
      // up from its rest over the victims to above the neck, turning point-down
      const u = smooth(clamp01(k / AR.lift));
      ghost.position.set(rest.x + (top.x - rest.x) * u, rest.y + (top.y - rest.y) * u, rest.z + (top.z + 0.0 - rest.z) * u);
      ghost.rotation.set(-u * Math.PI * 0.5 + u * 0.0, 0, 0);
      swordMat.opacity = 0.25 + 0.6 * u + 0.1 * Math.sin(frame * 0.9) * u;
    } else if (sw.mode === 'fall') {
      const u = clamp01(k / 5);
      ghost.position.set(top.x, top.y - u * 1.05, top.z);
      ghost.rotation.set(-Math.PI * 0.5, 0, 0);
      swordMat.opacity = k < 5 ? 1 : Math.max(0, 1 - (k - 5) / 40);
      if (k >= 45) S.sword = { mode: 'rest', at: frame, arm: null, victim: -1 };
    } else if (sw.mode === 'drop') {
      // the lift broken: the blade sinks back and fades
      swordMat.opacity = Math.max(0, swordMat.opacity - 0.04);
      ghost.position.y = Math.max(rest.y, ghost.position.y - 0.05);
      if (swordMat.opacity <= 0.01) S.sword = { mode: 'rest', at: frame, arm: null, victim: -1 };
    }
  }
  function stepChant(frame) {
    const st = ctx.combat?.status;
    if (!st || !f.alive) return;
    const chanting = frame >= S.chantPauseUntil;
    if (chanting && S.phase === 'p0') {
      const a = f.act.kind;
      const moving = (f.speed ?? 0) > P0.moveSpeed || (a !== 'idle' && a !== 'stagger' && !(a === 'knockdown' && f.act.name?.startsWith('boss-')));
      st.addSleep(f, moving ? P0.sleepMove : P0.sleepStand);
      if (frame - S.chantCueAt >= 180) {
        S.chantCueAt = frame;
        cue('chant', roomC.x, R.box.floor - 1.5, -roomC.y, 180, 3.0);
      }
    }
    deepSleep(frame, st);
  }
  /** A sleep of the chant lasts 300 f here (TERV 4.7 table: boss phase 0); the hands may leap at the throat meanwhile. */
  function deepSleep(frame, st) {
    const m = st.meters(f);
    const a = f.act;
    if (!S.deep && m.lock === 'asleep' && a.kind === 'stagger' && a.reaction === 'asleep') {
      const extra = P0.asleep - a.def.total;
      a.endT += extra;
      a.R += extra;
      if (a.rcAt >= 0) a.rcAt += extra;
      if (hero.then === 'getup') hero.thenAt += extra;
      S.deep = { from: a.start, end: a.start + a.endT };
      S.stats.sleeps++;
      bus.emit('boss:phase0', { phase: 'asleep', frame, until: S.deep.end });
    }
    if (S.deep) {
      if (a.kind !== 'stagger' || a.reaction !== 'asleep' || frame >= S.deep.end) S.deep = null;
      else if (frame - S.deep.from < P0.asleep - 30) f.asleep = true;
    }
  }

  // ------------------------------------------------------------------------------------------- endings
  function startLightOut(frame) {
    S.phase = 'lightout';
    S.at = frame;
    S.stats.lightOuts++;
    endPickup(frame, true);
    cue('snuff', roomC.x, R.box.floor + 2.0, -roomC.y);
    text?.show('sub', BOSS_TEXT.lightOut, { frames: 300 });
    bus.emit('boss:phase0', { phase: 'lightOut', frame, victims: S.victims.filter(Boolean).length, hpCut: S.hpCut });
    finishPhase0('done', frame);
  }
  function lightOutStep(frame) {
    const k = frame - S.at;
    if (k === 20) cue('call', R.hall[0], R.box.floor + 2.5, -R.hall[1]);
    // 60 f of darkness, then the dim chamber
    setDark(k < 6 ? k / 6 * 0.94 : k < P0.lightOut ? 0.94 : 0.94 * (1 - clamp01((k - P0.lightOut) / 60)));
    if (k >= P0.lightOut + 60) {
      S.phase = 'done';
      setDark(0);
    }
  }
  function finishPhase0(result, frame) {
    flags.bossPhase0Done = true; //  TERV 8.5's own fields …
    flags.victimsSaved = S.victims.filter(Boolean).length;
    flags.bossPhase0Result = result; // … and W-24a's additive ones
    flags.bossHpCut = +S.hpCut.toFixed(2);
    flags.bossStone = true;
    flags.bossIntroSeen = true;
    f.infiniteHp = false;
    setCurtain(passage, true);
    setCurtain(fogWall, true);
    bus.emit('boss:bar', { op: 'hide', id: 'boss' });
    bus.emit('boss:stone', { active: true, at: R.stone, frame });
    bus.emit('boss:phase0', { phase: 'end', result, victims: flags.victimsSaved, hpCut: flags.bossHpCut, frame });
    prog.save(false);
    drawTimer(true);
  }
  function startTimeout(frame) {
    S.phase = 'timeout';
    S.at = frame;
    S.stats.timeouts++;
    endPickup(frame, true);
    for (let i = 0; i < S.victims.length; i++) if (S.victims[i]) strike(frame, i);
    // the hands go for the sleeper
    for (const a of S.arms) if (a.enemy && (a.state === 'crawl' || a.state === 'hold' || a.state === 'lift')) toFight(a, frame);
    text?.show('sub', BOSS_TEXT.timeout, { frames: 300 });
    // asleep at once (the status locks it on the next combat step; 300 f — the hands may hurt him)
    const st = ctx.combat?.status;
    if (st) {
      st.meters(f).sleep = 100;
      st.addSleep(f, 100);
    }
    bus.emit('boss:phase0', { phase: 'timeout', frame });
  }
  function timeoutStep(frame) {
    const k = frame - S.at;
    stepArms(frame);
    stepSword(frame);
    const st = ctx.combat?.status;
    if (st) deepSleep(frame, st);
    const sleepEnd = P0.asleep + 4;
    if (k >= sleepEnd - P0.timeoutBlack) setDark((k - (sleepEnd - P0.timeoutBlack)) / P0.timeoutBlack);
    if (k === sleepEnd) {
      // waking in the antechamber, the hands gone, the gear back [értelmezés]
      for (const a of S.arms) if (a.enemy && !a.enemy.removed && actors.enemies.includes(a.enemy)) actors.despawn(a.enemy);
      for (const id of HOLE_IDS) holeGlow[id].visible = false;
      ghost.visible = false;
      const w = R.afterTimeout;
      endAction(f, frame);
      hero.teleport(w.at[0], -w.at[1], o.yawOfHeading ? o.yawOfHeading(w.heading) : 0);
      ctx.cameraRig?.follow?.(hero.subject);
      ctx.cameraRig?.snap?.();
      f.infiniteHp = false;
      if (f.hp <= 0) f.hp = 1;
      if (S.stripped) giveGear();
      if (brittle) brittle.visible = false;
      finishPhase0('failed', frame);
    }
    if (k > sleepEnd) {
      setDark(1 - clamp01((k - sleepEnd) / 60));
      if (k === sleepEnd + 30) text?.show('toast', BOSS_TEXT.wokeAnte, { frames: 200 });
      if (k >= sleepEnd + 60) {
        S.phase = 'done';
        setDark(0);
      }
    }
  }
  function startRestart(frame) {
    S.phase = 'restart';
    S.at = frame;
    S.stats.restarts++;
    endPickup(frame, true);
    f.hp = 1;
    f.controlLock = true;
    hold(frame, 1000, 'boss-fallen', true);
    hero.play?.('death', { blend: 4 }, frame);
    bus.emit('boss:phase0', { phase: 'restart', frame });
  }
  function restartStep(frame) {
    const k = frame - S.at;
    const half = P0.restartFade / 2;
    setDark(k <= half ? k / half : 1 - (k - half) / half);
    if (k === half) {
      // behind the black: phase 0 from the start
      for (const a of S.arms) if (a.enemy && !a.enemy.removed && actors.enemies.includes(a.enemy)) actors.despawn(a.enemy);
      endAction(f, frame);
      S.stripped = false;
      if (S.saved) f.statusRes = S.saved.statusRes;
      S.saved = null;
      putHeroAtWake(frame, false);
      resetPhase0(frame);
      text?.show('sub', BOSS_TEXT.restart, { frames: 200 });
    }
    if (k >= P0.restartFade) {
      setDark(0);
      S.phase = 'p0';
      S.at = frame;
      resetPhase0(frame);
      f.controlLock = false;
      S.lastHp = f.hp;
      bus.emit('boss:phase0', { phase: 'start', frame, restart: true });
    }
  }

  // ------------------------------------------------------------------------------------------- pickups
  function nearby() {
    if (S.phase !== 'p0' && S.phase !== 'lightout' && S.phase !== 'done') return null;
    if (!S.stripped || !f.alive) return null;
    const p = toMap();
    if (Math.abs(p.h - R.box.floor) > 1.5) return null;
    if (!S.brittleTaken && S.phase === 'p0' && Math.hypot(p.x - R.brittle.at[0], p.y - R.brittle.at[1]) <= P0.pickupRadius) return { kind: 'brittle', label: BOSS_TEXT.brittle };
    if (Math.hypot(p.x - R.gear[0], p.y - R.gear[1]) <= P0.pickupRadius + 0.35) return { kind: 'gear', label: BOSS_TEXT.gear };
    return null;
  }
  function setPrompt(label) {
    if (label === S.prompt) return;
    if (!label && S.prompt) text?.hide('hint');
    S.prompt = label;
    if (label) text?.show('hint', `E / Y: ${label}`, { frames: 0 });
  }
  function startPickup(n, frame) {
    const frames = n.kind === 'gear' ? P0.gear : P0.brittle;
    hold(frame, frames, `boss-${n.kind}`, false);
    hero.play?.(n.kind === 'gear' ? 'boss_p0_gather' : 'boss_p0_take', { blend: 4 }, frame);
    S.pickup = { kind: n.kind, at: frame, frames };
    S.stats.pickups++;
    setPrompt('');
    bus.emit('boss:phase0', { phase: 'pickup', kind: n.kind, frame });
  }
  function endPickup(frame, cancel) {
    if (!S.pickup) return;
    const pk = S.pickup;
    S.pickup = null;
    if (cancel) return;
    if (pk.kind === 'gear') {
      giveGear();
      text?.show('toast', BOSS_TEXT.gearTaken, { frames: 200 });
    } else takeBrittle();
    bus.emit('boss:phase0', { phase: 'picked', kind: pk.kind, frame });
  }
  function stepPickup(frame) {
    const pk = S.pickup;
    if (pk) {
      const a = f.act;
      if (a.kind !== 'knockdown' || a.name !== `boss-${pk.kind}`) {
        // a blow (or anything) broke it
        S.pickup = null;
        S.stats.interrupts++;
        if (pk.kind === 'gear') text?.show('toast', BOSS_TEXT.interrupted, { frames: 160 });
        bus.emit('boss:phase0', { phase: 'interrupted', kind: pk.kind, frame });
      } else if (frame - pk.at >= pk.frames - 1) endPickup(frame, false);
      return;
    }
    if (frame % 6 !== 0 && !ctx.input?.intent?.(0)?.cmd?.interact) return;
    const n = f.act.kind === 'idle' && !f.controlLock ? nearby() : null;
    setPrompt(n ? n.label : '');
    const it = ctx.input?.intent ? ctx.input.intent(0) : null;
    if (n && it?.cmd.interact && f.act.kind === 'idle' && !f.controlLock) startPickup(n, frame);
  }

  // ------------------------------------------------------------------------------------------- per step
  function step(frame) {
    S.frame = frame;
    if (S.phase === 'idle') {
      if (introDue()) startIntro(frame);
    } else if (S.phase === 'intro') introStep(frame);
    else if (S.phase === 'p0') {
      S.timer--;
      stepArms(frame);
      stepSword(frame);
      stepChant(frame);
      stepPickup(frame);
      if (S.phase === 'p0' && S.timer < P0.swordBelow && !S.warned.below30 && S.victims.some(Boolean)) {
        S.warned.below30 = true;
        text?.show('sub', BOSS_TEXT.below30, { frames: 200 });
      }
      if (S.phase === 'p0' && S.timer <= 0) startTimeout(frame);
      S.lastHp = f.hp;
    } else if (S.phase === 'restart') restartStep(frame);
    else if (S.phase === 'lightout') {
      lightOutStep(frame);
      stepSword(frame);
      stepPickup(frame);
    } else if (S.phase === 'timeout') {
      timeoutStep(frame);
      S.lastHp = f.hp;
    } else if (S.phase === 'done') stepPickup(frame);
    drawTimer();
  }

  let lastRenderT = -1;
  function render(t) {
    const dt = lastRenderT < 0 ? 0 : Math.min(0.25, Math.max(0, t - lastRenderT));
    lastRenderT = t;
    // the cold glow's dimming eases towards its target (out fast, back slowly)
    const tgt = coldTarget();
    coldDim += (tgt - coldDim) * (1 - Math.exp(-dt / (tgt < coldDim ? 0.12 : 1.5)));
    if (Math.abs(coldDim - tgt) < 0.002) coldDim = tgt;
    // the vignette follows the dimming while the hero is inside Z13's inner rooms (small chamber, passage, antechamber,
    // the great chamber)
    if (dim) {
      const x = hero.actor.x, y = -hero.actor.z;
      const inside = x > 285 && x < 311 && y > 424 && y < 448 && Math.abs(hero.actor.y - R.box.floor) < 3;
      const v = inside ? Math.round((1 - coldDim) * 100) / 100 : 0;
      if (v !== dimShown) {
        dimShown = v;
        dim.style.opacity = String(v);
      }
    }
    // the curtains fade with their state
    for (const c of curtains) {
      const want = c.open ? 0 : 1;
      c.k += (want - c.k) * (1 - Math.exp(-dt / 0.35));
      if (Math.abs(c.k - want) < 0.01) c.k = want;
      c.mesh.visible = c.k > 0.01;
      if (c.mesh.visible) {
        c.mat.opacity = 0.55 * c.k;
        c.mat.map.offset.x = (t * 0.03) % 1;
      }
    }
  }

  const api = {
    state: S,
    step,
    render,
    nearby,
    get puppet() {
      return puppet;
    },
    /** QA: the internals (no gameplay use). */
    qa: {
      /** Back to before the intro (the flags of the encounter cleared, the hands gone, the gear back). */
      resetToIdle(frame = S.frame) {
        for (const a of S.arms) if (a?.enemy && !a.enemy.removed && actors.enemies.includes(a.enemy)) actors.despawn(a.enemy);
        S.arms = [];
        dropPuppet();
        if (S.stripped) giveGear();
        endAction(f, frame);
        f.controlLock = false;
        f.infiniteHp = false;
        for (const k of ['bossIntroSeen', 'bossPhase0Result', 'bossHpCut', 'bossStone']) delete flags[k];
        flags.bossPhase0Done = false;
        flags.victimsSaved = 0;
        S.phase = 'idle';
        S.pickup = null;
        S.deep = null;
        ghost.visible = false;
        setDark(0);
        setCurtain(passage, true);
        setCurtain(fogWall, false);
        bus.emit('boss:bar', { op: 'hide', id: 'boss' });
        return true;
      },
      startIntro,
      startPhase0,
      startTimeout,
      startLightOut,
      startRestart: (frame = S.frame) => startRestart(frame),
      loadPuppet,
      ghost,
      get puppetLoading() {
        return puppetLoading;
      },
      curtains: { passage, fogWall },
      holeGlow,
      get brittle() {
        return brittle;
      },
      get coldDim() {
        return coldDim;
      },
      dim,
      setDark,
      dark,
      timerEl: tbox,
    },
    dispose() {
      offPuppetCue();
      offBreak();
      offHit();
      introCam(false);
      dropPuppet();
      for (const a of S.arms) if (a?.enemy && !a.enemy.removed && actors.enemies.includes(a.enemy)) actors.despawn(a.enemy);
      for (const c of curtains) {
        c.mesh.geometry.dispose();
        c.mat.dispose();
        if (c.col && phys?.statics?.remove) phys.statics.remove(c.col);
      }
      mistTex.dispose();
      swordMat.dispose();
      holeMat.dispose();
      for (const id of HOLE_IDS) holeGlow[id].material.dispose();
      root.removeFromParent();
      dark?.remove();
      dim?.remove();
      tbox?.remove();
      f.infiniteHp = false;
      hero.setGarb?.(null); // W-27a
    },
  };
  return api;
}
