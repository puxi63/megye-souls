// W-54 (NOTES-W54-volgyzugoly-hang.md): the Rivendell part of the sound director (src/audio/director.js owns it):
//   - the zones of the road to Rivendell (window.__road: src/areas/rivendell-road/audio-zones.js) and of the hub
//     (window.__hub: src/areas/rivendell/audio-zones.js), loaded by a dynamic import on those pages only — the same
//     zone layer as the Shire's (music bed, ambience loops / spots / calls, the W-23 wind's level)
//   - "Az ár" (TERV-2 10.4; 'flood:cue' of src/areas/rivendell-road/flood.js): the set-piece music (the 'flood' boss
//     score), the rumble 4 s ahead, the white wall of water and the foam horses' hoof-like slaps along the river, the
//     silence after, the victory sting, a far elven horn
//   - the new enemies' sounds, from their bus cues (none of them plays a sound of its own for these): the stone troll
//     (W-51a 'troll:cue', its voice on 'brigand:cue', its hurt grunts on 'combat:hit'), the wargs' deeper layer (W-51b
//     'warg:cue' / 'wolf:cue'), the orc horn and the chief's shield (W-51c 'orc:horn', 'mini:cue'), the burning tree
//     (W-51c 'tree:fire'), the wolf-riders (W-51d 'wolfrider:cue'), the crebain (W-51d 'crebain:cue'), the ferry Rider's
//     mist ring and black breath (W-43b 'boss:cue', the phase-2 state read from its brain)
// Every sound comes from the Rivendell bank (assets/audio/sfx/rivendell, loaded on first use) or a bank the page
// already has (the common bank: hit_shield, crow_flap, swoosh, land; the orcs' bank: their shouts). Nothing here
// changes the game state; QA reads `riv` (src/audio/director.js `dir.riv`).
import { RIV_BANK, createSfx } from './sfx.js';

/** troll:cue → [bank id, dB, delay s] (TERV-2 11.1: "mély morgás-beszéd, csont-ropogás, föld-dübörgés"). */
export const TROLL_CUES = Object.freeze({
  kneeHit: [['troll_hurt', 0]],
  kneel: [['troll_thump', 0, 0.15], ['troll_hurt', -2]],
  buckle: [['troll_thump', 0, 0.1]],
  stagger: [['troll_hurt', -2]],
  sack: [['troll_grumble', 0]],
  sackDropped: [['troll_thump', -3]],
  fling: [['troll_whoosh', 0], ['troll_roar', -6]],
  lift: [['troll_grumble', -2]],
  uproot: [['branch_crack', -2], ['troll_grumble', -4]],
  throw: [['troll_whoosh', 0]],
  rockLand: [['rock_land', 0]],
  collapse: [['rock_land', 2], ['troll_thump', 0, 0.2]],
  ring: [['troll_thump', -2]],
  trunkBroken: [['branch_crack', 0]],
  petrified: [['troll_petrify', 0]],
  dawn: [['troll_grumble', 0]],
  panic: [['troll_roar', -2]],
  rage: [['troll_roar', 0]],
  rush: [['troll_thump', -2], ['troll_grumble', -3, 0.2]],
  stab: [['troll_crunch', 0]],
});
/** The troll's voice cues of its brigand brain ('brigand:cue'; src/actors/ai/troll.js no longer plays br_roar for them). */
export const TROLL_VOICE = Object.freeze({ signal: [['troll_roar', -2]], shout: [['troll_roar', 0]], death: [['troll_roar', -3], ['troll_thump', 2, 0.6]] });
/** warg:cue (W-51b) → the deep layer. */
export const WARG_CUES = Object.freeze({ howl: [['warg_howl', 0]], hold: [['warg_growl', 0]], drag: [['warg_growl', -2]], charge: [['warg_growl', -2]], dragSignal: [['warg_growl', -1]], fireJump: [['warg_growl', -4]], buff: [['warg_howl', -4]] });
/** wolf:cue from a warg (the wolf AI plays the wolf bank): a deeper growl under it. */
export const WARG_UNDER = Object.freeze({ snarl: -4, growl: -6, bite: -4, feint: -8 });
/** The foam horses' hooves (TERV-2 10.4 "lópata-szerű ritmikus hab-csapások"): a slap triplet every `every` s per horse. */
export const SLAP = Object.freeze({ every: 0.52, within: 70, triplet: [[0, 0], [0.11, -3], [0.24, -1]] });
/** After the flood: the silence (s), the sting's delay, the far horn's delay (s after the win). */
export const AFTER = Object.freeze({ silence: 5, sting: 0.4, horn: 7 });

export function createRivendellAudio(ctx, { sfx, audio, music, amb, state, on, rnd, fighterById, heroF }) {
  const riv = {
    checked: false,
    kind: null, // 'road' | 'hub'
    mod: null,
    road: null, // the road's data module (bruinenX, FLOOD) — the road only
    zone: '',
    spec: null,
    switches: 0,
    flood: { mode: 'idle', at: -1, warnAt: -1, winAt: -1, branch: null, slaps: 0, hornDone: true, stingDone: true },
    trees: new Map(), // burning tree id → { x, z, next }
    breathAt: 0,
    unseen: false,
    stats: { cues: 0, troll: 0, warg: 0, orc: 0, tree: 0, crebain: 0, wolfrider: 0, flood: 0, ferry: 0, slaps: 0 },
    maxTickMs: 0,
    bank: null,
  };
  function bank() {
    if (!riv.bank) riv.bank = createSfx(ctx, { url: RIV_BANK, seed: 0x54a11e });
    return riv.bank;
  }
  const play = (id, x, y, z, db = 0, rate = 1, delay = 0) => {
    bank().play(id, x, y, z, db, rate, delay);
    riv.stats.cues++;
  };
  const playList = (list, x, y, z, db = 0) => {
    for (const [id, g, d] of list) play(id, x, y, z, db + (g || 0), 1, d || 0);
  };
  const defId = (id) => fighterById(id)?.owner?.def?.id || '';
  const isTroll = (id) => /troll/.test(defId(id));
  const isWarg = (id) => /^warg/.test(defId(id));

  // ------------------------------------------------------------------------------------------- the enemies
  on('troll:cue', (e) => {
    const L = e && TROLL_CUES[e.cue];
    if (!L) return;
    playList(L, e.x, e.y ?? state.hy + 1.5, e.z);
    riv.stats.troll++;
  });
  on('brigand:cue', (e) => {
    const L = e && TROLL_VOICE[e.cue];
    if (!L || !isTroll(e.id)) return;
    playList(L, e.x, e.y, e.z);
    riv.stats.troll++;
  });
  const trollHurtAt = new WeakMap();
  on('combat:hit', (e) => {
    const v = e?.victim;
    if (!v || !/troll/.test(v.owner?.def?.id || '') || e.lethal || e.guard || !(e.damage > 0)) return;
    const now = performance.now();
    if (now - (trollHurtAt.get(v) ?? -1e9) < 900) return;
    if (!(e.poiseBroken || e.stanceBreak) && rnd() >= 0.4) return;
    trollHurtAt.set(v, now);
    play('troll_hurt', v.actor.x, v.actor.y + (v.height ?? 4) * 0.85, v.actor.z, -2);
    riv.stats.troll++;
  });
  on('warg:cue', (e) => {
    const L = e && WARG_CUES[e.cue];
    if (!L) return;
    playList(L, e.x, e.y, e.z);
    riv.stats.warg++;
  });
  on('wolf:cue', (e) => {
    const g = e && WARG_UNDER[e.cue];
    if (g === undefined || !isWarg(e.id)) return;
    play('warg_growl', e.x, e.y, e.z, g);
    riv.stats.warg++;
  });
  on('orc:horn', (e) => {
    if (e?.phase !== 'blow') return;
    play('orc_horn', e.x, state.hy + 1.8, e.z);
    riv.stats.orc++;
  });
  on('mini:cue', (e) => {
    if (!e) return;
    if (e.cue === 'horn') {
      play('orc_horn', e.x, (e.y ?? state.hy) + 1.8, e.z, 2);
      riv.stats.orc++;
    } else if (e.cue === 'shieldDrop') {
      sfx.play('hit_shield', e.x, (e.y ?? state.hy) + 0.4, e.z, 0, 0.8);
      sfx.play('land', e.x, (e.y ?? state.hy) + 0.1, e.z, -2, 1, 0.12);
      riv.stats.orc++;
    }
  });
  on('tree:fire', (e) => {
    if (!e) return;
    const y = state.hy + 3;
    if (e.phase === 'ignite') {
      play('tree_ignite', e.x, y, e.z);
      riv.trees.set(e.id, { x: e.x, z: e.z, next: performance.now() + 2600 });
    } else if (e.phase === 'out') riv.trees.delete(e.id);
    else if (e.phase === 'mark') sfx.play('creak', e.x, y + 3, e.z, 0, 0.7);
    else if (e.phase === 'branch') play('branch_crack', e.x, y, e.z);
    riv.stats.tree++;
  });
  on('crebain:cue', (e) => {
    if (!e) return;
    const y = state.hy + 7;
    if (e.cue === 'caw') {
      const n = 1 + Math.min(2, e.value | 0);
      for (let i = 0; i < n; i++) play('crebain_caw', e.x + (rnd() - 0.5) * 6, y + i, e.z + (rnd() - 0.5) * 6, -i * 2, 1, i * (0.3 + rnd() * 0.35));
    } else if (e.cue === 'scatter') {
      sfx.play('crow_flap', e.x, y, e.z);
      sfx.play('crow_flap', e.x + 1, y + 1, e.z - 1, -3, 1, 0.15);
      for (let i = 0; i < 3; i++) play('crebain_caw', e.x + (rnd() - 0.5) * 8, y + 2 + i, e.z + (rnd() - 0.5) * 8, -2 - i * 2, 1, 0.1 + i * 0.35);
    } else return;
    riv.stats.crebain++;
  });
  on('wolfrider:cue', (e) => {
    if (!e) return;
    const q = fighterById(e.id);
    const x = e.x ?? q?.actor.x;
    const z = e.z ?? q?.actor.z;
    if (x === undefined) return;
    const y = (q?.actor.y ?? state.hy) + 1.6;
    const orc = ctx.orcSfx;
    switch (e.cue) {
      case 'lance':
        orc?.play?.('orc_shout', x, y, z, -2);
        sfx.play('swoosh_heavy', x, y, z, 0, 0.9, 0.1);
        break;
      case 'bite':
      case 'mounted':
        play('warg_growl', x, y - 0.8, z, e.cue === 'mounted' ? -6 : -2);
        break;
      case 'pass':
        sfx.play('swoosh_big', x, y, z, -4, 0.85);
        break;
      case 'knockOff':
      case 'riderKilled':
        orc?.play?.(e.cue === 'riderKilled' ? 'orc_death' : 'orc_hurt', x, y, z);
        sfx.play('land', x, y - 1.4, z, 0, 1, 0.25);
        break;
      case 'jumpOff':
        sfx.play('land', x, y - 1.4, z, -2, 1, 0.2);
        break;
      default:
        return;
    }
    riv.stats.wolfrider++;
  });
  // W-43b the ferry Rider (on the Shire page): the mist (#6 blind, #10 the ring) and its music, the black breath
  on('boss:cue', (e) => {
    if (!e || !/^rider-boss/.test(defId(e.id))) return;
    if (e.cue === 'blind' || e.cue === 'ring' || e.cue === 'ringOut' || e.cue === 'vanish') {
      play('mist_whoosh', e.x, (e.y ?? state.hy) + 1.5, e.z, e.cue === 'ringOut' ? 0 : -2);
      riv.stats.ferry++;
    }
  });

  // ------------------------------------------------------------------------------------------- "Az ár"
  const F = riv.flood;
  on('flood:cue', (e) => {
    if (!e) return;
    const now = performance.now();
    if (e.cue === 'start') {
      F.mode = 'fight';
      F.at = now;
    } else if (e.cue === 'warn') {
      F.mode = 'warn';
      F.warnAt = now;
      play('flood_rumble', undefined, 0, 0, 0);
      if (music.bossPhase !== undefined) music.bossPhase = 2; // the water is the sound now (BOSS_SCORES.flood 2 = none)
    } else if (e.cue === 'flood') {
      F.mode = 'flood';
      F.at = now;
      F.slaps = 0;
      F.next = [];
      if (music.bossPhase !== undefined) music.bossPhase = 2;
    } else if (e.cue === 'swept') {
      // the Rider taken by the water (at the band's edge, level with the hero)
      const q = fighterById(e.rider) || null;
      if (q) play('foam_slap', q.actor.x, q.actor.y + 0.5, q.actor.z, 3);
      else if (riv.road) play('foam_slap', riv.road.SHOAL.riderBand, riv.road.BRUINEN.level + 1, state.hz, 3);
    } else if (e.cue === 'win') {
      F.mode = 'done';
      F.winAt = now;
      F.branch = e.branch || null;
      F.stingDone = false;
      F.hornDone = false;
    } else return;
    riv.stats.flood++;
  });
  on('boss:bar', (e) => {
    // a try that ends without the win (the hero fell): the set-piece is idle again
    if (e?.op === 'hide' && e.id === 'flood' && F.mode !== 'done') F.mode = 'idle';
  });
  function stepFlood(now) {
    if (F.mode === 'done') {
      const t = (now - F.winAt) / 1000;
      if (!F.stingDone && t >= AFTER.sting) {
        F.stingDone = true;
        play(F.branch === 'survive' ? 'sting_survive' : 'sting_water', undefined, 0, 0);
      }
      if (!F.hornDone && t >= AFTER.horn) {
        F.hornDone = true;
        play('elf_horn', undefined, 0, 0);
      }
      return;
    }
    if (F.mode !== 'flood' || !riv.road) return;
    // the foam horses (flood.js: 6 white horses down the river at FLOOD.foam.speed, their delays): each gallops past
    const t = (now - F.at) / 1000;
    const FO = riv.road.FLOOD.foam;
    const hx = state.hx;
    const hy = -state.hz;
    for (let i = 0; i < FO.n; i++) {
      const delay = (i % 3) * 0.55 + Math.floor(i / 3) * 1.4;
      const tt = t - delay;
      const y = FO.from - (tt + 4) * FO.speed;
      if (tt <= -4 || y <= FO.to) continue;
      const lane = ((i % 3) - 1) * FO.lane * 1.6;
      const x = riv.road.bruinenX(y) + lane;
      if (Math.hypot(x - hx, y - hy) > SLAP.within) continue;
      const k = Math.floor(tt / SLAP.every);
      if ((F.next[i] ?? -1) >= k) continue;
      F.next[i] = k;
      for (const [d, g] of SLAP.triplet) play('foam_slap', x, riv.road.BRUINEN.level + 0.5, -y, g - 2, 1, d);
      F.slaps++;
      riv.stats.slaps++;
    }
  }

  // ------------------------------------------------------------------------------------------- the zones
  function check(frame) {
    const forced = ctx.params?.get?.('rivaudio');
    const kind = typeof window === 'undefined' ? null : window.__road || forced === 'road' ? 'road' : window.__hub || forced === 'hub' ? 'hub' : null;
    if (!kind) {
      if (frame > 900) riv.checked = true;
      return;
    }
    riv.checked = true;
    riv.kind = kind;
    const mods = kind === 'road' ? Promise.all([import('../areas/rivendell-road/audio-zones.js'), import('../areas/rivendell-road/data.js')]) : Promise.all([import('../areas/rivendell/audio-zones.js')]);
    mods
      .then(([m, d]) => {
        riv.mod = m;
        if (d) riv.road = d;
        bank();
      })
      .catch((err) => console.warn('audio: the Rivendell zones did not load', err));
  }
  const spotsOut = [];
  const spotsAsked = new Set(); // R2: the spot loops already asked for (preload on the approach)
  const banks = { riv: null, orc: null, common: sfx };
  function zoneState(dirAt) {
    const M = riv.mod;
    const t0 = performance.now();
    const mx = dirAt ? dirAt.x : state.hx;
    const my = dirAt ? dirAt.y : -state.hz;
    const id = M.zoneAt(mx, my, { inside: state.inside });
    let w;
    if (riv.kind === 'road') {
      const R = typeof window !== 'undefined' ? window.__road : null;
      const slot = ctx.atmos?.time?.state || 'morning';
      // the road's rain: its rainy day / night slots (time.js; the dawn and the set-piece's afternoon are clear)
      const rain = R ? slot === 'morning' || slot === 'night' : false;
      const after = !!R?.road?.flood?.done;
      if (after && F.mode === 'idle') F.mode = 'done';
      w = { night: state.night, dawn: state.dawn, rain, riverDist: M.bruinenDist(mx, my), gorgeDist: M.gorgeDist(mx, my), flood: F.mode, towerTroll: !R?.road?.tower?.slain, after: after && (F.mode !== 'done' || performance.now() - F.winAt > AFTER.silence * 1000) };
      if (dir.force?.rain !== undefined) w.rain = dir.force.rain;
    } else {
      w = { fallsDist: M.fallsDist(mx, my), streamDist: M.streamDist(mx, my) };
    }
    const spec = M.soundOf(id, w);
    spotsOut.length = 0;
    for (const p of M.SPOTS) {
      const d = Math.hypot(mx - p.at[0], my - p.at[1]);
      // R2: decode a spot's loop on the approach (within 2 × its reach), not on arrival — the smithy's anvil came in
      // only after its file was fetched and decoded (seconds on a slow machine). Asked once per id.
      if (d <= p.r * 2 && !spotsAsked.has(p.id)) {
        spotsAsked.add(p.id);
        amb.preload([p.id]);
      }
      if (d > p.r) {
        spotsOut.push({ id: p.id, gain: 0 });
        continue;
      }
      let g = p.level * Math.min(1, (p.r - d) / (p.r * 0.4));
      if (state.inside > 0.5) g *= 0.45;
      spotsOut.push({ id: p.id, gain: g, x: p.at[0], y: state.hy + (p.h ?? 0), z: -p.at[1] });
    }
    // (the tick's cost: the zone lookup, the zone's sound, the spots — the first ticks build the bank: not counted)
    const ms = performance.now() - t0;
    riv.ticks = (riv.ticks || 0) + 1;
    if (riv.ticks > 3) {
      if (ms > riv.maxTickMs) riv.maxTickMs = ms;
      if (ms > 2) riv.slowTicks = (riv.slowTicks || 0) + 1;
    }
    if (id !== riv.zone) {
      riv.zone = id;
      riv.switches++;
      amb.preload(Object.keys(spec.loops));
    }
    banks.riv = bank();
    banks.orc = ctx.orcSfx || null;
    state.zone = spec;
    state.zoneId = id;
    state.windMul = spec.wind;
    state.cries = spec.cries;
    state.shire = { loops: spec.loops, spots: spotsOut, calls: spec.calls, banks };
    riv.spec = spec;
    riv.w = w;
  }
  let dir = null;
  /** The ferry Rider's phase 2 (W-43b): the black breath while it works on the hero, the mist ring's music (phase 3). */
  function stepFerry(now) {
    const F2 = ctx.combat?.fighters;
    if (!F2) return;
    let boss = null;
    for (let i = 0; i < F2.length; i++) if (F2[i].alive && /^rider-boss/.test(F2[i].owner?.def?.id || '')) boss = F2[i];
    if (!boss) return;
    const B = boss.owner?.brain?.boss;
    const st = B?.p2?.st;
    if (!st || B.phase !== 2) return;
    // the mist ring: only the hooves (TERV-2 6.7) — the score's phase 3, back to 2 when he is seen again
    if (st.unseen !== riv.unseen) {
      riv.unseen = !!st.unseen;
      if (music.bossPhase === 2 || music.bossPhase === 3) music.bossPhase = riv.unseen ? 3 : 2;
    }
    if (st.breathOff || st.unseen || st.sub === 'off') return;
    const d = Math.hypot(boss.actor.x - state.hx, boss.actor.z - state.hz);
    if (d > (st.breathR || 6) + 2 || now < riv.breathAt) return;
    riv.breathAt = now + 2600 + rnd() * 1400;
    play('black_breath', boss.actor.x, boss.actor.y + 1.7, boss.actor.z);
    riv.stats.ferry++;
  }
  function stepTrees(now) {
    if (!riv.trees.size) return;
    for (const [id, T] of riv.trees) {
      if (now < T.next) continue;
      T.next = now + 3600 + rnd() * 800;
      if (Math.hypot(T.x - state.hx, T.z - state.hz) > 45) continue;
      play('tree_burn', T.x, state.hy + 3, T.z);
      if (riv.trees.size > 8) riv.trees.delete(id);
    }
  }
  return {
    riv,
    bind(d) {
      dir = d;
    },
    step(frame) {
      if (!riv.checked && frame % 30 === 7) check(frame);
      const now = performance.now();
      stepFlood(now);
      stepTrees(now);
      if (frame % 6 === 0) stepFerry(now);
    },
    /** worldState's tail on a Rivendell page (every 6th step). */
    worldState() {
      if (riv.mod) zoneState(dir?.at || null);
      if (F.mode === 'done' && performance.now() - F.winAt < AFTER.silence * 1000) state.silence = true;
    },
  };
}
