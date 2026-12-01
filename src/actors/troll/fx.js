// W-51a: the stone-troll's props and looks (src/actors/ai/troll.js): the body slam's growing SHADOW on the ground (the
// 3/4 view's telegraph, TERV-2 11.1 "Kamera"), the torn-out TRUNK in its right fist (#4), the SACK in its left (#3,
// the hero inside), the thrown STONES (#7), the dust bursts, and the PETRIFICATION — the body's materials swapped for a
// stone one (grey-brown stone, moss on the upward faces: the W-50a troll statues' look, kit-trollshaws), the pose
// held. Everything is made at the AI's creation (behind a loading screen / the warm-up in a page that spawns early) and
// parked out of sight, so no program is compiled in the fight: the props share one MeshStandardMaterial program, the
// shadow one MeshBasicMaterial, and the stone material is compiled once on the troll itself (renderer.compile) and
// swapped back at once.
// Node QA (no THREE in ctx): every function is a harmless no-op and the state is still tracked.

const STONE = Object.freeze({ color: '#7a7468', moss: '#4d5e3a', rough: 0.97 });
const PROP = Object.freeze({ trunk: '#5b4a36', bark: '#3f3326', sack: '#8a7a5a', rock: '#6f6a60' });
const PARK_Y = -1000;

/** The stone material: skinned (the troll's own mesh), moss on the faces looking up (world normal y). */
function stoneMaterial(THREE) {
  const m = new THREE.MeshStandardMaterial({ color: STONE.color, roughness: STONE.rough, metalness: 0 });
  m.name = 'troll-stone';
  const moss = new THREE.Color(STONE.moss);
  m.onBeforeCompile = (s) => {
    s.uniforms.uTrMoss = { value: moss };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTrWN;\nvarying vec3 vTrWP;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvTrWN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTrWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTrMoss;\nvarying vec3 vTrWN;\nvarying vec3 vTrWP;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        // blotchy moss on the upward faces, lichen-light speckles, a darker grain (cheap hash noise, no texture)
        '  float trN = fract(sin(dot(floor(vTrWP * 3.1), vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
        '  float trUp = smoothstep(0.45, 0.85, vTrWN.y) * (0.55 + 0.45 * trN);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.22 * trN), uTrMoss, trUp);',
        '}',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => 'troll-stone-v1';
  return m;
}

/** The character meshes of an actor root (not the outline shells, not our props). */
function bodyMeshes(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.name === 'souls-outline' || o.userData.trollProp) return;
    out.push(o);
  });
  return out;
}

/**
 * The troll's effects. enemy: the troll (enemy.ctx, enemy.root, enemy.character.bones); K = the model scale (props on
 * bones are divided by it). Returns { shadow, log, sack, rocks, dust, petrify, stats, dispose }.
 */
export function createTrollFx(enemy, K = 1) {
  const ctx = enemy.ctx || null;
  const THREE = ctx?.THREE || null;
  const scene = ctx?.scene || null;
  const stats = { shadows: 0, rocks: 0, petrified: false, compiled: false };
  const noop = { show() {}, hide() {}, attach() {}, detach() {}, visible: false };
  if (!THREE || !scene || !enemy.root) {
    return { shadow: noop, log: noop, sack: noop, rocks: { fire() { return null; }, step() {}, list: [] }, dust() {}, petrify() { stats.petrified = true; }, stats, dispose() {} };
  }
  const made = [];
  const mat = (c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0 });
    m.name = 'troll-prop';
    made.push(m);
    return m;
  };
  const geo = (g) => {
    made.push(g);
    return g;
  };
  const bone = (n) => enemy.character?.bones?.get?.(n) || null;
  const tag = (o) => {
    o.userData.trollProp = true;
    o.frustumCulled = false;
    return o;
  };

  // --- the body slam's shadow: a dark disc on the ground growing for the last 50 f before the landing
  const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shMat.name = 'troll-shadow';
  made.push(shMat);
  const shMesh = tag(new THREE.Mesh(geo(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), shMat));
  shMesh.position.set(0, PARK_Y, 0);
  shMesh.renderOrder = 2;
  scene.add(shMesh);
  const shadow = {
    visible: false,
    show(x, y, z, r, k) {
      shMesh.position.set(x, y + 0.04, z);
      const s = Math.max(0.05, r * k);
      shMesh.scale.set(s, 1, s);
      shMat.opacity = 0.25 + 0.4 * k;
      if (!shadow.visible) stats.shadows++;
      shadow.visible = true;
    },
    hide() {
      if (!shadow.visible) return;
      shMesh.position.y = PARK_Y;
      shadow.visible = false;
    },
  };

  // --- the trunk in the right fist (a 6 m log: a tapered cylinder with a broken top), parked under the world
  const logGroup = tag(new THREE.Group());
  const trunkGeo = geo(new THREE.CylinderGeometry(0.16, 0.24, 6.0, 9, 1).translate(0, 3.0, 0));
  const stubGeo = geo(new THREE.ConeGeometry(0.5, 0.9, 7).translate(0, 0.2, 0));
  logGroup.add(tag(new THREE.Mesh(trunkGeo, mat(PROP.trunk))), tag(new THREE.Mesh(stubGeo, mat(PROP.bark))));
  logGroup.scale.setScalar(1 / K);
  logGroup.position.set(0, PARK_Y, 0);
  scene.add(logGroup);
  const log = {
    visible: false,
    attach() {
      const b = bone('fist_r') || bone('hand_r');
      if (!b) return;
      b.add(logGroup);
      // along the fist, the long end out past the thumb (the bone's local frame: y along the hand)
      logGroup.position.set(0, -0.2 / K, 0);
      logGroup.rotation.set(Math.PI / 2, 0, 0);
      log.visible = true;
    },
    detach() {
      if (!log.visible) return;
      scene.add(logGroup);
      logGroup.position.set(0, PARK_Y, 0);
      log.visible = false;
    },
  };

  // --- the sack in the left fist (the hero inside: a bulging, tied hessian sack)
  const sackMesh = tag(new THREE.Mesh(geo(new THREE.SphereGeometry(0.55, 14, 10).scale(1, 1.45, 0.9).translate(0, -0.85, 0)), mat(PROP.sack)));
  sackMesh.scale.setScalar(1 / K);
  sackMesh.position.set(0, PARK_Y, 0);
  scene.add(sackMesh);
  const sack = {
    visible: false,
    attach() {
      const b = bone('fist_l') || bone('hand_l');
      if (!b) return;
      b.add(sackMesh);
      sackMesh.position.set(0, 0, 0);
      sack.visible = true;
    },
    detach() {
      if (!sack.visible) return;
      scene.add(sackMesh);
      sackMesh.position.set(0, PARK_Y, 0);
      sack.visible = false;
    },
  };

  // --- the thrown stones (a pool of 3 boulders)
  const rockGeo = geo(new THREE.IcosahedronGeometry(0.45, 0));
  const rockMat = mat(PROP.rock);
  const pool = [];
  for (let i = 0; i < 3; i++) {
    const m = tag(new THREE.Mesh(rockGeo, rockMat));
    m.position.set(0, PARK_Y, 0);
    scene.add(m);
    pool.push(m);
  }
  const rocks = {
    list: [],
    /** A stone in flight: { x, y, z, vx, vy, vz } → its record (the AI integrates it; we draw it). */
    fire(p) {
      const m = pool.find((x) => !x.userData.busy) || null;
      if (m) {
        m.userData.busy = true;
        m.position.set(p.x, p.y, p.z);
      }
      p.mesh = m;
      rocks.list.push(p);
      stats.rocks++;
      return p;
    },
    step() {
      for (const p of rocks.list) {
        if (!p.mesh) continue;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.x += 0.21;
        p.mesh.rotation.z += 0.13;
      }
    },
    done(p) {
      if (p.mesh) {
        p.mesh.position.set(0, PARK_Y, 0);
        p.mesh.userData.busy = false;
      }
      const i = rocks.list.indexOf(p);
      if (i >= 0) rocks.list.splice(i, 1);
    },
  };

  /** A dust burst on the ground (the shared particle system: the slam, the stomp, the landing, the stone). */
  function dust(x, y, z, n = 2) {
    const p = ctx.feel?.particles;
    if (!p || !p.burst) return;
    p.now = (ctx.loop?.frame ?? 0) + 1;
    for (let i = 0; i < n; i++) p.burst('spark', x, y + 0.1, z, 0, 0.3, 0, 0);
  }

  // --- the petrification: the stone material swapped in, compiled once now (no program in the fight)
  const stone = stoneMaterial(THREE);
  made.push(stone);
  const swaps = [];
  function applyStone(on) {
    if (on) {
      swaps.length = 0;
      for (const o of bodyMeshes(enemy.root)) {
        swaps.push([o, o.material]);
        o.material = Array.isArray(o.material) ? o.material.map(() => stone) : stone;
      }
    } else {
      for (const [o, m] of swaps) o.material = m;
      swaps.length = 0;
    }
  }
  try {
    if (ctx.renderer?.compile && ctx.camera) {
      applyStone(true);
      ctx.renderer.compile(enemy.root, ctx.camera, scene);
      applyStone(false);
      stats.compiled = true;
    }
  } catch (err) {
    applyStone(false);
    console.warn('troll: the stone material was not precompiled', err);
  }
  function petrify() {
    if (stats.petrified) return;
    stats.petrified = true;
    applyStone(true);
    shadow.hide();
    log.detach();
    sack.detach();
  }

  function dispose() {
    shadow.hide();
    log.detach();
    sack.detach();
    for (const o of [shMesh, logGroup, sackMesh, ...pool]) o.parent?.remove(o);
    for (const r of made) r.dispose?.();
  }
  return { shadow, log, sack, rocks, dust, petrify, stats, dispose };
}
