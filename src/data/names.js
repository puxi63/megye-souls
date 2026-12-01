// The name table (TERV 1.5): every proper name that may appear in the game's UI, in one place. The lore QA (qa/lore,
// W-21) checks that the proper names in UI texts, item names and item descriptions are all listed here, and that no
// BLACKLIST term appears. A wrong Hungarian form is fixed here only (TERV R13).
//
// status: 'ok'       — supported by Belényi's name list (Névtani Értesítő 2001) or the Hungarian Wikipedia (TERV ✔)
//         'verify'   — [ellenőrizendő]: to be checked in the Göncz translation (K-16); see `note`
//         'own'      — [értelmezés]: our own wording around a canon image (the game title)
// scope:  'slice'    — may appear in the first slice's UI (the Barrow-downs)
//         'doc'      — used in the design documents and later candidate areas; not in the slice's UI yet
//         'avoid'    — known, but its Hungarian form is too uncertain: never put it in the UI
// Identifiers in code stay English (`wight`, `barrow-downs`); the UI text comes from here and strings.hu.js (W-21).

/** The game's title: our own (K-03, approved by the user 2026-11-12), not a phrase from the books. */
export const GAME_TITLE = Object.freeze({ hu: 'Nyugathon pengéje', status: 'own', note: '[értelmezés] own title, close to RotK V/6 "work of Westernesse"' });

/** The first slice's chapter title: the chapter "Fog on the Barrow-downs" (FR I/8). */
export const CHAPTER_TITLE = Object.freeze({ hu: 'Köd a Sírbuckákon', status: 'ok', note: 'FR I/8 chapter title' });

export const NAMES = Object.freeze([
  // --- the slice (TERV 1.5, first table) ---
  { id: 'barrow-downs', en: 'Barrow-downs / Tyrn Gorthad', hu: ['Sírbuckák', 'Tyrn Gorthad'], status: 'ok', scope: 'slice' },
  { id: 'barrow-wight', en: 'Barrow-wight', hu: ['buckamanó', 'buckamanók'], status: 'ok', scope: 'slice', note: 'hu.wiki; confirm in the book (K-16). Never "lidérc" for them (D-45)' },
  { id: 'tom-bombadil', en: 'Tom Bombadil', hu: ['Bombadil Toma'], status: 'ok', scope: 'slice', note: 'FR I/7 chapter title' },
  // W-17d (TERV 5.6): the spell "Elbereth-hívás" (FR I/12 — the name is Sindarin, the same in the translation)
  { id: 'elbereth', en: 'Elbereth', hu: ['Elbereth', 'Elbereth-hívás'], status: 'verify', scope: 'slice', note: '[ellenőrizendő] the spelling in the Göncz translation (K-16); FR I/12 "O Elbereth! Gilthoniel!"' },
  { id: 'goldberry', en: 'Goldberry', hu: ['Aranymag'], status: 'ok', scope: 'slice', note: 'the novel’s form (the verse translation differs)' },
  { id: 'old-forest', en: 'Old Forest', hu: ['Öregerdő'], status: 'ok', scope: 'slice' },
  { id: 'withywindle', en: 'Withywindle', hu: ['Fűztekeres'], status: 'ok', scope: 'slice' },
  { id: 'east-road', en: 'Great East Road', hu: ['Keleti Út'], status: 'ok', scope: 'slice', note: 'only this way, without "Nagy" (LE A-14)' },
  { id: 'bree', en: 'Bree / Bree-hill', hu: ['Brí', 'Brí-domb'], status: 'ok', scope: 'slice' },
  { id: 'westernesse', en: 'Westernesse', hu: ['Nyugathon'], status: 'ok', scope: 'slice' },
  { id: 'barrow-blade', en: 'barrow-blade', hu: ['nyugathoni tőr'], status: 'verify', scope: 'slice', note: '[ellenőrizendő] descriptive, lower case; the book may call Tom’s gifts "kard"' },
  { id: 'angmar', en: 'Angmar', hu: ['Angmar'], status: 'ok', scope: 'slice' },
  { id: 'cardolan', en: 'Cardolan', hu: ['Cardolan'], status: 'ok', scope: 'slice' },
  { id: 'arnor', en: 'Arnor', hu: ['Arnor'], status: 'ok', scope: 'slice' },
  { id: 'rhudaur', en: 'Rhudaur', hu: ['Rhudaur'], status: 'ok', scope: 'slice' },
  { id: 'carn-dum', en: 'Carn Dûm', hu: ['Carn Dûm'], status: 'verify', scope: 'slice', note: '[ellenőrizendő] spelling: Belényi has "Carn-Dûm"' },
  { id: 'ranger', en: 'Ranger (of the North)', hu: ['kósza', 'kószák'], status: 'ok', scope: 'slice' },
  { id: 'black-rider', en: 'Black Rider', hu: ['Fekete Lovas', 'Fekete Lovasok'], status: 'ok', scope: 'slice' },
  { id: 'witch-king', en: 'Witch-king of Angmar', hu: ['Angmar Boszorkányura', 'a Boszorkányúr', 'Boszorkányúr'], status: 'ok', scope: 'slice' },
  // W-13e (K-48): the orc raiders from the Misty Mountains [értelmezés: a raiding band in Eriador]
  { id: 'orc', en: 'Orc', hu: ['ork', 'orkok'], status: 'ok', scope: 'slice', note: 'the Göncz translation uses "ork"' },
  { id: 'misty-mountains', en: 'Misty Mountains', hu: ['Ködhegység', 'Ködhegységi'], status: 'ok', scope: 'slice', note: 'FR II/3' },
  { id: 'nazgul', en: 'Nazgûl, Ringwraiths', hu: ['nazgûl', 'nazgûlok', 'gyűrűlidérc', 'gyűrűlidércek'], status: 'ok', scope: 'slice', note: 'lower case' },
  { id: 'athelas', en: 'athelas / kingsfoil', hu: ['athelas'], status: 'ok', scope: 'slice', note: 'the Hungarian of "kingsfoil" is [ellenőrizendő] (RotK V/8): not used' },
  { id: 'dunedain', en: 'Dúnedain', hu: ['dúnadánok', 'dúnadán'], status: 'verify', scope: 'slice', note: '[ellenőrizendő] the accent (hu.wiki article title "Dúnadanok")' },
  { id: 'sarn-ford', en: 'Sarn Ford', hu: ['Sarn-gázló'], status: 'ok', scope: 'slice' },

  // --- documents and later candidates (TERV 1.5, second table) ---
  { id: 'old-man-willow', en: 'Old Man Willow', hu: ['Fűzfa apó'], status: 'verify', scope: 'doc', note: '[ellenőrizendő] "Fűzfa apó" or "Fűzfa-apó"' },
  { id: 'bonfire-glade', en: 'Bonfire Glade', hu: ['Máglya-tisztás'], status: 'ok', scope: 'doc' },
  { id: 'high-hay', en: 'High Hay / the Hedge', hu: ['Nagykerítés'], status: 'ok', scope: 'doc' },
  { id: 'buckland', en: 'Buckland', hu: ['Bakfölde'], status: 'ok', scope: 'doc', note: 'hu.wiki article title "Bakföld"' },
  { id: 'crickhollow', en: 'Crickhollow', hu: ['Töbörlyuk'], status: 'ok', scope: 'doc' },
  { id: 'brandywine-bridge', en: 'Brandywine Bridge', hu: ['Borbuggyan-híd', 'Borbuggyan'], status: 'verify', scope: 'doc', note: '"Borbuggyan" ok; the bridge’s form [ellenőrizendő]' },
  { id: 'prancing-pony', en: 'The Prancing Pony', hu: ['Pajkos Póni'], status: 'ok', scope: 'doc' },
  { id: 'chetwood', en: 'Chetwood', hu: ['Cseterdő'], status: 'ok', scope: 'doc' },
  { id: 'midgewater', en: 'Midgewater Marshes', hu: ['Szúnyogos Mocsár'], status: 'ok', scope: 'doc' },
  { id: 'weathertop', en: 'Weathertop', hu: ['Széltető'], status: 'ok', scope: 'doc' },
  { id: 'last-bridge', en: 'Last Bridge', hu: ['Utolsó Híd', 'Utolsó Hídnál'], status: 'ok', scope: 'doc' },
  // W-37: the names of the new campaign's UI (the Shire chapter select, the invocations, the rest pages)
  { id: 'shire', en: 'the Shire', hu: ['Megye'], status: 'ok', scope: 'slice', note: 'the first area of the campaign (TERV-2); "a Megye"' },
  { id: 'green-dragon', en: 'the Green Dragon (inn, Bywater)', hu: ['Zöld Sárkány'], status: 'ok', scope: 'slice', note: 'the inn at Bywater (FR I/2); the respec site (TERV-2b)' },
  { id: 'elrond', en: 'Elrond', hu: ['Elrond'], status: 'ok', scope: 'slice' },
  { id: 'star-kindler', en: 'Star-kindler (Gilthoniel, Elbereth)', hu: ['Csillaggyújtó'], status: 'verify', scope: 'slice', note: '[ellenőrizendő] the Hungarian form of "Gilthoniel / Star-kindler" in the Göncz translation (the hymn, FR II/1)' },
  // W-55: the owners named in the Shire / Rivendell item names (TERV-2 8.3 / 8.4)
  { id: 'bilbo', en: 'Bilbo Baggins', hu: ['Bilbó', 'Bilbó Zsákos'], status: 'ok', scope: 'doc' },
  { id: 'farmer-maggot', en: 'Farmer Maggot', hu: ['Zsizsik gazda', 'Zsizsik'], status: 'ok', scope: 'doc' },
  { id: 'took', en: 'Took', hu: ['Tuk', 'Tukok', 'Tuk-címer', 'Tuk-címerrel'], status: 'ok', scope: 'doc' },
  { id: 'gloin', en: 'Glóin', hu: ['Glóin'], status: 'ok', scope: 'doc' },
  // W-73 (W-53 open item 1): the Rivendell hub's names (NPC cards, the library's lore)
  { id: 'groin', en: 'Gróin (Glóin’s father)', hu: ['Gróin'], status: 'ok', scope: 'doc', note: '"Glóin, Gróin fia" (FR II/1)' },
  { id: 'glorfindel', en: 'Glorfindel', hu: ['Glorfindel'], status: 'ok', scope: 'doc', note: 'FR I/12 (Sindarin, the same in the translation)' },
  { id: 'lonely-mountain', en: 'the Lonely Mountain (Erebor)', hu: ['Magányos Hegy', 'Magányos-hegy'], status: 'verify', scope: 'doc', note: '[ellenőrizendő] the capitals / hyphen in the Göncz translation (hu.wiki "Magányos-hegy")' },
  { id: 'baranduin', en: 'Baranduin (the Brandywine)', hu: ['Baranduin'], status: 'ok', scope: 'doc', note: 'Sindarin, unchanged; "Borbuggyan" is the hobbits’ name' },
  { id: 'dark-lord', en: 'the Dark Lord (Sauron)', hu: ['Sötét Úr'], status: 'ok', scope: 'doc', note: '"a Sötét Úr"' },
  { id: 'council-of-elrond', en: 'the Council of Elrond', hu: ['Tanács', 'Elrond Tanácsa'], status: 'verify', scope: 'doc', note: '[ellenőrizendő] FR II/2 chapter title "Elrond tanácsa" (capital?)' },
  { id: 'trollshaws', en: 'Trollshaws', hu: ['Troll-vadon'], status: 'verify', scope: 'doc', note: '[ellenőrizendő] the hyphen' },
  { id: 'ford-of-bruinen', en: 'Ford of Bruinen', hu: ['Brúinen gázlója', 'Gázló'], status: 'ok', scope: 'doc', note: 'W-73: "a Gázló" (FR I/12 "Flight to the Ford")' },
  { id: 'rivendell', en: 'Rivendell', hu: ['Völgyzugoly'], status: 'ok', scope: 'doc' },
  { id: 'moria', en: 'Moria', hu: ['Mória'], status: 'ok', scope: 'doc' },
  { id: 'hollin', en: 'Hollin', hu: ['Magyalföld'], status: 'ok', scope: 'doc' },
  { id: 'chamber-of-mazarbul', en: 'Chamber of Mazarbul', hu: ['Krónikák Terme'], status: 'ok', scope: 'doc' },
  { id: 'bridge-of-khazad-dum', en: 'Bridge of Khazad-dûm', hu: ['Khazad-dûm hídja'], status: 'ok', scope: 'doc', note: 'FR II/5 chapter title' },
  { id: 'watcher-in-the-water', en: 'Watcher in the Water', hu: ['a Tó őre'], status: 'ok', scope: 'doc' },
  { id: 'isengard', en: 'Isengard', hu: ['Vasudvard'], status: 'ok', scope: 'doc', note: 'Belényi; TT III/8 chapter title' },
  { id: 'dead-marshes', en: 'Dead Marshes', hu: ['Holtláp'], status: 'ok', scope: 'doc' },
  { id: 'lothlorien', en: 'Lothlórien', hu: ['Lothlórien'], status: 'ok', scope: 'doc' },
  { id: 'minas-tirith', en: 'Minas Tirith', hu: ['Minas Tirith'], status: 'ok', scope: 'doc' },
  { id: 'morgul-knife', en: 'Morgul-knife', hu: ['Morgul-tőr'], status: 'ok', scope: 'doc' },
  { id: 'knife-in-the-dark', en: '"A Knife in the Dark" (FR I/11)', hu: ['Tőr a sötétben'], status: 'ok', scope: 'doc' },
  { id: 'sting', en: 'Sting', hu: ['Fullánk'], status: 'ok', scope: 'doc' },
  { id: 'orcrist', en: 'Orcrist', hu: ['Orkrist'], status: 'ok', scope: 'doc' },
  { id: 'glamdring', en: 'Glamdring', hu: ['Glamdring'], status: 'ok', scope: 'doc' },
  { id: 'anduril', en: 'Andúril, Narsil', hu: ['Andúril', 'Narsil'], status: 'ok', scope: 'doc' },
  { id: 'mithril', en: 'mithril', hu: ['mithril'], status: 'ok', scope: 'doc' },
  { id: 'merry', en: 'Meriadoc (Merry) Brandybuck', hu: ['Trufa'], status: 'ok', scope: 'doc', note: 'in text only "Trufa" (full: Borbak Trufiádok)' },
  { id: 'edain', en: 'Edain', hu: ['edánok'], status: 'verify', scope: 'avoid', note: '[ellenőrizendő] not in item names ("ősi kovácsmunka")' },
  { id: 'great-plague', en: 'Great Plague', hu: ['Nagy Vész', 'Fekete Vész'], status: 'verify', scope: 'avoid', note: '[ellenőrizendő] not in the UI' },
  { id: 'butterbur', en: 'Barliman Butterbur', hu: [], status: 'verify', scope: 'avoid', note: 'uncertain Hungarian form: not in the UI' },
  { id: 'bill-ferny', en: 'Bill Ferny', hu: [], status: 'verify', scope: 'avoid', note: 'uncertain Hungarian form: not in the UI' },
]);

/**
 * Descriptive (not proper) names, lower case, ours around canon images [értelmezés]. They are allowed in the UI; the
 * lore QA must not report them as unknown proper names.
 */
export const DESCRIPTIVE = Object.freeze([
  'sírhalott', 'halom-őr sírhalott', 'kúszó kar', 'árnyharcos', 'déli gazember', 'a nagy halom buckamanója', 'csészealj-tető',
  'két dőlt kő', 'kósza-tűz', 'földsánc-erőd', 'nagy kőkör', 'mélyút', 'gyógyfüves kulacs', 'ősi kovácsmunka',
  'nyugathoni acélszilánk', 'cardolani pajzs', 'cardolani láncing', 'dombi troll', 'halom szelleme',
  // W-13d (K-48 / K-52): the brigand band, Bill Ferny's southern cronies [értelmezés]
  'késes gazember', 'bunkós gazember', 'pajzsos gazember', 'nagydarab gazember', 'íjász gazember', 'útonálló', 'gazfickó',
  // W-13e (K-48): the orc raiders
  'kis ork', 'nagy ork', 'ork íjász', 'ork-portyázó',
  // W-73: the road's enemies of W-51c (orcs) and W-51d (wolf-riders — the Hobbit's "wolf-riders"; crebain FR II/3)
  'ork-felderítő', 'pajzsos ork', 'fáklyás ork', 'ork-főnök', 'farkaslovas', 'crebain', 'crebain-csapat',
]);

/**
 * Terms that must never appear in the UI (TERV 8.4 lore QA). `re` is matched case-insensitively with the Unicode flag;
 * the look-behind `(?<!\p{L})` makes a term match only at a word start, so suffixed forms are caught ("lidércek") but
 * compounds of allowed words are not ("gyűrűlidérc"). "Vasudvar" must not match the correct "Vasudvard".
 */
export const BLACKLIST = Object.freeze([
  { term: 'lidérc', re: '(?<!\\p{L})lidérc', reason: 'the Hungarian edition uses it for the Nazgûl; the wights are "buckamanó" (D-45); "lidércfény" is out too' },
  { term: 'Öreg Fűz', re: '(?<!\\p{L})öreg\\s+fűz', reason: 'Old Man Willow is "Fűzfa apó" (LE A-08)' },
  { term: 'Kapu Őre', re: '(?<!\\p{L})kapu\\s+őr', reason: 'the Watcher in the Water is "a Tó őre" (LE A-32)' },
  { term: 'Vasudvar', re: '(?<!\\p{L})vasudvar(?!d)', reason: 'Isengard is "Vasudvard" (LE A-31)' },
  { term: 'morgul-kés', re: '(?<!\\p{L})morgul-kés', reason: 'the Morgul-knife is "Morgul-tőr" (LE A-30)' },
  { term: 'Kés a sötétben', re: '(?<!\\p{L})kés\\s+a\\s+sötétben', reason: 'the chapter is "Tőr a sötétben" (LE A-29)' },
  { term: 'bross', re: '(?<!\\p{L})bross', reason: 'the treasure is a "melltű"; the blue-stone brooch is canon and not in our mound (LE B-28)' },
  { term: 'királyfű', re: '(?<!\\p{L})királyf[űü]', reason: 'the Hungarian of "kingsfoil" is unverified: only "athelas" (D-15)' },
]);

let compiled = null;

/** Blacklisted terms found in a text: [{ term, at, reason }]. */
export function findBlacklisted(text) {
  compiled ||= BLACKLIST.map((b) => ({ ...b, rx: new RegExp(b.re, 'giu') }));
  const out = [];
  for (const b of compiled) {
    b.rx.lastIndex = 0;
    let m;
    while ((m = b.rx.exec(text))) out.push({ term: b.term, at: m.index, reason: b.reason });
  }
  return out;
}

/** Every allowed Hungarian form (proper names of the given scopes + descriptive names). */
export function allowedForms(scopes = ['slice', 'doc']) {
  const forms = [GAME_TITLE.hu, CHAPTER_TITLE.hu, ...DESCRIPTIVE];
  for (const n of NAMES) if (scopes.includes(n.scope)) forms.push(...n.hu);
  return forms;
}

/** The Hungarian name by id (first form), for UI code: name('barrow-downs') → 'Sírbuckák'. */
export function name(id) {
  const n = NAMES.find((x) => x.id === id);
  if (!n || !n.hu.length) throw new Error(`names: no Hungarian form for ${id}`);
  return n.hu[0];
}
