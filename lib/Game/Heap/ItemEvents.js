/**
 * The heap events of a party item, by item and target (Suikoden-Bizhawk-HUD ASK 106, user McDohl, party L-fire-slow, ticks from R = the tick the item resolves). The Medicine and Mega medicine
 * build a 368-byte block and 4 / 8 sparkles (a 52-byte header and two arrays of A bytes each) and free them all 64 ticks later; the Needle one 368-byte block, freed 4 ticks later. A is 80 when the
 * target is McDohl, Cleo, Kanak or Eikei and 40 for the 51 other characters recorded (Viktor, Flik, Luc, Hellion and Tengaar: ASK 106; 46 more in ASK 130's medicine_sparkles.csv, one Medicine on each); a character not in the table is not recorded. The Mega medicine's list is the recorded one
 * (PARTY_ACTION_EVENTS m1I4t*); the Medicine's is the same effect with 4 sparkles, its free order assumed from it (the recording gives the sizes and the 64-tick lifetime, not the order).
 * The Antitoxin on a poisoned member (ASK 124, Flik on the Oannes): one 368-byte block and one sparkle (52, 40, 40), freed 32 ticks later, in the frame the poison's icon is freed (the sparkle's arrays,
 * its header, the 368 block, then the icon's: Medicine's order with one sparkle). The Dragon seal incense (ASK 130, McDohl, round 2, on two Kobolds and the Banshee): for every member in slot order the Medicine's list with two sparkles, all on the tick the incense fires (the user's busy clear + 1) and freed 64 ticks later.
 */

/** The size of the sparkle arrays by target character */
const ARRAY_BYTES = /** @type {Record<string, number>} */ ({
  ALEN: 40,
  ANJI: 40,
  CAMILLE: 40,
  CLEO: 80,
  EIKEI: 80,
  EILEEN: 40,
  FLIK: 40,
  FUKIEN: 40,
  FUMA: 40,
  FUTCH: 40,
  FU_SU_LU: 40,
  GEN: 40,
  GON: 40,
  GREMIO: 40,
  GRENSEAL: 40,
  HELLION: 40,
  HIX: 40,
  HUMPHREY: 40,
  JUPPO: 40,
  KAGE: 40,
  KAI: 40,
  KAMANDOL: 40,
  KANAK: 80,
  KASUMI: 40,
  KIRKIS: 40,
  KRIN: 40,
  KUROMIMI: 40,
  LEONARDO: 40,
  LEPANT: 40,
  LIUKAN: 40,
  LUC: 40,
  MAAS: 40,
  MACE: 40,
  MCDOHL: 80,
  MEESE: 40,
  MEG: 40,
  MILIA: 40,
  MOOSE: 40,
  MORGAN: 40,
  MOSE: 40,
  PAHN: 40,
  RONNIE: 40,
  RUBI: 40,
  SANSUKE: 40,
  SHEENA: 40,
  SONYA: 40,
  STALLION: 40,
  SYDONIA: 40,
  SYLVINA: 40,
  TAI_HO: 40,
  TENGAAR: 40,
  VALERIA: 40,
  VARKAS: 40,
  VIKTOR: 40,
  YAM_KOO: 40,
});

/** The sparkles of a Medicine (4) and a Mega medicine (8) @type {Record<string, number>} */
const SPARKLES = { MEDICINE: 4, MEGA_MEDICINE: 8, ANTITOXIN: 1 };

/** Ticks from R to the frees */
const SPARKLE_LIFE = 64;
const ANTITOXIN_LIFE = 32;
const NEEDLE_LIFE = 4;

/**
 * The Dragon seal incense (ASK 130): every member of the party, in slot order, gets a Medicine's effect with two sparkles (368, then two of 52 / A / A), all built on one tick and freed 64 ticks later in
 * the Medicine's order, member by member.
 * @param {string[] | undefined} party - the members' character keys, in slot order
 * @returns {{ events: number[], groups: [number, number][] } | undefined} undefined: a member's array size is not recorded
 */
function incenseEvents(party) {
  if (!party?.length) return undefined;
  const alloc = [];
  const free = [];
  for (const key of party) {
    const bytes = ARRAY_BYTES[key];
    if (bytes === undefined) return undefined;
    const base = alloc.length;
    alloc.push(368, 52, bytes, bytes, 52, bytes, bytes);
    free.push(
      -(base + 3),
      -(base + 4),
      -(base + 2),
      -(base + 6),
      -(base + 7),
      -(base + 5),
      -(base + 1),
    );
  }
  return {
    events: [...alloc, ...free],
    groups: [
      [0, alloc.length],
      [SPARKLE_LIFE, free.length],
    ],
  };
}

/**
 * @param {string} itemKey @param {string | undefined} target - the target character's key
 * @param {string[]} [party] - for an item on the whole party, the members' character keys in slot order
 * @returns {{ events: number[], groups: [number, number][] } | undefined} the events (the HeapSpellEvents format) and their [tick from R, count] groups; undefined: not recorded
 */
export function itemEvents(itemKey, target, party) {
  if (itemKey === 'DRAGON_SEAL_INCENSE') return incenseEvents(party);
  if (itemKey === 'NEEDLE')
    return {
      events: [368, -1],
      groups: [
        [0, 1],
        [NEEDLE_LIFE, 1],
      ],
    };
  const n = SPARKLES[itemKey];
  const bytes = target === undefined ? undefined : ARRAY_BYTES[target];
  if (n === undefined || bytes === undefined) return undefined;
  const alloc = [368, ...Array.from({ length: n }, () => [52, bytes, bytes]).flat()];
  // (each sparkle frees its arrays, then its header; the 368-byte block last)
  const free = [
    ...Array.from({ length: n }, (_, j) => [-(3 + 3 * j), -(4 + 3 * j), -(2 + 3 * j)]).flat(),
    -1,
  ];
  return {
    events: [...alloc, ...free],
    groups: [
      [0, alloc.length],
      [itemKey === 'ANTITOXIN' ? ANTITOXIN_LIFE : SPARKLE_LIFE, free.length],
    ],
  };
}
