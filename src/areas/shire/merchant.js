// W-40b: the wandering dwarf's stall in the Green Dragon's yard (TERV-2 3.3 M05 K-35, 8.6 the stock; TERV-2b 1.3: paid
// in treasure). A small DOM panel in the rest menu's look: the stock (name, price, what is left, what the hero has),
// the treasure, the selected row's description; buying writes the save at once (additive: world.shire.bywater.shop
// counts the limited rows). DOM only — opening it compiles no shader program.
//
// Input (the user's rule: everything playable with an Xbox controller): the W-02 intent of player 0 — the left stick or
// the d-pad up / down moves the cursor, the interact button (pad Y / A-jump, keyboard E / Enter / Space) buys, the roll
// button (pad B, Esc / Backspace) or the menu button closes; the mouse: hover + click. The footer shows the CURRENT
// device's glyphs (ctx.input.glyph), redrawn when the device changes. While it is open the hero is held
// (fighter.controlLock, like the rest menu).
//
//   const shop = createShop(ctx, { doc, state, stock, bought, buy(row) → { ok, msg }, onClose, title?, sub? })
//   (W-40g: `title` / `sub` — the Golden Perch landlord's shop; `sub` may be a function, read at each open; a stock
//   row's own `desc` wins over ITEM_TEXT)
//   shop.open() · shop.close() · shop.isOpen · shop.step(intent, frame) · shop.rows · shop.cursor · shop.nav(±1) · shop.ok()
import { ARMOUR } from '../../data/armour.js';
import { ART_ITEMS } from '../../data/art-items.js'; // W-21d
import { ownsArtItem } from '../../progression/art-items.js'; // W-21d
import { HERBS } from '../../data/camp.js';
import { ITEMS } from '../../data/items.js';
import { ITEM_TEXT } from '../../data/strings.hu.js';
import { WEAPONS } from '../../data/weapons.js';
import { rl } from '../../progression/roguelite.js';
import { installTheme } from '../../ui/theme.js';
import { LINES2 } from './data.js';

const CSS = `
.shire-shop { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(var(--ui-scale, 1)); z-index: 30; width: min(560px, 92vw);
  background: linear-gradient(#1b1812f2, #14110cf2); border: 1px solid #7d6a45; box-shadow: 0 0 0 1px #0a0907, 0 10px 40px #000a; color: #e6dcc4;
  font: 15px/1.35 var(--ui-serif, Georgia, serif); padding: 16px 18px 12px; border-radius: 3px; }
.shire-shop[hidden] { display: none; }
.shire-shop h2 { margin: 0; font: 500 20px/1.2 var(--ui-serif, Georgia, serif); letter-spacing: .1em; font-variant: small-caps; color: #e6cf98; }
.shire-shop .sub { color: #a89b7c; font-size: 13px; margin: 2px 0 10px; display: flex; justify-content: space-between; }
.shire-shop .sub b { color: #f0d890; font-weight: 600; }
.shire-shop ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid #3a3226; }
.shire-shop li { display: grid; grid-template-columns: 1fr 70px 70px 60px; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2a241b; cursor: pointer; }
.shire-shop li .p { text-align: right; color: #f0d890; }
.shire-shop li .n, .shire-shop li .h { text-align: right; color: #a89b7c; font-size: 13px; }
.shire-shop li.sel { background: #3a3020; outline: 1px solid #a48c58; }
.shire-shop li.off { color: #777060; }
.shire-shop li.off .p { color: #8a7a50; }
.shire-shop .desc { min-height: 38px; margin-top: 8px; color: #cfc4a8; font-style: italic; font-size: 14px; }
.shire-shop .msg { min-height: 18px; color: #f0c070; font-size: 13px; }
.shire-shop .keys { margin-top: 6px; color: #a89b7c; font-size: 13px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
.shire-shop .keys .g { display: inline-flex; vertical-align: middle; margin-right: 4px; }
`;

/** The Hungarian name of a stock row's id. */
export function shopName(row) {
  const id = row.id;
  const hu = row.kind === 'herb' ? HERBS[id]?.hu : ITEMS[id]?.hu || WEAPONS[id]?.hu || ARMOUR[id]?.hu || ART_ITEMS[id]?.hu || id; // (W-21d)
  return row.pack ? `${hu} ×${row.pack}` : hu;
}

/** Is a stock row offered (its data exists)? */
export function shopOffered(row) {
  if (row.needs === 'weapon') return !!WEAPONS[row.id];
  if (row.needs === 'item') return !!ITEMS[row.id];
  if (row.kind === 'herb') return !!HERBS[row.id];
  if (row.kind === 'art') return !!ART_ITEMS[row.id]; // W-21d
  if (row.kind === 'armour') return !!ARMOUR[row.id];
  if (row.kind === 'weapon') return !!WEAPONS[row.id];
  return !!ITEMS[row.id];
}

/** What the hero has of a stock row's id (a count, or owned 0 / 1). */
export function shopHave(state, row) {
  if (row.kind === 'herb') return rl(state).herbs?.[row.id] ?? 0;
  if (row.kind === 'armour' || row.kind === 'weapon') return state.owned.includes(row.id) ? 1 : 0;
  if (row.kind === 'art') return ownsArtItem(state, row.id) ? 1 : 0; // W-21d
  const it = ITEMS[row.id];
  if (it?.kind === 'upgrade') return state.items[it.effect] ?? 0;
  return state.items[it?.key || row.id] ?? 0;
}

export function createShop(ctx, { doc = document, state, stock, bought, buy, onClose = null, title = LINES2.shopTitle, sub = LINES2.shopSub, id = 'shire-shop' }) {
  installTheme(doc);
  if (!doc.getElementById('shire-shop-css')) {
    const st = doc.createElement('style');
    st.id = 'shire-shop-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.id = id; // (W-40g: one element per shop; the style by the class)
  root.className = 'shire-shop';
  root.hidden = true;
  root.innerHTML = `<h2></h2><div class="sub"><span class="sb"></span><span>Kincs: <b class="tr"></b></span></div><ul></ul><div class="desc"></div><div class="msg"></div><div class="keys"></div>`;
  root.querySelector('h2').textContent = title;
  const subEl = root.querySelector('.sb');
  subEl.textContent = typeof sub === 'function' ? '' : sub;
  doc.body.appendChild(root);
  const ul = root.querySelector('ul');
  const trEl = root.querySelector('.tr');
  const descEl = root.querySelector('.desc');
  const msgEl = root.querySelector('.msg');
  const keysEl = root.querySelector('.keys');
  const stats = { opens: 0, buys: 0, refused: 0 };
  let rows = [];
  let cursor = 0;
  let msg = '';
  let openedAt = -1;
  let frameNow = 0;
  const rep = { dir: 0, held: 0 };
  const glyph = (cmd) => (ctx.input?.glyph ? ctx.input.glyph(cmd, 0) || '' : '');
  const left = (r) => (r.n == null ? null : Math.max(0, r.n - (bought[r.id] ?? 0)));

  function build() {
    rows = stock.filter(shopOffered);
    if (cursor >= rows.length) cursor = Math.max(0, rows.length - 1);
  }
  function draw() {
    trEl.textContent = String(state.treasure ?? 0);
    let h = '';
    rows.forEach((r, i) => {
      const l = left(r);
      const off = l === 0 || (state.treasure ?? 0) < r.price;
      h += `<li data-i="${i}" class="${i === cursor ? 'sel' : ''}${off ? ' off' : ''}"><span>${shopName(r)}</span><span class="p">${r.price}</span><span class="n">${l == null ? '∞' : `${l} db`}</span><span class="h">van: ${shopHave(state, r)}</span></li>`;
    });
    ul.innerHTML = h;
    const r = rows[cursor];
    descEl.textContent = r ? r.desc || ITEM_TEXT[r.id] || '' : '';
    msgEl.textContent = msg;
    keysEl.innerHTML = `<span><span class="g">${glyph('interact')}</span>Vásárlás</span><span><span class="g">${glyph('roll')}</span>Vissza</span>`;
  }
  ul.addEventListener('mousemove', (e) => {
    const li = e.target.closest?.('li');
    if (!li) return;
    const i = +li.dataset.i;
    if (i !== cursor) {
      cursor = i;
      draw();
    }
  });
  ul.addEventListener('click', (e) => {
    const li = e.target.closest?.('li');
    if (!li) return;
    cursor = +li.dataset.i;
    api.ok();
  });
  const onKey = (e) => {
    if (root.hidden) return;
    if (e.key === 'ArrowUp') api.nav(-1);
    else if (e.key === 'ArrowDown') api.nav(1);
    else if (e.key === 'Enter') api.ok();
    else if (e.key === 'Escape' || e.key === 'Backspace') api.close();
    else return;
    e.preventDefault();
  };
  doc.defaultView?.addEventListener('keydown', onKey);
  const offDevice = ctx.bus?.on?.('input:device', () => !root.hidden && draw());

  const api = {
    root,
    stats,
    get isOpen() {
      return !root.hidden;
    },
    get rows() {
      return rows;
    },
    get cursor() {
      return cursor;
    },
    get message() {
      return msg;
    },
    open() {
      build();
      if (typeof sub === 'function') subEl.textContent = sub() || '';
      msg = '';
      cursor = 0;
      openedAt = frameNow;
      rep.dir = 0;
      root.hidden = false;
      stats.opens++;
      const f = ctx.actors?.hero?.fighter || ctx.shireHero?.fighter;
      if (f) f.controlLock = true;
      ctx.input?.releasePointerLock?.();
      draw();
      ctx.bus?.emit?.('shop:open', { rows: rows.length });
    },
    close() {
      if (root.hidden) return;
      root.hidden = true;
      const f = ctx.actors?.hero?.fighter || ctx.shireHero?.fighter;
      if (f) f.controlLock = false;
      ctx.bus?.emit?.('shop:close', {});
      onClose?.();
    },
    nav(d) {
      if (!rows.length) return;
      cursor = (cursor + d + rows.length) % rows.length;
      msg = '';
      draw();
    },
    /** Buys the selected row (one unit / pack). */
    ok() {
      const r = rows[cursor];
      if (!r) return;
      if (left(r) === 0) {
        msg = LINES2.shopSold;
        stats.refused++;
      } else if ((state.treasure ?? 0) < r.price) {
        msg = LINES2.shopNone;
        stats.refused++;
      } else {
        const res = buy(r);
        if (res.ok) {
          stats.buys++;
          msg = LINES2.shopBought(shopName(r));
        } else {
          msg = res.msg || '';
          stats.refused++;
        }
      }
      draw();
    },
    /** The frame step: the intent of player 0 (the area calls it while the shop is open). */
    step(it, frame) {
      frameNow = frame;
      if (root.hidden || !it || frame <= openedAt + 1) return;
      const B = it.device === 'pad' ? it.btn || null : null;
      const dpY = B ? (B.throwStone?.down ? 1 : B.itemNext?.down || B.stealthArtHold?.down ? -1 : 0) : 0;
      const y = Math.abs(it.move.y) > 0.6 ? it.move.y : dpY;
      const dir = y > 0.6 ? -1 : y < -0.6 ? 1 : 0;
      if (dir !== rep.dir) {
        rep.dir = dir;
        rep.held = 0;
        if (dir) api.nav(dir);
      } else if (dir) {
        rep.held++;
        if (rep.held > 18 && rep.held % 6 === 0) api.nav(dir);
      }
      if (it.cmd.interact || it.cmd.jump) api.ok();
      else if (it.cmd.roll || it.cmd.pause) api.close();
    },
    dispose() {
      doc.defaultView?.removeEventListener('keydown', onKey);
      offDevice?.();
      root.remove();
    },
  };
  return api;
}
