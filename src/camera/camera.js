// The camera system (TERV 4.8 / 4.9, W-07): drives ctx.camera from the rig (rig.js) of player 0.
//
// Registration: SYSTEM below (CAMERA_ORDER 950 — after physics, hits and events, so this step's trauma is visible on
// this step), together with camera/lockon.js (LOCKON_ORDER 250). Until the conductor regenerates registry.gen.js:
// `?extra=camera/lockon.js,camera/camera.js` (camera.js alone also works: it then steps the lock-on itself, late).
//
// API (W-08a sandbox / actors, W-10 hit feel, W-16 barrow zones):
//   import { getCameraRig } from '../camera/camera.js';
//   const rig = getCameraRig(ctx);                    // ctx.cameraRig (player 0), created on first use
//   rig.follow(actor)                                 // { x, y, z (feet), yaw, pivotHeight?, attacking?, fadeObject? }
//   rig.yaw                                           // camera yaw for camera-relative movement (moveToWorld)
//   rig.zones.add({ … tags: ['corridor'], ceiling, axisYaw }) / rig.zones.setProvider(fn)   // zones.js
//   rig.addTransparentObject(mesh)                    // a cameraTransparent pillar (also: rig.scanScene(scene) finds
//                                                     //   every object with userData.cameraTransparent = true)
//   rig.trauma('dealtHeavy') · rig.addTrauma(0.3) · rig.slam(x, z) · rig.punch('heavy' | 'critical' | deg)
//   bus: 'camera:trauma' { kind | amount, player }, 'camera:slam' { x, z }, 'camera:punch' { kind | deg },
//   'camera:kick' { pitch, yaw, roll, inF, outF, player } (W-10c)
//   rig.state / rig.stats (read-only mirror, QA)
// Without a followed subject the system does nothing (the scene's own camera stays as it is).
//
// W-29 - the 3/4 camera (TERV-2 1.2) as a second mode of the same rig: `?cam=34` (or `?cam=shoulder`), else the
// setting camera.view ('auto' default | '34' | 'shoulder'); rig.setMode('34' | 'shoulder') from a scene (the proto page).
// W-37: 'auto' (and a stored value the player never picked: `camera.viewChosen` false — before W-37 the default
// 'shoulder' was persisted too) is the AREA's default (src/areas/registry.js areaLook: the campaign areas '34', the
// old Barrow-downs slice and the sandbox / bench pages 'shoulder'); a change of camera.view marks it chosen.
//   rig.mode / rig.driver        the wanted mode / who drove the last step ('34' | 'shoulder')
//   rig.topdown                  topdown.js (volumes, peek, vista, fight framing, state)
//   rig.occlusion                occlusion.js (occluder fades, interiors, silhouettes, edge arrows) once installed
//   rig.yaw                      the 3/4 movement yaw while the 3/4 camera drives (camera-relative input)
// In the 3/4 mode a tunnel zone (TUNNEL_TAGS) that no interior camera volume covers falls back to the shoulder camera
// (the barrows until W-46); every change of driver blends the pose over 0.5 s. The occluder materials, the silhouette
// copies and the arrows are created when the camera system starts in the 3/4 mode (before the warm-up); a later
// switch from the settings creates them then (one-off program compiles, in the menu).
import { STEP_ORDER } from '../core/loop.js';
import { getPhysWorld } from '../phys/phys.js';
import { volumesFor } from '../data/camera-volumes.js';
import { areaLook, pageArea } from '../areas/registry.js';
import { lerp, quatNlerp, smoothstep } from './cmath.js';
import { CAMERA, TOPDOWN } from './config.js';
import { installDither } from './dither.js';
import { getLockOn } from './lockon.js';
import { createOcclusion } from './occlusion.js';
import { createCameraRig } from './rig.js';
import { countActive, createTopdown } from './topdown.js';

export const CAMERA_ORDER = STEP_ORDER.events + 50;
export { CAMERA, SHAKE } from './config.js';

/** The camera rig of player 0 (ctx.cameraRig), created on first use. */
export function getCameraRig(ctx) {
  if (ctx.cameraRig) return ctx.cameraRig;
  const lockon = getLockOn(ctx);
  const rig = createCameraRig({
    settings: ctx.settings,
    getPhys: () => ctx.phys || getPhysWorld(ctx),
    lockon,
    player: 0,
    getAspect: () => ctx.camera?.aspect || 16 / 9,
  });
  const THREE = ctx.THREE;
  let fadeSet = null;
  const TS = {};
  const terrainOf = () => (ctx.phys || getPhysWorld(ctx))?.terrain || null;
  const stats = rig.stats;
  stats.terrainLifts = 0;
  const follow = rig.follow;
  const snap0 = rig.snap;

  // --- W-29: the 3/4 mode
  const getPhys = () => ctx.phys || getPhysWorld(ctx);
  const topdown = createTopdown({ rig, lockon, getPhys, getAspect: () => ctx.camera?.aspect || 16 / 9, settings: ctx.settings, player: 0 });
  const camCfg = ctx.settings?.get?.('camera') || null;
  const urlCam = ctx.params?.get?.('cam') || null;
  const urlMode = urlCam === '34' || urlCam === 'topdown' ? '34' : urlCam === 'shoulder' || urlCam === '0' ? 'shoulder' : null;
  let forced = null; //    rig.setMode() from a scene
  let driver = 'shoulder';
  let volArea; //          the area whose volumes are loaded (undefined: none yet)
  const shoulderStep = rig.step;
  const shoulderYaw = Object.getOwnPropertyDescriptor(rig, 'yaw').get;
  const areaCam = areaLook(pageArea(ctx.params ? `?${ctx.params.toString()}` : undefined), ctx.params ? `?${ctx.params.toString()}` : undefined).cam === '34' ? '34' : 'shoulder';
  // W-37: a change of the view row is the player's choice (also when another module writes it)
  ctx.settings?.onChange?.((sec, k) => {
    if (sec === 'camera' && k === 'view' && camCfg && !camCfg.viewChosen) ctx.settings.set('camera', 'viewChosen', true);
  });
  const chosenView = () => (camCfg && camCfg.viewChosen && (camCfg.view === '34' || camCfg.view === 'shoulder') ? camCfg.view : null);
  const wantedMode = () => forced || urlMode || chosenView() || areaCam;
  // the driver blend: the pose of the step before the change, eased into the new driver's pose
  const B0 = { x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 }, fov: 55, near: 0.1 };
  const BLEND_N = Math.round(TOPDOWN.modeBlend_S * 60);
  let blendF = 0;
  let blendFirst = false;
  const fight = { target: null, active: 0, big: false };
  topdown.setFightProvider(() => {
    const t = lockon.getTarget(0);
    fight.target = t;
    fight.big = !!t && (t.height ?? 1.85) > TOPDOWN.bigHeight;
    const s = rig.subject;
    fight.active = s && ctx.actors?.enemies ? countActive(ctx.actors.enemies, s.x, s.z) : 0;
    return fight;
  });
  function beginBlend() {
    const p = rig.pose;
    if (!p.valid) return;
    B0.x = p.x; B0.y = p.y; B0.z = p.z;
    B0.q.x = p.q.x; B0.q.y = p.q.y; B0.q.z = p.q.z; B0.q.w = p.q.w;
    B0.fov = p.fov; B0.near = p.near;
    blendF = BLEND_N;
    blendFirst = true;
  }
  function applyBlend() {
    if (blendF <= 0) return;
    const p = rig.pose;
    const k = smoothstep(1 - (blendF - 1) / BLEND_N);
    p.x = lerp(B0.x, p.x, k); p.y = lerp(B0.y, p.y, k); p.z = lerp(B0.z, p.z, k);
    quatNlerp(B0.q, p.q, k, p.q);
    p.fov = lerp(B0.fov, p.fov, k);
    if (blendFirst) {
      // the driver may have snapped prev to its own pose: the render interpolation starts from where we were
      const v = rig.prev;
      v.x = B0.x; v.y = B0.y; v.z = B0.z;
      v.q.x = B0.q.x; v.q.y = B0.q.y; v.q.z = B0.q.z; v.q.w = B0.q.w;
      v.fov = B0.fov; v.near = B0.near; v.valid = true;
      blendFirst = false;
    }
    blendF--;
  }
  function ensureOcclusion() {
    if (rig.occlusion || !ctx.scene || !THREE) return rig.occlusion;
    rig.occlusion = createOcclusion(ctx, { rig, topdown });
    rig.occlusion.tagScene(ctx.scene, topdown.volumes);
    return rig.occlusion;
  }
  function loadVolumes() {
    const id = ctx.scene?.name || null;
    if (id === volArea) return;
    volArea = id;
    topdown.setVolumes(id ? volumesFor(id) : null);
  }

  Object.assign(rig, {
    topdown,
    occlusion: null,
    follow(s) {
      follow(s);
      topdown.snap();
      fadeSet = s && s.fadeObject ? installDither(s.fadeObject) : null;
    },
    snap() {
      snap0();
      topdown.snap();
      blendF = 0;
    },
    /** W-29: the camera mode of this page ('34' | 'shoulder') over the URL and the setting; null: back to them. */
    setMode(m) {
      forced = m === '34' || m === 'shoulder' ? m : null;
    },
    /** W-29: loads the area's volumes and creates the occlusion helpers now (before the warm-up). */
    installTopdown() {
      loadVolumes();
      return ensureOcclusion();
    },
    step(frame, intent) {
      const s = rig.subject;
      if (!s) {
        rig.state.mode = 'none';
        return;
      }
      let want = 'shoulder';
      if (wantedMode() === '34') {
        loadVolumes();
        const z = rig.zones.query(s.x, s.y + 0.1, s.z);
        want = z.tunnel && !topdown.interiorAt(s.x, s.y + 0.1, s.z) ? 'shoulder' : '34';
      }
      if (want !== driver) {
        beginBlend();
        if (want === '34') topdown.snap();
        else rig.setAngles(topdown.state.yaw, -30);
        driver = want;
        if (want === '34') ensureOcclusion();
        rig.occlusion?.setActive(want === '34');
      }
      if (driver === '34') topdown.step(frame, intent);
      else {
        shoulderStep(frame, intent);
        if (lockon) lockon.view(0).mode = null;
      }
      applyBlend();
    },
    /** A `cameraTransparent` object: dithered to 30 % while between camera and character (no collision: CAT.CAM_PASS). */
    addTransparentObject(obj) {
      obj.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(obj);
      const set = installDither(obj);
      const e = rig.addTransparent(box.min, box.max, set);
      e.object = obj;
      return e;
    },
    /** Registers every object of the scene with userData.cameraTransparent (once per object). */
    scanScene(scene) {
      const found = [];
      scene.traverse((o) => {
        if (o.userData.cameraTransparent && !o.userData.camTransparentEntry) {
          o.userData.camTransparentEntry = rig.addTransparentObject(o);
          found.push(o);
        }
      });
      return found;
    },
    /** Applies the interpolated pose to a THREE camera (render time). */
    apply(cam, alpha) {
      const a = rig.pose;
      const b = rig.prev;
      if (!a.valid) return false;
      const t = b.valid ? alpha : 1;
      const x = lerp(b.x, a.x, t);
      const z = lerp(b.z, a.z, t);
      let y = lerp(b.y, a.y, t);
      // Render-time terrain guard: the straight line between two collision-checked poses can cut through a ridge when
      // the camera swings round a hill. Both ends are above the terrain (outside a mound) → keep the interpolated point
      // at least as clear as the lower end (≤ the sweep radius). Three heightfield samples, no allocation.
      if (t > 0 && t < 1 && terrainOf) {
        const hf = terrainOf();
        if (hf && hf.sample(x, z, TS)) {
          const cm = (y - TS.h) * TS.ny;
          if (cm < CAMERA.sphereRadius) {
            const ca = hf.sample(a.x, a.z, TS) ? (a.y - TS.h) * TS.ny : -1;
            const cb = hf.sample(b.x, b.z, TS) ? (b.y - TS.h) * TS.ny : -1;
            const want = Math.min(ca, cb, CAMERA.sphereRadius);
            if (want > 0 && cm < want && hf.sample(x, z, TS)) {
              y += (want - cm) / TS.ny;
              stats.terrainLifts++;
            }
          }
        }
      }
      cam.position.set(x, y, z);
      quatNlerp(b.q, a.q, t, cam.quaternion);
      const fov = lerp(b.fov, a.fov, t);
      const near = a.near;
      if (cam.fov !== fov || cam.near !== near) {
        cam.fov = fov;
        cam.near = near;
        cam.updateProjectionMatrix();
      }
      if (fadeSet && rig.subject) fadeSet(rig.subject.camFade ?? 1);
      return true;
    },
  });
  // the movement yaw: the 3/4 camera's while it drives (W-29), else the shoulder rig's own; the mode mirrors
  Object.defineProperties(rig, {
    yaw: { get: () => (driver === '34' ? topdown.moveYaw : shoulderYaw.call(rig)), configurable: true },
    mode: { get: () => wantedMode(), configurable: true },
    driver: { get: () => driver, configurable: true },
    // R2: the mode a scene fixed with setMode() (the campaign areas: '34'), else null — the settings row shows it
    forcedMode: { get: () => forced, configurable: true },
  });
  ctx.cameraRig = rig;
  return rig;
}

export const SYSTEM = {
  id: 'camera',
  order: CAMERA_ORDER,
  modes: ['game', 'sandbox'],
  create(ctx) {
    const rig = getCameraRig(ctx);
    const lockon = getLockOn(ctx);
    // camera.js loaded without camera/lockon.js: step the lock-on here (one step late for W-06, but working).
    const ownLockStep = !Object.keys(ctx.registry?.systems || {}).some((k) => k === 'camera/lockon');
    const offs = [
      ctx.bus.on('camera:trauma', (e) => {
        if ((e.player ?? 0) !== rig.player) return;
        if (e.kind) rig.trauma(e.kind);
        else rig.addTrauma(+e.amount || 0);
      }),
      ctx.bus.on('camera:slam', (e) => rig.slam(e.x, e.z)),
      // W-10c: 'camera:kick' { pitch, yaw, roll (degrees), inF, outF, player }
      ctx.bus.on('camera:kick', (e) => {
        if ((e.player ?? 0) !== rig.player) return;
        rig.kick(+e.pitch || 0, +e.yaw || 0, +e.roll || 0, e.inF ?? 2, e.outF ?? 9);
      }),
      ctx.bus.on('camera:punch', (e) => {
        if ((e.player ?? 0) !== rig.player) return;
        rig.punch(e.kind ?? e.deg);
      }),
    ];
    if (ctx.debug?.add) {
      ctx.debug.add('cam', () => {
        const s = rig.state;
        if (s.mode === 'none') return 'idle';
        if (s.mode === 'w34') {
          const t = rig.topdown.state;
          return `3/4 ${t.volume || 'base'} yaw ${t.yaw.toFixed(0)}° d ${t.dist.toFixed(1)} peek ${t.peekYaw.toFixed(0)}/${t.peekPitch.toFixed(0)}${t.vista ? ` vista ${t.vista}` : ''}`;
        }
        return `${s.mode}${s.inTunnel ? ' tunnel' : ''} d ${s.dist.toFixed(2)}/${s.desiredDist.toFixed(2)} p ${s.pitch.toFixed(0)}° fov ${s.fov.toFixed(1)} ${rig.stats.avgMs.toFixed(3)} ms`;
      });
    }
    // W-29: starting in the 3/4 mode → the occluder materials, silhouette copies and arrows exist before the warm-up
    if (rig.mode === '34') rig.installTopdown();
    let lastT = 0;
    return {
      step(frame) {
        if (ownLockStep) lockon.step(frame);
        rig.step(frame, ctx.input ? ctx.input.intent(rig.player) : null);
      },
      render(alpha) {
        if (!rig.subject) return;
        rig.apply(ctx.camera, alpha);
        const occ = rig.occlusion;
        if (occ && occ.active) {
          const now = performance.now();
          const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 1 / 60;
          lastT = now;
          occ.render(ctx.camera, dt);
        }
      },
      dispose() {
        for (const off of offs) off();
        rig.occlusion?.dispose();
        if (ctx.cameraRig === rig) ctx.cameraRig = null;
      },
    };
  },
};
