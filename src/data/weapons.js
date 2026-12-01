// Weapons of the slice, first wave — the classes of W-06: straight sword, dagger, torch (TERV 5.1, 4.4, 4.7).
// W-17a added the mace and the greatsword (`hands: '2h'` = two-handed only: no off hand, strength × 1.5 — the rule
// lives in src/combat/weapons.js), W-17b the shields, W-17c the special properties (westernesse ×, brittle
// sword) and the abilities; the fields they need are already here as data.
//
// A weapon: { id, hu (UI name, descriptive lower case — TERV 1.5), class (a table of src/data/frames.js), hand
//   ('main' | 'off'), ap (attack power), scaling { str, dex } (letters), req { str, dex }, weight (kg), reach (m, from
//   the shoulder pivot to the tip), blade (m, the hitbox segment length), radius (m, TERV 4.1/10: blade 0.05, mace
//   head 0.10), crit (critical value, damage × crit / 100), pivot (shoulder pivot: height fraction, side offset m) }
// Damage type: the frames row's `type` (slash / pierce / blunt / fire).

/** Scaling letter → factor (TERV 4.7: `scaling = 1 + Σ letter × (attribute − 10) / 40`; W-17d: + Wisdom, K-18). */
export const SCALING = Object.freeze({ E: 0.15, D: 0.3, C: 0.5, B: 0.7, A: 0.9, '-': 0 });

/** Damage types (TERV 4.7) and the enemy resistance key of each (V / Sz / Zú / T in the enemy sheets). */
export const DAMAGE_TYPES = Object.freeze(['slash', 'pierce', 'blunt', 'fire']);

/** Upgrade: AP + 8 % per level (TERV 4.7 / 5.5). */
export const UPGRADE_STEP = 0.08;

/** Missing requirement: −40 % damage and no stance bonus (TERV 4.7). */
export const REQUIREMENT_PENALTY = 0.6;

const SWORD_PIVOT = Object.freeze({ height: 0.73, side: 0 });

export const WEAPONS = Object.freeze({
  'ranger-sword': Object.freeze({ id: 'ranger-sword', hu: 'kósza-kard', class: 'sword', hand: 'main', ap: 85, scaling: Object.freeze({ str: 'D', dex: 'D' }), req: Object.freeze({ str: 10, dex: 10 }), weight: 3.5, reach: 1.6, blade: 0.95, radius: 0.05, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h' }),
  'hunting-knife': Object.freeze({ id: 'hunting-knife', hu: 'vadászkés', class: 'dagger', hand: 'main', ap: 60, scaling: Object.freeze({ str: 'E', dex: 'C' }), req: Object.freeze({ str: 6, dex: 8 }), weight: 1.5, reach: 1.1, blade: 0.35, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h' }),
  'kitchen-knife': Object.freeze({ id: 'kitchen-knife', hu: 'konyhai kés', class: 'dagger', hand: 'main', ap: 52, scaling: Object.freeze({ str: 'E', dex: 'D' }), req: Object.freeze({ str: 5, dex: 6 }), weight: 1.5, reach: 1.1, blade: 0.3, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h' }),
  'rusty-barrow-dagger': Object.freeze({ id: 'rusty-barrow-dagger', hu: 'rozsdás sírhalmi tőr', class: 'dagger', hand: 'main', ap: 56, scaling: Object.freeze({ str: 'E', dex: 'D' }), req: Object.freeze({ str: 6, dex: 9 }), weight: 1.5, reach: 1.1, blade: 0.38, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h' }),
  'rusty-ancient-sword': Object.freeze({ id: 'rusty-ancient-sword', hu: 'rozsdás ősi kard', class: 'sword', hand: 'main', ap: 80, scaling: Object.freeze({ str: 'D', dex: 'E' }), req: Object.freeze({ str: 10, dex: 8 }), weight: 3.5, reach: 1.6, blade: 0.95, radius: 0.05, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h' }),
  // W-17c (TERV 5.1): the brittle sword of the small barrow chamber — breaks after `breaksAfter` landed blows (every
  // contact counts, a blocked one too), the crack sound at the `crackAt`-th (src/combat/weapons.js wear rules)
  'brittle-ancient-sword': Object.freeze({ id: 'brittle-ancient-sword', hu: 'törékeny ősi kard', class: 'sword', hand: 'main', ap: 110, scaling: Object.freeze({ str: 'D', dex: 'D' }), req: Object.freeze({ str: 0, dex: 0 }), weight: 3.0, reach: 1.6, blade: 0.95, radius: 0.05, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h', breaksAfter: 8, crackAt: 6 }),
  // W-17c (TERV 5.1): the westernesse dagger — `westernesse`: the blade carries the Ny× of the target's sheet (TERV 4.7:
  // the per-enemy multiplier; src/combat/damage.js), one light blow breaks the cold grasp (`breaksGrab`, the
  // barrow-wight's #1), never rusts; `dual`: two of them make the dual daggers (the left one parries, frames.js
  // dagger.dualParry). Its own upgrade branch +0 → +5 (src/data/progression.js UPGRADE.westernesse).
  'westernesse-dagger': Object.freeze({ id: 'westernesse-dagger', hu: 'nyugathoni tőr', class: 'dagger', hand: 'main', ap: 70, scaling: Object.freeze({ str: 'E', dex: 'B' }), req: Object.freeze({ str: 7, dex: 12 }), weight: 1.5, reach: 1.1, blade: 0.38, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h', westernesse: 1.5, breaksGrab: true, rustless: true, dual: true }),
  // the second one (TERV 3.7: T-2, the small closed barrow after the treasure is scattered) — its own id, so both can
  // be equipped (main + left hand) and upgraded apart
  'westernesse-dagger-2': Object.freeze({ id: 'westernesse-dagger-2', hu: 'nyugathoni tőr', class: 'dagger', hand: 'main', ap: 70, scaling: Object.freeze({ str: 'E', dex: 'B' }), req: Object.freeze({ str: 7, dex: 12 }), weight: 1.5, reach: 1.1, blade: 0.38, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h', westernesse: 1.5, breaksGrab: true, rustless: true, dual: true }),
  // W-17a (TERV 5.1): the bronze mace of the small barrow (Z07) — blunt; the hitbox segment is the head and the upper haft
  // (0.5 m, r 0.10 — TERV 4.1/10: base–tip of the striking part; the head alone, 0.3 m, passed over a low target at 1.2 m)
  'bronze-mace': Object.freeze({ id: 'bronze-mace', hu: 'bronz buzogány', class: 'mace', hand: 'main', ap: 92, scaling: Object.freeze({ str: 'C', dex: 'E' }), req: Object.freeze({ str: 12, dex: 6 }), weight: 5.0, reach: 1.4, blade: 0.5, radius: 0.1, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h' }),
  // W-40b (TERV-2 8.2; the Shire's maces, blunt — the bronze mace's frames and hitbox): the cudgel of the Green Dragon's
  // wall (the M05 task; lore: Bandobras "Bullroarer" Took's time [értelmezés]) and the wandering dwarf's smith hammer
  cudgel: Object.freeze({ id: 'cudgel', hu: 'fabunkó', class: 'mace', hand: 'main', ap: 70, scaling: Object.freeze({ str: 'C', dex: 'E' }), req: Object.freeze({ str: 8, dex: 6 }), weight: 3.0, reach: 1.35, blade: 0.5, radius: 0.1, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h' }),
  'smith-hammer': Object.freeze({ id: 'smith-hammer', hu: 'kovácskalapács', class: 'mace', hand: 'main', ap: 82, scaling: Object.freeze({ str: 'C', dex: 'E' }), req: Object.freeze({ str: 11, dex: 6 }), weight: 4.5, reach: 1.3, blade: 0.45, radius: 0.1, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h' }),
  // W-59 (TERV-2 8.2; the Rivendell road's two blades — NOTES-W52a kept them as save flags until now). `bane`: the
  // damage multiplier against an enemy family (src/combat/resolve.js, the player's hits) — "orkon, vargon ×1,15" /
  // "orkon ×1,2". The old elven dagger does NOT glow (only the canon blades do). [értelmezés: the troll-hoard blade is
  // elf-work from the trolls' old plunder, H 2 — not Glamdring / Orcrist, which are not obtainable]
  'old-elven-dagger': Object.freeze({ id: 'old-elven-dagger', hu: 'régi tünde tőr', class: 'dagger', hand: 'main', ap: 78, scaling: Object.freeze({ str: 'E', dex: 'B' }), req: Object.freeze({ str: 6, dex: 13 }), weight: 1.2, reach: 1.1, blade: 0.38, radius: 0.05, crit: 130, pivot: SWORD_PIVOT, hands: '1h', bane: Object.freeze({ orc: 1.15, warg: 1.15 }) }),
  'troll-hoard-blade': Object.freeze({ id: 'troll-hoard-blade', hu: 'a troll-kincs régi pengéje', class: 'sword', hand: 'main', ap: 115, scaling: Object.freeze({ str: 'D', dex: 'C' }), req: Object.freeze({ str: 10, dex: 12 }), weight: 3.0, reach: 1.6, blade: 0.95, radius: 0.05, crit: 100, pivot: SWORD_PIVOT, hands: '1h2h', bane: Object.freeze({ orc: 1.2 }) }),
  // W-17a (TERV 5.1): the two-handed barrow-dead's sword (Z10, E-16) — two-handed only, hyper armour on the heavy
  'ancient-greatsword': Object.freeze({ id: 'ancient-greatsword', hu: 'rozsdás kétkezes ősi kard', class: 'greatsword', hand: 'main', ap: 125, scaling: Object.freeze({ str: 'B', dex: 'E' }), req: Object.freeze({ str: 16, dex: 9 }), weight: 9.0, reach: 2.2, blade: 1.5, radius: 0.05, crit: 100, pivot: SWORD_PIVOT, hands: '2h' }),
  // W-17b (TERV 5.1, 4.4 "Pajzsok"): the shields — left hand, class 'shield'; `size` picks the frames.js shield table
  // (small / medium: parry, block stagger); `damping` = the physical damage blocked, `fireDamping` the fire, `stability`
  // = the share of the blow's stamina damage the shield takes off (cost = stamina damage × (1 − stability / 100)). The
  // shield bash (the LT option) hits with the shield's rim: reach / blade / radius as a weapon. ap: the bash's attack
  // power [értelmezés: TERV 4.4 gives only MV 0.5 — AP 40 / 55, scaling E / E].
  'round-shield': Object.freeze({ id: 'round-shield', hu: 'rozsdás kerek pajzs', class: 'shield', size: 'small', hand: 'off', ap: 40, scaling: Object.freeze({ str: 'E', dex: '-' }), req: Object.freeze({ str: 0, dex: 0 }), weight: 2.5, reach: 0.9, blade: 0.35, radius: 0.22, crit: 0, pivot: SWORD_PIVOT, hands: '1h', damping: 0.8, fireDamping: 0.3, stability: 35 }),
  // the medium shield of the barrow's lord: the cold sweep of the barrow-wight does not fill the cold meter on a block
  'cardolan-shield': Object.freeze({ id: 'cardolan-shield', hu: 'cardolani pajzs', class: 'shield', size: 'medium', hand: 'off', ap: 55, scaling: Object.freeze({ str: 'E', dex: '-' }), req: Object.freeze({ str: 10, dex: 0 }), weight: 5.0, reach: 0.95, blade: 0.4, radius: 0.26, crit: 0, pivot: SWORD_PIVOT, hands: '1h', damping: 1.0, fireDamping: 0.4, stability: 60, coldWard: true }),
  // W-17d (TERV 5.6, K-18 / K-22): the wanderer's staff — a descriptive name without a canon one ("öreg vándorbot"
  // [értelmezés]; Gandalf's staff is not obtainable). Class 'staff': in the LEFT hand (the torch's place, K-22; the torch
  // hangs on the belt, K-23) it is the catalyst — LB casts the selected spell while the right hand keeps its sword /
  // dagger / mace; in the RIGHT hand it is a two-handed melee weapon (`hands: '2h'`: no off hand, strength × 1.5 — K-22
  // "a kétkezes fogás csak a bot közelharci ütéseit erősíti"), weak blunt blows, and LB still casts. `offHand: true`
  // lets the two-handed staff into the left slot (combat/weapons.js offHandFor, progression fitsHand). `spell` = the
  // catalyst power (the spells' attack power — the same in one or two hands, K-22), `scaling.wis` the Wisdom letter
  // (Bölcsesség, K-18: melee and spells), `req.wis` its Wisdom requirement. `glow`: the faint, short-range light at the
  // head while it is held (K-22: weaker than the torch; it lights nothing, the shade ignores it).
  'wanderer-staff': Object.freeze({ id: 'wanderer-staff', hu: 'öreg vándorbot', class: 'staff', hand: 'off', ap: 48, spell: 100, scaling: Object.freeze({ str: 'E', dex: '-', wis: 'B' }), req: Object.freeze({ str: 6, dex: 0, wis: 9 }), weight: 2.5, reach: 1.5, blade: 0.5, radius: 0.06, crit: 80, pivot: SWORD_PIVOT, hands: '2h', offHand: true, glow: Object.freeze({ radius: 3, intensity: 0.22, color: 0xc8d8ff }) }),
  // W-17e (TERV-2 8.2 "Rövid vadászíj": íj, AP 40, E / C, 6 / 10, 1,0 kg, M09; K-32): the short hunting bow — LEFT hand
  // (the torch's place: the torch hangs on the belt, K-23), class 'bow'. LT held aims, RB shoots, RT the bow's art
  // (artPinShot); consumable arrows (the save's items.arrows / items.fireArrows) — src/combat/bow.js. The prop is the
  // brigand archer's bow (a stand-in until its own bake). reach / blade / radius: the limb (no melee use).
  'hunting-bow': Object.freeze({ id: 'hunting-bow', hu: 'rövid vadászíj', class: 'bow', hand: 'off', ap: 40, scaling: Object.freeze({ str: 'E', dex: 'C' }), req: Object.freeze({ str: 6, dex: 10 }), weight: 1.0, reach: 0.9, blade: 0.4, radius: 0.04, crit: 100, pivot: SWORD_PIVOT, hands: '1h' }),
  // W-53 (TERV-2 8.2): Glorfindel's gift at the porch after "A vízbe!" — the elven short bow (AP 55, E / B, 7 / 13,
  // 1.0 kg); `arrowSpeed` 50 m/s (TERV: "a nyíl gyorsabb") — data only: src/combat/bow.js reads the hunting bow's
  // speeds until W-17e's follow-up wires a bow's own speed and the hand choice between two bows
  'elven-short-bow': Object.freeze({ id: 'elven-short-bow', hu: 'tünde rövid íj', class: 'bow', hand: 'off', ap: 55, scaling: Object.freeze({ str: 'E', dex: 'B' }), req: Object.freeze({ str: 7, dex: 13 }), weight: 1.0, reach: 0.9, blade: 0.4, radius: 0.04, crit: 100, pivot: SWORD_PIVOT, hands: '1h', arrowSpeed: 50 }),
  // The torch: left hand, AP 30 fire + burn build-up; light 8 m (raised 11 m), burns 300 s (W-17c: the raise, the
  // flame sweep, the relight — frames.js torch; the fuel and the light rules: src/combat/weapons.js).
  torch: Object.freeze({ id: 'torch', hu: 'fáklya', class: 'torch', hand: 'off', ap: 30, scaling: Object.freeze({ str: 'E', dex: 'E' }), req: Object.freeze({ str: 0, dex: 0 }), weight: 1.0, reach: 1.2, blade: 0.5, radius: 0.06, crit: 0, pivot: Object.freeze({ height: 0.73, side: 0 }), hands: '1h', burnSeconds: 300, light: 8, lightRaised: 11 }),
});

/** The weapon definition of an id (throws on an unknown id). */
export function weapon(id) {
  const w = WEAPONS[id];
  if (!w) throw new Error(`weapons: unknown weapon ${id}`);
  return w;
}
