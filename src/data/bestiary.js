// W-58 (TERV-2b 5.5 "Első ölés"): the bestiary of the Wanderer's Journal (Kósza-napló) — one card per enemy type
// that exists in src/data/enemies (the QA checks every id). The first defeat of a type is the "ellenfél-ismeret": +1
// tanulság (src/progression/death.js gainXpRL), a guaranteed material (`material`, below) and the card. Pure data; the
// names and the lore lines live in strings.hu.js JOURNAL_TEXT (the lore QA reads them there).
//
// Not here: the training dummy, the summoned crawling hands and shades (they give no xp: never "known"), Maggot's
// farm dogs (0 xp — the hero is not meant to kill them). A type defeated that has no card here still counts (its name
// is kept from the enemy's data at the kill: a later type, e.g. the mounted Rider of W-41c, shows up on its own).
//
// `group`   the journal's section (JOURNAL_TEXT.groups)
// `material` [id, n] the guaranteed first-kill material [B][értelmezés] — ork-vas from orcs, bőr és ín from beasts and
//           from the men's leather gear; none from the dead and the Rider (their own drops stay theirs). W-59 (loot II)
//           may rebalance these; `smithIron` would go to items, the new ones to roguelite.materials.

const B = (group, material = null) => Object.freeze({ group, material: material ? Object.freeze(material) : null });

export const BESTIARY = Object.freeze({
  // --- men: Lotho's hired ruffians and the drovers (TERV-2), the southern spy
  'brigand-knife': B('men', ['leather', 1]),
  'brigand-club': B('men', ['leather', 1]),
  'brigand-spear': B('men', ['leather', 1]),
  'brigand-maul': B('men', ['leather', 1]),
  'brigand-archer': B('men', ['leather', 1]),
  'drover-knife': B('men', ['leather', 1]),
  'drover-club': B('men', ['leather', 1]),
  'drover-fork': B('men', ['leather', 1]),
  'drover-spear': B('men', ['leather', 1]),
  'drover-maul': B('men', ['leather', 1]),
  'drover-archer': B('men', ['leather', 1]),
  'drover-lasso': B('men', ['leather', 1]),
  'drover-torch': B('men', ['leather', 1]),
  // W-41e: the Shire mini-bosses (their own rewards: src/data/enemies/<id>.js mini.reward) and the white wolf elite
  'drover-boss': B('men', ['leather', 2]),
  tollman: B('men', ['leather', 2]),
  spy: B('men', ['leather', 1]),
  // --- beasts
  wolf: B('beasts', ['leather', 1]),
  'wolf-leader': B('beasts', ['leather', 2]),
  'wolf-white': B('beasts', ['leather', 2]),
  'wolf-white-leader': B('beasts', ['leather', 3]),
  hound: B('beasts', ['leather', 1]),
  // W-51b: the wargs (Ú-5) and the great grey warg-leader (Ú-22, its own reward: src/data/enemies/<id>.js mini.reward)
  warg: B('beasts', ['leather', 1]),
  'warg-leader': B('beasts', ['leather', 2]),
  'warg-grey-leader': B('beasts', ['leather', 3]),
  // --- W-51d begin: the wolf-rider's warg (its rider is a small orc: that card), the crebain flock (no material: TERV "Zsákmány 0")
  wolfrider: B('beasts', ['leather', 1]),
  crebain: B('beasts'),
  // --- W-51d end
  // --- orcs
  'orc-small': B('orcs', ['orcIron', 1]),
  'orc-big': B('orcs', ['orcIron', 2]),
  'orc-archer': B('orcs', ['orcIron', 1]),
  // W-51c: the scout (Ú-16), the shield orc (Ú-17), the torch orc (Ú-23), the orc chief (Ú-18, its own reward: mini.reward)
  'orc-scout': B('orcs', ['orcIron', 1]),
  'orc-shield': B('orcs', ['orcIron', 2]),
  'orc-torch': B('orcs', ['orcIron', 1]),
  'orc-chief': B('orcs', ['orcIron', 3]),
  // --- the dead of the barrows
  'barrowdead-shield': B('dead'),
  'barrowdead-2h': B('dead'),
  'barrowdead-guard': B('dead'),
  wight: B('dead'),
  boss: B('dead'),
  // --- the Nine
  rider: B('rider'),
  'rider-boss': B('rider'), // W-43b: the ferry boss ("a komp Lovasa" — the same Rider; his own reward at the ferry)
  // --- W-51a: the stone-trolls of the Trollshaws (no material of their own [B]: their hoard is the reward)
  troll: B('trolls'),
  'troll-tower': B('trolls'),
  'hill-troll': B('trolls'), // W-51d (Ú-21)
});
export const BESTIARY_IDS = Object.freeze(Object.keys(BESTIARY));
/** The sections in the journal's order. */
export const BESTIARY_GROUPS = Object.freeze(['men', 'beasts', 'orcs', 'trolls', 'dead', 'rider']);
