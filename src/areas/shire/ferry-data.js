// W-43a: the ferry boss's arena — plain data and pure functions (no three.js; the node QA qa/boss/ferry.mjs imports it).
// TERV-2 6.2 (the arena at the western landing of the Bucklebury Ferry, a misty night), 6.3 (the intro), 3.3 M12–M14,
// 3.7 the milestone ("Kő: mérföldkő a töltésen — csak boss-újrakezdés"), 6.1 "Újrakezdés". Map metres: x east, y north
// (world X = x, Z = −y), headings in degrees clockwise from north.
//
// M12–M14 (the causeway, the ferry crossing, the far landing) are W-40f's: this file places only what the fight needs —
// the end of the causeway with its milestone, the approach road, the gravel yard, the ferry house, the three lantern
// posts, the landing stage and the ferry moored at its end, the reed beds round it, the river surface — and its own edge
// walls (the baked terrain of tx 17–18 is the background slope; the walled world of W-40e ends at x 1175.5).
//
//   YARD / CAUSEWAY / ROAD / JETTY / RAFT / HOUSE   the walkable solid ground (the rest inside the walls is the wet reed
//                                                    marsh: the hero wades × 0.6, the Rider never steps in)
//   riderMay(x, y)        where the Rider may walk (the yard, the causeway, the road, the stage's first 6 m)
//   wadeAt(x, y)          the hero in the shallow marsh (slowed)
//   inLantern(x, y, lit)  the index of the lit lantern circle (5 m) the point is in, or −1
//   onRaft / inHouse      the two refuges of TERV-2 6.2 (the ferry: 8 s, then he hauls it; the house: the door is too low)
//   startLife(world, max, riderMax)  the boss's life at the fight's start (the early wounds of M07 / M12 carry over)
//   phaseOf(life, max)    1 | 'transition' | 2 | 'retreat' by the life share (65 % / 30 %)
//   W-43b: ARENA_AXIS / RUN_UPS (phase 2's horse: the mounted mode's axis, the run-up and mist-ring points), RETURN
//   (where he waits at the return), riderFate(world) / returnDue / firstLife / retreatSave / defeatSave (the save
//   rules — see "W-43b: the save" below), HOUSE_FRONT (the door's front: the ram), PUDDLE (a toppled post's fire)
//
// W-43b: the save (additive, optional, no version bump). The Rider's life across the Shire stays ONE number on the
// W-25 Rider's scale (`world.shireRiderLife`, of 2000 — the M07 / ME-R4 Riders read it as their life; the boss converts
// to his 1400 as a share): at the ferry's withdrawal 420 of 1400 → 600 is written. `world.shireRiderRetreated` keeps the
// meaning the M07 Rider gave it — "the Rider's one W-25c withdrawal is used" (the roaming Riders do not withdraw again)
// — and the ferry sets it too; it does NOT say where he withdrew, so the ferry's own outcome is
// `world.shire.ferry.fate` ('retreated' | 'defeated'; absent = not yet fought out). [értelmezés] The ferry boss
// withdraws at 30 % in the first fight even if the M07 Rider already did (TERV-2 6.6 is the ferry's own beat); a Rider
// worn down at M07 starts the ferry fight at 40 % at the least (FIRST_FLOOR) so the fight has a phase 2 at all. The
// W-40f temporary flag `world.shire.crossing.freed` still counts as the withdrawal (an older save: 420 assumed).

/** The arena's map rectangles [x0, y0, x1, y1]. */
export const YARD = Object.freeze([1180, 349, 1210, 371]); //      the gravel yard 30 × 22 m (the main ground)
export const CAUSEWAY = Object.freeze([1178, 371, 1182, 428]); // the causeway's last stretch to the yard (4 m wide)
export const ROAD = Object.freeze([1140, 358, 1180, 362]); //      the approach road 40 × 4 m (the phase-2 charge lane)
export const JETTY = Object.freeze([1208, 357, 1222, 363]); //     the landing stage 14 × 6 m (deck on piles)
export const RAFT = Object.freeze([1222.2, 358, 1232.2, 362]); //  the ferry 10 × 4 m, moored at the stage's end [értelmezés]
/** The ferry house 6 × 4 m (kit-shire ferry_house: its door — a 1.2 m passage under a 1.3 m lintel — faces the yard). */
export const HOUSE = Object.freeze({ c: Object.freeze([1192, 368]), yaw: 0, half: Object.freeze([3.35, 2.35]), door: Object.freeze([-0.2, 1.0]) });
/** The lantern posts L1, L2 at the stage's foot (TERV-2 6.2); L3 hangs on the ferry (the raft's own lantern). */
export const LANTERNS = Object.freeze([
  Object.freeze({ id: 'L1', at: Object.freeze([1206, 364]), yaw: 90 }),
  Object.freeze({ id: 'L2', at: Object.freeze([1206, 356]), yaw: 90 }),
  Object.freeze({ id: 'L3', at: null, yaw: 0 }), // (on the raft: its light anchor)
]);
/** TERV-2 6.2 / 3.5: the lantern light #ffb35c 1.2 / 6 m; the circle 5 m (fear −20 / s, the Rider does not step in). */
export const LANTERN = Object.freeze({ color: 0xffb35c, intensity: 1.2, radius: 6, circle: 5, fearDecay: 20, maxRelights: 2 });
/** The heights: the stage's deck, the river's surface (the raft floats on it). */
export const LEVEL = Object.freeze({ deck: 4.0, water: 3.4 });
/** The river (the Brandywine, Borbuggyan): one wide still ribbon east of the landing. */
export const RIVER = Object.freeze({ name: 'brandywine-ferry', level: LEVEL.water, width: 100, flow: 0.18, path: Object.freeze([[1266, 296], [1266, 432]]) });
/** The milestone where the causeway's track meets it (TERV-2 3.3 M12: (1180, 420)) — the boss's restart point. */
export const MILESTONE = Object.freeze({ at: Object.freeze([1183.2, 420.5]), stand: Object.freeze([1180, 418]), heading: 180 });
/** The Rider's place at the intro: crouched on the stage, sniffing (TERV-2 6.3, the canon picture FR I/5). */
export const RIDER_START = Object.freeze({ at: Object.freeze([1213.5, 360]), heading: 270 }); // (inside the baked tiles: x < 1216)
/** The intro (TERV-2 6.3): once, ≤ 8 s, skippable; it starts when the hero steps into the yard. */
export const INTRO = Object.freeze({ trigger: Object.freeze([1180.5, 346, 1215, 374]), frames: 420, rise: 150, turn: 60, title: 210, bend: 120, skipAfter: 20 });
/** The fight's reach: the bar shows within it; the hero beyond it (back up the causeway) leaves the fight. */
export const FIGHT = Object.freeze({ bar: 40, leave: 60 });
/** The camera (TERV-2 1.2: M13 at +90° — the camera west of the hero looking east, the river at the top). */
export const CAMERA = Object.freeze({ id: 'm13-ferry', box: Object.freeze([1134, 338, 1236, 432]), yaw: 90 });
/** The hero's wading in the marsh (TERV-2 6.2: shallow water 0.4 m, "lassít 40 %"). */
export const WADE = Object.freeze({ slow: 0.6 });

/** The reed beds north and south of the yard (and round the road): [x0, y0, x1, y1], their clumps' grid step. */
export const REEDS = Object.freeze([
  Object.freeze([1184, 372.5, 1214, 379]),
  Object.freeze([1180, 342, 1214, 347.5]),
  Object.freeze([1138, 365, 1176, 378]),
  Object.freeze([1138, 342, 1178, 355]),
]);
export const REED_STEP = 4.2;
/** The willows: the road's two rows every 8 m (TERV-2 6.2) and the causeway's pollards. [x, y, piece, heading] */
export const WILLOWS = Object.freeze([
  ...[1144, 1152, 1160, 1168, 1176].map((x, i) => Object.freeze([x, i % 2 ? 364.6 : 355.4, 'willow', (i * 67) % 360])),
  ...[1148, 1156, 1164, 1172].map((x, i) => Object.freeze([x, i % 2 ? 355.4 : 364.6, 'willow', (i * 41 + 20) % 360])),
  ...[382, 390, 398, 406, 414, 424].map((y, i) => Object.freeze([i % 2 ? 1184.4 : 1175.6, y, 'willow_pollard', (i * 53) % 360])),
]);

/** The arena's edge walls (map segments; the wall builder adds 0.5 m round each). */
export const WALLS = Object.freeze([
  [[1136, 341], [1215.5, 341]],
  [[1136, 341], [1136, 380]],
  [[1136, 380], [1176.5, 380]],
  [[1176.5, 380], [1176.5, 430]],
  [[1176.5, 430], [1186, 430]],
  [[1186, 430], [1186, 380]],
  [[1186, 380], [1215.5, 380]],
  [[1215.5, 380], [1215.5, 363.5]],
  [[1215.5, 356.5], [1215.5, 341]],
  [[1215.5, 363.5], [1222.2, 363.5]],
  [[1215.5, 356.5], [1222.2, 356.5]],
  [[1222.2, 363.5], [1222.2, 362.6]],
  [[1222.2, 356.5], [1222.2, 357.4]],
  [[1222.2, 362.6], [1232.8, 362.6]],
  [[1222.2, 357.4], [1232.8, 357.4]],
  [[1232.8, 357.4], [1232.8, 362.6]],
].map((s) => Object.freeze(s.map((p) => Object.freeze(p)))));

export const inRect = (r, x, y, m = 0) => x >= r[0] - m && x <= r[2] + m && y >= r[1] - m && y <= r[3] + m;
/** The house's local frame (yaw 0: local x = map x, local z = −(map y − c.y)). */
export function houseLocal(x, y) {
  return [x - HOUSE.c[0], -(y - HOUSE.c[1])];
}
/** Inside the house's footprint (+ margin m). */
export function inHouse(x, y, m = 0) {
  const [lx, lz] = houseLocal(x, y);
  return Math.abs(lx) <= HOUSE.half[0] + m && Math.abs(lz) <= HOUSE.half[1] + m;
}
/** In the door passage (the hero's shelter: crouched under the lintel, the Rider cannot follow). */
export function inDoor(x, y) {
  const [lx, lz] = houseLocal(x, y);
  return lx >= HOUSE.door[0] - 0.1 && lx <= HOUSE.door[1] + 0.1 && Math.abs(lz) <= HOUSE.half[1] + 0.2;
}
export const onRaft = (x, y) => inRect(RAFT, x, y, 0.1);
export const onJetty = (x, y) => inRect(JETTY, x, y, 0.1);
/** The walkable solid ground (not the marsh). */
export function solidAt(x, y) {
  return inRect(YARD, x, y) || inRect(CAUSEWAY, x, y) || inRect(ROAD, x, y) || onJetty(x, y) || onRaft(x, y) || inHouse(x, y, 0.3) || Math.hypot(x - MILESTONE.stand[0], y - MILESTONE.stand[1]) < 3;
}
/** Inside the arena's walls (map). */
export function inArena(x, y) {
  return inRect([1136.5, 341.5, 1215, 379.5], x, y) || inRect([1177, 379, 1185.5, 429.5], x, y) || onJetty(x, y) || onRaft(x, y);
}
/** The hero wades: inside the walls, off the solid ground. */
export const wadeAt = (x, y) => inArena(x, y) && !solidAt(x, y);
/** In the reed beds (a cover: crouched there the hero is hidden). */
export const inReeds = (x, y) => REEDS.some((r) => inRect(r, x, y));
/** The stage's first 6 m: as far as he comes (TERV-2 6.2 "a Lovas a stég első 6 m-éig jön, tovább nem"). */
export const JETTY_REACH = JETTY[0] + 6;

/**
 * Where the Rider may walk (TERV-2 6.2): the yard, the causeway, the approach road, the stage's first 6 m — never the
 * marsh (the water), the ferry, the house (its door is too low for him [értelmezés]).
 */
export function riderMay(x, y) {
  if (inHouse(x, y, 0.45)) return false;
  if (onRaft(x, y)) return false;
  if (onJetty(x, y)) return x <= JETTY_REACH;
  return inRect(YARD, x, y) || inRect(CAUSEWAY, x, y, 0.3) || inRect(ROAD, x, y, 0.3);
}

/** The lit lantern circle a point is in (index into `lit` positions [{ x, y, on }]), or −1. */
export function inLantern(x, y, posts, r = LANTERN.circle) {
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    if (p && p.on && Math.hypot(x - p.x, y - p.y) <= r) return i;
  }
  return -1;
}

/**
 * The boss's life at the start of the fight (TERV-2 3.6 "a sebzés megmarad", 6.1 "Újrakezdés"): the Rider's life kept
 * in the save (`world.shireRiderLife`, written by the M07 / M12 Rider out of ITS maximum — rider.js 2000) carried over
 * as a share of the boss's maximum [értelmezés: the share, so an early fire wound shortens the ferry fight in step].
 */
export function startLife(world, max, riderMax = 2000) {
  const life = world?.shireRiderLife;
  if (!Number.isFinite(life) || life <= 0 || life >= riderMax) return max;
  return Math.max(1, Math.round((max * life) / riderMax));
}

/** The fight's phase by the life share (TERV-2 6.4–6.6). */
export function phaseOf(life, max, transitionDone = false) {
  const k = life / max;
  if (k <= 0.3) return 'retreat';
  if (k <= 0.65) return transitionDone ? 2 : 'transition';
  return 1;
}

// ------------------------------------------------------------------------------------------------ W-43b
/** The W-25 Rider's life scale (rider.js) — `world.shireRiderLife` is kept on it. */
export const RIDER_MAX = 2000;
/** The first ferry fight starts at this share at the least (a Rider worn down at M07 still has a phase 2). */
export const FIRST_FLOOR = 0.4;
/** Phase 2's horse (the W-41c mounted mode's "road"): the approach road through the yard to the stage's foot (map). */
export const ARENA_AXIS = Object.freeze([Object.freeze([1142, 360]), Object.freeze([1203, 360])]);
/** The run-up points of the charge and the mist ring's exits / entries (map; all on his ground, the far ones in the mist). */
export const RUN_UPS = Object.freeze([
  Object.freeze([1148, 360]), //  the approach road, in the mist
  Object.freeze([1180, 408]), //  the causeway, in the mist
  Object.freeze([1183, 351.5]), // the yard's south-west corner
  Object.freeze([1184, 368.5]), // the yard's north-west corner
  Object.freeze([1207, 351]), //  the yard's south-east corner (by L2)
  Object.freeze([1165, 360]), //  the road by the willows
]);
/** The return (TERV-2 6.6 "a töltésen vár"): in the saddle at the causeway's foot, facing north; the trigger radius. */
export const RETURN = Object.freeze({ at: Object.freeze([1180, 386]), heading: 0, trigger: 24 });
/** The house's door front (the ram, phase 2: the horse rams its wall — the house sags, no shelter any more). */
export const HOUSE_FRONT = Object.freeze([HOUSE.c[0] + 0.4, HOUSE.c[1] - HOUSE.half[1] - 1.6]);
/** The burning puddle of a toppled post (TERV-2 6.2: 3 s, 2.5 m, 40 / s fire — to him too) — its centre off the base. */
export const PUDDLE = Object.freeze({ off: 1.6, r: 2.5, frames: 180, perSec: 40 });

/** The ferry Rider's outcome: 'none' | 'retreated' | 'defeated' (the legacy W-40f flag counts as the withdrawal). */
export function riderFate(world) {
  if (world?.shireRiderDefeated || world?.shire?.ferry?.fate === 'defeated') return 'defeated';
  if (world?.shire?.ferry?.fate === 'retreated' || world?.shire?.crossing?.freed) return 'retreated';
  return 'none';
}
/** Is the return due? (TERV-2 6.6: "a következő éjjel" — the free cycle's night after the withdrawal.) */
export function returnDue(fate, story, night) {
  return fate === 'retreated' && story === 'free' && !!night;
}
/** The first fight's start life: the carried share, at least FIRST_FLOOR of the maximum. */
export function firstLife(world, max, riderMax = RIDER_MAX) {
  return Math.max(Math.ceil(max * FIRST_FLOOR), startLife(world, max, riderMax));
}
/** The withdrawal's save fields (TERV-2 6.6 1.): the boss's life → the Rider's scale; the one withdrawal used. */
export function retreatSave(world, life, max, riderMax = RIDER_MAX) {
  world.shireRiderLife = Math.max(1, Math.round((life * riderMax) / max));
  world.shireRiderRetreated = true;
  const F = world.shire && typeof world.shire === 'object' ? (world.shire.ferry ||= newFerry()) : null;
  if (F) {
    F.fate = 'retreated';
    F.retreatLife = Math.round(life);
  }
  if (world.shire?.crossing && typeof world.shire.crossing === 'object') world.shire.crossing.freed = true;
  return world.shireRiderLife;
}
/** The full defeat's save fields (TERV-2 6.6 4.): for good; the empty cloak's place (map [x, y, h, yaw]) kept. */
export function defeatSave(world, cloak = null) {
  world.shireRiderDefeated = true;
  world.shireRiderLife = 0;
  const F = world.shire && typeof world.shire === 'object' ? (world.shire.ferry ||= newFerry()) : null;
  if (F) {
    F.fate = 'defeated';
    if (cloak) F.cloak = cloak.map((v) => +(+v).toFixed(2));
  }
  if (world.shire?.crossing && typeof world.shire.crossing === 'object') world.shire.crossing.freed = true;
}
/** An older save with only the W-40f flag (crossing.freed): the withdrawal's fields filled once (420 of 1400 assumed). */
export function legacyFate(world, max = 1400, riderMax = RIDER_MAX) {
  if (!world?.shire?.crossing?.freed || world.shireRiderDefeated) return false;
  const F = world.shire.ferry && typeof world.shire.ferry === 'object' ? world.shire.ferry : null;
  if (!F || F.fate) return false;
  const cap = (riderMax * 3) / 10;
  const kept = Number.isFinite(world.shireRiderLife) && world.shireRiderLife > 0 ? Math.min(world.shireRiderLife, cap) : cap;
  world.shireRiderLife = Math.round(kept);
  world.shireRiderRetreated = true;
  F.fate = 'retreated';
  F.retreatLife = Math.round((kept * max) / riderMax);
  return true;
}

/** The record of the fight in the Shire save (additive, optional: state.world.shire.ferry). */
export function newFerry() {
  return { intro: false, oil: false, tries: 0 };
}

/** The lines (area-local, Hungarian; {interact} = the glyph of the current device). */
export const LINES = Object.freeze({
  title: 'a komp Lovasa',
  sub: 'Bakvári komp — nyugati stég',
  skip: '{interact} Átugrás',
  oil: '{interact} Lámpaolaj-korsók (3)',
  oilTaken: 'Három korsó lámpaolaj a kompházból.',
  ferryHaul: 'A Lovas a kötélnél fogva a stéghez rántja a kompot!',
  shelter: 'A kompház ajtaja túl alacsony neki — de nem várhatsz itt örökké.',
  retreat: 'A komp Lovasa elvonult.',
  restart: 'A mérföldkőnél.',
  transition: 'A Lovas éles kiáltása végigsöpör a vízen.',
  // W-43b
  horse: 'A ködből egy fekete ló vágtat elő.',
  topple: 'A ló ledönti a lámpás-oszlopot!',
  relight: '{interact} A lámpás újragyújtása',
  relit: 'A lámpás újra ég.',
  ram: 'A ló a kompház falának ront — a ház megrogy.',
  breathOff: 'Az athelas illata elűzi a fekete leheletet.',
  retreatReward: (xp) => `+${xp} tapasztalat · a komp lámpása · 2 kovácsvas · 120 kincs`,
  back: 'A komp Lovasa visszatért — a töltésen vár.',
  defeated: 'A komp Lovasa legyőzve',
  defeatReward: 'Csak az üres köpeny és a kard maradt. A Lovas törött kardmarkolata a tiéd.',
});
