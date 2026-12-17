import fs from 'node:fs';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';

/**
 * The generality oracles of ASK 33 part 3 (party L-fire-slow, 3 seeds, six Defend rounds each, the Suikoden-Bizhawk-HUD oracle_gen packages): the arena at the next prompt after
 * each of rounds 1-3 against the one the simulator reaches by playing the rounds with `Battle` from the round-1 prompt, and the five spells cast after 1, 2 and 3 Defend rounds
 * (the party is slow: the monsters move first in the cast round) against the live words.
 *  - two Kobolds (bow), the generic basic Attack (the Clay Doll's blocks); the Fight menu offers "Let go" in place of "Run" there (the battle's mean levels: ASK 34);
 *    free memory is exact (no wrong, no unknown word)
 *  - a Banshee, the ring Special every round (the move's recorded hit frame as the battle's timing input): the layout, the HP and every known word are the recording's; its ring blocks' words are not modelled yet (ASK 34), so the
 *    menu keeps unknown words (`gap` ceilings); the rings' words are (ASK 34): free memory has 1 unknown word (a pad word the game sets between the first prompt and the confirm)
 *  - a Clay Doll (Attack and Special rounds, the Special's recorded hit frame as timing input): the layout and free memory are exact in rounds 1-2; the Special's wrapper objects' words are not
 *    modelled yet (menu gap ceiling)
 *  - a Wyvern, the breath (Wind or Fire by the script's roll, the move's recorded hit frame as the battle's timing input): the layout, the HP, free memory and the menu are exact (the draw index follows the battle's ticks)
 * `rollLead` (default 2) is how many frames ahead of the hit tick the recorded damage rolls are (`frame - rollLead - lag` is the hit tick); the Banshee's and Wyvern's are 1: ASK timed their rolls, and the hit is
 * the HP change, one tick after them
 * @type {{ name: string, label: string, dir: string, enemies: string[], positions?: number[], timed?: boolean, fast?: boolean, party?: string, index: number, rounds?: number, seeds?: string[], castSeeds?: string[], escapable?: boolean, script?: 'neclord', menuDelay?: number, casts?: number[], rollLead?: number, gap: { free: number, menu: number }, }[]}
 */
const HAND_WRITTEN = [
  {
    name: 'clay_doll',
    label: 'a Clay Doll',
    dir: 'oracle_clay_doll_battle',
    enemies: [ENEMY_KEYS.CLAY_DOLL],
    index: 0,
    timed: true,
    rounds: 2,
    casts: [1, 2],
    // (523 since ASK 140: 105 of the Clay Doll's table words are left out, the oracles of the Red Elementals' group contradict them)
    gap: { free: 0, menu: 523 },
  },
  {
    name: 'kobold2',
    label: 'two Kobolds (bow)',
    dir: 'oracle_kobold2',
    enemies: [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW],
    index: 0,
    gap: { free: 0, menu: 210 },
  },
  {
    name: 'banshee',
    label: 'a Banshee',
    dir: 'oracle_banshee',
    enemies: [ENEMY_KEYS.BANSHEE],
    index: 0,
    timed: true,
    rollLead: 1,
    gap: { free: 1, menu: 2150 },
  },
  {
    name: 'wyvern',
    label: 'a Wyvern',
    dir: 'oracle_wyvern',
    enemies: [ENEMY_KEYS.WYVERN],
    index: 1,
    timed: true,
    rollLead: 1,
    gap: { free: 0, menu: 940 },
  },
  // the fast party (L-fire: McDohl and Luc act before the monsters): the same fights
  {
    name: 'kobold2',
    label: 'two Kobolds (bow), fast party',
    dir: 'oracle_kobold2_fast',
    enemies: [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW],
    fast: true,
    index: 0,
    gap: { free: 0, menu: 210 },
  },
  {
    name: 'banshee',
    label: 'a Banshee, fast party',
    dir: 'oracle_banshee_fast',
    casts: [], // (the cast round's own hit tick, delayed by the fast caster, is not in the recording)
    enemies: [ENEMY_KEYS.BANSHEE],
    timed: true,
    rollLead: 1,
    fast: true,
    index: 0,
    gap: { free: 1, menu: 2230 },
  },
  {
    name: 'wyvern',
    label: 'a Wyvern, fast party',
    dir: 'oracle_wyvern_fast',
    casts: [], // (the cast round's own hit tick, delayed by the fast caster, is not in the recording)
    enemies: [ENEMY_KEYS.WYVERN],
    timed: true,
    rollLead: 1,
    fast: true,
    index: 1,
    gap: { free: 0, menu: 940 },
  },
  // Dwarf Lv21 (ASK 36 part 4): an Attack-only monster of another family (a hit builds the generic spark only, a miss nothing)
  {
    name: 'dwarf',
    label: 'a Dwarf, fast party',
    dir: 'oracle_dwarf_fast',
    enemies: [ENEMY_KEYS.DWARF],
    fast: true,
    index: 0,
    gap: { free: 0, menu: 70 },
  },
  {
    name: 'dwarf',
    label: 'a Dwarf',
    dir: 'oracle_dwarf_slow',
    enemies: [ENEMY_KEYS.DWARF],
    index: 0,
    gap: { free: 0, menu: 70 },
  },
  // Viperman Lv30 + Delf Lv25 (ASK 38): a mixed group whose two Attacks run concurrently; Delf dies in a later round, so two rounds
  {
    name: 'viperman_delf',
    label: 'Viperman and Delf',
    dir: 'oracle_viperman_delf_slow',
    enemies: [ENEMY_KEYS.VIPERMAN, ENEMY_KEYS.DELF],
    index: 0,
    rounds: 2,
    casts: [1],
    gap: { free: 20, menu: 230 },
  },
  {
    name: 'viperman_delf',
    label: 'Viperman and Delf, fast party',
    dir: 'oracle_viperman_delf_fast',
    enemies: [ENEMY_KEYS.VIPERMAN, ENEMY_KEYS.DELF],
    fast: true,
    index: 0,
    rounds: 2,
    casts: [1],
    gap: { free: 20, menu: 230 },
  },
  // Devil Armor Lv27 (ASK 36 part 4): the Multi-hit on three members every round
  {
    name: 'devil_armor',
    label: 'a Devil Armor',
    dir: 'oracle_devil_armor_slow',
    enemies: [ENEMY_KEYS.DEVIL_ARMOR],
    index: 1,
    casts: [1, 2, 3],
    gap: { free: 80, menu: 1050 },
  },
  {
    name: 'devil_armor',
    label: 'a Devil Armor, fast party',
    dir: 'oracle_devil_armor_fast',
    enemies: [ENEMY_KEYS.DEVIL_ARMOR],
    fast: true,
    index: 1,
    casts: [1, 2, 3],
    gap: { free: 80, menu: 1050 },
  },
];

/**
 * The entries `scripts/importOracle.js` registered (enemies as ENEMY_KEYS names); the oracle test and the coverage report take both.
 * @type {typeof HAND_WRITTEN}
 */
const IMPORTED = (() => {
  const file = new URL('../fixtures/heap/tables/oracles.json', import.meta.url);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
})();

export const ORACLES = [...HAND_WRITTEN, ...IMPORTED];
