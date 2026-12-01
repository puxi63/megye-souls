// A small synchronous event bus. Systems talk through it instead of importing each other (combat → audio, FX, rumble,
// camera trauma; TERV 8.1 "események" step). emit() passes one payload object and does not allocate.
//
//   import { bus } from './core/events.js';
//   const off = bus.on('combat:hit', (e) => …);   bus.emit('combat:hit', { attacker, target, frame });   off();
//
// Event names are plain strings, `area:verb` style ('combat:hit', 'loop:pause'). tap() sees every event (QA event log,
// replay); it is meant for tooling, not for gameplay code.

export function createBus() {
  const map = new Map();
  const taps = [];
  // Unsubscribing during a dispatch only blanks the slot; the list is compacted when the outermost emit ends.
  let depth = 0;
  let dirty = false;

  function compact() {
    for (const [type, list] of map) {
      let w = 0;
      for (let r = 0; r < list.length; r++) if (list[r]) list[w++] = list[r];
      list.length = w;
      if (!w) map.delete(type);
    }
    dirty = false;
  }

  const bus = {
    on(type, fn) {
      let list = map.get(type);
      if (!list) map.set(type, (list = []));
      list.push(fn);
      return () => bus.off(type, fn);
    },
    once(type, fn) {
      const off = bus.on(type, (e) => {
        off();
        fn(e);
      });
      return off;
    },
    off(type, fn) {
      const list = map.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i < 0) return;
      if (depth > 0) {
        list[i] = null;
        dirty = true;
      } else list.splice(i, 1);
    },
    emit(type, payload) {
      for (let i = 0; i < taps.length; i++) taps[i](type, payload);
      const list = map.get(type);
      if (!list) return;
      depth++;
      try {
        // Handlers added during this dispatch run from the next emit on.
        const n = list.length;
        for (let i = 0; i < n; i++) {
          const fn = list[i];
          if (fn) fn(payload);
        }
      } finally {
        depth--;
        if (depth === 0 && dirty) compact();
      }
    },
    /** fn(type, payload) for every event (tooling only). Returns an unsubscribe function. */
    tap(fn) {
      taps.push(fn);
      return () => {
        const i = taps.indexOf(fn);
        if (i >= 0) taps.splice(i, 1);
      };
    },
    clear() {
      map.clear();
      taps.length = 0;
    },
  };
  return bus;
}

/** The game-wide bus. */
export const bus = createBus();
