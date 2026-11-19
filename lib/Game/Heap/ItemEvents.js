/**
 * The heap events of a party item, by item and target (Suikoden-Bizhawk-HUD ASK 106, user McDohl, party L-fire-slow, ticks from R = the tick the item resolves). The Medicine and Mega medicine
 * build a 368-byte block and 4 / 8 sparkles (a 52-byte header and two arrays of A bytes each) and free them all 64 ticks later; the Needle one 368-byte block, freed 4 ticks later. A is 80 when the
 * target is McDohl or Cleo (ASK 125's Medicine on Cleo) and 40 for the other five members recorded (Viktor, Flik, Luc, Hellion, Tengaar); another character's is not recorded. The Mega medicine's list is the recorded one
 * (PARTY_ACTION_EVENTS m1I4t*); the Medicine's is the same effect with 4 sparkles, its free order assumed from it (the recording gives the sizes and the 64-tick lifetime, not the order).
 * The Antitoxin on a poisoned member (ASK 124, Flik on the Oannes): one 368-byte block and one sparkle (52, 40, 40), freed 32 ticks later, in the frame the poison's icon is freed (the sparkle's arrays,
 * its header, the 368 block, then the icon's: Medicine's order with one sparkle). Not recorded: the Dragon seal incense (6 x 368 + 12 x 52 + arrays for all six members, the order not given).
 */

/** The size of the sparkle arrays by target character */
const ARRAY_BYTES = /** @type {Record<string, number>} */ ({
  MCDOHL: 80,
  CLEO: 80,
  VIKTOR: 40,
  FLIK: 40,
  LUC: 40,
  HELLION: 40,
  TENGAAR: 40,
});

/** The sparkles of a Medicine (4) and a Mega medicine (8) @type {Record<string, number>} */
const SPARKLES = { MEDICINE: 4, MEGA_MEDICINE: 8, ANTITOXIN: 1 };

/** Ticks from R to the frees */
const SPARKLE_LIFE = 64;
const ANTITOXIN_LIFE = 32;
const NEEDLE_LIFE = 4;

/**
 * @param {string} itemKey @param {string | undefined} target - the target character's key
 * @returns {{ events: number[], groups: [number, number][] } | undefined} the events (the HeapSpellEvents format) and their [tick from R, count] groups; undefined: not recorded
 */
export function itemEvents(itemKey, target) {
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
