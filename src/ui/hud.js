// The HUD (TERV 4.5, 4.6, 6.8, 7.2, 8.1; W-08a minimal version, finished by W-21, the richer look W-21b / K-28): the
// screen-fixed parts in the DOM —
//   top left     the hero's HP and stamina bars in thin engraved bronze frames with end caps (their length grows with
//                the maximum, like the souls games); a lost part stays as a pale band for 0.6 s, then drains (a CSS
//                transition with a delay — restarted by every new hit, so a combo keeps the band until it ends); a
//                heal lights the gained segment with a soft glow while the fill rises; the empty-stamina flash
//                (2 × 6 f on / off, TERV 4.5) glows the frame; and the small status row (the „Mesélő” icon, HÉ 9.1)
//   bottom left  the equipment cross with engraved item icons (icons.js) in ornate slot frames: up the spell slot
//                (a placeholder until W-17d), left / right the hands, down the quick item with its count; each with
//                the glyph of its switch button. W-17c state: the weapon ability's cooldown sweep on its hand
//                (combat/weapons.js abilityOf / abilityWait), the torch (in the hand / on the belt / gone dark; its
//                fuel as a thin meter, a glow while raised), the brittle sword's wear (pips; cracked icon), and a
//                short notice above the cross (no tinder, torch out, weapon cracked / broken, the first raise)
//   bottom right the two currencies (K-05: tapasztalat, kincs) with a fading "+N"
//   bottom centre the boss bar: a name plate, the ornate bar with the same delayed band; phase 0 „Ének”: the name
//                only; HP gates flash silver
//   centre       a banner („Elestél”, „Elűzve”)
// The target-bound parts (enemy HP, damage numbers, lock-on and critical marks) are the world UI (render/worldui.js).
//
// Writes are rare and cheap (TERV 7.2 "≤ 10 Hz, only on change"): at most every 6th step, only when a value changed by a
// visible amount; the bars are `transform: scaleX()` (+ compositor transitions, no layout — the old game's HUD-DOM
// writes cost 14–24 ms hitches, TERV 8.2); text nodes live in fixed-size `contain: strict` boxes, so a changed number
// lays out only its own box. Animations restart by alternating two identical class names (no forced reflow).
//
//   const hud = createHud({ doc, bus, getHero: () => fighter, ctx });   // ctx (optional): progression, input, settings
//   hud.update(frame)          every step; the DOM is touched only as described above
//   hud.boss.show({ name, fighter, phase })   phase 0: name only · hud.boss.phase(n) · hud.boss.gate(on) · hud.boss.hide()
//   (or the bus: 'boss:bar' { op: 'show' | 'phase' | 'gate' | 'hide' | 'banished', name, fighter, phase, gate })
//   hud.banner(text)           a centred banner that fades by itself (bus: progression:death → „Elestél”)
//   hud.notice(text)           a short line above the equipment cross (fades by itself)
//   hud.target.set({ name, color, sub })   W-34c (TERV-2b 1.7/3): the target's name plate at the top centre, its
//                              colour the gate danger (white / yellow / orange / red) · hud.target.clear()
//                              (the boss bar's name takes the same colour: hud.boss.show({ …, color }))
//   hud.spellSource = () => ({ hu, icon, ready })   W-17d: the spell slot's content (default: the save's first spell)
// W-19: `getCounters` (optional, the older API) → { quick, count, xp, treasure } when no ctx.progression is there.
// W-21c (K-30, K-31, K-39, K-40) — every hand and the spell read at a glance:
//   spell     the slot's icon in the spell's colour (a glow while castable), the spell's NAME above the cross, a small
//             preview of the next spell beside it, the COST as a band on the stamina bar (red when it overdraws)
//   weapons   the hands' names under their slots; the weapon SKILL beside the right slot (icon, name, stamina cost; a
//             "ready" flash when its cooldown ends) and its cost as a gold tick on the stamina bar; the TWO-HANDED grip
//             badge; the CHARGE glow of a charged heavy attack; the shield's PARRY-window flash; the glow of a buff
//             (the light shield) on the weapon slot, the staff light on the staff's slot; the brittle sword's pips and
//             the torch's fuel bar, thicker
//   xp        the counter ticks up towards the new value (the motes stream in meanwhile, src/fx/wisps.js)
//   banners   the big gold „… legyőzve” (an elite / a boss falls) and „Tűz meggyújtva” (a fire lit for the first time)
//   pickups   a boxed pick-up window over the currencies: icon, name, „+3” — the entries stack, the same item merges
//   The status row's chips: src/fx/status-hud.js.
// W-34b (TERV-2 1.5): a hero with invocations (`fighter.inv`, the Shire campaign) shows the selected INVOCATION in the
//   spell slot — its icon and colour, its name above the cross, the CHARGE PIPS under the slot (filled / spent), the
//   next one's preview, the stamina band; the invocation key's glyph (B in the prototype) while it can start; the
//   refusals explain themselves (no charge, no lit torch in the left hand).
// W-34f (TERV-2b 3.1): a hero with FOCUS (`fighter.focus`, the Shire campaign) shows a thin gold bar under the stamina
//   (#d9b860, a notch every 25 points; its length grows with the maximum: TU-01 / TU-11): it glows when full (the
//   finisher "Kósza-riposzt" is ready), flashes gold for the 6 f of an empowering, and a small band marks the empowered
//   art's cost (40 / PE-12 30) while it is covered. Hidden without focus (the Barrow-downs hero).
import { isParrying } from '../combat/actions.js';
import { EMPOWER, FOCUS } from '../data/skills/focus.js';
import { invocationReady, selectedInvocation } from '../combat/spells.js';
import { INV_ICON, INVOCATIONS, invRow } from '../data/invocations.js';
import { abilityCooldown, abilityOf, abilityWait, catalystOf, isShield, torchLit, torchPlace, torchRaised, twoHandOnly } from '../combat/weapons.js';
import { shield as SHIELD_ROWS } from '../data/frames.js';
import { STAMINA } from '../data/player.js';
import { ITEMS } from '../data/items.js';
import { ARMOUR } from '../data/armour.js';
import { SPELLS } from '../data/spells.js';
import { WEAPONS } from '../data/weapons.js';
import { bowArtCdUntil, bowArtOf, doubleLevelOf, hasBow } from '../combat/bow.js'; // W-17e (W-74: the chosen bow art)
import { artDoubleShot as DOUBLE_ROW, artPinShot as PIN_ROW } from '../data/skills/bow.js'; // W-17e, W-74
import { BOSS_TEXT, BOW_TEXT, FOCUS_TEXT, HUD_TEXT, INV_TEXT, SKILL_TEXT, SPELL_TEXT, STEALTH_TEXT, THROW_TEXT } from '../data/strings.hu.js';
/** W-17e: the bow's art as the HUD's ability (its cooldown on the left hand) and as the skill line. */
const BOW_AB = Object.freeze({ key: 'artPinShot', hand: 'off', row: PIN_ROW });
const BOW_SKILL = Object.freeze({ key: 'artPinShot', cost: PIN_ROW.stam });
/** W-74: the double shot (the elf master's lesson) when it is the chosen bow art — the same two shapes. */
const DOUBLE_AB = Object.freeze({ key: 'artDoubleShot', hand: 'off', row: DOUBLE_ROW });
const DOUBLE_SKILL = Object.freeze({ key: 'artDoubleShot', cost: DOUBLE_ROW.stam });
const bowAbOf = (f) => (bowArtOf(f) === 'artDoubleShot' ? DOUBLE_AB : BOW_AB);
import { ORNAMENT } from './art.js';
import { iconHtml, iconKeyFor, ICONS48, invIconKey, SKILL_ICON } from './icons.js';
import { iconOf, installTheme } from './theme.js';

const SEC = (STAMINA.flashFrames * 2 * 1000) / 60;
/** The delayed damage band (W-21b): the lost part waits, then drains (seconds). */
export const BAND = Object.freeze({ hold: 0.6, drain: 0.45, stHold: 0.35, stDrain: 0.3, heal: 1.2 });

const FRAME = '0 0 0 1px rgba(154, 132, 86, 0.85), 0 0 0 2px rgba(5, 5, 6, 0.9), 0 0 0 3px rgba(154, 132, 86, 0.3), 0 2px 6px rgba(0, 0, 0, 0.75)';
const CSS = `
#hud { position: fixed; inset: 0; z-index: 12; pointer-events: none; color: var(--ui-text, #e6dcc4); font: 14px/1.2 var(--ui-serif, Georgia, serif); }
#hud[hidden] { display: none; }
#hud .tl { position: absolute; left: 44px; top: 30px; transform: scale(var(--ui-scale, 1)); transform-origin: 0 0; }

/* --- a framed bar: end caps outside, the track inside (ghost = the delayed band, heal = the gained segment) --- */
#hud .bar { position: relative; width: 260px; height: 10px; margin: 0 0 9px; }
#hud .bar .cap { position: absolute; top: 50%; width: 16px; height: 22px; margin-top: -11px; }
#hud .bar .cap.l { left: -15px; background: ${ORNAMENT.capL} no-repeat; }
#hud .bar .cap.r { right: -15px; background: ${ORNAMENT.capR} no-repeat; }
#hud .bar .track { position: absolute; inset: 0; overflow: hidden; contain: strict; background: linear-gradient(180deg, rgba(4, 4, 5, 0.82), rgba(16, 14, 13, 0.82)); box-shadow: ${FRAME}; }
#hud .bar .ghost, #hud .bar .heal, #hud .bar .fill, #hud .bar .tex { position: absolute; inset: 0; transform-origin: 0 50%; }
#hud .bar .ghost { transition: transform ${BAND.drain}s cubic-bezier(.45, 0, .7, 1) ${BAND.hold}s; }
#hud .bar.up .ghost { transition: none; }
#hud .bar.up .fill { transition: transform .35s ease-out; }
#hud .bar .heal { opacity: 0; background: linear-gradient(180deg, rgba(255, 236, 190, 0.95), rgba(255, 200, 150, 0.55)); box-shadow: 0 0 8px rgba(255, 220, 160, 0.9); }
#hud .bar .heal.ha { animation: hudHealA ${BAND.heal}s ease-out 1; }
#hud .bar .heal.hb { animation: hudHealB ${BAND.heal}s ease-out 1; }
@keyframes hudHealA { 0% { opacity: .9; } 100% { opacity: 0; } }
@keyframes hudHealB { 0% { opacity: .9; } 100% { opacity: 0; } }
#hud .bar .tex { background: var(--ui-grain), linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.03) 38%, transparent 55%, rgba(0, 0, 0, 0.32)),
  repeating-linear-gradient(90deg, transparent 0 7px, rgba(0, 0, 0, 0.07) 7px 8px); }
#hud .hp { height: 11px; }
#hud .hp .fill { background: linear-gradient(90deg, #4a120e, var(--ui-hp, #9a2e25) 55%, #b9473a 92%, #d8705e); }
#hud .hp .ghost { background: linear-gradient(180deg, rgba(240, 214, 176, 0.72), rgba(196, 160, 120, 0.6)); }
#hud .st { height: 7px; width: 200px; }
/* --- W-34f: the focus bar (thin, gold, notches of 25) --- */
#hud .fo { height: 4px; width: 160px; margin: -3px 0 9px; }
#hud .fo[hidden] { display: none; }
#hud .fo .cap { width: 10px; height: 14px; margin-top: -7px; }
#hud .fo .cap.l { left: -9px; background-size: 10px 14px; }
#hud .fo .cap.r { right: -9px; background-size: 10px 14px; }
#hud .fo .fill { background: linear-gradient(90deg, #6e5420, ${FOCUS.color} 70%, #f3dd98); transition: transform .12s linear; }
#hud .fo .tex { background: repeating-linear-gradient(90deg, transparent 0 calc(var(--fo-notch, 40px) - 1px), rgba(10, 8, 6, .85) calc(var(--fo-notch, 40px) - 1px) var(--fo-notch, 40px)); }
#hud .fo .cost { position: absolute; inset: 0; transform-origin: 0 50%; opacity: 0; background: rgba(255, 246, 214, .55); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .5); }
#hud .fo.has-cost .cost { opacity: 1; }
#hud .fo.full .track { box-shadow: ${FRAME}, 0 0 8px rgba(240, 206, 110, .9); }
#hud .fo.full .fill { background: linear-gradient(90deg, #8a6a28, #f0d070 60%, #fff2c0); }
#hud .fo.empA .track { animation: hudFoA ${EMPOWER.flashFrames * 2 / 60}s ease-out 1; }
#hud .fo.empB .track { animation: hudFoB ${EMPOWER.flashFrames * 2 / 60}s ease-out 1; }
@keyframes hudFoA { 0% { box-shadow: 0 0 14px 4px rgba(255, 226, 140, 1); } 100% { box-shadow: 0 0 0 0 rgba(255, 226, 140, 0); } }
@keyframes hudFoB { 0% { box-shadow: 0 0 14px 4px rgba(255, 226, 140, 1); } 100% { box-shadow: 0 0 0 0 rgba(255, 226, 140, 0); } }
#hud .st .fill { background: linear-gradient(90deg, #304020, var(--ui-st, #6c8648) 70%, #8ea866); }
#hud .st .ghost { background: rgba(214, 220, 170, 0.5); transition-duration: ${BAND.stDrain}s; transition-delay: ${BAND.stHold}s; }
#hud .st.flashA .track, #hud .st.flashB .track { animation-duration: ${SEC}ms; animation-iteration-count: ${STAMINA.flashes}; animation-timing-function: steps(1, end); }
#hud .st.flashA .track { animation-name: hudFlashA; }
#hud .st.flashA .fill, #hud .st.flashB .fill { animation-duration: ${SEC}ms; animation-iteration-count: ${STAMINA.flashes}; animation-timing-function: steps(1, end); }
#hud .st.flashA .fill { animation-name: hudFillA; }
#hud .st.flashB .fill { animation-name: hudFillB; }
@keyframes hudFillA { 0% { filter: brightness(2.2) saturate(.4); } 50% { filter: none; } }
@keyframes hudFillB { 0% { filter: brightness(2.2) saturate(.4); } 50% { filter: none; } }
#hud .st.flashB .track { animation-name: hudFlashB; }
@keyframes hudFlashA { 0% { background: rgba(250, 236, 190, 0.5); box-shadow: 0 0 0 1px #f6e8bc, 0 0 0 2px rgba(5, 5, 6, 0.9), 0 0 10px 2px rgba(246, 222, 160, 0.75); } 50% { background: linear-gradient(180deg, rgba(4, 4, 5, 0.82), rgba(16, 14, 13, 0.82)); box-shadow: ${FRAME}; } }
@keyframes hudFlashB { 0% { background: rgba(250, 236, 190, 0.5); box-shadow: 0 0 0 1px #f6e8bc, 0 0 0 2px rgba(5, 5, 6, 0.9), 0 0 10px 2px rgba(246, 222, 160, 0.75); } 50% { background: linear-gradient(180deg, rgba(4, 4, 5, 0.82), rgba(16, 14, 13, 0.82)); box-shadow: ${FRAME}; } }
#hud .status { display: flex; gap: 8px; height: 24px; margin-top: 2px; }
#hud .status .story { width: 22px; height: 22px; color: var(--ui-gold, #e2c27a); opacity: .85; }
#hud .status .story .ic48 { width: 22px; height: 22px; }
#hud .status [hidden] { display: none; }

/* --- the equipment cross --- */
#hud .bl { position: absolute; left: 40px; bottom: 34px; width: 232px; height: 214px; transform: scale(var(--ui-scale, 1)); transform-origin: 0 100%; }
#hud .slot { position: absolute; width: 66px; height: 66px; box-sizing: border-box; contain: size layout style; color: #dccca0;
  background: ${ORNAMENT.slot} center / 100% 100% no-repeat, radial-gradient(ellipse at 50% 38%, rgba(52, 46, 36, 0.86), rgba(9, 9, 11, 0.86) 72%); }
#hud .slot .ic { position: absolute; left: 9px; top: 9px; width: 48px; height: 48px; }
#hud .slot .ic .ic48 { width: 48px; height: 48px; }
#hud .slot.off { color: #6f6858; }
#hud .slot.off .ic { opacity: .6; }
#hud .slot .n { position: absolute; right: 6px; bottom: 3px; font-size: 16px; color: #f4ead0; text-shadow: 0 1px 2px #000, 0 0 4px #000; font-variant-numeric: lining-nums tabular-nums; }
#hud .slot .g { position: absolute; font-size: 12px; white-space: nowrap; }
#hud .slot .g .pb, #hud .slot .g .k, #hud .use .pb, #hud .use .k { font-size: 11px; }
#hud .slot .g svg, #hud .use svg { width: 17px !important; height: 17px !important; }
#hud .slot .g .pb.pd { min-width: 17px; height: 17px; }
#hud .slot.up { left: 83px; top: 0; } #hud .slot.up .g { left: 70px; top: 22px; }
#hud .slot.left { left: 12px; top: 72px; } #hud .slot.left .g { left: -8px; top: -20px; }
#hud .slot.right { left: 154px; top: 72px; } #hud .slot.right .g { right: -8px; top: -20px; }
#hud .slot.down { left: 83px; top: 144px; } #hud .slot.down .g { right: 70px; top: 22px; }
#hud .slot .tag { position: absolute; left: 0; right: 0; bottom: -17px; text-align: center; font-size: 11px; letter-spacing: .06em; color: #a89f88; white-space: nowrap; font-variant: small-caps; }
/* the cooldown sweep (W-17c ability): a dark conic veil that shrinks; a glint when ready */
#hud .slot .cd { position: absolute; left: 6px; top: 6px; width: 54px; height: 54px; border-radius: 3px; opacity: 0; --cd: 0deg;
  background: conic-gradient(from 0deg, rgba(4, 4, 6, 0) 0deg, rgba(4, 4, 6, 0) calc(360deg - var(--cd)), rgba(4, 4, 6, 0.72) calc(360deg - var(--cd))); }
#hud .slot.cool .cd { opacity: 1; }
#hud .slot .cd::after { content: ''; position: absolute; inset: 0; box-shadow: inset 0 0 0 1px rgba(255, 236, 190, 0.9), inset 0 0 14px rgba(255, 220, 160, 0.55); opacity: 0; }
#hud .slot.readyA .cd, #hud .slot.readyB .cd { opacity: 1; }
#hud .slot.readyA .cd::after { animation: hudReadyA .7s ease-out 1; }
#hud .slot.readyB .cd::after { animation: hudReadyB .7s ease-out 1; }
@keyframes hudReadyA { 0% { opacity: 1; } 100% { opacity: 0; } }
@keyframes hudReadyB { 0% { opacity: 1; } 100% { opacity: 0; } }
#hud .slot.denyA .cd::after, #hud .slot.denyB .cd::after { box-shadow: inset 0 0 0 1px rgba(220, 90, 70, 0.95), inset 0 0 12px rgba(200, 60, 40, 0.5); }
#hud .slot.denyA .cd::after { animation: hudReadyA .45s ease-out 1; }
#hud .slot.denyB .cd::after { animation: hudReadyB .45s ease-out 1; }
/* the torch held up: a warm glow; gone dark: a cold, dim slot */
#hud .slot.raised { box-shadow: 0 0 14px 2px rgba(255, 190, 110, 0.45); }
#hud .slot.dark .ic { opacity: .75; }
/* a thin meter at the bottom of a hand slot: the torch's fuel, the brittle sword's remaining blows */
#hud .slot .meter { position: absolute; left: 12px; right: 12px; bottom: -8px; height: 3px; contain: strict; background: rgba(4, 4, 5, 0.85); box-shadow: 0 0 0 1px rgba(154, 132, 86, 0.6); opacity: 0; }
#hud .slot .meter i { position: absolute; inset: 0; transform-origin: 0 50%; }
#hud .slot .meter.fuel, #hud .slot .meter.wear { opacity: 1; }
#hud .slot .meter.fuel i { background: linear-gradient(90deg, #8a4a1a, #e8a03a); }
#hud .slot .meter.fuel.low i { background: linear-gradient(90deg, #6a2a12, #c2502a); }
/* W-17e: the bow — the draw meter, the full draw's glow, the arrows left (the tow arrows in fire colour) */
#hud .slot .meter.draw { opacity: 1; height: 4px; bottom: -7px; box-shadow: 0 0 0 1px rgba(232, 214, 162, .6); }
#hud .slot .meter.draw i { background: linear-gradient(90deg, #8a7a4a, #f0d48a); }
#hud .slot .meter.draw.full i { background: linear-gradient(90deg, #f0d48a, #fff4d0); }
#hud .slot.left.drawn { box-shadow: 0 0 16px 4px rgba(255, 236, 180, .65); }
#hud .slot .tinder.ammo { color: #ece2c8; font-size: 14px; }
#hud .slot .tinder.ammo.fire { color: #ff9a4a; }
#hud .slot .tinder.ammo.out { color: #c2502a; }
#hud .skill .skc .gk { display: inline-block; vertical-align: middle; height: 15px; }
#hud .slot .meter.wear { height: 4px; }
#hud .slot .meter.wear i { background: repeating-linear-gradient(90deg, #cdbb8e 0 calc(12.5% - 2px), transparent calc(12.5% - 2px) 12.5%); }
#hud .slot .meter.wear.crack i { background: repeating-linear-gradient(90deg, #ff9a5a 0 calc(12.5% - 2px), transparent calc(12.5% - 2px) 12.5%); }
#hud .slot .tinder { position: absolute; left: 4px; bottom: 2px; font-size: 13px; color: #e8a03a; text-shadow: 0 1px 2px #000; font-variant-numeric: lining-nums; }
#hud .iname { position: absolute; left: 156px; top: 166px; width: 180px; height: 19px; contain: strict; font-size: 15px; color: #ece2c8; text-shadow: 0 1px 3px #000; white-space: nowrap; overflow: hidden; font-variant: small-caps; letter-spacing: .03em; }
#hud .use { position: absolute; left: 156px; top: 186px; width: 180px; height: 20px; contain: strict; font-size: 11px; color: #a89f88; white-space: nowrap; }
#hud .notice { position: absolute; left: 0; top: -64px; width: 420px; height: 24px; contain: strict; font-size: 16px; font-style: italic; color: #f0e2bd; text-shadow: 0 1px 3px #000, 0 0 8px #000; white-space: nowrap; opacity: 0;
  background: linear-gradient(90deg, rgba(8, 9, 12, 0.7), rgba(8, 9, 12, 0.4) 60%, transparent); padding-left: 10px; line-height: 24px; box-sizing: border-box; }
#hud .notice.na { animation: hudNoticeA 3.2s ease-in-out 1; }
#hud .notice.nb { animation: hudNoticeB 3.2s ease-in-out 1; }
@keyframes hudNoticeA { 0% { opacity: 0; transform: translateY(4px); } 10% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; } }
@keyframes hudNoticeB { 0% { opacity: 0; transform: translateY(4px); } 10% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; } }

/* --- the currencies --- */
#hud .br { position: absolute; right: 30px; bottom: 28px; width: 250px; height: 70px; transform: scale(var(--ui-scale, 1)); transform-origin: 100% 100%;
  background: radial-gradient(closest-side at 62% 55%, rgba(6, 6, 8, 0.5), rgba(6, 6, 8, 0.25) 60%, transparent); }
#hud .cur { position: absolute; right: 6px; width: 240px; height: 30px; contain: strict; display: flex; justify-content: flex-end; align-items: center; gap: 9px; }
#hud .cur.xp { top: 2px; } #hud .cur.tr { top: 36px; }
#hud .cur .lab { font-size: 13px; letter-spacing: .12em; color: #a89f88; font-variant: small-caps; }
#hud .cur .val { min-width: 64px; text-align: right; font-size: 22px; color: #f2e8cc; text-shadow: 0 1px 3px #000; font-variant-numeric: lining-nums tabular-nums; }
#hud .cur .ic48 { width: 22px; height: 22px; color: #c9b88a; }
#hud .cur .plus { position: absolute; right: 30px; top: -22px; font-size: 16px; color: var(--ui-gold, #e2c27a); opacity: 0; text-shadow: 0 1px 3px #000; font-variant-numeric: lining-nums; }
#hud .cur .plus.pa { animation: hudPlusA 1.6s ease-out 1; }
#hud .cur .plus.pb { animation: hudPlusB 1.6s ease-out 1; }
@keyframes hudPlusA { 0% { opacity: 0; transform: translateY(6px); } 15% { opacity: 1; transform: translateY(0); } 70% { opacity: 1; } 100% { opacity: 0; } }
@keyframes hudPlusB { 0% { opacity: 0; transform: translateY(6px); } 15% { opacity: 1; transform: translateY(0); } 70% { opacity: 1; } 100% { opacity: 0; } }
#hud .br.none { display: none; }

/* --- W-34c: the target name plate (danger colour) --- */
#hud .tgt { position: absolute; left: 50%; top: 26px; width: 420px; margin-left: -210px; height: 40px; contain: strict; text-align: center; transform: scale(var(--ui-scale, 1)); transform-origin: 50% 0; }
#hud .tgt[hidden] { display: none; }
#hud .tgt .tn { display: block; font-size: 18px; letter-spacing: .06em; font-variant: small-caps; color: var(--dg, #f1ece0); text-shadow: 0 1px 3px #000, 0 0 10px rgba(0, 0, 0, 0.9); }
#hud .tgt .ts { display: block; font-size: 12px; color: #b9ad8e; font-style: italic; text-shadow: 0 1px 2px #000; }
/* --- the boss bar: name plate, ornate bar, delayed band --- */
#hud .boss { position: absolute; left: 50%; bottom: 70px; width: 50vw; min-width: 560px; margin-left: max(-25vw, -280px); transform: scale(var(--ui-scale, 1)); transform-origin: 50% 100%; }
#hud .boss[hidden] { display: none; }
#hud .boss .name { height: 26px; contain: strict; font-size: 19px; letter-spacing: .08em; color: #f0e2bd; text-shadow: 0 1px 3px #000, 0 0 10px rgba(0, 0, 0, 0.9); padding-left: 44px; font-variant: small-caps;
  background: ${ORNAMENT.plate} 0 6px no-repeat; }
#hud .boss .phase { height: 22px; contain: strict; font-size: 15px; font-style: italic; color: #b4c8de; letter-spacing: .14em; padding-left: 44px; }
#hud .boss .bar { width: 100%; height: 10px; margin: 2px 0 0; }
#hud .boss .bar .fill { background: linear-gradient(90deg, #3e100c, #8e2a22 55%, #b0443a 94%, #d06a58); }
#hud .boss.p0 .bar { display: none; }
#hud .boss:not(.p0) .phase { display: none; }
#hud .boss.gate .bar { animation: hudGate .5s steps(2, end) infinite; }
@keyframes hudGate { 0% { filter: drop-shadow(0 0 4px rgba(220, 230, 245, 0.95)) brightness(1.35); } 100% { filter: none; } }

#hud .banner { position: absolute; left: 0; right: 0; top: 40%; height: 100px; contain: strict; text-align: center; font-size: 58px; letter-spacing: .3em; text-transform: uppercase; font-variant: small-caps; color: #b8463a; opacity: 0;
  text-shadow: 0 0 18px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9); background: linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.6) 30%, rgba(0, 0, 0, 0.6) 70%, transparent); line-height: 100px; }
#hud .banner.gold { color: #e2c27a; }
#hud .banner.big { font-size: 44px; letter-spacing: .16em; text-shadow: 0 0 24px rgba(226, 194, 122, .45), 0 0 18px rgba(0, 0, 0, .9), 0 0 2px rgba(0, 0, 0, .9); }

/* --- W-21c (K-30 / K-40): the spell's name and colour, the next spell, the costs on the stamina bar --- */
#hud .st .cost, #hud .st .tick { position: absolute; inset: 0; transform-origin: 0 50%; opacity: 0; }
#hud .st .cost { background: linear-gradient(180deg, color-mix(in srgb, var(--sp, #9fd4ff) 70%, white), var(--sp, #9fd4ff) 45%, color-mix(in srgb, var(--sp, #9fd4ff) 60%, black)); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .35); }
#hud .st.has-cost .cost { opacity: .92; }
#hud .st.over .cost { background: linear-gradient(180deg, #ff9a7a, #a03020); opacity: .85; }
#hud .st .tick { border-left: 2px solid #f0d48a; box-shadow: -1px 0 3px rgba(240, 212, 138, .9); }
#hud .st.has-tick .tick { opacity: .95; }
#hud .spname { position: absolute; left: -24px; top: -30px; width: 280px; height: 24px; contain: strict; text-align: center; font-size: 17px; line-height: 24px; letter-spacing: .05em; font-variant: small-caps;
  color: var(--sp, #e6dcc4); text-shadow: 0 1px 3px #000, 0 0 10px rgba(0, 0, 0, .9); white-space: nowrap; overflow: hidden; }
#hud .spnext { position: absolute; left: 47px; top: 4px; width: 30px; height: 30px; contain: strict; box-sizing: border-box; padding: 3px; opacity: .9;
  border: 1px solid rgba(154, 132, 86, .5); background: rgba(8, 9, 12, .65); color: var(--spn, #a89f88); }
#hud .spnext[hidden] { display: none; }
#hud .spnext .ic48 { width: 22px; height: 22px; }
#hud .slot.up .ic { color: var(--sp, #dccca0); }
#hud .slot.up:not(.off) { box-shadow: 0 0 14px 1px color-mix(in srgb, var(--sp, #dccca0) 55%, transparent); }
#hud .slot.up:not(.off) .ic { filter: drop-shadow(0 0 4px var(--sp, #fff)); }
#hud .slot.up.lasting, #hud .slot.left.lasting { box-shadow: 0 0 18px 4px rgba(244, 246, 255, .55); }
/* W-34b: the invocation's charge pips under the spell slot, its key glyph */
#hud .slot.up .pips { position: absolute; left: 0; right: 0; bottom: -11px; height: 8px; display: flex; justify-content: center; gap: 4px; pointer-events: none; }
#hud .slot.up .pips[hidden] { display: none; }
#hud .slot.up .pips i { width: 7px; height: 7px; border-radius: 50%; box-sizing: border-box; border: 1px solid color-mix(in srgb, var(--sp, #dccca0) 80%, black); background: rgba(8, 9, 12, .8); }
#hud .slot.up .pips i.on { background: var(--sp, #dccca0); box-shadow: 0 0 5px 1px color-mix(in srgb, var(--sp, #dccca0) 70%, transparent); }
#hud .slot.up .kk { font: bold 12px Georgia, serif; color: #f0e6c8; text-shadow: 0 1px 2px #000; }
/* the hands' names, the skill, the grip, the charge, the parry, the buff */
#hud .wn { position: absolute; top: 146px; width: 80px; height: 14px; contain: strict; text-align: center; font-size: 11.5px; line-height: 14px; letter-spacing: .03em; color: #cfc4a4; text-shadow: 0 1px 2px #000, 0 0 4px #000;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant: small-caps; }
#hud .wn.l { left: 5px; width: 76px; } #hud .wn.r { left: 149px; width: 78px; }
#hud .skill { position: absolute; left: 228px; top: 76px; width: 210px; height: 46px; contain: strict; }
/* --- W-34h: the belt line — the throw slot's throwable (icon, count) and the stealth slot's art (icon, its state) --- */
#hud .belt { position: absolute; left: 228px; top: 4px; width: 300px; height: 40px; contain: strict; font-size: 12px; color: #cfc4a6; }
#hud .belt .bi { position: absolute; top: 0; width: 146px; height: 40px; } /* (W-37: wider — the device glyphs on the sub line) */
#hud .belt .bi.th { left: 0; } #hud .belt .bi.sa { left: 152px; }
#hud .belt .bi .ic { position: absolute; left: 0; top: 4px; width: 32px; height: 32px; }
#hud .belt .bi .ic .ic48 { width: 32px; height: 32px; }
#hud .belt .bi .tx { position: absolute; left: 36px; top: 4px; right: 0; white-space: nowrap; overflow: hidden; text-shadow: 0 1px 2px #000; }
#hud .belt .bi .tx b { color: #f4ead0; font-weight: 600; }
#hud .belt .bi .sub { position: absolute; left: 36px; top: 19px; right: 0; font-size: 11px; color: #a89f88; white-space: nowrap; overflow: hidden; }
#hud .belt .bi .sub .pb, #hud .belt .bi .sub .k { font-size: 10px; }
#hud .belt .bi.on .ic { filter: drop-shadow(0 0 6px rgba(190, 230, 170, .8)); }
#hud .belt .bi.cool .ic { opacity: .45; }
#hud .belt[hidden], #hud .belt .bi[hidden] { display: none; }
#hud .skill .ski { position: absolute; left: 0; top: 4px; width: 34px; height: 34px; box-sizing: border-box; padding: 3px; color: #e8d6a2; border: 1px solid rgba(154, 132, 86, .65);
  background: radial-gradient(ellipse at 50% 40%, rgba(52, 46, 36, .86), rgba(9, 9, 11, .86)); }
#hud .skill .ski .ic48 { width: 26px; height: 26px; }
#hud .skill .skn { position: absolute; left: 42px; top: 4px; width: 168px; height: 18px; font-size: 14px; line-height: 18px; color: #ece2c8; text-shadow: 0 1px 3px #000; white-space: nowrap; overflow: hidden; font-variant: small-caps; letter-spacing: .03em; }
#hud .skill .skc { position: absolute; left: 42px; top: 22px; width: 168px; height: 15px; font-size: 12px; line-height: 15px; color: #c9d79a; text-shadow: 0 1px 2px #000; white-space: nowrap; font-variant-numeric: lining-nums tabular-nums; }
#hud .skill.none .ski, #hud .skill.none .skn { opacity: .45; }
/* W-34g: the "empowered" badge (a gold spark) on the skill icon while the focus covers the empowered art */
#hud .skill .ske { position: absolute; left: 22px; top: -4px; width: 18px; height: 18px; pointer-events: none; filter: drop-shadow(0 0 3px rgba(255, 214, 120, .8)); }
#hud .skill .ske .ic48 { width: 18px; height: 18px; }
#hud .skill.cool .skc { color: #a89f88; }
#hud .skill.cool .ski { opacity: .55; }
#hud .skill.readyA .ski, #hud .skill.readyB .ski { border-color: #fff0c0; }
#hud .skill.readyA .ski { animation: hudSkReadyA .8s ease-out 1; }
#hud .skill.readyB .ski { animation: hudSkReadyB .8s ease-out 1; }
@keyframes hudSkReadyA { 0% { box-shadow: 0 0 16px 5px rgba(255, 230, 160, .95); } 100% { box-shadow: 0 0 0 0 rgba(255, 230, 160, 0); } }
@keyframes hudSkReadyB { 0% { box-shadow: 0 0 16px 5px rgba(255, 230, 160, .95); } 100% { box-shadow: 0 0 0 0 rgba(255, 230, 160, 0); } }
#hud .slot .gr { position: absolute; right: -6px; top: -6px; width: 22px; height: 22px; box-sizing: border-box; padding: 2px; color: #f0d48a; border: 1px solid rgba(240, 212, 138, .7); background: rgba(8, 9, 12, .85); border-radius: 50%; }
#hud .slot .gr[hidden] { display: none; }
#hud .slot .gr .ic48 { width: 16px; height: 16px; }
#hud .slot.right.ch1 { box-shadow: 0 0 10px 2px rgba(255, 200, 110, .45); }
#hud .slot.right.ch2 { box-shadow: 0 0 16px 4px rgba(255, 200, 110, .65); }
#hud .slot.right.ch3 { box-shadow: 0 0 22px 6px rgba(255, 210, 120, .85); }
#hud .slot.right.ch3 .ic { filter: drop-shadow(0 0 5px #ffd890); }
#hud .slot.right.buff { box-shadow: 0 0 18px 4px rgba(184, 208, 255, .7); }
#hud .slot.right.buff .ic { filter: drop-shadow(0 0 5px #cfe0ff); color: #e6eeff; }
#hud .slot.left.parry { box-shadow: 0 0 20px 5px rgba(255, 240, 200, .9); }
#hud .slot.left.parry .ic { filter: drop-shadow(0 0 6px #fff4d0); color: #fff6dc; }
#hud .slot .meter.fuel, #hud .slot .meter.wear { height: 4px; bottom: -7px; }
#hud .slot .meter.fuel { box-shadow: 0 0 0 1px rgba(232, 160, 58, .6); }

/* --- W-21c (K-39): the pick-up window --- */
#hud .pick { position: absolute; right: 30px; bottom: 112px; width: 300px; height: 184px; contain: strict; transform: scale(var(--ui-scale, 1)); transform-origin: 100% 100%; }
#hud .pick .pe { position: absolute; right: 0; width: 300px; height: 42px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 0 12px 0 6px;
  background: linear-gradient(90deg, rgba(10, 10, 13, .55), rgba(10, 10, 13, .88)); box-shadow: 0 0 0 1px rgba(154, 132, 86, .75), 0 0 0 2px rgba(5, 5, 6, .9), 0 2px 8px rgba(0, 0, 0, .7);
  animation: hudPick 4.2s ease-in-out 1 forwards; }
#hud .pick .pe .ic48 { width: 32px; height: 32px; flex: 0 0 32px; color: #dccca0; }
#hud .pick .pe b { flex: 1 1 auto; font-weight: normal; font-size: 15px; color: #f0e6c8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 2px #000; }
#hud .pick .pe i { flex: 0 0 auto; font-style: normal; font-size: 16px; color: var(--ui-gold, #e2c27a); font-variant-numeric: lining-nums tabular-nums; }
@keyframes hudPick { 0% { opacity: 0; transform: translateX(20px); } 8% { opacity: 1; transform: none; } 82% { opacity: 1; } 100% { opacity: 0; } }
#hud .banner.ba { animation: hudBannerA 4.5s ease-in-out 1 forwards; }
#hud .banner.bb { animation: hudBannerB 4.5s ease-in-out 1 forwards; }
@keyframes hudBannerA { 0% { opacity: 0; transform: scale(.94); } 20% { opacity: 1; } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(1.05); } }
@keyframes hudBannerB { 0% { opacity: 0; transform: scale(.94); } 20% { opacity: 1; } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(1.05); } }
`;

/** How the HUD writes (TERV 8.1: DOM only on change, ≤ 10 Hz). */
export const HUD = Object.freeze({ everySteps: 6, minDelta: 0.004 });

/** HP / stamina bar length (px) from the maximum: the bar grows with the level (souls), clamped. */
export const barWidth = (kind, max) => (kind === 'hp' ? Math.round(Math.max(180, Math.min(440, 110 + max * 0.4))) : Math.round(Math.max(150, Math.min(380, 60 + max * 1.6))));

const ITEM_ICON = { flask: 'flask', athelas: 'athelas', honeyBread: 'bread' };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const BAR = (cls, heal) => `<div class="bar ${cls}"><i class="cap l"></i><div class="track"><div class="ghost"></div>${heal ? '<div class="heal"></div>' : ''}<div class="fill"></div><div class="tex"></div></div><i class="cap r"></i></div>`;
const SLOT = (pos, extra = '') => `<div class="slot ${pos}"><span class="cd"></span><span class="ic"></span>${extra}<span class="g"></span></div>`;
/** W-21c: the pick-up window's entries at a time, its life (frames: the CSS animation's 4.2 s) and the merge window. */
export const PICKUP = Object.freeze({ rows: 4, life: 252, merge: 180 });
/** W-21c (K-40): the weapon skill's stamina cost (combat/weapons.js abilityOf row, or the shield's parry / bash). */
function skillCost(key, f) {
  if (key === 'parry') return SHIELD_ROWS[f.off?.size || 'small']?.parry?.stam ?? 0;
  if (key === 'bash') return SHIELD_ROWS.bash?.stam ?? 0;
  return null;
}

export function createHud({ doc = document, bus, getHero, getCounters = null, ctx = null }) {
  installTheme(doc);
  if (!doc.getElementById('hud-css')) {
    const st = doc.createElement('style');
    st.id = 'hud-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.id = 'hud';
  root.innerHTML = `<div class="tl">${BAR('hp', true)}${BAR('st', false).replace('<div class="tex"></div>', '<div class="cost"></div><div class="tick"></div><div class="tex"></div>')}`
    + BAR('fo', false).replace('<div class="bar fo">', '<div class="bar fo" hidden>').replace('<div class="tex"></div>', '<div class="cost"></div><div class="tex"></div>') // (W-34f)
    + `<div class="status"><span class="story" hidden title="${esc(HUD_TEXT.storyHint)}">${iconOf('story')}</span></div></div>`
    + `<div class="bl"><div class="notice"></div><div class="spname"></div><div class="spnext" hidden></div>${SLOT('up off', `<span class="tag">${esc(HUD_TEXT.spell)}</span><span class="pips" hidden></span>`)}`
    + `${SLOT('left', '<span class="meter"><i></i></span><span class="tinder"></span>')}${SLOT('right', `<span class="meter"><i></i></span><span class="gr" hidden>${ICONS48.twoHand}</span>`)}`
    + `${SLOT('down', '<span class="n"></span>')}<div class="iname"></div><div class="use"></div>`
    + '<div class="belt" hidden><div class="bi th" hidden><span class="ic"></span><span class="tx"></span><span class="sub"></span></div><div class="bi sa" hidden><span class="ic"></span><span class="tx"></span><span class="sub"></span></div></div>'
    + '<div class="wn l"></div><div class="wn r"></div><div class="skill none"><span class="ski"></span><span class="ske" hidden></span><span class="skn"></span><span class="skc"></span></div></div>'
    + '<div class="pick"></div>'
    + `<div class="br none"><div class="cur xp"><span class="plus"></span><span class="lab">${esc(HUD_TEXT.xp)}</span><span class="val"></span>${iconOf('sigil')}</div>`
    + `<div class="cur tr"><span class="plus"></span><span class="lab">${esc(HUD_TEXT.treasure)}</span><span class="val"></span>${iconOf('coin')}</div></div>`
    + `<div class="boss" hidden><div class="name"></div><div class="phase"></div>${BAR('bb', false)}</div>`
    + '<div class="tgt" hidden><span class="tn"></span><span class="ts"></span></div>' // W-34c
    + '<div class="banner"></div>';
  doc.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const hpBar = q('.hp');
  const hpFill = q('.hp .fill');
  const hpGhost = q('.hp .ghost');
  const hpHeal = q('.hp .heal');
  const stBar = q('.st');
  const stFill = q('.st .fill');
  const stGhost = q('.st .ghost');
  const foBar = q('.fo'); // W-34f
  const foFill = q('.fo .fill');
  const foCost = q('.fo .cost');
  const storyEl = q('.status .story');
  const slots = { up: q('.slot.up'), left: q('.slot.left'), right: q('.slot.right'), down: q('.slot.down') };
  const slotIc = { up: q('.slot.up .ic'), left: q('.slot.left .ic'), right: q('.slot.right .ic'), down: q('.slot.down .ic') };
  const slotG = { up: q('.slot.up .g'), left: q('.slot.left .g'), right: q('.slot.right .g'), down: q('.slot.down .g') };
  const slotCd = { left: q('.slot.left .cd'), right: q('.slot.right .cd') };
  const meter = { left: q('.slot.left .meter'), right: q('.slot.right .meter') };
  const meterFill = { left: q('.slot.left .meter i'), right: q('.slot.right .meter i') };
  const tinderEl = q('.slot.left .tinder');
  const quickN = q('.slot.down .n');
  const iname = q('.iname');
  const useEl = q('.use');
  const noticeEl = q('.notice');
  const br = q('.br');
  const xpVal = q('.cur.xp .val');
  const xpPlus = q('.cur.xp .plus');
  const trVal = q('.cur.tr .val');
  const trPlus = q('.cur.tr .plus');
  const bossEl = q('.boss');
  const bossName = q('.boss .name');
  const bossPhase = q('.boss .phase');
  const bossBar = q('.boss .bar');
  const bossFill = q('.boss .fill');
  const bossGhost = q('.boss .ghost');
  const bannerEl = q('.banner');
  const tgtEl = q('.tgt'); // W-34c
  const tgtName = q('.tgt .tn');
  const tgtSub = q('.tgt .ts');
  const tgt = { key: '' };
  // W-21c
  const stCost = q('.st .cost');
  const stTick = q('.st .tick');
  const spName = q('.spname');
  const spNext = q('.spnext');
  const spTag = q('.slot.up .tag');
  const spPips = q('.slot.up .pips'); // W-34b
  const wnL = q('.wn.l');
  const wnR = q('.wn.r');
  const skillEl = q('.skill');
  const skIc = q('.skill .ski');
  const skName = q('.skill .skn');
  const skCost = q('.skill .skc');
  const skEmp = q('.skill .ske'); // W-34g
  skEmp.innerHTML = iconOf('empBadge');
  const grEl = q('.slot.right .gr');
  const pickEl = q('.pick');
  // W-34h: the belt line (the throwable, the stealth art)
  const beltEl = q('.belt');
  const beltTh = { el: q('.belt .th'), ic: q('.belt .th .ic'), tx: q('.belt .th .tx'), sub: q('.belt .th .sub'), key: '' };
  const beltSa = { el: q('.belt .sa'), ic: q('.belt .sa .ic'), tx: q('.belt .sa .tx'), sub: q('.belt .sa .sub'), key: '' };
  /** W-34h: the belt line — written only when its text / state key changes. */
  function updateBelt(f) {
    const th = f.throwStock && f.throwOwned ? (f.throwSel && (f.throwStock[f.throwSel] === null || f.throwStock[f.throwSel] > 0) ? f.throwSel : f.throwOwned.find((k) => f.throwStock[k] === null || f.throwStock[k] > 0) || f.throwSel) : null;
    const sa = f.stealthOwned && f.stealthSlot ? ctx?.combat?.stealth?.info(f) : null;
    const on = !!(th || sa);
    if (beltEl.hidden === on) beltEl.hidden = !on;
    const tk = th ? `${th}|${f.throwStock[th]}|${f.throwOwned.length}|${glyphGen}` : ''; // (W-37: + the device's glyphs)
    if (tk !== beltTh.key) {
      beltTh.key = tk;
      beltTh.el.hidden = !th;
      if (th) {
        const n = f.throwStock[th];
        beltTh.ic.innerHTML = iconHtml(SKILL_ICON[th] || th);
        beltTh.tx.innerHTML = `${esc(THROW_TEXT.names[th] || th)} <b>${n === null ? '∞' : n}</b>`;
        // W-37 (the controller review): the throw's own glyph, and the switch's when there is more than one throwable
        beltTh.sub.innerHTML = `${glyph('throwStone')}${f.throwOwned.length > 1 ? ` · ${glyph('throwNext')} ${esc(HUD_TEXT.beltNext || '')}` : ''}`;
      }
      stats.writes++;
    }
    const sk = sa ? `${sa.id}|${sa.active}|${Math.ceil(sa.cdLeft / 60)}|${sa.ready}|${sa.level}|${glyphGen}` : '';
    if (sk !== beltSa.key) {
      beltSa.key = sk;
      beltSa.el.hidden = !sa;
      if (sa) {
        beltSa.ic.innerHTML = iconHtml(SKILL_ICON[sa.id] || sa.id);
        beltSa.tx.innerHTML = `${esc(STEALTH_TEXT.names[sa.id] || sa.id)}`;
        // W-37: the art's glyph first (the pad: d-pad down held — HUD_TEXT.beltHold)
        const saState = sa.active ? HUD_TEXT.beltActive : sa.cdLeft > 0 ? `${Math.ceil(sa.cdLeft / 60)} mp` : sa.cost > 0 ? `fókusz ${sa.cost}` : '';
        const padNow = ctx?.input?.intent?.(0)?.device === 'pad';
        beltSa.sub.innerHTML = `${glyph('stealthArt')}${padNow ? ` ${esc(HUD_TEXT.beltHold || '')}` : ''}${saState ? ` · ${esc(saState)}` : ''}`;
        beltSa.el.classList.toggle('on', sa.active);
        beltSa.el.classList.toggle('cool', !sa.ready && !sa.active);
      }
      stats.writes++;
    }
  }

  const shown = {
    hp: -1, st: -1, flash: 0, counters: '', hpW: -1, stW: -1, story: null, heal: 0,
    right: undefined, left: undefined, quick: undefined, quickN: -1, spell: undefined, glyphs: '', xp: -1, tr: -1,
    plusXp: 0, plusTr: 0, boss: -1, bossName: '', bossPhase: -1, bossGate: false, banner: 0, notice: 0,
    cdSlot: null, cd: -1, ready: 0, deny: 0, raised: false, dark: false, meterL: '', meterR: '', fuel: -1, wear: -1, tinder: null,
    // W-21c
    spColor: '', spNext: undefined, cost: '', tick: '', wnL: undefined, wnR: undefined, skill: undefined, skillCd: null, skReady: 0, grip: null, charge: -1, parry: false,
    buff: false, lastingUp: false, lastingL: false, xpShown: -1, bannerKind: '',
    // W-34f
    foOn: false, fo: -1, foMax: -1, foFull: false, foEmp: -1, foCost: '',
  };
  const stats = {
    writes: 0, flashes: 0, lastFlashFrame: -1, glyphWrites: 0, maxWriteMs: 0, firstWriteMs: 0, updates: 0, writeMs: new Float32Array(32), writeN: 0,
    heals: 0, notices: [], cdWrites: 0,
    banners: [], pickups: 0, pickWrites: 0, skillReady: 0, parryFlashes: 0,
  };
  let flashPending = false;
  let glyphDirty = true;
  let glyphGen = 0; // W-37: bumped on a device / binding change (the belt line's keys include it)
  let last = -1e9;
  let frameNow = 0;
  let raisedOnce = false;
  const boss = { on: false, name: '', fighter: null, phase: 1, gate: false };

  const onNoStamina = () => {
    flashPending = true;
  };
  const onDevice = () => {
    glyphDirty = true;
    glyphGen++;
  };
  /** Is a bus event about the HUD's hero (player 0)? */
  const mine = (e) => {
    const f = getHero();
    return !!f && !!e && (e.id === f.id || (e.player != null && e.player === f.player));
  };
  const weaponName = (id) => {
    const f = getHero();
    const w = f?.main?.id === id ? f.main : null;
    return w?.hu || HUD_TEXT.weapon;
  };
  const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const offs = [
    bus.on('input:noStamina', onNoStamina), bus.on('combat:noStamina', onNoStamina), bus.on('input:device', onDevice),
    bus.on('progression:death', () => hud.banner(HUD_TEXT.death)), bus.on('sandbox:heroDied', () => hud.banner(HUD_TEXT.death)),
    bus.on('boss:bar', (e) => {
      if (e.op === 'show') hud.boss.show(e);
      else if (e.op === 'phase') hud.boss.phase(e.phase);
      else if (e.op === 'gate') hud.boss.gate(!!e.gate);
      else if (e.op === 'hide') hud.boss.hide();
      else if (e.op === 'banished') {
        hud.boss.hide();
        hud.banner(HUD_TEXT.banished, true);
      }
    }),
    // W-17c hooks: short notices above the cross (the hero's own events only)
    bus.on('combat:noTinder', (e) => mine(e) && hud.notice(HUD_TEXT.noTinder)),
    bus.on('hud:notice', (e) => e && e.text && hud.notice(e.text)), // W-17e: a system's short notice (the bow)
    // W-34f: the empowering / the finisher / TU-04 named above the cross
    bus.on('combat:focus', (e) => {
      if (!mine(e)) return;
      if (e.phase === 'empower') hud.notice(FOCUS_TEXT.empowered(FOCUS_TEXT.names[e.key] || e.key));
      else if (e.phase === 'finisher') hud.notice(FOCUS_TEXT.finisher(FOCUS_TEXT.finishers[e.key] || e.key));
      else if (e.phase === 'charge') hud.notice(FOCUS_TEXT.toCharge);
    }),
    bus.on('combat:torchOut', (e) => mine(e) && hud.notice(e.reason === 'fuel' ? HUD_TEXT.torchBurntOut : HUD_TEXT.torchSnuffed)),
    bus.on('combat:relight', (e) => mine(e) && hud.notice(HUD_TEXT.torchRelit)),
    bus.on('combat:weaponCrack', (e) => mine(e) && hud.notice(`${cap(weaponName(e.weapon))}: ${HUD_TEXT.weaponCrack}`)),
    bus.on('combat:weaponBreak', (e) => mine(e) && hud.notice(`${cap(WEAPONS[e.weapon]?.hu || HUD_TEXT.weapon)} ${HUD_TEXT.weaponBreak}`)),
    bus.on('combat:torchRaise', (e) => {
      if (!mine(e) || !e.up || raisedOnce) return;
      raisedOnce = true; // the first raise of a session explains itself; later raises only light the slot
      hud.notice(HUD_TEXT.torchRaise);
    }),
    bus.on('combat:abilityCooldown', (e) => mine(e) && deny()),
    bus.on('combat:abilityRefused', (e) => mine(e) && deny()),
    // W-17d: a refused spell explains itself (Wisdom, no use left), a switch names the new spell
    bus.on('combat:spellRefused', (e) => {
      if (!mine(e) || e.reason === 'staff') return;
      if (e.inv && INV_TEXT.refused[e.reason]) hud.notice(INV_TEXT.refused[e.reason]); // W-34b
      else if (SPELL_TEXT.refused[e.reason]) hud.notice(SPELL_TEXT.refused[e.reason]);
      else deny();
    }),
    // W-21c: the switch shows the new name above the cross (the notice line stays free for the warnings)
    // W-21c (K-39): the big gold banners — an elite / a boss falls; a fire lit for the first time
    bus.on('combat:phase', (e) => {
      if (e.phase !== 'death' || e.team !== 'enemy') return;
      const v = fighterById(e.id);
      const d = v?.def;
      if (!d || d.boss || v.summoned) return; // (the boss: boss:bar 'banished' → „Elűzve”)
      if (!(d.elite || BOSS_TEXT.names[d.id])) return;
      hud.banner(`${BOSS_TEXT.names[d.id] || HUD_TEXT.enemy} ${HUD_TEXT.defeated}`, true, 'big');
    }),
    bus.on('progression:rest', (e) => {
      if (!litKnown || !e || litKnown.has(e.fire)) return;
      litKnown.add(e.fire);
      hud.banner(HUD_TEXT.fireLit, true, 'big');
    }),
    // W-21c (K-39): the pick-up window
    bus.on('progression:loot', (e) => e && e.ok && hud.pickup(e.id, e.n ?? 1)),
  ];
  if (ctx?.settings?.onChange) offs.push(ctx.settings.onChange((section) => {
    if (section === 'input') {
      glyphDirty = true;
      glyphGen++;
    }
  }));

  /** A combat fighter by id (the banners; a rare event, not per frame). */
  function fighterById(id) {
    const F = ctx?.combat?.fighters || getHero()?.world?.fighters;
    if (!F) return null;
    for (let i = 0; i < F.length; i++) if (F[i].id === id) return F[i];
    return null;
  }
  /** The fires already lit (seeded at the first update; a rest at a fire not in it is a new one → the banner). */
  let litKnown = null;
  /** The pick-up window's entries { id, n, at } (newest last). */
  const picks = [];

  // --- data of the slots (from the fighter; the progression for the quick item / spells / currencies)
  const prog = () => ctx?.progression || null;
  const glyph = (cmd) => (ctx?.input ? ctx.input.glyph(cmd, 0) : '');
  function quickNow(f) {
    const p = prog();
    if (p) {
      const st = p.state;
      const id = st.equip.quick[st.equip.quickIdx] || 'flask';
      return { id, n: id === 'flask' ? f.flask : st.items[id] ?? 0 };
    }
    if (getCounters) {
      const c = getCounters();
      if (c) return { id: c.quick === 'kulacs' ? 'flask' : c.quick, n: c.count };
    }
    return { id: 'flask', n: f.flask ?? 0 };
  }
  function currencies() {
    const p = prog();
    if (p) return p.state;
    return getCounters ? getCounters() : null;
  }
  /** The icon key of the right hand (the brittle sword shows its crack from `crackAt`). */
  function rightKey(f, w) {
    if (!w) return 'fist';
    if (w.breaksAfter && (f.wear?.[w.id] ?? 0) >= (w.crackAt ?? w.breaksAfter)) return 'brittleCracked';
    return iconKeyFor(w.id, w.class);
  }
  /** The icon key of the left hand: the torch in the hand / on the belt / dark, else the item's own. */
  function leftKey(f, w) {
    if (!w) return 'empty';
    if (w.class === 'torch') {
      if (!torchLit(f)) return 'torchOut';
      return torchPlace(f) === 'belt' || !f.off ? 'torchBelt' : 'torch';
    }
    return iconKeyFor(w.id, w.class);
  }
  /** The spell slot: hud.spellSource (W-17d) or the first spell slot of the save (a placeholder until then). */
  function spellNow() {
    if (hud.spellSource) return hud.spellSource();
    const hf = getHero();
    if (hf && hf.inv) return invNow(hf); // W-34b: the Shire hero's invocations
    const hv = getHero()?.spellView; // W-17d: the hero's own (src/actors/player.js: the selected spell, its readiness)
    if (hv) return hv();
    const id = prog()?.state.equip.spells?.[0] || null;
    return id ? { hu: id, icon: 'spell', ready: false } : null;
  }
  /** W-34b: the selected invocation as the slot's content (one reused object; null: empty slot). */
  const INV_VIEW = { id: null, inv: true, hu: '', icon: 'empty', ready: false, charges: 0, max: 0, color: '' };
  function invNow(f) {
    const row = selectedInvocation(f);
    if (!row) return null;
    if (row.needs === 'torch' && torchMissing()) return null; // (W-64 leftover: hidden until a torch is owned)
    INV_VIEW.id = row.inv;
    INV_VIEW.hu = INV_TEXT.names[row.inv] || row.inv;
    INV_VIEW.icon = invIconKey(row.inv, INV_ICON); // (W-34e: its own painted icon)
    INV_VIEW.ready = invocationReady(f);
    INV_VIEW.charges = f.inv.charges[row.inv] ?? 0;
    INV_VIEW.max = row.charges;
    INV_VIEW.color = row.color;
    INV_VIEW.stam = row.stam;
    return INV_VIEW;
  }
  function writeGlyphs() {
    slotG.up.innerHTML = '';
    slotG.left.innerHTML = glyph('weaponLeft');
    slotG.right.innerHTML = glyph('weaponRight');
    slotG.down.innerHTML = glyph('itemNext');
    useEl.innerHTML = glyph('useItem');
    stats.glyphWrites++;
  }
  /** Restarts an animation by switching between two identical class names (no reflow). */
  function restart(el, a, b, key) {
    shown[key] = shown[key] === 1 ? 2 : 1;
    el.classList.remove(shown[key] === 1 ? b : a);
    el.classList.add(shown[key] === 1 ? a : b);
  }
  function deny() {
    const s = shown.cdSlot && slots[shown.cdSlot];
    if (s) restart(s, 'denyA', 'denyB', 'deny');
  }
  /** One framed bar: fill + delayed band (+ the heal glow on the gained segment). */
  function setBar(bar, fill, ghost, heal, from, to) {
    const up = to > from && from >= 0;
    bar.classList.toggle('up', up);
    fill.style.transform = `scaleX(${to.toFixed(3)})`;
    // the band: on a loss it keeps its value and drains after the hold (CSS); on a gain it follows at once
    ghost.style.transform = `scaleX(${Math.max(to, 0).toFixed(3)})`;
    if (heal && up && to - from > 0.01) {
      heal.style.transform = `translateX(${(from * 100).toFixed(2)}%) scaleX(${(to - from).toFixed(3)})`;
      restart(heal, 'ha', 'hb', 'heal');
      stats.heals++;
    }
  }

  const hud = {
    root,
    stats,
    shown,
    spellSource: null,
    /** Applies the hero's values to the DOM (rate-limited, on change only). */
    update(frame) {
      frameNow = frame;
      if (flashPending) {
        flashPending = false;
        restart(stBar, 'flashA', 'flashB', 'flash');
        stats.flashes++;
        stats.lastFlashFrame = frameNow;
        stats.writes++;
      }
      if (frame - last < HUD.everySteps) return;
      const f = getHero();
      if (!f) return;
      last = frame;
      updateBelt(f); // W-34h
      if (!litKnown && prog()) litKnown = new Set(prog().state.world?.litFires || []);
      const t0 = performance.now();
      const w0 = stats.writes;
      stats.updates++;
      // bars: length from the maximum (rare: level up), fill as a transform
      if (f.hpMax !== shown.hpW) {
        hpBar.style.width = `${barWidth('hp', f.hpMax)}px`;
        shown.hpW = f.hpMax;
        stats.writes++;
      }
      const stMax = f.stamina ? f.stamina.max : 0;
      if (stMax !== shown.stW) {
        stBar.style.width = `${barWidth('st', stMax)}px`;
        shown.stW = stMax;
        stats.writes++;
      }
      const hp = f.hpMax > 0 ? Math.max(0, f.hp / f.hpMax) : 0;
      const st = f.stamina ? Math.max(0, f.stamina.value / f.stamina.max) : 0;
      if (Math.abs(hp - shown.hp) > HUD.minDelta) {
        setBar(hpBar, hpFill, hpGhost, hpHeal, shown.hp, hp);
        shown.hp = hp;
        stats.writes++;
      }
      if (Math.abs(st - shown.st) > HUD.minDelta) {
        setBar(stBar, stFill, stGhost, null, shown.st, st);
        shown.st = st;
        stats.writes++;
      }
      // W-34f: the focus bar
      const F = f.focus || null;
      if (!!F !== shown.foOn) {
        foBar.hidden = !F;
        shown.foOn = !!F;
        stats.writes++;
      }
      if (F) {
        const max = FOCUS.max + (f.mods ? f.mods.focusMax : 0);
        if (max !== shown.foMax) {
          const w = Math.round(120 + max * 0.4);
          foBar.style.width = `${w}px`;
          foBar.style.setProperty('--fo-notch', `${(w * FOCUS.notch) / max}px`);
          shown.foMax = max;
          stats.writes++;
        }
        const v = Math.max(0, Math.min(1, F.value / max));
        if (Math.abs(v - shown.fo) > HUD.minDelta) {
          foFill.style.transform = `scaleX(${v.toFixed(4)})`;
          shown.fo = v;
          stats.writes++;
        }
        const full = F.value >= FOCUS.max - 1e-6;
        if (full !== shown.foFull) {
          foBar.classList.toggle('full', full);
          shown.foFull = full;
          stats.writes++;
        }
        if (F.flashUntil > frame - EMPOWER.flashFrames && F.flashUntil !== shown.foEmp) {
          const odd = (stats.foFlashes = (stats.foFlashes || 0) + 1) % 2;
          foBar.classList.remove(odd ? 'empB' : 'empA');
          foBar.classList.add(odd ? 'empA' : 'empB');
          shown.foEmp = F.flashUntil;
          stats.writes++;
        }
        // the empowered art's cost band (from the value down), while it is covered
        const cost = f.world?.focus ? f.world.focus.artCost(f) : EMPOWER.artCost;
        const ck = F.value >= cost ? `${((F.value - cost) / max).toFixed(3)}|${(cost / max).toFixed(3)}` : '';
        if (ck !== shown.foCost) {
          if (ck) {
            const [a, b] = ck.split('|');
            foCost.style.transform = `translateX(${(+a * 100).toFixed(1)}%) scaleX(${b})`;
          }
          foBar.classList.toggle('has-cost', !!ck);
          shown.foCost = ck;
          stats.writes++;
        }
      }
      const story = (prog()?.state.difficulty || f.difficulty?.id) === 'story';
      if (story !== shown.story) {
        storyEl.hidden = !story;
        shown.story = story;
        stats.writes++;
      }
      // the equipment cross
      if (glyphDirty) {
        glyphDirty = false;
        writeGlyphs();
        stats.writes++;
      }
      const right = f.main || null;
      const rKey = rightKey(f, right);
      const rId = `${right?.id ?? ''}|${rKey}`;
      if (rId !== shown.right) {
        slotIc.right.innerHTML = iconOf(rKey);
        slots.right.title = right?.hu || HUD_TEXT.empty;
        shown.right = rId;
        stats.writes++;
      }
      const left = f.off || f.offStowed || null;
      const lKey = leftKey(f, left);
      const leftId = left ? `${left.id}${f.off ? '' : ':stowed'}|${lKey}` : null;
      if (leftId !== shown.left) {
        slotIc.left.innerHTML = iconOf(lKey);
        slots.left.classList.toggle('off', !f.off);
        slots.left.classList.toggle('dark', lKey === 'torchOut');
        shown.left = leftId;
        stats.writes++;
      }
      // the torch: raised glow, fuel meter, tinder left when it is dark
      const isTorch = left?.class === 'torch';
      const raised = isTorch && !!f.act && torchRaised(f);
      if (raised !== shown.raised) {
        slots.left.classList.toggle('raised', raised);
        shown.raised = raised;
        stats.writes++;
      }
      const fuelMax = f.torchFuelMax ?? left?.burnSeconds ?? 300;
      const fuel = isTorch && f.torchFuel != null ? Math.max(0, Math.min(1, f.torchFuel / fuelMax)) : -1;
      if (Math.abs(fuel - shown.fuel) > 0.01 || (fuel < 0) !== (shown.fuel < 0)) {
        const cls = fuel < 0 ? '' : fuel < 0.2 ? 'fuel low' : 'fuel';
        if (cls !== shown.meterL) {
          meter.left.className = `meter ${cls}`;
          shown.meterL = cls;
        }
        if (fuel >= 0) meterFill.left.style.transform = `scaleX(${fuel.toFixed(3)})`;
        shown.fuel = fuel;
        stats.writes++;
      }
      // W-17e: the bow — the arrows left on the tinder's place (the tow arrows when they are on the string)
      const isBow = left?.class === 'bow' && !!f.off;
      const q = isBow ? f.quiver : null;
      const fireOn = !!(q && q.fireSel && q.fire > 0);
      const ammo = q ? (fireOn ? q.fire : q.arrows) : 0;
      const tinder = isBow ? `${fireOn ? 'f' : 'a'}${ammo}` : isTorch && lKey === 'torchOut' && f.tinder != null ? String(f.tinder) : '';
      if (tinder !== shown.tinder) {
        tinderEl.textContent = isBow ? String(ammo) : tinder;
        tinderEl.className = isBow ? `tinder ammo${fireOn ? ' fire' : ''}${ammo <= 0 ? ' out' : ''}` : 'tinder';
        tinderEl.title = isBow ? (fireOn ? BOW_TEXT.fireArrows : BOW_TEXT.arrows) : '';
        shown.tinder = tinder;
        stats.writes++;
      }
      const drawV = isBow && f.world?.bow && f.bowAim?.on ? f.world.bow.drawOf(f) : -1;
      const drawK = drawV < 0 ? -1 : Math.round(drawV * 40) / 40;
      if (drawK !== shown.draw) {
        if (drawK >= 0 || shown.draw >= 0) {
          const cls = drawK < 0 ? '' : drawK >= 1 ? 'draw full' : 'draw';
          meter.left.className = `meter ${cls}`;
          shown.meterL = cls;
          if (drawK >= 0) meterFill.left.style.transform = `scaleX(${Math.max(0.02, drawK).toFixed(3)})`;
          slots.left.classList.toggle('drawn', drawK >= 1);
          if (drawK < 0) shown.fuel = -2; // (the torch's meter writes again when it comes back)
        }
        shown.draw = drawK;
        stats.writes++;
      }
      // the brittle sword: remaining blows as pips (cracked: hot colour)
      const wearN = right?.breaksAfter ? f.wear?.[right.id] ?? 0 : -1;
      if (wearN !== shown.wear) {
        const cls = wearN < 0 ? '' : wearN >= (right.crackAt ?? right.breaksAfter) ? 'wear crack' : 'wear';
        meter.right.className = `meter ${cls}`;
        shown.meterR = cls;
        // the pips are clipped, not scaled (a scaled pattern would squeeze them)
        if (wearN >= 0) meterFill.right.style.clipPath = `inset(0 ${(Math.min(1, wearN / right.breaksAfter) * 100).toFixed(1)}% 0 0)`;
        shown.wear = wearN;
        stats.writes++;
      }
      // the weapon ability's cooldown (W-17c): a sweep on the hand that owns it, a glint when ready again
      // (W-17e: the bow's art — artPinShot's 6 s on the left hand)
      const bowIn = hasBow(f);
      const ab = bowIn ? bowAbOf(f) : abilityOf(f);
      const cdSlot = ab ? (ab.hand === 'off' ? 'left' : 'right') : null;
      const wait = bowIn ? Math.max(0, bowArtCdUntil(f) - (f.world?.frame ?? frame)) : ab ? abilityWait(f, ab.key, f.world?.frame ?? frame) : 0;
      const cdv = ab && wait > 0 ? Math.min(1, wait / Math.max(1, abilityCooldown(ab.row))) : 0;
      if (cdSlot !== shown.cdSlot) {
        if (shown.cdSlot) slots[shown.cdSlot].classList.remove('cool');
        shown.cdSlot = cdSlot;
        shown.cd = -1;
      }
      if (cdSlot && Math.abs(cdv - shown.cd) > 0.005) {
        const s = slots[cdSlot];
        if (cdv > 0) {
          slotCd[cdSlot].style.setProperty('--cd', `${(cdv * 360).toFixed(1)}deg`);
          if (shown.cd <= 0) s.classList.add('cool');
          stats.cdWrites++;
        } else {
          s.classList.remove('cool');
          slotCd[cdSlot].style.setProperty('--cd', '0deg');
          if (shown.cd > 0) restart(s, 'readyA', 'readyB', 'ready');
        }
        shown.cd = cdv;
        stats.writes++;
      }
      const qn = quickNow(f);
      const qKey = qn.id === 'flask' && qn.n <= 0 ? 'flaskEmpty' : ITEM_ICON[qn.id] || 'flask';
      if (`${qn.id}|${qKey}` !== shown.quick) {
        slotIc.down.innerHTML = iconOf(qKey);
        iname.textContent = ITEMS[qn.id]?.hu || qn.id;
        shown.quick = `${qn.id}|${qKey}`;
        stats.writes++;
      }
      if (qn.n !== shown.quickN) {
        quickN.textContent = String(qn.n);
        slots.down.classList.toggle('off', qn.n <= 0);
        shown.quickN = qn.n;
        stats.writes++;
      }
      const sp = spellNow();
      const spKey = sp ? `${sp.hu}|${sp.ready ? 1 : 0}|${sp.inv ? `${sp.charges}/${sp.max}` : ''}` : f.inv ? 'inv-empty' : null;
      if (spKey !== shown.spell) {
        slotIc.up.innerHTML = sp ? iconOf(sp.icon || 'spell') : iconOf('empty');
        slots.up.classList.toggle('off', !sp || !sp.ready);
        slots.up.title = sp ? sp.hu : f.inv ? INV_TEXT.hudEmpty : HUD_TEXT.spellEmpty;
        if (sp && sp.ready) slotG.up.innerHTML = sp.inv ? glyph('invoke') : glyph('offhand'); // (W-34g: the real binding; W-37: no fixed "B" fallback)
        else slotG.up.innerHTML = '';
        // W-34b: the charge pips (filled = left)
        if (sp && sp.inv) {
          let h = '';
          for (let i = 0; i < sp.max; i++) h += `<i class="${i < sp.charges ? 'on' : ''}"></i>`;
          spPips.innerHTML = h;
          spPips.hidden = false;
        } else spPips.hidden = true;
        // W-21c (K-30): the name above the cross in the spell's colour; the slot's tag only while empty
        const row = sp && sp.id ? (sp.inv ? INVOCATIONS[sp.id] : SPELLS[sp.id]) : null;
        const col = row?.color || '';
        if (col !== shown.spColor) {
          if (col) root.style.setProperty('--sp', col);
          else root.style.removeProperty('--sp');
          shown.spColor = col;
        }
        spName.textContent = sp ? cap(sp.hu) : '';
        spTag.textContent = sp ? '' : f.inv ? INV_TEXT.hudEmpty : HUD_TEXT.spell;
        shown.spell = spKey;
        stats.writes++;
      }
      // the next spell's preview (the next filled slot after the selected one)
      const nx = f.inv ? nextInvocation(f) : nextSpell(f);
      if (nx !== shown.spNext) {
        spNext.hidden = !nx;
        if (nx && f.inv) {
          // W-34b: the next invocation's preview
          spNext.innerHTML = iconOf(invIconKey(nx, INV_ICON));
          spNext.style.setProperty('--spn', INVOCATIONS[nx]?.color || '#a89f88');
          spNext.title = INV_TEXT.names[nx] || nx;
        } else if (nx) {
          spNext.innerHTML = iconOf(SPELLS[nx]?.icon || 'spell');
          spNext.style.setProperty('--spn', SPELLS[nx]?.color || '#a89f88');
          spNext.title = SPELL_TEXT.names[nx] || nx;
        }
        shown.spNext = nx;
        stats.writes++;
      }
      // the costs on the stamina bar: the selected spell's band (with a staff), the weapon skill's tick
      const stMaxV = f.stamina ? f.stamina.max : 0;
      const spRow = sp && sp.id && sp.inv ? invRow(sp.id, f.inv.level[sp.id] ?? 1) : sp && sp.id && catalystOf(f) ? SPELLS[sp.id] : null; // (W-34b: an invocation's cost)
      let costKey = '';
      if (spRow && stMaxV > 0) {
        const c = Math.min(1, spRow.stam / stMaxV);
        const from = Math.max(0, st - c);
        const over = st < c;
        costKey = `${from.toFixed(3)}|${(st - from).toFixed(3)}|${over ? 1 : 0}`;
        if (costKey !== shown.cost) {
          stCost.style.transform = `translateX(${(from * 100).toFixed(2)}%) scaleX(${Math.max(0.002, st - from).toFixed(3)})`;
          stBar.classList.toggle('over', over);
        }
      }
      if (costKey !== shown.cost) {
        stBar.classList.toggle('has-cost', !!costKey);
        if (!costKey) stBar.classList.remove('over');
        shown.cost = costKey;
        stats.writes++;
      }
      const sk = skillNow(f);
      let tickKey = '';
      if (sk && sk.cost > 0 && stMaxV > 0) tickKey = Math.max(0, st - sk.cost / stMaxV).toFixed(3);
      if (tickKey !== shown.tick) {
        stBar.classList.toggle('has-tick', !!tickKey);
        if (tickKey) stTick.style.transform = `translateX(${(+tickKey * 100).toFixed(2)}%)`;
        shown.tick = tickKey;
        stats.writes++;
      }
      // the hands' names (with the upgrade), the skill line, the grip badge
      const nR = right ? `${cap(right.hu)}${f.upgrade ? ` +${f.upgrade}` : ''}` : '';
      if (nR !== shown.wnR) {
        wnR.textContent = nR;
        shown.wnR = nR;
        stats.writes++;
      }
      const nL = left ? `${cap(left.hu)}${f.off && f.offUpgrade ? ` +${f.offUpgrade}` : ''}` : '';
      if (nL !== shown.wnL) {
        wnL.textContent = nL;
        shown.wnL = nL;
        stats.writes++;
      }
      // (W-17e: the bow's line carries the pad / key glyphs: LT held + RT)
      const bowHint = sk && (sk.key === 'artPinShot' || sk.key === 'artDoubleShot') ? `${glyph('skill')}+${glyph('heavy')}` : '';
      const skPlus = sk && f.artPlus && f.artPlus[sk.key] ? f.artPlus[sk.key].plus | 0 : 0; // (W-21d: the art item's +N)
      const skLv = sk && sk.key === 'artDoubleShot' && doubleLevelOf(f) > 1 ? ` ${'I'.repeat(doubleLevelOf(f))}` : ''; // (W-74: II / III)
      const skKey = sk ? `${sk.key}|${sk.cost}|${bowHint}|${skPlus}|${skLv}` : '';
      if (skKey !== shown.skill) {
        skillEl.classList.toggle('none', !sk);
        skIc.innerHTML = iconOf(sk ? SKILL_ICON[sk.key] || 'empty' : 'empty');
        skName.textContent = sk ? cap(SKILL_TEXT.names[sk.key] || sk.key) + skLv + (skPlus ? ` +${skPlus}` : '') : cap(HUD_TEXT.noSkill);
        if (bowHint) skCost.innerHTML = `<span class="gk">${bowHint}</span> ${sk.cost} ${HUD_TEXT.stamina}`;
        else skCost.textContent = sk && sk.cost > 0 ? `${sk.cost} ${HUD_TEXT.stamina}` : '';
        shown.skill = skKey;
        shown.skillCd = null;
        stats.writes++;
      }
      // W-34g: the empowered badge — the focus covers the empowered art (TERV-2b 3.1: 40, PE-12 30)
      const empOn = !!(sk && f.focus && f.world?.focus && f.focus.value >= f.world.focus.artCost(f));
      if (empOn !== shown.skEmp) {
        skEmp.hidden = !empOn;
        shown.skEmp = empOn;
        stats.writes++;
      }
      const skCool = !!(sk && sk.key === ab?.key && cdv > 0);
      if (sk && skCool !== shown.skillCd) {
        skillEl.classList.toggle('cool', skCool);
        if (shown.skillCd === true && !skCool) {
          restart(skillEl, 'readyA', 'readyB', 'skReady');
          stats.skillReady++;
        }
        shown.skillCd = skCool;
        stats.writes++;
      }
      const grip = !!right && (f.twoHand || twoHandOnly(right));
      if (grip !== shown.grip) {
        grEl.hidden = !grip;
        grEl.title = HUD_TEXT.twoHand;
        shown.grip = grip;
        stats.writes++;
      }
      // the charge glow (3 steps), the parry window, the buff glow, the staff light's glow
      const a = f.act;
      const charging = !!a && a.kind === 'attack' && a.charging;
      if (charging && shown.chargeFrom == null) shown.chargeFrom = frame;
      if (!charging) shown.chargeFrom = null;
      const ch = charging ? Math.min(3, 1 + (((frame - shown.chargeFrom) / 10) | 0)) : 0;
      if (ch !== shown.charge) {
        slots.right.classList.remove('ch1', 'ch2', 'ch3');
        if (ch) slots.right.classList.add(`ch${ch}`);
        shown.charge = ch;
        stats.writes++;
      }
      const par = !!a && isParrying(f);
      if (par !== shown.parry) {
        slots.left.classList.toggle('parry', par);
        if (par) stats.parryFlashes++;
        shown.parry = par;
        stats.writes++;
      }
      const now = f.world?.frame ?? frame;
      const buff = !!(f.ward && now < f.ward.until);
      if (buff !== shown.buff) {
        slots.right.classList.toggle('buff', buff);
        shown.buff = buff;
        stats.writes++;
      }
      const lasting = f.staffGlowUntil > now;
      const lUp = lasting && !!sp;
      const lL = lasting && left?.class === 'staff' && !!f.off;
      if (lUp !== shown.lastingUp || lL !== shown.lastingL) {
        slots.up.classList.toggle('lasting', lUp);
        slots.left.classList.toggle('lasting', lL);
        shown.lastingUp = lUp;
        shown.lastingL = lL;
        stats.writes++;
      }
      // the pick-up window: expired entries leave
      if (picks.length && frame - picks[0].at > PICKUP.life) {
        while (picks.length && frame - picks[0].at > PICKUP.life) picks.shift();
        drawPicks();
      }
      // the currencies
      const c = currencies();
      if (c) {
        if (shown.xp < 0) br.classList.remove('none');
        if (c.xp !== shown.xp) {
          if (shown.xp >= 0 && c.xp > shown.xp) plus(xpPlus, c.xp - shown.xp, 'plusXp');
          // W-21c (K-31): a gain ticks up over ~1 s (the motes stream in meanwhile); a loss / the first value at once
          if (shown.xpShown < 0 || c.xp < shown.xp) shown.xpShown = c.xp;
          shown.xpStep = Math.max(1, Math.ceil((c.xp - shown.xpShown) / 8)); // (a linear tick: 8 updates, ~0.8 s)
          shown.xp = c.xp;
          stats.writes++;
        }
        if (shown.xpShown !== c.xp) {
          const step = shown.xpStep || 1;
          shown.xpShown = Math.min(c.xp, shown.xpShown + step);
          xpVal.textContent = String(shown.xpShown);
          stats.writes++;
        } else if (xpVal.textContent !== String(c.xp)) xpVal.textContent = String(c.xp);
        if (c.treasure !== shown.tr) {
          if (shown.tr >= 0 && c.treasure > shown.tr) plus(trPlus, c.treasure - shown.tr, 'plusTr');
          trVal.textContent = String(c.treasure);
          shown.tr = c.treasure;
          stats.writes++;
        }
      }
      // the boss bar
      if (boss.on && boss.fighter && boss.phase > 0) {
        const b = boss.fighter.hpMax > 0 ? Math.max(0, boss.fighter.hp / boss.fighter.hpMax) : 0;
        if (Math.abs(b - shown.boss) > HUD.minDelta) {
          bossBar.classList.toggle('up', b > shown.boss && shown.boss >= 0);
          bossFill.style.transform = `scaleX(${b.toFixed(4)})`;
          bossGhost.style.transform = `scaleX(${b.toFixed(4)})`;
          shown.boss = b;
          stats.writes++;
        }
      }
      // (the first update builds every slot: its cost is the set-up, kept apart)
      if (stats.updates === 1) stats.firstWriteMs = performance.now() - t0;
      else if (stats.writes !== w0) {
        const ms = performance.now() - t0;
        stats.maxWriteMs = Math.max(stats.maxWriteMs, ms);
        stats.writeMs[stats.writeN++ & 31] = ms; // the last 32 write batches (QA: median / max)
      }
    },
    /** QA: is the stamina bar flashing now (an animation class set within the last 2 × 12 frames)? */
    flashing() {
      return shown.flash !== 0 && frameNow - stats.lastFlashFrame < STAMINA.flashFrames * 2 * STAMINA.flashes;
    },
    boss: {
      /** { name, fighter, phase = 1 }: phase 0 shows the name only (TERV 6.8 „Ének”). */
      show({ name = '', fighter = null, phase = 1, color = '' } = {}) {
        boss.on = true;
        boss.name = name;
        boss.fighter = fighter;
        bossName.textContent = name;
        bossName.style.color = color; // W-34c: the gate danger colour ('' = the default)
        bossPhase.textContent = phase === 0 ? `— ${BOSS_TEXT.phase0} —` : '';
        hud.boss.phase(phase);
        hud.boss.gate(false);
        bossEl.hidden = false;
        shown.boss = -1;
        stats.writes++;
      },
      phase(n) {
        boss.phase = n;
        bossEl.classList.toggle('p0', n === 0);
        if (n === 0) bossPhase.textContent = `— ${BOSS_TEXT.phase0} —`;
        shown.bossPhase = n;
        shown.boss = -1;
      },
      /** The HP gate (TERV 6.8: 35 % / 15 % until a light shaft is open): the bar flashes silver. */
      gate(on) {
        boss.gate = !!on;
        bossEl.classList.toggle('gate', boss.gate);
        shown.bossGate = boss.gate;
      },
      hide() {
        boss.on = false;
        boss.fighter = null;
        bossEl.hidden = true;
      },
      get state() {
        return { on: boss.on, name: boss.name, phase: boss.phase, gate: boss.gate, shown: shown.boss };
      },
    },
    /** A centred banner („Elestél”, „Elűzve”), fading by itself. gold: the victory colour; kind 'big': W-21c's gold one. */
    banner(text, gold = false, kind = '') {
      bannerEl.textContent = text;
      bannerEl.classList.toggle('gold', !!gold);
      bannerEl.classList.toggle('big', kind === 'big');
      restart(bannerEl, 'ba', 'bb', 'banner');
      stats.banners.push(text);
      if (stats.banners.length > 8) stats.banners.shift();
      stats.writes++;
    },
    /** W-21c (K-39): an entry of the pick-up window (the same item within PICKUP.merge frames adds to its count). */
    pickup(id, n = 1) {
      const last = picks[picks.length - 1];
      if (last && last.id === id && frameNow - last.at < PICKUP.merge) {
        last.n += n;
        last.at = frameNow;
        last.v++;
      } else {
        picks.push({ id, n, at: frameNow, v: 0 });
        while (picks.length > PICKUP.rows) picks.shift();
      }
      stats.pickups++;
      drawPicks();
    },
    get picks() {
      return picks;
    },
    /** W-34c: the target's name plate in its gate-danger colour (writes only on change). */
    target: {
      set({ name = '', color = '', sub = '' } = {}) {
        const key = `${name}|${color}|${sub}`;
        if (key === tgt.key) return;
        tgt.key = key;
        tgtName.textContent = name;
        tgtSub.textContent = sub;
        tgtEl.style.setProperty('--dg', color || '#f1ece0');
        tgtEl.hidden = !name;
        stats.writes++;
      },
      clear() {
        if (!tgt.key) return;
        tgt.key = '';
        tgtEl.hidden = true;
        stats.writes++;
      },
      get state() {
        return { on: !tgtEl.hidden, name: tgtName.textContent, color: tgtEl.style.getPropertyValue('--dg'), sub: tgtSub.textContent };
      },
    },
    /** A short line above the equipment cross (W-17c events), fading by itself. */
    notice(text) {
      noticeEl.textContent = text;
      restart(noticeEl, 'na', 'nb', 'notice');
      stats.notices.push(text);
      if (stats.notices.length > 16) stats.notices.shift();
      stats.writes++;
    },
    /** Glyphs are rewritten on the next update (device change, rebinding). */
    refreshGlyphs() {
      glyphDirty = true;
    },
    setVisible(on) {
      root.hidden = !on;
    },
    /** The legacy one-line counters (W-19) — kept for callers that read it; the cross and the corner replace it. */
    counterLine() {
      const c = currencies();
      return c ? `${HUD_TEXT.xp} ${c.xp} · ${HUD_TEXT.treasure} ${c.treasure}` : '';
    },
    dispose() {
      for (const off of offs) off();
      root.remove();
    },
  };
  /** The pick-up window (a rare event: rebuilt whole; each entry's own fade animation restarts with it). */
  function drawPicks() {
    let h = '';
    for (let i = 0; i < picks.length; i++) {
      const p = picks[i];
      const name = WEAPONS[p.id]?.hu || ARMOUR[p.id]?.hu || ITEMS[p.id]?.hu || p.id;
      const age = Math.max(0, frameNow - p.at) / 60;
      h += `<div class="pe" style="bottom:${(picks.length - 1 - i) * 46}px;animation-delay:-${age.toFixed(2)}s">${iconOf(iconKeyFor(p.id))}<b>${esc(cap(name))}</b><i>${p.n > 1 ? `+${p.n}` : ''}</i></div>`;
    }
    pickEl.innerHTML = h;
    stats.pickWrites++;
    stats.writes++;
  }
  /** W-34b: the next filled invocation slot after the selected one (null: none / the same). */
  function nextInvocation(f) {
    const sl = f.inv.slots;
    const n = sl.length;
    const i0 = f.inv.idx ?? 0;
    const noTorch = torchMissing();
    for (let k = 1; k < n; k++) {
      const id = sl[(i0 + k) % n];
      if (noTorch && INVOCATIONS[id]?.needs === 'torch') continue; // (W-64 leftover: no torch owned yet)
      if (id && id !== sl[i0]) return id;
    }
    return null;
  }
  /**
   * W-64 leftover: the Shire's empty start — before the Bag End pack the hero owns no torch, so an invocation that needs
   * one (Lángcsóva a fáklyából) is not shown. False without a save record (the other pages: unchanged).
   */
  function torchMissing() {
    const st = prog()?.state;
    if (!st || !Array.isArray(st.owned)) return false;
    for (const id of st.owned) if (WEAPONS[id]?.class === 'torch') return false;
    const left = st.equip?.left;
    if (Array.isArray(left)) for (const id of left) if (id && WEAPONS[id]?.class === 'torch') return false;
    return true;
  }
  /** W-21c: the next filled spell slot after the selected one (null: none / the same). */
  function nextSpell(f) {
    const sl = f.spellSlots;
    if (!sl || sl.length < 2) return null;
    const n = sl.length;
    const i0 = f.spellIdx ?? 0;
    for (let k = 1; k < n; k++) {
      const id = sl[(i0 + k) % n];
      if (id && id !== sl[i0]) return id;
    }
    return null;
  }
  /** W-21c (K-40): the skill shown beside the right slot { key, cost } (null: none) — one object per key, cached. */
  const skillCache = new Map();
  function skillNow(f) {
    if (hasBow(f)) return bowArtOf(f) === 'artDoubleShot' ? DOUBLE_SKILL : BOW_SKILL; // W-17e: the bow's art (RT while aiming; W-74 the chosen one)
    const ab = abilityOf(f);
    let key = null;
    let cost = 0;
    if (ab) {
      key = ab.key;
      cost = ab.row?.stam ?? 0;
    } else if (isShield(f.off) && !f.twoHand) {
      key = f.skillMode === 'bash' ? 'bash' : 'parry';
      cost = skillCost(key, f);
    } else if (catalystOf(f) && f.main?.class === 'staff') {
      key = 'spells';
      cost = 0;
    }
    if (!key) return null;
    const k = `${key}|${cost}`;
    let o = skillCache.get(k);
    if (!o) {
      o = Object.freeze({ key, cost });
      skillCache.set(k, o);
    }
    return o;
  }
  function plus(el, n, key) {
    el.textContent = `+${n}`;
    restart(el, 'pa', 'pb', key);
  }
  // W-61: the map (M / View) and the corner minimap — only on pages whose area has a baked map (src/ui/map.js)
  if (ctx?.loop?.onFrame) {
    import('./map.js').then((m) => {
      hud.map = root.isConnected ? m.mountMap({ doc, bus, ctx, getHero }) : null;
      if (hud.map) {
        hud.map.setNotice((t) => hud.notice(t));
        offs.push(() => hud.map.dispose());
      }
    }).catch((e) => console.warn('map:', e));
  }
  // W-58: the oath chip in the status row (src/ui/oath-hud.js — Shire saves with an active oath; DOM writes on its events only)
  if (ctx) {
    import('./oath-hud.js').then((m) => {
      const o = root.isConnected ? m.attachOathHud({ doc, bus, ctx, row: root.querySelector('.status'), notice: (t) => hud.notice(t) }) : null;
      if (o) offs.push(() => o.dispose());
    }).catch((e) => console.warn('oath hud:', e));
  }
  return hud;
}
