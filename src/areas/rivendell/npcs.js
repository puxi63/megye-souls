// W-53: the people of the Rivendell hub and their services (TERV-2 7.1 #5, 8.1; TERV-2b 5.1):
//   - the figures: kit-shire's standing people as stand-ins (one mesh each, the kit-static program — no new shader),
//     their cloth tinted per person [értelmezés: until the hub's own figures]; Gandalf and Glóin from okt. 24. only;
//   - the talk ({interact} near one): the NPC card (≤ 3 lines, the text's story card) and the gifts once
//     (hub-rules.js talk: Elrond, Bilbo, Glorfindel, Glóin);
//   - the services, each a page-stack menu (src/ui/screens.js createMenu — the pause menu's look) the pad drives
//     through the intent (D-pad / stick, A choose, B back) and the keyboard through the menu's own keys:
//       the smith       +5 (SMITH_CAP), the infusions with the smithy's branches, the armour, the arts' levels for
//                       ancient work (TERV-2b 5.1 — not W-21d's art items), the Rider's hilt (→ the westernesse shard
//                       and the blade ward's source), the gift exchange (treasure → material)
//       the library     the lore cards, Gildor's song (TU-15's gate), the full respec (site `tv5`)
//       the yard        the parry practice (VO1: the dummy attacks, 3 good parries → the shirt, IJ-15's gate);
//                       W-74: after the trial the master's bow lesson — the double shot (TERV-2b 3.3 #14, TAN-11: 1
//                       tanulság, then II 2 / III 4 — he is the bow arts' master) and the bow art's choice (RT while
//                       aiming: the pin shot ↔ the double shot, either bow); the lore card when the menu closes
//       Glóin           the dwarf mail for treasure (W-60: the merchants take treasure)
//
//   createNpcs(ctx, o) → { step(frame, intent, consumed) → used, render(), menu, figures, open(id), talk(id), debug(),
//                          dispose() }
import * as THREE from 'three';
import { ARMOUR } from '../../data/armour.js';
import { INFUSION_IDS, INFUSIONS } from '../../data/infusions.js';
import { DOUBLE_SHOT_TEXT as DT, SKILL_TEXT, SMITH_TEXT as ST } from '../../data/strings.hu.js';
import { WEAPONS } from '../../data/weapons.js';
import { armourLevel, armourUpgradeInfo, upgradeArmour } from '../../progression/armour-upgrade.js';
import { ART_KEYS } from '../../progression/arts.js';
import { bindBowArts, bowArtIn, doubleShotInfo, learnDoubleShot, otherBowArt, setBowArt } from '../../progression/bow-arts.js'; // W-74
import { grantSource } from '../../progression/invocations.js';
import { cleanseHilt, exchange, exchangeInfo, infuse, infuseInfo, infusionOf, matHave, smithArt, smithArtInfo, upgradeInfo, upgradeWeapon } from '../../progression/smith.js';
import { createMenu } from '../../ui/screens.js';
import { CARDS, EXCHANGE, LINES, LORE, NPCS, TALK_R, YARD_RULE } from './data.js';
import { buyFromGloin, gloinSaleInfo, hearGildorSong, hubOf, present, talk, yardParry } from './hub-rules.js';

/** The Rivendell smith's place (smith.js `where`): the smithy, the whetstone's levels, the hearth as the fire. */
export const SMITHY = Object.freeze({ smithy: true, whetstone: true, fire: 'TV-5' });
const MATS = ['smithIron', 'orcIron', 'leather', 'ancientWork', 'westernShard'];
const REASON = Object.freeze({
  ...ST.reasons,
  cap: 'A +6-hoz törp acél kell (Mória mélyén) — később.',
  noWhetstone: 'Köszörűkő kell.',
  lore: 'Nincs elég tanulság.',
  campaign: 'Ez csak a kampányban megy.',
  treasure: 'Nincs elég kincsed.',
  absent: 'Glóin még nem érkezett meg.',
  hilt: 'Nincs nálad a Lovas törött markolata.',
});
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const artName = (k) => cap(SKILL_TEXT.names?.[k] || k);
const costText = (cost) => cost.map(([id, n]) => `${n} ${ST.mats[id] || id}`).join(' + ');

export function createNpcs(ctx, o) {
  const { scene, kit, hero, campaign, text, mapGround, toWorld, yawOfHeading, actors } = o;
  const state = campaign.state;
  const hf = hero.fighter;
  const H = hubOf(state);
  const save = () => campaign.prog.save();
  const toast = (m, frames = 300) => text.show('toast', m, { frames });
  const distTo = (p) => Math.hypot(hero.actor.x - p[0], -hero.actor.z - p[1]);
  const R = { prompt: null, openedAt: -1, rep: 0, held: 0, practice: null, frame: 0, loreCard: false };
  const stats = { talks: 0, cards: 0, services: 0, parries: 0, built: 0 };

  // --- the figures (a kit piece as its own mesh, tinted) ------------------------------------------------------------
  const SKIN = (r, g, b) => r > 0.5 && r > g * 1.12 && g > b * 1.02;
  function figure(npc) {
    for (const k of kit.kits.values()) {
      const p = k.pieces.get(npc.kit);
      if (!p) continue;
      const L = p.lods[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
      const col = new Float32Array(L.col);
      if (npc.tint) {
        const t = new THREE.Color(npc.tint.color);
        for (let i = 0; i < col.length; i += 3) {
          const r = col[i], gg = col[i + 1], b = col[i + 2];
          if (SKIN(r, gg, b)) continue;
          const lum = 0.45 + 0.9 * (0.3 * r + 0.55 * gg + 0.15 * b);
          col[i] = r + (t.r * lum - r) * npc.tint.k;
          col[i + 1] = gg + (t.g * lum - gg) * npc.tint.k;
          col[i + 2] = b + (t.b * lum - b) * npc.tint.k;
        }
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aGlow', new THREE.BufferAttribute(L.glow, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, kit.materials.static);
      m.name = `rv-npc-${npc.id}`;
      m.castShadow = true;
      m.receiveShadow = true;
      const w = toWorld(...npc.at);
      const y = npc.h ?? mapGround(...npc.at);
      m.position.set(w.X, y - 0.02, w.Z);
      m.rotation.set(0, yawOfHeading(npc.heading), 0, 'YXZ');
      m.scale.setScalar(npc.scale || 1);
      m.updateMatrixWorld();
      m.matrixAutoUpdate = false;
      scene.add(m);
      stats.built++;
      return m;
    }
    console.warn(`rivendell: no figure piece ${npc.kit}`);
    return null;
  }
  const figures = new Map(NPCS.map((n) => [n.id, figure(n)]));
  function syncPresence() {
    for (const n of NPCS) {
      const m = figures.get(n.id);
      if (m) m.visible = present(n, H);
    }
  }
  syncPresence();

  // --- the card of a talk -------------------------------------------------------------------------------------------
  function showCard(key) {
    const c = CARDS[key];
    if (!c) return;
    H.seen[key] = true;
    stats.cards++;
    text.story(c.title, c.lines.join('\n'));
  }
  function doTalk(id) {
    const r = talk(state, id, { road: state.world.rivendellRoad || null });
    if (!r.card) return r;
    stats.talks++;
    showCard(r.card);
    if (r.changed) {
      campaign.applyHero?.(false);
      campaign.bindInv?.(false);
      save();
    }
    if (r.lines.length) setTimeout(() => toast(r.lines.join('\n'), 420), ctx.qa ? 0 : 900);
    ctx.bus.emit('hub:talk', { id, lines: r.lines.length });
    if (id === 'elrond' && r.lines.length) ctx.bus.emit('hub:ringSlot', { slots: state.equip?.ringSlots | 0 }); // W-62 hook
    return r;
  }

  // --- the service menus ----------------------------------------------------------------------------------------------
  const menu = createMenu({ doc: document, id: 'rv-service', wide: true, onClose: () => closed() });
  function closed() {
    if (hf) hf.controlLock = false;
    ctx.bus.emit('hub:serviceClose', {});
    // W-74: the double shot's lore card after the lesson (the menu first, then the master's words)
    if (R.loreCard) {
      R.loreCard = false;
      text.story(DT.loreTitle, DT.lore.join('\n'));
    }
  }
  const say = (t) => menu.say(t || '');
  const after = (r, ok, msg) => {
    if (r.ok) {
      campaign.applyHero?.(false);
      save();
      say(ok);
    } else say(REASON[r.reason] || msg || '');
  };
  const matsLine = () => `Anyag: ${MATS.map((id) => `${ST.mats[id]} ${matHave(state, id)}`).join(' · ')} · kincs ${state.treasure} · tanulság ${state.roguelite?.lore | 0}`;
  const weaponIds = () => state.owned.filter((id) => WEAPONS[id] && !['torch', 'shield', 'staff'].includes(WEAPONS[id].class));

  function smithPages() {
    const upgradePage = () => ({
      id: 'rv-smith-up', title: 'Fegyverfejlesztés', sub: 'A kovács +5-ig erősít (4 ősi kovácsmunka).', info: () => [matsLine()],
      rows: () => weaponIds().map((id) => {
        const u = upgradeInfo(state, id, SMITHY);
        const lv = state.upgrades?.[id] ?? 0;
        return {
          label: WEAPONS[id].hu,
          value: u.next ? `+${lv} → +${u.next} · ${u.n} ${ST.mats[u.item] || u.item}` : `+${lv}`,
          disabled: !u.ok,
          hint: REASON[u.reason] || '',
          ok: () => {
            const r = upgradeWeapon(state, id, SMITHY);
            after(r, `${WEAPONS[id].hu}: +${r.level}`);
            if (r.ok) ctx.bus.emit('progression:upgrade', { id, level: r.level, smithy: true });
            if (r.ok && r.level === 5) ctx.bus.emit('hub:smithPlus5', { id }); // W-62 hook
          },
        };
      }),
    });
    const branchPage = (id) => ({
      id: `rv-smith-inf-${id}`, title: ST.infuseTitle(WEAPONS[id].hu), info: () => [ST.current(infusionOf(state, id) ? INFUSIONS[infusionOf(state, id)].hu : ST.none), matsLine()],
      rows: () => INFUSION_IDS.map((b) => {
        const I = INFUSIONS[b];
        const u = infuseInfo(state, id, b, SMITHY);
        return {
          label: I.hu, value: `${costText(I.cost)} · ${ST.places[I.where]}`, desc: ST.fx[b], disabled: !u.ok, hint: REASON[u.reason] || '',
          ok: () => {
            const r = infuse(state, id, b, SMITHY);
            after(r, ST.done(WEAPONS[id].hu, I.hu));
            if (r.ok) ctx.bus.emit('progression:infuse', { id, branch: b, smithy: true });
          },
        };
      }),
    });
    const infusePage = () => ({
      id: 'rv-smith-inf', title: ST.infuseRow, info: () => [ST.info, matsLine()],
      rows: () => weaponIds().map((id) => ({ label: WEAPONS[id].hu, value: `+${state.upgrades?.[id] ?? 0} · ${infusionOf(state, id) ? INFUSIONS[infusionOf(state, id)].hu : ST.none}`, ok: () => menu.push(branchPage(id)) })),
    });
    const armourPage = () => ({
      id: 'rv-smith-arm', title: ST.armourRow, info: () => [matsLine()],
      rows: () => state.owned.filter((id) => ARMOUR[id]).map((id) => {
        const u = armourUpgradeInfo(state, id, SMITHY);
        const lv = armourLevel(state, id);
        return {
          label: ARMOUR[id].hu, value: u.next ? `+${lv} → +${u.next} · ${costText(u.cost)}` : `+${lv}`, disabled: !u.ok, hint: REASON[u.reason] || '',
          ok: () => after(upgradeArmour(state, id, SMITHY), ST.armourDone(ARMOUR[id].hu, armourLevel(state, id))),
        };
      }),
    });
    const artPage = () => ({
      id: 'rv-smith-art', title: 'Fegyver-képességek csiszolása', sub: 'II. szint: 1 ősi kovácsmunka · III. szint: 2 ősi kovácsmunka + 2 tanulság (a kovács a mester).', info: () => [matsLine()],
      rows: () => ART_KEYS.map((key) => {
        const u = smithArtInfo(state, key, SMITHY);
        return {
          label: artName(key),
          value: u.next ? `${['', 'I', 'II', 'III'][u.level]} → ${['', 'I', 'II', 'III'][u.next]} · ${u.cost.ancientWork} ősi${u.cost.lore ? ` + ${u.cost.lore} tanulság` : ''}` : 'III',
          disabled: !u.ok, hint: REASON[u.reason] || '',
          ok: () => {
            const r = smithArt(state, key, SMITHY);
            after(r, `${artName(key)}: ${['', 'I', 'II', 'III'][r.level] || ''}. szint`);
            if (r.ok) ctx.bus.emit('progression:art', { key, level: r.level, smithy: true });
          },
        };
      }),
    });
    const exchangePage = () => ({
      id: 'rv-smith-ex', title: 'Ajándék-csere', sub: 'A tündék nem kereskednek: a kincsedet a kovács anyagra váltja.', info: () => [matsLine()],
      rows: () => EXCHANGE.map((e) => {
        const u = exchangeInfo(state, e.id, e.price, SMITHY);
        return {
          label: cap(ST.mats[e.id]), value: `${e.price} kincs`, disabled: !u.ok, hint: REASON[u.reason] || '',
          ok: () => {
            const r = exchange(state, e.id, e.price, SMITHY);
            if (r.ok) H.exchanged = (H.exchanged | 0) + 1;
            after(r, `+1 ${ST.mats[e.id]}`);
          },
        };
      }),
    });
    return {
      id: 'rv-smith', title: 'A völgyzugolyi kovács', sub: 'Kovácsműhely a patak mellett', info: () => [matsLine()],
      rows: () => [
        { label: 'Fegyverfejlesztés', value: '+5-ig', ok: () => menu.push(upgradePage()) },
        { label: ST.infuseRow, value: 'tünde-élezés, nyugathoni', ok: () => menu.push(infusePage()) },
        { label: ST.armourRow, value: '+3-ig', ok: () => menu.push(armourPage()) },
        { label: 'Fegyver-képességek csiszolása', value: 'ősi kovácsmunkáért', ok: () => menu.push(artPage()) },
        {
          label: 'A Lovas törött markolata', value: `→ 1 ${ST.mats.westernShard}`, disabled: !((state.items?.riderHilt ?? 0) > 0), hint: REASON.hilt,
          desc: 'A kovács megtisztítja a Lovas markolatát: nyugathoni acélszilánk lesz belőle, és megmutatja a penge-bűvölet fohászát.',
          ok: () => {
            const r = cleanseHilt(state, SMITHY);
            if (r.ok) {
              grantSource(state, 'invBladeWard'); // (TERV-2b 3.5 #28: its source — the hilt at the Rivendell smith)
              campaign.bindInv?.(false);
            }
            after(r, `+1 ${ST.mats.westernShard} · a penge-bűvölet fohásza megnyílt`);
          },
        },
        { label: 'Ajándék-csere', value: 'kincs → anyag', ok: () => menu.push(exchangePage()) },
        { label: 'Búcsú', value: '', ok: () => menu.close() },
      ],
    };
  }
  function libraryPage() {
    return {
      id: 'rv-library', title: 'A könyvtár', sub: 'Leírások, dalok, a tehetségek újrarendezése', info: () => [`Tapasztalat ${state.xp} · tehetségek ${state.talents?.length | 0}`],
      rows: () => [
        ...LORE.map((L) => ({ label: L.title, value: H.seen[`lore-${L.id}`] ? 'olvasva' : '', ok: () => {
          H.seen[`lore-${L.id}`] = true;
          save();
          menu.close();
          text.story(L.title, L.lines.join('\n'));
        } })),
        { label: 'Gildor dala', value: state.world.flags?.rivendellGildorSong ? 'hallottad' : '', ok: () => {
          if (hearGildorSong(state)) {
            campaign.applyHero?.(false);
            save();
            say(LINES.gildorSong);
          } else say('A dal már a tiéd.');
        } },
        { label: 'Tehetségek újrarendezése', value: 'a könyvtár őrénél', desc: 'Az első teljes átrendezés ingyenes, utána szint × 40 tapasztalat.', ok: () => {
          const r = campaign.talents?.respec?.('tv5');
          if (r?.ok) say(LINES.libraryRespec);
          else say(r?.reason === 'empty' ? 'Nincs mit átrendezni.' : r?.reason === 'xp' ? 'Nincs elég tapasztalatod.' : 'Most nem lehet.');
        } },
        { label: 'Búcsú', value: '', ok: () => menu.close() },
      ],
    };
  }
  function yardPage() {
    return {
      id: 'rv-yard', title: 'A gyakorlóudvar', sub: 'A tünde-mester a hárítást és az íjat tanítja', info: () => [H.yard.done ? 'A mester elégedett veled.' : `Jó hárítások: ${H.yard.parries | 0} / ${YARD_RULE.parries}`],
      rows: () => [
        { label: R.practice ? 'A gyakorlás vége' : 'Hárítás-gyakorlat', value: R.practice ? 'fut' : 'a bábu támad', ok: () => {
          menu.close();
          if (R.practice) stopPractice();
          else startPractice();
        } },
        ...bowLessonRows(),
        { label: 'Búcsú', value: '', ok: () => menu.close() },
      ],
    };
  }
  /** W-74: the master's bow lesson (the double shot I → III) and the bow art's choice (once learnt). */
  function bowLessonRows() {
    const i = doubleShotInfo(state);
    const lv = DT.levels;
    const rows = [{
      label: DT.lesson,
      value: i.reason === 'max' ? DT.top : !i.learnt ? DT.lessonValue(i.cost) : DT.levelValue(lv[i.level], lv[i.next], i.cost),
      disabled: !i.ok,
      hint: DT.reasons[i.reason] || '',
      desc: `${DT.steps.join(' · ')} · ${DT.swarm}`,
      ok: () => {
        const r = learnDoubleShot(state);
        if (r.ok) bindBowArts(hf, state); // (the campaign's applyHero does not bind the art levels: the hero gets it here)
        after(r, r.first ? DT.learnt : DT.raised(r.level), DT.reasons[r.reason]);
        if (!r.ok) return;
        if (r.first) R.loreCard = true;
        ctx.bus.emit('hub:doubleShot', { level: r.level, first: r.first }); // (the hub's hint)
        ctx.bus.emit('progression:art', { key: 'artDoubleShot', level: r.level, master: 'elfMaster' });
      },
    }];
    if (i.learnt) {
      const cur = bowArtIn(state);
      rows.push({
        label: DT.artRow,
        value: artName(cur),
        desc: DT.desc[otherBowArt(state)],
        ok: () => {
          const r = setBowArt(state, otherBowArt(state));
          if (r.ok) bindBowArts(hf, state);
          after(r, DT.chosen(artName(bowArtIn(state))), DT.reasons[r.reason]);
        },
      });
    }
    return rows;
  }
  function gloinPage() {
    return {
      id: 'rv-gloin', title: 'Glóin', sub: 'Törp láncing kincsért', info: () => [`Kincs ${state.treasure}`],
      rows: () => {
        const u = gloinSaleInfo(state);
        return [
          { label: ARMOUR['dwarf-mail']?.hu || 'törp láncing', value: `${u.price} kincs`, disabled: !u.ok, hint: u.reason === 'owned' ? REASON.owned : REASON[u.reason] || '', ok: () => after(buyFromGloin(state), LINES.gloinSold) },
          { label: 'Búcsú', value: '', ok: () => menu.close() },
        ];
      },
    };
  }
  function openService(page) {
    stats.services++;
    if (hf) hf.controlLock = true;
    ctx.input?.releasePointerLock?.();
    R.openedAt = R.frame;
    R.rep = 0;
    text.hide('story'); // (the card of the first visit does not stay under the menu)
    menu.open(page);
    ctx.bus.emit('hub:service', { id: page.id });
  }

  // --- the yard's parry practice (VO1): one dummy in the attack mode before the master ------------------------------
  async function startPractice() {
    if (R.practice) return;
    const w = toWorld(...YARD_RULE.dummyAt);
    R.practice = { e: null, frame: R.frame };
    try {
      const e = await actors.spawnEnemy('dummy', { x: w.X, z: w.Z, yaw: yawOfHeading(YARD_RULE.dummyHeading), mode: 'attack' });
      if (R.practice) R.practice.e = e;
      else actors.despawn(e);
    } catch (err) {
      console.warn('rivendell: the practice dummy was not spawned', err);
      R.practice = null;
      return;
    }
    toast(LINES.parryStart, 300);
  }
  function stopPractice() {
    const P = R.practice;
    R.practice = null;
    if (P?.e && actors.enemies.includes(P.e)) actors.despawn(P.e);
  }
  const offParry = ctx.bus.on('combat:parry', (e) => {
    if (!R.practice || e.id !== hf.id) return;
    stats.parries++;
    const r = yardParry(state);
    save();
    if (r.reward.length) {
      campaign.applyHero?.(false);
      toast(r.reward.join('\n'), 420);
      stopPractice();
    } else if (!r.done) toast(LINES.parryGood(r.n, YARD_RULE.parries), 160);
  });

  // --- the interactions -------------------------------------------------------------------------------------------------
  const SERVICE = { smith: () => smithPages(), library: () => libraryPage(), yard: () => yardPage() };
  function nearest() {
    let best = null;
    let bd = TALK_R;
    for (const n of NPCS) {
      if (!present(n, H)) continue;
      const d = distTo(n.at);
      if (d > bd) continue;
      if (n.h != null && Math.abs(hero.actor.y - n.h) > 1.8) continue;
      bd = d;
      best = n;
    }
    return best;
  }
  const promptOf = (n) => (n.service ? LINES.service(n.service === 'smith' ? 'A kovács' : n.service === 'library' ? 'A könyvtár' : 'A gyakorlóudvar') : LINES.talk(n.hu));
  function showPrompt(n) {
    const want = n ? promptOf(n) : null;
    if (want === R.prompt) return;
    if (want) text.show('hint', want);
    else if (R.prompt && text.slots?.hint?.text === R.prompt) text.hide('hint');
    R.prompt = want;
  }
  function use(n) {
    if (n.service) {
      // the first visit shows the card, later ones the menu (the card stays in the hub's `seen`)
      if (!H.talked[n.id]) {
        H.talked[n.id] = 1;
        showCard(n.card);
        save();
        return;
      }
      H.talked[n.id] = (H.talked[n.id] | 0) + 1;
      openService(SERVICE[n.service]());
      return;
    }
    if (n.id === 'gloin' && H.gifts.gloin) {
      openService(gloinPage());
      return;
    }
    doTalk(n.id);
  }

  function stepMenu(it, frame) {
    if (!it || frame <= R.openedAt + 1) return;
    // the pad: the intent (the stick / D-pad, A choose, B back); the keyboard: the menu's own keys (screens.js)
    if (it.device !== 'pad') return;
    if (it.family && menu.family !== it.family) menu.family = it.family; // (the pad's glyphs in the hint row)
    const B = it.btn || null;
    const dpY = B ? (B.throwStone?.down ? 1 : B.itemNext?.down || B.stealthArtHold?.down ? -1 : 0) : 0;
    const y = Math.abs(it.move.y) > 0.6 ? it.move.y : dpY;
    const dir = y > 0.6 ? -1 : y < -0.6 ? 1 : 0;
    if (dir !== R.rep) {
      R.rep = dir;
      R.held = 0;
      if (dir) menu.nav(dir);
    } else if (dir) {
      R.held++;
      if (R.held > 18 && R.held % 6 === 0) menu.nav(dir);
    }
    if (it.cmd.jump || it.cmd.interact) menu.ok();
    else if (it.cmd.roll || it.cmd.pause) menu.back();
  }

  const api = {
    figures,
    menu,
    stats,
    R,
    talk: (id) => doTalk(id),
    open(id) {
      const n = NPCS.find((x) => x.id === id);
      if (n) use(n);
    },
    openService: (k) => openService(k === 'gloin' ? gloinPage() : SERVICE[k]()),
    startPractice,
    stopPractice,
    syncPresence,
    /** The frame step: the menu (while open it consumes the intent), the prompt, the talk. Returns true when used. */
    step(frame, intent, consumed) {
      R.frame = frame;
      if (menu.isOpen) {
        stepMenu(intent, frame);
        return true;
      }
      if (R.practice && frame - R.practice.frame > 600 && distTo(YARD_RULE.dummyAt) > 18) stopPractice();
      const n = consumed || !hf.alive ? null : nearest();
      showPrompt(n);
      if (n && intent?.cmd?.interact) {
        showPrompt(null);
        use(n);
        return true;
      }
      return false;
    },
    debug: () => ({ prompt: R.prompt, menu: menu.isOpen ? menu.page : null, rows: menu.isOpen ? menu.rows.map((r) => r.label) : [], practice: !!R.practice, day: H.day, present: NPCS.filter((n) => present(n, H)).map((n) => n.id), stats: { ...stats } }),
    dispose() {
      offParry();
      stopPractice();
      menu.dispose();
      for (const m of figures.values()) {
        if (!m) continue;
        scene.remove(m);
        m.geometry.dispose();
      }
    },
  };
  return api;
}
