// W-29: what the 3/4 camera does about occlusion (TERV-2 1.2 "Takarás-kezelés"), in the render frame after the camera
// moved:
//   - `occluder` props (data names from src/data/camera-volumes.js, or object.userData.occluder = true | kind): their
//     materials get a world-space capsule cut — fragments inside the camera → hero capsule (2.5 m; tree crowns 4 m)
//     and nearer than the hero are dithered away down to 15 % (crowns 20 %), faded in 0.25 s, out 0.4 s. The fade
//     amount is a shared uniform per kind; the capsule itself keeps it local. No new program at runtime: the patched
//     materials are cloned and compiled before the warm-up (one program per base program, customProgramCacheKey).
//   - interiors (an interior camera volume): its `roofs` hidden, the `wall` occluders cut to a 1.2 m stub on the
//     camera side of the hero inside the volume's `cut` box, the `ceiling` occluders cut above the ceiling height;
//   - the see-through silhouette (src/fx/xray.js) of the hero, the lock-on target and the enemies within 6 m, switched
//     on only while rays camera → head / chest / hips hit a SOLID or THIN collider or the terrain (never because an
//     enemy's body stands in front);
//   - the off-screen enemy arrows (arrows.js).
// The shadow pass is untouched (the depth material is not patched): a faded roof or crown still casts its shadow.
//
//   const occ = createOcclusion(ctx, { rig, topdown });   // camera.js, when the 3/4 mode is installed (before warm)
//   occ.tagScene(scene, set) · occ.tag(object, kind) · occ.setActive(on) · occ.render(camera, dt) · occ.state / stats
import { phaseOf } from '../combat/actions.js';
import { CAT } from '../phys/math.js';
import { createXray } from '../fx/xray.js';
import { createEdgeArrows } from './arrows.js';
import { OCCLUSION as OC, TOPDOWN } from './config.js';

export const OCCLUDER_KINDS = Object.freeze(['occluder', 'crown', 'roof', 'wall', 'ceiling']);
const SIGHT = CAT.SOLID | CAT.THIN;
const ACTIVE = new Set(['combat', 'alert']);
const RAY_AT = [0.9, 0.6, 0.35]; // head, chest, hips (fractions of the height)

const VERT_HEAD = /* glsl */ `varying vec3 vOccW;
void main() {`;
const VERT_BODY = /* glsl */ `#include <project_vertex>
  {
    vec4 occW4 = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
    occW4 = batchingMatrix * occW4;
#endif
#ifdef USE_INSTANCING
    occW4 = instanceMatrix * occW4;
#endif
    vOccW = ( modelMatrix * occW4 ).xyz;
  }`;
const FRAG_HEAD = /* glsl */ `varying vec3 vOccW;
uniform vec3 uOccHero;
uniform vec4 uOccK;   // radius, min alpha, amount, interior rule (0 none, 1 wall stub, 2 ceiling)
uniform vec4 uOccBox; // interior cut box: x0, z0, x1, z1 (world)
uniform vec3 uOccCut; // wall stub height (world y), on (0 / 1), ceiling cut height (world y)
float occBayer4( vec2 p ) {
  ivec2 i = ivec2( mod( p, 4.0 ) );
  int k = i.x + i.y * 4;
  const float m[16] = float[16]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  return ( m[k] + 0.5 ) / 16.0;
}
void main() {`;
const FRAG_BODY = /* glsl */ `
  {
    vec2 occToCam = cameraPosition.xz - uOccHero.xz;
    // interiors: inside the cut box — a wall above the stub height on the camera's side of the hero, a ceiling above
    // the ceiling cut everywhere
    if ( uOccK.w > 0.5 && uOccCut.y > 0.5 && vOccW.x > uOccBox.x && vOccW.x < uOccBox.z && vOccW.z > uOccBox.y && vOccW.z < uOccBox.w ) {
      if ( uOccK.w < 1.5 ? ( vOccW.y > uOccCut.x && dot( vOccW.xz - uOccHero.xz, occToCam ) > 0.0 ) : vOccW.y > uOccCut.z ) discard;
    }
    if ( uOccK.z > 0.001 ) {
      vec3 occAB = uOccHero - cameraPosition;
      float occT = clamp( dot( vOccW - cameraPosition, occAB ) / max( dot( occAB, occAB ), 1e-4 ), 0.0, 1.0 );
      float occD = length( vOccW - ( cameraPosition + occAB * occT ) );
      float occIn = ( 1.0 - smoothstep( uOccK.x * 0.6, uOccK.x, occD ) ) * ( 1.0 - smoothstep( 0.9, 0.99, occT ) );
      float occKeep = mix( 1.0, uOccK.y, occIn * uOccK.z );
      if ( occKeep < 0.999 && occBayer4( gl_FragCoord.xy ) >= occKeep ) discard;
    }
  }`;

/** Patches a material in place with the capsule cut of a kind (shared uniforms). Returns false when it cannot. */
export function patchOccluder(material, U, kindU) {
  if (material.userData.occPatched) return true;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.fragmentShader.includes('void main() {')) return;
    shader.uniforms.uOccHero = U.uOccHero;
    shader.uniforms.uOccBox = U.uOccBox;
    shader.uniforms.uOccCut = U.uOccCut;
    shader.uniforms.uOccK = kindU;
    shader.vertexShader = shader.vertexShader.replace('void main() {', VERT_HEAD).replace('#include <project_vertex>', VERT_BODY);
    let fs = shader.fragmentShader.replace('void main() {', FRAG_HEAD);
    if (fs.includes('#include <clipping_planes_fragment>')) fs = fs.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_BODY}`);
    else fs = fs.replace(FRAG_HEAD, `${FRAG_HEAD}\n${FRAG_BODY}`);
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = function key() {
    return `w29occ|${prevKey ? prevKey.call(this) : ''}`;
  };
  material.userData.occPatched = true;
  material.needsUpdate = true;
  return true;
}

/** One slab of the segment test: narrows T = [t0, t1]; false when the segment misses the slab. */
function slab(o, d, lo, hi, T) {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let ta = (lo - o) / d, tb = (hi - o) / d;
  if (ta > tb) { const s = ta; ta = tb; tb = s; }
  if (ta > T[0]) T[0] = ta;
  if (tb < T[1]) T[1] = tb;
  return T[0] <= T[1];
}
const SLAB = [0, 1];
/** Segment a → b, inflated by r, against an AABB (no allocation). */
export function segHitsBox(ax, ay, az, bx, by, bz, r, mn, mx) {
  SLAB[0] = 0;
  SLAB[1] = 1;
  return slab(ax, bx - ax, mn.x - r, mx.x + r, SLAB) && slab(ay, by - ay, mn.y - r, mx.y + r, SLAB) && slab(az, bz - az, mn.z - r, mx.z + r, SLAB);
}

export function createOcclusion(ctx, { rig, topdown }) {
  const THREE = ctx.THREE;
  const U = {
    uOccHero: { value: new THREE.Vector3() },
    uOccBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uOccCut: { value: new THREE.Vector3(0, 0, 0) },
  };
  const kinds = {};
  for (const k of OCCLUDER_KINDS) {
    const crown = k === 'crown';
    kinds[k] = {
      u: { value: new THREE.Vector4(crown ? OC.crownRadius : OC.occluderRadius, crown ? OC.crownAlpha : OC.occluderAlpha, 0, k === 'wall' ? 1 : k === 'ceiling' ? 2 : 0) },
      objects: [], // { obj, box }
      amount: 0,
      occluding: false,
    };
  }
  const clones = new Map(); // material → Map(kind → patched clone)
  const byName = new Map(); // scene object name → objects (roofs)
  const xray = createXray(THREE);
  const arrows = createEdgeArrows(THREE);
  let scene = null;
  let active = false;
  let interior = null; //   the interior volume in force (its roofs hidden)
  let hiddenRoofs = [];
  let frame = 0;
  const xrayOn = new Map(); // root → bool (sticky between ray checks)
  const arrowList = [];
  for (let i = 0; i < OC.arrowMax; i++) arrowList.push({ x: 0, y: 0, z: 0, phase: null });
  const A = { x: 0, y: 0, z: 0 };
  const B = { x: 0, y: 0, z: 0 };
  const box3 = new THREE.Box3();
  const state = { active: false, interior: null, amounts: {}, xray: [], arrows: 0, roofsHidden: 0, heroOccluded: false };
  const stats = { tagged: 0, materials: 0, rays: 0, ms: 0, avgMs: 0, frames: 0 };

  function clonePatched(m, kind) {
    let per = clones.get(m);
    if (!per) clones.set(m, (per = new Map()));
    let c = per.get(kind);
    if (c) return c;
    c = m.clone();
    if (m.onBeforeCompile) c.onBeforeCompile = m.onBeforeCompile;
    if (m.customProgramCacheKey) c.customProgramCacheKey = m.customProgramCacheKey;
    c.name = `${m.name || 'mat'}+occ-${kind}`;
    patchOccluder(c, U, kinds[kind].u);
    per.set(kind, c);
    stats.materials++;
    return c;
  }

  const api = {
    xray,
    arrows,
    kinds,
    state,
    stats,
    uniforms: U,
    /** W-36: tag() reads userData.kitBoxes (per-piece boxes) itself — src/world/kit.js need not rewrite the lists. */
    perPiece: true,
    /** Tags one object (and every mesh under it) as an occluder of `kind`. */
    tag(obj, kind = 'occluder') {
      if (!kinds[kind]) kind = 'occluder';
      if (obj.userData.occTagged) return;
      obj.userData.occTagged = kind;
      obj.traverse((o) => {
        if (!o.isMesh || o.userData.noStyle) return;
        o.material = Array.isArray(o.material) ? o.material.map((m) => clonePatched(m, kind)) : clonePatched(o.material, kind);
      });
      obj.updateWorldMatrix(true, true);
      // W-36 (the W-32 request): a merged kit mesh carries its pieces' world boxes (userData.kitBoxes) — the fade test
      // then uses the pieces, not the merged mesh's box (a 64 m tile, or a whole hobbit-hole's walls)
      const pieces = obj.userData.kitBoxes;
      if (Array.isArray(pieces) && pieces.length) {
        for (const b of pieces) kinds[kind].objects.push({ obj, box: b.clone(), kitPiece: true });
      } else kinds[kind].objects.push({ obj, box: new THREE.Box3().setFromObject(obj) });
      if (obj.name) {
        if (!byName.has(obj.name)) byName.set(obj.name, []);
        byName.get(obj.name).push(obj);
      }
      stats.tagged++;
    },
    /** Tags the scene's occluders: the data names of the volume set and every userData.occluder object. */
    tagScene(sc, set) {
      scene = sc;
      if (!sc) return;
      if (!xray.group.parent) sc.add(xray.group);
      if (!arrows.mesh.parent) sc.add(arrows.mesh);
      const want = new Map();
      for (const o of set?.occluders || []) want.set(o.name, o.kind);
      const found = [];
      sc.traverse((o) => {
        if (o.userData.occTagged) return;
        const k = o.userData.occluder ? (typeof o.userData.occluder === 'string' ? o.userData.occluder : 'occluder') : o.name && want.has(o.name) ? want.get(o.name) : null;
        if (k) found.push([o, k]);
      });
      for (const [o, k] of found) api.tag(o, k);
      // the characters that exist now: their silhouette copies compile with the warm-up
      const actors = ctx.actors;
      if (actors?.all) for (const a of actors.all) if (a.root) xray.attach(a.root);
      xray.showAll(true);
    },
    /** On (3/4 mode drives) / off (the shoulder camera): off = nothing faded, roofs back, no silhouette, no arrows. */
    setActive(on) {
      active = !!on;
      state.active = active;
      if (!active) {
        for (const k of OCCLUDER_KINDS) {
          kinds[k].amount = 0;
          kinds[k].u.value.z = 0;
        }
        U.uOccCut.value.y = 0;
        api.setInterior(null);
        for (const h of xray.handles.values()) h.set(false);
        xray.update();
        arrows.update(ctx.camera, arrowList, 0);
      }
    },
    get active() {
      return active;
    },
    /** The interior volume in force (null: outside): roofs hidden, the wall stub cut. */
    setInterior(v) {
      if (v === interior) return;
      for (const o of hiddenRoofs) {
        o.visible = true;
        o.userData.occHidden = false;
      }
      hiddenRoofs = [];
      interior = v;
      if (v) {
        for (const n of v.roofs || []) {
          for (const o of byName.get(n) || []) {
            if (o.visible) {
              o.visible = false;
              // (a W-32 / W-36 kit mesh: kit.update() keeps it hidden by this flag)
              o.userData.occHidden = true;
              hiddenRoofs.push(o);
            }
          }
        }
        if (v.cut) {
          U.uOccBox.value.set(v.cut.x0, v.cut.z0, v.cut.x1, v.cut.z1);
          const fl = v.floor ?? 0;
          U.uOccCut.value.set(fl + TOPDOWN.wallcapHeight, 1, fl + (v.ceiling ?? 2.6) - 0.15);
        } else U.uOccCut.value.y = 0;
      } else U.uOccCut.value.y = 0;
      state.interior = v ? v.id : null;
      state.roofsHidden = hiddenRoofs.length;
    },
    /** Render frame, after rig.apply: fades, interior, silhouettes, arrows. */
    render(camera, dt) {
      if (!active || !rig.subject) return;
      const t0 = performance.now();
      frame++;
      const s = rig.subject;
      const cp = camera.position;
      const hero = ctx.actors?.hero || null;
      const hp = hero?.root ? hero.root.position : s;
      const chestY = hp.y + 1.1;
      U.uOccHero.value.set(hp.x, chestY, hp.z);
      // --- the occluder fades: a kind fades in while any of its objects meets the capsule
      for (const k of OCCLUDER_KINDS) {
        const K = kinds[k];
        const r = K.u.value.x;
        let hit = false;
        for (let i = 0; i < K.objects.length && !hit; i++) {
          const e = K.objects[i];
          if (!e.obj.visible) continue;
          hit = segHitsBox(cp.x, cp.y, cp.z, hp.x, chestY, hp.z, r, e.box.min, e.box.max);
        }
        K.occluding = hit;
        const rate = hit ? dt / OC.fadeIn_S : -dt / OC.fadeOut_S;
        K.amount = Math.min(1, Math.max(0, K.amount + rate));
        K.u.value.z = K.amount;
        state.amounts[k] = +K.amount.toFixed(3);
      }
      // --- interior
      const vol = topdown.volume;
      api.setInterior(vol && vol.kind === 'interior' ? vol : null);
      // --- silhouettes: the hero, the lock-on target, enemies within 6 m (rays every few frames)
      const phys = ctx.phys;
      const actors = ctx.actors;
      const lockT = ctx.lockon ? ctx.lockon.getTarget(0) : null;
      if (actors && phys && frame % OC.xrayEvery === 0) {
        state.xray.length = 0;
        const consider = (h, why) => {
          if (!h || !h.root) return;
          const a = h.actor || h;
          const ht = a.height ?? 1.85;
          const root = h.root;
          if (frame % 60 === 0) xray.refresh(root);
          xray.attach(root);
          let occluded = false;
          for (const f of RAY_AT) {
            B.x = root.position.x; B.y = root.position.y + ht * f; B.z = root.position.z;
            A.x = cp.x; A.y = cp.y; A.z = cp.z;
            // inside an interior everything above the wall stub between him and the camera is cut away: a point
            // above the stub is seen, a lower one is tested from where the line comes down to the stub height
            if (interior && U.uOccCut.value.y > 0.5 && A.y > U.uOccCut.value.x) {
              const cut = U.uOccCut.value.x;
              if (B.y >= cut) continue;
              const k = (A.y - cut) / (A.y - B.y);
              A.x += (B.x - A.x) * k; A.y = cut; A.z += (B.z - A.z) * k;
            }
            stats.rays++;
            if (!phys.lineOfSight(A, B, SIGHT)) {
              occluded = true;
              break;
            }
          }
          // W-34a: the hidden hero shows his own darkened silhouette (actors/player.js), not the blue one
          if (why === 'hero' && h.fighter?.hidden) occluded = false;
          xrayOn.set(root, occluded);
          if (occluded) state.xray.push(why);
        };
        if (hero && hero.fighter?.alive !== false) consider(hero, 'hero');
        for (const e of actors.enemies || []) {
          if (!e.fighter?.alive || !e.root) continue;
          const isT = lockT && e.actor === lockT;
          const near = Math.hypot(e.actor.x - hp.x, e.actor.z - hp.z) <= OC.xrayNear;
          if (isT || near) consider(e, isT ? 'target' : 'near');
          else xrayOn.set(e.root, false);
        }
        state.heroOccluded = !!(hero && xrayOn.get(hero.root));
        // despawned characters: drop their copies
        for (const root of [...xray.handles.keys()]) {
          if (!root.parent) {
            xray.detach(root);
            xrayOn.delete(root);
          }
        }
      }
      for (const [root, h] of xray.handles) h.set(!!xrayOn.get(root));
      xray.update();
      // --- off-screen arrows: enemies in the fight within 30 m
      let n = 0;
      if (actors) {
        // (W-34h KO-13 "Éles fül": the not-yet-fighting enemies get their arrow too within 6 + 8 m — heard before seen)
        const early = actors.hero?.fighter?.mods?.windEarly || 0;
        for (const e of actors.enemies || []) {
          if (n >= arrowList.length) break;
          if (!e.fighter?.alive || !e.brain) continue;
          const d = Math.hypot(e.actor.x - hp.x, e.actor.z - hp.z);
          if (!ACTIVE.has(e.brain.state) && !(early > 0 && d <= OC.xrayNear + early)) continue;
          if (d > OC.arrowDist) continue;
          const it = arrowList[n++];
          const rp = e.root ? e.root.position : e.actor;
          it.x = rp.x; it.y = rp.y + (e.actor.height ?? 1.85) * 0.6; it.z = rp.z;
          it.phase = phaseOf(e.fighter);
        }
      }
      camera.updateMatrixWorld();
      arrows.update(camera, arrowList, n);
      state.arrows = arrows.stats.shown;
      const ms = performance.now() - t0;
      stats.ms = ms;
      stats.frames++;
      stats.avgMs += (ms - stats.avgMs) * (stats.frames < 60 ? 1 / stats.frames : 1 / 60);
    },
    /** World AABB of the tagged objects of a kind (QA). */
    boxesOf(kind) {
      return kinds[kind].objects.map((e) => box3.copy(e.box).clone());
    },
    dispose() {
      api.setActive(false);
      xray.dispose();
      arrows.dispose();
    },
  };
  return api;
}
