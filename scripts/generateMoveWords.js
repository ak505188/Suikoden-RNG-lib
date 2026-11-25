// Writes lib/Game/Heap/EnemyMoveWords.js from the agent's per-allocation word tables (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask45_<enemy>_words_v10.json, ASK 45).
// usage: node scripts/generateMoveWords.js [<Suikoden-Bizhawk-HUD>/enemy_profiles/vfx_effects]
// then: npx prettier --write lib/Game/Heap/EnemyMoveWords.js
import fs from 'node:fs';
import { GENERATED_MOVE_EVENTS } from '../lib/Game/Heap/GeneratedMoveEvents.js';
import { deriveMoveTables } from '../lib/Game/Heap/GeneratedMoves.js';
import { WORD_FLAG } from '../lib/Game/Heap/MoveWordFlags.js';
import { HUD } from './hud.js';

const DIR = process.argv[2] ?? `${HUD}/enemy_profiles/vfx_effects`;
const ORACLE_GEN = process.env.ORACLE_GEN ?? `${HUD}/enemy_profiles/vfx_effects/oracle_gen`;

/** The words the recorded oracles contradict (scripts/calibrateMoveWords.mjs): "ENEMY.move" -> [[allocation index, byte offset], ...] @type {Record<string, [number, number][]>} */
const DROPS = JSON.parse(
  fs.readFileSync(new URL('./data/moveWordDrops.json', import.meta.url), 'utf8'),
);
/** @param {[number, [number, number, number?, number?][]][]} table @param {string} name */
const withoutDrops = (table, name) =>
  table
    .map(
      ([index, words]) =>
        /** @type {[number, [number, number, number?][]]} */ ([
          index,
          words.filter(([offset]) => !DROPS[name]?.some(([i, o]) => i === index && o === offset)),
        ]),
    )
    .filter(([, words]) => words.length > 0);

/** The base of the console's cached RAM: an address of the arena with its top byte 0x80 */
const KSEG0 = 0x80000000;

/**
 * The addresses the allocations of a sample round had (the `a` lines of the agent's rounds file: frame, size, address, return address), by the order they were made in.
 * @param {{ rounds: [string, number][] }} type @returns {{ size: number, addr: number, ra: string }[] | undefined}
 */
function sampleAllocations(type) {
  const [stem, round] = type.rounds?.[0] ?? [];
  if (!stem) return undefined;
  const file = `${ORACLE_GEN}/${stem}_rounds.txt`;
  if (!fs.existsSync(file)) return undefined;
  /** @type {{ size: number, addr: number, ra: string }[]} */
  const out = [];
  let inRound = false;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const header = line.match(/^ROUND (\d+) /);
    if (header) inRound = Number(header[1]) === round;
    else if (inRound) {
      const m = line.match(/^ {2}F\d+ a (\d+) ([0-9a-f]{8}) ([0-9a-f]{8})$/);
      if (m) out.push({ size: Number(m[1]), addr: parseInt(m[2], 16) >>> 0, ra: m[3] });
    }
  }
  return out;
}

/**
 * A move table's pointers into the move's own allocations (the loader's relocated offsets: the 16384-byte block of a Special holds addresses of itself and of the blocks allocated next to it) as offsets from the
 * allocation they point into, flagged RELATIVE (LINK for a link of the ordering table, whose size byte is on top; MoveWordFlags.js) with that allocation's index (omitted for the word's own): they hold the recorded value only where the blocks lie at the recorded addresses, and follow the blocks
 * elsewhere (the Strong Arm group's Kobold Mage: its blocks 160 bytes lower than the Kobold Mage group's).
 * @param {[number, [number, number, number?, number?][]][]} table @param {{ rounds: [string, number][], allocs?: { size: number, ra: string }[] }} type @param {boolean} [loaderFreed] - the move's loader block is freed within it and its addresses are reused by the blocks that follow (Neclord's Lightning: the pointers into the chain take the chain's block)
 * @returns {[number, [number, number, number?, number?][]][]}
 */
function pointersRelative(table, type, loaderFreed = false) {
  const allocs = sampleAllocations(type);
  const own = type.allocs?.length ?? 0;
  if (!allocs) return table;
  // (the blocks the address lies in overlap when one is freed before the next is allocated: the loader's block, freed within the move, shares addresses with the blocks that follow it: a pointer out of another block takes the last, which is the one that lives on)
  const into = (/** @type {number} */ address, /** @type {number} */ own_) => {
    const hits = allocs
      .slice(0, own)
      .flatMap((a, i) => (address >= a.addr && address < a.addr + a.size ? [i] : []));
    // (Neclord's Lightning only: the other moves' pointers keep the first block, which they were calibrated on)
    if (loaderFreed && hits.length > 1 && allocs[hits[0]].size === 16384 && !hits.includes(own_))
      return /** @type {number} */ (hits.at(-1));
    return hits[0] ?? -1;
  };
  // (the sample round's first allocations are the move's: the table's own, same sizes and return addresses)
  const ok = (type.allocs ?? []).every(
    (a, i) => allocs[i]?.size === a.size && allocs[i]?.ra === a.ra,
  );
  if (!ok) return table;
  return table.map(([index, words]) => [
    index,
    words.map(([offset, word, partial]) => {
      if (partial)
        return /** @type {[number, number, number?, number?]} */ ([offset, word, partial]);
      // (a link in the packets' ordering table: the size byte (below 0x20) on top and the address, the arena's, in the low 24 bits: WORD_FLAG.LINK, the offset taken from the block's low 24 bits)
      const tagged = word >>> 24 !== KSEG0 >>> 24 && word >>> 24 < 0x20;
      const j = into(tagged ? (KSEG0 | (word & 0xffffff)) >>> 0 : word, index);
      if (j < 0) return /** @type {[number, number, number?, number?]} */ ([offset, word]);
      const base = tagged ? allocs[j].addr & 0xffffff : allocs[j].addr;
      const flag = tagged ? WORD_FLAG.LINK : WORD_FLAG.RELATIVE;
      return j === index
        ? /** @type {[number, number, number?, number?]} */ ([offset, word - base, flag])
        : /** @type {[number, number, number?, number?]} */ ([offset, word - base, flag, j]);
    }),
  ]);
}

/** The move types by enemy file and allocation count: [enemy key, move name] (the simulator's ENEMY_MOVE_EVENTS names) @type {Record<string, Record<number, [string, string]>>} */
const MOVES = {
  wyvern: { 21: ['WYVERN', 'BreathWind'], 135: ['WYVERN', 'BreathFire'] },
  clay_doll: {
    9: ['CLAY_DOLL', 'AttackHit'],
    6: ['CLAY_DOLL', 'Attack'],
    51: ['CLAY_DOLL', 'Special'],
  },
  devil_armor: { 31: ['DEVIL_ARMOR', 'Multi-hit'] },
};

/** The classes whose word the move wrote with one value in every sample (a `stale` word is the earlier owner's, `varies` / `by_*` depend on the fight, `shadowed` / `rebuild` are later blocks') */
const KEEP = /^const\|(written|partly)$/;

/**
 * Whether a recorded word is one the move wrote with a constant value. Not the word at +12 of the Wyvern's hit-effect objects (a 40-byte block of caller 0x800e2084 in its breath sets): the effect
 * animates its low byte every 4 frames while it lives (0x80, 0xa0, 0xc0, 0xe0 and then it stops, ASK 138: the block at 0x80190c50 in the Beat'em Up's cast round reads 0x6dfb40e0 at its free, 97 frames
 * after its allocation), so the samples' `0x6d000000` (the top byte the move wrote, the rest what the memory held) is not the word at the free of another life. Only one lifetime was recorded: the word
 * is left unknown instead of modelled. (The other monsters' hit objects have the same code; their samples match in their own fights and no other life was recorded.)
 * @param {[number, string, string | null]} w @param {{ size: number, ra: string }} alloc @param {string} enemy
 */
function keepWord(w, alloc, enemy) {
  if (!KEEP.test(w[1]) || w[2] === null) return false;
  return !(enemy === 'WYVERN' && w[0] === 12 && alloc.size === 40 && alloc.ra === '800e2084');
}

/**
 * The words of one recorded allocation that the move wrote with a constant value, as [byte offset, word].
 * @param {{ size: number, ra: string, words: [number, string, string | null][] }} alloc @param {string} [enemy]
 * @returns {[number, number][]}
 */
const constantWords = (alloc, enemy = '') =>
  alloc.words
    .filter((w) => keepWord(w, alloc, enemy))
    .map((w) => [w[0], parseInt(/** @type {string} */ (w[2]), 16) >>> 0]);

/**
 * A move's table from the agent's type: [allocation index, constant words] for the allocations that have any.
 * @param {{ allocs: { index: number, size: number, ra: string, words: [number, string, string | null][] }[] }} type @param {string} [enemy]
 * @returns {[number, [number, number, number?, number?][]][]}
 */
function wordTable(type, enemy = '') {
  /** @type {[number, [number, number][]][]} */
  const table = [];
  for (const alloc of type.allocs) {
    const words = constantWords(alloc, enemy);
    if (words.length) table.push([alloc.index, words]);
  }
  return table;
}

/** @type {Record<string, Record<string, [number, [number, number, number?, number?][]][]>>} */
const out = {};
for (const [file, moves] of Object.entries(MOVES)) {
  const types = JSON.parse(fs.readFileSync(`${DIR}/ask45_${file}_words_v10.json`, 'utf8'));
  for (const type of types) {
    const move = moves[/** @type {keyof typeof moves} */ (type.signature_len)];
    if (!move) continue;
    const [enemy, name] = move;
    (out[enemy] ??= {})[name] = pointersRelative(wordTable(type, enemy), type);
  }
}

// Viperman + Delf: one combined allocation list per round (ASK 38 timing: Delf's first five triples, Viperman's 116 and five triples, Delf's other five triples, Delf's
// spark, Viperman's spark); the 52-allocation type splits into the two monsters' own lists
{
  const types = JSON.parse(fs.readFileSync(`${DIR}/ask45_viperman_delf_words_v10.json`, 'utf8'));
  const type = types.find(
    (/** @type {{ signature_len: number, allocs: { size: number }[] }} */ t) =>
      t.signature_len === 52 && t.allocs[15].size === 116,
  );
  if (type) {
    /** @type {[number, [number, number][]][]} */
    const viperman = [];
    /** @type {[number, [number, number][]][]} */
    const delf = [];
    for (const alloc of type.allocs) {
      const i = alloc.index;
      /** @type {[number, number]} */
      const where = i < 15 ? [1, i] : i < 31 ? [0, i - 15] : i < 49 ? [1, i - 16] : [0, i - 33];
      const words = constantWords(alloc);
      if (words.length) (where[0] ? delf : viperman).push([where[1], words]);
    }
    out.VIPERMAN = { Attack: viperman };
    out.DELF = Object.fromEntries(
      ['AttackHit', 'Attack', 'AttackC', 'AttackD'].map((name) => [name, delf]),
    );
  }
}
// The Veteran Soldiers' bow (ASK 140): the extractor's types hold the round's three shots together (a shot's 6-block set 52, 40, 40, 24, 40, 40; a hit's spark 52, 80, 80). A word is a shot's when it
// is constant in every set of its kind in every type (the sets sit at different positions of the types: the shooters' slots and the hits differ); a hit's table is the set's and the spark's
{
  const file = `${DIR}/ask45_veteran_soldier_bow_words_v10.json`;
  if (fs.existsSync(file)) {
    const types = JSON.parse(fs.readFileSync(file, 'utf8'));
    /** @type {Map<string, Map<string, number | null>>} set kind -> "block of the set:offset" -> the one value or null when sets disagree */
    const seen = new Map();
    for (const type of types) {
      /** @type {{ size: number, words: [number, string, string | null][] }[]} */
      const allocs = type.allocs;
      for (let p = 0; p < allocs.length;) {
        const spark = allocs[p].size === 52 && allocs[p + 1]?.size === 80;
        const kind = spark ? 'spark' : 'set';
        const length = spark ? 3 : 6;
        const words = seen.get(kind) ?? new Map();
        seen.set(kind, words);
        for (let j = 0; j < length; j++)
          for (const w of allocs[p + j].words) {
            const key = `${j}:${w[0]}`;
            const value = keepWord(w, { size: allocs[p + j].size, ra: '' }, '')
              ? parseInt(/** @type {string} */ (w[2]), 16) >>> 0
              : null;
            words.set(key, !words.has(key) || words.get(key) === value ? value : null);
          }
        p += length;
      }
    }
    /** @param {string} kind @param {number} base @returns {[number, [number, number][]][]} */
    const table = (kind, base) => {
      /** @type {Map<number, [number, number][]>} */
      const byBlock = new Map();
      for (const [key, value] of seen.get(kind) ?? []) {
        if (value === null) continue;
        const [j, offset] = key.split(':').map(Number);
        byBlock.set(base + j, [...(byBlock.get(base + j) ?? []), [offset, value]]);
      }
      return [...byBlock]
        .sort((a, b) => a[0] - b[0])
        .map(([i, words]) => [i, words.sort((a, b) => a[0] - b[0])]);
    };
    out.VETERAN_SOLDIER_BOW = {
      AttackMiss: table('set', 0),
      AttackHit: [...table('set', 0), ...table('spark', 6)],
    };
  }
}
// every other package with a one-kind extractor entry: the table of the allocation count that the derived move's events have (the move name from the labelled types)
{
  // (moves whose table states a wrong word in an oracle: left to the events only; SKIP env for experiments)
  const SKIP = new Set([
    // (Oannes' Special: its spark's words follow the target's position and the table has 4 samples: a wrong word in the 3c6ef362 oracle)
    'OANNES.Special',
    ...(process.env.SKIP ?? '').split(',').filter(Boolean),
  ]);
  const HAND = new Set([
    'wyvern',
    'clay_doll',
    'devil_armor',
    'viperman_delf',
    'banshee',
    'siren53',
  ]);
  const derived = deriveMoveTables(GENERATED_MOVE_EVENTS);
  for (const file of fs.readdirSync(DIR).filter((f) => /^ask45_.*_words_v10\.json$/.test(f))) {
    const pkg = file.slice(6, -15);
    const data = GENERATED_MOVE_EVENTS[pkg];
    if (HAND.has(pkg) || !data || new Set(data.enemyKeys).size !== 1) continue;
    const key = data.enemyKeys[0];
    if (out[key]) continue;
    const types = JSON.parse(fs.readFileSync(`${DIR}/${file}`, 'utf8'));
    for (const [name, events] of Object.entries(derived.events[key] ?? {})) {
      const allocs = events.filter((e) => e > 0).length;
      const sizes = events.filter((e) => e > 0);
      // (a move split out of a group of several kinds, ASK 140: its allocations are the first of the round's type, the other kinds' come after: the type whose first sizes are the move's, the one with most samples)
      const type =
        types.find((/** @type {{ signature_len: number }} */ t) => t.signature_len === allocs) ??
        types
          .filter(
            (/** @type {{ allocs: { size: number }[] }} */ t) =>
              t.allocs.length > allocs && sizes.every((size, i) => t.allocs[i].size === size),
          )
          .sort(
            (/** @type {{ samples: number }} */ a, /** @type {{ samples: number }} */ b) =>
              b.samples - a.samples,
          )[0];
      if (!type) continue;
      const table = wordTable(type);
      // (a missed Attack's table states a wrong word in the Death Boar, Death Machine, Kobold, Ninja, Earth Golem and Rock Buster oracles, and the Ninja's Special: events only there)
      if (name === 'Special' && key.startsWith('NINJA')) continue;
      if (table.length && !SKIP.has(`${key}.${name}`)) {
        (out[key] ??= {})[name === 'Attack' ? 'AttackMiss' : name] = pointersRelative(
          table,
          type,
          key === 'NECLORD_L' && name === 'Lightning',
        );
      }
    }
  }
}
// (the Bandit (yellow)'s Attack is the Bandit (red)'s: its words, a copy of its own: the drops below edit a key's tables in place)
if (out.BANDIT_RED) out.BANDIT_YELLOW = structuredClone(out.BANDIT_RED);
else console.warn('no BANDIT_RED words: the Bandit (yellow) has none either');
// (the words the recorded oracles contradict, from every section above; a move's words that only hold alone, in the fight of its own kind, are kept as `<move>@<group key>`: the Magic Shield's Special has
// ordering-table links of the other draw buffer among three Black Elementals, ASK 143 item 1)
const SOLO = new Set(['MAGIC_SHIELD.Special']);
for (const [key, moves] of Object.entries(out))
  for (const [name, table] of Object.entries(moves)) {
    if (SOLO.has(`${key}.${name}`)) moves[`${name}@${key}`] = table;
    moves[name] = withoutDrops(table, `${key}.${name}`);
  }
const body = JSON.stringify(out);
fs.writeFileSync(
  new URL('../lib/Game/Heap/EnemyMoveWords.js', import.meta.url),
  `/**
 * The words an enemy move leaves in the blocks it allocated, per allocation (ASK 45; Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask45_moves.py over the recorded
 * oracles): only the words the move wrote with one value in every recorded sample (position independent). Generated by scripts/generateMoveWords.js.
 * enemy key -> move -> [allocation index of the move, [[byte offset, word, flag?, allocation?]]] (the flags are WORD_FLAG, MoveWordFlags.js: 1 PARTIAL, 2 CLEARED, 3 RELATIVE: the word is an offset from an allocation of the move, the word's own or the one at the fourth element, a pointer into it, 4 LINK)
 * @type {Record<string, Record<string, [number, [number, number, import('./MoveWordFlags.js').WordFlag?, number?][]][]>>}
 */
export const ENEMY_MOVE_WORDS = ${body};
`,
);
