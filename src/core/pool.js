// Object pools: gameplay and FX code reuse objects instead of allocating per frame (TERV 8.4 sandbox/alloc: < 2 MB heap
// growth and no GC pause over 2 ms in a 60 s fight).
//
//   const hits = new Pool(() => ({ a: null, b: null, frame: 0 }), (h) => { h.a = h.b = null; }, 32);
//   const h = hits.acquire(); … hits.release(h);

export class Pool {
  /**
   * @param {() => T} create   makes a new object when the pool is empty
   * @param {(o: T) => void} [reset]   called on release
   * @param {number} [prefill]  objects made up front (at load, not during play)
   * @template T
   */
  constructor(create, reset = null, prefill = 0) {
    this.create = create;
    this.reset = reset;
    this.free = [];
    this.made = 0;
    for (let i = 0; i < prefill; i++) this.free.push(this.make());
  }

  make() {
    this.made++;
    return this.create();
  }

  acquire() {
    return this.free.length ? this.free.pop() : this.make();
  }

  release(o) {
    if (this.reset) this.reset(o);
    this.free.push(o);
  }

  /** Objects currently handed out. */
  get active() {
    return this.made - this.free.length;
  }
}

/**
 * A fixed-capacity ring of preallocated slots (particles, decals, sound voices): acquire() always succeeds and reuses
 * the oldest slot when full.
 */
export class Ring {
  constructor(create, capacity) {
    this.items = Array.from({ length: capacity }, create);
    this.next = 0;
  }

  acquire() {
    const o = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    return o;
  }
}
