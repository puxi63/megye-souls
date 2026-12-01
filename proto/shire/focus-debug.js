// W-34f: the focus in the Shire prototype (proto/shire/?cam=34) — imported once by main.js (one line). The prototype's
// hero is a Shire hero: its focus is switched on here (the campaign frame, W-37, will do it in the game). Also the
// invocation key's hold is W-34g's real binding now (src/input/bindings.js `invoke`, controller.js fighter.invKeyHeld).
//
//   &focus=N        the focus starts at N (0…max); &focus=max fills it
//   &focuslock=1    the focus is kept full (screenshots, trying the finishers)
//   &bigfoe=1       the first ruffian counts as a BIG target (finKneel — the TERV's trolls / big orcs are not in the
//                   prototype yet)
//   console: __focus.set(n) · __focus.get() · __focus.info() · __focus.big(i)
import { FOCUS_TEXT } from '../../src/data/strings.hu.js';

const P = new URLSearchParams(location.search);

function install(W) {
  const hf = W.hero.fighter;
  const world = hf.world;
  if (!world || !world.focus) return false;
  world.focus.enable(hf);
  const max = () => world.focus.maxOf(hf);
  const q = P.get('focus');
  if (q != null) hf.focus.value = q === 'max' ? max() : Math.max(0, Math.min(max(), +q || 0));
  const lock = P.get('focuslock') === '1';
  // (W-34g: the invocation key's hold is the real binding now — controller.js sets fighter.invKeyHeld)
  if (lock) world.bus.on('combat:focus', () => {
    if (hf.focus.value < max()) queueMicrotask(() => (hf.focus.value = max()));
  });
  const big = (i = 0) => {
    const r = W.roster.filter((x) => x.kind === 'ruffian')[i];
    if (!r || !r.e) return false;
    const f = r.e.fighter;
    f.def = { ...f.def, big: true };
    return true;
  };
  if (P.get('bigfoe') === '1') big(0);
  window.__focus = {
    set: (n) => (hf.focus.value = Math.max(0, Math.min(max(), n))),
    get: () => hf.focus.value,
    info: () => ({ value: hf.focus.value, max: max(), held: hf.focus.held, stats: { ...world.focus.stats } }),
    big,
    help: FOCUS_TEXT.help,
  };
  return true;
}

const t0 = performance.now();
const poll = setInterval(() => {
  const W = window.__wp;
  if ((W && W.hero && W.hero.fighter && install(W)) || performance.now() - t0 > 120000) clearInterval(poll);
}, 100);
