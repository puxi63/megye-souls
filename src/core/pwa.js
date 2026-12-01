// The offline cache's page side (W-26): registers sw.js on the published site, hands the worker the URLs this page
// loaded before it took control ('warm'), and lets the title screen take a waiting update.
//
// Registered only on https (GitHub Pages) or with `?sw=1` (the package QA, qa/build/w26.mjs) — never on the local dev
// server (its files change all the time) and never on a QA page (`?qa=1`: deterministic runs).
// The save lives in localStorage; the worker never stores or serves it.

const params = new URLSearchParams(location.search);

/** Whether this page uses the offline cache. */
export const pwaEnabled = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !params.has('qa')
  && (location.protocol === 'https:' || params.get('sw') === '1');

/** Every URL this page fetched so far (index.html raises the resource timing buffer first). */
const loadedUrls = () => [location.href, ...performance.getEntriesByType('resource').map((e) => e.name)];

/** The title page (no area, no slot, no developer mode): the safe moment for an update (nothing unsaved). */
const onTitle = () => !['area', 'slot', 'sandbox', 'bench', 'chapter'].some((k) => params.has(k))
  && !/\/proto\//.test(location.pathname) && document.getElementById('title')?.hidden === false;

/** Sends a message to the active worker and waits for its answer (null: no worker / no answer in 2 minutes). */
function ask(reg, msg) {
  const to = reg.active || navigator.serviceWorker.controller;
  if (!to) return Promise.resolve(null);
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(null), 120000);
    ch.port1.onmessage = (e) => {
      clearTimeout(t);
      resolve(e.data);
    };
    to.postMessage(msg, [ch.port2]);
  });
}

/** The status of the offline store (QA reads it): { warmed, left, done }. */
export const pwaState = { warmed: 0, left: -1, done: false };

async function start() {
  const sw = navigator.serviceWorker;
  const reg = await sw.register(new URL('../../sw.js', import.meta.url).href);
  const warm = async () => {
    const r = await ask(reg, { type: 'warm', urls: loadedUrls() });
    if (r) pwaState.warmed++;
  };
  // the core files of the campaign start, a few at a time; stops after repeated failures (offline) — the next page
  // load goes on where this one stopped
  let filling = false;
  const fill = async () => {
    if (filling) return;
    filling = true;
    let strikes = 0;
    for (;;) {
      const r = await ask(reg, { type: 'fill' });
      if (!r || r.error) break;
      pwaState.left = r.left;
      if (r.left <= 0) {
        pwaState.done = true;
        break;
      }
      if (r.failed) {
        if (++strikes >= 3) break;
        await new Promise((res) => setTimeout(res, 5000));
      }
    }
    filling = false;
  };
  sw.ready.then(async () => {
    await warm();
    await fill();
  });
  sw.addEventListener('controllerchange', warm);
  // a fully loaded area streams more files after the start: one more pass when the page settles
  setTimeout(warm, 30000);
  if (typeof window !== 'undefined') window.__pwa = pwaState;

  // an update waits (sw.js install): take it on the title screen, then reload once into the new version
  let reloading = false;
  const hadController = !!sw.controller;
  const takeUpdate = () => {
    if (!reg.waiting || !hadController) return;
    if (!onTitle()) return;
    sw.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    reg.waiting.postMessage({ type: 'skip' });
  };
  takeUpdate();
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed') setTimeout(takeUpdate, 1500);
    });
  });
}

if (pwaEnabled) {
  start().catch((e) => console.warn('service worker:', e));
}
