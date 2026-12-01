// The pack's leader (W-13f; K-48): a bigger, older wolf [értelmezés] — the same AI (src/actors/ai/wolf.js) and the
// same model scaled up (`scale`); it gives tongue first, its lunge hits harder and it keeps its nerve a little longer
// at the fire (a shorter flee). The name "nagy farkas" is a descriptive common noun. Format: src/data/enemies/wolf.js.
import { WOLF_BASE } from './wolf.js';

const arc = (o) => Object.freeze(o);

export default Object.freeze({
  ...WOLF_BASE,
  id: 'wolf-leader',
  hu: 'nagy farkas',
  lore: 'A falka vezére: nagyobb és öregebb a többinél, a bundája deresebb. Elsőként ad hangot, és a társai az ő ugrását követik. A tűz őt is visszaveti, de hamarabb visszatér.',
  scale: 1.14, //        the model drawn × this (the hurtbox, the reach and the body scale with it)
  height: 1.08,
  radius: 0.4,
  hurtbox: Object.freeze([
    Object.freeze({ part: 'torso', a: Object.freeze([0, 0.68, -0.57]), b: Object.freeze([0, 0.64, 0.63]), r: 0.27 }),
    Object.freeze({ part: 'head', a: Object.freeze([0, 0.84, -0.98]), b: Object.freeze([0, 0.84, -0.98]), r: 0.18 }),
  ]),
  hp: 220,
  stance: 30,
  poise: 30,
  xp: 30,
  move: Object.freeze({ walk: 1.5, combat: 3.3, charge: 7.6 }),
  fire: Object.freeze({ ...WOLF_BASE.fire, raisedFlee: 70, sweepFlee: 90, hitFlee: 110 }),
  attacks: Object.freeze({
    bite: Object.freeze({
      S: 24, A: 5, R: 30, dmg: 38, poise: 25, staminaDmg: 25, reach: 1.3, track: 8, parry: true, cls: 'fast', tele: 'fast',
      type: 'pierce', step: 0.9, blade: 0.48, radius: 0.16, pivotY: 0.75, weight: 50, arc: arc({ kind: 'thrust', pitch: -8, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [24, 22], [29, 28], [59, 80]]) }),
    }),
    hamstring: Object.freeze({
      S: 26, A: 6, R: 34, dmg: 30, poise: 25, staminaDmg: 25, reach: 1.25, track: 8, parry: true, cls: 'medium', tele: 'fast',
      type: 'pierce', step: 1.0, blade: 0.48, radius: 0.16, pivotY: 0.41, weight: 60, flankOnly: true, crouch: 0.55,
      slow: Object.freeze({ frames: 150, factor: 0.55 }), arc: arc({ kind: 'thrust', pitch: -14, len: 0.35 }),
      clip: Object.freeze({ name: 'wolf_bite', warp: Object.freeze([[0, 0], [26, 22], [32, 28], [66, 80]]) }),
    }),
    lunge: Object.freeze({
      S: 46, A: 8, R: 46, dmg: 52, poise: 100, staminaDmg: 80, reach: 1.4, range: 6, minRange: 3, track: 10, parry: true, cls: 'big', tele: 'heavy',
      type: 'pierce', step: 4.4, stepFrom: 32, blade: 0.55, radius: 0.2, pivotY: 0.82, weight: 35, react: 'knockdown', crouch: 1,
      crouchFrames: 32, cooldown: 260, arc: arc({ kind: 'thrust', pitch: -12, len: 0.4 }),
      clip: Object.freeze({ name: 'wolf_jump', from: 32, warp: Object.freeze([[0, 0], [8, 12], [22, 34], [36, 55]]) }),
    }),
  }),
});
