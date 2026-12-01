// The tutorial lines of the Barrow-downs (W-20c; TERV 3.2 Z02 / Z04, K-19 crouch, K-25 parry, K-18/K-22 the staff):
// short Hungarian lines of area.json `tutorial`, each shown ONCE per save (state.world.flags.tut — an additive field),
// with the button glyphs of the player's current device ({command} templates of src/ui/text.js). A line comes when
// the hero enters its circle, or on its event:
//   hurt      the hero's HP below 70 % for the first time        glint     a ground item's glint within 5 m
//   flipped   a crawling hand on its back within 6 m             shieldUp  the first blow taken on the raised guard
//   staff     the wanderer's staff picked up                     night     the night fell
// The line goes into the 'toast' slot when that slot is free (a pickup line is never cut off), 7 s.
//
//   const tut = createTutorial(ctx, { area, prog, hero, text, atmos, actors, glintsNear });
//   tut.step(frame) · tut.shown (ids, QA) · tut.dispose()

const SHOW_F = 420;

export function createTutorial(ctx, o) {
  const { area, prog, hero, text, atmos, actors } = o;
  const flags = prog.state.world.flags;
  if (!Array.isArray(flags.tut)) flags.tut = [];
  const done = new Set(flags.tut);
  const list = (area.tutorial?.list || []).filter((t) => !done.has(t.id));
  const queue = [];
  const shown = [];
  const fired = new Set();
  let frameNow = 0;

  function fire(id) {
    if (done.has(id) || fired.has(id)) return;
    const t = list.find((x) => x.id === id);
    if (!t) return;
    fired.add(id);
    queue.push(t);
  }
  // the same line text twice (the two crouch spots): the second is done with the first
  function markDone(t) {
    for (const x of list) {
      if (x.text === t.text && !done.has(x.id)) {
        done.add(x.id);
        flags.tut.push(x.id);
      }
    }
  }

  const offs = [
    ctx.bus.on('progression:loot', (e) => {
      if (e.id === 'wanderer-staff') fire('staff');
    }),
    ctx.bus.on('progression:lootDropped', () => fire('pickup')),
    ctx.bus.on('combat:hit', (e) => {
      if (e.victim === hero.fighter && (e.guard === 'block' || e.guard === 'parry')) fire('parry');
    }),
  ];
  const offTime = atmos.time.onChange(({ to }) => {
    if (to === 'night') fire('night');
  });

  return {
    shown,
    get queue() {
      return queue;
    },
    step(frame) {
      frameNow = frame;
      if (!list.length) return;
      const f = hero.fighter;
      if ((frame & 7) === 0 && f.alive) {
        const x = hero.actor.x;
        const y = -hero.actor.z;
        for (const t of list) {
          if (t.at && !fired.has(t.id) && !done.has(t.id) && Math.hypot(x - t.at[0], y - t.at[1]) <= t.r) fire(t.id);
        }
        if (f.hpMax && f.hp < f.hpMax * 0.7) fire('flask');
        if (atmos.time.state === 'night') fire('night');
        if (o.glintsNear?.(x, y, 5)) fire('pickup');
        for (const e of actors.enemies) {
          if (e.fighter.flipped && Math.hypot(e.actor.x - hero.actor.x, e.actor.z - hero.actor.z) < 6) fire('stomp');
        }
      }
      if (queue.length && !text.visible('toast')) {
        const t = queue.shift();
        if (done.has(t.id)) return;
        text.show('toast', t.text, { frames: SHOW_F });
        shown.push(t.id);
        markDone(t);
        ctx.bus.emit('area:tutorial', { id: t.id, frame: frameNow });
      }
    },
    dispose() {
      for (const off of offs) off();
      offTime?.();
    },
  };
}
