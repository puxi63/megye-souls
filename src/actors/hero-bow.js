// W-17e (K-32): the hero's BOW in the scene and on the save — src/actors/player.js makes one (createHeroBow).
//
// The look (no new shader program: the arrows / strings use the brigand archers' Lambert + vertex-colour material kind,
// the tow arrows' flame tip the torch stand-in's MeshBasic kind; built at once, so the warm-up compiles them):
//   - the aim: the brigand archer's snap-shot clip (br_bow_quick, the shared humanoid27 rig) on the upper body,
//     SCRUBBED by the sim — the arrow from the quiver while nocking, the string drawn to the cheek by the draw, the
//     loose at the release and the follow-through; the sword's prop is hidden meanwhile (sheathed for the draw);
//   - the bow's string (the prop's figbake `nocks`) and the nocked arrow, drawn to the right hand by the draw;
//   - every arrow of combat/bow.js in flight / lying (instanced: one draw for all), a tow arrow's tip glowing.
// The save side (the Shire campaign / the W-PROTO page — ctx.progression.state; src/progression/bow.js):
//   - the Stock archer's bow (world.stock.bow, W-40e) → the bow owned + the tow-arrow recipe, the notice once;
//   - the left hand: d-pad left / 5 (`weaponLeft`) swaps the torch (or what was there) ↔ the bow when it is owned —
//     kept in the optional flag world.flags.bowHand; the quiver from items.arrows / items.fireArrows (bound at every
//     fire and on a change), the shots / pick-ups written back, the fletching floor at a fire;
//   - the test switch `&bow=1` (only `?qa=1` or `&save=0`): the bow + 30 arrows (+ `&firearrows=N`), in the hand;
//     W-73: `&bow=elven` the elven short bow too, in the hand.
// W-73: the elven short bow (Glorfindel, W-53) — the d-pad cycles the torch → the hunting bow → the elven bow → the
// torch (the owned ones only); the bow in the hand kept in the optional `world.flags.bowId`.
// Without a progression (the sandbox) `&bow=1` puts the bow in the left hand with a default quiver.
import { equip } from '../combat/actions.js';
import { ensureBow, hasBow, shotClock } from '../combat/bow.js';
import { BOW } from '../data/skills/bow.js';
import { WEAPONS } from '../data/weapons.js';
import { BOW_TEXT } from '../data/strings.hu.js';
import { addArrows, BOW_ID, bowInHand, grantBowDebug, grantBowFromStock, handBow, ownedBows, ownsBow, ownsBowId, quiverFrom, restockAtFire, setBowHand, spendArrow } from '../progression/bow.js';

/** The hero's bow clips (the brigand archer's, the shared rig): the carry (left arm), the shot (scrubbed). */
export const HERO_BOW_CLIPS = Object.freeze(['br_bow_carry', 'br_bow_quick']);
const SHOT_CLIP = 'br_bow_quick';
// the clip's marks (tools/animedit/gen/brigand-clips.mjs): the nock 14, the peak of the draw 30, the release 36
const CLIP = Object.freeze({ from: 4, nock: 14, peak: 30, release: 36, end: 70 });
const ARROW_LEN = 0.72;

export function createHeroBow(ctx, { hero, fighter, anim, lib, THREE }) {
  const f = fighter;
  const combat = ctx.combat;
  const bow = combat?.bow || null;
  const P = ctx.params || new URLSearchParams('');
  const qaOk = !!ctx.qa || P.get('qa') === '1' || P.get('save') === '0';
  ensureBow(f);
  lib.load(HERO_BOW_CLIPS).catch((err) => console.warn('hero-bow: clips not loaded', err));

  // ------------------------------------------------------------------------------------------------ the meshes
  let mesh = null;
  if (THREE && ctx.scene && bow) {
    const T = THREE;
    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    const shaft = new T.CylinderGeometry(0.009, 0.009, ARROW_LEN, 5, 1, true);
    shaft.rotateX(Math.PI / 2);
    shaft.translate(0, 0, -ARROW_LEN / 2);
    const head = new T.ConeGeometry(0.018, 0.07, 5);
    head.rotateX(-Math.PI / 2);
    head.translate(0, 0, -ARROW_LEN - 0.03);
    const fl = new T.BoxGeometry(0.002, 0.03, 0.1);
    fl.translate(0, 0.012, -0.06);
    const geo = mergeColoured(T, [shaft, head, fl, fl.clone().rotateZ((2 * Math.PI) / 3), fl.clone().rotateZ((-2 * Math.PI) / 3)], [[0.45, 0.34, 0.22], [0.16, 0.16, 0.17], [0.66, 0.64, 0.58], [0.66, 0.64, 0.58], [0.66, 0.64, 0.58]]);
    const n = bow.pool.length + 1; // + the nocked one
    const arrows = new T.InstancedMesh(geo, mat, n);
    arrows.name = 'w17e-hero-arrows';
    arrows.frustumCulled = false;
    const str = new T.CylinderGeometry(0.0022, 0.0022, 1, 3, 1, true);
    str.translate(0, 0.5, 0);
    str.setAttribute('color', new T.BufferAttribute(new Float32Array(str.attributes.position.count * 3).fill(0.82), 3));
    const strings = new T.InstancedMesh(str, mat, 2);
    strings.name = 'w17e-hero-bowstring';
    strings.frustumCulled = false;
    const tipMat = new T.MeshBasicMaterial({ color: new T.Color(0xff8a2c).multiplyScalar(4) });
    const tips = new T.InstancedMesh(new T.SphereGeometry(0.035, 6, 5), tipMat, n);
    tips.name = 'w17e-hero-firetips';
    tips.frustumCulled = false;
    const zero = new T.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) {
      arrows.setMatrixAt(i, zero);
      tips.setMatrixAt(i, zero);
    }
    strings.setMatrixAt(0, zero);
    strings.setMatrixAt(1, zero);
    ctx.scene.add(arrows, strings, tips);
    mesh = { arrows, strings, tips, zero, n, M: new T.Matrix4(), Q: new T.Quaternion(), V: new T.Vector3(), S: new T.Vector3(1, 1, 1), A: new T.Vector3(), B: new T.Vector3(), C: new T.Vector3(), D: new T.Vector3(), Z: new T.Vector3(0, 0, -1), Y: new T.Vector3(0, 1, 0), warm: 3 };
  }

  // ------------------------------------------------------------------------------------------------ the save side
  const st = { bound: false, prevLeft: null, swapping: false, upper: false, quiverSig: '', sandboxBow: null };
  const prog = () => ctx.progression || null;
  const rec = () => prog()?.state || null;
  const save = () => {
    try {
      prog()?.save?.();
    } catch (e) {
      console.warn('hero-bow: save', e);
    }
  };
  // (the HUD listens: src/ui/hud.js 'hud:notice' — a short line above the equipment cross)
  const notice = (m) => ctx.bus?.emit('hud:notice', { text: m });

  /** The quiver onto the fighter from the save (the fire selection kept while there are tow arrows). */
  function bindQuiver() {
    const s = rec();
    if (!s) return;
    const q = quiverFrom(s, f.mods);
    f.quiver.arrows = q.arrows;
    f.quiver.fire = q.fire;
    if (q.fire <= 0) f.quiver.fireSel = false;
    f.bowOwned = ownsBow(s);
  }

  async function setLeft(offId) {
    if (st.swapping) return;
    st.swapping = true;
    const main = f.main;
    const up = f.upgrade;
    const mainId = main?.id || null;
    equip(f, mainId, offId);
    if (main) f.main = main; // (the upgraded / infused right weapon kept as bound — W-59 bindSmith)
    f.upgrade = up;
    await Promise.resolve(hero.setWeapons?.(mainId, offId)).catch((e) => console.warn('hero-bow: weapons', e));
    st.swapping = false;
  }

  /** The owned bows in the d-pad order (the sandbox: the hunting bow). */
  const bowsOwned = () => {
    const s = rec();
    return s ? ownedBows(s) : f.bowOwned ? [st.sandboxBow || BOW_ID] : [];
  };
  const isBowId = (id) => !!id && WEAPONS[id]?.class === 'bow';
  /** The bow's own line (W-73: the elven bow by its name). */
  const bowNotice = (id) => (id === BOW_ID ? BOW_TEXT.hand.bow : `${BOW_TEXT.hand.prefix}${WEAPONS[id]?.hu || BOW_TEXT.name}`);

  /** d-pad left / 5: the previous left weapon (the torch by default) → the owned bows in turn → back (W-73: two bows). */
  function swapBow(frame) {
    if (!f.bowOwned || st.swapping || f.act.kind !== 'idle' || !f.alive) return false;
    const s = rec();
    const bows = bowsOwned();
    const cur = isBowId(f.off?.id) ? f.off.id : null;
    const next = cur ? bows[bows.indexOf(cur) + 1] || null : bows[0] || null;
    if (!next) {
      const back = st.prevLeft && !isBowId(st.prevLeft) ? st.prevLeft : WEAPONS.torch ? 'torch' : null;
      setLeft(back);
      if (s) setBowHand(s, false);
      notice(BOW_TEXT.hand[back ? WEAPONS[back]?.class || 'empty' : 'empty'] || BOW_TEXT.hand.torch);
    } else {
      if (!cur) st.prevLeft = f.off?.id || f.offStowed?.id || 'torch';
      setLeft(next);
      if (s) setBowHand(s, true, next);
      notice(bowNotice(next));
    }
    if (s) save();
    ctx.bus?.emit('bow:hand', { frame, bow: isBowId(f.off?.id), id: next });
    return true;
  }

  function bindSave() {
    const s = rec();
    if (!s) {
      // the sandbox: `&bow=1` puts the bow in the hand with the default quiver
      if (!st.bound && (P.get('bow') === '1' || P.get('bow') === 'elven')) {
        st.bound = true;
        f.bowOwned = true;
        st.sandboxBow = P.get('bow') === 'elven' ? 'elven-short-bow' : BOW_ID;
        st.prevLeft = f.off?.id || 'torch';
        if (P.get('firearrows')) f.quiver.fire = Math.max(0, +P.get('firearrows') | 0);
        setLeft(st.sandboxBow);
      }
      return;
    }
    if (st.bound) return;
    st.bound = true;
    if (qaOk && (P.get('bow') === '1' || P.get('bow') === 'elven')) {
      grantBowDebug(s, { arrows: BOW.max, fire: Math.max(0, +(P.get('firearrows') || 0) | 0) });
      if (P.get('bow') === 'elven' && !ownsBowId(s, 'elven-short-bow')) s.owned.push('elven-short-bow'); // (W-73: test only)
      setBowHand(s, true, P.get('bow') === 'elven' ? 'elven-short-bow' : BOW_ID);
    }
    stockGrant(s);
    bindQuiver();
    const kept = bowInHand(s) ? handBow(s) : null; // (W-73: the saved bow — the elven one or the hunting bow)
    if (kept && f.off?.id !== kept) {
      if (!isBowId(f.off?.id)) st.prevLeft = f.off?.id || 'torch';
      setLeft(kept);
    }
  }

  /** The Stock archer down (now or in an older session): the bow, the recipe, the notices once. */
  function stockGrant(s) {
    const g = grantBowFromStock(s);
    if (g.granted) {
      setTimeout(() => notice(BOW_TEXT.got), ctx.qa ? 0 : 1600);
      setTimeout(() => notice(BOW_TEXT.controls), ctx.qa ? 0 : 5200);
      if (g.recipe) setTimeout(() => notice(BOW_TEXT.gotRecipe), ctx.qa ? 0 : 8800);
    }
    if (g.granted || g.recipe) {
      save();
      bindQuiver();
    }
    return g;
  }

  const offs = [];
  if (ctx.bus) {
    offs.push(ctx.bus.on('combat:bowShot', (e) => {
      if (e.id !== f.id || e.phase !== 'launch') return;
      const s = rec();
      if (!s) return;
      spendArrow(s, !!e.fire); // (IJ-15: the triple costs one arrow)
      save();
    }));
    offs.push(ctx.bus.on('combat:bowRetrieve', (e) => {
      if (e.id !== f.id) return;
      const s = rec();
      if (s) {
        addArrows(s, e.n);
        save();
      }
      notice(BOW_TEXT.retrieved(e.n));
    }));
    offs.push(ctx.bus.on('combat:bowRefused', (e) => {
      if (e.id !== f.id) return;
      if (e.reason === 'empty') notice(BOW_TEXT.empty);
      else if (e.reason === 'noFire') notice(BOW_TEXT.noFire);
    }));
    offs.push(ctx.bus.on('combat:bowSelect', (e) => {
      if (e.id === f.id) notice(e.fire ? BOW_TEXT.fireOn : BOW_TEXT.fireOff);
    }));
    offs.push(ctx.bus.on('combat:bowTriple', (e) => {
      if (e.id === f.id) notice(BOW_TEXT.triple);
    }));
    // a fire (the rest or the faint at a lantern — the campaign refills the knives there): the fletching floor, the quiver
    offs.push(ctx.bus.on('combat:throwRefill', (e) => {
      if (e.id !== f.id) return;
      const s = rec();
      if (!s) return;
      const add = restockAtFire(s);
      bindQuiver();
      if (add > 0) {
        save();
        setTimeout(() => notice(BOW_TEXT.restock(f.quiver.arrows)), ctx.qa ? 0 : 2200);
      }
    }));
    // a cook (tow arrows made), a purchase (the merchant's arrows): the quiver follows the save
    offs.push(ctx.bus.on('progression:cook', () => bindQuiver()));
  }

  // ------------------------------------------------------------------------------------------------ per step / frame
  const api = {
    get state() {
      return st;
    },
    swap: swapBow,
    bindQuiver,
    /** STEP_ORDER.ai (player.js stepAnim): the save binding, the hand switch, the upper-body pose of the aim / shot. */
    step(frame) {
      bindSave();
      const s = rec();
      // the bridge archer just fell (W-40e sets world.stock.bow on the kill)
      if (s && !ownsBowId(s, BOW_ID) && s.world?.stock?.bow) stockGrant(s); // (W-73: an elven bow alone does not stop it)
      if (s && !f.bowOwned && ownsBow(s)) bindQuiver(); // (W-73: a bow given outside our events — Glorfindel's)
      // the merchant / a pick-up outside our events: a cheap compare keeps the quiver in step with the save
      if (s && s.items) {
        const sig = `${s.items.arrows ?? 0}|${s.items.fireArrows ?? 0}|${f.mods ? f.mods.arrowMax : 0}`;
        if (sig !== st.quiverSig) {
          st.quiverSig = sig;
          bindQuiver();
        }
      }
      const it = ctx.input?.intent?.(0);
      if (it && it.cmd.weaponLeft && !f.controlLock) swapBow(frame);
      // the upper body: the shot clip scrubbed by the sim
      const B = f.bowAim;
      const a = f.act;
      const shooting = a.kind === 'attack' && a.row && a.row.bow;
      const on = f.alive && hasBow(f) && ((B && B.on) || shooting);
      if (on && lib.has(SHOT_CLIP)) {
        const clip = lib.get(SHOT_CLIP);
        if (anim.upper.clip !== clip || anim.upper.target < 1) anim.playUpper(SHOT_CLIP, { fade: 4, rate: 0, t: CLIP.from / 60 });
        let t;
        if (shooting) {
          const c = shotClock(a); // (W-74: a volley's current arrow — its own nock / draw / loose)
          if (c.t < c.S) {
            // the pin shot's own draw (the rest of it), or the quick release's slip
            const k = a.row.art ? Math.min(1, Math.max(0, c.t) / Math.max(1, c.S - (a.row.release || 2))) : 1;
            t = CLIP.nock + (CLIP.peak - CLIP.nock) * Math.max(k, a.bowDraw ?? 0);
          } else t = Math.min(CLIP.end, CLIP.release + (c.t - c.S) * 1.6);
        } else if (B.nock < BOW.nock) t = CLIP.from + ((CLIP.nock - CLIP.from) * B.nock) / BOW.nock;
        else t = CLIP.nock + (CLIP.peak - CLIP.nock) * (bow ? bow.drawOf(f) : 0);
        anim.upper.t = t / 60;
        anim.upper.rate = 0;
        st.upper = true;
      } else if (st.upper) {
        st.upper = false;
        if (anim.upper.clip && anim.upper.clip.name === SHOT_CLIP) anim.playUpper(null, { fade: 6 });
      }
    },
    /** Is the hero aiming / shooting the bow (the strafe gait, the hidden sword)? */
    active() {
      const a = f.act;
      return f.alive && hasBow(f) && ((f.bowAim && f.bowAim.on) || (a.kind === 'attack' && !!a.row && !!a.row.bow));
    },
    render(alpha) {
      const w = hero.weapons;
      const act = api.active();
      // R2: only HIDE the sword while aiming / shooting. player.js syncUse() sets its visibility every render just
      // before this (the put-away for a right-hand drink with a shield, the broken brittle sword); the old
      // `= !act` showed it again on top of the flask in the same hand.
      if (w && w.main && act) w.main.visible = false;
      if (!mesh || !bow) return;
      const { arrows, strings, tips, zero, M, Q, V, S, A, B, C, D, Z, Y } = mesh;
      // the flying / lying arrows
      let ti = 0;
      const pool = bow.pool;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.live && !p.landed) {
          arrows.setMatrixAt(i, zero);
          continue;
        }
        let x;
        let y;
        let z;
        if (p.live) {
          x = p.px + (p.x - p.px) * alpha;
          y = p.py + (p.y - p.py) * alpha;
          z = p.pz + (p.z - p.pz) * alpha;
          V.set(p.vx, p.vy, p.vz).normalize();
        } else {
          x = p.lx;
          y = p.ly;
          z = p.lz;
          V.set(p.dx, p.dy, p.dz).normalize();
        }
        Q.setFromUnitVectors(Z, V);
        // the position is the head's: the arrow's origin (its nock) trails it
        A.set(x - V.x * ARROW_LEN, y - V.y * ARROW_LEN, z - V.z * ARROW_LEN);
        S.set(1, 1, 1);
        M.compose(A, Q, S);
        arrows.setMatrixAt(i, M);
        if (p.fire && p.live) {
          M.makeTranslation(x, y, z);
          tips.setMatrixAt(ti++, M);
        }
      }
      // the string and the nocked arrow
      let si = 0;
      const nk = w?.bowMeta?.nocks;
      const bowObj = w?.bow;
      const k = mesh.n - 1;
      arrows.setMatrixAt(k, zero);
      if (bowObj && nk && hasBow(f) && bowObj.parent) {
        bowObj.updateWorldMatrix(true, false);
        A.set(nk[0][0], nk[0][1], nk[0][2]).applyMatrix4(bowObj.matrixWorld);
        B.set(nk[1][0], nk[1][1], nk[1][2]).applyMatrix4(bowObj.matrixWorld);
        C.copy(A).add(B).multiplyScalar(0.5);
        const Bm = f.bowAim;
        const a = f.act;
        const shooting = a.kind === 'attack' && a.row && a.row.bow;
        const c = shooting ? shotClock(a) : null; // (W-74: a volley's current arrow)
        const draw = shooting ? (c.t < c.S ? Math.max(a.bowDraw ?? 0, a.row.art ? Math.min(1, Math.max(0, c.t) / Math.max(1, c.S - 6)) : 0) : 0) : Bm && Bm.on && Bm.nock >= BOW.nock ? bow.drawOf(f) : 0;
        const hand = hero.character?.sockets?.get('weapon_r');
        if (hand && draw > 0) {
          hand.getWorldPosition(D);
          C.lerp(D, Math.min(1, 0.25 + draw * 0.75));
        }
        for (const [p, q] of [[A, C], [C, B]]) {
          V.subVectors(q, p);
          const len = V.length();
          Q.setFromUnitVectors(Y, V.normalize());
          S.set(1, Math.max(0.001, len), 1);
          M.compose(p, Q, S);
          strings.setMatrixAt(si++, M);
        }
        const nocked = (Bm && Bm.on && Bm.nock >= BOW.nock) || (shooting && c.t < c.S && c.t >= 0);
        if (nocked && f.quiver && (f.quiver.arrows > 0 || f.quiver.fire > 0)) {
          bowObj.getWorldPosition(D);
          V.subVectors(D, C).normalize();
          Q.setFromUnitVectors(Z, V);
          S.set(1, 1, 1);
          M.compose(C, Q, S);
          arrows.setMatrixAt(k, M);
          if (f.quiver.fireSel && f.quiver.fire > 0) {
            M.makeTranslation(C.x + V.x * (ARROW_LEN + 0.04), C.y + V.y * (ARROW_LEN + 0.04), C.z + V.z * (ARROW_LEN + 0.04));
            tips.setMatrixAt(ti++, M);
          }
        }
      }
      // the warm-up: every instance drawn tiny once (the programs compile behind the loading screen)
      if (mesh.warm > 0) {
        mesh.warm--;
        M.makeScale(0.001, 0.001, 0.001);
        for (let i = si; i < 2; i++) strings.setMatrixAt(i, M);
        tips.setMatrixAt(ti++, M);
        si = 2;
      }
      for (let i = si; i < 2; i++) strings.setMatrixAt(i, zero);
      for (let i = ti; i < mesh.n; i++) tips.setMatrixAt(i, zero);
      arrows.instanceMatrix.needsUpdate = true;
      strings.instanceMatrix.needsUpdate = true;
      tips.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const o of offs) o?.();
      if (mesh) {
        mesh.arrows.removeFromParent();
        mesh.strings.removeFromParent();
        mesh.tips.removeFromParent();
      }
    },
  };
  return api;
}

/** Merges geometries (position + normal) into one with a per-part vertex colour. */
function mergeColoured(T, parts, shades) {
  let n = 0;
  let ni = 0;
  const gs = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  gs.forEach((g, k) => {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, ni * 3);
    nrm.set(g.attributes.normal.array, ni * 3);
    for (let i = 0; i < c; i++) col.set(shades[k], (ni + i) * 3);
    ni += c;
  });
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  out.setAttribute('color', new T.BufferAttribute(col, 3));
  return out;
}
