// W-34a: the skill catalogue of TERV-2b 3 (what exists in the code so far) and the TERV-2b 3.9 mapping of the old ids.
//   ARTS (arts.js)       the new weapon arts of W-34a (TERV-2b 3.2 #1, #4, #7, #8, #9)
//   THROWN (thrown.js)   the throw slot (3.4 #17, #20)
//   STEALTH (stealth.js) hiding + the ambush (TERV-2 1.3)
// The W-17c abilities keep their code keys (frames.js `sideStep`, `stance`, …: the clips, the HUD, the save name them);
// LEGACY_SKILL_IDS maps them (and the icon keys `sk*`) to the TERV-2b ids — W-34b / W-34f migrate the save with it.
export { ARTS, ART_CLASS } from './arts.js';
export { THROWN, THROW_ORDER, THROW_STOCK, THROWN_WEAPONS } from './thrown.js';
export { COVER, STEALTH } from './stealth.js';
import { ARTS } from './arts.js';
import { THROWN } from './thrown.js';

/** TERV-2b 3.9: the existing ids → the new ones (the icon keys `sk*` and the frames.js ability keys). */
export const LEGACY_SKILL_IDS = Object.freeze({
  skStance: 'artRangerStance', stance: 'artRangerStance',
  skSideStep: 'artSideStep', sideStep: 'artSideStep',
  skShieldBreaker: 'artShieldBreaker', shieldBreaker: 'artShieldBreaker',
  skKneeStrike: 'artKneeStrike', kneeStrike: 'artKneeStrike',
  skFlameSweep: 'artFlameSweep', flameSweep: 'artFlameSweep',
  skParry: 'artParry', parry: 'artParry',
  skBash: 'artShieldBash', bash: 'artShieldBash',
  skSpells: 'skInvocations',
});

/** Every skill id the W-34a code knows (new ids). */
export const SKILL_IDS = Object.freeze([...Object.keys(ARTS), ...Object.keys(THROWN)]);
