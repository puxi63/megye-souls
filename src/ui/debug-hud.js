// The sandbox debug view, minimal W-08a version (TERV 4.10; W-21 finishes it): capsule / hitbox wireframes, a panel
// with the frame counter and the current action phase, and the sandbox hotkeys. In the sandbox the keys always work
// (it is a development mode); the panel and the wireframes start hidden unless the URL has `debug=1` / `boxes=1`.
//
//   F1  capsules and hitboxes: physics capsules (grey), hurtboxes (green; BLUE during i-frames / invulnerability,
//       ORANGE under hyper armor), the weapon blade (dim during the startup, RED while the hitbox is live)
//   F2  the debug panel (frame, phase, r / t frames, HP, stamina, poise, lock-on target, AI states, tokens)
//   F4  the dummy's mode: counter → attack → passive (every dummy)
//   F6  reset: the hero back to the start with full HP / stamina / flasks, the dummies' stance refilled
//   F8 (or F12)  save the input log (replay file)
//   F10 step one frame (pauses the simulation; F11 or F10 held … F11 cycles 100 % → 50 % → 25 % → 100 %)
//   H   the controls panel
// The wireframes are one LineSegments (fixed buffers, no allocation per frame); the panel's DOM is written at most
// 6 times a second and only when its text changed.
import * as THREE from 'three';
import { phaseOf } from '../combat/actions.js';
import { bladeWorld } from '../combat/hitbox.js';

const CSS = `
#dbgpanel { position: fixed; right: 12px; top: 12px; z-index: 31; font: 12px/1.35 Consolas, monospace; color: #b8d0b8;
  background: #000a; padding: 6px 9px; white-space: pre; pointer-events: none; min-width: 320px; }
#dbgpanel[hidden] { display: none; }
`;

const MAX_V = 8192;
const COL = Object.freeze({
  body: [0.45, 0.45, 0.45],
  hurt: [0.3, 1.0, 0.35],
  iframe: [0.3, 0.55, 1.6],
  armor: [1.6, 0.7, 0.15],
  bladeIdle: [0.6, 0.35, 0.3],
  bladeLive: [2.2, 0.2, 0.15],
  ring: [1.0, 0.85, 0.4],
});
const SPEEDS = [1, 0.5, 0.25];

export function createDebugHud(ctx, { actors, text = null, replay = null, onReset = null, boxes = false, panel = false } = {}) {
  const doc = document;
  if (!doc.getElementById('dbgpanel-css')) {
    const st = doc.createElement('style');
    st.id = 'dbgpanel-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const panelEl = doc.createElement('div');
  panelEl.id = 'dbgpanel';
  panelEl.hidden = !panel;
  doc.body.appendChild(panelEl);

  // --- wireframes ---
  const posArr = new Float32Array(MAX_V * 3);
  const colArr = new Float32Array(MAX_V * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = 'debug-wireframes';
  lines.frustumCulled = false;
  lines.renderOrder = 9000;
  // kept in the scene (drawRange 0 while off) so its program is compiled in the warm-up, not on the first F1
  ctx.scene.add(lines);
  let nv = 0;

  const st = { boxes: !!boxes, panel: !!panel, speed: 0, stepping: false, shown: '', lastPanel: -1e9 };
  const B = { x: 0, y: 0, z: 0 };
  const T = { x: 0, y: 0, z: 0 };
  const geom = { reach: 1, blade: 1, pivotY: 1.35, pivotSide: 0 };
  let slowTick = 0;

  function seg(ax, ay, az, bx, by, bz, c) {
    if (nv + 2 > MAX_V) return;
    let o = nv * 3;
    posArr[o] = ax;
    posArr[o + 1] = ay;
    posArr[o + 2] = az;
    colArr[o] = c[0];
    colArr[o + 1] = c[1];
    colArr[o + 2] = c[2];
    o += 3;
    posArr[o] = bx;
    posArr[o + 1] = by;
    posArr[o + 2] = bz;
    colArr[o] = c[0];
    colArr[o + 1] = c[1];
    colArr[o + 2] = c[2];
    nv += 2;
  }

  /** A horizontal ring of radius r at (x, y, z) (12 segments). */
  function ring(x, y, z, r, c) {
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      seg(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, c);
    }
  }

  /** A capsule a–b radius r: rings at both ends + 4 side lines (a sphere: 2 rings and a vertical one). */
  function capsule(ax, ay, az, bx, by, bz, r, c) {
    ring(ax, ay, az, r, c);
    ring(bx, by, bz, r, c);
    if (Math.abs(ax - bx) + Math.abs(ay - by) + Math.abs(az - bz) < 1e-4) {
      const N = 12;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        seg(ax + Math.cos(a0) * r, ay + Math.sin(a0) * r, az, ax + Math.cos(a1) * r, ay + Math.sin(a1) * r, az, c);
      }
      return;
    }
    seg(ax + r, ay, az, bx + r, by, bz, c);
    seg(ax - r, ay, az, bx - r, by, bz, c);
    seg(ax, ay, az + r, bx, by, bz + r, c);
    seg(ax, ay, az - r, bx, by, bz - r, c);
  }

  function bladeOf(f) {
    const a = f.act;
    if ((a.kind !== 'attack' && a.kind !== 'crit') || !a.row) return null;
    const row = a.row;
    if (f.team === 'player' && a.weapon) {
      const w = a.weapon;
      geom.reach = (row.reach ?? w.reach) * f.reachScale;
      geom.blade = w.blade;
      geom.pivotY = (w.pivot?.height ?? 0.73) * f.height;
      geom.pivotSide = w.pivot?.side ?? 0;
    } else {
      geom.reach = row.reach ?? 2.0;
      geom.blade = row.blade ?? 0.9;
      geom.pivotY = 0.73 * f.height;
      geom.pivotSide = 0;
    }
    const arc = row.arc || { kind: 'diagonal', deg: 90, plane: 40, from: 'right' };
    const tau = Math.max(0, Math.min(a.A, a.t - a.S));
    if (f.bladeSource) f.bladeSource(f, a, tau, B, T);
    else bladeWorld(f.actor, arc, geom, tau, a.A, B, T);
    return a.t >= a.S && a.t < a.activeEnd ? COL.bladeLive : COL.bladeIdle;
  }

  function drawBoxes() {
    nv = 0;
    const combat = ctx.combat;
    if (combat) {
      for (let i = 0; i < combat.fighters.length; i++) {
        const f = combat.fighters[i];
        const a = f.act;
        // physics capsule (feet → top)
        if (f.body) {
          const b = f.body;
          capsule(b.x, b.y + b.radius, b.z, b.x, b.y + b.height - b.radius, b.z, b.radius, COL.body);
        }
        let c = COL.hurt;
        if (combat.isInvulnerable(f)) c = COL.iframe;
        else if (a.armorPool > 0 && a.t >= a.armorFrom && a.t <= a.armorTo) c = COL.armor;
        const hb = f.hurtbox;
        for (let k = 0; k < hb.count; k++) {
          const o = k * 7;
          const cp = hb.caps;
          capsule(cp[o], cp[o + 1], cp[o + 2], cp[o + 3], cp[o + 4], cp[o + 5], cp[o + 6], c);
        }
        const bc = bladeOf(f);
        if (bc) {
          seg(B.x, B.y, B.z, T.x, T.y, T.z, bc);
          seg(T.x, T.y - 0.05, T.z, T.x, T.y + 0.05, T.z, bc);
        }
      }
    }
    geo.setDrawRange(0, nv);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  function panelText(frame) {
    const h = actors.hero;
    const L = [];
    L.push(`frame ${frame}${st.stepping ? ' (léptetés: F10)' : ''}${SPEEDS[st.speed] !== 1 ? ` · lassítás ${SPEEDS[st.speed] * 100} %` : ''}`);
    if (h) {
      const f = h.fighter;
      const a = f.act;
      L.push(`hős: ${phaseOf(f)} ${a.name || ''} r${a.r} t${a.t}${ctx.combat?.isInvulnerable(f) ? ' [i-frame]' : ''}`);
      L.push(`HP ${f.hp.toFixed(0)}/${f.hpMax} · stamina ${f.stamina.value.toFixed(1)} · poise ${f.poise.toFixed(0)} · kulacs ${f.flask}`);
      const t = ctx.combat?.lockTargetOf(f);
      L.push(`lock-on: ${t ? t.id : '—'} · sebesség ${f.speed.toFixed(2)} m/s`);
    }
    for (let i = 0; i < actors.enemies.length && i < 6; i++) {
      const e = actors.enemies[i];
      const f = e.fighter;
      const b = e.brain;
      L.push(`${e.id}: ${b.state}${b.mode ? `/${b.mode}` : ''} ${phaseOf(f)} ${f.act.name || ''} st ${f.stance.toFixed(0)}/${f.stanceMax} p ${f.poise.toFixed(0)}${b.token ? ' TOKEN' : ''}${b.queued ? ` sor#${b.queueIndex}` : ''}`);
    }
    if (actors.hero) L.push(`tokenek: közel ${actors.tokens.count(actors.hero.fighter, 'melee')}/2 · táv ${actors.tokens.count(actors.hero.fighter, 'ranged')}/1`);
    if (replay) L.push(`napló: ${replay.state} ${replay.state === 'record' ? `${replay.stats.rows} sor` : `${replay.steps}/${replay.length}`}`);
    L.push(`aktor ${actors.stats.avgMs.toFixed(3)} ms`);
    return L.join('\n');
  }

  const handlers = {
    F1: () => {
      st.boxes = !st.boxes;
      if (!st.boxes) geo.setDrawRange(0, 0);
      text?.show('toast', st.boxes ? 'Kapszulák és hitboxok: be (F1)' : 'Kapszulák és hitboxok: ki (F1)', { frames: 90 });
    },
    F2: () => {
      st.panel = !st.panel;
      panelEl.hidden = !st.panel;
    },
    F4: () => {
      let mode = null;
      for (const e of actors.enemies) if (e.brain.cycleMode) mode = e.brain.cycleMode();
      if (mode) text?.show('toast', `Edzőbábu: ${{ counter: 'visszaüt', attack: 'támad', passive: 'passzív' }[mode] || mode} (F4)`, { frames: 120 });
    },
    F6: () => {
      onReset?.();
      text?.show('toast', 'Újrakezdés (F6)', { frames: 90 });
    },
    F8: () => {
      if (!replay || replay.state !== 'record') return;
      const name = replay.download();
      text?.show('toast', `Bemenet-napló mentve: ${name}`, { frames: 240 });
    },
    F10: () => {
      // pause + single step
      if (!st.stepping) {
        st.stepping = true;
        ctx.loop.setManual(true);
      } else ctx.loop.stepN(1);
      text?.show('toast', 'Léptetés: F10 = 1 kocka, F11 = folytatás', { frames: 0 });
    },
    F11: () => {
      if (st.stepping) {
        st.stepping = false;
        st.speed = 0;
      } else st.speed = (st.speed + 1) % SPEEDS.length;
      ctx.loop.setManual(st.speed !== 0);
      if (st.speed === 0) text?.hide('toast');
      else text?.show('toast', `Lassítás: ${SPEEDS[st.speed] * 100} % (F11)`, { frames: 0 });
    },
    KeyH: () => {
      text?.toggle('help');
    },
  };
  handlers.F12 = handlers.F8;

  // the keys whose browser default would get in the way (help, address bar, menu, full screen, developer tools);
  // F2 / F4 / F8 have none and are left alone (W-02: the debug F-keys are not swallowed)
  const PREVENT = new Set(['F1', 'F6', 'F10', 'F11', 'F12']);
  const onKey = (e) => {
    const fn = handlers[e.code];
    if (!fn) return;
    if (e.code === 'KeyH' && (e.ctrlKey || e.altKey || e.metaKey)) return;
    if (PREVENT.has(e.code)) e.preventDefault();
    if (e.repeat && e.code !== 'F10') return;
    fn();
  };
  window.addEventListener('keydown', onKey);
  // slow motion: in manual mode, one step every 2nd / 4th rendered frame
  const offFrame = ctx.loop.onFrame(() => {
    if (st.stepping || st.speed === 0) return;
    slowTick++;
    if (slowTick % Math.round(1 / SPEEDS[st.speed]) === 0) ctx.loop.stepN(1);
  });

  return {
    state: st,
    lines,
    keys: handlers,
    /** Per simulation step (cheap): the panel text at ≤ 6 Hz while it is shown. */
    update(frame) {
      if (!st.panel || frame - st.lastPanel < 10) return;
      st.lastPanel = frame;
      const t = panelText(frame);
      if (t !== st.shown) {
        panelEl.textContent = t;
        st.shown = t;
      }
    },
    /** Per render frame: the wireframes (only while on). */
    render() {
      if (st.boxes) drawBoxes();
    },
    panelText,
    dispose() {
      window.removeEventListener('keydown', onKey);
      offFrame();
      lines.removeFromParent();
      geo.dispose();
      mat.dispose();
      panelEl.remove();
    },
  };
}
